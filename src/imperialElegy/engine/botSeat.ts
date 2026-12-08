/**
 * Rule 34 — *who owes a move*, and *what move*, as pure engine logic.
 *
 * Three drivers ask the same two questions and used to answer them in three
 * slightly different ways:
 *
 *   • `components/botDriver.ts` — the headless solo seats and the hotseat
 *     shell's hidden seats;
 *   • `game/ieBotDriver.ts` — the server's online bot seats;
 *   • `tools/ie-sim/harness.ts` — the seeded self-play census.
 *
 * The client copy diverged in two ways that froze live solo matches:
 *
 *   1. it skipped an **eliminated** seat outright, while the engine accepts a
 *      dead seat's own wrap-up (`gwPass` from the seat still holding the GW
 *      slot — `moves.ts` 30.0, `greatWarFlow.ts#advanceGwImpulse`'s
 *      `deadSeatBonus`).  A solo match whose active GW seat got eliminated
 *      (stability or capital, 30.1) then never advanced: every bot client
 *      concluded "not my turn" and nobody sent the pass the engine was waiting
 *      for.  The same skip also left a dead bot's `prepDone` / `endDone` /
 *      `homeChosen` unset, and those flags are reset for *every* power, so the
 *      phase could never close either.
 *   2. its repeated-refusal escape could itself be refused and was then
 *      re-sent forever, with nothing on screen.
 *
 * `botOwedNow` and `botResponseFor` are now the client driver's whole answer,
 * which is what makes the stall reproducible in a plain unit test.  The server
 * driver (`src/game/ieBotDriver.ts`) still keeps its own `botSeatToAct` /
 * `botEscapeMove` pair; they are being left alone in this change because their
 * online-bot tests pin their exact behaviour, and unifying them is a separate
 * step.  Nothing here touches `G` or needs a React tree.
 */
import type {Ctx} from "boardgame.io";
import {POWERS, type ImperialElegyState, type Power} from "../types";
import {botMoveFor} from "./bot";
import {negotiationConcluded, negotiationDoneFor} from "./negotiation";

/** A move name + arguments, the shape every driver dispatches. */
export interface BotMove {
  move: string;
  args?: unknown[];
}

/** Why a seat does or does not owe a move right now (diagnostics + tests). */
export type BotOwedReason =
  | "pending"
  | "active"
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
 * The move a **dead** seat can still legally send in each phase, or `null` when
 * it has nothing left to do.  Every branch is a move whose own guard accepts a
 * seat with `eliminated === true`:
 *
 *  - `gwManeuver` — 30.0: the seat still holding `G.activePower` winds the slot
 *    down with `gwPass`, which runs `advanceGwImpulse` for a dead seat.
 *  - `prep` / `end` — `finishPrep` / `endPhaseTurn` only write that seat's own
 *    flag, and the phase closes only once every power (dead ones included) has
 *    written it.
 *  - `diplomacy` — `finishNegotiation` *refuses* a dead seat, so the bot must
 *    skip it and pile its hidden home card instead (`pileHomeCard`); after that
 *    the seat has nothing to say and the phase closes through the living seats.
 *  - `gwPlanning` / `gwWinter` — one table-wide action; only the seat that owns
 *    the step presses it (see `botOwedNow`).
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
    // `negotiationDone` is reset for dead seats too, but `finishNegotiation`
    // refuses them and `negotiationConcluded` ignores them, so the only
    // obligation left is the home card — and `pileHomeCard` itself refuses
    // until the living seats have finished negotiating.  Waiting for that is
    // what keeps a dead seat from re-sending a refused pile every 500 ms.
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
  // action / wartime: elimination only happens during the Great War (30.1), so
  // a dead seat never holds a campaign impulse.  Name no move rather than spin
  // on a pass the engine may refuse.
  return null;
};

/**
 * Does `power` owe a move in this state?
 *
 * The living-seat rule is the original `useBotAutoSubmit` predicate, unchanged:
 * an open decision addressed to the seat; otherwise its own impulse (`isActive`
 * for action / wartime / prep / diplomacy / gwManeuver), a diplomacy segment it
 * may still close or answer, or its sequential turn in `end` / `gwPlanning` /
 * `gwWinter`.
 *
 * `gwPlanning` is deliberately narrowed: it is one table-wide "start the
 * maneuver" action, so a bot must not press it while a human still has planning
 * transfers to spend.  When every living seat is a bot the bot does, or the
 * step would never start (the server driver makes the same call).
 */
