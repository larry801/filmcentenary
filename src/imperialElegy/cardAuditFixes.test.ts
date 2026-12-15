/**
 * Regression tests for the second card audit: clauses that the existing suites
 * exercised only through a simplified path.
 *
 * - A094 Boxer Rebellion: only player-controlled spaces get a Boxer; an
 *   eliminated Boxer displaces non-controlling players' units.
 * - A096 Empire of the Sun: the active player claims Japan at war's end, not
 *   the conquered space immediately.
 * - A106 The Young Turks: an EC needs an Ottoman army (and a free counter).
 * - A109 Revolution of 1905: the stability/card choice precedes the draw.
 * - A078 Crack Colonial Troops: a destroyed elite colonial EF can be rebuilt
 *   for 1 CP.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {CardId, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {placeUnit, removeUnit, resolveCard} from "./engine/effects";
import {playCard, rebuildEliteColonialEf, resolvePending} from "./moves";
import {woiProgressPlan} from "./engine/endPhase";

const makeCtx = (dice: number[] = [], playerID = "0", turn = 6): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: () => dice[Math.min(index++, Math.max(0, dice.length - 1))] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn,
    phase: "action",
  } as unknown as Ctx;
};

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (power: Power = "GE", turn = 6): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx([], seatOf(power), turn));
  G.phase = "action";
  G.activePower = power;
  G.turn = turn;
  G.pending = null;
  G.battle = null;
  G.war = null;
  for (const p of POWERS) G.powers[p].hand = [];
  return G;
};

describe("A094 The Boxer Rebellion", () => {
  test("only player-controlled spaces receive a Boxer", () => {
    const G = fresh("GE");
    G.spaces["shandong-peninsula"].control = "Qing China";
    G.spaces.shanghai.control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    G.powers.GE.hand = ["IE-A094"];

    expect(playCard(G, makeCtx([], seatOf("GE")), "IE-A094", "event")).toBeUndefined();
    expect(Object.values(G.units).filter((unit) => unit.owner === "REBEL:Boxer" && unit.kind === "rebelArmy")).toHaveLength(0);

    const G2 = fresh("GE");
    G2.spaces["shandong-peninsula"].control = "Qing China";
    G2.spaces.shanghai.control = "GE";
    G2.spaces.guangzhou.control = "Qing China";
    G2.powers.GE.hand = ["IE-A094"];
    expect(playCard(G2, makeCtx([], seatOf("GE")), "IE-A094", "event")).toBeUndefined();
    const boxers = Object.values(G2.units).filter((unit) => unit.owner === "REBEL:Boxer" && unit.kind === "rebelArmy");
    expect(boxers).toHaveLength(1);
    expect(boxers[0].steps).toBe(1);
    expect(G2.spaces.shanghai.rebellion?.rebels.length).toBe(1);
  });

  test("does not impose the card marker when no Boxer reaches the map", () => {
    const G = fresh("GE");
    G.spaces.manchuria.control = "GE";
    G.spaces.shanghai.control = "Qing China";
    G.spaces["shandong-peninsula"].control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    const markersBefore = G.powers.GE.persistentCardMarkers ?? 0;
    G.powers.GE.hand = ["IE-A094"];

    expect(playCard(G, makeCtx([], seatOf("GE")), "IE-A094", "event")).toBeUndefined();
    expect(Object.values(G.units).filter((unit) => unit.owner === "REBEL:Boxer")).toHaveLength(0);
    expect(G.powers.GE.persistentCardMarkers ?? 0).toBe(markersBefore);
    expect(G.persistent.boxerCardMarker_GE).toBeUndefined();
  });

  test("a Boxer rebellion does not advance or gain independence as a WoI marker", () => {
    const G = fresh("GE");
    G.spaces.shanghai.control = "GE";
    G.spaces["shandong-peninsula"].control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    G.powers.GE.hand = ["IE-A094"];
    expect(playCard(G, makeCtx([], seatOf("GE")), "IE-A094", "event")).toBeUndefined();
    // Even if legacy/UI state reads the marker as +1, it is not a WoI marker.
    G.spaces.shanghai.rebellion!.step = 1;
    expect(woiProgressPlan(G)).toEqual({independence: [], advance: []});
  });

  test("Qing intervention records never produce WoI progress, even in legacy saves", () => {
    const G = fresh("GE");
    G.spaces.shanghai.control = "Qing China";
    G.spaces.shanghai.rebellion = {minor: "Qing", step: 1, rebels: [], noWoi: true};
    G.spaces.guangzhou.control = "Qing China";
    // Legacy record without the flag: the minor name still marks it as no WoI.
    G.spaces.guangzhou.rebellion = {minor: "Qing", step: 0, rebels: []};
    expect(woiProgressPlan(G)).toEqual({independence: [], advance: []});
  });

  test("an eliminated Boxer displaces players that do not control the space", () => {
    const G = fresh("GE");
    G.spaces.shanghai.control = "GE";
    G.spaces["shandong-peninsula"].control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    G.powers.GE.hand = ["IE-A094"];
    playCard(G, makeCtx([], seatOf("GE")), "IE-A094", "event");

    const boxer = Object.values(G.units).find(
      (unit) => unit.owner === "REBEL:Boxer" && unit.kind === "rebelArmy" && unit.space === "shanghai",
    );
    expect(boxer).toBeDefined();
    const french = placeUnit(G, "FR", "army", "shanghai", 2);
    const german = placeUnit(G, "GE", "army", "shanghai", 2);

    removeUnit(G, boxer!.id);
    expect(G.units[german.id]?.space).toBe("shanghai");
    expect(G.units[french.id]?.space).not.toBe("shanghai");
  });
});

describe("A096 Empire of the Sun", () => {
  test("the conquest does not make the target space the active player's ally immediately", () => {
    const G = fresh("GE");
    G.persistent.meiji = true;
    G.spaces.korea.control = "Korea";
    G.powers.GE.hand = ["IE-A096"];
    playCard(G, makeCtx([], seatOf("GE")), "IE-A096", "event");
    expect(resolvePending(G, makeCtx([], seatOf("GE")), "korea")).toBeUndefined();
    expect(G.spaces.korea.control).toBe("Japan");
    expect(G.spaces.korea.ally).toBeNull();
    expect(G.spaces.japan.ally).toBeNull();
    expect(G.flags.japanAlliancePending).toBe("GE");
  });
});

describe("A106 The Young Turks", () => {
  test("does not create a lone EC when every Ottoman army is gone", () => {
    const G = fresh("OT");
    for (const unit of Object.values(G.units)) {
      if (unit.owner === "OT" && unit.kind === "army") removeUnit(G, unit.id);
    }
    const manpower = G.powers.OT.manpower;
    G.powers.OT.hand = ["IE-A106"];
    expect(playCard(G, makeCtx([], seatOf("OT")), "IE-A106", "event")).toBeUndefined();
    expect(Object.values(G.units).filter((unit) => unit.owner === "OT" && unit.kind === "eliteCorps")).toHaveLength(0);
    expect(G.powers.OT.manpower).toBe(manpower + 1);
    expect(G.persistent.otTwoElite).toBe(true);
  });
});

describe("A109 Revolution of 1905", () => {
  test("an empty hand is forced to lose stability before the extra draw", () => {
    const G = fresh("GE", 6);
    G.powers.RU.hand = [];
    G.deck = ["IE-A029"];
    const stability = G.powers.RU.stability;
    G.resolvingCard = "IE-A109";

    resolveCard(G, makeCtx([], seatOf("GE")), "GE", cardById("IE-A109"));
    expect(G.powers.RU.stability).toBe(stability - 1);
    // The card's player draws the extra card, not the power that lost stability.
    expect(G.powers.GE.hand).toHaveLength(1);
  });

  test("the choice is made before the printed extra draw", () => {
    const G = fresh("GE", 6);
    G.powers.RU.hand = ["IE-A017"];
    G.deck = ["IE-A029"];
    G.resolvingCard = "IE-A109";
    resolveCard(G, makeCtx([], seatOf("GE")), "GE", cardById("IE-A109"));
    expect(G.pending?.power).toBe("RU");
    expect(resolvePending(G, makeCtx([], seatOf("RU")), "stability")).toBeUndefined();
    expect(G.powers.RU.hand).toHaveLength(1);
    expect(G.powers.GE.hand).toHaveLength(1);
  });
});

describe("A078 Crack Colonial Troops", () => {
  test("A078 can use an acquired colonial key but cannot create a second elite counter", () => {
    const G = fresh("GE");
    const ctx = makeCtx([], seatOf("GE"));
    G.spaces.nigeria.control = "GE";
    G.powers.GE.hand = ["IE-A078"];
    expect(playCard(G, ctx, "IE-A078", "event")).toBeUndefined();
    expect(G.pending?.options.map((o) => o.id)).toContain("nigeria");
    expect(resolvePending(G, ctx, "nigeria")).toBeUndefined();
    expect(Object.values(G.units).filter((u) => u.kind === "eliteColonialEf")).toHaveLength(1);
    G.powers.GE.flags.eliteColonialEfRebuild = 1;
    G.cpRemaining = 1;
    expect(rebuildEliteColonialEf(G, ctx, "nigeria")).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(1);
  });

  test("the Russian placement exception uses the Asian submap", () => {
    const G = fresh("RU");
    G.cpRemaining = 1;
    G.powers.RU.flags.eliteColonialEfRebuild = 1;
    G.spaces.ankara.control = "RU";
    const ctx = makeCtx([], seatOf("RU"));
    expect(rebuildEliteColonialEf(G, ctx, "ankara")).toBe(INVALID_MOVE);
    expect(rebuildEliteColonialEf(G, ctx, "urals")).toBeUndefined();
  });

  test("a destroyed elite colonial EF can be rebuilt for 1 CP", () => {
    const G = fresh("GE", 6);
    G.cpRemaining = 2;
    G.spaces.nigeria.control = "GE";
    const elite = placeUnit(G, "GE", "eliteColonialEf", "nigeria", 1, {elite: true, flags: {a078: true}});
    removeUnit(G, elite.id);
    expect(G.powers.GE.flags.eliteColonialEfRebuild).toBe(1);

    expect(rebuildEliteColonialEf(G, makeCtx([], seatOf("GE")), "berlin")).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(2);
    expect(G.powers.GE.flags.eliteColonialEfRebuild).toBe(1);
    expect(rebuildEliteColonialEf(G, makeCtx([], seatOf("GE")), "nigeria")).toBeUndefined();
    expect(G.cpRemaining).toBe(1);
    expect(
      Object.values(G.units).some(
        (unit) => unit.owner === "GE" && unit.kind === "eliteColonialEf" && unit.space === "nigeria",
      ),
    ).toBe(true);
    expect(G.powers.GE.flags.eliteColonialEfRebuild).toBeUndefined();
  });
});
