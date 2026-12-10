/**
 * Per-constraint tests for the `A` group of `testing/invariants`: every check
 * gets a positive case (a fresh state passes) and one surgical negative case
 * (one hand-made break reported with that catalog id — other invariants may
 * also trip).
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {BattleState, GreatWarState, ImperialElegyState, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {displaceUnitsFromRebelSpaces, outbreakGreatWar} from "./engine/greatWar";
import {activateGwExhaustion} from "./engine/greatWarFlow";
import {playCard, playGwCardMove, recruit, resolvePending} from "./moves";
import {INVARIANTS, PRINTED, STRUCTURAL, TERMINAL, TRANSITION, checkAll} from "./testing/invariants";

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

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const codes = (G: ImperialElegyState): string[] =>
  checkAll(G, {level: "full"}).map((violation) => violation.code);

describe("the campaign setup satisfies every structural invariant", () => {
  test("a fresh state reports nothing at full level", () => {
    const violations = checkAll(fresh(), {level: "full"});
    expect(violations.map((violation) => `${violation.code} ${violation.path}: ${violation.msg}`)).toEqual([]);
  });
});

describe("A01 — one physical copy, one zone", () => {
  test("a card in two zones is reported", () => {
    const G = fresh();
    expect(G.deck.length).toBeGreaterThan(0);
    G.removed.push(G.deck[0]);
    expect(codes(G)).toContain("A01");
  });
});

describe("A02 — no duplicate inside a zone or a decision id", () => {
  test("the same card twice in the deck is reported", () => {
    const G = fresh();
    G.deck.push(G.deck[0]);
    expect(codes(G)).toContain("A02");
  });

  test("two decisions sharing an id are reported", () => {
    const G = fresh();
    const pending = G.pending ?? {
      id: "p1",
      kind: "eventChoice" as const,
      power: "GE" as const,
      prompt: "p",
      options: [{id: "a", label: "A"}],
      createdAt: 0,
    };
    pending.id = "p1";
    G.pending = pending;
    G.pendingStack = [{...pending, kind: "combatCard"}];
    expect(codes(G)).toContain("A02");
  });
});

describe("A03 — unit bookkeeping is a bijection", () => {
  test("a space naming a unit that does not exist is reported", () => {
    const G = fresh();
    G.spaces.berlin.units.push("ghost");
    expect(codes(G)).toContain("A03");
  });

  test("a unit whose space disagrees with the list is reported", () => {
    const G = fresh();
    const uid = G.spaces.berlin.units[0];
    if (uid) G.units[uid].space = "paris";
    expect(codes(G)).toContain("A03");
  });

  test("a reserve counter still on the board is reported", () => {
    const G = fresh();
    const uid = G.powers.GE.reserves[0];
    expect(uid).toBeDefined();
    if (uid) G.units[uid].space = "berlin";
    expect(codes(G)).toContain("A03");
  });
});

describe("A04 — counter shape", () => {
  test("a three-step counter is reported", () => {
    const G = fresh();
    const uid = Object.keys(G.units)[0];
    G.units[uid].steps = 3;
    expect(codes(G)).toContain("A04");
  });

  test("an elite counter with two steps is reported", () => {
    const G = fresh();
    const uid = Object.keys(G.units)[0];
    G.units[uid].kind = "eliteCorps";
    G.units[uid].steps = 2;
    expect(codes(G)).toContain("A04");
  });
});

describe("A05 — 4.2 counter pools", () => {
  test("more elite corps than the printed pool is reported", () => {
    const G = fresh();
    for (let i = 0; i < 6; i += 1) {
      G.units[`surplus-ec-${i}`] = {id: `surplus-ec-${i}`, kind: "eliteCorps", owner: "GE", steps: 1, space: null};
    }
    expect(codes(G)).toContain("A05");
  });
});

describe("A06 — track bounds", () => {
  test("stability above 6 and negative industry are reported", () => {
    const G = fresh();
    G.powers.GE.stability = 7;
    G.powers.FR.industry = -1;
    const reported = codes(G);
    expect(reported).toContain("A06");
  });

  test("world tension above its maximum is reported", () => {
    const G = fresh();
    G.wtt = G.worldTensionMax + 1;
    expect(codes(G)).toContain("A06");
  });
});

describe("A07 — key tracks agree with the board", () => {
  test("a control change that was never recomputed is reported", () => {
    const G = fresh();
    G.spaces.berlin.control = "FR";
    expect(codes(G)).toContain("A07");
  });
});

describe("A08 — stacking (warn)", () => {
  test("four armies in a main-map space warn", () => {
    const G = fresh();
    for (let i = 0; i < 4; i += 1) placeUnit(G, "GE", "army", "berlin", 2);
    const violations = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "A08");
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.every((violation) => violation.severity === "warn")).toBe(true);
  });
});

describe("A09 — 12.12 forts", () => {
  test("a fort on a submap is reported", () => {
    const G = fresh();
    G.spaces.india.fort = {power: "GE", level: 1};
    expect(codes(G)).toContain("A09");
  });
});

describe("A10 — 12.14 CP chain", () => {
  test("three chained cards are reported", () => {
    const G = fresh();
    G.powers.GE.cpChain = G.deck.slice(0, 3);
    expect(codes(G)).toContain("A10");
  });
});

describe("A11 — 4.2.1 minor allies", () => {
  test("a sixth minor ally is reported", () => {
    const G = fresh();
    Object.keys(G.spaces)
      .slice(0, 6)
      .forEach((space, index) => {
        G.spaces[space].control = `Minor${index}`;
        G.spaces[space].ally = "GE";
      });
    expect(codes(G)).toContain("A11");
  });
});

describe("A12 — 8.4 alliance cap", () => {
  test("a fourth player in one alliance with no forced shift is reported", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU"] as const) G.powers[power].alliance = "teAligned";
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "A12");
    expect(reported.length).toBe(1);
    // Every printed cause is a forced declaration shift, so an unrecorded fourth is a break.
    expect(reported[0].severity).toBe("error");
  });

  test("a recorded forced declaration shift explains the fourth member", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU"] as const) G.powers[power].alliance = "teAligned";
    // 8.4's printed exception: the defender forced into a full alliance.
    G.wars = [{...({} as never), defender: "RU", defenderShift: {from: "neutral", to: "teAligned", steps: 1, forced: true, choice: false}}];
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "A12");
    expect(reported).toHaveLength(0);
  });

  test("a forced shift no longer excuses a member who left the alliance", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU", "OT"] as const) G.powers[power].alliance = "teAligned";
    // The record stayed in the archive, but 30.1 moved the defender back to neutral,
    // so the four who remain are not explained by the exception.
    G.powers.RU.alliance = "neutral";
    G.wars = [{...({} as never), defender: "RU", defenderShift: {from: "neutral", to: "teAligned", steps: 1, forced: true, choice: false}}];
    expect(checkAll(G, {level: "cheap"}).some((violation) => violation.code === "A12")).toBe(true);
  });

  test("a fifth player with one forced shift is reported", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU", "OT"] as const) G.powers[power].alliance = "teAligned";
    G.wars = [{...({} as never), defender: "RU", defenderShift: {from: "neutral", to: "teAligned", steps: 1, forced: true, choice: false}}];
    expect(checkAll(G, {level: "cheap"}).some((violation) => violation.code === "A12")).toBe(true);
  });

  test("two forced shifts explain a fifth member", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU", "OT"] as const) G.powers[power].alliance = "teAligned";
    // `declarationShift` waives the cap whenever the destination is full, so a second
    // forced declaration legally adds a second member beyond the three.
    const forced = {from: "neutral" as const, to: "teAligned" as const, steps: 1, forced: true, choice: false};
    G.wars = [
      {...({} as never), defender: "RU", defenderShift: forced},
      {...({} as never), defender: "OT", defenderShift: forced},
    ];
    expect(checkAll(G, {level: "cheap"}).some((violation) => violation.code === "A12")).toBe(false);
  });

  test("a forced co-defender shift explains its member", () => {
    const G = fresh();
    for (const power of ["GE", "UK", "FR", "RU"] as const) G.powers[power].alliance = "teAligned";
    // A two-power declaration straightens both attacked chits, and 8.4's exception
    // applies to the co-defender as well; its shift is recorded on the war.
    G.wars = [{
      ...({} as never),
      coDefenderShift: {power: "RU", from: "neutral", to: "teAligned", steps: 1, forced: true, choice: false},
    }];
    expect(checkAll(G, {level: "cheap"}).some((violation) => violation.code === "A12")).toBe(false);
  });
});

describe("A13 — pending decisions are answerable", () => {
  test("an empty option list is reported", () => {
    const G = fresh();
    G.pending = {id: "empty", kind: "eventChoice", power: "GE", prompt: "p", options: [], createdAt: 0};
    expect(codes(G)).toContain("A13");
  });

  test("an unknown kind and owner are reported", () => {
    const G = fresh();
    G.pending = {id: "odd", kind: "nope" as never, power: "IT" as never, prompt: "p", options: [{id: "a", label: "A"}], createdAt: 0};
    const reported = codes(G);
    expect(reported).toContain("A13");
  });
});

describe("A14 — flow fields", () => {
  test("a turn outside 1..8 is reported", () => {
    const G = fresh();
    G.turn = 9;
    expect(codes(G)).toContain("A14");
  });

  test("a duplicated pass entry is reported", () => {
    const G = fresh();
    G.passed = ["GE", "GE"];
    expect(codes(G)).toContain("A14");
  });
});

describe("A15 — battle and Great War coherence", () => {
  const pendingBattle = (G: ImperialElegyState): void => {
    G.pending = {id: "battle", kind: "combatSupport", power: "GE", prompt: "p", options: [{id: "done", label: "Continue"}], createdAt: 0};
  };

  test("a battle naming a space that does not exist is reported", () => {
    const G = fresh();
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "FR",
      from: "nowhere",
      to: "berlin",
      mainAttack: [],
      mainDefense: [],
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a battle with no main attack force is reported", () => {
    const G = fresh();
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "silesia",
      mainAttack: [],
      mainDefense: [],
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a land battle targeting a naval box is reported", () => {
    const G = fresh();
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "north-atlantic",
      mainAttack: ["a15-a"],
      mainDefense: [],
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a naval battle outside a box or port is reported", () => {
    const G = fresh();
    G.battle = {
      kind: "naval",
      attacker: "GE",
      defender: "UK",
      from: "north-atlantic",
      to: "berlin",
      mainAttack: ["a15-a"],
      mainDefense: ["a15-b"],
      supportAttack: [],
      supportDefense: [],
      stage: "roll",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a land assault from a box and a naval battle out of a port are accepted", () => {
    const G = fresh();
    pendingBattle(G);
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "north-atlantic",
      to: "london",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: ["GE"], defender: []},
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).not.toContain("A15");
    G.battle = {
      kind: "naval",
      attacker: "GE",
      defender: "UK",
      from: "london",
      to: "north-atlantic",
      mainAttack: ["a15-a"],
      mainDefense: ["a15-b"],
      forceOwners: {attacker: ["GE"], defender: ["UK"]},
      supportAttack: [],
      supportDefense: [],
      stage: "roll",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).not.toContain("A15");
  });

  test("a live battle without a pending decision is reported", () => {
    const G = fresh();
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "silesia",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: ["GE"], defender: []},
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a force snapshot that disagrees with its main force is reported", () => {
    const G = fresh();
    pendingBattle(G);
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "silesia",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: [], defender: []},
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a support group with no space, units or valid force points is reported", () => {
    const G = fresh();
    pendingBattle(G);
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "silesia",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: ["GE"], defender: []},
      supportAttack: [{space: "nowhere", units: [], fp: -1}],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a naval unit in a land battle is reported", () => {
    const G = fresh();
    pendingBattle(G);
    G.units["a15-a"] = {id: "a15-a", kind: "dreadnought", owner: "UK", steps: 2, naval: true, space: "north-atlantic"};
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      from: "berlin",
      to: "silesia",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: ["UK"], defender: []},
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a player power recorded as the non-player defender is reported", () => {
    const G = fresh();
    pendingBattle(G);
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "AU",
      defenderNonPlayer: "FR",
      from: "berlin",
      to: "silesia",
      mainAttack: ["a15-a"],
      mainDefense: [],
      forceOwners: {attacker: ["GE"], defender: []},
      supportAttack: [],
      supportDefense: [],
      stage: "support",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
    } as unknown as BattleState;
    expect(codes(G)).toContain("A15");
  });

  test("a Great War turn outside 0..5 and a non-power belligerent are reported", () => {
    const G = fresh();
    G.gw = {
      active: true,
      turn: 9,
      order: [],
      belligerents: ["GE", "ZZ"],
      neutrals: [],
      te: [],
      ta: [],
      usIn: false,
      italyIn: false,
    } as unknown as GreatWarState;
    const reported = codes(G);
    expect(reported).toContain("A15");
  });
});

describe("A16 — the state is plain JSON", () => {
  /**
   * The cadence path: the structural scan alone, without the whole-state round
   * trip paid at a phase boundary. Every failure mode must be reported here.
   */
  const scan = (G: ImperialElegyState) => checkAll(G, {level: "full", phaseBoundary: false});
  const scanCodes = (G: ImperialElegyState): string[] => scan(G).map((violation) => violation.code);

  test("NaN in state is reported", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).broken = Number.NaN;
    expect(codes(G)).toContain("A16");
  });

  test("NaN nested inside an array of objects is reported without the round trip", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).deep = {list: [{ok: 1}, {broken: Number.NaN}]};
    const violations = scan(G);
    expect(violations.map((violation) => violation.code)).toContain("A16");
    expect(violations.map((violation) => violation.path)).toContain("G.flags.deep.list[1].broken");
  });

  test("Infinity and a function are reported without the round trip", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).endless = Number.POSITIVE_INFINITY;
    (G.flags as Record<string, unknown>).callback = () => undefined;
    expect(scanCodes(G)).toContain("A16");
  });

  test("an undefined entry in an array is reported by the scanner", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).list = ["ok", undefined];
    const violations = scan(G);
    expect(violations.map((violation) => violation.code)).toContain("A16");
    expect(violations.map((violation) => violation.path)).toContain("G.flags.list[1]");
  });

  test("a Map instance is reported", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).lookup = new Map([["GE", 1]]);
    const violations = scan(G);
    expect(violations.map((violation) => violation.code)).toContain("A16");
    expect(violations.find((violation) => violation.path === "G.flags.lookup")?.observed).toBe("Map");
  });

  test("a Set instance is reported", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).seen = new Set(["GE"]);
    expect(scanCodes(G)).toContain("A16");
  });

  test("a class instance is reported", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).when = new Date(0);
    expect(codes(G)).toContain("A16");
  });

  test("a property explicitly set to undefined is not a break", () => {
    const G = fresh();
    (G.flags as Record<string, unknown>).optional = undefined;
    expect(scanCodes(G)).not.toContain("A16");
  });

  test("the round trip still runs at a phase boundary", () => {
    // A cycle is the one break the scan cannot see: `JSON.stringify` throws, which
    // the registry reports as A16 — why one real round trip runs per phase boundary.
    const G = fresh();
    const flags = G.flags as Record<string, unknown>;
    flags.self = flags;
    expect(checkAll(G, {level: "full", phaseBoundary: true}).map((violation) => violation.code)).toContain("A16");
  });
});

