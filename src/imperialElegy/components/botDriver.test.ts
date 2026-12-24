/**
 * The solo/hotseat bot driver's decisions, tested without a React tree: the
 * stall ("机器人回合不动") lived in the *client* driver, which had no test. These
 * pin its two pure parts: `botOwedNow`'s "who owes a move" table (including the
 * states that used to freeze a match — end phase, a dead seat holding the Great
 * War slot, a diplomacy seat parked until the living seats finish negotiating)
 * and `botSubmissionStep`'s escalation (three refusals → one legal phase exit →
 * `stuck`, visible to the page, instead of re-sending forever).
 */
import type {Ctx} from "boardgame.io";
import {ImperialElegyGameDef} from "../game";
import {setupImperialElegy} from "../engine/setup";
import {botEscapeMoveFor, botOwedNow, botResponseFor} from "../engine/botSeat";
import {createWarState} from "../engine/limitedWar";
import {POWERS, type ImperialElegyState, type Power} from "../types";
import {botSubmissionStep, powerForPlayer, type BotFailure} from "./botDriver";

const ctx = (): Ctx => ({
  random: {Die: () => 3, Number: () => 0.5, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "prep",
  playerID: "0",
  numPlayers: POWERS.length,
} as unknown as Ctx);

const fresh = (): ImperialElegyState => setupImperialElegy(ctx());

describe("who owes a move", () => {
  test("an open decision is owed only by the seat it is addressed to", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.pending = {
      id: "p1", power: "FR", kind: "rollChoice",
      options: [{id: "a"}, {id: "b"}],
    } as never;
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "pending"});
    expect(botOwedNow(G, "GE")).toEqual({owed: false, reason: "other-decision"});
  });

  test("the active seat owes its action", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "FR";
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "active"});
    expect(botOwedNow(G, "GE")).toEqual({owed: false, reason: "idle"});
  });

  test("the end phase is simultaneous and keyed on each seat's own flag", () => {
    // This was the endless loop: `activePower` is left over from the action
    // phase, so gating on it re-sent an idempotent `endPhaseTurn` to one seat
    // while the others never closed.
    const G = fresh();
    G.phase = "end";
    G.activePower = "FR";
    G.powers.FR.flags.endDone = true;
    expect(botOwedNow(G, "FR")).toEqual({owed: false, reason: "idle"});
    for (const power of POWERS) {
      expect(botOwedNow(G, power).owed).toBe(power !== "FR");
    }
  });

  test("a diplomacy seat parks until every living seat has finished negotiating", () => {
    const G = fresh();
    G.phase = "diplomacy";
    G.activePower = "GE";
    for (const power of POWERS) G.powers[power].flags.negotiationDone = false;
    // The active seat owes its own segment; a non-active one that has not
    // spoken is "negotiating" (it may still close or answer).
    expect(botOwedNow(G, "GE")).toEqual({owed: true, reason: "active"});
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "negotiating"});
    G.powers.FR.flags.negotiationDone = true;
    // Its own segment is closed but the table is still talking: the home-card
    // step cannot open yet, so the seat must wait rather than propose.
    expect(botOwedNow(G, "FR")).toEqual({owed: false, reason: "parked"});
  });

  test("a non-active seat says nothing outside its segment and the open decision", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "FR";
    expect(botOwedNow(G, "GE")).toEqual({owed: false, reason: "idle"});
  });

  test("gwPlanning is one table-wide action, pressed only when every living seat is a bot", () => {
    const G = fresh();
    G.phase = "gwPlanning";
    G.activePower = "FR";
    G.bots = [...POWERS];
    expect(botOwedNow(G, "GE")).toEqual({owed: true, reason: "gwPlanning"});
    G.bots = ["GE", "FR", "RU", "AU", "IT"];
    expect(botOwedNow(G, "GE")).toEqual({owed: false, reason: "idle"});
  });

  test("gwWinter is a single table-wide step", () => {
    const G = fresh();
    G.phase = "gwWinter";
    G.activePower = "FR";
    expect(botOwedNow(G, "GE")).toEqual({owed: true, reason: "gwWinter"});
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "active"});
  });

  test("a dead seat holding the Great War slot owes its pass", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    G.activePower = "FR";
    G.battle = null;
    G.powers.FR.eliminated = true;
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "eliminated-wrapup"});
    expect(botResponseFor(G, ctx(), "FR").move).toBe("gwPass");
    G.activePower = "GE";
    expect(botOwedNow(G, "FR").owed).toBe(false);
  });
});

/* --------------------------- refusal escalation --------------------------- */

/** Drive the policy the way the hook does: same decision, same state, in turn. */
const drive = (
  decision: {move: string; args?: unknown[]},
  escape: {move: string; args?: unknown[]} | null,
  rounds: number,
  stateKey = "s1",
) => {
  let failure: BotFailure | null = null;
  const steps = [];
  for (let round = 0; round < rounds; round += 1) {
    const step = botSubmissionStep(decision, stateKey, failure, escape);
    failure = step.failure;
    steps.push(step);
  }
  return steps;
};

