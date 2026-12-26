import {Ctx, Game, PlayerID} from "boardgame.io";
import {TurnOrder} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {reviewedMoves, reviewedStages, reviewMoves, reviewTurnStart, settlementGuard} from "./settlementFlow";
import {POWERS, Power, ScenarioID, VQGame} from "./constant/general";
import {ownerOf, participatingPowers} from "./ownership";
import {validateSetupData} from "./configuration";
import {chooseEspionage} from "./espionage";
import {chooseBattle} from "./combat";
import {chooseArmadaAbsorb, chooseNavalAfterRollCard, chooseNavalCombatCard, chooseNavalLoss} from "./navalCombat";
import {chooseTutorialEvent} from "./tutorialEvents";
import {choosePiracy} from "./piracy";
import {chooseInterception} from "./interception";
import {arriveLeaders, autoResolveMinorIntervention, autoResolveMinorWarDeclarations, autoResolveMoriscoUnrest, autoResolvePendingConversion, autoResolveWinterCaptainChoices, autoResolveWinterLossChoices, autoResolveWinterNavalLossChoices, autoResolveWinterReturnChoices, checkImmediateVictory, checkVictory, chooseAssaultCard, chooseFieldBattleCard, chooseReliefSplit, chooseReliefWithhold, dealYear, pushLog, resolvePendingCatholicLeague, resolvePendingHreReplacement, restorePatrons, setupGame, winter} from "./util";
import {
    assault,
    autoInterceptionOrder,
    chooseInterceptionOrder,
    chooseNavalOrder,
    chooseNavalAvoid,
    chooseNavalRetreat,
    chooseWithdraw,
    chooseFieldRetreat,
    chooseLandAvoid,
    chooseLandIntercept,
    continueMove,
    stopContinue,
    proposeBetroth,
    acceptBetroth,
    rejectBetroth,
    ransom,
    buildFortress,
    buildNaval,
    placeSeaCaptainLeader,
    setTreasureFleetEscorts,
    chooseHomeCard,
    chooseCatholicLeagueSpace,
    chooseNavalLeaderPort,
    chooseOrangePlacement,
    chooseWinterLoss,
    chooseWinterNavalLoss,
    chooseWinterReturn,
    chooseWinterNavalReturn,
    chooseWinterCaptainReturn,
    chooseMoriscoUnrest,
    chooseDonJohnReturn,
    chooseHreReplacement,
    chooseHreReligiousPreference,
    controlSpace,
    declareWar,
    declareWarMinor,
    endImpulse,
    endPhaseTurn,
    formAlliance,
    yieldSpace,
    returnCapturedLeader,
    loanNaval,
    dragutFallsRoll,
    chooseAbjuration,
    declineAbjuration,
    chooseTribute,
    chooseIntercessionUnrest,
    finishIntercessionUnrest,
    choosePuritans,
    finishPuritans,
    chooseMutinyDiscard,
    choosePolishBid,
    chooseRebelMove,
    chooseIrishLoss,
    respondMinorWarDeclaration,
    chooseMinorIntervention,
    giveTreasure,
    cancelWalsingham,
    scurvyNavigation,
    stormNavigation,
    respondNavigation,
    chooseNavigationResponse,
    declineNavigationResponse,
    respondTreasureFleetReroll,
    chooseTreasureFleetReroll,
    resolveTreasureFleetReroll,
    declineTreasureFleetReroll,
    keepTreasureFleetReroll,
    maryInfluence,
    spanishRoadMove,
    giveRandomCard,
    giveMercenary,
    influence,
    plantInformant,
    gainIntelligence,
    assassinate,
    englishCatholicRebellion,
    buildExpedition,
    returnExpeditionHome,
    returnCaptainHome,
    returnWorldCaptainHome,
    sailExpeditionHome,
    moveExpedition,
    settleColony,
    buildPatrol,
    buildWorldFortress,
    worldPiracy,
    chooseWorldPiracy,
    upgradeArmada,
    loadArmada,
    armadaTransport,
    unloadArmada,
    commitForeignWarForce,
    fightForeignWar,
    reinforceForeignWar,
    makePeace,
    moveLand,
    moveNaval,
    pass,
    patronize,
    setPatronagePreference,
    piracy,
    playCard,
    playVirginQueenCombat,
    chooseCardEvent,
    playTreasure,
    preach,
    rebellion,
    recruit,
    springDeploy,
    suppress,
    chooseMajorActivation,
    respondAction,
    navalTransport,
    declineGregorianCalendar,
    respondBeaconFires,
    startActionTurn,
    autoResolveCityRebelsLosses,
    chooseCityRebelsLoss,
    chooseScienceTreasureBonus,
    chooseGouvernanteSpaces,
    chooseNostradamusKeep,
    chooseBlackQueen,
    chooseBlackQueenCard,
    resolveBlackQueenInspection,
    chooseProtestantConversion,
    resolveGouvernanteConversion,
    chooseConversionNullify,
    chooseConversionAllocation,
    autoResolvePendingScienceTreasure,
} from "./moves";
import {counterDeal, proposeDeal, respondDeal, withdrawDeal} from "./negotiationMoves";
import {expireOpenOffer, negotiationState} from "./negotiation";

