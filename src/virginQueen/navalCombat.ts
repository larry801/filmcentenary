import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {involve, recordBattle, traceOf} from "./settlementSteps";
import {eventsOf} from "../pluginApi";
import i18n from "../constant/i18n";
import {Controller, NavalKind, NavalStack, Power, VQGame, isPower, landCount, navalCount} from "./constant/general";
import {addNavalUnitsWithSource, eliminateArmada, navalSourcesOfStack, recordNavalLoss, restoreRetainedNavalUnit, takeNavalUnitsFromStack} from "./util";
import {LEADER_BY_ID, isNavalKind, leaderIsNaval, leaderName} from "./constant/leaders";
import {cardById} from "./constant/cards";
import {SEA_ZONE_BY_ID, SPACE_BY_ID, isInlandPort, mapName} from "./mapData";
import {ownerOf} from "./ownership";
import {
    alliedMajor, bestBattle, controllerImpulse, controllerLabel, controllersEnemy, discardCard, friendlyController, hits,
    isSeaZone, leaderPower, leadersAt, moveLeaders, navalAdjacent, offerDragutFalls, ownersWithNaval, powerLabel, pushLog,
    removeCardFromHand, roll, seatedMajor, seatOwnerOf,
} from "./util";

const MEDITERRANEAN = new Set([
    "gulfOfLyon", "tyrrhenian", "ionian", "adriatic", "aegean",
    "easternMediterranean", "barbaryCoast", "northAfricanCoast",
]);

const navalAt = (G: VQGame, location: string) =>
    isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].naval : G.spaces[location].naval;

const stackAt = (G: VQGame, location: string, owner: Controller) => navalAt(G, location)[owner];

/**
 * Rule 24.3: a minor power's units are treated like its allied major's units,
 * so attributes such as science bonuses come from the allied major.  No major
 * means no bonus (an unaligned or independent fleet).
 */
const scienceOf = (G: VQGame, controller: Controller): string[] => {
    const major = alliedMajor(G, controller);
    return major === undefined ? [] : G.powers[major].scienceBonuses;
};

/**
 * Rule 2.3: "Independent game elements are never considered to be either
 * friendly or enemy", so an independent fleet never fights, intercepts or
 * avoids battle.  A minor is hostile exactly when its allied major (or the
 * minor itself, if directly at war) is an enemy of the acting power.
 */
const hostileNaval = (G: VQGame, attacker: Power, owner: Controller): boolean =>
    owner !== "independent" && controllersEnemy(G, attacker, owner);

const countAt = (G: VQGame, location: string, owners: Controller[]): number =>
    owners.reduce((total, owner) => total + navalCount(stackAt(G, location, owner)), 0);

/** Naval presence includes the Armada even when Spain has no ship counters there. */
const presentAt = (G: VQGame, location: string, owners: Controller[]): number =>
    countAt(G, location, owners) +
    (owners.includes("spain") && G.armada?.location === location ? 1 : 0);

/** Rule 16.2 naval combat dice. */
export const navalCombatDice = (G: VQGame, location: string, owners: Controller[], defender: boolean): number => {
    const port = !isSeaZone(location);
    const galleyDice = port || MEDITERRANEAN.has(location) ? 2 : 1;
    let dice = 0;
    for (const owner of owners) {
        const stack = stackAt(G, location, owner);
        if (stack === undefined) continue;
        dice += stack.corsair + stack.galleon * 2 + stack.racebuilt * 2 + stack.galley * galleyDice;
    }
    if (G.navalDiceBonus !== undefined && owners.includes(G.navalDiceBonus.power)) dice += G.navalDiceBonus.amount;
    if (owners.includes("spain") && G.armada?.location === location) dice += G.armada.strength;
    dice += bestBattle(G, location, owners, "naval");
    if (defender && port) dice += 1;
    return Math.max(1, dice);
};

/**
 * Apply combat hits (16.2 step 8): one galley/galleon/race-built per 2 hits;
 * odd hits eliminate one extra only for the losing side.  England's race-built
 * galleons in an Atlantic sea zone ignore one rolled "5" each for casualties.
 */
const hitsAfterRacebuilt = (
    G: VQGame,
    location: string,
    owners: Controller[],
    hitCount: number,
    opposingRolls: number[],
): number => {
    if (!(isSeaZone(location) && !MEDITERRANEAN.has(location))) return hitCount;
    const racebuilt = owners.reduce((total, owner) => total + (stackAt(G, location, owner)?.racebuilt ?? 0), 0);
    const fives = opposingRolls.filter((value) => value === 5).length;
    return Math.max(0, hitCount - Math.min(racebuilt, fives));
};

/**
 * Rule 23.2: "the Armada can be downgraded to satisfy those hits.  Every 2
 * hits applied to the Armada drops it one upgrade level".  Returns the hits
 * actually consumed.
 */
const absorbArmadaHits = (G: VQGame, hits: number, captor?: Power): number => {
    if (G.armada === undefined || hits <= 0) return 0;
    const absorbed = Math.min(hits, G.armada.strength);
    const levels = Math.ceil(absorbed / 2);
    const remainingStrength = G.armada.strength - levels * 2;
    if (remainingStrength <= 0) {
        eliminateArmada(G, captor);
        G.armadaReturn = G.year + 1;
        pushLog(G, "The Spanish Armada is eliminated.");
    } else {
        G.armada.strength = remainingStrength as 2 | 4 | 6 | 8;
        if (G.armada.land !== undefined) {
            let excess = landCount(G.armada.land) - G.armada.strength;
            for (const kind of ["regular", "merc", "cav"] as const) {
                const remove = Math.min(excess, G.armada.land[kind]);
                G.armada.land[kind] -= remove;
                excess -= remove;
            }
            if (landCount(G.armada.land) === 0) delete G.armada.land;
        }
    }
    return absorbed;
};

/** Remove one naval unit from a stack and record the lost counter's provenance. */
const removeNavalShip = (G: VQGame, location: string, owner: Controller, kind: NavalKind): boolean => {
    const stack = stackAt(G, location, owner);
    if (stack === undefined || stack[kind] <= 0) return false;
    const chunks = takeNavalUnitsFromStack(G, location, owner, kind, 1);
    if (chunks.length === 0) {
        stack[kind] -= 1;
        recordNavalLoss(G, owner, kind, 1);
    } else {
        for (const chunk of chunks) recordNavalLoss(G, chunk.owner, kind, chunk[kind], chunk.origin);
    }
    if (stack.galley + stack.galleon + stack.racebuilt + stack.corsair === 0) delete navalAt(G, location)[owner];
    return true;
};

