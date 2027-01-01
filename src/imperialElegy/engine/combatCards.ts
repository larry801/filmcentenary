/**
 * Imperial Elegy — data-driven combat cards, described once and applied purely (a
 * modified copy is returned).  `combat.ts` uses them for the card window.
 * Alternatives live in `modes` (IE-A061, IE-A066); `source` is `action` or
 * `greatWar`; `afterDice` is timing; GW-03/GW-04 always give +2 with the trench
 * clause gated on GW turn 3+.
 */

import type {
  BattleState,
  CardId,
  GwCombatCardInFront,
  ImperialElegyState,
  Power,
  SpaceId,
} from "../types";
import {allied, isArmyKind, isPower, landUnitsIn} from "./rules";
import {cardById} from "./deck";
import {recordBattleDrm} from "./battleDrm";
import {supportCandidates} from "./support";

// --- Definitions ---

/** The mechanical family of a combat card. */
export type CombatCardKind =
  | "drm"
  | "reroll"
  | "noRetreat"
  | "cancelTrenches"
  | "noMines"
  | "flipFaceDown";

/** Which side of the battle may play the card. */
export type CombatCardSide = "attacker" | "defender" | "either";

/** Where the card comes from: the hand (action) or `gwCard` (Great War). */
export type CombatCardSource = "action" | "greatWar";

/** Which side receives the printed DRM. */
export type CombatCardDrmTarget = "self" | "opponent";

export interface CombatCardConditions {
  /** Only the attacking power may play this card. */
  attackerOnly?: boolean;
  /** Only the defending power may play this card. */
  defenderOnly?: boolean;
  /** Restrict the card to one power (IE-A043 is Germany-only). */
  power?: Power;
  /** Restrict the card to land or naval battles. */
  battleKind?: "land" | "naval";
  /** Action cards: not available once the Great War has broken out. */
  nonGwOnly?: boolean;
  /** GW cards: only available while the Great War is active. */
  gwOnly?: boolean;
  /** Timing: true = after the dice; false/omitted = before them ("start of battle"). */
  afterDice?: boolean;
  /** IE-A061 cannot be used once Dreadnoughts has been played. */
  requiresNoDreadnoughts?: boolean;
  /** The battle space must contain a fort belonging to the enemy (A058). */
  requiresEnemyFort?: boolean;
  /** The main defense force must contain an enemy ARMY (A059). */
  requiresEnemyArmy?: boolean;
  /** The playing power's main force must contain an elite corps (IE-A043) or the card does nothing. */
  requiresEliteCorps?: boolean;
  /** At least one land space adjacent to the battle holds an army A062 could deny. */
  requiresSupportDenySpace?: boolean;
  /** The trench-cancelling clause applies from this GW turn onwards (0-based `G.gw.turn`); the DRM always applies. */
  cancelTrenchesFromGwTurn?: number;
}

/** One printed mode of a combat card, self-contained for `applyCombatCardModeToBattle`; choice cards list these in `modes`. */
export interface CombatCardMode {
  /** Stable id, unique within the card (for example `"noMines"`). */
  id: string;
  /** English label for the card-window option. */
  label: string;
  /** Chinese label for the card-window option. */
  labelZh: string;
  /** Mechanical family of this mode. */
  kind: CombatCardKind;
  /** DRM applied to `target` when this mode resolves. */
  drm: number;
  /** Which side receives `drm`, relative to the playing side. */
  target: CombatCardDrmTarget;
  /** Battle-note flags applied by this mode. */
  notes: readonly string[];
}

export interface CombatCardDefinition {
  id: CardId;
  title: string;
  /** Chinese title; used for the synthesized single-mode label. */
  titleZh?: string;
  source: CombatCardSource;
  side: CombatCardSide;
  kind: CombatCardKind;
  /** Printed DRM applied to `drmTarget` when the card resolves. */
  drm: number;
  /** Which side the DRM belongs to; defaults to the playing side. */
  drmTarget?: CombatCardDrmTarget;
  conditions: CombatCardConditions;
  /** Battle-note flags applied unconditionally when the card resolves. */
  notes?: readonly string[];
  /** Printed alternative modes; omitted for a single effect, where `combatCardModes` synthesizes one. */
  modes?: readonly CombatCardMode[];
}

