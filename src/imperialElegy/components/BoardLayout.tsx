/**
 * Presentation-only board layout.
 *
 * Every value comes from `BoardModel`; this file owns markup, CSS classes and
 * test ids so the rules/state logic can be tested without a renderer and the
 * layout can be changed without touching the rules wiring.
 *
 * The layout is split by region.  Each region takes exactly one slice of the
 * model (`boardSlices.ts`) as plain props — never through React context, which
 * four suites stub out:
 *
 *   core        shell: track strip, the map column, and what is mounted
 *   interaction map selection and targeting
 *   orders      the turn panel's Action tab
 *   hand        the hand tray
 *   war         the turn panel's War tab
 *   reference   the reference drawer
 *
 * The board computes every tab's node once, so switching tabs never unmounts a
 * panel the derived state or the bots' effects depend on.
 */
import React from "react";
import {Icon} from "./Icon";
import {ImperialElegyState, Power, SpaceId} from "../types";
import {SPACES} from "../constant/spaces";
import {IEBadge, IESurface} from "./theme";
import {bi, PHASE_LABEL} from "./boardHelpers";
import {LogList} from "./LogList";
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
import {CHARTS} from "./ChartLightbox";
import {NationalActionsPanel} from "./NationalActionsPanel";
import {AmphibiousPanel, NavalTransportPanel, NavalInterceptPanel} from "./NavalPanel";
import {WarPanel} from "./WarPanel";
import {WarDeclarationPanel} from "./WarDeclarationPanel";
import {MoveConsole} from "./MoveConsole";
import {GreatWarPanel} from "./GreatWarPanel";
import {SeatAlert, SeatStrip} from "./SeatStrip";
import {decidingText} from "./i18n";
import {IntentChooser} from "./IntentChooser";
import {TrenchBoard} from "./TrenchBoard";
import {MpitPanel} from "./MpitPanel";
import {CardChoiceModal} from "./CardChoiceModal";
import {DecisionModal} from "./DecisionModal";
import {BattleResultModal} from "./BattleResultModal";
import {CityOfLightResultModal} from "./CityOfLightResultModal";
import {Toast} from "./Toast";
import {readShowUnavailable, writeShowUnavailable} from "./preferences";
import {MobileDock, type MobileDockTab} from "./MobileDock";
import {MapHud} from "./MapHud";
import type {MobileTab} from "./modelValues";
import {isReferenceShortcut} from "./referenceShortcut";
import {phaseAnchor} from "./phaseSteps";
import {useDocumentLocale} from "./useDocumentLocale";
import {mobileTabForTurnTab, resolveTurnTab, turnTabForMobileTab, type TurnTab} from "./turnPanelTab";
import {botDifficultyLabel} from "./localSetup";
import {botDifficultyOf} from "../configuration";
import {UNDO_MOVE} from "../engine/undo";
import {auFormedForState, seatPowerName} from "./seatNames";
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
 * Display preferences, rendered as sections of the track strip's ☰ menu.
 *
 * It used to be a nested `<details>` inside that menu, so the one popover held
 * a second fold: two focus stops for one settings page, and the outer menu's
 * `Esc` could not tell whether the inner one was open.  The controls are
 * unchanged — the card face, the confirm switch and the unavailable-actions
 * switch keep their test ids; only the fold around them is gone.
 *
 * Both switches are stored in `localStorage` (`preferences.ts`) and read by the
 * tray and the phase buttons; the card face is read from this component's own
 * state, so flipping it here re-renders the board.  The `confirmActions` switch
 * is passed down as a prop for the same reason: storage alone only reaches a
 * consumer on its next mount.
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
        two switches for one setting drift apart, and the map owns the framing
        question. */}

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

// ---------------------------------------------------------------------------
// Turn panel tabs
// ---------------------------------------------------------------------------

