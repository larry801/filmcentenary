/**
 * The response-card windows (9.1.3): when a response card may be played, and
 * which of its own printed gates apply.  Lives in `engine/` rather than
 * `moves.ts` so the engine's reservation drain can ask the same question at the
 * moment a window opens (`effects.ts#fireReservedResponses`) without importing
 * the move layer.  `moves.ts` re-exports every name here, so the board and the
 * suites keep importing them from `../moves`.
 */
import type {CardId, ImperialElegyState, Power} from "../types";
import {cardById, isCardId} from "./deck";
import {isCombatCardId} from "./combatCards";
import {belligerentsOf} from "./limitedWar";
import {responseTriggerBlock, youngTurksBlocksFailedReforms} from "./playability";

/** Cards printed as responses but belonging to the battle window, not the start-of-impulse window; GW-06 is a GW response played when forced to retreat, so `playResponseCard` must never consume it. */
export const RESPONSE_BATTLE_WINDOW_CARDS: ReadonlySet<CardId> = new Set([
  "IE-A043",
  "IE-A058",
  "IE-A059",
  "IE-A060",
  "IE-A061",
  "IE-A062",
  "IE-A066",
  "IE-GW-06",
]);

export type ResponseBlockReason =
  | "no-seat"
  | "pending"
  | "phase"
  | "not-active"
  | "war-status"
  | "no-gw"
  | "battle"
  | "cp-spent"
  | "not-a-card"
  | "not-response"
  | "battle-window-card"
  | "war-only"
  | "gw-only"
  /** A54 Failed Reforms: The Young Turks has already been played. */
  | "young-turks"
  /** A41/A98/A54: the printed window names one power's impulse. */
  | "printed-power"
  /** A41/A98: "This event has no effect during the Great War." */
  | "no-effect-gw"
  /** A67: "Play when the WTT reaches 5." */
  | "crisis-window"
  /** A67: "exception: cannot be played in response to Impulsive Ruler." */
  | "impulsive-ruler"
  /** A44: France must have lost a war or lost stability this turn. */
  | "france-trigger"
  /** A89/A109: Russian stability must have been decreased. */
  | "russia-trigger"
  /** A65's marker half: "Play prior to a pacification roll." */
  | "pacification-window"
  /** A105: "MUST be played as a response card if the WTT increases." */
  | "wtt-trigger";

export interface ResponseEligibility {
  ok: boolean;
  reason?: ResponseBlockReason;
  /** Set when the card is refused by its own printed text *and* the impulse window is shut; the move layer only looks at `ok`, so this is for the board. */
  window?: ResponseBlockReason;
}

const eligible = (): ResponseEligibility => ({ok: true});
const blocked = (reason: ResponseBlockReason, window?: ResponseBlockReason): ResponseEligibility =>
  ({ok: false, reason, ...(window !== undefined ? {window} : {})});

/**
 * 9.1.3's printed triggers are not impulse starts: A44 (a lost war or a drop in
 * French stability), A89/A109 (a drop in Russian stability) and A105 (a rise in
 * the WTT) are played when the condition happens, during anyone's impulse.  The
 * impulse window stays the ordinary route; this is the narrow second route, and
 * it never overrides an open decision or a live battle.
 */
export const IMMEDIATE_TRIGGER_RESPONSES: ReadonlySet<CardId> = new Set([
  "IE-A044",
  "IE-A089",
  "IE-A109",
  "IE-A105",
]);

export const triggeredResponseWindowOpen = (G: ImperialElegyState): boolean =>
  G.pending === null &&
  G.battle === null &&
  (G.phase === "action" || G.phase === "wartime" || G.phase === "gwManeuver");

