/**
 * Card audit group 3 (A071–A112) regression tests.
 *
 * Covers the confirmed rules bugs fixed in this pass plus spot checks for
 * cards whose printed clauses had no coverage regressions elsewhere.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {CARDS} from "./constant/cards.data";
import {SPACES, neighboursOf, isNavalBox} from "./constant/spaces";
import {playCard, resolvePending, redeploy, saveCard} from "./moves";
import {placeNonPlayerCounter, placeUnit, removeUnit, sweepBoxerDisplacement} from "./engine/effects";
import {effectiveKeyType, keyTypeForPower} from "./engine/rules";
import {eventPlayability} from "./engine/playability";
import {manpowerExcess} from "./engine/endPhase";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => {
        const raw = dice[index++];
        return raw === undefined ? 3 : Math.min(sides, Math.max(1, raw));
      },
      Number: () => 0,
      Shuffle: (a: unknown[]) => a,
    },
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

const seatOf = (power: Power): string => String(POWERS.indexOf(power));
const ctxFor = (power: Power, dice: number[] = []): Ctx => makeCtx(dice, seatOf(power));

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  for (const power of POWERS) G.powers[power].hand = [];
  return G;
};

const optionIds = (G: ImperialElegyState): string[] => (G.pending?.options ?? []).map((o) => o.id);

const actionCardWithCp = (cp: number, exclude: readonly string[] = []): string => {
  const card = CARDS.actions.find(
    (entry) => entry.cp === cp && entry.type === "event" && entry.kind === "action" && !exclude.includes(entry.id),
  );
  if (!card) throw new Error(`no event card with CP ${cp}`);
  return card.id;
};

const playEvent = (G: ImperialElegyState, cardId: string, power: Power, dice: number[] = []): Ctx => {
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.wtt = 0;
  if (!G.powers[power].hand.includes(cardId)) G.powers[power].hand.push(cardId);
  const ctx = ctxFor(power, dice);
  expect(playCard(G, ctx, cardId, "event")).toBeUndefined();
  return ctx;
};

describe("A071 Urabi Revolt", () => {
  test("an Ottoman win clears a stale UK/FR colonial home override from a prior resolution", () => {
    const G = fresh();
    G.spaces.egypt.homeOverride = "UK";
    G.spaces.egypt.keyTypeOverride = "colonial";
    G.persistent.egyptColonialHome = "UK";
    G.spaces.egypt.control = "Egypt";
    G.spaces.egypt.diplomacy = "OT";
    // UK and FR have no playable cards (both empty-handed); OT bids a card.
    const otCard = actionCardWithCp(1);
    G.powers.UK.hand = [];
    G.powers.FR.hand = [];
    G.powers.OT.hand = [otCard];

    playEvent(G, "IE-A071", "GE");
    expect(G.pending?.power).toBe("OT");
    resolvePending(G, ctxFor("OT", [5]), `card:${otCard}`);

    expect(G.pending).toBeNull();
    expect(G.spaces.egypt.control).toBe("OT");
    expect(G.spaces.egypt.homeOverride).toBeUndefined();
    expect(G.spaces.egypt.keyTypeOverride).toBeUndefined();
    expect(effectiveKeyType(G, "egypt")).toBe("territorial");
    expect(G.removed).toContain("IE-A071");
  });
});

describe("A079 Loose Grip", () => {
  test("footer gates Germany until unification and excludes AU, RU, OT", () => {
    const G = fresh();
    G.spaces.tunisia.control = "OT";
    expect(eventPlayability(G, "UK", "IE-A079").ok).toBe(true);
    expect(eventPlayability(G, "FR", "IE-A079").ok).toBe(true);
    expect(eventPlayability(G, "GE", "IE-A079")).toEqual({ok: false, reason: "germany-unified"});
    G.powers.GE.unified = true;
    expect(eventPlayability(G, "GE", "IE-A079").ok).toBe(true);
    for (const p of ["AU", "RU", "OT"] as Power[]) {
      expect(eventPlayability(G, p, "IE-A079").ok).toBe(false);
    }
  });
});

describe("A081 Conquest of Central Asia", () => {
  test("sets a Russian home space and places a reserve army from the 4.2 pool", () => {
    const G = fresh();
    G.spaces["central-asia"].control = "RU";
    playEvent(G, "IE-A081", "RU");
    expect(G.pending).toBeNull();
    expect(G.spaces["central-asia"].homeOverride).toBe("RU");
    const reserve = Object.values(G.units).find((u) => u.owner === "RU" && u.kind === "reserveArmy" && u.space === "central-asia");
    expect(reserve?.steps).toBe(2);
  });

  test("4.2: an exhausted reserve counter pool skips the placement without over-placing", () => {
    const G = fresh();
    G.spaces["central-asia"].control = "RU";
    for (let i = 0; i < 11; i += 1) placeUnit(G, "RU", "reserveArmy", "moscow", 2);
    playEvent(G, "IE-A081", "RU");
    const inCentralAsia = Object.values(G.units).filter(
      (u) => u.owner === "RU" && u.kind === "reserveArmy" && u.space === "central-asia",
    );
    expect(inCentralAsia).toHaveLength(0);
    expect(G.persistent.russianAsiaReserve).toBe(true);
  });
});

describe("A087 Mahdist War", () => {
  test("reduces an existing pacification marker to minimum 0 and gives the marker holder -1 card marker", () => {
    const G = fresh();
    const space = Object.values(SPACES).find(
      (s) => s.region === "africa" && !isNavalBox(s.id) && s.submap === "africa",
    )!;
    G.spaces[space.id].control = null;
    G.spaces[space.id].influence = "FR";
    G.spaces[space.id].pacification = 0;
    G.spaces[space.id].pacificationMarker = true;
    const markersBefore = G.powers.FR.cardMarkers;

    playEvent(G, "IE-A087", "FR");
    expect(optionIds(G)).toContain(space.id);
    resolvePending(G, ctxFor("FR"), space.id);
    expect(G.spaces[space.id].pacification).toBe(0);
    expect(G.spaces[space.id].pacificationMarker).toBe(true);
    expect(G.powers.FR.cardMarkers).toBe(markersBefore - 1);
    const mahdi = Object.values(G.units).find((u) => u.owner === "REBEL:Mahdi");
    expect(mahdi?.steps).toBe(1);
    expect(mahdi?.space).toBe(space.id);
  });
});

describe("A094 The Boxer Rebellion", () => {
  const stageBoxersWithForeignUnits = (): ImperialElegyState => {
    const G = fresh();
    G.spaces.shanghai.control = "GE";
    G.spaces["shandong-peninsula"].control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    playEvent(G, "IE-A094", "GE");
    expect(G.pending).toBeNull();
    placeUnit(G, "FR", "army", "shanghai", 2);
    placeUnit(G, "GE", "army", "shanghai", 2);
    return G;
  };

  test("eliminating a Boxer during an unresolved battle defers displacement until the battle settles", () => {
    const G = stageBoxersWithForeignUnits();
    const boxer = Object.values(G.units).find((u) => u.owner === "REBEL:Boxer" && u.space === "shanghai")!;

    G.battle = {attacker: "FR", defender: "GE", to: "shanghai", from: "shandong-peninsula"} as never;
    removeUnit(G, boxer.id);
    expect(Object.values(G.units).some((u) => u.owner === "FR" && u.space === "shanghai")).toBe(true);
    expect(G.flags.boxerDisplaceSpaces).toBe("shanghai");

    G.battle = null;
    sweepBoxerDisplacement(G);
    expect(Object.values(G.units).some((u) => u.owner === "FR" && u.space === "shanghai")).toBe(false);
    expect(Object.values(G.units).some((u) => u.owner === "GE" && u.space === "shanghai")).toBe(true);
    expect(G.flags.boxerDisplaceSpaces).toBeUndefined();
  });

  test("all player units can enter spaces containing Boxer armies even without control or influence", () => {
    const G = fresh();
    const target = neighboursOf("shandong-peninsula").find(
      (id) => SPACES[id] && SPACES[id].submap !== "naval" && !isNavalBox(id) && (SPACES[id].ports?.length ?? 0) === 0,
    )!;
    G.spaces["shandong-peninsula"].control = "GE";
    G.spaces[target].control = "Qing China";
    G.spaces[target].influence = null;
    placeNonPlayerCounter(G, "REBEL:Boxer", "rebelArmy", target, 1);

    const army = placeUnit(G, "GE", "army", "shandong-peninsula", 2);
    G.activePower = "GE";
    G.phase = "action";
    G.cpRemaining = 3;

    expect(redeploy(G, ctxFor("GE"), army.id, target)).toBeUndefined();
    expect(G.units[army.id].space).toBe(target);
  });

  test("control marker in Qing China costs -1 card marker until the last Boxer is eliminated", () => {
    // Case 1: only the minor holds Qing China markers -> no Boxer lands, no penalty.
    const minorOnly = fresh();
    const beforeMinor = minorOnly.powers.UK.persistentCardMarkers;
    playEvent(minorOnly, "IE-A094", "FR");
    expect(minorOnly.powers.UK.persistentCardMarkers).toBe(beforeMinor);
    expect(Object.values(minorOnly.units).some((u) => u.owner === "REBEL:Boxer")).toBe(false);

    // Case 2: a player holds a Qing China control marker.
    const G = fresh();
    G.spaces.shanghai.control = "UK";
    const before = G.powers.UK.persistentCardMarkers;
    playEvent(G, "IE-A094", "FR");
    expect(G.powers.UK.persistentCardMarkers).toBe(before - 1);
    for (const unit of Object.values(G.units).filter((u) => u.owner === "REBEL:Boxer")) {
      removeUnit(G, unit.id);
    }
    expect(G.powers.UK.persistentCardMarkers).toBe(before);
  });
});

describe("A095 Death of Franz Joseph and A112 Franz Ferdinand", () => {
  test("A095 sets franzJosephDead, grants automatic full citizenship, and unlocks A112", () => {
    const G = fresh();
    expect(eventPlayability(G, "AU", "IE-A112")).toEqual({ok: false, reason: "franz-joseph"});

    G.powers.AU.rights = ["Czechs"];
    playEvent(G, "IE-A095", "AU");
    expect(G.persistent.franzJosephDead).toBe(true);
    expect(eventPlayability(G, "AU", "IE-A112").ok).toBe(true);
    while (G.pending !== null) {
      const opts = optionIds(G);
      const choice = opts.includes("citizenship") && opts.includes("rights") ? "citizenship" : opts.includes("Czechs") ? "Czechs" : opts[0];
      resolvePending(G, ctxFor(G.pending.power), choice);
    }
    expect(G.powers.AU.citizenship).toContain("Czechs");

    // A112 also resolves cleanly while A95's persistent gate is live.
    G.powers.AU.rights.push("Poles");
    playEvent(G, "IE-A112", "FR");
    while (G.pending !== null) {
      const opts = optionIds(G);
      const choice = opts.includes("citizenship") && opts.includes("rights") ? "citizenship" : opts.includes("Poles") ? "Poles" : opts[0];
      resolvePending(G, ctxFor(G.pending.power), choice);
    }
    expect(G.powers.AU.citizenship).toContain("Poles");
  });
});

describe("A096 Empire of the Sun", () => {
  test("eliminates and applies DRM for defending fleets in adjacent naval boxes (not just Pacific)", () => {
    const G = fresh();
    G.persistent.meiji = true;
    G.spaces.korea.control = "RU";
    G.spaces.korea.influence = null;
    const scPacific = placeUnit(G, "RU", "squadron", "south-central-pacific", 2);
    const indianOcean = placeUnit(G, "RU", "squadron", "indian-ocean", 2);
    const farAway = placeUnit(G, "RU", "squadron", "north-atlantic", 2);
    G.powers.RU.hand = [];
    const stabilityBefore = G.powers.RU.stability;

    playEvent(G, "IE-A096", "GE");
    expect(G.pending?.kind).toBe("eventChoice");
    resolvePending(G, ctxFor("GE", [5]), "korea");
    expect(G.pending).toBeNull();
    expect(G.spaces.korea.control).toBe("Japan");
    expect(G.units[scPacific.id]).toBeUndefined();
    expect(G.units[indianOcean.id]).toBeUndefined();
    expect(G.units[farAway.id]).toBeDefined();
    expect(G.powers.RU.stability).toBe(stabilityBefore - 1);
  });

  test("errata: playable when Japan's own marker holds Japan, blocked when another player holds Japan", () => {
    const G = fresh();
    G.persistent.meiji = true;
    G.spaces.japan.control = "Japan";
    expect(eventPlayability(G, "GE", "IE-A096").ok).toBe(true);
    G.spaces.japan.control = "UK";
    expect(eventPlayability(G, "GE", "IE-A096")).toEqual({ok: false, reason: "japan-controlled"});
  });
});

describe("A099 Dreadnought and A108 High Seas Fleet", () => {
  test("unlocks dreadnought construction for all players even when the placer has no friendly European port", () => {
    const G = fresh();
    for (const space of Object.values(SPACES)) {
      if (space.region !== "europe" || (space.ports?.length ?? 0) === 0) continue;
      G.spaces[space.id].control = "UK";
      G.spaces[space.id].occupiedBy = null;
      G.spaces[space.id].ally = null;
    }
    expect(G.persistent.dreadnoughts).not.toBe(true);
    playEvent(G, "IE-A099", "GE");
    expect(G.pending).toBeNull();
    expect(G.persistent.dreadnoughts).toBe(true);
    expect(eventPlayability(G, "GE", "IE-A108").ok).toBe(true);
  });

  test("first card of the turn grants two dreadnoughts, and High Seas Fleet gifts a non-British player", () => {
    const G = fresh();
    G.powers.GE.hand = ["IE-A099"];
    G.activePower = "GE";
    G.phase = "action";
    G.cpRemaining = 0;
    expect(playCard(G, ctxFor("GE"), "IE-A099", "event")).toBeUndefined();
    const port = optionIds(G)[0];
    expect(port).toBeDefined();
    resolvePending(G, ctxFor("GE"), port);
    expect(Object.values(G.units).filter((u) => u.owner === "GE" && u.kind === "dreadnought" && u.space === port)).toHaveLength(2);

    G.powers.RU.hand = ["IE-A108"];
    G.activePower = "RU";
    G.cpRemaining = 0;
    G.pending = null;
    G.powers.RU.flags.firstCardThisTurn = false;
    expect(playCard(G, ctxFor("RU"), "IE-A108", "event")).toBeUndefined();
    // GE already received 2 dreadnoughts above (filling its 2-dreadnought limit),
    // so it is rightly excluded by 4.2; FR is a valid non-British recipient.
    expect(optionIds(G)).not.toContain("UK");
    expect(optionIds(G)).not.toContain("GE");
    expect(optionIds(G)).toContain("FR");
    const frDreadBefore = Object.values(G.units).filter((u) => u.owner === "FR" && u.kind === "dreadnought").length;
    resolvePending(G, ctxFor("RU"), "FR");
    expect(G.pending?.power).toBe("RU");
    const frPort = optionIds(G)[0];
    resolvePending(G, ctxFor("RU"), frPort);
    expect(G.pending).toBeNull();
    expect(Object.values(G.units).filter((u) => u.owner === "FR" && u.kind === "dreadnought")).toHaveLength(frDreadBefore + 1);
  });
});

describe("A102 Moroccan Crisis", () => {
  test("UK aid options name which side each card helps", () => {
    const G = fresh();
    G.spaces.morocco.control = "FR";
    const geCard = actionCardWithCp(1);
    G.powers.GE.hand = [geCard];
    G.powers.FR.hand = [];
    const ukCard = actionCardWithCp(2, [geCard]);
    G.powers.UK.hand = [ukCard];

    playEvent(G, "IE-A102", "GE");
    resolvePending(G, ctxFor("GE"), `card:${geCard}`);
    expect(G.pending?.power).toBe("UK");
    const labelA = G.pending?.options.find((o) => o.id === `card:${ukCard}:a`)?.label;
    const labelB = G.pending?.options.find((o) => o.id === `card:${ukCard}:b`)?.label;
    expect(labelA).not.toBe(labelB);
    expect(labelA).toContain("Germany");
    expect(labelB).toContain("France");
  });
});

describe("A103 Bosnian Crisis and A106 The Young Turks", () => {
  test("A103 gives AU Bosnia-Herzegovina, grants Bosnians rights, stamps an AU home space and rolls 4+ for WTT", () => {
    const G = fresh();
    G.spaces["bosnia-herzegovina"].control = null;
    G.spaces.serbia.control = "RU";
    G.spaces.romania.control = "RU";
    G.spaces.bulgaria.control = "RU";
    playEvent(G, "IE-A103", "AU", [4]);
    expect(G.pending).toBeNull();
    expect(G.spaces["bosnia-herzegovina"].control).toBe("AU");
    expect(G.spaces["bosnia-herzegovina"].homeOverride).toBe("AU");
    expect(G.powers.AU.rights).toContain("Bosnians");
    expect(G.wtt).toBe(1);
  });

  test("A106 places one Ottoman EC on an Ottoman army, raises Turkish manpower by 1 permanently, and lifts the EC cap to 2", () => {
    const G = fresh();
    const otArmy = Object.values(G.units).find((u) => u.owner === "OT" && u.kind === "army" && u.space !== null)!;
    const mpBefore = G.powers.OT.manpower;
    playEvent(G, "IE-A106", "OT");
    expect(G.pending).toBeNull();
    expect(G.powers.OT.manpower).toBe(mpBefore + 1);
    expect(G.persistent.otTwoElite).toBe(true);
    const ecs = Object.values(G.units).filter((u) => u.owner === "OT" && u.kind === "eliteCorps");
    expect(ecs).toHaveLength(1);
    expect(ecs[0].space).toBe(otArmy.space);
  });
});

describe("A107 World's Fair", () => {
  test("asks players in turn order, forbids mandatory events, and lowers WTT by 1 for 3+ discards (non-cumulative)", () => {
    const G = fresh();
    const gePlay = actionCardWithCp(1);
    const ukPlay = actionCardWithCp(2);
    const frPlay = actionCardWithCp(3);
    G.powers.GE.hand = [gePlay, "IE-A073"];
    G.powers.UK.hand = [ukPlay];
    G.powers.FR.hand = [frPlay];
    G.powers.AU.hand = ["IE-A073"];
    G.powers.RU.hand = [];
    G.powers.OT.hand = [];

    playEvent(G, "IE-A107", "GE");
    G.wtt = 3;
    expect(G.pending?.power).toBe("GE");
    expect(optionIds(G)).toContain(`discard:${gePlay}`);
    expect(optionIds(G)).not.toContain("discard:IE-A073");
    resolvePending(G, ctxFor("GE"), `discard:${gePlay}`);
    expect(G.pending?.power).toBe("UK");
    resolvePending(G, ctxFor("UK"), `discard:${ukPlay}`);
    expect(G.pending?.power).toBe("FR");
    resolvePending(G, ctxFor("FR"), `discard:${frPlay}`);
    expect(G.pending).toBeNull();
    expect(G.wtt).toBe(2);
  });
});

describe("A110 Extreme Militarism and A111 The Alliance System", () => {
  test("A110 adds a reserve, +1 reserve limit, -1 VP, and is removed per printed icon", () => {
    const G = fresh();
    G.powers.FR.hand = ["IE-A110"];
    G.powers.FR.industry = 4;
    const vpBefore = G.powers.FR.vp;
    const reservesBefore = G.powers.FR.reserves.length;
    const limitFlagBefore = Number(G.powers.FR.flags.reserveLimitBonus ?? 0);
    G.activePower = "FR";
    G.phase = "action";
    expect(playCard(G, ctxFor("FR"), "IE-A110", "event")).toBeUndefined();
    expect(G.powers.FR.reserves.length).toBe(reservesBefore + 1);
    expect(G.powers.FR.flags.reserveLimitBonus).toBe(limitFlagBefore + 1);
    expect(G.powers.FR.vp).toBe(vpBefore - 1);
    expect(G.removed).toContain("IE-A110");
  });

  test("A111 shifts the actor one box and runs an alliance resolution to completion", () => {
    const G = fresh();
    G.powers.GE.alliance = "neutral";
    G.powers.GE.flags.allianceAtImpulseStart = "neutral";
    G.powers.GE.mpit = {te: 0, ta: 0, neutral: 0};
    playEvent(G, "IE-A111", "GE", [2, 5]);
    for (let i = 0; i < 20 && G.pending !== null; i += 1) {
      const p = G.pending;
      const opt = p.options.find((o) => o.id === "ta") ?? p.options[0];
      resolvePending(G, makeCtx([2, 5], seatOf(p.power)), opt.id);
    }
    expect(G.pending).toBeNull();
    expect(G.powers.GE.alliance).toBe("taAligned");
  });
});

describe("A081 manpower sanity and A105 hold rule", () => {
  test("A81's privileged on-map reserve is a reserveArmy, which 20.5 manpower limits do not count", () => {
    const G = fresh();
    G.spaces["central-asia"].control = "RU";
    playEvent(G, "IE-A081", "RU");
    const excess = manpowerExcess(G, "RU");
    expect(excess.every((track) => track.units.every((u) => u.kind !== "reserveArmy"))).toBe(true);
  });

  test("IE-A105 cannot be saved for next turn via saveCard", () => {
    const G = fresh();
    G.powers.FR.hand = ["IE-A105"];
    G.activePower = "FR";
    G.phase = "action";
    expect(saveCard(G, ctxFor("FR"), "IE-A105")).toBe(INVALID_MOVE);
  });
});

describe("A071 keyTypeForPower override precedence", () => {
  test("keyTypeForPower honours an explicit override before land-path rules", () => {
    const G = fresh();
    G.spaces.egypt.keyTypeOverride = "colonial";
    expect(keyTypeForPower(G, "egypt", "GE")).toBe("colonial");
  });
});
