/**
 * Card audit A042–A070 regression tests (cards-audit-42-70 slice).
 *
 * Covers:
 * - A066 Damn the Torpedoes: printed R badge (response card, not combat card).
 * - A053 Powder Keg (errata 53): rebel armies and WoI markers belong to a real
 *   minor nationality, never a phantom "Balkans" minor, and stage two cannot
 *   drop a second rebel into the first space.
 * - A052 Eastern Orthodoxy: Balkan minor alliance requires the minor power to
 *   control its namesake space (12.8), not merely non-player control.
 * - A056 Nationalism: victim with nothing to discard must lose stability without
 *   an empty discard prompt.
 * - A070 Papal Influence: five-minor-ally cap is respected at offer time.
 * - A068 The United States: Big Stick clears stale influence on the target.
 * - A064 Secret Treaty: stolen minor ally that already joined a war switches sides.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {applyWoiIndependence, resolveCardDecision} from "./engine/effects";
import {eventPlayability} from "./engine/playability";
import {createWarState} from "./engine/limitedWar";
import {playCard, playResponseCard, resolvePending} from "./moves";

const seat = (power: Power): string => String(POWERS.indexOf(power));

const makeCtx = (power: Power = "GE", dice: number[] = []): Ctx => {
  let index = 0;
  return {
    playerID: seat(power),
    random: {Die: (sides: number) => Math.min(sides, dice[Math.min(index++, dice.length - 1)] ?? 3)},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx("GE"));

const clearHands = (G: ImperialElegyState): void => {
  for (const power of POWERS) G.powers[power].hand = [];
};

const playEvent = (G: ImperialElegyState, cardId: string, power: Power = "GE", dice: number[] = []): Ctx => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.cpRemaining = 0;
  if (!G.powers[power].hand.includes(cardId)) G.powers[power].hand.push(cardId);
  const ctx = makeCtx(power, dice);
  expect(playCard(G, ctx, cardId as never, "event")).toBeUndefined();
  return ctx;
};

describe("A066 Damn the Torpedoes card type", () => {
  test("prints an R badge (response), stays battle-window only and is not playable from an impulse", () => {
    expect(cardById("IE-A066").type).toBe("response");
    const G = fresh();
    clearHands(G);
    G.powers.GE.hand = ["IE-A066"];
    expect(eventPlayability(G, "GE", "IE-A066")).toEqual({ok: false, reason: "battle-window"});
    expect(playResponseCard(G, makeCtx("GE"), "IE-A066")).not.toBeUndefined();
    expect(G.powers.GE.hand).toContain("IE-A066");
  });
});

describe("A053 Powder Keg (errata 53) rebels and WoI markers", () => {
  test("rebel armies belong to real minor powers rather than a phantom Balkans minor", () => {
    const G = fresh();
    clearHands(G);
    G.wtt = 0;
    const ctx = playEvent(G, "IE-A053", "GE");
    expect(G.pending?.kind).toBe("eventTargetSpace");

    expect(resolvePending(G, ctx, "serbia")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(G.pending?.options.map((o) => o.id)).not.toContain("serbia");
    expect(resolvePending(G, ctx, "bosnia-herzegovina")).toBeUndefined();
    expect(G.pending).toBeNull();

    const serbiaRebels = G.spaces.serbia.rebellion?.rebels ?? [];
    const bosniaRebels = G.spaces["bosnia-herzegovina"].rebellion?.rebels ?? [];
    expect(serbiaRebels).toHaveLength(1);
    expect(bosniaRebels).toHaveLength(1);
    expect(G.spaces.serbia.rebellion?.minor).toBe("Serbia");
    expect(G.spaces["bosnia-herzegovina"].rebellion?.minor).toBe("Bosnia");
    expect(G.units[serbiaRebels[0]].owner).toBe("REBEL:Serbia");
    expect(G.units[bosniaRebels[0]].owner).toBe("REBEL:Bosnia");

    // 20.8: when Serbia's WoI reaches independence, Serbian rebels stay and the
    // space goes to Serbia, never to a non-existent "Balkans" minor.
    applyWoiIndependence(G, ctx, "serbia", G.spaces.serbia.rebellion!.minor, "OT");
    expect(G.spaces.serbia.control).toBe("Serbia");
    expect(G.spaces.serbia.rebellion).toBeNull();
    expect(G.units[serbiaRebels[0]]?.space).toBe("serbia");
  });

  test("Macedonian rebels mature into a real minor with a proper home stamp", () => {
    const G = fresh();
    clearHands(G);
    G.wtt = 0;
    const ctx = playEvent(G, "IE-A053", "GE");
    expect(resolvePending(G, ctx, "macedonia")).toBeUndefined();
    const rebelIds = G.spaces.macedonia.rebellion?.rebels ?? [];
    const minor = G.spaces.macedonia.rebellion?.minor;
    expect(minor).toBeTruthy();
    expect(minor).not.toBe("Balkans");
    expect(rebelIds).toHaveLength(1);

    applyWoiIndependence(G, ctx, "macedonia", minor!, "OT");
    expect(G.spaces.macedonia.control).toBe(minor);
    expect(G.units[rebelIds[0]]?.space).toBe("macedonia");
    expect(G.spaces.macedonia.rebellion).toBeNull();
  });

  test("an illegal repeat of the first space on stage two places no second rebel there", () => {
    const G = fresh();
    clearHands(G);
    G.wtt = 0;
    const ctx = playEvent(G, "IE-A053", "GE");
    expect(resolvePending(G, ctx, "serbia")).toBeUndefined();
    const rebelsAfterFirst = [...(G.spaces.serbia.rebellion?.rebels ?? [])];
    expect(rebelsAfterFirst).toHaveLength(1);

    // Direct handler invocation with a stale first-space answer: must not place a
    // second rebel into serbia before rejecting it.
    resolveCardDecision(G, ctx, G.pending!, "serbia", {});
    expect(G.spaces.serbia.rebellion?.rebels).toEqual(rebelsAfterFirst);
    expect(G.spaces.serbia.rebellion?.rebels).toHaveLength(1);
  });
});

describe("A052 Eastern Orthodoxy minor alliance target", () => {
  test("does not offer a Balkan minor whose namesake space is under OT occupation", () => {
    const G = fresh();
    clearHands(G);
    G.spaces.serbia.control = "OT";
    G.spaces.bulgaria.control = "Serbia";
    G.spaces.greece.ally = "FR";
    G.spaces.greece.diplomacy = "FR";
    const ctx = playEvent(G, "IE-A052", "GE");
    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(G.pending?.power).toBe("RU");
    const ids = G.pending!.options.map((o) => o.id);
    expect(ids).toContain("greece");
    expect(ids).not.toContain("serbia");
    expect(ids).not.toContain("bulgaria");

    expect(resolvePending(G, makeCtx("RU"), "greece")).toBeUndefined();
    expect(G.spaces.greece.ally).toBe("RU");
    expect(G.spaces.greece.diplomacy).toBeNull();
    expect(G.spaces.serbia.ally).toBeNull();
  });

  test("still offers Serbia once the minor power controls its namesake space", () => {
    const G = fresh();
    clearHands(G);
    G.spaces.serbia.control = "Serbia";
    G.spaces.serbia.ally = "AU";
    const ctx = playEvent(G, "IE-A052", "GE");
    const ids = G.pending?.options.map((o) => o.id) ?? [];
    expect(ids).toContain("serbia");
    expect(ids).not.toContain("bulgaria");
    expect(resolvePending(G, makeCtx("RU"), "serbia")).toBeUndefined();
    expect(G.spaces.serbia.ally).toBe("RU");
  });
});

describe("A056 Nationalism empty-hand victim", () => {
  test("victim with no discardable card is forced to lose stability without a choice prompt", () => {
    const G = fresh();
    clearHands(G);
    // GE holds an event; RU controls Poland (a minority-nationality space for RU).
    G.powers.GE.hand = ["IE-A056"];
    G.spaces.poland.control = "RU";
    G.powers.RU.hand = [];
    const stabilityBefore = G.powers.RU.stability;

    const ctx = makeCtx("GE");
    expect(playCard(G, ctx, "IE-A056", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "opponent")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventTargetPower");
    expect(resolvePending(G, ctx, "RU")).toBeUndefined();

    expect(G.pending).toBeNull();
    expect(G.powers.RU.stability).toBe(stabilityBefore - 1);
    expect(G.powers.GE.stability).toBe(3);
  });

  test("a victim holding cards still gets the stability-or-discard choice", () => {
    const G = fresh();
    clearHands(G);
    G.powers.GE.hand = ["IE-A056"];
    G.spaces.poland.control = "RU";
    G.powers.RU.hand = ["IE-A050"];
    const stabilityBefore = G.powers.RU.stability;

    const ctx = makeCtx("GE");
    playCard(G, ctx, "IE-A056", "event");
    resolvePending(G, ctx, "opponent");
    expect(resolvePending(G, ctx, "RU")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.power).toBe("RU");
    expect(resolvePending(G, makeCtx("RU", [1]), "discard")).toBeUndefined();
    expect(G.powers.RU.stability).toBe(stabilityBefore);
    expect(G.powers.RU.hand).not.toContain("IE-A050");
  });
});

describe("A070 Papal Influence five-ally cap", () => {
  test("already allied with Rome at the 5-ally cap offers no ungainable minor and no bonus", () => {
    const G = fresh();
    clearHands(G);
    G.spaces.rome.ally = "FR";
    for (const id of ["belgium", "netherlands", "hanover", "saxony"]) {
      G.spaces[id as SpaceId].control = ({belgium: "Belgium", netherlands: "Netherlands", hanover: "Hanover", saxony: "Saxony"} as const)[id as "belgium"];
      G.spaces[id as SpaceId].ally = "FR";
    }
    const markersBefore = G.powers.FR.cardMarkers;
    const ctx = playEvent(G, "IE-A070", "FR");
    expect(G.pending).toBeNull();
    expect(G.powers.FR.cardMarkers).toBe(markersBefore);
    expect(G.log.some((entry) => entry.key === "minorAllyCapRefused")).toBe(false);
  });
});

describe("A068 The United States Big Stick influence cleanup", () => {
  test("replaces stale influence and diplomacy markers in Mexico", () => {
    const G = fresh();
    clearHands(G);
    G.powers.GE.hand = ["IE-A068"];
    G.spaces.mexico.influence = "UK";
    G.spaces.mexico.diplomacy = "FR";
    const ctx = makeCtx("GE");
    expect(playCard(G, ctx, "IE-A068", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, ctx, "marker:mexico")).toBeUndefined();
    expect(G.spaces.mexico.control).toBe("United States");
    expect(G.spaces.mexico.influence).toBeNull();
    expect(G.spaces.mexico.diplomacy).toBeNull();
    expect(G.cpRemaining).toBe(3);
  });
});

describe("A064 Secret Treaty minor switching sides mid-alliance-step", () => {
  test("a minor already committed to the defender moves to the thief's side", () => {
    const G = fresh();
    clearHands(G);
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
    G.war.status = "alliance";
    G.war.defenderMinors = ["Saxony"];
    G.spaces.saxony.ally = "AU";
    G.powers.GE.hand = ["IE-A064"];

    const ctx = makeCtx("GE");
    expect(playResponseCard(G, ctx, "IE-A064")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(resolvePending(G, ctx, "saxony")).toBeUndefined();

    expect(G.spaces.saxony.ally).toBe("GE");
    expect(G.war.defenderMinors).not.toContain("Saxony");
    expect(G.war.attackerMinors).toContain("Saxony");
  });
});
