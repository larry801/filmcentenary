import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {deferStep} from "./settlementSteps";
import {Controller, MinorPower, POWER_INDEX, Power, VQGame, isPower, landCount, navalCount, spaceHomes, controllerName} from "./constant/general";
import {cardById, cardName} from "./constant/cards";
import i18n from "../constant/i18n";
import {LEADER_BY_ID, isNavalKind, leaderIsArmy, leaderIsNaval} from "./constant/leaders";
import {LAND_NEIGHBORS, SEA_ZONE_BY_ID, SPACE_BY_ID, SPACES, mapName} from "./mapData";
import {ownerOf} from "./ownership";
import {resolveNavalMoves} from "./moves";
import {tutorialSpaceAllowed} from "./tutorial";
import {navalRetreatCandidates} from "./navalCombat";
import {
    addBesieger,
    addLandFromPool, addLandStackCounts, addNavalUnitsWithSource, applyFieldRetreat, assaultSpace, atWar, bestBattle, besiegerOwners, captureLeaders, checkCyprusVp, defenderOwners, discardCard, displaceArmyLeaders, ensureLand, ensureNaval, fieldBattle, formationCapacity, friendlyControlled, landDistance,
    friendlyController, hits, isFortifiedSpace, isSeaZone, minorAlly, moveLeaders, navalSourcesOfStack, seatedMajor,
    ownersWithLand, ownersWithNaval, powerLabel, pushLog, recordNavalLoss, removeCardFromHand, retreatLand, roll, takeLandUnitsFromStack, takeNavalUnitsFromStack, totalLand, totalNaval, cleanupLand, cleanupNaval,
    offerDragutFalls, retreatDestinationsFor,
} from "./util";

type Battle = NonNullable<VQGame["pendingBattle"]>;
export interface BattleOption {id: string; label: string}

const sideOwners = (battle: Battle, attacker: boolean): Controller[] => attacker ? battle.attackers : battle.defenders;
const sideUnits = (G: VQGame, battle: Battle, attacker: boolean): number => battle.phase === "naval"
    ? totalNaval(G, battle.location, sideOwners(battle, attacker)) : totalLand(G, battle.location, sideOwners(battle, attacker));
const navalStacks = (G: VQGame, location: string) => isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].naval : G.spaces[location].naval;

/** Leaders present at a battle location (land spaces and sea zones alike). */
const battleLeaders = (G: VQGame, location: string): string[] =>
    isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].leaders : G.spaces[location].leaders;

/**
 * Rule 15.1 step 9: an assault that takes a fortress captures its besieged
 * army leaders, while the defender's naval units and naval leaders still in
 * the space go on the next turn of the Turn Record Track (the units may then
 * be rebuilt, the leaders re-enter play).  Kept in step with `assaultSpace`
 * in util.ts, which resolves the same step for the non-interactive engine.
 */
const captureAssaultedFortress = (G: VQGame, battle: Battle): void => {
    const stacks = navalStacks(G, battle.location);
    for (const owner of ownersWithNaval(G, battle.location)) {
        if (owner === battle.attacker) continue;
        const stack = stacks[owner];
        if (stack === undefined) continue;
        for (const source of navalSourcesOfStack(battle.location, owner, stack)) {
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                if (source[kind] > 0) recordNavalLoss(G, source.owner, kind, source[kind], source.origin);
            }
        }
        delete stacks[owner];
    }
    const leaders = battleLeaders(G, battle.location);
    const navalLeaders = leaders.filter((id) => {
        const def = LEADER_BY_ID[id];
        return def !== undefined && battle.defenders.includes(def.power) && isNavalKind(def);
    });
    for (const id of navalLeaders) {
        leaders.splice(leaders.indexOf(id), 1);
        G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
    }
    captureLeaders(G, battle.location, battle.defenders, battle.attacker);
};

/**
 * Seat holding the Virgin Queen (#36) while England is fighting.  That seat
 * gets an auxiliary `battleChoice` stage during the battle so the immediate
 * combat play is reachable from a normal boardgame.io client; the stage's only
 * usable move in that situation is `playVirginQueenCombat`.
 */
const virginQueenBattleHolder = (G: VQGame): string | undefined => {
    const battle = G.pendingBattle;
    if (battle === undefined) return undefined;
    if (!G.powers.england.cards.includes("vq-036")) return undefined;
    const englandInBattle = battle.attacker === "england" || battle.attackers.includes("england") ||
        battle.defender === "england" || battle.defenders.includes("england");
    return englandInBattle ? ownerOf(G, "england") : undefined;
};

const cardStep = (step: Battle["step"]): boolean =>
    step === "attackerCards" || step === "defenderCards" || step === "attackerAfterRoll" || step === "defenderAfterRoll";

/** First legal choice, used when a battle side has no seat to answer for it. */
const defaultBattleChoice = (G: VQGame): string | undefined => {
    const battle = G.pendingBattle!;
    if (battle.step === "defend") return "fight";
    if (cardStep(battle.step)) return "done";
    return battleOptions(G)[0]?.id;
};

/**
 * Rule 15.1 allows the space's controller to be a power without a seat (an
 * independent garrison or a major eliminated from the game).  Such a side
 * cannot receive a boardgame.io stage, so its choices fall back to the first
 * legal option -- exactly the automatic path headless callers already use --
 * instead of handing the battle to an uninvolved seated power.
 */
const autoResolveBattle = (G: VQGame, ctx: Ctx): void => {
    const battle = G.pendingBattle;
    if (battle === undefined) return;
    const choice = defaultBattleChoice(G);
    if (choice !== undefined) {
        resolveBattleChoice(G, ctx, choice);
        return;
    }
    // A loss prompt can be empty (an odd naval hit against the winner is
    // ignored); clear it and let `casualties` tick the other side.
    if (battle.step === "attackerLosses" || battle.step === "defenderLosses") {
        battle.losses![battle.step === "attackerLosses" ? "attacker" : "defender"] = 0;
        casualties(G, ctx);
    }
};