describe("B02 — home-card pools", () => {
  test("a selected card from another seat's pool is reported", () => {
    const G = fresh();
    G.powers.GE.selectedHomeCard = "IE-H-NOPE";
    expect(codes(G)).toContain("B02");
  });

  test("a home card listed by two seats is reported", () => {
    const G = fresh();
    const card = G.powers.UK.homeCards[0];
    expect(card).toBeDefined();
    if (card) G.powers.FR.homeCards.push(card);
    expect(codes(G)).toContain("B02");
  });
});

describe("B04 — war and Great War budgets", () => {
  test("a negative war budget is reported", () => {
    const G = fresh();
    G.powers.GE.warBudget = -1;
    expect(codes(G)).toContain("B04");
  });

  test("a fractional Great War budget is reported", () => {
    const G = fresh();
    G.powers.GE.gwBudget = 1.5;
    expect(codes(G)).toContain("B04");
  });
});

describe("B07 — a war describes two legal, disjoint sides", () => {
  test("an ally on both sides, a duplicate ally and a missing objective are reported", () => {
    const G = fresh();
    G.war = {
      attacker: "GE",
      defender: "FR",
      attackerAllies: ["UK", "UK"],
      defenderAllies: ["UK"],
      attackerMinors: [],
      defenderMinors: [],
      warAim: "conquest",
      objectives: ["nowhere"],
      status: "maneuver",
      budgets: {},
    } as unknown as WarState;
    const reported = codes(G);
    expect(reported).toContain("B07");
  });

  test("an unknown war aim is reported", () => {
    const G = fresh();
    G.war = {
      attacker: "GE",
      defender: "FR",
      attackerAllies: [],
      defenderAllies: [],
      attackerMinors: [],
      defenderMinors: [],
      warAim: "annexation" as never,
      objectives: [],
      status: "maneuver",
      budgets: {},
    } as unknown as WarState;
    expect(codes(G)).toContain("B07");
  });

  test("a lone non-player defender stores its control id", () => {
    const G = fresh();
    G.war = warFixture({defender: "Serbia" as never});
    expect(codes(G)).not.toContain("B07");
  });

  test("an attacker that is not a player power is reported", () => {
    const G = fresh();
    G.war = warFixture({attacker: "Serbia" as never});
    expect(codes(G)).toContain("B07");
  });

  test("an unknown defender id is reported", () => {
    const G = fresh();
    G.war = warFixture({defender: "Atlantis" as never});
    expect(codes(G)).toContain("B07");
  });

  test("a lone minor war's defender is its target's control id", () => {
    const G = fresh();
    G.war = warFixture({defender: "IT" as never, minorTarget: {minor: "Italy", ally: null}});
    expect(codes(G)).not.toContain("B07");
    G.war = warFixture({defender: "FR" as never, minorTarget: {minor: "Serbia", ally: null}});
    expect(codes(G)).toContain("B07");
  });
});

