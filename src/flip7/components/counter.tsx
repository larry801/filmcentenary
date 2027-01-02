/**
 * The Flip 7 counter page (/flip7).
 *
 * Three blocks, and they answer three different questions on a phone held in
 * one hand: what is left in the deck (the tile grids), what am I sitting on (the
 * hand row), and what does the next flip cost me (the bar pinned to the bottom,
 * always visible while the thumb works the tiles above it).
 *
 * Seen cards and the player's hand are deliberately separate state: the counter
 * cannot know which of the revealed cards are yours, so the hand row only lights
 * up the numbers in front of you. The hint says so once, next to the row.
 */

import React from "react";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import i18n from "../../constant/i18n";
import {flip7Strings} from "../i18n";
import {
    ACTION_CARDS_ONLY,
    CardDef,
    COUNTER_STORAGE_KEY,
    CounterState,
    decodeCounter,
    DECK,
    emptyCounterState,
    encodeCounter,
    MODIFIER_CARDS_ONLY,
    NUMBER_VALUES,
    numberRemaining,
    remainingCopies,
    TOTAL_CARDS,
} from "../deck";
import {counterOdds} from "../odds";
import "./counter.css";

interface Session {
    state: CounterState;
    /** Previous states, for Undo; capped so a long round cannot grow unbounded. */
    past: CounterState[];
}

const HISTORY_LIMIT = 50;