const prompt = (G: VQGame, ctx: Ctx, step: Battle["step"], power: Power): void => {
    const battle = G.pendingBattle!;
    battle.step = step;
    battle.responding = power;
    const responder = ownerOf(G, power);
    if (responder === undefined) {
        autoResolveBattle(G, ctx);
        return;
    }
    const value: Record<string, string> = {[responder]: "battleChoice"};
    // England may be the attacker or the non-controlling defender; either way
    // #36 is playable only while it holds the card, so tell clients that the
    // auxiliary stage exists without widening the normal battle choices.
    const virginQueen = virginQueenBattleHolder(G);
    if (virginQueen !== undefined && virginQueen !== responder) value[virginQueen] = "battleChoice";
    eventsOf(ctx).setActivePlayers({value});
};

const endBattle = (G: VQGame, ctx: Ctx): void => {
    delete G.pendingBattle;
    delete G.cardWindow;
    eventsOf(ctx).endStage();
    // Drop the auxiliary Virgin Queen stage too; endStage only ends the stage
    // of the player who made the current move.
    eventsOf(ctx).setActivePlayers({value: {}});
    // A Naval Move action may have several arrivals.  Once this battle is
    // settled, continue the same paid action before giving the impulse back.
    resolveNavalMoves(G, ctx);
    if (G.pendingBattle === undefined) offerDragutFalls(G, ctx);
};

/** Finish a battle whose Rule 14.1 retreat was just resolved through `pendingFieldRetreat`. */
export const completeBattleRetreat = (G: VQGame, ctx: Ctx): void => {
    endBattle(G, ctx);
};

const retreatOptions = (G: VQGame, battle: Battle, power: Power): string[] => {
    if (battle.transported && power === battle.attacker) return [];
    if (battle.phase === "naval") {
        // Rule 16.2 step 9: a port battle's attacker always retreats to a
        // connected sea zone (even after winning); a sea-zone loser may use an
        // adjacent controlled port or a sea zone free of enemy naval units.
        // `power` is the side's winning/responding seat (the attacker in a port
        // battle, else the loser); its own ports are the legal destinations.
        // The whole side moves together, so take the union of the individual
        // owners' legal destinations rather than requiring one power to
        // control every candidate port.
        const portAttacker = !isSeaZone(battle.location);
        const candidates = new Set<string>();
        for (const owner of sideOwners(battle, power === battle.attacker)) {
            if (owner === "independent") continue;
            for (const id of navalRetreatCandidates(G, battle.location, [owner], portAttacker)) candidates.add(id);
        }
        return [...candidates].filter((id) => isSeaZone(id) || G.scenario !== "tutorial" || tutorialSpaceAllowed(id));
    }
    if (battle.phase === "assault") {
        // Rule 15.1 step 10 / 15.3: an unsuccessful assaulting force that no
        // longer outnumbers the garrison retreats to any legal adjacent space.
        // It is already in the contested space, so the field-battle rule that
        // sends the attacker back "where it came from" does not apply.
        return (LAND_NEIGHBORS[battle.location] ?? []).filter((neighbor) =>
            (G.scenario !== "tutorial" || tutorialSpaceAllowed(neighbor.id)) &&
            !G.spaces[neighbor.id].unrest &&
            friendlyControlled(G, power, neighbor.id) &&
            ownersWithLand(G, neighbor.id).every((owner) => friendlyController(G, power, owner)))
            .map((neighbor) => neighbor.id);
    }
    // Rule 2.5: "Units may retreat or avoid battle over a pass."  The pass
    // surcharge only applies to movement, so it does not restrict retreats.
    // Rule 14.1: a defeated attacker must retreat to the space it entered
    // from; a defeated defender may not retreat into that same space.
    return (LAND_NEIGHBORS[battle.location] ?? []).filter((neighbor) =>
        (G.scenario !== "tutorial" || tutorialSpaceAllowed(neighbor.id)) &&
        (power === battle.attacker ? neighbor.id === battle.from : neighbor.id !== battle.from && friendlyControlled(G, power, neighbor.id)) &&
        !G.spaces[neighbor.id].unrest && ownersWithLand(G, neighbor.id).every((owner) => friendlyController(G, power, owner)))
        .map((neighbor) => neighbor.id);
};

const moveSide = (G: VQGame, battle: Battle, attacker: boolean, destination: string): void => {
    const owners = sideOwners(battle, attacker);
    for (const owner of owners) {
        if (battle.phase === "naval") {
            const source = navalStacks(G, battle.location)[owner];
            if (!source) continue;
            const provenance = navalSourcesOfStack(battle.location, owner, source).map((entry) => ({...entry}));
            delete navalStacks(G, battle.location)[owner];
            for (const entry of provenance) {
                for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                    if (entry[kind] > 0) addNavalUnitsWithSource(G, destination, owner, kind, entry[kind], entry.owner, entry.origin);
                }
            }
        } else {
            const source = G.spaces[battle.location].land[owner];
            if (!source) continue;
            const target = ensureLand(G, destination, owner);
            addLandStackCounts(target, source, {controller: owner, sourceLocation: battle.location, targetLocation: destination});
            delete G.spaces[battle.location].land[owner];
        }
    }
    const leaders = (isSeaZone(battle.location) ? G.seaZones[battle.location as keyof VQGame["seaZones"]].leaders : G.spaces[battle.location].leaders)
        .filter((id) => owners.includes(LEADER_BY_ID[id]?.power) && LEADER_BY_ID[id]?.kind === (battle.phase === "naval" ? "naval" : "army"));
    moveLeaders(G, battle.location, destination, leaders);
};

