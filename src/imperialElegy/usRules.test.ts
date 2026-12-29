/**
 * 26.3 / 32.1 US audit regressions:
 *  - 26.3: US/Italian units may join a player-launched land battle (attack or support).
 *  - 32.1: the three US armies fit in the South (the printed entry grant overrides
 *    the 2-army submap limit), so no 5.5.3 step loss is charged against them.
 *  - 32.1: "only the US can have units in the South" is a force test, so US units
 *    may return home (the US impulse is run by a player, 26.3).
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {beginImpulseUpkeep, isOverstacked, landStackingLimit, landUnitsIn} from "./engine/rules";
import {beginLandBattle, supportCandidates} from "./engine/combat";
import {enterGwAlly, performGwManeuver} from "./engine/greatWarFlow";
import {planNavalMove} from "./engine/navalMovement";
import {SPACES} from "./constant/spaces";

const seat = (power: "GE" | "FR") => String(POWERS.indexOf(power));

const makeCtx = (dieValue = 3, power: "GE" | "FR" = "FR"): Ctx =>
  ({
    playerID: seat(power),
    random: {Die: (_sides: number) => dieValue},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "gwManeuver",
  }) as unknown as Ctx;

const gwState = (overrides: Partial<GreatWarState> = {}): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.gw = {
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
    ...overrides,
  };
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.phase = "gwManeuver";
  return G;
};

/** A Great War with the US entered on the TE side, ready for a US impulse. */
const usSetup = (overrides: Partial<GreatWarState> = {}): ImperialElegyState => {
  const G = gwState(overrides);
  expect(enterGwAlly(G, makeCtx(), "US", "te").ok).toBe(true);
  G.activePower = "FR";
  G.turnIndex = G.gw!.order.indexOf("US");
  G.flags.gwAllyImpulse = "US";
  G.gw!.usBudget = 10;
  G.powers.FR.gwBudget = 5;
  return G;
};

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...landUnitsIn(G, space)]) removeUnit(G, unit.id);
};

describe("26.3 US units in a player-launched land battle", () => {
  test("a US army joins the main attack force of its side's player", () => {
    const G = usSetup();
    G.flags.gwAllyImpulse = "";
    G.activePower = "FR";
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    G.spaces.saxony.fort = null;
    const fr = placeUnit(G, "FR", "army", "berlin", 2);
    const us = placeUnit(G, "US", "usArmy", "berlin", 2);
    placeUnit(G, "GE", "army", "saxony", 2);

    const battle = beginLandBattle(G, makeCtx(3, "FR"), "FR", "berlin", "saxony");
    expect(battle).not.toBeNull();
    expect(battle!.mainAttack).toEqual(expect.arrayContaining([fr.id, us.id]));
  });

  test("a US army may support a player's attack from an adjacent space", () => {
    const G = usSetup();
    G.flags.gwAllyImpulse = "";
    G.activePower = "FR";
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    clearLand(G, "pomerania");
    G.spaces.saxony.fort = null;
    placeUnit(G, "FR", "army", "berlin", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    const supporter = placeUnit(G, "US", "usArmy", "pomerania", 2);

    const battle = beginLandBattle(G, makeCtx(3, "FR"), "FR", "berlin", "saxony");
    expect(battle).not.toBeNull();
    const candidates = supportCandidates(G, "FR", battle!, "attacker");
    expect(candidates.flatMap((entry) => entry.units)).toContain(supporter.id);
  });

  test("a US army on the other side is not drafted into the attack", () => {
    const G = usSetup({ta: ["GE", "US"], te: ["FR"]});
    G.flags.usSide = "ta";
    G.flags.gwAllyImpulse = "";
    G.activePower = "FR";
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    G.spaces.saxony.fort = null;
    const fr = placeUnit(G, "FR", "army", "berlin", 2);
    const us = placeUnit(G, "US", "usArmy", "berlin", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    // A TA-joined US is an enemy of FR, so FR's battle cannot name it as an attacker.
    expect(landUnitsIn(G, "berlin").some((unit) => unit.id === us.id)).toBe(true);
    const battle = beginLandBattle(G, makeCtx(3, "FR"), "FR", "berlin", "saxony");
    if (battle) expect(battle.mainAttack).not.toContain(us.id);
  });
});

describe("32.1 the South holds the printed three US armies", () => {
  test("the entry force is not overstacked and pays no 5.5.3 step loss", () => {
    const G = usSetup();
    expect(landStackingLimit("the-south")).toBe(3);
    expect(isOverstacked(G, "the-south")).toBe(false);
    // A live major impulse: 26.3's own-stack upkeep would otherwise charge a step.
    G.gw!.impulse = {power: "FR", turn: 1, index: 1, serial: 1, acted: false};
    G.turn = 1;
    const ctx = makeCtx();
    const opened = beginImpulseUpkeep(G, ctx, "FR");
    expect(opened).toBe(false);
    expect(G.pending).toBeNull();
    for (const army of Object.values(G.units).filter((unit) => unit.owner === "US" && unit.kind === "usArmy")) {
      expect(army.steps).toBe(2);
    }
  });
});

describe("32.1 force-based South entry", () => {
  test("US units may return to the South; other owners may not", () => {
    const G = usSetup();
    expect(planNavalMove(G, "FR", "north-atlantic", "the-south", {owners: ["US"]}).ok).toBe(true);
    expect(planNavalMove(G, "FR", "north-atlantic", "the-south", {owners: ["FR"]}).reason).toBe("usSouth");
  });

  test("a US fleet may sail out and come back during its impulse", () => {
    const G = usSetup();
    const fleet = Object.values(G.units).find((unit) => unit.owner === "US" && unit.kind === "squadron")!;
    const out = performGwManeuver(G, makeCtx(), {
      kind: "naval",
      power: "FR",
      unitIds: [fleet.id],
      to: "north-atlantic",
    });
    expect(out.ok).toBe(true);
    if (!out.ok) throw new Error(out.message);
    const back = performGwManeuver(G, makeCtx(), {
      kind: "naval",
      power: "FR",
      unitIds: [fleet.id],
      to: "the-south",
    });
    expect(back.ok).toBe(true);
    if (!back.ok) throw new Error(back.message);
    expect(G.units[fleet.id].space).toBe("the-south");
  });

  test("an ally's own fleet is still refused entry to the South", () => {
    const G = usSetup();
    G.flags.gwAllyImpulse = "";
    G.powers.FR.gwBudget = 5;
    const fleet = placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    const res = performGwManeuver(G, makeCtx(3, "FR"), {
      kind: "naval",
      power: "FR",
      unitIds: [fleet.id],
      to: "the-south",
    });
    expect(res.ok).toBe(false);
    expect(G.units[fleet.id].space).toBe("north-atlantic");
    expect(SPACES["the-south"].minorHome).toBe("United States");
  });
});
