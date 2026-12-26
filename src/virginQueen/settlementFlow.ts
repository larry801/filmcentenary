import type {Ctx, MoveMap, Plugin, StageMap} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {current, isDraft} from "immer";
import {eventsOf} from "../pluginApi";
import {Power, VQGame} from "./constant/general";
import {cardById} from "./constant/cards";
import {ownerOf, participatingPowers} from "./ownership";
import {endForeignWar, resolveNavalArrival, resolveNavalMoves, resolvePendingWarNavalBattle, resumeInterruptedAction, resumeLandArrival, resumeNavalOrder, resumeRetrievedCard} from "./moves";
import {resumeWalsinghamOuter} from "./espionage";
import {rollPiracy} from "./piracy";
import {casualties} from "./combat";
import {autoResolveMoriscoUnrest, autoResolveWinterLossChoices, autoResolveWinterNavalLossChoices, autoResolveWinterReturnChoices,
    checkImmediateVictory, checkVictory, drawCards, pushLog, resolveColonies, resolveEvent, updateAnnualStandings, winterRules} from "./util";
import {activeReview, adjustSettlement, applyProposal, openReview, resetSettlementAdjustment, SettlementKind} from "./settlement";
import {SettlementStep, StepTrace, winterSteps} from "./settlementSteps";
import {pendingActionBlock} from "./movePolicy";

type Window = NonNullable<VQGame["settlementWindow"]>;
type Run = (state: VQGame, ctx: Ctx) => unknown;
const snapshot = (state: VQGame): VQGame => isDraft(state) ? current(state) : JSON.parse(JSON.stringify(state));
const stageName = "settlementReview";

export const settlementGuard: Plugin<{locked: boolean; moved: boolean}, {invalid?: boolean}, VQGame> = {
    name: "settlementGuard",
    api: ({G}) => ({locked: !!G?.settlementReviews?.length, moved: false}),
    fnWrap: (method, type) => (state, ctx, ...args) => {
        if (type === "MOVE") (ctx as Ctx & {settlementGuard: {moved: boolean}}).settlementGuard.moved = true;
        return method(state, ctx, ...args);
    },
    flush: ({api}) => ({invalid: api.locked && !api.moved}),
    isInvalid: ({data}) => data.invalid ? "Settlement awaiting confirmation" : false,
};

const capture = (ctx: Ctx, window: Window, trace: StepTrace): Ctx => ({
    ...ctx,
    settlementTrace: trace,
    events: {
        ...ctx.events,
        endTurn: () => {window.endTurn = true;},
        endStage: () => {if (ctx.playerID) delete window.stages[ctx.playerID];},
        setActivePlayers: (options: {value: Window["stages"]}) => {window.stages = {...options.value};},
    },
} as unknown as Ctx);

const finishWindow = (state: VQGame, ctx: Ctx, window: Window) => {
    const review = state.settlementReviews?.[0];
    if (review) {
        state.settlementWindow = window;
        eventsOf(ctx).setActivePlayers({value: Object.fromEntries(review.seats.map(seat => [seat, stageName]))});
        return;
    }
    delete state.settlementWindow;
    if (state.winterComplete || state.settlementVictory) return;
    if (window.endTurn) eventsOf(ctx).endTurn();
    else if (JSON.stringify(ctx.activePlayers ?? {}) !== JSON.stringify(window.stages)) {
        eventsOf(ctx).setActivePlayers({value: {...window.stages}});
    }
};

