import type {Ctx} from "boardgame.io";
import {reviewMoves} from "../game";
import {ImperialElegyState, POWERS} from "../types";

export const confirmReview = (G: ImperialElegyState, ctx: Ctx): void => {
  const review = G.settlementReviews?.[0];
  if (!review) throw new Error("Expected a settlement review");
  for (const power of review.required) {
    const seat = {...ctx, playerID: String(POWERS.indexOf(power))};
    expect(reviewMoves.confirmSettlement(G, seat, review.id, review.revision)).toBeUndefined();
  }
};
