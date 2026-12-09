/**
 * Move feedback: telling a refused action apart from one the engine accepted.
 * boardgame.io answers a refused move with a bare `INVALID_MOVE` but does not
 * advance `_stateID`, so comparing the counter before and after the click is an
 * engine-owned signal (`G` by reference is not).  Local hotseat reacts within a
 * tick and gets 400 ms; a remote client may queue behind another packet and gets
 * four seconds.  The probe only runs for a move the player started through a
 * labelled control — the bot driver calls raw moves and must never raise a
 * toast.  Pure: no React, no timers, no game state.
 */

/** How long to wait for `_stateID` to move before calling an action refused. */
export const FEEDBACK_TIMEOUT_MS = 400;
/** Remote updates can arrive after another player's packet; wait longer. */
export const FEEDBACK_TIMEOUT_REMOTE_MS = 4000;
/** How often the probe re-reads the state counter while it waits. */
export const FEEDBACK_POLL_MS = 40;

/**
 * A refusal probe needs the host's boardgame.io state counter; static-markup
 * suites render without one and must not schedule toasts that can never resolve.
 */
export const canProbeRefusal = (stateId: number | undefined): stateId is number =>
  typeof stateId === "number";

/** True when the counter did not advance — i.e. the engine refused the move. */
export const moveWasRefused = (before: number, after: number | undefined): boolean =>
  canProbeRefusal(after) && after === before;

/** The probe budget for this board: local hotseat reacts immediately. */
export const feedbackTimeoutMs = (hotseat: boolean): number =>
  hotseat ? FEEDBACK_TIMEOUT_MS : FEEDBACK_TIMEOUT_REMOTE_MS;

/** The human-readable description a control attaches to the move it runs. */
export interface MoveDescription {
  /** The action the player pressed ("Play for 3 CP", "Declare war"). */
  label: string;
  /** The UI's own best reason, when it already knows one. */
  reason?: string;
}

/** The board's action wrapper, shared by every panel that can run a move. */
export type DoAction = (fn: () => void, describe?: MoveDescription) => void;

export interface RefusalNotice {
  title: string;
  body: string;
  tone: "warn";
}

/**
 * The toast copy for a refused move: the title always names the action, and the
 * body is the reason the control computed or a generic "not allowed".
 */
export const refusalNotice = (
  describe: MoveDescription,
  bi: (en: string, zh: string) => string,
): RefusalNotice => ({
  title: bi(`Not allowed: ${describe.label}`, `无法执行：${describe.label}`),
  body: describe.reason ?? bi(
    "The rules do not allow that action right now.",
    "当前规则不允许该操作。",
  ),
  tone: "warn",
});
