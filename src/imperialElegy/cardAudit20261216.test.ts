/**
 * Regression tests for the 2026-12-16 card audit:
 * - 33.4 AU Unstable Situation rolls inside card resolutions (A035, A048, A056)
 *   and its discarded mandatory event triggers under 9.1.4 (and not for A105).
 * - A048 resolves the Dual Monarchy grant before the printed stability loss.
 * - A032 keeps the CSA winner's permanent +1 colonial key across recomputes.
 * - A031/A025 recompute keys after changing control.
 * - A036/A038 finish cleanly when no Qing China space is available.
 * - A110's reserve bonus is visible to the shared recruitment limits.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {SPACES} from "./constant/spaces";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit, resolveAmericanCivilWarEndPhase, resolveCard} from "./engine/effects";
import {cardById} from "./engine/deck";
import {recomputeTracks} from "./engine/rules";
import {canRecruitIn, recruitmentLimits} from "./engine/characteristics";
import {reserveAllowance} from "./engine/economy";
import {playCard, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (sides: number) => Math.min(sides, dice[Math.min(index++, dice.length - 1)] ?? 3)},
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
const ctxFor = (power: Power, dice: number[] = []): Ctx => makeCtx(dice, seat(power));
const beginAction = (G: ImperialElegyState, power: Power): void => {
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
};

const playEvent = (G: ImperialElegyState, cardId: string, power: Power, dice: number[] = []): Ctx => {
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  if (G.powers[power].selectedHomeCard === cardId) G.powers[power].selectedHomeCard = null;
  if (!G.powers[power].hand.includes(cardId)) G.powers[power].hand.push(cardId);
  const ctx = ctxFor(power, dice);
  expect(playCard(G, ctx, cardId, "event")).toBeUndefined();
  return ctx;
};

describe("AU Unstable Situation during card resolutions (33.4)", () => {
  test("A035 Sick Man of Europe's AU stability loss opens Unstable Situation and finishes the impulse after AU answers", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.powers.AU.stability = 4;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A018"];
    G.deck = G.deck.filter((id) => id !== "IE-A018");
    G.powers.GE.hand = ["IE-A035"];
    G.deck = G.deck.filter((id) => id !== "IE-A035");
    G.powers.UK.hand = ["IE-A019"];
    G.deck = G.deck.filter((id) => id !== "IE-A019");
    const ge = playEvent(G, "IE-A035", "GE", [1, 1, 1]);

    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.pending?.power).toBe("AU");
    expect(G.powers.AU.stability).toBe(3);
    expect(G.pending?.context?.eligible).toEqual(["IE-A018"]);

    const au = ctxFor("AU", [1]);
    expect(resolvePending(G, au, "discard")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.powers.AU.hand).toEqual([]);
    expect(G.discard).toContain("IE-A018");
    expect(G.discard).toContain("IE-A035");
    expect(G.activePower).toBe("UK");
    expect(au).toBeDefined();
    expect(ge).toBeDefined();
  });

  test("A056 Nationalism targeting AU preserves the Unstable Situation choice when AU chooses stability", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.powers.AU.stability = 4;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A018"];
    G.deck = G.deck.filter((id) => id !== "IE-A018");
    G.powers.GE.hand = ["IE-A056"];
    G.deck = G.deck.filter((id) => id !== "IE-A056");
    const ge = playEvent(G, "IE-A056", "GE", [1]);

    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toEqual(["opponent", "self"]);
    expect(resolvePending(G, ge, "opponent")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventTargetPower");
    expect(G.pending?.options.map((o) => o.id)).toContain("AU");
    const au = ctxFor("AU", [1]);
    expect(resolvePending(G, ge, "AU")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.power).toBe("AU");

    expect(resolvePending(G, au, "stability")).toBeUndefined();
    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.pending?.power).toBe("AU");
    expect(G.powers.AU.stability).toBe(3);
    expect(G.powers.AU.hand).toEqual(["IE-A018"]);

    expect(resolvePending(G, au, "discard")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.powers.AU.hand).toEqual([]);
    expect(G.discard).toContain("IE-A018");
    expect(G.discard).toContain("IE-A056");
  });

  test("A048 only grants rights when the Dual Monarchy option is taken, without the -1 stability cost", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.stability = 4;
    G.powers.AU.rights = ["Czechs"];
    G.powers.AU.hand = ["IE-A018"];
    G.deck = G.deck.filter((id) => id !== "IE-A018");
    G.powers.AU.hand.push("IE-A048");
    G.deck = G.deck.filter((id) => id !== "IE-A048");
    beginAction(G, "AU");
    const au = ctxFor("AU", [1, 1, 1]);
    expect(playCard(G, au, "IE-A048", "event")).toBeUndefined();

    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.power).toBe("AU");
    expect(G.pending?.options.map((o) => o.id)).toEqual(["rights", "citizenship", "stability"]);
    expect(G.powers.AU.stability).toBe(4);

    expect(resolvePending(G, au, "rights")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toContain("Italians");

    const before = G.powers.AU.rights.length;
    expect(resolvePending(G, au, "Italians")).toBeUndefined();
    expect(G.powers.AU.rights.length).toBe(before + 1);
    expect(G.powers.AU.stability).toBe(4);
    expect(G.pending).toBeNull();
    expect(G.powers.AU.hand).toEqual(["IE-A018"]);
    expect(G.discard).toContain("IE-A048");
  });

  test("A048 the grey option lowers AU stability without granting any nationality rights", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.stability = 4;
    G.powers.AU.rights = ["Czechs"];
    G.powers.AU.hand = ["IE-A018", "IE-A048"];
    G.deck = G.deck.filter((id) => id !== "IE-A018" && id !== "IE-A048");
    beginAction(G, "AU");
    const au = ctxFor("AU", [1]);
    expect(playCard(G, au, "IE-A048", "event")).toBeUndefined();
    expect(resolvePending(G, au, "stability")).toBeUndefined();
    // The selected alternative is claiming a choice on the card: the engine
    // immediately applies the -1 stability effect and opens AU's Unstable
    // Situation check, not an extra "rights" grant.
    expect(G.powers.AU.stability).toBe(3);
    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.powers.AU.rights).toEqual(["Czechs"]);
    expect(resolvePending(G, au, "discard")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.powers.AU.stability).toBe(3);
  });

  test("Unstable Situation's discarded mandatory event triggers (9.1.4)", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.powers.AU.stability = 4;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A101", "IE-A018"];
    G.deck = G.deck.filter((id) => id !== "IE-A101" && id !== "IE-A018");
    G.wtt = 1;
    const au = ctxFor("AU", [1]);
    // Drive the real choice through a card's stability loss so the pending stack is exercised.
    G.powers.AU.hand.push("IE-A048");
    G.deck = G.deck.filter((id) => id !== "IE-A048");
    G.persistent.dualMonarchyPlayed = false;
    beginAction(G, "AU");
    expect(playCard(G, au, "IE-A048", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("auUnstable");

    // First eligible in hand order is the mandatory A101 The Black Hand (+1 WTT).
    expect(resolvePending(G, au, "discard")).toBeUndefined();
    expect(G.discard).toContain("IE-A101");
    expect(G.wtt).toBe(2);
    expect(G.log.some((entry) => entry.key === "cardPlayed" || entry.key === "auUnstable")).toBe(true);
  });

  test("a discarded A105 mandatory response does not trigger its event (9.1.4/9.1.5)", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.powers.AU.stability = 4;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A105"];
    G.deck = G.deck.filter((id) => id !== "IE-A105");
    G.wtt = 1;
    // A048 without Dual Monarchy: stability loss only, then A105 is the sole eligible discard.
    G.powers.AU.hand.push("IE-A048");
    G.deck = G.deck.filter((id) => id !== "IE-A048");
    const deckBefore = G.deck.length;
    beginAction(G, "AU");
    const au = ctxFor("AU", [1]);
    expect(playCard(G, au, "IE-A048", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("auUnstable");
    expect(resolvePending(G, au, "discard")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.discard).toContain("IE-A105");
    expect(G.wtt).toBe(1);
    expect(G.deck.length).toBe(deckBefore);
    expect(G.log.some((entry) => entry.key === "impulsiveRuler")).toBe(false);
  });
});

describe("card audit round 2026-12-16: control recomputes and edge cases", () => {
  test("A032's permanent +1 CSA colonial key survives recomputeTracks", () => {
    const G = fresh();
    G.persistent.acw = true;
    placeUnit(G, "UK", "army", "the-south", 2);
    placeUnit(G, "UK", "army", "the-south", 2);
    placeUnit(G, "FR", "army", "the-south", 2);
    const result = resolveAmericanCivilWarEndPhase(G, makeCtx([6]));
    expect(result?.independent).toBe(true);
    expect(G.persistent.csaColonialWinner).toBe("UK");
    const withBonus = G.powers.UK.colonialKeys;
    expect(withBonus).toBeGreaterThan(0);
    recomputeTracks(G);
    expect(G.powers.UK.colonialKeys).toBe(withBonus);
  });

  test("A031 Graveyard of Empires recomputes keys when it removes the marker", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.spaces.afghanistan.control = "RU";
    G.spaces.afghanistan.influence = null;
    recomputeTracks(G);
    const keysBefore = G.powers.RU.territorialKeys;
    const markersBefore = G.powers.RU.cardMarkers;
    G.powers.GE.hand.push("IE-A031");
    beginAction(G, "GE");
    expect(playCard(G, ctxFor("GE"), "IE-A031", "event")).toBeUndefined();
    expect(G.spaces.afghanistan.control).toBeNull();
    expect(G.powers.RU.cardMarkers).toBe(markersBefore - 1);
    expect(G.powers.RU.territorialKeys).toBe(keysBefore - 1);
  });

  test("A025 Divide and Conquer's Egyptian special recomputes Ottoman keys", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.spaces.egypt.control = "Egypt";
    G.spaces.egypt.diplomacy = "FR";
    G.spaces.egypt.ally = null;
    G.spaces.sinai.control = "Egypt";
    G.spaces["great-sand-sea"].control = "Egypt";
    recomputeTracks(G);
    const arabBefore = G.powers.OT.arabKeys;
    G.powers.FR.hand.push("IE-A025");
    const fr = playEvent(G, "IE-A025", "FR", [3, 3]);
    expect(G.pending?.options.map((o) => o.id)).toContain("egypt");
    expect(resolvePending(G, fr, "egypt")).toBeUndefined();
    expect(G.spaces.egypt.control).toBe("OT");
    expect(G.powers.OT.arabKeys).toBe(arabBefore + 1);
  });

  test("A036 Rebellions in China resolves without stalling when no Qing China space exists", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    for (const def of Object.values(SPACES)) {
      if (def.minorHome === "Qing China" && G.spaces[def.id]) G.spaces[def.id].control = null;
    }
    G.powers.GE.unified = true;
    G.powers.GE.hand.push("IE-A036");
    beginAction(G, "GE");
    expect(playCard(G, ctxFor("GE"), "IE-A036", "event")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.flags.pendingCard).toBeUndefined();
    expect(G.resolvingCard).toBeNull();
    expect(G.discard).toContain("IE-A036");
  });

  test("A038 Second Opium War resolves without stalling when no Qing China space exists", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    for (const def of Object.values(SPACES)) {
      if (def.minorHome === "Qing China" && G.spaces[def.id]) G.spaces[def.id].control = null;
    }
    G.powers.GE.hand.push("IE-A038");
    beginAction(G, "GE");
    expect(playCard(G, ctxFor("GE"), "IE-A038", "event")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.flags.pendingCard).toBeUndefined();
    expect(G.resolvingCard).toBeNull();
    expect(G.removed).toContain("IE-A038");
  });

  test("A110 Extreme Militarism's +1 reserve limit is visible to recruitmentLimits and canRecruitIn", () => {
    const G = fresh();
    G.powers.GE.flags.reserveLimitBonus = 1;
    const allowance = reserveAllowance(G, "GE");
    const limits = recruitmentLimits(G, "GE");
    expect(limits.reserveLimit).toBe(allowance);
    G.powers.GE.reserves = Array.from({length: allowance - 1}, () => "dummy");
    expect(canRecruitIn(G, "GE", null, "reserveArmy").allowed).toBe(true);
    G.powers.GE.reserves = Array.from({length: allowance}, () => "dummy");
    expect(canRecruitIn(G, "GE", null, "reserveArmy").allowed).toBe(false);
  });
});

describe("card audit round 2026-12-16: remaining event defects", () => {
  test("A070 Papal Influence still resolves its alliance when Italy is dominated; only the +1 marker bonus is blocked", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    // FR controls/dominates four Italian keys while keeping Tuscany as a minor ally.
    G.spaces.lombardy.control = "FR";
    G.spaces.piedmont.control = "FR";
    G.spaces.naples.control = "FR";
    G.spaces.tuscany.control = "Tuscany";
    G.spaces.tuscany.ally = "FR";
    G.spaces.rome.control = "Papal States";
    G.spaces.rome.ally = "FR";
    G.powers.FR.cardMarkers = 0;
    const fr = playEvent(G, "IE-A070", "FR");
    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(G.pending?.power).toBe("FR");
    expect(G.pending?.options.map((o) => o.id)).toContain("tuscany");
    expect(resolvePending(G, fr, "tuscany")).toBeUndefined();
    expect(G.pending).toBeNull();
    // The event resolved (alliance re-affirmed) but the dominated flashpoint blocks the marker.
    expect(G.spaces.tuscany.ally).toBe("FR");
    expect(G.powers.FR.cardMarkers).toBe(0);
  });

  test("A057 Impregnable cannot stack on an existing fort and enforces the three-fort cap", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.spaces.berlin.fort = {power: "GE", level: 1};
    const ge = playEvent(G, "IE-A057", "GE");
    expect(G.pending?.kind).toBe("eventTargetSpace");
    const ids = G.pending?.options.map((o) => o.id) ?? [];
    expect(ids).not.toContain("berlin");
    expect(ids).toContain("westphalia");
    expect(resolvePending(G, ge, "westphalia")).toBeUndefined();
    expect(G.spaces.westphalia.fort).toEqual({power: "GE", level: 3});
    expect(G.spaces.berlin.fort).toEqual({power: "GE", level: 1});

    const capped = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    capped.spaces.berlin.fort = {power: "GE", level: 1};
    capped.spaces.silesia.fort = {power: "GE", level: 1};
    capped.spaces.pomerania.fort = {power: "GE", level: 1};
    beginAction(capped, "GE");
    capped.powers.GE.hand.push("IE-A057");
    expect(playCard(capped, ctxFor("GE"), "IE-A057", "event")).toBeUndefined();
    expect(capped.pending).toBeNull();
    expect(capped.spaces.westphalia.fort).toBeNull();
    expect(capped.log.some((entry) => entry.key === "noLegalTarget")).toBe(true);
  });

  test("A052 Eastern Orthodoxy does not treat Independent Macedonia as a Balkan minor power", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.spaces.macedonia.control = "Independent";
    G.spaces.greece.control = "Greece";
    G.spaces.greece.ally = null;
    G.spaces.greece.diplomacy = null;
    playEvent(G, "IE-A052", "GE");
    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(G.pending?.power).toBe("RU");
    const ids = G.pending?.options.map((o) => o.id) ?? [];
    expect(ids).not.toContain("macedonia");
    expect(ids).toContain("greece");
  });

  test("A054 Failed Reforms lets the Ottoman player choose which two full-strength armies flip", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    G.pending = null;
    G.battle = null;
    for (const unit of Object.values(G.units)) {
      if (unit.owner === "OT" && unit.kind === "army") removeUnit(G, unit.id);
    }
    const a = placeUnit(G, "OT", "army", "istanbul", 2);
    const b = placeUnit(G, "OT", "army", "ankara", 2);
    const c = placeUnit(G, "OT", "army", "baghdad", 2);
    const handBefore = G.powers.GE.hand.length;
    expect(resolveCard(G, ctxFor("GE"), "GE", cardById("IE-A054"))).toBe(false);
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.power).toBe("OT");
    expect(G.pending?.options.map((o) => o.id).sort()).toEqual([a.id, b.id, c.id].sort());
    expect(resolvePending(G, ctxFor("OT"), a.id)).toBeUndefined();
    // Three candidates means a second choice remains; the chosen army is already reduced.
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.power).toBe("OT");
    expect(G.pending?.options.map((o) => o.id).sort()).toEqual([b.id, c.id].sort());
    expect(G.units[a.id].steps).toBe(1);
    expect(resolvePending(G, ctxFor("OT"), b.id)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.units[a.id].steps).toBe(1);
    expect(G.units[b.id].steps).toBe(1);
    expect(G.units[c.id].steps).toBe(2);
    expect(G.powers.GE.hand.length).toBe(handBefore + 1);
  });

  test("A049 South German Confederation clears the extinct Bavaria minor's ally marker", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.bavaria.ally = "AU";
    G.spaces.bavaria.diplomacy = "FR";
    placeUnit(G, "Bavaria", "army", "bavaria", 2);
    playEvent(G, "IE-A049", "AU");
    expect(G.spaces.bavaria.control).toBe("AU");
    expect(G.spaces.bavaria.homeOverride).toBe("AU");
    expect(G.spaces.bavaria.ally).toBeNull();
    expect(G.spaces.bavaria.diplomacy).toBeNull();
    expect(Object.values(G.units).some((unit) => unit.owner === "Bavaria")).toBe(false);
  });

  test("A068 The United States displaces other players' units but not a minor power's own army", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].hand = [];
    const mexican = placeUnit(G, "Mexico", "army", "mexico", 2);
    const french = placeUnit(G, "FR", "army", "mexico", 2);
    const ge = playEvent(G, "IE-A068", "GE");
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, ge, "marker:mexico")).toBeUndefined();
    expect(G.spaces.mexico.control).toBe("United States");
    expect(G.spaces.mexico.units).toContain(mexican.id);
    expect(G.units[mexican.id]).toBeDefined();
    expect(G.spaces.mexico.units).not.toContain(french.id);
  });

  test("A056 Nationalism still gains the actor +1 stability when no minority-nationality target exists", () => {
    const G = fresh();
    for (const power of POWERS) {
      if (power !== "GE") G.powers[power].eliminated = true;
    }
    G.powers.GE.stability = 2;
    G.powers.GE.hand = ["IE-A056"];
    beginAction(G, "GE");
    expect(playCard(G, ctxFor("GE"), "IE-A056", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toEqual(["opponent", "self"]);
    expect(resolvePending(G, ctxFor("GE"), "self")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.powers.GE.stability).toBe(3);
    expect(G.log.some((entry) => entry.key === "noLegalTarget")).toBe(false);
  });
});
