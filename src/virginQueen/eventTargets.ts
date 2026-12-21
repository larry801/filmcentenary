import {Controller, controllerName, isPower, MinorPower, minorName, Power, powerName, POWERS, spaceHomes, VQGame} from "./constant/general";
import {cardById, cardName} from "./constant/cards";
import {LEADER_BY_ID, leaderName} from "./constant/leaders";
import {MINOR_DIPLOMACY} from "./data/minorDiplomacy";
import {WORLD_SETTLEMENT_BY_ID} from "./data/world";
import {KEY_SPACES, SPACES, SPACE_BY_ID, spaceName} from "./mapData";
import {ownerOf} from "./ownership";
import {patronById, seaCaptainById, seaCaptainName, patronName} from "./scenario";
import {atWar, allied, defenderLandCount, friendlyControlled, isCityRebelsTarget, isFortifiedSpace, knightsOfStJohnCanStrikeOttoman, knightsOfStJohnOnMap, landNeighbors, losableHandCards, minorAvailable, ottomanTributeTargets, ownersWithLand, ownersWithNaval, rebellionTargets, totalLand, totalNaval, veteranPilotHolder, zonePorts} from "./util";
import {inlandPortLink} from "./mapData";
import {ottomanReiterStacks} from "./reiters";
import i18n from "../constant/i18n";
import {spanishRoadLeaderTargets, spanishRoadMilanIssue} from "./spanishRoad";
import {tridentineAreaPairs} from "./religionAreas";

type VQLocale = "en" | "zh_CN";

const locale = (): VQLocale => (i18n.getLocaleName() === "en" ? "en" : "zh_CN");
const text = (zh: string, en: string): string => (locale() === "en" ? en : zh);

export interface EventTargetOption {
    /** Argument forwarded to `playCard`; "" means "use the engine's automatic choice". */
    value: string;
    label: string;
}

const autoOption = (): EventTargetOption => ({value: "", label: i18n.chain.vq.board.eventTargetAuto});
const powerOption = (power: Power): EventTargetOption => ({value: power, label: powerName(power, locale())});
const spaceOption = (id: string, suffix?: string): EventTargetOption => ({
    value: id,
    label: `${SPACE_BY_ID[id] !== undefined ? spaceName(id, locale()) : id}${suffix === undefined ? "" : suffix}`,
});
const areaOption = (area: string): EventTargetOption => ({
    value: area,
    label: ({
        england: text("英格兰", "England"),
        scotland: text("苏格兰", "Scotland"),
        netherlands: text("尼德兰", "Netherlands"),
        france: text("法兰西", "France"),
    } as Record<string, string>)[area] ?? area,
});
const captainOption = (id: string): EventTargetOption => ({value: id, label: seaCaptainName(seaCaptainById(id), locale())});
const patronOption = (G: VQGame, id: string): EventTargetOption => {
    const patron = patronById(G, id);
    return {value: id, label: patronName(patron === undefined ? undefined : {nameEn: patron.name, nameZh: patron.nameZh}, locale())};
};
const colonyOption = (id: string): EventTargetOption => {
    const def = WORLD_SETTLEMENT_BY_ID[id];
    return {value: id, label: def === undefined ? id : (locale() === "en" ? def.nameEn : def.nameZh)};
};

/**
 * Enumerable targets for event cards that do not have an effect-branch entry or
 * a dedicated selector.  The card drawer renders these as a dropdown instead of
 * the old free-text "事件目标（可选）" field, so every legal target is visible.
 *
 * An empty value is only offered when the printed effect allows resolving
 * without a target (the engine then applies its automatic choice).
 */
