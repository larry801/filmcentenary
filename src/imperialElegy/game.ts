import {Ctx, Game, PlayerID} from "boardgame.io";
import {INVALID_MOVE, TurnOrder} from "boardgame.io/core";
import {adjustSettlement, confirmSettlement, resetSettlementAdjustment} from "./engine/settlement";
import {resumeBattle} from "./engine/combat";
import {belligerentsOf, warCapitalFallen} from "./engine/limitedWar";
import {refreshOutbreakAlliances} from "./engine/greatWar";
import {eventsOf} from "../pluginApi";
import {GamePhase, ImperialElegyState, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardsToDraw as cardsToDrawCount, log} from "./engine/rules";
import {prepareDeck, drawCards, discardHandAtEndOfTurn} from "./engine/deck";
import {beginTurnDecade} from "./engine/economy";
import {IE_SEATS, validateIESetupData} from "./configuration";
import {scenarioOf} from "./constant/scenarios";
import {extraPrepCards, startingGwTurn} from "./engine/scenario";
import {applyFrancoPrussianTurnMarkers, firstImpulsePower, settleSkippedHomeCards} from "./engine/scenarioSetup";
import {
  amphibiousAssault,
  auAction,
  buildEf,
  buildFort,
  callWarAlly,
  callWarMinor,
  chooseAllianceShift,
  chooseGoal,
  chooseHomeCard,
  pileHomeCard,
  revealHomeCard,
  chooseLossMove,
  chooseSupportMove,
  chooseWarAim,
  finishWarDefenseSetup,
  constructFleet,
  counterDeal,
  cpChain,
  declinePending,
  declineRapidDeployment,
  declareWar,
  chooseWarPrimary,
  playWarBudgetCard,
  setAsideWarBudgetCard,
  deployReserves,
  discardForStability,
  discardForIndianStability,
  endDiplomacy,
  endGwPlanningMove,
  endPhaseTurn,
  endTurn,
  finishNegotiation,
  finishPrep,
  gwDeclareWarOnNonPlayer,
  gwDeploy,
  gwDraft,
  gwEndTurn,
  gwJointNaval,
  gwMarch,
  gwPass,
  gwRail,
  gwRefit,
  gwRefitFleet,
  chooseGwOrder,
  gwEliteCorps,
  gwGiftCombatCard,
  gwRevealCombat,
  gwResolveWinter,
  gwTransferBudget,
  gwUsTransferBudget,
  hideCard,
  joinWarAsNeutral,
  jointNaval,
  playGwCardMove,
  industrialize,
  revealEasternAmbitions,
  landBattle,
  minorAlliance,
  navalIntercept,
  navalMove,
  navalTransport,
  navalBattle,
  openKnockoutDisplacement,
  pacify,
  pass,
  passWar,
  passWarMove,
  buildForMinor,
  botImpulsiveRuler,
  placeDiplomacy,
  placeInfluence,
  placeMpit,
  placeItalyMpit,
  playBalanceOfPower,
  playCard,
  playResponseCard,
  reserveResponse,
  cancelReservedResponse,
  polishRecruit,
  proposeDeal,
  proposeWarPeace,
  rapidDeploy,
  rebuildEliteColonialEf,
  rebuildZouave,
  refitNavalUnit,
  recruit,
  redeploy,
  removeInfluence,
  removeMinorAlliance,
  respondDeal,
  resolvePending,
  resolveWar,
  saveCard,
  setSeatBot,
  showCard,
  startWarManeuver,
  surrender,
  tsrrRailMove,
  useCpChain,
  useJihad,
  withdrawDeal,
} from "./moves";
import {
  beginGwTurn,
  resolveGwWinter,
  startGwManeuver,
} from "./engine/greatWarFlow";
import {redactForView} from "./engine/privacy";
import {closeLoneHumanNegotiation, expireOffers} from "./engine/negotiation";
import {ensureStateDefaults} from "./engine/migrations";
import {checkGermanUnification, gameOutcome, resolveAutoVictory} from "./engine/victory";
import {applyPrepCharacteristics, beginEndPhase} from "./moves";
import {enumerateBot} from "./engine/bot";

