import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {eventsOf} from "../pluginApi";
import {deferStep, involve} from "./settlementSteps";
import {POWERS, Power, SeaZoneID, VQGame, isPower, navalCount} from "./constant/general";
import {SEA_ZONE_BY_ID, SEA_ZONES, SPACE_BY_ID, mapName} from "./mapData";
import {ownerOf} from "./ownership";
import {cardById} from "./constant/cards";
import i18n from "../constant/i18n";
import {TUTORIAL_FORTRESSES, tutorialSpaceAllowed} from "./tutorial";
import {addVp, atWar, bestPiracy, cleanupNaval, drawRandomMixedFromHand, eliminateArmada, hits, isSeaZone, leaderPower, offerDragutFalls, powerLabel, pushLog, recordNavalLoss, removeCardFromHand, roll, shuffle, takeNavalUnitsFromStack, zonePorts} from "./util";

const stacks = (G: VQGame, location: string) => isSeaZone(location) ? G.seaZones[location as SeaZoneID].naval : G.spaces[location].naval;
const adjacentLocations = (zone: SeaZoneID): string[] => [...zonePorts(zone).filter(tutorialSpaceAllowed), ...SEA_ZONE_BY_ID[zone].adjacent];
const prompt = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingPiracy!;
    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, pending.step === "losses" ? pending.power : pending.target)!]: "piracyChoice"}});
};
const finish = (G: VQGame, ctx: Ctx): void => {delete G.pendingPiracy; eventsOf(ctx).endStage(); offerDragutFalls(G, ctx);};

export const piracyOptions = (G: VQGame): {id: string; label: string}[] => {
    const pending = G.pendingPiracy;
    if (!pending) return [];
    if (pending.step === "losses") return ["galley", "galleon", "racebuilt"].filter((kind) =>
        (G.seaZones[pending.zone].naval[pending.power]?.[kind as "galley"] ?? 0) > 0).map((kind) => ({id: `loss:${kind}`, label: `${i18n.chain.vq.engine.removeOne} ${kind}`}));
    const result: {id: string; label: string; reward: string}[] = [];
    const locations = [pending.zone, ...adjacentLocations(pending.zone)];
    for (const location of locations) {
        for (const [kind, count] of Object.entries(stacks(G, location)[pending.target] ?? {})) {
            if (count > 0) result.push({id: `ship:${location}:${kind}`, label: i18n.chain.vq.engine.removeFleet.replace("{space}", mapName(location)).replace("{kind}", kind), reward: "ship"});
        }
    }
    // Rule 16.4 step 5b + 6.3: the random draw may take a card *or* a treasure,
    // depending on the mixed-hand counts.
    const hasCardOrTreasure = G.powers[pending.target].cards.some((id) => cardById(id).kind !== "home") ||
        G.powers[pending.target].treasures.length > 0;
    if (hasCardOrTreasure) result.push({id: "card", label: i18n.chain.vq.engine.allowRandomDraw, reward: "card"});
    if (G.scenario === "tutorial") {
        if (pending.power === "ottoman") {
            if ((G.tutorialEffects?.piracyVp ?? 0) < 10) result.push({id: "vp", label: i18n.chain.vq.engine.giveOttomanPiracyVp, reward: "vp"});
        } else if ((G.tutorialEffects?.piracyVp ?? 0) > 0 || result.length === 0) {
            result.push({id: "vp", label: i18n.chain.vq.engine.ottomanPiracyVpMinusOne, reward: "vp"});
        }
    } else {
        // Rule 16.4 step 5c: any active power may be awarded 1 VP for Piracy.
        result.push({id: "vp", label: i18n.chain.vq.engine.awardPiracyVp, reward: "vp"});
        // Rule 16.4 step 5d: "Downgrade the Spanish Armada by one level if
        // Spain was the piracy target and the Armada was in or adjacent to the
        // sea zone where piracy occurred."
        const armadaInRange = G.armada !== undefined && G.armada.strength > 2 &&
            (G.armada.location === pending.zone || adjacentLocations(pending.zone).includes(G.armada.location));
        if (pending.target === "spain" && armadaInRange) {
            result.push({id: "armada", label: i18n.chain.vq.engine.downgradeArmada, reward: "armada"});
        }
    }
    const minimum = Math.min(...result.map((entry) => pending.rewards[entry.reward] ?? 0));
    return result.filter((entry) => (pending.rewards[entry.reward] ?? 0) === minimum);
};

