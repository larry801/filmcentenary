/**
 * 25.2.2: when neither alliance has a player, a die picks the enemies (1 = GE/FR
 * … 6 = AU/GE). The engine used to key that roll on the constant `G.seed` (0),
 * which made the pair deterministically GE vs FR; these tests pin a real die.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar} from "./engine/greatWar";
import {reviewMoves} from "./game";

const makeCtx = (die: number): Ctx =>
  ({
    playerID: "0",
    random: {Die: (sides: number) => Math.min(die, sides)},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 7,
    phase: "end",
  }) as unknown as Ctx;

const neutralCampaign = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(1));
  // The campaign opens with every power neutral.
  for (const power of POWERS) G.powers[power].alliance = "neutral";
  return G;
};

const pair = (G: ImperialElegyState): string[] =>
  POWERS.filter((p) => G.powers[p].alliance === "taCommitted" || G.powers[p].alliance === "teCommitted");

test("25.2.2 all-neutral outbreak rolls a die for the pair of enemies", () => {
  const first = neutralCampaign();
  outbreakGreatWar(first, makeCtx(1), "GE", "IE-A001");
  expect(pair(first)).toEqual(["GE", "FR"]);

  const last = neutralCampaign();
  outbreakGreatWar(last, makeCtx(6), "GE", "IE-A001");
  expect(pair(last)).toEqual(["GE", "AU"]);

  // The roll is logged so the table can see which printed result applied.
  expect(first.log.some((entry) => entry.key === "gwAllianceRoll" && entry.args?.roll === 1)).toBe(true);
  expect(last.log.some((entry) => entry.key === "gwAllianceRoll" && entry.args?.roll === 6)).toBe(true);
});

test("25.2.2 one empty alliance picks a neutral target by die, not by seat order", () => {
  const G = neutralCampaign();
  G.powers.GE.alliance = "taAligned";
  outbreakGreatWar(G, makeCtx(6), "GE", "IE-A001");
  const te = POWERS.filter((p) => G.powers[p].alliance === "teCommitted");
  expect(te).toHaveLength(1);
  expect(te[0]).not.toBe("GE");
  expect(G.log.some((entry) => entry.key === "gwAllianceTarget")).toBe(true);
  const review = G.settlementReviews![0];
  expect(review.rule).toBe("25.2.2");
  const original = review.fields.findIndex(field => field.target === te[0]);
  const replacement = review.fields.findIndex(field => field.target === "UK");
  expect(reviewMoves.adjustSettlement(G, makeCtx(6), review.id, 0, original, "neutral")).toBeUndefined();
  expect(reviewMoves.adjustSettlement(G, makeCtx(6), review.id, 1, replacement, "teCommitted")).toBeUndefined();
  expect(reviewMoves.confirmSettlement(G, makeCtx(6), review.id, 2)).toBeUndefined();
  expect(G.gw!.te).toEqual(["UK"]);
  expect(G.gw!.neutrals).toContain(te[0]);
  expect(G.gw!.order).toContain("UK");
  expect(G.gw!.order).not.toContain(te[0]);
});
