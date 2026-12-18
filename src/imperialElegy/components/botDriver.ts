/**
 * One Rule 34 bot driver, shared by the hotseat board (the bot in front and the
 * five headless seats behind) and the solo page's five bot seats. Timing and
 * failure policy live here once: wait 500 ms so the human can follow the log.
 * *Who* owes a move and *what* move they owe is `engine/botSeat.ts` (shared with
 * the server driver), including the escape move; this module keeps no table.
 */
import React from "react";
import {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "../types";
import {POWER_KEYS} from "./boardHelpers";
import {botEscapeMoveFor, botOwedNow, botResponseFor} from "../engine/botSeat";

export interface BotDriverOptions {
  G: ImperialElegyState;
  ctx: Ctx;
  moves: Record<string, (...args: any[]) => void>;
  /** The seat this client belongs to. */
  viewer: Power | null;
  /** Whether this seat is a bot that may submit on its own credentials. */
  enabled: boolean;
  /** Console prefix for the repeated-refusal path, e.g. "[IE bot]". */
  label?: string;
  /**
   * Called once the match can no longer advance automatically: the escape move
   * was refused too. The solo page shows a hint instead of a silent freeze.
   */
  onStuck?: (detail: {reason: string; move: string}) => void;
}

export const powerForPlayer = (playerID: string | null): Power | null =>
  playerID === null || playerID === undefined ? null : POWER_KEYS[Number(playerID)] ?? null;

/** The retry bookkeeping: which decision was refused, and on which state. */
export interface BotFailure {
  /** `move|args` of the decision that was last attempted. */
  key: string;
  /** Fingerprint of the state it was attempted on. */
  state: string;
  /** Consecutive attempts of that same decision on that same state. */
  count: number;
  /** The escape move was already taken once for this decision and state. */
  escaped: boolean;
  /** The escape move was refused too (or none / the same move): nothing more until the state changes. */
  stuck: boolean;
}

export type BotStep =
  | {action: "submit"; move: string; args?: unknown[]; failure: BotFailure}
  | {action: "escape"; move: string; args?: unknown[]; failure: BotFailure}
  | {action: "stuck"; reason: string; move: string; failure: BotFailure};

/**
 * Decide what to do with one bot decision, given what was refused before.
 * boardgame.io re-syncs the view even on a rejected move, so a naive re-send
 * floods the console and freezes the match. In order: the same decision on the
 * same state up to 3 times, one legal escape (`botEscapeMoveFor`), then `stuck`.
 * Pure, so the escalation is testable without a React tree.
 */
export const botSubmissionStep = (
  decision: {move: string; args?: unknown[]},
  stateKey: string,
  previous: BotFailure | null,
  escape: {move: string; args?: unknown[]} | null,
): BotStep => {
  const key = `${decision.move}|${JSON.stringify(decision.args ?? [])}`;
  const sameDecision = previous !== null && previous.key === key && previous.state === stateKey;
  const count = sameDecision ? previous.count + 1 : 0;
  const escaped = sameDecision && previous.escaped;
  if (count < 3) {
    return {action: "submit", move: decision.move, args: decision.args, failure: {key, state: stateKey, count, escaped: false, stuck: false}};
  }
  // The escape gets exactly one attempt: if it did not move the state either,
  // the next round is stuck, not another escape.
  if (escaped) {
    return {
      action: "stuck",
      reason: `${decision.move} and its escape ${escape?.move ?? "-"} were both refused`,
      move: decision.move,
      failure: {key, state: stateKey, count, escaped: true, stuck: true},
    };
  }
  if (escape === null) {
    return {
      action: "stuck",
      reason: `${decision.move} is refused and this phase has no legal exit`,
      move: decision.move,
      failure: {key, state: stateKey, count, escaped: false, stuck: true},
    };
  }
  if (escape.move === decision.move && JSON.stringify(escape.args ?? []) === JSON.stringify(decision.args ?? [])) {
    return {
      action: "stuck",
      reason: `${escape.move} is refused in this phase`,
      move: decision.move,
      failure: {key, state: stateKey, count, escaped: false, stuck: true},
    };
  }
  return {action: "escape", move: escape.move, args: escape.args, failure: {key, state: stateKey, count, escaped: true, stuck: false}};
};

/**
 * Submit this seat's bot decision whenever it is the bot's turn to act.
 * `botOwedNow` decides when; `botResponseFor` decides what. An eliminated seat
 * is *not* skipped: its own wrap-up is accepted (a dead seat holding the Great
 * War slot passes through `gwPass`, 30.0), or solo matches froze.
 */
export const useBotAutoSubmit = ({G, ctx, moves, viewer, enabled, label = "[IE bot]", onStuck}: BotDriverOptions) => {
  const phase = G.phase;
  const pending = G.pending;
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const failureRef = React.useRef<BotFailure | null>(null);

  React.useEffect(() => {
    if (!enabled || viewer === null) return;
    const owed = botOwedNow(G, viewer);
    if (!owed.owed) return;
    // A seat already reported stuck on this exact state must not keep re-sending
    // the refused escape every 500 ms; a state change clears it.
    // A view's `log` is only its newest tail, so its full length is `logCount`.
    const stuckStateKey = `${G.turn}|${phase}|${G.activePower}|${G.cpRemaining}|${G.logCount ?? G.log.length}|${pending?.id ?? "-"}`;
    if (failureRef.current?.stuck === true && failureRef.current.state === stuckStateKey) return;

    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      try {
        const decision = botResponseFor(G, ctx, viewer);
        // A rejected move leaves the state untouched, so "same decision on an
        // unchanged state" is the reliable failure signal.  The escalation
        // (retry ×3 → one legal escape → visible stuck) is `botSubmissionStep`.
        const step = botSubmissionStep(decision, stuckStateKey, failureRef.current, botEscapeMoveFor(G, viewer));
        failureRef.current = step.failure;
        if (step.action === "stuck") {
          console.warn(`${label} cannot advance ${viewer}:`, step.reason);
          onStuck?.({reason: step.reason, move: step.move});
          return;
        }
        if (step.action === "escape") {
          console.warn(`${label} repeated invalid decision`, decision.move, "→ falling back to", step.move);
        }
        const fn = moves[step.move];
        if (typeof fn === "function") fn(...(step.args ?? []));
      } catch (err) {
        console.warn(`${label} auto-submit error`, err);
      }
    }, 500);

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  // G and ctx change on every game-state update — that is the correct trigger.
  // `moves` is a stable boardgame.io object.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [G, ctx, enabled, viewer, phase, pending]);
};
