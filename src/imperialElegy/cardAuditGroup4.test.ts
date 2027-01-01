/**
 * Card audit group 4 (12 home cards, GW-01..GW-10 and cross-cutting card plumbing).
 *
 * Regression checks for confirmed rules-implementation bugs only; documented
 * rulings in `docs/imperial-elegy/CARDS.md` are preserved and not re-litigated.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {placeUnit} from "./engine/effects";
import {canGrantCitizenship} from "./engine/characteristics";
import {
  LAND_ATTACK_TURN_FLAG,
  advanceGwImpulse,
  notePoliticalPressureOccupation,
  resolveGwWinter,
} from "./engine/greatWarFlow";
import {reservedResponseList} from "./engine/reservedResponse";
import {
  cpChain,
  declareWar,
  industrialize,
  playCard,
  playResponseCard,
  resolvePending,
} from "./moves";

const makeCtx = (dice: number[] = [], playerID = "0", turn = 4): Ctx => {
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

const seat = (power: Power): string => String(POWERS.indexOf(power));
const ctxFor = (power: Power, dice: number[] = [], turn = 4): Ctx =>
  makeCtx(dice, seat(power), turn);

const actionState = (power: Power, turn = 4): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx([], "0", turn));
  G.phase = "action";
  G.activePower = power;
  G.turn = turn;
  G.cpRemaining = 0;
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.war = null;
  for (const p of POWERS) {
    G.powers[p].hand = [];
    delete G.powers[p].flags.actionCpSpentThisImpulse;
  }
  G.deck = G.deck.filter((id) => id !== "IE-A105" && id !== "IE-A023");
  return G;
};

const playKaiserreich = (G: ImperialElegyState, dice: number[] = []): Ctx => {
  G.powers.AU.hand = ["IE-H-AU-8"];
  G.powers.AU.selectedHomeCard = "IE-H-AU-8";
  G.persistent.dualMonarchyPlayed = true;
  const ctx = ctxFor("AU", dice);
  expect(playCard(G, ctx, "IE-H-AU-8", "event")).toBeUndefined();
  return ctx;
};

describe("H-AU-8 Kaiserreich: pre-roll forgo-stability (+2 DRM) choice", () => {
  test("is offered when 4 citizenships make the plain roll need 7 (sacrifice needs 5+)", () => {
    const G = actionState("AU", 4);
    G.powers.AU.stability = 3;
    G.powers.AU.rights = ["Hungarians", "Czechs", "Poles", "Croats", "Serbians"];
    G.powers.AU.citizenship = ["Czechs", "Poles", "Croats", "Serbians"];
    const base = canGrantCitizenship(G, "AU", "Hungarians");
    expect(base.rollNeeded).toBe(7);

    // Roll 5 must fail without the +2 DRM and succeed with it.
    let ctx = playKaiserreich(G, [5]);
    expect(resolvePending(G, ctx, "citizenship")).toBeUndefined();
    expect(resolvePending(G, ctx, "Hungarians")).toBeUndefined();
    expect(G.pending?.options.map((o) => o.id)).toEqual(["keep", "sacrifice"]);
    expect(resolvePending(G, ctx, "keep")).toBeUndefined();
    expect(G.powers.AU.citizenship).not.toContain("Hungarians");
    expect(G.powers.AU.stability).toBe(4);

    // Second play in a fresh impulse of the same setup with sacrifice.
    const G2 = actionState("AU", 4);
    G2.powers.AU.stability = 3;
    G2.powers.AU.rights = [...G.powers.AU.rights];
    G2.powers.AU.citizenship = [...G.powers.AU.citizenship];
    ctx = playKaiserreich(G2, [5]);
    resolvePending(G2, ctx, "citizenship");
    resolvePending(G2, ctx, "Hungarians");
    expect(resolvePending(G2, ctx, "sacrifice")).toBeUndefined();
    expect(G2.powers.AU.citizenship).toContain("Hungarians");
    expect(G2.powers.AU.stability).toBe(3); // net 0, not -1
  });

  test("is offered when 5 citizenships make difficulty 8 (sacrifice rollNeeded 6) even with 0 stability", () => {
    const G = actionState("AU", 4);
    G.powers.AU.stability = 0;
    G.powers.AU.rights = ["Hungarians", "Czechs", "Poles", "Croats", "Serbians", "Romanians"];
    G.powers.AU.citizenship = ["Czechs", "Poles", "Croats", "Serbians", "Romanians"];
    const ctx = playKaiserreich(G, [6]);
    expect(resolvePending(G, ctx, "citizenship")).toBeUndefined();
    expect(resolvePending(G, ctx, "Hungarians")).toBeUndefined();
    expect(G.pending?.options.map((o) => o.id)).toEqual(["keep", "sacrifice"]);
    expect(resolvePending(G, ctx, "sacrifice")).toBeUndefined();
    expect(G.powers.AU.citizenship).toContain("Hungarians");
    expect(G.powers.AU.stability).toBe(0);
  });

  test("single-candidate shortcut still skips an impossible sacrifice cleanly, and offers it when reachable", () => {
    // 8 nationalities total: 1 citizenship candidate with rights means the other
    // 7 already hold citizenship, so difficulty 10 (+2 DRM -> 8) is impossible.
    const impossible = actionState("AU", 4);
    impossible.powers.AU.stability = 2;
    impossible.powers.AU.rights = [
      "Hungarians", "Czechs", "Poles", "Croats", "Serbians", "Romanians", "Slovaks", "Italians",
    ];
    impossible.powers.AU.citizenship = [
      "Czechs", "Poles", "Croats", "Serbians", "Romanians", "Slovaks", "Italians",
    ];
    playKaiserreich(impossible, [6]);
    expect(impossible.pending).toBeNull();
    expect(impossible.powers.AU.citizenship).not.toContain("Hungarians");
    expect(impossible.powers.AU.stability).toBe(3); // keep branch: +1 stability

    // Reachable single-candidate citizenship via `doSpecial` with only 2 rights
    // holders and `rights` mode filtered out is exercised through stage=nationality
    // on the normal two-mode path instead:
    const G = actionState("AU", 4);
    G.powers.AU.stability = 2;
    G.powers.AU.rights = ["Hungarians", "Czechs", "Poles", "Croats", "Serbians"];
    G.powers.AU.citizenship = ["Czechs"];
    const ctx = playKaiserreich(G, [3]);
    expect(resolvePending(G, ctx, "citizenship")).toBeUndefined();
    expect(resolvePending(G, ctx, "Hungarians")).toBeUndefined();
    // difficulty 3 + 1 = 4 -> keep needs 4, sacrifice needs 2, so a 3 only wins with DRM.
    expect(G.pending?.options.map((o) => o.id)).toEqual(["keep", "sacrifice"]);
    expect(resolvePending(G, ctx, "sacrifice")).toBeUndefined();
    expect(G.powers.AU.citizenship).toContain("Hungarians");
    expect(G.powers.AU.stability).toBe(2);
  });

  test("does not offer an impossible sacrifice at 6 existing citizenships (difficulty 9 -> 7)", () => {
    const G = actionState("AU", 4);
    G.powers.AU.stability = 2;
    G.powers.AU.rights = ["Hungarians", "Czechs", "Poles", "Croats", "Serbians", "Romanians", "Slovaks"];
    G.powers.AU.citizenship = ["Czechs", "Poles", "Croats", "Serbians", "Romanians", "Slovaks"];
    const ctx = playKaiserreich(G, [6]);
    expect(resolvePending(G, ctx, "citizenship")).toBeUndefined();
    expect(resolvePending(G, ctx, "Hungarians")).toBeUndefined();
    // Straight to resolution, never a meaningless prompt.
    expect(G.pending).toBeNull();
    expect(G.powers.AU.citizenship).not.toContain("Hungarians");
    expect(G.powers.AU.stability).toBe(3);
  });

  test("still auto-resolves a single rights-only candidate without an extra prompt", () => {
    const G = actionState("AU", 4);
    G.powers.AU.stability = 2;
    G.powers.AU.rights = ["Czechs"];
    G.powers.AU.citizenship = [];
    // Only Italians lack rights; Hungarians (rights) also lack citizenship, so make
    // citizenship candidates 0 by giving all rights-holders citizenship except Italians.
    G.powers.AU.rights = ["Czechs", "Poles", "Croats", "Serbians", "Romanians", "Slovaks", "Hungarians"];
    G.powers.AU.citizenship = [...G.powers.AU.rights];
    G.powers.AU.stability = 2;
    const ctx = playKaiserreich(G, []);
    // Both rights (Italians) and citizenship (none, 7 citizens) -> rights only with 1 candidate -> auto.
    expect(G.pending).toBeNull();
    expect(G.powers.AU.rights).toContain("Italians");
    expect(G.powers.AU.stability).toBe(3);
    void ctx;
  });
});

describe("reserved response plumbing: manual settlement clears stale reservation", () => {
  test("manually playing a reserved response removes its reservation flag", () => {
    const G = actionState("FR", 4);
    G.wtt = 4;
    G.flags.wttIncreasedTurn = G.turn;
    G.powers.FR.hand = ["IE-A105"];
    G.powers.FR.flags.reservedResponses = "IE-A105";
    const ctx = ctxFor("FR", [4], 4);
    expect(playResponseCard(G, ctx, "IE-A105")).toBeUndefined();
    expect(reservedResponseList(G.powers.FR.flags)).toEqual([]);
    expect(G.powers.FR.flags.reservedResponses).toBeUndefined();
  });
});

describe("card plumbing: H-GE-2 lock covers industrialize and CP chain", () => {
  const lockedResponse = (): ImperialElegyState => {
    const G = actionState("GE", 4);
    G.powers.GE.hand = ["IE-A023"];
    G.powers.GE.flags.cannotPlayThisImpulse = "IE-A023";
    return G;
  };

  test("a response locked by German General Staff cannot industrialize this impulse", () => {
    const G = lockedResponse();
    expect(industrialize(G, ctxFor("GE"), "IE-A023")).toBe(INVALID_MOVE);
    expect(G.powers.GE.hand).toContain("IE-A023");
    expect(G.powers.GE.industryCard).toBeNull();
  });

  test("a response locked by German General Staff cannot be played into the CP chain this impulse", () => {
    const G = lockedResponse();
    expect(cpChain(G, ctxFor("GE"), "IE-A023")).toBe(INVALID_MOVE);
    expect(G.powers.GE.hand).toContain("IE-A023");
    expect(G.powers.GE.cpChain).toEqual([]);
  });
});

describe("GW-08 Political Pressure: occupying an EMPTY enemy key", () => {
  const gwState = (): ImperialElegyState => {
    const G = actionState("FR", 4);
    const gw: GreatWarState = {
      active: true,
      turn: 2,
      order: ["FR", "GE"],
      belligerents: ["FR", "GE"],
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
    };
    G.gw = gw;
    G.powers.FR.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    return G;
  };

  test("a key still holding an enemy land unit does not satisfy the pressure", () => {
    const G = gwState();
    G.persistent.politicalPressure = "FR";
    G.persistent.politicalPressureTurn = 2;
    // FR shares a trench battle key with GE armies: key was enemy-occupied, but not empty.
    G.spaces.paris.control = "GE";
    G.spaces.paris.occupiedBy = null;
    G.spaces.paris.trench = true;
    placeUnit(G, "GE", "army", "paris", 2);
    G.powers.FR.flags[LAND_ATTACK_TURN_FLAG] = -1;
    expect(notePoliticalPressureOccupation(G, "FR", "paris")).toBe(false);
    expect(G.powers.FR.flags[LAND_ATTACK_TURN_FLAG]).toBe(-1);

    // Remove the defending unit (space now empty) -> occupation satisfies it.
    for (const id of [...G.spaces.paris.units]) {
      delete G.units[id];
    }
    G.spaces.paris.units = [];
    expect(notePoliticalPressureOccupation(G, "FR", "paris")).toBe(true);
    expect(G.powers.FR.flags[LAND_ATTACK_TURN_FLAG]).toBe(2);
  });

  test("winter penalty is not dodged by marching onto an occupied trench key", () => {
    const G = gwState();
    G.phase = "gwWinter";
    G.persistent.politicalPressure = "FR";
    G.persistent.politicalPressureTurn = 2;
    G.spaces.paris.control = "GE";
    G.spaces.paris.occupiedBy = null;
    G.spaces.paris.trench = true;
    placeUnit(G, "GE", "army", "paris", 2);
    // Ensure FR is still adjacent to an enemy army for winter's check.
    placeUnit(G, "GE", "army", "saxony", 2);
    G.powers.FR.flags[LAND_ATTACK_TURN_FLAG] = -1;
    const stab = G.powers.FR.stability;
    expect(notePoliticalPressureOccupation(G, "FR", "paris")).toBe(false);
    const res = resolveGwWinter(G, makeCtx([3], seat("GE")), {promptChoices: false});
    expect(res.ok).toBe(true);
    expect(res.politicalPressureLosses).toContain("FR");
    expect(G.powers.FR.stability).toBe(stab - 1);
  });
});

describe("GW-10 Exhaustion: activates at impulse end even when the cursor advances without gwPass", () => {
  test("advanceGwImpulse activates a queued mode (vp mode) once and deducts VP from fighters only", () => {
    const G = actionState("GE", 4);
    G.gw = {
      active: true,
      turn: 2,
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
      exhaustionPending: {mode: "vp", power: "GE", turn: 2},
    };
    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.turnIndex = 0;
    G.powers.GE.gwBudget = 2;
    G.powers.FR.gwBudget = 2;
    G.powers.GE.vp = 5;
    G.powers.FR.vp = 5;
    G.powers.UK.vp = 5;
    const res = advanceGwImpulse(G, ctxFor("GE"));
    expect(res.ok).toBe(true);
    expect(G.powers.GE.vp).toBe(4);
    expect(G.powers.FR.vp).toBe(4);
    expect(G.powers.UK.vp).toBe(5); // UK is neutral, not fighting in the GW
    expect(G.gw.exhaustionPending).toBeNull();
  });
});

describe("declareWar and card lifecycle sanity checks", () => {
  test("mandatory event card data drives cardById without mutating home pools on CP play", () => {
    const G = actionState("GE", 4);
    const card = cardById("IE-H-GE-1");
    expect(card.cp).toBe(3);
    G.powers.GE.hand = ["IE-H-GE-1"];
    G.powers.GE.selectedHomeCard = "IE-H-GE-1";
    expect(playCard(G, ctxFor("GE"), "IE-H-GE-1", "cp")).toBeUndefined();
    expect(G.powers.GE.homeCards).toContain("IE-H-GE-1");
    expect(G.discard).not.toContain("IE-H-GE-1");
  });

  test("unspent card CP from an action card cannot be partially spent on declareWar (errata 12.17)", () => {
    const G = actionState("GE", 4);
    G.wtt = 1;
    const four = "IE-A075"; // 4 CP event
    G.powers.GE.hand = [four];
    expect(playCard(G, ctxFor("GE"), four, "cp")).toBeUndefined();
    expect(G.impulseCardCp).toBe(4);
    expect(declareWar(G, ctxFor("GE"), "AU", "conquest", ["bohemia"], 2)).toBe(INVALID_MOVE);
  });
});