export const rollPiracy = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingPiracy!;
    const stack = G.seaZones[pending.zone].naval[pending.power];
    if (!stack || navalCount(stack) === 0 || (!atWar(G, pending.power, pending.target) && stack.corsair === 0)) {finish(G, ctx); return;}
    const ports = zonePorts(pending.zone).filter((id) => tutorialSpaceAllowed(id) && G.spaces[id].control === pending.target).length;
    const base = navalCount(stack) === 1 || ports === 1 ? 1 : 2;
    const dice = roll(ctx, base + bestPiracy(G, pending.zone, [pending.power]) + ((G.haremImpulse ?? G.tutorialEffects?.haremImpulse) === G.impulse ? 1 : 0));
    pending.remaining = hits(dice);
    pending.step = "rewards";
    G.lastRolls = `Piracy [${dice.join(",")}] = ${pending.remaining} hits`;
    pushLog(G, G.lastRolls);
    if (G.seaZones[pending.zone].leaders.includes("dragut") && G.tutorialEffects) G.tutorialEffects.dragutWindow = true;
    if (pending.remaining === 0 || !piracyOptions(G).length) finish(G, ctx);
    else prompt(G, ctx);
};

/**
 * Rule 16.4: "Each power may only initiate piracy in a given sea zone once per
 * turn ... Each sea zone can be targeted for piracy by no more than two powers
 * per turn and each power is limited to three piracy actions per turn."
 * Card-granted free actions use the same ledger as normal piracy actions.
 */
export const canConductPiracyInZone = (G: VQGame, power: Power, zone: SeaZoneID): boolean => {
    const actions = G.piracyActions?.[power] ?? 0;
    const users = G.piracyZones?.[zone] ?? [];
    if (actions >= 3 || users.includes(power) || users.length >= 2) return false;
    // Rule 16.4: Spain may not initiate piracy in a sea zone occupied by the Armada.
    if (power === "spain" && G.armada?.location === zone) return false;
    return true;
};

export const recordPiracyAction = (G: VQGame, power: Power, zone: SeaZoneID): void => {
    // Rule 16.4: one shared budget for all piracy actions, sea and ocean
    // zones alike.  `piracyActions`/`piracyZones` are the single ledger.
    G.piracyActions = {...(G.piracyActions ?? {}), [power]: (G.piracyActions?.[power] ?? 0) + 1};
    G.piracyZones = {...(G.piracyZones ?? {}), [zone]: [...(G.piracyZones?.[zone] ?? []), power]};
    G.piracyUsed ??= {};
    G.piracyUsed[power] ??= [];
    G.piracyUsed[power]!.push(zone);
};

export const startPiracy = (G: VQGame, ctx: Ctx, power: Power, target: Power, zone: SeaZoneID): void => {
    involve(ctx, power, target);
    recordPiracyAction(G, power, zone);
    // #11 Dragut Falls may be played after a piracy action involving Dragut.
    if (G.seaZones[zone].leaders.includes("dragut") && leaderPower(G, "dragut") === power) G.dragutFought = true;
    let dice = power === "ottoman" && (G.seaZones[zone].naval.ottoman?.corsair ?? 0) > 0
        ? 2 * navalCount(G.seaZones[zone].naval[target])
        : 0;
    for (const location of adjacentLocations(zone)) {
        for (const other of POWERS) {
            if (other !== target && !atWar(G, power, other)) continue;
            const stack = stacks(G, location)[other];
            if (stack) dice += stack.galley + stack.galleon + stack.racebuilt;
        }
    }
    dice += zonePorts(zone).filter((id) => {
        const space = G.spaces[id];
        if (space.unrest || space.siege || !isPower(space.control)) return false;
        if (space.control !== target && !atWar(G, power, space.control)) return false;
        // Rule 16.4 step 2: "1 die for each fortress ... (NOTE: This die is for
        // fortresses, not fortified spaces, so keys do not give you these
        // dice.)"  A fortress built during play counts like a printed one.
        return G.scenario === "tutorial" ? TUTORIAL_FORTRESSES.includes(id) :
            SPACE_BY_ID[id]?.kind === "fortress" || (space.fortress && SPACE_BY_ID[id]?.kind !== "key");
    }).length;
    // Rule 16.4 step 2: "1 die if this is piracy by the Ottoman and the
    // Knights of St. John unit is in a port adjacent to the zone where piracy
    // is occurring."  The Knights are placed as independent regulars (#27) or
    // Spanish regulars, so check any adjacent port for either.
    if (power === "ottoman" && zonePorts(zone).some((id) =>
        (G.spaces[id].land.independent?.regular ?? 0) > 0 || (G.spaces[id].land.spain?.regular ?? 0) > 0)) {
        dice += 1;
    }
    const defense = roll(ctx, dice);
    let remaining = hits(defense);
    const stack = G.seaZones[zone].naval[power]!;
    if (power === "ottoman") {
        const lost = Math.min(stack.corsair, remaining);
        if (lost > 0) {
            const chunks = takeNavalUnitsFromStack(G, zone, power, "corsair", lost);
            for (const chunk of chunks) recordNavalLoss(G, chunk.owner, "corsair", chunk.corsair, chunk.origin);
        }
        remaining -= lost;
    }
    G.pendingPiracy = {power, target, zone, step: "losses", remaining, rewards: {}};
    pushLog(G, `Piracy defense [${defense.join(",")}] = ${hits(defense)} hits.`);
    if (remaining > 0 && piracyOptions(G).length) prompt(G, ctx);
    else if (!defense.length || !deferStep(ctx, {kind: "piracyAttack", power})) rollPiracy(G, ctx);
};