export const eventTargetOptions = (G: VQGame, cardId: string, power: Power): EventTargetOption[] => {
    switch (cardId) {
        case "vq-003": {
            if (spanishRoadMilanIssue(G) !== undefined) return [autoOption()];
            return [autoOption(), ...spanishRoadLeaderTargets(G)
                .map((id) => ({value: id, label: leaderName(id, locale())}))];
        }
        case "vq-013": {
            // Printed text for the Ottoman: eliminate any 2 mercenaries on the
            // map, not necessarily of the same power.  Each option names one
            // stack (`space:owner`); two options may be joined with `|`.
            if (power === "ottoman") {
                return [autoOption(), ...ottomanReiterStacks(G).map((stack) =>
                    ({value: `${stack.space}:${stack.owner}`,
                        label: `${spaceName(stack.space, locale())}${i18n.chain.vq.punct.openParen}${controllerName(stack.owner, locale())}${i18n.chain.vq.punct.comma}${i18n.chain.vq.board.merc} ${stack.merc}${i18n.chain.vq.punct.closeParen}`}))];
            }
            return [autoOption(), ...SPACES
                .filter((space) => G.spaces[space.id].control === power && G.spaces[space.id].siege === undefined &&
                    !G.spaces[space.id].unrest &&
                    ownersWithLand(G, space.id).every((owner) => !isPower(owner) || owner === power))
                .map((space) => spaceOption(space.id))];
        }
        case "vq-015":
            return Object.keys(G.worldCaptains).map(captainOption);
        case "vq-058": {
            return rebellionTargets(G).filter((id) => SPACE_BY_ID[id]?.area === "france").map((id) => spaceOption(id));
        }
        case "vq-103": {
            return SPACES.filter((space) => space.area === "netherlands" && G.spaces[space.id].control === "protestant" &&
                [...Object.keys(G.spaces[space.id].land), ...Object.keys(G.spaces[space.id].naval)]
                    .every((controller) => controller === "protestant" || !isPower(controller)) &&
                G.spaces[space.id].leaders.every((id) => {
                    const pw = LEADER_BY_ID[id]?.power;
                    return pw === undefined || pw === "protestant";
                })).map((space) => spaceOption(space.id));
        }
        case "vq-002": {
            // Spain, the HRE and Venice; Venice is a minor power with no seat,
            // so its label comes from the minor-power table.  The shared helper
            // also drops Venice once the Ottoman has blocked its track.
            return ottomanTributeTargets(G).map((target) => target !== "venice"
                ? powerOption(target)
                : {value: target, label: minorName("venice", locale())});
        }
        case "vq-018": {
            return SPACES.filter((space) => isCityRebelsTarget(G, space.id)).map((space) => spaceOption(space.id));
        }
        case "vq-019": {
            return POWERS
                .filter((target) => target !== power && ownerOf(G, target) !== undefined &&
                    Object.values(G.powers[target].influence).some((value) => (value ?? 0) > 0))
                .map(powerOption);
        }
        case "vq-020": {
            return (Object.keys(MINOR_DIPLOMACY) as MinorPower[])
                .filter((minor) => MINOR_DIPLOMACY[minor].eligible.includes(power) && minorAvailable(G, minor))
                .map((minor) => ({value: minor, label: minorName(minor, locale())}));
        }
        case "vq-025": {
            return (["ottoman", "hre", "spain"] as Power[]).map(powerOption);
        }
        case "vq-026": {
            return SPACES
                .filter((space) => G.spaces[space.id].siege !== undefined && isFortifiedSpace(G, space.id) &&
                    defenderLandCount(G, space.id) <= 3)
                .map((space) => spaceOption(space.id,
                    ` (${controllerName(G.spaces[space.id].control, locale())})`));
        }
        case "vq-027": {
            // Knights on the map: choose between the random Ottoman card and
            // the piracy-VP reduction.  Knights absent: choose the Spanish port.
            if (knightsOfStJohnOnMap(G)) {
                if (!knightsOfStJohnCanStrikeOttoman(G)) return [];
                const hasCard = losableHandCards(G, "ottoman").length > 0;
                return [
                    ...(hasCard ? [{value: "cards", label: text("从奥斯曼手中随机抽牌", "Draw a random Ottoman card")}] : []),
                    {value: "piracyVp", label: text("奥斯曼海盗 VP −1", "Reduce Ottoman piracy VP by 1")},
                ];
            }
            return [autoOption(), ...SPACES
                .filter((space) => spaceHomes(space).includes("spain") && space.ports !== undefined &&
                    G.spaces[space.id].control === "spain" && G.spaces[space.id].siege === undefined &&
                    totalLand(G, space.id, ownersWithLand(G, space.id)) === 0 && !G.spaces[space.id].fortress)
                .map((space) => spaceOption(space.id))];
        }        case "vq-031": {
            return SPACES
                .filter((space) => G.spaces[space.id].siege !== undefined)
                .map((space) => spaceOption(space.id,
                    ` (${controllerName(G.spaces[space.id].siege!.by as Controller, locale())})`));
        }
        case "vq-034": {
            const options: EventTargetOption[] = [];
            for (const ally of POWERS) {
                for (const enemy of POWERS) {
                    // Rule: the HRE intervenes in a war between two *other*
                    // major powers, so the HRE can be neither the ally nor the
                    // enemy.  Without this the drawer offered "Spain + HRE",
                    // which declared war on the HRE itself.
                    if (ally === "hre" || enemy === "hre" || ally === enemy || !atWar(G, ally, enemy) ||
                        atWar(G, "hre", ally) || atWar(G, "hre", enemy) || allied(G, "hre", enemy)) continue;
                    options.push({value: `${ally}:${enemy}`,
                        label: `${powerName(ally, locale())} + ${powerName(enemy, locale())}`});
                }
            }
            return options;
        }
        case "vq-043": {
            const holder = veteranPilotHolder(G);
            return Object.keys(G.worldCaptains)
                .filter((id) => holder === undefined || holder === id)
                .map(captainOption);
        }
        case "vq-045": {
            if (G.pendingNavigation !== undefined) {
                return [captainOption(G.pendingNavigation.captain)];
            }
            return Object.keys(G.worldCaptains).map(captainOption);
        }
        case "vq-069": {
            const rebelTargets = rebellionTargets(G).filter((id) => SPACE_BY_ID[id]?.area === "netherlands");
            return [
                ...rebelTargets.map((id) => ({
                    value: `rebel:${id}`,
                    label: `${text("新教在", "Protestant rebellion in ")}${spaceName(id, locale())}`,
                })),
                {value: "seize", label: text("西班牙随机抽取新教手牌", "Spain draws a random Protestant card")},
            ];
        }
        case "vq-044": {
            const capture = G.lastCapture;
            return capture !== undefined && capture.impulse === G.impulse && capture.attacker === power &&
                isFortifiedSpace(G, capture.space) && G.spaces[capture.space]?.control === power ? [spaceOption(capture.space)] : [];
        }
        case "vq-046": {
            // The card is played by the power that just captured a key; the
            // defender is the only legal target, so the capturing power and
            // unowned powers are filtered out.
            const capture = G.lastCapture;
            if (capture === undefined || capture.impulse !== G.impulse || !KEY_SPACES.includes(capture.space) ||
                capture.attacker !== power) return [];
            return (capture.defenders ?? []).filter((target) =>
                target !== capture.attacker && ownerOf(G, target) !== undefined)
                .map(powerOption);
        }
        case "vq-048": {
            return G.patronsAvailable.filter((id) => {
                const patron = patronById(G, id);
                return patron?.region === "italy" && patron.rating !== null &&
                    !POWERS.some((candidate) => G.powers[candidate].patrons.includes(id)) &&
                    !G.patronizedThisTurn.includes(`${power}:${patron.kind}`);
            }).map((id) => patronOption(G, id));
        }
        case "vq-051": {
            return Object.entries(G.worldCaptains)
                .filter(([, captain]) => ["spanishMain", "antilles"].includes(captain.location))
                .map(([id]) => captainOption(id));
        }
        case "vq-052": {
            return ["france", "netherlands", "scotland"].map(areaOption);
        }
        case "vq-055": {
            return ["france", "netherlands"].map(areaOption);
        }
        case "vq-062": {
            return Object.entries(G.worldCaptains)
                .filter(([, captain]) => ["northAtlantic", "guineaCoast"].includes(captain.location))
                .map(([id]) => captainOption(id));
        }
        case "vq-064": {
            return [...new Set(G.pendingPatronage
                .filter((entry) => patronById(G, entry.patronId)?.kind === "scientist")
                .map((entry) => entry.patronId))]
                .map((id) => patronOption(G, id));
        }
        case "vq-066": {
            return SPACES
                .filter((space) => space.area === "netherlands" && spaceHomes(space).includes("protestant") &&
                    space.ports?.includes("northSea") && G.spaces[space.id].control !== "protestant" &&
                    ownersWithLand(G, space.id).length === 0 &&
                    // Rule 16.7: Antwerp/Rotterdam need the linked port.
                    (inlandPortLink(space.id) === undefined || friendlyControlled(G, "protestant", inlandPortLink(space.id)!)))
                .map((space) => spaceOption(space.id));
        }
        case "vq-068": {
            const eligible = G.powers[power].cards.filter((id) => id !== "vq-068" && cardById(id).kind !== "home" &&
                cardById(id).officialKind !== "mandatory");
            if (eligible.length === 0) return [autoOption()];
            return POWERS.filter((target) => target !== power && ownerOf(G, target) !== undefined)
                .flatMap((target) => eligible.map((id) => ({
                    value: `${target}:${id}`,
                    label: `${powerName(target, locale())} · ${cardName(id, locale())}`,
                })));
        }
        case "vq-053": {
            // #33 immediate play of Grand Tour: offer each legal pair of the
            // four printed choices as a `|`-joined target.
            const singles: {value: string; label: string}[] = [];
            for (const war of G.powers.france.wars.filter(isPower)) {
                singles.push({value: `peace:${war}`, label: `${text("停战", "Peace")}: ${powerName(war, locale())}`});
            }
            if (G.discard.includes("vq-063")) {
                singles.push({value: "retrieve", label: text("取回诺查丹玛斯", "Recover Nostradamus")});
            }
            for (const target of POWERS.filter((candidate) => candidate !== "france" && ownerOf(G, candidate) !== undefined)) {
                singles.push({value: `give:${target}`, label: `${text("赠礼", "Give")}: ${powerName(target, locale())}`});
            }
            for (const space of SPACES.filter((def) => def.id !== "paris" && G.spaces[def.id].control === "france" &&
                (def.area === "france" || spaceHomes(def).includes("france")))) {
                singles.push({value: `move:${space.id}`, label: `${text("巴黎发兵", "Move from Paris")}: ${spaceName(space.id, locale())}`});
            }
            const options: EventTargetOption[] = [];
            for (let i = 0; i < singles.length; i++) {
                for (let j = i + 1; j < singles.length; j++) {
                    options.push({
                        value: `${singles[i].value}|${singles[j].value}`,
                        label: `${singles[i].label} + ${singles[j].label}`,
                    });
                }
            }
            return options;
        }
        case "vq-070": {
            return tridentineAreaPairs().map(([first, second]) => ({
                value: `${first}:${second}`,
                label: `${areaOption(first).label} + ${areaOption(second).label}`,
            }));
        }
        case "vq-071": {
            return POWERS
                .filter((target) => target !== power && losableHandCards(G, target).length > 0)
                .flatMap((target) => [
                    {value: target, label: `${powerName(target, locale())} · ${text("随机抽取一张", "Take a random card")}`},
                    {value: `${target}:discard`, label: `${powerName(target, locale())} · ${text("弃置一张", "Discard a card")}`},
                ]);
        }
        case "vq-075": {
            return Object.keys(G.worldColonies)
                .filter((id) => ["atlanticCoast", "northAmerica"].includes(WORLD_SETTLEMENT_BY_ID[id]?.region ?? ""))
                .map(colonyOption);
        }
        case "vq-077": {
            // Printed text excludes Spanish colonies and those of Portugal and
            // its allies; the engine filter must match the resolver.  Portugal
            // itself is never a colony owner in this catalogue.
            const portugueseAlly = (owner: Power | undefined): boolean =>
                owner !== undefined && isPower(owner) && G.powers[owner].alliedMinors.includes("portugal");
            return Object.entries(G.worldColonies)
                .filter(([id, owner]) => owner !== "spain" && !portugueseAlly(owner) &&
                    ["southAtlantic", "indianOcean", "southPacific"].includes(WORLD_SETTLEMENT_BY_ID[id]?.seaZone ?? ""))
                .map(([id]) => colonyOption(id));
        }
        case "vq-101": {
            return POWERS.filter((target) => ownerOf(G, target) !== undefined).map(powerOption);
        }
        case "vq-107": {
            const available = (id: string): boolean =>
                totalLand(G, id, ownersWithLand(G, id)) === 0 &&
                totalNaval(G, id, ownersWithNaval(G, id)) === 0 &&
                G.spaces[id].leaders.length === 0 && !G.spaces[id].unrest &&
                !(G.espionage?.jesuits ?? []).includes(id);
            return SPACES
                .filter((space) => space.area === "england" && available(space.id))
                .map((space) => spaceOption(space.id));
        }
        case "vq-108": {
            return ["england", "scotland"].map(areaOption);
        }
        case "vq-109": {
            return [autoOption(), ...[4, 3, 2, 1, 0].map((guards) => ({
                value: `guards:${guards}`,
                label: text(`至多 ${guards} 支瓦隆卫队`, `Up to ${guards} Walloon guard(s)`),
            }))];
        }
        case "vq-110": {
            return [autoOption(), ...zonePorts("northSea")
                .filter((id) => ["england", "protestant"].includes(String(G.spaces[id].control)))
                .map((id) => spaceOption(id))];
        }
        case "vq-111": {
            const region = ["paris", ...landNeighbors("paris").map((neighbor) => neighbor.id)];
            return [autoOption(), ...region.filter((id) => G.spaces[id] !== undefined).map((id) => spaceOption(id))];
        }
        default:
            return [];
    }
};

/** Resolves a stored target against the current legal options. */
export const eventTargetValue = (options: EventTargetOption[], selected: string | undefined): string | undefined => {
    const value = options.some((option) => option.value === selected) ? selected ?? "" : options[0]?.value ?? "";
    return value === "" ? undefined : value;
};
