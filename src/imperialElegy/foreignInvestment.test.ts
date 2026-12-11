/**
 * A27 Foreign Investment: the card becomes the recipient's industrialization
 * card.  Replacing an already-parked card must move that card to a real zone,
 * never drop it out of the game.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {playCard, resolvePending} from "./moves";

const makeCtx = (playerID: string | null = "0"): Ctx => ({
  playerID,
  random: {Die: (_sides: number) => 3},
  events: {
    setPhase: () => undefined,
    setActivePlayers: () => undefined,
    endGame: () => undefined,
    endTurn: () => undefined,
  },
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const playForeignInvestment = (G: ImperialElegyState): Ctx => {
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.powers.GE.hand = ["IE-A027"];
  const ctx = makeCtx(seat("GE"));
  expect(playCard(G, ctx, "IE-A027", "event")).toBeUndefined();
  return ctx;
};

describe("A27 Foreign Investment industry slot", () => {
  test("an empty slot parks the card and removes every other copy", () => {
    const G = fresh();
    const ctx = playForeignInvestment(G);
    expect(G.pending?.options.map((entry) => entry.id)).toEqual(["RU", "OT"]);

    expect(resolvePending(G, ctx, "OT")).toBeUndefined();

    expect(G.powers.OT.industryCard).toBe("IE-A027");
    expect(G.powers.OT.autoIndustry).toBe(true);
    expect(G.discard).not.toContain("IE-A027");
    expect(G.powers.GE.hand).not.toContain("IE-A027");
  });

  test("replacing an event card returns the old one to the discard pile", () => {
    const G = fresh();
    G.powers.OT.industryCard = "IE-A029";
    const ctx = playForeignInvestment(G);

    expect(resolvePending(G, ctx, "OT")).toBeUndefined();

    expect(G.powers.OT.industryCard).toBe("IE-A027");
    expect(G.discard).toContain("IE-A029");
    expect(cardById("IE-A029").kind).toBe("action");
  });

  test("replacing a home card returns it to the home slot", () => {
    const G = fresh();
    G.powers.OT.industryCard = "IE-H-OT-11";
    const ctx = playForeignInvestment(G);

    expect(resolvePending(G, ctx, "OT")).toBeUndefined();

    expect(G.powers.OT.industryCard).toBe("IE-A027");
    expect(G.powers.OT.homeCards).toContain("IE-H-OT-11");
    expect(cardById("IE-H-OT-11").kind).toBe("home");
  });
});
