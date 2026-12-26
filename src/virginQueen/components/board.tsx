import React from "react";
import i18n from "../../constant/i18n";
import {VQSurface} from "./theme";
import {VqButton, VqChip, VqDrawer, VqSheet, VqStack, VqText, VqToast} from "../ui";
import {ConfirmDialog} from "./board/ConfirmDialog";
import {StepBanner} from "./board/StepBanner";
import {DiceToast} from "./board/DiceToast";
import {PendingBeaconPanel} from "./board/PendingPanels/BeaconPanel";
import {PendingEspionagePanel} from "./board/PendingPanels/EspionagePanel";
import {PendingAbjurationPanel} from "./board/PendingPanels/AbjurationPanel";
import {PendingCityRebelsPanel} from "./board/PendingPanels/CityRebelsPanel";
import {PendingConversionPanel} from "./board/PendingPanels/ConversionPanel";
import {PendingGouvernantePanel} from "./board/PendingPanels/GouvernantePanel";
import {PendingNostradamusPanel} from "./board/PendingPanels/NostradamusPanel";
import {PendingBlackQueenPanel} from "./board/PendingPanels/BlackQueenPanel";
import {PendingScienceTreasurePanel} from "./board/PendingPanels/ScienceTreasurePanel";
import {PendingGregorianPanel} from "./board/PendingPanels/GregorianPanel";
import {PendingCardEventPanel} from "./board/PendingPanels/CardEventPanel";
import {PendingActionResponsePanel} from "./board/PendingPanels/ActionResponsePanel";
import {PendingPiracyPanel} from "./board/PendingPanels/PiracyPanel";
import {PendingWorldPiracyPanel} from "./board/PendingPanels/WorldPiracyPanel";
import {PendingFieldRetreatPanel} from "./board/PendingPanels/FieldRetreatPanel";
import {PendingReliefWithholdPanel} from "./board/PendingPanels/ReliefWithholdPanel";
import {PendingReliefSplitPanel} from "./board/PendingPanels/ReliefSplitPanel";
import {PendingNavalAvoidPanel} from "./board/PendingPanels/NavalAvoidPanel";
import {PendingNavalRetreatPanel} from "./board/PendingPanels/NavalRetreatPanel";
import {PendingNavalCasualtiesPanel} from "./board/PendingPanels/NavalCasualtiesPanel";
import {PendingLandAvoidPanel} from "./board/PendingPanels/LandAvoidPanel";
import {PendingLandInterceptPanel} from "./board/PendingPanels/LandInterceptPanel";
import {PendingFieldCardsPanel} from "./board/PendingPanels/FieldCardsPanel";
import {PendingAssaultCardsPanel} from "./board/PendingPanels/AssaultCardsPanel";
import {PendingNavalCombatCardsPanel} from "./board/PendingPanels/NavalCombatCardsPanel";
import {PendingTutorialEventPanel} from "./board/PendingPanels/TutorialEventPanel";
import {PendingTributePanel} from "./board/PendingPanels/TributePanel";
import {PendingIntercessionPanel} from "./board/PendingPanels/IntercessionPanel";
import {PendingPuritansPanel} from "./board/PendingPanels/PuritansPanel";
import {PendingMutinyPanel} from "./board/PendingPanels/MutinyPanel";
import {PendingBattlePanel} from "./board/PendingPanels/BattlePanel";
import {PendingActivationPanel} from "./board/PendingPanels/ActivationPanel";
import {PendingMinorDiplomacyPanel} from "./board/PendingPanels/MinorDiplomacyPanel";
import {PendingInterceptPanel} from "./board/PendingPanels/InterceptPanel";
import {PendingInterceptionOrderPanel} from "./board/PendingPanels/InterceptionOrderPanel";
import {PendingPolishElectionPanel} from "./board/PendingPanels/PolishElectionPanel";
import ExportLogButton from "../../components/export-log-button";
import {CONTROLLER_COLORS, powerName, minorName, landCount, Power, powerAt, treasureName} from "../constant/general";
import {cardById, cardName} from "../constant/cards";
import {formationCapacity, irishRebelMoveTargets, landNeighbors} from "../util";
import {VQMap} from "./map";
import {TutorialGuide} from "./tutorial-guide";
import {ownerOf} from "../ownership";

