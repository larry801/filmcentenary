/**
 * Every way a land battle may be refused, as a code.
 *
 * The gate used to answer only `null`, so the Orders row and the map could not
 * explain a refusal: a trench battle marker attacked from outside, an army
 * deployed this impulse, a Great War trench without a full-strength army and a
 * neutral non-player never declared on all read as "no adjacent enemy".
 *
 * These tests pin the codes to the branches 12.16 / 13.4 / 15.2.3 / 28.1 /
 * 28.1.2 / 32.1 print, and pin the compatibility contract the bot and the
 * existing suites rely on: `landBattleProblem` is null exactly when
 * `canBeginLandBattle` is true, and the gate still has no adjacency test.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {beginLandBattle, canBeginLandBattle, landBattleProblem, setTrenchBattleMarker} from "./engine/combat";
import {maneuverDestinationProblem} from "./engine/rules";
import {landBattleBlocker} from "./components/landBattleStatus";

const makeCtx = (): Ctx => ({
  playerID: "2",
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const fresh = (power: "GE" | "FR" = "GE"): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 4;
  G.pending = null;
  G.battle = null;
  G.war = null;
  return G;
};

const clear = (G: ImperialElegyState, ...spaces: string[]): void => {
  for (const space of spaces) {
    for (const id of [...(G.spaces[space]?.units ?? [])]) removeUnit(G, id);
  }
};

const warState = (attacker: "GE" | "FR", defender: "GE" | "FR"): WarState => ({
  attacker, defender, attackerAllies: [], defenderAllies: [], attackerMinors: [], defenderMinors: [],
  warAim: "conquest", objectives: [], status: "maneuver", budgets: {GE: 6, FR: 6},
  initiative: [attacker, defender], treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
} as unknown as WarState);

/** A limited war between GE and FR with a legal battle from berlin to saxony. */
const wartime = (): ImperialElegyState => {
  const G = fresh("GE");
  G.phase = "wartime";
  G.war = warState("GE", "FR");
  clear(G, "berlin", "saxony");
  placeUnit(G, "GE", "army", "berlin", 2);
  placeUnit(G, "FR", "army", "saxony", 2);
  return G;
};

describe("landBattleProblem: the printed refusals", () => {
  test("a legal limited-war battle has no problem", () => {
    const G = wartime();
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBeNull();
    expect(canBeginLandBattle(G, "GE", "berlin", "saxony")).toBe(true);
  });

  test("12.16/13.4: an undeclared neutral is not a target", () => {
    const G = fresh("GE");
    clear(G, "berlin", "saxony");
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("defender-not-a-belligerent");
  });

  test("15.2.3: a force deployed this impulse cannot attack", () => {
    const G = wartime();
    const attacker = G.units[G.spaces.berlin.units[0]];
    attacker.flags = {...attacker.flags, deployedThisImpulse: true};
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("attackers-deployed-this-impulse");
  });

  test("no attacker at all is a different code from a deployed one", () => {
    const G = wartime();
    clear(G, "berlin");
    placeUnit(G, "FR", "army", "berlin", 2);
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("no-attacker");
  });

  test("an empty destination has nothing to fight", () => {
    const G = wartime();
    clear(G, "saxony");
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("no-defender");
  });

  test("32.1: only US units may enter the South", () => {
    const G = fresh("UK");
    G.phase = "gwManeuver";
    G.gw = {
      active: true, turn: 1, order: ["UK"], belligerents: ["UK"], neutrals: ["GE", "FR", "AU", "RU", "OT"],
      te: ["UK"], ta: [], usIn: false, italyIn: false,
    } as unknown as GreatWarState;
    clear(G, "berlin");
    placeUnit(G, "UK", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "the-south", 2);
    expect(landBattleProblem(G, "UK", "berlin", "the-south")).toBe("us-south");
  });
});

describe("landBattleProblem: trench rules", () => {
  test("28.1.2: a marker space cannot be attacked from outside", () => {
    const G = wartime();
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("trench-marker-from-outside");
  });

  test("28.1.2: the same space is legal while the marker is present", () => {
    const G = wartime();
    clear(G, "berlin", "saxony");
    placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    expect(landBattleProblem(G, "GE", "saxony", "saxony")).toBeNull();
  });

  test("12.16/28.1.2: a same-space battle needs the marker or a rebel-only defence", () => {
    const G = wartime();
    clear(G, "berlin", "saxony");
    placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    expect(landBattleProblem(G, "GE", "saxony", "saxony")).toBe("same-space-needs-trench-or-rebels");
  });

  test("28.1: a Great War trench needs a full-strength army in the force", () => {
    const G = wartime();
    G.phase = "gwManeuver";
    G.gw = {
      active: true, turn: 1, order: ["GE", "FR"], belligerents: ["GE", "FR"], neutrals: ["UK", "AU", "RU", "OT"],
      te: ["FR"], ta: ["GE"], usIn: false, italyIn: false,
    } as unknown as GreatWarState;
    G.spaces.saxony.trenchLine = true;
    clear(G, "berlin");
    placeUnit(G, "GE", "army", "berlin", 1);
    expect(landBattleProblem(G, "GE", "berlin", "saxony")).toBe("gw-trench-needs-full-strength-army");
  });
});

