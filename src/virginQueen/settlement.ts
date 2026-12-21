import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {Controller, isPower, LandKind, LandStack, landCount, MinorPower, MINOR_POWERS, NavalKind, NavalStack, navalCount, Power, POWERS, PROTESTANT_LAND_LIMITS, PROTESTANT_NAVAL_LIMITS, ReligionArea, SeaZoneID, SiegeState, VQGame} from "./constant/general";
import {LEADER_BY_ID} from "./constant/leaders";
import {ownerOf, playerCount} from "./ownership";
import {applyDonJohnReturn, applyMoriscoUnrestChoice, applyWinterLandReturnChoice, applyWinterNavalReturnChoice, besiegerOwners, checkVictory, defenderLandCount,
    encodeWinterNavalAllocation, isFortifiedSpace, landForceCountController, landPoolLimit, legalWinterLandReturnOptions, legalWinterLandReturnUnits,
    minorAlly, moriscoUnrestOptions, moveLeaders, navalPoolLimit, navalPoolUsed, navalReturnAllocation, parseWinterNavalAllocation, protestantLandCountByOrigin,
    protestantNavalCountByOrigin, pushLog, recordNavalLoss, restoreRetainedNavalUnit, totalLand, vpBreakdown} from "./util";
import type {SettlementStep, StepTrace} from "./settlementSteps";

export const settlementRules = {
    field: "14", assault: "15.1", navalBattle: "16.2", foreign: "23.7", military: "13.1–4 / 16.1",
    event: "6 / 11", diplomacy: "9 / 24", religion: "18", espionage: "19", piracy: "16 / 17", voyage: "16.6 / 17",
    colonies: "8.4", cleanup: "20.1–3", ports: "20.4", quarters: "20.5", alliances: "20", replacements: "20.6",
    voyages: "20.4 / 20.7", influence: "20.9", league: "20.10", marriages: "21.1", aging: "21.2–3",
    patronage: "22", scoring: "25.2", annual: "25.3", automatic: "25.1",
};
export type SettlementKind = keyof typeof settlementRules;
export type SettlementValue = string | number | boolean;
export interface NavalSplitField {
    ports: string[];
    units: Record<NavalKind, number>;
}
export interface ReviewField {
    id: string;
    before: SettlementValue;
    original: SettlementValue;
    choices?: SettlementValue[];
    min?: number;
    max?: number;
    previousSiege?: SiegeState;
    previousCaptive?: Power;
    /** Rule 20.4: this field is a naval squadron distribution among equal ports. */
    navalSplit?: NavalSplitField;
}
export interface SettlementReview {
    id: string;
    revision: number;
    kind: SettlementKind;
    rule: string;
    powers: Controller[];
    seats: string[];
    confirmed: string[];
    dice: number[];
    original: string[];
    fields: ReviewField[];
    proposal: Record<string, SettlementValue>;
    reasons: string[];
    next?: SettlementStep["kind"];
    preview?: string[];
}

const landKinds = ["regular", "merc", "cav"] as const;
const shipKinds = ["galley", "galleon", "racebuilt", "corsair"] as const;
const controllers: Controller[] = [...POWERS, ...MINOR_POWERS, "independent"];
const union = <Key extends string>(before: Partial<Record<Key, unknown>>, after: Partial<Record<Key, unknown>>) =>
    [...new Set([...Object.keys(before), ...Object.keys(after)])] as Key[];
const unique = <Value>(values: Value[]) => [...new Set(values)];
const seatFor = (state: VQGame, controller: Controller) => {
    const power = isPower(controller) ? controller : controller === "independent" ? undefined : minorAlly(state, controller);
    return power && ownerOf(state, power);
};

