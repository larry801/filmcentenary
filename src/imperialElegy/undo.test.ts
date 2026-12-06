/**
 * The local shells' single-step undo (`engine/undo.ts`).
 *
 * Drives the real boardgame.io reducer (`CreateGameReducer`) with the IE game
 * definition wrapped by `withUndo`.  The snapshot is restored by
 * `dangerouslyFlushRawState`, so these cases pin the properties that make the
 * design safe: a move is rolled back exactly, another seat cannot undo it, a
 * phase/turn handover is undone across the boundary, the PRNG replays the same
 * die, and a bot seat never takes the point.
 */
import {Ctx} from "boardgame.io";
import {CreateGameReducer, InitializeGame, ProcessGameConfig} from "boardgame.io/internal";
import {ImperialElegyGameDef} from "./game";
import {withUndo} from "./engine/undo";
import {cardById} from "./engine/deck";
import {ImperialElegyState, POWERS} from "./types";
import {hashState} from "./testing/hash";

const game = ProcessGameConfig(withUndo(ImperialElegyGameDef) as any);
const reducer = CreateGameReducer({game, isClient: false});

const fresh = () => InitializeGame({game, numPlayers: POWERS.length});

const act = (state: any, playerID: string, type: string, args: unknown[] = []) =>
  reducer(state, {type: "MAKE_MOVE", payload: {type, args, playerID}});

const pointSeat = (state: any): string | null =>
  state.plugins.ieUndo.data.point?.seat ?? null;

/** A refused action leaves `_stateID` untouched (the reducer returns an error). */
const refused = (before: any, after: any): boolean =>
  before._stateID === after._stateID && after.transients?.error !== undefined;

/**
 * A prepared campaign reaches diplomacy without opening a setup decision: the
 * campaign scenario prints no opening NG draw, so five `finishPrep` moves take
 * the table there (the sixth sends the last ready seat and opens the phase).
 */
const sixPrepTurns = (state: any): any => {
  let s = state;
  for (const seat of ["0", "1", "2", "3", "4"]) s = act(s, seat, "finishPrep");
  return s;
};

describe("withUndo", () => {
  test("wraps every stage and phase but leaves the online definition alone", () => {
    const wrapped = withUndo(ImperialElegyGameDef);
    expect(wrapped.moves?.undoLast).toBeDefined();
    for (const phase of Object.values(wrapped.phases ?? {})) {
      for (const stage of Object.values(phase.turn?.stages ?? {})) {
        expect(stage.moves?.undoLast).toBeDefined();
      }
    }
    expect(wrapped.plugins?.some((plugin) => plugin.name === "ieUndo")).toBe(true);
    // Framework history stays off: no `_undo` growth and no framework UNDO.
    expect(wrapped.disableUndo).toBe(true);
    // The online definition (lobby, join page, server) is untouched.
    expect(ImperialElegyGameDef.moves?.undoLast).toBeUndefined();
    expect(ImperialElegyGameDef.plugins?.some((plugin) => plugin.name === "ieUndo")).not.toBe(true);
    // Idempotent: wrapping twice adds nothing.
    expect(withUndo(wrapped)).toBe(wrapped);
  });
});