export const startBattle = (G: VQGame, ctx: Ctx, phase: Battle["phase"], location: string, attacker: Power, defenders: Controller[], from: string, attackers: Controller[] = [attacker]): void => {
    // Rule 15.1 step 4: "The player controlling the space is always considered
    // the defender in an assault."  That matters when the fortification is
    // empty (or holds only unseated units): the controlling power still rolls
    // the defender die and may play Combat cards, while the defending land
    // stacks belong to nobody who can answer.  Without this, an assault on an
    // empty fortress picked an uninvolved power -- and if that power happened
    // to have no seat (a deactivated major), the battle stage was addressed to
    // nobody and the game deadlocked (2-player Treachery! sweep).
    // The space's controller is a *Power* even when that major is deactivated
    // and therefore has no seat.  Its decisions are auto-resolved by `prompt`
    // rather than handed to an uninvolved seated power: a substitute defender
    // would roll dice and play Combat cards for a space it does not own.
    const control = G.spaces[location]?.control;
    const controllerPower = (): Power | undefined => {
        if (control === undefined) return undefined;
        if (isPower(control)) return control === attacker ? undefined : control;
        if (control === "independent") return undefined;
        const ally = minorAlly(G, control as MinorPower);
        return ally !== undefined && ally !== attacker ? ally : undefined;
    };
    const ownsSideUnits = (owner: Controller): boolean => {
        if (phase === "naval") {
            const stack = isSeaZone(location)
                ? G.seaZones[location as keyof VQGame["seaZones"]].naval[owner]
                : G.spaces[location].naval[owner];
            return stack !== undefined && navalCount(stack) > 0;
        }
        return totalLand(G, location, [owner]) > 0;
    };
    const unitDefenders = defenders.filter((owner) => owner !== attacker && ownsSideUnits(owner));
    const defenderFromStacks = unitDefenders.map((owner) => seatedMajor(G, owner)).find((owner) => owner !== undefined);
    // A caller may name a defender that currently has no counters on the
    // board (the tutorial and Dragut tests do); that explicit seat is not a
    // substitute, so keep it as the last fallback.
    const namedDefender = defenders
        .filter((owner) => owner !== attacker)
        .map((owner) => seatedMajor(G, owner))
        .find((owner) => owner !== undefined);
    const controllerDefends = controllerPower() !== undefined &&
        (phase === "assault" || unitDefenders.some((owner) => seatedMajor(G, owner) === controllerPower()));
    const defender = phase === "assault"
        ? controllerPower() ?? defenderFromStacks
        : controllerDefends
            ? controllerPower()
            : defenderFromStacks ?? controllerPower() ?? namedDefender;
    // An independent garrison or an unaligned minor has no seat at all.  The
    // automatic rules engine already knows how such a garrison fights, so
    // resolve the battle there instead of inventing a defender.  Its caller
    // sees no `pendingBattle` and simply continues.
    if (defender === undefined) {
        if (phase === "field") fieldBattle(G, ctx, location, attacker, defenders, from, false, attackers);
        else if (phase === "assault") assaultSpace(G, ctx, attacker, location);
        return;
    }
    G.pendingBattle = {phase, location, attacker, attackers, defenders: unitDefenders, defender, from, responding: defender, step: "defend", cards: {}};
    G.cardWindow = {kind: "combat", phase, location, attacker};
    const leaders = isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].leaders : G.spaces[location].leaders;
    if (leaders.includes("dragut")) G.dragutFought = true;
    prompt(G, ctx, phase === "assault" ? "attackerCards" : "defend", phase === "assault" ? attacker : defender);
};

/**
 * Printed Combat cards `power` may still declare in the named battle step.
 * Shared by the panel options and the defender-side declaration queue.
 */
const battleCardCandidates = (G: VQGame, power: Power, afterRoll: boolean): string[] => {
    const battle = G.pendingBattle;
    if (battle === undefined) return [];
    return G.powers[power].cards.filter((id) => {
        const number = cardById(id).officialNumber;
        if (afterRoll) return battle.phase === "naval" && number === 12 && SEA_ZONE_BY_ID[battle.location]?.kind === "mediterranean";
        if (number === 7 || number === 10) return battle.phase === "assault" && power === battle.attacker;
        if (number === 8) return battle.phase === "field";
        if (number === 9) return battle.phase === "naval";
        // Errata (p. 20, Assault Procedure step 2): the Reiters sentence is
        // removed from the assault procedure, so #13 is a field-battle card
        // only.
        if (number === 13) return battle.phase === "field";
        if (number === 40) return true;
        // #39 Flooding cannot prevent a #31 Treachery assault (printed card
        // text), so it is never offered to the defender there.
        if (number === 39) return battle.phase === "assault" && !battle.treachery && power !== battle.attacker && SPACE_BY_ID[battle.location]?.area === "netherlands";
        return false;
    });
};

