/**
 * Rule 19.4 — after the first two mine hits the attacker may ignore remaining
 * hits by retreating immediately.  The choice comes before the battle dice and
 * any loss (19.3 step 1): retreat caps mines at two and cancels the battle
 * result, continuing keeps every hit.  From a hostile attacked-from box retreat
 * is impossible and 19.7 eliminates the force; `declinePending` defaults to
 * continue so unattended play never stalls.
 */

import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {navalUnitsIn} from "./engine/rules";
import {beginNavalBattle, MINE_RETREAT_HITS, resolveBattleRoll} from "./engine/combat";
import {declinePending, resolvePending} from "./moves";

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

const seat = (power: Power): string => String(POWERS.indexOf(power));

const warState = (attacker: Power, defender: Power): WarState => ({
  attacker,
  defender,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: "conquest",
  objectives: [],
  status: "maneuver",
  budgets: {},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: 1,
} as unknown as WarState);

const clearNaval = (G: ImperialElegyState): void => {
  for (const unit of Object.values(G.units)) if (unit.naval) removeUnit(G, unit.id);
};

/** UK attacks FR-held Brittany (no fort) from the North Atlantic, turn 4. */
const fixture = (): {G: ImperialElegyState; ctx: Ctx; uk: string[]} => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "UK";
  G.turnIndex = 0;
  G.passed = [];
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.cpRemaining = 6;
  G.war = warState("UK", "FR");
  G.turn = 4; // four mine dice
  for (const power of POWERS) {
    G.powers[power].hand = [];
    G.powers[power].gwCard = null;
  }
  clearNaval(G);
  G.spaces.brittany.control = "FR";
  G.spaces.brittany.fort = null;
  placeUnit(G, "FR", "squadron", "brittany", 2);
  // Hold the battle at the pre-dice card window so the test supplies the dice.
  G.powers.UK.hand = ["IE-A061"];
  const uk = [
    placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
    placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
  ];
  return {G, ctx: makeCtx([], seat("UK")), uk};
};

/** Start the battle and stop before the roll (the card window is discarded). */
const beginAndHold = (G: ImperialElegyState, ctx: Ctx) => {
  const battle = beginNavalBattle(G, ctx, "UK", "north-atlantic", "brittany");
  if (!battle) throw new Error("naval battle did not start");
  G.pending = null;
  return battle;
};

const mineLog = (G: ImperialElegyState) =>
  G.log.filter((entry) => entry.key === "mineRetreat").pop();

