/**
 * Printed "Playable if / after / by" gates for action and home events.
 *
 * The card faces carry hard prerequisites that the engine must enforce before
 * an event can be started: A31 needs a player marker in Afghanistan, A71 needs
 * a minor-controlled Egypt, A108 needs Dreadnought to have been played, and so
 * on.  This module is the single pure predicate for those conditions; it does
 * not replace the response/combat windows, which keep their own gates in
 * `moves.ts#responseCardEligibility` and the combat-card helper.
 *
 * The "Playable by …" power lists and the "Playable after …" turn gates live
 * here too, so a board button and the move layer always agree.  `A54` is a
 * response card, so its printed turn gate is exported as
 * {@link youngTurksBlocksFailedReforms} and called from the response window.
 */
import {CardId, ImperialElegyState, Power} from "../types";
import {CARD_BY_ID} from "./deck";
import {SPACES} from "../constant/spaces";
import {flashpointController, isPower, reducedRebelSpaces} from "./rules";

export type PlayBlockReason =
  | "unknown-card"
  | "battle-window"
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
  /**
   * A96 Empire of the Sun (errata): "Playable after Meiji Restoration and if
   * Japan is not controlled by another player."
   */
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

/**
 * Printed power restrictions, transcribed from `constant/cards.data.ts`.
 * A card absent from the table has no "Playable by / Cannot be played by"
 * clause and stays open to every power.
 */
const POWER_LIST_GATES: Partial<Record<CardId, PowerListGate>> = {
  // A34 Decline of the Qing — UK, France, Russia or Germany (after unification).
  "IE-A034": {allowed: ["UK", "FR", "RU", "GE"], germanyAfterUnification: true},
  // A36 Rebellions in China — UK, France, Russia or Germany (after unification).
  "IE-A036": {allowed: ["UK", "FR", "RU", "GE"], germanyAfterUnification: true},
  // A37 The Great Game — UK, Ottomans, France or Russia.
  "IE-A037": {allowed: ["UK", "OT", "FR", "RU"]},
  // A75 Second Industrial Revolution — cannot be played by the Ottomans.
  "IE-A075": {denied: ["OT"]},
  // A78 Crack Colonial Troops — UK, France, Russia or Germany.
  "IE-A078": {allowed: ["UK", "FR", "RU", "GE"]},
  // A41 Prussian Military Tradition — "Playable at the start of the German
  // player's impulse"; the card's other mode is a standard event during that
  // same impulse.
  "IE-A041": {allowed: ["GE"]},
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
 * A70 Papal Influence is printed "Playable by France and Austria; event cannot
 * be played after Italy unifies."  The unification check comes first so the
 * more specific printed reason wins.
 */
const papalInfluenceBlock = (G: ImperialElegyState, power: Power): PlayBlockReason | null => {
  if (G.persistent.italyUnified === true) return "italy-unified";
  if (power !== "FR" && power !== "AU") return "power-list";
  return null;
};

/**
 * GW-10 Exhaustion is printed "Neither event triggers on GW turn 0."  The card
 * is a mandatory GW event, so it stays playable (27.3 requires it to be played
 * at some point in the turn and grants its bonus CP); only the trigger is
 * gated.  The live effect consults this predicate and the board shows the
 * printed reason on the card.
 */
export const gwExhaustionTurnZero = (G: ImperialElegyState): boolean => (G.gw?.turn ?? 0) === 0;

/** The one printed "no effect" hint a Great War card face can show today. */
export type GwEventHint = "gw-turn-0";

export const gwEventHint = (G: ImperialElegyState, cardId: CardId): GwEventHint | null =>
  cardId === "IE-GW-10" && gwExhaustionTurnZero(G) ? "gw-turn-0" : null;

/**
 * Whether a played card leaves the game instead of the discard pile.
 *
 * `CardDef.remove` is unconditional; `CardDef.removeFromTurn` is the printed
 * "remove from the game if played during or after turn N" (A069 Concert of
 * Europe), which depends on the campaign turn at the moment of the play.
 */
export const removesAfterPlay = (G: ImperialElegyState, cardId: CardId): boolean => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return false;
  if (card.remove) return true;
  return card.removeFromTurn !== undefined && G.turn >= card.removeFromTurn;
};

