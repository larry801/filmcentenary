/**
 * 4.8 / 12.5.1 / 12.5.2 / 12.5.3 / 12.8 / 12.9 / 12.6 foreign-affairs markers.
 * The reported bug: the board offered "place diplomacy" on a *player* power's
 * home space (Berlin, London, Paris …) and the engine then refused it, because
 * the panel tested only `control === null`.  These suites pin three things:
 *  1. the printed restriction, rule by rule, on the engine's own moves;
 *  2. no drift: for every power × space × marker action the Orders panel's
 *     `enabled` equals what the move does (the shared gate found 392 mismatches);
 *  3. every refusal code has an English and Chinese sentence.
 */
import {Ctx} from "boardgame.io";
import {Power, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {SPACES} from "./constant/spaces";
import * as moves from "./moves";
import {placeUnit} from "./engine/effects";
import {hasLoc} from "./engine/rules";
import {
  diplomacyHolders,
  diplomacyPlacementProblem,
  influencePlacementProblem,
  minorAllianceProblem,
  minorNamesakeSpace,
  navalSupremacyPort,
  removeAllianceCost,
  removeMarkerProblem,
  removeMinorAllianceProblem,
} from "./engine/foreignAffairs";
import type {ImperialElegyState} from "./types";

/** A ctx seated for `power`, so `requireActive` sees the acting seat. */
const makeCtx = (power: Power): Ctx => ({
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
  currentPlayer: String(POWERS.indexOf(power)),
  playerID: String(POWERS.indexOf(power)),
  activePlayers: null,
} as unknown as Ctx);

const game = (power: Power, cp = 20): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(power));
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = cp;
  G.pending = null;
  G.battle = null;
  G.war = null;
  return G;
};

const diplomacyAccepted = (power: Power, space: string): boolean =>
  moves.placeDiplomacy(game(power), makeCtx(power), space) === undefined;

const allianceAccepted = (power: Power, space: string, arrange?: (G: ImperialElegyState) => void): boolean => {
  const G = game(power);
  arrange?.(G);
  return moves.minorAlliance(G, makeCtx(power), space) === undefined;
};

describe("12.5.3 diplomacy markers go only in minor power spaces", () => {
  test("player home spaces are refused — the reported bug", () => {
    expect(diplomacyAccepted("GE", "berlin")).toBe(false);
    expect(diplomacyAccepted("UK", "london")).toBe(false);
    expect(diplomacyAccepted("FR", "paris")).toBe(false);
    expect(diplomacyAccepted("AU", "bohemia")).toBe(false);
    expect(diplomacyAccepted("RU", "poland")).toBe(false);
    expect(diplomacyAccepted("OT", "istanbul")).toBe(false);
  });

  test("the gate names the reason the panel shows", () => {
    expect(diplomacyPlacementProblem(game("GE"), "berlin")).toBe("not-minor-power");
    expect(diplomacyPlacementProblem(game("GE"), "netherlands")).toBeNull();
  });

  test("minor power spaces are allowed", () => {
    for (const space of ["netherlands", "bavaria", "saxony", "hanover", "denmark", "greece", "mexico"]) {
      expect(diplomacyAccepted("GE", space)).toBe(true);
    }
  });

  test("one marker per space, whoever owns it", () => {
    const G = game("GE");
    G.spaces.greece.diplomacy = "UK";
    expect(diplomacyPlacementProblem(G, "greece")).toBe("already-marked");
  });

  test("12.5.3: a minor's own home space takes the marker while it holds it", () => {
    // Egypt controls Egypt; a marker belongs on `egypt`, not on its sisters.
    expect(diplomacyPlacementProblem(game("GE"), "sinai")).toBe("minor-home-space");
    expect(diplomacyPlacementProblem(game("GE"), "great-sand-sea")).toBe("minor-home-space");
    const G = game("GE");
    G.spaces.egypt.control = "OT";
    expect(diplomacyPlacementProblem(G, "sinai")).toBeNull();
  });

  test("a minor that gains independence in play carries the same rule", () => {
    // Poland has no `MINOR_POWER_HOMES` row; its namesake is the `independentHome` stamp (22.5).
    const G = game("GE");
    G.spaces.poland.control = "Poland";
    G.spaces.poland.independentHome = {power: "Poland", nationality: "Poles"};
    expect(minorNamesakeSpace(G, "Poland")).toBe("poland");
    G.spaces.galicia.control = "Poland";
    expect(diplomacyPlacementProblem(G, "galicia")).toBe("minor-home-space");
    expect(diplomacyPlacementProblem(G, "poland")).toBeNull();
  });
});

