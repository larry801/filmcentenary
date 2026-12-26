/**
 * Printed "Playable if / after / by" gates for action and home events (A31 needs an
 * Afghanistan marker, A71 a minor Egypt, A108 Dreadnought…) and the power/turn
 * lists, so board and move layer agree. Response/combat windows keep their own
 * gates in `moves.ts#responseCardEligibility`; A54's gate is
 * {@link youngTurksBlocksFailedReforms}.
 */
import {CardId, ImperialElegyState, Power} from "../types";
import {CARD_BY_ID} from "./deck";
import {SPACES} from "../constant/spaces";
import {flashpointController, isPower, reducedRebelSpaces} from "./rules";
import {isItalyUnified} from "./italyEntry";

export type PlayBlockReason =
  | "unknown-card"
  | "battle-window"
  | "response-only"
  /** A105 Impulsive Ruler: CP play needs three or fewer cards in hand. */
  | "impulsive-ruler-hand"
  /** A105: the WTT has increased, so the card must be played as a response. */
  | "impulsive-ruler-response"
  /** A printed "Playable by …" power list excludes the acting power. */
  | "power-list"
  /** A printed "(Germany only after unification)" clause. */
  | "germany-unified"
  /** A54 Failed Reforms: The Young Turks has already been played. */
  | "young-turks"
  /** A71 Urabi Revolt: Egypt must be controlled by a minor power. */
  | "egypt-minor"
  /** A108 High Seas Fleet: Dreadnought must have been played. */
  | "dreadnought"
  /** A96 Empire of the Sun: Meiji Restoration must have been played. */
  | "meiji"
  /** A96 Empire of the Sun (errata): playable only while no other player controls Japan. */
  | "japan-controlled"
  /** A103 Bosnian Crisis: the Ottomans must not control the Balkans flashpoint. */
  | "balkans-ottoman"
  /** A102 Moroccan Crisis: another player must control Morocco. */
  | "morocco-other"
  /** A70 Papal Influence: the event cannot be played after Italy unifies. */
  | "italy-unified"
  /** A31 Graveyard of Empires: a player needs a marker in Afghanistan. */
  | "afghanistan-marker"
  /** A49 South German Confederation: Bavaria must be independent and an AU ally. */
  | "bavaria-austrian"
  /** A68 The United States: blocked while the ACW is in effect. */
  | "acw"
  /** A81 Conquest of Central Asia: Russia must control Central Asia. */
  | "central-asia"
  /** A87 Mahdist War: needs an African space with a player marker. */
  | "mahdist-target"
  /** A65 Indian Ocean Arms Trade: the normal-event half needs a reduced rebel. */
  | "no-reduced-rebel"
  /** AU-8 Kaiserreich: The Dual Monarchy must have been played. */
  | "dual-monarchy"
  /** A112 Franz Ferdinand: Death of Franz Joseph must have been played. */
  | "franz-joseph"
  /** A67 International Conference: printed "Play when the WTT reaches 5". */
  | "wtt-max"
  /** A standard event play waits for the pending decision to resolve. */
  | "pending";

export interface EventPlayability {
  ok: boolean;
  reason?: PlayBlockReason;
}

const OK: EventPlayability = {ok: true};
const deny = (reason: PlayBlockReason): EventPlayability => ({ok: false, reason});

/** True when a player power owns an influence or control marker in the space. */
const hasPlayerMarker = (G: ImperialElegyState, space: string): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  return isPower(state.control) || isPower(state.influence);
};

const africanPlayerMarkerSpaces = (G: ImperialElegyState): string[] =>
  Object.values(SPACES)
    .filter((def) => def.region === "africa" && hasPlayerMarker(G, def.id))
    .map((def) => def.id);

interface PowerListGate {
  /** Printed "Playable by" list (omitted = no list printed). */
  allowed?: readonly Power[];
  /** Printed exclusions ("Cannot be played by the Ottomans"). */
  denied?: readonly Power[];
  /** Printed "(Germany only after unification)" qualifier. */
  germanyAfterUnification?: boolean;
}