const categories: Record<string, SettlementKind> = {
    assault: "assault", chooseNavalOrder: "navalBattle", fightForeignWar: "foreign", commitForeignWarForce: "foreign", foreignReturn: "foreign",
    chooseInterception: "military", chooseInterceptionOrder: "military", autoInterceptionOrder: "military",
    chooseWithdraw: "military", chooseReliefSplit: "field", respondBeaconFires: "military",
    declareWar: "diplomacy", declareWarMinor: "diplomacy", makePeace: "diplomacy", formAlliance: "diplomacy",
    chooseMajorActivation: "diplomacy", respondMinorWarDeclaration: "diplomacy", chooseMinorIntervention: "diplomacy",
    respondDeal: "diplomacy", yieldSpace: "diplomacy", returnCapturedLeader: "diplomacy", ransom: "diplomacy",
    preach: "religion", suppress: "religion", rebellion: "religion", chooseConversionNullify: "religion",
    gainIntelligence: "espionage", assassinate: "espionage", englishCatholicRebellion: "espionage", chooseEspionage: "espionage",
    piracy: "piracy", piracyAttack: "piracy", worldPiracy: "piracy", choosePiracy: "piracy", moveExpedition: "voyage", settleColony: "voyage",
    returnExpeditionHome: "voyage", returnCaptainHome: "voyage", returnWorldCaptainHome: "voyage", sailExpeditionHome: "voyage",
    controlSpace: "military", loanNaval: "diplomacy", plantInformant: "espionage",
    scurvyNavigation: "voyage", stormNavigation: "voyage", chooseCatholicLeagueSpace: "league", chooseHreReplacement: "replacements",
    acceptBetroth: "marriages", chooseScienceTreasureBonus: "patronage", chooseMoriscoUnrest: "cleanup", chooseDonJohnReturn: "ports",
    chooseTutorialEvent: "event", chooseAbjuration: "event", chooseCardEvent: "event", chooseCityRebelsLoss: "event",
    chooseTribute: "event", chooseIntercessionUnrest: "event", choosePolishBid: "event", chooseMutinyDiscard: "event", chooseRebelMove: "event",
    choosePuritans: "event",
    dragutFallsRoll: "event", maryInfluence: "event", cancelWalsingham: "event", playVirginQueenCombat: "event",
    respondTreasureFleetReroll: "event", chooseTreasureFleetReroll: "event", resolveTreasureFleetReroll: "event",
    declineTreasureFleetReroll: "event", keepTreasureFleetReroll: "event",
    chooseGouvernanteSpaces: "event", chooseProtestantConversion: "event", resolveGouvernanteConversion: "event",
    chooseNostradamusKeep: "event",
    chooseBlackQueen: "event", chooseBlackQueenCard: "event", resolveBlackQueenInspection: "event",
    respondNavigation: "event", chooseNavigationResponse: "event", declineNavigationResponse: "event",
};

