/**
 * 15.6 / 30.1 displacement out of a departed power's territory: on an ally's (or
 * Italy's) knockout allied units leave, enemy units in occupied spaces stay
 * until war's end; surrender/elimination removes the power's own units and 5.7
 * moves allies to the closest friendly LoC space or adjacent box.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {
  displacementTargetForLoc,
  eliminatePower,
  hostileOwner,
  isHomeSpace,
  removeAllUnitsOf,
  resolveCapitalSurrenders,
} from "./engine/rules";
import {surrenderGwMajor} from "./engine/gwMajors";
import {recordWarKnockoutCapture} from "./engine/limitedWar";
import {declinePending, redeploy, resolvePending, resolveWar} from "./moves";

const makeCtx = (dieValue = 3): Ctx =>
  ({
    playerID: "0",
    random: {Die: (_sides: number) => dieValue},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const gwState = (overrides: Partial<GreatWarState> = {}): ImperialElegyState => {
  const G = fresh();
  G.gw = {
    active: true,
    turn: 1,
    order: ["FR", "GE"],
    belligerents: ["GE", "FR"],
    neutrals: [],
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
    ...overrides,
  };
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.phase = "gwManeuver";
  return G;
};

const makeWar = (attacker: Power, defender: Power, overrides: Partial<WarState> = {}): WarState => ({
  attacker,
  defender,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: "conquest",
  objectives: ["warsaw"],
  status: "maneuver",
  budgets: {},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 0,
  passed: [],
  startedTurn: 1,
  ...overrides,
});

const unitDisplacements = (G: ImperialElegyState) =>
  G.log.filter((entry) => entry.key === "unitDisplaced" && entry.args?.territory !== undefined);

/** Remove AU's units and controlled keys so it has no friendly LoC space left. */
const stripAuSupply = (G: ImperialElegyState): void => {
  removeAllUnitsOf(G, "AU");
  for (const space of Object.keys(G.spaces)) {
    if (G.spaces[space].control === "AU") G.spaces[space].control = null;
  }
};

describe("30.1 a player elimination displaces allied units in its territory", () => {
  test("an allied land unit moves to the closest friendly space with a LoC", () => {
    const G = gwState({order: ["FR", "GE", "AU"], te: ["FR"], ta: ["GE", "AU"], belligerents: ["FR", "GE", "AU"]});
    G.powers.AU.alliance = "taCommitted";
    const au = placeUnit(G, "AU", "army", "silesia", 2);
    G.spaces.berlin.occupiedBy = "FR";

    expect(resolveCapitalSurrenders(G, makeCtx())).toEqual(["GE"]);

    expect(G.powers.GE.eliminated).toBe(true);
    expect(G.units[au.id]).toBeDefined();
    const landed = G.units[au.id].space;
    expect(landed).not.toBe("silesia");
    expect(G.spaces[landed!].control).not.toBe("GE");
    // Left the eliminated territory for the closest friendly LoC space (5.7).
    expect(displacementTargetForLoc(G, "AU", "silesia")).toBe(landed);
    expect(G.spaces.silesia.units).not.toContain(au.id);
    const entry = unitDisplacements(G)[0];
    expect(entry.args).toMatchObject({unit: au.id, owner: "AU", from: "silesia", to: landed, territory: "GE"});
  });

  test("enemy units in occupied spaces stay put (15.6)", () => {
    const G = gwState();
    const enemy = placeUnit(G, "FR", "army", "silesia", 2);
    const ally = placeUnit(G, "AU", "army", "silesia", 2);
    G.powers.AU.alliance = "taCommitted";
    G.gw!.ta.push("AU");
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    expect(G.units[enemy.id].space).toBe("silesia");
    expect(G.units[ally.id].space).not.toBe("silesia");
    expect(unitDisplacements(G).map((entry) => entry.args?.unit)).toEqual([ally.id]);
  });

  test("an allied naval unit displaces to an adjacent naval box", () => {
    const G = gwState();
    G.powers.AU.alliance = "taCommitted";
    G.gw!.ta.push("AU");
    const fleet = placeUnit(G, "AU", "squadron", "pomerania", 2);
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    expect(G.units[fleet.id].space).toBe("baltic-sea");
    expect(unitDisplacements(G)[0].args).toMatchObject({unit: fleet.id, kind: "naval", to: "baltic-sea"});
  });

  test("a unit with no friendly LoC space is eliminated by 5.7", () => {
    const G = gwState();
    G.powers.AU.alliance = "taCommitted";
    G.gw!.ta.push("AU");
    stripAuSupply(G);
    const stranded = placeUnit(G, "AU", "army", "silesia", 2);
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    expect(G.units[stranded.id]).toBeUndefined();
    expect(unitDisplacements(G)).toHaveLength(1);
    expect(unitDisplacements(G)[0].args).toMatchObject({eliminated: true, territory: "GE"});
  });

  test("a US army allied to the eliminated power leaves its territory", () => {
    const G = gwState({te: ["FR"], ta: ["GE", "AU"], belligerents: ["FR", "GE", "AU"], order: ["FR", "GE", "AU"]});
    G.powers.AU.alliance = "taCommitted";
    G.gw!.usIn = true;
    G.flags.usSide = "ta";
    const us = placeUnit(G, "US", "usArmy", "silesia", 2);
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    expect(G.units[us.id]).toBeDefined();
    const landed = G.units[us.id].space!;
    expect(landed).not.toBe("silesia");
    expect(G.spaces[landed].control).not.toBe("GE");
    // 5.7: a major displaces into its alliance's friendly LoC network.
    expect(unitDisplacements(G)[0].args).toMatchObject({unit: us.id, owner: "US", territory: "GE"});
  });

  test("an eliminated power's own units are removed, not displaced", () => {
    const G = gwState();
    const own = placeUnit(G, "GE", "army", "silesia", 2);
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    expect(G.units[own.id]).toBeUndefined();
    expect(unitDisplacements(G)).toHaveLength(0);
  });

  test("only formerly controlled territory is affected", () => {
    const G = gwState();
    G.powers.AU.alliance = "taCommitted";
    G.gw!.ta.push("AU");
    const inSaxony = placeUnit(G, "AU", "army", "saxony", 2);
    const inBohemia = placeUnit(G, "AU", "army", "bohemia", 2);
    G.spaces.berlin.occupiedBy = "FR";

    eliminatePower(G, "GE", makeCtx(), "capital");

    // Saxony is a minor's space, Bohemia is an AU home: neither is GE territory.
    expect(G.units[inSaxony.id].space).toBe("saxony");
    expect(G.units[inBohemia.id].space).toBe("bohemia");
    expect(unitDisplacements(G)).toHaveLength(0);
  });

  test("a power eliminated in the winter does not keep the active seat", () => {
    const G = gwState({te: ["FR"], ta: ["GE"], neutrals: ["UK"], order: ["FR", "GE"], belligerents: ["FR", "GE"]});
    G.phase = "gwWinter";
    G.activePower = "GE";
    G.turnIndex = 1;
    // 30.1: a dead power cannot hold the seat a table-wide step hands out.
    eliminatePower(G, "GE", makeCtx(), "stability");
    expect(G.activePower).toBe("FR");
    expect(G.turnIndex).toBe(0);
  });

  test("a power eliminated while its maneuver impulse is open keeps the seat to wind down", () => {
    const G = gwState();
    G.activePower = "GE";
    G.turnIndex = 1;
    eliminatePower(G, "GE", makeCtx(), "stability");
    // 30.0/30.1: the printed exception — its pass closes the impulse.
    expect(G.activePower).toBe("GE");
  });
});