const standings = (state: VQGame, kind: SettlementKind): string[] => {
    const rows = POWERS.filter(power => ownerOf(state, power) !== undefined).map(power => {
        const score = vpBreakdown(state, power);
        return `${power} · ${score.keyCount} keys · ${score.baseVp} + ${score.religiousVp} + ${score.bonusVp} + ${score.fortressVp + score.cyprusVp} = ${score.total} VP`;
    });
    if (kind === "scoring") return rows;
    const result = checkVictory(state, false, kind === "annual" ? null : "action");
    return [...rows, result ? `${result.winner} · ${result.reason}` : "No victory"];
};

const winterFields = (state: VQGame, kind: SettlementKind, fields: ReviewField[], affected: Set<Controller>) => {
    if (kind === "cleanup" && state.pendingMoriscoUnrest) {
        const pending = state.pendingMoriscoUnrest;
        affected.add(pending.power);
        const options = unique([...pending.auto, ...moriscoUnrestOptions(state, pending.origin)]);
        const choices = pending.count === 1 ? options : options.flatMap((first, index) =>
            options.slice(index + 1).map(second => `${first} ${second}`));
        fields.push({id: "morisco.ottoman", before: pending.origin, original: pending.auto.join(" "), choices});
    }
    if (kind === "quarters") {
        for (const record of state.winterReturnChoices ?? []) {
            affected.add(record.power);
            const option = (to: string, stack: LandStack) => [to, stack.regular, stack.merc, stack.cav].join(" ");
            const choices = legalWinterLandReturnOptions(state, record.power, record).flatMap(to =>
                legalWinterLandReturnUnits(state, record.power, record, to).map(stack => option(to, stack)));
            const original = option(record.autoTo, record.autoMoved);
            fields.push({id: `return.${record.id}.${record.power}.${record.from}`, before: record.from, original, choices: unique([original, ...choices])});
        }
        for (const [index, loss] of (state.winterLossChoices ?? []).entries()) {
            affected.add(loss.power);
            const choices = loss.confirmOnly ? [] : landKinds.filter(unit => (state.spaces[loss.space].land[loss.power]?.[unit] ?? 0) >= loss.amount);
            fields.push({id: `loss.${index}.${loss.power}.${loss.space}.${loss.amount}`, before: "—", original: "auto", choices: ["auto", ...choices]});
        }
    }
    if (kind === "ports") {
        for (const record of state.winterNavalReturnChoices ?? []) {
            affected.add(record.power);
            fields.push({
                id: `port.${record.id}.${record.power}.${record.zone}`,
                before: record.zone,
                original: encodeWinterNavalAllocation(navalReturnAllocation(record)),
                navalSplit: {
                    ports: record.options,
                    units: {galley: record.units.galley, galleon: record.units.galleon,
                        racebuilt: record.units.racebuilt, corsair: record.units.corsair},
                },
            });
        }
        for (const loss of state.winterNavalLossChoices ?? []) {
            affected.add(loss.power);
            fields.push({id: `fleetLoss.${loss.power}.${loss.zone}`, before: loss.amount, original: "auto",
                choices: ["auto", ...shipKinds.filter(unit => loss.removed[unit] > 0)]});
        }
        if (state.pendingDonJohnReturn) {
            affected.add("spain");
            fields.push({id: "winterLeader.donJohn", before: state.pendingDonJohnReturn.zone, original: "auto",
                choices: ["auto", ...state.pendingDonJohnReturn.capitals]});
        }
    }
};