/**
 * The Orders page: five pages behind one segmented control.
 *
 * Before, this was a single column holding the space's facts, its action list,
 * the MPIT matrix, the national characteristics and three naval flows.  Each is
 * a different question ("what may I do *here*", "what *is* here", "who do I
 * influence", "is a naval flow open"), so each has its own page now.
 *
 * The pages stay mounted so an armed confirmation, a half-filled naval form and
 * the bots' effects survive a switch; `hidden` is the only thing that changes.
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
    G, viewer, phase, selected, selectedUnit,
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
                switch.  The Space page prints the same units read-only. */}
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
              // 8.0's marker is a 12.1 peacetime action: the engine already
              // refuses it in a war or Great War phase (15.2 / 27.5), so the
              // matrix must not offer a button that only logs an invalid move.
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
   * The War tab's own unit-move console (move & battle rows for the selected
   * space).  The shell builds it from the Orders slice because the movers, the
   * selection and the CP budget all live there, and renders it inside this tab
   * so a wartime player does not have to switch to Orders to march or fight.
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
  // Before a war exists the War body is where a declaration is made: defender,
  // aim, objective and the 14.1 clauses are all picked here, with no map
  // selection.  During the Great War there is nothing to declare.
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
      {/* The movement half of the Orders page, printed here as well: a unit can
          be picked, marched, railed or sent into battle without leaving the War
          tab.  It leads the war report because it is what a wartime player uses
          most; it appears once a war or the Great War runs (a declaration form
          has no units to move) and never for a spectator. */}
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

/** Hand region: the tray under the map. */
/**
 * The hand slice carries the tray's own state; the language does not live in
 * it, so the board passes its own `locale`/`t` — otherwise every bilingual
 * string in the tray (the CP-chain button, the give-card hint, the filter
 * labels) silently fell back to English.
 */