const turnBegin = (G: VQGame, ctx: Ctx): void => reviewTurnStart(G, ctx, beginPowerTurn);

const beginPowerTurn = (G: VQGame, ctx: Ctx): void => {
    // Safety net: an abandoned #18 allocation is completed with the automatic
    // unit order before the next turn begins.
    if (G.pendingCityRebels !== undefined) autoResolveCityRebelsLosses(G);
    autoResolvePendingConversion(G, ctx);
    autoResolvePendingScienceTreasure(G);
    if (G.pendingIntercession !== undefined) finishIntercessionUnrest(G, 0, ctx);
    if (G.pendingPuritans !== undefined) finishPuritans(G, ctx);
    if (ctx.phase === "cardDraw" &&
        ((G.winterLossChoices?.some((entry) => entry.power === G.activePower) ||
            G.winterNavalLossChoices?.some((entry) => entry.power === G.activePower)) ||
            (G.winterReturnChoices?.some((entry) => entry.power === G.activePower) ||
                G.winterNavalReturnChoices?.some((entry) => entry.power === G.activePower) ||
                G.winterCaptainChoices?.some((entry) => entry.power === G.activePower)) ||
            G.pendingMoriscoUnrest?.power === G.activePower ||
            (G.pendingDonJohnReturn !== undefined && G.activePower === "spain"))) {
        // Winter attrition, no-port naval losses, winter ports, return
        // destinations and the Morisco unrest placement are all resolved
        // before the new year's card draw.
        const owner = ownerOf(G, G.activePower);
        if (owner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[owner]: "winterLossChoice"}});
            return;
        }
    }
    if (ctx.phase === "spring" && G.navalLeaderArrivals?.some((entry) => entry.power === G.activePower)) {
        // Returning naval leaders need a home port before the power can deploy.
        const owner = ownerOf(G, G.activePower);
        if (owner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[owner]: "navalPortChoice"}});
            return;
        }
    }
    if (ctx.phase === "spring" && G.orangeArrivalPending && G.activePower === "protestant") {
        // Tournament: Protestant must decide where Orange goes before deploying.
        const owner = ownerOf(G, "protestant");
        if (owner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[owner]: "orangeArrivalChoice"}});
            return;
        }
    }
    if (ctx.phase === "action") {
        // #101 opens after a power finishes its turn, before the next action
        // turn starts.  Defer that turn's CP/impulse reset until the holder
        // plays the response or declines it.
        if (G.gregorianResponse !== undefined) {
            const responder = G.gregorianResponse.responder;
            if (G.powers[responder].cards.includes("vq-101") &&
                ownerOf(G, responder) !== undefined) {
                eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, responder)!]: "gregorianResponse"}});
                return;
            }
            delete G.gregorianResponse;
        }
        startActionTurn(G, ctx);
    }
};