describe("B10 — end-phase progress", () => {
  test("a step past the printed list is reported", () => {
    const G = fresh();
    G.phase = "end";
    G.endPhase = {step: 99};
    expect(codes(G)).toContain("B10");
  });

  test("end-phase progress left behind outside the end phase is reported", () => {
    const G = fresh();
    G.endPhase = {step: 0};
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "B10");
    expect(reported.some((violation) => violation.path === "endPhase")).toBe(true);
  });

  test("a settlement list with a stale power is reported", () => {
    const G = fresh();
    G.phase = "end";
    G.endPhase = {step: 1, militarismSettled: ["GE", "GE"]};
    expect(codes(G)).toContain("B10");
  });
});

describe("B18 — blockade industry cap", () => {
  test("industry above its cap is reported", () => {
    const G = fresh();
    G.powers.GE.industry = 99;
    expect(codes(G)).toContain("B18");
  });

  test("a blockade maximum below the printed floor is reported", () => {
    const G = fresh();
    G.powers.GE.maxIndustry = 2;
    expect(codes(G)).toContain("B18");
  });
});

describe("B22 — characteristic markers", () => {
  test("a Russian marker on France is reported", () => {
    const G = fresh();
    G.powers.FR.tsrr = true;
    expect(codes(G)).toContain("B22");
  });

  test("an Ottoman marker on Germany is reported", () => {
    const G = fresh();
    G.powers.GE.jihad = 2;
    expect(codes(G)).toContain("B22");
  });
});

/** A complete `WarState` so the war checks read every field they name. */
const warFixture = (overrides: Partial<WarState> = {}): WarState => ({
  attacker: "GE",
  defender: "FR",
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: "conquest",
  objectives: [],
  status: "maneuver",
  budgets: {},
  treaties: [],
  initiative: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: 1,
  ...overrides,
} as WarState);

/** A minimal Great War container: every list the state actually writes. */
const gwFixture = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["GE", "FR"],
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
} as GreatWarState);

describe("B23 — a war's status and the archive", () => {
  test("a live war in any printed rung and an archived done war pass", () => {
    const G = fresh();
    G.war = warFixture({status: "victory"});
    G.wars = [warFixture({status: "done"})];
    expect(codes(G)).not.toContain("B23");
  });

  test("an unknown status on the live war is reported", () => {
    const G = fresh();
    G.war = warFixture({status: "annexation" as never});
    expect(codes(G)).toContain("B23");
  });

  test("an archived war that is not settled is reported", () => {
    const G = fresh();
    G.wars = [warFixture({status: "maneuver"})];
    expect(codes(G)).toContain("B23");
  });
});

describe("B24 — the truce counter", () => {
  test("0, 1 and 2 are all legal", () => {
    const G = fresh();
    G.wars = [warFixture({status: "done", truceTurns: 0}), warFixture({status: "done", truceTurns: 1})];
    G.war = warFixture({truceTurns: 2});
    expect(codes(G)).not.toContain("B24");
  });

  test("a truce beyond two turns is reported", () => {
    const G = fresh();
    G.war = warFixture({truceTurns: 3});
    expect(codes(G)).toContain("B24");
  });

  test("a fractional truce is reported", () => {
    const G = fresh();
    G.wars = [warFixture({status: "done", truceTurns: 1.5})];
    expect(codes(G)).toContain("B24");
  });
});

describe("B25 — the classified outcome", () => {
  test("a printed victor and victory kind pass", () => {
    const G = fresh();
    G.wars = [warFixture({status: "done", victor: "defender", victoryPrimary: "major"})];
    expect(codes(G)).not.toContain("B25");
  });

  test("an unknown victor is reported", () => {
    const G = fresh();
    G.war = warFixture({victor: "nobody" as never});
    expect(codes(G)).toContain("B25");
  });

  test("an unknown victory classification is reported", () => {
    const G = fresh();
    G.wars = [warFixture({status: "done", victoryPrimary: "allyKnockout" as never})];
    expect(codes(G)).toContain("B25");
  });
});

describe("B26 — treaty options", () => {
  test("printed options applied once pass", () => {
    const G = fresh();
    G.wars = [warFixture({
      status: "done",
      treaties: ["territorialCession", "warReparations"],
      treatyTargets: [{option: "territorialCession", target: "FR"}, {option: "warReparations", target: "FR"}],
    })];
    expect(codes(G)).not.toContain("B26");
  });

  test("an unprinted option is reported", () => {
    const G = fresh();
    G.war = warFixture({treaties: ["annexation"]});
    expect(codes(G)).toContain("B26");
  });

  test("the same option twice is reported", () => {
    const G = fresh();
    G.war = warFixture({treaties: ["realignment", "realignment"]});
    expect(codes(G)).toContain("B26");
  });

  test("a repeated treaty target is reported", () => {
    const G = fresh();
    G.wars = [warFixture({
      status: "done",
      treatyTargets: [{option: "realignment", target: "FR"}, {option: "realignment", target: "GE"}],
    })];
    expect(codes(G)).toContain("B26");
  });
});

