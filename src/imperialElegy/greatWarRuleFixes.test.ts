/**
 * Regression coverage for the 帝国挽歌 rules audit:
 * winter victory order, finite GW manpower, national-goal key classification,
 * shared march/rail/deploy rules, GW key stability, and immediate German
 * unification with permanent minor cleanup.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {performGwManeuver, resolveGwWinter} from "./engine/greatWarFlow";
import {applyGwKeyCapture, gwStabilityKey} from "./engine/greatWar";
import {achievementReached, africaKeys, goalMetric} from "./engine/victory";
import {deployReserveSpaceProblem, keyTypeForPower, recomputeTracks} from "./engine/rules";
import {GOALS_BY_ID} from "./constant/goals";
import {SPACES} from "./constant/spaces";
import {placeDiplomacy, removeInfluence} from "./moves";

const makeCtx = (dieValue = 3, playerID = "0", phase = "action"): Ctx =>
  ({
    playerID,
    random: {Die: (_sides: number) => dieValue},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase,
  }) as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const baseGw = (overrides: Partial<GreatWarState> = {}): ImperialElegyState => {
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
  for (const power of POWERS) G.powers[power].gwBudget = 2;
  G.phase = "gwPlanning";
  return G;
};

const startManeuver = (G: ImperialElegyState, power: Power, budget = 8): void => {
  G.phase = "gwManeuver";
  G.activePower = power;
  G.turnIndex = Math.max(0, G.gw!.order.indexOf(power));
  G.powers[power].gwBudget = budget;
  G.pending = null;
  G.battle = null;
};

const ensureReserve = (G: ImperialElegyState, power: Power): string => {
  const existing = G.powers[power].reserves.find((id) => G.units[id]?.owner === power);
  if (existing) return existing;
  const unit = placeUnit(G, power, "reserveArmy", null, 2);
  G.powers[power].reserves.push(unit.id);
  return unit.id;
};

describe("P0 winter victory order", () => {
  test.each([4, 5])("turn %i eliminates the last Entente ally before the turn limit", (turn) => {
    const G = baseGw({
      turn,
      order: ["GE", "AU", "OT", "FR", "UK"],
      te: ["FR", "UK"],
      ta: ["GE", "AU", "OT"],
      belligerents: ["FR", "UK", "GE", "AU", "OT"],
      neutrals: [],
    });
    G.phase = "gwWinter";
    G.powers.RU.eliminated = true;
    G.powers.FR.stability = 0;
    G.powers.UK.stability = 5; // would win a bare turn-limit stability comparison
    for (const power of ["GE", "AU", "OT"] as Power[]) G.powers[power].stability = 1;

    const res = resolveGwWinter(G, makeCtx(), {promptChoices: false});

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.message);
    expect(G.powers.FR.eliminated).toBe(true);
    expect(G.gw!.victor).toBe("ta");
    expect(G.gw!.turn).toBe(turn);
    expect(G.result?.winners).toEqual(["GE", "AU", "OT"]);
  });
});

describe("P0 finite Great War manpower", () => {
  test("recomputing keys during the Great War does not restore spent manpower", () => {
    const G = baseGw();
    G.powers.GE.manpower = 0;
    G.powers.UK.secondaryManpower = 0;
    for (const space of ["bavaria", "saxony", "hanover"] as const) G.spaces[space].control = "GE";
    for (const space of ["south-africa", "nigeria", "cameroon", "east-africa", "sudan", "rhodesia", "madagascar", "india", "bengal"] as const) {
      G.spaces[space].control = "UK";
    }

    recomputeTracks(G);

    expect(G.powers.GE.manpower).toBe(0);
    expect(G.powers.UK.secondaryManpower).toBe(0);
  });
});

describe("P0 national goal scoring and key classification", () => {
  test("NG-15 includes Mexico, pairs new bases and excludes unpacified holdings", () => {
    const G = setupImperialElegy(makeCtx());
    const goal = GOALS_BY_ID["NG-15"];
    for (const space of ["nigeria", "cameroon", "west-congo", "central-congo", "east-africa", "somalia", "sudan"]) {
      G.spaces[space].control = "UK";
    }
    G.spaces.mexico.control = "UK";
    expect(achievementReached(G, "UK", goal)).toBe(3);
    G.spaces.mexico.pacificationMarker = true;
    G.spaces.oman.control = "UK";
    expect(achievementReached(G, "UK", goal)).toBe(0);
    G.spaces.aden.control = "UK";
    expect(achievementReached(G, "UK", goal)).toBe(3);
    G.spaces.aden.pacificationMarker = true;
    expect(achievementReached(G, "UK", goal)).toBe(0);
  });

  test.each(["s1870", "s1880"])("%s uses its own starting possessions for NG-15 and NG-38", (scenario) => {
    const G = setupImperialElegy(makeCtx(), {scenario});
    for (const id of ["nigeria", "cameroon", "west-congo", "central-congo", "east-africa", "somalia", "sudan"]) {
      G.spaces[id].control = "UK";
    }
    expect(achievementReached(G, "UK", GOALS_BY_ID["NG-15"])).toBe(0);
    G.powers.RU.flags.powerProjection = 0;
    for (const id of ["korea", "japan", "shandong-peninsula"]) G.spaces[id].control = "RU";
    expect(achievementReached(G, "RU", GOALS_BY_ID["NG-38"])).toBe(0);
    G.spaces.kuwait.control = "RU";
    expect(achievementReached(G, "RU", GOALS_BY_ID["NG-38"])).toBe(3);
  });

  test("3.1.3 Asian main-map keys help Eastern Ambitions and do not score as European", () => {
    const G = setupImperialElegy(makeCtx());
    const ranked = GOALS_BY_ID["NG-34"];
    const before = goalMetric(G, "RU", ranked);
    for (const id of ["kuwait", "ankara", "baghdad", "syria"]) G.spaces[id].control = "RU";
    expect(goalMetric(G, "RU", ranked)).toBe(before);
    expect(achievementReached(G, "RU", GOALS_BY_ID["NG-38"])).toBe(3);
    G.spaces.istanbul.control = "RU";
    expect(goalMetric(G, "RU", ranked)).toBe(before + 1);
  });

  test("NG-38 uses the overland link for colonial keys despite Russia's single key track", () => {
    const G = setupImperialElegy(makeCtx());
    const goal = GOALS_BY_ID["NG-38"];
    G.powers.RU.flags.powerProjection = 6;
    G.spaces.bengal.control = "RU";
    G.spaces.manchuria.control = "RU";
    expect(achievementReached(G, "RU", goal)).toBe(0);
    G.spaces.singapore.control = "RU";
    expect(keyTypeForPower(G, "singapore", "RU")).toBe("territorial");
    expect(achievementReached(G, "RU", goal)).toBe(3);
    G.spaces.singapore.pacificationMarker = true;
    expect(achievementReached(G, "RU", goal)).toBe(0);
  });

  test("21.1 a rebel-held key cannot score for its marker holder", () => {
    const G = setupImperialElegy(makeCtx());
    const before = goalMetric(G, "FR", GOALS_BY_ID["NG-17"]);
    for (const id of ["belgium", "netherlands", "serbia"]) G.spaces[id].control = "FR";
    placeUnit(G, "REBEL:Serbia", "rebelArmy", "serbia", 2);
    expect(goalMetric(G, "FR", GOALS_BY_ID["NG-17"])).toBe(before + 2);
    expect(achievementReached(G, "FR", GOALS_BY_ID["NG-24"])).toBe(0);
    G.spaces.bulgaria.control = "Bulgaria";
    G.spaces.bulgaria.ally = "FR";
    expect(achievementReached(G, "FR", GOALS_BY_ID["NG-24"])).toBe(2);
  });

  test("NG-15 Rule Britannia counts dynamically colonial African keys", () => {
    const G = setupImperialElegy(makeCtx());
    for (const space of ["nigeria", "cameroon", "west-congo", "central-congo", "east-africa", "somalia", "sudan", "morocco"] as const) {
      G.spaces[space].control = "UK";
    }
    expect(achievementReached(G, "UK", GOALS_BY_ID["NG-15"])).toBe(3);
  });

  test("NG-16 Balance of Power sees non-home keys controlled by France", () => {
    const G = setupImperialElegy(makeCtx());
    G.spaces.belgium.control = "FR";
    G.spaces.netherlands.control = "FR";
    expect(achievementReached(G, "UK", GOALS_BY_ID["NG-16"])).toBe(0);
  });

  test("NG-24 Napoleon's Legacy counts untyped European keys", () => {
    const G = setupImperialElegy(makeCtx());
    for (const space of ["belgium", "netherlands", "denmark", "bavaria"] as const) G.spaces[space].control = "FR";
    expect(achievementReached(G, "FR", GOALS_BY_ID["NG-24"])).toBe(4);
  });

  test("NG-38 Eastern Ambitions counts untyped Asian keys", () => {
    const G = setupImperialElegy(makeCtx());
    for (const space of ["manchuria", "korea", "shanghai", "guangzhou"] as const) G.spaces[space].control = "RU";
    expect(achievementReached(G, "RU", GOALS_BY_ID["NG-38"])).toBe(3);
  });

  test("NG-41 Russian Hegemony counts untyped European keys", () => {
    const G = setupImperialElegy(makeCtx());
    for (const space of ["romania", "greece", "belgium", "netherlands", "denmark"] as const) G.spaces[space].control = "RU";
    expect(achievementReached(G, "RU", GOALS_BY_ID["NG-41"])).toBe(4);
  });

  test("NG-09 and NG-42 count an allied African minor", () => {
    const G = setupImperialElegy(makeCtx());
    const before = africaKeys(G, "UK");
    G.spaces.morocco.ally = "UK";
    expect(africaKeys(G, "UK")).toBe(before + 1);
    expect(goalMetric(G, "UK", GOALS_BY_ID["NG-09"])).toBe(before + 1);
    expect(goalMetric(G, "OT", GOALS_BY_ID["NG-42"])).toBeGreaterThanOrEqual(2);
  });

  test("3.2.1 owner classification overrides the printed map type", () => {
    const G = setupImperialElegy(makeCtx());
    G.spaces.bengal.control = "RU";
    G.spaces.mexico.control = "AU";
    G.spaces["alsace-lorraine"].control = "UK";
    expect(keyTypeForPower(G, "bengal", "RU")).toBe("territorial");
    expect(keyTypeForPower(G, "mexico", "AU")).toBe("territorial");
    expect(keyTypeForPower(G, "alsace-lorraine", "UK")).toBe("colonial");
  });
});

describe("P1 Great War movement, rail and deployment", () => {
  test("a GW march may use two clear connections", () => {
    const G = baseGw({
      order: ["GE"],
      te: [],
      ta: ["GE"],
      belligerents: ["GE"],
      neutrals: ["FR", "UK", "AU", "RU", "OT"],
    });
    startManeuver(G, "GE");
    const army = Object.values(G.units).find((unit) => unit.owner === "GE" && unit.kind === "army" && unit.space === "berlin")!;

    const res = performGwManeuver(G, makeCtx(), {kind: "march", power: "GE", unitId: army.id, to: "silesia"});

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.message);
    expect(G.units[army.id].space).toBe("silesia");
  });

  test("a GW march may enter an empty enemy space without a fort", () => {
    const G = baseGw({
      order: ["GE"],
      te: ["FR", "RU"],
      ta: ["GE"],
      belligerents: ["GE", "RU", "FR"],
      neutrals: ["UK", "AU", "OT"],
    });
    G.powers.RU.alliance = "teCommitted";
    G.spaces.poland.control = "RU";
    G.spaces.poland.units = [];
    G.spaces.poland.fort = null;
    startManeuver(G, "GE");
    const army = placeUnit(G, "GE", "army", "pomerania", 2);

    const res = performGwManeuver(G, makeCtx(), {kind: "march", power: "GE", unitId: army.id, to: "poland"});

    if (!res.ok) throw new Error(`${res.error}: ${res.message}`);
    expect(res.ok).toBe(true);
    expect(G.units[army.id].space).toBe("poland");
  });

  test("a GW rail move may not cross a severe connection", () => {
    const G = baseGw({
      order: ["GE"],
      te: [],
      ta: ["GE"],
      belligerents: ["GE"],
      neutrals: ["FR", "UK", "AU", "RU", "OT"],
    });
    G.spaces.cameroon.control = "GE";
    G.spaces["central-congo"].control = "GE";
    startManeuver(G, "GE");
    const army = placeUnit(G, "GE", "army", "cameroon", 2);

    const res = performGwManeuver(G, makeCtx(), {kind: "rail", power: "GE", unitId: army.id, to: "central-congo"});

    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected the severe connection to block rail");
    expect(res.message).toMatch(/No friendly rail path/);
    expect(G.units[army.id].space).toBe("cameroon");
  });

  test("a GW reserve deploys on the main map and needs a land-only LoC", () => {
    const G = baseGw({
      order: ["FR", "GE"],
      te: ["FR"],
      ta: ["GE"],
      belligerents: ["FR", "GE"],
      neutrals: ["UK", "AU", "RU", "OT"],
    });
    G.spaces.nigeria.control = "FR";
    startManeuver(G, "FR");
    const frenchReserve = ensureReserve(G, "FR");

    const africa = performGwManeuver(G, makeCtx(), {kind: "deploy", power: "FR", space: "nigeria", unitId: frenchReserve});
    expect(africa.ok).toBe(false);
    expect(deployReserveSpaceProblem(G, "FR", "nigeria")).toBe("main-map");

    // Occupied (not controlled) Poland is a legal main-map destination when the
    // land LoC reaches it from a German supply source.
    G.spaces.poland.control = "RU";
    G.spaces.poland.occupiedBy = "GE";
    startManeuver(G, "GE");
    const germanReserve = ensureReserve(G, "GE");
    expect(deployReserveSpaceProblem(G, "GE", "poland")).toBeNull();
    const poland = performGwManeuver(G, makeCtx(), {kind: "deploy", power: "GE", space: "poland", unitId: germanReserve});
    expect(poland.ok).toBe(true);
  });
});

describe("P1 GW key stability and German unification", () => {
  test("losing unified Bavaria costs Germany one Great War stability", () => {
    const G = baseGw({
      te: ["FR"],
      ta: ["GE"],
      belligerents: ["FR", "GE"],
      neutrals: ["UK", "AU", "RU", "OT"],
    });
    G.spaces.bavaria.control = "GE";
    G.spaces.bavaria.occupiedBy = "FR";
    G.powers.GE.stability = 3;

    expect(gwStabilityKey(G, "bavaria", "GE")).toBe(true);
    expect(applyGwKeyCapture(G, "bavaria", "GE", "FR")).toEqual({loser: -1, captor: 0});
    expect(G.powers.GE.stability).toBe(2);
  });

  test("placing the last diplomacy marker unifies Germany at once and removes its minors", () => {
    const G = setupImperialElegy(makeCtx());
    for (const space of Object.values(SPACES)) {
      if (space.flashpoints?.includes("germany")) G.spaces[space.id].control = "GE";
    }
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.bavaria.ally = null;
    G.spaces.bavaria.diplomacy = null;
    const bavarianArmy = placeUnit(G, "Bavaria", "army", "bavaria", 2);
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 1;
    G.pending = null;
    G.battle = null;
    G.powers.GE.flags.alreadyInfluenced = false;

    expect(placeDiplomacy(G, makeCtx(3, seat("GE")), "bavaria")).toBeUndefined();

    expect(G.powers.GE.unified).toBe(true);
    expect(G.spaces.bavaria.control).toBe("GE");
    expect(G.spaces.bavaria.diplomacy).toBeNull();
    expect(G.eliminatedMinors).toEqual(expect.arrayContaining(["Bavaria", "Saxony", "Hanover"]));
    expect(G.units[bavarianArmy.id]).toBeUndefined();
    // The marker cannot be taken back later in the same impulse.
    expect(removeInfluence(G, makeCtx(3, seat("GE")), "bavaria")).toBe(INVALID_MOVE);
  });
});