describe("4.6.2 the US and a unified Italy are major powers, not minor powers", () => {
  test("the South takes no marker without the American Civil War", () => {
    expect(diplomacyPlacementProblem(game("GE"), "the-south")).toBe("the-south");
    // 12.5.3: the ACW makes it legal.
    const G = game("GE");
    G.persistent.acw = true;
    expect(diplomacyPlacementProblem(G, "the-south")).toBeNull();
  });

  test("the US cannot be allied as a minor power", () => {
    expect(allianceAccepted("GE", "the-south", (G) => { G.spaces["the-south"].diplomacy = "GE"; })).toBe(false);
    const G = game("GE");
    G.spaces["the-south"].diplomacy = "GE";
    expect(minorAllianceProblem(G, "GE", "the-south")).toBe("not-minor-power");
  });

  test("a unified Italy's spaces take no marker", () => {
    const G = game("GE");
    G.spaces.tuscany.control = "IT";
    expect(diplomacyPlacementProblem(G, "tuscany")).toBe("not-minor-power");
    expect(moves.placeDiplomacy(G, makeCtx("GE"), "tuscany")).toBe("INVALID_MOVE");
  });

  test("Italy's four minor powers may be marked before unification", () => {
    expect(diplomacyPlacementProblem(game("FR"), "piedmont")).toBe("already-marked");
    for (const space of ["naples", "tuscany", "rome"]) {
      expect(diplomacyPlacementProblem(game("FR"), space)).toBeNull();
    }
  });

  test("Egypt is still a minor power even though OT holds its spaces", () => {
    const G = game("UK");
    expect(G.spaces.egypt.control).toBe("Egypt");
    expect(diplomacyPlacementProblem(G, "egypt")).toBeNull();
  });
});

