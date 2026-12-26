import {Ctx} from "boardgame.io";
import {deferStep, involve, SettlementStep, traceOf} from "./settlementSteps";
import {assassinationTargets, beginEspionageEvent, beginInformantCut, beginMassacre, beginNorthernRising, canPlayEspionageEvent, canPlayInformantCut, canPlayMassacre, canPlayNorthernRising, espionageAvailable, isEspionageEvent, plantOperative, startEspionage, espionageState} from "./espionage";
import {INVALID_MOVE} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {CardDef,
    CityRebelsLossChoice,
    Controller,
    HreReligiousPreference,
    HRE_RELIGIOUS_PREFERENCE_NAMES,
    landCount,
    LandKind,
    LandStack,
    MinorPower,
    MINOR_POWERS,
    NavalKind,
    NavalStack,
    navalCount,
    POWER_INDEX,
    POWER_INFO,
    NAVAL_LIMITS,
    PROTESTANT_LAND_LIMITS,
    PROTESTANT_NAVAL_LIMITS,
    REGULAR_LIMITS,
    POWERS,
    Power,
    Religion,
    ReligionArea,
    VQGame,
    Treasure,
    WinterNavalAllocation,
    isPower,
    isSpecialTreasure,
    treasureCp,
    treasureName,
    powerAt, spaceHomes, MINOR_REGULAR_LIMITS, MINOR_NAVAL_LIMITS} from "./constant/general";
import {cardById, cardName} from "./constant/cards";
import i18n from "../constant/i18n";
import {MINOR_DIPLOMACY} from "./data/minorDiplomacy";
import {WORLD_HAZARDS, WORLD_SEA_ZONE_BY_ID, WORLD_SETTLEMENTS, WORLD_SETTLEMENT_BY_ID, WORLD_TRADE_WINDS} from "./data/world";
import {patronById, royalAvailable, seaCaptainById} from "./scenario";
import {actingPower, isActivatedMajor, ownerOf, samePlayer} from "./ownership";
import {moveError} from "./movePolicy";
import {canYieldSpace} from "./negotiation";
import {formationIssue, landMoveIssue, transportMoveIssue} from "./movement";
import {activateMajor, catholicLeagueDealsBlocked, checkCircumnavigation, die, randomSelection, discardTreasure, navigationCheck, treasureExtensionBlocks, recordImpulseAction, resumePendingNavigator, resolvePendingNavigation, resolveMajorDiplomacy, landForceCountController, protestantLandCountByOrigin, protestantNavalCountByOrigin, protestantOriginForSpace, springSeaCrossingBlocked, worldCaptainDamaged, worldCaptainCanReturnHome, retrievableFromDiscard} from "./util";
import {canPlayBattleCard, completeBattleRetreat, playBattleCard, startBattle} from "./combat";
import {beginTutorialEvent, canPlayTutorialEvent} from "./tutorialEvents";
import {canPlayHolyLeague, holyLeagueTracks} from "./holyLeague";
import type {HolyLeagueTrack} from "./holyLeague";
import {beginGrandVizierEvent, cancelEventResponder, canPlayGrandVizier, canPlayUntimelyDeath, cardEventOptions, chooseGrandVizierEvent, isGrandVizier, resolveUntimelyDeath} from "./cardEvents";
import {canConductPiracyInZone, recordPiracyAction, startPiracy} from "./piracy";
import {advanceNavalAvoid, attemptNavalAvoidBattle, attemptNavalInterception, chooseArmadaAbsorb, chooseNavalLoss, completeNavalInterception, interceptionOrderOptions, navalEnemies, playBeaconFires, resolveNavalAvoidChoice, resolveNavalCombat, resolveNavalCombatEnemy, retreatNaval} from "./navalCombat";
export {chooseArmadaAbsorb, chooseNavalLoss};
import type {InterceptionCandidate} from "./navalCombat";
import {offerInterception, resolveBeaconInterception} from "./interception";
import {tutorialSpaceAllowed} from "./tutorial";
import {dutchConversionMode, dutchConversionModes, defaultDutchConversionMode, unionArrasEligibleTargets} from "./unionArras";
import type {DutchConversionMode} from "./unionArras";
import {spanishRoadLeaderId, spanishRoadMilanIssue, spanishRoadPlayIssue, spanishRoadReachable} from "./spanishRoad";
import {tridentineAreaPair} from "./religionAreas";
import {canRemoveReiterMercenaries, removeReiterMercenaries, reiterLossPicks} from "./reiters";
import {LEADER_BY_ID, SEA_CAPTAIN_LEADER_BY_CAPTAIN, isNavalKind, leaderIsArmy, leaderIsNaval} from "./constant/leaders";
import {
    CAPITAL_SPACES,
    KEY_SPACES,
    LAND_NEIGHBORS,
    SEA_ZONE_BY_ID,
    SPACE_BY_ID,
    SPACES,
    inlandPortLink,
    isInlandPort,
    spaceName,
} from "./mapData";
import {
    addBesieger,
    addLand,
    addNaval,
    addNavalUnitsWithSource,
    addTreasure,
    addVp,
    addWalloonGuards,
    addLandStackCounts,
    addLandSourceCounts,
    knightsOfStJohnCanStrikeOttoman,
    knightsOfStJohnOnMap,
    moveLandWithWalloons,
    walloonsMoved,
    spanishLandExcludingWalloons,
    spanishRegularsExcludingWalloons,
    allied,
    applyCatholicLeagueSpace,
    attemptLandAvoidBattle,
    attemptLandInterception,
    advanceLandIntercept,
    landInterceptCandidates,
    advanceLandAvoid,
    landAvoidOptions,
    formationFullyReserved,
    reconcileSiege,
    applyHreReplacement,
    drawTreasure,
    assaultSpace,
    atWar,
    atWarWithMinor,
    applyMoriscoUnrestChoice,
    applyDonJohnReturn,
    applyWinterCaptainReturnChoice,
    applyWinterLandReturnChoice,
    applyWinterNavalReturnChoice,
    autoPlaceNavalLeaderArrivals,
    autoResolveMoriscoUnrest,
    autoResolveOrangeArrival,
    autoResolveWinterCaptainChoices,
    autoResolveWinterLossChoices,
    autoResolveWinterNavalLossChoices,
    autoResolveWinterReturnChoices,
    bestBattle,
    bestPiracy,
    canBuildInNetherlands,
    recordWalloonBuilt,
    canControlSpace,
    canMoveNavalTo,
    canDeclareWar,
    takeLandUnitsFromStack,
    takeNavalUnitsFromStack,
    spanishEntryRestricted,
    triggerSpanishEntryWar,
    capitalOf,
    capitalSpacesFor,
    captureLeaders,
    catholicLeagueSpaceOptions,
    cleanupLand,
    cleanupNaval,
    controllerLabel,
    controllersEnemy,
    defenderLandCount,
    defenderOwners,
    besiegerOwners,
    nearestFriendlyFortified,
    clearWar,
    dealYear,
    discardCard,
    displaceNonFriendlyUnits,
    displacePowerUnits,
    drawCards,
    drawRandomMixedFromHand,
    ensureLand,
    ensureNaval,
    exactLand,
    exactNaval,
    fieldBattle,
    formationCapacity,
    friendlyController,
    friendlyControlled,
    hasLOC,
    hits,
    homeCardChoiceRequired,
    hreReligiousPreferenceRequired,
    inFrenchReligiousArea,
    cityRebelsReceiver,
    irishRebelMoveTargets,
    isCityRebelsTarget,
    isFortifiedSpace,
    isDutchTwoColorSpace,
    isPort,
    isSeaZone,
    landAdjacent,
    landNeighbors,
    leaderPower,
    landDistance,
    leadersAt,
    minorAlly,
    minorAvailable,
    minorWarCost,
    navalAdjacent,
    ownersWithLand,
    ownersWithNaval,
    passBetween,
    navalBlockadeSatisfied,
    portZones,
    seaPathBetweenPorts,
    powerLabel,
    powerVp,
    pushLog,
    rebellionTargets,
    religionCandidates,
    removeCardFromHand,
    removeCardFromGame,
    seatOwnerOf,
    reliefBattle,
    retreatLand,
    addForeignWarLandFromPool,
    addLandFromPool,
    addNavalFromPool,
    landForceCount,
    landPoolRoom,
    navalPoolRoom,
    navalPoolUsed,
    removeLandLosses,
    removePortNavalLosses,
    removeSeaNavalLosses,
    resolveConversions,
    applyConversionRolls,
    advanceConversionAllocation,
    applyConversionAllocationChoice,
    beginConversionAllocation,
    conversionAllocationChoices,
    finishConversionAllocation,
    applyFieldRetreat,
    advanceConversionQueue,
    autoResolvePendingConversion,
    eligibleScienceBonuses,
    resolveEvent,
    resolveImmediateBetrothals,
    resolveMoriscoRevolt,
    resolveOfficialCardEffect,
    resolveMinorDiplomacy,
    resolveMinorWarDeclaration,
    applyMinorIntervention,
    setMinorIsolation,
    resolveRebellion,
    rulerStats,
    roll,
    rudolfIsHreRuler,
    setWar,
    shuffle,
    spaceHasEnemyLand,
    spaceHasEnemyNaval,
    moveLeaders,
    navalSourcesOfStack,
    placeArrivingLeader,
    totalLand,
    totalNaval,
    peaceLockedThisTurn,
    warCost,
    zonePorts,
    declareOttomanTributeWar,
    applyVeteranPilotMarker,
    clearVeteranPilotMarker,
    expeditionNavigation,
    losableHandCards,
    veteranPilotHolder,
    veteranPilotNavigation,
    ottomanTributeTargets,
    tributeAssets,
    canPlayHolyRomanIntercession,
    canPlayOttomanTributeEvent,
} from "./util";
import type {OttomanTributeTarget} from "./util";

export {canPlayHolyLeague};

const power = (G: VQGame, ctx: Ctx): Power => actingPower(G, ctx.currentPlayer);

/**
 * #101 is played as a response in the window opened after another power's turn
 * ends.  The responder is identified by the pending window, not by the turn
 * player, because the response happens before the next action turn begins.
 */
const gregorianResponsePower = (G: VQGame, ctx: Ctx): Power | undefined => {
    const pending = G.gregorianResponse;
    if (pending === undefined || ctx.playerID === undefined || ctx.playerID === null) return undefined;
    if (ownerOf(G, pending.responder) !== ctx.playerID) return undefined;
    if (ctx.activePlayers?.[ctx.playerID] !== "gregorianResponse") return undefined;
    return pending.responder;
};

/**
 * The Virgin Queen (#36) is England's Home card, so a play from an open battle
 * window must always resolve as England.  `ctx.currentPlayer` still points at
 * the attacking power while the battle stage is live, and multi-power seats
 * resolve `power()` through `G.activePower`; both are the attacker when
 * England is the responding defender.  `playVirginQueenCombat` is the only
 * stage-level entry point for this move, so this override only applies to the
 * #36 play and to the retrieved combat card that it resolves internally.
 */
const virginQueenBattlePower = (G: VQGame, ctx: Ctx, cardId: string): Power | undefined => {
    const battle = G.pendingBattle;
    if (battle === undefined || ctx.playerID === undefined || ctx.playerID === null) return undefined;
    if (ownerOf(G, "england") !== ctx.playerID) return undefined;
    const englandInBattle = battle.attacker === "england" || battle.attackers.includes("england") ||
        battle.defender === "england" || battle.defenders.includes("england");
    if (!englandInBattle || !G.powers.england.cards.includes(cardId)) return undefined;
    return "england";
};

/** #45 Scurvy response: the card holder answers an open Navigation Check. */
const navigationResponsePower = (G: VQGame, ctx: Ctx, cardId: string): Power | undefined => {
    const pending = G.pendingNavigation;
    if (pending === undefined || cardId !== "vq-045" || ctx.playerID === undefined || ctx.playerID === null) return undefined;
    if (ownerOf(G, pending.holder) !== ctx.playerID) return undefined;
    return pending.holder;
};

const countAtLocation = (G: VQGame, location: string, owner: Power): number => {
    const stack = isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].naval[owner] : G.spaces[location].naval[owner];
    if (stack !== undefined) return navalCount(stack);
    return owner === "spain" && G.armada?.location === location ? 1 : 0;
};

/**
 * Card #16 FAQ: a response may not skip the Ottoman's first action round
 * (impulse) of the turn.  `actionTurnsThisTurn` counts impulses actually taken
 * this year, so an impulse skipped by another effect does not make the
 * following one the Ottoman's "first".
 */
const haremResponseAllowed = (G: VQGame): boolean => {
    const taken = G.actionTurnsThisTurn?.ottoman;
    if (taken !== undefined) return taken > 1;
    // States assembled directly in tests may not have run a turn begin yet;
    // after the action phase wraps, the Ottoman is past its first impulse.
    return G.phaseTurns > 0 || G.impulse > 1;
};

const haremHolderDeclined = (G: VQGame, holder: Power): boolean =>
    G.haremDeclinedImpulse?.[holder] === G.impulse;

/** Every non-Ottoman power that can still play Sultan's Harem this impulse. */
const haremResponseHolders = (G: VQGame): Power[] =>
    POWERS.filter((power) => power !== "ottoman" && ownerOf(G, power) !== undefined &&
        G.powers[power].cards.includes("vq-016") && !haremHolderDeclined(G, power));

/**
 * In addition to the first-impulse restriction, #16 is offered at most once
 * per holder per Ottoman impulse.  The marker is keyed by holder so declining
 * with one power does not suppress a card that was transferred to another
 * power later in the same impulse.
 */
const haremActionResponseAllowed = (G: VQGame, holder: Power): boolean =>
    haremResponseAllowed(G) && !haremHolderDeclined(G, holder);

/**
 * Every power that may answer an action, in offer order.  Spain keeps its
 * Storms priority, and #16 holders are merged into the same list so one
 * response window can serve every power that holds a legal response card.
 */
const actionResponseResponders = (G: VQGame, active: Power, move: NonNullable<VQGame["pendingAction"]>["move"]): Power[] => {
    const responders: Power[] = [];
    // #15 Storms may be played by any other major power during the active
    // power's impulse.  Spain keeps priority as before; every other seated
    // power holding the card is offered the same window.
    if (move !== "impulse") {
        for (const power of POWERS) {
            if (power !== active && ownerOf(G, power) !== undefined && G.powers[power].cards.includes("vq-015")) {
                responders.push(power);
            }
        }
    }
    if (active === "ottoman") {
        for (const holder of haremResponseHolders(G)) {
            if (haremActionResponseAllowed(G, holder) && !responders.includes(holder)) responders.push(holder);
        }
    }
    return responders;
};

const pendingResponder = (G: VQGame, pending: NonNullable<VQGame["pendingAction"]>): Power =>
    pending.responder ?? (pending.power === "ottoman" ? "spain" : "ottoman");

const canAnswerActionResponse = (G: VQGame, active: Power, responder: Power, move: NonNullable<VQGame["pendingAction"]>["move"]): boolean =>
    (move !== "impulse" && responder !== active && ownerOf(G, responder) !== undefined &&
        G.powers[responder].cards.includes("vq-015")) ||
    (active === "ottoman" && move !== "impulse" && responder !== "ottoman" &&
        haremActionResponseAllowed(G, responder) && G.powers[responder].cards.includes("vq-016"));

const offerActionResponse = (G: VQGame, ctx: Ctx, move: NonNullable<VQGame["pendingAction"]>["move"], args: NonNullable<VQGame["pendingAction"]>["args"]): boolean => {
    if (G.resumeAction) {delete G.resumeAction; return false;}
    const active = power(G, ctx);
    const responders = actionResponseResponders(G, active, move)
        .filter((responder) => canAnswerActionResponse(G, active, responder, move));
    if (responders.length === 0) return false;
    G.pendingAction = {power: active, responder: responders[0], responders, move, args};
    eventsOf(ctx).setActivePlayers({value: Object.fromEntries(
        responders.map((responder) => [ownerOf(G, responder)!, "actionResponse"]))});
    return true;
};

/**
 * Card #16 is a break-between-impulses response: after the Ottoman's first
 * impulse of the turn, every Ottoman impulse start offers a non-Ottoman
 * #16 holder the chance to make the Ottoman skip its next impulse.  The
 * window is opened before the Ottoman performs any action, so recruit,
 * influence, pass and every other impulse action are covered alike.
 */
const offerImpulseResponse = (G: VQGame, ctx: Ctx): boolean => {
    if (ctx.phase !== "action" || G.activePower !== "ottoman" || !haremResponseAllowed(G)) return false;
    const responders = haremResponseHolders(G).filter((holder) => haremActionResponseAllowed(G, holder));
    if (responders.length === 0) return false;
    G.pendingAction = {power: "ottoman", responder: responders[0], responders, move: "impulse", args: {}};
    eventsOf(ctx).setActivePlayers({value: Object.fromEntries(
        responders.map((responder) => [ownerOf(G, responder)!, "actionResponse"]))});
    return true;
};

export const actionResponseOptions = (G: VQGame, responderOverride?: Power): {id: string; label: string}[] => {
    const pending = G.pendingAction;
    if (!pending) return [];
    const responder = responderOverride ?? pendingResponder(G, pending);
    if (pending.responders !== undefined && !pending.responders.includes(responder)) return [];
    return [{id: "continue", label: i18n.chain.vq.engine.allowAction},
        ...(pending.move !== "impulse" && G.powers[responder].cards.includes("vq-015") ? [{id: "storms", label: i18n.chain.vq.engine.playStorms}] : []),
        ...(pending.power === "ottoman" && responder !== "ottoman" && haremActionResponseAllowed(G, responder) &&
            G.powers[responder].cards.includes("vq-016") ? [{id: "harem", label: i18n.chain.vq.engine.playSultansHarem}] : [])];
};

export const respondAction = (G: VQGame, ctx: Ctx, args: {choice: string; responder?: Power}): void | typeof INVALID_MOVE => {
    const pending = G.pendingAction;
    if (!pending) return INVALID_MOVE;
    const responders = pending.responders ?? [pendingResponder(G, pending)];
    // A seat that controls more than one eligible responder names the one that
    // answers.  An explicit responder must be in this window and owned by the
    // calling seat; no fallback keeps a stale selection from answering as a
    // different power.
    const responder = args.responder ?? responders.find((candidate) => ownerOf(G, candidate) === ctx.playerID);
    if (responder === undefined || !responders.includes(responder) || ownerOf(G, responder) !== ctx.playerID) return INVALID_MOVE;
    if (!actionResponseOptions(G, responder).some((entry) => entry.id === args.choice)) return INVALID_MOVE;
    if (args.choice === "continue") {
        G.haremDeclinedImpulse = {...(G.haremDeclinedImpulse ?? {}), [responder]: G.impulse};
    }
    // A declined multi-holder window stays open for the holders that have not
    // answered yet; only the last decline releases the interrupted action.
    if (args.choice === "continue" && responders.length > 1) {
        const remaining = responders.filter((candidate) => candidate !== responder);
        G.pendingAction = {...pending, responder: remaining[0], responders: remaining};
        eventsOf(ctx).setActivePlayers({value: Object.fromEntries(
            remaining.map((candidate) => [ownerOf(G, candidate)!, "actionResponse"]))});
        return;
    }
    delete G.pendingAction;
    eventsOf(ctx).endStage();
    if (responders.length > 1) eventsOf(ctx).setActivePlayers({value: {}});
    if (args.choice === "storms") {
        involve(ctx, responder, pending.power);
        pushLog(G, `${powerLabel(responder)} plays Storms. ${powerLabel(pending.power)} loses 1 CP.`);
        removeCardFromHand(G, responder, "vq-015");
        // Rule 6.2: a card played as a Response cannot be retrieved this turn.
        discardCard(G, responder, "vq-015", true);
        G.powers[pending.power].cp = Math.max(0, G.powers[pending.power].cp - 1);
        G.stormImpulse = G.impulse;
        G.stormMoved = [];
        return;
    }
    if (args.choice === "harem") {
        involve(ctx, responder, pending.power);
        removeCardFromHand(G, responder, "vq-016");
        discardCard(G, responder, "vq-016", true);
        G.skipImpulse = [...(G.skipImpulse ?? []), "ottoman"];
        drawCards(G, ctx, responder, 1);
        pushLog(G, `${powerLabel(responder)} plays Sultan's Harem: the Ottoman skips its next action round and ${powerLabel(responder)} draws a card.`);
    }
    // An impulse-start window has no interrupted action to resume.
    if (pending.move === "impulse") return;
    if (args.choice !== "continue" && deferStep(ctx, {kind: "response", action: pending})) return;
    resumeInterruptedAction(G, ctx, pending);
};

export const resumeInterruptedAction = (G: VQGame, ctx: Ctx, pending: NonNullable<VQGame["pendingAction"]>): void => {
    G.resumeAction = true;
    const activeCtx = {...ctx, playerID: ownerOf(G, pending.power)};
    if (pending.move === "moveLand") moveLand(G, activeCtx, pending.args as Parameters<typeof moveLand>[2]);
    if (pending.move === "moveNaval") moveNaval(G, activeCtx, pending.args as Parameters<typeof moveNaval>[2]);
    if (pending.move === "navalTransport") navalTransport(G, activeCtx, pending.args as Parameters<typeof navalTransport>[2]);
    if (pending.move === "assault") assault(G, activeCtx, pending.args as Parameters<typeof assault>[2]);
    if (pending.move === "piracy") piracy(G, activeCtx, pending.args as Parameters<typeof piracy>[2]);
    delete G.resumeAction;
};

const markAction = (G: VQGame, p: Power): void => {
    G.powers[p].passed = false;
    G.consecutivePasses = 0;
};

const awardMinorInfluence = (G: VQGame, p: Power, minor: MinorPower, amount: number): void => {
    const current = G.powers[p].influence[minor] ?? 0;
    G.powers[p].influence[minor] = Math.min(9, current + amount);
};

const resolveMinorDiplomacyCard = (G: VQGame, ctx: Ctx, p: Power, def: CardDef, target?: string): boolean => {
    const handler = def.officialEffect?.kind === "manual" ? def.officialEffect.handler : "";
    if ((handler === "germanIntervention" || handler === "sublimePorte") && G.majorInfluence) {
        resolveMajorDiplomacy(G, ctx, handler === "germanIntervention" ? "hre" : "ottoman");
        return true;
    }
    if (handler === "kingSebastianDies") {
        for (const major of POWERS) {
            G.minorInfluenceDefaults[major].portugal = major === "england" ? 1 : 0;
            G.powers[major].influence.portugal = G.minorInfluenceDefaults[major].portugal;
        }
        G.portugalEntered = true;
        // Rule 6.3 fills the Portuguese row at every Card Draw, so entry only
        // has to arm the Winter award (20.7); the row is already dealt.
        pushLog(G, "Portugal enters play; England starts with 1 diplomatic influence there.");
        return true;
    }
    if (handler === "irishRebellion") {
        if (!["spain", "france", "hre"].includes(p) || G.minorDiplomacyResolved.includes("ireland")) return false;
        awardMinorInfluence(G, p, "ireland", 2);
        resolveMinorDiplomacy(G, ctx, "ireland");
        if (POWERS.some((major) => G.powers[major].alliedMinors.includes("ireland"))) {
            // Scenario Book FAQ #57: count the COMBINED regulars in Dublin and
            // Kinsale, halve that total (rounding down) and let England choose
            // the distribution between the two spaces.  Then repeat for
            // mercenaries (no per-space minimum one).
            const dublin = G.spaces.dublin?.land.england;
            const kinsale = G.spaces.kinsale?.land.england;
            const regular = Math.floor(((dublin?.regular ?? 0) + (kinsale?.regular ?? 0)) / 2);
            const merc = Math.floor(((dublin?.merc ?? 0) + (kinsale?.merc ?? 0)) / 2);
            const ulster = G.spaces.ulster;
            ulster.land = {};
            ulster.leaders = [];
            // Rule 24.2 step 6: eliminate land units in Ulster, add a fortress
            // there (if not already present), and add 3 Irish land units.  The
            // control marker is set by the activation procedure, not forced
            // back to Ireland here.
            ulster.fortress = true;
            addLandFromPool(G, "ulster", "ireland", "regular", 3);
            pushLog(G, "Ireland rises: Ulster is cleared and 3 Irish rebels are placed.");
            const ally = POWERS.find((major) => G.powers[major].alliedMinors.includes("ireland"));
            const englandOwner = ownerOf(G, "england");
            if (regular + merc > 0 && englandOwner !== undefined) {
                // England's loss choice comes before the Irish free move.
                delete G.pendingRebelMove;
                G.pendingIrishLoss = {power: "england", regular, merc};
                eventsOf(ctx).setActivePlayers({value: {[englandOwner]: "irishLossChoice"}});
                pushLog(G, `Ireland rises: England must remove ${regular} regular(s) and ${merc} mercenary(ies) from Dublin/Kinsale.`);
            } else {
                if (regular + merc > 0) {
                    // No seat controls England: remove Dublin first, then Kinsale.
                    for (const kind of ["regular", "merc"] as const) {
                        let left = kind === "regular" ? regular : merc;
                        for (const id of ["dublin", "kinsale"]) {
                            const units = G.spaces[id]?.land.england;
                            if (units === undefined) continue;
                            const take = Math.min(left, units[kind]);
                            units[kind] -= take;
                            left -= take;
                            cleanupLand(G, id, "england");
                            if (left === 0) break;
                        }
                    }
                    pushLog(G, `England has no seat; removed ${regular} regular(s) and ${merc} mercenary(ies) from Dublin/Kinsale.`);
                }
                if (ally !== undefined) {
                    G.pendingRebelMove = {power: ally, space: "ulster", minor: "ireland"};
                    const allyOwner = ownerOf(G, ally);
                    if (allyOwner !== undefined) {
                        eventsOf(ctx).setActivePlayers({value: {[allyOwner]: "rebelMoveChoice"}});
                    }
                }
            }
        }
        return true;
    }
    if (handler === "scottishLordsRebel") {
        // Rule 24.6: a second evaluation of the same minor in one turn is
        // ignored.  The card is still playable (it is Mandatory), so log the
        // ignored resolution instead of resolving again.
        if (G.minorDiplomacyResolved.includes("scotland")) {
            pushLog(G, "Scottish Lords Rebel: Scotland was already evaluated this turn, so the event is ignored (rule 24.6).");
            return true;
        }
        const edinburghController = G.spaces.edinburgh?.control;
        const modifier = isPower(edinburghController) ? {[edinburghController]: 1} : {};
        const winner = resolveMinorDiplomacy(G, ctx, "scotland", {modifier, scottishLordsAfter: true});
        // #89 option 1 may still be played as a response to this same
        // Diplomatic Status check.  The window's continuation applies the
        // FAQ #74 outcome after the check actually resolves.
        if (G.pendingCardEvent?.kind === "maryResponse") return true;
        applyScottishLordsRebelOutcome(G, winner);
        return true;
    }
    if (handler === "sultanaSafiye" && p !== "ottoman") {
        if (!MINOR_DIPLOMACY.venice.eligible.includes(p) || G.minorDiplomacyResolved.includes("venice")) return false;
        awardMinorInfluence(G, p, "venice", 2);
        resolveMinorDiplomacy(G, ctx, "venice");
        return true;
    }
    if (handler === "donAntonioOfPortugal") {
        if (!G.powers[p].alliedMinors.includes("portugal")) {
            if (!MINOR_DIPLOMACY.portugal.eligible.includes(p) || G.minorDiplomacyResolved.includes("portugal") ||
                !minorAvailable(G, "portugal")) return false;
            awardMinorInfluence(G, p, "portugal", 3);
            resolveMinorDiplomacy(G, ctx, "portugal");
            return true;
        }
        const home = SPACES.find((space) => space.id === target && spaceHomes(space).includes("portugal") && G.spaces[space.id].control === "portugal" &&
            G.spaces[space.id].siege === undefined) ??
            SPACES.find((space) => spaceHomes(space).includes("portugal") && G.spaces[space.id].control === "portugal" &&
                G.spaces[space.id].siege === undefined);
        if (home !== undefined) {
            const placed = addLandFromPool(G, home.id, "portugal", "regular", 3);
            pushLog(G, `Don Antonio places ${placed} Portuguese regular(s) in ${home.name}.`);
            return true;
        }
        return false;
    }
    return false;
};

const foreignWarPower = (handler: string): "ottoman" | "hre" | undefined =>
    handler === "warInPersia" ? "ottoman" : handler === "warWithPoland" ? "hre" : undefined;

const startForeignWar = (G: VQGame, ctx: Ctx, cardId: string, beneficiary: "ottoman" | "hre", enemyUnits: number): void => {
    const enemy = beneficiary === "ottoman" ? "Persia" : "Poland";
    G.foreignWars[beneficiary] = {
        power: beneficiary,
        cardId,
        enemy,
        enemyUnits,
        units: {regular: 0, merc: 0, cav: 0},
        winnerVp: enemyUnits === 5,
        status: "setup",
    };
    G.powers[beneficiary].cardModifier -= 1;
    G.discard = G.discard.filter((id) => id !== cardId);
    pushLog(G, `${enemyUnits}-unit foreign army appears in ${enemy}; ${powerLabel(beneficiary)} must commit 3–8 land units.`);
    // Rule 23.7: the affected power selects the units immediately, even when
    // another power played the event.  Give that power its own action window.
    G.pendingForeignWar = {power: beneficiary};
    const owner = ownerOf(G, beneficiary);
    if (owner !== undefined) {
        eventsOf(ctx).setActivePlayers({value: {[owner]: "foreignWarSetup"}});
    }
};

// Rule 11's action-type map and its helpers live in `util.ts` (so espionage can
// share them without an import cycle) and are re-exported here for callers and
// tests that import from `./moves`.
export {ACTION_TYPES} from "./util";
export type {ActionType} from "./util";

const spend = (G: VQGame, p: Power, cost: number, action?: string): boolean => {
    if (G.powers[p].cp < cost) {
        return false;
    }
    // Rule 11: treasure-extension actions must differ in type from the actions
    // paid for by the card (or by a Mandatory Event's 2 CP) earlier this impulse.
    if (treasureExtensionBlocks(G, p, action)) {
        return false;
    }
    G.powers[p].cp -= cost;
    recordImpulseAction(G, p, action);
    markAction(G, p);
    return true;
};

/**
 * Spend CP for the two actions allowed by the Jilted by Elizabeth table
 * (Diplomatic Influence and mercenaries).  Restricted CP is consumed before
 * ordinary CP, and is never available to any other action.
 */
const spendInfluenceOrMerc = (G: VQGame, p: Power, cost: number, action?: string): boolean => {
    const ps = G.powers[p];
    const restricted = Math.min(ps.jiltedCp ?? 0, cost);
    const normal = cost - restricted;
    if (ps.cp < normal) return false;
    if (restricted === 0) return spend(G, p, cost, action);
    if (treasureExtensionBlocks(G, p, action)) return false;
    ps.cp -= normal;
    const remaining = (ps.jiltedCp ?? 0) - restricted;
    if (remaining > 0) ps.jiltedCp = remaining; else delete ps.jiltedCp;
    recordImpulseAction(G, p, action);
    markAction(G, p);
    return true;
};

/** Rule 6.1/11: Mandatory Events must be played during this turn's Action Phase. */
const hasUnplayedMandatory = (G: VQGame, p: Power): boolean =>
    G.powers[p].cards.some((id) => cardById(id).officialKind === "mandatory");

/** Rule 11: why a power may not pass (or end an impulse without playing a card). */
export type PassBlock = "played" | "mandatory" | "home" | "admin";

/**
 * Rule 11: a power may not pass while it has already played a card, while a
 * Home card or Mandatory Event is still in hand, or while its hand exceeds the
 * ruler's Administrative Rating.  Keep this shared by `pass` and `endImpulse`;
 * the UI uses the same codes to disable the buttons and explain why.
 */
export const passBlockReasons = (G: VQGame, p: Power): PassBlock[] => {
    const reasons: PassBlock[] = [];
    if (G.powers[p].cardPlayed) reasons.push("played");
    if (hasUnplayedMandatory(G, p)) reasons.push("mandatory");
    if (G.powers[p].cards.some((id) => cardById(id).kind === "home")) reasons.push("home");
    if (G.powers[p].cards.length > rulerStats(G, p).admin) reasons.push("admin");
    return reasons;
};

export const passBlock = (G: VQGame, p: Power): PassBlock | undefined => passBlockReasons(G, p)[0];

const canUseCardForWar = (c: CardDef): boolean => c.kind !== "home" && c.officialKind !== "mandatory";

const payWarCost = (G: VQGame, p: Power, cost: number): boolean => {
    // Rule 9.4 step 3 computes the *total* cost of the declarations made in the
    // diplomacy step and pays it with cards or treasures whose CP value is at
    // least that total.  Any excess paid for one declaration therefore covers
    // the next declaration in the same step instead of being lost.
    const credits = (G.warCredit ??= {});
    const credit = credits[p] ?? 0;
    if (credit > 0) {
        if (credit >= cost) {
            credits[p] = credit - cost;
            return true;
        }
        cost -= credit;
        delete credits[p];
    }
    const paidFromCards = payWarCostInCards(G, p, cost);
    if (!paidFromCards) return false;
    return true;
};

const payWarCostInCards = (G: VQGame, p: Power, cost: number): boolean => {
    const usable = G.powers[p].cards
        .filter((id) => canUseCardForWar(cardById(id)))
        .sort((a, b) => cardById(a).cp - cardById(b).cp);
    let total = 0;
    const toDiscard: string[] = [];
    for (const c of usable) {
        if (total >= cost) {
            break;
        }
        total += cardById(c).cp;
        toDiscard.push(c);
    }
    if (total < cost) {
        // Treasures may be used to pay for declarations of war (rule 9.4).
        // Special treasures have no CP value and cannot pay this cost.
        while (total < cost) {
            const index = G.powers[p].treasures.findIndex((t) => !isSpecialTreasure(t));
            if (index < 0) break;
            const [spent] = G.powers[p].treasures.splice(index, 1);
            total += treasureCp(spent);
            // Rule 6.3: a spent counter joins the treasure discard pile and
            // only returns to the pool in the next Card Draw.
            discardTreasure(G, spent);
        }
        if (total < cost) {
            return false;
        }
    }
    for (const c of toDiscard) {
        removeCardFromHand(G, p, c);
        discardCard(G, p, c, false);
    }
    if (total > cost) {
        G.warCredit = {...(G.warCredit ?? {}), [p]: (G.warCredit?.[p] ?? 0) + (total - cost)};
    }
    return true;
};

// --------------------------------------------------------------------------
// Action Phase: impulses
// --------------------------------------------------------------------------

/**
 * Virgin Queen home card: retrieve a discard or jilt Elizabeth's suitor.
 *
 * Retrieve targets (card text: keep the card or play it immediately):
 * - `retrieve`                       – take the first non-Home discard card into hand.
 * - `retrieve:<cardId>`              – take that exact card into hand (kept).
 * - `retrieve:<cardId>:play`         – take that card and resolve its event now.
 * - `retrieve:<cardId>:play:<target>` – same, passing `<target>` as the card's
 *   own event target (for example `retrieve:vq-005:play:france`).
 * - `jilt`                           – break Elizabeth's betrothal.
 * - no target                        – jilt when she is betrothed, otherwise
 *   take the first retrievable card.
 *
 * Immediate play delegates to {@link playCard}, so the retrieved card's normal
 * event timing, target and eligibility requirements still apply.  If the card
 * cannot legally be played in the current state it stays in the discard pile.
 */
interface VirginQueenChoice {
    /** Elizabeth's open betrothal, if any. */
    betrothal: VQGame["betrothals"][number] | undefined;
    /** The player asked for the retrieve use (with or without a card id). */
    isRetrieve: boolean;
    /** Card id the player named, or undefined for "the first retrievable card". */
    retrieveTarget: string | undefined;
    playImmediately: boolean;
    /** Event target for the retrieved card's immediate play. */
    eventTarget: string | undefined;
}

const parseVirginQueenTarget = (G: VQGame, target?: string): VirginQueenChoice => {
    const betrothal = G.betrothals.find((b) => b.female === "elizabeth");
    const retrievePrefix = "retrieve:";
    const retrieveSpec = target !== undefined && target.startsWith(retrievePrefix)
        ? target.slice(retrievePrefix.length) : undefined;
    const isRetrieve = target === "retrieve" || retrieveSpec !== undefined;
    let retrieveTarget = retrieveSpec;
    let playImmediately = false;
    let eventTarget: string | undefined;
    if (retrieveSpec !== undefined) {
        const separator = retrieveSpec.indexOf(":");
        if (separator >= 0) {
            const rest = retrieveSpec.slice(separator + 1);
            if (rest === "play" || rest.startsWith("play:")) {
                retrieveTarget = retrieveSpec.slice(0, separator);
                playImmediately = true;
                eventTarget = rest === "play" ? undefined : rest.slice("play:".length);
            }
        }
    }
    return {betrothal, isRetrieve, retrieveTarget, playImmediately, eventTarget};
};

/**
 * Whether the card has a legal event use right now.  The printed card is a
 * choice of two uses, so playing it as an event when neither is available
 * would silently burn a Home card; `playCard` rejects that before mutating
 * the hand (see the guard where the Virgin Queen handler is dispatched).
 */
export const canPlayVirginQueenEvent = (G: VQGame, p: Power, target?: string): boolean => {
    const elizabeth = G.royals.find((r) => r.id === "elizabeth");
    if (elizabeth === undefined || !elizabeth.alive) return false;
    const {betrothal, isRetrieve, retrieveTarget} = parseVirginQueenTarget(G, target);
    if (target === "jilt") return betrothal !== undefined;
    if (betrothal !== undefined && !isRetrieve) return true;
    if (retrieveTarget !== undefined) {
        return retrievableFromDiscard(G, p, retrieveTarget) && G.discard.includes(retrieveTarget);
    }
    return G.discard.some((id) => retrievableFromDiscard(G, p, id));
};

const resolveVirginQueenEvent = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const elizabeth = G.royals.find((r) => r.id === "elizabeth");
    if (elizabeth === undefined || !elizabeth.alive) {
        pushLog(G, "Elizabeth I is dead; the Virgin Queen event has no effect.");
        return;
    }
    const {betrothal, isRetrieve, retrieveTarget, playImmediately, eventTarget} = parseVirginQueenTarget(G, target);
    if (target === "jilt" && betrothal === undefined) {
        pushLog(G, "Elizabeth I is not betrothed; there is no marriage to break off.");
        return;
    }
    if (betrothal !== undefined && !isRetrieve) {
        const groom = G.royals.find((r) => r.id === betrothal.male);
        G.betrothals = G.betrothals.filter((b) => b !== betrothal);
        // The +2 Wedding Festivities marker is tied to the French marriage
        // that was just called off, so it leaves play with the betrothal.
        if (groom?.power === "france") delete G.marriageFestivities;
        if (groom !== undefined) {
            involve(ctx, groom.power);
            const roll = die(ctx, 6);
            G.lastRolls = `Jilted by Elizabeth: ${roll}`;
            pushLog(G, `${powerLabel(groom.power)} is jilted by Elizabeth I: ${G.lastRolls}.`);
            if (roll >= 5) {
                const amount = roll === 6 ? 2 : 1;
                G.powers[groom.power].marriageCardModifier = (G.powers[groom.power].marriageCardModifier ?? 0) + amount;
                pushLog(G, `${powerLabel(groom.power)} gains ${amount} +1 Card marker(s).`);
            } else if (roll >= 2) {
                // Rule 23.3: this compensation may only buy Diplomatic Influence
                // and/or mercenaries, so it is tracked separately from normal CP.
                G.powers[groom.power].jiltedCp = (G.powers[groom.power].jiltedCp ?? 0) + roll;
                pushLog(G, `${powerLabel(groom.power)} gains ${roll} CP for Diplomatic Influence and/or Mercenaries.`);
            } else {
                pushLog(G, "No compensation is awarded.");
            }
        }
        drawCards(G, ctx, p, 1);
        return;
    }
    // Rule 6.2: Mandatory Events may never be retrieved, and a power may never
    // retrieve a card it played this turn.  Filter both here so the automatic
    // pick and an explicit `retrieve:<card>` honour the same restriction.
    const retrievable = (id: string): boolean => retrievableFromDiscard(G, p, id);
    const index = retrieveTarget !== undefined
        ? (retrievable(retrieveTarget) ? G.discard.indexOf(retrieveTarget) : -1)
        : G.discard.findIndex(retrievable);
    if (index < 0) {
        pushLog(G, "England finds no retrievable card in the discard pile.");
        return;
    }
    const card = G.discard[index];
    if (!playImmediately) {
        G.discard.splice(index, 1);
        G.powers[p].cards.push(card);
        pushLog(G, `England retrieves ${cardById(card).name} from the discard pile.`);
        return;
    }
    const def = cardById(card);
    if (def.kind === "home") {
        pushLog(G, `England cannot play ${def.name} from the discard pile.`);
        return;
    }
    G.discard.splice(index, 1);
    G.powers[p].cards.push(card);
    pushLog(G, `England takes ${def.name} from the discard pile.`);
    if (deferStep(ctx, {kind: "retrieve", power: p, card, index, target: eventTarget})) return;
    resumeRetrievedCard(G, ctx, p, card, index, eventTarget);
};

export const resumeRetrievedCard = (G: VQGame, ctx: Ctx, p: Power, card: string, index: number, eventTarget?: string): void => {
    const def = cardById(card);
    // Delegate to the normal event play so the card's own timing/target rules
    // apply.  cardPlayed is already true from the Virgin Queen card itself;
    // clear it temporarily so playCard accepts the immediate event play.
    const wasCardPlayed = G.powers[p].cardPlayed;
    G.powers[p].cardPlayed = false;
    const played = playCard(G, ctx, {cardId: card, asEvent: true, ...(eventTarget !== undefined ? {target: eventTarget} : {})});
    if (played === INVALID_MOVE) {
        // playCard validates before mutating, so undoing the retrieval restores
        // the discard pile unchanged.
        removeCardFromHand(G, p, card);
        G.discard.splice(index, 0, card);
        G.powers[p].cardPlayed = wasCardPlayed;
        pushLog(G, `England cannot play ${def.name} now; it remains in the discard pile.`);
    }
};

/** Spanish Armada home card: place it and grant CP, or grant CP if already placed. */
/** Treasure Fleet mandatory event (23.2). */
/** Apply piracy/treasure-fleet hits to an expedition; returns whether it survives. */
const applyExpeditionDamage = (G: VQGame, captainId: string, hits: number): boolean => {
    const expedition = G.worldCaptains[captainId];
    if (expedition === undefined) return false;
    let remaining = hits;
    while (remaining > 0) {
        remaining -= 1;
        if (expedition.companion !== undefined) {
            if (!expedition.damaged) {
                expedition.damaged = true;
            } else if (!expedition.companionDamaged) {
                expedition.companionDamaged = true;
            } else {
                const companion = expedition.companion;
                clearVeteranPilotMarker(G, companion);
                delete expedition.companion;
                delete expedition.companionDamaged;
                pushLog(G, `${companion} is removed from the Drake/Hawkins expedition.`);
            }
            continue;
        }
        if (!expedition.damaged) {
            expedition.damaged = true;
            continue;
        }
        delete G.worldCaptains[captainId];
        G.powers[expedition.power].seaCaptains = G.powers[expedition.power].seaCaptains.filter((id) => id !== captainId);
        clearVeteranPilotMarker(G, captainId);
        return false;
    }
    return true;
};

/** 16.5 loot storage: undamaged carries 2, damaged 1; excess is discarded. */
const storeExpeditionLoot = (G: VQGame, captainId: string, treasure: Treasure): void => {
    const expedition = G.worldCaptains[captainId];
    if (expedition === undefined) return;
    const cap = worldCaptainDamaged(expedition) ? 1 : 2;
    const loot = [...(expedition.treasureValues ?? []), treasure];
    if (loot.length > cap) {
        loot.sort((a, b) => treasureCp(b) - treasureCp(a));
        const kept = loot.slice(0, cap);
        const excess = loot.slice(cap);
        discardTreasure(G, ...excess);
        pushLog(G, `${captainId} discards ${excess.length} excess loot treasure(s).`);
        expedition.treasureValues = kept;
    } else {
        expedition.treasureValues = loot;
    }
};

const treasureFleetZone = (G: VQGame, roll: number): string =>
    roll <= 2 ? "northAtlantic" : roll <= 4 ? "antilles" :
        roll === 5 ? "spanishMain" : (G.worldControls.philippines === "spain" ? "mexicanCoast" : "spanishMain");

const TREASURE_FLEET_ZONES = ["northAtlantic", "antilles", "spanishMain", "mexicanCoast"] as const;

const finishTreasureFleet = (
    G: VQGame, ctx: Ctx, fleet: Treasure[], escorts: number, zone: string, target?: string,
): void => {
    // Impulse order across powers; multiple expeditions of the same power
    // attack in the owning player's order (target can list captain ids).
    const requestedOrder = target?.split(/[:|,]/).filter((token) => G.worldCaptains[token] !== undefined) ?? [];
    const rank = (id: string): number => {
        const index = requestedOrder.indexOf(id);
        return index >= 0 ? index : Number.POSITIVE_INFINITY;
    };
    const expeditions = Object.entries(G.worldCaptains)
        .filter(([, expedition]) => expedition.location === zone)
        .sort(([a, ea], [b, eb]) =>
            POWER_INDEX[ea.power] - POWER_INDEX[eb.power] ||
            (ea.power === eb.power ? rank(a) - rank(b) || a.localeCompare(b) : a.localeCompare(b)));
    pushLog(G, `Treasure Fleet appears in ${WORLD_SEA_ZONE_BY_ID[zone].nameEn} with ${fleet.length} treasure(s).`);
    let escortsLeft = escorts;
    for (const [id, expedition] of expeditions) {
        const captain = seaCaptainById(id);
        if (captain === undefined) continue;
        const attackDice = (worldCaptainDamaged(expedition) ? 1 : 2) + captain.piracy;
        involve(ctx, "spain", expedition.power);
        const defenseDice = 1 + escortsLeft;
        const attackHits = hits(roll(ctx, attackDice));
        const defenseHits = hits(roll(ctx, defenseDice));
        const net = attackHits - defenseHits;
        G.lastRolls = `Treasure Fleet attack by ${captain.nameEn}: ${attackHits} hits vs ${defenseHits}`;
        pushLog(G, G.lastRolls);
        if (net > 0) {
            // Rule 23.2 step 4: awards must be divided as equally as possible
            // between the possible awards (treasure, escort, VP).  Repeat an
            // award only after every other currently possible award got one.
            const counts = {treasure: 0, escort: 0, vp: 0};
            let awards = net;
            while (awards > 0) {
                const available: ("treasure" | "escort" | "vp")[] = [];
                if (fleet.length > 0) available.push("treasure");
                if (escortsLeft > 0) available.push("escort");
                available.push("vp");
                const minCount = Math.min(...available.map((kind) => counts[kind]));
                const choice = available.find((kind) => counts[kind] === minCount)!;
                counts[choice] += 1;
                if (choice === "treasure") {
                    const index = Math.min(fleet.length - 1, Math.max(0, randomSelection(ctx, fleet.length) - 1));
                    const [treasure] = fleet.splice(index, 1);
                    storeExpeditionLoot(G, id, treasure);
                    pushLog(G, `${captain.nameEn} captures a treasure as loot.`);
                } else if (choice === "escort") {
                    escortsLeft -= 1;
                    pushLog(G, "An escorting galleon is eliminated.");
                } else {
                    addVp(G, expedition.power, 1);
                    pushLog(G, `${captain.nameEn} gains 1 piracy VP.`);
                }
                awards -= 1;
            }
        } else if (net < 0) {
            const damage = -net;
            const survived = applyExpeditionDamage(G, id, damage);
            if (!survived) {
                const lost = expedition.treasureValues ?? [];
                if (lost.length > 0) {
                    discardTreasure(G, ...lost);
                    expedition.treasureValues = [];
                    pushLog(G, `${lost.length} loot treasure(s) are lost with the expedition.`);
                }
                pushLog(G, `${captain.nameEn}'s expedition is eliminated.`);
            } else {
                pushLog(G, `${captain.nameEn} is damaged.`);
            }
        }
    }
    G.treasureFleetEscorts = escortsLeft;
    // Rule 23.2 step 5: chosen treasures not drawn by an expedition go to Spain.
    for (const treasure of fleet) G.powers.spain.treasures.push(treasure);
};

/** #38 step 1: draw the extra treasure and add it to the Spanish row. */
const prepareTreasureFleet = (G: VQGame, ctx: Ctx): void => {
    involve(ctx, "spain");
    const extra = drawTreasure(G, ctx);
    if (extra !== undefined) {
        G.spanishTreasureRow = [...(G.spanishTreasureRow ?? []), extra];
        pushLog(G, "An extra treasure joins the Spanish treasure row.");
    }
};

/** #38 steps 2-6: select the convoy, roll the attack zone and resolve it. */
const resolveTreasureFleetSelection = (G: VQGame, ctx: Ctx, target?: string): void => {
    // Rule 23.2 step 2: Spain sends 3 treasures with two escorting galleons,
    // otherwise 2; too few on the row means the whole row sails.  Optional
    // target parses `pick:<index>:...` or `value:<value>:...`.
    const escorts = G.treasureFleetEscorts ?? 0;
    const row = [...(G.spanishTreasureRow ?? [])];
    const count = Math.min(escorts >= 2 ? 3 : 2, row.length);
    const fleet: Treasure[] = [];
    if (target !== undefined && target.startsWith("pick:")) {
        const indices = [...new Set(target.slice("pick:".length).split(/[:|,]/).map(Number)
            .filter((n) => Number.isInteger(n) && n >= 0 && n < row.length))]
            .slice(0, count)
            .sort((a, b) => b - a);
        const chosen: Treasure[] = [];
        for (const index of indices) chosen.push(...row.splice(index, 1));
        fleet.push(...chosen.reverse());
    }
    if (fleet.length === 0 && target !== undefined && target.startsWith("value:")) {
        const values = target.slice("value:".length).split(/[:|,]/);
        for (const token of values) {
            if (fleet.length >= count) break;
            const value: Treasure | undefined = token === "drawCard" || token === "scienceBonus" || token === "vp"
                ? token : Number.isFinite(Number(token)) ? Number(token) : undefined;
            const index = value === undefined ? -1 : row.indexOf(value);
            if (index >= 0) fleet.push(...row.splice(index, 1));
        }
    }
    if (fleet.length === 0) fleet.push(...row.splice(0, count));
    while (fleet.length < count && row.length > 0) fleet.push(...row.splice(0, 1));
    G.spanishTreasureRow = row;
    const zoneRoll = die(ctx, 6);
    const zone = treasureFleetZone(G, zoneRoll);
    const englishExpedition = Object.values(G.worldCaptains).some((expedition) =>
        expedition.power === "england" && (TREASURE_FLEET_ZONES as readonly string[]).includes(expedition.location));
    const englishInformant = G.informants.some((informant) =>
        informant.owner === "england" && informant.target === "spain" && !informant.neutralized &&
        informant.plantedImpulse < G.impulse);
    const englishOwner = ownerOf(G, "england");
    if (englishExpedition && englishInformant && englishOwner !== undefined) {
        G.pendingTreasureFleet = {power: "england", fleet, escorts, zone, zoneRoll, ...(target !== undefined ? {target} : {})};
        eventsOf(ctx).setActivePlayers({value: {[englishOwner]: "treasureFleetChoice"}});
        pushLog(G, `Treasure Fleet attack zone die: ${zoneRoll} (${WORLD_SEA_ZONE_BY_ID[zone].nameEn}). England may reroll once.`);
        return;
    }
    finishTreasureFleet(G, ctx, fleet, escorts, zone, target);
};

const resolveTreasureFleet = (G: VQGame, ctx: Ctx, target?: string): void => {
    prepareTreasureFleet(G, ctx);
    resolveTreasureFleetSelection(G, ctx, target);
};

/** #38 opened by a power other than Spain: Spain itself chooses the convoy. */
export const chooseTreasureFleetConvoy = (G: VQGame, ctx: Ctx, target?: string): void => {
    resolveTreasureFleetSelection(G, ctx, target);
};

/** #38 step 3: England's one-time reroll decision before the attack resolves. */
export const respondTreasureFleetReroll = (
    G: VQGame, ctx: Ctx, args?: {choice?: string; reroll?: boolean; keep?: boolean},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingTreasureFleet;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID === undefined || ctx.playerID === null || ownerOf(G, pending.power) !== ctx.playerID) return INVALID_MOVE;
    const raw = String(args?.choice ?? "").toLowerCase();
    const defaultReroll = args === undefined || (args.choice === undefined && args.keep === undefined && args.reroll === undefined);
    const keep = args?.keep === true || args?.reroll === false ||
        ["keep", "accept", "decline", "no", "false", "noReroll".toLowerCase(), "noreroll"].includes(raw);
    const reroll = defaultReroll || args?.reroll === true || ["reroll", "roll", "again", "yes", "true", "rerolldie"].includes(raw);
    if (!keep && !reroll) return INVALID_MOVE;
    delete G.pendingTreasureFleet;
    eventsOf(ctx).endStage();
    if (keep) {
        pushLog(G, "England keeps the Treasure Fleet attack zone die.");
        finishTreasureFleet(G, ctx, pending.fleet, pending.escorts, pending.zone, pending.target);
        return;
    }
    const zoneRoll = die(ctx, 6);
    const zone = treasureFleetZone(G, zoneRoll);
    pushLog(G, `England rerolls the Treasure Fleet attack zone die: ${zoneRoll} (${WORLD_SEA_ZONE_BY_ID[zone].nameEn}).`);
    finishTreasureFleet(G, ctx, pending.fleet, pending.escorts, zone, pending.target);
};

export const chooseTreasureFleetReroll = respondTreasureFleetReroll;
export const resolveTreasureFleetReroll = respondTreasureFleetReroll;
export const declineTreasureFleetReroll = (
    G: VQGame, ctx: Ctx,
): void | typeof INVALID_MOVE => respondTreasureFleetReroll(G, ctx, {choice: "keep"});
export const keepTreasureFleetReroll = declineTreasureFleetReroll;

/** #100 Enterprise of England mandatory event (23.3). */
/** #33 Gouvernante de France: place +2 Wedding Festivities on a French match. */
/** #49 Conquest of the Philippines. */
/** #50 Council of Troubles. */
/** #52 Foxe's Book of Martyrs. */
const resolveFoxesBook = (G: VQGame, ctx: Ctx, target?: string): void => {
    // Rule 18.1: the last Catholic space in an area may never be flipped.
    const englishAll = SPACES.filter((space) => space.area === "england");
    const catholicCount = englishAll.filter((space) => G.spaces[space.id].religion === "catholic").length;
    const canConvert = Math.max(0, Math.min(2, catholicCount - 1));
    const tokens = target?.split(":").filter((token) => token !== "") ?? [];
    // The player chooses which English Catholic spaces flip.  The old
    // card-order default is only kept for callers that supply no English
    // target at all (headless tests and legacy clients).
    const chosenEnglish = [...new Set(tokens.filter((id) =>
        englishAll.some((space) => space.id === id)))];
    const english = (chosenEnglish.length > 0 ? chosenEnglish : englishAll
        .filter((space) => G.spaces[space.id].religion === "catholic").map((space) => space.id))
        .slice(0, canConvert);
    for (const id of english) G.spaces[id].religion = "protestant";
    pushLog(G, `Foxe's Book of Martyrs converts ${english.length} English Catholic space(s).`);
    // Printed text: a total of 5 attempts across France, the Netherlands and
    // Scotland, resolved as one conversion batch.  An explicit area target
    // focuses the attempts there.
    const requested = tokens.filter((id): id is ReligionArea =>
        id === "france" || id === "netherlands" || id === "scotland") ?? [];
    const areas: ReligionArea[] = requested.length > 0 ? requested : ["france", "netherlands", "scotland"];
    resolveConversions(G, ctx, "protestant", "protestant", areas, 5);
};

const councilOfTroublesTargets = (G: VQGame): string[] =>
    SPACES.filter((space) => space.area === "netherlands" && G.spaces[space.id].control === "protestant" &&
        !KEY_SPACES.includes(space.id) &&
        totalLand(G, space.id, ownersWithLand(G, space.id)) === 0).map((space) => space.id);

export const councilOfTroublesSpanishUnits = (G: VQGame): number =>
    SPACES.filter((space) => space.area === "netherlands")
        .reduce((total, space) => total + spanishLandExcludingWalloons(G, space.id), 0);

const resolveCouncilOfTroubles = (G: VQGame, ctx: Ctx, target?: string): void => {
    const spanishUnits = councilOfTroublesSpanishUnits(G);
    if (spanishUnits < 5) {
        pushLog(G, "Council of Troubles: Spain has fewer than 5 units in the Netherlands.");
        return;
    }
    const orange = G.leaders.orange;
    if (orange !== undefined && orange.location !== "pool" && orange.location !== "dead") {
        if (G.spaces[orange.location] !== undefined) {
            G.spaces[orange.location].leaders = G.spaces[orange.location].leaders.filter((id) => id !== "orange");
        } else if (G.seaZones[orange.location as keyof VQGame["seaZones"]] !== undefined) {
            G.seaZones[orange.location as keyof VQGame["seaZones"]].leaders =
                G.seaZones[orange.location as keyof VQGame["seaZones"]].leaders.filter((id) => id !== "orange");
        }
        G.leaders.orange = {id: "orange", location: "pool", returnTurn: G.year + 1};
        pushLog(G, "William of Orange is placed on the Turn Track.");
    }
    resolveConversions(G, ctx, "spain", "catholic", "netherlands", 8, true);
    // Printed text: the three spaces must be under Protestant political
    // control, have no garrison, and be **not keys**; unrest does not matter.
    const eligible = councilOfTroublesTargets(G);
    // The card says Spain MAY take up to three spaces, so an explicit empty
    // selection ("none") must take nothing instead of falling back to the
    // automatic first-three choice.
    const requested = target === undefined || target === "none" ? [] :
        [...new Set(target.split(":").filter((id) => eligible.includes(id)))];
    const targets = target === undefined ? eligible.slice(0, 3) :
        (target === "none" ? [] : requested.slice(0, 3));
    for (const id of targets) G.spaces[id].control = "spain";
    G.powers.protestant.marriageCardModifier = (G.powers.protestant.marriageCardModifier ?? 0) + 1;
    pushLog(G, `Council of Troubles converts the Netherlands and takes ${targets.length} space(s); the Protestant gains a +1 Card marker.`);
};

const resolveConquestOfPhilippines = (G: VQGame, ctx: Ctx): void => {
    G.worldControls.philippines = "spain";
    G.philippinesSpanish = true;
    // Printed text: "Immediately add 1 treasure to the 5th box of Spain's New
    // World Treasure track."  The fifth box belongs to the Spanish treasure
    // row, not directly to Spain's hand.
    const row = G.spanishTreasureRow ?? [];
    if (row.length < 5) {
        const treasure = drawTreasure(G, ctx);
        if (treasure !== undefined) G.spanishTreasureRow = [...row, treasure];
    }
    pushLog(G, "Spain conquers the Philippines and gains a fifth New World treasure box.");
};

/** #43 Experienced Navigator: +1 Navigation for one captain (max 3). */
/** #89 Mary Queen of Scots event: +3 French influence then resolve Scotland. */
/** #102 Sir Edward Stafford event: inspect and discard a card or treasure. */
const resolveSirEdwardStafford = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) return;
    // Target grammar: "power" (automatic fallback), "power:card:<card id>",
    // or "power:treasure:<value>".  An unavailable choice falls back to the
    // original automatic selection so older callers keep working.
    const [targetPower, kind, chosen] = target.split(":");
    if (!isPower(targetPower)) return;
    const cards = losableHandCards(G, targetPower);
    const treasures = G.powers[targetPower].treasures;
    if (cards.length === 0 && treasures.length === 0) {
        pushLog(G, "Sir Edward Stafford finds nothing to discard.");
        return;
    }
    if (kind === "card" && chosen !== undefined && cards.includes(chosen)) {
        G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== chosen);
        discardCard(G, targetPower, chosen, false);
        pushLog(G, `Sir Edward Stafford discards ${cardById(chosen).name} from ${powerLabel(targetPower)}.`);
        return;
    }
    if (kind === "treasure" && chosen !== undefined && chosen.trim() !== "") {
        const value: Treasure | undefined = chosen === "drawCard" || chosen === "scienceBonus" || chosen === "vp"
            ? chosen
            : Number.isFinite(Number(chosen)) ? Number(chosen) : undefined;
        const index = value === undefined ? -1 : treasures.indexOf(value);
        if (index >= 0) {
            const [discarded] = G.powers[targetPower].treasures.splice(index, 1);
            discardTreasure(G, discarded);
            pushLog(G, `Sir Edward Stafford discards ${typeof value === "number" ? `a ${value} CP treasure` : `the ${treasureName(value!, "en")} treasure`} from ${powerLabel(targetPower)}.`);
            return;
        }
    }
    if (treasures.length >= cards.length) {
        const index = Math.min(treasures.length - 1, Math.max(0, randomSelection(ctx, treasures.length) - 1));
        const [value] = treasures.splice(index, 1);
        discardTreasure(G, value);
        pushLog(G, `Sir Edward Stafford discards ${typeof value === "number" ? `a ${value} CP treasure` : `the ${treasureName(value, "en")} treasure`} from ${powerLabel(targetPower)}.`);
    } else {
        const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
        G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== card);
        discardCard(G, targetPower, card, false);
        pushLog(G, `Sir Edward Stafford discards ${cardById(card).name} from ${powerLabel(targetPower)}.`);
    }
};

/** #45 Scurvy: -1 Navigation on the next navigation check. */
/** #46 Spanish Fury: take a card from the defender, then draw one. */
/** #44 Sack!: adjacent enemy fortresses may surrender after a fortress falls. */
/** #48 Italian Expert: sponsor an Italian patron for 3 CP without paying. */
/** #35 Patron of Arts, option 2: draw two cards and give one to another power. */
/** #34 Holy Roman Intercession: join one side of a war and punish the other. */
/** #2 Ottoman Tribute: the Ottoman threatens a target, who may offer tribute. */
const resolveOttomanTribute = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const declared = ottomanTributeTargets(G);
    const chosen = target === undefined ? undefined : target.split(":")[0];
    const targetPower = (chosen !== undefined && declared.includes(chosen as never) ? chosen : undefined) as OttomanTributeTarget | undefined;
    if (targetPower === undefined) {
        // The card drawer always supplies a legal target; without one the
        // event has nothing to resolve, so the card just falls through.
        if (declared.length === 0) pushLog(G, "Ottoman Tribute: no legal target; the event has no effect.");
        return;
    }
    if (targetPower === "venice") {
        // Venice is a minor power: it cannot negotiate a tribute, so the
        // threat resolves as an immediate declaration of war.
        declareOttomanTributeWar(G, ctx, "venice");
        G.powers.ottoman.cp += 2;
        pushLog(G, "Venice cannot pay tribute; the Ottoman declares war and gains 2 CP.");
        return;
    }
    const {cards, treasures} = tributeAssets(G, targetPower);
    if (cards.length === 0 && treasures.length === 0) {
        // Nothing to pay – automatic war.
        declareOttomanTributeWar(G, ctx, targetPower);
        G.powers.ottoman.cp += 2;
        pushLog(G, `${powerLabel(targetPower)} has nothing to pay; the Ottoman declares war and gains 2 CP.`);
        return;
    }
    // The target decides whether to offer tribute; if it does, the Ottoman
    // then decides whether to accept and which payment to take.
    const targetOwner = ownerOf(G, targetPower);
    if (targetOwner === undefined) {
        // No seat controls the target (2-/3-/4-player HRE): the target cannot
        // offer tribute, so the threat resolves as an immediate declaration.
        declareOttomanTributeWar(G, ctx, targetPower);
        G.powers.ottoman.cp += 2;
        pushLog(G, `${powerLabel(targetPower)} refuses tribute; the Ottoman declares war and gains 2 CP.`);
        return;
    }
    G.pendingTribute = {target: targetPower, responding: targetPower, step: "offer", choices: ["offer", "refuse"]};
    eventsOf(ctx).setActivePlayers({value: {[targetOwner]: "tributeChoice"}});
    void p;
};

const declareTributeWar = (G: VQGame, ctx: Ctx, target: Power, declinedByOttoman: boolean): void => {
    declareOttomanTributeWar(G, ctx, target);
    G.powers.ottoman.cp += 2;
    pushLog(G, declinedByOttoman
        ? `The Ottoman declines ${powerLabel(target)}'s tribute; war is declared and the Ottoman gains 2 CP.`
        : `${powerLabel(target)} refuses tribute; the Ottoman declares war and gains 2 CP.`);
};

const acceptTribute = (G: VQGame, ctx: Ctx, target: Power, choice: "take_treasure" | "take_card"): void => {
    if (choice === "take_treasure") {
        const treasures = G.powers[target].treasures;
        const value = treasures.splice(Math.max(0, randomSelection(ctx, treasures.length) - 1), 1)[0];
        G.powers.ottoman.treasures.push(value);
        pushLog(G, `${powerLabel(target)} pays tribute: the Ottoman takes a treasure.`);
    } else {
        const {cards} = tributeAssets(G, target);
        const card = cards[Math.max(0, randomSelection(ctx, cards.length) - 1)];
        G.powers[target].cards = G.powers[target].cards.filter((id) => id !== card);
        G.powers.ottoman.cards.push(card);
        pushLog(G, `${powerLabel(target)} pays tribute: the Ottoman takes a card.`);
    }
    drawCards(G, ctx, "ottoman", 1);
};

/** Choices offered in the current tribute window; the engine ids stay stable. */
export const tributeOptions = (G: VQGame): {id: string; label: string}[] => {
    const pending = G.pendingTribute;
    if (pending === undefined) return [];
    const t = i18n.chain.vq.tribute;
    return pending.choices.map((id) => ({
        id,
        label: id === "offer" ? t.offer
            : id === "refuse" ? t.refuse
            : id === "take_treasure" ? t.takeTreasure
            : id === "take_card" ? t.takeCard
            : t.decline,
    }));
};

export const chooseTribute = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingTribute;
    if (pending === undefined || !pending.choices.includes(args.choice)) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.responding)) return INVALID_MOVE;
    const {target} = pending;
    if (pending.step === "offer") {
        if (args.choice === "refuse") {
            delete G.pendingTribute;
            eventsOf(ctx).endStage();
            declareTributeWar(G, ctx, target, false);
            return;
        }
        // The target has offered tribute; the Ottoman now decides whether to
        // accept (taking a card or treasure and drawing one card) or decline.
        const {cards, treasures} = tributeAssets(G, target);
        const choices = [
            ...(treasures.length > 0 ? ["take_treasure"] : []),
            ...(cards.length > 0 ? ["take_card"] : []),
            "decline",
        ];
        const ottomanOwner = ownerOf(G, "ottoman");
        if (ottomanOwner === undefined) {
            delete G.pendingTribute;
            eventsOf(ctx).endStage();
            declareTributeWar(G, ctx, target, true);
            return;
        }
        G.pendingTribute = {target, responding: "ottoman", step: "accept", choices};
        eventsOf(ctx).setActivePlayers({value: {[ottomanOwner]: "tributeChoice"}});
        return;
    }
    if (args.choice === "take_treasure" && G.powers[target].treasures.length === 0) return INVALID_MOVE;
    if (args.choice === "take_card" && tributeAssets(G, target).cards.length === 0) return INVALID_MOVE;
    delete G.pendingTribute;
    eventsOf(ctx).endStage();
    if (args.choice === "decline") declareTributeWar(G, ctx, target, true);
    else if (args.choice === "take_treasure" || args.choice === "take_card") {
        acceptTribute(G, ctx, target, args.choice);
    }
};

/**
 * Section 24.2 step 6: the allied power may move newly placed minor
 * rebels one space after activation.  "decline" skips the movement.
 */
export const chooseRebelMove = (G: VQGame, ctx: Ctx, args: {to: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingRebelMove;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.power)) return INVALID_MOVE;
    const from = pending.space;
    const minor = pending.minor;
    if (args.to === "decline") {
        delete G.pendingRebelMove;
        eventsOf(ctx).endStage();
        pushLog(G, `${powerLabel(pending.power)} declines to move ${minor} rebels.`);
        return;
    }
    // Rule 24.2 step 6: this free move is limited to Ulster -> Dublin and
    // must be permissible under the current diplomatic status.
    if (!irishRebelMoveTargets(G).includes(args.to)) return INVALID_MOVE;
    const source = G.spaces[from]?.land[minor];
    if (source === undefined || landCount(source) === 0) return INVALID_MOVE;
    const stack = {...source};
    const tgt = ensureLand(G, args.to, minor);
    tgt.regular += stack.regular;
    tgt.merc += stack.merc;
    tgt.cav += stack.cav;
    source.regular = 0;
    source.merc = 0;
    source.cav = 0;
    delete G.pendingRebelMove;
    eventsOf(ctx).endStage();
    pushLog(G, `${minor} rebels move from ${from} to ${args.to}.`);
};

/**
 * #57 FAQ: England removes the halved Dublin+Kinsale losses in any
 * combination, one chosen unit per move.  After the last loss the Irish free
 * move opens for the allied major.
 */
export const chooseIrishLoss = (
    G: VQGame, ctx: Ctx, args: {space: "dublin" | "kinsale"; kind: "regular" | "merc"},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingIrishLoss;
    if (pending === undefined || ctx.playerID !== ownerOf(G, pending.power)) return INVALID_MOVE;
    if (args.space !== "dublin" && args.space !== "kinsale") return INVALID_MOVE;
    if (args.kind !== "regular" && args.kind !== "merc") return INVALID_MOVE;
    if (pending[args.kind] <= 0) return INVALID_MOVE;
    const stack = G.spaces[args.space]?.land.england;
    if (stack === undefined || stack[args.kind] <= 0) return INVALID_MOVE;
    stack[args.kind] -= 1;
    pending[args.kind] -= 1;
    cleanupLand(G, args.space, "england");
    if (pending.regular === 0 && pending.merc === 0) {
        delete G.pendingIrishLoss;
        const ally = POWERS.find((major) => G.powers[major].alliedMinors.includes("ireland"));
        if (ally === undefined) {
            eventsOf(ctx).endStage();
            return;
        }
        G.pendingRebelMove = {power: ally, space: "ulster", minor: "ireland"};
        const allyOwner = ownerOf(G, ally);
        if (allyOwner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[allyOwner]: "rebelMoveChoice"}});
        } else {
            eventsOf(ctx).endStage();
        }
    }
};

/**
 * #33 Gouvernante de France option 2: the Protestant selects the French
 * spaces to convert after France's die roll.
 */
export const chooseGouvernanteSpaces = (
    G: VQGame, ctx: Ctx, args: {spaces?: string[] | string; space?: string; chosen?: string[] | string; target?: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingGouvernante;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.chooser)) return INVALID_MOVE;
    const raw = args?.spaces ?? args?.chosen ?? args?.space ?? args?.target;
    const requested = Array.isArray(raw) ? raw
        : typeof raw === "string" ? raw.split(/[:|,\s]+/).filter((id) => id !== "") : [];
    const chosen = [...new Set(requested)];
    const needed = Math.min(pending.result, pending.eligible.length);
    if (chosen.length !== needed || chosen.some((id) => !pending.eligible.includes(id))) return INVALID_MOVE;
    delete G.pendingGouvernante;
    eventsOf(ctx).endStage();
    applyGouvernanteConversion(G, chosen);
};

export const chooseProtestantConversion = chooseGouvernanteSpaces;
export const resolveGouvernanteConversion = chooseGouvernanteSpaces;

/** #3 Spanish Road: place a regular in Milan and prepare one special move. */
const resolveSpanishRoad = (G: VQGame, target?: string): void => {
    if (spanishRoadPlayIssue(G, target) !== undefined) {
        pushLog(G, "Spanish Road requires Spanish control of Milan.");
        return;
    }
    addLandFromPool(G, "milan", "spain", "regular", 1);
    G.spanishRoadAvailable = true;
    G.spanishRoadImpulse = G.impulse;
    pushLog(G, "Spain adds a regular in Milan and prepares a Spanish Road move.");
    // Printed text: "and may move one army leader from any space to Milan."
    const leaderId = spanishRoadLeaderId(target);
    if (leaderId === undefined) return;
    const state = G.leaders[leaderId];
    const def = LEADER_BY_ID[leaderId];
    const from = state?.location;
    if (state === undefined || def === undefined || from === undefined || G.spaces[from] === undefined) return;
    moveLeaders(G, from, "milan", [leaderId]);
    pushLog(G, `Spanish Road moves ${def.name} to Milan.`);
};

export const spanishRoadMove = (G: VQGame, ctx: Ctx, args: {to: string; units?: Partial<LandStack>; leaders?: string[]}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain" || G.spanishRoadAvailable !== true ||
        G.spanishRoadImpulse !== G.impulse ||
        G.spaces[args.to] === undefined || !friendlyControlled(G, "spain", args.to) ||
        spanishRoadMilanIssue(G) !== undefined) return INVALID_MOVE;
    const source = G.spaces.milan.land.spain;
    if (source === undefined) return INVALID_MOVE;
    const stack = {regular: args.units?.regular ?? source.regular, merc: args.units?.merc ?? 0, cav: args.units?.cav ?? 0};
    if (landCount(stack) < 1 || Object.entries(stack).some(([kind, count]) => count < 0 || count > source[kind as "regular" | "merc" | "cav"])) return INVALID_MOVE;
    const availableLeaders = G.spaces.milan.leaders.filter((id) => LEADER_BY_ID[id]?.power === "spain" && leaderIsArmy(id));
    const leaders = args.leaders ?? [];
    if (new Set(leaders).size !== leaders.length || leaders.some((id) => !availableLeaders.includes(id))) return INVALID_MOVE;
    const capacity = formationCapacity(leaders);
    if (landCount(stack) > capacity) return INVALID_MOVE;
    if (!spanishRoadReachable(G).has(args.to)) return INVALID_MOVE;
    const target = ensureLand(G, args.to, "spain");
    moveLandWithWalloons(source, target, stack, {
        sourceController: "spain", sourceLocation: "milan", targetController: "spain", targetLocation: args.to,
    });
    if (landCount(source) === 0) delete G.spaces.milan.land.spain;
    moveLeaders(G, "milan", args.to, leaders);
    delete G.spanishRoadAvailable;
    delete G.spanishRoadImpulse;
    pushLog(G, `Spain uses the Spanish Road from Milan to ${SPACE_BY_ID[args.to].name}.`);
};

const resolveHolyRomanIntercession = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) return;
    const parts = target.split(":");
    const [ally, enemy] = parts;
    // Rule #34: intervene in a war between two *other* major powers.  The HRE
    // can be neither side; allowing it produced a one-sided "HRE is at war
    // with itself" entry on the Diplomatic Status Display.
    if (!isPower(ally) || !isPower(enemy) || ally === enemy || ally === "hre" || enemy === "hre" ||
        !atWar(G, ally, enemy)) return;
    // Scenario Book card FAQ #34: the Holy Roman Empire may not be at war with
    // either power when the event is played, and may not declare war on a
    // power with which it is already allied.
    if (atWar(G, "hre", ally) || atWar(G, "hre", enemy) || allied(G, "hre", enemy)) return;
    G.powers.hre.allies = [...new Set<Power>([...G.powers.hre.allies, ally])];
    G.powers[ally].allies = [...new Set<Power>([...G.powers[ally].allies, "hre"])];
    setWar(G, "hre", enemy, ctx);
    // Optional target arguments: the placement home space and/or an army
    // leader to move there (in either order).  An army leader under siege may
    // still be moved.
    let chosenSpace: string | undefined;
    let leaderId: string | undefined;
    for (const token of parts.slice(2)) {
        if (token === "") continue;
        const leaderDef = LEADER_BY_ID[token];
        const leaderState = G.leaders[token];
        if (leaderDef !== undefined && leaderState !== undefined && leaderIsArmy(token) && token !== "guise") {
            const from = leaderState.location;
            if (from !== "pool" && from !== "dead" && from !== "captured" &&
                (G.spaces[from] !== undefined || G.seaZones[from as keyof VQGame["seaZones"]] !== undefined)) {
                leaderId = token;
            }
        } else if (SPACES.some((space) => space.id === token && spaceHomes(space).includes("hre"))) {
            chosenSpace = token;
        }
    }
    const validHomes = SPACES.filter((space) => spaceHomes(space).includes("hre") && G.spaces[space.id].control === "hre" && !G.spaces[space.id].unrest);
    const chosen = chosenSpace !== undefined ? validHomes.find((s) => s.id === chosenSpace) : undefined;
    const home = chosen ?? validHomes[0];
    if (home !== undefined) {
        addLandFromPool(G, home.id, "hre", "regular", 2);
        if (leaderId !== undefined && G.leaders[leaderId].location !== home.id) {
            const from = G.leaders[leaderId].location;
            moveLeaders(G, from, home.id, [leaderId]);
            pushLog(G, `Holy Roman Intercession moves ${LEADER_BY_ID[leaderId].name} to ${home.name}.`);
        }
    }
    const dice = roll(ctx, 5);
    const ones = dice.filter((die) => die === 1).length;
    // Printed text: "The power that has just gone to war with the Holy Roman
    // Empire may then roll 5 dice; ... place 1 Unrest marker in any 1 Holy
    // Roman Empire home space."  The enemy (not the HRE that played the card)
    // picks the spaces, so open its own stage.  When it has no seat (or the
    // roll produced no 1s) there is nothing to choose and the automatic
    // placement in `finishIntercessionUnrest` still runs.
    G.lastRolls = `Holy Roman Intercession: [${dice.join(",")}] = ${ones} unrest`;
    pushLog(G, `${powerLabel("hre")} allies with ${powerLabel(ally)}, declares war on ${powerLabel(enemy)}, and places ${ones} unrest (${G.lastRolls}).`);
    if (ones > 0 && intercessionCandidates(G).length > 0 && ownerOf(G, enemy) !== undefined) {
        G.pendingIntercession = {power: "hre", responding: enemy, ally, enemy, dice, remaining: ones};
        pushLog(G, `${powerLabel(enemy)} must place ${ones} Unrest marker(s) in Holy Roman home spaces.`);
        eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, enemy)!]: "intercessionChoice"}});
        return;
    }
    finishIntercessionUnrest(G, ones, ctx);
};

/** HRE home spaces that may still take an Unrest marker (FAQ: occupied ones count). */
export const intercessionCandidates = (G: VQGame): string[] =>
    SPACES.filter((space) => spaceHomes(space).includes("hre") && !G.spaces[space.id].unrest).map((space) => space.id);

export const intercessionChoiceOptions = (G: VQGame): {id: string; label: string}[] => {
    const pending = G.pendingIntercession;
    if (pending === undefined) return [];
    const locale: "en" | "zh_CN" = i18n.getLocaleName() === "en" ? "en" : "zh_CN";
    return intercessionCandidates(G).map((id) => ({id, label: spaceName(id, locale)}));
};

/**
 * Complete the #34 Unrest placement without a chooser (no enemy seat, an
 * abandoned window, or a roll with no 1s).  The enemy "may place" the markers
 * in any home space, so an automatic completion draws them at random; a
 * Fisher-Yates shuffle draws exactly n-1 numbers instead of one per comparison
 * (its predecessor used a sort() comparator that rolled dice, which made the
 * random stream depend on engine sort internals and broke replay).
 */
export const finishIntercessionUnrest = (G: VQGame, count: number, ctx?: Ctx): void => {
    const pending = G.pendingIntercession;
    delete G.pendingIntercession;
    const remaining = Math.max(0, pending?.remaining ?? count);
    const spaces = intercessionCandidates(G);
    if (remaining === 0) return;
    if (spaces.length === 0) {
        pushLog(G, "No Holy Roman home space can take Unrest.");
        return;
    }
    // With no chooser the mix is random; with one, `chooseIntercessionUnrest`
    // collects the selected spaces and calls this only for any leftovers.
    const ordered = ctx === undefined ? spaces : shuffle(ctx, spaces);
    const picked = ordered.slice(0, remaining);
    for (const id of picked) G.spaces[id].unrest = true;
    pushLog(G, `Unrest is placed in ${picked.map((id) => SPACE_BY_ID[id].name).join(", ")}.`);
};

export const chooseIntercessionUnrest = (
    G: VQGame,
    ctx: Ctx,
    args: {space: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingIntercession;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.responding)) return INVALID_MOVE;
    if (args.space === "auto") {
        // The printed "may place" is optional; an enemy that does not want to
        // pick every space by hand can let the engine choose the rest.
        finishIntercessionUnrest(G, 0, ctx);
        eventsOf(ctx).endStage();
        return;
    }
    if (!intercessionCandidates(G).includes(args.space)) return INVALID_MOVE;
    G.spaces[args.space].unrest = true;
    pushLog(G, `Unrest in ${SPACE_BY_ID[args.space].name}.`);
    pending.remaining -= 1;
    if (pending.remaining <= 0) {
        delete G.pendingIntercession;
        eventsOf(ctx).endStage();
        return;
    }
    if (intercessionCandidates(G).length === 0) {
        // Every home space already has Unrest; the remaining markers are lost.
        delete G.pendingIntercession;
        eventsOf(ctx).endStage();
        pushLog(G, "No Holy Roman home space can take Unrest.");
    }
};


/** #56 Index of Prohibited Books, option 1: six Catholic attempts. */
/** #83 Dutch Revolt mandatory VP table. */
const resolveDutchRevolt = (G: VQGame): void => {
    const controlled = SPACES.filter((space) => space.area === "netherlands" && !G.spaces[space.id].unrest &&
        G.spaces[space.id].control === "spain").length;
    pushLog(G, `Dutch Revolt: ${controlled} Netherlands space(s) under Spanish control.`);
    if (controlled === 0) {
        addVp(G, "protestant", 3);
    } else if (controlled <= 7) {
        addVp(G, "protestant", 2);
        addVp(G, "england", 1);
    } else if (controlled <= 11) {
        addVp(G, "protestant", 1);
        addVp(G, "england", 1);
        addVp(G, "spain", 1);
    } else if (controlled <= 19) {
        addVp(G, "spain", 2);
    } else {
        addVp(G, "spain", 3);
    }
};

/** #75 Lost Colony: destroy an Atlantic-coast colony unless it rolls 5-6. */
/** #77 Portuguese Raid: remove a southern-ocean colony; draw if Lisbon is held. */
/** #84 Henry III succeeds Charles IX. */
const resolveHenryIII = (G: VQGame): void => {
    G.powers.france.ruler = "henryIII";
    G.powers.france.rulerAdmin = 1;
    G.powers.france.rulerCardBonus = 1;
    const charles = G.royals.find((royal) => royal.id === "charlesIX");
    if (charles !== undefined && !charles.married) {
        charles.alive = false;
        charles.status = "dead";
        G.betrothals = G.betrothals.filter((b) => b.male !== "charlesIX" && b.female !== "charlesIX");
    }
    pushLog(G, "Henry III becomes ruler of France.");
};

/** #85 Murad III succeeds Selim II. */
const resolveMuradIII = (G: VQGame, ctx: Ctx): void => {
    G.powers.ottoman.ruler = "muradIII";
    G.powers.ottoman.rulerAdmin = 1;
    G.powers.ottoman.rulerCardBonus = 0;
    if (ctx.numPlayers <= 4 && G.majorInfluence) resolveMajorDiplomacy(G, ctx, "ottoman");
    pushLog(G, "Murad III becomes Ottoman ruler.");
};

/** #87 Rudolf II succeeds Maximilian II and moves the HRE capital to Prague. */
/** #60 John Knox: convert all but one Scottish space, or add influence. */
/** #63 Nostradamus' Prophecies: draw 4 (8 for France) and keep one. */
/** #61 Menéndez de Avilés: Florida raid, escort, or fortress/patrol. */
/** #62 Northwest Passage: force a navigator to test the passage. */
/** #65 Puritans: draw a random English card or place three English unrest. */
/** #79 Convention of Estates: convert three Netherlands spaces to Protestant. */
/** #67 Spanish Pay Ships Seized: Spain loses two Netherlands regulars. */
/** #71 Black Magic: take a random non-home card from another power. */
/** #68 Taxis Family Courier: give one card to another power and draw one. */
/** #69 Tenth Penny: Protestant rebellion or Spanish card seizure. */
/** #107 Edmund Campion: place a Jesuit and make conversion attempts. */
/** #98 Sultana Safiye option 1: exchange a card with another power. */
/** #80 The Black Queen, option 3: take a card or draw two. */
/** #112 Day of the Barricades: seize Paris under the right conditions. */
/** #103 Act of Abjuration: collect offers for the Protestant to choose. */
const abjurationSpaceHasOtherMajorUnits = (G: VQGame, id: string): boolean => {
    const space = G.spaces[id];
    if (space === undefined) return true;
    const controllers = [...Object.keys(space.land), ...Object.keys(space.naval)] as Controller[];
    if (controllers.some((controller) => controller !== "protestant" && isPower(controller) &&
        ((space.land[controller as Power]?.regular ?? 0) + (space.land[controller as Power]?.merc ?? 0) + (space.land[controller as Power]?.cav ?? 0) > 0 ||
            totalNaval(G, id, [controller as Power]) > 0))) return true;
    return space.leaders.some((leaderId) => {
        const power = LEADER_BY_ID[leaderId]?.power;
        return power !== undefined && power !== "protestant";
    });
};

const abjurationTargetSpaces = (G: VQGame): string[] => SPACES.filter((def) => def.area === "netherlands" &&
    G.spaces[def.id].control === "protestant" && !abjurationSpaceHasOtherMajorUnits(G, def.id)).map((def) => def.id);

const resolveActOfAbjuration = (G: VQGame, ctx: Ctx, _p: Power, target?: string): void => {
    const eligibleSpaces = abjurationTargetSpaces(G);
    const designated = target !== undefined && eligibleSpaces.includes(target) ? target : undefined;
    const offers: {power: Power; space: string}[] = [];
    for (const power of ["england", "france", "hre"] as Power[]) {
        // Scenario Book card FAQ #103: an offer may be accepted from a power
        // at war with the Protestant (status flips from At War to Allied);
        // France may not offer while allied with Spain.  Inactive powers have
        // no seat and cannot make an offer.
        if (ownerOf(G, power) === undefined) continue;
        if (power === "france" && allied(G, "france", "spain")) continue;
        const space = designated ?? eligibleSpaces[0];
        if (space !== undefined) offers.push({power, space});
    }
    if (offers.length === 0) return;
    G.pendingAbjuration = {offers};
    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, "protestant")!]: "abjurationChoice"}});
    pushLog(G, "Act of Abjuration: offers are made; the Protestant must choose one.");
};

export const chooseAbjuration = (G: VQGame, ctx: Ctx, args: {power: Power}): void | typeof INVALID_MOVE => {
    const pending = G.pendingAbjuration;
    if (ctx.playerID !== ownerOf(G, "protestant") || pending === undefined) return INVALID_MOVE;
    const offer = pending.offers.find((candidate) => candidate.power === args.power);
    if (offer === undefined) return INVALID_MOVE;
    if (atWar(G, offer.power, "protestant")) clearWar(G, offer.power, "protestant");
    G.powers[offer.power].allies = [...new Set<Power>([...G.powers[offer.power].allies, "protestant"])];
    G.powers.protestant.allies = [...new Set<Power>([...G.powers.protestant.allies, offer.power])];
    let remaining = 5;
    for (const space of SPACES.filter((def) => spaceHomes(def).includes(offer.power) && G.spaces[def.id].control === offer.power)) {
        const stack = G.spaces[space.id].land[offer.power];
        if (stack === undefined) continue;
        for (const kind of ["regular", "merc", "cav"] as const) {
            if (remaining === 0) break;
            const take = Math.min(remaining, stack[kind] ?? 0);
            if (take > 0) {
                stack[kind] -= take;
                remaining -= take;
                addLand(G, offer.space, offer.power, kind, take);
            }
        }
        if (remaining === 0) break;
    }
    const leaderSpace = SPACES.find((def) => spaceHomes(def).includes(offer.power) && G.spaces[def.id].control === offer.power &&
        G.spaces[def.id].leaders.some((id) => LEADER_BY_ID[id]?.power === offer.power && leaderIsArmy(id)));
    const leader = leaderSpace !== undefined
        ? G.spaces[leaderSpace.id].leaders.find((id) => LEADER_BY_ID[id]?.power === offer.power && leaderIsArmy(id))
        : undefined;
    if (leader !== undefined) {
        const from = G.leaders[leader].location;
        moveLeaders(G, from, offer.space, [leader]);
    }
    addVp(G, offer.power, 1);
    delete G.pendingAbjuration;
    removeCardFromGame(G, "vq-103");
    eventsOf(ctx).endStage();
    pushLog(G, `Act of Abjuration: the Protestant accepts ${powerLabel(offer.power)}'s offer.`);
};

/**
 * #103: "The Protestant may accept only one public offer."  Accepting is
 * optional, and the card is removed from play only if an offer is accepted
 * (removeCondition), so the Protestant may decline every offer.  The card
 * stays in the discard pile and can return to the deck.
 */
export const declineAbjuration = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (G.pendingAbjuration === undefined || ctx.playerID !== ownerOf(G, "protestant")) return INVALID_MOVE;
    delete G.pendingAbjuration;
    eventsOf(ctx).endStage();
    pushLog(G, "Act of Abjuration: the Protestant declines all offers.");
};

/** #18 City State Rebels: five dice against an occupying garrison. */
/** #31 Treachery!: force an immediate assault on a besieged fortress. */
/** #24 Holy League: influence the Papacy and Venice, then resolve. */
/** #27 Knights of St. John: deploy the Knights when they are absent. */
/** #29 Muscovy Company: extra card draws next year (and two years later for England). */
/** #22 Genoese Bankers, option 1: draw two now, one fewer next year. */
/** #32 Calvinist Zeal, option 1: seven attempts in France and the Netherlands. */
/** #5 Papal Bull: the Papal ally chooses and applies one printed benefit. */
const applyPapalBullBenefit = (G: VQGame, ctx: Ctx, ally: Power, target?: string): void => {
    // The printed event explicitly allows the Papal ally to choose no effect.
    if (target === "skip") return;
    // Scenario Book p. 5, Tutorial special rule 5: the first three benefits
    // are not available; only recovering Holy League (or nothing) is legal.
    if (G.scenario === "tutorial" && target !== "holyLeague") return;
    if (target === "excommunicate") {
        if (G.elizabethExcommunicated) return;
        G.elizabethExcommunicated = true;
        pushLog(G, "Papal Bull excommunicates Elizabeth I.");
        return;
    }
    if (target === "holyLeague") {
        // The retrieved card is executed as an event by the Papal ally, so it
        // must satisfy #24's own play conditions too.  This runs after the
        // Papacy resolution above, which is correct: the Papal track is now
        // resolved and cannot count as potential influence for the retrieval.
        // Rule 6.2 also forbids retrieving a card the ally played this turn.
        const retrievable = G.discard.includes("vq-024") && !(G.playedThisTurn?.[ally] ?? []).includes("vq-024");
        if (!retrievable || !canPlayHolyLeague(G, ally)) return;
        G.discard = G.discard.filter((id) => id !== "vq-024");
        resolveHolyLeague(G, ctx, ally);
        return;
    }
    if (target?.startsWith("patron:")) {
        const patron = patronById(G, target.slice("patron:".length));
        if (patron === undefined || patron.region !== "italy" || patron.rating === null ||
            G.powers[ally].patrons.includes(patron.id) || G.patronizedThisTurn.includes(`${ally}:${patron.kind}`)) return;
        G.pendingPatronage.push({power: ally, patronId: patron.id, cp: 3});
        G.patronizedThisTurn.push(`${ally}:${patron.kind}`);
        pushLog(G, `Papal Bull sponsors ${patron.name} for ${powerLabel(ally)}.`);
        return;
    }
    const area = target === "france" || target === "netherlands"
        ? target
        : (["france", "netherlands"] as const)
            .map((id) => ({id, count: SPACES.filter((space) => space.area === id && G.spaces[space.id].religion === "protestant").length}))
            .sort((a, b) => b.count - a.count)[0].id;
    resolveConversions(G, ctx, ally, "catholic", area, 7);
    pushLog(G, `Papal Bull: ${powerLabel(ally)} makes seven Catholic attempts in ${area}.`);
};

/**
 * Resolve the Papacy first (the card's immediate effect), then let the Papal
 * ally choose the benefit.  When the card player is not that ally, the choice
 * is opened through the cardEvent stage for the ally's seat.
 */
const beginPapalBull = (G: VQGame, ctx: Ctx, p: Power, cardId: string, target?: string): void => {
    // Scenario Book FAQ #5: if the Papacy's Diplomatic Status was already
    // resolved this turn, ignore the event entirely (the mandatory-event 2 CP
    // still applies after resolution).
    if (G.minorDiplomacyResolved.includes("papacy")) {
        pushLog(G, "Papal Bull has no effect: the Papacy was already resolved this turn.");
        return;
    }
    resolveMinorDiplomacy(G, ctx, "papacy");
    const ally = POWERS.find((power) => G.powers[power].alliedMinors.includes("papacy") && ownerOf(G, power) !== undefined);
    if (ally === undefined) return;
    if (ownerOf(G, ally) === ownerOf(G, p)) {
        applyPapalBullBenefit(G, ctx, ally, target);
        return;
    }
    G.pendingCardEvent = {kind: "papalBull", cardId, power: p, responding: ally, step: "effect"};
    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, ally)!]: "cardEvent"}});
};

const resolveCalvinistZeal = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target?.startsWith("rebel:")) {
        resolveRebellion(G, ctx, "protestant", target.slice("rebel:".length), 7);
        return;
    }
    if (target?.startsWith("double:")) {
        const [first, second] = target.slice("double:".length).split(":");
        if (first !== undefined) resolveRebellion(G, ctx, "protestant", first, 4);
        if (second !== undefined) resolveRebellion(G, ctx, "protestant", second, 3);
        return;
    }
    resolveConversions(G, ctx, "protestant", "protestant", "france", 7, true);
    resolveConversions(G, ctx, "protestant", "protestant", "netherlands", 7, true);
};

/** Rule 10.6 / #53: Spring Deployment path from a capital to a friendly home space. */
const springDeploymentReachable = (G: VQGame, p: Power, from: string, to: string, unitCount: number): boolean => {
    const pathSpaceAllowed = (id: string): boolean => {
        const state = G.spaces[id];
        if (state === undefined || !friendlyControlled(G, p, id) || state.unrest) return false;
        if (ownersWithLand(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        if (ownersWithNaval(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        return state.leaders.every((leader) => {
            const def = LEADER_BY_ID[leader];
            return def === undefined || friendlyController(G, p, def.power);
        });
    };
    if (to === from || !pathSpaceAllowed(to)) return false;
    const queue: {id: string; crossedSea: boolean}[] = [{id: from, crossedSea: false}];
    const seen = new Set<string>([`${from}:false`]);
    while (queue.length > 0) {
        const current = queue.shift() as {id: string; crossedSea: boolean};
        for (const neighbor of LAND_NEIGHBORS[current.id] ?? []) {
            if (neighbor.pass || !pathSpaceAllowed(neighbor.id)) continue;
            const key = `${neighbor.id}:${current.crossedSea}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (neighbor.id === to) return true;
            queue.push({id: neighbor.id, crossedSea: current.crossedSea});
        }
        if (current.crossedSea || unitCount > 5) continue;
        for (const zone of portZones(current.id)) {
            if (springSeaCrossingBlocked(G, p, zone)) continue;
            if (ownersWithNaval(G, zone).some((owner) => !friendlyController(G, p, owner))) continue;
            for (const port of zonePorts(zone)) {
                if (port === current.id || !pathSpaceAllowed(port)) continue;
                const key = `${port}:true`;
                if (seen.has(key)) continue;
                seen.add(key);
                if (port === to) return true;
                queue.push({id: port, crossedSea: true});
            }
        }
    }
    return false;
};

/** #53 Grand Tour: clear French unrest, then resolve two of the four printed choices. */
const resolveGrandTour = (G: VQGame, _p: Power, target?: string): void => {
    // Printed text gives every choice to the French player, regardless of
    // which power played the card.
    const p: Power = "france";
    const segments = target?.split("|").map((segment) => segment.trim()).filter((segment) => segment !== "") ?? [];
    const hasExplicitTarget = segments.length > 0;
    const chosen = new Set<string>();
    for (const segment of segments) {
        const [mode] = segment.split(":");
        if (mode === "move" || mode === "reinforce" || mode === "paris") chosen.add(mode === "move" ? "move" : "reinforce");
        if (mode === "retrieve" || mode === "nostradamus") chosen.add("retrieve");
    }
    // The printed option adds one French regular in Paris before moving the stack.
    let reinforced = false;
    if (p === "france" && (chosen.has("move") || chosen.has("reinforce"))) {
        addLandFromPool(G, "paris", "france", "regular", 1);
        reinforced = true;
    }
    for (const segment of segments) {
        const [mode, value, extra] = segment.split(":");
        if (mode === "peace" && value !== undefined && isPower(value) && G.powers[p].wars.includes(value)) {
            G.powers[p].wars = G.powers[p].wars.filter((power) => power !== value);
            G.powers[value].wars = G.powers[value].wars.filter((power) => power !== p);
            // Card FAQ #33/#53: displace units if ending the war leaves units
            // in spaces controlled by their former enemy.
            for (const def of SPACES) {
                const state = G.spaces[def.id];
                if (state.control !== value && state.control !== p) continue;
                const displaced = state.control === value ? p : value;
                if (ownersWithLand(G, def.id).includes(displaced) || ownersWithNaval(G, def.id).includes(displaced)) {
                    displacePowerUnits(G, displaced, [def.id]);
                }
            }
            pushLog(G, `Grand Tour makes peace between ${powerLabel(p)} and ${powerLabel(value)}.`);
            chosen.add("peace");
        }
        if (mode === "give" && value !== undefined && isPower(value) && value !== p) {
            const card = extra !== undefined && G.powers[p].cards.includes(extra) && cardById(extra).kind !== "home" && cardById(extra).officialKind !== "mandatory"
                ? extra
                : G.powers[p].cards.find((id) => cardById(id).kind !== "home" && cardById(id).officialKind !== "mandatory");
            if (card !== undefined) {
                G.powers[p].cards = G.powers[p].cards.filter((id) => id !== card);
                G.powers[value].cards.push(card);
            } else if (G.powers[p].treasures.length > 0) {
                G.powers[value].treasures.push(G.powers[p].treasures.pop()!);
            }
            chosen.add("give");
        }
        if (mode === "move" && value !== undefined && value !== "paris" &&
            SPACE_BY_ID[value] !== undefined && spaceHomes(SPACE_BY_ID[value]).includes("france")) {
            const source = G.spaces.paris.land[p];
            const leaders = G.spaces.paris.leaders.filter((id) => LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
            if (source !== undefined && landCount(source) >= 1 && landCount(source) <= formationCapacity(leaders) &&
                springDeploymentReachable(G, p, "paris", value, landCount(source))) {
                const targetStack = ensureLand(G, value, p);
                addLandStackCounts(targetStack, source, {controller: p, sourceLocation: "paris", targetLocation: value});
                delete G.spaces.paris.land[p];
                if (leaders.length > 0) moveLeaders(G, "paris", value, leaders);
                chosen.add("move");
            }
        }
        if (mode === "retrieve" || mode === "nostradamus") chosen.add("retrieve");
        if (mode === "reinforce" || mode === "paris") chosen.add("reinforce");
    }
    for (const space of SPACES.filter((def) => def.area === "france" || spaceHomes(def).includes("france"))) G.spaces[space.id].unrest = false;
    if (hasExplicitTarget) {
        // Explicit mode calls only resolve the modes the caller chose; a
        // single explicit mode (for example `peace:spain`) must not inherit
        // the old fallback reinforcement or Nostradamus retrieval.
        if (chosen.has("retrieve") && G.discard.includes("vq-063")) {
            G.discard = G.discard.filter((id) => id !== "vq-063");
            G.powers[p].cards.push("vq-063");
        }
    } else {
        // Legacy no-target calls keep the old "Nostradamus + Paris regular"
        // behaviour; the new drawer always sends the two explicitly chosen modes.
        if (G.discard.includes("vq-063")) {
            G.discard = G.discard.filter((id) => id !== "vq-063");
            G.powers[p].cards.push("vq-063");
        }
        if (!reinforced && p === "france") addLandFromPool(G, "paris", "france", "regular", 1);
    }
    if (G.catholicLeagueFormed === true) removeCardFromGame(G, "vq-053");
    pushLog(G, `Grand Tour clears French unrest and reinforces Paris for ${powerLabel(p)}.`);
};

const resolveGenoeseBankers = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const captain = p !== "hre" && target !== undefined ? seaCaptainById(target) : undefined;
    if (captain !== undefined && G.powers[p].seaCaptains.includes(captain.id) && G.worldCaptains[captain.id] === undefined) {
        const start = p === "ottoman" ? "indianOcean" : "northAtlantic";
        // Scenario Book card FAQ #22: if played by the Ottoman before they
        // have constructed the Suez Canal they launch a damaged expedition
        // without a colony.
        const noColony = p === "ottoman" && !G.suezDone;
        const expedition = {power: p, location: start, damaged: noColony, colony: !noColony, route: [start]};
        applyVeteranPilotMarker(G, captain.id, expedition);
        G.worldCaptains[captain.id] = expedition;
        G.powers[p].cp += 3;
        pushLog(G, `Genoese Bankers launch ${captain.nameEn}'s colonist expedition and grant 3 CP.`);
        return;
    }
    drawCards(G, ctx, p, 2);
    G.pendingCardDraws = [...(G.pendingCardDraws ?? []), {power: p, turn: G.year + 1, amount: -1}];
    pushLog(G, `${powerLabel(p)} draws two cards but draws one fewer next year.`);
};

const resolveMuscovyCompany = (G: VQGame, p: Power): void => {
    G.pendingCardDraws = [...(G.pendingCardDraws ?? []), {power: p, turn: G.year + 1, amount: 1}];
    if (p === "england") G.pendingCardDraws.push({power: p, turn: G.year + 2, amount: 1});
    pushLog(G, `Muscovy Company grants ${powerLabel(p)} an extra card next year.`);
};

/**
 * #27 Knights of St. John.
 *
 * First paragraph (Knights already on the map): a power may draw one random
 * card from the Ottoman hand, or reduce the Ottoman's Piracy VP by 1.
 * Second paragraph (Knights not on the map): Spain places 2 Knights regulars,
 * either in Malta, or in an unoccupied non-fortress Spanish home port together
 * with a new fortress marker.
 *
 * `target` selects the branch: "cards" / "piracyVp" for the first paragraph and
 * a port id for the second.
 */
const knightsOfStJohnDeployPort = (G: VQGame, target?: string): string | undefined =>
    target !== undefined && G.spaces[target] !== undefined &&
    spaceHomes(SPACE_BY_ID[target]).includes("spain") && SPACE_BY_ID[target].ports !== undefined &&
    G.spaces[target].control === "spain" && G.spaces[target].siege === undefined &&
    totalLand(G, target, ownersWithLand(G, target)) === 0 && !G.spaces[target].fortress
        ? target : undefined;

const resolveKnightsOfStJohn = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const onMap = knightsOfStJohnOnMap(G);
    if (onMap) {
        // Printed condition includes the Ottoman not being an unactivated
        // major power, plus the Knights unbesieged and a port link across one sea.
        if (!knightsOfStJohnCanStrikeOttoman(G)) return;
        if (target === "piracyVp") {
            addVp(G, "ottoman", -1);
            pushLog(G, "Knights of St. John reduce the Ottoman's piracy VP.");
            return;
        }
        // Default (and explicit "cards"): draw one random card from the
        // Ottoman.  The automatic default falls back to the VP option when the
        // Ottoman has no drawable card.
        const cards = losableHandCards(G, "ottoman");
        if (cards.length === 0) {
            if (target === undefined) {
                addVp(G, "ottoman", -1);
                pushLog(G, "Knights of St. John reduce the Ottoman's piracy VP.");
            }
            return;
        }
        const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
        G.powers.ottoman.cards = G.powers.ottoman.cards.filter((id) => id !== card);
        G.powers[p].cards.push(card);
        pushLog(G, `Knights of St. John take a card from the Ottoman.`);
        return;
    }
    if (G.spaces.malta?.control === "spain" && G.spaces.malta.siege === undefined) {
        addLand(G, "malta", "independent", "regular", 2);
        pushLog(G, "Knights of St. John deploy 2 regulars in Malta.");
        return;
    }
    const chosenPort = knightsOfStJohnDeployPort(G, target);
    const port = chosenPort ?? (target === undefined ? SPACES.find((space) => spaceHomes(space).includes("spain") && space.ports !== undefined &&
        G.spaces[space.id].control === "spain" && G.spaces[space.id].siege === undefined &&
        totalLand(G, space.id, ownersWithLand(G, space.id)) === 0 && !G.spaces[space.id].fortress)?.id : undefined);
    if (port !== undefined) {
        addLand(G, port, "independent", "regular", 2);
        G.spaces[port].fortress = true;
        pushLog(G, `Knights of St. John deploy 2 regulars and a fortress in ${SPACE_BY_ID[port].name}.`);
    }
};

const resolveHolyLeague = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const available = holyLeagueTracks(G);
    const requested = [...new Set((target?.split(":") ?? []).filter(
        (id): id is HolyLeagueTrack => id === "papacy" || id === "venice" || (id === "hre" && available.includes("hre"))))];
    const tracks: HolyLeagueTrack[] = requested.length > 0 ? requested : ["papacy", "venice"];
    // The card grants 4 influence: 4 to one track, 2/2 to two, and 2/1/1 if a
    // three-part target asks for all of them.
    const shares = tracks.length === 1 ? [4] : tracks.length === 2 ? [2, 2] : [2, 1, 1];
    const influenced: HolyLeagueTrack[] = [];
    tracks.forEach((track, index) => {
        const amount = shares[index] ?? 0;
        if (amount <= 0) return;
        if (track === "hre") {
            const influence = G.majorInfluence?.hre;
            if (influence === undefined) return;
            influence[p] = Math.min(9, (influence[p] ?? 0) + amount);
        } else {
            awardMinorInfluence(G, p, track, amount);
        }
        influenced.push(track);
    });
    // Conduct diplomacy with up to two of the influenced tracks, where
    // possible; an already-resolved track is skipped.
    const resolvable = influenced.filter((track) => track === "hre"
        ? G.majorInfluence?.hre !== undefined && !G.majorDiplomacyResolved?.includes("hre")
        : !G.minorDiplomacyResolved.includes(track));
    for (const track of resolvable.slice(0, 2)) {
        if (track === "hre") resolveMajorDiplomacy(G, ctx, "hre");
        else resolveMinorDiplomacy(G, ctx, track);
    }
    pushLog(G, `Holy League adds ${tracks.map((track, index) => `${track} +${shares[index] ?? 0}`).join(", ")} influence for ${powerLabel(p)}.`);
};

const resolveTreachery = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) return;
    const state = G.spaces[target];
    if (state === undefined || state.siege === undefined) return;
    const attacker = state.siege.by;
    if (!isPower(attacker)) return;
    // Defence in depth for the playCard guard: a Treachery that opened a battle
    // here would overwrite the battle already in progress, and a besieger with
    // no seat cannot be given the battle stage at all (that deadlocked the
    // whole match when the siege was left behind by a deactivated major).
    if (G.pendingBattle !== undefined || ownerOf(G, attacker) === undefined) {
        pushLog(G, "Treachery! cannot open another battle now.");
        return;
    }
    const defenders = defenderOwners(G, target).filter((owner) => owner !== attacker);
    startBattle(G, ctx, "assault", target, attacker, defenders, target);
    const started = G.pendingBattle as VQGame["pendingBattle"];
    if (started !== undefined) started.treachery = true;
    pushLog(G, `Treachery! forces an assault on ${SPACE_BY_ID[target].name}.`);
};

export type CityRebelsLossKind = "regular" | "merc" | "cav" | NavalKind;

const CITY_REBELS_LAND_KINDS = ["merc", "regular", "cav"] as const;
const CITY_REBELS_NAVAL_KINDS = ["corsair", "galley", "galleon", "racebuilt"] as const;
const cityRebelsLossLabels = (): Record<CityRebelsLossKind, string> => ({
    regular: i18n.chain.vq.engine.unitRegular,
    merc: i18n.chain.vq.engine.unitMerc,
    cav: i18n.chain.vq.engine.unitCav,
    corsair: i18n.chain.vq.engine.unitCorsair,
    galley: i18n.chain.vq.engine.unitGalley,
    galleon: i18n.chain.vq.engine.unitGalleon,
    racebuilt: i18n.chain.vq.engine.unitRacebuilt,
});

const cityRebelsLossKinds = (G: VQGame, space: string, controller: Controller): CityRebelsLossKind[] => {
    const state = G.spaces[space];
    if (state === undefined) return [];
    const result: CityRebelsLossKind[] = [];
    const land = state.land[controller];
    if (land !== undefined) {
        for (const kind of CITY_REBELS_LAND_KINDS) {
            if (land[kind] > 0) result.push(kind);
        }
    }
    const naval = state.naval[controller];
    if (naval !== undefined) {
        for (const kind of CITY_REBELS_NAVAL_KINDS) {
            if (naval[kind] > 0) result.push(kind);
        }
    }
    return result;
};

/** Legal unit-type choices for the #18 loss currently awaiting the controller. */
export const cityRebelsLossOptions = (G: VQGame): {kind: CityRebelsLossKind; label: string}[] => {
    const pending = G.pendingCityRebels;
    if (pending === undefined) return [];
    const labels = cityRebelsLossLabels();
    return cityRebelsLossKinds(G, pending.space, pending.controller)
        .map((kind) => ({kind, label: labels[kind]}));
};

/** Remove one unit of the chosen type, rejecting types the controller lacks. */
const removeCityRebelsUnit = (G: VQGame, space: string, controller: Controller, kind: CityRebelsLossKind): boolean => {
    const state = G.spaces[space];
    if (state === undefined) return false;
    if (kind === "regular" || kind === "merc" || kind === "cav") {
        const stack = state.land[controller];
        if (stack === undefined || stack[kind] <= 0) return false;
        takeLandUnitsFromStack(G, space, controller, kind, 1);
        cleanupLand(G, space, controller);
        return true;
    }
    const stack = state.naval[controller];
    if (stack === undefined || stack[kind] <= 0) return false;
    takeNavalUnitsFromStack(G, space, controller, kind, 1);
    cleanupNaval(G, space, controller);
    return true;
};

/**
 * Apply the automatic loss order to every hit still pending: mercenary, then
 * regular, then cavalry, then corsair, galley, galleon and race-built. This is
 * the fallback when the controller chooses "auto" or the choice is abandoned.
 */
const applyCityRebelsAutoLosses = (G: VQGame, pending: CityRebelsLossChoice): void => {
    if (pending.remaining <= 0) return;
    const state = G.spaces[pending.space];
    if (state === undefined) {
        pending.remaining = 0;
        return;
    }
    let hitCount = pending.remaining;
    const land = state.land[pending.controller];
    if (land !== undefined) {
        for (const kind of CITY_REBELS_LAND_KINDS) {
            const take = Math.min(hitCount, land[kind]);
            land[kind] -= take;
            hitCount -= take;
        }
    }
    const naval = state.naval[pending.controller];
    if (naval !== undefined) {
        for (const kind of CITY_REBELS_NAVAL_KINDS) {
            const take = Math.min(hitCount, naval[kind]);
            naval[kind] -= take;
            hitCount -= take;
        }
    }
    cleanupLand(G, pending.space, pending.controller);
    cleanupNaval(G, pending.space, pending.controller);
    pending.remaining = Math.max(0, hitCount);
};

/** Finish a #18 allocation: apply any remaining auto hits, then resolve capture. */
const finishCityRebelsLoss = (G: VQGame, pending: CityRebelsLossChoice, ctx?: Ctx): void => {
    applyCityRebelsAutoLosses(G, pending);
    const def = SPACE_BY_ID[pending.space];
    const state = G.spaces[pending.space];
    if (def !== undefined && state !== undefined) {
        if (totalLand(G, pending.space, ownersWithLand(G, pending.space)) === 0 &&
            totalNaval(G, pending.space, ownersWithNaval(G, pending.space)) === 0) {
            for (const id of [...state.leaders]) {
                const leader = LEADER_BY_ID[id];
                if (!isNavalKind(leader) || leader.power !== pending.controller) continue;
                state.leaders = state.leaders.filter((leaderId) => leaderId !== id);
                G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            }
            captureLeaders(G, pending.space, [pending.controller], pending.power);
            const receiver = cityRebelsReceiver(def);
            state.control = receiver;
            addLandFromPool(G, pending.space, receiver, "regular", 1);
        }
        G.lastRolls = `City State Rebels [${pending.values.join(",")}] = ${hits(pending.values)} hit(s)`;
        pushLog(G, `${G.lastRolls} in ${def.name}.`);
    }
    if (G.pendingCityRebels === pending) delete G.pendingCityRebels;
    eventsOf(ctx).endStage();
};

/**
 * Allocate one hit of #18 City State Rebels. `kind` removes exactly one unit
 * of that type from the target controller's stack; `"auto"` assigns every
 * remaining hit with the automatic order. The choice is bounded to the hits of
 * the one event, and `autoResolveCityRebelsLosses` applies the same fallback
 * if play ever leaves the choice behind.
 */
export const chooseCityRebelsLoss = (
    G: VQGame,
    ctx: Ctx,
    args: {kind: CityRebelsLossKind | "auto"},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingCityRebels;
    if (pending === undefined) return INVALID_MOVE;
    const decider = cityRebelsDecider(G, pending.controller);
    if (ctx.playerID !== undefined && ctx.playerID !== null && (decider === undefined || ownerOf(G, decider) !== ctx.playerID)) {
        return INVALID_MOVE;
    }
    if (args.kind === "auto") {
        finishCityRebelsLoss(G, pending, ctx);
        return;
    }
    if (!cityRebelsLossOptions(G).some((option) => option.kind === args.kind)) return INVALID_MOVE;
    if (!removeCityRebelsUnit(G, pending.space, pending.controller, args.kind)) return INVALID_MOVE;
    pending.remaining -= 1;
    if (pending.remaining <= 0 || cityRebelsLossOptions(G).length === 0) {
        finishCityRebelsLoss(G, pending, ctx);
    }
};

/** Safe fallback for an abandoned #18 choice: apply the automatic order. */
export const autoResolveCityRebelsLosses = (G: VQGame, ctx?: Ctx): void => {
    const pending = G.pendingCityRebels;
    if (pending !== undefined) finishCityRebelsLoss(G, pending, ctx);
};

/**
 * Seat that decides a #18 loss allocation.  A major-power garrison belongs to
 * its own seat; an allied minor's garrison is decided by the major that owns
 * the minor, which is also the seat `chooseCityRebelsLoss` accepts the move
 * from.  An independent garrison has no decider (the automatic order applies).
 * The board's panel and the move guard share this helper so they can never
 * disagree about who is asked.
 */
export const cityRebelsDecider = (G: VQGame, controller: Controller): Power | undefined => {
    if (isPower(controller)) return controller;
    if (controller === "independent") return undefined;
    return minorAlly(G, controller as MinorPower);
};

/**
 * #18 play validation: the FAQ eligibility (not home, not allied with the
 * receiving home power) is shared with the tutorial event through
 * {@link isCityRebelsTarget}.  Minor and independent garrisons are legal
 * targets; the loss stage is offered to the allied major that owns the
 * minor (falling back to automatic order for independent garrisons).
 */
export const canPlayCityStateRebels = (G: VQGame, target?: string): boolean => {
    if (target === undefined) return false;
    const state = G.spaces[target];
    return state !== undefined && isCityRebelsTarget(G, target);
};

const resolveCityStateRebels = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined || !canPlayCityStateRebels(G, target)) return;
    const def = SPACE_BY_ID[target];
    const state = G.spaces[target];
    if (def === undefined || state === undefined) return;
    const controller = state.control;
    const values = roll(ctx, 5);
    const hitCount = hits(values);
    G.lastRolls = `City State Rebels [${values.join(",")}] = ${hitCount} hit(s)`;
    const pending: CityRebelsLossChoice = {power: p, controller, space: target, remaining: hitCount, values};
    // Only open the stage when composition is actually in doubt: every unit
    // dies regardless when hits cover the stack, and one surviving unit type
    // has no alternative to choose. This keeps small garrisons automatic.
    const decider = cityRebelsDecider(G, controller);
    const lossOwner = decider === undefined ? undefined : ownerOf(G, decider);
    if (hitCount > 0 &&
        landCount(state.land[controller]) + navalCount(state.naval[controller]) > hitCount &&
        cityRebelsLossKinds(G, target, controller).length > 1 &&
        lossOwner !== undefined) {
        G.pendingCityRebels = pending;
        eventsOf(ctx).setActivePlayers({value: {[lossOwner!]: "cityRebelsLossChoice"}});
        pushLog(G, `City State Rebels: ${controllerLabel(controller)} must allocate ${hitCount} hit(s) in ${def.name}.`);
        return;
    }
    finishCityRebelsLoss(G, pending);
};

const resolveArmyMutiny = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) return;
    const [spaceId, ownerId] = target.split(":");
    if (G.spaces[spaceId] === undefined) return;
    const state = G.spaces[spaceId];
    const owner = ownerId !== undefined && isPower(ownerId) && state.land[ownerId] !== undefined
        ? ownerId
        : (Object.keys(state.land) as Power[]).find((power) => isPower(power));
    if (owner === undefined) return;
    const stack = state.land[owner]!;
    stack.merc = 0;
    state.unrest = true;
    const neighbor = landNeighbors(spaceId).find((space) => G.spaces[space.id] !== undefined && !G.spaces[space.id].unrest);
    if (neighbor !== undefined) G.spaces[neighbor.id].unrest = true;
    pushLog(G, `Army Mutiny strikes ${powerLabel(owner)} in ${SPACE_BY_ID[spaceId].name}.`);
    const choices = mutinyChoiceKeys(G, owner);
    if (choices.length <= 1) {
        // Zero or one eligible card/treasure – resolve immediately (no choice).
        finishMutinyDiscard(G, spaceId, owner, choices[0]);
        return;
    }
    G.pendingMutiny = {space: spaceId, owner};
    const targetOwner = ownerOf(G, owner);
    if (targetOwner !== undefined) {
        eventsOf(ctx).setActivePlayers({value: {[targetOwner]: "mutinyChoice"}});
    }
};

/**
 * Regulars kept after an Army Mutiny (#17) discard: a card or treasure worth
 * 4+ CP saves the whole stack, otherwise its CP value saves twice that many.
 */
const mutinyRegularsKept = (cp: number, regulars: number): number =>
    Math.min(regulars, cp >= 4 ? regulars : cp * 2);

const MUTINY_TREASURE_PREFIX = "treasure:";

const mutinyDiscardable = (G: VQGame, owner: Power): string[] =>
    G.powers[owner].cards.filter((id) => cardById(id).officialKind !== "mandatory");

/** Indexes into the owner's treasure list of every numeric counter that can be spent. */
const mutinyTreasureIndexes = (G: VQGame, owner: Power): number[] =>
    G.powers[owner].treasures
        .map((treasure, index) => (typeof treasure === "number" ? index : -1))
        .filter((index) => index >= 0);

const mutinyChoiceKeys = (G: VQGame, owner: Power): string[] => [
    ...mutinyDiscardable(G, owner),
    ...mutinyTreasureIndexes(G, owner).map((index) => `${MUTINY_TREASURE_PREFIX}${index}`),
];

/** Legal #17 discard choices for the mutinied power, with the resulting keep count. */
export const mutinyDiscardOptions = (G: VQGame): {card: string; label: string}[] => {
    const pending = G.pendingMutiny;
    if (pending === undefined) return [];
    const regulars = G.spaces[pending.space]?.land[pending.owner]?.regular ?? 0;
    const locale: "en" | "zh_CN" = i18n.getLocaleName() === "en" ? "en" : "zh_CN";
    const t = i18n.chain.vq.mutiny;
    const cardChoices = mutinyDiscardable(G, pending.owner).map((card) => ({
        card,
        label: t.discard
            .replace("{card}", cardName(card, locale))
            .replace("{count}", String(mutinyRegularsKept(cardById(card).cp, regulars))),
    }));
    const treasureChoices = mutinyTreasureIndexes(G, pending.owner).map((index) => {
        const cp = G.powers[pending.owner].treasures[index] as number;
        return {
            card: `${MUTINY_TREASURE_PREFIX}${index}`,
            label: t.discardTreasure
                .replace("{treasure}", treasureName(cp, locale))
                .replace("{count}", String(mutinyRegularsKept(cp, regulars))),
        };
    });
    return [...cardChoices, ...treasureChoices];
};

const finishMutinyDiscard = (G: VQGame, spaceId: string, owner: Power, choice?: string): void => {
    const state = G.spaces[spaceId];
    if (state === undefined) return;
    const stack = state.land[owner];
    if (stack === undefined) return;
    let keep = 0;
    if (choice !== undefined && choice.startsWith(MUTINY_TREASURE_PREFIX)) {
        const index = Number(choice.slice(MUTINY_TREASURE_PREFIX.length));
        const treasure = G.powers[owner].treasures[index];
        if (typeof treasure === "number") {
            keep = mutinyRegularsKept(treasure, stack.regular);
            G.powers[owner].treasures.splice(index, 1);
            discardTreasure(G, treasure);
        }
    } else if (choice !== undefined) {
        keep = mutinyRegularsKept(cardById(choice).cp, stack.regular);
        removeCardFromHand(G, owner, choice);
        discardCard(G, owner, choice, false);
    }
    stack.regular = Math.min(stack.regular, keep);
    if (stack.regular + stack.merc + stack.cav === 0) delete state.land[owner];
};

export const chooseMutinyDiscard = (G: VQGame, ctx: Ctx, args: {card: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingMutiny;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.owner)) return INVALID_MOVE;
    if (!mutinyChoiceKeys(G, pending.owner).includes(args.card)) return INVALID_MOVE;
    const {space, owner} = pending;
    delete G.pendingMutiny;
    eventsOf(ctx).endStage();
    finishMutinyDiscard(G, space, owner, args.card);
};

const resolveElDorado = (G: VQGame, target?: string): void => {
    if (target === undefined) return;
    const expedition = G.worldCaptains[target];
    if (expedition === undefined || !["spanishMain", "antilles"].includes(expedition.location)) return;
    const lostTreasure = expedition.treasureValues?.length ?? 0;
    delete G.worldCaptains[target];
    if (lostTreasure > 0) pushLog(G, `El Dorado: ${lostTreasure} treasure(s) are lost with the expedition.`);
    G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [target]: {power: expedition.power, turn: G.year + 1}};
    if (expedition.companion !== undefined) {
        G.seaCaptainReturn[expedition.companion] = {power: expedition.power, turn: G.year + 1};
    }
    pushLog(G, `${target} departs for El Dorado; the expedition ends and returns next turn.`);
};

const resolvePhilosophersStone = (G: VQGame, target?: string): void => {
    const candidates = G.pendingPatronage.filter((entry) => patronById(G, entry.patronId)?.kind === "scientist");
    const entry = target !== undefined ? candidates.find((candidate) => candidate.patronId === target) : candidates[0];
    if (entry === undefined) return;
    G.pendingPatronage = G.pendingPatronage.filter((candidate) => candidate !== entry);
    G.patronsAvailable = G.patronsAvailable.filter((id) => id !== entry.patronId);
    G.patronReturn = {...(G.patronReturn ?? {}), [entry.patronId]: G.year + 1};
    pushLog(G, `Philosopher's Stone cancels ${patronById(G, entry.patronId)?.name ?? entry.patronId}'s work.`);
};

const resolveJohnHawkins = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    // Second option: England or Spain cuts an enemy informant on its own card
    // and plants one on that power (#81 may answer before the cut).
    if (target !== undefined && target.startsWith("cut:")) {
        beginInformantCut(G, ctx, p, target);
        return;
    }
    if (p !== "england") return;
    if (target === "upgrade") {
        for (const space of SPACES.filter((def) => spaceHomes(def).includes("england") && def.ports !== undefined && G.spaces[def.id].control === "england")) {
            const stack = G.spaces[space.id].naval.england;
            if (stack === undefined) continue;
            stack.racebuilt += stack.galleon;
            stack.galleon = 0;
        }
        pushLog(G, "John Hawkins upgrades English home-port galleons to race-built galleons.");
        return;
    }
    G.powers.england.cp += 5;
    // Printed text restricts the 5 CP to building naval units, naval movement
    // and piracy actions, exactly like #16's Ottoman grant.
    G.hawkinsBonus = true;
    pushLog(G, "John Hawkins grants England 5 CP for naval operations.");
};

const resolveTopcliffe = (G: VQGame, ctx: Ctx): void => {
    const state = espionageState(G);
    const removed = state.jesuits.filter((id) => SPACE_BY_ID[id]?.area === "england").slice(0, 2);
    state.jesuits = state.jesuits.filter((id) => !removed.includes(id));
    resolveConversions(G, ctx, "protestant", "protestant", "england", 5);
    G.powers.spain.cardModifier += 1;
    pushLog(G, `Richard Topcliffe removes ${removed.length} Jesuit(s), converts England, and Spain gains +1 Card.`);
};

const foreignVolunteerEligible = (G: VQGame, p: Power, id: string): boolean => {
    const state = G.spaces[id];
    return SPACE_BY_ID[id] !== undefined && state !== undefined && state.control === p &&
        state.siege === undefined && !state.unrest;
};

/** Parses #21 target grammar: `space` (all three there), `a:b:c`, or `space:2|space:1`. */
const foreignVolunteerTargets = (G: VQGame, p: Power, target: string): {id: string; count: number}[] | undefined => {
    const result: {id: string; count: number}[] = [];
    if (target.includes("|")) {
        for (const segment of target.split("|").filter((part) => part !== "")) {
            const [id, countRaw] = segment.split(":");
            const count = countRaw === undefined ? 1 : Number(countRaw);
            if (!foreignVolunteerEligible(G, p, id) || !Number.isInteger(count) || count < 1) return undefined;
            result.push({id, count});
        }
    } else {
        const ids = target.split(":").filter((id) => id !== "");
        if (ids.length === 0 || ids.some((id) => !foreignVolunteerEligible(G, p, id))) return undefined;
        if (ids.length === 1) {
            result.push({id: ids[0], count: 3});
        } else {
            for (const id of ids.slice(0, 3)) result.push({id, count: 1});
        }
    }
    const total = result.reduce((sum, entry) => sum + entry.count, 0);
    return total >= 1 && total <= 3 ? result : undefined;
};

const resolveForeignVolunteers = (G: VQGame, p: Power, target?: string): void => {
    const eligible = SPACES.filter((space) => foreignVolunteerEligible(G, p, space.id));
    if (eligible.length === 0) return;
    let placed = 0;
    if (target !== undefined) {
        const requested = foreignVolunteerTargets(G, p, target);
        if (requested === undefined) return;
        // Place in stated order, then any remainder in the first eligible space.
        for (const entry of requested) {
            const count = addLandFromPool(G, entry.id, p, "regular", entry.count);
            placed += count;
            if (count < entry.count) {
                pushLog(G, `Foreign Volunteers place ${placed} of 3 regular(s) for ${powerLabel(p)}.`);
                return;
            }
        }
        for (const space of eligible) {
            if (placed >= 3) break;
            placed += addLandFromPool(G, space.id, p, "regular", Math.min(3 - placed, 3));
        }
        pushLog(G, `Foreign Volunteers place ${placed} of 3 regular(s) for ${powerLabel(p)}.`);
        return;
    }
    // The card places three regulars; when fewer than three spaces are
    // eligible the remaining regulars go to the eligible spaces, and the
    // physical counter limit can reduce the total.
    for (let index = 0; index < 3; index += 1) {
        placed += addLandFromPool(G, eligible[index % eligible.length].id, p, "regular", 1);
    }
    pushLog(G, `Foreign Volunteers place ${placed} of 3 regular(s) for ${powerLabel(p)}.`);
};

/** #26 A Small Aid: one regular in a small besieged fortress, owned by its controller. */
const resolveSmallAid = (G: VQGame, target?: string): void => {
    if (target === undefined) return;
    if (!canPlaySmallAid(G, target)) return;
    const state = G.spaces[target];
    const placed = addLandFromPool(G, target, state.control, "regular", 1);
    if (placed > 0) {
        pushLog(G, `A Small Aid adds 1 ${controllerLabel(state.control)} regular to ${SPACE_BY_ID[target].name}.`);
    }
};

/** #26 pre-check: besieged fortified space with 3 or fewer defender units. */
export const canPlaySmallAid = (G: VQGame, target?: string): boolean => {
    if (target === undefined) return false;
    const state = G.spaces[target];
    if (state === undefined || state.siege === undefined || !isFortifiedSpace(G, target)) return false;
    return defenderLandCount(G, target) <= 3;
};

const resolveEloquentAmbassador = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined) return;
    // Target grammar: `minor:minor:...` (one point to each earlier minor,
    // remainder to the last, which is then resolved) or `minors|resolveMinor`.
    const [distribution, requestedResolve] = target.split("|");
    const tokens = (distribution ?? "").split(":").map((part) => part.trim()).filter((part) => part !== "");
    // Grammar: `minor[:amount]:...` (explicit amounts) or `minor:minor:...`
    // (one point to each earlier minor and the remainder to the last).
    const entries: {minor: MinorPower; amount?: number}[] = [];
    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (!(token in MINOR_DIPLOMACY)) continue;
        const next = tokens[index + 1];
        const amount = next !== undefined && /^\d+$/.test(next) ? Number(next) : undefined;
        entries.push({minor: token as MinorPower, ...(amount !== undefined ? {amount} : {})});
        if (amount !== undefined) index += 1;
    }
    if (entries.length === 0) return;
    const explicit = entries.some((entry) => entry.amount !== undefined);
    if (explicit) {
        let remaining = 3;
        for (const entry of entries) {
            const amount = Math.min(remaining, entry.amount ?? 0);
            if (amount > 0) awardMinorInfluence(G, p, entry.minor, amount);
            remaining -= amount;
        }
    } else {
        const share = Math.min(3, entries.length);
        for (let index = 0; index < share; index += 1) {
            const amount = index === share - 1 ? 3 - (share - 1) : 1;
            awardMinorInfluence(G, p, entries[index].minor, amount);
        }
    }
    const resolvedToken = requestedResolve?.startsWith("resolve:")
        ? requestedResolve.slice("resolve:".length) : requestedResolve;
    const resolved = resolvedToken !== undefined && resolvedToken in MINOR_DIPLOMACY
        ? resolvedToken as MinorPower : entries[entries.length - 1].minor;
    if (!G.minorDiplomacyResolved.includes(resolved)) resolveMinorDiplomacy(G, ctx, resolved);
};

const resolveDiplomaticFauxPas = (G: VQGame, target?: string): void => {
    if (target === undefined) return;
    const [targetPower, ...rest] = target.split(":");
    if (!isPower(targetPower)) return;
    let remaining = 5;
    const influences = G.powers[targetPower].influence;
    const explicit = rest.length > 0 && rest.every((token) => token.includes("="));
    if (explicit) {
        // The event card player chooses exactly which influence tracks lose
        // points (up to five in total), not just which track is tried first.
        let removed = 0;
        for (const token of rest) {
            const [minor, raw] = token.split("=");
            const amount = Number(raw);
            if (!(minor in MINOR_DIPLOMACY) || !Number.isFinite(amount) || amount <= 0) continue;
            const take = Math.min(remaining, Math.floor(amount), influences[minor as MinorPower] ?? 0);
            influences[minor as MinorPower] = (influences[minor as MinorPower] ?? 0) - take;
            remaining -= take;
            removed += take;
            if (remaining === 0) break;
        }
        pushLog(G, `Diplomatic Faux Pas removes ${removed} influence from ${powerLabel(targetPower)}.`);
        return;
    }
    const preferred = rest[0];
    const minors = Object.keys(influences) as MinorPower[];
    minors.sort((a, b) => (a === preferred ? 0 : 1) - (b === preferred ? 0 : 1) ||
        (influences[b] ?? 0) - (influences[a] ?? 0));
    for (const minor of minors) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, influences[minor] ?? 0);
        influences[minor] = (influences[minor] ?? 0) - take;
        remaining -= take;
    }
    pushLog(G, `Diplomatic Faux Pas removes ${5 - remaining} influence from ${powerLabel(targetPower)}.`);
};

interface GermanRecruitmentPick {
    space: string;
    /** The one major power whose mercenaries are removed; undefined means auto-pick. */
    power?: Power;
}

/** Dutch and Huguenot forces are both Protestant, so either name means that controller. */
const germanRecruitmentPower = (token: string): Power | undefined => {
    if (token === "dutch" || token === "huguenot") return "protestant";
    return isPower(token) ? token : undefined;
};

/**
 * #23 target grammar: `space[:power]`, and for the HRE up to two such groups
 * (`space[:power]:space[:power]`).  Space tokens are recognised by the map, so
 * `brussels:spain:antwerp:france` names a different power in each space while
 * the existing `brussels:antwerp` still names two spaces.
 */
const germanRecruitmentPicks = (G: VQGame, p: Power, target: string): GermanRecruitmentPick[] => {
    const picks: GermanRecruitmentPick[] = [];
    const maxSpaces = p === "hre" ? 2 : 1;
    for (const token of target.split(":").map((part) => part.trim()).filter((part) => part !== "")) {
        if (G.spaces[token] !== undefined) {
            // The HRE chooses two distinct spaces; a repeated id cannot remove
            // a second power from the same space.
            if (picks.some((pick) => pick.space === token)) continue;
            if (picks.length === maxSpaces) break;
            picks.push({space: token});
            continue;
        }
        const power = germanRecruitmentPower(token);
        if (power === undefined) continue;
        const last = picks[picks.length - 1];
        if (last !== undefined && last.power === undefined) last.power = power;
    }
    return picks;
};

/**
 * #23 German Recruitment Curtailed: remove all mercenaries of ONE major power
 * in a space.  Without an explicit power the first major power with
 * mercenaries there is chosen (canonical power order), never every stack.
 */
const resolveGermanRecruitment = (G: VQGame, p: Power, target?: string): void => {
    if (target === undefined) return;
    const picks = germanRecruitmentPicks(G, p, target);
    const removed: string[] = [];
    for (const pick of picks) {
        const state = G.spaces[pick.space];
        const power = pick.power ?? POWERS.find((candidate) => (state.land[candidate]?.merc ?? 0) > 0);
        if (power === undefined) continue;
        const stack = state.land[power];
        if (stack === undefined || stack.merc === 0) continue;
        const count = stack.merc;
        stack.merc = 0;
        removed.push(`${count} ${powerLabel(power)} mercenar${count === 1 ? "y" : "ies"} in ${SPACE_BY_ID[pick.space].name}`);
    }
    pushLog(G, `German Recruitment Curtailed removes ${removed.length > 0 ? removed.join("; ") : "no mercenaries"}.`);
};

/**
 * Rule 12.4: the four unrest events (Homeland Uprising, Morisco Revolt,
 * Puritans, Rising of the North) "specify that markers must be placed in
 * unoccupied spaces; these are spaces that do not contain land or naval units
 * (or leaders) of any power."
 */
export const spaceUnoccupied = (G: VQGame, space: string): boolean =>
    totalLand(G, space, ownersWithLand(G, space)) === 0 &&
    totalNaval(G, space, ownersWithNaval(G, space)) === 0 &&
    G.spaces[space].leaders.length === 0;

const resolveUnrestInRealm = (G: VQGame, target?: string): void => {
    if (target === undefined) return;
    const [targetPower, ...preferred] = target.split(":");
    if (!["ottoman", "hre", "spain"].includes(targetPower)) return;
    const eligible = SPACES.filter((space) => spaceHomes(space).includes(targetPower as never) && !G.spaces[space.id].unrest &&
        spaceUnoccupied(G, space.id) &&
        !(targetPower === "spain" && space.area === "netherlands"));
    const chosen = preferred.length > 0 ? eligible.filter((space) => preferred.includes(space.id)) : eligible;
    const homes = chosen.slice(0, 3);
    for (const space of homes) G.spaces[space.id].unrest = true;
    pushLog(G, `Unrest in the Realm places ${homes.length} unrest in ${powerLabel(targetPower as Power)} home spaces.`);
};

/** #30 Ruler Falls Ill: discard a random card from another power. */
const resolveRulerFallsIll = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined) return;
    const [targetPower, mode, ...rest] = target.split(":");
    if (!isPower(targetPower) || targetPower === p) return;
    if (mode === "skip") {
        G.skipImpulse = [...(G.skipImpulse ?? []), targetPower];
        pushLog(G, `Ruler Falls Ill: ${powerLabel(targetPower)} will skip its next action round.`);
        return;
    }
    if (mode === "return") {
        // Option two is "skip the target's next action round AND may return a
        // commander"; the leader move does not replace the skipped impulse.
        G.skipImpulse = [...(G.skipImpulse ?? []), targetPower];
        pushLog(G, `Ruler Falls Ill: ${powerLabel(targetPower)} will skip its next action round.`);
        const tokens = rest.filter((token) => token !== "");
        let leaderName: string | undefined;
        let destinationOverride: string | undefined;
        const capitalsForTarget = capitalSpacesFor(G, targetPower);
        for (const token of tokens) {
            const leaderDef = LEADER_BY_ID[token];
            const leaderState = G.leaders[token];
            if (leaderDef !== undefined && leaderState !== undefined && leaderDef.power === targetPower &&
                leaderIsArmy(token) && token !== "guise") {
                leaderName = token;
            } else if (G.spaces[token] !== undefined &&
                (capitalsForTarget.includes(token) ||
                    (spaceHomes(SPACE_BY_ID[token]).includes(targetPower) && isFortifiedSpace(G, token)))) {
                destinationOverride = token;
            }
        }
        const leader = Object.values(G.leaders).find((state) => state.id !== "guise" && LEADER_BY_ID[state.id]?.power === targetPower && leaderIsArmy(state.id) &&
            (leaderName === undefined || state.id === leaderName) &&
            state.location !== "pool" && state.location !== "dead" && G.spaces[state.location] !== undefined);
        // Printed text: return to the capital, unless it is besieged or
        // occupied by enemy units; then use an available home fortress.
        // Scenario Book card FAQ #30: a targeted Spanish leader may freely
        // choose between Madrid and Milan, and a leader under siege may be
        // designated.
        const usableReturnSpace = (id: string): boolean => G.spaces[id] !== undefined &&
            G.spaces[id].siege === undefined && !spaceHasEnemyLand(G, targetPower, id);
        const capitalCandidate = capitalOf(G, targetPower);
        let destination = destinationOverride !== undefined && usableReturnSpace(destinationOverride)
            ? destinationOverride
            : undefined;
        if (destination === undefined) {
            destination = capitalCandidate !== undefined && usableReturnSpace(capitalCandidate)
                ? capitalCandidate
                : SPACES.find((space) => spaceHomes(space).includes(targetPower) && isFortifiedSpace(G, space.id) && usableReturnSpace(space.id))?.id ?? capitalCandidate;
        }
        if (leader !== undefined && destination !== undefined && leader.location !== destination) {
            moveLeaders(G, leader.location, destination, [leader.id]);
            pushLog(G, `Ruler Falls Ill: ${leader.id} returns to ${SPACE_BY_ID[destination].name}.`);
        }
        return;
    }
    // Rule 6.1: "Home Cards can never be taken from a power's hand when a
    // random draw is required (either by Event card play, diplomatic
    // agreement, espionage or piracy)".  A random discard is such a draw, so
    // only ordinary (non-Home) cards are in the pool here; #17 Army Mutiny is
    // the one card whose printed text explicitly allows a Home card.
    const cards = losableHandCards(G, targetPower);
    if (cards.length === 0) return;
    const extra = rest[0];
    const chosen = mode === "discard" && extra !== undefined && cards.includes(extra) ? extra : undefined;
    const card = chosen ?? cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
    G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== card);
    discardCard(G, targetPower, card, false);
    pushLog(G, `Ruler Falls Ill discards ${cardById(card).name} from ${powerLabel(targetPower)}.`);
};

/** #13 Reiters event mode: remove two mercenaries (Ottoman) or place two/four. */
const reitersEligibleSpace = (G: VQGame, p: Power, space: string): boolean => {
    const state = G.spaces[space];
    if (state === undefined || state.control !== p || state.siege !== undefined || state.unrest) return false;
    return ownersWithLand(G, space).every((owner) => !isPower(owner) || owner === p);
};

const resolveReitersEvent = (G: VQGame, p: Power, target?: string): void => {
    if (p === "ottoman") {
        // Printed text: "eliminate any 2 mercenaries on the map (not necessarily
        // of the same power)".  Without a target the old automatic sweep fills
        // the rest of the map; a target names one or two stacks.
        let remaining = 2;
        if (target !== undefined && canRemoveReiterMercenaries(G, target)) {
            remaining = removeReiterMercenaries(G, reiterLossPicks(G, target)!);
        } else {
            const spaces = target !== undefined && G.spaces[target] !== undefined
                ? [target] : SPACES.map((space) => space.id);
            for (const id of spaces) {
                if (remaining === 0) break;
                const state = G.spaces[id];
                if (state === undefined) continue;
                for (const owner of Object.keys(state.land) as Controller[]) {
                    if (remaining === 0) break;
                    const stack = state.land[owner];
                    if (stack === undefined) continue;
                    const take = Math.min(remaining, stack.merc);
                    if (take <= 0) continue;
                    takeLandUnitsFromStack(G, id, owner, "merc", take);
                    cleanupLand(G, id, owner);
                    remaining -= take;
                }
            }
        }
        pushLog(G, `Reiters remove ${2 - remaining} mercenary unit(s) from the map.`);
        return;
    }
    const space = target !== undefined && reitersEligibleSpace(G, p, target)
        ? target
        : SPACES.find((candidate) => reitersEligibleSpace(G, p, candidate.id))?.id;
    if (space === undefined) return;
    const nearHre = SPACES.some((candidate) =>
        spaceHomes(candidate).includes("hre") && (landDistance(space, candidate.id) ?? 99) <= 2);
    const placed = addLandFromPool(G, space, p, "merc", nearHre ? 4 : 2);
    pushLog(G, `Reiters place ${placed} mercenary unit(s) in ${SPACE_BY_ID[space].name}.`);
};

const resolveJeanne = (G: VQGame, ctx: Ctx, target?: string): void => {
    const rebellion = target !== undefined && SPACE_BY_ID[target] !== undefined && SPACE_BY_ID[target].area === "france" &&
        rebellionTargets(G).includes(target)
        ? target
        : rebellionTargets(G).find((id) => SPACE_BY_ID[id]?.area === "france");
    if (rebellion !== undefined) resolveRebellion(G, ctx, "protestant", rebellion, 5);
    const bayonne = G.spaces.bayonne;
    if (bayonne !== undefined) {
        // Printed text: "Withdraw all non-Protestant units from Bayonne."
        displaceNonFriendlyUnits(G, "protestant", ["bayonne"], true);
        for (const owner of Object.keys(bayonne.land) as Power[]) {
            if (owner !== "protestant") delete bayonne.land[owner];
        }
        for (const owner of Object.keys(bayonne.naval) as Power[]) {
            if (owner !== "protestant") delete bayonne.naval[owner];
        }
        bayonne.control = "protestant";
        addLandFromPool(G, "bayonne", "protestant", "regular", 1);
    }
    removeCardFromGame(G, "vq-058");
    pushLog(G, "Jeanne of Navarre raises the Protestant cause and takes Bayonne.");
};

const resolveSeaBeggars = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) return;
    const def = SPACE_BY_ID[target];
    const state = G.spaces[target];
    if (def === undefined || def.area !== "netherlands" || !spaceHomes(def).includes("protestant") || !def.ports?.includes("northSea") ||
        state === undefined || state.control === "protestant" || ownersWithLand(G, target).length > 0) return;
    // Rule 16.7: "Antwerp or Rotterdam may be the target of the Sea Beggars
    // event if the Protestant controls the port connected to this space by
    // inland waterway" (or is allied to that port's controller).
    const inland = inlandPortLink(target);
    if (inland !== undefined && !friendlyControlled(G, "protestant", inland)) return;
    state.control = "protestant";
    state.religion = "protestant";
    addLandFromPool(G, target, "protestant", "regular", 1);
    addNavalFromPool(G, target, "protestant", "galleon", ["brielle", "flushing"].includes(target) ? 2 : 1);
    pushLog(G, `Sea Beggars seize ${def.name} for the Protestant.`);
    // Printed text: any North Sea port controlled by Spain (it does not
    // exclude ports in Unrest); the free action still counts against the
    // Rule 16.4 per-turn/per-zone limits and the shared piracy ledger.
    const spanishPort = zonePorts("northSea").find((id) => G.spaces[id].control === "spain");
    if (spanishPort !== undefined && canConductPiracyInZone(G, "protestant", "northSea")) {
        recordPiracyAction(G, "protestant", "northSea");
        const dice = roll(ctx, 3);
        const remaining = hits(dice);
        G.lastRolls = `Sea Beggars piracy [${dice.join(",")}] = ${remaining} hit(s)`;
        pushLog(G, G.lastRolls);
        if (remaining > 0) {
            G.pendingPiracy = {power: "protestant", target: "spain", zone: "northSea", step: "rewards", remaining, rewards: {}};
            eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, "spain")!]: "piracyChoice"}});
        }
    }
};

/** #41: York, Carlisle, Berwick, or any space in Scotland. */
const BORDER_REIVER_SPACES = ["york", "carlisle", "berwick"] as const;

const borderReiversPower = (G: VQGame, power: Power): boolean =>
    BORDER_REIVER_SPACES.some((id) => G.spaces[id]?.control === power) ||
    SPACES.some((space) => space.area === "scotland" && G.spaces[space.id].control === power);

const borderReiversTarget = (G: VQGame, p: Power, target: string): Power | undefined => {
    if (!isPower(target) || target === p || !borderReiversPower(G, p) || !borderReiversPower(G, target)) return undefined;
    if (losableHandCards(G, target).length === 0) return undefined;
    return target;
};

const resolveBorderReivers = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const border = (power: Power): boolean => borderReiversPower(G, power);
    if (target !== undefined && isPower(target) && target !== p && border(p) && border(target)) {
        const cards = losableHandCards(G, target);
        if (cards.length > 0) {
            const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
            G.powers[target].cards = G.powers[target].cards.filter((id) => id !== card);
            G.powers[p].cards.push(card);
            pushLog(G, `Border Reivers take a card from ${powerLabel(target)}.`);
        }
        return;
    }
    if (p === "england" || p === "france" || p === "protestant") {
        awardMinorInfluence(G, p, "scotland", 4);
        pushLog(G, `Border Reivers add 4 ${powerLabel(p)} influence in Scotland.`);
    }
};

/**
 * FAQ #41: after Mary Queen of Scots adds influence to Scotland, a holder of
 * Border Reivers may respond before Scotland's status is resolved.
 */
const offerBorderReivers = (G: VQGame, ctx: Ctx, resolveScotlandAfter: boolean): boolean => {
    if (G.pendingCardEvent !== undefined) return false;
    const holder = POWERS.find((power) => G.powers[power].cards.includes("vq-041"));
    if (holder === undefined) return false;
    const owner = ownerOf(G, holder);
    if (owner === undefined) return false;
    const canTarget = borderReiversPower(G, holder) &&
        POWERS.some((target) => borderReiversTarget(G, holder, target) !== undefined);
    const canScotland = holder === "england" || holder === "france" || holder === "protestant";
    if (!canTarget && !canScotland) return false;
    G.pendingCardEvent = {
        kind: "borderReivers", cardId: "vq-041", power: holder, responding: holder,
        step: "effect", resolveScotlandAfter,
    };
    eventsOf(ctx).setActivePlayers({value: {[owner]: "cardEvent"}});
    return true;
};

export const canPlayDrakeHawkins = (G: VQGame): boolean => {
    if (G.worldCaptains.drake !== undefined || G.worldCaptains.hawkins !== undefined) return false;
    const alive = (id: string): boolean => G.powers.england.seaCaptains.includes(id) ||
        G.seaCaptainReturn?.[id] !== undefined;
    return seaCaptainById("drake") !== undefined && seaCaptainById("hawkins") !== undefined &&
        alive("drake") && alive("hawkins");
};

const resolveDrakeHawkins = (G: VQGame): void => {
    if (!canPlayDrakeHawkins(G)) return;
    const expedition = {power: "england" as const, location: "northAtlantic", damaged: false, companionDamaged: false,
        colony: false, route: ["northAtlantic"], companion: "hawkins", treasureValues: [] as Treasure[], drakeHawkins: true};
    applyVeteranPilotMarker(G, "drake", expedition);
    G.worldCaptains.drake = expedition;
    G.powers.england.seaCaptains = G.powers.england.seaCaptains.filter((id) => id !== "drake" && id !== "hawkins");
    G.seaCaptainsAvailable = G.seaCaptainsAvailable.filter((id) => id !== "drake" && id !== "hawkins");
    if (G.seaCaptainReturn !== undefined) {
        delete G.seaCaptainReturn.drake;
        delete G.seaCaptainReturn.hawkins;
    }
    removeCardFromGame(G, "vq-106");
    pushLog(G, "Drake and Hawkins combine into a single English expedition.");
};

const resolveLouise = (G: VQGame, p: Power): void => {
    if (p === "ottoman") return;
    const existing = G.royals.find((royal) => royal.id === "louiseLorraine");
    if (existing !== undefined) {
        existing.alive = true;
        existing.married = false;
        existing.status = "available";
        existing.power = p;
        existing.eligibility = 2;
    } else {
        G.royals.push({id: "louiseLorraine", name: "Louise of Lorraine", power: p, gender: "female",
            eligibility: 2, status: "available", alive: true, married: false});
    }
    // Official card #95: Louise is attached to the power that played the card
    // for the current Diplomacy Phase, and counts as that power's royal for
    // the wedding roll.  Any power that controls a male royal may agree to the
    // attached marriage while she is available.
    G.louiseAttachment = {power: p, available: true};
    removeCardFromGame(G, "vq-095");
    pushLog(G, `Louise of Lorraine enters the marriage pool for ${powerLabel(p)}.`);
};

const resolveDunkirkPrivateers = (G: VQGame, ctx: Ctx, target?: string): void => {
    // Printed text: Spain needs any Netherlands port that is not in Unrest.
    // It need not be a North Sea port (Dunkirk itself opens onto the English
    // Channel) and Spain needs no naval units at sea (card FAQ).
    if (!SPACES.some((space) => space.area === "netherlands" && isPort(space.id) &&
        G.spaces[space.id].control === "spain" && !G.spaces[space.id].unrest)) return;
    const targetPort = target !== undefined && zonePorts("northSea").includes(target) &&
        ["england", "protestant"].includes(G.spaces[target].control)
        ? target
        : zonePorts("northSea").find((id) => ["england", "protestant"].includes(G.spaces[id].control));
    if (targetPort === undefined) return;
    // Card FAQ: "No piracy marker is placed. The state of war between these
    // powers is not changed. The piracy roll occurs even if no Spanish naval
    // units are present."  The card jumps straight to step 5 and, unlike Sea
    // Beggars, carries no printed "if the Protestant can conduct a piracy
    // action this turn" clause, so Rule 16.4's declaration gate and its
    // marker-tracked limits do not apply; the shared piracy ledger stays
    // untouched.
    const dice = roll(ctx, 4);
    const remaining = hits(dice);
    G.lastRolls = `Dunkirk Privateers [${dice.join(",")}] = ${remaining} hit(s)`;
    pushLog(G, `${G.lastRolls} against ${SPACE_BY_ID[targetPort].name}.`);
    if (remaining === 0) return;
    G.pendingPiracy = {power: "spain", target: G.spaces[targetPort].control as Power, zone: "northSea", step: "rewards", remaining, rewards: {}};
    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, G.spaces[targetPort].control as Power)!]: "piracyChoice"}});
};

const resolveGregorianCalendar = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined || !isPower(target)) return;
    // Rule 23.5/#101: the chosen power must be one that can actually take the
    // next action round; an unowned major power would leave the turn order
    // without a seated player, so fall back to the responder.
    const chosen = ownerOf(G, target) !== undefined ? target : p;
    G.gregorianNext = chosen;
    if (G.powers[p].alliedMinors.includes("papacy")) drawCards(G, ctx, p, 1);
    removeCardFromGame(G, "vq-101");
    pushLog(G, `Gregorian Calendar: ${powerLabel(chosen)} will begin the next action round.`);
};

/**
 * Starts the current power's Action Phase turn.  Normally this runs in
 * `turn.onBegin`; it is deferred while a #101 response window is open so the
 * interrupted power does not consume CP, an impulse or a card play.
 */
export const startActionTurn = (G: VQGame, ctx: Ctx): void => {
    const p = G.activePower;
    if (G.tutorialEffects?.skip.includes(p)) {
        G.tutorialEffects.skip.splice(G.tutorialEffects.skip.indexOf(p), 1);
        eventsOf(ctx).endTurn();
        return;
    }
    if (G.skipImpulse?.includes(p)) {
        G.skipImpulse = G.skipImpulse.filter((power) => power !== p);
        eventsOf(ctx).endTurn();
        return;
    }
    if (ctx.phase === "action") {
        G.actionTurnsThisTurn = {...(G.actionTurnsThisTurn ?? {})};
        G.actionTurnsThisTurn[p] = (G.actionTurnsThisTurn[p] ?? 0) + 1;
        // #59's naval-only CP grant covers the impulse that played the event.
        if (p === "england") delete G.hawkinsBonus;
    }
    G.impulse += 1;
    // #3's special deployment belongs to the impulse that played the event;
    // it expires when the next action turn begins.
    if (G.spanishRoadImpulse !== G.impulse) {
        delete G.spanishRoadAvailable;
        delete G.spanishRoadImpulse;
    }
    // Card #3 FAQ: a leader whose space is under siege at the start of the
    // impulse may not be recalled to Milan, even if the siege is later lifted.
    G.leadersBesiegedAtImpulse = {
        impulse: G.impulse,
        leaders: Object.values(G.leaders)
            .filter((leader) => G.spaces[leader.location]?.siege !== undefined)
            .map((leader) => leader.id),
    };
    G.powers[p].cp = 0;
    G.powers[p].cardPlayed = false;
    G.powers[p].treasurePlayed = false;
    G.powers[p].passed = false;
    G.powers[p].actionsThisImpulse = [];
    G.powers[p].cardActionCount = undefined;
    G.powers[p].cardRestriction = undefined;
    if (G.lockedCards?.[p] !== undefined) delete G.lockedCards[p];
    // Card #16 may be played at any break between Ottoman impulses; open the
    // window once the impulse is live so recruit/influence/pass impulses are
    // covered too.  The first Ottoman impulse of the turn is never offered.
    offerImpulseResponse(G, ctx);
};

/** Decline the #101 after-turn response and start the next power's turn. */
export const declineGregorianCalendar = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    const pending = G.gregorianResponse;
    if (pending === undefined || ctx.phase !== "action" ||
        ownerOf(G, pending.responder) !== ctx.playerID) return INVALID_MOVE;
    delete G.gregorianResponse;
    eventsOf(ctx).endStage();
    startActionTurn(G, ctx);
};

const resolvePolishElection = (G: VQGame, ctx: Ctx, target?: string): void => {
    // If manual bids were provided via pipe syntax, resolve immediately.
    const manualBids = new Map<string, string>();
    for (const segment of target?.split("|") ?? []) {
        const index = segment.indexOf(":");
        if (index > 0) manualBids.set(segment.slice(0, index), segment.slice(index + 1));
    }
    if (G.foreignWars.hre?.enemy === "Poland") {
        // Rule 23.7: Polish Royal Election ends the war as if all independent
        // units were eliminated by a Fight Foreign War action, so units and
        // leaders return and the War Winner VP (if the 5-unit marker was set)
        // and card modifier are handled by the normal end-of-war routine.
        endForeignWar(G, "hre");
        pushLog(G, "Polish Royal Election ends the Polish war; the Holy Roman Empire is considered victorious.");
    }
    if (manualBids.size > 0) {
        // Legacy / test path: all bids provided up front.
        finishPolishElection(G, ctx, manualBids);
        return;
    }
    // Interactive path: collect bids from each power sequentially.
    const order: Power[] = ["france", "hre", "spain"];
    const remaining = order.filter((p) =>
        ownerOf(G, p) !== undefined &&
        (G.powers[p].cards.some((id) => cardById(id).officialKind !== "mandatory") ||
            G.powers[p].treasures.some((value) => typeof value === "number")));
    // Capability probe, not a null check: a partial events double without
    // `setActivePlayers` means "no interactive path available".
    if (remaining.length === 0 || ctx.events?.setActivePlayers === undefined) {
        // Direct/headless callers (and tests) resolve with each power's best
        // available bid.
        finishPolishElection(G, ctx, new Map());
        return;
    }
    G.pendingPolishElection = {bids: {}, remaining};
    const first = remaining[0];
    const firstOwner = ownerOf(G, first);
    if (firstOwner !== undefined) {
        eventsOf(ctx).setActivePlayers({value: {[firstOwner]: "polishElectionBid"}});
    }
};

const finishPolishElection = (G: VQGame, ctx: Ctx, manualBids: Map<string, string>): void => {
    const order: Power[] = ["france", "hre", "spain"];
    involve(ctx, ...order);
    const scores: {power: Power; score: number}[] = [];
    for (const power of order) {
        if (ownerOf(G, power) === undefined) continue;
        const rawBid = manualBids.get(power);
        const manualBid = rawBid === "" ? undefined : rawBid;
        if (manualBid === "pass") continue;
        const card = G.powers[power].cards
            .filter((id) => cardById(id).officialKind !== "mandatory")
            .sort((a, b) => cardById(b).cp - cardById(a).cp)[0];
        let bid = 0;
        let contributed = false;
        if (manualBid !== undefined) {
            const manualTreasure = manualBid.startsWith("treasure:") ? Number(manualBid.slice("treasure:".length)) : NaN;
            if (Number.isFinite(manualTreasure) && G.powers[power].treasures.includes(manualTreasure)) {
                bid = manualTreasure;
                G.powers[power].treasures = G.powers[power].treasures.filter((value) => value !== manualTreasure);
                discardTreasure(G, manualTreasure);
                contributed = true;
            } else if (G.powers[power].cards.includes(manualBid) && cardById(manualBid).officialKind !== "mandatory") {
                bid = cardById(manualBid).cp;
                removeCardFromHand(G, power, manualBid);
                discardCard(G, power, manualBid, false);
                contributed = true;
            }
        } else if (card !== undefined) {
            bid = cardById(card).cp;
            removeCardFromHand(G, power, card);
            discardCard(G, power, card, false);
            contributed = true;
        } else {
            // Special treasures have no CP value, so only numeric counters
            // may serve as a Polish election bid.
            const numeric = G.powers[power].treasures.filter((value): value is number => typeof value === "number");
            if (numeric.length > 0) {
                bid = Math.max(...numeric);
                G.powers[power].treasures = G.powers[power].treasures.filter((value) => value !== bid);
                discardTreasure(G, bid);
                contributed = true;
            }
        }
        // Scenario Book card FAQ #86: a power can only make a roll if it
        // contributes a card or treasure.  A pass or empty hand does not roll.
        if (!contributed) continue;
        const score = die(ctx, 6) + bid;
        scores.push({power, score});
        pushLog(G, `Polish election: ${powerLabel(power)} bids ${bid} and rolls ${score - bid} = ${score}.`);
    }
    const best = scores.slice().sort((a, b) => b.score - a.score || order.indexOf(a.power) - order.indexOf(b.power))[0];
    if (best !== undefined && best.score > 5) {
        addVp(G, best.power, 2);
        pushLog(G, `${powerLabel(best.power)} wins the Polish election and gains 2 VP.`);
    } else {
        pushLog(G, "No candidate exceeds 5; no Polish election VP is awarded.");
    }
    removeCardFromGame(G, "vq-086");
};

export const choosePolishBid = (G: VQGame, ctx: Ctx, args: {bid: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingPolishElection;
    if (pending === undefined) return INVALID_MOVE;
    const current = pending.remaining[0];
    if (current === undefined || ctx.playerID !== ownerOf(G, current)) return INVALID_MOVE;
    const {bid} = args;
    if (bid !== "pass" && bid !== "") {
        const isCard = G.powers[current].cards.includes(bid) && cardById(bid).officialKind !== "mandatory";
        const isTreasure = bid.startsWith("treasure:") && G.powers[current].treasures.includes(Number(bid.slice("treasure:".length)));
        if (!isCard && !isTreasure) return INVALID_MOVE;
    }
    pending.bids[current] = bid;
    pending.remaining = pending.remaining.slice(1);
    eventsOf(ctx).endStage();
    if (pending.remaining.length > 0) {
        const next = pending.remaining[0];
        const nextOwner = ownerOf(G, next);
        if (nextOwner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[nextOwner]: "polishElectionBid"}});
        }
        return;
    }
    // All bids collected – resolve.
    const bids = new Map<string, string>();
    for (const [power, bid] of Object.entries(pending.bids)) {
        if (bid !== undefined) bids.set(power, bid);
    }
    delete G.pendingPolishElection;
    finishPolishElection(G, ctx, bids);
};

const resolveDragutFalls = (G: VQGame): void => {
    if (G.spaces.djerba?.control !== "spain" && G.spaces.tripoli?.control !== "spain") return;
    const dragut = G.leaders.dragut;
    if (dragut !== undefined && dragut.location !== "pool") {
        if (G.spaces[dragut.location] !== undefined) {
            G.spaces[dragut.location].leaders = G.spaces[dragut.location].leaders.filter((id) => id !== "dragut");
        } else if (G.seaZones[dragut.location as keyof VQGame["seaZones"]] !== undefined) {
            G.seaZones[dragut.location as keyof VQGame["seaZones"]].leaders =
                G.seaZones[dragut.location as keyof VQGame["seaZones"]].leaders.filter((id) => id !== "dragut");
        }
    }
    delete G.leaders.dragut;
    G.leaders.uluchAli = {id: "uluchAli", location: "pool", returnTurn: G.year + 1};
    addVp(G, "spain", 1);
    removeCardFromGame(G, "vq-011");
    pushLog(G, "Dragut falls; Uluch Ali returns next turn and Spain gains 1 VP.");
};

interface UnionArrasTarget {
    guardLimit: number;
    choices: {id: string; mode: DutchConversionMode}[];
    destination?: string;
    error?: string;
}

/**
 * Parse #109 targets.  `guards:N` sets the Walloon Guard limit; selected
 * spaces are listed as `space:mode` pairs (mode tokens: control/political or
 * religion/catholic), optionally preceded by the guard destination `dest=id`.
 * Legacy bare space lists and the older `guards:N:space:spec` form remain
 * accepted; no space is changed in both ways at once.
 */
const parseUnionArrasTarget = (G: VQGame, target?: string): UnionArrasTarget => {
    const eligible = unionArrasEligibleTargets(G);
    const eligibleSet = new Set(eligible);
    let guardLimit = 4;
    let raw = target;
    const guardMatch = target?.match(/^guards:(\d+)(?::(.*))?$/);
    if (guardMatch !== null && guardMatch !== undefined) {
        const value = Number(guardMatch[1]);
        if (value > 4) return {guardLimit: 4, choices: [], error: "guards"};
        guardLimit = value;
        raw = guardMatch[2];
    }
    const tokens = raw === undefined ? [] : raw.replace(/[|,]/g, ":").split(":").map((token) => token.trim()).filter((token) => token !== "");
    const choices: {id: string; mode: DutchConversionMode; explicit: boolean}[] = [];
    let destination: string | undefined;
    let pendingMode: DutchConversionMode | undefined;
    for (const token of tokens) {
        const dest = token.match(/^(?:dest|destination|to)=(.*)$/);
        if (dest !== null) {
            destination = dest[1];
            const state = G.spaces[destination];
            if (state === undefined || SPACE_BY_ID[destination]?.area !== "netherlands") {
                return {guardLimit, choices: [], error: "destination"};
            }
            continue;
        }
        const paired = token.includes("=") || token.includes("@") ? token.split(/[=@]/) : undefined;
        if (paired !== undefined) {
            const id = paired[0];
            const mode = dutchConversionMode(paired[1] ?? "");
            if (!eligibleSet.has(id) || mode === undefined || !dutchConversionModes(G, id).includes(mode)) {
                return {guardLimit, choices: [], error: "target"};
            }
            if (choices.some((choice) => choice.id === id)) return {guardLimit, choices: [], error: "target"};
            choices.push({id, mode, explicit: true});
            pendingMode = undefined;
            continue;
        }
        const mode = dutchConversionMode(token);
        if (mode !== undefined) {
            const last = choices[choices.length - 1];
            if (last !== undefined && !last.explicit) {
                if (!dutchConversionModes(G, last.id).includes(mode)) {
                    return {guardLimit, choices: [], error: "target"};
                }
                last.mode = mode;
                last.explicit = true;
            } else {
                pendingMode = mode;
            }
            continue;
        }
        if (!eligibleSet.has(token)) return {guardLimit, choices: [], error: "target"};
        if (choices.some((choice) => choice.id === token)) return {guardLimit, choices: [], error: "target"};
        const modes = dutchConversionModes(G, token);
        if (pendingMode !== undefined && !modes.includes(pendingMode)) {
            return {guardLimit, choices: [], error: "target"};
        }
        const chosenMode = pendingMode ?? defaultDutchConversionMode(G, token);
        if (chosenMode === undefined) return {guardLimit, choices: [], error: "target"};
        choices.push({id: token, mode: chosenMode, explicit: pendingMode !== undefined});
        pendingMode = undefined;
    }
    if (choices.length > 5) return {guardLimit, choices: [], error: "tooMany"};
    // Scenario Book card FAQ #109: Spain must flip 5 spaces if enough
    // eligible targets exist; fill any shortfall from remaining eligible.
    for (const id of eligible) {
        if (choices.length >= 5) break;
        if (!choices.some((choice) => choice.id === id)) {
            const mode = defaultDutchConversionMode(G, id);
            if (mode !== undefined) choices.push({id, mode, explicit: false});
        }
    }
    return {guardLimit, choices: choices.map(({id, mode}) => ({id, mode})), destination};
};

/** Shared pre-validation for #109; returns an error token or undefined when legal. */
const unionArrasTargetIssue = (G: VQGame, target?: string): string | undefined => {
    if (target === undefined) return undefined;
    const parsed = parseUnionArrasTarget(G, target);
    if (parsed.error !== undefined) return parsed.error;
    if (parsed.destination !== undefined) {
        // After the conversions, the destination must be Spain-controlled and
        // not besieged (unrest is only barred for the five flipped spaces).
        const chosenControl = parsed.choices.find((choice) => choice.id === parsed.destination)?.mode === "control";
        const state = G.spaces[parsed.destination];
        const controlled = state.control === "spain" || chosenControl;
        if (controlled === false || state.siege !== undefined) return "destination";
    }
    return undefined;
};

const resolveUnionOfArras = (G: VQGame, target?: string): void => {
    const parsed = parseUnionArrasTarget(G, target);
    if (parsed.error !== undefined) return;
    for (const space of SPACES.filter((def) => def.area === "netherlands")) {
        const state = G.spaces[space.id];
        for (const owner of Object.keys(state.land) as Power[]) {
            const stack = state.land[owner];
            if (stack !== undefined) {
                stack.merc = 0;
                cleanupLand(G, space.id, owner);
            }
        }
    }
    G.unionOfArras = true;
    G.unionOfArrasTurn = G.year;
    G.dutchSpanishHome = true;
    for (const choice of parsed.choices) {
        if (choice.mode === "control") G.spaces[choice.id].control = "spain";
        else G.spaces[choice.id].religion = "catholic";
    }
    // Scenario Book card FAQ #109: if the Dutch capital is in a split
    // orange/yellow (two-color) space it is removed to the Turn Track.
    if (G.dutchCapital !== undefined && isDutchTwoColorSpace(SPACE_BY_ID[G.dutchCapital])) {
        delete G.dutchCapital;
        G.dutchCapitalOffMap = true;
        pushLog(G, "The Dutch capital is placed on the Turn Track.");
    }
    // One Spain-controlled, non-besieged, non-unrest Netherlands space holds
    // all the Walloon Guards.
    const destination = parsed.destination ?? SPACES.find((def) => def.area === "netherlands" &&
        G.spaces[def.id].control === "spain" && G.spaces[def.id].siege === undefined)?.id;
    if (destination !== undefined && parsed.guardLimit > 0) {
        // Each Walloon withdraws one Spanish regular in the Netherlands; if
        // fewer regulars exist all are withdrawn and the full guard limit may
        // still be placed.  Walloon Guards are tracked as ordinary Spanish
        // regulars, not mercenaries.
        let remaining = parsed.guardLimit;
        for (const space of SPACES.filter((def) => def.area === "netherlands")) {
            const stack = G.spaces[space.id].land.spain;
            if (stack === undefined || stack.regular === 0) continue;
            const nonWalloon = Math.max(0, stack.regular - (stack.walloon ?? 0));
            const take = Math.min(remaining, nonWalloon);
            stack.regular -= take;
            remaining -= take;
            if (stack.regular === 0 && stack.merc === 0 && stack.cav === 0) delete G.spaces[space.id].land.spain;
            if (remaining === 0) break;
        }
        addWalloonGuards(G, destination, parsed.guardLimit);
    }
    removeCardFromGame(G, "vq-109");
    pushLog(G, "Union of Arras removes Dutch mercenaries, secures five spaces, and raises Walloon guards.");
};

const parisMassRegion = (): string[] => ["paris", ...landNeighbors("paris").map((neighbor) => neighbor.id)];

/** #111 pre-check: Huguenot capital condition, 5 regulars and Navarre within 1 of Paris. */
export const canPlayParisMass = (G: VQGame): boolean => {
    if (allied(G, "protestant", "france")) return false;
    const neighbors = landNeighbors("paris").map((neighbor) => neighbor.id);
    const adjacent = neighbors.filter((id) => G.spaces[id]?.control === "protestant").length;
    if (G.spaces.paris.control !== "protestant" && adjacent < 2) return false;
    const region = ["paris", ...neighbors];
    const regulars = region.reduce((total, id) => total + (G.spaces[id]?.land.protestant?.regular ?? 0), 0);
    const navarre = G.leaders.navarre;
    return regulars >= 5 && navarre !== undefined && region.includes(navarre.location);
};

const resolveParisMass = (G: VQGame, target?: string): void => {
    if (!canPlayParisMass(G)) return;
    const region = parisMassRegion();
    const preferred = target?.split(":").filter((id) => region.includes(id)) ?? [];
    const ordered = preferred.length > 0 ? preferred : region;
    const chosen: string[] = [];
    // Printed text: "Paris first".  Paris is always included when legal and
    // placed at the head of the up-to-three selection.
    for (const id of ["paris", ...ordered]) {
        if (chosen.length >= 3) break;
        if (region.includes(id) && !chosen.includes(id)) chosen.push(id);
    }
    displaceNonFriendlyUnits(G, "protestant", chosen);
    for (const id of chosen) G.spaces[id].control = "protestant";
    // Scenario Book card clarification #111: "Place the Huguenot capital
    // marker even if it's on the Turn Track from removal earlier in the turn."
    G.protestantCapital = "paris";
    delete G.protestantCapitalOffMap;
    G.parisHuguenotHome = true;
    removeCardFromGame(G, "vq-111");
    pushLog(G, "Paris is Worth a Mass: the Protestant takes Paris and moves the Huguenot capital there.");
};

export const canPlayDayOfBarricades = (G: VQGame): boolean => {
    if (allied(G, "france", "spain")) return false;
    // Printed condition: Spain controls 2 spaces adjacent to Paris "but does
    // not control Paris".  FAQ: Paris may belong to any other power, but a
    // Spanish Paris means there is nothing left to seize.
    if (G.spaces.paris?.control === "spain") return false;
    const neighbors = landNeighbors("paris").map((neighbor) => neighbor.id);
    const controlled = neighbors.filter((id) => G.spaces[id]?.control === "spain").length;
    if (controlled < 2) return false;
    const spanish = ["paris", ...neighbors].reduce((total, id) => total + spanishRegularsExcludingWalloons(G, id), 0);
    const guise = G.leaders.guise;
    return spanish >= 4 && guise !== undefined && ["paris", ...neighbors].includes(guise.location);
};

const resolveDayOfBarricades = (G: VQGame, target?: string): void => {
    if (!canPlayDayOfBarricades(G)) return;
    if (target !== undefined && target !== "take" && target !== "decline") return;
    const take = target !== "decline";
    const guise = G.leaders.guise!;
    const parisLeaders = [...G.spaces.paris.leaders];
    G.spaces.paris.land = {};
    G.spaces.paris.leaders = [];
    if (take) {
        G.spaces.paris.control = "spain";
        addLandFromPool(G, "paris", "spain", "regular", 4);
        if (guise.location === "paris") {
            if (!G.spaces.paris.leaders.includes("guise")) G.spaces.paris.leaders.push("guise");
            G.leaders.guise = {id: "guise", location: "paris"};
        } else {
            moveLeaders(G, guise.location, "paris", ["guise"]);
        }
    }
    for (const id of parisLeaders) {
        if (take && id === "guise") continue;
        const leader = LEADER_BY_ID[id];
        const destination = leader === undefined ? undefined : nearestFriendlyFortified(G, leader.power, "paris");
        if (destination === undefined) {
            G.leaders[id] = {id, location: "pool"};
            continue;
        }
        G.spaces[destination].leaders.push(id);
        G.leaders[id] = {id, location: destination};
    }
    if (take) pushLog(G, "Day of the Barricades: Spain seizes Paris and places 4 regulars.");
    else pushLog(G, "Day of the Barricades: Spain declines Paris; all units in Paris are removed.");
};

const informantActive = (G: VQGame, owner: Power, target: Power): boolean => G.informants.some((info) =>
    info.owner === owner && info.target === target && !info.neutralized && info.plantedImpulse < G.impulse);

const blackQueenInFrance = (id: string): boolean => SPACE_BY_ID[id]?.area === "france" ||
    (SPACE_BY_ID[id] !== undefined && spaceHomes(SPACE_BY_ID[id]).includes("france"));

/** Enemy army leaders in France that #80 option 1 can assassinate. */
export const blackQueenAssassinationLeaders = (G: VQGame, power: Power): string[] => {
    const valid = new Set(assassinationTargets(G, power));
    return Object.values(G.leaders).filter((leader) => {
        if (leader.id === "guise") return false;
        const location = leader.location;
        return valid.has(leader.id) && leaderIsArmy(leader.id) && blackQueenInFrance(location) &&
            G.spaces[location]?.leaders.includes(leader.id);
    }).map((leader) => leader.id);
};

/** Powers with at least one army leader in France that can receive #80's operative. */
export const blackQueenOperativePowers = (G: VQGame, power: Power): Power[] => {
    const powers = new Set<Power>();
    for (const leader of Object.values(G.leaders)) {
        if (leader.id === "guise" || !leaderIsArmy(leader.id) || !blackQueenInFrance(leader.location) ||
            !G.spaces[leader.location]?.leaders.includes(leader.id)) continue;
        const leaderPower = LEADER_BY_ID[leader.id]?.power;
        if (leaderPower === undefined || leaderPower === power) continue;
        if (G.informants.some((info) => info.owner === power && info.target === leaderPower)) continue;
        powers.add(leaderPower);
    }
    return POWERS.filter((candidate) => powers.has(candidate) && ownerOf(G, candidate) !== undefined &&
        !isActivatedMajor(G, candidate) &&
        !G.informants.some((info) => info.owner === power && info.target === candidate));
};

/** Powers eligible to be the target of one of #80's two sent operatives. */
export const blackQueenAgentTargets = (G: VQGame, power: Power): Power[] => POWERS.filter((candidate) =>
    candidate !== power && ownerOf(G, candidate) !== undefined && !isActivatedMajor(G, candidate) &&
    !G.informants.some((info) => info.owner === power && info.target === candidate));

/** Whether France can still send another operative (from pool or by moving one). */
const blackQueenHasAvailableOperative = (G: VQGame, owner: Power, exclude?: Set<object>): boolean => {
    const own = G.informants.filter((info) => info.owner === owner);
    return own.length < 2 || own.some((info) => !info.neutralized && !exclude?.has(info));
};

/** Place an informant without CP cost (Black Queen event); returns whether newly placed. */
const placeBlackQueenInformant = (G: VQGame, owner: Power, target: Power,
    moved?: Set<object>): "placed" | "existing" | "full" => {
    if (target === owner || !isPower(target) || !ownerOf(G, target)) return "full";
    const existing = G.informants.find((info) => info.owner === owner && info.target === target);
    if (existing !== undefined) return "existing";
    const own = G.informants.filter((info) => info.owner === owner);
    if (own.length < 2) {
        const info = {owner, target, plantedImpulse: G.impulse, neutralized: false};
        G.informants.push(info);
        moved?.add(info);
        return "placed";
    }
    const moving = own.find((info) => !info.neutralized && !moved?.has(info));
    if (moving === undefined) return "full";
    moved?.add(moving);
    moving.target = target;
    moving.plantedImpulse = G.impulse;
    return "placed";
};

const blackQueenTargetPower = (target: string | undefined): Power | undefined => {
    if (target === undefined) return undefined;
    const first = target.split(":")[0];
    return isPower(first) ? first : undefined;
};

/** Validates #80 targets before card mutation; returns true when legal. */
const validBlackQueenTarget = (G: VQGame, ctx: Ctx, p: Power, target: string | undefined): boolean => {
    if (target === undefined) return false;
    if (target.startsWith("assassinate:")) {
        if (G.assassinationUsed.includes(p) || G.pendingEspionage !== undefined || !espionageAvailable(G)) return false;
        const parts = target.slice("assassinate:".length).split(":").filter((part) => part !== "");
        const explicitOperative = parts.length >= 2 && isPower(parts[0]) ? parts[0] : undefined;
        const leader = explicitOperative !== undefined ? parts[1] : parts[0];
        if (leader === undefined || !blackQueenAssassinationLeaders(G, p).includes(leader)) return false;
        const eligible = blackQueenOperativePowers(G, p);
        const operative = explicitOperative ?? (eligible.includes(LEADER_BY_ID[leader]?.power as Power) ?
            LEADER_BY_ID[leader]?.power as Power : eligible[0]);
        if (operative === undefined || !eligible.includes(operative)) return false;
        if (!blackQueenHasAvailableOperative(G, p)) return false;
        const leaderPower = LEADER_BY_ID[leader]?.power;
        if (leaderPower === undefined || isActivatedMajor(G, leaderPower)) return false;
        return true;
    }
    if (target.startsWith("inspect:")) {
        const targetPower = blackQueenTargetPower(target.slice("inspect:".length));
        return targetPower !== undefined && targetPower !== p && ownerOf(G, targetPower) !== undefined &&
            !isActivatedMajor(G, targetPower);
    }
    if (target === "agents" || target.startsWith("agents:")) {
        const requested = target.startsWith("agents:")
            ? target.slice("agents:".length).split(":").filter((part) => part !== "")
            : [];
        if (requested.length > 2 || new Set(requested).size !== requested.length) return false;
        if (requested.some((id) => !isPower(id) || id === p || ownerOf(G, id) === undefined ||
            isActivatedMajor(G, id) || G.informants.some((info) => info.owner === p && info.target === id))) return false;
        if (requested.length === 0) {
            // The second option is "send 2 operatives"; it needs two legal
            // destinations, which is what the branch panel enumerates.
            return blackQueenAgentTargets(G, p).length >= 2 && blackQueenHasAvailableOperative(G, p);
        }
        return blackQueenHasAvailableOperative(G, p);
    }
    if (target.startsWith("plant:")) {
        const targetPower = blackQueenTargetPower(target.slice("plant:".length));
        if (G.pendingEspionage !== undefined || !espionageAvailable(G) ||
            targetPower === undefined || targetPower === p || ownerOf(G, targetPower) === undefined ||
            isActivatedMajor(G, targetPower)) return false;
        if (G.informants.some((info) => info.owner === p && info.target === targetPower)) return false;
        return blackQueenHasAvailableOperative(G, p);
    }
    if (target.startsWith("spy:")) {
        const rest = target.slice("spy:".length);
        const [first, mode] = rest.split(":");
        if (mode === "plant") {
            if (G.pendingEspionage !== undefined || !espionageAvailable(G) ||
                first === undefined || !isPower(first) || first === p || ownerOf(G, first) === undefined ||
                isActivatedMajor(G, first)) return false;
            if (G.informants.some((info) => info.owner === p && info.target === first)) return false;
            return blackQueenHasAvailableOperative(G, p);
        }
        if (G.pendingEspionage !== undefined || !espionageAvailable(G)) return false;
        return first !== undefined && isPower(first) && first !== p && ownerOf(G, first) !== undefined &&
            !isActivatedMajor(G, first);
    }
    if (target.startsWith("espionage:assassinate:")) {
        if (G.assassinationUsed.includes(p) || G.pendingEspionage !== undefined || !espionageAvailable(G)) return false;
        const leader = target.slice("espionage:assassinate:".length).split(":")[0];
        return leader !== undefined && assassinationTargets(G, p).includes(leader);
    }
    const [targetPower, mode] = target.split(":");
    if (targetPower === undefined || !isPower(targetPower) || targetPower === p ||
        ownerOf(G, targetPower) === undefined || isActivatedMajor(G, targetPower)) return false;
    return mode === undefined || mode === "" || mode === "draw";
};

/** #80 option 3: resolve the choice made after inspecting the target's hand. */
export const chooseBlackQueen = (G: VQGame, ctx: Ctx,
    args: {choice?: string; mode?: string; take?: boolean; draw?: boolean}): void | typeof INVALID_MOVE => {
    const pending = G.pendingBlackQueen;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID === undefined || ctx.playerID === null || ownerOf(G, pending.power) !== ctx.playerID) {
        return INVALID_MOVE;
    }
    const raw = String(args?.choice ?? args?.mode ?? "").toLowerCase();
    const take = args?.take === true || ["take", "random", "card", "steal"].includes(raw);
    const draw = args?.draw === true || ["draw", "draw2", "drawtwo", "deck"].includes(raw);
    if (!take && !draw) return INVALID_MOVE;
    delete G.pendingBlackQueen;
    eventsOf(ctx).endStage();
    if (take) {
        const target = pending.target;
        const power = pending.power;
        const cards = losableHandCards(G, target);
        if (cards.length > 0) {
            const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
            G.powers[target].cards = G.powers[target].cards.filter((id) => id !== card);
            G.powers[power].cards.push(card);
            pushLog(G, `The Black Queen takes a card from ${powerLabel(target)}.`);
            return;
        }
        drawCards(G, ctx, power, 2);
        pushLog(G, "The Black Queen draws two cards instead of taking one.");
        return;
    }
    drawCards(G, ctx, pending.power, 2);
    pushLog(G, "The Black Queen draws two cards instead of taking one.");
};

export const chooseBlackQueenCard = chooseBlackQueen;
export const resolveBlackQueenInspection = chooseBlackQueen;

const resolveBlackQueen = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined) return;
    if (target.startsWith("assassinate:")) {
        if (G.assassinationUsed.includes(p)) return;
        const parts = target.slice("assassinate:".length).split(":").filter((part) => part !== "");
        const leader = parts.length >= 2 && isPower(parts[0]) && G.leaders[parts[1]] !== undefined ? parts[1] : parts[0];
        const explicitOperativePower = leader === parts[1] && isPower(parts[0]) ? parts[0] : undefined;
        if (!blackQueenAssassinationLeaders(G, p).includes(leader)) return;
        const leaderPower = LEADER_BY_ID[leader]?.power;
        if (leaderPower === undefined || leaderPower === p) return;
        if (G.pendingEspionage !== undefined || !espionageAvailable(G) || !assassinationTargets(G, p).includes(leader)) return;
        const eligible = blackQueenOperativePowers(G, p);
        const operativePower = explicitOperativePower !== undefined
            ? (eligible.includes(explicitOperativePower) ? explicitOperativePower : undefined)
            : (eligible.includes(leaderPower) ? leaderPower : eligible[0]);
        if (operativePower === undefined) return;
        const previousCp = G.powers[p].cp;
        const previousInformants = G.informants.map((info) => ({...info}));
        G.powers[p].cp += 4;
        const placement = placeBlackQueenInformant(G, p, operativePower);
        if (placement !== "placed") {
            G.powers[p].cp = previousCp;
            G.informants = previousInformants;
            return;
        }
        const attackBonus = operativePower === leaderPower && !informantActive(G, p, leaderPower) ? 2 : 0;
        const result = startEspionage(G, ctx, "assassination", {target: leader, cp: 4,
            ...(attackBonus > 0 ? {attackBonus} : {})});
        if (result === INVALID_MOVE) {
            G.powers[p].cp = previousCp;
            G.informants = previousInformants;
            return;
        }
        pushLog(G, `The Black Queen sends an agent to assassinate ${LEADER_BY_ID[leader]?.name ?? leader}.`);
        return;
    }
    if (target.startsWith("inspect:")) {
        const targetPower = blackQueenTargetPower(target.slice("inspect:".length));
        if (targetPower === undefined || targetPower === p || ownerOf(G, targetPower) === undefined) return;
        const state = espionageState(G);
        state.inspections = state.inspections.filter((entry) => entry.viewer !== p || entry.target !== targetPower);
        state.inspections.push({viewer: p, target: targetPower, cards: [...G.powers[targetPower].cards]});
        pushLog(G, `${p} secretly inspects ${targetPower}'s hand.`);
        G.pendingBlackQueen = {power: p, target: targetPower};
        eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, p)!]: "blackQueenChoice"}});
        return;
    }
    if (target === "agents" || target.startsWith("agents:")) {
        const explicit = target.startsWith("agents:")
            ? target.slice("agents:".length).split(":").filter((id) => id !== "" && isPower(id)) as Power[]
            : [];
        // The player names both destinations; the card drawer always supplies
        // them, and rule 19.2 forbids a second Informant on a power that
        // already has one.  A bare "agents" keeps the old automatic fill for
        // targets that predate the explicit grammar.
        const candidates = explicit.length > 0 ? [...explicit] : blackQueenAgentTargets(G, p).slice(0, 2);
        const moved = new Set<object>();
        let placed = 0;
        for (const candidate of candidates) {
            if (placed >= 2) break;
            if (!blackQueenHasAvailableOperative(G, p, moved)) break;
            const status = placeBlackQueenInformant(G, p, candidate, moved);
            if (status === "placed") {
                placed += 1;
                pushLog(G, `The Black Queen sends an operative to ${powerLabel(candidate)}.`);
            }
        }
        drawCards(G, ctx, p, 1);
        pushLog(G, placed >= 2
            ? "The Black Queen sends two agents and draws a card."
            : `The Black Queen sends ${placed} agent(s) and draws a card.`);
        return;
    }
    if (target.startsWith("plant:")) {
        const targetPower = target.slice("plant:".length).split(":")[0];
        if (!isPower(targetPower) || targetPower === p) return;
        const status = placeBlackQueenInformant(G, p, targetPower);
        if (status !== "placed") return;
        drawCards(G, ctx, p, 1);
        pushLog(G, `The Black Queen plants an operative on ${powerLabel(targetPower)} and draws a card.`);
        return;
    }
    if (target.startsWith("spy:")) {
        const parts = target.slice("spy:".length).split(":");
        const targetPower = parts[0];
        const mode = parts[1];
        if (!isPower(targetPower) || targetPower === p) return;
        if (mode === "plant") {
            const status = placeBlackQueenInformant(G, p, targetPower);
            if (status !== "placed") return;
            drawCards(G, ctx, p, 1);
            pushLog(G, `The Black Queen plants an operative on ${powerLabel(targetPower)} and draws a card.`);
            return;
        }
        G.powers[p].cp += 2;
        // The card's "then draw a card" is part of the event, but the espionage
        // action it launches resolves first (including a nested #81 response).
        const result = startEspionage(G, ctx, "intelligence", {target: targetPower, event: "blackQueen",
            deferredEvent: {power: p, draw: 1, log: "The Black Queen draws a card."}});
        if (result === INVALID_MOVE) {
            G.powers[p].cp -= 2;
            return;
        }
        pushLog(G, `The Black Queen sends a spy against ${powerLabel(targetPower)}.`);
        return;
    }
    if (target.startsWith("espionage:assassinate:")) {
        const leader = target.slice("espionage:assassinate:".length).split(":")[0];
        if (G.assassinationUsed.includes(p) || G.pendingEspionage !== undefined || !espionageAvailable(G) ||
            !assassinationTargets(G, p).includes(leader)) return;
        G.powers[p].cp += 3;
        const result = startEspionage(G, ctx, "assassination", {target: leader, cp: 3, event: "blackQueen",
            deferredEvent: {power: p, draw: 1, log: "The Black Queen draws a card."}});
        if (result === INVALID_MOVE) {
            G.powers[p].cp -= 3;
            return;
        }
        pushLog(G, `The Black Queen sends an agent to assassinate ${LEADER_BY_ID[leader]?.name ?? leader}.`);
        return;
    }
    const [targetPower, mode] = target.split(":");
    if (!isPower(targetPower) || targetPower === p) return;
    if (mode === "draw") {
        drawCards(G, ctx, p, 2);
        pushLog(G, "The Black Queen draws two cards instead of taking one.");
        return;
    }
    const cards = losableHandCards(G, targetPower);
    if (cards.length > 0) {
        const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
        G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== card);
        G.powers[p].cards.push(card);
        pushLog(G, `The Black Queen takes a card from ${powerLabel(targetPower)}.`);
        return;
    }
    drawCards(G, ctx, p, 2);
};

const resolveSultanaSafiye = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined) return;
    if (target === "venice") {
        if (!MINOR_DIPLOMACY.venice.eligible.includes(p) || G.minorDiplomacyResolved.includes("venice")) return;
        awardMinorInfluence(G, p, "venice", 2);
        resolveMinorDiplomacy(G, ctx, "venice");
        pushLog(G, `Sultana Safiye gives ${powerLabel(p)} 2 influence in Venice.`);
        return;
    }
    const [targetPower, chosen, given] = target.split(":");
    if (p !== "ottoman" || G.powers.ottoman.ruler !== "muradIII" || ctx.numPlayers < 5 ||
        !isPower(targetPower) || targetPower === "ottoman") return;
    const give = given !== undefined && G.powers.ottoman.cards.includes(given) && losableHandCards(G, "ottoman").includes(given)
        ? given
        : losableHandCards(G, "ottoman")[0];
    const take = losableHandCards(G, targetPower);
    if (give === undefined || take.length === 0) return;
    const received = chosen !== undefined && take.includes(chosen)
        ? chosen
        : take[Math.min(take.length - 1, Math.max(0, randomSelection(ctx, take.length) - 1))];
    G.powers.ottoman.cards = G.powers.ottoman.cards.filter((id) => id !== give);
    G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== received);
    G.powers[targetPower].cards.push(give);
    G.powers.ottoman.cards.push(received);
    if (targetPower === "england" || targetPower === "france") drawCards(G, ctx, "ottoman", 1);
    pushLog(G, `Sultana Safiye exchanges a card with ${powerLabel(targetPower)}.`);
};

const resolveEdmundCampion = (G: VQGame, ctx: Ctx, chosen?: string): void => {
    const available = (space: {id: string}): boolean => totalLand(G, space.id, ownersWithLand(G, space.id)) === 0 &&
        totalNaval(G, space.id, ownersWithNaval(G, space.id)) === 0 && G.spaces[space.id].leaders.length === 0 &&
        !G.spaces[space.id].unrest && !(G.espionage?.jesuits ?? []).includes(space.id);
    const target = SPACES.find((space) => space.id === chosen && space.area === "england" && available(space)) ??
        SPACES.find((space) => space.area === "england" && available(space));
    if (target === undefined) return;
    const state = espionageState(G);
    // Printed text: the Jesuit comes *off the power board*.  Without one there
    // the event may not be resolved at all; it used to conjure a marker from
    // the general supply.
    if (state.jesuitsOnCard < 1) {
        pushLog(G, "Edmund Campion: no Jesuit remains on Spain's power board.");
        return;
    }
    state.jesuitsOnCard -= 1;
    state.jesuits.push(target.id);
    // Rule 18.1: the final Protestant space of an area may never be flipped,
    // and an event may not be resolved in a way that would do so.
    if (G.spaces[target.id].religion === "catholic" ||
        SPACES.filter((s) => s.area === "england" && G.spaces[s.id].religion === "protestant").length > 1) {
        G.spaces[target.id].religion = "catholic";
    }
    const adjacentProtestant = landNeighbors(target.id).filter((neighbor) => G.spaces[neighbor.id]?.religion === "protestant").length;
    // Printed text: the conversion attempts may be made in England and Scotland.
    if (adjacentProtestant > 0) resolveConversions(G, ctx, "spain", "catholic", ["england", "scotland"], adjacentProtestant);
    pushLog(G, `Edmund Campion places a Jesuit in ${target.name}; ${adjacentProtestant} conversion attempt(s).`);
};

const resolveTenthPenny = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const rebelMode = target === undefined ? p === "protestant" : target === "rebel" || target.startsWith("rebel:");
    if (rebelMode) {
        // Printed text: the 5 CP rebellion must be in the Netherlands.  Do
        // not silently fall through to an eligible French space.
        const chosen = target?.startsWith("rebel:") ? target.slice("rebel:".length) : undefined;
        const eligible = rebellionTargets(G).filter((id) => SPACE_BY_ID[id]?.area === "netherlands");
        const space = chosen !== undefined && eligible.includes(chosen) ? chosen : eligible[0];
        if (space !== undefined) resolveRebellion(G, ctx, "protestant", space, 5);
        return;
    }
    const cards = losableHandCards(G, "protestant");
    if (cards.length > 0) {
        const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
        G.powers.protestant.cards = G.powers.protestant.cards.filter((id) => id !== card);
        G.powers.spain.cards.push(card);
        G.lockedCards = {...(G.lockedCards ?? {}), spain: [...(G.lockedCards?.spain ?? []), card]};
        pushLog(G, `Tenth Penny: Spain takes a card from the Protestant; it cannot be played this impulse.`);
    }
};

const taxisEligibleCards = (G: VQGame, p: Power, exclude?: string): string[] =>
    G.powers[p].cards.filter((id) => id !== exclude && cardById(id).kind !== "home" &&
        cardById(id).officialKind !== "mandatory");

const resolveTaxis = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    const eligible = taxisEligibleCards(G, p, "vq-068");
    if (eligible.length > 0) {
        const [targetPower, card] = (target ?? "").split(":");
        if (!isPower(targetPower) || targetPower === p || card === undefined || !eligible.includes(card)) return;
        G.powers[p].cards = G.powers[p].cards.filter((id) => id !== card);
        G.powers[targetPower].cards.push(card);
        pushLog(G, `Taxis Family Courier gives a card to ${powerLabel(targetPower)}.`);
    }
    const drawn = drawCards(G, ctx, p, 1);
    if (drawn.length > 0) G.lockedCards = {...(G.lockedCards ?? {}), [p]: [...(G.lockedCards?.[p] ?? []), ...drawn]};
};

const resolveBlackMagic = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    if (target === undefined) return;
    const [targetPower, mode, chosen] = target.split(":");
    if (!isPower(targetPower) || targetPower === p) return;
    const cards = losableHandCards(G, targetPower);
    if (cards.length === 0) {
        pushLog(G, "Black Magic: the target has no eligible card.");
        return;
    }
    if (mode === "discard") {
        const card = chosen !== undefined && cards.includes(chosen)
            ? chosen
            : cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
        G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== card);
        discardCard(G, targetPower, card, false);
        pushLog(G, `Black Magic discards ${cardById(card).name} from ${powerLabel(targetPower)}.`);
        return;
    }
    const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
    G.powers[targetPower].cards = G.powers[targetPower].cards.filter((id) => id !== card);
    G.powers[p].cards.push(card);
    pushLog(G, `Black Magic takes a card from ${powerLabel(targetPower)}.`);
};

/** #104 Armada Pardon: CP for the Armada. */
const resolveArmadaPardon = (G: VQGame): void => {
    if (G.armada === undefined) return;
    // The printed effect names Spain, so another power holding the card still
    // awards these CP to Spain.  Both listed conditions add one CP each.
    const papacy = G.powers.spain.alliedMinors.includes("papacy") ? 1 : 0;
    const excommunicated = G.elizabethExcommunicated ? 1 : 0;
    const cp = 4 + papacy + excommunicated;
    G.powers.spain.cp += cp;
    pushLog(G, `Armada Pardon grants Spain ${cp} CP for the Armada.`);
};

const resolveSpanishPayShips = (G: VQGame, ctx: Ctx, p: Power, target?: string): void => {
    let remaining = 2;
    for (const space of SPACES.filter((def) => def.area === "netherlands")) {
        const stack = G.spaces[space.id].land.spain;
        if (stack === undefined) continue;
        if (target === "mercs") {
            while (remaining > 0 && stack.merc >= 2) {
                stack.merc -= 2;
                remaining -= 1;
            }
        }
        while (remaining > 0 && stack.regular > 0) {
            stack.regular -= 1;
            remaining -= 1;
        }
        while (remaining > 0 && stack.merc >= 2) {
            stack.merc -= 2;
            remaining -= 1;
        }
        if (stack.regular + stack.merc + stack.cav === 0) delete G.spaces[space.id].land.spain;
        if (remaining === 0) break;
    }
    drawCards(G, ctx, p, 1);
    pushLog(G, `Spanish Pay Ships Seized removes ${2 - remaining} Spanish unit(s) and ${powerLabel(p)} draws a card.`);
};

const resolveConventionOfEstates = (G: VQGame, target?: string): void => {
    const netherlands = SPACES.filter((space) => space.area === "netherlands");
    const catholics = netherlands.filter((space) => G.spaces[space.id].religion === "catholic").length;
    // Rule 18.1: the last Catholic space in the area may never be flipped.
    const limit = Math.max(0, Math.min(3, catholics - 1));
    const eligible = netherlands.filter((space) => G.spaces[space.id].religion !== "protestant").map((space) => space.id);
    // The player picks the spaces through the branch panel; without a target
    // (engine/automation fallback) take the first eligible spaces as before.
    const targets = target === undefined
        ? eligible.slice(0, limit)
        : [...new Set(target.split(":"))].filter((id) => eligible.includes(id)).slice(0, limit);
    for (const id of targets) G.spaces[id].religion = "protestant";
    pushLog(G, `Convention of Estates converts ${targets.length} Netherlands space(s) to Protestant.`);
};

/** English home spaces that may take one of the Puritans' three Unrest markers. */
const puritansUnrestTargets = (G: VQGame): string[] =>
    SPACES.filter((space) => spaceHomes(space).includes("england") && !G.spaces[space.id].unrest &&
        spaceUnoccupied(G, space.id)).map((space) => space.id);

const applyPuritansUnrest = (G: VQGame): void => {
    const targets = puritansUnrestTargets(G).slice(0, 3);
    for (const id of targets) G.spaces[id].unrest = true;
    pushLog(G, `Puritans place unrest in ${targets.length} English space(s).`);
};

/** Apply England's "discard or give" answer to the card it revealed. */
const applyPuritansCardResult = (G: VQGame, card: string, choice: "give" | "discard"): void => {
    G.powers.england.cards = G.powers.england.cards.filter((id) => id !== card);
    if (choice === "discard") {
        discardCard(G, "england", card, false);
        pushLog(G, `Puritans draw ${cardById(card).name} from England; England discards it.`);
    } else {
        // Printed text: the revealed card is "give[n] ... to the Protestant
        // player" — never to whoever played the card.
        G.powers.protestant.cards.push(card);
        pushLog(G, `Puritans draw a card from England; England gives it to ${powerLabel("protestant")}.`);
    }
};

/**
 * #65 Puritans: "Have the England player choose one of the following for you
 * to perform."  The card player does not pick the branch — England does — so
 * open a window on England's seat with its own stage.  Without a seat the
 * engine falls back to the printed draw-and-give result.
 */
const resolvePuritans = (G: VQGame, ctx: Ctx, p: Power): void => {
    const englandOwner = ownerOf(G, "england");
    if (englandOwner === undefined) {
        finishPuritans(G, ctx);
        return;
    }
    // If England can neither lend a card nor take Unrest there is nothing for
    // it to choose, so the event resolves with no effect.
    const hasCard = losableHandCards(G, "england").length > 0;
    if (!hasCard && puritansUnrestTargets(G).length === 0) {
        pushLog(G, "Puritans have no effect: England has no card to give and no home space can take Unrest.");
        return;
    }
    G.pendingPuritans = {power: p, responding: "england", step: "choice"};
    pushLog(G, "England must choose the Puritans' effect.");
    eventsOf(ctx).setActivePlayers({value: {[englandOwner]: "puritansChoice"}});
};

/**
 * Complete the #65 window without a chooser (England has no seat, or the
 * window was abandoned): England's printed choice falls back to drawing a
 * random card and giving it to the Protestant, or the Unrest placement when
 * its hand holds no playable card.  A revealed card is always given.
 */
export const finishPuritans = (G: VQGame, ctx?: Ctx): void => {
    const pending = G.pendingPuritans;
    delete G.pendingPuritans;
    if (pending?.card !== undefined) {
        applyPuritansCardResult(G, pending.card, "give");
        return;
    }
    const cards = losableHandCards(G, "england");
    if (cards.length === 0) {
        applyPuritansUnrest(G);
        return;
    }
    const card = ctx === undefined ? cards[cards.length - 1]
        : cards[Math.max(0, randomSelection(ctx, cards.length) - 1)];
    applyPuritansCardResult(G, card, "give");
};

export const puritansOptions = (G: VQGame): {id: string; label: string}[] => {
    const pending = G.pendingPuritans;
    if (pending === undefined) return [];
    const t = i18n.chain.vq.puritans;
    if (pending.step === "result") return [{id: "give", label: t.give}, {id: "discard", label: t.discard}];
    const hasCard = losableHandCards(G, "england").length > 0;
    return [...(hasCard ? [{id: "draw", label: t.draw}] : []), {id: "unrest", label: t.unrest}];
};

export const choosePuritans = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingPuritans;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== ownerOf(G, pending.responding)) return INVALID_MOVE;
    if (!puritansOptions(G).some((option) => option.id === args.choice)) return INVALID_MOVE;
    if (pending.step === "result") {
        const card = pending.card;
        delete G.pendingPuritans;
        eventsOf(ctx).endStage();
        applyPuritansCardResult(G, card!, args.choice as "give" | "discard");
        return;
    }
    if (args.choice === "unrest") {
        delete G.pendingPuritans;
        eventsOf(ctx).endStage();
        applyPuritansUnrest(G);
        return;
    }
    // "Draw 1 card at random from his hand": take it now, reveal it to the
    // table (the printed text requires the card be shown), and let England
    // decide whether to discard it or give it to the Protestant.
    const cards = losableHandCards(G, "england");
    if (cards.length === 0) return INVALID_MOVE;
    const card = cards[Math.max(0, randomSelection(ctx, cards.length) - 1)];
    pending.card = card;
    pending.step = "result";
    pushLog(G, `Puritans reveal ${cardById(card).name}, drawn from England's hand.`);
};

const resolveNorthwestPassage = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined || G.worldCaptains[target] === undefined) return;
    const expedition = G.worldCaptains[target];
    const captain = seaCaptainById(target);
    if (captain === undefined || !["northAtlantic", "guineaCoast"].includes(expedition.location)) return;
    const first = die(ctx, 6);
    // Card #62 checks the captain's Navigation rating, including modifiers
    // such as Experienced Navigator (#45) and any Navigation penalty.  For
    // the Drake/Hawkins expedition (FAQ #106) use the higher of the two.
    let navigation = expeditionNavigation(G, target, expedition) - (expedition.navigationPenalty ?? 0);
    const companion = expedition.companion;
    const companionCaptain = companion !== undefined ? seaCaptainById(companion) : undefined;
    if (companionCaptain !== undefined && expedition.navigationBonus === undefined && G.veteranPilot === undefined) {
        navigation = Math.max(navigation, companionCaptain.navigation);
    }
    delete expedition.navigationPenalty;
    if (first <= navigation) {
        pushLog(G, `Northwest Passage: ${captain.nameEn} rolls ${first} and remains safe.`);
        return;
    }
    const lostTreasure = expedition.treasureValues?.length ?? 0;
    delete G.worldCaptains[target];
    if (lostTreasure > 0) pushLog(G, `Northwest Passage: ${lostTreasure} treasure(s) are lost with the expedition.`);
    const survivingCaptains = [target, ...(companion !== undefined ? [companion] : [])];
    if (companion !== undefined) {
        // Scenario Book card FAQ #106: the expedition is cancelled and each
        // captain rolls individually to see if he survives.
        for (const id of survivingCaptains) {
            const roll = die(ctx, 6);
            if (roll >= 5) {
                G.powers[expedition.power].seaCaptains = G.powers[expedition.power].seaCaptains.filter((captainId) => captainId !== id);
                if (G.seaCaptainReturn !== undefined) delete G.seaCaptainReturn[id];
                clearVeteranPilotMarker(G, id);
                pushLog(G, `Northwest Passage: ${id} rolls ${roll} and dies.`);
            } else {
                G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [id]: {power: expedition.power, turn: G.year + 1}};
                pushLog(G, `Northwest Passage: ${id} rolls ${roll}; he returns next turn.`);
            }
        }
        return;
    }
    const second = die(ctx, 6);
    if (second >= 5) {
        G.powers[expedition.power].seaCaptains = G.powers[expedition.power].seaCaptains.filter((id) => id !== target);
        clearVeteranPilotMarker(G, target);
        pushLog(G, `Northwest Passage: ${captain.nameEn} rolls ${first} then ${second} and dies.`);
    } else {
        G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [target]: {power: expedition.power, turn: G.year + 1}};
        pushLog(G, `Northwest Passage: ${captain.nameEn} rolls ${first} then ${second}; the expedition ends and he returns next turn.`);
    }
};

const menendezFortressSettlement = (G: VQGame, requested?: string): string | undefined => {
    const eligible = (id: string): boolean => G.worldControls[id] === "spain" && G.worldFortresses?.[id] === undefined;
    if (requested !== undefined) return WORLD_SETTLEMENTS.some((def) => def.id === requested && eligible(requested)) ? requested : undefined;
    return WORLD_SETTLEMENTS.find((def) => eligible(def.id))?.id;
};

const resolveMenendez = (G: VQGame, ctx: Ctx, target?: string): void => {
    const florida = G.worldColonies.florida;
    const fortressTarget = target?.startsWith("fortress:") ? target.slice("fortress:".length) : undefined;
    const wantFortress = target === "fortress" || fortressTarget !== undefined;
    if (wantFortress) {
        const settlement = menendezFortressSettlement(G, target === "fortress" ? undefined : fortressTarget);
        if (settlement === undefined) return;
        G.worldFortresses = {...(G.worldFortresses ?? {}), [settlement]: "spain"};
        const def = WORLD_SETTLEMENTS.find((entry) => entry.id === settlement);
        const zone = def?.seaZone;
        if (zone !== undefined) G.worldPatrols = {...(G.worldPatrols ?? {}), [zone]: (G.worldPatrols?.[zone] ?? 0) + 1};
        pushLog(G, `Menéndez de Avilés fortifies ${def?.nameEn ?? settlement} and adds a patrol.`);
        return;
    }
    if (target === "escort") {
        if ((G.treasureFleetEscorts ?? 0) >= 2) return;
        G.treasureFleetEscorts = (G.treasureFleetEscorts ?? 0) + 1;
        pushLog(G, "Menéndez de Avilés adds a galleon to the Treasure Fleet escorts.");
        return;
    }
    if (florida !== undefined && florida !== "spain") {
        const informant = G.informants.some((info) => info.owner === "spain" && info.target === florida && !info.neutralized);
        const roll = informant ? 6 : die(ctx, 6);
        G.lastRolls = `Menéndez de Avilés: ${roll}${informant ? " (informant)" : ""}`;
        if (roll >= 3) {
            delete G.worldColonies.florida;
            G.worldControls.florida = "spain";
            pushLog(G, `${G.lastRolls} — the Florida colony is removed and Spain takes control.`);
        } else {
            pushLog(G, `${G.lastRolls} — the Florida colony survives.`);
        }
        return;
    }
    if (!wantFortress && (G.treasureFleetEscorts ?? 0) < 2) {
        G.treasureFleetEscorts = (G.treasureFleetEscorts ?? 0) + 1;
        pushLog(G, "Menéndez de Avilés adds a galleon to the Treasure Fleet escorts.");
        return;
    }
    if ((G.treasureFleetEscorts ?? 0) < 2) {
        G.treasureFleetEscorts = (G.treasureFleetEscorts ?? 0) + 1;
        pushLog(G, "Menéndez de Avilés adds a galleon to the Treasure Fleet escorts.");
        return;
    }
    const settlement = menendezFortressSettlement(G);
    if (settlement !== undefined) {
        G.worldFortresses = {...(G.worldFortresses ?? {}), [settlement]: "spain"};
        const def = WORLD_SETTLEMENTS.find((entry) => entry.id === settlement);
        const zone = def?.seaZone;
        if (zone !== undefined) G.worldPatrols = {...(G.worldPatrols ?? {}), [zone]: (G.worldPatrols?.[zone] ?? 0) + 1};
        pushLog(G, `Menéndez de Avilés fortifies ${def?.nameEn ?? settlement} and adds a patrol.`);
    }
};

/** Return every drawn card except the chosen one and shuffle the deck. */
const finishNostradamus = (G: VQGame, ctx: Ctx, p: Power, drawn: string[], keep: string): void => {
    for (const card of drawn) {
        if (card === keep) continue;
        const index = G.powers[p].cards.indexOf(card);
        if (index >= 0) G.powers[p].cards.splice(index, 1);
        G.deck.push(card);
    }
    G.deck = shuffle(ctx, G.deck);
    pushLog(G, `Nostradamus' Prophecies: ${powerLabel(p)} keeps ${cardName(keep)} and returns the rest.`);
};

const resolveNostradamus = (G: VQGame, ctx: Ctx, p: Power): void => {
    const drawn = drawCards(G, ctx, p, p === "france" ? 8 : 4);
    if (drawn.length === 0) return;
    const owner = ownerOf(G, p);
    if (owner !== undefined) {
        G.pendingNostradamus = {power: p, drawn};
        if (ctx.events?.setActivePlayers !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[owner]: "nostradamusChoice"}});
        }
        return;
    }
    const best = drawn.slice().sort((a, b) => (cardById(b).cp ?? 0) - (cardById(a).cp ?? 0))[0];
    finishNostradamus(G, ctx, p, drawn, best);
};

/** #63: the executing player chooses which of the drawn cards to keep. */
export const chooseNostradamusKeep = (G: VQGame, ctx: Ctx, args: {cardId?: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseNostradamusKeep", args) !== undefined) return INVALID_MOVE;
    const pending = G.pendingNostradamus;
    if (pending === undefined || ownerOf(G, pending.power) !== ctx.playerID) return INVALID_MOVE;
    if (args.cardId === undefined || !pending.drawn.includes(args.cardId)) return INVALID_MOVE;
    delete G.pendingNostradamus;
    eventsOf(ctx).endStage();
    finishNostradamus(G, ctx, pending.power, pending.drawn, args.cardId);
};

const resolveJohnKnox = (G: VQGame, p: Power, target?: string): void => {
    const chosen = target !== undefined ? SPACE_BY_ID[target] : undefined;
    if (chosen !== undefined && chosen.area === "scotland") {
        // Rule 18.1: keep at least one Catholic space in Scotland.  The chosen
        // spared space is left alone; another Catholic space stays if needed.
        let catholics = SPACES.filter((def) => def.area === "scotland" && G.spaces[def.id].religion === "catholic").length;
        for (const space of SPACES.filter((def) => def.area === "scotland" && def.id !== chosen.id)) {
            if (G.spaces[space.id].religion !== "catholic") continue;
            if (catholics <= 1) break;
            G.spaces[space.id].religion = "protestant";
            catholics -= 1;
        }
        pushLog(G, `John Knox converts Scotland, sparing ${chosen.name}.`);
        return;
    }
    if (p === "england" || p === "protestant") {
        awardMinorInfluence(G, p, "scotland", 4);
        pushLog(G, `John Knox adds 4 ${powerLabel(p)} influence in Scotland.`);
    }
};

const resolveRudolfII = (G: VQGame, ctx: Ctx): void => {
    G.powers.hre.ruler = "rudolfII";
    G.powers.hre.rulerAdmin = 1;
    G.powers.hre.rulerCardBonus = 1;
    G.hreCapital = "prague";
    if (ctx.numPlayers <= 5 && G.majorInfluence) resolveMajorDiplomacy(G, ctx, "hre");
    pushLog(G, "Rudolf II becomes Holy Roman Emperor; the capital moves to Prague.");
};

/**
 * #77 Portuguese Raid: "This card may not be used to remove colonies of
 * Portugal and its allies, or Spanish colonies."  Spanish colonies were already
 * excluded; Portuguese ones and those of Portugal's allies were not.
 */
const portugueseRaidForbiddenOwner = (G: VQGame, owner: Controller | undefined): boolean => {
    if (owner === undefined) return false;
    if (owner === "spain" || owner === "portugal") return true;
    return isPower(owner) && G.powers[owner].alliedMinors.includes("portugal");
};

const resolvePortugueseRaid = (G: VQGame, p: Power, ctx: Ctx, target?: string): void => {
    const targetDef = target !== undefined ? WORLD_SETTLEMENT_BY_ID[target] : undefined;
    const targetValid = target !== undefined && G.worldColonies[target] !== undefined && targetDef !== undefined &&
        ["southAtlantic", "indianOcean", "southPacific"].includes(targetDef.seaZone ?? "") &&
        !portugueseRaidForbiddenOwner(G, G.worldColonies[target]);
    const colony = targetValid ? [target, G.worldColonies[target]] as [string, Power] : Object.entries(G.worldColonies).find(([settlement, owner]) => {
        const def = WORLD_SETTLEMENT_BY_ID[settlement];
        return def !== undefined && ["southAtlantic", "indianOcean", "southPacific"].includes(def.seaZone ?? "") &&
            !portugueseRaidForbiddenOwner(G, owner);
    });
    if (colony === undefined) {
        pushLog(G, "Portuguese Raid: no eligible colony is present.");
        return;
    }
    const [settlement, owner] = colony;
    delete G.worldColonies[settlement];
    if (owner !== undefined && G.worldControls[settlement] === owner) delete G.worldControls[settlement];
    if (G.spaces.lisbon?.control === p) addTreasure(G, ctx, p, 1);
    pushLog(G, `Portuguese Raid removes the colony at ${settlement}${G.spaces.lisbon.control === p ? " and draws a treasure" : ""}.`);
};

const resolveLostColony = (G: VQGame, ctx: Ctx, target?: string): void => {
    const targetDef = target !== undefined ? WORLD_SETTLEMENT_BY_ID[target] : undefined;
    const targetValid = target !== undefined && G.worldColonies[target] !== undefined && targetDef !== undefined &&
        (targetDef.region === "atlanticCoast" || targetDef.region === "northAmerica");
    const colony = targetValid ? [target, G.worldColonies[target]] as [string, Power] : Object.entries(G.worldColonies).find(([settlement]) => {
        const def = WORLD_SETTLEMENT_BY_ID[settlement];
        return def !== undefined && (def.region === "atlanticCoast" || def.region === "northAmerica");
    });
    if (colony === undefined) {
        pushLog(G, "Lost Colony: no Atlantic-coast colony is present.");
        return;
    }
    const [settlement, power] = colony;
    if (power === undefined) return;
    const roll = die(ctx, 6);
    G.lastRolls = `Lost Colony (${settlement}): ${roll}`;
    if (roll >= 5) {
        pushLog(G, `${G.lastRolls} — the colony survives.`);
        return;
    }
    delete G.worldColonies[settlement];
    if (G.worldControls[settlement] === power) delete G.worldControls[settlement];
    pushLog(G, `${G.lastRolls} — the colony is destroyed.`);
};

const resolveIndex = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target !== undefined) {
        const entry = G.pendingPatronage.find((candidate) => candidate.patronId === target);
        if (entry !== undefined) {
            G.pendingPatronage = G.pendingPatronage.filter((candidate) => candidate !== entry);
            G.patronsAvailable = G.patronsAvailable.filter((id) => id !== target);
            G.patronReturn = {...(G.patronReturn ?? {}), [target]: G.year + 1};
            pushLog(G, `Index of Prohibited Books cancels ${patronById(G, target)?.name ?? target}'s work.`);
            return;
        }
    }
    // Printed text: a total of 6 Catholic attempts across France, the
    // Netherlands and Scotland, with the first die counting as a 6.
    resolveConversions(G, ctx, "spain", "catholic", ["france", "netherlands", "scotland"], 6, true);
};

const availableHrePatrons = (G: VQGame): string[] =>
    G.patronsAvailable.filter((id) => {
        const patron = patronById(G, id);
        return patron !== undefined && patron.region === "hre" && patron.rating !== null &&
            !POWERS.some((power) => G.powers[power].patrons.includes(id));
    });

const resolvePatronOfArts = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined) {
        const hrePatrons = availableHrePatrons(G);
        target = hrePatrons.length > 0
            ? hrePatrons[Math.min(hrePatrons.length - 1, Math.max(0, randomSelection(ctx, hrePatrons.length) - 1))]
            : G.patronsAvailable.map((id) => patronById(G, id)).find((patron) => patron?.region === "hre" && patron.rating !== null)?.id;
    }
    if (target === undefined) return;
    const [targetPower, chosen] = target.split(":");
    if (isPower(targetPower) && targetPower !== "hre") {
        if (ownerOf(G, targetPower) === undefined) return;
        drawCards(G, ctx, "hre", 2);
        const candidates = G.powers.hre.cards.filter((id) => cardById(id).kind !== "home" && cardById(id).officialKind !== "mandatory");
        if (candidates.length === 0) {
            pushLog(G, "Patron of Arts finds no card to give.");
            return;
        }
        const card = chosen !== undefined && candidates.includes(chosen)
            ? chosen
            : candidates[Math.min(candidates.length - 1, Math.max(0, randomSelection(ctx, candidates.length) - 1))];
        G.powers.hre.cards = G.powers.hre.cards.filter((id) => id !== card);
        G.powers[targetPower].cards.push(card);
        pushLog(G, `Patron of Arts draws two cards and gives a card to ${powerLabel(targetPower)}.`);
        return;
    }
    let patron = patronById(G, target);
    // The HRE patron is selected at random, never designated by the player.
    if (patron?.region === "hre") {
        const hrePatrons = availableHrePatrons(G);
        patron = hrePatrons.length > 0
            ? patronById(G, hrePatrons[Math.min(hrePatrons.length - 1, Math.max(0, randomSelection(ctx, hrePatrons.length) - 1))])
            : undefined;
    }
    if (patron !== undefined && (patron.region === "italy" || patron.region === "hre") && patron.rating !== null &&
        !POWERS.some((power) => G.powers[power].patrons.includes(patron.id))) {
        const key = `hre:${patron.kind}`;
        if (G.patronizedThisTurn.includes(key)) return;
        G.pendingPatronage.push({power: "hre", patronId: patron.id, cp: 3});
        G.patronizedThisTurn.push(key);
        if (rudolfIsHreRuler(G)) G.pragueCulturalCenter = patron.id;
        drawCards(G, ctx, "hre", 1);
        pushLog(G, `Patron of Arts sponsors ${patron.name} for the Holy Roman Empire.`);
    }
};

const resolveItalianExpert = (G: VQGame, p: Power, target?: string): void => {
    if (target === undefined) return;
    const patron = patronById(G, target);
    if (patron === undefined || patron.region !== "italy" || patron.rating === null ||
        POWERS.some((power) => G.powers[power].patrons.includes(patron.id))) return;
    const key = `${p}:${patron.kind}`;
    if (G.patronizedThisTurn.includes(key)) return;
    G.pendingPatronage.push({power: p, patronId: patron.id, cp: 3});
    G.patronizedThisTurn.push(key);
    pushLog(G, `Italian Expert sponsors ${patron.name} for ${powerLabel(p)}.`);
};

const resolveSack = (G: VQGame, ctx: Ctx, attacker: Power, target?: string): void => {
    if (target === undefined || G.spaces[target] === undefined || G.spaces[target].control !== attacker) return;
    // Sack! requires a recent capture this impulse by the playing power.
    if (G.lastCapture === undefined || G.lastCapture.impulse !== G.impulse || G.lastCapture.attacker !== attacker ||
        G.lastCapture.space !== target || !isFortifiedSpace(G, target)) return;
    const defenders = new Set<Power>();
    for (const neighbor of landNeighbors(target)) {
        const state = G.spaces[neighbor.id];
        if (!state.fortress || friendlyControlled(G, attacker, neighbor.id)) continue;
        const controllers = new Set<Power>();
        for (const owner of [...Object.keys(state.land), ...Object.keys(state.naval)] as Controller[]) {
            if (isPower(owner) && !friendlyController(G, attacker, owner)) controllers.add(owner);
        }
        for (const leaderId of state.leaders) {
            const owner = LEADER_BY_ID[leaderId]?.power;
            if (owner !== undefined && !friendlyController(G, attacker, owner)) controllers.add(owner);
        }
        if (controllers.size === 0 && isPower(state.control) && !friendlyController(G, attacker, state.control)) {
            controllers.add(state.control);
        }
        if (controllers.size === 0) continue;
        for (const controller of controllers) defenders.add(controller);
        const defendersUnits = totalLand(G, neighbor.id, [...controllers]);
        const roll = die(ctx, 6);
        pushLog(G, `Sack! roll at ${SPACE_BY_ID[neighbor.id].name}: ${roll} vs ${defendersUnits} defender(s).`);
        if (roll <= defendersUnits) continue;
        // Printed FAQ: defending units are withdrawn, not eliminated or captured.
        displaceNonFriendlyUnits(G, attacker, [neighbor.id]);
        delete state.siege;
        state.control = attacker;
        pushLog(G, `${SPACE_BY_ID[neighbor.id].name} surrenders to ${powerLabel(attacker)}.`);
    }
    // "Finally, the defender gains a +1 Card marker."  A space can be defended
    // by more than one major power, so every defending power is compensated.
    for (const defender of defenders) {
        G.powers[defender].marriageCardModifier = (G.powers[defender].marriageCardModifier ?? 0) + 1;
    }
};

const resolveSpanishFury = (G: VQGame, ctx: Ctx, attacker: Power, target?: string): void => {
    if (target === undefined || !isPower(target)) return;
    // Printed text: "Use after an assault captures a key."  `lastCapture` is
    // set by the assault that took the space, so the card belongs to that
    // capturing power — not to Spain.  Played by anyone else it has no effect.
    const capture = G.lastCapture;
    if (capture === undefined || capture.impulse !== G.impulse || !KEY_SPACES.includes(capture.space) ||
        capture.attacker !== attacker) return;
    const defenders = capture.defenders ?? [];
    if (!defenders.includes(target) || target === attacker) return;
    const cards = losableHandCards(G, target);
    if (cards.length === 0) {
        pushLog(G, "Spanish Fury: the defender has no cards to seize.");
        return;
    }
    const card = cards[Math.min(cards.length - 1, Math.max(0, randomSelection(ctx, cards.length) - 1))];
    G.powers[target].cards = G.powers[target].cards.filter((id) => id !== card);
    G.powers[attacker].cards.push(card);
    drawCards(G, ctx, attacker, 1);
    G.powers[target].marriageCardModifier = (G.powers[target].marriageCardModifier ?? 0) + 1;
    pushLog(G, `Spanish Fury seizes a card from ${powerLabel(target)}; ${powerLabel(attacker)} draws a card and the defender gains +1 Card.`);
};

const resolveScurvy = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (G.pendingNavigation !== undefined) {
        // While the response window is open the only legal Scurvy play is the
        // holder's option 1 response for the pending expedition.  Never start
        // a second navigation check while the first one is still unresolved.
        if (target === undefined || target === "penalty" || target === "navigation" || target === "scurvy" ||
            target === G.pendingNavigation.captain) {
            eventsOf(ctx).endStage();
            resolvePendingNavigation(G, ctx, true);
        }
        return;
    }
    if (target === undefined || G.worldCaptains[target] === undefined) return;
    // Printed text option 2: force an expedition (possibly your own) to make
    // a voyage check.
    navigationCheck(G, ctx, target);
};

const resolveStorms = (G: VQGame, ctx: Ctx, target?: string): void => {
    if (target === undefined || G.worldCaptains[target] === undefined) return;
    navigationCheck(G, ctx, target);
};

/** Apply #74's FAQ outcome once Scotland's status check has a winner. */
const applyScottishLordsRebelOutcome = (G: VQGame, winner: Power | undefined): void => {
    const scottishSpaces = SPACES.filter((space) => space.area === "scotland");
    if (winner !== undefined) {
        // FAQ #74: every Scottish space comes under the winner's control,
        // and only units friendly to that power remain there.
        for (const space of scottishSpaces) G.spaces[space.id].control = winner;
        displaceNonFriendlyUnits(G, winner, scottishSpaces.map((space) => space.id));
    } else {
        // FAQ #74 steps 2-3 presuppose a winner.  If nobody can win the
        // check (all competing powers are blocked/ineligible), no power
        // gains control and no units are displaced.
        pushLog(G, "Scottish Lords Rebel: no power wins the Scottish diplomacy check; Scottish control is unchanged and no units are displaced.");
    }
    // FAQ #74 step 4 is unconditional: remove all Scottish land units from
    // the map, then replace them with the two regulars at Edinburgh.
    for (const space of SPACES) delete G.spaces[space.id].land.scotland;
    addLandFromPool(G, "edinburgh", "scotland", "regular", 2);
    // Rules 23.3 / card #74: Scottish Lords Rebel moves Mary to "Captured
    // in England" only when the check makes Scotland an English or
    // Protestant ally and she is still alive in Scotland.  Every other
    // result (a French alliance, or no winner at all) leaves her status
    // untouched — there is no separate "exiled" state.
    const mary = espionageState(G);
    const englishOrProtestantAlly = winner !== undefined &&
        (winner === "england" || winner === "protestant") &&
        G.powers[winner].alliedMinors.includes("scotland");
    if (englishOrProtestantAlly && mary.mary === "scotland") {
        mary.mary = "captured";
        const royal = G.royals.find((r) => r.id === "maryScots");
        if (royal !== undefined) royal.status = "captured";
    }
};

const resolveMaryQueenOfScots = (G: VQGame, ctx: Ctx): void => {
    const mary = G.royals.find((royal) => royal.id === "maryScots");
    const alive = G.espionage?.mary !== "dead" && mary?.alive !== false;
    if (!alive) {
        removeCardFromGame(G, "vq-089");
        pushLog(G, "Mary Queen of Scots is dead; the card is removed after play.");
        return;
    }
    awardMinorInfluence(G, "france", "scotland", 3);
    pushLog(G, "Mary Queen of Scots adds 3 French influence in Scotland.");
    if (!offerBorderReivers(G, ctx, true)) resolveMinorDiplomacy(G, ctx, "scotland");
};

const resolveExperiencedNavigator = (G: VQGame, target?: string): void => {
    if (target === undefined || G.worldCaptains[target] === undefined) return;
    const captain = seaCaptainById(target);
    if (captain === undefined) return;
    // Scenario Book card FAQ #43: the marker is unique.
    const holder = veteranPilotHolder(G);
    if (holder !== undefined && holder !== target) {
        pushLog(G, "Experienced Navigator: the Veteran Pilot marker is already in play.");
        return;
    }
    G.veteranPilot = target;
    const navigation = veteranPilotNavigation(target) ?? Math.min(3, captain.navigation + 1);
    G.worldCaptains[target].navigationBonus = navigation;
    pushLog(G, `${captain.nameEn} becomes an Experienced Navigator (Navigation ${navigation}).`);
};

const gouvernanteEligibleSpaces = (G: VQGame): string[] =>
    SPACES.filter((space) => space.area === "france" &&
        (G.spaces[space.id].control === "protestant" || G.spaces[space.id].religion === "protestant"))
        .map((space) => space.id);

const applyGouvernanteConversion = (G: VQGame, spaceIds: string[]): void => {
    const eligible = new Set(gouvernanteEligibleSpaces(G));
    const targets = spaceIds.filter((id) => eligible.has(id));
    let protestantReligionSpaces = SPACES.filter((space) => space.area === "france" && G.spaces[space.id].religion === "protestant").length;
    for (const id of targets) {
        if (G.spaces[id].control === "protestant") G.spaces[id].control = "france";
        // Rule 18.1 core presence: the final Protestant religious space in
        // France may not be flipped.  Scenario Book card FAQ #33: drop the
        // religious flip in that case but retain the political flip.
        if (G.spaces[id].religion === "protestant" && protestantReligionSpaces > 1) {
            G.spaces[id].religion = "catholic";
            protestantReligionSpaces -= 1;
        }
    }
    G.protestantRebellionBlockedTurn = G.year;
    pushLog(G, `Gouvernante de France converts ${targets.length} French space(s); Protestant rebellions are blocked this turn.`);
};

/**
 * #33 Gouvernante de France has two conditional uses: a French royal betrothal
 * (Wedding Festivities, optionally recovering Grand Tour) and converting France
 * while it is at war with the Protestant with a hand of three or fewer cards.
 * With neither available the Home card may not be played, so the drawer can
 * disable the button instead of offering a play the engine rejects.
 */
export const canPlayGouvernanteDeFrance = (G: VQGame, target?: string): boolean => {
    const hasFrenchBetrothal = G.betrothals.some((betrothal) => {
        const male = G.royals.find((royal) => royal.id === betrothal.male);
        const female = G.royals.find((royal) => royal.id === betrothal.female);
        return male?.power === "france" || female?.power === "france";
    });
    // The drawer sees the card before it leaves the hand, so the printed
    // "3 or fewer including this card" is 4 before removal (the resolver checks
    // 2 after removal).
    const conversionAvailable = atWar(G, "france", "protestant") && G.powers.france.cards.length <= 3;
    if (target === undefined || target === "convert" || target.startsWith("convert:")) {
        if (conversionAvailable) return true;
    }
    if (target === "festivity" || target === undefined || target === "retrieve" || target.startsWith("retrieve:")) {
        if (hasFrenchBetrothal) return true;
    }
    return false;
};

const resolveGouvernanteDeFrance = (G: VQGame, ctx: Ctx, target?: string): void => {
    const conversionAvailable = atWar(G, "france", "protestant") && G.powers.france.cards.length <= 2;
    const betrothal = G.betrothals.find((b) => {
        const male = G.royals.find((royal) => royal.id === b.male);
        const female = G.royals.find((royal) => royal.id === b.female);
        return male?.power === "france" || female?.power === "france";
    });
    const conversionBranch = target === "convert" || target?.startsWith("convert:");
    const festivityBranch = target === "festivity" || target === "retrieve" || target?.startsWith("retrieve:");
    const convert = (): void => {
        const result = die(ctx, 6) + 2;
        const eligible = gouvernanteEligibleSpaces(G);
        const preferred = target?.startsWith("convert:")
            ? target.slice("convert:".length).split(/[:|,]/).filter((id) => eligible.includes(id))
            : [];
        if (preferred.length > 0) {
            applyGouvernanteConversion(G, [...new Set(preferred)].slice(0, result));
            return;
        }
        const needed = Math.min(result, eligible.length);
        if (needed === 0) {
            G.protestantRebellionBlockedTurn = G.year;
            pushLog(G, "Gouvernante de France has no eligible French space to convert; Protestant rebellions are blocked this turn.");
            return;
        }
        const chooser = "protestant" as Power;
        const chooserOwner = ownerOf(G, chooser);
        if (chooserOwner !== undefined) {
            G.pendingGouvernante = {result, eligible, chooser, playedBy: "france"};
            eventsOf(ctx).setActivePlayers({value: {[chooserOwner]: "gouvernanteChoice"}});
            pushLog(G, `Gouvernante de France rolled ${result}; the Protestant chooses ${needed} French space(s) to convert.`);
            return;
        }
        applyGouvernanteConversion(G, eligible.slice(0, needed));
    };
    const festivity = (): void => {
        if (betrothal === undefined) {
            pushLog(G, "Gouvernante de France: no French betrothal is available.");
            return;
        }
        G.marriageFestivities = "france";
        // Rule 6.2: the retrieval may not return a card France played this turn.
        const retrievable = G.discard.includes("vq-053") && !(G.playedThisTurn?.france ?? []).includes("vq-053");
        const retrieveSpec = target?.startsWith("retrieve:") ? target.slice("retrieve:".length) : undefined;
        const isRetrieve = target === "retrieve" || retrieveSpec !== undefined;
        let playImmediately = false;
        let grandTourTarget: string | undefined;
        if (retrieveSpec !== undefined) {
            if (retrieveSpec === "play" || retrieveSpec.startsWith("play:")) {
                playImmediately = true;
                grandTourTarget = retrieveSpec === "play" ? undefined : retrieveSpec.slice("play:".length);
            } else if (retrieveSpec === "vq-053:play" || retrieveSpec.startsWith("vq-053:play:")) {
                playImmediately = true;
                grandTourTarget = retrieveSpec === "vq-053:play" ? undefined
                    : retrieveSpec.slice("vq-053:play:".length);
            }
        }
        if (isRetrieve && retrievable) {
            const index = G.discard.indexOf("vq-053");
            G.discard.splice(index, 1);
            G.powers.france.cards.push("vq-053");
            pushLog(G, "Gouvernante de France retrieves Grand Tour from the discard pile.");
            if (playImmediately) {
                const wasCardPlayed = G.powers.france.cardPlayed;
                G.powers.france.cardPlayed = false;
                const played = playCard(G, ctx, {cardId: "vq-053", asEvent: true,
                    ...(grandTourTarget !== undefined && grandTourTarget !== "" ? {target: grandTourTarget} : {})});
                if (played === INVALID_MOVE) {
                    removeCardFromHand(G, "france", "vq-053");
                    G.discard.splice(Math.min(index, G.discard.length), 0, "vq-053");
                    G.powers.france.cardPlayed = wasCardPlayed;
                    pushLog(G, "Gouvernante de France cannot play Grand Tour now; it remains in the discard pile.");
                }
            }
        } else {
            drawCards(G, ctx, "france", 1);
            pushLog(G, "Gouvernante de France places +2 Wedding Festivities on a French marriage and draws a card.");
        }
    };
    // Explicit branch ids let the drawer pick the legal option even when both
    // printed conditions happen to be true; legacy calls keep the old priority.
    if (conversionBranch) {
        if (conversionAvailable) convert();
        return;
    }
    if (festivityBranch) {
        festivity();
        return;
    }
    if (conversionAvailable) {
        convert();
        return;
    }
    festivity();
};

const resolveEnterpriseOfEngland = (G: VQGame): void => {
    const english = SPACES.filter((space) => space.area === "england");
    const jesuits = (G.espionage?.jesuits ?? []).filter((space) => english.some((def) => def.id === space)).length;
    // Scenario Book FAQ: ignore Unrest entirely for these counts.  Unrest in a
    // space does not remove it from the Catholic or Spanish-controlled totals.
    const catholic = english.filter((space) => G.spaces[space.id].religion === "catholic").length;
    const spanishControl = english.filter((space) => G.spaces[space.id].control === "spain").length;
    const spanishRegulars = english.reduce((total, space) => total + (G.spaces[space.id].land.spain?.regular ?? 0), 0);
    const total = jesuits + catholic + spanishControl + spanishRegulars;
    pushLog(G, `Enterprise of England: ${jesuits} Jesuit(s), ${catholic} Catholic, ${spanishControl} Spanish-controlled, ${spanishRegulars} Spanish regulars = ${total}.`);
    if (total <= 2) {
        addVp(G, "england", 1);
        addVp(G, "spain", -1);
    } else if (total <= 4) {
        addVp(G, "england", 1);
    } else if (total <= 6) {
        // No award.
    } else if (total <= 10) {
        addVp(G, "spain", 1);
    } else if (total <= 15) {
        addVp(G, "spain", 2);
        addVp(G, "england", -1);
    } else {
        addVp(G, "spain", 3);
        addVp(G, "england", -2);
    }
};

const resolveSpanishArmada = (G: VQGame, p: Power, target?: string): void => {
    // Printed card: "If Elizabeth I is excommunicated, both of the above
    // options gain 1 additional CP."  The extra CP is part of the event, so it
    // is added on top of the 5/7 CP either branch grants.
    const excommunicatedBonus = G.elizabethExcommunicated === true ? 1 : 0;
    if (G.armada === undefined) {
        const requested = target?.startsWith("deploy:") ? target.slice("deploy:".length) : undefined;
        const ports = ["seville", "corunna", "lisbon"];
        const port = ports.find((id) => id === requested && G.spaces[id].control === p && !G.spaces[id].unrest && G.spaces[id].siege === undefined) ??
            ports.find((id) => G.spaces[id].control === p && !G.spaces[id].unrest && G.spaces[id].siege === undefined);
        if (port === undefined) {
            pushLog(G, "Spain has no legal port for the Armada.");
            return;
        }
        G.armada = {strength: 2, location: port};
        delete G.armadaReturn;
        G.powers[p].cp += 5 + excommunicatedBonus;
        pushLog(G, `The Spanish Armada is placed in ${SPACE_BY_ID[port].name}; Spain gains ${5 + excommunicatedBonus} CP.`);
    } else {
        G.powers[p].cp += 7 + excommunicatedBonus;
        pushLog(G, `Spain gains ${7 + excommunicatedBonus} CP for the Armada.`);
    }
};

type ArmadaMoveArgs = {units?: Partial<LandStack>; leaders?: string[]};

const armadaSpainLeaders = (G: VQGame, space: string): string[] =>
    G.spaces[space].leaders.filter((id) => LEADER_BY_ID[id]?.power === "spain" && leaderIsArmy(id));

const requestedArmadaLeaders = (
    requested: string[] | undefined, available: string[], auto: boolean,
): string[] | undefined => {
    if (requested === undefined) return auto ? [...available] : [];
    if (new Set(requested).size !== requested.length || requested.some((id) => !available.includes(id))) return undefined;
    return [...requested];
};

const armadaTakeLand = (available: LandStack, cap: number): LandStack => {
    const taken: LandStack = {regular: 0, merc: 0, cav: 0};
    let room = cap;
    for (const kind of ["regular", "merc", "cav"] as const) {
        const take = Math.min(room, available[kind]);
        taken[kind] = take;
        room -= take;
    }
    return taken;
};

const requestedArmadaLand = (
    requested: Partial<LandStack> | undefined, available: LandStack, cap: number,
): LandStack | undefined => {
    if (requested === undefined) return {regular: 0, merc: 0, cav: 0};
    const wanted: LandStack = {
        regular: requested.regular ?? 0,
        merc: requested.merc ?? 0,
        cav: requested.cav ?? 0,
    };
    if (Object.values(wanted).some((count) => !Number.isInteger(count) || count < 0)) return undefined;
    if (landCount(wanted) > cap) return undefined;
    if (wanted.regular > available.regular || wanted.merc > available.merc || wanted.cav > available.cav) return undefined;
    return wanted;
};

export const armadaTransport = (G: VQGame, ctx: Ctx, args: {port: string; direction: "load" | "unload"} & ArmadaMoveArgs): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain" || G.armada === undefined || !isSeaZone(G.armada.location) ||
        !navalAdjacent(G.armada.location, args.port) || !friendlyControlled(G, "spain", args.port) ||
        G.powers.spain.cp < 1) return INVALID_MOVE;
    const port = G.spaces[args.port];
    if (port === undefined) return INVALID_MOVE;
    const auto = args.units === undefined && args.leaders === undefined;
    const armadaLand = G.armada.land ?? {regular: 0, merc: 0, cav: 0};
    if (args.direction === "load") {
        const source = port.land.spain ?? {regular: 0, merc: 0, cav: 0};
        const leaders = requestedArmadaLeaders(args.leaders, armadaSpainLeaders(G, args.port), auto);
        if (leaders === undefined) return INVALID_MOVE;
        const free = G.armada.strength - landCount(armadaLand);
        const cap = Math.min(free, leaders.length > 0 ? G.armada.strength : 5);
        const loaded = args.units === undefined
            ? (auto ? armadaTakeLand(source, cap) : {regular: 0, merc: 0, cav: 0})
            : requestedArmadaLand(args.units, source, cap);
        if (loaded === undefined || (landCount(loaded) === 0 && leaders.length === 0)) return INVALID_MOVE;
        if (landCount(loaded) > 0) {
            const target = G.armada.land ??= {regular: 0, merc: 0, cav: 0};
            moveLandWithWalloons(source, target, loaded, {
                sourceController: "spain", sourceLocation: args.port, targetController: "spain", targetLocation: "armada",
            });
            if (landCount(source) === 0) delete port.land.spain;
        }
        if (leaders.length > 0) moveLeaders(G, args.port, "armada", leaders);
    } else {
        const leaders = requestedArmadaLeaders(args.leaders, G.armada.leaders ?? [], auto);
        if (leaders === undefined) return INVALID_MOVE;
        const cap = leaders.length > 0 ? G.armada.strength : 5;
        const unloaded = args.units === undefined
            ? (auto ? armadaTakeLand(armadaLand, cap) : {regular: 0, merc: 0, cav: 0})
            : requestedArmadaLand(args.units, armadaLand, cap);
        if (unloaded === undefined || (landCount(unloaded) === 0 && leaders.length === 0)) return INVALID_MOVE;
        if (landCount(unloaded) > 0) {
            const target = port.land.spain ?? {regular: 0, merc: 0, cav: 0};
            addLandStackCounts(target, unloaded, {controller: "spain", sourceLocation: "armada", targetLocation: args.port});
            port.land.spain = target;
            for (const kind of ["regular", "merc", "cav"] as const) armadaLand[kind] -= unloaded[kind];
            if (landCount(armadaLand) === 0) delete G.armada.land;
            else G.armada.land = armadaLand;
        }
        if (leaders.length > 0) moveLeaders(G, "armada", args.port, leaders);
        if (landCount(unloaded) > 0) triggerSpanishEntryWar(G, "spain", args.port, ctx);
    }
    if (!spend(G, "spain", 1, "armadaTransport")) return INVALID_MOVE;
    pushLog(G, `Spain uses Armada naval transport at ${SPACE_BY_ID[args.port].name}.`);
};

export const loadArmada = (G: VQGame, ctx: Ctx, args?: ArmadaMoveArgs): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain" || G.armada === undefined) return INVALID_MOVE;
    const port = G.spaces[G.armada.location];
    if (port === undefined || G.armada.location === "englishChannel" || !isPort(G.armada.location)) return INVALID_MOVE;
    const stack = port.land.spain ?? {regular: 0, merc: 0, cav: 0};
    const auto = args === undefined || (args.units === undefined && args.leaders === undefined);
    const available = armadaSpainLeaders(G, G.armada.location);
    const leaders = requestedArmadaLeaders(args?.leaders, available, auto);
    if (leaders === undefined) return INVALID_MOVE;
    const free = G.armada.strength - landCount(G.armada.land ?? {regular: 0, merc: 0, cav: 0});
    const loaded = args?.units === undefined
        ? (auto ? armadaTakeLand(stack, free) : {regular: 0, merc: 0, cav: 0})
        : requestedArmadaLand(args.units, stack, free);
    if (loaded === undefined || (landCount(loaded) === 0 && leaders.length === 0)) return INVALID_MOVE;
    if (landCount(loaded) > 0) {
        const target = G.armada.land ??= {regular: 0, merc: 0, cav: 0};
        moveLandWithWalloons(stack, target, loaded, {
            sourceController: "spain", sourceLocation: G.armada.location, targetController: "spain", targetLocation: "armada",
        });
        if (landCount(stack) === 0) delete port.land.spain;
    }
    if (leaders.length > 0) moveLeaders(G, G.armada.location, "armada", leaders);
    pushLog(G, `Spain loads ${landCount(loaded)} land unit(s) and ${leaders.length} leader(s) onto the Armada.`);
};

export const unloadArmada = (G: VQGame, ctx: Ctx, args?: ArmadaMoveArgs): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain" || G.armada === undefined ||
        (G.armada.land === undefined && (G.armada.leaders ?? []).length === 0)) return INVALID_MOVE;
    const port = G.spaces[G.armada.location];
    if (port === undefined || !isPort(G.armada.location)) return INVALID_MOVE;
    const armadaLand = G.armada.land ?? {regular: 0, merc: 0, cav: 0};
    const auto = args === undefined || (args.units === undefined && args.leaders === undefined);
    const leaders = requestedArmadaLeaders(args?.leaders, G.armada.leaders ?? [], auto);
    if (leaders === undefined) return INVALID_MOVE;
    const unloaded = args?.units === undefined
        ? (auto ? {regular: armadaLand.regular, merc: armadaLand.merc, cav: armadaLand.cav} : {regular: 0, merc: 0, cav: 0})
        : requestedArmadaLand(args.units, armadaLand, landCount(armadaLand));
    if (unloaded === undefined || (landCount(unloaded) === 0 && leaders.length === 0)) return INVALID_MOVE;
    if (landCount(unloaded) > 0) {
        const stack = port.land.spain ?? {regular: 0, merc: 0, cav: 0};
        addLandStackCounts(stack, unloaded, {controller: "spain", sourceLocation: "armada", targetLocation: G.armada.location});
        port.land.spain = stack;
        for (const kind of ["regular", "merc", "cav"] as const) armadaLand[kind] -= unloaded[kind];
        if (landCount(armadaLand) === 0) delete G.armada.land;
        else G.armada.land = armadaLand;
    }
    if (leaders.length > 0) moveLeaders(G, "armada", G.armada.location, leaders);
    pushLog(G, `Spain unloads ${landCount(unloaded)} land unit(s) and ${leaders.length} leader(s) from the Armada.`);
};

export const upgradeArmada = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain" || G.armada === undefined || G.armada.strength >= 8 ||
        !["seville", "corunna", "lisbon"].includes(G.armada.location) || G.powers.spain.cp < 3) return INVALID_MOVE;
    if (!spend(G, "spain", 3, "upgradeArmada")) return INVALID_MOVE;
    G.armada.strength = (G.armada.strength + 2) as 2 | 4 | 6 | 8;
    pushLog(G, `Spain upgrades the Armada to strength ${G.armada.strength}.`);
};

const resolvePlayedCardEvent = (G: VQGame, ctx: Ctx, p: Power, cardId: string, target?: string): void => {
    const def = cardById(cardId);
    const handler = def.officialEffect?.kind === "manual" ? def.officialEffect.handler : "";
    const beneficiary = foreignWarPower(handler);
    if (cardId === "vq-021") {
        resolveForeignVolunteers(G, p, target);
    } else if (cardId === "vq-026") {
        resolveSmallAid(G, target);
    } else if (cardId === "vq-055" && (target === "france" || target === "netherlands")) {
        resolveConversions(G, ctx, p, "protestant", target, 7, true, 0, {fivesAsSix: true}, true);
    } else if (cardId === "vq-070") {
        // Printed text: "any two religious struggle areas" with a total of
        // eight conversion attempts.  Rules 18.5: the attempts are one batch,
        // not two four-die batches, so only one Unrest marker can be taken.
        const areas = tridentineAreaPair(target) ?? (["england", "scotland"] as ReligionArea[]);
        resolveConversions(G, ctx, p, "catholic", areas, 8, true);
    } else if (cardId === "vq-108") {
        // Printed text: Spain makes a total of 6 Catholic conversion attempts
        // split freely between England and Scotland, with the first die
        // counting as a 6.  The attempts belong to Spain even when another
        // power plays the card, so Spain (not the card player) allocates them.
        resolveConversions(G, ctx, "spain", "catholic", ["england", "scotland"], 6, true);
    } else if (isGrandVizier(def)) {
        beginGrandVizierEvent(G, ctx, cardId, target);
    } else if (G.scenario === "tutorial") {
        beginTutorialEvent(G, ctx, p, cardId, true, target);
    } else if (isEspionageEvent(handler)) {
        beginEspionageEvent(G, ctx, p, handler, target);
    } else if (beneficiary !== undefined) {
        startForeignWar(G, ctx, cardId, beneficiary, Number(target));
    } else if (handler === "stBartholomewsDayMassacre") {
        beginMassacre(G, ctx, p, target);
    } else if (handler === "northernRising") {
        beginNorthernRising(G, ctx, p);
    } else if (handler === "untimelyDeath") {
        resolveUntimelyDeath(G, target ?? "none");
    } else if (handler === "moriscoRevolt") {
        resolveMoriscoRevolt(G, p);
    } else if (handler === "virginQueen") {
        resolveVirginQueenEvent(G, ctx, p, target);
    } else if (handler === "spanishArmada") {
        resolveSpanishArmada(G, p, target);
    } else if (handler === "treasureFleet") {
        if (p !== "spain" && ownerOf(G, "spain") !== undefined) {
            // Rule 23.2 step 2: Spain (not the card player) picks the convoy.
            prepareTreasureFleet(G, ctx);
            G.pendingCardEvent = {kind: "treasureFleet", cardId, power: p, responding: "spain", step: "effect"};
            eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, "spain")!]: "cardEvent"}});
        } else {
            resolveTreasureFleet(G, ctx, target);
        }
    } else if (handler === "enterpriseOfEngland") {
        resolveEnterpriseOfEngland(G);
    } else if (handler === "gouvernanteDeFrance") {
        resolveGouvernanteDeFrance(G, ctx, target);
    } else if (handler === "card049") {
        resolveConquestOfPhilippines(G, ctx);
    } else if (handler === "councilOfTroubles") {
        resolveCouncilOfTroubles(G, ctx, target);
    } else if (handler === "foxesBookOfMartyrs") {
        resolveFoxesBook(G, ctx, target);
    } else if (handler === "experiencedNavigator") {
        resolveExperiencedNavigator(G, target);
    } else if (handler === "maryQueenOfScots") {
        resolveMaryQueenOfScots(G, ctx);
    } else if (handler === "sirEdwardStafford") {
        resolveSirEdwardStafford(G, ctx, target);
    } else if (handler === "scurvy") {
        resolveScurvy(G, ctx, target);
    } else if (handler === "storms") {
        resolveStorms(G, ctx, target);
    } else if (handler === "spanishFury") {
        resolveSpanishFury(G, ctx, p, target);
    } else if (handler === "sack") {
        resolveSack(G, ctx, p, target);
    } else if (handler === "italianExpert") {
        resolveItalianExpert(G, p, target);
    } else if (handler === "patronOfArts") {
        resolvePatronOfArts(G, ctx, target);
    } else if (handler === "indexOfProhibitedBooks") {
        resolveIndex(G, ctx, target);
    } else if (handler === "lostColony") {
        resolveLostColony(G, ctx, target);
    } else if (handler === "portugueseRaid") {
        resolvePortugueseRaid(G, p, ctx, target);
    } else if (handler === "henryIII") {
        resolveHenryIII(G);
    } else if (handler === "muradIII") {
        resolveMuradIII(G, ctx);
    } else if (handler === "rudolfII") {
        resolveRudolfII(G, ctx);
    } else if (handler === "johnKnox") {
        resolveJohnKnox(G, p, target);
    } else if (handler === "card063") {
        resolveNostradamus(G, ctx, p);
    } else if (handler === "menendezDeAviles") {
        resolveMenendez(G, ctx, target);
    } else if (handler === "northwestPassage") {
        resolveNorthwestPassage(G, ctx, target);
    } else if (handler === "puritans") {
        resolvePuritans(G, ctx, p);
    } else if (handler === "conventionOfEstates") {
        resolveConventionOfEstates(G, target);
    } else if (handler === "spanishPayShipsSeized") {
        resolveSpanishPayShips(G, ctx, p, target);
    } else if (handler === "blackMagic") {
        resolveBlackMagic(G, ctx, p, target);
    } else if (handler === "taxisFamilyCourier") {
        resolveTaxis(G, ctx, p, target);
    } else if (handler === "tenthPenny") {
        resolveTenthPenny(G, ctx, p, target);
    } else if (handler === "edmundCampion") {
        resolveEdmundCampion(G, ctx, target);
    } else if (handler === "sultanaSafiye") {
        resolveSultanaSafiye(G, ctx, p, target);
    } else if (handler === "sultansHarem") {
        G.powers.ottoman.cp += 5;
        G.haremImpulse = G.impulse;
        pushLog(G, "Sultan's Harem grants the Ottoman 5 CP for corsairs, naval movement, or piracy.");
    } else if (handler === "blackQueen") {
        resolveBlackQueen(G, ctx, p, target);
    } else if (handler === "dayOfTheBarricades") {
        resolveDayOfBarricades(G, target);
    } else if (handler === "actOfAbjuration") {
        resolveActOfAbjuration(G, ctx, p, target);
    } else if (handler === "parisIsWorthAMass") {
        resolveParisMass(G, target);
    } else if (handler === "unionOfArras") {
        resolveUnionOfArras(G, target);
    } else if (handler === "dragutFalls") {
        resolveDragutFalls(G);
    } else if (handler === "polishRoyalElection") {
        resolvePolishElection(G, ctx, target);
    } else if (handler === "gregorianCalendar") {
        resolveGregorianCalendar(G, ctx, p, target);
    } else if (handler === "dunkirkPrivateers") {
        resolveDunkirkPrivateers(G, ctx, target);
    } else if (handler === "louiseOfLorraine") {
        resolveLouise(G, p);
    } else if (handler === "drakeHawkinsExpedition") {
        resolveDrakeHawkins(G);
    } else if (handler === "borderReivers") {
        resolveBorderReivers(G, ctx, p, target);
    } else if (handler === "seaBeggars") {
        resolveSeaBeggars(G, ctx, target);
    } else if (handler === "jeanneOfNavarre") {
        resolveJeanne(G, ctx, target);
    } else if (handler === "reiters") {
        resolveReitersEvent(G, p, target);
    } else if (handler === "card025") {
        resolveUnrestInRealm(G, target);
    } else if (handler === "diplomaticFauxPas") {
        resolveDiplomaticFauxPas(G, target);
    } else if (handler === "eloquentAmbassador") {
        resolveEloquentAmbassador(G, ctx, p, target);
    } else if (handler === "foreignVolunteers") {
        resolveForeignVolunteers(G, p, target);
    } else if (handler === "johnHawkins") {
        resolveJohnHawkins(G, ctx, p, target);
    } else if (handler === "philosophersStone") {
        resolvePhilosophersStone(G, target);
    } else if (handler === "elDorado") {
        resolveElDorado(G, target);
    } else if (handler === "armyMutiny") {
        resolveArmyMutiny(G, ctx, target);
    } else if (handler === "cityStateRebels") {
        resolveCityStateRebels(G, ctx, p, target);
    } else if (handler === "treachery") {
        resolveTreachery(G, ctx, target);
    } else if (handler === "holyLeague") {
        resolveHolyLeague(G, ctx, p, target);
    } else if (handler === "knightsOfStJohn") {
        resolveKnightsOfStJohn(G, ctx, p, target);
    } else if (handler === "muscovyCompany") {
        resolveMuscovyCompany(G, p);
    } else if (handler === "card022") {
        resolveGenoeseBankers(G, ctx, p, target);
    } else if (handler === "grandTour") {
        resolveGrandTour(G, p, target);
    } else if (handler === "calvinistZeal") {
        resolveCalvinistZeal(G, ctx, target);
    } else if (handler === "papalBull") {
        beginPapalBull(G, ctx, p, cardId, target);
    } else if (handler === "aSmallAid") {
        resolveSmallAid(G, target);
    } else if (handler === "germanRecruitmentCurtailed") {
        resolveGermanRecruitment(G, p, target);
    } else if (handler === "rulerFallsIll") {
        resolveRulerFallsIll(G, ctx, p, target);
    } else if (handler === "armadaPardon") {
        resolveArmadaPardon(G);
    } else if (handler === "dutchRevolt") {
        resolveDutchRevolt(G);
    } else if (handler === "holyRomanIntercession") {
        resolveHolyRomanIntercession(G, ctx, target);
    } else if (handler === "ottomanTribute") {
        resolveOttomanTribute(G, ctx, p, target);
    } else if (handler === "spanishRoad") {
        resolveSpanishRoad(G, target);
    } else if (def.officialKind === "combat") {
        // Printed Combat cards are read by the battle's dice routine, so
        // "playing" one against an open card window only registers it there.
        // When no matching window is open playCard rejects the card before
        // this point, which is what keeps the Virgin Queen rollback intact.
        playBattleCard(G, p, cardId);
    } else if (def.effect !== undefined) {
        resolveEvent(G, ctx, p, def.effect);
    } else if (resolveMinorDiplomacyCard(G, ctx, p, def, target)) {
        // Official minor-power event handler resolved above.
    } else if (def.officialEffect !== undefined && resolveOfficialCardEffect(G, ctx, p, def, target)) {
        // The typed card-table effect resolved above.
    } else if (def.officialNumber !== undefined) {
        pushLog(G, `Official event text: ${def.text ?? ""}`);
    }
    if (handler === "selimII") {
        G.powers.ottoman.ruler = "selimII";
        G.powers.ottoman.rulerAdmin = 2;
        G.powers.ottoman.rulerCardBonus = 1;
        // Printed order: Cyprus, Candia, Corfu.  The map catalogue replaced the
        // reconstruction's `nicosia` with the official `cyprus` space, so the
        // old id silently skipped Cyprus and marked Candia instead.
        G.cyprusTarget = ["cyprus", "candia", "corfu"].find((id) => G.spaces[id] !== undefined && G.spaces[id].control !== "ottoman");
        pushLog(G, `Selim II succeeds Suleiman; the Cyprus VP target is ${G.cyprusTarget ?? "none"}.`);
    }
    if (def.officialKind === "mandatory") {
        G.powers[p].cp += 2;
        pushLog(G, `${powerLabel(p)} receives 2 CP after the mandatory event.`);
    }
    // Rule 3.3: the successor ruler cards (#6 Selim II, #84 Henry III,
    // #85 Murad III, #87 Rudolf II) are placed in the Ruler area when their
    // Mandatory Event resolves.  They stay there for the rest of the game and
    // must not be reshuffled into the deck by the next Card Draw Phase.
    if (["vq-006", "vq-084", "vq-085", "vq-087"].includes(cardId)) removeCardFromGame(G, cardId);
};

export const chooseCardEvent = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingCardEvent;
    if (!pending || ctx.playerID !== ownerOf(G, pending.responding) ||
        !cardEventOptions(G, ctx.numPlayers).some((option) => option.id === args.choice)) return INVALID_MOVE;
    if (pending.kind === "grandVizier") return chooseGrandVizierEvent(G, ctx, args.choice);
    if (pending.kind === "treasureFleet") {
        delete G.pendingCardEvent;
        eventsOf(ctx).endStage();
        chooseTreasureFleetConvoy(G, ctx, args.choice === "auto" ? undefined : args.choice);
        return;
    }
    if (pending.kind === "papalBull") {
        delete G.pendingCardEvent;
        eventsOf(ctx).endStage();
        applyPapalBullBenefit(G, ctx, pending.responding, args.choice);
        return;
    }
    if (pending.kind === "dragutFalls") {
        delete G.pendingCardEvent;
        eventsOf(ctx).endStage();
        if (args.choice === "play") rollDragutFalls(G, ctx, pending.responding);
        return;
    }
    if (pending.kind === "borderReivers") {
        const holder = pending.responding;
        delete G.pendingCardEvent;
        eventsOf(ctx).endStage();
        if (args.choice !== "decline") {
            removeCardFromHand(G, holder, "vq-041");
            discardCard(G, holder, "vq-041", true);
            const target = args.choice.startsWith("target:") ? args.choice.slice("target:".length) : undefined;
            resolveBorderReivers(G, ctx, holder, target);
        }
        if (pending.resolveScotlandAfter === true) resolveMinorDiplomacy(G, ctx, "scotland");
        return;
    }
    if (pending.kind === "maryResponse") {
        const holder = pending.responding;
        delete G.pendingCardEvent;
        eventsOf(ctx).endStage();
        if (args.choice === "play") {
            removeCardFromHand(G, holder, "vq-089");
            discardCard(G, holder, "vq-089", true);
            awardMinorInfluence(G, "france", "scotland", 4);
            pushLog(G, `Mary Queen of Scots adds 4 French influence in Scotland.`);
        }
        if (pending.resolveScotlandAfter === true) {
            const winner = resolveMinorDiplomacy(G, ctx, "scotland", {
                skipMaryResponse: true,
                modifier: pending.scotlandModifier,
            });
            if (pending.scottishLordsAfter === true) applyScottishLordsRebelOutcome(G, winner);
        }
        return;
    }
    delete G.pendingCardEvent;
    eventsOf(ctx).endStage();
    if (args.choice === "cancel") {
        // The card was still played as an Event even though the response
        // cancelled its effect, so rule 6.2 keeps it out of reach of the
        // Gouvernante and Papal Bull retrievals.  Scenario Book Card FAQ #36
        // is the explicit exception: the Virgin Queen may retrieve a "previously
        // canceled card", so the play is recorded in both lists.  Discard it
        // with `asEvent: false` so a "Remove from deck if played as event" card
        // stays in the discard pile rather than leaving play.
        discardCard(G, pending.power, pending.cardId, false);
        G.playedThisTurn = {...(G.playedThisTurn ?? {}),
            [pending.power]: [...(G.playedThisTurn?.[pending.power] ?? []), pending.cardId]};
        G.cancelledThisTurn = {...(G.cancelledThisTurn ?? {}),
            [pending.power]: [...(G.cancelledThisTurn?.[pending.power] ?? []), pending.cardId]};
        const responseCard = pending.responseCard ?? (pending.responding === "ottoman" ? G.powers.ottoman.cards.find((id) => id === "vq-001" || id === "vq-home-grand-vizier") : undefined)!;
        removeCardFromHand(G, pending.responding, responseCard);
        discardCard(G, pending.responding, responseCard, true);
        pushLog(G, `${responseCard === "vq-042" ? "Catherine's Flying Squadron" : responseCard === "vq-058" ? "Jeanne of Navarre" : "Grand Vizier"} cancels ${cardById(pending.cardId).name}.`);
    } else {
        // Continue with the original power and target, without playing or discarding twice.
        discardCard(G, pending.power, pending.cardId, true);
        resolvePlayedCardEvent(G, {...ctx, playerID: ownerOf(G, pending.power)}, pending.power, pending.cardId, pending.target);
    }
};

export const playCard = (G: VQGame, ctx: Ctx, args: { cardId: string; asEvent?: boolean; target?: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "playCard", args)) return INVALID_MOVE;
    const earlyEffect = cardById(args.cardId).officialEffect;
    const diplomacyHandler = earlyEffect?.kind === "manual" &&
        (earlyEffect.handler === "louiseOfLorraine" || earlyEffect.handler === "irishRebellion");
    const navigationResponse = args.asEvent === true && args.cardId === "vq-045"
        ? navigationResponsePower(G, ctx, args.cardId) : undefined;
    if (diplomacyHandler) {
        // #95 and #57 are printed for the Diplomacy Phase only when played as events.
        if (args.asEvent === true ? ctx.phase !== "diplomacy" : ctx.phase !== "action") return INVALID_MOVE;
    } else if (ctx.phase !== "action" && navigationResponse === undefined) {
        return INVALID_MOVE;
    }
    const gregorianResponse = args.asEvent === true && args.cardId === "vq-101"
        ? gregorianResponsePower(G, ctx) : undefined;
    if (args.asEvent === true && args.cardId === "vq-101" && gregorianResponse === undefined) {
        // #101 is a response card: it may only be played in the after-turn window.
        return INVALID_MOVE;
    }
    const p = gregorianResponse ?? navigationResponse ?? virginQueenBattlePower(G, ctx, args.cardId) ?? power(G, ctx);
    const ps = G.powers[p];
    if (ps.cardPlayed && gregorianResponse === undefined && navigationResponse === undefined) {
        return INVALID_MOVE;
    }
    if (!ps.cards.includes(args.cardId)) {
        return INVALID_MOVE;
    }
    if (G.lockedCards?.[p]?.includes(args.cardId)) return INVALID_MOVE;
    const def = cardById(args.cardId);
    if (args.asEvent === true && def.id === "vq-014") return INVALID_MOVE;
    if (gregorianResponse !== undefined && (args.target === undefined || !isPower(args.target))) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && isGrandVizier(def) && !canPlayGrandVizier(G, p, ctx.numPlayers)) return INVALID_MOVE;
    const cardHandler = def.officialEffect?.kind === "manual" ? def.officialEffect.handler : "";
    if (G.pendingNavigation !== undefined && navigationResponse === undefined) {
        // The post-voyage Scurvy response window only accepts the holder's
        // response to the pending expedition; no other card may be played
        // until it is resolved.
        return INVALID_MOVE;
    }
    const isBeaconFires = def.id === "vq-014";
    const beneficiary = foreignWarPower(cardHandler);
    if (args.asEvent === true && cardHandler === "holyLeague" && !canPlayHolyLeague(G, p)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "cityStateRebels" && G.scenario !== "tutorial" &&
        !canPlayCityStateRebels(G, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && args.cardId === "vq-026" && G.scenario !== "tutorial" &&
        !canPlaySmallAid(G, args.target)) return INVALID_MOVE;
    // #16: only the Ottoman may use Sultan's Harem as an event; other holders
    // may only play it through the response window.
    if (args.asEvent === true && cardHandler === "sultansHarem" && p !== "ottoman") return INVALID_MOVE;
    if (args.asEvent === true && isEspionageEvent(cardHandler) && !canPlayEspionageEvent(G, p, cardHandler, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "johnHawkins" && args.target?.startsWith("cut:") &&
        !canPlayInformantCut(G, p, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "northernRising" && !canPlayNorthernRising(G)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "stBartholomewsDayMassacre" && !canPlayMassacre(G)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "untimelyDeath" && G.scenario !== "tutorial" && !canPlayUntimelyDeath(G, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "moriscoRevolt" &&
        !(atWar(G, "ottoman", "spain") && G.morisco === undefined)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "sack" &&
        (args.target === undefined || G.lastCapture === undefined || G.lastCapture.impulse !== G.impulse ||
            G.lastCapture.attacker !== p || G.lastCapture.space !== args.target ||
            !isFortifiedSpace(G, args.target) || G.spaces[args.target]?.control !== p)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "spanishFury") {
        const capture = G.lastCapture;
        const defenders = capture?.defenders ?? [];
        if (capture === undefined || capture.impulse !== G.impulse || !KEY_SPACES.includes(capture.space) ||
            capture.attacker !== p || args.target === undefined || !isPower(args.target) ||
            !defenders.includes(args.target) || ownerOf(G, args.target) === undefined) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "dayOfTheBarricades" &&
        (p !== "spain" || !canPlayDayOfBarricades(G) ||
            (args.target !== undefined && args.target !== "take" && args.target !== "decline"))) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "spanishPayShipsSeized" && p === "spain") return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "louiseOfLorraine" && p === "ottoman") return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "virginQueen" &&
        !canPlayVirginQueenEvent(G, p, args.target)) return INVALID_MOVE;
    // #2 and #34 are single-use Home cards.  Like the Virgin Queen (#36), a
    // play with no legal use must be rejected instead of spending the card;
    // the same helper also vetoes a target the card is not currently offering.
    // The tutorial scripts #2 through its own pending menu, which may legitimately
    // open without a target from the drawer.
    if (args.asEvent === true && G.scenario !== "tutorial" && cardHandler === "ottomanTribute" &&
        !canPlayOttomanTributeEvent(G, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && G.scenario !== "tutorial" && cardHandler === "holyRomanIntercession" &&
        !canPlayHolyRomanIntercession(G, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && beneficiary !== undefined) {
        const enemyUnits = Number(args.target);
        if ((enemyUnits !== 3 && enemyUnits !== 5) || G.foreignWars[beneficiary] !== undefined ||
            (beneficiary === "hre" && atWar(G, "hre", "ottoman")) ||
            Object.values(G.spaces).filter((space) => space.siege === undefined)
                .reduce((total, space) => total + landCount(space.land[beneficiary]), 0) < 3) return INVALID_MOVE;
    }
    const cardDiplomacyTarget: MinorPower | undefined = cardHandler === "irishRebellion" ? "ireland" :
        cardHandler === "scottishLordsRebel" ? "scotland" :
            cardHandler === "sultanaSafiye" && p !== "ottoman" ? "venice" :
                cardHandler === "donAntonioOfPortugal" && !ps.alliedMinors.includes("portugal") ? "portugal" : undefined;
    // Rule 24.6: an event that re-evaluates a minor already resolved this turn
    // is ignored.  For an ordinary Event card that means the card cannot be
    // played at all, but a Mandatory Event still has to be playable: refusing it
    // blocks the pass too (`passBlockReasons` reports "mandatory"), which
    // deadlocks a power holding #74 after Scotland was evaluated.  Let the play
    // through and let the handler skip the ignored resolution.
    const mandatoryCard = def.officialKind === "mandatory";
    if (args.asEvent === true && cardDiplomacyTarget !== undefined && !mandatoryCard &&
        (G.minorDiplomacyResolved.includes(cardDiplomacyTarget) ||
            !minorAvailable(G, cardDiplomacyTarget))) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "irishRebellion" && !["spain", "france", "hre"].includes(p)) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "sultanaSafiye" && p !== "ottoman" &&
        !MINOR_DIPLOMACY.venice.eligible.includes(p)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "donAntonioOfPortugal" &&
        !ps.alliedMinors.includes("portugal") && !MINOR_DIPLOMACY.portugal.eligible.includes(p)) return INVALID_MOVE;
    if (args.asEvent === true && def.officialEffect?.kind === "conversion" &&
        def.officialEffect.areas.length > 1 && args.target === undefined) {
        return INVALID_MOVE;
    }
    const mandatory = def.officialKind === "mandatory";
    const timedCombatCard = def.officialKind === "combat";
    const timedResponseCard = def.officialKind === "response";
    const tutorialEvent = G.scenario === "tutorial" && args.asEvent === true;
    if (tutorialEvent && !canPlayTutorialEvent(G, p, args.cardId)) return INVALID_MOVE;
    if (mandatory && args.asEvent !== true) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && def.kind === "command" && !mandatory && !timedCombatCard && !timedResponseCard) {
        return INVALID_MOVE;
    }
    // A printed Combat card needs a matching open battle window.  This is
    // checked before any hand/discard mutation so the Virgin Queen (#36)
    // immediate play can roll back cleanly; it also lets the defending side
    // declare its own Combat cards (#8/#9/#40), subject to each card's printed
    // side restriction (#7/#10 stay attacker-only).
    if (args.asEvent === true && timedCombatCard && !isBeaconFires && !canPlayBattleCard(G, p, args.cardId)) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && timedResponseCard && !isBeaconFires && !tutorialEvent && G.cardWindow?.kind !== "response" &&
        !["experiencedNavigator", "maryQueenOfScots", "sirEdwardStafford", "scurvy", "storms", "spanishFury", "sack", "dragutFalls", "gregorianCalendar", "borderReivers", "jeanneOfNavarre", "sultansHarem", "reiters"].includes(cardHandler)) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && (cardHandler === "scurvy" || cardHandler === "storms")) {
        if (cardHandler === "scurvy" && G.pendingNavigation !== undefined) {
            if (G.pendingNavigation.holder !== p ||
                (args.target !== undefined && !["penalty", "navigation", "scurvy"].includes(args.target) &&
                    args.target !== G.pendingNavigation.captain)) return INVALID_MOVE;
        } else if (G.pendingNavigation !== undefined && cardHandler === "storms") {
            return INVALID_MOVE;
        } else if (args.target === undefined || G.worldCaptains[args.target] === undefined) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "experiencedNavigator") {
        if (args.target === undefined || G.worldCaptains[args.target] === undefined) return INVALID_MOVE;
        const holder = veteranPilotHolder(G);
        if (holder !== undefined && holder !== args.target) return INVALID_MOVE;
    }
    // #34 was already validated above by `canPlayHolyRomanIntercession`, which
    // applies the same war/alliance rules to the chosen pair.
    if (args.asEvent === true && cardHandler === "jeanneOfNavarre") {
        if (allied(G, "france", "protestant") || allied(G, "protestant", "france")) return INVALID_MOVE;
        if (args.target !== undefined) {
            const eligibleFrance = rebellionTargets(G).filter((id) => SPACE_BY_ID[id]?.area === "france");
            if (!eligibleFrance.includes(args.target)) return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "gouvernanteDeFrance") {
        const target = args.target;
        const conversionBranch = target === "convert" || target?.startsWith("convert:");
        const festivityBranch = target === "festivity";
        const retrieveBranch = target === "retrieve" || target?.startsWith("retrieve:");
        const hasFrenchBetrothal = G.betrothals.some((betrothal) => {
            const male = G.royals.find((royal) => royal.id === betrothal.male);
            const female = G.royals.find((royal) => royal.id === betrothal.female);
            return male?.power === "france" || female?.power === "france";
        });
        const conversionAvailable = atWar(G, "france", "protestant") && G.powers.france.cards.length <= 3;
        const retrievable = G.discard.includes("vq-053") && !(G.playedThisTurn?.france ?? []).includes("vq-053");
        // With neither use available (or a target that is not a use at all)
        // the Home card must stay in hand.  The drawer button calls the same
        // helper, so the button and the engine cannot drift apart again.
        if (!canPlayGouvernanteDeFrance(G, target)) return INVALID_MOVE;
        if (conversionBranch) {
            if (!conversionAvailable) return INVALID_MOVE;
            if (target?.startsWith("convert:")) {
                const raw = target.slice("convert:".length).split(/[:|,]/);
                if (raw.length === 0 || raw.some((id) => id.trim() === "")) return INVALID_MOVE;
                const requested = raw.map((id) => id.trim());
                if (new Set(requested).size !== requested.length) return INVALID_MOVE;
                const eligible = gouvernanteEligibleSpaces(G);
                if (requested.some((id) => !eligible.includes(id))) return INVALID_MOVE;
            }
        }
        if ((festivityBranch || retrieveBranch) && !hasFrenchBetrothal) return INVALID_MOVE;
        if (retrieveBranch) {
            if (!retrievable) return INVALID_MOVE;
            if (target?.startsWith("retrieve:")) {
                const spec = target.slice("retrieve:".length);
                const playTarget = spec.startsWith("vq-053:play:") ? spec.slice("vq-053:play:".length)
                    : spec.startsWith("play:") ? spec.slice("play:".length) : undefined;
                const validSpec = spec === "vq-053" || spec === "play" || spec === "vq-053:play" ||
                    (playTarget !== undefined && playTarget.trim() !== "");
                if (!validSpec) return INVALID_MOVE;
            }
        }
    }
    if (args.asEvent === true && cardHandler === "councilOfTroubles") {
        if (councilOfTroublesSpanishUnits(G) < 5) return INVALID_MOVE;
        if (args.target !== undefined && args.target !== "none") {
            const eligible = councilOfTroublesTargets(G);
            const requested = args.target.split(":").filter((id) => id !== "");
            if (requested.length === 0 || requested.length > 3 || new Set(requested).size !== requested.length ||
                requested.some((id) => !eligible.includes(id))) return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "taxisFamilyCourier") {
        const eligible = taxisEligibleCards(G, p, def.id);
        if (eligible.length > 0) {
            const [targetPower, card] = (args.target ?? "").split(":");
            if (!isPower(targetPower) || targetPower === p || ownerOf(G, targetPower) === undefined ||
                card === undefined || !eligible.includes(card)) return INVALID_MOVE;
        } else if (args.target !== undefined) {
            return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "sultanaSafiye") {
        if (args.target === undefined) return INVALID_MOVE;
        if (args.target === "venice") {
            if (!MINOR_DIPLOMACY.venice.eligible.includes(p) || G.minorDiplomacyResolved.includes("venice")) return INVALID_MOVE;
        } else {
            const [targetPower, chosen, given] = args.target.split(":");
            const own = losableHandCards(G, p).filter((id) => id !== def.id);
            const givenOk = given !== undefined ? given !== "" && own.includes(given) : own.length > 0;
            const take = isPower(targetPower) ? losableHandCards(G, targetPower) : [];
            if (p !== "ottoman" || G.powers.ottoman.ruler !== "muradIII" || ctx.numPlayers < 5 ||
                !isPower(targetPower) || targetPower === "ottoman" || ownerOf(G, targetPower) === undefined ||
                !givenOk || take.length === 0 || (chosen !== undefined && chosen !== "" && !take.includes(chosen))) return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && args.cardId === "vq-070" && tridentineAreaPair(args.target) === undefined) {
        return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "spanishRoad" &&
        spanishRoadPlayIssue(G, args.target) !== undefined) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "unionOfArras" && args.target !== undefined) {
        if (unionArrasTargetIssue(G, args.target) !== undefined) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "blackQueen") {
        if (G.pendingBlackQueen !== undefined || !validBlackQueenTarget(G, ctx, p, args.target)) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "knightsOfStJohn") {
        if (knightsOfStJohnOnMap(G)) {
            if (!knightsOfStJohnCanStrikeOttoman(G)) return INVALID_MOVE;
            if (args.target !== undefined && args.target !== "cards" && args.target !== "piracyVp") return INVALID_MOVE;
            if (args.target === "cards" &&
                losableHandCards(G, "ottoman").length === 0) return INVALID_MOVE;
        } else if (args.target !== undefined && knightsOfStJohnDeployPort(G, args.target) === undefined) {
            return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "patronOfArts" && args.target !== undefined) {
        const [targetPower] = args.target.split(":");
        if (isPower(targetPower) && targetPower !== "hre" && ownerOf(G, targetPower) === undefined) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "parisIsWorthAMass") {
        if (p !== "protestant" || !canPlayParisMass(G)) return INVALID_MOVE;
        const region = parisMassRegion();
        const requested = args.target?.split(":").filter((id) => id !== "") ?? [];
        if (args.target !== undefined && (requested.length === 0 || requested.length > 3 ||
            new Set(requested).size !== requested.length || requested.some((id) => !region.includes(id)))) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "foxesBookOfMartyrs") {
        const tokens = args.target?.split(":").filter((token) => token !== "") ?? [];
        const english = tokens.filter((id) => SPACES.some((space) => space.id === id && space.area === "england"));
        const areas = tokens.filter((token) => token === "france" || token === "netherlands" || token === "scotland");
        if (english.length + areas.length !== tokens.length || new Set(tokens).size !== tokens.length) return INVALID_MOVE;
        const englishAll = SPACES.filter((space) => space.area === "england");
        const catholicCount = englishAll.filter((space) => G.spaces[space.id].religion === "catholic").length;
        const canConvert = Math.max(0, Math.min(2, catholicCount - 1));
        if (english.length > canConvert || english.some((id) => G.spaces[id].religion !== "catholic")) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "foreignVolunteers" && args.target !== undefined &&
        foreignVolunteerTargets(G, p, args.target) === undefined) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "tenthPenny" && args.target !== undefined) {
        if (args.target === "rebel" || args.target === "seize") {
            // Legacy target forms remain valid.
        } else if (args.target.startsWith("rebel:")) {
            const space = args.target.slice("rebel:".length);
            const eligible = rebellionTargets(G).filter((id) => SPACE_BY_ID[id]?.area === "netherlands");
            if (!eligible.includes(space)) return INVALID_MOVE;
        } else return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "diplomaticFauxPas") {
        if (args.target === undefined) return INVALID_MOVE;
        const [targetPower, ...rest] = args.target.split(":");
        if (!isPower(targetPower) || targetPower === p || ownerOf(G, targetPower) === undefined) return INVALID_MOVE;
        if (rest.some((token) => token.includes("="))) {
            if (!rest.every((token) => token.includes("="))) return INVALID_MOVE;
            let total = 0;
            for (const token of rest) {
                const [minor, raw] = token.split("=");
                const amount = Number(raw);
                if (!(minor in MINOR_DIPLOMACY) || !Number.isInteger(amount) || amount < 0) return INVALID_MOVE;
                total += amount;
            }
            if (total > 5) return INVALID_MOVE;
        } else if (rest.some((token) => !(token in MINOR_DIPLOMACY))) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "eloquentAmbassador" && args.target !== undefined) {
        const [distribution, requestedResolve] = args.target.split("|");
        const tokens = (distribution ?? "").split(":").filter((token) => token !== "");
        if (tokens.some((token) => /^\d+$/.test(token))) {
            let total = 0;
            for (let index = 0; index < tokens.length; index += 1) {
                const minor = tokens[index];
                const raw = tokens[index + 1];
                if (!(minor in MINOR_DIPLOMACY) || raw === undefined || !/^\d+$/.test(raw)) return INVALID_MOVE;
                total += Number(raw);
                index += 1;
            }
            if (total > 3) return INVALID_MOVE;
        } else if (tokens.length === 0 || tokens.some((token) => !(token in MINOR_DIPLOMACY))) return INVALID_MOVE;
        if (requestedResolve !== undefined) {
            const resolved = requestedResolve.startsWith("resolve:")
                ? requestedResolve.slice("resolve:".length) : requestedResolve;
            if (!(resolved in MINOR_DIPLOMACY)) return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "actOfAbjuration") {
        const eligible = abjurationTargetSpaces(G);
        const offering = (["england", "france", "hre"] as Power[]).some((power) =>
            ownerOf(G, power) !== undefined && !(power === "france" && allied(G, "france", "spain")));
        if (eligible.length === 0 || !offering) return INVALID_MOVE;
        if (args.target !== undefined && !eligible.includes(args.target)) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "drakeHawkinsExpedition") {
        if (!canPlayDrakeHawkins(G)) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "armadaPardon" && G.armada === undefined) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "spanishArmada") {
        if (args.target !== undefined && args.target !== "reinforce" && !args.target.startsWith("deploy:")) return INVALID_MOVE;
        if (G.armada === undefined) {
            if (args.target === "reinforce") return INVALID_MOVE;
            if (G.armadaReturn !== undefined && G.armadaReturn > G.year) return INVALID_MOVE;
            const requested = args.target?.startsWith("deploy:") ? args.target.slice("deploy:".length) : undefined;
            const ports = ["seville", "corunna", "lisbon"];
            const legal = (id: string): boolean => ports.includes(id) && G.spaces[id].control === "spain" &&
                !G.spaces[id].unrest && G.spaces[id].siege === undefined;
            if (requested !== undefined && !legal(requested)) return INVALID_MOVE;
            if (requested === undefined && !ports.some(legal)) return INVALID_MOVE;
        } else if (args.target?.startsWith("deploy:")) {
            return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "dunkirkPrivateers") {
        // The printed condition is "any Netherlands port not in Unrest" —
        // Dunkirk sits on the English Channel, so a North Sea port is not
        // required.
        const hasNetherlandsPort = SPACES.some((space) => space.area === "netherlands" && isPort(space.id) &&
            G.spaces[space.id].control === "spain" && !G.spaces[space.id].unrest);
        const legalTargets = zonePorts("northSea").filter((id) => ["england", "protestant"].includes(G.spaces[id].control));
        if (!hasNetherlandsPort || legalTargets.length === 0) return INVALID_MOVE;
        if (args.target !== undefined && !legalTargets.includes(args.target)) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "dragutFalls") {
        if (G.spaces.djerba?.control !== "spain" && G.spaces.tripoli?.control !== "spain") return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "borderReivers") {
        if (args.target !== undefined) {
            if (borderReiversTarget(G, p, args.target) === undefined) return INVALID_MOVE;
        } else if (!["england", "france", "protestant"].includes(p)) {
            return INVALID_MOVE;
        }
    }
    if (args.asEvent === true && cardHandler === "reiters" && p === "ottoman" && args.target !== undefined &&
        !canRemoveReiterMercenaries(G, args.target)) return INVALID_MOVE;
    if (args.asEvent === true && cardHandler === "treachery") {
        if (args.target === undefined || G.spaces[args.target]?.siege === undefined || !isFortifiedSpace(G, args.target)) {
            return INVALID_MOVE;
        }
        // A Treachery play opens a brand-new assault battle.  It cannot replace
        // the battle already in progress (the #36 retrieve-and-play path would
        // otherwise discard that battle's dice, cards and casualties), and the
        // besieging power must own a seat to answer the battle stage.
        const siege = G.spaces[args.target].siege!;
        if (G.pendingBattle !== undefined || ownerOf(G, siege.by) === undefined) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "germanRecruitmentCurtailed") {
        if (args.target === undefined) return INVALID_MOVE;
        const picks = germanRecruitmentPicks(G, p, args.target);
        if (picks.length === 0) return INVALID_MOVE;
        const valid = picks.every((pick) => {
            const state = G.spaces[pick.space];
            if (state === undefined) return false;
            if (pick.power !== undefined) return (state.land[pick.power]?.merc ?? 0) > 0;
            return POWERS.some((power) => (state.land[power]?.merc ?? 0) > 0);
        });
        if (!valid) return INVALID_MOVE;
    }
    if (args.asEvent === true && cardHandler === "card025") {
        if (args.target === undefined) return INVALID_MOVE;
        const [targetPower, ...preferred] = args.target.split(":");
        if (!["ottoman", "hre", "spain"].includes(targetPower)) return INVALID_MOVE;
        const eligible = SPACES.filter((space) => spaceHomes(space).includes(targetPower as never) && !G.spaces[space.id].unrest &&
            spaceUnoccupied(G, space.id) && !(targetPower === "spain" && space.area === "netherlands"));
        if (eligible.length === 0) return INVALID_MOVE;
        if (preferred.length > 0 && preferred.some((id) => !eligible.some((space) => space.id === id))) return INVALID_MOVE;
    }
    const cancellation = args.asEvent === true ? cancelEventResponder(G, def, args.target) : undefined;
    const cancelWindow = cancellation !== undefined;
    removeCardFromHand(G, p, args.cardId);
    const maryDead = args.cardId === "vq-089" && args.asEvent !== true &&
        (G.espionage?.mary === "dead" || G.royals.find((royal) => royal.id === "maryScots")?.alive === false);
    const elizabethDead = args.cardId === "vq-036" && args.asEvent !== true &&
        G.royals.find((royal) => royal.id === "elizabeth")?.alive === false;
    // Event-only removal is deferred until the Ottoman accepts or cancels the event.
    if (maryDead) removeCardFromGame(G, "vq-089");
    else if (elizabethDead) removeCardFromGame(G, "vq-036");
    else if (!cancelWindow) discardCard(G, p, args.cardId, args.asEvent === true);
    // Rule 6.2: `discardCard` records this play when the card was used as an
    // event, so a later discard-pile retrieval cannot hand it straight back.  A
    // card played for CP is *not* restricted and stays retrievable.
    if (gregorianResponse === undefined && navigationResponse === undefined) {
        ps.cardPlayed = true;
        ps.actionsThisImpulse = [];
        ps.cardActionCount = undefined;
        ps.treasurePlayed = false;
        // Rule 11: a treasure extension must avoid the action types "chosen if
        // a card was played for CP earlier in the impulse (no such restriction
        // exists if a card was played as an event)".  A Mandatory Event spends
        // its 2 CP like a card, so it restricts too; event-granted CP does not.
        ps.cardRestriction = args.asEvent === true && !mandatory ? "none" : "card";
        markAction(G, p);
    }
    if (args.asEvent === true) {
        pushLog(G, `${powerLabel(p)} plays ${def.name} as an event.`);
        if (cancelWindow) {
            G.pendingCardEvent = {kind: "cancelEvent", cardId: args.cardId, power: p, responding: cancellation!.power,
                responseCard: cancellation!.cardId, ...(args.target !== undefined ? {target: args.target} : {})};
            eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, cancellation!.power)!]: "cardEvent"}});
            return;
        }
        resolvePlayedCardEvent(G, ctx, p, args.cardId, args.target);
        if (gregorianResponse !== undefined) {
            // The response ends the interrupted turn; turnEnd pivots to the
            // power chosen to begin the next action round.
            delete G.gregorianResponse;
            eventsOf(ctx).endTurn();
        }
    } else {
        ps.cp += def.cp;
        pushLog(G, `${powerLabel(p)} plays ${def.name} for ${def.cp} CP.`);
    }
};

/**
 * Stage-level entry point for the Virgin Queen (#36) "retrieve and play
 * immediately" option during an open battle.
 *
 * boardgame.io only exposes the `battleChoice` stage moves while a battle is
 * being resolved, so the ordinary action-phase `playCard` move is unreachable
 * there.  This wrapper keeps the window explicit: only England's seat, only
 * while it holds #36, only while England is a battle participant, and only for
 * a `retrieve:` target.  All event timing, target and ownership checks (and the
 * rollback that leaves the retrieved card in the discard pile) stay inside
 * {@link playCard}.
 */
export const playVirginQueenCombat = (G: VQGame, ctx: Ctx, args: {target?: string}): void | typeof INVALID_MOVE => {
    const battle = G.pendingBattle;
    if (battle === undefined || ctx.playerID === undefined || ctx.playerID === null) return INVALID_MOVE;
    if (ownerOf(G, "england") !== ctx.playerID || !G.powers.england.cards.includes("vq-036")) return INVALID_MOVE;
    const englandInBattle = battle.attacker === "england" || battle.attackers.includes("england") ||
        battle.defender === "england" || battle.defenders.includes("england");
    if (!englandInBattle) return INVALID_MOVE;
    const target = args?.target;
    if (target === undefined || !target.startsWith("retrieve:")) return INVALID_MOVE;
    const result = playCard(G, ctx, {cardId: "vq-036", asEvent: true, target});
    if (result === INVALID_MOVE) return result;
    // When England is not the responding side it only has the auxiliary
    // `battleChoice` stage for this immediate play.  End that stage so the
    // responder (and then the normal turn flow) keeps control.  If the play
    // opened a different response window, boardgame.io already replaced the
    // active players and this is a no-op.
    if (ctx.playerID !== ownerOf(G, battle.responding)) eventsOf(ctx).endStage();
};

export const playTreasure = (G: VQGame, ctx: Ctx, args: {index: number}): void | typeof INVALID_MOVE => {
    if (moveError(G, "playTreasure", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const ps = G.powers[p];
    if (!ps.cardPlayed || ps.treasurePlayed) {
        return INVALID_MOVE;
    }
    const idx = Number(args.index);
    const treasure = ps.treasures[idx];
    if (treasure === undefined) {
        return INVALID_MOVE;
    }
    ps.treasures.splice(idx, 1);
    // Rule 11: only actions paid for by CP (a card played for CP, or a
    // Mandatory Event's 2 CP) restrict the treasure extension.  A card played
    // as an event -- and the CP an event itself grants -- leaves no restriction.
    ps.cardActionCount = ps.cardRestriction === "none" ? 0 : ps.actionsThisImpulse?.length ?? 0;
    ps.treasurePlayed = true;
    if (typeof treasure === "number") {
        ps.cp += treasure;
        // Rule 6.3: an expended counter is set aside face up and re-enters the
        // pool only in the final Card Draw step.
        discardTreasure(G, treasure);
        pushLog(G, `${powerLabel(p)} extends the impulse with a ${treasure} CP treasure.`);
        return;
    }
    // Rule 11: the three special treasures resolve automatically instead of
    // granting CP.  Draw Card is held for a future impulse; 1 VP goes to the
    // Bonus VP box and never returns to the pool; Science Bonus opens a choice.
    if (treasure === "drawCard") {
        const drawn = drawCards(G, ctx, p, 1);
        discardTreasure(G, treasure);
        pushLog(G, `${powerLabel(p)} uses a Draw Card treasure${drawn.length > 0 ? ` and draws a card` : " but the deck is empty"}.`);
        return;
    }
    if (treasure === "vp") {
        // Rule 11: "Place this treasure in your Bonus VP box. It does not go to
        // the treasure discard and reenter play."
        addVp(G, p, 1);
        pushLog(G, `${powerLabel(p)} places a 1 VP treasure in the Bonus VP box.`);
        return;
    }
    if (eligibleScienceBonuses(G, p).length === 0) {
        discardTreasure(G, treasure);
        pushLog(G, `${powerLabel(p)} discards a Science Bonus treasure: no unclaimed science bonus is available.`);
        return;
    }
    discardTreasure(G, treasure);
    G.pendingScienceTreasure = {power: p};
    pushLog(G, `${powerLabel(p)} plays a Science Bonus treasure and must choose an unclaimed bonus.`);
};

/** Safety net: an abandoned Science Bonus choice claims the first legal bonus. */
export const autoResolvePendingScienceTreasure = (G: VQGame): void => {
    const pending = G.pendingScienceTreasure;
    if (pending === undefined) return;
    delete G.pendingScienceTreasure;
    const bonus = eligibleScienceBonuses(G, pending.power)[0];
    if (bonus === undefined) return;
    G.scienceBonusesAvailable = G.scienceBonusesAvailable.filter((id) => id !== bonus.id);
    G.powers[pending.power].scienceBonuses.push(bonus.id);
    pushLog(G, `${powerLabel(pending.power)} claims science bonus ${bonus.nameEn} from the treasure.`);
};

export const chooseScienceTreasureBonus = (G: VQGame, ctx: Ctx, args: {bonus: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseScienceTreasureBonus", args)) return INVALID_MOVE;
    const pending = G.pendingScienceTreasure;
    if (pending === undefined || ctx.playerID !== ownerOf(G, pending.power)) return INVALID_MOVE;
    const bonus = eligibleScienceBonuses(G, pending.power).find((entry) => entry.id === args.bonus);
    if (bonus === undefined) return INVALID_MOVE;
    G.scienceBonusesAvailable = G.scienceBonusesAvailable.filter((id) => id !== bonus.id);
    G.powers[pending.power].scienceBonuses.push(bonus.id);
    delete G.pendingScienceTreasure;
    pushLog(G, `${powerLabel(pending.power)} claims science bonus ${bonus.nameEn} from the treasure.`);
};

export const pass = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "pass")) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    if (G.pendingForeignWar !== undefined && G.pendingForeignWar.power !== p) autoResolveForeignWarForce(G);
    if (G.foreignWars[p]?.status === "setup" || passBlock(G, p) !== undefined) {
        return INVALID_MOVE;
    }
    G.powers[p].cp = 0;
    G.powers[p].passed = true;
    G.consecutivePasses += 1;
    pushLog(G, `${powerLabel(p)} passes.`);
    eventsOf(ctx).endTurn();
};

export const endImpulse = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "endImpulse")) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    if (G.pendingForeignWar !== undefined && G.pendingForeignWar.power !== p) autoResolveForeignWarForce(G);
    if (G.foreignWars[p]?.status === "setup") {
        return INVALID_MOVE;
    }
    if (!G.powers[p].cardPlayed) {
        // Ending an impulse without playing a card is a pass: apply rule 11's
        // Home-card, Mandatory-Event and Administrative-Rating restrictions.
        // After a card has been played the impulse may end normally, even if a
        // Mandatory Event is waiting for a later impulse this turn.
        if (passBlock(G, p) !== undefined) {
            return INVALID_MOVE;
        }
        G.powers[p].passed = true;
        G.consecutivePasses += 1;
        pushLog(G, `${powerLabel(p)} passes (no card played).`);
    }
    G.powers[p].cp = 0;
    eventsOf(ctx).endTurn();
};

/** #11 response after Dragut fights: roll for death or return to the Turn Track. */
/** #89 Mary Queen of Scots response: +4 French influence in Scotland. */
/** #15 Storms option 2: force an expedition navigation check. */
/** #45 Scurvy option 2: force an expedition navigation check. */
export const scurvyNavigation = (G: VQGame, ctx: Ctx, args: {captain: string}): void | typeof INVALID_MOVE => {
    const p = power(G, ctx);
    if (G.pendingNavigation !== undefined || !G.powers[p].cards.includes("vq-045") ||
        G.worldCaptains[args.captain] === undefined) return INVALID_MOVE;
    removeCardFromHand(G, p, "vq-045");
    discardCard(G, p, "vq-045", true);
    navigationCheck(G, ctx, args.captain);
};

export const stormNavigation = (G: VQGame, ctx: Ctx, args: {captain: string}): void | typeof INVALID_MOVE => {
    const p = power(G, ctx);
    if (!G.powers[p].cards.includes("vq-015") || G.worldCaptains[args.captain] === undefined) return INVALID_MOVE;
    removeCardFromHand(G, p, "vq-015");
    discardCard(G, p, "vq-015", true);
    navigationCheck(G, ctx, args.captain);
};

const finishNavigationResponse = (
    G: VQGame, ctx: Ctx, useCard: boolean,
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavigation;
    if (pending === undefined) return INVALID_MOVE;
    if (ownerOf(G, pending.holder) !== ctx.playerID) return INVALID_MOVE;
    if (pending.kind === "experiencedNavigator") {
        if (useCard) {
            if (!G.powers[pending.holder].cards.includes("vq-043")) return INVALID_MOVE;
            // The Veteran Pilot marker is unique while in play.
            const holder = veteranPilotHolder(G);
            if (holder !== undefined && holder !== pending.captain) return INVALID_MOVE;
            removeCardFromHand(G, pending.holder, "vq-043");
            discardCard(G, pending.holder, "vq-043", true);
            const captain = seaCaptainById(pending.captain);
            const expedition = G.worldCaptains[pending.captain];
            if (captain !== undefined && expedition !== undefined) {
                G.veteranPilot = pending.captain;
                const navigation = veteranPilotNavigation(pending.captain) ?? Math.min(3, captain.navigation + 1);
                expedition.navigationBonus = navigation;
                pushLog(G, `${captain.nameEn} becomes an Experienced Navigator (Navigation ${navigation}).`);
            }
        }
        eventsOf(ctx).endStage();
        resumePendingNavigator(G, ctx);
        return;
    }
    if (useCard) {
        if (!G.powers[pending.holder].cards.includes("vq-045")) return INVALID_MOVE;
        removeCardFromHand(G, pending.holder, "vq-045");
        discardCard(G, pending.holder, "vq-045", true);
    }
    eventsOf(ctx).endStage();
    resolvePendingNavigation(G, ctx, useCard);
};

/** #45 Scurvy option 1 response: play the card for -1 or decline. */
export const respondNavigation = (
    G: VQGame, ctx: Ctx, args?: {choice?: string; play?: boolean; useCard?: boolean},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavigation;
    if (pending === undefined) return INVALID_MOVE;
    const choice = args?.choice ?? (args as {action?: string} | undefined)?.action;
    const useCard = choice !== undefined
        ? ["play", "penalty", "scurvy", "use", "yes", "card"].includes(choice)
        : args?.play !== false && args?.useCard !== false;
    return finishNavigationResponse(G, ctx, useCard);
};

export const chooseNavigationResponse = respondNavigation;

export const declineNavigationResponse = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE =>
    finishNavigationResponse(G, ctx, false);

/** #102 Sir Edward Stafford response: cancel Walsingham. */
export const cancelWalsingham = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    const p = power(G, ctx);
    const state = G.espionage;
    const fresh = state?.walsingham !== undefined && G.pendingEspionage === undefined &&
        state.walsinghamImpulse === G.impulse;
    if (!G.powers[p].cards.includes("vq-102") || !fresh) return INVALID_MOVE;
    removeCardFromHand(G, p, "vq-102");
    discardCard(G, p, "vq-102", true);
    delete state!.walsingham;
    pushLog(G, `Sir Edward Stafford cancels Walsingham for ${powerLabel(p)}.`);
};

export const maryInfluence = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    const p = power(G, ctx);
    const mary = G.royals.find((royal) => royal.id === "maryScots");
    if (!G.powers[p].cards.includes("vq-089") || G.espionage?.mary === "dead" || mary?.alive === false) return INVALID_MOVE;
    awardMinorInfluence(G, "france", "scotland", 4);
    removeCardFromHand(G, p, "vq-089");
    discardCard(G, p, "vq-089", true);
    pushLog(G, `Mary Queen of Scots adds 4 French influence in Scotland.`);
    offerBorderReivers(G, ctx, false);
};

const rollDragutFalls = (G: VQGame, ctx: Ctx, p: Power): boolean => {
    if (!G.powers[p].cards.includes("vq-011") || G.leaders.dragut === undefined ||
        G.leaders.dragut.location === "pool" || G.dragutFought !== true) return false;
    removeCardFromHand(G, p, "vq-011");
    discardCard(G, p, "vq-011", true);
    delete G.dragutFought;
    const dragut = G.leaders.dragut;
    if (G.spaces[dragut.location] !== undefined) {
        G.spaces[dragut.location].leaders = G.spaces[dragut.location].leaders.filter((id) => id !== "dragut");
    } else if (G.seaZones[dragut.location as keyof VQGame["seaZones"]] !== undefined) {
        G.seaZones[dragut.location as keyof VQGame["seaZones"]].leaders =
            G.seaZones[dragut.location as keyof VQGame["seaZones"]].leaders.filter((id) => id !== "dragut");
    }
    const roll = die(ctx, 6);
    G.lastRolls = `Dragut Falls: ${roll}`;
    if (roll >= 4) {
        delete G.leaders.dragut;
        G.leaders.uluchAli = {id: "uluchAli", location: "pool", returnTurn: G.year + 1};
        removeCardFromGame(G, "vq-011");
        pushLog(G, `${G.lastRolls} — Dragut dies; Uluch Ali returns next turn.`);
    } else {
        G.leaders.dragut = {id: "dragut", location: "pool", returnTurn: G.year + 1};
        pushLog(G, `${G.lastRolls} — Dragut returns next turn.`);
    }
    return true;
};

export const dragutFallsRoll = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (!rollDragutFalls(G, ctx, power(G, ctx))) return INVALID_MOVE;
};

export const endPhaseTurn = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "endPhaseTurn")) return INVALID_MOVE;
    if (ctx.phase !== "cardDraw" && ctx.phase !== "diplomacy" && ctx.phase !== "spring") {
        return INVALID_MOVE;
    }
    if (ctx.phase === "spring" && (homeCardChoiceRequired(G, power(G, ctx)) ||
        hreReligiousPreferenceRequired(G, power(G, ctx)))) {
        return INVALID_MOVE;
    }
    // Safe fallback: ending the Spring turn without choosing a port places any
    // remaining returning naval leader in its first legal home port.
    if (ctx.phase === "spring") autoPlaceNavalLeaderArrivals(G, power(G, ctx));
    // Safe fallback: ending the Spring turn without choosing Orange's fate
    // places him in the Protestant capital automatically.
    if (ctx.phase === "spring") autoResolveOrangeArrival(G);
    // Safe fallback: leaving Card Draw without a choice keeps the automatic
    // winter attrition composition and return moves.
    if (ctx.phase === "cardDraw") {
        autoResolveWinterLossChoices(G, power(G, ctx));
        autoResolveWinterNavalLossChoices(G, power(G, ctx));
        autoResolveWinterReturnChoices(G, power(G, ctx));
        autoResolveWinterCaptainChoices(G, power(G, ctx));
        autoResolveMoriscoUnrest(G, power(G, ctx));
    }
    eventsOf(ctx).endTurn();
};

export const setTreasureFleetEscorts = (G: VQGame, ctx: Ctx, args: {count: number}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "spring" || power(G, ctx) !== "spain") return INVALID_MOVE;
    const count = Number(args.count);
    const current = G.treasureFleetEscorts ?? 0;
    if (!Number.isInteger(count) || count < 0 || count > 2) return INVALID_MOVE;
    // Rule 10.1: galleons may move "from home ports to the Treasure Fleet
    // Escorts box ... or vice versa (but not in both directions in the same
    // turn)".  Record which direction this Spring used.
    const direction: "in" | "out" = count > current ? "in" : "out";
    if (count !== current) {
        if (G.treasureFleetDirection !== undefined && G.treasureFleetDirection !== direction) return INVALID_MOVE;
        G.treasureFleetDirection = direction;
    }
    if (count > current) {
        let need = count - current;
        for (const id of ["seville", "corunna", "lisbon"]) {
            const stack = G.spaces[id]?.naval.spain;
            if (stack === undefined) continue;
            const take = Math.min(need, stack.galleon);
            stack.galleon -= take;
            need -= take;
            if (stack.galleon + stack.galley + stack.racebuilt + stack.corsair === 0) delete G.spaces[id].naval.spain;
            if (need === 0) break;
        }
        if (need > 0) return INVALID_MOVE;
    } else if (count < current) {
        const port = ["seville", "corunna", "lisbon"].find((id) => G.spaces[id].control === "spain");
        if (port === undefined) return INVALID_MOVE;
        const stack = G.spaces[port].naval.spain ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
        stack.galleon += current - count;
        G.spaces[port].naval.spain = stack;
    }
    G.treasureFleetEscorts = count;
    pushLog(G, `Spain assigns ${count} galleon(s) to Treasure Fleet escort.`);
};

export const placeSeaCaptainLeader = (G: VQGame, ctx: Ctx, args: {captain: string; port: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "spring" || power(G, ctx) !== "england") return INVALID_MOVE;
    const leaderId = SEA_CAPTAIN_LEADER_BY_CAPTAIN[args.captain];
    const captain = seaCaptainById(args.captain);
    const port = G.spaces[args.port];
    if (leaderId === undefined || captain === undefined || captain.turn > G.year ||
        !G.powers.england.seaCaptains.includes(args.captain) || G.leaders[leaderId] !== undefined ||
        port === undefined || port.control !== "england" || !spaceHomes(SPACE_BY_ID[args.port]!).includes("england") ||
        !isPort(args.port) || navalCount(port.naval.england) === 0) return INVALID_MOVE;
    G.powers.england.seaCaptains = G.powers.england.seaCaptains.filter((id) => id !== args.captain);
    G.leaders[leaderId] = {id: leaderId, location: args.port};
    port.leaders.push(leaderId);
    pushLog(G, `England places ${captain.nameEn} as a naval leader in ${SPACE_BY_ID[args.port].name}.`);
};

// --------------------------------------------------------------------------
// Diplomacy
// --------------------------------------------------------------------------

export const declareWar = (G: VQGame, ctx: Ctx, args: { target: Power }): void | typeof INVALID_MOVE => {
    if (moveError(G, "declareWar", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const target = args.target;
    if (!isPower(target) || !canDeclareWar(G, p, target)) {
        return INVALID_MOVE;
    }
    const cost = warCost(G, p, target);
    if (!payWarCost(G, p, cost)) {
        return INVALID_MOVE;
    }
    if (G.majorInfluence?.[target] && ownerOf(G, target) === undefined) resolveMajorDiplomacy(G, ctx, target, p);
    setWar(G, p, target, ctx);
    pushLog(G, `${powerLabel(p)} pays ${cost} CP for the declaration of war.`);
};

export const declareWarMinor = (G: VQGame, ctx: Ctx, args: { target: MinorPower }): void | typeof INVALID_MOVE => {
    if (moveError(G, "declareWarMinor", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const target = args.target;
    if (!minorAvailable(G, target)) {
        return INVALID_MOVE;
    }
    if (!MINOR_POWERS.includes(target) || G.powers[p].warsMinors.includes(target) ||
        POWERS.some((major) => G.powers[major].alliedMinors.includes(target)) ||
        G.minorInfluenceBlocked[p].includes(target)) {
        return INVALID_MOVE;
    }
    // Rule 9.4: the cost comes from the same Diplomatic Status Chart box as a
    // major-power declaration; boxes reading "N/A" or "Possible Ally" forbid it.
    const cost = minorWarCost(G, p, target);
    if (cost === undefined || !payWarCost(G, p, cost)) {
        return INVALID_MOVE;
    }
    G.powers[p].warsMinors.push(target);
    pushLog(G, `${powerLabel(p)} declares war on ${target} (${cost} CP).`);
    G.minorInfluenceBlocked[p].push(target);
    delete G.powers[p].influence[target];
    delete G.minorInfluenceDefaults[p][target];
    // Rule 9.4 step 4: the status check offers the winner Intervention (become
    // the minor's ally and go to war with the declarer) or Isolation (forfeit
    // the ally and stay at peace, passing the option to the runner-up).
    resolveMinorDiplomacy(G, ctx, target, {
        exclude: [p, ...MINOR_DIPLOMACY[target].deactivate],
        intervention: p,
    });
};

/**
 * Rule 24.2 step 2: a power at war with a just-activated minor chooses whether
 * to declare war on the activating major at no cost.  Declining displaces its
 * units from the spaces the minor controlled (12.5).
 */
export const respondMinorWarDeclaration = (G: VQGame, ctx: Ctx, args: {declare: boolean}): void | typeof INVALID_MOVE => {
    const pending = G.pendingMinorWarDeclarations;
    if (pending === undefined || args === undefined || typeof args.declare !== "boolean") return INVALID_MOVE;
    const power = pending.remaining[0];
    if (power === undefined || ctx.playerID !== ownerOf(G, power)) return INVALID_MOVE;
    resolveMinorWarDeclaration(G, ctx, power, args.declare);
};

/**
 * Rule 9.4 step 4: the winner of a minor's status check (or, after an
 * Isolation, the runner-up) chooses Intervention or Isolation.
 */
export const chooseMinorIntervention = (G: VQGame, ctx: Ctx, args: {choice: "intervene" | "isolate"}): void | typeof INVALID_MOVE => {
    const pending = G.pendingMinorIntervention;
    if (pending === undefined || (args?.choice !== "intervene" && args?.choice !== "isolate")) return INVALID_MOVE;
    const power = pending.remaining[0];
    if (power === undefined || ctx.playerID !== ownerOf(G, power)) return INVALID_MOVE;
    if (args.choice === "intervene") applyMinorIntervention(G, ctx, power);
    else setMinorIsolation(G, ctx, power);
};

export const chooseHreReplacement = (G: VQGame, ctx: Ctx, args: {choice: "regular" | "mercs" | "marker"}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy" || G.pendingHreReplacement === undefined) return INVALID_MOVE;
    if (ctx.playerID !== undefined && ownerOf(G, "hre") !== ctx.playerID) return INVALID_MOVE;
    if (!applyHreReplacement(G, args.choice)) return INVALID_MOVE;
};

export const chooseCatholicLeagueSpace = (G: VQGame, ctx: Ctx, args: {space: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy" || G.pendingCatholicLeague === undefined) return INVALID_MOVE;
    if (power(G, ctx) !== "spain") return INVALID_MOVE;
    if (ctx.playerID !== undefined && ownerOf(G, "spain") !== ctx.playerID) return INVALID_MOVE;
    if (!catholicLeagueSpaceOptions(G).includes(args.space)) return INVALID_MOVE;
    applyCatholicLeagueSpace(G, args.space);
};

/**
 * Spring Deployment port choice for a naval leader returning from the pool
 * (see arriveLeaders({interactive: true})). The chosen port must be one of the
 * options recorded when the choice was created and still be a friendly,
 * unsieged, unrest-free home port.
 */
export const chooseNavalLeaderPort = (G: VQGame, ctx: Ctx, args: {leader: string; port: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "spring") return INVALID_MOVE;
    const pending = (G.navalLeaderArrivals ?? []).find((entry) => entry.leader === args.leader);
    if (pending === undefined) return INVALID_MOVE;
    if (power(G, ctx) !== pending.power) return INVALID_MOVE;
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, pending.power) !== ctx.playerID) return INVALID_MOVE;
    const space = G.spaces[args.port];
    if (space === undefined || !pending.ports.includes(args.port) || space.siege !== undefined || space.unrest ||
        !friendlyControlled(G, pending.power, args.port)) return INVALID_MOVE;
    G.navalLeaderArrivals = (G.navalLeaderArrivals ?? []).filter((entry) => entry.leader !== args.leader);
    if (G.navalLeaderArrivals.length === 0) delete G.navalLeaderArrivals;
    space.leaders.push(args.leader);
    G.leaders[args.leader] = {id: args.leader, location: args.port};
    pushLog(G, `${LEADER_BY_ID[args.leader]?.name ?? args.leader} arrives in ${SPACE_BY_ID[args.port].name}.`);
    if (!(G.navalLeaderArrivals ?? []).some((entry) => entry.power === pending.power)) eventsOf(ctx).endStage();
};

/**
 * Tournament scenario: Protestant player resolves William of Orange's arrival.
 * `place: true`  — place him in the Protestant capital (La Rochelle).
 * `place: false` — hold him back in the pool so he can lead a rebellion.
 */
export const chooseOrangePlacement = (G: VQGame, ctx: Ctx, args: {place: boolean}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "spring") return INVALID_MOVE;
    if (!G.orangeArrivalPending) return INVALID_MOVE;
    if (power(G, ctx) !== "protestant") return INVALID_MOVE;
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, "protestant") !== ctx.playerID) return INVALID_MOVE;
    delete G.orangeArrivalPending;
    if (args.place) {
        const cap = capitalOf(G, "protestant");
        if (cap !== undefined && G.spaces[cap] !== undefined && friendlyControlled(G, "protestant", cap) && !G.spaces[cap].unrest) {
            placeArrivingLeader(G, "orange", cap);
        } else {
            // No friendly capital available; keep him in pool for later auto-placement.
            pushLog(G, "William of Orange arrives but finds no friendly capital; he stays in the pool.");
        }
    } else {
        pushLog(G, "William of Orange is held back and may lead a Protestant rebellion.");
    }
    eventsOf(ctx).endStage();
};

const WINTER_LOSS_KIND_NAMES: Record<"regular" | "merc" | "cav", string> = {
    regular: "regular",
    merc: "mercenary",
    cav: "cavalry",
};

const WINTER_NAVAL_KIND_NAMES: Record<NavalKind, string> = {
    galley: "galley",
    galleon: "galleon",
    racebuilt: "race-built galleon",
    corsair: "corsair",
};

/** True while this power still has a winter loss confirmation pending. */
const winterLossChoicesRemain = (G: VQGame, p: Power): boolean =>
    (G.winterLossChoices ?? []).some((entry) => entry.power === p) ||
    (G.winterNavalLossChoices ?? []).some((entry) => entry.power === p);

/**
 * Card Draw confirmation of a winter attrition loss.  The automatic losses
 * (mercenary, then cavalry, then regular) are already applied; `kind` replaces
 * them with the same number of the chosen type from the surviving stack.
 * Passing `kind: "auto"` keeps the automatic composition.  A stack eliminated
 * for want of winter quarters has no survivors, so only "auto" is legal and
 * simply confirms the automatic composition.  A `confirmOnly` record (the
 * Morisco regulars removed with card #28) likewise accepts only "auto": those
 * units left play with the card and cannot be exchanged for other types.
 */
export const chooseWinterLoss = (G: VQGame, ctx: Ctx, args: {space: string; kind: LandKind | "auto"}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseWinterLoss", args)) return INVALID_MOVE;
    const p = power(G, ctx);
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, p) !== ctx.playerID) return INVALID_MOVE;
    const pending = (G.winterLossChoices ?? []).find((entry) => entry.power === p && entry.space === args.space);
    if (pending === undefined) return INVALID_MOVE;
    const controller = pending.controller ?? p;
    if (args.kind !== "auto") {
        if (pending.confirmOnly) return INVALID_MOVE;
        if (args.kind !== "regular" && args.kind !== "merc" && args.kind !== "cav") return INVALID_MOVE;
        const stack = G.spaces[args.space]?.land[controller];
        if (stack === undefined || stack[args.kind] < pending.amount) return INVALID_MOVE;
        // Put the automatic losses back, then take the chosen type instead.
        if (pending.removed.sources !== undefined) {
            addLandSourceCounts(stack, controller, args.space,
                pending.removed.sources.map((source) => ({...source})));
        }
        for (const kind of ["regular", "merc", "cav"] as const) stack[kind] += pending.removed[kind];
        takeLandUnitsFromStack(G, args.space, controller, args.kind, pending.amount);
        cleanupLand(G, args.space, controller);
        pushLog(G, `${controller === p ? powerLabel(p) : controllerLabel(controller)} loses ${pending.amount} ${WINTER_LOSS_KIND_NAMES[args.kind]} unit(s) in ${SPACE_BY_ID[args.space].name} to winter attrition.`);
    } else if (pending.confirmOnly) {
        pushLog(G, `${powerLabel(p)} confirms the Morisco removal in ${SPACE_BY_ID[args.space].name}.`);
    } else {
        pushLog(G, `${powerLabel(p)} keeps the automatic winter losses in ${SPACE_BY_ID[args.space].name}.`);
    }
    G.winterLossChoices = (G.winterLossChoices ?? []).filter((entry) => entry !== pending);
    if (G.winterLossChoices.length === 0) delete G.winterLossChoices;
    if (!winterLossChoicesRemain(G, p)) eventsOf(ctx).endStage();
};

/**
 * Card Draw confirmation of a no-port naval winter loss. Rule 20.4 already
 * eliminated the whole squadron when it could not return to a port; `kind`
 * declares which ship type the owner attributes the loss to, and "auto" keeps
 * the automatic composition. The elimination itself cannot be reversed.
 */
export const chooseWinterNavalLoss = (G: VQGame, ctx: Ctx, args: {zone: string; kind: NavalKind | "auto"}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseWinterNavalLoss", args)) return INVALID_MOVE;
    const p = power(G, ctx);
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, p) !== ctx.playerID) return INVALID_MOVE;
    const pending = (G.winterNavalLossChoices ?? []).find((entry) => entry.power === p && entry.zone === args.zone);
    if (pending === undefined) return INVALID_MOVE;
    const zoneName = SEA_ZONE_BY_ID[args.zone as keyof typeof SEA_ZONE_BY_ID]?.name ?? args.zone;
    if (args.kind !== "auto") {
        if (args.kind !== "galley" && args.kind !== "galleon" && args.kind !== "racebuilt" && args.kind !== "corsair") {
            return INVALID_MOVE;
        }
        if (pending.removed[args.kind] <= 0) return INVALID_MOVE;
        pushLog(G, `${powerLabel(p)} records ${pending.removed[args.kind]} ${WINTER_NAVAL_KIND_NAMES[args.kind]} unit(s) lost in ${zoneName} with no winter port.`);
    } else {
        pushLog(G, `${powerLabel(p)} keeps the automatic winter naval losses in ${zoneName}.`);
    }
    G.winterNavalLossChoices = (G.winterNavalLossChoices ?? []).filter((entry) => entry !== pending);
    if (G.winterNavalLossChoices.length === 0) delete G.winterNavalLossChoices;
    if (!winterLossChoicesRemain(G, p)) eventsOf(ctx).endStage();
};

/**
 * Card Draw revision of a winter land return (rule 20.4).  The automatic move
 * is already on the board; this replaces it with the destination and, for an
 * overstacked fortress, the units the owner prefers.  Ending the Card Draw
 * turn instead keeps the automatic move.
 */
export const chooseWinterReturn = (
    G: VQGame, ctx: Ctx,
    args: {id: number; to: string; units?: {regular: number; merc: number; cav: number}},
): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseWinterReturn", args)) return INVALID_MOVE;
    const p = power(G, ctx);
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, p) !== ctx.playerID) return INVALID_MOVE;
    if (!applyWinterLandReturnChoice(G, p, Number(args.id), args.to, args.units)) return INVALID_MOVE;
    if (!winterLossChoicesRemain(G, p)) eventsOf(ctx).endStage();
};

/**
 * Card Draw revision of a winter naval return (rule 20.4): move the squadron
 * to another equidistant port or split it among any of them.  Ending the Card
 * Draw turn keeps the current distribution.
 */
export const chooseWinterNavalReturn = (
    G: VQGame, ctx: Ctx, args: {id: number; port?: string; allocation?: WinterNavalAllocation},
): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseWinterNavalReturn", args)) return INVALID_MOVE;
    const p = power(G, ctx);
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, p) !== ctx.playerID) return INVALID_MOVE;
    const choice: string | WinterNavalAllocation | undefined = args.allocation !== undefined ? args.allocation : args.port;
    if (typeof choice !== "string" && (choice === null || typeof choice !== "object" || Array.isArray(choice))) return INVALID_MOVE;
    if (!applyWinterNavalReturnChoice(G, p, Number(args.id), choice)) return INVALID_MOVE;
    if (!winterLossChoicesRemain(G, p)) eventsOf(ctx).endStage();
};

/**
 * Card Draw revision of a Rule 20.4 World Map winter return: switch an
 * expedition between its entry zone and a reachable colony.  Ending the Card
 * Draw turn instead keeps the automatic destination.
 */
export const chooseWinterCaptainReturn = (
    G: VQGame, ctx: Ctx, args: {id: number; destination: string},
): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseWinterCaptainReturn", args)) return INVALID_MOVE;
    const p = power(G, ctx);
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, p) !== ctx.playerID) return INVALID_MOVE;
    if (!applyWinterCaptainReturnChoice(G, p, Number(args.id), args.destination)) return INVALID_MOVE;
    if (!winterLossChoicesRemain(G, p)) eventsOf(ctx).endStage();
};

/**
 * Rule 20.4: Don John may switch into an Army Leader and return to either
 * Spanish capital instead of wintering in a port with his fleet.  The
 * automatic result keeps him a naval leader in the port; skipping keeps it.
 */
export const chooseDonJohnReturn = (G: VQGame, ctx: Ctx, args: {capital: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseDonJohnReturn", args)) return INVALID_MOVE;
    const pending = G.pendingDonJohnReturn;
    if (pending === undefined || !pending.capitals.includes(args.capital)) return INVALID_MOVE;
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, "spain") !== ctx.playerID) return INVALID_MOVE;
    if (!applyDonJohnReturn(G, args.capital)) return INVALID_MOVE;
    pushLog(G, `Don John of Austria switches to an army leader and winters in ${SPACE_BY_ID[args.capital].name} (rule 20.4).`);
    if (!winterLossChoicesRemain(G, "spain")) eventsOf(ctx).endStage();
};

/**
 * Rule 20.1: during Card Draw the Ottoman's owner replaces the automatic pair
 * of winter Unrest markers with any two unoccupied spaces within two of the
 * Morisco unit.  In 2-4 player games the Ottoman is England's activated ally,
 * so `ownerOf` puts this stage in front of the English seat.  Ending the Card
 * Draw turn keeps the automatic pair.
 */
export const chooseMoriscoUnrest = (G: VQGame, ctx: Ctx, args: {spaces: string[]}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "cardDraw") return INVALID_MOVE;
    if (moveError(G, "chooseMoriscoUnrest", args)) return INVALID_MOVE;
    const pending = G.pendingMoriscoUnrest;
    if (pending === undefined) return INVALID_MOVE;
    if (ctx.playerID !== undefined && ctx.playerID !== null && ownerOf(G, pending.power) !== ctx.playerID) return INVALID_MOVE;
    if (!applyMoriscoUnrestChoice(G, pending.power, args.spaces)) return INVALID_MOVE;
    if (!winterLossChoicesRemain(G, pending.power)) eventsOf(ctx).endStage();
};

export const makePeace = (G: VQGame, ctx: Ctx, args: { target: Power }): void | typeof INVALID_MOVE => {
    if (moveError(G, "makePeace", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    // A power with no seat cannot be a party to an agreement (Scenario Book
    // p. 13: an inactive major power is only drawn in by a declaration of war).
    if (!isPower(args.target) || ownerOf(G, args.target) === undefined) return INVALID_MOVE;
    if (!atWar(G, p, args.target)) {
        return INVALID_MOVE;
    }
    // Scenario Book pp. 7/10: the first turn's negotiations cannot end the
    // scenario's starting wars.
    if (peaceLockedThisTurn(G, p, args.target)) {
        return INVALID_MOVE;
    }
    if (catholicLeagueDealsBlocked(G, p, args.target)) {
        return INVALID_MOVE;
    }
    if ((p === "england" && args.target === "spain") || (p === "spain" && args.target === "england")) {
        return INVALID_MOVE;
    }
    clearWar(G, p, args.target);
    if (G.peaceMadeThisPhase === undefined) G.peaceMadeThisPhase = [];
    G.peaceMadeThisPhase.push([p, args.target]);
    pushLog(G, `${powerLabel(p)} and ${powerLabel(args.target)} end their war by agreement.`);
};

export const formAlliance = (G: VQGame, ctx: Ctx, args: { target: Power }): void | typeof INVALID_MOVE => {
    if (moveError(G, "formAlliance", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const t = args.target;
    if (!isPower(t) || p === t || atWar(G, p, t) || allied(G, p, t)) {
        return INVALID_MOVE;
    }
    // A power with no seat cannot be a party to an agreement.
    if (ownerOf(G, t) === undefined) return INVALID_MOVE;
    if (catholicLeagueDealsBlocked(G, p, t)) {
        return INVALID_MOVE;
    }
    if ((p === "spain" && t === "protestant") || (p === "protestant" && t === "spain")) {
        return INVALID_MOVE;
    }
    // Rule 9.2: Spain and England may not ally while the DOW cost between them
    // is 3 CP or less (including the Elizabeth-excommunication reduction).
    if ((p === "spain" && t === "england") || (p === "england" && t === "spain")) {
        if (warCost(G, p, t) <= 3) return INVALID_MOVE;
    }
    // Rule 9.2: "France may ally with Spain or the Protestant but not with
    // both these powers on the same turn" — check from either side.
    if (p === "france" || t === "france") {
        const other = p === "france" ? t : p;
        if ((other === "spain" || other === "protestant") &&
            G.powers.france.allies.includes(other === "spain" ? "protestant" : "spain")) {
            return INVALID_MOVE;
        }
    }
    G.powers[p].allies.push(t);
    G.powers[t].allies.push(p);
    pushLog(G, `${powerLabel(p)} and ${powerLabel(t)} form an alliance for this turn.`);
};

const giftEntry = (G: VQGame, from: Power, to: Power) => {
    const key = `${from}->${to}`;
    if (!G.diplomacyGifts) G.diplomacyGifts = {};
    if (!G.diplomacyGifts[key]) G.diplomacyGifts[key] = {cards: 0, treasures: 0, mercenaries: 0};
    return G.diplomacyGifts[key];
};

/**
 * Rule 9.1: a card/treasure/mercenary exchange is one-directional per turn.
 * Once the receiving power has given the active power an item of the same
 * kind, the active power may not give one back.
 */
const reciprocalGift = (G: VQGame, from: Power, to: Power, kind: "cards" | "treasures" | "mercenaries"): boolean =>
    (G.diplomacyGifts?.[`${to}->${from}`]?.[kind] ?? 0) > 0;

/**
 * Yield political control of one space (rule 9.1).  Only the four printed
 * cases are binding:
 *  (a) returning the space to its Home power,
 *  (b) French spaces exchanged between France and the Protestant,
 *  (c) Netherlands spaces exchanged between Spain and the Protestant,
 *  (d) an Independent home space adjacent / in the same sea zone as a Home
 *      space of the receiving power.
 * Occupying units are displaced (12.5).
 */
export const yieldSpace = (G: VQGame, ctx: Ctx, args: {target: Power; space: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "yieldSpace", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    const target = args.target;
    const state = G.spaces[args.space];
    const def = SPACE_BY_ID[args.space];
    if (!isPower(target) || target === p || state === undefined || def === undefined) return INVALID_MOVE;
    if (ownerOf(G, target) === undefined) return INVALID_MOVE;
    if (catholicLeagueDealsBlocked(G, p, target)) return INVALID_MOVE;
    if (!canYieldSpace(G, p, target, args.space)) return INVALID_MOVE;
    state.control = target;
    displaceNonFriendlyUnits(G, target, [args.space]);
    pushLog(G, `${powerLabel(p)} yields control of ${def.name} to ${powerLabel(target)}.`);
};

/**
 * Rule 9.1: a captured army leader may be returned by agreement (without the
 * random-card ransom of 9.3).  The leader returns to his capital when
 * possible, otherwise to a friendly home key.
 */
export const returnCapturedLeader = (G: VQGame, ctx: Ctx, args: {leaderId: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "returnCapturedLeader", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    const def = LEADER_BY_ID[args.leaderId];
    const state = G.leaders[args.leaderId];
    if (def === undefined || state === undefined || state.location !== "captured") return INVALID_MOVE;
    if (state.capturedBy !== undefined && state.capturedBy !== p) return INVALID_MOVE;
    const destination = capitalSpacesFor(G, def.power).find((id) => G.spaces[id]?.control === def.power) ??
        SPACES.find((space) => space.kind === "key" && spaceHomes(space).includes(def.power) &&
            G.spaces[space.id]?.control === def.power && !G.spaces[space.id].unrest)?.id;
    if (destination === undefined) return INVALID_MOVE;
    G.leaders[args.leaderId] = {id: args.leaderId, location: destination};
    if (!G.spaces[destination].leaders.includes(args.leaderId)) G.spaces[destination].leaders.push(args.leaderId);
    pushLog(G, `${powerLabel(p)} returns ${def.name} to ${powerLabel(def.power)} in ${SPACE_BY_ID[destination].name}.`);
};

export const giveRandomCard = (G: VQGame, ctx: Ctx, args: {target: Power}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    if (!isPower(args.target) || args.target === p || ownerOf(G, args.target) === undefined ||
        atWar(G, p, args.target)) return INVALID_MOVE;
    // Scenario Book p. 12: a player may never award a card draw from one of
    // his powers to the other.
    if (samePlayer(G, p, args.target)) return INVALID_MOVE;
    const entry = giftEntry(G, p, args.target);
    if (entry.cards >= 2 || reciprocalGift(G, p, args.target, "cards")) return INVALID_MOVE;
    const candidates = losableHandCards(G, p);
    if (candidates.length === 0) return INVALID_MOVE;
    const card = candidates[Math.min(candidates.length - 1, Math.max(0, randomSelection(ctx, candidates.length) - 1))];
    G.powers[p].cards = G.powers[p].cards.filter((id) => id !== card);
    G.powers[args.target].cards.push(card);
    entry.cards += 1;
    pushLog(G, `${powerLabel(p)} gives a random card to ${powerLabel(args.target)}.`);
};

export const giveMercenary = (G: VQGame, ctx: Ctx, args: {target: Power; space?: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    if (!isPower(args.target) || args.target === p || ownerOf(G, args.target) === undefined ||
        atWar(G, p, args.target)) return INVALID_MOVE;
    // Scenario Book p. 12: a player may never award mercenaries from one of his
    // powers to the other.
    if (samePlayer(G, p, args.target)) return INVALID_MOVE;
    // Rule 9.1: the Ottoman may not give mercenaries, and neither the Ottoman
    // nor the Holy Roman Empire may receive them.
    if (p === "ottoman" || args.target === "ottoman" || args.target === "hre") return INVALID_MOVE;
    const entry = giftEntry(G, p, args.target);
    if (entry.mercenaries >= 4 || reciprocalGift(G, p, args.target, "mercenaries")) return INVALID_MOVE;
    // Rule 17.1: the gift uses one of the receiver's own land counters, so
    // the receiver must have room in its unified force pool.  Receiving
    // mercenaries are placed in the receiver's capital (either capital for
    // Spain/Protestant), which must be friendly and free of unrest.
    const capital = capitalSpacesFor(G, args.target).find((id) => G.spaces[id]?.control === args.target && !G.spaces[id].unrest);
    if (capital === undefined || landPoolRoom(G, args.target) < 1) return INVALID_MOVE;
    // The HRE may pay from its Mercenaries for Hire track; otherwise the
    // counter comes from one selected space on the map.
    const fromTrack = p === "hre" && (G.mercenariesForHire ?? 0) > 0 && (args.space === undefined || G.spaces[args.space]?.land.hre?.merc === undefined);
    if (fromTrack) {
        G.mercenariesForHire = (G.mercenariesForHire ?? 0) - 1;
    } else {
        const source = args.space !== undefined ? G.spaces[args.space]?.land[p] : undefined;
        if (source === undefined || source.merc < 1) return INVALID_MOVE;
        source.merc -= 1;
        if (landCount(source) === 0) delete G.spaces[args.space!].land[p];
    }
    ensureLand(G, capital, args.target).merc += 1;
    entry.mercenaries += 1;
    pushLog(G, `${powerLabel(p)} gives a mercenary to ${powerLabel(args.target)} in ${SPACE_BY_ID[capital].name}.`);
};

export const giveTreasure = (G: VQGame, ctx: Ctx, args: {target: Power; index?: number}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    if (!isPower(args.target) || args.target === p || ownerOf(G, args.target) === undefined ||
        atWar(G, p, args.target)) return INVALID_MOVE;
    const entry = giftEntry(G, p, args.target);
    if (entry.treasures >= 2 || reciprocalGift(G, p, args.target, "treasures")) return INVALID_MOVE;
    const treasures = G.powers[p].treasures;
    if (treasures.length === 0) return INVALID_MOVE;
    // Rule 9.1: the treasure is drawn at random, never chosen.
    const value = treasures.splice(Math.min(treasures.length - 1, Math.max(0, randomSelection(ctx, treasures.length) - 1)), 1)[0];
    G.powers[args.target].treasures.push(value);
    entry.treasures += 1;
    pushLog(G, `${powerLabel(p)} gives a treasure to ${powerLabel(args.target)}.`);
};

export const loanNaval = (G: VQGame, ctx: Ctx, args: {target: Power; fromPort: string; toPort: string; kind: "galley" | "galleon" | "racebuilt"; leader?: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "diplomacy") return INVALID_MOVE;
    const p = power(G, ctx);
    if (!isPower(args.target) || args.target === p || ownerOf(G, args.target) === undefined ||
        !allied(G, p, args.target) ||
        G.spaces[args.fromPort]?.control !== p || G.spaces[args.toPort]?.control !== args.target ||
        !seaPathBetweenPorts(args.fromPort, args.toPort)) return INVALID_MOVE;
    if ((G.loanedNaval ?? []).some((loan) =>
        (loan.lender === p && loan.borrower === args.target) || (loan.lender === args.target && loan.borrower === p))) return INVALID_MOVE;
    if (args.leader !== undefined) {
        const leader = G.leaders[args.leader];
        if (leader === undefined || leader.location !== args.fromPort || leaderPower(G, args.leader) !== p ||
            !leaderIsNaval(args.leader)) return INVALID_MOVE;
    }
    const source = G.spaces[args.fromPort].naval[p];
    if (source === undefined || source[args.kind] < 1) return INVALID_MOVE;
    const provenance = takeNavalUnitsFromStack(G, args.fromPort, p, args.kind, 1);
    const loaned = provenance[0];
    if (loaned === undefined) return INVALID_MOVE;
    cleanupNaval(G, args.fromPort, p);
    addNavalUnitsWithSource(G, args.toPort, args.target, args.kind, 1, loaned.owner, loaned.origin);
    if (args.leader !== undefined) {
        moveLeaders(G, args.fromPort, args.toPort, [args.leader]);
        G.leaders[args.leader].loanedTo = args.target;
    }
    G.loanedNaval = [...(G.loanedNaval ?? []), {lender: p, borrower: args.target, kind: args.kind, fromPort: args.fromPort, toPort: args.toPort,
        ...(loaned.origin !== undefined ? {origin: loaned.origin} : {}),
        ...(args.leader !== undefined ? {leader: args.leader} : {})}];
    pushLog(G, `${powerLabel(p)} loans one ${args.kind} to ${powerLabel(args.target)}.`);
};

export const proposeBetroth = (G: VQGame, ctx: Ctx, args: { male: string; female: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "proposeBetroth", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy") {
        return INVALID_MOVE;
    }
    if (G.pendingBetrothal !== null) {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    // Rule 21: only the five non-Ottoman powers have a royal marriage pool.
    if (p === "ottoman") {
        return INVALID_MOVE;
    }
    const male = G.royals.find((r) => r.id === args.male);
    const female = G.royals.find((r) => r.id === args.female);
    if (male === undefined || female === undefined || male.gender !== "male" || female.gender !== "female") {
        return INVALID_MOVE;
    }
    if (!royalAvailable(male) || !royalAvailable(female) || (male.turn ?? 1) > G.year || (female.turn ?? 1) > G.year) {
        return INVALID_MOVE;
    }
    // A royal can only carry one betrothal.  Rule 21 resolves every recorded
    // betrothal in the Marriage Phase, so a second one for the same royal
    // would marry them twice (and the Virgin Queen jilt would only break the
    // first).  `negotiation.ts` already enforces this for deal terms.
    if (G.betrothals.some((entry) => entry.male === male.id || entry.female === female.id)) {
        return INVALID_MOVE;
    }
    // #95: Louise is treated as a royal of the power that played the card.
    const louiseMarriage = female.id === "louiseLorraine";
    const attachedLouise = louiseMarriage && G.louiseAttachment?.power === female.power &&
        G.louiseAttachment.available;
    if (male.family !== undefined && male.family === female.family) {
        return INVALID_MOVE;
    }
    if (atWar(G, male.power, female.power)) {
        return INVALID_MOVE;
    }
    if (p !== male.power && p !== female.power) {
        return INVALID_MOVE;
    }
    if (male.power === female.power) {
        G.betrothals.push({male: male.id, female: female.id, ...(attachedLouise ? {louiseAttached: true} : {})});
        if (attachedLouise) G.louiseAttachment!.available = false;
        pushLog(G, `${powerLabel(p)} announces the marriage of ${male.name} and ${female.name}.`);
        // Rule 21: Mary Queen of Scots' wedding is resolved during the
        // Diplomacy Phase instead of the Marriage Resolution Phase.
        resolveImmediateBetrothals(G, ctx);
        return;
    }
    const target = male.power === p ? female.power : male.power;
    if (catholicLeagueDealsBlocked(G, p, target)) {
        return INVALID_MOVE;
    }
    if (target === "hre" && G.playerPowers && ownerOf(G, "hre") === undefined) {
        const influence = G.majorInfluence?.hre?.[p] ?? 0;
        if (influence < 1) return INVALID_MOVE;
        G.majorInfluence!.hre![p] = influence - 1;
        G.betrothals.push({male: male.id, female: female.id, ...(attachedLouise ? {louiseAttached: true} : {})});
        if (attachedLouise) G.louiseAttachment!.available = false;
        pushLog(G, `${powerLabel(p)} spends 1 HRE influence to arrange a marriage between ${male.name} and ${female.name}.`);
        resolveImmediateBetrothals(G, ctx);
        return;
    }
    const targetPlayerID = ownerOf(G, target);
    if (targetPlayerID === undefined) return INVALID_MOVE;
    G.pendingBetrothal = {male: male.id, female: female.id, proposer: p, target,
        ...(attachedLouise ? {louiseAttached: true} : {})};
    pushLog(G, `${powerLabel(p)} proposes a marriage between ${male.name} and ${female.name}.`);
    eventsOf(ctx).setActivePlayers({value: {[targetPlayerID]: "respondBetroth"}});
};

export const acceptBetroth = (G: VQGame, _ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "acceptBetroth")) return INVALID_MOVE;
    if (G.pendingBetrothal === null) {
        return INVALID_MOVE;
    }
    if (_ctx.playerID !== undefined && ownerOf(G, G.pendingBetrothal.target) !== _ctx.playerID) return INVALID_MOVE;
    const {male, female, louiseAttached} = G.pendingBetrothal;
    const maleDef = G.royals.find((r) => r.id === male);
    const femaleDef = G.royals.find((r) => r.id === female);
    // Safety net: the proposer's royal may have been betrothed to someone else
    // between the offer and this acceptance (another deal, or an immediate
    // Mary Queen of Scots wedding).
    if (G.betrothals.some((entry) => entry.male === male || entry.female === female)) {
        G.pendingBetrothal = null;
        eventsOf(_ctx).endStage();
        pushLog(G, `${maleDef?.name ?? male} is no longer free to marry; the proposal lapses.`);
        return;
    }
    G.betrothals.push({male, female, ...(louiseAttached ? {louiseAttached: true} : {})});
    if (louiseAttached && G.louiseAttachment !== undefined) {
        // The attached marriage is the one use of #95 this Diplomacy Phase.
        G.louiseAttachment.available = false;
    }
    G.pendingBetrothal = null;
    eventsOf(_ctx).endStage();
    pushLog(G, `${maleDef?.name ?? male} and ${femaleDef?.name ?? female} are betrothed.`);
    // Rule 21: Mary Queen of Scots' wedding is resolved during the Diplomacy
    // Phase, immediately after the betrothal is confirmed.
    resolveImmediateBetrothals(G, _ctx);
};

export const rejectBetroth = (G: VQGame, _ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "rejectBetroth")) return INVALID_MOVE;
    if (G.pendingBetrothal === null) {
        return INVALID_MOVE;
    }
    if (_ctx.playerID !== undefined && ownerOf(G, G.pendingBetrothal.target) !== _ctx.playerID) return INVALID_MOVE;
    const {proposer} = G.pendingBetrothal;
    G.pendingBetrothal = null;
    eventsOf(_ctx).endStage();
    pushLog(G, `${powerLabel(proposer)}'s marriage proposal was rejected.`);
};

export const ransom = (G: VQGame, ctx: Ctx, args: { leaderId: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "ransom", args)) return INVALID_MOVE;
    if (ctx.phase !== "diplomacy" && !(G.scenario === "tutorial" && ctx.phase === "cardDraw")) {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const def = LEADER_BY_ID[args.leaderId];
    const st = G.leaders[args.leaderId];
    const tutorialHreRansom = G.scenario === "tutorial" && p === "spain" && def?.power === "hre";
    if (def === undefined || st === undefined || (def.power !== p && !tutorialHreRansom) || st.location !== "captured") {
        return INVALID_MOVE;
    }
    // Rule 9.3 + 6.3: the ransom is a random "card" draw from the paying
    // power's hand, and the mixed-hand rule lets that draw take a treasure
    // when the hand holds at least as many treasures as cards.
    const paid = drawRandomMixedFromHand(G, ctx, p);
    if (paid === undefined) {
        return INVALID_MOVE;
    }
    const captor = st.capturedBy ?? (tutorialHreRansom ? "ottoman" : p);
    if (paid.kind === "card") {
        removeCardFromHand(G, p, paid.cardId);
        G.powers[captor].cards.push(paid.cardId);
    } else {
        G.powers[captor].treasures.push(paid.value);
    }
    // Rule 9.3: "Place that army leader in his capital if possible; if not
    // place him in a friendly home key."  The capital is the printed capital
    // only — `capitalOf` degrades to "any controlled key", which is the very
    // behaviour the fallback clause replaces.
    const ransomPower = tutorialHreRansom ? "hre" : p;
    const capital = capitalSpacesFor(G, ransomPower).find((id) => {
        const c = G.spaces[id]?.control;
        return c === ransomPower || (isPower(c) && allied(G, ransomPower, c));
    });
    const dest = capital ?? SPACES.find((def) =>
        def.kind === "key" && spaceHomes(def).includes(ransomPower) && G.spaces[def.id].control === ransomPower)?.id;
    if (dest === undefined) {
        return INVALID_MOVE;
    }
    G.leaders[args.leaderId] = {id: args.leaderId, location: dest};
    G.spaces[dest].leaders.push(args.leaderId);
    pushLog(G, `${def.name} is ransomed and returns to ${SPACE_BY_ID[dest].name}.`);
};

// --------------------------------------------------------------------------
// Spring Deployment
// --------------------------------------------------------------------------

/**
 * Secretly keep one Home card and place the rest face down on the power card
 * (rulebook 10).  The move is redacted in game.ts so the chosen card is not
 * revealed through the move log.  The Ottoman may skip this while Suleiman is
 * ruler, but may still choose to set a card aside voluntarily.
 */
export const chooseHomeCard = (G: VQGame, ctx: Ctx, args: {cardId: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseHomeCard", args)) return INVALID_MOVE;
    if (ctx.phase !== "spring") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const ps = G.powers[p];
    if (ps.homeCardChoiceDone) {
        return INVALID_MOVE;
    }
    const homeCards = G.powers[p].cards.filter((id) => cardById(id).kind === "home");
    if (homeCards.length <= 1 || !homeCards.includes(args.cardId)) {
        return INVALID_MOVE;
    }
    const setAside = homeCards.filter((id) => id !== args.cardId);
    for (const id of setAside) {
        removeCardFromHand(G, p, id);
    }
    ps.homeCardSetAside = setAside;
    ps.homeCardChoiceDone = true;
    pushLog(G, `${powerLabel(p)} keeps one Home card and sets ${setAside.length} face down on the power card.`);
};

export const chooseHreReligiousPreference = (G: VQGame, ctx: Ctx, args: {preference: HreReligiousPreference}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseHreReligiousPreference", args)) return INVALID_MOVE;
    if (ctx.phase !== "spring" || !hreReligiousPreferenceRequired(G, power(G, ctx)) ||
        !args || !Object.prototype.hasOwnProperty.call(HRE_RELIGIOUS_PREFERENCE_NAMES, args.preference)) return INVALID_MOVE;
    G.hreReligiousPreference = args.preference;
    G.hreReligiousPreferenceChosen = true;
    pushLog(G, "Holy Roman records its secret religious preference.");
};

export const springDeploy = (G: VQGame, ctx: Ctx, args: { from: string; to: string; units?: Partial<LandStack>; leaders?: string[]; path?: string[] }): void | typeof INVALID_MOVE => {
    if (moveError(G, "springDeploy", args)) return INVALID_MOVE;
    if (ctx.phase !== "spring") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    if (G.springDone.includes(p)) {
        return INVALID_MOVE;
    }
    const caps = capitalSpacesFor(G, p);
    if (!caps.includes(args.from) || G.spaces[args.from] === undefined) {
        return INVALID_MOVE;
    }
    if (!G.spaces[args.from] || (G.spaces[args.from].control !== p && !friendlyControlled(G, p, args.from))) {
        return INVALID_MOVE;
    }
    const to = args.to;
    if (G.spaces[to] === undefined || !friendlyControlled(G, p, to) || G.spaces[to].unrest) {
        return INVALID_MOVE;
    }
    if (G.scenario === "tutorial") {
        const available = G.spaces[args.from].land[p];
        if (!available) return INVALID_MOVE;
        const stack = args.units
            ? {regular: args.units.regular ?? 0, merc: args.units.merc ?? 0, cav: args.units.cav ?? 0}
            : {regular: available.regular, merc: available.merc, cav: available.cav};
        const availableLeaders = G.spaces[args.from].leaders.filter((id) => LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
        const leaders = args.leaders ?? availableLeaders.slice(0, 2);
        const capacity = formationCapacity(leaders);
        if (formationIssue(G, p, {from: args.from, to, units: stack, leaders})) return INVALID_MOVE;
        if (new Set(leaders).size !== leaders.length || leaders.some((id) => !availableLeaders.includes(id)) ||
            landCount(stack) < 1 || landCount(stack) > capacity || Object.entries(stack).some(([kind, count]) => count < 0 || !Number.isInteger(count) || count > available[kind as "regular" | "merc" | "cav"])) return INVALID_MOVE;
        const queue: {id: string; crossedSea: boolean}[] = [{id: args.from, crossedSea: false}];
        const seen = new Set<string>();
        let reachable = false;
        while (queue.length) {
            const current = queue.shift()!;
            if (current.id === to) {reachable = true; break;}
            const key = `${current.id}:${current.crossedSea}`;
            if (seen.has(key)) continue;
            seen.add(key);
            for (const neighbor of LAND_NEIGHBORS[current.id] ?? []) {
                if (!neighbor.pass && tutorialSpaceAllowed(neighbor.id) && friendlyControlled(G, p, neighbor.id) && !G.spaces[neighbor.id].unrest &&
                    ownersWithLand(G, neighbor.id).every((owner) => friendlyController(G, p, owner))) queue.push({id: neighbor.id, crossedSea: current.crossedSea});
            }
            if (!current.crossedSea && landCount(stack) <= 5) {
                for (const zone of portZones(current.id)) {
                    const occupied = zonePorts(zone).some((port) => ownersWithNaval(G, port).some((owner) => owner !== p));
                    if (occupied || ownersWithNaval(G, zone).some((owner) => owner !== p)) continue;
                    for (const port of zonePorts(zone)) {
                        if (tutorialSpaceAllowed(port) && friendlyControlled(G, p, port) && !G.spaces[port].unrest) queue.push({id: port, crossedSea: true});
                    }
                }
            }
        }
        if (!reachable) return INVALID_MOVE;
        const target = ensureLand(G, to, p);
        moveLandWithWalloons(available, target, stack, {
            sourceController: p, sourceLocation: args.from, targetController: p, targetLocation: to,
        });
        moveLeaders(G, args.from, to, leaders);
        G.springDone.push(p);
        return;
    }
    // Rule 10.6: trace a path of any length from the capital, crossing at
    // most one sea zone, with no passes, unrest or foreign units on the path.
    const source = G.spaces[args.from].land[p];
    if (source === undefined || landCount(source) === 0) return INVALID_MOVE;
    const availableLeaders = G.spaces[args.from].leaders.filter((id) =>
        LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
    const leaders = args.leaders ?? availableLeaders.slice(0, 2);
    const stack: LandStack = args.units
        ? {regular: args.units.regular ?? 0, merc: args.units.merc ?? 0, cav: args.units.cav ?? 0}
        : {...source};
    if (formationIssue(G, p, {from: args.from, to, units: stack, leaders})) return INVALID_MOVE;
    if (new Set(leaders).size !== leaders.length ||
        leaders.some((id) => !availableLeaders.includes(id))) return INVALID_MOVE;
    const capacity = formationCapacity(leaders);
    if (landCount(stack) < 1 || landCount(stack) > capacity ||
        Object.entries(stack).some(([kind, count]) => count < 0 || !Number.isInteger(count) ||
            count > source[kind as "regular" | "merc" | "cav"])) return INVALID_MOVE;
    const pathSpaceAllowed = (id: string): boolean => {
        const state = G.spaces[id];
        if (state === undefined || !friendlyControlled(G, p, id) || state.unrest) return false;
        if (ownersWithLand(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        if (ownersWithNaval(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        return state.leaders.every((leader) => {
            const def = LEADER_BY_ID[leader];
            return def === undefined || friendlyController(G, p, def.power);
        });
    };
    if (to === args.from || !pathSpaceAllowed(to)) return INVALID_MOVE;
    const queue: {id: string; crossedSea: boolean}[] = [{id: args.from, crossedSea: false}];
    const seen = new Set<string>([`${args.from}:false`]);
    let reachable = false;
    while (queue.length > 0) {
        const current = queue.shift() as {id: string; crossedSea: boolean};
        for (const neighbor of LAND_NEIGHBORS[current.id] ?? []) {
            if (neighbor.pass || !pathSpaceAllowed(neighbor.id)) continue;
            const key = `${neighbor.id}:${current.crossedSea}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (neighbor.id === to) {reachable = true; break;}
            queue.push({id: neighbor.id, crossedSea: current.crossedSea});
        }
        if (reachable) break;
        if (current.crossedSea || landCount(stack) > 5) continue;
        for (const zone of portZones(current.id)) {
            // Other major powers' naval units in ports of the zone block the
            // crossing, even if they are allied (10.6).  Units loaned to this
            // power are stacked as its own units and do not block.
            if (springSeaCrossingBlocked(G, p, zone)) continue;
            if (ownersWithNaval(G, zone).some((owner) => !friendlyController(G, p, owner))) continue;
            for (const port of zonePorts(zone)) {
                if (port === current.id || !pathSpaceAllowed(port)) continue;
                const key = `${port}:true`;
                if (seen.has(key)) continue;
                seen.add(key);
                if (port === to) {reachable = true; break;}
                queue.push({id: port, crossedSea: true});
            }
            if (reachable) break;
        }
    }
    if (!reachable) return INVALID_MOVE;
    const target = ensureLand(G, to, p);
    moveLandWithWalloons(source, target, stack, {
        sourceController: p, sourceLocation: args.from, targetController: p, targetLocation: to,
    });
    cleanupLand(G, args.from, p);
    moveLeaders(G, args.from, to, leaders);
    G.springDone.push(p);
    pushLog(G, `${powerLabel(p)} redeploys ${landCount(stack)} unit(s) from ${SPACE_BY_ID[args.from].name} to ${SPACE_BY_ID[to].name}.`);
};

// --------------------------------------------------------------------------
// Action Phase: construction
// --------------------------------------------------------------------------

export const recruit = (G: VQGame, ctx: Ctx, args: { space: string; kind: "regular" | "merc" | "cav" }): void | typeof INVALID_MOVE => {
    if (moveError(G, "recruit", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const space = args.space;
    const s = G.spaces[space];
    const def = SPACE_BY_ID[space];
    if (s === undefined || def === undefined) {
        return INVALID_MOVE;
    }
    if (G.scenario === "tutorial" && p === "spain" && G.tutorialHreAlly === "spain" && spaceHomes(def).includes("hre")) {
        if (s.control !== "hre" || s.unrest || s.siege || !["regular", "merc"].includes(args.kind) ||
            landForceCountController(G, "hre") >= REGULAR_LIMITS.hre ||
            !spend(G, p, args.kind === "regular" ? 2 : 1, args.kind === "regular" ? "recruitRegular" : "recruitMerc")) return INVALID_MOVE;
        addLand(G, space, "hre", args.kind, 1);
        return;
    }
    const homes = spaceHomes(def);
    const isMinorHome = homes.some((h) => !isPower(h) && h !== "independent" && G.powers[p].alliedMinors.includes(h as never));
    if (isMinorHome) {
        const minor = homes.find((h) => !isPower(h) && h !== "independent" && G.powers[p].alliedMinors.includes(h as never))!;
        if (s.control !== minor || s.unrest || spaceHasEnemyLand(G, p, space)) return INVALID_MOVE;
        if (args.kind !== "regular") return INVALID_MOVE;
        if (landForceCountController(G, minor) >= (MINOR_REGULAR_LIMITS[minor] ?? 12)) return INVALID_MOVE;
        if (!spend(G, p, 2, "recruitRegular")) return INVALID_MOVE;
        addLand(G, space, minor, "regular", 1);
        pushLog(G, `${powerLabel(p)} recruits 1 regular for ${controllerLabel(minor)} in ${def.name}.`);
        return;
    }
    // Rule 17.2: any controlled home space not occupied by enemy units.
    // Split-home spaces (Rule 2.5) are home for either half; the legacy
    // Union of Arras flag is retained only as a compatibility shim.
    const spanishDutchHome = G.dutchSpanishHome === true && p === "spain" && isDutchTwoColorSpace(def);
    if (s.control !== p || s.unrest || (!spaceHomes(def).includes(p) && !spanishDutchHome && !(G.parisHuguenotHome === true && def.id === "paris" && p === "protestant")) || spaceHasEnemyLand(G, p, space)) {
        return INVALID_MOVE;
    }
    if (args.kind === "cav" && p !== "ottoman") {
        return INVALID_MOVE;
    }
    if (args.kind === "merc" && p === "ottoman") {
        return INVALID_MOVE;
    }
    // Rule 17.2 construction exceptions.
    if (p === "ottoman" && ["algiers", "tripoli"].includes(space)) return INVALID_MOVE;
    if (p === "spain" && ["oran", "malta"].includes(space)) return INVALID_MOVE;
    // Rule 17.2(c): "the only unit which the Spanish player may build in the
    // Netherlands Religious Struggle area are Walloons" — three regular
    // counters, and no mercenaries or cavalry at all.
    if (!canBuildInNetherlands(G, p, def, args.kind)) return INVALID_MOVE;
    // Rule 17.1: regulars, mercenaries and Ottoman cavalry share one pool,
    // including units on foreign wars and the Spanish Armada.  The Protestant
    // pool is split between Huguenot and Dutch counters (23.6).
    if (p === "protestant") {
        const origin = protestantOriginForSpace(space);
        if (protestantLandCountByOrigin(G, origin) >= PROTESTANT_LAND_LIMITS[origin]) return INVALID_MOVE;
    } else if (landForceCount(G, p) >= REGULAR_LIMITS[p]) return INVALID_MOVE;
    const recruitCost = args.kind === "regular" ? 2 : 1;
    const action = "recruit" + args.kind[0].toUpperCase() + args.kind.slice(1);
    const paid = args.kind === "merc" ? spendInfluenceOrMerc(G, p, recruitCost, action) : spend(G, p, recruitCost, action);
    if (!paid) {
        return INVALID_MOVE;
    }
    addLand(G, space, p, args.kind, 1);
    if (p === "spain" && def.area === "netherlands" && args.kind === "regular") {
        const stack = ensureLand(G, space, "spain");
        stack.walloon = (stack.walloon ?? 0) + 1;
    }
    recordWalloonBuilt(G, p, def, args.kind);
    pushLog(G, `${powerLabel(p)} recruits 1 ${args.kind} in ${def.name}.`);
};

export const buildNaval = (G: VQGame, ctx: Ctx, args: { port: string; kind: NavalKind }): void | typeof INVALID_MOVE => {
    if (moveError(G, "buildNaval", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const port = args.port;
    const s = G.spaces[port];
    const def = SPACE_BY_ID[port];
    if (s === undefined || def === undefined || !isPort(port)) {
        return INVALID_MOVE;
    }
    // Rule 16.7: no naval unit may ever enter Antwerp or Rotterdam.
    if (isInlandPort(port)) return INVALID_MOVE;
    const homesBn = spaceHomes(def);
    const minorBn = homesBn.find((h) => !isPower(h) && h !== "independent" && G.powers[p].alliedMinors.includes(h as never));
    const isMinorPort = minorBn !== undefined;
    if (isMinorPort) {
        if (s.control !== minorBn || s.unrest || spaceHasEnemyLand(G, p, port)) return INVALID_MOVE;
        // continue to kind/limit checks below with minor-owner
    } else if (s.control !== p || s.unrest || spaceHasEnemyLand(G, p, port)) {
        return INVALID_MOVE;
    }
    if (!isMinorPort) {
        const spanishDutchHome = G.dutchSpanishHome === true && p === "spain" && isDutchTwoColorSpace(def);
        if (!spaceHomes(def).includes(p) && !spanishDutchHome && !(G.parisHuguenotHome === true && def.id === "paris" && p === "protestant")) {
            return INVALID_MOVE;
        }
    }
    const kind = args.kind;
    const cost: Record<string, number> = {galley: 2, galleon: 2, racebuilt: 2, corsair: 1};
    if (kind === "racebuilt" && p !== "england") {
        return INVALID_MOVE;
    }
    if (kind === "corsair" && p !== "ottoman") {
        return INVALID_MOVE;
    }
    if (kind === "galley" && !["ottoman", "spain", "france", "hre"].includes(p)) {
        return INVALID_MOVE;
    }
    if (kind === "galleon" && !["spain", "england", "france", "protestant"].includes(p)) {
        return INVALID_MOVE;
    }
     if (p === "ottoman" && kind === "galley" && ["algiers", "tripoli"].includes(port)) {
         return INVALID_MOVE;
     }
    // Rule 17.3: "Spain may not build galleys or galleons in spaces in the
    // Netherlands religious struggle area."  Card FAQ #109 (Scenario Book
    // p. 32): "Even after this event [Union of Arras], Walloons remain the only
    // units that Spain may build in the Netherlands" — the ban still applies.
    if (p === "spain" && (kind === "galley" || kind === "galleon") && SPACE_BY_ID[port]?.area === "netherlands") {
        return INVALID_MOVE;
    }
    // Rule 17.1/17.3: every ship type and the rebuild delay share one pool.
    // Protestant ships draw from separate Huguenot (2) and Dutch (2) galleon
    // pools (23.6 / 5.4).
    if (isMinorPort) {
        if (navalPoolUsed(G, minorBn!) >= (MINOR_NAVAL_LIMITS[minorBn!] ?? 4)) return INVALID_MOVE;
    } else if (p === "protestant") {
        const origin = protestantOriginForSpace(port);
        if (protestantNavalCountByOrigin(G, origin) >= PROTESTANT_NAVAL_LIMITS[origin]) return INVALID_MOVE;
    } else if (navalPoolUsed(G, p) >= NAVAL_LIMITS[p]) {
        return INVALID_MOVE;
    }
    if (kind === "galleon" && !portZones(port).some((z) => z === "atlanticOcean" || z === "englishChannel" || z === "northSea" || z === "irishSea" || z === "bayOfBiscay")) {
        return INVALID_MOVE;
    }
    if (!spend(G, p, cost[kind] ?? 2, "build" + kind[0].toUpperCase() + kind.slice(1))) {
        return INVALID_MOVE;
    }
    // Rule 17.3: "If England is building a galleon in London on Turn 3 or
    // later and the sea captain Hawkins is in that space, place the galleon
    // counter on the race-built side."  Hawkins as a Europe-map naval leader
    // is `captain-hawkins`, not the World Map pool entry.
    const hawkinsInLondon = G.leaders["captain-hawkins"]?.location === "london" ||
        G.spaces.london.leaders.includes("captain-hawkins");
    const placedKind = kind === "galleon" && p === "england" && port === "london" && G.year >= 3 &&
        hawkinsInLondon ? "racebuilt" : kind;
    if (isMinorPort) {
        addNaval(G, port, minorBn!, placedKind, 1);
    } else {
        addNaval(G, port, p, placedKind, 1);
    }
    pushLog(G, `${powerLabel(p)} builds a ${placedKind} in ${def.name}${placedKind !== kind ? " (Hawkins)" : ""}.`);
};

export const buildFortress = (G: VQGame, ctx: Ctx, args: { space: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "buildFortress", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const s = G.spaces[args.space];
    const def = SPACE_BY_ID[args.space];
    if (s === undefined || def === undefined) {
        return INVALID_MOVE;
    }
    // Rule 17.5: "Fortresses may be constructed in any controlled, unfortified
    // home space ... that is not occupied by enemy units or an existing
    // fortress marker (and is not in unrest)."  Rule 24.3's active-minor list
    // does not include fortress construction, so an allied minor's home space
    // is not a legal target even when the ally controls it.  `enemyOwners`
    // counts only powers at war, exactly like the recruitment check above.
    if (def.kind !== "open" || s.fortress || s.control !== p ||
        s.unrest || spaceHasEnemyLand(G, p, args.space) || !spaceHomes(def).includes(p)) {
        return INVALID_MOVE;
    }
    if (!spend(G, p, 2, "buildFortress")) {
        return INVALID_MOVE;
    }
    s.fortress = true;
    pushLog(G, `${powerLabel(p)} builds a fortress in ${def.name}.`);
};

export const influence = (G: VQGame, ctx: Ctx, args: { target: MinorPower | Power }): void | typeof INVALID_MOVE => {
    if (moveError(G, "influence", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const target = args.target;
    if (isPower(target)) {
        const track = G.majorInfluence?.[target];
        if (!track || track[p] === undefined || G.majorDiplomacyResolved?.includes(target) || target === p || (track[p] ?? 0) >= 9 || !spendInfluenceOrMerc(G, p, 1, "influence")) return INVALID_MOVE;
        track[p] = (track[p] ?? 0) + 1;
        return;
    }
    if (!MINOR_POWERS.includes(target) || (!MINOR_DIPLOMACY[target].eligible.includes(p) &&
        !(G.scenario === "tutorial" && p === "ottoman" && target === "papacy")) ||
        G.minorDiplomacyResolved.includes(target) || G.minorInfluenceBlocked[p].includes(target) ||
        !minorAvailable(G, target)) {
        return INVALID_MOVE;
    }
    const cur = G.powers[p].influence[target] ?? 0;
    if (cur >= 9 || !spendInfluenceOrMerc(G, p, 1, "influence")) {
        return INVALID_MOVE;
    }
    G.powers[p].influence[target] = cur + 1;
    pushLog(G, `${powerLabel(p)} buys influence with ${target} (${cur + 1}).`);
};

export const chooseMajorActivation = (G: VQGame, ctx: Ctx, args: {joinDefense?: boolean; war?: Power}): void | typeof INVALID_MOVE => {
    const pending = G.pendingActivation;
    if (!pending || ctx.playerID !== ownerOf(G, pending.ally)) return INVALID_MOVE;
    if (args.war && (!isPower(args.war) || samePlayer(G, pending.ally, args.war) || args.war === pending.power ||
        allied(G, pending.power, args.war))) return INVALID_MOVE;
    if (!activateMajor(G, ctx, pending.power, pending.ally, {
        war: args.war, defense: args.joinDefense ? pending.aggressor : undefined,
    })) return INVALID_MOVE;
    if (pending.aggressor) setWar(G, pending.power, pending.aggressor, ctx);
    delete G.pendingActivation;
    eventsOf(ctx).endStage();
};

export const plantInformant = (G: VQGame, ctx: Ctx, args: {target?: Power; space?: string; fromTarget?: Power}): void | typeof INVALID_MOVE => {
    if (moveError(G, "plantInformant", args)) return INVALID_MOVE;
    return plantOperative(G, ctx, args);
};

export const gainIntelligence = (G: VQGame, ctx: Ctx, args: {target: Power}): void | typeof INVALID_MOVE => {
    if (moveError(G, "gainIntelligence", args)) return INVALID_MOVE;
    return startEspionage(G, ctx, "intelligence", args);
};

export const assassinate = (G: VQGame, ctx: Ctx, args: {target: string; cp: number}): void | typeof INVALID_MOVE => {
    if (moveError(G, "assassinate", args)) return INVALID_MOVE;
    return startEspionage(G, ctx, "assassination", args);
};

export const englishCatholicRebellion = (G: VQGame, ctx: Ctx, args: {cp: number}): void | typeof INVALID_MOVE => {
    if (moveError(G, "englishCatholicRebellion", args)) return INVALID_MOVE;
    return startEspionage(G, ctx, "rebellion", args);
};

export const buildExpedition = (G: VQGame, ctx: Ctx, args: {captain: string; colony?: boolean; zone?: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "buildExpedition", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const captain = seaCaptainById(args.captain);
    // Rule 17.4: "English, French, Holy Roman or Protestant sea captain: Place
    // the sea captain in the North Atlantic or Guinea Coast ocean zone on its
    // Undamaged (front) side."  The Ottoman always enters at the Indian Ocean.
    const allowedStarts = p === "ottoman" ? ["indianOcean"] : ["northAtlantic", "guineaCoast"];
    const start = args.zone !== undefined && allowedStarts.includes(args.zone)
        ? args.zone
        : allowedStarts[0];
    const freeColonist = captain?.freeColonist === true;
    const freeScienceColony = G.powers[p].scienceBonuses.includes("plantation");
    const baseCost = captain?.expeditionCost ?? 1;
    const cost = baseCost + (args.colony && !freeColonist && !freeScienceColony ? 1 : 0);
    // 5.2/17.4: de Sores and le Clerc stay in a shared pool until a French or
    // Protestant expedition first sponsors one of them.  "First come, first
    // served" is resolved here, at Build Expedition, not in the Card Draw Phase.
    const sharedCaptain = captain !== undefined && captain.power === "france/protestant" &&
        (p === "france" || p === "protestant") && G.seaCaptainsAvailable.includes(args.captain) &&
        !G.powers[p].seaCaptains.includes(args.captain);
    if (captain === undefined || captain.turn > G.year ||
        (!G.powers[p].seaCaptains.includes(args.captain) && !sharedCaptain) ||
        // Rule 17.4: "Le Testu may not be used if he has already been
        // sponsored as a scientist this turn."
        (args.captain === "leTestu" && G.patronizedThisTurn.includes("france:scientist")) ||
        (args.colony === true && (p === "hre" || (p === "ottoman" && !G.suezDone))) ||
        G.worldCaptains[args.captain] !== undefined || G.seaCaptainReturn?.[args.captain] !== undefined ||
        !spend(G, p, cost, "buildExpedition")) return INVALID_MOVE;
    if (sharedCaptain) {
        G.seaCaptainsAvailable = G.seaCaptainsAvailable.filter((id) => id !== args.captain);
        G.powers[p].seaCaptains.push(args.captain);
        pushLog(G, `${powerLabel(p)} takes shared Sea Captain ${captain.nameEn} (first come, first served; 5.2/17.4).`);
    }
    const expedition = {power: p, location: start, damaged: p === "ottoman" && !G.suezDone, colony: args.colony === true, route: [start]};
    applyVeteranPilotMarker(G, args.captain, expedition);
    G.worldCaptains[args.captain] = expedition;
    pushLog(G, `${powerLabel(p)} launches ${captain.nameEn}'s expedition from ${WORLD_SEA_ZONE_BY_ID[start].nameEn}${args.colony ? " with a colony" : ""}.`);
};

/**
 * #38 step 6 / rule 16.5 step 7: an expedition that can trace a Hazardous-
 * Passage-free route to one of its power's entry zones may return home.
 * Its loot goes to the power's treasure hand and its captain (and companion)
 * go to next turn's Turn Track.
 */
export const returnExpeditionHome = (
    G: VQGame, ctx: Ctx,
    args?: {captain?: string; captainId?: string; id?: string} | string,
): void | typeof INVALID_MOVE => {
    if (moveError(G, "returnExpeditionHome", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const requested = typeof args === "string" ? args : (args?.captain ?? args?.captainId ?? args?.id);
    if (requested === undefined || requested === "") return INVALID_MOVE;
    const expedition = G.worldCaptains[requested];
    if (expedition === undefined || expedition.power !== p || !worldCaptainCanReturnHome(G, requested)) {
        return INVALID_MOVE;
    }
    if (expedition.treasureValues !== undefined && expedition.treasureValues.length > 0) {
        G.powers[p].treasures.push(...expedition.treasureValues);
    }
    const returning = [requested, ...(expedition.companion !== undefined ? [expedition.companion] : [])];
    for (const id of returning) {
        G.powers[p].seaCaptains = G.powers[p].seaCaptains.filter((captainId) => captainId !== id);
        G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [id]: {power: p, turn: G.year + 1}};
    }
    delete G.worldCaptains[requested];
    const captain = seaCaptainById(requested);
    pushLog(G, `${captain?.nameEn ?? requested} returns home with ${expedition.treasureValues?.length ?? 0} loot treasure(s).`);
};

export const returnCaptainHome = returnExpeditionHome;
export const returnWorldCaptainHome = returnExpeditionHome;
export const sailExpeditionHome = returnExpeditionHome;

export const moveExpedition = (G: VQGame, ctx: Ctx, args: {captain: string; zone: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "moveExpedition", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const expedition = G.worldCaptains[args.captain];
    const moveAlreadyPaid = Object.values(G.worldCaptains).some((candidate) => candidate.power === p && candidate.movedImpulse === G.impulse);
    if (expedition === undefined || expedition.power !== p || !WORLD_SEA_ZONE_BY_ID[args.zone] ||
        expedition.movedImpulse === G.impulse || !WORLD_SEA_ZONE_BY_ID[expedition.location].adjacent.includes(args.zone) ||
        (!moveAlreadyPaid && !spend(G, p, 1, "moveExpedition"))) return INVALID_MOVE;
    const againstTradeWind = WORLD_TRADE_WINDS.has(`${args.zone}|${expedition.location}`) &&
        !WORLD_TRADE_WINDS.has(`${expedition.location}|${args.zone}`);
    if (WORLD_HAZARDS.has(`${expedition.location}|${args.zone}`) || againstTradeWind) {
        const survived = navigationCheck(G, ctx, args.captain);
        if (G.pendingNavigation?.captain === args.captain) {
            // The response can apply -1 and change the outcome, so defer the
            // decision until `resolvePendingNavigation` applies the result.
            G.pendingNavigation.deferredMove = {captain: args.captain, from: expedition.location, to: args.zone, power: p};
            return;
        }
        if (!survived) return;
    }
    const from = expedition.location;
    expedition.location = args.zone;
    expedition.movedImpulse = G.impulse;
    delete expedition.colonyWinter;
    expedition.route = [...(expedition.route ?? [from]), args.zone];
    pushLog(G, `${args.captain} sails to ${WORLD_SEA_ZONE_BY_ID[args.zone].nameEn}.`);
    checkCircumnavigation(G, args.captain, from, args.zone);
};

export const buildPatrol = (G: VQGame, ctx: Ctx, args: {zone: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain") return INVALID_MOVE;
    if (WORLD_SEA_ZONE_BY_ID[args.zone] === undefined) return INVALID_MOVE;
    const connected = WORLD_SETTLEMENTS.some((settlement) => settlement.seaZone === args.zone &&
        (G.worldControls[settlement.id] === "spain" || G.worldColonies[settlement.id] === "spain"));
    if (!connected || G.powers.spain.cp < 2) return INVALID_MOVE;
    if (!spend(G, "spain", 2, "buildPatrol")) return INVALID_MOVE;
    G.worldPatrols = {...(G.worldPatrols ?? {}), [args.zone]: (G.worldPatrols?.[args.zone] ?? 0) + 1};
    pushLog(G, `Spain builds a patrol in ${WORLD_SEA_ZONE_BY_ID[args.zone].nameEn}.`);
};

export const buildWorldFortress = (G: VQGame, ctx: Ctx, args: {settlement: string}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action" || power(G, ctx) !== "spain") return INVALID_MOVE;
    const settlement = WORLD_SETTLEMENT_BY_ID[args.settlement];
    // Rule 8.2/17.5: Spain places 1 fortress marker (2 with Coastal
    // Fortification) on his power card each Card Draw Phase, and those markers
    // limit how many he may build *this turn*.  The markers are replenished
    // every year (`worldFortressesBuilt` resets in `dealYear`).
    const maxFortresses = G.powers.spain.scienceBonuses.includes("coastalFortification") ? 2 : 1;
    const builtThisTurn = G.worldFortressesBuilt ?? 0;
    if (settlement === undefined || (G.worldFortresses?.[args.settlement] !== undefined) ||
        (G.worldControls[args.settlement] !== "spain" && G.worldColonies[args.settlement] !== "spain") ||
        builtThisTurn >= maxFortresses || G.powers.spain.cp < 2) return INVALID_MOVE;
    if (!spend(G, "spain", 2, "buildWorldFortress")) return INVALID_MOVE;
    G.worldFortresses = {...(G.worldFortresses ?? {}), [args.settlement]: "spain"};
    G.worldFortressesBuilt = builtThisTurn + 1;
    pushLog(G, `Spain builds a fortress at ${settlement.nameEn}.`);
};

const isPortugueseWorldSettlement = (G: VQGame, settlement: (typeof WORLD_SETTLEMENTS)[number]): boolean =>
    settlement.home === "portugal" || (G.worldControls[settlement.id] as string | undefined) === "portugal" ||
    (G.worldColonies[settlement.id] as string | undefined) === "portugal" || settlement.id === "portugueseGuinea" ||
    settlement.id === "portugueseCeylon";

const worldPiracyTargetLabel = (target: "spain" | "portugal", en: boolean): string =>
    target === "spain" ? (en ? "Pirate Spain" : "袭击西班牙") : (en ? "Pirate Portugal" : "袭击葡萄牙");

/** Rule 16.5 step 1: the valid target powers for a captain's piracy attempt. */
export const worldPiracyTargetOptions = (G: VQGame, captainId: string): {value: "spain" | "portugal"; label: string}[] => {
    const expedition = G.worldCaptains[captainId];
    if (expedition === undefined) return [];
    const p = expedition.power;
    const alliedWithPortugal = G.powers[p].alliedMinors.includes("portugal");
    const options: ("spain" | "portugal")[] = [];
    if (WORLD_SETTLEMENTS.some((settlement) => settlement.seaZone === expedition.location &&
        (G.worldControls[settlement.id] === "spain" || G.worldColonies[settlement.id] === "spain"))) {
        options.push("spain");
    }
    if (!alliedWithPortugal && WORLD_SETTLEMENTS.some((settlement) => settlement.seaZone === expedition.location &&
        isPortugueseWorldSettlement(G, settlement))) {
        options.push("portugal");
    }
    const en = i18n.getLocaleName() === "en";
    return options.map((value) => ({value, label: worldPiracyTargetLabel(value, en)}));
};

const treasureText = (value: Treasure, en: boolean): string =>
    typeof value === "number" ? (en ? `${value} CP treasure` : `${value} CP 宝藏`)
        : (en ? treasureName(value, "en") : treasureName(value, "zh_CN"));

const worldPiracyRewardKinds = (
    G: VQGame, pending: NonNullable<VQGame["pendingWorldPiracy"]>,
): ("patrol" | "treasure" | "vp" | "repair")[] => {
    const expedition = G.worldCaptains[pending.captain];
    const kinds: ("patrol" | "treasure" | "vp" | "repair")[] = [];
    if ((G.worldPatrols?.[pending.zone] ?? 0) > 0) kinds.push("patrol");
    if (pending.target === "portugal") {
        // Rule 6.3 hides the Portuguese values from every seat, so a client's
        // redacted state carries only the box count.
        if ((G.portugueseTreasures?.length ?? G.portugueseTreasureCount ?? 0) > 0) kinds.push("treasure");
    } else if ((G.spanishTreasureRow?.length ?? 0) > 0) {
        kinds.push("treasure");
    }
    kinds.push("vp");
    // Drake's Scenario Book ability: England may spend a piracy hit to flip
    // the damaged expedition back to its front side.
    if (pending.captain === "drake" && expedition !== undefined && worldCaptainDamaged(expedition)) kinds.push("repair");
    return kinds;
};

/** Choices for the pending 16.5 world-map piracy decision. */
export const worldPiracyChoices = (G: VQGame): {id: string; label: string}[] => {
    const pending = G.pendingWorldPiracy;
    if (pending === undefined) return [];
    const en = i18n.getLocaleName() === "en";
    if (pending.step === "fortress") {
        return [
            ...(pending.fortressCandidates ?? []).map((id) => ({
                id: `destroy:${id}`,
                label: en ? `Destroy the fortress at ${WORLD_SETTLEMENT_BY_ID[id]?.nameEn ?? id}`
                    : `摧毁 ${WORLD_SETTLEMENT_BY_ID[id]?.nameZh ?? id} 的堡垒`,
            })),
            {id: "skip", label: en ? "Do not destroy a fortress" : "不摧毁堡垒"},
        ];
    }
    if (pending.step === "withhold") {
        return (G.spanishTreasureRow ?? []).map((value, index) => ({
            id: `withhold:${index}`,
            label: (en ? "Withhold " : "扣留 ") + treasureText(value, en),
        }));
    }
    if (pending.step === "discard") {
        const expedition = G.worldCaptains[pending.captain];
        return (expedition?.treasureValues ?? []).map((value, index) => ({
            id: `discard:${index}`,
            label: (en ? "Discard " : "丢弃 ") + treasureText(value, en),
        }));
    }
    const kinds = worldPiracyRewardKinds(G, pending);
    if (kinds.length === 0) return [];
    const minimum = Math.min(...kinds.map((kind) => pending.rewards[kind] ?? 0));
    return kinds.filter((kind) => (pending.rewards[kind] ?? 0) === minimum).map((kind) => ({
        id: `reward:${kind}`,
        label: kind === "patrol" ? (en ? "Eliminate a patrol" : "消灭一支巡逻舰")
            : kind === "treasure" ? (en ? "Draw a treasure" : "抽取一份宝藏")
                : kind === "repair" ? (en ? "Spend the hit to repair the expedition" : "用此命中修复远征队")
                    : (en ? "Award 1 piracy VP" : "获得 1 点海盗 VP"),
    }));
};

/** The power whose owner answers the open 16.5 step. */
export const worldPiracyResponderPower = (G: VQGame): Power | undefined => {
    const pending = G.pendingWorldPiracy;
    if (pending === undefined) return undefined;
    if (pending.step === "withhold") return "spain";
    if (pending.step === "reward") return pending.captain === "drake" ? "england" : "spain";
    return pending.power;
};

const promptWorldPiracy = (G: VQGame, ctx: Ctx): void => {
    const responder = worldPiracyResponderPower(G);
    if (responder !== undefined) {
        const owner = ownerOf(G, responder);
        if (owner !== undefined) eventsOf(ctx).setActivePlayers({value: {[owner]: "worldPiracyChoice"}});
    }
};

const restoreWorldPiracyWithheld = (G: VQGame): void => {
    const pending = G.pendingWorldPiracy;
    if (pending?.withheld === undefined) return;
    const row = G.spanishTreasureRow ?? [];
    const index = Math.max(0, Math.min(pending.withheld.index, row.length));
    row.splice(index, 0, pending.withheld.value);
    G.spanishTreasureRow = row;
};

const finishWorldPiracy = (G: VQGame, ctx: Ctx): void => {
    restoreWorldPiracyWithheld(G);
    delete G.pendingWorldPiracy;
    eventsOf(ctx).endStage();
};

/**
 * Enter the next 16.5 choice: Spain's fortress-protection withholding first
 * (when applicable), then the reward choice for the current hit (England with
 * Drake, otherwise Spain).  With no hits left the pending state is closed.
 */
const advanceWorldPiracy = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingWorldPiracy;
    if (pending === undefined) return;
    if (pending.hits <= 0) {
        finishWorldPiracy(G, ctx);
        return;
    }
    if (pending.target === "spain" && pending.fortressProtection && pending.withheld === undefined &&
        (G.spanishTreasureRow?.length ?? 0) > 0) {
        pending.step = "withhold";
    } else {
        pending.step = "reward";
    }
    promptWorldPiracy(G, ctx);
};

const grantWorldPiracyTreasure = (
    G: VQGame, ctx: Ctx, pending: NonNullable<VQGame["pendingWorldPiracy"]>,
    treasure: Treasure, label: string,
): void => {
    const expedition = G.worldCaptains[pending.captain];
    if (expedition === undefined) return;
    expedition.treasureValues ??= [];
    expedition.treasureValues.push(treasure);
    const capacity = worldCaptainDamaged(expedition) ? 1 : 2;
    if (expedition.treasureValues.length > capacity) {
        // Rule 16.5 step 6: the owning player chooses which excess treasures
        // are discarded; keep all loot on the expedition until they answer.
        pending.step = "discard";
        promptWorldPiracy(G, ctx);
        return;
    }
    pushLog(G, `${powerLabel(expedition.power)} loads ${label} onto the expedition.`);
    advanceWorldPiracy(G, ctx);
};

/** Resolve the interactive 16.5 world-map piracy choices. */
export const chooseWorldPiracy = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingWorldPiracy;
    if (pending === undefined) return INVALID_MOVE;
    const responder = worldPiracyResponderPower(G);
    if (responder === undefined || ctx.playerID !== ownerOf(G, responder)) return INVALID_MOVE;
    const choice = args.choice;
    if (!worldPiracyChoices(G).some((option) => option.id === choice)) return INVALID_MOVE;
    const en = i18n.getLocaleName() === "en";
    if (pending.step === "fortress") {
        if (choice !== "skip") {
            const id = choice.slice("destroy:".length);
            if (!(pending.fortressCandidates ?? []).includes(id)) return INVALID_MOVE;
            delete G.worldFortresses![id];
            pushLog(G, `The Drake/Hawkins expedition destroys the Spanish fortress at ${WORLD_SETTLEMENT_BY_ID[id]?.nameEn ?? id}.`);
        }
        pending.fortressCandidates = undefined;
        advanceWorldPiracy(G, ctx);
        return;
    }
    if (pending.step === "withhold") {
        const index = Number(choice.slice("withhold:".length));
        const row = G.spanishTreasureRow ?? [];
        if (!Number.isInteger(index) || index < 0 || index >= row.length) return INVALID_MOVE;
        const [value] = row.splice(index, 1);
        pending.withheld = {index, value};
        G.spanishTreasureRow = row;
        pushLog(G, `Spain withholds ${treasureText(value, en)} from the Spanish treasure row.`);
        advanceWorldPiracy(G, ctx);
        return;
    }
    if (pending.step === "discard") {
        const index = Number(choice.slice("discard:".length));
        const expedition = G.worldCaptains[pending.captain];
        const loot = expedition?.treasureValues ?? [];
        if (expedition === undefined || !Number.isInteger(index) || index < 0 || index >= loot.length) return INVALID_MOVE;
        const [value] = loot.splice(index, 1);
        expedition.treasureValues = loot;
        discardTreasure(G, value);
        const capacity = worldCaptainDamaged(expedition) ? 1 : 2;
        pushLog(G, `${powerLabel(expedition.power)} discards ${treasureText(value, en)} (loot limit ${capacity}).`);
        if (loot.length > capacity) {
            promptWorldPiracy(G, ctx);
            return;
        }
        advanceWorldPiracy(G, ctx);
        return;
    }
    if (!choice.startsWith("reward:")) return INVALID_MOVE;
    const kind = choice.slice("reward:".length);
    const expedition = G.worldCaptains[pending.captain];
    if (expedition === undefined) return INVALID_MOVE;
    if (kind === "patrol") {
        G.worldPatrols![pending.zone] = Math.max(0, (G.worldPatrols?.[pending.zone] ?? 0) - 1);
        pushLog(G, pending.target === "portugal" ? "A Portuguese patrol is eliminated." : "A Spanish patrol is eliminated.");
    } else if (kind === "vp") {
        addVp(G, pending.power, 1);
        pushLog(G, `${powerLabel(pending.power)} gains 1 piracy VP.`);
    } else if (kind === "repair") {
        if (pending.captain !== "drake" || !worldCaptainDamaged(expedition)) return INVALID_MOVE;
        if (expedition.damaged) expedition.damaged = false;
        else expedition.companionDamaged = false;
        pushLog(G, "Drake uses a piracy hit to repair the English expedition.");
    } else if (kind === "treasure") {
        if (pending.target === "portugal") {
            // 16.5 step 5c: "draw at random one of the Portuguese treasures".
            const ty = G.portugueseTreasures;
            if (ty === undefined || ty.length === 0) return INVALID_MOVE;
            const pickIndex = Math.min(ty.length - 1, Math.max(0, randomSelection(ctx, ty.length) - 1));
            const [treasure] = ty.splice(pickIndex, 1);
            if (treasure === undefined) return INVALID_MOVE;
            pending.rewards[kind] = (pending.rewards[kind] ?? 0) + 1;
            pending.hits -= 1;
            grantWorldPiracyTreasure(G, ctx, pending, treasure,
                `${treasureText(treasure, en)} Portuguese treasure`);
        } else {
            const row = G.spanishTreasureRow ?? [];
            if (row.length === 0) return INVALID_MOVE;
            const pickIndex = Math.min(row.length - 1, Math.max(0, randomSelection(ctx, row.length) - 1));
            const [treasure] = row.splice(pickIndex, 1);
            G.spanishTreasureRow = row;
            pending.rewards[kind] = (pending.rewards[kind] ?? 0) + 1;
            pending.hits -= 1;
            grantWorldPiracyTreasure(G, ctx, pending, treasure, `${treasureText(treasure, en)} Spanish treasure`);
        }
        return;
    } else {
        return INVALID_MOVE;
    }
    pending.rewards[kind] = (pending.rewards[kind] ?? 0) + 1;
    pending.hits -= 1;
    advanceWorldPiracy(G, ctx);
};

export const worldPiracy = (G: VQGame, ctx: Ctx, args: {captain: string; target?: "spain" | "portugal"}): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const expedition = G.worldCaptains[args.captain];
    const captain = seaCaptainById(args.captain);
    // Rule 16.5 step 1: "Each ocean zone can be targeted for piracy by no more
    // than two powers per turn" — mirror the Europe-map limit.
    const zoneUsers = expedition === undefined ? 0 : (G.piracyZones?.[expedition.location] ?? []).length;
    if (expedition === undefined || expedition.power !== p || captain === undefined || p === "spain" ||
        (G.piracyActions?.[p] ?? 0) >= 3 || (G.piracyZones?.[expedition.location] ?? []).includes(p) || zoneUsers >= 2 ||
        G.powers[p].cp < 2) return INVALID_MOVE;
    const alliedWithPortugal = G.powers[p].alliedMinors.includes("portugal");
    const spanishSettlements = WORLD_SETTLEMENTS.filter((settlement) => settlement.seaZone === expedition.location &&
        (G.worldControls[settlement.id] === "spain" || G.worldColonies[settlement.id] === "spain"));
    const portugueseSettlements = !alliedWithPortugal ? WORLD_SETTLEMENTS.filter((settlement) => settlement.seaZone === expedition.location &&
        isPortugueseWorldSettlement(G, settlement)) : [];
    // Rule 16.5: "he may spend 2 CP on the Initiate Piracy action and target
    // either Spain or Portugal."  Honour an explicit choice; otherwise fall
    // back to the only power with settlements in the zone.
    const targetIsPortugal = args.target === "portugal"
        ? portugueseSettlements.length > 0
        : args.target === "spain"
            ? false
            : spanishSettlements.length === 0 && portugueseSettlements.length > 0;
    const settlements = targetIsPortugal ? portugueseSettlements : spanishSettlements;
    if (settlements.length === 0 || !spend(G, p, 2, "worldPiracy")) return INVALID_MOVE;
    involve(ctx, p, targetIsPortugal ? "portugal" : "spain");
    G.piracyActions = {...(G.piracyActions ?? {}), [p]: (G.piracyActions?.[p] ?? 0) + 1};
    G.piracyZones = {...(G.piracyZones ?? {}), [expedition.location]: [...(G.piracyZones?.[expedition.location] ?? []), p]};
    if (args.captain === "dragut") G.dragutFought = true;
    const patrols = G.worldPatrols?.[expedition.location] ?? 0;
    const fortressCount = settlements.filter((settlement) => G.worldFortresses?.[settlement.id] === "spain").length;
    // Scenario Book p. 34: "Fortresses do not roll against him" (de Sores);
    // they still protect one treasure from the draw.
    const fortresses = args.captain === "deSores" ? 0 : fortressCount;
    const defenseDice = targetIsPortugal ? portugueseSettlements.length : patrols + fortresses;
    if (defenseDice > 0) {
        const dice = roll(ctx, defenseDice);
        const hits = dice.filter((die) => die >= 5).length;
        G.lastRolls = `World piracy defense: [${dice.join(",")}] = ${hits} hit(s)`;
        pushLog(G, G.lastRolls);
        if (!applyExpeditionDamage(G, args.captain, hits)) {
            pushLog(G, `${captain.nameEn} is eliminated during world piracy.`);
            return;
        }
    }
    const base = worldCaptainDamaged(expedition) || settlements.length === 1 ? 1 : 2;
    // #59's "piracy rating becomes 2" and the Slave Trader penalty apply only
    // "during these actions": the 5 CP granted by the card.  The flag survives
    // until England's next action turn begins, which covers the event's own
    // impulse; without the event played, Hawkins pirates at his printed rating.
    const hawkinsEvent = args.captain === "hawkins" && G.hawkinsBonus === true;
    const hawkinsPiracy = hawkinsEvent && ["guineaCoast", "spanishMain"].includes(expedition.location);
    // Scenario Book p. 34: le Clerc is P2 in the Antilles; Cavendish and van
    // Noort are P2 in the Mexican and Chilean Coasts.
    const zonePiracy2 =
        (args.captain === "leClerc" && expedition.location === "antilles") ||
        (["cavendish", "vanNoort"].includes(args.captain) && ["mexicanCoast", "chileanCoast"].includes(expedition.location));
    const captainPiracy = zonePiracy2 ? Math.max(2, captain.piracy) : captain.piracy;
    const piracyDice = base + (hawkinsPiracy ? 2 : captainPiracy);
    const dice = roll(ctx, piracyDice);
    const hits = dice.filter((die) => die >= 5).length;
    G.lastRolls = `World piracy (${captain.nameEn}): [${dice.join(",")}] = ${hits} hit(s)`;
    pushLog(G, G.lastRolls);
    if (hawkinsEvent && !dice.some((die) => die >= 4)) {
        addVp(G, "england", -1);
        pushLog(G, "Hawkins fails to roll 4-6; England takes a -1 Slave Trader VP marker.");
    }
    // #106: only the Drake/Hawkins joint expedition may destroy one fortress
    // on a piracy 6, and its owner chooses whether and which fortress.  The
    // flag survives Hawkins' removal ("even if only one sea captain remains").
    if (args.captain === "drake" && (expedition.drakeHawkins === true || expedition.companion === "hawkins") &&
        dice.includes(6)) {
        const candidates = WORLD_SETTLEMENTS
            .filter((settlement) => settlement.seaZone === expedition.location && G.worldFortresses?.[settlement.id] === "spain")
            .map((settlement) => settlement.id);
        if (candidates.length > 0) {
            G.pendingWorldPiracy = {power: p, captain: args.captain, target: targetIsPortugal ? "portugal" : "spain",
                zone: expedition.location, hits, rewards: {}, step: "fortress", fortressProtection: fortresses > 0,
                fortressCandidates: candidates};
            promptWorldPiracy(G, ctx);
            return;
        }
    }
    G.pendingWorldPiracy = {power: p, captain: args.captain, target: targetIsPortugal ? "portugal" : "spain",
        zone: expedition.location, hits, rewards: {}, step: "reward", fortressProtection: fortresses > 0};
    advanceWorldPiracy(G, ctx);
};

export const settleColony = (G: VQGame, ctx: Ctx, args: {captain: string; settlement: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "settleColony", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const expedition = G.worldCaptains[args.captain];
    const settlement = WORLD_SETTLEMENT_BY_ID[args.settlement];
    if (expedition === undefined || expedition.power !== p || !expedition.colony || settlement === undefined ||
        settlement.id === "philippines" || settlement.seaZone !== expedition.location || G.worldControls[settlement.id] !== undefined ||
        !spend(G, p, 1, "settleColony")) return INVALID_MOVE;
    G.worldColonies[settlement.id] = p;
    G.worldControls[settlement.id] = p;
    expedition.colony = false;
    delete expedition.colonyWinter;
    pushLog(G, `${powerLabel(p)} establishes a colony at ${settlement.nameEn}.`);
};

export const commitForeignWarForce = (
    G: VQGame,
    ctx: Ctx,
    args: {units: {space: string; kind: LandKind}[]; leaderId?: string},
): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action") return INVALID_MOVE;
    const pending = G.pendingForeignWar;
    let p: Power;
    if (pending !== undefined) {
        // The affected power chooses even when another power played the event.
        // A power without a controlling seat (for example an inactive HRE in a
        // small game) is automated.
        const owner = ownerOf(G, pending.power);
        if (owner !== undefined && (ctx.playerID === undefined || ctx.playerID === null || owner !== ctx.playerID)) {
            return INVALID_MOVE;
        }
        p = pending.power;
    } else {
        p = power(G, ctx);
    }
    const war = G.foreignWars[p];
    if ((p !== "ottoman" && p !== "hre") || war?.status !== "setup" || !Array.isArray(args.units) ||
        args.units.length < 3 || args.units.length > 8) return INVALID_MOVE;
    const selectionCounts = new Map<string, number>();
    for (const selection of args.units) {
        const key = `${selection.space}:${selection.kind}`;
        selectionCounts.set(key, (selectionCounts.get(key) ?? 0) + 1);
    }
    for (const [key, count] of selectionCounts) {
        const [spaceId, kind] = key.split(":") as [string, LandKind];
        const space = G.spaces[spaceId];
        if (space === undefined || space.siege !== undefined || (space.land[p]?.[kind] ?? 0) < count) return INVALID_MOVE;
    }
    if (args.leaderId !== undefined) {
        const leader = G.leaders[args.leaderId];
        if (LEADER_BY_ID[args.leaderId]?.power !== p || !leaderIsArmy(args.leaderId) ||
            leader === undefined || leader.location === "pool" || leader.location === "captured" ||
            !Object.values(G.spaces).some((s) => s.leaders.includes(args.leaderId!))) return INVALID_MOVE;
    }
    for (const [key, count] of selectionCounts) {
        const [spaceId, kind] = key.split(":") as [string, LandKind];
        const space = G.spaces[spaceId];
        const stack = space.land[p]!;
        stack[kind] -= count;
        war.units[kind] += count;
        if (landCount(stack) === 0) delete space.land[p];
    }
    if (args.leaderId !== undefined) {
        for (const space of Object.values(G.spaces)) space.leaders = space.leaders.filter((id) => id !== args.leaderId);
        G.leaders[args.leaderId].location = "foreignWar";
        war.leaderId = args.leaderId;
    }
    war.status = "active";
    if (pending !== undefined) {
        delete G.pendingForeignWar;
        eventsOf(ctx).endStage();
    }
    pushLog(G, `${powerLabel(p)} commits ${landCount(war.units)} unit(s)${war.leaderId ? ` and ${war.leaderId}` : ""} to the ${war.enemy} war.`);
};

/**
 * Safety fallback for an abandoned foreign-war selection: commit the first
 * available 3 units (preferring unbesieged stacks and regulars) so the event
 * cannot indefinitely block the Action Phase.
 */
export const autoResolveForeignWarForce = (G: VQGame): boolean => {
    const pending = G.foreignWars[G.pendingForeignWar?.power ?? "ottoman"];
    const beneficiary = G.pendingForeignWar?.power;
    if (beneficiary === undefined || pending?.status !== "setup") return false;
    const units: {space: string; kind: LandKind}[] = [];
    for (const [spaceId, state] of Object.entries(G.spaces)) {
        if (state.siege !== undefined) continue;
        for (const kind of ["regular", "merc", "cav"] as const) {
            for (let i = 0; i < (state.land[beneficiary]?.[kind] ?? 0) && units.length < 3; i++) {
                units.push({space: spaceId, kind});
            }
            if (units.length >= 3) break;
        }
        if (units.length >= 3) break;
    }
    if (units.length < 3) {
        delete G.pendingForeignWar;
        return false;
    }
    const leader = Object.values(G.leaders).find((state) =>
        LEADER_BY_ID[state.id]?.power === beneficiary && leaderIsArmy(state.id) &&
        state.location !== "pool" && state.location !== "captured" && G.spaces[state.location]?.leaders.includes(state.id));
    const owner = ownerOf(G, beneficiary);
    const fakeCtx = {currentPlayer: owner ?? "0", playerID: owner, phase: "action", events: {endStage: () => undefined}} as unknown as Ctx;
    commitForeignWarForce(G, fakeCtx, {units, ...(leader !== undefined ? {leaderId: leader.id} : {})});
    return true;
};

const loseForeignWarUnits = (units: LandStack, losses: number): number => {
    let remaining = losses;
    for (const kind of ["merc", "cav", "regular"] as const) {
        const lost = Math.min(units[kind], remaining);
        units[kind] -= lost;
        remaining -= lost;
        if (remaining === 0) break;
    }
    return losses - remaining;
};

export const endForeignWar = (G: VQGame, p: "ottoman" | "hre"): void => {
    const war = G.foreignWars[p];
    if (war === undefined) return;
    const destination = capitalOf(G, p);
    if (destination !== undefined && landCount(war.units) > 0) {
        const stack = ensureLand(G, destination, p);
        stack.regular += war.units.regular;
        stack.merc += war.units.merc;
        stack.cav += war.units.cav;
    }
    if (destination !== undefined && war.leaderId !== undefined) {
        G.leaders[war.leaderId].location = destination;
        if (!G.spaces[destination].leaders.includes(war.leaderId)) G.spaces[destination].leaders.push(war.leaderId);
    }
    if (war.winnerVp) addVp(G, p, 1);
    G.powers[p].cardModifier += 1;
    if (!G.removed.includes(war.cardId) && !G.discard.includes(war.cardId)) {
        G.discard.push(war.cardId);
    }
    delete G.foreignWars[p];
    pushLog(G, `${powerLabel(p)} ends the foreign war${war.winnerVp ? " and gains 1 War Winner VP" : ""}.`);
};

export const fightForeignWar = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    if (moveError(G, "fightForeignWar")) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const war = G.foreignWars[p];
    if ((p !== "ottoman" && p !== "hre") || war?.status !== "active" || landCount(war.units) === 0 || !spend(G, p, 1, "fightForeignWar")) return INVALID_MOVE;
    const majorUnits = landCount(war.units);
    const leaderDice = war.leaderId === undefined ? 0 : (LEADER_BY_ID[war.leaderId]?.battle ?? 0);
    const attackDice = majorUnits + leaderDice;
    const attackRolls = roll(ctx, attackDice);
    const enemyRolls = roll(ctx, war.enemyUnits);
    const attackHits = hits(attackRolls);
    const enemyHits = hits(enemyRolls);
    const enemyLosses = Math.min(war.enemyUnits, attackHits);
    const unitLosses = loseForeignWarUnits(war.units, enemyHits);
    war.enemyUnits -= enemyLosses;
    G.lastRolls = `Foreign war: ${p} ${attackDice} dice [${attackRolls.join(", ")}] = ${attackHits}; ${war.enemy} ${enemyRolls.length} dice [${enemyRolls.join(", ")}] = ${enemyHits}`;
    pushLog(G, G.lastRolls);
    pushLog(G, `${p} loses ${unitLosses} unit(s); ${war.enemy} loses ${enemyLosses}.`);
    if (!deferStep(ctx, {kind: "foreignReturn", power: p}) && war.enemyUnits === 0) endForeignWar(G, p);
};

export const reinforceForeignWar = (
    G: VQGame,
    ctx: Ctx,
    args: {kind: LandKind},
): void | typeof INVALID_MOVE => {
    if (ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const war = G.foreignWars[p];
    const cost = args.kind === "regular" ? 2 : 1;
    if ((p !== "ottoman" && p !== "hre") || war?.status !== "active" || landCount(war.units) >= 8 ||
        (args.kind === "cav" && p !== "ottoman") || (args.kind === "merc" && p === "ottoman") ||
        landPoolRoom(G, p) < 1 || !spend(G, p, cost, "reinforceForeignWar")) return INVALID_MOVE;
    addForeignWarLandFromPool(G, p, args.kind, 1);
    pushLog(G, `${powerLabel(p)} recruits 1 ${args.kind} directly into the ${war.enemy} war.`);
};

export const patronize = (G: VQGame, ctx: Ctx, args: {patron?: string; cp: number}): void | typeof INVALID_MOVE => {
    if (moveError(G, "patronize", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    // Rules 22.1/22.2: "select an artist [/scientist] at random from those
    // available to you this turn."  The player picks the CP and the kind
    // (artist or scientist), never the individual patron, so an id supplied by
    // a client is only used to pick the kind.
    const requested = args.patron;
    const requestedKind = requested === undefined ? undefined : patronById(G, requested)?.kind;
    const available = G.patronsAvailable.filter((id) => {
        const patron = patronById(G, id);
        if (patron === undefined || patron.region !== p || patron.rating === null) return false;
        if (G.pendingPatronage.some((entry) => entry.patronId === id)) return false;
        if (POWERS.some((x) => G.powers[x].patrons.includes(id))) return false;
        return !G.patronizedThisTurn.includes(`${p}:${patron.kind}`);
    }).filter((id) => requestedKind === undefined || patronById(G, id)?.kind === requestedKind);
    if (available.length === 0) return INVALID_MOVE;
    const patronId = shuffle(ctx, available.slice())[0];
    const patron = patronById(G, patronId);
    if (patron === undefined) {
        return INVALID_MOVE;
    }
    const patronageKey = `${p}:${patron.kind}`;
    if (!Number.isInteger(args.cp) || args.cp < 2 || args.cp > 4 || !spend(G, p, args.cp, "patronize")) {
        return INVALID_MOVE;
    }
    G.pendingPatronage.push({power: p, patronId: patron.id, cp: args.cp});
    G.patronizedThisTurn.push(patronageKey);
    pushLog(G, `${powerLabel(p)} sponsors ${patron.name} for ${args.cp} CP; Winter Patronage resolution is pending.`);
};

/**
 * Rule 22.2: a modified 10-12 or 13-14 lets the player choose how to divide a
 * scientist award between VP and a science bonus.  `vp` takes the larger VP
 * marker; `bonus` prefers the science bonus.
 */
export const setPatronagePreference = (G: VQGame, ctx: Ctx, args: {preference: "vp" | "bonus"}): void | typeof INVALID_MOVE => {
    if (moveError(G, "setPatronagePreference", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") return INVALID_MOVE;
    if (args.preference !== "vp" && args.preference !== "bonus") return INVALID_MOVE;
    const p = power(G, ctx);
    G.patronagePreference = {...(G.patronagePreference ?? {}), [p]: args.preference};
};

// --------------------------------------------------------------------------
// Movement
// --------------------------------------------------------------------------

export const navalTransport = (G: VQGame, ctx: Ctx, args: {from: string; to: string; zones: string[]; units: Partial<LandStack>; leaders?: string[]}): void | typeof INVALID_MOVE => {
    if (moveError(G, "navalTransport", args) || ctx.phase !== "action") return INVALID_MOVE;
    // Rule 16.3: only one formation may be transported per impulse.
    if (G.navalTransportImpulse === G.impulse) return INVALID_MOVE;
    const p = power(G, ctx);
    if (transportMoveIssue(G, p, {...args, leaders: args.leaders ?? []})) return INVALID_MOVE;
    const source = G.spaces[args.from]?.land[p];
    const destination = G.spaces[args.to];
    if (G.spaces[args.from]?.siege && G.spaces[args.from].siege!.by !== p) return INVALID_MOVE;
    if (!source || !destination || !isPort(args.from) || !isPort(args.to) || args.from === args.to || !args.zones.length ||
        new Set(args.zones).size !== args.zones.length || !portZones(args.from).includes(args.zones[0] as keyof VQGame["seaZones"]) ||
        !portZones(args.to).includes(args.zones[args.zones.length - 1] as keyof VQGame["seaZones"])) return INVALID_MOVE;
    // Rule 16.7: the inland-port leg is a direct 1 CP move through the North
    // Sea, available only while the linked port (Flushing/Brielle) is controlled.
    const inland = isInlandPort(args.from) ? args.from : isInlandPort(args.to) ? args.to : undefined;
    if (inland !== undefined) {
        const other = inland === args.from ? args.to : args.from;
        const link = inlandPortLink(inland) as string;
        // Rule 16.7: the linked port may be controlled by the active power or
        // an ally of it.
        if (args.zones.length !== 1 || args.zones[0] !== "northSea" || !portZones(other).includes("northSea") ||
            !friendlyControlled(G, p, link)) return INVALID_MOVE;
    }
    // Rule 9.5: Spain may not enter Ireland/Scotland until the England-Spain
    // DOW cost is 3 CP or less; entry then triggers that war immediately.
    if (spanishEntryRestricted(G, p, args.to)) return INVALID_MOVE;
    triggerSpanishEntryWar(G, p, args.to, ctx);
    // Rule 9.4: "English troops entering the Netherlands (unless allied with
    // Spain)".
    if (p === "england" && SPACE_BY_ID[args.to]?.area === "netherlands" && !allied(G, "england", "spain")) {
        if (!atWar(G, "england", "spain")) setWar(G, "england", "spain", ctx);
    }
    const transportCost = args.zones.length + 1 - (inland !== undefined ? 1 : 0);
    const stack = {regular: args.units.regular ?? 0, merc: args.units.merc ?? 0, cav: args.units.cav ?? 0};
    if (landCount(stack) < 1 || landCount(stack) > 5 || Object.entries(stack).some(([kind, count]) => count < 0 || !Number.isInteger(count) || count > source[kind as "regular" | "merc" | "cav"])) return INVALID_MOVE;
    for (let index = 0; index < args.zones.length; index++) {
        const zone = args.zones[index];
        if (!isSeaZone(zone) || navalCount(G.seaZones[zone as keyof VQGame["seaZones"]].naval[p]) === 0 ||
            (index > 0 && !SEA_ZONE_BY_ID[args.zones[index - 1]].adjacent.includes(zone as keyof VQGame["seaZones"]))) return INVALID_MOVE;
    }
    if (spaceHasEnemyNaval(G, p, args.to) || (!friendlyControlled(G, p, args.to) && destination.control !== "independent" &&
        !(isPower(destination.control) ? atWar(G, p, destination.control) : atWarWithMinor(G, p, destination.control as MinorPower)))) return INVALID_MOVE;
    const leaders = args.leaders ?? [];
    if (leaders.length > 2 || new Set(leaders).size !== leaders.length || leaders.some((id) => !G.spaces[args.from].leaders.includes(id) || LEADER_BY_ID[id]?.power !== p || !leaderIsArmy(id))) return INVALID_MOVE;
    // Rule 20.10: the Duke of Guise may not leave the French religious struggle area.
    if (leaders.includes("guise") && !inFrenchReligiousArea(args.to)) return INVALID_MOVE;
    const capacity = formationCapacity(leaders);
    if (landCount(stack) > capacity || G.powers[p].cp < transportCost) return INVALID_MOVE;
    if (offerActionResponse(G, ctx, "navalTransport", args)) return;
    if (!spend(G, p, transportCost, "navalTransport")) return INVALID_MOVE;
    const target = ensureLand(G, args.to, p);
    moveLandWithWalloons(source, target, stack, {
        sourceController: p, sourceLocation: args.from, targetController: p, targetLocation: args.to,
    });
    moveLeaders(G, args.from, args.to, leaders);
    G.navalTransportImpulse = G.impulse;
    pushLog(G, `${powerLabel(p)} transports ${landCount(stack)} units from ${args.from} to ${args.to}.`);
    const intercepted = attemptLandInterception(G, ctx, p, args.from, args.to);
    if (offerInterception(G, ctx, "field", args.from, args.to, p)) {
        G.pendingIntercept!.transported = true;
        return;
    }
    const arrival = {kind: "landArrival" as const, power: p, from: args.from, to: args.to, intercepted,
        unitPower: p, stack, leaders, avoided: false, transported: true};
    if (traceOf(ctx)?.dice.length && deferStep(ctx, arrival)) return;
    resumeLandArrival(G, ctx, arrival);
};

export const moveLand = (G: VQGame, ctx: Ctx, args: { from: string; to: string; units?: Partial<LandStack>; leaders?: string[]; unitPower?: Controller }): void | typeof INVALID_MOVE => {
    if (moveError(G, "moveLand", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const from = args.from;
    const to = args.to;
    if (G.spaces[from] === undefined || G.spaces[to] === undefined || from === to) {
        return INVALID_MOVE;
    }
    if (!LAND_NEIGHBORS[from].some((n) => n.id === to)) {
        return INVALID_MOVE;
    }
    const unitPower = args.unitPower ?? p;
    if (!friendlyController(G, p, unitPower)) return INVALID_MOVE;
    // Rule 23.1: Morisco units may never move more than 2 spaces from Granada.
    if (p === "ottoman" && unitPower === "ottoman" && G.morisco?.space === from &&
        (landDistance("granada", to) ?? Number.POSITIVE_INFINITY) > 2) return INVALID_MOVE;
    const source = G.spaces[from].land[unitPower];
    const availableLeaders = G.spaces[from].leaders.filter((id) => LEADER_BY_ID[id]?.power === unitPower && leaderIsArmy(id));
    const requestLeaders = args.leaders ?? availableLeaders;
    // Rule 13.1: "One or more army leaders may move without accompanying land
    // units as long as they don't enter a space controlled by an enemy power or
    // containing enemy units."
    const leadersOnly = (source === undefined || landCount(source) === 0) && requestLeaders.length > 0;
    if (!leadersOnly && (source === undefined || landCount(source) === 0)) {
        return INVALID_MOVE;
    }
    const stack: LandStack = leadersOnly ? {regular: 0, merc: 0, cav: 0}
        : args.units ? {regular: args.units.regular ?? 0, merc: args.units.merc ?? 0, cav: args.units.cav ?? 0} : {...source!};
    if ((!leadersOnly && landCount(stack) === 0) || (source !== undefined &&
        Object.entries(stack).some(([kind, count]) => !Number.isInteger(count) || count < 0 || count > source[kind as "regular" | "merc" | "cav"]))) return INVALID_MOVE;
    const leaders = requestLeaders;
    if (landMoveIssue(G, p, {from, to, units: stack, leaders}, unitPower)) return INVALID_MOVE;
    if (new Set(leaders).size !== leaders.length || leaders.some((id) => !availableLeaders.includes(id))) return INVALID_MOVE;
    // Rule 13.1: "One or more army leaders may move without accompanying land
    // units as long as they don't enter a space controlled by an enemy power or
    // containing enemy units."  The control half needs its own check because
    // `canMoveLandTo` lets a normal formation march into an enemy-controlled
    // space when the powers are at war.
    if (leadersOnly) {
        if (ownersWithLand(G, to).some((owner) => !friendlyController(G, p, owner))) return INVALID_MOVE;
        const control = G.spaces[to].control;
        const enemyControl = isPower(control) ? atWar(G, p, control) : atWarWithMinor(G, p, control as MinorPower);
        if (enemyControl) return INVALID_MOVE;
    }
    // Rule 20.10: the Duke of Guise may not leave the French religious struggle area.
    if (leaders.includes("guise") && !inFrenchReligiousArea(to)) return INVALID_MOVE;
    if (G.scenario === "tutorial" && (leaders.length > 2 || landCount(stack) > formationCapacity(leaders))) return INVALID_MOVE;
    // Rule 5.2: a Move action moves one formation, which may not contain more
    // land units than the Command Ratings of its leaders allow.
    if (landCount(stack) > formationCapacity(leaders)) return INVALID_MOVE;
    if (spaceHasEnemyLand(G, p, from) && G.spaces[from].siege !== undefined && !besiegerOwners(G, from).includes(p)) {
        // Units under siege may not move out.
        return INVALID_MOVE;
    }
    // Rule 13.1: "No army leader or unit may participate in a Move action if it
    // occupies an enemy fortified space that their power placed under siege
    // (Section 15) earlier in the impulse."  Marching the besiegers away in the
    // same impulse they closed the siege is therefore illegal; they must wait
    // for a later impulse.
    if (G.spaces[from].siege?.by === p && G.spaces[from].siege.sinceImpulse >= G.impulse) {
        return INVALID_MOVE;
    }
    const dest = G.spaces[to];
    const siegeBefore = dest.siege;
    // Rule 15.2: moving a friendly formation into a besieged fortification
    // starts a relief battle instead of a normal siege or field battle.
    // A friendly stack already in the space counts as inside; when the siege
    // predates the `inside` model any friendly stack qualifies (the test
    // setups for Rouen have France already inside).
    const isRelief = G.scenario !== "tutorial" && siegeBefore !== undefined && !besiegerOwners(G, to).includes(p) &&
        ownersWithLand(G, to).some((owner) => friendlyController(G, p, owner) && !besiegerOwners(G, to).includes(owner as Power)) &&
        besiegerOwners(G, to).some((b) => atWar(G, p, b));
    const pUnitsInside = totalLand(G, to, [p]);
    const insideBeforeStack = G.spaces[to].land[p];
    const insideUnitsBefore: LandStack = {
        regular: insideBeforeStack?.regular ?? 0, merc: insideBeforeStack?.merc ?? 0, cav: insideBeforeStack?.cav ?? 0,
    };
    const insideLeadersBefore = G.spaces[to].leaders.filter((id) => {
        const leader = LEADER_BY_ID[id];
        return leader?.power === p && leaderIsArmy(id);
    });
    const destControl = dest.control;
    // Rule 9.5: Spain may not enter Ireland/Scotland until the England-Spain
    // DOW cost is 3 CP or less; entry then triggers war with England. English
    // entry into the Netherlands likewise triggers war with Spain — but the
    // printed trigger list reads "English troops entering the Netherlands
    // (unless allied with Spain)", so an alliance suppresses it.
    if (spanishEntryRestricted(G, p, to)) return INVALID_MOVE;
    triggerSpanishEntryWar(G, p, to, ctx);
    if (p === "england" && SPACE_BY_ID[to]?.area === "netherlands" && !allied(G, "england", "spain")) {
        if (!atWar(G, "england", "spain")) setWar(G, "england", "spain", ctx);
    }
    const canEnter = friendlyControlled(G, p, to)
        || destControl === "independent"
        || (isPower(destControl) ? atWar(G, p, destControl) : atWarWithMinor(G, p, destControl as MinorPower));
    const otherUnits = ownersWithLand(G, to).filter((c) => !friendlyController(G, p, c));
    // Rule 13.1: a formation may only enter a space containing another power's
    // units when every one of those units is an enemy (at war).  A neutral
    // power's stack may not be walked into.  Exception: "Independent regulars
    // in an independent key (Section 24.7) never prevent the entry of a
    // formation", so an independent garrison is not a blocker.
    const blockers = otherUnits.filter((c) => c !== "independent");
    const allEnemies = blockers.every((c) =>
        isPower(c) ? atWar(G, p, c) : atWarWithMinor(G, p, c as MinorPower));
    if (!canEnter && (G.scenario === "tutorial" || blockers.length === 0 || !allEnemies)) {
        return INVALID_MOVE;
    }
    const cost = passBetween(from, to) ? 2 : 1;
    if (G.powers[p].cp < cost) return INVALID_MOVE;
    if (offerActionResponse(G, ctx, "moveLand", args)) return;
    if (!spend(G, p, cost, "moveLand")) {
        return INVALID_MOVE;
    }
    // Interception is resolved before the active formation enters (13.2).
    if (!isRelief && G.scenario !== "tutorial" && ctx.events?.setActivePlayers !== undefined) {
        const candidates = landInterceptCandidates(G, p, from, to);
        if (candidates.length > 0 && candidates.every((candidate) => ownerOf(G, candidate.power) !== undefined)) {
            G.pendingLandIntercept = {
                active: p, from, to, unitPower, stack: {...stack}, leaders: [...leaders], leadersOnly,
                candidates, intercepted: false,
            };
            advanceLandIntercept(G, ctx);
            return;
        }
    }
    const intercepted = !isRelief && attemptLandInterception(G, ctx, p, from, to);
    const tgt = ensureLand(G, to, unitPower);
    if (!leadersOnly) {
        moveLandWithWalloons(source!, tgt, stack, {
            sourceController: unitPower, sourceLocation: from, targetController: unitPower, targetLocation: to,
        });
        if (landCount(source!) === 0) delete G.spaces[from].land[unitPower];
    }
    if (p === "ottoman" && unitPower === "ottoman" && G.morisco?.space === from &&
        landCount(G.spaces[from].land.ottoman) === 0) {
        G.morisco.space = to;
        G.morisco.units = Math.min(G.morisco.units, landCount(G.spaces[to].land.ottoman));
    }
    for (const id of leaders) {
        G.spaces[from].leaders = G.spaces[from].leaders.filter((x) => x !== id);
        G.spaces[to].leaders.push(id);
        G.leaders[id].location = to;
    }
    // Rule 13.1: "If an army leader is ever alone in an unfortified space when
    // enemy land units enter (due to enemy movement, retreat or interception),
    // that leader is captured."  The same sentence continues: "If a naval
    // leader is ever alone in an unfortified space ..., place that leader on
    // the Turn Track to reenter play on the next turn."
    if (!leadersOnly && !isFortifiedSpace(G, to)) {
        const isAlone = (id: string): boolean => {
            const owner = LEADER_BY_ID[id]?.power;
            return owner !== undefined && !friendlyController(G, p, owner) && totalLand(G, to, [owner]) === 0;
        };
        const lone = G.spaces[to].leaders.filter(isAlone);
        const army = lone.filter((id) => leaderIsArmy(id));
        if (army.length > 0) captureLeaders(G, to, army.map((id) => LEADER_BY_ID[id].power), p);
        for (const id of lone.filter((candidate) => leaderIsNaval(candidate))) {
            G.spaces[to].leaders = G.spaces[to].leaders.filter((x) => x !== id);
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            pushLog(G, `${LEADER_BY_ID[id]?.name ?? id} is caught alone and returns to the Turn Track.`);
        }
    }
    pushLog(G, `${powerLabel(p)} moves ${landCount(stack)} unit(s) from ${SPACE_BY_ID[from].name} to ${SPACE_BY_ID[to].name}.`);
    if (isRelief) {
        if (ctx.events?.setActivePlayers !== undefined) {
            G.pendingReliefWithhold = {space: to, from, power: p, inside: insideUnitsBefore,
                insideLeaders: insideLeadersBefore, reliefUnits: {...stack}, reliefLeaders: [...leaders]};
            pushLog(G, `${powerLabel(p)} may withhold units inside ${SPACE_BY_ID[to].name} from the relief battle.`);
            return;
        }
        reliefBattle(G, ctx, to, p, from, stack, leaders, pUnitsInside);
        return;
    }
    if (G.stormImpulse === G.impulse) G.stormMoved = [...(G.stormMoved ?? []), to];
    if (G.tutorialEffects?.stormImpulse === G.impulse) G.tutorialEffects.movedAfterStorm?.push(to);
    // Marching the besiegers away lifts the siege (rule 15.3).
    const oldSiege = G.spaces[from].siege;
    if (oldSiege !== undefined) {
        // Snapshot the besieging owners before the siege is deleted, because
        // `besiegerOwners` derives them from `state.siege` (now gone).
        const besiegers = [...besiegerOwners(G, from)];
        if (besiegers.includes(p)) {
            const stillBesieging = totalLand(G, from, besiegers);
            const defenders = defenderLandCount(G, from);
            if (stillBesieging <= defenders) {
                delete G.spaces[from].siege;
                pushLog(G, `The siege of ${SPACE_BY_ID[from].name} is lifted.`);
                // Rule 15.3: the remaining besiegers must now retreat.
                const captor = isPower(G.spaces[from].control) ? G.spaces[from].control : p;
                for (const owner of besiegers) {
                    if (!isPower(owner)) continue;
                    const leaders = G.spaces[from].leaders.filter((id) => LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id));
                    retreatLand(G, owner, from, [owner], leaders, captor);
                }
            }
        }
    }

    if (offerInterception(G, ctx, "field", from, to, p, [unitPower])) return;
    const arrival = {kind: "landArrival" as const, power: p, from, to, intercepted, unitPower, stack, leaders, avoided: false};
    if (traceOf(ctx)?.dice.length && deferStep(ctx, arrival)) return;
    resumeLandArrival(G, ctx, arrival);
};

type LandInterceptMoveContinuation = Pick<NonNullable<VQGame["pendingLandIntercept"]>,
    "active" | "from" | "to" | "unitPower" | "stack" | "leaders" | "leadersOnly" | "intercepted">;

/** Continue the active move after the interactive interception choices conclude. */
const finishLandMoveAfterInterception = (
    G: VQGame, ctx: Ctx, pending: LandInterceptMoveContinuation,
): void => {
    const {active: p, from, to, unitPower, stack, leaders, leadersOnly, intercepted} = pending;
    const source = G.spaces[from].land[unitPower];
    const tgt = ensureLand(G, to, unitPower);
    if (!leadersOnly) {
        moveLandWithWalloons(source!, tgt, stack, {
            sourceController: unitPower, sourceLocation: from, targetController: unitPower, targetLocation: to,
        });
        if (landCount(source!) === 0) delete G.spaces[from].land[unitPower];
    }
    if (p === "ottoman" && unitPower === "ottoman" && G.morisco?.space === from &&
        landCount(G.spaces[from].land.ottoman) === 0) {
        G.morisco.space = to;
        G.morisco.units = Math.min(G.morisco.units, landCount(G.spaces[to].land.ottoman));
    }
    for (const id of leaders) {
        G.spaces[from].leaders = G.spaces[from].leaders.filter((x) => x !== id);
        G.spaces[to].leaders.push(id);
        G.leaders[id].location = to;
    }
    // Rule 13.1: "If an army leader is ever alone in an unfortified space when
    // enemy land units enter (due to enemy movement, retreat or interception),
    // that leader is captured."  The same sentence continues: "If a naval
    // leader is ever alone in an unfortified space ..., place that leader on
    // the Turn Track to reenter play on the next turn."
    if (!leadersOnly && !isFortifiedSpace(G, to)) {
        const isAlone = (id: string): boolean => {
            const owner = LEADER_BY_ID[id]?.power;
            return owner !== undefined && !friendlyController(G, p, owner) && totalLand(G, to, [owner]) === 0;
        };
        const lone = G.spaces[to].leaders.filter(isAlone);
        const army = lone.filter((id) => leaderIsArmy(id));
        if (army.length > 0) captureLeaders(G, to, army.map((id) => LEADER_BY_ID[id].power), p);
        for (const id of lone.filter((candidate) => leaderIsNaval(candidate))) {
            G.spaces[to].leaders = G.spaces[to].leaders.filter((x) => x !== id);
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            pushLog(G, `${LEADER_BY_ID[id]?.name ?? id} is caught alone and returns to the Turn Track.`);
        }
    }
    pushLog(G, `${powerLabel(p)} moves ${landCount(stack)} unit(s) from ${SPACE_BY_ID[from].name} to ${SPACE_BY_ID[to].name}.`);
    if (G.stormImpulse === G.impulse) G.stormMoved = [...(G.stormMoved ?? []), to];
    if (G.tutorialEffects?.stormImpulse === G.impulse) G.tutorialEffects.movedAfterStorm?.push(to);
    // Marching the besiegers away lifts the siege (rule 15.3).
    const oldSiege = G.spaces[from].siege;
    if (oldSiege !== undefined) {
        // Snapshot the besieging owners before the siege is deleted, because
        // `besiegerOwners` derives them from `state.siege` (now gone).
        const besiegers = [...besiegerOwners(G, from)];
        if (besiegers.includes(p)) {
            const stillBesieging = totalLand(G, from, besiegers);
            const defenders = defenderLandCount(G, from);
            if (stillBesieging <= defenders) {
                delete G.spaces[from].siege;
                pushLog(G, `The siege of ${SPACE_BY_ID[from].name} is lifted.`);
                // Rule 15.3: the remaining besiegers must now retreat.
                const captor = isPower(G.spaces[from].control) ? G.spaces[from].control : p;
                for (const owner of besiegers) {
                    if (!isPower(owner)) continue;
                    const leaders = G.spaces[from].leaders.filter((id) => LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id));
                    retreatLand(G, owner, from, [owner], leaders, captor);
                }
            }
        }
    }

    if (offerInterception(G, ctx, "field", from, to, p, [unitPower])) return;
    const arrival = {kind: "landArrival" as const, power: p, from, to, intercepted, unitPower, stack, leaders, avoided: false};
    if (traceOf(ctx)?.dice.length && deferStep(ctx, arrival)) return;
    resumeLandArrival(G, ctx, arrival);
};

/**
 * Rule 13.2: the current adjacent enemy owner declares which formation
 * (leaders + land units) attempts to intercept, or declines/finishes trying.
 */
export const chooseLandIntercept = (
    G: VQGame,
    ctx: Ctx,
    args: {attempt?: boolean; from?: string; units?: Partial<LandStack>; leaders?: string[]; done?: boolean},
): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseLandIntercept", args)) return INVALID_MOVE;
    const pending = G.pendingLandIntercept;
    if (pending === undefined || pending.current === undefined) return INVALID_MOVE;
    const candidate = pending.current;
    if (ownerOf(G, candidate.power) !== ctx.playerID) return INVALID_MOVE;
    if (args.done === true) {
        pending.skippedPowers = [...new Set([...(pending.skippedPowers ?? []), candidate.power])];
        delete pending.current;
        eventsOf(ctx).endStage();
        if (advanceLandIntercept(G, ctx)) return;
        finishLandMoveAfterInterception(G, ctx, pending);
        return;
    }
    if (args.from !== candidate.space || typeof args.attempt !== "boolean") return INVALID_MOVE;
    if (args.attempt) {
        const power = candidate.power;
        const from = candidate.space;
        const sourceStack = G.spaces[from].land[power];
        if (sourceStack === undefined) return INVALID_MOVE;
        const availableLeaders = G.spaces[from].leaders
            .filter((id) => LEADER_BY_ID[id]?.power === power && leaderIsArmy(id));
        const selected = args.leaders ?? [];
        if (selected.length > 2 || new Set(selected).size !== selected.length ||
            selected.some((id) => !availableLeaders.includes(id))) return INVALID_MOVE;
        const capacity = formationCapacity(selected);
        let moving: LandStack;
        if (args.units === undefined) {
            moving = {regular: 0, merc: 0, cav: 0};
            let remaining = capacity;
            for (const kind of ["regular", "merc", "cav"] as const) {
                moving[kind] = Math.min(sourceStack[kind], remaining);
                remaining -= moving[kind];
            }
        } else {
            moving = {regular: args.units.regular ?? 0, merc: args.units.merc ?? 0, cav: args.units.cav ?? 0};
        }
        for (const kind of ["regular", "merc", "cav"] as const) {
            if (!Number.isInteger(moving[kind]) || moving[kind] < 0 || moving[kind] > sourceStack[kind]) return INVALID_MOVE;
        }
        if (landCount(moving) < 1 || landCount(moving) > capacity) return INVALID_MOVE;
        if (G.interceptedThisImpulse?.impulse !== G.impulse) G.interceptedThisImpulse = {impulse: G.impulse, spaces: []};
        if (!G.interceptedThisImpulse.spaces.includes(from)) G.interceptedThisImpulse.spaces.push(from);
        const ottomanCavalry = power === "ottoman" && moving.cav > 0 ? 1 : 0;
        const enemyCavalry = power !== "ottoman" && pending.active === "ottoman" &&
            (G.spaces[pending.from].land.ottoman?.cav ?? 0) > 0 ? -1 : 0;
        const telescope = G.powers[power].scienceBonuses.includes("telescope") ? 1 : 0;
        const modifier = Math.max(0, ...selected.map((id) => LEADER_BY_ID[id].battle)) +
            ottomanCavalry + enemyCavalry + telescope;
        const dice = roll(ctx, 2);
        const total = dice[0] + dice[1] + modifier;
        pushLog(G, `${powerLabel(power)} interception from ${SPACE_BY_ID[from].name}: [${dice.join(",")}] + ${modifier} = ${total}.`);
        if (total >= 9) {
            const target = ensureLand(G, pending.to, power);
            for (const kind of ["regular", "merc", "cav"] as const) {
                sourceStack[kind] -= moving[kind];
                target[kind] += moving[kind];
            }
            cleanupLand(G, from, power);
            moveLeaders(G, from, pending.to, selected);
            pushLog(G, `${powerLabel(power)} intercepts the move into ${SPACE_BY_ID[pending.to].name}.`);
            reconcileSiege(G, from, pending.to);
            G.interceptedByThisMove = {...(G.interceptedByThisMove ?? {}), [pending.to]: power};
            pending.intercepted = true;
            pending.succeededPower = power;
        }
    }
    delete pending.current;
    eventsOf(ctx).endStage();
    if (advanceLandIntercept(G, ctx)) return;
    finishLandMoveAfterInterception(G, ctx, pending);
};


/**
 * Rule 13.3: the current defending group chooses whether to avoid battle,
 * its destination, and which land units / army leaders attempt the move.
 */
export const chooseLandAvoid = (
    G: VQGame,
    ctx: Ctx,
    args: {attempt: boolean; destination?: string; units?: Partial<LandStack>; leaders?: string[]},
): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseLandAvoid", args)) return INVALID_MOVE;
    const pending = G.pendingLandAvoid;
    if (pending === undefined || pending.owner === undefined || pending.major === undefined) return INVALID_MOVE;
    if (ownerOf(G, pending.major) !== ctx.playerID) return INVALID_MOVE;
    if (typeof args.attempt !== "boolean") return INVALID_MOVE;
    if (args.attempt) {
        if (args.destination === undefined || !(pending.destinations ?? []).includes(args.destination)) return INVALID_MOVE;
        const stack = G.spaces[pending.space].land[pending.owner];
        if (stack === undefined) return INVALID_MOVE;
        const chosen: LandStack = {
            regular: args.units?.regular ?? stack.regular,
            merc: args.units?.merc ?? stack.merc,
            cav: args.units?.cav ?? stack.cav,
        };
        for (const kind of ["regular", "merc", "cav"] as const) {
            if (!Number.isInteger(chosen[kind]) || chosen[kind] < 0 || chosen[kind] > stack[kind]) return INVALID_MOVE;
        }
        const availableLeaders = G.spaces[pending.space].leaders
            .filter((id) => LEADER_BY_ID[id]?.power === pending.owner && leaderIsArmy(id));
        const selected = args.leaders ?? availableLeaders;
        if (new Set(selected).size !== selected.length || selected.some((id) => !availableLeaders.includes(id))) return INVALID_MOVE;
        if (landCount(chosen) === 0 && selected.length === 0) return INVALID_MOVE;
        const coveredByLostBattle = formationFullyReserved(G, pending.owner, pending.space);
        let success = true;
        if (!coveredByLostBattle) {
            const ottomanCavalry = pending.owner === "ottoman" && chosen.cav > 0 ? 1 : 0;
            const enemyCavalry = pending.owner !== "ottoman" && (G.spaces[pending.space].land.ottoman?.cav ?? 0) > 0 ? -1 : 0;
            const telescope = G.powers[pending.major].scienceBonuses.includes("telescope") ? 1 : 0;
            const modifier = Math.max(0, ...selected.map((id) => LEADER_BY_ID[id].battle)) +
                ottomanCavalry + enemyCavalry + telescope;
            const dice = roll(ctx, 2);
            const total = dice[0] + dice[1] + modifier;
            success = total >= 9;
            pushLog(G, `${controllerLabel(pending.owner)} avoid-battle at ${SPACE_BY_ID[pending.space].name}: [${dice.join(",")}] + ${modifier} = ${total}.`);
        } else {
            pushLog(G, `${controllerLabel(pending.owner)} automatically avoids battle after losing a field battle.`);
        }
        if (success) {
            const target = ensureLand(G, args.destination, pending.owner);
            for (const kind of ["regular", "merc", "cav"] as const) stack[kind] -= chosen[kind];
            addLandStackCounts(target, chosen, {controller: pending.owner, sourceLocation: pending.space, targetLocation: args.destination});
            cleanupLand(G, pending.space, pending.owner);
            moveLeaders(G, pending.space, args.destination, selected);
            pushLog(G, `${controllerLabel(pending.owner)} avoids battle and moves to ${SPACE_BY_ID[args.destination].name}.`);
            reconcileSiege(G, pending.space, args.destination);
        }
    }
    pending.owners.shift();
    delete pending.owner;
    delete pending.major;
    delete pending.destinations;
    eventsOf(ctx).endStage();
    if (advanceLandAvoid(G, ctx)) return;
    const arrival = {
        kind: "landArrival" as const, power: pending.active, from: pending.from, to: pending.space,
        intercepted: pending.intercepted, unitPower: pending.unitPower, stack: pending.stack,
        leaders: pending.leaders, avoided: true, transported: pending.transported,
    };
    resumeLandArrival(G, ctx, arrival);
};

export const resumeLandArrival = (G: VQGame, ctx: Ctx, arrival: Extract<SettlementStep, {kind: "landArrival"}>): void => {
    const {power: p, from, to, unitPower, leaders, stack, intercepted} = arrival;
    if (!landCount(G.spaces[to].land[unitPower])) return;
    // Rule 13.3: defenders may attempt to avoid battle before it is fought.
    // An interception only bars the intercepting power's own units from
    // avoiding, so allied co-defenders in the space still get their attempt.
    if (!arrival.avoided && !friendlyControlled(G, p, to)) {
        if (ctx.events?.setActivePlayers !== undefined) {
            const options = landAvoidOptions(G, p, to, from);
            if (options.length > 0 && options.every((option) => ownerOf(G, option.major) !== undefined)) {
                G.pendingLandAvoid = {
                    active: p, space: to, from, unitPower: arrival.unitPower,
                    stack: {...arrival.stack}, leaders: [...arrival.leaders],
                    intercepted: arrival.intercepted, transported: arrival.transported,
                    owners: options.map((option) => ({owner: option.owner, major: option.major})),
                };
                advanceLandAvoid(G, ctx);
                return;
            }
        }
        const avoided = attemptLandAvoidBattle(G, ctx, p, to, from);
        if ((avoided || traceOf(ctx)?.dice.length) && deferStep(ctx, {...arrival, avoided: true})) return;
    }
    const hostile = ownersWithLand(G, to)
        .filter((c) => !friendlyController(G, p, c))
        .filter((c) => isPower(c) ? atWar(G, p, c) : true);
    const defenders = totalLand(G, to, hostile);
    if (defenders > 0) {
        if (intercepted) {
            fieldBattle(G, ctx, to, p, hostile, from, !!arrival.transported, [unitPower], formationCapacity(leaders));
            return;
        }
        if (G.scenario === "tutorial") {
            startBattle(G, ctx, "field", to, p, hostile, from, [unitPower]);
            if (arrival.transported && G.pendingBattle !== undefined) G.pendingBattle.transported = true;
            return;
        }
        const fortressDefender = hostile.find(isPower);
        // Rule 13.4: a major power's units may only withdraw into the
        // fortifications when that power controls the destination space.  A
        // major stack sitting in a fortress controlled by someone else fights a
        // field battle instead of being besieged without one.  Inactive minor
        // and independent garrisons hold their ground and withdraw regardless
        // (rule 24.1 / 24.7), so they keep the normal path.
        const garrisonWithdraws = fortressDefender === undefined ||
            friendlyControlled(G, fortressDefender as Power, to);
        if (isFortifiedSpace(G, to) && defenders <= 4 && garrisonWithdraws) {
            const defenderPower = fortressDefender;
            if (defenderPower !== undefined && friendlyControlled(G, defenderPower as Power, to)) {
                const decider = (isPower(G.spaces[to].control) ? G.spaces[to].control : defenderPower) as Power;
                if (ownerOf(G, decider) !== undefined) {
                    G.pendingWithdraw = {
                        active: p, unitPower, defender: decider, space: to, origin: from,
                        formationCap: formationCapacity(leaders), transported: arrival.transported,
                    };
                    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, decider)!]: "withdrawChoice"}});
                    return;
                }
            }
            if (totalLand(G, to, [unitPower]) > defenders) {
                addBesieger(G, to, p);
                pushLog(G, `The defenders of ${SPACE_BY_ID[to].name} withdraw into the fortifications; the space is under siege.`);
            } else if (G.powers[p].cp >= 1) {
                G.pendingContinue = {power: p, unitPower, origin: from, space: to, units: {...stack}, leaders: [...leaders]};
                pushLog(G, "The defenders withdraw; the active formation may spend 1 CP to continue or return.");
            } else {
                const st = G.spaces[to].land[unitPower];
                if (st !== undefined) {
                    delete G.spaces[to].land[unitPower];
                    const back = ensureLand(G, from, unitPower);
                    addLandStackCounts(back, st, {controller: unitPower, sourceLocation: to, targetLocation: from});
                    for (const id of leaders) {
                        G.spaces[to].leaders = G.spaces[to].leaders.filter((x) => x !== id);
                        G.spaces[from].leaders.push(id);
                        G.leaders[id].location = from;
                    }
                    pushLog(G, "Not enough troops to besiege the space; the formation returns.");
                }
            }
        } else {
            // Rule 14 step 2: only the moving formation contributes dice.
            fieldBattle(G, ctx, to, p, hostile, from, !!arrival.transported, [unitPower], formationCapacity(leaders));
        }
        return;
    }
    if (isFortifiedSpace(G, to) && !friendlyControlled(G, p, to)) {
        addBesieger(G, to, p);
        pushLog(G, `${SPACE_BY_ID[to].name} is under siege.`);
    }
};

/**
 * Finish a naval move once the moving fleet is already in the destination:
 * resolve interception, avoid battle and the ensuing naval combat.  The
 * interception helper can pause for the #14 response window or for the
 * intercepting power's announcement order (rule 13.2); the partial state is
 * kept in G.pendingBeacon / G.pendingInterceptionOrder and this helper is
 * re-entered afterwards.
 */
export const resolveNavalArrival = (
    G: VQGame, ctx: Ctx, p: Power, to: string, hit: boolean, avoidDone = false, destinationHadFriendly = false,
): void => {
    if (!avoidDone && traceOf(ctx)?.dice.length && deferStep(ctx, {kind: "navalArrival", power: p, to, intercepted: hit})) return;
    if (!countAtLocation(G, to, p)) return;
    if (!hit && !avoidDone) {
        // Rule 16.1 step 5: enemy fleets may avoid battle only when the arriving
        // stack is oriented vertically.  A fleet that joins friendly ships in
        // the destination is placed normally (step 2), so no avoid-battle
        // attempt is possible ("avoid battle is resolved before choosing the
        // order of multiple enemies").
        if (!destinationHadFriendly) attemptNavalAvoidBattle(G, ctx, p, to);
        if (G.pendingNavalAvoid !== undefined) return;
        if (traceOf(ctx)?.dice.length && deferStep(ctx, {kind: "navalBattle", power: p, to, intercepted: hit})) return;
    }
    const enemies = navalEnemies(G, to, p);
    if (enemies.length > 1) {
        G.pendingNavalOrder = {attacker: p, location: to, enemies};
    } else {
        resolveNavalCombat(G, ctx, to, p, hit, true);
    }
};

/**
 * Rule 16.1 step 5: the enemy fleet chooses whether to attempt avoid battle
 * and, if it does, which legal destination it attempts to move to.
 */
export const chooseNavalAvoid = (
    G: VQGame, ctx: Ctx, args: {attempt: boolean; destination?: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalAvoid;
    if (pending === undefined || pending.defender === undefined) return INVALID_MOVE;
    if (seatOwnerOf(G, pending.defender) === undefined || seatOwnerOf(G, pending.defender) !== ctx.playerID) return INVALID_MOVE;
    const active = pending.active;
    const location = pending.location;
    if (!resolveNavalAvoidChoice(G, ctx, args)) return INVALID_MOVE;
    eventsOf(ctx).endStage();
    if (!advanceNavalAvoid(G, ctx)) resolveNavalArrival(G, ctx, active, location, false, true);
};

/** Rule 16.2 step 9: the retreating fleet's owner chooses a legal destination. */
export const chooseNavalRetreat = (
    G: VQGame, ctx: Ctx, args: {destination: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalRetreat;
    if (pending === undefined) return INVALID_MOVE;
    if (ownerOf(G, pending.decider) === undefined || ownerOf(G, pending.decider) !== ctx.playerID) return INVALID_MOVE;
    if (!pending.candidates.includes(args.destination)) return INVALID_MOVE;
    const {location, owners, portAttacker, continuation} = pending;
    if (!retreatNaval(G, location, owners, portAttacker, args.destination)) return INVALID_MOVE;
    delete G.pendingNavalRetreat;
    eventsOf(ctx).endStage();
    if (continuation.kind === "combat") {
        resolveNavalCombat(G, ctx, location, continuation.attacker, continuation.intercepted, true);
    } else if (continuation.kind === "navalOrder") {
        resumeNavalOrder(G, ctx);
    } else {
        resolvePendingWarNavalBattle(G, ctx);
    }
};

/**
 * Drain one queued rule 9.4 immediate naval battle.  The settlement flow calls
 * this only when no other pending interaction remains, so the automatic
 * full-game naval battle resolution mirrors every other full-game naval fight.
 */
export const resolvePendingWarNavalBattle = (G: VQGame, ctx: Ctx): void => {
    const queue = G.pendingWarNavalBattles;
    if (queue === undefined || queue.length === 0) return;
    const next = queue.shift()!;
    if (queue.length === 0) delete G.pendingWarNavalBattles;
    const present = (power: Power): boolean =>
        navalCount(G.seaZones[next.location].naval[power]) > 0 ||
        (power === "spain" && G.armada?.location === next.location);
    if (!present(next.attacker) || !present(next.defender)) return;
    resolveNavalCombatEnemy(G, ctx, next.location, next.attacker, next.defender, {kind: "warNaval"});
};

const finishNavalMove = (
    G: VQGame,
    ctx: Ctx,
    p: Power,
    from: string,
    to: string,
    destinationHadEnemy: boolean,
    intercepted = false,
    beaconSkipAt?: string,
    announced?: InterceptionCandidate,
    destinationHadFriendly = false,
): void => {
    let hit = intercepted;
    if (!hit) {
        const result = attemptNavalInterception(G, ctx, p, from, to, destinationHadEnemy, beaconSkipAt, announced, false, destinationHadFriendly);
        if (result === "paused" || result === "choice") return;
        hit = result;
    }
    resolveNavalArrival(G, ctx, p, to, hit, false, destinationHadFriendly);
};

/** Continue a paid naval action after an interception or battle choice. */
export const resolveNavalMoves = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingNavalMoves;
    if (pending === undefined) return;
    const trace = traceOf(ctx);
    if (trace && (trace.next.length || trace.dice.length || G.pendingNavalOrder)) return;
    if (trace && pending.arrivals.length && (ctx.activePlayers && Object.keys(ctx.activePlayers).length)) {
        deferStep(ctx, {kind: "arrivals"});
        return;
    }
    while (pending.arrivals.length > 0) {
        if (G.pendingBattle || G.pendingIntercept || G.pendingBeacon || G.pendingInterceptionOrder || G.pendingNavalOrder) return;
        const {from, to, destinationHadEnemy, destinationHadFriendly} = pending.arrivals.shift()!;
        const p = pending.power;
        if (G.scenario === "tutorial") {
            if (offerInterception(G, ctx, "naval", from, to, p)) return;
            const enemies = ownersWithNaval(G, to).filter((owner) => !friendlyController(G, p, owner) &&
                owner !== "independent" && controllersEnemy(G, p, owner));
            if (enemies.length) startBattle(G, ctx, "naval", to, p, enemies, from);
        } else {
            finishNavalMove(G, ctx, p, from, to, destinationHadEnemy, false, undefined, undefined, destinationHadFriendly === true);
        }
        if (trace && (trace.next.length || trace.dice.length)) return;
    }
    delete G.pendingNavalMoves;
};

export type NavalMoveOrder = {from: string; to: string};

/** Rule 16.1: declare all fleets before moving any; each action costs 1 CP. */
export const moveNaval = (G: VQGame, ctx: Ctx, args: NavalMoveOrder | {fleets: NavalMoveOrder[]}): void | typeof INVALID_MOVE => {
    if (moveError(G, "moveNaval", args) || ctx.phase !== "action") return INVALID_MOVE;
    const p = power(G, ctx);
    const fleets = "fleets" in args ? args.fleets : [args];
    if (!Array.isArray(fleets) || fleets.length === 0 || new Set(fleets.map((entry) => entry.from)).size !== fleets.length ||
        fleets.some(({from, to}) => moveError(G, "moveNaval", {from, to}) || !canMoveNavalTo(G, p, from, to))) return INVALID_MOVE;
    if (offerActionResponse(G, ctx, "moveNaval", args)) return;
    if (!spend(G, p, 1, "moveNaval")) return INVALID_MOVE;
    // Rule 9.5: a Spanish squadron sailing into an Irish or Scottish port is an
    // immediate war trigger; the entry itself is already gated above by
    // `canMoveNavalTo`, so this only records the war.
    for (const {to} of fleets) triggerSpanishEntryWar(G, p, to, ctx);
    const location = (id: string) => isSeaZone(id) ? G.seaZones[id as keyof VQGame["seaZones"]] : G.spaces[id];
    // Snapshot and remove every departing stack before adding arrivals. This
    // prevents a fleet from moving twice through another declared origin.
    const departures = fleets.map(({from, to}) => {
        const stack = location(from).naval[p];
        return {
            from, to,
            sources: stack === undefined
                ? []
                : navalSourcesOfStack(from, p, stack).map((entry) => ({...entry})),
            leaders: location(from).leaders.filter((id) => leaderPower(G, id) === p && leaderIsNaval(id)),
            armada: p === "spain" && G.armada?.location === from,
            destinationHadEnemy: ownersWithNaval(G, to).some((owner) => !friendlyController(G, p, owner)),
            destinationHadFriendly: ownersWithNaval(G, to).some((owner) => friendlyController(G, p, owner)),
        };
    });
    for (const {from, leaders} of departures) {
        delete location(from).naval[p];
        location(from).leaders = location(from).leaders.filter((id) => !leaders.includes(id));
    }
    for (const {from, to, sources, leaders, armada} of departures) {
        for (const entry of sources) {
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                if (entry[kind] > 0) addNavalUnitsWithSource(G, to, p, kind, entry[kind], entry.owner, entry.origin);
            }
        }
        for (const id of leaders) {
            location(to).leaders.push(id);
            G.leaders[id].location = to;
        }
        if (armada) G.armada!.location = to;
        pushLog(G, `${powerLabel(p)} sails from ${from} to ${to}.`);
    }
    // Fleets converging on one destination fight together, once.
    G.pendingNavalMoves = {power: p, arrivals: departures
        .filter((entry, index) => departures.findIndex((other) => other.to === entry.to) === index)
        .map(({from, to, destinationHadEnemy, destinationHadFriendly}) => ({from, to, destinationHadEnemy, destinationHadFriendly}))};
    resolveNavalMoves(G, ctx);
};

/**
 * #14 Beacon Fires response: played by the intercepting power after a legal
 * home-port naval interception has been announced but before its die roll.
 * It consumes the card, makes the interception automatic and records the +2
 * dice for the resulting naval battle.  The same move serves the campaign
 * interception loop and the two-player tutorial: the latter keeps
 * `pendingIntercept` while the response window is open and resolves it in
 * `resolveBeaconInterception`.
 */
export const respondBeaconFires = (G: VQGame, ctx: Ctx, args: {choice: "play" | "decline"}): void | typeof INVALID_MOVE => {
    const pending = G.pendingBeacon;
    if (pending === undefined || (args.choice !== "play" && args.choice !== "decline")) return INVALID_MOVE;
    if (ctx.playerID === undefined || ctx.playerID === null || ownerOf(G, pending.defender) !== ctx.playerID) return INVALID_MOVE;
    if (ctx.activePlayers?.[ctx.playerID] !== "beaconResponse") return INVALID_MOVE;
    if (args.choice === "play" && !G.powers[pending.defender].cards.includes("vq-014")) return INVALID_MOVE;
    delete G.pendingBeacon;
    eventsOf(ctx).endStage();
    if (G.pendingIntercept !== undefined) {
        resolveBeaconInterception(G, ctx, pending.from, args.choice === "play");
        return;
    }
    if (args.choice === "play") {
        playBeaconFires(G, pending.defender);
        completeNavalInterception(G, pending.defender, pending.from, pending.to);
        finishNavalMove(G, ctx, pending.power, pending.moveFrom, pending.to, pending.destinationHadEnemy, true);
        resolveNavalMoves(G, ctx);
    } else {
        pushLog(G, `${powerLabel(pending.defender)} declines Beacon Fires.`);
        finishNavalMove(G, ctx, pending.power, pending.moveFrom, pending.to, pending.destinationHadEnemy, false, pending.from,
            {location: pending.from, power: pending.defender});
        resolveNavalMoves(G, ctx);
    }
};

/**
 * Rule 13.2 announcement order: the intercepting power picks which of its
 * eligible stacks attempts the interception next.  The choice is only opened
 * when that power has more than one stack, so single-stack interceptions keep
 * resolving automatically.
 */
export const chooseInterceptionOrder = (G: VQGame, ctx: Ctx, args: {from: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingInterceptionOrder;
    if (pending === undefined || ctx.playerID === undefined || ctx.playerID === null ||
        seatOwnerOf(G, pending.defender) !== ctx.playerID) return INVALID_MOVE;
    if (ctx.activePlayers?.[ctx.playerID] !== "interceptionOrder") return INVALID_MOVE;
    const option = interceptionOrderOptions(G).find((entry) => entry.id === args.from);
    if (option === undefined) return INVALID_MOVE;
    delete G.pendingInterceptionOrder;
    eventsOf(ctx).endStage();
    const result = attemptNavalInterception(G, ctx, pending.power, pending.moveFrom, pending.to, pending.destinationHadEnemy,
        undefined, {location: option.id, power: option.power});
    if (result === "paused" || result === "choice") return;
    resolveNavalArrival(G, ctx, pending.power, pending.to, result);
    resolveNavalMoves(G, ctx);
};

/** Decline the order choice: resolve the remaining attempts in engine order. */
export const autoInterceptionOrder = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    const pending = G.pendingInterceptionOrder;
    if (pending === undefined || ctx.playerID === undefined || ctx.playerID === null ||
        seatOwnerOf(G, pending.defender) !== ctx.playerID) return INVALID_MOVE;
    if (ctx.activePlayers?.[ctx.playerID] !== "interceptionOrder") return INVALID_MOVE;
    delete G.pendingInterceptionOrder;
    eventsOf(ctx).endStage();
    const result = attemptNavalInterception(G, ctx, pending.power, pending.moveFrom, pending.to, pending.destinationHadEnemy,
        undefined, undefined, true);
    if (result === "paused" || result === "choice") return;
    resolveNavalArrival(G, ctx, pending.power, pending.to, result);
    resolveNavalMoves(G, ctx);
};

// --------------------------------------------------------------------------
// Control, siege, religion
// --------------------------------------------------------------------------

export const controlSpace = (G: VQGame, ctx: Ctx, args: { space: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "controlSpace", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const space = args.space;
    const s = G.spaces[space];
    const def = SPACE_BY_ID[space];
    if (s === undefined || def === undefined) {
        return INVALID_MOVE;
    }
    if (s.unrest) {
        // Rule 12.4: unrest may be removed if AT LEAST ONE condition is met —
        // (a) the active power's land units occupy the space, or (b) they are
        // adjacent and no enemy land units are adjacent.  Condition (a) alone
        // is sufficient, so an adjacent enemy does not block it.
        const ownPresent = ownersWithLand(G, space).some((c) => c === p && landCount(G.spaces[space].land[c]) > 0);
        const adjacentOwn = LAND_NEIGHBORS[space].some((n) => !n.pass && ownersWithLand(G, n.id).some((c) => c === p && landCount(G.spaces[n.id].land[c]) > 0));
        const enemyAdjacent = LAND_NEIGHBORS[space].some((n) => !n.pass && spaceHasEnemyLand(G, p, n.id));
        if (!ownPresent && !(adjacentOwn && !enemyAdjacent)) return INVALID_MOVE;
        if (!spend(G, p, 1, "controlSpace")) {
            return INVALID_MOVE;
        }
        s.unrest = false;
        pushLog(G, `${powerLabel(p)} removes unrest from ${def.name}.`);
        return;
    }
    const check = canControlSpace(G, p, space);
    if (!check.ok) {
        return INVALID_MOVE;
    }
    if (!spend(G, p, 1, "controlSpace")) {
        return INVALID_MOVE;
    }
    s.control = p;
    if (isPort(space)) {
        for (const c of [...ownersWithNaval(G, space)]) {
            if (c === p) continue;
            retreatNaval(G, space, [c]);
        }
    }
    pushLog(G, `${powerLabel(p)} takes control of ${def.name}.`);
};

export const assault = (G: VQGame, ctx: Ctx, args: { space: string }): void | typeof INVALID_MOVE => {
    if (moveError(G, "assault", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const s = G.spaces[args.space];
    if (s === undefined || s.siege === undefined || !besiegerOwners(G, args.space).includes(p)) {
        return INVALID_MOVE;
    }
    if (s.siege.sinceImpulse >= G.impulse) {
        return INVALID_MOVE;
    }
    // Rule 15.1: "A space may only be subjected to one assault in a single
    // impulse (though a power may initiate multiple assaults in different
    // spaces in the same impulse)."
    if (s.siege.assaultedIn?.impulse === G.impulse) {
        return INVALID_MOVE;
    }
    if (!hasLOC(G, p, args.space)) {
        return INVALID_MOVE;
    }
    // Rule 16.7: Antwerp/Rotterdam may not be assaulted while the besieged
    // power controls the linked inland-waterway port, unless the attacker has
    // naval units in the North Sea.
    const inlandLink = inlandPortLink(args.space);
    if (inlandLink !== undefined && G.spaces[inlandLink].control === s.control &&
        navalCount(G.seaZones.northSea.naval[p]) === 0 && !G.powers[p].cards.includes("vq-010")) return INVALID_MOVE;
    if (!navalBlockadeSatisfied(G, p, args.space)) return INVALID_MOVE;
    if (G.powers[p].cp < 1) return INVALID_MOVE;
    if (offerActionResponse(G, ctx, "assault", args)) return;
    if (!spend(G, p, 1, "assault")) {
        return INVALID_MOVE;
    }
    s.siege.assaultedIn = {impulse: G.impulse, powers: [...(s.siege.assaultedIn?.impulse === G.impulse ? s.siege.assaultedIn.powers : []), p]};
    if (G.scenario === "tutorial") {
        startBattle(G, ctx, "assault", args.space, p, defenderOwners(G, args.space), args.space);
    } else assaultSpace(G, ctx, p, args.space);
};

export const chooseNavalOrder = (G: VQGame, ctx: Ctx, args: {enemy: Controller}): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalOrder;
    if (pending === undefined || power(G, ctx) !== pending.attacker || !pending.enemies.includes(args.enemy)) return INVALID_MOVE;
    resolveNavalCombatEnemy(G, ctx, pending.location, pending.attacker, args.enemy, {kind: "navalOrder"});
    pending.enemies = pending.enemies.filter((enemy) => enemy !== args.enemy);
    if (G.pendingNavalRetreat !== undefined) return;
    if (deferStep(ctx, {kind: "navalOrder"})) return;
    resumeNavalOrder(G, ctx);
};

export const resumeNavalOrder = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingNavalOrder;
    if (!pending) return;
    pending.enemies = pending.enemies.filter((enemy) => navalEnemies(G, pending.location, pending.attacker).includes(enemy));
    if (pending.enemies.length === 0 || countAtLocation(G, pending.location, pending.attacker) === 0 || !isSeaZone(pending.location)) {
        delete G.pendingNavalOrder;
        resolveNavalMoves(G, ctx);
    }
};

export const chooseWithdraw = (G: VQGame, ctx: Ctx, args: {withdraw: boolean}): void | typeof INVALID_MOVE => {
    const pending = G.pendingWithdraw;
    if (pending === undefined || ctx.playerID !== ownerOf(G, pending.defender)) return INVALID_MOVE;
    const state = G.spaces[pending.space];
    const owner: Controller = pending.unitPower ?? pending.active;
    // Defenders are everyone not on the active side: the incoming stack may
    // belong to an ally, and an allied garrison is never a defender.
    const defenders = totalLand(G, pending.space, ownersWithLand(G, pending.space)
        .filter((candidate) => candidate !== owner && !friendlyController(G, pending.active, candidate)));
    const activeUnits = totalLand(G, pending.space, [owner]);
    delete G.pendingWithdraw;
    eventsOf(ctx).endStage();
    if (!args.withdraw) {
        const hostile = ownersWithLand(G, pending.space).filter((candidate) => !friendlyController(G, pending.active, candidate) && !besiegerOwners(G, pending.space).includes(candidate as Power));
        const activeCtx = {...ctx, playerID: ownerOf(G, pending.active)!};
        // Rule 14 step 2: the field battle that follows a declined withdrawal
        // still uses the moving formation's command capacity, and a lost battle
        // at the end of a naval transport eliminates the transported units.
        fieldBattle(G, activeCtx, pending.space, pending.active, hostile, pending.origin,
            pending.transported === true, [owner], pending.formationCap);
        return;
    }
    if (activeUnits > defenders) {
        addBesieger(G, pending.space, pending.active);
        pushLog(G, `The defenders of ${SPACE_BY_ID[pending.space].name} withdraw into the fortifications; the space is under siege.`);
        return;
    }
    if (G.powers[pending.active].cp >= 1) {
        const stack = state.land[owner];
        if (stack !== undefined) {
            const leaders = state.leaders.filter((id) => LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id));
            G.pendingContinue = {power: pending.active, unitPower: owner, origin: pending.origin, space: pending.space, units: {...stack}, leaders};
            pushLog(G, "The defenders withdraw; the active formation may spend 1 CP to continue or return.");
        }
        return;
    }
    const stack = state.land[owner];
    if (stack !== undefined) {
        delete state.land[owner];
        const back = ensureLand(G, pending.origin, owner);
        addLandStackCounts(back, stack, {controller: owner, sourceLocation: pending.space, targetLocation: pending.origin});
        for (const id of state.leaders.filter((leader) => LEADER_BY_ID[leader]?.power === owner)) {
            state.leaders = state.leaders.filter((leader) => leader !== id);
            G.spaces[pending.origin].leaders.push(id);
            G.leaders[id].location = pending.origin;
        }
        pushLog(G, "Not enough troops to besiege the space; the formation returns.");
    }
};

/**
 * Rule 14.1: after a lost field battle the defending major chooses how many
 * and which units withdraw into the fortifications and where the rest retreat.
 */
export const chooseFieldRetreat = (
    G: VQGame, ctx: Ctx, args: {destination?: string; keep?: Partial<LandStack>},
): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseFieldRetreat", args)) return INVALID_MOVE;
    const pending = G.pendingFieldRetreat;
    if (pending === undefined) return INVALID_MOVE;
    if (ownerOf(G, pending.defenderMajor) === undefined || ownerOf(G, pending.defenderMajor) !== ctx.playerID) return INVALID_MOVE;
    if (!applyFieldRetreat(G, args)) return INVALID_MOVE;
    // The interactive battle engine opens this window from inside a pending
    // battle, so its completion must also clear the battle and continue the
    // action; the formal field-battle path has no `pendingBattle` to finish.
    if (pending.battle === true && G.pendingBattle !== undefined) completeBattleRetreat(G, ctx);
    else eventsOf(ctx).endStage();
};

export const continueMove = (G: VQGame, ctx: Ctx, args: {to: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingContinue;
    // The stack may belong to an ally (rule 9.1), so use the owner recorded when
    // the formation entered the space rather than the acting power.
    const owner: Controller = pending?.unitPower ?? pending?.power ?? "independent";
    const cost = pending !== undefined ? (passBetween(pending.space, args.to) ? 2 : 1) : 1;
    if (pending === undefined || power(G, ctx) !== pending.power || !landAdjacent(pending.space, args.to) ||
        G.powers[pending.power].cp < cost || args.to === pending.origin) return INVALID_MOVE;
    const destination = G.spaces[args.to];
    if (destination === undefined) return INVALID_MOVE;
    const hostile = ownersWithLand(G, args.to).some((candidate) => !friendlyController(G, pending.power, candidate));
    if (hostile) return INVALID_MOVE;
    const canEnter = friendlyControlled(G, pending.power, args.to) || destination.control === "independent" ||
        (isPower(destination.control) ? atWar(G, pending.power, destination.control) : atWarWithMinor(G, pending.power, destination.control));
    if (!canEnter || !spend(G, pending.power, cost, "moveLand")) return INVALID_MOVE;
    const source = G.spaces[pending.space].land[owner];
    if (source === undefined || source.regular < pending.units.regular || source.merc < pending.units.merc || source.cav < pending.units.cav) return INVALID_MOVE;
    const target = ensureLand(G, args.to, owner);
    moveLandWithWalloons(source, target, pending.units, {
        sourceController: owner, sourceLocation: pending.space, targetController: owner, targetLocation: args.to,
    });
    if (landCount(source) === 0) delete G.spaces[pending.space].land[owner];
    for (const id of pending.leaders) {
        G.spaces[pending.space].leaders = G.spaces[pending.space].leaders.filter((leader) => leader !== id);
        G.spaces[args.to].leaders.push(id);
        G.leaders[id].location = args.to;
    }
    delete G.pendingContinue;
    pushLog(G, `${powerLabel(pending.power)} continues to ${SPACE_BY_ID[args.to].name}.`);
};

export const stopContinue = (G: VQGame, ctx: Ctx): void | typeof INVALID_MOVE => {
    const pending = G.pendingContinue;
    if (pending === undefined || power(G, ctx) !== pending.power) return INVALID_MOVE;
    const owner: Controller = pending.unitPower ?? pending.power;
    const source = G.spaces[pending.space].land[owner];
    if (source === undefined) return INVALID_MOVE;
    const target = ensureLand(G, pending.origin, owner);
    moveLandWithWalloons(source, target, pending.units, {
        sourceController: owner, sourceLocation: pending.space, targetController: owner, targetLocation: pending.origin,
    });
    if (landCount(source) === 0) delete G.spaces[pending.space].land[owner];
    for (const id of pending.leaders) {
        G.spaces[pending.space].leaders = G.spaces[pending.space].leaders.filter((leader) => leader !== id);
        G.spaces[pending.origin].leaders.push(id);
        G.leaders[id].location = pending.origin;
    }
    delete G.pendingContinue;
    pushLog(G, `${powerLabel(pending.power)} returns to ${SPACE_BY_ID[pending.origin].name}.`);
};

const allowedPreach = (p: Power, area: ReligionArea): Religion | undefined => {
    if (p === "spain" && area === "england") {
        return "catholic";
    }
    if (p === "protestant" && (area === "france" || area === "netherlands" || area === "scotland")) {
        return "protestant";
    }
    return undefined;
};

export const preach = (G: VQGame, ctx: Ctx, args: { area: ReligionArea }): void | typeof INVALID_MOVE => {
    if (moveError(G, "preach", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const side = allowedPreach(p, args.area);
    if (side === undefined || religionCandidates(G, side, args.area).length === 0 || !spend(G, p, 2, "preach")) {
        return INVALID_MOVE;
    }
    pushLog(G, `${powerLabel(p)} preaches a sermon in ${args.area}.`);
    resolveConversions(G, ctx, p, side, args.area, 5);
};

export const suppress = (G: VQGame, ctx: Ctx, args: { area: ReligionArea }): void | typeof INVALID_MOVE => {
    if (moveError(G, "suppress", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    let side: Religion | undefined;
    if (p === "spain" && args.area === "netherlands") {
        side = "catholic";
    } else if (p === "england" && args.area === "england") {
        side = "protestant";
    } else if (p === "france" && (args.area === "france" || args.area === "scotland")) {
        side = "catholic";
    }
    if (side === undefined || religionCandidates(G, side, args.area).length === 0 || !spend(G, p, 2, "suppress")) {
        return INVALID_MOVE;
    }
    pushLog(G, `${powerLabel(p)} suppresses heresy in ${args.area}.`);
    resolveConversions(G, ctx, p, side, args.area, 5);
};

/**
 * Rule 18.5 step 4: resolve a pending conversion batch.  `downgrade` is the
 * index of the "6" the power lowers to a "5" to cancel one Unrest marker, or
 * "none" to keep the Unrest and all major conversions.
 */
export const chooseConversionNullify = (G: VQGame, ctx: Ctx, args: {downgrade: number | "none"}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseConversionNullify", args)) return INVALID_MOVE;
    const pending = G.pendingConversion;
    if (pending === undefined || pending.allocation !== undefined) return INVALID_MOVE;
    // The converting power owns the choice.  When an event or response opened
    // it during another power's window, that active player may resolve it on
    // their behalf so the table cannot stall.
    const owner = ownerOf(G, pending.power);
    const activeSeat = ctx.playerID !== undefined && ctx.playerID !== null &&
        (ctx.playerID === ctx.currentPlayer || ctx.activePlayers?.[ctx.playerID] !== undefined);
    if (ctx.playerID !== owner && !activeSeat) return INVALID_MOVE;
    const dice = [...pending.dice];
    if (args.downgrade !== "none") {
        const index = Number(args.downgrade);
        if (!Number.isInteger(index) || dice[index] !== 6) return INVALID_MOVE;
        dice[index] = 5;
        pushLog(G, `${powerLabel(pending.power)} reduces a 6 to a 5 to cancel one Unrest.`);
    }
    const nullified = args.downgrade !== "none";
    if (ctx.events?.setActivePlayers !== undefined) {
        // Rule 18.5 steps 5-7: the converting power now allocates the major
        // conversions, remaining conversions and Unrest markers itself.
        pending.dice = dice;
        if (!beginConversionAllocation(G, pending, nullified)) return;
        finishConversionAllocation(G, pending);
        delete G.pendingConversion;
        advanceConversionQueue(G, ctx);
        return;
    }
    delete G.pendingConversion;
    applyConversionRolls(G, ctx, pending.power, pending.side, pending.areas ?? pending.area, dice, pending.extraUnrest,
        pending.unrestOnOnes, nullified);
    advanceConversionQueue(G, ctx);
};

/**
 * Rule 18.5 steps 5-7: answer the current conversion allocation choice.  The
 * choice grammar is produced by `conversionAllocationChoices`: `save`,
 * `flip:<space>`, `minor:<space>`, `major:<space>` and `unrest:<space>`.
 */
export const chooseConversionAllocation = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    if (moveError(G, "chooseConversionAllocation", args)) return INVALID_MOVE;
    const pending = G.pendingConversion;
    if (pending?.allocation === undefined) return INVALID_MOVE;
    const owner = ownerOf(G, pending.power);
    const activeSeat = ctx.playerID !== undefined && ctx.playerID !== null &&
        (ctx.playerID === ctx.currentPlayer || ctx.activePlayers?.[ctx.playerID] !== undefined);
    if (ctx.playerID !== owner && !activeSeat) return INVALID_MOVE;
    if (!conversionAllocationChoices(G, pending).some((option) => option.id === args.choice)) return INVALID_MOVE;
    if (!applyConversionAllocationChoice(G, pending, args.choice)) return INVALID_MOVE;
    if (!advanceConversionAllocation(G, pending)) return;
    finishConversionAllocation(G, pending);
    delete G.pendingConversion;
    advanceConversionQueue(G, ctx);
};

export const rebellion = (G: VQGame, ctx: Ctx, args: { space: string; cp: number }): void | typeof INVALID_MOVE => {
    if (moveError(G, "rebellion", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    const cp = Number(args.cp);
    if (p !== "protestant" || cp < 2 || cp > 5) {
        return INVALID_MOVE;
    }
    if (!rebellionTargets(G).includes(args.space)) {
        return INVALID_MOVE;
    }
    if (!spend(G, p, cp, "rebellion")) {
        return INVALID_MOVE;
    }
    resolveRebellion(G, ctx, p, args.space, cp);
};

// --------------------------------------------------------------------------
// Piracy
// --------------------------------------------------------------------------

export const piracy = (G: VQGame, ctx: Ctx, args: { zone: string; target: Power }): void | typeof INVALID_MOVE => {
    if (moveError(G, "piracy", args)) return INVALID_MOVE;
    if (ctx.phase !== "action") {
        return INVALID_MOVE;
    }
    const p = power(G, ctx);
    if (!isSeaZone(args.zone) || !isPower(args.target) || samePlayer(G, p, args.target)) {
        return INVALID_MOVE;
    }
    const zone = args.zone as keyof VQGame["seaZones"];
    // Rule 16.7: "Antwerp or Rotterdam may be the target of a piracy attempt
    // if the power initiating piracy also controls the port connected to this
    // space by inland waterway" (or is allied to that port's controller).
    const targetPorts = zonePorts(zone).filter((id) => G.spaces[id].control === args.target &&
        (inlandPortLink(id) === undefined || friendlyControlled(G, p, inlandPortLink(id)!)));
    if (targetPorts.length === 0) {
        return INVALID_MOVE;
    }
    const ownStack = G.seaZones[zone].naval[p];
    if (ownStack === undefined || navalCount(ownStack) === 0) {
        return INVALID_MOVE;
    }
    const corsair = ownStack.corsair > 0;
    if (!atWar(G, p, args.target) && !corsair) {
        return INVALID_MOVE;
    }
    // Rule 16.4: Spain may not initiate piracy in a sea zone occupied by the Armada.
    if (p === "spain" && G.armada?.location === zone) return INVALID_MOVE;
    // Rule 16.4: "Each power may only initiate piracy in a given sea zone once
    // per turn ... Each sea zone can be targeted for piracy by no more than two
    // powers per turn and each power is limited to three piracy actions per
    // turn (spread across all sea and ocean zones)."  Europe and World piracy
    // share one ledger (`piracyActions`/`piracyZones`).
    const actions = G.piracyActions?.[p] ?? 0;
    const zoneUsers = (G.piracyZones?.[zone] ?? []).length;
    if ((G.piracyZones?.[zone] ?? []).includes(p) || actions >= 3 || zoneUsers >= 2 || G.powers[p].cp < 2) return INVALID_MOVE;
    if (offerActionResponse(G, ctx, "piracy", args)) return;
    if (!spend(G, p, 2, "piracy")) return INVALID_MOVE;
    // `startPiracy` records the action and the zone in the shared ledger.
    // #11 Dragut Falls may be played after a piracy action involving Dragut.
    if (G.seaZones[zone].leaders.includes("dragut") && leaderPower(G, "dragut") === p) G.dragutFought = true;
    startPiracy(G, ctx, p, args.target, zone);
};

// --------------------------------------------------------------------------
// Convenience
// --------------------------------------------------------------------------

export const noop = (): void => {
    // Used by the client to clear a local selection.
};