describe("B27 — the Great War alliance partition", () => {
  test("two disjoint alliances inside the belligerents pass", () => {
    const G = fresh();
    G.gw = gwFixture();
    expect(codes(G)).not.toContain("B27");
  });

  test("a power on both sides is reported", () => {
    const G = fresh();
    G.gw = gwFixture({ta: ["GE", "FR"]});
    expect(codes(G)).toContain("B27");
  });

  test("an alliance member who is not a belligerent is reported", () => {
    const G = fresh();
    G.gw = gwFixture({te: ["FR", "UK"], belligerents: ["GE", "FR"]});
    expect(codes(G)).toContain("B27");
  });

  test("a neutral listed in an alliance is reported", () => {
    const G = fresh();
    G.gw = gwFixture({te: ["FR", "UK"], belligerents: ["GE", "FR", "UK"], neutrals: ["UK"]});
    expect(codes(G)).toContain("B27");
  });
});

describe("B28 — 26.1 in-front combat cards", () => {
  test("one real card in front of a player passes", () => {
    const G = fresh();
    G.gw = gwFixture({combatCardsInFront: [{holder: "GE", cardId: "IE-GW-03", faceup: false}]});
    expect(codes(G)).not.toContain("B28");
  });

  test("an id that is not a combat card is reported", () => {
    const G = fresh();
    G.gw = gwFixture({combatCardsInFront: [{holder: "GE", cardId: "IE-A001", faceup: true}]});
    expect(codes(G)).toContain("B28");
  });

  test("a holder that is not a player power is reported", () => {
    const G = fresh();
    G.gw = gwFixture({combatCardsInFront: [{holder: "Serbia" as never, cardId: "IE-GW-03", faceup: true}]});
    expect(codes(G)).toContain("B28");
  });

  test("the same card in front of two players is reported", () => {
    const G = fresh();
    G.gw = gwFixture({combatCardsInFront: [
      {holder: "GE", cardId: "IE-GW-04", faceup: true},
      {holder: "FR", cardId: "IE-GW-04", faceup: false},
    ]});
    expect(codes(G)).toContain("B28");
  });
});

describe("B29 — neutral impulses and the exhaustion queue", () => {
  test("a cursor inside its order and a live queue pass", () => {
    const G = fresh();
    G.gw = gwFixture({
      neutralImpulses: {order: ["UK", "OT"], index: 2},
      exhaustionPending: {mode: "vp", power: "GE", turn: 2},
    });
    expect(codes(G)).not.toContain("B29");
  });

  test("a cursor past its order is reported", () => {
    const G = fresh();
    G.gw = gwFixture({neutralImpulses: {order: ["UK"], index: 2}});
    expect(codes(G)).toContain("B29");
  });

  test("the same neutral twice in the order is reported", () => {
    const G = fresh();
    G.gw = gwFixture({neutralImpulses: {order: ["UK", "UK"], index: 0}});
    expect(codes(G)).toContain("B29");
  });

  test("an unknown exhaustion mode or a negative turn is reported", () => {
    const G = fresh();
    G.gw = gwFixture({exhaustionPending: {mode: "collapse" as never, power: "GE", turn: -1}});
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "B29");
    expect(reported.length).toBeGreaterThanOrEqual(2);
  });
});

describe("B30 — a rebellion's listed rebels exist", () => {
  test("a live rebel army listed by its own space passes", () => {
    const G = fresh();
    const rebel = placeUnit(G, "REBEL:Serbians", "rebelArmy", "serbia", 2);
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 0, rebels: [rebel.id]};
    const reported = codes(G);
    expect(reported).not.toContain("B30");
    expect(reported).not.toContain("B31");
  });

  test("a listed id that is not on the board is reported", () => {
    const G = fresh();
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 0, rebels: ["ghost-rebel"]};
    expect(codes(G)).toContain("B30");
  });

  test("a listed counter that is not a rebel army is reported", () => {
    const G = fresh();
    const army = placeUnit(G, "REBEL:Serbians", "army", "serbia", 2);
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 1, rebels: [army.id]};
    expect(codes(G)).toContain("B30");
  });

  test("an impossible WoI step is reported", () => {
    const G = fresh();
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 2 as never, rebels: []};
    expect(codes(G)).toContain("B30");
  });
});

describe("B31 — a listed rebel stands where it is listed", () => {
  test("a rebel that moved away is reported", () => {
    const G = fresh();
    const rebel = placeUnit(G, "REBEL:Serbians", "rebelArmy", "berlin", 2);
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 0, rebels: [rebel.id]};
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "B31");
    expect(reported.length).toBe(1);
    expect(reported[0].severity).toBe("error");
  });

  test("eliminating the last listed rebel clears the record", () => {
    const G = fresh();
    const rebel = placeUnit(G, "REBEL:Serbians", "rebelArmy", "serbia", 2);
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 0, rebels: [rebel.id]};
    removeUnit(G, rebel.id);
    expect(G.spaces.serbia.rebellion).toBeNull();
    expect(codes(G)).not.toContain("B30");
    expect(codes(G)).not.toContain("B31");
  });

  test("32.5's displacement moves the player unit, never the rebel", () => {
    const G = fresh();
    const rebel = placeUnit(G, "REBEL:Serbians", "rebelArmy", "serbia", 2);
    G.spaces.serbia.rebellion = {minor: "Serbians", step: 0, rebels: [rebel.id]};
    const army = placeUnit(G, "GE", "army", "serbia", 2);
    displaceUnitsFromRebelSpaces(G);
    // The displaced army either reached a friendly LoC or was eliminated; either way
    // the rebel stayed put and its record still names it.
    expect(G.units[army.id]?.space).not.toBe("serbia");
    expect(G.units[rebel.id]?.space).toBe("serbia");
    expect(G.spaces.serbia.rebellion?.rebels).toEqual([rebel.id]);
    expect(codes(G)).not.toContain("B31");
  });
});

// C group — transition: each negative case pairs an unchanged copy with one changed field.

/** A deep copy a check can diff against; `before` must never be mutated. */
const previous = (G: ImperialElegyState): ImperialElegyState => JSON.parse(JSON.stringify(G)) as ImperialElegyState;

const transitionCodes = (before: ImperialElegyState, after: ImperialElegyState, refused = false): string[] =>
  checkAll(after, {level: "cheap", before, refused}).map((violation) => violation.code);

describe("C01 — a refused action changes nothing", () => {
  test("an unchanged state reports nothing", () => {
    const G = fresh();
    expect(transitionCodes(previous(G), G, true)).not.toContain("C01");
  });

  test("a refusal that spent CP is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.cpRemaining += 1;
    expect(transitionCodes(before, G, true)).toContain("C01");
  });

  test("a refusal with no `refused` flag is not judged", () => {
    const G = fresh();
    const before = previous(G);
    G.cpRemaining += 1;
    expect(transitionCodes(before, G, false)).not.toContain("C01");
  });

  // Population: the engine's own refusal paths.  A move that returns
  // INVALID_MOVE after a partial write is the bug C01 exists for; these three
  // move families refuse in the prep phase and must leave G byte-identical.
  test("real engine refusals leave the state byte-identical", () => {
    const refusals: {name: string; run: (G: ImperialElegyState) => string | void}[] = [
      {name: "resolvePending", run: (G) => resolvePending(G, makeCtx([], "0"), "no-such-decision")},
      {name: "playCard", run: (G) => playCard(G, makeCtx([], "0"), "IE-A001", "event")},
      {name: "recruit", run: (G) => recruit(G, makeCtx([], "0"), "berlin" as never, "army")},
    ];
    for (const refusal of refusals) {
      const G = fresh();
      const before = previous(G);
      expect(refusal.run(G)).toBe(INVALID_MOVE);
      expect(G).toEqual(before);
      expect(transitionCodes(before, G, true)).not.toContain("C01");
    }
  });
});