export const applyNavalCombatLosses = (
    G: VQGame,
    location: string,
    owners: Controller[],
    hitCount: number,
    losing: boolean,
    opposingRolls: number[],
    captor?: Power,
    /** Spain's chosen Armada absorption (undefined keeps the automatic maximum). */
    armadaAbsorbHits?: number,
    /** True when the caller already applied the race-built "5" reduction. */
    adjusted = false,
): number => {
    let hitsCount = adjusted ? hitCount : hitsAfterRacebuilt(G, location, owners, hitCount, opposingRolls);
    if (owners.includes("spain") && G.armada?.location === location && hitsCount > 0) {
        // Rule 23.2 lets Spain absorb hits in whole levels; an odd hit is
        // rounded up only when the Armada "must" take it because no ship is
        // left.  With ships present the default automatic path therefore
        // spends only the even part, leaving the odd hit to a ship.
        const shipsPresent = owners.some((owner) => navalCount(stackAt(G, location, owner)) > 0);
        const automatic = shipsPresent ? hitsCount - (hitsCount % 2) : hitsCount;
        const absorb = armadaAbsorbHits === undefined
            ? Math.min(automatic, G.armada.strength)
            : Math.min(Math.max(0, armadaAbsorbHits), hitsCount, G.armada.strength);
        hitsCount -= absorbArmadaHits(G, absorb, captor);
    }
    let removed = 0;
    const record = (owner: Controller, kind: NavalKind): void => {
        if (removeNavalShip(G, location, owner, kind)) removed += 1;
    };
    if (owners.includes("ottoman")) {
        // Rule 16.2 step 8: non-corsair ships take 2 hits each. Any hits left
        // after that kill corsairs one-for-one; an odd hit on the losing side
        // kills one more non-corsair ship, while a winner's odd hit is ignored.
        let remaining = hitsCount;
        for (const kind of ["galley", "galleon", "racebuilt"] as const) {
            for (const owner of owners) {
                const stack = stackAt(G, location, owner);
                if (stack === undefined) continue;
                while (remaining >= 2 && stack[kind] > 0) {
                    record(owner, kind);
                    remaining -= 2;
                }
            }
        }
        for (const owner of owners) {
            if (owner !== "ottoman") continue;
            const stack = stackAt(G, location, owner);
            if (stack === undefined) continue;
            while (remaining > 0 && stack.corsair > 0) {
                record(owner, "corsair");
                remaining -= 1;
            }
        }
        if (losing && remaining > 0) {
            for (const kind of ["galley", "galleon", "racebuilt"] as const) {
                for (const owner of owners) {
                    const stack = stackAt(G, location, owner);
                    if (stack === undefined || stack[kind] <= 0) continue;
                    record(owner, kind);
                    remaining = 0;
                    break;
                }
                if (remaining === 0) break;
            }
        }
    } else {
        let losses = Math.floor(hitsCount / 2) + (losing ? hitsCount % 2 : 0);
        for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
            for (const owner of owners) {
                const stack = stackAt(G, location, owner);
                if (stack === undefined) continue;
                while (losses > 0 && stack[kind] > 0) {
                    record(owner, kind);
                    losses -= 1;
                }
            }
        }
    }
    for (const owner of owners) {
        const stack = stackAt(G, location, owner);
        if (stack !== undefined && stack.galley + stack.galleon + stack.racebuilt + stack.corsair === 0) {
            delete navalAt(G, location)[owner];
        }
    }
    return removed;
};

/** Adjacent legal destinations for a retreating/avoiding naval force. */
export const navalRetreatCandidates = (
    G: VQGame,
    location: string,
    owners: Controller[],
    portAttacker = false,
): string[] =>
    [...Object.keys(SEA_ZONE_BY_ID), ...Object.keys(SPACE_BY_ID)]
        .filter((id) => id !== location && navalAdjacent(location, id))
        .filter((id) => {
            if (portAttacker && !isSeaZone(id)) return false;
            // Rule 16.7: "No naval units may ever enter" Antwerp or Rotterdam,
            // so they are never a legal retreat/avoid-battle destination.
            if (isInlandPort(id)) return false;
            // Rule 16.2 step 9: only *enemy* naval units block a retreat or
            // avoid-battle destination; a neutral, non-belligerent fleet does
            // not.
            const hasEnemyStack = ownersWithNaval(G, id).some((target) =>
                owners.some((owner) => controllersEnemy(G, owner, target)));
            // Rule 23.2: the Armada fights as a naval unit of its stack, so a
            // zone that holds only a hostile Armada is not free of enemy naval
            // units either.
            const hostileArmada = G.armada?.location === id &&
                owners.some((owner) => owner !== "spain" && controllersEnemy(G, owner, "spain"));
            if (hasEnemyStack || hostileArmada) return false;
            if (!isSeaZone(id)) {
                // Rule 12.4: units may not retreat or avoid battle into a space
                // in unrest.
                if (G.spaces[id].unrest) return false;
                // Rule 23.2: "A stack of naval units that includes the Armada
                // may not retreat into a port under siege."
                if (G.armada?.location === location && owners.includes("spain") &&
                    G.spaces[id].siege !== undefined) return false;
                return owners.every((owner) => G.spaces[id].control === owner);
            }
            return true;
        })
        // Rule 16.2 step 9: a sea-zone battle's loser retreats to "an adjacent
        // port under its control ... or an adjacent sea zone" — the ports are
        // listed first in the printed rule, so keep that order.
        .sort((a, b) => Number(SPACE_BY_ID[b] !== undefined) - Number(SPACE_BY_ID[a] !== undefined));

/** Move a retreating stack to an adjacent legal location; eliminate it if none. */
export const retreatNaval = (
    G: VQGame, location: string, owners: Controller[], portAttacker = false, destination?: string,
): boolean => {
    const candidates = navalRetreatCandidates(G, location, owners, portAttacker);
    if (candidates.length === 0) {
        for (const owner of owners) {
            const stack = stackAt(G, location, owner);
            if (stack !== undefined) {
                for (const source of navalSourcesOfStack(location, owner, stack)) {
                    for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                        if (source[kind] > 0) recordNavalLoss(G, source.owner, kind, source[kind], source.origin);
                    }
                }
            }
            delete navalAt(G, location)[owner];
        }
        const leaders = leadersAt(G, location).filter((id) => leaderIsNaval(id) &&
            leaderPower(G, id) !== undefined && owners.includes(leaderPower(G, id)!));
        if (leaders.length > 0) moveLeaders(G, location, "pool", leaders);
        if (owners.includes("spain") && G.armada?.location === location) eliminateArmada(G);
        pushLog(G, `${owners.join("/")} naval force is eliminated (no retreat).`);
        return false;
    }
    const chosen = destination !== undefined && candidates.includes(destination) ? destination : candidates[0];
    for (const owner of owners) {
        const source = stackAt(G, location, owner);
        if (source === undefined) continue;
        const provenance = navalSourcesOfStack(location, owner, source).map((entry) => ({...entry}));
        delete navalAt(G, location)[owner];
        for (const entry of provenance) {
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                if (entry[kind] > 0) addNavalUnitsWithSource(G, chosen, owner, kind, entry[kind], entry.owner, entry.origin);
            }
        }
    }
    const leaders = leadersAt(G, location).filter((id) => leaderIsNaval(id) &&
        leaderPower(G, id) !== undefined && owners.includes(leaderPower(G, id)!));
    if (leaders.length > 0) moveLeaders(G, location, chosen, leaders);
    if (owners.includes("spain") && G.armada?.location === location) G.armada.location = chosen;
    pushLog(G, `${owners.join("/")} naval force retreats to ${SPACE_BY_ID[chosen]?.name ?? chosen}.`);
    return true;
};

/** One Rule 16.1 naval avoid-battle roll. */
const navalAvoidAttempt = (G: VQGame, ctx: Ctx, location: string, enemy: Controller): {success: boolean; total: number} => {
    const stack = stackAt(G, location, enemy);
    const armadaHere = enemy === "spain" && G.armada?.location === location;
    const galleonPenalty = MEDITERRANEAN.has(location) &&
        ((stack !== undefined && stack.galleon + stack.racebuilt > 0) || armadaHere) ? -1 : 0;
    const telescope = scienceOf(G, enemy).includes("telescope") ? 1 : 0;
    const modifier = bestBattle(G, location, [enemy], "naval") + galleonPenalty + telescope;
    involve(ctx, enemy);
    const dice = roll(ctx, 2);
    const total = dice[0] + dice[1] + modifier;
    pushLog(G, `${controllerLabel(enemy)} naval avoid battle at ${location}: [${dice.join(",")}] + ${modifier} = ${total}.`);
    return {success: total >= 9, total};
};

