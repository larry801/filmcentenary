/**
 * Scenario 4 — No GW (playbook p. 7): when the Great War breaks out, the
 * alliance totals decide the game, a tie loses for everyone, and a top neutral
 * at or above the margin of victory wins.  These cases drive the real
 * `outbreakGreatWar` entry from a `noGw` setup, not just `finishScenario`.
 */
import type {Ctx} from "boardgame.io";
import {POWERS, type ImperialElegyState, type Power} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar} from "./engine/greatWar";
import {gameOutcome} from "./engine/victory";
import {confirmReview} from "./testing/confirmReview";

const makeCtx = (): Ctx => ({
  playerID: String(POWERS.indexOf("GE")),
  random: {Die: (sides: number) => Math.min(sides, 2), Number: () => 0.5, Shuffle: (items: unknown[]) => items},
  events: {
    setPhase: jest.fn(),
    setActivePlayers: jest.fn(),
    endGame: jest.fn(),
    endTurn: jest.fn(),
  },
  turn: 1,
  phase: "prep",
} as unknown as Ctx);

const noGwState = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(), {scenario: "campaign", noGw: true});
  // Known alliance rosters so `formAlliances` makes no die roll, and no NG
  // decks or stability modifiers that would add VP during the outbreak.
  G.powers.GE.alliance = "taCommitted";
  G.powers.AU.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.powers.UK.alliance = "teCommitted";
  G.powers.RU.alliance = "neutral";
  G.powers.OT.alliance = "neutral";
  for (const power of POWERS) {
    const state = G.powers[power];
    state.vp = 0;
    state.goals = [];
    state.goalDeck = [];
    state.stability = 3;
  }
  return G;
};

const runOutbreak = (G: ImperialElegyState): void => {
  const ctx = makeCtx();
  outbreakGreatWar(G, ctx, "GE", "audit");
  while (G.settlementReviews?.length) confirmReview(G, ctx);
};

const setVp = (G: ImperialElegyState, vp: Partial<Record<Power, number>>): void => {
  for (const [power, value] of Object.entries(vp) as [Power, number][]) G.powers[power].vp = value;
};

describe("Scenario 4 No GW through the real outbreak", () => {
  test("the alliance with the higher total wins and names its living members", () => {
    const G = noGwState();
    setVp(G, {FR: 5, UK: 3, GE: 2, AU: 1, RU: 4, OT: 0});
    runOutbreak(G);
    expect(G.phase).toBe("gameOver");
    expect(G.result).toMatchObject({reason: "noGw:allianceVp", winners: ["UK", "FR"]});
    expect(gameOutcome(G)).toMatchObject({reason: "noGw:allianceVp", winners: ["UK", "FR"]});
  });

  test("equal alliance totals lose for everyone", () => {
    const G = noGwState();
    setVp(G, {FR: 3, UK: 2, GE: 4, AU: 1, RU: 0, OT: 0});
    runOutbreak(G);
    expect(G.phase).toBe("gameOver");
    expect(G.result).toMatchObject({reason: "noGw:tie", winners: []});
    expect(gameOutcome(G)).toMatchObject({reason: "noGw:tie", winners: []});
  });

  test("a top neutral tied with the margin of victory wins", () => {
    const G = noGwState();
    setVp(G, {FR: 4, UK: 2, GE: 3, AU: 1, RU: 2, OT: 0});
    runOutbreak(G);
    expect(G.phase).toBe("gameOver");
    expect(G.result).toMatchObject({reason: "noGw:neutralVp", winners: ["RU"]});
    expect(gameOutcome(G)).toMatchObject({reason: "noGw:neutralVp", winners: ["RU"]});
  });
});
