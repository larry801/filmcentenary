/**
 * Presentation-only board layout: markup, CSS classes and test ids only, so the
 * rules/state logic is testable without a renderer. Each region takes one
 * `boardSlices.ts` slice as plain props — never React context, which four suites
 * stub out: core (shell), interaction (map selection/targeting), orders, hand,
 * war, reference. Every tab's node is computed once, so switching tabs never
 * unmounts a panel the bots' effects depend on.
 */
import React from "react";
import {Icon} from "./Icon";
import {ImperialElegyState, Power, POWERS, SpaceId} from "../types";
import {SPACES} from "../constant/spaces";
import {IEBadge, IESurface} from "./theme";
import {bi} from "./boardHelpers";
import {LogList} from "./LogList";
import {PhaseActions, type PhaseAction} from "./PhaseActions";
import {WarStageBanner} from "./WarStageBanner";
import type {CardFaceMode} from "./preferences";
import {MapPanel} from "./MapPanel";
import {SpaceActionPopover} from "./SpaceActionPopover";
import {SpaceActionsPanel, SpaceDetailPanel, SpaceUnitPicker} from "./SpacePanel";
import {useSpaceActions} from "./spaceActionModel";
import {OrdersPanel, ordersLabels} from "./OrdersPanel";
import {DesktopNav} from "./DesktopNav";
import {DiplomacyPanel} from "./DiplomacyPanel";
import {PendingPanel} from "./PendingPanel";
import {HandChoices} from "./HandChoices";
import {HandTray} from "./HandTray";
import {TrackStrip} from "./TrackStrip";
import {TurnPanel} from "./TurnPanel";
import {PlayerMat} from "./PlayerMat";
import {ReferenceDrawer} from "./ReferenceDrawer";
import {CHARTS, ChartLightbox, type ChartEntry} from "./ChartLightbox";
import {
  PlayerPanel, PlayerPanelBody, PlayerPanelTabStrip, playerPanelChart, playerPanelTabs, resolvePlayerPanelTab, type PlayerPanelTabId,
} from "./PlayerPanel";
import {NationalActionsPanel} from "./NationalActionsPanel";
import {AmphibiousPanel, NavalTransportPanel, NavalInterceptPanel} from "./NavalPanel";
import {WarPanel} from "./WarPanel";
import {WarDeclarationPanel} from "./WarDeclarationPanel";
import {MoveConsole} from "./MoveConsole";
import {GreatWarPanel} from "./GreatWarPanel";
import {Modal, STAY_IN_ARCHIVE} from "./Modal";
import {SeatStrip, deriveSeatStatuses} from "./SeatStrip";
import {nextStep, type Destination, type NextStep} from "./nextStep";
import {decidingText} from "./i18n";
import {IntentChooser} from "./IntentChooser";
import {TrenchBoard} from "./TrenchBoard";
import {MpitPanel} from "./MpitPanel";
import {CardChoiceModal} from "./CardChoiceModal";
import {DecisionModal} from "./DecisionModal";
import {BattleResultModal} from "./BattleResultModal";
import {CityOfLightResultModal} from "./CityOfLightResultModal";
import {ItalyTableResultModal} from "./ItalyTableResultModal";
import {PacificationResultModal} from "./PacificationResultModal";
import {IndustrializationResultModal} from "./IndustrializationResultModal";
import {Toast} from "./Toast";
import {SettlementPanel} from "./SettlementPanel";
import {readShowUnavailable, writeShowUnavailable} from "./preferences";
import {MobileDock, type MobileDockTab} from "./MobileDock";
import {MapHud} from "./MapHud";
import type {MobileTab} from "./modelValues";
import {isReferenceShortcut} from "./referenceShortcut";
import {phaseAnchor} from "./phaseSteps";
import {useDocumentLocale} from "./useDocumentLocale";
import {botDifficultyLabel} from "./localSetup";
import {botDifficultyOf} from "../configuration";
import {UNDO_MOVE} from "../engine/undo";
import {auFormedForState, seatPowerName} from "./seatNames";
import i18n from "../../constant/i18n";
import type {BoardModel} from "./useBoardModel";
import type {CoreSlice, HandSlice, InteractionSlice, OrdersSlice, ReferenceSlice, WarSlice, T} from "./boardSlices";

export interface BoardLayoutProps {
  model: BoardModel;
}

export const BoardLayout = ({model}: BoardLayoutProps) => (
  <IESurface className="ie-board">
    <ShellRegion
      core={model.core}
      interaction={model.interaction}
      orders={model.orders}
      war={model.war}
      hand={model.hand}
      reference={model.reference}
    />
  </IESurface>
);

/**
 * Display preferences as sections of the track strip's ☰ menu — one popover, not
 * a nested `<details>` (one settings page, one focus stop). The switches live in
 * `localStorage` (`preferences.ts`); `confirmActions` is also a prop, because
 * storage alone only reaches a consumer on its next mount.
 */
const DisplayMenu = ({mode, setMode, confirmActions, setConfirmActions, showUnavailable, setShowUnavailable, locale}: {
  mode: "svg" | "print";
  setMode: (mode: "svg" | "print") => void;
  confirmActions: boolean;
  setConfirmActions: (enabled: boolean) => void;
  showUnavailable: boolean;
  setShowUnavailable: (open: boolean) => void;
  locale: "en" | "zh_CN";
}) => (
  <div className="ie-map-menu-section" data-testid="ie-display-menu">
    <span className="ie-map-menu-title">{bi(locale, "Card face", "卡面")}</span>
    <div className="ie-map-menu-row" role="group" aria-label={bi(locale, "Card face", "卡面")}>
      <button
        type="button"
        className={`ie-view-chip${mode === "svg" ? " selected" : ""}`}
        aria-pressed={mode === "svg"}
        data-testid="ie-card-face-svg"
        onClick={() => setMode("svg")}
      >
        {bi(locale, "SVG (fast)", "SVG（快速）")}
      </button>
      <button
        type="button"
        className={`ie-view-chip${mode === "print" ? " selected" : ""}`}
        aria-pressed={mode === "print"}
        data-testid="ie-card-face-print"
        onClick={() => setMode("print")}
      >
        {bi(locale, "Printed scans", "印刷卡图")}
      </button>
    </div>
    <div className="ie-display-note">
      {bi(locale, "Printed scans load the 14 MB card image set.", "印刷卡图会加载约 14 MB 的卡图资源。")}
    </div>

    {/* The map's presentation and material live in the map's own 视图 menu:
        one setting, one switch, and the map owns the framing question. */}

    <span className="ie-map-menu-title">{bi(locale, "Confirmation", "确认")}</span>
    <label className="ie-display-toggle">
      <input
        type="checkbox"
        data-testid="ie-confirm-actions"
        checked={confirmActions}
        onChange={(event) => setConfirmActions(event.target.checked)}
      />
      <span>{bi(locale, "Ask before irreversible actions", "不可撤销的操作需要二次确认")}</span>
    </label>
    <div className="ie-display-note">
      {bi(locale,
        "Play for CP, events, pass, ending a phase and destructive decisions arm first when this is on.",
        "开启时，作 CP 打出、事件、停牌、结束阶段与破坏性决策都需先点击蓄势、再点击确认。")}
    </div>

    <span className="ie-map-menu-title">{bi(locale, "Orders panel", "指令面板")}</span>
    <label className="ie-display-toggle">
      <input
        type="checkbox"
        data-testid="ie-show-unavailable"
        checked={showUnavailable}
        onChange={(event) => setShowUnavailable(event.target.checked)}
      />
      <span>{bi(locale, "Show unavailable actions", "显示不可用行动")}</span>
    </label>
    <div className="ie-display-note">
      {bi(locale,
        "The Actions page prints the legal rows first and folds the refused ones, with their printed reasons, into one section. This switch opens that section, and the fold remembers your choice.",
        "行动页先列出可用行动，再把不可用行动连同其规则原因折叠成一节。此开关控制该节是否展开，并会记住你的选择。")}
    </div>
  </div>
);

const RulesReference = ({locale}: {locale: "en" | "zh_CN"}) => (
  <div className="ie-rules-reference">
    <p>{locale === "zh_CN" ? "本实现覆盖 1850–1920 六年玩家战役：准备、外交、行动、结束阶段，有限战争（战争目标、联盟、先手、机动、胜利、复员），大战（爆发、计划、机动、冬季、消灭与胜利），以及卡牌事件、响应窗口、国家特性、外交与联盟、征募、工业、殖民、移动、补给、陆战/海战、条约、危机、国家目标与全部战役胜利条件。" : "This implementation covers the 1850–1920 six-player campaign: Prep, Diplomacy, Action and End phases; limited wars (war aims, alliance, initiative, maneuver, victory, demobilization); the Great War (outbreak, planning, maneuver, winter, elimination and victory); card events, response windows, national characteristics, diplomacy and alliances, recruitment, industry, colonial actions, movement, supply, land/naval combat, treaties, crises, national goals and every campaign victory condition."}</p>
    <p>{locale === "zh_CN" ? "资产来自 VASSAL 模块 1.1.0-beta.4；卡牌文字以卡面为准，OCR 仅作辅助。#21、威廉二世 #82 与法国目标 #22 使用补充原始扫描牌面，详见 docs/imperial-elegy/CORRECTIONS.md。" : "Assets come from VASSAL module 1.1.0-beta.4; card text follows the printed faces and OCR was advisory only. #21, Wilhelm II #82 and French goal #22 use supplemental original scans; see docs/imperial-elegy/CORRECTIONS.md."}</p>
  </div>
);

// Turn panel tabs

/**
 * The Orders page: five pages (actions, detail,
 * MPIT, deals, naval), kept mounted so an armed confirmation, a half-filled naval
 * form and the bots' effects survive a switch; `hidden` is all that changes.
 */