const phaseBegin = (G: VQGame, ctx?: Ctx): void => {
    G.checkVictory = false;
    // A skipped 24.2 step 2 queue or intervention window cannot cross a phase
    // boundary: every wavering power declines, and the winner intervenes.
    if (ctx !== undefined) {
        autoResolveMinorWarDeclarations(G, ctx);
        autoResolveMinorIntervention(G, ctx);
    }
    // Rule 9.1: an unconfirmed offer lapses with the Negotiation Segment.
    if (ctx?.phase !== "diplomacy") expireOpenOffer(G);
    // A #18 choice cannot cross a phase boundary; apply the automatic order.
    if (G.pendingCityRebels !== undefined) autoResolveCityRebelsLosses(G);
    // An abandoned Step 4 conversion choice keeps the Unrest (rule 18.5).
    if (ctx !== undefined) {
        autoResolvePendingConversion(G, ctx);
        autoResolvePendingScienceTreasure(G);
    }
    // An abandoned #34 Unrest window keeps the printed placement; the enemy
    // has no seat waiting for it once the phase moves on.
    if (G.pendingIntercession !== undefined) finishIntercessionUnrest(G, 0, ctx);
    // An abandoned #65 window falls back to England's printed default: give
    // the revealed card to the Protestant (or place the Unrest).
    if (G.pendingPuritans !== undefined) finishPuritans(G, ctx);
    // #95 is only attached for the Diplomacy Phase in which it was played.
    delete G.louiseAttachment;
    restorePatrons(G);
    G.activePower = participatingPowers(G)[0];
    G.phaseTurns = 0;
    G.actionTurnsThisTurn = {};
    G.unionOfArras = false;
    delete G.gregorianResponse;
    // Record where this phase starts so the log can be grouped by turn/phase.
    if (ctx !== undefined) {
        G.logMarks = [...(G.logMarks ?? []), {at: G.log.length, turn: ctx.turn, phase: ctx.phase ?? "", year: G.year}];
    }
};

const turnEnd = (G: VQGame, ctx: Ctx): void => {
    if (ctx.phase === "action") {
        const responder = participatingPowers(G).find((power) => G.powers[power].cards.includes("vq-101"));
        if (responder === undefined) delete G.gregorianResponse;
        else G.gregorianResponse = {after: G.activePower, responder};
    }
    if (G.gregorianNext !== undefined) {
        G.activePower = G.gregorianNext;
        delete G.gregorianNext;
        // #101 resets the action round, so the selected power starts a fresh
        // pass cycle rather than inheriting the previous round's passes.
        G.consecutivePasses = 0;
        G.phaseTurns = 0;
        return;
    }
    const powers = participatingPowers(G);
    // A power can lose its controlling seat during its own impulse: playing
    // #37 Sublime Porte (or any event that evaluates the Ottoman/HRE track)
    // can hand the status check to the printed "Deactivate" power, which
    // deactivates the acting major.  `activePower` then names a power nobody
    // controls, so every seat is blocked and the Action Phase never ends.
    // Skip forward from that power instead of stalling on it.
    const from = POWERS.indexOf(G.activePower);
    const next = powers.find((power) => POWERS.indexOf(power) > from);
    G.phaseTurns = next === undefined ? 1 : 0;
    G.activePower = next ?? powers[0];
};

const powerOrder = {
    first: (G: VQGame) => Number(ownerOf(G, G.activePower)),
    next: (G: VQGame, ctx: Ctx) => ctx.phase !== "action" && G.phaseTurns > 0
        ? undefined : Number(ownerOf(G, G.activePower)),
};

const conversionChoiceMoves = {chooseConversionNullify, chooseConversionAllocation, chooseScienceTreasureBonus};

