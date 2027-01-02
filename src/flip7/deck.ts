/**
 * Flip 7 — the deck, and the table a counter keeps while a round is played.
 *
 * The physical deck is 94 cards; Board Game Arena's rules page, Asmodee's teach
 * sheet and the Kosmos manual agree on the split:
 *
 *   79 number cards   — one 0, then n copies of every n from 1 to 12
 *    9 action cards   — Freeze, Flip Three, Second Chance, three each
 *    6 modifier cards — +2, +4, +6, +8, +10 and ×2, one each
 *
 * Only number cards can bust a player: drawing a number you already hold ends
 * your round, while modifiers and actions are harmless padding. Everything on
 * the table is public in Flip 7, so the state tracks one shared deck and one
 * seat per player rather than a single "my hand". Flip 7: Vengeance (108 cards)
 * is a different game and is not covered.
 */

export type CardKind = "number" | "modifier" | "action";

export interface CardDef {
    /** Stable id, and the key `TableState.seen` is recorded under. */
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
export const MODIFIER_IDS: readonly string[] = MODIFIER_CARDS.map((card) => card.id);

const BY_ID = new Map(DECK.map((card) => [card.id, card]));

export const cardById = (id: string): CardDef | undefined => BY_ID.get(id);

export const copiesOf = (id: string): number => BY_ID.get(id)?.copies ?? 0;

/** Sanity anchor: the tests assert this equals 94. */
export const TOTAL_CARDS = DECK.reduce((total, card) => total + card.copies, 0);

/** The points a modifier adds at the end of a round; ×2 multiplies instead. */
export const modifierValue = (id: string): number => {
    if (id === "m×2") return 0;
    const value = Number(id.slice(1));
    return Number.isFinite(value) ? value : 0;
};

// ---------------------------------------------------------------------------
// Table state. A seat is one player: the numbers in front of them, the modifier
// cards they took, whether they are still drawing, and the points they banked
// in earlier rounds. All of it is public at a real table, so the counter keeps
// it all.
// ---------------------------------------------------------------------------

export type SeatStatus = "active" | "freeze" | "bust";

export interface SeatState {
    /** Stable id: a rename or a seat removal never moves a hand to another seat. */
    id: string;
    /** Empty means the UI shows the positional fallback name. */
    name: string;
    /** Distinct numbers in front of the player. */
    numbers: number[];
    /** Modifier card ids this seat holds; the deck has one of each. */
    modifiers: string[];
    status: SeatStatus;
    secondChance: boolean;
    /** The seat is mid Flip Three, so the three-draw risk is worth showing. */
    flipThree: boolean;
    /** Points banked from earlier rounds. */
    total: number;
}

export interface TableState {
    seen: Record<string, number>;
    seats: SeatState[];
}

export const MAX_SEATS = 8;

const SEAT_ID_PREFIX = "seat-";

export const nextSeatId = (seats: readonly SeatState[]): string => {
    for (let index = 1; index <= MAX_SEATS + 1; index += 1) {
        const id = `${SEAT_ID_PREFIX}${index}`;
        if (!seats.some((seat) => seat.id === id)) return id;
    }
    return `${SEAT_ID_PREFIX}${seats.length + 1}`;
};

export const createSeat = (seats: readonly SeatState[]): SeatState => ({
    id: nextSeatId(seats),
    name: "",
    numbers: [],
    modifiers: [],
    status: "active",
    secondChance: false,
    flipThree: false,
    total: 0,
});

/** Two seats: a Flip 7 table needs at least two players to be interesting. */
export const emptyTable = (): TableState => {
    const first = createSeat([]);
    return {seen: {}, seats: [first, createSeat([first])]};
};

export const addSeat = (table: TableState): TableState =>
    table.seats.length >= MAX_SEATS
        ? table
        : {...table, seats: [...table.seats, createSeat(table.seats)]};

export const removeSeat = (table: TableState, id: string): TableState =>
    table.seats.length <= 1
        ? table
        : {...table, seats: table.seats.filter((seat) => seat.id !== id)};

export const updateSeat = (
    table: TableState,
    id: string,
    mutate: (seat: SeatState) => SeatState,
): TableState => ({
    ...table,
    seats: table.seats.map((seat) => (seat.id === id ? mutate(seat) : seat)),
});

export const seatById = (table: TableState, id: string): SeatState | undefined =>
    table.seats.find((seat) => seat.id === id);

/** Copies of `id` still in the deck. Clamped to [0, copies], so a stale save cannot skew the odds. */
export const remainingCopies = (state: TableState, id: string): number => {
    const copies = copiesOf(id);
    return Math.min(copies, Math.max(0, copies - (state.seen[id] ?? 0)));
};

export const numberRemaining = (state: TableState, value: number): number =>
    remainingCopies(state, numberId(value));

/**
 * Copies of every number still in the deck, indexed by face value (0–12).
 * The odds module works on this array rather than on the card ids.
 */
export const numberRemainingByValue = (state: TableState): number[] =>
    NUMBER_VALUES.map((value) => numberRemaining(state, value));

export const deckRemaining = (state: TableState): number =>
    DECK.reduce((total, card) => total + remainingCopies(state, card.id), 0);

// ---------------------------------------------------------------------------
// Persistence. The counter is used mid-game on a phone, so a reload must not
// wipe a round. The saved shape is validated on read: unknown ids, out-of-range
// numbers and a foreign version all degrade to a fresh table rather than to a
// wrong percentage. Version 1 (the single-hand counter) migrates into one seat.
// ---------------------------------------------------------------------------

export const COUNTER_STORAGE_KEY = "flip7Counter";

const STORAGE_VERSION = 2;

export const encodeCounter = (state: TableState): string =>
    JSON.stringify({
        version: STORAGE_VERSION,
        seen: state.seen,
        seats: state.seats.map((seat) => ({
            id: seat.id,
            name: seat.name,
            numbers: seat.numbers,
            modifiers: seat.modifiers,
            status: seat.status,
            secondChance: seat.secondChance,
            flipThree: seat.flipThree,
            total: seat.total,
        })),
    });

const sanitiseSeen = (raw: unknown): Record<string, number> => {
    const seen: Record<string, number> = {};
    if (typeof raw !== "object" || raw === null) return seen;
    for (const [id, count] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof count !== "number" || !Number.isFinite(count)) continue;
        const clamped = Math.min(copiesOf(id), Math.max(0, Math.floor(count)));
        if (clamped > 0) seen[id] = clamped;
    }
    return seen;
};

