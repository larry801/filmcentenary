/**
 * Rule 34 — *who owes a move*, and *what move*, as pure engine logic, shared by
 * `components/botDriver.ts`, `game/ieBotDriver.ts` and `tools/ie-sim/harness.ts`.
 *
 * An eliminated seat must not be skipped: the engine accepts its wrap-up (`gwPass`
 * while it holds the GW slot — 30.0, 30.1) and still needs `prepDone` / `endDone` /
 * `homeChosen` written, or a solo match whose active GW seat died never advances.
 * `botOwedNow` and `botResponseFor` are the client driver's whole answer, so the stall
 * is reproducible in a unit test; the server driver keeps its own pair.
 */
import type {Ctx} from "boardgame.io";
import {POWERS, type ImperialElegyState, type Power} from "../types";
import {botAllianceShiftSide, botMoveFor} from "./bot";
import {negotiationConcluded, negotiationDoneFor} from "./negotiation";
import {ukBalanceOfPowerOwed} from "./botHomeCards";

/** A move name + arguments, the shape every driver dispatches. */
export interface BotMove {
  move: string;
  args?: unknown[];
}

/** Why a seat does or does not owe a move (diagnostics + tests). */
export type BotOwedReason =
  | "pending"
  | "active"
  | "warDefenseSetup"
  | "balanceOfPower"
  | "negotiating"
  | "end"
  | "gwPlanning"
  | "gwWinter"
  | "eliminated-wrapup"
  | "other-decision"
  | "parked"
  | "idle";

export interface BotOwed {
  owed: boolean;
  reason: BotOwedReason;
}

const eliminatedSeat = (G: ImperialElegyState, power: Power): boolean =>
  G.powers?.[power]?.eliminated === true;

/** True when no living seat is played by a human, read from the public list. */
const everyLivingSeatIsABot = (G: ImperialElegyState): boolean => {
  const bots = Array.isArray(G.bots) ? (G.bots as unknown[]) : [];
  const living = POWERS.filter((power) => G.powers?.[power]?.eliminated !== true);
  return living.length > 0 && living.every((power) => bots.includes(power));
};

/**
 * The move a **dead** seat can still legally send, or `null`; each is a move whose own
 * guard accepts `eliminated === true`. `gwManeuver` — 30.0: `gwPass` while it holds
 * `G.activePower` (runs `advanceGwImpulse`). `prep`/`end`: its own `finishPrep` /
 * `endPhaseTurn` flag. `diplomacy`: `finishNegotiation` refuses it, so it piles its
 * home card instead. `gwPlanning`/`gwWinter`: one table-wide action, pressed only by
 * the seat that owns the step.
 */
const deadSeatMove = (G: ImperialElegyState, power: Power): BotMove | null => {
  const phase = G.phase;
  if (phase === "gwManeuver") {
    return G.activePower === power && G.battle === null ? {move: "gwPass"} : null;
  }
  if (phase === "prep") {
    return G.powers[power]?.flags.prepDone !== true ? {move: "finishPrep"} : null;
  }
  if (phase === "diplomacy") {
    // `finishNegotiation` refuses a dead seat and `negotiationConcluded` ignores it, so
    // the only duty left is the home card — and `pileHomeCard` refuses until the living
    // seats finish, so waiting prevents a refused pile every 500 ms.
    if (!negotiationConcluded(G)) return null;
    return G.powers[power]?.flags.homeChosen !== true ? {move: "pileHomeCard"} : null;
  }
  if (phase === "end") {
    return G.powers[power]?.flags.endDone !== true ? {move: "endPhaseTurn"} : null;
  }
  if (phase === "gwPlanning") {
    return everyLivingSeatIsABot(G) ? {move: "endGwPlanningMove"} : null;
  }
  if (phase === "gwWinter") {
    return {move: "gwResolveWinter"};
  }
  // action / wartime: elimination only happens in the Great War (30.1), so a dead seat
  // never holds a campaign impulse — name no move rather than spin on a pass.
  return null;
};

/**
 * Does `power` owe a move in this state? An open decision addressed to it; otherwise
 * its own impulse, a diplomacy segment it may close or answer, or its sequential turn
 * in `end` / `gwPlanning` / `gwWinter`.
 *
 * `gwPlanning` is narrowed: it is one table-wide "start the maneuver" action, so a bot
 * presses it only when every living seat is a bot, or the step never starts.
 */
