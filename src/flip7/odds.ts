/**
 * Flip 7 — what the next card is worth, for one seat.
 *
 * The one question a card counter answers mid-round: if this player flips
 * again, how likely are they to hit a number they already hold? Two facts shape
 * the arithmetic:
 *
 *   - the denominator is every card still in the deck — numbers, modifiers and
 *     actions alike — because any of them can be the next flip;
 *   - the numerator is only the copies left of the numbers in that seat's hand.
 *     A held number has `copies - 1` dangerous copies left once its own card is
 *     recorded as seen, and the unique 0 has none at all.
 *
 * Pure functions, no React and no DOM, so the rules above are unit-testable.
 */

import {
    deckRemaining,
    NUMBER_VALUES,
    numberRemainingByValue,
    SeatState,
    TableState,
} from "./deck";

export interface DangerEntry {
    number: number;
    /** Copies of this number still in the deck — each one busts the player. */
    remaining: number;
}

export interface SeatOdds {
    /** Every card still in the deck: the denominator of every probability here. */
    deckRemaining: number;
    numberCardsRemaining: number;
    /** Modifiers and actions left — they raise the denominator but never bust. */
    paddingRemaining: number;
    /** Copies left of the numbers in this seat's hand, summed. */
    dangerCopies: number;
    /** Probability the very next draw busts this seat. */
    bustNow: number;
    /** Probability of busting through a held Second Chance: two duplicates in a row. */
    bustAfterSecondChance: number;
    /** Probability a Flip Three (three draws) busts somewhere along the way. */
    bustWithinFlipThree: number;
    handSum: number;
    heldCount: number;
    /** Distinct numbers still needed for the +15 Flip 7 bonus. */
    missingForFlip7: number;
    /** The held numbers that still have copies in the deck, riskiest first. */
    dangerCards: DangerEntry[];
}

/**
 * Probability that `draws` consecutive draws contain no duplicate of the
 * numbers the player already holds.
 *
 * `remaining[value]` is how many copies of each number are left and `padding`
 * how many modifiers/actions are left. A draw either takes one of the numbers
 * the player does *not* hold (that number joins the hand, with one fewer
 * dangerous copy left in the deck) or takes padding, which only shrinks the
 * deck. Seven distinct numbers is a Flip 7 — the round ends, so no later draw
 * can bust and the walk stops there.
 *
 * Memoised on (draws left, deck size, held numbers with their dangerous copies);
 * a Flip Three only walks three deep, so the state space stays tiny.
 *
 * Exported so the tests can compare it with brute-force enumeration on a toy
 * deck rather than trusting the recursion.
 */
export const noBustWithin = (
    remaining: readonly number[],
    padding: number,
    heldNumbers: readonly number[],
    draws: number,
): number => {
    // Each held number carries the copies of it still in the deck (its danger).
    const held = heldNumbers.map((value) => [value, remaining[value] ?? 0] as [number, number]);
    const memo = new Map<string, number>();

    const walk = (own: Array<[number, number]>, left: number, size: number): number => {
        if (left <= 0 || size <= 0 || own.length >= 7) return 1;
        const key = `${left}|${size}|${own
            .map(([value, copies]) => `${value}:${copies}`)
            .sort()
            .join(",")}`;
        const cached = memo.get(key);
        if (cached !== undefined) return cached;

        const heldValues = new Set(own.map(([value]) => value));
        let danger = 0;
        for (const [, copies] of own) danger += copies;
        let safe = 0;
        for (const value of NUMBER_VALUES) {
            if (!heldValues.has(value)) safe += remaining[value] ?? 0;
        }

        let probability = 0;
        for (const value of NUMBER_VALUES) {
            if (heldValues.has(value)) continue;
            const copies = remaining[value] ?? 0;
            if (copies <= 0) continue;
            // The drawn copy is now in hand, so copies - 1 of that number are
            // still in the deck and bust the player from here on.
            probability += (copies / size) * walk([...own, [value, copies - 1]], left - 1, size - 1);
        }
        // Held danger + safe numbers + padding is exactly the deck, by construction.
        const paddingCopies = size - danger - safe;
        if (paddingCopies > 0) {
            probability += (paddingCopies / size) * walk(own, left - 1, size - 1);
        }

        memo.set(key, probability);
        return probability;
    };

    const size = remaining.reduce((total, copies) => total + copies, 0) + padding;
    return walk(held, draws, size);
};

export const seatOdds = (seat: SeatState, table: TableState): SeatOdds => {
    const remaining = numberRemainingByValue(table);
    const numberCardsRemaining = remaining.reduce((total, copies) => total + copies, 0);
    const deckSize = deckRemaining(table);
    const paddingRemaining = deckSize - numberCardsRemaining;

    // A hand never repeats a number — a duplicate would already have busted — so
    // de-duplicating here is only a guard against a hand-edited save.
    const heldNumbers = [...new Set(seat.numbers)].sort((a, b) => a - b);

    let dangerCopies = 0;
    const dangerCards: DangerEntry[] = [];
    for (const value of heldNumbers) {
        const copies = remaining[value] ?? 0;
        dangerCopies += copies;
        if (copies > 0) dangerCards.push({number: value, remaining: copies});
    }
    dangerCards.sort((a, b) => b.remaining - a.remaining || a.number - b.number);

    const bustNow = deckSize > 0 ? dangerCopies / deckSize : 0;

    // A Second Chance swallows the first duplicate (it and that duplicate card
    // leave play), so busting needs one more duplicate of any held number. Both
    // draws lose exactly one dangerous copy and one deck card, which makes this
    // exact rather than an approximation of two independent draws.
    const bustAfterSecondChance =
        deckSize > 1 ? bustNow * ((dangerCopies - 1) / (deckSize - 1)) : 0;

    return {
        deckRemaining: deckSize,
        numberCardsRemaining,
        paddingRemaining,
        dangerCopies,
        bustNow,
        bustAfterSecondChance: Math.max(0, bustAfterSecondChance),
        bustWithinFlipThree: 1 - noBustWithin(remaining, paddingRemaining, heldNumbers, 3),
        handSum: heldNumbers.reduce((total, value) => total + value, 0),
        heldCount: heldNumbers.length,
        missingForFlip7: Math.max(0, 7 - heldNumbers.length),
        dangerCards,
    };
};