export const publicChanges = (before: VQGame, state: VQGame, kind: SettlementKind, affected: Set<Controller>): ReviewField[] => {
    const fields: ReviewField[] = [];
    const winterReturn = kind === "ports" || kind === "quarters";
    const global = kind === "scoring" || kind === "annual";
    const change = (id: string, prior: SettlementValue, value: SettlementValue, owners: Controller[],
        choices?: SettlementValue[], bounds?: [number, number], include = false) => {
        if (prior === value && !include) return;
        owners.forEach(owner => affected.add(owner));
        fields.push({id, before: prior, original: value, ...(choices && {choices}), ...(bounds && {min: bounds[0], max: bounds[1]})});
    };
    for (const [location, space] of Object.entries(state.spaces)) {
        const prev = before.spaces[location];
        if (space === prev) continue;
        const owners = unique([prev.control, space.control]);
        change(`control.${location}`, prev.control, space.control, owners, owners);
        change(`religion.${location}`, prev.religion, space.religion, owners, ["catholic", "protestant"]);
        const moriscoPlacement = kind === "cleanup" && state.pendingMoriscoUnrest?.auto.includes(location);
        change(`unrest.${location}`, prev.unrest, space.unrest, owners, moriscoPlacement ? undefined : [true, false]);
        change(`fortress.${location}`, prev.fortress, space.fortress, owners, [true, false]);
        const siege = unique([prev.siege?.by ?? "—", space.siege?.by ?? "—"]);
        change(`siege.${location}`, siege[0], space.siege?.by ?? "—", [...owners, ...siege.filter(isPower)], siege);
        if (prev.siege && siege.length > 1) fields[fields.length - 1].previousSiege = prev.siege;
        for (const owner of union<Controller>(prev.land, space.land)) {
            for (const unit of landKinds) {
                const prior = prev.land[owner]?.[unit] ?? 0;
                const value = space.land[owner]?.[unit] ?? 0;
                change(`land.${location}.${owner}.${unit}`, prior, value, [owner], undefined,
                    winterReturn || kind === "cleanup" ? undefined : [0, Math.max(prior, value)]);
            }
        }
    }
    for (const group of ["spaces", "seaZones"] as const) {
        for (const [location, space] of Object.entries(state[group])) {
            const prev = before[group][location as SeaZoneID];
            if (space === prev) continue;
            for (const owner of union<Controller>(prev.naval, space.naval)) {
                for (const unit of shipKinds) {
                    const prior = prev.naval[owner]?.[unit] ?? 0;
                    const value = space.naval[owner]?.[unit] ?? 0;
                    change(`naval.${location}.${owner}.${unit}`, prior, value, [owner], undefined, winterReturn ? undefined : [0, Math.max(prior, value)]);
                }
            }
        }
    }
    for (const id of union<string>(before.leaders, state.leaders)) {
        const prev = before.leaders[id], leader = state.leaders[id];
        if (prev === leader) continue;
        const owners = [LEADER_BY_ID[id]?.power, prev?.capturedBy, leader?.capturedBy].filter((power): power is Power => !!power);
        const origin = prev?.location ?? "—", to = leader?.location ?? "—";
        const onBoard = (location: string) => state.spaces[location] || state.seaZones[location as SeaZoneID];
        const reversible = !winterReturn && (onBoard(origin) || prev?.capturedBy) && (onBoard(to) || leader?.capturedBy);
        change(`leader.${id}`, origin, to, owners, reversible ? [origin, to] : undefined);
        if (origin !== to && prev?.capturedBy) fields[fields.length - 1].previousCaptive = prev.capturedBy;
        change(`capturedBy.${id}`, prev?.capturedBy ?? "—", leader?.capturedBy ?? "—", owners);
    }
    for (const power of POWERS) {
        const prev = before.powers[power], current = state.powers[power];
        change(`bonusVp.${power}`, prev.bonusVp, current.bonusVp, [power], undefined, [-50, 100], global && ownerOf(state, power) !== undefined);
        change(`ruler.${power}`, prev.ruler, current.ruler, [power]);
        change(`cardModifier.${power}`, prev.cardModifier, current.cardModifier, [power], undefined, [-10, 10]);
        change(`marriageCardModifier.${power}`, prev.marriageCardModifier ?? 0, current.marriageCardModifier ?? 0, [power], undefined, [-10, 10]);
        change(`jiltedCp.${power}`, prev.jiltedCp ?? 0, current.jiltedCp ?? 0, [power], undefined, [0, 10]);
        if (kind === "event" || kind === "espionage" || kind === "piracy") {
            change(`handCount.${power}`, prev.cards.length, current.cards.length, [power]);
        }
        change(`treasures.${power}`, prev.treasures.length, current.treasures.length, [power]);
        for (const target of POWERS) {
            const oldValue = before.majorInfluence?.[target]?.[power], value = state.majorInfluence?.[target]?.[power];
            change(`majorInfluence.${target}.${power}`, oldValue ?? 0, value ?? 0, [power, target], undefined, value !== undefined ? [0, 9] : undefined);
        }
        change(`ally.${power}`, before.activatedMajors?.[power]?.ally ?? "—", state.activatedMajors?.[power]?.ally ?? "—",
            [power, ...[before.activatedMajors?.[power]?.ally, state.activatedMajors?.[power]?.ally].filter((ally): ally is Power => !!ally)]);
        for (const other of POWERS.slice(POWERS.indexOf(power) + 1)) {
            const relation = (side: typeof prev) => side.wars.includes(other) ? "war" : side.allies.includes(other) ? "alliance" : "peace";
            change(`relation.${power}.${other}`, relation(prev), relation(current), [power, other], unique([relation(prev), relation(current)]));
        }
        for (const minor of MINOR_POWERS) {
            change(`influence.${power}.${minor}`, prev.influence[minor] ?? 0, current.influence[minor] ?? 0, [power, minor], undefined, [0, 9]);
            change(`war.${power}.${minor}`, prev.warsMinors.includes(minor), current.warsMinors.includes(minor), [power, minor], [true, false]);
        }
        const oldWar = before.foreignWars[power], war = state.foreignWars[power];
        change(`enemyUnits.${power}`, oldWar?.enemyUnits ?? 0, war?.enemyUnits ?? 0, [power], undefined,
            war && oldWar ? [0, Math.max(oldWar.enemyUnits, war.enemyUnits)] : undefined);
        for (const unit of landKinds) change(`foreign.${power}.${unit}`, oldWar?.units[unit] ?? 0, war?.units[unit] ?? 0, [power], undefined,
            war ? [0, Math.max(oldWar?.units[unit] ?? 0, war.units[unit])] : undefined);
    }
    for (const area of union<ReligionArea>(before.protestantOffMapConverted ?? {}, state.protestantOffMapConverted ?? {})) {
        const owner = area === "netherlands" ? "spain" : area;
        change(`offMap.${area}`, before.protestantOffMapConverted?.[area] ?? 0, state.protestantOffMapConverted?.[area] ?? 0,
            [owner, "protestant"], undefined, [0, state.protestantOffMapInitial?.[area] ?? 0]);
    }
    const armada = state.armada, oldArmada = before.armada;
    change("armada.strength", oldArmada?.strength ?? 0, armada?.strength ?? 0, ["spain"],
        armada && oldArmada ? [armada.strength, oldArmada.strength] : undefined);
    change("armada.location", oldArmada?.location ?? "—", armada?.location ?? "—", ["spain"],
        armada && oldArmada ? [armada.location, oldArmada.location] : undefined);
    for (const key of unique([...before.informants, ...state.informants].map(marker => `${marker.owner}.${marker.target}`))) {
        const [owner, target] = key.split(".") as Power[];
        const count = (board: VQGame) => board.informants.filter(marker => marker.owner === owner && marker.target === target && !marker.neutralized).length;
        change(`informants.${key}`, count(before), count(state), [owner, target]);
    }
    for (const minor of MINOR_POWERS) {
        const prev = minorAlly(before, minor) ?? "—", current = minorAlly(state, minor) ?? "—";
        change(`minor.${minor}`, prev, current, [minor, ...[prev, current].filter(isPower)], [prev, current]);
    }
    for (const marker of ["suezDone", "suezAttempts", "mercenariesForHire", "circumnavigations", "virginQueenVpAwarded", "marriages", "catholicLeagueFormed", "philippinesSpanish"] as const) {
        const prev = before[marker], value = state[marker];
        const fallback = typeof (prev ?? value) === "boolean" ? false : 0;
        change(`marker.${marker}`, prev ?? fallback, value ?? fallback, [], unique([prev ?? fallback, value ?? fallback]));
    }
    change("rebellion.spain", !!before.espionage?.catholicRebellionVictory, !!state.espionage?.catholicRebellionVictory,
        ["spain", "england"], [false, true], undefined, kind === "automatic" && !!state.espionage?.catholicRebellionVictory);
    for (const group of ["worldControls", "worldColonies", "worldFortresses"] as const) {
        for (const id of union<string>(before[group] ?? {}, state[group] ?? {})) {
            const prev = before[group]?.[id] ?? "—", value = state[group]?.[id] ?? "—";
            change(`${group}.${id}`, prev, value, [prev, value].filter(isPower), [prev, value]);
        }
    }
    for (const id of union<string>(before.worldCaptains, state.worldCaptains)) {
        const prev = before.worldCaptains[id], captain = state.worldCaptains[id];
        const owner = (prev ?? captain).power;
        change(`expedition.${id}`, prev?.location ?? "—", captain?.location ?? "—", [owner], prev && captain ? [prev.location, captain.location] : undefined);
        change(`damaged.${id}`, !!prev?.damaged, !!captain?.damaged, [owner], captain ? [true, false] : undefined);
        change(`cargo.${id}`, prev?.treasureValues?.length ?? 0, captain?.treasureValues?.length ?? 0, [owner]);
    }
    for (const royal of state.royals) {
        const prev = before.royals.find(entry => entry.id === royal.id);
        change(`eligibility.${royal.id}`, prev?.eligibility ?? 0, royal.eligibility ?? 0, [royal.power], undefined, [0, 5]);
        change(`royal.${royal.id}`, prev?.status ?? "—", royal.status ?? "—", [royal.power]);
    }
    winterFields(state, kind, fields, affected);
    return fields;
};

