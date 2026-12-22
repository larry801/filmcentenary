/**
 * The printed Alliance Track as data.
 *
 * Five boxes west to east, a unified Italy's own chit, and the Great War's rosters
 * once the outbreak resolves the track (25.1). The overlay and every future host
 * read this one answer, so the group rules are pinned here, not in the markup.
 */
import {Ctx} from "boardgame.io";
import {setupImperialElegy} from "../engine/setup";
import type {GreatWarState, ImperialElegyState} from "../types";
import {allianceTrackGroups, allianceTrackModel} from "./allianceTrack";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const freshGame = (): ImperialElegyState => setupImperialElegy(testCtx);

const greatWarState = (): GreatWarState => ({
  active: true,
  turn: 2,
  order: ["GE", "UK", "FR", "AU", "RU", "OT"],
  belligerents: ["GE", "FR"],
  neutrals: ["OT"],
  te: ["GE"],
  ta: ["FR"],
  usIn: false,
  italyIn: false,
  usStability: 0,
  usManpower: 0,
  usBudget: 0,
  italyStability: 0,
  italyManpower: 0,
  italyBudget: 0,
  trenches: {},
  lastColonialWar: {africa: "te", asia: "ta"},
  victor: null,
  outbreakDone: true,
  nationalWillDone: false,
  bonusImpulses: [],
  combatCardsInFront: [],
});

test("every living power lands in the box its chit is printed on", () => {
  const G = freshGame();
  const groups = allianceTrackGroups(G);
  expect(groups.map((group) => group.box)).toEqual(["taCommitted", "taAligned", "neutral", "teAligned", "teCommitted"]);
  const byBox = Object.fromEntries(groups.map((group) => [group.box, group.powers]));
  expect(byBox.neutral).toHaveLength(6);
  expect(byBox.taCommitted).toEqual([]);
});

test("an eliminated seat keeps no chit", () => {
  const G = freshGame();
  G.powers.FR.eliminated = true;
  const neutral = allianceTrackGroups(G).find((group) => group.box === "neutral")!;
  expect(neutral.powers).not.toContain("FR");
  expect(neutral.powers).toHaveLength(5);
});

test("a unified Italy prints its own chit with its own MPIT column", () => {
  const G = freshGame();
  G.persistent.italyUnified = true;
  G.italyMpit = {te: 1, ta: 2, neutral: 3};
  const model = allianceTrackModel(G);
  expect(model.italy).not.toBeNull();
  expect(model.italy!.box).toBe("neutral");
  expect(model.italy!.mpit).toEqual({te: 1, ta: 2, neutral: 3});
});

test("the Great War resolves the track into rosters", () => {
  const G = freshGame();
  G.gw = greatWarState();
  const model = allianceTrackModel(G);
  expect(model.greatWar).toBe(true);
  expect(model.groups).toEqual([]);
  expect(model.rosters!.te).toEqual(G.gw.te);
  expect(model.rosters!.ta).toEqual(G.gw.ta);
  expect(model.rosters!.neutrals).toEqual(G.gw.neutrals);
});
