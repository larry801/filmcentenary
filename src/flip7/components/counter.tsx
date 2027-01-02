/**
 * The Flip 7 counter page (/flip7).
 *
 * A whole table, not one hand: Flip 7 keeps every player's cards face up, so the
 * counter tracks one shared deck and one seat per player — each seat's numbers,
 * modifiers, status and score — and shows how likely *that seat* is to bust on
 * the next flip.
 *
 * The seat strip is the table; tapping a seat makes it the one being edited
 * below. The grids at the bottom always record what left the deck, whoever took
 * it, which keeps the two jobs (what is left / who is holding what) apart on a
 * phone held in one hand.
 */

import React from "react";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import i18n from "../../constant/i18n";
import {flip7Strings} from "../i18n";
import {
    addSeat,
    ACTION_CARDS_ONLY,
    CardDef,
    COUNTER_STORAGE_KEY,
    createSeat,
    decodeCounter,
    DECK,
    emptyTable,
    encodeCounter,
    MAX_SEATS,
    MODIFIER_CARDS_ONLY,
    MODIFIER_IDS,
    nextSeatId,
    NUMBER_VALUES,
    remainingCopies,
    removeSeat,
    SeatState,
    SeatStatus,
    seatById,
    TableState,
    TOTAL_CARDS,
    updateSeat,
} from "../deck";
import {seatOdds} from "../odds";
import {seatScore} from "../score";
import "./counter.css";

interface Session {
    table: TableState;
    /** Previous tables, for Undo; capped so a long game cannot grow unbounded. */
    past: TableState[];
}

const HISTORY_LIMIT = 50;

const loadSavedTable = (): TableState => {
    if (typeof window === "undefined") return emptyTable();
    try {
        return decodeCounter(window.localStorage.getItem(COUNTER_STORAGE_KEY)) ?? emptyTable();
    } catch {
        // Storage can be unavailable or disabled; the counter still works in memory.
        return emptyTable();
    }
};