const ACTION: CombatCardSource = "action";
const GW: CombatCardSource = "greatWar";

/** Every printed combat card from `constant/cards.data.ts`; IE-GW-06 is type "response" but played from the GW combat-card slot. */
export const COMBAT_CARD_DEFS: readonly CombatCardDefinition[] = [
  {
    id: "IE-A043",
    title: "At Any Cost",
    titleZh: "不惜一切",
    source: ACTION,
    side: "attacker",
    kind: "drm",
    drm: 1,
    conditions: {
      attackerOnly: true,
      power: "GE",
      battleKind: "land",
      afterDice: false,
      nonGwOnly: true,
      requiresEliteCorps: true,
    },
  },
  {
    id: "IE-A058",
    title: "Siege Guns",
    titleZh: "攻城炮",
    source: ACTION,
    side: "either",
    kind: "drm",
    drm: 0,
    conditions: {
      battleKind: "land",
      afterDice: false,
      nonGwOnly: true,
      requiresEnemyFort: true,
    },
    // Reduces an enemy fort by two levels before the dice; combat.ts owns the
    // fort, so the note is the integration hand-off.
    notes: ["siegeGuns"],
  },
  {
    id: "IE-A059",
    title: "Flank Attack",
    titleZh: "侧翼攻击",
    source: ACTION,
    side: "attacker",
    kind: "drm",
    drm: 0,
    conditions: {
      attackerOnly: true,
      battleKind: "land",
      afterDice: false,
      nonGwOnly: true,
      requiresEnemyArmy: true,
    },
    notes: ["flankAttack"],
  },
  {
    id: "IE-A060",
    title: "Charge of the Light Brigade",
    titleZh: "轻骑兵冲锋",
    source: ACTION,
    side: "either",
    kind: "drm",
    drm: -1,
    drmTarget: "opponent",
    conditions: {
      battleKind: "land",
      afterDice: false,
      nonGwOnly: true,
    },
  },
  {
    id: "IE-A061",
    title: "Ironclads",
    titleZh: "铁甲舰",
    source: ACTION,
    side: "either",
    kind: "drm",
    drm: 2,
    conditions: {
      battleKind: "naval",
      afterDice: false,
      nonGwOnly: true,
      requiresNoDreadnoughts: true,
    },
    notes: ["noMines"],
    // The printed card grants both clauses together: +2 and no mines.  Do not
    // expose them as alternative modes; a single default mode keeps the pair.
  },
  {
    id: "IE-A062",
    title: "Miscommunication",
    titleZh: "通讯失误",
    source: ACTION,
    side: "either",
    kind: "drm",
    drm: 0,
    conditions: {
      battleKind: "land",
      afterDice: false,
      nonGwOnly: true,
      requiresSupportDenySpace: true,
    },
    notes: ["miscommunication"],
  },
  {
    id: "IE-A066",
    title: "Damn the Torpedoes",
    titleZh: "去他的鱼雷",
    source: ACTION,
    side: "either",
    kind: "noMines",
    drm: 0,
    conditions: {
      battleKind: "naval",
      afterDice: false,
      nonGwOnly: true,
    },
    notes: ["noMines"],
    // Printed choice: cancel the defender's mine roll, or give one side +1.
    modes: [
      {
        id: "noMines",
        label: "The defender does not roll for mines",
        labelZh: "防守方不掷水雷",
        kind: "noMines",
        drm: 0,
        target: "self",
        notes: ["noMines"],
      },
      {
        id: "navalDrm",
        label: "Give your side a +1 naval battle modifier",
        labelZh: "给你方 +1 海战修正",
        kind: "drm",
        drm: 1,
        target: "self",
        notes: [],
      },
      {
        id: "drmOpponent",
        label: "Give the opposing side a +1 naval battle modifier",
        labelZh: "给对方 +1 海战修正",
        kind: "drm",
        drm: 1,
        target: "opponent",
        notes: [],
      },
    ],
  },
  {
    id: "IE-GW-03",
    title: "Technological Terror",
    titleZh: "技术恐怖",
    source: GW,
    side: "attacker",
    kind: "cancelTrenches",
    drm: 2,
    conditions: {
      attackerOnly: true,
      battleKind: "land",
      afterDice: false,
      gwOnly: true,
      cancelTrenchesFromGwTurn: 3,
    },
  },
  {
    id: "IE-GW-04",
    title: "Dawn of Modern Warfare",
    titleZh: "现代战争黎明",
    source: GW,
    side: "attacker",
    kind: "cancelTrenches",
    drm: 2,
    conditions: {
      attackerOnly: true,
      battleKind: "land",
      afterDice: false,
      gwOnly: true,
      cancelTrenchesFromGwTurn: 3,
    },
  },
  {
    id: "IE-GW-05",
    title: "Capable Commander",
    titleZh: "能干的指挥官",
    source: GW,
    side: "either",
    kind: "reroll",
    drm: 0,
    conditions: {
      afterDice: true,
      gwOnly: true,
    },
    notes: ["reroll"],
  },
  {
    id: "IE-GW-06",
    title: "They Shall Not Pass",
    titleZh: "他们不会通过",
    source: GW,
    side: "either",
    kind: "noRetreat",
    drm: 0,
    conditions: {
      afterDice: true,
      gwOnly: true,
    },
    notes: ["noRetreat"],
  },
];