export const battleOptions = (G: VQGame): BattleOption[] => {
    const battle = G.pendingBattle;
    if (!battle) return [];
    const power = battle.responding;
    const locale: "en" | "zh_CN" = i18n.getLocaleName() === "en" ? "en" : "zh_CN";
    if (battle.step === "defend") {
        const options = [{id: "fight", label: i18n.chain.vq.engine.fight}];
        if (battle.intercepted) return options;
        if (battle.phase === "naval" && !isSeaZone(battle.location)) return options;
        if (isFortifiedSpace(G, battle.location) && sideUnits(G, battle, false) <= 4) options.push({id: "fortify", label: i18n.chain.vq.engine.retreatIntoFortress});
        for (const destination of retreatOptions(G, battle, power)) options.push({id: `avoid:${destination}`, label: `${i18n.chain.vq.engine.avoidBattleTo} ${mapName(destination, locale)}`});
        return options;
    }
    if (battle.step === "attackerCards" || battle.step === "defenderCards" || battle.step === "attackerAfterRoll" || battle.step === "defenderAfterRoll") {
        const afterRoll = battle.step.endsWith("AfterRoll");
        const candidates = battleCardCandidates(G, power, afterRoll);
        return [
            ...candidates.flatMap((id) => id === "vq-012" ? [
                {id: "card:vq-012:attacker", label: i18n.chain.vq.engine.venetianGalleassesAttacker},
                {id: "card:vq-012:defender", label: i18n.chain.vq.engine.venetianGalleassesDefender},
            ] : [{id: `card:${id}`, label: `${i18n.chain.vq.engine.playCard} ${cardName(id, locale)}`}]),
            {id: "done", label: i18n.chain.vq.engine.continueResolution},
        ];
    }
    if (battle.step === "attackerLosses" || battle.step === "defenderLosses") {
        const owners = sideOwners(battle, battle.step === "attackerLosses");
        const result: BattleOption[] = [];
        for (const owner of owners) {
            const stack = battle.phase === "naval" ? navalStacks(G, battle.location)[owner] : G.spaces[battle.location].land[owner];
            for (const [kind, count] of Object.entries(stack ?? {})) {
                const remaining = battle.losses![battle.step === "attackerLosses" ? "attacker" : "defender"];
                const loser = battle.hitCounts!.attacker > battle.hitCounts!.defender ? battle.defender : battle.attacker;
                const unit = i18n.chain.vq.cardDraw[kind as "regular" | "merc" | "cav" | "galley" | "galleon" | "racebuilt" | "corsair"];
                if (count > 0 && (battle.phase !== "naval" || kind === "corsair" || remaining >= 2 || power === loser)) result.push({id: `loss:${owner}:${kind}`, label: `${i18n.chain.vq.engine.removeOne} ${controllerName(owner, locale)} ${unit}`});
            }
        }
        return result;
    }
    return retreatOptions(G, battle, battle.loser!).map((id) => ({id: `retreat:${id}`, label: `${i18n.chain.vq.engine.retreatTo} ${mapName(id, locale)}`}));
};

/**
 * Rule 14 step 5 / 15.1 step 6: "If more than one major power is controlling
 * defending units in this space, each of these powers may play Combat cards."
 * The defender side is therefore a list of seated majors, not just the one
 * power that decides the retreat.
 */
const defenderCardPowers = (G: VQGame, battle: Battle): Power[] => {
    const powers = new Set<Power>();
    for (const owner of battle.defenders) {
        const major = seatedMajor(G, owner);
        if (major !== undefined && major !== battle.attacker) powers.add(major);
    }
    return [...powers].sort((a, b) => POWER_INDEX[a] - POWER_INDEX[b]);
};

/**
 * Open the next defender-side Combat-card window, skipping powers that are
 * seatless or hold no card playable in this battle.  Returns false when every
 * defender has answered and resolution can continue.
 */
const promptNextDefenderCards = (G: VQGame, ctx: Ctx, afterRoll: boolean): boolean => {
    const battle = G.pendingBattle!;
    const queue = battle.defenderCardQueue ?? [];
    while (queue.length > 0) {
        const power = queue[0];
        // The controlling defender always gets its window (even with no legal
        // card, the only choice is "continue"); allied defenders are offered
        // one only when they actually hold a card that can be declared.
        if (ownerOf(G, power) !== undefined &&
            (power === battle.defender || battleCardCandidates(G, power, afterRoll).length > 0)) {
            prompt(G, ctx, afterRoll ? "defenderAfterRoll" : "defenderCards", power);
            return true;
        }
        queue.shift();
    }
    battle.defenderCardQueue = queue;
    return false;
};

/** Compute the 14/16.2 step 8 loss totals once both card windows are closed. */
const beginCasualties = (G: VQGame, ctx: Ctx): void => {
    const battle = G.pendingBattle!;
    let attackerLosses = battle.phase === "naval"
        ? battle.hitCounts!.defender
        : Math.min(sideUnits(G, battle, true), battle.hitCounts!.defender);
    let defenderLosses = battle.phase === "naval"
        ? battle.hitCounts!.attacker
        : Math.min(sideUnits(G, battle, false), battle.hitCounts!.attacker);
    if (battle.phase === "field" && attackerLosses === sideUnits(G, battle, true) &&
        defenderLosses === sideUnits(G, battle, false)) {
        if (battle.rolls!.attacker.length > battle.rolls!.defender.length) attackerLosses = Math.max(0, attackerLosses - 1);
        else defenderLosses = Math.max(0, defenderLosses - 1);
    }
    battle.losses = {attacker: attackerLosses, defender: defenderLosses};
    casualties(G, ctx);
};

