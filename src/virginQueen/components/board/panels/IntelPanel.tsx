import {ActionGroup} from "../../theme";
import {LogPanel} from "../LogPanel";
import {eventTargetOptions, eventTargetValue} from "../../../eventTargets";
import {POLISH_ELECTION_POWERS, polishElectionBidOptions, polishElectionBidValue, polishElectionTargetValue, type PolishElectionBidChoices, type PolishElectionPower} from "../../../polishElection";
import i18n from "../../../../constant/i18n";
import {CONTROLLER_COLORS, powerName, powerShortName, hreReligiousPreferenceName, POWER_INFO, POWERS, rulerName} from "../../../constant/general";
import {cardById, cardName} from "../../../constant/cards";
import {leaderName} from "../../../constant/leaders";
import {baseVp, hreReligiousVp, powerVp, protestantOffMapCount, protestantSpaceCount, religiousSpecialVp, scheduledLeaderEntries, vpBreakdowns} from "../../../util";
import {ownerOf, isActivatedMajor} from "../../../ownership";
import {tutorialFortressVp} from "../../../tutorial";
import {scenarioName} from "../../../scenario";

import {useVQBoard} from "../BoardContext";
import {VqStack, VqText, VqChip} from "../../../ui";

/**
 * End-of-turn VP record (the rulebook's Victory Record Sheet), used by the
 * 25.3 tie-breaker.  Powers run down the rows and turns across the columns;
 * headers are bare turn numbers so a seven-turn game still fits the sidebar
 * (the full label lives in each cell's tooltip).
 */
const VpHistoryTable = () => {
    const {G, vqLocale} = useVQBoard();
    const years = Object.keys(G.vpHistory ?? {}).map(Number).sort((a, b) => a - b);
    if (years.length === 0) return null;
    const powers = POWERS.filter((p) => years.some((y) => G.vpHistory[String(y)][p] !== undefined));
    const best = (y: number) => Math.max(...powers.map((p) => G.vpHistory[String(y)][p] ?? 0));
    const turnLabel = (year: number): string => i18n.chain.vq.intel.turnLong.replace("{turn}", String(year));
    return <ActionGroup title={i18n.chain.vq.intel.vpHistory} storageKey="intel-vp-history">
        <table className="vq-vp-history vq-table">
            <thead><tr>
                <th scope="col" className="vq-text-left">{i18n.chain.vq.intel.turnColumn}</th>
                {years.map((y) => <th scope="col" key={y} title={turnLabel(y)}>{y}</th>)}
            </tr></thead>
            <tbody>{powers.map((p) => <tr key={p}>
                <th scope="row" className="vq-text-left">
                    <i className="vq-swatch" style={{background: CONTROLLER_COLORS[p]}}/>
                    {powerShortName(p, vqLocale)}
                </th>
                {years.map((y) => {
                    const vp = G.vpHistory[String(y)][p];
                    // Bold the outright or shared lead; both sides of a two-way tie mark.
                    const leader = vp !== undefined && vp === best(y);
                    return <td key={y} className={leader ? "vq-vp-leader" : undefined}
                        title={`${powerShortName(p, vqLocale)} · ${turnLabel(y)} · ${vp ?? "–"} VP`}>
                        {vp ?? "–"}
                    </td>;
                })}
            </tr>)}</tbody>
        </table>
        <VqText variant="caption" muted block>
            {i18n.chain.vq.intel.vpHistoryHint}
        </VqText>
    </ActionGroup>;
};

/**
 * Every player-controlled power's VP sources in one table.  The numbers are
 * the same ones `powerVp` sums for victory; an unrevealed HRE religious
 * preference stays hidden from other seats (and out of the counted total).
 */
