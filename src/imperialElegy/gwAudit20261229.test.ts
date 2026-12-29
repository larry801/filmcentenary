/**
 * Rulebook audit of chapters 24–32 (2026-12-29): two defects the printed text
 * exposes.
 *
 * - 15.2.5/27.5: rail moves "armies equal to half their industry (round up)",
 *   but the Great War rail action carried an unlimited number of army counters
 *   (the wartime path already enforced the allowance, the GW path did not).
 * - 18.8: the decisive-battle bonus "can only happen once per impulse", but the
 *   GW impulse never cleared `decisiveBonusUsed` (only the action and wartime
 *   resets did), so a bonus won once stayed spent for the whole war.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {beginGwTurn, performGwManeuver} from "./engine/greatWarFlow";
import {beginGwImpulse} from "./engine/gwImpulse";
import {railAllowance} from "./engine/wartimeMovement";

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

const gwState = (): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["GE", "FR"],
  belligerents: ["GE", "FR"],
  neutrals: ["UK", "AU", "RU", "OT"],
  te: ["FR"],
  ta: ["GE"],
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
  combatCardsInFront: [],
} as GreatWarState);

/** A GW maneuver board for GE with an emptied map and Berlin/Saxony under GE. */
const maneuverFixture = (industry: number, budget = 9): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.gw = gwState();
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  G.powers.GE.gwBudget = budget;
  G.powers.GE.industry = industry;
  G.units = {};
  for (const space of Object.values(G.spaces)) {
    space.units = [];
    space.control = null;
    space.occupiedBy = null;
  }
  G.spaces.berlin.control = "GE";
  G.spaces.saxony.control = "GE";
  return G;
};

describe("15.2.5 the Great War rail army-count limit", () => {
  test("rail may carry no more army counters than half the industry (rounded up)", () => {
    const G = maneuverFixture(2); // allowance 1
    const first = placeUnit(G, "GE", "army", "berlin", 2);
    const second = placeUnit(G, "GE", "army", "berlin", 2);
    const res = performGwManeuver(G, makeCtx(), {kind: "rail", power: "GE", unitIds: [first.id, second.id], to: "saxony"});
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("rail");
    // The refused move spends nothing and moves no unit.
    expect(G.powers.GE.gwBudget).toBe(9);
    expect(G.units[first.id].space).toBe("berlin");
  });

  test("a single army within the allowance rails normally", () => {
    const G = maneuverFixture(2);
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const res = performGwManeuver(G, makeCtx(), {kind: "rail", power: "GE", unitId: army.id, to: "saxony"});
    expect(res.ok).toBe(true);
    expect(G.powers.GE.gwBudget).toBe(8);
    expect(G.units[army.id].space).toBe("saxony");
    expect(railAllowance(G, "GE")).toBe(1);
  });

  test("a higher industry allows that many army counters", () => {
    const G = maneuverFixture(4); // allowance 2
    const armies = [0, 1].map(() => placeUnit(G, "GE", "army", "berlin", 2));
    const res = performGwManeuver(G, makeCtx(), {kind: "rail", power: "GE", unitIds: armies.map((u) => u.id), to: "saxony"});
    expect(res.ok).toBe(true);
    for (const army of armies) expect(G.units[army.id].space).toBe("saxony");
    // Three counters in one action exceed the allowance of two (Saxony holds them).
    G.spaces.berlin.control = "GE";
    const trio = [0, 1, 2].map(() => placeUnit(G, "GE", "army", "berlin", 2));
    const over = performGwManeuver(G, makeCtx(), {kind: "rail", power: "GE", unitIds: trio.map((u) => u.id), to: "saxony"});
    expect(over.ok).toBe(false);
  });
});

describe("18.8 the decisive-battle bonus resets with each Great War impulse", () => {
  test("a used bonus is fresh again when the next impulse begins", () => {
    const G = maneuverFixture(7);
    G.flags.decisiveBonusUsed = true;
    beginGwImpulse(G, "GE");
    expect(G.flags.decisiveBonusUsed).toBeUndefined();
  });

  test("the bonus stays spent until the public impulse exit hands over", () => {
    const G = maneuverFixture(7);
    G.phase = "gwWinter";
    G.flags.decisiveBonusUsed = true;
    // `beginGwTurn` is the private planning reset; 18.8's "once per impulse" is
    // enforced where the impulse actually hands over, `performGwPass` calling
    // `activateImpulse` → `beginGwImpulse` (the next test).
    beginGwTurn(G, makeCtx([6, 3, 3, 3, 3]));
    expect(G.flags.decisiveBonusUsed).toBe(true);
  });
});
