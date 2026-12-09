/**
 * 12.2 / 33.2 — the British, Indian and Commonwealth armies are three
 * different counters with three different build rules.
 *
 * The engine already carried `flags.indian`, `flags.cw` and `flags.firstArmy`.
 * These tests pin the parts that used to collapse them into one "UK army":
 * the build location, the refit target, the printed 5 / 4 / 1 counter pool and
 * the board labels.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {canRecruitIn} from "./engine/characteristics";
import {
  hasUkArmyCounterFor,
  ukArmyCounterLimit,
  ukArmyCounterRemaining,
} from "./engine/counters";
import {
  type UkArmyFlavor,
  isCwArmySpace,
  isIndianArmySpace,
  ukArmyFlavorOf,
  ukArmyVariantOf,
} from "./engine/ukArmy";
import {militarismOptions} from "./engine/endPhase";
import {applyMilitarismChoice, recruit} from "./moves";
import {stackSummary} from "./components/stackSummary";
import {spaceUnitGroups} from "./components/spaceFacts";
import {unitLabel} from "./components/boardHelpers";
import {ieStringsFor} from "./components/i18n";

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
  order: [],
  belligerents: [],
  neutrals: [],
  te: [],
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

const startAction = (G: ImperialElegyState, cp = 8): void => {
  G.phase = "action";
  G.activePower = "UK";
  G.cpRemaining = cp;
  G.pending = null;
};

const activateGw = (G: ImperialElegyState): void => {
  G.gw = gwState();
};

const startGw = (G: ImperialElegyState, budget = 12): void => {
  G.phase = "gwManeuver";
  G.activePower = "UK";
  G.pending = null;
  G.powers.UK.gwBudget = budget;
  G.gw = gwState();
};

const armies = (G: ImperialElegyState, flavor: UkArmyFlavor) =>
  Object.values(G.units).filter((unit) => ukArmyFlavorOf(unit) === flavor);

const lastLog = (G: ImperialElegyState, key: string) =>
  [...G.log].reverse().find((entry) => entry.key === key);

const makeArmy = (
  G: ImperialElegyState,
  space: string,
  flavor: UkArmyFlavor,
  steps: 1 | 2 = 2,
) => placeUnit(G, "UK", "army", space as SpaceId, steps, {
  flags: flavor === "indian" ? {indian: true} : flavor === "cw" ? {cw: true} : undefined,
});

describe("UK army families and build locations", () => {
  test("the printed counter mix is 5 British / 4 Indian / 1 Commonwealth", () => {
    const G = fresh();
    expect(ukArmyCounterLimit("british")).toBe(5);
    expect(ukArmyCounterLimit("indian")).toBe(4);
    expect(ukArmyCounterLimit("cw")).toBe(1);
    // The campaign setup places the 1st British Army in London and one Indian
    // Army in India.
    expect(ukArmyCounterRemaining(G, "british")).toBe(4);
    expect(ukArmyCounterRemaining(G, "indian")).toBe(3);
    expect(ukArmyCounterRemaining(G, "cw")).toBe(1);
    expect(ukArmyFlavorOf(armies(G, "british")[0])).toBe("british");
    expect(ukArmyVariantOf(armies(G, "british")[0])).toBe("first");
  });

  test("a British army is only built in a home territorial key", () => {
    const G = fresh();
    startGw(G);
    removeUnit(G, armies(G, "british").find((unit) => unit.flags?.firstArmy === true)!.id);
    expect(canRecruitIn(G, "UK", "scotland", "army").allowed).toBe(true);
    const canada = canRecruitIn(G, "UK", "canada", "army");
    expect(canada.allowed).toBe(false);
    expect(canada.reasons.join(" ")).toMatch(/home territorial key/);
    // India/Bengal infer an Indian army; an explicit British request there is
    // refused by the same territorial rule.
    expect(canRecruitIn(G, "UK", "bengal", "army", {indian: false}).allowed).toBe(false);
  });

  test("Indian armies are only built in India or Bengal", () => {
    const G = fresh();
    startAction(G);
    G.powers.UK.secondaryManpower = 4;
    removeUnit(G, armies(G, "indian")[0].id);
    expect(isIndianArmySpace("bengal")).toBe(true);
    expect(canRecruitIn(G, "UK", "bengal", "army", {indian: true}).allowed).toBe(true);
    const scotland = canRecruitIn(G, "UK", "scotland", "army", {indian: true});
    expect(scotland.allowed).toBe(false);
    expect(scotland.reasons.join(" ")).toMatch(/India or Bengal/);
  });

  test("the Commonwealth army is only built in its two spaces during the GW", () => {
    const G = fresh();
    expect(isCwArmySpace("canada")).toBe(true);
    expect(isCwArmySpace("india")).toBe(false);
    startAction(G);
    expect(canRecruitIn(G, "UK", "canada", "army", {cw: true}).allowed).toBe(false);
    startGw(G);
    G.powers.UK.secondaryManpower = 2;
    expect(canRecruitIn(G, "UK", "canada", "army", {cw: true}).allowed).toBe(true);
    expect(canRecruitIn(G, "UK", "scotland", "army", {cw: true}).allowed).toBe(false);
  });
});

describe("UK army counter pools", () => {
  test("a sixth British army is refused even when manpower would allow it", () => {
    const G = fresh();
    activateGw(G);
    startAction(G);
    G.powers.UK.manpower = 20;
    while (ukArmyCounterRemaining(G, "british") > 0) makeArmy(G, "scotland", "british");
    expect(hasUkArmyCounterFor(G, "british")).toBe(false);
    expect(recruit(G, makeCtx([], seat("UK")), "wales", "army")).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No British army counter/);
  });

  test("a fifth Indian army is refused even with colonial manpower", () => {
    const G = fresh();
    startAction(G);
    G.powers.UK.secondaryManpower = 8;
    while (ukArmyCounterRemaining(G, "indian") > 0) makeArmy(G, "india", "indian");
    expect(hasUkArmyCounterFor(G, "indian")).toBe(false);
    expect(recruit(G, makeCtx([], seat("UK")), "bengal", "army")).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No Indian army counter/);
  });

  test("a second Commonwealth army is refused while British counters remain", () => {
    const G = fresh();
    startGw(G);
    G.powers.UK.secondaryManpower = 6;
    makeArmy(G, "canada", "cw");
    expect(hasUkArmyCounterFor(G, "british")).toBe(true);
    expect(hasUkArmyCounterFor(G, "cw")).toBe(false);
    expect(recruit(G, makeCtx([], seat("UK")), "canada", "army", 1, {cw: true})).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No Commonwealth army counter/);
  });
});

describe("UK army refits stay in their own family", () => {
  test("an Indian step flips the reduced Indian army, not the British one", () => {
    const G = fresh();
    startAction(G);
    const british = makeArmy(G, "india", "british", 1);
    const indian = makeArmy(G, "india", "indian", 1);
    expect(canRecruitIn(G, "UK", "india", "army").allowed).toBe(true);
    expect(recruit(G, makeCtx([], seat("UK")), "india", "army")).toBeUndefined();
    expect(G.units[indian.id].steps).toBe(2);
    expect(G.units[british.id].steps).toBe(1);
  });

  test("a British step flips the reduced British army, not the Indian one", () => {
    const G = fresh();
    activateGw(G);
    startAction(G);
    const british = makeArmy(G, "scotland", "british", 1);
    const indian = makeArmy(G, "scotland", "indian", 1);
    expect(canRecruitIn(G, "UK", "scotland", "army").allowed).toBe(true);
    expect(recruit(G, makeCtx([], seat("UK")), "scotland", "army")).toBeUndefined();
    expect(G.units[british.id].steps).toBe(2);
    expect(G.units[indian.id].steps).toBe(1);
  });

  test("20.1 Militarism uses the same family at both ends", () => {
    const G = fresh();
    const british = makeArmy(G, "india", "british", 1);
    const indian = makeArmy(G, "india", "indian", 1);
    const options = militarismOptions(G, "UK");
    expect(options.some((option) => option.id === "army:india")).toBe(true);
    applyMilitarismChoice(G, "UK", {benefit: "army", space: "india"});
    expect(G.units[indian.id].steps).toBe(2);
    expect(G.units[british.id].steps).toBe(1);
  });
});

describe("UK army labels and stack groups", () => {
  test("chips and map groups name the army family", () => {
    const G = fresh();
    startGw(G);
    const british = makeArmy(G, "scotland", "british");
    const first = armies(G, "british").find((unit) => unit.flags?.firstArmy === true)!;
    const indian = makeArmy(G, "scotland", "indian");
    const cw = makeArmy(G, "scotland", "cw");
    const zh = ieStringsFor("zh_CN");
    expect(unitLabel(british, zh, "zh_CN")).toBe("UK 英国本土军 · 满编");
    expect(unitLabel(first, zh, "zh_CN")).toContain("第一军团");
    expect(unitLabel(indian, zh, "zh_CN")).toContain("英印军");
    expect(unitLabel(cw, zh, "zh_CN")).toContain("自治领军");

    G.spaces.scotland.units = [british.id, indian.id, cw.id];
    const groups = stackSummary(Object.values(G.units), "scotland");
    expect(groups.map((group) => group.variant)).toEqual(["british", "indian", "cw"]);
    expect(spaceUnitGroups(G, "scotland").map((group) => group.variant)).toEqual(["british", "indian", "cw"]);
  });
});