const finishCasualties = (G: VQGame, ctx: Ctx): void => {
    const battle = G.pendingBattle!;
    const attackerUnits = sideUnits(G, battle, true);
    const defenderUnits = sideUnits(G, battle, false);
    if (battle.phase === "naval") {
        // Rule 16.2 step 10: naval leaders of a completely eliminated side go
        // on the next turn of the Turn Record Track.
        const leaders = battleLeaders(G, battle.location);
        for (const id of [...leaders]) {
            const owner = LEADER_BY_ID[id]?.power;
            if (owner === undefined) continue;
            const attackerSide = battle.attackers.includes(owner) ? true : battle.defenders.includes(owner) ? false : undefined;
            if (attackerSide === undefined || (attackerSide ? attackerUnits : defenderUnits) > 0) continue;
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            leaders.splice(leaders.indexOf(id), 1);
        }
    } else {
        if (!attackerUnits) {
            // Rule 15.1 step 10: an assaulting force whose land units were all
            // eliminated leaves its surviving army leaders displaced (12.5).
            // Rule 14 step 9 (field battles) is what captures them instead.
            if (battle.phase === "assault") displaceArmyLeaders(G, battle.location, battle.attackers);
            else captureLeaders(G, battle.location, battle.attackers, battle.defender);
        }
        // An assault settles a fortress's leaders in `captureAssaultedFortress`
        // (army leaders captured, naval leaders to the Turn Track), so only a
        // field battle captures on the spot here.
        if (!defenderUnits && battle.phase !== "assault") {
            captureLeaders(G, battle.location, battle.defenders, battle.attacker);
        }
    }
    if (battle.phase === "assault") {
        if (battle.treachery && attackerUnits > defenderUnits) {
            const control = G.spaces[battle.location].control;
            const defenders = isPower(control) ? [control] : [];
            for (const owner of battle.defenders) delete G.spaces[battle.location].land[owner];
            captureAssaultedFortress(G, battle);
            G.spaces[battle.location].control = battle.attacker;
            delete G.spaces[battle.location].siege;
            G.lastCapture = {space: battle.location, attacker: battle.attacker, impulse: G.impulse, defenders};
            checkCyprusVp(G, battle.attacker, battle.location);
            endBattle(G, ctx);
            return;
        }
        if (attackerUnits > 0 && defenderUnits === 0 && battle.hitCounts!.attacker > 0) {
            const control = G.spaces[battle.location].control;
            const defenders = isPower(control) ? [control] : [];
            captureAssaultedFortress(G, battle);
            G.spaces[battle.location].control = battle.attacker;
            delete G.spaces[battle.location].siege;
            G.lastCapture = {space: battle.location, attacker: battle.attacker, impulse: G.impulse, defenders};
            checkCyprusVp(G, battle.attacker, battle.location);
        } else if (attackerUnits <= defenderUnits) {
            // Rule 15.1 step 10: the siege breaks only when the whole besieging
            // stack (allied co-besiegers included) no longer outnumbers the
            // garrison.  While it still does, the assaulting survivors stay and
            // the space remains under siege.
            const besiegers = besiegerOwners(G, battle.location);
            if (besiegers.length === 0 || totalLand(G, battle.location, besiegers) <= defenderUnits) {
                delete G.spaces[battle.location].siege;
                battle.loser = battle.attacker;
            }
        }
    } else if (attackerUnits > 0 || defenderUnits > 0) {
        // Rule 14 steps 7 and 10: the losing side retreats even when the
        // winning side lost every unit it had.
        battle.loser = battle.hitCounts!.attacker > battle.hitCounts!.defender ? battle.defender : battle.attacker;
    }
    if (battle.phase === "naval" && !isSeaZone(battle.location) && attackerUnits > 0) battle.loser = battle.attacker;
    // Rule 14.1: after a lost field battle in a fortified space the defending
    // side may withdraw any number of land units (up to four) behind the walls
    // and must send the rest to a single adjacent space.  The interactive
    // battle engine reuses the same pending window as the formal field battle
    // so the defending seat makes that choice here too.
    if (battle.phase === "field" && battle.loser === battle.defender && defenderUnits > 0 &&
        isFortifiedSpace(G, battle.location) && friendlyControlled(G, battle.defender, battle.location)) {
        battle.step = "retreat";
        battle.responding = battle.defender;
        const armyLeaders = (owners: Controller[]): string[] =>
            G.spaces[battle.location].leaders.filter((id) => {
                const owner = LEADER_BY_ID[id]?.power;
                return owner !== undefined && owners.includes(owner) && leaderIsArmy(id);
            });
        G.pendingFieldRetreat = {
            space: battle.location, from: battle.from, attacker: battle.attacker,
            attackers: [...battle.attackers], defenders: [...battle.defenders],
            defenderMajor: battle.defender,
            defenderLeaders: armyLeaders(battle.defenders),
            attackerLeaders: armyLeaders(battle.attackers),
            canWithdraw: true,
            destinations: retreatDestinationsFor(G, battle.defender, battle.location, [battle.from]),
            battle: true,
        };
        pushLog(G, `${powerLabel(battle.defender)} must choose the withdrawal and retreat after the field battle.`);
        const seat = ownerOf(G, battle.defender);
        if (seat !== undefined && ctx.events?.setActivePlayers !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[seat]: "fieldRetreatChoice"}});
            return;
        }
        applyFieldRetreat(G, {});
        endBattle(G, ctx);
        return;
    }
    if (battle.loser && sideUnits(G, battle, battle.loser === battle.attacker) > 0) {
        const options = retreatOptions(G, battle, battle.loser);
        if (options.length > 0) {
            prompt(G, ctx, "retreat", battle.loser);
            return;
        }
        const owners = sideOwners(battle, battle.loser === battle.attacker);
        for (const owner of owners) {
            if (battle.phase === "naval") {
                const stack = navalStacks(G, battle.location)[owner];
                if (stack !== undefined) {
                    for (const source of navalSourcesOfStack(battle.location, owner, stack)) {
                        for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                            if (source[kind] > 0) recordNavalLoss(G, source.owner, kind, source[kind], source.origin);
                        }
                    }
                }
                delete navalStacks(G, battle.location)[owner];
            } else delete G.spaces[battle.location].land[owner];
        }
        if (battle.phase === "naval") {
            // Rule 16.2 step 10: a fleet with no legal retreat is destroyed and
            // its naval leaders go on the next turn of the Turn Record Track.
            const leaders = battleLeaders(G, battle.location);
            const navalLeaders = leaders.filter((id) => {
                const def = LEADER_BY_ID[id];
                return def !== undefined && leaderIsNaval(id) && owners.includes(def.power);
            });
            for (const id of navalLeaders) {
                leaders.splice(leaders.indexOf(id), 1);
                G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            }
        } else {
            captureLeaders(G, battle.location, owners, battle.loser === battle.attacker ? battle.defender : battle.attacker);
        }
    }
    if (battle.phase === "field" && sideUnits(G, battle, true) > 0 && battle.loser !== battle.attacker && isFortifiedSpace(G, battle.location) && !friendlyControlled(G, battle.attacker, battle.location)) {
        addBesieger(G, battle.location, battle.attacker);
    }
    endBattle(G, ctx);
};