const ALL_MOVES = {
  setSeatBot,
  playCard,
  playResponseCard,
  reserveResponse,
  cancelReservedResponse,
  pass,
  finishPrep,
  finishNegotiation,
  chooseHomeCard,
  pileHomeCard,
  revealHomeCard,
  endDiplomacy,
  showCard,
  hideCard,
  proposeDeal,
  respondDeal,
  counterDeal,
  withdrawDeal,
  discardForStability,
  discardForIndianStability,
  recruit,
  refitNavalUnit,
  polishRecruit,
  buildForMinor,
  rebuildEliteColonialEf,
  rebuildZouave,
  auAction,
  tsrrRailMove,
  useJihad,
  amphibiousAssault,
  navalIntercept,
  navalMove,
  navalTransport,
  navalBattle,
  buildEf,
  constructFleet,
  placeInfluence,
  placeMpit,
  placeItalyMpit,
  placeDiplomacy,
  removeInfluence,
  minorAlliance,
  removeMinorAlliance,
  pacify,
  buildFort,
  industrialize,
  cpChain,
  useCpChain,
  redeploy,
  deployReserves,
  landBattle,
  declareWar,
  chooseWarPrimary,
  playWarBudgetCard,
  setAsideWarBudgetCard,
  chooseWarAim,
  finishWarDefenseSetup,
  joinWarAsNeutral,
  chooseAllianceShift,
  playBalanceOfPower,
  surrender,
  passWar,
  passWarMove,
  jointNaval,
  proposeWarPeace,
  rapidDeploy,
  declineRapidDeployment,
  resolveWar,
  startWarManeuver,
  saveCard,
  callWarAlly,
  callWarMinor,
  chooseSupportMove,
  chooseLossMove,
  resolvePending,
  declinePending,
  chooseGoal,
  endPhaseTurn,
  endGwPlanningMove,
  gwPass,
  playGwCardMove,
  gwDraft,
  gwRefit,
  gwRefitFleet,
  chooseGwOrder,
  gwEliteCorps,
  gwDeclareWarOnNonPlayer,
  gwDeploy,
  gwMarch,
  gwRail,
  gwJointNaval,
  gwTransferBudget,
  gwUsTransferBudget,
  gwGiftCombatCard,
  gwRevealCombat,
  gwResolveWinter,
  gwEndTurn,
  endTurn,
  revealEasternAmbitions,
};
// 11.0/11.1: these moves read a hand and both sides' offers, and settlement draws from
// `ctx.random`; `redact` keeps arguments out of other seats' logs. They stay
// `client: true` because a hotseat reducer runs them locally.
const SENSITIVE_MOVES = new Set(["playCard", "playGwCardMove", "playResponseCard", "reserveResponse", "cancelReservedResponse", "chooseHomeCard", "chooseGoal", "chooseWarAim", "resolvePending", "declinePending", "industrialize", "cpChain", "useCpChain", "saveCard", "showCard", "hideCard", "proposeDeal", "respondDeal", "counterDeal", "withdrawDeal", "botImpulsiveRuler"]);
export const reviewMoves = {
  adjustSettlement,
  resetSettlementAdjustment,
  confirmSettlement: (G: ImperialElegyState, ctx: Ctx, id: string, revision: number) => {
    const completed = confirmSettlement(G, ctx, id, revision);
    if (completed === INVALID_MOVE) return INVALID_MOVE;
    if (completed?.fields.some(field => field.field === "alliance" && field.draft !== undefined)) refreshOutbreakAlliances(G);
    if (completed?.continuation) {
      G.battleReport = null;
      resumeBattle(G, ctx, completed.continuation);
    }
  },
};

const MOVES = {
  ...Object.fromEntries(Object.entries(ALL_MOVES).map(([name, action]) => {
    const move = (G: ImperialElegyState, ctx: Ctx, ...args: unknown[]) => {
      if (G.settlementReviews?.length) return INVALID_MOVE;
      const result = Reflect.apply(action, undefined, [G, ctx, ...args]);
      if (result !== INVALID_MOVE && G.settlementReviews?.length) eventsOf(ctx).setActivePlayers({all: "play"});
      return result;
    };
    return [name, SENSITIVE_MOVES.has(name) ? {move, redact: true as const} : move];
  })),
  ...reviewMoves,
};