describe("15.6 a knocked-out limited-war ally displaces allied units", () => {
  const knockoutState = (): {G: ImperialElegyState; war: WarState} => {
    const G = fresh();
    const war = makeWar("GE", "AU", {defenderAllies: ["RU"]});
    G.war = war;
    G.powers.AU.alliance = "taCommitted";
    G.powers.RU.alliance = "taCommitted";
    G.powers.GE.alliance = "teCommitted";
    return {G, war};
  };

  test("an allied unit leaves the knocked-out power's territory; its armies overstack at home", () => {
    const {G} = knockoutState();
    const ally = placeUnit(G, "AU", "army", "moscow", 2);
    const own = placeUnit(G, "RU", "army", "moscow", 2);

    expect(recordWarKnockoutCapture(G, "st-petersburg", "GE")).toMatchObject({power: "RU"});

    const landed = G.units[ally.id].space!;
    expect(landed).not.toBe("moscow");
    expect(G.spaces[landed].control).not.toBe("RU");
    // 15.6: the knocked-out power's own armies overstack in an empty home space.
    expect(G.units[own.id].space).toBe("astrakhan");
    expect(unitDisplacements(G).map((entry) => entry.args?.unit)).toEqual([ally.id]);
    expect(unitDisplacements(G)[0].args).toMatchObject({from: "moscow", territory: "RU"});
  });

  test("the knockout is recorded once, so the displacement runs once", () => {
    const {G} = knockoutState();
    placeUnit(G, "AU", "army", "moscow", 2);
    recordWarKnockoutCapture(G, "st-petersburg", "GE");
    recordWarKnockoutCapture(G, "st-petersburg", "GE");

    expect(unitDisplacements(G)).toHaveLength(1);
  });

  test("a march that takes the last unoccupied home gives the captor a mandatory placement", () => {
    const {G, war} = knockoutState();
    G.phase = "wartime";
    war.attackerAllies = ["FR"];
    war.budgets.FR = 2;
    G.activePower = "FR";
    removeAllUnitsOf(G, "RU");
    for (const space of Object.keys(G.spaces)) {
      if (isHomeSpace(G, space, "RU")) G.spaces[space].occupiedBy = "GE";
    }
    G.spaces["st-petersburg"].occupiedBy = null;
    G.spaces["st-petersburg"].fort = null;
    const attacker = placeUnit(G, "FR", "army", "novgorod", 2);
    const russian = placeUnit(G, "RU", "army", "poland", 2);
    const ctx = {...makeCtx(), playerID: "2"};
    expect(redeploy(G, ctx, attacker.id, "st-petersburg")).toBeUndefined();
    expect(G.pending).toMatchObject({kind: "movementDestination", power: "FR"});
    expect(resolvePending(G, makeCtx(), "vienna")).toBe(INVALID_MOVE);
    expect(declinePending(G, ctx)).toBe(INVALID_MOVE);
    expect(resolvePending(G, ctx, "north-atlantic")).toBe(INVALID_MOVE);
    expect(resolvePending(G, ctx, "vienna")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.units[russian.id].space).toBe("vienna");
    expect(G.spaces.vienna.units).toContain(russian.id);
    expect(G.spaces.poland.units).not.toContain(russian.id);
    expect(G.spaces["st-petersburg"].occupiedBy).toBe("FR");
    expect(war.defenderAllies).not.toContain("RU");
  });

  test("a late knockout finishes displacement before opening the treaty choice", () => {
    const {G, war} = knockoutState();
    G.phase = "wartime";
    G.activePower = "GE";
    war.passed = ["GE", "AU", "RU"];
    for (const space of Object.keys(G.spaces)) {
      if (isHomeSpace(G, space, "RU")) G.spaces[space].occupiedBy = "GE";
    }
    expect(resolveWar(G, makeCtx())).toBeUndefined();
    expect(G.pending?.kind).toBe("movementDestination");
    expect(resolvePending(G, makeCtx(), "vienna")).toBeUndefined();
    expect(G.pending?.kind).toBe("treatyOption");
    expect(G.log.filter((entry) => entry.key === "warKnockoutDisplacement")).toHaveLength(1);
  });

  test("Rome displaces Italy's wartime allies, leaving the occupier in place", () => {
    const {G, war} = knockoutState();
    war.defenderMinors = ["Italy"];
    G.spaces.rome.control = "IT";
    G.spaces.rome.occupiedBy = "GE";
    G.spaces.tuscany.control = "IT";
    const ally = placeUnit(G, "AU", "army", "tuscany", 2);
    const enemy = placeUnit(G, "GE", "army", "rome", 2);
    expect(hostileOwner(G, "AU", "IT")).toBe(false);
    expect(hostileOwner(G, "GE", "IT")).toBe(true);
    recordWarKnockoutCapture(G, "rome", "GE");
    expect(G.units[ally.id].space).not.toBe("tuscany");
    expect(G.units[enemy.id].space).toBe("rome");
    expect(G.spaces.rome.occupiedBy).toBe("GE");
    expect(hostileOwner(G, "GE", "IT")).toBe(false);
    expect(unitDisplacements(G)).toHaveLength(1);
  });

  test("a unit with no destination is eliminated", () => {
    const {G} = knockoutState();
    stripAuSupply(G);
    const stranded = placeUnit(G, "AU", "army", "moscow", 2);

    recordWarKnockoutCapture(G, "st-petersburg", "GE");

    expect(G.units[stranded.id]).toBeUndefined();
    expect(unitDisplacements(G)[0].args).toMatchObject({eliminated: true, territory: "RU"});
  });
});

