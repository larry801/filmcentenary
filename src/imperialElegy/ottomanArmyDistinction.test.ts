/**
 * 33.6 — the Turkish and Arab standing armies are separate counters.
 *
 * The engine already carried `flags.arab` and separate Turkish/Arab manpower;
 * these tests pin the parts that used to collapse them into one "OT army": the
 * refit target, the printed 4 / 2 standing counter pool, and the board labels.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {canRecruitIn, ottomanArmyTypeFor} from "./engine/characteristics";
import {
  hasOttomanArmyCounterFor,
  ottomanArmyCounterLimit,
  ottomanArmyCounterRemaining,
} from "./engine/counters";
import {
  type OttomanArmyFlavor,
  ottomanArmyVariantOf,
} from "./engine/ottomanArmy";
import {militarismOptions} from "./engine/endPhase";
import {applyMilitarismChoice, gwDraft, recruit} from "./moves";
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

const startAction = (G: ImperialElegyState, cp = 8): void => {
  G.phase = "action";
  G.activePower = "OT";
  G.cpRemaining = cp;
  G.pending = null;
};

const gwState = (): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["OT"],
  belligerents: ["OT"],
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

const startGw = (G: ImperialElegyState, budget = 12): void => {
  G.phase = "gwManeuver";
  G.activePower = "OT";
  G.pending = null;
  G.powers.OT.gwBudget = budget;
  G.gw = gwState();
};

const armies = (G: ImperialElegyState, flavor: OttomanArmyFlavor) =>
  Object.values(G.units).filter(
    (unit) => unit.kind === "army" && ottomanArmyVariantOf(unit) === flavor,
  );

const lastLog = (G: ImperialElegyState, key: string) =>
  [...G.log].reverse().find((entry) => entry.key === key);

const makeArmy = (
  G: ImperialElegyState,
  space: string,
  flavor: OttomanArmyFlavor,
  steps: 1 | 2 = 2,
) => placeUnit(G, "OT", "army", space as SpaceId, steps, {
  flags: flavor === "arab" ? {arab: true} : undefined,
});

describe("Ottoman army families and build locations", () => {
  test("the printed standing counter mix is 4 Turkish / 2 Arab", () => {
    const G = fresh();
    expect(ottomanArmyCounterLimit("turkish")).toBe(4);
    expect(ottomanArmyCounterLimit("arab")).toBe(2);
    // The campaign starts with three Turkish armies and one Arab army.
    expect(ottomanArmyCounterRemaining(G, "turkish")).toBe(1);
    expect(ottomanArmyCounterRemaining(G, "arab")).toBe(1);
    expect(armies(G, "turkish")).toHaveLength(3);
    expect(armies(G, "arab")).toHaveLength(1);
  });

  test("the space decides the family, and the two rules stay opposite", () => {
    const G = fresh();
    startAction(G);
    G.powers.OT.manpower = 10;
    G.powers.OT.secondaryManpower = 10;
    expect(ottomanArmyTypeFor("istanbul")).toBe("turkish");
    expect(ottomanArmyTypeFor("syria")).toBe("arab");
    expect(canRecruitIn(G, "OT", "istanbul", "army", {ottoman: "arab"}).allowed).toBe(false);
    expect(canRecruitIn(G, "OT", "syria", "army", {ottoman: "turkish"}).allowed).toBe(false);
    expect(canRecruitIn(G, "OT", "istanbul", "army").allowed).toBe(true);
    expect(canRecruitIn(G, "OT", "syria", "army").allowed).toBe(true);
  });
});

describe("Ottoman standing counter pools", () => {
  test("a fifth Turkish army is refused even when manpower would allow it", () => {
    const G = fresh();
    startAction(G);
    G.powers.OT.manpower = 20;
    while (ottomanArmyCounterRemaining(G, "turkish") > 0) makeArmy(G, "istanbul", "turkish");
    expect(hasOttomanArmyCounterFor(G, "turkish")).toBe(false);
    expect(recruit(G, makeCtx([], seat("OT")), "istanbul", "army")).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No Turkish army counter/);
  });

  test("a third Arab army is refused while Turkish counters remain", () => {
    const G = fresh();
    startAction(G);
    G.powers.OT.secondaryManpower = 10;
    while (ottomanArmyCounterRemaining(G, "arab") > 0) makeArmy(G, "baghdad", "arab");
    expect(hasOttomanArmyCounterFor(G, "turkish")).toBe(true);
    expect(hasOttomanArmyCounterFor(G, "arab")).toBe(false);
    expect(recruit(G, makeCtx([], seat("OT")), "baghdad", "army")).toBe(INVALID_MOVE);
    expect(lastLog(G, "recruitRejected")?.args?.reasons).toMatch(/No Arab army counter/);
  });
});

describe("Ottoman Great War drafts keep the space's family", () => {
  test("a draft in an Arab key places an Arab army", () => {
    const G = fresh();
    startGw(G);
    G.powers.OT.manpower = 4;
    G.powers.OT.secondaryManpower = 1;
    expect(gwDraft(G, makeCtx([], seat("OT")), "serbia")).toBe(INVALID_MOVE);
    expect(gwDraft(G, makeCtx([], seat("OT")), "baghdad")).toBeUndefined();
    expect(G.powers.OT.manpower).toBe(4);
    expect(G.powers.OT.secondaryManpower).toBe(0);
    expect(G.pending?.options.map((o) => o.id)).not.toContain("istanbul");
    const drafted = Object.values(G.units).find(
      (unit) => unit.owner === "OT" && unit.kind === "army" && unit.space === "baghdad" && unit.steps === 1,
    );
    expect(drafted?.flags?.arab).toBe(true);
  });
});

describe("Ottoman refits stay in their own family", () => {
  test("an Arab step flips the reduced Arab army, not the Turkish one", () => {
    const G = fresh();
    startAction(G);
    G.powers.OT.secondaryManpower = 4;
    const turkish = makeArmy(G, "baghdad", "turkish", 1);
    const arab = makeArmy(G, "baghdad", "arab", 1);
    expect(canRecruitIn(G, "OT", "baghdad", "army").allowed).toBe(true);
    expect(recruit(G, makeCtx([], seat("OT")), "baghdad", "army")).toBeUndefined();
    expect(G.units[arab.id].steps).toBe(2);
    expect(G.units[turkish.id].steps).toBe(1);
  });

  test("a Turkish step flips the reduced Turkish army, not the Arab one", () => {
    const G = fresh();
    startAction(G);
    G.powers.OT.manpower = 4;
    const turkish = makeArmy(G, "ankara", "turkish", 1);
    const arab = makeArmy(G, "ankara", "arab", 1);
    expect(canRecruitIn(G, "OT", "ankara", "army").allowed).toBe(true);
    expect(recruit(G, makeCtx([], seat("OT")), "ankara", "army")).toBeUndefined();
    expect(G.units[turkish.id].steps).toBe(2);
    expect(G.units[arab.id].steps).toBe(1);
  });

  test("20.1 Militarism uses the same family at both ends", () => {
    const G = fresh();
    const turkish = makeArmy(G, "baghdad", "turkish", 1);
    const arab = makeArmy(G, "baghdad", "arab", 1);
    const options = militarismOptions(G, "OT");
    expect(options.some((option) => option.id === "army:baghdad")).toBe(true);
    applyMilitarismChoice(G, "OT", {benefit: "army", space: "baghdad"});
    expect(G.units[arab.id].steps).toBe(2);
    expect(G.units[turkish.id].steps).toBe(1);
  });
});

describe("Ottoman army labels and stack groups", () => {
  test("chips and map groups name Turkish and Arab armies", () => {
    const G = fresh();
    startAction(G);
    const turkish = makeArmy(G, "baghdad", "turkish");
    const arab = makeArmy(G, "baghdad", "arab");
    const zh = ieStringsFor("zh_CN");
    expect(unitLabel(turkish, zh, "zh_CN")).toContain("土耳其军团");
    expect(unitLabel(arab, zh, "zh_CN")).toContain("阿拉伯军团");
    G.spaces.baghdad.units = [turkish.id, arab.id];
    const groups = stackSummary(Object.values(G.units), "baghdad");
    expect(groups.map((group) => group.ottoman)).toEqual(["turkish", "arab"]);
    expect(spaceUnitGroups(G, "baghdad").map((group) => group.ottoman)).toEqual(["turkish", "arab"]);
  });
});