const VpBreakdownTable = () => {
    const {G, vqLocale, me} = useVQBoard();
    const rows = vpBreakdowns(G);
    if (rows.length === 0) return null;
    const tutorial = G.scenario === "tutorial";
    const hreVisible = me === "hre" || G.hreReligiousPreferenceRevealed === true;
    return <ActionGroup title={i18n.chain.vq.intel.vpBreakdown} storageKey="intel-vp-breakdown">
        <table className="vq-vp-breakdown vq-table">
            <thead><tr>
                <th scope="col" className="vq-text-left">{i18n.chain.vq.intel.vpPower}</th>
                <th scope="col">{i18n.chain.vq.intel.keys}</th>
                <th scope="col">{i18n.chain.vq.intel.base}</th>
                <th scope="col">{i18n.chain.vq.intel.religion}</th>
                <th scope="col">{i18n.chain.vq.intel.bonus}</th>
                {tutorial && <>
                    <th scope="col">{i18n.chain.vq.intel.fortress}</th>
                    <th scope="col">{i18n.chain.vq.intel.cyprus}</th>
                </>}
                <th scope="col" className="vq-vp-total">{i18n.chain.vq.intel.vpTotal}</th>
            </tr></thead>
            <tbody>{rows.map((row) => {
                const hiddenReligion = row.secretReligiousVp && !hreVisible;
                const ownSecretReligion = row.secretReligiousVp && me === "hre";
                const religionCell = hiddenReligion
                    ? i18n.chain.vq.intel.secret
                    : ownSecretReligion
                        ? `${hreReligiousVp(G)} ${i18n.chain.vq.intel.notCounted}`
                        : String(row.religiousVp);
                return <tr key={row.power} data-power={row.power}>
                    <th scope="row" className="vq-text-left">
                        <i className="vq-swatch" style={{background: CONTROLLER_COLORS[row.power]}}/>
                        {powerShortName(row.power, vqLocale)}
                    </th>
                    <td>{row.keyCount}</td>
                    <td>{row.baseVp}</td>
                    <td>{religionCell}</td>
                    <td>{row.bonusVp}</td>
                    {tutorial && <>
                        <td>{row.fortressVp}</td>
                        <td>{row.cyprusVp}</td>
                    </>}
                    <td className="vq-vp-total">{row.total}</td>
                </tr>;
            })}</tbody>
        </table>
        <VqText variant="caption" muted block>
            {i18n.chain.vq.intel.vpBreakdownHint}
        </VqText>
    </ActionGroup>;
};

/**
 * Turn Track visibility: leaders still in the pool with a future arrival turn.
 * Don John and Leicester enter on turn 2, so a turn-1 hotseat sees them under
 * "leaders entering next turn" before anyone has to reveal the schedule.
 */
const LeaderEntrySchedule = () => {
    const {G, vqLocale} = useVQBoard();
    const entries = scheduledLeaderEntries(G);
    if (entries.length === 0) return null;
    const turns = [...new Set(entries.map((entry) => entry.turn))];
    return <div className="vq-leader-schedule">
        <VqText variant="strong" block>
            {i18n.chain.vq.intel.leaderEntries}
        </VqText>
        {turns.map((turn) => <VqText variant="caption" key={turn} muted block
                                        title={i18n.chain.vq.intel.leaderEntriesHint}>
            {turn === G.year + 1
                ? i18n.chain.vq.intel.leadersNextTurn
                : i18n.chain.vq.intel.leadersLaterTurn.replace("{turn}", String(turn))}
            {i18n.chain.vq.punct.colon}
            {entries.filter((entry) => entry.turn === turn).map((entry) =>
                `${leaderName(entry.id, vqLocale)}${i18n.chain.vq.punct.openParen}${powerShortName(entry.power, vqLocale)}${i18n.chain.vq.punct.closeParen}`
            ).join(i18n.chain.vq.punct.list)}
        </VqText>)}
    </div>;
};

