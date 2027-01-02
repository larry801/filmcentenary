/**
 * The counter's arithmetic, checked against the physical deck and against
 * brute-force enumeration. A wrong deck count or a wrong denominator would
 * quietly mislead a player at the table, so both are pinned here.
 */

import {
    CounterState,
    COUNTER_STORAGE_KEY,
    copiesOf,
    decodeCounter,
    DECK,
    emptyCounterState,
    encodeCounter,
    numberId,
    numberRemaining,
    remainingCopies,
    TOTAL_CARDS,
} from "./deck";
import {counterOdds, noBustWithin} from "./odds";

/** A state with `values` recorded once each as seen, and the given hand. */
const stateWith = (
    seen: number[],
    hand: number[] = [],
    flags: Partial<CounterState> = {},
): CounterState => {
    const record: Record<string, number> = {};
    for (const value of seen) record[numberId(value)] = (record[numberId(value)] ?? 0) + 1;
    return {...emptyCounterState(), seen: record, hand, ...flags};
};

/**
 * Independent check for `noBustWithin`: enumerate every ordered sequence of
 * draws (all equally likely when drawing without replacement) and count the
 * ones that never hit a duplicate of the starting hand.
 */
const bruteNoBust = (
    remaining: readonly number[],
    padding: number,
    held: readonly number[],
    draws: number,
): number => {
    const cards: Array<number | null> = [];
    remaining.forEach((copies, value) => {
        for (let index = 0; index < copies; index += 1) cards.push(value);
    });
    for (let index = 0; index < padding; index += 1) cards.push(null);
    if (cards.length < draws) return 0;

    const used = cards.map(() => false);
    const walk = (hand: readonly number[], left: number, busted: boolean): [number, number] => {
        if (left === 0) return [busted ? 0 : 1, 1];
        let safe = 0;
        let total = 0;
        for (let index = 0; index < cards.length; index += 1) {
            if (used[index]) continue;
            const card = cards[index];
            used[index] = true;
            const duplicate = card !== null && hand.includes(card);
            const [branchSafe, branchTotal] = walk(
                duplicate || card === null ? hand : [...hand, card],
                left - 1,
                busted || duplicate,
            );
            used[index] = false;
            safe += branchSafe;
            total += branchTotal;
        }
        return [safe, total];
    };
    const [safe, total] = walk(held, draws, false);
    return safe / total;
};

describe("deck", () => {
    it("is the 94-card Flip 7 deck", () => {
        expect(TOTAL_CARDS).toBe(94);
        expect(DECK.filter((card) => card.kind === "number").reduce((t, c) => t + c.copies, 0)).toBe(79);
        expect(DECK.filter((card) => card.kind === "modifier").reduce((t, c) => t + c.copies, 0)).toBe(6);
        expect(DECK.filter((card) => card.kind === "action").reduce((t, c) => t + c.copies, 0)).toBe(9);
    });

    it("gives every number n copies, except that 0 and 1 appear once", () => {
        for (let value = 0; value <= 12; value += 1) {
            expect(copiesOf(numberId(value))).toBe(value <= 1 ? 1 : value);
        }
    });

    it("keeps 15 padding cards that can never bust", () => {
        const state = emptyCounterState();
        const numbers = DECK.filter((card) => card.kind === "number")
            .reduce((total, card) => total + numberRemaining(state, card.number!), 0);
        expect(numbers).toBe(79);
        expect(counterOdds(state).paddingRemaining).toBe(15);
    });

    it("clamps a recorded count into [0, copies]", () => {
        const state = {...emptyCounterState(), seen: {[numberId(4)]: 99, n12: -3}};
        expect(remainingCopies(state, numberId(4))).toBe(0);
        expect(remainingCopies(state, "n12")).toBe(12);
        expect(remainingCopies(state, "not-a-card")).toBe(0);
    });
});