export const casualties = (G: VQGame, ctx: Ctx): void => {
    const battle = G.pendingBattle!;
    if (battle.losses!.attacker > 0 && sideUnits(G, battle, true) > 0) {
        prompt(G, ctx, "attackerLosses", battle.attacker);
        if (battleOptions(G).length) return;
        battle.losses!.attacker = 0;
    }
    if (battle.losses!.defender > 0 && sideUnits(G, battle, false) > 0) {
        prompt(G, ctx, "defenderLosses", battle.defender);
        if (battleOptions(G).length) return;
        battle.losses!.defender = 0;
    }
    finishCasualties(G, ctx);
};

const rollBattle = (G: VQGame, ctx: Ctx): void => {
    const battle = G.pendingBattle!;
    // #8 Elite Troops' three dice hit on 4-6 for the Ottoman and Spain.  The
    // battle routine appends every declared card's dice to the same list, so
    // remember where each #8's three dice landed instead of assuming they are
    // the last three (a later #40/#9/#14 declaration would otherwise inherit
    // the 4-6 hits).  Rule 14 step 5 lets every defending major declare its
    // own cards, so the ranges are collected per side rather than per battle.
    const eliteRanges: {side: "attacker" | "defender"; start: number; end: number; elite: boolean}[] = [];
    const sideCardOwners = (attacker: boolean): Power[] =>
        attacker ? [battle.attacker]
            : [...new Set([battle.defender, ...battle.defenders.filter((owner): owner is Power => isPower(owner))])]
                .filter((owner) => G.powers[owner] !== undefined);
    const dice = (attacker: boolean): number[] => {
        const side = attacker ? "attacker" : "defender";
        let count = sideUnits(G, battle, attacker);
        if (battle.phase === "naval") {
            count = sideOwners(battle, attacker).reduce((total, owner) => {
                const stack = navalStacks(G, battle.location)[owner];
                const galleyDice = isSeaZone(battle.location) && SEA_ZONE_BY_ID[battle.location].kind === "atlantic" ? 1 : 2;
                return total + (stack ? stack.corsair + galleyDice * stack.galley + 2 * (stack.galleon + stack.racebuilt) : 0);
            }, 0);
        }
        if (battle.phase === "assault") {
            const owners = sideOwners(battle, attacker);
            count -= owners.reduce((total, owner) => total + (G.spaces[battle.location].land[owner]?.cav ?? 0), 0);
            if (attacker) {
                // Rule 15.1 step 3: the assault is made by a single formation,
                // so units beyond the command capacity of the army leaders
                // present add no dice (cavalry already removed above).
                const leaders = G.spaces[battle.location].leaders.filter((id) => {
                    const owner = LEADER_BY_ID[id]?.power;
                    return owner !== undefined && owners.includes(owner) && leaderIsArmy(id);
                });
                count = Math.min(count, formationCapacity(leaders));
                if (sideUnits(G, battle, false) > 0) count = Math.ceil(count / 2);
            } else if (G.powers[battle.defender].scienceBonuses.includes("ravelin")) {
                // Rule 15.1 step 4: "The player controlling the space is always
                // considered the defender in an assault", and the Ravelin
                // science bonus adds one die to that defender.
                count += 1;
            }
        }
        count += bestBattle(G, battle.location, sideOwners(battle, attacker), battle.phase === "naval" ? "naval" : "army") +
            (attacker || (battle.phase === "naval" && isSeaZone(battle.location)) ? 0 : 1);
        if (!attacker && battle.cards[battle.attacker]?.includes("vq-007")) count *= 2;
        const values = roll(ctx, count);
        if (battle.phase === "naval" && G.navalDiceBonus !== undefined &&
            sideOwners(battle, attacker).includes(G.navalDiceBonus.power)) {
            values.push(...roll(ctx, G.navalDiceBonus.amount));
            delete G.navalDiceBonus;
        }
        for (const power of sideCardOwners(attacker)) {
            for (const id of battle.cards[power] ?? []) {
                if (id === "vq-008" || id === "vq-010") {
                    const start = values.length;
                    values.push(...roll(ctx, 3));
                    if (id === "vq-008") {
                        eliteRanges.push({side, start, end: values.length, elite: power === "ottoman" || power === "spain"});
                    }
                }
                if (id === "vq-009") values.push(...roll(ctx, isSeaZone(battle.location) && G.armada?.location !== battle.location ? 2 : 4));
                if (id === "vq-014") values.push(...roll(ctx, 2));
                if (id === "vq-040") values.push(...roll(ctx, power === "england" ? 4 : 2));
            }
        }
        return values;
    };
    battle.rolls = {attacker: dice(true), defender: dice(false)};
    const countHits = (attacker: boolean): number => {
        const values = attacker ? battle.rolls!.attacker : battle.rolls!.defender;
        if (attacker && battle.cards[battle.attacker]?.includes("vq-007")) {
            return values.filter((value) => value >= 4).length;
        }
        const side = attacker ? "attacker" : "defender";
        const ranges = eliteRanges.filter((range) => range.side === side);
        if (ranges.length === 0) return hits(values);
        const eliteIndex = new Set<number>();
        for (const range of ranges) for (let i = range.start; i < range.end; i++) eliteIndex.add(i);
        let total = hits(values.filter((_, index) => !eliteIndex.has(index)));
        for (const range of ranges) {
            const sub = values.slice(range.start, range.end);
            total += range.elite ? sub.filter((value) => value >= 4).length : hits(sub);
        }
        return total;
    };
    battle.hitCounts = {attacker: countHits(true), defender: countHits(false)};
    G.lastRolls = `${battle.phase}: [${battle.rolls.attacker.join(",")}] ${battle.hitCounts.attacker} hits; [${battle.rolls.defender.join(",")}] ${battle.hitCounts.defender} hits`;
    pushLog(G, G.lastRolls);
    prompt(G, ctx, "attackerAfterRoll", battle.attacker);
};

