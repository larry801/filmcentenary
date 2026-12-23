/**
 * Rule 9.2 / 34.3.4 — the printed BOT BOX on action cards: a 2×3 grid
 * (GE/UK, FR/AU, RU/OT) naming powers whose Rule 34 bot always plays the card
 * for its event; keyed by card number in `BOT_BOX` and copied to `CardDef.botBox`.
 */
import {ACTION_CARDS, BOT_BOX, HOME_CARDS, GREAT_WAR_CARDS} from "./constant/cards.data";
import {botDecision, pinImpulseDice} from "./engine/bot";
import {flashpointController} from "./engine/rules";
import {setupImperialElegy} from "./engine/setup";
import {POWERS} from "./types";

const ctx: any = {
  random: {Die: (n: number) => 1, Number: () => 1, Shuffle: (a: any[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
  playerID: "0",
  numPlayers: 6,
};

const byNumber = (n: number) => ACTION_CARDS.find((card) => card.number === n)!;

test("every transcribed bot box belongs to a printed action card", () => {
  for (const number of Object.keys(BOT_BOX).map(Number)) {
    const card = byNumber(number);
    expect(card).toBeDefined();
    expect(card.kind).toBe("action");
    expect(card.botBox).toEqual(BOT_BOX[number]);
  }
});

test("bot boxes name only real powers, without duplicates", () => {
  for (const [number, powers] of Object.entries(BOT_BOX)) {
    expect(powers.length).toBeGreaterThan(0);
    expect(new Set(powers).size).toBe(powers.length);
    for (const power of powers) expect(POWERS).toContain(power);
    // Printed on action cards only; every list is a subset of the six cells.
    expect(Number(number)).toBeGreaterThanOrEqual(13);
    expect(Number(number)).toBeLessThanOrEqual(112);
  }
});

test("cards printed with a full box list all six powers", () => {
  for (const number of [18, 19, 20, 57, 68, 96, 99]) {
    expect(byNumber(number).botBox).toEqual(["GE", "UK", "FR", "AU", "RU", "OT"]);
  }
});

test("home and Great War cards never carry a bot box", () => {
  for (const card of [...HOME_CARDS, ...GREAT_WAR_CARDS]) {
    expect(card.botBox).toBeUndefined();
  }
});

test("supplemental scans confirm 21's five-power box and 82's blank box", () => {
  // A21 prints GE/UK/FR/AU/RU lit with OT blank; A82 prints no BOT BOX.
  expect(byNumber(21).botBox).toEqual(["GE", "UK", "FR", "AU", "RU"]);
  expect(byNumber(82).botBox).toBeUndefined();
  expect(BOT_BOX[21]).toEqual(["GE", "UK", "FR", "AU", "RU"]);
  expect(BOT_BOX[82]).toBeUndefined();
});

/** A bot's action-phase state with an empty impulse and one card in hand. */
const actionState = (power: "GE" | "UK" | "FR" | "AU" | "RU" | "OT", cardId: string) => {
  const G = setupImperialElegy(ctx);
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.powers[power].selectedHomeCard = null;
  G.powers[power].hand = [cardId];
  return G;
};

test("a bot plays its own boxed card for the event", () => {
  // A77 Indian Nationalism (#77) has no box; #79 Loose Grip lists GE, UK, FR.
  const G = actionState("FR", "IE-A079");
  const move = botDecision(G, ctx, "FR");
  expect(move).toEqual({move: "playCard", args: ["IE-A079", "event"]});
});

test("a bot ignores a box that does not name it", () => {
  // #40 lists UK only: the French bot may spend it for CP but never for the event.
  const G = actionState("FR", "IE-A040");
  // B1's 5-6 event row is off: the impulse's priority die is pinned below it,
  // so the only card play open is the CP one.
  pinImpulseDice(G, "FR", {priorityTwo: 2});
  const move = botDecision(G, ctx, "FR");
  if (move.move === "playCard") expect(move.args?.[1]).toBe("cp");
});

test("a boxed A21 bot commits National Railroad to industrialization instead of the no-effect event", () => {
  const G = actionState("GE", "IE-A021");
  expect(botDecision(G, ctx, "GE")).toEqual({move: "industrialize", args: ["IE-A021"]});
  // OT is not in A21's box and is excluded from its event, so it never plays it as an event.
  const ottoman = actionState("OT", "IE-A021");
  const move = botDecision(ottoman, ctx, "OT");
  expect(move).not.toEqual({move: "playCard", args: ["IE-A021", "event"]});
});

test("a boxed event the engine would refuse is not re-sent", () => {
  // #103 is denied while the Ottomans hold the Balkans flashpoint ("balkans-ottoman");
  // the AU bot may spend it for CP but must never name an event `playCard` refuses.
  const G = actionState("AU", "IE-A103");
  expect(flashpointController(G, "balkans")).toContain("OT");
  const move = botDecision(G, ctx, "AU");
  if (move.move === "playCard") expect(move.args?.[1]).toBe("cp");
});