export const HandRegion = (props: HandSlice & {locale: "en" | "zh_CN"; t: T; decisionPeek?: boolean; decisionPeekLabel?: string}) => <HandTray {...props} compact/>;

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
    canHandOverSeat, setSeatBot, hotseat,
    otherSeatPending, seatUi, pendingPrompt, pendingKind, responseWindow, cardFaceMode,
    setCardFaceMode, confirmActions, setConfirmActions, mapView, setMapView, tableArt, setTableArt,
    mapFullscreen, setMapFullscreen,
    board, setBoard, choiceKinds, choicesProps, pendingSpaceTargets,
    homeChoice, goalChoice, homeCardDialogOpen, setHomeCardDialogOpen,
    optionLabel, optionFace, optionAction, canDecline, jihadDecision, jihadReason, doAction,
    moves, mapHint, cpBudget, canSpend, canDecide, refAnchor, setRefAnchor, toast, dismissToast, goalCounts,
    isPhone, mobileTab, setMobileTab, trayOpen, setTrayOpen, trayExpanded, setTrayExpanded, isCurrentSeat,
    panelOpen, setPanelOpen, isBotViewer, canAct,
    railTab, setRailTab,
  } = core;
  const {spaceActionRowsFor} = orders;
  const {selected, onSelect, modePill, mapTargets, mapFocusedTarget, chooser, targeting} = interaction;
  // The one definition of "a decision is owed and on screen".  The panel uses
  // it for its label and badges, the phone layout to show only the decision
  // body, and the hand sheet to fold itself out of the map's way.
  const decisionOwed = Boolean(pending || battle || G.result);
  /**
   * Whether the hand is the one the reader is looking at.  In the full-screen
   * mode the desktop tray is a floating sheet over the map (the stylesheet), so
   * its frame must be hidden while it is folded and the HUD's Hand button has to
   * say whether it is up.  A decision folds the tray on its own
   * (`decisionPeek`), so it counts as folded here too.
   */
  const handShown = trayOpen && !decisionOwed;
  // The tab and the root language follow the board's own language and name
  // (`index.html` hardcodes `lang="en"`, and the title is the shell's).  Only
  // the visible seat's board mounts this layout, so the hotseat's six clients
  // do not race over `document.title`.
  useDocumentLocale(locale, t.title);
  // A decision on another seat is read-only here (online, or a hotseat board
  // whose seat is not the one looking).  It is named rather than reported as
  // "waiting": the reader sees who is deciding and what is being decided.
  const pendingElsewhere = pending !== null && pending.power !== viewer;
  const decidingLabel = pendingElsewhere && pending !== null
    ? decidingText(seatPowerName(t, pending.power, locale, auFormedForState(G)), locale)
    : undefined;

  /**
   * The required card choices are dialogs.
   *
   * The end-step National Goal pick is a blocker and still raises itself: the
   * step cannot continue without it, and continuing keeps the first Goal, so
   * the reader may close it.
   *
   * The diplomacy home card is different.  9.1 puts the negotiation segment
   * first — players talk, show cards (11.0) and agree on random draws (11.1)
   * before anyone chooses a Home card — so raising the choice as diplomacy
   * opened covered the negotiation table and made talking impossible.  It is
   * now opened by the seat, from the `ie-open-home-card` button in the dock,
   * and it closes with `ie-choice-close` / `ie-choice-continue` without
   * answering: the choice stays outstanding and the button brings it back.
   *
   * A hotseat mounts six boards at once, so both dialogs are limited to the
   * seat being looked at: `useFocusTrap` focuses into its dialog on mount, and
   * a hidden seat must never pull the keyboard out of the visible board.
   */
  const goalChoiceOpen = goalChoice;
  const choiceReachable = isCurrentSeat;
  // A Goal pick the reader closed stays closed for that set of Goals; a new
  // draw (a different set) opens it again.
  const [dismissedGoals, setDismissedGoals] = React.useState<string | null>(null);
  const goalSignature = choicesProps.ngChoices.join(",");
  const goalDismissed = dismissedGoals === goalSignature;
  // While a pending decision, a battle or the result owns the Orders body, a
  // raised Goal dialog would be a second modal asking to be answered at the
  // same time: the choice falls back to the inline form on the Actions page.
  const goalModalOpen = choiceReachable && !decisionOwed && goalChoiceOpen && !goalDismissed;
  const homeModalOpen = choiceReachable && homeChoice && homeCardDialogOpen && !decisionOwed;
  const choiceModalOpen = goalModalOpen || homeModalOpen;
  const choiceModalTitle = goalModalOpen ? t.chooseGoalTitle : t.chooseHomeTitle;
  // The home card may be closed without answering (the choice stays owed), the
  // Goal pick closes by keeping the first Goal.
  const closeChoice = (): void => {
    if (goalModalOpen) setDismissedGoals(goalSignature);
    else setHomeCardDialogOpen(false);
  };

  /**
   * A decision this seat owes is a dialog too.
   *
   * Every decision is a blocker — nothing in the Orders panel may be played
   * around it — so it is raised over the board instead of taking the Orders
   * body hostage.  The inline `PendingPanel` stays for the two cases that are
   * *not* this seat's to answer: another seat's pending decision (a hotseat
   * shows it read-only) and the battle/result status, which are reports, not
   * choices.
   *
   * Only the seat being looked at raises the dialog, for the same reason the
   * card choice does: six boards are mounted at once and a hidden one must not
   * steal the keyboard.
   *
   * The dialog may be folded away with its own 收起 button: the decision is
   * still owed (the engine refuses every other move), but the map is free to
   * inspect.  The fold is remembered per decision id, so the next decision
   * re-raises the dialog, and the inline panel in the Orders drawer keeps the
   * answer buttons plus an 展开 control that brings the dialog back.
   */
  const [collapsedDecisionId, setCollapsedDecisionId] = React.useState<string | null>(null);
  const decisionModalOpen = decisionOwed && canDecide && isCurrentSeat &&
    !(pending !== null && pending.id === collapsedDecisionId);
  // The inline panel is a report (another seat's decision, a battle, the final
  // score) whenever this seat is not the one being asked — or when this seat
  // folded its own dialog away to look at the board.
  const showInlineDecision = decisionOwed && !decisionModalOpen;
  const collapseDecision = pending !== null ? () => {
    setCollapsedDecisionId(pending.id);
    // On a phone the sheet stays where it is: the dock's peek and its Orders
    // tab already surface the decision.  On desktop the drawer must open so
    // the folded decision is visible beside the map it just uncovered.
    if (!isPhone) setPanelOpen(true);
  } : undefined;
  const expandDecision = pending !== null && pending.id === collapsedDecisionId
    ? () => setCollapsedDecisionId(null)
    : undefined;

  /**
   * The finished battle's report is public state, so every client raises the
   * same dialog even when this seat was not the one answering the loss
   * decisions.  It is dismissible and remembers only the report id it closed,
   * which lets the next battle's report open by itself.
   *
   * It waits while this seat owes a decision (or a required card choice): two
   * blockers over one board would fight for the keyboard, and the report can
   * still be dismissed after the decision is answered.  A live battle hides
   * the previous report; the new one replaces it when it ends.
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
   * H-FR-5 The City of Light's roll, reported like the battle result: the
   * report is public state, every seat raises it, and each seat dismisses its
   * own copy by id.  It waits behind the same blockers as the battle report
   * and behind the battle report itself, so two dismissible dialogs never
   * fight for the keyboard; a final score is not covered by a late roll.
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

  /**
   * The optional prep discard is a real choice but a skippable one, so it stays
   * one line at the top of the Actions page instead of becoming a dialog.
   * `HandChoices` renders the required choice too; while a decision already owns
   * the Orders body the choice cannot be a dialog (two modals at once), so it
   * falls back to that same inline slot.
   */
  const actionsTopSlot = choiceKinds.optional
    ? <HandChoices {...choicesProps}/>
    : null;

  const [showUnavailableMenu, setShowUnavailableMenu] = React.useState<boolean>(() => readShowUnavailable());
  const setUnavailablePreference = (open: boolean) => {
    setShowUnavailableMenu(open);
    writeShowUnavailable(open);
  };

  // The phone's one bottom sheet: Orders / Hand / Mat / Log / War.  The two
  // private tabs are for a seated viewer only, so a spectator's dock never
  // offers a hand or a mat it cannot read.  War is always offered because it
  // is where a declaration is made, not only where a running war is reported.
  const mobileTabs: MobileDockTab[] = [
    {
      key: "orders",
      label: decisionOwed ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
      badge: pending !== null && viewer !== null && pending.power === viewer ? "!" : undefined,
    },
    ...(viewer !== null
      ? [
          {key: "hand" as MobileTab, label: bi(locale, "Hand", "手牌")},
          {key: "mat" as MobileTab, label: bi(locale, "Mat", "面板")},
        ]
      : []),
    {key: "log", label: bi(locale, "Log", "记录")},
    {
      key: "war" as MobileTab,
      label: bi(locale, "War", "战局"),
      badge: war.war
        ? <Icon name="crossed-sabres" size={14}/>
        : war.declarationWaiting ? "!" : undefined,
    },
  ];
  // A hotseat switch can turn the seat into a spectator, and Hand/Mat are
  // private.  The sheet must not be left with no body, so the dock falls back
  // to Orders exactly as the turn panel falls back to its Action tab.
  const activeMobileTab: MobileTab =
    ((mobileTab === "hand" || mobileTab === "mat") && viewer === null) ? "orders" : mobileTab;
  // The turn panel keeps its own tabs on desktop; on a phone the dock's tab
  // chooses its body, and Hand/Mat have no counterpart there (their bodies are
  // the other two panels), so they leave Orders in front.
  const phoneTurnTab = turnTabForMobileTab(activeMobileTab);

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
   * The full-screen map: a layout mode, not the browser Fullscreen API.
   *
   * The body class is what lets the stylesheet hide the site app bar (mounted
   * above every route in `index.tsx`) without reaching across the router — the
   * same device the printed board route uses.  It is added here and removed on
   * cleanup; a hotseat seat switch unmounts this board, which ends the mode for
   * the seat that had it on.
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

  // `Esc` leaves the full screen, but only when nothing else owns the key: the
  // drawer, the reference, a targeting mode, the intent chooser and the
  // modals all come first (the modals' focus traps swallow Escape outright).
  // `f` toggles it, except while typing or while a blocking dialog is up.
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
        // The Hand sheet is a surface of this mode, so on a desktop it takes the
        // key before the mode itself: with it up, the first `Esc` folds it (the
        // order the Orders drawer follows) and a second one leaves the mode.  A
        // phone's sheet is its dock, whose `Esc` contract is the exit.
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

  // Esc closes the orders drawer, the same key that closes the reference.
  React.useEffect(() => {
    if (isPhone || !panelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPhone, panelOpen, setPanelOpen]);

  // The drawer starts closed (MINIMAL_UI §5), so a reader's first map click
  // would otherwise name a space with no visible way to act on it.  Open it
  // once, the first time a space is selected; after that the space card's
  // "Open orders" button is the entry, and closing the drawer is respected.
  // The phone's bottom dock owns its own height and its own entries.
  const openedOrdersOnce = React.useRef(false);
  React.useEffect(() => {
    if (isPhone || mapFullscreen || selected === null || openedOrdersOnce.current) return;
    openedOrdersOnce.current = true;
    setPanelOpen(true);
  }, [isPhone, mapFullscreen, selected, setPanelOpen]);

  // `?` opens the reference at the running step's anchor — the same anchor the
  // strip's `?` button and the step chip use (`phaseAnchor`).  It stands down
  // while a blocker dialog is up (those own the keyboard) and inside a form
  // control (typing a `?` in the space picker is not a shortcut).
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
   * The hotseat's seat tabs are in the same row, and each tab already names its
   * power, so a separate "you are France" badge only repeats the tab that is
   * selected.  Gated on the same two values that decide whether the tabs render
   * at all: a shell that has seats but no switch callback gets no tabs, and so
   * keeps its badge.
   */
  const seatTabsShown = seatUi.seats !== undefined && seatUi.onSwitchSeat !== undefined;

  const commandStatus = (
    <div className="ie-status">
      {/* World Tension is printed once, by the strip's `ie-track-wtt` (label,
          five pips, count, "3: no war").  The `ie-status-wtt` badge that also
          printed `n/5` here was the second copy of one number. */}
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
          {/* A local hotseat seat can be taken back; the bot keeps the seat
              until someone claims it, so the control lives on the banner. */}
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
   * The ☰ menu's body: grouped like the map's 视图 menu, and closed by a choice
   * exactly as that one is.  The three reference rows are the only entries here
   * that navigate away, so they are the only ones that close the panel; a
   * preference switch leaves it open, since the reader is comparing faces.
   */
  const commandMenu = (close: () => void) => (
    <>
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
        panel={isPhone ? undefined : {
          open: panelOpen,
          onToggle: () => setPanelOpen(!panelOpen),
          label: decisionOwed ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
          badge: pending !== null && viewer !== null && pending.power === viewer,
        }}
        fullscreen={{on: mapFullscreen, onToggle: toggleMapFullscreen}}
        seats={seatUi.seats !== undefined && seatUi.onSwitchSeat !== undefined ? (
          <SeatStrip
            seats={seatUi.seats}
            onSelect={seatUi.onSwitchSeat}
            locale={locale}
            auFormed={auFormedForState(G)}
          />
        ) : undefined}
        notice={pending !== null && pendingElsewhere && (!hotseat || otherSeatPending) ? (
          <SeatAlert
            pendingPower={pending.power}
            pendingKind={pendingPrompt !== "" ? pendingPrompt : pendingKind ?? ""}
            locale={locale}
            onGo={otherSeatPending && seatUi.onSwitchSeat ? () => seatUi.onSwitchSeat!(pending.power) : undefined}
          />
        ) : undefined}
      />

      {/* "Orders open" is the desktop drawer's state.  On a phone the drawer has
          no box (`90-phone.css` makes `.ie-turn-slot` `display: contents`), yet
          `panelOpen` is still set true by a pending decision or a battle
          (`useBoardModel`) and never reset — so the attribute must not claim it
          there, or the footer reserves the desktop drawer's width on a 390 px
          screen and squeezes the map to nothing. */}
      <div className="ie-table" data-orders-open={!isPhone && panelOpen ? "true" : "false"}>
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
            onViewChange={setMapView}
            onArtChange={setTableArt}
            onOpenReference={(anchor) => setRefAnchor(anchor)}
            onOpenOrders={isPhone ? undefined : () => setPanelOpen(true)}
            // The 3D table's printed influence chart is a second face of the
            // same 8.0 control as MpitPanel: same phase gate, same 1 CP, same
            // confirm preference and refusal toast.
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
            // Map-first actions: right-click (desktop), long-press (touch) or
            // the space card's button opens this space's rows in place.  A
            // spectator or a bot seat gets no entry, and a blocker (a pending
            // decision, a battle, the result) owns the board: its modal is
            // above the map and must not be worked around.
            //
            // A seat that may not act yet (prep, another seat's impulse) still
            // gets the card: it opens read-only, naming the space, which is
            // more useful than a right-click that silently does nothing.
            renderActions={viewer !== null && !isBotViewer && !decisionOwed
              ? (space, close, point) => (
                  <SpaceActionPopover
                    space={space}
                    locale={locale}
                    rows={spaceActionRowsFor(space)}
                    at={point}
                    canAct={canAct}
                    onClose={close}
                    onOpenOrders={() => { close(); if (!isPhone) setPanelOpen(true); }}
                  />
                )
              : undefined}
            fullscreen={mapFullscreen}
            onToggleFullscreen={toggleMapFullscreen}
          />
          {/* The full-screen HUD: the things a player still needs when the chrome
              is gone.  It floats over the map and is not drawn while a blocker
              dialog is up (its own exit would fight the dialog). */}
          {mapFullscreen && (
            <MapHud
              locale={locale}
              seat={viewer !== null
                ? seatPowerName(t, viewer, locale, auFormedForState(G))
                : t.spectators}
              cpLabel={t.cp.replace(/\s*CP\s*$/, "")}
              cpTitle={bi(locale, "CP left this impulse", "本行动轮剩余 CP")}
              cp={viewer ? cpBudget() : G.cpRemaining}
              orders={!isPhone ? {
                open: panelOpen,
                decision: decisionOwed,
                pip: pending !== null && viewer !== null && pending.power === viewer,
                onToggle: () => setPanelOpen(!panelOpen),
              } : undefined}
              // The desktop tray is the table's second row and the mode collapses
              // the table to the map, so without this control the hand had no
              // route at all (reported as "帝国挽歌全屏模式找不到手牌面板").  The
              // tray is a floating sheet here (`20-shell.css`) and this button
              // mirrors it.  A phone keeps the dock's Hand tab instead.
              hand={!isPhone && viewer !== null ? {
                label: t.hand,
                count: hand.hand.length,
                showCount: !G.gw?.active,
                open: handShown,
                // A decision folds the sheet and is answered in its own dialog:
                // opening the hand underneath it would be a dead click.
                disabled: decisionOwed,
                disabledTitle: bi(locale,
                  "Answer the decision first — the hand opens afterwards",
                  "请先作答决策——之后即可展开手牌"),
                onToggle: () => {
                  if (trayOpen) setTrayOpen(false);
                  else {
                    setTrayOpen(true);
                    setTrayExpanded(false);
                  }
                },
              } : undefined}
              onExit={toggleMapFullscreen}
            />
          )}
        </div>

        {/* One bottom sheet on a phone: the turn panel, the mat and the hand
            are its three bodies, and the dock's tab bar decides which is in
            front.  On desktop the wrapper and the body are `display: contents`
            (stylesheet), so these three keep their grid areas and the bar is
            hidden; nothing here is conditional on the viewport. */}
        <MobileDock
          open={trayOpen}
          expanded={trayExpanded}
          tab={activeMobileTab}
          tabs={mobileTabs}
          decision={decisionOwed}
          decisionLabel={decidingLabel}
          locale={locale}
          onTab={(key) => setMobileTab(key)}
          onToggleOpen={() => {
            // Closing is just closing.  Reopening always starts at half height,
            // so a collapsed sheet never comes back covering the whole map.
            if (trayOpen) setTrayOpen(false);
            else {
              setTrayOpen(true);
              setTrayExpanded(false);
            }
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
              turns from GW 0, so the chip follows `gw.turn` instead. */}
          <TurnPanel
            locale={locale}
            t={t}
            cp={viewer ? cpBudget() : G.cpRemaining}
            phaseActions={phaseActions}
            phaseLabel={PHASE_LABEL(t, phase)}
            activeLabel={`${t.active}: ${seatPowerName(t, active, locale, auFormedForState(G))}`}
            turn={G.turn}
            turnLabel={G.gw?.active === true ? `${t.greatWar} · GW ${G.gw.turn}` : undefined}
            summary={core.dockSummary}
            nextSteps={core.dockNextSteps}
            hasDecision={decisionOwed}
            // The dock owns the phone decision cap; the turn panel itself is
            // never narrowed by the decision.
            decisionOnlyOnPhone={false}
            decisionBadge={pending !== null && viewer !== null && pending.power === viewer}
            confirmActions={confirmActions}
            warBadge={war.war
              ? <Icon name="crossed-sabres" size={14}/>
              : war.declarationWaiting ? "!" : undefined}
            // A war starting brings its panel to the front once, on both shells:
            // the desktop turn panel's tab comes from `railTab`, and the phone's
            // one bottom sheet opens on its War body.  Without this the player
            // declared a war and stayed on the Orders page, so the declaration
            // looked like it had done nothing.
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
                      this body, a required card choice cannot be a dialog (two
                      modals at once), so it falls back to the inline form here.
                      A decision *this* seat owes is itself a dialog: the card
                      choice waits behind it and opens once the decision is
                      answered. */}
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
          {isPhone && (
            <PlayerMat
              G={G}
              viewer={viewer}
              me={core.me}
              active={active}
              locale={locale}
              t={t}
              forceOpen
              // The mat's "Printed display" and reserve-box links open the
              // drawer at the chart they name, like every other reference link.
              onOpenReference={(anchor) => setRefAnchor(anchor)}
            />
          )}
          {/* The Display menu's `confirmActions` switch is live: the tray gets
              the shell's current value, not the one it read from storage on
              mount.  On a phone the dock owns the height and the peek, so the
              tray is mounted open and never expands itself. */}
          <HandRegion
            {...hand}
            locale={locale}
            t={t}
            open={isPhone ? true : hand.open}
            expanded={isPhone ? false : hand.expanded}
            decisionPeek={isPhone ? false : decisionOwed}
            decisionPeekLabel={decidingLabel}
            confirmActions={confirmActions}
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

      {/* The card choices, as dialogs.  They sit outside the table so they
          cover the board while answered, and they are never mounted for a seat
          the reader is not looking at (a hotseat's six boards).  The home card
          has to be opened from the dock, so the negotiation table is reachable
          first; either may be closed without answering and reopened later. */}
      <CardChoiceModal
        open={choiceModalOpen}
        dismissible
        locale={locale}
        title={choiceModalTitle}
        // A dismissible choice keeps whatever the printed rule keeps when it is
        // closed: the Goal pick keeps the first Goal, and a closed home-card
        // dialog leaves the choice owed so `ie-open-home-card` brings it back.
        continueLabel={goalModalOpen
          ? bi(locale, "Continue with the first Goal", "继续（保留第一张目标）")
          : bi(locale, "Close for now — choose later", "暂时关闭——稍后再选")}
        onClose={closeChoice}
      >
        <HandChoices {...choicesProps}/>
      </CardChoiceModal>

      {/* A decision this seat owes, as a dialog for the same reason: it is a
          blocker, and inline it pushed the action list below the fold.  Another
          seat's decision (and a battle or the result, which are reports) stays
          in the Orders body. */}
      <DecisionModal
        open={decisionModalOpen}
        onCollapse={collapseDecision}
        // The dialog covers the dock's Undo button.  A misclick is a likely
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

      {/* The finished battle's public report.  Every seat gets its own copy of
          this dialog; dismissing one seat's copy leaves the other seats' copies
          (and a hotseat switch) untouched. */}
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

      {/* A refused move is explained here: the engine answers a bare
          INVALID_MOVE, so the board says what it tried and why it is not
          allowed, without stealing focus or blocking the map. */}
      <Toast toast={toast} locale={locale} onDismiss={dismissToast}/>

      <ReferenceDrawer
        core={core}
        reference={reference}
        mat={isPhone ? undefined : (
          <PlayerMat
            G={G}
            viewer={viewer}
            me={core.me}
            active={active}
            locale={locale}
            t={t}
            forceOpen
            onOpenReference={(anchor) => setRefAnchor(anchor)}
          />
        )}
        open={refAnchor !== null}
        anchor={refAnchor}
        onOpen={(anchor) => setRefAnchor(anchor)}
        onClose={() => setRefAnchor(null)}
      />
    </>
  );
};

/**
 * The Log tab: the public history, newest first.
 *
 * The lines come from `LogList` rather than a bare list here, so a card the
 * entry names is a chip that opens the inspector — the same read affordance the
 * reference drawer's copy of the log gets.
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
