/**
 * 33.2.2 errata (March 2026): the Indian Stability marker.  "It is also flipped
 * to its unstable side if either India or Bengal are occupied by enemy forces
 * during wartime, including the GW.  Additionally, if both spaces are occupied
 * India immediately gains independence."
 *
 * `recordOccupation` applies `settleIndiaOccupation`; `finishBattle` calls it at
 * its tail because the victorious advance writes `occupiedBy` directly.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {applyIndiaIndependence, placeUnit, removeUnit, settleIndiaOccupation} from "./engine/effects";
import {landUnitsIn, recordOccupation} from "./engine/rules";
import {beginLandBattle, finishBattle} from "./engine/combat";
import {resolvePending} from "./moves";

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

/** A GE-vs-UK limited war with no allies, so `atWar` sees exactly those two. */
const startLimitedWar = (G: ImperialElegyState): void => {
  G.war = {
    attacker: "GE",
    defender: "UK",
    attackerAllies: [],
    defenderAllies: [],
    attackerMinors: [],
    defenderMinors: [],
    warAim: "conquest",
    objectives: [],
    status: "maneuver",
    budgets: {},
    initiative: [],
    treaties: [],
    victor: null,
    truceTurns: 2,
    passed: [],
    startedTurn: 1,
  };
};

const activateGw = (G: ImperialElegyState, turn = 0): void => {
  const gw: GreatWarState = {
    active: true,
    turn,
    order: ["GE", "UK"],
    belligerents: ["GE", "UK"],
    neutrals: [],
    te: ["UK"],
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
  };
  G.gw = gw;
};

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...landUnitsIn(G, space)]) removeUnit(G, unit.id);
};

const indianArmiesOf = (G: ImperialElegyState) =>
  Object.values(G.units).filter((unit) => unit.owner === "UK" && Boolean(unit.flags?.indian));

const unstableLogged = (G: ImperialElegyState) =>
  G.log.some((entry) => entry.key === "indiaOccupationUnstable");

