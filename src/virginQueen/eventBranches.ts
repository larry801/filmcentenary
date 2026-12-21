import {controllerName, isPower, MinorPower, minorName, Power, powerName, POWERS, spaceHomes, VQGame} from "./constant/general";
import {cardById, cardName} from "./constant/cards";
import {LEADER_BY_ID, leaderIsArmy, leaderName} from "./constant/leaders";
import {MINOR_DIPLOMACY} from "./data/minorDiplomacy";
import {WORLD_SETTLEMENTS} from "./data/world";
import {KEY_SPACES, SPACE_BY_ID, SPACES, spaceName} from "./mapData";
import {isActivatedMajor, ownerOf} from "./ownership";
import {patronById, seaCaptainById, seaCaptainName, patronName} from "./scenario";
import {capitalSpacesFor, isFortifiedSpace, landNeighbors, losableHandCards, minorAvailable, ownersWithLand, rebellionTargets, retrievableFromDiscard, totalLand} from "./util";
import {ottomanReiterStacks} from "./reiters";
import {dutchConversionModes, unionArrasEligibleTargets} from "./unionArras";
import {assassinationTargets, espionageAvailable, informantCutTargets, walsinghamRemovalOptions} from "./espionage";
import {canPlayHolyLeague} from "./holyLeague";
import {recruitmentOptions} from "./cardEvents";
import {eventTargetOptions} from "./eventTargets";
import i18n from "../constant/i18n";

type VQLocale = "en" | "zh_CN";

const locale = (): VQLocale => (i18n.getLocaleName() === "en" ? "en" : "zh_CN");
/** Per-card branch wording is kept next to the rules metadata; both locales ship together. */
const text = (zh: string, en: string): string => (locale() === "en" ? en : zh);

export interface EventBranchOptionValue {
    value: string;
    label: string;
}

export interface EventBranchParam {
    id: string;
    label: string;
    /** Optional parameters offer a blank "automatic" entry. */
    optional?: boolean;
    /** Dependent parameters receive the values already chosen for this branch. */
    options: (values: Record<string, string>) => EventBranchOptionValue[];
}

export interface EventBranch {
    id: string;
    label: string;
    hint?: string;
    params: EventBranchParam[];
    /** Builds the `playCard.target` grammar, or undefined for a no-target branch. */
    target: (values: Record<string, string>) => string | undefined;
}

export interface EventBranchChoice {
    mode: "single" | "two";
    maxSelections: number;
    branches: EventBranch[];
    /** Preferred initial selection; falls back to the first available branch. */
    defaultIds?: string[];
}

const branch = (
    id: string,
    label: string,
    target: (values: Record<string, string>) => string | undefined,
    params: EventBranchParam[] = [],
    hint?: string,
): EventBranch => ({id, label, target, params, hint});

const param = (
    id: string,
    label: string,
    options: (values: Record<string, string>) => EventBranchOptionValue[],
    optional = false,
): EventBranchParam => ({id, label, options, optional});

const powerOptions = (powers: Power[]): EventBranchOptionValue[] =>
    powers.map((power) => ({value: power, label: powerName(power, locale())}));

const spaceOptions = (ids: string[]): EventBranchOptionValue[] =>
    ids.map((id) => ({value: id, label: SPACE_BY_ID[id] !== undefined ? spaceName(id, locale()) : id}));

const cardOptions = (ids: string[]): EventBranchOptionValue[] =>
    ids.map((id) => ({value: id, label: cardName(id, locale())}));

const patronOptions = (G: VQGame, ids: string[]): EventBranchOptionValue[] =>
    ids.map((id) => {
        const patron = patronById(G, id);
        return {value: id, label: patronName(patron === undefined ? undefined : {nameEn: patron.name, nameZh: patron.nameZh}, locale())};
    });

const captainOptions = (ids: string[]): EventBranchOptionValue[] =>
    ids.map((id) => ({value: id, label: seaCaptainName(seaCaptainById(id), locale())}));

const leaderOptions = (G: VQGame, ids: string[]): EventBranchOptionValue[] =>
    ids.map((id) => ({value: id, label: LEADER_BY_ID[id] !== undefined ? leaderName(id, locale()) : id}));

const playerPowers = (G: VQGame, except?: Power): Power[] =>
    POWERS.filter((power) => power !== except && ownerOf(G, power) !== undefined);

const otherPowers = (power: Power): Power[] => POWERS.filter((candidate) => candidate !== power);

/** Powers that may be targeted by an espionage event. */
const espionagePowers = (G: VQGame, power: Power): Power[] =>
    playerPowers(G, power).filter((target) => !isActivatedMajor(G, target));

const blackQueenInFrance = (id: string): boolean => SPACE_BY_ID[id]?.area === "france" ||
    (SPACE_BY_ID[id] !== undefined && spaceHomes(SPACE_BY_ID[id]).includes("france"));

const blackQueenOperativePowers = (G: VQGame, power: Power): Power[] => {
    const powers = new Set<Power>();
    for (const leader of Object.values(G.leaders)) {
        if (leader.id === "guise" || !leaderIsArmy(leader.id) || !blackQueenInFrance(leader.location) ||
            !G.spaces[leader.location]?.leaders.includes(leader.id)) continue;
        const leaderPower = LEADER_BY_ID[leader.id]?.power;
        if (leaderPower !== undefined && leaderPower !== power) powers.add(leaderPower);
    }
    return POWERS.filter((candidate) => powers.has(candidate) && ownerOf(G, candidate) !== undefined &&
        !isActivatedMajor(G, candidate) &&
        !G.informants.some((info) => info.owner === power && info.target === candidate));
};

const blackQueenLeaders = (G: VQGame, power: Power): string[] => {
    const valid = new Set(assassinationTargets(G, power));
    return Object.values(G.leaders).filter((leader) => {
        const def = LEADER_BY_ID[leader.id];
        return leader.id !== "guise" && valid.has(leader.id) && leaderIsArmy(leader.id) && def !== undefined &&
            def.power !== power && blackQueenInFrance(leader.location) &&
            G.spaces[leader.location]?.leaders.includes(leader.id);
    }).map((leader) => leader.id);
};

const blackQueenHasAvailableOperative = (G: VQGame, power: Power): boolean => {
    const own = G.informants.filter((info) => info.owner === power);
    return own.length < 2 || own.some((info) => !info.neutralized);
};

const blackQueenAgentTargets = (G: VQGame, power: Power): Power[] => POWERS.filter((candidate) =>
    candidate !== power && ownerOf(G, candidate) !== undefined && !isActivatedMajor(G, candidate) &&
    !G.informants.some((info) => info.owner === power && info.target === candidate));

const blackQueenPlantTargets = (G: VQGame, power: Power): Power[] => POWERS.filter((candidate) =>
    candidate !== power && ownerOf(G, candidate) !== undefined && !isActivatedMajor(G, candidate) &&
    !G.informants.some((info) => info.owner === power && info.target === candidate));