import {CardArt, VirginQueenBoardProps, cardKindLabel, gameOverReasonText, placeLabel, vpTieBreakSummary} from "./board/helpers";
import {VictoryReport} from "./board/VictoryReport";
import {useBoardState} from "./board/useBoardState";
import {VQBoardContext} from "./board/BoardContext";
import {CardDrawPanel} from "./board/panels/CardDrawPanel";
import {ActionPhasePanel} from "./board/panels/ActionPhasePanel";
import {DiplomacyPanel} from "./board/panels/DiplomacyPanel";
import {SpringPanel} from "./board/panels/SpringPanel";
import {CardDetail} from "./board/panels/CardDetail";
import {SpaceDetail} from "./board/panels/SpaceDetail";
import {IntelPanel} from "./board/panels/IntelPanel";
import {StatusOverlay} from "./board/StatusOverlay";
import {SettlementPanel} from "./SettlementPanel";
export * from "./board/helpers";

const SIDEBAR_WIDTH_KEY = "vq.sidebarWidth";
const SIDEBAR_MIN = 320;
const SIDEBAR_MAX = 560;
const clampSidebarWidth = (width: number): number => Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, Math.round(width)));

const readSidebarWidth = (): number | null => {
    if (typeof window === "undefined") return null;
    try {
        const stored = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY));
        return Number.isFinite(stored) && stored >= SIDEBAR_MIN && stored <= SIDEBAR_MAX ? stored : null;
    } catch {
        return null;
    }
};

