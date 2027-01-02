/**
 * Flip 7 — what a seat has scored this round.
 *
 * The rulebook order matters: add the numbers, double the sum if that seat has
 * ×2, then add the +N modifiers, and only then the +15 for a Flip 7. (The
 * worked example — 3 + 4 + 12 with ×2 and +10 — goes 19 → 38 → 48.) A seat that
 * busted scores nothing for the round, whatever it was holding.
 */

import {modifierValue, SeatState} from "./deck";

export const FLIP7_BONUS = 15;

export const seatScore = (seat: SeatState): number => {
    if (seat.status === "bust") return 0;
    const numbers = seat.numbers.reduce((total, value) => total + value, 0);
    // ×2 doubles the numbers and nothing else; modifiers keep their own order.
    const doubled = seat.modifiers.includes("m×2") ? 2 : 1;
    const bonus = seat.modifiers.reduce((total, id) => total + modifierValue(id), 0);
    const flipSeven = seat.numbers.length >= 7 ? FLIP7_BONUS : 0;
    return numbers * doubled + bonus + flipSeven;
};
