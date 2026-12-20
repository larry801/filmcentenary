/**
 * Rule 8.6 — the public MPIT / Alliance Resolution result published for the
 * result dialog.  Both 20.9 (end phase) and the action-phase Alliance System /
 * Shifting Alliances events write `G.allianceReport` with the influence, raw
 * dice, direction and box shift; the tie decision itself carries the dice as
 * public detail lines so other seats see what was rolled.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {beginEndPhase, playCard, resolveEnd, resolvePending} from "./moves";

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
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** The scenario setup leaves 1 neutral marker per power; most cases want a clean slate. */
const clearMpit = (G: ImperialElegyState): void => {
  for (const power of POWERS) G.powers[power].mpit = {te: 0, ta: 0, neutral: 0};
};

/** Start the live end phase and settle every 20.x decision, keeping the alliance tie for the test. */
const settleEndPhase = (
  G: ImperialElegyState,
  ctx: Ctx,
  pick: (kind: string, power: Power, optionIds: string[]) => string | undefined = () => undefined,
): void => {
  let guard = 0;
  while (G.pending !== null) {
    guard += 1;
    if (guard > 300) throw new Error("the end phase did not settle");
    const pending = G.pending;
    const optionIds = pending.options.map((option) => option.id);
    const choice = pick(pending.kind, pending.power, optionIds) ??
      optionIds.find((id) => id === "skip") ?? optionIds[0] ?? "";
    expect(resolvePending(G, {...ctx, playerID: seat(pending.power)}, choice)).toBeUndefined();
  }
};

const begin = (G: ImperialElegyState, ctx: Ctx): void => {
  // 20.9 is the only MPIT step in the end phase; start it directly to keep the
  // dice sequence focused on the alliance resolution.
  beginEndPhase(G, ctx);
};

