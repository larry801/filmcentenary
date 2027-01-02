/**
 * Flip 7 — the deck, and the state a counter keeps while a round is played.
 *
 * The physical deck is 94 cards; Board Game Arena's rules page, Asmodee's teach
 * sheet and the Kosmos manual agree on the split:
 *
 *   79 number cards   — one 0, then n copies of every n from 1 to 12
 *    9 action cards   — Freeze, Flip Three, Second Chance, three each
 *    6 modifier cards — +2, +4, +6, +8, +10 and ×2, one each
 *
 * Only number cards can bust a player: drawing a number you already hold ends
 * your round, while modifiers and actions are harmless padding. The odds module
 * leans on that, which is why the deck lives here as data instead of inside a
 * component. Flip 7: Vengeance (108 cards) is a different game and is not
 * covered.
 */

export type CardKind = "number" | "modifier" | "action";

export interface CardDef {
    /** Stable id, and the key `CounterState.seen` is recorded under. */
    id: string;
    kind: CardKind;
    /** Face value, for the number cards only. */
    number?: number;
    /** Short face for number and modifier cards; actions are named by the locale strings. */
    glyph?: string;
    copies: number;
}

/** Number cards run 0–12 inclusive, in the order the counter lays them out. */
export const NUMBER_VALUES: readonly number[] = Array.from({length: 13}, (_, value) => value);

export const numberId = (value: number): string => `n${value}`;

const NUMBER_CARDS: readonly CardDef[] = NUMBER_VALUES.map((value) => ({
    id: numberId(value),
    kind: "number",
    number: value,
    glyph: String(value),
    // Copies equal the face value, except that 0 and 1 both appear once.
    copies: value <= 1 ? 1 : value,
}));

const MODIFIER_CARDS: readonly CardDef[] = ["+2", "+4", "+6", "+8", "+10", "×2"].map((glyph) => ({
    id: `m${glyph}`,
    kind: "modifier",
    glyph,
    copies: 1,
}));

export const ACTION_IDS = ["aFreeze", "aFlip3", "aSecond"] as const;
export type ActionId = typeof ACTION_IDS[number];

const ACTION_CARDS: readonly CardDef[] = ACTION_IDS.map((id) => ({id, kind: "action", copies: 3}));

export const DECK: readonly CardDef[] = [...NUMBER_CARDS, ...MODIFIER_CARDS, ...ACTION_CARDS];

export const ACTION_CARDS_ONLY = ACTION_CARDS;
export const MODIFIER_CARDS_ONLY = MODIFIER_CARDS;

const BY_ID = new Map(DECK.map((card) => [card.id, card]));

export const cardById = (id: string): CardDef | undefined => BY_ID.get(id);

export const copiesOf = (id: string): number => BY_ID.get(id)?.copies ?? 0;

/** Sanity anchor: the tests assert this equals 94. */
export const TOTAL_CARDS = DECK.reduce((total, card) => total + card.copies, 0);

/**
 * What the counter remembers: copies already out of the deck, the numbers in
 * front of the player, and the two flags that change how a bust is read.
 *
 * `seen` counts every card that has appeared at the table (including the
 * player's own), so it feeds the remaining counts. `hand` is the separate set
 * of numbers the player is sitting on — duplicates of those are what bust.
 */
export interface CounterState {
    seen: Record<string, number>;
    hand: number[];
    secondChance: boolean;
    flipThree: boolean;
}

export const emptyCounterState = (): CounterState => ({
    seen: {},
    hand: [],
    secondChance: false,
    flipThree: false,
});

/** Copies of `id` still in the deck. Clamped to [0, copies], so a stale save cannot skew the odds. */
export const remainingCopies = (state: CounterState, id: string): number => {
    const copies = copiesOf(id);
    return Math.min(copies, Math.max(0, copies - (state.seen[id] ?? 0)));
};

export const numberRemaining = (state: CounterState, value: number): number =>
    remainingCopies(state, numberId(value));

/**
 * Copies of every number still in the deck, indexed by face value (0–12).
 * The odds module works on this array rather than on the card ids.
 */
export const numberRemainingByValue = (state: CounterState): number[] =>
    NUMBER_VALUES.map((value) => numberRemaining(state, value));

export const deckRemaining = (state: CounterState): number =>
    DECK.reduce((total, card) => total + remainingCopies(state, card.id), 0);

// ---------------------------------------------------------------------------
// Persistence. The counter is used mid-game on a phone, so a reload must not
// wipe a round. The saved shape is validated on read: unknown ids, out-of-range
// numbers and a foreign version all degrade to a fresh state rather than to a
// wrong percentage.
// ---------------------------------------------------------------------------

export const COUNTER_STORAGE_KEY = "flip7Counter";

const STORAGE_VERSION = 1;

export const encodeCounter = (state: CounterState): string =>
    JSON.stringify({
        version: STORAGE_VERSION,
        seen: state.seen,
        hand: state.hand,
        secondChance: state.secondChance,
        flipThree: state.flipThree,
    });

export const decodeCounter = (raw: string | null | undefined): CounterState | null => {
    if (!raw) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== STORAGE_VERSION) return null;

    const seen: Record<string, number> = {};
    if (typeof record.seen === "object" && record.seen !== null) {
        for (const [id, count] of Object.entries(record.seen as Record<string, unknown>)) {
            if (typeof count !== "number" || !Number.isFinite(count)) continue;
            const clamped = Math.min(copiesOf(id), Math.max(0, Math.floor(count)));
            if (clamped > 0) seen[id] = clamped;
        }
    }

    const hand: number[] = [];
    if (Array.isArray(record.hand)) {
        for (const value of record.hand) {
            if (typeof value !== "number" || !Number.isInteger(value)) continue;
            if (!NUMBER_VALUES.includes(value) || hand.includes(value)) continue;
            hand.push(value);
        }
    }

    return {
        seen,
        hand,
        secondChance: record.secondChance === true,
        flipThree: record.flipThree === true,
    };
};