const seatOfPower = (G: ImperialElegyState): string => String(POWERS.indexOf(G.activePower));

/**
 * The action phase hands the impulse on by setting `G.activePower` and
 * `setActivePlayers` directly (`finishImpulse`), never through `endTurn`, so the
 * framework's current player stays on whoever opened the phase and later impulses
 * are rejected as "player not active". Reporting the engine's active seat as the
 * current player keeps the two in step; the framework only asks when a turn starts
 * or ends, exactly when `activePower` already names the next power.
 */
const ACTION_TURN_ORDER = {
  first: (G: ImperialElegyState): number => Math.max(0, POWERS.indexOf(G.activePower)),
  next: (G: ImperialElegyState): number => Math.max(0, POWERS.indexOf(G.activePower)),
};

const prepBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // A save resumed mid-match never runs `setup`, so the earliest live hook is also
  // the first point where an old save (or partial fixture) is migrated.
  ensureStateDefaults(G);
  // boardgame.io always starts the static `prep` phase, so a scenario opening in the
  // Great War ("start with the Maneuver Step of GW turn 0") hands over to GW planning
  // here, once the opening build-point decisions are answered.
  if (startingGwTurn(G) !== null) {
    G.phase = "gwPlanning";
    if (G.pending === null && G.flags.gwSetupPending !== true) {
      const res = beginGwTurn(G, {...ctx, events: undefined} as Ctx);
      if (!res.ok) G.phase = "gwPlanning";
    }
    eventsOf(ctx).setPhase("gwPlanning");
    return;
  }
  G.phase = "prep";
  G.activePower = "GE";
  G.passed = [];
  G.cpRemaining = 0;
  G.impulseCard = null;
  G.impulseCardCp = null;
  G.resolvingCard = null;
  for (const p of POWERS) {
    G.powers[p].flags.prepDone = false;
    G.powers[p].flags.prepStability = false;
    G.powers[p].flags.prepIndiaStability = false;
    G.powers[p].flags.homeChosen = false;
    G.powers[p].flags.endDone = false;
    G.powers[p].flags.alreadyInfluenced = false;
    G.powers[p].flags.alreadyRemovedInfluence = false;
    G.powers[p].flags.savedCards = "";
  }
  // 10.1/10.2: economy owns the decade mapping and the "not already in play" filter,
  // so prepareDeck cannot re-add a card held in a hand, home slot, CP chain or industry.
  const {decade, entering} = beginTurnDecade(G, G.turn);
  G.decade = decade;
  // A scenario opening mid-campaign (1870 = turn 3, 1880 = turn 4) already dealt its
  // opening hand in `setup`, so "turn > 1" is relative to its first turn.
  if (G.turn > scenarioOf(G).firstTurn) {
    // 1870: the turn-4 track marker adjusts FR's deal, then 10.3 discards the
    // transient card markers after all cards for the turn are dealt out.
    applyFrancoPrussianTurnMarkers(G);
    prepareDeck(G, ctx, decade, entering);
    for (const p of POWERS) {
      // 1880: OT is dealt one extra card per turn.
      const count = Math.max(0, cardsToDrawCount(G, p) + extraPrepCards(G, p));
      drawCards(G, ctx, p, count);
    }
    // 10.3: "All plus and minus card markers are discarded after ... the turn"; A094's
    // persistent marker is deliberately kept.
    for (const p of POWERS) G.powers[p].cardMarkers = 0;
  }
  // 33.3 / 33.4: the prep phase's own turn-start characteristics — the free Zouave
  // rebuild and, on turn 2, The Dual Monarchy. The live path also runs this from
  // `endPhaseTurn`; the helper is idempotent, so both hooks are safe.
  applyPrepCharacteristics(G);
};

const diplomacyBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "diplomacy";
  G.activePower = "GE";
  for (const p of POWERS) {
    G.powers[p].flags.homeChosen = false;
    // 9.1: negotiation comes first; the home-card step waits for every seat.
    G.powers[p].flags.negotiationDone = false;
  }
  // 11.0/11.1: a shown card lasts only that diplomacy phase and an unconfirmed offer
  // never survives a turn; repeated on open so a resumed save is clean too.
  expireOffers(G);
  // 9.1 in a solo match: the lone human has no negotiating counterpart, so its
  // segment closes now instead of waiting on a click that talks to nobody.
  const loneHuman = closeLoneHumanNegotiation(G);
  if (loneHuman !== null) log(G, loneHuman, "negotiationFinished", {auto: true});
  // 1870 step 5: "on the first turn, GE does not select a home card" — settled as the
  // phase opens, since a refused move must never mutate state.
  settleSkippedHomeCards(G);
};

const actionBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "action";
  // demobilizeWar hands the action phase to the war's winner; don't reset to GE.
  const postWarWinner = G.flags.postWarWinner;
  delete G.flags.postWarWinner;
  G.activePower =
    typeof postWarWinner === "string" && (POWERS as readonly string[]).includes(postWarWinner)
      ? (postWarWinner as (typeof POWERS)[number])
      // 1870 Franco-Prussian branch step 6: "Skip the GE's first impulse (it is
      // assumed they fought the war)" — open with the next printed seat.
      : firstImpulsePower(G);
  G.passed = [];
  G.cpRemaining = 0;
  G.impulseCard = null;
  // 12.14: the chain funds one action per phase; moves.ts discards the cards at the end.
  delete G.flags.cpChainActive;
  delete G.flags.cpChainActionUsed;
  if (!postWarWinner) {
    delete G.flags.cpChainSpent;
    delete G.flags.cpChainPower;
    for (const power of POWERS) delete G.powers[power].flags.cpChainSpent;
  }
  for (const p of POWERS) {
    G.powers[p].flags.passed = false;
    delete G.powers[p].flags.allianceAtImpulseStart;
  }
  G.powers[G.activePower].flags.allianceAtImpulseStart = G.powers[G.activePower].alliance;
};

const endBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "end";
  for (const p of POWERS) {
    discardHandAtEndOfTurn(G, p);
  }
  // 20.0: the end phase suspends on 20.1/20.5/20.9; `continueEndPhase` resumes it.
  beginEndPhase(G, ctx);
};

const wartimeBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "wartime";
  // createWarState opens at "warAim"; later statuses must survive a phase re-entry.
  if (G.war && G.war.status === "warAim") {
    G.activePower = G.war.attacker;
    G.war.status = "warAim";
  }
};

const gwPlanningBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // An alternate-GW scenario answers its opening build-point decisions here; budgets
  // are industry-derived, so the turn begins only with the last answer.
  if (G.flags.gwSetupPending === true) {
    G.phase = "gwPlanning";
    return;
  }
  // beginGwTurn is idempotent: held cards kept, missing ones dealt, budgets recalculated.
  const res = beginGwTurn(G, ctx);
  if (!res.ok) G.phase = "gwPlanning";
  if (res.ok && scenarioOf(G).special.gwTutorial !== undefined && G.pending === null) {
    const started = startGwManeuver(G, {...ctx, events: undefined} as Ctx);
    if (started.ok) eventsOf(ctx).setPhase("gwManeuver");
  }
};

const gwManeuverBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // `startGwManeuver` owns the planning -> maneuver transition; a no-op if already run.
  if (G.phase === "gwPlanning") {
    // A leading bonus marker may open an alliance choice; phase hooks cannot call
    // setActivePlayers, so the events plugin is dropped here.
    startGwManeuver(G, {...ctx, events: undefined} as Ctx);
  }
  G.phase = "gwManeuver";
  G.cpRemaining = 0;
};

/**
 * The winter opens its 29.2/29.3 decisions from this `onBegin` hook. boardgame.io
 * rejects `setActivePlayers` inside a phase `onBegin` and `openDecision` uses it, so
 * the resolver runs without the events plugin (like `moves.ts#endPhaseCtx`); the
 * deciding seat's turn then opens it through `gwResolveWinter`.
 */
