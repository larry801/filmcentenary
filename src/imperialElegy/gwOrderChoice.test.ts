/**
 * 25.7: each alliance secretly sets its GW turn order; GE's alliance always goes
 * first (GE need not take the first impulse). `chooseGwOrder` takes one permutation
 * per alliance in GW turn 0 planning; a silent alliance rolls its order off (25.7).
 */
import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {ImperialElegyState, Power, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar} from "./engine/greatWar";
import {startGwManeuver} from "./engine/greatWarFlow";
import {chooseGwOrder} from "./moves";

const ctxFor = (power: Power): Ctx => ({
  playerID: String(POWERS.indexOf(power)),
  random: {Die: () => 3, Shuffle: (items: unknown[]) => items},
  events: {setActivePlayers: jest.fn(), setPhase: jest.fn(), endGame: jest.fn()},
  turn: 1,
}) as unknown as Ctx;

const outbreak = (
  ta: Power[] = ["GE", "AU", "RU"],
  te: Power[] = ["FR", "UK"],
): ImperialElegyState => {
  const G = setupImperialElegy(ctxFor("GE"));
  for (const power of POWERS) {
    G.powers[power].alliance = ta.includes(power) ? "taCommitted" : te.includes(power) ? "teCommitted" : "neutral";
  }
  outbreakGreatWar(G, ctxFor("GE"), "GE", "25.7 regression");
  return G;
};

const quietManeuverStart = (G: ImperialElegyState): void => {
  // Remove map upkeep decisions so the maneuver-step assertions are isolated.
  G.units = {};
  for (const space of Object.values(G.spaces)) space.units = [];
  for (const power of POWERS) {
    G.powers[power].gwBudget = 5;
    G.powers[power].gwCard = null;
    G.powers[power].flags.passedGw = false;
  }
};

describe("25.7 the alliance sets its Great War impulse order", () => {
  test("the default is GE's alliance first in seat order with the 25.7.1 bonus fill", () => {
    const G = outbreak();
    expect(G.phase).toBe("gwPlanning");
    expect(G.gw!.order).toEqual(["GE", "UK", "AU", "FR", "RU", "bonus"]);
    expect(G.gw!.bonusImpulseSide).toBe("te");
    // GE's alliance leads, but nothing forces GE to take the first impulse.
    expect(G.gw!.orderChoice).toEqual({te: null, ta: null});
    // No alliance submitted, so 25.7's die roll decides: this ctx rolls a constant 3,
    // which keeps the seat order, and the roll is stored as the alliance's order.
    quietManeuverStart(G);
    expect(startGwManeuver(G, ctxFor("GE")).ok).toBe(true);
    // 4.3 seat order is GE, UK, FR, AU, RU, OT, so the constant roll keeps UK before FR.
    expect(G.gw!.orderChoice).toEqual({te: ["UK", "FR"], ta: ["GE", "AU", "RU"]});
    expect(G.gw!.order).toEqual(["GE", "UK", "AU", "FR", "RU", "bonus"]);
    for (const side of ["te", "ta"] as const) {
      expect(G.log.some((entry) => entry.key === "gwOrderChosen" && entry.args?.side === side && entry.args?.rolled === true)).toBe(true);
    }
  });

  test("one alliance may choose any member first while the other keeps seat order", () => {
    const G = outbreak();
    expect(chooseGwOrder(G, ctxFor("AU"), "ta", ["AU", "GE", "RU"])).toBeUndefined();
    expect(G.gw!.order).toEqual(["GE", "UK", "AU", "FR", "RU", "bonus"]);
    expect(G.gw!.orderChoice).toEqual({te: null, ta: ["AU", "GE", "RU"]});

    quietManeuverStart(G);
    expect(startGwManeuver(G, ctxFor("AU")).ok).toBe(true);
    expect(G.gw!.order).toEqual(["AU", "UK", "GE", "FR", "RU", "bonus"]);
    expect(G.phase).toBe("gwManeuver");
    expect(G.activePower).toBe("AU");
  });

  test("both alliances choose; GE's alliance still goes first and GE need not be first", () => {
    const G = outbreak();
    expect(chooseGwOrder(G, ctxFor("AU"), "ta", ["RU", "AU", "GE"])).toBeUndefined();
    expect(chooseGwOrder(G, ctxFor("UK"), "te", ["UK", "FR"])).toBeUndefined();
    expect(G.gw!.order).toEqual(["GE", "UK", "AU", "FR", "RU", "bonus"]);
    expect(G.gw!.orderChoice).toEqual({te: ["UK", "FR"], ta: ["RU", "AU", "GE"]});
    quietManeuverStart(G);
    expect(startGwManeuver(G, ctxFor("RU")).ok).toBe(true);
    expect(G.gw!.order).toEqual(["RU", "UK", "AU", "FR", "GE", "bonus"]);
    expect(G.gw!.order[0]).toBe("RU");
    expect(G.gw!.order.indexOf("GE")).toBeGreaterThan(0);
  });

  test("only a member of the alliance may submit, only once, and only a permutation", () => {
    const G = outbreak();
    // OT is neutral: not a member of either alliance.
    expect(chooseGwOrder(G, ctxFor("OT"), "ta", ["GE", "AU", "RU"])).toBe(INVALID_MOVE);
    // Not a permutation of the alliance's members.
    expect(chooseGwOrder(G, ctxFor("GE"), "ta", ["GE", "AU"])).toBe(INVALID_MOVE);
    expect(chooseGwOrder(G, ctxFor("GE"), "ta", ["GE", "AU", "FR"])).toBe(INVALID_MOVE);
    expect(chooseGwOrder(G, ctxFor("GE"), "ta", ["AU", "AU", "RU"])).toBe(INVALID_MOVE);
    // A valid submission lands once.
    expect(chooseGwOrder(G, ctxFor("GE"), "ta", ["AU", "GE", "RU"])).toBeUndefined();
    expect(chooseGwOrder(G, ctxFor("RU"), "ta", ["GE", "RU", "AU"])).toBe(INVALID_MOVE);
    expect(chooseGwOrder(G, ctxFor("FR"), "te", ["FR", "UK"])).toBeUndefined();
    expect(chooseGwOrder(G, ctxFor("UK"), "te", ["FR", "UK"])).toBe(INVALID_MOVE);
    G.phase = "gwManeuver";
    expect(chooseGwOrder(G, ctxFor("FR"), "te", ["UK", "FR"])).toBe(INVALID_MOVE);
  });
});
