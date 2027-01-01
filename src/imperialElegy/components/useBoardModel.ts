/**
 * Derived state for the Imperial Elegy board: React state, effects (bot driver,
 * seat reporting, keyboard targeting), rules helpers and every value the layout
 * needs.  `BoardLayout` never computes game state; it only renders this model.
 */
import React from "react";
import {Ctx} from "boardgame.io";
import {ImperialElegyState, PendingOption, Power, POWERS, SpaceId, Unit} from "../types";
import {SPACES, TSRR_ROUTE, isNavalBox, portBoxes, spaceLabel} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {scenarioOf} from "../constant/scenarios";
import {canJoinAlliance, sideOfAllianceBox} from "../engine/alliance";
import {cpBudgetFor, deployReserveSpaceProblem, eliteColonialEfDestinationAllowed, friendlySpace, gwAllyImpulseFor, hasLoc, isArmyKind, isHomeSpace, landStackingLimit, landUnitsIn, minorAlliesOf, navalUnitsIn, ownsKey, warDeclarationEntitlement} from "../engine/rules";
import {CARD_BY_ID, cardById, decadeLabel} from "../engine/deck";
import {Decade} from "../constant/cards";
import {cpChainResolution, cpChainSpent} from "../engine/economy";
import {reservedResponseList} from "../engine/reservedResponse";
import {GOALS_BY_ID} from "../constant/goals";
import {ieT} from "./i18n";
import {cardDisplayName} from "./cardDisplay";
import i18n from "../../constant/i18n";
import {amphibiousAssaultCheck, canPassNow, hasActedThisImpulse, navalInterceptCheck, navalTransportCheck, responseCardEligibility} from "../moves";
import {planNavalTransport} from "../engine/navalMovement";
import {AU_NATIONALITIES, auCitizenshipBlocked, auIncorporateDecision, auRightsDecision, canGrantCitizenship, jihadUse, passRestriction, superiorStaffWorkFreeDeploy, TSRR_RAIL_ARMY_KINDS, tsrrRail} from "../engine/characteristics";
import {easternAmbitionsDecision as easternAmbitionsDecisionFn} from "../moves";
import {polishController, polishRecruitDecision} from "../engine/poland";
import {deployReserveLimit, joinBreaksTruce, loneMinorDefender, minorTruceRivals, minorWarAlly, rapidMobilizationFreeDeploy, sidePowers} from "../engine/limitedWar";
import {isItalyUnified, italyAllianceBox, italyAllianceSide} from "../engine/italyEntry";
import {gwDraftProblem, isIndependentItaly} from "../engine/greatWarFlow";
import {currentGwImpulse, gwActionAllowance, gwCanEndTurn, gwFinishImpulseProblem} from "../engine/gwImpulse";
import {POWER_KEYS, allianceBoxLabel, amphibiousReasonText, bi, gwImpulseReasonText, interceptReasonText, isPowerKey, OPTION_ZH, pickActionTarget, PROMPT_ZH, powerOrMinorLabel, transportReasonText, unitIsCommanded, unitLabel} from "./boardHelpers";
import {handChoiceAvailability} from "./HandChoices";
import {goalProgressDetail, goalProgressLabel} from "./goalProgress";
import {CardChoiceFace} from "./CardChoice";
import {PhaseAction} from "./PhaseActions";
import {isUndoShortcut} from "./undoShortcut";
import {BotSeatsContext} from "./botContext";
import {negotiationConcluded, negotiationDoneFor} from "../engine/negotiation";
import {useBotAutoSubmit} from "./botDriver";
import {SeatUiContext} from "./seatUiContext";
import {useInteraction, interactionPrompt} from "./useInteraction";
import {
  useCardFaceMode, useConfirmActions, useDeferWhileReading, useDirectMove, useMapView, useTableArt, useTableTokens,
} from "./preferences";
import {deferredWhileReading, forcesDecisionPage, opensPanelForPrompt} from "./readingPrompts";
import {sliceModel, type BoardSlices} from "./boardSlices";
import type {PlayerPanelTabId} from "./PlayerPanel";
import {resolveLocale} from "./modelValues";
import type {OrdersTab} from "./OrdersPanel";
import type {DirectMoveControl, MapTarget} from "./map";
import {addCombatTargets, commandedStack, directCost, intentStyle, legalStackTargets, type DirectIntent} from "./legalTargets";
import {intentLabel} from "./IntentChooser";
import {planWartimeLandMove} from "../engine/wartimeMovement";
import {trenchRows} from "./trenchRows";
import {intentsAt, needsIntentChoice, selectedUnitIds, type TargetingInteraction} from "./useInteraction";
import {
  canProbeRefusal,
  feedbackTimeoutMs,
  FEEDBACK_POLL_MS,
  moveWasRefused,
  refusalNotice,
  type DoAction,
  type MoveDescription,
} from "./moveFeedback";
import {pendingOptionSafety} from "./pendingSafety";
import {useRandomDiscardNotice} from "./randomDiscardNotice";
import {useRollNoticeToast} from "./rollNotice";
import {pendingDeclinesItself} from "./PendingPanel";
import {engineReasonText} from "./reasonText";
import {landBattleBlocker, legalLandBattleTargets} from "./landBattleStatus";
import {legalNavalBattleTargets, navalBattleBlocker} from "./navalBattleStatus";
import {landBattleBlockerText, navalBattleBlockerText} from "./actionAvailability";
import {spaceActionRowsForSpace} from "./spaceActionModel";
import {ARM_MS} from "./ConfirmButton";
import {eventCp} from "./actionHints";
import type {InjectedUi, MobileTab, ModelValues} from "./modelValues";
import {panelLocaleView} from "./panelLocale";
import {BoardLayout} from "./BoardLayout";
import {redactForView} from "../engine/privacy";
import {botPowersOf} from "../configuration";
import {undoAvailableIn, UNDO_MOVE} from "../engine/undo";
import {pageSnapshot, pageStillForced} from "./mobilePageRestore";
import {
  warOperationGates,
  warOperationLabel,
  warOperationState,
  warRestrictionText,
  type WarOperationGate,
  type WarOperationKey,
} from "./warOperations";

const EMPTY_SEATS: ReadonlySet<Power> = new Set<Power>();

/**
 * Decisions whose printed benefit is mandatory ("gains", "set manpower", a tied
 * alliance direction, returning an NG).  The generic 拒绝 is for optional windows
 * only: offering it would let a player decline a granted benefit, or silently
 * take the engine's fallback option.  Exported for `pendingDeclineAudit.test.ts`.
 */
export const MANDATORY_PENDING_KINDS: ReadonlySet<string> = new Set([
  "metternich",
  "militarism",
  "manpowerExcess",
  "allianceTie",
  "goalChoice",
  // 2.4/20.11: keep one NG, return the other two; the 1870/1880 picks are mandatory too.
  "startingGoal",
  "scenarioGoalChoice",
  "francoPrussianConcession",
  // Alternate-GW setup steps 2-5: every build point, key pick and secret deployment is mandatory.
  "gwBuildPoint",
  "gwUncontrolledKey",
  "gwDeployUnit",
  // 20.12/A026: the Qing stability-or-marker answer is mandatory; decline auto-picks option 1.
  "qingPenalty",
  // 5.5.3/5.6.2: which unit loses a step — decline is refused outright.
  "impulseLoss",
  // The support window self-answers with its printed "done"; supportDeny auto-picks a space.
  "combatSupport",
  // 28.1.1: retreat is mandatory; decline auto-picks the first legal space.
  "combatRetreat",
  // 18.7.1: at least one main-attack unit must advance; decline auto-picks the first eligible unit.
  "combatAdvance",
  // 19.5: the attacker must name the box a two-box port battle counts as.
  "navalPortBox",
  // 16.1.6: a two-sided knockout needs the order chosen; decline falls back to initiative order.
  "whitePeaceOrder",
  // Treaty option naming a space: declining would skip the cession the winner chose.
  "treatySpace",
  // Combat answer sheets the engine refuses to decline, or whose fallback auto-commits.
  "combatCard",
  "combatDiscard",
  "combatLosses",
  "decisiveBattle",
  // 20.11: the displaced naval unit must return to a nearest friendly port.
  "movementDestination",
  // 27.5.2: the second drafted reduced army needs its home key; declining forfeits it.
  "gwDraft",
  // 12.7: MPIT markers are spent to the printed amount; decline auto-picks a column shift.
  "mpitAllocation",
  // 33.4: discard a card or take the -1 marker — no third answer exists.
  "auUnstable",
  // 29.2: the losing alliance must say which unit takes the colonial-war loss.
  "gwColonialLoss",
  // 23.x: crisis roll, incident and joined alliance; decline auto-picks the first option.
  "crisis",
  "crisisIncident",
  "crisisAlliance",
  // 25.2.2: the alliance with players must name the neutral it declares on.
  "gwOutbreakTarget",
  // 25.5/25.6/25.6.1: the Outbreak Step's goal keep, track boost and UK EC host are mandatory.
  "outbreakGoal",
  "nationalWillBoost",
  "nationalWillEcHost",
  // 22.x: Italy's internal war, petition, nationalist wave, naval base and Ottoman war.
  "italianInternalWar",
  "italianPetition",
  "italianNationalistWave",
  "italyDominatorDrm",
  "italyNavalBase",
  "italyOttomanWar",
  // 29.3: the free-redeployment destination must be named; decline is refused.
  "gwNeutralDestination",
  // 29.3: the free-deploy space must be named; decline is refused outright.
  "gwNeutralDeploy",
  // Card and event choices: decline resolves to the printed done, else the first option;
  // an event that may be skipped prints its own pass/done/none.
  "eventTargetSpace",
  "eventTargetPower",
  "eventChoice",
]);

export interface BoardModelProps {
  G: ImperialElegyState;
  ctx: Ctx;
  moves: Record<string, (...args: any[]) => void>;
  playerID: string | null;
  hotseat?: boolean;
  /** Online play only: the Log tab's on-demand fetch of the earlier history. */
  matchID?: string;
  /** Online play only: the seat credentials that authorize that fetch. */
  credentials?: string;
  /** boardgame.io's own flag: a remote transport is attached (online play). */
  isMultiplayer?: boolean;
  /** Rule 34 seat hand-over is offered; the solo page sets this false. */
  allowSeatHandover?: boolean;
  /** Force the hand tray open (or shut); used by embeds and the rules suites. */
  handOpen?: boolean;
  /** Draw every hand card's operations inline (tests/embeds). */
  expandHand?: boolean;
  /**
   * Start with the player panel open. It is closed by default so the map keeps the
   * whole table; a hook-only host (the rules suites render the board through
   * static markup and can press nothing) passes true to read its body.
   */
  playerPanelOpen?: boolean;
  /** Published plugin data; the local shells' one-step undo reads its flag. */
  plugins?: {[name: string]: {data?: unknown}};
  /** boardgame.io state counter; a rejected move leaves it untouched. */
  _stateID?: number;
  /** False when the socket is down (remote play). */
  isConnected?: boolean | null;
  /** Test seam: a suite that stubs React hooks renders `BoardLayout` itself. */
  injectedUi?: InjectedUi;
  /**
   * The hotseat shell's one-click hand-off to the responsible seat: it owns the
   * match's seat tabs, so the "Switch seat" shortcut calls this instead of a context
   * callback. The solo and online shells never pass it, so no seat switch is offered.
   */
  handOffSeat?: (power: Power) => void;
}

/** The phone breakpoint, shared by the dock and the stylesheet. */
const PHONE_QUERY = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)";

/**
 * Whether the layout is the phone one.  SSR and the node test environment have no
 * `window`, where desktop is the safe default.  The query is subscribed to, so a
 * resize or rotate flips the shell without remounting the board.
 */