/**
 * Rule 16.1 step 5: the enemy fleet may choose whether to attempt avoid
 * battle and designates the destination before rolling.  A seatless power
 * (headless or uncontrolled) keeps the automatic first-candidate behaviour.
 */
export const advanceNavalAvoid = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingNavalAvoid;
    if (pending === undefined) return false;
    while (pending.enemies.length > 0) {
        const enemy = pending.enemies[0];
        const stack = stackAt(G, pending.location, enemy);
        const armadaHere = enemy === "spain" && G.armada?.location === pending.location;
        if ((stack === undefined || navalCount(stack) === 0) && !armadaHere) {
            pending.enemies.shift();
            continue;
        }
        const candidates = navalRetreatCandidates(G, pending.location, [enemy]);
        if (candidates.length === 0) {
            pending.enemies.shift();
            continue;
        }
        const owner = seatOwnerOf(G, enemy);
        if (owner === undefined) {
            pending.enemies.shift();
            if (navalAvoidAttempt(G, ctx, pending.location, enemy).success) {
                retreatNaval(G, pending.location, [enemy]);
                pushLog(G, `${controllerLabel(enemy)} avoids naval battle.`);
            }
            continue;
        }
        pending.defender = enemy;
        pending.candidates = candidates;
        eventsOf(ctx).setActivePlayers({value: {[owner]: "navalAvoidChoice"}});
        return true;
    }
    delete G.pendingNavalAvoid;
    return false;
};

/** Apply the current fleet's avoid decision (validated by caller for seat + choice). */
export const resolveNavalAvoidChoice = (
    G: VQGame, ctx: Ctx, args: {attempt: boolean; destination?: string},
): boolean => {
    const pending = G.pendingNavalAvoid;
    if (pending === undefined || pending.defender === undefined) return false;
    if (typeof args.attempt !== "boolean") return false;
    if (args.attempt && (args.destination === undefined || !(pending.candidates ?? []).includes(args.destination))) {
        return false;
    }
    const enemy = pending.defender;
    pending.enemies = pending.enemies.filter((candidate) => candidate !== enemy);
    delete pending.defender;
    delete pending.candidates;
    if (args.attempt) {
        const attempt = navalAvoidAttempt(G, ctx, pending.location, enemy);
        if (attempt.success) {
            retreatNaval(G, pending.location, [enemy], false, args.destination);
            pushLog(G, `${controllerLabel(enemy)} avoids naval battle.`);
        }
    } else {
        pushLog(G, `${controllerLabel(enemy)} declines to avoid battle in ${pending.location}.`);
    }
    return true;
};

/** Automatic naval avoid-battle attempts (16.1 step 5) in a sea zone. */
export const attemptNavalAvoidBattle = (G: VQGame, ctx: Ctx, active: Power, location: string): Controller[] => {
    if (!isSeaZone(location)) return [];
    const avoided: Controller[] = [];
    const enemies = ownersWithNaval(G, location)
        .filter((owner) => owner !== active && hostileNaval(G, active, owner) &&
            navalCount(stackAt(G, location, owner)) > 0)
        .sort((a, b) => controllerImpulse(G, a) - controllerImpulse(G, b));
    if (G.armada?.location === location && hostileNaval(G, active, "spain") && !enemies.includes("spain")) enemies.push("spain");
    if (ctx.events?.setActivePlayers !== undefined) {
        if (enemies.length > 0) {
            G.pendingNavalAvoid = {active, location, enemies: [...enemies]};
            advanceNavalAvoid(G, ctx);
        }
        return [];
    }
    for (const enemy of enemies) {
        const candidates = navalRetreatCandidates(G, location, [enemy]);
        if (candidates.length === 0) continue;
        const stack = stackAt(G, location, enemy);
        if (stack === undefined && !(enemy === "spain" && G.armada?.location === location)) continue;
        if (!navalAvoidAttempt(G, ctx, location, enemy).success) continue;
        retreatNaval(G, location, [enemy]);
        avoided.push(enemy);
        pushLog(G, `${controllerLabel(enemy)} avoids naval battle.`);
    }
    return avoided;
};

/** Move a successful intercepting fleet into the destination (16.1 step 4). */
export const completeNavalInterception = (G: VQGame, power: Controller, from: string, to: string): void => {
    const source = navalAt(G, from)[power];
    if (source !== undefined) {
        const provenance = navalSourcesOfStack(from, power, source).map((entry) => ({...entry}));
        delete navalAt(G, from)[power];
        for (const entry of provenance) {
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                if (entry[kind] > 0) addNavalUnitsWithSource(G, to, power, kind, entry[kind], entry.owner, entry.origin);
            }
        }
    }
    const leaders = leadersAt(G, from).filter((id) =>
        leaderPower(G, id) === power && leaderIsNaval(id));
    if (leaders.length > 0) moveLeaders(G, from, to, leaders);
    if (power === "spain" && G.armada?.location === from) G.armada.location = to;
    pushLog(G, `${controllerLabel(power)} intercepts the naval move into ${SPACE_BY_ID[to]?.name ?? to}.`);
};

/**
 * #14 legal only while a fleet in one of the power's own home ports intercepts.
 * A minor has no cards of its own (rule 24.3), so only a major power can hold
 * the Response card; the check short-circuits before its `G.powers` lookup.
 */
export const canOfferBeaconResponse = (G: VQGame, power: Controller, location: string): boolean =>
    isPower(power) && !isSeaZone(location) && SPACE_BY_ID[location]?.home === power &&
    G.powers[power].cards.includes("vq-014");

/**
 * Apply #14 Beacon Fires once its owner has chosen to play it: consume the
 * card, make the interception automatic and record the +2 dice for the
 * following naval battle.  Shared by the full-game and tutorial
 * `beaconResponse` stages so both have identical card, log and dice effects.
 */
export const playBeaconFires = (G: VQGame, defender: Power): boolean => {
    if (!removeCardFromHand(G, defender, "vq-014")) return false;
    discardCard(G, defender, "vq-014", true);
    pushLog(G, `${powerLabel(defender)} plays Beacon Fires: interception succeeds automatically.`);
    G.navalDiceBonus = {power: defender, amount: 2};
    return true;
};

/**
 * Single decision point for offering the #14 response: pause before the
 * interception roll and activate the `beaconResponse` stage for the
 * intercepting power's owner.  Used by the full-game interception loop and by
 * the two-player tutorial, so both decide through the same stage and move.
 */
export const offerBeaconResponse = (
    G: VQGame,
    ctx: Ctx,
    active: Power,
    defender: Controller,
    from: string,
    moveFrom: string,
    to: string,
    destinationHadEnemy: boolean,
): boolean => {
    if (!isPower(defender) || !canOfferBeaconResponse(G, defender, from)) return false;
    const owner = ownerOf(G, defender);
    if (owner === undefined) return false;
    G.pendingBeacon = {power: active, defender, from, moveFrom, to, destinationHadEnemy};
    eventsOf(ctx).setActivePlayers({value: {[owner]: "beaconResponse"}});
    return true;
};

