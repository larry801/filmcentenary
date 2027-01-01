import {Ctx} from "boardgame.io";
import {requireRandom} from "../../pluginApi";
import {
  AllianceBox,
  CardId,
  GreatWarState,
  GwSide,
  ImperialElegyState,
  KeyType,
  PendingDecision,
  Power,
  POWERS,
  PowerOrMinor,
  SpaceId,
  Unit,
  UnitIdentity,
  WarState,
} from "../types";
import {POWER_DEFS, FLASHPOINTS, StabilityEffect} from "../constant/powers";
import {hasCounterFor} from "./counters";
import {auNewWayForwardGranted} from "./nationality";
import {isItalyUnified} from "./italyEntry";
import {
  applyGermanConfederationHomeOverrides,
  cardDrawModifier,
  settleCulturalSymbolLoss,
  stabilityLoss,
  StabilityCause,
} from "./characteristics";
import {
  CONNECTIONS,
  SPACES,
  connectionBetween,
  connectionsOf,
  isKey,
  isNavalBox,
  neighboursOf,
  portBoxes,
  spaceLabel,
} from "../constant/spaces";
import {CAMPAIGN_SETUP, MINOR_POWER_HOMES} from "../constant/setup";
import {cardById, discardCard, isCardId} from "./deck";
import {drainMandatoryDiscardQueue, queueMandatoryDiscardTrigger, removeUnit, settleIndiaOccupation} from "./effects";
import {decision, openDecision, option} from "./pending";
import {unitKindLabel} from "./unitKind";
import {gwNonPlayerSide, reconcileGwNonPlayerControllers} from "./gwNonPlayer";

export const die = (ctx: Ctx, sides: number): number => requireRandom(ctx).Die(sides);

// Home-card war declarations (errata 12.17)

/** GE home card #1 — the Bismarck event (see `CARDS.md` §5). */
export const BISMARCK_HOME_CARD: CardId = "IE-H-GE-1";
/** FR home card #6 — "Aux Armes, Citoyens!". */
export const AUX_ARMES_HOME_CARD: CardId = "IE-H-FR-6";
/** RU home card #9 — "Russo-Turkish Wars". */
export const RUSSO_TURKISH_WARS_HOME_CARD: CardId = "IE-H-RU-9";
/** OT home card #12 — "Jihad". */
export const JIHAD_HOME_CARD: CardId = "IE-H-OT-12";

export type WarDeclarationAim = "liberation" | "unification" | "conquest";

export interface WarDeclarationEntitlement {
  /** The home card whose printed CP funds the declaration. */
  card: CardId;
  /** The CP the declaration must commit (the card's printed CP value). */
  cp: number;
  /** The only legal aim, or null when the card leaves the aim open. */
  aim: WarDeclarationAim | null;
}

/**
 * Printed limits a home card puts on the war it funds (errata 12.17); the entitlement is
 * only the funding record, so `declareWar`, its revalidation and the UI share this table.
 */
export interface WarDeclarationPolicy {
  /** The war aims the card allows. */
  aims: readonly WarDeclarationAim[];
  /**
   * Legal defending primaries; `null` means any player power. A non-player target
   * is judged by its player ally under 13.4.
   */
  powers: readonly Power[] | null;
  /** Jihad: controlling a printed OT home space also makes a power a legal defender. */
  ottomanHomeController: boolean;
  /** Rule 13.3 allows one conquest key; Aux Armes prints "up to two keys". */
  conquestKeyLimit: number;
  /** The card's conquest declaration neither raises the WTT nor costs stability. */
  exemptConquestPenalty: boolean;
  /** Rule 13.1.2: the card opens non-rebellious Balkan spaces to liberation. */
  russianBalkanLiberation: boolean;
  /** Rule 14.1: how many different player powers may be named (Bismarck and Aux Armes print 2). */
  maxPowers: number;
  /** Aims the two-power clause covers: Bismarck unification, Aux Armes conquest. */
  twoPowerAims: readonly WarDeclarationAim[];
  /** Bismarck: the attacker may forbid other players from joining (minor allies still join, 14.0). */
  mayForbidPlayerJoins: boolean;
  /** Aux Armes: two keys or two powers let neutral powers join against the attacker. */
  neutralJoinOnDouble: boolean;
  /**
   * "If ... wins the war gain 1 stability" (Aux Armes, Russo-Turkish Wars, Jihad);
   * separate from 16.1's major-victory swing and paid only on a declaring-side win.
   */
  winStability: boolean;
}

const WAR_DECLARATION_POLICIES: Partial<Record<CardId, WarDeclarationPolicy>> = {
  [BISMARCK_HOME_CARD]: {
    aims: ["unification"],
    powers: null,
    ottomanHomeController: false,
    conquestKeyLimit: 1,
    exemptConquestPenalty: false,
    russianBalkanLiberation: false,
    maxPowers: 2,
    twoPowerAims: ["unification"],
    mayForbidPlayerJoins: true,
    neutralJoinOnDouble: false,
    winStability: false,
  },
  [AUX_ARMES_HOME_CARD]: {
    // "If you choose a conquest war aim you may target up to two keys and two
    // different powers": `conquestKeyLimit` and `maxPowers` enforce both halves.
    aims: ["liberation", "conquest"],
    powers: null,
    ottomanHomeController: false,
    conquestKeyLimit: 2,
    exemptConquestPenalty: false,
    russianBalkanLiberation: false,
    maxPowers: 2,
    twoPowerAims: ["conquest"],
    mayForbidPlayerJoins: false,
    neutralJoinOnDouble: true,
    // "If France wins the war gain 1 stability."
    winStability: true,
  },
  [RUSSO_TURKISH_WARS_HOME_CARD]: {
    // "Then declare war against the Ottomans using this card's CP value."
    aims: ["liberation", "conquest"],
    powers: ["OT"],
    ottomanHomeController: false,
    conquestKeyLimit: 1,
    // "If a conquest war aim is chosen, do not increase the WTT or decrease stability."
    exemptConquestPenalty: true,
    russianBalkanLiberation: true,
    maxPowers: 1,
    twoPowerAims: [],
    mayForbidPlayerJoins: false,
    neutralJoinOnDouble: false,
    // "If Russia wins the war gain 1 stability."
    winStability: true,
  },
  [JIHAD_HOME_CARD]: {
    // "Declare war against a power that controls an OT home space or RU … do not
    // increase the WTT or decrease your stability."
    aims: ["liberation", "conquest"],
    powers: ["RU"],
    ottomanHomeController: true,
    conquestKeyLimit: 1,
    exemptConquestPenalty: true,
    russianBalkanLiberation: false,
    maxPowers: 1,
    twoPowerAims: [],
    mayForbidPlayerJoins: false,
    neutralJoinOnDouble: false,
    // "Gain 1 stability if you win the war."
    winStability: true,
  },
};

/** The printed declaration policy for a card, or null when it has none. */
export const warDeclarationPolicy = (card: CardId): WarDeclarationPolicy | null =>
  WAR_DECLARATION_POLICIES[card] ?? null;

/** The aims a home-card declaration may use, in printed order. */
export const warDeclarationAims = (card: CardId): readonly WarDeclarationAim[] =>
  WAR_DECLARATION_POLICIES[card]?.aims ?? ["liberation", "unification", "conquest"];

/** Rule 14.1: how many different powers the card's declaration may name. */
export const warDeclarationMaxPowers = (card: CardId): number =>
  WAR_DECLARATION_POLICIES[card]?.maxPowers ?? 1;

/** True when the card's two-power clause covers `aim`. */
export const warDeclarationAllowsTwoPowers = (card: CardId, aim: WarDeclarationAim): boolean => {
  const policy = WAR_DECLARATION_POLICIES[card];
  return policy !== undefined && policy.maxPowers > 1 && policy.twoPowerAims.includes(aim);
};

/** Bismarck: the attacker may forbid other players from joining the war. */
export const warDeclarationMayForbidJoins = (card: CardId): boolean =>
  WAR_DECLARATION_POLICIES[card]?.mayForbidPlayerJoins === true;

/** Aux Armes: two keys or two powers let neutral powers join. */
export const warDeclarationNeutralJoinOnDouble = (card: CardId): boolean =>
  WAR_DECLARATION_POLICIES[card]?.neutralJoinOnDouble === true;

/** True when the card's conquest declaration skips rule 13.3's penalty. */
export const warDeclarationExemptsConquestPenalty = (card: CardId): boolean =>
  WAR_DECLARATION_POLICIES[card]?.exemptConquestPenalty === true;

/** True when the card prints "if you win the war gain 1 stability". */
export const warDeclarationGrantsWinStability = (card: CardId): boolean =>
  WAR_DECLARATION_POLICIES[card]?.winStability === true;

/** True when `power` directly controls a printed Ottoman home space. */
export const controlsOttomanHome = (G: ImperialElegyState, power: Power): boolean =>
  Object.values(SPACES).some((def) => def.home === "OT" && G.spaces[def.id]?.control === power);

/** Whether the entitlement lets this declaration name `defender`, judged through 13.4/13.5 like the declaration. */
export const warDeclarationTargetLegal = (
  G: ImperialElegyState,
  entitlement: WarDeclarationEntitlement | null,
  defender: PowerOrMinor | null,
): boolean => {
  if (entitlement === null) return true;
  const policy = WAR_DECLARATION_POLICIES[entitlement.card];
  if (policy === undefined) return true;
  if (defender === null) return policy.powers === null;
  if (!isPower(defender)) return policy.powers === null;
  if (policy.powers !== null && !policy.powers.includes(defender)) {
    return policy.ottomanHomeController && controlsOttomanHome(G, defender);
  }
  return true;
};

/**
 * Errata 12.17: a card's CP must all be spent to declare war, so the event records an
 * entitlement on the public flags that `moves.declareWar` consumes; `finishImpulse` clears it.
 */
export const grantWarDeclarationEntitlement = (G: ImperialElegyState, power: Power, card: CardId): void => {
  G.powers[power].flags.warDeclaration = true;
  G.powers[power].flags.warDeclarationCard = card;
};

export const clearWarDeclarationEntitlement = (G: ImperialElegyState, power: Power): void => {
  delete G.powers[power].flags.warDeclaration;
  delete G.powers[power].flags.warDeclarationCard;
};

/** The live entitlement, or null when the power has none. */
export const warDeclarationEntitlement = (
  G: ImperialElegyState,
  power: Power,
): WarDeclarationEntitlement | null => {
  const card = G.powers[power]?.flags.warDeclarationCard;
  if (!isCardId(card)) return null;
  const def = cardById(card);
  const policy = WAR_DECLARATION_POLICIES[card];
  return {
    card,
    cp: def.cp,
    // A card with exactly one printed aim fixes it; the other home cards leave
    // the aim open and their policy lists the legal choices.
    aim: policy !== undefined && policy.aims.length === 1 ? policy.aims[0] : null,
  };
};

/**
 * A safe index for "pick a random one of these": an out-of-range face clamps into the
 * collection instead of resolving `cardById(undefined)`; 0 for an empty collection.
 */
export const randomIndex = (ctx: Ctx, length: number): number => {
  if (!Number.isFinite(length) || length <= 0) return 0;
  const raw = Math.trunc(die(ctx, length)) - 1;
  if (!Number.isFinite(raw)) return 0;
  return Math.min(Math.max(raw, 0), length - 1);
};

export const POWER_ORDER: Record<Power, number> = {GE: 0, UK: 1, FR: 2, AU: 3, RU: 4, OT: 5};

export const isPower = (value: unknown): value is Power =>
  typeof value === "string" && (POWERS as readonly string[]).includes(value);

export const unitById = (G: ImperialElegyState, id: string): Unit | undefined => G.units[id];

export const unitsIn = (G: ImperialElegyState, space: SpaceId): Unit[] =>
  (G.spaces[space]?.units ?? []).map((id) => G.units[id]).filter((u): u is Unit => u !== undefined);

export const landUnitsIn = (G: ImperialElegyState, space: SpaceId): Unit[] =>
  unitsIn(G, space).filter((u) => !u.naval);

export const navalUnitsIn = (G: ImperialElegyState, space: SpaceId): Unit[] =>
  unitsIn(G, space).filter((u) => u.naval);

export const unitsOfPower = (G: ImperialElegyState, power: PowerOrMinor): Unit[] =>
  Object.values(G.units).filter((u) => u.owner === power);

export const unitName = (kind: string): string => {
  switch (kind) {
    case "army": return "army";
    case "reserveArmy": return "reserve army";
    case "eliteCorps": return "elite corps";
    case "expeditionary": return "expeditionary force";
    case "eliteColonialEf": return "elite colonial EF";
    case "zouave": return "Zouaves";
    case "squadron": return "squadron";
    case "dreadnought": return "dreadnought";
    case "rebelArmy": return "rebel army";
    default: return kind;
  }
};

export const isArmyKind = (kind: string): boolean =>
  ["army", "reserveArmy", "minorArmy", "italianArmy", "usArmy", "rebelArmy"].includes(kind);

/**
 * A65 Indian Ocean Arms Trade's targets: rebel armies still at one step. A rebel
 * army in the counter pool (`space` null) is not on the map and cannot be flipped.
 */
export const reducedRebelArmies = (G: ImperialElegyState): Unit[] =>
  Object.values(G.units).filter(
    (unit) => unit.kind === "rebelArmy" && unit.steps === 1 && unit.space !== null && unit.space !== undefined,
  );

/** The spaces holding a reduced rebel army, one entry per space (A65's choice). */
export const reducedRebelSpaces = (G: ImperialElegyState): SpaceId[] => [
  ...new Set(reducedRebelArmies(G).map((unit) => unit.space as SpaceId)),
];

export const isEliteKind = (kind: string): boolean => ["eliteCorps", "zouave", "eliteColonialEf"].includes(kind);

export const isNavalKind = (kind: string): boolean => ["squadron", "dreadnought"].includes(kind);

export const controlledBy = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control === power) return true;
  // Minor allies count for flashpoint domination (3.3) but not for keys.
  if (state.control !== null && state.control !== undefined && !isPower(state.control)) {
    return state.ally === power;
  }
  return false;
};

/** Control for key counting, manpower and NGs. Minor allies never count. */
export const ownsKey = (G: ImperialElegyState, space: SpaceId, power: Power): boolean =>
  G.spaces[space]?.control === power;

export const isHomeSpace = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  const def = SPACES[space];
  if (!def) return false;
  if (G.spaces[space]?.homeOverride === power) return true;
  if (def.home === power) return true;
  if (def.minorHome !== null && def.minorHome !== undefined && def.home === power) return true;
  // A GE unification space becomes a permanent home space.
  return power === "GE" && def.flashpoints?.includes("germany") === true && G.spaces[space]?.control === power && G.powers.GE.unified === true;
};

export const germanHomeSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES).filter((s) => s.home === "GE" || (s.flashpoints?.includes("germany") && G.powers.GE.unified)).map((s) => s.id);

export const italianKeys = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy") || s.home === "AU" && s.id === "lombardy").map((s) => s.id);

/** 22.2/22.4: the printed Italian unification spaces, in map order. */
export const italianUnificationSpaces = (): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => s.flashpoints?.includes("italy") === true)
    .map((s) => s.id);

/** 22.4: where a unified Italy's standing army and naval units redeploy. */
export interface ItalianRedeployPlan {
  /** 22.4: "one Italian standing army is placed in Rome". */
  rome: SpaceId;
  /** Up to two Italian spaces adjacent to player-controlled spaces. */
  adjacent: SpaceId[];
  /** "Naples or Piedmont if Naples is not Italian controlled." */
  naval: SpaceId | null;
}

/**
 * 22.4: one standing army to Rome, two to spaces adjacent to player-controlled ones, naval
 * to Naples or Piedmont. Pure: unification spaces in printed order (Piedmont, Lombardy, …).
 */
export const italianRedeployPlan = (G: ImperialElegyState): ItalianRedeployPlan => {
  const held = (space: SpaceId): boolean => G.spaces[space]?.control === "IT";
  const adjacentToPlayer = (space: SpaceId): boolean =>
    neighboursOf(space).some((next) => {
      const def = SPACES[next];
      return def !== undefined && def.type !== "navalBox" && isPower(G.spaces[next]?.control);
    });
  const adjacent = italianUnificationSpaces()
    .filter((id) => id !== "rome" && held(id) && adjacentToPlayer(id))
    .slice(0, 2);
  const naval = held("naples") ? "naples" : held("piedmont") ? "piedmont" : null;
  return {rome: "rome", adjacent, naval};
};

/** 22.2: "Italy gains three standing armies and one naval squadron." */
export const ITALIAN_STANDING_ARMIES = 3;

/** 22.2/22.3.1 + counter mix: three standing armies plus the two reserve armies the Italy table can grant. */
export const ITALIAN_ARMY_COUNTER_MAX = 5;

/** 22.2/22.3.1: the army counters beyond the three standing armies. */
export const ITALIAN_RESERVE_ARMY_MAX = ITALIAN_ARMY_COUNTER_MAX - ITALIAN_STANDING_ARMIES;

/** 22.2/22.3.1: Italy prints three squadrons and gains extra ones from the table, beyond its one starting squadron. */
export const ITALIAN_EXTRA_NAVAL_MAX = 2;

/**
 * 22.2: "All Italian minor powers cease to exist" — permanently eliminated (33.1's
 * `eliminatedMinors`), so the end phase and the 30.1 orphan sweep agree.
 */
export const ITALIAN_MINOR_POWERS: ReadonlySet<string> = new Set([
  "Sardinia-Piedmont",
  "Two Sicilies",
  "Tuscany",
  "Papal States",
]);

/**
 * 22.2/22.3.1/4.2: how many Italian army counters may be in play — the printed five
 * (three standing + two reserve), with the Kingdom of Italy table's grants capped.
 */
export const italianArmyTarget = (G: ImperialElegyState): number =>
  Math.min(
    ITALIAN_ARMY_COUNTER_MAX,
    ITALIAN_STANDING_ARMIES + Math.max(0, Math.min(ITALIAN_RESERVE_ARMY_MAX, G.italyReinforcements?.armies ?? 0)),
  );

/** 22.2/22.4: an Italian space that can receive a redeployed unit — Italian controlled, not enemy occupied, no foreign unit. */
export const italianSpacePlaceable = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control !== "IT") return false;
  if (state.occupiedBy !== null && state.occupiedBy !== undefined && state.occupiedBy !== "IT") return false;
  return state.units.every((id) => G.units[id]?.owner === "IT");
};

/**
 * 22.4: Rome, the two frontier spaces, then any other Italian-held unification space;
 * `greatWarFlow#redeployItaly` and the 20.3 rebuild share it so they cannot drift apart.
 */
export const italianArmyDeploySpaces = (G: ImperialElegyState): SpaceId[] => {
  const plan = italianRedeployPlan(G);
  const spaces: SpaceId[] = [];
  const add = (id: SpaceId): void => {
    if (!spaces.includes(id)) spaces.push(id);
  };
  add(plan.rome);
  for (const id of plan.adjacent) add(id);
  for (const id of italianUnificationSpaces()) add(id);
  return spaces.filter((id) => italianSpacePlaceable(G, id));
};

/** 22.4: "Italian naval units are always placed in Naples or Piedmont if Naples is not Italian controlled." */
export const italianNavalDeploySpace = (G: ImperialElegyState): SpaceId | null => {
  const plan = italianRedeployPlan(G);
  for (const space of [plan.naval, "naples", "piedmont"]) {
    if (space !== null && italianSpacePlaceable(G, space)) return space;
  }
  return null;
};

/** Italian minor-power spaces still held by a minor (Papal Influence's "any Italian minor power"); unified "IT" control is excluded. */
export const italianMinorSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => s.flashpoints?.includes("italy"))
    .map((s) => s.id)
    .filter((id) => {
      const control = G.spaces[id]?.control;
      return typeof control === "string" && MINOR_POWER_HOMES[control] !== undefined;
    });

/** The Papal States' home space (Rome), which the Papal Influence card allies. */
export const PAPAL_STATES_SPACE: SpaceId = "rome";