const choiceStages = reviewedStages({
    espionageChoice: {moves: {...conversionChoiceMoves, chooseEspionage}},
    navigationResponse: {moves: {...conversionChoiceMoves, respondNavigation, chooseNavigationResponse, declineNavigationResponse, playCard}},
    treasureFleetChoice: {moves: {...conversionChoiceMoves, respondTreasureFleetReroll, chooseTreasureFleetReroll, resolveTreasureFleetReroll, declineTreasureFleetReroll, keepTreasureFleetReroll}},
    gouvernanteChoice: {moves: {...conversionChoiceMoves, chooseGouvernanteSpaces, chooseProtestantConversion, resolveGouvernanteConversion}},
    nostradamusChoice: {moves: {...conversionChoiceMoves, chooseNostradamusKeep}},
    blackQueenChoice: {moves: {...conversionChoiceMoves, chooseBlackQueen, chooseBlackQueenCard, resolveBlackQueenInspection}},
    cardEvent: {moves: {...conversionChoiceMoves, chooseCardEvent}},
    activateMajor: {moves: {...conversionChoiceMoves, chooseMajorActivation}},
    // Rule 24.2 step 2: a power at war with a freshly activated minor either
    // declares war on the activating major at no CP or has its units displaced.
    minorWarDeclaration: {moves: {...conversionChoiceMoves, respondMinorWarDeclaration}},
    // Rule 9.4 step 4: the status-check winner chooses Intervention/Isolation.
    minorInterventionChoice: {moves: {...conversionChoiceMoves, chooseMinorIntervention}},
    abjurationChoice: {moves: {...conversionChoiceMoves, chooseAbjuration, declineAbjuration}},
    tributeChoice: {moves: {...conversionChoiceMoves, chooseTribute}},
    // #34: the power at war with the HRE picks the home spaces for its Unrest.
    intercessionChoice: {moves: {...conversionChoiceMoves, chooseIntercessionUnrest}},
    // #65: England (not the card player) chooses the Puritans' effect.
    puritansChoice: {moves: {...conversionChoiceMoves, choosePuritans}},
    rebelMoveChoice: {moves: {...conversionChoiceMoves, chooseRebelMove}},
    irishLossChoice: {moves: {...conversionChoiceMoves, chooseIrishLoss}},
    mutinyChoice: {moves: {...conversionChoiceMoves, chooseMutinyDiscard}},
    polishElectionBid: {moves: {...conversionChoiceMoves, choosePolishBid: {move: choosePolishBid, redact: true}}},
    // #18 losses: each hit is a separate unit-type choice, with "auto"
    // assigning the rest in the printed fallback order.
    cityRebelsLossChoice: {moves: {...conversionChoiceMoves, chooseCityRebelsLoss}},
    battleChoice: {moves: {...conversionChoiceMoves, chooseBattle, playVirginQueenCombat}},
    tutorialEvent: {moves: {...conversionChoiceMoves, chooseTutorialEvent}},
    piracyChoice: {moves: {...conversionChoiceMoves, choosePiracy}},
    worldPiracyChoice: {moves: {...conversionChoiceMoves, chooseWorldPiracy}},
    actionResponse: {moves: {...conversionChoiceMoves, respondAction}},
    // Rule 23.7: the affected power selects units immediately, even if
    // another power played the War in Persia / War with Poland event.
    foreignWarSetup: {moves: {...conversionChoiceMoves, commitForeignWarForce}},
    beaconResponse: {moves: {...conversionChoiceMoves, respondBeaconFires}},
    interceptionOrder: {moves: {...conversionChoiceMoves, chooseInterceptionOrder, autoInterceptionOrder}},
    navalAvoidChoice: {moves: {...conversionChoiceMoves, chooseNavalAvoid}},
    navalRetreatChoice: {moves: {...conversionChoiceMoves, chooseNavalRetreat}},
    navalCardsChoice: {moves: {...conversionChoiceMoves, chooseNavalCombatCard}},
    navalAfterRollChoice: {moves: {...conversionChoiceMoves, chooseNavalAfterRollCard}},
    navalLossChoice: {moves: {...conversionChoiceMoves, chooseNavalLoss}},
    armadaAbsorbChoice: {moves: {...conversionChoiceMoves, chooseArmadaAbsorb}},
    gregorianResponse: {moves: {...conversionChoiceMoves, playCard, declineGregorianCalendar}},
    interceptChoice: {moves: {...conversionChoiceMoves, chooseInterception}},
    withdrawChoice: {moves: {...conversionChoiceMoves, chooseWithdraw}},
    fieldRetreatChoice: {moves: {...conversionChoiceMoves, chooseFieldRetreat}},
    fieldCardsChoice: {moves: {...conversionChoiceMoves, chooseFieldBattleCard}},
    assaultCardsChoice: {moves: {...conversionChoiceMoves, chooseAssaultCard}},
    landAvoidChoice: {moves: {...conversionChoiceMoves, chooseLandAvoid}},
    landInterceptChoice: {moves: {...conversionChoiceMoves, chooseLandIntercept}},
    respondBetroth: {moves: {...conversionChoiceMoves, acceptBetroth, rejectBetroth}},
    // Spring-only: choose a returning naval leader's home port. Home card,
    // HRE preference and ending the turn stay available so automated clients
    // (and a power that skips the choice) fall back safely. Keep the redaction
    // wrappers so secret choices are not leaked while this stage is active.
    navalPortChoice: {moves: {...conversionChoiceMoves,
        chooseNavalLeaderPort,
        chooseHomeCard: {move: chooseHomeCard, redact: true as const},
        chooseHreReligiousPreference: {move: chooseHreReligiousPreference, redact: true as const},
        endPhaseTurn,
    }},
    // Tournament: choose whether to place Orange in the capital or hold him
    // back for a rebellion. Home card, HRE preference and ending the turn stay
    // available so automated clients and a skipped choice fall back safely.
    orangeArrivalChoice: {moves: {...conversionChoiceMoves,
        chooseOrangePlacement,
        chooseHomeCard: {move: chooseHomeCard, redact: true as const},
        chooseHreReligiousPreference: {move: chooseHreReligiousPreference, redact: true as const},
        endPhaseTurn,
    }},
    // Winter losses and returns: during Card Draw the owner confirms or swaps
    // the removed unit types, picks between equidistant winter ports and
    // revises a land return's destination or composition.  Ending the turn
    // keeps every automatic result.
    winterLossChoice: {moves: {...conversionChoiceMoves,
        chooseWinterLoss, chooseWinterNavalLoss,
        chooseWinterReturn, chooseWinterNavalReturn, chooseWinterCaptainReturn,
        // Rule 20.1: the Ottoman's owner places the winter Morisco unrest.
        chooseMoriscoUnrest,
        // Rule 20.4: Don John's naval-to-army switch.
        chooseDonJohnReturn,
        endPhaseTurn,
    }},
    // Rule 9.1 negotiation table.  The proposer may withdraw while the other
    // side accepts, declines or counters; each side gets one temporary move.
    dealOffer: {moves: {...conversionChoiceMoves, withdrawDeal: {move: withdrawDeal, redact: true}}},
    dealResponse: {moves: {...conversionChoiceMoves,
        respondDeal: {move: respondDeal, client: false, redact: true},
        counterDeal: {move: counterDeal, client: false, redact: true},
    }},
});