/**
 * Printed Combat cards whose whole effect is read from `battle.cards`.
 *
 * Trigger-bound cards with a manual/handler effect (Flooding #39, Venetian
 * Galleasses #12, Reiters #13, ...) keep their own `chooseBattle`/response
 * timing and are deliberately absent here.  Flooding is a `kind: "combat"`
 * card, so gating on `officialKind` alone would register it where nothing
 * reads it.
 */
const RETRIEVABLE_COMBAT_CARDS: ReadonlySet<string> = new Set([
    "vq-007", "vq-008", "vq-009", "vq-010", "vq-040",
]);

/**
 * Reports whether a printed Combat card can be registered for `power` now.
 *
 * Shared by {@link playBattleCard} and the `playCard` timing guard: the guard
 * must reject an illegal combat play *before* `playCard` mutates the hand and
 * discard pile, otherwise the Virgin Queen (#36) retrieval could not roll the
 * play back.
 *
 * Both battle sides are accepted: the attacker named by the open
 * `G.cardWindow`, and every major power controlling defending units (rule 14
 * step 5 / 15.1 step 6).  The printed side restrictions still apply:
 * Desperate Assault (#7) and Siege Engineering (#10) may only be declared by
 * the attacking side.
 */
export const canPlayBattleCard = (G: VQGame, power: Power, cardId: string): boolean => {
    const battle = G.pendingBattle;
    const def = cardById(cardId);
    if (battle === undefined || def.officialKind !== "combat") return false;
    if (!RETRIEVABLE_COMBAT_CARDS.has(cardId)) return false;
    const window = G.cardWindow;
    if (window?.kind !== "combat") return false;
    const phase = def.officialEffect?.kind === "combat" ? def.officialEffect.phase : undefined;
    if (phase !== undefined && phase !== "any" && window.phase !== phase) return false;
    const attacker = power === battle.attacker;
    const defender = power === battle.defender ||
        battle.defenders.some((owner) => owner !== "independent" && seatedMajor(G, owner) === power);
    if (!attacker && !defender) return false;
    if (window.attacker !== undefined && power !== window.attacker && !defender) return false;
    if ((cardId === "vq-007" || cardId === "vq-010") && !attacker) return false;
    return true;
};

/**
 * Registers a printed Combat card for the battle that is already under way.
 *
 * `chooseBattle` consumes its own card choices; this helper exposes the same
 * registration step to a card that was played outside the battle stage, which
 * in practice means the Virgin Queen (#36) "retrieve and play immediately"
 * option.  The attacker-side and defender-side cases both go through
 * {@link canPlayBattleCard}, so the phase window and printed side restrictions
 * are checked identically.  Returns false without mutating `G` when the play
 * is not legal in the open window.
 */
export const playBattleCard = (G: VQGame, power: Power, cardId: string): boolean => {
    if (!canPlayBattleCard(G, power, cardId)) return false;
    const battle = G.pendingBattle!;
    const def = cardById(cardId);
    battle.cards[power] ??= [];
    if (!battle.cards[power]!.includes(cardId)) battle.cards[power]!.push(cardId);
    pushLog(G, `${powerLabel(power)} plays ${def.name} for the ${battle.phase} battle.`);
    return true;
};

