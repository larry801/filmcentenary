/**
 * Presentation-only board layout: markup, CSS classes and test ids only, so the
 * rules/state logic is testable without a renderer. Each region takes one
 * `boardSlices.ts` slice as plain props — never React context, which four suites
 * stub out: core (shell), interaction (map selection/targeting), orders, hand,
 * war, reference. Every tab's node is computed once, so switching tabs never
 * unmounts a panel the bots' effects depend on.
 */
import React from "react";
import {Icon, type IconName} from "./Icon";
import {ImperialElegyState, LogEntry, Power, POWERS, SpaceId} from "../types";
import {fetchIELog} from "../../api/match";
import {SPACES} from "../constant/spaces";
import {IEBadge, IESurface} from "./theme";
import {PHASE_LABEL, bi, controlLabel} from "./boardHelpers";
import {LogList} from "./LogList";
import {RulesInForce} from "./RulesInForce";
import {PhaseActions, type PhaseAction} from "./PhaseActions";
import {WarStageBanner} from "./WarStageBanner";
import {WarProgress} from "./WarProgress";
import type {CardFaceMode} from "./preferences";
import {MapPanel} from "./MapPanel";
import {SpaceActionPopover} from "./SpaceActionPopover";
import {SpaceActionsPanel, SpaceDetailPanel, SpaceUnitPicker} from "./SpacePanel";
import {SpacelessActions} from "./SpacelessActions";
import {useSpaceActions, useSpacelessActions} from "./spaceActionModel";
import {OrdersPanel, ordersLabels, resolveOrdersTab} from "./OrdersPanel";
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
import {Modal} from "./Modal";
import {SeatStrip, deriveSeatStatuses} from "./SeatStrip";
import {nextStep, type Destination, type NextStep} from "./nextStep";
import {decidingText} from "./i18n";
import {IntentChooser} from "./IntentChooser";
import {TrenchBoard} from "./TrenchBoard";
import {TracksPanel} from "./TracksPanel";
import {CardChoiceModal} from "./CardChoiceModal";
import {DecisionModal} from "./DecisionModal";
import {BattleResultModal} from "./BattleResultModal";
import {CityOfLightResultModal} from "./CityOfLightResultModal";
import {ItalyTableResultModal} from "./ItalyTableResultModal";
import {PacificationResultModal} from "./PacificationResultModal";
import {IndustrializationResultModal} from "./IndustrializationResultModal";
import {RollNoticeModal} from "./RollNoticeModal";
import {useRollNoticeModal} from "./rollNotice";
import {AllianceResolutionResultModal} from "./AllianceResolutionResultModal";
import {Toast, toastLogAction} from "./Toast";
import {SettlementPanel} from "./SettlementPanel";
import {readShowUnavailable, writeShowUnavailable} from "./preferences";
import {MobileDock, type MobileDockTab} from "./MobileDock";
import {MapHud} from "./MapHud";
import type {MobileTab} from "./modelValues";
import {isReferenceShortcut} from "./referenceShortcut";
import {phaseAnchor} from "./phaseSteps";
import {useDocumentLocale} from "./useDocumentLocale";
import {botDifficultyLabel, botProfileLabel} from "./localSetup";
import {botDifficultyOf, botProfileOf} from "../configuration";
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
const DisplayMenu = ({mode, setMode, confirmActions, setConfirmActions, showUnavailable, setShowUnavailable, deferReading, setDeferReading, locale}: {
  mode: "svg" | "print";
  setMode: (mode: "svg" | "print") => void;
  confirmActions: boolean;
  setConfirmActions: (enabled: boolean) => void;
  showUnavailable: boolean;
  setShowUnavailable: (open: boolean) => void;
  deferReading: boolean;
  setDeferReading: (enabled: boolean) => void;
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

    <span className="ie-map-menu-title">{bi(locale, "Prompts", "提示")}</span>
    <label className="ie-display-toggle">
      <input
        type="checkbox"
        data-testid="ie-defer-while-reading"
        checked={deferReading}
        onChange={(event) => setDeferReading(event.target.checked)}
      />
      <span>{bi(locale, "Hold prompts while I read the History", "读记录时不弹出提示")}</span>
    </label>
    <div className="ie-display-note">
      {bi(locale,
        "While the History page is in front, another seat's decision no longer switches the page and battle or result reports wait to be raised; they open once you leave History. Turn this off to raise every report at once.",
        "停在记录页时，他人席位的决策不再自动切页，战报与结算结果也暂不弹出，离开记录页后再弹出。关闭此开关则一切照旧，即时弹出。")}
    </div>
  </div>
);

const RulesReference = ({locale}: {locale: "en" | "zh_CN"}) => (
  <div className="ie-rules-reference">
    <p>{locale === "zh_CN" ? "本实现覆盖 1850–1920 六年玩家战役：准备、外交、行动、结束阶段，有限战争（战争目标、联盟、先手、机动、胜利、复员），大战（爆发、计划、机动、冬季、消灭与胜利），以及卡牌事件、响应窗口、国家特性、外交与联盟、征募、工业、殖民、移动、补给、陆战/海战、条约、危机、国家目标与全部战役胜利条件。" : "This implementation covers the 1850–1920 six-player campaign: Prep, Diplomacy, Action and End phases; limited wars (war aims, alliance, initiative, maneuver, victory, demobilization); the Great War (outbreak, planning, maneuver, winter, elimination and victory); card events, response windows, national characteristics, diplomacy and alliances, recruitment, industry, colonial actions, movement, supply, land/naval combat, treaties, crises, national goals and every campaign victory condition."}</p>
    <p>{locale === "zh_CN" ? "资产来自 VASSAL 模块 1.1.0-beta.4；卡牌文字以卡面为准，OCR 仅作辅助。#21、威廉二世 #82 与法国目标 #22 使用补充原始扫描牌面，详见 docs/imperial-elegy/CARDS.md。" : "Assets come from VASSAL module 1.1.0-beta.4; card text follows the printed faces and OCR was advisory only. #21, Wilhelm II #82 and French goal #22 use supplemental original scans; see docs/imperial-elegy/CARDS.md."}</p>
  </div>
);

// Turn panel tabs

/**
 * The Orders page: four pages (actions, detail, deals, naval), kept mounted so an
 * armed confirmation, a half-filled naval form and the bots' effects survive a
 * switch; `hidden` is all that changes. The MPIT matrix is on the map's tracks
 * overlay instead (8.0).
 */
export const OrdersRegion = (props: OrdersSlice & {
  externalNav?: boolean;
  /** The optional-card-choice line (or a required choice while a decision owns the body). */
  actionsTopSlot?: React.ReactNode;
  /** The `ie_show_unavailable` preference, live from the Display menu / the fold itself. */
  showUnavailable?: boolean;
  setShowUnavailable?: (open: boolean) => void;
}) => {
  const {
    G, viewer, me, locale, t, phase, eliminated, canAct, canPhaseAct, canSpend, cpBudget, canActionCard, pending, canDecide, war,
    gwJointNavalAllies, gwJointNavalUnitIds,
    polishReserve, setPolishReserve, deployLimit, deployFree, canDeployHere, canGwDraft, canGwDeployHere,
    polishArmyDecision, polishReserveDecision, myOnMapArmies, myForts, myMinorAllies, ownLandInSelected,
    ownNavalInSelected, potentialLandTargets, potentialNavalTargets, doAction, confirmActions, moves,
    selected, selectedUnit, setSelectedUnit, selectedUnitIds, toggleUnitSelection, selectUnitGroup,
    startMoveTargeting, battleFrom, setBattleFrom, navalFrom, setNavalFrom,
    ordersTab, setOrdersTab, navalVisible, deals, dealsVisible, pendingDeals, myDealOffers,
    dealTarget, setDealTarget, dealGive, setDealGive, dealTake, setDealTake, dealPromises, setDealPromises,
    handCounts,
    showNationalActions, zouaveInPlay, zouaveReason, auRightsEligible, auReformValue, setAuReformTarget, auReformDecision,
    auReformReason, auCitizenEligible, auCitizenValue, setAuCitizenTarget, auCitizenDecision, auCitizenRoll, auCitizenReason, auSacrifice,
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
    actionsTopSlot, showUnavailable, setShowUnavailable,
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
  // 12.2 / 22.5: reserve armies go to an off-map box, so their rows stand outside
  // any space — the list no longer repeats the same button in every space.
  const spacelessRows = useSpacelessActions({
    G, viewer, phase, cp: cpBudget(), canAct, me, moves, doAction, polishReserveDecision, locale,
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
  const spaceState = selected !== null ? G.spaces[selected] ?? null : null;
  const legalCount = rows.filter((row) => row.enabled).length;
  // The one heading count covers the one available list on the page, no-space rows included.
  const availableCount = legalCount + spacelessRows.filter((row) => row.enabled).length;
  const heading = (
    <>
      <span className="ie-orders-heading-space" data-testid="ie-actions-space">
        {spaceName !== null && spaceState !== null ? (
          <>
            <b>{spaceName}</b>
            <span className="ie-orders-heading-meta"> · {t.control}: {controlLabel(t, spaceState.control, locale)}</span>
          </>
        ) : (
          <b>{bi(locale, "No space selected", "未选择地区")}</b>
        )}
      </span>
      {spaceName === null && (
        <span className="ie-orders-heading-meta">
          {bi(locale, "Pick one on the map, or use a no-space action below.", "在地图上点选地区，或使用下方无需地点的行动。")}
        </span>
      )}
      {(ordersTab === "actions" || !canAct) && (
        <span className="ie-orders-heading-count">
          {canAct
            ? bi(locale, `${availableCount} available`, `${availableCount} 项可做`)
            : canPhaseAct
              ? bi(locale, `${PHASE_LABEL(t, phase)} phase`, `${PHASE_LABEL(t, phase)}阶段`)
              : bi(locale, "read-only", "只读")}
        </span>
      )}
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
      dealUrgent={pendingDeals.length > 0}
      heading={ordersTab === "actions" || ordersTab === "space" ? heading : undefined}
      tabs={{
        actions: (
          <>
            {actionsTopSlot}
            {/* 33.x national actions need no space and the Actions page is the
                default one, so they lead it: on the Influence page they were
                found only by players who thought to look there. */}
            <NationalActionsPanel
              show={showNationalActions && viewer !== null}
              viewer={viewer as Power}
              locale={locale}
              t={t}
              cpBudget={cpBudget}
              zouaveInPlay={zouaveInPlay}
              zouaveReason={zouaveReason}
              auRightsEligible={auRightsEligible}
              auReformValue={auReformValue}
              setAuReformTarget={setAuReformTarget}
              auReformDecision={auReformDecision as never}
              auReformReason={auReformReason}
              auCitizenEligible={auCitizenEligible}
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
            {/* The unit chips follow the national actions: choosing a unit is the
                first click of most space actions and arms the map's rings, so it
                must not cost a page switch. */}
            <SpaceUnitPicker
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              selectedUnit={selectedUnit} setSelectedUnit={setSelectedUnit}
              selectedUnitIds={selectedUnitIds}
              toggleUnitSelection={toggleUnitSelection}
              selectUnitGroup={selectUnitGroup}
              pending={pending} canDecide={canDecide}
              doAction={doAction} moves={moves}
              cpRemaining={cpBudget()}
            />
            <SpaceActionsPanel
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              onOpenReference={onOpenReference}
              rows={rows}
              // 12.2 / 22.5: the one heading above already names the page and the
              // count; the no-space rows share the one available list and fold.
              spacelessRows={spacelessRows}
              availableCount={availableCount}
              showHead={false}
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
            hideIdentity
            selectedUnitIds={selectedUnitIds}
            pending={pending} canDecide={canDecide}
            doAction={doAction} moves={moves}
            onOpenReference={onOpenReference}
          />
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
      {/* The war's standing progress sits under the stage header and above the
          stage's controls: aim, objectives, both budgets, the rungs already taken
          and — in the maneuver — the initiative order and who has passed. Public
          information, so every reader (spectator, bot seat) sees it; the report
          fold below keeps the archival detail. */}
      {war && war.status !== "done" && !(gw?.active === true) && (
        <WarProgress
          war={war} locale={locale} t={t} warAimLabel={warAimLabel}
          warBudgetRows={warBudgetRows} active={active} italian={G.flags.italyImpulse === true}
        />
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
 * Hand region: the desktop bottom bar (the phone's dock body). The slice lacks
 * the language, so the board passes its own `locale`/`t` or every bilingual
 * string falls back to English.
 */
export const HandRegion = (props: HandSlice & {locale: "en" | "zh_CN"; t: T; decisionPeek?: boolean; decisionPeekLabel?: string; inert?: boolean; fan?: boolean; bare?: boolean}) => <HandTray {...props} compact/>;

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
  /**
   * A phone already has the destination on its dock tab bar (Orders / Hand /
   * War), so the guide's shortcut would be a second, narrower button for the
   * same page — and the width it takes is the width the sentence needs at
   * 320 px. `deals`, `report`, `decision`, `goal` and a seat switch have no
   * tab and keep their shortcut.
   */
  const dockHasTab = (to: Destination): boolean => to === "orders" || to === "hand" || to === "war";
  const shortcut = targetOpen || (isPhone && step.shortcut !== undefined && dockHasTab(step.shortcut.to))
    ? undefined
    : step.shortcut;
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
    G, t, locale, viewer, phase, active, botSeats, pending, battle, canUndo, me,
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
    playerPanelOpen, setPlayerPanelOpen, playerPanelTab, setPlayerPanelTab, handCounts, minorMarkerRows, homeCardTitle,
    isPhone, mobileTab, setMobileTab, trayOpen, setTrayOpen, trayExpanded, setTrayExpanded, isCurrentSeat,
    panelOpen, setPanelOpen, isBotViewer, canAct, matchID, credentials, playerID, isMultiplayer,
  } = core;
  const {spaceActionRowsFor} = orders;
  const {selected, onSelect, modePill, mapTargets, mapFocusedTarget, chooser, targeting} = interaction;
  /**
   * One header, not two. While a live board is mounted the site's app bar steps
   * aside and this status row owns the top of the page; the bar's navigation and
   * language controls live in the strip's ☰ menu (the site drawer listens for
   * `ie-open-site-drawer`). The class also hands the board the 48 px the bar
   * reserved; the cleanup puts the bar back when the board unmounts.
   */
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
  const openPage = React.useCallback((page: MobileTab) => {
    if (!isPhone && page === "hand") {
      // The desktop hand is the board's bottom bar, not an archive page: opening
      // it raises the bar and leaves the page, the right column and the player
      // panel exactly where the reader had them.
      setTrayOpen(true);
      return;
    }
    setMobileTab(page);
    if (isPhone) setTrayOpen(true);
    else {
      // A desktop archive page and the player panel share the right column;
      // navigating to a page folds the panel away.
      setPlayerPanelOpen(false);
      setPanelOpen(true);
    }
  }, [isPhone, setMobileTab, setTrayOpen, setPanelOpen, setPlayerPanelOpen]);
  const openOrders = React.useCallback(() => openPage("orders"), [openPage]);
  useDocumentLocale(locale, t.title);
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
  // Only the Goal pick may be closed (it keeps the first Goal). The home card is a
  // required step: with the negotiation table already gone it is the one thing left
  // to do, so its dialog is a blocker and every close path only serves the Goal pick.
  const closeChoice = (): void => {
    setDismissedGoals(goalSignature);
  };

  /**
   * A decision this seat owes is a dialog — except a desktop pick whose options
   * are all map spaces: a centered backdrop covers the very spaces `onSelect`
   * already answers on click (`useBoardModel`'s pending branch). Those go
   * inline in the Orders body with the map left clickable; mixed choices and
   * phones keep the modal. 收起 folds the modal per decision id.
   */
  const pendingMapOnly = pending !== null && pendingSpaceTargets.length > 0 &&
    pending.options.every(option => SPACES[option.id] !== undefined);
  const desktopSpaceDecision = !isPhone && pendingMapOnly && canDecide && isCurrentSeat;
  const [collapsedDecisionId, setCollapsedDecisionId] = React.useState<string | null>(null);
  const decisionModalOpen = decisionOwed && canDecide && isCurrentSeat &&
    !desktopSpaceDecision &&
    !(pending !== null && pending.id === collapsedDecisionId);
  // The inline form replaces the modal, so bring the archive's Orders page up
  // once per pending id (a reader who folds it back to study the map keeps it folded).
  const inlineSpaceDecisionId = desktopSpaceDecision && pending !== null ? pending.id : null;
  const autoOpenedInlineId = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (inlineSpaceDecisionId === null) {
      autoOpenedInlineId.current = null;
      return;
    }
    if (autoOpenedInlineId.current === inlineSpaceDecisionId) return;
    autoOpenedInlineId.current = inlineSpaceDecisionId;
    openOrders();
  }, [inlineSpaceDecisionId, openOrders]);
  // The inline panel is a report (another seat's decision, a battle, the final
  // score) whenever this seat is not being asked — or folded its own dialog away.
  const showInlineDecision = !review && decisionOwed && !decisionModalOpen;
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

  const step = nextStep(core, interaction, war);
  const navigate = (to: Destination) => {
    if (typeof to === "object" && "seat" in to) return seatUi.onSwitchSeat?.(to.seat);
    if (to === "decision") {
      if (desktopSpaceDecision) return openOrders();
      return expandDecision?.();
    }
    if (to === "goal") return setDismissedGoals(null);
    const tab = to === "hand" ? "hand" : to === "war" ? "war" : "orders";
    openPage(tab);
    if (isPhone) setTrayExpanded(false);
    if (to === "orders" || to === "deals") orders.setOrdersTab(to === "orders" ? "actions" : "deals");
    const selector = to === "hand" ? "#ie-hand-tray"
      : to === "deals" ? "#ie-orders-panel-deals"
      : to === "war" ? "#ie-turn-panel-war" : "#ie-turn-panel-action";
    if (typeof document !== "undefined") requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector);
      target?.focus({preventScroll: true});
    });
  };

  /**
   * The battle report is public state: every client raises the same dialog and
   * remembers only the id it closed. It waits while this seat owes a decision or
   * card choice (two blockers would fight for the keyboard); a live battle hides it.
   */
  const battleReport = G.battleReport ?? null;
  const [dismissedBattleReport, setDismissedBattleReport] = React.useState<string | null>(null);
  // On History the report holds (see `readingHistory` below the shell's state):
  // the reader closed nothing, so it raises once they leave the page.
  const battleReportOpen = !review && battleReport !== null &&
    battleReport.id !== dismissedBattleReport &&
    isCurrentSeat &&
    G.battle === null &&
    !decisionModalOpen &&
    !desktopSpaceDecision &&
    !choiceModalOpen &&
    !core.readingHistory;

  /**
   * H-FR-5 The City of Light's roll, reported like the battle result (public state,
   * one copy per seat, dismissed by id) and queued behind the same blockers.
   */
  const cityOfLightReport = G.cityOfLightReport ?? null;
  const [dismissedCityOfLightReport, setDismissedCityOfLightReport] = React.useState<string | null>(null);
  const canShowRollReport = !review && isCurrentSeat && G.battle === null && G.result === null &&
    !decisionModalOpen && !desktopSpaceDecision && !choiceModalOpen && !battleReportOpen && !core.readingHistory;
  const cityOfLightReportOpen = canShowRollReport && cityOfLightReport !== null &&
    cityOfLightReport.id !== dismissedCityOfLightReport;

  /** 22.1/22.3.1: the Italy table's narrative result, queued behind the other reports. */
  const italyTableReport = G.italyTableReport ?? null;
  const [dismissedItalyTableReport, setDismissedItalyTableReport] = React.useState<string | null>(null);
  const italyTableReportOpen = canShowRollReport && !cityOfLightReportOpen && italyTableReport !== null &&
    italyTableReport.id !== dismissedItalyTableReport;

  const canShowNextReport = canShowRollReport && !cityOfLightReportOpen && !italyTableReportOpen && !publicPower;
  const [dismissedPacification, setDismissedPacification] = React.useState<string | null>(null);
  const pacificationReport = canShowNextReport && G.pacificationReport?.id !== dismissedPacification
    ? G.pacificationReport : null;

  const [dismissedIndustryTurn, setDismissedIndustryTurn] = React.useState<number | null>(null);
  const endingTurn = G.endPhase ? G.turn : Number(G.flags.turnEnded);
  const industryResults = G.phase === "end" && endingTurn !== dismissedIndustryTurn &&
    canShowNextReport && !pacificationReport
    ? G.log.filter(entry => entry.turn === endingTurn && entry.key === "industrializationResolved")
    : [];

  /**
   * Rule 8.6: the public MPIT / Alliance Resolution result, queued behind the
   * other reports.  Not tied to the end phase, so dismissing it is the only way
   * to clear it once the turn advances.
   */
  const allianceReport = G.allianceReport ?? null;
  const [dismissedAllianceReport, setDismissedAllianceReport] = React.useState<string | null>(null);
  const allianceReportOpen = canShowNextReport && !pacificationReport && industryResults.length === 0 &&
    allianceReport !== null && allianceReport.id !== dismissedAllianceReport;

  /**
   * The four bought-or-lost rolls (AU citizenship, God Save the Tsar, the
   * Italy–Ottoman war, GW #2's Italy entry) raise a dialog instead of a toast.
   * It queues behind every report above and the required decision, and the
   * reading preference holds it the same way.  Like the battle report, it is
   * raised until dismissed by id, so a reload does not swallow a paid roll.
   */
  const rollModal = useRollNoticeModal(
    G.log,
    isCurrentSeat ? viewer : null,
    canShowNextReport && !pacificationReport && industryResults.length === 0 && !allianceReportOpen,
    !isBotViewer,
  );

  /**
   * The optional prep discard is skippable, so it stays one line atop the Actions
   * page; with a decision owning the Orders body it falls back to that slot.
   */
  const actionsTopSlot = choiceKinds.optional
    ? <HandChoices {...choicesProps}/>
    : null;

  const [showUnavailableMenu, setShowUnavailableMenu] = React.useState<boolean>(() => readShowUnavailable());
  const setUnavailablePreference = (open: boolean) => {
    setShowUnavailableMenu(open);
    writeShowUnavailable(open);
  };

  // The phone's one bottom sheet: Orders / Hand / Panel / Log / War. Hand is
  // private to the current seat; the player panel is public (a spectator reads
  // its six-power overview); War is always offered while declarations happen.
  // Two glyphs each: the printed text stays under the icon, so the bar still
  // reads as words at 320 px while the icon column makes the target obvious.
  const mobileTabs: MobileDockTab[] = [
    {
      key: "orders",
      label: decisionOwed ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
      icon: decisionOwed ? "seal-decision" : "arrow-right",
      badge: pending !== null && viewer !== null && pending.power === viewer ? "!" : undefined,
    },
    ...(privateSeat ? [{key: "hand" as MobileTab, label: bi(locale, "Hand", "手牌"), icon: "cards" as const}] : []),
    {key: "panel" as MobileTab, label: bi(locale, "Panel", "面板"), icon: "star"},
    {key: "log", label: bi(locale, "Log", "记录"), icon: "log"},
    {
      key: "war" as MobileTab,
      label: bi(locale, "War", "战局"),
      icon: "crossed-sabres",
      badge: war.war
        ? <Icon name="crossed-sabres" size={14}/>
        : war.declarationWaiting ? "!" : undefined,
    },
  ];
  // A hotseat switch can turn the seat into a spectator and the hand is private;
  // the dock falls back to Orders. A desktop has no Hand page at all (the hand is
  // the bottom bar), so its remembered page falls back to Orders too: the rail's
  // tablist would otherwise have no entry to mark active. Tracks is a desktop page
  // only (the phone opens the same panel as a sheet over the map), so a page left
  // there when the viewport shrinks falls back the same way.
  const activeMobileTab: MobileTab = mobileTab === "hand" && (!privateSeat || !isPhone) ? "orders"
    : mobileTab === "tracks" && isPhone ? "orders" : mobileTab;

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
    else setPlayerPanelOpen(true);
  };
  /**
   * The panel's two bodies are two rail pages on the desktop: "Powers" is the
   * six-power overview, "My panel" the seat's own display. Opening either pins
   * its tab and raises the panel; pressing the one already in front folds it.
   */
  const powersOpen = playerPanelOpen && playerPanelTabResolved === "powers";
  const myPanelOpen = playerPanelOpen && playerPanelTabResolved === "mat";
  const togglePowers = () => {
    if (powersOpen) closePlayerPanel();
    else {
      setPlayerPanelTab("powers");
      setPlayerPanelOpen(true);
    }
  };
  const toggleMyPanel = () => {
    if (myPanelOpen) closePlayerPanel();
    else {
      setPlayerPanelTab("mat");
      setPlayerPanelOpen(true);
    }
  };
  const openPlayerChart = React.useCallback((anchor: string) => {
    const chart = playerPanelChart(anchor, locale);
    if (chart !== null) setPlayerLightbox(chart);
    else setRefAnchor(anchor);
  }, [locale, setRefAnchor]);
  // 12.2 / 22.5: the off-map recruits, printed beside the mat's reserve figure.
  // The mat is presentation only, so the rows are built here and handed in.
  const matReserveRows = useSpacelessActions({
    G, viewer, phase, cp: cpBudget(), canAct, me, moves, doAction,
    polishReserveDecision: orders.polishReserveDecision, locale,
  });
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
      reserveAction={<SpacelessActions locale={locale} rows={matReserveRows} testIdPrefix="ie-mat-" compact/>}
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
      deferReading={core.deferReading}
      setDeferReading={core.setDeferReading}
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

  // Entering the mode folds the archive; exiting restores the archive state the
  // reader had, rather than opening it unconditionally (the archive now rests
  // closed, so a fixed `true` would hand them back a different shell).
  const panelBeforeFullscreen = React.useRef(panelOpen);
  const toggleMapFullscreen = React.useCallback(() => {
    if (mapFullscreen) setPanelOpen(panelBeforeFullscreen.current);
    else {
      panelBeforeFullscreen.current = panelOpen;
      setPanelOpen(false);
    }
    setTrayOpen(false);
    setTrayExpanded(false);
    setMapFullscreen(!mapFullscreen);
  }, [mapFullscreen, panelOpen, setMapFullscreen, setTrayExpanded, setTrayOpen, setPanelOpen]);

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
        if ((!isPhone && panelOpen) || playerPanelOpen || refAnchor !== null || chooser !== null) return;
        if (targeting !== null) return;
        // The bottom hand bar takes the key first: one `Esc` folds it, a second
        // leaves the mode. A phone's sheet is its dock, whose `Esc` contract is
        // the exit.
        if (!isPhone && trayOpen) {
          event.preventDefault();
          setTrayOpen(false);
          return;
        }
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
    panelOpen, playerPanelOpen, refAnchor, chooser, targeting, isPhone, trayOpen, setTrayOpen,
  ]);

  // Esc folds the bottom hand bar outside full screen (inside it the handler
  // above owns the key). A reference, a chooser, a targeting flow, the player
  // panel or a blocker dialog takes the key before the bar does; the bar is
  // under the table, so closing it must not also fold the archive on one press.
  React.useEffect(() => {
    if (isPhone || !trayOpen || mapFullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape" || choiceModalOpen || decisionModalOpen) return;
      if (refAnchor !== null || chooser !== null || targeting !== null || playerPanelOpen) return;
      event.preventDefault();
      setTrayOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isPhone, trayOpen, mapFullscreen, setTrayOpen, choiceModalOpen, decisionModalOpen,
    refAnchor, chooser, targeting, playerPanelOpen,
  ]);

  // Esc closes the open left drawer, Orders first and then the hand. The
  // full-screen handler above owns the key while it can act (it closes either
  // drawer itself and leaves the mode on the next press); a reference, a chooser,
  // a targeting flow or a blocker dialog takes the key before the drawers do.
  React.useEffect(() => {
    if (isPhone || !panelOpen || !mapFullscreen || playerPanelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape" || choiceModalOpen || decisionModalOpen) return;
      if (refAnchor !== null || chooser !== null || targeting !== null) return;
      setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPhone, panelOpen, mapFullscreen, playerPanelOpen, setPanelOpen, choiceModalOpen, decisionModalOpen, refAnchor, chooser, targeting]);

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
  // The closed archive leaves a book spine: the last page's icon, the seat's
  // code and its four figures, and the chevron that reopens that page.  The
  // spine repeats no prose, so the map keeps the width instead.
  const spineOrdersTab = resolveOrdersTab(orders.ordersTab, orders.navalVisible, orders.dealsVisible);
  const archiveIcon: IconName = activeMobileTab === "war" ? "crossed-sabres"
    : activeMobileTab === "tracks" ? "chart"
      : activeMobileTab === "log" ? "log"
        : activeMobileTab === "orders"
          ? spineOrdersTab === "space" ? "crosshair"
            : spineOrdersTab === "deals" ? "deals"
              : spineOrdersTab === "naval" ? "anchor" : "arrow-right"
          : "arrow-right";
  const archivePageLabel = activeMobileTab === "war" ? bi(locale, "War", "战局")
    : activeMobileTab === "tracks" ? bi(locale, "Tracks", "轨道")
      : activeMobileTab === "log" ? bi(locale, "Log", "记录")
        : activeMobileTab === "orders"
          ? spineOrdersTab === "space" ? bi(locale, "Space", "地区")
            : spineOrdersTab === "deals" ? bi(locale, "Deals", "谈判")
              : spineOrdersTab === "naval" ? bi(locale, "Naval", "海军")
                : bi(locale, "Orders", "行动")
          : bi(locale, "Orders", "行动");
  const archiveSpineStats = (
    <span className="ie-archive-spine-stats" data-testid="ie-archive-spine-stats">
      {([
        // The 44 px column fits the Chinese labels; English uses the compact
        // labels the game already prints and keeps the long word in `title`.
        [bi(locale, "VP", "VP"), bi(locale, "Victory points", "胜利点"), figures.vp],
        [bi(locale, "Stab.", "稳定"), bi(locale, "Stability", "稳定"), figures.stability],
        [bi(locale, "MP", "人力"), bi(locale, "Manpower", "人力"), figures.manpower],
        [bi(locale, "Ind.", "工业"), bi(locale, "Industry", "工业"), figures.industry],
      ] as const).map(([label, full, value]) => (
        <span key={label} className="ie-archive-spine-stat" title={full}>
          <em>{label}</em>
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
          <Icon name="bot" size={14}/> {seatPowerName(t, viewer, locale, auFormedForState(G))} — {t.botSeatBadge} · {t.botProfileLabel} {botProfileLabel(botProfileOf(G), locale)} · {t.botDifficultyLabel} {botDifficultyLabel(botDifficultyOf(G), locale)} · {t.seatBotHint}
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
      {/* Below 1280 px the strip drops the masthead; this is where the title
          goes instead, so the board never loses its name. */}
      <div className="ie-menu-masthead" data-testid="ie-menu-title">
        <strong>{t.title}</strong>
        <span>{t.subtitle}</span>
      </div>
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
      {/* The six seats, on both shells: the desktop board's bottom row is now the
          hand bar, so the strip that used to sit there lives here. A choice closes
          the menu (like every reference row) before the seat switches or the public
          card opens. */}
      <div className="ie-map-menu-section" data-testid="ie-menu-seats">
        <span className="ie-map-menu-title">{bi(locale, "Seats", "席位")}</span>
        {/* The strip is its own tablist (one tab stop), so it is not wrapped in a
            chip row: the two-column grid fills the section's width. */}
        <SeatStrip seats={seats}
          onSelect={(power) => { close(); (seatUi.onSwitchSeat ?? setPublicPower)(power); }}
          locale={locale} auFormed={auFormedForState(G)} figures={G.powers} acting={seatActive} bots={botSeats}
          responsible={warOwnsSeat ? seatActive : null} responsibleTask={responsibleTask}/>
      </div>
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
  // 8.0's marker is a 12.1 peacetime action: the engine refuses it in a war or
  // Great War phase (15.2 / 27.5), so every matrix face must say why, not log it.
  const mpitLockedReason = bi(locale,
    "Influence markers are placed in the action phase only (8.0); wartime and Great War impulses use their own action lists.",
    "影响力标记只能在行动阶段放置（8.0）；战时与大战行动轮使用各自的行动列表。");
  /**
   * 8.0's matrix beside the printed Alliance Track, built once and handed to
   * whichever host is showing: the archive's Tracks page on a desktop, the map's
   * sheet on a phone. One body, one 1 CP gate and one confirmation preference, so
   * the two never drift apart. The rail page takes no `onClose` — the archive
   * column closes itself.
   */
  const tracksPanel = (onClose?: () => void) => (
    <TracksPanel
      G={G}
      locale={locale}
      t={t}
      viewer={viewer}
      auFormed={auFormedForState(G)}
      onClose={onClose}
      mpit={{
        G, canAct: canAct && phase === "action", viewer, me, cpBudget, canSpend,
        locale, t, doAction, moves, confirmActions,
        lockedReason: canAct && phase !== "action" ? mpitLockedReason : undefined,
      }}
    />
  );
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
  const openLog = () => openPage("log");
  /**
   * The log line a notice jumped to: marked and scrolled into view in the Log
   * tab, then dropped after a beat so the highlight does not outlive the visit.
   * Presentation only — the notice itself still carries the sentence.
   */
  const [focusLogEntry, setFocusLogEntry] = React.useState<number | null>(null);
  // The mark is for the visit it opened, not a lasting badge: once the reader
  // has moved on (or a newer notice arrives) the line returns to normal.
  React.useEffect(() => {
    if (focusLogEntry === null) return;
    const timer = setTimeout(() => setFocusLogEntry(null), 9000);
    return () => clearTimeout(timer);
  }, [focusLogEntry]);
  const logAction = toastLogAction(toast, locale);
  // `openLog` already brings the page up for this shell (the phone's sheet, the
  // desktop's archive column), so the jump only marks the line first.
  const jumpToLogEntry = React.useCallback((id: number) => {
    setFocusLogEntry(id);
    openLog();
  }, [openLog]);
  const hud = mapFullscreen && (isPhone || !panelOpen) ? (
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
      } : undefined}
      hand={!isPhone && privateSeat ? {
        label: t.hand,
        count: hand.hand.length,
        showCount: !G.gw?.active,
        open: trayOpen,
        // A decision is answered in its own dialog; raising the hand under it
        // would be a dead click.
        disabled: decisionOwed,
        disabledTitle: bi(locale,
          "Answer the decision first — the hand opens afterwards",
          "请先作答决策——之后即可展开手牌"),
        onToggle: () => setTrayOpen(!trayOpen),
      } : undefined}
      onExit={toggleMapFullscreen}
    />
  ) : undefined;

  const destination = step.shortcut?.to;
  const pageVisible = isPhone ? trayOpen : panelOpen;
  // The hand's body is up when the phone's dock sits on its Hand tab, or when the
  // desktop's own bottom bar is open (which never needs the archive column).
  const handVisible = isPhone ? trayOpen && activeMobileTab === "hand" : trayOpen;
  const targetOpen = choiceModalOpen || decisionModalOpen ||
    (desktopSpaceDecision && pageVisible && activeMobileTab === "orders") ||
    (destination === "hand" && handVisible) ||
    (pageVisible && (
      destination === "war" && activeMobileTab === "war" ||
      activeMobileTab === "orders" && (destination === "report" ||
        destination === "orders" && orders.ordersTab === "actions" ||
        destination === "deals" && orders.ordersTab === "deals")
    ));
  // The war stage's advance buttons for the War page (23.0): the same phase actions
  // the fixed guide renders, minus the ones it already prints for this reader at this
  // moment, so the page never duplicates a button that is on screen. The copy keeps the
  // existing test ids (ie-war-*, ie-gw-*), so the page's controls stay addressable.
  const guideActions = targetOpen
    ? core.phaseActions.filter(action => action.key !== "chooseHomeCard")
    : core.phaseActions;
  const guidePrimary = step.primary ?? (targetOpen ? guideActions.find(action =>
    action.key === "finishNegotiation" || action.key === "endGwPlanning") : undefined);
  const guideShownKeys = new Set(guideActions.map(action => action.key));
  if (guidePrimary !== undefined) guideShownKeys.add(guidePrimary.key);
  const warPageActions = core.phaseActions.filter(action => !guideShownKeys.has(action.key) &&
    (action.testId?.startsWith("ie-war-") === true ||
      action.testId === "ie-gw-start-dock" || action.testId === "ie-gw-pass-dock" || action.testId === "ie-gw-end-dock"));
  const nextBar = <TurnGuide key={`${viewer}-${G.turn}-${phase}-${step.status}-${pending?.id}-${step.actor}`}
    core={core} step={step} navigate={navigate} targetOpen={targetOpen}/>;
  // Desktop hotseat's always-on seat switcher: six compact buttons beside the
  // acting-power chip so a hotseat hand-off is one click, not ☰ → grid → click.
  // Its own test ids keep `local.tsx`'s focus lookup and `getByRole("tab")`
  // locators pointed at the menu strip alone.
  const switchSeat = seatUi.onSwitchSeat;
  const seatBar = !isPhone && switchSeat !== undefined ? (
    <div className="ie-seat-top" data-testid="ie-seat-strip-top" role="group" aria-label={bi(locale, "Switch seat", "切换席位")}>
      <div className="ie-seat-top-grid">
        {seats.map((seat) => {
          const name = seatPowerName(t, seat.power, locale, auFormedForState(G));
          const hint = `${seat.label}${seat.current ? "" : bi(locale, " · shortcut", " · 快捷键")} ${seat.index + 1}`;
          return (
            <button
              key={seat.power}
              type="button"
              className={`ie-seat-top-btn ie-seat-top-${seat.state}`}
              data-testid={`ie-seat-top-${seat.power}`}
              data-state={seat.state}
              aria-pressed={seat.current}
              aria-label={`P${seat.index + 1} · ${name} · ${hint}`}
              title={`P${seat.index + 1} · ${name} — ${hint}`}
              onClick={() => switchSeat(seat.power)}
            >
              <i className="ie-seat-top-swatch" style={{"--seat-color": `var(--ie-power-${seat.power.toLowerCase()})`} as React.CSSProperties} aria-hidden="true"/>
              {seat.power}
              <span className="ie-seat-top-dot" aria-hidden="true">{seat.state === "decide" ? "!" : seat.state === "bot" ? "•" : seat.state === "eliminated" ? "×" : "·"}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="ie-seat-top-cycle"
        data-testid="ie-seat-cycle-top"
        title={bi(locale, "Switch to the next seat (] / [)", "切换到下一席（] / [）")}
        onClick={() => {
          const current = seats.findIndex(seat => seat.current);
          const next = seats[(current + 1) % seats.length];
          if (next !== undefined) switchSeat(next.power);
        }}
      >
        {seats[(Math.max(0, seats.findIndex(seat => seat.current)) + 1) % seats.length]?.power ?? ""} ›
      </button>
    </div>
  ) : undefined;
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
        seatBar={seatBar}
        onOpenReference={(anchor) => setRefAnchor(anchor)}
        fullscreen={{on: mapFullscreen, onToggle: toggleMapFullscreen}}
      />
      <div className="ie-table" data-lifting={targeting?.dragging || undefined}
        data-orders-open={panelOpen && !isPhone}
        data-player-panel={!isPhone && playerPanelOpen ? "true" : "false"}>
        {!isPhone && <DesktopNav
          orders={orders}
          page={activeMobileTab}
          open={panelOpen && !playerPanelOpen}
          decision={decisionOwed}
          ownDecision={pending !== null && viewer !== null && pending.power === viewer}
          declarationWaiting={war.declarationWaiting}
          powersOpen={powersOpen}
          onTogglePowers={togglePowers}
          myPanelOpen={myPanelOpen}
          onToggleMyPanel={toggleMyPanel}
          hasSeat={viewer !== null}
          onOpen={openPage}
          onCollapse={() => setPanelOpen(false)}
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
                if (!isPhone && activeMobileTab !== "war") openOrders();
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
            // the tracks page's matrix: same phase gate, 1 CP, confirm
            // preference and refusal toast.
            mpit={{
              canPlace: canAct && phase === "action",
              canAfford: canSpend(1),
              reason: canAct && phase !== "action"
                ? mpitLockedReason
                : undefined,
              place: (power, track) => doAction(() => moves.placeMpit(power, track), {label: t.placeMpit}),
            }}
            // 8.0 and the printed Alliance Track: a phone opens them as a sheet
            // over the map (the dock has no seventh tab), a desktop as a page of
            // the archive. The sheet's phase gate is the engine's (12.1 peacetime
            // action only) and it stays mounted so an armed confirmation survives
            // a close.
            renderTracks={isPhone ? (close) => tracksPanel(close) : undefined}
            onOpenTracks={() => (activeMobileTab === "tracks" && panelOpen ? setPanelOpen(false) : openPage("tracks"))}
            tracksSelected={activeMobileTab === "tracks" && panelOpen}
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
            // The desktop hand floats over the map instead of taking a row from
            // the table, and it draws no tray header: folded, it is a small
            // stack of card backs in the map's bottom-right (`ie-tray-toggle`
            // opens it); open, the fan strip rises from the map's bottom edge
            // with a close chip in its corner (`ie-tray-toggle` folds it). The
            // card panel stays mounted under the fold, so a hand reopened keeps
            // the card it had open.
            overlay={!isPhone && privateSeat ? (
              <div className="ie-hand-overlay" data-testid="ie-hand-bar" data-open={trayOpen ? "true" : "false"}>
                <div className="ie-hand-surface">
                  <HandRegion key={viewer} {...hand} locale={locale} t={t} confirmActions={confirmActions} fan bare
                    inert={!trayOpen}/>
                </div>
                {/* One toggle for both states, so a fold never drops the focus:
                    open it reads as the close chip in the strip's corner, folded
                    as the stack of card backs at the map's bottom-right. */}
                <button
                  type="button"
                  className={`ie-hand-toggle${trayOpen ? " ie-hand-close" : " ie-hand-stack"}`}
                  data-testid="ie-tray-toggle"
                  aria-expanded={trayOpen ? "true" : "false"}
                  aria-controls="ie-hand-tray"
                  aria-label={trayOpen
                    ? bi(locale, "Fold the hand", "收起手牌")
                    : bi(locale, `Open the hand (${hand.hand.length} cards)`,
                      `展开手牌（${hand.hand.length} 张）`)}
                  title={trayOpen
                    ? bi(locale, "Fold the hand (Esc)", "收起手牌（Esc）")
                    : bi(locale, "Open the hand", "展开手牌")}
                  onClick={() => setTrayOpen(!trayOpen)}
                >
                  {trayOpen ? <Icon name="close" size={14}/> : (
                    <>
                      <span className="ie-hand-stack-backs" aria-hidden="true"/>
                      {!G.gw?.active && (
                        <span className="ie-hand-stack-count" data-testid="ie-hand-stack-count">{hand.hand.length}</span>
                      )}
                    </>
                  )}
                </button>
              </div>
            ) : undefined}
          />
        </div>
        {/* The phone's next-step guide lives between the map and the sheet: it is
            the one action the reader presses most, so it sits in the thumb zone
            instead of above the map. The desktop keeps its floating guide. */}
        {isPhone && nextBar}

        {/* The desktop player panel and the archive share the right column: while
            the panel is open the archive is hidden and the map gives up its column.
            It stays mounted (hidden while closed) so its bodies keep their scroll. */}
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

        <MobileDock
          open={trayOpen}
          expanded={trayExpanded}
          tab={activeMobileTab}
          tabs={mobileTabs}
          decision={decisionOwed}
          locale={locale}
          onTab={(key) => setMobileTab(key)}
          onToggleOpen={() => {
            setTrayOpen(!trayOpen);
            setTrayExpanded(false);
          }}
          onToggleExpanded={() => setTrayExpanded((value) => !value)}
          phone={isPhone}
          // The same two setters the buttons write: a drag is another way to
          // reach closed / half / full, never a second state.
          onSheetPosition={(position) => {
            setTrayOpen(position !== "closed");
            setTrayExpanded(position === "full");
          }}
        >
          <div className="ie-turn-slot" data-open={panelOpen || isPhone}>
            {!isPhone && !panelOpen && (
              <button type="button" className="ie-archive-spine" data-testid="ie-archive-spine"
                aria-expanded="false" aria-controls="ie-archive-body"
                aria-label={bi(locale, `Open the archive · ${archivePageLabel}`, `展开档案栏 · ${archivePageLabel}`)}
                title={bi(locale, "Open the archive", "展开档案栏")}
                onClick={() => setPanelOpen(true)}>
                <span className="ie-archive-spine-page" aria-hidden="true"><Icon name={archiveIcon} size={20}/></span>
                <span className="ie-archive-spine-code"
                  style={{"--ie-country-color": `var(--ie-power-${country.toLowerCase()})`} as React.CSSProperties}
                  aria-hidden="true">
                  <i className={`ie-power-pip ie-power-pip-${country.toLowerCase()}`}/>{country}
                </span>
                {archiveSpineStats}
                <span className="ie-archive-spine-title" aria-hidden="true">
                  {bi(locale, "Archive", "档案")}
                </span>
                <span className="ie-archive-spine-open" aria-hidden="true"><Icon name="chevron-left" size={16}/></span>
              </button>
            )}
            <div className="ie-archive-body" id="ie-archive-body" inert={!isPhone && !panelOpen}>
              {!isPhone && <>
                <div
                  className="ie-archive-heading"
                  style={{"--ie-country-color": `var(--ie-power-${country.toLowerCase()})`} as React.CSSProperties}
                >
                  <button type="button" className="ie-country-summary" data-testid="ie-country-summary"
                    title={bi(locale, "Open my display and the six-power overview", "打开我的面板与六国总览")}
                    onClick={() => privateSeat ? setPlayerPanelOpen(true) : setPublicPower(country)}>
                    <strong>
                      <i className={`ie-power-pip ie-power-pip-${country.toLowerCase()}`}/>
                      <span>{seatPowerName(t, country, locale, auFormedForState(G))}</span>
                      <span className="ie-country-summary-open" aria-hidden="true">
                        {bi(locale, "Overview", "总览")}
                      </span>
                    </strong>
                    {commandStats}
                  </button>
                  <button type="button" className="ie-panel-close" data-testid="ie-panel-close"
                    aria-label={bi(locale, "Collapse archive", "收起档案栏")} onClick={() => setPanelOpen(false)}>
                    <Icon name="close" size={16}/>
                  </button>
                </div>
                {panelOpen && nextBar}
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
            activeTab={activeMobileTab === "orders" ? "action" : activeMobileTab}
            onTabChange={(tab) => setMobileTab(tab === "action" ? "orders" : tab as MobileTab)}
            tabs={{
              // The phone's Panel body: the panel's two views switch inside the
              // one sheet; the switcher stays pinned above the single scroller.
              panel: isPhone && (
                <div className="ie-player-phone" data-testid="ie-player-phone">
                  {playerPanelSwitch}
                  {playerPanelBody}
                </div>
              ),
              // Phone only: the desktop hand is the board's bottom bar, not an
              // archive page, so the dock's Hand tab is the one other host.
              hand: isPhone && privateSeat && (
                <HandRegion key={viewer} {...hand} locale={locale} t={t} open expanded={false}
                  confirmActions={confirmActions}/>
              ),
              action: (
                <>
                  {/* While another seat's decision, a battle or the result owns
                      this body, a required card choice falls back to the inline
                      form here (two modals would clash). A decision *this* seat
                      owes is itself a dialog: the card choice waits behind it. */}
                  {showInlineDecision && choiceKinds.required ? <HandChoices {...choicesProps}/> : null}
                  {showInlineDecision && (
                    <PendingPanel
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
                      matchID={matchID}
                      doAction={doAction}
                      confirmActions={confirmActions}
                      moves={moves}
                      dock
                    />
                  )}
                  {!showInlineDecision ? (
                    <OrdersRegion
                      {...orders}
                      // The Orders pages are a tab row at the page's own head on
                      // both shells; the rail only chooses the top-level page.
                      externalNav={false}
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
                      // The War page's own force and destination pickers: the same map
                      // interaction state, so a march or a battle is two clicks here.
                      targeting={interaction.targeting}
                      submitTargeting={interaction.submitTargeting}
                      onSelect={interaction.onSelect}
                      selectToken={interaction.selectToken}
                    />
                  }
                />
              ),
              // The Alliance Track and the MPIT matrix as a page of the archive,
              // beside Orders, War and the Log. A phone has no tab for it (six
              // 44 px tabs are already the bar), so the page exists on a desktop
              // only and the phone keeps the map's sheet.
              tracks: isPhone ? undefined : tracksPanel(),
              log: (
                <LogRegion key={`log-${locale}`} G={G} locale={locale} t={t} mode={cardFaceMode}
                  matchID={matchID} credentials={credentials} playerID={playerID} online={isMultiplayer}
                  focusEntryId={focusLogEntry}/>
              ),
            }}
          />
            </div>
          </div>
        </MobileDock>
        {!isPhone && !panelOpen && nextBar}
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

      {/* The seat's own hand floats over the map (see `overlay` above); a
          spectator or a bot seat has none, so `ie-private-info` speaks for the
          spectator instead. */}
      {publicPower && !decisionModalOpen && !choiceModalOpen && !review && !battleReportOpen && (
        <Modal open dismissible locale={locale} testId="ie-public-country" onClose={() => setPublicPower(null)}
          title={seatPowerName(t, publicPower, locale, auFormedForState(G))}>
          <dl className="ie-public-figures">
            <dt>VP</dt><dd>{G.powers[publicPower].vp}</dd>
            <dt>{bi(locale, "Stability", "稳定度")}</dt><dd>{G.powers[publicPower].stability}</dd>
            <dt>{bi(locale, "Industry", "工业")}</dt><dd>{G.powers[publicPower].industry}</dd>
            <dt>{bi(locale, "Manpower", "人力")}</dt><dd>{G.powers[publicPower].manpower}</dd>
          </dl>
        </Modal>
      )}

      {/* The card choices, as dialogs: outside the table so they cover the board,
          and never mounted for a seat the reader is not looking at. The home card
          is a blocker opened from the dock — 9.1's negotiation table is closed by
          then, so the pick is the only step left and may not be put off. The Goal
          pick stays dismissible and keeps the first Goal when it is closed. */}
      <CardChoiceModal
        open={choiceModalOpen}
        dismissible={goalModalOpen}
        locale={locale}
        title={choiceModalTitle}
        requiredLabel={goalModalOpen
          ? undefined
          : bi(locale, "Choose a home card to continue.", "必须选择本国牌才能继续。")}
        continueLabel={goalModalOpen
          ? bi(locale, "Continue with the first Goal", "继续（保留第一张目标）")
          : undefined}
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

      {/* The finished battle's public report: every seat gets its own copy, so
          dismissing one leaves the other seats' copies (and a hotseat switch)
          untouched. */}
      {review && isCurrentSeat && <SettlementPanel key={review.id} review={review} locale={locale} viewer={viewer}
        moves={moves} t={t} auFormed={auFormedForState(G)} switchSeat={seatUi.onSwitchSeat}/>}
      <BattleResultModal
        report={battleReport}
        open={battleReportOpen}
        locale={locale}
        t={t}
        auFormed={auFormedForState(G)}
        onClose={() => {
          if (battleReport !== null) setDismissedBattleReport(battleReport.id);
        }}
      />

      {/* H-FR-5 The City of Light's public roll report, raised the same way. */}
      <CityOfLightResultModal
        report={cityOfLightReport}
        open={cityOfLightReportOpen}
        locale={locale}
        t={t}
        onClose={() => {
          if (cityOfLightReport !== null) setDismissedCityOfLightReport(cityOfLightReport.id);
        }}
      />

      {/* 22.1/22.3.1: the Italy table's public, dismissible result. */}
      <ItalyTableResultModal
        report={italyTableReport}
        open={italyTableReportOpen}
        locale={locale}
        t={t}
        onClose={() => {
          if (italyTableReport !== null) setDismissedItalyTableReport(italyTableReport.id);
        }}
      />

      {pacificationReport && (
        <PacificationResultModal
          report={pacificationReport}
          locale={locale}
          t={t}
          auFormed={auFormedForState(G)}
          onClose={() => setDismissedPacification(pacificationReport.id)}
        />
      )}

      {industryResults.length > 0 && (
        <IndustrializationResultModal
          entries={industryResults}
          locale={locale}
          onClose={() => setDismissedIndustryTurn(endingTurn)}
        />
      )}

      {/* Rule 8.6: the MPIT / Alliance Resolution result, public and dismissible. */}
      <AllianceResolutionResultModal
        report={allianceReport}
        open={allianceReportOpen}
        locale={locale}
        t={t}
        auFormed={auFormedForState(G)}
        onClose={() => {
          if (allianceReport !== null) setDismissedAllianceReport(allianceReport.id);
        }}
      />

      {/* The bought-or-lost rolls (33.4.1, God Save the Tsar, 22.3.1, GW #2):
          a report the seat can read and dismiss, never a silent log line. */}
      {rollModal.entry !== null && (
        <RollNoticeModal entry={rollModal.entry} locale={locale} onClose={rollModal.dismiss}/>
      )}

      {/* A refused move is explained here: the engine answers a bare
          INVALID_MOVE, so the board says what it tried and why it is not allowed,
          without stealing focus or blocking the map.  A notice that quotes a
          log line (a roll, a random discard) offers to open that line instead. */}
      <Toast
        toast={toast}
        locale={locale}
        onDismiss={dismissToast}
        action={logAction === null ? undefined : {
          label: logAction.label,
          onClick: () => jumpToLogEntry(logAction.logEntryId),
        }}
      />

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
export const LogRegion = ({G, locale, t, mode, matchID, credentials, playerID, online, focusEntryId = null}: {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: T;
  mode?: CardFaceMode;
  matchID?: string;
  credentials?: string;
  playerID: string | null;
  online: boolean;
  /** The line to mark and scroll to (see `LogList.focusEntryId`). */
  focusEntryId?: number | null;
}) => {
  // A view carries only its newest log entries; the server keeps the rest for
  // the on-demand fetch below (`engine/privacy.ts#LOG_TAIL`).
  const [earlier, setEarlier] = React.useState<{match: string; entries: LogEntry[]} | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // A seat switch or a new match starts from the view's own tail again.
  React.useEffect(() => {
    setEarlier(null);
    setError(null);
    setLoading(false);
  }, [matchID, playerID]);

  const total = G.logCount ?? G.log.length;
  const fetched = earlier !== null && earlier.match === `${matchID}|${playerID}` ? earlier.entries : null;
  const entries = fetched ?? G.log;
  // A local (hotseat/solo) board has the whole log in the view and no server to
  // ask, so the control only appears on an online match with an older tail.
  const missingHistory = fetched === null && online && matchID !== undefined && total > G.log.length;

  const loadEarlier = () => {
    if (matchID === undefined || loading) return;
    setLoading(true);
    setError(null);
    fetchIELog(`${window.location.protocol}//${window.location.host}`, matchID, playerID, credentials)
      .then((result) => setEarlier({match: `${matchID}|${playerID}`, entries: result.log as LogEntry[]}))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setLoading(false));
  };

  return (
    <section className="ie-log-panel">
      <h3>{t.log}</h3>
      {/* The permanent rules still in force lead the history: a sibling of `.ie-log`,
          which styles every descendant div and would restyle this block. */}
      <RulesInForce G={G} locale={locale} mode={mode}/>
      {missingHistory && (
        <div className="ie-log-earlier">
          <button type="button" className="ie-btn secondary ie-mini" data-testid="ie-log-load-earlier"
            disabled={loading} onClick={loadEarlier}>
            {loading
              ? bi(locale, "Loading history…", "正在载入历史…")
              : bi(locale, `Show all ${total} entries (${total - G.log.length} earlier)`,
                `显示全部 ${total} 条记录（更早的 ${total - G.log.length} 条）`)}
          </button>
          {error !== null && (
            <p className="ie-muted" role="alert" data-testid="ie-log-earlier-error">
              {bi(locale, "Could not load the earlier history. Showing the newest entries.",
                "未能载入更早的历史，仅显示最新记录。")}
            </p>
          )}
        </div>
      )}
      <LogList entries={entries.slice().reverse()} locale={locale} testId="ie-log" mode={mode}
        focusEntryId={focusEntryId}/>
    </section>
  );
};