export const choosePiracy = (G: VQGame, ctx: Ctx, args: {choice: string}): void | typeof INVALID_MOVE => {
    const pending = G.pendingPiracy;
    if (!pending || ctx.playerID !== ownerOf(G, pending.step === "losses" ? pending.power : pending.target) || !piracyOptions(G).some((entry) => entry.id === args.choice)) return INVALID_MOVE;
    const [action, location, kind] = args.choice.split(":");
    if (pending.step === "losses") {
        const chunks = takeNavalUnitsFromStack(G, pending.zone, pending.power, location as "galley", 1);
        for (const chunk of chunks) {
            recordNavalLoss(G, chunk.owner, location as "galley", chunk[location as "galley"], chunk.origin);
        }
        pending.remaining = Math.max(0, pending.remaining - 2);
        if ((pending.remaining === 0 || piracyOptions(G).length === 0) &&
            !deferStep(ctx, {kind: "piracyAttack", power: pending.power})) rollPiracy(G, ctx);
        return;
    }
    if (action === "ship") {
        takeNavalUnitsFromStack(G, location, pending.target, kind as "galley", 1);
        cleanupNaval(G, location, pending.target);
    }
    if (action === "card") {
        // Rule 6.3: the mixed-hand draw may hand over a treasure instead.
        const drawn = drawRandomMixedFromHand(G, ctx, pending.target);
        if (drawn?.kind === "card") {
            removeCardFromHand(G, pending.target, drawn.cardId);
            G.powers[pending.power].cards.push(drawn.cardId);
            pushLog(G, `${powerLabel(pending.power)} takes a card from the hand.`);
        } else if (drawn?.kind === "treasure") {
            G.powers[pending.power].treasures.push(drawn.value);
            pushLog(G, `${powerLabel(pending.power)} takes a treasure from the hand.`);
        }
    }
    if (action === "vp") {
        if (G.scenario === "tutorial") {
            const change = pending.power === "ottoman" ? 1 : (G.tutorialEffects!.piracyVp > 0 ? -1 : 0);
            G.tutorialEffects!.piracyVp += change;
            G.powers.ottoman.bonusVp += change;
        } else {
            addVp(G, pending.power, 1);
        }
    }
    // Rule 16.4 step 5d: downgrade the Armada one level (2 strength).
    if (action === "armada" && G.armada !== undefined) {
        const next = G.armada.strength - 2;
        if (next <= 0) {
            eliminateArmada(G);
            G.armadaReturn = G.year + 1;
            pushLog(G, "The Spanish Armada is eliminated by piracy.");
        } else {
            G.armada.strength = next as 2 | 4 | 6 | 8;
            pushLog(G, `The Spanish Armada is downgraded to strength ${next} by piracy.`);
        }
    }
    pending.rewards[action] = (pending.rewards[action] ?? 0) + 1;
    pending.remaining -= 1;
    if (pending.remaining === 0 || piracyOptions(G).length === 0) finish(G, ctx);
};