describe("19.4 mine retreat option", () => {
  test("three or more mine hits offer the attacker the two-hit retreat", () => {
    const {G, ctx} = fixture();
    beginAndHold(G, ctx);
    // 19.3 step 1: the mine dice come first, so the battle dice are still unrolled.
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(G.battle?.mines).toBe(4);
    expect(G.pending?.kind).toBe("mineRetreat");
    expect(G.pending?.power).toBe("UK");
    expect(G.pending?.options.map((option) => option.id)).toEqual(["continue", "retreat"]);
    expect(G.pending?.context?.mines).toBe(4);
  });

  test("retreating keeps only the first two hits and ends the attack", () => {
    const {G, ctx, uk} = fixture();
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(resolvePending(G, makeCtx([], seat("UK")), "retreat")).toBeUndefined();
    expect(G.battle).toBeNull();
    expect(G.pending).toBeNull();
    const entry = mineLog(G);
    expect(entry?.args?.hits).toBe(MINE_RETREAT_HITS);
    expect(entry?.args?.ignored).toBe(2);
    expect(navalUnitsIn(G, "brittany").some((unit) => unit.owner === "UK")).toBe(false);
    const survivors = navalUnitsIn(G, "north-atlantic").filter((unit) => unit.owner === "UK");
    expect(survivors.length).toBe(1);
    expect(G.units[uk[0]] ?? G.units[uk[1]]).toBeDefined();
    expect(G.log.filter((entry2) => entry2.key === "battleRoll").pop()?.args?.mines).toBeUndefined();
    expect(G.units[navalUnitsIn(G, "brittany")[0].id]?.steps).toBe(2);
  });

  test("continuing keeps every mine hit and the dice result", () => {
    const {G, ctx} = fixture();
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(resolvePending(G, makeCtx([], seat("UK")), "continue")).toBeUndefined();
    expect(mineLog(G)).toBeUndefined();
    expect(G.log.filter((entry) => entry.key === "battleRoll").pop()?.args?.mines).toBe(4);
    expect(navalUnitsIn(G, "north-atlantic").some((unit) => unit.owner === "UK")).toBe(false);
  });

  test("exactly two hits leave no retreat choice (nothing to ignore)", () => {
    const {G, ctx} = fixture();
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 1, 1, 1, 1], seat("UK")));
    expect(G.log.filter((entry) => entry.key === "battleRoll").pop()?.args?.mines).toBe(2);
    expect(mineLog(G)).toBeUndefined();
    expect(G.pending?.kind).not.toBe("mineRetreat");
  });

  test("the choice is still offered when the attacked-from box holds a hostile fleet", () => {
    const {G, ctx} = fixture();
    G.spaces.brittany.control = "FR";
    // A hostile fleet holds the attacked-from box, but the choice is still 19.4's.
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(G.battle?.mines).toBe(4);
    expect(G.pending?.kind).toBe("mineRetreat");
    expect(G.pending?.options.map((option) => option.id)).toEqual(["continue", "retreat"]);
  });

  test("retreating with no route home takes two hits and eliminates the stranded force (19.7)", () => {
    const {G, ctx, uk} = fixture();
    G.spaces.brittany.control = "FR";
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    beginAndHold(G, ctx);
    // A real port attack leaves the ships in port while the origin is hostile-held.
    for (const id of uk) {
      G.spaces["north-atlantic"].units = G.spaces["north-atlantic"].units.filter((entry) => entry !== id);
      G.spaces.brittany.units.push(id);
      G.units[id].space = "brittany";
    }
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(G.pending?.kind).toBe("mineRetreat");
    expect(resolvePending(G, makeCtx([], seat("UK")), "retreat")).toBeUndefined();
    expect(G.battle).toBeNull();
    expect(G.pending).toBeNull();
    expect(mineLog(G)?.args?.hits).toBe(MINE_RETREAT_HITS);
    // 19.7: "Units that cannot retreat are eliminated", so the retreat still costs.
    expect(navalUnitsIn(G, "north-atlantic").some((unit) => unit.owner === "UK")).toBe(false);
    expect(navalUnitsIn(G, "brittany").some((unit) => unit.owner === "UK")).toBe(false);
  });

  test("an attacker with no retreat route still fights on when continuing", () => {
    const {G, ctx} = fixture();
    G.spaces.brittany.control = "FR";
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(resolvePending(G, makeCtx([], seat("UK")), "continue")).toBeUndefined();
    expect(mineLog(G)).toBeUndefined();
    expect(G.log.filter((entry) => entry.key === "battleRoll").pop()?.args?.mines).toBe(4);
  });

  test("only the attacking seat may answer", () => {
    const {G, ctx} = fixture();
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(G.pending?.kind).toBe("mineRetreat");
    expect(resolvePending(G, makeCtx([], seat("FR")), "retreat")).toBe(INVALID_MOVE);
    expect(resolvePending(G, makeCtx([], seat("FR")), "continue")).toBe(INVALID_MOVE);
    expect(G.pending?.kind).toBe("mineRetreat");
    expect(resolvePending(G, ctx, "bogus")).toBe(INVALID_MOVE);
    expect(G.pending?.kind).toBe("mineRetreat");
  });

  test("declining is the deterministic full-hit resolution", () => {
    const {G, ctx} = fixture();
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(declinePending(G, makeCtx([], seat("UK")))).toBeUndefined();
    expect(mineLog(G)).toBeUndefined();
    expect(G.log.filter((entry) => entry.key === "battleRoll").pop()?.args?.mines).toBe(4);
  });

  test("the dreadnought quota applies to the two kept mine hits", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action";
    G.activePower = "UK";
    G.pending = null;
    G.pendingStack = [];
    G.battle = null;
    G.cpRemaining = 6;
    G.war = warState("UK", "FR");
    G.turn = 4;
    for (const power of POWERS) {
      G.powers[power].hand = [];
      G.powers[power].gwCard = null;
    }
    clearNaval(G);
    G.spaces.brittany.control = "FR";
    G.spaces.brittany.fort = null;
    placeUnit(G, "FR", "squadron", "brittany", 2);
    G.powers.UK.hand = ["IE-A061"];
    const dread = placeUnit(G, "UK", "dreadnought", "north-atlantic", 2).id;
    const squadron = placeUnit(G, "UK", "squadron", "north-atlantic", 2).id;
    const ctx = makeCtx([], seat("UK"));
    beginAndHold(G, ctx);
    resolveBattleRoll(G, makeCtx([4, 4, 4, 4, 1, 1], seat("UK")));
    expect(resolvePending(G, makeCtx([], seat("UK")), "retreat")).toBeUndefined();
    // More than half of two mine hits is two: both dreadnought steps.
    expect(G.units[dread]).toBeUndefined();
    expect(G.units[squadron]?.steps).toBe(2);
  });
});