/** Is `power` at the start of an impulse in one of the response windows? Action phase: no CP spent this impulse (recorded explicitly, since `cpRemaining` is not enough after the last CP). Wartime alliance: every belligerent. Wartime maneuver: only the active belligerent before any war budget is spent. Great War maneuver: only before the first GW action of the impulse. */
export const responseWindowFor = (
  G: ImperialElegyState,
  power: Power | null,
): ResponseEligibility => {
  if (power === null) return blocked("no-seat");
  if (G.pending !== null) return blocked("pending");
  if (G.phase === "action") {
    if (G.activePower !== power) return blocked("not-active");
    if (G.cpRemaining > 0 || G.powers[power].flags.actionCpSpentThisImpulse === true) {
      return blocked("cp-spent");
    }
    return eligible();
  }
  if (G.phase === "wartime") {
    if (!G.war) return blocked("war-status");
    if (G.war.status === "alliance") {
      // The alliance step belongs to the whole war, not to the impulse holder; every participating belligerent may answer.
      if (!belligerentsOf(G.war).includes(power)) return blocked("not-active");
      if (G.battle !== null) return blocked("battle");
      return eligible();
    }
    if (G.war.status !== "maneuver") return blocked("war-status");
    if (G.activePower !== power) return blocked("not-active");
    if (G.battle !== null) return blocked("battle");
    if (G.powers[power].flags.warCpSpentThisImpulse === true ||
        G.powers[power].flags.warFreeDeployThisImpulse === true) return blocked("cp-spent");
    return eligible();
  }
  if (G.phase === "gwManeuver") {
    if (!G.gw || !G.gw.active) return blocked("no-gw");
    if (G.activePower !== power) return blocked("not-active");
    if (G.battle !== null) return blocked("battle");
    if (Number(G.powers[power].flags.gwActionsThisImpulse ?? 0) > 0) return blocked("cp-spent");
    return eligible();
  }
  return blocked("phase");
};

/** Cards printed "Playable at the start of [power]'s impulse". The shared action deck can put them in any hand, so without the printed power the event would fire for the wrong seat (A41 Germany's DRM, A98 France -1, A54 Ottoman armies). */
export const PRINTED_RESPONSE_POWERS: Readonly<Partial<Record<CardId, Power>>> = Object.freeze({
  "IE-A041": "GE",
  "IE-A054": "OT",
  "IE-A098": "FR",
});

/** A41/A98 are printed "This event has no effect during the Great War." */
const NO_EFFECT_GW_RESPONSES: ReadonlySet<CardId> = new Set(["IE-A041", "IE-A098"]);

/** True when the card's printed impulse window belongs to another power. */
export const printedResponsePower = (cardId: CardId): Power | undefined =>
  PRINTED_RESPONSE_POWERS[cardId];

/** War-only cards whose printed window is the maneuver step. */
const WAR_MANEUVER_RESPONSES: ReadonlySet<CardId> = new Set(["IE-A023", "IE-A024", "IE-A063"]);
/** A063 is printed for the Maneuver Step but may also be played at the
 *  alliance-to-maneuver transition; A064 is alliance-step only. */
const WAR_ALLIANCE_RESPONSES: ReadonlySet<CardId> = new Set(["IE-A063", "IE-A064"]);

/**
 * The cards a holder may commit to in advance (`moves.ts#reserveResponse`).  A
 * reservation fires at the impulse boundary only, so it is limited to cards whose
 * printed window *is* a boundary the engine has a fire point for:
 * - A65 and A67 are type `response` but their windows are a pacification roll and
 *   the open crisis, which are not boundaries, so a reservation would wait forever.
 * - A064 is the war's alliance step, likewise not an impulse boundary
 *   (`responseWindowFor`'s wartime-alliance branch has no fire point), so it is
 *   excluded the same way; A023/A024/A063 print the maneuver step, which fires at
 *   `startWarManeuver` / `recordWarPass`.
 * - Battle-window, combat and `gwOnly` cards fire inside a battle, not at a boundary.
 */
export const RESERVABLE_RESPONSE_CARDS = (cardId: CardId): boolean => {
  if (!isCardId(cardId)) return false;
  const card = cardById(cardId);
  if (card.type !== "response") return false;
  if (RESPONSE_BATTLE_WINDOW_CARDS.has(cardId) || isCombatCardId(cardId)) return false;
  if (card.gwOnly === true) return false;
  if (cardId === "IE-A064" || cardId === "IE-A065" || cardId === "IE-A067") return false;
  return true;
};