describe("30.2 / 15.6 a surrendered major's territory is cleared too", () => {
  test("Italy's surrender displaces allied units out of Italian territory", () => {
    const G = gwState({
      order: ["FR", "IT"],
      te: ["FR"],
      ta: ["GE", "AU"],
      belligerents: ["FR", "GE", "AU"],
    });
    G.gw!.italyIn = true;
    G.gw!.italyAlliance = "taCommitted";
    G.flags.italySide = "ta";
    G.powers.AU.alliance = "taCommitted";
    G.spaces.rome.control = "IT";
    G.spaces.tuscany.control = "IT";
    const ally = placeUnit(G, "AU", "army", "rome", 2);
    const expected = displacementTargetForLoc(G, "AU", "rome");

    surrenderGwMajor(G, "IT", "capital", makeCtx());

    expect(G.gw!.italySurrendered).toBe(true);
    expect(G.units[ally.id]).toBeDefined();
    expect(G.units[ally.id].space).toBe(expected);
    expect(unitDisplacements(G)[0].args).toMatchObject({unit: ally.id, from: "rome", territory: "IT"});
  });

  test("the US keeps no allied units in its home space, so its surrender displaces nothing", () => {
    const G = gwState();
    G.gw!.usIn = true;
    G.flags.usSide = "te";
    G.spaces["the-south"].control = "United States";
    placeUnit(G, "US", "usArmy", "the-south", 2);

    surrenderGwMajor(G, "US", "stability", makeCtx());

    expect(G.gw!.usSurrendered).toBe(true);
    expect(unitDisplacements(G)).toHaveLength(0);
  });
});