export const botOwedNow = (G: ImperialElegyState, power: Power): BotOwed => {
  if (G.settlementReviews?.length) return {owed: false, reason: "other-decision"};
  const pending = G.pending;
  if (pending !== null && pending.power === power) return {owed: true, reason: "pending"};
  if (pending !== null) return {owed: false, reason: "other-decision"};

  const phase = G.phase;
  // The UK bot's Balance of Power offer comes in the declaration window, before the
  // war attacker/defender would otherwise take the seat.
  if (phase === "wartime" && ukBalanceOfPowerOwed(G, "UK")) {
    return power === "UK"
      ? {owed: true, reason: "balanceOfPower"}
      : {owed: false, reason: "parked"};
  }

  if (eliminatedSeat(G, power)) {
    const move = deadSeatMove(G, power);
    return move === null ? {owed: false, reason: "idle"} : {owed: true, reason: "eliminated-wrapup"};
  }

  const isActive = power === G.activePower;

  // The end phase is simultaneous: every seat writes its own `endDone` and the last one
  // moves the phase on, but `endPhaseTurn` never advances the stale `activePower`, so
  // gating on "active" re-sent it to one seat forever. The flag is the whole answer.
  if (phase === "end") {
    return G.powers[power]?.flags.endDone === true
      ? {owed: false, reason: "idle"}
      : {owed: true, reason: "end"};
  }
  if (phase === "gwPlanning") {
    return everyLivingSeatIsABot(G) ? {owed: true, reason: "gwPlanning"} : {owed: false, reason: "idle"};
  }

  if (phase === "wartime" && G.war?.status === "warAim" && G.war.attacker !== power) {
    return {owed: false, reason: "parked"};
  }

  const negotiatingBot = phase === "diplomacy" && (
    !negotiationDoneFor(G, power) ||
    (G.negotiation?.offers ?? []).some((offer) => offer.status === "proposed" && offer.to === power)
  );
  // 9.1: the home-card step closes only when every seat has finished negotiating, so a
  // bot that closed its own segment parks instead of offering a refused card.
  const parkedUntilNegotiationCloses = phase === "diplomacy"
    && negotiationConcluded(G) === false
    && !negotiatingBot;
  if (parkedUntilNegotiationCloses) return {owed: false, reason: "parked"};

  if (
    phase === "wartime" && G.war?.status === "alliance" && G.war.defender === power &&
    G.war.defenderSetupDone === false
  ) return {owed: true, reason: "warDefenseSetup"};
  if (
    phase === "wartime" && G.war?.status === "alliance" && G.war.attacker === power &&
    POWERS.includes(G.war.defender as Power) && G.war.defenderSetupDone === false
  ) return {owed: false, reason: "parked"};
  if (
    phase === "wartime" && G.war?.status === "alliance" && G.war.defender === power &&
    G.war.defenderSetupDone === true
  ) return {owed: false, reason: "parked"};
  if (
    phase === "wartime" && G.war?.status === "alliance" && G.war.attacker === power &&
    G.war.defenderSetupDone === true
  ) return {owed: true, reason: "active"};

  if (isActive) return {owed: true, reason: "active"};
  if (negotiatingBot) return {owed: true, reason: "negotiating"};
  if (phase === "gwWinter") return {owed: true, reason: "gwWinter"};
  return {owed: false, reason: "idle"};
};

/**
 * The move `power` should submit now: pending decisions go through `botMoveFor` ->
 * `botPendingMove`, the Rule 34 policy per decision kind (34.2, 34.3, 25.7.1), and a
 * dead seat takes its own wrap-up. `botPendingMove` prefers a member that can still
 * act — "the first legal option" reopened the same bonus slot forever.
 */
export const botResponseFor = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove => {
  const pending = G.pending;
  if (pending !== null && pending.power === power) {
    // `botMoveFor` consults `botPendingMove` first; fall back only if it names no move.
    const decide = botMoveFor(G, ctx, power);
    if (decide.move === "resolvePending" || decide.move === "declinePending") return decide;
    const first = pending.options[0];
    return first === undefined
      ? {move: "declinePending"}
      : {move: "resolvePending", args: [first.id]};
  }
  if (eliminatedSeat(G, power)) {
    const wrap = deadSeatMove(G, power);
    if (wrap !== null) return wrap;
  }
  return botMoveFor(G, ctx, power);
};

/**
 * The legal escape when the decided move keeps being refused: a rejected move leaves
 * the state untouched, so re-sending it spins forever. Each escape is the phase's own
 * exit — `diplomacy` closes, piles the home card, then `endDiplomacy` once every seat
 * has chosen; `action` uses `pass`; the war uses `gwPass`.
 */
export const botEscapeMoveFor = (G: ImperialElegyState, power: Power): BotMove | null => {
  const pending = G.pending;
  if (pending !== null) {
    // Prefer the optional decision's own exit over whichever option happens to
    // be first: a stale candidate (a German minor absorbed by unification after
    // the decision opened) would be refused again, and the retry spins forever.
    const exit = pending.options.find((option) => option.id === "decline" || option.id === "done" || option.id === "skip");
    const chosen = exit ?? pending.options[0];
    return chosen === undefined ? {move: "declinePending"} : {move: "resolvePending", args: [chosen.id]};
  }
  const phase = G.phase;
  if (eliminatedSeat(G, power)) return deadSeatMove(G, power);
  if (phase === "prep") return {move: "finishPrep"};
  if (phase === "diplomacy") {
    if (!negotiationDoneFor(G, power)) return {move: "finishNegotiation"};
    if (G.powers[power]?.flags.homeChosen !== true) return {move: "pileHomeCard"};
    return {move: "endDiplomacy"};
  }
  if (phase === "action") return {move: "pass"};
  if (phase === "wartime") {
    const war = G.war;
    if (!war) return null;
    if (war.status === "warAim") {
      // 13.2 confirms the declared aim: `chooseWarAim` always accepts that one,
      // even if an objective has changed hands since the declaration.
      return war.attacker === power ? {move: "chooseWarAim", args: [war.warAim]} : null;
    }
    if (war.status === "alliance") {
      if (war.defender === power && war.defenderSetupDone === false) {
        // Backstop for 12.17.2's order: the mandatory 14.2 shift is answered first,
        // as `wartimePriorityOne` does on the ordinary path.
        if (war.defenderShift?.choice === true) {
          const side = botAllianceShiftSide(G, war.attacker, war.defender);
          if (side !== null) return {move: "chooseAllianceShift", args: [side]};
        }
        return {move: "finishWarDefenseSetup"};
      }
      if (war.attacker === power && (!POWERS.includes(war.defender as Power) || war.defenderSetupDone !== false)) {
        return {move: "startWarManeuver"};
      }
      return null;
    }
    if (war.status === "victory") return {move: "resolveWar"};
    return {move: "passWarMove"};
  }
  if (phase === "end") return {move: "endPhaseTurn"};
  if (phase === "gwPlanning") return {move: "endGwPlanningMove"};
  if (phase === "gwWinter") return {move: "gwResolveWinter"};
  return {move: "gwPass"};
};
