import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardsToDraw, recomputeTracks} from "./engine/rules";
import {colonialKeysVp, scoreGame} from "./engine/victory";
import {cardDrawModifier} from "./engine/characteristics";

const ctx = {
  playerID: "0",
  random: {Die: () => 3},
  events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const fresh = (): ImperialElegyState => setupImperialElegy(ctx);

test("GE gets +1 card at 4 colonial keys and not at 3", () => {
  const G = fresh();
  G.powers.GE.colonialKeys = 3;
  const atThree = cardsToDraw(G, "GE");
  G.powers.GE.colonialKeys = 4;
  expect(cardsToDraw(G, "GE")).toBe(atThree + 1);
  G.powers.GE.colonialKeys = 6;
  expect(cardsToDraw(G, "GE")).toBe(atThree + 1);
  expect(cardDrawModifier(G, "GE").sources.some((s) => s.id === "colonialKeys")).toBe(true);
});

test("GE gets +2 VPs at 6+ colonial keys in the final score", () => {
  const G = fresh();
  G.powers.GE.colonialKeys = 5;
  expect(colonialKeysVp(G, "GE")).toBe(0);
  const atFive = scoreGame(G).scores.GE;
  G.powers.GE.colonialKeys = 6;
  expect(colonialKeysVp(G, "GE")).toBe(2);
  expect(scoreGame(G).scores.GE).toBe(atFive + 2);
  expect(scoreGame(G).breakdown.GE.colonialVp).toBe(2);
});

test("FR gets +1 card at 4+ colonial keys and not at 3", () => {
  const G = fresh();
  G.powers.FR.colonialKeys = 3;
  const atThree = cardsToDraw(G, "FR");
  G.powers.FR.colonialKeys = 4;
  expect(cardsToDraw(G, "FR")).toBe(atThree + 1);
});

test("UK gets +1 card at 14 colonial keys and not at 13", () => {
  const G = fresh();
  G.powers.UK.colonialKeys = 13;
  const atThirteen = cardsToDraw(G, "UK");
  G.powers.UK.colonialKeys = 14;
  expect(cardsToDraw(G, "UK")).toBe(atThirteen + 1);
});

test("FR gets +1 MP at 6+ colonial keys on recompute", () => {
  const G = fresh();
  const before = G.powers.FR.manpower;
  // Give FR five colonial keys: no MP bonus yet.
  const five = ["somalia", "madagascar", "sudan", "nigeria", "cameroon"] as const;
  for (const id of five) {
    G.spaces[id].control = "FR";
    G.spaces[id].keyTypeOverride = "colonial";
  }
  recomputeTracks(G);
  expect(G.powers.FR.colonialKeys).toBe(5);
  expect(G.powers.FR.manpower).toBe(before);
  // The sixth adds the printed +1 MP.
  G.spaces["east-africa"].control = "FR";
  G.spaces["east-africa"].keyTypeOverride = "colonial";
  recomputeTracks(G);
  expect(G.powers.FR.colonialKeys).toBe(6);
  expect(G.powers.FR.manpower).toBe(before + 1);
});

test("AU, RU and OT have no colonial key card reward", () => {
  const G = fresh();
  for (const power of ["AU", "RU", "OT"] as const) {
    const before = cardsToDraw(G, power);
    G.powers[power].colonialKeys = 20;
    expect(cardsToDraw(G, power)).toBe(before);
  }
});
