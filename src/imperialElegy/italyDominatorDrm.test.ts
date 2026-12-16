/**
 * Rule 22.1: "DRMs: The player who dominates the Italy Flashpoint may apply a
 * -2 DRM." The dominator is asked in the live (interactive) path and may
 * decline; applying it turns a 2 on the Italian Minor Power Table into a 0
 * ("A Lost Dream").  A non-interactive call keeps the deterministic default.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {flashpointController} from "./engine/rules";
import {ITALY_TABLE_CARD, italyTable} from "./engine/greatWar";
import {resolvePending} from "./moves";

const makeCtx = (dice: number | number[], playerID: string | null = "0"): Ctx => {
  const values = Array.isArray(dice) ? dice : [dice];
  let index = 0;
  return {
    playerID,
    random: {
      Die: () => values[Math.min(index++, values.length - 1)] ?? 3,
      Number: () => 1,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPlayers: () => undefined,
      setActivePlayers: () => undefined,
      setPhase: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const dominatedByGE = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  for (const id of ["lombardy", "tuscany", "rome", "naples"] as const) G.spaces[id].control = "GE";
  return G;
};

test("the dominator is asked before the roll and may apply the -2 DRM for another player's roller", () => {
  const G = dominatedByGE();
  expect(flashpointController(G, "italy")).toEqual(["GE"]);
  expect(italyTable(G, makeCtx(2, seat("UK")), "UK", {interactive: true})).toBe(false);
  expect(G.pending?.kind).toBe("italyDominatorDrm");
  // The decision belongs to the dominator GE, not to the rolling player UK.
  expect(G.pending?.power).toBe("GE");
  expect(G.pending?.options.map((o) => o.id)).toEqual(["apply", "decline"]);

  expect(resolvePending(G, makeCtx(2, seat("GE")), "apply")).toBeUndefined();
  // Roll 2 with the dominator's -2 DRM = 0 -> A Lost Dream removes the card.
  expect(G.italyTableReport).toMatchObject({table: "minor", roll: 2, drm: -2, total: 0});
  expect(G.removed).toContain(ITALY_TABLE_CARD);
  expect(G.persistent.italyUnified).toBeFalsy();
});

test("the dominator may decline the -2 DRM", () => {
  const G = dominatedByGE();
  expect(italyTable(G, makeCtx(2, seat("UK")), "UK", {interactive: true})).toBe(false);
  expect(G.pending?.kind).toBe("italyDominatorDrm");
  expect(resolvePending(G, makeCtx(2, seat("GE")), "decline")).toBeUndefined();
  // Roll 2 without the -2 DRM remains the Petition for Aid row.
  expect(G.italyTableReport).toMatchObject({table: "minor", roll: 2, drm: 0, total: 2});
  expect(G.removed).not.toContain(ITALY_TABLE_CARD);
});

test("a dominated call without interaction applies the -2 automatically", () => {
  const G = dominatedByGE();
  expect(italyTable(G, makeCtx(2, seat("UK")), "UK")).toBe(true);
  expect(G.italyTableReport).toMatchObject({table: "minor", roll: 2, drm: -2, total: 0});
  expect(G.removed).toContain(ITALY_TABLE_CARD);
});
