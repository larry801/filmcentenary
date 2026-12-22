/**
 * Rule 34's wartime naval row (B2's "Attack*" with ships) and the derivation on
 * 19.1 interception.
 *
 * Before this row the wartime bot only deployed, marched and passed: no bot move
 * could ever name `navalBattle`, `navalMove`, `navalTransport` or
 * `amphibiousAssault`, so `tools/ie-sim` had to fake a naval policy of its own.  These
 * tests ask the bot for the row and then hand its answer to the real move, so a
 * regression shows up as a refused move rather than only as a different shape.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {createWarState} from "./engine/limitedWar";
import {botDecision, botPendingMove, wartimeNavalOrders} from "./engine/bot";
import {decision, openDecision, option} from "./engine/pending";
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

/** A UK-vs-FR limited war in maneuver with the UK holding the impulse. */
const navalWar = (G: ImperialElegyState, budgets = 3): ImperialElegyState => {
  G.phase = "wartime";
  G.activePower = "UK";
  G.pending = null;
  G.battle = null;
  clearBoard(G);
  const war = createWarState(G, "UK", "FR", "conquest", ["brittany"], 2);
  war.status = "maneuver";
  war.defenderSetupDone = true;
  war.initiative = ["UK", "FR"];
  war.budgets.UK = budgets;
  war.budgets.FR = budgets;
  G.war = war;
  return G;
};

describe("wartimeNavalOrders: 19.0 contact battles", () => {
  test("a fleet facing an enemy fleet in the next box attacks it", () => {
    const G = navalWar(fresh());
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    placeUnit(G, "FR", "squadron", "brittany", 2);

    const move = wartimeNavalOrders(G, "UK", makeCtx());
    expect(move).toEqual({move: "navalBattle", args: ["north-atlantic", "brittany"]});
    // The engine accepts the row's answer (19.2 avoidance is the defender's window).
    expect(M.navalBattle(G, makeCtx([], seat("UK")), "north-atlantic", "brittany")).toBeUndefined();
    expect(G.pending?.kind).toBe("navalAvoid");
  });

  test("an outmatched fleet declines the decisive battle", () => {
    const G = navalWar(fresh());
    placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    // A single reduced squadron is 1 FP; two dreadnoughts and a full squadron are 8,
    // which crosses the 4-FP margin the guard reads.
    placeUnit(G, "FR", "dreadnought", "brittany", 2);
    placeUnit(G, "FR", "dreadnought", "brittany", 1);
    placeUnit(G, "FR", "squadron", "brittany", 2);

    expect(wartimeNavalOrders(G, "UK", makeCtx())?.move).not.toBe("navalBattle");
  });

  test("the row does not fire outside the impulse holder's turn", () => {
    const G = navalWar(fresh());
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    placeUnit(G, "FR", "squadron", "brittany", 2);
    expect(wartimeNavalOrders(G, "FR", makeCtx())).toBeNull();
    G.powers.UK.flags.warCpSpentThisImpulse = true;
    expect(wartimeNavalOrders(G, "UK", makeCtx())).toBeNull();
    expect(wartimeNavalOrders(navalWar(fresh(), 0), "UK", makeCtx())).toBeNull();
  });

  test("botDecision reaches the naval row through the wartime dispatch", () => {
    const G = navalWar(fresh());
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    placeUnit(G, "FR", "squadron", "brittany", 2);
    // Clear the war aims so the land rows have nothing to say; the fleet is all that is left.
    G.war!.objectives = [];
    const decision = botDecision(G, makeCtx([], seat("UK")), "UK");
    expect(decision.move).toBe("navalBattle");
  });
});

