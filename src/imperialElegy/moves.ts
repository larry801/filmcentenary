import {Ctx, PlayerID} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {
  CardId,
  DealOffer,
  DealPromise,
  EndPhaseProgress,
  GamePhase,
  ImperialElegyState,
  PendingDecision,
  PendingOption,
  Power,
  POWERS,
  PowerOrMinor,
  SpaceId,
  Unit,
  WarState,
} from "./types";
import {SPACES, isNavalBox, neighboursOf, portBoxes, spaceLabel} from "./constant/spaces";
import {FLASHPOINTS, POWER_DEFS} from "./constant/powers";
import type {Effect} from "./constant/cards";
import {CAMPAIGN_SETUP, MINOR_POWER_HOMES} from "./constant/setup";
import {scenarioOf} from "./constant/scenarios";
import {GOALS_BY_ID} from "./constant/goals";
import {botPowersOf, botProfileOf, handOverSeat, isBotPower} from "./configuration";
import {cardById, discardCard, discardCpChainsAtActionEnd, drawCards, drawOne, handWithoutSpecials, isCardId, removeCard, shuffle} from "./engine/deck";
import {
  dealProblem,
  expireOffers,
  negotiationConcluded,
  negotiationOf,
  readPromises,
  settleDeals,
} from "./engine/negotiation";
import {
  cpChainResolution,
  cpChainSpent,
  CP_CHAIN_MAX_CARDS,
  CP_CHAIN_SINGLE_ACTION_CAP,
  decadeForTurn,
  endPhaseOrder,
  reserveRemaining,
} from "./engine/economy";
import {
  defaultMilitarismOption,
  initialNonPlayerBuildBox,
  italianRebuildPlan,
  manpowerExcess,
  militarismOptions,
  navalReturnPlan,
  nonPlayerBuildPlan,
  woiProgressPlan,
  type MilitarismBenefit,
  type NavalReturnEntry,
} from "./engine/endPhase";
import {
  dardanellesController,
  dardanellesGate,
  firstDardanellesPermissionCrossing,
  planNavalMove,
  planNavalTransport,
  specialRedeployPath,
  requestDardanellesPassage,
  requestStraitPassages,
  type NavalTransportReason,
} from "./engine/navalMovement";
import {
  allyAidShift,
  canJoinAlliance,
  declarationShift,
  declarationShiftDirection,
  sideOfAllianceBox,
  type AllianceSide,
} from "./engine/alliance";
import {
  allied,
  atWar,
  beginImpulseUpkeep,
  changeStability,
  resolveAuUnstableChoice,
  clearTurnDurationFlags,
  armyBarredFromNavalBase,
  changeWtt,
  computePowerProjection,
  cpBudgetFor,
  controlledBy,
  deployReserveSpaceProblem,
  die,
  dominatedFlashpoints,
  efDestinationAllowed,
  eliteColonialEfDestinationAllowed,
  enemiesOf,
  friendlyPort,
  friendlySpace,
  gwAllyImpulseFor,
  hasLoc,
  hostileOwner,
  isArmyKind,
  isEliteKind,
  isHomeSpace,
  isNavalKind,
  isPower,
  landStackingLimit,
  landUnitsIn,
  log,
  minorController,
  movementEndProblem,
  navalUnitsIn,
  ownsKey,
  PORT_NAVAL_LIMIT,
  powerLabel,
  recomputeTracks,
  randomIndex,
  repairBrokenLinesOfCommunication,
  recordOccupation,
  redeployLandPath,
  redeploySpaceHeld,
  refreshPowerProjection,
  resolveImpulseLoss,
  setSpaceControl,
  spaceHostileTo,
  spendCpFor,
  spendGrantCp,
  freeGrantCp,
  type FreeCpGrant,
  unitById,
  unitLogInfo,
  unitsOfPower,
  BISMARCK_HOME_CARD,
  clearWarDeclarationEntitlement,
  isKeySpace,
  fleetPlacementProblem,
  isTerritorialKeyForPower,
  warDeclarationAllowsTwoPowers,
  warDeclarationEntitlement,
  warDeclarationMayForbidJoins,
  warSideFriendlySpace,
  warDeclarationNeutralJoinOnDouble,
  warDeclarationPolicy,
  warDeclarationTargetLegal,
  warDeclarationExemptsConquestPenalty,
} from "./engine/rules";
import {minorLabel} from "./engine/minorLabel";
import {unitKindLabel} from "./engine/unitKind";
import {
  addDiplomacyMarker,
  clearDiplomacyMarkers,
  diplomacyPlacementProblem,
  influencePlacementProblem,
  minorAllianceProblem,
  removeDiplomacyMarker,
  removeAllianceCost,
  removeMarkerProblem,
  removeMinorAllianceProblem,
} from "./engine/foreignAffairs";
import {canRebuildEliteColonialEf, hasCounterFor, hasOttomanArmyCounterFor, hasUkArmyCounterFor} from "./engine/counters";
import {ottomanArmyVariantOf} from "./engine/ottomanArmy";
import {isIndianArmySpace, markFirstArmyIfMissing, ukArmyFlavorOf} from "./engine/ukArmy";
import {
  cpPlayability,
  eventPlayability,
  responseOnlySlotBlock,
  removeAfterCpPlay,
  removesAfterEvent,
  removesAfterPlay,
} from "./engine/playability";
import {RESERVABLE_RESPONSE_CARDS, responseCardEligibility} from "./engine/responseWindows";
import {clearReservedResponse, setReservedResponse} from "./engine/reservedResponse";
import {ensureStateDefaults} from "./engine/migrations";
import {reviewDefault, snapshotBoard} from "./engine/settlement";
import {botEndPhaseRedeployment, botFreeRedeployment, warBotPowers} from "./engine/botRedeployment";
import {planWartimeLandMove, railAllowance, wartimeRailed} from "./engine/wartimeMovement";

// Re-export the start-of-impulse penalties (rules.ts avoids an import cycle).
export {beginImpulseUpkeep, resolveImpulseLoss} from "./engine/rules";
import {clearOwnPending, closeDecision, decision, openDecision, option, powerOfSeat, seatOf} from "./engine/pending";
import {applyWoiIndependence, drainMandatoryDiscardQueue, finishCard, fireReservedResponses, settleResponseCard, deployableReserveIds, deployAttachedEliteCorps, placeNonPlayerCounter, placeUnit, removeUnit, resolveCard, resolveCardDecision, resolveEffects, spendReserveSteps, addReserve, damageUnit, resolveAllianceStep, resolveItalyAllianceStep, displaceIndianArmies, grantRapidDeployment, placeEliteColonialEf, displaceUnitsNotFriendlyTo, LOOSE_GRIP_CARD, looseGripRemovalDue, resolveAmericanCivilWarEndPhase, sweepBoxerDisplacement} from "./engine/effects";
import {POLAND, polishDeploySpace, polishRecruitDecision, polishReserveDeployer, polishReserveIds} from "./engine/poland";
import {
  allianceResolutionOrder,
  allianceReportEntry,
  allianceTieDetails,
  applyAllianceResolution,
  italyReportEntry,
  recordAllianceReport,
  resolveAllianceResolutionTie,
  rollAllianceResolution,
  type AllianceDirection,
  type AllianceResolutionRoll,
} from "./engine/effects";
import {
  afterCombatCardWindow,
  resolveHydraulicRecoil,
  resolveEliteBonus,
  attemptInterception,
  beginLandBattle,
  beginNavalBattle,
  beginNavalStartBattles,
  attemptNavalAvoidance,
  chooseLoss,
  chooseSupport,
  firstTransitInterceptHop,
  maybeOpenDecisiveFollowUp,
  navalDefenderPower,
  navalInterceptCandidates,
  openNavalAvoidDecision,
  openNavalContactDecision,
  openNavalTransitInterception,
  playCombatCard,
  resolveBattleRoll,
  resolveCombatAdvance,
  resolveCombatDiscard,
  resolveCombatRetreat,
  resolveDecisiveFollowUp,
  resolveMineRetreat,
  resolveNavalInterception,
  resolveNavalPortBox,
  resolveNavalPortContinuation,
  resolveNextNavalStartContact,
  navalStartQueuePending,
  queuePortNavalDisplacements,
  resolveDeferredNavalWork,
  refreshBattleDrmSnapshot,
  eliminateCaughtLandUnits,
} from "./engine/combat";
import {recordBattleDrm} from "./engine/battleDrm";
import {isCombatCardId} from "./engine/combatCards";
import {usArmyMayLeaveNorthAmerica, usCanLeaveNorthAmerica, usSouthEntryRefusal, usSouthForceRefusal} from "./engine/gwMajors";
import {
  auIncorporateDecision,
  auRightsDecision,
  canGrantCitizenship,
  canRecruitIn,
  minorBuildDecision,
  dualMonarchy,
  DUAL_MONARCHY_CARD,
  frLostWar,
  GE_UNIFICATION_GOAL,
  germanConfederationCandidates,
  grantAuCitizenship,
  industryRoll,
  jihadUse,
  NAPOLEONS_LEGACY_GOAL,
  napoleonsLegacyDecision,
  ottomanArmyTypeFor,
  canUseRapidDeployment,
  isIndependentIndia,
  pacificationCost,
  applyGermanConfederationHomeOverrides,
  auDualMonarchyFormed,
  markSuperiorStaffWorkGwImpulse,
  metternichAllies,
  passRestriction,
  settleCulturalSymbolLoss,
  superiorStaffWorkFreeDeploy,
  superiorStaffWorkGwFreeDeploy,
  tsrrImpulseKey,
  recruitmentLimits,
  refitCandidates,
  secondRome,
  thirdRepublicCp,
  tsrrRail,
  type TsrrRailDecision,
} from "./engine/characteristics";
import {
  attemptPacification,
  clearPacificationImpulse,
  pacificationProblem,
} from "./engine/pacification";
import {phaseActionProblem, type ActionFamily} from "./engine/phaseActions";
import {
  checkGermanUnification,
  grantImperialGermanyManpower,
  resolveAutoVictory,
  gameOutcome,
  finishScenario,
  scoreGame,
} from "./engine/victory";
import {
  blocksUkAmphibiousPort,
  buildPointsRemaining,
  campaignWindow,
  drawsNgsThisTurn,
  extraPrepCards,
  hasBloodAndIron,
  isFinalTurn,
  isMetternichTurn,
  ngDrawCount,
  openingGoalDraw,
  startingGwTurn,
  ukNoAmphibiousGermanPorts,
} from "./engine/scenario";
import {
  applyFrancoPrussianConcession,
  chooseAltGwDeploySpace,
  claimAltGwUncontrolledKey,
  francoPrussianConcessionDetails,
  francoPrussianPrepRule,
  hasFrancoPrussianWar,
  openAltGwSetupDecision,
  openGwBuildPointDecision,
  pendingGoalChoice,
  resolveGoalChoice,
  resolveStartingGoal,
  spendBuildPoint,
} from "./engine/scenarioSetup";
import {grantAuNewWayForward} from "./engine/nationality";
import {
  applyGwKeyCapture,
  applyInternalItalianWar,
  applyItalianPetition,
  crisisRoll,
  crisisResumeEffects,
  ITALIAN_INTERNAL_WAR_POWERS,
  italyTable,
  keyHolder,
  outbreakGreatWar,
  endGreatWar,
  openCrisisDecision,
  resolveCrisisPending,
  resolveOutbreakPending,
  resolveItalianNationalistWaveChoice,
  italianUnificationRoll,
  checkItalianUnification,
  resolveItalyNavalBase,
  resolveItalyOttomanTerritoryChoice,
  resolveItalyDominatorDrmChoice,
  setGwOrderChoice,
} from "./engine/greatWar";
import {addItalyMpit, isItalyUnified, setItalyAllianceBox} from "./engine/italyEntry";
import {
  checkGwNonPlayerDeclaration,
  chooseOpposingMarkerOwner,
  declareGwWarOnMinor,
  gwNonPlayerJoinCandidates,
  openGwNonPlayerJoinDecision,
  opposingSide,
  recordGwNonPlayerBelligerent,
  resolveGwNonPlayerEliminations,
} from "./engine/gwNonPlayerWar";
import {
  activateGwExhaustion,
  advanceGwImpulse,
  beginGwNeutralImpulses,
  beginGwTurn,
  resolveGwBonusImpulse,
  enterGwAlly,
  faceupCombatCards,
  joinNeutralAlliance,
  majorEntryOptions,
  maxIndustryOf,
  performGwManeuver,
  resolveGwColonialChoice,
  resolveGwDraftSecond,
  resolveGwNeutralOption,
  resolveGwWinter,
  revealGwCombatCard,
  giftGwCombatCard,
  startGwManeuver,
  transferGwBudget,
  transferGwMajorBudget,
} from "./engine/greatWarFlow";
import {
  canPlayGw05Event, currentGwImpulse, gwActionAllowance, gwCanEndTurn, gwCardProblem,
  gwFinishImpulseProblem, gwImpulseKey, hasLiveGwImpulse, noteGwCard, recordGwAction,
} from "./engine/gwImpulse";
import {
  allyCallEligibility,
  allyRefusalPenalty,
  applyAllyRefusal,
  applyHarshTerms,
  applyTreaty,
  applyItalyAidShift,
  applyMinorAidAlliance,
  applyMinorDeclarationShift,
  applyVictoryOutcome,
  belligerentsOf,
  canAidMinor,
  canApplyTreaty,
  canSurrender,
  classifyVictory,
  conquestDeclarationPenalty,
  createWarState,
  displaceKnockedOutArmies,
  deployReserveLimit,
  planDeployReserves,
  demobilizeWar,
  firstTreatySide,
  hasTruce,
  initiativeOrder,
  initiativeRollOff,
  isItalianUnificationWar,
  ITALIAN_UNIFICATION_STATES,
  isMinorWarTargetArg,
  isWarImmuneNonPlayer,
  holdsWarImpulse,
  warActionCost,
  warAllPassed,
  warPassBudgetBlocked,
  minorWarAlly,
  minorWarDefender,
  minorWarInfo,
  nonPlayerHome,
  rapidMobilizationFreeDeploy,
  recordWarKnockoutCapture,
  recordWarKnockouts,
  joinWarAsAlly,
  joinWarAsMinor,
  joinWarAsNeutral as applyNeutralJoin,
  mandatoryCessionPending,
  needsWhitePeaceOrderChoice,
  neutralJoinEligibility,
  orderTreatyChoices,
  postWarActionPower,
  rollOffAidOrder,
  seekingAidSlots,
  settleLimitedWar,
  joinBreaksTruce,
  validateWarAim,
  warBudgetFor,
  warBudgetCardIds,
  warDeclaredDefenders,
  warTargetFromKey,
  warTargetKey,
  type MinorWarInfo,
  type SeekingAidSlot,
  type TreatyChoice,
  type VictoryClassification,
  type WarAim as WarAimType,
  type WarSideName,
  type WarTarget,
  warCapitalFallen,
} from "./engine/limitedWar";
import {blockadedAt} from "./engine/blockade";
import {applyItalyWarStartRules, italyWartimeCommander} from "./engine/italyMilitary";
import {
  applyTreatyChoice,
  buildTreatyPending,
  treatyChooserGroups,
  treatyMinorOptions,
  treatyOptionsFor,
  treatyPickCounts,
  treatySpaceOptions,
  TREATY_OPTION_ORDER,
  TREATY_OPTION_LABELS,
  type TreatyChooserGroup,
  type TreatyOptionEntry,
  type TreatyPickAvailability,
} from "./engine/treatyChoice";

const actor = (G: ImperialElegyState, playerID: PlayerID | null): Power | null => powerOfSeat(playerID) ?? null;

const requireActive = (G: ImperialElegyState, ctx: Ctx, playerID: PlayerID | null): Power | typeof INVALID_MOVE => {
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  if (G.phase === "action" || G.phase === "prep" || G.phase === "diplomacy" || G.phase === "end" || G.phase === "gwPlanning" || G.phase === "gwManeuver") {
    if (power !== G.activePower) return INVALID_MOVE;
  }
  return power;
};

/** 13.2 aim and 14.3 maneuver start belong to the seat that opened the war; its other steps have their own moves. */
const requireWarPrincipal = (G: ImperialElegyState, ctx: Ctx, playerID: PlayerID | null): Power | typeof INVALID_MOVE => {
  const power = actor(G, playerID);
  const war = G.war;
  if (power === null || war === null) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  if (power !== war.attacker && power !== war.defender) return INVALID_MOVE;
  return power;
};

/** 15.2 / 27.5: refuse a 12.1 peacetime action once a war replaces the action list. */
const requireActionFamily = (
  G: ImperialElegyState,
  family: ActionFamily,
): typeof INVALID_MOVE | null => (phaseActionProblem(G, family) === null ? null : INVALID_MOVE);

const spend = (G: ImperialElegyState, amount: number): boolean => {
  if (G.cpRemaining < amount) return false;
  G.cpRemaining -= amount;
  return true;
};

/** Printed free-CP grants (A088 Our Place in the Sun, UK-3 Sun Never Sets), drained by `rules.ts#spendGrantCp`. */
const FREE_CP_GRANTS: readonly FreeCpGrant[] = ["freeColonialCp", "freeOperationCp", "freeIndianCp", "freeBuildCp"];

/** True while the seat holds an unspent free-CP grant: impulse budget like `cpRemaining`, forfeited by `clearActionImpulseSpend`. */
const hasUnspentGrant = (G: ImperialElegyState, power: Power): boolean =>
  FREE_CP_GRANTS.some((grant) => freeGrantCp(G, power, grant) > 0);

/** Response timing: per impulse, whether its CP/action budget was used; `finishImpulse` clears it. */
/** H-GE-2: a card retrieved from the discard cannot be played this impulse. */
const lockedThisImpulse = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  String(G.powers[power]?.flags.cannotPlayThisImpulse ?? "")
    .split(",").filter(Boolean).includes(cardId);

const clearActionImpulseSpend = (G: ImperialElegyState): void => {
  // A fresh impulse may belong to the same sole remaining player.
  delete G.flags.impulseUpkeepStamp;
  for (const power of POWERS) {
    delete G.powers[power].flags.actionCpSpentThisImpulse;
    delete G.powers[power].flags.cannotPlayThisImpulse;
    delete G.powers[power].flags.allianceAtImpulseStart;
    delete G.powers[power].flags.navalMovementActionUsed;
    delete G.powers[power].flags.navalMovementUnitIds;
    delete G.powers[power].flags.navalMovementTransportUsed;
    // 12.15: one redeployment action per impulse.
    delete G.powers[power].flags.redeployActionThisImpulse;
    // 15.2.5: the same for the wartime rail allowance.
    delete G.powers[power].flags.wartimeRailedThisImpulse;
    // 33.5 is per impulse, so the rail allowance resets with the impulse (4.5).
    delete G.powers[power].flags.tsrrRailImpulse;
    // A088/UK-3: leftover printed free CP are forfeited when the impulse hands over.
    for (const grant of FREE_CP_GRANTS) delete G.powers[power].flags[grant];
  }
  // 12.11: pacification is once per space per impulse.
  clearPacificationImpulse(G);
  // 12.14: the chain-funded action is one impulse wide.
  delete G.flags.cpChainActive;
  delete G.flags.cpChainActionUsed;
  delete G.flags.decisiveBattle;
  delete G.flags.decisiveFollowUp;
  delete G.flags.decisiveBonusUsed;
};

/** Clear per-impulse deploy markers (15.2.3) when the maneuver moves on. */
const clearDeployedThisImpulse = (G: ImperialElegyState): void => {
  for (const unit of Object.values(G.units)) {
    if (unit.flags?.deployedThisImpulse === true) delete unit.flags.deployedThisImpulse;
  }
};

const clearWarImpulseSpend = (G: ImperialElegyState): void => {
  delete G.flags.impulseUpkeepStamp;
  if (G.war) delete G.war.movement;
  for (const power of POWERS) {
    delete G.powers[power].flags.warCpSpentThisImpulse;
    delete G.powers[power].flags.warFreeDeployThisImpulse;
    delete G.powers[power].flags.redeployActionThisImpulse;
    // 33.5: a new wartime impulse re-enables the one-army railroad move.
    delete G.powers[power].flags.tsrrRailImpulse;
    // 15.2.5: the half-industry rail allowance is per action (one impulse).
    delete G.powers[power].flags.wartimeRailedThisImpulse;
  }
  delete G.flags.decisiveBattle;
  delete G.flags.decisiveFollowUp;
  delete G.flags.decisiveBonusUsed;
  clearDeployedThisImpulse(G);
};

const addLog = log;

const endActionPhase = (G: ImperialElegyState, ctx: Ctx): void => {
  clearActionImpulseSpend(G);
  discardCpChainsAtActionEnd(G);
  eventsOf(ctx).setPhase("end");
};

/** 12.14: cards faceup in the CP chain stay held until the action phase ends, so a seat with an empty hand still has cards while its chain is non-empty. */
const hasActionCards = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].hand.length > 0 || G.powers[power].cpChain.length > 0;

const finishImpulse = (G: ImperialElegyState, ctx: Ctx): void => {
  if (G.phase === "action") {
    if (G.pending !== null) return;
    // The next action impulse starts with a fresh response window.
    clearActionImpulseSpend(G);
    // Reset per-impulse flags.
    for (const p of POWERS) {
      delete G.powers[p].flags.noBuildArmiesThisImpulse;
      delete G.powers[p].flags.alreadyInfluenced;
      delete G.powers[p].flags.alreadyRemovedInfluence;
      delete G.powers[p].flags.alreadyPacified;
      // 12.15: a redeployment action covers one impulse.
      delete G.powers[p].flags.redeployActionThisImpulse;
      delete G.powers[p].flags.auxArmesFreePlay;
      // A home-card war declaration belongs to the impulse that played it.
      clearWarDeclarationEntitlement(G, p);
    }
    G.flags.combatDrm = 0;
    G.flags.enemyLandDrm = 0;
    G.flags.warLandDrm = G.flags.warLandDrm ?? 0;
    G.impulseCard = null;
  G.impulseCardCp = null;
    G.cpRemaining = 0;
    checkGermanUnification(G, ctx);
    // Italian unification rolls only follow their printed triggers (13.2.1 war
    // victory, 22.1.3 Internal Italian War, 22.1.4 Nationalist Wave); there is
    // no impulse-end re-check here.
    if (resolveAutoVictory(G)) return;
    const withCards = POWERS.filter((p) => hasActionCards(G, p) && !G.passed.includes(p));
    if (G.passed.length >= POWERS.length || withCards.length === 0) {
      endActionPhase(G, ctx);
      return;
    }
    let index = POWERS.indexOf(G.activePower);
    for (let i = 1; i <= POWERS.length; i += 1) {
      const next = POWERS[(index + i) % POWERS.length];
      if (!G.passed.includes(next) && hasActionCards(G, next)) {
        G.activePower = next;
        // 9.1.3: a response card is played at the start of another power's impulse
        // (A54/A41/A98 are printed for one power but may be held by any seat), and
        // boardgame.io dispatches moves only for active players — so the impulse
        // must keep every seat dispatchable, as the phase turn's `onBegin` and
        // `openDecision` already do.  The rules stay with each move's own gate.
        eventsOf(ctx).setActivePlayers({all: "play"});
        // 5.5.3 / 5.6.2: the incoming player's start-of-impulse penalties.
        beginImpulseUpkeep(G, ctx, next);
        // 9.1.3 (reserved responses): settle a holder's private reservation before the new window closes.
        if (G.pending === null) fireReservedResponses(G, ctx);
        return;
      }
    }
    endActionPhase(G, ctx);
  }
};

/** A card removed by its own printed clause must not also be discarded, or a reshuffle returns it to the deck. */
const pruneRemovedFromDiscard = (G: ImperialElegyState): void => {
  if (G.removed.length === 0) return;
  const removed = new Set(G.removed);
  G.discard = G.discard.filter((id) => !removed.has(id));
};

/** True when the card is parked as a player's industrialization card (A027 Foreign Investment), so it is not discarded too. */
const isHeldAsIndustryCard = (G: ImperialElegyState, cardId: CardId): boolean =>
  POWERS.some((power) => G.powers[power].industryCard === cardId);

/**
 * Cards printed "place this card in front of <power> as a reminder" stay faceup
 * in that power's reminder zone instead of being discarded or removed.
 */
const parkReminder = (G: ImperialElegyState, cardId: CardId): boolean => {
  const holder = cardById(cardId).reminderFor;
  if (holder === undefined) return false;
  const power = G.powers[holder];
  power.reminders ??= [];
  if (!power.reminders.includes(cardId)) power.reminders.push(cardId);
  log(G, holder, "reminderCardPlaced", {card: cardId});
  return true;
};

/** 12.0: an impulse starts with one card play, so it is used once a card was played or its CP spent; wartime/Great War phases keep the CP-only reading. */
export const impulseAlreadyUsed = (G: ImperialElegyState, power: Power): boolean => {
  if (G.cpRemaining > 0) return true;
  if (G.phase !== "action") return false;
  return G.powers[power].flags.actionCpSpentThisImpulse === true;
};

export const playCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId, mode: "cp" | "event"): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  const p = G.powers[power];
  const inHand = p.hand.includes(cardId);
  // Refuse unknown cards before `cardById` throws, as the hand-only path did.
  if (!inHand && !p.homeCards.includes(cardId)) return INVALID_MOVE;
  if (!isCardId(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // Bot home-card branches (B1/B2 and Victoria v2 p. 8-9): a bot may switch to a
  // different home card from its pool before the selected card is played.  The
  // human path keeps the printed hand-only rule.
  const activeHome = p.selectedHomeCard !== null
    ? p.selectedHomeCard
    : p.hand.find((id) => isCardId(id) && cardById(id).kind === "home") ?? null;
  const reserveHome = !inHand
    && card.kind === "home"
    && p.homeCards.includes(cardId)
    && (isBotPower(G, power) || p.flags?.isBot === true)
    && p.flags.homeCardPlayedTurn !== G.turn
    && activeHome !== null
    && p.hand.includes(activeHome)
    && activeHome !== cardId;
  if (!inHand && !reserveHome) return INVALID_MOVE;
  if (lockedThisImpulse(G, power, cardId)) return INVALID_MOVE;
  // 12.0: every card may be spent for CP; a CP play of a mandatory event is its event and passes the same gate.
  const resolvesEvent = mode === "event" || card.type === "mandatory";
  // Printed "Playable if/after" clauses gate the event mode; response/combat windows use `playResponseCard`.
  const gate = resolvesEvent ? eventPlayability(G, power, cardId) : cpPlayability(G, power, cardId);
  if (!gate.ok) {
    if (mode === "cp") log(G, power, "cardCpNotPlayable", {card: cardId, reason: gate.reason});
    else log(G, power, "eventNotPlayable", {card: cardId, reason: gate.reason});
    return INVALID_MOVE;
  }
  // 12.0: one card play per impulse, with no second card on banked CP; H-FR-6 Aux Armes is the printed exception.
  const auxFreePlay = G.powers[power].flags.auxArmesFreePlay === cardId;
  if (impulseAlreadyUsed(G, power) && !auxFreePlay) return INVALID_MOVE;
  const mandatory = card.type === "mandatory" || card.type === "mandatoryResponse";
  // 6.1/12.0: a home card is playable while in hand (A040 British Trade adds one); remove from hand before resolving.
  if (reserveHome) {
    p.hand = p.hand.filter((id) => id !== activeHome);
    p.flags.homeCardThisTurn = cardId;
  } else {
    p.hand = p.hand.filter((id) => id !== cardId);
    // A reserved response leaves its printed window with the card.
    clearReservedResponse(p.flags, cardId);
  }
  if (auxFreePlay) delete p.flags.auxArmesFreePlay;
  if (p.selectedHomeCard === cardId || reserveHome) p.selectedHomeCard = null;
  if (card.kind === "home") {
    p.flags.homeCardPlayedTurn = G.turn;
    p.flags.homeCardPlayedId = cardId;
  }
  if (G.phase === "action") {
    G.passed = [];
    G.powers[power].flags.actionCpSpentThisImpulse = true;
  }
  // A099 Dreadnought checks whether this power has played a card this turn.
  G.powers[power].flags.firstCardThisTurn = G.powers[power].flags.firstCardPlayTurn !== G.turn;
  G.powers[power].flags.firstCardPlayTurn = G.turn;
  G.impulseCard = cardId;
  // A mandatory event played for CP is its event (12.0/12.1), so log the public mode.
  addLog(G, power, "cardPlayed", {card: cardId, mode: resolvesEvent ? "event" : mode});
  if (!resolvesEvent) {
    G.cpRemaining = card.cp;
    G.impulseCardCp = card.cp;
    G.powers[power].flags.impulseCpBudget = card.cp;
    // A70/A79: the CP play removes the card from the game instead of discarding it.
    const looseGripRemoved = cardId === LOOSE_GRIP_CARD && looseGripRemovalDue(G);
    // `impulseCardCp` keeps the printed CP for errata 12.17.
    if (removesAfterPlay(G, cardId) || removeAfterCpPlay(G, cardId) || looseGripRemoved) {
      if (!G.removed.includes(cardId)) G.removed.push(cardId);
      if (looseGripRemoved) log(G, undefined, "looseGripRemoved", {reason: "cp"});
      G.impulseCard = null;
    } else if (card.kind !== "home") {
      G.discard.push(cardId);
      G.impulseCard = null;
    } else {
      G.impulseCard = null;
    }
    return;
  }
  // Event; mandatory cards also grant their CP.
  if (mandatory) {
    G.cpRemaining = card.cp;
    G.impulseCardCp = card.cp;
    G.powers[power].flags.impulseCpBudget = card.cp;
  } else {
    G.impulseCardCp = null;
  }
  if (cardId === "IE-A067" && mode === "event") {
    // International Conference: event mode is only the WTT decrease; the +2 DRM belongs to the open crisis decision.
    changeWtt(G, -1, ctx, cardId);
    if (!G.discard.includes(cardId)) G.discard.push(cardId);
    pruneRemovedFromDiscard(G);
    G.resolvingCard = null;
    G.impulseCard = null;
  G.impulseCardCp = null;
    if (
      G.cpRemaining <= 0 &&
      !hasUnspentGrant(G, power) &&
      G.pending === null &&
      warDeclarationEntitlement(G, power) === null
    ) {
      finishImpulse(G, ctx);
    }
    return undefined;
  }
  // A65: event mode resolves only the normal-event half; the marker half belongs to `pacify`.
  const eventEffects = cardId === "IE-A065" && mode === "event"
    ? [{type: "special" as const, handler: "flipReducedRebelToFull"}]
    : undefined;
  const done = resolveCard(G, ctx, power, card, eventEffects);
  if (!done || G.pending !== null) {
    G.flags.pendingCard = cardId;
    G.flags.pendingMandatory = card.type === "mandatory" || card.type === "mandatoryResponse";
    return;
  }
  if (done) {
    if (removesAfterEvent(G, cardId)) removeCard(G, cardId);
    // A printed reminder card (A82) stays faceup in front of its holder.
    else if (parkReminder(G, cardId)) { /* parked as reminder */ }
    // A card parked face up (A027) must not also be discarded.
    else if (card.kind !== "home" && !isHeldAsIndustryCard(G, cardId)) G.discard.push(cardId);
    pruneRemovedFromDiscard(G);
    G.resolvingCard = null;
    G.impulseCard = null;
  G.impulseCardCp = null;
    if (card.type !== "mandatory") {
      G.impulseCard = null;
  G.impulseCardCp = null;
      // Event play ends the impulse unless the card grants CP or opened a home-card war declaration.
      if (
        G.cpRemaining <= 0 &&
        !hasUnspentGrant(G, power) &&
        G.pending === null &&
        warDeclarationEntitlement(G, power) === null
      ) {
        finishImpulse(G, ctx);
      }
    }
  }
  return undefined;
};

/** 12.0: pass needs zero or one card in hand (two for the UK) and no home card or mandatory event; `passRestriction` covers A047/GW #10. */
export const canPassNow = (G: ImperialElegyState, power: Power): boolean => {
  const p = G.powers[power];
  const limit = power === "UK" ? 2 : 1;
  if (passRestriction(G, power).forced) return false;
  if (p.hand.length > limit) return false;
  return !p.hand.some((id) => {
    const card = cardById(id);
    if (card.kind === "home" || card.type === "mandatory" || (power === "AU" && id === "IE-A047")) return true;
    if (card.type === "mandatoryResponse") {
      return id !== "IE-A105" || responseCardEligibility(G, power, id).ok;
    }
    return false;
  });
};

/** True when the seat already acted this impulse (card played, CP banked, chain running), so its hand no longer restricts the exit. */
export const hasActedThisImpulse = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].flags.actionCpSpentThisImpulse === true
  || G.cpRemaining > 0
  || G.flags.cpChainActive === true;

/** The single exit from an action impulse (12.0 + 4.5): used → forfeit CP and hand over; unused → the pass, gated by `canPassNow`. */
export const pass = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "action") {
    // Log the reason so a wrong-phase exit names the phase, not just "invalid move".
    log(G, power, "passRefused", {reason: "wrong-phase", phase: G.phase});
    return INVALID_MOVE;
  }
  if (hasActedThisImpulse(G, power)) {
    G.cpRemaining = 0;
    finishImpulse(G, ctx);
    return undefined;
  }
  if (!canPassNow(G, power)) {
    log(G, power, "passRefused", {reason: "cannot-pass", phase: G.phase});
    return INVALID_MOVE;
  }
  if (!G.passed.includes(power)) G.passed.push(power);
  addLog(G, power, "passed", {});
  finishImpulse(G, ctx);
  return undefined;
};

export const debugMove = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  G.flags.debug = String(playerID);
  return undefined;
};

// ------------------------------------------------------------------ prep
/** The optional prep discard is a random draw (never player-chosen); mandatory events and home cards stay in hand. */
export const discardForStability = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "prep") return INVALID_MOVE;
  const p = G.powers[power];
  if (p.flags.prepStability) return INVALID_MOVE;
  const eligible = handWithoutSpecials(G, power);
  if (eligible.length === 0) return INVALID_MOVE;
  const cardId = eligible[randomIndex(ctx, eligible.length)];
  discardCard(G, power, cardId, "prepStabilityDiscard");
  changeStability(G, power, 1, ctx);
  p.flags.prepStability = true;
  return undefined;
};

/** 10.4: the UK may discard a random card to flip the Indian Stability counter (33.2.2); separate from the +1 stability discard. */
export const discardForIndianStability = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power !== "UK" || G.phase !== "prep") return INVALID_MOVE;
  const p = G.powers.UK;
  if (p.indiaIndependent === true) return INVALID_MOVE;
  if (p.indiaStable !== false) return INVALID_MOVE;
  if (p.flags.prepIndiaStability) return INVALID_MOVE;
  const eligible = handWithoutSpecials(G, "UK");
  if (eligible.length === 0) return INVALID_MOVE;
  const cardId = eligible[randomIndex(ctx, eligible.length)];
  discardCard(G, "UK", cardId, "prepIndiaStabilityDiscard");
  p.indiaStable = true;
  p.flags.prepIndiaStability = true;
  return undefined;
};

export const finishPrep = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "prep") return INVALID_MOVE;
  const p = G.powers[power];
  // Printed pre-game decisions run once, before the first prep phase can close.
  if (G.flags.setupDecisionsDone !== true) {
    if (openSetupDecisions(G, ctx)) return undefined;
    G.flags.setupDecisionsDone = true;
  }
  p.flags.prepDone = true;
  if (POWERS.every((x) => G.powers[x].flags.prepDone)) {
    eventsOf(ctx).setPhase("diplomacy");
    G.phase = "diplomacy";
    G.activePower = "GE";
    log(G, undefined, "diplomacyStarted", {});
  } else {
    const index = POWERS.indexOf(G.activePower);
    const next = POWERS[(index + 1) % POWERS.length];
    G.activePower = next;
    eventsOf(ctx).endTurn();
  }
  return undefined;
};

// ------------------------------------------------------------------ bot seats

/** 34: hand a seat to the bot or take it back mid-match; only the seat itself may call it. */
export const setSeatBot = (G: ImperialElegyState, ctx: Ctx, bot: boolean): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  const before = botPowersOf(G).includes(power);
  if (bot && !before && botPowersOf(G).length === POWERS.length - 1) return INVALID_MOVE;
  if (handOverSeat(G, playerID, power, bot) === null) return INVALID_MOVE;
  // A repeated click (or a retried move) must not add a second log line.
  if (before !== bot) log(G, power, "botSeatChanged", {bot: bot ? "yes" : "no"});
  return undefined;
};

// ------------------------------------------------------------------ diplomacy

/** 33.4 Metternich's Legacy: mark the AU alliance with `space` and log it. */
const applyMetternichAlly = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  state.ally = "AU";
  // A047 renames the seat; name the state Metternich resolves in.
  log(G, "AU", "metternichAlliance", {space, formed: auDualMonarchyFormed(G)});
  return true;
};

/** 33.4 Metternich's Legacy: AU gains an alliance with two minor powers of its choice; more than two candidates opens a `metternich` decision. Returns true when one opened. */
const openMetternichChoice = (G: ImperialElegyState, ctx: Ctx, picked: readonly SpaceId[]): boolean => {
  const candidates = metternichAllies(G).candidates.filter((space) => !picked.includes(space));
  const needed = 2 - picked.length;
  if (needed <= 0 || candidates.length <= needed) {
    for (const space of candidates.slice(0, Math.max(0, needed))) applyMetternichAlly(G, space);
    G.persistent.metternich = true;
    return false;
  }
  openDecision(
    G,
    ctx,
    decision(
      "metternich",
      "AU",
      `Metternich's Legacy: choose a minor power to ally (${picked.length + 1} of 2)`,
      candidates.map((space) => option(
        space,
        `Gain an alliance with ${spaceLabel(space, "en")}`,
        undefined,
        false,
        `与${spaceLabel(space, "zh_CN")}结盟`,
      )),
      {picked: [...picked]},
      {picked: picked.join(",")},
      `梅特涅的遗产：选择一个小国结盟（第 ${picked.length + 1} / 2 个）`,
    ),
  );
  return true;
};

/** Resume the diplomacy step once the Metternich choice (if any) is answered. */
const resolveMetternichChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const picked = Array.isArray(pending.context?.picked)
    ? (pending.context!.picked as SpaceId[]).filter((space): space is SpaceId => typeof space === "string")
    : [];
  G.pending = null;
  if (!applyMetternichAlly(G, optionId)) return INVALID_MOVE;
  const next = [...picked, optionId];
  if (openMetternichChoice(G, ctx, next)) return undefined;
  // The choice opened at the end of diplomacy, so the action phase starts once the second ally is applied.
  return enterActionPhase(G, ctx);
};

/** 5.5.3 / 5.6.2: the first impulse of the action phase. */
const startFirstActionImpulse = (G: ImperialElegyState, ctx: Ctx): undefined => {
  beginImpulseUpkeep(G, ctx, "GE");
  // 9.1.3 (reserved responses): the first impulse's window opens here too.
  if (G.pending === null) fireReservedResponses(G, ctx);
  return undefined;
};

/** Enter the action phase (the first impulse may wait for a decision). */
const enterActionPhase = (G: ImperialElegyState, ctx: Ctx): string | void => {
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  G.impulseCard = null;
  G.impulseCardCp = null;
  G.passed = [];
  clearActionImpulseSpend(G);
  eventsOf(ctx).setPhase("action");
  log(G, undefined, "actionPhaseStarted", {});
  // Same widened dispatch as `finishImpulse`: the first impulse is also a valid
  // response window for every seat that holds a response card.
  eventsOf(ctx).setActivePlayers({all: "play"});
  return startFirstActionImpulse(G, ctx);
};

/** 33.4: close diplomacy first, so the AU Metternich choice resolves before the action phase opens. */
const beginActionPhaseAfterDiplomacy = (G: ImperialElegyState, ctx: Ctx): string | void => {
  // 11.1: confirmed card draws are announced and performed at the end of diplomacy, in seat order.
  settleDeals(G, ctx);
  expireOffers(G);
  if (isMetternichTurn(G) && !G.persistent.metternich) {
    if (openMetternichChoice(G, ctx, [])) return undefined;
  }
  return enterActionPhase(G, ctx);
};

/** Hand the diplomacy step on, or close the phase once every seat has chosen. */
const finishHomeCardSelection = (G: ImperialElegyState, ctx: Ctx): string | void => {
  if (POWERS.every((x) => G.powers[x].flags.homeChosen)) {
    return beginActionPhaseAfterDiplomacy(G, ctx);
  }
  const index = POWERS.indexOf(G.activePower);
  const next = POWERS[(index + 1) % POWERS.length];
  G.activePower = next;
  eventsOf(ctx).endTurn();
  return undefined;
};

/** 9.1: close this seat's negotiation segment; the home card waits for every power to conclude, though shows and offers stay legal. */
export const finishNegotiation = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  const p = G.powers[power];
  if (p.eliminated === true) return INVALID_MOVE;
  if (p.flags.negotiationDone === true) return INVALID_MOVE;
  p.flags.negotiationDone = true;
  log(G, power, "negotiationFinished", {});
  return undefined;
};

export const chooseHomeCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  // 9.1: negotiation comes first; a pre-step save counts as done.
  if (!negotiationConcluded(G)) return INVALID_MOVE;
  // The Metternich choice lives inside diplomacy; refuse a stale re-entry while it is open.
  if (G.pending !== null) return INVALID_MOVE;
  const p = G.powers[power];
  // 1870 Franco-Prussian step 5: GE does not select a home card (pre-settled by `game.ts#diplomacyBegin`).
  if (francoPrussianPrepRule(G, power).noHomeCard) {
    log(G, power, "homeCardRejected", {reasons: "The Franco-Prussian War branch skips this home card on turn 1"});
    return INVALID_MOVE;
  }
  if (!p.homeCards.includes(cardId)) return INVALID_MOVE;
  if (p.selectedHomeCard !== null) return INVALID_MOVE;
  p.selectedHomeCard = cardId;
  p.flags.homeCardThisTurn = cardId;
  if (!p.hand.includes(cardId)) p.hand.push(cardId);
  p.flags.homeChosen = true;
  log(G, power, "homeCardChosen", {card: cardId});
  return finishHomeCardSelection(G, ctx);
};

/**
 * 34.2: bots do not choose a home card but add a random one to their pile, revealed
 * at its action impulse through `revealHomeCard`; pile order follows the PAC (GE/OT
 * top, UK bottom, FR/AU/RU shuffled).  `preferred` lets the bot driver follow the
 * PAC's "Home Card Revealed" row (which card the bot piles); it is ignored when the
 * named card is not available, so the random pile stays the fallback.
 */
/** Where `pileHomeCard` may place a bot's home card in its pile. */
export type HomeCardPlacement = "top" | "bottom" | "shuffled" | "bottomHalf";

export const pileHomeCard = (
  G: ImperialElegyState,
  ctx: Ctx,
  preferred?: CardId,
  placement?: HomeCardPlacement,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  if (!negotiationConcluded(G)) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  const p = G.powers[power];
  if (p.flags.homeChosen) return INVALID_MOVE;
  // 34.2: the bot's hand is its pile, so the insertion position is the printed pile order.
  const candidates = p.homeCards.filter((id) => !p.hand.includes(id) && id !== p.selectedHomeCard);
  if (candidates.length > 0) {
    const named = preferred !== undefined && candidates.includes(preferred) ? preferred : undefined;
    const cardId = named ?? candidates[randomIndex(ctx, candidates.length)];
    p.selectedHomeCard = cardId;
    p.flags.homeCardThisTurn = cardId;
    if (placement === "top") {
      p.hand.unshift(cardId);
    } else if (placement === "bottom") {
      p.hand.push(cardId);
    } else if (placement === "bottomHalf") {
      // GE (Victoria v2 p. 2): "shuffled in bottom half (round up)" when Bismarck
      // is removed or Germany is unified.  The card goes into the bottom half and
      // that half is shuffled, leaving the top half's order untouched.
      const half = Math.ceil(p.hand.length / 2);
      const split = p.hand.length - half;
      const bottom = shuffle(ctx, [...p.hand.slice(split), cardId]);
      p.hand = [...p.hand.slice(0, split), ...bottom];
    } else if (placement === "shuffled") {
      const index = randomIndex(ctx, p.hand.length + 1);
      p.hand.splice(index, 0, cardId);
    } else if (power === "GE" || power === "OT") {
      p.hand.unshift(cardId);
    } else if (power === "UK") {
      p.hand.push(cardId);
    } else {
      const index = randomIndex(ctx, p.hand.length + 1);
      p.hand.splice(index, 0, cardId);
    }
  }
  p.flags.homeChosen = true;
  return finishHomeCardSelection(G, ctx);
};

/** The bot's action impulse reveals the piled home card, private until this point. */
export const revealHomeCard = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "action" || G.activePower !== power) return INVALID_MOVE;
  const p = G.powers[power];
  const cardId = p.selectedHomeCard;
  if (cardId === null || !p.hand.includes(cardId)) return INVALID_MOVE;
  if (p.flags.homeCardRevealedTurn === G.turn) return INVALID_MOVE;
  p.flags.homeCardRevealedTurn = G.turn;
  log(G, power, "homeCardRevealed", {card: cardId});
  return undefined;
};

export const endDiplomacy = (G: ImperialElegyState, ctx: Ctx): string | void => {
  if (G.phase !== "diplomacy") return INVALID_MOVE;
  // A second close while the Metternich decision is open would duplicate it.
  if (G.pending !== null) return INVALID_MOVE;
  if (!POWERS.every((x) => G.powers[x].flags.homeChosen)) return INVALID_MOVE;
  return beginActionPhaseAfterDiplomacy(G, ctx);
};

/** 11.0 shows / 11.1 the printed card transfer: a formal agreement settled by `settleDeals` when diplomacy closes; no move names a card, only counts. */
export const showCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId, to: Power | null = null): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  if (!G.powers[power].hand.includes(cardId)) return INVALID_MOVE;
  if (to !== null && (!isPower(to) || to === power)) return INVALID_MOVE;
  const deals = negotiationOf(G);
  if (deals.shown.some((entry) => entry.card === cardId && entry.from === power && entry.to === to)) return INVALID_MOVE;
  deals.shown.push({card: cardId, from: power, to, turn: G.turn});
  // A private show only logs the two powers; the panel reads the card from `deals.shown`.
  if (to === null) log(G, power, "cardShownPublic", {card: cardId});
  else log(G, power, "cardShownPrivate", {to});
  return undefined;
};

export const hideCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  const deals = negotiationOf(G);
  const before = deals.shown.length;
  deals.shown = deals.shown.filter((entry) => !(entry.card === cardId && entry.from === power));
  if (deals.shown.length === before) return INVALID_MOVE;
  log(G, power, "cardHidden", {});
  return undefined;
};

/** 11.1: open a formal offer of randomly drawn action cards. */
export const proposeDeal = (
  G: ImperialElegyState,
  ctx: Ctx,
  target: Power,
  give: number,
  take: number,
  promises: DealPromise[] = [],
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  // 9.1: once every seat has finished negotiating the table closes — the deals page
  // goes with it, so a new offer would be one nobody could read or answer.
  if (negotiationConcluded(G)) return INVALID_MOVE;
  if (dealProblem(G, power, target, give, take) !== null) return INVALID_MOVE;
  const deals = negotiationOf(G);
  const offer: DealOffer = {
    id: `deal-${deals.nextId++}`,
    from: power,
    to: target,
    give,
    take,
    promises: readPromises(promises, power),
    status: "proposed",
    turn: G.turn,
    seq: deals.nextId,
  };
  deals.offers.push(offer);
  // The log only says a table opened, so an offer never leaks (`privacy.ts` hides it).
  log(G, power, "dealProposed", {id: offer.id, to: target});
  return undefined;
};

/** 11.1: accepting moves no card; settlement runs when diplomacy closes. */
export const respondDeal = (
  G: ImperialElegyState,
  ctx: Ctx,
  offerId: string,
  accept: boolean,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  const deals = negotiationOf(G);
  const offer = deals.offers.find((entry) => entry.id === offerId);
  if (offer === undefined || offer.status !== "proposed" || offer.to !== power) return INVALID_MOVE;
  if (accept) {
    // Re-validate against current hands before writing `status`, so a refused confirmation leaves the offer on the table.
    if (dealProblem(G, offer.from, offer.to, offer.give, offer.take) !== null) return INVALID_MOVE;
    offer.status = "accepted";
    log(G, power, "dealAccepted", {id: offerId, from: offer.from});
    return undefined;
  }
  offer.status = "refused";
  deals.offers = deals.offers.filter((entry) => entry.id !== offerId);
  log(G, power, "dealRefused", {id: offerId, from: offer.from});
  return undefined;
};

/** 11.1 counter-offer in the opposite direction: `give` is the countering party's payment, `take` what it receives. */
export const counterDeal = (
  G: ImperialElegyState,
  ctx: Ctx,
  offerId: string,
  give: number,
  take: number,
  promises: DealPromise[] = [],
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  // 9.1: a counter is a new offer, so it closes with the table exactly as `proposeDeal` does.
  if (negotiationConcluded(G)) return INVALID_MOVE;
  const deals = negotiationOf(G);
  const previous = deals.offers.find((entry) => entry.id === offerId);
  if (previous === undefined || previous.status !== "proposed" || previous.to !== power) return INVALID_MOVE;
  if (dealProblem(G, power, previous.from, give, take) !== null) return INVALID_MOVE;
  previous.status = "countered";
  deals.offers = deals.offers.filter((entry) => entry.id !== offerId);
  const offer: DealOffer = {
    id: `deal-${deals.nextId++}`,
    from: power,
    to: previous.from,
    give,
    take,
    promises: readPromises(promises, power),
    status: "proposed",
    counterOf: previous.id,
    turn: G.turn,
    seq: deals.nextId,
  };
  deals.offers.push(offer);
  log(G, power, "dealCountered", {id: offer.id, previous: offerId, from: previous.from});
  return undefined;
};

/** The proposing side may take an unconfirmed offer off the table. */
export const withdrawDeal = (G: ImperialElegyState, ctx: Ctx, offerId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "diplomacy") return INVALID_MOVE;
  const deals = negotiationOf(G);
  const offer = deals.offers.find((entry) => entry.id === offerId);
  if (offer === undefined || offer.from !== power) return INVALID_MOVE;
  deals.offers = deals.offers.filter((entry) => entry.id !== offerId);
  log(G, power, "dealWithdrawn", {id: offerId, to: offer.to});
  return undefined;
};


/** A GW card played is no longer faceup this turn; only the played power's entry is cleared. */
const clearFaceupCombat = (G: ImperialElegyState, power: Power): void => {
  const cards = faceupCombatCards(G);
  if (cards[power] === undefined) return;
  delete cards[power];
  G.flags.gwFaceupCombat = POWERS
    .filter((p) => cards[p] !== undefined)
    .map((p) => `${p}:${cards[p]}`)
    .join(",");
};

// ------------------------------------------------------------------ actions
/** 15.0: a wartime action breaks the run of passes; the war ends only when every belligerent passes consecutively. */
const noteWartimeAction = (G: ImperialElegyState): void => {
  if (!G.war) return;
  G.war.passed = [];
  delete G.war.italyPassed;
};

const canPayForAction = (G: ImperialElegyState, power: Power): boolean =>
  G.phase !== "wartime" || warActionCost(G, power) === 1;

const requireCp = (G: ImperialElegyState, ctx: Ctx, playerID: PlayerID | null, amount: number): Power | typeof INVALID_MOVE => {
  // GW actions use the 27.1 allowance and wallet, never this generic payer.
  if (G.phase === "gwManeuver" && hasLiveGwImpulse(G)) return INVALID_MOVE;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE || !canPayForAction(G, power)) return INVALID_MOVE;
  if (!spendCpFor(G, power, amount)) return INVALID_MOVE;
  // The first CP closes the response window; a wartime action breaks the pass run (15.0).
  if (G.phase === "action") {
    G.powers[power].flags.actionCpSpentThisImpulse = true;
  } else if (G.phase === "wartime") {
    G.powers[power].flags.warCpSpentThisImpulse = true;
    noteWartimeAction(G);
  }
  return power;
};

/** A088/UK-3: the printed free CP pay only the actions they name; the ordinary wallet covers the rest and a refused action restores the grants. */
const requireGrantCp = (
  G: ImperialElegyState,
  ctx: Ctx,
  playerID: PlayerID | null,
  amount: number,
  grants: readonly FreeCpGrant[],
): Power | typeof INVALID_MOVE => {
  if (G.phase === "gwManeuver" && hasLiveGwImpulse(G)) return INVALID_MOVE;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE || !canPayForAction(G, power)) return INVALID_MOVE;
  if (G.flags.cpChainActive === true && G.flags.cpChainActionUsed === true) return INVALID_MOVE;
  const before = grants.map((grant) => [grant, freeGrantCp(G, power, grant)] as const);
  if (!spendGrantCp(G, power, amount, grants)) {
    // Restore every grant, so a refused action never burns free CP.
    for (const [grant, value] of before) {
      if (value > 0) G.powers[power].flags[grant] = value;
      else delete G.powers[power].flags[grant];
    }
    return INVALID_MOVE;
  }
  if (G.phase === "action") {
    G.powers[power].flags.actionCpSpentThisImpulse = true;
  } else if (G.phase === "wartime") {
    G.powers[power].flags.warCpSpentThisImpulse = true;
    noteWartimeAction(G);
  }
  if (G.flags.cpChainActive === true) G.flags.cpChainActionUsed = true;
  return power;
};

/** A088/UK-3 free CP for colonial actions; kept as the common short form. */
const requireColonialCp = (
  G: ImperialElegyState,
  ctx: Ctx,
  playerID: PlayerID | null,
  amount: number,
  grants: readonly FreeCpGrant[] = ["freeColonialCp"],
): Power | typeof INVALID_MOVE => requireGrantCp(G, ctx, playerID, amount, grants);

export interface RecruitOptions {
  /** OT only: build a Turkish or Arab army.  Defaults to the space's kind. */
  ottoman?: "turkish" | "arab";
  /** UK only: build an Indian army (colonial manpower). */
  indian?: boolean;
/** UK only, 33.2.1: build the Commonwealth army (colonial manpower, GW only, in Australia/New Zealand or Canada). */
  cw?: boolean;
  /**
   * 12.2: which reduced counter the step flips, when several of the family stand
   * in the space. It must be one of `refitCandidates`; an unknown id is refused
   * rather than silently building a fresh counter.
   */
  unitId?: string;
}

/**
 * 12.2 / 33.2 / 33.6 recruitment: limits live in
 * `engine/characteristics.ts#recruitmentLimits`/`canRecruitIn`; this move applies
 * the decision and spends CP. `space` is null only for a reserve army: 12.2
 * builds it into the off-map holding box, so no space is asked for.
 */
export const recruit = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId | null,
  kind: "army" | "reserveArmy" | "eliteCorps",
  steps: 1 | 2 = 1,
  options: RecruitOptions = {},
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  // 15.2 / 27.5: no recruitment in wartime; 33.2.1's GW-only Commonwealth army is the exception.
  if (requireActionFamily(G, "recruit") === INVALID_MOVE) {
    const cwGwBuild = power === "UK" && options.cw === true && kind === "army" && G.phase === "gwManeuver";
    if (!cwGwBuild) return INVALID_MOVE;
  }
  const p = G.powers[power];

  // A83 Liberal Reforms' gate lives in `canRecruitIn`, so the UI, bot and this move read one answer.

  // A reserve army is the one build with no space: it goes to the off-map box,
  // so the Ottoman/Indian derivations (which read the space) sit after the branch.
  const cw = power === "UK" && options.cw === true;

  if (kind === "reserveArmy") {
    // 33.2 Professional Army: the UK has no reserve box at all.
    const limits = recruitmentLimits(G, power);
    if (!limits.reserveAllowed) {
      log(G, power, "recruitRejected", {kind, space, reasons: `${power} may not build reserve armies`});
      return INVALID_MOVE;
    }
    // 12.2: reserve armies cost 1 CP per step; 1 CP flips a reduced reserve
    // counter to full strength before opening a new counter in the box.
    const reducedReserve = steps === 1
      ? p.reserves.map((id) => G.units[id]).find((unit) => unit && unit.kind === "reserveArmy" && unit.steps < 2)
      : undefined;
    // A16/A83 (the card CP may not build armies) live in `canRecruitIn`; the
    // reduced-counter flip is the one rule its at-cap refusal must not block.
    const decision = canRecruitIn(G, power, null, "reserveArmy");
    const buildGatesBlock = decision.allowed ? false
      : reducedReserve !== undefined
        ? !decision.reasons.every((reason) => /^Reserve limit \d+ reached$/.test(reason))
        : true;
    if (buildGatesBlock) {
      log(G, power, "recruitRejected", {kind, space, reasons: decision.reasons.join(" | ")});
      return INVALID_MOVE;
    }
    if (reducedReserve === undefined) {
      // 7.3 / 33.5: the reserve box holds the lower of manpower and industry, plus A110's bonus.
      if (reserveRemaining(G, power) <= 0) {
        log(G, power, "recruitRejected", {kind, space, reasons: "Reserve army allowance exhausted"});
        return INVALID_MOVE;
      }
      // 4.2: reserve armies are army counters too.
      if (!hasCounterFor(G, power, "reserveArmy")) {
        log(G, power, "recruitRejected", {kind, space, reasons: "No reserve army counter available"});
        return INVALID_MOVE;
      }
    }
    const paid = requireGrantCp(G, ctx, playerID, steps, ["freeBuildCp"]);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    if (reducedReserve !== undefined) {
      reducedReserve.steps = 2;
      log(G, power, "refilled", {kind, space, unit: unitLogInfo(reducedReserve)});
    } else {
      const unit = placeUnit(G, power, "reserveArmy", null, steps);
      p.reserves.push(unit.id);
      log(G, power, "recruited", {kind, space, unit: unitLogInfo(unit)});
    }
    recomputeTracks(G);
    return undefined;
  }

  if (space === null) return INVALID_MOVE;
  const ottoman = power === "OT" ? options.ottoman ?? ottomanArmyTypeFor(space) : undefined;
  const indian =
    power === "UK" && !cw ? options.indian ?? isIndianArmySpace(space) : undefined;
  const decision = canRecruitIn(G, power, space, kind, {ottoman, indian, cw});
  if (!decision.allowed) {
    log(G, power, "recruitRejected", {kind, space, reasons: decision.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  // 27.5.2: the legacy CW recruitment command is a draft and must pay colonial manpower.
  if (G.phase === "gwManeuver" && cw) {
    if (steps !== 1 || kind !== "army") return INVALID_MOVE;
    return gwDraft(G, ctx, space);
  }
  if (kind === "eliteCorps") {
    const armies = landUnitsIn(G, space).filter((u) => isArmyKind(u.kind) && (u.owner === power || G.spaces[space].ally === power));
    if (armies.length === 0) return INVALID_MOVE;
    // 12.2 has no per-player EC ceiling: the 4.2 counter chart is the limit (errata 33.6 via `canRecruitIn`).
    if (!hasCounterFor(G, power, "eliteCorps")) {
      log(G, power, "recruitRejected", {kind, space, reasons: "No elite corps counter available"});
      return INVALID_MOVE;
    }
    // H-RU-10: at most one EC through this event, enforced by the grant wallet.
    const grantBefore = freeGrantCp(G, power, "freeBuildCp");
    if (grantBefore > 0 && G.flags.godSaveTsarEc === true) {
      log(G, power, "recruitRejected", {kind, space, reasons: "God Save the Tsar grants at most one elite corps"});
      return INVALID_MOVE;
    }
    const paid = requireGrantCp(G, ctx, playerID, 2, ["freeBuildCp"]);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    if (grantBefore > 0) G.flags.godSaveTsarEc = true;
    const ec = placeUnit(G, power, "eliteCorps", space, 1);
    log(G, power, "recruited", {kind, space, unit: unitLogInfo(ec)});
    return undefined;
  }
  // The build was validated via `canRecruitIn`; the 4.2 counter pool is the last guard, and a build only upgrades a counter of the kind it pays for.
  // 12.2: a step flips a reduced army of the same nationality (33.2 UK families never
  // flip each other's counters; 33.6 a Turkish step never flips an Arab one).
  const candidates = refitCandidates(G, power, space, {cw, indian, ottoman});
  const requested = options.unitId === undefined
    ? undefined
    : candidates.find((unit) => unit.id === options.unitId);
  // 12.2: a refit is one step, so a named counter is paid for as one.
  if (options.unitId !== undefined && (requested === undefined || steps !== 1)) {
    log(G, power, "recruitRejected", {kind, space, reasons: "That army cannot be refit here"});
    return INVALID_MOVE;
  }
  // 12.2: a step flips a reduced army, not the first army in the space.
  const upgrade = requested ?? candidates[0];
  // The stacking gate lives in `canRecruitIn`; the counter check stays as the last guard, asking the family the build pays for.
  const hasArmyCounter = power === "UK"
    ? hasUkArmyCounterFor(G, cw ? "cw" : indian === true ? "indian" : "british")
    : power === "OT"
      ? hasOttomanArmyCounterFor(G, ottoman ?? "turkish")
      : hasCounterFor(G, power, "army");
  if (upgrade === undefined && !hasArmyCounter) {
    log(G, power, "recruitRejected", {kind, space, reasons: "No army counter available"});
    return INVALID_MOVE;
  }
  // UK-3 Sun Never Sets (India): the grant pays Indian steps only.  H-RU-10
  // God Save the Tsar: its 4 CP build grant pays ordinary standing-army steps too.
  const paid = indian === true
    ? requireGrantCp(G, ctx, playerID, steps, ["freeIndianCp"])
    : freeGrantCp(G, power, "freeBuildCp") > 0
      ? requireGrantCp(G, ctx, playerID, steps, ["freeBuildCp"])
      : requireCp(G, ctx, playerID, steps);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  if (upgrade !== undefined) {
    upgrade.steps = 2;
    log(G, power, "refilled", {kind, space, unit: unitLogInfo(upgrade)});
  } else {
    const flags: Record<string, boolean> = {};
    if (ottoman === "arab") flags.arab = true;
    if (indian === true) flags.indian = true;
    if (cw) flags.cw = true;
    // 12.2: one CP buys one step; a full-strength build costs both.
    const built = placeUnit(G, power, "army", space, steps, {flags});
    if (power === "UK") markFirstArmyIfMissing(G, built);
    log(G, power, "recruited", {
      kind,
      space,
      ottoman: ottoman ?? null,
      indian: indian === true,
      cw,
      unit: unitLogInfo(built),
    });
  }
  recomputeTracks(G);
  return undefined;
};

/** 12.8 / 22.5: player-initiated Polish recruitment; limits live in `engine/poland.ts#polishRecruitDecision`. */
export const polishRecruit = (
  G: ImperialElegyState,
  ctx: Ctx,
  kind: "army" | "reserveArmy" | "eliteCorps",
  space: SpaceId | null = null,
  steps: 1 | 2 = 1,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  const decision = polishRecruitDecision(G, power, kind, space, steps);
  if (!decision.allowed) {
    log(G, power ?? undefined, "polishRecruitRejected", {
      kind,
      space,
      reasons: decision.reasons.join(" | "),
    });
    return INVALID_MOVE;
  }
  if (power === null) return INVALID_MOVE;
  const paid = requireCp(G, ctx, playerID, decision.cost);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  const upgrade = decision.upgradeUnitId === null ? undefined : G.units[decision.upgradeUnitId];
  if (upgrade) {
    upgrade.steps = 2;
  } else if (kind === "reserveArmy") {
    const box = (G.nonPlayerBuildBox ??= initialNonPlayerBuildBox());
    const polish = (box.poland ??= {reserveArmies: []});
    const unit = placeUnit(G, POLAND, "reserveArmy", null, steps);
    polish.reserveArmies.push(unit.id);
  } else if (kind === "eliteCorps") {
    placeUnit(G, POLAND, "eliteCorps", space as SpaceId, 1);
  } else {
    placeUnit(G, POLAND, "army", space as SpaceId, steps);
  }
  log(G, power, "polishRecruited", {
    kind,
    space,
    unit: upgrade?.id,
    steps: upgrade === undefined ? steps : 1,
    cost: decision.cost,
    upgrade: upgrade !== undefined,
  });
  return undefined;
};

export const stackingLimit = (_G: ImperialElegyState, space: SpaceId, _power: Power): number =>
  landStackingLimit(space);

/** 12.2 / 12.4 (errata) + 12.8: build for an allied minor in its home space; limits in `characteristics.ts#minorBuildDecision`. */
export const buildForMinor = (
  G: ImperialElegyState,
  ctx: Ctx,
  minor: string,
  kind: "army" | "squadron" | "dreadnought" | "eliteCorps",
  space: SpaceId,
  steps: 1 | 2 = 1,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  const decision = minorBuildDecision(G, power, minor, kind, space, steps);
  if (!decision.allowed) {
    log(G, power, "minorBuildRejected", {minor, kind, space, reasons: decision.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  const paid = requireCp(G, ctx, playerID, decision.cost);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  if (kind === "army") {
    const existing = landUnitsIn(G, space).find(
      (unit) => unit.owner === minor && unit.kind === "minorArmy" && unit.steps < 2,
    );
    if (existing) {
      existing.steps = 2;
    } else {
      placeNonPlayerCounter(G, minor, "minorArmy", space, steps === 2 ? 2 : 1);
    }
    log(G, power, "minorBuilt", {minor, kind, space, steps, cost: decision.cost});
    return undefined;
  }
  if (kind === "eliteCorps") {
    // 12.8 / 12.2: the generic minor EC (one per minor) beside a friendly army with a LoC.
    placeUnit(G, minor, "eliteCorps", space, 2, {flags: {mp: true}});
    log(G, power, "minorBuilt", {minor, kind, space, steps: 2, cost: decision.cost});
    return undefined;
  }
  placeNonPlayerCounter(G, minor, kind, space, 2);
  refreshPowerProjection(G);
  log(G, power, "minorBuilt", {minor, kind, space, steps: 2, cost: decision.cost});
  return undefined;
};

export const constructFleet = (G: ImperialElegyState, ctx: Ctx, space: SpaceId, kind: "squadron" | "dreadnought", reduced = false): string | void => {
  const playerID = ctx.playerID ?? null;
  // Validate before spending, so a refused click never costs CP.
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "constructFleet") === INVALID_MOVE) return INVALID_MOVE;
  // A92 Naval Arms Race: the discount lasts this turn and the next.
  const discount =
    Number(G.powers[power].flags.navalDiscount ?? 0) > 0 &&
    G.turn <= Number(G.powers[power].flags.navalDiscountThrough ?? -1)
      ? 1
      : 0;
  const baseCost = kind === "dreadnought" ? (reduced ? 2 : 3) : reduced ? 1 : 2;
  const cost = Math.max(1, baseCost - discount);
  // 12.4: the placement gate, shared with the bot that names the port.
  if (fleetPlacementProblem(G, power, space) !== null) return INVALID_MOVE;
  if (kind === "dreadnought" && G.persistent.dreadnoughts !== true && !G.powers[power].flags.navalLimit) return INVALID_MOVE;
  // 4.2: 2 squadrons and 2 dreadnoughts each, or 4/4 after A092.
  const counter = kind === "squadron" ? "squadron" : "dreadnought";
  if (!hasCounterFor(G, power, counter)) return INVALID_MOVE;
  // 5.5.4: a port holds at most 4 naval units.
  if (navalUnitsIn(G, space).length >= PORT_NAVAL_LIMIT) return INVALID_MOVE;
  // A088/UK-3: constructing a fleet is a printed colonial action.
  const paid = requireColonialCp(G, ctx, playerID, cost);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  placeUnit(G, power, kind, space, reduced ? 1 : 2);
  // 3.3.1: the naval-unit cap on power projection changes with every new ship.
  refreshPowerProjection(G);
  log(G, power, "fleetBuilt", {space, kind});
  return undefined;
};

/** 12.4: refit a naval unit (reduced → full) in a friendly port only; the GW refit is 27.5.4 `gwRefitFleet`, and 15.2 forbids refits in a limited war. */
export const refitNavalUnit = (G: ImperialElegyState, ctx: Ctx, unitId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  if (G.phase !== "action") return INVALID_MOVE;
  const power = actor(G, playerID);
  if (power === null || power !== G.activePower || G.pending !== null) return INVALID_MOVE;
  const unit = G.units[unitId];
  if (!unit || unit.owner !== power || unit.naval !== true || !unit.space) return INVALID_MOVE;
  if (!isNavalKind(unit.kind) || unit.steps >= 2) return INVALID_MOVE;
  const space = unit.space;
  if (!friendlyPort(G, power, space)) return INVALID_MOVE;
  const paid = requireCp(G, ctx, playerID, 1);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  unit.steps = 2;
  log(G, power, "fleetRefitted", {space, kind: unit.kind, unit: unitLogInfo(unit)});
  return undefined;
};

/** 12.3 / 15.2.1: a single naval action activates each ship once and at most one transport. */
const payNavalMovement = (G: ImperialElegyState, ctx: Ctx, power: Power, ids: string[], transport: boolean): boolean => {
  const war = G.phase === "wartime" ? G.war : null;
  if (war?.movement && war.movement.kind !== "naval") return false;
  const flags = G.powers[power].flags;
  const movedIds = war?.movement?.unitIds ?? String(flags.navalMovementUnitIds ?? "").split(",").filter(Boolean);
  if (ids.some((id) => movedIds.includes(id))) return false;
  if (transport && (war?.movement?.transported === true || flags.navalMovementTransportUsed === true)) return false;
  const actionUsed = war?.movement !== undefined || flags.navalMovementActionUsed === true;
  if (!actionUsed) {
    const paid = transport ? requireCp(G, ctx, ctx.playerID ?? null, 1)
      : requireColonialCp(G, ctx, ctx.playerID ?? null, 1, ["freeColonialCp", "freeOperationCp"]);
    if (paid !== power) return false;
    if (war) war.movement = {kind: "naval", unitIds: []};
  }
  if (war?.movement) {
    war.movement.unitIds.push(...ids);
    if (transport) war.movement.transported = true;
  } else {
    flags.navalMovementActionUsed = true;
    flags.navalMovementUnitIds = [...movedIds, ...ids].join(",");
    if (transport) flags.navalMovementTransportUsed = true;
  }
  return true;
};

export const navalMove = (G: ImperialElegyState, ctx: Ctx, unitIds: string[], to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 3.4.1 uses a decision, not CP: validate the request, then let the controller answer.
  const preview = requireActive(G, ctx, playerID);
  if (G.phase === "wartime" && (preview === INVALID_MOVE || warActionCost(G, preview, "naval") === null ||
      unitIds.some((id) => G.war?.movement?.unitIds.includes(id)))) return INVALID_MOVE;
  if (G.phase === "gwManeuver" && hasLiveGwImpulse(G) &&
      (preview === INVALID_MOVE || !gwActionAllowance(G, preview, "naval").ok)) return INVALID_MOVE;
  if (preview !== INVALID_MOVE && Array.isArray(unitIds) && unitIds.length > 0) {
    const previewUnits = unitIds
      .map((id) => G.units[id])
      .filter((unit): unit is Unit => commandsUnit(G, preview, unit) && unit.naval === true);
    const from = previewUnits[0]?.space;
    if (previewUnits.length === unitIds.length && from && previewUnits.every((unit) => unit.space === from)) {
      // Trace the intended route with the gate open to find the strait crossing, then ask the controller.
      const route = planNavalMove(G, preview, from, to, {
        allowEnemyDestination: true,
        ignoreDardanellesGate: true,
        owners: previewUnits.map((unit) => String(unit.owner)),
      });
      if (route.ok && requestStraitPassages(G, ctx, preview, from, to, route.path)) {
        return undefined;
      }
    }
  }
  if (G.phase === "gwManeuver") {
    // GW naval movement is a flow maneuver: it validates and spends the GW budget, so do not also call requireCp.
    const gwPower = actor(G, playerID);
    if (gwPower === null || !G.gw) return INVALID_MOVE;
    // 33.1 Superior Staff Work: latch GE's first GW maneuver impulse.
    markSuperiorStaffWorkGwImpulse(G);
    // 19.1 transit interception: split the maneuver at the first box adjacent to an enemy port; the typed transit cursor finishes it after the window.
    const gwUnits = unitIds
      .map((id) => G.units[id])
      .filter((unit): unit is Unit => Boolean(unit) && commandsUnit(G, gwPower, unit) && unit!.naval === true);
    const gwFrom = gwUnits[0]?.space;
    if (
      gwUnits.length === unitIds.length &&
      gwFrom !== undefined &&
      gwFrom !== null &&
      gwUnits.every((unit) => unit.space === gwFrom)
    ) {
      const contact = navalUnitsIn(G, to).some((unit) => hostileOwner(G, gwPower, unit.owner));
      const route = planNavalMove(G, gwPower, gwFrom, to, {
        allowEnemyDestination: contact,
        // 32.1: the moving force (not the acting seat) decides whether the South may be entered.
        owners: gwUnits.map((unit) => String(unit.owner)),
      });
      if (route.ok) {
        const transitIndex = firstTransitInterceptHop(G, gwPower, route.path);
        if (transitIndex > 0) {
          const hop = route.path[transitIndex];
          const split = performGwManeuver(G, ctx, {kind: "naval", power: gwPower, unitIds, to: hop});
          if (!split.ok) return split.pending === true ? undefined : INVALID_MOVE;
          G.navalTransit = {
            power: gwPower,
            unitIds: gwUnits.map((unit) => unit.id),
            path: [...route.path],
            index: transitIndex,
          };
          openNavalTransitInterception(G, ctx);
          return undefined;
        }
        // A box with enemy ports but no ships can still be intercepted; the flow's contact path only covers hostile ships.
        if (!contact && isNavalBox(to) && navalInterceptCandidates(G, gwPower, to).length > 0) {
          const landed = performGwManeuver(G, ctx, {kind: "naval", power: gwPower, unitIds, to});
          if (!landed.ok) return landed.pending === true ? undefined : INVALID_MOVE;
          openNavalContactDecision(G, ctx, gwPower, gwFrom, to, gwUnits.map((unit) => unit.id));
          return undefined;
        }
      }
    }
    const res = performGwManeuver(G, ctx, {kind: "naval", power: gwPower, unitIds, to});
    // A 3.4.1 permission prompt is the state change; no budget was spent.
    if (!res.ok && res.pending === true) return undefined;
    return res.ok ? undefined : INVALID_MOVE;
  }
  const power = preview;
  if (power === INVALID_MOVE) return INVALID_MOVE;
  const units = unitIds
    .map((id) => G.units[id])
    .filter((u): u is Unit =>
      u !== undefined &&
      u.naval === true &&
      (G.phase === "wartime" ? commandsUnit(G, power, u) : u.owner === power));
  if (units.length === 0 || units.length !== unitIds.length || new Set(unitIds).size !== units.length) return INVALID_MOVE;
  const from = units[0].space;
  if (!from) return INVALID_MOVE;
  // Every activated stack moves together and must start in the same space.
  if (units.some((u) => u.space !== from)) return INVALID_MOVE;
  // Rule 12.3: one NMP through connected boxes and ports; an enemy destination is a 19.0 contact battle, never a stepping stone.
  const plan = planNavalMove(G, power, from, to, {
    allowEnemyDestination: true,
    owners: units.map((u) => String(u.owner)),
  });
  if (!plan.ok) return INVALID_MOVE;
  const defenders = navalUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner));
  if (defenders.length > 0) {
    // 5.5.4: at most 4 naval units may attack a port; a pure move also respects the port's capacity.
    if (!isNavalBox(to) && units.length > PORT_NAVAL_LIMIT) return INVALID_MOVE;
  } else if (movementEndProblem(G, to, units) !== null) {
    // 5.5.3 / 5.5.4: units may pass through an overstacked space but cannot end there.
    return INVALID_MOVE;
  }
  if (!payNavalMovement(G, ctx, power, unitIds, false)) return INVALID_MOVE;
  // 19.1: the first intermediate box with an adjacent enemy port interrupts the move there; the transit cursor finishes it after the window.
  const transitIndex = firstTransitInterceptHop(G, power, plan.path);
  if (transitIndex > 0) {
    const hop = plan.path[transitIndex];
    const hopFrom = plan.path[transitIndex - 1];
    for (const u of units) {
      G.spaces[from].units = G.spaces[from].units.filter((id) => id !== u.id);
      G.spaces[hop].units.push(u.id);
      u.space = hop;
    }
    G.navalTransit = {
      power,
      unitIds: units.map((u) => u.id),
      path: [...plan.path],
      index: transitIndex,
    };
    log(G, power, "navalMove", {
      from: hopFrom,
      to: hop,
      count: units.length,
      path: plan.path.slice(0, transitIndex + 1).join(","),
      nmp: plan.cost,
      transit: true,
    });
    openNavalTransitInterception(G, ctx);
    return undefined;
  }
  for (const u of units) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== u.id);
    G.spaces[to].units.push(u.id);
    u.space = to;
  }
  log(G, power, "navalMove", {from, to, count: units.length, path: plan.path.join(","), nmp: plan.cost});
  // 19.6.1(2): ships arriving in a box whose only enemy presence is unescorted land units eliminate them.
  eliminateCaughtLandUnits(G, to, power);
  // 19.1 interception first, then 19.2 avoidance; a destination box with adjacent enemy ports also opens the window.
  const interceptAtDestination = isNavalBox(to) && navalInterceptCandidates(G, power, to).length > 0;
  if ((defenders.length > 0 || interceptAtDestination) && G.battle === null) {
    openNavalContactDecision(G, ctx, power, from, to, unitIds);
  }
  return undefined;
};

/** 15.2.2 Joint Naval Operations (1 CP): place a marker, or with a destination conduct one combined 12.3 move with every same-side marker's units, removing their markers without refund. */
export const jointNaval = (
  G: ImperialElegyState,
  ctx: Ctx,
  unitIds: string[],
  to?: SpaceId,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "wartime" || G.war === null || G.gw?.active) return INVALID_MOVE;
  const war = G.war;
  if (war.status !== "maneuver" || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (G.activePower !== power) return INVALID_MOVE;
  if (!Array.isArray(unitIds) || unitIds.length === 0) return INVALID_MOVE;
  const units = unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => unit !== undefined && commandsUnit(G, power, unit) && unit.naval === true);
  if (units.length !== unitIds.length) return INVALID_MOVE;
  const from = units[0].space;
  if (!from || units.some((unit) => unit.space !== from)) return INVALID_MOVE;
  const side: WarSideName | null =
    war.attacker === power || war.attackerAllies.includes(power)
      ? "attacker"
      : war.defender === power || war.defenderAllies.includes(power)
        ? "defender"
        : null;
  if (side === null) return INVALID_MOVE;
  const sameSide = (other: Power): boolean =>
    side === "attacker"
      ? other === war.attacker || war.attackerAllies.includes(other)
      : other === war.defender || war.defenderAllies.includes(other);
  // A marker whose units moved or were eliminated is stale and cannot conduct the operation.
  const markers = (war.jointNavalMarkers ?? []).filter((entry) =>
    entry.unitIds.every((id) => {
      const unit = G.units[id];
      return unit !== undefined && unit.naval === true && unit.space === entry.space && entry.space === from;
    }));
  const partnerMarkers = markers.filter((entry) => entry.power !== power && sameSide(entry.power));

  if (to === undefined) {
    // Place (or replace) the caller's marker; the CP is lost if it is never used.
    if (requireCp(G, ctx, playerID, 1) === INVALID_MOVE) return INVALID_MOVE;
    war.jointNavalMarkers = [
      ...(war.jointNavalMarkers ?? []).filter((entry) => entry.power !== power),
      {power, unitIds: [...unitIds], space: from},
    ];
    log(G, power, "jointNavalMarkerPlaced", {space: from, count: unitIds.length});
    return undefined;
  }

  // Conducting needs at least one allied marker; a lone player takes an ordinary naval move.
  if (partnerMarkers.length === 0) return INVALID_MOVE;
  if (to === from) return INVALID_MOVE;
  const partnerUnits = partnerMarkers.flatMap((entry) =>
    entry.unitIds.map((id) => G.units[id]).filter((unit): unit is Unit => unit !== undefined),
  );
  const contact = navalUnitsIn(G, to).some((unit) =>
    hostileOwner(G, power, unit.owner) || partnerMarkers.some((entry) => hostileOwner(G, entry.power, unit.owner)),
  );
  // 15.2.2 moves one force on one 12.3 route, so every participant must trace the same path.
  let routePath: SpaceId[] | null = null;
  for (const participant of [power, ...partnerMarkers.map((entry) => entry.power)]) {
    const plan = planNavalMove(G, participant, from, to, {allowEnemyDestination: contact});
    if (!plan.ok) {
      log(G, power, "jointNavalRejected", {reason: plan.reason, ally: participant});
      return INVALID_MOVE;
    }
    if (routePath === null) routePath = [...plan.path];
    else if (plan.path.join(",") !== routePath.join(",")) {
      log(G, power, "jointNavalRejected", {reason: "route", ally: participant});
      return INVALID_MOVE;
    }
  }
  const allUnits = [...units, ...partnerUnits];
  if (!isNavalBox(to) && contact && allUnits.length > PORT_NAVAL_LIMIT) return INVALID_MOVE;
  if (!contact) {
    const endProblem = movementEndProblem(G, to, allUnits);
    if (endProblem !== null) return INVALID_MOVE;
  }
  if (requireCp(G, ctx, playerID, 1) === INVALID_MOVE) return INVALID_MOVE;
  // Remove every marker that took part (including the caller's, if any).
  war.jointNavalMarkers = (war.jointNavalMarkers ?? []).filter(
    (entry) => entry.power !== power && !partnerMarkers.some((partner) => partner.power === entry.power),
  );
  const allies = [...new Set(partnerMarkers.map((entry) => entry.power))];
  const allyFields: {ally?: Power; allies?: Power[]} = {
    ...(allies[0] === undefined ? {} : {ally: allies[0]}),
    ...(allies.length > 1 ? {allies} : {}),
  };
  // 19.1: the first intermediate box adjacent to an enemy port interrupts the joint move; the transit cursor finishes it without spending again.
  const path = routePath ?? [from, to];
  const transitIndex = firstTransitInterceptHop(G, power, path);
  if (transitIndex > 0) {
    const hop = path[transitIndex];
    for (const unit of allUnits) {
      G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
      G.spaces[hop].units.push(unit.id);
      unit.space = hop;
    }
    G.navalTransit = {
      power,
      ...allyFields,
      unitIds: allUnits.map((unit) => unit.id),
      path: [...path],
      index: transitIndex,
    };
    log(G, power, "jointNavalMove", {
      from,
      to: hop,
      count: allUnits.length,
      allies: allies.join(","),
      path: path.slice(0, transitIndex + 1).join(","),
      transit: true,
    });
    openNavalTransitInterception(G, ctx);
    return undefined;
  }
  for (const unit of allUnits) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
    G.spaces[to].units.push(unit.id);
    unit.space = to;
  }
  log(G, power, "jointNavalMove", {
    from,
    to,
    count: allUnits.length,
    allies: allies.join(","),
  });
  const interceptAtDestination = isNavalBox(to) && navalInterceptCandidates(G, power, to).length > 0;
  if ((contact || interceptAtDestination) && G.battle === null) {
    openNavalContactDecision(G, ctx, power, from, to, allUnits.map((unit) => unit.id), allyFields);
  }
  return undefined;
};

export type NavalTransportBlockReason =
  | NavalTransportReason
  | "no-seat"
  | "busy"
  | "phase"
  | "not-active"
  | "no-budget"
  | "us-north-america";

export interface NavalTransportCheck {
  ok: boolean;
  reason?: NavalTransportBlockReason;
  from?: SpaceId;
  path?: SpaceId[];
  /** 32.1 detail when the US army gate refuses the transport. */
  usRequired?: SpaceId[];
  usUnoccupied?: SpaceId[];
}

/** Charge one GW maneuver action against the phase's CP wallet (26.3). */
const spendGwManeuverBudget = (G: ImperialElegyState, power: Power): boolean => {
  if (!hasLiveGwImpulse(G)) {
    // Pre-27.1 wallet: one CP per action, with the legacy action count.
    if (!spendCpFor(G, power, 1)) return false;
    G.powers[power].flags.gwActionsThisImpulse = Number(G.powers[power].flags.gwActionsThisImpulse ?? 0) + 1;
    return true;
  }
  const allowance = gwActionAllowance(G, power, "naval");
  if (!allowance.ok) return false;
  recordGwAction(G, power, "naval", allowance);
  return true;
};

/** True when `power` may move `unit`: its own, or a US/Italian GW major's. */
const commandsUnit = (G: ImperialElegyState, power: Power, unit: Unit | undefined): boolean => {
  if (!unit) return false;
  if (G.phase === "wartime" && G.flags.italyImpulse === true) return unit.owner === "IT" && power === G.activePower;
  const major = gwAllyImpulseFor(G, power);
  if (major !== null) return unit.owner === major;
  if (unit.owner === power) return true;
  // 15.4: controlled minors contribute ordinary army/fleet counters only; elite corps/fleets cannot be carried.
  if (isPower(unit.owner) || unit.owner === "US" || unit.owner === "IT") return false;
  return (isArmyKind(unit.kind) || isNavalKind(unit.kind)) && minorController(G, unit.owner) === power;
};

/** Non-mutating 12.3 transport legality shared with the board control: `planNavalTransport`'s rules plus the live-phase, budget and 32.1 US-exit gates. */
export const navalTransportCheck = (
  G: ImperialElegyState,
  power: Power,
  landUnitId: string,
  navalUnitIds: readonly string[],
  to: SpaceId,
): NavalTransportCheck => {
  if (G.pending !== null || G.battle !== null) return {ok: false, reason: "busy"};
  if (G.phase === "action") {
    if (G.activePower !== power) return {ok: false, reason: "not-active"};
  } else if (G.phase === "wartime") {
    if (!G.war || G.war.status !== "maneuver") return {ok: false, reason: "phase"};
    if (G.activePower !== power) return {ok: false, reason: "not-active"};
  } else if (G.phase === "gwManeuver") {
    if (!G.gw?.active) return {ok: false, reason: "phase"};
    if (G.activePower !== power) return {ok: false, reason: "not-active"};
  } else {
    return {ok: false, reason: "phase"};
  }
  const cost = G.phase === "wartime" ? warActionCost(G, power, "naval") : 1;
  if (cost === null || (G.phase === "gwManeuver" ? !gwActionAllowance(G, power, "naval").ok : cpBudgetFor(G, power) < cost)) {
    return {ok: false, reason: "no-budget"};
  }
  const land = G.units[landUnitId];
  const fleet = (Array.isArray(navalUnitIds) ? [...navalUnitIds] : []).map((id) => G.units[id]);
  if (!commandsUnit(G, power, land) || land.flags?.deployedThisImpulse || G.war?.movement?.transported) return {ok: false, reason: "land-unit"};
  if (new Set(fleet).size !== fleet.length || fleet.some((unit) => !commandsUnit(G, power, unit) ||
      G.war?.movement?.unitIds.includes(unit.id))) return {ok: false, reason: "naval-unit"};
  const plan = planNavalTransport(G, power, land, fleet, to);
  if (!plan.ok) {
    return {ok: false, reason: plan.reason === "ok" ? "path" : plan.reason, from: plan.from ?? undefined, path: plan.path};
  }
  // 32.1: a US army may not leave North America while an enemy-held Mexico/Canada gate is unoccupied.
  if (land && !usArmyMayLeaveNorthAmerica(G, land, to)) {
    const exit = usCanLeaveNorthAmerica(G);
    return {
      ok: false,
      reason: "us-north-america",
      from: plan.from ?? undefined,
      path: plan.path,
      usRequired: exit.required,
      usUnoccupied: exit.unoccupied,
    };
  }
  return {ok: true, from: plan.from ?? undefined, path: plan.path};
};

/** 12.3: move one land unit with the fleet; the path and capacity rules live in `engine/navalMovement.ts`, this wrapper adds the live-window checks, 32.1 US exit and the CP/budget spend. */
export const navalTransport = (
  G: ImperialElegyState,
  ctx: Ctx,
  landUnitId: string,
  navalUnitIds: string[],
  to: SpaceId,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  const check = navalTransportCheck(G, power, landUnitId, navalUnitIds, to);
  if (!check.ok) {
    if (check.reason === "us-north-america") {
      log(G, power, "gwUsNorthAmericaBlocked", {
        unitIds: landUnitId,
        to,
        required: (check.usRequired ?? []).join(","),
        unoccupied: (check.usUnoccupied ?? []).join(","),
      });
    }
    return INVALID_MOVE;
  }
  // 12.3: the action costs one CP (the NMP is part of the action, not extra).
  if (G.phase === "gwManeuver") {
    if (!spendGwManeuverBudget(G, power)) return INVALID_MOVE;
  } else if (!payNavalMovement(G, ctx, power, [landUnitId, ...navalUnitIds], true)) return INVALID_MOVE;
  const from = check.from!;
  const path = check.path ?? [];
  const fleetIds = Array.isArray(navalUnitIds) ? navalUnitIds : [];
  const land = G.units[landUnitId];
  const fleet = fleetIds.map((id) => G.units[id]).filter((unit): unit is Unit => unit !== undefined);
  const carried: Unit[] = [land, ...fleet];
  // 12.3 + 19.1: the transport enters each box, so an enemy port adjacent to an intermediate box may intercept the whole stack there; the transit cursor finishes the landing after the window.
  const transitIndex = firstTransitInterceptHop(G, power, path);
  if (transitIndex > 0) {
    const hop = path[transitIndex];
    for (const unit of carried) moveUnitToSpace(G, unit, hop);
    G.navalTransit = {
      power,
      unitIds: carried.map((unit) => unit.id),
      path: [...path],
      index: transitIndex,
    };
    log(G, power, "navalTransport", {
      from,
      to: hop,
      unit: landUnitId,
      naval: fleetIds.join(","),
      count: carried.length,
      path: path.slice(0, transitIndex + 1).join(","),
      transit: true,
    });
    openNavalTransitInterception(G, ctx);
    return undefined;
  }
  for (const unit of carried) moveUnitToSpace(G, unit, to);
  // 15.3: the carried land unit can occupy the destination port.
  // 30.0: read the holder before the occupation marker moves, then settle the key's
  // stability exactly as a battle advance does (inert outside the Great War).
  const landingHolder = keyHolder(G, to);
  recordOccupation(G, to);
  applyGwKeyCapture(G, to, landingHolder, power, ctx);
  log(G, power, "navalTransport", {
    from,
    to,
    unit: landUnitId,
    naval: fleetIds.join(","),
    count: carried.length,
    path: path.join(","),
  });
  return undefined;
};

/** 33.2 Rapid Deployment: the UK's free naval movement action on entering a war (including the GW); it spends no CP. A 12.3 transport may carry one land unit (`landUnitId`). Declined by `declineRapidDeployment`. */
export const rapidDeploy = (
  G: ImperialElegyState,
  ctx: Ctx,
  unitIds: string[],
  to: SpaceId,
  landUnitId?: string,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power !== "UK") return INVALID_MOVE;
  if (G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (!canUseRapidDeployment(G, power)) return INVALID_MOVE;
  const grant = G.powers.UK.rapidDeployment!;
  if (G.activePower !== "UK") return INVALID_MOVE;
  if (G.phase === "wartime") {
    if (grant.scope !== "limited" || !G.war || !belligerentsOf(G.war).includes("UK")) return INVALID_MOVE;
  } else if (G.phase === "gwManeuver") {
    if (grant.scope !== "gw" || !G.gw?.active || !G.gw.belligerents.includes("UK")) return INVALID_MOVE;
  } else {
    return INVALID_MOVE;
  }
  if (!Array.isArray(unitIds) || unitIds.length === 0) return INVALID_MOVE;
  const units = unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => unit !== undefined && unit.owner === "UK" && unit.naval === true);
  if (units.length !== unitIds.length) return INVALID_MOVE;
  const from = units[0].space;
  if (!from || units.some((unit) => unit.space !== from)) return INVALID_MOVE;
  // 12.3 transport: the same free action may carry one army. `planNavalTransport`
  // owns the NMP path, friendly-port, capacity and trench rules.
  if (landUnitId !== undefined) {
    const land = G.units[landUnitId];
    if (!land || land.owner !== "UK" || land.naval === true) return INVALID_MOVE;
    const plan = planNavalTransport(G, power, land, units, to);
    if (!plan.ok) return INVALID_MOVE;
    const path = plan.path ?? [];
    const carried: Unit[] = [land, ...units];
    const transitIndex = firstTransitInterceptHop(G, power, path);
    G.powers.UK.rapidDeployment = {...grant, spent: true};
    if (G.phase === "wartime") noteWartimeAction(G);
    if (transitIndex > 0) {
      const hop = path[transitIndex];
      for (const unit of carried) moveUnitToSpace(G, unit, hop);
      G.navalTransit = {
        power,
        unitIds: carried.map((unit) => unit.id),
        path: [...path],
        index: transitIndex,
      };
      log(G, power, "rapidDeployment", {
        from,
        to: hop,
        count: carried.length,
        scope: grant.scope,
        land: land.id,
        transit: true,
      });
      openNavalTransitInterception(G, ctx);
      return undefined;
    }
    for (const unit of carried) moveUnitToSpace(G, unit, to);
    recordOccupation(G, to);
    log(G, power, "rapidDeployment", {
      from,
      to,
      count: carried.length,
      scope: grant.scope,
      land: land.id,
    });
    return undefined;
  }
  // Reuse the 12.3 free-naval rules: NMP path, friendly port, no enemy units or fort.
  const destinations = freeNavalDestinations(G, power, units[0]);
  if (!destinations.includes(to)) {
    // 3.4.1: the free move needs the Dardanelles controller's permission, asked before the grant is used.
    const from = units[0].space;
    if (from && freeNavalDardanellesDestinations(G, power, units[0]).includes(to)) {
      const route = planNavalMove(G, power, from, to, {ignoreDardanellesGate: true});
      if (route.ok && requestDardanellesPassage(G, ctx, power, from, to, route.path)) return undefined;
    }
    return INVALID_MOVE;
  }
  for (const unit of units) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
    G.spaces[to].units.push(unit.id);
    unit.space = to;
  }
  // The free move is still a wartime action (15.0) and breaks the pass run.
  if (G.phase === "wartime") noteWartimeAction(G);
  G.powers.UK.rapidDeployment = {...grant, spent: true};
  log(G, power, "rapidDeployment", {from, to, count: units.length, scope: grant.scope});
  return undefined;
};

/** 33.2 Rapid Deployment is optional: decline the free naval movement action. */
export const declineRapidDeployment = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power !== "UK") return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  if (!canUseRapidDeployment(G, power)) return INVALID_MOVE;
  if (G.activePower !== "UK") return INVALID_MOVE;
  if (G.phase !== "wartime" && G.phase !== "gwManeuver") return INVALID_MOVE;
  G.powers.UK.rapidDeployment = {...G.powers.UK.rapidDeployment!, spent: true};
  return undefined;
};

export const buildEf = (G: ImperialElegyState, ctx: Ctx, space: SpaceId, existing?: string): string | void => {
  const playerID = ctx.playerID ?? null;
  // 12.10: validate the printed destination before spending, so a refused click costs no CP.
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "buildEf") === INVALID_MOVE) return INVALID_MOVE;
  if (!efDestinationAllowed(G, space, power)) return INVALID_MOVE;
  // A088/UK-3: an expeditionary force is a colonial action, payable from the free grants; India's grant applies only to a new EF in India or Bengal.
  const grants: FreeCpGrant[] = ["freeColonialCp", "freeOperationCp"];
  if (existing === undefined && (space === "india" || space === "bengal")) grants.push("freeIndianCp");
  const paid = requireColonialCp(G, ctx, playerID, existing ? 1 : 2, grants);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  if (existing) {
    const unit = G.units[existing];
    if (!unit || unit.kind !== "expeditionary" || unit.owner !== power) return INVALID_MOVE;
    if (unit.space) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((id) => id !== existing);
    unit.space = space;
    G.spaces[space].units.push(existing);
  } else {
    // 4.2: a new EF is a counter the power must own.
    if (!hasCounterFor(G, power, "expeditionary")) return INVALID_MOVE;
    placeUnit(G, power, "expeditionary", space, 1);
  }
  G.spaces[space].pacification = G.spaces[space].pacification ?? 0;
  log(G, power, "expeditionary", {space});
  return undefined;
};

/** A078: an elite colonial EF destroyed in battle can be rebuilt for 1 CP. */
export const rebuildEliteColonialEf = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "buildEf") === INVALID_MOVE) return INVALID_MOVE;
  if (!canRebuildEliteColonialEf(G, power) || !eliteColonialEfDestinationAllowed(G, space, power)) return INVALID_MOVE;
  if (requireCp(G, ctx, playerID, 1) === INVALID_MOVE) return INVALID_MOVE;
  placeEliteColonialEf(G, power, space);
  log(G, power, "eliteColonialEfRebuilt", {space});
  return undefined;
};

export const placeInfluence = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 15.2 / 27.5: the phase gate runs before the wallet.
  if (requireActionFamily(G, "placeInfluence") === INVALID_MOVE) return INVALID_MOVE;
  const power = requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.powers[power].flags.alreadyInfluenced) return INVALID_MOVE;
  // 12.5.1 / 12.5.2 / 5.6: uncontrolled space, one marker, the African cap and the LoC, in one shared gate.
  if (influencePlacementProblem(G, power, space) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  state.influence = power;
  G.powers[power].flags.alreadyInfluenced = true;
  log(G, power, "influencePlaced", {space});
  return undefined;
};

export const placeDiplomacy = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 15.2 / 27.5: the phase gate runs before the wallet.
  if (requireActionFamily(G, "placeDiplomacy") === INVALID_MOVE) return INVALID_MOVE;
  const power = requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.powers[power].flags.alreadyInfluenced) return INVALID_MOVE;
  // 12.5.3 with 4.6.2's minor-power definition (Meiji, Qing, ACW); 5.6's LoC applies only to influence.
  if (diplomacyPlacementProblem(G, space, power) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  addDiplomacyMarker(state, power);
  G.powers[power].flags.alreadyInfluenced = true;
  log(G, power, "diplomacyPlaced", {space});
  // 33.1.1: a diplomacy marker counts as control for German unification, so
  // satisfying the last condition unifies Germany at once.
  checkGermanUnification(G, ctx);
  return undefined;
};

export const removeInfluence = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 15.2 / 27.5: the phase gate runs before the wallet.
  if (requireActionFamily(G, "removeInfluence") === INVALID_MOVE) return INVALID_MOVE;
  const power = requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  // 12.6: the once-per-impulse bar is printed for influence removal; a diplomacy marker is a separate 12.6 action.
  const removingInfluence = G.spaces[space]?.influence === power;
  if (removingInfluence && G.powers[power].flags.alreadyRemovedInfluence) return INVALID_MOVE;
  // 12.6: own markers only; the Africa exception and the foreign-unit bar live in the shared gate.
  if (removeMarkerProblem(G, power, space) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  if (state.influence === power) state.influence = null;
  removeDiplomacyMarker(state, power);
  if (removingInfluence) G.powers[power].flags.alreadyRemovedInfluence = true;
  // The bot PAC's roll-2 "place and remove (in that order)" needs a public record
  // that the removal happened; the marker itself is already gone by then.
  log(G, power, "markerRemoved", {space, kind: removingInfluence ? "influence" : "diplomacy"});
  return undefined;
};

export const minorAlliance = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 15.2 / 27.5: the phase gate runs before the wallet.
  if (requireActionFamily(G, "minorAlliance") === INVALID_MOVE) return INVALID_MOVE;
  // B1: bots only need to spend 2 CP to ally with a minor power; players pay 3 (12.8).
  const actorPower = actor(G, playerID);
  const botSeat = actorPower !== null
    && (isBotPower(G, actorPower) || G.powers[actorPower]?.flags?.isBot === true);
  const power = requireCp(G, ctx, playerID, botSeat ? 2 : 3);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  // Rule 12.8, with 4.2.1's five-ally cap and 4.6.2 (the US and a unified Italy are not minor powers).
  if (minorAllianceProblem(G, power, space) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  state.ally = power;
  clearDiplomacyMarkers(state);
  log(G, power, "minorAlliance", {space});
  // 3.3.1: allied-minor naval units count toward Power Projection.
  recomputeTracks(G);
  // 33.1.1: an ally marker counts as control for German unification too.
  checkGermanUnification(G, ctx);
  return undefined;
};

export const removeMinorAlliance = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  // 12.9 prints 4 CP; 12.9.1 lets a player with naval supremacy in an adjacent box pay 3.
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "breakAlliance") === INVALID_MOVE) return INVALID_MOVE;
  // The space gate runs before the wallet so a refusal here costs nothing.
  if (removeMinorAllianceProblem(G, space) !== null) return INVALID_MOVE;
  // The Victoria bot (v2) aid: "When removing an alliance marker, bots always pay
  // only 3 CP (instead of 3-4)."  Rule 34's printed cost stands for its own profile.
  const botCost = botProfileOf(G) === "victoria"
    && (isBotPower(G, power) || G.powers[power]?.flags?.isBot === true);
  const cost = botCost ? 3 : removeAllianceCost(G, power, space);
  if (!spendCpFor(G, power, cost)) return INVALID_MOVE;
  if (G.phase === "action") {
    G.powers[power].flags.actionCpSpentThisImpulse = true;
  } else if (G.phase === "wartime") {
    G.powers[power].flags.warCpSpentThisImpulse = true;
    noteWartimeAction(G);
  }
  // 12.9: flip any one ally marker on a minor to its diplomacy side, keeping the player the alliance belonged to.
  const state = G.spaces[space];
  const previous = state.ally;
  state.ally = null;
  clearDiplomacyMarkers(state);
  state.diplomacy = previous;
  log(G, power, "minorAllianceRemoved", {space, previous, cost});
  return undefined;
};

export const pacify = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId,
  a065OrBotAuto?: "marker" | boolean,
  autoSuccessArg?: boolean,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "pacify") === INVALID_MOVE) return INVALID_MOVE;
  // A65: the marker half ("decrease a pacification marker by 1, play prior to a pacification roll"); the rebel half is the normal event play in `playCard` and makes no roll.
  // 12.11 / 12.12.1: one shared gate for independent India, the land unit, the rebel army and the once-per-impulse limit.
  if (pacificationProblem(G, power, space) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  if (!state) return INVALID_MOVE;
  // 33.4 Continental Power / 33.1 Continental Focus: pacification costs 2 CP.
  const cost = pacificationCost(G, power);
  const a065 = a065OrBotAuto === "marker" ? "marker" : undefined;
  const botSeat = isBotPower(G, power) || G.powers[power]?.flags?.isBot === true;
  // B1 Priority 2: a bot's automatic pacification at a space with marker value ≥ 1
  // always succeeds. Accept the convenience flag only for a bot seat.
  const autoSuccess = botSeat && (a065OrBotAuto === true || autoSuccessArg === true);
  // Validate A65 before spending anything, so a wrong or stale row costs nothing.
  if (a065 !== undefined && !G.powers[power].hand.includes("IE-A065")) return INVALID_MOVE;
  // A088/UK-3: pacification is a printed colonial/operation action, so the free grants may pay first.
  const paid = requireColonialCp(G, ctx, playerID, cost.cost, ["freeColonialCp", "freeOperationCp"]);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  // 9.1.3 / A65: the roll is immediate, so the printed window is this move's optional `a065` argument.
  if (a065 === "marker") {
    const p = G.powers[power];
    p.hand = p.hand.filter((id) => id !== "IE-A065");
    discardCard(G, power, "IE-A065");
    state.pacification = Math.max(0, (state.pacification ?? 0) - 1);
    drawCards(G, ctx, power, 1);
    log(G, power, "responsePlayed", {card: "IE-A065"});
  }
  attemptPacification(G, ctx, power, space, cost.cost, {autoSuccess});
  return undefined;
};

/** 12.1 Construct Fort: 1–2 CP (fort level = CP spent), max 3 per player, upgrade for 1 CP never to level 3; a new fort needs a European space the power controls or occupies. */
export const buildFort = (G: ImperialElegyState, ctx: Ctx, space: SpaceId, level: 1 | 2 = 1): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (requireActionFamily(G, "buildFort") === INVALID_MOVE) return INVALID_MOVE;
  // 12.12: forts are built only on the main map (which includes North Africa), except the Indian fort.
  if (SPACES[space]?.submap !== "main") return INVALID_MOVE;
  const existing = G.spaces[space]?.fort ?? null;
  if (existing !== null) {
    if (existing.power !== power) return INVALID_MOVE;
    // 33.2.3: the Indian Fort is the UK's counter and is upgraded only by its home-card event.
    if (existing.indian === true) return INVALID_MOVE;
    // 12.1's upgrade: 1 CP, one level, never to level 3.
    if (level !== 1 || existing.level >= 2) return INVALID_MOVE;
    const paid = requireGrantCp(G, ctx, playerID, 1, ["freeBuildCp"]);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    existing.level = (existing.level + 1) as 1 | 2;
    log(G, power, "fortUpgraded", {space, level: existing.level});
    return undefined;
  }
  const occupied = landUnitsIn(G, space).some((unit) => unit.owner === power);
  if (G.spaces[space]?.control !== power && !occupied) return INVALID_MOVE;
  const forts = Object.values(G.spaces).filter((s) => s.fort?.power === power).length;
  if (forts >= 3) return INVALID_MOVE;
  const paid = requireGrantCp(G, ctx, playerID, level, ["freeBuildCp"]);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  G.spaces[space].fort = {power, level};
  // 12.12 prints no per-space fort limit; the CP, the placement, one fort per space and the three-fort cap are the printed limits.
  log(G, power, "fortBuilt", {space, level});
  return undefined;
};

export const industrialize = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "action") return INVALID_MOVE;
  // 12.13: industrialization is the impulse's own card play, so only the seat
  // holding it may send this; every seat is dispatchable for response cards.
  if (power !== G.activePower) return INVALID_MOVE;
  const p = G.powers[power];
  if (G.pending !== null || p.industryCard !== null) return INVALID_MOVE;
  // 12.0 / 12.13: the industrialization card is the impulse's own card play, so it cannot follow another card (which would also throw an open Bismarck declaration to `finishImpulse`).
  if (impulseAlreadyUsed(G, power)) return INVALID_MOVE;
  // H-GE-2: a card taken from the discard this impulse cannot be played into
  // the industrialization slot this impulse either.
  if (lockedThisImpulse(G, power, cardId)) return INVALID_MOVE;
  // 12.14: CP-chained cards cannot industrialize.
  if (p.cpChain.includes(cardId)) return INVALID_MOVE;
  if (!p.hand.includes(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // 12.13: only the selected home card is live; mandatory events may also be the industrialization card.
  if (card.kind === "home" && p.selectedHomeCard !== cardId) return INVALID_MOVE;
  // 9.1.5: A105's "MUST be played as a response card if the WTT increases" also
  // shuts the industrialization slot, which would otherwise resolve its event
  // (12.13) and raise the WTT again.
  const responseOnly = responseOnlySlotBlock(G, cardId);
  if (responseOnly !== null) {
    log(G, power, "industrializeRejected", {card: cardId, reasons: responseOnly.reason});
    return INVALID_MOVE;
  }
  // 33.6 Europeanization: the Ottomans may not play their own card to industrialize.
  const industry = industryRoll(G, power, card.cp, {cardOwner: power, cardId});
  if (!industry.allowed) {
    log(G, power, "industrializeRejected", {card: cardId, reasons: industry.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  p.hand = p.hand.filter((id) => id !== cardId);
  G.passed = [];
  p.industryCard = cardId;
  if (p.selectedHomeCard === cardId) p.selectedHomeCard = null;
  log(G, power, "industrializeCard", {card: cardId});
  G.cpRemaining = 0;
  // 12.13: a mandatory event played into industrialization still triggers; its printed CP are not granted.
  if (card.type === "mandatory" || card.type === "mandatoryResponse") {
    const done = resolveCard(G, ctx, power, card);
    if (!done || G.pending !== null) {
      G.flags.pendingCard = cardId;
      G.flags.pendingMandatory = false;
      return undefined;
    }
    G.resolvingCard = null;
  }
  finishImpulse(G, ctx);
  return undefined;
};

// ------------------------------------------------- national characteristics
export type AuSpecialAction = "reforms" | "expandCitizenship" | "incorporate";

/** AU special actions (33.4), 3 CP each: Reforms grants one eligible nationality its rights; Expand Citizenship rolls for full citizenship (3+); Incorporate takes an allied minor whose nationality has full citizenship. */
export const auAction = (
  G: ImperialElegyState,
  ctx: Ctx,
  action: AuSpecialAction,
  target: string,
  sacrificeStability = false,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (power !== "AU" || G.phase !== "action") return INVALID_MOVE;

  if (action === "reforms") {
    const decision = auRightsDecision(G, target);
    if (!decision.allowed) {
      log(G, "AU", "auActionRejected", {action, nationality: target, reasons: decision.reasons.join(" | ")});
      return INVALID_MOVE;
    }
    const paid = requireCp(G, ctx, playerID, 3);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    G.powers.AU.rights.push(target);
    log(G, "AU", "auRightsGranted", {nationality: target});
    return undefined;
  }

  if (action === "expandCitizenship") {
    const decision = canGrantCitizenship(G, "AU", target, {sacrificeStability});
    if (!decision.allowed) {
      log(G, "AU", "auActionRejected", {action, nationality: target, reasons: decision.reasons.join(" | ")});
      return INVALID_MOVE;
    }
    const paid = requireCp(G, ctx, playerID, 3);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    // 33.4.1: the stability sacrifice is optional and paid before the roll.
    if (decision.requiresStabilityLoss) changeStability(G, "AU", -1, ctx);
    const roll = die(ctx, 6);
    const success = roll >= decision.rollNeeded;
    if (success) grantAuCitizenship(G, target);
    log(G, "AU", "auCitizenshipRoll", {
      nationality: target,
      roll,
      needed: decision.rollNeeded,
      success,
      stabilitySpent: decision.requiresStabilityLoss,
    });
    return undefined;
  }

  if (action === "incorporate") {
    const decision = auIncorporateDecision(G, target);
    if (!decision.allowed) {
      log(G, "AU", "auActionRejected", {action, space: target, reasons: decision.reasons.join(" | ")});
      return INVALID_MOVE;
    }
    const paid = requireCp(G, ctx, playerID, 3);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
    const state = G.spaces[decision.space];
    setSpaceControl(G, decision.space, "AU");
    state.homeOverride = "AU";
    state.ally = null;
    clearDiplomacyMarkers(state);
    if (decision.minor !== null) {
      for (const id of Object.keys(G.units)) {
        if (G.units[id].owner === decision.minor) removeUnit(G, id);
      }
    }
    recomputeTracks(G);
    log(G, "AU", "auIncorporated", {space: decision.space, minor: decision.minor, nationality: decision.nationality});
    return undefined;
  }

  return INVALID_MOVE;
};

/** 33.3 The Zouaves: rebuild the eliminated Zouave in Algeria for 1 CP in the action phase; the prep-phase rebuild is `applyPrepCharacteristics`. */
export const rebuildZouave = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (power !== "FR" || G.phase !== "action") return INVALID_MOVE;
  if (Object.values(G.units).some((u) => u.kind === "zouave" && u.owner === "FR")) {
    log(G, "FR", "zouaveRebuildRejected", {reasons: "The Zouaves are already in play"});
    return INVALID_MOVE;
  }
  // 33.3: the rebuild happens *in Algeria* — a controlled FR colonial key with no
  // live rebel army. A lost Algeria therefore blocks the action before CP are spent.
  if (G.powers.FR.eliminated) {
    log(G, "FR", "zouaveRebuildRejected", {reasons: "France is eliminated"});
    return INVALID_MOVE;
  }
  if (!eliteColonialEfDestinationAllowed(G, "algeria", "FR")) {
    log(G, "FR", "zouaveRebuildRejected", {reasons: "The Zouaves can only be rebuilt in controlled Algeria"});
    return INVALID_MOVE;
  }
  const paid = requireCp(G, ctx, playerID, 1);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  placeUnit(G, "FR", "zouave", "algeria", 1);
  log(G, "FR", "zouaveRebuilt", {space: "algeria", free: false});
  return undefined;
};

/** Unit kinds a controlled allied minor may contribute to the controller's TSRR rail move. */
const TSRR_MINOR_ARMY_KINDS: readonly Unit["kind"][] = ["army", "reserveArmy", "minorArmy"];

/** 15.4 + 15.2.5: a controlled minor's army counts as the controller's army for the TSRR rail allowance, which `characteristics.ts#tsrrRail` does not model; wartime only (12.8). Returns null when the unit is not such a minor army. */
export const tsrrMinorRailDecision = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
): TsrrRailDecision | null => {
  const unit = G.units[unitId];
  if (!unit || isPower(unit.owner)) return null;
  if (minorController(G, unit.owner) !== power) return null;
  const base = tsrrRail(G, power, unitId, to);
  const reasons = base.reasons.filter((reason) => reason !== "The unit is not owned by this power");
  if (G.phase !== "wartime") reasons.push("An allied minor's army may only rail during wartime (12.8)");
  if (!TSRR_MINOR_ARMY_KINDS.includes(unit.kind)) reasons.push("Only one army may be railed");
  return {...base, allowed: reasons.length === 0, reasons};
};

/** 33.5 Trans-Siberian Railroad: one free army rail move along the line per impulse (RU, and RU's allies in wartime); rules in `engine/characteristics.ts#tsrrRail`, minors via `tsrrMinorRailDecision` (15.4). */
/** NG-38 Eastern Ambitions, Special: RU may spend 3 CP to reveal this card and take control of Manchuria or Korea (once); the goal stays private until then. */
export const EASTERN_AMBITIONS_GOAL = "NG-38";
export const EASTERN_AMBITIONS_TARGETS: readonly SpaceId[] = ["manchuria", "korea"];

export const easternAmbitionsDecision = (G: ImperialElegyState, power: Power, space: string): {allowed: boolean; reasons: string[]} => {
  const reasons: string[] = [];
  if (power !== "RU") reasons.push("the special belongs to Russia");
  if (!G.powers.RU?.goals.includes(EASTERN_AMBITIONS_GOAL)) reasons.push("Eastern Ambitions is not in hand");
  if ((G.revealedGoals ?? []).includes(EASTERN_AMBITIONS_GOAL)) reasons.push("Eastern Ambitions is already revealed");
  if (!EASTERN_AMBITIONS_TARGETS.includes(space as SpaceId)) reasons.push("the special takes Manchuria or Korea");
  return {allowed: reasons.length === 0, reasons};
};

export const revealEasternAmbitions = (G: ImperialElegyState, ctx: Ctx, space: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  const check = easternAmbitionsDecision(G, power, space);
  if (!check.allowed) {
    log(G, power, "easternAmbitionsRejected", {space, reasons: check.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  const paid = requireCp(G, ctx, playerID, 3);
  if (paid === INVALID_MOVE) return INVALID_MOVE;
  const spender = paid;
  markGoalRevealed(G, EASTERN_AMBITIONS_GOAL);
  setSpaceControl(G, space as SpaceId, spender);
  recomputeTracks(G);
  log(G, spender, "easternAmbitionsRevealed", {space});
  return undefined;
};

export const tsrrRailMove = (G: ImperialElegyState, ctx: Ctx, unitId: string, to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  const decision = tsrrMinorRailDecision(G, power, unitId, to) ?? tsrrRail(G, power, unitId, to);
  if (!decision.allowed) {
    log(G, power, "tsrrRailRejected", {unitId, to, reasons: decision.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  const unit = G.units[unitId];
  const from = unit.space ?? null;
  if (from) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unitId);
  G.spaces[to].units.push(unitId);
  unit.space = to;
  // 15.3: a railed army (a controlled minor's army, 15.4) occupies the space.
  recordOccupation(G, to);
  G.powers[power].flags.tsrrRailImpulse = tsrrImpulseKey(G);
  log(G, power, "tsrrRail", {unitId, from: decision.from, to});
  return undefined;
};

/** 33.6 Jihad: spend one marker before the dice for -1 to the opponent in an OT home / Caucasus / Great Game land battle. */
export const useJihad = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || power !== "OT") return INVALID_MOVE;
  const decision = jihadUse(G, power, G.battle);
  if (!decision.allowed || G.battle === null || decision.opponentSide === null) {
    log(G, "OT", "jihadRejected", {reasons: decision.reasons.join(" | ")});
    return INVALID_MOVE;
  }
  const battle = G.battle;
  G.powers.OT.jihad = Math.max(0, (G.powers.OT.jihad ?? 1) - 1);
  if (decision.opponentSide === "attacker") {
    recordBattleDrm(battle, "attacker", -1, "jihad", undefined, "jihad");
  } else {
    recordBattleDrm(battle, "defender", -1, "jihad", undefined, "jihad");
  }
  if (battle.attackDrmTotal !== undefined) {
    if (decision.opponentSide === "attacker") battle.attackDrmTotal -= 1;
    else battle.defenceDrmTotal = (battle.defenceDrmTotal ?? 0) - 1;
    // The frozen list must move with the total it explains.
    refreshBattleDrmSnapshot(G, battle);
  }
  battle.jihadUsed = true;
  log(G, "OT", "jihadUsed", {space: battle.to, opponent: decision.opponent, markers: G.powers.OT.jihad});
  return undefined;
};

export const cpChain = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "action" || G.pending !== null) return INVALID_MOVE;
  // 12.14: the chain funds the impulse's own card play, so only its holder may
  // send this; every seat is dispatchable for response cards.
  if (power !== G.activePower) return INVALID_MOVE;
  const p = G.powers[power];
  // 12.0 / 12.14: a chained card is the impulse's own card play, so it cannot follow another card (which would also throw an open Bismarck declaration to `finishImpulse`).
  if (impulseAlreadyUsed(G, power)) return INVALID_MOVE;
  // H-GE-2: playing a card into the CP chain is its play for this impulse too.
  if (lockedThisImpulse(G, power, cardId)) return INVALID_MOVE;
  if (p.cpChain.length >= CP_CHAIN_MAX_CARDS) return INVALID_MOVE;
  if (p.cpChain.includes(cardId)) return INVALID_MOVE;
  if (!p.hand.includes(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // 9.1.5: chaining a mandatory card resolves its event now, so A105's own CP
  // clause applies here too — "MUST be played as a response card if the WTT
  // increases" and "3 or fewer cards in hand" both bind the card's event.
  if (card.type === "mandatoryResponse" && !cpPlayability(G, power, cardId).ok) return INVALID_MOVE;
  p.hand = p.hand.filter((id) => id !== cardId);
  p.cpChain.push(cardId);
  G.passed = [];
  log(G, power, "cpChained", {card: cardId});
  // 12.14: a mandatory event played into the chain still triggers now (the rule text is "played into the CP chain").
  if (card.type === "mandatory" || card.type === "mandatoryResponse") {
    const done = resolveCard(G, ctx, power, card);
    if (!done || G.pending !== null) {
      G.flags.pendingCard = cardId;
      G.flags.pendingMandatory = true;
      G.flags.pendingCardChained = true;
      return undefined;
    }
    G.resolvingCard = null;
  }
  finishImpulse(G, ctx);
  return undefined;
};

/** Rule 12.14: convert the CP Chain into CP for one action this action phase (capped at 4 by `cpChainResolution`); the cards stay faceup until `finishImpulse` discards them. */
export const useCpChain = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "action" || G.pending !== null) return INVALID_MOVE;
  // 12.14: the chain-funded action starts with no CP in hand; the funding card comes from hand (errata), not from the chain.
  if (G.cpRemaining > 0) return INVALID_MOVE;
  if (cpChainSpent(G, power)) return INVALID_MOVE;
  const p = G.powers[power];
  if (p.cpChain.length === 0) return INVALID_MOVE;
  if (!p.hand.includes(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // A mandatory event always plays its event alongside its CP (9.0/9.1.4), so
  // it is not "a card played for CP"; a home card is an ordinary CP card (9.1.1)
  // and may fund the chain like any other — `playCard` already returns it to the
  // pool instead of discarding it.
  if (card.type === "mandatory" || card.type === "mandatoryResponse") return INVALID_MOVE;
  if (!cpPlayability(G, power, cardId).ok) return INVALID_MOVE;
  const resolved = cpChainResolution(G, power);
  if (resolved.cpSpendable <= 0) return INVALID_MOVE;
  // Reuse the canonical CP-play path for the card's removal/discard rules.
  const played = playCard(G, ctx, cardId, "cp");
  if (played !== undefined) return played;
  if (G.pending !== null) return INVALID_MOVE;
  // One action cannot exceed 4 CP: the card's CP plus the chain's share are one budget.
  G.cpRemaining = Math.min(G.cpRemaining + resolved.cpSpendable, CP_CHAIN_SINGLE_ACTION_CAP);
  G.impulseCardCp = G.cpRemaining;
  p.flags.impulseCpBudget = G.cpRemaining;
  G.flags.cpChainActive = true;
  p.flags.cpChainSpent = true;
  G.flags.cpChainActionUsed = false;
  log(G, power, "cpChainUsed", {card: cardId, cp: G.cpRemaining});
  return undefined;
};

/** 15.2.3 Deploy Reserves: move reserve armies to a controlled or occupied main-map space with a land-only LoC; they cannot attack, support or move that impulse. A063 Rapid Mobilization adds one free deploy. */
export const deployReserves = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId,
  count?: number,
  options: {polishReserve?: boolean} = {},
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  if (G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (G.phase !== "wartime" || !G.war || G.war.status !== "maneuver") return INVALID_MOVE;
  if (!holdsWarImpulse(G, power) || G.flags.italyImpulse === true) return INVALID_MOVE;
  // 15.2.3: main map, controlled or occupied by the active player (not merely
  // an ally), and a land-only LoC.
  if (deployReserveSpaceProblem(G, power, space) !== null) return INVALID_MOVE;
  const state = G.spaces[space];
  const p = G.powers[power];
  const limit = deployReserveLimit(G, power, G.war);
  const requested = count === undefined ? limit : Math.floor(count);
  if (!Number.isFinite(requested) || requested < 1 || requested > limit) return INVALID_MOVE;
  // A box resident deploys whether reserve army or 25.6 bonus army; an attached EC follows its host below.
  const plan = planDeployReserves(G, power, space, requested);
  if (plan.chosen.length === 0) return INVALID_MOVE;
  // A063 Rapid Mobilization and 33.1 Superior Staff Work give alternatives, not cumulative free deploys.
  const rapidFree = rapidMobilizationFreeDeploy(G, power, G.war);
  const staffFree = !rapidFree && superiorStaffWorkFreeDeploy(G, power, G.war);
  const free = rapidFree || staffFree;
  if (free) {
    // 15.2.3: the bonus deploy closes the response window but leaves the normal action available.
    p.flags.warFreeDeployThisImpulse = true;
    noteWartimeAction(G);
  } else if (requireCp(G, ctx, playerID, 1) === INVALID_MOVE) return INVALID_MOVE;
  const placed: string[] = [];
  for (const id of plan.chosen) {
    p.reserves = p.reserves.filter((reserveId) => reserveId !== id);
    state.units.push(id);
    const unit = G.units[id];
    unit.space = space;
    unit.flags = {...(unit.flags ?? {}), deployedThisImpulse: true};
    placed.push(id);
  }
  // 25.6: a boxed EC deploys attached to a reserve army and stays outside the allowance count.
  const attached = deployAttachedEliteCorps(G, power, placed, space);
  if (rapidFree) p.flags.rapidFreeDeployUsed = true;
  if (staffFree) {
    p.flags.superiorStaffWorkUsed = true;
    log(G, power, "superiorStaffWork", {space, count: placed.length});
  }
  // 22.5(2): a player controlling an independent Poland may also deploy one Polish reserve army, with no extra CP.
  const polish = options.polishReserve === false ? null : deployPolishReserve(G, power, space);
  log(G, power, "deployedReserves", {space, count: placed.length, free, polish: polish !== null, attached: attached.length});
  return undefined;
};

/** 22.5(2): deploy one Polish reserve army with the controller's deploy-reserves action; the target space when Poland may deploy there, else Polish home. */
const deployPolishReserve = (
  G: ImperialElegyState,
  power: Power,
  preferred: SpaceId,
): string | null => {
  if (polishReserveDeployer(G) !== power) return null;
  const target = polishDeploySpace(G, power, preferred);
  if (target === null) return null;
  const id = polishReserveIds(G)[0];
  const box = G.nonPlayerBuildBox?.poland;
  const unit = id === undefined ? undefined : G.units[id];
  const state = G.spaces[target];
  if (id === undefined || !box || !unit || !state) return null;
  box.reserveArmies = box.reserveArmies.filter((reserveId) => reserveId !== id);
  state.units.push(id);
  unit.space = target;
  unit.flags = {...(unit.flags ?? {}), deployedThisImpulse: true};
  log(G, power, "deployedPolishReserve", {space: target, unit: id});
  return id;
};

/** 12.15 Redeployment: 1 CP moves all land units unlimited distance by land, paid once per impulse, not per unit; a unit with no route stays put, and with no legal mover the call is refused. */
export const redeploy = (
  G: ImperialElegyState,
  ctx: Ctx,
  unitId: string | readonly string[],
  to: SpaceId,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const ids = typeof unitId === "string" ? [unitId] : [...unitId];
  if (ids.length === 0) return INVALID_MOVE;
  if (G.phase === "gwManeuver") {
    // In the Great War this button is march (adjacent) or rail (friendly path),
    // and one maneuver can move the selected stack for one budget point.
    const gwPower = actor(G, playerID);
    if (gwPower === null || !G.gw) return INVALID_MOVE;
    const units = ids.map((id) => G.units[id]);
    if (units.some((unit) => !unit?.space) || units.some((unit) => unit!.space !== units[0]!.space)) return INVALID_MOVE;
    const adjacent = units[0]!.space ? neighboursOf(units[0]!.space!).includes(to) : false;
    // 33.1 Superior Staff Work: latch GE's first GW maneuver impulse.
    markSuperiorStaffWorkGwImpulse(G);
    const res = performGwManeuver(
      G,
      ctx,
      adjacent
        ? {kind: "march", power: gwPower, unitIds: ids, to}
        : {kind: "rail", power: gwPower, unitIds: ids, to},
    );
    return res.ok ? undefined : INVALID_MOVE;
  }
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase === "wartime") return moveWartimeLandStack(G, ctx, power, ids, to);
  if (G.powers[power].flags.redeployActionThisImpulse !== true) {
    if (requireCp(G, ctx, playerID, 1) === INVALID_MOVE) return INVALID_MOVE;
    G.powers[power].flags.redeployActionThisImpulse = true;
  }
  let moved = 0;
  for (const id of ids) {
    if (moveOneLandUnit(G, power, id, to) === undefined) moved += 1;
  }
  if (moved === 0) return INVALID_MOVE;
  resolveDeferredNavalWork(G, ctx);
  return undefined;
};

/** 15.2.4–5: validate the whole stack before charging the first move of a march or rail action. */
const moveWartimeLandStack = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  ids: string[],
  to: SpaceId,
): string | void => {
  const war = G.war;
  if (!war || warActionCost(G, power, "land") === null || new Set(ids).size !== ids.length) return INVALID_MOVE;
  const units = ids.map((id) => G.units[id]);
  const plans = ids.map((id) => planWartimeLandMove(G, power, id, to));
  const rejected = plans.find((plan) => !plan.ok);
  if (rejected) {
    log(G, power, "wartimeMoveRejected", {kind: rejected.kind, to, reason: rejected.reason ?? ""});
    return INVALID_MOVE;
  }
  const kind = plans[0].kind;
  if (plans.some((plan) => plan.kind !== kind) || movementEndProblem(G, to, units) !== null) return INVALID_MOVE;
  const railed = wartimeRailed(G, power) + units.filter((unit) => !unit.attachedTo || !ids.includes(unit.attachedTo)).length;
  if (kind === "rail" && railed > railAllowance(G, G.flags.italyImpulse ? "IT" : power)) return INVALID_MOVE;
  if (!war.movement) {
    if (requireCp(G, ctx, ctx.playerID ?? null, 1) === INVALID_MOVE) return INVALID_MOVE;
    war.movement = {kind, unitIds: []};
  }
  war.movement.unitIds.push(...ids);
  if (kind === "rail") G.powers[power].flags.wartimeRailedThisImpulse = railed;
  for (const [index, unit] of units.entries()) {
    const path = plans[index].path;
    moveUnitToSpace(G, unit, to);
    const args = {unit: unit.id, from: path[0], to, path: path.join(",")};
    if (kind === "rail") log(G, power, "wartimeRail", args);
    else log(G, power, "wartimeMarch", args);
  }
  queuePortNavalDisplacements(G, power, to);
  recordOccupation(G, to);
  if (G.spaces[to].occupiedBy === power) recordWarKnockoutCapture(G, to, power);
  resolveDeferredNavalWork(G, ctx);
  openKnockoutDisplacement(G, ctx);
  return undefined;
};

/** One unit's part of a 12.15 redeployment: ownership, the 15.2.3 deploy lock, friendly destination, stacking and the land route. */
const moveOneLandUnit = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
): string | void => {
  const unit = G.units[unitId];
  if (!unit || unit.owner !== power || unit.naval) return INVALID_MOVE;
  // 15.2.3: a reserve army deployed this impulse cannot move.
  if (unit.flags?.deployedThisImpulse === true) return INVALID_MOVE;
  if (typeof unit.flags?.gwEntryLockPower === "string") return INVALID_MOVE;
  // 12.15: redeployment ends in a controlled space or an uncontrolled influenced
  // space — never an allied space outside wartime.
  if (!redeploySpaceHeld(G, power, to)) return INVALID_MOVE;
  // 3.2.8: armies and elite corps cannot enter naval bases; the EF flavours may.
  if (armyBarredFromNavalBase(to, unit.kind)) return INVALID_MOVE;
  // 5.5.3: units may pass through an overstacked space but cannot end there; only the destination is checked.
  if (movementEndProblem(G, to, [unit]) !== null) return INVALID_MOVE;
  const from = unit.space ?? null;
  if (from === null) return INVALID_MOVE;
  // 12.15: peacetime redeployment needs a land route, not a teleport. 12.15 Special Redeployment lets an EC / elite colonial EF / Zouave take a naval route when it ends stacked with a friendly army.
  if (
    G.war === null && !G.gw?.active &&
    !redeployLandPath(G, power, from, to) &&
    !specialRedeployPath(G, power, unit, to)
  ) return INVALID_MOVE;
  G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unitId);
  G.spaces[to].units.push(unitId);
  unit.space = to;
  // 15.3: the last player to solely be in a space occupies it.
  recordOccupation(G, to);
  return undefined;
};

export const landBattle = (G: ImperialElegyState, ctx: Ctx, from: SpaceId, to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  if (G.phase === "gwManeuver") {
    // The flow maneuver owns both validation and the single GW budget charge.
    const gwPower = actor(G, playerID);
    if (gwPower === null || !G.gw) return INVALID_MOVE;
    // 33.1 Superior Staff Work: GE's first GW maneuver impulse.
    markSuperiorStaffWorkGwImpulse(G);
    const res = performGwManeuver(G, ctx, {kind: "landBattle", power: gwPower, from, to});
    if (res.ok) {
      settleCulturalSymbolLoss(G);
      // 30.2: a battle can be the last act that removes a declared minor's troops while its home is already occupied.
      resolveGwNonPlayerEliminations(G, ctx);
    }
    return res.ok ? undefined : INVALID_MOVE;
  }
  const power = requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "action" && G.phase !== "wartime") return INVALID_MOVE;
  const battle = beginLandBattle(G, ctx, power, from, to);
  if (!battle) return INVALID_MOVE;
  // 33.3 Cultural Symbol: a battle resolved in place can occupy Paris.
  settleCulturalSymbolLoss(G);
  // A094: a one-sided/early-finished land battle may already have closed.
  if (G.battle === null && G.pending === null) sweepBoxerDisplacement(G);
  return undefined;
};

export const navalBattle = (G: ImperialElegyState, ctx: Ctx, from: SpaceId, to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  if (G.phase === "gwManeuver" && hasLiveGwImpulse(G)) {
    const power = actor(G, playerID);
    if (power === null) return INVALID_MOVE;
    const unitIds = navalUnitsIn(G, from).filter((unit) => commandsUnit(G, power, unit)).map((unit) => unit.id);
    return navalMove(G, ctx, unitIds, to);
  }
  const power = requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "action" && G.phase !== "wartime" &&
      !(G.phase === "gwManeuver" && !hasLiveGwImpulse(G))) return INVALID_MOVE;
  // 19.2: the defender may avoid any naval battle, including an explicit attack; 19.1 interception offers no avoid attempt.
  if (G.battle === null) {
    const defenders = navalUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner));
    const defender = defenders.length > 0 ? navalDefenderPower(G, to) : null;
    if (defender !== null) {
      const attackers = navalUnitsIn(G, from)
        .filter((unit) => commandsUnit(G, power, unit))
        .map((unit) => unit.id);
      if (attackers.length > 0) {
        openNavalAvoidDecision(G, ctx, power, defender, from, to, attackers);
        return undefined;
      }
    }
  }
  // 19.5 footnote: an explicit port attack from a box is treated as taking place in that box for the port-count BDRMs.
  const battle = beginNavalBattle(G, ctx, power, from, to,
    !isNavalBox(to) && isNavalBox(from) && portBoxes(to).includes(from) ? {portBox: from} : {},
  );
  if (!battle) return INVALID_MOVE;
  return undefined;
};

const moveUnitToSpace = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  const from = unit.space;
  if (from && G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
  if (!G.spaces[to].units.includes(unit.id)) G.spaces[to].units.push(unit.id);
  unit.space = to;
};

/** Non-mutating 19.10 legality check shared with the board control: enemy coastal port, origin in an adjacent naval box (or a loading friendly port), 1–2 own armies, a 2:1 escort if an enemy fleet is there, and stacking room. */
export type AmphibiousBlockReason =
  | "no-seat"
  | "not-active"
  | "phase"
  | "busy"
  | "no-cp"
  | "unit-count"
  | "target-port"
  | "target-friendly"
  /** 19.10: a neutral power's port is not "enemy controlled (or occupied)". */
  | "target-neutral"
  | "origin"
  | "origin-not-adjacent"
  | "army"
  | "army-location"
  | "naval-base"
  /** 3.4.1(4): the Eastern Med landing must take the Dardanelles first. */
  | "dardanelles-first"
  | "escort"
  | "landing-room"
  /** GW tutorial: the UK may not assault a GE home port holding GE naval units. */
  | "scenario-german-port"
  /** 32.1: only the US can have units in the South space. */
  | "us-south";

export interface AmphibiousCheck {
  ok: boolean;
  reason?: AmphibiousBlockReason;
  /** The naval box the assault launches from, when it can be resolved. */
  box?: SpaceId;
  /** Enemy naval units inside the target port. */
  enemyNaval?: number;
  /** Friendly naval units in the ports adjacent to the target. */
  ownNaval?: number;
  /** Ships required by the 2:1 escort rule. */
  needShips?: number;
  /** Stacking room left in an undefended port. */
  room?: number;
}

export const amphibiousAssaultCheck = (
  G: ImperialElegyState,
  power: Power | null,
  from: SpaceId,
  to: SpaceId,
  unitIds: string[],
): AmphibiousCheck => {
  if (power === null) return {ok: false, reason: "no-seat"};
  // 27.5 lists naval movement among the Great War actions; the Historical GW's "the UK cannot assault GE home spaces containing a GE naval unit" applies only in the GW (wartime shares the list).
  if (G.phase !== "action" && G.phase !== "wartime" && G.phase !== "gwManeuver") return {ok: false, reason: "phase"};
  if (G.pending !== null || G.battle !== null) return {ok: false, reason: "busy"};
  if (G.phase === "action" && G.activePower !== power) return {ok: false, reason: "not-active"};
  // 27.1/27.5: one budget-funded GW action per impulse, charged as a naval action.
  if (G.phase === "gwManeuver") {
    if (!G.gw?.active || G.activePower !== power || G.powers[power].eliminated) return {ok: false, reason: "not-active"};
    if (!gwActionAllowance(G, power, "naval").ok) return {ok: false, reason: "no-cp"};
  }
  if (!Array.isArray(unitIds) || unitIds.length === 0 || unitIds.length > 2) {
    return {ok: false, reason: "unit-count"};
  }
  const toDef = SPACES[to];
  if (!toDef || isNavalBox(to) || portBoxes(to).length === 0) return {ok: false, reason: "target-port"};
  // 3.2.8: armies can never enter naval bases, so a naval-base target is refused.
  if (armyBarredFromNavalBase(to, "army")) return {ok: false, reason: "naval-base"};
  const target = G.spaces[to];
  if (!target) return {ok: false, reason: "target-port"};
  // 26.3: during the US/Italian impulse the controller commands that major's units.
  const armies = unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && commandsUnit(G, power, unit) && !unit!.naval);
  // 32.1: only US units may enter the South — ask the landing force, not the seat.
  if (usSouthForceRefusal(G, armies, to) !== null) return {ok: false, reason: "us-south"};
  if (cpBudgetFor(G, power) < 1) return {ok: false, reason: "no-cp"};
  if (armies.length !== unitIds.length || !armies.every((unit) => isArmyKind(unit.kind))) {
    return {ok: false, reason: "army"};
  }
  let box: SpaceId | null = null;
  if (isNavalBox(from)) {
    if (!portBoxes(to).includes(from)) return {ok: false, reason: "origin-not-adjacent"};
    box = from;
  } else {
    if (!SPACES[from] || portBoxes(from).length === 0) return {ok: false, reason: "origin"};
    if (!friendlySpace(G, from, power)) return {ok: false, reason: "origin"};
    box = portBoxes(from).find((candidate) => portBoxes(to).includes(candidate)) ?? null;
    if (box === null) return {ok: false, reason: "origin-not-adjacent"};
  }
  // 19.10: both armies must begin the impulse in the same naval box; a port is only the loading affordance, not a legal origin.
  if (armies.some((unit) => unit.space !== box)) {
    return {ok: false, reason: "army-location", box};
  }
  // 3.4.1(4): an Eastern Mediterranean landing must first land in the Dardanelles; the assault on Istanbul from that box is refused.
  if (to === "istanbul" && box === "eastern-mediterranean") {
    return {ok: false, reason: "dardanelles-first", box};
  }
  // 19.10: "Landing in an enemy controlled (or occupied) port" — only an enemy port
  // may be assaulted.  `warSideFriendlySpace` reads the war's own sides, so a war ally
  // whose alliance chit never moved (14.2.1) or an allied minor's port is friendly too.
  if (warSideFriendlySpace(G, power, to)) {
    return {ok: false, reason: "target-friendly"};
  }
  // 4.9.4: a neutral power's port is neither friendly nor enemy, and 19.10 offers an
  // assault only against an enemy port.
  if (!spaceHostileTo(G, power, to)) {
    return {ok: false, reason: "target-neutral"};
  }
  // GW tutorial p. 7: the UK cannot assault GE home spaces containing a GE naval unit; read from the scenario's own rule block.
  if (ukNoAmphibiousGermanPorts(G) && blocksUkAmphibiousPort(G, power, to)) {
    return {ok: false, reason: "scenario-german-port"};
  }
  // 19.10: enemy naval units in the port need a 2:1 escort in adjacent boxes.
  const enemyNaval = navalUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner)).length;
  let ownNaval = 0;
  if (enemyNaval > 0) {
    ownNaval = (toDef.ports ?? []).reduce(
      (count, adjacent) => count + navalUnitsIn(G, adjacent).filter((unit) => commandsUnit(G, power, unit)).length,
      0,
    );
    const needShips = enemyNaval * 2;
    if (ownNaval < needShips) {
      return {ok: false, reason: "escort", box, enemyNaval, ownNaval, needShips};
    }
  }
  const defenders = landUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner));
  if (defenders.length === 0 && !target.fort) {
    const room = stackingLimit(G, to, power) - landUnitsIn(G, to).filter((unit) => isArmyKind(unit.kind)).length;
    if (room <= 0) return {ok: false, reason: "landing-room", box, enemyNaval, ownNaval, room: 0};
    return {ok: true, box, enemyNaval, ownNaval, room};
  }
  return {ok: true, box, enemyNaval, ownNaval};
};

/** 19.10 Amphibious assault: land up to two armies from a naval box (or a loading port) onto an enemy port; the printed checks apply (2:1 escort, -1 amphibious DRM, unopposed if undefended). */
export const amphibiousAssault = (
  G: ImperialElegyState,
  ctx: Ctx,
  from: SpaceId,
  to: SpaceId,
  unitIds: string[],
): string | void => {
  const playerID = ctx.playerID ?? null;
  // Validate before any CP is spent, so an illegal target never consumes the impulse budget.
  const check = amphibiousAssaultCheck(G, actor(G, playerID), from, to, unitIds);
  if (!check.ok) return INVALID_MOVE;
  // The GW charges the 27.1 ledger; other phases use the ordinary impulse wallet.
  const power = G.phase === "gwManeuver"
    ? (() => {
        const seat = actor(G, playerID);
        return seat !== null && spendGwManeuverBudget(G, seat) ? seat : INVALID_MOVE;
      })()
    : requireCp(G, ctx, playerID, 1);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  // 26.3: during the US/Italian impulse the controller commands that major's units.
  const armies = unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && commandsUnit(G, power, unit) && !unit!.naval);
  const box = check.box!;
  const target = G.spaces[to];
  // The origin is an adjacent naval box, or a friendly port that loads the armies into one (19.10).
  if (armies.some((unit) => unit.space === from)) {
    for (const unit of armies) moveUnitToSpace(G, unit, box);
  }
  // 19.10/19.11: the assault lands first and displaces the port fleet, whose ships fight the follow-up naval battle (19.11, no 19.2 avoidance); land defenders fight first.
  const defenders = landUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner));
  if (defenders.length === 0 && !target.fort) {
    // 19.10: an undefended port is simply occupied.
    const room = stackingLimit(G, to, power) - landUnitsIn(G, to).filter((unit) => isArmyKind(unit.kind)).length;
    const landing = armies.slice(0, Math.max(0, room));
    if (landing.length === 0) return INVALID_MOVE;
    for (const unit of landing) moveUnitToSpace(G, unit, to);
    // 19.10: an undefended port is simply occupied (15.3).
    recordOccupation(G, to, {force: true});
    if (target.occupiedBy !== power) target.occupiedBy = power;
    // 15.6: an undefended landing can be the capture of an ally's capital.
    recordWarKnockoutCapture(G, to, power);
    log(G, power, "amphibiousLanding", {from: box, to, units: landing.map((unit) => unit.id)});
    // 19.11: the port's fleet is displaced at once; its battle and interception window open from the queue.
    queuePortNavalDisplacements(G, power, to);
    resolveDeferredNavalWork(G, ctx);
    return undefined;
  }
  // 19.10: the battle fights with the selected 1-2 armies, not every army staged in
  // the box (land units may legally wait there).
  const battle = beginLandBattle(G, ctx, power, box, to, true, unitIds);
  if (!battle) return INVALID_MOVE;
  // 19.11: queue the displacement now, so it follows the land battle's outcome.
  queuePortNavalDisplacements(G, power, to);
  log(G, power, "amphibiousAssault", {from: box, to, units: armies.map((unit) => unit.id)});
  return undefined;
};

/** Non-mutating 19.1 naval interception legality shared with the board's defender control; the window keys to the last log entry (a naval move into `box` this turn). */
export type NavalInterceptBlockReason =
  | "no-seat"
  | "busy"
  | "phase"
  | "port"
  | "port-not-adjacent"
  | "not-owner"
  | "no-naval-move"
  | "not-defender"
  | "not-active"
  | "not-at-war"
  | "no-ships";

export interface NavalInterceptCheck {
  ok: boolean;
  reason?: NavalInterceptBlockReason;
  /** The power that made the naval move being intercepted. */
  mover?: Power;
  box?: SpaceId;
  port?: SpaceId;
  /** Naval units the interceptor has in the port. */
  ships?: number;
}

export const navalInterceptCheck = (
  G: ImperialElegyState,
  power: Power | null,
  port: SpaceId,
  box: SpaceId,
): NavalInterceptCheck => {
  if (power === null) return {ok: false, reason: "no-seat"};
  if (G.pending !== null || G.battle !== null) return {ok: false, reason: "busy"};
  if (G.phase !== "action" && G.phase !== "wartime" && G.phase !== "gwManeuver") {
    return {ok: false, reason: "phase"};
  }
  if (isNavalBox(port) || !isNavalBox(box)) return {ok: false, reason: "port"};
  if (!portBoxes(port).includes(box)) return {ok: false, reason: "port-not-adjacent"};
  // 19.1: ships intercept from a port of their own side; `warSideFriendlySpace`
  // lets a war ally whose alliance chit never moved (14.2.1) intercept too.
  if (!warSideFriendlySpace(G, power, port)) return {ok: false, reason: "not-owner"};
  const last = G.log[G.log.length - 1];
  if (!last || last.turn !== G.turn) return {ok: false, reason: "no-naval-move"};
  let mover: Power | null = null;
  if (last.key === "navalMove" && last.args?.to === box) mover = last.power ?? null;
  if (last.key === "gwManeuverAction" && last.args?.kind === "naval" && last.args?.to === box) {
    mover = last.power ?? null;
  }
  if (mover === null) return {ok: false, reason: "no-naval-move"};
  if (mover === power) return {ok: false, reason: "not-defender"};
  if (G.activePower !== mover) return {ok: false, reason: "not-active"};
  if (!atWar(G, power, mover)) return {ok: false, reason: "not-at-war"};
  const ships = navalUnitsIn(G, port).filter((unit) => unit.owner === power).length;
  if (ships === 0) return {ok: false, reason: "no-ships", mover, box, port};
  return {ok: true, mover, box, port, ships};
};

/** 19.1: the defender's interception right after a naval move; each intercepting port rolls 5+, and success starts a naval battle with the active player as attacker. */
export const navalIntercept = (G: ImperialElegyState, ctx: Ctx, port: SpaceId, box: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const interceptor = actor(G, playerID);
  const check = navalInterceptCheck(G, interceptor, port, box);
  if (!check.ok || interceptor === null || check.mover === undefined) return INVALID_MOVE;
  attemptInterception(G, ctx, check.mover, interceptor, port, box);
  return undefined;
};

// ------------------------------------------------------------------ war
/** Record a National Goal as faceup/public (33.1 Blood and Iron!, 33.3). */
const markGoalRevealed = (G: ImperialElegyState, goalId: string): void => {
  const revealed = G.revealedGoals ?? (G.revealedGoals = []);
  if (!revealed.includes(goalId)) revealed.push(goalId);
};

/** Rule 14.1: the primary choice must be one of the two named targets (compared by key, so `"FR"` and `{minor}` are alike). */
const warTargetKeyIn = (target: WarTarget, candidates: readonly WarTarget[]): boolean =>
  candidates.some((candidate) => warTargetKey(candidate) === warTargetKey(target));

/** Rule 13.3: apply the conquest declaration penalty, shared by player and non-player declarations. */
const applyConquestDeclarationPenalty = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  aim: "liberation" | "unification" | "conquest",
  stabilityDiscount: number,
): void => {
  if (aim !== "conquest") return;
  // Rule 13.3: raise the WTT by one, then lose that much stability; 33.3 Napoleon's Legacy reduces it by 2 while revealed.
  const penalty = conquestDeclarationPenalty(G, stabilityDiscount);
  changeWtt(G, penalty.wttDelta, ctx);
  changeStability(G, power, penalty.stabilityDelta, ctx, {cause: "war"});
};

/** Finish a war declaration after aim validation, CP spend and any 33.3 Napoleon's Legacy choice. `minor`/`ally` carry the 13.4 non-player case (13.4.2 aid, else 15.4.2 lone defence mirrored into `G.minorDeclarations`); `coDefenders` is the rest of a 14.1 two-target declaration, de-duplicated by target key. */
const finalizeWarDeclaration = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  target: PowerOrMinor,
  aim: "liberation" | "unification" | "conquest",
  objectives: SpaceId[],
  cp: number,
  stabilityDiscount = 0,
  minor: MinorWarInfo | null = null,
  coDefenderTargets: WarTarget[] = [],
): string | void => {
  if (minor === null && !isPower(target)) return INVALID_MOVE;
  // The funding card may print a conquest exception (Russo-Turkish Wars, Jihad); its id crosses every decision on `G.flags.declarationCard`.
  const declarationCard = isCardId(G.flags.declarationCard) ? G.flags.declarationCard : null;
  // Rule 14.1's two-power and optional join clauses cross as public flags, beside a non-player co-defender.
  const flagSecond = typeof G.flags.declarationSecond === "string"
    ? warTargetFromKey(G.flags.declarationSecond)
    : null;
  const flagPrimary = typeof G.flags.declarationPrimary === "string"
    ? warTargetFromKey(G.flags.declarationPrimary)
    : null;
  // The rest of a two-target declaration, from the flags or the direct argument.
  const secondTarget = flagSecond ?? coDefenderTargets[0] ?? null;
  const declared: WarTarget[] = secondTarget === null
    ? []
    : [secondTarget, ...coDefenderTargets].filter((entry, index, list) =>
      list.findIndex((other) => warTargetKey(other) === warTargetKey(entry)) === index);
  const forbidPlayers = G.flags.declarationForbid === true;
  const allowNeutralJoin = G.flags.declarationNeutralJoin === true;
  // Rule 13.2.1: the Italian beneficiary crossed the 13.4 aid search as a public flag.
  const rawItalianBeneficiary = G.flags.declarationItalianBeneficiary;
  const italianBeneficiary =
    typeof rawItalianBeneficiary === "string" && ITALIAN_UNIFICATION_STATES.includes(rawItalianBeneficiary)
      ? rawItalianBeneficiary
      : undefined;
  delete G.flags.declarationSecond;
  delete G.flags.declarationPrimary;
  delete G.flags.declarationForbid;
  delete G.flags.declarationNeutralJoin;
  delete G.flags.declarationItalianBeneficiary;
  if (declarationCard === null || !warDeclarationExemptsConquestPenalty(declarationCard)) {
    applyConquestDeclarationPenalty(G, ctx, power, aim, stabilityDiscount);
  }
  // Rule 16.1.2: remember the attacker's pre-war spaces for a later defensive victory.
  G.flags.limitedWarAttackerStart = Object.values(SPACES)
    .filter((def) => controlledBy(G, def.id, power))
    .map((def) => def.id)
    .join(",");
  // 14.1: only a player power can be the primary defender; the named targets are typed records, with the second crossing on the flags (or the argument) and both de-duplicated by key.
  const named: WarTarget[] = [];
  const addNamed = (candidate: WarTarget | null): void => {
    if (candidate === null) return;
    if (named.some((entry) => warTargetKey(entry) === warTargetKey(candidate))) return;
    named.push(candidate);
  };
  addNamed(minor !== null ? {minor: minor.minor} : isPower(target) ? target : null);
  addNamed(flagSecond);
  for (const other of coDefenderTargets) addNamed(other);
  // Errata 13.4.5 (Bismarck) fallback: a declaration that crossed a decision may arrive with one allied and one unaligned minor; as on the live path the marker covers every space the minor controls and skips the five-ally cap.
  if (declarationCard === BISMARCK_HOME_CARD) {
    const declaredMinors = named
      .filter((entry): entry is {minor: string} => !isPower(entry) && typeof entry === "object")
      .map((entry) => entry.minor);
    const infos = [...new Set(declaredMinors)]
      .map((id) => minorWarInfo(G, power, id))
      .filter((info) => info.ok);
    const alliedMinor = infos.find((info) => info.ally !== null);
    const unaligned = infos.find((info) => info.ally === null);
    if (alliedMinor !== undefined && unaligned !== undefined
      && alliedMinor.ally !== null && alliedMinor.ally !== power) {
      const newAlly = alliedMinor.ally;
      const home = applyMinorAidAlliance(G, unaligned.minor, newAlly);
      if (home !== null) {
        log(G, newAlly, "minorAlliance", {space: home});
        recomputeTracks(G);
      }
    }
  }
  const playerCandidates: Power[] = named.filter(isPower);
  const requested = flagPrimary !== null && isPower(flagPrimary) ? flagPrimary : null;
  const primary: PowerOrMinor =
    requested !== null && playerCandidates.includes(requested)
      ? requested
      : playerCandidates[0] ?? target;
  // Every named target except the primary is a co-defender (14.1), including the first target when the second is primary; a non-player's own row is `minorTarget` only as primary.
  const firstMinorIsPrimary = minor !== null && !isPower(primary);
  const namedMinors = named
    .filter(isMinorWarTargetArg)
    .map((entry) => entry.minor)
    .filter((entry) => !(firstMinorIsPrimary && entry === minor?.minor));
  const namedPlayers = named.filter(isPower).filter((entry) => entry !== primary);
  const coPower: Power | null = namedPlayers[0] ?? null;
  const coMinors: string[] = namedMinors;
  // A home card that prints a single aim (Bismarck: only unification) already
  // settled 13.2's aim step in the declaration, so the war opens at the next
  // step and the attacker need not announce it again in the War panel.
  const fixedAim = declarationCard !== null
    && warDeclarationPolicy(declarationCard)?.aims.length === 1;
  G.war = createWarState(
    G,
    power,
    primary,
    aim,
    objectives,
    cp,
    {
      ...(minor !== null ? {minor: {minor: minor.minor, ally: minor.ally}} : {}),
      ...(coMinors.length > 0 ? {coDefenderMinors: coMinors} : {}),
      ...(italianBeneficiary !== undefined ? {italianBeneficiary} : {}),
      ...(fixedAim ? {status: "alliance" as const} : {}),
    },
  );
  // 13.7 is a defending-seat action during the war-aim/alliance steps; widen dispatch, while every other move checks `G.activePower`.
  eventsOf(ctx).setActivePlayers({all: "play"});
  if (coPower !== null) {
    // Record the co-defender as a declaration target and a belligerent; it played no card (14.3 budget is its industry).
    G.war.coDefenders = [coPower];
    G.war.defenderAllies.push(coPower);
    G.war.budgets[coPower] = warBudgetFor(G, coPower, 0);
  }
  if (coMinors.length > 0) {
    // Rule 14.1: a second non-player target keeps its own marker, never its ally's.
    G.war.coDefenderMinors = [...coMinors];
    for (const entry of coMinors) {
      if (!G.war.defenderMinors.includes(entry)) G.war.defenderMinors.push(entry);
    }
  }
  // Bismarck: "may choose to forbid other players from joining the war"; minor allies still join.
  G.war.forbidPlayerJoins = forbidPlayers || undefined;
  // Aux Armes: two keys or two powers open the defending side to neutral volunteers.
  G.war.allowNeutralJoin = allowNeutralJoin || undefined;
  // Rule 8.2 / 14.2: the declaration shifts the defender one space from the attacker; a card-driven declaration is remembered for Balance of Power's response clause.
  const stamped = G.flags.declarationCard;
  G.war.declarationCard = isCardId(stamped) ? stamped : (G.resolvingCard ?? null);
  delete G.flags.declarationCard;
  // 13.4.4 (as amended): a conquest on China places the Qing army at full strength in the targeted key.
  if (minor !== null && minor.minor === "Qing China" && aim === "conquest") {
    // Errata 13.4.4: prefer the objective that is a key over the printed first space.
    const key = objectives.find((id) => isKeySpace(G, id)) ?? objectives[0];
    if (key !== undefined && G.spaces[key]) {
      // The chart prints one Qing army; a card may already have placed it.
      const existing = unitsOfPower(G, "Qing China").find((unit) => unit.kind === "minorArmy");
      if (existing !== undefined) {
        if (existing.space && G.spaces[existing.space]) {
          G.spaces[existing.space].units = G.spaces[existing.space].units.filter((id) => id !== existing.id);
        }
        existing.space = key;
        existing.steps = 2;
        G.spaces[key].units.push(existing.id);
      } else {
        placeNonPlayerCounter(G, "Qing China", "minorArmy", key, 2);
      }
      log(G, power, "qingArmyPlaced", {space: key});
    }
  }
  // Errata 13.4.4: the player aiding the Qing in a war of conquest gains a +1 card marker regardless of outcome; granted at war creation.
  if (
    minor !== null &&
    minor.minor === "Qing China" &&
    aim === "conquest" &&
    isPower(minor.ally) &&
    minor.ally !== power
  ) {
    G.powers[minor.ally].cardMarkers += 1;
    log(G, minor.ally, "qingAidCardMarker", {
      minor: minor.minor,
      cardMarkers: G.powers[minor.ally].cardMarkers,
      existingAlly: true,
    });
  }
  if (minor !== null) {
    // Rule 13.4 / 14.2 / 8.2: the aiding player ally shifts away from the attacker; the 8.2 random Italy shift applies when no player defends a unified Italy.
    const shift = applyMinorDeclarationShift(G, ctx, power, minor);
    if (shift.allyShift !== null) {
      // 8.2: with both chits neutral the aiding ally chooses its box; `chooseAllianceShift` answers it and `startWarManeuver` keeps the documented default.
      G.war.defenderShift = {
        from: shift.allyShift.from,
        to: shift.allyShift.to,
        steps: shift.allyShift.steps,
        forced: false,
        choice: shift.allyShift.needsChoice,
      };
    }
    if (minor.ally === null) {
      // Rule 13.4.2 / 15.4.2: the declaration ledger keeps the printed 8.2 random Italy shift.
      const italyShift = shift.italyShift;
      const declarations = (G.minorDeclarations ??= []);
      declarations.push({
        attacker: power,
        minor: minor.minor,
        aim,
        objectives: [...objectives],
        turn: G.turn,
        italyShift:
          italyShift !== null && italyShift.applied && italyShift.side !== null
            ? {
                roll: italyShift.roll,
                random: italyShift.random,
                side: italyShift.side,
                from: italyShift.from,
                to: italyShift.to,
              }
            : null,
      });
    }
  } else if (isPower(primary)) {
    applyDefenderDeclarationShift(G, power, primary);
    if (coPower !== null) {
      // Rule 8.2 applies to each attacked power: the primary's both-neutral choice is the live decision above, the co-defender's uses the deterministic Triple-Entente-first fallback (as 8.6) so two choices cannot collide on `G.pending`.
      const derived = declarationShiftDirection(G.powers[power].alliance, G.powers[coPower].alliance);
      const side: AllianceSide = derived ?? (canJoinAlliance(G, coPower, "te") ? "te" : "ta");
      const start = snapshotBoard(G, [coPower], []);
      const result = declarationShift(G, power, coPower, side);
      if (derived === null) reviewDefault(G, coPower, "8.2", "defender-shift", side, start);
      // The co-defender's shift is as real as the primary's, including 8.4's forced
      // join; A12 needs the record to count the exception.
      if (G.war !== null) {
        G.war.coDefenderShift = {
          power: coPower,
          from: result.from,
          to: result.to,
          steps: result.steps,
          forced: result.forced,
          choice: false,
        };
      }
      log(G, coPower, "allianceShifted", {
        from: result.from,
        to: result.to,
        steps: result.steps,
        attacker: power,
        forced: result.forced,
        secondDefender: true,
      });
    }
  }
  // 33.2 Rapid Deployment: the UK gets one free naval move on entering this war, attacking or attacked.
  if (power === "UK" || target === "UK" || primary === "UK" || coPower === "UK") {
    grantRapidDeployment(G, "limited");
  }
  G.phase = "wartime";
  eventsOf(ctx).setPhase("wartime");
  G.activePower = power;
  addLog(G, power, "warDeclared", {
    target: minor?.minor ?? target,
    secondary: coPower ?? coMinors[0] ?? undefined,
    primaryDefender: declared.length > 0 ? primary : undefined,
    aim,
    objectives: objectives.join(","),
    forbidPlayerJoins: forbidPlayers || undefined,
    allowNeutralJoin: allowNeutralJoin || undefined,
  });
  // 4.9.3: a 13.3 conquest declaration raises the WTT through `changeWtt`; at 5 a crisis roll [23.0] opens here, since the war already exists.
  if (G.wtt >= 5 && !G.gw?.active && G.pending === null) {
    openCrisisDecision(G, ctx, power, [], null);
  }
  return undefined;
};

/** Rule 13.4: a declaration on a non-player power that no player defends; 13.4.2 proceeds to initiative/budget and 15.4.2 governs the war (the non-player defends in place, never moving or attacking). Created as a real `WarState` with `minorTarget.ally === null` and mirrored into `G.minorDeclarations`. */
const finalizeUnopposedMinorDeclaration = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  minor: MinorWarInfo,
  aim: "liberation" | "unification" | "conquest",
  objectives: SpaceId[],
  cp: number,
  stabilityDiscount: number,
  coDefenderKeys: readonly string[] = [],
): string | void => {
  const lone: MinorWarInfo = {...minor, ally: null};
  const coTargets = coDefenderKeys
    .map((key) => warTargetFromKey(key))
    .filter((target): target is WarTarget => target !== null);
  const result = finalizeWarDeclaration(
    G,
    ctx,
    power,
    minorWarDefender(lone),
    aim,
    objectives,
    cp,
    stabilityDiscount,
    lone,
    coTargets,
  );
  if (result !== undefined) return result;
  log(G, power, "minorUnopposed", {target: minor.minor, war: true});
  return undefined;
};

// ------------------------------------------------------------------ 13.4.1 / 13.4.2
/** Serializable context shared by the 13.4.1 abandonment and 13.4.2 Seeking Aid decisions, so the war can be finalized after the answer. */
interface MinorDeclarationContext {
  attacker: Power;
  minor: string;
  aim: WarAimType;
  objectives: SpaceId[];
  cp: number;
  stabilityDiscount: number;
  /** Rule 14.1: the rest of a two-target declaration as target keys, created with the war. */
  coDefenders: string[];
}

/** Serializable state of one 13.4.2 aid search (the pending chain's context). */
interface SeekingAidState extends MinorDeclarationContext {
  /** Table/choice slots not yet started, in printed order. */
  slots: SeekingAidSlot[];
  /** The slot currently being worked through, after any roll-off. */
  current: {step: number; diplomacy: boolean; candidates: Power[]} | null;
  /** Index of the next candidate inside `current`. */
  index: number;
  /** Public die rolls of the current slot's roll-off, if it had one. */
  rolls: {power: Power; roll: number}[];
}

const isWarAimValue = (value: unknown): value is WarAimType =>
  value === "liberation" || value === "unification" || value === "conquest";

const objectiveList = (value: unknown): SpaceId[] | null => {
  if (!Array.isArray(value)) return null;
  if (value.some((id) => typeof id !== "string")) return null;
  return value as SpaceId[];
};

/** Re-read the shared declaration context from a pending decision. */
const minorDeclarationContext = (pending: PendingDecision): MinorDeclarationContext | null => {
  const attacker = pending.context?.attacker;
  const minor = pending.context?.minor;
  const aim = pending.context?.aim;
  const objectives = objectiveList(pending.context?.objectives);
  const cp = Number(pending.context?.cp);
  if (!isPower(attacker)) return null;
  if (typeof minor !== "string" || minor.length === 0) return null;
  if (!isWarAimValue(aim) || objectives === null || !Number.isFinite(cp)) return null;
  const rawDiscount = Number(pending.context?.stabilityDiscount ?? 0);
  const stabilityDiscount = Number.isFinite(rawDiscount) ? rawDiscount : 0;
  // Rule 14.1: the other targets travelled as a comma-joined key list.
  const rawCo = pending.context?.coDefenders;
  const coDefenders = Array.isArray(rawCo)
    ? rawCo.filter((key): key is string => typeof key === "string")
    : typeof rawCo === "string" && rawCo.length > 0
      ? rawCo.split(",")
      : [];
  return {attacker, minor, aim, objectives, cp, stabilityDiscount, coDefenders};
};

/** The `MinorWarInfo` for a power that aids the attacked non-player (13.4.2). */
const aidedMinorInfo = (G: ImperialElegyState, attacker: Power, minor: string, ally: Power): MinorWarInfo | null => {
  const info = minorWarInfo(G, attacker, minor);
  if (!info.ok || info.ally !== null) return null;
  return {ok: true, minor, home: info.home, ally};
};

/** Rule 13.4.2: an aiding player immediately gains the alliance, written before the war, and becomes the defending primary (13.4) like a pre-existing ally. */
const finalizeMinorAid = (
  G: ImperialElegyState,
  ctx: Ctx,
  state: MinorDeclarationContext,
  ally: Power,
): string | void => {
  // Bismarck: the join ban suppresses 13.4.2's aid search (a player joining as primary).
  if (G.flags.declarationForbid === true) return INVALID_MOVE;
  if (!canAidMinor(G, state.attacker, state.minor, ally)) return INVALID_MOVE;
  const info = aidedMinorInfo(G, state.attacker, state.minor, ally);
  if (info === null) return INVALID_MOVE;
  const home = applyMinorAidAlliance(G, state.minor, ally);
  if (home === null) return INVALID_MOVE;
  // 13.4.2: the aiding player answers the call and gains the alliance; the attacker is the declarer.
  log(G, ally, "minorAidGranted", {minor: state.minor, ally, space: home});
  // Errata 13.4.4's aider marker is granted by `finalizeWarDeclaration`, so not duplicated here.
  G.pending = null;
  return finalizeWarDeclaration(
    G,
    ctx,
    state.attacker,
    ally,
    state.aim,
    state.objectives,
    state.cp,
    state.stabilityDiscount,
    info,
    state.coDefenders
      .map((key) => warTargetFromKey(key))
      .filter((target): target is WarTarget => target !== null),
  );
};

/** Open the next 13.4.2 aid decision: printed order (diplomacy marker, then 1st/2nd/3rd Choice), rolling off two-player cells and skipping ineligible candidates. Returns false when the search is exhausted. */
const openMinorAidDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  state: SeekingAidState,
): boolean => {
  for (;;) {
    if (state.current === null || state.index >= state.current.candidates.length) {
      const next = state.slots.shift();
      if (next === undefined) return false;
      let candidates = [...next.candidates];
      let rolls: {power: Power; roll: number}[] = [];
      if (next.rollOff && candidates.length > 1) {
        // 13.4.3: both players roll a d6 and the higher wins, rerolling ties; the roll-off is public like 14.3's.
        const rolled = rollOffAidOrder(candidates, () => die(ctx, 6));
        candidates = rolled.order;
        rolls = rolled.rolls;
        // 13.4.3 is the minor's search for an ally, not an attacker action; no player is the actor.
        log(G, undefined, "minorAidRoll", {
          minor: state.minor,
          order: candidates.join(","),
          rolls: rolled.rolls.map((entry) => `${entry.power}:${entry.roll}`).join(","),
        });
      }
      state.current = {step: next.step, diplomacy: next.diplomacy, candidates};
      state.index = 0;
      state.rolls = rolls;
    }
    const candidate = state.current.candidates[state.index];
    if (candidate === undefined) continue;
    if (!canAidMinor(G, state.attacker, state.minor, candidate)) {
      state.index += 1;
      continue;
    }
    openDecision(G, ctx, {
      kind: "minorAid",
      power: candidate,
      prompt: `Seeking Aid: aid ${state.minor} against ${state.attacker}?`,
      promptZh: `寻求援助：援助${minorLabel(state.minor, "zh_CN")}对抗${POWER_DEFS[state.attacker]?.nameZh ?? state.attacker}？`,
      promptArgs: {
        minor: state.minor,
        attacker: state.attacker,
        step: state.current.step,
        diplomacy: state.current.diplomacy,
      },
      options: [
        option("aid", `Aid ${state.minor} (gain its alliance)`, undefined, false, `援助${minorLabel(state.minor, "zh_CN")}（获得其同盟）`),
        option("decline", "Decline; the power asks the next candidate", undefined, false, "拒绝；该国将询问下一位候选者"),
      ],
      context: {...state, current: state.current, rolls: state.rolls},
      blocking: true,
    });
    // The attacked minor asks ("immediately tries to find a player ally"); the attacker is not the actor.
    log(G, undefined, "minorAllyAsked", {
      minor: state.minor,
      power: candidate,
      step: state.current.step,
      diplomacy: state.current.diplomacy,
    });
    return true;
  }
};

/** Rule 13.4.2: the attacked non-player immediately seeks a player ally; with no candidate the declaration proceeds unopposed (15.4.2). */
const beginSeekingAid = (G: ImperialElegyState, ctx: Ctx, base: MinorDeclarationContext): string | void => {
  // Bismarck's join ban suppresses the 13.4.2 aid search, so the minor defends alone (15.4.2); 14.0's `joinWarAsMinor` is unaffected.
  if (G.flags.declarationForbid === true) {
    log(G, base.attacker, "minorAidForbidden", {minor: base.minor});
  } else {
    const slots = seekingAidSlots(G, base.attacker, base.minor);
    if (slots.length > 0) {
      const state: SeekingAidState = {...base, slots, current: null, index: 0, rolls: []};
      if (openMinorAidDecision(G, ctx, state)) return undefined;
    }
  }
  const home = nonPlayerHome(base.minor, G);
  return finalizeUnopposedMinorDeclaration(
    G,
    ctx,
    base.attacker,
    {ok: true, minor: base.minor, home, ally: null},
    base.aim,
    base.objectives,
    base.cp,
    base.stabilityDiscount,
    base.coDefenders,
  );
};

/** Rule 13.4 / 13.4.1 / 13.4.2: follow-up to a declaration on a non-player; an existing player ally is asked whether it abandons the minor (13.4.1), and one with no ally seeks one (13.4.2). */
const beginMinorWarDeclaration = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  minor: MinorWarInfo,
  aim: WarAimType,
  objectives: SpaceId[],
  cp: number,
  stabilityDiscount: number,
  coDefenders: WarTarget[] = [],
): string | void => {
  const base: MinorDeclarationContext = {
    attacker: power,
    minor: minor.minor,
    aim,
    objectives: [...objectives],
    cp,
    stabilityDiscount,
    coDefenders: coDefenders.map(warTargetKey),
  };
  if (minor.ally !== null) {
    // 13.4.1: "a player ally can decline to enter a war ... thus abandoning the minor power."
    openDecision(G, ctx, {
      kind: "minorAbandon",
      power: minor.ally,
      prompt: `${power} has declared war on ${minor.minor}. Fight for it or abandon it?`,
      promptZh: `${POWER_DEFS[power].nameZh}已对${minorLabel(minor.minor, "zh_CN")}宣战。为其而战，还是放弃它？`,
      promptArgs: {attacker: power, minor: minor.minor, ally: minor.ally, aim},
      options: [
        option("join", `Join the war for ${minor.minor}`, undefined, false, `为${minorLabel(minor.minor, "zh_CN")}参战`),
        option("abandon", "Abandon the minor (lose 1 stability, shift away)", undefined, false, "放弃该小国（失去 1 点稳定度并移出同盟）"),
      ],
      context: {...base, ally: minor.ally},
      blocking: true,
    });
    log(G, power, "minorAllyAsked", {minor: minor.minor, power: minor.ally, step: 0, diplomacy: false});
    return undefined;
  }
  return beginSeekingAid(G, ctx, base);
};

/** Rules 13.4.1 / 8.5: if Italy is attacked and a player refuses to join, Italy gains 10 neutral influence on the MPIT per refuser. */
const grantItalyNeutralInfluence = (
  G: ImperialElegyState,
  amount: number,
  reason: "abandoned" | "aidDeclined",
): void => {
  const mpit = addItalyMpit(G, "neutral", amount);
  log(G, undefined, "italyMpitGained", {
    major: "IT",
    track: "neutral",
    amount,
    total: mpit.neutral,
    reason,
  });
};

/** Rules 13.4.1/13.4.2 + 14.0: an aid refusal also takes 14.0's penalties (+5 neutral influence from an aligned box, +10 and -1 stability from a committed one), separate from and stacking with 13.4.1's stability loss. A truce-forced refusal is exempt and cancels the Italy clause; a neutral power's decline stays private. */
const applyMinorRefusal = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  refuser: Power,
  options: {skipStability: boolean},
): {exemptForTruce: boolean; neutralInfluence: number} => {
  const exemptForTruce = hasTruce(G, refuser, attacker);
  const penalty = allyRefusalPenalty(G, refuser, exemptForTruce);
  const stability = options.skipStability ? 0 : penalty.stability;
  if (penalty.neutralInfluence > 0 || stability !== 0) {
    applyAllyRefusal(G, null, attacker, refuser, {
      exemptForTruce,
      skipStability: options.skipStability,
    }, ctx);
  }
  return {exemptForTruce, neutralInfluence: penalty.neutralInfluence};
};

/** Rule 13.4.1: resolve the ally's abandonment choice — "join" the old immediate behaviour, "abandon" applies the three printed consequences and leaves the minor to fight alone. */
const resolveMinorAbandon = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "join" && optionId !== "abandon") return INVALID_MOVE;
  const base = minorDeclarationContext(pending);
  if (base === null) return INVALID_MOVE;
  const info = minorWarInfo(G, base.attacker, base.minor);
  if (!info.ok || info.ally === null) return INVALID_MOVE;
  const ally = info.ally;
  if (optionId === "join") {
    G.pending = null;
    return finalizeWarDeclaration(
      G,
      ctx,
      base.attacker,
      ally,
      base.aim,
      base.objectives,
      base.cp,
      base.stabilityDiscount,
      info,
      base.coDefenders
        .map((key) => warTargetFromKey(key))
        .filter((target): target is WarTarget => target !== null),
    );
  }
  G.pending = null;
  // 13.4.1: "that player loses 1 stability" and "shifts away from the attacking player [8.2]"; 14.0's separate refusal penalty stacks with it.
  changeStability(G, ally, -1, ctx, {cause: "war"});
  const refusal = applyMinorRefusal(G, ctx, base.attacker, ally, {skipStability: false});
  const italyInfluence = base.minor === "Italy" && !refusal.exemptForTruce ? 10 : 0;
  const shift = allyAidShift(G, base.attacker, ally);
  log(G, ally, "allianceShifted", {
    from: shift.from,
    to: shift.to,
    steps: shift.steps,
    attacker: base.attacker,
    abandonedMinor: base.minor,
    blocked: shift.blocked,
    fallback: shift.defaultDirection,
  });
  log(G, ally, "minorAbandoned", {
    minor: base.minor,
    stability: -1,
    from: shift.from,
    to: shift.to,
    // Rules 13.4.1/14.0: the abandoner's own refusal penalty and Italy's 10 neutral influence (cancelled by a truce).
    refusalInfluence: refusal.neutralInfluence,
    exemptForTruce: refusal.exemptForTruce,
    italyInfluence,
  });
  if (italyInfluence > 0) grantItalyNeutralInfluence(G, 10, "abandoned");
  // 13.4.1: "skip to the initiative and budget step [14.3]"; a non-player defender has no WarState (15.4.2), so record the declaration.
  return finalizeUnopposedMinorDeclaration(
    G,
    ctx,
    base.attacker,
    {...info, ally: null},
    base.aim,
    base.objectives,
    base.cp,
    base.stabilityDiscount,
    base.coDefenders,
  );
};

/** Rule 13.4.2: resolve one aid decision — "aid" re-validates, gains the alliance and creates the war with the aider as primary; "decline" moves to the next candidate (or records the unopposed declaration once the list is empty). */
const resolveMinorAid = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "aid" && optionId !== "decline") return INVALID_MOVE;
  const base = minorDeclarationContext(pending);
  if (base === null) return INVALID_MOVE;
  const candidate = pending.power;
  const rawSlots = pending.context?.slots;
  const rawCurrent = pending.context?.current;
  if (!Array.isArray(rawSlots) || rawCurrent === null || typeof rawCurrent !== "object") return INVALID_MOVE;
  const slots = rawSlots as SeekingAidSlot[];
  const current = rawCurrent as {step: number; diplomacy: boolean; candidates: Power[]};
  const rawRolls = pending.context?.rolls;
  const rolls = Array.isArray(rawRolls) ? (rawRolls as {power: Power; roll: number}[]) : [];
  const index = Math.max(0, Number(pending.context?.index ?? 0));

  if (optionId === "aid") {
    if (!canAidMinor(G, base.attacker, base.minor, candidate)) return INVALID_MOVE;
    return finalizeMinorAid(G, ctx, base, candidate);
  }
  // Declining is private to the asked seat; the next candidate shows the advance. The 14.0 penalty applies (truce exempt), and 13.4.1 gives an attacked Italy +10 neutral influence now.
  G.pending = null;
  const refusal = applyMinorRefusal(G, ctx, base.attacker, candidate, {skipStability: false});
  if (base.minor === "Italy" && !refusal.exemptForTruce) {
    grantItalyNeutralInfluence(G, 10, "aidDeclined");
  }
  const state: SeekingAidState = {...base, slots: [...slots], current, index: index + 1, rolls};
  if (openMinorAidDecision(G, ctx, state)) return undefined;
  const home = nonPlayerHome(base.minor, G);
  return finalizeUnopposedMinorDeclaration(
    G,
    ctx,
    base.attacker,
    {ok: true, minor: base.minor, home, ally: null},
    base.aim,
    base.objectives,
    base.cp,
    base.stabilityDiscount,
    state.coDefenders,
  );
};

/** Optional clauses of a home-card declaration (rules 14.1 / Bismarck / Aux Armes). */
export interface DeclareWarOptions {
  /** Rule 14.1: the second power named by the same declaration; only a card printing the two-power clause may pass it, and a non-player is legal ("minor + power" or "minor + minor"). */
  secondTarget?: WarTarget;
  /** Rule 14.1: the defenders' agreed primary, one of the two targets (a non-player is legal). */
  primary?: WarTarget;
  /** Bismarck: "may choose to forbid other players from joining the war"; minor allies still join under 14.0. */
  forbidPlayers?: boolean;
  /** Rule 13.2.1: the Italian state that receives conquered land; supplying it declares a war of unification (any player with a marker on Sardinia-Piedmont or the Two Sicilies), while leaving it out keeps 13.2's GE/AU branches. */
  italianBeneficiary?: string;
}

export const declareWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  target: WarTarget,
  aim: "liberation" | "unification" | "conquest",
  objectives: SpaceId[],
  cp: number,
  options: DeclareWarOptions = {},
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "action") return INVALID_MOVE;
  if (G.war !== null) return INVALID_MOVE;
  if (G.wtt >= 3) return INVALID_MOVE;
  if (cp < 1 || cp > 4) return INVALID_MOVE;
  if (Array.isArray(objectives) === false) return INVALID_MOVE;
  if (objectives.some((id) => typeof id !== "string")) return INVALID_MOVE;

  // A home card printed "declare war using this card's CP value" (Bismarck, Aux Armes, Russo-Turkish Wars, Jihad) funds this declaration and carries its own aim/target limits (errata 12.17: all its CP go into the war).
  // Rule 13.2.1: an Italian beneficiary switches the aim to the Italian branch; without one GE/AU keep their printed German/citizenship wars.
  const italianBeneficiary = options.italianBeneficiary;
  if (italianBeneficiary !== undefined) {
    if (aim !== "unification") return INVALID_MOVE;
    if (!ITALIAN_UNIFICATION_STATES.includes(italianBeneficiary)) return INVALID_MOVE;
  } else if (aim === "unification" && power !== "GE" && power !== "AU") {
    return INVALID_MOVE;
  }

  const entitlement = warDeclarationEntitlement(G, power);
  const policy = entitlement !== null ? warDeclarationPolicy(entitlement.card) : null;
  if (entitlement !== null) {
    if (entitlement.aim !== null && entitlement.aim !== aim) return INVALID_MOVE;
    if (policy !== null && !policy.aims.includes(aim)) return INVALID_MOVE;
    if (cp !== entitlement.cp) return INVALID_MOVE;
  }

  // The Victoria bot (v2, p. 11/14): a bot declares only with its home card, except
  // a surprise war (declared on doubles from the whole impulse card), and a human
  // may not declare on a Victoria bot with their final card.  Both gates are
  // profile-scoped: the printed Rule 34 bot and every human keep the base rules.
  if (botProfileOf(G) === "victoria"
    && (isBotPower(G, power) || G.powers[power]?.flags?.isBot === true)
    && entitlement === null && cp !== G.impulseCardCp) {
    log(G, power, "declareWarRefused", {reason: "victoria-bot-home-card-only"});
    return INVALID_MOVE;
  }
  if (botProfileOf(G) === "victoria"
    && !(isBotPower(G, power) || G.powers[power]?.flags?.isBot === true)
    && typeof target === "string" && isBotPower(G, target)
    && G.powers[power].hand.length <= 1) {
    log(G, power, "declareWarRefused", {reason: "victoria-human-final-card"});
    return INVALID_MOVE;
  }

  // Rule 14.1: the two-power clause; any `WarTarget` is a legal second target.
  const secondTarget = options.secondTarget;
  if (secondTarget !== undefined) {
    if (entitlement === null || policy === null) return INVALID_MOVE;
    if (!warDeclarationAllowsTwoPowers(entitlement.card, aim)) return INVALID_MOVE;
    if (warTargetKey(secondTarget) === warTargetKey(target)) return INVALID_MOVE;
    if (isPower(secondTarget)) {
      if (secondTarget === power) return INVALID_MOVE;
      // Rule 8.1.2: a member of the attacker's alliance is not a legal target.
      if (allied(G, power, secondTarget)) return INVALID_MOVE;
      // Rule 13.5: players cannot break truces.
      if (hasTruce(G, power, secondTarget)) return INVALID_MOVE;
      if (!warDeclarationTargetLegal(G, entitlement, secondTarget)) return INVALID_MOVE;
    } else {
      // 12.17.1: the US and the CSA can never be a war target.
      if (isWarImmuneNonPlayer(secondTarget.minor)) return INVALID_MOVE;
      const info = minorWarInfo(G, power, secondTarget.minor);
      if (!info.ok) return INVALID_MOVE;
      if (info.ally === power) return INVALID_MOVE;
      // Rule 8.1.2: a minor defended by an alliance member is that player, so equally prohibited.
      if (info.ally !== null && allied(G, power, info.ally)) return INVALID_MOVE;
      if (!warDeclarationTargetLegal(G, entitlement, minorWarDefender(info))) return INVALID_MOVE;
    }
    if (options.primary !== undefined && !warTargetKeyIn(options.primary, [target, secondTarget])) {
      return INVALID_MOVE;
    }
  } else if (options.primary !== undefined && warTargetKey(options.primary) !== warTargetKey(target)) {
    // A single-target declaration's primary is the target itself.
    return INVALID_MOVE;
  }
  if (options.forbidPlayers === true && (entitlement === null || !warDeclarationMayForbidJoins(entitlement.card))) {
    return INVALID_MOVE;
  }

  // Rule 13.4/13.5: resolve the player side of a non-player declaration.
  if (isMinorWarTargetArg(target) && isWarImmuneNonPlayer(target.minor)) return INVALID_MOVE;
  let minor: MinorWarInfo | null = isMinorWarTargetArg(target)
    ? minorWarInfo(G, power, target.minor)
    : null;
  if (isMinorWarTargetArg(target) && (minor === null || !minor.ok)) return INVALID_MOVE;

  let playerDefender: Power | null = null;
  let defenderForAim: PowerOrMinor;
  if (minor !== null) {
    if (minor.ally !== null) {
      playerDefender = minor.ally;
      defenderForAim = minor.ally;
    } else {
      // 13.4.2: the aim is announced before the aid search, so validate against the non-player itself; a unified Italy is not a player, so its control-marker id is the defender.
      defenderForAim = minorWarDefender(minor);
    }
  } else {
    if (!isPower(target)) return INVALID_MOVE;
    if (power === target) return INVALID_MOVE;
    // Rule 8.1.2: "players in an alliance box cannot declare war on members of their alliance" — the authoritative gate the War panel also applies.
    if (allied(G, power, target)) return INVALID_MOVE;
    // Rule 13.5: players cannot break truces.
    if (hasTruce(G, power, target)) return INVALID_MOVE;
    playerDefender = target;
    defenderForAim = target;
  }
  // Rule 8.1.2 also protects a non-player defended by one of the attacker's alliance members (13.4 resolves to the ally).
  if (playerDefender !== null && allied(G, power, playerDefender)) return INVALID_MOVE;
  // A card-driven declaration only names its printed targets (Russo-Turkish Wars: OT; Jihad: RU or an Ottoman-home controller); 13.4 resolves a non-player to its ally, and the two-power clause uses the same lens.
  if (!warDeclarationTargetLegal(G, entitlement, defenderForAim)) return INVALID_MOVE;
  let secondInfo: MinorWarInfo | null =
    secondTarget !== undefined && isMinorWarTargetArg(secondTarget)
      ? minorWarInfo(G, power, secondTarget.minor)
      : null;
  let secondDefenderForAim: PowerOrMinor | null = secondTarget === undefined
    ? null
    : secondInfo !== null
      ? minorWarDefender(secondInfo)
      : isPower(secondTarget)
        ? secondTarget
        : null;
  if (secondDefenderForAim !== null && !warDeclarationTargetLegal(G, entitlement, secondDefenderForAim)) {
    return INVALID_MOVE;
  }
  // Errata 13.4.5 (Bismarck): an allied minor plus an unaligned one makes the allied player ally with the unaligned minor, even beyond the five-ally cap. Detected here; the alliance is applied only after every check passes.
  const bismarckAutoAlly: {ally: Power; unaligned: MinorWarInfo} | null =
    entitlement?.card === BISMARCK_HOME_CARD
      && minor !== null && secondInfo !== null
      && (minor.ally !== null) !== (secondInfo.ally !== null)
      ? {
          ally: (minor.ally ?? secondInfo.ally) as Power,
          unaligned: minor.ally === null ? minor : secondInfo,
        }
      : null;
  // Rule 13.0: validate the aim and every objective's control before spending CP; a two-target declaration may target objectives of either defender.
  const declaredDefenders: PowerOrMinor[] | undefined = secondDefenderForAim !== null
    ? [defenderForAim, secondDefenderForAim]
    : undefined;
  const validation = validateWarAim(G, power, defenderForAim, aim, objectives, {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
    ...(declaredDefenders !== undefined ? {defenders: declaredDefenders} : {}),
    ...(italianBeneficiary !== undefined ? {italianBeneficiary} : {}),
  });
  if (!validation.ok) return INVALID_MOVE;
  let bismarckAllianceApplied = false;
  if (bismarckAutoAlly !== null) {
    // The marker goes on every space the minor controls, like a 13.4.2 aid alliance, skipping the five-ally cap.
    const home = applyMinorAidAlliance(G, bismarckAutoAlly.unaligned.minor, bismarckAutoAlly.ally);
    bismarckAllianceApplied = home !== null;
    if (home !== null) {
      log(G, bismarckAutoAlly.ally, "minorAlliance", {space: home});
      recomputeTracks(G);
    }
    // Re-read both named minors: the unaligned one now resolves to the ally, so this is one attack on that player (14.1 / 13.4).
    minor = minor === null ? null : minorWarInfo(G, power, minor.minor);
    secondInfo = secondInfo === null ? null : minorWarInfo(G, power, secondInfo.minor);
    if (minor !== null) {
      playerDefender = minor.ally;
      defenderForAim = minorWarDefender(minor);
    }
    if (secondInfo !== null) secondDefenderForAim = minorWarDefender(secondInfo);
  }
  if (italianBeneficiary !== undefined) {
    // "...then the attacking player gains an alliance with that power if they do not already have one." Validation already refused a beneficiary allied elsewhere.
    if (minorWarAlly(G, italianBeneficiary) === null) {
      const home = applyMinorAidAlliance(G, italianBeneficiary, power);
      if (home === null) return INVALID_MOVE;
      log(G, power, "minorAlliance", {space: home, italianBeneficiary});
      recomputeTracks(G);
    }
    // The choice crosses every 13.4.1/13.4.2/33.3 decision on the public flag.
    G.flags.declarationItalianBeneficiary = italianBeneficiary;
  }
  if (entitlement !== null) {
    // The home card, not impulse CP, pays; the card id crosses any pending decision as `G.flags.declarationCard` for Balance of Power.
    G.flags.declarationCard = entitlement.card;
    // The optional clauses cross the Napoleon's Legacy decision the same way.
    if (secondTarget !== undefined) {
      const primaryTarget: WarTarget = options.primary
        ?? (isPower(defenderForAim) ? defenderForAim : target);
      G.flags.declarationSecond = warTargetKey(secondTarget);
      G.flags.declarationPrimary = warTargetKey(primaryTarget);
    }
    if (options.forbidPlayers === true && warDeclarationMayForbidJoins(entitlement.card)) {
      G.flags.declarationForbid = true;
    }
    // Aux Armes: "if you do either [two keys or two different powers], neutral powers can join the war against you."
    const keyCount = objectives.filter((id) => isKeySpace(G, id)).length;
    if (warDeclarationNeutralJoinOnDouble(entitlement.card) && aim === "conquest"
      && (secondTarget !== undefined || keyCount >= 2)) {
      G.flags.declarationNeutralJoin = true;
    }
    clearWarDeclarationEntitlement(G, power);
  } else {
    // Errata 12.17: a declaration must commit the whole CP of the impulse card, with none spent from it yet (direct callers and the card entitlement have no impulse card).
    const impulseCp = G.impulseCardCp ?? null;
    if (impulseCp !== null) {
      if (cp !== impulseCp) return INVALID_MOVE;
      if (G.cpRemaining !== impulseCp) return INVALID_MOVE;
    }
    if (!spend(G, cp)) return INVALID_MOVE;
  }
  G.powers[power].flags.actionCpSpentThisImpulse = true;
  // 33.3 Napoleon's Legacy: FR may reveal the goal on launching a war of conquest for a -2 stability discount; the choice only decides the reveal.
  const legacy = napoleonsLegacyDecision(G, power, aim);
  if (legacy.offerReveal) {
    openDecision(
      G,
      ctx,
      decision(
        "napoleonsLegacy",
        "FR",
        "Napoleon's Legacy: reveal this National Goal for a 2-point stability discount?",
        [
          option("reveal", "Reveal Napoleon's Legacy (-2 stability loss)", undefined, false, "公开拿破仑的遗产（少受 2 点稳定度损失）"),
          option("decline", "Keep it secret (full stability loss)", undefined, false, "保守秘密（承受全部稳定度损失）"),
        ],
        {
          target: minor === null ? playerDefender : defenderForAim,
          minor: minor?.minor,
          aim,
          objectives: [...objectives],
          cp,
          // Rule 14.1's second target travels on the flags above.
        },
      ),
    );
    return undefined;
  }
  // Rule 14.1: the rest of a two-target declaration, which still goes through the 13.4 chain.
  const coDefenders: WarTarget[] = secondTarget === undefined ? [] : [secondTarget];
  if (bismarckAllianceApplied && bismarckAutoAlly !== null && minor !== null) {
    // 13.4.5 resolves the pair in one step: the alliance is immediate, so the ally is primary and neither minor runs 13.4.1 or 13.4.2 (even if joins were forbidden).
    return finalizeWarDeclaration(
      G, ctx, power, bismarckAutoAlly.ally, aim, objectives, cp, legacy.discount,
      minor, coDefenders,
    );
  }
  if (minor !== null) {
    return beginMinorWarDeclaration(
      G, ctx, power, minor, aim, objectives, cp, legacy.discount,
      coDefenders,
    );
  }
  if (playerDefender === null) return INVALID_MOVE;
  return finalizeWarDeclaration(
    G, ctx, power, playerDefender, aim, objectives, cp, legacy.discount, null, coDefenders,
  );
};

/**
 * Rule 14.1: "The defending players determine, between the two of them, who the
 * primary defender is."  A two-power declaration is created with the attacker's
 * designation (the printed fallback when the defenders cannot agree); the current
 * primary may concede primacy to a co-defender before the maneuver step.  That is
 * the live defender-side settlement, with no second pending decision to deadlock
 * a hotseat or bot table.
 */
export const chooseWarPrimary = (G: ImperialElegyState, ctx: Ctx, primary: WarTarget): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  const war = G.war;
  if (power === null || war === null || G.gw?.active) return INVALID_MOVE;
  if (war.status !== "warAim" && war.status !== "alliance") return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  if (G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (war.primarySettled === true) return INVALID_MOVE;
  if (!isPower(primary) || !isPower(war.defender)) return INVALID_MOVE;
  // Only the current primary can concede; a co-defender cannot seize primacy.
  if (power !== war.defender) return INVALID_MOVE;
  const co = (war.coDefenders ?? []).find((candidate) => candidate === primary);
  if (co === undefined || !war.defenderAllies.includes(co)) return INVALID_MOVE;

  // 8.2 belongs to the power that was attacked, and `chooseAllianceShift` only accepts
  // the live primary: settle the old primary's open both-neutral choice before the
  // records travel with the primacy, or it would become unanswerable.
  settleDefenderShiftChoice(G, war);

  const oldPrimary = war.defender;
  war.defender = co;
  war.coDefenders = [oldPrimary];
  // The conceded power joins the ordinary defending allies; the new primary leaves it.
  war.defenderAllies = [
    ...war.defenderAllies.filter((other) => other !== co),
    oldPrimary,
  ];
  // 8.2's two shift records travel with the primacy they describe.
  const primaryShift = war.defenderShift ?? null;
  const coShift = war.coDefenderShift ?? null;
  war.defenderShift = coShift === null
    ? primaryShift
    : {
        from: coShift.from,
        to: coShift.to,
        steps: coShift.steps,
        forced: coShift.forced,
        choice: coShift.choice,
      };
  war.coDefenderShift = primaryShift === null
    ? null
    : {
        power: oldPrimary,
        from: primaryShift.from,
        to: primaryShift.to,
        steps: primaryShift.steps,
        forced: primaryShift.forced,
        choice: primaryShift.choice,
      };
  war.primarySettled = true;
  log(G, power, "warPrimaryChanged", {from: oldPrimary, to: co});
  return undefined;
};

/** 13.7: a defending seat may play one card, while the war is still in its war-aim/alliance steps, to add its printed CP directly to `war.budgets`, never to the ordinary action wallet. */
export const playWarBudgetCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (power === null) return INVALID_MOVE;
  const war = G.war;
  if (!war || G.gw?.active) return INVALID_MOVE;
  if (!["warAim", "alliance"].includes(war.status)) return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  const defending = power === war.defender || war.defenderAllies.includes(power);
  if (!defending) return INVALID_MOVE;
  if ((war.defenderBudgetCards ?? []).some((entry) => entry.power === power)) return INVALID_MOVE;
  if (!G.powers[power].hand.includes(cardId)) return INVALID_MOVE;
  if (lockedThisImpulse(G, power, cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // 13.7: "cannot play a mandatory event to add to their war budget"; any other
  // card may fund it as CP if its own CP gate permits (A105's hand/response clause).
  if (card.type === "mandatory" || !cpPlayability(G, power, cardId).ok) return INVALID_MOVE;
  // The card is played to the table and its CP joins the public budget, so the
  // `warBudgetCard` line names it; the discard adds no second line of its own.
  discardCard(G, power, cardId, "discard", {log: false});
  // 14.3: the budget is the card's CP plus the defender's base industry, set when the war began.
  war.budgets[power] = (war.budgets[power] ?? warBudgetFor(G, power, 0)) + card.cp;
  war.defenderBudgetCards = [...(war.defenderBudgetCards ?? []), {power, card: cardId}];
  log(G, power, "warBudgetCard", {card: cardId, cp: card.cp, budget: war.budgets[power]});
  return undefined;
};

/**
 * B2 "Bot War Budget": "Defending bots play their top card for their war budget.
 * If their top card is their home card or a mandatory event, draw the next card
 * and return the other to the deck."
 *
 * Only a seat the bot drives may use it, so a human's hand is never touched.  The
 * card goes under the pile (the deck is drawn from its end), which is the printed
 * "return to the deck" and keeps the bot's own hand order intact.  The log records
 * that a card was set aside, never which card: a bot's hand is private information.
 */
export const setAsideWarBudgetCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (power === null) return INVALID_MOVE;
  const war = G.war;
  if (!war || G.gw?.active) return INVALID_MOVE;
  if (!["warAim", "alliance"].includes(war.status)) return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  const defending = power === war.defender || war.defenderAllies.includes(power);
  if (!defending) return INVALID_MOVE;
  if ((war.defenderBudgetCards ?? []).some((entry) => entry.power === power)) return INVALID_MOVE;
  if (!isBotPower(G, power) && G.powers[power]?.flags?.isBot !== true) return INVALID_MOVE;
  const p = G.powers[power];
  if (!p.hand.includes(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  // Only the two printed exclusions are set aside; any other card is played for the budget.
  if (card.kind !== "home" && card.type !== "mandatory") return INVALID_MOVE;
  // The budget still needs a funder: with no other legal budget card the set-aside
  // would strand the step, so the engine keeps this card and the bot plays it.
  if (warBudgetCardIds(G, power).filter((id) => id !== cardId).length === 0) return INVALID_MOVE;
  p.hand = p.hand.filter((id) => id !== cardId);
  G.deck.unshift(cardId);
  log(G, power, "warBudgetCardSetAside", {deck: G.deck.length});
  return undefined;
};

/** Rule 8.2 / 14.2: one declaration-driven defender shift. When the chits decide it the shift is immediate and logged; when both are neutral the war records the choice (`war.defenderShift.choice`) for `chooseAllianceShift`, and `startWarManeuver` applies the documented default (Triple Entente first) if unanswered. Rule 8.4's exception allows a fourth player. */
const applyDefenderDeclarationShift = (
  G: ImperialElegyState,
  attacker: Power,
  defender: Power,
  side?: AllianceSide,
): void => {
  const war = G.war;
  if (!war) return;
  const result = declarationShift(G, attacker, defender, side);
  war.defenderShift = {
    from: result.from,
    to: result.to,
    steps: result.steps,
    forced: result.forced,
    choice: result.needsChoice,
  };
  if (result.needsChoice) {
    // Public notice: the defender's chit is still neutral until they choose.
    log(G, defender, "allianceShiftChoice", {attacker, from: result.from});
    return;
  }
  log(G, defender, "allianceShifted", {
    from: result.from,
    to: result.to,
    steps: result.steps,
    attacker,
    forced: result.forced,
  });
};

/** Rule 8.2: "if both powers are in the neutral box, the defending power chooses which alliance box to shift into"; defender-only. */
export const chooseAllianceShift = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "te" | "ta",
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  const war = G.war;
  if (!war || power === null) return INVALID_MOVE;
  if (side !== "te" && side !== "ta") return INVALID_MOVE;
  if (!isPower(war.defender) || power !== war.defender) return INVALID_MOVE;
  if (war.status !== "warAim" && war.status !== "alliance") return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  if (war.defenderShift?.choice !== true) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  // Rule 8.1.2: a chit cannot enter the attacker's alliance box.
  if (sideOfAllianceBox(G.powers[war.attacker].alliance) === side) return INVALID_MOVE;
  // The 8.4 declaration exception applies to this forced shift.
  const result = declarationShift(G, war.attacker, power, side);
  if (result.needsChoice || result.steps === 0) return INVALID_MOVE;
  war.defenderShift = {
    from: result.from,
    to: result.to,
    steps: result.steps,
    forced: result.forced,
    choice: false,
  };
  log(G, power, "allianceShifted", {
    from: result.from,
    to: result.to,
    steps: result.steps,
    attacker: war.attacker,
    forced: result.forced,
    chosen: true,
    // 14.2: name the non-player the declaration was aimed at, so the log reads "aiding Belgium".
    ...(war.minorTarget ? {aidMinor: war.minorTarget.minor} : {}),
  });
  // 14.2 special: a neutral unified Italy shifts with the aiding ally once that ally has chosen the 8.2 direction.
  if (war.minorTarget?.minor === "Italy") applyItalyAidShift(G, side);
  return undefined;
};

/** Rule 8.2 / 14.2: the defense shift belongs to the alliance-shift step; if the defender never answered, apply the documented fallback (Triple Entente first, like 8.6). */
const settleDefenderShiftChoice = (G: ImperialElegyState, war: WarState): void => {
  if (war.defenderShift?.choice !== true) return;
  // Rule 15.4.2: a lone non-player defender has no chit and no deferred 8.2 choice.
  if (!isPower(war.defender)) {
    war.defenderShift = null;
    return;
  }
  const defender = war.defender;
  const derived = declarationShiftDirection(
    G.powers[war.attacker].alliance,
    G.powers[defender].alliance,
  );
  const side: AllianceSide =
    derived ?? (canJoinAlliance(G, defender, "te") ? "te" : "ta");
  const start = snapshotBoard(G, [defender], []);
  const result = declarationShift(G, war.attacker, defender, side);
  if (derived === null) reviewDefault(G, defender, "8.2", "defender-shift", side, start);
  war.defenderShift = {
    from: result.from,
    to: result.to,
    steps: result.steps,
    forced: result.forced,
    choice: false,
  };
  log(G, defender, "allianceShifted", {
    from: result.from,
    to: result.to,
    steps: result.steps,
    attacker: war.attacker,
    forced: result.forced,
    fallback: true,
    ...(war.minorTarget ? {aidMinor: war.minorTarget.minor} : {}),
  });
  // 14.2 special: Italy's own chit follows the direction the default resolved.
  if (war.minorTarget?.minor === "Italy") applyItalyAidShift(G, side);
};

export const chooseWarAim = (G: ImperialElegyState, ctx: Ctx, aim: "liberation" | "unification" | "conquest"): string | void => {
  const playerID = ctx.playerID ?? null;
  if (!G.war || G.war.status !== "warAim") return INVALID_MOVE;
  // 13.2's aim belongs to the attacker and the defender's own 13.6 window is the surrender move; declaration widened dispatch, so this check happens here.
  const power = requireWarPrincipal(G, ctx, playerID);
  if (power === INVALID_MOVE || power !== G.war.attacker) return INVALID_MOVE;
  // A card-funded declaration keeps its printed aim list for the whole aim step (13.1.2's Balkan liberation, Aux Armes' two conquest keys).
  const policy = G.war.declarationCard !== null && G.war.declarationCard !== undefined
    ? warDeclarationPolicy(G.war.declarationCard)
    : null;
  if (policy !== null && !policy.aims.includes(aim)) return INVALID_MOVE;
  // 13.2: the aim is the one the declaration was validated with, so re-choosing the
  // recorded aim confirms it.  The live re-check guards a *different* aim against
  // the current board (objectives may have changed hands, and a two-power
  // declaration validates against both).  Applying it to the recorded aim as well
  // could leave the aim step with no legal option at all — an objective that moved
  // between the declaration and this step would deadlock the war before maneuver.
  if (aim !== G.war.warAim) {
    const validation = validateWarAim(G, G.war.attacker, G.war.defender, aim, G.war.objectives, {
      ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
      conquestKeyLimit: policy?.conquestKeyLimit,
      ...(G.war.italianBeneficiary !== undefined ? {italianBeneficiary: G.war.italianBeneficiary} : {}),
      ...(warDeclaredDefenders(G.war).length > 0 ? {defenders: warDeclaredDefenders(G.war)} : {}),
    });
    if (!validation.ok) return INVALID_MOVE;
  }
  G.war.warAim = aim;
  G.war.status = "alliance";
  return undefined;
};

/** Rule 13.6–14.3: the primary defender closes its setup choices before the attacker starts maneuver. */
export const finishWarDefenseSetup = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  const war = G.war;
  if (
    power === null || !war || G.phase !== "wartime" || G.gw?.active ||
    war.status !== "alliance" || war.defender !== power || G.pending !== null ||
    G.battle !== null || war.defenderSetupDone !== false
  ) return INVALID_MOVE;
  // 12.17.2: 14.2's alliance shift is mandatory and comes before the maneuver; closing
  // the setup with the both-neutral choice still open would default it silently.
  if (war.defenderShift?.choice === true) {
    log(G, power, "warDefenseRefused", {reason: "alliance-shift-open"});
    return INVALID_MOVE;
  }
  war.defenderSetupDone = true;
  log(G, power, "warDefenseSetupFinished", {attacker: war.attacker});
  return undefined;
};

/** Aux Armes, Citoyens!: the volunteer acts for itself, spends an event card and takes the ordinary 8.2 shift from the attacker, with 8.4's three-player cap applying (unlike 14.0/33.2). */
export const joinWarAsNeutral = (G: ImperialElegyState, ctx: Ctx, cardId?: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  const war = G.war;
  if (power === null || war === null) return INVALID_MOVE;
  if (G.phase !== "wartime") return INVALID_MOVE;
  if (war.status !== "warAim" && war.status !== "alliance") return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  if (G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (!neutralJoinEligibility(G, war, power, {cardId}).ok) return INVALID_MOVE;
  if (!applyNeutralJoin(G, war, power, {cardId}).applied) return INVALID_MOVE;
  // 33.2: joining a war is entering it; the UK immediately gets its free naval move.
  if (power === "UK") grantRapidDeployment(G, "limited");
  return undefined;
};

export const surrender = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const war = G.war;
  const power = actor(G, playerID);
  if (!war || power === null || !canSurrender(G, power)) return INVALID_MOVE;
  // 13.6 / 15.5: only a primary belligerent answers for its own side, at an impulse boundary (no open battle or pending decision); declaration widened dispatch to every seat, so the seat check lives here.
  if (power === war.attacker && isPower(war.defender)) {
    // 15.5: only the defending primary can refuse a surrender; keep the maneuver state intact while it decides.
    openDecision(G, ctx, decision(
      "confirm", war.defender, "Accept the attacker's surrender or continue the war?",
      [
        option("accept", "Accept surrender (major victory)", undefined, false, "接受投降（重大胜利）"),
        option("refuse", "Refuse surrender; continue the war", undefined, false, "拒绝投降，继续战争"),
      ],
      {special: "attackerSurrender", attacker: war.attacker, defender: war.defender, startedTurn: war.startedTurn},
    ));
    log(G, power, "warSurrender", {result: "offered", attacker: war.attacker, defender: war.defender});
    return undefined;
  }
  // The defender cannot force a consent decision on the attacker; a lone non-player defender has no seat, so 15.4.2 accepts and classifies the concession.
  if (power === war.defender) settleDefenderShiftChoice(G, war);
  war.status = "victory";
  war.victor = power === war.defender ? "attacker" : "defender";
  log(G, power, "warSurrender", {result: "surrendered", attacker: war.attacker, defender: war.defender});
  return undefined;
};

const resolveAttackerSurrender = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision, accept: boolean): string | void => {
  const war = G.war;
  const context = pending.context ?? {};
  if (!war || G.phase !== "wartime" || G.gw?.active || G.battle !== null || war.status !== "maneuver" ||
      war.victor !== null || pending.power !== war.defender || context.attacker !== war.attacker ||
      context.defender !== war.defender || context.startedTurn !== war.startedTurn) return INVALID_MOVE;
  G.pending = null;
  if (accept) {
    war.status = "victory";
    war.victor = "defender";
  }
  log(G, war.defender, "warSurrender", {result: accept ? "accepted" : "refused", attacker: war.attacker, defender: war.defender});
  return undefined;
};

/** Rule 16.1.4/16.1.5: an agreed end to the fighting. Both primaries must agree; a negotiated peace names the side conceding one treaty option (the victor picks it, binding when named) and a white peace awards none; either ends the maneuver step at once (15.5). A specific option is refused where it would hide a pick (a 16.1.6 knockout still due; an Italian unification war may only agree the 16.2.1 cession). */
const isTreatyOptionId = (value: unknown): value is (typeof TREATY_OPTION_ORDER)[number] =>
  typeof value === "string" && (TREATY_OPTION_ORDER as readonly string[]).includes(value);

export const proposeWarPeace = (
  G: ImperialElegyState,
  ctx: Ctx,
  kind: "negotiated" | "white",
  conceding?: "attacker" | "defender",
  treatyOption?: string,
  treatySpaces?: SpaceId[],
): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (power === null || G.war === null || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (G.phase !== "wartime" || G.gw?.active) return INVALID_MOVE;
  const war = G.war;
  if (war.status !== "maneuver" || war.victor !== null) return INVALID_MOVE;
  if (power !== war.attacker && power !== war.defender) return INVALID_MOVE;
  const other = power === war.attacker ? war.defender : war.attacker;
  // A lone non-player defender has no seat to agree with (15.4.2).
  if (!isPower(other)) return INVALID_MOVE;
  if (kind === "negotiated") {
    if (conceding !== "attacker" && conceding !== "defender") return INVALID_MOVE;
  } else if (conceding !== undefined) {
    return INVALID_MOVE;
  }
  if (treatyOption !== undefined) {
    if (kind !== "negotiated" || !isTreatyOptionId(treatyOption)) return INVALID_MOVE;
    // The two space options need a named space; a binding agreement must carry it.
    if (
      (treatyOption === "righteousDefense" || treatyOption === "colonialCession") &&
      (treatySpaces === undefined || treatySpaces.length === 0)
    ) {
      return INVALID_MOVE;
    }
    if (war.italianBeneficiary !== undefined && treatyOption !== "territorialCession") {
      // 16.2.1: the victor of an Italian unification war must take territorial cession, so no other option can be agreed.
      return INVALID_MOVE;
    }
    if ((war.knockedOut?.length ?? 0) > 0 || war.italyKnockedOut !== undefined) {
      // 16.1.6 keeps its mandatory knockout options, so the table may agree only on a plain peace.
      log(G, power, "warPeaceProposed", {kind, conceding, rejected: "knockout-options"});
      return INVALID_MOVE;
    }
    // 16.1.4: the agreed option is binding, so refuse a proposal 16.2 cannot apply.
    // Otherwise the accepted agreement would settle with the term silently dropped.
    const rawStart: unknown = G.flags.limitedWarAttackerStart;
    const attackerControlledAtStart = Array.isArray(rawStart)
      ? rawStart.filter((space): space is string => typeof space === "string")
      : typeof rawStart === "string" && rawStart.length > 0
        ? rawStart.split(",").filter(Boolean)
        : [];
    const trueFlag = (value: unknown): boolean => value === true || value === "true" || value === 1;
    const victoryAtProposal = classifyVictory(G, war, {
      attackerControlledAtStart,
      negotiatedPeace: conceding,
      whitePeace: false,
      defenderBlockading: trueFlag(G.flags.defenderBlockading) || blockadedAt(G, war.attacker, "17.1"),
    });
    const proposedChoice: TreatyChoice =
      treatyOption === "territorialCession"
        ? {option: treatyOption, ...(treatySpaces !== undefined ? {spaces: [...treatySpaces]} : {})}
        : treatyOption === "righteousDefense" || treatyOption === "colonialCession"
          ? {option: treatyOption, space: treatySpaces![0]}
          : {option: treatyOption};
    if (!canApplyTreaty(G, war, victoryAtProposal, proposedChoice).ok) return INVALID_MOVE;
  }
  openDecision(G, ctx, {
    kind: "warPeace",
    power: other,
    prompt: `${POWER_DEFS[power].name} proposes a ${
      kind === "white" ? "white peace" : "negotiated peace"
    }${kind === "negotiated" && conceding !== undefined
      ? ` (${conceding === "attacker" ? war.attacker : war.defender} concedes one treaty option)`
      : ""}. Accept?`,
    promptZh: `${POWER_DEFS[power].nameZh}提议${
      kind === "white" ? "白和" : "协商和平"
    }${kind === "negotiated" && conceding !== undefined
      ? `（${conceding === "attacker" ? POWER_DEFS[war.attacker].nameZh : POWER_DEFS[war.defender as Power].nameZh}让出一项条约选项）`
      : ""}。接受吗？`,
    options: [
      option("accept", "Accept — end the war", undefined, false, "接受——结束战争"),
      option("decline", "Decline — keep fighting", undefined, false, "拒绝——继续作战"),
    ],
    context: {
      proposer: power,
      kind,
      ...(conceding !== undefined ? {conceding} : {}),
      ...(treatyOption !== undefined ? {treatyOption} : {}),
      ...(treatySpaces !== undefined ? {treatySpaces: [...treatySpaces]} : {}),
    },
    blocking: true,
  });
  log(G, power, "warPeaceProposed", {kind, conceding, treaty: treatyOption});
  return undefined;
};

/** The other primary's answer to a 16.1.4/16.1.5 proposal. */
const resolveWarPeaceAnswer = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  accept: boolean,
): string | void => {
  const war = G.war;
  if (!war || pending.kind !== "warPeace") return INVALID_MOVE;
  if (pending.context?.kind === "treatyConsent") {
    const original = pending.context.original as PendingDecision;
    const optionId = String(pending.context.optionId);
    if (!original || !["treatyOption", "treatySpace"].includes(original.kind)) return INVALID_MOVE;
    if (!accept) {
      G.pending = null;
      const options = original.options.filter((entry) => entry.id !== optionId);
      if (options.length === 0) {
        const victory = victoryFromTreatyPending(original);
        if (!victory) return INVALID_MOVE;
        if (!openNextTreatyStage(G, ctx, victory, treatyAppliedFromPending(original), treatySkippedSides(original))) {
          return finishWarSettlement(G, ctx, treatyAppliedFromPending(original));
        }
      } else {
        const {id, createdAt, ...decision} = original;
        openDecision(G, ctx, {...decision, options});
      }
      return undefined;
    }
    return resolveWarTreatyPending(G, ctx, original, optionId, pending.power);
  }
  const proposer = pending.context?.proposer;
  const kind = pending.context?.kind;
  if (!isPower(proposer) || (kind !== "negotiated" && kind !== "white")) return INVALID_MOVE;
  const expected = proposer === war.attacker ? war.defender : war.attacker;
  if (!isPower(expected) || pending.power !== expected) return INVALID_MOVE;
  const concedingRaw = pending.context?.conceding;
  const conceding = concedingRaw === "attacker" || concedingRaw === "defender" ? concedingRaw : undefined;
  if (kind === "negotiated" && conceding === undefined) return INVALID_MOVE;
  const treatyRaw = pending.context?.treatyOption;
  const treatyOption = isTreatyOptionId(treatyRaw) ? treatyRaw : undefined;
  if (kind === "negotiated" && treatyRaw !== undefined && treatyOption === undefined) return INVALID_MOVE;
  const spacesRaw = pending.context?.treatySpaces;
  const treatySpaces = Array.isArray(spacesRaw)
    ? spacesRaw.filter((space): space is SpaceId => typeof space === "string")
    : undefined;
  G.pending = null;
  if (!accept) {
    log(G, expected, "warPeaceRefused", {proposer, kind});
    return undefined;
  }
  war.peace = {
    kind,
    ...(kind === "negotiated" && conceding !== undefined ? {conceding} : {}),
    ...(treatyOption !== undefined
      ? {treaty: {option: treatyOption, ...(treatySpaces !== undefined ? {spaces: treatySpaces} : {})}}
      : {}),
  };
  log(G, expected, "warPeaceAccepted", {proposer, kind, treaty: treatyOption});
  // 15.5 lists an agreed peace as a maneuver-step ending, so settle now; `war.peace` also bypasses the all-passed gate.
  return resolveWar(G, ctx);
};

/** Rule 14.3 pass order: the initiative recorded at maneuver start, with later joiners appended in side order so all-passed does not skip them. */
const warPassOrder = (G: ImperialElegyState, war: WarState): Power[] => {
  const belligerents = belligerentsOf(war);
  if (war.initiative.length === 0) return initiativeOrder(G, war);
  const ordered = war.initiative.filter((power) => belligerents.includes(power));
  return [...ordered, ...belligerents.filter((power) => !ordered.includes(power))];
};

const recordWarPass = (G: ImperialElegyState, ctx: Ctx, power: Power): string | void => {
  const war = G.war;
  if (!war || G.pending !== null) return INVALID_MOVE;
  if (!belligerentsOf(war).includes(power)) return INVALID_MOVE;
  // 15.0: passing is a maneuver-step action, and a war in its aim/alliance step is advanced by the attacker; a 15.5 surrender routes to the settlement.
  if (war.status === "victory") return resolveWar(G, ctx);
  if (war.status !== "maneuver") {
    log(G, power, "warPassRefused", {reason: "war-status", status: war.status});
    return INVALID_MOVE;
  }
  // 4.4: only the belligerent holding the maneuver impulse may pass it on, though widened dispatch lets every seat send the move.
  if (!holdsWarImpulse(G, power)) {
    log(G, power, "warPassRefused", {reason: "not-active", active: G.activePower});
    return INVALID_MOVE;
  }
  if (G.battle !== null) return INVALID_MOVE;
  if (warCapitalFallen(G, war)) return resolveWar(G, ctx);
  if (warPassBudgetBlocked(G, power)) {
    log(G, power, "warPassRefused", {reason: "budget", budget: cpBudgetFor(G, power)});
    return INVALID_MOVE;
  }
  const italian = G.flags.italyImpulse === true;
  const acted = G.powers[power].flags.warCpSpentThisImpulse === true;
  if (italian) {
    delete G.flags.italyImpulse;
    war.italyPassed = !acted;
    log(G, power, "italyImpulseEnded", {});
  } else {
    if (power === "GE" && superiorStaffWorkFreeDeploy(G, power, war)) {
      G.powers.GE.flags.superiorStaffWorkUsed = true;
      log(G, "GE", "superiorStaffWorkDeclined", {scope: "war"});
    }
    if (rapidMobilizationFreeDeploy(G, power, war)) G.powers[power].flags.rapidFreeDeployUsed = true;
    if (!acted) war.passed.push(power);
  }
  if (warAllPassed(war)) {
    if (war.italyPassed) war.italyBudget = 0;
    return resolveWar(G, ctx);
  }

  // 14.3 / 15.0: rotate from the current seat. A pass lasts only until someone acts.
  const order = warPassOrder(G, war);
  const next = italian ? order[0] : order[order.indexOf(power) + 1];
  const commander = next === undefined ? italyWartimeCommander(G, war) : null;
  if (isPower(commander)) {
    war.italyBudget ??= 2;
    G.flags.italyImpulse = true;
    G.activePower = commander;
    log(G, commander, "italyImpulseStarted", {budget: war.italyBudget});
  } else {
    G.activePower = next ?? order[0];
  }
  clearWarImpulseSpend(G);
  beginImpulseUpkeep(G, ctx, G.activePower);
  // 9.1.3 (reserved responses): a new maneuver impulse's window opens for A023/A024/A063 holders.
  if (G.pending === null) fireReservedResponses(G, ctx);
  return undefined;
};

export const passWar = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!G.war || power === null) return INVALID_MOVE;
  return recordWarPass(G, ctx, power);
};

// ------------------------------------------------------------------ battle choices
export const chooseSupportMove = (G: ImperialElegyState, ctx: Ctx, spaceOrDone: string): string | void => {
  const playerID = ctx.playerID ?? null;
  if (!G.battle || !G.pending || G.pending.kind !== "combatSupport") return INVALID_MOVE;
  chooseSupport(G, ctx, spaceOrDone);
  return undefined;
};

export const chooseLossMove = (G: ImperialElegyState, ctx: Ctx, unitId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  if (!G.battle || !G.pending || G.pending.kind !== "combatLosses") return INVALID_MOVE;
  chooseLoss(G, ctx, unitId);
  return undefined;
};

const finalizePendingCard = (G: ImperialElegyState, ctx: Ctx): void => {
  if (G.pending !== null) return;
  const cardId = G.flags.pendingCard as CardId | undefined;
  if (!cardId) return;
  const mandatory = G.flags.pendingMandatory === true;
  const chained = G.flags.pendingCardChained === true;
  delete G.flags.pendingCard;
  delete G.flags.pendingMandatory;
  delete G.flags.pendingCardChained;
  const response = G.flags.pendingResponse === true;
  delete G.flags.pendingResponse;
  const gwCard = G.flags.pendingGwCard === true;
  delete G.flags.pendingGwCard;
  const card = cardById(cardId);
  if (chained) {
    if (removesAfterEvent(G, cardId)) removeCard(G, cardId);
  } else if (!gwCard && removesAfterEvent(G, cardId)) {
    removeCard(G, cardId);
  } else if (!gwCard && parkReminder(G, cardId)) {
    // A printed reminder card stays faceup in front of its holder.
  } else if (!gwCard && card.kind !== "home" && !isHeldAsIndustryCard(G, cardId)) {
    // A027 is parked as the receiving player's industrialization card while its decision resolves; discarding it here would put one card in two zones.
    G.discard.push(cardId);
  }
  pruneRemovedFromDiscard(G);
  G.resolvingCard = null;
  G.impulseCard = null;
  G.impulseCardCp = null;
  if (chained) {
    // A chain insertion is one impulse; resume the next player once its mandatory event finishes (unless it granted CP).
    if (G.cpRemaining <= 0 && !hasUnspentGrant(G, G.activePower)) finishImpulse(G, ctx);
  } else if (
    !(gwCard && hasLiveGwImpulse(G)) &&
    !mandatory &&
    !response &&
    G.cpRemaining <= 0 &&
    // A088/UK-3's printed CP are a restricted pool belonging to the impulse the card opened, so it stays open like banked CP (UK-3's event opens a required choice).
    !hasUnspentGrant(G, G.activePower) &&
    // H-FR-6: the retrieval half gives FR a free play of the taken card within this impulse, so it must stay open.
    G.powers[G.activePower]?.flags.auxArmesFreePlay === undefined &&
    // A home-card war declaration belongs to this impulse even if its event paused on a choice.
    warDeclarationEntitlement(G, G.activePower) === null
  ) {
    // 27.1: a GW card's pending decision must not finish the action-phase impulse.
    finishImpulse(G, ctx);
  }
};

/** Remove the one-shot flags consumed while a limited war is settled. */
const clearWarSettlementFlags = (G: ImperialElegyState): void => {
  delete G.flags.italyImpulse;
  delete G.flags.limitedWarAttackerStart;
  delete G.flags.negotiatedPeace;
  delete G.flags.whitePeace;
  delete G.flags.defenderBlockading;
};

/** Reset every known `duration: "war"` card flag, since `effects.ts` writes them straight onto `G.flags` and they would otherwise be inherited by the next war (e.g. `warLandDrm`, `rapidMobilization`). Game-duration flags on `G.persistent` are untouched; defaults mirror `cards.data.ts`. */
export const WAR_DURATION_FLAG_DEFAULTS: Readonly<Record<string, number | boolean>> = {
  warLandDrm: 0,
  rapidMobilization: false,
};

/** Clear the war-duration flags once a war has demobilized. */
export const clearWarDurationFlags = (G: ImperialElegyState): void => {
  for (const [flag, value] of Object.entries(WAR_DURATION_FLAG_DEFAULTS)) {
    G.flags[flag] = value;
  }
  // A063 also stamps the belligerent that played it, for the maneuver initiative bonus.
  for (const power of POWERS) {
    delete G.powers[power].flags.rapidMobilization;
    delete G.powers[power].flags.warLandDrm;
    delete G.powers[power].flags.rapidFreeDeployUsed;
    delete G.powers[power].flags.superiorStaffWorkUsed;
    delete G.powers[power].flags.superiorStaffWorkDeclined;
  }
};

const victoryFromTreatyPending = (pending: PendingDecision): VictoryClassification | null => {
  const value = pending.context?.victory;
  return value !== null && typeof value === "object" ? (value as VictoryClassification) : null;
};

const treatyAppliedFromPending = (pending: PendingDecision): TreatyChoice[] =>
  Array.isArray(pending.context?.applied) ? (pending.context!.applied as TreatyChoice[]) : [];

const treatyRemainingFromPending = (pending: PendingDecision, victory: VictoryClassification): number =>
  Number(pending.context?.remaining ?? victory.totalTreatyOptions);

/** Powers (or Italy) whose treaty option has already been answered (16.1.6). */
const treatyAppliedTargets = (applied: readonly TreatyChoice[]): PowerOrMinor[] =>
  applied
    .map((choice) => choice.target)
    .filter((target): target is PowerOrMinor => typeof target === "string" && target.length > 0);

/** How many primary-outcome picks were already spent. */
const appliedPrimaryPicks = (applied: readonly TreatyChoice[], victory: VictoryClassification): number => {
  const knockoutTarget = (target: PowerOrMinor | undefined): boolean =>
    target !== undefined &&
    (victory.allyKnockouts.some((knockout) => knockout.power === target) ||
      (target === "Italy" && victory.italyKnockout !== undefined && victory.italyKnockout !== null));
  return applied.filter((choice) => !knockoutTarget(choice.target)).length;
};

/** Sides whose optional primary picks were explicitly skipped with `done`. */
const treatySkippedSides = (pending: PendingDecision): WarSideName[] =>
  Array.isArray(pending.context?.skippedSides)
    ? (pending.context!.skippedSides as unknown[]).filter(
        (side): side is WarSideName => side === "attacker" || side === "defender",
      )
    : [];

/** The war side a pending's stage belongs to (white peace: attacker first). */
const treatyStageSide = (pending: PendingDecision, victory: VictoryClassification): WarSideName => {
  const firstSide: WarSideName = firstTreatySide(victory) ?? "attacker";
  const secondSide: WarSideName = firstSide === "attacker" ? "defender" : "attacker";
  return pending.context?.stage === "loser" ? secondSide : firstSide;
};

/** Open the next `treatyOption` decision for one chooser group; `done` lets the chooser stop early unless a legal knockout allocation remains (16.1.6 makes those mandatory). */
const openWarTreatyOption = (
  G: ImperialElegyState,
  ctx: Ctx,
  victory: VictoryClassification,
  group: TreatyChooserGroup,
  applied: readonly TreatyChoice[],
  skippedSides: readonly WarSideName[],
  groups: readonly TreatyChooserGroup[],
): boolean => {
  const war = G.war;
  if (!war) return false;
  const firstSide: WarSideName = firstTreatySide(victory) ?? "attacker";
  const firstStage = group.side === firstSide;
  const appliedTargets = treatyAppliedTargets(applied);
  const outstanding = group.targets.filter((target) => !appliedTargets.includes(target));
  const primaryRemaining = Math.max(0, group.primary - appliedPrimaryPicks(applied, victory));
  if (primaryRemaining + outstanding.length <= 0) return false;
  const picks: TreatyPickAvailability = {
    primary: primaryRemaining > 0,
    knockout: firstStage && outstanding.length > 0,
    loserKnockout: !firstStage && outstanding.length > 0,
    ...(firstStage ? {knockoutTargets: outstanding} : {loserChooser: group.power, loserTargets: outstanding}),
  };
  const entries = treatyOptionsFor(G, war, victory, picks);
  if (entries.length === 0) return false;
  // A knockout target with no legal option left cannot be answered again and must not suppress `done`.
  const optionTargets = new Set(
    entries
      .map((entry) => entry.target)
      .filter((target): target is PowerOrMinor => target !== null && !appliedTargets.includes(target)),
  );
  const effectiveOutstanding = outstanding.filter((target) => optionTargets.has(target));
  // Total outstanding knockout options per side, for the chooser's display.
  const outstandingBySide = (side: WarSideName): number =>
    groups
      .filter((entry) => entry.side === side)
      .reduce(
        (count, entry) => count + entry.targets.filter((target) => !appliedTargets.includes(target)).length,
        0,
      );
  const firstOutstanding = outstandingBySide(firstSide);
  const secondSide: WarSideName = firstSide === "attacker" ? "defender" : "attacker";
  const secondOutstanding = outstandingBySide(secondSide);
  const pending = buildTreatyPending(G, group.power, entries, {
    victory,
    remaining: primaryRemaining + effectiveOutstanding.length,
    applied,
    remainingPrimary: primaryRemaining,
    remainingKnockout: firstStage ? firstOutstanding : 0,
    remainingLoserKnockout: secondOutstanding,
    stage: firstStage ? "winner" : "loser",
    skippedSides,
  });
  // Rule 16.2.1: a victorious attacker in a liberation / Italian-unification war cannot finish before selecting territorial cession.
  const mandatoryCession =
    group.side === "attacker" &&
    primaryRemaining > 0 &&
    mandatoryCessionPending(war, victory, applied);
  // Rule 16.1.6: knockout treaty options are awarded, not optional.
  if (effectiveOutstanding.length === 0 && !mandatoryCession) {
    pending.options.push({id: "done", label: "Finish treaties"});
  }
  openDecision(G, ctx, pending);
  return true;
};

/** Rule 16.1.6 settlement order: the first side's primary pick and its knockouts, then one mandatory group per knockout power on the second side; a group with no legal option is skipped so the sequence cannot deadlock, and a side finished with `done` is not reopened. */
const openNextTreatyStage = (
  G: ImperialElegyState,
  ctx: Ctx,
  victory: VictoryClassification,
  applied: readonly TreatyChoice[],
  skippedSides: readonly WarSideName[] = [],
): boolean => {
  const war = G.war;
  if (!war) return false;
  const groups = treatyChooserGroups(war, victory);
  for (const group of groups) {
    if (skippedSides.includes(group.side)) continue;
    if (openWarTreatyOption(G, ctx, victory, group, applied, skippedSides, groups)) return true;
  }
  return false;
};

/** Open the follow-up space decision for an option that needs a target. */
const openWarTreatySpace = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  chosen: PendingDecision["options"][number],
): boolean => {
  const victory = victoryFromTreatyPending(pending);
  if (!victory) return false;
  const entry = (chosen.data ?? {}) as unknown as TreatyOptionEntry;
  const spaces = treatySpaceOptions(G, entry, victory);
  if (spaces.length === 0) return false;
  const remaining = treatyRemainingFromPending(pending, victory);
  openDecision(G, ctx, {
    kind: "treatySpace",
    power: pending.power,
    prompt: "Choose a treaty space",
    promptArgs: {
      option: String(chosen.data?.option ?? ""),
      winner: victory.winner ?? "",
      winnerLabel: String(chosen.data?.winnerLabel ?? ""),
      remaining,
    },
    options: spaces,
    context: {
      ...(pending.context ?? {}),
      victory,
      option: chosen.data?.option,
      choice: chosen.data?.choice,
      pick: chosen.data?.pick,
      remaining,
      applied: treatyAppliedFromPending(pending),
    },
    blocking: true,
  });
  return true;
};

/** Open the follow-up realignment minor-power decision. */
const openWarTreatyMinor = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  chosen: PendingDecision["options"][number],
): boolean => {
  const victory = victoryFromTreatyPending(pending);
  if (!victory) return false;
  const entry = (chosen.data ?? {}) as unknown as TreatyOptionEntry;
  const options = treatyMinorOptions(entry);
  // A single legal minor is unambiguous (the GE unification special has none), so only ask on a real choice.
  if (options.length <= 1) return false;
  const remaining = treatyRemainingFromPending(pending, victory);
  openDecision(G, ctx, {
    kind: "treatySpace",
    power: pending.power,
    prompt: "Choose a minor power",
    promptArgs: {
      option: "realignment",
      winner: victory.winner ?? "",
      winnerLabel: String(chosen.data?.winnerLabel ?? ""),
      remaining,
    },
    options,
    context: {
      ...(pending.context ?? {}),
      kind: "minor",
      victory,
      option: "realignment",
      choice: chosen.data?.choice,
      pick: chosen.data?.pick,
      remaining,
      applied: treatyAppliedFromPending(pending),
    },
    blocking: true,
  });
  return true;
};

/** Reconstruct the applied choice for a follow-up `treatySpace` selection. */
const treatySpaceChoice = (
  pending: PendingDecision,
  chosen: PendingDecision["options"][number],
): TreatyChoice | null => {
  const option = chosen.data?.option;
  if (typeof option !== "string") return null;
  const base = (pending.context?.choice as TreatyChoice | undefined) ?? null;
  const target = base?.target;
  if (pending.context?.kind === "minor" || option === "realignment") {
    const minor = typeof chosen.data?.minor === "string" ? chosen.data.minor : chosen.id;
    if (!minor) return null;
    const beneficiary = base?.beneficiary;
    return {
      option: "realignment",
      minor,
      ...(beneficiary ? {beneficiary} : {}),
      ...(target ? {target} : {}),
    };
  }
  const space = typeof chosen.data?.space === "string" ? (chosen.data.space as SpaceId) : undefined;
  const beneficiary = base?.beneficiary;
  if (option === "territorialCession") {
    return {
      option,
      spaces: space ? [space] : [],
      ...(beneficiary ? {beneficiary} : {}),
      ...(target ? {target} : {}),
    };
  }
  if (option === "righteousDefense" || option === "colonialCession") {
    return {option, space, ...(beneficiary ? {beneficiary} : {}), ...(target ? {target} : {})};
  }
  return null;
};

/** National characteristics that resolve when a limited war ends (33.3/33.6): FR's Second Empire becomes the Third Republic after losing, and the Ottomans discard every Jihad marker. */
export const applyWarEndCharacteristics = (G: ImperialElegyState, ctx: Ctx): void => {
  const war = G.war;
  if (!war) return;
  // 33.2 The Indian Army: Indian armies automatically displace at the conclusion of a war the UK took part in, as primary or ally (the UK's units stay on the map).
  if (belligerentsOf(war).includes("UK")) displaceIndianArmies(G, "warEnd");
  const france = frLostWar(G, war);
  // A44 Paris Commune: "play during the Victory Step of a war in which France lost"; the war record is archived after, so stamp the trigger.
  if (france.side !== null && france.victor !== null && france.victor !== france.side) {
    G.flags.frLostWarTurn = G.turn;
  }
  if (france.applies) changeStability(G, "FR", 0, ctx, {lostWar: true});
  // 33.5 The Second Rome: a won war with Istanbul occupied hands RU the space.
  const rome = secondRome(G, war);
  if (rome.applies) {
    setSpaceControl(G, "istanbul", "RU");
    // 33.5 gives Russia control, not a home space: Istanbul stays an Ottoman home.
    // If RU takes Istanbul, Ankara becomes the Ottoman capital (33.5 special).
    G.persistent.otCapital = "ankara";
    log(G, "RU", "secondRome", {space: "istanbul"});
  }
  // 33.6 Jihad: "Discard all Jihad markers at the end of a war." The markers are
  // OT's, so a war the Ottomans sat out does not touch them.
  if (belligerentsOf(war).includes("OT")) {
    const markers = G.powers.OT.jihad ?? 0;
    if (markers > 0) {
      G.powers.OT.jihad = 0;
      log(G, "OT", "jihadDiscarded", {markers});
    }
  }
};

/** 33.1 German Confederation: annex one German minor ally — its control marker becomes GE's, its units are removed, its space a permanent GE home. */
const applyGermanConfederation = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId,
): boolean => {
  const candidate = germanConfederationCandidates(G).find((entry) => entry.space === space);
  const state = G.spaces[space];
  if (!candidate || !state) return false;
  const minor = candidate.minor;
  // Remove the minor's units everywhere, including elite steps attached to them.
  const removed = new Set<string>();
  for (const [id, unit] of Object.entries(G.units)) {
    if (unit.owner === minor) removed.add(id);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, unit] of Object.entries(G.units)) {
      if (removed.has(id)) continue;
      if (unit.attachedTo && removed.has(unit.attachedTo)) {
        removed.add(id);
        grew = true;
      }
    }
  }
  for (const id of removed) {
    const unit = G.units[id];
    if (unit?.space && G.spaces[unit.space]) {
      G.spaces[unit.space].units = G.spaces[unit.space].units.filter((unitId) => unitId !== id);
    }
    delete G.units[id];
  }
  setSpaceControl(G, space, "GE", {clearInfluence: true, clearDiplomacy: true});
  state.ally = null;
  // "Whenever GE takes control of a German unification space it becomes a permanent home space."
  state.homeOverride = "GE";
  const eliminated = G.eliminatedMinors ?? (G.eliminatedMinors = []);
  if (!eliminated.includes(minor)) eliminated.push(minor);
  if (G.nonPlayerBuildBox) {
    G.nonPlayerBuildBox.minors = G.nonPlayerBuildBox.minors.filter((entry) => entry !== minor);
  }
  recomputeTracks(G);
  checkGermanUnification(G, ctx);
  log(G, "GE", "germanConfederation", {minor, space});
  return true;
};

interface GermanConfederationContinuation {
  mode: "liveWar" | "postSettlement";
  freeActions?: {power: Power; side: "attacker" | "defender"; order: 1 | 2}[];
}

/** Open the 33.1 German Confederation choice after a won GE unification war; `mode` says whether the war still needs demobilizing (`liveWar`) or the direct `settleLimitedWar` path already settled it. */
const openGermanConfederation = (
  G: ImperialElegyState,
  ctx: Ctx,
  continuation: GermanConfederationContinuation,
): boolean => {
  const candidates = germanConfederationCandidates(G);
  if (candidates.length === 0) return false;
  const options = candidates.map((entry) =>
    option(
      entry.space,
      `Take control of ${entry.minor}`,
      undefined,
      false,
      `控制${minorLabel(entry.minor, "zh_CN")}`,
    ),
  );
  options.push(option("decline", "Do not take control of a German minor"));
  openDecision(
    G,
    ctx,
    decision(
      "germanConfederation",
      "GE",
      "German Confederation: take control of one German minor ally",
      options,
      {mode: continuation.mode, freeActions: continuation.freeActions},
      {candidates: candidates.map((entry) => entry.minor).join(",")},
    ),
  );
  return true;
};

/** Resume the settlement after the German Confederation decision. */
const resolveGermanConfederation = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const continuation: GermanConfederationContinuation = {
    mode: pending.context?.mode === "postSettlement" ? "postSettlement" : "liveWar",
    freeActions: Array.isArray(pending.context?.freeActions)
      ? (pending.context!.freeActions as GermanConfederationContinuation["freeActions"])
      : undefined,
  };
  // The offered minors were read when the decision opened. A treaty cession can
  // satisfy 33.1.1's last condition and unify Germany before this answer, and
  // unification absorbs every minor still on the board — the remaining options
  // then fail `germanConfederationCandidates` and would deadlock the settlement.
  // This choice is optional by print, so a stale option declines instead and the
  // war still demobilizes.
  const stillEligible =
    optionId !== "decline" &&
    germanConfederationCandidates(G).some((entry) => entry.space === optionId);
  if (!stillEligible) {
    log(G, "GE", "germanConfederationDeclined", {});
  } else if (!applyGermanConfederation(G, ctx, optionId)) {
    return INVALID_MOVE;
  }
  G.pending = null;
  if (continuation.mode === "liveWar") return completeWarSettlement(G, ctx);
  // The direct path already demobilized and archived the war; only the 17.0 free actions and settlement flags remain.
  beginDemobilizationFreeActions(G, ctx, continuation.freeActions ?? []);
  clearWarSettlementFlags(G);
  clearWarDurationFlags(G);
  clearWarImpulseSpend(G);
  clearActionImpulseSpend(G);
  return undefined;
};

/** The Balance of Power end-of-war draw: "if you enter the war, draw a card at the end of the war; one player (your choice) that you invited (and that joined) also draws". Recorded on `war.postWarDraws`, before `demobilizeWar` archives the war. */
const drawPostWarCards = (G: ImperialElegyState, ctx: Ctx, war: WarState): void => {
  for (const power of war.postWarDraws ?? []) {
    if (G.powers[power]?.eliminated) continue;
    // `drawCards` logs the public `cardsDrawn` entry.
    drawCards(G, ctx, power, 1);
  }
};

type PostWarDrawContinuation =
  | {mode: "interactive"; applied: readonly TreatyChoice[]}
  | {mode: "immediate"; stage: "afterTreaties"; victory: VictoryClassification}
  /** Older saves opened the draw before the outcome and treaties were applied. */
  | {mode: "immediate"; stage?: undefined; victory: VictoryClassification; choices: readonly TreatyChoice[]};

/** Balance of Power: the UK chooses exactly one invited ally, after the war. */
const preparePostWarDraws = (G: ImperialElegyState, ctx: Ctx, continuation: PostWarDrawContinuation): boolean => {
  const war = G.war;
  if (!war || !(war.postWarDraws ?? []).includes("UK")) return false;
  // Older saves put every invited joiner directly into postWarDraws; recover that list before replacing it with the printed two recipients.
  const candidates = [...new Set(war.postWarDrawCandidates ?? war.postWarDraws!.filter((power) => power !== "UK"))]
    .filter((power) => war.defenderAllies.includes(power) && !G.powers[power].eliminated);
  war.postWarDrawCandidates = candidates;
  const selected = war.postWarDrawChoice;
  if (selected !== undefined && candidates.includes(selected)) {
    war.postWarDraws = ["UK", selected];
    return false;
  }
  if (candidates.length <= 1) {
    war.postWarDraws = ["UK", ...candidates];
    if (candidates.length === 1) war.postWarDrawChoice = candidates[0];
    return false;
  }
  openDecision(G, ctx, decision(
    "eventTargetPower", "UK", "Balance of Power: choose one invited ally to draw a card",
    candidates.map((power) => option(power, POWER_DEFS[power].name, undefined, false, POWER_DEFS[power].nameZh)),
    {special: "balanceOfPowerDraw", continuation, required: true},
  ));
  return true;
};

const resolvePostWarDrawChoice = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision, chosen: string): string | void => {
  const war = G.war;
  const continuation = pending.context?.continuation as PostWarDrawContinuation | undefined;
  if (!war || !continuation || !isPower(chosen) || !war.postWarDrawCandidates?.includes(chosen) ||
      !war.defenderAllies.includes(chosen) || G.powers[chosen].eliminated) return INVALID_MOVE;
  war.postWarDrawChoice = chosen;
  war.postWarDraws = ["UK", chosen];
  G.pending = null;
  if (continuation.mode === "interactive") return finishWarSettlement(G, ctx, continuation.applied);
  if (continuation.stage === "afterTreaties") return finishWarSettlementAfterDraw(G, ctx);
  // Older saves still need the outcome and treaty choices applied before the remainder.
  return settleWarImmediately(G, ctx, continuation.victory, continuation.choices);
};

/** 22.2: the winner of an Italian unification war gets 2 free CP to influence Italy's own MPIT column, spent by `placeItalyMpit` without touching the war budget. */
const grantItalianUnificationMpitCp = (
  G: ImperialElegyState,
  war: WarState,
  victor: "attacker" | "defender" | null,
  unified = false,
): void => {
  if (!isItalianUnificationWar(war) || victor !== "attacker") return;
  // 22.2: the 2 free CP are conditional on the unification happening immediately after this war.
  if (!unified) return;
  const winner = war.attacker;
  G.flags.italyUnificationMpitCp = 2;
  G.flags.italyUnificationMpitCpTurn = G.turn;
  G.flags.italyUnificationMpitCpPower = winner;
  log(G, winner, "italyUnificationMpitCp", {cp: 2});
};

/** Rule 13.2.1: a victorious attacker must choose the territorial cession and rolls for Italian unification [22.1.5]; this runs after the treaties (so ceded spaces count towards the DRMs) and before demobilisation. Returns true when Italy is unified, which alone grants 22.2's free MPIT CP. */
const resolveItalianWarVictory = (
  G: ImperialElegyState,
  ctx: Ctx,
  war: WarState,
  victor: "attacker" | "defender" | null,
): boolean => {
  if (!isItalianUnificationWar(war) || victor !== "attacker") return false;
  // 22.1.2: "After a player wins an Italian war of unification they gain the
  // +1 card marker" — the marker in the box is claimed by the winning primary
  // belligerent even when Italy already unified during the war.
  if (G.flags.italyPetition === true) {
    delete G.flags.italyPetition;
    G.powers[war.attacker].cardMarkers += 1;
    log(G, war.attacker, "italyPetitionMarkerGained", {
      cardMarkers: G.powers[war.attacker].cardMarkers,
    });
  }
  // 22.1.5/22.2: a unification roll and the 2 free MPIT CP belong to a
  // unification that happens immediately after this war, not to one finished
  // earlier in the same war.
  if (isItalyUnified(G)) return false;
  return italianUnificationRoll(G, ctx, war.attacker);
};

/** Demobilize the settled war and open the rule 17.0 free actions. */
const completeWarSettlement = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const war = G.war;
  if (!war) return INVALID_MOVE;
  drawPostWarCards(G, ctx, war);
  const unified = resolveItalianWarVictory(G, ctx, war, war.victor);
  grantItalianUnificationMpitCp(G, war, war.victor, unified);

  // 33.1 German Confederation: every space GE gained becomes a permanent home space before the free actions.
  applyGermanConfederationHomeOverrides(G);
  const demobilization = demobilizeWar(G, war, ctx);
  if (!demobilization.ok) return INVALID_MOVE;
  G.flags.postWarWinner = demobilization.activePower;
  // Rule 17.0: offer the free redeployment / naval movement actions (winner side first) before handing the action phase back.
  beginDemobilizationFreeActions(G, ctx, demobilization.freeActions);
  clearWarSettlementFlags(G);
  clearWarDurationFlags(G);
  clearWarImpulseSpend(G);
  clearActionImpulseSpend(G);
  return undefined;
};

/** Rule 17.0 / 4.3: who receives the next action phase after the war. A lone non-player defender cannot take it (15.4.2) so the attacker keeps the impulse; a war the attacker won resumes with the next seat instead (`engine/limitedWar.ts#postWarActionPower`). */
const postWarWinnerFor = (G: ImperialElegyState, war: WarState, victor: "attacker" | "defender" | null): Power =>
  postWarActionPower(G, war, victor);

/** Apply the primary outcome, clear the war and hand back the action phase. */
const finishWarSettlement = (G: ImperialElegyState, ctx: Ctx, applied: readonly TreatyChoice[] = []): string | void => {
  const war = G.war;
  if (!war) return INVALID_MOVE;
  applyHarshTerms(G, war, applied, ctx);
  if (preparePostWarDraws(G, ctx, {mode: "interactive", applied})) return undefined;
  return finishWarSettlementAfterDraw(G, ctx);
};

/** Shared tail of both settlement paths: the treaties and harsh terms are applied, and the Balance of Power draw (if any) is resolved. */
const finishWarSettlementAfterDraw = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const war = G.war;
  if (!war) return INVALID_MOVE;
  // 33.3 / 33.6: resolves against the war being settled, before `demobilizeWar`.
  applyWarEndCharacteristics(G, ctx);
  // actionBegin runs after the move; seed the winner before the phase event.
  G.flags.postWarWinner = postWarWinnerFor(G, war, war.victor);
  // 33.1 German Confederation: after the treaties, GE may annex one ally (a minor gained through realignment is eligible).
  if (war.warAim === "unification" && war.attacker === "GE" && war.victor === "attacker") {
    if (openGermanConfederation(G, ctx, {mode: "liveWar"})) return undefined;
  }
  return completeWarSettlement(G, ctx);
};

const settleWarImmediately = (
  G: ImperialElegyState,
  ctx: Ctx,
  victory: VictoryClassification,
  choices: readonly TreatyChoice[],
): string | void => {
  const war = G.war;
  if (!war) return INVALID_MOVE;
  if (victory.primary === "negotiated" && choices.some((choice) =>
    canApplyTreaty(G, war, victory, choice).issues.some((issue) => issue.code === "consent-required"),
  )) return INVALID_MOVE;
  // 16.2.1: an explicit settlement cannot decline the mandatory cession; reject before any side effect so it can be settled again.
  if (mandatoryCessionPending(war, victory, choices)) return INVALID_MOVE;
  // 16.2: the pick count is a precondition like the mandatory cession; reject it
  // before victory stability, war-end characteristics or post-war draws touch the state.
  const totalOptions = victory.totalTreatyOptions + victory.loserTreatyOptions;
  if (choices.length > totalOptions) return INVALID_MOVE;
  // 16.2: validate every explicit choice before any side effect. Dry-running the
  // same ordered applications on a copy catches once-per-war, target caps and
  // space-control interactions exactly as the real settlement would see them.
  const probe: ImperialElegyState = JSON.parse(JSON.stringify(G));
  const probeWar = probe.war;
  if (!probeWar) return INVALID_MOVE;
  for (const choice of orderTreatyChoices(victory, choices)) {
    if (!applyTreaty(probe, probeWar, victory, choice).applied) return INVALID_MOVE;
  }
  // 16.1/16.2: apply the primary outcome, treaties and harsh terms first, then
  // the 33.x war-end characteristics against the settled board, exactly as the
  // interactive path does. Demobilization (17.0) waits until the shared tail.
  const settlement = settleLimitedWar(G, victory, choices, ctx, {demobilize: false});
  if (!settlement.outcome || !settlement.ok) {
    // Defensive fallback: the dry run above already validated the same choices.
    log(G, undefined, "warSettlementIssues", {issues: settlement.issues.join(",") || "settlement-failed"});
    return INVALID_MOVE;
  }
  clearWarSettlementFlags(G);
  // 5.7 / 16.2.1: ceded or liberated spaces expel the new controller's enemies.
  for (const treaty of settlement.treaties) {
    if (treaty.applied) displaceAfterTreaty(G, treaty.affectedSpaces);
  }
  G.flags.postWarWinner = postWarWinnerFor(G, war, victory.victor);
  if (preparePostWarDraws(G, ctx, {mode: "immediate", stage: "afterTreaties", victory})) return undefined;
  return finishWarSettlementAfterDraw(G, ctx);
};

/** 5.7 / 16.2.1: a ceded or liberated space displaces the new controller's enemies through the reusable 5.7 helper (nearest friendly space with a LoC, else elimination). */
const displaceAfterTreaty = (G: ImperialElegyState, spaces: readonly SpaceId[]): void => {
  for (const space of spaces) {
    const state = G.spaces[space];
    if (!state) continue;
    // A liberation leaves the minor in control (the liberator as its ally), so the liberator is the friendly anchor and the old owner's troops leave.
    const keeper: PowerOrMinor | null = isPower(state.control)
      ? state.control
      : state.ally ?? state.control ?? null;
    if (keeper === null) continue;
    displaceUnitsNotFriendlyTo(G, space, keeper);
  }
};

/** Rule 16.1.6: leaving one chooser's stage does not finish the settlement while an optional primary pick or a later side's mandatory knockout remains. */
const advanceTreatyStage = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  victory: VictoryClassification,
): string | void => {
  const applied = treatyAppliedFromPending(pending);
  // `done`/decline ends this side's optional picks; the other side's mandatory knockouts still have to be answered (16.1.6).
  const skipped = [...new Set([...treatySkippedSides(pending), treatyStageSide(pending, victory)])];
  if (openNextTreatyStage(G, ctx, victory, applied, skipped)) return undefined;
  return finishWarSettlement(G, ctx, applied);
};

const resolveWarTreatyPending = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
  consent?: Power,
): string | void => {
  const war = G.war;
  const victory = victoryFromTreatyPending(pending);
  if (!war || !victory) return INVALID_MOVE;
  const chosen = pending.options.find((entry) => entry.id === optionId);
  if (!chosen) return INVALID_MOVE;

  if (pending.kind === "treatyOption" && optionId === "done") {
    G.pending = null;
    return advanceTreatyStage(G, ctx, pending, victory);
  }

  // Realignment with several legal minors: ask which one before applying, and before the space branch so the default never wins silently.
  if (pending.kind === "treatyOption" && chosen.data?.requiresMinor === true) {
    const minors = Array.isArray(chosen.data?.minors) ? chosen.data.minors : [];
    if (minors.length > 1) {
      G.pending = null;
      if (openWarTreatyMinor(G, ctx, pending, chosen)) return undefined;
      // No openable chooser: fall through to the entry's validated default.
    }
  }

  if (pending.kind === "treatyOption" && chosen.data?.requiresSpace === true) {
    G.pending = null;
    if (openWarTreatySpace(G, ctx, pending, chosen)) return undefined;
    // No legal follow-up space: fall through to the entry's validated default.
  }

  const result = applyTreatyChoice(G, pending, optionId, {consent});
  if (!result.ok) {
    const target = result.result?.target;
    if (isPower(target) && result.result?.issues.length === 1 && result.result.issues[0].code === "consent-required") {
      G.pending = null;
      openDecision(G, ctx, {
        kind: "warPeace", power: target, blocking: true,
        prompt: `Accept the negotiated treaty? ${pending.prompt} — ${chosen.label}`,
        promptZh: `同意这项和约条款吗？${pending.promptZh ?? "和约"} — ${chosen.labelZh ?? chosen.label}`,
        options: [{id: "accept", label: "Accept", labelZh: "同意"}, {id: "decline", label: "Decline", labelZh: "拒绝"}],
        context: {kind: "treatyConsent", original: pending, optionId},
      });
      return undefined;
    }
    // 33.2.2: a stale or forged cession into independent India is rejected and logged; the decision stays open for another choice.
    if (result.issues.includes("independent-india")) {
      log(G, pending.power, "indiaMarkerRejected", {space: "india", marker: "control"});
    }
    return INVALID_MOVE;
  }
  // 5.7 / 16.2.1: enemy units in a ceded/liberated space are displaced.
  displaceAfterTreaty(G, result.result?.affectedSpaces ?? []);

  const choice =
    pending.kind === "treatyOption"
      ? ((chosen.data?.choice as TreatyChoice | undefined) ?? null)
      : treatySpaceChoice(pending, chosen);
  const applied = treatyAppliedFromPending(pending);
  const nextApplied = choice ? [...applied, choice] : applied;
  const skipped = treatySkippedSides(pending);
  G.pending = null;
  // Recompute the remaining picks from `applied` and the live victory, so a spent option (16.2: once per war) drops out of the next group.
  if (openNextTreatyStage(G, ctx, victory, nextApplied, skipped)) return undefined;
  return finishWarSettlement(G, ctx, nextApplied);
};

// ------------------------------------------------------------------ demobilization free actions
type DemobilizationSide = "attacker" | "defender";

interface DemobilizationQueueEntry {
  power: Power;
  side: DemobilizationSide;
  order: 1 | 2;
}

/** Pending context for the rule 17.0 free redeploy/naval sequence. */
interface DemobilizationContext {
  mode: "demobilization";
  stage: "select" | "destination";
  /** Powers still waiting after `current`, winner side first. */
  queue: DemobilizationQueueEntry[];
  current: DemobilizationQueueEntry;
  /** Units that already used their free move for this power. */
  moved: string[];
  /** Index of the archived war in `G.wars`. */
  warIndex: number;
  action?: "redeploy" | "naval";
  unitId?: string;
}

const demobilizationContext = (pending: PendingDecision): DemobilizationContext | null => {
  const context = pending.context as unknown as DemobilizationContext | undefined;
  if (!context || context.mode !== "demobilization") return null;
  return context;
};

/** A unit in `space` that is not this power's or a friendly ally's. */
const foreignUnitIn = (G: ImperialElegyState, power: Power, space: SpaceId, navalOnly: boolean): boolean => {
  for (const id of G.spaces[space]?.units ?? []) {
    const unit = G.units[id];
    if (!unit) continue;
    if (navalOnly && unit.naval !== true) continue;
    if (unit.owner === power) continue;
    if (isPower(unit.owner) && allied(G, unit.owner, power)) continue;
    if (!isPower(unit.owner) && G.spaces[space]?.ally === power) continue;
    return true;
  }
  return false;
};

const enemyFortIn = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const fort = G.spaces[space]?.fort;
  if (!fort) return false;
  if (fort.power === power) return false;
  return !(isPower(fort.power) && allied(G, fort.power, power));
};

/** Rule 12.15 redeployment destinations, without the CP cost. */
const freeRedeployDestinations = (G: ImperialElegyState, power: Power, unit: Unit): SpaceId[] => {
  const from = unit.space;
  if (!from) return [];
  const out: SpaceId[] = [];
  for (const to of Object.keys(G.spaces)) {
    if (to === from || isNavalBox(to)) continue;
    if (!G.spaces[to]) continue;
    // 17.0 grants a free redeployment action (12.15): it ends in a held space
    // (controlled, or uncontrolled with influence), never an allied space, and
    // includes 12.15's special redeployment for ECs/elite colonial EFs/Zouaves.
    if (!redeploySpaceHeld(G, power, to)) continue;
    if (
      G.war === null && !G.gw?.active &&
      !redeployLandPath(G, power, from, to) &&
      !specialRedeployPath(G, power, unit, to)
    ) continue;
    if (enemyFortIn(G, power, to)) continue;
    // The action must not start a battle: only empty/friendly stacks.
    if (foreignUnitIn(G, power, to, false)) continue;
    // 5.5.3: a free redeployment still cannot end overstacked.
    if (movementEndProblem(G, to, [unit]) !== null) continue;
    out.push(to);
  }
  return out;
};

/** Rule 12.3 destination checks for a free naval move, without the path/gate check (so a 3.4.1 permission prompt can still be raised). */
const freeNavalDestinationAllowed = (
  G: ImperialElegyState,
  power: Power,
  unit: Unit,
  to: SpaceId,
): boolean => {
  if (foreignUnitIn(G, power, to, true)) return false;
  if (!isNavalBox(to)) {
    // A port is only a legal destination when friendly (12.3).
    if (!friendlySpace(G, to, power) && G.spaces[to]?.control !== null) return false;
    if (enemyFortIn(G, power, to)) return false;
  }
  // 5.5.4: a free naval movement cannot end over a port's capacity.
  return movementEndProblem(G, to, [unit]) === null;
};

/** Rule 12.3 naval-movement destinations, without the CP cost. */
const freeNavalDestinations = (G: ImperialElegyState, power: Power, unit: Unit): SpaceId[] => {
  const from = unit.space;
  if (!from) return [];
  const out: SpaceId[] = [];
  for (const to of Object.keys(G.spaces)) {
    if (to === from) continue;
    // Rule 12.3: the free demobilisation move follows the same NMP path (no CP is charged).
    if (!planNavalMove(G, power, from, to).ok) continue;
    if (!freeNavalDestinationAllowed(G, power, unit, to)) continue;
    out.push(to);
  }
  return out;
};

/** 3.4.1: otherwise legal free-naval destinations that only fail on the Dardanelles permission; choosing one raises the controller's decision, and a fully blocked unit stays selectable. */
const freeNavalDardanellesDestinations = (
  G: ImperialElegyState,
  power: Power,
  unit: Unit,
): SpaceId[] => {
  const from = unit.space;
  if (!from) return [];
  const out: SpaceId[] = [];
  for (const to of Object.keys(G.spaces).sort()) {
    if (to === from) continue;
    if (!freeNavalDestinationAllowed(G, power, unit, to)) continue;
    const route = planNavalMove(G, power, from, to, {ignoreDardanellesGate: true});
    if (!route.ok) continue;
    if (firstDardanellesPermissionCrossing(G, power, route.path) === null) continue;
    out.push(to);
  }
  return out;
};

interface DemobilizationCandidate {
  unitId: string;
  action: "redeploy" | "naval";
  destinations: SpaceId[];
}

const demobilizationCandidates = (
  G: ImperialElegyState,
  power: Power,
  moved: readonly string[],
): DemobilizationCandidate[] => {
  const ids = Object.keys(G.units)
    .filter((id) => {
      const unit = G.units[id];
      return unit.owner === power && unit.kind !== "reserveArmy" && Boolean(unit.space) && !moved.includes(id);
    })
    .sort((a, b) => a.localeCompare(b, "en", {numeric: true}));
  const out: DemobilizationCandidate[] = [];
  for (const id of ids) {
    const unit = G.units[id];
    const action: "redeploy" | "naval" = unit.naval === true ? "naval" : "redeploy";
    const destinations =
      action === "naval" ? freeNavalDestinations(G, power, unit) : freeRedeployDestinations(G, power, unit);
    if (destinations.length > 0) {
      out.push({unitId: id, action, destinations});
    } else if (action === "naval" && freeNavalDardanellesDestinations(G, power, unit).length > 0) {
      // 3.4.1: the only legal-looking move needs the controller's permission, so keep the unit selectable and ask when it is chosen.
      out.push({unitId: id, action, destinations: []});
    }
  }
  return out;
};

const demobilizationUnitLabel = (G: ImperialElegyState, unit: Unit, locale: "en" | "zh_CN" = "en"): string =>
  locale === "zh_CN"
    ? `${unitKindLabel(unit.kind, "zh_CN")}（${spaceLabel(unit.space ?? "", "zh_CN")}）`
    : `${unit.kind} in ${spaceLabel(unit.space ?? "", "en")}`;

/** Close the rule 17.0 chain and hand the action phase back. */
const finishDemobilizationFreeActions = (
  G: ImperialElegyState,
  ctx: Ctx,
  reason: "completed" | "declined" | "no-legal-action",
): string | void => {
  clearOwnPending(G);
  if (G.pending !== null) return undefined;
  log(G, undefined, "demobilizationFreeActionsFinished", {reason});
  // `demobilizeWar` already switched the phase; re-assert it for direct callers so the action phase is playable.
  if (G.phase !== "action") {
    G.phase = "action";
    eventsOf(ctx).setPhase("action");
  }
  return undefined;
};

/** Open the free-action chooser for one power, skipping powers with nothing to do. */
const openDemobilizationSelect = (
  G: ImperialElegyState,
  ctx: Ctx,
  current: DemobilizationQueueEntry,
  queue: DemobilizationQueueEntry[],
  moved: string[],
  warIndex: number,
): boolean => {
  const candidates = demobilizationCandidates(G, current.power, moved);
  if (candidates.length === 0) {
    log(G, current.power, "demobilizationFreeActionSkipped", {reason: "no-legal-action"});
    return advanceDemobilization(G, ctx, queue, warIndex);
  }
  const options: PendingDecision["options"] = candidates.map((candidate) => {
    const unit = G.units[candidate.unitId];
    return {
      id: `${candidate.action}:${candidate.unitId}`,
      label: `${candidate.action === "redeploy" ? "Free redeploy" : "Free naval move"}: ${demobilizationUnitLabel(G, unit)}`,
      labelZh: `${candidate.action === "redeploy" ? "免费重新部署" : "免费海军移动"}：${demobilizationUnitLabel(G, unit, "zh_CN")}`,
      data: {action: candidate.action, unitId: candidate.unitId},
    };
  });
  options.push({id: "done", label: "Done with free actions", labelZh: "结束免费行动"});
  const context: DemobilizationContext = {
    mode: "demobilization",
    stage: "select",
    queue,
    current,
    moved,
    warIndex,
  };
  clearOwnPending(G);
  openDecision(G, ctx, {
    kind: "demobilizationFreeAction",
    power: current.power,
    // 17.0: the free redeployment / naval action may move all eligible units.
    prompt: "Free demobilization actions: move any or all eligible units, then done",
    promptZh: "免费复员行动：移动任意或全部符合条件的单位，然后完成",
    promptArgs: {power: current.power, side: current.side, order: current.order, moved: moved.length},
    options,
    context: {...context},
    blocking: true,
  });
  return true;
};

/** Move to the next entitled power, or finish the chain. */
const advanceDemobilization = (
  G: ImperialElegyState,
  ctx: Ctx,
  queue: DemobilizationQueueEntry[],
  warIndex: number,
): boolean => {
  if (queue.length === 0) {
    finishDemobilizationFreeActions(G, ctx, "completed");
    return false;
  }
  const [next, ...rest] = queue;
  return openDemobilizationSelect(G, ctx, next, rest, [], warIndex);
};

/** Rule 17.0: prompt the entitled powers, winner side first, loser second. */
const beginDemobilizationFreeActions = (
  G: ImperialElegyState,
  ctx: Ctx,
  freeActions: readonly {power: Power; side: DemobilizationSide; order: 1 | 2}[],
): boolean => {
  if (resolveAutoVictory(G)) return false;
  const queue: DemobilizationQueueEntry[] = [];
  for (const entry of freeActions) {
    if (G.powers[entry.power]?.eliminated === true) {
      log(G, entry.power, "demobilizationFreeActionSkipped", {reason: "eliminated"});
      continue;
    }
    queue.push({power: entry.power, side: entry.side, order: entry.order});
  }
  if (queue.length === 0) return false;
  const [first, ...rest] = queue;
  return openDemobilizationSelect(G, ctx, first, rest, [], G.wars.length - 1);
};

/** Resolve a `demobilizationFreeAction` (unit picker) or its destination. */
const resolveDemobilizationFreeAction = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const data = demobilizationContext(pending);
  if (!data) return INVALID_MOVE;

  if (pending.kind === "movementDestination") {
    const unit = data.unitId ? G.units[data.unitId] : undefined;
    if (!unit || unit.owner !== pending.power || data.action === undefined) return INVALID_MOVE;
    const destinations =
      data.action === "naval"
        ? freeNavalDestinations(G, pending.power, unit)
        : freeRedeployDestinations(G, pending.power, unit);
    const chosenOption = pending.options.find((entry) => entry.id === optionId);
    if (chosenOption?.data?.requiresDardanelles === true) {
      // 3.4.1: ask the controller, then reopen the free-action chooser so the move can be repeated.
      const from = unit.space;
      if (!from) return INVALID_MOVE;
      const route = planNavalMove(G, pending.power, from, optionId as SpaceId, {ignoreDardanellesGate: true});
      if (!route.ok) return INVALID_MOVE;
      G.pending = null;
      if (!requestDardanellesPassage(G, ctx, pending.power, from, optionId as SpaceId, route.path, {
        resume: "demobilization",
        demobilization: data as unknown as Record<string, unknown>,
      })) {
        return INVALID_MOVE;
      }
      return undefined;
    }
    if (!destinations.includes(optionId)) return INVALID_MOVE;
    const from = unit.space;
    if (!from) return INVALID_MOVE;
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
    G.spaces[optionId].units.push(unit.id);
    unit.space = optionId;
    const war = G.wars[data.warIndex];
    if (war) {
      war.freeActions = war.freeActions ?? [];
      // 17.0 / 12.15: one free action moves all eligible units, so repeated unit moves accumulate into one record with one endpoint per unit.
      const last = war.freeActions[war.freeActions.length - 1];
      if (
        last !== undefined &&
        last.power === pending.power &&
        last.side === data.current.side &&
        last.action === data.action
      ) {
        last.unitIds.push(unit.id);
        last.moves = [...(last.moves ?? [{unitId: last.unitIds[0], from: last.from, to: last.to}]), {
          unitId: unit.id,
          from,
          to: optionId,
        }];
      } else {
        war.freeActions.push({
          power: pending.power,
          side: data.current.side,
          action: data.action,
          unitIds: [unit.id],
          from,
          to: optionId,
          moves: [{unitId: unit.id, from, to: optionId}],
        });
      }
    }
    log(G, pending.power, "demobilizationFreeAction", {
      action: data.action,
      units: unit.id,
      from,
      to: optionId,
    });
    G.pending = null;
    openDemobilizationSelect(G, ctx, data.current, data.queue, [...data.moved, unit.id], data.warIndex);
    return undefined;
  }

  if (optionId === "done") {
    G.pending = null;
    advanceDemobilization(G, ctx, data.queue, data.warIndex);
    return undefined;
  }

  const chosen = pending.options.find((entry) => entry.id === optionId);
  if (!chosen) return INVALID_MOVE;
  const unitId = typeof chosen.data?.unitId === "string" ? chosen.data.unitId : "";
  const action = chosen.data?.action === "naval" ? "naval" : "redeploy";
  const unit = G.units[unitId];
  if (!unit || unit.owner !== pending.power) return INVALID_MOVE;
  const destinations =
    action === "naval"
      ? freeNavalDestinations(G, pending.power, unit)
      : freeRedeployDestinations(G, pending.power, unit);
  G.pending = null;
  const gated = action === "naval" ? freeNavalDardanellesDestinations(G, pending.power, unit) : [];
  if (destinations.length === 0 && gated.length === 0) return INVALID_MOVE;
  openDecision(G, ctx, {
    kind: "movementDestination",
    power: pending.power,
    prompt: action === "naval" ? "Choose a free naval destination" : "Choose a free redeployment destination",
    promptZh: action === "naval" ? "选择免费海军移动的目的地" : "选择免费重新部署的目的地",
    promptArgs: {power: pending.power, action, unit: unitId},
    options: [
      ...destinations.map((space) => ({
        id: space,
        label: spaceLabel(space, "en"),
        labelZh: spaceLabel(space, "zh_CN"),
      })),
      // 3.4.1: a permission-blocked destination asks the Dardanelles controller first; no other free naval destination is hidden by it.
      ...gated.map((space) => ({
        id: space,
        label: `${spaceLabel(space, "en")} (needs Dardanelles permission)`,
        labelZh: `${spaceLabel(space, "zh_CN")}（需达达尼尔海峡通行许可）`,
        data: {requiresDardanelles: true},
      })),
    ],
    context: {...data, stage: "destination", action, unitId},
    blocking: true,
  });
  return undefined;
};

/** 23.0–23.5: the crisis decision and its follow-ups (bordering nation, Balkan choice, neutral's alliance via `resolveCrisisPending`); the roll is `engine/greatWar.ts#crisisRoll`. An International Conference resumes the inciting card (23.1), an outbreak ignores it. */
const resolveCrisisDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): void => {
  const context = pending.context ?? {};
  G.pending = null;
  const outcome =
    pending.kind === "crisis"
      ? crisisRoll(G, ctx, pending.power, String(context.inciting ?? ""))
      : resolveCrisisPending(G, ctx, pending, optionId);
  // 23.0/23.1: "the crisis roll happens as soon as the WTT reaches 5, and the rest of the inciting event is suspended until it resolves" for every outcome, not only `conference` (which silently dropped A100's Macedonia award). The tail rides on the crisis run and executes once the sequence ends.
  const resume = (context.resume as unknown as Effect[] | undefined) ?? [];
  const run = context.crisis as unknown as {resumeEffects?: Effect[]} | undefined;
  if (resume.length > 0 && run !== undefined) run.resumeEffects = resume;
  // 23.1: "if GW breaks out the rest of the text on the event is ignored", so the suspended tail is dropped.
  if (outcome === "outbreak") {
    if (G.pending === null) finalizePendingCard(G, ctx);
    return;
  }
  const tail = crisisResumeEffects(pending);
  // `G.pending` was narrowed above; read it back through the state to see what the crisis opened next.
  const stillPending = (G as ImperialElegyState).pending as PendingDecision | null;
  if (stillPending !== null) {
    // Still mid-sequence: hand the tail to the next pending's run.
    const next = stillPending.context?.crisis as unknown as {resumeEffects?: Effect[]} | undefined;
    if (next !== undefined && tail.length > 0) next.resumeEffects = tail;
    return;
  }
  // The tail may raise the WTT again; the `wtt` effect opens the next crisis on its own.
  if (tail.length > 0) resolveEffects(G, ctx, pending.power, tail, {});
  if (G.pending === null) finalizePendingCard(G, ctx);
};

/** 19.1: finish the interrupted naval movement after a won interception, relocating the surviving ships only — the action was already paid. "stop" leaves them where the battle left them. */
const resolveNavalContinuation = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const context = pending.context ?? {};
  const contact = typeof context.contact === "string" ? context.contact : "";
  const rawUnits = Array.isArray(context.unitIds)
    ? (context.unitIds as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const destinations = Array.isArray(context.destinations)
    ? (context.destinations as unknown[]).filter((id): id is SpaceId => typeof id === "string")
    : [];
  const allies = Array.isArray(context.allies)
    ? (context.allies as unknown[]).filter((id): id is Power => isPower(id))
    : [];
  if (isPower(context.ally) && !allies.includes(context.ally)) allies.push(context.ally);
  if (contact === "" || !G.spaces[contact]) return INVALID_MOVE;
  const units = rawUnits
    .map((id) => G.units[id])
    .filter((unit): unit is Unit =>
      Boolean(unit) && unit!.space === contact && unit!.steps > 0 &&
      (unit!.owner === pending.power || (isPower(unit!.owner) && allies.includes(unit!.owner))),
    );
  G.pending = null;
  G.navalContinuation = null;
  if (optionId === "stop" || units.length === 0) {
    log(G, pending.power, "navalContinuation", {
      from: contact,
      stopped: true,
      units: units.length,
    });
    return undefined;
  }
  if (!destinations.includes(optionId as SpaceId)) return INVALID_MOVE;
  const to = optionId as SpaceId;
  // Re-validate the pick against the live state: the route, the ally's own gates and the destination's stacking/capacity.
  // 32.1: the survivors' owners decide whether the South may be entered.
  const plan = planNavalMove(G, pending.power, contact, to, {owners: units.map((unit) => String(unit.owner))});
  if (!plan.ok) return INVALID_MOVE;
  if (allies.some((ally) => !planNavalMove(G, ally, contact, to).ok)) return INVALID_MOVE;
  if (movementEndProblem(G, to, units) !== null) return INVALID_MOVE;
  for (const unit of units) {
    G.spaces[contact].units = G.spaces[contact].units.filter((id) => id !== unit.id);
    if (!G.spaces[to].units.includes(unit.id)) G.spaces[to].units.push(unit.id);
    unit.space = to;
  }
  log(G, pending.power, "navalContinuation", {
    from: contact,
    to,
    units: units.length,
    path: plan.path.join(","),
  });
  return undefined;
};

/** 19.2: resolve the naval defender's avoid/fight choice; "fight" starts the battle, and a failed avoid starts it with the printed -1 modifier. */
const resolveNavalAvoid = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const context = pending.context ?? {};
  const attacker = isPower(context.attacker) ? context.attacker : null;
  const from = typeof context.from === "string" ? context.from : "";
  const to = typeof context.to === "string" ? context.to : "";
  const stored = Array.isArray(context.attackerUnits)
    ? (context.attackerUnits as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const attackerUnits = stored.length > 0
    ? stored
    : navalUnitsIn(G, to)
      .filter((unit) => unit.owner === attacker || (!isPower(unit.owner) && G.spaces[to]?.ally === attacker))
      .map((unit) => unit.id);
  // 19.5 footnote: the attacker's chosen adjacent box for a two-box port battle; recorded for audit/tests.
  const box = typeof context.box === "string" ? (context.box as SpaceId) : undefined;
  const battleOptions = {
    ...(attackerUnits.length > 0 ? {attackerUnits} : {}),
    ...(box === undefined ? {} : {portBox: box}),
  };
  if (attacker === null || from === "" || to === "") return INVALID_MOVE;
  const chosen = pending.options.find((entry) => entry.id === optionId);
  if (!chosen) return INVALID_MOVE;
  G.pending = null;
  if (optionId === "fight") {
    beginNavalBattle(G, ctx, attacker, from, to, battleOptions);
    return undefined;
  }
  const data = chosen.data ?? {};
  const destination = typeof data.space === "string" ? data.space : "";
  if (destination === "") return INVALID_MOVE;
  const ports = Array.isArray(data.ports)
    ? (data.ports as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  // 19.5 footnote: the attacker's chosen box alone supplies the port-count DRMs.
  const result = attemptNavalAvoidance(G, ctx, attacker, pending.power, to, {space: destination, ports}, box);
  if (result.success) {
    // 19.2: after a successful avoid the attacker cannot continue moving, so 19.1's continuation is cancelled.
    G.navalContinuation = null;
    // 15.1: an avoided start-of-maneuver battle still drains the queue.
    if (G.pending === null && G.battle === null) resolveNextNavalStartContact(G, ctx);
  }
  if (!result.success) {
    const battle = beginNavalBattle(G, ctx, attacker, from, to, battleOptions);
    if (battle !== null) {
      // 19.5: "Failure to avoid battle (only apply if an attempt was made): -1".
      recordBattleDrm(battle, "defender", -1, "failedAvoid", undefined, "rule");
      battle.notes.push("failedAvoid");
    }
  }
  return undefined;
};

/** 1870 — The Franco-Prussian War: before the prep phase of turn 3 FR may concede and skip the war; "yes" applies the six printed adjustments (`engine/scenarioSetup.ts#applyFrancoPrussianConcession`). */
const resolveFrancoPrussianConcession = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "concede" && optionId !== "fight") return INVALID_MOVE;
  G.pending = null;
  if (optionId === "concede") {
    applyFrancoPrussianConcession(G, ctx);
  } else {
    log(G, "FR", "francoPrussianFought", {});
  }
  continueSetupDecisions(G, ctx);
  return undefined;
};

/** The 1870/1880 printed National Goal deck edit: AU drops one of two goals. */
const resolveScenarioGoalChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (!resolveGoalChoice(G, pending.power, optionId)) return INVALID_MOVE;
  G.pending = null;
  continueSetupDecisions(G, ctx);
  return undefined;
};

/** Alternate GW build points (playbook p. 8 step 2): each build point raises industry or stability by one. */
const resolveGwBuildPoint = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "stability" && optionId !== "industry") return INVALID_MOVE;
  const power = pending.power;
  if (spendBuildPoint(G, power, optionId) === false) return INVALID_MOVE;
  G.pending = null;
  continueSetupDecisions(G, ctx);
  return undefined;
};

/** Alternate GW step 3 (playbook p. 8): claim one uncontrolled key for the current power. */
const resolveGwUncontrolledKey = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (!claimAltGwUncontrolledKey(G, pending.power, optionId)) return INVALID_MOVE;
  G.pending = null;
  continueSetupDecisions(G, ctx);
  return undefined;
};

/** Alternate GW step 5 (playbook p. 8): stage one secret unit location for this power. */
const resolveGwDeployUnit = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (!chooseAltGwDeploySpace(G, pending.power, optionId)) return INVALID_MOVE;
  G.pending = null;
  continueSetupDecisions(G, ctx);
  return undefined;
};

/** Walk the scenario's opening decisions in printed order (1870: the Franco-Prussian concession and the AU NG deck edit, then the alternate-GW steps 2-5), before the first prep phase can close. */
export const openSetupDecisions = (G: ImperialElegyState, ctx: Ctx): boolean => {
  // ------------------------------------------- opening "draw N, keep 1" NGs
  // 2.4 / 20.11: every player shuffles, draws three and keeps one; this runs before the 1870/1880 NG-deck edit so it sees the kept hand.
  for (const power of POWERS) {
    const raw = G.powers[power].flags.startingGoalChoices;
    if (typeof raw !== "string") continue;
    const candidates = raw.split(",").filter(Boolean);
    if (candidates.length === 0) {
      delete G.powers[power].flags.startingGoalChoices;
      continue;
    }
    openDecision(G, setupCtx(ctx), decision(
      "startingGoal",
      power,
      "Keep one starting National Goal; the others return to your NG deck.",
      candidates.map((id) => option(
        id,
        GOALS_BY_ID[id]?.title ?? id,
        undefined,
        false,
        GOALS_BY_ID[id]?.titleZh ?? id,
      )),
      undefined,
      undefined,
      "保留 1 张起始国家目标，其余返回国家目标牌堆",
    ));
    return true;
  }
  // ------------------------------------------------------------------ 1870 war
  if (hasFrancoPrussianWar(G) && G.persistent.francoPrussianConceded === undefined
      && G.flags.francoPrussianAsked !== true) {
    G.flags.francoPrussianAsked = true;
    openDecision(G, setupCtx(ctx), {
      ...decision(
        "francoPrussianConcession",
        "FR",
        "The Franco-Prussian War: concede defeat and skip the war, or fight it out?",
        [
          option("concede", "Concede: apply the printed setup adjustments", undefined, false, "认输：套用印刷调整"),
          option("fight", "Fight the Franco-Prussian War", undefined, false, "打普法战争"),
        ],
      ),
      // The prompt alone cannot say what conceding costs: print the six steps
      // the concession applies, in both languages, under the prompt.
      details: francoPrussianConcessionDetails("en"),
      detailsZh: francoPrussianConcessionDetails("zh_CN"),
    });
    return true;
  }
  // ------------------------------------------------- printed NG deck edits
  const goalChoices = pendingGoalChoice(G);
  for (const entry of goalChoices) {
    // The printed edit is a deck edit, so only a goal still in the deck can be removed; with neither candidate left it is a no-op.
    const removable = entry.candidates.filter((id) => G.powers[entry.power].goalDeck.includes(id));
    if (removable.length === 0) {
      delete G.flags[`goalChoice:${entry.power}`];
      continue;
    }
    if (removable.length === 1) {
      // "may remove" still gives the power the choice to keep it.
      openDecision(G, setupCtx(ctx), decision(
        "scenarioGoalChoice",
        entry.power,
        "Remove this National Goal from the deck, or keep both?",
        [
          option(removable[0], `Remove ${GOALS_BY_ID[removable[0]]?.title ?? removable[0]}`, undefined, false,
            `移除「${GOALS_BY_ID[removable[0]]?.titleZh ?? removable[0]}」`),
          option("keep", "Keep both National Goals", undefined, false, "保留两张国家目标"),
        ],
      ));
      return true;
    }
    openDecision(G, setupCtx(ctx), decision(
      "scenarioGoalChoice",
      entry.power,
      "Remove one of these National Goals from the deck, or keep both?",
      [
        ...removable.map((id) => option(
          id,
          `Remove ${GOALS_BY_ID[id]?.title ?? id}`,
          undefined,
          false,
          `移除「${GOALS_BY_ID[id]?.titleZh ?? id}」`,
        )),
        option("keep", "Keep both National Goals", undefined, false, "保留两张国家目标"),
      ],
    ));
    return true;
  }
  // ------------------------------------------ alternate GW steps 2-5
  if (openGwBuildPointDecision(G, setupCtx(ctx))) return true;
  if (openAltGwSetupDecision(G, setupCtx(ctx))) return true;
  return false;
};

/** Setup decisions run from the prep phase, where `setActivePlayers` is legal. */
const setupCtx = (ctx: Ctx): Ctx => ctx;

/** Resume the opening decision sequence, then fall through: a campaign scenario to its prep phase, an alternate-GW scenario to the Great War turn once the last build point is spent (`onBegin` leaves the turn un-begun while a decision is open). */
const continueSetupDecisions = (G: ImperialElegyState, ctx: Ctx): void => {
  if (openSetupDecisions(G, ctx)) return;
  if (G.flags.gwSetupPending === true) {
    delete G.flags.gwSetupPending;
    G.flags.setupDecisionsDone = true;
    if (G.phase === "gwPlanning") beginGwTurn(G, ctx);
  }
};

/** 33.1 Blood and Iron!: in the end phase of turn 1 Prussia may search its NG deck for Unification!, playing it faceup; choosing selects NG-08 directly and the other powers still draw normally. */
const resolveBloodAndIron = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "search" && optionId !== "draw") return INVALID_MOVE;
  const progress = G.endPhase;
  if (!progress) return INVALID_MOVE;
  const p = G.powers.GE;
  if (optionId === "search") {
    if (!p.goalDeck.includes(GE_UNIFICATION_GOAL)) return INVALID_MOVE;
    p.goalDeck = p.goalDeck.filter((id) => id !== GE_UNIFICATION_GOAL);
    if (!p.goals.includes(GE_UNIFICATION_GOAL)) p.goals.push(GE_UNIFICATION_GOAL);
    delete p.flags.ngChoices;
    markGoalRevealed(G, GE_UNIFICATION_GOAL);
    log(G, "GE", "bloodAndIron", {goal: GE_UNIFICATION_GOAL});
  } else {
    p.goalDeck = shuffle(ctx, p.goalDeck);
    const drawn = p.goalDeck.splice(0, ngDrawCount(G, "GE"));
    p.flags.ngChoices = drawn.join(",");
  }
  G.pending = null;
  // The draw step resumes after GE so the other five powers draw exactly once.
  progress.ngDraw = {index: POWERS.indexOf("GE") + 1};
  continueEndPhase(G, ctx);
  return undefined;
};

/** 33.3 Napoleon's Legacy: resolve the reveal choice and finish the declaration. */
const resolveNapoleonsLegacy = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  if (optionId !== "reveal" && optionId !== "decline") return INVALID_MOVE;
  const target = pending.context?.target;
  const rawMinor = pending.context?.minor;
  const minorName = typeof rawMinor === "string" && rawMinor.length > 0 ? rawMinor : null;
  const aim = pending.context?.aim;
  const rawObjectives = pending.context?.objectives;
  const cp = Number(pending.context?.cp);
  if (aim !== "liberation" && aim !== "unification" && aim !== "conquest") return INVALID_MOVE;
  if (!Array.isArray(rawObjectives)) return INVALID_MOVE;
  if (rawObjectives.some((id) => typeof id !== "string")) return INVALID_MOVE;
  if (!Number.isFinite(cp)) return INVALID_MOVE;
  const objectives = rawObjectives as SpaceId[];
  // Re-check the live board: a pending decision blocked every other action while the declaration choice was open.
  if (G.war !== null || G.phase !== "action") return INVALID_MOVE;
  // A home-card declaration keeps its printed aim/target/objective rules across the decision (Aux Armes is the FR case).
  const declarationCard = isCardId(G.flags.declarationCard) ? G.flags.declarationCard : null;
  const policy = declarationCard !== null ? warDeclarationPolicy(declarationCard) : null;
  if (policy !== null && !policy.aims.includes(aim)) return INVALID_MOVE;
  const aimRules = {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
  };
  // 14.1: the second target crossed the decision on the public flags and may be a non-player.
  const secondTarget = typeof G.flags.declarationSecond === "string"
    ? warTargetFromKey(G.flags.declarationSecond)
    : null;
  const coTargets: WarTarget[] = secondTarget === null ? [] : [secondTarget];
  let discount = 0;
  if (optionId === "reveal") {
    markGoalRevealed(G, NAPOLEONS_LEGACY_GOAL);
    log(G, "FR", "napoleonsLegacyRevealed", {discount: 2});
    discount = 2;
  }
  if (minorName !== null) {
    // Rule 13.4: re-resolve the minor so a truce signed or a marker removed while the choice was open is honoured.
    const minor = minorWarInfo(G, "FR", minorName);
    if (!minor.ok) return INVALID_MOVE;
    if (!validateWarAim(G, "FR", minorWarDefender(minor), aim, objectives, aimRules).ok) return INVALID_MOVE;
    G.pending = null;
    // 13.4.1 / 13.4.2: the abandonment choice or the aid search runs next, as for a non-card declaration.
    return beginMinorWarDeclaration(G, ctx, "FR", minor, aim, objectives, cp, discount, coTargets);
  }
  if (!isPower(target)) return INVALID_MOVE;
  let secondDefenderForAim: PowerOrMinor | null = null;
  if (secondTarget !== null) {
    if (warTargetKey(secondTarget) === target || isPower(secondTarget) && hasTruce(G, "FR", secondTarget)) {
      return INVALID_MOVE;
    }
    if (isPower(secondTarget)) {
      if (!warDeclarationTargetLegal(
        G,
        declarationCard === null ? null : {card: declarationCard, cp, aim: null},
        secondTarget,
      )) return INVALID_MOVE;
      secondDefenderForAim = secondTarget;
    } else {
      const info = minorWarInfo(G, "FR", secondTarget.minor);
      if (!info.ok) return INVALID_MOVE;
      secondDefenderForAim = minorWarDefender(info);
      if (!warDeclarationTargetLegal(
        G,
        declarationCard === null ? null : {card: declarationCard, cp, aim: null},
        secondDefenderForAim,
      )) return INVALID_MOVE;
    }
  }
  if (!validateWarAim(G, "FR", target, aim, objectives, {
    ...aimRules,
    ...(secondDefenderForAim !== null ? {defenders: [target, secondDefenderForAim]} : {}),
  }).ok) return INVALID_MOVE;
  G.pending = null;
  return finalizeWarDeclaration(G, ctx, "FR", target, aim, objectives, cp, discount, null, coTargets);
};

/** 3.4.2: Denmark's controller allows or denies the strait crossing; a grant holds for the rest of the turn for that requester. */
const resolveDenmarkPassage = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  granted: boolean,
): string | void => {
  const context = pending.context ?? {};
  const requesting = isPower(context.requesting) ? context.requesting : null;
  if (requesting === null) return INVALID_MOVE;
  G.pending = null;
  if (granted) {
    const record = {
      requesting,
      granting: pending.power,
      turn: G.turn,
      ...(G.gw?.active ? {gwTurn: G.gw.turn} : {}),
    };
    const others = (Array.isArray(G.denmarkPassages) ? G.denmarkPassages : []).filter(
      (entry) => !(entry.requesting === requesting && entry.turn === G.turn),
    );
    G.denmarkPassages = [...others, record];
  }
  log(G, pending.power, "denmarkPassage", {requesting, granted});
  return undefined;
};

/** 3.4.1: the Dardanelles controller grants or refuses one passage, typed on `G.dardanellesPassage` for the rest of the turn; either answer spends no CP, so the mover's naval move is a fresh action. */
const resolveDardanellesPassage = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  granted: boolean,
): string | void => {
  const context = pending.context ?? {};
  const requesting = isPower(context.requesting) ? context.requesting : null;
  const from = typeof context.from === "string" ? context.from : "";
  const to = typeof context.to === "string" ? context.to : "";
  if (requesting === null) return INVALID_MOVE;
  G.pending = null;
  if (granted) {
    const record = {
      requesting,
      granting: pending.power,
      turn: G.turn,
      ...(G.gw?.active ? {gwTurn: G.gw.turn} : {}),
    };
    G.dardanellesPassage = record;
    const others = (Array.isArray(G.dardanellesPassages) ? G.dardanellesPassages : []).filter(
      (entry) => !(entry.requesting === requesting && entry.turn === G.turn),
    );
    G.dardanellesPassages = [...others, record];
  }
  log(G, pending.power, "dardanellesPassage", {requesting, from, to, granted});
  // A free naval move (17.0 demobilisation) was interrupted; reopen its chooser.
  if (context.resume === "demobilization" && context.demobilization) {
    const data = context.demobilization as unknown as DemobilizationContext;
    if (data && data.mode === "demobilization" && data.current) {
      openDemobilizationSelect(
        G,
        ctx,
        data.current,
        Array.isArray(data.queue) ? data.queue : [],
        Array.isArray(data.moved) ? data.moved : [],
        Number(data.warIndex) || 0,
      );
    }
  }
  return undefined;
};

/** 15.3: after a live retreat, reconcile the battle space and every possible retreat destination (the helper is idempotent). */
const reconcileRetreatOccupation = (
  G: ImperialElegyState,
  battleSpace: SpaceId | null,
  pending: PendingDecision,
): void => {
  const spaces = new Set<SpaceId>();
  if (battleSpace !== null) spaces.add(battleSpace);
  const destinations = pending.context?.destinations;
  if (Array.isArray(destinations)) {
    for (const space of destinations) if (typeof space === "string") spaces.add(space);
  }
  const unitDestinations = pending.context?.unitDestinations;
  if (unitDestinations !== null && typeof unitDestinations === "object") {
    for (const value of Object.values(unitDestinations as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      for (const space of value) if (typeof space === "string") spaces.add(space);
    }
  }
  for (const space of [...spaces].sort()) recordOccupation(G, space);
};

/** 15.3: reconcile the spaces a decisive follow-up move touched. */
const reconcileFollowUpOccupation = (G: ImperialElegyState, optionId: string): void => {
  // 15.3: the origin keeps its occupation marker after the units leave, so only the destination needs reconciling.
  if (optionId.startsWith("move:")) {
    const to = optionId.slice("move:".length);
    if (to !== "" && G.spaces[to]) recordOccupation(G, to);
  }
};

/** 33.3 Cultural Symbol: a battle ending with an enemy in Paris costs France a City of Light point; `combat.ts` stamps `occupiedBy`, so this layer settles the characteristic after every resolved decision. */
const settleBattleCharacteristics = (G: ImperialElegyState): void => {
  settleCulturalSymbolLoss(G);
};

/** 33.4 during 29.0 winter: once AU's side-effect choice closes (with no suspended stage beneath it), finish the winter's colonial/neutral sequence or close winter. */
const continueGwWinterAfterAuUnstable = (G: ImperialElegyState, ctx: Ctx): void => {
  if (G.pending !== null || G.phase !== "gwWinter" || !G.gw?.active || !G.gw.winter) return;
  const res = resolveGwWinter(G, ctx);
  const phaseAfter = G.phase as GamePhase;
  if (res.ok && !res.ended && phaseAfter === "gwPlanning") {
    eventsOf(ctx).setPhase("gwPlanning");
  }
};

export const resolvePending = (G: ImperialElegyState, ctx: Ctx, optionId: string): string | void => {
  const result = resolvePendingDecision(G, ctx, optionId);
  if (result === undefined) {
    settleBattleCharacteristics(G);
    // A094: Boxer eliminations inside a battle displace once no battle or pending choice is open.
    if (G.pending === null && G.battle === null) sweepBoxerDisplacement(G);
    // 30.2: a decision may be the tail of a battle that eliminated a declared non-player's last troops.
    if (G.gw?.active) resolveGwNonPlayerEliminations(G, ctx);
    repairPeacetimeSupply(G);
    // 15.1: a start-of-maneuver battle parked behind an upkeep decision resumes now; 19.11's deferred displacement battles drain first.
    if (G.pending === null && G.battle === null) resolveDeferredNavalWork(G, ctx);
    // 9.1.4: a mandatory event discarded during a suspended side effect (e.g. AU's
    // 33.4 prompt over a settlement decision) triggers once the stack closes.
    if (G.pending === null && G.battle === null) drainMandatoryDiscardQueue(G, ctx);
    // 9.1.3 (reserved responses): a reservation held back by the decision now fires.
    if (G.pending === null && G.battle === null) fireReservedResponses(G, ctx);
  }
  return result;
};

/** 5.6.3: after any resolution that can move control markers, re-check every peacetime army's LoC, so a cut-off army displaces now; the upkeep path is idempotent. */
const repairPeacetimeSupply = (G: ImperialElegyState): void => {
  if (G.war !== null || G.gw?.active) return;
  for (const power of POWERS) {
    if (G.powers[power]?.eliminated) continue;
    repairBrokenLinesOfCommunication(G, power);
  }
};

const resolvePendingDecision = (G: ImperialElegyState, ctx: Ctx, optionId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const pending = G.pending;
  if (!pending) return INVALID_MOVE;
  if (playerID !== seatOf(pending.power)) return INVALID_MOVE;
  const opt = pending.options.find((o) => o.id === optionId);
  if (!opt) return INVALID_MOVE;
  const context = pending.context ?? {};
  if (pending.kind === "warPeace") {
    if (optionId !== "accept" && optionId !== "decline") return INVALID_MOVE;
    return resolveWarPeaceAnswer(G, ctx, pending, optionId === "accept");
  }
  if (pending.kind === "eventTargetPower" && context.special === "balanceOfPowerDraw") {
    return resolvePostWarDrawChoice(G, ctx, pending, optionId);
  }
  if (pending.kind === "confirm" && context.special === "attackerSurrender") {
    if (optionId !== "accept" && optionId !== "refuse") return INVALID_MOVE;
    return resolveAttackerSurrender(G, ctx, pending, optionId === "accept");
  }
  if (pending.kind === "movementDestination" && context.special === "endPhaseNavalReturn") {
    return resolveNavalReturnChoice(G, ctx, pending, optionId);
  }
  if (pending.kind === "movementDestination" && context.special === "knockoutDisplacement") {
    const record = G.war?.knockedOut?.find((entry) => entry.power === context.power && entry.needsDisplacement);
    if (!record || pending.power !== (record.captor ?? record.occupier) || !G.spaces[optionId] ||
        isNavalBox(optionId) || armyBarredFromNavalBase(optionId, "army")) return INVALID_MOVE;
    displaceKnockedOutArmies(G, record, optionId);
    G.pending = null;
    if (context.settle) return resolveWar(G, ctx, context.treatyChoices as TreatyChoice[] | undefined);
    openKnockoutDisplacement(G, ctx);
    return undefined;
  }
  if (pending.kind === "italianInternalWar") {
    // 22.1.3: the active player chose Sardinia-Piedmont or the Two Sicilies.
    if (!ITALIAN_INTERNAL_WAR_POWERS.includes(optionId as (typeof ITALIAN_INTERNAL_WAR_POWERS)[number])) {
      return INVALID_MOVE;
    }
    G.pending = null;
    applyInternalItalianWar(G, optionId);
    // 22.1.3: roll unification if the chosen minor now controls 3+ Italian keys.
    checkItalianUnification(G, ctx, pending.power);
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italianPetition") {
    // 22.1.2: remove the chosen allied minor's marker and place the +1 box marker.
    const choice = pending.options.find((entry) => entry.id === optionId)?.data as
      | {minor: (typeof ITALIAN_INTERNAL_WAR_POWERS)[number]; player: Power}
      | undefined;
    if (!choice || !applyItalianPetition(G, choice)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italianNationalistWave") {
    // 22.1.4: choose the minor, then its two keys, then roll unification.
    if (!resolveItalianNationalistWaveChoice(G, ctx, pending, optionId)) return INVALID_MOVE;
    if (G.pending === null) finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyDominatorDrm") {
    // 22.1: the Italy Flashpoint dominator answers the optional -2 DRM and the
    // Minor Power Table roll resumes with the chosen DRM.
    if (!resolveItalyDominatorDrmChoice(G, ctx, pending, optionId)) return INVALID_MOVE;
    if (G.pending === null) finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyNavalBase") {
    // 22.3.1 result 3–4: the active player chose the free naval base.
    if (!resolveItalyNavalBase(G, pending, optionId)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyOttomanWar") {
    // 22.3.1 result 7+: the active player chose Tunisia or Libya.
    if (!resolveItalyOttomanTerritoryChoice(G, pending, optionId)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "francoPrussianConcession") {
    return resolveFrancoPrussianConcession(G, ctx, pending, optionId);
  }
  if (pending.kind === "startingGoal") {
    if (!resolveStartingGoal(G, pending.power, optionId)) return INVALID_MOVE;
    G.pending = null;
    continueSetupDecisions(G, ctx);
    return undefined;
  }
  if (pending.kind === "scenarioGoalChoice") {
    return resolveScenarioGoalChoice(G, ctx, pending, optionId);
  }
  if (pending.kind === "gwBuildPoint") {
    return resolveGwBuildPoint(G, ctx, pending, optionId);
  }
  if (pending.kind === "gwUncontrolledKey") {
    return resolveGwUncontrolledKey(G, ctx, pending, optionId);
  }
  if (pending.kind === "gwDeployUnit") {
    return resolveGwDeployUnit(G, ctx, pending, optionId);
  }
  if (pending.kind === "bloodAndIron") {
    return resolveBloodAndIron(G, ctx, pending, optionId);
  }
  if (pending.kind === "germanConfederation") {
    return resolveGermanConfederation(G, ctx, pending, optionId);
  }
  if (pending.kind === "gwDraft") {
    // 27.5.2: the second drafted reduced army's controlled home key.
    return resolveGwDraftSecond(G, ctx, pending, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "napoleonsLegacy") {
    return resolveNapoleonsLegacy(G, ctx, pending, optionId);
  }
  if (pending.kind === "metternich") {
    return resolveMetternichChoice(G, ctx, pending, optionId);
  }
  if (pending.kind === "allianceTie" && pending.context?.special === "allianceResolution") {
    // 8.6: the action-phase event's tie is the same printed choice as 20.9.
    const roll = pending.context?.roll as AllianceResolutionRoll | undefined;
    if (roll === undefined || !roll.tied.includes(optionId as AllianceDirection)) return INVALID_MOVE;
    G.pending = null;
    // A later power may tie as well; that opens a new allianceTie decision.
    resolveAllianceResolutionTie(G, ctx, pending, optionId);
    // The card is only discarded once the chain has no further decision open.
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (
    pending.kind === "militarism" ||
    pending.kind === "manpowerExcess" ||
    pending.kind === "allianceTie" ||
    pending.kind === "qingPenalty" ||
    pending.kind === "thirdRepublicCp"
  ) {
    // 20.1 / 20.5 / 20.9 / 20.12: record the choice and resume the printed end-phase order.
    return resolveEndPhasePending(G, ctx, pending, optionId);
  }
  if (pending.kind === "whitePeaceOrder") {
    return resolveWhitePeaceOrder(G, ctx, pending, optionId);
  }
  if (pending.kind === "treatyOption" || pending.kind === "treatySpace") {
    return resolveWarTreatyPending(G, ctx, pending, optionId);
  }
  if (pending.kind === "minorAbandon") {
    return resolveMinorAbandon(G, ctx, pending, optionId);
  }
  if (pending.kind === "minorAid") {
    return resolveMinorAid(G, ctx, pending, optionId);
  }
  if (pending.kind === "warAllyConsent") {
    if (optionId === "refuse") return resolveWarAllyConsent(G, ctx, pending, false);
    // Rule 8.2's both-neutral Status Quo invitation offers one accept option
    // per legal alliance box (`accept:te` / `accept:ta`).
    const chosenAccept = pending.options.find((entry) => entry.id === optionId);
    if (!chosenAccept || !optionId.startsWith("accept")) return INVALID_MOVE;
    const side = chosenAccept.data?.allianceSide;
    const allianceSide: AllianceSide | undefined = side === "te" || side === "ta" ? side : undefined;
    const selectedCard = chosenAccept.data?.cardId;
    const selectedCardId = isCardId(selectedCard) ? selectedCard : undefined;
    return resolveWarAllyConsent(G, ctx, pending, true, allianceSide, selectedCardId);
  }
  if (pending.kind === "balanceOfPower") {
    if (optionId !== "accept" && optionId !== "decline") return INVALID_MOVE;
    return resolveBalanceOfPower(G, ctx, pending, optionId === "accept");
  }
  if (pending.kind === "demobilizationFreeAction" || pending.kind === "movementDestination") {
    return resolveDemobilizationFreeAction(G, ctx, pending, optionId);
  }
  if (pending.kind === "impulseLoss") {
    // 5.5.3 / 5.6.2: the owning player chooses which unit takes the step loss.
    G.pending = null;
    resolveImpulseLoss(G, ctx, pending, optionId);
    return undefined;
  }
  if (pending.kind === "auUnstable") {
    // 33.4: AU chooses between discarding a random card and the -1 marker.
    if (!resolveAuUnstableChoice(G, ctx, pending, optionId)) return INVALID_MOVE;
    continueGwWinterAfterAuUnstable(G, ctx);
    // A 20.8 independence stability loss suspends the rest of the end phase.
    continueEndPhase(G, ctx);
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "navalInterception") {
    return resolveNavalInterception(G, ctx, pending, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "navalPortBox") {
    return resolveNavalPortBox(G, ctx, pending, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "navalAvoid") {
    return resolveNavalAvoid(G, ctx, pending, optionId);
  }
  if (pending.kind === "navalContinuation") {
    return resolveNavalContinuation(G, ctx, pending, optionId);
  }
  if (pending.kind === "navalPortContinuation") {
    return resolveNavalPortContinuation(G, ctx, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "mineRetreat") {
    return resolveMineRetreat(G, ctx, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "combatRetreat") {
    const battleSpace = G.battle?.to ?? null;
    if (!resolveCombatRetreat(G, ctx, optionId)) return INVALID_MOVE;
    reconcileRetreatOccupation(G, battleSpace, pending);
    return undefined;
  }
  if (pending.kind === "combatAdvance") {
    return resolveCombatAdvance(G, ctx, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "dardanellesPassage") {
    if (optionId !== "grant" && optionId !== "refuse") return INVALID_MOVE;
    return resolveDardanellesPassage(G, ctx, pending, optionId === "grant");
  }
  if (pending.kind === "denmarkPassage") {
    if (optionId !== "grant" && optionId !== "refuse") return INVALID_MOVE;
    return resolveDenmarkPassage(G, ctx, pending, optionId === "grant");
  }
  if (pending.kind === "combatSupport") {
    G.pending = null;
    chooseSupport(G, ctx, optionId);
    return undefined;
  }
  if (pending.kind === "combatLosses") {
    chooseLossMove(G, ctx, optionId);
    return undefined;
  }
  if (pending.kind === "combatElite") {
    const commit = optionId === "commit" || optionId.startsWith("unit:");
    if (!commit && optionId !== "decline") return INVALID_MOVE;
    const side = (pending.context?.eliteSide as "attacker" | "defender" | undefined)
      ?? (pending.context?.side as "attacker" | "defender" | undefined)
      ?? "attacker";
    // Clear the wrapper first, matching `combatSupport`: a stale pending would otherwise block every later decision.
    G.pending = null;
    resolveEliteBonus(G, ctx, side, commit, optionId.startsWith("unit:") ? optionId.slice("unit:".length) : undefined);
    return undefined;
  }
  if (pending.kind === "hydraulicRecoil") {
    if (optionId !== "apply" && optionId !== "decline") return INVALID_MOVE;
    return resolveHydraulicRecoil(G, ctx, optionId === "apply");
  }
  if (pending.kind === "combatDiscard") {
    if (resolveCombatDiscard(G, ctx, optionId)) return undefined;
    return INVALID_MOVE;
  }
  if (pending.kind === "decisiveBattle") {
    if (!resolveDecisiveFollowUp(G, ctx, optionId)) return INVALID_MOVE;
    reconcileFollowUpOccupation(G, optionId);
    return undefined;
  }
  if (pending.kind === "combatCard") {
    if (optionId.startsWith("card:")) {
      playCombatCard(G, ctx, optionId.slice(5));
    } else {
      G.pending = null;
      afterCombatCardWindow(G, ctx);
    }
    maybeOpenDecisiveFollowUp(G, ctx);
    return undefined;
  }
  if (pending.kind === "crisis" || pending.kind === "crisisIncident" || pending.kind === "crisisAlliance") {
    resolveCrisisDecision(G, ctx, pending, optionId);
    return undefined;
  }
  if (
    pending.kind === "outbreakGoal" ||
    pending.kind === "nationalWillBoost" ||
    pending.kind === "nationalWillEcHost"
  ) {
    // 25.5–25.6.1: the Outbreak Step's printed choices run through a serializable run on the pending; the suspended inciting card is finalized at the run's tail (25.1 already discarded every action card).
    const outcome = resolveOutbreakPending(G, ctx, pending, optionId);
    if (outcome === "invalid") return INVALID_MOVE;
    if (outcome === "done") finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "gwBonusImpulse") {
    const result = resolveGwBonusImpulse(G, ctx, pending, optionId);
    if (!result.ok) return INVALID_MOVE;
    if (result.kind === "end") {
      G.phase = "gwWinter";
      eventsOf(ctx).setPhase("gwWinter");
    }
    return undefined;
  }
  if (
    pending.kind === "gwNeutralEntry" ||
    pending.kind === "gwNeutralAction" ||
    pending.kind === "gwNeutralUnit" ||
    pending.kind === "gwNeutralDestination" ||
    pending.kind === "gwNeutralDeploy"
  ) {
    // 29.3: the engine owns the neutral-entry sequence and its follow-ups.
    return resolveGwNeutralOption(G, ctx, pending, optionId) ? undefined : INVALID_MOVE;
  }
  if (
    pending.kind === "gwColonialLoss" ||
    pending.kind === "gwColonialTransfer" ||
    pending.kind === "gwColonialBonusCp"
  ) {
    // 29.2 / 29.2.1: the losing alliance's loss / winning alliance's transfer
    // and bonus-CP choices.
    return resolveGwColonialChoice(G, ctx, pending, optionId) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwNonPlayerJoin") {
    // 32.4: a neutral player may join the opposing alliance (or stay out).
    const context = pending.context ?? {};
    const target = typeof context.target === "string" ? context.target : "";
    const side = context.side === "te" || context.side === "ta" ? context.side : null;
    if (side === null || (optionId !== "join" && optionId !== "stay")) return INVALID_MOVE;
    const queue = Array.isArray(context.queue)
      ? (context.queue as unknown[]).filter((entry): entry is Power => typeof entry === "string")
      : [];
    G.pending = null;
    if (optionId === "join") {
      // 32.4's immediate join is not the 29.3 winter chit shift, so its alliance-size
      // balance clause does not apply (8.4's three-player cap still does).
      const joined = joinNeutralAlliance(G, ctx, pending.power, side, {declaration: true});
      if (joined) {
        log(G, pending.power, "gwNonPlayerJoin", {target, side});
      } else {
        log(G, pending.power, "gwNonPlayerJoinBlocked", {target, side, reason: "illegalAlliance"});
      }
    } else {
      log(G, pending.power, "gwNonPlayerStayOut", {target, side});
    }
    if (queue.length > 0) openGwNonPlayerJoinDecision(G, ctx, target, side, queue);
    return undefined;
  }
  // Card decisions.
  G.pending = null;
  resolveCardDecision(G, ctx, pending, optionId, opt.data ?? {});
  finalizePendingCard(G, ctx);
  return undefined;
};

export const declinePending = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const result = declinePendingDecision(G, ctx);
  if (result === undefined) {
    settleBattleCharacteristics(G);
    // 15.1: an upkeep decision declined at the start of the maneuver step also lets queued start-of-maneuver battles continue (19.11's drain first).
    if (G.pending === null && G.battle === null) resolveDeferredNavalWork(G, ctx);
    // 9.1.4: see `resolvePending`; declining AU's prompt with discard has the same queue.
    if (G.pending === null && G.battle === null) drainMandatoryDiscardQueue(G, ctx);
    // 9.1.3 (reserved responses): a reservation held back by the declined decision now fires.
    if (G.pending === null && G.battle === null) fireReservedResponses(G, ctx);
  }
  return result;
};

const declinePendingDecision = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const pending = G.pending;
  if (!pending || playerID !== seatOf(pending.power)) return INVALID_MOVE;
  if (pending.kind === "movementDestination" && pending.context?.special === "knockoutDisplacement") return INVALID_MOVE;
  // 16.1.4/16.1.5: declining a peace proposal keeps the war going.
  if (pending.kind === "warPeace") return resolveWarPeaceAnswer(G, ctx, pending, false);
  // 25.5–25.6.1: the Outbreak Step's choices are mandatory (the panel hides decline), so an unattended decline takes the first legal option.
  if (
    pending.kind === "outbreakGoal" ||
    pending.kind === "nationalWillBoost" ||
    pending.kind === "nationalWillEcHost"
  ) {
    const first = pending.options[0];
    return first ? resolvePending(G, ctx, first.id) : INVALID_MOVE;
  }
  // The alternate-GW setup steps are mandatory; an unattended seat takes the first legal option.
  if (
    pending.kind === "gwBuildPoint" ||
    pending.kind === "gwUncontrolledKey" ||
    pending.kind === "gwDeployUnit"
  ) {
    const first = pending.options[0];
    return first ? resolvePending(G, ctx, first.id) : INVALID_MOVE;
  }
  if (pending.kind === "gwBonusImpulse") return resolvePending(G, ctx, "skip");
  if (pending.kind === "movementDestination" && pending.context?.special === "endPhaseNavalReturn") {
    const first = pending.options[0];
    return first ? resolveNavalReturnChoice(G, ctx, pending, first.id) : INVALID_MOVE;
  }
  if (pending.kind === "confirm" && pending.context?.special === "attackerSurrender") {
    return resolveAttackerSurrender(G, ctx, pending, false);
  }
  if (pending.kind === "eventTargetPower" && pending.context?.special === "balanceOfPowerDraw") {
    // A required choice stays open instead of silently awarding a different ally.
    return INVALID_MOVE;
  }
  // These decisions have an explicit "done"/cost choice; never auto-pick one.
  if (pending.kind === "combatDiscard") return INVALID_MOVE;
  if (pending.kind === "impulseLoss") return INVALID_MOVE;
  // 32.4's neutral-player option is genuinely optional; declining stays out.
  if (pending.kind === "gwNonPlayerJoin") return resolvePending(G, ctx, "stay");
  // 19.2 always offers "fight", so declining an avoid decision cannot deadlock.
  if (pending.kind === "navalAvoid") return resolveNavalAvoid(G, ctx, pending, "fight");
  // 33.1 Blood and Iron!: declining searches nothing and draws NGs normally.
  if (pending.kind === "bloodAndIron") return resolveBloodAndIron(G, ctx, pending, "draw");
  // 33.1 German Confederation is optional: declining ends the settlement.
  if (pending.kind === "germanConfederation") {
    return resolveGermanConfederation(G, ctx, pending, "decline");
  }
  // 33.3 Napoleon's Legacy is optional: declining declares without the reveal.
  if (pending.kind === "napoleonsLegacy") {
    return resolveNapoleonsLegacy(G, ctx, pending, "decline");
  }
  // 33.4 Metternich's Legacy has no "skip": an unattended AU takes the first eligible candidate.
  if (pending.kind === "metternich") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    return resolveMetternichChoice(G, ctx, pending, first.id);
  }
  // 19.1: declining the interception window means "do not intercept"; it advances to the next port/power or to avoidance.
  if (pending.kind === "navalInterception") {
    const skip = pending.options.find((o) => o.id === "skip");
    if (!skip) return INVALID_MOVE;
    return resolveNavalInterception(G, ctx, pending, skip.id) ? undefined : INVALID_MOVE;
  }
  // 19.5 footnote: a decline keeps the first adjacent box (deterministic).
  if (pending.kind === "navalPortBox") {
    const first = pending.options.find((o) => o.id.startsWith("box:"));
    if (!first) return INVALID_MOVE;
    return resolveNavalPortBox(G, ctx, pending, first.id) ? undefined : INVALID_MOVE;
  }
  // 19.1: declining to finish the movement keeps the ships where the battle left them.
  if (pending.kind === "navalContinuation") {
    const stop = pending.options.find((o) => o.id === "stop");
    if (!stop) return INVALID_MOVE;
    return resolveNavalContinuation(G, ctx, pending, stop.id);
  }
  // 19.8: declining the optional port move keeps the winning fleet at sea.
  if (pending.kind === "navalPortContinuation") {
    const stay = pending.options.find((o) => o.id === "stay");
    if (!stay) return INVALID_MOVE;
    return resolveNavalPortContinuation(G, ctx, stay.id) ? undefined : INVALID_MOVE;
  }
  // 19.4: an unattended attacker takes every mine hit rather than silently retreating.
  if (pending.kind === "mineRetreat") {
    const takeAll = pending.options.find((o) => o.id === "continue");
    if (!takeAll) return INVALID_MOVE;
    return resolveMineRetreat(G, ctx, takeAll.id) ? undefined : INVALID_MOVE;
  }
  // 18.7.1: the advance choice is mandatory; the generic fallback advances the first eligible unit.
  if (pending.kind === "combatAdvance") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    return resolveCombatAdvance(G, ctx, first.id) ? undefined : INVALID_MOVE;
  }
  // 28.1.1: retreat is mandatory, so a decline uses the first legal space.
  if (pending.kind === "combatRetreat") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    const battleSpace = G.battle?.to ?? null;
    if (!resolveCombatRetreat(G, ctx, first.id)) return INVALID_MOVE;
    reconcileRetreatOccupation(G, battleSpace, pending);
    return undefined;
  }
  // 3.4.1: declining a passage request is a refusal.
  if (pending.kind === "dardanellesPassage") {
    return resolveDardanellesPassage(G, ctx, pending, false);
  }
  // 3.4.2: declining the Danish straits denies the crossing.
  if (pending.kind === "denmarkPassage") {
    return resolveDenmarkPassage(G, ctx, pending, false);
  }
  // 8.6: declining an action-phase alliance tie takes the deterministic direction.
  if (pending.kind === "allianceTie" && pending.context?.special === "allianceResolution") {
    const roll = pending.context?.roll as AllianceResolutionRoll | undefined;
    const fallback = pending.options.find((candidate) => candidate.id === roll?.direction) ?? pending.options[0];
    if (!fallback) return INVALID_MOVE;
    G.pending = null;
    resolveAllianceResolutionTie(G, ctx, pending, fallback.id);
    finalizePendingCard(G, ctx);
    return undefined;
  }
  // 20.1/20.5/20.9/20.12 keep an explicit safe default (skip / first candidate / deterministic direction), so the end phase never stalls.
  if (
    pending.kind === "militarism" ||
    pending.kind === "manpowerExcess" ||
    pending.kind === "allianceTie" ||
    pending.kind === "qingPenalty" ||
    pending.kind === "thirdRepublicCp"
  ) {
    return declineEndPhasePending(G, ctx, pending);
  }
  // 22.1.3 has no "skip": an unattended card takes the printed-order default (Sardinia-Piedmont first).
  if (pending.kind === "italianInternalWar") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    G.pending = null;
    applyInternalItalianWar(G, first.id);
    // 22.1.3: roll unification if the chosen minor now controls 3+ Italian keys.
    checkItalianUnification(G, ctx, pending.power);
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italianPetition") {
    const first = pending.options[0];
    const choice = first?.data as {minor: (typeof ITALIAN_INTERNAL_WAR_POWERS)[number]; player: Power} | undefined;
    if (!first || !choice || !applyItalianPetition(G, choice)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyNavalBase") {
    const first = pending.options[0];
    if (!first || !resolveItalyNavalBase(G, pending, first.id)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyOttomanWar") {
    const first = pending.options[0];
    if (!first || !resolveItalyOttomanTerritoryChoice(G, pending, first.id)) return INVALID_MOVE;
    G.pending = null;
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italianNationalistWave") {
    let current: PendingDecision | null = pending;
    for (let guard = 0; current?.kind === "italianNationalistWave" && guard < 4; guard += 1) {
      const first = current.options[0];
      if (!first || !resolveItalianNationalistWaveChoice(G, ctx, current, first.id)) return INVALID_MOVE;
      current = G.pending;
    }
    if (G.pending === null) finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "italyDominatorDrm") {
    // 22.1: declining the dominator's optional DRM takes the no-DRM answer.
    if (!resolveItalyDominatorDrmChoice(G, ctx, pending, "decline")) return INVALID_MOVE;
    if (G.pending === null) finalizePendingCard(G, ctx);
    return undefined;
  }
  // A `required` card-chain step needs an explicit option: declining would auto-pick, which the printed events forbid; auction and optional-placement still offer "pass"/"done".
  if (pending.context?.required === true) {
    const explicit = pending.options.find((o) => o.id === "pass" || o.id === "done");
    if (!explicit) return INVALID_MOVE;
    G.pending = null;
    resolveCardDecision(G, ctx, pending, explicit.id, explicit.data ?? {});
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "decisiveBattle") {
    if (!resolveDecisiveFollowUp(G, ctx, "done")) return INVALID_MOVE;
    reconcileFollowUpOccupation(G, "done");
    return undefined;
  }
  if (pending.kind === "whitePeaceOrder") {
    // 16.1.6: an unattended negotiation falls back to initiative order.
    return resolveWhitePeaceOrder(G, ctx, pending, "fallback");
  }
  if (pending.kind === "treatyOption" || pending.kind === "treatySpace") {
    // Treaty options are optional for the winner, but the losing side's 16.1.6 knockout still has to be chosen after it.
    const victory = victoryFromTreatyPending(pending);
    G.pending = null;
    if (!victory) return finishWarSettlement(G, ctx, treatyAppliedFromPending(pending));
    return advanceTreatyStage(G, ctx, pending, victory);
  }
  if (pending.kind === "warAllyConsent") {
    // Rule 14.0: declining a call is a refusal and takes the penalties.
    return resolveWarAllyConsent(G, ctx, pending, false);
  }
  if (pending.kind === "minorAbandon") {
    // 13.4.1's option is to abandon, so the safe default keeps the existing
    // behaviour and fights for the minor.
    return resolveMinorAbandon(G, ctx, pending, "join");
  }
  if (pending.kind === "minorAid") {
    // 13.4.2: declining is a refusal, which advances the aid search.
    return resolveMinorAid(G, ctx, pending, "decline");
  }
  if (pending.kind === "balanceOfPower") {
    // The UK's card is spent either way; a declined offer draws a card.
    return resolveBalanceOfPower(G, ctx, pending, false);
  }
  if (pending.kind === "demobilizationFreeAction" || pending.kind === "movementDestination") {
    return finishDemobilizationFreeActions(G, ctx, "declined");
  }
  if (pending.kind === "crisis" || pending.kind === "crisisIncident" || pending.kind === "crisisAlliance") {
    // A crisis choice has no "done": declining takes the first printed option, never leaving the crisis half-resolved.
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    resolveCrisisDecision(G, ctx, pending, first.id);
    return undefined;
  }
  // 29.3: declining a neutral decision takes the printed "no" answer.
  if (pending.kind === "gwNeutralEntry") {
    return resolveGwNeutralOption(G, ctx, pending, "stay") ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwNeutralAction") {
    return resolveGwNeutralOption(G, ctx, pending, "done") ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwNeutralUnit") {
    return resolveGwNeutralOption(G, ctx, pending, "skip") ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwNeutralDestination" || pending.kind === "gwNeutralDeploy") {
    // These need an explicit destination/space; there is no safe auto-pick.
    return INVALID_MOVE;
  }
  if (pending.kind === "gwDraft") {
    // 27.5.2: an unattended second draft forfeits the second army.
    return resolveGwDraftSecond(G, ctx, pending, null) ? undefined : INVALID_MOVE;
  }
  // 29.2: the loss is mandatory (first candidate), the transfer optional, and 29.2.1's decline is the printed "no agreement" (bonus CP lost).
  if (pending.kind === "auUnstable") {
    // 33.4: an unattended AU takes the old deterministic choice (discard a card if available, else the marker).
    const discard = pending.options.find((entry) => entry.id === "discard");
    const marker = pending.options.find((entry) => entry.id === "marker");
    const pick = discard ?? marker;
    if (!pick) return INVALID_MOVE;
    if (!resolveAuUnstableChoice(G, ctx, pending, pick.id)) return INVALID_MOVE;
    continueGwWinterAfterAuUnstable(G, ctx);
    continueEndPhase(G, ctx);
    finalizePendingCard(G, ctx);
    return undefined;
  }
  if (pending.kind === "gwColonialLoss") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    return resolveGwColonialChoice(G, ctx, pending, first.id) ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwColonialTransfer") {
    return resolveGwColonialChoice(G, ctx, pending, "skip") ? undefined : INVALID_MOVE;
  }
  if (pending.kind === "gwColonialBonusCp") {
    return resolveGwColonialChoice(G, ctx, pending, "decline") ? undefined : INVALID_MOVE;
  }
  const done = pending.options.find((o) => o.id === "done") ?? pending.options[0];
  G.pending = null;
  if (pending.kind === "combatSupport") {
    chooseSupport(G, ctx, "done");
    return undefined;
  }
  if (done) resolveCardDecision(G, ctx, pending, done.id, done.data ?? {});
  finalizePendingCard(G, ctx);
  return undefined;
};

// ------------------------------------------------------------------ end phase
/** Turn-start prep characteristics (33.3 / 33.4) as the next Prep Phase opens: the free Zouave rebuild and, on turn 2, The Dual Monarchy added to the Austrian hand when it was not played on turn 1. */
export const applyPrepCharacteristics = (G: ImperialElegyState): void => {
  // 33.4 A Compromise Needed: the helper owns the printed guard; prep is set first so the window check sees the phase being opened.
  const previousPhase = G.phase;
  G.phase = "prep";
  const compromise = dualMonarchy(G);
  G.phase = previousPhase;
  if (compromise.shouldAddToHand) {
    // The card is a single physical copy: when played for CP on turn 1 it sits in a pile the prep merge reshuffles, so move it, never copy.
    for (const pile of [G.deck, G.discard, G.removed] as CardId[][]) {
      const index = pile.indexOf(DUAL_MONARCHY_CARD);
      if (index >= 0) pile.splice(index, 1);
    }
    for (const p of POWERS) {
      const chain = G.powers[p].cpChain;
      const index = chain.indexOf(DUAL_MONARCHY_CARD);
      if (index >= 0) chain.splice(index, 1);
      if (G.powers[p].industryCard === DUAL_MONARCHY_CARD) G.powers[p].industryCard = null;
    }
    G.powers.AU.hand.push(DUAL_MONARCHY_CARD);
    G.persistent.dualMonarchyDealt = true;
    log(G, "AU", "dualMonarchyAdded", {card: DUAL_MONARCHY_CARD});
  }
  // 33.3 The Zouaves rebuild for free in Algeria at the start of the prep phase.
  // The printed placement is "in Algeria": a controlled FR colonial key without a
  // live rebel army.  When Algeria is lost or occupied by rebels the free rebuild
  // simply does not happen (it is a grant, not a forced placement).
  if (G.powers.FR.eliminated) return;
  if (Object.values(G.units).some((u) => u.kind === "zouave" && u.owner === "FR")) return;
  if (!G.spaces.algeria) return;
  if (!eliteColonialEfDestinationAllowed(G, "algeria", "FR")) return;
  placeUnit(G, "FR", "zouave", "algeria", 1);
  log(G, "FR", "zouaveRebuilt", {space: "algeria", free: true});
};

export const endPhaseTurn = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "end") return INVALID_MOVE;
  // The 20.1/20.5/20.9 decisions must be resolved first, or the printed steps end half-run.
  if (G.pending !== null) return INVALID_MOVE;
  const choices = String(G.powers[power].flags.ngChoices ?? "").split(",").filter(Boolean);
  if (choices.length > 0) {
    // Do not lose an undecided National Goal draw.
    chooseGoal(G, ctx, choices[0]);
  }
  G.powers[power].flags.endDone = true;
  if (POWERS.every((p) => G.powers[p].flags.endDone)) {
    // 2.2.1: "at the end of turn 7 (or the end of the scenario)"; the scenario window replaces the hard-coded turn 7.
    if (Number(G.flags.turnEnded ?? 0) >= campaignWindow(G).last) {
      finishScenario(G, ctx);
      eventsOf(ctx).endGame(gameOutcome(G));
    } else {
      G.phase = "prep";
      applyPrepCharacteristics(G);
      eventsOf(ctx).setPhase("prep");
    }
  }
  return undefined;
};

// ------------------------------------------------------------------ end phase

/** The end phase opens its decisions from `onBegin`, where boardgame.io forbids `setActivePlayers` (the end-phase `turn.onBegin` already activated every seat), so `openDecision` runs without the events plugin. */
const endPhaseCtx = (ctx: Ctx): Ctx => ({...ctx, events: undefined}) as Ctx;

/** Apply one recorded 20.1 benefit. */
export const applyMilitarismChoice = (
  G: ImperialElegyState,
  power: Power,
  choice: {benefit: MilitarismBenefit; space: SpaceId | null},
): void => {
  if (G.powers[power].eliminated) return;
  if (choice.benefit === "army" && choice.space !== null && G.spaces[choice.space]) {
    const space = choice.space;
    // 12.2: a step flips a reduced army; a UK build in India/Bengal is an Indian step and must not flip a British one (or the reverse).
    const ukFlavor = power === "UK" ? (isIndianArmySpace(space) ? "indian" : "british") : null;
    const ottomanFlavor = power === "OT" ? ottomanArmyTypeFor(space) : null;
    const reduced = landUnitsIn(G, space).find(
      (unit) =>
        unit.owner === power &&
        unit.kind === "army" &&
        unit.steps < 2 &&
        (ukFlavor === null || ukArmyFlavorOf(unit) === ukFlavor) &&
        (ottomanFlavor === null || ottomanArmyVariantOf(unit) === ottomanFlavor),
    );
    if (reduced) {
      reduced.steps = 2;
    } else {
      // 20.1: "gain one army step" — a new counter on its reduced side (12.2: two steps are a separate 2 CP build).
      const flags: Record<string, boolean> = {};
      if (power === "OT" && ottomanArmyTypeFor(space) === "arab") flags.arab = true;
      if (power === "UK" && (space === "india" || space === "bengal")) flags.indian = true;
      const gained = placeUnit(G, power, "army", space, 1, {flags});
      if (power === "UK") markFirstArmyIfMissing(G, gained);
    }
    log(G, power, "militarism", {choice: "army", space});
    return;
  }
  if (choice.benefit === "reserve") {
    addReserve(G, power, 1, 1);
    log(G, power, "militarism", {choice: "reserve"});
    return;
  }
  if (choice.benefit === "fort" && choice.space !== null) {
    const fort = G.spaces[choice.space]?.fort;
    if (fort && fort.indian !== true && fort.level <= 2) {
      fort.protectedThisPhase = true;
      log(G, power, "militarism", {choice: "fort", space: choice.space, level: fort.level});
      return;
    }
  }
  log(G, power, "militarism", {choice: "skip"});
};

/** 20.1 Militarism: one pending decision per non-eliminated player in seat order, auto-skipping and logging a power with no legal benefit. Returns true when the step suspended. The one-shot `resolveEnd` driver keeps the reserve-only default (`defaultMilitarismOption`). */
const endPhaseMilitarism = (
  G: ImperialElegyState,
  ctx: Ctx,
  progress: EndPhaseProgress,
  interactive: boolean,
): boolean => {
  const settled = new Set<Power>(progress.militarismSettled ?? []);
  for (const power of POWERS) {
    if (settled.has(power)) continue;
    if (G.powers[power].eliminated) {
      settled.add(power);
      continue;
    }
    const options = militarismOptions(G, power);
    if (!interactive) {
      applyMilitarismChoice(G, power, defaultMilitarismOption(options));
      settled.add(power);
      continue;
    }
    const choosable = options.filter((candidate) => candidate.benefit !== "skip");
    if (choosable.length === 0) {
      applyMilitarismChoice(G, power, {benefit: "skip", space: null});
      settled.add(power);
      continue;
    }
    openDecision(
      G,
      endPhaseCtx(ctx),
      decision(
        "militarism",
        power,
        `End phase 20.1 — ${POWER_DEFS[power].name}: gain an army step or protect a fort from degrading`,
        options.map((candidate) => ({
          id: candidate.id,
          label: candidate.label,
          labelZh: candidate.labelZh,
          data: {benefit: candidate.benefit, space: candidate.space},
        })),
        undefined,
        undefined,
        `结束阶段 20.1 — ${POWER_DEFS[power].nameZh}：获得 1 个军团步，或保护 1 个要塞免于降级`,
      ),
    );
    progress.militarismSettled = [...settled];
    return true;
  }
  progress.militarismSettled = [...settled];
  return false;
};

/** 20.2 Degrade forts, with the 33.2.3 Indian Fort exemption and the 20.1 protection benefit (consumed here). Older saves created before `indian` existed are repaired: a UK fort in India can only be the Indian Fort. */
const endPhaseDegradeForts = (G: ImperialElegyState): void => {
  for (const [space, s] of Object.entries(G.spaces)) {
    if (!s.fort) continue;
    if (s.fort.indian !== true && s.fort.power === "UK" && space === "india") s.fort.indian = true;
    if (s.fort.indian === true) continue;
    if (s.fort.protectedThisPhase === true) {
      delete s.fort.protectedThisPhase;
      continue;
    }
    s.fort.level -= 1;
    if (s.fort.level <= 0) s.fort = null;
  }
};

/** 20.3 Non-Player Power Build Step: each minor in `G.nonPlayerBuildBox` gets one army step (promote a reduced army, or place a reduced army on its name space); a unified Italy then flips all its units to full strength and rebuilds the Italy box (22.4). */
const endPhaseNonPlayerBuild = (G: ImperialElegyState): void => {
  const box = (G.nonPlayerBuildBox ??= initialNonPlayerBuildBox());
  for (const entry of nonPlayerBuildPlan(G)) {
    if (entry.action === "placeReserve") {
      // 22.5(1): the Polish 4th/5th counters are reserve armies and belong in the holding box.
      const unit = placeNonPlayerCounter(G, entry.minor, "reserveArmy", null, 1);
      if (unit === null) continue;
      const polish = (box.poland ??= {reserveArmies: []});
      polish.reserveArmies.push(unit.id);
      log(G, undefined, "nonPlayerBuild", {minor: entry.minor, space: null, kind: "reserveArmy", promoted: false, reserve: true});
    } else if (entry.action === "placeReduced" && entry.space !== null) {
      // 22.5/4.2: independent Poland's standing counters are the chart's "army" counters, not generic minor armies.
      const kind = entry.minor === POLAND ? "army" : "minorArmy";
      if (placeNonPlayerCounter(G, entry.minor, kind, entry.space, 1) === null) continue;
      log(G, undefined, "nonPlayerBuild", {minor: entry.minor, space: entry.space, kind, promoted: false});
    } else if (entry.unitId !== null) {
      const unit = G.units[entry.unitId];
      if (unit) {
        unit.steps = Math.min(2, unit.steps + 1);
        const reserve = unit.space === null || unit.space === undefined;
        log(G, undefined, "nonPlayerBuild", {
          minor: entry.minor,
          space: reserve ? entry.home : unit.space,
          kind: unit.kind,
          promoted: true,
          reserve,
        });
      }
    }
  }
  const italy = italianRebuildPlan(G);
  if (italy === null) return;
  for (const id of italy.promote) {
    const unit = G.units[id];
    if (!unit) continue;
    unit.steps = unit.elite === true ? 1 : 2;
    log(G, undefined, "nonPlayerBuild", {minor: "Italy", space: unit.space, kind: unit.kind, promoted: true});
  }
  const rebuilt = {italianArmy: 0, squadron: 0, dreadnought: 0};
  for (const entry of italy.rebuild) {
    if (placeNonPlayerCounter(G, "IT", entry.kind, entry.space, 2) === null) continue;
    rebuilt[entry.kind] += 1;
    log(G, undefined, "nonPlayerBuild", {
      minor: "Italy",
      space: entry.space,
      kind: entry.kind,
      promoted: false,
      reserve: entry.space === null,
    });
  }
  // 22.4: only the counters actually redeployed leave the Italy box; the rest wait for the next end phase.
  box.italy = {
    italianArmy: Math.max(0, box.italy.italianArmy - rebuilt.italianArmy),
    squadron: Math.max(0, box.italy.squadron - rebuilt.squadron),
    dreadnought: Math.max(0, box.italy.dreadnought - rebuilt.dreadnought),
  };
};

/** 20.4 Naval Units Go to Port: `navalReturnPlan` picks the nearest friendly port (adjacent box first), respects the four-unit limit and reports units to eliminate when their owner holds no port. */
const applyNavalReturn = (G: ImperialElegyState, entry: NavalReturnEntry): void => {
  const ids = entry.unitIds ?? [entry.unitId];
  const power = isPower(entry.owner) ? entry.owner : undefined;
  for (const id of ids) {
    if (entry.eliminate) { removeUnit(G, id); continue; }
    if (entry.to === null) continue;
    const unit = G.units[id];
    if (!unit) continue;
    if (unit.space && G.spaces[unit.space]) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((unitId) => unitId !== id);
    G.spaces[entry.to].units.push(id);
    unit.space = entry.to;
  }
  if (entry.eliminate || entry.to !== null) log(G, power, "navalReturnToPort", {from: entry.from, to: entry.to, count: ids.length, eliminated: entry.eliminate});
};

const resolveNavalReturnChoice = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision, port: string): string | void => {
  if (G.phase !== "end" || G.endPhase === undefined) return INVALID_MOVE;
  const entry = navalReturnPlan(G).find((candidate) => candidate.unitId === pending.context?.unitId);
  if (!entry || !entry.destinations?.includes(port)) return INVALID_MOVE;
  const controller = isPower(entry.owner) ? entry.owner : minorController(G, entry.owner);
  if (controller !== pending.power) return INVALID_MOVE;
  G.pending = null;
  applyNavalReturn(G, {...entry, to: port});
  continueEndPhase(G, ctx);
  return undefined;
};

const endPhaseNavalToPort = (G: ImperialElegyState, ctx: Ctx, interactive: boolean): boolean => {
  for (const entry of navalReturnPlan(G)) {
    const controller = isPower(entry.owner) ? entry.owner : minorController(G, entry.owner);
    if (interactive && controller !== null && (entry.destinations?.length ?? 0) > 1) {
      openDecision(G, endPhaseCtx(ctx), decision(
        "movementDestination", controller, "Return to port: choose a nearest friendly port",
        entry.destinations!.map((port) => option(port, spaceLabel(port, "en"), {space: port}, false, spaceLabel(port, "zh_CN"))),
        {special: "endPhaseNavalReturn", unitId: entry.unitId, required: true},
      ));
      return true;
    }
    applyNavalReturn(G, entry);
  }
  return false;
};

/** Remove one standing army for 20.5 and log it. */
const applyManpowerElimination = (G: ImperialElegyState, power: Power, unitId: string): void => {
  const unit = G.units[unitId];
  if (!unit || unit.owner !== power) return;
  const space = unit.space ?? null;
  removeUnit(G, unitId);
  log(G, power, "manpowerExcess", {space, kind: "army"});
};

/** 20.5 Set manpower (with the delayed Imperial Germany bonus): `recomputeTracks` applies the final bonuses, then owners eliminate standing armies one decision at a time until each track is within limit; a forced single candidate is applied without a decision. Reserve armies are unaffected. Returns true when the step suspended. */
const endPhaseSetManpower = (
  G: ImperialElegyState,
  ctx: Ctx,
  progress: EndPhaseProgress,
  interactive: boolean,
): boolean => {
  if (progress.manpowerSet !== true) {
    grantImperialGermanyManpower(G);
    // 33.4 A New Way Forward: the +1 is granted once, during the end phase, and latched for later recomputations.
    grantAuNewWayForward(G);
    // A81 Conquest of Central Asia: "it is eliminated if during peacetime it is not on the Asia submap" — read as region "asia", the part holding the card's own placement; the sweep runs only in peacetime.
    if (G.persistent.russianAsiaReserve === true && G.war === null && !G.gw?.active) {
      for (const unit of Object.values(G.units)) {
        if (unit.owner !== "RU" || unit.kind !== "reserveArmy") continue;
        if (unit.space === null || unit.space === undefined) continue;
        if (SPACES[unit.space]?.region === "asia") continue;
        const space = unit.space;
        removeUnit(G, unit.id);
        log(G, "RU", "russianAsiaReserveEliminated", {space});
      }
    }
    recomputeTracks(G);
    progress.manpowerSet = true;
  }
  for (const power of POWERS) {
    if (G.powers[power].eliminated) continue;
    for (;;) {
      const over = manpowerExcess(G, power)[0];
      if (over === undefined) break;
      if (!interactive || over.candidates.length <= 1) {
        applyManpowerElimination(G, power, over.candidates[0]);
        continue;
      }
      const excess = over.count - over.limit;
      openDecision(
        G,
        endPhaseCtx(ctx),
        decision(
          "manpowerExcess",
          power,
          `End phase 20.5 — ${POWER_DEFS[power].name}: eliminate ${excess} standing arm${excess === 1 ? "y" : "ies"} over the new manpower limit`,
          over.candidates.map((unitId) => {
            const space = G.units[unitId]?.space ?? null;
            return option(
              `excess:${unitId}`,
              `Eliminate the army in ${space === null ? "an unknown space" : spaceLabel(space, "en")}`,
              {unit: unitId},
              false,
              `裁减驻军：${space === null ? "未知空间" : spaceLabel(space, "zh_CN")}`,
            );
          }),
          undefined,
          undefined,
          `结束阶段 20.5 — ${POWER_DEFS[power].nameZh}：裁减超出新人力上限的 ${excess} 个常备军团`,
        ),
      );
      return true;
    }
  }
  return false;
};

/** 20.6 Industrialization (12.13). */
const endPhaseIndustrialization = (G: ImperialElegyState, ctx: Ctx): void => {
  refreshPowerProjection(G);
  for (const power of POWERS) {
    const p = G.powers[power];
    if (p.industryCard) {
      const {cp, kind, reminderFor} = cardById(p.industryCard);
      const {autoSuccess, target, drm, rollNeeded} = industryRoll(G, power, cp);
      const before = p.industry;
      // 12.13: a card of any CP value succeeds automatically on the auto side.
      // A21 National Railroad always succeeds automatically when played into
      // industrialization, raising Industry by 1 at this end-phase step.
      const railroad = p.industryCard === "IE-A021";
      const roll = railroad || autoSuccess ? null : die(ctx, 6);
      const success = railroad || roll === null || roll >= rollNeeded;
      if (success) p.industry = Math.min(maxIndustryOf(G, power), before + 1);
      p.autoIndustry = !success;
      log(G, power, "industrializationResolved", {
        card: p.industryCard, cp, roll, drm, target, success, before, after: p.industry,
      });
      // A home card belongs to its home slot: industrialization returns it there instead of discarding it.
      if (kind !== "home") {
        const playedCard = p.industryCard;
        if (!(reminderFor !== undefined && parkReminder(G, playedCard))) G.discard.push(playedCard);
      }
      p.industryCard = null;
    }
    p.flags.industryDrm = 0;
  }
};

/** 20.7 Progress truces (17.0). */
const endPhaseProgressTruces = (G: ImperialElegyState): void => {
  for (const war of G.wars) {
    if (war.truceTurns > 0) war.truceTurns = Math.max(0, war.truceTurns - 1);
  }
  // A scenario's printed truce (1880: "1 turn FR Truce") counts down with the war truces, so both expire together.
  for (const key of Object.keys(G.persistent ?? {})) {
    if (!key.startsWith("scenarioTruce:")) continue;
    const remaining = Number(G.persistent[key] ?? 0);
    if (Number.isFinite(remaining) && remaining > 0) G.persistent[key] = remaining - 1;
  }
};

/** 20.8 Progress Wars of Independence: a marker that began the step on its +1 side gains independence — enemies are displaced (5.7), the losing player loses 1 stability, the new minor controls the space; 0 markers then flip to +1. */
const endPhaseProgressWarsOfIndependence = (G: ImperialElegyState, ctx: Ctx, interactive: boolean): void => {
  const plan = woiProgressPlan(G);
  for (const independence of plan.independence) {
    applyWoiIndependence(G, interactive ? ctx : undefined, independence.space, independence.minor, independence.controller);
  }
  for (const space of plan.advance) {
    const rebellion = G.spaces[space]?.rebellion;
    if (rebellion) rebellion.step = 1;
  }
  if (plan.independence.length > 0) {
    // 20.8 writes hand spaces to minors after 20.5's recompute, so the tracks must read the post-step board before 20.12 advances the turn.
    recomputeTracks(G);
  }
};

/** 20.9 Conduct an Alliance Resolution Step (8.6): the resolutions are fixed at start (highest total influence first, ties by seat order); a tie is the printed "the player chooses how they shift", so the step suspends on that power's decision, with dice kept in its context. Returns true when suspended. */
const endPhaseAllianceResolution = (
  G: ImperialElegyState,
  ctx: Ctx,
  progress: EndPhaseProgress,
  interactive: boolean,
): boolean => {
  // 33.3 The Third Republic: 2 free alliance-track CP at the start of this step, once per turn, belligerent or not. The grant replaces any unspent CP from a previous turn (the grant is 2, not a bank).
  const republic = thirdRepublicCp(G);
  if (republic.applies) {
    G.flags.frAllianceCp = republic.cp;
    G.flags.frAllianceCpTurn = G.turn;
    log(G, "FR", "thirdRepublicCp", {cp: republic.cp});
  }
  // 33.3: "at the beginning … FR gains 2 free CP that may immediately spend on alliance track actions [12.7]" — the live phase suspends here so FR spends them before 8.6 resolves, rather than after the turn advanced.
  if (interactive && frThirdRepublicCpWindow(G)) {
    openDecision(
      G,
      endPhaseCtx(ctx),
      decision(
        "thirdRepublicCp",
        "FR",
        "The Third Republic: spend 2 free CP on alliance track actions before the alliance resolution rolls",
        thirdRepublicCpOptions(G),
        undefined,
        undefined,
        "第三共和国：在同盟结算掷骰前，将 2 点免费 CP 用于联盟轨道行动",
      ),
    );
    return true;
  }
  const state = (progress.alliance ??= {order: allianceResolutionOrder(G), index: 0, entries: []});
  state.entries ??= [];
  while (state.index < state.order.length) {
    const power = state.order[state.index];
    const roll = rollAllianceResolution(G, ctx, power);
    if (interactive && roll.tied.length > 1) {
      openDecision(
        G,
        endPhaseCtx(ctx),
        {
          ...decision(
            "allianceTie",
            power,
            `${POWER_DEFS[power].name}: the alliance resolution roll is tied — choose the shift`,
            roll.tied.map((side) => option(
              side,
              side === "te" ? "Triple Entente" : side === "ta" ? "Triple Alliance" : "Neutral",
              undefined,
              false,
              side === "te" ? "协约国" : side === "ta" ? "同盟国" : "中立",
            )),
            {roll},
            undefined,
            `${POWER_DEFS[power].nameZh}：同盟结算掷骰平局——选择偏移方向`,
          ),
          details: allianceTieDetails(roll, "en"),
          detailsZh: allianceTieDetails(roll, "zh_CN"),
        },
      );
      return true;
    }
    state.entries.push(allianceReportEntry(applyAllianceResolution(G, roll, roll.direction)));
    state.index += 1;
  }
  // 8.6: "all players and a unified Italy determine if they shift"; Italy's printed tie rerolls instead of asking a player, so no decision opens. The same resolver runs the action-phase Alliance System / Shifting Alliances events.
  if (state.italyDone !== true) {
    state.italyDone = true;
    const italy = resolveItalyAllianceStep(G, ctx);
    state.italy = italy === null ? null : italyReportEntry(italy);
  }
  // The public 8.6 result dialog reads this; an empty batch (nobody had MPIT influence) publishes nothing.
  recordAllianceReport(G, "endPhase", state.entries, state.italy ?? null);
  return false;
};

/** 20.10 Decrease World Tension by 1. */
const endPhaseDecreaseWorldTension = (G: ImperialElegyState, ctx: Ctx): void => {
  changeWtt(G, -1, ctx);
};

/** 20.11 Draw NGs on turns 1, 3 and 5 (the turn that just ended). 33.1 Blood and Iron!: on turn 1 GE may instead search for Unification!, suspending the step; `progress.ngDraw` records who draws next. */
const endPhaseDrawNgs = (
  G: ImperialElegyState,
  ctx: Ctx,
  progress: EndPhaseProgress,
  interactive: boolean,
): boolean => {
  // 2.4 / 20.11: the campaign draws on turns 1, 3 and 5; 1870 on 3 and 5, 1880 on 4 and 6.
  if (!drawsNgsThisTurn(G)) return false;
  const start = progress.ngDraw?.index ?? 0;
  for (let index = start; index < POWERS.length; index += 1) {
    const power = POWERS[index];
    const p = G.powers[power];
    // 34.1: "bots do not draw NGs when players draw NGs"; theirs are dealt at the end of the game or start of the GW.
    if (isBotPower(G, power)) continue;
    if (
      interactive &&
      G.turn === 1 &&
      power === "GE" &&
      hasBloodAndIron(G) &&
      !p.eliminated &&
      !p.goals.includes(GE_UNIFICATION_GOAL) &&
      p.goalDeck.includes(GE_UNIFICATION_GOAL)
    ) {
      progress.ngDraw = {index};
      openDecision(
        G,
        ctx,
        decision(
          "bloodAndIron",
          "GE",
          "Blood and Iron!: search the NG deck for Unification! and play it faceup?",
          [
            option("search", "Search for Unification! (NG-08) and reveal it"),
            option("draw", "Draw National Goals normally"),
          ],
        ),
      );
      return true;
    }
    // 2.4 / 20.11: "players will shuffle their NG deck, draw three NG cards".
    p.goalDeck = shuffle(ctx, p.goalDeck);
    // The 1870/1880 scenarios print "The GE player only draws 2 NGs".
    const drawn = p.goalDeck.splice(0, ngDrawCount(G, power));
    p.flags.ngChoices = drawn.join(",");
    progress.ngDraw = {index: index + 1};
  }
  delete progress.ngDraw;
  return false;
};

/** 20.12 Advance the turn (and the decade), ending the game after turn 7. */
/** A026 Chinese Intervention: if the Qing army survives to the end of the turn, remove the army and the control marker, and the owner either loses 1 stability or gains a -1 card marker. The deadline is the top of 20.12, while `G.turn` is still the play turn. Returns true when the owner's choice is pending. */
const resolveQingInterventionDeadline = (
  G: ImperialElegyState,
  ctx: Ctx,
  interactive: boolean,
): boolean => {
  const spaces = Object.keys(G.flags)
    .filter((key) => key.startsWith("qingIntervention_"))
    .map((key) => key.slice("qingIntervention_".length) as SpaceId);
  for (const space of spaces) {
    delete G.flags[`qingIntervention_${space}`];
    // Only this card's army is due: the space may also hold a Boxer or a WoI
    // rebel, and removing a whole `rebellion` record would take them with it.
    // `removeUnit` drops the army from the record and nulls it only when no
    // rebel is left in the space, so the Boxer's marker bookkeeping survives.
    const qingArmy = Object.values(G.units).filter(
      (unit) => unit.owner === "REBEL:Qing" && unit.space === space,
    );
    if (qingArmy.length === 0) continue;
    for (const unit of qingArmy) removeUnit(G, unit.id);
    const owner = isPower(G.spaces[space].control) ? G.spaces[space].control as Power : null;
    // Japan is a legal A026 target too ("a player or Japanese controlled space"):
    // its control marker is removed with the Qing army, though only a player
    // suffers the printed stability / -1 card marker penalty.
    G.spaces[space].control = null;
    // The freed space loses its controller's keys after 20.5's recompute, so read the post-removal board before the penalty or 20.12's advance.
    recomputeTracks(G);
    log(G, owner ?? undefined, "qingInterventionExpired", {space});
    if (owner === null) continue;
    if (!interactive || G.pending !== null) {
      changeStability(G, owner, -1, ctx);
      continue;
    }
    openDecision(
      G,
      endPhaseCtx(ctx),
      decision(
        "qingPenalty",
        owner,
        `Chinese Intervention: the Qing army in ${spaceLabel(space, "en")} survived the turn — decrease stability by 1 or gain a -1 card marker`,
        [
          {id: "stability", label: "Decrease stability by 1", labelZh: "稳定度 -1"},
          {id: "cardMarker", label: "Gain a -1 card marker", labelZh: "获得 -1 抽牌标记"},
        ],
        {space},
        undefined,
        `中国干预：清军在本回合结束前未被消灭 — 稳定 -1 或获得 -1 抽牌标记`,
      ),
    );
    return true;
  }
  return false;
};

const endPhaseAdvanceTurn = (G: ImperialElegyState, ctx: Ctx, interactive: boolean): boolean => {
  // A026: the Qing army's deadline is the end of this turn, i.e. right here.
  if (resolveQingInterventionDeadline(G, ctx, interactive)) return true;
  // A82 Wilhelm II: "At the end of this turn remove the German home card Otto
  // von Bismarck from the game."  The card itself stays in front of Germany as
  // a reminder, already parked by `parkReminder`.
  if (G.flags.bismarckRemovalTurn === true) {
    removeCard(G, "IE-H-GE-1", {log: false});
    log(G, "GE", "bismarckRemoved", {card: "IE-H-GE-1"});
  }
  // Every "for the rest of the turn" flag ends here, before the counter moves.
  clearTurnDurationFlags(G);
  G.flags.turnEnded = G.turn;
  if (G.turn < campaignWindow(G).last) {
    G.turn += 1;
  }
  // On the final turn the turn counter stays in place, but its decade label
  // still needs to reflect the campaign's last playbook turn.
  G.decade = decadeForTurn(G.turn);
  return false;
};

type EndPhaseStepKey = ReturnType<typeof endPhaseOrder>[number]["key"];

/** Apply one printed end-phase step. Returns true when the step suspended on a pending decision (only 20.1, 20.5 and 20.9 can). */
const applyEndPhaseStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  key: EndPhaseStepKey,
  progress: EndPhaseProgress,
  interactive: boolean,
): boolean => {
  switch (key) {
    case "militarism":
      return endPhaseMilitarism(G, ctx, progress, interactive);
    case "degradeForts":
      endPhaseDegradeForts(G);
      return false;
    case "nonPlayerBuild":
      endPhaseNonPlayerBuild(G);
      return false;
    case "navalUnitsToPort":
      return endPhaseNavalToPort(G, ctx, interactive);
    case "setManpower":
      return endPhaseSetManpower(G, ctx, progress, interactive);
    case "industrialization":
      endPhaseIndustrialization(G, ctx);
      return false;
    case "progressTruces":
      endPhaseProgressTruces(G);
      return false;
    case "progressWarsOfIndependence":
      endPhaseProgressWarsOfIndependence(G, ctx, interactive);
      return false;
    case "allianceResolution":
      return endPhaseAllianceResolution(G, ctx, progress, interactive);
    case "decreaseWorldTension":
      endPhaseDecreaseWorldTension(G, ctx);
      return false;
    case "drawNationalGoals":
      return endPhaseDrawNgs(G, ctx, progress, interactive);
    case "advanceTurn":
      return endPhaseAdvanceTurn(G, ctx, interactive);
  }
};

/** Walk the printed twelve-step order, suspending at the first open decision. */
const runEndPhase = (
  G: ImperialElegyState,
  ctx: Ctx,
  trace: string[] | undefined,
  interactive: boolean,
): void => {
  const progress: EndPhaseProgress = interactive ? (G.endPhase ??= {step: 0}) : {step: 0};
  // A032: "at the start of the end phase roll a die" while the American Civil War is in effect; keyed on the first step so a resumed phase rolls once.
  if (progress.step === 0 && G.persistent.acw === true) {
    if (G.flags.acwRolledTurn !== G.turn) {
      G.flags.acwRolledTurn = G.turn;
      resolveAmericanCivilWarEndPhase(G, ctx);
    }
  }
  const steps = endPhaseOrder();
  while (progress.step < steps.length) {
    // A side-effect prompt opened inside a live step (20.8 AU Unstable Situation)
    // must be answered before later end-phase steps run; resolveEnd never suspends.
    if (interactive && G.pending !== null) {
      G.phase = "end";
      return;
    }
    const step = steps[progress.step];
    trace?.push(step.key);
    if (applyEndPhaseStep(G, ctx, step.key, progress, interactive)) {
      G.phase = "end";
      return;
    }
    progress.step += 1;
  }
  if (interactive) delete G.endPhase;
  G.phase = "end";
};

/** Rule 20.0: deterministic one-shot resolution of the end phase, used by tests and tools that must never suspend — each step takes its deterministic default (20.1 the historical reserve step). The live end phase is `beginEndPhase`. `trace` pushes each applied step key. */
export const resolveEnd = (G: ImperialElegyState, ctx: Ctx, trace?: string[]): void => {
  // Defensive migration for a save resumed mid-turn: boardgame.io never runs a phase `onBegin` for a loaded match. Additive only.
  ensureStateDefaults(G);
  // 33.2 The Indian Army: Indian armies automatically displace to Bengal or India at the end of a turn, before the 20.x steps advance the counter.
  displaceIndianArmies(G, "endOfTurn");
  runEndPhase(G, ctx, trace, false);
};

/** Rule 20.0 live end phase: start the twelve printed steps and suspend on the per-player 20.1/20.5/20.9 decisions; `continueEndPhase` resumes after one is recorded. */
export const beginEndPhase = (G: ImperialElegyState, ctx: Ctx): void => {
  displaceIndianArmies(G, "endOfTurn");
  // Victoria bot (v2, p. 1): all bots redeploy 1 army for free in the End Phase.
  botEndPhaseRedeployment(G);
  delete G.endPhase;
  runEndPhase(G, ctx, undefined, true);
};

/** Resume the live end phase after a pending decision (no-op when complete). */
export const continueEndPhase = (G: ImperialElegyState, ctx: Ctx): void => {
  if (G.endPhase === undefined || G.pending !== null) return;
  runEndPhase(G, ctx, undefined, true);
};

/** Record one end-phase pending decision and resume the printed order. */
const resolveEndPhasePending = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const choice = pending.options.find((candidate) => candidate.id === optionId);
  if (!choice) return INVALID_MOVE;
  if (pending.kind === "thirdRepublicCp") {
    // 33.3: a placement spends one of the two free CP; "done" lets the rest lapse
    // at the end of the step ("may immediately spend" — the window does not bank).
    if (choice.id !== "done") {
      const target = choice.data?.target;
      const track = choice.data?.track;
      if (!isPower(target) || G.powers[target].eliminated) return INVALID_MOVE;
      if (track !== "te" && track !== "ta" && track !== "neutral") return INVALID_MOVE;
      if (Number(G.flags.frAllianceCp ?? 0) <= 0) return INVALID_MOVE;
    }
    G.pending = null;
    if (choice.id === "done") {
      G.flags.frAllianceCp = 0;
    } else {
      const target = choice.data?.target as Power;
      const track = choice.data?.track as "te" | "ta" | "neutral";
      applyThirdRepublicMpitPlacement(G, target, track);
    }
    continueEndPhase(G, ctx);
    return undefined;
  }
  G.pending = null;
  if (pending.kind === "militarism") {
    const data = choice.data ?? {};
    const benefit = String(data.benefit ?? "skip") as MilitarismBenefit;
    const space = typeof data.space === "string" ? data.space : null;
    applyMilitarismChoice(G, pending.power, {benefit, space});
    const progress = G.endPhase;
    if (progress) {
      progress.militarismSettled = [...(progress.militarismSettled ?? []), pending.power];
    }
  } else if (pending.kind === "manpowerExcess") {
    applyManpowerElimination(G, pending.power, String(choice.data?.unit ?? ""));
  } else if (pending.kind === "qingPenalty") {
    // A026: record the penalty here; resuming re-applies the suspended 20.12 step, which advances the turn exactly once.
    if (choice.id === "cardMarker") G.powers[pending.power].cardMarkers -= 1;
    else changeStability(G, pending.power, -1, ctx);
  } else {
    // 20.9: the dice were rolled before the decision opened, so apply the direction without rerolling.
    const roll = pending.context?.roll as AllianceResolutionRoll | undefined;
    if (roll !== undefined) {
      const direction: AllianceDirection = roll.tied.includes(choice.id as AllianceDirection)
        ? (choice.id as AllianceDirection)
        : roll.direction;
      const resolved = applyAllianceResolution(G, roll, direction);
      const alliance = G.endPhase?.alliance;
      if (alliance) {
        (alliance.entries ??= []).push(allianceReportEntry(resolved));
        alliance.index += 1;
      }
    }
  }
  continueEndPhase(G, ctx);
  return undefined;
};

/** Decline a 20.1/20.5/20.9 decision with its printed-safe default. */
const declineEndPhasePending = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
): string | void => {
  if (pending.kind === "militarism") {
    // Rule 20.1 offers no skip when a benefit is legal; the fallback takes the reserve step.
    const choice =
      pending.options.find((candidate) => candidate.id === "skip") ??
      pending.options.find((candidate) => candidate.id === "reserve") ??
      pending.options[0];
    if (!choice) return INVALID_MOVE;
    return resolveEndPhasePending(G, ctx, pending, choice.id);
  }
  if (pending.kind === "thirdRepublicCp") {
    // 33.3: an unattended FR spends nothing and lets the free CP lapse (the
    // printed "may spend" is optional, and the step must not stall).
    return resolveEndPhasePending(G, ctx, pending, "done");
  }
  if (pending.kind === "manpowerExcess" || pending.kind === "qingPenalty") {
    const first = pending.options[0];
    if (!first) return INVALID_MOVE;
    return resolveEndPhasePending(G, ctx, pending, first.id);
  }
  // A tied alliance roll falls back to the deterministic 8.6 direction.
  const roll = pending.context?.roll as AllianceResolutionRoll | undefined;
  const fallback =
    pending.options.find((candidate) => candidate.id === roll?.direction) ?? pending.options[0];
  if (!fallback) return INVALID_MOVE;
  return resolveEndPhasePending(G, ctx, pending, fallback.id);
};

export const chooseGoal = (G: ImperialElegyState, ctx: Ctx, goalId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "end") return INVALID_MOVE;
  const p = G.powers[power];
  const choices = String(p.flags.ngChoices ?? "").split(",").filter(Boolean);
  if (!choices.includes(goalId)) return INVALID_MOVE;
  p.goals.push(goalId);
  p.goalDeck.push(...choices.filter((id) => id !== goalId));
  p.flags.ngChoices = "";
  // 2.4 / 20.11: "if a player has more than 3 NG cards, they choose one and return it to their NG deck"; block the phase on that choice.
  if (p.goals.length > 3) {
    openDecision(G, ctx, decision(
      "goalChoice",
      power,
      "Return one National Goal to your NG deck",
      p.goals.map((id) => option(id, GOALS_BY_ID[id]?.title ?? id, undefined, false, GOALS_BY_ID[id]?.titleZh)),
      {mode: "return"},
    ));
  }
  return undefined;
};

export const endTurn = (G: ImperialElegyState, ctx: Ctx): void => {
  G.flags.endDone = false;
  // 2.2.1: the scenario's last turn ends the game, not a hard-coded turn 7.
  if (G.turn > campaignWindow(G).last) {
    finishScenario(G, ctx);
  }
};

// ------------------------------------------------------------------ limited-war
/** Rule 16.1.6: a white peace where both sides knocked out an ally has no classified victor and no printed chooser order, so picking the order is a negotiation (attacker proposes, defender accepts or counters) and the initiative order decides if they cannot agree. */
const whitePeaceFallbackSide = (war: WarState): WarSideName => {
  const first = war.initiative.find((power) => power === war.attacker || power === war.defender);
  return first === war.defender ? "defender" : "attacker";
};

const whitePeaceOrderPrompt = (
  stage: "propose" | "respond" | "confirm",
  proposed: WarSideName | null,
  fallback: WarSideName,
): string => {
  const sideLabel = (side: WarSideName): string => (side === "attacker" ? "attacker" : "defender");
  if (stage === "propose") {
    return "White peace with knockouts on both sides: propose which side imposes its treaty option first";
  }
  if (stage === "respond") {
    return `The attacker proposes the ${sideLabel(proposed ?? fallback)} first. Accept, or counter with the other order?`;
  }
  return `The defender counters: the ${sideLabel(proposed ?? fallback)} first. Accept, or let the initiative order (${sideLabel(fallback)} first) decide?`;
};

const whitePeaceOrderPromptZh = (
  stage: "propose" | "respond" | "confirm",
  proposed: WarSideName | null,
  fallback: WarSideName,
): string => {
  const sideLabel = (side: WarSideName): string => (side === "attacker" ? "进攻方" : "防守方");
  if (stage === "propose") {
    return "双方均有盟国崩溃的白和：提议由哪一方先行决定条约选项";
  }
  if (stage === "respond") {
    return `进攻方提议由${sideLabel(proposed ?? fallback)}先选。接受，还是反提议另一种顺序？`;
  }
  return `防守方反提议：由${sideLabel(proposed ?? fallback)}先选。接受，还是交由先手顺序决定（${sideLabel(fallback)}先）？`;
};

const openWhitePeaceOrder = (
  G: ImperialElegyState,
  ctx: Ctx,
  victory: VictoryClassification,
): boolean => {
  const war = G.war;
  if (!war) return false;
  const fallback = whitePeaceFallbackSide(war);
  openDecision(G, ctx, decision(
    "whitePeaceOrder",
    war.attacker,
    whitePeaceOrderPrompt("propose", null, fallback),
    [
      option("attacker", "Propose our side chooses first"),
      option("defender", "Propose the defending side chooses first"),
    ],
    {victory, stage: "propose", proposed: null, fallback, applied: []},
    undefined,
    whitePeaceOrderPromptZh("propose", null, fallback),
  ));
  return true;
};

const resolveWhitePeaceOrder = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): string | void => {
  const victory = victoryFromTreatyPending(pending);
  if (!victory) return INVALID_MOVE;
  const war = G.war;
  if (!war) return INVALID_MOVE;
  const rawStage = pending.context?.stage;
  const stage = rawStage === "respond" || rawStage === "confirm" ? rawStage : "propose";
  const proposedRaw = pending.context?.proposed;
  const proposed: WarSideName | null = proposedRaw === "attacker" || proposedRaw === "defender" ? proposedRaw : null;
  const fallbackRaw = pending.context?.fallback;
  const fallback: WarSideName =
    fallbackRaw === "attacker" || fallbackRaw === "defender" ? fallbackRaw : whitePeaceFallbackSide(war);
  const settle = (side: WarSideName): string | void => {
    G.pending = null;
    return beginInteractiveWarSettlement(G, ctx, {...victory, firstSide: side});
  };

  if (optionId === "fallback") return settle(fallback);

  if (stage === "propose") {
    if (optionId !== "attacker" && optionId !== "defender") return INVALID_MOVE;
    G.pending = null;
    openDecision(G, ctx, decision(
      "whitePeaceOrder",
      war.defender,
      whitePeaceOrderPrompt("respond", optionId, fallback),
      [
        option("accept", "Accept the proposed order"),
        option("counter", "Counter-propose the other order"),
      ],
      {victory, stage: "respond", proposed: optionId, fallback, applied: []},
      undefined,
      whitePeaceOrderPromptZh("respond", optionId, fallback),
    ));
    return undefined;
  }

  if (stage === "respond") {
    if (optionId === "accept") return settle(proposed ?? fallback);
    if (optionId !== "counter") return INVALID_MOVE;
    G.pending = null;
    const counter: WarSideName = (proposed ?? fallback) === "attacker" ? "defender" : "attacker";
    openDecision(G, ctx, decision(
      "whitePeaceOrder",
      war.attacker,
      whitePeaceOrderPrompt("confirm", counter, fallback),
      [
        option("accept", "Accept the defender's order"),
        option(
          "decline",
          `Let the initiative order decide (${fallback === "attacker" ? "attacker" : "defender"} first)`,
          undefined,
          false,
          `交由先手顺序决定（${fallback === "attacker" ? "进攻方" : "防守方"}先）`,
        ),
      ],
      {victory, stage: "confirm", proposed: counter, fallback, applied: []},
      undefined,
      whitePeaceOrderPromptZh("confirm", counter, fallback),
    ));
    return undefined;
  }

  if (optionId === "accept") return settle(proposed ?? fallback);
  if (optionId === "decline") return settle(fallback);
  return INVALID_MOVE;
};

/** Rule 16.2: apply the classified outcome and open the interactive treaty chooser; shared by `resolveWar` and the 16.1.6 white-peace order decision so the outcome is applied once. */
const beginInteractiveWarSettlement = (
  G: ImperialElegyState,
  ctx: Ctx,
  victory: VictoryClassification,
): string | void => {
  const war = G.war;
  if (!war) return INVALID_MOVE;
  applyVictoryOutcome(G, war, victory, ctx);
  clearWarSettlementFlags(G);
  G.flags.postWarWinner = postWarActionPower(G, war, victory.victor);
  if (openNextTreatyStage(G, ctx, victory, [])) return undefined;
  return finishWarSettlement(G, ctx);
};

/** 15.6 errata: wait for battle choices to finish before asking the actual captor. */
export const openKnockoutDisplacement = (
  G: ImperialElegyState, ctx: Ctx, settlement?: {treatyChoices?: readonly TreatyChoice[]},
): boolean => {
  const record = G.war?.knockedOut?.find((entry) => entry.needsDisplacement);
  if (!record || G.pending || G.battle || G.settlementReviews?.length) return false;
  const options = Object.keys(G.spaces)
    .filter((space) => !isNavalBox(space) && !armyBarredFromNavalBase(space, "army"))
    .map((space) => option(space, spaceLabel(space, "en"), {space}, false, spaceLabel(space, "zh_CN")));
  const victim = POWER_DEFS[record.power];
  openDecision(G, ctx, {
    kind: "movementDestination",
    power: record.captor ?? record.occupier,
    prompt: `Choose one space for all ${victim.name} armies until the war ends (15.6).`,
    promptZh: `请选择一个陆地空间，安置${victim.nameZh}的全部陆军直至战争结束（15.6）。`,
    options,
    context: {special: "knockoutDisplacement", power: record.power, settle: !!settlement, ...settlement},
    blocking: true,
  });
  return true;
};

export const resolveWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  // Explicit choices settle in one step (direct callers/tests); omitted, the winner is prompted through a `treatyOption` decision; [] means no treaties.
  treatyChoices?: readonly TreatyChoice[],
): string | void => {
  const war = G.war;
  if (!war || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (war.status !== "maneuver" && war.status !== "victory") return INVALID_MOVE;
  // 4.4 / 15.0 / 15.5: only a belligerent may resolve the war; widened dispatch
  // lets every seat send the move, so the seat check lives here.
  const actorPower = actor(G, ctx.playerID ?? null);
  if (actorPower === null || !belligerentsOf(war).includes(actorPower)) return INVALID_MOVE;
  // Rule 15.0: during maneuver the settlement belongs to the all-passed boundary (`passWarMove` calls this), so an earlier shortcut would end a war its owner is still fighting and is refused. Rule 15.5 makes a fallen primary capital end the maneuver immediately.
  const capitalFallen = warCapitalFallen(G, war);
  if (
    war.status === "maneuver" &&
    !capitalFallen &&
    war.peace === undefined &&
    !warAllPassed(war)
  ) {
    log(G, actorPower, "warResolveRefused", {reason: "not-all-passed"});
    return INVALID_MOVE;
  }

  const rawStart: unknown = G.flags.limitedWarAttackerStart;
  const attackerControlledAtStart = Array.isArray(rawStart)
    ? rawStart.filter((space): space is string => typeof space === "string")
    : typeof rawStart === "string" && rawStart.length > 0
      ? rawStart.split(",").filter(Boolean)
      : [];
  const agreedPeace = war.peace;
  const negotiatedRaw = agreedPeace?.kind === "negotiated" ? agreedPeace.conceding : G.flags.negotiatedPeace;
  const negotiatedPeace =
    negotiatedRaw === "attacker" || negotiatedRaw === "defender" ? negotiatedRaw : null;
  const trueFlag = (value: unknown): boolean => value === true || value === "true" || value === 1;
  const agreedWhitePeace = agreedPeace?.kind === "white";

  // 15.6: settle any capital occupied without a capture hook before classification.
  recordWarKnockouts(G);
  if (openKnockoutDisplacement(G, ctx, {treatyChoices})) return undefined;
  // 16.1.3(2): the defender wins by blockade at war's end [17.1]; compute the live blockade too, not only the flag.
  const defenderBlockading = trueFlag(G.flags.defenderBlockading) || blockadedAt(G, war.attacker, "17.1");
  const victory = classifyVictory(G, war, {
    attackerControlledAtStart,
    negotiatedPeace,
    whitePeace: agreedWhitePeace || trueFlag(G.flags.whitePeace),
    defenderBlockading,
  });

  if (treatyChoices !== undefined) {
    return settleWarImmediately(G, ctx, victory, treatyChoices);
  }

  // 16.1.4: "if players agreed on a specific treaty option, that agreement is binding", so apply it directly when no 16.1.6 knockout competes (a binding option is refused while knockouts exist).
  if (
    agreedPeace?.kind === "negotiated" &&
    agreedPeace.treaty !== undefined &&
    victory.allyKnockouts.length === 0 &&
    (victory.italyKnockout === undefined || victory.italyKnockout === null) &&
    isTreatyOptionId(agreedPeace.treaty.option)
  ) {
    const agreedSpaces = agreedPeace.treaty.spaces;
    const agreedChoice: TreatyChoice =
      agreedPeace.treaty.option === "territorialCession"
        ? {option: "territorialCession", ...(agreedSpaces !== undefined ? {spaces: [...agreedSpaces]} : {})}
        : agreedPeace.treaty.option === "righteousDefense" || agreedPeace.treaty.option === "colonialCession"
          ? {option: agreedPeace.treaty.option, ...(agreedSpaces !== undefined && agreedSpaces.length > 0 ? {space: agreedSpaces[0]} : {})}
          : {option: agreedPeace.treaty.option};
    return settleWarImmediately(G, ctx, victory, [agreedChoice]);
  }

  // Rule 16.2: the victor chooses treaty options interactively, and 16.1.6 keeps knockout options even in a white peace (each captor still imposes its option). With no printed order the primaries negotiate (16.1.6), the initiative order deciding if they cannot agree; no legal option settles at once.
  const pickCounts = treatyPickCounts(victory);
  const totalPicks = pickCounts.primary + pickCounts.knockout + pickCounts.loserKnockout;
  if (totalPicks > 0 && treatyOptionsFor(G, war, victory).length > 0) {
    // 16.1.6: no printed order exists for a two-sided white-peace knockout, so offer the choice (attacker-first is the fallback).
    if (needsWhitePeaceOrderChoice(victory) && openWhitePeaceOrder(G, ctx, victory)) return undefined;
    return beginInteractiveWarSettlement(G, ctx, victory);
  }
  return settleWarImmediately(G, ctx, victory, []);
};

export const passWarMove = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!G.war || power === null) return INVALID_MOVE;
  return recordWarPass(G, ctx, power);
};

/** Rule 14.0: the called ally decides; accepting joins as the old immediate call did, refusing applies the printed penalties and records the refusal so the ally is asked once. */
const resolveWarAllyConsent = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  accept: boolean,
  allianceSide?: AllianceSide,
  selectedCardId?: CardId,
): string | void => {
  const caller = pending.context?.caller;
  const ally = pending.context?.ally;
  if (!isPower(caller) || !isPower(ally)) return INVALID_MOVE;
  const war = G.war;
  if (!war || G.phase !== "wartime" || war.status !== "alliance" || G.battle) return INVALID_MOVE;

  if (accept) {
    const cardId = selectedCardId ??
      (typeof pending.context?.cardId === "string" ? (pending.context.cardId as CardId) : undefined);
    const statusQuo = pending.context?.statusQuo === true;
    // Re-run the live eligibility/join validation, so a card spent or a truce signed since the call is honoured.
    const joined = joinWarAsAlly(G, war, caller, ally, {cardId, statusQuo, allianceSide});
    if (!joined.applied) return INVALID_MOVE;
    // 33.2 Rapid Deployment: joining a war is entering it.
    if (ally === "UK") grantRapidDeployment(G, "limited");
    // Balance of Power: "one player (your choice) that you invited (and that joined) also draws a card"; record every invitee, the UK choosing one at settlement.
    if (caller === "UK" && (war.postWarDraws ?? []).includes("UK")) {
      war.postWarDrawCandidates = [...new Set([...(war.postWarDrawCandidates ?? []), ally])];
    }
    G.pending = null;
    return undefined;
  }

  const side =
    war.attacker === caller || war.attackerAllies.includes(caller)
      ? "attacker"
      : war.defender === caller || war.defenderAllies.includes(caller)
        ? "defender"
        : null;
  // Rule 14.0 exception: a refusal forced by a truce carries no penalty.
  const exemptForTruce = side !== null && joinBreaksTruce(G, war, ally, side);
  applyAllyRefusal(G, war, caller, ally, {exemptForTruce}, ctx);
  const refused = war.refusedAllies ?? (war.refusedAllies = []);
  if (!refused.includes(ally)) refused.push(ally);
  G.pending = null;
  return undefined;
};

export const callWarAlly = (G: ImperialElegyState, ctx: Ctx, ally: Power): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!G.war || power === null) return INVALID_MOVE;
  // One call at a time: the previous called ally must answer first.
  if (G.pending !== null) return INVALID_MOVE;
  // Rule 14.0: a caller may ask the same ally only once per war.
  if ((G.war.refusedAllies ?? []).includes(ally)) return INVALID_MOVE;
  // 33.2 Maintaining the Status Quo: a UK that is the war's primary defender may invite neutral players as well as allies during the alliance step.
  const statusQuo =
    power === "UK" && G.war.defender === "UK" && G.war.status === "alliance";
  // Rule 14.0: only a primary belligerent may call an ally, the ally must be in the same alliance box (or neutral under 33.2), and its joining card must be playable.
  const call = allyCallEligibility(G, G.war, power, ally, {
    statusQuo,
  });
  if (!call.ok) return INVALID_MOVE;
  // 8.4: a called ally must already be in the caller's alliance, or be a Status Quo neutral entering a box with room; checked anyway so no join path bypasses the cap.
  const callerSide = sideOfAllianceBox(G.powers[power].alliance);
  if (call.allianceSide === null && callerSide !== null && !canJoinAlliance(G, ally, callerSide)) {
    return INVALID_MOVE;
  }
  const acceptOptions: Array<{
    id: string;
    label: string;
    labelZh?: string;
    data?: Record<string, unknown>;
    secret?: boolean;
  }> = [];
  const choiceCardIds = warBudgetCardIds(G, ally).filter((cardId) =>
    allyCallEligibility(G, G.war, power, ally, {statusQuo, cardId}).ok,
  );
  const firstCardId = call.cardId;
  for (const cardId of choiceCardIds) {
    const cardCall = allyCallEligibility(G, G.war, power, ally, {statusQuo, cardId});
    if (!cardCall.ok) continue;
    const card = cardById(cardId);
    const additionalCard = cardId !== firstCardId;
    const cardLabel = `${card.title} (+${card.cp} CP)`;
    const cardLabelZh = `${card.titleZh}（+${card.cp} CP）`;
    if (cardCall.allianceSide !== null && declarationShiftDirection(
      G.powers[G.war.attacker].alliance,
      G.powers[ally].alliance,
    ) === null) {
      // Rule 8.2's both-neutral case lets the invited neutral choose its box when the attacker's chit gives no direction.
      for (const side of ["te", "ta"] as const) {
        if (!canJoinAlliance(G, ally, side)) continue;
        if (sideOfAllianceBox(G.powers[G.war.attacker].alliance) === side) continue;
        acceptOptions.push({
          id: additionalCard ? `accept:${cardId}:${side}` : `accept:${side}`,
          label: `Join ${powerLabel(power)} using ${cardLabel} and shift into the ${
            side === "te" ? "Triple Entente" : "Triple Alliance"
          } box`,
          labelZh: `打出${cardLabelZh}加入${POWER_DEFS[power].nameZh}并转入${
            side === "te" ? "协约国" : "同盟国"
          }阵营`,
          data: {allianceSide: side, cardId},
        });
      }
      continue;
    }
    acceptOptions.push({
      id: additionalCard ? `accept:${cardId}` : "accept",
      label: `Join the war with ${powerLabel(power)} using ${cardLabel}`,
      labelZh: `打出${cardLabelZh}与${POWER_DEFS[power].nameZh}并肩参战`,
      data: {cardId},
    });
  }
  if (acceptOptions.length === 0) return INVALID_MOVE;
  // The call is public; the accept/refuse choice is private to the called ally (`playerView` hides options/context).
  openDecision(G, ctx, {
    kind: "warAllyConsent",
    power: ally,
    prompt: call.allianceSide !== null
      ? "Maintaining the Status Quo: the UK invites you to join the war"
      : "A player ally has called you to war",
    promptZh: call.allianceSide !== null
      ? "维持现状：英国邀请你参战"
      : "一位玩家盟友召唤你参战",
    promptArgs: {
      caller: power,
      callerLabel: powerLabel(power),
      ally,
      allyLabel: powerLabel(ally),
      side: call.side ?? "",
      warAim: G.war.warAim ?? "",
      statusQuo: call.allianceSide !== null,
    },
    options: [
      ...acceptOptions,
      {id: "refuse", label: "Refuse the call (rule 14.0 penalties)", labelZh: "拒绝召唤（适用 14.0 惩罚）"},
    ],
    context: {
      caller: power,
      ally,
      side: call.side,
      cardId: call.cardId,
      budget: call.budget,
      warStartedTurn: G.war.startedTurn,
      statusQuo: call.allianceSide !== null,
      allianceSide: call.allianceSide,
    },
    blocking: true,
  });
  log(G, power, "allyCalledToWar", {
    ally,
    side: call.side ?? "",
    statusQuo: call.allianceSide !== null,
  });
  return undefined;
};

// ------------------------------------------------------------------ Balance of Power
/** UK home card 4, the declaration-response card. */
export const BALANCE_OF_POWER_CARD: CardId = "IE-H-UK-4";
/** "Otto von Bismarck": Balance of Power "cannot be played in response to" it. */
export const BISMARCK_CARD: CardId = BISMARCK_HOME_CARD;

/** The Ottoman naval base in the Eastern Mediterranean the Balance of Power card hands the UK on entering the war to help the Ottomans; Rhodes is the printed base, looked up data-driven. */
export const ottomanEasternMedBase = (G: ImperialElegyState): SpaceId | null => {
  const base = Object.values(SPACES).find(
    (space) =>
      space.type === "navalBase" &&
      space.home === "OT" &&
      (space.ports ?? []).includes("eastern-mediterranean") &&
      G.spaces[space.id]?.control === "OT",
  );
  return base?.id ?? null;
};

/** Rule 14.2.1 / the UK Balance of Power home card: gain 1 stability, and if the defender agrees become the defending primary (using the card's CP for the war budget), with the end-of-war draw and the Ottoman Eastern Med naval base. Live path for the intervention half; the plain event (1 stability, draw a card) stays `playCard`. */
export const playBalanceOfPower = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  const war = G.war;
  if (power !== "UK" || !war) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  if (G.phase !== "wartime") return INVALID_MOVE;
  if (war.status !== "warAim" && war.status !== "alliance") return INVALID_MOVE;
  if (war.defenderSetupDone === true) return INVALID_MOVE;
  const uk = G.powers.UK;
  const balanceInHand = uk.hand.includes(BALANCE_OF_POWER_CARD);
  // A UK bot's selected home card (Sun Never Sets) is still unplayed in hand: its
  // substitute Balance of Power uses that slot instead of being played from hand.
  const activeHome = uk.selectedHomeCard !== null
    ? uk.selectedHomeCard
    : uk.hand.find((id) => cardById(id).kind === "home") ?? null;
  const reserveBalance = !balanceInHand
    && uk.homeCards.includes(BALANCE_OF_POWER_CARD)
    && (isBotPower(G, "UK") || uk.flags?.isBot === true)
    && uk.flags.homeCardPlayedTurn !== G.turn
    && activeHome !== null
    && activeHome !== BALANCE_OF_POWER_CARD
    && uk.hand.includes(activeHome);
  if (!balanceInHand && !reserveBalance) return INVALID_MOVE;
  // "Play when another player declares war": the UK cannot answer its own.
  if (war.attacker === "UK") return INVALID_MOVE;
  if (belligerentsOf(war).includes("UK")) return INVALID_MOVE;
  // "Cannot be played in response to Otto von Bismarck."
  if (war.declarationCard === BISMARCK_CARD) return INVALID_MOVE;
  // 15.4.2: an unaided non-player defender has no player to accept, so no decision opens (13.4.2 is the only route to a defending player).
  if (!isPower(war.defender)) return INVALID_MOVE;
  // Rule 13.5: the UK cannot enter a war against a power it holds a truce with.
  if (joinBreaksTruce(G, war, "UK", "defender")) return INVALID_MOVE;
  // 8.1.2: a power inside an alliance box cannot join the other side.
  const ukSide = sideOfAllianceBox(G.powers.UK.alliance);
  if (ukSide !== null && ukSide === sideOfAllianceBox(G.powers[war.attacker].alliance)) {
    return INVALID_MOVE;
  }
  const defender = war.defender;
  // The card is spent either way ("If the defender does not agree draw a card").
  if (reserveBalance) {
    uk.hand = uk.hand.filter((id) => id !== activeHome);
    uk.flags.homeCardThisTurn = BALANCE_OF_POWER_CARD;
  } else {
    uk.hand = uk.hand.filter((id) => id !== BALANCE_OF_POWER_CARD);
  }
  if (uk.selectedHomeCard === BALANCE_OF_POWER_CARD || reserveBalance) uk.selectedHomeCard = null;
  uk.flags.homeCardPlayedTurn = G.turn;
  uk.flags.homeCardPlayedId = BALANCE_OF_POWER_CARD;
  changeStability(G, "UK", 1, ctx);
  log(G, "UK", "balanceOfPower", {result: "offered", defender});
  openDecision(G, ctx, {
    kind: "balanceOfPower",
    power: defender,
    prompt: "The UK offers to become the primary belligerent on your side",
    promptZh: "英国提出成为你方的主要交战国",
    promptArgs: {card: BALANCE_OF_POWER_CARD, uk: "UK", defender},
    options: [
      {id: "accept", label: "Accept the UK's aid (it becomes the primary defender)", labelZh: "接受英国的援助（英国成为主要防御方）"},
      {id: "decline", label: "Decline (the UK draws a card)", labelZh: "拒绝（英国抽一张牌）"},
    ],
    context: {warStartedTurn: war.startedTurn, defender},
    blocking: true,
  });
  return undefined;
};

/** The defender's answer to Balance of Power; also the `declinePending` path. */
const resolveBalanceOfPower = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  accept: boolean,
): string | void => {
  const war = G.war;
  if (!war || pending.kind !== "balanceOfPower") return INVALID_MOVE;
  const defender = typeof pending.context?.defender === "string" ? pending.context.defender : null;
  if (!isPower(defender) || war.defender !== defender) return INVALID_MOVE;
  if (war.status !== "warAim" && war.status !== "alliance") return INVALID_MOVE;
  if (belligerentsOf(war).includes("UK")) return INVALID_MOVE;
  if (!accept) {
    G.pending = null;
    drawCards(G, ctx, "UK", 1);
    log(G, "UK", "balanceOfPower", {result: "declined", defender});
    return undefined;
  }
  // 14.1: the UK becomes the defending primary if the defender accepts; the original defender stays as an ally, so the settlement helpers keep their invariants.
  if (joinBreaksTruce(G, war, "UK", "defender")) return INVALID_MOVE;
  // 14.2.1: only the initially attacked power shifts, so its 8.2 choice is settled
  // under its own name before primacy moves to the UK (otherwise the open choice would
  // sit with an ally that `chooseAllianceShift` never accepts).
  settleDefenderShiftChoice(G, war);
  war.defenderAllies = [defender, ...war.defenderAllies.filter((power) => power !== defender)];
  war.defender = "UK";
  war.defenderSetupDone = false;
  war.budgets.UK = warBudgetFor(G, "UK", cardById(BALANCE_OF_POWER_CARD).cp);
  war.postWarDraws = [...new Set<Power>([...(war.postWarDraws ?? []), "UK"])];
  G.powers.UK.flags.balanceOfPower = true;
  // 33.2 Rapid Deployment: entering a war grants the free naval movement.
  grantRapidDeployment(G, "limited");
  // "Additionally, if intervening to help the Ottomans, take control of an Ottoman naval base in the Eastern Mediterranean as soon as you enter the war."
  let navalBase: SpaceId | null = null;
  if (defender === "OT") {
    navalBase = ottomanEasternMedBase(G);
    if (navalBase !== null) setSpaceControl(G, navalBase, "UK");
  }
  G.pending = null;
  log(G, "UK", "balanceOfPower", {
    result: "accepted",
    defender,
    navalBase: navalBase ?? "",
  });
  return undefined;
};

/** Rule 14.0: minor allies join their caller's side for free. */
export const callWarMinor = (G: ImperialElegyState, ctx: Ctx, minor: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!G.war || power === null) return INVALID_MOVE;
  const joined = joinWarAsMinor(G, G.war, power, minor);
  return joined.applied ? undefined : INVALID_MOVE;
};

// ------------------------------------------------------------------ Great War
/** Rule 32.4: declare war on a neutral non-player during the Great War — free, at any point in the declaring player's impulse (the ensuing land battle is the ordinary 1-CP action). It places the opposing alliance's marker in its home and records it in `G.gw.nonPlayerBelligerents`, and a neutral player with a marker there is asked to join (`gwNonPlayerJoin`). A unified Italy needs 32.2 entry via `enterGwAlly`; 32.1 excludes the US. */
export const gwDeclareWarOnNonPlayer = (
  G: ImperialElegyState,
  ctx: Ctx,
  target: string,
  preferredAlly?: Power | null,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  const check = checkGwNonPlayerDeclaration(G, power, target);
  if (!check.ok || check.info === undefined) return INVALID_MOVE;
  const side = opposingSide(G, power);
  if (side === null) return INVALID_MOVE;
  let joinQueue: Power[] = [];
  if (check.info.kind === "major") {
    // 32.1 keeps the US out; the only non-player major 32.4 can reach is a unified, neutral Italy.
    const entry = enterGwAlly(G, ctx, "IT", side, {independent: true});
    if (!entry.ok) return INVALID_MOVE;
    setItalyAllianceBox(G, side === "te" ? "teCommitted" : "taCommitted");
    const ally = chooseOpposingMarkerOwner(G, side, preferredAlly, ctx);
    recordGwNonPlayerBelligerent(G, power, "IT", side, ally, check.info.spaces);
  } else {
    const declared = declareGwWarOnMinor(G, ctx, power, target, preferredAlly);
    if (!declared.ok) return INVALID_MOVE;
    joinQueue = declared.joinQueue ?? [];
  }
  if (joinQueue.length === 0) joinQueue = gwNonPlayerJoinCandidates(G, target);
  if (joinQueue.length > 0) {
    openGwNonPlayerJoinDecision(G, ctx, target, side, joinQueue);
  }
  return undefined;
};

export const endGwPlanningMove = (G: ImperialElegyState, ctx: Ctx): string | void => {
  if (!G.gw) return INVALID_MOVE;
  // A scenario opening on the planning step deals the GW cards and budgets; its first move starts the maneuver, and every bot client may send it in the same tick, so later ones are already satisfied.
  if (G.phase === "gwManeuver") return undefined;
  if (G.phase !== "gwPlanning") return INVALID_MOVE;
  const res = startGwManeuver(G, ctx);
  if (!res.ok) return INVALID_MOVE;
  eventsOf(ctx).setPhase("gwManeuver");
  return undefined;
};

/** 25.7: an alliance sets its own GW impulse order during GW turn 0 planning. The printed step is secret and simultaneous; one member of each alliance submits its permutation privately and it is applied immediately, while an alliance that never submits keeps 4.3 seat order. The maneuver step reveals the result. */
export const chooseGwOrder = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "te" | "ta",
  order: readonly Power[],
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "gwPlanning" || !G.gw || G.pending !== null) return INVALID_MOVE;
  if (scenarioOf(G).special.gwTutorial !== undefined) return INVALID_MOVE;
  if (G.gw.turn !== 0) return INVALID_MOVE;
  const members = side === "te" ? G.gw.te : G.gw.ta;
  if (!members.includes(power)) return INVALID_MOVE;
  if (!setGwOrderChoice(G, side, order)) return INVALID_MOVE;
  return undefined;
};

export const gwPass = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!hasLiveGwImpulse(G)) {
    // Pre-27.1 pass guard: active seat, no open decision, and the printed Exhaustion/"cannot pass" restriction.
    if (G.phase !== "gwManeuver" || !G.gw || power === null || power !== G.activePower) return INVALID_MOVE;
    if (G.pending !== null || G.battle !== null) return INVALID_MOVE;
    const heldCard = G.powers[power].gwCard;
    if (heldCard && passRestriction(G, power, [heldCard]).forced) return INVALID_MOVE;
  } else {
    if (power === null || !G.gw) return INVALID_MOVE;
    const blocked = gwFinishImpulseProblem(G, power);
    // 27.1/27.2: the bonus action a card buys is the seat's action; once played the impulse is complete, and its pass is the printed exit even if a post-dice response (GW-06) left `bonusPending` set. Only that flag is tolerated.
    const completed = blocked === "bonusPending" && currentGwImpulse(G, power).acted === true;
    if (blocked !== null && !completed) {
      // 30.0: an eliminated power leaves the war at once, but a seat eliminated with its impulse open is still `G.activePower` and must wind down a slot that now belongs to its alliance's bonus impulse (25.7.1 / 30.1); ending it is the printed outcome, or the maneuver stalls.
      if (G.powers[power]?.eliminated === true && G.pending === null && G.battle === null) {
        return advanceGwImpulse(G, ctx).ok ? undefined : INVALID_MOVE;
      }
      log(G, power, "gwPassRefused", {reason: blocked, acted: currentGwImpulse(G, power).acted, order: String(G.gw.order[G.turnIndex])});
      return INVALID_MOVE;
    }
  }
  const impulse = currentGwImpulse(G, power);
  const major = gwAllyImpulseFor(G, power);
  markSuperiorStaffWorkGwImpulse(G);
  // The shared guard distinguishes ending a completed action from passing an unused impulse, and enforces the budget / Exhaustion / card-bonus gates. 33.1 Superior Staff Work: a GW first impulse that ends without the free deploy forfeits it.
  if (
    power === "GE" && major === null && !G.gw.neutralImpulses &&
    G.powers.GE.flags.superiorStaffWorkGwUsed !== true &&
    G.gw.belligerents.includes("GE")
  ) {
    if (superiorStaffWorkGwFreeDeploy(G)) {
      log(G, "GE", "superiorStaffWorkDeclined", {scope: "gw"});
    }
    G.powers.GE.flags.superiorStaffWorkGwUsed = true;
  }
  // 25.7.1: passing an optional bonus slot does not pass the player's normal slot too.
  if (!impulse.acted && !G.gw.neutralImpulses) {
    if (major !== null) (G.gw.majorPassed ??= {})[major] = true;
    else if (G.gw.order[G.turnIndex] !== "bonus") G.powers[power].flags.passedGw = true;
  }
  // GW-10: the chosen event "takes effect at the end of this impulse", i.e. now.
  activateGwExhaustion(G);
  // `advanceGwImpulse` ends the step once every belligerent has passed, after giving an entered US/Italy its impulse (26.3).
  const next = advanceGwImpulse(G, ctx);
  if (!next.ok) return INVALID_MOVE;
  if (next.kind === "end") {
    G.phase = "gwWinter";
    eventsOf(ctx).setPhase("gwWinter");
  }
  return undefined;
};

export const gwDraft = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  markSuperiorStaffWorkGwImpulse(G);
  const res = performGwManeuver(G, ctx, {kind: "draft", power, space});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwRefit = (G: ImperialElegyState, ctx: Ctx, unitId: string): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  markSuperiorStaffWorkGwImpulse(G);
  const res = performGwManeuver(G, ctx, {kind: "refit", power, unitId});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwRefitFleet = (G: ImperialElegyState, ctx: Ctx, unitId: string): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (power === null) return INVALID_MOVE;
  const res = performGwManeuver(G, ctx, {kind: "refitFleet", power, unitId});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwEliteCorps = (G: ImperialElegyState, ctx: Ctx, unitId: string): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (power === null) return INVALID_MOVE;
  const res = performGwManeuver(G, ctx, {kind: "eliteCorps", power, unitId});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwDeploy = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId,
  unitId?: string,
  unitIds?: string[],
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  // The shared allowance keeps the free staff action outside the budget action and the card bonus.
  markSuperiorStaffWorkGwImpulse(G);
  // 15.2.3 / 27.5: one deploy places up to the half-industry allowance (1–3); naming no unit gets the whole allowance.
  const res = performGwManeuver(G, ctx, {kind: "deploy", power, space, unitId, unitIds});
  if (!res.ok) return INVALID_MOVE;
  return undefined;
};

export const gwMarch = (G: ImperialElegyState, ctx: Ctx, unitId: string | string[], to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  markSuperiorStaffWorkGwImpulse(G);
  const unitIds = typeof unitId === "string" ? [unitId] : unitId;
  const res = performGwManeuver(G, ctx, {kind: "march", power, unitIds, to});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwRail = (G: ImperialElegyState, ctx: Ctx, unitId: string | string[], to: SpaceId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  markSuperiorStaffWorkGwImpulse(G);
  const unitIds = typeof unitId === "string" ? [unitId] : unitId;
  const res = performGwManeuver(G, ctx, {kind: "rail", power, unitIds, to});
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwJointNaval = (
  G: ImperialElegyState,
  ctx: Ctx,
  ally: Power,
  unitIds: string[],
  allyUnitIds: string[],
  to: SpaceId,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (G.phase !== "gwManeuver" || !G.gw || power === null) return INVALID_MOVE;
  // 3.4.1: `performGwManeuver` raises the controller's permission decision before the budget is spent.
  markSuperiorStaffWorkGwImpulse(G);
  const res = performGwManeuver(G, ctx, {kind: "jointNaval", power, ally, unitIds, allyUnitIds, to});
  if (!res.ok && res.pending === true) return undefined;
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwTransferBudget = (G: ImperialElegyState, ctx: Ctx, to: Power, amount: number): string | void => {
  const playerID = ctx.playerID ?? null;
  const from = actor(G, playerID);
  if (G.phase !== "gwPlanning" || !G.gw || from === null) return INVALID_MOVE;
  const res = transferGwBudget(G, ctx, from, to, amount);
  return res.ok ? undefined : INVALID_MOVE;
};

/** 26.2: the US's own one-CP planning transfer, performed by a player on its side; `transferGwMajorBudget` owns the alliance, LoC and once-per-turn checks and debits `G.gw.usBudget`. */
export const gwUsTransferBudget = (G: ImperialElegyState, ctx: Ctx, to: Power, amount = 1): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.phase !== "gwPlanning" || !G.gw || !G.gw.usIn || G.pending !== null) return INVALID_MOVE;
  const usSide = G.flags.usSide === "te" || G.flags.usSide === "ta" ? G.flags.usSide : null;
  const playerSide = G.gw.te.includes(power) ? "te" : G.gw.ta.includes(power) ? "ta" : null;
  if (usSide === null || playerSide !== usSide) return INVALID_MOVE;
  const res = transferGwMajorBudget(G, ctx, to, amount);
  return res.ok ? undefined : INVALID_MOVE;
};

/** 26.1: give one faceup GW combat card to an ally during planning. */
export const gwGiftCombatCard = (
  G: ImperialElegyState,
  ctx: Ctx,
  to: Power,
  cardId: CardId,
): string | void => {
  const playerID = ctx.playerID ?? null;
  const from = actor(G, playerID);
  if (G.phase !== "gwPlanning" || !G.gw || from === null) return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  const res = giftGwCombatCard(G, from, to, cardId);
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwRevealCombat = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (!G.gw || power === null) return INVALID_MOVE;
  if (G.phase !== "gwPlanning" && G.phase !== "gwManeuver") return INVALID_MOVE;
  if (G.pending !== null) return INVALID_MOVE;
  const res = revealGwCombatCard(G, power);
  return res.ok ? undefined : INVALID_MOVE;
};

export const gwEndTurn = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const power = actor(G, ctx.playerID ?? null);
  if (!hasLiveGwImpulse(G)) {
    // Legacy states skip the maneuver turn the old way (no neutral event impulses pre-27.4); the 27.1 end-condition guard still applies.
    if (power === null || !gwCanEndTurn(G, power)) return INVALID_MOVE;
    activateGwExhaustion(G);
    resolveGwNonPlayerEliminations(G, ctx);
    G.phase = "gwWinter";
    eventsOf(ctx).setPhase("gwWinter");
    return undefined;
  }
  if (power === null || !gwCanEndTurn(G, power)) return INVALID_MOVE;
  activateGwExhaustion(G);
  resolveGwNonPlayerEliminations(G, ctx);
  const next = beginGwNeutralImpulses(G, ctx);
  if (next.kind === "end") {
    G.phase = "gwWinter";
    eventsOf(ctx).setPhase("gwWinter");
  }
  return undefined;
};

/** 29.0: retry the winter resolution when the winter hook could not finish it; the hook runs before any player can act, so a stalled winter has no other way out. `resolveGwWinter`'s `gw.winter` sentinel makes a rerun safe. */
export const gwResolveWinter = (G: ImperialElegyState, ctx: Ctx): string | void => {
  if (!G.gw || G.phase !== "gwWinter") return INVALID_MOVE;
  // An open decision is answered with `resolvePending`; the phase hook resumes the winter from there.
  if (G.pending !== null) return INVALID_MOVE;
  const res = resolveGwWinter(G, ctx);
  if (!res.ok) return INVALID_MOVE;
  resolveGwNonPlayerEliminations(G, ctx);
  // resolveGwWinter moves G.phase out of the winter; widen it so TS drops the narrowed type.
  const phaseAfter = G.phase as GamePhase;
  if (!res.ended && phaseAfter === "gwPlanning") eventsOf(ctx).setPhase("gwPlanning");
  return undefined;
};

// ------------------------------------------------------------------ GW cards

/** GW cards never enter the action discard (it is reshuffled into the action deck); they go to the separate Great War discard. */
const discardGwCard = (G: ImperialElegyState, cardId: CardId): void => {
  if (!G.gw) return;
  const pile = G.gw.discard ?? (G.gw.discard = []);
  pile.push(cardId);
};

export const playGwCardMove = (G: ImperialElegyState, ctx: Ctx, mode: "event" | "cp"): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || !G.gw || (mode !== "event" && mode !== "cp")) return INVALID_MOVE;
  if (gwCardProblem(G, power, mode) !== null) return INVALID_MOVE;
  const p = G.powers[power];
  const cardId = p.gwCard;
  if (!cardId) return INVALID_MOVE;
  const card = cardById(cardId);
  const isGw05Event = cardId === "IE-GW-05" && mode === "event";
  // Check before touching `gwCard`: an illegal GW-05 event leaves the card in hand for its battle reroll.
  if (isGw05Event && !canPlayGw05Event(G, power)) return INVALID_MOVE;
  if (isGw05Event) G.flags.gw05PlayedImpulse = gwImpulseKey(G);
  const mandatory = cardId === "IE-GW-10";
  const legacy = !hasLiveGwImpulse(G);
  const bonus = !G.gw.neutralImpulses && (mode === "cp" || mandatory);
  // 27.1/27.2: the card is played faceup and read out, so the play is a public line (12.0/12.1), as in `playCard`.
  log(G, power, "gwCardPlayed", {card: cardId, mode: bonus ? "bonus" : "event"});
  noteGwCard(G, power, cardId, bonus);
  p.gwCard = null;
  // The played card is no longer faceup; remove only this power's stale entry.
  clearFaceupCombat(G, power);
  G.resolvingCard = cardId;
  if (mode === "cp" && (legacy || !mandatory)) {
    // 27.2: spend the bonus immediately as a separate action, not banked CP; pre-27.1 states bank the printed CP.
    if (legacy) p.gwBudget = (p.gwBudget ?? 0) + card.cp;
    if (removesAfterPlay(G, cardId)) G.removed.push(cardId);
    else discardGwCard(G, cardId);
    G.resolvingCard = null;
    return;
  }
  const done = resolveCard(G, ctx, power, card);
  // A GW event is consumed as soon as it is played, even when its effect opens a decision, so `finalizePendingCard` must not discard it. GW #2 asks for its own removal.
  const removeNow = removesAfterPlay(G, cardId) || G.flags.gwRemoveAfterEvent === cardId;
  if (G.flags.gwRemoveAfterEvent === cardId) G.flags.gwRemoveAfterEvent = "";
  if (removeNow) removeCard(G, cardId);
  else if (cardId === "IE-GW-01" || cardId === "IE-GW-02") {
    // Printed face: "place this card in front of the active player as a reminder
    // and discard it at the end of the active players next turn." Held on the
    // player's public reminder row (out of GW discard) until `beginGwTurn`
    // releases it after its due turn ends.
    const reminders = (p.reminders ??= []);
    if (!reminders.includes(cardId)) reminders.push(cardId);
    (G.gw.gwReminderDue ??= {})[cardId] = (G.gw.turn ?? 0) + 1;
  } else discardGwCard(G, cardId);
  if (!done || G.pending !== null) {
    G.flags.pendingCard = cardId;
    G.flags.pendingMandatory = card.type === "mandatory";
    G.flags.pendingGwCard = true;
    return;
  }
  G.resolvingCard = null;
  return;
};

// ------------------------------------------------------------------ response cards

// The response-card windows and their per-card gates live in `engine/responseWindows.ts`
// so the reservation drain in `effects.ts` can ask the same question at the
// moment a window opens; every name is re-exported here for the board and tests.
export {
  IMMEDIATE_TRIGGER_RESPONSES,
  PRINTED_RESPONSE_POWERS,
  RESERVABLE_RESPONSE_CARDS,
  RESPONSE_BATTLE_WINDOW_CARDS,
  printedResponsePower,
  responseCardEligibility,
  responseWindowFor,
  triggeredResponseWindowOpen,
} from "./engine/responseWindows";
export type {ResponseBlockReason, ResponseEligibility} from "./engine/responseWindows";

export const playResponseCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  if (!G.powers[power].hand.includes(cardId)) return INVALID_MOVE;
  if (lockedThisImpulse(G, power, cardId)) return INVALID_MOVE;
  if (!responseCardEligibility(G, power, cardId).ok) return INVALID_MOVE;
  // The settle body is shared with the reserved-response drain (`effects.ts`),
  // so a manual play and a reserved one cannot diverge.
  settleResponseCard(G, ctx, power, cardId);
  return undefined;
};

/**
 * Reserve a response card for its printed window (9.1.3), so the seat that holds
 * it does not have to race the acting player's first click.  The reservation is
 * private (the `flags` bag never reaches another seat) and is settled by
 * `effects.ts#fireReservedResponses` at the next window that its own printed gate
 * accepts.
 *
 * The gate here is deliberately *not* `responseCardEligibility`: A54's printed
 * window is the Ottoman impulse, so it is refused for the UK during the UK's own
 * impulse — exactly when the UK has to reserve it.  Only the card's *kind* and
 * the seat's own impulse are checked; the printed gate is asked again at fire
 * time (`responseCardEligibility` there), which is where A54's Young Turks
 * clause and A41/A98's Great War clause take effect.
 */
export const reserveResponse = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  // A reservation is committed inside the seat's own impulse.  The action phase is
  // the ordinary window; a wartime maneuver impulse (A023/A024/A063) and the GW
  // maneuver step are the others the engine fires at.  A064's alliance step has no
  // fire point, so it is not offered (`RESERVABLE_RESPONSE_CARDS`).
  if (G.phase === "action" || G.phase === "gwManeuver") {
    // Same active-seat test as the fire points (A41/A98/A54 may be held by any seat).
    if (G.activePower !== power) return INVALID_MOVE;
  } else if (G.phase === "wartime") {
    if (G.war?.status !== "maneuver" || G.activePower !== power) return INVALID_MOVE;
  } else {
    return INVALID_MOVE;
  }
  if (!isCardId(cardId)) return INVALID_MOVE;
  if (!G.powers[power].hand.includes(cardId)) return INVALID_MOVE;
  if (!RESERVABLE_RESPONSE_CARDS(cardId)) return INVALID_MOVE;
  if (!setReservedResponse(G.powers[power].flags, cardId)) return INVALID_MOVE;
  log(G, power, "reservedResponse", {card: cardId});
  return undefined;
};

export const cancelReservedResponse = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  // Cancel accepts the same windows as `reserveResponse`.
  if (G.phase === "action" || G.phase === "gwManeuver") {
    if (G.activePower !== power) return INVALID_MOVE;
  } else if (G.phase === "wartime") {
    if (G.war?.status !== "maneuver" || G.activePower !== power) return INVALID_MOVE;
  } else {
    return INVALID_MOVE;
  }
  if (!isCardId(cardId)) return INVALID_MOVE;
  if (!clearReservedResponse(G.powers[power].flags, cardId)) return INVALID_MOVE;
  log(G, power, "cancelReservedResponse", {card: cardId});
  return undefined;
};

/**
 * The Victoria bot's Impulsive Ruler (v2, p. 15).  The printed card is a mandatory
 * response whose window opens on a WTT increase; the sheet replaces it for bots with
 * a die: [1-3] the WTT rises by 1 and the bot draws a replacement, resolving it if it
 * is the active seat; [4-6] the active seat plays the card for 2 CP, otherwise it is
 * discarded without effect.  Bot-only, and only on the Victoria profile: the printed
 * response path stays the Rule 34 answer.
 */
export const botImpulsiveRuler = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || G.pending !== null) return INVALID_MOVE;
  if (G.phase !== "action" && G.phase !== "wartime" && G.phase !== "gwManeuver") return INVALID_MOVE;
  if (G.powers[power].flags?.isBot !== true && !isBotPower(G, power)) return INVALID_MOVE;
  if (botProfileOf(G) !== "victoria") return INVALID_MOVE;
  const p = G.powers[power];
  if (!p.hand.includes("IE-A105")) return INVALID_MOVE;
  const die = randomIndex(ctx, 6) + 1;
  p.hand = p.hand.filter((id) => id !== "IE-A105");
  if (die <= 3) {
    // "Increase the WTT by 1. Then draw a replacement card and, if they are the
    // active player and have yet to resolve a card, resolve it."
    changeWtt(G, 1, ctx, "IE-A105");
    drawCards(G, ctx, power, 1);
    log(G, power, "impulsiveRuler", {wtt: G.wtt, roll: die, profile: "victoria"});
    if (G.activePower === power && !impulseAlreadyUsed(G, power)) {
      const next = p.hand[0];
      if (next !== undefined && playCard(G, ctx, next, "event") !== INVALID_MOVE) return undefined;
    }
    return undefined;
  }
  if (G.activePower === power && G.cpRemaining === 0 && !impulseAlreadyUsed(G, power)) {
    // "The active player plays the card for 2 CP without resolving the event."
    G.cpRemaining = 2;
    G.impulseCard = "IE-A105";
    G.impulseCardCp = 2;
    p.flags.impulseCpBudget = 2;
    p.flags.actionCpSpentThisImpulse = true;
    if (G.phase === "action") G.passed = [];
    log(G, power, "impulsiveRuler", {wtt: G.wtt, roll: die, profile: "victoria", mode: "cp"});
    return undefined;
  }
  discardCard(G, power, "IE-A105", "impulsiveRulerDiscard");
  log(G, power, "impulsiveRuler", {wtt: G.wtt, roll: die, profile: "victoria", mode: "discard"});
  return undefined;
};

// ------------------------------------------------------------------ card economy
export const saveCard = (G: ImperialElegyState, ctx: Ctx, cardId: CardId): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null || (G.phase !== "action" && G.phase !== "end")) return INVALID_MOVE;
  const p = G.powers[power];
  if (!p.hand.includes(cardId)) return INVALID_MOVE;
  const card = cardById(cardId);
  if (card.kind === "home" || card.type === "mandatory" || card.type === "mandatoryResponse") return INVALID_MOVE;
  const current = String(p.flags.savedCards ?? "").split(",").filter(Boolean);
  const limit = power === "UK" ? 2 : 1;
  let next: string[];
  if (current.includes(cardId)) next = current.filter((id) => id !== cardId);
  else next = [...current, cardId].slice(-limit);
  p.flags.savedCards = next.join(",");
  log(G, power, "saveCard", {card: cardId, saved: next.includes(cardId)});
  return undefined;
};

// ------------------------------------------------------------------ influence track
/** 33.3 The Third Republic grants FR 2 free CP "at the beginning of the alliance resolution step … that may immediately spend on alliance track actions [12.7]" — a printed exception to 15.2, since the rule names the moment and the action. */
const frRepublicMpitAvailable = (G: ImperialElegyState, power: Power): boolean =>
  power === "FR"
  && Number(G.flags.frAllianceCpTurn ?? -1) === G.turn
  && Number(G.flags.frAllianceCp ?? 0) > 0;

/** 33.3: FR still has Third Republic CP to spend this turn and is alive. */
const frThirdRepublicCpWindow = (G: ImperialElegyState): boolean =>
  G.powers.FR?.government === "thirdRepublic"
  && !G.powers.FR.eliminated
  && Number(G.flags.frAllianceCpTurn ?? -1) === G.turn
  && Number(G.flags.frAllianceCp ?? 0) > 0;

const MPIT_TRACKS: readonly ("te" | "ta" | "neutral")[] = ["te", "ta", "neutral"];

/** 12.7: one option per legal (power, track) placement, plus the printed "done". */
const thirdRepublicCpOptions = (G: ImperialElegyState): PendingOption[] => {
  const left = Number(G.flags.frAllianceCp ?? 0);
  const options: PendingOption[] = [];
  for (const target of POWERS) {
    // 12.7 influences a power's track; an eliminated power has left the game.
    if (!G.powers[target] || G.powers[target].eliminated) continue;
    for (const track of MPIT_TRACKS) {
      options.push(option(
        `place:${target}:${track}`,
        `Place ${POWER_DEFS[target].name} ${track === "te" ? "Triple Entente" : track === "ta" ? "Triple Alliance" : "Neutrality"} influence (1 free CP)`,
        {target, track},
        false,
        `放置 ${POWER_DEFS[target].nameZh} 的${track === "te" ? "协约国" : track === "ta" ? "同盟国" : "中立"}影响力（1 点免费 CP）`,
      ));
    }
  }
  options.push(option(
    "done",
    `Done (${left} free CP lapse)`,
    undefined,
    false,
    `完成（${left} 点免费 CP 作废）`,
  ));
  return options;
};

/** Apply one Third Republic placement, shared by the window option and any direct move. */
const applyThirdRepublicMpitPlacement = (
  G: ImperialElegyState,
  target: Power,
  track: "te" | "ta" | "neutral",
): string | void => {
  if (!G.powers[target] || G.powers[target].eliminated) return INVALID_MOVE;
  const left = Number(G.flags.frAllianceCp ?? 0);
  if (left <= 0) return INVALID_MOVE;
  G.flags.frAllianceCp = left - 1;
  G.powers[target].mpit[track] += 1;
  log(G, "FR", "mpitPlaced", {target, track, free: true});
  return undefined;
};

export const placeMpit = (G: ImperialElegyState, ctx: Ctx, target: Power, track: "te" | "ta" | "neutral"): string | void => {
  const playerID = ctx.playerID ?? null;
  // 12.7's influence action is a 12.1 peacetime action that 15.2 and 27.5 do not offer once a war replaces the action list — except 33.3's printed Third Republic grant, spent here.
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  // 12.7's influence action is a 12.1 peacetime action that 15.2 and 27.5 do not offer once a war replaces the action list — except 33.3's printed Third Republic grant, spent here.
  if (!frRepublicMpitAvailable(G, power)) {
    if (requireActionFamily(G, "placeMpit") === INVALID_MOVE) return INVALID_MOVE;
  }
  const active = requireActive(G, ctx, playerID);
  if (active === INVALID_MOVE) return INVALID_MOVE;
  if (!G.powers[target]) return INVALID_MOVE;
  if (track !== "te" && track !== "ta" && track !== "neutral") return INVALID_MOVE;
  // 33.3 The Third Republic: FR's 2 free CP are spendable only on alliance track actions, in the turn granted.
  const freeCp = Number(G.flags.frAllianceCp ?? 0);
  let free = false;
  if (frRepublicMpitAvailable(G, power)) {
    G.flags.frAllianceCp = freeCp - 1;
    free = true;
  } else {
    const paid = requireCp(G, ctx, playerID, 1);
    if (paid === INVALID_MOVE) return INVALID_MOVE;
  }
  G.powers[target].mpit[track] += 1;
  log(G, power, "mpitPlaced", {target, track, free});
  return undefined;
};

/** 22.2: spend one of the two free CP an Italian unification winner may use to influence Italy's MPIT column; the grant never touches the ordinary CP budget. */
export const placeItalyMpit = (
  G: ImperialElegyState,
  ctx: Ctx,
  track: "te" | "ta" | "neutral",
): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = actor(G, playerID);
  if (power === null) return INVALID_MOVE;
  if (track !== "te" && track !== "ta" && track !== "neutral") return INVALID_MOVE;
  if (G.flags.italyUnificationMpitCpPower !== power) return INVALID_MOVE;
  if (Number(G.flags.italyUnificationMpitCpTurn ?? -1) !== G.turn) return INVALID_MOVE;
  const left = Number(G.flags.italyUnificationMpitCp ?? 0);
  if (left <= 0) return INVALID_MOVE;
  G.flags.italyUnificationMpitCp = left - 1;
  const mpit = addItalyMpit(G, track, 1);
  log(G, power, "italyUnificationMpit", {track, remaining: left - 1, total: mpit[track]});
  return undefined;
};

/** The belligerent that played A063 Rapid Mobilization: the printed effect is a war-duration flag on shared `G.flags`, so `playResponseCard` stamps the playing power; older states fall back to the latest A063 log entry. */
const rapidMobilizationBelligerent = (G: ImperialElegyState, war: WarState): Power | null => {
  const belligerents = belligerentsOf(war);
  const stamped = belligerents.find((p) => G.powers[p].flags.rapidMobilization === true);
  if (stamped) return stamped;
  if (G.flags.rapidMobilization !== true) return null;
  for (let i = G.log.length - 1; i >= 0; i -= 1) {
    const entry = G.log[i];
    if (
      entry.key === "responsePlayed" &&
      entry.args?.card === "IE-A063" &&
      entry.power !== undefined &&
      belligerents.includes(entry.power)
    ) {
      return entry.power;
    }
  }
  return belligerents.includes(G.activePower) ? G.activePower : null;
};

export const startWarManeuver = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const playerID = ctx.playerID ?? null;
  const power = requireActive(G, ctx, playerID);
  if (power === INVALID_MOVE) return INVALID_MOVE;
  if (G.phase !== "wartime" || G.pending !== null || G.battle !== null) return INVALID_MOVE;
  if (!G.war || (G.war.attacker !== power && G.war.defender !== power)) return INVALID_MOVE;
  // 13.2/14.3: the aim and initiative steps belong to the attacker; the defender's own choices have their own moves, so only the declarer advances past them.
  if (power !== G.war.attacker) {
    log(G, power, "warManeuverRefused", {reason: "not-attacker"});
    return INVALID_MOVE;
  }
  if (G.war.status !== "alliance") return INVALID_MOVE;
  if (isPower(G.war.defender) && G.war.defenderSetupDone === false) {
    log(G, power, "warManeuverRefused", {reason: "defender-setup-open"});
    return INVALID_MOVE;
  }
  const rapid = rapidMobilizationBelligerent(G, G.war);
  G.war.status = "maneuver";
  // 22.4: a unified Italy's lone-defender displacement and reserve-army impulse happen at the war/maneuver start, before initiative.
  applyItalyWarStartRules(G, G.war, ctx);
  // 5.6.3: a war opens and closes supply paths at once, so the first maneuver impulse's supply is repaired before the upkeep reads it.
  repairPeacetimeSupply(G);
  // 8.2 / 14.2: the alliance-shift step closes the defender's open choice.
  settleDefenderShiftChoice(G, G.war);
  // Rule 14.3: card CP first, GE only wins ties (Bewegungskrieg), then industry; allies that joined before the start are handled too, and remaining ties roll off.
  G.war.initiative = initiativeOrder(G, G.war, {tieBreak: initiativeRollOff(() => die(ctx, 6))});
  if (rapid !== null) {
    // A063 Rapid Mobilization: the power that played it moves first during this war's Maneuver Step.
    G.war.initiative = [rapid, ...G.war.initiative.filter((p) => p !== rapid)];
  }
  G.activePower = G.war.initiative[0] ?? G.war.attacker;
  G.war.passed = [];
  clearWarImpulseSpend(G);
  // 34.4.5: a bot belligerent redeploys for free before the first impulse, so a 15.1 battle below uses the redeployed positions.
  botFreeRedeployment(G, ctx, warBotPowers(G), `war:${G.turn}:${G.war.attacker}:${G.war.defender}`);
  // 5.5.3 / 5.6.2: the first maneuver impulse's penalties.
  beginImpulseUpkeep(G, ctx, G.activePower);
  // 9.1.3 (reserved responses): A023/A024/A063 print the maneuver step; fire before a 15.1 battle closes the window.
  if (G.pending === null && G.battle === null) fireReservedResponses(G, ctx);
  // 15.1: opposing fleets sharing a naval box fight immediately; any upkeep decision above keeps the queue parked until `resolvePending` drains it.
  beginNavalStartBattles(G, ctx, G.war.initiative);
  log(G, power, "warManeuverStarted", {});
  return undefined;
};