/** Lookup by card id.  Only ids present in `COMBAT_CARD_DEFS` are keys. */
export const COMBAT_CARD_BY_ID: Readonly<Record<CardId, CombatCardDefinition>> = Object.freeze(
  Object.fromEntries(COMBAT_CARD_DEFS.map((def) => [def.id, def])) as Record<CardId, CombatCardDefinition>,
);

export const combatCardById = (id: CardId): CombatCardDefinition | undefined =>
  COMBAT_CARD_BY_ID[id];

export const isCombatCardId = (id: unknown): id is CardId =>
  typeof id === "string" && id in COMBAT_CARD_BY_ID;

// --- Facedown GW combat cards (rule 26.1) ---

/** GW combat cards in front of a player; facedown means not usable yet, not hidden (26.1 makes them public). */
export const gwCombatCardsInFront = (G: ImperialElegyState): GwCombatCardInFront[] =>
  G.gw?.combatCardsInFront ?? [];

export const facedownGwCombatCards = (G: ImperialElegyState): GwCombatCardInFront[] =>
  gwCombatCardsInFront(G).filter((entry) => !entry.faceup);

export const faceupGwCombatCardsInFront = (G: ImperialElegyState): GwCombatCardInFront[] =>
  gwCombatCardsInFront(G).filter((entry) => entry.faceup);

/** Faceup in-front cards usable by `power` during the current GW turn. */
export const faceupCombatCardIdsInFront = (
  G: ImperialElegyState,
  power: Power,
): CardId[] =>
  faceupGwCombatCardsInFront(G)
    .filter((entry) => entry.holder === power)
    .map((entry) => entry.cardId);

/** After its battle a played GW-03/GW-04 is placed facedown in front of the opponent, not discarded (26.1). */
export const placeGwCombatCardFaceDown = (
  G: ImperialElegyState,
  holder: Power,
  cardId: CardId,
): GwCombatCardInFront => {
  // 26.1: a GW-03/GW-04 played for its event is never discarded.  Defensively
  // remove any stray copy from either discard pile (older saves) first.
  G.discard = G.discard.filter((id) => id !== cardId);
  if (G.gw) G.gw.discard = (G.gw.discard ?? []).filter((id) => id !== cardId);
  if (!G.gw) return {holder, cardId, faceup: false};
  const cards = G.gw.combatCardsInFront ?? (G.gw.combatCardsInFront = []);
  const existing = cards.find((entry) => entry.cardId === cardId);
  if (existing) {
    existing.holder = holder;
    existing.faceup = false;
    return existing;
  }
  const entry: GwCombatCardInFront = {holder, cardId, faceup: false};
  cards.push(entry);
  return entry;
};

/** Remove an in-front card (used when its new holder plays it). */
export const removeGwCombatCardInFront = (
  G: ImperialElegyState,
  holder: Power,
  cardId: CardId,
): boolean => {
  const cards = G.gw?.combatCardsInFront;
  if (!cards) return false;
  const index = cards.findIndex((entry) => entry.holder === holder && entry.cardId === cardId);
  if (index === -1) return false;
  cards.splice(index, 1);
  return true;
};

