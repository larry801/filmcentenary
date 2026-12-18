import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "../engine/setup";
import {rankedGoalStanding, scoreGoals} from "../engine/victory";
import {GOALS_BY_ID} from "../constant/goals";
import {Power} from "../types";
import {goalProgressDetail, goalProgressLabel} from "./goalProgress";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const fresh = () => setupImperialElegy(testCtx);

const setStability = (G: ReturnType<typeof fresh>, values: Record<Power, number>): void => {
  for (const [power, stability] of Object.entries(values) as [Power, number][]) {
    G.powers[power].stability = stability;
  }
};

test("a ranked Goal reports the live metric, shared place and VP it would pay", () => {
  const G = fresh();
  setStability(G, {GE: 5, UK: 5, FR: 4, AU: 3, RU: 2, OT: 1});
  const goal = GOALS_BY_ID["NG-04"];
  expect(rankedGoalStanding(G, "GE", goal)).toEqual({metric: 5, place: 1, vp: 3, tied: true});

  // The comparison line names every other seat so the reader can verify the place.
  expect(goalProgressDetail(G, "GE", "NG-04", "zh_CN"))
    .toBe("当前 5 · 并列第 1 名（现得 3 VP）——其他玩家：英国 5 · 法国 4 · 奥匈 3 · 俄国 2 · 奥斯曼 1");
  expect(goalProgressDetail(G, "GE", "NG-04", "en"))
    .toBe("current 5 · tied place 1 (3 VP now) — others: Britain 5 · France 4 · Austria 3 · Russia 2 · Ottomans 1");
  expect(goalProgressLabel(G, "GE", "NG-04", "zh_CN"))
    .toBe("稳定：当前 5 · 并列第 1 名（现得 3 VP）——其他玩家：英国 5 · 法国 4 · 奥匈 3 · 俄国 2 · 奥斯曼 1");

  // The hint and final scoring use the same arithmetic, including the tie.
  G.powers.GE.goals = ["NG-04"];
  expect(scoreGoals(G).GE[0]).toMatchObject({goal: "NG-04", vp: 3, metric: 5, rank: 1, note: "tied"});
});

test("the comparison line sorts the other seats high to low and keeps ties in seat order", () => {
  const G = fresh();
  setStability(G, {GE: 1, UK: 4, FR: 4, AU: 2, RU: 2, OT: 0});
  expect(goalProgressDetail(G, "GE", "NG-04", "zh_CN"))
    .toBe("当前 1 · 第 5 名（现得 0 VP）——其他玩家：英国 4 · 法国 4 · 奥匈 2 · 俄国 2 · 奥斯曼 0");
});

test("a clear second place now shows 2 VP and no tie marker", () => {
  const G = fresh();
  setStability(G, {GE: 5, UK: 6, FR: 4, AU: 3, RU: 2, OT: 1});
  expect(rankedGoalStanding(G, "GE", GOALS_BY_ID["NG-04"])).toEqual({metric: 5, place: 2, vp: 2, tied: false});
  expect(goalProgressDetail(G, "GE", "NG-04", "en"))
    .toBe("current 5 · place 2 (2 VP now) — others: Britain 6 · France 4 · Austria 3 · Russia 2 · Ottomans 1");
  expect(goalProgressDetail(G, "GE", "NG-04", "zh_CN"))
    .toBe("当前 5 · 第 2 名（现得 2 VP）——其他玩家：英国 6 · 法国 4 · 奥匈 3 · 俄国 2 · 奥斯曼 1");
});

test("achievement Goals report met/unmet, and unknown ids print nothing", () => {
  const G = fresh();
  expect(goalProgressDetail(G, "GE", "NG-05", "zh_CN")).toBe("尚未达成");
  expect(goalProgressDetail(G, "OT", "NG-48", "en")).toBe("not met yet");
  G.powers.OT.industry = 4;
  expect(goalProgressDetail(G, "OT", "NG-48", "en")).toBe("met (+3 VP)");
  expect(goalProgressLabel(G, "OT", "NG-48", "zh_CN")).toBe("欧洲化：已达成（+3 VP）");
  expect(goalProgressDetail(G, "GE", "NG-999", "en")).toBe("");
  expect(goalProgressLabel(G, "GE", "NG-999", "zh_CN")).toBe("");
});

test("Peace in Our Time prints no hint at all, since the GW has simply not started", () => {
  const G = fresh();
  for (const id of ["NG-06", "NG-14", "NG-22", "NG-32", "NG-39", "NG-47"]) {
    expect(goalProgressDetail(G, "GE", id, "zh_CN")).toBe("");
    expect(goalProgressDetail(G, "GE", id, "en")).toBe("");
    expect(goalProgressLabel(G, "GE", id, "zh_CN")).toBe("");
  }
});