describe("33.2.2 India/Bengal enemy occupation", () => {
  test("a peacetime enemy in Bengal does not flip the marker", () => {
    const G = fresh();
    clearLand(G, "bengal");
    placeUnit(G, "GE", "army", "bengal", 2);

    recordOccupation(G, "bengal");

    expect(G.powers.UK.indiaStable).toBe(true);
    expect(unstableLogged(G)).toBe(false);
  });

  test("one occupied space flips the marker without independence", () => {
    const G = fresh();
    startLimitedWar(G);
    clearLand(G, "bengal");
    placeUnit(G, "GE", "army", "bengal", 2);

    recordOccupation(G, "bengal");

    expect(G.powers.UK.indiaStable).toBe(false);
    expect(G.powers.UK.indiaIndependent).toBe(false);
    expect(unstableLogged(G)).toBe(true);
    expect(G.spaces.india.control).toBe("UK");
  });

  test("UK and allied troops never count as an occupation", () => {
    const G = fresh();
    startLimitedWar(G);
    G.war!.defenderAllies = ["FR"];
    clearLand(G, "india");
    placeUnit(G, "UK", "army", "india", 2);
    placeUnit(G, "FR", "army", "india", 2);

    settleIndiaOccupation(G);

    expect(G.powers.UK.indiaStable).toBe(true);
    expect(unstableLogged(G)).toBe(false);
  });

  test("both spaces occupied grant independence even while the marker reads stable", () => {
    const G = fresh();
    startLimitedWar(G);
    clearLand(G, "bengal");
    const extraIndian = placeUnit(G, "UK", "army", "bengal", 2, {flags: {indian: true}});
    G.spaces.india.fort = {power: "UK", level: 1, indian: true};
    placeUnit(G, "GE", "army", "india", 2);
    placeUnit(G, "GE", "army", "bengal", 2);
    expect(G.powers.UK.indiaStable).toBe(true);

    recordOccupation(G, "india");

    expect(G.powers.UK.indiaIndependent).toBe(true);
    expect(G.powers.UK.indiaStable).toBe(false);
    expect(G.spaces.india.control).toBeNull();
    expect(G.spaces.india.fort).toBeNull();
    expect(G.spaces.india.occupiedBy).toBeNull();
    expect(indianArmiesOf(G)).toHaveLength(1);
    expect(G.units[extraIndian.id]).toBeUndefined();
    expect(G.log.some((entry) => entry.key === "indiaIndependence")).toBe(true);
  });

  test("the GW turn 0 counts and skips displacement", () => {
    const G = fresh();
    activateGw(G, 0);
    clearLand(G, "india");
    clearLand(G, "bengal");
    const indian = placeUnit(G, "UK", "army", "india", 2, {flags: {indian: true}});
    const inIndia = placeUnit(G, "GE", "army", "india", 2);
    const inBengal = placeUnit(G, "GE", "army", "bengal", 2);
    const keepId = indian.id;

    settleIndiaOccupation(G);

    expect(G.powers.UK.indiaIndependent).toBe(true);
    // 33.2.2: "skip this step if India gains independence during the GW".
    expect(G.units[inIndia.id]?.space).toBe("india");
    expect(G.units[inBengal.id]?.space).toBe("bengal");
    expect(G.units[keepId]).toBeDefined();
    expect(indianArmiesOf(G)).toHaveLength(1);
  });

  test("lifting the occupation does not re-stabilise", () => {
    const G = fresh();
    startLimitedWar(G);
    clearLand(G, "bengal");
    const enemy = placeUnit(G, "GE", "army", "bengal", 2);
    recordOccupation(G, "bengal");
    expect(G.powers.UK.indiaStable).toBe(false);

    removeUnit(G, enemy.id);
    settleIndiaOccupation(G);

    expect(G.powers.UK.indiaStable).toBe(false);
    expect(G.powers.UK.indiaIndependent).toBe(false);
  });

  test("rebels are not enemy forces: a Sepoy plus an enemy in Bengal flips once, no independence", () => {
    const G = fresh();
    startLimitedWar(G);
    clearLand(G, "india");
    clearLand(G, "bengal");
    placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    placeUnit(G, "GE", "army", "bengal", 2);

    settleIndiaOccupation(G);

    expect(G.powers.UK.indiaStable).toBe(false);
    expect(G.powers.UK.indiaIndependent).toBe(false);
    expect(unstableLogged(G)).toBe(true);
  });

  test("the victorious battle advance into Bengal settles at the battle's tail", () => {
    const G = fresh();
    activateGw(G, 1);
    clearLand(G, "india");
    clearLand(G, "bengal");
    // Two attackers: one advances into Bengal, one holds India, so the advance leaves both occupied.
    placeUnit(G, "GE", "army", "india", 2);
    placeUnit(G, "GE", "army", "india", 2);
    placeUnit(G, "UK", "army", "bengal", 2);
    const ctx = makeCtx([], seat("GE"));

    const battle = beginLandBattle(G, ctx, "GE", "india", "bengal");
    if (battle === null) throw new Error("the land battle did not start");
    // The attacker advances into Bengal; `finishBattle`'s direct `occupiedBy` write is what the tail settle must catch.
    G.pending = null;
    battle.winner = "attacker";
    battle.attackerLosses = 0;
    battle.defenderLosses = 0;

    finishBattle(G, ctx);
    expect(G.pending?.kind).toBe("combatAdvance");
    resolvePending(G, ctx, G.pending!.options[0].id);
    expect(G.pending?.kind).toBe("combatAdvance");
    resolvePending(G, ctx, "done");

    expect(G.spaces.bengal.occupiedBy).toBe("GE");
    expect(G.powers.UK.indiaIndependent).toBe(true);
    expect(G.log.some((entry) => entry.key === "indiaIndependence")).toBe(true);
  });
});

describe("settleIndiaOccupation guards", () => {
  test("an already independent India is a no-op", () => {
    const G = fresh();
    startLimitedWar(G);
    applyIndiaIndependence(G);
    clearLand(G, "bengal");
    placeUnit(G, "GE", "army", "bengal", 2);

    expect(settleIndiaOccupation(G)).toBe(false);
  });

  test("a missing UK seat is a no-op", () => {
    const G = fresh();
    startLimitedWar(G);
    const uk = G.powers.UK;
    // @ts-expect-error simulate a partial fixture
    delete G.powers.UK;

    expect(settleIndiaOccupation(G)).toBe(false);
    G.powers.UK = uk;
  });

  test("seat helper stays stable (imports compile)", () => {
    expect(seat("UK")).toBe(String(POWERS.indexOf("UK")));
  });
});
