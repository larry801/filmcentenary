import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar} from "./engine/greatWar";
import {redactForView} from "./engine/privacy";
import {finishGame, scoreBreakdowns, scoreGame, stabilityVp} from "./engine/victory";
import {GOALS_BY_ID} from "./constant/goals";
import {ImperialElegyState} from "./types";

const ctx: any = {
  playerID: "0",
  random: {Die: () => 3},
  events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
};

const fresh = (): ImperialElegyState => setupImperialElegy(ctx);

test("the breakdown names each score source and matches scoreGame", () => {
  const G = fresh();
  G.powers.GE.vp = 4;
  G.powers.GE.goals = ["NG-01"];
  G.powers.FR.goals = ["NG-22"];
  // The metric is geographic (round-5 audit): GE's 9 transferred European keys put it first on 14.
  for (const space of ["istanbul", "serbia", "bulgaria", "macedonia", "bosnia-herzegovina", "romania", "greece", "belgium", "netherlands"] as const) {
    G.spaces[space].control = "GE";
  }

  const breakdown = scoreBreakdowns(G);
  const {scores, details} = scoreGame(G);
  for (const power of Object.keys(scores) as (keyof typeof scores)[]) {
    expect(breakdown[power].total).toBe(scores[power]);
    expect(breakdown[power].goals).toEqual(details[power]);
  }
  expect(breakdown.GE.bankedVp).toBe(4);
  expect(breakdown.GE.goals).toEqual([expect.objectContaining({goal: "NG-01", vp: 3})]);
  expect(breakdown.FR.goals).toEqual([expect.objectContaining({goal: "NG-22", vp: GOALS_BY_ID["NG-22"].vp})]);
  expect(breakdown.GE.stabilityVp).toBe(stabilityVp(G, "GE"));
});

test("the Great War outbreak banks named goals and the Second Rome VP", () => {
  const G = fresh();
  // 25.5 tops every player up to 3 NGs at the outbreak; empty decks keep one banked line.
  for (const power of Object.keys(G.powers) as (keyof typeof G.powers)[]) {
    G.powers[power].goals = [];
    G.powers[power].goalDeck = [];
  }
  G.powers.GE.goals = ["NG-01"];
  G.spaces.istanbul.control = "RU";

  outbreakGreatWar(G, ctx, "GE", "score-breakdown-test");

  expect(G.powers.GE.goals).toEqual([]);
  expect(G.powers.GE.outbreakGoalScores).toEqual([{goal: "NG-01", vp: expect.any(Number)}]);
  expect(G.powers.RU.outbreakSecondRomeVp).toBe(2);
  expect(G.result).toBeNull();

  finishGame(G, "test");
  expect(G.result?.breakdown?.GE).toMatchObject({
    bankedGoals: [{goal: "NG-01", vp: expect.any(Number)}],
  });
  expect(G.result?.breakdown?.RU).toMatchObject({bankedSecondRomeVp: 2, secondRomeVp: 2});
});

test("25.5 snapshots the stability modifier so later stability changes do not rewrite it", () => {
  const G = fresh();
  for (const power of Object.keys(G.powers) as (keyof typeof G.powers)[]) {
    G.powers[power].goals = [];
    G.powers[power].goalDeck = [];
  }
  G.powers.GE.goals = ["NG-01"];
  G.powers.GE.stability = 3; // 0 VP stability
  outbreakGreatWar(G, ctx, "GE", "stability-snapshot-test");
  expect(G.powers.GE.outbreakStabilityVp).toBe(0);
  const before = scoreGame(G).scores.GE;

  G.powers.GE.stability = 1; // live stability would now be -1 VP
  expect(stabilityVp(G, "GE")).toBe(-1);
  const breakdown = scoreBreakdowns(G);
  expect(breakdown.GE.stabilityVp).toBe(0);
  expect(breakdown.GE.total).toBe(scoreGame(G).scores.GE);
  expect(scoreGame(G).scores.GE).toBe(before);

  finishGame(G, "test");
  expect(G.result?.breakdown?.GE?.stabilityVp).toBe(0);
});

test("the final breakdown is public even though goals stay hidden during play", () => {
  const G = fresh();
  G.powers.FR.goals = ["NG-22"];
  finishGame(G, "test");

  const opponent = redactForView(G, "0"); // seat 0 is GE, so FR is private
  expect(opponent.powers.FR.goals).toEqual([]);
  expect(opponent.result?.breakdown?.FR?.goals).toEqual([
    expect.objectContaining({goal: "NG-22"}),
  ]);
  expect(opponent.result?.breakdown?.FR?.total).toBe(G.result?.breakdown?.FR?.total);
});

test("stabilityVp clamps an off-track stability value to the printed track", () => {
  // 7.1: the track ends at box 6; an out-of-range legacy value must not read past the table.
  const G = fresh();
  G.powers.GE.stability = 6;
  const six = stabilityVp(G, "GE");
  G.powers.GE.stability = 7;
  expect(stabilityVp(G, "GE")).toBe(six);
  G.powers.GE.stability = 9;
  expect(stabilityVp(G, "GE")).toBe(six);
});
