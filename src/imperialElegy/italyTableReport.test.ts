/**
 * 22.1 / 22.3.1 — every Italy-table result carries a public report so the
 * narrative rows (A Lost Dream, Uprising, Internal War, Nationalist Wave, the
 * Kingdom rows) have a board visual instead of only a log line.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {italyTable} from "./engine/greatWar";

const makeCtx = (roll: number): Ctx => ({
  playerID: "0",
  random: {Die: () => roll},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx(3));

describe("22.1/22.3.1 Italy-table report", () => {
  test("a minor-table result records the roll, DRM and printed text", () => {
    const G = fresh();
    italyTable(G, makeCtx(4), "GE");
    expect(G.italyTableReport).toMatchObject({
      power: "GE",
      table: "minor",
      roll: 4,
      drm: 0,
      total: 4,
      turn: 1,
    });
    expect(G.italyTableReport?.resultEn).toMatch(/Internal Italian War/);
    expect(G.italyTableReport?.resultZh).toMatch(/意大利内战/);
    expect(G.italyTableReport?.id).toContain("minor:");
  });

  test("the Kingdom table also reports its narrative rows", () => {
    const G = fresh();
    G.persistent.italyUnified = true;
    italyTable(G, makeCtx(1), "GE");
    expect(G.italyTableReport).toMatchObject({
      table: "kingdom",
      roll: 1,
      total: 1,
    });
    expect(G.italyTableReport?.resultEn).toMatch(/King Vacillates/);
    expect(G.italyTableReport?.resultZh).toMatch(/国王犹豫不决/);
  });

  test("the turn-5 Kingdom DRM is part of the report", () => {
    const G = fresh();
    G.persistent.italyUnified = true;
    G.turn = 5;
    italyTable(G, makeCtx(1), "GE");
    expect(G.italyTableReport).toMatchObject({roll: 1, drm: 1, total: 2});
  });
});