const sanitiseNumbers = (raw: unknown): number[] => {
    const numbers: number[] = [];
    if (!Array.isArray(raw)) return numbers;
    for (const value of raw) {
        if (typeof value !== "number" || !Number.isInteger(value)) continue;
        if (!NUMBER_VALUES.includes(value) || numbers.includes(value)) continue;
        numbers.push(value);
    }
    return numbers;
};

const sanitiseSeat = (raw: unknown, index: number, used: readonly string[]): SeatState => {
    const record = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    const candidate = typeof record.id === "string" ? record.id : "";
    const id = candidate && !used.includes(candidate) ? candidate : `${SEAT_ID_PREFIX}${index + 1}`;
    const modifiers: string[] = [];
    if (Array.isArray(record.modifiers)) {
        for (const value of record.modifiers) {
            if (typeof value === "string" && MODIFIER_IDS.includes(value) && !modifiers.includes(value)) {
                modifiers.push(value);
            }
        }
    }
    const status: SeatStatus =
        record.status === "bust" || record.status === "freeze" ? record.status : "active";
    const total = typeof record.total === "number" && Number.isFinite(record.total)
        ? Math.max(0, record.total)
        : 0;
    return {
        id,
        name: typeof record.name === "string" ? record.name.slice(0, 32) : "",
        numbers: sanitiseNumbers(record.numbers),
        modifiers,
        status,
        secondChance: record.secondChance === true,
        flipThree: record.flipThree === true,
        total,
    };
};

export const decodeCounter = (raw: string | null | undefined): TableState | null => {
    if (!raw) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const seen = sanitiseSeen(record.seen);

    // Version 1 kept a single hand and two flags; it becomes the first seat.
    if (record.version === 1) {
        return {
            seen,
            seats: [
                {
                    ...createSeat([]),
                    numbers: sanitiseNumbers(record.hand),
                    secondChance: record.secondChance === true,
                    flipThree: record.flipThree === true,
                },
            ],
        };
    }
    if (record.version !== STORAGE_VERSION) return null;

    const used: string[] = [];
    const seats: SeatState[] = [];
    if (Array.isArray(record.seats)) {
        for (const [index, rawSeat] of record.seats.slice(0, MAX_SEATS).entries()) {
            const seat = sanitiseSeat(rawSeat, index, used);
            used.push(seat.id);
            seats.push(seat);
        }
    }
    if (seats.length === 0) return null;
    return {seen, seats};
};