/** Apply one already-validated battle choice. */
const resolveBattleChoice = (G: VQGame, ctx: Ctx, choice: string): void | typeof INVALID_MOVE => {
    const battle = G.pendingBattle;
    if (!battle) return INVALID_MOVE;
    if (battle.step === "defend") {
        if (choice === "fortify") {
            if (sideUnits(G, battle, true) > sideUnits(G, battle, false)) addBesieger(G, battle.location, battle.attacker);
            else moveSide(G, battle, true, battle.from);
            endBattle(G, ctx);
        } else if (choice.startsWith("avoid:")) {
            const galleonPenalty = battle.phase === "naval" && SEA_ZONE_BY_ID[battle.location]?.kind === "mediterranean" &&
                battle.defenders.some((owner) => {
                    const stack = navalStacks(G, battle.location)[owner];
                    return (stack?.galleon ?? 0) + (stack?.racebuilt ?? 0) > 0;
                }) ? 1 : 0;
            const result = roll(ctx, 2).reduce((total, value) => total + value, 0) +
                bestBattle(G, battle.location, battle.defenders, battle.phase === "naval" ? "naval" : "army") - galleonPenalty;
            if (result >= 9) {
                moveSide(G, battle, false, choice.slice(6));
                if (battle.phase === "field" && isFortifiedSpace(G, battle.location)) {addBesieger(G, battle.location, battle.attacker);}
                endBattle(G, ctx);
            } else prompt(G, ctx, "attackerCards", battle.attacker);
        } else prompt(G, ctx, "attackerCards", battle.attacker);
        return;
    }
    if (choice.startsWith("card:")) {
        const [, id, sideChoice] = choice.split(":");
        // Defence in depth for #39: `battleOptions` already omits Flooding in
        // a #31 Treachery assault, but reject the play before any hand,
        // discard or battle-card mutation if a client submits it directly.
        if (id === "vq-039" && battle.treachery) return INVALID_MOVE;
        removeCardFromHand(G, battle.responding, id);
        // `asEvent: true` also records the play for the rule 6.2 retrieval bar.
        discardCard(G, battle.responding, id, true);
        battle.cards[battle.responding] ??= [];
        battle.cards[battle.responding]!.push(id);
        pushLog(G, `${powerLabel(battle.responding)} plays ${cardById(id).name} for the ${battle.phase} battle.`);
        if (id === "vq-013") {
            if (battle.responding === "ottoman") {
                let remaining = 2;
                for (const owner of [...battle.attackers, ...battle.defenders]) {
                    const stack = G.spaces[battle.location]?.land[owner];
                    if (!stack) continue;
                    const removed = Math.min(remaining, stack.merc);
                    stack.merc -= removed;
                    remaining -= removed;
                }
                if (remaining > 0) {
                    for (const space of Object.values(G.spaces)) {
                        for (const stack of Object.values(space.land)) {
                            if (remaining === 0) break;
                            const removed = Math.min(remaining, stack?.merc ?? 0);
                            if (stack !== undefined) stack.merc -= removed;
                            remaining -= removed;
                        }
                        if (remaining === 0) break;
                    }
                }
            } else {
                const target = G.spaces[battle.location].control === battle.responding && G.spaces[battle.location].siege === undefined &&
                    !G.spaces[battle.location].unrest &&
                    ownersWithLand(G, battle.location).every((owner) => !isPower(owner) || owner === battle.responding)
                    ? battle.location
                    : SPACES.find((space) => G.spaces[space.id].control === battle.responding && G.spaces[space.id].siege === undefined &&
                        !G.spaces[space.id].unrest && ownersWithLand(G, space.id).every((owner) => !isPower(owner) || owner === battle.responding))?.id;
                if (target !== undefined) {
                    const nearHre = SPACES.some((space) => spaceHomes(space).includes("hre") && (landDistance(target, space.id) ?? 99) <= 2);
                    addLandFromPool(G, target, battle.responding, "merc", nearHre ? 4 : 2);
                }
            }
        }
        if (id === "vq-039") {
            if (G.powers[battle.attacker].cards.includes("vq-010")) {
                removeCardFromHand(G, battle.attacker, "vq-010");
                discardCard(G, battle.attacker, "vq-010", true);
                battle.cards[battle.attacker] ??= [];
                battle.cards[battle.attacker]!.push("vq-010");
                pushLog(G, "Siege Engineering cancels Flooding.");
                return;
            }
            const floodedOwners = sideOwners(battle, true);
            for (const owner of floodedOwners) {
                const stack = G.spaces[battle.location].land[owner];
                if (stack !== undefined) stack.merc -= Math.ceil(stack.merc / 2);
            }
            delete G.spaces[battle.location].siege;
            if (battle.from !== battle.location) {
                moveSide(G, battle, true, battle.from);
            } else {
                const leaders = G.spaces[battle.location].leaders.filter((id) => {
                    const owner = LEADER_BY_ID[id]?.power;
                    return owner !== undefined && floodedOwners.includes(owner) && leaderIsArmy(id);
                });
                retreatLand(G, battle.attacker, battle.location, floodedOwners, leaders,
                    isPower(battle.defender) ? battle.defender : battle.attacker);
            }
            endBattle(G, ctx);
            return;
        }
        if (id === "vq-012") {
            const side = sideChoice === "attacker" || sideChoice === "defender"
                ? sideChoice
                : battle.responding === battle.attacker ? "attacker" : "defender";
            const ownVenetians = sideOwners(battle, side === "attacker").includes("venice");
            const values = roll(ctx, ownVenetians ? 5 : 3);
            battle.rolls![side].push(...values);
            battle.hitCounts![side] += hits(values);
            pushLog(G, `Venetian Galleasses add ${values.length} dice to the ${side}.`);
        }
        return;
    }
    if (choice === "done") {
        if (battle.step === "attackerCards") {
            battle.defenderCardQueue = defenderCardPowers(G, battle);
            if (!promptNextDefenderCards(G, ctx, false)) {
                delete battle.defenderCardQueue;
                rollBattle(G, ctx);
            }
        } else if (battle.step === "defenderCards") {
            battle.defenderCardQueue?.shift();
            if (!promptNextDefenderCards(G, ctx, false)) {
                delete battle.defenderCardQueue;
                rollBattle(G, ctx);
            }
        } else if (battle.step === "attackerAfterRoll") {
            battle.defenderCardQueue = defenderCardPowers(G, battle);
            if (!promptNextDefenderCards(G, ctx, true)) {
                delete battle.defenderCardQueue;
                beginCasualties(G, ctx);
            }
        } else if (battle.step === "defenderAfterRoll") {
            battle.defenderCardQueue?.shift();
            if (!promptNextDefenderCards(G, ctx, true)) {
                delete battle.defenderCardQueue;
                beginCasualties(G, ctx);
            }
        } else {
            beginCasualties(G, ctx);
        }
        return;
    }
    if (choice.startsWith("loss:")) {
        const [, owner, kind] = choice.split(":");
        const attacker = battle.step === "attackerLosses";
        if (battle.phase === "naval") {
            const chunks = takeNavalUnitsFromStack(G, battle.location, owner as Controller, kind as "galley" | "galleon" | "racebuilt" | "corsair", 1);
            for (const chunk of chunks) {
                recordNavalLoss(G, chunk.owner, kind as "galley" | "galleon" | "racebuilt" | "corsair", chunk[kind as "galley" | "galleon" | "racebuilt" | "corsair"], chunk.origin);
            }
        } else {
            takeLandUnitsFromStack(G, battle.location, owner as Controller, kind as "regular" | "merc" | "cav", 1);
            cleanupLand(G, battle.location, owner as Controller);
        }
        battle.losses![attacker ? "attacker" : "defender"] = Math.max(0, battle.losses![attacker ? "attacker" : "defender"] - (battle.phase === "naval" && kind !== "corsair" ? 2 : 1));
        if (!deferStep(ctx, {kind: "casualties", power: battle.responding})) casualties(G, ctx);
        return;
    }
    moveSide(G, battle, battle.loser === battle.attacker, choice.slice(8));
    if (battle.phase === "field" && battle.loser === battle.defender && isFortifiedSpace(G, battle.location)) addBesieger(G, battle.location, battle.attacker);
    endBattle(G, ctx);
};

export const chooseBattle = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const battle = G.pendingBattle;
    if (!battle || ctx.playerID !== ownerOf(G, battle.responding) ||
        !battleOptions(G).some((option) => option.id === args.choice)) return INVALID_MOVE;
    return resolveBattleChoice(G, ctx, args.choice);
};
