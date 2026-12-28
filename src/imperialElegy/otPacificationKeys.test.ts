/**
 * 12.11 + 33.6: an event pacification marker suppresses the Ottoman key in the space
 * ("in order to count as a controlled space for all other purposes"), and that suppression
 * has to reach the Local Autonomy land-LoC test too: a pacified key is not a key, so it
 * cannot certify Tripoli/Tunisia as Ottoman territorial keys.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {hasOtAutonomyLandLoc, recomputeTracks} from "./engine/rules";
import {pacify} from "./moves";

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

const seat = (power: "OT"): string => String(POWERS.indexOf(power));

const beginAction = (G: ImperialElegyState, cp = 4): void => {
  G.phase = "action";
  G.activePower = "OT";
  G.cpRemaining = cp;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers.OT.flags.homeChosen = true;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const linkEgypt = (G: ImperialElegyState): void => {
  // 33.6's overland route: Egypt under Ottoman control plus the Great Sand Sea,
  // since Benghazi-Egypt is a sea edge.
  G.spaces.egypt.control = "OT";
  G.spaces["great-sand-sea"].control = "OT";
};

/** Make Egypt the only OT key the overland route reaches, so a suppression is observable. */
const onlyEgyptCertifies = (G: ImperialElegyState): void => {
  for (const id of ["palestine", "syria", "mecca", "mosul", "baghdad"] as const) G.spaces[id].control = "Egypt";
};

describe("12.11 pacification markers on Ottoman keys", () => {
  test("a marked Arab key stops counting towards arabKeys", () => {
    const G = fresh();
    recomputeTracks(G);
    expect({territorial: G.powers.OT.territorialKeys, arab: G.powers.OT.arabKeys})
      .toEqual({territorial: 8, arab: 5});

    G.spaces.mecca.pacificationMarker = true;
    recomputeTracks(G);
    expect(G.powers.OT.arabKeys).toBe(4);
    expect(G.powers.OT.territorialKeys).toBe(8);
  });

  test("a marked Turkish key stops counting towards territorialKeys", () => {
    const G = fresh();
    G.spaces.istanbul.pacificationMarker = true;
    recomputeTracks(G);
    expect(G.powers.OT.territorialKeys).toBe(7);
    expect(G.powers.OT.arabKeys).toBe(5);
  });

  test("clearing the marker restores the key", () => {
    const G = fresh();
    G.spaces.mecca.pacificationMarker = true;
    recomputeTracks(G);
    expect(G.powers.OT.arabKeys).toBe(4);

    G.spaces.mecca.pacificationMarker = false;
    recomputeTracks(G);
    expect(G.powers.OT.arabKeys).toBe(5);
  });

  test("a successful pacification restores the key and reports the change", () => {
    const G = fresh();
    G.spaces.syria.pacification = 0;
    G.spaces.syria.pacificationMarker = true;
    placeUnit(G, "OT", "army", "syria", 1);
    recomputeTracks(G);
    expect(G.powers.OT.arabKeys).toBe(4);
    const before = G.powers.OT.arabKeys;

    beginAction(G);
    expect(pacify(G, makeCtx([6, 6], seat("OT")), "syria")).toBeUndefined();
    expect(G.spaces.syria.pacificationMarker).toBe(false);
    expect(G.powers.OT.arabKeys).toBe(before + 1);
    expect(G.pacificationReport).toMatchObject({success: true});
    expect(G.pacificationReport?.keyChanges).toEqual([
      {track: "arabKeys", before, after: before + 1},
    ]);
  });
});

describe("33.6 Local Autonomy with a pacified key", () => {
  test("a marked Egypt no longer certifies Tripoli and Tunisia", () => {
    const G = fresh();
    linkEgypt(G);
    onlyEgyptCertifies(G);
    recomputeTracks(G);
    expect(hasOtAutonomyLandLoc(G, "tripoli")).toBe(true);
    expect(G.powers.OT.territorialKeys).toBe(10);

    G.spaces.egypt.pacificationMarker = true;
    recomputeTracks(G);
    // Egypt itself is a suppressed key, so no other OT key remains on the land route.
    expect(hasOtAutonomyLandLoc(G, "tripoli")).toBe(false);
    expect(hasOtAutonomyLandLoc(G, "tunisia")).toBe(false);
    expect(G.powers.OT.territorialKeys).toBe(8);
    expect(G.powers.OT.arabKeys).toBe(0);
  });

  test("clearing Egypt's marker brings the autonomous keys back", () => {
    const G = fresh();
    linkEgypt(G);
    onlyEgyptCertifies(G);
    G.spaces.egypt.pacificationMarker = true;
    recomputeTracks(G);
    expect(G.powers.OT.territorialKeys).toBe(8);

    G.spaces.egypt.pacificationMarker = false;
    recomputeTracks(G);
    expect(G.powers.OT.territorialKeys).toBe(10);
    expect(hasOtAutonomyLandLoc(G, "tripoli")).toBe(true);
  });

  test("a rebel-held Egypt does not certify them either", () => {
    const G = fresh();
    linkEgypt(G);
    onlyEgyptCertifies(G);
    placeUnit(G, "REBEL:Mahdi", "rebelArmy", "egypt", 1);
    recomputeTracks(G);
    expect(hasOtAutonomyLandLoc(G, "tripoli")).toBe(false);
    expect(G.powers.OT.territorialKeys).toBe(8);
  });
});
