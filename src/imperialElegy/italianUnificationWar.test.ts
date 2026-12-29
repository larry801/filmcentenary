/**
 * Rule 13.2.1 — Italian wars of unification (printed p. 29, errata p. 29): a
 * player with a diplomacy/ally marker with Sardinia-Piedmont or the Two Sicilies
 * may declare, names the Italian state that takes conquered land and gains its
 * alliance, targets up to two adjacent Italian-nationality spaces, must cede on
 * a win and then rolls for unification. Also pins errata 13.4.4's Qing aid
 * marker, paid even when Qing already had a player ally (13.4).
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {chooseWarAim, declareWar, resolvePending, resolveWar} from "./moves";
import {unifyItaly} from "./engine/greatWar";
import {
  ITALIAN_MINOR_POWERS,
  dominatedFlashpoints,
  flashpointController,
  flashpointCounts,
  flashpointMemberCount,
} from "./engine/rules";
import {placeUnit} from "./engine/effects";
import {italyAllianceBox, setItalyAllianceBox} from "./engine/italyEntry";

const makeCtx = (dice: number | number[] = 3, playerID = "0"): Ctx => {
  const values = Array.isArray(dice) ? dice : [dice];
  let index = 0;
  return {
    playerID,
    random: {
      Die: () => values[Math.min(index++, values.length - 1)] ?? 3,
      Number: () => 1,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setActivePlayers: () => undefined,
      setPhase: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());
const seat = (power: Power): string => String(POWERS.indexOf(power));

const beginAction = (G: ImperialElegyState, active: Power, cp = 12): void => {
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = cp;
  G.pending = null;
  G.war = null;
};

describe("13.2.1 Italian war of unification", () => {
  test("a player without an Italian marker cannot declare one", () => {
    const G = fresh();
    beginAction(G, "RU");
    expect(
      declareWar(G, makeCtx([1, 1], seat("RU")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBe(INVALID_MOVE);
    expect(G.war).toBeNull();
  });

  test("a diplomacy marker with Sardinia-Piedmont opens the declaration and grants the alliance", () => {
    const G = fresh();
    beginAction(G, "FR");
    // 13.2.1 accepts "diplomacy or ally marker": the diplomacy marker alone is enough.
    G.spaces.piedmont.diplomacy = "FR";

    expect(
      declareWar(G, makeCtx([1, 1], seat("FR")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBeUndefined();
    expect(G.war?.italianBeneficiary).toBe("Sardinia-Piedmont");
    // "the attacking player gains an alliance with that power if they do not
    // already have one": the diplomacy marker is replaced by the ally marker.
    expect(G.spaces.piedmont.ally).toBe("FR");
    expect(G.spaces.piedmont.diplomacy).toBeNull();
  });

  test("the beneficiary must be Sardinia-Piedmont or the Two Sicilies", () => {
    const G = fresh();
    beginAction(G, "FR");
    G.spaces.piedmont.diplomacy = "FR";
    expect(
      declareWar(G, makeCtx([1, 1], seat("FR")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Tuscany",
      }),
    ).toBe(INVALID_MOVE);
    expect(G.war).toBeNull();
  });

  test("two targets must be adjacent Italian-nationality spaces", () => {
    const G = fresh();
    beginAction(G, "FR");
    G.spaces.piedmont.diplomacy = "FR";
    // Lombardy and Tuscany are adjacent.  Naples is not adjacent to Lombardy.
    G.spaces.lombardy.control = "AU";
    G.spaces.tuscany.control = "AU";
    G.spaces.naples.control = "AU";
    const ctx = makeCtx([1, 1], seat("FR"));
    expect(
      declareWar(G, ctx, "AU", "unification", ["lombardy", "naples"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBe(INVALID_MOVE);
    expect(
      declareWar(G, ctx, "AU", "unification", ["lombardy", "tuscany"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBeUndefined();
    expect(G.war?.objectives).toEqual(["lombardy", "tuscany"]);
  });

  test("a win must cede the objectives to the named Italian state", () => {
    const G = fresh();
    beginAction(G, "FR");
    G.spaces.piedmont.diplomacy = "FR";
    expect(
      declareWar(G, makeCtx([1, 1], seat("FR")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBeUndefined();
    const war = G.war!;
    // The attacker controls the objective but the loser still owns it (13.3).
    G.spaces.lombardy.control = "AU";
    G.spaces.lombardy.occupiedBy = "FR";
    G.phase = "wartime";
    war.status = "victory";

    expect(
      resolveWar(G, makeCtx([1], seat("FR")), [{option: "territorialCession", spaces: ["lombardy"]}]),
    ).toBeUndefined();
    // A failed unification roll leaves the cession in S-P's hands.
    expect(G.spaces.lombardy.control).toBe("Sardinia-Piedmont");
    expect(G.spaces.lombardy.ally).toBe("FR");
    expect(G.persistent.italyUnified).toBeFalsy();
    expect(G.flags.italyUnificationMpitCp).toBeUndefined();
  });

  test("a successful roll unifies Italy and grants the 2 free MPIT CP", () => {
    const G = fresh();
    beginAction(G, "GE");
    G.spaces.piedmont.diplomacy = "GE";
    expect(
      declareWar(G, makeCtx([1, 1], seat("GE")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBeUndefined();
    const war = G.war!;
    G.spaces.lombardy.control = "AU";
    G.spaces.lombardy.occupiedBy = "GE";
    G.phase = "wartime";
    war.status = "victory";

    expect(
      resolveWar(G, makeCtx([6], seat("GE")), [{option: "territorialCession", spaces: ["lombardy"]}]),
    ).toBeUndefined();
    expect(G.persistent.italyUnified).toBe(true);
    expect(G.flags.italyUnificationMpitCp).toBe(2);
    expect(G.flags.italyUnificationMpitCpPower).toBe("GE");
    expect(G.spaces.lombardy.control).toBe("IT");
  });

  test("a win after Italy unified during the war takes 22.1.2's marker without new free MPIT CP", () => {
    const G = fresh();
    beginAction(G, "GE");
    G.spaces.piedmont.diplomacy = "GE";
    expect(
      declareWar(G, makeCtx([1, 1], seat("GE")), "AU", "unification", ["lombardy"], 2, {
        italianBeneficiary: "Sardinia-Piedmont",
      }),
    ).toBeUndefined();
    const war = G.war!;
    G.spaces.lombardy.control = "AU";
    G.spaces.lombardy.occupiedBy = "GE";
    // Italy unified earlier in the war (for example by 22.1.1 Uprising).
    G.persistent.italyUnified = true;
    G.flags.italyUnified = true;
    G.flags.italyPetition = true;
    const markers = G.powers.GE.cardMarkers;
    G.phase = "wartime";
    war.status = "victory";

    expect(
      resolveWar(G, makeCtx([6], seat("GE")), [{option: "territorialCession", spaces: ["lombardy"]}]),
    ).toBeUndefined();
    expect(G.powers.GE.cardMarkers).toBe(markers + 1);
    expect(G.flags.italyPetition).toBeUndefined();
    expect(G.flags.italyUnificationMpitCp).toBeUndefined();
    // 22.2: the minor beneficiary ceased to exist, so the ceded space is Italian.
    expect(G.spaces.lombardy.control).toBe("IT");
  });

  test("the war-aim step revalidates the Italian branch recorded by the declaration", () => {
    const G = fresh();
    beginAction(G, "FR");
    G.spaces.piedmont.diplomacy = "FR";
    const ctx = makeCtx([1, 1], seat("FR"));
    expect(
      declareWar(G, ctx, "AU", "unification", ["lombardy"], 2, {italianBeneficiary: "Sardinia-Piedmont"}),
    ).toBeUndefined();
    expect(G.war!.status).toBe("warAim");
    expect(G.war!.italianBeneficiary).toBe("Sardinia-Piedmont");
    // A conquest aim is still refused: the declared war is a war of unification.
    expect(chooseWarAim(G, ctx, "unification")).toBeUndefined();
    expect(G.war!.status).toBe("alliance");
    expect(G.war!.warAim).toBe("unification");
  });

  test("the war-aim step accepts either beneficiary with two adjacent objectives", () => {
    const G = fresh();
    beginAction(G, "FR");
    G.spaces.piedmont.diplomacy = "FR";
    G.spaces.lombardy.control = "AU";
    G.spaces.tuscany.control = "AU";
    const ctx = makeCtx([1, 1], seat("FR"));
    expect(
      declareWar(G, ctx, "AU", "unification", ["lombardy", "tuscany"], 2, {italianBeneficiary: "Sardinia-Piedmont"}),
    ).toBeUndefined();
    expect(chooseWarAim(G, ctx, "unification")).toBeUndefined();
    expect(G.war!.status).toBe("alliance");
  });
});

describe("22.2 Italian unification", () => {
  test("the minor powers cease to exist, the alliance marker sits in neutral, and the Italy flashpoint ceases to exist", () => {
    const G = fresh();
    // GE holds four Italian keys, so it would dominate the Italy flashpoint before unification.
    for (const space of ["piedmont", "tuscany", "naples", "rome"]) {
      G.spaces[space].control = "GE";
      G.spaces[space].occupiedBy = null;
      for (const id of [...G.spaces[space].units]) delete G.units[id];
      G.spaces[space].units = [];
    }
    G.spaces.lombardy.control = "AU";
    expect(flashpointController(G, "italy")).toEqual(["GE"]);
    expect(flashpointMemberCount(G, "italy")).toBeGreaterThan(0);

    placeUnit(G, "Papal States", "army", "rome", 2);
    placeUnit(G, "Tuscany", "army", "tuscany", 2);
    placeUnit(G, "Sardinia-Piedmont", "army", "piedmont", 2);
    placeUnit(G, "Two Sicilies", "army", "naples", 2);
    setItalyAllianceBox(G, "teAligned");

    unifyItaly(G, makeCtx(), "GE");

    expect(G.persistent.italyUnified).toBe(true);
    for (const minor of ITALIAN_MINOR_POWERS) {
      expect(G.eliminatedMinors).toContain(minor);
    }
    expect(Object.values(G.units).some((unit) => ITALIAN_MINOR_POWERS.has(String(unit.owner)))).toBe(false);
    expect(G.nonPlayerBuildBox?.minors).not.toContain("Tuscany");
    expect(italyAllianceBox(G)).toBe("neutral");

    // 3.3.3 / 22.2: the Italy flashpoint ceases to exist for all purposes.
    expect(flashpointController(G, "italy")).toEqual([]);
    expect(flashpointCounts(G, "italy").get("GE")).toBe(0);
    expect(flashpointMemberCount(G, "italy")).toBe(0);
    expect(dominatedFlashpoints(G, "GE")).not.toContain("italy");
  });
});

describe("13.4.4 errata: the aider of Qing China", () => {
  test("an existing player ally who joins the war gains the +1 card marker", () => {
    const G = fresh();
    beginAction(G, "GE");
    // Qing has a player ally: 13.4 makes the war on the UK, whose 13.4.1 answer is to fight.
    G.spaces.shanghai.ally = "UK";
    const before = G.powers.UK.cardMarkers;
    expect(
      declareWar(G, makeCtx([1, 1], seat("GE")), {minor: "Qing China"}, "conquest", ["shanghai"], 2),
    ).toBeUndefined();
    expect(G.pending?.kind).toBe("minorAbandon");
    expect(resolvePending(G, makeCtx(3, seat("UK")), "join")).toBeUndefined();
    expect(G.powers.UK.cardMarkers).toBe(before + 1);
    expect(
      G.log.some((entry) => entry.key === "qingAidCardMarker" && entry.args?.minor === "Qing China"),
    ).toBe(true);
  });

  test("an ally who abandons Qing does not gain the marker", () => {
    const G = fresh();
    beginAction(G, "GE");
    G.spaces.shanghai.ally = "UK";
    const before = G.powers.UK.cardMarkers;
    expect(
      declareWar(G, makeCtx([1, 1], seat("GE")), {minor: "Qing China"}, "conquest", ["shanghai"], 2),
    ).toBeUndefined();
    expect(resolvePending(G, makeCtx(3, seat("UK")), "abandon")).toBeUndefined();
    expect(G.powers.UK.cardMarkers).toBe(before);
  });
});