describe("8.6 public alliance resolution report", () => {
  test("20.9 records influence, raw dice, totals and the box shift", () => {
    const G = fresh();
    G.phase = "end";
    clearMpit(G);
    G.powers.GE.mpit = {te: 2, ta: 1, neutral: 0};
    const ctx = makeCtx([3, 5]);
    resolveEnd(G, ctx);

    expect(G.allianceReport).toMatchObject({
      turn: G.turn - 1,
      source: "endPhase",
      italy: null,
      // 20.9 names the turn, so it records no card.
      card: null,
    });
    expect(G.allianceReport?.entries).toHaveLength(1);
    expect(G.allianceReport?.entries[0]).toMatchObject({
      power: "GE",
      influence: {te: 2, ta: 1, neutral: 0},
      dice: {te: 3, ta: 5, neutral: 0},
      totals: {te: 5, ta: 6, neutral: 0},
      direction: "ta",
      plannedSteps: 1,
      steps: 1,
      blocked: false,
      from: "neutral",
      to: "taAligned",
      tied: false,
      orderTotal: 3,
    });
  });

  test("a single-marker shift records no dice", () => {
    const G = fresh();
    G.phase = "end";
    clearMpit(G);
    G.powers.GE.mpit = {te: 5, ta: 0, neutral: 0};
    const ctx = makeCtx([]);
    resolveEnd(G, ctx);

    expect(G.allianceReport?.entries[0]).toMatchObject({
      power: "GE",
      influence: {te: 5, ta: 0, neutral: 0},
      dice: null,
      totals: {te: 5, ta: 0, neutral: 0},
      direction: "te",
      steps: 1,
      from: "neutral",
      to: "teAligned",
    });
  });

  test("nobody holding MPIT influence publishes no report", () => {
    const G = fresh();
    G.phase = "end";
    clearMpit(G);
    const ctx = makeCtx([]);
    resolveEnd(G, ctx);
    expect(G.allianceReport).toBeUndefined();
  });

  test("a tied 20.9 decision shows the dice publicly, then records the chosen direction", () => {
    const G = fresh();
    clearMpit(G);
    G.powers.GE.mpit = {te: 1, ta: 1, neutral: 0};
    const ctx = makeCtx([1, 1]);
    begin(G, ctx);
    const seen: string[] = [];
    let details: string[] = [];
    let detailsZh: string[] = [];
    settleEndPhase(G, ctx, (kind, _power, optionIds) => {
      seen.push(kind);
      if (kind === "allianceTie" && G.pending?.kind === "allianceTie") {
        details = G.pending.details ?? [];
        detailsZh = G.pending.detailsZh ?? [];
        return optionIds.includes("ta") ? "ta" : optionIds[0];
      }
      return undefined;
    });

    expect(seen).toContain("allianceTie");
    expect(details.join("\n")).toMatch(/Triple Entente: die 1 \+ influence 1 = 2/);
    expect(details.join("\n")).toMatch(/Triple Alliance: die 1 \+ influence 1 = 2/);
    expect(details.join("\n")).toMatch(/Tied for highest/);
    expect(detailsZh.join("\n")).toContain("骰点 1 + 影响力 1 = 2");

    expect(G.allianceReport?.entries[0]).toMatchObject({
      power: "GE",
      dice: {te: 1, ta: 1, neutral: 0},
      totals: {te: 2, ta: 2, neutral: 0},
      direction: "ta",
      tied: true,
      from: "neutral",
      to: "taAligned",
    });
  });

  test("a unified Italy gets its own column entry in the report", () => {
    const G = fresh();
    G.phase = "end";
    clearMpit(G);
    G.persistent.italyUnified = true;
    G.flags.italyUnified = true;
    G.persistent.italyAlliance = "neutral";
    G.italyMpit = {te: 1, ta: 1, neutral: 0};
    const ctx = makeCtx([3, 4]);
    resolveEnd(G, ctx);

    expect(G.allianceReport?.entries).toHaveLength(0);
    expect(G.allianceReport?.italy).toMatchObject({
      influence: {te: 1, ta: 1, neutral: 0},
      dice: {te: 3, ta: 4, neutral: 0},
      totals: {te: 4, ta: 5, neutral: 0},
      direction: "ta",
      plannedSteps: 1,
      steps: 1,
      blocked: false,
      from: "neutral",
      to: "taAligned",
    });
  });

  test("the action-phase card path publishes its own report and keeps the dice across a tie", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    G.pending = null;
    G.war = null;
    G.powers.GE.hand = ["IE-A015"];
    clearMpit(G);
    G.powers.GE.mpit = {te: 1, ta: 1, neutral: 0};
    const ctx = makeCtx([3, 3], seat("GE"));

    expect(playCard(G, ctx, "IE-A015", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, ctx, "te")).toBeUndefined();
    expect(G.pending?.kind).toBe("allianceTie");
    expect(G.pending?.details?.join("\n")).toMatch(/Triple Entente: die 3 \+ influence 1 = 4/);
    expect(G.allianceReport).toBeUndefined();
    expect(resolvePending(G, ctx, "te")).toBeUndefined();

    expect(G.pending).toBeNull();
    expect(G.allianceReport).toMatchObject({source: "card", turn: G.turn, italy: null, card: "IE-A015"});
    expect(G.allianceReport?.entries).toHaveLength(1);
    expect(G.allianceReport?.entries[0]).toMatchObject({
      power: "GE",
      dice: {te: 3, ta: 3, neutral: 0},
      totals: {te: 4, ta: 4, neutral: 0},
      direction: "te",
      tied: true,
      from: "teAligned",
      to: "teCommitted",
      steps: 1,
      blocked: false,
    });
  });

  test("a card event with no tie also names its card", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    G.pending = null;
    G.war = null;
    G.powers.GE.hand = ["IE-A111"];
    clearMpit(G);
    G.powers.GE.mpit = {te: 1, ta: 1, neutral: 0};
    const ctx = makeCtx([1, 6], seat("GE"));

    expect(playCard(G, ctx, "IE-A111", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, ctx, "te")).toBeUndefined();

    expect(G.pending).toBeNull();
    expect(G.allianceReport).toMatchObject({source: "card", card: "IE-A111"});
    expect(G.allianceReport?.entries[0]).toMatchObject({power: "GE", direction: "ta", tied: false});
  });
});
