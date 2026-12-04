/**
 * Every way a naval battle may be refused, as a code.
 *
 * The naval Orders row used to ask only "is an enemy fleet adjacent", ignoring
 * the phase, the turn and CP: it was clickable at 0 CP and the click then
 * cancelled silently.  The map rings and the refusal toast each carried their
 * own copy of the GW/CP logic.  `navalBattleBlocker` is the one answer they all
 * read now, and these tests pin it to the same shape as the land gate.
 *
 * The engine is deliberately untouched: `beginNavalBattle` refuses only "no
 * ship of mine can fight".  Adjacency and 19.0's "a neighbouring enemy fleet is
 * a battle" are the board's question, so they live in `navalBattleStatus.ts`.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {navalUnitsIn} from "./engine/rules";
import {
  legalNavalBattleTargets,
  navalBattleBlocker,
  navalBattleUnitsHere,
} from "./components/navalBattleStatus";

const makeCtx = (): Ctx => ({
  playerID: "1",
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const fresh = (power: "UK" | "GE" = "UK"): ImperialElegyState => {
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

const warState = (attacker: "UK" | "FR", defender: "UK" | "FR"): WarState => ({
  attacker, defender, attackerAllies: [], defenderAllies: [], attackerMinors: [], defenderMinors: [],
  warAim: "conquest", objectives: [], status: "maneuver", budgets: {UK: 6, FR: 6},
  initiative: [attacker, defender], treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
} as unknown as WarState);

/** A limited war between the UK and France with London facing the Atlantic. */
const wartime = (): ImperialElegyState => {
  const G = fresh("UK");
  G.phase = "wartime";
  G.war = warState("UK", "FR");
  clear(G, "london", "north-atlantic");
  placeUnit(G, "UK", "squadron", "london", 2);
  placeUnit(G, "FR", "squadron", "north-atlantic", 2);
  return G;
};

const gate = {canAct: true, cp: 4, gw: false};

/** A live Great War with the UK on the Entente and France in the Alliance. */
const greatWar = (G: ImperialElegyState): void => {
  G.phase = "gwManeuver";
  G.gw = {
    active: true, turn: 1, order: ["UK", "FR"], belligerents: ["UK", "FR"], neutrals: ["GE", "AU", "RU", "OT"],
    te: ["UK"], ta: ["FR"], usIn: false, italyIn: false,
  } as unknown as GreatWarState;
};

describe("navalBattleBlocker: the shared refusal codes", () => {
  test("a limited-war enemy fleet in the adjacent box is a battle", () => {
    const G = wartime();
    expect(navalBattleBlocker(G, "UK", "london", "wartime", gate)).toBeNull();
  });

  test("no enemy fleet next door is reported as the empty sea", () => {
    const G = wartime();
    clear(G, "north-atlantic");
    expect(navalBattleBlocker(G, "UK", "london", "wartime", gate))
      .toEqual({code: "no-enemy-fleet"});
  });

  test("0 CP is the budget, not an empty sea", () => {
    const G = wartime();
    expect(navalBattleBlocker(G, "UK", "london", "wartime", {...gate, cp: 0}))
      .toEqual({code: "needs-cp", cp: 1});
  });

  test("an off-turn seat is told whose impulse it is", () => {
    const G = wartime();
    expect(navalBattleBlocker(G, "UK", "london", "wartime", {...gate, canAct: false}))
      .toEqual({code: "not-your-turn"});
  });

  test("a pending decision outranks the turn", () => {
    const G = wartime();
    G.pending = {id: "d", kind: "confirm", power: "UK", prompt: "p", options: [], createdAt: 1};
    expect(navalBattleBlocker(G, "UK", "london", "wartime", {...gate, canAct: false}))
      .toEqual({code: "pending-decision"});
  });

  test("an open battle blocks a second one", () => {
    const G = wartime();
    G.battle = {} as never;
    expect(navalBattleBlocker(G, "UK", "london", "wartime", gate))
      .toEqual({code: "battle-in-progress"});
  });

  test("a land garrison has nothing to fight with", () => {
    const G = fresh("GE");
    // Berlin holds an army and an elite corps, no ship.
    expect(navalBattleUnitsHere(G, "GE", "berlin")).toEqual([]);
    expect(navalBattleBlocker(G, "GE", "berlin", "action", gate))
      .toEqual({code: "no-commanded-naval-unit"});
  });

  test("the end phase has no naval action", () => {
    const G = fresh("UK");
    expect(navalBattleBlocker(G, "UK", "london", "end", gate))
      .toEqual({code: "wrong-phase"});
  });
});

describe("navalBattleBlocker: the Great War allowance", () => {
  const gw = (): ImperialElegyState => {
    const G = fresh("UK");
    clear(G, "london", "north-atlantic");
    placeUnit(G, "UK", "squadron", "london", 2);
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    greatWar(G);
    return G;
  };

  test("an empty budget is the Great War allowance, not the phase", () => {
    const G = gw();
    G.powers.UK.gwBudget = 0;
    expect(navalBattleBlocker(G, "UK", "london", "gwManeuver", {...gate, gw: true}))
      .toEqual({code: "gw", reason: "budget"});
  });

  test("a funded budget with an enemy fleet is a battle", () => {
    const G = gw();
    G.powers.UK.gwBudget = 4;
    expect(navalBattleBlocker(G, "UK", "london", "gwManeuver", {...gate, gw: true})).toBeNull();
  });

  test("a Great War neutral non-player fleet is named, not absent", () => {
    const G = fresh("UK");
    clear(G, "london", "north-atlantic");
    placeUnit(G, "UK", "squadron", "london", 2);
    // 32.3: a neutral non-player may not be attacked, but it is visibly there.
    placeUnit(G, "Denmark", "squadron", "north-atlantic", 1);
    greatWar(G);
    G.powers.UK.gwBudget = 4;
    expect(navalBattleBlocker(G, "UK", "london", "gwManeuver", {...gate, gw: true}))
      .toEqual({code: "foreign-not-belligerent", space: "north-atlantic"});
  });
});

describe("legalNavalBattleTargets: only a hostile fleet is a target", () => {
  test("an ally's fleet in the box offers no battle", () => {
    const G = fresh("UK");
    clear(G, "london", "north-atlantic");
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    G.powers.UK.alliance = "teAligned";
    G.powers.FR.alliance = "teAligned";
    expect(legalNavalBattleTargets(G, "UK", "london")).toEqual([]);
  });

  test("the seat's own fleet in the box offers no battle", () => {
    const G = fresh("UK");
    clear(G, "london", "north-atlantic");
    placeUnit(G, "UK", "squadron", "north-atlantic", 2);
    expect(legalNavalBattleTargets(G, "UK", "london")).toEqual([]);
  });

  test("a controlled minor's fleet is friendly", () => {
    const G = fresh("UK");
    clear(G, "london", "north-atlantic");
    placeUnit(G, "Greece", "squadron", "north-atlantic", 2);
    G.spaces.greece.control = "Greece";
    G.spaces.greece.ally = "UK";
    expect(legalNavalBattleTargets(G, "UK", "london")).toEqual([]);
  });

  test("an enemy fleet in the box is listed", () => {
    const G = wartime();
    expect(legalNavalBattleTargets(G, "UK", "london")).toEqual(["north-atlantic"]);
    // The engine's own attacker filter agrees about the ships available.
    expect(navalBattleUnitsHere(G, "UK", "london").length).toBe(1);
    expect(navalUnitsIn(G, "north-atlantic").map((u) => u.owner)).toEqual(["FR"]);
  });
});
