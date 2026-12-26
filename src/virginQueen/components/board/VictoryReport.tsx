import React from "react";
import i18n from "../../../constant/i18n";
import {CONTROLLER_COLORS, POWER_INFO, Power, VQGame, VQLocale, VictoryReason, powerName} from "../../constant/general";
import {controlledKeys, powerVp, protestantKeysOutsideNetherlands, protestantOffMapInArea, protestantSpaceCount, protestantSpacesInArea, victoryStandings, automaticVictoryCandidates} from "../../util";
import {isActivatedMajor, ownerOf, participatingPowers} from "../../ownership";
import {VqText} from "../../ui";

/** A row of the final score table. */
export interface VictoryFinalRow {
    power: Power;
    vp: number;
    winner: boolean;
}

/** Key-city count the engine uses for a military victory. */
const militaryKeyCount = (G: VQGame, power: Power): number => power === "protestant"
    ? protestantKeysOutsideNetherlands(G).length
    : controlledKeys(G, power).length;

/**
 * Final score table: every power that still participates, highest first.
 * Activated majors are not in `victoryStandings` because they cannot win, so
 * they stay out of the table and go to their own note instead.
 */
export const victoryFinalRows = (G: VQGame, winner: Power): VictoryFinalRow[] => {
    const standings = victoryStandings(G);
    const rows = standings.map((entry) => ({...entry, winner: entry.power === winner}));
    // A winner that somehow never made the standings still belongs in the table.
    if (!rows.some((row) => row.power === winner)) {
        rows.push({power: winner, vp: powerVp(G, winner), winner: true});
        rows.sort((a, b) => b.vp - a.vp);
    }
    return rows;
};

const shortVictory = (reason: VictoryReason, locale: VQLocale): string =>
    (i18n.chain.vq.shell.victoryShort as Record<string, string>)[reason] ?? reason;

/**
 * Everything the game-over panel should say beyond the one-line reason:
 * the threshold that was actually met, the powers that were barred from a
 * military victory, and any second automatic victory settled in the same
 * action (rule 25.1).
 */
export const victoryNotes = (
    G: VQGame,
    winner: Power,
    reason: string,
    locale: VQLocale,
): string[] => {
    // The tutorial's victory conditions are scripted and explained by its own
    // reason line; a generic rulebook tally would only contradict it.
    if (G.scenario === "tutorial") return [];
    const t = i18n.chain.vq.shell;
    const notes: string[] = [];
    const standings = victoryStandings(G);
    const [top, second] = standings;
    const winnerVp = powerVp(G, winner);
    if (reason === "standard" && top !== undefined) {
        notes.push(t.standardTally
            .replace("{vp}", String(winnerVp))
            .replace("{threshold}", "25"));
    }
    if (reason === "domination" && top !== undefined && second !== undefined) {
        notes.push(t.dominationTally
            .replace("{margin}", String(top.vp - second.vp))
            .replace("{threshold}", "5"));
    }
    if (reason === "military") {
        notes.push(t.militaryTally
            .replace("{count}", String(militaryKeyCount(G, winner)))
            .replace("{goal}", String(POWER_INFO[winner].autoWinKeys)));
    }
    if (reason === "protestantReligious") {
        notes.push(t.protestantTally.replace("{count}", String(protestantSpaceCount(G))));
    }
    if (reason === "catholicReligious") {
        const areas = protestantSpacesInArea(G, "france") + protestantSpacesInArea(G, "scotland") +
            protestantOffMapInArea(G, "france") + protestantOffMapInArea(G, "scotland");
        notes.push(t.catholicTally
            .replace("{count}", String(protestantSpaceCount(G)))
            .replace("{areas}", String(areas)));
    }
    // Only a power that is actually activated (and therefore controlled) is
    // barred from a military win; an inactive HRE in a 5-player game is not.
    const activated = participatingPowers(G).filter((power) => isActivatedMajor(G, power) && ownerOf(G, power) !== undefined);
    if (activated.length > 0) {
        notes.push(t.activatedMajors.replace("{powers}", activated.map((power) => powerName(power, locale)).join(i18n.chain.vq.punct.list)));
    }
    // Rule 25.1 only resolves automatic victories; the panel lists every
    // condition that was met in the same action, not only the winner's.
    const automatic = reason === "military" || reason === "protestantReligious" ||
        reason === "catholicReligious" || reason === "catholicRebellion";
    if (automatic) {
        const conditions = [...new Map(automaticVictoryCandidates(G).map((entry) => [
            `${entry.winner}:${entry.reason}`,
            `${powerName(entry.winner, locale)} · ${shortVictory(entry.reason, locale)}`,
        ])).values()];
        if (conditions.length > 1) {
            notes.push(t.simultaneousVictories
                .replace("{conditions}", conditions.join(i18n.chain.vq.punct.list))
                .replace("{winner}", powerName(winner, locale)));
        }
    }
    return notes;
};

/** Final standings and threshold notes under the game-over headline. */
export const VictoryReport = ({G, winner, reason, locale}: {
    G: VQGame; winner: Power; reason: string | undefined; locale: VQLocale;
}) => {
    const rows = victoryFinalRows(G, winner);
    if (rows.length === 0 && reason === undefined) return null;
    const notes = reason === undefined ? [] : victoryNotes(G, winner, reason, locale);
    return <div className="vq-victory" data-testid="vq-victory">
        {rows.length > 0 && <>
            <VqText variant="strong" block>{i18n.chain.vq.shell.finalStandings}</VqText>
            <ol className="vq-victory-list">
                {rows.map((row, index) => <li key={row.power}
                    className={`vq-victory-row${row.winner ? " vq-victory-row--winner" : ""}`}>
                    <span className="vq-victory-rank">{index + 1}</span>
                    <i className="vq-swatch" style={{background: CONTROLLER_COLORS[row.power]}}/>
                    <span className="vq-victory-power">{powerName(row.power, locale)}</span>
                    {ownerOf(G, row.power) !== undefined && <span className="vq-victory-owner">P{Number(ownerOf(G, row.power)) + 1}</span>}
                    <b className="vq-victory-vp">{row.vp} VP</b>
                </li>)}
            </ol>
        </>}
        {notes.map((note, index) => <VqText variant="caption" block key={index}>{note}</VqText>)}
    </div>;
};
