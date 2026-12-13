import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {ImperialElegyGameDef, reviewMoves} from "./game";
import {setupImperialElegy} from "./engine/setup";
import {reviewDefault, snapshotBoard} from "./engine/settlement";
import {botOwedNow} from "./engine/botSeat";
import {botSeatToAct} from "../game/ieBotDriver";
import {redactForView} from "./engine/privacy";
import {gameOutcome} from "./engine/victory";
import {ImperialElegyState} from "./types";

const ctx = (playerID = "0") => ({playerID, random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards.slice()}} as unknown as Ctx);

test("engine choices pause all ordinary moves and bots until the responsible seat confirms", () => {
  const G = setupImperialElegy(ctx(), {bots: ["GE", "OT"], tabletop: true});
  const moves = ImperialElegyGameDef.moves as Record<string, (state: ImperialElegyState, context: Ctx, ...args: unknown[]) => unknown>;
  expect(Object.keys(moves).filter(name => name.startsWith("tabletop"))).toEqual([]);
  reviewDefault(G, "FR", "8.2", "defender-shift");
  reviewDefault(G, "OT", "25.5", "outbreak-goal", undefined, snapshotBoard(G, [], []));
  const [first, second] = G.settlementReviews!;
  expect(first.required).toEqual(["FR"]);
  expect(second.required).toEqual(["UK"]);
  expect(moves.finishPrep(G, ctx())).toBe(INVALID_MOVE);
  expect(moves.setSeatBot(G, ctx("2"), true)).toBe(INVALID_MOVE);
  expect(botOwedNow(G, "GE").owed).toBe(false);
  expect(botSeatToAct(G, ctx())).toBeNull();
  expect(reviewMoves.confirmSettlement(G, ctx("1"), second.id, 0)).toBe(INVALID_MOVE);
  for (const player of ["0", "1", "", "5"]) {
    expect(reviewMoves.confirmSettlement(G, ctx(player), first.id, 0)).toBe(INVALID_MOVE);
    expect(reviewMoves.adjustSettlement(G, ctx(player), first.id, 0, 0, 3)).toBe(INVALID_MOVE);
  }
  expect(reviewMoves.confirmSettlement(G, ctx("2"), first.id, 0)).toBeUndefined();
  expect(redactForView(G, null).settlementReviews?.[0].fields).toEqual([]);
  expect(reviewMoves.confirmSettlement(G, ctx("1"), second.id, 0)).toBeUndefined();
  expect(G.settlementReviews).toEqual([]);
});

test("solo review survives serialization, refuses unrelated fields, and delays the final result", () => {
  const state = setupImperialElegy(ctx(), {bots: ["GE", "UK", "FR", "RU", "OT"]});
  reviewDefault(state, undefined, "23.5", "crisis-neutrals", undefined, snapshotBoard(state, ["GE"], ["berlin"]));
  const G: ImperialElegyState = JSON.parse(JSON.stringify(state));
  const review = G.settlementReviews![0];
  expect(review.required).toEqual(["AU"]);
  const au = ctx("3");
  const index = review.fields.findIndex(field => field.field === "stability");
  expect(reviewMoves.adjustSettlement(G, au, review.id, 0, -1, 3)).toBe(INVALID_MOVE);
  expect(reviewMoves.adjustSettlement(G, au, review.id, 0, index, 20)).toBe(INVALID_MOVE);
  expect(reviewMoves.adjustSettlement(G, au, review.id, 0, index, 2)).toBeUndefined();
  expect(reviewMoves.resetSettlementAdjustment(G, au, review.id, 1)).toBeUndefined();
  expect(review.fields[index].draft).toBeUndefined();
  G.result = {reason: "test", winners: ["AU"], scores: {}};
  expect(gameOutcome(G)).toBeUndefined();
  expect(reviewMoves.confirmSettlement(G, au, review.id, 2)).toBeUndefined();
  expect(gameOutcome(G)?.winners).toEqual(["AU"]);
});