/** 33.5: "If RU takes Istanbul, Ankara becomes the OT capital"; every capital lookup goes through here (29.1, 30.1). */
export const capitalOf = (G: ImperialElegyState, power: Power): SpaceId =>
  power === "OT" && G.persistent.otCapital === "ankara" ? "ankara" : POWER_DEFS[power].capital;

/** 30.1: the subcapital, when the power has one (AU, RU, OT). */
export const subcapitalOf = (power: Power): SpaceId | undefined => POWER_DEFS[power].subcapital;

/** 29.1: a belligerent that cannot trace a LoC to its capital is blockaded; an enemy-held capital cannot be traced to at all. */
export const isBlockaded = (G: ImperialElegyState, power: Power): boolean => {
  const capital = capitalOf(G, power);
  const state = G.spaces[capital];
  if (!state) return false;
  // An enemy unit sitting on the capital severs the trace even while the
  // control marker still belongs to the power (occupation, 15.3).
  const occupier = state.occupiedBy;
  if (occupier !== null && occupier !== undefined && occupier !== power) {
    if (!isPower(occupier) || atWar(G, power, occupier)) return true;
  }
  if (!friendlySpace(G, capital, power)) return true;
  return !hasLoc(G, power, capital, {});
};

/**
 * The minor powers allied to `power`, de-duplicated by name: 4.2.1 caps a player at
 * five allies, and a minor controlling several spaces is still one ally.
 */
export const minorAlliesOf = (G: ImperialElegyState, power: Power): string[] => [
  ...new Set(
    Object.values(G.spaces)
      .filter((state) => state.ally === power && state.control !== power && state.control !== null && !isPower(state.control))
      .map((state) => state.control as string),
  ),
];

export const minorAllyHome = (G: ImperialElegyState, power: Power, minor: string): SpaceId | undefined => {
  const home = MINOR_POWER_HOMES[minor];
  if (home && G.spaces[home]?.ally === power) return home;
  return Object.values(G.spaces).find((s) => s.ally === power && s.control === minor) ? home : home;
};

export const allianceOf = (box: AllianceBox): "te" | "ta" | null => {
  if (box === "teAligned" || box === "teCommitted") return "te";
  if (box === "taAligned" || box === "taCommitted") return "ta";
  return null;
};

export const isCommitted = (box: AllianceBox): boolean => box === "teCommitted" || box === "taCommitted";

export const allied = (G: ImperialElegyState, a: Power, b: Power): boolean => {
  if (a === b) return true;
  const aa = allianceOf(G.powers[a].alliance);
  const bb = allianceOf(G.powers[b].alliance);
  return aa !== null && aa === bb;
};

/** 4.9.4: the participants in this war determine wartime allegiance. */
export const limitedWarSide = (war: WarState, owner: PowerOrMinor): "attacker" | "defender" | null => {
  if (owner === "IT" || owner === "Italy") {
    if (war.italyKnockedOut) return null;
    if (war.minorTarget?.minor === "Italy") return "defender";
    owner = "Italy";
  }
  if (isPower(owner)) {
    if (war.knockedOut?.some((record) => record.power === owner)) return null;
    if (war.attacker === owner || war.attackerAllies.includes(owner)) return "attacker";
    if (war.defender === owner || war.defenderAllies.includes(owner)) return "defender";
  } else {
    if (war.attackerMinors.includes(owner)) return "attacker";
    if (war.defenderMinors.includes(owner)) return "defender";
  }
  return null;
};

export const atWar = (G: ImperialElegyState, a: Power, b: Power): boolean => {
  if (a === b) return false;
  // The Great War supersedes limited wars for alliance purposes.
  if (G.gw?.active) {
    const aSide = G.gw.te.includes(a) ? "te" : G.gw.ta.includes(a) ? "ta" : null;
    const bSide = G.gw.te.includes(b) ? "te" : G.gw.ta.includes(b) ? "ta" : null;
    if (aSide !== null && bSide !== null) return aSide !== bSide;
  }
  const war = G.war;
  if (war !== null) {
    const aSide = limitedWarSide(war, a);
    const bSide = limitedWarSide(war, b);
    return aSide !== null && bSide !== null && aSide !== bSide;
  }
  return false;
};

/** Rule 26.3: the GW side a non-player major (US / unified Italy) fights on. */
export const gwMajorSide = (G: ImperialElegyState, major: "IT" | "US"): "te" | "ta" | null => {
  if (!G.gw?.active) return null;
  const entered = major === "US" ? G.gw.usIn : G.gw.italyIn;
  if (!entered) return null;
  const raw = major === "US" ? G.flags.usSide : G.flags.italySide;
  return raw === "te" || raw === "ta" ? raw : null;
};

/** 30.1: the GW side a player power fights for (null when neutral); `components/battleSides.ts` answers "my side?" the same way. */
export const gwSideOfPower = (G: ImperialElegyState, power: Power): GwSide | null =>
  !G.gw?.active ? null : G.gw.te.includes(power) ? "te" : G.gw.ta.includes(power) ? "ta" : null;

/**
 * 26.3: a US/Italian major fights on `power`'s Great War side.  The units stay on
 * their own budget, but they may join the player's land battle, so the battle gate
 * and the support window must recognise them.
 */
export const gwMajorOnPowerSide = (
  G: ImperialElegyState,
  power: Power,
  owner: unknown,
): owner is "US" | "IT" => {
  const major = owner === "US" || owner === "United States" ? "US"
    : owner === "IT" || owner === "Italy" ? "IT"
      : null;
  if (major === null) return false;
  const side = gwMajorSide(G, major) ?? gwNonPlayerSide(G, major);
  const mine = gwSideOfPower(G, power);
  return side !== null && mine !== null && side === mine;
};

/**
 * Whether `owner` is an enemy of `power` in battle. 15.4: an allied minor fights for its
 * controller, resolved before `atWar`, so a controller cannot attack its own minor ally.
 */
/** 13.1.1 / 21.2: a rebel in a liberation target's space is friendly to the attacker; all others stay hostile. */
export const liberationWarRebelsFriendlyTo = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const war = G.war;
  if (war === null || war.warAim !== "liberation") return false;
  if (war.attacker !== power && !war.attackerAllies.includes(power)) return false;
  return war.objectives.includes(space);
};

export const hostileOwner = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
  space?: SpaceId,
): boolean => {
  if (isPower(owner)) return atWar(G, power, owner);
  if (typeof owner === "string" && owner.startsWith("REBEL:")) {
    if (space !== undefined && liberationWarRebelsFriendlyTo(G, power, space)) return false;
    return true;
  }
  if (owner === "US" || owner === "IT") {
    if (owner === "IT" && G.war && !G.gw?.active) {
      const italy = limitedWarSide(G.war, owner);
      const mine = limitedWarSide(G.war, power);
      return italy !== null && mine !== null && italy !== mine;
    }
    // 32.4: a declared non-player major is an enemy of the opposing alliance
    // even before its own entry flag is read (the declaration sets both).
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) {
      const mine = gwSideOfPower(G, power);
      return mine !== null && mine !== declared;
    }
    const side = gwMajorSide(G, owner);
    if (side !== null) {
      const mine = gwSideOfPower(G, power);
      return mine !== null && mine !== side;
    }
  }
  if (isMinorPowerOwner(owner)) {
    // 32.4: a declared non-player fights for the alliance whose marker was placed in its home.
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) {
      const mine = gwSideOfPower(G, power);
      return mine !== null && mine !== declared;
    }
    const controller = minorController(G, owner);
    if (controller !== null) return atWar(G, power, controller);
    // 15.4: a minor fighting on my side of the live war is a comrade, not a target.
    // `legalLandBattleTarget` and `spaceHostileTo` already read the rosters; this
    // branch used to fall through to "hostile", so an independent ally's counter
    // (Japan beside the UK, say) cut LoCs and counted as an enemy fleet.
    if (G.war !== null) {
      const minorSide = limitedWarSide(G.war, owner);
      const mine = limitedWarSide(G.war, power);
      if (minorSide !== null && mine !== null && minorSide === mine) return false;
    }
    // 32.3: during the Great War a neutral non-player is not a legal target.
    // Before the war the permissive behaviour is kept for the limited-war
    // paths that resolve the declaration first.
    if (G.gw?.active === true) return false;
  }
  return true;
};

/**
 * 12.16 / 13.4 / 15.2.6: outside wartime only rebels; in a war, an enemy player or a
 * belligerent non-player (13.4). Neutral non-players stay illegal; the GW uses `G.gw`.
 */
export const legalLandBattleTarget = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
  space?: SpaceId,
): boolean => {
  if (isPower(owner)) return atWar(G, power, owner);
  if (typeof owner !== "string") return false;
  if (owner.startsWith("REBEL:")) return hostileOwner(G, power, owner, space);
  if (owner === "US" || owner === "IT") return hostileOwner(G, power, owner);
  // The GW tracks belligerency on `G.gw`, not `G.war`: 32.3/32.4 send a declared power
  // through `hostileOwner` and a player-controlled minor through its controller. A rule-test
  // state may carry `G.gw` without `active`, keeping the permissive path.
  if (G.gw?.active === true) return hostileOwner(G, power, owner);
  if (G.gw !== null) return true;
  const war = G.war;
  if (war === null) return false;
  const attackingSide = war.attacker === power || war.attackerAllies.includes(power);
  const defendingSide = war.defender === power || war.defenderAllies.includes(power);
  if (attackingSide && war.defenderMinors.includes(owner)) return true;
  if (defendingSide && war.attackerMinors.includes(owner)) return true;
  const controller = minorController(G, owner);
  if (controller !== null) return atWar(G, power, controller);
  return false;
};

/** Rule 26.3: the US/Italian major whose impulse `power` is taking (own budget), if any. */
export const gwAllyImpulseFor = (G: ImperialElegyState, power: Power): "IT" | "US" | null => {
  if (!G.gw?.active || G.activePower !== power) return null;
  const slot = G.flags.gwAllyImpulse;
  return slot === "US" || slot === "IT" ? slot : null;
};

/**
 * The one place choosing the phase's CP wallet: `G.cpRemaining`, `war.budgets`, `gwBudget`,
 * or the 26.3 major's own budget. UI, validation and the bot must charge the same wallet.
 */
interface CpWallet {
  get: () => number;
  set: (value: number) => void;
}

const cpWalletFor = (G: ImperialElegyState, power: Power): CpWallet | null => {
  if (G.phase === "action") {
    return {get: () => G.cpRemaining, set: (value) => { G.cpRemaining = value; }};
  }
  if (G.phase === "wartime") {
    const war = G.war;
    if (war === null) return null;
    // 15.4.1: the Italian impulse spends Italy's own budget, which "always starts
    // at 2", not the commander's player budget.
    if (G.flags.italyImpulse === true && power === G.activePower && war.italyBudget !== undefined) {
      return {
        get: () => war.italyBudget ?? 0,
        set: (value) => { war.italyBudget = value; },
      };
    }
    return {
      get: () => war.budgets[power] ?? 0,
      set: (value) => { war.budgets[power] = value; },
    };
  }
  if (G.phase === "gwManeuver") {
    const gw = G.gw;
    const major = gwAllyImpulseFor(G, power);
    if (gw !== null && major === "US") {
      return {get: () => gw.usBudget, set: (value) => { gw.usBudget = value; }};
    }
    if (gw !== null && major === "IT") {
      return {get: () => gw.italyBudget, set: (value) => { gw.italyBudget = value; }};
    }
    return {
      get: () => G.powers[power].gwBudget ?? 0,
      set: (value) => { G.powers[power].gwBudget = value; },
    };
  }
  return null;
};

/** CP still available to `power` in the current phase (0 when there is no wallet). */
export const cpBudgetFor = (G: ImperialElegyState, power: Power): number =>
  cpWalletFor(G, power)?.get() ?? 0;

/** Charge `amount` CP against the phase's wallet; false when short or unavailable. */
export const spendCpFor = (G: ImperialElegyState, power: Power, amount: number): boolean => {
  // 12.14: the CP chain may fund only one action.  The flag is set by the
  // first CP payer after `useCpChain`; a second CP-spending action is refused.
  if (G.flags.cpChainActive === true && G.flags.cpChainActionUsed === true) return false;
  const wallet = cpWalletFor(G, power);
  if (wallet === null) return false;
  const budget = wallet.get();
  if (budget < amount) return false;
  wallet.set(budget - amount);
  if (G.flags.cpChainActive === true) G.flags.cpChainActionUsed = true;
  return true;
};

/** A088 / UK-3: a public grant of free CP for "colonial" actions only, held in the power's public flags. */
export const freeColonialCp = (G: ImperialElegyState, power: Power): number =>
  Number(G.powers[power]?.flags.freeColonialCp ?? 0);

/** UK-3's two 2 CP grants (naval and India), named so the printed restrictions stay enforceable. */
export type FreeCpGrant = "freeColonialCp" | "freeOperationCp" | "freeIndianCp" | "freeBuildCp";

export const freeGrantCp = (G: ImperialElegyState, power: Power, grant: FreeCpGrant): number =>
  Number(G.powers[power]?.flags[grant] ?? 0);

/**
 * Spend the named grants in order, then the ordinary wallet; a refused action restores
 * every grant because state is mutated only once the whole amount is covered.
 */
export const spendGrantCp = (
  G: ImperialElegyState,
  power: Power,
  amount: number,
  grants: readonly FreeCpGrant[],
): boolean => {
  let remaining = amount;
  for (const grant of grants) {
    if (remaining <= 0) break;
    const left = freeGrantCp(G, power, grant);
    const used = Math.min(left, remaining);
    if (used > 0) {
      const rest = left - used;
      if (rest > 0) G.powers[power].flags[grant] = rest;
      else delete G.powers[power].flags[grant];
    }
    remaining -= used;
  }
  if (remaining === 0) return true;
  return spendCpFor(G, power, remaining);
};

/** Spend from the free colonial grant first; returns the CP the wallet still owes. */
export const spendFreeColonialCp = (G: ImperialElegyState, power: Power, amount: number): number => {
  const left = freeColonialCp(G, power);
  const used = Math.min(left, amount);
  if (used > 0) {
    const rest = left - used;
    if (rest > 0) G.powers[power].flags.freeColonialCp = rest;
    else delete G.powers[power].flags.freeColonialCp;
  }
  return amount - used;
};

/** Charge `amount` CP against the wallet and, first, any free colonial grant. */
export const spendColonialCp = (G: ImperialElegyState, power: Power, amount: number): boolean =>
  spendGrantCp(G, power, amount, ["freeColonialCp"]);

export const enemiesOf = (G: ImperialElegyState, power: Power): Power[] =>
  POWERS.filter((p) => p !== power && atWar(G, power, p));

export const isNeutral = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].alliance === "neutral";

/** Friendly for movement/LoC purposes. */
export const friendlySpace = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control === power || state.occupiedBy === power) return true;
  if (isPower(state.control) && allied(G, state.control, power)) return true;
  if (!isPower(state.control) && state.control !== null && state.ally === power) return true;
  if (state.influence === power && state.control === null) return true;
  return false;
};

/**
 * 12.10 (March 2026 errata): an EF goes to a friendly controlled space, a friendly home
 * space or a friendly influence/control marker — no connections or LoC. "Friendly home" is
 * an own home space with `control` null; an enemy-controlled one is not friendly.
 */
export const efDestinationAllowed = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): boolean => {
  const def = SPACES[space];
  const state = G.spaces[space];
  if (!def || !state) return false;
  // An EF is a land formation; a naval box is never a legal destination.
  if (isNavalBox(space)) return false;
  if (friendlySpace(G, space, power)) return true;
  return isHomeSpace(G, space, power) && (state.control === null || state.control === undefined);
};

/**
 * 4.9.4 / 12.4: a friendly port is a port space controlled or occupied by the power or
 * an ally; influence alone does not make one.
 */
export const friendlyPort = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const def = SPACES[space];
  const state = G.spaces[space];
  if (!def || !state || isNavalBox(space) || (def.ports?.length ?? 0) === 0) return false;
  if (state.control === power || state.occupiedBy === power) return true;
  if (isPower(state.control) && allied(G, state.control, power)) return true;
  if (!isPower(state.control) && state.control !== null && state.control !== undefined && state.ally === power) return true;
  return false;
};

export const neutralSpace = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control === null) return false;
  if (isPower(state.control)) return !friendlySpace(G, space, power) && !atWar(G, power, state.control);
  return state.ally !== power;
};

/** 15.3: the occupation marker counts on its own, and so does a land unit (never naval); shared by 30.1 and the Italian home-key check. */
export const occupyingOwners = (G: ImperialElegyState, space: SpaceId): PowerOrMinor[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const out: PowerOrMinor[] = [];
  if (state.occupiedBy !== null && state.occupiedBy !== undefined) out.push(state.occupiedBy);
  for (const id of state.units) {
    const unit = G.units[id];
    if (!unit || unit.naval === true) continue;
    if (!out.includes(unit.owner)) out.push(unit.owner);
  }
  return out;
};

/** The players present in a space by land unit, in 15.3 occupation terms. */
const landOccupants = (G: ImperialElegyState, space: SpaceId): PowerOrMinor[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const out = new Set<PowerOrMinor>();
  for (const id of state.units) {
    const unit = G.units[id];
    if (!unit || unit.naval === true) continue;
    if (isPower(unit.owner) || unit.owner === "US" || unit.owner === "IT") {
      out.add(unit.owner);
      continue;
    }
    // 15.4: a minor's units move as part of its controller's actions, so a controlled
    // minor counts as that player's presence; an uncontrolled one or a rebel stands for itself.
    out.add(minorController(G, unit.owner) ?? minorUpkeepPower(G, unit.owner) ?? unit.owner);
  }
  return [...out];
};

/**
 * Whether the space's formal control marker already puts `occupant` in charge (its own,
 * an ally's, or a minor it controls), so no separate 15.3 marker is needed.
 */
const controlledFor = (G: ImperialElegyState, space: SpaceId, occupant: PowerOrMinor): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control === occupant) return true;
  if (!isPower(occupant)) return false;
  if (isPower(state.control)) return allied(G, state.control, occupant);
  if (state.control !== null) return state.ally === occupant;
  return false;
};

/** One 15.3 occupation-marker update, returned for tests and callers. */
export interface OccupationChange {
  space: SpaceId;
  before: PowerOrMinor | null;
  after: PowerOrMinor | null;
  changed: boolean;
  /** True when the update removed a marker instead of writing one. */
  cleared: boolean;
}

export interface OccupationOptions {
  /** Record even outside a war (19.10's undefended landing is an occupation). */
  force?: boolean;
}

/**
 * 15.3: in wartime the last player solely in a space occupies it. Only `occupiedBy` is
 * written (control is never overwritten), naval units never occupy, and a control-backed
 * space keeps no marker; a marker survives its units leaving. The wrapper adds 33.2.2.
 */
const recordOccupationMarker = (
  G: ImperialElegyState,
  space: SpaceId,
  options: OccupationOptions = {},
): OccupationChange => {
  const state = G.spaces[space];
  const before = state?.occupiedBy ?? null;
  const unchanged = (): OccupationChange => ({space, before, after: before, changed: false, cleared: false});
  if (!state || isNavalBox(space)) return unchanged();
  const wartime = options.force === true || G.war !== null || G.gw?.active === true;
  if (!wartime) return unchanged();
  let occupants = landOccupants(G, space);
  // 21.4: "the space cannot be occupied until the rebels are eliminated, unless the
  // rebels are friendly to the attacker" — friendly rebels do not block the marker.
  const playerOccupants = occupants.filter(
    (owner) => isPower(owner) || owner === "US" || owner === "IT",
  );
  if (playerOccupants.length === 1 && occupants.length > 1) {
    const sole = playerOccupants[0];
    if (
      isPower(sole) &&
      occupants.every(
        (owner) =>
          isPower(owner) || owner === "US" || owner === "IT" ||
          liberationWarRebelsFriendlyTo(G, sole, space),
      )
    ) {
      occupants = playerOccupants;
    }
  }
  // Two or more players share the space: nobody solely occupies it, so the existing
  // marker is left to the battle/trench logic.
  if (occupants.length > 1) return unchanged();
  if (occupants.length === 1) {
    const occupant = occupants[0];
    // 15.3 speaks of the last *player* solely in the space: a lone independent minor
    // or rebel gives no marker and does not end the previous player's occupation.
    if (!isPower(occupant) && occupant !== "US" && occupant !== "IT") return unchanged();
    if (controlledFor(G, space, occupant)) {
      // Formally controlled by the sole occupant (or its side): any marker is now
      // redundant. Clearing it is the "until another player ... controls the space"
      // half of 15.3 — the controller marching back ends an enemy's occupation.
      if (before === null) return unchanged();
      state.occupiedBy = null;
      // 33.3 Cultural Symbol: liberation closes the occupation episode, so a later
      // enemy occupation can cost a point again ("this can happen multiple times").
      if (space === "paris") settleCulturalSymbolLoss(G);
      return {space, before, after: null, changed: true, cleared: true};
    }
    if (before === occupant) return unchanged();
    state.occupiedBy = occupant;
    if (space === "paris") settleCulturalSymbolLoss(G);
    return {space, before, after: occupant, changed: true, cleared: false};
  }
  // No land unit: 15.3 keeps the occupation marker in place.
  return unchanged();
};

