/**
 * Regression coverage for the rulebook audit (rules 4–23): combat support and
 * advance, dreadnought/mine quotas, war budgets, reserve recruiting, card-event
 * caps, Italian Uprising independence, stale rebel lists and 23.5 neutral draws.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {AllianceBox, BattleState, ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {
  battleDrmBreakdown,
  beginLandBattle,
  beginNavalBattle,
  chooseLoss,
  resolveBattleRoll,
  supportCandidates,
} from "./engine/combat";
import {
  applyWoiIndependence,
  discardRandomHandCardTriggering,
  placeUnit,
  randomDiscardCandidates,
} from "./engine/effects";
import {
  ITALIAN_REBELS_MINOR,
  flashpointCounts,
  landUnitsIn,
  navalUnitsIn,
} from "./engine/rules";
import {minorWarInfo, validateWarAim, warBudgetCardId} from "./engine/limitedWar";
import {woiProgressPlan} from "./engine/endPhase";
import {crisisRoll} from "./engine/greatWar";
import {playCard, playWarBudgetCard, recruit, resolvePending} from "./moves";
import {confirmReview} from "./testing/confirmReview";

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

const clearHands = (G: ImperialElegyState): void => {
  for (const power of POWERS) G.powers[power].hand = [];
};

const warState = (attacker: Power, defender: Power): WarState => ({
  attacker,
  defender,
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
} as unknown as WarState);

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...landUnitsIn(G, space)]) {
    const state = G.units[unit.id];
    if (state) {
      G.spaces[space].units = G.spaces[space].units.filter((id) => id !== unit.id);
      delete G.units[unit.id];
    }
  }
};

const clearNaval = (G: ImperialElegyState): void => {
  for (const unit of Object.values(G.units)) {
    if (!unit.naval) continue;
    if (unit.space) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((id) => id !== unit.id);
    delete G.units[unit.id];
  }
};

const finishSupport = (G: ImperialElegyState, ctx: Ctx): void => {
  let guard = 0;
  while (G.pending?.kind === "combatSupport" && guard++ < 6) resolvePending(G, ctx, "done");
};

describe("combat rulebook fixes", () => {
  test("18.3.1 support spaces include neighbours of both battle spaces", () => {
    const G = fresh();
    G.phase = "wartime";
    G.war = warState("GE", "FR");
    clearHands(G);
    for (const space of ["berlin", "saxony", "silesia"]) clearLand(G, space);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "silesia", 2); // adjacent only to Saxony
    const ctx = makeCtx([3, 3]);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("battle did not start");
    const candidate = supportCandidates(G, "GE", battle, "attacker").find((entry) => entry.space === "silesia");
    expect(candidate?.fp).toBe(2);
  });

  test("18.3.2/18.3.3 mixed support stack halves per unit and rounds the total once", () => {
    const G = fresh();
    G.phase = "wartime";
    G.war = {...warState("GE", "FR"), defenderMinors: ["Saxony"]};
    clearHands(G);
    G.spaces.saxony.control = "Saxony";
    G.spaces.saxony.ally = "FR";
    for (const space of ["berlin", "saxony", "hanover"]) clearLand(G, space);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    placeUnit(G, "Saxony", "minorArmy", "hanover", 2);
    placeUnit(G, "FR", "army", "hanover", 1);
    const ctx = makeCtx([3, 3]);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("battle did not start");
    expect(battle.notes).toContain("minorDefender");
    const candidate = supportCandidates(G, "FR", battle, "defender").find((entry) => entry.space === "hanover");
    // Saxony's full army is unhalved (2 FP = 4 half-units); FR's reduced army is
    // halved (1 FP = 1 half-unit); total 5 half-units -> ceil = 3, not 2+1.
    expect(candidate?.units).toHaveLength(2);
    expect(candidate?.fp).toBe(3);
  });

  test("18.7.1 makes an advance mandatory, allows a commanded minor unit to advance, and uses it for 18.8", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.war = warState("GE", "FR");
    clearHands(G);
    G.spaces.bavaria.ally = "GE";
    for (const space of ["berlin", "saxony"]) clearLand(G, space);
    placeUnit(G, "GE", "army", "berlin", 2);
    const minor = placeUnit(G, "Bavaria", "minorArmy", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 1);
    const ctx = makeCtx([3, 3]);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("battle did not start");
    finishSupport(G, ctx);
    G.pending = null;
    battle.attackerDrm = 10;
    resolveBattleRoll(G, ctx);

    expect(G.pending?.kind).toBe("combatAdvance");
    expect(G.pending?.options.map((entry) => entry.id)).toContain(minor.id);
    expect(G.pending?.options.some((entry) => entry.id === "done")).toBe(false);
    expect(resolvePending(G, ctx, minor.id)).toBeUndefined();
    expect(G.pending?.kind).toBe("combatAdvance");
    expect(G.pending?.options.some((entry) => entry.id === "done")).toBe(true);
    expect(resolvePending(G, ctx, "done")).toBeUndefined();
    confirmReview(G, makeCtx());

    expect(G.units[minor.id]?.space).toBe("saxony");
    expect(G.pending?.kind).toBe("decisiveBattle");
    const advanced = (G.pending?.context?.unitIds as string[] | undefined) ?? [];
    expect(advanced).toEqual([minor.id]);
  });

  test("18.6(2) allows a full-strength purple unit to lose a step but not be eliminated while a player unit is full", () => {
    const G = fresh();
    G.phase = "wartime";
    G.war = {...warState("GE", "FR"), defenderMinors: ["Saxony"]};
    clearHands(G);
    G.spaces.saxony.control = "Saxony";
    G.spaces.saxony.ally = "FR";
    for (const space of ["berlin", "saxony"]) clearLand(G, space);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "GE", "army", "berlin", 2);
    const frArmy = placeUnit(G, "FR", "army", "saxony", 2);
    const frArmy2 = placeUnit(G, "FR", "army", "saxony", 2);
    const purple = placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    const ctx = makeCtx([3, 3]);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("battle did not start");
    finishSupport(G, ctx);
    G.pending = null;
    battle.attackerDrm = 10;
    resolveBattleRoll(G, ctx);

    expect(G.pending?.kind).toBe("combatLosses");
    expect(G.pending?.options.map((entry) => entry.id)).toContain(purple.id);
    // A two-step purple unit may take its first step (full → reduced), then its
    // elimination is off the table while a full player unit shares the stack.
    chooseLoss(G, makeCtx([], seat("FR")), purple.id);
    expect(G.units[purple.id]?.steps).toBe(1);
    expect(G.pending?.kind).toBe("combatLosses");
    expect(G.pending?.options.map((entry) => entry.id)).not.toContain(purple.id);

    G.units[frArmy.id].steps = 1;
    G.units[frArmy2.id].steps = 1;
    chooseLoss(G, makeCtx([], seat("FR")), purple.id);
    expect(G.units[purple.id]).toBeUndefined();
  });

  test("4.1.1/5.2.1 halves the total of all squadrons once against a dreadnought", () => {
    const G = fresh();
    G.phase = "wartime";
    G.war = warState("UK", "FR");
    clearHands(G);
    clearNaval(G);
    placeUnit(G, "UK", "dreadnought", "london", 2);
    placeUnit(G, "UK", "squadron", "london", 1);
    placeUnit(G, "UK", "squadron", "london", 1);
    placeUnit(G, "FR", "dreadnought", "north-atlantic", 2);
    const battle = beginNavalBattle(G, makeCtx(), "UK", "london", "north-atlantic");
    if (!battle) throw new Error("battle did not start");
    // UK: dreadnought 3 + ceil((1+1)/2) = 4; FR: dreadnought 3 -> edge 1.
    const edge = battleDrmBreakdown(G, battle).attacker.find((entry) => entry.key === "forcePointEdge");
    expect(edge?.drm).toBe(1);
  });

  test("19.4/19.6 mine and battle-loss majorities add together", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "UK";
    G.war = warState("UK", "FR");
    G.turn = 1;
    clearHands(G);
    clearNaval(G);
    G.powers.UK.hand = ["IE-A061"];
    const dread1 = placeUnit(G, "UK", "dreadnought", "north-atlantic", 2);
    const dread2 = placeUnit(G, "UK", "dreadnought", "north-atlantic", 2);
    const dread3 = placeUnit(G, "UK", "dreadnought", "north-atlantic", 2);
    const squadron = placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    placeUnit(G, "FR", "squadron", "brittany", 1);
    G.spaces.brittany.control = "FR";
    G.spaces.brittany.fort = null;
    const battle = beginNavalBattle(G, makeCtx(), "UK", "north-atlantic", "brittany");
    if (!battle) throw new Error("battle did not start");
    G.pending = null;
    battle.attackerDrm = -9; // FP edge +9 -> net 0 for the dice
    battle.defenderDrm = 0;
    resolveBattleRoll(G, makeCtx([4, 3, 3]));

    expect(battle.mines).toBe(1);
    expect(battle.attackerLosses).toBe(2); // 1 mine + 1 CRT
    expect(battle.dreadnoughtRequired?.attacker).toBe(2);
    expect(G.pending?.kind).toBe("combatLosses");
    const options = G.pending!.options.map((entry) => entry.id);
    expect(options.sort()).toEqual([dread1.id, dread2.id, dread3.id].sort());
    expect(options).not.toContain(squadron.id);
  });

  test("19.4 a non-key port territory has no minefield", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "UK";
    G.war = warState("UK", "FR");
    clearHands(G);
    clearNaval(G);
    G.spaces.cyprus.control = "FR";
    G.spaces.cyprus.fort = null;
    placeUnit(G, "FR", "squadron", "cyprus", 2);
    placeUnit(G, "UK", "squadron", "eastern-mediterranean", 2);
    const battle = beginNavalBattle(G, makeCtx(), "UK", "eastern-mediterranean", "cyprus");
    if (!battle) throw new Error("battle did not start");
    expect(battle.notes).not.toContain("minefield");
  });
});

describe("limited-war and action fixes", () => {
  test("13.7/14.0 allows a response/combat card into a war budget and refuses a mandatory event", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "FR";
    G.war = warState("GE", "FR");
    G.war.status = "warAim";
    clearHands(G);
    G.powers.FR.hand = ["IE-A053", "IE-A061"];
    expect(warBudgetCardId(G, "FR")).toBe("IE-A061");
    expect(playWarBudgetCard(G, makeCtx([], seat("FR")), "IE-A053")).toBe(INVALID_MOVE);
    expect(playWarBudgetCard(G, makeCtx([], seat("FR")), "IE-A061")).toBeUndefined();
    expect(G.war.budgets.FR).toBeGreaterThan(0);
    expect(G.powers.FR.hand).not.toContain("IE-A061");
  });

  test("12.2 reserve recruiting pays per step, builds 1-stepped at 1 CP and refits a reduced reserve", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.powers.GE.reserves = [];
    G.powers.GE.industry = 5;
    G.powers.GE.manpower = 5;
    G.cpRemaining = 10;
    const ctx = makeCtx([], seat("GE"));

    expect(recruit(G, ctx, "berlin", "reserveArmy", 1)).toBeUndefined();
    expect(G.powers.GE.reserves).toHaveLength(1);
    expect(G.units[G.powers.GE.reserves[0]].steps).toBe(1);
    expect(G.cpRemaining).toBe(9);

    expect(recruit(G, ctx, "berlin", "reserveArmy", 1)).toBeUndefined();
    expect(G.powers.GE.reserves).toHaveLength(1);
    expect(G.units[G.powers.GE.reserves[0]].steps).toBe(2);
    expect(G.cpRemaining).toBe(8);

    expect(recruit(G, ctx, "berlin", "reserveArmy", 2)).toBeUndefined();
    expect(G.powers.GE.reserves).toHaveLength(2);
    expect(G.units[G.powers.GE.reserves[1]].steps).toBe(2);
    expect(G.cpRemaining).toBe(6);
  });

  test("8.1.2/12.5.3 minor-war markers on any controlled space protect the minor", () => {
    const G = fresh();
    // Belgium controls a non-home space.
    G.spaces["west-africa"].control = "Belgium";
    G.spaces["west-africa"].diplomacy = "GE";
    expect(minorWarInfo(G, "GE", "Belgium")).toMatchObject({ok: false, reason: "diplomacy-with-attacker"});
  });

  test("9.1.1.1 random hand discard never picks a home card", () => {
    const G = fresh();
    const home = G.powers.GE.homeCards[0];
    G.powers.GE.hand = [home, "IE-A019"];
    expect(randomDiscardCandidates(G, "GE")).toEqual(["IE-A019"]);
    const discarded = discardRandomHandCardTriggering(G, "GE", "test", makeCtx([1]));
    expect(discarded).toBe("IE-A019");
    expect(G.powers.GE.hand).toContain(home);
  });
});

describe("card-event fixes", () => {
  test("A040 returns the home card not chosen even after the chosen home card was played", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.cpRemaining = 0;
    G.pending = null;
    const [chosen, other] = G.powers.UK.homeCards;
    G.powers.UK.flags.homeChosen = true;
    G.powers.UK.selectedHomeCard = chosen;
    G.powers.UK.flags.homeCardThisTurn = chosen;
    G.powers.UK.hand = [chosen];
    const ukCtx = makeCtx([], seat("UK"));
    expect(playCard(G, ukCtx, chosen, "cp")).toBeUndefined();
    expect(G.powers.UK.selectedHomeCard).toBeNull();
    G.powers.UK.flags.actionCpSpentThisImpulse = false;
    G.cpRemaining = 0;
    G.powers.UK.hand.push("IE-A040");
    expect(playCard(G, ukCtx, "IE-A040", "event")).toBeUndefined();
    expect(G.powers.UK.hand).toContain(other);
    expect(G.powers.UK.hand).not.toContain(chosen);
  });

  test("A052 Eastern Orthodoxy respects the five-ally cap and still removes diplomacy", () => {
    const capped = fresh();
    capped.phase = "action";
    capped.activePower = "GE";
    capped.pending = null;
    capped.powers.GE.hand = ["IE-A052"];
    for (const [space, minor] of [
      ["belgium", "Belgium"],
      ["netherlands", "Netherlands"],
      ["hanover", "Hanover"],
      ["saxony", "Saxony"],
      ["bavaria", "Bavaria"],
    ]) {
      capped.spaces[space].control = minor;
      capped.spaces[space].ally = "RU";
    }
    expect(playCard(capped, makeCtx([], seat("GE")), "IE-A052", "event")).toBeUndefined();
    expect(capped.pending).toBeNull();
    expect(capped.spaces.greece.ally).toBeNull();

    const open = fresh();
    open.phase = "action";
    open.activePower = "GE";
    open.pending = null;
    open.powers.GE.hand = ["IE-A052"];
    for (const [space, minor] of [
      ["belgium", "Belgium"],
      ["netherlands", "Netherlands"],
      ["hanover", "Hanover"],
      ["saxony", "Saxony"],
    ]) {
      open.spaces[space].control = minor;
      open.spaces[space].ally = "RU";
    }
    open.spaces.greece.diplomacy = "FR";
    expect(playCard(open, makeCtx([], seat("GE")), "IE-A052", "event")).toBeUndefined();
    expect(open.pending?.kind).toBe("eventTargetSpace");
    const power = open.pending!.power;
    expect(resolvePending(open, makeCtx([], seat(power)), "greece")).toBeUndefined();
    expect(open.spaces.greece.ally).toBe("RU");
    expect(open.spaces.greece.diplomacy).toBeNull();
  });

  test("A013/A014 exclude a player-controlled space whose homeOverride makes it a home space", () => {
    const G13 = fresh();
    G13.phase = "action";
    G13.activePower = "GE";
    G13.phase = "action";
    G13.pending = null;
    G13.powers.GE.hand = ["IE-A013"];
    G13.spaces["central-asia"].control = "RU";
    G13.spaces["central-asia"].homeOverride = "RU";
    G13.spaces["central-asia"].pacificationMarker = false;
    G13.spaces.afghanistan.control = "RU";
    G13.spaces.afghanistan.homeOverride = null;
    G13.spaces.afghanistan.pacificationMarker = false;
    expect(playCard(G13, makeCtx([], seat("GE")), "IE-A013", "event")).toBeUndefined();
    const options13 = G13.pending?.options.map((entry) => entry.id) ?? [];
    expect(options13).toContain("afghanistan");
    expect(options13).not.toContain("central-asia");

    const G14 = fresh();
    G14.phase = "action";
    G14.activePower = "GE";
    G14.pending = null;
    G14.powers.GE.hand = ["IE-A014"];
    G14.spaces.egypt.control = "UK";
    G14.spaces.egypt.homeOverride = "UK";
    G14.spaces.egypt.pacificationMarker = false;
    G14.spaces.afghanistan.control = "RU";
    G14.spaces.afghanistan.homeOverride = null;
    G14.spaces.afghanistan.pacificationMarker = false;
    expect(playCard(G14, makeCtx([], seat("GE")), "IE-A014", "event")).toBeUndefined();
    const options14 = G14.pending?.options.map((entry) => entry.id) ?? [];
    expect(options14).toContain("afghanistan");
    expect(options14).not.toContain("egypt");
  });
});

describe("end-phase and crisis fixes", () => {
  test("22.1.1 Italian Uprising independence goes to the closer Italian minor and displaces the rebels", () => {
    const G = fresh();
    G.spaces.piedmont.control = "FR";
    G.spaces.piedmont.rebellion = {minor: ITALIAN_REBELS_MINOR, step: 1, rebels: []};
    const rebel = placeUnit(G, "REBEL:Italian", "rebelArmy", "piedmont", 2);
    expect(woiProgressPlan(G).independence.find((entry) => entry.space === "piedmont")?.minor)
      .toBe("Sardinia-Piedmont");
    applyWoiIndependence(G, makeCtx(), "piedmont", ITALIAN_REBELS_MINOR, "FR");
    expect(G.spaces.piedmont.control).toBe("Sardinia-Piedmont");
    expect(G.spaces.piedmont.rebellion).toBeNull();
    expect(G.units[rebel.id]?.space).not.toBe("piedmont");

    const G2 = fresh();
    G2.spaces.naples.control = "FR";
    G2.spaces.naples.rebellion = {minor: ITALIAN_REBELS_MINOR, step: 1, rebels: []};
    applyWoiIndependence(G2, makeCtx(), "naples", ITALIAN_REBELS_MINOR, "FR");
    expect(G2.spaces.naples.control).toBe("Two Sicilies");
  });

  test("21.1 stale rebellion ids do not suppress flashpoints or count as rebellious", () => {
    const G = fresh();
    G.spaces.bohemia.control = "AU";
    G.spaces.bohemia.rebellion = {minor: "Czechs", step: 1, rebels: ["stale"]};
    const stale = validateWarAim(G, "GE", "AU", "liberation", ["bohemia"]);
    expect(stale.ok).toBe(false);
    expect(stale.issues.map((issue) => issue.code)).toContain("liberation-not-home-or-rebellion");
    placeUnit(G, "REBEL:Czechs", "rebelArmy", "bohemia", 2);
    expect(validateWarAim(G, "GE", "AU", "liberation", ["bohemia"]).ok).toBe(true);

    const F = fresh();
    const before = flashpointCounts(F, "germany").get("GE");
    F.spaces.hanover.control = "GE";
    F.spaces.hanover.rebellion = {minor: "Hanover", step: 0, rebels: ["stale"]};
    expect(flashpointCounts(F, "germany").get("GE")).toBe((before ?? 0) + 1);
    placeUnit(F, "REBEL:Hanover", "rebelArmy", "hanover", 2);
    expect(flashpointCounts(F, "germany").get("GE")).toBe(before);
  });

  test("23.5 does not blanket-draw the unrelated neutral actor", () => {
    const G = fresh();
    const setAlliances = (boxes: Partial<Record<Power, AllianceBox>>): void => {
      for (const power of POWERS) G.powers[power].alliance = boxes[power] ?? "neutral";
    };
    setAlliances({GE: "taCommitted", FR: "teCommitted"});
    expect(crisisRoll(G, makeCtx([1]), "OT", "test")).toBe("outbreak");
    expect(G.gw?.active).toBe(true);
    expect(G.powers.OT.alliance).toBe("neutral");
    expect(G.gw?.neutrals).toContain("OT");
  });

  test("23.5 draws explicit event participants and the Bosnian actor/AU, but not unrelated neutrals", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].alliance = "neutral";
    G.powers.GE.alliance = "taCommitted";
    G.resolvingCard = "IE-A102";
    G.flags.crisisInvolved = "IE-A102:UK";
    G.spaces.morocco.control = "FR";
    expect(crisisRoll(G, makeCtx([1, 2, 2, 2, 2]), "OT", "IE-A102")).toBe("outbreak");
    expect(G.powers.FR.alliance).not.toBe("neutral");
    expect(G.powers.UK.alliance).not.toBe("neutral");
    expect(G.powers.OT.alliance).not.toBe("neutral");
    expect(G.powers.RU.alliance).toBe("neutral");
    expect(G.powers.AU.alliance).toBe("neutral");

    const B = fresh();
    for (const power of POWERS) B.powers[power].alliance = "neutral";
    B.powers.GE.alliance = "taCommitted";
    B.powers.FR.alliance = "teCommitted";
    expect(crisisRoll(B, makeCtx([2, 1, 2, 1, 2, 1, 2]), "OT", "IE-A103")).toBe("outbreak");
    expect(B.powers.AU.alliance).not.toBe("neutral");
    expect(B.powers.OT.alliance).not.toBe("neutral");
    expect(B.powers.RU.alliance).not.toBe("neutral");
    expect(B.powers.UK.alliance).toBe("neutral");
  });
});