export type InterceptionCandidate = {location: string; power: Controller};

/**
 * Rule 16.1 step 4: "Interception may not be attempted into a destination
 * space that contains one or more enemy naval units hostile to the
 * intercepting power that are still oriented normally."
 *
 * The judgement is per intercepting power, not per active power.  A fleet
 * hostile to the interceptor bars its attempt; a fleet on the interceptor's own
 * side is already there, so there is nothing left to intercept *into*; a
 * third-party fleet unrelated to the interceptor bars neither.  The active
 * power's arriving stack is the move being intercepted, so it is excluded.
 */
const destinationBlockedFor = (G: VQGame, active: Power, interceptor: Controller, to: string): boolean => {
    // Rule 24.3: a minor fights with its allied major, so "its own side" is the
    // major's side.
    const side = alliedMajor(G, interceptor) ?? (isPower(interceptor) ? interceptor : undefined);
    return ownersWithNaval(G, to).some((owner) => owner !== active &&
        (controllersEnemy(G, interceptor, owner) ||
            (side !== undefined && (owner === side || alliedMajor(G, owner) === side))));
};

/**
 * Eligible stacks for a naval interception in impulse order.  Within one
 * power's block the engine order is a stable fallback; a player may instead
 * choose the announcement order through `pendingInterceptionOrder`.
 */
const interceptionCandidates = (G: VQGame, active: Power, from: string, to: string): InterceptionCandidate[] => {
    const used = G.interceptedThisImpulse?.impulse === G.impulse ? G.interceptedThisImpulse.spaces : [];
    const candidates: InterceptionCandidate[] = [];
    const locations = [...Object.keys(SEA_ZONE_BY_ID), ...Object.keys(SPACE_BY_ID)];
    for (const id of locations) {
        if (id === from || id === to || used.includes(id) || !navalAdjacent(to, id)) continue;
        // Rule 16.1 step 4: "Interception may not be attempted by naval unit(s)
        // in a location that now contains naval units from the active power."
        // An ally's fleet in that location is not the active power's own fleet,
        // so it must not suppress an enemy stack sharing the location.
        if (ownersWithNaval(G, id).some((owner) => owner === active)) continue;
        const stacks = navalAt(G, id);
        for (const owner of Object.keys(stacks) as Controller[]) {
            if (!hostileNaval(G, active, owner) || navalCount(stacks[owner]) === 0) continue;
            // Rule 16.1 step 4 bars the attempt only when the destination holds
            // fleets hostile to *this* interceptor (see the helper).
            if (destinationBlockedFor(G, active, owner, to)) continue;
            candidates.push({location: id, power: owner});
        }
        if (id === G.armada?.location && hostileNaval(G, active, "spain") &&
            !candidates.some((candidate) => candidate.location === id && candidate.power === "spain")) {
            candidates.push({location: id, power: "spain"});
        }
    }
    candidates.sort((a, b) => controllerImpulse(G, a.power) - controllerImpulse(G, b.power) ||
        a.location.localeCompare(b.location));
    return candidates;
};

/** Stacks the waiting power may choose between (rule 13.2 announcement order). */
export const interceptionOrderOptions = (G: VQGame): {id: string; power: Controller; label: string}[] => {
    const pending = G.pendingInterceptionOrder;
    if (pending === undefined) return [];
    return interceptionCandidates(G, pending.power, pending.moveFrom, pending.to)
        .filter((candidate) => candidate.power === pending.defender)
        .map((candidate) => ({
            id: candidate.location,
            power: candidate.power,
            label: `${i18n.chain.vq.engine.interceptFrom} ${mapName(candidate.location)}`,
        }));
};

/**
 * Naval interception (16.1 step 4), used when the destination is empty.
 *
 * When the next intercepting power has more than one eligible stack the
 * resolution pauses with `pendingInterceptionOrder` so its owner can announce
 * the order (rule 13.2).  `announced` forces a particular stack next (the
 * order choice or a declined #14 response) and `autoOrder` resolves the
 * remaining attempts in engine order.  A home-port fleet holding #14 still
 * pauses before its roll; `"paused"` tells the caller to resume afterwards.
 */
export const attemptNavalInterception = (
    G: VQGame,
    ctx: Ctx,
    active: Power,
    from: string,
    to: string,
    destinationHadEnemy: boolean,
    beaconSkipAt?: string,
    announced?: InterceptionCandidate,
    autoOrder = false,
    destinationHadFriendly = false,
): boolean | "paused" | "choice" => {
    // Rule 16.1 step 2/4: a fleet entering a port, or joining friendly ships in
    // a sea zone, is oriented with them and may not be intercepted.  A
    // destination holding fleets hostile to a particular interceptor bars only
    // that interceptor, so the check lives in `interceptionCandidates`.
    if (!isSeaZone(to) || destinationHadFriendly) return false;
    if (G.interceptedThisImpulse?.impulse !== G.impulse) G.interceptedThisImpulse = {impulse: G.impulse, spaces: []};
    const used = G.interceptedThisImpulse.spaces;
    const candidates = interceptionCandidates(G, active, from, to);
    // Rule 16.1 step 4: "Once one power succeeds, no other power may attempt an
    // interception (even if that other power is an ally of the intercepting
    // power)."  The successful power's own stacks keep attempting from any
    // number of adjacent spaces and every success joins one combined stack.
    const earlier = G.navalInterceptedThisMove;
    let succeededPower: Controller | undefined = earlier !== undefined && earlier.from === from && earlier.to === to
        ? earlier.power : undefined;
    // The announced stack goes first; every other attempt keeps engine order.
    const queue = announced === undefined
        ? candidates
        : [...candidates.filter((entry) => entry.location === announced.location && entry.power === announced.power), ...candidates];
    let announcedPending = announced !== undefined;
    let index = 0;
    while (index < queue.length) {
        const candidate = queue[index];
        index += 1;
        if (used.includes(candidate.location)) continue;
        if (succeededPower !== undefined && candidate.power !== succeededPower) continue;
        const source = navalAt(G, candidate.location)[candidate.power];
        const armadaOnly = source === undefined && candidate.power === "spain" && G.armada?.location === candidate.location;
        if (!armadaOnly && (source === undefined || navalCount(source) === 0)) continue;
        // Rule 13.2: announce and resolve one stack before the next.  When the
        // power whose turn it is in impulse order has several eligible stacks,
        // let its owner announce which one goes now.
        const own = queue.slice(index).filter((entry) => entry.power === candidate.power && !used.includes(entry.location));
        if (!autoOrder && !announcedPending && own.length > 0) {
            const owner = seatOwnerOf(G, candidate.power);
            if (owner !== undefined) {
                G.pendingInterceptionOrder = {power: active, defender: candidate.power, moveFrom: from, to, destinationHadEnemy};
                eventsOf(ctx).setActivePlayers({value: {[owner]: "interceptionOrder"}});
                return "choice";
            }
        }
        if (beaconSkipAt !== candidate.location &&
            offerBeaconResponse(G, ctx, active, candidate.power, candidate.location, from, to, destinationHadEnemy)) {
            return "paused";
        }
        announcedPending = false;
        used.push(candidate.location);
        // Rule 16.1 step 4: "Subtract 1 from the sum if a galleon, race-built
        // galleon, or the Armada is present in the intercepting units and this
        // is a Mediterranean sea zone."  The Armada lives in `G.armada` at the
        // intercepting stack's location, not in the naval stack itself.
        const armadaHere = candidate.power === "spain" && G.armada?.location === candidate.location;
        const galleonPenalty = isSeaZone(to) && MEDITERRANEAN.has(to) &&
            (armadaHere || (source !== undefined && source.galleon + source.racebuilt > 0)) ? -1 : 0;
        const telescope = scienceOf(G, candidate.power).includes("telescope") ? 1 : 0;
        const modifier = bestBattle(G, candidate.location, [candidate.power], "naval") + galleonPenalty + telescope;
        involve(ctx, candidate.power);
        const dice = roll(ctx, 2);
        const total = dice[0] + dice[1] + modifier;
        pushLog(G, `${controllerLabel(candidate.power)} naval interception from ${SPACE_BY_ID[candidate.location]?.name ?? candidate.location}: [${dice.join(",")}] + ${modifier} = ${total}.`);
        if (total < 9) continue;
        completeNavalInterception(G, candidate.power, candidate.location, to);
        // Rule 16.1 step 4: "All stacks that successfully intercept are
        // combined into a single stack" and "Formations belonging to the
        // successful intercepting power may however continue to attempt to
        // intercept from any number of adjacent spaces."  Keep looping: the
        // loop now skips every other power's stacks.
        succeededPower = candidate.power;
        G.navalInterceptedThisMove = {from, to, power: candidate.power};
    }
    return succeededPower !== undefined;
};

