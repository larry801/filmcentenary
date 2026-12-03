/**
 * The final score table's clock, pure and testable without React.
 *
 * `G.timeTracking.*Ms` is part of the synchronized state and changes on every
 * move, so a render must not read `Date.now()` itself: two renders of the same
 * state would then show two different times, and no memo above the table could
 * ever skip work honestly.  The table instead captures one snapshot when the
 * turn's visible data changes and derives every player's figures from it.
 */
import type {PlayerID} from "boardgame.io";

export interface ClockSnapshot {
    /** `Date.now()` when the snapshot was taken. */
    nowMs: number;
    /** `G.timeTracking.currentTurnStartedAtMs` at the same instant. */
    startedAtMs: number;
    /** The player whose clock was running, so a stale snapshot is detectable. */
    currentPlayer: PlayerID | null;
}

interface ClockState {
    timeTracking?: {
        currentTurnPlayer?: PlayerID | null;
        currentTurnStartedAtMs?: number;
        roundTimeMsByPlayer?: { [key: string]: number };
        totalTimeMsByPlayer?: { [key: string]: number };
    } | null;
}

/** Capture the wall clock together with the state it belongs to. */
export const clockSnapshotOf = (G: ClockState, nowMs: number): ClockSnapshot => ({
    nowMs,
    startedAtMs: G.timeTracking?.currentTurnStartedAtMs || 0,
    currentPlayer: G.timeTracking?.currentTurnPlayer ?? null,
});

/**
 * One player's round/total time at the snapshot's instant.
 *
 * A snapshot whose turn no longer matches the state is stale by definition
 * (`*Ms` fields change every move), so the state's own start wins and the
 * running term is dropped rather than counting from the wrong start.
 */
export const timeSnapshotForPlayer = (
    G: ClockState,
    playerIndex: number,
    clock: ClockSnapshot | undefined,
): { roundTimeMs: number, totalTimeMs: number } => {
    const playerID = playerIndex.toString();
    const tracking = G.timeTracking;
    const baseRound = tracking?.roundTimeMsByPlayer?.[playerID] || 0;
    const baseTotal = tracking?.totalTimeMsByPlayer?.[playerID] || 0;
    const currentPlayer = tracking?.currentTurnPlayer;
    const stateStartedAt = tracking?.currentTurnStartedAtMs || 0;
    const usable = clock !== undefined
        && clock.currentPlayer === (currentPlayer ?? null)
        && clock.startedAtMs === stateStartedAt;
    if (currentPlayer === playerID && stateStartedAt > 0) {
        const now = usable ? clock.nowMs : stateStartedAt;
        const running = Math.max(0, now - stateStartedAt);
        return {
            roundTimeMs: baseRound + running,
            totalTimeMs: baseTotal + running,
        };
    }
    return {
        roundTimeMs: baseRound,
        totalTimeMs: baseTotal,
    };
};
