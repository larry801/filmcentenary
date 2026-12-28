/**
 * 33.2.1 UK manpower and armies — the CW (Commonwealth) army.
 *
 * "The CW army can only be built during the GW, and it must be built in
 * Australia/New Zealand or Canada", drawing on colonial manpower (shared with the
 * Indian Army) instead of British manpower.
 *
 * The build is `moves.recruit` with the typed `{cw: true}` option: a UK army
 * flagged `cw`.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn, recomputeTracks} from "./engine/rules";
import {
  CW_ARMY_SPACES,
  canRecruitIn,
  isCwArmySpace,
  recruitmentLimits,
} from "./engine/characteristics";
import {declinePending, recruit} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const gwState = (): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["UK"],
  belligerents: ["UK"],
  neutrals: [],
  te: ["UK"],
  ta: [],
  usIn: false,
  italyIn: false,
  usStability: 3,
  usManpower: 3,
  usBudget: 4,
  italyStability: 3,
  italyManpower: 3,
  italyBudget: 2,
  trenches: {},
  lastColonialWar: null,
  victor: null,
  outbreakDone: true,
  nationalWillDone: true,
  bonusImpulses: [],
});

/** A clean UK Great War impulse (builds are paid from the GW budget). */
const startGwBuild = (G: ImperialElegyState, budget = 6): void => {
  G.phase = "gwManeuver";
  G.activePower = "UK";
  G.pending = null;
  G.powers.UK.gwBudget = budget;
  G.gw = gwState();
};

const startAction = (G: ImperialElegyState, cp = 6): void => {
  G.phase = "action";
  G.activePower = "UK";
  G.cpRemaining = cp;
  G.pending = null;
};

const lastLog = (G: ImperialElegyState, key: string) =>
  [...G.log].reverse().find((entry) => entry.key === key);

const cwArmies = (G: ImperialElegyState) =>
  Object.values(G.units).filter((unit) => unit.owner === "UK" && unit.flags?.cw === true);

const colonialCount = (G: ImperialElegyState): number =>
  Object.values(G.units).filter(
    (unit) => unit.owner === "UK" && (unit.flags?.cw === true || unit.flags?.indian === true),
  ).length;

/**
 * The colonial-manpower track is derived from colonial keys (`recomputeTracks`
 * runs after every build).  Two extra keys move it from the printed 1 to 2 — the
 * smallest pool holding a setup Indian army plus a CW army.
 */
const openColonialTrack = (G: ImperialElegyState): void => {
  G.spaces["the-south"].control = "UK";
  G.spaces.mexico.control = "UK";
  // 27.5.2: during the GW the manpower tracks are finite and are not rebuilt
  // from key control; the colonial pool must have been set at the outbreak.
  const gw = G.gw;
  G.gw = null;
  recomputeTracks(G);
  G.gw = gw;
  expect(G.powers.UK.secondaryManpower).toBe(2);
};

/**
 * Pin the colonial track right before one build, where the test needs a pool
 * larger than the printed track can reach (the stacking guard).
 */
const simulateColonialManpower = (G: ImperialElegyState, value: number): void => {
  G.powers.UK.secondaryManpower = value;
};

test("the printed CW build spaces are Australia/New Zealand and Canada", () => {
  expect([...CW_ARMY_SPACES].sort()).toEqual(["australia-new-zealand", "canada"]);
  expect(isCwArmySpace("canada")).toBe(true);
  expect(isCwArmySpace("australia-new-zealand")).toBe(true);
  expect(isCwArmySpace("scotland")).toBe(false);
  expect(isCwArmySpace(null)).toBe(false);
});

describe("the CW army is unavailable before the Great War", () => {
  test("a pre-GW build is refused with the printed reason and spends no CP", () => {
    const G = fresh();
    startAction(G);
    expect(recruit(G, makeCtx([], seat("UK")), "canada", "army", 1, {cw: true})).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(6);
    expect(cwArmies(G)).toHaveLength(0);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/only be built during the GW/);
  });

  test("canRecruitIn reports the GW-only rule", () => {
    const G = fresh();
    startAction(G);
    const decision = canRecruitIn(G, "UK", "canada", "army", {cw: true});
    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("The CW army can only be built during the GW");
    expect(recruitmentLimits(G, "UK").british?.cwArmyAvailable).toBe(false);
  });
});