const blackQueenAssassinationTargets = (G: VQGame, power: Power): string[] => assassinationTargets(G, power);

const walsinghamRemovalChoices = (G: VQGame): EventBranchOptionValue[] =>
    walsinghamRemovalOptions(G).map((option) => {
        if (option.id.startsWith("informant:")) {
            const owner = option.id.slice("informant:".length);
            return {value: option.id, label: `${text("移除密探", "Remove operative")}: ${isPower(owner) ? powerName(owner, locale()) : owner}`};
        }
        if (option.id.startsWith("jesuit:")) {
            const id = option.id.slice("jesuit:".length);
            return {value: option.id, label: `${text("移除耶稣会士", "Remove Jesuit")}: ${SPACE_BY_ID[id] !== undefined ? spaceName(id, locale()) : id}`};
        }
        return {value: option.id, label: option.label};
    });

const nonHomeCards = (G: VQGame, power: Power): string[] =>
    losableHandCards(G, power);

const nonMandatoryCards = (G: VQGame, power: Power): string[] =>
    G.powers[power].cards.filter((id) => cardById(id).officialKind !== "mandatory");

const scotlandSpaces = (): string[] => SPACES.filter((space) => space.area === "scotland").map((space) => space.id);

const frenchBetrothal = (G: VQGame): boolean => G.betrothals.some((betrothal) => {
    const male = G.royals.find((royal) => royal.id === betrothal.male);
    const female = G.royals.find((royal) => royal.id === betrothal.female);
    return male?.power === "france" || female?.power === "france";
});

const borderPower = (G: VQGame, power: Power): boolean =>
    ["york", "carlisle", "berwick"].some((id) => G.spaces[id]?.control === power) ||
    SPACES.some((space) => space.area === "scotland" && G.spaces[space.id].control === power);

const papalAlly = (G: VQGame): Power | undefined =>
    POWERS.find((power) => G.powers[power].alliedMinors.includes("papacy") && ownerOf(G, power) !== undefined);

const availablePatrons = (G: VQGame, power: Power): string[] =>
    G.patronsAvailable.filter((id) => {
        const patron = patronById(G, id);
        return patron !== undefined && (patron.region === "italy" || patron.region === "hre") && patron.rating !== null &&
            !POWERS.some((candidate) => G.powers[candidate].patrons.includes(id)) &&
            !G.patronizedThisTurn.includes(`${power}:${patron.kind}`);
    });

const armadaPorts = (G: VQGame, power: Power): string[] =>
    ["seville", "corunna", "lisbon"].filter((id) =>
        G.spaces[id].control === power && !G.spaces[id].unrest && G.spaces[id].siege === undefined);

const portugalHomeSpaces = (G: VQGame): string[] =>
    SPACES.filter((space) => spaceHomes(space).includes("portugal") && G.spaces[space.id].control === "portugal" &&
        G.spaces[space.id].siege === undefined).map((space) => space.id);

const frenchHomeSpaces = (G: VQGame): string[] =>
    SPACES.filter((space) => space.id !== "paris" && G.spaces[space.id].control === "france").map((space) => space.id);

const informantCutLabel = (value: string): string => {
    const [enemy, from] = value.slice("cut:".length).split(">");
    if (from === undefined) return text(`剪除 ${powerName(enemy as Power, "zh_CN")} 的密探`, `Cut ${powerName(enemy as Power, "en")}'s informant`);
    return text(`剪除 ${powerName(enemy as Power, "zh_CN")} 的密探（调回 ${powerName(from as Power, "zh_CN")} 的密探）`,
        `Cut ${powerName(enemy as Power, "en")}'s informant (move the one on ${powerName(from as Power, "en")})`);
};

/**
 * Per-card branch metadata for Event/Home cards whose printed text offers a
 * choice. Cards without an entry keep the legacy free-text target field.
 */