export const openReview = (before: VQGame, state: VQGame, ctx: Ctx, kind: SettlementKind, trace: StepTrace,
    lines: string[], forced: boolean, initiator?: Power): boolean => {
    const global = ["annual", "automatic", "scoring"].includes(kind);
    const affected = new Set(trace.involved);
    const fields = publicChanges(before, state, kind, affected);
    if (kind === "automatic") {
        for (const field of state.victoryBasis ?? []) if (!fields.some(entry => entry.id === field.id)) fields.push(field);
    }
    if (!forced && !global && !fields.length && !trace.dice.length && !lines.length) return false;
    if (initiator) affected.add(initiator);
    if (global) POWERS.forEach(power => affected.add(power));
    const powers = [...affected].filter(power => controllers.includes(power));
    const seats = Array.from({length: playerCount(state)}, (_, index) => String(index));
    const required = seats.filter(seat => global || powers.some(power => seatFor(before, power) === seat || seatFor(state, power) === seat));
    if (!required.length) required.push(ctx.playerID && seats.includes(ctx.playerID) ? ctx.playerID : seats[0]);
    const sequence = state.settlementSequence = (state.settlementSequence ?? 0) + 1;
    const id = `review-${sequence}`;
    const original = global ? [...lines, ...standings(state, kind)] : lines;
    const review: SettlementReview = {id, revision: 0, kind, rule: settlementRules[kind], powers, seats: required,
        confirmed: [], dice: trace.dice, original, fields, proposal: {}, reasons: [], next: state.settlementNext?.[0]?.kind};
    (state.settlementReviews ??= []).push(review);
    const changes = fields.map(field => `${field.id} ${field.before}→${field.original}`).join(", ");
    pushLog(state, `${id} §${review.rule} ${kind} [${trace.dice.join(", ")}] ${original.join(" / ")} ${changes}`);
    return true;
};