describe("single-step undo", () => {
  test("an action is rolled back exactly, including phase and active players", () => {
    const start = fresh();
    const before = hashState(start.G);
    const coreCtx = (state: any) => {
      const {events: _events, random: _random, log: _log, playerID: _playerID, ieUndo: _undo, ...core} = state.ctx;
      // boardgame.io's counter bookkeeping mutates `_activePlayersNumMoves` in
      // place, so the capture must be a deep copy to survive the next move.
      return JSON.parse(JSON.stringify(core));
    };
    const ctxBefore = coreCtx(start);
    const after = act(start, "0", "finishPrep");

    expect(after._stateID).toBeGreaterThan(start._stateID);
    expect(after.G.powers.GE.flags.prepDone).toBe(true);
    expect(hashState(after.G).hash).not.toBe(before.hash);

    const undone = act(after, "0", "undoLast");
    expect(hashState(undone.G).hash).toBe(before.hash);
    expect(undone.G.powers.GE.flags.prepDone).not.toBe(true);
    // Phase, turn, current player and the active-player stage all come back.
    expect(coreCtx(undone)).toEqual(ctxBefore);
  });

  test("another seat may not undo the point", () => {
    const s1 = act(fresh(), "0", "finishPrep");
    const s2 = act(s1, "1", "finishPrep");
    // Seat 1's move replaced the point; seat 0's undo is refused.
    const tried = act(s2, "0", "undoLast");
    expect(refused(s2, tried)).toBe(true);
    // Seat 1 owns it and can.
    const undone = act(tried, "1", "undoLast");
    expect(undone._stateID).toBe(tried._stateID + 1);
    expect(undone.G.powers.GE.flags.prepDone).toBe(true);
    expect(undone.G.powers.UK.flags.prepDone).not.toBe(true);
  });

  test("a phase handover is undone across the boundary", () => {
    let s = sixPrepTurns(fresh());
    // The sixth ready closes prep and opens diplomacy.
    s = act(s, "5", "finishPrep");
    expect(s.G.phase).toBe("diplomacy");

    const undone = act(s, "5", "undoLast");
    expect(undone.G.phase).toBe("prep");
    expect(undone.G.powers.OT.flags.prepDone).not.toBe(true);
    // The flow keeps running: the last seat can move again.
    const again = act(undone, "5", "finishPrep");
    expect(again.G.phase).toBe("diplomacy");
  });

  test("a seat demoted by an impulse handover can still dispatch its undo", () => {
    let s = sixPrepTurns(fresh());
    s = act(s, "5", "finishPrep");
    // Close negotiation, choose a home card, answer Metternich, then act.
    for (const seat of ["0", "1", "2", "3", "4", "5"]) s = act(s, seat, "finishNegotiation");
    for (const seat of ["0", "1", "2", "3", "4", "5"]) {
      const power = POWERS[Number(seat)];
      s = act(s, seat, "chooseHomeCard", [s.G.powers[power].homeCards[0]]);
    }
    while (s.G.pending?.kind === "metternich") {
      s = act(s, "3", "resolvePending", [s.G.pending.options[0].id]);
    }
    expect(s.G.phase).toBe("action");
    expect(s.G.activePower).toBe("GE");

    // Spend GE's card so the impulse is used (12.0 allows a pass then).
    const card = s.G.powers.GE.hand.find((id: string) => {
      const def = cardById(id);
      return def.type !== "mandatory" && def.type !== "mandatoryResponse";
    });
    expect(card).toBeDefined();
    s = act(s, "0", "playCard", [card, "cp"]);
    expect(s.G.cpRemaining).toBeGreaterThan(0);

    // GE passes; the impulse narrows active players to the next seat, and the
    // plugin re-adds GE so its own undo is dispatchable.
    const passed = act(s, "0", "pass");
    expect(passed.G.activePower).not.toBe("GE");
    expect(pointSeat(passed)).toBe("0");
    expect(passed.ctx.activePlayers?.["0"]).toBe("play");

    // GE is no longer the active power, yet its undo lands and restores the
    // impulse — including the CP the pass forfeited.
    const undone = act(passed, "0", "undoLast");
    expect(undone._stateID).toBe(passed._stateID + 1);
    expect(undone.G.activePower).toBe("GE");
    expect(undone.G.phase).toBe("action");
    expect(undone.G.cpRemaining).toBe(s.G.cpRemaining);
  });

  test("the PRNG replays the same die", () => {
    let s = fresh();
    // `discardForStability` draws a random card from the seat's hand.
    s = act(s, "0", "discardForStability");
    const drawnFirst = s.G.discard[s.G.discard.length - 1];
    const undone = act(s, "0", "undoLast");
    const again = act(undone, "0", "discardForStability");
    expect(again.G.discard[again.G.discard.length - 1]).toBe(drawnFirst);
  });

  test("a refused move leaves the point in place", () => {
    const s1 = act(fresh(), "0", "finishPrep");
    // Closing negotiation is a diplomacy move; in prep it is refused.
    const denied = act(s1, "1", "finishNegotiation");
    expect(refused(s1, denied)).toBe(true);
    // The point still belongs to seat 0's finishPrep, so undo works.
    const undone = act(denied, "0", "undoLast");
    expect(undone._stateID).toBe(denied._stateID + 1);
    expect(undone.G.powers.GE.flags.prepDone).not.toBe(true);
  });

  test("a bot seat's move does not take the point", () => {
    // A game whose only bot is US seat 2, so seat 2's move must be skipped and
    // its human predecessor's point preserved.
    const botGame = ProcessGameConfig(withUndo({
      ...ImperialElegyGameDef,
      setup: (ctx: Ctx) => {
        const G = (ImperialElegyGameDef.setup as any)(ctx) as ImperialElegyState;
        G.bots = ["RU"]; // seat 4
        return G;
      },
    }) as any);
    const botReducer = CreateGameReducer({game: botGame, isClient: false});
    let s = botReducer(InitializeGame({game: botGame, numPlayers: POWERS.length}), {type: "MAKE_MOVE", payload: {type: "finishPrep", args: [], playerID: "0"}});
    expect(s.plugins.ieUndo.data.point?.seat).toBe("0");
    s = botReducer(s, {type: "MAKE_MOVE", payload: {type: "finishPrep", args: [], playerID: "4"}});
    // RU's move did not replace GE's point.
    expect(s.plugins.ieUndo.data.point?.seat).toBe("0");
    const undone = botReducer(s, {type: "MAKE_MOVE", payload: {type: "undoLast", args: [], playerID: "0"}});
    expect(undone.G.powers.GE.flags.prepDone).not.toBe(true);
    expect(undone.G.powers.RU.flags.prepDone).not.toBe(true);
  });
});