describe("wartimeNavalOrders: 19.10 amphibious assaults", () => {
  test("two armies and an escort in a box land on an undefended enemy port", () => {
    const G = navalWar(fresh());
    const armyA = placeUnit(G, "UK", "army", "north-atlantic", 2);
    const armyB = placeUnit(G, "UK", "army", "north-atlantic", 2);
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    const move = wartimeNavalOrders(G, "UK", makeCtx());
    expect(move).toEqual({move: "amphibiousAssault", args: ["north-atlantic", "brittany", [armyA.id, armyB.id]]});
    expect(M.amphibiousAssault(G, makeCtx([], seat("UK")), "north-atlantic", "brittany", [armyA.id, armyB.id]))
      .toBeUndefined();
    expect(G.units[armyA.id].space).toBe("brittany");
    expect(G.spaces.brittany.occupiedBy).toBe("UK");
  });

  test("an enemy fleet in the port needs the printed 2:1 escort first", () => {
    const G = navalWar(fresh());
    placeUnit(G, "FR", "squadron", "brittany", 2);
    const army = placeUnit(G, "UK", "army", "north-atlantic", 2);
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    // One UK ship against one French ship is not the printed 2:1.  Another enemy
    // port in the same box is still fair game, so the assertion is about the port.
    expect((wartimeNavalOrders(G, "UK", makeCtx())?.args ?? [])[1]).not.toBe("brittany");
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    expect(wartimeNavalOrders(G, "UK", makeCtx()))
      .toEqual({move: "amphibiousAssault", args: ["north-atlantic", "brittany", [army.id]]});
  });
});

describe("wartimeNavalOrders: assault staging (12.3 into a box)", () => {
  test("an army in a friendly port sails into the adjacent box next to an enemy port", () => {
    const G = navalWar(fresh());
    const army = placeUnit(G, "UK", "army", "london", 2);
    const fleet = placeUnit(G, "UK", "squadron", "london", 2);
    const move = wartimeNavalOrders(G, "UK", makeCtx());
    expect(move?.move).toBe("navalTransport");
    expect((move?.args ?? [])[2]).toBe("north-atlantic");
    expect(M.navalTransport(G, makeCtx([], seat("UK")), army.id, [fleet.id], "north-atlantic")).toBeUndefined();
    expect(G.units[army.id].space).toBe("north-atlantic");
    expect(G.units[fleet.id].space).toBe("north-atlantic");
  });

  test("peacetime still refuses a box destination (errata 12.3)", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.cpRemaining = 4;
    G.pending = null;
    G.battle = null;
    G.war = null;
    const army = placeUnit(G, "UK", "army", "london", 2);
    const fleet = placeUnit(G, "UK", "squadron", "london", 2);
    expect(M.navalTransport(G, makeCtx([], seat("UK")), army.id, [fleet.id], "north-atlantic")).toBe(INVALID_MOVE);
    expect(G.units[army.id].space).toBe("london");
    expect(M.navalTransport(G, makeCtx([], seat("UK")), army.id, [fleet.id], "wales")).toBeUndefined();
    expect(G.units[army.id].space).toBe("wales");
  });
});

describe("19.1 interception is a rule, not a roll", () => {
  const interceptionWindow = (
    G: ImperialElegyState,
    power: Power,
    attacker: Power,
    box: string,
    port: string,
  ): void => {
    if (!G.powers[power]) return;
    openDecision(G, makeCtx(), decision(
      "navalInterception",
      power,
      "Naval interception",
      [
        option(`intercept:${port}`, "Intercept", {port}),
        option("skip", "Do not intercept"),
      ],
      {attacker, from: box, to: box, attackerUnits: []},
    ));
  };

  test("declines when the printed DRMs leave the roll below 5", () => {
    const G = fresh();
    G.pending = null;
    // FR intercepting in the Baltic has no printed +1 there, so the roll stays a straight 5+.
    interceptionWindow(G, "FR", "RU", "baltic-sea", "pomerania");
    expect(botPendingMove(G, "FR", makeCtx())).toEqual({move: "resolvePending", args: ["skip"]});
  });

  test("intercepts when the UK's North Atlantic +1 makes the roll even", () => {
    const G = fresh();
    G.pending = null;
    interceptionWindow(G, "UK", "FR", "north-atlantic", "london");
    expect(botPendingMove(G, "UK", makeCtx())).toEqual({move: "resolvePending", args: ["intercept:london"]});
  });
});