describe("a refused decision escalates instead of spinning", () => {
  test("the same decision is retried three times, then the escape is taken once", () => {
    const steps = drive({move: "placeDiplomacy", args: ["x"]}, {move: "endDiplomacy"}, 4);
    expect(steps.map((s) => s.action)).toEqual(["submit", "submit", "submit", "escape"]);
    expect(steps[3]).toMatchObject({action: "escape", move: "endDiplomacy"});
  });

  test("a changed decision on the same state starts the count over", () => {
    // The bot's decision is a function of state, so a different one means the
    // previous refusals say nothing about this move.
    let failure: BotFailure | null = null;
    for (const move of ["a", "b", "c", "d"]) {
      const step = botSubmissionStep({move}, "s1", failure, {move: "pass"});
      failure = step.failure;
      expect(step.action).toBe("submit");
    }
  });

  test("an escape refused after the same state is reached reports stuck, once", () => {
    const steps = drive({move: "placeDiplomacy"}, {move: "endDiplomacy"}, 6);
    expect(steps[3].action).toBe("escape");
    expect(steps[4].action).toBe("stuck");
    if (steps[4].action === "stuck") expect(steps[4].reason).toMatch(/refused/i);
    expect(steps[5].failure.stuck).toBe(true);
  });

  test("an escape that is the same move as the refused one reports stuck instead", () => {
    const step = botSubmissionStep({move: "pass"}, "s1", {key: "pass|[]", state: "s1", count: 2, escaped: false, stuck: false}, {move: "pass"});
    expect(step).toMatchObject({action: "stuck", move: "pass"});
  });

  test("no legal exit at all reports stuck rather than a phantom escape", () => {
    const step = botSubmissionStep({move: "gwPass"}, "s1", {key: "gwPass|[]", state: "s1", count: 2, escaped: false, stuck: false}, null);
    expect(step).toMatchObject({action: "stuck", move: "gwPass"});
  });

  test("a fresh state key clears the stuck verdict", () => {
    const stuck: BotFailure = {key: "placeDiplomacy|[]", state: "s1", count: 4, escaped: true, stuck: true};
    const step = botSubmissionStep({move: "placeDiplomacy"}, "s2", stuck, {move: "endDiplomacy"});
    expect(step).toMatchObject({action: "submit", failure: {state: "s2", stuck: false, count: 0}});
  });
});

describe("driver labels", () => {
  test("a player id maps to its seat, and anything else to none", () => {
    expect(powerForPlayer("0")).toBe(POWERS[0]);
    expect(powerForPlayer(String(POWERS.length - 1))).toBe(POWERS[POWERS.length - 1]);
    expect(powerForPlayer(null)).toBeNull();
    expect(powerForPlayer("99")).toBeNull();
  });

  test("every phase the engine can be in names a legal escape", () => {
    // The driver has no phase→move table any more: the only source is
    // `botEscapeMoveFor`, so this asserts the engine's table covers every phase.
    const G = fresh();
    for (const phase of ["action", "wartime", "prep", "diplomacy", "end", "gwPlanning", "gwManeuver", "gwWinter"]) {
      const state = {...G, phase, pending: null} as ImperialElegyState;
      if (phase === "wartime") {
        state.war = createWarState(state, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
        state.war.status = "maneuver";
        state.war.budgets.GE = 2;
        state.activePower = "GE";
      }
      const escape = botEscapeMoveFor(state, "GE");
      expect(escape).not.toBeNull();
      expect(typeof escape?.move).toBe("string");
    }
  });

  test("an optional decision's escape takes its own exit, not the first stale option", () => {
    // A German Confederation candidate absorbed by unification is still listed;
    // the escape must pick the always-legal decline instead of the dead option.
    const G = fresh();
    G.phase = "wartime";
    G.pending = {
      id: "p1", power: "GE", kind: "germanConfederation",
      options: [{id: "bavaria"}, {id: "decline"}],
    } as never;
    expect(botEscapeMoveFor(G, "GE")).toEqual({move: "resolvePending", args: ["decline"]});
  });
});

/* ----------------------- moves the engine accepts ------------------------- */

describe("the bot's answer names a real move", () => {
  test("every phase's answer resolves to one of the game's move functions", () => {
    const G = fresh();
    const moves = ImperialElegyGameDef.moves as Record<string, unknown>;
    const phases: ImperialElegyState["phase"][] = ["prep", "diplomacy", "action", "wartime", "end", "gwPlanning", "gwWinter"];
    for (const phase of phases) {
      const state = {...G, phase} as ImperialElegyState;
      state.activePower = "GE" as Power;
      for (const power of POWERS) {
        const move = botResponseFor(state, ctx(), power).move;
        // A name the board's `moves` record does not carry can never be
        // dispatched — the silent no-op that froze a solo turn. Sensitive moves
        // are wrapped as `{move, redact}`.
        const entry = moves[move] as unknown;
        const fn = typeof entry === "function" ? entry : (entry as {move?: unknown} | null)?.move;
        expect(typeof fn).toBe("function");
      }
    }
  });
});
