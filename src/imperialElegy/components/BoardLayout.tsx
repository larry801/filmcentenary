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
import {ImperialElegyState, Power, SpaceId} from "../types";
import {SPACES} from "../constant/spaces";
import {IEBadge, IESurface} from "./theme";
import {bi, PHASE_LABEL} from "./boardHelpers";
import {LogList} from "./LogList";
import {PhaseActions} from "./PhaseActions";
import type {CardFaceMode} from "./preferences";
import {MapPanel} from "./MapPanel";
import {SpaceActionPopover} from "./SpaceActionPopover";
import {SpaceActionsPanel, SpaceDetailPanel, SpaceUnitPicker} from "./SpacePanel";
import {useSpaceActions} from "./spaceActionModel";
import {OrdersPanel} from "./OrdersPanel";
import {DiplomacyPanel} from "./DiplomacyPanel";
import {PendingPanel} from "./PendingPanel";
import {HandChoices} from "./HandChoices";
import {HandTray} from "./HandTray";
import {TrackStrip} from "./TrackStrip";
import {TurnPanel} from "./TurnPanel";
import {PlayerMat} from "./PlayerMat";
import {ReferenceDrawer} from "./ReferenceDrawer";
import {
  PlayerPanelBody, PlayerPanelTabStrip, playerPanelChart, playerPanelTabs, resolvePlayerPanelTab, type PlayerPanelTabId,
} from "./PlayerPanel";
import {CHARTS, ChartLightbox, type ChartEntry} from "./ChartLightbox";
import {NationalActionsPanel} from "./NationalActionsPanel";
import {AmphibiousPanel, NavalTransportPanel, NavalInterceptPanel} from "./NavalPanel";
import {WarPanel} from "./WarPanel";
import {WarDeclarationPanel} from "./WarDeclarationPanel";
import {MoveConsole} from "./MoveConsole";
import {GreatWarPanel} from "./GreatWarPanel";
import {SeatStrip} from "./SeatStrip";
import {nextStep, type Destination} from "./nextStep";
import {decidingText} from "./i18n";
import {IntentChooser} from "./IntentChooser";
import {TrenchBoard} from "./TrenchBoard";
import {MpitPanel} from "./MpitPanel";
import {CardChoiceModal} from "./CardChoiceModal";
import {DecisionModal} from "./DecisionModal";
import {BattleResultModal} from "./BattleResultModal";
import {CityOfLightResultModal} from "./CityOfLightResultModal";
import {ItalyTableResultModal} from "./ItalyTableResultModal";
import {Toast} from "./Toast";
import {TabletopPanel} from "./TabletopPanel";
import {readShowUnavailable, writeShowUnavailable} from "./preferences";
import {MobileDock, type MobileDockTab} from "./MobileDock";
import {MapHud} from "./MapHud";
import type {MobileTab} from "./modelValues";
import {isReferenceShortcut} from "./referenceShortcut";
import {phaseAnchor} from "./phaseSteps";
import {useDocumentLocale} from "./useDocumentLocale";
import {mobileTabForTurnTab, resolveTurnTab, turnTabForMobileTab, type TurnTab} from "./turnPanelTab";
import {botDifficultyLabel} from "./localSetup";
import {botDifficultyOf, tabletopHostOf} from "../configuration";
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
    <p>{locale === "zh_CN" ? "资产来自 VASSAL 模块 1.1.0-beta.4；卡牌文字以卡面为准，OCR 仅作辅助。威廉二世 #82 与法国目标 #22 为文本重建，详见 docs/imperial-elegy/CORRECTIONS.md。" : "Assets come from VASSAL module 1.1.0-beta.4; card text follows the printed faces and OCR was advisory only. Wilhelm II #82 and French goal #22 are text reconstructions; see docs/imperial-elegy/CORRECTIONS.md."}</p>
  </div>
);

// Turn panel tabs