describe("12.5.3 special cases", () => {
  test("A032: the UK and FR may each keep one diplomacy marker in The South during the ACW", () => {
    const G = game("UK", 20);
    G.persistent.acw = true;
    expect(diplomacyPlacementProblem(G, "the-south", "UK")).toBeNull();
    expect(moves.placeDiplomacy(G, makeCtx("UK"), "the-south")).toBeUndefined();
    // The second of the two is accepted instead of "already-marked".
    expect(diplomacyPlacementProblem(G, "the-south", "FR")).toBeNull();
    G.activePower = "FR";
    expect(moves.placeDiplomacy(G, makeCtx("FR"), "the-south")).toBeUndefined();
    expect(diplomacyHolders(G.spaces["the-south"])).toEqual(["UK", "FR"]);
    // Each is capped at one, and this exception does not let another power in.
    expect(diplomacyPlacementProblem(G, "the-south", "UK")).toBe("already-marked");
    expect(diplomacyPlacementProblem(G, "the-south", "GE")).toBe("already-marked");
    G.activePower = "GE";
    G.powers.GE.flags.alreadyInfluenced = false;
    expect(moves.placeDiplomacy(G, makeCtx("GE"), "the-south")).toBe("INVALID_MOVE");
  });

  test("A032: removing one shared marker promotes the other and restores it as the slot", () => {
    const G = game("UK", 20);
    G.persistent.acw = true;
    G.spaces["the-south"].diplomacy = "UK";
    G.spaces["the-south"].diplomacyExtra = ["FR"];
    G.activePower = "UK";
    expect(moves.removeInfluence(G, makeCtx("UK"), "the-south")).toBeUndefined();
    expect(diplomacyHolders(G.spaces["the-south"])).toEqual(["FR"]);
    expect(G.spaces["the-south"].diplomacy).toBe("FR");
    expect(G.spaces["the-south"].diplomacyExtra).toBeUndefined();
    G.activePower = "FR";
    expect(moves.removeInfluence(G, makeCtx("FR"), "the-south")).toBeUndefined();
    expect(diplomacyHolders(G.spaces["the-south"])).toEqual([]);
    expect(G.spaces["the-south"].diplomacy).toBeNull();
  });

  test("A032: the shared exception is only in The South during the ACW", () => {
    const G = game("UK", 20);
    G.persistent.acw = true;
    G.spaces["the-south"].diplomacy = "UK";
    // Another minor space still follows 12.5.3's one-player rule.
    G.spaces.greece.diplomacy = "UK";
    expect(diplomacyPlacementProblem(G, "greece", "FR")).toBe("already-marked");
    // Without the ACW, The South keeps its ordinary marker block.
    delete G.persistent.acw;
    expect(diplomacyPlacementProblem(G, "the-south", "FR")).toBe("already-marked");
    expect(diplomacyPlacementProblem(G, "the-south", "UK")).toBe("already-marked");
    G.spaces["the-south"].diplomacy = null;
    expect(diplomacyPlacementProblem(G, "the-south", "FR")).toBe("the-south");
  });

  test("Qing China's spaces are barred outright", () => {
    for (const space of ["shanghai", "manchuria", "shandong-peninsula", "guangzhou"]) {
      expect(diplomacyPlacementProblem(game("GE"), space)).toBe("qing-china");
      expect(diplomacyAccepted("GE", space)).toBe(false);
    }
  });

  test("Japan takes no marker before Meiji Restoration, and does after", () => {
    expect(diplomacyPlacementProblem(game("GE"), "japan")).toBe("japan-not-in-play");
    expect(diplomacyAccepted("GE", "japan")).toBe(false);
    const G = game("GE");
    G.persistent.meiji = true;
    expect(diplomacyPlacementProblem(G, "japan")).toBeNull();
  });

  test("an independent India takes no marker", () => {
    const G = game("GE");
    G.powers.UK.indiaIndependent = true;
    expect(diplomacyPlacementProblem(G, "india")).toBe("independent-india");
    expect(diplomacyAccepted("GE", "india")).toBe(false);
  });
});

describe("5.6 diplomacy needs no LoC, influence does", () => {
  test("a minor space off the supply line still takes a diplomacy marker", () => {
    // 5.6 requires a LoC for *influence* only; 12.5.3 prints none for diplomacy.
    const G = game("GE");
    expect(diplomacyPlacementProblem(G, "morocco")).toBeNull();
    expect(moves.placeDiplomacy(G, makeCtx("GE"), "morocco")).toBeUndefined();
  });

  test("influence keeps its LoC requirement", () => {
    const G = game("GE");
    expect(influencePlacementProblem(G, "GE", "sudan")).toBe("no-loc");
    expect(moves.placeInfluence(G, makeCtx("GE"), "sudan")).toBe("INVALID_MOVE");
  });
});

describe("12.5.1 influence may trace through allied minor power spaces", () => {
  /**
   * "For the purposes of placing influence, players can trace LoCs through
   * allied minor power spaces."  Only influence placement; other LoC checks stay strict.
   */
  const alliedEgypt = (): ImperialElegyState => {
    const G = game("GE");
    expect(G.spaces.egypt.control).toBe("Egypt");
    G.spaces.egypt.ally = "GE";
    return G;
  };

  test("the trace is refused when the minor is not allied", () => {
    const G = game("GE");
    expect(hasLoc(G, "GE", "sudan")).toBe(false);
    expect(influencePlacementProblem(G, "GE", "sudan")).toBe("no-loc");
    expect(moves.placeInfluence(G, makeCtx("GE"), "sudan")).toBe("INVALID_MOVE");
  });

  test("the alliance opens the route for influence placement only", () => {
    const G = alliedEgypt();
    expect(hasLoc(G, "GE", "sudan")).toBe(false);
    expect(hasLoc(G, "GE", "sudan", {throughAlliedMinorSpaces: true})).toBe(true);
    expect(influencePlacementProblem(G, "GE", "sudan")).toBeNull();
  });

  test("the move places the marker and spends the CP", () => {
    const G = alliedEgypt();
    expect(moves.placeInfluence(G, makeCtx("GE"), "sudan")).toBeUndefined();
    expect(G.spaces.sudan.influence).toBe("GE");
    expect(G.cpRemaining).toBe(19);
  });

  test("another player's allied minor is still a closed space", () => {
    const G = game("GE");
    G.spaces.egypt.ally = "UK";
    expect(influencePlacementProblem(G, "GE", "sudan")).toBe("no-loc");
  });

  test("a rebel army in the allied minor breaks the chain", () => {
    const G = alliedEgypt();
    placeUnit(G, "REBEL:Egypt", "rebelArmy", "egypt", 2);
    expect(hasLoc(G, "GE", "sudan", {throughAlliedMinorSpaces: true})).toBe(false);
    expect(influencePlacementProblem(G, "GE", "sudan")).toBe("no-loc");
  });
});