describe("landBattleBlocker: the row explains what the player can see", () => {
  const gate = {canAct: true, cp: 4, gw: false};
  /** The campaign puts a minor army in most of Berlin's neighbours. */
  const clearBerlinNeighbours = (G: ImperialElegyState): void =>
    clear(G, "hanover", "saxony", "pomerania", "prussia", "schleswig-holstein");

  const gw = (G: ImperialElegyState): void => {
    G.phase = "gwManeuver";
    G.gw = {
      active: true, turn: 1, order: ["GE", "FR"], belligerents: ["GE", "FR"], neutrals: ["UK", "AU", "RU", "OT"],
      te: ["FR"], ta: ["GE"], usIn: false, italyIn: false,
    } as unknown as GreatWarState;
    // The legacy GW path reads the power's own budget; without it every answer
    // would be `gw budget` before the target is ever considered.
    G.powers.GE.gwBudget = 4;
  };

  test("a Great War neutral army next door is named, not reported as absent", () => {
    const G = fresh("GE");
    gw(G);
    clearBerlinNeighbours(G);
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    // 32.3: a neutral non-player cannot be attacked, but it is visibly there.
    expect(landBattleBlocker(G, "GE", "berlin", "gwManeuver", {...gate, gw: true}))
      .toEqual({code: "foreign-not-belligerent", space: "saxony"});
  });

  test("a peacetime neutral player's army is named too", () => {
    const G = fresh("GE");
    clearBerlinNeighbours(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    // `hostileOwner` answers "may I attack it" (no: no war), so the engine
    // reports `no-defender`; the row must still know the army is standing there.
    expect(landBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "foreign-not-belligerent", space: "saxony"});
  });

  test("15.2.3 outranks an empty-looking destination", () => {
    const G = wartime();
    const attacker = G.units[G.spaces.berlin.units[0]];
    attacker.flags = {...attacker.flags, deployedThisImpulse: true};
    expect(landBattleBlocker(G, "GE", "berlin", "wartime", gate))
      .toEqual({code: "attacker-deployed"});
  });

  test("an allied power's army is not foreign", () => {
    const G = fresh("GE");
    clearBerlinNeighbours(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "AU", "army", "saxony", 2);
    G.powers.GE.alliance = "teAligned";
    G.powers.AU.alliance = "teAligned";
    // Allies are not attackable and not reported as a foreign force either.
    expect(landBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "no-enemy"});
  });

  test("a power on the same side of the current war is not foreign", () => {
    const G = wartime();
    clearBerlinNeighbours(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "AU", "army", "saxony", 2);
    // The campaign opens a war with every power still `neutral`; the printed
    // alliance boxes alone would call this ally a stranger.
    G.war!.attackerAllies = ["AU"];
    expect(landBattleBlocker(G, "GE", "berlin", "wartime", gate))
      .toEqual({code: "no-enemy"});
  });

  test("a minor controlled by an ally is not foreign", () => {
    const G = fresh("GE");
    clearBerlinNeighbours(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    G.spaces.saxony.ally = "GE";
    expect(landBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "no-enemy"});
  });

  test("an allied minor's fort is not a foreign fort", () => {
    const G = fresh("GE");
    clearBerlinNeighbours(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    G.spaces.saxony.ally = "GE";
    G.spaces.saxony.fort = {power: "Saxony", level: 1};
    expect(landBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "no-enemy"});
  });

  test("a pending decision is not reported as the wrong turn", () => {
    const G = fresh("GE");
    G.pending = {id: "d", kind: "confirm", power: "GE", prompt: "p", options: [], createdAt: 1};
    expect(landBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "pending-decision"});
  });
});

describe("landBattleProblem: contracts the rest of the code depends on", () => {
  test("the problem is null exactly when the battle can begin", () => {
    const cases: Array<[ImperialElegyState, "GE" | "FR", string, string]> = [
      [wartime(), "GE", "berlin", "saxony"],
      [wartime(), "GE", "berlin", "bohemia"],
      [wartime(), "FR", "saxony", "berlin"],
    ];
    for (const [G, power, from, to] of cases) {
      const snapshot = JSON.stringify(G);
      expect(canBeginLandBattle(G, power, from, to)).toBe(landBattleProblem(G, power, from, to) === null);
      expect(beginLandBattle(G, makeCtx(), power, from, to) !== null)
        .toBe(landBattleProblem(G, power, from, to) === null);
      // A refusal must not spend anything: the probe leaves the state alone.
      if (landBattleProblem(G, power, from, to) !== null) expect(JSON.stringify(G)).toBe(snapshot);
    }
  });

  test("adjacency is not the engine's business", () => {
    // Berlin and Bavaria do not border each other; rule suites start battles
    // across the map on purpose, and the UI enumerates neighbours separately.
    const G = wartime();
    clear(G, "bavaria");
    placeUnit(G, "FR", "army", "bavaria", 2);
    expect(landBattleProblem(G, "GE", "berlin", "bavaria")).toBeNull();
  });

  test("32.5: the Great War flow still refuses a rebel-held destination", () => {
    const G = wartime();
    G.phase = "gwManeuver";
    G.gw = {
      active: true, turn: 1, order: ["GE", "FR"], belligerents: ["GE", "FR"], neutrals: ["UK", "AU", "RU", "OT"],
      te: ["FR"], ta: ["GE"], usIn: false, italyIn: false,
    } as unknown as GreatWarState;
    G.spaces.saxony.rebellion = {minor: "Saxony", step: 0, rebels: []};
    expect(maneuverDestinationProblem(G, "GE", {kind: "landBattle", to: "saxony"})).not.toBeNull();
  });
});
