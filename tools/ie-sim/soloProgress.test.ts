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
 * own view — without the six-client `Local()` transport (covered end to end below).
 * Fixed seeds, no wall-clock waiting.
 *
 * They live under `tools/` because a single campaign seed plays thousands of moves
 * through the real reducer (Immer drafts and freezes the whole state per move), so
 * the file takes minutes; `yarn test` excludes `tools/`, and CI runs it as its own
 * job. Two test-side savings keep it from paying more than the engine does:
 *
 *  - `botOwedNow` reads only the phase, the active seat, `G.bots` and the seat's
 *    own flags/decisions — all present in that seat's own view — so the master
 *    state answers "who owes" exactly as six redacted views would, and only the
 *    acting seat is redacted (as `tools/ie-sim/harness.ts` already does).
 *  - The bot never renders, so it uses `redactForViewUnstabilized`: the per-seat
 *    reference-stabilization pass exists for React memoization and costs a deep
 *    comparison of the whole log-bearing state on every call.
 */
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {CreateGameReducer, InitializeGame, ProcessGameConfig} from "boardgame.io/internal";
import {ImperialElegyGameDef} from "../../src/imperialElegy/game";
import {redactForViewUnstabilized} from "../../src/imperialElegy/engine/privacy";
import {ensureStateDefaults} from "../../src/imperialElegy/engine/migrations";
import {botEscapeMoveFor, botOwedNow, botResponseFor} from "../../src/imperialElegy/engine/botSeat";
import {POWERS, type ImperialElegyState} from "../../src/imperialElegy/types";
import type {ScenarioId} from "../../src/imperialElegy/constant/scenarios";

jest.setTimeout(900000);

/** The reducer-driven match: one authoritative state, one cached acting-seat view. */
const playSolo = (seed: string, scenario: ScenarioId, maxSteps = 6000) => {
  const game = ProcessGameConfig({
    ...ImperialElegyGameDef,
    seed,
    setup: (ctx: Parameters<typeof ImperialElegyGameDef.setup>[0]) =>
      ImperialElegyGameDef.setup(ctx, {scenario, bots: [...POWERS]}),
  } as never);
  const reducer = CreateGameReducer({game, isClient: false});
  let state: any = InitializeGame({game, numPlayers: POWERS.length});
  // Rebuilt per state change: the closure flags a seat asks about are private, so it
  // reads its own view. Only the seat that may act is redacted (see the file header).
  let cached: {seat: number; G: ImperialElegyState} | null = null;
  const viewFor = (seat: number): ImperialElegyState => {
    if (cached !== null && cached.seat === seat) return cached.G;
    const view = redactForViewUnstabilized(
      state.G as ImperialElegyState,
      String(seat),
      state.ctx,
    ) as ImperialElegyState;
    ensureStateDefaults(view);
    cached = {seat, G: view};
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
        .map((power, index) => ({power, index, ...botOwedNow(G, power)}))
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
    cached = null;
    steps += 1;
  }

  const fin = state.G as ImperialElegyState;
  return {steps, stuckIn, G: fin, gameover: state.ctx.gameover};
};

/**
 * The seeds, and the selector the CI matrix deals them out with. Each job sets
 * `IE_SOLO_CASE` to one entry: the seeds differ by an order of magnitude in
 * moves played (measured: s1880 ~165 s, campaign ~131 s, gwTutorial ~93 s,
 * s1870 ~33 s, tutorial ~13 s, plus the `Local()` case ~37 s), so running the
 * whole file in one job took ~8 min while the matrix's longest job is under 3.
 * An unknown value throws instead of silently skipping every case.
 */
const SCENARIOS: Array<[string, ScenarioId]> = [
  ["solo-campaign-1", "campaign"],
  ["solo-tut-1", "tutorial1850"],
  ["solo-s1870-1", "s1870"],
  ["solo-1880-1", "s1880"],
  ["solo-gw-1", "gwTutorial"],
];
const LOCAL_CASE = "local-clients";
const only = process.env.IE_SOLO_CASE?.trim() || null;
if (only !== null && only !== LOCAL_CASE && !SCENARIOS.some(([seed]) => seed === only)) {
  throw new Error(
    `IE_SOLO_CASE=${only} matches no solo-progress case (` +
    `${[...SCENARIOS.map(([seed]) => seed), LOCAL_CASE].join(", ")})`,
  );
}
const selected = only === null ? SCENARIOS : SCENARIOS.filter(([seed]) => seed === only);

if (selected.length > 0) {
  describe("solo progress", () => {
    test.each(selected)("%s advances on every step and reaches a result", (seed, scenario) => {
      const result = playSolo(seed, scenario);
      expect(result.stuckIn).toBeNull();
      expect(result.G.result).not.toBeNull();
    });
  });
}

/**
 * The same contract through the page's real transport: six `Client`s on one
 * `Local()` master, as `soloMatch.tsx` wires them. One scenario suffices, and
 * would catch a divergence between the reducer's server state and a seat's view.
 * This path keeps the game's own `playerView` (and its stabilization), because
 * that is what the page runs.
 */
describe("solo progress through Local() clients", () => {
  // `IE_SOLO_CASE` narrows a run to one case; the CI matrix gives this one its own job.
  const localTest = only === null || only === LOCAL_CASE ? test : test.skip;
  const stateIdOf = (c: {getState: () => any}) => Number(c.getState()?._stateID ?? -1);
  const settle = async (client: {getState: () => any}, before: number) => {
    for (let tick = 0; tick < 500; tick += 1) {
      if (stateIdOf(client) !== before) return;
      await new Promise((r) => setImmediate(r));
    }
  };

  localTest("solo-tut-1 reaches a result with all six seats on one master", async () => {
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