describe("during the Great War", () => {
  test("a build outside Australia/New Zealand or Canada is refused", () => {
    const G = fresh();
    startGwBuild(G);
    expect(recruit(G, makeCtx([], seat("UK")), "scotland", "army", 1, {cw: true})).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/Australia\/New Zealand or Canada/);
    expect(cwArmies(G)).toHaveLength(0);
  });

  test("Canada and Australia/New Zealand both accept the one printed CW counter", () => {
    const G = fresh();
    startGwBuild(G, 12);
    openColonialTrack(G);
    const ctx = makeCtx([], seat("UK"));

    // 27.5.2: the draft gains reduced armies — 1 CP per step.
    expect(recruit(G, ctx, "canada", "army", 1, {cw: true})).toBeUndefined();
    const canada = landUnitsIn(G, "canada").find((unit) => unit.owner === "UK" && unit.kind === "army")!;
    expect(canada.flags?.cw).toBe(true);
    expect(canada.flags?.indian).toBeUndefined();
    expect(canada.steps).toBe(1);
    expect(G.powers.UK.gwBudget).toBe(11);
    expect(G.powers.UK.secondaryManpower).toBe(1);
    expect(G.pending?.kind).toBe("gwDraft");
    expect(declinePending(G, ctx)).toBeUndefined();
    expect(recruitmentLimits(G, "UK").british).toMatchObject({currentCwArmies: 1, cwArmyLimit: 1});

    // The chart prints one CW counter; the other printed space is refused by the mix.
    const indian = Object.values(G.units).find((unit) => unit.owner === "UK" && unit.flags?.indian === true)!;
    removeUnit(G, indian.id);
    expect(recruit(G, ctx, "australia-new-zealand", "army", 1, {cw: true})).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No Commonwealth army counter/);

    removeUnit(G, canada.id);
    expect(recruit(G, ctx, "australia-new-zealand", "army", 1, {cw: true})).toBeUndefined();
    expect(cwArmies(G)).toHaveLength(1);
    expect(G.powers.UK.gwBudget).toBe(10);
  });

  test("British and colonial manpower are separate: a British build ignores the colonial pool", () => {
    const G = fresh();
    startGwBuild(G);
    G.powers.UK.secondaryManpower = 0;
    const ctx = makeCtx([], seat("UK"));
    expect(recruit(G, ctx, "canada", "army", 1, {cw: true})).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/colonial manpower/i);

    // 27.5.2 makes the draft the build action; Canada is a colonial home key (12.2).
    const britishBuild = canRecruitIn(G, "UK", "scotland", "army");
    expect(britishBuild.allowed).toBe(true);
    expect(canRecruitIn(G, "UK", "canada", "army").allowed).toBe(false);
    expect(colonialCount(G)).toBe(1);
    expect(G.powers.UK.gwBudget).toBe(6);
  });

  test("during the GW colonial manpower is the draft budget, not a standing-army ceiling", () => {
    const G = fresh();
    startGwBuild(G, 12);
    openColonialTrack(G);
    const ctx = makeCtx([], seat("UK"));
    const indian = Object.values(G.units).find((unit) => unit.owner === "UK" && unit.flags?.indian === true)!;
    removeUnit(G, indian.id);
    expect(recruit(G, ctx, "canada", "army", 1, {cw: true})).toBeUndefined();
    expect(colonialCount(G)).toBe(1);
    expect(recruitmentLimits(G, "UK").british).toMatchObject({currentCwArmies: 1, currentIndianArmies: 0});

    // 27.6 / 33.2.1: during the GW new Indian/CW armies draw on the draft budget;
    // the colonial-manpower count is a peacetime ceiling only.
    G.powers.UK.secondaryManpower = 1;
    expect(canRecruitIn(G, "UK", "bengal", "army", {indian: true}).allowed).toBe(true);
    G.gw = null;
    G.phase = "action";
    const peacetime = canRecruitIn(G, "UK", "bengal", "army", {indian: true});
    expect(peacetime.allowed).toBe(false);
    expect(peacetime.reasons.join(" ")).toMatch(/Colonial manpower limit 1/);
  });

  test("the normal stacking rule still caps a CW build in one space", () => {
    const G = fresh();
    startGwBuild(G, 12);
    const ctx = makeCtx([], seat("UK"));
    placeUnit(G, "UK", "army", "canada", 2);
    placeUnit(G, "UK", "army", "canada", 2);
    simulateColonialManpower(G, 6);
    expect(recruit(G, ctx, "canada", "army", 2, {cw: true})).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/Stacking limit reached/);
    expect(cwArmies(G)).toHaveLength(0);
  });

  test("a CW build does not relabel or upgrade an existing British army", () => {
    const G = fresh();
    startGwBuild(G, 12);
    openColonialTrack(G);
    const ctx = makeCtx([], seat("UK"));
    const british = placeUnit(G, "UK", "army", "canada", 1);
    british.steps = 1;

    // The CW build is a distinct counter: no relabel, colonial track pays (27.5.2).
    expect(recruit(G, ctx, "canada", "army", 1, {cw: true})).toBeUndefined();
    expect(british.steps).toBe(1);
    expect(british.flags?.cw).toBeUndefined();
    const cw = cwArmies(G);
    expect(cw).toHaveLength(1);
    expect(cw[0].steps).toBe(1);
    expect(colonialCount(G)).toBe(2);
  });

  test("the CW flag is recorded in the typed unit state and in the recruitment limits", () => {
    const G = fresh();
    startGwBuild(G);
    openColonialTrack(G);
    expect(recruit(G, makeCtx([], seat("UK")), "australia-new-zealand", "army", 1, {cw: true})).toBeUndefined();
    const built = cwArmies(G);
    expect(built).toHaveLength(1);
    expect(built[0].kind).toBe("army");
    expect(built[0].steps).toBe(1);
    expect(built[0].space).toBe("australia-new-zealand");
    const limits = recruitmentLimits(G, "UK");
    expect(limits.british).toMatchObject({cwArmyAvailable: true, currentCwArmies: 1, cwArmyLimit: 1});
    expect(limits.british?.currentBritishArmies).toBe(1);
  });
});
