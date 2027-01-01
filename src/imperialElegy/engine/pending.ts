import {Ctx} from "boardgame.io";
import {eventsOf} from "../../pluginApi";
import {ImperialElegyState, PendingDecision, PendingKind, PendingOption, Power, POWERS} from "../types";

export const seatOf = (power: Power): string => String(POWERS.indexOf(power));

export const powerOfSeat = (seat: string | null | undefined): Power | undefined =>
  seat === null || seat === undefined ? undefined : POWERS[Number(seat)];

export const currentDecision = (G: ImperialElegyState): PendingDecision | null => G.pending;

/** Create a decision and give the deciding player the pending stage. */
export const openDecision = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  decision: Omit<PendingDecision, "id" | "createdAt">,
): PendingDecision => {
  const id = `d${G.decisionSeq++}`;
  const pending: PendingDecision = {
    id,
    createdAt: G.decisionSeq,
    ...decision,
  };
  if (G.pending !== null) {
    // AU's Unstable Situation roll opens as a side effect of a stability change
    // while the caller's resolution is still running. It must resolve first, so
    // any decision the caller opens afterwards is suspended beneath it.
    if (G.pending.kind === "auUnstable") {
      G.pendingStack.push(pending);
      eventsOf(ctx).setActivePlayers({all: "play"});
      return pending;
    }
    G.pendingStack.push(G.pending);
  }
  G.pending = pending;
  // The deciding power is often not the one that played the card, and boardgame.io dispatches
  // only for active players, so every seat is active while a decision is open. This widens
  // dispatch, not the rules: moves still check `G.activePower` and only the decider may resolve.
  eventsOf(ctx).setActivePlayers({all: "play"});
  return pending;
};

/**
 * Clear a prompt its own chain has answered before opening the next stage, without
 * discarding AU's side-effect `auUnstable` decision: that prompt is answered first
 * and `openDecision` then suspends the next stage on `pendingStack` beneath it.
 */
export const clearOwnPending = (G: ImperialElegyState): void => {
  if (G.pending?.kind !== "auUnstable") G.pending = null;
};

/** Pop the next suspended decision, or return control to the active power. */
export const closeDecision = (G: ImperialElegyState, ctx?: Ctx): PendingDecision | null => {
  // A caller unwinding its own interrupted chain must not discard an auUnstable
  // decision that opened as a side effect of `changeStability`; that choice is
  // resolved through `resolveAuUnstableChoice`, which pops the stack itself.
  if (G.pending?.kind === "auUnstable") return null;
  const next = G.pendingStack.pop() ?? null;
  G.pending = next;
  if (next !== null && ctx) return next;
  return null;
};

export const option = (
  id: string,
  label: string,
  data?: Record<string, unknown>,
  secret = false,
  labelZh?: string,
): PendingOption => ({id, label, labelZh, data, secret});

export const requireDecision = (G: ImperialElegyState, playerID: string | null): PendingDecision => {
  const pending = G.pending;
  if (!pending) throw new Error("no pending decision");
  if (playerID !== seatOf(pending.power)) throw new Error("not your decision");
  return pending;
};

export const findOption = (pending: PendingDecision, optionId: string): PendingOption => {
  const found = pending.options.find((o) => o.id === optionId);
  if (!found) throw new Error(`illegal option ${optionId}`);
  return found;
};

/**
 * Generic decision factory used by card effects. `promptZh` is the Chinese prompt: state-built
 * prompts (names, stages, counts) cannot be translated by the board, so the engine supplies
 * both; a fixed prompt may omit it and use the board's `PROMPT_ZH`.
 */
export const decision = (
  kind: PendingKind,
  power: Power,
  prompt: string,
  options: PendingOption[],
  context?: Record<string, unknown>,
  promptArgs?: Record<string, unknown>,
  promptZh?: string,
): Omit<PendingDecision, "id" | "createdAt"> => ({
  kind,
  power,
  prompt,
  promptZh,
  promptArgs,
  options,
  context,
  blocking: true,
});