export const useIsPhone = (): boolean => {
  const read = (): boolean =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(PHONE_QUERY).matches
      : false;
  const [isPhone, setIsPhone] = React.useState(read);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(PHONE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsPhone(event.matches);
    // Re-read on subscribe in case the viewport changed between render and effect.
    setIsPhone(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return isPhone;
};

export const useBoardModel = ({
  G: seatState, ctx, moves, playerID, hotseat = false, allowSeatHandover = true,
  handOpen, expandHand = false, _stateID, isConnected = true, plugins, injectedUi,
  playerPanelOpen: playerPanelStartsOpen = false, handOffSeat, matchID, credentials, isMultiplayer = false,
}: BoardModelProps) => {
  i18n.use();
  const t = injectedUi?.i18n ?? ieT();
  // A suite that stubs i18n publishes its locale via `panelLocale.ts`; production never sets it.
  const actualLocale = resolveLocale(
    injectedUi?.locale !== undefined ? injectedUi : {...injectedUi, locale: panelLocaleView},
    () => i18n.getLocaleName(),
  );
  const viewer = playerID === null || playerID === undefined ? null : POWER_KEYS[Number(playerID)] ?? null;
  const botContext = React.useContext(BotSeatsContext);
  const contextBotSeats = botContext?.seats ?? injectedUi?.botSeats ?? EMPTY_SEATS;
  // Rule 34 sources of truth: online matches list server-driven seats in `G.bots`; a
  // hotseat match's setup lives in the shell, and a handover writes both.  The union
  // covers a state-only transition; a take-back clears both sides.
  const botSeats = React.useMemo<ReadonlySet<Power>>(() => {
    const matchBots = botPowersOf(seatState);
    if (contextBotSeats.size === 0) return new Set<Power>(matchBots);
    return new Set<Power>([...contextBotSeats, ...matchBots]);
  }, [seatState, contextBotSeats]);
  const isBotViewer = viewer !== null && botSeats.has(viewer);
  const G = React.useMemo(() => isBotViewer ? redactForView(seatState, null) : seatState, [seatState, isBotViewer]);
  const decade = decadeLabel(G.decade as Decade);
  const seatUi = React.useContext(SeatUiContext) ?? injectedUi?.seatUi ?? {currentSeat: null};
  // The hotseat shell mounts every seat's board and shows the one in front; its
  // context carries the current seat. Without that context a board is on its own, so
  // it is the seat its playerID names (`isCurrentSeat` stays true).
  const hasSeatUi = seatUi.currentSeat !== null;
  // One-click hand-off (`Switch seat`) is a hotseat-shell affordance: the shell owns
  // the match's seat tabs and passes `handOffSeat`; an injected `onSwitchSeat` covers
  // suites that do not mount the shell. Solo and online shells pass neither, so no
  // other seat can ever be hijacked.
  const seatSwitch = seatUi.onSwitchSeat ?? (hotseat ? handOffSeat : undefined);
  const guideSeatUi = React.useMemo(
    () => (seatSwitch === seatUi.onSwitchSeat ? seatUi : {...seatUi, onSwitchSeat: seatSwitch}),
    [seatUi, seatSwitch],
  );
  React.useEffect(() => {
    // Only the visible seat reports to the shared strip.  Hidden boards keep their
    // effects running (the bots need them) but must not re-render the shell.
    if (hotseat && seatUi.currentSeat !== viewer) return;
    seatUi.onGameState?.(G);
    // The report carries public seat fields only; explicit deps close the loop.
  }, [G, hotseat, viewer, seatUi.currentSeat, seatUi.onGameState]);


  const [confirmActions, setConfirmActions] = useConfirmActions();
  const [deferReading, setDeferReading] = useDeferWhileReading();
  /**
   * Whether the reader is on the History page right now, for the effects that
   * would otherwise drag them away (a phone sheet jumping to Orders, the desktop
   * archive opening) and for the report dialogs.  It is written near the end of
   * the render, where the page and panel state exist; the effects above read the
   * ref, so a ref rather than a dependency keeps the earlier effects out of a
   * temporal dead zone.
   */
  const readingRef = React.useRef(false);
  const {interaction, dispatch} = useInteraction();
  const selected: SpaceId | null = interaction.kind === "idle" ? null
    : interaction.kind === "targeting" ? interaction.from
      : interaction.space;
  /**
   * The selected unit(s).  Targeting carries `sources` and soft mode enters
   * targeting as soon as a unit is picked, so reading only `kind: "unit"` made the
   * selection vanish on the next render; it must survive its own targeting mode.
   */
  const selectionKey = interaction.kind === "unit"
    ? [interaction.unit, ...(interaction.extra ?? [])].join(",")
    : interaction.kind === "targeting" ? interaction.sources.join(",") : "";
  const selectionSources: string[] = React.useMemo(
    () => selectedUnitIds(interaction),
    // The key is the identity: same units, same array.
    [selectionKey],
  );
  const selectedUnit: string | null = selectionSources[0] ?? null;
  const targeting = interaction.kind === "targeting" ? interaction : null;
  const battleFrom: SpaceId | null = targeting?.intent === "landBattle" ? targeting.from : null;
  const navalFrom: SpaceId | null = targeting?.intent === "navalBattle" ? targeting.from : null;
  const [board, setBoard] = React.useState<"world" | "greatWar">("world");
  // The Orders panel's page: a view preference, dropped by a save or seat switch.
  const [ordersTab, setOrdersTab] = React.useState<OrdersTab>("actions");
  // Phone layout: the rail folds to its tab strip so the map owns the screen (SSR stays desktop).
  const [railOpen, setRailOpen] = React.useState(false);
  const [narrow, setNarrow] = React.useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(PHONE_QUERY).matches
      : false);
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const query = window.matchMedia(PHONE_QUERY);
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  // The declaration form's choices live in `WarDeclarationPanel`; the model only badges the War tab.
  const [warAlly, setWarAlly] = React.useState<Power>(POWER_KEYS.find((p) => p !== viewer) ?? "UK");
  const [warMinor, setWarMinor] = React.useState<string>("");
  // The War page's move console sits on the same selection as the Orders page, so a
  // unit or target picked there stays on the War tab. No new state: the console takes
  // the existing Orders/Interaction slices.
  // 11.1: the deals page's own form state (target, counts, promises).
  const [dealTarget, setDealTarget] = React.useState<Power>(POWER_KEYS.find((p) => p !== viewer) ?? "UK");
  const [dealGive, setDealGive] = React.useState(1);
  const [dealTake, setDealTake] = React.useState(0);
  const [dealPromises, setDealPromises] = React.useState<string>("");
  const [confirmSurrender, setConfirmSurrender] = React.useState(false);
  const [auReformTarget, setAuReformTarget] = React.useState<string>("");
  const [auCitizenTarget, setAuCitizenTarget] = React.useState<string>("");
  const [auIncorporateTarget, setAuIncorporateTarget] = React.useState<string>("");
  const [auSacrifice, setAuSacrifice] = React.useState(false);
  const [tsrrUnitId, setTsrrUnitId] = React.useState<string>("");
  const [easternAmbitionsTargetId, setEasternAmbitionsTargetId] = React.useState<string>("");
  const [tsrrTo, setTsrrTo] = React.useState<string>("");
  // 22.5(2): the Polish reserve army is optional, so it has its own opt-out.  Keep
  // this hook after `tsrrTo`: suites stub `React.useState` positionally.
  const [polishReserve, setPolishReserve] = React.useState(true);
  const [gwTransferTo, setGwTransferTo] = React.useState<string>("");
  const [gwTransferAmount, setGwTransferAmount] = React.useState(1);
  // 25.7: the viewer's own GW-turn-0 impulse permutation (draft until submit).
  const [gwOrderDraft, setGwOrderDraft] = React.useState<Power[]>([]);
  // 26.2: the US major's one-CP transfer recipient.
  const [gwUsTransferTo, setGwUsTransferTo] = React.useState<string>("");
  const [dockCollapsed, setDockCollapsed] = React.useState(false);
  const [homeCardDialogOpen, setHomeCardDialogOpen] = React.useState(false);
  const isPhone = useIsPhone();
  const [mobileTab, setMobileTab] = React.useState<MobileTab>(handOpen && viewer ? "hand" : G.war || G.gw?.active ? "war" : "orders");
  const [trayOpen, setTrayOpen] = React.useState(() => handOpen ?? false);
  const [trayExpanded, setTrayExpanded] = React.useState(false);

  // 23.0: the board's own page navigation remembers the last *player-chosen* page, so
  // a war start or a decision ending can return the reader to it — unless they
  // deliberately pick another page again (their choice always wins).
  const chosenPage = React.useRef(mobileTab);
  React.useEffect(() => {
    chosenPage.current = mobileTab;
  }, [mobileTab]);
  // A map pick is in progress (a targeting flow, or a chooser over a destination):
  // the phone sheet folds out of the way while the map is aimed at, then restores the
  // reader's page and sheet state once the pick is done or cancelled.
  const mapPickActive = interaction.kind === "targeting" && !(interaction as {dragging?: boolean}).dragging;
  // The page and sheet state the reader had before a pick folded the sheet, and
  // whether *this* effect folded it (so a sheet the reader collapsed stays collapsed).
  const pickSheet = React.useRef<{tab: MobileTab; trayOpen: boolean; trayExpanded: boolean; folded: boolean} | null>(null);
  React.useEffect(() => {
    if (isPhone && mapPickActive && pickSheet.current === null) {
      pickSheet.current = {...pageSnapshot(mobileTab, trayOpen, trayExpanded), folded: trayOpen};
      setTrayOpen(false);
    } else if (pickSheet.current !== null && (!isPhone || !mapPickActive)) {
      const saved = pickSheet.current;
      pickSheet.current = null;
      // Only restore what this effect folded: a reader who opened or expanded the sheet
      // themselves keeps their choice.
      if (isPhone && saved.folded && trayOpen === false) {
        setMobileTab(saved.tab);
        setTrayOpen(saved.trayOpen);
        setTrayExpanded(saved.trayExpanded);
      }
    }
  }, [isPhone, mapPickActive, mobileTab, trayOpen, trayExpanded]);
  // The map opens at full width; the archive rests as a book spine and opens
  // when a page is chosen or a space is selected.  Session-only, like before.
  const [panelOpen, setPanelOpen] = React.useState(false);
  // The full-screen map is a layout mode, not the Fullscreen API; session-only like
  // `panelOpen`, so a view preference never enters a save.
  const [mapFullscreen, setMapFullscreen] = React.useState(false);
  const [cardFaceMode, setCardFaceMode] = useCardFaceMode();
  const [mapView, setMapView] = useMapView(isPhone);
  const [tableArt, setTableArt] = useTableArt();
  const [tableCounters, setTableCounters] = useTableTokens();
  const [directMove, setDirectMove] = useDirectMove();
  const [amphibiousFrom, setAmphibiousFrom] = React.useState<string>("");
  const [amphibiousTo, setAmphibiousTo] = React.useState<string>("");
  const [amphibiousUnitIds, setAmphibiousUnitIds] = React.useState<string[]>([]);
  const [transportFrom, setTransportFrom] = React.useState<string>("");
  const [transportTo, setTransportTo] = React.useState<string>("");
  const [transportLand, setTransportLand] = React.useState<string>("");
  const [interceptPort, setInterceptPort] = React.useState<string>("");
  // A test/SSR renderer may mock useContext without a provider; the default equals this fallback.
  const me = viewer ? G.powers[viewer] : null;
  const phase = G.phase;
  const active = G.activePower;
  const isActive = viewer !== null && viewer === active;
  const eliminated = me?.eliminated === true;
  // The local shells publish a one-step undo; the filtered view says whether this
  // seat owns the last point.  A finished match offers none (the master refuses
  // every action after gameover); a battle is a report, so the dock stays reachable.
  const canUndo = !G.settlementReviews?.length && undoAvailableIn(plugins) && viewer !== null && !eliminated && !isBotViewer && G.result === null;
  const pending = G.pending;
  const canDecide = !G.settlementReviews?.length && pending !== null && viewer !== null && pending.power === viewer && !isBotViewer && !eliminated && isConnected !== false && !G.result;
  const war = G.war;
  const gw = G.gw;
  const battle = G.battle;
  // When a war (or the Great War) starts, bring its panel into view once, without
  // fighting a later manual switch: a declaration that left the reader on Orders
  // looked like it had done nothing.
  const warWasActive = React.useRef(war !== null || gw !== null);
  React.useEffect(() => {
    const hasWar = war !== null || gw !== null;
    if (hasWar && !warWasActive.current) {
      // The phone's War body only shows while its sheet is open, so the same edge
      // brings the sheet up at half height; a reader who collapses it stays collapsed.
      setMobileTab("war");
      if (isPhone) {
        setTrayOpen(true);
        setTrayExpanded(false);
      } else setPanelOpen(true);
    }
    const warEnded = !hasWar && warWasActive.current;
    if (warEnded) {
      // 17.0: the war is over and the board returns to the normal turn; a reader
      // still parked on the War page comes back to the page they had chosen.
      if (chosenPage.current === "war") setMobileTab("orders");
      else setMobileTab(chosenPage.current);
    }
    warWasActive.current = hasWar;
  }, [war, gw, isPhone]);

  // A finished bot war leaves the War body in front, hiding the Orders tab.  Bring
  // Orders back once on the false→true edge of "this viewer holds the impulse", so a
  // deliberate switch during one's own turn stays.
  const viewerHoldsImpulse = viewer !== null && G.activePower === viewer
    && (G.phase === "action" || G.phase === "wartime");
  const viewerHeldImpulse = React.useRef(false);
  React.useEffect(() => {
    if (viewerHoldsImpulse && !viewerHeldImpulse.current && !war && !gw) {
      setMobileTab(chosenPage.current === "war" ? "orders" : chosenPage.current);
    }
    viewerHeldImpulse.current = viewerHoldsImpulse;
  }, [viewerHoldsImpulse, war, gw]);

  // A decision arriving on a phone brings the bottom sheet up to half height on
  // Orders, on the false→true edge only, so a collapsed sheet stays collapsed and
  // nothing jumps when the decision clears.  Desktop's tray is untouched.  The
  // page the reader was on is remembered and restored once the interruption ends,
  // unless the reader deliberately changed the page or the sheet meanwhile.
  const decisionOwed = Boolean(pending || battle || G.result);
  const decisionWasOwed = React.useRef(decisionOwed);
  const interruptedPage = React.useRef<{tab: MobileTab; trayOpen: boolean; trayExpanded: boolean} | null>(null);
  React.useEffect(() => {
    // Phone only: desktop's tray is the bottom hand bar, not the phone sheet, and
    // a decision is answered in its dialog, so raising the hand under it would be
    // a dead open.  A reader parked on History keeps their page on both shells: the
    // dock tab and the strip's "!" still name the owed decision, and nothing is
    // forced, so no restore is remembered either.
    if (isPhone && forcesDecisionPage(decisionOwed, decisionWasOwed.current, readingRef.current)) {
      interruptedPage.current = pageSnapshot(mobileTab, trayOpen, trayExpanded);
      setTrayOpen(true);
      setTrayExpanded(false);
      setMobileTab("orders");
    } else if (!decisionOwed && decisionWasOwed.current && interruptedPage.current !== null) {
      const saved = interruptedPage.current;
      interruptedPage.current = null;
      // Only restore the page we forced; a manual tab, collapsed sheet or
      // expanded sheet during the interruption is the reader's choice.
      if (pageStillForced(pageSnapshot(mobileTab, trayOpen, trayExpanded))) {
        setMobileTab(saved.tab);
        setTrayOpen(saved.trayOpen);
        setTrayExpanded(saved.trayExpanded);
      }
    }
    decisionWasOwed.current = decisionOwed;
  }, [decisionOwed, isPhone, mobileTab, trayOpen, trayExpanded]);

  const warBelligerents = war
    ? [...new Set([war.attacker, war.defender, ...war.attackerAllies, ...war.defenderAllies])]
    : [];
  const isPrincipal = viewer !== null && war !== null && (viewer === war.attacker || viewer === war.defender);
  const isBelligerent = viewer !== null && warBelligerents.includes(viewer);

  const cpBudget = (): number => viewer === null ? 0 : cpBudgetFor(G, viewer);
  const canAct = !G.settlementReviews?.length && isConnected !== false && viewer !== null && !eliminated && !isBotViewer && isActive && pending === null &&
    (phase === "action" || phase === "wartime" || (phase === "gwManeuver" && !gw?.neutralImpulses));
  const canSpend = (cost: number): boolean => canAct && cpBudget() >= cost;
  const canActionCard = !G.settlementReviews?.length && viewer !== null && !eliminated && !isBotViewer && isActive && phase === "action" && pending === null;
  const canPhaseAct = viewer !== null && !eliminated && !isBotViewer && (phase === "end" || phase === "gwPlanning" ? true : isActive);
  const forcedPass = viewer !== null ? passRestriction(G, viewer).forced : false;
  const forcedCardIds = viewer !== null ? passRestriction(G, viewer).cards.map((c) => c.card) : [];
  const forcedGwCard = viewer !== null && phase === "gwManeuver" && G.powers[viewer].gwCard
    ? passRestriction(G, viewer, [G.powers[viewer].gwCard as string]).forced
    : false;
  const forcedPassTitle = bi(actualLocale,
    "A card in hand forbids passing (The Dual Monarchy / Exhaustion). Play it for CP or its event first.",
    "手中有禁止停牌的牌（二元君主国 / 精疲力竭）。请先作为 CP 或事件打出。");
  // 12.0 has no "end my impulse" action: one button finishes a used impulse and skips an
  // unused one; only the unused case can be illegal (full hand, home card or mandatory event).
  const actedThisImpulse = viewer !== null && hasActedThisImpulse(G, viewer);
  const passBlocked = viewer !== null && phase === "action" && !actedThisImpulse && !canPassNow(G, viewer);
  const passBlockedTitle = bi(actualLocale,
    "Passing needs at most one card in hand (two for the UK), with no home card or mandatory event.",
    "停牌需要手牌不超过 1 张（英国 2 张），且不能持有本国牌或强制事件。");
  // 27.1/27.3: the Great War's own exit lives in the pinned dock too, so a dock-only
  // reader is never left with no visible way to end an impulse.
  const gwImpulseProblem = viewer !== null && phase === "gwManeuver" ? gwFinishImpulseProblem(G, viewer) : null;
  const gwImpulseActed = viewer !== null && phase === "gwManeuver"
    ? currentGwImpulse(G, viewer).acted === true || Boolean(G.gw?.neutralImpulses)
    : false;
  const canGwEndTurnNow = viewer !== null && phase === "gwManeuver" && gwCanEndTurn(G, viewer);
  // In the hotseat shell only the seat in front is the reader's; any other seat's
  // board (if it renders) is read-only, never offered the reader's controls.
  const isCurrentSeat = !hotseat || !hasSeatUi || seatUi.currentSeat === viewer;
  const phaseReady = isCurrentSeat && isConnected !== false && !isBotViewer && !G.settlementReviews?.length &&
    viewer !== null && !eliminated && pending === null && battle === null && G.result === null;
  const hasPhaseButtons = phaseReady && (
    (phase === "prep" || phase === "diplomacy") ? canPhaseAct
      : phase === "action" ? isActive
        : phase === "end" ? !me?.flags.endDone
          : phase === "gwPlanning" ? true
            : phase === "gwManeuver" ? isActive
              : false
  );
  // The one-step undo (local shells only).  It sits in the pinned dock with the phase
  // buttons, because a misclick often opens a decision or a battle and the dock is
  // where that is taken back; last in the row so it is never primary-styled, and not
  // arm-then-confirm because undo is itself the recovery, with no redo to lose.
  const undoAction: PhaseAction[] = canUndo
    ? [{
        key: UNDO_MOVE,
        label: t.undo,
        title: t.undoTitle,
        testId: "ie-undo",
        onClick: () => doAction(() => moves[UNDO_MOVE](), {label: t.undo}),
      }]
    : [];
  // 6.0 / 9.1: the diplomacy home-card selection is its own step after negotiation;
  // the same test `HandChoices` uses, so dock button and dialog cannot disagree.
  const homeCardChoicePending = phase === "diplomacy" && me !== null &&
    me.homeCards.length > 0 && me.selectedHomeCard === null && me.flags.homeChosen !== true;
  // 9.1: negotiation runs before the home-card step, so the home card waits until
  // every surviving seat has ended its negotiation, while "finish negotiating" is
  // offered to every seat, not only the one whose diplomacy turn it is.
  const negotiationConcludedNow = negotiationConcluded(G);
  const negotiationsOwed = viewer !== null && !negotiationDoneFor(G, viewer);
  const canFinishNegotiation = phaseReady && phase === "diplomacy" && negotiationsOwed;
  // Limited war phase advances ride the same phase-action row as every other
  // phase: the guide bar's primary button and the War page cannot diverge. The
  // gates are the engine's own (`holdsWarImpulse`, `warPassBudgetBlocked`, ...).
  const warGateReady = phaseReady && phase === "wartime" && war !== null && gw?.active !== true;
  const warGates = warGateReady ? warOperationGates(G, viewer) : [];
  const warGate = (key: WarOperationKey): WarOperationGate | undefined =>
    warGates.find((entry) => entry.key === key);
  const limitedWarPhaseActions: PhaseAction[] = [
    ...(["finishWarDefense", "startWarManeuver", "passWar", "resolveWar"] as const).flatMap((key): PhaseAction[] => {
      const gate = warGate(key);
      if (gate === undefined || !gate.visible) return [];
      const acted = viewer !== null && G.powers[viewer].flags.warCpSpentThisImpulse === true;
      const label = key === "finishWarDefense"
        ? t.finishWarDefense
        : key === "startWarManeuver"
          ? t.startWar
          : key === "passWar"
            ? warOperationLabel(actualLocale, key, acted)
            : warOperationLabel(actualLocale, key, acted);
      const reason = warRestrictionText(actualLocale, gate.restriction);
      const move = key === "finishWarDefense"
        ? () => moves.finishWarDefenseSetup()
        : key === "startWarManeuver"
          ? () => moves.startWarManeuver()
          : key === "passWar"
            ? () => moves.passWarMove()
            : () => moves.resolveWar();
      const testId = key === "finishWarDefense"
        ? "ie-war-finish-defense"
        : key === "startWarManeuver"
          ? "ie-war-start-maneuver"
          : key === "passWar"
            ? "ie-war-pass"
            : "ie-war-resolve";
      return [{
        key,
        label,
        testId,
        disabled: !gate.enabled,
        title: !gate.enabled ? reason : undefined,
        confirm: true,
        // 12.17.2: finishing the setup closes 13.7's budget card, the defended calls
        // of 14.0 and 13.6's surrender, so the armed label says what the click ends.
        ...(key === "finishWarDefense"
          ? {
              confirmLabel: bi(actualLocale,
                "Confirm: close this war's 13.7 budget card, the defender's 14.0 calls and 13.6 surrender, then the attacker starts maneuver.",
                "确认：关闭本战的 13.7 预算牌、防守方 14.0 召集盟友与 13.6 投降窗口，随后由进攻方开始机动。"),
            }
          : {}),
        onClick: () => doAction(move, {label, reason}),
      }];
    }),
  ];
  // Buttons that end or continue the phase step belong in the pinned dock with the
  // pending decisions: neither may be pushed below the fold by a tall map or long hand.
  const phaseActions: PhaseAction[] = [
    ...(canFinishNegotiation
      ? [{
          key: "finishNegotiation",
          label: bi(actualLocale, "Finish negotiating", "结束谈判"),
          testId: "ie-finish-negotiation",
          onClick: () => doAction(() => moves.finishNegotiation(), {label: bi(actualLocale, "Finish negotiating", "结束谈判")}),
        }]
      : []),
    ...(hasPhaseButtons ? [
    ...(phase === "prep" && canPhaseAct && !me?.flags.prepDone
      ? [{key: "finishPrep", label: t.finishPrep, testId: "ie-finish-prep", onClick: () => doAction(() => moves.finishPrep(), {label: t.finishPrep})}]
      : []),
    ...(phase === "diplomacy" && canPhaseAct && homeCardChoicePending && negotiationConcludedNow && pending === null && battle === null && G.result === null
      // 9.1/11.0: negotiation runs before the home card, so the player opens the choice
      // (never raised over the table); a decision or battle already owns the board.
      ? [{key: "chooseHomeCard", label: bi(actualLocale, "Choose home card", "选择本国牌"), testId: "ie-open-home-card", onClick: () => setHomeCardDialogOpen(true)}]
      : []),
    ...(phase === "diplomacy" && canPhaseAct && me?.selectedHomeCard && negotiationConcludedNow
      // 6.0: once diplomacy ends there is no way back, so it confirms.
      ? [{key: "endDiplomacy", label: t.endDiplomacy, testId: "ie-end-diplomacy", confirm: true, onClick: () => doAction(() => moves.endDiplomacy(), {label: t.endDiplomacy})}]
      : []),
    ...(phase === "action" && isActive && !eliminated
      ? [{
          key: "pass",
          // 12.0: one move, two readings — a seat that acted is handing over a used
          // impulse, one that has not is passing, and the hand restriction decides.
          label: actedThisImpulse ? t.endImpulse : t.pass,
          testId: "ie-pass",
          disabled: passBlocked,
          title: passBlocked ? forcedPass ? forcedPassTitle : passBlockedTitle : undefined,
          // 12.0: ending the impulse hands the turn over; undo does not exist.
          confirm: true,
          onClick: () => doAction(() => moves.pass(), {label: actedThisImpulse ? t.endImpulse : t.pass, reason: passBlocked ? passBlockedTitle : undefined}),
        }]
      : []),
    ...(phase === "end" && canPhaseAct
      ? [{key: "endPhaseTurn", label: t.continue, testId: "ie-end-phase-turn", confirm: true, onClick: () => doAction(() => moves.endPhaseTurn(), {label: t.continue})}]
      : []),
    // 26.0/27.0: the GW tutorial opens on planning only so cards and budgets are dealt.
    ...(phase === "gwPlanning" && pending === null && battle === null && G.result === null
      ? [{
          key: "endGwPlanning",
          label: bi(actualLocale, "Start GW maneuver", "开始大战机动"),
          testId: "ie-gw-start-dock",
          confirm: true,
          onClick: () => doAction(() => moves.endGwPlanningMove(), {label: bi(actualLocale, "Start GW maneuver", "开始大战机动")}),
        }]
      : []),
    // 27.1: the one impulse exit; refused while the budget action is owed (a war
    // budget above 2 may not pass) or Exhaustion is in hand, with the printed reason.
    ...(phase === "gwManeuver" && isActive && pending === null && battle === null && G.result === null
      ? [
          {
            key: "gwPass",
            label: gwImpulseActed ? bi(actualLocale, "End impulse", "结束行动轮") : t.gwPass,
            testId: "ie-gw-pass-dock",
            disabled: gwImpulseProblem !== null,
            title: gwImpulseReasonText(actualLocale, gwImpulseProblem),
            confirm: true,
            onClick: () => doAction(() => moves.gwPass(), {
              label: gwImpulseActed ? bi(actualLocale, "End impulse", "结束行动轮") : t.gwPass,
              reason: gwImpulseReasonText(actualLocale, gwImpulseProblem),
            }),
          },
          ...(canGwEndTurnNow
            ? [{
                key: "gwEndTurn",
                label: t.gwEnd,
                testId: "ie-gw-end-dock",
                confirm: true,
                onClick: () => doAction(() => moves.gwEndTurn(), {label: t.gwEnd}),
              }]
            : []),
        ]
      : []),
    ] : []),
    ...limitedWarPhaseActions,
    // Last, so it never takes primary styling, and outside the gate: the point may belong to a just-demoted seat.
    ...(isCurrentSeat && isConnected !== false ? undoAction : []),
  ];

  // ------------------------------------------------------------- 33.x national actions
  const nationalActionPhase = viewer !== null && !eliminated && isActive && phase === "action" && pending === null;
  const auRightsEligible = nationalActionPhase && viewer === "AU"
    ? AU_NATIONALITIES.filter((nationality) => auRightsDecision(G, nationality).allowed)
    : [];
  // 33.4.1: the pickers list only an eligible nationality, and the derived value
  // follows, so a fully granted set leaves no stale target behind the button.
  const auReformValue = nationalActionPhase && viewer === "AU"
    ? pickActionTarget(auReformTarget, auRightsEligible, auRightsEligible)
    : "";
  const auReformDecision = auReformValue !== "" ? auRightsDecision(G, auReformValue) : null;
  const auCitizenEligible = nationalActionPhase && viewer === "AU"
    ? AU_NATIONALITIES.filter((nationality) => canGrantCitizenship(G, "AU", nationality, {sacrificeStability: auSacrifice}).allowed)
    : [];
  const auCitizenValue = nationalActionPhase && viewer === "AU"
    ? pickActionTarget(auCitizenTarget, auCitizenEligible, auCitizenEligible)
    : "";
  const auCitizenDecision = auCitizenValue !== ""
    ? canGrantCitizenship(G, "AU", auCitizenValue, {sacrificeStability: auSacrifice})
    : null;
  // 33.4: only an allied minor already holding a nationality with full AU citizenship
  // can be incorporated, so the picker lists legal targets only.
  const auIncorporateCandidates = nationalActionPhase && viewer === "AU"
    ? Object.values(SPACES)
        .filter((space) => {
          const control = G.spaces[space.id]?.control;
          return typeof control === "string" && !isPowerKey(control) && G.spaces[space.id]?.ally === "AU";
        })
        .map((space) => space.id)
        .filter((space) => auIncorporateDecision(G, space).allowed)
    : [];
  const auIncorporateEligible = auIncorporateCandidates.filter((space) => auIncorporateDecision(G, space).allowed);
  const auIncorporateValue = nationalActionPhase && viewer === "AU"
    ? pickActionTarget(auIncorporateTarget, auIncorporateCandidates, auIncorporateEligible)
    : "";
  const auIncorporate = auIncorporateValue !== "" ? auIncorporateDecision(G, auIncorporateValue) : null;
  const zouaveInPlay = Object.values(G.units).some((unit) => unit.kind === "zouave" && unit.owner === "FR");
  // 33.3: the rebuild is *in Algeria* — a controlled FR colonial key with no rebel
  // army.  The engine refuses it there, so the button must not offer it.
  const zouaveDestinationOk = eliteColonialEfDestinationAllowed(G, "algeria", "FR");
  const zouaveReason = zouaveInPlay
    ? bi(actualLocale, "The Zouaves are already in play.", "祖阿夫已在场上。")
    : !zouaveDestinationOk
      ? bi(actualLocale, "Algeria must be a controlled colonial key with no rebel army.", "阿尔及利亚必须是受控的殖民关键区，且没有叛军。")
      : cpBudget() < 1
        ? bi(actualLocale, "Needs 1 CP in this impulse.", "本行动轮需要 1 CP。")
        : undefined;
  const tsrrPhase = viewer !== null && !eliminated && isActive && (phase === "action" || phase === "wartime") && pending === null;
  const tsrrArmies = tsrrPhase && viewer !== null
    ? Object.values(G.units).filter((unit) => unit.owner === viewer && TSRR_RAIL_ARMY_KINDS.includes(unit.kind) && unit.space && TSRR_ROUTE.includes(unit.space))
    : [];
  const tsrrUnitValue = tsrrPhase && viewer !== null
    ? pickActionTarget(tsrrUnitId, tsrrArmies.map((unit) => unit.id), tsrrArmies.map((unit) => unit.id))
    : "";
  const tsrrFrom = tsrrUnitValue !== "" ? G.units[tsrrUnitValue]?.space ?? null : null;
  const tsrrDestinations = tsrrFrom !== null ? TSRR_ROUTE.filter((space) => space !== tsrrFrom) : [];
  const tsrrToValue = tsrrFrom !== null ? pickActionTarget(tsrrTo, tsrrDestinations, tsrrDestinations) : "";
  const tsrrDecision = tsrrUnitValue !== "" && tsrrToValue !== ""
    ? tsrrRail(G, viewer as Power, tsrrUnitValue, tsrrToValue)
    : null;
  const showNationalActions = viewer !== null && (
    (nationalActionPhase && (viewer === "FR" || viewer === "AU" || viewer === "RU")) || tsrrArmies.length > 0
  );
  const needsCp = (cost: number): string => bi(actualLocale, `Needs ${cost} CP in this impulse.`, `本行动轮需要 ${cost} CP。`);
  // 33.4.1: with no eligible nationality the picker is empty, so the button must
  // still say why — the empty list is a rule state, not "nothing selected".
  const auRightsEmptyReason = (): string =>
    auCitizenshipBlocked(G)
      ? bi(actualLocale, "AU cannot grant rights this turn (A85).", "本回合不能授予权利（A85）。")
      : bi(actualLocale, "All eight nationalities already hold rights or full citizenship.", "八个民族均已获得权利或完整公民权。");
  const auCitizenEmptyReason = (): string => {
    const p = G.powers.AU;
    if (auCitizenshipBlocked(G)) return bi(actualLocale, "AU cannot grant citizenship this turn (A85).", "本回合不能授予公民权（A85）。");
    if (p.citizenship.length >= 8) return bi(actualLocale, "All eight nationalities are already full citizens.", "八个民族均已是完整公民。");
    if (p.rights.length === 0) return bi(actualLocale, "No nationality has rights yet: grant Reforms first.", "尚无民族获得权利：请先改革。");
    if (auSacrifice && p.stability === 0) return bi(actualLocale, "AU has no stability to spend for the +2 DRM.", "奥匈没有稳定度可用于 +2 DRM。");
    return bi(actualLocale, "Every nationality with rights is already a full citizen.", "已获权利的民族都已是完整公民。");
  };
  const auReformReason = auReformDecision === null
    ? (nationalActionPhase && viewer === "AU" ? auRightsEmptyReason() : undefined)
    : auReformDecision.allowed !== true
      ? engineReasonText(actualLocale, auReformDecision.reasons.join(" · "))
      : cpBudget() < 3 ? needsCp(3) : undefined;
  const auCitizenReason = auCitizenDecision === null
    ? (nationalActionPhase && viewer === "AU" ? auCitizenEmptyReason() : undefined)
    : auCitizenDecision.allowed !== true
      ? engineReasonText(actualLocale, auCitizenDecision.reasons.join(" · "))
      : cpBudget() < 3 ? needsCp(3) : undefined;
  // 33.4: show the citizenship roll the 3 CP buys — base 3+, +1 per citizen, -2 with
  // the stability sacrifice — rather than leaving it to be recomputed.
  const auCitizenRoll = auCitizenDecision === null
    ? null
    : {
        difficulty: auCitizenDecision.difficulty,
        rollNeeded: auCitizenDecision.rollNeeded,
        guaranteed: auCitizenDecision.guaranteed,
        impossible: auCitizenDecision.impossible,
      };
  const auIncorporateReason = auIncorporate === null
    ? bi(actualLocale, "No allied minor power is eligible.", "没有符合条件的盟国小国。")
    : auIncorporate.allowed !== true
      ? engineReasonText(actualLocale, auIncorporate.reasons.join(" · "))
      : cpBudget() < 3 ? needsCp(3) : undefined;
  const tsrrReason = tsrrArmies.length === 0
    ? bi(actualLocale, "No army is on the Trans-Siberian Railroad.", "西伯利亚铁路上没有军团。")
    : tsrrDecision !== null && tsrrDecision.allowed !== true
      ? engineReasonText(actualLocale, tsrrDecision.reasons.join(" · "))
      : undefined;
  // NG-38 Eastern Ambitions' printed special: RU reveals the goal with 3 CP and takes Manchuria or Korea, once.
  const easternAmbitionsPhase = viewer === "RU" && !eliminated && isActive &&
    (phase === "action" || phase === "wartime") && pending === null;
  const easternAmbitionsTargets: SpaceId[] = easternAmbitionsPhase ? ["manchuria", "korea"] : [];
  const easternAmbitionsValue = easternAmbitionsPhase
    ? pickActionTarget(easternAmbitionsTargetId, easternAmbitionsTargets, easternAmbitionsTargets)
    : "";
  const easternAmbitionsDecision = easternAmbitionsPhase && easternAmbitionsValue !== ""
    ? easternAmbitionsDecisionFn(G, "RU", easternAmbitionsValue)
    : null;
  const easternAmbitionsReason = easternAmbitionsDecision === null
    ? easternAmbitionsPhase
      ? bi(actualLocale, "Eastern Ambitions is not in hand or is already revealed.", "手中没有“东方野心”，或已揭示。")
      : undefined
    : easternAmbitionsDecision.allowed !== true
      ? engineReasonText(actualLocale, easternAmbitionsDecision.reasons.join(" · "))
      : cpBudget() < 3 ? needsCp(3) : undefined;
  const jihadDecision = battle !== null ? jihadUse(G, "OT", battle) : null;
  const jihadReason = jihadDecision !== null && jihadDecision.allowed !== true
    ? engineReasonText(actualLocale, jihadDecision.reasons.join(" · "))
    : undefined;
  const polishOwner = viewer === null ? null : polishController(G);
  const polishArmyDecision = viewer !== null && selected !== null && phase === "action" && polishOwner === viewer
    ? polishRecruitDecision(G, viewer, "army", selected, 2)
    : null;
  const polishReserveDecision = viewer !== null && phase === "action" && polishOwner === viewer
    ? polishRecruitDecision(G, viewer, "reserveArmy", null, 2)
    : null;

  // ------------------------------------------------------- 19.10 / 19.1 naval controls
  const lastLog = G.log[G.log.length - 1];
  const lastNavalBox: SpaceId | null = (() => {
    if (!lastLog || lastLog.turn !== G.turn) return null;
    const destination = (): SpaceId | null => {
      if (lastLog.key === "navalMove" && typeof lastLog.args?.to === "string") return lastLog.args.to as SpaceId;
      if (lastLog.key === "gwManeuverAction" && lastLog.args?.kind === "naval" && typeof lastLog.args?.to === "string") {
        return lastLog.args.to as SpaceId;
      }
      return null;
    };
    const box = destination();
    return box !== null && isNavalBox(box) ? box : null;
  })();
  const lastNavalMover: Power | null = lastNavalBox !== null && lastLog?.power !== undefined ? lastLog.power : null;

  // 27.5 lists naval movement in the GW, and 19.10's assault is one: the Historical GW's UK restriction (p. 7) needs this control.
  const amphibiousVisible = viewer !== null && !eliminated && (phase === "action" || phase === "wartime" || phase === "gwManeuver") && pending === null;
  const ownLoadedArmyAt = (space: SpaceId): boolean =>
    G.spaces[space]?.units.some((id) => {
      const unit = G.units[id];
      return unit !== undefined && unit.owner === viewer && isArmyKind(unit.kind) && !unit.naval;
    }) ?? false;
  const amphibiousOrigins: SpaceId[] = !amphibiousVisible || viewer === null
    ? []
    : Object.values(SPACES)
        .filter((def) => {
          if (!ownLoadedArmyAt(def.id)) return false;
          if (isNavalBox(def.id)) return true;
          return (def.ports?.length ?? 0) > 0 && friendlySpace(G, def.id, viewer);
        })
        .map((def) => def.id);
  const amphibiousFromValue = pickActionTarget(amphibiousFrom, amphibiousOrigins, amphibiousOrigins);
  const amphibiousTargets: SpaceId[] = React.useMemo(() => {
    if (!amphibiousVisible || viewer === null || amphibiousFromValue === "") return [];
    const boxes = isNavalBox(amphibiousFromValue) ? [amphibiousFromValue] : portBoxes(amphibiousFromValue);
    return Object.values(SPACES)
      .filter((def) => !isNavalBox(def.id) && (def.ports?.length ?? 0) > 0)
      .filter((def) => (def.ports ?? []).some((box) => boxes.includes(box)))
      .filter((def) => !friendlySpace(G, def.id, viewer))
      .map((def) => def.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amphibiousVisible, viewer, amphibiousFromValue, G.spaces]);
  const amphibiousToValue = pickActionTarget(amphibiousTo, amphibiousTargets, amphibiousTargets);
  const amphibiousBox: SpaceId | null = (() => {
    if (amphibiousFromValue === "" || amphibiousToValue === "") return null;
    if (isNavalBox(amphibiousFromValue)) {
      return portBoxes(amphibiousToValue).includes(amphibiousFromValue) ? amphibiousFromValue : null;
    }
    return portBoxes(amphibiousFromValue).find((box) => portBoxes(amphibiousToValue).includes(box)) ?? null;
  })();
  const amphibiousArmies: string[] = amphibiousBox === null || viewer === null
    ? []
    : Object.values(G.units)
        .filter((unit) => unit.owner === viewer && !unit.naval && isArmyKind(unit.kind) && (unit.space === amphibiousBox || unit.space === amphibiousFromValue))
        .map((unit) => unit.id);
  const chosenAmphibiousArmies = amphibiousUnitIds.filter((id) => amphibiousArmies.includes(id));
  const amphibiousArmyValue = chosenAmphibiousArmies.length > 0
    ? chosenAmphibiousArmies.slice(0, 2)
    : amphibiousArmies.slice(0, 2);
  const amphibiousCheck = amphibiousVisible && viewer !== null
    ? amphibiousAssaultCheck(G, viewer, amphibiousFromValue, amphibiousToValue, amphibiousArmyValue)
    : null;
  const amphibiousPhaseOk = phase === "action" || phase === "gwManeuver" ? isActive : phase === "wartime" ? isBelligerent : false;
  const amphibiousReason = amphibiousCheck === null
    ? undefined
    : amphibiousOrigins.length === 0
      ? bi(actualLocale, "No friendly army is loaded in a port or naval box.", "没有已装载于港口或海域的友方军团。")
      : amphibiousReasonText(actualLocale, amphibiousCheck);
  const amphibiousCanGo = amphibiousCheck?.ok === true && amphibiousPhaseOk;
  const toggleAmphibiousArmy = (id: string, checked: boolean): void => {
    const base = amphibiousArmyValue;
    const next = checked
      ? (base.includes(id) ? base : [...base, id]).slice(0, 2)
      : base.filter((entry) => entry !== id);
    setAmphibiousUnitIds(next);
  };

  // ------------------------------------------------------- 12.3 naval transport
  const transportVisible = viewer !== null && !eliminated && pending === null && battle === null &&
    (phase === "action" || phase === "wartime" || phase === "gwManeuver");
  const transportMajor = viewer !== null ? gwAllyImpulseFor(G, viewer) : null;
  const transportOwns = (owner: string | undefined): boolean =>
    viewer !== null && (owner === viewer || (transportMajor !== null && owner === transportMajor));
  const transportable = (id: string): boolean => {
    const unit = G.units[id];
    return unit !== undefined && transportOwns(unit.owner) && unit.naval !== true && isArmyKind(unit.kind) && Boolean(unit.space);
  };
  const transportOrigins: SpaceId[] = !transportVisible || viewer === null
    ? []
    : [...new Set(Object.values(G.units).filter((unit) => transportable(unit.id)).map((unit) => unit.space as SpaceId))]
        .filter((space) => G.spaces[space] && (isNavalBox(space) || portBoxes(space).length > 0))
        .sort();
  const transportFromValue = pickActionTarget(transportFrom, transportOrigins, transportOrigins);
  const transportLands = transportFromValue === "" || viewer === null
    ? []
    : Object.values(G.units).filter((unit) => transportable(unit.id) && unit.space === transportFromValue).map((unit) => unit.id);
  const transportLandValue = pickActionTarget(transportLand, transportLands, transportLands);
  const transportFleet = transportFromValue === "" || viewer === null
    ? []
    : Object.values(G.units)
        .filter((unit) => transportOwns(unit.owner) && unit.naval === true && unit.space === transportFromValue)
        .map((unit) => unit.id);
  const transportReachableFrom = (target: SpaceId): boolean =>
    viewer !== null && transportLandValue !== "" &&
    planNavalTransport(
      G,
      viewer,
      G.units[transportLandValue],
      transportFleet.map((id) => G.units[id]),
      target,
    ).ok;
  const transportTargets: SpaceId[] = React.useMemo(
    () => !transportVisible || viewer === null || transportLandValue === ""
      ? []
      : Object.values(SPACES)
          .filter((def) => !isNavalBox(def.id) && (def.ports?.length ?? 0) > 0 && def.id !== transportFromValue)
          .filter((def) => transportReachableFrom(def.id))
          .map((def) => def.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transportVisible, viewer, transportLandValue, transportFromValue, transportFleet.join(","), G.spaces],
  );
  const transportToValue = pickActionTarget(transportTo, transportTargets, transportTargets);
  const transportCheck = transportVisible && viewer !== null
    ? navalTransportCheck(G, viewer, transportLandValue, transportFleet, transportToValue)
    : null;
  const transportPhaseOk = phase === "action" ? isActive
    : phase === "wartime" ? isActive && war?.status === "maneuver"
      : phase === "gwManeuver" ? isActive
        : false;
  const transportReason = transportCheck === null
    ? undefined
    : transportOrigins.length === 0
      ? bi(actualLocale, "No land unit is in a friendly port or naval box.", "没有位于友好港口或海域的陆军单位。")
      : transportTargets.length === 0
        ? bi(actualLocale, "No friendly port is reachable with this force.", "该部队没有可抵达的友好港口。")
        : transportReasonText(actualLocale, transportCheck.reason);
  const transportCanGo = transportCheck?.ok === true && transportPhaseOk;

  const adjacentPortsToBox: SpaceId[] = lastNavalBox === null
    ? []
    : Object.values(SPACES).filter((def) => (def.ports ?? []).includes(lastNavalBox)).map((def) => def.id);
  const ownAdjacentPorts = viewer === null ? [] : adjacentPortsToBox.filter((id) => friendlySpace(G, id, viewer));
  const interceptPorts = ownAdjacentPorts.length > 0 ? ownAdjacentPorts : adjacentPortsToBox;
  const interceptPortValue = pickActionTarget(interceptPort, interceptPorts, interceptPorts);
  const interceptCheck = lastNavalBox !== null
    ? navalInterceptCheck(G, viewer, interceptPortValue, lastNavalBox)
    : null;
  const interceptReason = interceptCheck === null ? undefined : interceptReasonText(actualLocale, interceptCheck);
  const interceptVisible = lastNavalBox !== null && viewer !== null && !eliminated;

  // --------------------------------------------------- Orders panel page state
  /** A naval flow is on offer: the fourth page exists only while it is. */
  const navalVisible = amphibiousVisible || transportVisible || interceptVisible;
  // An interception window is short and belongs to the defender, so it pulls its page
  // to the front when it opens; a closing window must not leave the panel on a page
  // that no longer exists (`OrdersPanel` also falls back; this keeps state honest).
  const interceptWasVisible = React.useRef(interceptVisible);
  React.useEffect(() => {
    if (interceptVisible && !interceptWasVisible.current) setOrdersTab("naval");
    else if (!navalVisible && ordersTab === "naval") setOrdersTab("actions");
    interceptWasVisible.current = interceptVisible;
  }, [interceptVisible, navalVisible, ordersTab]);

  React.useEffect(() => { (window as any).__IE_STATE__ = G; }, [G]);
  React.useEffect(() => { setConfirmSurrender(false); }, [selected]);
  React.useEffect(() => { setConfirmSurrender(false); }, [war?.status, war?.attacker, war?.defender]);
  React.useEffect(() => { dispatch({type: "reset"}); }, [phase]);

  // ------------------------------------------------------------------ bot auto-submit (Rule 34)
  // This board's seat, when it is a bot and the reader may only watch.  Hotseat seats
  // not in front render no interface (see `board.tsx`) and are driven by the same hook,
  // so rule, timing and refusal fallback live once in `botDriver.ts`.  An online match
  // lists its bots in `G.bots` and the server drives them (`src/game/ieBotDriver.ts`), so
  // this is gated on `hotseat`; `botSeats` still feeds the badge and read-only flags.
  useBotAutoSubmit({
    G: seatState,
    ctx,
    moves,
    viewer,
    enabled: hotseat && viewer !== null && botSeats.has(viewer) && !eliminated,
  });


  const selectedState = selected ? G.spaces[selected] : null;
  const selectedUnitDef = selectedUnit ? G.units[selectedUnit] : undefined;
  const commandedOwner = viewer === null ? null : gwAllyImpulseFor(G, viewer) ?? viewer;
  const commandsSelected = (unit: Unit): boolean => unitIsCommanded(G, viewer, unit, phase);
  const ownUnitsInSelected = selectedState
    ? selectedState.units.map((id) => G.units[id]).filter((u): u is Unit => u !== undefined && viewer !== null && commandsSelected(u))
    : [];
  const ownLandInSelected = ownUnitsInSelected.filter((u) => !u.naval);
  const ownNavalInSelected = ownUnitsInSelected.filter((u) => u.naval);

  const enemyLandTargetsFrom = (from: SpaceId | null): SpaceId[] => {
    if (!from || viewer === null) return [];
    // The engine's own gate, not a neighbour guess: a ring means the click starts a
    // battle.  A bare neighbour test rang spaces the move then refused (a trench
    // attacked from outside, a unit just deployed, a GW trench without a full army).
    return legalLandBattleTargets(G, viewer, from, phase);
  };
  const enemyNavalTargetsFrom = (from: SpaceId | null): SpaceId[] => {
    if (!from || viewer === null) return [];
    // The shared naval gate, not a neighbour guess: a ring means the engine accepts the battle.
    return legalNavalBattleTargets(G, viewer, from);
  };
  const potentialLandTargets = enemyLandTargetsFrom(selected);
  const potentialNavalTargets = enemyNavalTargetsFrom(selected);

  /**
   * Every unit a direct counter click selects: the commands test is the board's own
   * (`unitIsCommanded`), so a controlled minor or a Great War ally's counters follow the
   * same rule as the panel's unit buttons.
   */
  const selectToken = React.useCallback((space: SpaceId, unitIds: string[]) => {
    if (viewer === null) return;
    if (!commandedStack(G, viewer, space, unitIds).length) return;
    dispatch({type: "selectUnit", space, unit: unitIds[0], extra: unitIds.slice(1)});
  }, [G, viewer, phase, dispatch]);

  React.useEffect(() => {
    dispatch({type: "reset"});
  }, [viewer, phase, active, isConnected, pending?.id, Boolean(battle), directMove]);

  /**
   * The legal destinations of one unit. With direct movement on, the same click also
   * offers battles — but only past the row's own blocker, so an unaffordable or
   * off-phase battle never paints a ring the move would refuse.
   */
  const directIntentsFor = (unit: Unit, direct: boolean, ids = selectionSources): Map<SpaceId, DirectIntent[]> => {
    if (!canAct || viewer === null || !unit.space || !commandedStack(G, viewer, unit.space, ids).length) return new Map();
    if (phase === "gwManeuver" && !unit.naval && ids.length > 1) return new Map();
    const out = legalStackTargets(G, viewer, unit.space, ids) as Map<SpaceId, DirectIntent[]>;
    if (!direct || !unit.space) return out;
    if (directCost(G, viewer, Boolean(unit.naval), unit.naval ? "navalBattle" : "landBattle") === null) return out;
    const gate = {canAct, cp: cpBudget(), gw: phase === "gwManeuver"};
    if (unit.naval) {
      if (navalBattleBlocker(G, viewer, unit.space, phase, gate) === null) {
        addCombatTargets(out, "navalBattle", legalNavalBattleTargets(G, viewer, unit.space));
      }
    } else if (landBattleBlocker(G, viewer, unit.space, phase, gate) === null) {
      addCombatTargets(out, "landBattle", legalLandBattleTargets(G, viewer, unit.space, phase));
    }
    return out;
  };

  // The legal destinations come from the engine's predicates (`legalTargets.ts`), not a
  // neighbour heuristic: a ring means the engine will accept that move.
  const unitIntents: Map<SpaceId, DirectIntent[]> = React.useMemo(() => {
    if (!selectedUnitDef || !selectedUnitDef.space || viewer === null || !commandsSelected(selectedUnitDef)) return new Map();
    return directIntentsFor(selectedUnitDef, directMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [G, phase, viewer, selectedUnitDef, selectionSources, directMove, canAct]);
  const unitMoveTargets: SpaceId[] = React.useMemo(() => [...unitIntents.keys()], [unitIntents]);

  const pendingSpaceTargets: SpaceId[] = React.useMemo(
    () => (canDecide && pending
      ? pending.options.filter((o) => SPACES[o.id]).map((o) => o.id as SpaceId)
      : []),
    [canDecide, pending],
  );
  const battleTargets = [...enemyLandTargetsFrom(battleFrom), ...enemyNavalTargetsFrom(navalFrom)];

  const myOnMapArmies = viewer === null ? 0 : Object.values(G.units).filter((u) => u.owner === viewer && isArmyKind(u.kind) && u.space).length;
  const myForts = viewer === null ? 0 : Object.values(G.spaces).filter((s) => s.fort?.power === viewer).length;
  const myMinorAllies = viewer === null ? 0 : Object.values(G.spaces).filter((s) => s.ally === viewer).length;

  const hand = viewer ? G.powers[viewer].hand : [];
  const previousHand = React.useRef(hand);
  React.useEffect(() => {
    if (mobileTab === "hand" && previousHand.current.some((card) => !hand.includes(card))) {
      setMobileTab(!pending && !battle && !G.result && (war || gw?.active) ? "war" : "orders");
    }
    previousHand.current = hand;
  }, [hand, mobileTab, pending, battle, G.result, war, gw]);
  const handCounts = (G as unknown as {handCounts?: Partial<Record<Power, number>>}).handCounts ?? {};
  const goalCounts = (G as unknown as {goalCounts?: Partial<Record<Power, number>>}).goalCounts ?? {};

  /**
   * The rejection notice.  boardgame.io answers a refused move with a bare
   * `INVALID_MOVE` and does not advance `_stateID`, so the board wraps labelled moves,
   * remembers the counter and probes it (400 ms local, 4 s remote): advanced means it
   * happened, unmoved means refused, and the toast names the control and reason.
   */
  const latestStateId = React.useRef<number | undefined>(_stateID);
  latestStateId.current = _stateID;
  // A destructive map-click option arms first; a second click within ARM_MS resolves.
  const pendingArm = React.useRef<{pending: string; option: string; at: number} | null>(null);
  const feedbackTimers = React.useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  React.useEffect(() => () => {
    for (const timer of feedbackTimers.current) clearTimeout(timer);
    feedbackTimers.current.clear();
  }, []);
  const [toast, setToast] = React.useState<ModelValues["toast"]>(null);
  const dismissToast = React.useCallback(() => setToast(null), []);
  // The prep random discard's card is named in the seat's own log; tell the seat
  // which card just left its hand instead of letting it vanish silently.
  useRandomDiscardNotice(G.log, viewer, actualLocale, setToast);
  // A die the engine rolled for this seat (or for the table) either raises a
  // report dialog (the four bought-or-lost rolls, `RollNoticeModal`) or says
  // its result here; a bot's own rolls and other seats' stays in the log.
  useRollNoticeToast(G.log, isCurrentSeat ? viewer : null, actualLocale, setToast, !isBotViewer);

  const doAction: DoAction = React.useCallback((fn, describe?: MoveDescription) => {
    // Only the newest control matters: an older probe must not toast after the player moved on.
    for (const timer of feedbackTimers.current) clearTimeout(timer);
    feedbackTimers.current.clear();

    const before = latestStateId.current;
    const localBi = (en: string, zh: string) => bi(actualLocale, en, zh);
    try {
      fn();
    } catch (error) {
      // A move that throws synchronously never reached the engine; the notice still explains it.
      console.warn("illegal Imperial Elegy action", error);
      if (describe !== undefined) setToast(refusalNotice(describe, localBi));
      return;
    }
    if (describe === undefined || !canProbeRefusal(before)) return;

    const deadline = Date.now() + feedbackTimeoutMs(hotseat);
    const probe = () => {
      if (!moveWasRefused(before, latestStateId.current)) return;
      if (Date.now() < deadline) {
        const timer = setTimeout(() => {
          feedbackTimers.current.delete(timer);
          probe();
        }, FEEDBACK_POLL_MS);
        feedbackTimers.current.add(timer);
        return;
      }
      // The counter never moved: refused.  The toast is self-dismissing, keeping attention on the map.
      setToast(refusalNotice(describe, localBi));
    };
    const timer = setTimeout(() => {
      feedbackTimers.current.delete(timer);
      probe();
    }, FEEDBACK_POLL_MS);
    feedbackTimers.current.add(timer);
  }, [hotseat, actualLocale]);

  // ------------------------------------------------------------------ Rule 34 handover
  // A seat can be handed to the bot or taken back at any moment: the engine move writes
  // `G.bots`, so the online server driver and every board read the same list, and the
  // local shell also records it in its saved seat setup.
  //
  // Hidden while a decision or battle is open: handover mid-question would leave it with
  // a controller that cannot see it.
  const handoverBlocked = Boolean(G.settlementReviews?.length) || pending !== null || battle !== null || (!isBotViewer && botSeats.size >= POWERS.length - 1);
  const canHandOverSeat = allowSeatHandover && viewer !== null && !handoverBlocked &&
    typeof moves.setSeatBot === "function";
  const setSeatBot = React.useCallback((bot: boolean) => {
    if (!allowSeatHandover || viewer === null || handoverBlocked || typeof moves.setSeatBot !== "function") return;
    doAction(
      () => moves.setSeatBot(bot),
      {label: bi(actualLocale, bot ? "Hand this seat to the bot" : "Take this seat back", bot ? "交给机器人托管" : "收回席位")},
    );
    botContext?.setSeatBot?.(viewer, bot);
  }, [allowSeatHandover, botContext, viewer, handoverBlocked, moves, doAction, actualLocale]);

    const beginTargeting = React.useRef<(intent: Parameters<typeof interactionPrompt>[0], from: SpaceId, targets: SpaceId[], sources?: string[]) => void>(() => {});
  beginTargeting.current = (intent, from, targets, sources = []) => {
    dispatch({type: "beginTargeting", intent, from, sources, targets});
  };

  // The naval panels keep their select form (a keyboard fallback) and add a "pick on the
  // map" path: the same checks, but the destination is a ringed space.
  const beginAmphibiousTargeting = React.useCallback(() => {
    if (amphibiousFromValue === "" || amphibiousTargets.length === 0) return;
    beginTargeting.current("amphibious", amphibiousFromValue, amphibiousTargets, amphibiousArmyValue);
  }, [amphibiousFromValue, amphibiousTargets, amphibiousArmyValue]);
  const beginNavalTransportTargeting = React.useCallback(() => {
    if (transportLandValue === "" || transportToValue === "") return;
    beginTargeting.current("navalTransport", transportLandValue, transportTargets,
      [transportLandValue, ...transportFleet]);
  }, [transportLandValue, transportToValue, transportTargets, transportFleet]);
  const beginNavalInterceptTargeting = React.useCallback(() => {
    if (lastNavalBox === null || interceptPortValue === "") return;
    beginTargeting.current("navalIntercept", interceptPortValue, [lastNavalBox]);
  }, [lastNavalBox, interceptPortValue]);

  /** SpacePanel's "in this space" buttons enter targeting; only these clicks
   *  (and never a plain map click) can start a CP-spending action. */
  const setBattleFrom = React.useRef<(id: SpaceId | null) => void>(() => {});
  setBattleFrom.current = (id: SpaceId | null) => {
    if (id === null) { dispatch({type: "cancel"}); return; }
    if (viewer === null) return;
    // A row enabled a moment ago can still be refused now (the impulse passed, CP spent).
    // Arming an empty targeting mode would leave no rings and no explanation.
    const blocker = landBattleBlocker(G, viewer, id, phase, {canAct, cp: cpBudget(), gw: phase === "gwManeuver"});
    if (blocker !== null) {
      setToast(refusalNotice(
        {label: bi(actualLocale, "Land battle", "陆战"), reason: landBattleBlockerText(blocker, actualLocale)},
        (en, zh) => bi(actualLocale, en, zh),
      ));
      dispatch({type: "cancel"});
      return;
    }
    beginTargeting.current("landBattle", id, enemyLandTargetsFrom(id));
  };
  const setNavalFrom = React.useRef<(id: SpaceId | null) => void>(() => {});
  setNavalFrom.current = (id: SpaceId | null) => {
    if (id === null) { dispatch({type: "cancel"}); return; }
    if (viewer === null) return;
    // Same contract as `setBattleFrom`: re-ask at click time and say why.
    const blocker = navalBattleBlocker(G, viewer, id, phase, {canAct, cp: cpBudget(), gw: phase === "gwManeuver"});
    if (blocker !== null) {
      setToast(refusalNotice(
        {label: bi(actualLocale, "Naval battle", "海战"), reason: navalBattleBlockerText(blocker, actualLocale)},
        (en, zh) => bi(actualLocale, en, zh),
      ));
      dispatch({type: "cancel"});
      return;
    }
    beginTargeting.current("navalBattle", id, enemyNavalTargetsFrom(id));
  };
  /**
   * The Orders row's "Move selected units…": re-arm the rings for the current selection
   * and hold them open.  Same targets as soft mode, but armed (a miss is ignored rather
   * than moving the selection) because the player asked for a move.
   */
  const startMoveTargeting = React.useCallback(() => {
    if (viewer === null || selectedUnitDef === undefined || !selectedUnitDef.space) return;
    if (!commandsSelected(selectedUnitDef)) return;
    const intents = legalStackTargets(G, viewer, selectedUnitDef.space, selectionSources);
    if (intents.size === 0) return;
    const byTarget: Record<SpaceId, Parameters<typeof interactionPrompt>[0][]> = {};
    for (const [id, list] of intents) byTarget[id] = list;
    const first = [...intents.values()][0];
    dispatch({
      type: "beginTargeting",
      intent: first[0],
      from: selectedUnitDef.space,
      sources: selectionSources,
      targets: [...intents.keys()],
      byTarget,
    });
    // `commandsSelected` closes over G/phase; the selection is the trigger.
  }, [G, phase, viewer, selectedUnitDef, selectionSources]);
  const setSelectedUnit = React.useCallback((id: string | null) => {
    if (id === null) {
      if (interaction.kind === "unit") dispatch({type: "selectSpace", space: interaction.space});
      else if (interaction.kind === "targeting") dispatch({type: "cancel"});
      return;
    }
    if (selected !== null) dispatch({type: "selectUnit", space: selected, unit: id});
  }, [dispatch, interaction, selected]);
  /**
   * Add/remove one unit from the current selection.  Selecting a whole stack is what
   * makes one click a whole move: 12.15 moves all land units for 1 CP, 16.1 the fleet.
   */
  const toggleUnitSelection = React.useCallback((id: string) => {
    if (selected === null) return;
    dispatch({type: "toggleUnit", space: selected, unit: id});
  }, [dispatch, selected]);
  /** Select a whole stack at once (one dispatch; see `SpacePanel`'s note). */
  const selectUnitGroup = React.useCallback((ids: string[]) => {
    if (selected === null || ids.length === 0) return;
    dispatch({type: "selectUnit", space: selected, unit: ids[0], extra: ids.slice(1)});
  }, [dispatch, selected]);
  /**
   * Soft targeting: selecting one of your own units auto-enters targeting when it has a
   * destination.  Rings appear without a click, and a miss falls back to selecting the
   * clicked space (never to a submission), so the map is forgiving.
   */
  const commandedForSoft = React.useMemo(() => {
    if (viewer === null || interaction.kind !== "unit") return null;
    const unit = G.units[interaction.unit];
    if (unit === undefined || !commandsSelected(unit)) return null;
    return unit;
    // commandsSelected closes over phase/G; the unit id is the trigger.
  }, [G, interaction, viewer, phase]);
  React.useEffect(() => {
    if (commandedForSoft === null || viewer === null) return;
    const intents = unitIntents;
    if (intents.size === 0) return;
    const byTarget: Record<SpaceId, Parameters<typeof interactionPrompt>[0][]> = {};
    for (const [id, list] of intents) byTarget[id] = list;
    const first = [...intents.values()][0];
    dispatch({
      type: "beginTargeting",
      intent: first[0],
      from: commandedForSoft.space ?? "",
      // Every selected unit travels together, so rings and submission describe the stack.
      sources: selectionSources,
      targets: [...intents.keys()],
      soft: true,
      byTarget,
    });
    // Only a new unit selection (or switching the direct mode) re-enters soft targeting;
    // a G re-render must not fight a cancel.
  }, [selectionKey, directMove]);

  /**
   * Submit the pending targeting action: the ONLY path that spends CP from a map click.
   * An out-of-target click is ignored, never a confirmation.
   */
  const submitTargeting = (target: SpaceId, override?: Parameters<typeof interactionPrompt>[0], state = targeting) => {
    if (!state || !canAct || !viewer || battle || G.result || !state.targets.includes(target)) return;
    const {from, sources} = state;
    const options = intentsAt(state, target);
    if (override === undefined && needsIntentChoice(options, confirmActions)) {
      dispatch({type: "choose", space: target});
      return;
    }
    const intent = override ?? options[0];
    if (!options.includes(intent)) return;
    if (state.byTarget) {
      const first = commandedStack(G, viewer, from, sources)[0];
      if (!first || !directIntentsFor(first, true, sources).get(target)?.includes(intent as DirectIntent)) {
        dispatch({type: "cancel"});
        return;
      }
    }
    const label = (en: string, zh: string) => bi(actualLocale, en, zh);
    // A battle click can be refused by more than the budget (allowance, attack force, a
    // trench).  Re-ask the engine and name the refusing rule instead of cancelling silently.
    if (intent === "landBattle" && viewer !== null) {
      if (!enemyLandTargetsFrom(from).includes(target)) return;
      const blocker = landBattleBlocker(G, viewer, from, phase, {
        canAct, cp: cpBudget(), gw: phase === "gwManeuver",
      });
      if (blocker !== null) {
        setToast(refusalNotice(
          {label: label("Land battle", "陆战"), reason: landBattleBlockerText(blocker, actualLocale)},
          label,
        ));
        dispatch({type: "cancel"});
        return;
      }
    }
    if (intent === "navalBattle" && viewer !== null) {
      if (!enemyNavalTargetsFrom(from).includes(target)) return;
      // Same re-ask as the land branch; the rings and row came from `navalBattleBlocker`.
      const blocker = navalBattleBlocker(G, viewer, from, phase, {
        canAct, cp: cpBudget(), gw: phase === "gwManeuver",
      });
      if (blocker !== null) {
        setToast(refusalNotice(
          {label: label("Naval battle", "海战"), reason: navalBattleBlockerText(blocker, actualLocale)},
          label,
        ));
        dispatch({type: "cancel"});
        return;
      }
    }
    switch (intent) {
      case "landBattle":
        doAction(() => moves.landBattle(from, target), {label: label("Land battle", "陆战")});
        break;
      case "navalBattle":
        doAction(() => moves.navalBattle(from, target), {label: label("Naval battle", "海战")});
        break;
      case "redeploy": {
        // The whole selection moves as one action: 12.15 for land (paid once per impulse)
        // and 16.1 for a fleet ("all naval units ... may move with one Naval Move action").
        const units = sources;
        if (units.length === 0) break;
        const naval = G.units[units[0]]?.naval === true;
        const count = units.length;
        doAction(
          () => naval ? moves.navalMove(units, target) : moves.redeploy(units, target),
          {label: count > 1 ? label(`Move ${count} units`, `移动 ${count} 个单位`) : label("Move unit", "移动单位")},
        );
        break;
      }
      case "gwMarch":
        if (sources.length > 0) doAction(() => moves.gwMarch(sources.length === 1 ? sources[0] : sources, target), {label: label("Great War march", "大战行军")});
        break;
      case "gwRail":
        if (sources.length > 0) doAction(() => moves.gwRail(sources.length === 1 ? sources[0] : sources, target), {label: label("Great War rail", "大战铁路")});
        break;
      case "amphibious":
        doAction(() => moves.amphibiousAssault(from, target, sources), {label: label("Amphibious assault", "两栖突击")});
        break;
      case "navalIntercept":
        doAction(() => moves.navalIntercept(from, target), {label: label("Naval interception", "海上拦截")});
        break;
      case "navalTransport":
        if (sources[0]) doAction(() => moves.navalTransport(sources[0], sources.slice(1), target), {label: label("Naval transport", "海上运输")});
        break;
    }
    // Every action leaves targeting: no stale mode can swallow the next click and spend CP.
    dispatch({type: "commit", space: target});
  };

  const interactionIntents = (state: Extract<typeof interaction, {kind: "targeting"}>, space: SpaceId) =>
    intentsAt(state, space);

  /** Esc from the chooser: back to plain targeting, not out of the mode. */
  const submitChooserCancel = () => {
    if (interaction.kind === "targeting" && interaction.choosing !== undefined) {
      dispatch({type: "beginTargeting", intent: interaction.intent, from: interaction.from,
        sources: interaction.sources, targets: interaction.targets, soft: interaction.soft, byTarget: interaction.byTarget});
    }
  };

  const onSelectImpl = React.useRef<(id: SpaceId) => void>(() => {});
  onSelectImpl.current = (id: SpaceId) => {
    if (interaction.kind === "targeting") {
      const isTarget = interaction.targets.includes(id);
      if (!isTarget && interaction.soft === true) {
        // A soft miss cancels the auto mode and selects the click; an armed miss is ignored.
        dispatch({type: "cancel"});
        dispatch({type: "selectSpace", space: id});
        return;
      }
      submitTargeting(id);
      return;
    }
    if (canDecide && pending) {
      const option = pending.options.find((o) => o.id === id && SPACES[o.id]);
      if (option !== undefined) {
        const safety = pendingOptionSafety(pending, option, actualLocale);
        const armed = pendingArm.current;
        const now = Date.now();
        if (confirmActions && safety.confirm && (armed === null || armed.pending !== pending.id || armed.option !== option.id || now - armed.at > ARM_MS)) {
          pendingArm.current = {pending: pending.id, option: option.id, at: now};
          setToast({
            title: bi(actualLocale, "Click the highlighted space again to confirm", "再次点击高亮空间以确认"),
            body: safety.reason,
            tone: "info",
          });
          return;
        }
        pendingArm.current = null;
        doAction(() => moves.resolvePending(id), {label: optionLabel(option)});
        return;
      }
    }
    // Any click that does not repeat the armed space disarms it.
    pendingArm.current = null;
    // A unit stays selected while the cursor moves, so SpacePanel can offer "move here".
    if (interaction.kind === "unit") {
      dispatch({type: "selectUnit", space: id, unit: interaction.unit});
      return;
    }
    dispatch({type: "selectSpace", space: id});
  };
  const onSelect = React.useCallback((id: SpaceId) => onSelectImpl.current(id), []);

  const lift: DirectMoveControl["lift"] = (from, ids) => {
    if (!viewer || !canAct) return null;
    const unit = commandedStack(G, viewer, from, ids)[0];
    if (!unit) return null;
    const routes = directIntentsFor(unit, true, ids);
    const state: TargetingInteraction = {
      kind: "targeting", intent: "redeploy", from, sources: ids, soft: true,
      targets: [...routes.keys()], byTarget: Object.fromEntries(routes),
    };
    dispatch({type: "beginTargeting", intent: state.intent, from, sources: ids, soft: true, dragging: true,
      targets: state.targets, byTarget: state.byTarget});
    const split = phase === "gwManeuver" && !unit.naval && ids.length > 1;
    const describe = (to: SpaceId | null) => {
      const intents = to && routes.get(to);
      if (to && intents) return `${spaceLabel(to, actualLocale)} · ` + intents.map(intent => {
        const rail = intent === "redeploy" && !unit.naval && phase === "wartime" && G.war?.status === "maneuver" &&
          planWartimeLandMove(G, viewer, unit.id, to).kind === "rail";
        return `${intentLabel(rail ? "gwRail" : intent, actualLocale)} · ${directCost(G, viewer, Boolean(unit.naval), intent)} CP`;
      }).join(" / ");
      if (split) return bi(actualLocale, "⦸ Split the stack. March or rail one army at a time.", "⦸ 请拆分部队，大战每次只能移动一支陆军。");
      if (!routes.size && directCost(G, viewer, Boolean(unit.naval), "redeploy") === null) {
        return bi(actualLocale, "⦸ No CP or maneuver allowance", "⦸ CP 或机动额度不足");
      }
      return bi(actualLocale, "⦸ No legal route or room for this stack", "⦸ 整组无法到达或超出堆叠上限");
    };
    return {describe, drop: to => {
      if (!to || !routes.has(to)) {
        dispatch({type: "cancel"});
        return;
      }
      submitTargeting(to, undefined, state);
    }};
  };
  const directMoveControl: DirectMoveControl | null = directMove && canAct && viewer && !battle && !G.result
    ? {power: commandedOwner, onPick: selectToken, lift} : null;

  // Esc leaves targeting (or clears the selection); Enter confirms a single legal target.
  // Both stand down while a form control has focus, so typing never fires a battle.
  // Ctrl/⌘+Z undoes the last local action, read through a ref to keep deps stable.
  const undoKey = React.useRef({canUndo, onUndo: () => undefined as void});
  undoKey.current = {canUndo, onUndo: () => undoAction[0]?.onClick()};
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || targeting?.dragging) return;
      const target = event.target as HTMLElement | null;
      if (target && typeof target.closest === "function" &&
        target.closest("input, textarea, select, [role='dialog'], [contenteditable]:not([contenteditable='false'])") !== null) return;
      if (isUndoShortcut(event)) {
        if (!undoKey.current.canUndo) return;
        event.preventDefault();
        undoKey.current.onUndo();
        return;
      }
      if (event.key === "Escape" || event.key === "Esc") {
        pendingArm.current = null;
        // Ordering matters: the chooser is a targeting sub-mode, so test it before the
        // generic cancel; the first Esc closes it, the next cancels targeting.
        if (interaction.kind === "targeting" && interaction.choosing !== undefined) {
          event.preventDefault();
          submitChooserCancel();
          return;
        }
        if (interaction.kind === "targeting" || interaction.kind === "unit" || interaction.kind === "space") {
          event.preventDefault();
          dispatch({type: "cancel"});
        }
        return;
      }
      if (target?.closest?.("button, a[href], summary, [role='button']")) return;
      if ((event.key === "Enter" || event.key === "Return") && interaction.kind === "targeting" && interaction.targets.length === 1) {
        event.preventDefault();
        submitTargeting(interaction.targets[0]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  // submitTargeting intentionally closes over the current targeting state.
  }, [interaction, dispatch, G, canAct, viewer, confirmActions]);

  const pendingKindLabels = t.pendingKind as unknown as Record<string, string>;
  const pendingKind = pending ? pendingKindLabels[pending.kind] ?? t.pendingDecision : null;
  // A prompt the engine assembled carries its own `promptZh`; a fixed one comes from the
  // board's table, and an unlisted one stays as written rather than blank.
  const pendingPrompt = pending === null
    ? ""
    : actualLocale === "zh_CN"
      ? pending.promptZh ?? PROMPT_ZH[pending.prompt] ?? pending.prompt
      : pending.prompt;
  /** The card id an option names, from `data.card` or a `card:<id>[:mode]` id. */
  const optionCardId = (o: PendingOption): string | null => {
    const data = o.data?.card;
    if (typeof data === "string" && CARD_BY_ID[data]) return data;
    if (o.id.startsWith("card:")) {
      const card = o.id.split(":")[1];
      if (card && CARD_BY_ID[card]) return card;
    }
    if (o.label.startsWith("Play ") && CARD_BY_ID[o.label.slice(5)]) return o.label.slice(5);
    return null;
  };
  const optionLabel = (o: PendingOption): string => {
    // `playerView` already clears another seat's options; the extra mask is a safety net,
    // while the deciding seat still reads its own face-down bid card.
    if (o.secret && (viewer === null || pending === null || pending.power !== viewer)) return t.hidden;
    if (actualLocale === "zh_CN" && o.labelZh !== undefined && o.labelZh !== "") return o.labelZh;
    if (o.id === "done") return o.label === "No more support" ? bi(actualLocale, "No more support", "不再支援") : t.skip;
    const optionCard = typeof o.data?.card === "string" ? o.data.card : null;
    if (optionCard && CARD_BY_ID[optionCard]) {
      const c = CARD_BY_ID[optionCard];
      const title = cardDisplayName(c, actualLocale);
      // Only the combat discard window spends the card; an auction bids with it.
      return pending?.kind === "combatDiscard" ? `${title} (${bi(actualLocale, "discard", "弃牌")})` : title;
    }
    if (o.id.startsWith("battle:") || o.id.startsWith("move:")) {
      const target = o.id.slice(o.id.indexOf(":") + 1);
      if (SPACES[target]) {
        const prefix = o.id.startsWith("battle:")
          ? bi(actualLocale, "Another battle", "再战")
          : bi(actualLocale, "Move one space", "移动一格");
        return `${prefix}: ${spaceLabel(target, actualLocale)}`;
      }
    }
    if (SPACES[o.id]) return spaceLabel(o.id, actualLocale);
    if (G.units[o.id]) return unitLabel(G.units[o.id], t, actualLocale);
    if (o.label.startsWith("Play ") && CARD_BY_ID[o.label.slice(5)]) {
      const c = CARD_BY_ID[o.label.slice(5)];
      return `${t.cardType.combat}: ${cardDisplayName(c, actualLocale)}`;
    }
    return actualLocale === "zh_CN" ? OPTION_ZH[o.label] ?? o.label : o.label;
  };
  /**
   * A pending option naming a card or National Goal shows its printed face; a face-down
   * auction bid keeps its face private until the reveal.
   */
  const optionFace = (o: PendingOption): CardChoiceFace | null => {
    if (o.secret && (viewer === null || pending === null || pending.power !== viewer)) return null;
    const card = optionCardId(o);
    if (card !== null) return {card: CARD_BY_ID[card]};
    // An `outbreakGoal` option carries the goal id, so its face renders like `goalChoice`'s.
    const goal = GOALS_BY_ID[o.id];
    return goal ? {goal} : null;
  };
  /** Action label under a card face: the face already prints the title. */
  const optionAction = (o: PendingOption): string => {
    if (pending?.kind === "combatCard") return bi(actualLocale, "Play this card", "打出此牌");
    if (pending?.kind === "combatDiscard") return bi(actualLocale, "Discard this card", "弃置此牌");
    if (pending?.kind === "goalChoice" || pending?.kind === "outbreakGoal") {
      return bi(actualLocale, "Keep this Goal", "保留此目标");
    }
    if (o.id.startsWith("card:")) return bi(actualLocale, "Bid with this card", "以此牌竞价");
    return bi(actualLocale, "Choose", "选择");
  };
  // A decision that prints its own decline option (13.4.2's aid search, most windows) must
  // not also get the generic one: two identical 拒绝 buttons differing only by option id.
  const canDecline = canDecide && pending !== null && !pendingDeclinesItself(pending) && !MANDATORY_PENDING_KINDS.has(pending.kind);

  // Only the rungs `WarState.status` holds; `shift`, `initiative` and `demobilization`
  // are printed steps resolved inside the alliance and victory steps.
  const warStatusLabels: Record<string, string> = {
    warAim: t.warAim,
    alliance: t.warAlliance,
    maneuver: t.warManeuver,
    victory: t.warVictory,
    done: t.done,
  };
  const warStatusLabel = war ? warStatusLabels[war.status] ?? war.status : "";
  const warOperation = warOperationState(G, viewer);
  const warAimLabel = (aim: string | null): string =>
    aim === "conquest" ? t.conquest : aim === "liberation" ? t.liberation : aim === "unification" ? t.unification : "—";
  const callableAllies = war?.status === "alliance" && viewer !== null && war.forbidPlayerJoins !== true &&
    (viewer === war.attacker || viewer === war.defender) &&
    !(viewer === war.defender && war.defenderSetupDone === true)
    ? POWER_KEYS.filter((power) => {
        if (
          power === viewer || G.powers[power]?.eliminated || warBelligerents.includes(power) ||
          (handCounts[power] ?? G.powers[power].hand.length) === 0 ||
          (war.refusedAllies ?? []).includes(power) ||
          joinBreaksTruce(G, war, power, viewer === war.attacker ? "attacker" : "defender")
        ) return false;
        const callerSide = sideOfAllianceBox(G.powers[viewer].alliance);
        const candidateSide = sideOfAllianceBox(G.powers[power].alliance);
        if (callerSide !== null && candidateSide === callerSide) return true;
        const statusQuo = viewer === "UK" && war.defender === "UK";
        if (!statusQuo || candidateSide !== null) return false;
        const attackerSide = sideOfAllianceBox(G.powers[war.attacker].alliance);
        return (["te", "ta"] as const).some((side) =>
          side !== attackerSide && canJoinAlliance(G, power, side),
        );
      })
    : [];
  const warAllyValue = callableAllies.includes(warAlly) ? warAlly : callableAllies[0];
  const callableMinors = war?.status === "alliance" && viewer !== null && (viewer === war.attacker || viewer === war.defender)
    && !(viewer === war.defender && war.defenderSetupDone === true)
    ? [
      // 14.0: "all minor power allies, and a unified Italy, join the war at the primary
      // belligerent's discretion."  Italy has no `MINOR_POWER_HOMES` row, so it is explicit.
      ...(isItalyUnified(G) &&
        minorWarAlly(G, "Italy") === viewer &&
        !sidePowers(war, viewer === war.attacker ? "defender" : "attacker").some((enemy) => minorTruceRivals(G, enemy).includes("Italy")) &&
        !war.attackerMinors.includes("Italy") &&
        !war.defenderMinors.includes("Italy")
        ? ["Italy"]
        : []),
      ...minorAlliesOf(G, viewer).filter((minor) =>
        MINOR_POWER_HOMES[minor] !== undefined &&
        !war.attackerMinors.includes(minor) &&
        !war.defenderMinors.includes(minor)),
    ]
    : [];
  const warMinorValue = pickActionTarget(warMinor, callableMinors, callableMinors);
  const warBudgetRows = war
    ? [...new Set([war.attacker, war.defender, ...war.attackerAllies, ...war.defenderAllies])].filter(isPowerKey)
    : [];
  const warDefenderMinors = war
    ? [...new Set(war.defenderMinors.filter((m) => m !== war.defender && m !== loneMinorDefender(war)))]
    : [];
  const minorMarkerRows = Object.entries(G.minorCardMarkers ?? {})
    .filter(([, count]) => count !== 0)
    .sort(([a], [b]) => a.localeCompare(b));

  // A home-card event (Bismarck, Aux Armes, Russo-Turkish Wars, Jihad) may leave a war
  // declaration to be made this impulse, funded with the card's CP and carrying its own
  // aim/target limits.  The choices live in `WarDeclarationPanel`; the model only needs
  // the entitlement to badge the War tab and bring it to the front once.
  const warEntitlement = viewer !== null ? warDeclarationEntitlement(G, viewer) : null;
  const declarationWaiting = canActionCard && war === null && warEntitlement !== null;
  // A declaration left open by a card brings the War panel to the front once, as a war
  // starting does, so the player need not find the tab after playing Bismarck.
  const declarationWasWaiting = React.useRef(false);
  React.useEffect(() => {
    if (declarationWaiting && !declarationWasWaiting.current) {
      setMobileTab("war");
      if (isPhone) {
        setTrayOpen(true);
        setTrayExpanded(false);
      } else setPanelOpen(true);
    }
    declarationWasWaiting.current = declarationWaiting;
  }, [declarationWaiting, isPhone]);

  const gwOrderPowers = gw
    ? gw.order.map((slot) => (isPowerKey(slot) ? slot : null)).filter((p): p is Power => p !== null)
    : [];
  const gwBudgetOrder = [...new Set([...gwOrderPowers, ...POWER_KEYS])];
  const gwSlotLabel = (slot: Power | "bonus" | "IT" | "US" | null): string => {
    if (slot === null) return "—";
    if (slot === "bonus") return bi(actualLocale, "Bonus", "奖励");
    if (isPowerKey(slot)) return t.seats[slot];
    if (slot === "IT") {
      return isIndependentItaly(G) ? bi(actualLocale, "Italy (its own)", "意大利（自主）") : bi(actualLocale, "Italy", "意大利");
    }
    return bi(actualLocale, "US", "美国");
  };
  const italyBox = italyAllianceBox(G);
  const italySide = italyAllianceSide(G);
  const italyBoxLabel = italyBox === "neutral"
    ? bi(actualLocale, "neutral box", "中立框")
    : allianceBoxLabel(actualLocale, italyBox);
  const italyShowing = isItalyUnified(G) && gw !== undefined;
  const italyHow = italyBox === "neutral"
    ? bi(actualLocale, "stays out of the war (25.3)", "不参战（25.3）")
    : italyBox.endsWith("Committed")
      ? bi(actualLocale, "joins automatically at the outbreak (25.3)", "大战爆发时自动参战（25.3）")
      : bi(actualLocale, "roll 4–6 at the outbreak, else back to neutral (25.3)", "爆发时掷 4–6 参战，否则退回中立（25.3）");
  // 27.5.2: the row must ask what the move asks.  A full home key or an exhausted pool
  // once left Draft enabled, and the engine refused with no visible reason.
  const gwDraftProblemFor = selected !== null && viewer !== null
    ? gwDraftProblem(G, viewer, selected)
    : null;
  const canGwDraft = selected !== null && viewer !== null && me !== null && phase === "gwManeuver" && isActive && pending === null && !eliminated && gwActionAllowance(G, viewer, "draft").ok && gwDraftProblemFor === null;
  const gwDeployRoom = selected !== null && selectedState !== null && selectedState !== undefined
    ? Math.max(0, landStackingLimit(selected) - landUnitsIn(G, selected).filter((u) => isArmyKind(u.kind)).length)
    : 0;
  const canGwDeployHere = Boolean(
    viewer !== null && me !== null && selected !== null && selectedState && phase === "gwManeuver" &&
    isActive && pending === null && !eliminated && gwActionAllowance(G, viewer, "deploy").ok && me.reserves.length > 0 &&
    gwDeployRoom > 0 && deployReserveSpaceProblem(G, viewer, selected) === null && !selectedState.trench,
  );
  const gwSideAllies: Power[] = viewer === null || !gw
    ? []
    : (gw.te.includes(viewer) ? gw.te : gw.ta.includes(viewer) ? gw.ta : [])
        .filter((power) => power !== viewer && G.powers[power]?.eliminated !== true);
  const gwTransferToValue: string = gwSideAllies.includes(gwTransferTo as Power)
    ? (gwTransferTo as Power)
    : gwSideAllies[0] ?? "";
  const gwTransferAmountValue = 1;
  const canGwTransfer = Boolean(
    viewer !== null && me !== null && gw !== null && phase === "gwPlanning" && pending === null &&
    !eliminated && gwTransferToValue !== "" && gwTransferAmountValue <= (me.gwBudget ?? 0) &&
    me.flags.gwCpTransferDone !== true,
  );
  // 25.7: an alliance may set its own impulse order once during GW turn 0 planning.  The
  // draft starts from its living members in seat order and only the button sends it.
  const gwOrderSide: "te" | "ta" | null = viewer === null || !gw
    ? null
    : gw.te.includes(viewer) ? "te" : gw.ta.includes(viewer) ? "ta" : null;
  const gwOrderMembers = gwOrderSide === null || !gw
    ? []
    : (gwOrderSide === "te" ? gw.te : gw.ta).filter((power) => G.powers[power]?.eliminated !== true);
  const gwOrderDraftValue = (() => {
    const valid = gwOrderDraft.length === gwOrderMembers.length &&
      gwOrderMembers.every((power) => gwOrderDraft.includes(power));
    return valid ? gwOrderDraft : gwOrderMembers;
  })();
  const canGwOrder = Boolean(
    viewer !== null && gw !== null && gwOrderSide !== null && gw.turn === 0 &&
    phase === "gwPlanning" && scenarioOf(G).special.gwTutorial === undefined &&
    pending === null && !eliminated && gwOrderMembers.length >= 2 &&
    (gw.orderChoice?.[gwOrderSide] ?? null) === null,
  );
  const gwUsSide: "te" | "ta" | null = G.flags.usSide === "te" || G.flags.usSide === "ta" ? G.flags.usSide : null;
  const gwUsTransferTargets: Power[] = gwUsSide === null || !gw
    ? []
    : gw.te.concat(gw.ta)
        .filter((power) => (gw.te.includes(power) ? "te" : "ta") === gwUsSide)
        .filter((power) => power !== viewer && G.powers[power]?.eliminated !== true);
  const gwUsTransferToValue: string = gwUsTransferTargets.includes(gwUsTransferTo as Power)
    ? gwUsTransferTo
    : gwUsTransferTargets[0] ?? "";
  const canGwUsTransfer = Boolean(
    viewer !== null && gw !== null && phase === "gwPlanning" && pending === null && !eliminated &&
    gw.usIn === true && gwUsSide !== null && gwOrderSide === gwUsSide && gwUsTransferToValue !== "" &&
    (gw.usBudget ?? 0) >= 1 && G.flags.usCpTransferDone !== true,
  );
  const gwJointNavalAllies: Power[] = (() => {
    if (viewer === null || !gw || phase !== "gwManeuver" || !selectedUnitDef || !selectedUnitDef.naval ||
      selectedUnitDef.owner !== viewer || !selectedUnitDef.space) return [];
    const side = gw.te.includes(viewer) ? gw.te : gw.ta.includes(viewer) ? gw.ta : [];
    return side.filter((ally) =>
      ally !== viewer &&
      G.powers[ally]?.eliminated !== true &&
      navalUnitsIn(G, selectedUnitDef.space!).some((unit) => unit.owner === ally),
    );
  })();
  const gwJointNavalUnitIds = (ally: Power): string[] =>
    selectedUnitDef?.space
      ? navalUnitsIn(G, selectedUnitDef.space).filter((unit) => unit.owner === ally).map((unit) => unit.id)
      : [];
  const gwCardId = me?.gwCard === undefined || me?.gwCard === null ? "" : String(me.gwCard);
  const gwCombatCardHeld = ["IE-GW-03", "IE-GW-04", "IE-GW-06"].includes(gwCardId);
  const gwCardAlreadyFaceup = gwCombatCardHeld && String(me?.flags.gwFaceupCombat ?? "").includes(gwCardId);
  const canGwReveal = Boolean(
    viewer !== null && !eliminated && pending === null && me !== null && gwCombatCardHeld && !gwCardAlreadyFaceup &&
    (phase === "gwPlanning" || phase === "gwManeuver"),
  );
  const deployFree = viewer !== null && phase === "wartime" && (
    rapidMobilizationFreeDeploy(G, viewer, war) || superiorStaffWorkFreeDeploy(G, viewer, war)
  );
  const deployLimit = viewer !== null ? deployReserveLimit(G, viewer, war) : 0;
  const deployRoom = selected !== null
    ? Math.max(0, landStackingLimit(selected) - (selectedState ? landUnitsIn(G, selected).filter((u) => isArmyKind(u.kind)).length : 0))
    : 0;
  const canDeployHere = Boolean(
    viewer !== null && me !== null && selected !== null && selectedState &&
    phase === "wartime" && isActive && pending === null && !eliminated &&
    me.reserves.length > 0 && deployRoom > 0 && deployLimit > 0 &&
    G.flags.italyImpulse !== true && (deployFree || (me.flags.warCpSpentThisImpulse !== true && cpBudget() >= 1)) &&
    SPACES[selected]?.submap === "main" &&
    (selectedState.control === viewer || selectedState.occupiedBy === viewer) &&
    hasLoc(G, viewer, selected, {landOnly: true}),
  );

  /**
   * The action rows for **any** space, for the map's right-click/long-press popover.  It
   * may open on a space that is not the selection, so inputs are re-derived per space;
   * the drawer keeps its own `useSpaceActions` rows.  Stable across renders (compared by
   * `mapPropsEqual`) and drawn from the same `spaceActions`, so a refused row carries the
   * same printed reason in both places.
   */
  const spaceActionRowsFor = React.useCallback((space: SpaceId) => {
    if (viewer === null) return [];
    const rows = spaceActionRowsForSpace({
      G, viewer, phase, cp: cpBudget(), canAct, canActionCard, war, me, moves, doAction,
      deployFree, deployLimit, gwJointNavalAllies, gwJointNavalUnitIds,
      selectedUnit, selectedUnitIds: selectionSources, startMoveTargeting,
      setBattleFrom: (id) => setBattleFrom.current(id),
      setNavalFrom: (id) => setNavalFrom.current(id),
      locale: actualLocale, battleFrom, navalFrom,
    }, space);
    return rows;
    // `cpBudget` closes over G and viewer; G is the trigger.
  }, [G, viewer, me, phase, canAct, canActionCard, war, deployFree, deployLimit,
    gwJointNavalAllies, gwJointNavalUnitIds, selectedUnit, startMoveTargeting,
    actualLocale, battleFrom, navalFrom, moves, doAction]);

  const homeCardTitle = (id: string): string => {
    const card = CARD_BY_ID[id];
    return card ? cardDisplayName(card, actualLocale) : id;
  };
  const saveList = String(me?.flags.savedCards ?? "").split(",").filter(Boolean);
  // 9.1.3: reservations live on the seat's private flag bag, same shape as `savedCards`.
  const reservedList = reservedResponseList(me?.flags);
  const ngChoices = String(me?.flags.ngChoices ?? "").split(",").filter(Boolean);
  // 33.1/33.3 progress sentences for the Goal pick: the ranked kind compares all
  // powers' live metrics, achievements read as met/unmet; held goals get the same
  // status so the player can weigh the new draw against what it already keeps.
  const ngChoiceMetrics = viewer === null
    ? {}
    : Object.fromEntries(ngChoices.map((id) => [id, goalProgressLabel(G, viewer, id, actualLocale)]));
  const heldGoalProgress = viewer !== null && me !== null
    ? (me.goals ?? []).map((goalId) => ({id: goalId, progressLabel: goalProgressDetail(G, viewer, goalId, actualLocale)}))
    : [];
  // 11.0/11.1: the negotiation table as this seat sees it (redacted by `playerView`):
  // own shows, cards shown to it, and the two-sided offers.
  const deals = G.negotiation ?? {offers: [], history: [], shown: [], nextId: 1};
  const shownCards = deals.shown.filter((entry) => entry.from === viewer).map((entry) => entry.card);
  const cardsShownToMe = viewer === null
    ? []
    : deals.shown.filter((entry) => entry.to === viewer).map((entry) => ({card: entry.card, from: entry.from}));
  // 11.0/11.1: the deals page exists for a seated power in the diplomacy phase, and
  // only while the table still negotiates — 9.1 closes it for everyone once every
  // seat has finished, leaving the home-card pick as the phase's remaining step.
  const diplomacyPhase = phase === "diplomacy";
  const dealsVisible = diplomacyPhase && viewer !== null && !eliminated && !isBotViewer &&
    !negotiationConcludedNow;
  const myDealOffers = viewer === null ? [] : deals.offers;
  const pendingDeals = myDealOffers.filter((offer) => offer.status === "proposed" && offer.to === viewer);
  // An offer addressed to this seat comes to the front; leaving diplomacy drops it.
  // A page that stopped existing never gets requested, and the panel falls back to
  // actions when the table closes under the reader's cursor.
  const dealWasPending = React.useRef(pendingDeals.length > 0);
  React.useEffect(() => {
    if (pendingDeals.length > 0 && !dealWasPending.current && dealsVisible) setOrdersTab("deals");
    else if (!dealsVisible && ordersTab === "deals") setOrdersTab("actions");
    dealWasPending.current = pendingDeals.length > 0;
  }, [pendingDeals.length, dealsVisible, ordersTab]);
  // 9.1 puts negotiation first, so the diplomacy step (and a resumed save mounting into
  // it) brings the table to the front once.
  const phaseWasDiplomacy = React.useRef(false);
  React.useEffect(() => {
    if (diplomacyPhase && !phaseWasDiplomacy.current && dealsVisible) {
      setOrdersTab("deals");
      setMobileTab("orders");
      if (isPhone) setTrayOpen(true);
    }
    phaseWasDiplomacy.current = diplomacyPhase;
  }, [diplomacyPhase, dealsVisible]);

  const responseCapable = (id: string): boolean => {
    const type = cardById(id).type;
    return type === "response" || type === "mandatoryResponse";
  };
  const responseInHand = hand.some(responseCapable);
  const responseWindow = viewer !== null && responseInHand &&
    hand.some((id) => responseCapable(id) && responseCardEligibility(G, viewer, id).ok);

  const chainInfo = viewer !== null && me !== null ? cpChainResolution(G, viewer) : null;
  const chainUsed = viewer !== null && cpChainSpent(G, viewer);
  const chainNonEmpty = me !== null && me.cpChain.length > 0;
  const chainReady = viewer !== null && me !== null && !eliminated && isActive && phase === "action" &&
    pending === null && G.cpRemaining === 0 && chainNonEmpty && !chainUsed && (chainInfo?.cpSpendable ?? 0) > 0;
  const chainSpendable = chainInfo?.cpSpendable ?? 0;
  const chainCap = chainInfo?.singleActionCap ?? 4;
  const chainDisabledReason = chainReady ? undefined
    : !chainNonEmpty ? bi(actualLocale, "No cards in the CP chain.", "CP 链中没有牌。")
      : chainUsed ? bi(actualLocale, "Already used this action phase.", "本行动阶段已使用。")
        : phase !== "action" ? bi(actualLocale, "Only usable during the action phase.", "仅在行动阶段可用。")
          : !isActive || eliminated ? bi(actualLocale, "Only the active power can use its CP chain.", "仅当前行动国家可使用 CP 链。")
            : pending !== null ? bi(actualLocale, "Resolve the pending decision first.", "请先处理待决事项。")
              : G.cpRemaining > 0 ? bi(actualLocale, "Finish this impulse first; the chain starts a fresh one.", "请先结束本次行动；CP 链需从新的行动开始。")
                : chainSpendable <= 0 ? bi(actualLocale, "The chained cards have no CP.", "CP 链中的牌没有 CP。")
                  : bi(actualLocale, "Not available now.", "当前不可用。");
  // A battle selection needs a map click; say so in the pinned dock too, so the reader
  // need not scroll back to SpacePanel.
  const targetingHint: {title: string; body: string; cancel: () => void} | null = battleFrom !== null
    ? {
        title: bi(actualLocale, "Choose a battle target", "选择战斗目标"),
        body: bi(actualLocale,
          `From ${spaceLabel(battleFrom, actualLocale)}: click a highlighted adjacent space on the map.`,
          `从${spaceLabel(battleFrom, actualLocale)}出击：在地图上点击高亮的相邻空间。`),
        cancel: () => dispatch({type: "cancel"}),
      }
    : navalFrom !== null
      ? {
          title: bi(actualLocale, "Choose a naval battle space", "选择海战海域"),
          body: bi(actualLocale,
            `From ${spaceLabel(navalFrom, actualLocale)}: click a highlighted adjacent sea space on the map.`,
            `从${spaceLabel(navalFrom, actualLocale)}出击：在地图上点击高亮的相邻海域。`),
          cancel: () => dispatch({type: "cancel"}),
        }
      : null;
  // Card choices the rules require now (home card, National Goal, the prep discard) join
  // the pinned dock so they cannot hide; rebuilt only when an input changes, because the
  // layout compares the object by reference through the core slice.
  const choicesProps = React.useMemo(() => ({
    viewer, me, locale: actualLocale, t, phase, canPhaseAct, hand, ngChoices,
    ngChoiceMetrics, heldGoalProgress,
    // 9.1: home-card faces are withheld while the table still negotiates, so the inline
    // fallback cannot become a second, premature home-card entry.
    homeReady: negotiationConcludedNow,
    doAction, moves,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [viewer, me, actualLocale, t, phase, canPhaseAct, hand, ngChoices, ngChoiceMetrics, heldGoalProgress, negotiationConcludedNow, doAction, moves]);
  const choiceKinds = React.useMemo(
    () => handChoiceAvailability(choicesProps),
    [choicesProps],
  );
  // A decision this seat owes opens the panel; the reader can close it without dismissing.
  // On History the panel is already the reader's own page, so it is never re-opened
  // over the Log they are reading (or over the reference drawer's log).
  const pendingId = pending?.id ?? null;
  const battleKey = battle === null ? null : `${battle.kind}:${battle.to}:${battle.stage}`;
  React.useEffect(() => {
    if (opensPanelForPrompt(pendingId !== null || battleKey !== null, readingRef.current)) setPanelOpen(true);
  }, [pendingId, battleKey]);

  const dockChoices = choiceKinds.required || choiceKinds.optional;
  // The home card is required but no longer a blocker over the table: 9.1's negotiation
  // comes first and the seat opens the dialog from the dock.  Once opened it stays
  // (a blocker); `choiceKinds.required` still reports it, and only the seat whose
  // diplomacy turn it is may choose (the printed order advances per pick).
  const homeChoice = phaseActions.some((action) => action.key === "chooseHomeCard");
  const goalChoice = phase === "end" && choiceKinds.required && canPhaseAct && !me?.flags.endDone;
  // Choosing the card (or leaving the phase) closes the dialog; the state only means "the reader asked".
  React.useEffect(() => {
    if (!homeChoice) setHomeCardDialogOpen(false);
  }, [homeChoice]);
  // The dock carries the phase buttons too, so it renders whenever there is something to press.
  const dockVisible = pending !== null || battle !== null || G.result !== null ||
    targetingHint !== null || dockChoices || phaseActions.length > 0;
  // A088 / UK-3: a printed free-CP grant is still this impulse's budget though the wallet
  // (`cpBudgetFor`) reads 0; the impulse stays open until it is spent or handed over.
  const freeGrantTotal = viewer === null ? 0 : eventCp(G, viewer);
  const handChoicesHint = phase === "diplomacy" && homeCardChoicePending && !negotiationConcludedNow
    ? bi(actualLocale,
      "Finish negotiating first: every seat must press \"Finish negotiating\", then the home-card choice opens.",
      "先结束谈判：所有席位都点击“结束谈判”后，才会开放本土牌选择。")
    : homeChoice
      ? bi(actualLocale,
        "Negotiation is over. Choose this turn’s home card in the turn guide; the dialog stays until a card is picked.",
        "谈判已结束。请在回合提示区选择本回合的本国牌；对话框会一直保留到选出一张为止。")
      : goalChoice
        ? bi(actualLocale, "The National Goal choice is in the dialog over the board.", "国家目标选择在覆盖面板的对话框中。")
        : choiceKinds.optional
          ? bi(actualLocale, "An optional random discard for +1 stability is at the top of the Orders actions.", "可选随机弃牌换 +1 稳定位于指令面板行动页顶部。")
          : null;
  const mapHint = pendingSpaceTargets.length > 0
    ? bi(actualLocale, "Click a highlighted space to answer the pending decision.", "点击高亮空间以完成待决事项。")
    : battleFrom !== null
      ? bi(actualLocale, "Click a highlighted adjacent space to attack it.", "点击高亮的相邻空间发动进攻。")
      : navalFrom !== null
        ? bi(actualLocale, "Click a highlighted adjacent sea space to fight there.", "点击高亮的相邻海域发动海战。")
        : selectedUnitDef
          // The map click only moves the cursor; with a unit selected it picks the destination
          // and SpacePanel offers the move row.  Saying the click moved the unit confused players.
          ? directMove
            ? bi(actualLocale,
              "Click a highlighted space to move there; an enemy ring starts a battle.",
              "点击高亮目的地移动；高亮敌军环会开战。")
            : phase === "gwManeuver"
              ? bi(actualLocale,
                "Click a highlighted space, then press \"March here\" in Orders.",
                "点击高亮空间，再在指令面板点击“行军至此”。")
              : bi(actualLocale,
                "Click a highlighted space, then press \"Move selected units…\" in Orders.",
                "点击高亮空间，再在指令面板点击“移动所选单位…”。")
          : directMove
            ? bi(actualLocale,
              "Click one of your counters, then a highlighted destination.",
              "点击己方棋子，再点高亮目的地。")
            : bi(actualLocale, "Click a space; select one of your units to see its legal moves.", "点击空间；选择己方单位以查看合法移动。");

  // The map draws one ring per target with the style that explains it; an ordered mode owns
  // the map, with pending-decision spaces visible underneath so they stay clickable.
  const mapTargets: MapTarget[] = React.useMemo(() => {
    const out: MapTarget[] = [];
    const seen = new Set<SpaceId>();
    const add = (id: SpaceId, style: MapTarget["style"]) => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push({id, style});
    };
    /**
     * One target's ring. A battle is the overprint attack ring, a rail-only move the
     * brass ring, several intents the gold chooser ring; an armed redeploy / amphibious /
     * transport / intercept keeps the printed "choose this space" gold ring that the
     * existing armed modes painted, and a soft move keeps its blue move ring below.
     */
    const ringStyle = (list: readonly string[]): MapTarget["style"] => {
      if (list.length > 1) return "choice";
      const only = list[0];
      return only === "landBattle" || only === "navalBattle" ? "attack"
        : only === "gwRail" ? "rail"
          : only === "gwMarch" || only === "redeploy" ? "move"
            : "choice";
    };
    if (targeting !== null) {
      for (const target of targeting.targets) {
        const style = ringStyle(targeting.byTarget?.[target] ?? [targeting.intent]);
        const rail = style === "move" && phase === "wartime" && G.war?.status === "maneuver" && viewer &&
          selectedUnitDef && !selectedUnitDef.naval && planWartimeLandMove(G, viewer, selectedUnitDef.id, target).kind === "rail";
        add(target, rail ? "rail" : style);
      }
    }
    // Soft targeting: one ring per destination, styled by what a click would try (chooser gold).
    for (const [id, list] of unitIntents) {
      if (targeting === null) add(id, intentStyle(list));
    }
    for (const target of pendingSpaceTargets) add(target, "pending");
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targeting, unitIntents, pendingSpaceTargets, G, viewer, selectedUnitDef, phase]);

  const mapLegalTargets = React.useMemo(
    () => mapTargets.filter((target) => target.style === "pending").map((target) => target.id),
    [mapTargets],
  );
  const mapBattleTargets = React.useMemo(
    () => mapTargets.filter((target) => target.style === "attack").map((target) => target.id),
    [mapTargets],
  );
  const modePill = React.useMemo(
    () => (targeting !== null ? {
      // A direct token click offers moves and battles at once, so no single intent's
      // prompt is honest; name the gesture instead.
      label: directMove && targeting.byTarget !== undefined
        ? bi(actualLocale, "Choose a destination or target", "选择目的地或目标")
        : interactionPrompt(targeting.intent, actualLocale),
      from: spaceLabel(targeting.from, actualLocale),
      count: targeting.targets.length,
      cancelLabel: t.cancel,
      onCancel: () => dispatch({type: "cancel"}),
      targets: targeting.targets.map((id) => ({id, label: spaceLabel(id, actualLocale)})),
      onChoose: (id: SpaceId) => submitTargeting(id),
    } : null),
    // `dispatch` is stable (useReducer); `submitTargeting` is a stable callback.
    [targeting, actualLocale, t.cancel, directMove, G, canAct, viewer, confirmActions],
  );

  // The reference drawer and the player panel are mutually exclusive views of the
  // board: opening one closes the other, so the drawer never stacks on the panel.
  const [refAnchor, setRefAnchorState] = React.useState<string | null>(null);
  const [playerPanelOpen, setPlayerPanelOpenState] = React.useState(playerPanelStartsOpen);
  const [playerPanelTab, setPlayerPanelTab] = React.useState<PlayerPanelTabId>("mat");
  const setRefAnchor = React.useCallback((anchor: string | null) => {
    if (anchor !== null) setPlayerPanelOpenState(false);
    setRefAnchorState(anchor);
  }, []);
  const setPlayerPanelOpen = React.useCallback((open: boolean) => {
    if (open) setRefAnchorState(null);
    setPlayerPanelOpenState(open);
  }, []);
  const onOpenReference = React.useCallback((anchor: string) => setRefAnchor(anchor), []);

  /**
   * The History page: the phone's Log tab with its sheet up, or the desktop
   * archive's Log tab with the player panel not covering it — plus the reference
   * drawer's own log.  `readingHistory` is the preference applied, and it gates
   * the report dialogs and (through the ref above) the forced navigation; the
   * ref is written here, after every piece of state it reads exists.
   */
  const readingView = {
    isPhone, mobileTab, trayOpen, panelOpen, playerPanelOpen, logAnchor: refAnchor === "rules:log",
  };
  const readingHistory = deferredWhileReading(deferReading, readingView);
  readingRef.current = readingHistory;

  const raw = {
    toast,
    dismissToast,
    modePill,
    mapLegalTargets,
    mapBattleTargets,
    mapTargets,
    // The ring painted brightest: the chooser's destination, else the keyboard focus.
    mapFocusedTarget: targeting !== null && targeting.choosing !== undefined ? targeting.choosing : null,
    chooser: targeting !== null && targeting.choosing !== undefined
      ? {
          target: targeting.choosing,
          targetLabel: spaceLabel(targeting.choosing, actualLocale),
          intents: interactionIntents(targeting, targeting.choosing),
          onChoose: (intent: Parameters<typeof interactionPrompt>[0]) => submitTargeting(targeting.choosing!, intent),
          // Esc / "Cancel" closes the chooser and leaves the rings up.
          onCancel: () => submitChooserCancel(),
        }
      : null,
    isCurrentSeat,
    gwImpulseProblem,
    gwImpulseActed,
    freeGrantTotal,
    G,
    ctx,
    moves,
    playerID,
    hotseat,
    t,
    actualLocale,
    decade,
    viewer,
    selected,
    selectedUnit,
    selectedUnitIds: selectionSources,
    toggleUnitSelection,
    selectUnitGroup,
    startMoveTargeting,
    targeting,
    battleFrom,
    navalFrom,
    seatUi: guideSeatUi,
    me,
    phase,
    active,
    isActive,
    eliminated,
    botSeats,
    isBotViewer,
    canHandOverSeat,
    setSeatBot,
    pending,
    canDecide,
    war,
    warOperation,
    gw,
    battle,
    warWasActive,
    warBelligerents,
    isPrincipal,
    isBelligerent,
    cpBudget,
    canAct,
    canSpend,
    canActionCard,
    canPhaseAct,
    forcedPass,
    forcedCardIds,
    forcedGwCard,
    forcedPassTitle,
    actedThisImpulse,
    passBlocked,
    passBlockedTitle,
    hasPhaseButtons,
    canUndo,
    phaseActions,
    nationalActionPhase,
    auRightsEligible,
    auReformValue,
    auReformDecision,
    auCitizenEligible,
    auCitizenValue,
    auCitizenDecision,
    auCitizenRoll,
    auIncorporateCandidates,
    auIncorporateEligible,
    auIncorporateValue,
    auIncorporate,
    zouaveInPlay,
    zouaveReason,
    tsrrPhase,
    tsrrArmies,
    tsrrUnitValue,
    tsrrFrom,
    tsrrDestinations,
    tsrrToValue,
    tsrrDecision,
    easternAmbitionsPhase,
    easternAmbitionsTargets,
    easternAmbitionsValue,
    setEasternAmbitionsTargetId,
    easternAmbitionsDecision,
    easternAmbitionsReason,
    showNationalActions,
    needsCp,
    auReformReason,
    auCitizenReason,
    auIncorporateReason,
    tsrrReason,
    jihadDecision,
    jihadReason,
    polishOwner,
    polishArmyDecision,
    polishReserveDecision,
    lastLog,
    lastNavalBox,
    lastNavalMover,
    amphibiousVisible,
    beginAmphibiousTargeting,
    beginNavalTransportTargeting,
    beginNavalInterceptTargeting,
    ownLoadedArmyAt,
    amphibiousOrigins,
    amphibiousFromValue,
    amphibiousTargets,
    amphibiousToValue,
    amphibiousBox,
    amphibiousArmies,
    chosenAmphibiousArmies,
    amphibiousArmyValue,
    amphibiousCheck,
    amphibiousPhaseOk,
    amphibiousReason,
    amphibiousCanGo,
    toggleAmphibiousArmy,
    transportVisible,
    transportMajor,
    transportOwns,
    transportable,
    transportOrigins,
    transportFromValue,
    transportLands,
    transportLandValue,
    transportFleet,
    transportReachableFrom,
    transportTargets,
    transportToValue,
    transportCheck,
    transportPhaseOk,
    transportReason,
    transportCanGo,
    adjacentPortsToBox,
    ownAdjacentPorts,
    interceptPorts,
    interceptPortValue,
    interceptCheck,
    interceptReason,
    interceptVisible,
    selectedState,
    selectedUnitDef,
    commandedOwner,
    commandsSelected,
    ownUnitsInSelected,
    ownLandInSelected,
    ownNavalInSelected,
    enemyLandTargetsFrom,
    enemyNavalTargetsFrom,
    potentialLandTargets,
    potentialNavalTargets,
    unitMoveTargets,
    pendingSpaceTargets,
    battleTargets,
    myOnMapArmies,
    myForts,
    myMinorAllies,
    hand,
    handCounts,
    goalCounts,
    doAction,
    beginTargeting,
    spaceActionRowsFor,
    setBattleFrom,
    setNavalFrom,
    setSelectedUnit,
    submitTargeting,
    selectToken,
    onSelectImpl,
    onSelect,
    pendingKindLabels,
    pendingKind,
    pendingPrompt,
    optionCardId,
    optionLabel,
    optionFace,
    optionAction,
    canDecline,
    warStatusLabels,
    warStatusLabel,
    warAimLabel,
    callableAllies,
    warAllyValue,
    callableMinors,
    warMinorValue,
    warBudgetRows,
    warDefenderMinors,
    minorMarkerRows,
    confirmActions,
    setConfirmActions,
    trenchRows: trenchRows(G),
    declarationWaiting,
    gwOrderPowers,
    gwBudgetOrder,
    gwSlotLabel,
    italyBox,
    italySide,
    italyBoxLabel,
    italyShowing,
    italyHow,
    canGwDraft,
    gwDeployRoom,
    canGwDeployHere,
    gwSideAllies,
    gwTransferToValue,
    gwTransferAmountValue,
    canGwTransfer,
    gwOrderSide,
    gwOrderDraftValue,
    canGwOrder,
    gwUsTransferTargets,
    gwUsTransferToValue,
    canGwUsTransfer,
    gwJointNavalAllies,
    gwJointNavalUnitIds,
    gwCardId,
    gwCombatCardHeld,
    gwCardAlreadyFaceup,
    canGwReveal,
    deployFree,
    deployLimit,
    deployRoom,
    canDeployHere,
    homeCardTitle,
    saveList,
    reservedList,
    ngChoices,
    shownCards,
    cardsShownToMe,
    deals,
    dealsVisible,
    pendingDeals,
    myDealOffers,
    dealTarget,
    setDealTarget,
    dealGive,
    setDealGive,
    dealTake,
    setDealTake,
    dealPromises,
    setDealPromises,
    responseInHand,
    responseWindow,
    chainInfo,
    chainUsed,
    chainNonEmpty,
    chainReady,
    chainSpendable,
    chainCap,
    chainDisabledReason,
    targetingHint,
    choicesProps,
    choiceKinds,
    homeChoice,
    goalChoice,
    homeCardDialogOpen,
    setHomeCardDialogOpen,
    dockChoices,
    dockVisible,
    handChoicesHint,
    mapHint,
    board,
    setBoard,
    ordersTab,
    setOrdersTab,
    navalVisible,
    railOpen,
    setRailOpen,
    narrow,
    warAlly,
    setWarAlly,
    warMinor,
    setWarMinor,
    confirmSurrender,
    setConfirmSurrender,
    auReformTarget,
    setAuReformTarget,
    auCitizenTarget,
    setAuCitizenTarget,
    auIncorporateTarget,
    setAuIncorporateTarget,
    auSacrifice,
    setAuSacrifice,
    tsrrUnitId,
    setTsrrUnitId,
    tsrrTo,
    setTsrrTo,
    polishReserve,
    setPolishReserve,
    gwTransferTo,
    setGwTransferTo,
    gwTransferAmount,
    setGwTransferAmount,
    gwOrderDraft,
    setGwOrderDraft,
    gwUsTransferTo,
    setGwUsTransferTo,
    dockCollapsed,
    setDockCollapsed,
    isPhone,
    connected: isConnected !== false,
    matchID,
    credentials,
    isMultiplayer,
    mobileTab,
    setMobileTab,
    trayOpen,
    setTrayOpen,
    trayExpanded,
    setTrayExpanded,
    cardFaceMode,
    setCardFaceMode,
    mapView,
    setMapView,
    tableArt,
    setTableArt,
    tableCounters,
    setTableCounters,
    directMove,
    setDirectMove,
    directMoveControl,
    expandHand,
    amphibiousFrom,
    setAmphibiousFrom,
    amphibiousTo,
    setAmphibiousTo,
    amphibiousUnitIds,
    setAmphibiousUnitIds,
    transportFrom,
    setTransportFrom,
    transportTo,
    setTransportTo,
    transportLand,
    setTransportLand,
    interceptPort,
    setInterceptPort,
    interaction,
    dispatch,
    refAnchor,
    setRefAnchor,
    onOpenReference,
    playerPanelOpen,
    setPlayerPanelOpen,
    playerPanelTab,
    setPlayerPanelTab,
    panelOpen,
    setPanelOpen,
    mapFullscreen,
    setMapFullscreen,
    // The History reader: the preference, its switch, and whether prompts hold.
    deferReading,
    setDeferReading,
    readingHistory,
  };
  const values = raw as unknown as ModelValues;
  // The hand slice keeps the tray's three-position state under HandTray's names and
  // aliases `actualLocale` to `locale` (a region forwarding `locale` would otherwise fall
  // back to English).  `sliceModel` runs once per render.
  const withTray = {
    ...values,
    locale: values.actualLocale as "en" | "zh_CN",
    expandAll: expandHand,
    open: trayOpen,
    onToggleOpen: () => setTrayOpen((value) => !value),
    expanded: trayExpanded,
    onToggleExpanded: () => setTrayExpanded((value) => !value),
  } as unknown as ModelValues;
  const slices = sliceModel(withTray);
  return {
    ...raw,
    locale: values.actualLocale as "en" | "zh_CN",
    ...slices,
    onOpenReference,
    toast,
    dismissToast,
  };
};

export type BoardModel = ReturnType<typeof useBoardModel> & BoardSlices;

/** The board's props, with the test seam narrowed to production types. */
export type BoardProps = Omit<BoardModelProps, "injectedUi">;

/**
 * The board with its hooks, for hosts that can run effects (local.tsx, online
 * play).  It is `React.memo`ed on the props it reads, so a parent re-render (the
 * hotseat shell's snapshot update) cannot restart a bot's auto-submit timer.
 */
export const HostLayout = React.memo(({injectedUi: _injectedUi, ...props}: BoardModelProps & {injectedUi?: undefined}) => {
  const model = useBoardModel(props);
  return React.createElement(BoardLayout, {model});
});
