/**
 * The final score table's time figures.
 *
 * `G.timeTracking.*Ms` changes on every move, and the table draws a running
 * clock for the player whose turn it is.  The clock is captured once per state
 * (not per render), so these tests pin the two things that can go wrong:
 *
 *   - the same state must produce the same time twice (no `Date.now()` in
 *     render), and
 *   - a snapshot from a previous turn must never be added to the current turn's
 *     start (a stale clock would freeze or jump the timer).
 */
import {clockSnapshotOf, timeSnapshotForPlayer} from "./finalClock";

const state = (tracking: Record<string, unknown>) => ({
    timeTracking: {
        hasStartedTiming: true,
        currentRound: 1,
        currentTurnPlayer: "1",
        currentTurnStartedAtMs: 1_000,
        serverNowMs: 4_000,
        roundTimeMsByPlayer: {0: 5_000, 1: 2_000},
        totalTimeMsByPlayer: {0: 60_000, 1: 30_000},
        ...tracking,
    },
} as never);

describe("final score clock", () => {
    test("the running player's time is the snapshot minus the turn start", () => {
        const G = state({});
        const clock = {nowMs: 4_000, startedAtMs: 1_000, currentPlayer: "1"};
        expect(timeSnapshotForPlayer(G, 1, clock)).toEqual({
            roundTimeMs: 2_000 + 3_000,
            totalTimeMs: 30_000 + 3_000,
        });
    });

    test("an idle player's time is exactly their stored total", () => {
        const G = state({});
        const clock = {nowMs: 4_000, startedAtMs: 1_000, currentPlayer: "1"};
        expect(timeSnapshotForPlayer(G, 0, clock)).toEqual({roundTimeMs: 5_000, totalTimeMs: 60_000});
    });

    test("the same state renders the same time twice", () => {
        const G = state({});
        const clock = clockSnapshotOf(G, 10_000);
        const a = timeSnapshotForPlayer(G, 1, clock);
        const b = timeSnapshotForPlayer(G, 1, clock);
        expect(a).toEqual(b);
        // A later capture of the *same* state legitimately moves the running
        // clock forward; that is the only thing allowed to change it.
        const later = clockSnapshotOf(G, 12_000);
        expect(timeSnapshotForPlayer(G, 1, later).totalTimeMs - a.totalTimeMs).toBe(2_000);
    });

    test("a snapshot from another turn is not added to this turn's start", () => {
        const G = state({currentTurnStartedAtMs: 9_000});
        const stale = {nowMs: 10_500, startedAtMs: 1_000, currentPlayer: "1"};
        expect(timeSnapshotForPlayer(G, 1, stale)).toEqual({
            roundTimeMs: 2_000,
            totalTimeMs: 30_000,
        });
    });

    test("a stale snapshot for a different player is ignored too", () => {
        const G = state({});
        const stale = {nowMs: 10_500, startedAtMs: 1_000, currentPlayer: "0"};
        expect(timeSnapshotForPlayer(G, 1, stale)).toEqual({roundTimeMs: 2_000, totalTimeMs: 30_000});
    });

    test("a clock that has not started never invents a running time", () => {
        const G = state({hasStartedTiming: false, currentTurnStartedAtMs: 0});
        const clock = clockSnapshotOf(G, 10_000);
        expect(timeSnapshotForPlayer(G, 1, clock)).toEqual({roundTimeMs: 2_000, totalTimeMs: 30_000});
    });

    test("a missing tracking block is treated as zero", () => {
        expect(timeSnapshotForPlayer({} as never, 2, undefined)).toEqual({roundTimeMs: 0, totalTimeMs: 0});
    });

    test("the snapshot records the state it was taken from", () => {
        const G = state({});
        expect(clockSnapshotOf(G, 7_777)).toEqual({nowMs: 7_777, startedAtMs: 1_000, currentPlayer: "1"});
    });
});