const classify = (before: VQGame, state: VQGame, name: string, trace: StepTrace, args: {choice?: string; asEvent?: boolean; cardId?: string}, lines: string[]): SettlementKind | undefined => {
    const battle = before.pendingBattle;
    if (battle) trace.involved.push(...battle.attackers, ...battle.defenders, battle.attacker, battle.defender);
    const spy = before.pendingEspionage ?? state.pendingEspionage;
    if (spy) trace.involved.push(spy.power, spy.targetPower);
    const piracy = before.pendingPiracy ?? state.pendingPiracy;
    if (piracy) trace.involved.push(piracy.power, piracy.target);
    if (before.pendingCardEvent) {
        trace.involved.push(before.pendingCardEvent.responding);
        if (before.pendingCardEvent.kind === "cancelEvent") trace.involved.push(before.pendingCardEvent.power);
    }
    if (before.pendingBetrothal) trace.involved.push(before.pendingBetrothal.proposer, before.pendingBetrothal.target);
    if (before.pendingWithdraw) trace.involved.push(before.pendingWithdraw.defender);
    if (before.pendingIntercept) trace.involved.push(before.pendingIntercept.defender);
    if (before.pendingTutorialEvent) trace.involved.push(before.pendingTutorialEvent.responding);
    // #34: the enemy that places the Unrest is an involved power.
    const intercession = before.pendingIntercession ?? state.pendingIntercession;
    if (intercession) trace.involved.push(intercession.power, intercession.responding);
    if (name === "chooseTutorialEvent" && state.pendingTutorialEvent && !trace.dice.length &&
        before.pendingTutorialEvent?.remaining === state.pendingTutorialEvent.remaining &&
        before.pendingTutorialEvent?.step !== state.pendingTutorialEvent.step && lines.length === 1) lines.length = 0;
    if (name === "springDeploy" && (!("units" in args) || !("leaders" in args))) return "military";
    if (trace.battle) {
        // The after-roll Galleasses window is still open: keep the settlement
        // review closed until the final post-roll resolution move.
        if (state.pendingNavalAfterRoll !== undefined || state.pendingNavalCards !== undefined) return;
        return trace.battle;
    }
    if (name === "choosePolishBid" && state.pendingPolishElection) return;
    // Each #34 placement click is part of one window; only the last one
    // (which closes `pendingIntercession`) opens the settlement review.
    if (name === "chooseIntercessionUnrest" && state.pendingIntercession) return;
    // #65's first click reveals the card; the window stays open for England's
    // discard-or-give answer, so no settlement review yet.
    if (name === "choosePuritans" && state.pendingPuritans) return;
    if (name === "playCard") {
        if (!args.asEvent || state.pendingCardEvent?.kind === "cancelEvent") return;
        if (before.gregorianResponse) trace.involved.push(before.gregorianResponse.responder, before.gregorianResponse.after);
        if (args.cardId && cardById(args.cardId).officialKind === "mandatory") return "event";
        if (!trace.dice.length && lines.length <= 1 &&
            (state.pendingTutorialEvent || state.pendingEspionage || state.pendingCardEvent || state.pendingNostradamus)) return;
        return "event";
    }
    if ((name === "chooseBattle" || name === "casualties") && battle) {
        if (args.choice?.startsWith("card:")) return "event";
        if (!trace.dice.length && !lines.length && state.pendingBattle && !args.choice?.startsWith("loss:") && !args.choice?.startsWith("retreat:")) return;
        return battle.phase === "naval" ? "navalBattle" : battle.phase;
    }
    if (name === "respondAction" && args.choice !== "continue") return "event";
    if (name === "respondAction") name = before.pendingAction?.move ?? "moveLand";
    if (["moveLand", "moveNaval", "navalTransport", "landArrival", "navalArrival", "arrivals", "navalBattle", "continueMove", "armadaTransport", "chooseWithdraw", "chooseInterceptionOrder", "autoInterceptionOrder", "respondBeaconFires"].includes(name)) {
        if (state.lastRolls !== before.lastRolls || trace.dice.length || trace.involved.length) return "military";
        if (lines.some(line => /siege|withdraw|capture|caught alone|retreat|intercept|formation returns|declares war/i.test(line))) return "military";
        return;
    }
    if ((name === "endImpulse" || name === "pass") && before.pendingForeignWar && !state.pendingForeignWar) return "foreign";
    if (name === "respondDeal" && !trace.dice.length && !before.negotiation?.offer?.terms.some(term =>
        ["war", "peace", "alliance", "yieldSpace", "betrothal", "returnLeader", "navalLoan"].includes(term.kind))) return;
    if (name === "assault" && (state.pendingAction || state.pendingBattle)) return;
    if (name === "patronize" && trace.dice.length) return "patronage";
    if (name === "event" || name === "retrieve" || name === "espionageReturn") return "event";
    if (name === "colonies" || name === "automatic" || winterSteps.some(step => step === name)) return name as SettlementKind;
    return categories[name] ?? (trace.dice.length ? "event" : undefined);
};

const run = (state: VQGame, ctx: Ctx, window: Window, name: string, execute: Run, args = {}, initiator?: Power) => {
    const before = snapshot(state);
    const trace: StepTrace = {dice: [], involved: [], next: []};
    if (execute(state, capture(ctx, window, trace)) === INVALID_MOVE) return INVALID_MOVE;
    if (trace.next.length) state.settlementNext = [...trace.next, ...state.settlementNext ?? []];
    const after = snapshot(state);
    let retained = Math.min(before.log.length, after.log.length);
    while (retained && before.log[before.log.length - retained] !== after.log[0]) retained--;
    const lines = after.log.slice(retained);
    if (after.lastRolls && after.lastRolls !== before.lastRolls && !lines.some(line => line.includes(after.lastRolls))) lines.push(after.lastRolls);
    const kind = classify(before, after, name, trace, args, lines);
    if (!kind) return;
    const forced = kind === "event" && name === "playCard" && !after.pendingTutorialEvent && !after.pendingEspionage && !after.pendingCardEvent &&
        !after.pendingNavigation && !after.pendingGouvernante && !after.pendingBlackQueen && !after.pendingTreasureFleet &&
        !after.pendingNostradamus;
    openReview(before, state, ctx, kind, trace, lines, forced, initiator);
};

