/**
 * B2's "*Bot attacks — Bots will only attack with a +1 DRM or greater".
 *
 * The guard reads the attacker's pre-support BDRM straight from the engine's own
 * battle seeding (`combat.ts#landAttackDrm`), so these tests pin both the printed
 * number (force-point edge, terrain, characteristics) and the 27.1/15.0 escape:
 * a bot that cannot pass still attacks, because the printed rules would otherwise
 * leave it with no legal move.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {createWarState} from "./engine/limitedWar";
import {attackMeetsDrm, botAttackAllowed, botDecision, wartimePriorityTwo, wartimePriorityOne} from "./engine/bot";
import {landAttackDrm} from "./engine/combat";
import * as M from "./moves";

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
    phase: "wartime",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const clearBoard = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
  for (const power of POWERS) G.powers[power].reserves = [];
};

/** A GE-vs-FR conquest, in maneuver, GE holding the impulse at `budget`. */
const maneuver = (G: ImperialElegyState, budget = 2): ImperialElegyState => {
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  clearBoard(G);
  const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
  war.status = "maneuver";
  war.defenderSetupDone = true;
  war.initiative = ["GE", "FR"];
  war.budgets.GE = budget;
  war.budgets.FR = 6;
  G.war = war;
  return G;
};

describe("landAttackDrm reads the printed battle modifiers", () => {
  test("an illegal battle has no DRM", () => {
    const G = fresh();
    maneuver(G);
    expect(landAttackDrm(G, "GE", "champagne", "alsace-lorraine")).toBeNull();
  });

  test("the force-point edge is the attacker's DRM, net of an out-of-supply force", () => {
    const G = fresh();
    maneuver(G);
    // 18.2.1 / 5.6.2: a force whose armies have a broken LoC takes -1.  A GE army
    // raiding into France is out of supply (no GE home key reaches France), which
    // is exactly the printed figure the bot should read.
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    // Equal firepower (2 FP each) and the supply penalty: -1.
    expect(landAttackDrm(G, "GE", "alsace-lorraine", "paris")).toBe(-1);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    // Two full armies (4 FP) against one (2 FP) is +2, still -1 for supply.
    expect(landAttackDrm(G, "GE", "alsace-lorraine", "paris")).toBe(1);
  });

  test("a defending fort's FP moves the same number", () => {
    const G = fresh();
    maneuver(G);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    G.spaces.paris.fort = {power: "FR", level: 1};
    // Attack 4 FP against 2 FP + the fort's 1 FP: a +1 edge, cancelled by the -1
    // supply penalty.
    expect(landAttackDrm(G, "GE", "alsace-lorraine", "paris")).toBe(0);
  });

  test("the preview does not start the battle or touch the state", () => {
    const G = fresh();
    maneuver(G);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    const before = JSON.stringify(G);
    landAttackDrm(G, "GE", "alsace-lorraine", "paris");
    expect(G.battle).toBeNull();
    expect(JSON.stringify(G)).toBe(before);
  });
});

describe("the profile gate", () => {
  test("Victoria has no +1 DRM line, so it keeps attacking on the army-step bar alone", () => {
    const G = fresh();
    maneuver(G);
    G.botProfile = "victoria";
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    expect(attackMeetsDrm(G, "GE", "champagne", "alsace-lorraine")).toBe(true);
    expect(botAttackAllowed(G, "GE", "champagne", "alsace-lorraine")).toBe(true);
    G.botProfile = "rule34";
    expect(attackMeetsDrm(G, "GE", "champagne", "alsace-lorraine")).toBe(false);
    expect(botAttackAllowed(G, "GE", "champagne", "alsace-lorraine")).toBe(false);
  });
});

describe("wartime rows obey the guard and the must-act escape", () => {
  test("an even-matched war-goal battle is refused and the bot marches", () => {
    const G = fresh();
    maneuver(G, 2);
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    expect(wartimePriorityTwo(G, "GE")?.move).not.toBe("landBattle");
    expect(botDecision(G, makeCtx([], seat("GE")), "GE").move).not.toBe("landBattle");
  });

  test("a budget over 2 forbids the pass, so the refused battle is fought anyway", () => {
    const G = fresh();
    maneuver(G, 3);
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    const decision = wartimePriorityTwo(G, "GE");
    expect(decision).toEqual({move: "landBattle", args: ["champagne", "alsace-lorraine"]});
    expect(M.landBattle(G, makeCtx([], seat("GE")), "champagne", "alsace-lorraine")).toBeUndefined();
  });

  test("an even-matched capital attack waits for the must-act escape", () => {
    const G = fresh();
    maneuver(G, 2);
    clearBoard(G);
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    // Budget 2 may pass: no +1 DRM, so no capital attack (the pass is P1's own answer).
    const moveAtTwo = wartimePriorityOne(G, "GE");
    expect(moveAtTwo?.move === "landBattle").toBe(false);
    // Budget 3 cannot pass: the same attack is the only legal action left.
    G.war!.budgets.GE = 3;
    expect(wartimePriorityOne(G, "GE")).toEqual({move: "landBattle", args: ["alsace-lorraine", "paris"]});
  });
});