/** 0% stays 0%; small risks keep a decimal because at the table they matter. */
const formatPercent = (value: number): string => {
    if (!Number.isFinite(value) || value <= 0) return "0%";
    const percent = value * 100;
    return `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
};

const bustTone = (value: number): "safe" | "warn" | "danger" =>
    value >= 0.5 ? "danger" : value >= 0.25 ? "warn" : "safe";

const TONE_COLOR: Record<"safe" | "warn" | "danger", string> = {
    safe: "var(--f7-safe)",
    warn: "var(--f7-warn)",
    danger: "var(--f7-danger)",
};

const TOO_MUCH = 200;

const Flip7Counter = () => {
    i18n.use();
    const t = flip7Strings();
    const [session, setSession] = React.useState<Session>(() => ({table: loadSavedTable(), past: []}));
    const [activeId, setActiveId] = React.useState<string>("");

    const activeSeat = seatById(session.table, activeId) ?? session.table.seats[0];
    const activeIndex = session.table.seats.indexOf(activeSeat);

    // Removing a seat (or undoing back past its removal) must still leave one selected.
    React.useEffect(() => {
        if (!session.table.seats.some((seat) => seat.id === activeId)) {
            setActiveId(session.table.seats[0]?.id ?? "");
        }
    }, [activeId, session.table.seats]);

    React.useEffect(() => {
        try {
            window.localStorage.setItem(COUNTER_STORAGE_KEY, encodeCounter(session.table));
        } catch {
            // Private-mode phones refuse the write; the page stays usable.
        }
    }, [session.table]);

    const commit = (mutate: (current: TableState) => TableState) =>
        setSession((current) => {
            const next = mutate(current.table);
            if (next === current.table) return current;
            return {table: next, past: [...current.past.slice(-(HISTORY_LIMIT - 1)), current.table]};
        });

    /** Every seat edit goes through here, so the active seat is the only one moving. */
    const commitSeat = (mutate: (seat: SeatState) => SeatState) =>
        commit((table) => updateSeat(table, activeSeat.id, mutate));

    const recordCard = (id: string) =>
        commit((table) =>
            remainingCopies(table, id) <= 0
                ? table
                : {...table, seen: {...table.seen, [id]: (table.seen[id] ?? 0) + 1}}
        );

    const toggleNumber = (value: number) =>
        commitSeat((seat) => ({
            ...seat,
            numbers: seat.numbers.includes(value)
                ? seat.numbers.filter((held) => held !== value)
                : [...seat.numbers, value].sort((a, b) => a - b),
        }));

    /**
     * Modifiers are one-per-deck, so taking one moves it off whoever held it. The
     * card also leaves the deck, which is recorded once by the assignment; taking
     * it back only drops ownership, because the card did appear at the table.
     */
    const toggleModifier = (cardId: string) =>
        commit((table) => {
            const holder = table.seats.find((seat) => seat.modifiers.includes(cardId));
            const taking = holder?.id !== activeSeat.id;
            const seats = table.seats.map((seat) => {
                if (seat.id === activeSeat.id) {
                    return {
                        ...seat,
                        modifiers: taking
                            ? [...seat.modifiers.filter((id) => id !== cardId), cardId]
                            : seat.modifiers.filter((id) => id !== cardId),
                    };
                }
                return taking
                    ? {...seat, modifiers: seat.modifiers.filter((id) => id !== cardId)}
                    : seat;
            });
            const next = {...table, seats};
            if (!taking) return next;
            return {...next, seen: {...next.seen, [cardId]: (next.seen[cardId] ?? 0) + 1}};
    });

    const toggleFlag = (flag: "secondChance" | "flipThree") =>
        commitSeat((seat) => ({...seat, [flag]: !seat[flag]}));

    /** A held Second Chance cancels the bust it is tapped for instead of being wasted. */
    const setStatus = (status: SeatStatus) =>
        commitSeat((seat) => {
            if (status === "bust" && seat.secondChance) {
                return {...seat, secondChance: false, status: "active", flipThree: false};
            }
            return {...seat, status, flipThree: status === "active" ? seat.flipThree : false};
        });

    const renameSeat = (name: string) => commitSeat((seat) => ({...seat, name: name.slice(0, 32)}));

    const handleAddSeat = () => {
        if (session.table.seats.length >= MAX_SEATS) return;
        const id = nextSeatId(session.table.seats);
        commit((table) => (table.seats.length >= MAX_SEATS ? table : addSeat(table)));
        setActiveId(id);
    };

    const undo = () =>
        setSession((current) =>
            current.past.length === 0
                ? current
                : {table: current.past[current.past.length - 1], past: current.past.slice(0, -1)}
        );

    /** Bank the round: every seat's score goes to its total, then the deck is shuffled. */
    const settleRound = () =>
        commit((table) => ({
            seen: {},
            seats: table.seats.map((seat) => ({
                ...seat,
                numbers: [],
                modifiers: [],
                status: "active" as SeatStatus,
                secondChance: false,
                flipThree: false,
                total: seat.total + seatScore(seat),
            })),
        }));

    /** Wipe the cards and scores but keep the table as it is: same seats, same names. */
    const resetAll = () =>
        setSession({
            table: {
                seen: {},
                seats: session.table.seats.map((seat) => ({
                    ...createSeat([]),
                    id: seat.id,
                    name: seat.name,
                })),
            },
            past: [],
        });

    const odds = seatOdds(activeSeat, session.table);
    const tone = bustTone(odds.bustNow);
    const deckIsEmpty = odds.deckRemaining === 0;
    const untouched =
        odds.deckRemaining === TOTAL_CARDS &&
        session.table.seats.every(
            (seat) => seat.numbers.length === 0 && seat.modifiers.length === 0 && seat.total === 0
        );

    const tile = (card: CardDef) => {
        const left = remainingCopies(session.table, card.id);
        const empty = left === 0;
        const isAction = card.kind === "action";
        const label = isAction ? t.actionName[card.id] ?? card.id : card.glyph ?? card.id;
        return (
            <button
                key={card.id}
                type="button"
                className="flip7-tile"
                data-empty={empty}
                aria-label={`${label} ${t.remaining(left, card.copies)}`}
                onClick={() => recordCard(card.id)}
            >
                <span
                    className="flip7-tile-glyph"
                    style={isAction ? {fontSize: 14, fontWeight: 600} : undefined}
                >
                    {label}
                </span>
                <span className="flip7-tile-note">{t.remaining(left, card.copies)}</span>
            </button>
        );
    };

    return (
        <div className="flip7-surface">
            <Container maxWidth="sm" sx={{pt: 2, pb: 16}}>
                <Typography variant="h5" component="h1" sx={{fontWeight: 700}}>
                    {t.title}
                </Typography>
                <Typography sx={{color: "var(--f7-muted)", fontSize: 13, mb: 2}}>{t.subtitle}</Typography>

                <div className="flip7-seats">
                    {session.table.seats.map((seat, index) => {
                        const seatOddsNow = seatOdds(seat, session.table);
                        const selected = seat.id === activeSeat.id;
                        return (
                            <button
                                key={seat.id}
                                type="button"
                                className="flip7-seat"
                                data-selected={selected}
                                data-status={seat.status}
                                aria-pressed={selected}
                                onClick={() => setActiveId(seat.id)}
                            >
                                <span className="flip7-seat-name">{seat.name || t.playerName(index + 1)}</span>
                                <span className="flip7-seat-state">
                                    {seat.status === "active"
                                        ? formatPercent(seatOddsNow.bustNow)
                                        : t.status[seat.status]}
                                </span>
                                <span className="flip7-seat-numbers">
                                    {seat.numbers.length === 0
                                        ? "—"
                                        : seat.numbers.map((value) => <b key={value}>{value}</b>)}
                                </span>
                                <span className="flip7-seat-score">
                                    {t.roundScore(seatScore(seat))}
                                    <em>
                                        {seat.total >= TOO_MUCH ? t.reachedTwoHundred : t.totalScore(seat.total)}
                                    </em>
                                </span>
                            </button>
                        );
                    })}
                    {session.table.seats.length < MAX_SEATS && (
                        <button type="button" className="flip7-seat flip7-seat-add" onClick={handleAddSeat}>
                            {t.addPlayer}
                        </button>
                    )}
                </div>

                <Box sx={{mb: 2}}>
                    <div className="flip7-seat-editor">
                        <input
                            className="flip7-name"
                            value={activeSeat.name}
                            placeholder={t.playerName(activeIndex + 1)}
                            maxLength={32}
                            aria-label={t.playerName(activeIndex + 1)}
                            onChange={(event) => renameSeat(event.target.value)}
                        />
                        <button
                            type="button"
                            className="flip7-tool"
                            data-variant="quiet"
                            onClick={() => commit((table) => removeSeat(table, activeSeat.id))}
                            disabled={session.table.seats.length <= 1}
                        >
                            {t.removePlayer}
                        </button>
                    </div>

                    <div className="flip7-hand-grid">
                        {NUMBER_VALUES.map((value) => {
                            const held = activeSeat.numbers.includes(value);
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    className="flip7-hand-key"
                                    data-held={held}
                                    aria-pressed={held}
                                    onClick={() => toggleNumber(value)}
                                >
                                    <span className="flip7-hand-value">{value}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flip7-chip-row">
                        {MODIFIER_IDS.map((id) => {
                            const held = activeSeat.modifiers.includes(id);
                            const owner = session.table.seats.find((seat) => seat.modifiers.includes(id));
                            const glyph = MODIFIER_CARDS_ONLY.find((card) => card.id === id)?.glyph ?? id;
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    className="flip7-chip"
                                    data-held={held}
                                    data-owned={owner !== undefined && !held}
                                    title={owner && !held ? t.playerName(session.table.seats.indexOf(owner) + 1) : undefined}
                                    onClick={() => toggleModifier(id)}
                                >
                                    {glyph}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flip7-chip-row">
                        {(["active", "freeze", "bust"] as SeatStatus[]).map((status) => (
                            <button
                                key={status}
                                type="button"
                                className="flip7-toggle"
                                data-on={activeSeat.status === status}
                                onClick={() => setStatus(status)}
                            >
                                {t.status[status]}
                            </button>
                        ))}
                        <button
                            type="button"
                            className="flip7-toggle"
                            data-on={activeSeat.secondChance}
                            onClick={() => toggleFlag("secondChance")}
                        >
                            {t.secondChanceToggle}
                        </button>
                        <button
                            type="button"
                            className="flip7-toggle"
                            data-on={activeSeat.flipThree}
                            onClick={() => toggleFlag("flipThree")}
                        >
                            {t.flipThreeToggle}
                        </button>
                    </div>

                    <Typography sx={{color: "var(--f7-muted)", fontSize: 12, mt: 1}}>
                        {t.handSum(odds.handSum)} · {t.roundScore(seatScore(activeSeat))} · {odds.heldCount}/7
                        {" · "}
                        {odds.missingForFlip7 > 0
                            ? t.flipSevenProgress(odds.missingForFlip7)
                            : t.flipSevenReached}
                    </Typography>
                    <Typography sx={{color: "var(--f7-muted)", fontSize: 12, mt: 0.5}}>{t.seatHint}</Typography>

                    <Box sx={{mt: 1.5}}>
                        <Typography sx={{fontWeight: 700, fontSize: 14, mb: 0.5}}>{t.risk}</Typography>
                        {odds.dangerCards.length === 0 ? (
                            <Typography sx={{color: "var(--f7-muted)", fontSize: 12}}>{t.noRisk}</Typography>
                        ) : (
                            <Typography sx={{fontSize: 13}}>
                                {odds.dangerCards
                                    .map((entry) => t.riskEntry(entry.number, entry.remaining))
                                    .join(" · ")}
                            </Typography>
                        )}
                    </Box>
                </Box>

                <Box sx={{mb: 2}}>
                    <Typography sx={{fontWeight: 700, mb: 0.75}}>{t.seen}</Typography>
                    <div className="flip7-number-grid">
                        {DECK.filter((card) => card.kind === "number").map(tile)}
                    </div>
                    <Typography sx={{color: "var(--f7-muted)", fontSize: 12, mt: 0.75, mb: 1.5}}>
                        {t.seenHint}
                    </Typography>
                    <div className="flip7-small-grid" style={{marginBottom: 8}}>
                        {MODIFIER_CARDS_ONLY.map(tile)}
                    </div>
                    <div className="flip7-small-grid">{ACTION_CARDS_ONLY.map(tile)}</div>
                </Box>

                <div className="flip7-tools">
                    <button type="button" className="flip7-tool" onClick={settleRound} disabled={untouched}>
                        {t.settleRound}
                    </button>
                    <button type="button" className="flip7-tool" onClick={undo} disabled={session.past.length === 0}>
                        {t.undo}
                    </button>
                    <button
                        type="button"
                        className="flip7-tool"
                        data-variant="quiet"
                        onClick={resetAll}
                        disabled={untouched && session.past.length === 0}
                    >
                        {t.resetAll}
                    </button>
                </div>
                <Typography sx={{color: "var(--f7-muted)", fontSize: 11, mt: 1}}>{t.settleHint}</Typography>
            </Container>

            <div className="flip7-summary" role="status" aria-live="polite">
                <div className="flip7-summary-row">
                    <div className="flip7-metric" style={{flex: "0 0 auto"}}>
                        <span className="flip7-metric-label">{t.deck}</span>
                        <span className="flip7-metric-value">{odds.deckRemaining}</span>
                    </div>
                    <div className="flip7-metric" style={{flex: 1, minWidth: 0}}>
                        <span className="flip7-metric-label">
                            {(activeSeat.name || t.playerName(activeIndex + 1)) + " · " + t.bust}
                        </span>
                        {deckIsEmpty ? (
                            <span className="flip7-metric-value" data-tone="danger" style={{fontSize: 14}}>
                                {t.deckEmpty}
                            </span>
                        ) : activeSeat.status !== "active" ? (
                            <span className="flip7-metric-value" style={{fontSize: 16}}>
                                {t.status[activeSeat.status]} · {t.roundScore(seatScore(activeSeat))}
                            </span>
                        ) : (
                            <span className="flip7-metric-value" data-tone={tone}>
                                {formatPercent(odds.bustNow)}
                            </span>
                        )}
                        <span className="flip7-bar">
                            <span
                                style={{
                                    width: `${Math.round(Math.min(1, odds.bustNow) * 100)}%`,
                                    background: TONE_COLOR[tone],
                                }}
                            />
                        </span>
                    </div>
                    <div className="flip7-metric" style={{flex: "0 0 auto", textAlign: "right"}}>
                        <span className="flip7-metric-label">Flip 7</span>
                        <span className="flip7-metric-value" style={{fontSize: 15}}>
                            {odds.heldCount}/7
                        </span>
                    </div>
                </div>
                {(activeSeat.secondChance || activeSeat.flipThree) && (
                    <div className="flip7-extra">
                        {activeSeat.secondChance && (
                            <span>
                                {t.secondChanceNote} · {t.secondChanceRisk(formatPercent(odds.bustAfterSecondChance))}
                            </span>
                        )}
                        {activeSeat.flipThree && (
                            <span>{t.flipThreeRisk(formatPercent(odds.bustWithinFlipThree))}</span>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Flip7Counter;