describe("12.5.1 influence needs an uncontrolled land space", () => {
  test("a naval box takes no influence marker", () => {
    const G = game("GE");
    expect(influencePlacementProblem(G, "GE", "north-atlantic")).toBe("naval-box");
    expect(moves.placeInfluence(G, makeCtx("GE"), "north-atlantic")).toBe("INVALID_MOVE");
  });

  test("an uncontrolled space on the line still takes one", () => {
    const G = game("GE");
    expect(influencePlacementProblem(G, "GE", "oman")).toBeNull();
    expect(moves.placeInfluence(G, makeCtx("GE"), "oman")).toBeUndefined();
  });
});

describe("12.8 minor power alliance", () => {
  test("requires this player's own diplomacy marker", () => {
    expect(minorAllianceProblem(game("GE"), "GE", "greece")).toBe("needs-diplomacy");
    const G = game("GE");
    G.spaces.greece.diplomacy = "UK";
    expect(minorAllianceProblem(G, "GE", "greece")).toBe("needs-diplomacy");
  });

  test("one alliance per minor power", () => {
    const G = game("GE");
    G.spaces.greece.diplomacy = "GE";
    G.spaces.greece.ally = "UK";
    expect(minorAllianceProblem(G, "GE", "greece")).toBe("allied-elsewhere");
  });

  test("the printed five-ally cap holds", () => {
    const G = game("GE");
    for (const space of ["belgium", "netherlands", "hanover", "saxony", "bavaria"]) {
      G.spaces[space].ally = "GE";
    }
    G.spaces.greece.diplomacy = "GE";
    expect(minorAllianceProblem(G, "GE", "greece")).toBe("ally-limit");
  });
});

describe("12.9 any player may flip an ally marker, and it keeps its owner", () => {
  test("a third party's flip restores the original ally's diplomacy marker", () => {
    const G = game("GE");
    G.spaces.greece.ally = "UK";
    expect(moves.removeMinorAlliance(G, makeCtx("GE"), "greece")).toBeUndefined();
    expect(G.spaces.greece.ally).toBeNull();
    // 4.8/12.9: the flipped side belongs to the player it was flipped from.
    expect(G.spaces.greece.diplomacy).toBe("UK");
    expect(G.cpRemaining).toBe(16);
  });

  test("the row is offered on someone else's alliance — the other half of the bug", () => {
    const G = game("GE");
    G.spaces.greece.ally = "UK";
    expect(removeMinorAllianceProblem(G, "greece")).toBeNull();
  });

  test("an empty space offers nothing to flip", () => {
    expect(removeMinorAllianceProblem(game("GE"), "greece")).toBe("no-ally");
  });
});