export const VirginQueenGameDef: Game<VQGame> = {
    name: "virginQueen",
    plugins: [settlementGuard],
    events: {endTurn: false, endStage: false, endGame: false, pass: false, setStage: false, setActivePlayers: false, endPhase: false, setPhase: false},
    setup: (ctx: Ctx, setupData?: {scenario?: ScenarioID}) => setupGame(ctx, setupData),
    validateSetupData,
    minPlayers: 2,
    maxPlayers: 6,
    playerView: (G: VQGame, _ctx: Ctx, playerID: PlayerID | null) => {
        const r = JSON.parse(JSON.stringify(G)) as VQGame & {
            deckCount?: number;
            futureDeckCount?: number;
            discardCount?: number;
            treasurePoolCount?: number;
            portugueseTreasureCount?: number;
            handCounts?: Partial<Record<Power, number>>;
        };
        delete r.settlementNext;
        delete r.settlementWindow;
        delete r.victoryBasis;
        if (r.pendingCardEvent?.kind === "cancelEvent" && ownerOf(G, r.pendingCardEvent.responding) !== playerID) {
            delete r.pendingCardEvent.responseCard;
        }
        // #63: the drawn cards are private until the executing player chooses
        // which one to keep.
        if (r.pendingNostradamus !== undefined &&
            (playerID === null || ownerOf(G, r.pendingNostradamus.power) !== playerID)) {
            r.pendingNostradamus.drawn = [];
        }
        if (r.pendingEspionage) {
            delete r.pendingEspionage.walsinghamReturn;
            delete r.pendingEspionage.walsinghamChoice;
        }
        if (r.pendingPolishElection) r.pendingPolishElection.bids = {};
        r.deckCount = G.deck.length;
        r.futureDeckCount = G.futureDeck.length;
        r.discardCount = G.discard.length;
        if (!G.hreReligiousPreferenceRevealed && (playerID === null || ownerOf(G, "hre") !== playerID)) {
            delete r.hreReligiousPreference;
        }
        if (r.espionage) r.espionage.inspections = r.espionage.inspections.filter((entry) =>
            playerID !== null && ownerOf(G, entry.viewer) === playerID);
        r.handCounts = {};
        r.treasureCounts = {};
        r.homeCardSetAsideCounts = {};
        // Rule 6.3: the pool is face down ("the value of each treasure is
        // hidden from view").  Clients get the count only; the revealed
        // discard pile stays public.
        r.treasurePoolCount = G.treasurePool?.length ?? 0;
        delete r.treasurePool;
        if (ownerOf(G, "spain") !== playerID) delete r.spanishTreasureRow;
        // Rule 6.3: "Portuguese treasures cannot be viewed by any player until
        // they are captured by piracy or returned to the power controlling
        // Lisbon (20.7)."  Only the box count is public.
        r.portugueseTreasureCount = G.portugueseTreasures?.length ?? 0;
        delete r.portugueseTreasures;
        for (const expedition of Object.values(r.worldCaptains)) {
            if (ownerOf(G, expedition.power) !== playerID) delete expedition.treasureValues;
        }
        for (const p of POWERS) {
            r.handCounts[p] = G.powers[p].cards.length;
            r.treasureCounts[p] = G.powers[p].treasures.length;
            r.homeCardSetAsideCounts[p] = G.powers[p].homeCardSetAside?.length ?? 0;
            if (playerID === null || ownerOf(G, p) !== playerID) {
                r.powers[p].cards = [];
                r.powers[p].treasures = [];
                if (r.lockedCards) delete r.lockedCards[p];
                // The Spring Home card choice is secret; only its count is public.
                r.powers[p].homeCardSetAside = [];
            }
        }
        // Rule 9.1: negotiations are private.  Other clients receive the public
        // record of concluded deals, but never the open offer or promises.
        if (r.negotiation !== undefined) {
            const involved = (power: Power): boolean => playerID !== null && ownerOf(G, power) === playerID;
            if (r.negotiation.offer !== null && r.negotiation.offer !== undefined &&
                !involved(r.negotiation.offer.from) && !involved(r.negotiation.offer.to)) {
                r.negotiation.offer = null;
            }
            r.negotiation.history = (r.negotiation.history ?? []).map((record) =>
                involved(record.proposer) || involved(record.confirmer)
                    ? record
                    : {...record, promises: []});
        }
        r.deck = [];
        r.futureDeck = [];
        r.discard = [];
        return r;
    },
    phases: {
        cardDraw: {
            start: true,
            onBegin: (G: VQGame, ctx: Ctx) => {
                phaseBegin(G, ctx);
                G.turnsCompleted = 0;
                G.consecutivePasses = 0;
                // Rule 17.3/8.1: naval counters eliminated in a previous turn
                // return to the force pool during the Card Draw Phase.
                G.navalLost = {};
                if (G.dealtYear !== G.year) {
                    dealYear(G, ctx, !!ctx.events);
                }
            },
            turn: {order: powerOrder, onBegin: turnBegin, onEnd: turnEnd, stages: choiceStages},
            next: (G: VQGame) => G.scenario === "tutorial" ? "spring" : "diplomacy",
        },
        diplomacy: {
            onBegin: (G: VQGame, ctx: Ctx) => {
                // Winter loss and return choices are bounded to Card Draw.
                // Anything still pending keeps its automatic result.
                autoResolveWinterLossChoices(G);
                autoResolveWinterNavalLossChoices(G);
                autoResolveWinterReturnChoices(G);
                autoResolveWinterCaptainChoices(G);
                autoResolveMoriscoUnrest(G);
                G.peaceMadeThisPhase = [];
                G.diplomacyGifts = {};
                negotiationState(G).offer = null;
                phaseBegin(G, ctx);
            },
            onEnd: (G: VQGame, ctx: Ctx) => {
                // Rule 9.1: "Mercenaries for Hire not granted during
                // negotiations are lost; the Holy Roman player should drop the
                // marker to the '0' space ... at the end of the Negotiation
                // Segment."  This runs before the Spring Deployment.
                if ((G.mercenariesForHire ?? 0) > 0) {
                    G.mercenariesForHire = 0;
                    pushLog(G, "Mercenaries for Hire not granted this turn are lost.");
                }
                // Rule 9.4 step 3: the shared payment credit expires with the
                // diplomacy step that created it.
                delete G.warCredit;
                turnEnd(G, ctx);
            },
            turn: {
                order: powerOrder,
                onBegin: turnBegin,
                onEnd: turnEnd,
                stages: choiceStages,
            },
            next: "spring",
        },
        spring: {
            onBegin: (G: VQGame, ctx: Ctx) => {
                phaseBegin(G, ctx);
                G.turnsCompleted = 0;
                G.springDone = [];
                resolvePendingCatholicLeague(G);
                resolvePendingHreReplacement(G);
                // A skipped Card Draw choice keeps the automatic winter losses
                // and return moves.
                autoResolveWinterLossChoices(G);
                autoResolveWinterNavalLossChoices(G);
                autoResolveWinterReturnChoices(G);
                autoResolveWinterCaptainChoices(G);
                autoResolveMoriscoUnrest(G);
                // Clear anything left over from an interrupted Spring, then let
                // naval leaders returning from the pool pick a home port.
                delete G.navalLeaderArrivals;
                delete G.orangeArrivalPending;
                arriveLeaders(G, {interactive: true});
            },
            turn: {order: powerOrder, onBegin: turnBegin, onEnd: turnEnd, stages: choiceStages},
            next: "action",
        },
        action: {
            onBegin: (G: VQGame, ctx: Ctx) => {
                phaseBegin(G, ctx);
                G.turnsCompleted = 0;
                G.consecutivePasses = 0;
            },
            turn: {order: powerOrder, onBegin: turnBegin, onEnd: turnEnd, stages: choiceStages},
            endIf: (G: VQGame) => !!G.winterComplete && !G.settlementReviews?.length,
            onEnd: (G: VQGame) => {delete G.winterComplete;},
            next: "cardDraw",
        },
    },
    moves: {...reviewMoves, ...reviewedMoves({
        playCard,
        playTreasure,
        pass,
        endImpulse,
        endPhaseTurn,
        chooseHomeCard: {move: chooseHomeCard, redact: true},
        chooseCatholicLeagueSpace,
        chooseNavalLeaderPort,
        chooseOrangePlacement,
        chooseWinterLoss,
        chooseWinterNavalLoss,
        chooseWinterReturn,
        chooseWinterNavalReturn,
        chooseMoriscoUnrest,
        chooseHreReplacement,
        chooseHreReligiousPreference: {move: chooseHreReligiousPreference, redact: true},
        placeSeaCaptainLeader,
        setTreasureFleetEscorts,
        declareWar,
        declareWarMinor,
        makePeace,
        formAlliance,
        yieldSpace,
        returnCapturedLeader,
        loanNaval,
        dragutFallsRoll,
    chooseAbjuration,
    declineAbjuration,
    chooseCityRebelsLoss,
    chooseScienceTreasureBonus,
    chooseGouvernanteSpaces,
    chooseNostradamusKeep,
    chooseBlackQueen,
    chooseBlackQueenCard,
    resolveBlackQueenInspection,
    chooseProtestantConversion,
    resolveGouvernanteConversion,
    chooseConversionNullify,
    chooseConversionAllocation,
    giveTreasure,
    cancelWalsingham,
    scurvyNavigation,
    stormNavigation,
    respondNavigation,
    chooseNavigationResponse,
    declineNavigationResponse,
    respondTreasureFleetReroll,
    chooseTreasureFleetReroll,
    resolveTreasureFleetReroll,
    declineTreasureFleetReroll,
    keepTreasureFleetReroll,
    maryInfluence,
        spanishRoadMove,
        giveRandomCard,
        giveMercenary,
        proposeBetroth,
        acceptBetroth,
        rejectBetroth,
        // These moves read both hands while validating; the client holds a
        // redacted view, so let the authoritative server run them.
        proposeDeal: {move: proposeDeal, client: false, redact: true},
        respondDeal: {move: respondDeal, client: false, redact: true},
        counterDeal: {move: counterDeal, client: false, redact: true},
        withdrawDeal: {move: withdrawDeal, redact: true},
        ransom,
        springDeploy,
        recruit,
        buildNaval,
        buildFortress,
        influence,
        plantInformant,
        gainIntelligence,
        assassinate,
        englishCatholicRebellion,
        buildExpedition,
        returnExpeditionHome,
        returnCaptainHome,
        returnWorldCaptainHome,
        sailExpeditionHome,
        moveExpedition,
        settleColony,
        buildPatrol,
        buildWorldFortress,
        worldPiracy,
        chooseWorldPiracy,
        upgradeArmada,
        loadArmada,
        armadaTransport,
        unloadArmada,
        commitForeignWarForce,
        fightForeignWar,
        reinforceForeignWar,
        patronize,
        setPatronagePreference,
        moveLand,
        moveNaval,
        navalTransport,
        controlSpace,
        assault,
        chooseNavalOrder,
        chooseNavalAvoid,
        chooseNavalRetreat,
        chooseNavalCombatCard,
        chooseNavalAfterRollCard,
        chooseNavalLoss,
        chooseArmadaAbsorb,
        chooseInterceptionOrder,
        autoInterceptionOrder,
        chooseWithdraw,
        chooseFieldRetreat,
        chooseFieldBattleCard,
        chooseAssaultCard,
        chooseLandAvoid,
        chooseLandIntercept,
        chooseReliefSplit,
        chooseReliefWithhold,
        chooseIrishLoss,
    continueMove,
        stopContinue,
        preach,
        suppress,
        rebellion,
        piracy,
    })},
    endIf: (G: VQGame, ctx) => {
        if (G.settlementReviews?.length || G.settlementNext?.length || !G.settlementVictory) return;
        const v = checkVictory(G, false, G.settlementVictory === "annual" ? null : "action");
        if (v !== undefined) {
            return {winner: ownerOf(G, v.winner), power: v.winner, reason: v.reason};
        }
        return undefined;
    },
};
