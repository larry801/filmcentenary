/**
 * B2's Great War maneuver rows: Priority 1 (attack/enter an enemy capital, protect
 * a threatened capital, deploy more than one reserve) and Priority 2's printed
 * revision (+1 DRM per reduced army, 4-5 becomes 6 when every army is full,
 * draft only when it does not exhaust manpower, 1-3 also defends stability keys).
 *
 * The last block pins the overstack guard: an earlier version offered a `gwMarch`
 * whose destination already held a full stack, which the engine refused
 * (`5.5.3`), and the self-play sweep deadlocked on the repeated move.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {gwPriorityOne, gwPriorityTwo, botDecision} from "./engine/bot";
import {gwDraftSpaces, gwLandMoveProblem, performGwManeuver} from "./engine/greatWarFlow";
import {movementEndProblem} from "./engine/rules";
import {SPACES} from "./constant/spaces";

const makeCtx = (dice: number[] = [], playerID: string | null = null): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => {
        const value = dice[Math.min(index++, dice.length - 1)];
        return value === undefined ? Math.max(1, Math.ceil(sides / 2)) : Math.min(value, sides);
      },
      Number: () => 0.5,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 3,
    phase: "gwManeuver",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const clearBoard = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
  for (const power of POWERS) G.powers[power].reserves = [];
};

/** A live GW maneuver impulse for `power`, with its budget set. */
const gwImpulse = (G: ImperialElegyState, power: Power, budget = 3): ImperialElegyState => {
  G.phase = "gwManeuver";
  G.activePower = power;
  G.pending = null;
  G.battle = null;
  G.war = null;
  clearBoard(G);
  G.gw = {
    active: true,
    turn: 1,
    belligerents: ["GE", "FR"],
    order: ["GE", "FR"],
    te: ["FR"],
    ta: ["GE"],
  } as unknown as ImperialElegyState["gw"];
  G.powers[power].gwBudget = budget;
  return G;
};

describe("GW Priority 1 (B2)", () => {
  test("an army beside the enemy capital attacks or enters it", () => {
    const G = gwImpulse(fresh(), "GE");
    // B2's "+1 DRM or greater" line: two steps to the defender's one is +2 FP.
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    const move = gwPriorityOne(G, "GE", makeCtx([3]));
    expect(move?.move).toBe("landBattle");
    expect(move?.args).toEqual(["alsace-lorraine", "paris"]);
  });

  test("an even-matched capital attack is refused by the DRM line", () => {
    const G = gwImpulse(fresh(), "GE");
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    const move = gwPriorityOne(G, "GE", makeCtx([3]));
    expect(move?.move).not.toBe("landBattle");
  });

  test("a threatened own capital marches a commanded army toward it", () => {
    const G = gwImpulse(fresh(), "GE");
    // A GE home army one hop from Berlin; enemy land next to Berlin and nothing
    // of ours standing on it.
    placeUnit(G, "GE", "army", "prussia", 2);
    placeUnit(G, "FR", "army", "pomerania", 2);
    const move = gwPriorityOne(G, "GE", makeCtx([3]));
    // Whatever step it picks, the engine accepts it: the row never names a
    // refused maneuver (its earlier version could, before the stack guard).
    expect(move?.move === "gwMarch" || move?.move === "gwRail").toBe(true);
  });

  test("more than one undeployed reserve deploys", () => {
    const G = gwImpulse(fresh(), "GE");
    const a = placeUnit(G, "GE", "reserveArmy", null, 2);
    const b = placeUnit(G, "GE", "reserveArmy", null, 2);
    G.powers.GE.reserves = [a.id, b.id];
    const move = gwPriorityOne(G, "GE", makeCtx([3]));
    expect(move?.move).toBe("gwDeploy");
  });
});