/** Hostile naval powers in a location, in impulse order. */
export const navalEnemies = (G: VQGame, location: string, attacker: Power): Controller[] => {
    const enemies = ownersWithNaval(G, location)
        .filter((owner) => owner !== attacker && hostileNaval(G, attacker, owner) &&
            navalCount(stackAt(G, location, owner)) > 0)
        .sort((a, b) => controllerImpulse(G, a) - controllerImpulse(G, b));
    if (G.armada?.location === location && hostileNaval(G, attacker, "spain") && !enemies.includes("spain")) enemies.push("spain");
    return enemies;
};

/** Rule 16.2 step 9: let the retreating fleet's owner choose its destination when interactive. */
const retreatNavalOrChoose = (
    G: VQGame,
    ctx: Ctx,
    location: string,
    owners: Controller[],
    portAttacker: boolean,
    continuation: NonNullable<VQGame["pendingNavalRetreat"]>["continuation"] | undefined,
): void => {
    if (continuation !== undefined && ctx.events?.setActivePlayers !== undefined) {
        const candidates = navalRetreatCandidates(G, location, owners, portAttacker);
        const decider = owners.map((owner) => seatedMajor(G, owner)).find((major) => major !== undefined);
        if (candidates.length > 0 && decider !== undefined) {
            G.pendingNavalRetreat = {location, owners: [...owners], portAttacker, decider, candidates, continuation};
            eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, decider)!]: "navalRetreatChoice"}});
            pushLog(G, `${powerLabel(decider)} must choose the naval retreat destination.`);
            return;
        }
    }
    retreatNaval(G, location, owners, portAttacker);
};

type NavalCasualties = NonNullable<VQGame["pendingNavalCasualties"]>;

const casualtySidePower = (pending: NavalCasualties, side: NavalCasualties["side"]): Controller =>
    side === "attacker" ? pending.attacker : pending.enemy;

const casualtySideLosing = (pending: NavalCasualties, side: NavalCasualties["side"]): boolean =>
    pending.winner !== (side === "attacker" ? "attacker" : "defender");

const casualtySideStack = (G: VQGame, pending: NavalCasualties, side: NavalCasualties["side"]) =>
    stackAt(G, pending.location, casualtySidePower(pending, side));

const casualtySideHasShips = (G: VQGame, pending: NavalCasualties, side: NavalCasualties["side"]): boolean =>
    navalCount(casualtySideStack(G, pending, side)) > 0;

/** The opposing major that captures the Armada when Spain loses it (rule 24.3). */
const casualtySideCaptor = (G: VQGame, pending: NavalCasualties, side: NavalCasualties["side"]): Power | undefined =>
    side === "attacker" ? seatedMajor(G, pending.enemy) : pending.attacker;

const armadaStepFor = (G: VQGame, pending: NavalCasualties, side: NavalCasualties["side"]): "armada" | "ships" =>
    casualtySidePower(pending, side) === "spain" && G.armada?.location === pending.location &&
    pending.hits[side] > 0 && casualtySideHasShips(G, pending, side) ? "armada" : "ships";

/**
 * Rule 23.2: Spain may spend an even number of hits to downgrade the Armada
 * one level per two hits.  Zero always stays available so Spain can take the
 * casualties on its ships instead.
 */
const armadaAbsorbChoicesFor = (G: VQGame, pending: NavalCasualties, side: NavalCasualties["side"]): number[] => {
    if (G.armada === undefined || G.armada.location !== pending.location ||
        casualtySidePower(pending, side) !== "spain") return [];
    const hits = pending.hits[side];
    const maxEven = Math.floor(Math.min(hits, G.armada.strength) / 2) * 2;
    const values = [0];
    for (let value = 2; value <= maxEven; value += 2) values.push(value);
    return values;
};

/**
 * Rule 16.2 step 8: legal one-ship removals for the side that is taking
 * casualties.  Non-corsair ships cost two hits (one on the losing side's odd
 * extra hit); Ottoman corsairs absorb single hits left after its ships.
 */
const navalLossChoicesFor = (
    G: VQGame,
    pending: NavalCasualties,
    side: NavalCasualties["side"],
): {kind: NavalKind; cost: number}[] => {
    const stack = casualtySideStack(G, pending, side);
    if (stack === undefined || pending.hits[side] <= 0) return [];
    const hits = pending.hits[side];
    const kinds = (["galley", "galleon", "racebuilt", "corsair"] as const)
        .filter((kind) => (stack[kind] ?? 0) > 0);
    const nonCorsair = kinds.filter((kind) => kind !== "corsair");
    const losing = casualtySideLosing(pending, side);
    if (casualtySidePower(pending, side) === "ottoman") {
        if (hits >= 2) {
            if (nonCorsair.length > 0) return nonCorsair.map((kind) => ({kind, cost: 2}));
            return stack.corsair > 0 ? [{kind: "corsair", cost: 1}] : [];
        }
        if (stack.corsair > 0) return [{kind: "corsair", cost: 1}];
        return losing ? nonCorsair.map((kind) => ({kind, cost: 1})) : [];
    }
    if (hits >= 2) return kinds.map((kind) => ({kind, cost: 2}));
    if (hits === 1 && losing) return nonCorsair.map((kind) => ({kind, cost: 1}));
    return [];
};

export const armadaAbsorbChoices = (G: VQGame): number[] => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined || pending.step !== "armada") return [];
    return armadaAbsorbChoicesFor(G, pending, pending.side);
};

export const navalLossChoices = (G: VQGame): {kind: NavalKind; cost: number}[] => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined || pending.step !== "ships") return [];
    return navalLossChoicesFor(G, pending, pending.side);
};

const applyNavalLossChoice = (
    G: VQGame,
    choice: {kind: NavalKind; cost: number},
): void => {
    const pending = G.pendingNavalCasualties!;
    const side = pending.side;
    const power = casualtySidePower(pending, side);
    if (!removeNavalShip(G, pending.location, power, choice.kind)) {
        pending.hits[side] = 0;
        return;
    }
    pending.hits[side] -= choice.cost;
    pushLog(G, `${controllerLabel(power)} loses 1 ${choice.kind === "racebuilt" ? "race-built galleon" : choice.kind}.`);
};

