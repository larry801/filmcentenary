/**
 * Card audit group 1 (A013–A041) regressions:
 * - A013/A014 Colonial Conflict: rule 3.1.3 Asia-submap spaces labelled
 *   `region: "pacific"` (Caroline Islands) are in Asia, and a pacification
 *   marker placed in a player-controlled space reduces its keys at once (12.11).
 * - A025 Divide and Conquer: rebel removal only in spaces you control or
 *   influence (4.7.3 — not an allied minor's control), and failed pacification
 *   rolls update keys immediately.
 * - A026 Chinese Intervention: a surviving Qing army removes a Japanese control
 *   marker as well as a player's, without penalising non-players.
 * - A034/A036: control marker placement recomputes keys immediately.
 */
import type {Ctx} from "boardgame.io";
import {cloneDeep} from "lodash";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeNonPlayerCounter, placeUnit} from "./engine/effects";
import {recomputeTracks} from "./engine/rules";
import {playCard, resolveEnd, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [3, 3], playerID = "0"): Ctx => {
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
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const beginCard = (power: Power, card: string, dice: number[] = [3, 3]): {G: ImperialElegyState; ctx: Ctx} => {
  const ctx = makeCtx(dice, seat(power));
  const G = setupImperialElegy(ctx);
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers[power].flags.homeChosen = true;
  G.powers[power].hand = [card];
  return {G, ctx};
};

const options = (G: ImperialElegyState): string[] => G.pending?.options.map((o) => o.id) ?? [];

const expectTracksConsistent = (G: ImperialElegyState): void => {
  const copy = cloneDeep(G);
  recomputeTracks(copy);
  for (const power of POWERS) {
    expect(G.powers[power].territorialKeys).toBe(copy.powers[power].territorialKeys);
    expect(G.powers[power].colonialKeys).toBe(copy.powers[power].colonialKeys);
  }
};

const addRebel = (G: ImperialElegyState, space: string, tag: string): void => {
  const rebel = placeNonPlayerCounter(G, `REBEL:${tag}`, "rebelArmy", space as never, 1);
  if (!rebel) throw new Error("rebel pool exhausted");
  G.spaces[space as never].rebellion = {minor: tag, step: 0, rebels: [rebel.id]};
  recomputeTracks(G);
};

describe("card audit group 1 (A013–A041)", () => {
  test("A013/A014 offer Asia-submap spaces labelled region pacific", () => {
    for (const card of ["IE-A013", "IE-A014"]) {
      const {G, ctx} = beginCard("GE", card);
      G.spaces["caroline-islands"].control = "FR";
      G.spaces["new-guinea"].control = "RU";
      recomputeTracks(G);

      expect(playCard(G, ctx, card, "event")).toBeUndefined();
      expect(G.pending?.kind).toBe("eventTargetSpace");
      expect(options(G)).toContain("caroline-islands");
      expect(options(G)).toContain("new-guinea");
    }
  });

  test("A013 marker in a player-controlled key reduces its keys immediately (12.11)", () => {
    const {G, ctx} = beginCard("GE", "IE-A013");
    G.spaces.afghanistan.control = "RU";
    G.spaces.afghanistan.pacificationMarker = false;
    G.spaces.afghanistan.pacification = 0;
    recomputeTracks(G);
    const keysBefore = G.powers.RU.territorialKeys;

    playCard(G, ctx, "IE-A013", "event");
    expect(resolvePending(G, ctx, "afghanistan")).toBeUndefined();

    expect(G.spaces.afghanistan.pacificationMarker).toBe(true);
    expect(G.spaces.afghanistan.control).toBe("RU");
    expect(G.powers.RU.territorialKeys).toBe(keysBefore - 1);
    expectTracksConsistent(G);
  });

  test("A013 naval base places a 2 pacification marker", () => {
    const {G, ctx} = beginCard("GE", "IE-A013");
    G.spaces["caroline-islands"].control = "FR";

    playCard(G, ctx, "IE-A013", "event");
    resolvePending(G, ctx, "caroline-islands");

    expect(G.spaces["caroline-islands"].pacificationMarker).toBe(true);
    expect(G.spaces["caroline-islands"].pacification).toBe(2);
  });

  test("A025 rebel mode only offers spaces you control or influence, not an ally's", () => {
    const {G, ctx} = beginCard("GE", "IE-A025", [6, 6]);
    // GE-allied Belgium controls its own home space; GE has neither a control
    // marker nor an influence marker there (4.7.3).
    G.spaces.belgium.control = "Belgium";
    G.spaces.belgium.ally = "GE";
    G.spaces.belgium.influence = null;
    addRebel(G, "belgium", "TestBelgium");

    G.spaces.saxony.control = null;
    G.spaces.saxony.influence = "GE";
    addRebel(G, "saxony", "TestSaxony");

    G.spaces.hanover.control = "GE";
    G.spaces.hanover.influence = null;
    addRebel(G, "hanover", "TestHanover");

    playCard(G, ctx, "IE-A025", "event");
    expect(options(G)).not.toContain("rebel:belgium");
    expect(options(G)).toContain("rebel:saxony");
    expect(options(G)).toContain("rebel:hanover");
  });

  test("A025 failed pacification roll on a controlled space updates keys immediately", () => {
    const {G, ctx} = beginCard("GE", "IE-A025", [1, 1]);
    G.spaces.saxony.control = "GE";
    G.spaces.saxony.pacificationMarker = true;
    G.spaces.saxony.pacification = 0;
    placeUnit(G, "GE", "army", "saxony", 2);
    // Deliberately leave tracks un-recomputed before the roll: a failed roll
    // keeps (and raises) the marker, and must reconcile tracks itself.
    const staleKeys = G.powers.GE.territorialKeys;
    recomputeTracks(G);
    G.powers.GE.territorialKeys = staleKeys + 1;

    playCard(G, ctx, "IE-A025", "event");
    expect(options(G)).toContain("pacify:saxony");
    resolvePending(G, ctx, "pacify:saxony");

    expect(G.spaces.saxony.control).toBe("GE");
    expect(G.spaces.saxony.pacificationMarker).toBe(true);
    expect(G.spaces.saxony.pacification).toBe(3);
    expectTracksConsistent(G);
  });

  test("A026 deadline removes a Japanese control marker with the Qing army, with no player penalty", () => {
    const {G, ctx} = beginCard("GE", "IE-A026");
    G.spaces.guangzhou.control = "Japan";
    recomputeTracks(G);
    const ukStabilityBefore = G.powers.UK.stability;

    playCard(G, ctx, "IE-A026", "event");
    expect(options(G)).toContain("guangzhou");
    expect(resolvePending(G, ctx, "guangzhou")).toBeUndefined();
    expect(G.spaces.guangzhou.control).toBe("Japan");

    resolveEnd(G, makeCtx([3, 3], seat("GE")));

    expect(G.spaces.guangzhou.control).toBeNull();
    expect(Object.values(G.units).some((u) => u.owner === "REBEL:Qing" && u.space === "guangzhou")).toBe(false);
    expect(G.powers.UK.stability).toBe(ukStabilityBefore);
    expectTracksConsistent(G);
  });

  test("A034 Decline of the Qing recomputes keys after placing the control marker", () => {
    const {G, ctx} = beginCard("UK", "IE-A034");
    G.spaces.shanghai.control = "Qing China";
    recomputeTracks(G);
    const keysBefore = G.powers.UK.territorialKeys + G.powers.UK.colonialKeys;

    playCard(G, ctx, "IE-A034", "event");
    expect(G.pending?.kind).toBe("eventTargetSpace");
    resolvePending(G, ctx, "shanghai");

    expect(G.spaces.shanghai.control).toBe("UK");
    expect(G.powers.UK.territorialKeys + G.powers.UK.colonialKeys).toBeGreaterThan(keysBefore);
    expectTracksConsistent(G);
  });

  test("A036 Rebellions in China recomputes keys after both markers are placed", () => {
    const {G, ctx} = beginCard("UK", "IE-A036");
    G.spaces.shanghai.control = "Qing China";
    G.spaces.guangzhou.control = "Qing China";
    recomputeTracks(G);

    playCard(G, ctx, "IE-A036", "event");
    expect(G.pending?.power).toBe("UK");
    resolvePending(G, makeCtx([3, 3], seat(G.pending!.power)), "shanghai");

    expect(G.pending?.kind).toBe("eventTargetPower");
    resolvePending(G, makeCtx([3, 3], seat(G.pending!.power)), "FR");

    expect(G.pending?.power).toBe("FR");
    resolvePending(G, makeCtx([3, 3], seat("FR")), "guangzhou");

    expect(G.pending).toBeNull();
    expect(G.spaces.shanghai.control).toBe("UK");
    expect(G.spaces.guangzhou.control).toBe("FR");
    expectTracksConsistent(G);
  });
});
