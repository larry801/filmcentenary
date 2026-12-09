/**
 * The prep discard for +1 stability is a "draw one card at random" move, not a
 * "pick a card" move: it used to accept a card from the client, so a player could
 * dump the worst card and keep the good one.  It now resolves the card from
 * `ctx.random`, so its arguments cannot name a card at all.
 *
 * The diplomacy transfer (11.1) is a **formal agreement** covered by
 * `negotiation.test.ts`, not a one-way gift.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {discardForStability} from "./moves";

const seat = (power: Power): string => String(POWERS.indexOf(power));

/**
 * `Die(sides)` is 1-based, so a face of `n` selects index `n - 1`; the list's last
 * value repeats once it runs out.
 */
const makeCtx = (faces: number[] = [], power: Power = "GE"): Ctx => {
  let index = 0;
  return {
    playerID: seat(power),
    random: {
      Die: (sides: number) => Math.min(sides, faces[Math.min(index++, faces.length - 1)] ?? 1),
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 2,
    phase: "prep",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** A deliberate hand so the index each test selects is unambiguous. */
const FIXED_HAND = ["IE-A018", "IE-A019", "IE-A020"];

describe("prep discard for stability is a random draw", () => {
  test("the die selects the discarded card, not the caller", () => {
    const G = fresh();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.stability = 2;
    G.powers.GE.hand = [...FIXED_HAND];
    const before = G.powers.GE.stability;

    // Face 2 selects hand index 1.
    expect(discardForStability(G, makeCtx([2]))).toBeUndefined();

    expect(G.powers.GE.hand).toEqual([FIXED_HAND[0], FIXED_HAND[2]]);
    expect(G.powers.GE.hand).not.toContain(FIXED_HAND[1]);
    expect(G.powers.GE.stability).toBe(before + 1);
    expect(G.powers.GE.flags.prepStability).toBe(true);
    expect(G.log.find((entry) => entry.key === "prepStabilityDiscard")?.args?.card).toBe(FIXED_HAND[1]);
  });

  test("a different die face discards a different card", () => {
    const G = fresh();
    G.phase = "prep";
    G.powers.GE.hand = [...FIXED_HAND];

    expect(discardForStability(G, makeCtx([3]))).toBeUndefined();
    expect(G.powers.GE.hand).toEqual([FIXED_HAND[0], FIXED_HAND[1]]);
  });

  test("mandatory events and home cards are never drawn", () => {
    const G = fresh();
    G.phase = "prep";
    // The mandatory card sits first; an unclamped draw would take it.
    const mandatory = G.powers.GE.hand.find((id) => cardById(id).type === "mandatory")!;
    const home = G.powers.GE.homeCards[0];
    G.powers.GE.hand = [mandatory, home, "IE-A019"];

    expect(discardForStability(G, makeCtx([1]))).toBeUndefined();
    expect(G.powers.GE.hand).toContain(mandatory);
    expect(G.powers.GE.hand).toContain(home);
    expect(G.powers.GE.hand).not.toContain("IE-A019");
  });

  test("only one discard is allowed per prep phase", () => {
    const G = fresh();
    G.phase = "prep";
    G.powers.GE.hand = [...FIXED_HAND];
    expect(discardForStability(G, makeCtx([1]))).toBeUndefined();
    expect(discardForStability(G, makeCtx([1]))).toBe(INVALID_MOVE);
  });

  test("with no eligible card the move is refused instead of crashing", () => {
    const G = fresh();
    G.phase = "prep";
    G.powers.GE.hand = [G.powers.GE.homeCards[0]];
    expect(discardForStability(G, makeCtx([1]))).toBe(INVALID_MOVE);
    expect(G.powers.GE.flags.prepStability).toBeFalsy();
  });

  test("outside the prep phase the move is refused", () => {
    const G = fresh();
    G.phase = "action";
    G.powers.GE.hand = [...FIXED_HAND];
    expect(discardForStability(G, makeCtx([1]))).toBe(INVALID_MOVE);
  });
});