/**
 * Move the casualty window to the next side, or finish the battle once both
 * sides have chosen the units they lose.
 */
const nextNavalCasualtySide = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined) return;
    if (pending.side === "attacker") {
        pending.side = "defender";
        pending.step = armadaStepFor(G, pending, "defender");
        advanceNavalCasualties(G, ctx);
        return;
    }
    finishNavalCombat(G, ctx);
};

/**
 * Drive the casualty windows for the current side.  It pauses for a seat that
 * has a real choice; with one legal option, no Armada or a seatless side it
 * applies the printed fallback and continues.
 */
export const advanceNavalCasualties = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined) return;
    for (;;) {
        const side = pending.side;
        const power = casualtySidePower(pending, side);
        if (pending.hits[side] <= 0) {
            nextNavalCasualtySide(G, ctx);
            return;
        }
        if (!casualtySideHasShips(G, pending, side)) {
            // Nothing else can satisfy the hits: Spain's Armada must absorb
            // what it can (round the last odd hit up); other sides ignore it.
            if (power === "spain" && G.armada?.location === pending.location) {
                pending.hits[side] -= absorbArmadaHits(G, Math.min(pending.hits[side], G.armada.strength),
                    casualtySideCaptor(G, pending, side));
            }
            pending.hits[side] = 0;
            continue;
        }
        if (pending.step === "armada") {
            const choices = armadaAbsorbChoicesFor(G, pending, side);
            const seat = seatOwnerOf(G, "spain");
            if (choices.length > 1 && seat !== undefined) {
                pending.decider = "spain";
                eventsOf(ctx).setActivePlayers({value: {[seat]: "armadaAbsorbChoice"}});
                return;
            }
            const absorb = choices[choices.length - 1] ?? 0;
            if (absorb > 0) {
                pending.hits[side] -= absorbArmadaHits(G, absorb, casualtySideCaptor(G, pending, side));
            }
            pending.step = "ships";
            continue;
        }
        const choices = navalLossChoicesFor(G, pending, side);
        if (choices.length === 0) {
            pending.hits[side] = 0;
            continue;
        }
        if (choices.length === 1) {
            applyNavalLossChoice(G, choices[0]);
            continue;
        }
        const seat = seatOwnerOf(G, power);
        if (seat !== undefined) {
            pending.decider = power;
            eventsOf(ctx).setActivePlayers({value: {[seat]: "navalLossChoice"}});
            return;
        }
        applyNavalLossChoice(G, choices[0]);
    }
};

export const chooseArmadaAbsorb = (
    G: VQGame, ctx: Ctx, args: {absorb: number},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined || pending.step !== "armada" ||
        casualtySidePower(pending, pending.side) !== "spain") return INVALID_MOVE;
    const seat = seatOwnerOf(G, "spain");
    if (seat === undefined || seat !== ctx.playerID) return INVALID_MOVE;
    if (!armadaAbsorbChoicesFor(G, pending, pending.side).includes(args.absorb)) return INVALID_MOVE;
    if (args.absorb > 0) {
        pending.hits[pending.side] -= absorbArmadaHits(G, args.absorb, casualtySideCaptor(G, pending, pending.side));
    }
    pending.step = "ships";
    advanceNavalCasualties(G, ctx);
};

/** Rule 16.2 step 8: the side losing the ship picks which unit is removed. */
export const chooseNavalLoss = (
    G: VQGame, ctx: Ctx, args: {kind: NavalKind},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined || pending.step !== "ships") return INVALID_MOVE;
    const power = casualtySidePower(pending, pending.side);
    const seat = seatOwnerOf(G, power);
    if (seat === undefined || seat !== ctx.playerID) return INVALID_MOVE;
    const choice = navalLossChoicesFor(G, pending, pending.side).find((entry) => entry.kind === args.kind);
    if (choice === undefined) return INVALID_MOVE;
    applyNavalLossChoice(G, choice);
    advanceNavalCasualties(G, ctx);
};

/** Rule 16.2 steps 8-10: post-casualty bookkeeping, leaders and retreat. */
function finishNavalCombat(G: VQGame, ctx: Ctx): void {
    const pending = G.pendingNavalCasualties;
    if (pending === undefined) return;
    delete G.pendingNavalCasualties;
    const {location, attacker, enemy, continuation, aDice, dDice, winner, before} = pending;
    // Rule 16.1: "No naval unit may participate in a Naval Move if it was part
    // of a stack of naval units that lost a naval combat earlier in the
    // impulse."  Kept separate from `lostBattleImpulse` (rule 13.1), which
    // only bars land movement.
    const navalLosers = winner === "attacker" ? [enemy] : [attacker];
    if (G.lostNavalCombatImpulse?.impulse !== G.impulse) G.lostNavalCombatImpulse = {impulse: G.impulse, owners: []};
    for (const owner of navalLosers) {
        if (!G.lostNavalCombatImpulse.owners.includes(owner)) G.lostNavalCombatImpulse.owners.push(owner);
    }
    let attackerLeft = presentAt(G, location, [attacker]);
    let defenderLeft = presentAt(G, location, [enemy]);
    if (attackerLeft === 0 && defenderLeft === 0) {
        const keeper = aDice > dDice ? attacker : enemy;
        // Keep the strongest type that side actually fielded, in the printed
        // casualty order (corsairs are the weakest Ottoman ship).
        const had = keeper === attacker ? before.attacker : before.enemy;
        const kind: keyof typeof had = had.galleon > 0 ? "galleon" :
            had.racebuilt > 0 ? "racebuilt" : had.galley > 0 ? "galley" : "corsair";
        const target = navalAt(G, location)[keeper] ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
        target[kind] += 1;
        navalAt(G, location)[keeper] = target;
        // The survivor is not a rebuild, so it must not also block construction.
        restoreRetainedNavalUnit(G, keeper, kind);
        if (keeper === attacker) attackerLeft = 1; else defenderLeft = 1;
        pushLog(G, `Both naval forces are eliminated; ${controllerLabel(keeper)} retains 1 ${kind === "racebuilt" ? "race-built galleon" : kind}.`);
    }
    // Rule 16.2 step 10: naval leaders on a side that was completely
    // eliminated are placed on the next turn of the Turn Track.
    const strandedLeaders = (owner: Controller, left: number): void => {
        if (left > 0) return;
        if (owner === "spain" && G.armada?.location === location) return;
        const list: string[] = isSeaZone(location)
            ? G.seaZones[location as keyof VQGame["seaZones"]].leaders
            : G.spaces[location].leaders;
        for (const id of [...list]) {
            const def = LEADER_BY_ID[id];
            if (def === undefined || def.power !== owner || !isNavalKind(def)) continue;
            list.splice(list.indexOf(id), 1);
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
            pushLog(G, `${leaderName(id)} is placed on the Turn Track after his fleet is destroyed.`);
        }
    };
    strandedLeaders(attacker, attackerLeft);
    strandedLeaders(enemy, defenderLeft);
    if (!isSeaZone(location)) {
        if (attackerLeft > 0) retreatNavalOrChoose(G, ctx, location, [attacker], true, continuation);
        return;
    }
    if (winner === "defender") {
        if (attackerLeft > 0) retreatNavalOrChoose(G, ctx, location, [attacker], false, continuation);
        return;
    }
    if (defenderLeft > 0) retreatNavalOrChoose(G, ctx, location, [enemy], false, continuation);
    if (G.navalDiceBonus !== undefined &&
        (G.navalDiceBonus.power === attacker || G.navalDiceBonus.power === enemy)) delete G.navalDiceBonus;
}