export const eventBranchChoice = (G: VQGame, cardId: string, power: Power, numPlayers: number): EventBranchChoice | undefined => {
    const def = cardById(cardId);
    if (def.officialNumber === undefined) return undefined;
    let branches: EventBranch[] = [];
    let mode: EventBranchChoice["mode"] = "single";

    switch (cardId) {
        case "vq-013": {
            // Ottoman: "eliminate any 2 mercenaries on the map (not necessarily
            // of the same power)".  The two picks name stacks; one stack may
            // also take both.  A non-Ottoman Reiters card places mercenaries
            // and keeps its target list in `eventTargets.ts`.
            if (power === "ottoman") {
                const stacks = ottomanReiterStacks(G);
                const labels = (): EventBranchOptionValue[] => stacks.map((stack) =>
                    ({value: `${stack.space}:${stack.owner}`,
                        label: `${spaceName(stack.space, locale())}${i18n.chain.vq.punct.openParen}${controllerName(stack.owner, locale())}${i18n.chain.vq.punct.comma}${i18n.chain.vq.board.merc} ${stack.merc}${i18n.chain.vq.punct.closeParen}`}));
                if (stacks.length > 0) {
                    // Default takes both mercenaries from the first stack ("any 2
                    // mercenaries"); when a second stack exists the player may
                    // split the losses one and one.
                    const secondParam = stacks.length > 1
                        ? [param("second", text("第 2 支雇佣兵（留空则从第 1 支再取 1）", "Second mercenary (blank takes both from the first)"),
                            (values) => labels().filter((entry) => entry.value !== values.first), true)]
                        : [];
                    branches.push(branch("loss", text("消灭任意 2 支雇佣兵", "Eliminate any 2 mercenaries"),
                        (values) => [values.first, values.second].filter((id) => id !== undefined && id !== "").join("|"),
                        [param("first", text("第 1 支雇佣兵", "First mercenary"), labels), ...secondParam]));
                }
            }
            break;
        }
        case "vq-001": {
            if (recruitmentOptions(G).length > 0) {
                branches.push(branch("recruit", text("招募 4 个单位", "Recruit 4 units"), () => "recruit",
                    [], text("选择后在事件面板中逐个放置单位。", "Place the units one by one in the event panel.")));
            }
            if (G.scenario !== "tutorial" && [5, 6].includes(numPlayers) && !G.suezDone) {
                branches.push(branch("suez", text("苏伊士运河检定", "Attempt the Suez Canal"), () => "suez"));
            }
            break;
        }
        case "vq-005": {
            const ally = papalAlly(G);
            if (ally !== undefined) {
                // Scenario Book p. 5, Tutorial special rule 5: only the fourth
                // benefit (recover Holy League) or no benefit is available.
                if (G.scenario !== "tutorial") {
                    if (!G.elizabethExcommunicated) {
                        branches.push(branch("excommunicate", text("开除伊丽莎白教籍", "Excommunicate Elizabeth I"), () => "excommunicate"));
                    }
                    branches.push(branch("france", text("法兰西 7 次传播", "7 Catholic attempts in France"), () => "france"));
                    branches.push(branch("netherlands", text("尼德兰 7 次传播", "7 Catholic attempts in the Netherlands"), () => "netherlands"));
                    // Printed text: "choose 1 artist or scientist from Italy".
                    const patrons = availablePatrons(G, ally).filter((id) => patronById(G, id)?.region === "italy");
                    if (patrons.length > 0) {
                        branches.push(branch("patron", text("赞助意大利艺术家或科学家", "Sponsor an Italian patron"),
                            (values) => `patron:${values.patron}`, [param("patron", text("赞助人", "Patron"), () => patronOptions(G, patrons))]));
                    }
                }
                if (G.discard.includes("vq-024") && canPlayHolyLeague(G, ally)) {
                    branches.push(branch("holyLeague", text("找回并执行神圣同盟", "Recover and play Holy League"), () => "holyLeague"));
                }
            }
            branches.push(branch("skip", text("不执行任何效果", "Do nothing"), () => "skip"));
            break;
        }
        case "vq-019": {
            const targets = POWERS.filter((candidate) => candidate !== power && ownerOf(G, candidate) !== undefined &&
                Object.values(G.powers[candidate].influence).some((amount) => (amount ?? 0) > 0));
            if (targets.length > 0) {
                const minors = Object.keys(MINOR_DIPLOMACY) as MinorPower[];
                const greedyFor = (target: Power): Record<string, number> => {
                    const result: Record<string, number> = {};
                    let remaining = 5;
                    const ranked = minors.slice().sort((a, b) =>
                        (G.powers[target].influence[b] ?? 0) - (G.powers[target].influence[a] ?? 0) ||
                        minors.indexOf(a) - minors.indexOf(b));
                    for (const minor of minors) result[minor] = 0;
                    for (const minor of ranked) {
                        const take = Math.min(remaining, G.powers[target].influence[minor] ?? 0);
                        result[minor] = take;
                        remaining -= take;
                    }
                    return result;
                };
                const amountParams: EventBranchParam[] = minors.map((minor, index) => param(`remove_${minor}`,
                    text(`${minorName(minor, "zh_CN")} 移除点数`, `${minorName(minor, "en")} points to remove`),
                    (values) => {
                        const target = isPower(values.power) ? values.power : targets[0];
                        const available = G.powers[target].influence[minor] ?? 0;
                        const spent = minors.slice(0, index)
                            .reduce((total, earlier) => total + Number(values[`remove_${earlier}`] ?? 0), 0);
                        const max = Math.min(available, Math.max(0, 5 - spent));
                        const auto = Math.min(max, greedyFor(target)[minor] ?? 0);
                        const options: EventBranchOptionValue[] = [];
                        for (let amount = 0; amount <= max; amount += 1) {
                            options.push({value: String(amount), label: String(amount)});
                        }
                        // Keep the old automatic removal as the first option so the
                        // default still removes the highest tracks until the player
                        // deliberately overrides a field.
                        return options.sort((a, b) =>
                            (Number(b.value) === auto ? 1 : 0) - (Number(a.value) === auto ? 1 : 0) ||
                            Number(b.value) - Number(a.value));
                    }));
                branches.push(branch("resolve", text("选择要移除的影响力", "Choose the influence to remove"),
                    (values) => {
                        const target = isPower(values.power) ? values.power : targets[0];
                        return [target, ...minors.map((minor) => `${minor}=${values[`remove_${minor}`] ?? "0"}`)].join(":");
                    }, [
                        param("power", text("受影响的主要势力", "Affected major power"), () => powerOptions(targets)),
                        ...amountParams,
                    ]));
            }
            break;
        }
        case "vq-020": {
            const minors = Object.keys(MINOR_DIPLOMACY) as MinorPower[];
            const eligible = minors.filter((minor) =>
                MINOR_DIPLOMACY[minor].eligible.includes(power) && minorAvailable(G, minor));
            const resolvable = minors.filter((minor) =>
                minorAvailable(G, minor) && !G.minorDiplomacyResolved.includes(minor));
            if (eligible.length > 0 && resolvable.length > 0) {
                const allocations: string[] = [];
                const walk = (index: number, remaining: number, parts: string[]): void => {
                    if (index === eligible.length) {
                        if (remaining === 0) allocations.push(parts.join(":"));
                        return;
                    }
                    const minor = eligible[index];
                    const cap = Math.max(0, 9 - (G.powers[power].influence[minor] ?? 0));
                    for (let amount = 0; amount <= Math.min(remaining, cap); amount += 1) {
                        walk(index + 1, remaining - amount, amount > 0 ? [...parts, `${minor}:${amount}`] : parts);
                    }
                };
                walk(0, 3, []);
                const preferred = eligible.find((minor) => resolvable.includes(minor)) ?? eligible[0];
                const preferredRaw = `${preferred}:3`;
                const orderedAllocations = allocations.slice().sort((a, b) =>
                    (a === preferredRaw ? 0 : 1) - (b === preferredRaw ? 0 : 1));
                const allocationLabel = (value: string): string => {
                    const tokens = value.split(":");
                    const parts: string[] = [];
                    for (let index = 0; index + 1 < tokens.length; index += 2) {
                        parts.push(`${minorName(tokens[index] as MinorPower, locale())} +${tokens[index + 1]}`);
                    }
                    return parts.join(i18n.chain.vq.punct.comma);
                };
                const resolveOrder = [preferred, ...resolvable.filter((minor) => minor !== preferred)];
                branches.push(branch("resolve", text("分配 3 点影响力并选择评议对象", "Distribute 3 influence and choose the status check"),
                    (values) => `${values.allocation}|resolve:${values.resolve}`,
                    [
                        param("allocation", text("影响力分配", "Influence allocation"), () =>
                            orderedAllocations.map((value) => ({value, label: allocationLabel(value)}))),
                        param("resolve", text("进行外交评议的势力", "Power to resolve"), () =>
                            resolveOrder.map((minor) => ({value: minor, label: minorName(minor, locale())}))),
                    ]));
            }
            break;
        }
        case "vq-021": {
            const spaces = SPACES.filter((space) => G.spaces[space.id].control === power &&
                G.spaces[space.id].siege === undefined && !G.spaces[space.id].unrest).map((space) => space.id);
            if (spaces.length > 0) {
                const placeParam = (index: number): EventBranchParam => param(`space${index}`,
                    text(`第 ${index} 支正规军`, `Regular #${index}`), () => spaceOptions(spaces));
                branches.push(branch("place", text("选择 3 支正规军的部署地区", "Choose where the 3 regulars deploy"),
                    (values) => [values.space1, values.space2, values.space3]
                        .filter((id): id is string => id !== undefined && id !== "").join(":"),
                    [placeParam(1), placeParam(2), placeParam(3)],
                    text("每项放置一支正规军，可重复选择同一地区。", "Each choice places one regular; the same space may be chosen more than once.")));
            }
            break;
        }
        case "vq-022": {
            branches.push(branch("draw", text("抽 2 张牌（下年 -1）", "Draw 2 (one fewer next year)"), () => "draw"));
            if (power !== "hre") {
                const captains = G.powers[power].seaCaptains.filter((id) => G.worldCaptains[id] === undefined);
                if (captains.length > 0) {
                    branches.push(branch("colonist", text("组建殖民远征并 +3 CP", "Launch a colonist expedition and gain 3 CP"),
                        (values) => values.captain, [param("captain", text("航海家", "Sea captain"), () => captainOptions(captains))]));
                }
            }
            break;
        }
        case "vq-030": {
            const discardTargets = playerPowers(G, power).filter((target) => nonHomeCards(G, target).length > 0);
            if (discardTargets.length > 0) {
                branches.push(branch("discard", text("随机弃置目标一张手牌", "Discard a random card from the target"),
                    (values) => values.power, [param("power", text("目标势力", "Target power"), () => powerOptions(discardTargets))]));
            }
            const skipTargets = playerPowers(G, power);
            if (skipTargets.length > 0) {
                branches.push(branch("skip", text("跳过目标的下一个行动轮", "Skip the target's next action round"),
                    (values) => `${values.power}:skip`, [param("power", text("目标势力", "Target power"), () => powerOptions(skipTargets))]));
            }
            const returnTargets = playerPowers(G, power).filter((target) =>
                Object.values(G.leaders).some((leader) => leader.id !== "guise" && LEADER_BY_ID[leader.id]?.power === target &&
                    leaderIsArmy(leader.id) && leader.location !== "pool" && leader.location !== "dead" && G.spaces[leader.location] !== undefined));
            if (returnTargets.length > 0) {
                branches.push(branch("return", text("跳过行动轮并归还将领", "Skip the action round and return a commander"),
                    (values) => `${values.power}:return${values.leader === undefined || values.leader === "" ? "" : `:${values.leader}`}${values.city === undefined || values.city === "" ? "" : `${values.leader === undefined || values.leader === "" ? ":" : ""}:${values.city}`}`, [
                        param("power", text("目标势力", "Target power"), () => powerOptions(returnTargets)),
                        param("leader", text("归还将领（可选）", "Commander to return (optional)"), (values) => {
                            const target = values.power as Power | undefined;
                            if (target === undefined) return [];
                            return leaderOptions(G, Object.values(G.leaders)
                                .filter((leader) => leader.id !== "guise" && LEADER_BY_ID[leader.id]?.power === target &&
                                    leaderIsArmy(leader.id) && leader.location !== "pool" &&
                                    leader.location !== "dead" && G.spaces[leader.location] !== undefined)
                                .map((leader) => leader.id));
                        }, true),
                        param("city", text("归还城市（可选）", "Return city (optional)"), (values) => {
                            const target = values.power as Power | undefined;
                            if (target === undefined) return [];
                            const ids = [...new Set([
                                ...capitalSpacesFor(G, target),
                                ...SPACES.filter((space) => spaceHomes(space).includes(target) && isFortifiedSpace(G, space.id)).map((space) => space.id),
                            ])];
                            return ids.map((id) => ({value: id, label: spaceName(id, locale())}));
                        }, true),
                    ]));
            }
            break;
        }
        case "vq-032": {
            branches.push(branch("convert", text("法兰西与尼德兰各 7 次传播", "7 attempts in France and the Netherlands"), () => "convert"));
            const targets = rebellionTargets(G);
            if (targets.length > 0) {
                branches.push(branch("rebel", text("单区 7CP 煽动叛乱", "One 7 CP rebellion"),
                    (values) => `rebel:${values.space}`, [param("space", text("地区", "Space"), () => spaceOptions(targets))]));
            }
            if (targets.length > 1) {
                branches.push(branch("double", text("两区 4+3CP 煽动叛乱", "Two rebellions at 4 + 3 CP"), (values) => `double:${values.first}:${values.second}`, [
                    param("first", text("第一地区（4CP）", "First space (4 CP)"), () => spaceOptions(targets)),
                    param("second", text("第二地区（3CP）", "Second space (3 CP)"), (values) =>
                        spaceOptions(targets.filter((id) => id !== values.first))),
                ]));
            }
            break;
        }
        case "vq-033": {
            // The drawer sees the card before it leaves the hand; the engine checks
            // the hand after removal, so the printed "3 or fewer including this card"
            // is 4 before removal.
            const conversionAvailable = (G.powers.france.wars.includes("protestant") || G.powers.protestant.wars.includes("france")) &&
                G.powers.france.cards.length <= 3;
            if (conversionAvailable) {
                branches.push(branch("convert", text("掷骰转化法国", "Roll to convert France"), () => "convert"));
            }
            if (frenchBetrothal(G)) {
                branches.push(branch("festivity", text("婚宴 +2 并抽牌", "Wedding Festivities +2 and draw"), () => "festivity"));
                if (G.discard.includes("vq-053") && !(G.playedThisTurn?.france ?? []).includes("vq-053")) {
                    branches.push(branch("retrieve", text("婚宴 +2 并取回大旅行", "Wedding Festivities +2 and recover Grand Tour"), (values) => {
                        if (values.mode !== "play") return "retrieve";
                        return values.eventTarget === undefined || values.eventTarget === ""
                            ? "retrieve:play" : `retrieve:play:${values.eventTarget}`;
                    }, [
                        param("mode", text("处理方式", "Resolution"), () => [
                            {value: "keep", label: text("保留在手中", "Keep in hand")},
                            {value: "play", label: text("立即打出", "Play immediately")},
                        ]),
                        param("eventTarget", text("大旅行的事件目标", "Grand Tour event target"), (values) =>
                            values.mode === "play"
                                ? eventTargetOptions(G, "vq-053", power).map((option) => ({value: option.value, label: option.label}))
                                : []),
                    ]));
                }
            }
            break;
        }
        case "vq-035": {
            const patrons = availablePatrons(G, "hre");
            const hrePatrons = patrons.filter((id) => patronById(G, id)?.region === "hre");
            const italianPatrons = patrons.filter((id) => patronById(G, id)?.region === "italy");
            if (hrePatrons.length > 0) {
                branches.push(branch("sponsorHre", text("随机选择 HRE 赞助人", "Randomly select an HRE patron"), () => undefined));
            }
            if (italianPatrons.length > 0) {
                branches.push(branch("sponsorItaly", text("指定意大利赞助人", "Designate an Italian patron"),
                    (values) => values.patron, [param("patron", text("赞助人", "Patron"), () => patronOptions(G, italianPatrons))]));
            }
            const giveTargets = playerPowers(G, "hre");
            if (giveTargets.length > 0) {
                branches.push(branch("give", text("抽 2 张并把一张牌交给其他势力", "Draw 2 and give a card to another power"),
                    (values) => `${values.power}${values.card === undefined || values.card === "" ? "" : `:${values.card}`}`, [
                        param("power", text("接收势力", "Receiving power"), () => powerOptions(giveTargets)),
                        param("card", text("交出的牌（可选）", "Card to give (optional)"), () => cardOptions(nonMandatoryCards(G, "hre").filter((id) => id !== cardId && cardById(id).kind !== "home")), true),
                    ]));
            }
            break;
        }
        case "vq-036": {
            // FAQ: once Elizabeth I has died, the Virgin Queen cannot be
            // played as an event at all.
            if (!G.royals.some((royal) => royal.id === "elizabeth" && royal.alive)) break;
            // Rule 6.2: no Mandatory Events, and no card this power already
            // played this turn, may be retrieved from the discard pile (the
            // engine also allows a canceled card back, Card FAQ #36).
            const discardCards = G.discard.filter((id) => retrievableFromDiscard(G, power, id));
            if (discardCards.length > 0) {
                branches.push(branch("retrieve", text("取回弃牌堆一张牌", "Recover a card from the discard pile"),
                    (values) => {
                        if (values.card === undefined || values.card === "") return "retrieve";
                        const base = `retrieve:${values.card}`;
                        if (values.mode !== "play") return base;
                        // Pass the retrieved card's own event target when it has
                        // one, so target-required events can resolve immediately.
                        return values.eventTarget === undefined || values.eventTarget === ""
                            ? `${base}:play` : `${base}:play:${values.eventTarget}`;
                    }, [
                        param("card", text("取回的牌", "Card to recover"), () => cardOptions(discardCards)),
                        // Rule 6.1: only Event, Response and Combat cards are
                        // playable as an event.  Mandatory Events cannot be
                        // retrieved at all; Command cards (Home cards are
                        // excluded above) have no event side, so offering
                        // "play immediately" for them only produces a
                        // rejected move.  (Legacy Command ids appear in old
                        // saves; official cards never have this kind.)
                        param("mode", text("处理方式", "Resolution"), (values) => {
                            const playableAsEvent = values.card !== undefined && values.card !== "" &&
                                cardById(values.card).kind !== "command";
                            return [
                                {value: "keep", label: text("保留在手中", "Keep in hand")},
                                ...(playableAsEvent
                                    ? [{value: "play", label: text("立即打出", "Play immediately")}]
                                    : []),
                            ];
                        }),
                        param("eventTarget", text("取回牌的事件目标", "Event target of the recovered card"), (values) =>
                            values.mode === "play" && values.card !== undefined && values.card !== ""
                                ? eventTargetOptions(G, values.card, power).map((option) => ({value: option.value, label: option.label}))
                                : []),
                    ]));
            }
            if (G.betrothals.some((betrothal) => betrothal.female === "elizabeth")) {
                branches.push(branch("jilt", text("解除伊丽莎白的婚约", "Jilt Elizabeth's suitor"), () => "jilt"));
            }
            break;
        }
        case "vq-041": {
            const stealTargets = playerPowers(G, power).filter((target) =>
                borderPower(G, power) && borderPower(G, target) && nonHomeCards(G, target).length > 0);
            if (stealTargets.length > 0) {
                branches.push(branch("steal", text("从边境势力随机抽一张牌", "Take a random card from a border power"),
                    (values) => values.power, [param("power", text("目标势力", "Target power"), () => powerOptions(stealTargets))]));
            }
            if (power === "england" || power === "france" || power === "protestant") {
                branches.push(branch("influence", text("苏格兰 +4 影响力", "+4 influence in Scotland"), () => "influence"));
            }
            break;
        }
        case "vq-050": {
            const eligible = SPACES.filter((space) => space.area === "netherlands" &&
                G.spaces[space.id].control === "protestant" && !KEY_SPACES.includes(space.id) &&
                totalLand(G, space.id, ownersWithLand(G, space.id)) === 0).map((space) => space.id);
            const chosen = (values: Record<string, string>): string[] =>
                [values.space1, values.space2, values.space3]
                    .filter((id): id is string => id !== undefined && id !== "");
            const pickParam = (index: number): EventBranchParam => param(`space${index}`,
                text(`夺取地区 ${index}（可留空）`, `Space ${index} to take (optional)`),
                (values) => spaceOptions(eligible.filter((id) => !chosen(values).includes(id))), true);
            branches.push(branch("take", text("选择至多 3 个要夺取的地区", "Choose up to 3 spaces to take"),
                (values) => {
                    const picks = chosen(values);
                    return picks.length > 0 ? picks.join(":") : "none";
                }, [pickParam(1), pickParam(2), pickParam(3)],
                text("所有选择留空即放弃夺取。", "Leave all blank to take no space.")));
            branches.push(branch("skip", text("放弃夺取任何地区", "Take no spaces"), () => "none"));
            break;
        }
        case "vq-052": {
            const englishCatholic = SPACES.filter((space) => space.area === "england" &&
                G.spaces[space.id].religion === "catholic").map((space) => space.id);
            const convertible = Math.max(0, Math.min(2, englishCatholic.length - 1));
            const areaNames: Record<string, string> = {
                france: text("法兰西", "France"),
                netherlands: text("尼德兰", "Netherlands"),
                scotland: text("苏格兰", "Scotland"),
            };
            const areaIds = ["france", "netherlands", "scotland"];
            const spaceParams: EventBranchParam[] = [];
            for (let index = 1; index <= convertible; index += 1) {
                spaceParams.push(param(`space${index}`, text(`英格兰转化地区 ${index}`, `English space ${index}`),
                    (values) => spaceOptions(englishCatholic.filter((id) =>
                        ![1, 2].some((earlier) => earlier < index && values[`space${earlier}`] === id)))));
            }
            const areaParams: EventBranchParam[] = [];
            for (let index = 1; index <= 3; index += 1) {
                areaParams.push(param(`area${index}`, text(`传播新教地区 ${index}（可留空）`, `Protestant area ${index} (optional)`),
                    (values) => areaIds
                        .filter((area) => ![1, 2, 3].some((earlier) =>
                            earlier < index && values[`area${earlier}`] === area))
                        .map((area) => ({value: area, label: areaNames[area]})),
                    true));
            }
            branches.push(branch("resolve", text("选择英格兰转化目标与传播地区", "Choose English targets and attempt areas"),
                (values) => {
                    const spaces = [values.space1, values.space2]
                        .filter((id): id is string => id !== undefined && id !== "");
                    const areas = [values.area1, values.area2, values.area3]
                        .filter((id): id is string => id !== undefined && id !== "");
                    return [...spaces, ...areas].join(":");
                }, [...spaceParams, ...areaParams],
                text("英格兰的目标地区必须落实；传播地区留空表示三区都可作为目标。",
                    "English targets are required; leave the area fields blank to allow all three areas.")));
            break;
        }
        case "vq-053": {
            mode = "two";
            const wars = G.powers.france.wars.filter((target) => isPower(target));
            if (wars.length > 0) {
                branches.push(branch("peace", text("与一个主要势力停战", "Make peace with a major power"),
                    (values) => `peace:${values.power}`, [param("power", text("停战势力", "Power"), () => powerOptions(wars))]));
            }
            if (G.discard.includes("vq-063")) {
                branches.push(branch("retrieve", text("取回诺查丹玛斯", "Recover Nostradamus"), () => "retrieve"));
            }
            const eligibleCards = nonMandatoryCards(G, "france").filter((id) => id !== cardId && cardById(id).kind !== "home");
            if (eligibleCards.length > 0 || G.powers.france.treasures.length > 0) {
                branches.push(branch("give", text("给另一势力一张牌或宝藏", "Give a card or treasure to another power"),
                    (values) => `give:${values.power}${values.card === undefined || values.card === "" ? "" : `:${values.card}`}`, [
                        param("power", text("接收势力", "Receiving power"), () => powerOptions(playerPowers(G, "france"))),
                        param("card", text("交出的牌（可选）", "Card to give (optional)"), () => cardOptions(eligibleCards), true),
                    ]));
            }
            branches.push(branch("move", text("巴黎 +1 正规军并发兵", "Add a regular in Paris and move the stack"),
                (values) => `move:${values.space}`, [param("space", text("目的地", "Destination"), () => spaceOptions(frenchHomeSpaces(G)))]));
            break;
        }
        case "vq-056": {
            branches.push(branch("convert", text("法兰西/尼德兰/苏格兰 6 次传播", "6 Catholic attempts in France, the Netherlands and Scotland"), () => "convert"));
            const pending = [...new Set(G.pendingPatronage.map((entry) => entry.patronId))];
            if (pending.length > 0) {
                branches.push(branch("cancel", text("取消一个赞助人的工作进度", "Cancel a patron's work"),
                    (values) => values.patron, [param("patron", text("赞助人", "Patron"), () => patronOptions(G, pending))]));
            }
            break;
        }
        case "vq-059": {
            if (power === "england") {
                branches.push(branch("cp", text("获得 5CP 用于海军行动", "Gain 5 CP for naval actions"), () => "cp"));
                if (SPACES.some((space) => spaceHomes(space).includes("england") && space.ports !== undefined &&
                    (G.spaces[space.id].naval.england?.galleon ?? 0) > 0)) {
                    branches.push(branch("upgrade", text("升级本土港口大帆船", "Upgrade home-port galleons"), () => "upgrade"));
                }
            }
            const cuts = informantCutTargets(G, power);
            if (cuts.length > 0) {
                branches.push(branch("cut", text("剪除敌方密探并派遣密探", "Cut an enemy informant and plant one"),
                    (values) => values.cut, [param("cut", text("目标", "Target"), () => cuts.map((value) => ({value, label: informantCutLabel(value)})))]));
            }
            break;
        }
        case "vq-060": {
            const scotland = scotlandSpaces();
            if (scotland.length > 0) {
                branches.push(branch("convert", text("转化苏格兰（保留一个地区）", "Convert Scotland (spare one space)"),
                    (values) => values.space, [param("space", text("保留地区", "Spared space"), () => spaceOptions(scotland))]));
            }
            if (power === "england" || power === "protestant") {
                branches.push(branch("influence", text("苏格兰 +4 影响力", "+4 influence in Scotland"), () => "influence"));
            }
            break;
        }
        case "vq-061": {
            branches.push(branch("florida", text("处理佛罗里达殖民地", "Resolve the Florida colony"), () => undefined));
            branches.push(branch("escort", text("增加珍宝舰队护航", "Add a Treasure Fleet escort"), () => "escort"));
            const settlements = WORLD_SETTLEMENTS.filter((settlement) => G.worldControls[settlement.id] === "spain" &&
                G.worldFortresses?.[settlement.id] === undefined);
            if (settlements.length > 0) {
                branches.push(branch("fortress", text("建造要塞并增加巡逻队", "Build a fortress and add a patrol"),
                    (values) => `fortress:${values.settlement}`, [param("settlement", text("定居点", "Settlement"), () =>
                        settlements.map((settlement) => ({value: settlement.id, label: locale() === "en" ? settlement.nameEn : settlement.nameZh})))]));
            }
            break;
        }
        case "vq-065": {
            // Printed text: "Have the England player choose one of the
            // following for you to perform."  The choice belongs to England,
            // so the card drawer gets a single branch and England's seat picks
            // the effect in its own window (`pendingPuritans`).
            branches.push(branch("england", text("由英格兰选择执行方式", "England chooses the effect"), () => undefined));
            break;
        }
        case "vq-067": {
            branches.push(branch("regulars", text("优先移除正规军", "Remove regulars first"), () => "regulars"));
            branches.push(branch("mercs", text("优先用 2 个雇佣兵代替 1 个正规军", "Use 2 mercenaries per regular first"), () => "mercs"));
            break;
        }
        case "vq-071": {
            const targets = playerPowers(G, power).filter((target) => nonHomeCards(G, target).length > 0);
            if (targets.length > 0) {
                const options = () => powerOptions(targets);
                branches.push(branch("take", text("随机抽一张牌并保留", "Take a random card"), (values) => values.power,
                    [param("power", text("目标势力", "Target power"), options)]));
                branches.push(branch("discard", text("检视手牌并弃置一张", "Inspect the hand and discard a card"), (values) => `${values.power}:discard`,
                    [param("power", text("目标势力", "Target power"), options)]));
            }
            break;
        }
        case "vq-079": {
            // Printed text: "Convert any 3 Netherlands spaces to Protestant."
            // The converter chooses which spaces; the last Catholic space in
            // the area may never be flipped (rule 18.1).
            const netherlands = SPACES.filter((space) => space.area === "netherlands");
            const catholics = netherlands.filter((space) => G.spaces[space.id].religion === "catholic").length;
            const limit = Math.max(0, Math.min(3, catholics - 1));
            const eligible = netherlands.filter((space) => G.spaces[space.id].religion !== "protestant").map((space) => space.id);
            const count = Math.min(limit, eligible.length);
            if (count > 0) {
                const chosen = (values: Record<string, string>): string[] =>
                    [values.space1, values.space2, values.space3].filter((id): id is string => id !== undefined && id !== "");
                const pickParam = (index: number): EventBranchParam => param(`space${index}`,
                    text(`转为新教的地区 ${index}`, `Space ${index} to convert to Protestant`),
                    (values) => spaceOptions(eligible.filter((id) => !chosen(values).includes(id))));
                branches.push(branch("convert", text("选择要转为新教的尼德兰地区", "Choose Netherlands spaces to convert to Protestant"),
                    (values) => chosen(values).slice(0, count).join(":"),
                    Array.from({length: count}, (_, index) => pickParam(index + 1))));
            }
            break;
        }
        case "vq-080": {
            const operativePowers = blackQueenOperativePowers(G, power);
            const leaders = blackQueenLeaders(G, power);
            const canAssassinate = !G.assassinationUsed.includes(power) && G.pendingEspionage === undefined &&
                espionageAvailable(G) && blackQueenHasAvailableOperative(G, power);
            if (canAssassinate && leaders.length > 0 && operativePowers.length > 0) {
                branches.push(branch("assassinate", text("派遣密探并刺杀法国境内陆军将领", "Send an operative and assassinate an army leader in France"),
                    (values) => values.operative !== undefined && values.operative !== ""
                        ? `assassinate:${values.operative}:${values.leader}` : `assassinate:${values.leader}`, [
                        param("operative", text("接收密探的势力", "Power receiving the operative"),
                            () => powerOptions(operativePowers)),
                        param("leader", text("目标将领", "Target leader"), () => leaderOptions(G, leaders)),
                    ]));
            }
            const hasOperative = blackQueenHasAvailableOperative(G, power);
            if (hasOperative) {
                const agentTargets = blackQueenAgentTargets(G, power);
                // "Send 2 operatives": both destinations are picked by the
                // player.  Rule 19.2 forbids a second Informant on a power that
                // already has one, so the two must differ and the card needs
                // two legal destinations at all.
                if (agentTargets.length >= 2) {
                    const secondTargets = (values: Record<string, string>): Power[] =>
                        agentTargets.filter((target) => target !== values.first);
                    branches.push(branch("agents", text("派遣 2 个密探并抽一张牌", "Send 2 operatives and draw a card"),
                        (values) => values.first !== undefined && values.first !== ""
                            ? `agents:${values.first}${values.second !== undefined && values.second !== "" ? `:${values.second}` : ""}`
                            : "agents", [
                            param("first", text("第 1 个目标势力", "First target power"), () => powerOptions(agentTargets)),
                            param("second", text("第 2 个目标势力", "Second target power"),
                                (values) => powerOptions(secondTargets(values))),
                        ]));
                }
            }
            if (espionageAvailable(G) && G.pendingEspionage === undefined) {
                const espionageTargets = espionagePowers(G, power);
                if (espionageTargets.length > 0) {
                    branches.push(branch("spy", text("进行获取情报行动并抽一张牌", "Conduct Gain Intelligence and draw a card"),
                        (values) => `spy:${values.power}`, [param("power", text("目标势力", "Target power"), () => powerOptions(espionageTargets))]));
                }
                const plantTargets = hasOperative ? blackQueenPlantTargets(G, power) : [];
                if (plantTargets.length > 0) {
                    branches.push(branch("plant", text("进行放置密探行动并抽一张牌", "Conduct Plant Operative and draw a card"),
                        (values) => `plant:${values.power}`, [param("power", text("目标势力", "Target power"), () => powerOptions(plantTargets))]));
                }
                const assassinationTargets = canAssassinate ? blackQueenAssassinationTargets(G, power) : [];
                if (assassinationTargets.length > 0) {
                    branches.push(branch("assassinate3", text("进行 3CP 刺杀行动并抽一张牌", "Conduct a 3 CP assassination and draw a card"),
                        (values) => `espionage:assassinate:${values.leader}`, [
                            param("leader", text("目标将领", "Target leader"), () => leaderOptions(G, assassinationTargets)),
                        ]));
                }
            }
            const inspectTargets = espionagePowers(G, power);
            if (inspectTargets.length > 0) {
                branches.push(branch("inspect", text("检视手牌后选择随机取牌或抽 2 张", "Inspect the hand then choose take or draw 2"),
                    (values) => `inspect:${values.power}`, [param("power", text("目标势力", "Target power"), () => powerOptions(inspectTargets))]));
            }
            break;
        }
        case "vq-081": {
            if (espionageAvailable(G)) {
                branches.push(branch("offensive", text("沃尔辛厄姆转为攻势", "Set Walsingham to offensive"), () => "offensive"));
                branches.push(branch("defensive", text("沃尔辛厄姆转为守势", "Set Walsingham to defensive"), () => "defensive"));
            }
            const removalOptions = walsinghamRemovalChoices(G);
            if (removalOptions.length > 0) {
                branches.push(branch("neutralize", text("移除英格兰势力板上的人员，然后可选择获取情报", "Remove an operative and optionally gain intelligence"),
                    (values) => values.operative !== undefined && values.operative !== "" ? `remove:${values.operative}` : undefined, [
                        param("operative", text("移除目标", "Target to remove"), () => removalOptions),
                    ]));
            }
            break;
        }
        case "vq-091": {
            const targets = espionagePowers(G, power);
            if (targets.length > 0) {
                branches.push(branch("place", text("放置/移动密码表", "Place or move the Cipher Key"),
                    (values) => values.power, [param("power", text("目标势力", "Target power"), () => powerOptions(targets))]));
            }
            if (POWERS.some((target) => G.espionage?.cipherKeys[target] === power)) {
                branches.push(branch("remove", text("移除己方密码表", "Remove own Cipher Key"), () => "remove"));
            }
            break;
        }
        case "vq-097": {
            branches.push(branch("acceptMarker", text("新教获得 +1 抽牌标记", "Protestant gains a +1 Card marker"), () => "accept"));
            branches.push(branch("declineMarker", text("新教放弃 +1 抽牌标记", "Protestant declines the +1 Card marker"), () => "decline"));
            break;
        }
        case "vq-098": {
            const ownEligible = nonHomeCards(G, power).filter((id) => id !== cardId);
            const canExchange = power === "ottoman" && G.powers.ottoman.ruler === "muradIII" && numPlayers >= 5 &&
                ownEligible.length > 0;
            if (canExchange) {
                const targets = otherPowers(power).filter((target) => nonHomeCards(G, target).length > 0);
                if (targets.length > 0) {
                    branches.push(branch("exchange", text("与另一势力交换手牌", "Exchange a card with another power"),
                        (values) => `${values.power}${values.card === undefined || values.card === "" ? "" : `::${values.card}`}`, [
                            param("power", text("目标势力", "Target power"), () => powerOptions(targets)),
                            param("card", text("交给对方的牌（可选）", "Card to give (optional)"), () => cardOptions(ownEligible), true),
                        ]));
                }
            }
            if (MINOR_DIPLOMACY.venice.eligible.includes(power) && !G.minorDiplomacyResolved.includes("venice")) {
                branches.push(branch("venice", text("威尼斯 +2 影响力并评议", "+2 influence in Venice and resolve diplomacy"), () => "venice"));
            }
            break;
        }
        case "vq-099": {
            if (G.armada === undefined) {
                const ports = armadaPorts(G, power);
                if (ports.length > 0) {
                    branches.push(branch("deploy", text("部署无敌舰队并 +5CP", "Deploy the Armada and gain 5 CP"),
                        (values) => `deploy:${values.port}`, [param("port", text("港口", "Port"), () => spaceOptions(ports))]));
                }
            } else {
                branches.push(branch("reinforce", text("获得 7CP 用于无敌舰队", "Gain 7 CP for the Armada"), () => "reinforce"));
            }
            break;
        }
        case "vq-109": {
            const dutch = unionArrasEligibleTargets(G);
            const chosenSpaces = (values: Record<string, string>): string[] =>
                [1, 2, 3, 4, 5].map((index) => values[`space${index}`]).filter((id): id is string => id !== undefined && id !== "");
            const spaceParam = (index: number) => param(`space${index}`,
                text(`地区 ${index}（可留空自动填充）`, `Space ${index} (blank to auto-fill)`),
                (values) => spaceOptions(dutch.filter((id) => !chosenSpaces(values).includes(id) ||
                    values[`space${index}`] === id)), true);
            const modeParam = (index: number) => param(`mode${index}`,
                text(`地区 ${index} 转化方式`, `Space ${index} conversion`),
                (values) => {
                    const space = values[`space${index}`];
                    const modes = space === undefined || space === ""
                        ? ["control", "religion"] : dutchConversionModes(G, space);
                    return modes.map((mode) => ({
                        value: mode,
                        label: mode === "control"
                            ? text("转为西班牙政治控制", "Spanish political control")
                            : text("转为天主教", "Convert to Catholic"),
                    }));
                }, true);
            branches.push(branch("resolve", text("选择转化地区与瓦隆卫队", "Choose spaces and Walloon Guards"), (values) => {
                const parts: string[] = [`guards:${values.guards === undefined || values.guards === "" ? "4" : values.guards}`];
                for (const index of [1, 2, 3, 4, 5]) {
                    const space = values[`space${index}`];
                    if (space === undefined || space === "") continue;
                    const mode = values[`mode${index}`];
                    const validMode = (mode === "control" || mode === "religion") &&
                        dutchConversionModes(G, space).includes(mode);
                    parts.push(validMode ? `${space}=${mode}` : space);
                }
                if (values.dest !== undefined && values.dest !== "") parts.push(`dest=${values.dest}`);
                return parts.join(":");
            }, [
                param("guards", text("瓦隆卫队数量", "Walloon Guards"), () => [4, 3, 2, 1, 0].map((count) => ({
                    value: String(count), label: text(`至多 ${count} 支`, `Up to ${count}`),
                }))),
                spaceParam(1), modeParam(1), spaceParam(2), modeParam(2), spaceParam(3), modeParam(3),
                spaceParam(4), modeParam(4), spaceParam(5), modeParam(5),
                param("dest", text("瓦隆卫队驻扎地（可选）", "Walloon Guards destination (optional)"), (values) => {
                    const selectedControl = new Set([1, 2, 3, 4, 5].filter((index) => {
                        const space = values[`space${index}`];
                        return space !== undefined && space !== "" && values[`mode${index}`] === "control" ? true : false;
                    }).map((index) => values[`space${index}`]));
                    return spaceOptions(SPACES.filter((space) => space.area === "netherlands" &&
                        G.spaces[space.id].siege === undefined &&
                        (G.spaces[space.id].control === "spain" || selectedControl.has(space.id))).map((space) => space.id));
                }, true),
            ]));
            break;
        }
        case "vq-111": {
            const neighbours = landNeighbors("paris").map((neighbor) => neighbor.id)
                .filter((id) => id !== "paris" && G.spaces[id] !== undefined);
            const chosen = (values: Record<string, string>): string[] =>
                [values.space1, values.space2]
                    .filter((id): id is string => id !== undefined && id !== "");
            const pickParam = (index: number): EventBranchParam => param(`space${index}`,
                text(`巴黎以外的地区 ${index}（可留空）`, `Extra space ${index} (optional)`),
                (values) => spaceOptions(neighbours.filter((id) => !chosen(values).includes(id))), true);
            branches.push(branch("resolve", text("夺取巴黎及相邻地区", "Take Paris and neighbouring spaces"),
                (values) => ["paris", ...chosen(values)].join(":"),
                [pickParam(1), pickParam(2)],
                text("巴黎自动计入；最多再选择 2 个相邻地区。",
                    "Paris is included automatically; choose up to 2 adjacent spaces.")));
            break;
        }
        case "vq-112": {
            branches.push(branch("take", text("夺取巴黎", "Take control of Paris"), () => "take"));
            branches.push(branch("decline", text("放弃夺取巴黎", "Decline to take Paris"), () => "decline"));
            break;
        }
        case "vq-105": {
            const allied = G.powers[power].alliedMinors.includes("portugal");
            if (!allied && MINOR_DIPLOMACY.portugal.eligible.includes(power) && !G.minorDiplomacyResolved.includes("portugal") && minorAvailable(G, "portugal")) {
                branches.push(branch("influence", text("葡萄牙 +3 影响力并评议", "+3 influence in Portugal and resolve diplomacy"), () => "influence"));
            }
            if (allied) {
                const spaces = portugalHomeSpaces(G);
                if (spaces.length > 0) {
                    branches.push(branch("regulars", text("在葡萄牙放置 3 个正规军", "Place 3 Portuguese regulars"),
                        (values) => values.space, [param("space", text("地区", "Space"), () => spaceOptions(spaces))]));
                }
            }
            break;
        }
        default:
            break;
    }

    // Cards that only expose one engine branch still render the panel as a
    // confirmation so the player sees which printed effect will resolve.
    if (branches.length === 0) return undefined;
    const defaultIds = cardId === "vq-005" ? ["france"]
        : cardId === "vq-053" ? ["retrieve", "move"]
        : undefined;
    return {mode, maxSelections: mode === "two" ? 2 : 1, branches, defaultIds};
};