export const OrdersRegion = (props: OrdersSlice & {
  externalNav?: boolean;
  /** The action list is parked under a report; an inactive page stays readable. */
  parked?: boolean;
  /** The optional-card-choice line (or a required choice while a decision owns the body). */
  actionsTopSlot?: React.ReactNode;
  /** The `ie_show_unavailable` preference, live from the Display menu / the fold itself. */
  showUnavailable?: boolean;
  setShowUnavailable?: (open: boolean) => void;
}) => {
  const {
    G, viewer, me, locale, t, phase, eliminated, canAct, canSpend, cpBudget, canActionCard, pending, canDecide, war,
    gwJointNavalAllies, gwJointNavalUnitIds,
    polishReserve, setPolishReserve, deployLimit, deployFree, canDeployHere, canGwDraft, canGwDeployHere,
    polishArmyDecision, polishReserveDecision, myOnMapArmies, myForts, myMinorAllies, ownLandInSelected,
    ownNavalInSelected, potentialLandTargets, potentialNavalTargets, doAction, confirmActions, moves,
    selected, selectedUnit, setSelectedUnit, selectedUnitIds, toggleUnitSelection, selectUnitGroup,
    startMoveTargeting, battleFrom, setBattleFrom, navalFrom, setNavalFrom,
    ordersTab, setOrdersTab, navalVisible, influenceVisible, deals, dealsVisible, pendingDeals, myDealOffers,
    homeChoice,
    dealTarget, setDealTarget, dealGive, setDealGive, dealTake, setDealTake, dealPromises, setDealPromises,
    handCounts,
    showNationalActions, zouaveInPlay, zouaveReason, auReformValue, setAuReformTarget, auReformDecision,
    auReformReason, auCitizenValue, setAuCitizenTarget, auCitizenDecision, auCitizenRoll, auCitizenReason, auSacrifice,
    setAuSacrifice, auIncorporateCandidates, auIncorporateValue, setAuIncorporateTarget, auIncorporate,
    auIncorporateReason, tsrrArmies, tsrrUnitValue, setTsrrUnitId, tsrrDestinations, tsrrToValue,
    setTsrrTo, tsrrDecision, tsrrReason, easternAmbitionsPhase, easternAmbitionsTargets,
    easternAmbitionsValue, setEasternAmbitionsTargetId, easternAmbitionsDecision, easternAmbitionsReason,
    amphibiousVisible, amphibiousOrigins, amphibiousFromValue,
    setAmphibiousFrom, amphibiousTargets, amphibiousToValue, setAmphibiousTo, amphibiousArmies,
    amphibiousArmyValue, toggleAmphibiousArmy, amphibiousCanGo, amphibiousReason, amphibiousCheck,
    transportVisible, transportOrigins, transportFromValue, setTransportFrom, transportLands,
    transportLandValue, setTransportLand, transportTargets, transportToValue, setTransportTo,
    transportFleet, transportCanGo, transportReason, interceptVisible, lastNavalBox, lastNavalMover,
    interceptPorts, interceptPortValue, setInterceptPort, interceptCheck, interceptReason,
    beginAmphibiousTargeting, beginNavalTransportTargeting, beginNavalInterceptTargeting,
    selectedUnitDef, onOpenReference, commandedOwner: _commandedOwner, commandsSelected: _commandsSelected,
    actionsTopSlot, showUnavailable, setShowUnavailable, externalNav, parked = false,
  } = props;

  // The space's rows, computed once for the two pages that read them.
  const rows = useSpaceActions({
    G, viewer, phase, selected, selectedUnit, selectedUnitIds,
    cp: cpBudget(), canAct, canActionCard, war, me, moves, doAction,
    myOnMapArmies, myForts, myMinorAllies, ownLandInSelected, ownNavalInSelected,
    potentialLandTargets, potentialNavalTargets, deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserveDecision, polishReserve,
    gwJointNavalAllies, gwJointNavalUnitIds, startMoveTargeting,
    startBattle: () => battleFrom !== selected && setBattleFrom.current(selected),
    startNavalBattle: () => navalFrom !== selected && setNavalFrom.current(selected),
    locale, battleFrom, navalFrom,
  });

  const amphibiousNode = viewer !== null ? (
    <AmphibiousPanel show G={G} viewer={viewer} locale={locale} t={t}
      amphibiousOrigins={amphibiousOrigins} amphibiousFromValue={amphibiousFromValue} setAmphibiousFrom={setAmphibiousFrom}
      amphibiousTargets={amphibiousTargets} amphibiousToValue={amphibiousToValue} setAmphibiousTo={setAmphibiousTo}
      amphibiousArmies={amphibiousArmies} amphibiousArmyValue={amphibiousArmyValue} toggleAmphibiousArmy={toggleAmphibiousArmy}
      amphibiousCanGo={amphibiousCanGo} amphibiousReason={amphibiousReason} amphibiousCheck={amphibiousCheck as never}
      onPickMap={beginAmphibiousTargeting} doAction={doAction} moves={moves}/>
  ) : null;
  const transportNode = viewer !== null ? (
    <NavalTransportPanel show G={G} viewer={viewer} locale={locale} t={t}
      transportOrigins={transportOrigins} transportFromValue={transportFromValue} setTransportFrom={setTransportFrom}
      transportLands={transportLands} transportLandValue={transportLandValue} setTransportLand={setTransportLand}
      transportTargets={transportTargets} transportToValue={transportToValue} setTransportTo={setTransportTo}
      transportFleet={transportFleet} transportCanGo={transportCanGo} transportReason={transportReason}
      onPickMap={beginNavalTransportTargeting} doAction={doAction} moves={moves}/>
  ) : null;
  const interceptNode = (
    <NavalInterceptPanel show lastNavalBox={lastNavalBox as SpaceId} lastNavalMover={lastNavalMover}
      viewer={viewer} locale={locale} t={t}
      interceptPorts={interceptPorts} interceptPortValue={interceptPortValue} setInterceptPort={setInterceptPort}
      interceptCheck={interceptCheck as never} interceptReason={interceptReason}
      onPickMap={beginNavalInterceptTargeting} doAction={doAction} moves={moves}/>
  );

  const spaceName = selected !== null && SPACES[selected] !== undefined
    ? (locale === "zh_CN" ? SPACES[selected].nameZh : SPACES[selected].name)
    : null;
  const legalCount = rows.filter((row) => row.enabled).length;
  const heading = spaceName === null ? undefined : (
    <>
      <b>{spaceName}</b>
      <span className="ie-orders-heading-count">
        {canAct
          ? bi(locale, `${legalCount} available`, `${legalCount} 项可用`)
          : bi(locale, "read-only", "只读")}
      </span>
    </>
  );

  return (
    <OrdersPanel
      locale={locale}
      labels={ordersLabels(t)}
      externalNav={props.externalNav}
      active={ordersTab}
      onTab={setOrdersTab}
      navalVisible={navalVisible}
      navalUrgent={interceptVisible}
      dealsVisible={dealsVisible}
      influenceVisible={influenceVisible}
      dealUrgent={pendingDeals.length > 0}
      heading={!props.externalNav || ordersTab === "actions" || ordersTab === "space" ? heading : undefined}
      parked={parked}
      tabs={{
        actions: (
          <>
            {actionsTopSlot}
            {/* The unit chips come first: choosing a unit is the first click of
                most actions and arms the map's rings, so it must not cost a page
                switch. */}
            <SpaceUnitPicker
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              selectedUnit={selectedUnit} setSelectedUnit={setSelectedUnit}
              selectedUnitIds={selectedUnitIds}
              toggleUnitSelection={toggleUnitSelection}
              selectUnitGroup={selectUnitGroup}
              pending={pending} canDecide={canDecide}
              doAction={doAction} moves={moves}
            />
            <SpaceActionsPanel
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              onOpenReference={onOpenReference}
              rows={rows}
              cpRemaining={cpBudget()}
              polishReserve={polishReserve} setPolishReserve={setPolishReserve}
              selectedUnitDef={selectedUnitDef} setSelectedUnit={setSelectedUnit}
              battleFrom={battleFrom} setBattleFrom={(id) => setBattleFrom.current(id)}
              navalFrom={navalFrom} setNavalFrom={(id) => setNavalFrom.current(id)}
              showUnavailable={showUnavailable} setShowUnavailable={setShowUnavailable}
            />
          </>
        ),
        space: (
          <SpaceDetailPanel
            G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
            selectedUnitIds={selectedUnitIds}
            pending={pending} canDecide={canDecide}
            doAction={doAction} moves={moves}
            onOpenReference={onOpenReference}
          />
        ),
        influence: (
          <>
            <MpitPanel
              // 8.0's marker is a 12.1 peacetime action: the engine refuses it in a war
              // or Great War phase (15.2 / 27.5), so the matrix must not log it.
              G={G} canAct={canAct && phase === "action"} viewer={viewer} me={me} cpBudget={cpBudget} canSpend={canSpend}
              locale={locale} t={t} doAction={doAction} moves={moves} confirmActions={confirmActions}
              lockedReason={canAct && phase !== "action"
                ? bi(locale,
                  "Influence markers are placed in the action phase only (8.0); wartime and Great War impulses use their own action lists.",
                  "影响力标记只能在行动阶段放置（8.0）；战时与大战行动轮使用各自的行动列表。")
                : undefined}
            />
            <NationalActionsPanel
              show={showNationalActions && viewer !== null}
              viewer={viewer as Power}
              locale={locale}
              t={t}
              cpBudget={cpBudget}
              zouaveInPlay={zouaveInPlay}
              zouaveReason={zouaveReason}
              auReformValue={auReformValue}
              setAuReformTarget={setAuReformTarget}
              auReformDecision={auReformDecision as never}
              auReformReason={auReformReason}
              auCitizenValue={auCitizenValue}
              setAuCitizenTarget={setAuCitizenTarget}
              auCitizenDecision={auCitizenDecision as never}
              auCitizenRoll={auCitizenRoll}
              auCitizenReason={auCitizenReason}
              auSacrifice={auSacrifice}
              setAuSacrifice={setAuSacrifice}
              auIncorporateCandidates={auIncorporateCandidates}
              auIncorporateValue={auIncorporateValue}
              setAuIncorporateTarget={setAuIncorporateTarget}
              auIncorporate={auIncorporate as never}
              auIncorporateReason={auIncorporateReason}
              tsrrArmies={tsrrArmies}
              tsrrUnitValue={tsrrUnitValue}
              setTsrrUnitId={setTsrrUnitId}
              tsrrDestinations={tsrrDestinations}
              tsrrToValue={tsrrToValue}
              setTsrrTo={setTsrrTo}
              tsrrDecision={tsrrDecision as never}
              tsrrReason={tsrrReason}
              easternAmbitionsPhase={easternAmbitionsPhase}
              easternAmbitionsTargets={easternAmbitionsTargets}
              easternAmbitionsValue={easternAmbitionsValue}
              setEasternAmbitionsTargetId={setEasternAmbitionsTargetId}
              easternAmbitionsDecision={easternAmbitionsDecision}
              easternAmbitionsReason={easternAmbitionsReason}
              doAction={doAction}
              moves={moves}
            />
          </>
        ),
        deals: (
          <DiplomacyPanel
            G={G} locale={locale} viewer={viewer} me={me} phase={phase} eliminated={eliminated}
            doAction={doAction} moves={moves}
            deals={deals} pendingDeals={pendingDeals} myDealOffers={myDealOffers}
            dealTarget={dealTarget} setDealTarget={setDealTarget}
            dealGive={dealGive} setDealGive={setDealGive}
            dealTake={dealTake} setDealTake={setDealTake}
            dealPromises={dealPromises} setDealPromises={setDealPromises}
            handCounts={handCounts}
            homeChoice={homeChoice}
          />
        ),
        naval: (
          <>
            {amphibiousVisible && viewer !== null && amphibiousNode}
            {transportVisible && viewer !== null && transportNode}
            {interceptVisible && interceptNode}
            {!amphibiousVisible && !transportVisible && !interceptVisible && (
              <div className="ie-muted">{t.noSpace}</div>
            )}
          </>
        ),
      }}
    />
  );
};

/**
 * War tab: the limited war (when there is one) and the Great War (when there is).
 *
 * The page is ordered by stage (23.0): the stage header leads, then the stage's own
 * operations (the maneuver's move console, the declaration form, the Great War
 * planning rows), then — after preparation no longer needs them — the two sides'
 * status, budgets, impulse order and war details the WarPanel/GreatWarPanel print.
 */