/**
 * A54 Failed Reforms is printed "Cannot be played after The Young Turks".
 * A106 is a mandatory card, so once it resolves there is no way back into the
 * earlier window.
 */
export const youngTurksBlocksFailedReforms = (G: ImperialElegyState, cardId: CardId): boolean =>
  cardId === "IE-A054" && G.persistent.youngTurks === true;

/**
 * A70 Papal Influence is also printed "Remove from the game if played for CP
 * and Italy is unified."  The CP path is not an event, so the removal is a
 * separate predicate from {@link eventPlayability}.
 */
export const removeAfterCpPlay = (G: ImperialElegyState, cardId: CardId): boolean =>
  cardId === "IE-A070" && G.persistent.italyUnified === true;

/**
 * Response/combat cards printed with a second, *normal-event* half:
 *
 * - A41 Prussian Military Tradition — "This can also be played as a standard
 *   event during your impulse."
 * - A65 Indian Ocean Arms Trade — "OR play as a normal event to flip a rebel
 *   army from reduced to full strength. Draw an additional card."
 * - A67 International Conference — "Playable as a normal event (not as a
 *   response) to decrease the WTT by 1."
 *
 * Every other response/combat card is window-only (`battle-window`).  The set
 * is shared with the hand tray and the bot so the three cannot disagree again.
 */
export const RESPONSE_CARDS_WITH_NORMAL_EVENT: ReadonlySet<CardId> = new Set([
  "IE-A041",
  "IE-A065",
  "IE-A067",
]);

/**
 * The printed event prerequisites, keyed by card id.  Every card that can be
 * started through `playCard(..., "event")` is covered; cards without a hard
 * condition (only a "Playable by" power list) are checked through
 * {@link POWER_LIST_GATES} and always pass when their list includes the power.
 */
export const eventPlayability = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): EventPlayability => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return deny("unknown-card");
  // The printed "normal event" exceptions keep their event mode; every other
  // response/combat card is battle-window only.
  if ((card.type === "response" || card.type === "combat") && !RESPONSE_CARDS_WITH_NORMAL_EVENT.has(cardId)) {
    return deny("battle-window");
  }

  // Specific printed conditions (and their more precise reason codes) come
  // before the power lists: a GE player attempting A70 after unification sees
  // "Italy is already unified", not the generic power-list reason.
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
      // Errata: the card is playable only while no *other* player controls
      // Japan.  Japan's own control marker and an uncontrolled Japan both pass.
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
      // Printed "Play when the WTT reaches 5": the whole card — the +2 DRM and
      // the normal-event WTT decrease alike — is opened by that same trigger.
      // The response use is offered inside the open crisis decision
      // (`playResponseCard`); this is the standard-event use, so it also waits
      // for any pending decision instead of stocking the DRM outside the roll.
      if (G.wtt < 5) return deny("wtt-max");
      return G.pending === null ? OK : deny("pending");
    case "IE-A065":
      // Printed normal-event half: "play as a normal event to flip a rebel army
      // from reduced to full strength. Draw an additional card."  The marker
      // half is the pre-roll response offered by `pacify(..., "marker")`, so it
      // is not part of this gate.  Without a reduced rebel the event has no
      // legal target and would only burn the card.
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

/**
 * The live half of a printed response trigger.
 *
 * 9.1.3: "Response card events all have specific conditions which must be met
 * in order to be played."  The impulse window alone is not that condition, so
 * this predicate answers the card's own clause.  `null` means the printed
 * trigger is met (or the card has no live trigger).
 */