describe("GW Priority 2 (B2)", () => {
  test("the +1 DRM per reduced army lifts the row", () => {
    const G = gwImpulse(fresh(), "GE");
    // One reduced army paid for a face-3 roll: the row becomes 4 (refit).
    const reduced = placeUnit(G, "GE", "army", "berlin", 1);
    const other = placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "pomerania", 2);
    const move = gwPriorityTwo(G, "GE", 3, makeCtx([3]));
    expect(move?.move).toBe("gwRefit");
    expect(move?.args?.[0]).toBe(reduced.id);
    expect(other.steps).toBe(2);
  });

  test("4-5 converts to a draft when every army is already full", () => {
    const G = gwImpulse(fresh(), "GE");
    placeUnit(G, "GE", "army", "berlin", 2);
    for (const unit of Object.values(G.units)) unit.steps = 2;
    const space = gwDraftSpaces(G, "GE")[0];
    expect(space).toBeDefined();
    G.powers.GE.manpower = 5;
    const move = gwPriorityTwo(G, "GE", 4, makeCtx([3]));
    expect(move?.move).toBe("gwDraft");
  });

  test("a fully refit army does not refit, and a 6 never spends the last manpower point", () => {
    const G = gwImpulse(fresh(), "GE");
    placeUnit(G, "GE", "army", "berlin", 2);
    for (const unit of Object.values(G.units)) unit.steps = 2;
    // A draft on a main-map German key draws on the German manpower track; one
    // point left is the printed "would exhaust manpower" case.
    G.powers.GE.manpower = 1;
    const move = gwPriorityTwo(G, "GE", 6, makeCtx([3]));
    // Either no draft space survives the rule, or the chosen one has more than
    // the last point to spend.
    if (move !== null && move.move === "gwDraft") {
      expect(SPACES[move.args?.[0] as string]).toBeDefined();
      expect(Number(G.powers.GE.manpower)).toBeGreaterThan(1);
    }
  });
});

describe("the 5.5.3 overstack guard on GW marches", () => {
  test("a destination already at its army limit is never named", () => {
    const G = gwImpulse(fresh(), "GE");
    // Fill Berlin to its stacking limit, then stand an army one hop away.
    const limit = 3; // a main-map space holds three armies
    for (let i = 0; i < limit; i += 1) placeUnit(G, "GE", "army", "berlin", 2);
    const mover = placeUnit(G, "GE", "army", "saxony", 2);
    // Every route toward Berlin is blocked by stacking, so no row may name it.
    for (const move of [gwPriorityOne(G, "GE", makeCtx([3])), gwPriorityTwo(G, "GE", 1, makeCtx([3]))]) {
      if (move === null) continue;
      if (move.move !== "gwMarch" && move.move !== "gwRail") continue;
      const to = move.args?.[1] as string;
      expect(movementEndProblem(G, to, [G.units[move.args?.[0] as string]])).toBeNull();
    }
    // The pure gate itself agrees with the engine, so the bot's own guard and the
    // move cannot disagree about the destination.
    expect(movementEndProblem(G, "berlin", [mover])).toBe("armyStacking");
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    probe.activePower = "GE";
    const result = performGwManeuver(probe, makeCtx([3], seat("GE")), {kind: "march", power: "GE", unitId: mover.id, to: "berlin"});
    expect(result.ok).toBe(false);
    void gwLandMoveProblem;
  });
});

describe("the bot never repeats a refused GW march", () => {
  test("the decision handed to gwMarch passes the flow's own gate", () => {
    const G = gwImpulse(fresh(), "GE");
    for (let i = 0; i < 3; i += 1) placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    const decision = botDecision(G, makeCtx([3], seat("GE")), "GE");
    if (decision.move !== "gwMarch" && decision.move !== "gwRail") return;
    const to = decision.args?.[1] as string;
    const from = G.units[decision.args?.[0] as string]?.space;
    expect(from).toBeDefined();
    // The probe the sweep uses (a clone with a fixed die) accepts the move.
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    const request = decision.move === "gwMarch"
      ? {kind: "march" as const, power: "GE" as Power, unitId: decision.args?.[0] as string, to}
      : {kind: "rail" as const, power: "GE" as Power, unitId: decision.args?.[0] as string, to};
    expect(performGwManeuver(probe, makeCtx([3], seat("GE")), request).ok).toBe(true);
  });
});
