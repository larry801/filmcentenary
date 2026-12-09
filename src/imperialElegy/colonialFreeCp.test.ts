/**
 * The printed "free CP" grants A088 Our Place in the Sun (5 CP) and UK-3 Sun
 * Never Sets (2 CP), which used to be flags nothing read. Both pay only for
 * colonial actions, so the grant drains before the ordinary wallet and is
 * unusable elsewhere.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {freeColonialCp, freeGrantCp, landUnitsIn, navalUnitsIn} from "./engine/rules";
import {buildEf, constructFleet, navalMove, pacify, pass, placeInfluence, playCard, recruit, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "1"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const clearUnits = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...landUnitsIn(G, space), ...navalUnitsIn(G, space)]) removeUnit(G, unit.id);
};

/** UK's action impulse with a clean London and no ordinary CP left. */
const uk = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "UK";
  G.pending = null;
  G.battle = null;
  G.cpRemaining = 0;
  G.powers.UK.flags.actionCpSpentThisImpulse = false;
  clearUnits(G, "london");
  clearUnits(G, "north-atlantic");
  return G;
};

describe("A088 / UK-3 spendable colonial CP", () => {
  test("the grant pays for a fleet before the ordinary wallet", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 5;
    G.spaces.london.control = "UK";
    expect(constructFleet(G, makeCtx([], seat("UK")), "london", "squadron")).toBeUndefined();
    expect(navalUnitsIn(G, "london")).toHaveLength(1);
    // 2 CP came from the grant, nothing from the (empty) wallet.
    expect(freeColonialCp(G, "UK")).toBe(3);
    expect(G.cpRemaining).toBe(0);
  });

  test("the wallet covers the rest once the grant runs out", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 1;
    G.cpRemaining = 4;
    expect(constructFleet(G, makeCtx([], seat("UK")), "london", "squadron")).toBeUndefined();
    expect(freeColonialCp(G, "UK")).toBe(0);
    expect(G.cpRemaining).toBe(3);
  });

  test("the grant pays for an expeditionary force and pacification", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 4;
    expect(buildEf(G, makeCtx([], seat("UK")), "london")).toBeUndefined();
    expect(freeColonialCp(G, "UK")).toBe(2);
    G.spaces.egypt.control = null;
    G.spaces.egypt.influence = "UK";
    // 12.5's influence marker is not printed on these cards; use a colony the
    // power influences, with a land unit for 12.11.
    placeUnit(G, "UK", "army", "egypt", 2);
    expect(pacify(G, makeCtx([], seat("UK")), "egypt")).toBeUndefined();
    expect(freeColonialCp(G, "UK")).toBe(1);
  });

  test("the grant pays for naval movement", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 3;
    const ship = placeUnit(G, "UK", "squadron", "london", 2);
    expect(navalMove(G, makeCtx([], seat("UK")), [ship.id], "north-atlantic")).toBeUndefined();
    expect(freeColonialCp(G, "UK")).toBe(2);
    expect(G.cpRemaining).toBe(0);
  });

  test("the grant never pays for a non-colonial action", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 5;
    // 12.5 influence is not on the printed list.
    expect(placeInfluence(G, makeCtx([], seat("UK")), "egypt")).toBe(INVALID_MOVE);
    // 12.2 recruitment is not either, and the wallet is empty.
    expect(recruit(G, makeCtx([], seat("UK")), "london", "army", 1)).toBe(INVALID_MOVE);
    expect(freeColonialCp(G, "UK")).toBe(5);
  });

  test("a refused colonial action spends nothing", () => {
    const G = uk();
    G.powers.UK.flags.freeColonialCp = 5;
    // London already has four ships: the port is full, so the build is refused.
    for (let i = 0; i < 4; i += 1) placeUnit(G, "UK", "squadron", "london", 2);
    expect(constructFleet(G, makeCtx([], seat("UK")), "london", "squadron")).toBe(INVALID_MOVE);
    expect(freeColonialCp(G, "UK")).toBe(5);
  });
});

/**
 * The reported bug (Sun Never Sets ended the UK's impulse without spending its
 * 2 CP): an event granting no ordinary CP hands the impulse on under 12.0, and
 * the tail only read `cpRemaining`. The grants are named fields
 * (`freeColonialCp`, `freeOperationCp`, `freeIndianCp`), so they must hold it open.
 */
describe("the printed free-CP grant keeps the impulse open (12.0)", () => {
  test("Sun Never Sets does not hand the impulse over before its 2 CP are spent", () => {
    const G = uk();
    const ctx = makeCtx([], seat("UK"));
    G.powers.UK.hand.push("IE-H-UK-3");
    expect(playCard(G, ctx, "IE-H-UK-3", "event")).toBeUndefined();
    // The event opens its printed choice; the 2 CP arrive with the answer.
    expect(G.pending?.options.map((o) => o.id)).toContain("naval");
    expect(resolvePending(G, ctx, "naval")).toBeUndefined();
    // Still the UK's impulse: the printed "then spend 2 CP" is not optional.
    expect(G.activePower).toBe("UK");
    expect(G.cpRemaining).toBe(0);
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(2);
  });

  test("the India half keeps the impulse open for its 2 Indian CP too", () => {
    const G = uk();
    const ctx = makeCtx([], seat("UK"));
    G.powers.UK.hand.push("IE-H-UK-3");
    expect(playCard(G, ctx, "IE-H-UK-3", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "india")).toBeUndefined();
    expect(G.activePower).toBe("UK");
    expect(freeGrantCp(G, "UK", "freeIndianCp")).toBe(2);
  });

  test("Our Place in the Sun does not hand the impulse over before its 5 CP are spent", () => {
    const G = uk();
    G.powers.UK.hand.push("IE-A088");
    expect(playCard(G, makeCtx([], seat("UK")), "IE-A088", "event")).toBeUndefined();
    expect(G.activePower).toBe("UK");
    expect(freeGrantCp(G, "UK", "freeColonialCp")).toBe(5);
  });

  test("the grant is spendable in that same impulse", () => {
    const G = uk();
    const ctx = makeCtx([], seat("UK"));
    G.powers.UK.hand.push("IE-H-UK-3");
    expect(playCard(G, ctx, "IE-H-UK-3", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "naval")).toBeUndefined();
    // The event's own free build leaves a squadron in London; the grant pays its
    // naval movement, one printed "operation" action.
    const ship = navalUnitsIn(G, "london")[0];
    expect(ship).toBeDefined();
    expect(navalMove(G, ctx, [ship.id], "north-atlantic")).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(1);
    expect(G.cpRemaining).toBe(0);
  });

  test("handing the impulse over forfeits the unspent grant", () => {
    const G = uk();
    const ctx = makeCtx([], seat("UK"));
    G.powers.UK.hand.push("IE-H-UK-3");
    expect(playCard(G, ctx, "IE-H-UK-3", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "naval")).toBeUndefined();
    // Another seat still holds a card, so the impulse hands over, not the phase.
    G.powers.GE.hand.push("IE-A001");
    expect(pass(G, ctx)).toBeUndefined();
    expect(G.activePower).not.toBe("UK");
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(0);
  });
});