describe("12.6 removing a marker", () => {
  test("own markers only", () => {
    const G = game("GE");
    G.spaces.greece.diplomacy = "UK";
    expect(removeMarkerProblem(G, "GE", "greece")).toBe("no-own-marker");
  });

  test("the Berlin Conference bar applies to influence in Africa", () => {
    const G = game("UK");
    G.persistent.berlinConference = true;
    G.spaces.rhodesia.influence = "UK";
    expect(removeMarkerProblem(G, "UK", "rhodesia")).toBe("africa-after-berlin");
    expect(moves.removeInfluence(G, makeCtx("UK"), "rhodesia")).toBe("INVALID_MOVE");
  });

  test("the bar is printed against influence, so diplomacy still lifts", () => {
    const G = game("UK");
    G.persistent.berlinConference = true;
    G.spaces.egypt.diplomacy = "UK";
    expect(removeMarkerProblem(G, "UK", "egypt")).toBeNull();
  });

  test("another player's unit blocks removing *influence*", () => {
    // 12.6: "Players cannot remove influence in a space that contains a unit
    // belonging to another player."  The bar is printed against influence.
    const G = game("GE");
    G.spaces.oman.influence = "GE";
    placeUnit(G, "UK", "army", "oman", 2);
    expect(removeMarkerProblem(G, "GE", "oman")).toBe("foreign-unit-present");
  });

  test("the same bar does not apply to a diplomacy marker", () => {
    const G = game("GE");
    G.spaces.greece.diplomacy = "GE";
    placeUnit(G, "UK", "army", "greece", 2);
    expect(removeMarkerProblem(G, "GE", "greece")).toBeNull();
  });
});

describe("12.9.1 Naval Supremacy halves the flip to 3 CP", () => {
  /**
   * "Players may conduct the remove alliance action for 3 CP in port spaces
   * adjacent to a naval box where they have more naval units than the player
   * allied to the minor power."
   */
  const withAlliance = (space: string, ally: Power): ImperialElegyState => {
    const G = game("GE");
    G.spaces[space].ally = ally;
    G.spaces[space].diplomacy = null;
    return G;
  };

  test("the allied minor's own port pays the printed 4 CP without supremacy", () => {
    const G = withAlliance("greece", "UK");
    expect(navalSupremacyPort(G, "GE", "greece")).toBeNull();
    expect(removeAllianceCost(G, "GE", "greece")).toBe(4);
    expect(moves.removeMinorAlliance(G, makeCtx("GE"), "greece")).toBeUndefined();
    expect(G.cpRemaining).toBe(16);
  });

  test("more own naval units in the adjacent box makes it 3 CP", () => {
    const G = withAlliance("greece", "UK");
    placeUnit(G, "GE", "squadron", "eastern-mediterranean", 2);
    expect(navalSupremacyPort(G, "GE", "greece")).toBe("eastern-mediterranean");
    expect(removeAllianceCost(G, "GE", "greece")).toBe(3);
    expect(moves.removeMinorAlliance(G, makeCtx("GE"), "greece")).toBeUndefined();
    expect(G.cpRemaining).toBe(17);
  });

  test("the comparison is against the allied player, not the minor", () => {
    const G = withAlliance("greece", "UK");
    placeUnit(G, "GE", "squadron", "eastern-mediterranean", 2);
    placeUnit(G, "UK", "squadron", "eastern-mediterranean", 2);
    placeUnit(G, "UK", "squadron", "eastern-mediterranean", 2);
    expect(navalSupremacyPort(G, "GE", "greece")).toBeNull();
    expect(removeAllianceCost(G, "GE", "greece")).toBe(4);
  });

  test("a tie is not supremacy — the rule says more", () => {
    const G = withAlliance("greece", "UK");
    placeUnit(G, "GE", "squadron", "eastern-mediterranean", 2);
    placeUnit(G, "UK", "squadron", "eastern-mediterranean", 2);
    expect(removeAllianceCost(G, "GE", "greece")).toBe(4);
  });

  test("a second, unopposed box also qualifies", () => {
    // Denmark touches the North Atlantic and the Baltic; one is enough.
    const G = withAlliance("denmark", "UK");
    placeUnit(G, "GE", "squadron", "baltic-sea", 2);
    expect(navalSupremacyPort(G, "GE", "denmark")).toBe("baltic-sea");
    expect(removeAllianceCost(G, "GE", "denmark")).toBe(3);
  });

  test("a landlocked minor never qualifies", () => {
    const G = withAlliance("bavaria", "UK");
    placeUnit(G, "GE", "squadron", "baltic-sea", 2);
    expect(SPACES.bavaria.ports).toBeUndefined();
    expect(navalSupremacyPort(G, "GE", "bavaria")).toBeNull();
    expect(removeAllianceCost(G, "GE", "bavaria")).toBe(4);
  });

  test("the panel's row quotes the discounted cost", () => {
    // 3 CP must be affordable with only 3 left; the same row needs 4 without supremacy.
    const G = withAlliance("greece", "UK");
    placeUnit(G, "GE", "squadron", "eastern-mediterranean", 2);
    G.cpRemaining = 3;
    const row = spaceActionsFor(G, "GE", "greece").find((candidate) => candidate.id === "breakAlliance");
    expect(row?.cost).toBe(3);
    expect(row?.enabled).toBe(true);

    const plain = withAlliance("greece", "UK");
    plain.cpRemaining = 3;
    const full = spaceActionsFor(plain, "GE", "greece").find((candidate) => candidate.id === "breakAlliance");
    expect(full?.cost).toBe(4);
    expect(full?.enabled).toBe(false);
  });
});

