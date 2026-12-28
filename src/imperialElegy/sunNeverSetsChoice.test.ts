/**
 * UK home card #3 "Sun Never Sets": the printed card has no "OR".  It resolves
 * all of its clauses: +1 stability (declared effect), a free ship (squadron or
 * dreadnought, chosen when both are legal), 2 CP for EF/pacification/naval
 * movement, the Indian Stability flip, 2 CP for Indian army/India-or-Bengal EF,
 * and the Indian Fort placement/upgrade.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {freeGrantCp, navalUnitsIn} from "./engine/rules";
import {placeUnit, removeUnit} from "./engine/effects";
import {buildEf, constructFleet, navalMove, playCard, recruit, resolvePending} from "./moves";

const makeCtx = (playerID: string | null = "1"): Ctx =>
  ({
    playerID,
    random: {Die: () => 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const clearUnits = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...navalUnitsIn(G, space)]) removeUnit(G, unit.id);
};

/** UK's action impulse with Sun Never Sets in hand and no ordinary CP. */
const uk = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(seat("UK")));
  G.phase = "action";
  G.activePower = "UK";
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.cpRemaining = 0;
  G.powers.UK.flags.actionCpSpentThisImpulse = false;
  G.powers.UK.hand = ["IE-H-UK-3"];
  G.powers.UK.selectedHomeCard = "IE-H-UK-3";
  return G;
};

const playSun = (G: ImperialElegyState): void => {
  expect(playCard(G, makeCtx(seat("UK")), "IE-H-UK-3", "event")).toBeUndefined();
};

const answer = (G: ImperialElegyState, optionId: string): void => {
  expect(resolvePending(G, makeCtx(seat("UK")), optionId)).toBeUndefined();
};

describe("UK-3 Sun Never Sets resolves every printed clause", () => {
  test("with only a squadron legal, the ship and both India halves resolve immediately", () => {
    const G = uk();
    clearUnits(G, "london");
    G.powers.UK.indiaStable = false;
    playSun(G);
    expect(G.pending).toBeNull();
    expect(navalUnitsIn(G, "london")).toHaveLength(1);
    expect(navalUnitsIn(G, "london")[0].kind).toBe("squadron");
    expect(G.powers.UK.indiaStable).toBe(true);
    expect(G.spaces.india.fort).toMatchObject({power: "UK", level: 1, indian: true});
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(2);
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(2);
  });

  test("upgrades an existing level-1 Indian fort to level 2", () => {
    const G = uk();
    clearUnits(G, "london");
    G.spaces.india.fort = {power: "UK", level: 1, indian: true};
    playSun(G);
    expect(G.spaces.india.fort).toMatchObject({power: "UK", level: 2, indian: true});
    expect(G.powers.UK.indiaStable).toBe(true);
    expect(G.powers.UK.flags.freeOperationCp).toBe(2);
    expect(G.powers.UK.flags.freeIndianCp).toBe(2);
  });

  test("offers the printed squadron-or-dreadnought choice when both are legal, then resolves both halves", () => {
    const G = uk();
    clearUnits(G, "london");
    G.powers.UK.indiaStable = false;
    G.persistent.dreadnoughts = true;
    playSun(G);
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.context?.stage).toBe("fleet");
    expect(G.pending?.options.map((option) => option.id)).toEqual(["squadron", "dreadnought"]);
    answer(G, "dreadnought");
    expect(navalUnitsIn(G, "london")).toHaveLength(1);
    expect(navalUnitsIn(G, "london")[0].kind).toBe("dreadnought");
    expect(G.powers.UK.indiaStable).toBe(true);
    expect(G.spaces.india.fort).toMatchObject({power: "UK", level: 1, indian: true});
    expect(G.powers.UK.flags.freeOperationCp).toBe(2);
    expect(G.powers.UK.flags.freeIndianCp).toBe(2);
  });

  test("still cannot restore the stable marker or Indian Fort after India is independent", () => {
    const G = uk();
    clearUnits(G, "london");
    G.powers.UK.indiaIndependent = true;
    G.powers.UK.indiaStable = false;
    playSun(G);
    expect(G.powers.UK.indiaStable).toBe(false);
    expect(G.spaces.india.fort).toBeNull();
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(0);
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(2);
    expect(navalUnitsIn(G, "london")).toHaveLength(1);
  });
});

describe("the two Sun Never Sets grants are restricted", () => {
  test("the Indian grant pays for an Indian army step", () => {
    const G = uk();
    // The Indian army cap is already full at setup, so pin the refit path: a
    // reduced Indian army adds no counter and is a legal 1 CP step.
    const indian = Object.values(G.units).find(
      (unit) => unit.owner === "UK" && unit.flags?.indian === true && unit.space === "india",
    );
    expect(indian).toBeDefined();
    indian!.steps = 1;
    G.powers.UK.flags.freeIndianCp = 2;
    expect(recruit(G, makeCtx(seat("UK")), "india", "army", 1)).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(1);
    expect(G.cpRemaining).toBe(0);
  });

  test("the Indian grant pays for an EF built in India or Bengal", () => {
    const G = uk();
    G.powers.UK.flags.freeIndianCp = 2;
    expect(buildEf(G, makeCtx(seat("UK")), "india")).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(0);
  });

  test("the Indian grant never pays for a British army or a fleet", () => {
    const G = uk();
    G.powers.UK.flags.freeIndianCp = 2;
    G.spaces.london.control = "UK";
    expect(recruit(G, makeCtx(seat("UK")), "london", "army", 1)).toBe(INVALID_MOVE);
    expect(constructFleet(G, makeCtx(seat("UK")), "london", "squadron")).toBe(INVALID_MOVE);
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(2);
  });

  test("the operation grant pays for naval movement and an EF, but not a fleet", () => {
    const G = uk();
    G.powers.UK.flags.freeOperationCp = 2;
    const ship = placeUnit(G, "UK", "squadron", "london", 2);
    expect(navalMove(G, makeCtx(seat("UK")), [ship.id], "north-atlantic")).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(1);
    expect(buildEf(G, makeCtx(seat("UK")), "london")).toBe(INVALID_MOVE);
    G.powers.UK.flags.freeOperationCp = 2;
    expect(buildEf(G, makeCtx(seat("UK")), "london")).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(0);
    G.powers.UK.flags.freeOperationCp = 2;
    expect(constructFleet(G, makeCtx(seat("UK")), "london", "squadron")).toBe(INVALID_MOVE);
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(2);
  });
});