/** Printed power restrictions from `constant/cards.data.ts`; absent means open to all. */
const POWER_LIST_GATES: Partial<Record<CardId, PowerListGate>> = {
  // A34 Decline of the Qing — UK, France, Russia or Germany (after unification).
  "IE-A034": {allowed: ["UK", "FR", "RU", "GE"], germanyAfterUnification: true},
  // A36 Rebellions in China — UK, France, Russia or Germany (after unification).
  "IE-A036": {allowed: ["UK", "FR", "RU", "GE"], germanyAfterUnification: true},
  // A37 The Great Game — UK, Ottomans, France or Russia.
  "IE-A037": {allowed: ["UK", "OT", "FR", "RU"]},
  // A21 National Railroad — footer "Cannot be played by OT".
  "IE-A021": {denied: ["OT"]},
  // A75 Second Industrial Revolution — cannot be played by the Ottomans.
  "IE-A075": {denied: ["OT"]},
  // A78 Crack Colonial Troops — UK, France, Russia or Germany.
  "IE-A078": {allowed: ["UK", "FR", "RU", "GE"]},
  // A79 Loose Grip — UK, France or Germany (after unification).
  "IE-A079": {allowed: ["UK", "FR", "GE"], germanyAfterUnification: true},
  // A88 Our Place in the Sun — UK, France, Russia or Germany (after unification).
  "IE-A088": {allowed: ["UK", "FR", "RU", "GE"], germanyAfterUnification: true},
  // A110 Extreme Militarism — cannot be played by the UK.
  "IE-A110": {denied: ["UK"]},
};

/** Apply the printed power list; `null` means the power may play the event. */
const powerListBlock = (G: ImperialElegyState, power: Power, cardId: CardId): PlayBlockReason | null => {
  const gate = POWER_LIST_GATES[cardId];
  if (gate === undefined) return null;
  if (gate.allowed !== undefined && !gate.allowed.includes(power)) return "power-list";
  if (gate.denied !== undefined && gate.denied.includes(power)) return "power-list";
  if (gate.germanyAfterUnification && power === "GE" && G.powers.GE.unified !== true) {
    return "germany-unified";
  }
  return null;
};

/**
 * True when the card's printed power list allows `power` to play it (the
 * "Playable by / cannot be played by" footer).  Used by the Modernization
 * gift round (12.13.1): a card restricted away from the Ottoman player cannot
 * be offered or accepted as OT's industrialization card.
 */
export const powerListAllows = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  powerListBlock(G, power, cardId) !== "power-list";

/**
 * A70 Papal Influence: "Playable by France and Austria; cannot be played after
 * Italy unifies." The unification check comes first for the specific reason.
 */
const papalInfluenceBlock = (G: ImperialElegyState, power: Power): PlayBlockReason | null => {
  if (isItalyUnified(G)) return "italy-unified";
  if (power !== "FR" && power !== "AU") return "power-list";
  return null;
};

/**
 * GW-10 Exhaustion: "Neither event triggers on GW turn 0." It stays playable (27.3
 * requires it and grants its CP); only the trigger is gated.
 */
export const gwExhaustionTurnZero = (G: ImperialElegyState): boolean => (G.gw?.turn ?? 0) === 0;

/** The one printed "no effect" hint a Great War card face can show today. */
export type GwEventHint = "gw-turn-0";

export const gwEventHint = (G: ImperialElegyState, cardId: CardId): GwEventHint | null =>
  cardId === "IE-GW-10" && gwExhaustionTurnZero(G) ? "gw-turn-0" : null;

/**
 * Whether a played card leaves the game: `CardDef.remove` is unconditional,
 * `removeFromTurn` is A069's printed turn N and depends on the play's turn.
 */
export const removesAfterPlay = (G: ImperialElegyState, cardId: CardId): boolean => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return false;
  if (card.remove) return true;
  return card.removeFromTurn !== undefined && G.turn >= card.removeFromTurn;
};

/** Whether playing a card through its printed effect removes it after resolution. */
export const removesAfterEvent = (G: ImperialElegyState, cardId: CardId): boolean =>
  removesAfterPlay(G, cardId) || CARD_BY_ID[cardId]?.removeAfterEvent === true;

/** A54 Failed Reforms: "Cannot be played after The Young Turks"; mandatory A106 leaves no way back. */
export const youngTurksBlocksFailedReforms = (G: ImperialElegyState, cardId: CardId): boolean =>
  cardId === "IE-A054" && G.persistent.youngTurks === true;

/**
 * A70's CP half: "Remove from the game if played for CP and Italy is unified",
 * separate from {@link eventPlayability} since the CP path is not an event.
 */
export const removeAfterCpPlay = (G: ImperialElegyState, cardId: CardId): boolean =>
  cardId === "IE-A070" && isItalyUnified(G);

/**
 * Response/combat cards with a second, normal-event half — A41, A65 (flip a
 * reduced rebel, draw a card) and A67 (WTT −1). All others are `battle-window`.
 */
export const RESPONSE_CARDS_WITH_NORMAL_EVENT: ReadonlySet<CardId> = new Set([
  "IE-A041",
  "IE-A065",
  "IE-A067",
]);