const toggle = <Item>(items: Item[], item: Item, enabled: boolean) =>
    enabled ? unique([...items, item]) : items.filter(entry => entry !== item);

const applyField = (state: VQGame, field: ReviewField, value: SettlementValue): boolean => {
    const [group, key, target, unit] = field.id.split(".");
    const power = key as Power, other = target as Power, owner = target as Controller, minor = target as MinorPower;
    const space = state.spaces[key];
    switch (group) {
        case "morisco": return applyMoriscoUnrestChoice(state, power, String(value).split(" "));
        case "winterLeader": return applyDonJohnReturn(state, String(value));
        case "return": {
            const [to, regular, merc, cav] = String(value).split(" ");
            return applyWinterLandReturnChoice(state, other, Number(key), to, {regular: +regular, merc: +merc, cav: +cav});
        }
        case "port": {
            const text = String(value);
            if (text.includes("=")) {
                const allocation = parseWinterNavalAllocation(text);
                return allocation !== undefined && applyWinterNavalReturnChoice(state, other, Number(key), allocation);
            }
            return applyWinterNavalReturnChoice(state, other, Number(key), text);
        }
        case "fleetLoss": {
            const loss = state.winterNavalLossChoices?.find(entry => entry.power === power && entry.zone === target);
            if (!loss || !loss.removed[value as NavalKind]) return false;
            pushLog(state, `${power} records ${loss.removed[value as NavalKind]} ${value} lost in ${target} with no winter port.`);
            break;
        }
        case "loss": {
            const loss = state.winterLossChoices?.[Number(key)];
            const stack = state.spaces[unit].land[other];
            if (!loss || !stack || loss.power !== other || loss.space !== unit || loss.confirmOnly || stack[value as "regular" | "merc" | "cav"] < loss.amount) return false;
            for (const kind of landKinds) stack[kind] += loss.removed[kind];
            stack[value as "regular" | "merc" | "cav"] -= loss.amount;
            break;
        }
        case "control":
            space.control = value as Controller;
            if (state.lastCapture?.space === key && state.lastCapture.attacker !== value) delete state.lastCapture;
            break;
        case "religion": space.religion = value as typeof space.religion; break;
        case "unrest": case "fortress": space[group] = Boolean(value); break;
        case "siege":
            if (value === "—") delete space.siege;
            else if (field.previousSiege?.by === value) space.siege = {...field.previousSiege};
            else return false;
            break;
        case "land": {
            const stack = space.land[owner] ??= {regular: 0, merc: 0, cav: 0};
            stack[unit as LandKind] = Number(value);
            if (!landCount(stack)) delete space.land[owner];
            break;
        }
        case "naval": {
            const ships = (space ?? state.seaZones[key as SeaZoneID]).naval;
            const stack = ships[owner] ??= {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
            stack[unit as NavalKind] = Number(value);
            if (!navalCount(stack)) delete ships[owner];
            break;
        }
        case "leader": {
            const leader = state.leaders[key];
            const old = state.spaces[leader.location] ?? state.seaZones[leader.location as SeaZoneID];
            if (old) old.leaders = old.leaders.filter(id => id !== key);
            else if (leader.location === "armada" && state.armada?.leaders !== undefined) {
                state.armada.leaders = state.armada.leaders.filter(id => id !== key);
                if (state.armada.leaders.length === 0) delete state.armada.leaders;
            }
            leader.location = String(value);
            if (value === "captured" && field.previousCaptive) leader.capturedBy = field.previousCaptive;
            else if (value === "armada") {
                if (state.armada === undefined) return false;
                state.armada.leaders = [...(state.armada.leaders ?? []), key];
                delete leader.capturedBy;
            }
            else {
                const destination = state.spaces[String(value)] ?? state.seaZones[value as SeaZoneID];
                if (!destination) return false;
                delete leader.capturedBy;
                destination.leaders.push(key);
            }
            break;
        }
        case "armada":
            if (!state.armada) return false;
            if (key === "strength") state.armada.strength = value as 2 | 4 | 6 | 8;
            else state.armada.location = String(value);
            break;
        case "offMap":
            if (!state.protestantOffMapConverted) return false;
            state.protestantOffMapConverted[key as ReligionArea] = Number(value);
            break;
        case "majorInfluence":
            if (!state.majorInfluence?.[power]) return false;
            state.majorInfluence[power]![other] = Number(value);
            break;
        case "bonusVp": case "cardModifier": case "marriageCardModifier": state.powers[power][group] = Number(value); break;
        case "jiltedCp": {
            const amount = Number(value);
            if (amount === 0) delete state.powers[power].jiltedCp;
            else state.powers[power].jiltedCp = amount;
            break;
        }
        case "relation":
            for (const [side, partner] of [[power, other], [other, power]]) {
                const current = state.powers[side];
                current.wars = toggle(current.wars, partner, value === "war");
                current.allies = toggle(current.allies, partner, value === "alliance");
            }
            break;
        case "war": state.powers[power].warsMinors = toggle(state.powers[power].warsMinors, minor, Boolean(value)); break;
        case "minor":
            for (const side of POWERS) state.powers[side].alliedMinors = toggle(state.powers[side].alliedMinors, key as MinorPower, side === value);
            break;
        case "influence": state.powers[power].influence[minor] = Number(value); break;
        case "foreign": state.foreignWars[power]!.units[target as LandKind] = Number(value); break;
        case "enemyUnits": state.foreignWars[power]!.enemyUnits = Number(value); break;
        case "marker": Object.assign(state, {[key]: value}); break;
        case "rebellion":
            if (!state.espionage) return false;
            state.espionage.catholicRebellionVictory = Boolean(value);
            break;
        case "worldControls": case "worldFortresses": case "worldColonies": {
            const map = state[group] ??= {};
            if (value === "—") delete map[key];
            else map[key] = value as Power;
            break;
        }
        case "expedition": state.worldCaptains[key].location = String(value); break;
        case "damaged": state.worldCaptains[key].damaged = Boolean(value); break;
        case "eligibility": {
            const royal = state.royals.find(entry => entry.id === key)!;
            royal.eligibility = Number(value);
            if (royal.status === "aged" && value) royal.status = "available";
            if (!value) royal.status = "aged";
            break;
        }
        default: return false;
    }
    return true;
};

export const applyProposal = (state: VQGame, review: SettlementReview): boolean => {
    const affected = new Set<Controller>();
    const locations = new Set<string>();
    const units = new Map<string, {before: number; original: number; next: number}>();
    for (const field of review.fields) {
        const [group, location, owner, unit] = field.id.split(".");
        const value = review.proposal[field.id] ?? field.original;
        if (group === "land" || group === "naval" || group === "foreign") {
            const key = group === "foreign" ? `land.${location}.${owner}` : `${group}.${owner}.${unit}`;
            const count = units.get(key) ?? {before: 0, original: 0, next: 0};
            count.before += Number(field.before);
            count.original += Number(field.original);
            count.next += Number(value);
            units.set(key, count);
        }
        if (value === field.original) continue;
        if (field.navalSplit === undefined &&
            (field.choices ? !field.choices.includes(value) : field.min === undefined || field.max === undefined ||
                typeof value !== "number" || !Number.isInteger(value) || value < field.min || value > field.max)) return false;
        if (!applyField(state, field, value)) return false;
        if (state.spaces[location]) locations.add(location);
        if (group === "land" || group === "naval") affected.add(owner as Controller);
        if (group === "foreign") affected.add(location as Power);
    }
    for (const [key, count] of units) {
        if (count.next > Math.max(count.before, count.original)) return false;
        const [type, owner, unit] = key.split(".");
        if (type !== "naval" || count.next === count.original) continue;
        const delta = count.original - count.next;
        if (delta > 0) recordNavalLoss(state, owner as Controller, unit as NavalKind, delta);
        for (let index = 0; index < -delta; index++) restoreRetainedNavalUnit(state, owner as Controller, unit as NavalKind);
    }
    for (const owner of affected) {
        if (owner === "protestant") {
            for (const origin of ["huguenot", "dutch"] as const) {
                if (protestantLandCountByOrigin(state, origin) > PROTESTANT_LAND_LIMITS[origin] ||
                    protestantNavalCountByOrigin(state, origin) > PROTESTANT_NAVAL_LIMITS[origin]) return false;
            }
            continue;
        }
        if (landForceCountController(state, owner) > landPoolLimit(owner) || navalPoolUsed(state, owner) > navalPoolLimit(owner)) return false;
    }
    for (const location of locations) {
        const space = state.spaces[location];
        if (space.siege && (!isFortifiedSpace(state, location) || space.control === space.siege.by ||
            totalLand(state, location, besiegerOwners(state, location)) <= defenderLandCount(state, location))) {
            if (review.proposal[`siege.${location}`]) return false;
            delete space.siege;
        }
    }
    for (const power of POWERS) {
        if (state.powers[power].alliedMinors.some(minor => state.powers[power].warsMinors.includes(minor))) return false;
    }
    return true;
};

export const activeReview = (state: VQGame, ctx: Ctx, id: string, revision: number) => {
    const review = state.settlementReviews?.[0];
    if (review && id === review.id && revision === review.revision && typeof ctx.playerID === "string" &&
        review.seats.includes(ctx.playerID) && ctx.activePlayers?.[ctx.playerID] === "settlementReview") return review;
    return undefined;
};

const revise = (state: VQGame, review: SettlementReview, seat: string, proposal: SettlementReview["proposal"], reason: string) => {
    const preview = JSON.parse(JSON.stringify(state)) as VQGame;
    if (Object.keys(proposal).length && !applyProposal(preview, {...review, proposal})) return INVALID_MOVE;
    review.revision++;
    review.confirmed = [];
    review.proposal = proposal;
    review.preview = ["annual", "automatic", "scoring"].includes(review.kind) ? standings(preview, review.kind) : undefined;
    const adjustment = Object.entries(proposal).map(([id, value]) => `${id}=${value}`).join(", ") || "reset";
    const text = `P${Number(seat) + 1} v${review.revision} ${adjustment}${reason ? ` · ${reason}` : ""}`;
    review.reasons.push(text);
    pushLog(state, `${review.id} ${text}`);
};

export const adjustSettlement = (state: VQGame, ctx: Ctx, id: string, revision: number,
    changes: SettlementReview["proposal"], reason = "") => {
    const review = activeReview(state, ctx, id, revision);
    if (!review || !changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length ||
        typeof reason !== "string" || reason.length > 240 || /[\u0000-\u001f]/.test(reason)) return INVALID_MOVE;
    const proposal = {...review.proposal};
    for (const [key, value] of Object.entries(changes)) {
        const field = review.fields.find(entry => entry.id === key);
        if (!field || (!field.choices && field.min === undefined && field.navalSplit === undefined) ||
            !["string", "number", "boolean"].includes(typeof value)) return INVALID_MOVE;
        if (value === field.original) delete proposal[key];
        else proposal[key] = value;
    }
    if (JSON.stringify(proposal) === JSON.stringify(review.proposal)) return INVALID_MOVE;
    return revise(state, review, ctx.playerID!, proposal, reason.trim());
};

export const resetSettlementAdjustment = (state: VQGame, ctx: Ctx, id: string, revision: number) => {
    const review = activeReview(state, ctx, id, revision);
    if (!review || !Object.keys(review.proposal).length) return INVALID_MOVE;
    return revise(state, review, ctx.playerID!, {}, "");
};