/** 15.3 plus `settleIndiaOccupation`'s 33.2.2 clause; see `recordOccupationMarker`. */
export const recordOccupation = (
  G: ImperialElegyState,
  space: SpaceId,
  options: OccupationOptions = {},
): OccupationChange => {
  const change = recordOccupationMarker(G, space, options);
  settleIndiaOccupation(G);
  return change;
};

/**
 * An owner that can force a 30.1 surrender: an enemy power, or a US/unified-Italy major
 * on the other side. A neutral minor or a rebel never does.
 */
const capitalEnemy = (G: ImperialElegyState, power: Power, owner: PowerOrMinor): boolean => {
  if (isPower(owner)) return !G.powers[owner].eliminated && atWar(G, power, owner);
  if (owner === "US" || owner === "IT") return hostileOwner(G, power, owner);
  return false;
};

/**
 * 30.1: surrender at stability 0 or an occupied capital; AU/RU/OT need both capital and
 * subcapital. Capital from `capitalOf`, occupation from `occupyingOwners` (15.3).
 */
export const capitalOccupiedByEnemy = (G: ImperialElegyState, power: Power): boolean => {
  const occupiedByEnemy = (space: SpaceId): boolean =>
    occupyingOwners(G, space).some((owner) => capitalEnemy(G, power, owner));
  const capital = capitalOf(G, power);
  if (!occupiedByEnemy(capital)) return false;
  const subcapital = subcapitalOf(power);
  if (subcapital === undefined || subcapital === capital) return true;
  return occupiedByEnemy(subcapital);
};

/** 30.1: eliminate every living GW belligerent whose capital (and subcapital) is enemy-held; idempotent. */
export const resolveCapitalSurrenders = (G: ImperialElegyState, ctx?: Ctx): Power[] => {
  const eliminated: Power[] = [];
  if (!G.gw?.active) return eliminated;
  for (const power of POWERS) {
    if (G.powers[power].eliminated || !G.gw.belligerents.includes(power)) continue;
    if (!capitalOccupiedByEnemy(G, power)) continue;
    eliminatePower(G, power, ctx, "capital");
    eliminated.push(power);
  }
  return eliminated;
};

/**
 * 5.6.1: an allied minor's home spaces are part of its controller's side for supply
 * even at peace; only an allied *minor* qualifies, not a neutral one on the route.
 */
const alliedMinorController = (
  G: ImperialElegyState,
  power: Power,
  holder: PowerOrMinor | null | undefined,
): Power | null => {
  if (holder === null || holder === undefined || isPower(holder)) return null;
  const controller = minorController(G, holder) ?? minorUpkeepPower(G, holder);
  if (controller === null || controller === power) return null;
  // The ally marker is the printed "minor ally"; a controller that merely pays
  // the minor's upkeep (an occupied minor) is not enough at peace.
  const marker = G.spaces && Object.values(G.spaces).some(
    (state) => state.control === holder && state.ally === controller,
  );
  return marker && allied(G, controller, power) ? controller : null;
};

/** 4.9.4: only allies actually participating in this war supply one another. */
const locAllies = (G: ImperialElegyState, power: Power): readonly Power[] => {
  if (G.gw?.active) {
    if (G.gw.te.includes(power)) return G.gw.te;
    if (G.gw.ta.includes(power)) return G.gw.ta;
    return [];
  }
  if (G.war !== null) {
    const attack = [G.war.attacker, ...G.war.attackerAllies].filter(isPower);
    const defence = [G.war.defender, ...G.war.defenderAllies].filter(isPower);
    if (attack.includes(power)) return attack;
    if (defence.includes(power)) return defence;
  }
  return [];
};

/**
 * 5.6 land LoC: controlled at peace, friendly held in war, occupation ahead of control
 * (15.3); narrower than movement's influence allowance.
 */
export const locFriendlySpace = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
  throughAlliedMinorSpaces = false,
): boolean => {
  const state = G.spaces[space];
  if (!state || isNavalBox(space)) return false;
  if (unitsIn(G, space).some((unit) => unit.kind === "rebelArmy")) {
    // Hostile rebels keep the space out of every LoC (21.4). 21.2/13.1.1: rebels of a
    // liberation target are friendly to the attacking side, and a space holding only
    // them counts as occupied by that side, so it traces through.
    if (!liberationWarRebelsFriendlyTo(G, power, space)) return false;
    if (landUnitsIn(G, space).every((unit) => String(unit.owner).startsWith("REBEL:"))) return true;
  }
  const allies = locAllies(G, power);
  // 12.5.1: "players can trace LoCs through allied minor power spaces" — a separate
  // allowance from the wartime rule, gated by an explicit option and applying at peace.
  const alliedMinor = (holder: PowerOrMinor | null | undefined): boolean => {
    if (!throughAlliedMinorSpaces || holder === null || holder === undefined || isPower(holder)) return false;
    const controller = minorController(G, holder) ?? minorUpkeepPower(G, holder);
    return controller === power;
  };
  if (allies.length === 0) {
    if (state.control === power) return true;
    return state.control !== null && state.control !== undefined && alliedMinor(state.control);
  }
  const holder = state.occupiedBy ?? state.control;
  if (alliedMinor(holder)) return true;
  if (isPower(holder)) return allies.includes(holder);
  if (holder === "IT" || holder === "US") {
    const side = gwMajorSide(G, holder);
    return side !== null && (side === "te" ? G.gw!.te : G.gw!.ta).includes(power);
  }
  if (holder !== null && holder !== undefined) {
    const controller = minorController(G, holder) ?? minorUpkeepPower(G, holder);
    return controller !== null && allies.includes(controller);
  }
  return isPower(state.influence) && allies.includes(state.influence);
};

const connectionPassable = (
  G: ImperialElegyState,
  from: SpaceId,
  to: SpaceId,
  power: Power,
  landOnly: boolean,
  respectNavalGates = true,
  throughAlliedMinorSpaces = false,
): boolean => {
  if (landOnly && (isNavalBox(from) || isNavalBox(to) || connectionBetween(from, to)?.type === "sea")) return false;
  const state = G.spaces[to];
  if (!state) return false;
  if (isNavalBox(to)) {
    // A sea LoC must respect the same straits as naval movement — Suez (3.4/12.3) and
    // the Dardanelles (3.4.1) — or a blockaded capital could trace through a closed canal.
    if (respectNavalGates && !navalHopPassable(G, power, from, to)) return false;
    // 5.6: "naval boxes are never controlled; they can always be traced
    // through, provided they don't contain enemy units in wartime."
    if (spaceHostileTo(G, power, to)) return false;
    return true;
  }
  return locFriendlySpace(G, to, power, throughAlliedMinorSpaces);
};

/** Breadth-first LoC trace. */
export const hasLoc = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  options: {
    landOnly?: boolean;
    requireTwoSources?: boolean;
    capitalOnly?: boolean;
    /** Follow Suez and Dardanelles closures on sea hops (default true). */
    respectNavalGates?: boolean;
    /** 12.5.1: trace through an allied minor's spaces (influence placement only). */
    throughAlliedMinorSpaces?: boolean;
  } = {},
): boolean => {
  if (!G.spaces[from]) return false;
  const isSource = (space: SpaceId): boolean => options.capitalOnly
    ? space === capitalOf(G, power) && G.spaces[space]?.control === power && locFriendlySpace(G, space, power)
    : isSupplySource(G, power, space, options.requireTwoSources ?? true, options.respectNavalGates ?? true);
  const visited = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current !== from && isSource(current)) return true;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      if (
        !connectionPassable(
          G,
          current,
          next,
          power,
          options.landOnly ?? false,
          options.respectNavalGates ?? true,
          options.throughAlliedMinorSpaces ?? false,
        )
      ) {
        continue;
      }
      visited.add(next);
      queue.push(next);
    }
  }
  return isSource(from);
};

/**
 * 15.2.3 / 27.5: a reserve army deploys on the main map, in a space the acting
 * player controls or occupies, with a land-only LoC. One predicate for the
 * ordinary war, the Great War and their board controls.
 */
export const deployReserveSpaceProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): "main-map" | "control" | "land-loc" | null => {
  const def = SPACES[space];
  if (!def || isNavalBox(space) || def.submap !== "main") return "main-map";
  const state = G.spaces[space];
  if (!state) return "main-map";
  if (state.control !== power && state.occupiedBy !== power) return "control";
  if (!hasLoc(G, power, space, {landOnly: true})) return "land-loc";
  return null;
};

/** 3.2.1–3.2.2: square/star spaces are keys even without a display track type. */
export const isKeySpace = (G: ImperialElegyState, space: SpaceId): boolean => {
  const def = SPACES[space];
  return def !== undefined && !isNavalBox(space) &&
    (["key", "capital", "subcapital"].includes(def.type) || effectiveKeyType(G, space) !== undefined);
};

export const isSupplySource = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  requireTwoSources = true,
  respectNavalGates = true,
): boolean => {
  // 5.6: a supply source is a friendly-controlled, fortified **home key** of the
  // power or of a home key behind an ally's home space.  A home *territory*
  // (no key type) is never a source by itself; the track-type override a card
  // may write is honoured by `isKeySpace`/`effectiveKeyType`.
  const ownHomeKey = (id: SpaceId): boolean =>
    isKeySpace(G, id) && ownsKey(G, id, power) && isHomeSpace(G, id, power) && locFriendlySpace(G, id, power);
  if (!ownHomeKey(space)) return false;
  if (!requireTwoSources) return true;
  // A supply source needs a LoC to at least one other controlled home key.
  // 5.6: a LoC is "an uninterrupted chain of land connections and/or naval
  // boxes", so the second home key may lie across the sea.
  const visited = new Set<SpaceId>([space]);
  const queue = [space];
  while (queue.length) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      if (!connectionPassable(G, current, next, power, false, respectNavalGates)) continue;
      if (ownHomeKey(next)) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

export const brokenLoc = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  !isNavalBox(space) && !hasLoc(G, power, space);

// Stacking (5.5) and start-of-impulse penalties (5.5.3 / 5.6.2)

/**
 * 5.5.1: 3 armies on main-map land, 2 elsewhere, 2 in OT home spaces (Europe included);
 * ECs and EFs never count (5.5.2). North Africa counts as main map; OT applies first.
 * The South is the printed exception: 32.1 puts 3 US armies there on entry, so the
 * space must hold them (only the US may enter it anyway).
 */
export const landStackingLimit = (space: SpaceId): number => {
  if (SPACES[space]?.home === "OT") return 2;
  if (space === "the-south") return 3;
  if (SPACES[space]?.submap === "main") return 3;
  return 2;
};

/** 5.5.4 Naval stacking: no limit in naval boxes, ports hold at most 4. */
export const PORT_NAVAL_LIMIT = 4;

/** Land armies in a space, counting every owner (stacking is per space). */
export const armyCountIn = (G: ImperialElegyState, space: SpaceId): number =>
  landUnitsIn(G, space).filter((u) => isArmyKind(u.kind)).length;

/** The counters in `space` that can take a step loss for this penalty. */
const penaltyCandidates = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
  naval: boolean,
): Unit[] =>
  unitsIn(G, space).filter(
    (unit) =>
      unit.owner === power &&
      unit.steps > 0 &&
      (naval ? unit.naval === true : isArmyKind(unit.kind)),
  );

export type ImpulsePenaltyCause = "overstack" | "brokenLoc";

/** One stack that must lose a step at the start of `power`'s impulse. */
export interface ImpulsePenalty {
  space: SpaceId;
  cause: ImpulsePenaltyCause;
  /** Units that may take the step, in deterministic order (owner chooses). */
  candidates: string[];
}

/** True when the space is over its land or port stacking limit. */
export const isOverstacked = (G: ImperialElegyState, space: SpaceId): boolean => {
  const def = SPACES[space];
  if (!def || def.type === "navalBox") return false;
  if (armyCountIn(G, space) > landStackingLimit(space)) return true;
  return navalUnitsIn(G, space).length > PORT_NAVAL_LIMIT;
};

/** 5.5.3 / 5.5.4: over the limit with a step-bearing unit of the power (armies, or ships in a port). */
export const overstackedSpaces = (G: ImperialElegyState, power: Power): SpaceId[] =>
  Object.keys(G.spaces).filter(
    (space) =>
      isOverstacked(G, space) &&
      penaltyCandidates(G, space, power, false).length + penaltyCandidates(G, space, power, true).length > 0,
  );

/**
 * 5.6.2 broken-LoC spaces for a power in wartime/GW: a space where one of its armies
 * cannot trace to a supply source. Peacetime broken LoCs displace instead (5.6.3).
 */
export const brokenLocSpaces = (G: ImperialElegyState, power: Power): SpaceId[] => {
  if (G.war === null && !G.gw?.active) return [];
  return Object.keys(G.spaces).filter(
    (space) =>
      !isNavalBox(space) &&
      penaltyCandidates(G, space, power, false).length > 0 &&
      brokenLoc(G, power, space),
  );
};

// Movement-end stacking (5.5.3) and 28.1.5 trench exits

/** Why a movement may not end in a space (5.5.3 / 5.5.4). */
export type MovementEndReason = "armyStacking" | "portCapacity";

/**
 * 5.5.3: would `arrivingArmies` more armies end `space` over its limit? The shared army
 * half of the movement-end guard, for callers that create counters (drafts).
 */
export const armyEndProblem = (
  G: ImperialElegyState,
  space: SpaceId,
  arrivingArmies: number,
): MovementEndReason | null => {
  const def = SPACES[space];
  if (!def || def.type === "navalBox" || arrivingArmies <= 0) return null;
  if (armyCountIn(G, space) + arrivingArmies > landStackingLimit(space)) return "armyStacking";
  return null;
};

/** 3.2.8: only naval units and EFs may enter a naval base; armies and elite corps are barred. */
export const armyBarredFromNavalBase = (space: SpaceId, kind: Unit["kind"]): boolean => {
  const def = SPACES[space];
  if (!def) return false;
  if (def.type !== "navalBase") return false;
  return isArmyKind(kind) || kind === "eliteCorps";
};

/** 5.5.3 / 5.5.4: only the destination is validated (passing through is legal); a port naval battle is the caller's exception. */
export const movementEndProblem = (
  G: ImperialElegyState,
  space: SpaceId,
  arriving: readonly Unit[],
): MovementEndReason | null => {
  const def = SPACES[space];
  if (!def || def.type === "navalBox") return null;
  const newcomers = arriving.filter((unit) => unit.space !== space);
  const armies = newcomers.filter((unit) => unit.naval !== true && isArmyKind(unit.kind)).length;
  if (armyEndProblem(G, space, armies) !== null) return "armyStacking";
  const ships = newcomers.filter((unit) => unit.naval === true).length;
  if (ships > 0 && navalUnitsIn(G, space).length + ships > PORT_NAVAL_LIMIT) return "portCapacity";
  return null;
};

/** A094: a space currently containing a Boxer rebel army on the board. */
export const containsBoxerArmy = (G: ImperialElegyState, space: SpaceId): boolean =>
  (G.spaces[space]?.units ?? []).some((id) => G.units[id]?.owner === "REBEL:Boxer" && G.units[id]?.kind === "rebelArmy");

/**
 * 12.15: "this movement must end in spaces that the player controls (or
 * uncontrolled spaces with influence). Remember that going into or through allied
 * spaces is never allowed outside of wartime."
 */
export const redeploySpaceHeld = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const state = G.spaces[space];
  if (!state || isNavalBox(space)) return false;
  if (state.control === power || (state.control === null && state.influence === power)) return true;
  // A94 The Boxer Rebellion: "all player units can enter spaces containing Boxer armies."
  if (containsBoxerArmy(G, space)) return true;
  // Errata 4.9.1: an own home space with a pacification marker or rebel armies
  // still counts as controlled for peacetime movement even without a control marker.
  return isHomeSpace(G, space, power) && (hasPacificationMarker(G, space) || hasLiveRebelArmy(G, space));
};

/** 12.15: land/rail through controlled and influence spaces, ending in one; enemies block, rebels stop the move. */
export const redeployLandPath = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => {
  if (from === to) return false;
  if (isNavalBox(from) || isNavalBox(to)) return false;
  const held = (id: SpaceId): boolean => redeploySpaceHeld(G, power, id);
  const enterable = (id: SpaceId): boolean => {
    if (!held(id)) return false;
    const state = G.spaces[id];
    return !(state?.units ?? []).some((unitId) => {
      const unit = G.units[unitId];
      if (!unit) return false;
      if (unit.owner === power) return false;
      if (isPower(unit.owner)) return !allied(G, unit.owner, power);
      // Non-player units never block passage; a rebel space stops the move below.
      return false;
    });
  };
  const hasRebels = (id: SpaceId): boolean =>
    (G.spaces[id]?.units ?? []).some((unitId) => G.units[unitId]?.owner.startsWith("REBEL:"));
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      const connection = connectionBetween(current, next);
      if (!connection || connection.type === "sea") continue;
      seen.add(next);
      if (!enterable(next)) continue;
      if (next === to) return true;
      if (hasRebels(next)) continue;
      queue.push(next);
    }
  }
  return false;
};

/** The subset of a Great War maneuver request this validator needs. */
export interface ManeuverDestinationRequest {
  kind: string;
  to?: SpaceId;
  unitId?: string;
  unitIds?: string[];
  allyUnitIds?: string[];
}

/** 27.5 destination checks: 5.5.3/5.5.4 stacking and 28.1.5's trench exit; the flow owns the other legality. */
export const maneuverDestinationProblem = (
  G: ImperialElegyState,
  power: Power,
  request: ManeuverDestinationRequest,
): string | null => {
  const to = request.to;
  if (typeof to !== "string" || !G.spaces[to]) return null;
  // 32.5: rebels and non-rebel units cannot coexist during the GW.
  if (G.gw?.active && G.spaces[to].rebellion) {
    return "That space contains rebels (32.5: rebels and non-rebels cannot coexist during the GW)";
  }
  if (request.kind === "march" || request.kind === "rail") {
    const ids = request.unitIds ?? (request.unitId === undefined ? [] : [request.unitId]);
    const units = ids.map((id) => G.units[id]).filter((unit): unit is Unit => unit !== undefined);
    if (units.length === 0 || units.length !== ids.length || units.some((unit) => unit.naval || !unit.space)) return null;
    if (units.some((unit) => trenchExitBlocked(G, power, unit.space!, to))) {
      return "A unit leaving a trench battle space must first enter a friendly or trench space (28.1.5)";
    }
    if (movementEndProblem(G, to, units) !== null) {
      return "That move would end overstacked (5.5.3)";
    }
    return null;
  }
  if (request.kind === "naval" || request.kind === "jointNaval") {
    const units = [...(request.unitIds ?? []), ...(request.allyUnitIds ?? [])]
      .map((id) => G.units[id])
      .filter((unit): unit is Unit => unit !== undefined);
    if (units.length === 0) return null;
    // 19.0: ending in a space with enemy naval units is a contact battle, not parking.
    // The port-capacity check covers ordinary moves only (5.5.4 caps the attack).
    const contact = unitsIn(G, to).some((unit) => hostileOwner(G, power, unit.owner));
    if (!contact && movementEndProblem(G, to, units) !== null) {
      return "That move would end with too many naval units in the port (5.5.4)";
    }
  }
  return null;
};

