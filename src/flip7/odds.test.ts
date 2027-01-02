/**
 * The counter's arithmetic, checked against the physical deck and against
 * brute-force enumeration. A wrong deck count, a wrong denominator or a wrong
 * scoring order would quietly mislead a player at the table, so all three are
 * pinned here.
 */

import {
    copiesOf,
    COUNTER_STORAGE_KEY,
    createSeat,
    decodeCounter,
    DECK,
    emptyTable,
    encodeCounter,
    MAX_SEATS,
    modifierValue,
    numberId,
    numberRemaining,
    remainingCopies,
    SeatState,
    TableState,
    TOTAL_CARDS,
} from "./deck";
import {noBustWithin, seatOdds} from "./odds";
import {seatScore} from "./score";

/** A table whose single seat is recorded with the given seen values and hand. */
const tableWith = (seen: number[], seat: Partial<SeatState> = {}): TableState => {
    const record: Record<string, number> = {};
    for (const value of seen) record[numberId(value)] = (record[numberId(value)] ?? 0) + 1;
    return {seen: record, seats: [{...createSeat([]), ...seat}]};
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

    it("starts a two-seat table with a full deck and fresh hands", () => {
        const table = emptyTable();
        expect(table.seats).toHaveLength(2);
        expect(table.seats[0].id).not.toBe(table.seats[1].id);
        expect(seatOdds(table.seats[0], table).deckRemaining).toBe(94);
        expect(table.seats.every((seat) => seat.numbers.length === 0 && seat.total === 0)).toBe(true);
    });

    it("keeps 15 padding cards that can never bust", () => {
        const table = emptyTable();
        const numbers = DECK.filter((card) => card.kind === "number")
            .reduce((total, card) => total + numberRemaining(table, card.number!), 0);
        expect(numbers).toBe(79);
        expect(seatOdds(table.seats[0], table).paddingRemaining).toBe(15);
    });

    it("clamps a recorded count into [0, copies]", () => {
        const table: TableState = {...emptyTable(), seen: {[numberId(4)]: 99, n12: -3}};
        expect(remainingCopies(table, numberId(4))).toBe(0);
        expect(remainingCopies(table, "n12")).toBe(12);
        expect(remainingCopies(table, "not-a-card")).toBe(0);
    });
});

describe("bust odds", () => {
    it("cannot bust the next card with an empty hand, but a Flip Three still can", () => {
        const table = emptyTable();
        const odds = seatOdds(table.seats[0], table);
        expect(odds.dangerCopies).toBe(0);
        expect(odds.bustNow).toBe(0);
        // The numbers picked up along the way can be duplicated by the next draw.
        expect(odds.bustWithinFlipThree).toBeGreaterThan(0);
        expect(odds.bustWithinFlipThree).toBeLessThan(1);
    });

    it("counts the copies of a held number against every unseen card", () => {
        const freshTable = tableWith([], {numbers: [3]});
        const fresh = seatOdds(freshTable.seats[0], freshTable);
        expect(fresh.dangerCopies).toBe(3);
        expect(fresh.bustNow).toBeCloseTo(3 / 94, 12);

        // Once the player's own 3 is recorded, only two copies of 3 remain.
        const recordedTable = tableWith([3], {numbers: [3]});
        const recorded = seatOdds(recordedTable.seats[0], recordedTable);
        expect(recorded.deckRemaining).toBe(93);
        expect(recorded.dangerCopies).toBe(2);
        expect(recorded.bustNow).toBeCloseTo(2 / 93, 12);
    });

    it("stops treating the unique 0 as a threat once it is recorded", () => {
        const unrecorded = tableWith([], {numbers: [0]});
        const recorded = tableWith([0], {numbers: [0]});
        expect(seatOdds(unrecorded.seats[0], unrecorded).bustNow).toBeCloseTo(1 / 94, 12);
        expect(seatOdds(recorded.seats[0], recorded).dangerCopies).toBe(0);
        expect(seatOdds(recorded.seats[0], recorded).bustNow).toBe(0);
    });

    it("reads a held Second Chance as two duplicates in a row", () => {
        const table = tableWith([5], {numbers: [5], secondChance: true});
        const odds = seatOdds(table.seats[0], table);
        expect(odds.bustNow).toBeCloseTo(4 / 93, 12);
        expect(odds.bustAfterSecondChance).toBeCloseTo((4 / 93) * (3 / 92), 12);
    });

    it("keeps seats apart: one seat's hand never raises another's risk", () => {
        const seats: SeatState[] = [
            {...createSeat([]), id: "a", numbers: [9]},
            {...createSeat([]), id: "b", numbers: []},
        ];
        const table: TableState = {seen: {n9: 1}, seats};
        expect(seatOdds(seats[0], table).bustNow).toBeCloseTo(8 / 93, 12);
        expect(seatOdds(seats[1], table).bustNow).toBe(0);
    });

    it("makes a Flip Three riskier than a single flip, and never above a full bust", () => {
        const table = tableWith([6, 8], {numbers: [6, 8], flipThree: true});
        const odds = seatOdds(table.seats[0], table);
        expect(odds.bustNow).toBeGreaterThan(0);
        expect(odds.bustWithinFlipThree).toBeGreaterThan(odds.bustNow);
        expect(odds.bustWithinFlipThree).toBeLessThanOrEqual(1);
    });

    it("reports the numbers still able to bust, riskiest first", () => {
        const table = tableWith([2, 9], {numbers: [2, 9]});
        const odds = seatOdds(table.seats[0], table);
        expect(odds.dangerCards.map((entry) => entry.number)).toEqual([9, 2]);
        expect(odds.dangerCards.map((entry) => entry.remaining)).toEqual([8, 1]);
        expect(odds.missingForFlip7).toBe(5);
        expect(odds.handSum).toBe(11);
    });

    it("tracks the Flip 7 countdown", () => {
        const six = tableWith([], {numbers: [0, 1, 4, 6, 8, 11]});
        expect(seatOdds(six.seats[0], six).missingForFlip7).toBe(1);
        const seven = tableWith([], {numbers: [0, 1, 4, 6, 8, 11, 12]});
        expect(seatOdds(seven.seats[0], seven).missingForFlip7).toBe(0);
    });

    it("survives an empty deck without dividing by zero", () => {
        const seen: Record<string, number> = {};
        for (const card of DECK) seen[card.id] = card.copies;
        const table: TableState = {...emptyTable(), seen};
        const seat = {...table.seats[0], numbers: [6]};
        const odds = seatOdds(seat, {...table, seats: [seat]});
        expect(odds.deckRemaining).toBe(0);
        expect(odds.bustNow).toBe(0);
        expect(Number.isFinite(odds.bustAfterSecondChance)).toBe(true);
    });
});