/**
 * The printed event prerequisites by card id, covering every `playCard(...,
 * "event")`; power-list-only cards pass through {@link POWER_LIST_GATES}.
 */
export const eventPlayability = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): EventPlayability => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return deny("unknown-card");
  // 9.1.5: A105 is the one mandatory *response*. Its event has no impulse mode,
  // and the CP mode is asked by `cpPlayability`; while the WTT rise is live that
  // CP mode is shut and the card's own most specific statement is the MUST
  // clause, so name it instead of the generic "response only". The test uses
  // `currentTurn`, the same stamp the CP gate and the response trigger read.
  const responseOnly = responseOnlySlotBlock(G, cardId);
  if (responseOnly !== null) return responseOnly;
  if (card.type === "mandatoryResponse") return deny("response-only");
  // Printed "normal event" exceptions keep their event mode; other response or
  // combat cards are battle-window only.
  if ((card.type === "response" || card.type === "combat") && !RESPONSE_CARDS_WITH_NORMAL_EVENT.has(cardId)) {
    return deny("battle-window");
  }

  // Specific printed conditions come before the power lists, so a GE player
  // attempting A70 after unification sees "italy-unified", not "power-list".
  if (cardId === "IE-A070") {
    const reason = papalInfluenceBlock(G, power);
    return reason === null ? OK : deny(reason);
  }
  const listReason = powerListBlock(G, power, cardId);
  if (listReason !== null) return deny(listReason);

  switch (cardId) {
    case "IE-A031":
      return hasPlayerMarker(G, "afghanistan") ? OK : deny("afghanistan-marker");
    case "IE-A049": {
      const bavaria = G.spaces.bavaria;
      const independent = bavaria?.control === "Bavaria";
      return independent && bavaria?.ally === "AU" ? OK : deny("bavaria-austrian");
    }
    case "IE-A068":
      return G.persistent.acw === true || G.persistent.csaIndependent === true
        ? deny("acw")
        : OK;
    case "IE-A071": {
      const control = G.spaces.egypt?.control ?? null;
      return control !== null && !isPower(control) ? OK : deny("egypt-minor");
    }
    case "IE-A081":
      return G.spaces["central-asia"]?.control === "RU" ? OK : deny("central-asia");
    case "IE-A087":
      return africanPlayerMarkerSpaces(G).length > 0 ? OK : deny("mahdist-target");
    case "IE-A096": {
      if (!(G.persistent.meiji === true || G.flags.meiji === true)) return deny("meiji");
      // Errata: playable only while no *other* player controls Japan; Japan's
      // own marker and an uncontrolled Japan both pass.
      const control = G.spaces.japan?.control ?? null;
      return isPower(control) && control !== power ? deny("japan-controlled") : OK;
    }
    case "IE-A102": {
      const control = G.spaces.morocco?.control ?? null;
      return isPower(control) && control !== power ? OK : deny("morocco-other");
    }
    case "IE-A103":
      return flashpointController(G, "balkans").includes("OT") ? deny("balkans-ottoman") : OK;
    case "IE-A067":
      // Printed "Play when the WTT reaches 5" opens the whole card (+2 DRM and the
      // WTT decrease); the standard-event use waits for any pending decision.
      if (G.wtt < 5) return deny("wtt-max");
      return G.pending === null ? OK : deny("pending");
    case "IE-A065":
      // Printed normal-event half: flip a reduced rebel to full and draw a card;
      // the marker half is `pacify(..., "marker")`, not this gate.
      return reducedRebelSpaces(G).length > 0 ? OK : deny("no-reduced-rebel");
    case "IE-A108":
      return G.persistent.dreadnoughts === true ? OK : deny("dreadnought");
    case "IE-A112":
      return G.persistent.franzJosephDead === true ? OK : deny("franz-joseph");
    case "IE-H-AU-8":
      return G.persistent.dualMonarchyPlayed === true || G.persistent.dualMonarchy === true
        ? OK
        : deny("dual-monarchy");
    default:
      return OK;
  }
};

/** Printed response triggers that depend on live state, not on the impulse. */
export type ResponseTriggerBlock =
  /** A67 is printed "Play when the WTT reaches 5". */
  | "crisis-window"
  /** A67 cannot be played in response to A105 Impulsive Ruler. */
  | "impulsive-ruler"
  /** A44's printed French loss / stability decrease. */
  | "france-trigger"
  /** A89/A109's printed Russian stability decrease. */
  | "russia-trigger"
  /** A105's printed "MUST be played as a response card if the WTT increases". */
  | "wtt-trigger"
  /** A65's marker half is played inside the pacification window. */
  | "pacification-window";