/** Flip one facedown in-front card faceup; optional `holder`/`cardId` narrow GW-05's choice. */
export const flipGwCombatCardFaceup = (
  G: ImperialElegyState,
  holder?: Power,
  cardId?: CardId,
): GwCombatCardInFront | null => {
  const entry = facedownGwCombatCards(G).find(
    (candidate) =>
      (holder === undefined || candidate.holder === holder) &&
      (cardId === undefined || candidate.cardId === cardId),
  );
  if (!entry) return null;
  entry.faceup = true;
  return entry;
};

/** Planning step (26.1): every facedown in-front card is flipped faceup. */
export const flipFacedownGwCombatCards = (G: ImperialElegyState): GwCombatCardInFront[] => {
  const flipped = facedownGwCombatCards(G);
  for (const entry of flipped) entry.faceup = true;
  return flipped;
};

// --- Helpers ---

/** True once either battle die has been recorded (GW-05/GW-06 timing). */
export const battleDiceRolled = (battle: BattleState): boolean =>
  battle.attackerRoll !== undefined || battle.defenderRoll !== undefined;

/** The battle side controlled by `power`, or null if it is a bystander. */
export const combatSideOfPower = (
  power: Power,
  battle: BattleState,
): "attacker" | "defender" | null => {
  if (power === battle.attacker) return "attacker";
  if (power === battle.defender) return "defender";
  return null;
};

/**
 * Land spaces IE-A062 Miscommunication can deny: those that can actually
 * provide support to either side under 18.3 / 18.3.1 (land-connected, not
 * red/sea-only, LoC intact, eligible army for that side) and are not already
 * denied this battle.  Picking a space whose stacks could never support would
 * waste the card with no effect.
 */
export const supportDenySpaces = (
  G: ImperialElegyState,
  battle: BattleState,
): SpaceId[] => {
  const out = new Set<SpaceId>();
  for (const entry of supportCandidates(G, battle.attacker, battle, "attacker")) {
    out.add(entry.space);
  }
  for (const entry of supportCandidates(G, battle.defender, battle, "defender")) {
    out.add(entry.space);
  }
  return [...out];
};

/** Availability guard: side, power, battle kind, GW era, Dreadnoughts and dice timing. */
export const combatCardConditionsMet = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
  def: CombatCardDefinition,
): boolean => {
  const conditions = def.conditions;
  const side = combatSideOfPower(power, battle);
  if (side === null) return false;
  // Errata 18.1: each side may play only one combat card in a battle.
  if (battle.combatCardsPlayed?.[side]) return false;
  if (def.side !== "either" && def.side !== side) return false;
  if (conditions.attackerOnly && side !== "attacker") return false;
  if (conditions.defenderOnly && side !== "defender") return false;
  if (conditions.power && conditions.power !== power) return false;
  if (conditions.battleKind && conditions.battleKind !== battle.kind) return false;
  const gwActive = Boolean(G.gw?.active);
  if (conditions.nonGwOnly && gwActive) return false;
  if (conditions.gwOnly && !gwActive) return false;
  if (conditions.requiresNoDreadnoughts && G.persistent?.dreadnoughts === true) return false;
  if (conditions.requiresEnemyFort) {
    const state = G.spaces[battle.to];
    const fort = state?.fort;
    if (!fort) return false;
    const friendlyFort =
      fort.power === power ||
      (isPower(fort.power) ? allied(G, power, fort.power) : state?.ally === power);
    if (friendlyFort) return false;
  }
  if (conditions.requiresEnemyArmy) {
    const hasEnemyArmy = battle.mainDefense.some((id) => {
      const unit = G.units[id];
      return Boolean(unit) && isArmyKind(unit.kind) && unit.owner !== power;
    });
    if (!hasEnemyArmy) return false;
  }
  if (conditions.requiresEliteCorps) {
    // The elite unit must be in this power's main force (18.2.1).
    const force = side === "attacker" ? battle.mainAttack : battle.mainDefense;
    const hasElite = force.some((id) => {
      const unit = G.units[id];
      return Boolean(unit) && unit.kind === "eliteCorps" && unit.owner === power;
    });
    if (!hasElite) return false;
  }
  if (conditions.requiresSupportDenySpace && supportDenySpaces(G, battle).length === 0) {
    return false;
  }
  // GW-05 may reroll only once per battle, even if the card somehow remains
  // available from another zone.
  if (def.kind === "reroll" && battle.rerollUsed === true) return false;
  // Both flags matter: before-dice cards close once the dice are rolled, and
  // after-dice cards are not offered during the pre-roll card window.
  if (Boolean(conditions.afterDice) !== battleDiceRolled(battle)) return false;
  return true;
};

