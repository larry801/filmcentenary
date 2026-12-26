import React from "react";
import i18n from "../../../constant/i18n";
import {CONTROLLER_COLORS, powerName, powerShortName} from "../../constant/general";
import {scenarioName} from "../../scenario";
import {useVQBoard} from "./BoardContext";

const STORAGE_KEY = "vq.statusCollapsed";

/** Remembered choice first; otherwise phones start collapsed so the map stays visible. */
const initialCollapsed = (): boolean => {
    // Server rendering (and node-environment tests) has no window: render expanded.
    if (typeof window === "undefined") return false;
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored !== null) return stored === "1";
    } catch {
        // Storage can be unavailable (privacy mode, tests); fall through to the default.
    }
    return typeof window.matchMedia === "function" && !window.matchMedia("(min-width:1024px)").matches;
};

/**
 * Game status (scenario, turn, phase, active power, scores) as a card that
 * floats over the map instead of taking a full row above it. It can be
 * collapsed to a one-line pill.
 *
 * The first line always carries the live state (turn, phase and the power to
 * act) so the expanded card never opens on an empty band; scores move to the
 * second line, which is the only part the collapse hides.
 */
export const StatusOverlay = () => {
    const {G, ctx, me, cp, vqLocale, displayYear, phaseText, standings} = useVQBoard();
    const [collapsed, setCollapsed] = React.useState(initialCollapsed);
    const toggle = (): void => {
        setCollapsed((current) => {
            const next = !current;
            try {
                window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
            } catch {
                // Ignore: collapse still works for this session.
            }
            return next;
        });
    };
    const gameOver = ctx.gameover !== undefined;
    const scenarioText = scenarioName(G.scenario, vqLocale);
    const turnText = `${i18n.chain.vq.header.turn} ${displayYear}${G.scenario === "tutorial" ? " / 3" : ""}`;
    const currentText = gameOver ? i18n.chain.vq.header.gameOver
        : `${i18n.chain.vq.header.current}${i18n.chain.vq.punct.colon}${powerName(G.activePower, vqLocale)}`;
    const toggleLabel = collapsed ? i18n.chain.vq.header.expandStatus : i18n.chain.vq.header.collapseStatus;
    const leaderVp = standings.reduce((best, entry) => Math.max(best, entry.vp), 0);
    const contentId = React.useId();
    return <header className={`vq-status${collapsed ? " vq-status--collapsed" : ""}`}>
        <div className="vq-status-head">
            {!gameOver && <i className="vq-dot vq-status-turn-dot" style={{background: CONTROLLER_COLORS[G.activePower]}} aria-hidden="true"/>}
            {/* No game title here: the panel shows game status only.  The <h1>
                stays for accessibility and search, visually hidden. */}
            <h1 className="vq-sr-only">Virgin Queen</h1>
            <span className="vq-status-title">
                <span className="vq-status-scenario-name">{scenarioText} · </span>
                {turnText}{phaseText !== "" ? ` · ${phaseText}` : ""}
            </span>
            <strong className="vq-status-current">{currentText}</strong>
            {!collapsed && <span className={me ? "vq-status-me" : undefined}>{me ? `${i18n.chain.vq.header.viewing} ${powerName(me, vqLocale)} · ${cp} CP` : i18n.chain.vq.header.spectator}</span>}
            <button type="button" className="vq-btn vq-btn--text vq-btn--sm vq-status-toggle"
                    aria-label={toggleLabel} title={toggleLabel}
                    aria-expanded={!collapsed} aria-controls={contentId} onClick={toggle}>
                <span aria-hidden="true">{collapsed ? "▾" : "▴"}</span>
            </button>
        </div>
        <div className="vq-status-meta" id={contentId} hidden={collapsed}>
            {standings.map((entry) => <span key={entry.power}
                className={`vq-score${entry.vp === leaderVp && leaderVp > 0 ? " vq-score--leader" : ""}${me === entry.power ? " vq-score--me" : ""}${G.activePower === entry.power ? " vq-score--active" : ""}`}>
                <i className="vq-dot" style={{background: CONTROLLER_COLORS[entry.power]}}/>{powerShortName(entry.power, vqLocale)} <b>{entry.vp} VP</b>
            </span>)}
        </div>
    </header>;
};