export const VirginQueenBoard = (props: VirginQueenBoardProps) => {
    const board = useBoardState(props);
    const review = props.G.settlementReviews?.[0];
    const {setMode, G, ctx, log, moves, playerID, matchID, vqLocale, selected, isDesktop, mobileView, setMobileView, handExpanded, setHandExpanded, selectedCard, setSelectedCard, actionRef, sidebarRef, panelID, mode, from, setFrom, movingUnits, movingLeaders, setTransportZones, actionNotice, setActionNotice, openCard, gregorianTarget, setGregorianTarget, setSelectedActionResponder, selectedAbjurationPower, setSelectedAbjurationPower, confirmAction, setConfirmAction, formationSheetOpen, setFormationSheetOpen, setViewPower, owned, piracyResponder, actionResponders, myActionChoices, actionResponder, responsePower, me, myTurn, switchToTab, phase, ps, cp, hand, canAct, vqCombatRetrieve, mapHighlights, stepInfo, stackPicker, formationSummary, onSelect, space, spaceDef, selectedSea, pendingPower, hasResponse, winterChoiceRequired, needsAction, winterChoiceLabel, winterReturnHint, panelProps} = board;
    const [sidebarWidth, setSidebarWidth] = React.useState<number | null>(readSidebarWidth);
    const sidebarWidthNow = React.useRef(sidebarWidth);
    sidebarWidthNow.current = sidebarWidth;
    const saveSidebarWidth = (width: number | null): void => {
        setSidebarWidth(width);
        try {
            if (width === null) window.localStorage.removeItem(SIDEBAR_WIDTH_KEY);
            else window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
        } catch {
            // Storage can be unavailable; the drag still works for this session.
        }
    };
    const resetSidebarWidth = (): void => saveSidebarWidth(null);
    const startSidebarDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (!isDesktop || event.button !== 0) return;
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = sidebarRef.current?.getBoundingClientRect().width ?? sidebarWidthNow.current ?? 360;
        let latest = sidebarWidthNow.current;
        const onMove = (moveEvent: PointerEvent): void => {
            latest = clampSidebarWidth(startWidth + (startX - moveEvent.clientX));
            setSidebarWidth(latest);
        };
        const onUp = (): void => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            if (latest !== null) saveSidebarWidth(latest);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    };
    // Rule 13.1/16.1/10.6: the first click of a move (or of Spring Deployment)
    // picks the origin, so those highlights are starting points, not targets.
    const originStep = mapHighlights !== undefined && from === null &&
        (mode === "moveLand" || mode === "moveNaval" || mode === "navalTransport" || mode === "spring");
    const actionPanel = () => {
        if (review) return <VqText>{vqLocale === "en" ? "Review the settlement before continuing." : "请先核对结算，再继续游戏。"}</VqText>;
        if (G.pendingPolishElection) {
            const bidder = G.pendingPolishElection.remaining[0];
            return <PendingPolishElectionPanel G={G} playerID={playerID}
                onBid={(bid) => moves.choosePolishBid({bid})}
                switchToTab={bidder !== undefined ? switchToTab(bidder) : undefined}/>;
        }
        if (G.pendingNavigation) {
            const pending = G.pendingNavigation;
            const holder = ownerOf(G, pending.holder) === playerID;
            const experienced = pending.kind === "experiencedNavigator";
            return <VqStack spacing="sm">
                <VqText>{experienced
                    ? (vqLocale === "en" ? "Experienced Navigator (#43)" : "老练航海家 (#43)")
                    : (vqLocale === "en" ? "Scurvy (#45)" : "坏血病 (#45)")}</VqText>
                <VqText variant="caption">{experienced
                    ? (vqLocale === "en" ? `${pending.captainName} is about to roll navigation.` : `${pending.captainName} 即将进行航行检定。`)
                    : G.lastRolls}</VqText>
                {holder && <>
                    <VqButton variant="primary" small onClick={() => moves.respondNavigation({choice: "play"})}>
                        {experienced ? (vqLocale === "en" ? "Play #43" : "打出 #43") : "-1"}
                    </VqButton>
                    <VqButton small onClick={() => moves.declineNavigationResponse()}>{vqLocale === "en" ? "Decline" : "放弃"}</VqButton>
                </>}
            </VqStack>;
        }
        if (G.pendingTreasureFleet) {
            const pending = G.pendingTreasureFleet;
            const holder = ownerOf(G, pending.power) === playerID;
            return <VqStack spacing="sm">
                <VqText>{vqLocale === "en" ? "Treasure Fleet (#38)" : "宝藏船队 (#38)"}</VqText>
                <VqText variant="caption">{G.lastRolls}</VqText>
                {holder ? <VqStack direction="row" spacing="sm" wrap>
                    <VqButton variant="primary" small onClick={() => moves.respondTreasureFleetReroll({choice: "reroll"})}>
                        {vqLocale === "en" ? "Reroll" : "重掷"}
                    </VqButton>
                    <VqButton small onClick={() => moves.respondTreasureFleetReroll({choice: "keep"})}>
                        {vqLocale === "en" ? "Keep" : "保留"}
                    </VqButton>
                </VqStack> : <VqText variant="caption">
                    {vqLocale === "en" ? "Waiting for England to decide." : "等待英格兰决定。"}
                </VqText>}
            </VqStack>;
        }
        if (G.pendingBlackQueen) return <PendingBlackQueenPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingEspionage) return <PendingEspionagePanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingTribute) return <PendingTributePanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingIntercession) return <PendingIntercessionPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingPuritans) return <PendingPuritansPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingAbjuration) return <PendingAbjurationPanel G={G} moves={moves} playerID={playerID}
            selectedPower={selectedAbjurationPower} onSelect={setSelectedAbjurationPower}/>;
        if (G.pendingCityRebels) return <PendingCityRebelsPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingConversion) return <PendingConversionPanel G={G} moves={moves} playerID={playerID} ctx={ctx}/>;
        if (G.pendingNostradamus) return <PendingNostradamusPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingGouvernante) return <PendingGouvernantePanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingScienceTreasure) return <PendingScienceTreasurePanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingMutiny) return <PendingMutinyPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.gregorianResponse) return <PendingGregorianPanel G={G} moves={moves} playerID={playerID}
            target={gregorianTarget} onTargetChange={setGregorianTarget}/>;
        if (G.pendingCardEvent) return <PendingCardEventPanel G={G} moves={moves} playerID={playerID}
            numPlayers={ctx.numPlayers ?? 6}/>;
        if (G.pendingBeacon) return <PendingBeaconPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingInterceptionOrder) return <PendingInterceptionOrderPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingIntercept) return <PendingInterceptPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingAction) return <PendingActionResponsePanel G={G} moves={moves} playerID={playerID}
            responders={actionResponders} choices={myActionChoices} responder={actionResponder}
            onSelectResponder={(power) => setSelectedActionResponder(power)}/>;
        if (G.pendingPiracy) return <PendingPiracyPanel G={G} moves={moves} playerID={playerID}
            responder={piracyResponder as Power}/>;
        if (G.pendingWorldPiracy) return <PendingWorldPiracyPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingTutorialEvent) return <PendingTutorialEventPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingBattle) return <PendingBattlePanel G={G} moves={moves} playerID={playerID} retrieve={vqCombatRetrieve}/>;
        if (G.pendingFieldRetreat) return <PendingFieldRetreatPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingReliefWithhold) return <PendingReliefWithholdPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingReliefSplit) return <PendingReliefSplitPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingNavalAvoid) return <PendingNavalAvoidPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingNavalRetreat) return <PendingNavalRetreatPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingNavalCasualties) return <PendingNavalCasualtiesPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingLandAvoid) return <PendingLandAvoidPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingLandIntercept) return <PendingLandInterceptPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingFieldCards) return <PendingFieldCardsPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingAssaultCards) return <PendingAssaultCardsPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingNavalCards || G.pendingNavalAfterRoll) return <PendingNavalCombatCardsPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingActivation) return <PendingActivationPanel G={G} moves={moves} playerID={playerID}/>;
        if (G.pendingMinorIntervention || G.pendingMinorWarDeclarations) {
            return <PendingMinorDiplomacyPanel G={G} moves={moves} playerID={playerID}/>;
        }
        if (G.pendingRebelMove) {
            const pending = G.pendingRebelMove;
            const isResponder = ownerOf(G, pending.power) === playerID;
            const targets = irishRebelMoveTargets(G);
            return <VqStack spacing="sm">
                <VqText>{powerName(pending.power, vqLocale)}: {i18n.chain.vq.board.rebelMove}</VqText>
                <VqText variant="caption">
                    {minorName(pending.minor, vqLocale)} {i18n.chain.vq.board.rebelsIn} {placeLabel(pending.space)}
                </VqText>
                {isResponder && targets.map((id) =>
                    <VqButton key={id} small onClick={() => moves.chooseRebelMove({to: id})}>
                        {i18n.chain.vq.board.moveTo} {placeLabel(id)}
                    </VqButton>)}
                {isResponder && <VqButton small onClick={() => moves.chooseRebelMove({to: "decline"})}>
                    {i18n.chain.vq.board.declineRebelMove}
                </VqButton>}
            </VqStack>;
        }
        if (G.pendingIrishLoss) {
            const pending = G.pendingIrishLoss;
            const isResponder = ownerOf(G, pending.power) === playerID;
            const label = vqLocale === "en"
                ? "Irish Rebellion: England chooses the Dublin/Kinsale losses"
                : "爱尔兰叛乱：英格兰选择从都柏林/金赛尔移除的损失";
            const remaining = vqLocale === "en"
                ? `Remaining: ${pending.regular} regular(s), ${pending.merc} mercenary(ies)`
                : `剩余：正规军 ${pending.regular}，雇佣兵 ${pending.merc}`;
            return <VqStack spacing="sm">
                <VqText>{label}</VqText>
                <VqText variant="caption" muted>{remaining}</VqText>
                {isResponder && (["regular", "merc"] as const).map((kind) =>
                    pending[kind] > 0 && (["dublin", "kinsale"] as const).map((id) => {
                        const available = G.spaces[id].land.england?.[kind] ?? 0;
                        const text = vqLocale === "en"
                            ? `Remove ${kind} from ${placeLabel(id)} (${available} there)`
                            : `从 ${placeLabel(id)} 移除${kind === "regular" ? "正规军" : "雇佣兵"}（现有 ${available}）`;
                        return <VqButton key={`${kind}-${id}`} small disabled={available <= 0 || !isResponder}
                            onClick={() => moves.chooseIrishLoss({space: id, kind})}>{text}</VqButton>;
                    }))}
            </VqStack>;
        }
        if (me === undefined) {
            return <VqText variant="caption">{i18n.chain.vq.actionPanel.spectator}</VqText>;
        }
        if (phase === "cardDraw") return <CardDrawPanel/>;
        if (phase === "action") return <ActionPhasePanel/>;
        if (phase === "diplomacy") return <DiplomacyPanel/>;
        if (phase === "spring") return <SpringPanel/>;
        return null;
    };

    // The power whose move the table is waiting on, and whether that is this seat.
    const turnPower: Power = (hasResponse ? pendingPower : undefined) ?? G.activePower;
    const actingNow = ctx.gameover === undefined && (myTurn || responsePower !== undefined || winterChoiceRequired);
    // A top-score tie is decided by recorded VP, not by the panel order; spell
    // out which turn settled it so the result is not mistaken for a bug.  Only
    // Standard and Time Limit victories are decided by score.
    const tieBreakSummary = ctx.gameover !== undefined && (ctx.gameover.reason === "standard" || ctx.gameover.reason === "timeLimit")
        ? vpTieBreakSummary(G, vqLocale) : undefined;
    const singleClickMode = mode !== "inspect" && mode !== "spring" && mode !== "moveLand" && mode !== "moveNaval" && mode !== "navalTransport";
    const tabs: Array<[string, string]> = [["map", i18n.chain.vq.shell.map],
        ["action", needsAction ? i18n.chain.vq.shell.actionNeeded : i18n.chain.vq.shell.action],
        ["hand", `${i18n.chain.vq.shell.hand} ${hand.length}`], ["intel", i18n.chain.vq.shell.intel]];
    const hasSpaceCard = selected !== undefined && (spaceDef !== undefined || selectedSea !== undefined);

    return <VQBoardContext.Provider value={board}><VQSurface><div className={`vq-board ${actingNow ? "vq-board--my-turn" : "vq-board--waiting"}`}
        style={{"--vq-turn-color": CONTROLLER_COLORS[turnPower]} as React.CSSProperties}>
        <a className="vq-skip-link" href={`#${panelID}-action`} onClick={(event) => {
            // On a phone the Orders pane may be behind the dock; bring it up so
            // the skip link lands on a visible panel.
            if (!isDesktop) setMobileView("action");
            event.preventDefault();
            document.getElementById(`${panelID}-action`)?.focus();
        }}>{i18n.chain.vq.shell.skipToActions}</a>
        <StatusOverlay/>
        {review && <SettlementPanel key={`${review.id}-${review.revision}`} review={review} locale={vqLocale}
            playerID={playerID} moves={moves} onSwitchSeat={props.onSwitchSeat}/>}
        {!review && hasResponse && <div className="vq-response" role="status" aria-live="polite">
            <span>{i18n.chain.vq.shell.responseNeeded} · {powerName(pendingPower, vqLocale)}{ownerOf(G, pendingPower) === playerID ? ` · ${i18n.chain.vq.shell.yourTurn}` : ` · ${i18n.chain.vq.shell.waiting}`}{switchToTab(pendingPower) !== undefined ? ` · ${switchToTab(pendingPower)}` : ""}</span>
            {!isDesktop && <VqButton small variant="primary" onClick={() => setMobileView("action")}>{i18n.chain.vq.shell.viewResponse}</VqButton>}
        </div>}
        {!review && !hasResponse && winterChoiceRequired && <div className="vq-response" role="status" aria-live="polite">
            <span>{winterChoiceLabel}{me !== undefined ? ` · ${powerName(me, vqLocale)}` : ""}</span>
            {!isDesktop && <VqButton small variant="primary" onClick={() => setMobileView("action")}>{i18n.chain.vq.shell.viewResponse}</VqButton>}
        </div>}
        {/* Winter return revisions are optional: the automatic move already
            stands, so this only points at the extra choices in Card Draw. */}
        {!review && !hasResponse && winterReturnHint && <div className="vq-response" role="status" aria-live="polite">
            <span>{winterChoiceLabel}{me !== undefined ? ` · ${powerName(me, vqLocale)}` : ""}</span>
            {!isDesktop && <VqButton small variant="primary" onClick={() => setMobileView("action")}>{i18n.chain.vq.shell.viewResponse}</VqButton>}
        </div>}
        <div className="vq-workspace" style={sidebarWidth !== null ? {"--vq-sidebar-width": `${sidebarWidth}px`} as React.CSSProperties : undefined}>
            <section className="vq-panel vq-map-panel" {...panelProps("map")}>
                <VQMap G={G} selected={selected} origin={from} onSelect={onSelect}
                       highlights={mapHighlights} highlightLabel={originStep ? i18n.chain.vq.legend.origin : undefined}
                       dimUnavailable/>
                {!isDesktop && from !== null && (mode === "spring" || mode === "moveLand" || mode === "navalTransport") &&
                        <div className="vq-map-formation">
                            <VqText variant="caption" className="vq-formation-summary"
                                style={{color: landCount(movingUnits) > formationCapacity(movingLeaders) ? "var(--vq-danger)" : undefined}}>
                                {formationSummary()}
                            </VqText>
                            <VqButton small onClick={() => setFormationSheetOpen(true)}>
                                {i18n.chain.vq.springUi.adjustFormation}
                            </VqButton>
                        </div>}
                {stepInfo !== undefined && <StepBanner steps={stepInfo.steps} active={stepInfo.active}
                    hint={from !== null && (mode === "spring" || mode === "moveLand" || mode === "navalTransport")
                        ? i18n.chain.vq.step.unitsHint
                        : singleClickMode ? (i18n.chain.vq.step.hint as Record<string, string>)[mode] : undefined}
                    onCancel={() => {
                        // A staged origin is undone first; otherwise cancel leaves the action mode.
                        if (from !== null) {setFrom(null); setTransportZones([]);} else if (mode !== "spring") setMode("inspect");
                    }}/>}
                {/* The selected space's card sits under the map and never covers
                    a click target; on a phone its button opens the Orders pane. */}
                <div className="vq-space-card" hidden={!hasSpaceCard}>
                    <SpaceDetail/>
                    {!isDesktop && <div className="vq-space-card__open">
                        <VqButton small variant="primary" onClick={() => setMobileView("action")}>
                            {i18n.chain.vq.shell.detailOps}
                        </VqButton>
                    </div>}
                </div>
            </section>
            {isDesktop && <div className="vq-sidebar-resizer" role="separator" aria-orientation="vertical" tabIndex={0}
                aria-label={i18n.chain.vq.shellUi.resizeSidebar}
                title={`${i18n.chain.vq.shellUi.resizeSidebar} · ${i18n.chain.vq.shellUi.resizeSidebarHint}`}
                onPointerDown={startSidebarDrag} onDoubleClick={resetSidebarWidth}
                onKeyDown={(event) => {
                    const current = sidebarRef.current?.getBoundingClientRect().width ?? sidebarWidthNow.current ?? 360;
                    if (event.key === "ArrowLeft") {
                        event.preventDefault();
                        saveSidebarWidth(clampSidebarWidth(current + 16));
                    } else if (event.key === "ArrowRight") {
                        event.preventDefault();
                        saveSidebarWidth(clampSidebarWidth(current - 16));
                    } else if (event.key === "Home" || event.key === "Enter") {
                        event.preventDefault();
                        resetSidebarWidth();
                    }
                }}/>}
            <aside className="vq-sidebar" ref={sidebarRef} aria-label={i18n.chain.vq.shellUi.sidebarAria}>
            <section className="vq-panel vq-actions" ref={actionRef} {...panelProps("action")}>
                <TutorialGuide G={G} ctx={ctx} playerID={playerID}/>
                <div className="vq-panel-heading"><h2>{ctx.gameover !== undefined ? i18n.chain.vq.shell.gameOver :
                    hasResponse ? i18n.chain.vq.shell.responseSettlement : i18n.chain.vq.shell.currentAction}</h2>
                    {ctx.gameover === undefined && <VqChip tone="filled">{me ? `${cp} CP` : i18n.chain.vq.shell.spectator}</VqChip>}</div>
                {actionNotice !== undefined && <div className="vq-notice vq-notice--error" role="alert">
                    <span className="vq-grow">{actionNotice}</span>
                    <VqButton variant="text" small onClick={() => setActionNotice(undefined)} aria-label={i18n.chain.vq.shell.close}>×</VqButton>
                </div>}
                {owned.length > 1 && <VqStack direction="row" spacing="sm" wrap>
                    {owned.map((power) => <VqButton key={power} small disabled={myTurn || !!responsePower}
                        pressed={me === power} onClick={() => setViewPower(power)}>{powerName(power, vqLocale)}</VqButton>)}
                </VqStack>}
                {ctx.gameover !== undefined ? <div className="vq-card vq-card--pad" role="status">
                    <VqText variant="title">{i18n.chain.vq.shell.gameOver} · {i18n.chain.vq.shell.winner}{i18n.chain.vq.punct.colon}P{Number(ctx.gameover.winner) + 1} {powerName((ctx.gameover.power ?? powerAt(String(ctx.gameover.winner))) as Power, vqLocale)}</VqText>
                    <VqText variant="caption" block>{i18n.chain.vq.shell.reason}: {gameOverReasonText(ctx.gameover.reason, vqLocale, G)}</VqText>
                    {tieBreakSummary !== undefined && <VqText variant="caption" block>{tieBreakSummary}</VqText>}
                    {ctx.gameover.reason === "catholicReligious" && <VqText variant="caption" block>
                        {i18n.chain.vq.shell.catholicReligiousRule}
                    </VqText>}
                    <VictoryReport G={G} locale={vqLocale} reason={ctx.gameover.reason}
                        winner={(ctx.gameover.power ?? powerAt(String(ctx.gameover.winner))) as Power}/>
                    {matchID !== undefined && <ExportLogButton gameName="virginQueen" matchID={matchID} log={log}/>}
                </div> : actionPanel()}
            </section>
            <IntelPanel/>
            </aside>
            <section className="vq-panel vq-hand" {...panelProps("hand")}>
                <div className="vq-panel-heading"><h2>{i18n.chain.vq.shell.handTitle} <span style={{fontWeight: 400}}>· {hand.length} {i18n.chain.vq.cardTray.cards}</span></h2>
                    <VqStack direction="row" spacing="sm" wrap>
                        {ps?.treasures.map((treasure, index) => <VqButton key={index} small
                            disabled={!canAct || !ps.cardPlayed || ps.treasurePlayed} onClick={() => moves.playTreasure({index})}>{treasureName(treasure, vqLocale)}</VqButton>)}
                        {isDesktop && <VqButton small aria-expanded={handExpanded} aria-controls={`${panelID}-cards`}
                            onClick={() => setHandExpanded(!handExpanded)}>{handExpanded ? i18n.chain.vq.cardTray.collapse : i18n.chain.vq.cardTray.expand}</VqButton>}
                    </VqStack>
                </div>
                <div id={`${panelID}-cards`} hidden={isDesktop && !handExpanded}>
                    {hand.length === 0 && <VqText variant="caption" block>{me ? i18n.chain.vq.cardTray.noCards : i18n.chain.vq.cardTray.spectator}</VqText>}
                    <div className="vq-card-tray">{hand.map((id) => {
                        const card = cardById(id);
                        return <button key={id} className="vq-card" aria-label={`${i18n.chain.vq.cardTray.viewCard} ${cardName(id, vqLocale)} · ${card.cp} CP`} onClick={() => openCard(id)}>
                            <CardArt def={card} className="vq-card-art" lazy/>
                            <span className="vq-card-id">
                                <strong>{cardName(id, vqLocale)}</strong>
                                <small>{cardKindLabel(card)}<span className="vq-card-cp">{card.cp} CP</span></small>
                            </span>
                        </button>;
                    })}</div>
                </div>
            </section>
        </div>
        <nav className="vq-mobile-tabs" role="tablist" aria-label={i18n.chain.vq.shellUi.panelsAria}>
            {tabs.map(([value, label]) => <button key={value} role="tab" type="button"
                id={`${panelID}-tab-${value}`} aria-controls={`${panelID}-${value}`}
                aria-selected={mobileView === value} className="vq-tab"
                onClick={() => setMobileView(value)}>{label}</button>)}
        </nav>
        <VqDrawer open={selectedCard !== undefined && hand.includes(selectedCard ?? "")}
            onClose={() => setSelectedCard(undefined)}
            title={i18n.chain.vq.shell.cardDetail}
            label={selectedCard !== undefined ? `${i18n.chain.vq.shell.cardDetail} ${cardName(selectedCard, vqLocale)}` : i18n.chain.vq.shell.cardDetail}
            bodyClassName="vq-card-detail">
            {selectedCard !== undefined && hand.includes(selectedCard) && <CardDetail id={selectedCard}/>}
        </VqDrawer>
        <DiceToast rolls={ctx.gameover === undefined ? G.lastRolls : undefined}/>
        <VqToast open={actionNotice !== undefined} tone="error" onClose={() => setActionNotice(undefined)}>
            {actionNotice}
        </VqToast>
        {!isDesktop && <VqSheet open={formationSheetOpen && from !== null} onClose={() => setFormationSheetOpen(false)}
            title={`${i18n.chain.vq.step.chooseUnit}${from !== null ? ` · ${placeLabel(from)}` : ""}`}
            label={i18n.chain.vq.step.chooseUnit}>
            {from !== null && <VqStack spacing="sm">
                {stackPicker(mode === "spring")}
                <VqButton variant="primary" block onClick={() => setFormationSheetOpen(false)}>
                    {i18n.chain.vq.step.chooseTarget}
                </VqButton>
            </VqStack>}
        </VqSheet>}
        <ConfirmDialog
            open={confirmAction !== null}
            title={confirmAction === "endImpulse" ? i18n.chain.vq.turn.confirmEnd : i18n.chain.vq.turn.confirmPass}
            confirmLabel={confirmAction === "endImpulse" ? i18n.chain.vq.turn.endImpulse : i18n.chain.vq.turn.pass}
            cancelLabel={i18n.chain.vq.step.cancel}
            onCancel={() => setConfirmAction(null)}
            onConfirm={() => {
                const action = confirmAction;
                setConfirmAction(null);
                if (action === "pass") moves.pass();
                if (action === "endImpulse") moves.endImpulse();
            }}/>
    </div></VQSurface></VQBoardContext.Provider>;
};