/** Playable cards: hand action cards, then `gwCard`, then faceup front cards (26.1), in hand order (GW last). */
export const availableCombatCards = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
): CardId[] => {
  const player = G.powers[power];
  if (!player) return [];
  if (combatSideOfPower(power, battle) === null) return [];

  const available: CardId[] = [];
  const seen = new Set<CardId>();
  const consider = (id: CardId | null | undefined): void => {
    if (!id || seen.has(id)) return;
    const def = combatCardById(id);
    if (!def) return;
    if (!combatCardConditionsMet(G, power, battle, def)) return;
    seen.add(id);
    available.push(id);
  };

  for (const id of player.hand) {
    if (combatCardById(id)?.source === "action") consider(id);
  }
  if (player.gwCard && combatCardById(player.gwCard)?.source === "greatWar") {
    consider(player.gwCard);
  }
  for (const id of faceupCombatCardIdsInFront(G, power)) {
    if (combatCardById(id)?.source === "greatWar") consider(id);
  }
  return available;
};

/** One playable `(card, mode)` pair for the active battle. */
export interface AvailableCombatCardMode {
  cardId: CardId;
  mode: CombatCardMode;
}

/** Hand cards IE-A043 may discard to play from the discard pile: not mandatory events or home cards (A105 is a mandatory response, not an event). */
export const a043DiscardCostCards = (
  G: ImperialElegyState,
  power: Power,
): CardId[] => {
  const player = G.powers[power];
  if (!player) return [];
  return player.hand.filter((id) => {
    const card = cardById(id);
    return card.kind !== "home" && card.type !== "mandatory";
  });
};

/** IE-A043 may be played from the discard pile by discarding a card, if its conditions (GE attacker, land, pre-GW, elite corps) are met. */
export const canPlayA043FromDiscard = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
): boolean => {
  if (power !== "GE") return false;
  if (!G.discard.includes("IE-A043")) return false;
  const def = combatCardById("IE-A043");
  if (!def || !combatCardConditionsMet(G, power, battle, def)) return false;
  return a043DiscardCostCards(G, power).length > 0;
};

/** Every playable mode of every available combat card, in `availableCombatCards` order; single-mode cards get one. */
export const availableCombatCardModes = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
): AvailableCombatCardMode[] => {
  const available: AvailableCombatCardMode[] = [];
  for (const cardId of availableCombatCards(G, power, battle)) {
    const def = combatCardById(cardId);
    if (!def) continue;
    for (const mode of combatCardModes(def)) available.push({cardId, mode});
  }
  return available;
};

/** The printed DRM, with battle-kind restrictions enforced; GW-03/GW-04 always +2 (trench clause elsewhere). */
export const combatCardDrm = (
  def: CombatCardDefinition,
  battle: BattleState,
): number => {
  if (def.conditions.battleKind && def.conditions.battleKind !== battle.kind) return 0;
  return def.drm;
};

const addNote = (battle: BattleState, note: string): void => {
  if (!battle.notes.includes(note)) battle.notes.push(note);
};

/** A single-mode card's effect, derived from its legacy top-level fields. */
const defaultCombatCardMode = (def: CombatCardDefinition): CombatCardMode => ({
  id: "default",
  label: def.title,
  labelZh: def.titleZh ?? def.title,
  kind: def.kind,
  drm: def.drm,
  target: def.drmTarget ?? "self",
  notes: def.notes ?? [],
});

/** The card's selectable modes; a single-effect card gets one synthesized `"default"` mode. */
export const combatCardModes = (def: CombatCardDefinition): readonly CombatCardMode[] =>
  def.modes && def.modes.length > 0 ? def.modes : [defaultCombatCardMode(def)];