/** 28.1.5: leaving a trench space, the first entry may not be enemy held unless it has a trench battle marker. */
export const trenchExitBlocked = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => {
  if (!G.spaces[from]?.trench) return false;
  if (G.spaces[to]?.trench) return false;
  return spaceHostileTo(G, power, to);
};

/**
 * 32.4: for a declared non-player (`G.gw.nonPlayerBelligerents`), whether it fights
 * against `power`'s alliance; `null` when it was never declared.
 */
const declaredNonPlayerHostile = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
): boolean | null => {
  const declared = gwNonPlayerSide(G, owner);
  if (declared === null) return null;
  const mine = gwSideOfPower(G, power);
  return mine !== null && mine !== declared;
};

/**
 * Whether `owner`'s marker or counter in a space is an enemy *garrison* for `power`:
 * LoC tracing (5.6), naval boxes and routes (12.3), 28.1.5 trench exits.  One answer
 * for every owner kind — a 32.4 declaration, a minor's controller or war roster, else
 * `hostileOwner` for player powers, the US/Italy majors and rebels.  A neutral,
 * unaligned minor is deliberately not an enemy here (28.1.5), while `hostileOwner`
 * keeps its permissive pre-war answer for the battle paths that resolve the
 * declaration first.
 */
export const hostileGarrisonFor = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
): boolean => {
  if (owner === power) return false;
  if (isPower(owner)) return atWar(G, power, owner);
  if (typeof owner === "string" && owner.startsWith("REBEL:")) return hostileOwner(G, power, owner);
  if (isMinorPowerOwner(owner)) {
    const declared = declaredNonPlayerHostile(G, power, owner);
    if (declared !== null) return declared;
    const side = minorController(G, owner) ?? minorUpkeepPower(G, owner);
    if (side !== null) return atWar(G, power, side);
    // 15.4.2: a non-player defending alone has no player to bind it to, so the war
    // roster is the only side it has.  `hostileOwner` already read this; the garrison
    // rule did not, so a declared war target's port was not an enemy port.
    if (G.war !== null && G.gw?.active !== true) {
      const minorSide = limitedWarSide(G.war, owner);
      const mine = limitedWarSide(G.war, power);
      if (minorSide !== null && mine !== null) return minorSide !== mine;
    }
    return false;
  }
  // The US and Italy are written both ways in state ("US"/"United States",
  // "IT"/"Italy").  The printed US home key ("the-south") carries the long form,
  // so it must not fall through to a name match that would call the South hostile.
  const major = owner === "US" || owner === "United States" ? "US"
    : owner === "IT" || owner === "Italy" ? "IT"
      : null;
  if (major !== null) {
    if (major === "IT" && G.war !== null && G.gw?.active !== true) {
      const italy = limitedWarSide(G.war, "IT");
      const mine = limitedWarSide(G.war, power);
      if (italy !== null && mine !== null) return italy !== mine;
    }
    // 32.4 declaration first, then the 26.3 entry flag; otherwise neutral.
    const declared = declaredNonPlayerHostile(G, power, major);
    if (declared !== null) return declared;
    const side = gwMajorSide(G, major);
    const mine = gwSideOfPower(G, power);
    return side !== null && mine !== null && side !== mine;
  }
  // Anything else is a label this model does not place on a side (a minor's
  // printed name without a chart row, say): not an enemy garrison.
  return false;
};

/**
 * 4.9.4 / 15.4: "friendly" in wartime follows the war's own sides, not only the
 * alliance boxes.  A player ally that joined (14.0), a minor fighting beside me
 * (15.4), a minor I control, and unified Italy on my side are all friendly even
 * when their alliance chit never moved (14.2.1 Balance of Power keeps the UK and
 * everyone who joined it neutral).  `friendlySpace` keeps its alliance-box answer:
 * movement, LoCs and ports read it, and tests pin that it ignores an ally's marker.
 * This is the side-aware companion for the gates that must recognise a war ally —
 * 19.10's assault target, 19.1's interception port and 19.2's Gibraltar crossing.
 */
export const warSideFriendlyTo = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
): boolean => {
  if (owner === power) return true;
  if (isPower(owner)) {
    if (atWar(G, power, owner)) return false;
    // 4.9.3: the GW sides live on `G.gw`, not the alliance boxes.
    if (G.gw?.active === true) {
      const mine = gwSideOfPower(G, power);
      return mine !== null && gwSideOfPower(G, owner) === mine;
    }
    if (G.war === null) return allied(G, power, owner);
    const mine = limitedWarSide(G.war, power);
    return mine !== null && limitedWarSide(G.war, owner) === mine;
  }
  if (G.war !== null && G.gw?.active !== true) {
    const mine = limitedWarSide(G.war, power);
    if (mine === null) return false;
    // 15.4.1: unified Italy fights on its ally's side.
    if (owner === "IT" || owner === "Italy") return limitedWarSide(G.war, "IT") === mine;
    if (isMinorPowerOwner(owner)) {
      const side = limitedWarSide(G.war, owner);
      if (side !== null) return side === mine;
    }
  }
  if (isMinorPowerOwner(owner)) {
    // 15.4: an allied minor follows its controller.
    const controller = minorController(G, owner) ?? minorUpkeepPower(G, owner);
    if (controller !== null) return warSideFriendlyTo(G, power, controller);
  }
  if (owner === "US" || owner === "United States" || owner === "IT" || owner === "Italy") {
    const major = owner === "US" || owner === "United States" ? "US" : "IT";
    const side = gwMajorSide(G, major);
    const mine = gwSideOfPower(G, power);
    return side !== null && mine !== null && side === mine;
  }
  return false;
};

/** The side-aware companion of `friendlySpace` for a whole space (4.9.4). */
export const warSideFriendlySpace = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.ally === power) return true;
  for (const owner of [state.occupiedBy, state.control]) {
    if (owner !== null && owner !== undefined && warSideFriendlyTo(G, power, owner)) return true;
  }
  return state.control === null && state.influence === power;
};

/** A space is enemy controlled/occupied (or garrisoned) for `power`. */
export const spaceHostileTo = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  for (const owner of [state.occupiedBy, state.control]) {
    if (owner === null || owner === undefined) continue;
    if (hostileGarrisonFor(G, power, owner)) return true;
  }
  return unitsIn(G, space).some((unit) => hostileGarrisonFor(G, power, unit.owner));
};

// 5.6.1 / 5.6.2 non-player (minor power) supply

/** True for a named minor power (not a player, the US, Italy or a rebel). */
export const isMinorPowerOwner = (owner: PowerOrMinor): owner is string =>
  typeof owner === "string" &&
  !isPower(owner) &&
  !["US", "IT", "United States", "Italy"].includes(owner) &&
  !owner.startsWith("REBEL:");

/**
 * GW-01: a power entering the Great War has its units frozen until after the
 * active player's next impulse.  `greatWarFlow.ts#advanceGwEntryLocks` clears the stamp.
 */
export const gwEntryLocked = (unit: Unit | undefined): boolean =>
  Boolean(unit && typeof unit.flags?.gwEntryLockPower === "string");

/** 12.8 / 15.4: an allied minor fights for its controller (`minorController`) even away from its home; US/Italy are 26.3 majors. */
export const commandsAlliedMinor = (
  G: ImperialElegyState,
  actor: Power,
  owner: Unit["owner"],
): boolean =>
  !isPower(owner) && owner !== "US" && owner !== "IT"
  && minorController(G, owner) === actor;

/**
 * The player controlling a minor, or null when it is independent. An alliance keeps the
 * minor's control of its spaces and records the player in `SpaceState.ally`.
 */
export const minorController = (G: ImperialElegyState, minor: string): Power | null => {
  const home = MINOR_POWER_HOMES[minor];
  if (home && isPower(G.spaces[home]?.ally)) return G.spaces[home].ally as Power;
  for (const state of Object.values(G.spaces)) {
    if (state.control === minor && isPower(state.ally)) return state.ally;
  }
  return null;
};

/**
 * 5.6.2: a controlled minor's broken-LoC step falls in its controller's impulse; an
 * independent minor on a side loses it in the first player of that side's impulse.
 */
export const minorUpkeepPower = (G: ImperialElegyState, minor: string): Power | null => {
  const controller = minorController(G, minor);
  if (controller !== null) return controller;
  const war = G.war;
  if (war === null) return null;
  if (war.attackerMinors.includes(minor)) return war.attacker;
  // Rule 15.4.2: a lone non-player defender has no player on its side, so no
  // player pays its broken-LoC step (5.6.2); `war.defender` is the non-player id then, not a seat.
  if (war.defenderMinors.includes(minor)) return isPower(war.defender) ? war.defender : null;
  return null;
};

// 30.1 formerly controlled space (post-elimination march / rail)

/**
 * Whether `owner` counts as friendly for movement: same alliance (or itself), a US/Italy
 * major on the power's GW side, or a minor they control.
 */
export const ownerFriendlyTo = (G: ImperialElegyState, power: Power, owner: PowerOrMinor): boolean => {
  if (owner === power) return true;
  if (isPower(owner)) return allied(G, power, owner);
  if (owner === "US" || owner === "IT") {
    const side = gwMajorSide(G, owner);
    if (side === null || !G.gw) return false;
    const mine = G.gw.te.includes(power) ? "te" : G.gw.ta.includes(power) ? "ta" : null;
    return mine === side;
  }
  const controller = minorController(G, owner) ?? minorUpkeepPower(G, owner);
  return controller !== null && allied(G, power, controller);
};

/**
 * 30.1: "all spaces formally controlled by the eliminated power". A GW capture keeps its
 * control marker (15.3), so a surrendered power leaves its territory recorded.
 */
export const formerlyControlledOwner = (
  G: ImperialElegyState,
  space: SpaceId,
): Power | "IT" | "US" | null => {
  const control = G.spaces[space]?.control;
  if (isPower(control)) return G.powers[control]?.eliminated === true ? control : null;
  if (control === "IT") return G.gw?.italySurrendered === true ? "IT" : null;
  // The US home key ("the-south") carries the printed minor-power name.
  if (control === "US" || control === "United States") return G.gw?.usSurrendered === true ? "US" : null;
  return null;
};

export const isFormerlyControlledSpace = (G: ImperialElegyState, space: SpaceId): boolean =>
  formerlyControlledOwner(G, space) !== null;

/**
 * 30.1: "other players may freely march through their territory" — legal while the space
 * holds no enemy land unit and no enemy occupation marker; an enemy must be fought.
 */
export const formerlyControlledMarchAllowed = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  if (!isFormerlyControlledSpace(G, space)) return false;
  const state = G.spaces[space];
  if (!state) return false;
  if (state.occupiedBy !== null && state.occupiedBy !== undefined) {
    if (!ownerFriendlyTo(G, power, state.occupiedBy)) return false;
  }
  return !state.units.some((id) => {
    const unit = G.units[id];
    return unit !== undefined && unit.naval !== true && !ownerFriendlyTo(G, power, unit.owner);
  });
};

/**
 * 30.1: those spaces "must be occupied (including by that power's former allies) before
 * players may rail through them"; the occupier must be on the railing power's side.
 */
export const formerlyControlledRailAllowed = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  if (!isFormerlyControlledSpace(G, space)) return true;
  return occupyingOwners(G, space).some((owner) => ownerFriendlyTo(G, power, owner));
};

/** 5.6.1: a non-player supply source is any home key the minor itself controls (no second key). */
export const minorSupplySource = (G: ImperialElegyState, minor: string, space: SpaceId): boolean => {
  const def = SPACES[space];
  if (!def || !isKeySpace(G, space)) return false;
  if (G.spaces[space]?.control !== minor) return false;
  const occupier = G.spaces[space].occupiedBy;
  if (occupier !== null && occupier !== undefined && occupier !== minor) {
    const supplier = minorController(G, minor) ?? minorUpkeepPower(G, minor);
    if (supplier === null || !locFriendlySpace(G, space, supplier)) return false;
  }
  return def.minorHome === minor || MINOR_POWER_HOMES[minor] === space ||
    G.spaces[space]?.independentHome?.power === minor;
};

/** Friendly spaces for a minor's LoC trace (5.6: through friendly spaces). */
export const minorFriendlySpace = (
  G: ImperialElegyState,
  minor: string,
  space: SpaceId,
): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (isNavalBox(space)) return true;
  if (state.control === minor || state.occupiedBy === minor) return true;
  const controller = minorController(G, minor);
  if (controller !== null && friendlySpace(G, space, controller)) return true;
  // Another minor's space controlled by the same player is friendly too.
  if (
    controller !== null &&
    state.control !== null &&
    !isPower(state.control) &&
    isPower(state.ally)
  ) {
    return allied(G, state.ally, controller);
  }
  return false;
};

/**
 * 5.6.1 / 5.6.2: a minor army's LoC — through its own and its controller's friendly
 * spaces to one of its home keys (no second key needed) or to its player's source.
 */
export const minorHasLoc = (G: ImperialElegyState, minor: string, from: SpaceId): boolean => {
  if (!G.spaces[from]) return false;
  const supplier = minorController(G, minor) ?? minorUpkeepPower(G, minor);
  const isSource = (space: SpaceId): boolean => {
    if (minorSupplySource(G, minor, space)) return true;
    if (supplier !== null && isSupplySource(G, supplier, space)) return true;
    return false;
  };
  if (isSource(from)) return true;
  const visited = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      // Land passes only through friendly spaces; naval boxes are always traceable
      // except an enemy-held one in wartime (5.6).
      if (isNavalBox(next)) {
        if (supplier !== null && spaceHostileTo(G, supplier, next)) continue;
      } else if (!minorFriendlySpace(G, minor, next)) continue;
      if (isSource(next)) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 5.6.1/5.6.2: a minor army out of supply (only while the minor is engaged). */
export const minorBrokenLoc = (G: ImperialElegyState, minor: string, space: SpaceId): boolean =>
  !isNavalBox(space) && minorUpkeepPower(G, minor) !== null && !minorHasLoc(G, minor, space);

// 5.6.1 Italian Exception

/** The printed Italian home keys (the unification spaces, including Rome). */
export const ITALIAN_HOME_SPACES: readonly SpaceId[] = Object.values(SPACES)
  .filter((def) => def.flashpoints?.includes("italy"))
  .map((def) => def.id);

/** 5.6.1: "any Italian controlled home key". */
export const italianControlledHomeKeys = (G: ImperialElegyState): SpaceId[] =>
  ITALIAN_HOME_SPACES.filter((id) => G.spaces[id]?.control === "IT");

/** Friendly spaces for unified Italy's LoC trace (5.6 player rules). */
export const italianFriendlySpace = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (isNavalBox(space)) {
    // 5.6: naval boxes are always traceable unless an enemy ship is in them.
    const side = gwMajorSide(G, "IT");
    if (side === null) return true;
    return !(state.units ?? []).some((id) => {
      const unit = G.units[id];
      if (!unit || unit.naval !== true) return false;
      if (isPower(unit.owner)) {
        const ownerSide = G.gw?.te.includes(unit.owner) ? "te" : G.gw?.ta.includes(unit.owner) ? "ta" : null;
        return ownerSide !== null && ownerSide !== side;
      }
      if (unit.owner === "IT") return false;
      // Neutral minors and rebels never belong to Italy's alliance.
      return true;
    });
  }
  const holder = state.occupiedBy ?? state.control;
  if (holder === "IT") return true;
  const side = gwMajorSide(G, "IT");
  if (side === null) return false;
  const members = side === "te" ? G.gw!.te : G.gw!.ta;
  if (isPower(holder)) return members.includes(holder);
  if (holder !== null && holder !== undefined) {
    const controller = minorController(G, holder);
    if (controller !== null) return members.includes(controller);
  }
  return false;
};

/** 5.6.1 Italian Exception: "any Italian controlled home key with a LoC to another one." */
export const italianSupplySource = (G: ImperialElegyState, space: SpaceId): boolean => {
  if (G.spaces[space]?.control !== "IT" || !ITALIAN_HOME_SPACES.includes(space) || !italianFriendlySpace(G, space)) return false;
  const others = italianControlledHomeKeys(G).filter((id) => id !== space);
  if (others.length === 0) return false;
  const visited = new Set<SpaceId>([space]);
  const queue: SpaceId[] = [space];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      if (!italianFriendlySpace(G, next)) continue;
      if (others.includes(next)) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 5.6.1: unified Italian units trace a player-style LoC to an Italian source. */
export const italianHasLoc = (G: ImperialElegyState, from: SpaceId): boolean => {
  if (!G.spaces[from]) return false;
  if (italianSupplySource(G, from)) return true;
  const visited = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      if (!italianFriendlySpace(G, next)) continue;
      if (italianSupplySource(G, next)) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 5.6.1/5.6.2: a unified Italian army with a broken LoC (GW only). */
export const italianBrokenLoc = (G: ImperialElegyState, space: SpaceId): boolean =>
  Boolean(G.gw?.active) && !isNavalBox(space) && !italianHasLoc(G, space);

/** IT units in `space` whose broken LoC is charged during an Italian impulse. */
const italianBrokenCandidates = (G: ImperialElegyState, space: SpaceId): Unit[] =>
  unitsIn(G, space).filter(
    (unit) => unit.owner === "IT" && unit.steps > 0 && unit.naval !== true && isArmyKind(unit.kind) && italianBrokenLoc(G, space),
  );

/** The minor armies in `space` whose broken-LoC step falls on `power`. */
const minorBrokenCandidates = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): Unit[] =>
  unitsIn(G, space).filter(
    (unit) =>
      unit.steps > 0 &&
      unit.naval !== true &&
      isArmyKind(unit.kind) &&
      isMinorPowerOwner(unit.owner) &&
      minorUpkeepPower(G, unit.owner) === power &&
      minorBrokenLoc(G, unit.owner, space),
  );

/**
 * The start-of-impulse stack penalties in deterministic space order, one step per entry
 * (5.5.3, 5.6.2); 5.6.2 charges a controlled minor's step to its controller's impulse.
 */
export const impulsePenalties = (G: ImperialElegyState, power: Power): ImpulsePenalty[] => {
  if (G.powers[power].eliminated) return [];
  const out: ImpulsePenalty[] = [];
  // 26.3's major-impulse upkeep belongs to the live 27.1 ledger flow; a state without
  // that ledger (legacy save / rule fixture) keeps the pre-26.3 check of the commanding
  // player's own stacks, so an old save is not hit with a new upkeep decision.
  const major = G.gw?.impulse !== undefined ? gwAllyImpulseFor(G, power) : null;
  if (major !== null) {
    // 26.3: taking Italy's/US's slot never charges the commanding player's own stacks
    // a second upkeep; the prompt still belongs to that seat.
    for (const space of Object.keys(G.spaces)) {
      if (isNavalBox(space)) continue;
      const units = unitsIn(G, space).filter((u) => u.owner === major && u.steps > 0);
      const armies = units.filter((u) => !u.naval && isArmyKind(u.kind));
      const stacked = units.filter((u) => u.naval || isArmyKind(u.kind));
      if (isOverstacked(G, space) && stacked.length) out.push({space, cause: "overstack", candidates: stacked.map((u) => u.id)});
      const supplied = major === "IT" ? italianHasLoc(G, space) : minorHasLoc(G, "United States", space);
      if (armies.length && !supplied) out.push({space, cause: "brokenLoc", candidates: armies.map((u) => u.id)});
    }
    return out;
  }
  for (const space of overstackedSpaces(G, power)) {
    const land = penaltyCandidates(G, space, power, false).map((u) => u.id);
    const naval = penaltyCandidates(G, space, power, true).map((u) => u.id);
    // A port can be overstacked in ships, armies or both; one step total.
    out.push({space, cause: "overstack", candidates: [...land, ...naval]});
  }
  if (G.war !== null || G.gw?.active) {
    for (const space of Object.keys(G.spaces)) {
      if (isNavalBox(space)) continue;
      const own = penaltyCandidates(G, space, power, false);
      const ownBroken = own.length > 0 && brokenLoc(G, power, space);
      const minors = minorBrokenCandidates(G, space, power);
      // 5.6.1 Italian Exception: a unified Italy's armies follow player LoC rules; their
      // step falls on the player taking Italy's own GW impulse.
      const italians = gwAllyImpulseFor(G, power) === "IT" ? italianBrokenCandidates(G, space) : [];
      if (!ownBroken && minors.length === 0 && italians.length === 0) continue;
      out.push({
        space,
        cause: "brokenLoc",
        candidates: [
          ...(ownBroken ? own.map((u) => u.id) : []),
          ...minors.map((u) => u.id),
          ...italians.map((u) => u.id),
        ],
      });
    }
  }
  return out;
};

/**
 * 5.6.3 / 5.7: the nearest friendly land space with a LoC for a displaced army —
 * deterministic breadth-first search in printed connection order; naval boxes never.
 */
export const displacementTargetForLoc = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
): SpaceId | null => {
  if (!G.spaces[from]) return null;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      seen.add(next);
      if (friendlySpace(G, next, power) && hasLoc(G, power, next)) return next;
      queue.push(next);
    }
  }
  return null;
};