/**
 * The Orders page: five pages behind one segmented control (actions, detail,
 * MPIT, deals, naval), kept mounted so an armed confirmation, a half-filled naval
 * form and the bots' effects survive a switch; `hidden` is all that changes.
 */
export const OrdersRegion = (props: OrdersSlice & {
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
    homeChoice, setHomeCardDialogOpen,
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
      labels={{
        actions: t.ordersActions,
        space: t.ordersSpace,
        influence: t.ordersInfluence,
        deals: t.ordersDeals,
        naval: t.ordersNaval,
      }}
      active={ordersTab}
      onTab={setOrdersTab}
      navalVisible={navalVisible}
      navalUrgent={interceptVisible}
      dealsVisible={dealsVisible}
      influenceVisible={influenceVisible}
      dealUrgent={pendingDeals.length > 0}
      heading={heading}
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
            onOpenHomeChoice={setHomeCardDialogOpen !== undefined ? () => setHomeCardDialogOpen(true) : undefined}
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

/** War tab: the limited war (when there is one) and the Great War (when there is). */
export const WarRegion = (props: WarSlice & {
  /**
   * The War tab's own move console, built from the Orders slice (movers, selection
   * and CP budget live there) so a wartime player need not switch to Orders.
   */
  moveConsole?: React.ReactNode;
}) => {
  const {
    war, G, viewer, me, active, phase, locale, t, warStatusLabel, warAimLabel, warBelligerents,
    isPrincipal, isBelligerent, eliminated, pending, isActive, warBudgetRows, warDefenderMinors,
    callableAllies, warAllyValue, setWarAlly, callableMinors, warMinorValue, setWarMinor,
    confirmSurrender, setConfirmSurrender, doAction, moves, gw, gwBudgetOrder, gwSlotLabel,
    italyShowing, italyBox, italyBoxLabel, italyHow, gwTransferToValue, setGwTransferTo,
    gwTransferAmountValue, setGwTransferAmount, canGwTransfer, gwSideAllies, canGwReveal,
    gwOrderSide, gwOrderDraftValue, setGwOrderDraft, canGwOrder,
    gwUsTransferTargets, gwUsTransferToValue, setGwUsTransferTo, canGwUsTransfer,
    canGwDraft, canGwDeployHere, forcedGwCard, selected, trenchRows, onSelect, onOpenReference,
    canActionCard, cpBudget, confirmActions, homeCardTitle, moveConsole,
  } = props;
  const viewerCanSeeTrenches = gw !== null && gw !== undefined && gw.active;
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
      {viewerCanSeeTrenches && (
        <TrenchBoard rows={trenchRows} locale={locale} selected={selected} onSelect={onSelect}/>
      )}
      {declaration}
      {/* The movement half of the Orders page, printed here as well: it leads
          the war report, appears once a war or the Great War runs, and never for
          a spectator. */}
      {viewer !== null && !eliminated && (war !== null || (gw !== null && gw !== undefined)) && moveConsole}
      {war && (
        <WarPanel
          war={war} G={G} viewer={viewer} active={active} phase={phase} locale={locale} t={t}
          warStatusLabel={warStatusLabel} warAimLabel={warAimLabel} warBelligerents={warBelligerents}
          isPrincipal={isPrincipal} isBelligerent={isBelligerent} eliminated={eliminated} pending={pending}
          warBudgetRows={warBudgetRows} warDefenderMinors={warDefenderMinors}
          callableAllies={callableAllies} warAllyValue={warAllyValue} setWarAlly={setWarAlly}
          callableMinors={callableMinors} warMinorValue={warMinorValue} setWarMinor={setWarMinor}
          confirmSurrender={confirmSurrender} setConfirmSurrender={setConfirmSurrender}
          doAction={doAction} moves={moves} onOpenReference={onOpenReference}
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
          doAction={doAction} moves={moves} onOpenReference={onOpenReference}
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

const ShellRegion = ({core, interaction, orders, war, hand, reference}: ShellProps) => {
  const {
    G, t, locale, viewer, phase, active, botSeats, pending, battle, phaseActions, canUndo,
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
    panelOpen, setPanelOpen, isBotViewer, canAct,
    railTab, setRailTab,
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
  const decisionOwed = Boolean(pending || battle || G.result);
  const handShown = trayOpen && !decisionOwed && isCurrentSeat;
  const openOrders = React.useCallback(() => {
    setPanelOpen(true);
  }, [setPanelOpen]);
  const toggleOrders = React.useCallback(() => {
    if (panelOpen) {
      setPanelOpen(false);
      return;
    }
    openOrders();
  }, [panelOpen, openOrders, setPanelOpen]);
  const toggleHand = React.useCallback(() => {
    if (handShown) {
      setTrayOpen(false);
      return;
    }
    setTrayOpen(true);
    setTrayExpanded(false);
  }, [handShown, setTrayOpen, setTrayExpanded]);
  // The tab and root language follow the board's own (`index.html` hardcodes
  // `lang="en"`); only the visible seat mounts this layout, so six hotseat clients do not race over `document.title`.
  useDocumentLocale(locale, t.title);
  // Another seat's decision is read-only here and named rather than "waiting".
  const pendingElsewhere = pending !== null && pending.power !== viewer;
  const decidingLabel = pendingElsewhere && pending !== null
    ? decidingText(seatPowerName(t, pending.power, locale, auFormedForState(G)), locale)
    : undefined;

  /**
   * The required card choices are dialogs. The end-step Goal pick raises itself;
   * the home card is opened from `ie-open-home-card` because 9.1 puts negotiation
   * (11.0/11.1) first and raising it as diplomacy opened covered the table; it
   * closes unanswered via `ie-choice-close` / `ie-choice-continue`. Both are limited
   * to the visible seat: `useFocusTrap` focuses on mount, and a hidden seat must
   * never steal the keyboard.
   */
  const goalChoiceOpen = goalChoice;
  const choiceReachable = isCurrentSeat && core.connected;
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
  const showInlineDecision = decisionOwed && !decisionModalOpen;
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

  const {text: nextText, shortcut} = nextStep(core, interaction, war);
  const navigate = (to: Destination) => {
    if (typeof to === "object" && "seat" in to) return seatUi.onSwitchSeat?.(to.seat);
    if (to === "decision") return expandDecision?.();
    if (to === "home") return setHomeCardDialogOpen(true);
    if (to === "goal") return setDismissedGoals(null);
    const tab = to === "hand" ? "hand" : to === "war" ? "war" : "orders";
    if (isPhone) {
      setMobileTab(tab);
      setTrayOpen(true);
      setTrayExpanded(false);
    } else if (tab === "hand") {
      setTrayOpen(true);
    } else if (typeof to === "string") {
      setRailTab(tab === "war" ? "war" : "action");
      openOrders();
    }
    if (to === "orders" || to === "deals") orders.setOrdersTab(to === "orders" ? "actions" : "deals");
    const selector = typeof to === "object" ? `[data-phase-action="${to.phase}"]`
      : to === "hand" ? "#ie-hand-tray"
      : to === "deals" ? "#ie-orders-panel-deals"
      : to === "war" ? "#ie-turn-panel-war" : "#ie-turn-panel-action";
    if (typeof document !== "undefined") requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector);
      target?.focus({preventScroll: true});
      target?.scrollIntoView({block: "nearest", inline: "nearest"});
    });
  };

  /**
   * The battle report is public state: every client raises the same dialog and
   * remembers only the id it closed. It waits while this seat owes a decision or
   * card choice (two blockers would fight for the keyboard); a live battle hides it.
   */
  const battleReport = G.battleReport ?? null;
  const [dismissedBattleReport, setDismissedBattleReport] = React.useState<string | null>(null);
  const battleReportOpen = battleReport !== null &&
    battleReport.id !== dismissedBattleReport &&
    isCurrentSeat &&
    G.battle === null &&
    !decisionModalOpen &&
    !choiceModalOpen;

  /**
   * H-FR-5 The City of Light's roll, reported like the battle result (public state,
   * one copy per seat, dismissed by id) and queued behind the same blockers.
   */
  const cityOfLightReport = G.cityOfLightReport ?? null;
  const [dismissedCityOfLightReport, setDismissedCityOfLightReport] = React.useState<string | null>(null);
  const cityOfLightReportOpen = cityOfLightReport !== null &&
    cityOfLightReport.id !== dismissedCityOfLightReport &&
    isCurrentSeat &&
    G.battle === null &&
    G.result === null &&
    !decisionModalOpen &&
    !choiceModalOpen &&
    !battleReportOpen;

  /** 22.1/22.3.1: the Italy table's narrative result, queued behind the other reports. */
  const italyTableReport = G.italyTableReport ?? null;
  const [dismissedItalyTableReport, setDismissedItalyTableReport] = React.useState<string | null>(null);
  const italyTableReportOpen = italyTableReport !== null &&
    italyTableReport.id !== dismissedItalyTableReport &&
    isCurrentSeat &&
    G.battle === null &&
    G.result === null &&
    !decisionModalOpen &&
    !choiceModalOpen &&
    !battleReportOpen &&
    !cityOfLightReportOpen;

  /**
   * The optional prep discard is skippable, so it stays one line atop the Actions
   * page; with a decision owning the Orders body it falls back to that slot.
   */
  const actionsTopSlot = choiceKinds.optional
    ? <HandChoices {...choicesProps}/>
    : null;

  /**
   * The player panel's lightbox: the mat's printed display and the reserve /
   * projection links open here, over the panel, so closing one returns the reader
   * to exactly the scroll position they left.
   */
  const [playerLightbox, setPlayerLightbox] = React.useState<ChartEntry | null>(null);
  /**
   * A fixed overlay opened from the panel makes the browser drop the panel body's
   * scroll position (no scroll event, no DOM change — Chromium resets the
   * overlaid scroller). The reader's place is the point, so it is captured the
   * moment a chart is asked for and put back when the lightbox shuts.
   */
  const playerScroll = React.useRef<number | null>(null);
  const playerBodyEl = React.useCallback(
    () => (typeof document === "undefined" ? null : document.querySelector<HTMLElement>("#ie-player-body")),
    [],
  );
  const closePlayerLightbox = React.useCallback(() => {
    setPlayerLightbox(null);
    const body = playerBodyEl();
    const saved = playerScroll.current;
    if (body !== null && saved !== null) {
      // After the overlay's own layout pass, so the restore is the last word.
      requestAnimationFrame(() => requestAnimationFrame(() => { body.scrollTop = saved; }));
    }
    playerScroll.current = null;
  }, [playerBodyEl]);

  const [showUnavailableMenu, setShowUnavailableMenu] = React.useState<boolean>(() => readShowUnavailable());
  // Tabletop correction console (online host only; the moves refuse in every
  // other mode/seat, so this is purely the entry point).
  const [tabletopOpen, setTabletopOpen] = React.useState(false);
  const setUnavailablePreference = (open: boolean) => {
    setShowUnavailableMenu(open);
    writeShowUnavailable(open);
  };

  // The phone's one bottom sheet: Orders / Hand / Mat / Log / War. Hand and Mat are
  // for a seated viewer; War is always offered since declarations happen there.
  const mobileTabs: MobileDockTab[] = [
    {
      key: "orders",
      label: decisionOwed ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
      badge: pending !== null && viewer !== null && pending.power === viewer ? "!" : undefined,
    },
    ...(viewer !== null
      ? [{key: "hand" as MobileTab, label: bi(locale, "Hand", "手牌")}]
      : []),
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
  // the dock falls back to Orders, as the turn panel falls back to its Action tab.
  // The player panel stays open for a spectator, showing the public overview only.
  const activeMobileTab: MobileTab = mobileTab === "hand" && viewer === null ? "orders" : mobileTab;
  // The turn panel keeps its own tabs on desktop; on a phone the dock's tab
  // chooses its body, and Hand/Mat have no counterpart there.
  const phoneTurnTab = turnTabForMobileTab(activeMobileTab);

  /**
   * The player panel in both shells: the desktop column beside the map and the
   * phone dock's "panel" body.  Both read the same model state, so the HUD button,
   * the phone tab and Esc all agree, and the reference drawer — the other half of
   * that pair — never stacks on top of it.
   */
  const playerPanelTabResolved: PlayerPanelTabId = resolvePlayerPanelTab(playerPanelTab, viewer);
  const playerPanelOpenView = (open: boolean) => {
    setPlayerPanelOpen(open);
    if (!open) setPlayerLightbox(null);
  };
  const closePlayerPanel = () => playerPanelOpenView(false);
  const togglePlayerPanel = () => {
    if (playerPanelOpen) closePlayerPanel();
    else setPlayerPanelOpen(true);
  };
  const openPlayerChart = React.useCallback((anchor: string) => {
    const chart = playerPanelChart(anchor, locale);
    if (chart !== null) {
      playerScroll.current = playerBodyEl()?.scrollTop ?? null;
      setPlayerLightbox(chart);
    } else setRefAnchor(anchor);
  }, [locale, setRefAnchor, playerBodyEl]);
  // The mat is the viewer's own display; a spectator has none.
  const playerMat = viewer !== null && core.me !== null ? (
    <PlayerMat
      G={G}
      viewer={viewer}
      me={core.me}
      active={active}
      locale={locale}
      t={t}
      forceOpen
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
    setMapFullscreen((value) => {
      if (!value) {
        // Entering: the map is the point, so nothing may start on top of it.
        setPanelOpen(false);
        setTrayOpen(false);
        setTrayExpanded(false);
      }
      return !value;
    });
  }, [setTrayExpanded, setTrayOpen, setPanelOpen]);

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
        if (panelOpen || refAnchor !== null || chooser !== null) return;
        if (targeting !== null) return;
        // The Hand drawer takes the key first: one `Esc` closes it, a second leaves the
        // mode. A phone's sheet is its dock, whose `Esc` contract is the exit.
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
    panelOpen, refAnchor, chooser, targeting, isPhone, trayOpen, setTrayOpen,
  ]);

  // Esc closes the open left drawer, Orders first and then the hand. The
  // full-screen handler above owns the key while it can act (it closes either
  // drawer itself and leaves the mode on the next press); a reference, a chooser,
  // a targeting flow or a blocker dialog takes the key before the drawers do.
  React.useEffect(() => {
    if (isPhone || (!panelOpen && !trayOpen)) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      if (choiceModalOpen || decisionModalOpen) return;
      if (refAnchor !== null || chooser !== null || targeting !== null) return;
      if (panelOpen) {
        setPanelOpen(false);
        return;
      }
      setTrayOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isPhone, panelOpen, trayOpen, setPanelOpen, setTrayOpen,
    choiceModalOpen, decisionModalOpen, refAnchor, chooser, targeting,
  ]);

  /**
   * Esc closes the player panel, after the lightbox it opened: the lightbox owns
   * the key while it is up (its own trap shuts it), so this only runs once it is
   * gone.  A blocker dialog, a chooser or a targeting flow takes the key first.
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

  React.useEffect(() => {
    if (isPhone || mapFullscreen || !interaction.selectedUnit || targeting?.dragging) return;
    setRailTab("action");
    orders.setOrdersTab("actions");
    openOrders();
  }, [isPhone, mapFullscreen, interaction.selectedUnit, targeting?.dragging, openOrders]);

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

  const commandStats = core.me === null ? undefined : (
    <span className="ie-stats-row" data-testid="ie-stat-row">
      {([
        [bi(locale, "VP", "VP"), core.me.vp],
        [bi(locale, "Stability", "稳定"), core.me.stability],
        [bi(locale, "Manpower", "人力"), core.me.manpower],
        [bi(locale, "Industry", "工业"), core.me.industry],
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
      {G.tabletop === true && viewer !== null && tabletopHostOf(G) === viewer && !isBotViewer && (
        <div className="ie-map-menu-section">
          <span className="ie-map-menu-title">{bi(locale, "Tabletop", "桌游")}</span>
          <div className="ie-map-menu-row ie-command-menu">
            <button
              type="button"
              className="ie-view-chip"
              data-testid="ie-tabletop-open"
              title={bi(locale, "Record what the physical table actually did", "记录实体桌面实际发生的结果")}
              onClick={() => { close(); setTabletopOpen(true); }}
            >
              {bi(locale, "Tabletop corrections", "桌游修正")}
            </button>
          </div>
        </div>
      )}
      {seatUi.shellMenu !== undefined && (
        <div className="ie-map-menu-section">
          <span className="ie-map-menu-title">{bi(locale, "This game", "本局")}</span>
          <div className="ie-map-menu-row ie-command-menu">{seatUi.shellMenu}</div>
        </div>
      )}
    </>
  );

  // The floating bar replaces the status row's two drawer buttons, so it is
  // always on a desktop; in full screen it also carries the seat and the way
  // out. It reads no figures of its own — CP stays in the status row and the
  // turn panel. A phone keeps its dock outside the mode, where the bar would
  // only repeat it.
  const openLog = () => { setRailTab("log"); openOrders(); };
  const hud = (!isPhone || mapFullscreen) ? (
    <MapHud
      locale={locale}
      // The panel is offered to a seat and to a spectator (whose copy is the
      // public overview); the reference drawer keeps the rules.
      panel={!isPhone ? {
        open: playerPanelOpen,
        onToggle: togglePlayerPanel,
      } : undefined}
      tools={!isPhone ? {
        clear: () => interaction.dispatch({type: "reset"}),
        rules: () => setRefAnchor("rules:sequence"),
        log: openLog,
      } : undefined}
      label={mapFullscreen
        ? bi(locale, "Full-screen map", "全屏地图")
        : bi(locale, "Map controls", "地图操作")}
      orders={!isPhone ? {
        open: panelOpen,
        decision: decisionOwed,
        pip: pending !== null && viewer !== null && pending.power === viewer,
        onToggle: toggleOrders,
      } : undefined}
      hand={!isPhone && viewer !== null ? {
        label: t.hand,
        count: hand.hand.length,
        showCount: !G.gw?.active,
        open: handShown,
        // A decision folds the drawer and is answered in its own dialog;
        // opening the hand underneath it would be a dead click.
        disabled: decisionOwed,
        disabledTitle: bi(locale,
          "Answer the decision first — the hand opens afterwards",
          "请先作答决策——之后即可展开手牌"),
        onToggle: toggleHand,
      } : undefined}
      onExit={mapFullscreen ? toggleMapFullscreen : undefined}
    />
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
        status={commandStatus}
        onOpenReference={(anchor) => setRefAnchor(anchor)}
        stats={commandStats}
        fullscreen={{on: mapFullscreen, onToggle: toggleMapFullscreen}}
        seats={seatUi.seats !== undefined && seatUi.onSwitchSeat !== undefined ? (
          <SeatStrip
            seats={seatUi.seats}
            onSelect={seatUi.onSwitchSeat}
            locale={locale}
            auFormed={auFormedForState(G)}
          />
        ) : undefined}
      />

      <div className="ie-next-bar" data-testid="ie-next-bar">
        <div role="status" aria-live="polite" aria-atomic="true">
          <strong>{bi(locale, "Next step", "下一步")}</strong>{" "}{nextText}
        </div>
        {shortcut && (
          <button type="button" className="ie-btn secondary" data-testid="ie-next-shortcut"
            onClick={() => navigate(shortcut.to)}>
            {shortcut.label}
          </button>
        )}
      </div>

      {/* "Orders open" is the desktop drawer's state. On a phone `.ie-turn-slot`
          is `display: contents` (`90-phone.css`) yet `panelOpen` still holds a
          pending decision's true and is never reset, so the attribute must not
          claim it there: the footer would reserve the drawer's width on a 390 px
          screen and squeeze the map to nothing. */}
      <div
        className="ie-table"
        data-lifting={targeting?.dragging || undefined}
        data-orders-open={!isPhone && panelOpen ? "true" : "false"}
        data-hand-open={!isPhone && viewer !== null && handShown ? "true" : "false"}
        data-player-panel={!isPhone && playerPanelOpen ? "true" : "false"}
      >
        <div className="ie-map-region">
          <MapPanel
            G={G}
            selected={selected}
            onSelect={onSelect}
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
            onOpenOrders={isPhone ? undefined : openOrders}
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
                      setRailTab("action");
                      if (!isPhone) openOrders();
                      else { setMobileTab("orders"); setTrayOpen(true); }
                    }}
                  />
                )
              : undefined}
            fullscreen={mapFullscreen}
            onToggleFullscreen={toggleMapFullscreen}
            hud={hud}
          />
        </div>

        {!isPhone && <>
          <aside className="ie-table-history">
            <button type="button" className="ie-view-chip" onClick={openLog}>{t.log} ›</button>
            <LogList entries={G.log.slice(-3).reverse()} locale={locale} mode={cardFaceMode} testId="ie-recent-log"/>
          </aside>
          <div className="ie-table-phase">
            <PhaseActions title={t.yourTurnActions} locale={locale} actions={phaseActions} confirmActions={confirmActions}/>
          </div>
        </>}

        {/* The desktop's player panel: a third column the map gives up only while
            it is open, so the map keeps the whole table the rest of the time. */}
        {!isPhone && playerPanelOpen && (
          <aside
            className="ie-player-panel"
            data-testid="ie-player-panel"
            data-open="true"
            data-tab={playerPanelTabResolved}
            aria-label={bi(locale, "Player panel", "玩家面板")}
          >
            <header className="ie-player-head">
              <h2>{bi(locale, "Player panel", "玩家面板")}</h2>
              <button
                type="button"
                className="ie-btn secondary"
                data-testid="ie-player-panel-close"
                onClick={closePlayerPanel}
                aria-label={bi(locale, "Close the player panel", "关闭玩家面板")}
                title={bi(locale, "Close (Esc)", "关闭（Esc）")}
              >
                <Icon name="close" size={16}/>
              </button>
            </header>
            <PlayerPanelTabStrip
              tabs={playerPanelTabs(viewer, locale)}
              selected={playerPanelTabResolved}
              onSelect={setPlayerPanelTab}
              locale={locale}
            />
            {viewer === null && (
              <p className="ie-player-spectator" data-testid="ie-player-spectator">
                {bi(locale, "Spectating: the public overview of all six powers only.", "观战：仅显示六国公开总览。")}
              </p>
            )}
            {playerPanelBody}
          </aside>
        )}

        {/* One bottom sheet on a phone: the turn panel, the mat and the hand are
            its three bodies and the dock's tab bar decides which is in front. On
            desktop the wrapper and body are `display: contents` (stylesheet), so
            these three keep their grid areas and the bar is hidden. */}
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
        >
          <div className="ie-turn-slot" data-open={panelOpen ? "true" : "false"} inert={!isPhone && !panelOpen}>
          {!isPhone && panelOpen && (
            <button
              type="button"
              className="ie-panel-close"
              data-testid="ie-panel-close"
              aria-label={bi(locale, "Close the orders", "关闭指令")}
              title={bi(locale, "Close (Esc)", "关闭（Esc）")}
              onClick={() => setPanelOpen(false)}
            >
              <Icon name="close" size={16}/>
            </button>
          )}
          {/* The campaign clock stops at the outbreak; the war counts its own
              turns from GW 0, so the chip follows `gw.turn`. */}
          <TurnPanel
            locale={locale}
            t={t}
            cp={viewer ? cpBudget() : G.cpRemaining}
            phaseActions={isPhone ? phaseActions : []}
            phaseLabel={PHASE_LABEL(t, phase)}
            activeLabel={`${t.active}: ${seatPowerName(t, active, locale, auFormedForState(G))}`}
            turn={G.turn}
            turnLabel={G.gw?.active === true ? `${t.greatWar} · GW ${G.gw.turn}` : undefined}
            summary={core.dockSummary}
            nextSteps={core.dockNextSteps}
            hasDecision={decisionOwed}
            // The dock owns the phone decision cap; the turn panel itself is never narrowed by the decision.
            decisionOnlyOnPhone={false}
            decisionBadge={pending !== null && viewer !== null && pending.power === viewer}
            confirmActions={confirmActions}
            warBadge={war.war
              ? <Icon name="crossed-sabres" size={14}/>
              : war.declarationWaiting ? "!" : undefined}
            // A war starting brings its panel to the front once on both shells: the
            // desktop tab from `railTab`, the phone's sheet on its War body.
            activeTab={isPhone ? phoneTurnTab : resolveTurnTab(railTab)}
            onTabChange={(tab) => {
              const next = tab as TurnTab;
              if (isPhone) setMobileTab(mobileTabForTurnTab(next));
              else setRailTab(next);
            }}
            tabs={{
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
                      doAction={doAction}
                      confirmActions={confirmActions}
                      moves={moves}
                      onExpand={expandDecision}
                      dock
                    />
                  )}
                  {!showInlineDecision ? (
                    <OrdersRegion
                      {...orders}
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
                  moveConsole={
                    <MoveConsole
                      {...orders}
                      showUnavailable={showUnavailableMenu}
                      setShowUnavailable={setUnavailablePreference}
                    />
                  }
                />
              ),
              log: <LogRegion key={`log-${locale}`} G={G} locale={locale} t={t} mode={cardFaceMode}/>,
            }}
          />
          </div>
          {/* The player panel's two bodies, switched by its own strip in the sheet. */}
          {isPhone && activeMobileTab === "panel" && playerPanelSwitch}
          {isPhone && playerPanelBody}
          <HandRegion
            key={viewer}
            {...hand}
            locale={locale}
            t={t}
            open={isPhone ? true : handShown}
            expanded={isPhone ? false : hand.expanded}
            decisionPeek={isPhone ? false : decisionOwed}
            decisionPeekLabel={decidingLabel}
            confirmActions={confirmActions}
            inert={!isPhone && !handShown}
          />
        </MobileDock>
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

      {/* The finished battle's public report: every seat gets its own copy, so
          dismissing one leaves the other seats' copies (and a hotseat switch)
          untouched. */}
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

      {/* A refused move is explained here: the engine answers a bare
          INVALID_MOVE, so the board says what it tried and why it is not allowed,
          without stealing focus or blocking the map. */}
      <TabletopPanel
        G={G}
        moves={moves}
        viewer={viewer}
        locale={locale}
        open={tabletopOpen}
        onClose={() => setTabletopOpen(false)}
        doAction={doAction}
        confirmActions={confirmActions}
      />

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
const LogRegion = ({G, locale, t, mode}: {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: T;
  mode?: CardFaceMode;
}) => (
  <section className="ie-log-panel">
    <h3>{t.log}</h3>
    <LogList entries={G.log.slice(-80).reverse()} locale={locale} testId="ie-log" mode={mode}/>
  </section>
);