export const botOwedNow = (G: ImperialElegyState, power: Power): BotOwed => {
  const pending = G.pending;
  if (pending !== null && pending.power === power) return {owed: true, reason: "pending"};
  if (pending !== null) return {owed: false, reason: "other-decision"};

  const phase = G.phase;

  if (eliminatedSeat(G, power)) {
    const move = deadSeatMove(G, power);
    return move === null ? {owed: false, reason: "idle"} : {owed: true, reason: "eliminated-wrapup"};
  }

  const isActive = power === G.activePower;

  // The end phase is simultaneous: every seat is made active at once and each
  // writes its own `endDone`, and the last one moves the phase on.  `activePower`
  // is left over from the action phase and `endPhaseTurn` never advances it, so
  // gating on "active" here re-sent an idempotent `endPhaseTurn` to that one
  // seat forever while the seats behind it never got their flag written — the
  // phase could not close.  The seat's own flag is the whole answer.
  if (phase === "end") {
    return G.powers[power]?.flags.endDone === true
      ? {owed: false, reason: "idle"}
      : {owed: true, reason: "end"};
  }

  const negotiatingBot = phase === "diplomacy" && (
    !negotiationDoneFor(G, power) ||
    (G.negotiation?.offers ?? []).some((offer) => offer.status === "proposed" && offer.to === power)
  );
  // 9.1: the home-card step stays closed until every seat has finished
  // negotiating, so a bot that has closed its own segment parks instead of
  // proposing a card the engine refuses.
  const parkedUntilNegotiationCloses = phase === "diplomacy"
    && negotiationConcluded(G) === false
    && !negotiatingBot;
  if (parkedUntilNegotiationCloses) return {owed: false, reason: "parked"};

  if (isActive) return {owed: true, reason: "active"};
  if (negotiatingBot) return {owed: true, reason: "negotiating"};
  if (phase === "gwPlanning") {
    return everyLivingSeatIsABot(G) ? {owed: true, reason: "gwPlanning"} : {owed: false, reason: "idle"};
  }
  if (phase === "gwWinter") return {owed: true, reason: "gwWinter"};
  return {owed: false, reason: "idle"};
};

/**
 * The move `power` should submit now.  Pending decisions go through
 * `botMoveFor`, which already routes them to `botPendingMove` — the Rule 34
 * policy for each decision kind (34.2's pacification, 34.3's rolls, 25.7.1's
 * bonus-impulse choice).  A dead seat takes its own wrap-up; everything else is
 * the plain Rule 34 decision.
 *
 * The pending branch used to answer "the first legal option", which was a
 * reasonable *fallback* but not the bot's decision: `gwBonusImpulse` then kept
 * picking the alliance member whose budget was already spent, that member could
 * only pass, the same bonus slot reopened, and the maneuver step never reached
 * winter (a real frozen solo Great War).  `botPendingMove` prefers a member that
 * can still act, so the impasse resolves.
 */
export const botResponseFor = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove => {
  const pending = G.pending;
  if (pending !== null && pending.power === power) {
    // `botMoveFor` consults `botPendingMove` first; only fall back to the first
    // option when the policy names no move at all.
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
 * The legal escape when the decided move keeps being refused.
 *
 * A rejected move leaves the state untouched, so a client that re-sends it
 * spins forever.  The escape is the phase's own exit, chosen so it cannot be
 * refused in the state that produced the refusal:
 *
 *  - `diplomacy` closes the seat's negotiation segment first, then piles the
 *    hidden home card, and only asks to end the phase once every seat has
 *    chosen (`endDiplomacy` refuses otherwise — the old escape map sent it
 *    blindly, which is how a fresh solo match froze);
 *  - `action` uses `pass`, which for a used impulse always hands over;
 *  - the Great War uses `gwPass`, accepted for a dead seat and for a completed
 *    action alike.
 */
export const botEscapeMoveFor = (G: ImperialElegyState, power: Power): BotMove | null => {
  const pending = G.pending;
  if (pending !== null) {
    const first = pending.options[0];
    return first === undefined ? {move: "declinePending"} : {move: "resolvePending", args: [first.id]};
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
  if (phase === "wartime") return {move: "passWarMove"};
  if (phase === "end") return {move: "endPhaseTurn"};
  if (phase === "gwPlanning") return {move: "endGwPlanningMove"};
  if (phase === "gwWinter") return {move: "gwResolveWinter"};
  return {move: "gwPass"};
};
