/**
 * One answer for "is that minor's counter an enemy?" — the three functions that
 * used to disagree:
 *
 *   - `hostileOwner` (battle legality) called an independent minor *hostile even
 *     when it fought on the same side* of the live war (15.4);
 *   - `spaceHostileTo` (LoC, naval boxes, 28.1.5) ignored a 32.4 declaration, so a
 *     declared non-player's space never cut a trace;
 *   - `planNavalMove` only counted player-controlled ports and US/Italian majors,
 *     so a minor's port or squadron was neither an enemy port nor an enemy box.
 *
 * `hostileGarrisonFor` is the shared garrison rule; the battle path keeps
 * `hostileOwner`'s pre-war permissiveness for the declaration that resolves first.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {hostileGarrisonFor, hostileOwner, spaceHostileTo} from "./engine/rules";
import {planNavalMove} from "./engine/navalMovement";

const makeCtx = (): Ctx => ({
  playerID: "0",
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "wartime",
} as unknown as Ctx);

/** A wartime board with no units of its own, so fixtures place exactly what they test. */
const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.units = {};
  for (const state of Object.values(G.spaces)) {
    state.units = [];
    state.ally = null;
  }
  G.phase = "wartime";
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.gw = null;
  return G;
};

const warState = (overrides: Partial<WarState> = {}): WarState => ({
  attacker: "UK", defender: "GE", attackerAllies: [], defenderAllies: [], attackerMinors: [], defenderMinors: [],
  warAim: "conquest", objectives: [], status: "maneuver", budgets: {UK: 6, GE: 6}, initiative: ["UK", "GE"],
  treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
  ...overrides,
} as unknown as WarState);

const greatWar = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
  active: true, turn: 1, order: ["UK", "GE"], belligerents: ["UK", "GE"], neutrals: ["FR", "AU", "RU", "OT"],
  te: ["UK"], ta: ["GE"], usIn: false, italyIn: false, usStability: 3, usManpower: 3, usBudget: 4,
  italyStability: 3, italyManpower: 3, italyBudget: 2, trenches: {}, lastColonialWar: null, victor: null,
  outbreakDone: true, nationalWillDone: true, bonusImpulses: [],
  ...overrides,
} as unknown as GreatWarState);

describe("hostileOwner — an independent minor follows the live war's sides", () => {
  test("15.4: a minor fighting on my side is not an enemy", () => {
    const G = fresh();
    G.war = warState({attackerMinors: ["Japan"]});
    expect(hostileOwner(G, "UK", "Japan")).toBe(false);
    expect(hostileOwner(G, "UK", "Japan")).toBe(hostileGarrisonFor(G, "UK", "Japan"));
    // The other side still reads it as an enemy.
    expect(hostileOwner(G, "GE", "Japan")).toBe(true);
  });

  test("a minor on the other side stays an enemy", () => {
    const G = fresh();
    G.war = warState({defenderMinors: ["Belgium"]});
    expect(hostileOwner(G, "UK", "Belgium")).toBe(true);
    expect(hostileGarrisonFor(G, "UK", "Belgium")).toBe(true);
  });

  test("a controller still decides before the roster", () => {
    const G = fresh();
    G.war = warState({attackerMinors: ["Japan"]});
    G.spaces.japan.ally = "GE";
    expect(hostileOwner(G, "UK", "Japan")).toBe(true);
    expect(hostileOwner(G, "GE", "Japan")).toBe(false);
  });

  test("a neutral, unaligned minor keeps its pre-war battle answer", () => {
    // `hostileOwner` is deliberately permissive before the declaration resolves;
    // the garrison rule (LoC, naval) is the one that stays strict.
    const G = fresh();
    G.war = null;
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    expect(hostileOwner(G, "UK", "Saxony")).toBe(true);
    expect(hostileGarrisonFor(G, "UK", "Saxony")).toBe(false);
    expect(spaceHostileTo(G, "UK", "saxony")).toBe(false);
  });

  test("15.4.2: a lone non-player defender's roster is its side in both rules", () => {
    // It has no controller (`minorUpkeepPower` is null), so before the fix the
    // garrison rule called it neutral: its port was not an enemy port.
    const G = fresh();
    G.war = warState({defender: "Egypt", defenderMinors: ["Egypt"]});
    expect(hostileOwner(G, "UK", "Egypt")).toBe(true);
    expect(hostileGarrisonFor(G, "UK", "Egypt")).toBe(true);
  });
});

describe("spaceHostileTo — a 32.4 declaration is a side", () => {
  const declare = (G: ImperialElegyState, side: "te" | "ta"): void => {
    G.gw = greatWar({
      nonPlayerBelligerents: [{power: "Belgium", side, ally: null, declaredBy: "GE", turn: 1, spaces: ["belgium"]}],
    });
  };

  test("a declared non-player's home cuts the opposing alliance's trace", () => {
    const G = fresh();
    declare(G, "ta");
    expect(hostileOwner(G, "UK", "Belgium")).toBe(true);
    expect(hostileGarrisonFor(G, "UK", "Belgium")).toBe(true);
    // Before the fix this was false: the marker branch only read a controller.
    expect(spaceHostileTo(G, "UK", "belgium")).toBe(true);
    expect(spaceHostileTo(G, "GE", "belgium")).toBe(false);
  });

  test("a minor declared on my own side is friendly to me", () => {
    const G = fresh();
    declare(G, "te");
    expect(spaceHostileTo(G, "UK", "belgium")).toBe(false);
    expect(spaceHostileTo(G, "GE", "belgium")).toBe(true);
  });
});

describe("planNavalMove — a minor's port and squadron are enemies too", () => {
  test("an enemy minor-controlled empty port is an enemy port", () => {
    const G = fresh();
    G.war = warState({defenderMinors: ["Belgium"]});
    G.spaces.belgium.control = "Belgium";
    placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    expect(planNavalMove(G, "UK", "north-atlantic", "belgium")).toMatchObject({
      ok: false,
      reason: "enemyPort",
    });
  });

  test("an enemy minor's fleet in a box makes it an enemy box, not a stepping stone", () => {
    const G = fresh();
    G.war = warState({defenderMinors: ["Belgium"]});
    placeUnit(G, "Belgium", "squadron", "western-mediterranean", 1);
    placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    // Without the minor's counters counting, this route ran through the box free.
    expect(planNavalMove(G, "UK", "north-atlantic", "eastern-mediterranean"))
      .toMatchObject({ok: false, reason: "enemyBox"});
  });

  test("an allied minor's fleet is not an enemy box", () => {
    const G = fresh();
    G.war = warState({attackerMinors: ["Belgium"]});
    placeUnit(G, "Belgium", "squadron", "western-mediterranean", 1);
    placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    expect(planNavalMove(G, "UK", "north-atlantic", "eastern-mediterranean")).toMatchObject({ok: true});
  });
});