/**
 * The printed key type unless an effect reclassifies it: A71 makes Egypt colonial for a
 * UK/FR winner (home-space half in `homeOverride`, counting half here).
 */
export const effectiveKeyType = (G: ImperialElegyState, space: SpaceId): KeyType | undefined => {
  const state = G.spaces[space];
  if (state?.keyTypeOverride !== undefined) return state.keyTypeOverride;
  // A71 Urabi Revolt: a legacy save may carry the `homeOverride` written before the
  // explicit key-type field existed, so derive the same colonial classification
  // dynamically instead of falling back to the printed territorial key.
  if (
    space === "egypt" &&
    (state?.control === "UK" || state?.control === "FR") &&
    state?.homeOverride === state?.control
  ) {
    return "colonial";
  }
  return SPACES[space]?.keyType;
};

/** 33.1 Zollverein: "German Unification spaces are always considered territorial keys to the GE player"; others see none. */
export const isGermanUnificationSpace = (space: SpaceId): boolean =>
  SPACES[space]?.flashpoints?.includes("germany") === true;

/**
 * The key type `power` counts: effective/Zollverein plus 3.2.1. RU/AU/OT see territorial
 * (33.6 moves OT's Arab keys to the Arab track); UK/FR/GE only with a land path to their
 * capital (16.2.5), else colonial.
 */
export const keyTypeForPower = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): KeyType | undefined => {
  const def = SPACES[space];
  if (!def) return undefined;
  // A live override (A71, scenario setup) is stronger than the board's owner rule.
  const override = G.spaces[space]?.keyTypeOverride;
  if (override !== undefined) return override;
  if (
    space === "egypt" &&
    (G.spaces[space]?.control === "UK" || G.spaces[space]?.control === "FR") &&
    G.spaces[space]?.homeOverride === G.spaces[space]?.control
  ) {
    return "colonial";
  }
  if (!["key", "capital", "subcapital"].includes(def.type)) return undefined;
  if (power === "GE" && isGermanUnificationSpace(space)) return "territorial";
  // 33.6: Tripoli/Tunisia print no key type, so OT's conditional type is the only way the
  // clause is observable; `recomputeTracks` applies the land test and others see no key.
  if (power === "OT" && SPACES[space]?.otLandLocKeyType !== undefined) {
    return SPACES[space].otLandLocKeyType;
  }
  if (OT_AUTONOMY_KEYS.has(space)) return undefined;
  // 3.2.1: the eastern empires count every key they control as territorial;
  // only the western powers classify by a continuous controlled land path to
  // their capital. The map's printed key type is not a substitute for that test.
  if (power === "RU" || power === "AU" || power === "OT") return "territorial";
  return hasControlledLandPathToCapital(G, space, power) ? "territorial" : "colonial";
};

/** 3.2.1: a contiguous controlled land path to the capital — formal control only (15.3), never by sea. */
export const hasControlledLandPathToCapital = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): boolean => {
  const capital = capitalOf(G, power);
  const visited = new Set<SpaceId>([space]);
  const queue: SpaceId[] = [space];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === capital) return true;
    for (const connection of connectionsOf(current)) {
      if (connection.type === "sea") continue;
      const next = connection.a === current ? connection.b : connection.a;
      if (visited.has(next) || isNavalBox(next) || G.spaces[next]?.control !== power) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 33.6 Local Autonomy: the two spaces that need a land LoC to count as keys. */
export const OT_AUTONOMY_KEYS: ReadonlySet<SpaceId> = new Set<SpaceId>(["tripoli", "tunisia"]);

/**
 * 33.6: the land trace must reach another OT key — the pair cannot certify each other. At
 * setup none is reachable (Egypt is independent), so both are excluded until one is.
 * The reached key must actually count: 12.11's pacification marker and a live rebel army
 * keep a space from being counted as a controlled key (`controlCountsForScoring`), so
 * neither can certify Tripoli/Tunisia while the key itself is suppressed.
 */
export const hasOtAutonomyLandLoc = (G: ImperialElegyState, space: SpaceId): boolean => {
  if (!OT_AUTONOMY_KEYS.has(space)) return true;
  const visited = new Set<SpaceId>([space]);
  const queue: SpaceId[] = [space];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (
      current !== space &&
      !OT_AUTONOMY_KEYS.has(current) &&
      ownsKey(G, current, "OT") &&
      keyTypeForPower(G, current, "OT") !== undefined &&
      controlCountsForScoring(G, current)
    ) {
      return true;
    }
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      if (!connectionPassable(G, current, next, "OT", true)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** `keyTypeForPower` plus 33.6: Tripoli/Tunisia count only once a land LoC reaches the OT keys. */
export const isTerritorialKeyForPower = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): boolean => {
  if (keyTypeForPower(G, space, power) !== "territorial") return false;
  if (power === "OT" && OT_AUTONOMY_KEYS.has(space) && !hasOtAutonomyLandLoc(G, space)) return false;
  return true;
};

/** 5.1.5 / A078: Russia's card allows any controlled space on the Asian submap. */
export const eliteColonialEfDestinationAllowed = (G: ImperialElegyState, space: SpaceId, power: Power): boolean =>
  ownsKey(G, space, power) && !hasLiveRebelArmy(G, space) &&
  (power === "RU" ? SPACES[space]?.submap === "asia" : keyTypeForPower(G, space, power) === "colonial");

/**
 * 12.4: a new fleet needs a controlled, territorial home key on the main map with a port.
 * Shared by `constructFleet` and the bot; the live key type decides (A71 can make Egypt colonial).
 */
export const fleetPlacementProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): "home" | "control" | "territorial" | "port" | null => {
  if (!isHomeSpace(G, space, power)) return "home";
  if (!ownsKey(G, space, power)) return "control";
  if (SPACES[space]?.submap !== "main" || !isTerritorialKeyForPower(G, space, power)) return "territorial";
  if (portBoxes(space).length === 0) return "port";
  return null;
};

/** Recompute keys, manpower and PP from the board. */
export const recomputeTracks = (
  G: ImperialElegyState,
  trace?: {territorial: Map<Power, SpaceId[]>; colonial: Map<Power, SpaceId[]>},
): void => {
  // 33.1 German Confederation: "Whenever GE takes control of a German unification space
  // it becomes a permanent home space." Sweeping here (the single board-reading entry
  // point) covers every treaty/conquest/GW gain, not just the annexation.
  applyGermanConfederationHomeOverrides(G);
  for (const power of POWERS) {
    G.powers[power].territorialKeys = 0;
    G.powers[power].colonialKeys = 0;
  }
  const ot = G.powers.OT;
  let otOther = 0;
  let otArab = 0;
  for (const def of Object.values(SPACES)) {
    if (def.type === "navalBox") continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    // 33.2.2: only the UK may control India, and an independent India is never a
    // key — whoever placed (or a legacy save carries) a different control marker.
    if (def.id === "india" &&
        (state.control !== "UK" || G.powers?.UK?.indiaIndependent === true)) continue;
    // 21.1: "While a space contains rebel units it cannot be controlled." Read the actual
    // units, so a stale rebellion id cannot keep a freed key suppressed.
    if (hasLiveRebelArmy(G, def.id)) continue;
    const owner = state.control;
    if (!isPower(owner)) continue;
    const keyType = keyTypeForPower(G, def.id, owner);
    if (keyType === undefined) continue;
    const crownJewel = owner === "UK" && def.id === "india" && keyType === "colonial";
    const keys = (crownJewel ? 2 : 1) - Number(hasPacificationMarker(G, def.id));
    if (keys === 0) continue;
    if (def.id === "tripoli" || def.id === "tunisia") {
      // 33.6 Local Autonomy: only the Ottomans count them, and only with a land LoC to another OT key.
      if (owner === "OT" && !hasOtAutonomyLandLoc(G, def.id)) continue;
    }
    if (owner === "OT") {
      if (ARAB_KEY_SPACES.has(def.id) || EGYPTIAN_SPACES.has(def.id)) otArab += 1;
      else otOther += 1;
      continue;
    }
    const p = G.powers[owner];
    if (keyType === "colonial") {
      p.colonialKeys += keys;
      trace?.colonial.get(owner)?.push(def.id);
    } else {
      p.territorialKeys += 1;
      trace?.territorial.get(owner)?.push(def.id);
    }
  }
  // TSRR adds +2 Russian keys.
  if (G.powers.RU.tsrr) G.powers.RU.territorialKeys += 2;
  // A032: the power with the most counters in The South keeps a permanent +1 colonial key.
  const csaWinner = G.persistent.csaColonialWinner;
  if (typeof csaWinner === "string" && (POWERS as readonly string[]).includes(csaWinner)) {
    G.powers[csaWinner as Power].colonialKeys += 1;
  }
  ot.arabKeys = otArab;
  // A07 diagnosis: stamp the refresh so the invariant can tell a stale track from a divergent one.
  G.flags.lastRecomputeTurn = G.turn;
  G.flags.lastRecomputePhase = G.phase;
  // OT Turkish keys are "all other keys"; keep territorialKeys as that total.
  ot.territorialKeys = otOther;
  for (const power of POWERS) {
    const p = G.powers[power];
    const def = POWER_DEFS[power];
    // 27.5.2/27.6: during the Great War manpower is a finite resource spent by
    // drafting. A key/marker recomputation must not restore it from the track.
    if (!G.gw?.active) {
      const keyIndex = Math.max(0, Math.min(def.keyManpower.length - 1, p.territorialKeys));
      p.manpower = def.keyManpower[keyIndex] ?? p.manpower;
      // FR Colonial Keys track 6+ prints "+1 MP".
      if (power === "FR" && p.colonialKeys >= 6) p.manpower += 1;
      const secondary = def.secondaryKeyManpower ?? def.keyManpower;
      if (power === "UK") {
        const colonialIndex = Math.max(0, Math.min(secondary.length - 1, p.colonialKeys));
        p.secondaryManpower = secondary[colonialIndex] ?? p.secondaryManpower;
      }
      if (power === "OT") {
        const arabIndex = Math.max(0, Math.min(secondary.length - 1, p.arabKeys ?? 0));
        p.secondaryManpower = secondary[arabIndex] ?? p.secondaryManpower;
      }
    }
  }
  if (!G.gw?.active) {
    // AU "A New Way Forward": +1 manpower after the base calculation, latched once by the
    // end phase when four citizenship nationalities matched (33.4: "one time bonus").
    if (auNewWayForwardGranted(G)) G.powers.AU.manpower += 1;
    // GE Imperial Germany: the one-time +1 granted at the first end phase after
    // unification stays on top of the key track.
    if (G.persistent.imperialGermany === "granted") G.powers.GE.manpower += 1;
    // A106 The Young Turks: permanent +1 Turkish manpower.
    if (G.persistent.otTwoElite === true) {
      G.powers.OT.manpower += Number(G.persistent.otManpowerBonus ?? 1);
    }
  }
  // 3.3.1: power projection derives from port control and naval units, so refresh the
  // cached track in the same pass as the keys. Idempotent; `finishBattle` and
  // `constructFleet` cover the naval changes this pass cannot see.
  refreshPowerProjection(G);
};

export const ARAB_KEY_SPACES = new Set<SpaceId>(["syria", "mecca", "baghdad", "mosul", "palestine"]);
export const EGYPTIAN_SPACES = new Set<SpaceId>(["egypt", "great-sand-sea", "sinai"]);

/** One naval box's contribution to a power's projection. */
export interface PowerProjectionPart {
  box: SpaceId;
  /** 2 when the box has both an ordinary port and a base, otherwise 1. */
  value: number;
  /** False when the European-waters three-box cap leaves this box unscored. */
  counted: boolean;
}

/** The projection readout, split into everything the printed ladder names. */
export interface PowerProjectionParts {
  /** Every box with a port or base, in board order, capped boxes included. */
  parts: PowerProjectionPart[];
  /** The port/base score before the three-European-box and naval caps. */
  claimed: number;
  /** 3.3.1: a player's projection cannot exceed naval units × 2. */
  navalCap: number;
  /** The live track value: `min(claimed, navalCap)`. */
  total: number;
}

/** 3.3.1: 1 per port, 2 with a port and base; this split lets the board explain the track value. */
export const powerProjectionParts = (G: ImperialElegyState, power: Power): PowerProjectionParts => {
  const byBox = new Map<SpaceId, {port: boolean; base: boolean}>();
  for (const def of Object.values(SPACES)) {
    if (!def.ports || def.ports.length === 0) continue;
    if (G.spaces[def.id]?.control !== power) continue;
    if (unitsIn(G, def.id).some((unit) => unit.kind === "rebelArmy")) continue;
    // 33.6 Local Autonomy: Tripoli/Tunisia count for projection only with an OT land LoC.
    if (power === "OT" && OT_AUTONOMY_KEYS.has(def.id) && !hasOtAutonomyLandLoc(G, def.id)) continue;
    for (const box of def.ports) {
      if (def.id === "egypt" && box === "indian-ocean" && G.persistent.suezCanal !== true) continue;
      const present = byBox.get(box) ?? {port: false, base: false};
      if (def.type === "navalBase" || def.navalBase === true) present.base = true;
      else present.port = true;
      byBox.set(box, present);
    }
  }
  const scored: {box: SpaceId; value: number; european: boolean}[] = [];
  for (const [box, present] of byBox) {
    scored.push({box, value: present.port && present.base ? 2 : 1, european: EUROPEAN_WATERS.has(box)});
  }
  // The three-box maximum limits scoring, not iteration order: the three best European
  // boxes count, the rest stay visible as uncounted.
  const european = scored.filter((entry) => entry.european).sort((a, b) => b.value - a.value);
  const counted = new Set(european.slice(0, 3).map((entry) => entry.box));
  const parts: PowerProjectionPart[] = scored.map((entry) => ({
    box: entry.box,
    value: entry.value,
    counted: !entry.european || counted.has(entry.box),
  }));
  const claimed = parts.filter((part) => part.counted).reduce((sum, part) => sum + part.value, 0);
  const naval = Object.values(G.units).filter((unit) => unit.naval && unit.steps > 0 && unit.space !== null &&
    (unit.owner === power || (!isPower(unit.owner) && minorController(G, unit.owner) === power))).length;
  const navalCap = naval * 2;
  return {parts, claimed, navalCap, total: Math.max(0, Math.min(claimed, navalCap))};
};

export const computePowerProjection = (G: ImperialElegyState, power: Power): number =>
  powerProjectionParts(G, power).total;

export const EUROPEAN_WATERS = new Set<SpaceId>([
  "north-atlantic",
  "baltic-sea",
  "western-mediterranean",
  "eastern-mediterranean",
  "black-sea",
]);

/**
 * 3.3.1: projection is always derived from the board, so this overwrites the cached track;
 * `recomputeTracks`, `finishBattle` and `constructFleet` call it.
 */
export const refreshPowerProjection = (G: ImperialElegyState): void => {
  for (const power of POWERS) {
    G.powers[power].flags.powerProjection = computePowerProjection(G, power);
  }
};

/** True when a live rebel army currently occupies `space` (21.1); stale rebellion ids do not count. */
export const hasLiveRebelArmy = (G: ImperialElegyState, space: SpaceId): boolean =>
  Object.values(G.units).some((unit) => unit.space === space && unit.kind === "rebelArmy");

/** 12.11, 21.1 and 33.2.2: the marker can remain while control cannot score. */
export const controlCountsForScoring = (G: ImperialElegyState, space: SpaceId): boolean =>
  !(space === "india" && G.powers.UK.indiaIndependent) &&
  !hasPacificationMarker(G, space) && !hasLiveRebelArmy(G, space);

/** The printed marker name for Italian Uprising rebels (22.1.1). */
export const ITALIAN_REBELS_MINOR = "Italian Rebels";

/** Unweighted land-connection distance; sea links and naval boxes are ignored. */
const landDistance = (from: SpaceId, to: SpaceId): number => {
  if (from === to) return 0;
  const seen = new Set<SpaceId>([from]);
  const queue: {space: SpaceId; distance: number}[] = [{space: from, distance: 0}];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current.space)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      const connection = connectionBetween(current.space, next);
      if (!connection || connection.type === "sea") continue;
      if (next === to) return current.distance + 1;
      seen.add(next);
      queue.push({space: next, distance: current.distance + 1});
    }
  }
  return Number.POSITIVE_INFINITY;
};

/** 22.1.1: Italian Uprising independence goes to the closer of Sardinia-Piedmont / Two Sicilies (ties to Piedmont). */
export const closestItalianIndependenceMinor = (space: SpaceId): "Sardinia-Piedmont" | "Two Sicilies" => {
  const piedmont = landDistance(space, "piedmont");
  const naples = landDistance(space, "naples");
  return naples < piedmont ? "Two Sicilies" : "Sardinia-Piedmont";
};

/** 22.1.1: resolve the placeholder Italian Rebel marker to its actual independence recipient. */
export const resolveWoiIndependenceMinor = (space: SpaceId, minor: string): string =>
  minor === ITALIAN_REBELS_MINOR ? closestItalianIndependenceMinor(space) : minor;

/** The printed members of a flashpoint that count: keys for every row but the Caucasus, which counts spaces. */
export const flashpointMemberCount = (G: ImperialElegyState, flashpoint: string): number => {
  // 3.3.3: after Italian unification the Italy flashpoint "ceases to exist for all purposes".
  if (flashpoint === "italy" && isItalyUnified(G)) return 0;
  const unit = FLASHPOINTS[flashpoint]?.unit ?? "keys";
  return Object.values(SPACES).filter((def) =>
    def.flashpoints?.includes(flashpoint) === true &&
    (unit === "spaces" || isKeySpace(G, def.id))).length;
};

/** How many counted members of one flashpoint each power controls. */
export const flashpointCounts = (G: ImperialElegyState, flashpoint: string): Map<Power, number> => {
  const counts = new Map<Power, number>(POWERS.map((power) => [power, 0]));
  // 3.3.3: after Italian unification the Italy flashpoint ceases to exist.
  if (flashpoint === "italy" && isItalyUnified(G)) return counts;
  const unit = FLASHPOINTS[flashpoint]?.unit ?? "keys";
  for (const def of Object.values(SPACES)) {
    if (!def.flashpoints?.includes(flashpoint)) continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    if (!controlCountsForScoring(G, def.id)) continue;
    if (unit === "keys" && !isKeySpace(G, def.id)) continue;
    for (const power of POWERS) {
      if (controlledBy(G, def.id, power)) counts.set(power, (counts.get(power) ?? 0) + 1);
    }
  }
  return counts;
};

