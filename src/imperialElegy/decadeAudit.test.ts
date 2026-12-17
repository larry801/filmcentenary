/**
 * Imperial Elegy — decade / card-band audit (read-only; no production changes).
 * Two notions of "decade": the printed card-entry band on an action card's face
 * (1850s / 1870s / 1880s / 1890s / 1900s) and the campaign-turn label printed in
 * the playbook (turn 1 = 1850s … turn 7 = 1910s, what `decadeForTurn` returns).
 * The `Decade` union covers both, so it includes the label-only 1860s/1910s. The
 * tests pin the turn→label mapping, the printed band counts and the fact that
 * widening the labels moved no card. See docs/imperial-elegy/CARDS.md §5 item 6.
 */

import fs from "fs";
import path from "path";

import {Decade} from "./constant/cards";
import {ACTION_CARDS, GREAT_WAR_CARDS, HOME_CARDS} from "./constant/cards.data";
import {CardId} from "./types";
import {
  cardById,
  cardsForDecade,
  decadeForTurn as deckDecadeForTurn,
} from "./engine/deck";
import {
  beginTurnDecade,
  decadeForTurn,
} from "./engine/economy";
import {setupImperialElegy} from "./engine/setup";

const ctx: any = {
  playerID: "0",
  random: {Die: () => 3},
  events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}},
};

const CAMPAIGN_TURNS = [1, 2, 3, 4, 5, 6, 7];

/** The full widened union: five printed bands plus two label-only bands. */
const ALL_DECADES: Decade[] = ["1850s", "1860s", "1870s", "1880s", "1890s", "1900s", "1910s"];

const PRINTED_BANDS: Decade[] = ["1850s", "1870s", "1880s", "1890s", "1900s"];

/** `decadeForTurn` as implemented (turns 1-7). */
const TURN_DECADES: Decade[] = [
  "1850s", // turn 1
  "1860s", // turn 2 — label only; no cards printed in this band
  "1870s", // turn 3
  "1880s", // turn 4
  "1890s", // turn 5
  "1900s", // turn 6
  "1910s", // turn 7 — label only; no cards printed in this band
];

const PLAYBOOK_TURN_DECADES = [
  "1850s",
  "1860s",
  "1870s",
  "1880s",
  "1890s",
  "1900s",
  "1910s",
];

/** Action cards whose `entry` equals `band` (string-keyed so absent bands work). */
const cardsInBand = (band: string): CardId[] =>
  ACTION_CARDS.filter((card) => (card.entry as string) === band).map((card) => card.id);

const countInBand = (band: string): number => cardsInBand(band).length;

/** Cards the prep phase would add per turn; a band already seen adds 0. */
const additionsByTurn = (labels: readonly string[]): number[] => {
  const seen = new Set<CardId>();
  return labels.map((band) => {
    const entering = cardsInBand(band).filter((id) => !seen.has(id));
    for (const id of entering) seen.add(id);
    return entering.length;
  });
};

const cardsReachedBy = (labels: readonly string[]): CardId[] => {
  const seen = new Set<CardId>();
  for (const band of labels) for (const id of cardsInBand(band)) seen.add(id);
  return [...seen].sort();
};

// 1. Turn -> decade mapping

test("turn mapping: one playbook decade per campaign turn, 1850s → 1910s", () => {
  expect(CAMPAIGN_TURNS.map(decadeForTurn)).toEqual(TURN_DECADES);
  // deck.ts re-exports economy's function, so the two names must agree.
  expect(CAMPAIGN_TURNS.map(deckDecadeForTurn)).toEqual(TURN_DECADES);

  // The implementation now matches the playbook headers, including both label-only bands.
  expect(TURN_DECADES).toEqual(PLAYBOOK_TURN_DECADES);
  expect([...new Set(TURN_DECADES)]).toEqual(ALL_DECADES);

  expect(decadeForTurn(0)).toBe("1850s");
  expect(decadeForTurn(-3)).toBe("1850s");
  expect(decadeForTurn(8)).toBe("1910s");
});

test("deck.ts re-exports economy's decadeForTurn: one canonical mapping", () => {
  // `engine/deck.ts` is just `export {decadeForTurn} from "./economy"`, so the two
  // names are the *same* function object: identity guards against a second copy.
  expect(deckDecadeForTurn).toBe(decadeForTurn);

  expect(CAMPAIGN_TURNS.map(deckDecadeForTurn)).toEqual(CAMPAIGN_TURNS.map(decadeForTurn));
  expect(CAMPAIGN_TURNS.map(deckDecadeForTurn)).toEqual(TURN_DECADES);

  // Off the integer turn path: non-finite values clamp to the first band and
  // fractional turns floor before clamping.
  const OFF_PATH_TURNS = [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    0.5,
    2.5,
    6.5,
    7.9,
  ];
  for (const turn of OFF_PATH_TURNS) {
    expect(deckDecadeForTurn(turn)).toBe(decadeForTurn(turn));
  }

  expect(deckDecadeForTurn(Number.NaN)).toBe("1850s");
  expect(deckDecadeForTurn(2.5)).toBe("1860s");
  expect(deckDecadeForTurn(7.9)).toBe("1910s");
  expect(deckDecadeForTurn(Number.POSITIVE_INFINITY)).toBe("1850s");
});

// 2. Cards per printed band (current data)