/** Resolve one naval battle against a chosen enemy. */
export const resolveNavalCombatEnemy = (
    G: VQGame, ctx: Ctx, location: string, attacker: Power, enemy: Controller,
    continuation?: NonNullable<VQGame["pendingNavalRetreat"]>["continuation"],
    declaredCards?: Partial<Record<Controller, string[]>>,
    preRoll?: {aRolls: number[]; dRolls: number[]; aDice: number; dDice: number},
): void => {
    if (presentAt(G, location, [attacker]) === 0) return;
    if (presentAt(G, location, [enemy]) === 0) return;
    // #11 Dragut Falls may be played when Dragut actually fights in a battle.
    if (leadersAt(G, location).includes("dragut") &&
        [attacker, enemy].includes(leaderPower(G, "dragut") ?? "independent" as never)) {
        G.dragutFought = true;
    }
    const port = !isSeaZone(location);
    let aDice: number;
    let dDice: number;
    let aRolls: number[];
    let dRolls: number[];
    if (preRoll !== undefined) {
        ({aRolls, dRolls, aDice, dDice} = preRoll);
        recordBattle(ctx, "navalBattle", attacker, enemy);
    } else {
        aDice = navalCombatDice(G, location, [attacker], false);
        dDice = navalCombatDice(G, location, [enemy], true);
        if (declaredCards === undefined && traceOf(ctx) !== undefined && ctx.events?.setActivePlayers !== undefined) {
            const responders = [attacker, enemy].filter((side) =>
                seatOwnerOf(G, side) !== undefined && navalCombatCardChoices(G, side).length > 0);
            if (responders.length > 0) {
                G.pendingNavalCards = {location, attacker, enemy, continuation, remaining: responders, cards: {}};
                advanceNavalCombatCards(G, ctx);
                return;
            }
        }
        recordBattle(ctx, "navalBattle", attacker, enemy);
        // Formal (automatic) naval battles play held Combat cards for the sides,
        // matching the campaign assault convention.  #9 is worth 4 dice against a
        // port fleet or the Armada; #40 is worth 4 for England.
        // A minor has no cards of its own, so its allied major declares them
        // (rule 24.3) while the card still applies to the minor's side.
        const consume = (side: Controller, cardId: string): boolean => {
            if (declaredCards !== undefined) return declaredCards[side]?.includes(cardId) ?? false;
            const holder = seatedMajor(G, side);
            if (holder === undefined || !G.powers[holder].cards.includes(cardId)) return false;
            removeCardFromHand(G, holder, cardId);
            discardCard(G, holder, cardId, true);
            pushLog(G, `${powerLabel(holder)} plays ${cardById(cardId).name} for the naval battle.`);
            return true;
        };
        const fireShipsDice = (opponent: Controller): number =>
            port || (opponent === "spain" && G.armada?.location === location) ? 4 : 2;
        if (consume(attacker, "vq-009")) aDice += fireShipsDice(enemy);
        if (consume(attacker, "vq-040")) aDice += attacker === "england" ? 4 : 2;
        if (consume(enemy, "vq-009")) dDice += fireShipsDice(attacker);
        if (consume(enemy, "vq-040")) dDice += enemy === "england" ? 4 : 2;
        aRolls = roll(ctx, aDice);
        dRolls = roll(ctx, dDice);
        // #14 Beacon Fires grants its extra dice "in this naval battle" only, so
        // they are spent once both sides have rolled, whatever the outcome;
        // keeping them after a lost battle handed that power two bonus dice in
        // its next fight.  (They stay in place until the roll so a resumed
        // card-declaration window recomputes the same dice.)
        if (G.navalDiceBonus !== undefined &&
            (G.navalDiceBonus.power === attacker || G.navalDiceBonus.power === enemy)) {
            delete G.navalDiceBonus;
        }
        // Rule 16.2 step 6: a participating power may declare #12 Venetian
        // Galleasses after both sides have rolled.
        if (isSeaZone(location) && MEDITERRANEAN.has(location) &&
            traceOf(ctx) !== undefined && ctx.events?.setActivePlayers !== undefined) {
            const responders = [attacker, enemy].filter((side) =>
                seatOwnerOf(G, side) !== undefined && navalAfterRollCardChoices(G, side, location).length > 0);
            if (responders.length > 0) {
                G.pendingNavalAfterRoll = {
                    location, attacker, enemy, continuation,
                    aRolls: [...aRolls], dRolls: [...dRolls], aDice, dDice,
                    remaining: responders, cards: {},
                };
                advanceNavalAfterRollCards(G, ctx);
                return;
            }
        }
        // #12 Venetian Galleasses is a post-roll response in a Mediterranean sea
        // battle.  A participating power holding it plays it automatically and
        // adds 3 dice (5 while it controls participating Venetian galleys).
        if (isSeaZone(location) && MEDITERRANEAN.has(location)) {
            const naval = navalAt(G, location);
            const venetianGalleys = (naval.venice?.galley ?? 0) > 0;
            const galleassDice = (side: Controller): number => {
                const holder = seatedMajor(G, side);
                return venetianGalleys && holder !== undefined &&
                    G.powers[holder].alliedMinors.includes("venice") ? 5 : 3;
            };
            if (consume(attacker, "vq-012")) {
                const extra = roll(ctx, galleassDice(attacker));
                aRolls.push(...extra);
                aDice += extra.length;
            }
            if (consume(enemy, "vq-012")) {
                const extra = roll(ctx, galleassDice(enemy));
                dRolls.push(...extra);
                dDice += extra.length;
            }
        }
    }
    const aHits = hits(aRolls);
    const dHits = hits(dRolls);
    G.lastRolls = `Naval battle at ${SPACE_BY_ID[location]?.name ?? location}: ${aHits} hits (${aDice} dice) vs ${controllerLabel(enemy)} ${dHits} hits (${dDice} dice)`;
    pushLog(G, G.lastRolls);
    const winner: "attacker" | "defender" = aHits > dHits ? "attacker" : "defender";
    // Rule 16.2 step 8: when both sides are wiped out, the side that rolled
    // more dice keeps "1 unit" — a unit of a type that side actually had, not
    // a galley unconditionally.  Snapshot the stacks before casualties.
    const snapshot = (owner: Controller): {galley: number; galleon: number; racebuilt: number; corsair: number} => {
        const stack = navalAt(G, location)[owner];
        return {...{galley: 0, galleon: 0, racebuilt: 0, corsair: 0}, ...(stack ?? {})};
    };
    const before = {attacker: snapshot(attacker), enemy: snapshot(enemy)};
    // Rule 16.2 step 8 applies the race-built "5" discount before the side
    // chooses which ships go; keep that adjusted count for the choices while
    // retaining the raw hits for "declare winner".
    const adjusted = {
        attacker: hitsAfterRacebuilt(G, location, [attacker], dHits, dRolls),
        defender: hitsAfterRacebuilt(G, location, [enemy], aHits, aRolls),
    };
    const pending: NavalCasualties = {
        location, attacker, enemy, continuation, aHits, dHits, aRolls, dRolls, aDice, dDice, winner, before,
        hits: adjusted, side: "attacker", step: "ships",
    };
    pending.step = armadaStepFor(G, pending, "attacker");
    const hasChoice = (side: NavalCasualties["side"]): boolean => {
        if (pending.hits[side] <= 0) return false;
        if (seatOwnerOf(G, casualtySidePower(pending, side)) === undefined) return false;
        if (!casualtySideHasShips(G, pending, side)) return false;
        const step = armadaStepFor(G, pending, side);
        if (step === "armada" && armadaAbsorbChoicesFor(G, pending, side).length > 1) return true;
        return navalLossChoicesFor(G, pending, side).length > 1;
    };
    G.pendingNavalCasualties = pending;
    if (traceOf(ctx) !== undefined && ctx.events?.setActivePlayers !== undefined &&
        (hasChoice("attacker") || hasChoice("defender"))) {
        advanceNavalCasualties(G, ctx);
        return;
    }
    applyNavalCombatLosses(G, location, [enemy], aHits, winner === "attacker", aRolls, attacker);
    // A minor has no prison of its own, so any captured Spanish leader goes to
    // the seat that fought for it (rule 24.3).
    applyNavalCombatLosses(G, location, [attacker], dHits, winner === "defender", dRolls, seatedMajor(G, enemy));
    finishNavalCombat(G, ctx);
};