export const flashpointController = (G: ImperialElegyState, flashpoint: string): Power[] => {
  // 3.3.3: after Italian unification the Italy flashpoint ceases to exist for all purposes.
  if (flashpoint === "italy" && isItalyUnified(G)) return [];
  if (flashpoint === "powerProjection") {
    const ranked = [...POWERS].sort((a, b) => Number(G.powers[b].flags.powerProjection ?? 0) - Number(G.powers[a].flags.powerProjection ?? 0));
    const first = Number(G.powers[ranked[0]].flags.powerProjection ?? 0);
    const second = Number(G.powers[ranked[1]].flags.powerProjection ?? 0);
    const leaders = ranked.filter((power) => Number(G.powers[power].flags.powerProjection ?? 0) === first);
    if (leaders.length > 1) return first > 0 && leaders.length === 2 ? leaders : [];
    const out: Power[] = [];
    if (first > 0) out.push(ranked[0]);
    // Ties for second place do not dominate.
    const tiedSecond = POWERS.filter((p) => p !== ranked[0] && Number(G.powers[p].flags.powerProjection ?? 0) === second);
    if (second > 0 && tiedSecond.length === 1) out.push(ranked[1]);
    return out;
  }
  const counts = flashpointCounts(G, flashpoint);
  if (flashpoint === "suez" && G.persistent.suezCanal) {
    if (!controlCountsForScoring(G, "egypt")) return [];
    const controller = G.spaces.egypt?.control;
    if (isPower(controller)) return [controller];
    // 3.4.3: "If Egypt is controlled by a minor power, the player allied with that minor
    // dominates the Suez Canal flashpoint." Egypt-held-Egypt falls through the player
    // branch, so the ally's marker decides.
    if (typeof controller === "string" && !controller.startsWith("REBEL:")) {
      const ally = minorController(G, controller);
      if (ally !== null) return [ally];
    }
  }
  const threshold = FLASHPOINTS[flashpoint]?.keys ?? 1;
  const max = Math.max(0, ...counts.values());
  if (max < threshold) return [];
  const leaders = [...counts.entries()].filter(([, n]) => n === max).map(([p]) => p);
  // Ties mean nobody dominates (3.3.2).
  return leaders.length === 1 ? leaders : [];
};

export const dominatedFlashpoints = (G: ImperialElegyState, power: Power): string[] => {
  const out: string[] = [];
  for (const key of Object.keys(FLASHPOINTS)) {
    if (key === "powerProjection" && Number(G.powers[power].flags.powerProjection ?? 0) === 0) continue;
    const controllers = flashpointController(G, key);
    if (controllers.includes(power)) out.push(key);
  }
  return out;
};

/** 3.3.1 / 20.6: projection domination adds +1 alongside event DRMs. */
export const industrializationModifier = (G: ImperialElegyState, power: Power): number => {
  const eventDrm = Number(G.powers[power].flags.industryDrm ?? 0);
  return (Number.isFinite(eventDrm) ? eventDrm : 0) +
    (flashpointController(G, "powerProjection").includes(power) ? 1 : 0);
};

export const stabilityEffect = (G: ImperialElegyState, power: Power): StabilityEffect => {
  const p = G.powers[power];
  const table = POWER_DEFS[power].stability;
  const entry = table[Math.max(0, Math.min(table.length - 1, p.stability))];
  return {vp: 0, bm: 0, ...entry};
};

/** Card draw count (10.2). */
export const cardsToDraw = (G: ImperialElegyState, power: Power): number => {
  const p = G.powers[power];
  const def = POWER_DEFS[power];
  const industryCards = def.industryCards[Math.max(0, Math.min(def.industryCards.length - 1, p.industry))] ?? 3;
  let count = industryCards;
  const stab = stabilityEffect(G, power);
  if (stab.cards !== undefined) count = stab.cards;
  if (stab.cardDelta) count += stab.cardDelta;
  // The Flashpoint Summary prints "+1 card" for Germany, China, Italy and Africa and
  // "+½" elsewhere; with no half-card marker the weights are summed and rounded up.
  // 3.3.1: PP grants industry DRM, never a card bonus; A028 adds a separate +1 marker.
  const flashpoints = dominatedFlashpoints(G, power).filter((id) => id !== "powerProjection");
  count += Math.ceil(flashpoints.reduce((sum, id) => sum + (FLASHPOINTS[id]?.cardBonus ?? 0), 0));
  // National characteristics (India, City of Light, TSRR) now live in one place.
  count += cardDrawModifier(G, power).delta;
  if (power === "GE" && p.flags.plusCards) count += Number(p.flags.plusCards);
  if (power === "UK" && p.flags.plusCards) count += Number(p.flags.plusCards);
  if (power === "FR" && p.flags.plusCards) count += Number(p.flags.plusCards);
  if (power === "AU" && p.flags.plusCards) count += Number(p.flags.plusCards);
  if (power === "RU" && p.flags.plusCards) count += Number(p.flags.plusCards);
  if (power === "OT" && p.flags.plusCards) count += Number(p.flags.plusCards);
  count += p.cardMarkers + (p.persistentCardMarkers ?? 0);
  return Math.max(3, count);
};

/**
 * Optional context for `changeStability`, telling the national characteristics *why*
 * stability changes; the `(G, power, delta, ctx)` call form keeps working.
 */
export interface StabilityChangeOptions {
  /** Why stability is changing.  RU Scorched Earth only triggers on a key loss. */
  cause?: StabilityCause;
  /** The key/space being lost, when applicable. */
  space?: SpaceId;
  /** FR lost a war: Second Empire becomes Third Republic. */
  lostWar?: boolean;
  /** Pre-rolled AU Unstable Situation die (tests / deterministic callers). */
  dieRoll?: number;
}

export const changeStability = (
  G: ImperialElegyState,
  power: Power,
  delta: number,
  ctx?: Ctx,
  options: StabilityChangeOptions = {},
): number => {
  const p = G.powers[power];
  const before = p.stability;
  const lossContext = {
    cause: options.cause,
    space: options.space,
    lostWar: options.lostWar,
    dieRoll: options.dieRoll,
  };
  let result = stabilityLoss(G, power, delta, lossContext);
  // AU Unstable Situation rolls lazily, only when it applies, rather than consuming
  // randomness for every stability loss.
  if (result.unstableSituation.applies && result.unstableSituation.dieRoll === null) {
    result = stabilityLoss(G, power, delta, {...lossContext, dieRoll: ctx ? die(ctx, 6) : 1});
  }
  // Scorched Earth is consumed by the key loss it absorbs (33.5).
  if (result.scorchedEarth.consumes) p.scorchedEarth = false;
  p.stability = result.stabilityAfter;
  // 9.1.3: A44/A89/A109 respond to a stability decrease; the trigger is recorded on the
  // power so the response gate answers from live state, not the card face.
  if (p.stability < before) {
    p.flags.stabilityDecreased = true;
    p.flags.stabilityDecreasedTurn = G.turn;
  }
  if (result.government.changed) {
    p.government = result.government.to;
    log(G, power, "frThirdRepublic", {});
  }
  if (result.unstableSituation.applies && result.unstableSituation.passes === false) {
    // 33.4 Unstable Situation: "discard a random card or take a minus one card marker."
    // The choice belongs to AU, so open a private decision. A forced marker (no eligible
    // card) and non-interactive callers keep the deterministic fallback so an unattended game cannot stall.
    const eligible = p.hand.filter((id) => id !== p.selectedHomeCard && cardById(id).kind !== "home");
    if (eligible.length > 0 && ctx !== undefined && G.pending === null) {
      openDecision(G, ctx, decision(
        "auUnstable",
        power,
        "Unstable Situation: discard a random card or take a -1 card marker",
        [
          option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
          option("marker", "Take a -1 card marker", undefined, false, "获得 -1 抽牌标记"),
        ],
        {
          roll: result.unstableSituation.dieRoll,
          rights: result.unstableSituation.rights,
          eligible,
        },
      ));
    } else {
      let discarded: CardId | null = null;
      if (eligible.length > 0) {
        const roll = ctx ? die(ctx, eligible.length) : 1;
        const index = Math.max(0, Math.min(eligible.length - 1, roll - 1));
        discarded = eligible[index];
        discardCard(G, power, discarded, "auUnstableDiscard");
        queueMandatoryDiscardTrigger(G, power, discarded);
      } else {
        p.cardMarkers -= 1;
      }
      log(G, power, "auUnstable", {
        roll: result.unstableSituation.dieRoll,
        rights: result.unstableSituation.rights,
        discarded,
        marker: discarded === null,
      });
    }
  }
  if (G.gw?.active && p.stability <= 0) {
    eliminatePower(G, power, ctx, "stability");
  }
  return p.stability - before;
};

/**
 * 33.4 Unstable Situation: answer AU's discard-or-marker decision; false for an illegal
 * option, so the move layer returns `INVALID_MOVE`.
 */
export const resolveAuUnstableChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: {context?: Record<string, unknown>},
  optionId: string,
): boolean => {
  const p = G.powers.AU;
  const eligible = Array.isArray(pending.context?.eligible)
    ? (pending.context!.eligible as string[]).filter((id) => p.hand.includes(id as CardId))
    : [];
  const roll = Number(pending.context?.roll ?? 0);
  const rights = Number(pending.context?.rights ?? 0);
  if (optionId === "discard") {
    if (eligible.length === 0) return false;
    const index = Math.max(0, Math.min(eligible.length - 1, die(ctx, eligible.length) - 1));
    const discarded = eligible[index] as CardId;
    discardCard(G, "AU", discarded, "auUnstableDiscard");
    queueMandatoryDiscardTrigger(G, "AU", discarded);
    log(G, "AU", "auUnstable", {roll, rights, discarded, marker: false});
  } else if (optionId === "marker") {
    p.cardMarkers -= 1;
    log(G, "AU", "auUnstable", {roll, rights, discarded: null, marker: true});
  } else {
    return false;
  }
  // Resolve any suspended decision opened while the side-effect choice was current.
  G.pending = G.pendingStack.pop() ?? null;
  // 9.1.4: a mandatory event discarded by Unstable Situation triggers right away.
  if (G.pending === null) drainMandatoryDiscardQueue(G, ctx);
  return true;
};

/**
 * 30.1: remove all of `owner`'s units (map, ports, boxes) and occupation markers, shared by
 * `eliminatePower` and `surrenderGwMajor`. Deletes directly: a surrender must not charge US
 * stability or fill Italy's box (`removeUnit` does both). Returns the number removed.
 */
export const removeAllUnitsOf = (G: ImperialElegyState, owner: PowerOrMinor): number => {
  let removed = 0;
  for (const [id, unit] of Object.entries(G.units)) {
    if (unit.owner !== owner) continue;
    delete G.units[id];
    for (const state of Object.values(G.spaces)) {
      state.units = state.units.filter((unitId) => unitId !== id);
    }
    removed += 1;
  }
  for (const state of Object.values(G.spaces)) {
    if (state.occupiedBy === owner) state.occupiedBy = null;
  }
  // 33.3 Cultural Symbol: a surrender/elimination that empties Paris ends the episode.
  settleCulturalSymbolLoss(G);
  // 4.2: the reserve box lists the same counters. A power that leaves takes its box with
  // it; stale ids would make later bookkeeping read counters that no longer exist.
  const leaving = (G.powers as Record<string, {reserves?: string[]} | undefined>)[String(owner)];
  if (leaving !== undefined) leaving.reserves = [];
  return removed;
};

/**
 * 30.1: the eliminated slot becomes a bonus impulse; "only one alliance can have a bonus
 * impulse", so if the other owns one both go and the track compacts (`bonusImpulseSide`).
 */
const syncEliminationBonusImpulse = (
  G: ImperialElegyState,
  leaving: Power | "IT" | "US",
  side: GwSide | null,
): void => {
  const gw = G.gw;
  if (!gw) return;
  const slotIndex = gw.order.indexOf(leaving);
  if (slotIndex < 0) return;
  // Removing order entries shifts every later index, so keep the maneuver cursor on the
  // slot it pointed at; the rest of the turn still visits each remaining power once.
  const removeSlots = (remove: (slot: GreatWarState["order"][number]) => boolean): void => {
    // Count removed positions rather than looking up values: bonus markers share a value
    // but are different impulse positions.  Only positions *before* the cursor shift it
    // left; when the cursor's own slot is the one removed, the index already names the
    // slot that follows it — counting it too would step the cursor back (or, from index
    // 0, drive `turnIndex` negative, which A14 rejects).
    if (Number.isInteger(G.turnIndex) && G.turnIndex >= 0) {
      G.turnIndex = Math.max(0, G.turnIndex - gw.order.slice(0, G.turnIndex).filter(remove).length);
    }
    gw.order = gw.order.filter((slot) => !remove(slot));
    if (gw.impulse && gw.impulse.power === G.activePower) gw.impulse.index = G.turnIndex;
  };
  const livingCount = (powers: readonly Power[]): number =>
    powers.filter((power) => G.powers[power] && !G.powers[power].eliminated).length;
  const counts = {te: livingCount(gw.te), ta: livingCount(gw.ta)};
  const existing = gw.order.some((slot) => slot === "bonus");
  const derivedSide: GwSide | null = counts.te === counts.ta ? null : counts.te < counts.ta ? "te" : "ta";
  const ownedSide: GwSide | null = gw.bonusImpulseSide ?? (existing ? derivedSide : null);

  if (side === null) {
    // A neutral eliminated outside the war has no alliance to give the marker to.
    removeSlots((slot) => slot === leaving);
    return;
  }
  if (existing && ownedSide !== side) {
    // The other alliance would also gain a marker: remove both and compact the track.
    removeSlots((slot) => slot === "bonus" || slot === leaving);
    gw.bonusImpulseSide = null;
    log(G, undefined, "gwBonusImpulseRemoved", {te: counts.te, ta: counts.ta, reason: "elimination"});
    return;
  }
  // 30.1 allows one ALLIANCE with bonus markers, not one marker: every eliminated
  // player's slot becomes a bonus even when its alliance already has one.
  gw.order = gw.order.map((slot) => (slot === leaving ? "bonus" : slot));
  gw.bonusImpulseSide = side;
  log(G, undefined, "gwBonusImpulse", {side, te: counts.te, ta: counts.ta, reason: "elimination"});
};

/**
 * 30.1: pass the eliminated player's ally markers to a surviving member; with two survivors
 * the printed die roll decides (ties keep initiative order), with none they leave play.
 */
const reassignMinorAllyMarkers = (
  G: ImperialElegyState,
  leaving: Power | "IT" | "US",
  side: GwSide | null,
  ctx?: Ctx,
): void => {
  if (!G.gw || !isPower(leaving)) return;
  const roster = side === null ? [] : side === "te" ? G.gw.te : G.gw.ta;
  const survivors = roster
    .filter((power) => power !== leaving && G.powers[power] && !G.powers[power].eliminated)
    .sort((a, b) => {
      const ia = G.gw!.order.indexOf(a);
      const ib = G.gw!.order.indexOf(b);
      const orderA = ia < 0 ? Number.MAX_SAFE_INTEGER : ia;
      const orderB = ib < 0 ? Number.MAX_SAFE_INTEGER : ib;
      return orderA - orderB || POWER_ORDER[a] - POWER_ORDER[b];
    });
  let heir: Power | null = survivors[0] ?? null;
  let heirRolls: {power: Power; roll: number}[] = [];
  // 30.1: with two members left the engine always uses the printed die roll — the
  // negotiation happens at the table.
  if (survivors.length === 2 && ctx !== undefined) {
    heirRolls = survivors.map((power) => ({power, roll: die(ctx, 6)}));
    const best = Math.max(...heirRolls.map((entry) => entry.roll));
    const winners = heirRolls.filter((entry) => entry.roll === best);
    // A tie resolves by initiative/seat order (survivors is sorted that way), so a
    // constant test die cannot loop forever.
    heir = winners[0]?.power ?? survivors[0];
  }
  for (const space of Object.keys(G.spaces).sort()) {
    const state = G.spaces[space];
    if (!state || state.ally !== leaving) continue;
    state.ally = heir;
    log(G, heir ?? leaving, "allyMarkerReassigned", {
      space,
      from: leaving,
      to: heir ?? "",
      side: side ?? "",
      ...(heirRolls.length > 0
        ? {rolls: heirRolls.map((entry) => `${entry.power}:${entry.roll}`).join(",")}
        : {}),
    });
  }
};

/** 30.1: marker bookkeeping shared by `eliminatePower` and `surrenderGwMajor` — chit, bonus impulse, minor allies. */
export const removeGwSurrenderMarkers = (
  G: ImperialElegyState,
  leaving: Power | "IT" | "US",
  side: GwSide | null,
  ctx?: Ctx,
): void => {
  if (!G.gw) return;
  if (isPower(leaving)) {
    // 30.1: "remove ... their marker on the Alliance track." A GW-eliminated power is no
    // longer in an alliance, which also reopens an 8.4 slot.
    G.powers[leaving].alliance = "neutral";
    G.gw.bonusImpulses = G.gw.bonusImpulses.filter((entry) => entry !== leaving);
  } else if (leaving === "IT") {
    // 25.3 / 30.2: Italy's chit returns to neutral (GW copy and persistent mirror) and
    // can never shift again — a surrendered major cannot re-enter.
    G.gw.italyAlliance = "neutral";
    G.persistent.italyAlliance = "neutral";
    G.gw.bonusImpulses = G.gw.bonusImpulses.filter((entry) => entry !== "IT");
  } else {
    // 25.2 / 30.2: the same cleanup for the US chit, whose position lives only in the
    // persistent mirror (`usAllianceBox` reads it back as the neutral box).
    G.persistent.usAlliance = "neutral";
    G.gw.bonusImpulses = G.gw.bonusImpulses.filter((entry) => entry !== "US");
  }
  syncEliminationBonusImpulse(G, leaving, side);
  reassignMinorAllyMarkers(G, leaving, side, ctx);
  // 30.1/30.2: refresh the 32.4 ledger's marker owner after the reassignment.
  reconcileGwNonPlayerControllers(G, leaving);
};

/**
 * 30.1: an eliminated power must not keep acting.  A maneuver impulse it already held
 * winds down with its own pass (the printed exception E02 names), but the winter is a
 * table-wide step whose 29.1/29.2 stability losses can eliminate a power, and a stale
 * `activePower` would keep naming that dead seat until the next planning step.  Hand the
 * seat to the first living order slot, the one `beginGwTurn` opens the turn with.
 */
const restateActiveSeatAfterElimination = (G: ImperialElegyState, power: Power): void => {
  if (!G.gw || G.activePower !== power) return;
  if (G.phase !== "gwPlanning" && G.phase !== "gwWinter") return;
  const index = G.gw.order.findIndex((slot) => isPower(slot) && G.powers[slot].eliminated !== true);
  if (index < 0) return;
  G.activePower = G.gw.order[index] as Power;
  G.turnIndex = index;
};

/** 30.1: remove a power and its markers; already-eliminated powers are skipped so a repeat check cannot double-log. */
export const eliminatePower = (
  G: ImperialElegyState,
  power: Power,
  ctx?: Ctx,
  cause?: "stability" | "capital",
): void => {
  const p = G.powers[power];
  if (p.eliminated) return;
  // 30.1: capture the alliance before the rosters lose the power.
  const side = gwSideOfPower(G, power);
  p.eliminated = true;
  removeAllUnitsOf(G, power);
  log(G, power, "powerEliminated", cause === undefined ? {} : {cause});
  if (G.gw) {
    // 30.1: capture the minors under this power before its ally markers move.
    const controlledMinors = minorsControlledBy(G, power);
    removeGwSurrenderMarkers(G, power, side, ctx);
    // 30.1: minors the alliance did not inherit are disbanded (15.6/5.7), not orphaned.
    sweepOrphanedMinorUnits(G, {leaving: power, candidates: controlledMinors});
    // 30.1 / 15.6: allied units in its territory displace by 5.7. Runs after the marker
    // bookkeeping, so the territory is no longer friendly while they leave.
    displaceAlliedUnitsInTerritory(G, power, side);
    G.gw.te = G.gw.te.filter((x) => x !== power);
    G.gw.ta = G.gw.ta.filter((x) => x !== power);
    G.gw.belligerents = G.gw.belligerents.filter((x) => x !== power);
    // After the order track is compacted, so the seat it names is a real slot.
    restateActiveSeatAfterElimination(G, power);
  }
};

export const changeWtt = (G: ImperialElegyState, delta: number, ctx?: Ctx, incitingCard?: string): number => {
  const before = G.wtt;
  G.wtt = Math.max(0, Math.min(5, G.wtt + delta));
  if (G.wtt > before) {
    // A105 Impulsive Ruler: "MUST be played as a response card if the WTT increases";
    // the response trigger reads this stamp through `recentTurn`.
    G.flags.wttIncreasedTurn = G.turn;
  }
  if (G.wtt >= 5 && before < 5 && !G.gw?.active) {
    // The crisis roll is handled by the caller so it can apply card text first.
    log(G, undefined, "wttMax", {incitingCard});
  }
  return G.wtt - before;
};