describe("C03 — CP growth needs a printed grant", () => {
  test("a logged card play explains the growth", () => {
    const G = fresh();
    const before = previous(G);
    G.cpRemaining = 3;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "cardPlayed", args: {card: "IE-A001"}});
    expect(transitionCodes(before, G)).not.toContain("C03");
  });

  test("an unexplained growth is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.cpRemaining = 3;
    expect(transitionCodes(before, G)).toContain("C03");
  });

  test("a cross-phase wallet reset is not judged", () => {
    const G = fresh();
    const before = previous(G);
    G.phase = "end";
    G.cpRemaining = 3;
    expect(transitionCodes(before, G)).not.toContain("C03");
  });
});

describe("C02 — a removed card does not silently return", () => {
  test("a card staying removed reports nothing", () => {
    const G = fresh();
    const before = previous(G);
    expect(transitionCodes(before, G)).not.toContain("C02");
  });

  test("a removed card reappearing with no log entry is reported", () => {
    const G = fresh();
    const card = G.deck[0];
    G.removed.push(card);
    G.deck = G.deck.filter((id) => id !== card);
    const before = previous(G);
    G.deck.push(card);
    G.removed = G.removed.filter((id) => id !== card);
    expect(transitionCodes(before, G)).toContain("C02");
  });

  test("a logged return is explained", () => {
    const G = fresh();
    const card = G.deck[0];
    G.removed.push(card);
    G.deck = G.deck.filter((id) => id !== card);
    const before = previous(G);
    G.deck.push(card);
    G.removed = G.removed.filter((id) => id !== card);
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "dualMonarchyAdded", args: {card}});
    expect(transitionCodes(before, G)).not.toContain("C02");
  });

  // Population: A027 Foreign Investment is the one engine path that takes a
  // card out of `removed` (for a card the setup left there).  The printed
  // exception must name the card in the action that moves it.
  test("A027 returns a removed card as the industrialization card, with a line", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.powers.GE.hand = ["IE-A027"];
    expect(playCard(G, makeCtx([], "0"), "IE-A027", "event")).toBeUndefined();
    G.discard = G.discard.filter((card) => card !== "IE-A027");
    G.removed.push("IE-A027");
    const before = previous(G);
    expect(resolvePending(G, makeCtx([], "0"), "OT")).toBeUndefined();
    expect(G.powers.OT.industryCard).toBe("IE-A027");
    expect(G.removed).not.toContain("IE-A027");
    expect(transitionCodes(before, G)).not.toContain("C02");
  });
});

describe("C04 — a battle's committed counter is accounted for", () => {
  /** A minimal live battle with one committed OT army on each side. */
  const battleState = (G: ImperialElegyState): void => {
    G.battle = {
      kind: "land", attacker: "OT", defender: "OT", from: "serbia", to: "bosnia-herzegovina",
      mainAttack: ["u36"], mainDefense: ["u57"], supportAttack: [], supportDefense: [],
      stage: "lossesAttack", supportSide: "attacker", attackerDrm: 0, defenderDrm: 0,
      attackerLosses: 1, defenderLosses: 0, notes: [],
    } as never;
  };

  const addArmy = (G: ImperialElegyState, id: string, space: string): void => {
    G.units[id] = {id, kind: "army", owner: "OT", steps: 2, space, naval: false} as never;
    G.spaces[space].units = [...(G.spaces[space].units ?? []), id];
  };

  test("a casualty-recorded removal reports nothing", () => {
    const G = fresh();
    addArmy(G, "u36", "serbia");
    addArmy(G, "u57", "bosnia-herzegovina");
    battleState(G);
    const before = previous(G);
    delete G.units.u36;
    G.spaces.serbia.units = G.spaces.serbia.units.filter((id) => id !== "u36");
    G.battle!.casualties = {attacker: [{unitId: "u36", owner: "OT", kind: "army", steps: 1, eliminated: true}], defender: []};
    expect(transitionCodes(before, G)).not.toContain("C04");
  });

  test("an unrecorded committed removal is reported", () => {
    const G = fresh();
    addArmy(G, "u36", "serbia");
    addArmy(G, "u57", "bosnia-herzegovina");
    battleState(G);
    const before = previous(G);
    delete G.units.u36;
    G.spaces.serbia.units = G.spaces.serbia.units.filter((id) => id !== "u36");
    expect(transitionCodes(before, G)).toContain("C04");
  });

  test("a power eliminated in the same action loses its counters without casualty records", () => {
    const G = fresh();
    addArmy(G, "u36", "serbia");
    addArmy(G, "u57", "bosnia-herzegovina");
    battleState(G);
    // 30.1: the whole power leaves the board, battle counters included.
    G.powers.OT.eliminated = true;
    const before = previous(G);
    G.powers.OT.eliminated = true;
    delete G.units.u36;
    G.spaces.serbia.units = G.spaces.serbia.units.filter((id) => id !== "u36");
    // Flip the elimination on the *after* state only, so the check sees it.
    before.powers.OT.eliminated = false;
    expect(transitionCodes(before, G)).not.toContain("C04");
  });

  test("an attached elite destroyed with its army is not a casualty", () => {
    const G = fresh();
    addArmy(G, "u36", "serbia");
    addArmy(G, "u57", "bosnia-herzegovina");
    battleState(G);
    // The EC is outside `mainAttack`, so 18.6.2's destruction needs no casualty
    // record; the army it went with is recorded, as 18.6 requires.
    G.units.u2 = {id: "u2", kind: "eliteCorps", owner: "OT", steps: 1, space: "serbia"} as never;
    const before = previous(G);
    delete G.units.u36;
    delete G.units.u2;
    G.spaces.serbia.units = G.spaces.serbia.units.filter((id) => id !== "u36" && id !== "u2");
    G.battle!.casualties = {attacker: [{unitId: "u36", owner: "OT", kind: "army", steps: 1, eliminated: true}], defender: []};
    expect(transitionCodes(before, G)).not.toContain("C04");
  });
});

describe("C05 — a display track needs a line or a decision", () => {
  test("a silent stability write is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.stability -= 1;
    expect(transitionCodes(before, G)).toContain("C05");
  });

  test("a new log entry explains the write", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.stability -= 1;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "stabilityOrCard", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C05");
  });

  test("a decision change explains the write", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.UK.stability -= 1;
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(transitionCodes(before, G)).not.toContain("C05");
  });

  test("a suspended-stack change explains the write", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.FR.industry += 1;
    G.pendingStack.push({id: "d2", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never);
    expect(transitionCodes(before, G)).not.toContain("C05");
  });

  test("a refusal is C01's, not C05's", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.stability -= 1;
    expect(transitionCodes(before, G, true)).not.toContain("C05");
  });

  test("a key count is not judged (recomputeTracks derives it)", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.territorialKeys += 1;
    G.powers.GE.colonialKeys += 1;
    expect(transitionCodes(before, G)).not.toContain("C05");
  });

  test("three tracks moving at once are reported", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.stability -= 1;
    G.powers.GE.manpower -= 1;
    G.powers.GE.industry += 1;
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C05");
    expect(reported.length).toBe(3);
  });
});