/** True when a recorded turn is the current or the previous one. */
const recentTurn = (G: ImperialElegyState, value: unknown): boolean =>
  Number(value ?? -1) >= G.turn - 1;

/** True when the stamped event happened on the current turn (A105's response window). */
const currentTurn = (G: ImperialElegyState, value: unknown): boolean =>
  Number(value ?? -1) === G.turn;

/**
 * The live half of a printed response trigger: 9.1.3's "specific conditions… to
 * be played" — the impulse window alone is not one. `null` means satisfied.
 */
export const responseTriggerBlock = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): ResponseTriggerBlock | null => {
  // The acting seat is part of the printed power lists, not these triggers;
  // A44/A89/A109 are played by any holder whose condition is met.
  void power;
  switch (cardId) {
    case "IE-A067": {
      // Printed "Play when the WTT reaches 5": that climb opens the crisis; a
      // lower-tension crisis has no roll for the +2 DRM to amend.
      if (G.wtt < 5 || G.pending?.kind !== "crisis") return "crisis-window";
      const inciting = String(G.flags.crisisIncitingCard ?? G.pending.context?.inciting ?? "");
      // "exception: cannot be played in response to Impulsive Ruler."
      return inciting === "IE-A105" ? "impulsive-ruler" : null;
    }
    case "IE-A065":
      // "Play prior to a pacification roll": that roll is a move and the card is
      // a pre-roll option (`moves.ts#pacify`), never a generic impulse response.
      return "pacification-window";
    case "IE-A044": {
      // "Play during the Victory Step… or if French stability decreases." The
      // window opens at an impulse start, so a past turn still counts.
      const lost = recentTurn(G, G.flags.frLostWarTurn);
      const decreased = recentTurn(G, G.powers.FR?.flags.stabilityDecreasedTurn);
      return lost || decreased ? null : "france-trigger";
    }
    case "IE-A089":
      // "Play if Russian stability has been decreased." Past tense, so the loss
      // stays a legal trigger for the rest of the game.
      return G.powers.RU?.flags.stabilityDecreased === true ? null : "russia-trigger";
    case "IE-A109":
      // "Play if Russian stability decreases." Present tense, but the impulse
      // window can open just after the turn boundary.
      return recentTurn(G, G.powers.RU?.flags.stabilityDecreasedTurn) ? null : "russia-trigger";
    case "IE-A105":
      // "MUST be played as a response card if the WTT increases." The trigger
      // expires once the turn advances; a past turn's increase no longer shuts CP play.
      return currentTurn(G, G.flags.wttIncreasedTurn) ? null : "wtt-trigger";
    default:
      return null;
  }
};

/** Convenience boolean form for board controls and quick checks. */
export const canPlayEvent = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  eventPlayability(G, power, cardId).ok;

/**
 * CP play (12.0): "All cards except Mandatory Event cards can be played for CP".
 * A mandatory event resolves first; only A105's clause adds a real CP gate.
 */
export const cpPlayability = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): EventPlayability => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return deny("unknown-card");
  // A105 is printed "May be played for CP if you have 3 or fewer cards in hand
  // (including this)"; no other card has a CP-mode clause.
  if (card.type === "mandatoryResponse" && cardId === "IE-A105") {
    // "MUST be played as a response card if the WTT increases": then CP is shut.
    if (currentTurn(G, G.flags.wttIncreasedTurn)) return deny("impulsive-ruler-response");
    const hand = G.powers[power]?.hand.length ?? 0;
    return hand <= 3 ? OK : deny("impulsive-ruler-hand");
  }
  return OK;
};

/** Convenience boolean form for the CP button and the move's shared gate. */
export const canPlayForCp = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  cpPlayability(G, power, cardId).ok;

/**
 * A105's "MUST be played as a response card if the WTT increases" is a gate on
 * *every* way of spending the card outside its response window, not just the CP
 * play: the CP chain, a war-budget payment and the industrialization slot all
 * spend an impulse's card, and all of them would otherwise resolve the printed
 * event (12.13) the MUST clause forbids. The printed hand-size clause
 * ("3 or fewer cards") belongs to the CP mode alone, so it is not repeated here.
 *
 * `null` when the card is not A105 or the WTT did not rise this turn.
 */
export const responseOnlySlotBlock = (
  G: ImperialElegyState,
  cardId: CardId,
): EventPlayability | null => {
  if (cardId !== "IE-A105") return null;
  return currentTurn(G, G.flags.wttIncreasedTurn) ? deny("impulsive-ruler-response") : null;
};