export const WarRegion = (props: WarSlice & {
  /**
   * The War tab's own move console, built from the Orders slice (movers, selection
   * and CP budget live there) so a wartime player need not switch to Orders.
   */
  moveConsole?: React.ReactNode;
  /**
   * The War tab's own phase advance, cut from the same `phaseActions` the fixed
   * guide renders: a war page that names the next operation must offer it, not only
   * point at the guide. Keys already on the guide are deduplicated by the caller.
   */
  warActions?: PhaseAction[];
  /** A bot seat, spectator or inactive hotseat seat sees the war report only. */
  readOnly?: boolean;
}) => {
  const {
    war, warOperation, G, viewer, me, active, phase, locale, t, warStatusLabel, warAimLabel, warBelligerents,
    isPrincipal, isBelligerent, eliminated, pending, isActive, warBudgetRows, warDefenderMinors,
    callableAllies, warAllyValue, setWarAlly, callableMinors, warMinorValue, setWarMinor,
    confirmSurrender, setConfirmSurrender, doAction, moves, gw, gwBudgetOrder, gwSlotLabel,
    italyShowing, italyBox, italyBoxLabel, italyHow, gwTransferToValue, setGwTransferTo,
    gwTransferAmountValue, setGwTransferAmount, canGwTransfer, gwSideAllies, canGwReveal,
    gwOrderSide, gwOrderDraftValue, setGwOrderDraft, canGwOrder,
    gwUsTransferTargets, gwUsTransferToValue, setGwUsTransferTo, canGwUsTransfer,
    canGwDraft, canGwDeployHere, forcedGwCard, selected, trenchRows, onSelect, onOpenReference,
    canActionCard, cpBudget, confirmActions, homeCardTitle, moveConsole, warActions = [], readOnly = false,
  } = props;
  const viewerCanSeeTrenches = gw !== null && gw !== undefined && gw.active;
  // Preparation hides the movement console (nothing there can move yet); the
  // maneuver step leads with it so the map's legal actions are the first thing
  // the War page shows.
  const maneuvering = (war !== null && war.status === "maneuver") ||
    (gw !== null && gw !== undefined && gw.active && phase === "gwManeuver");
  // Before a war exists the War body is where a declaration is made (defender,
  // aim, objective, the 14.1 clauses); during the Great War there is none.
  const declaration = !war && !gw && viewer !== null
    ? (
      <WarDeclarationPanel
        G={G} viewer={viewer} locale={locale} t={t} homeCardTitle={homeCardTitle}
        canActionCard={canActionCard} cpRemaining={cpBudget()} confirmActions={confirmActions}
        doAction={doAction} moves={moves}
      />
    )
    : null;
  return (
    <>
      {warOperation !== undefined && warOperation.kind !== "none" && (
        <WarStageBanner G={G} warOperation={warOperation} locale={locale} t={t} warStatusLabel={warStatusLabel}/>
      )}
      {/* The stage's advance buttons for this reader (owner only; a spectator/bot/
          inactive hotseat seat receives none from the model). */}
      {warActions.length > 0 && (
        <div className="ie-war-advance" data-testid="ie-war-advance">
          <PhaseActions title={t.yourTurnActions} locale={locale} actions={warActions}
            primaryKey={warOperation?.primary ?? null} confirmActions={confirmActions}/>
        </div>
      )}
      {/* Preparation hides the movement console (nothing there can move yet); the
          maneuver step leads with it so the map's legal actions are the first thing
          the War page shows. */}
      {viewer !== null && !eliminated && maneuvering && moveConsole}
      {viewerCanSeeTrenches && (
        <TrenchBoard rows={trenchRows} locale={locale} selected={selected} onSelect={onSelect}/>
      )}
      {declaration}
      {war && (
        <WarPanel
          war={war} G={G} viewer={viewer} active={active} phase={phase} locale={locale} t={t}
          warStatusLabel={warStatusLabel} warAimLabel={warAimLabel} warBelligerents={warBelligerents}
          isPrincipal={isPrincipal} isBelligerent={isBelligerent} eliminated={eliminated} pending={pending}
          warBudgetRows={warBudgetRows} warDefenderMinors={warDefenderMinors}
          callableAllies={callableAllies} warAllyValue={warAllyValue} setWarAlly={setWarAlly}
          callableMinors={callableMinors} warMinorValue={warMinorValue} setWarMinor={setWarMinor}
          confirmSurrender={confirmSurrender} setConfirmSurrender={setConfirmSurrender}
          doAction={doAction} moves={moves} onOpenReference={onOpenReference} readOnly={readOnly}
        />
      )}
      {gw && (
        <GreatWarPanel
          gw={gw} G={G} viewer={viewer} me={me} active={active} phase={phase} locale={locale} t={t}
          eliminated={eliminated} pending={pending} isActive={isActive} selected={selected}
          gwBudgetOrder={gwBudgetOrder} gwSlotLabel={gwSlotLabel} italyShowing={italyShowing}
          italyBox={italyBox as never} italyBoxLabel={italyBoxLabel} italyHow={italyHow}
          gwTransferToValue={gwTransferToValue} setGwTransferTo={setGwTransferTo}
          gwTransferAmountValue={gwTransferAmountValue} setGwTransferAmount={setGwTransferAmount}
          canGwTransfer={canGwTransfer} gwSideAllies={gwSideAllies} canGwReveal={canGwReveal}
          gwOrderSide={gwOrderSide} gwOrderDraftValue={gwOrderDraftValue} setGwOrderDraft={setGwOrderDraft}
          canGwOrder={canGwOrder}
          gwUsTransferTargets={gwUsTransferTargets} gwUsTransferToValue={gwUsTransferToValue}
          setGwUsTransferTo={setGwUsTransferTo} canGwUsTransfer={canGwUsTransfer}
          canGwDraft={canGwDraft} canGwDeployHere={canGwDeployHere} forcedGwCard={forcedGwCard}
          confirmActions={confirmActions}
          doAction={doAction} moves={moves} onOpenReference={onOpenReference} readOnly={readOnly}
        />
      )}
      {!war && !gw && declaration === null && (
        <div className="ie-muted">{bi(locale, "No war is in progress.", "当前没有进行中的战争。")}</div>
      )}
    </>
  );
};

/** Reference drawer: the printed charts, the other powers and the log. */
export const ReferenceRegion = (props: ReferenceSlice) => {
  const {
    G, viewer, active, locale, t, me, cpBudget, canAct, canSpend, doAction, moves, handCounts,
    goalCounts, homeCardTitle, minorMarkerRows,
  } = props;
  return (
    <>
      <details className="ie-reference" open>
        <summary>{t.charts}</summary>
        <div className="ie-chart-grid">
          {CHARTS.map((chart) => {
            const caption = locale === "zh_CN" ? chart.titleZh : chart.title;
            return (
              <figure key={chart.id}>
                <img src={`/imperial-elegy/charts/${chart.file}.png`} alt={caption}/>
                <figcaption>{caption}</figcaption>
              </figure>
            );
          })}
        </div>
      </details>
      <details className="ie-reference">
        <summary>{t.rulesCoverage}</summary>
        <RulesReference locale={locale}/>
      </details>
    </>
  );
};

/**
 * Hand region: the left hand drawer (the phone's dock body). The slice lacks the
 * language, so the board passes its own `locale`/`t` or every bilingual string
 * falls back to English.
 */
export const HandRegion = (props: HandSlice & {locale: "en" | "zh_CN"; t: T; decisionPeek?: boolean; decisionPeekLabel?: string; inert?: boolean}) => <HandTray {...props} compact/>;

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

interface ShellProps {
  core: CoreSlice;
  interaction: InteractionSlice;
  orders: OrdersSlice;
  war: WarSlice;
  hand: HandSlice;
  reference: ReferenceSlice;
}

const TurnGuide = ({core, step, targetOpen, navigate}: {
  core: CoreSlice;
  step: NextStep;
  targetOpen: boolean;
  navigate: (to: Destination) => void;
}) => {
  const {G, t, locale, phaseActions, isPhone, confirmActions} = core;
  const [expanded, setExpanded] = React.useState(false);
  const close = React.useCallback(() => setExpanded(false), []);
  const detailsId = `ie-next-details-${core.viewer ?? "observer"}`;
  const say = (en: string, zh: string) => bi(locale, en, zh);
  const {actor, status, text} = step;
  const [icon, label] = ({
    acting: ["arrow-right", say("Your turn", "轮到你了")],
    waiting: ["lock", say("Waiting", "等待中")],
    decision: ["seal-decision", say("Decision", "强制决策")],
    automatic: ["chart", say("Resolving", "自动结算")],
    finished: ["check", say("Complete", "已结束")],
  } as const)[status];
  const shortcut = targetOpen ? undefined : step.shortcut;
  const actions = phaseActions.filter(action => !(targetOpen && action.key === "chooseHomeCard"));
  const primary = step.primary ?? (targetOpen ? actions.find(action =>
    action.key === "finishNegotiation" || action.key === "endGwPlanning") : undefined);
  const blocked = actions.find(action => action.disabled && action.title);
  const details = (
    <div className="ie-next-details" id={detailsId} data-testid="ie-next-details">
      {blocked && <p className="ie-next-reason">{blocked.title}</p>}
      {step.details.map(line => <p key={line}>{line}</p>)}
    </div>
  );
  const more = blocked ? say(`Why is “${blocked.label}” unavailable?`, `为何不能${blocked.label}？`) : say("View details", "查看说明");
  const link = shortcut && (
    <button type="button" className={primary ? "ie-btn secondary" : "ie-btn"} data-testid="ie-next-shortcut"
      onClick={() => navigate(shortcut.to)}>{shortcut.label}</button>
  );
  return (
    <section className="ie-next-bar" data-testid="ie-next-bar" data-status={status} data-actor={actor ?? undefined}
      aria-label={say("Next step", "下一步")}>
      <div className="ie-next-copy">
        <div role="status" aria-live="polite" aria-atomic="true">
          <strong><Icon name={icon} size={16}/>{actor && status !== "waiting" &&
            <span className="ie-next-actor">{`${seatPowerName(t, actor, locale, auFormedForState(G))} · `}</span>}{label}</strong>{" "}
          <span data-testid="ie-dock-summary">{text}</span>
        </div>
        {(blocked || step.details.length > 0) && (
          <button className="ie-next-more" type="button" data-testid="ie-next-more" aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined} aria-haspopup={isPhone ? "dialog" : undefined}
            aria-label={expanded ? say("Hide details", "收起说明") : more}
            title={expanded ? say("Hide details", "收起说明") : more}
            onClick={() => setExpanded(!expanded)}>
            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14}/>
            <span className="ie-next-more-label">{expanded ? say("Hide details", "收起说明") : more}</span>
          </button>
        )}
      </div>
      {(shortcut || actions.length > 0) && (
        <div className="ie-next-controls">
          {!primary && link}
          <PhaseActions title={t.yourTurnActions} locale={locale} actions={actions} primaryKey={primary?.key ?? null}
            confirmActions={confirmActions}/>
          {primary && link}
        </div>
      )}
      {isPhone ? (
        <Modal open={expanded} dismissible locale={locale} title={more} onClose={close}
          testId="ie-next-dialog" closeTestId="ie-next-close">{details}</Modal>
      ) : expanded && details}
    </section>
  );
};