describe("C06 — world tension needs an explanation", () => {
  test("a silent WTT increase is reported", () => {
    const G = fresh();
    G.wtt = 1;
    const before = previous(G);
    G.wtt = 2;
    expect(transitionCodes(before, G)).toContain("C06");
  });

  test("a new log entry explains a one-step increase", () => {
    const G = fresh();
    G.wtt = 1;
    const before = previous(G);
    G.wtt = 2;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "warDeclared", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C06");
  });

  test("the end-phase 20.10 step explains a silent decrease", () => {
    const G = fresh();
    G.wtt = 3;
    G.endPhase = {step: 9} as never;
    const before = previous(G);
    G.wtt = 2;
    G.endPhase = {step: 10} as never;
    expect(transitionCodes(before, G)).not.toContain("C06");
  });

  test("an explained move of more than two steps is reported", () => {
    const G = fresh();
    G.wtt = 0;
    const before = previous(G);
    G.wtt = 4;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "cardPlayed", args: {}});
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C06");
    expect(reported).toHaveLength(1);
    expect(reported[0].path).toBe("wtt");
  });

  test("a two-step move is the printed maximum and passes", () => {
    const G = fresh();
    G.wtt = 5;
    const before = previous(G);
    G.wtt = 3;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "cardPlayed", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C06");
  });

  test("the outbreak's assignment to 5 is out of scope", () => {
    const G = fresh();
    G.wtt = 4;
    G.gw = {active: false} as never;
    const before = previous(G);
    G.wtt = 5;
    G.gw = {active: true} as never;
    expect(transitionCodes(before, G)).not.toContain("C06");
  });

  test("a decision change explains a silent move", () => {
    const G = fresh();
    G.wtt = 1;
    const before = previous(G);
    G.wtt = 0;
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(transitionCodes(before, G)).not.toContain("C06");
  });

  test("a refused action is C01's", () => {
    const G = fresh();
    G.wtt = 2;
    const before = previous(G);
    G.wtt = 4;
    expect(transitionCodes(before, G, true)).not.toContain("C06");
  });
});

describe("C07 — control needs an explanation", () => {
  test("a silent control write is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.spaces["bosnia-herzegovina"].control = "AU";
    expect(transitionCodes(before, G)).toContain("C07");
  });

  test("a new log entry explains a transfer", () => {
    const G = fresh();
    const before = previous(G);
    G.spaces["bosnia-herzegovina"].control = "AU";
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "treatyApplied", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C07");
  });

  test("an open decision explains a resolution's control write", () => {
    const G = fresh();
    const before = previous(G);
    G.spaces.manchuria.control = "UK";
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(transitionCodes(before, G)).not.toContain("C07");
  });

  test("the Egypt trio reports one violation per space", () => {
    const G = fresh();
    const before = previous(G);
    G.spaces.egypt.control = "FR";
    G.spaces.sinai.control = "FR";
    G.spaces["great-sand-sea"].control = "FR";
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C07");
    expect(reported).toHaveLength(3);
  });

  test("an unchanged board reports nothing", () => {
    const G = fresh();
    expect(transitionCodes(previous(G), G)).not.toContain("C07");
  });

  test("a refused action is C01's, not C07's", () => {
    const G = fresh();
    const before = previous(G);
    G.spaces["bosnia-herzegovina"].control = "AU";
    expect(transitionCodes(before, G, true)).not.toContain("C07");
  });
});

describe("C10 — a unit move needs an explanation", () => {
  const placeArmy = (G: ImperialElegyState, id: string, space: string): void => {
    G.units[id] = {id, kind: "army", owner: "OT", steps: 2, space, naval: false} as never;
    G.spaces[space].units = [...(G.spaces[space].units ?? []), id];
  };

  test("a silent move is reported", () => {
    const G = fresh();
    placeArmy(G, "u36", "serbia");
    const before = previous(G);
    G.units.u36.space = "bosnia-herzegovina";
    G.spaces.serbia.units = [];
    G.spaces["bosnia-herzegovina"].units = ["u36"];
    expect(transitionCodes(before, G)).toContain("C10");
  });

  test("a redeployment line explains an unlimited-distance move", () => {
    const G = fresh();
    placeArmy(G, "u36", "serbia");
    const before = previous(G);
    G.units.u36.space = "brittany";
    G.spaces.serbia.units = [];
    G.spaces.brittany.units = ["u36"];
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "demobilizationFreeAction", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C10");
  });

  test("a decision change explains the move", () => {
    const G = fresh();
    placeArmy(G, "u36", "serbia");
    const before = previous(G);
    G.units.u36.space = "bosnia-herzegovina";
    G.spaces.serbia.units = [];
    G.spaces["bosnia-herzegovina"].units = ["u36"];
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(transitionCodes(before, G)).not.toContain("C10");
  });

  test("a newly placed counter is not a move", () => {
    const G = fresh();
    const before = previous(G);
    placeArmy(G, "u99", "berlin");
    expect(transitionCodes(before, G)).not.toContain("C10");
  });

  test("a reserve entering the board is still a move", () => {
    const G = fresh();
    G.units.u98 = {id: "u98", kind: "reserveArmy", owner: "GE", steps: 1, space: null} as never;
    const before = previous(G);
    G.units.u98.space = "berlin";
    expect(transitionCodes(before, G)).toContain("C10");
  });

  test("several silent moves report one violation each", () => {
    const G = fresh();
    placeArmy(G, "u36", "serbia");
    placeArmy(G, "u37", "serbia");
    const before = previous(G);
    G.units.u36.space = "bosnia-herzegovina";
    G.units.u37.space = "bosnia-herzegovina";
    G.spaces.serbia.units = [];
    G.spaces["bosnia-herzegovina"].units = ["u36", "u37"];
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C10");
    expect(reported).toHaveLength(2);
  });

  test("a refused action is C01's", () => {
    const G = fresh();
    placeArmy(G, "u36", "serbia");
    const before = previous(G);
    G.units.u36.space = "bosnia-herzegovina";
    expect(transitionCodes(before, G, true)).not.toContain("C10");
  });
});

describe("C12 — victory points need an explanation", () => {
  test("a silent vp write is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.vp += 2;
    expect(transitionCodes(before, G)).toContain("C12");
  });

  test("an outbreak scoring entry explains it", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.vp += 3;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "gwOutbreakDiscard", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C12");
  });

  test("a decrease inside a decision is explained", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.vp -= 1;
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(transitionCodes(before, G)).not.toContain("C12");
  });

  test("a score line appearing with gameOver is fine", () => {
    const G = fresh();
    const before = previous(G);
    G.scores = {GE: 3, UK: 4, FR: 5, AU: 2, RU: 1, OT: 0} as never;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: G.phase, key: "gameOver", args: {}});
    expect(transitionCodes(before, G)).not.toContain("C12");
  });

  test("a score line appearing with no entry is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.scores = {GE: 3, UK: 4, FR: 5, AU: 2, RU: 1, OT: 0} as never;
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C12");
    expect(reported).toHaveLength(1);
    expect(reported[0].path).toBe("scores");
  });

  test("six seats scored at once report one violation each", () => {
    const G = fresh();
    const before = previous(G);
    for (const power of Object.keys(G.powers) as never[]) G.powers[power].vp += 5;
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C12");
    expect(reported).toHaveLength(6);
  });

  test("an unchanged vp reports nothing", () => {
    const G = fresh();
    expect(transitionCodes(previous(G), G)).not.toContain("C12");
  });

  test("a refused action is C01's, not C12's", () => {
    const G = fresh();
    const before = previous(G);
    G.powers.GE.vp += 2;
    expect(transitionCodes(before, G, true)).not.toContain("C12");
  });

  // The three writers the game sweep never reached (the bots never play A110
  // pre-war, never hold Istanbul at an outbreak, and never resolve GW-10's vp
  // mode).  Exercised directly so promotion rests on a measured population.
  test("A110's provisional -1 and its outbreak refund are explained", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.powers.GE.hand = ["IE-A110"];
    const chargeBefore = previous(G);
    expect(playCard(G, makeCtx([], "0"), "IE-A110", "event")).toBeUndefined();
    expect(G.powers.GE.vp).toBe(chargeBefore.powers.GE.vp - 1);
    expect(transitionCodes(chargeBefore, G)).not.toContain("C12");
    const refundBefore = previous(G);
    outbreakGreatWar(G, makeCtx([], "0"), "GE", "test");
    expect(G.powers.GE.vp).toBe(refundBefore.powers.GE.vp + 1);
    expect(transitionCodes(refundBefore, G)).not.toContain("C12");
  });

  test("33.5 Second Rome's +2 at the outbreak is explained", () => {
    const G = fresh();
    for (const power of POWERS) {
      G.powers[power].goals = [];
      G.powers[power].goalDeck = [];
      G.powers[power].vp = 0;
    }
    G.spaces.istanbul.control = "RU";
    const before = previous(G);
    outbreakGreatWar(G, makeCtx([3]), "GE", "incident");
    expect(G.powers.RU.vp).toBe(2);
    expect(transitionCodes(before, G)).not.toContain("C12");
  });

  test("GW-10's exhaustion vp mode is explained", () => {
    const G = fresh();
    G.gw = gwFixture({turn: 2, neutrals: ["UK"], belligerents: ["GE", "FR"]});
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.turnIndex = 0;
    G.powers.GE.gwCard = "IE-GW-10";
    expect(playGwCardMove(G, makeCtx([], "0"), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx([], "0"), "vp")).toBeUndefined();
    const before = previous(G);
    expect(activateGwExhaustion(G)).toBe("vp");
    expect(G.powers.GE.vp).toBe(before.powers.GE.vp - 1);
    expect(G.powers.FR.vp).toBe(before.powers.FR.vp - 1);
    expect(transitionCodes(before, G)).not.toContain("C12");
  });
});