test("action-card bands stay 58 / 11 / 10 / 8 / 13; 1860s and 1910s are empty", () => {
  const counts: Record<string, number> = {};
  for (const band of ALL_DECADES) counts[band] = countInBand(band);
  expect(counts).toEqual({
    "1850s": 58,
    "1860s": 0,
    "1870s": 11,
    "1880s": 10,
    "1890s": 8,
    "1900s": 13,
    "1910s": 0,
  });
  expect(ACTION_CARDS).toHaveLength(100);
  expect(ALL_DECADES.reduce((sum, band) => sum + countInBand(band), 0)).toBe(100);
  expect(PRINTED_BANDS.reduce((sum, band) => sum + countInBand(band), 0)).toBe(100);

  expect(cardsForDecade("1860s")).toEqual([]);
  expect(cardsForDecade("1910s")).toEqual([]);
  expect([...new Set(ACTION_CARDS.map((card) => card.entry as string))].sort())
    .toEqual([...PRINTED_BANDS].sort());

  for (const band of ALL_DECADES) {
    expect(cardsForDecade(band)).toHaveLength(countInBand(band));
  }

  // Home and GW cards carry `entry` too, but never enter the action deck.
  expect(HOME_CARDS).toHaveLength(12);
  expect(HOME_CARDS.every((card) => card.entry === "1850s")).toBe(true);
  expect(GREAT_WAR_CARDS).toHaveLength(10);
  expect(GREAT_WAR_CARDS.every((card) => card.entry === "1900s")).toBe(true);
});

// 3. Cards added per turn under the new mapping

test("per-turn additions: 58 at setup, then 0 / 11 / 10 / 8 / 13 / 0", () => {
  const additions = additionsByTurn(TURN_DECADES);
  expect(additions).toEqual([58, 0, 11, 10, 8, 13, 0]);
  expect(additions.reduce((sum, n) => sum + n, 0)).toBe(100);

  // Turns 2 and 7 select no cards because the 1860s and 1910s bands are unprinted.
  expect(cardsInBand("1860s")).toEqual([]);
  expect(cardsInBand("1910s")).toEqual([]);
  expect(additions[1]).toBe(0);
  expect(additions[6]).toBe(0);
});

test("beginTurnDecade is stateless: it reports a band, not campaign additions", () => {
  const G = setupImperialElegy(ctx);

  expect(beginTurnDecade(G, 1)).toMatchObject({decade: "1850s", entering: []});
  expect(beginTurnDecade(G, 2)).toMatchObject({decade: "1860s", entering: []});

  expect(beginTurnDecade(G, 3)).toMatchObject({decade: "1870s"});
  expect(beginTurnDecade(G, 3).entering).toHaveLength(11);
  expect(beginTurnDecade(G, 4).entering).toHaveLength(10);
  expect(beginTurnDecade(G, 5).entering).toHaveLength(8);
  expect(beginTurnDecade(G, 6).entering).toHaveLength(13);

  // 1910s likewise selects no cards: the label and the card band are separate notions.
  expect(beginTurnDecade(G, 7)).toMatchObject({decade: "1910s", entering: []});

  // Pure; assigning the reported decade to `G.decade` is the caller's job.
  expect(G.decade).toBe("1850s");
});

// 4. Widening the labels moved no cards

test("relabelling turns 2/7 as 1860s/1910s leaves deck composition unchanged", () => {
  const collapsed: Decade[] = ["1850s", "1850s", "1870s", "1880s", "1890s", "1900s", "1900s"];

  const widenedAdditions = additionsByTurn(TURN_DECADES);
  expect(additionsByTurn(collapsed)).toEqual(widenedAdditions);
  expect(widenedAdditions).toEqual([58, 0, 11, 10, 8, 13, 0]);

  // Those two turns were already zero-card turns...
  expect(cardsInBand("1860s")).toEqual([]);
  expect(cardsInBand("1910s")).toEqual([]);
  expect(widenedAdditions[1]).toBe(0);
  expect(widenedAdditions[6]).toBe(0);

  // ...and both mappings reach exactly the same 100 cards, each once.
  expect(cardsReachedBy(TURN_DECADES)).toEqual(cardsReachedBy(collapsed));
  expect(cardsReachedBy(TURN_DECADES)).toHaveLength(100);
  expect(cardsReachedBy(TURN_DECADES)).toEqual(ACTION_CARDS.map((card) => card.id).sort());
});

// 5. Corrected data: card 100 is filed with its printed band
// The card face prints "1900s" (public/imperial-elegy/cards/action-100.jpg) and
// the module's saved deck places The Balkan Wars in 1900s. `cards.data.ts` was
// corrected from `n <= 100` to `n <= 99`; these assertions stop a silent regress.
test("IE-A100 is filed in 1900s, matching its printed face", () => {
  const balkanWars = cardById("IE-A100");
  expect(balkanWars.title).toBe("The Balkan Wars");
  expect(balkanWars.entry).toBe("1900s");
  expect(cardsForDecade("1890s")).not.toContain("IE-A100");
  expect(cardsForDecade("1900s")).toContain("IE-A100");

  expect(cardsForDecade("1890s")).toHaveLength(8);
  expect(cardsForDecade("1900s")).toHaveLength(13);
});

test("module placement corroborates the printed faces at the last boundary", () => {
  const decks = JSON.parse(
    fs.readFileSync(path.join(__dirname, "data/generated/deck-entry.json"), "utf8"),
  ) as Record<string, string[]>;

  expect(decks["1870s"]).toHaveLength(11);
  expect(decks["1880s"]).toHaveLength(10);
  expect(decks["1890s"]).toHaveLength(8);
  expect(decks["1900s"]).toHaveLength(13);
  expect(decks["1900s"]).toContain("The Balkan Wars/");
  expect(decks["1890s"]).not.toContain("The Balkan Wars/");
  // No module decade deck exists for the two unprinted bands either, which is why
  // widening the labels moved no card into them.
  expect(decks["1860s"]).toBeUndefined();
  expect(decks["1910s"]).toBeUndefined();
});
