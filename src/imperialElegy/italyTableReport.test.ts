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

  test("a save carrying only flags.italyUnified still rolls the Kingdom table", () => {
    const G = fresh();
    // 22.2: `unifyItaly` writes both fields; a hand-corrected or legacy save may
    // carry only one, and the table must read the same truth as the war rules.
    G.flags.italyUnified = true;
    italyTable(G, makeCtx(1), "GE");
    expect(G.italyTableReport).toMatchObject({table: "kingdom"});
    // The reverse: only the persistent marker, with no matching flag.
    const other = fresh();
    other.persistent.italyUnified = true;
    italyTable(other, makeCtx(2), "GE");
    expect(other.italyTableReport).toMatchObject({table: "kingdom"});
  });

  test("the dominator's automatic −2 marks the report, a chosen one does not", () => {
    const dominated = (): ImperialElegyState => {
      const G = fresh();
      for (const id of ["lombardy", "tuscany", "rome", "naples"] as const) G.spaces[id].control = "GE";
      return G;
    };
    const automatic = dominated();
    italyTable(automatic, makeCtx(2), "UK");
    expect(automatic.italyTableReport).toMatchObject({drm: -2, engineDefault: true});

    const chosen = dominated();
    italyTable(chosen, makeCtx(2), "UK", {interactive: true, dominatorDrm: "apply"});
    expect(chosen.italyTableReport).toMatchObject({drm: -2, engineDefault: false});

    const declined = dominated();
    italyTable(declined, makeCtx(2), "UK", {interactive: true, dominatorDrm: "decline"});
    expect(declined.italyTableReport).toMatchObject({drm: 0, engineDefault: false});
  });
});