describe("bust odds", () => {
    it("cannot bust the next card with an empty hand, but a Flip Three still can", () => {
        const odds = counterOdds(emptyCounterState());
        expect(odds.deckRemaining).toBe(94);
        expect(odds.dangerCopies).toBe(0);
        expect(odds.bustNow).toBe(0);
        // The numbers picked up along the way can be duplicated by the next draw.
        expect(odds.bustWithinFlipThree).toBeGreaterThan(0);
        expect(odds.bustWithinFlipThree).toBeLessThan(1);
    });

    it("counts the copies of a held number against every unseen card", () => {
        const fresh = counterOdds(stateWith([], [3]));
        expect(fresh.dangerCopies).toBe(3);
        expect(fresh.bustNow).toBeCloseTo(3 / 94, 12);

        // Once the player's own 3 is recorded, only two copies of 3 remain.
        const recorded = counterOdds(stateWith([3], [3]));
        expect(recorded.deckRemaining).toBe(93);
        expect(recorded.dangerCopies).toBe(2);
        expect(recorded.bustNow).toBeCloseTo(2 / 93, 12);
    });

    it("stops treating the unique 0 as a threat once it is recorded", () => {
        // Your 0 is not marked yet: the one 0 in the deck would still duplicate it.
        expect(counterOdds(stateWith([], [0])).bustNow).toBeCloseTo(1 / 94, 12);
        expect(counterOdds(stateWith([0], [0])).dangerCopies).toBe(0);
        expect(counterOdds(stateWith([0], [0])).bustNow).toBe(0);
    });

    it("reads a held Second Chance as two duplicates in a row", () => {
        const odds = counterOdds(stateWith([5], [5], {secondChance: true}));
        const firstDraw = 4 / 93;
        const secondDraw = 3 / 92;
        expect(odds.bustNow).toBeCloseTo(firstDraw, 12);
        expect(odds.bustAfterSecondChance).toBeCloseTo(firstDraw * secondDraw, 12);
    });

    it("makes a Flip Three riskier than a single flip, and never above a full bust", () => {
        const odds = counterOdds(stateWith([6, 8], [6, 8], {flipThree: true}));
        expect(odds.bustNow).toBeGreaterThan(0);
        expect(odds.bustWithinFlipThree).toBeGreaterThan(odds.bustNow);
        expect(odds.bustWithinFlipThree).toBeLessThanOrEqual(1);
    });

    it("reports the numbers still able to bust, riskiest first", () => {
        const odds = counterOdds(stateWith([2, 9], [2, 9]));
        expect(odds.dangerCards.map((entry) => entry.number)).toEqual([9, 2]);
        expect(odds.dangerCards.map((entry) => entry.remaining)).toEqual([8, 1]);
        expect(odds.missingForFlip7).toBe(5);
        expect(odds.handSum).toBe(11);
    });

    it("tracks the Flip 7 countdown", () => {
        const odds = counterOdds(stateWith([], [0, 1, 4, 6, 8, 11]));
        expect(odds.missingForFlip7).toBe(1);
        expect(counterOdds(stateWith([], [0, 1, 4, 6, 8, 11, 12])).missingForFlip7).toBe(0);
    });

    it("survives an empty deck without dividing by zero", () => {
        const seen: Record<string, number> = {};
        for (const card of DECK) seen[card.id] = card.copies;
        const odds = counterOdds({...emptyCounterState(), seen, hand: [6]});
        expect(odds.deckRemaining).toBe(0);
        expect(odds.bustNow).toBe(0);
        expect(Number.isFinite(odds.bustAfterSecondChance)).toBe(true);
    });
});

describe("noBustWithin", () => {
    const cases: Array<[string, number[], number, number[], number]> = [
        ["three single numbers and one padding, empty hand, two draws", [1, 1, 1, ...Array(9).fill(0)], 1, [], 2],
        ["holding the 0, three draws", [1, 1, 1, ...Array(9).fill(0)], 1, [0], 3],
        ["a number with two copies, two draws", [2, 1, ...Array(11).fill(0)], 0, [0], 2],
        ["padding only in a tiny deck", [1, 1, ...Array(11).fill(0)], 2, [1], 2],
    ];

    for (const [name, remaining, padding, held, draws] of cases) {
        it(`matches brute-force enumeration: ${name}`, () => {
            expect(noBustWithin(remaining, padding, held, draws)).toBeCloseTo(
                bruteNoBust(remaining, padding, held, draws),
                12,
            );
        });
    }

    it("returns 1 once the hand is already a Flip 7", () => {
        expect(noBustWithin(Array(13).fill(1), 0, [0, 1, 2, 3, 4, 5, 6], 3)).toBeCloseTo(1, 12);
        expect(noBustWithin(Array(13).fill(1), 0, [], 0)).toBeCloseTo(1, 12);
    });

    it("is 1 when nothing can be drawn at all", () => {
        expect(noBustWithin(Array(13).fill(0), 0, [], 3)).toBeCloseTo(1, 12);
    });
});

describe("persistence", () => {
    it("round-trips a played round", () => {
        const state = stateWith([3, 3, 7], [3, 7], {secondChance: true});
        expect(decodeCounter(encodeCounter(state))).toEqual(state);
    });

    it("drops unknown cards, over-counted copies and impossible hand values", () => {
        const raw = JSON.stringify({
            version: 1,
            seen: {[numberId(4)]: 99, nope: 2, n7: "x"},
            hand: [4, 4, 13, -1, 9],
            secondChance: "yes",
            flipThree: true,
        });
        const decoded = decodeCounter(raw);
        expect(decoded?.seen).toEqual({[numberId(4)]: 4});
        expect(decoded?.seen.nope).toBeUndefined();
        expect(decoded?.seen.n7).toBeUndefined();
        expect(decoded?.hand).toEqual([4, 9]);
        expect(decoded?.secondChance).toBe(false);
        expect(decoded?.flipThree).toBe(true);
    });

    it("refuses anything it cannot trust", () => {
        expect(decodeCounter(null)).toBeNull();
        expect(decodeCounter("not json")).toBeNull();
        expect(decodeCounter(JSON.stringify({version: 99, seen: {}}))).toBeNull();
        expect(decodeCounter("null")).toBeNull();
    });

    it("uses a distinct storage key", () => {
        expect(COUNTER_STORAGE_KEY).toMatch(/^[A-Za-z0-9:_-]+$/);
    });
});
