import {Ctx, Game, PlayerID} from "boardgame.io";
import {TurnOrder} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {GamePhase, ImperialElegyState, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cardsToDraw as cardsToDrawCount} from "./engine/rules";
import {prepareDeck, drawCards, discardHandAtEndOfTurn} from "./engine/deck";
import {beginTurnDecade} from "./engine/economy";
import {IE_SEATS, validateIESetupData} from "./configuration";
import {scenarioOf} from "./constant/scenarios";
import {extraPrepCards, startingGwTurn} from "./engine/scenario";
import {firstImpulsePower, francoPrussianPrepRule, settleSkippedHomeCards} from "./engine/scenarioSetup";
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
  constructFleet,
  counterDeal,
  cpChain,
  declinePending,
  declineRapidDeployment,
  declareWar,
  playWarBudgetCard,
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
  pacify,
  pass,
  passWar,
  passWarMove,
  buildForMinor,
  placeDiplomacy,
  placeInfluence,
  placeMpit,
  placeItalyMpit,
  playBalanceOfPower,
  playCard,
  playResponseCard,
  polishRecruit,
  proposeDeal,
  proposeWarPeace,
  rapidDeploy,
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
import {expireOffers} from "./engine/negotiation";
import {ensureStateDefaults} from "./engine/migrations";
import {beginEndPhase} from "./moves";
import {enumerateBot} from "./engine/bot";

const ALL_MOVES = {
  setSeatBot,
  playCard,
  playResponseCard,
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
  playWarBudgetCard,
  chooseWarAim,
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
// 11.0/11.1: the negotiation moves read the acting seat's hand and the two
// sides' offers, and the settlement draws from `ctx.random`.  `redact` keeps the
// move arguments out of the other seats' action logs; the moves stay
// `client: true` because a hotseat reducer runs them locally and they never
// read another power's hidden hand.
const SENSITIVE_MOVES = new Set(["playCard", "playGwCardMove", "playResponseCard", "chooseHomeCard", "chooseGoal", "chooseWarAim", "resolvePending", "declinePending", "industrialize", "cpChain", "useCpChain", "saveCard", "showCard", "hideCard", "proposeDeal", "respondDeal", "counterDeal", "withdrawDeal"]);
const MOVES = Object.fromEntries(Object.entries(ALL_MOVES).map(([name, move]) => [
  name,
  SENSITIVE_MOVES.has(name) ? {move, redact: true as const} : move,
])) as typeof ALL_MOVES;

const seatOfPower = (G: ImperialElegyState): string => String(POWERS.indexOf(G.activePower));

/**
 * The action phase hands the impulse to the next power by setting
 * `G.activePower` and `setActivePlayers` directly (`finishImpulse`), never
 * through `endTurn`.  The framework's own current player therefore stays on
 * whoever opened the phase, and once that seat is no longer the active one
 * every later impulse is rejected as "player not active".  Reporting the
 * engine's active seat as the current player keeps the two in step: the
 * framework only asks for it when a turn starts or ends, which is exactly
 * when `activePower` already names the power that should move next.
 */
const ACTION_TURN_ORDER = {
  first: (G: ImperialElegyState): number => Math.max(0, POWERS.indexOf(G.activePower)),
  next: (G: ImperialElegyState): number => Math.max(0, POWERS.indexOf(G.activePower)),
};

const prepBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // A save resumed mid-match never runs `setup`, so the earliest live hook is
  // also the first point where an old save (or a partial fixture) is migrated.
  ensureStateDefaults(G);
  // boardgame.io always starts the static `start: true` phase (`prep`), so a
  // scenario that opens with the Great War already in progress ("start this
  // scenario with the Maneuver Step of GW turn 0") hands over to the GW
  // planning step from here.  `setup.ts` already built `G.gw`; the scene's
  // opening build-point decisions run before `beginGwTurn`, so the planning
  // step begins only once they are answered (moves.ts#continueSetupDecisions).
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
  // 10.1/10.2: economy owns both the turn -> decade mapping and the "not
  // already in play anywhere" filter.  Passing the explicit list keeps
  // prepareDeck from re-adding a card that is sitting in a hand, home slot,
  // CP chain, or industry slot.
  const {decade, entering} = beginTurnDecade(G, G.turn);
  G.decade = decade;
  // A scenario that opens mid-campaign (1870 starts at turn 3, 1880 at turn 4)
  // has already dealt its opening hand in `setup`, exactly like the campaign's
  // turn 1, so the "turn > 1" guard is relative to the scenario's first turn.
  if (G.turn > scenarioOf(G).firstTurn) {
    prepareDeck(G, ctx, decade, entering);
    for (const p of POWERS) {
      // 1880: "During the prep phase of each turn of this scenario, OT is dealt
      // one additional card."  1870's Franco-Prussian branch: "on the first
      // turn, GE does not select a home card and FR receives one less card."
      const franco = francoPrussianPrepRule(G, p);
      const count = Math.max(0, cardsToDrawCount(G, p) + extraPrepCards(G, p) + franco.drawDelta);
      drawCards(G, ctx, p, count);
    }
    // 10.3: "All plus and minus card markers are discarded after all the cards
    // for the turn have been dealt out."  A094's persistent marker lives in
    // `persistentCardMarkers` and is deliberately kept.
    for (const p of POWERS) G.powers[p].cardMarkers = 0;
  }
};

const diplomacyBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "diplomacy";
  G.activePower = "GE";
  for (const p of POWERS) {
    G.powers[p].flags.homeChosen = false;
    // 9.1: negotiation is the first segment of the phase, and the home-card
    // step opens only after every surviving seat has finished talking.
    G.powers[p].flags.negotiationDone = false;
  }
  // 11.0/11.1: a shown card lasts only for the diplomacy phase that showed it,
  // and an unconfirmed offer never survives a turn.  The close already does
  // this; the open repeats it so a resumed save is clean too.
  expireOffers(G);
  // 1870 Franco-Prussian branch step 5: "on the first turn, GE does not select a
  // home card."  The obligation is settled as the phase opens (rather than by
  // refusing a move, which must never mutate state), so the printed diplomacy
  // phase can still close normally.
  settleSkippedHomeCards(G);
};

const actionBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "action";
  // demobilizeWar hands the action phase to the war's winner; keep that power
  // instead of always restarting with GE.
  const postWarWinner = G.flags.postWarWinner;
  delete G.flags.postWarWinner;
  G.activePower =
    typeof postWarWinner === "string" && (POWERS as readonly string[]).includes(postWarWinner)
      ? (postWarWinner as (typeof POWERS)[number])
      // 1870 Franco-Prussian branch step 6: "Skip the GE's first impulse (it is
      // assumed they fought the war)" — the first action phase opens with the
      // next printed seat instead of GE.
      : firstImpulsePower(G);
  G.passed = [];
  G.cpRemaining = 0;
  G.impulseCard = null;
  // 12.14: the chain may fund one action per action phase.  The cards
  // themselves are discarded by moves.ts when this phase ends.
  delete G.flags.cpChainActive;
  delete G.flags.cpChainSpent;
  delete G.flags.cpChainPower;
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
  // 20.0: the live end phase suspends on the per-player 20.1/20.5/20.9
  // decisions; the pending handlers resume it through `continueEndPhase`.
  beginEndPhase(G, ctx);
};

const wartimeBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  G.phase = "wartime";
  // createWarState starts a freshly declared war in "warAim".  Later statuses
  // (alliance, maneuver, victory) must survive a re-entry into this phase.
  if (G.war && G.war.status === "warAim") {
    G.activePower = G.war.attacker;
    G.war.status = "warAim";
  }
};

const gwPlanningBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // An alternate-GW scenario's opening build-point decisions are answered from
  // this phase.  Budgets are industry-derived, so the turn must not be begun
  // before those boosts are in place; the last answer starts it
  // (moves.ts#continueSetupDecisions).
  if (G.flags.gwSetupPending === true) {
    G.phase = "gwPlanning";
    return;
  }
  // beginGwTurn is safe to re-run: held cards are kept, missing cards dealt and
  // budgets/flags are recalculated.  Re-entering the phase is therefore
  // idempotent.
  const res = beginGwTurn(G, ctx);
  if (!res.ok) G.phase = "gwPlanning";
};

const gwManeuverBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // `startGwManeuver` owns the planning -> maneuver transition.  When the move
  // that triggered the phase change has already run it, G.phase is already
  // "gwManeuver" and this is a no-op apart from the shared reset below.
  if (G.phase === "gwPlanning") {
    // A leading bonus marker may open an alliance choice. Phase hooks cannot
    // call setActivePlayers; the normal move path retains its events plugin.
    startGwManeuver(G, {...ctx, events: undefined} as Ctx);
  }
  G.phase = "gwManeuver";
  G.cpRemaining = 0;
};

/**
 * The winter opens its 29.2/29.3 decisions (colonial losses/transfers, neutral
 * entry) from this phase `onBegin` hook.  boardgame.io rejects
 * `setActivePlayers` inside a phase `onBegin`, and `openDecision` uses it to
 * widen move dispatch to every seat, so the hook must run the resolver without
 * the events plugin — exactly like `moves.ts#endPhaseCtx`.  The deciding seat's
 * own turn then opens the decision through a normal move (`gwResolveWinter` is
 * dispatched by that seat), where the plugin is legal.
 */
const winterHookCtx = (ctx: Ctx): Ctx => ({...ctx, events: undefined}) as Ctx;

const gwWinterBegin = (G: ImperialElegyState, ctx: Ctx): void => {
  // Guard on the game phase so a repeated begin hook cannot resolve winter
  // twice (resolveGwWinter advances the GW turn).  A failed resolution leaves
  // G.phase as "gwWinter" so the step can be retried once unblocked.
  const phaseBefore: GamePhase = G.phase;
  if (phaseBefore !== "gwWinter" || !G.gw) return;
  const res = resolveGwWinter(G, winterHookCtx(ctx));
  // resolveGwWinter mutates G.phase; widen it so TS does not keep the narrowed
  // "gwWinter" type from the guard above.
  const phaseAfter: GamePhase = G.phase;
  if (res.ok && !res.ended && phaseAfter === "gwPlanning") {
    // resolveGwWinter has already called beginGwTurn; move the boardgame.io
    // phase as well so the next turn's stage setup is fresh.
    eventsOf(ctx).setPhase("gwPlanning");
  }
};

/**
 * The phase a freshly set-up state opens in.
 *
 * A scenario that starts with the Great War already in progress (the Historical
 * GW tutorial, p. 7, and Alternates 1-3, pp. 8-10) prints "start this scenario
 * with the Maneuver Step of GW turn 0", so it opens on the Great War's planning
 * step instead of the campaign's prep phase.
 */
const startingPhase = (G: ImperialElegyState): GamePhase =>
  startingGwTurn(G) === null ? "prep" : "gwPlanning";

export const ImperialElegyGameDef: Game<ImperialElegyState> = {
  name: "imperialElegy",
  ai: {enumerate: enumerateBot},
  setup: (ctx: Ctx, setupData?: unknown) => {
    const G = setupImperialElegy(ctx, setupData);
    G.phase = startingPhase(G);
    return G;
  },
  // The engine always runs all six printed powers, so a match is always six
  // boardgame.io seats.  "2–6 human players" is `setupData.bots`: the seats the
  // server drives with the Rule 34 bot (see configuration.ts).  Letting the
  // lobby create four seats would leave two powers with no player who can ever
  // move, so the count is fixed and the human count lives in setupData.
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
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "diplomacy",
    },
    diplomacy: {
      onBegin: diplomacyBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "action",
    },
    action: {
      onBegin: actionBegin,
      turn: {order: ACTION_TURN_ORDER, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "end",
    },
    wartime: {
      onBegin: wartimeBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "action",
    },
    end: {
      onBegin: endBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "prep",
    },
    gwPlanning: {
      onBegin: gwPlanningBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "gwManeuver",
    },
    gwManeuver: {
      onBegin: gwManeuverBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "gwWinter",
    },
    gwWinter: {
      onBegin: gwWinterBegin,
      turn: {order: TurnOrder.RESET, onBegin: (G: ImperialElegyState, ctx: Ctx) => { eventsOf(ctx).setActivePlayers({all: "play"}); }, stages: {play: {moves: MOVES}}},
      next: "gwPlanning",
    },
  },
  moves: MOVES,
  endIf: (G: ImperialElegyState) => {
    if (G.result) {
      return {winner: String(POWERS.indexOf(G.result.winners[0] ?? "GE")), winners: G.result.winners, reason: G.result.reason};
    }
    return undefined;
  },
};

export default ImperialElegyGameDef;
