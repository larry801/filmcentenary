/**
 * Solo progress: every state the solo page can reach has an owner that moves.
 *
 * The reported bug was "帝国挽歌 solo 卡住" — the bot's turn stopped advancing.
 * Stalls fixed here: a skipped eliminated seat (still owning `G.activePower`,
 * wound down through `gwPass`, 30.0); `engine/bot.ts` mutating immer-frozen state
 * when choosing an influence target; the bot naming targets the move refused (an
 * influence-gated `placeDiplomacy`, an unbuildable elite corps), re-sent every
 * 500 ms; `end` treated as the active seat's turn, re-sending `endPhaseTurn`
 * forever; and the GW bonus impulse / Ottoman winter join leaving no order slot.
 *
 * These drive the real reducer as the solo page does — one seat at a time from its
 * own `redactForView` view — without the six-client `Local()` transport (covered
 * end to end below).  Fixed seeds, no wall-clock waiting.
 */
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {CreateGameReducer, InitializeGame, ProcessGameConfig} from "boardgame.io/internal";
import {ImperialElegyGameDef} from "./game";
import {redactForView} from "./engine/privacy";
import {ensureStateDefaults} from "./engine/migrations";
import {botEscapeMoveFor, botOwedNow, botResponseFor} from "./engine/botSeat";
import {POWERS, type ImperialElegyState, type Power} from "./types";
import type {ScenarioId} from "./constant/scenarios";

jest.setTimeout(600000);

/** The reducer-driven match: one authoritative state, a per-seat view cache. */
const playSolo = (seed: string, scenario: ScenarioId, maxSteps = 6000) => {
  const game = ProcessGameConfig({
    ...ImperialElegyGameDef,
    seed,
    setup: (ctx: Parameters<typeof ImperialElegyGameDef.setup>[0]) =>
      ImperialElegyGameDef.setup(ctx, {scenario, bots: [...POWERS]}),
  } as never);
  const reducer = CreateGameReducer({game, isClient: false});
  let state: any = InitializeGame({game, numPlayers: POWERS.length});
  // Each seat's view is rebuilt on state change; closure flags are private, so a seat asks from its own view.
  let views = new Map<string, ImperialElegyState>();
  const viewFor = (seat: number): ImperialElegyState => {
    const key = String(seat);
    const cached = views.get(key);
    if (cached !== undefined) return cached;
    const view = redactForView(state.G as ImperialElegyState, key, state.ctx) as ImperialElegyState;
    ensureStateDefaults(view);
    views.set(key, view);
    return view;
  };

  let steps = 0;
  let stuckIn: string | null = null;
  while (steps < maxSteps) {
    const G = state.G as ImperialElegyState;
    if (G.result || state.ctx.gameover !== undefined) break;

    // A pending decision belongs to exactly one seat: answer it first with `botPendingMove`.
    let seat: number;
    let move: string;
    let args: unknown[];
    if (G.pending !== null) {
      seat = POWERS.indexOf(G.pending.power);
      const decision = botResponseFor(viewFor(seat), state.ctx, G.pending.power);
      move = decision.move;
      args = decision.args ?? [];
    } else {
      const owing = POWERS
        .map((power, index) => ({power, index, ...botOwedNow(viewFor(index), power)}))
        .filter((entry) => entry.owed);
      if (owing.length === 0) {
        stuckIn = `${G.turn}:${G.phase} active=${G.activePower} elim=${POWERS.filter((p) => G.powers[p]?.eliminated).join(",") || "-"}`;
        break;
      }
      seat = owing[0].index;
      const decision = botResponseFor(viewFor(seat), state.ctx, owing[0].power);
      move = decision.move;
      args = decision.args ?? [];
    }

    const before = state.G as ImperialElegyState;
    const next = reducer(state, {type: "MAKE_MOVE", payload: {type: move, args, playerID: String(seat)}} as never);
    if (next.transients?.error) {
      // A refusal is what the live driver re-sends, so take the same one-step escape and assert it lands.
      const escape = botEscapeMoveFor(viewFor(seat), POWERS[seat]);
      const escaped = escape === null
        ? null
        : reducer(state, {type: "MAKE_MOVE", payload: {type: escape.move, args: escape.args ?? [], playerID: String(seat)}} as never);
      if (escaped === null || escaped.transients?.error) {
        stuckIn = `${before.turn}:${before.phase} ${POWERS[seat]} refused ${move} and escape ${escape?.move ?? "-"}`;
        break;
      }
      state = escaped;
    } else {
      state = next;
    }
    views = new Map();
    steps += 1;
  }

  const fin = state.G as ImperialElegyState;
  return {steps, stuckIn, G: fin, gameover: state.ctx.gameover};
};

describe("solo progress", () => {
  test.each([
    ["solo-campaign-1", "campaign" as ScenarioId],
    ["solo-tut-1", "tutorial1850" as ScenarioId],
    ["solo-s1870-1", "s1870" as ScenarioId],
    ["solo-1880-1", "s1880" as ScenarioId],
    ["solo-gw-1", "gwTutorial" as ScenarioId],
  ])("%s advances on every step and reaches a result", (seed, scenario) => {
    const result = playSolo(seed, scenario);
    expect(result.stuckIn).toBeNull();
    expect(result.G.result).not.toBeNull();
  });
});

/**
 * The same contract through the page's real transport: six `Client`s on one
 * `Local()` master, as `soloMatch.tsx` wires them.  One scenario suffices, and
 * would catch a divergence between the reducer's server state and a seat's view.
 */