const loadSavedState = (): CounterState => {
    if (typeof window === "undefined") return emptyCounterState();
    try {
        return decodeCounter(window.localStorage.getItem(COUNTER_STORAGE_KEY)) ?? emptyCounterState();
    } catch {
        // Storage can be unavailable or disabled; the counter still works in memory.
        return emptyCounterState();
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

const Flip7Counter = () => {
    i18n.use();
    const t = flip7Strings();
    const [session, setSession] = React.useState<Session>(() => ({state: loadSavedState(), past: []}));

    // A half-played round survives a reload; every entry is a real mutation.
    React.useEffect(() => {
        try {
            window.localStorage.setItem(COUNTER_STORAGE_KEY, encodeCounter(session.state));
        } catch {
            // Private-mode phones refuse the write; the page stays usable.
        }
    }, [session.state]);

    const commit = (mutate: (current: CounterState) => CounterState) =>
        setSession((current) => {
            const next = mutate(current.state);
            if (next === current.state) return current;
            return {state: next, past: [...current.past.slice(-(HISTORY_LIMIT - 1)), current.state]};
        });

    const recordCard = (id: string) =>
        commit((current) =>
            remainingCopies(current, id) <= 0
                ? current
                : {...current, seen: {...current.seen, [id]: (current.seen[id] ?? 0) + 1}}
        );

    const toggleNumber = (value: number) =>
        commit((current) => ({
            ...current,
            hand: current.hand.includes(value)
                ? current.hand.filter((held) => held !== value)
                : [...current.hand, value].sort((a, b) => a - b),
        }));

    const toggleFlag = (flag: "secondChance" | "flipThree") =>
        commit((current) => ({...current, [flag]: !current[flag]}));

    const undo = () =>
        setSession((current) =>
            current.past.length === 0
                ? current
                : {state: current.past[current.past.length - 1], past: current.past.slice(0, -1)}
        );

    const resetRound = () => commit(() => emptyCounterState());

    // A hard reset also drops the undo trail: the round is gone for good.
    const resetAll = () => setSession({state: emptyCounterState(), past: []});

    const odds = counterOdds(session.state);
    const tone = bustTone(odds.bustNow);
    const deckIsEmpty = odds.deckRemaining === 0;
    const untouched =
        odds.deckRemaining === TOTAL_CARDS &&
        session.state.hand.length === 0 &&
        !session.state.secondChance &&
        !session.state.flipThree;

    const tile = (card: CardDef) => {
        const left = remainingCopies(session.state, card.id);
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

                <Box sx={{mb: 2}}>
                    <Stack direction="row" sx={{alignItems: "baseline", gap: 1, mb: 0.75}}>
                        <Typography sx={{fontWeight: 700}}>{t.hand}</Typography>
                        <Typography sx={{color: "var(--f7-muted)", fontSize: 12}}>
                            {t.handSum(odds.handSum)} · {odds.heldCount}/7
                        </Typography>
                    </Stack>
                    <div className="flip7-hand-grid">
                        {NUMBER_VALUES.map((value) => {
                            const held = session.state.hand.includes(value);
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    className="flip7-hand-key"
                                    data-held={held}
                                    aria-pressed={held}
                                    aria-label={held ? `${value} ${t.riskEntry(value, numberRemaining(session.state, value))}` : String(value)}
                                    onClick={() => toggleNumber(value)}
                                >
                                    <span className="flip7-hand-value">{value}</span>
                                </button>
                            );
                        })}
                    </div>
                    <Typography sx={{color: "var(--f7-muted)", fontSize: 12, mt: 0.75}}>
                        {odds.missingForFlip7 > 0 ? t.flipSevenProgress(odds.missingForFlip7) : t.flipSevenReached}
                        {" · "}
                        {t.handHint}
                    </Typography>
                    <Box sx={{display: "flex", flexWrap: "wrap", gap: 1, mt: 1.5}}>
                        <button
                            type="button"
                            className="flip7-toggle"
                            data-on={session.state.secondChance}
                            aria-pressed={session.state.secondChance}
                            onClick={() => toggleFlag("secondChance")}
                        >
                            {t.secondChanceToggle}
                        </button>
                        <button
                            type="button"
                            className="flip7-toggle"
                            data-on={session.state.flipThree}
                            aria-pressed={session.state.flipThree}
                            onClick={() => toggleFlag("flipThree")}
                        >
                            {t.flipThreeToggle}
                        </button>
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
                    <div className="flip7-small-grid">
                        {ACTION_CARDS_ONLY.map(tile)}
                    </div>
                </Box>

                <Box sx={{mb: 1}}>
                    <Typography sx={{fontWeight: 700, mb: 0.5}}>{t.risk}</Typography>
                    {odds.dangerCards.length === 0 ? (
                        <Typography sx={{color: "var(--f7-muted)", fontSize: 12}}>{t.noRisk}</Typography>
                    ) : (
                        <Typography sx={{fontSize: 13}}>
                            {odds.dangerCards.map((entry) => t.riskEntry(entry.number, entry.remaining)).join(" · ")}
                        </Typography>
                    )}
                </Box>

                <div className="flip7-tools">
                    <button type="button" className="flip7-tool" onClick={undo} disabled={session.past.length === 0}>
                        {t.undo}
                    </button>
                    <button type="button" className="flip7-tool" onClick={resetRound} disabled={untouched}>
                        {t.resetRound}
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
            </Container>

            <div className="flip7-summary" role="status" aria-live="polite">
                <div className="flip7-summary-row">
                    <div className="flip7-metric" style={{flex: "0 0 auto"}}>
                        <span className="flip7-metric-label">{t.deck}</span>
                        <span className="flip7-metric-value">{odds.deckRemaining}</span>
                    </div>
                    <div className="flip7-metric" style={{flex: 1, minWidth: 0}}>
                        <span className="flip7-metric-label">{t.bust}</span>
                        {deckIsEmpty ? (
                            <span className="flip7-metric-value" data-tone="danger" style={{fontSize: 14}}>
                                {t.deckEmpty}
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
                {(session.state.secondChance || session.state.flipThree) && (
                    <div className="flip7-extra">
                        {session.state.secondChance && (
                            <span>
                                {t.secondChanceNote} · {t.secondChanceRisk(formatPercent(odds.bustAfterSecondChance))}
                            </span>
                        )}
                        {session.state.flipThree && (
                            <span>{t.flipThreeRisk(formatPercent(odds.bustWithinFlipThree))}</span>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Flip7Counter;