const ShellRegion = ({core, interaction, orders, war, hand, reference}: ShellProps) => {
  const {
    G, t, locale, viewer, phase, active, botSeats, pending, battle, canUndo,
    canHandOverSeat, setSeatBot,
    seatUi, pendingPrompt, pendingKind, responseWindow, cardFaceMode,
    setCardFaceMode, confirmActions, setConfirmActions, mapView, setMapView, tableArt, setTableArt,
    tableCounters, setTableCounters,
    directMove, setDirectMove, directMoveControl,
    mapFullscreen, setMapFullscreen,
    board, setBoard, choiceKinds, choicesProps, pendingSpaceTargets,
    homeChoice, goalChoice, homeCardDialogOpen, setHomeCardDialogOpen,
    optionLabel, optionFace, optionAction, canDecline, jihadDecision, jihadReason, doAction,
    moves, mapHint, cpBudget, canSpend, canDecide, refAnchor, setRefAnchor, toast, dismissToast, goalCounts,
    playerPanelOpen, setPlayerPanelOpen, reportDrawerOpen, setReportDrawerOpen, playerPanelTab, setPlayerPanelTab, handCounts, minorMarkerRows, homeCardTitle,
    isPhone, mobileTab, setMobileTab, trayOpen, setTrayOpen, trayExpanded, setTrayExpanded, isCurrentSeat,
    panelOpen, setPanelOpen, isBotViewer, canAct, matchID,
  } = core;
  const {spaceActionRowsFor} = orders;
  const {selected, onSelect, modePill, mapTargets, mapFocusedTarget, chooser, targeting} = interaction;
  const [archiveVisible, setArchiveVisible] = React.useState(panelOpen);
  const readerArchiveOpen = isPhone ? trayOpen : archiveVisible;
  const [selectedReport, setSelectedReport] = React.useState<string | null>(null);
  // Desktop uses the explicit archive drawer; mobile uses the bottom sheet.
  // In tests, setMobileTab is a spy and desktop tab state is visible: track it
  // without calling the state hook again, so the guide honors the same selection.
  // A click-selected space opens the archive the same way a rail page does;
  // on desktop the panel never folds the player's explicit archive view.
  const updateArchiveTab = React.useCallback((page: MobileTab) => {
    if (!isPhone || readerArchiveOpen) setOpenedDesktopTab(page);
    setMobileTab(page);
  }, [isPhone, readerArchiveOpen, setMobileTab]);
  /**
   * One header, not two. While a live board is mounted the site's app bar steps
   * aside and this status row owns the top of the page; the bar's navigation and
   * language controls live in the strip's ☰ menu (the site drawer listens for
   * `ie-open-site-drawer`). The class also hands the board the 48 px the bar
   * reserved; the cleanup puts the bar back when the board unmounts.
   */
  React.useEffect(() => {
    if (archiveVisible !== panelOpen) setArchiveVisible(panelOpen);
  }, [archiveVisible, panelOpen]);

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.add("ie-chrome-merged");
    return () => document.body.classList.remove("ie-chrome-merged");
  }, []);
  // The one definition of "a decision is owed and on screen": the panel's badges,
  // the phone body and the hand drawer's fold all read it.
  const review = G.settlementReviews?.[0];
  const decisionOwed = Boolean(review || pending || battle || G.result);
  const privateSeat = viewer !== null && !isBotViewer && isCurrentSeat;
  const [publicPower, setPublicPower] = React.useState<Power | null>(null);
  const [openedDesktopTab, setOpenedDesktopTab] = React.useState<MobileTab>(mobileTab);
  const visibleDesktopTab = !readerArchiveOpen && !isPhone ? (mobileTab === "hand" && !privateSeat ? "orders" : mobileTab) : openedDesktopTab;
  const activeMobileTab: MobileTab = mobileTab === "hand" && !privateSeat ? "orders" : mobileTab;
  const openPage = React.useCallback((page: MobileTab) => {
    if (!isPhone) {
      orders.setOrdersTab("actions");
      setArchiveVisible(true);
    }
    setOpenedDesktopTab(page);
    setMobileTab(page);
    if (isPhone) setTrayOpen(true);
    else {
      // Desktop navigation leaves the player panel open; the archive sits beside it.
      setPanelOpen(true);
    }
  }, [isPhone, orders.setOrdersTab, setTrayOpen, setOpenedDesktopTab, setMobileTab, setPanelOpen]);
  const tab = React.useCallback((page: MobileTab) => {
    if (!isPhone && readerArchiveOpen && (page === "hand" && !privateSeat || page === "panel")) {
      orders.setOrdersTab("actions");
      updateArchiveTab(page);
      return;
    }
    openPage(page);
  }, [isPhone, readerArchiveOpen, privateSeat, orders.setOrdersTab, updateArchiveTab, openPage]);
  const showReport = (next: string | null) => { setSelectedReport(next); if (next !== null) setArchiveVisible(true); };
  const openOrders = React.useCallback(() => {
    orders.setOrdersTab("actions");
    openPage("orders");
  }, [openPage, orders.setOrdersTab]);
  useDocumentLocale(locale, t.title);
  const chooseSummary = (key: string | null) => {
    setOpenedSummary(false);
    if (key !== null) showReport(key);
  };
  // Another seat's decision is read-only here and named rather than "waiting".
  /**
   * The required card choices are dialogs. The end-step Goal pick raises itself;
   * the home card is opened from `ie-open-home-card` because 9.1 puts negotiation
   * (11.0/11.1) first and raising it as diplomacy opened covered the table; it
   * closes unanswered via `ie-choice-close` / `ie-choice-continue`. Both are limited
   * to the visible seat: `useFocusTrap` focuses on mount, and a hidden seat must
   * never steal the keyboard.
   */
  const goalChoiceOpen = goalChoice;
  const choiceReachable = privateSeat && core.connected;
  // A closed Goal pick stays closed for that set of Goals; a new draw opens it.
  const [dismissedGoals, setDismissedGoals] = React.useState<string | null>(null);
  const goalSignature = choicesProps.ngChoices.join(",");
  const goalDismissed = dismissedGoals === goalSignature;
  // Over a decision, a battle or the result a raised Goal dialog would be a
  // second modal, so the choice falls back to the inline form on the Actions page.
  const goalModalOpen = choiceReachable && !decisionOwed && goalChoiceOpen && !goalDismissed;
  const homeModalOpen = choiceReachable && homeChoice && homeCardDialogOpen && !decisionOwed;
  const choiceModalOpen = goalModalOpen || homeModalOpen;
  const choiceModalTitle = goalModalOpen ? t.chooseGoalTitle : t.chooseHomeTitle;
  // The home card may be closed without answering (the choice stays owed); the Goal pick closes by keeping the first Goal.
  const closeChoice = (): void => {
    if (goalModalOpen) setDismissedGoals(goalSignature);
    else setHomeCardDialogOpen(false);
  };

  /**
   * A decision this seat owes is a dialog: it is a blocker, and inline it took the
   * Orders body hostage. The inline `PendingPanel` stays for other seats' decisions
   * and the battle/result reports. Only the visible seat raises it; 收起 folds it
   * per decision id (the engine still refuses every other move) and 展开 restores it.
   */
  const [collapsedDecisionId, setCollapsedDecisionId] = React.useState<string | null>(null);
  const decisionModalOpen = decisionOwed && canDecide && isCurrentSeat &&
    !(pending !== null && pending.id === collapsedDecisionId);
  // The inline panel is a report (another seat's decision, a battle, the final
  // score) whenever this seat is not being asked — or folded its own dialog away.
  // The phone keeps the report in its existing decision tab. Desktop puts
  // other seats' choices and reports in the separate archive result pane.
  const showInlineDecision = isPhone && !review && !battle && !G.result && pending !== null && !canDecide;
  const showLiveStatus = battle !== null && !review;
  const ownDecisionOpen = decisionModalOpen || (goalChoice && !goalDismissed) || homeChoice;
  const collapseDecision = pending !== null ? () => {
    setCollapsedDecisionId(pending.id);
    if (isPhone) {
      setMobileTab("orders");
      setTrayOpen(true);
      setTrayExpanded(false);
    } else openOrders();
  } : undefined;
  const expandDecision = pending !== null && pending.id === collapsedDecisionId
    ? () => setCollapsedDecisionId(null)
    : undefined;
  const selectArchiveTab = (tab: MobileTab) => {
    if (tab === "orders") {
      orders.setOrdersTab("actions");
      setSelectedReport(null);
    }
    updateArchiveTab(tab);
  };

  const step = nextStep(core, interaction, war);
  const navigate = (to: Destination) => {
    if (typeof to === "object" && "seat" in to) return seatUi.onSwitchSeat?.(to.seat);
    if (to === "decision") return decisionModalOpen ? collapseDecision?.() : expandDecision?.();
    if (to === "goal") return setDismissedGoals(null);
    const tab = to === "hand" ? "hand" : to === "war" ? "war" : "orders";
    if (to === "report") setSelectedReport(reportEntries.find(entry => !entry.owns)?.key ?? null);
    openPage(tab);
    if (isPhone) setTrayExpanded(false);
    if (to === "orders" || to === "deals") orders.setOrdersTab(to === "orders" ? "actions" : "deals");
    const selector = to === "hand" ? "#ie-hand-tray"
      : to === "deals" ? "#ie-orders-panel-deals"
      : to === "war" ? "#ie-turn-panel-war" : to === "report" ? "#ie-off-turn-report" : "#ie-turn-panel-action";
    if (typeof document !== "undefined") requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector);
      if (to === "report" && isPhone) target?.closest<HTMLElement>(".ie-choice-backdrop")?.scrollIntoView({block: "start"});
      target?.focus({preventScroll: true});
    });
  };

  /**
   * The battle report is public state: every client raises the same dialog and
   * remembers only the id it closed. It waits while this seat owes a decision or
   * card choice (two blockers would fight for the keyboard); a live battle hides it.
   */
  /** Public results and another seat's choice live in the side queue, never
   * over the archive. A seat's own blockers remain true dialogs. */
  type OffTurnReport =
    | {kind: "pending" | "review"; id: string}
    | {kind: "battle" | "city" | "italy" | "pacification"; id: string; actor: Power}
    | {kind: "industry"; id: string; turn: number; power: Power};
  const [dismissedReports, setDismissedReports] = React.useState<ReadonlySet<string>>(() => new Set());
  const openKey = `${matchID ?? (G.log[0]?.id !== undefined ? `${G.log[0].id}:${G.log.length}` : "local")}`;
  const reportKey = (kind: string, id: string): string => `${openKey}:${viewer}:${kind}:${id}`;
  const dismissReport = React.useCallback((key: string, kind: string): void => {
    if (selectedReport === key) setSelectedReport(null);
    setDismissedReports((keys) => {
      const next = new Set(keys);
      for (const entry of keys) if (entry.startsWith(`${openKey}:${viewer}:${kind}:`)) next.delete(entry);
      next.add(key);
      return next;
    });
  }, [openKey, viewer, selectedReport]);
  const reportsVisible = isCurrentSeat && core.connected;
  const reportAlreadyDismissed = (entry: {key: string; report: OffTurnReport}): boolean => dismissedReports.has(entry.key);
  const offTurnReports: OffTurnReport[] = [];
  if (reportsVisible && review) offTurnReports.push({kind: "review", id: review.id});
  if (reportsVisible && !battle && !G.result) {
    if (pending !== null && pending.power !== viewer) offTurnReports.push({kind: "pending", id: pending.id});
    if (G.battleReport && !G.battleReport.id.startsWith("battle-review-")) offTurnReports.push({kind: "battle", id: G.battleReport.id, actor: G.battleReport.attacker});
    if (G.cityOfLightReport && !G.cityOfLightReport.id.startsWith("review-")) offTurnReports.push({kind: "city", id: G.cityOfLightReport.id, actor: G.cityOfLightReport.power});
    if (G.italyTableReport && !G.italyTableReport.id.startsWith("review-")) offTurnReports.push({kind: "italy", id: G.italyTableReport.id, actor: G.italyTableReport.power});
    if (G.pacificationReport) offTurnReports.push({kind: "pacification", id: G.pacificationReport.id, actor: G.pacificationReport.power});
    const endingTurn = G.endPhase ? G.turn : Number(G.flags.turnEnded);
    if (G.phase === "end") for (const entry of G.log) {
      if (entry.turn === endingTurn && entry.key === "industrializationResolved" && entry.power) {
        offTurnReports.push({kind: "industry", id: String(entry.id), turn: endingTurn, power: entry.power});
      }
    }
  }
  const reportEntries: {key: string; report: OffTurnReport; owns: boolean; actor: Power | null; label: string}[] = offTurnReports.map(function buildReport(entry) {
    const key = reportKey(entry.kind, entry.id);
    if (entry.kind === "review") {
      const waiting = entry.id === review?.id ? review.required.filter(power => !review.confirmed.includes(power)) : [];
      return {
        key, report: entry, owns: waiting.includes(viewer as Power),
        actor: waiting.length === 1 ? waiting[0] : null,
        label: bi(locale, "Awaiting review", "等待核对结算结果"),
      };
    }
    if (entry.kind === "pending") {
      const owner = entry.id === pending?.id ? pending.power : null;
      return {
        key, report: entry, owns: false, actor: owner,
        label: owner ? decidingText(seatPowerName(t, owner, locale, auFormedForState(G)), locale) : t.pending,
      };
    }
    if (entry.kind === "industry") {
      return {key, report: entry, owns: false, actor: entry.power, label: bi(locale, "Industrialization", "工业化结算")};
    }
    const fallback = entry as Exclude<OffTurnReport, {kind: "pending" | "review" | "industry"}>;
    return {
      key, report: entry, owns: false, actor: fallback.actor,
      label: ({
        battle: bi(locale, "Battle report", "战斗结果"),
        city: bi(locale, "The City of Light", "光之城"),
        italy: bi(locale, "Forza Italia", "意大利表"),
        pacification: bi(locale, "Pacification result", "绥靖结果"),
      } as const)[fallback.kind],
    };
  }).filter(entry => !dismissedReports.has(entry.key));
  // Separate fresh results from a choice someone else is still weighing. Showing
  // the disclosure on new entries would itself replace or reroute the log.
  const settledReports = reportEntries.filter(entry => entry.report.kind !== "pending" && !entry.owns && !entry.report.id.startsWith("review-"));
  const pauseLog = !ownDecisionOpen && (settledReports.length > 0 || activeMobileTab === "log" && readerArchiveOpen);
  const [selectedArchiveTab, setSelectedArchiveTab] = React.useState<MobileTab | null>(null);
  const shownDesktopTab = readerArchiveOpen ? (selectedArchiveTab ?? visibleDesktopTab) : mobileTab;
  const [openedSummary, setOpenedSummary] = React.useState<boolean>(false);
  const summaryEntries = settledReports.map(entry => `${entry.key}:${entry.label}`).join("|");
  React.useEffect(() => {
    if (settledReports.length === 0) setOpenedSummary(false);
  }, [summaryEntries]); // eslint-disable-line react-hooks/exhaustive-deps
  // Applying a choice may hand the seat the lead, but must never raise the next
  // choice over a visible archive. Only an explicit request opens this queue.
  React.useEffect(() => {
    if (selectedReport !== null && !reportEntries.some(entry => entry.key === selectedReport && !reportAlreadyDismissed(entry))) setSelectedReport(null);
  }, [selectedReport, reportEntries.map(entry => `${entry.key}:${reportAlreadyDismissed(entry)}`).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentReport = ownDecisionOpen || (!isPhone && shownDesktopTab !== "log" && (activeMobileTab !== "log" || selectedArchiveTab !== "log"))
    ? undefined : reportEntries.find(entry => !entry.owns && entry.key === selectedReport && !reportAlreadyDismissed(entry));
  const reportBar = settledReports.length > 0 && currentReport === undefined && (isPhone || shownDesktopTab !== "log") ? (
    <section className="ie-result-inbox" data-testid="ie-result-inbox" aria-label={bi(locale, "New results", "新结果")}>
      <button type="button" className="ie-btn secondary" data-testid="ie-result-inbox-toggle"
        aria-expanded={openedSummary} aria-controls="ie-result-inbox-entries"
        onClick={() => setOpenedSummary((open) => {
          if (!open) { updateArchiveTab("log"); if (isPhone) setTrayOpen(true); else setArchiveVisible(true); }
          return !open;
        })}>
        {settledReports.length === 1 && settledReports[0].actor
          ? `${t.seats[settledReports[0].actor]} · ${settledReports[0].label}`
          : bi(locale, `New results (${settledReports.length})`, `新结果（${settledReports.length}）`)}
      </button>
      {openedSummary && <div id="ie-result-inbox-entries" className="ie-result-inbox-entries" data-testid="ie-result-inbox-entries">
        {settledReports.map(entry => <button key={entry.key} type="button" data-testid="ie-result-inbox-entry"
          aria-label={[entry.actor ? t.seats[entry.actor] : t.pending, entry.label].join(" · ")}
          onClick={() => chooseSummary(entry.key)}>
          <span>{entry.label}</span>
        </button>)}
      </div>}
    </section>
  ) : null;
  const pendingReport = currentReport?.report.kind === "pending" ? pending : null;
  const battleReport = currentReport?.report.kind === "battle" && !isPhone ? G.battleReport ?? null : null;
  const cityOfLightReport = currentReport?.report.kind === "city" && !isPhone ? G.cityOfLightReport ?? null : null;
  const italyTableReport = currentReport?.report.kind === "italy" && !isPhone ? G.italyTableReport ?? null : null;
  const pacificationReport = currentReport?.report.kind === "pacification" && !isPhone ? G.pacificationReport ?? null : null;
  const industryResults = currentReport?.report.kind === "industry"
    ? G.log.filter(entry => entry.turn === (currentReport.report as {turn?: number}).turn && entry.key === "industrializationResolved") : [];

  /**
   * The optional prep discard is skippable, so it stays one line atop the Actions
   * page; with a decision owning the Orders body it falls back to that slot.
   */
  const actionsTopSlot = choiceKinds.optional
    ? <HandChoices {...choicesProps}/>
    : null;

  const [showUnavailableMenu, setShowUnavailableMenu] = React.useState<boolean>(() => readShowUnavailable());
  React.useEffect(() => {
    if (isPhone || activeMobileTab === "log" || (activeMobileTab === "orders" && selectedReport === null && !readerArchiveOpen && !playerPanelOpen)) setSelectedArchiveTab(null);
    if (shownDesktopTab !== "orders" && shownDesktopTab !== "log") setSelectedArchiveTab(shownDesktopTab);
  }, [shownDesktopTab, isPhone, selectedReport, readerArchiveOpen, playerPanelOpen]);
  React.useEffect(() => {
    if (isPhone && activeMobileTab === "log") setOpenedSummary(false);
  }, [isPhone, activeMobileTab]);
  const setUnavailablePreference = (open: boolean) => {
    setShowUnavailableMenu(open);
    writeShowUnavailable(open);
  };

  // The phone's one bottom sheet: Orders / Hand / Panel / Log / War. Hand is
  // private to the current seat; the player panel is public (a spectator reads
  // its six-power overview); War is always offered while declarations happen.
  const mobileTabs: MobileDockTab[] = [
    {
      key: "orders",
      label: decisionOwed ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
      badge: pending !== null && viewer !== null && pending.power === viewer ? "!" : undefined,
    },
    ...(privateSeat ? [{key: "hand" as MobileTab, label: bi(locale, "Hand", "手牌")}] : []),
    {key: "panel" as MobileTab, label: bi(locale, "Panel", "面板")},
    {key: "log", label: bi(locale, "Log", "记录")},
    {
      key: "war" as MobileTab,
      label: bi(locale, "War", "战局"),
      badge: war.war
        ? <Icon name="crossed-sabres" size={14}/>
        : war.declarationWaiting ? "!" : undefined,
    },
  ];
  // A hotseat switch can turn the seat into a spectator and the hand is private;
  // the dock falls back to Orders. The player panel stays available to everyone,
  // showing the public overview to a spectator.

  /**
   * The player panel in both shells: the desktop right column and the phone
   * dock's "panel" body. Both read the same model state, so the nav rail, the
   * phone tab and Esc all agree, and the reference drawer — the other half of
   * that pair — never stacks on top of it.
   */
  const playerPanelTabResolved: PlayerPanelTabId = resolvePlayerPanelTab(playerPanelTab, viewer);
  const [playerLightbox, setPlayerLightbox] = React.useState<ChartEntry | null>(null);
  const [playerRestoreToken, setPlayerRestoreToken] = React.useState(0);
  const closePlayerLightbox = React.useCallback(() => {
    setPlayerLightbox(null);
    setPlayerRestoreToken((token) => token + 1);
  }, []);
  const playerPanelOpenView = (open: boolean) => {
    setPlayerPanelOpen(open);
    if (!open) {
      setPlayerLightbox(null);
      setPlayerRestoreToken((token) => token + 1);
    }
  };
  const closePlayerPanel = () => playerPanelOpenView(false);
  const togglePlayerPanel = () => {
    if (playerPanelOpen) closePlayerPanel();
    else { setPanelOpen(true); setPlayerPanelOpen(true); }
  };
  const openPlayerChart = React.useCallback((anchor: string) => {
    const chart = playerPanelChart(anchor, locale);
    if (chart !== null) setPlayerLightbox(chart);
    else setRefAnchor(anchor);
  }, [locale, setRefAnchor]);
  // The mat is the viewer's own display; a spectator has none.
  const playerMat = viewer !== null && core.me !== null ? (
    <PlayerMat
      G={G}
      viewer={viewer}
      me={core.me}
      active={active}
      locale={locale}
      t={t}
      // Every printed chart a mat names opens over the panel, not in the drawer.
      onOpenChart={openPlayerChart}
      onOpenDisplay={() => openPlayerChart(`display:${viewer}`)}
    />
  ) : undefined;
  const playerPanelBody = (
    <PlayerPanelBody
      G={G}
      viewer={viewer}
      active={active}
      locale={locale}
      t={t}
      mat={playerMat}
      handCounts={handCounts}
      goalCounts={goalCounts}
      homeCardTitle={homeCardTitle}
      minorMarkerRows={minorMarkerRows}
      tab={playerPanelTabResolved}
      visible={isPhone ? activeMobileTab === "panel" && trayOpen : playerPanelOpen}
      restoreToken={playerRestoreToken}
      tabStripPresent={isPhone ? activeMobileTab === "panel" : true}
    />
  );
  const playerPanelSwitch = (
    <PlayerPanelTabStrip
      tabs={playerPanelTabs(viewer, locale)}
      selected={playerPanelTabResolved}
      onSelect={setPlayerPanelTab}
      locale={locale}
    />
  );

  const displayMenu = (
    <DisplayMenu
      mode={cardFaceMode}
      setMode={setCardFaceMode}
      confirmActions={confirmActions}
      setConfirmActions={setConfirmActions}
      showUnavailable={showUnavailableMenu}
      setShowUnavailable={setUnavailablePreference}
      locale={locale}
    />
  );

  /**
   * The full-screen map: a layout mode, not the browser Fullscreen API. The body
   * class lets the stylesheet hide the site app bar without reaching across the
   * router; added here, removed on cleanup.
   */
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("ie-map-fullscreen", mapFullscreen);
    return () => document.body.classList.remove("ie-map-fullscreen");
  }, [mapFullscreen]);

  const toggleMapFullscreen = React.useCallback(() => {
    setPanelOpen(mapFullscreen);
    setArchiveVisible(mapFullscreen);
    setTrayOpen(false);
    setTrayExpanded(false);
    setMapFullscreen(!mapFullscreen);
  }, [mapFullscreen, setMapFullscreen, setTrayExpanded, setTrayOpen, setPanelOpen]);

  // `Esc` leaves the full screen only when nothing else owns the key (drawer,
  // reference, targeting, chooser, modals); `f` toggles it unless typing or blocked.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      const inControl = target !== null && typeof target.closest === "function" && target.closest(
        "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='combobox'], [role='listbox']",
      ) !== null;
      if (inControl) return;
      if (event.key === "Escape" || event.key === "Esc") {
        if (!mapFullscreen) return;
        if (choiceModalOpen || decisionModalOpen) return;
        if ((!isPhone && readerArchiveOpen) || playerPanelOpen || refAnchor !== null || chooser !== null) return;
        if (targeting !== null) return;
        // The Hand drawer takes the key first: one `Esc` closes it, a second leaves the
        // mode. A phone's sheet is its dock, whose `Esc` contract is the exit.
        event.preventDefault();
        toggleMapFullscreen();
        return;
      }
      if (event.key !== "f" && event.key !== "F") return;
      if (choiceModalOpen || decisionModalOpen) return;
      event.preventDefault();
      toggleMapFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    mapFullscreen, toggleMapFullscreen, choiceModalOpen, decisionModalOpen,
    panelOpen, readerArchiveOpen, playerPanelOpen, refAnchor, chooser, targeting, isPhone, trayOpen, setTrayOpen,
  ]);

  // Esc closes the open left drawer, Orders first and then the hand. The
  // full-screen handler above owns the key while it can act (it closes either
  // drawer itself and leaves the mode on the next press); a reference, a chooser,
  // a targeting flow or a blocker dialog takes the key before the drawers do.
  React.useEffect(() => {
    if (isPhone || !readerArchiveOpen || !mapFullscreen || playerPanelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape" || choiceModalOpen || decisionModalOpen) return;
      if (refAnchor !== null || chooser !== null || targeting !== null) return;
      setPanelOpen(false);
      setArchiveVisible(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPhone, readerArchiveOpen, mapFullscreen, playerPanelOpen, setPanelOpen, choiceModalOpen, decisionModalOpen, refAnchor, chooser, targeting]);

  /**
   * Esc closes the player panel, after the lightbox it opened: the lightbox owns
   * the key while it is up (its own trap shuts it), so this only runs once it is
   * gone. A blocker dialog, a chooser or a targeting flow takes the key first.
   */
  React.useEffect(() => {
    if (!playerPanelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      if (choiceModalOpen || decisionModalOpen || playerLightbox !== null) return;
      if (refAnchor !== null || chooser !== null || targeting !== null) return;
      event.preventDefault();
      playerPanelOpenView(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    playerPanelOpen, playerLightbox, choiceModalOpen, decisionModalOpen, refAnchor, chooser, targeting,
  ]);

  const previousSheet = React.useRef<{tab: MobileTab; expanded: boolean} | null>(null);
  React.useEffect(() => {
    if (isPhone && targeting && !previousSheet.current) {
      previousSheet.current = {tab: activeMobileTab, expanded: trayExpanded};
      setTrayOpen(false);
    } else if (previousSheet.current && (!isPhone || !targeting)) {
      const previous = previousSheet.current;
      previousSheet.current = null;
      if (isPhone && !decisionOwed) {
        openPage(previous.tab);
        setTrayExpanded(previous.expanded);
      }
    }
  }, [isPhone, targeting, activeMobileTab, trayExpanded, decisionOwed, openPage, setTrayOpen, setTrayExpanded]);
  React.useEffect(() => {
    if (!interaction.selectedUnit || targeting?.dragging || isPhone || mapFullscreen) return;
    // Choosing a unit while the War page is open keeps the reader on the War
    // page: its own move console shows the same legal rows and the map rings.
    if (activeMobileTab === "war") return;
    orders.setOrdersTab("actions");
    openOrders();
  }, [isPhone, mapFullscreen, interaction.selectedUnit, targeting?.dragging, activeMobileTab, openOrders]);

  // `?` opens the reference at the running step's anchor (`phaseAnchor`, the same
  // as the strip's button); it stands down while a blocker dialog is up.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (choiceModalOpen || decisionModalOpen) return;
      if (!isReferenceShortcut(event)) return;
      event.preventDefault();
      setRefAnchor(phaseAnchor(G));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [G, choiceModalOpen, decisionModalOpen, setRefAnchor]);

  const country = viewer ?? active;
  const figures = G.powers[country];
  const commandStats = (
    <span className="ie-stats-row" data-testid="ie-stat-row">
      {([
        [bi(locale, "VP", "VP"), figures.vp],
        [bi(locale, "Stability", "稳定"), figures.stability],
        [bi(locale, "Manpower", "人力"), figures.manpower],
        [bi(locale, "Industry", "工业"), figures.industry],
      ] as const).map(([label, value]) => (
        <span key={label} className="ie-stat" title={label}>
          <span className="ie-stat-label">{label}</span>
          <b>{value}</b>
        </span>
      ))}
    </span>
  );

  /**
   * The seat tabs already name their power, so no extra "you are France" badge;
   * gated on the same two values that decide whether the tabs render.
   */
  const seatTabsShown = seatUi.seats !== undefined && seatUi.onSwitchSeat !== undefined;

  const commandStatus = (
    <div className="ie-status">
      {/* World Tension is printed once, by the strip's `ie-track-wtt`; a badge
          here would be a second copy of one number. */}
      {battle && <IEBadge tone="warn">{bi(locale, battle.kind === "naval" ? "Naval battle" : "Land battle", battle.kind === "naval" ? "海战" : "陆战")}</IEBadge>}
      {pending && <IEBadge tone="warn">{canDecide ? t.yourDecision : decidingText(seatPowerName(t, pending.power, locale, auFormedForState(G)), locale)}</IEBadge>}
      {responseWindow && <IEBadge tone="warn">{t.responseWindow}</IEBadge>}
      {viewer && !seatTabsShown && <IEBadge tone={viewer.toLowerCase()}>{seatPowerName(t, viewer, locale, auFormedForState(G))}</IEBadge>}
      {!viewer && <IEBadge>{t.spectators}</IEBadge>}
      {viewer !== null && !botSeats.has(viewer) && canHandOverSeat && (
        <button
          type="button"
          className="ie-btn secondary ie-mini"
          data-testid="ie-hand-over-seat"
          title={t.handOverToBotHint}
          onClick={() => setSeatBot(true)}
        >
          {t.handOverToBot}
        </button>
      )}
      {viewer !== null && botSeats.has(viewer) && (
        <div className="ie-bot-banner" data-testid="ie-bot-banner" role="status" aria-live="polite">
          <Icon name="bot" size={14}/> {seatPowerName(t, viewer, locale, auFormedForState(G))} — {t.botSeatBadge} · {t.botDifficultyLabel} {botDifficultyLabel(botDifficultyOf(G), locale)} · {t.seatBotHint}
          {/* A local hotseat seat can be taken back; the bot keeps it until
              someone claims it, so the control lives on the banner. */}
          {canHandOverSeat && (
            <>
              {" "}
              <button
                type="button"
                className="ie-btn secondary ie-mini"
                data-testid="ie-take-back-seat"
                title={t.takeBackSeatHint}
                onClick={() => setSeatBot(false)}
              >
                {t.takeBackSeat}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
  /**
   * The ☰ menu's body, grouped like the map's 视图 menu: only the three reference
   * rows navigate away, so only they close the panel.
   */
  const commandMenu = (close: () => void) => (
    <>
      {/* The site chrome the app bar used to carry: the same navigation drawer,
          the way home and the language switch, one row at the top of the menu
          (the menu scrolls, and these are the controls that used to be always
          visible). */}
      <div className="ie-map-menu-section">
        <span className="ie-map-menu-title">{bi(locale, "Site", "站内")}</span>
        <div className="ie-map-menu-row">
          <button
            type="button"
            className="ie-view-chip"
            data-testid="ie-site-menu"
            title={bi(locale, "Open the site navigation drawer", "打开站内导航")}
            onClick={() => {
              close();
              window.dispatchEvent(new Event("ie:open-site-drawer"));
            }}
          >
            {bi(locale, "Navigation", "主菜单")}
          </button>
          <a className="ie-view-chip" data-testid="ie-site-home" href="/">
            {bi(locale, "Lobby", "大厅")}
          </a>
          <button
            type="button"
            className="ie-view-chip"
            data-testid="ie-site-locale"
            title={bi(locale, "Switch the interface language", "切换界面语言")}
            onClick={() => {
              close();
              void i18n.locale(locale === "zh_CN" ? "en" : "zh_CN");
            }}
          >
            {locale === "zh_CN" ? "English" : "中文"}
          </button>
        </div>
      </div>
      {isPhone && seatStrip}
      {commandStatus}
      {displayMenu}
      <div className="ie-map-menu-section">
        <span className="ie-map-menu-title">{bi(locale, "Reference", "参考")}</span>
        <div className="ie-map-menu-row">
          <button type="button" className="ie-view-chip" data-testid="ie-open-scores"
            onClick={() => { close(); setRefAnchor("rules:scores"); }}>{t.scores}</button>
          <button type="button" className="ie-view-chip" data-testid="ie-open-charts"
            onClick={() => { close(); setRefAnchor("chart:sequence-of-play"); }}>{t.charts}</button>
          <button type="button" className="ie-view-chip" data-testid="ie-open-rules"
            onClick={() => { close(); setRefAnchor("rules:crt"); }}>{t.rulesCoverage}</button>
        </div>
      </div>
      {seatUi.shellMenu !== undefined && (
        <div className="ie-map-menu-section">
          <span className="ie-map-menu-title">{bi(locale, "This game", "本局")}</span>
          <div className="ie-map-menu-row ie-command-menu">{seatUi.shellMenu}</div>
        </div>
      )}
    </>
  );

  // The guide and the strip share one responsible seat: during a limited war's
  // defense setup the player defender acts even though the attacker still holds
  // the peacetime active marker, and a Great War impulse names its holder.
  const op = war.warOperation;
  const warOwnsSeat = op !== undefined && op.kind !== "none" && op.responsible !== null;
  const seatActive = warOwnsSeat ? op.responsible as Power : active;
  // The concrete todo the responsible seat owes at this stage, printed on its tab
  // so a hotseat switch or a bot turn reads as a task, never as a bare "waiting".
  // A spectator (or a seat that cannot hold the controls) gets no task text: the
  // task is an operation, and only an owner is offered one.
  const controlsOwned = viewer !== null && !isBotViewer && isCurrentSeat && !core.eliminated;
  const responsibleTask = warOwnsSeat && controlsOwned
    ? op.kind === "limited"
      ? op.stage === "warAim"
        ? bi(locale, "war aims", "确定战争目的")
        : op.stage === "alliance"
          ? op.defenderSetupOpen
            ? bi(locale, "defense setup", "防守准备")
            : bi(locale, "start maneuver", "开始机动")
          : op.stage === "maneuver"
            ? op.allPassed
              ? bi(locale, "resolve war", "结算战争")
              : bi(locale, "war impulse", "战争行动轮")
            : op.stage === "victory"
              ? bi(locale, "settle the war", "结算战争")
              : null
      : op.stage === "gwPlanning"
        ? bi(locale, "GW planning", "大战计划")
        : op.stage === "gwManeuver"
          ? bi(locale, "GW impulse", "大战行动轮")
          : null
    : null;
  const seats = seatUi.seats ?? deriveSeatStatuses({
    pendingPower: pending?.power ?? null, activePower: seatActive, botSeats, viewer, locale,
    eliminated: new Set(POWERS.filter((power) => G.powers[power].eliminated)),
  });
  const selectSeat = (power: Power) => {
    if (!isPhone) openPage("panel");
    if (privateSeat) { if (panelOpen || playerPanelOpen) setPlayerPanelOpen(!playerPanelOpen); return; }
    setPublicPower(current => current === power && !isPhone ? null : power);
  };
  const seatStrip = <SeatStrip seats={seats} onSelect={selectSeat}
    locale={locale} auFormed={auFormedForState(G)} figures={G.powers} acting={seatActive} bots={botSeats}
    responsible={warOwnsSeat ? seatActive : null} responsibleTask={responsibleTask}/>;
  const openLog = () => openPage("log");
  const readerLogOpen = isPhone ? !ownDecisionOpen : readerArchiveOpen;
  const hud = mapFullscreen && (isPhone || !readerArchiveOpen) ? (
    <MapHud
      locale={locale}
      panel={!isPhone ? {
        open: playerPanelOpen,
        onToggle: togglePlayerPanel,
      } : undefined}
      tools={!isPhone ? {
        clear: () => interaction.dispatch({type: "reset"}),
        rules: () => setRefAnchor("rules:sequence"),
        log: openLog,
      } : undefined}
      orders={!isPhone ? {
        open: false,
        decision: decisionOwed,
        pip: pending !== null && viewer !== null && pending.power === viewer,
        onToggle: openOrders,
        active: readerArchiveOpen && shownDesktopTab === "log",
        onReadLog: openLog,
      } : undefined}
      hand={!isPhone && privateSeat ? {
        label: t.hand,
        count: hand.hand.length,
        showCount: !G.gw?.active,
        open: false,
        // A decision folds the drawer and is answered in its own dialog;
        // opening the hand underneath it would be a dead click.
        disabled: decisionOwed,
        disabledTitle: bi(locale,
          "Answer the decision first — the hand opens afterwards",
          "请先作答决策——之后即可展开手牌"),
        onToggle: () => openPage("hand"),
      } : undefined}
      onExit={toggleMapFullscreen}
    />
  ) : undefined;

  const destination = step.shortcut?.to;
  const pageVisible = isPhone ? trayOpen : readerArchiveOpen;
  const targetOpen = choiceModalOpen || decisionModalOpen || (pageVisible && (
    destination === "hand" && activeMobileTab === "hand" ||
    destination === "war" && activeMobileTab === "war" ||
    (isPhone || readerArchiveOpen) && visibleDesktopTab === "orders" && (
      destination === "orders" && orders.ordersTab === "actions" ||
      destination === "deals" && orders.ordersTab === "deals")
  ));
  // The war stage's advance buttons for the War page (23.0): the same phase actions
  // the fixed guide renders, minus the ones it already prints for this reader at this
  // moment, so the page never duplicates a button that is on screen. The copy keeps the
  // existing test ids (ie-war-*, ie-gw-*), so the page's controls stay addressable.
  const guideActions = targetOpen || destination === "decision"
    ? core.phaseActions.filter(action => action.key !== "chooseHomeCard")
    : core.phaseActions;
  const guidePrimary = step.primary ?? (targetOpen ? guideActions.find(action =>
    action.key === "finishNegotiation" || action.key === "endGwPlanning") : undefined);
  const guideShownKeys = new Set(guideActions.map(action => action.key));
  if (guidePrimary !== undefined) guideShownKeys.add(guidePrimary.key);
  const warPageActions = core.phaseActions.filter(action => !guideShownKeys.has(action.key) &&
    (action.testId?.startsWith("ie-war-") === true ||
      action.testId === "ie-gw-start-dock" || action.testId === "ie-gw-pass-dock" || action.testId === "ie-gw-end-dock"));
  const nextBar = <TurnGuide key={viewer}
    core={core} step={step} navigate={navigate} targetOpen={targetOpen}/>;
  return (
    <>
      <TrackStrip
        G={G}
        locale={locale}
        t={t}
        viewer={viewer}
        active={active}
        phase={phase}
        war={war.war}
        gw={war.gw}
        cp={viewer ? cpBudget() : G.cpRemaining}
        cpBudget={cpBudget}
        menu={commandMenu}
        onOpenReference={(anchor) => setRefAnchor(anchor)}
        fullscreen={{on: mapFullscreen, onToggle: toggleMapFullscreen}}
      />
      {isPhone && nextBar}
      <div className="ie-table" data-lifting={targeting?.dragging || undefined}
        data-orders-open={readerLogOpen && !isPhone}
        data-player-panel={!isPhone && playerPanelOpen ? "true" : "false"}>
        {!isPhone && <DesktopNav
          orders={orders}
          page={shownDesktopTab}
          open={readerArchiveOpen && (!playerPanelOpen || currentReport !== undefined)}
          decision={decisionOwed}
          ownDecision={pending !== null && viewer !== null && pending.power === viewer}
          privateSeat={privateSeat}
          handCount={G.gw?.active ? undefined : hand.hand.length}
          declarationWaiting={war.declarationWaiting}
          panelOpen={playerPanelOpen}
          reportOpen={currentReport !== undefined}
          onOpenReport={showReport as (key: string) => void}
          onTogglePanel={togglePlayerPanel}
          onOpen={tab}
          onCollapse={() => { setReportDrawerOpen(false); setArchiveVisible(false); }}
          onTakeSeat={privateSeat ? () => openPage("log") : undefined}
          onClear={() => interaction.dispatch({type: "reset"})}
          onReference={setRefAnchor}
        />}
        <div className="ie-map-region">
          <MapPanel
            G={G}
            selected={selected}
            phone={isPhone}
            onSelect={(space) => {
              onSelect(space);
              if (!targeting && !decisionOwed) {
                orders.setOrdersTab("actions");
                // The phone's selected-space card is the map-first action; the
                // dock must not slide over the map on every selection.
                // The War page is its own map-operation surface: a selection there
                // stays there instead of jumping to Orders.
                if (!isPhone && activeMobileTab !== "war" && !playerPanelOpen) openOrders();
              }
            }}
            targets={mapTargets}
            focusedTarget={mapFocusedTarget}
            locale={locale}
            t={t}
            mapHint={mapHint}
            modePill={modePill}
            viewer={viewer}
            view={mapView}
            art={tableArt}
            counters={tableCounters}
            onViewChange={setMapView}
            onArtChange={setTableArt}
            onCountersChange={setTableCounters}
            directMoveEnabled={directMove}
            onDirectMoveChange={setDirectMove}
            directMove={directMoveControl}
            onOpenReference={(anchor) => setRefAnchor(anchor)}
            onOpenOrders={openOrders}
            // The 3D influence chart is a second face of the same 8.0 control as
            // MpitPanel: same phase gate, 1 CP, confirm preference and refusal toast.
            mpit={{
              canPlace: canAct && phase === "action",
              canAfford: canSpend(1),
              reason: canAct && phase !== "action"
                ? bi(locale,
                  "Influence markers are placed in the action phase only (8.0); wartime and Great War impulses use their own action lists.",
                  "影响力标记只能在行动阶段放置（8.0）；战时与大战行动轮使用各自的行动列表。")
                : undefined,
              place: (power, track) => doAction(() => moves.placeMpit(power, track), {label: t.placeMpit}),
            }}
            // Map-first actions: right-click (desktop), long-press (touch) or the space
            // card's button opens this space's rows in place. Spectators and bot seats
            // get no entry, and a blocker owns the board (its modal must not be worked
            // around); a seat that may not act yet still gets the card, read-only.
            renderActions={viewer !== null && !isBotViewer && !decisionOwed
              ? (space, close, point) => (
                  <SpaceActionPopover
                    space={space}
                    locale={locale}
                    rows={spaceActionRowsFor(space)}
                    at={point}
                    canAct={canAct}
                    onClose={close}
                    onOpenOrders={() => {
                      close();
                      if (space !== selected) {
                        interaction.dispatch({type: "reset"});
                        interaction.dispatch({type: "selectSpace", space});
                      }
                      orders.setOrdersTab("actions");
                      openOrders();
                    }}
                  />
                )
              : undefined}
            fullscreen={mapFullscreen}
            onToggleFullscreen={toggleMapFullscreen}
            hud={hud}
          />
        </div>

        <MobileDock
          open={trayOpen}
          expanded={trayExpanded}
          tab={activeMobileTab}
          tabs={mobileTabs}
          decision={decisionOwed}
          logBadge={settledReports.length}
          locale={locale}
          onTab={selectArchiveTab}
          onToggleOpen={() => {
            setTrayOpen(!trayOpen);
            setTrayExpanded(false);
          }}
          onToggleExpanded={() => setTrayExpanded((value) => !value)}
        >
          <div className="ie-archive-desk">
            {!isPhone && (
              <PlayerPanel
                G={G}
                viewer={viewer}
                active={active}
                locale={locale}
                t={t}
                mat={playerMat}
                handCounts={handCounts}
                goalCounts={goalCounts}
                homeCardTitle={homeCardTitle}
                minorMarkerRows={minorMarkerRows}
                tab={playerPanelTabResolved}
                onTab={setPlayerPanelTab}
                open={playerPanelOpen}
                onClose={closePlayerPanel}
                spectatorNote={viewer === null}
                restoreToken={playerRestoreToken}
              />
            )}
          <div className="ie-turn-slot" data-open={readerArchiveOpen || isPhone} inert={!isPhone && !readerArchiveOpen}>
            {!isPhone && <>
              <div className="ie-archive-heading">
                <button type="button" className="ie-country-summary" data-testid="ie-country-summary"
                  onClick={() => privateSeat ? setPlayerPanelOpen(true) : setPublicPower(country)}>
                  <strong><i className={`ie-power-pip ie-power-pip-${country.toLowerCase()}`}/>
                    {seatPowerName(t, country, locale, auFormedForState(G))} ›</strong>
                  {commandStats}
                </button>
                <button type="button" className="ie-panel-close" data-testid="ie-panel-close"
                  aria-label={bi(locale, "Collapse archive", "收起档案栏")} onClick={() => { setReportDrawerOpen(false); setArchiveVisible(false); }}>
                  <Icon name="chevron-right" size={16}/>
                </button>
              </div>
              {readerArchiveOpen && nextBar}
              {readerArchiveOpen && reportBar}
              {readerArchiveOpen && publicPower && (
                <section className="ie-public-seat" data-testid="ie-public-country-inline" aria-label={seatPowerName(t, publicPower, locale, auFormedForState(G))}>
                  <strong>{seatPowerName(t, publicPower, locale, auFormedForState(G))}</strong>
                  <dl className="ie-public-figures">
                    <dt>VP</dt><dd>{G.powers[publicPower].vp}</dd>
                    <dt>{bi(locale, "Stability", "稳定度")}</dt><dd>{G.powers[publicPower].stability}</dd>
                    <dt>{bi(locale, "Industry", "工业")}</dt><dd>{G.powers[publicPower].industry}</dd>
                    <dt>{bi(locale, "Manpower", "人力")}</dt><dd>{G.powers[publicPower].manpower}</dd>
                  </dl>
                </section>
              )}
              {reportEntries.length > 0 && (
                <section className="ie-archive-reports" data-testid="ie-archive-reports"
                  aria-label={bi(locale, "Other players' decisions and results", "其他玩家的决策与结果")}>
                  <button type="button" className="ie-btn secondary" data-testid="ie-archive-report-open"
                    aria-expanded={currentReport !== undefined} aria-controls="ie-archive-report-body"
                    hidden={reportBar !== null}
                    onClick={() => showReport(currentReport !== undefined ? null : reportEntries[0].key)}>
                    {currentReport === undefined
                      ? bi(locale, `Decisions & results (${reportEntries.length})`, `决策与结果（${reportEntries.length}）`)
                      : bi(locale, "Close decision & result details", "收起决策与结果")}
                  </button>
                    {currentReport !== undefined && !currentReport.owns && (
                    <div id="ie-archive-report-body" className="ie-archive-report-view" data-testid="ie-archive-report-view">
                      {reportEntries.map(entry => (
                        <button key={entry.key} type="button" className="ie-archive-report-choice"
                          data-testid="ie-archive-report-entry" aria-pressed={entry.key === currentReport.key}
                          disabled={entry.owns} onClick={() => showReport(entry.key)}>
                          {entry.actor ? t.seats[entry.actor] : t.pending} · {entry.label}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>}
          <TurnPanel
            externalNav={!isPhone}
            locale={locale}
            hasDecision={decisionOwed}
            // The dock owns the phone decision cap; the turn panel itself is never narrowed by the decision.
            decisionOnlyOnPhone={false}
            decisionBadge={pending !== null && viewer !== null && pending.power === viewer}
            warBadge={war.war
              ? <Icon name="crossed-sabres" size={14}/>
              : war.declarationWaiting ? "!" : undefined}
            activeTab={shownDesktopTab === "orders" ? "action" : shownDesktopTab}
            onTabChange={(tab) => selectArchiveTab(tab === "action" ? "orders" : tab as MobileTab)}
            tabs={{
              // The phone's Panel body: the panel's two views switch inside the
              // one sheet; the switcher stays pinned above the single scroller.
              panel: isPhone && (
                <div className="ie-player-phone" data-testid="ie-player-phone">
                  {playerPanelSwitch}
                  {playerPanelBody}
                </div>
              ),
              hand: privateSeat && (
                <HandRegion key={viewer} {...hand} locale={locale} t={t} open expanded={false}
                  confirmActions={confirmActions}/>
              ),
              action: (
                <>
                  {/* While another seat's decision, a battle or the result owns
                      this body, a required card choice falls back to the inline
                      form here (two modals would clash). A decision *this* seat
                      owes is itself a dialog: the card choice waits behind it. */}
                  {!pendingReport && showInlineDecision && !battle && choiceKinds.required ? <HandChoices {...choicesProps}/> : null}
                  {(showInlineDecision || showLiveStatus) && (
                    <PendingPanel
                      G={G}
                      pending={pending}
                      canDecide={showLiveStatus ? canAct : canDecide}
                      pendingKind={pendingKind ?? ""}
                      pendingPrompt={pendingPrompt}
                      optionLabel={optionLabel}
                      optionFace={optionFace}
                      optionAction={optionAction}
                      canDecline={canDecline}
                      pendingSpaceTargets={pendingSpaceTargets}
                      viewer={viewer}
                      locale={locale}
                      t={t}
                      jihadDecision={jihadDecision}
                      jihadReason={jihadReason}
                      goalCounts={goalCounts}
                      doAction={doAction}
                      confirmActions={confirmActions}
                      moves={moves}
                      dock
                    />
                  )}
                  {currentReport?.report.kind === "pending" && (
                    <PendingPanel G={G} pending={pending} canDecide={false} pendingKind={pendingKind ?? ""}
                      pendingPrompt={pendingPrompt} optionLabel={optionLabel} optionFace={optionFace} optionAction={optionAction}
                      canDecline={false} pendingSpaceTargets={[]} viewer={viewer} locale={locale} t={t}
                      jihadDecision={jihadDecision} jihadReason={jihadReason} goalCounts={goalCounts} doAction={doAction}
                      confirmActions={confirmActions} moves={moves} dock/>
                  )}
                  {!isPhone && readerArchiveOpen && !pendingReport && battle === null && (
                    <OrdersRegion {...orders} externalNav parked
                      actionsTopSlot={actionsTopSlot} showUnavailable={showUnavailableMenu} setShowUnavailable={setUnavailablePreference}/>
                  )}
                  {!isPhone && readerArchiveOpen && pending !== null && battle === null ? null : pendingReport !== null ? <div className="ie-archive-report-placeholder" data-testid="ie-archive-report-inline" data-show-phone={isPhone ? "true" : "false"}/> : !showInlineDecision && battle === null ? (
                    <OrdersRegion
                      {...orders}
                      externalNav={!isPhone}
                      parked={!isPhone && pendingReport !== null}
                      actionsTopSlot={actionsTopSlot}
                      showUnavailable={showUnavailableMenu}
                      setShowUnavailable={setUnavailablePreference}
                    />
                  ) : null}
                </>
              ),
              war: (
                <WarRegion
                  key={`war-${locale}`}
                  {...war}
                  locale={locale}
                  t={t}
                  readOnly={viewer === null || isBotViewer || !isCurrentSeat || core.eliminated}
                  // The War page names the stage's operation, so it may submit the same
                  // advance the fixed guide renders — a reader who collapsed the archive
                  // or is on the phone still has the button on the page they are reading.
                  warActions={warPageActions}
                  moveConsole={
                    <MoveConsole
                      {...orders}
                      showUnavailable={showUnavailableMenu}
                      setShowUnavailable={setUnavailablePreference}
                    />
                  }
                />
              ),
              log: <LogRegion key={`log-${locale}`} G={G} locale={locale} t={t} mode={cardFaceMode} live={readerLogOpen && !pauseLog && (!currentReport || currentReport.report.kind === "pending" || currentReport.report.kind === "industry")} seat={viewer}/>,
            }}
          />
          </div>
          </div>
        </MobileDock>
        {!isPhone && !readerArchiveOpen && nextBar}
        {chooser !== null && (
          <IntentChooser
            locale={locale}
            targetLabel={chooser.targetLabel}
            intents={chooser.intents}
            onChoose={chooser.onChoose}
            onCancel={chooser.onCancel}
          />
        )}
        {viewer === null && (
          <div className="ie-private-info" data-testid="ie-private-info">
            {t.privateInfo}: {t.hidden}. {t.spectators}.
          </div>
        )}
      </div>

      {!isPhone && seatStrip}
      {publicPower && isPhone && !decisionModalOpen && !choiceModalOpen && !battle && !G.result && currentReport === undefined && (
        <Modal open dismissible presentation={isPhone ? "dialog" : "report"} locale={locale} testId="ie-public-country" onClose={isPhone ? () => setPublicPower(null) : STAY_IN_ARCHIVE}
          title={seatPowerName(t, publicPower, locale, auFormedForState(G))}>
          <dl className="ie-public-figures">
            <dt>VP</dt><dd>{G.powers[publicPower].vp}</dd>
            <dt>{bi(locale, "Stability", "稳定度")}</dt><dd>{G.powers[publicPower].stability}</dd>
            <dt>{bi(locale, "Industry", "工业")}</dt><dd>{G.powers[publicPower].industry}</dd>
            <dt>{bi(locale, "Manpower", "人力")}</dt><dd>{G.powers[publicPower].manpower}</dd>
          </dl>
        </Modal>
      )}
      {publicPower && !isPhone && readerArchiveOpen && activeMobileTab === "panel" && (
        <section className="ie-public-seat" data-testid="ie-public-country-panel" aria-label={seatPowerName(t, publicPower, locale, auFormedForState(G))}>
          <strong>{seatPowerName(t, publicPower, locale, auFormedForState(G))}</strong>
          <dl className="ie-public-figures">
            <dt>VP</dt><dd>{G.powers[publicPower].vp}</dd>
            <dt>{bi(locale, "Stability", "稳定度")}</dt><dd>{G.powers[publicPower].stability}</dd>
            <dt>{bi(locale, "Industry", "工业")}</dt><dd>{G.powers[publicPower].industry}</dd>
            <dt>{bi(locale, "Manpower", "人力")}</dt><dd>{G.powers[publicPower].manpower}</dd>
          </dl>
        </section>
      )}

      {/* The card choices, as dialogs: outside the table so they cover the board,
          and never mounted for a seat the reader is not looking at. The home card
          has to be opened from the dock, so the negotiation table is reachable
          first; either may be closed without answering and reopened later. */}
      <CardChoiceModal
        open={choiceModalOpen}
        dismissible
        locale={locale}
        title={choiceModalTitle}
        // A dismissible choice keeps what the printed rule keeps: the Goal pick keeps
        // the first Goal, a closed home-card dialog leaves the choice owed.
        continueLabel={goalModalOpen
          ? bi(locale, "Continue with the first Goal", "继续（保留第一张目标）")
          : bi(locale, "Close for now — choose later", "暂时关闭——稍后再选")}
        onClose={closeChoice}
      >
        <HandChoices {...choicesProps}/>
      </CardChoiceModal>

      {/* A decision this seat owes, as a dialog for the same reason: it is a
          blocker, and inline it pushed the action list below the fold. Another
          seat's decision (and a battle or the result) stays in the Orders body. */}
      <DecisionModal
        open={decisionModalOpen}
        onCollapse={collapseDecision}
        // The dialog covers the dock's Undo button, and a misclick is a likely
        // reason the decision is open at all, so repeat the control here.
        onUndo={canUndo ? () => doAction(() => moves[UNDO_MOVE](), {label: t.undo}) : undefined}
        G={G}
        pending={pending}
        canDecide={canDecide}
        pendingKind={pendingKind ?? ""}
        pendingPrompt={pendingPrompt}
        optionLabel={optionLabel}
        optionFace={optionFace}
        optionAction={optionAction}
        canDecline={canDecline}
        pendingSpaceTargets={pendingSpaceTargets}
        viewer={viewer}
        locale={locale}
        t={t}
        jihadDecision={jihadDecision}
        jihadReason={jihadReason}
        goalCounts={goalCounts}
        doAction={doAction}
        confirmActions={confirmActions}
        moves={moves}
      />

      {isPhone && currentReport !== undefined && !currentReport.owns && (<Modal open dismissible
        locale={locale} title={currentReport?.label ?? ""} onClose={() => chooseSummary(null)}
        testId="ie-off-turn-report" closeTestId="ie-off-turn-report-close">
        <div className="ie-off-turn-tabs" role="group" aria-label={bi(locale, "Other players' decisions and results", "其他玩家的决策与结果")}>
          {reportEntries.map(entry => <button key={entry.key} type="button" className="ie-btn secondary"
            data-testid="ie-off-turn-report-entry" aria-pressed={entry.key === currentReport?.key}
            disabled={entry.owns} onClick={() => showReport(entry.key)}>
            {entry.actor ? t.seats[entry.actor] : t.pending} · {entry.label}
          </button>)}
        </div>
      </Modal>)}

      {/* The finished battle's public report: every seat gets its own copy, so
          dismissing one leaves the other seats' copies (and a hotseat switch)
          untouched. */}
      {review && isCurrentSeat && !isPhone && battle && (
        <SettlementPanel key={review.id} review={review} locale={locale} viewer={viewer} moves={moves} t={t}
          auFormed={auFormedForState(G)} switchSeat={seatUi.onSwitchSeat} inline={!battle}/>
      )}
      <BattleResultModal
        report={battleReport}
        open={battleReport !== null}
        inline={!isPhone}
        locale={locale}
        t={t}
        auFormed={auFormedForState(G)}
        onClose={() => { if (currentReport) dismissReport(currentReport.key, "battle"); }}
      />

      {/* H-FR-5 The City of Light's public roll report, raised the same way. */}
      <CityOfLightResultModal
        report={cityOfLightReport}
        open={cityOfLightReport !== null}
        inline={!isPhone}
        locale={locale}
        t={t}
        onClose={() => { if (currentReport) dismissReport(currentReport.key, "city"); }}
      />

      {/* 22.1/22.3.1: the Italy table's public, dismissible result. */}
      <ItalyTableResultModal
        report={italyTableReport}
        open={italyTableReport !== null}
        inline={!isPhone}
        locale={locale}
        t={t}
        onClose={() => { if (currentReport) dismissReport(currentReport.key, "italy"); }}
      />

      {pacificationReport && (
        <PacificationResultModal
          report={pacificationReport}
          inline={!isPhone}
          locale={locale}
          t={t}
          auFormed={auFormedForState(G)}
          onClose={() => { if (currentReport) dismissReport(currentReport.key, "pacification"); }}
        />
      )}

      {industryResults.length > 0 && (
        <IndustrializationResultModal
          entries={industryResults}
          inline={!isPhone}
          locale={locale}
          onClose={() => { if (currentReport) dismissReport(currentReport.key, "industry"); }}
        />
      )}

      {/* A refused move is explained here: the engine answers a bare
          INVALID_MOVE, so the board says what it tried and why it is not allowed,
          without stealing focus or blocking the map. */}
      <Toast toast={toast} locale={locale} onDismiss={dismissToast}/>

      <ReferenceDrawer
        core={core}
        reference={reference}
        open={refAnchor !== null}
        anchor={refAnchor}
        onOpen={(anchor) => setRefAnchor(anchor)}
        onClose={() => setRefAnchor(null)}
      />

      {/* A chart opened from the player panel: over everything, shut by Esc, and
          closing it leaves the panel and its scroll exactly where they were. */}
      {playerLightbox !== null && (
        <ChartLightbox chart={playerLightbox} locale={locale} onClose={closePlayerLightbox}/>
      )}
    </>
  );
};

/**
 * The Log tab: public history, newest first; a card an entry names is a chip that
 * opens the inspector, as in the reference drawer's copy of the log.
 */
export const LogRegion = ({G, locale, t, mode, live, seat}: {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: T;
  mode?: CardFaceMode;
  /** Snapshot reports stay opened rather than yanking the reader back when a move lands. */
  live: boolean;
  seat: Power | null;
}) => (
  (
    <>
      <section className="ie-ref-log-panel" data-testid="ie-ref-log" hidden={!live}>
        <h3>{t.log}</h3>
        {live && !seat && <p data-testid="ie-log-spectator-note" className="ie-muted">{bi(locale, "The left column follows each public move. Neutral and shared entries are appended below in the right column without moving its scroll position.", "左列跟随最新公开行动。中立的共享记录在右列下方追加，不移动阅读位置。")}</p>}
        <LogList entries={G.log.slice().reverse()} locale={locale} testId="ie-log" mode={mode} live={live} recordOwner={seat ?? " "}
          windowKey={`${seat}:${locale}:${t.log}`} sharedOnly={!seat}/>
      </section>
      <section className="ie-log-panel" data-live="false">
        <LogList entries={G.log.slice().reverse()} locale={locale} testId="ie-log-reference" mode={mode} live={false}/>
      </section>
    </>
  )
);