/**
 * 33.2.2: "Only the UK player can control India."  Exactly two legal values exist —
 * the UK's marker, or no marker at all (a rebellion makes the space uncontrollable,
 * and independence removes control for the rest of the game).  Every control write
 * funnels through `setSpaceControl`, so this helper is the single rule source for
 * the effect, treaty and Great War layers.
 */
export const mayControlIndia = (
  G: Pick<ImperialElegyState, "powers">,
  control: PowerOrMinor | null,
): boolean => control === null || (control === "UK" && G.powers?.UK?.indiaIndependent !== true);

/**
 * 15.3 / 16.2: write control and retire a stale occupation marker, which every direct control
 * write supersedes; `null` leaves a live marker alone (the space may stay enemy-occupied).
 */
export const setSpaceControl = (
  G: ImperialElegyState,
  space: SpaceId,
  control: PowerOrMinor | null,
  options: {clearInfluence?: boolean; clearDiplomacy?: boolean; preserveOccupation?: boolean} = {},
): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 33.2.2: only the UK may control India, and never after independence.  The
  // explicit marker/treaty/29.2 guards reject and log the attempt; this is the
  // last line of defence against a path that forgot them.
  if (space === "india" && !mayControlIndia(G, control)) return false;
  const changed = state.control !== control;
  state.control = control;
  if (changed && isPower(control)) G.flags.controlChanged = true;
  if (space === "istanbul") setSpaceControl(G, "dardanelles", control, options);
  // A control write supersedes any 15.3 occupation even when the value is unchanged
  // (a treaty freeing a home space that still carried an enemy marker).
  if (control !== null && control !== undefined && options.preserveOccupation !== true) {
    state.occupiedBy = null;
    // 33.3 Cultural Symbol: ending the occupation closes the Paris episode. Only a
    // real clear re-arms the loss; `settleCulturalSymbolLoss` re-checks the marker.
    if (space === "paris") settleCulturalSymbolLoss(G);
  }
  if (options.clearInfluence === true) state.influence = null;
  if (options.clearDiplomacy === true) {
    state.diplomacy = null;
    state.diplomacyExtra = undefined;
  }
  applyControlCascade(G, space, control);
  return changed;
};

/** 3.4.4: Egypt carries Sinai and the Great Sand Sea, Tripoli carries Benghazi, on every control write. */
const applyControlCascade = (G: ImperialElegyState, space: SpaceId, control: PowerOrMinor | null): void => {
  const partners: readonly SpaceId[] =
    space === "tripoli" ? ["benghazi"]
    : EGYPTIAN_SPACES.has(space) ? [...EGYPTIAN_SPACES].filter((id) => id !== space)
    : [];
  for (const partner of partners) {
    const target = G.spaces[partner];
    if (!target) continue;
    target.control = control;
  }
};

/** True when a marker is physically there: 12.11 prints 0-value markers, so the flag records presence. */
export const hasPacificationMarker = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  return state.pacificationMarker === true || (state.pacification ?? 0) > 0;
};

/**
 * Spaces A83 Quagmire may target: every space holding a pacification marker, in
 * the printed "any player that is pacifying a space" sense.  Shared with the bot
 * so a direction entry and the handler cannot drift apart.
 */
export const pacifiedSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES).filter((space) => hasPacificationMarker(G, space.id)).map((space) => space.id);

/**
 * The player whose player marker stands in `space`: control first, then a bare
 * influence marker (12.5).  This is the "owner of the space" the printed cards
 * name (A31 GoE, A83 Quagmire, A87 Mahdist War); occupancy and a minor ally
 * marker are deliberately not the holder.  A minor-held or empty space names no
 * power (`null`).
 */
export const markerHolderPower = (G: ImperialElegyState, space: SpaceId): Power | null => {
  const state = G.spaces[space];
  if (!state) return null;
  if (isPower(state.control)) return state.control;
  if (isPower(state.influence)) return state.influence;
  return null;
};

/** Spaces A87 Mahdist War may target: an African space carrying a player marker. */
export const africanMarkedSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => def.region === "africa" && markerHolderPower(G, def.id) !== null)
    .map((def) => def.id);

/** Spaces A51 Polish Revolt may target: any space printing Polish nationality. */
export const polishNationalitySpaces = (): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => def.nationalities?.includes("Poles") || def.id === "poland")
    .map((def) => def.id);

/**
 * Spaces A26 Chinese Intervention may target: a Qing China space a player or
 * Japan controls ("Place a reduced Qing army in a player or Japanese controlled
 * space in Qing China").  Shared with the bot's direction entry so the victim it
 * judges is the same seat the handler takes the marker from.
 */
export const qingInterventionSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => def.minorHome === "Qing China")
    .filter((def) => {
      const control = G.spaces[def.id]?.control;
      return isPower(control) || control === "Japan";
    })
    .map((def) => def.id);

/**
 * Players A108 High Seas Fleet may gift a dreadnought to: "a non-British player
 * of your choice", still gated by 4.2's printed counter pool.
 */
export const highSeasFleetGainers = (G: ImperialElegyState): Power[] =>
  POWERS.filter((p) => p !== "UK" && !G.powers[p].eliminated && hasCounterFor(G, p, "dreadnought"));

/**
 * Spaces A97 Diplomatic Recognition may flip: a 0-value War of Independence
 * marker that is not the no-WoI form and belongs to neither Chinese rebellion.
 */
export const woiZeroSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => {
      const rebellion = G.spaces[def.id]?.rebellion;
      return rebellion?.step === 0 && rebellion.noWoi !== true
        && rebellion.minor !== "Boxer" && rebellion.minor !== "Qing";
    })
    .map((def) => def.id);

export const log = (G: ImperialElegyState, power: Power | undefined, key: string, args?: Record<string, unknown>): void => {
  // `G.turn` stops advancing at the outbreak (27.0), so a Great War entry carries its
  // own clock for the log's marker.
  G.log.push({
    id: G.nextLogId++,
    turn: G.turn,
    phase: G.phase,
    power,
    key,
    args,
    ...(G.gw?.active === true ? {gwTurn: G.gw.turn} : {}),
  });
};

export const powerLabel = (p: Power): string => POWER_DEFS[p].name;

const LOG_UNIT_FLAGS = ["indian", "cw", "arab", "firstArmy"] as const;

/**
 * The locale-independent identity a log entry carries for a named counter.
 * `logText` formatters have no state to look an id up, so a refit or recruit
 * records the family flags itself instead of the unit id.
 */
export const unitLogInfo = (unit: Unit): UnitIdentity => {
  const flags: Record<string, boolean> = {};
  for (const flag of LOG_UNIT_FLAGS) {
    if (unit.flags?.[flag] === true) flags[flag] = true;
  }
  return {owner: unit.owner, kind: unit.kind, flags};
};

export const adjacentForLandMove = (id: SpaceId): SpaceId[] => neighboursOf(id);

export const allConnections = (): typeof CONNECTIONS => CONNECTIONS;

export const canTraceNaval = (G: ImperialElegyState, power: Power, from: SpaceId, to: SpaceId): boolean => {
  if (from === to) return true;
  const visited = new Set<SpaceId>([from]);
  const queue = [from];
  while (queue.length) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next) || !isNavalBox(next)) continue;
      const conn = connectionsOf(current).find((c) => (c.a === current ? c.b : c.a) === next);
      if (conn?.type !== "sea") continue;
      // Suez is closed until built and can be blocked by its controller.
      if (crossesSuez(current, next) && !G.persistent.suezCanal) continue;
      if (current === "eastern-mediterranean" && next === "indian-ocean" && G.persistent.suezBlockedBy !== undefined) {
        if (G.persistent.suezBlockedBy !== power) continue;
      }
      if (next === to) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

export const crossesSuez = (a: SpaceId, b: SpaceId): boolean =>
  (a === "eastern-mediterranean" && b === "indian-ocean") ||
  (a === "indian-ocean" && b === "eastern-mediterranean") ||
  // 3.2.9 note / 3.4.3(3): a fleet docking in an Egyptian port and leaving for the
  // Indian Ocean performs the canal hop too, so those port edges are Suez crossings —
  // otherwise a closed canal is void whenever Egypt is friendly.
  (isEgyptianSuezPort(a) && b === "indian-ocean") ||
  (a === "indian-ocean" && isEgyptianSuezPort(b));

/** 3.4.3: the Egyptian spaces whose ports face the Indian Ocean. */
const isEgyptianSuezPort = (space: SpaceId): boolean => space === "egypt" || space === "sinai";

/** 29.1 / 29.2: a sea hop for a LoC with the same Suez, Dardanelles and Denmark rules as naval movement. */
export const navalHopPassable = (
  G: ImperialElegyState,
  power: Power,
  a: SpaceId,
  b: SpaceId,
): boolean => {
  if (!isNavalBox(a) || !isNavalBox(b)) return true;
  if (crossesClosedSuez(G, power, a, b)) return false;
  if (isDardanellesCrossing(a, b) && !hasDardanellesPermission(G, power)) return false;
  if (isDenmarkCrossing(a, b) && denmarkAtWar(G) && !hasDenmarkPassage(G, power)) return false;
  return true;
};

/**
 * 3.4 / 12.3: one Suez hop — the canal must be built, and once a power closes it only
 * that power passes. Shared by naval movement and every sea-route LoC trace (29.1, 29.2).
 */
export const crossesClosedSuez = (
  G: ImperialElegyState,
  power: Power,
  a: SpaceId,
  b: SpaceId,
): boolean => {
  if (!crossesSuez(a, b)) return false;
  if (G.persistent.suezCanal !== true) return true;
  const blockedBy = G.persistent.suezBlockedBy;
  return typeof blockedBy === "string" && blockedBy !== power;
};

/** 3.4.1: Istanbul's controller also controls the Dardanelles. */
export const dardanellesController = (G: ImperialElegyState): Power | null => {
  const controller = G.spaces.dardanelles?.control ?? G.spaces.istanbul?.control ?? null;
  return isPower(controller) ? controller : null;
};

export const isDardanellesCrossing = (a: SpaceId, b: SpaceId): boolean =>
  (a === "black-sea" && b === "eastern-mediterranean") ||
  (a === "eastern-mediterranean" && b === "black-sea");

/** 3.4.2: the two boxes the Danish straits connect. */
export const isDenmarkCrossing = (a: SpaceId, b: SpaceId): boolean =>
  (a === "north-atlantic" && b === "baltic-sea") || (a === "baltic-sea" && b === "north-atlantic");

/**
 * 3.4.2: Denmark is at war as a minor belligerent in the running war (either minors list or
 * the minor target) or when drawn into the GW; its controller's own war is not Denmark's.
 */
export const denmarkAtWar = (G: ImperialElegyState): boolean => {
  const war = G.war;
  if (war !== null) {
    if (war.attackerMinors.includes("Denmark") || war.defenderMinors.includes("Denmark")) return true;
    if (war.minorTarget?.minor === "Denmark") return true;
  }
  if (G.gw?.active) {
    const stamps = String(G.flags.gwMinorBelligerents ?? "");
    return stamps.split(",").includes("denmark");
  }
  return false;
};

/** 3.4.2: the player who controls Denmark — the occupier, else its ally. */
export const denmarkClosureController = (G: ImperialElegyState): Power | null => {
  const control = G.spaces.denmark?.control;
  if (isPower(control)) return control;
  const controller = minorController(G, "Denmark");
  return controller;
};

/**
 * 3.4.2: the controller passes freely; everyone else needs a live grant for this turn,
 * as with the Dardanelles.
 */
export const hasDenmarkPassage = (G: ImperialElegyState, power: Power): boolean => {
  const controller = denmarkClosureController(G);
  if (controller === null || controller === power) return true;
  const grants = Array.isArray(G.denmarkPassages) ? G.denmarkPassages : [];
  return grants.some((granted) => {
    if (granted.requesting !== power || granted.granting !== controller) return false;
    if (granted.turn !== G.turn) return false;
    return G.gw?.active ? granted.gwTurn === G.gw.turn : granted.gwTurn === undefined;
  });
};

/**
 * 3.4.1: only the controller passes freely; everyone else — ally, neutral or enemy —
 * needs a live grant for this turn.
 */
export const hasDardanellesPermission = (G: ImperialElegyState, power: Power): boolean => {
  const controller = dardanellesController(G);
  if (controller === null || controller === power) return true;
  const grants = [
    ...(Array.isArray(G.dardanellesPassages) ? G.dardanellesPassages : []),
    ...(G.dardanellesPassage === undefined || G.dardanellesPassage === null ? [] : [G.dardanellesPassage]),
  ];
  return grants.some((granted) => {
    if (granted.requesting !== power || granted.granting !== controller) return false;
    if (granted.turn !== G.turn) return false;
    return G.gw?.active ? granted.gwTurn === G.gw.turn : granted.gwTurn === undefined;
  });
};

export const isPort = (id: SpaceId): boolean => (portBoxes(id).length > 0);

export const allPortsOf = (box: SpaceId): SpaceId[] =>
  Object.values(SPACES).filter((s) => s.ports?.includes(box)).map((s) => s.id);

/**
 * All current key spaces; with a state argument dynamic overrides are honoured (Egypt after
 * a UK/FR Urabi win), without one it is the printed map.
 */
export const keySpaces = (G?: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => (G ? effectiveKeyType(G, s.id) !== undefined : isKey(s.id)))
    .map((s) => s.id);

export const expectedKeyTotals = CAMPAIGN_SETUP.powers;

// 15.6 / 30.1 allied-unit displacement out of a departed power's territory

/** One 5.7 displacement from 15.6/30.1, mirroring `effects.ts#UnitDisplacementResult` without importing that layer. */
export interface TerritoryDisplacementResult {
  unitId: string;
  owner: PowerOrMinor;
  from: SpaceId;
  /** Destination, or null when the unit had nowhere legal to go and was eliminated. */
  to: SpaceId | null;
  kind: "land" | "naval";
  eliminated: boolean;
}

/** The `SpaceState.control` values that make a space a major's territory. */
const territoryControlNames = (leaving: Power | "IT" | "US"): string[] =>
  leaving === "US" ? ["US", "United States"] : [leaving];

const closestLandSpace = (
  G: ImperialElegyState,
  from: SpaceId,
  accept: (space: SpaceId) => boolean,
): SpaceId | null => {
  if (!G.spaces[from]) return null;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      seen.add(next);
      if (accept(next)) return next;
      queue.push(next);
    }
  }
  return null;
};

/**
 * 5.7: the closest friendly space with a LoC — the player's network, or a minor's
 * controller's (5.6.1); the departed power's territory never qualifies.
 */
const territoryLandTarget = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  from: SpaceId,
  territory: ReadonlySet<string>,
): SpaceId | null => {
  // A unit displaces *out of* the departed power's territory, so none of it is a
  // destination even when friendly/occupied.
  const outside = (space: SpaceId): boolean => !territory.has(space);
  if (owner === "US" || owner === "IT") {
    // 5.7 for a non-player major: its own spaces are friendly, as is an alliance
    // member's friendly space with a LoC.
    const side = gwMajorSide(G, owner);
    if (owner === "IT" && G.war && !G.gw?.active) {
      return closestLandSpace(G, from, (space) => outside(space) && G.spaces[space]?.control === "IT" &&
        !G.spaces[space].occupiedBy && minorHasLoc(G, "IT", space));
    }
    if (side === null || !G.gw) return null;
    const own = owner === "US" ? ["US", "United States"] : ["IT"];
    const roster = side === "te" ? G.gw.te : G.gw.ta;
    const accept = (space: SpaceId): boolean => {
      if (!outside(space)) return false;
      if (own.includes(String(G.spaces[space]?.control))) return true;
      return roster.some(
        (power) => !G.powers[power]?.eliminated && friendlySpace(G, space, power) && hasLoc(G, power, space),
      );
    };
    return closestLandSpace(G, from, accept);
  }
  const controller = isPower(owner) ? owner : minorController(G, owner) ?? minorUpkeepPower(G, owner);
  const accept = controller !== null
    ? (space: SpaceId): boolean => outside(space) && friendlySpace(G, space, controller) && hasLoc(G, controller, space)
    : (space: SpaceId): boolean => outside(space) && minorFriendlySpace(G, owner, space) && minorHasLoc(G, owner, space);
  return closestLandSpace(G, from, accept);
};

/**
 * 5.7: "Naval units displace to an adjacent naval box" — tried in id order, preferring one
 * without hostile units; a Suez crossing still needs the open canal.
 */
const territoryNavalTarget = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  from: SpaceId,
): SpaceId | null => {
  const boxes = neighboursOf(from)
    .filter((next) => isNavalBox(next))
    .filter((next) => !(crossesSuez(from, next) && G.persistent.suezCanal !== true))
    .sort();
  if (boxes.length === 0) return null;
  const hostile = (box: SpaceId): boolean =>
    unitsIn(G, box).some((unit) => unit.owner !== owner && isPower(owner) && hostileOwner(G, owner, unit.owner));
  return boxes.find((box) => !hostile(box)) ?? boxes[0];
};

/** 15.6: only units friendly to the departed power displace (enemy units wait for war's end); its own are removed by 30.1. */
const unitAlliedToLeaving = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  leaving: Power | "IT" | "US",
  side: GwSide | null,
): boolean => {
  if (owner === leaving) return false;
  if (side === null && G.war) {
    const leavingSide = limitedWarSide(G.war, leaving);
    const participant = isPower(owner) || owner === "IT" ? owner : minorController(G, owner) ?? owner;
    return leavingSide !== null && limitedWarSide(G.war, participant) === leavingSide;
  }
  if (isPower(owner)) {
    if (side !== null && G.gw) return (side === "te" ? G.gw.te : G.gw.ta).includes(owner);
    return isPower(leaving) && allied(G, leaving, owner);
  }
  if (owner === "US" || owner === "IT") return side !== null && gwMajorSide(G, owner) === side;
  const controller = minorController(G, owner) ?? minorUpkeepPower(G, owner);
  if (controller === null) return false;
  if (side !== null && G.gw) return (side === "te" ? G.gw.te : G.gw.ta).includes(controller);
  return isPower(leaving) && allied(G, leaving, controller);
};

const moveDisplacedUnit = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  const from = unit.space;
  if (from && G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
  if (!G.spaces[to].units.includes(unit.id)) G.spaces[to].units.push(unit.id);
  unit.space = to;
};

/** 30.1: minors under `power`'s control before its markers move, found via marker spaces and units. */
const minorsControlledBy = (G: ImperialElegyState, power: Power): Set<string> => {
  const out = new Set<string>();
  for (const state of Object.values(G.spaces)) {
    if (state.ally !== power) continue;
    if (state.control === null || isPower(state.control)) continue;
    if (state.control === "US" || state.control === "IT") continue;
    out.add(String(state.control));
  }
  for (const unit of Object.values(G.units)) {
    if (isPower(unit.owner) || unit.owner === "US" || unit.owner === "IT") continue;
    if ((minorController(G, unit.owner) ?? minorUpkeepPower(G, unit.owner)) === power) out.add(unit.owner);
  }
  return out;
};

/**
 * 30.1 / 15.6 / 5.7: one minor-unit sweep result; `permanent` marks a minor gone for
 * good, whose counters are removed rather than displaced.
 */
export interface MinorSweepResult {
  minor: string;
  permanent: boolean;
  displaced: number;
  eliminated: number;
}

/**
 * Remove every counter of a permanently eliminated minor, plus any elite step attached to
 * one of its units (33.1), and its 15.3 occupation markers.
 */