const winterHookCtx = (ctx: Ctx): Ctx => ({...ctx, events: undefined}) as Ctx;

const gwWinterBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // Guard on the phase so a repeated begin hook cannot resolve winter twice
  // (resolveGwWinter advances the GW turn); a failure leaves it retryable.
  const phaseBefore: GamePhase = G.phase;
  if (phaseBefore !== "gwWinter" || !G.gw) return;
  const res = resolveGwWinter(G, winterHookCtx(ctx));
  // resolveGwWinter mutates G.phase; widen it past the narrowed type.
  const phaseAfter: GamePhase = G.phase;
  if (res.ok && !res.ended && phaseAfter === "gwPlanning") {
    // resolveGwWinter has already called beginGwTurn; move the boardgame.io phase
    // too so the next turn's stage setup is fresh.
    eventsOf(ctx).setPhase("gwPlanning");
  }
};

/**
 * The phase a fresh state opens in: a scenario starting in the Great War (Historical GW
 * tutorial, Alternates 1-3) prints "start ... with the Maneuver Step of GW turn 0".
 */
const startingPhase = (G: ImperialElegyState): GamePhase =>
  startingGwTurn(G) === null ? "prep" : "gwPlanning";

const standardTurn = () => ({
  order: TurnOrder.RESET,
  onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); },
  onMove: (G: ImperialElegyState, ctx: Ctx) => {
    if (G.phase === "wartime" && G.war?.status === "maneuver" && !G.pending && !G.battle && !G.settlementReviews?.length) {
      if (warCapitalFallen(G, G.war)) {
        // An automatic settlement may run after another seat's side-effect move;
        // resolve as a belligerent so the war-seat guard still accepts it.
        const belligerent = belligerentsOf(G.war)[0];
        resolveWar(G, belligerent === undefined ? ctx : {...ctx, playerID: String(POWERS.indexOf(belligerent))});
      }
      else openKnockoutDisplacement(G, ctx);
    }
    // 33.1.1: unification is immediate, not a hand-over or end-phase check.
    checkGermanUnification(G, ctx);
    if (G.flags.controlChanged) resolveAutoVictory(G);
  },
  stages: {play: {moves: MOVES}},
});

export const ImperialElegyGameDef: Game<ImperialElegyState> = {
  name: "imperialElegy",
  ai: {enumerate: enumerateBot},
  setup: (ctx: Ctx, setupData?: unknown) => {
    const G = setupImperialElegy(ctx, setupData);
    G.phase = startingPhase(G);
    return G;
  },
  // Always six boardgame.io seats, one per printed power; "2–6 human players" is
  // `setupData.bots`, since a 4-seat lobby match would leave two powers unrunnable.
  minPlayers: IE_SEATS.length,
  maxPlayers: IE_SEATS.length,
  validateSetupData: validateIESetupData,
  disableUndo: true,
  playerView: (G: ImperialElegyState, ctx: Ctx, playerID: PlayerID | null) =>
    redactForView(G, playerID, ctx),
  phases: {
    prep: {
      start: true,
      onBegin: prepBegin,
      turn: standardTurn(),
      next: "diplomacy",
    },
    diplomacy: {
      onBegin: diplomacyBegin,
      turn: standardTurn(),
      next: "action",
    },
    action: {
      onBegin: actionBegin,
      turn: {...standardTurn(), order: ACTION_TURN_ORDER},
      next: "end",
    },
    wartime: {
      onBegin: wartimeBegin,
      turn: standardTurn(),
      next: "action",
    },
    end: {
      onBegin: endBegin,
      turn: standardTurn(),
      next: "prep",
    },
    gwPlanning: {
      onBegin: gwPlanningBegin,
      turn: standardTurn(),
      next: "gwManeuver",
    },
    gwManeuver: {
      onBegin: gwManeuverBegin,
      turn: standardTurn(),
      next: "gwWinter",
    },
    gwWinter: {
      onBegin: gwWinterBegin,
      turn: standardTurn(),
      next: "gwPlanning",
    },
  },
  moves: MOVES,
  endIf: gameOutcome,
};

export default ImperialElegyGameDef;