/** Window plus per-card restrictions; safe to call from the UI. */
export const responseCardEligibility = (
  G: ImperialElegyState,
  power: Power | null,
  cardId: CardId,
): ResponseEligibility => {
  // The card's own printed gates are asked first, because the generic "responses are played at the start of an impulse" is true of every response card and would hide why this one is unusable. The window is still enforced below.
  const windowPower = isCardId(cardId) ? printedResponsePower(cardId) ?? power : power;
  const window = responseWindowFor(G, windowPower);
  // 9.1.3: a response must also meet its own printed trigger; A67's window is the open crisis decision, and A105's is "MUST be played as a response card if the WTT increases".
  let triggeredWindow = false;
  if (isCardId(cardId) && (cardById(cardId).type === "response" || cardId === "IE-A105") && power !== null) {
    const trigger = responseTriggerBlock(G, power, cardId);
    if (trigger !== null) return blocked(trigger, window.ok ? undefined : window.reason);
    // A satisfied printed trigger is itself a legal window (A44/A89/A109/A105),
    // even during another player's impulse or after CP were spent.
    triggeredWindow = IMMEDIATE_TRIGGER_RESPONSES.has(cardId) && triggeredResponseWindowOpen(G);
    if (cardId === "IE-A067") return eligible();
  }
  const ownGate = (): ResponseEligibility | null => {
    if (!isCardId(cardId)) return null;
    const card = cardById(cardId);
    if (card.type !== "response") return null;
    const withWindow = (reason: ResponseBlockReason): ResponseEligibility =>
      blocked(reason, window.ok ? undefined : window.reason);
    if (NO_EFFECT_GW_RESPONSES.has(cardId) && G.gw?.active === true) return withWindow("no-effect-gw");
    if (youngTurksBlocksFailedReforms(G, cardId)) return withWindow("young-turks");
    return null;
  };
  const own = ownGate();
  if (own !== null) return own;
  if (!window.ok && !triggeredWindow) return window;
  if (!isCardId(cardId)) return blocked("not-a-card");
  const card = cardById(cardId);
  // A105 Impulsive Ruler is printed as a mandatory response card; its trigger above decides the window.
  if (card.type !== "response" && cardId !== "IE-A105") return blocked("not-response");
  // A41/A98: "This event has no effect during the Great War."
  if (NO_EFFECT_GW_RESPONSES.has(cardId) && G.gw?.active === true) return blocked("no-effect-gw");
  // A54's printed "Cannot be played after The Young Turks" turn gate.
  if (youngTurksBlocksFailedReforms(G, cardId)) return blocked("young-turks");
  // Combat cards and GW-06 are played in the battle card window instead.
  if (RESPONSE_BATTLE_WINDOW_CARDS.has(cardId) || isCombatCardId(cardId) || card.kind === "greatWar") {
    return blocked("battle-window-card");
  }
  // `warOnly` is a limited-war window, never the action phase or the GW.
  if (card.warOnly) {
    if (G.phase !== "wartime" || G.war === null) return blocked("war-only");
    if (G.war.status === "alliance") {
      // The alliance step opens only A063/A064; A023/A024 are maneuver-only.
      if (!WAR_ALLIANCE_RESPONSES.has(cardId)) return blocked("war-status");
    } else if (G.war.status === "maneuver") {
      // A064 is printed for the alliance step only.
      if (!WAR_MANEUVER_RESPONSES.has(cardId)) return blocked("war-status");
    } else {
      return blocked("war-status");
    }
  } else if (G.phase === "wartime" && G.war?.status === "alliance") {
    // Generic impulse responses have no impulse during the alliance step.
    return blocked("war-status");
  }
  if (card.gwOnly && G.gw?.active !== true) return blocked("gw-only");
  return eligible();
};