/**
 * Combat cards declared before naval dice.  A minor side plays the Combat
 * cards of its allied major (rule 24.3), so the hand is looked up on the
 * seated major rather than on `G.powers[controller]` (which only exists for
 * the six major powers).
 */
export const navalCombatCardChoices = (G: VQGame, side: Controller): string[] => {
    const holder = seatedMajor(G, side);
    return holder === undefined ? [] : ["vq-009", "vq-040"].filter((id) => G.powers[holder].cards.includes(id));
};

/** Combat cards declared after both sides roll in a Mediterranean naval battle. */
export const navalAfterRollCardChoices = (G: VQGame, side: Controller, location: string): string[] => {
    const holder = seatedMajor(G, side);
    return isSeaZone(location) && MEDITERRANEAN.has(location) && holder !== undefined &&
        G.powers[holder].cards.includes("vq-012") ? ["vq-012"] : [];
};

export const advanceNavalCombatCards = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingNavalCards;
    if (pending === undefined) return false;
    while (pending.remaining.length > 0) {
        const power = pending.remaining[0];
        if (seatOwnerOf(G, power) === undefined || navalCombatCardChoices(G, power).length === 0) {
            pending.remaining.shift();
            continue;
        }
        pending.responder = power;
        eventsOf(ctx).setActivePlayers({value: {[seatOwnerOf(G, power)!]: "navalCardsChoice"}});
        return true;
    }
    delete G.pendingNavalCards;
    return false;
};

export const chooseNavalCombatCard = (
    G: VQGame, ctx: Ctx, args: {choice: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalCards;
    if (pending === undefined || pending.responder === undefined) return INVALID_MOVE;
    const power = pending.responder;
    if (seatOwnerOf(G, power) === undefined || seatOwnerOf(G, power) !== ctx.playerID) return INVALID_MOVE;
    if (args.choice !== "done") {
        if (!navalCombatCardChoices(G, power).includes(args.choice)) return INVALID_MOVE;
        const holder = seatedMajor(G, power)!;
        removeCardFromHand(G, holder, args.choice);
        discardCard(G, holder, args.choice, true);
        pending.cards[power] ??= [];
        pending.cards[power]!.push(args.choice);
        pushLog(G, `${powerLabel(holder)} plays ${cardById(args.choice).name} for the naval battle.`);
        return;
    }
    const snapshot = {...pending, cards: {...pending.cards}};
    pending.remaining.shift();
    delete pending.responder;
    eventsOf(ctx).endStage();
    if (advanceNavalCombatCards(G, ctx)) return;
    resolveNavalCombatEnemy(G, ctx, snapshot.location, snapshot.attacker, snapshot.enemy,
        snapshot.continuation, snapshot.cards);
};

export const advanceNavalAfterRollCards = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingNavalAfterRoll;
    if (pending === undefined) return false;
    while (pending.remaining.length > 0) {
        const power = pending.remaining[0];
        if (seatOwnerOf(G, power) === undefined ||
            navalAfterRollCardChoices(G, power, pending.location).length === 0) {
            pending.remaining.shift();
            continue;
        }
        pending.responder = power;
        eventsOf(ctx).setActivePlayers({value: {[seatOwnerOf(G, power)!]: "navalAfterRollChoice"}});
        return true;
    }
    delete G.pendingNavalAfterRoll;
    return false;
};

export const chooseNavalAfterRollCard = (
    G: VQGame, ctx: Ctx, args: {choice: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingNavalAfterRoll;
    if (pending === undefined || pending.responder === undefined) return INVALID_MOVE;
    const power = pending.responder;
    if (seatOwnerOf(G, power) === undefined || seatOwnerOf(G, power) !== ctx.playerID) return INVALID_MOVE;
    if (args.choice !== "done") {
        if (!navalAfterRollCardChoices(G, power, pending.location).includes(args.choice)) return INVALID_MOVE;
        const holder = seatedMajor(G, power)!;
        removeCardFromHand(G, holder, args.choice);
        discardCard(G, holder, args.choice, true);
        pending.cards[power] ??= [];
        pending.cards[power]!.push(args.choice);
        pushLog(G, `${powerLabel(holder)} plays ${cardById(args.choice).name} for the naval battle.`);
        const naval = navalAt(G, pending.location);
        const venetianGalleys = (naval.venice?.galley ?? 0) > 0;
        const galleassDice = venetianGalleys && G.powers[holder].alliedMinors.includes("venice") ? 5 : 3;
        const extra = roll(ctx, galleassDice);
        if (power === pending.attacker) {
            pending.aRolls.push(...extra);
            pending.aDice += extra.length;
        } else {
            pending.dRolls.push(...extra);
            pending.dDice += extra.length;
        }
        pushLog(G, `Venetian Galleasses add ${extra.length} dice to the ${power === pending.attacker ? "attacker" : "defender"}.`);
        return;
    }
    const snapshot = {...pending, aRolls: [...pending.aRolls], dRolls: [...pending.dRolls]};
    pending.remaining.shift();
    delete pending.responder;
    eventsOf(ctx).endStage();
    if (advanceNavalAfterRollCards(G, ctx)) return;
    resolveNavalCombatEnemy(G, ctx, snapshot.location, snapshot.attacker, snapshot.enemy,
        snapshot.continuation, undefined,
        {aRolls: snapshot.aRolls, dRolls: snapshot.dRolls, aDice: snapshot.aDice, dDice: snapshot.dDice});
};


/** Resolve all naval combats in impulse order (used where no interactive order is needed). */
export const resolveNavalCombat = (G: VQGame, ctx: Ctx, location: string, attacker: Power, intercepted = false, avoidDone = false): void => {
    if (!intercepted && !avoidDone) {
        attemptNavalAvoidBattle(G, ctx, attacker, location);
        if (G.pendingNavalAvoid !== undefined) return;
    }
    for (const enemy of navalEnemies(G, location, attacker)) {
        if (presentAt(G, location, [attacker]) === 0) break;
        resolveNavalCombatEnemy(G, ctx, location, attacker, enemy,
            {kind: "combat", attacker, intercepted});
        if (G.pendingNavalRetreat !== undefined) return;
        if (!isSeaZone(location)) break;
        if (presentAt(G, location, [attacker]) === 0) break;
    }
    if (G.pendingNavalRetreat !== undefined) return;
    offerDragutFalls(G, ctx);
};