describe("no drift between the Orders panel and the engine", () => {
  /** The diplomacy group's five rows and the move each runs. */
  const rows = [
    {id: "diplomacy", move: "placeDiplomacy"},
    {id: "influence", move: "placeInfluence"},
    {id: "minorAlliance", move: "minorAlliance"},
    {id: "removeInfluence", move: "removeInfluence"},
    {id: "breakAlliance", move: "removeMinorAlliance"},
  ] as const;

  test("every power × every space agrees", () => {
    const drift: string[] = [];
    for (const power of POWERS) {
      for (const space of Object.keys(SPACES)) {
        for (const row of rows) {
          const G = game(power);
          const offered = spaceActionsFor(G, power, space).find((candidate) => candidate.id === row.id);
          if (offered === undefined) continue;
          const probe = game(power);
          const accepted = (moves as unknown as Record<string, (...args: unknown[]) => unknown>)[row.move](
            probe, makeCtx(power), space,
          ) === undefined;
          if (offered.enabled !== accepted) {
            drift.push(`${power}/${space}/${row.id}: panel=${offered.enabled} engine=${accepted} control=${G.spaces[space].control}`);
          }
        }
      }
    }
    expect(drift).toEqual([]);
  });
});

describe("every refusal code is translated", () => {
  test("both locales have a sentence for each code the panel can show", () => {
    // Imported here so the module graph stays acyclic for the engine suites.
    const {foreignAffairsText} = require("./components/actionAvailability") as typeof import("./components/actionAvailability");
    const codes = [
      "unknown-space", "independent-india", "already-controlled", "already-influenced",
      "already-marked", "africa-limit", "no-loc", "not-minor-power", "qing-china",
      "the-south", "japan-not-in-play", "minor-home-space", "needs-diplomacy",
      "allied-elsewhere", "already-allied", "ally-limit", "no-own-marker",
      "africa-after-berlin", "foreign-unit-present", "no-ally",
    ] as const;
    for (const code of codes) {
      expect(foreignAffairsText(code, "en").length).toBeGreaterThan(0);
      expect(foreignAffairsText(code, "zh_CN").length).toBeGreaterThan(0);
      expect(foreignAffairsText(code, "zh_CN")).not.toBe(foreignAffairsText(code, "en"));
    }
  });
});

/** Local wrapper so the scan reads the panel exactly as the board does. */
const spaceActionsFor = (
  G: ImperialElegyState,
  power: Power,
  space: string,
): {id: string; enabled: boolean}[] => {
  const {spaceActions} = require("./components/actionAvailability") as typeof import("./components/actionAvailability");
  return spaceActions({
    G,
    viewer: power,
    phase: "action",
    space,
    selectedUnit: null,
    cp: G.cpRemaining,
    canAct: true,
    canActionCard: true,
    war: null,
    me: G.powers[power],
    moves: moves as never,
    doAction: (fn: () => void) => fn(),
    myOnMapArmies: 1,
    myForts: 0,
    myMinorAllies: 0,
    ownLandInSelected: [],
    ownNavalInSelected: [],
    potentialLandTargets: [],
    potentialNavalTargets: [],
    deployLimit: 0,
    deployFree: false,
    canDeployHere: false,
    canGwDraft: false,
    canGwDeployHere: false,
    polishArmyDecision: null,
    polishReserveDecision: null,
    gwJointNavalAllies: [],
    gwJointNavalUnitIds: () => [],
    startBattle: () => undefined,
    startNavalBattle: () => undefined,
      locale: "en",
  });
};