describe("C08 — an alliance chit moves at most two boxes", () => {
  test("a one-box 8.2 declaration shift is legal", () => {
    const G = fresh();
    G.powers.FR.alliance = "neutral";
    const before = previous(G);
    G.powers.FR.alliance = "teAligned";
    expect(transitionCodes(before, G)).not.toContain("C08");
  });

  test("a two-box 8.6 double shift is legal", () => {
    const G = fresh();
    G.powers.FR.alliance = "taAligned";
    const before = previous(G);
    G.powers.FR.alliance = "teAligned";
    expect(transitionCodes(before, G)).not.toContain("C08");
  });

  test("25.2.2's neutral-to-committed placement at the outbreak is legal", () => {
    const G = fresh();
    G.powers.GE.alliance = "neutral";
    G.gw = {active: false} as never;
    const before = previous(G);
    G.powers.GE.alliance = "taCommitted";
    G.gw = {active: true} as never;
    expect(transitionCodes(before, G)).not.toContain("C08");
  });

  test("30.1's elimination reset back to neutral is legal", () => {
    const G = fresh();
    G.gw = {active: true} as never;
    G.powers.OT.alliance = "teCommitted";
    const before = previous(G);
    G.powers.OT.alliance = "neutral";
    expect(transitionCodes(before, G)).not.toContain("C08");
  });

  test("a three-box jump across the whole track is reported", () => {
    const G = fresh();
    G.gw = {active: true} as never;
    G.powers.AU.alliance = "taCommitted";
    const before = previous(G);
    G.powers.AU.alliance = "teAligned";
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C08");
    expect(reported).toHaveLength(1);
    expect(reported[0].path).toBe("powers.AU.alliance");
  });

  test("a four-box reversal is reported", () => {
    const G = fresh();
    G.gw = {active: true} as never;
    G.powers.UK.alliance = "teCommitted";
    const before = previous(G);
    G.powers.UK.alliance = "taCommitted";
    expect(transitionCodes(before, G)).toContain("C08");
  });

  test("an unchanged chit reports nothing", () => {
    const G = fresh();
    G.powers.RU.alliance = "teAligned";
    expect(transitionCodes(previous(G), G)).not.toContain("C08");
  });

  test("a refused action is C01's, not C08's", () => {
    const G = fresh();
    G.powers.RU.alliance = "taCommitted";
    const before = previous(G);
    G.powers.RU.alliance = "teCommitted";
    expect(transitionCodes(before, G, true)).not.toContain("C08");
  });

  test("two powers jumping in one action are reported separately", () => {
    const G = fresh();
    G.gw = {active: true} as never;
    G.powers.FR.alliance = "taCommitted";
    G.powers.AU.alliance = "taCommitted";
    const before = previous(G);
    G.powers.FR.alliance = "teCommitted";
    G.powers.AU.alliance = "teAligned";
    const reported = checkAll(G, {level: "cheap", before}).filter((violation) => violation.code === "C08");
    expect(reported).toHaveLength(2);
  });
});

describe("C09 — one action closes at most one decision", () => {
  const decisionOf = (id: string) => ({
    id, kind: "confirm" as const, power: "GE" as const, prompt: "p", options: [], createdAt: 1,
  });

  test("one suspension is allowed", () => {
    const G = fresh();
    const before = previous(G);
    G.pendingStack.push(decisionOf("d1") as never);
    expect(transitionCodes(before, G)).not.toContain("C09");
  });

  test("a resolved decision replaced by one is allowed", () => {
    const G = fresh();
    G.pending = decisionOf("d1") as never;
    const before = previous(G);
    G.pending = decisionOf("d2") as never;
    expect(transitionCodes(before, G)).not.toContain("C09");
  });

  test("a chain opening a second decision is allowed", () => {
    const G = fresh();
    G.pending = decisionOf("d1") as never;
    const before = previous(G);
    G.pendingStack.push(decisionOf("d1") as never);
    G.pending = decisionOf("d2") as never;
    expect(transitionCodes(before, G)).not.toContain("C09");
  });

  test("two decisions lost in one action are reported", () => {
    const G = fresh();
    G.pending = decisionOf("d1") as never;
    G.pendingStack.push(decisionOf("d2") as never);
    const before = previous(G);
    G.pending = null;
    G.pendingStack = [];
    expect(transitionCodes(before, G)).toContain("C09");
  });
});

describe("C11 — an unchanged state keeps its decision ids", () => {
  const openDecision = (id: string) => ({
    id, kind: "confirm" as const, power: "GE" as const, prompt: "p", options: [], createdAt: 1,
  });

  test("a changed state is not judged", () => {
    const G = fresh();
    const before = previous(G);
    G.cpRemaining += 1;
    G.pending = openDecision("d9") as never;
    expect(transitionCodes(before, G)).not.toContain("C11");
  });

  test("an unchanged state with the same ids reports nothing", () => {
    const G = fresh();
    G.pending = openDecision("d1") as never;
    const before = previous(G);
    expect(transitionCodes(before, previous(G))).not.toContain("C11");
  });

  // The population C11 exists for: an action whose only effect is rewriting a
  // decision id.  `sameState` would call that a change and skip the check, so
  // the helper blanks the decision stack before comparing the rest.
  test("a silent decision-id rewrite is reported", () => {
    const G = fresh();
    const before = previous(G);
    G.pending = openDecision("d1") as never;
    expect(transitionCodes(before, G)).toContain("C11");
  });

  test("a silent stack reorder is reported", () => {
    const G = fresh();
    G.pendingStack = [openDecision("d1"), openDecision("d2")] as never;
    const before = previous(G);
    G.pendingStack = [openDecision("d2"), openDecision("d1")] as never;
    expect(transitionCodes(before, G)).toContain("C11");
  });
});

// E group — the terminal result.