describe("solo progress through Local() clients", () => {
  const stateIdOf = (c: {getState: () => any}) => Number(c.getState()?._stateID ?? -1);
  const settle = async (client: {getState: () => any}, before: number) => {
    for (let tick = 0; tick < 500; tick += 1) {
      if (stateIdOf(client) !== before) return;
      await new Promise((r) => setImmediate(r));
    }
  };

  test("solo-tut-1 reaches a result with all six seats on one master", async () => {
    // The shortest full campaign, exercising per-view sync end to end without a ~5 min seed.
    const game = {
      ...ImperialElegyGameDef,
      seed: "solo-tut-1",
      setup: (ctx: Parameters<typeof ImperialElegyGameDef.setup>[0]) =>
        ImperialElegyGameDef.setup(ctx, {scenario: "tutorial1850" as ScenarioId, bots: [...POWERS]}),
    };
    const clients = POWERS.map((_, seat) =>
      Client({game, numPlayers: POWERS.length, multiplayer: Local(), playerID: String(seat), debug: false}));
    clients.forEach((c) => c.start());
    for (let tick = 0; tick < 500 && clients.some((c) => c.getState()?.G === undefined); tick += 1) {
      await new Promise((r) => setImmediate(r));
    }
    const viewOf = (seat: number) => clients[seat].getState()!;
    const act = async (seat: number, move: string, args: unknown[] = []) => {
      const before = stateIdOf(clients[seat]);
      const fn = (clients[seat].moves as unknown as Record<string, (...a: unknown[]) => void>)[move];
      expect(typeof fn).toBe("function");
      fn(...args);
      await settle(clients[seat], before);
      return stateIdOf(clients[seat]) !== before;
    };

    let stuckIn: string | null = null;
    for (let steps = 0; steps < 4000; steps += 1) {
      const state = viewOf(0);
      const G = state.G as ImperialElegyState;
      if (G.result || state.ctx.gameover !== undefined) break;
      if (G.pending !== null) {
        const seat = POWERS.indexOf(G.pending.power);
        const decision = botResponseFor(viewOf(seat).G as ImperialElegyState, viewOf(seat).ctx, G.pending.power);
        const landed = await act(seat, decision.move, decision.args ?? []);
        if (!landed) {
          const escape = botEscapeMoveFor(viewOf(seat).G as ImperialElegyState, G.pending.power);
          const escaped = escape === null ? false : await act(seat, escape.move, escape.args ?? []);
          if (!escaped) { stuckIn = `${G.turn}:${G.phase} pending(${G.pending.kind})`; break; }
        }
        continue;
      }
      const owing = POWERS
        .map((power, index) => ({power, index, ...botOwedNow(viewOf(index).G as ImperialElegyState, power)}))
        .filter((entry) => entry.owed);
      if (owing.length === 0) { stuckIn = `${G.turn}:${G.phase} no seat owed`; break; }
      const {power, index} = owing[0];
      const decision = botResponseFor(viewOf(index).G as ImperialElegyState, viewOf(index).ctx, power);
      const landed = await act(index, decision.move, decision.args ?? []);
      if (!landed) {
        const escape = botEscapeMoveFor(viewOf(index).G as ImperialElegyState, power);
        const escaped = escape === null ? false : await act(index, escape.move, escape.args ?? []);
        if (!escaped) { stuckIn = `${G.turn}:${G.phase} ${power} refused ${decision.move}`; break; }
      }
    }

    const final = viewOf(0);
    clients.forEach((c) => c.stop());
    expect(stuckIn).toBeNull();
    expect((final.G as ImperialElegyState).result).not.toBeNull();
  });
});

describe("a dead seat still winds up its own step", () => {
  /** The campaign fixture with one seat killed, for a focused unit check. */
  const deadFixture = (power: Power, phase: ImperialElegyState["phase"]): ImperialElegyState => {
    const G = ImperialElegyGameDef.setup(
      {random: {Die: () => 3, Number: () => 0.5, Shuffle: (a: unknown[]) => a.slice()}, events: undefined} as never,
      {scenario: "campaign"},
    ) as ImperialElegyState;
    G.phase = phase;
    G.activePower = power;
    G.powers[power].eliminated = true;
    return G;
  };

  test("the dead active seat owes its Great War pass", () => {
    const G = deadFixture("FR", "gwManeuver");
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "eliminated-wrapup"});
    expect(botResponseFor(G, {} as never, "FR").move).toBe("gwPass");
  });

  test("a dead seat in prep and end still writes its own closure flag", () => {
    const prep = deadFixture("FR", "prep");
    expect(botResponseFor(prep, {} as never, "FR").move).toBe("finishPrep");
    const end = deadFixture("FR", "end");
    expect(botResponseFor(end, {} as never, "FR").move).toBe("endPhaseTurn");
  });

  test("a dead seat parks in diplomacy until the living seats have finished negotiating", () => {
    const G = deadFixture("FR", "diplomacy");
    for (const power of POWERS) G.powers[power].flags.homeChosen = false;
    // `negotiationConcluded` ignores a dead seat: while the living seats talk, it has nothing to send.
    for (const power of POWERS) G.powers[power].flags.negotiationDone = power === "FR";
    expect(botOwedNow(G, "FR").owed).toBe(false);
    for (const power of POWERS) {
      if (power !== "FR") G.powers[power].flags.negotiationDone = true;
    }
    expect(botResponseFor(G, {} as never, "FR").move).toBe("pileHomeCard");
    G.powers.FR.flags.homeChosen = true;
    expect(botOwedNow(G, "FR").owed).toBe(false);
  });

  test("a living seat is never handed a dead seat's wrap-up", () => {
    const G = deadFixture("FR", "gwManeuver");
    G.activePower = "GE";
    expect(botOwedNow(G, "GE")).toEqual({owed: true, reason: "active"});
    expect(botOwedNow(G, "RU").owed).toBe(false);
  });
});