describe("scoring", () => {
    const seat = (patch: Partial<SeatState>): SeatState => ({...createSeat([]), ...patch});

    it("adds the numbers, then doubles, then adds the modifiers", () => {
        expect(seatScore(seat({numbers: [3, 4, 12]}))).toBe(19);
        expect(seatScore(seat({numbers: [3, 4, 12], modifiers: ["m×2", "m+10"]}))).toBe(48);
        expect(seatScore(seat({numbers: [3, 4, 12], modifiers: ["m+10", "m×2"]}))).toBe(48);
    });

    it("gives the Flip 7 bonus once seven distinct numbers are down", () => {
        // Six numbers: 0+1+2+3+4+5 = 15, and no bonus yet.
        expect(seatScore(seat({numbers: [0, 1, 2, 3, 4, 5]}))).toBe(15);
        // Seven: 21 + the 15 bonus.
        expect(seatScore(seat({numbers: [0, 1, 2, 3, 4, 5, 6]}))).toBe(36);
    });

    it("scores nothing for a busted seat, and keeps the card points when frozen", () => {
        expect(seatScore(seat({numbers: [3, 7, 10], status: "bust"}))).toBe(0);
        expect(seatScore(seat({numbers: [3, 7, 10], status: "bust", modifiers: ["m+6"]}))).toBe(0);
        expect(seatScore(seat({numbers: [3, 7, 10], status: "freeze"}))).toBe(20);
    });

    it("reads the modifier faces", () => {
        expect(modifierValue("m+2")).toBe(2);
        expect(modifierValue("m+10")).toBe(10);
        expect(modifierValue("m×2")).toBe(0);
        expect(modifierValue("nope")).toBe(0);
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
    it("round-trips a table mid-round", () => {
        const table: TableState = {
            seen: {[numberId(3)]: 2, "m+4": 1},
            seats: [
                {
                    ...createSeat([]),
                    id: "a",
                    name: "Ada",
                    numbers: [3],
                    modifiers: ["m+4"],
                    status: "freeze",
                    total: 78,
                },
                {...createSeat([]), id: "b", numbers: [3, 7], secondChance: true, total: 61},
            ],
        };
        expect(decodeCounter(encodeCounter(table))).toEqual(table);
    });

    it("migrates the single-hand version into one seat", () => {
        const raw = JSON.stringify({version: 1, seen: {n7: 1}, hand: [7, 2], secondChance: true, flipThree: false});
        const decoded = decodeCounter(raw);
        expect(decoded?.seats).toHaveLength(1);
        expect(decoded?.seats[0].numbers).toEqual([7, 2]);
        expect(decoded?.seats[0].secondChance).toBe(true);
        expect(decoded?.seats[0].numbers).toHaveLength(2);
    });

    it("drops unknown cards, over-counted copies and impossible hand values", () => {
        const raw = JSON.stringify({
            version: 2,
            seen: {[numberId(4)]: 99, nope: 2, n7: "x"},
            seats: [{id: "a", numbers: [4, 4, 13, -1, 9], modifiers: ["m+2", "m+2", "junk"], status: "weird", total: -5}],
        });
        const decoded = decodeCounter(raw);
        expect(decoded?.seen).toEqual({[numberId(4)]: 4});
        expect(decoded?.seen.nope).toBeUndefined();
        expect(decoded?.seats[0].numbers).toEqual([4, 9]);
        expect(decoded?.seats[0].modifiers).toEqual(["m+2"]);
        expect(decoded?.seats[0].status).toBe("active");
        expect(decoded?.seats[0].total).toBe(0);
    });

    it("never decodes more than the seat limit", () => {
        const seats = Array.from({length: 20}, (_, index) => ({id: `s${index}`, numbers: []}));
        const decoded = decodeCounter(JSON.stringify({version: 2, seen: {}, seats}));
        expect(decoded?.seats).toHaveLength(MAX_SEATS);
        expect(new Set(decoded?.seats.map((seat) => seat.id)).size).toBe(MAX_SEATS);
    });

    it("refuses anything it cannot trust", () => {
        expect(decodeCounter(null)).toBeNull();
        expect(decodeCounter("not json")).toBeNull();
        expect(decodeCounter(JSON.stringify({version: 99, seen: {}}))).toBeNull();
        expect(decodeCounter(JSON.stringify({version: 2, seen: {}, seats: []}))).toBeNull();
        expect(decodeCounter("null")).toBeNull();
    });

    it("uses a distinct storage key", () => {
        expect(COUNTER_STORAGE_KEY).toMatch(/^[A-Za-z0-9:_-]+$/);
    });
});