describe("E01 — the result names real powers and a reason", () => {
  test("a well-formed result reports nothing", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 10}};
    expect(codes(G)).not.toContain("E01");
  });

  test("a non-power winner is reported", () => {
    const G = fresh();
    G.result = {winners: ["Serbia" as never], reason: "endOfTurn7", scores: {}};
    expect(codes(G)).toContain("E01");
  });

  test("an empty reason is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "", scores: {GE: 1}};
    expect(codes(G)).toContain("E01");
  });
});

describe("E02 — an eliminated power never acts", () => {
  test("an eliminated power holding the deciding seat is reported", () => {
    const G = fresh();
    G.powers.FR.eliminated = true;
    G.pending = {id: "d1", kind: "confirm", power: "FR", prompt: "p", options: [], createdAt: 1} as never;
    expect(codes(G)).toContain("E02");
  });

  test("an eliminated power as the active power is reported", () => {
    const G = fresh();
    G.powers.FR.eliminated = true;
    G.activePower = "FR";
    expect(codes(G)).toContain("E02");
  });

  test("a surviving deciding seat is fine", () => {
    const G = fresh();
    G.pending = {id: "d1", kind: "confirm", power: "FR", prompt: "p", options: [], createdAt: 1} as never;
    expect(codes(G)).not.toContain("E02");
  });

  test("a dead seat winding its GW slot down is not reported", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    G.gw = {
      active: true, turn: 3, order: ["UK", "OT", "FR", "bonus", "AU", "RU"],
      belligerents: ["UK", "FR", "AU", "OT", "RU"], neutrals: [],
      te: ["UK", "FR", "AU"], ta: ["OT", "RU"],
      usIn: false, italyIn: false, usStability: 3, usManpower: 3, usBudget: 4,
      italyStability: 3, italyManpower: 3, italyBudget: 2, trenches: {},
      lastColonialWar: null, victor: null, outbreakDone: true, nationalWillDone: true,
      bonusImpulses: [], combatCardsInFront: [],
    } as never;
    G.turnIndex = 3;
    G.powers.GE.eliminated = true;
    G.activePower = "GE";
    G.pending = null;
    expect(codes(G)).not.toContain("E02");
  });

  test("an eliminated active power outside the maneuver step is still reported", () => {
    const G = fresh();
    G.phase = "action";
    G.powers.FR.eliminated = true;
    G.activePower = "FR";
    expect(codes(G)).toContain("E02");
  });

  test("an eliminated belligerent active in the maneuver step is still reported", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    G.gw = {active: true, turn: 3, belligerents: ["FR"], order: ["FR"], neutrals: []} as never;
    G.powers.FR.eliminated = true;
    G.activePower = "FR";
    expect(codes(G)).toContain("E02");
  });
});

describe("E03 — every winner has a recorded score", () => {
  test("a scored winner reports nothing", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 3}};
    expect(codes(G)).not.toContain("E03");
  });

  test("a winner with no score is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {FR: 3}};
    expect(codes(G)).toContain("E03");
  });

  test("the tutorial result with no winner is exempt", () => {
    const G = fresh();
    G.result = {winners: [], reason: "tutorialNoVp", scores: {GE: 0}};
    expect(codes(G)).not.toContain("E03");
  });
});

describe("E04 — a finished match leaves no live machinery", () => {
  test("a clean result reports nothing", () => {
    const G = fresh();
    G.phase = "end";
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    G.pending = null;
    G.pendingStack = [];
    G.battle = null;
    G.cpRemaining = 0;
    expect(codes(G)).not.toContain("E04");
  });

  test("an open decision at game over is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    expect(codes(G)).toContain("E04");
  });

  test("a suspended decision at game over is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    G.pendingStack = [{id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1}] as never;
    expect(codes(G)).toContain("E04");
  });

  test("an open battle or unspent CP at game over is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    G.battle = {kind: "land"} as never;
    G.cpRemaining = 2;
    const reported = checkAll(G, {level: "cheap"}).filter((violation) => violation.code === "E04");
    expect(reported.map((violation) => violation.path).sort()).toEqual(["battle", "cpRemaining"]);
  });

  test("a live match is untouched by the check", () => {
    const G = fresh();
    G.pending = {id: "d1", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1} as never;
    G.cpRemaining = 3;
    expect(codes(G)).not.toContain("E04");
  });
});

describe("E05 — the end a result names agrees with the phase", () => {
  test("the campaign's endOfTurn7 in the end phase is fine", () => {
    const G = fresh();
    G.phase = "end";
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    expect(codes(G)).not.toContain("E05");
  });

  test("a campaign result written in the action phase is reported", () => {
    const G = fresh();
    G.phase = "action";
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 1}};
    expect(codes(G)).toContain("E05");
  });

  test("a reason naming a turn this scenario does not end on is reported", () => {
    const G = fresh();
    G.phase = "end";
    G.result = {winners: ["GE"], reason: "endOfTurn5", scores: {GE: 1}};
    expect(codes(G)).toContain("E05");
  });

  test("the tutorial result names no winner and sits in the end phase", () => {
    const G = fresh();
    G.phase = "end";
    G.result = {winners: [], reason: "tutorialNoVp", scores: {GE: 0}};
    expect(codes(G)).not.toContain("E05");
    const withWinner = fresh();
    withWinner.phase = "end";
    withWinner.result = {winners: ["GE"], reason: "tutorialNoVp", scores: {GE: 0}};
    expect(codes(withWinner)).toContain("E05");
  });

  test("a Great War result belongs to gameOver", () => {
    const G = fresh();
    G.phase = "gameOver";
    G.result = {winners: ["UK"], reason: "greatWar:te", scores: {UK: 9}};
    expect(codes(G)).not.toContain("E05");
    const misplaced = fresh();
    misplaced.phase = "end";
    misplaced.result = {winners: ["UK"], reason: "gwTurnLimit:stability", scores: {UK: 9}};
    expect(codes(misplaced)).toContain("E05");
  });

  test("Scenario 4's noGw result belongs to the end phase", () => {
    const G = fresh();
    G.noGw = true;
    G.phase = "end";
    G.result = {winners: ["GE"], reason: "noGw:allianceVp", scores: {GE: 4}};
    expect(codes(G)).not.toContain("E05");
  });

  test("an auto-victory makes no phase claim", () => {
    const G = fresh();
    G.phase = "action";
    G.result = {winners: ["RU"], reason: "autoVictory:RU", scores: {RU: 1}};
    expect(codes(G)).not.toContain("E05");
  });
});

describe("E06 — the scoreboard equals the result's score line", () => {
  test("a matching scoreboard reports nothing", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 3, FR: 1}};
    G.scores = {GE: 3, FR: 1};
    expect(codes(G)).not.toContain("E06");
  });

  test("a scoreboard that drifted from the result is reported", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {GE: 3}};
    G.scores = {GE: 4};
    expect(codes(G)).toContain("E06");
  });

  test("a result with no recorded scores is exempt", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "endOfTurn7", scores: {}};
    G.scores = {GE: 4};
    expect(codes(G)).not.toContain("E06");
  });
});

test("the registry is ordered, unique and cites a rule", () => {
  const codes = INVARIANTS.map((invariant) => invariant.code);
  expect(new Set(codes).size).toBe(codes.length);
  expect(codes.slice(0, STRUCTURAL.length)).toEqual(
    Array.from({length: STRUCTURAL.length}, (_unused, index) => `A${String(index + 1).padStart(2, "0")}`),
  );
  expect(codes.slice(STRUCTURAL.length, STRUCTURAL.length + PRINTED.length)).toEqual(PRINTED.map((invariant) => invariant.code));
  expect(codes.slice(STRUCTURAL.length + PRINTED.length)).toEqual(
    [...TRANSITION, ...TERMINAL].map((invariant) => invariant.code),
  );
  for (const invariant of INVARIANTS) expect(invariant.rule.length).toBeGreaterThan(0);
  expect(POWERS.length).toBe(6);
});