const removeMinorUnitsPermanently = (G: ImperialElegyState, minor: string): number => {
  const removed = new Set<string>();
  for (const [id, unit] of Object.entries(G.units)) {
    if (unit.owner === minor) removed.add(id);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, unit] of Object.entries(G.units)) {
      if (removed.has(id)) continue;
      if (unit.attachedTo !== undefined && unit.attachedTo !== null && removed.has(unit.attachedTo)) {
        removed.add(id);
        grew = true;
      }
    }
  }
  for (const id of removed) {
    const unit = G.units[id];
    if (unit?.space && G.spaces[unit.space]) {
      G.spaces[unit.space].units = G.spaces[unit.space].units.filter((unitId) => unitId !== id);
    }
    delete G.units[id];
  }
  for (const state of Object.values(G.spaces)) {
    if (state.occupiedBy === minor) state.occupiedBy = null;
  }
  return removed.size;
};

/** 30.1: an eliminated commander's marker leaves both `minorController` paths — the home space and any space the minor controls. */
const clearEliminatedCommander = (G: ImperialElegyState, minor: string, commander: Power): void => {
  const home = MINOR_POWER_HOMES[minor];
  for (const [space, state] of Object.entries(G.spaces)) {
    if (state.ally !== commander) continue;
    if (state.control === minor || space === home) state.ally = null;
  }
};

/**
 * 30.1 / 15.6 / 5.7: sweep minors with no surviving commander — permanent ones lose every
 * counter; the rest follow 5.7 (stay, withdraw to the closest LoC space, displace to a box,
 * or die). Deterministic and idempotent; logged once per minor under `minorUnitsDisbanded`.
 */
export const sweepOrphanedMinorUnits = (
  G: ImperialElegyState,
  options: {
    /** The power whose elimination (or the winter step) triggered the sweep. */
    leaving?: Power | "IT" | "US" | null;
    /** Minors that had a commander at elimination time but may have lost it. */
    candidates?: Iterable<string>;
  } = {},
): MinorSweepResult[] => {
  const handedOver = new Set<string>(options.candidates ?? []);
  const permanent = new Set<string>(G.eliminatedMinors ?? []);
  // 22.2: a unified Italy's minor states cease to exist; a save predating the
  // `eliminatedMinors` write still has to sweep their units.
  if (isItalyUnified(G)) {
    for (const minor of ITALIAN_MINOR_POWERS) permanent.add(minor);
  }
  const candidates = new Set<string>(permanent);
  for (const minor of handedOver) candidates.add(minor);
  for (const unit of Object.values(G.units)) {
    if (isMinorPowerOwner(unit.owner)) candidates.add(unit.owner);
  }
  const results: MinorSweepResult[] = [];
  for (const minor of [...candidates].sort()) {
    if (!isMinorPowerOwner(minor)) continue;
    const units = Object.values(G.units).filter((unit) => unit.owner === minor);
    if (units.length === 0) continue;
    const isPermanent = permanent.has(minor);
    const commander = minorController(G, minor) ?? minorUpkeepPower(G, minor);
    const commanderGone = commander !== null && G.powers[commander]?.eliminated === true;
    // A minor with a living commander keeps its units, including an heir that inherited
    // the marker. Only a minor that lost its commander to this elimination (`handedOver`
    // with no heir) or an already-dead one is swept; an independent minor is left alone.
    const lostCommander = commander === null && handedOver.has(minor);
    if (!isPermanent && !commanderGone && !lostCommander) continue;
    const actor = isPower(options.leaving) ? options.leaving : undefined;
    const ids = units
      .filter((unit) => unit.space !== null && unit.space !== undefined)
      .map((unit) => unit.id)
      .sort();
    if (isPermanent) {
      const eliminated = removeMinorUnitsPermanently(G, minor);
      log(G, actor, "minorUnitsDisbanded", {
        minor,
        leaving: options.leaving ?? "",
        displaced: 0,
        eliminated,
        units: ids.join(","),
        permanent: true,
      });
      results.push({minor, permanent: true, displaced: 0, eliminated});
      continue;
    }
    // The commander is gone: clear its ally marker first so 5.6.1 traces the minor as
    // independent rather than through the dead player.
    if (commanderGone && commander !== null) clearEliminatedCommander(G, minor, commander);
    let displaced = 0;
    let eliminated = 0;
    for (const id of ids) {
      const unit = G.units[id];
      if (!unit || !unit.space) continue;
      const from = unit.space;
      const kind: "land" | "naval" = unit.naval === true ? "naval" : "land";
      const alreadyHome = kind === "land" && minorFriendlySpace(G, minor, from) && minorHasLoc(G, minor, from);
      const to = alreadyHome
        ? from
        : kind === "naval"
          ? territoryNavalTarget(G, minor, from)
          : closestLandSpace(G, from, (space) => minorFriendlySpace(G, minor, space) && minorHasLoc(G, minor, space));
      if (to === null) {
        if (G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((unitId) => unitId !== id);
        delete G.units[id];
        eliminated += 1;
        continue;
      }
      if (to !== from) {
        moveDisplacedUnit(G, unit, to);
        displaced += 1;
      }
    }
    log(G, actor, "minorUnitsDisbanded", {
      minor,
      leaving: options.leaving ?? commander ?? "",
      displaced,
      eliminated,
      units: ids.join(","),
      permanent: false,
      reason: commanderGone ? "commanderEliminated" : "noCommander",
    });
    results.push({minor, permanent: false, displaced, eliminated});
  }
  return results;
};

/**
 * 15.6 / 30.1: displace allied units out of a departed power's territory by 5.7. `side` is
 * captured before the markers clear (null for a limited-war 15.6 knockout); the unit list is
 * taken first so nothing displaces twice.
 */
export const displaceAlliedUnitsInTerritory = (
  G: ImperialElegyState,
  leaving: Power | "IT" | "US",
  side: GwSide | null = null,
): TerritoryDisplacementResult[] => {
  if (!isPower(leaving) && side === null && !(leaving === "IT" && G.war)) return [];
  const controls = territoryControlNames(leaving);
  const territory = new Set(
    Object.keys(G.spaces).filter((space) => controls.includes(String(G.spaces[space]?.control))),
  );
  const ids: string[] = [];
  for (const space of Object.keys(G.spaces).sort()) {
    if (!territory.has(space)) continue;
    for (const id of G.spaces[space].units) {
      const unit = G.units[id];
      if (!unit) continue;
      if (!unitAlliedToLeaving(G, unit.owner, leaving, side)) continue;
      ids.push(id);
    }
  }
  const displaced: TerritoryDisplacementResult[] = [];
  for (const unitId of ids) {
    const unit = G.units[unitId];
    if (!unit || !unit.space) continue;
    const from = unit.space;
    const kind: "land" | "naval" = unit.naval === true ? "naval" : "land";
    const to =
      kind === "naval"
        ? territoryNavalTarget(G, unit.owner, from)
        : territoryLandTarget(G, unit.owner, from, territory);
    const actor = isPower(unit.owner) ? unit.owner : undefined;
    if (to === null) {
      if (G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unitId);
      delete G.units[unitId];
      log(G, actor, "unitDisplaced", {
        unit: unitId,
        owner: unit.owner,
        from,
        to: null,
        kind,
        unitKind: unit.kind,
        eliminated: true,
        territory: leaving,
      });
      displaced.push({unitId, owner: unit.owner, from, to: null, kind, eliminated: true});
      continue;
    }
    moveDisplacedUnit(G, unit, to);
    log(G, actor, "unitDisplaced", {
      unit: unitId,
      owner: unit.owner,
      from,
      to,
      kind,
      unitKind: unit.kind,
      eliminated: false,
      territory: leaving,
    });
    displaced.push({unitId, owner: unit.owner, from, to, kind, eliminated: false});
  }
  return displaced;
};

/**
 * 12.11's marker lifecycle, reconciled once per impulse: an uncontrolled space holding land
 * units keeps or gains its entry marker (0, or 2 in a naval base) and loses it with none.
 * Controlled spaces' event markers follow a different lifecycle.
 */
export const reconcilePacificationMarkers = (G: ImperialElegyState): void => {
  for (const [space, state] of Object.entries(G.spaces)) {
    if (!state) continue;
    if (isNavalBox(space)) continue;
    // A controlled space's marker comes from an event, not from a force.
    if (state.control !== null) continue;
    const occupied = unitsIn(G, space).some((unit) => unit.naval !== true);
    if (occupied) {
      if (!hasPacificationMarker(G, space as SpaceId)) {
        state.pacification = SPACES[space]?.type === "navalBase" ? 2 : 0;
        state.pacificationMarker = true;
      }
      continue;
    }
    if (hasPacificationMarker(G, space as SpaceId)) {
      state.pacification = 0;
      state.pacificationMarker = false;
    }
  }
};

// 5.1.2–5.1.6 "alone in a space" elimination

/** 5.1.3/5.1.5/5.1.6: ECs, elite colonial EFs and Zouaves die if alone after combat or movement; EF/reserve rules differ. */
export const isAloneSensitiveKind = (kind: Unit["kind"]): boolean => isEliteKind(kind);

/**
 * The setup exception: a counter the campaign setup *places* (FR Zouave, UK elite colonial EF)
 * is not end-of-combat or end-of-movement; `setup.ts` stamps it and the sweep waits a turn.
 */
export const SETUP_PLACEMENT_FLAG = "setupPlacedTurn";

export const isSetupPlacement = (G: ImperialElegyState, unit: Unit): boolean => {
  const flags = unit.flags as Record<string, unknown> | undefined;
  const turn = flags?.[SETUP_PLACEMENT_FLAG];
  return typeof turn === "number" && turn === G.turn;
};

/** The counter a loose EC/elite unit is supposed to be stacked with. */
const isStackArmyKind = (kind: Unit["kind"]): boolean => isArmyKind(kind) && kind !== "rebelArmy";

export interface AloneElimination {
  unitId: string;
  owner: PowerOrMinor;
  space: SpaceId;
  kind: Unit["kind"];
}

/**
 * 5.1.3 / 5.1.5 / 5.1.6 at one space: an EC/elite EF/Zouave not stacked with its own land
 * army dies. Runs at `combat.ts#finishBattle` (claim-based) and `beginImpulseUpkeep`; idempotent.
 */
export const eliminateAloneEliteUnits = (
  G: ImperialElegyState,
  options: {space?: SpaceId; exclude?: Iterable<string>} = {},
): AloneElimination[] => {
  const excluded = new Set(options.exclude ?? []);
  const out: AloneElimination[] = [];
  const spaces = options.space === undefined ? Object.keys(G.spaces) : [options.space];
  for (const id of spaces) {
    const state = G.spaces[id];
    if (!state || state.units.length === 0) continue;
    const present = state.units
      .map((unitId) => G.units[unitId])
      .filter((unit): unit is Unit => Boolean(unit));
    for (const unit of present) {
      if (excluded.has(unit.id)) continue;
      if (!isAloneSensitiveKind(unit.kind)) continue;
      if (isSetupPlacement(G, unit)) continue;
      const stacked = present.some(
        (other) => other.id !== unit.id && other.owner === unit.owner && isStackArmyKind(other.kind),
      );
      if (stacked) continue;
      const kind = unit.kind;
      const owner = unit.owner;
      removeUnit(G, unit.id);
      log(G, isPower(owner) ? owner : undefined, "aloneEliteEliminated", {unit: unit.id, owner, space: id, kind});
      out.push({unitId: unit.id, owner, space: id, kind});
    }
  }
  return out;
};

// ---------------------------------------------------------------------------
// 5.5.3 / 5.6.2 / 5.6.3 start-of-impulse upkeep — lives here (not moves.ts) so the move
// layer and GW flow avoid an import cycle; only player-owned units are candidates.
// ---------------------------------------------------------------------------

const moveUnitForUpkeep = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  const from = unit.space;
  if (from && G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
  if (!G.spaces[to].units.includes(unit.id)) G.spaces[to].units.push(unit.id);
  unit.space = to;
};

/** 5.6.3: a peacetime broken LoC "immediately displaces"; checked at the owner's impulse start. */
export const repairBrokenLinesOfCommunication = (G: ImperialElegyState, power: Power): number =>
  displacePeacetimeBrokenLoc(G, power);

const displacePeacetimeBrokenLoc = (G: ImperialElegyState, power: Power): number => {
  if (G.war !== null || G.gw?.active) return 0;
  let moved = 0;
  for (const space of Object.keys(G.spaces)) {
    if (isNavalBox(space)) continue;
    const armies = landUnitsIn(G, space).filter(
      (unit) => unit.owner === power && isArmyKind(unit.kind) && unit.steps > 0,
    );
    if (armies.length === 0) continue;
    if (!hasLoc(G, power, space)) {
      const target = displacementTargetForLoc(G, power, space);
      if (!target) continue;
      for (const unit of armies) {
        moveUnitForUpkeep(G, unit, target);
        moved += 1;
        log(G, power, "brokenLocDisplaced", {unit: unit.id, from: space, to: target});
      }
    }
  }
  return moved;
};

const applyUpkeepDamage = (G: ImperialElegyState, unitId: string): void => {
  const unit = G.units[unitId];
  if (!unit) return;
  unit.steps -= 1;
  if (unit.steps > 0) return;
  if (unit.space && G.spaces[unit.space]) {
    G.spaces[unit.space].units = G.spaces[unit.space].units.filter((id) => id !== unitId);
  }
  delete G.units[unitId];
};

/** Take one upkeep step from `penalty`; returns the unit that lost it. */
const applyUpkeepStep = (
  G: ImperialElegyState,
  power: Power,
  penalty: ImpulsePenalty,
  unitId?: string,
): string | null => {
  // Candidates are already scoped to `power` (its own units plus the minor armies it pays
  // for under 5.6.2), so the owner filter must not drop minors.
  const live = penalty.candidates.filter((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.steps > 0;
  });
  const target = unitId && live.includes(unitId) ? unitId : live[0];
  if (!target) return null;
  const kind = G.units[target].kind;
  applyUpkeepDamage(G, target);
  log(G, power, "impulseUpkeepLoss", {space: penalty.space, cause: penalty.cause, unit: target, kind});
  return target;
};

/**
 * Apply the remaining penalties in order, auto-resolving single-unit stacks and opening
 * the owner's choice when several qualify; true when a decision is left open.
 */
const continueImpulseUpkeep = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  power: Power,
  penalties: ImpulsePenalty[],
  startIndex: number,
): boolean => {
  let index = startIndex;
  while (index < penalties.length) {
    const penalty = penalties[index];
    const live = penalty.candidates.filter((id) => {
      const unit = G.units[id];
      return Boolean(unit) && unit!.steps > 0;
    });
    if (live.length === 0) {
      index += 1;
      continue;
    }
    if (live.length === 1) {
      applyUpkeepStep(G, power, penalty);
      index += 1;
      continue;
    }
    openDecision(G, ctx, decision(
      "impulseLoss",
      power,
      penalty.cause === "overstack"
        ? "Overstacked: choose the unit that takes the step loss"
        : "Broken LoC: choose the unit that takes the step loss",
      live.map((id) => {
        const unit = G.units[id];
        return {
          id,
          label: `${unit.kind} (${unit.steps} step${unit.steps === 1 ? "" : "s"}) · ${spaceLabel(penalty.space, "en")}`,
          labelZh: `${unitKindLabel(unit.kind, "zh_CN")}（${unit.steps} 步） · ${spaceLabel(penalty.space, "zh_CN")}`,
        };
      }),
      {events: penalties, index, cause: penalty.cause, space: penalty.space},
    ));
    return true;
  }
  return false;
};

/**
 * 5.5.3/5.6.2: each overstacked (and, in wartime, broken-LoC) stack loses one step at impulse
 * start, the owner choosing; 5.6.3 displaces peacetime instead. A stamp guard prevents repeats.
 */
export const beginImpulseUpkeep = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  power: Power = G.activePower,
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  if (!G.powers[power] || G.powers[power].eliminated) return false;
  // 33.2.2 errata: catch saves made before the occupation seam and write paths that
  // bypass `recordOccupation`; it cannot open a decision, so it is safe before the guard.
  settleIndiaOccupation(G);
  if (G.phase === "action") G.powers[power].flags.allianceAtImpulseStart ??= G.powers[power].alliance;
  const stamp = `${G.phase}|${G.turn}|${G.turnIndex}|${G.gw?.turn ?? ""}|${G.war?.status ?? ""}|${power}`;
  if (G.flags.impulseUpkeepStamp === stamp) return false;
  G.flags.impulseUpkeepStamp = stamp;
  // 5.1.3/5.1.5/5.1.6: an EC, elite colonial EF or Zouave left alone "at the end of a
  // movement" is eliminated. The impulse boundary is the end of whatever movement split
  // it, and a deliberate out-of-stack placement has settled by the next seat's action.
  eliminateAloneEliteUnits(G);
  // 12.11: an uncontrolled space keeps its pacification marker only while a land unit
  // stands in it; reconciled here so every movement path is covered once.
  reconcilePacificationMarkers(G);
  // 5.6.3: peacetime broken LoCs repair "immediately"; the impulse boundary is the
  // fallback for saves made before the immediate callers existed.
  repairBrokenLinesOfCommunication(G, power);
  const penalties = impulsePenalties(G, power);
  if (penalties.length === 0) return false;
  return continueImpulseUpkeep(G, ctx, power, penalties, 0);
};

/** Resolve the owning player's 5.5.3/5.6.2 choice. */
export const resolveImpulseLoss = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  pending: PendingDecision,
  unitId: string,
): void => {
  const context = pending.context ?? {};
  const penalties = (context.events as ImpulsePenalty[] | undefined) ?? [];
  const index = Number(context.index ?? 0);
  const penalty = penalties[index];
  if (!penalty) return;
  const live = penalty.candidates.filter((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.steps > 0;
  });
  if (!live.includes(unitId)) {
    // Illegal choice: keep the decision open rather than picking for the player.
    continueImpulseUpkeep(G, ctx, pending.power, penalties, index);
    return;
  }
  applyUpkeepStep(G, pending.power, penalty, unitId);
  continueImpulseUpkeep(G, ctx, pending.power, penalties, index + 1);
};

// `duration: "turn"` card flags

/**
 * The "for the rest of the turn" card flags: every `duration: "turn"` effect plus A41's
 * `landDrm`; a few readers use `G.flags`, so `clearTurnDurationFlags` covers both scopes.
 */
export type TurnDurationFlag =
  | "combatDrm"
  | "siegeGuns"
  | "flankAttack"
  | "enemyLandDrm"
  | "navalDrm"
  | "noMines"
  | "industryDrm"
  | "auNoCitizenship"
  | "frLandDrm"
  | "gwCombatDrm"
  | "noRetreat"
  | "landDrm"
  | "godSaveTsarEc"
  | "bismarckRemovalTurn";

export const TURN_DURATION_FLAG_DEFAULTS: Readonly<Record<TurnDurationFlag, number | boolean>> = Object.freeze({
  combatDrm: 0,
  siegeGuns: false,
  flankAttack: false,
  enemyLandDrm: 0,
  navalDrm: 0,
  noMines: false,
  industryDrm: 0,
  auNoCitizenship: false,
  frLandDrm: 0,
  gwCombatDrm: 0,
  noRetreat: false,
  // A41's dedicated handler (no `flag` effect in the card data).
  landDrm: 0,
  // H-RU-10 God Save the Tsar, builds option: "you can only gain 1 elite corps through this event".
  godSaveTsarEc: false,
  // A82 Wilhelm II: the event resolved now and removals happen at the end of the turn.
  bismarckRemovalTurn: false,
});

/**
 * The printed defaults for every `duration: "turn"` effect: A43 combatDrm, A58 siegeGuns,
 * A59 flankAttack, A60 enemyLandDrm, A61 navalDrm, A66 noMines, A75 industryDrm, A85 auNoCitizenship,
 * A98 frLandDrm, GW-03/GW-04 gwCombatDrm, GW-06 noRetreat, plus A41's `landDrm` and A82's end-of-turn `bismarckRemovalTurn`.
 */
export const clearTurnDurationFlags = (G: ImperialElegyState): void => {
  for (const [flag, value] of Object.entries(TURN_DURATION_FLAG_DEFAULTS)) {
    if (Object.prototype.hasOwnProperty.call(G.flags, flag)) G.flags[flag] = value;
    for (const power of POWERS) {
      const flags = G.powers[power]?.flags;
      if (flags && Object.prototype.hasOwnProperty.call(flags, flag)) flags[flag] = value;
    }
  }
};