export const responseTriggerBlock = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): ResponseTriggerBlock | null => {
  // The acting seat is part of the printed power lists, not of these triggers;
  // A44/A89/A109 are played by any holder whose condition is met.
  void power;
  switch (cardId) {
    case "IE-A067": {
      // Printed "Play when the WTT reaches 5": the crisis the card answers is
      // the one the climb to 5 incites.  A crisis a card's own `crisis` effect
      // opened at a lower tension has no such roll, and outside the open crisis
      // decision the +2 DRM has no roll to amend at all.
      if (G.wtt < 5 || G.pending?.kind !== "crisis") return "crisis-window";
      const inciting = String(G.flags.crisisIncitingCard ?? G.pending.context?.inciting ?? "");
      // "exception: cannot be played in response to Impulsive Ruler."
      return inciting === "IE-A105" ? "impulsive-ruler" : null;
    }
    case "IE-A065":
      // "Play prior to a pacification roll."  That roll is a move, and the
      // pacifying player is offered this card as one of its pre-roll options
      // (`moves.ts#pacify`), so the *response* button is never a generic
      // impulse response.  The card's other printed half — "play as a normal
      // event to flip a rebel army" — is the ordinary event play handled by
      // `eventPlayability`, not this trigger.
      return "pacification-window";
    case "IE-A044": {
      // "Play during the Victory Step of a war in which France lost or if
      // French stability decreases."  The engine's response window is the
      // start of an impulse, which can fall on the next turn after a victory
      // step, so the present-tense trigger also covers the previous turn.
      const lost = recentTurn(G, G.flags.frLostWarTurn);
      const decreased = recentTurn(G, G.powers.FR?.flags.stabilityDecreasedTurn);
      return lost || decreased ? null : "france-trigger";
    }
    case "IE-A089":
      // "Play if Russian stability has been decreased."  Past tense: the loss
      // stays a legal trigger for the rest of the game.
      return G.powers.RU?.flags.stabilityDecreased === true ? null : "russia-trigger";
    case "IE-A109":
      // "Play if Russian stability decreases."  Present tense, but the impulse
      // window can open just after the turn boundary.
      return recentTurn(G, G.powers.RU?.flags.stabilityDecreasedTurn) ? null : "russia-trigger";
    case "IE-A105":
      // "MUST be played as a response card if the WTT increases."  Past tense
      // on the impulse boundary, like A044/A109: an increase late in the turn
      // stays a live trigger at the holder's next impulse start.
      return recentTurn(G, G.flags.wttIncreasedTurn) ? null : "wtt-trigger";
    default:
      return null;
  }
};

/** Convenience boolean form for board controls and quick checks. */
export const canPlayEvent = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  eventPlayability(G, power, cardId).ok;

/**
 * CP play (12.0): "All cards except Mandatory Event cards can be played for CP".
 * A mandatory event still reaches this move — it simply resolves its printed
 * event first — but a mandatory *response* card (A105 Impulsive Ruler) has its
 * own printed CP clause, and that clause is the only CP gate the printed faces
 * ever add.
 */
export const cpPlayability = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): EventPlayability => {
  const card = CARD_BY_ID[cardId];
  if (card === undefined) return deny("unknown-card");
  // A105 is printed "May be played for CP if you have 3 or fewer cards in your
  // hand (including this)."  Every other card has no CP-mode clause.
  if (card.type === "mandatoryResponse" && cardId === "IE-A105") {
    // "MUST be played as a response card if the WTT increases": while the
    // printed trigger stands the CP mode is closed.
    if (recentTurn(G, G.flags.wttIncreasedTurn)) return deny("impulsive-ruler-response");
    const hand = G.powers[power]?.hand.length ?? 0;
    return hand <= 3 ? OK : deny("impulsive-ruler-hand");
  }
  return OK;
};

/** Convenience boolean form for the CP button and the move's shared gate. */
export const canPlayForCp = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  cpPlayability(G, power, cardId).ok;