export const IntelPanel = () => {
    const {G, log, playerID, vqLocale, militaryGoalFor, militaryGoal, setSelected, me, ps, panelProps} = useVQBoard();
    return <section className="vq-panel vq-intel" {...panelProps("intel")}>
        <div className="vq-panel-heading"><h2>{i18n.chain.vq.shellUi.intelHeading}</h2></div>
        <ActionGroup title={i18n.chain.vq.intel.overview} storageKey="intel-overview">
            {POWERS.map((p) => <VqStack direction="row" spacing="sm" key={p} className="vq-intel-row">
                <i className="vq-swatch vq-swatch--lg" style={{background: CONTROLLER_COLORS[p]}}/>
                <VqText variant="caption" sx={{minWidth: 72}}>{powerShortName(p, vqLocale)} · {ownerOf(G, p) === undefined ? i18n.chain.vq.intel.unactivated : `P${Number(ownerOf(G, p)) + 1}`}</VqText>
                {isActivatedMajor(G, p) && <VqChip
                    >{ownerOf(G, p) === undefined ? i18n.chain.vq.intel.pendingActivation : i18n.chain.vq.intel.activated}</VqChip>}
                <VqChip label={`${powerVp(G, p)} VP`}></VqChip>
                {p === "hre" && G.hreReligiousPreferenceChosen && <VqChip
                    label={G.hreReligiousPreference !== undefined && (me === "hre" || G.hreReligiousPreferenceRevealed)
                        ? `${G.hreReligiousPreferenceRevealed ? i18n.chain.vq.intel.revealed : i18n.chain.vq.intel.secret}${i18n.chain.vq.punct.colon}${hreReligiousPreferenceName(G.hreReligiousPreference, vqLocale)} · ${hreReligiousVp(G)} VP${G.hreReligiousPreferenceRevealed ? "" : i18n.chain.vq.intel.notCounted}`
                        : i18n.chain.vq.intel.secretChosen}></VqChip>}
                <VqChip
                      title={i18n.chain.vq.intel.militaryGoalHint.replace("{goal}", String(militaryGoalFor(p)))}>{militaryGoal(p)}</VqChip>
                <VqChip label={`${G.handCounts?.[p] ?? G.powers[p].cards.length}${i18n.chain.vq.intel.cards}`}></VqChip>
                {(G.homeCardSetAsideCounts?.[p] ?? 0) > 0 &&
                    <VqChip label={`${i18n.chain.vq.intel.faceDown} ${G.homeCardSetAsideCounts?.[p]}`}></VqChip>}
                {G.powers[p].wars.length > 0 && <VqText variant="caption" muted>
                    {i18n.chain.vq.intel.war}{i18n.chain.vq.punct.colon}{G.powers[p].wars.map((w) => powerShortName(w, vqLocale)).join("/")}
                </VqText>}
            </VqStack>)}
            <LeaderEntrySchedule/>
        </ActionGroup>
        <VpHistoryTable/>
        <VpBreakdownTable/>
        {me !== undefined && ps !== undefined && <ActionGroup title={i18n.chain.vq.intel.myPower} storageKey="intel-my-power">
            <VqStack direction="row" sx={{alignItems: "center"}} className="vq-intel-row">
                <i className="vq-swatch vq-swatch--lg" style={{background: CONTROLLER_COLORS[me]}}/>
                <VqText variant="subtitle" sx={{fontWeight: 700}}>{powerName(me, vqLocale)}</VqText>
                <VqChip label={`${powerVp(G, me)} VP`}></VqChip>
                <VqChip
                      title={i18n.chain.vq.intel.militaryGoalHint.replace("{goal}", String(militaryGoalFor(me)))}>{militaryGoal(me)}</VqChip>
            </VqStack>
            <VqText variant="caption" muted>
                {i18n.chain.vq.intel.ruler}{i18n.chain.vq.punct.colon}{ps.ruler === "elizabethDead" ? i18n.chain.vq.intel.elizabethDead : rulerName(ps.ruler, vqLocale)}{i18n.chain.vq.punct.openParen}{i18n.chain.vq.intel.admin} {ps.ruler === "elizabethDead" ? 1 : POWER_INFO[me].ruler.admin} / {i18n.chain.vq.intel.extraCards} {ps.ruler === "elizabethDead" ? 0 : POWER_INFO[me].ruler.cardBonus}{i18n.chain.vq.punct.closeParen}
                · {i18n.chain.vq.intel.base} {baseVp(G, me)} + {i18n.chain.vq.intel.religion} {religiousSpecialVp(G, me)} + {i18n.chain.vq.intel.bonus} {ps.bonusVp}
            </VqText>
            <VqStack direction="row" sx={{mt: 0.5}}>
                <VqText variant="caption">{i18n.chain.vq.intel.wars}: {ps.wars.length > 0 ? ps.wars.map((w) => powerShortName(w, vqLocale)).join(", ") : i18n.chain.vq.intel.none}</VqText>
                <VqText variant="caption">{i18n.chain.vq.intel.allies}: {ps.allies.length > 0 ? ps.allies.map((w) => powerShortName(w, vqLocale)).join(", ") : i18n.chain.vq.intel.none}</VqText>
                <VqText variant="caption">{i18n.chain.vq.intel.treasures}: {ps.treasures.length}</VqText>
            </VqStack>
        </ActionGroup>}

        {G.espionage?.inspections.filter((entry) => playerID !== null && ownerOf(G, entry.viewer) === playerID).map((entry) =>
            <ActionGroup key={`${entry.viewer}:${entry.target}`} title={`${i18n.chain.vq.intel.secretIntel} · ${powerName(entry.target, vqLocale)}${i18n.chain.vq.intel.handSnapshot}`}>
                <VqText variant="caption">{i18n.chain.vq.intel.onlyYou}</VqText>
                {entry.cards.map((id) => <VqText variant="body" key={id}>{cardName(id, vqLocale)} · {cardById(id).cp} CP</VqText>)}
            </ActionGroup>)}
        <ActionGroup title={`${i18n.chain.vq.intel.log} · ${G.log.length}`} storageKey="intel-log">
            <LogPanel log={G.log} marks={G.logMarks} codes={G.logI18n}
                      myName={me !== undefined ? powerName(me, vqLocale) : undefined}
                      onSelectSpace={(id) => setSelected(id)}/>
        </ActionGroup>
        <ActionGroup title={i18n.chain.vq.intel.scenario} storageKey="intel-scenario">
            <VqText variant="body" title={G.scenario === "tutorial" ? undefined : i18n.chain.vq.intel.protestantSpacesGoalHint}>{scenarioName(G.scenario, vqLocale)} · {i18n.chain.vq.intel.deck} {G.deckCount ?? 0} · {G.scenario === "tutorial"
                ? `${i18n.chain.vq.intel.protestantSpaces} ${protestantSpaceCount(G)}`
                : i18n.chain.vq.intel.protestantSpacesGoal.replace("{count}", String(protestantSpaceCount(G)))}</VqText>
            {G.scenario !== "tutorial" && <VqText variant="body" title={protestantOffMapCount(G) > 0
                ? `${i18n.chain.vq.intel.protestantSpacesGoalHint} ${i18n.chain.vq.intel.protestantOffMapHint}`
                : i18n.chain.vq.intel.protestantSpacesGoalHint}>
                {i18n.chain.vq.intel.catholicReligiousGoal}
                {protestantOffMapCount(G) > 0 && ` · ${i18n.chain.vq.intel.protestantOffMap.replace("{count}", String(protestantOffMapCount(G)))}`}
            </VqText>}
            {G.scenario !== "tutorial" && <VqText variant="body" title={i18n.chain.vq.intel.militaryGoalSummaryHint}>
                {i18n.chain.vq.intel.militaryGoalSummary.replace("{targets}",
                    POWERS.map((p) => `${powerShortName(p, vqLocale)} ${POWER_INFO[p].autoWinKeys}`).join(" / "))}
            </VqText>}
            {G.scenario !== "tutorial" && <VqText variant="body" title={i18n.chain.vq.intel.vpVictoryGoalHint}>
                {i18n.chain.vq.intel.vpVictoryGoal}
            </VqText>}
            {G.scenario === "tutorial" && <>
                <VqText variant="body">{i18n.chain.vq.intel.tutorialOttoman}</VqText>
                <VqText variant="body">{i18n.chain.vq.intel.tutorialOttoman2} {powerVp(G, "ottoman")} VP ({i18n.chain.vq.intel.keys} {baseVp(G, "ottoman")}, {i18n.chain.vq.intel.fortress} {tutorialFortressVp(G)}, {i18n.chain.vq.intel.other} {G.powers.ottoman.bonusVp}). {i18n.chain.vq.intel.remainingTurns}: {Math.max(0, 4 - G.year)}.</VqText>
            </>}
        </ActionGroup>
    </section>;
};