const executeStep = (step: SettlementStep, state: VQGame, ctx: Ctx) => {
    switch (step.kind) {
        case "automatic": return;
        case "colonies": return resolveColonies(state, ctx);
        case "arrivals": return resolveNavalMoves(state, ctx);
        case "navalOrder": return resumeNavalOrder(state, ctx);
        case "piracyAttack": return rollPiracy(state, ctx);
        case "foreignReturn":
            if (state.foreignWars[step.power]?.enemyUnits === 0) endForeignWar(state, step.power);
            return;
        case "casualties": return casualties(state, ctx);
        case "navalArrival": case "navalBattle": return resolveNavalArrival(state, ctx, step.power, step.to, step.intercepted, step.kind === "navalBattle");
        case "warNavalBattle": return resolvePendingWarNavalBattle(state, ctx);
        case "landArrival": return resumeLandArrival(state, ctx, step);
        case "response": return resumeInterruptedAction(state, ctx, step.action);
        case "retrieve": return resumeRetrievedCard(state, ctx, step.power, step.card, step.index, step.target);
        case "event": return resolveEvent(state, ctx, step.power, step.effect);
        case "espionageReturn": {
            const outer = step.outer, choice = outer.walsinghamChoice!, previous = outer.walsinghamStep!;
            delete outer.walsinghamStep;
            delete outer.walsinghamChoice;
            return resumeWalsinghamOuter(state, ctx, outer, choice, previous);
        }
        case "deferredDraw":
            if (step.draw) drawCards(state, ctx, step.power, step.draw);
            if (step.log) pushLog(state, step.log);
            return;
        default: return winterRules[step.kind](state, ctx);
    }
};

const advance = (state: VQGame, ctx: Ctx, window: Window) => {
    while (!state.settlementReviews?.length && !state.settlementVictory && !state.winterComplete) {
        if (!state.settlementNext?.length) {
            delete state.settlementNext;
            if (state.pendingNavalMoves && !state.pendingNavalOrder && !state.pendingBattle && !state.pendingIntercept && !state.pendingInterceptionOrder && !state.pendingBeacon && !state.pendingNavalAvoid && !state.pendingNavalRetreat && !state.pendingNavalCasualties && !state.pendingLandAvoid && !state.pendingLandIntercept && !state.pendingFieldCards && !state.pendingAssaultCards && !state.pendingNavalCards && !state.pendingNavalAfterRoll) {
                state.settlementNext = [{kind: "arrivals"}];
            } else if (ctx.phase === "action" && state.pendingWarNavalBattles?.length &&
                pendingActionBlock(state, "") === undefined) {
                state.settlementNext = [{kind: "warNavalBattle"}];
            } else if (ctx.phase === "action" && checkImmediateVictory(state, "action")) {
                state.settlementNext = [{kind: "automatic"}];
            } else if (ctx.phase === "action" && state.consecutivePasses >= participatingPowers(state).length) {
                state.logMarks = [...state.logMarks ?? [], {at: state.log.length, turn: ctx.turn, phase: "winter", year: state.year}];
                state.settlementNext = winterSteps.map(kind => ({kind}));
                window.endTurn = false;
            } else break;
        }
        const step = state.settlementNext[0];
        if (step.kind === "arrivals" && Object.keys(window.stages).length) break;
        if (state.pendingNavalAvoid || state.pendingNavalRetreat || state.pendingNavalCasualties || state.pendingLandAvoid || state.pendingLandIntercept || state.pendingFieldCards || state.pendingAssaultCards || state.pendingNavalCards || state.pendingNavalAfterRoll) break;
        if (state.pendingNavigation || state.pendingGouvernante || state.pendingBlackQueen || state.pendingTreasureFleet ||
            state.pendingNostradamus) break;
        if (step.kind === "event" && (state.pendingEspionage || state.pendingCardEvent || state.pendingConversion || state.pendingTutorialEvent)) break;
        state.settlementNext.shift();
        const power = "power" in step ? step.power : step.kind === "response" ? step.action.power :
            step.kind === "arrivals" || step.kind === "navalOrder" ? state.pendingNavalMoves?.power : undefined;
        const stepCtx = {...ctx, activePlayers: Object.keys(window.stages).length ? window.stages : null,
            playerID: power ? ownerOf(state, power) : undefined};
        const name = step.kind === "response" ? step.action.move : step.kind;
        run(state, stepCtx, window, name, (board, context) => executeStep(step, board, context), {}, power);
    }
    finishWindow(state, ctx, window);
};