const cloneBattle = (battle: BattleState): BattleState => ({
  ...battle,
  mainAttack: [...battle.mainAttack],
  mainDefense: [...battle.mainDefense],
  supportAttack: battle.supportAttack.map((support) => ({
    ...support,
    units: [...support.units],
  })),
  supportDefense: battle.supportDefense.map((support) => ({
    ...support,
    units: [...support.units],
  })),
  notes: [...battle.notes],
  supportDenied: battle.supportDenied ? [...battle.supportDenied] : undefined,
  extraDraws: battle.extraDraws ? [...battle.extraDraws] : undefined,
  faceDownCards: battle.faceDownCards ? battle.faceDownCards.map((entry) => ({...entry})) : undefined,
  drmSources: battle.drmSources === undefined
    ? undefined
    : {attacker: [...battle.drmSources.attacker], defender: [...battle.drmSources.defender]},
});

/** Battle-kind restrictions apply to modes just as they do to whole cards. */
const combatCardModeDrm = (
  def: CombatCardDefinition,
  mode: CombatCardMode,
  battle: BattleState,
): number => {
  if (def.conditions.battleKind && def.conditions.battleKind !== battle.kind) return 0;
  return mode.drm;
};

/** Condition-driven notes: the GW-03/GW-04 trench clause and the no-mines marker. */
const applyBattleWideModeNotes = (
  next: BattleState,
  battle: BattleState,
  def: CombatCardDefinition,
  gwTurn: number,
): void => {
  const cancelFrom = def.conditions.cancelTrenchesFromGwTurn;
  if (cancelFrom !== undefined && battle.trench && gwTurn >= cancelFrom) {
    addNote(next, "cancelTrenches");
  }
  if (next.notes.includes("cancelTrenches")) next.trench = false;
  if (next.notes.includes("noMines")) next.mines = 0;
};

/** Pure application of one mode (modified copy): adds `mode.drm` to the playing side or opponent, appends notes, applies the GW-03/GW-04 trench clause from GW turn 3, clears mines for `noMines`. */
export const applyCombatCardModeToBattle = (
  battle: BattleState,
  def: CombatCardDefinition,
  mode: CombatCardMode,
  gwTurn = 0,
): BattleState => {
  const next = cloneBattle(battle);

  const drm = combatCardModeDrm(def, mode, battle);
  if (drm !== 0) {
    const playingSide = battle.cardSide ?? "attacker";
    const attackerGetsDrm = mode.target === "opponent"
      ? playingSide !== "attacker"
      : playingSide === "attacker";
    recordBattleDrm(
      next,
      attackerGetsDrm ? "attacker" : "defender",
      drm,
      "combatCard",
      {card: def.id, power: playingSide === "attacker" ? battle.attacker : battle.defender},
      "card",
    );
  }

  for (const note of mode.notes) addNote(next, note);
  applyBattleWideModeNotes(next, battle, def, gwTurn);

  return next;
};

/** Single-mode application over the top-level fields (IE-A061 "+2 and no mines"; IE-A066 no-mines); multi-mode callers use `applyCombatCardModeToBattle`. */
export const applyCombatCardToBattle = (
  battle: BattleState,
  def: CombatCardDefinition,
  gwTurn = 0,
): BattleState => applyCombatCardModeToBattle(battle, def, defaultCombatCardMode(def), gwTurn);

// --- Live integration (combat.ts / moves.ts / greatWarFlow.ts) ---
// combat.ts opens one option per available mode (`card:<id>:<modeId>`) and playCombatCard
// resolves it; mines roll after the pre-dice window (`noMines` cancels them); finishBattle
// honours `cancelTrenches`/`noRetreat` and places GW-03/GW-04 in front of the opponent;
// afterCombatCardWindow opens GW-05/GW-06, and `applyPreDiceCardEffects` handles A058's fort
// reduction, A059's step loss and A062's support denial (each queues an end-of-battle draw).
// GW-05 rerolls from the recorded DRM totals and its event runs through
// `effects.gwCapableCommander`; greatWarFlow reveals IE-GW-06 and flips facedown cards on
// `beginGwTurn` (26.1).  Card-text specials: A043's discard play (`combatDiscard` +
// `resolveCombatDiscard`), A061's replacement draw in `deck.ts#drawOne`, GW-05's
// `eventChoice` flip.