/** Keeps stored selections valid when the board state or branch list changes. */
export const effectiveBranchIds = (choice: EventBranchChoice, selected: string[]): string[] => {
    const available = new Set(choice.branches.map((entry) => entry.id));
    const kept = [...new Set(selected.filter((id) => available.has(id)))];
    const defaults = (choice.defaultIds ?? []).filter((id) => available.has(id));
    if (choice.mode === "single") return [kept[0] ?? defaults[0] ?? choice.branches[0].id];
    if (kept.length > 0) return kept.slice(0, choice.maxSelections);
    const initial = defaults.length > 0 ? [...defaults] : choice.branches.map((entry) => entry.id);
    if (initial.length < choice.maxSelections) {
        for (const entry of choice.branches) {
            if (initial.length >= choice.maxSelections) break;
            if (!initial.includes(entry.id)) initial.push(entry.id);
        }
    }
    return initial.slice(0, Math.min(choice.maxSelections, choice.branches.length));
};

/** Fills defaults for dependent parameters in declaration order. */
export const branchParamValues = (branchDef: EventBranch, stored: Record<string, string> = {}): Record<string, string> => {
    const values: Record<string, string> = {};
    for (const spec of branchDef.params) {
        const options = spec.options(values);
        const current = stored[spec.id];
        values[spec.id] = options.some((option) => option.value === current)
            ? current
            : (spec.optional ? "" : options[0]?.value ?? "");
    }
    return values;
};

/** Joins the selected branch targets with the `|` grammar used by #53. */
export const eventBranchTarget = (branches: EventBranch[], values: Record<string, Record<string, string>>): string | undefined => {
    const targets = branches
        .map((entry) => entry.target(values[entry.id] ?? {}))
        .filter((target): target is string => target !== undefined && target !== "");
    return targets.length === 0 ? undefined : targets.join("|");
};