export const confirmSettlement = (state: VQGame, ctx: Ctx, id: string, revision: number) => {
    const review = activeReview(state, ctx, id, revision);
    const seat = ctx.playerID;
    if (!review || !seat || review.confirmed.includes(seat)) return INVALID_MOVE;
    review.confirmed.push(seat);
    pushLog(state, `${id} v${revision} · P${Number(seat) + 1} confirmed.`);
    if (review.confirmed.length !== review.seats.length) return;
    if (Object.keys(review.proposal).length && !applyProposal(state, review)) return INVALID_MOVE;
    state.settlementReviews!.shift();
    if (review.kind === "cleanup") autoResolveMoriscoUnrest(state);
    if (["ports", "quarters", "cleanup"].includes(review.kind)) {
        autoResolveWinterLossChoices(state);
        autoResolveWinterNavalLossChoices(state);
        autoResolveWinterReturnChoices(state);
    }
    if (review.kind === "annual") {
        updateAnnualStandings(state);
        state.winterComplete = true;
        if (checkVictory(state, false, null)) state.settlementVictory = "annual";
    } else if (review.kind === "automatic") {
        delete state.victoryBasis;
        if (checkImmediateVictory(state, "action")) state.settlementVictory = "automatic";
    } else if (ctx.phase === "action" && !state.settlementNext?.length && checkImmediateVictory(state, "action")) {
        state.victoryBasis = review.fields.filter(field => /^(control|religion|unrest|offMap)\./.test(field.id)).map(field =>
            ({...field, original: review.proposal[field.id] ?? field.original}));
    }
    advance(state, ctx, state.settlementWindow ?? {stages: {}});
};

export const reviewMoves: MoveMap<VQGame> = Object.fromEntries(Object.entries({adjustSettlement, resetSettlementAdjustment, confirmSettlement})
    .map(([name, move]) => [name, {move, client: false, undoable: false}]));

export const reviewedMoves = (moves: MoveMap<VQGame>): MoveMap<VQGame> => Object.fromEntries(Object.entries(moves).map(([name, definition]) => {
    const options = typeof definition === "function" ? {move: definition} : definition;
    const move = (state: VQGame, ctx: Ctx, ...args: unknown[]) => {
        if (state.settlementReviews?.length) return INVALID_MOVE;
        const window: Window = {stages: {...ctx.activePlayers}};
        const result = run(state, ctx, window, name, (board, context) => options.move(board, context, ...args), args[0] ?? {}, state.activePower);
        if (result === INVALID_MOVE) return result;
        advance(state, ctx, window);
    };
    const redact = options.redact ?? ["playCard", "chooseCardEvent", "chooseEspionage", "chooseMutinyDiscard", "respondAction"].includes(name);
    return [name, {...options, move, redact, client: false, undoable: (state: VQGame) => !state.settlementReviews?.length}];
}));

export const reviewedStages = (stages: StageMap<VQGame>): StageMap<VQGame> => ({
    ...Object.fromEntries(Object.entries(stages).map(([name, stage]) => [name, {...stage, moves: reviewedMoves(stage.moves ?? {})}])),
    [stageName]: {moves: reviewMoves},
});

export const reviewTurnStart = (state: VQGame, ctx: Ctx, begin: Run) => {
    const window: Window = {stages: {}};
    if (state.colonyCheckDue) {
        delete state.colonyCheckDue;
        state.settlementNext = [{kind: "colonies"}];
        begin(state, capture(ctx, window, {dice: [], involved: [], next: []}));
        advance(state, ctx, window);
    } else if (ctx.phase === "action" && checkImmediateVictory(state, "action")) {
        begin(state, capture(ctx, window, {dice: [], involved: [], next: []}));
        advance(state, ctx, window);
    } else begin(state, ctx);
};
