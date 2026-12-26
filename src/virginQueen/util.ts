import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {eventsOf, randomOf} from "../pluginApi";
import {refreshJesuits} from "./espionage";
import {deferStep, involve, recordBattle, traceOf, WinterStep, winterSteps} from "./settlementSteps";
import {
    AREA_NAMES,
    CardDef,
    Controller,
    EventEffect,
    HRE_RELIGIOUS_PREFERENCE_NAMES,
    LandStack,
    landCount,
    LeaderDef,
    LandSource,
    LostBattleFormation,
    NavalSource,
    MinorPower,
    MINOR_NAVAL_LIMITS,
    MINOR_NAMES,
    MINOR_POWERS,
    MINOR_REGULAR_LIMITS,
    WALLOON_LIMIT,
    NAVAL_LIMITS,
    PROTESTANT_LAND_LIMITS,
    PROTESTANT_NAVAL_LIMITS,
    ProtestantOrigin,
    REGULAR_LIMITS,
    NavalKind,
    NavalStack,
    navalCount,
    POWER_COLORS,
    POWER_INFO,
    POWER_INDEX,
    POWER_NAMES,
    POWERS,
    PendingConversion,
    Power,
    Religion,
    ReligionArea,
    RoyalDef,
    ROYALS,
    SeaZoneID,
    SpaceDef,
    Treasure,
    TREASURE_TABLE,
    VQGame,
    VQLocale,
    VictoryReason,
    treasureCp,
    WinterLossChoice,
    WinterCaptainChoice,
    WorldExpedition,
    WinterNavalAllocation,
    WinterNavalLossChoice,
    WinterNavalReturnChoice,
    WinterReturnChoice,
    isPower,
    emptyLand,
    emptyNaval,
    spaceHomes,
} from "./constant/general";
import {
    initialControl,
    initialLandFor,
    initialNavalFor,
    initialReligion,
} from "./constant/spaces";
import {
    CAPITAL_SPACES,
    DUTCH_KEYS,
    KEY_SPACES,
    LAND_NEIGHBORS,
    SEA_PORTS,
    SEA_ZONE_BY_ID,
    SEA_ZONES,
    SPACES,
    SPACE_BY_ID,
    inlandPortLink,
    isInlandPort,
} from "./mapData";
import {cardById, officialCardById} from "./constant/cards";
import {OFFICIAL_CARDS} from "./data/cards";
import {PatronageVpAward} from "./data/types";
import {MINOR_DIPLOMACY} from "./data/minorDiplomacy";
import {DEFAULT_LEADER_BY_POWER, LEADERS, LEADER_BY_ID, SEA_CAPTAIN_LEADER_BY_CAPTAIN, isArmyKind, isNavalKind, leaderIsArmy, leaderIsKind, leaderIsNaval, startingLeaders} from "./constant/leaders";
import {
    ScenarioSetupData,
    patronDef,
    scienceBonusById,
    powerCardSummary,
    scenarioFromSetupData,
    scenarioLeaders,
    scenarioPatrons,
    arriveRoyals,
    scenarioRoyals,
    seaCaptainById,
    royalAvailable,
    scenarioSeaCaptains,
    scenarioSetup,
    scenarioSpaces,
} from "./scenario";
import {PATRONAGE_VP_AWARD_BY_ID} from "./data/patronage";
import {SEA_CAPTAINS} from "./data/seaCaptains";
import {WORLD_HAZARDS, WORLD_SEA_ZONE_BY_ID, WORLD_SETTLEMENT_BY_ID} from "./data/world";
import {validateSetupData} from "./configuration";
import {canActivateMajor, isActivatedMajor, isUnactivatedMajor, ownerOf, participatingPowers, playerCount, samePlayer} from "./ownership";
import {TUTORIAL_FORTRESSES, TUTORIAL_KEYS, TUTORIAL_POWER_CARDS, tutorialFortressVp, tutorialSpaceAllowed} from "./tutorial";
import {moveError, pendingActionBlock} from "./movePolicy";

export {SPACE_BY_ID, KEY_SPACES, DUTCH_KEYS, initialControl, initialReligion, initialLandFor, initialNavalFor};

// --------------------------------------------------------------------------
// Generic helpers
// --------------------------------------------------------------------------

export const shuffle = <T>(ctx: Ctx, arr: T[]): T[] =>
    (randomOf(ctx)?.Shuffle(arr) as T[] | undefined) ?? arr.slice();

// No boardgame.io stream (headless helper): fall back to the process RNG.
// `rngPurity.test.ts` pins this as the engine's only Math.random() call.
export const randomSelection = (ctx: Ctx, sides: number): number =>
    (randomOf(ctx)?.Die(sides) as number | undefined) ?? 1 + Math.floor(Math.random() * sides);

export const die = (ctx: Ctx, sides = 6): number => {
    const value = randomSelection(ctx, sides);
    traceOf(ctx)?.dice.push(value);
    return value;
};

export const roll = (ctx: Ctx, n: number): number[] =>
    Array.from({length: Math.max(0, n)}, () => die(ctx, 6));

export const hits = (dice: number[]): number =>
    dice.filter((d) => d >= 5).length;

export const pushLog = (G: VQGame, msg: string): void => {
    G.log.push(msg);
    if (G.log.length > 250) {
        const removed = G.log.length - 250;
        G.log.splice(0, removed);
        // Keep the turn/phase and translation markers pointing at the
        // retained entries.
        if (G.logMarks !== undefined) {
            G.logMarks = G.logMarks
                .map((mark) => ({...mark, at: mark.at - removed}))
                .filter((mark) => mark.at >= 0);
        }
        if (G.logI18n !== undefined) {
            G.logI18n = G.logI18n
                .map((code) => ({...code, at: code.at - removed}))
                .filter((code) => code.at >= 0);
        }
    }
};

/**
 * Pushes a setup line twice: the plain fallback string (used by exports and by
 * code that only knows `G.log`) and a translation code the board can resolve
 * when it renders, which keeps setup notes in the viewer's language even when
 * the match was created under a different locale.
 */
export const pushSetupLog = (
    G: VQGame,
    key: NonNullable<VQGame["logI18n"]>[number]["key"],
    params: Record<string, string | number>,
    fallback: string,
): void => {
    pushLog(G, fallback);
    G.logI18n = [...(G.logI18n ?? []), {at: G.log.length - 1, key, params}];
};

export const powerLabel = (p: Power, locale: VQLocale = "zh_CN"): string => {
    const entry = POWER_NAMES[p];
    if (entry === undefined) return String(p);
    return entry[locale === "en" ? "en" : "zh"];
};

export const controllerLabel = (c: Controller, locale: VQLocale = "zh_CN"): string =>
    isPower(c)
        ? POWER_NAMES[c][locale === "en" ? "en" : "zh"]
        : c === "independent"
            ? (locale === "en" ? "Independent" : "独立")
            : MINOR_NAMES[c][locale === "en" ? "en" : "zh"];

/** Label for any controller (major, minor or independent). */
export const anyControllerLabel = (c: Controller): string =>
    isPower(c) ? POWER_NAMES[c].en : c === "independent" ? "Independent" : c.charAt(0).toUpperCase() + c.slice(1);

export const sortByImpulse = (list: Power[]): Power[] =>
    [...list].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b));

/**
 * Split the official-track surplus (spaces the Scenario Book counts but the
 * reduced map cannot draw) across the four struggle areas in proportion to
 * the displayed map count.  Largest remainders receive the leftover spaces.
 */
const apportionOffMapSpaces = (
    total: number,
    mapByArea: Record<ReligionArea, number>,
): Record<ReligionArea, number> => {
    const areas = Object.keys(mapByArea) as ReligionArea[];
    const mapTotal = areas.reduce((sum, area) => sum + mapByArea[area], 0);
    const result = {france: 0, netherlands: 0, england: 0, scotland: 0};
    if (total <= 0 || mapTotal <= 0) return result;
    const shares = areas.map((area) => {
        const exact = (total * mapByArea[area]) / mapTotal;
        return {area, whole: Math.floor(exact), remainder: exact - Math.floor(exact)};
    });
    let assigned = 0;
    for (const share of shares) {
        result[share.area] = share.whole;
        assigned += share.whole;
    }
    const order = shares.slice().sort((a, b) =>
        b.remainder - a.remainder ||
        mapByArea[b.area] - mapByArea[a.area] ||
        areas.indexOf(a.area) - areas.indexOf(b.area));
    for (let i = 0; assigned < total; i += 1) {
        result[order[i % order.length].area] += 1;
        assigned += 1;
    }
    return result;
};

// --------------------------------------------------------------------------
// Treasure pool (rule 6.3)
// --------------------------------------------------------------------------

/**
 * Rule 11 (Treasure extension): "the actions chosen must all be of a different
 * type than those chosen if a card was played for CP earlier in the impulse
 * (no such restriction exists if a card was played as an event)."  The power
 * cards group each action by its printed background colour; this map mirrors
 * those groups.  It lives here (rather than in `moves.ts`) so the espionage
 * actions can enforce the same restriction without an import cycle; `moves.ts`
 * re-exports it.
 */
export type ActionType =
    | "land"
    | "naval"
    | "religious"
    | "patronage"
    | "espionage"
    | "diplomacy";

export const ACTION_TYPES: Record<string, ActionType> = {
    // Brown: land warfare and the actions printed beside it.
    recruitRegular: "land", recruitMerc: "land", recruitCav: "land",
    moveLand: "land", controlSpace: "land", assault: "land", buildFortress: "land",
    commitForeignWarForce: "land", fightForeignWar: "land", reinforceForeignWar: "land",
    // Blue: naval construction, movement, transport, piracy and expeditions.
    buildGalley: "naval", buildGalleon: "naval", buildRacebuilt: "naval", buildCorsair: "naval",
    moveNaval: "naval", navalTransport: "naval", piracy: "naval",
    buildExpedition: "naval", moveExpedition: "naval", settleColony: "naval",
    upgradeArmada: "naval", loadArmada: "naval", unloadArmada: "naval", armadaTransport: "naval",
    buildPatrol: "naval", buildWorldFortress: "naval", worldPiracy: "naval",
    // Purple, green and yellow.
    preach: "religious", suppress: "religious", rebellion: "religious",
    patronize: "patronage",
    plantInformant: "espionage", gainIntelligence: "espionage",
    assassinate: "espionage", englishCatholicRebellion: "espionage",
    // Buying diplomatic influence has its own printed action.
    influence: "diplomacy",
};

/**
 * Rule 11: would spending CP on `action` repeat a colour already paid for by
 * the impulse's opening card?  Only a card played for CP (or a Mandatory
 * Event's 2 CP) restricts the extension; `cardActionCount = 0` means the card
 * was an event.  Called by every CP-spending path before the cost is deducted.
 */
export const treasureExtensionBlocks = (G: VQGame, p: Power, action?: string): boolean => {
    const ps = G.powers[p];
    if (action === undefined || !ps.treasurePlayed || ps.cardActionCount === undefined) return false;
    const actionType = ACTION_TYPES[action] ?? action;
    const cardActions = (ps.actionsThisImpulse ?? []).slice(0, ps.cardActionCount);
    return cardActions.includes(actionType);
};

/** Record the printed colour group of an action paid for with CP this impulse. */
export const recordImpulseAction = (G: VQGame, p: Power, action?: string): void => {
    if (action === undefined) return;
    const ps = G.powers[p];
    if (ps.actionsThisImpulse === undefined) ps.actionsThisImpulse = [];
    ps.actionsThisImpulse.push(ACTION_TYPES[action] ?? action);
};

/** A fresh, unordered pool of exactly the official 30 treasure counters. */
export const freshTreasurePool = (): Treasure[] => [...TREASURE_TABLE];

/** Every treasure counter currently held outside the pool: hands, rows and loot. */
export const treasuresInPlay = (G: VQGame): Treasure[] => {
    const held: Treasure[] = [];
    for (const p of POWERS) held.push(...G.powers[p].treasures);
    held.push(...(G.spanishTreasureRow ?? []));
    held.push(...(G.portugueseTreasures ?? []));
    for (const expedition of Object.values(G.worldCaptains)) held.push(...(expedition.treasureValues ?? []));
    return held;
};

/**
 * Rule 6.3: the game ships with a *finite* pool of 30 treasure counters.  Make
 * sure the pool and its discard pile exist.  A save written before the pool
 * existed is migrated by removing every counter already held in play from a
 * fresh mix, so no counter is created or duplicated by the upgrade.
 */
export const ensureTreasurePool = (G: VQGame): void => {
    G.treasureDiscard ??= [];
    if (G.treasurePool !== undefined) return;
    const pool = freshTreasurePool();
    for (const treasure of treasuresInPlay(G)) {
        const index = pool.indexOf(treasure);
        // A counter the official mix cannot account for (an old save holding
        // more copies than the mix has) is dropped from the pool rather than
        // inventing a new counter.
        pool.splice(index >= 0 ? index : 0, 1);
    }
    G.treasurePool = pool;
};

/**
 * Draw one random counter from the pool.  The pool is exhausted when its 30
 * counters are all in hands, rows, loot or the discard pile; the rules only
 * return discards to the pool in the final step of the Card Draw Phase, so a
 * draw during play with an empty pool yields nothing.
 */
export const drawTreasure = (G: VQGame, ctx: Ctx): Treasure | undefined => {
    ensureTreasurePool(G);
    const pool = G.treasurePool!;
    if (pool.length === 0) return undefined;
    const index = Math.max(0, Math.min(pool.length - 1, randomSelection(ctx, pool.length) - 1));
    return pool.splice(index, 1)[0];
};

/**
 * Rule 6.3: spent counters are set aside with their values revealed until the
 * final Card Draw step, when they are mixed back into the pool.  The 1 VP
 * treasure is the sole exception, and only when it is *played*: rule 11 has
 * the player "Place this treasure in your Bonus VP box. It does not go to the
 * treasure discard and reenter play."  A 1 VP counter that was never played --
 * discarded at Winter (20.2), on a major's deactivation, or lost with loot --
 * is an ordinary counter and returns to the pool like any other.
 */
export const discardTreasure = (G: VQGame, ...treasures: Treasure[]): void => {
    ensureTreasurePool(G);
    for (const treasure of treasures) G.treasureDiscard!.push(treasure);
};

/** Rule 6.3 final Card Draw step: mix the turn's discards back into the pool. */
export const mixTreasureDiscards = (G: VQGame, ctx: Ctx): void => {
    ensureTreasurePool(G);
    if (G.treasureDiscard!.length === 0) return;
    const returned = G.treasureDiscard!.length;
    G.treasurePool = shuffle(ctx, [...G.treasurePool!, ...G.treasureDiscard!]);
    G.treasureDiscard = [];
    pushLog(G, `${returned} spent treasure(s) return to the pool.`);
};

/**
 * Fill a treasure row (Spanish or Portuguese) from the pool.  Rule 6.3 draws
 * "as needed" to fill the boxes: counters already on the row stay there (a
 * Treasure Fleet event may have added one, and piracy may have taken some),
 * so only the empty boxes are topped up.  An exhausted pool simply leaves
 * boxes empty rather than conjuring new counters.
 */
export const refreshTreasureRow = (G: VQGame, ctx: Ctx, boxes: number, row: "spanish" | "portuguese"): void => {
    const current = row === "spanish" ? [...(G.spanishTreasureRow ?? [])] : [...(G.portugueseTreasures ?? [])];
    const drawn: Treasure[] = [];
    for (let i = current.length; i < boxes; i++) {
        const treasure = drawTreasure(G, ctx);
        if (treasure === undefined) break;
        drawn.push(treasure);
    }
    const filled = [...current, ...drawn];
    if (row === "spanish") G.spanishTreasureRow = filled;
    else G.portugueseTreasures = filled;
    if (filled.length < boxes) {
        pushLog(G, `The treasure pool holds only ${filled.length} of ${boxes} ${row} treasure(s).`);
    }
};

// --------------------------------------------------------------------------
// Initial state
// --------------------------------------------------------------------------

export const setupGame = (ctx: Ctx, setupData?: ScenarioSetupData): VQGame => {
    const numPlayers = ctx.numPlayers ?? 6;
    const setupError = validateSetupData(setupData, numPlayers);
    if (setupError) throw new Error(setupError);
    const scenarioId = scenarioFromSetupData(setupData);
    const scenario = scenarioSetup(scenarioId, numPlayers);
    const spaces = scenarioSpaces(scenario);
    const militaryVictoryBaseline = Object.fromEntries(POWERS.map((p) => [
        p,
        KEY_SPACES.filter((id) => spaces[id]?.control === p && !spaces[id]?.unrest &&
            (p !== "protestant" || !DUTCH_KEYS.includes(id))).length,
    ])) as Record<Power, number>;

    const seaZones: VQGame["seaZones"] = {} as VQGame["seaZones"];
    for (const zone of SEA_ZONES) {
        seaZones[zone.id] = {naval: {}, leaders: []};
    }

    const powers = {} as VQGame["powers"];
    for (const p of POWERS) {
        powers[p] = {
            power: p,
            ruler: scenario.powerCard[p]?.ruler ?? POWER_INFO[p].ruler.id,
            cards: [],
            treasures: [],
            cp: 0,
            cardPlayed: false,
            treasurePlayed: false,
            bonusVp: 0,
            cardModifier: 0,
            marriageCardModifier: 0,
            wars: [],
            warsMinors: [],
            allies: [],
            alliedMinors: [],
            influence: {},
            patrons: [],
            seaCaptains: [],
            scienceBonuses: [],
            patronageModifier: 0,
            scmOnCard: 0,
            passed: false,
            homeCardSetAside: [],
            homeCardChoiceDone: false,
        };
    }

    // Scenario wars are undirected pairs on the Diplomatic Status Display.
    for (const [a, b] of scenario.wars) {
        if (!powers[a].wars.includes(b)) {
            powers[a].wars.push(b);
        }
        if (!powers[b].wars.includes(a)) {
            powers[b].wars.push(a);
        }
    }
    for (const [a, minor] of scenario.alliances) {
        if (!powers[a].alliedMinors.includes(minor)) {
            powers[a].alliedMinors.push(minor);
        }
    }
    for (const p of POWERS) {
        const influence = scenario.influence[p];
        if (influence !== undefined) {
            powers[p].influence = {...influence};
        }
    }

    let mercenariesForHire = 0;
    // Rule 6.3: all treasures start in one face-down pool of 30 counters; the
    // scenario's starting treasures are drawn from that same pool.
    const treasurePool = freshTreasurePool();
    for (const p of POWERS) {
        const card = powerCardSummary(scenario, p);
        powers[p].scmOnCard = card.scmOnCard;
        powers[p].seaCaptains = [...card.seaCaptains];
        mercenariesForHire += card.mercenariesForHire;
        for (let i = 0; i < card.treasures; i++) {
            const index = Math.max(0, Math.min(treasurePool.length - 1, randomSelection(ctx, treasurePool.length) - 1));
            const [treasure] = treasurePool.splice(index, 1);
            powers[p].treasures.push(treasure);
        }
    }

    const leaders = scenarioLeaders(scenario, spaces);

    const G: VQGame = {
        settlementReviews: [],
        ...(scenarioId === "tutorial" ? {tutorialEffects: {nextDraw: {}, skip: [], piracyVp: 0}} : {}),
        ...(numPlayers === 2 || numPlayers === 3 || numPlayers === 4 || numPlayers === 5 ? {
            // 2-player: Spain/France vs England/Protestant.  3-player: Spain,
            // England+Protestant and France.  4-player: one seat each for Spain,
            // England, France and Protestant.  5-player: one seat per power.
            // In all four the Ottoman starts as England's activated ally (except
            // 5-player) and the HRE starts inactive and activatable.
            playerPowers: numPlayers === 5
                ? {"0": ["ottoman" as Power], "1": ["spain" as Power], "2": ["england" as Power],
                    "3": ["france" as Power], "4": ["protestant" as Power]}
                : numPlayers === 4
                    ? {"0": ["spain" as Power], "1": ["england" as Power],
                        "2": ["france" as Power], "3": ["protestant" as Power]}
                    : numPlayers === 3
                        ? {"0": ["spain" as Power], "1": ["england" as Power, "protestant" as Power],
                            "2": ["france" as Power]}
                        : scenarioId === "tutorial" ? {"0": ["ottoman" as Power], "1": ["spain" as Power]} :
                            {"0": ["spain" as Power, "france" as Power], "1": ["england" as Power, "protestant" as Power]},
            activatedMajors: {},
            majorDiplomacyResolved: [],
            majorInfluence: numPlayers === 5
                ? {hre: {ottoman: 3, spain: 1, england: 1, france: 1, protestant: 1}}
                : {
                    ottoman: numPlayers === 3 || numPlayers === 4
                        ? {spain: 1, england: 0, france: 0, protestant: 0}
                        : {spain: 1, england: 0, protestant: 0},
                    hre: {ottoman: 3, spain: 1, england: scenarioId === "tutorial" ? 0 : 1, france: scenarioId === "tutorial" ? 0 : 1, protestant: scenarioId === "tutorial" ? 0 : 1},
                },
        } : {}),
        scenario: scenarioId,
        startTurn: scenario.startTurn,
        endTurn: scenario.endTurn,
        treasurePool,
        treasureDiscard: [],
        year: scenario.startTurn,
        dealtYear: 0,
        turnsCompleted: 0,
        phaseTurns: 0,
        consecutivePasses: 0,
        impulse: 0,
        activePower: "ottoman",
        spaces,
        seaZones,
        powers,
        leaders,
        deck: shuffle(ctx, scenario.cardsInPlay
            .filter((number) => {
                const card = OFFICIAL_CARDS[number - 1];
                // Rule 6.2: cards marked "When Catholic League Forms" are not
                // used on Turn 1; they enter the turn after the League forms.
                // An on-board card (the Tournament's already-played Morisco
                // Revolt) is on the map, not in the deck.
                return card !== undefined && card.kind !== "home" &&
                    !scenario.cardsOnBoard.includes(number) &&
                    typeof card.availableFromTurn === "number" && card.availableFromTurn <= scenario.startTurn;
            })
            .map((number) => OFFICIAL_CARDS[number - 1].id)),
        futureDeck: shuffle(ctx, scenario.cardsInPlay
            .filter((number) => {
                const card = OFFICIAL_CARDS[number - 1];
                return card !== undefined && card.kind !== "home" &&
                    !scenario.cardsOnBoard.includes(number) &&
                    (card.availableFromTurn === "variable" ||
                        (typeof card.availableFromTurn === "number" && card.availableFromTurn > scenario.startTurn));
            })
            .map((number) => OFFICIAL_CARDS[number - 1].id)),
        discard: [],
        removed: scenario.cardsRemoved.map((number) => OFFICIAL_CARDS[number - 1].id),
        homeSetAside: [],
        // Rule 9.5: the base cost is 5; `warCost` applies the Mary Queen of
        // Scots and excommunication reductions (the Tournament opens with her
        // already captured, so its first-turn cost is 3).
        doWCostEnglandSpain: 5,
        suezAttempts: scenario.powerCard.ottoman.suezAttempts ?? 0,
        treasureFleetEscorts: scenario.powerCard.spain?.treasureFleetEscorts ?? 0,
        suezDone: false,
        mercenariesForHire,
        betrothals: [],
        pendingBetrothal: null,
        marriages: 0,
        log: [],
        vpHistory: {},
        hreReligiousPreferenceChosen: false,
        hreReligiousPreferenceRevealed: false,
        checkVictory: false,
        militaryVictoryBaseline,
        lastAction: scenario.nameZh,
        lastRolls: "",
        springDone: [],
        patronizedThisTurn: [],
        cardDrawDone: [],
        royals: scenarioRoyals(scenario),
        royalArrivals: (scenario.royalArrivals ?? []).filter((id) => !(scenario.royalsRemoved ?? []).includes(id)),
        // Campaign Turn 1 prearranges Philip II and Elisabeth de Valois.  The
        // agreement is not binding; Philip II's bonus charges Spain a card on
        // Turn 2 if it is broken (Scenario Book pp. 7 and 33).
        ...(scenarioId === "campaign" ? {prearrangedValoisMarriage: {year: 1}} : {}),
        patronsAvailable: scenarioPatrons(scenario),
        vpAwardsAvailable: [...scenario.patronage.vpAwards],
        pendingPatronage: [],
        minorInfluenceDefaults: Object.fromEntries(POWERS.map((p) => [p, {...(scenario.influence[p] ?? {})}])) as VQGame["minorInfluenceDefaults"],
        minorDiplomacyResolved: [],
        minorInfluenceBlocked: POWERS.reduce((blocked, p) => {
            blocked[p] = [];
            return blocked;
        }, {} as VQGame["minorInfluenceBlocked"]),
        espionage: {jesuits: [], jesuitsOnCard: scenario.powerCard.spain?.jesuits ?? 0,
            douai: false, mary: scenarioId === "tournament" ? "captured" : "scotland",
            cipherKeys: {}, nextDraw: {}, inspections: []},
        informants: [],
        assassinationUsed: [],
        worldCaptains: {},
        worldColonies: {},
        worldControls: Object.fromEntries(Object.entries(scenario.worldSpaces ?? {})
            .filter(([, setup]) => setup.control !== undefined && isPower(setup.control))
            .map(([id, setup]) => [id, setup.control as Power])),
        morisco: scenario.cardsOnBoard.includes(28) ? {space: "granada", units: 2} : undefined,
        foreignWars: {},
        seaCaptainsAvailable: scenarioSeaCaptains(scenario).filter((id) => seaCaptainById(id)?.power === "france/protestant"),
        scienceBonusesAvailable: [...scenario.patronage.scienceBonuses],
        protestantSpacesStart: scenario.protestantSpaces,
        protestantSpacesMapAtStart: 0,
    };

    // Scenario Book p. 9: the Tournament setup prints the Huguenot Capital at
    // La Rochelle ("scm, Huguenot Capital").  The Campaign setup prints no
    // capital marker, so its Huguenot capital is only designated by a
    // rebellion (the printed La Rochelle/Amsterdam fallbacks in
    // `capitalSpacesFor` cover Spring/winter until then).
    if (scenarioId === "tournament") G.protestantCapital = "laRochelle";

    G.protestantSpacesMapAtStart = mapProtestantSpaceCount(G);
    // The printable map in this repository draws fewer Protestant spaces than
    // the Scenario Book's track (18/30).  Keep the difference as off-map
    // spaces per struggle area so conversions can reach the printed Catholic
    // victory threshold of 9 instead of stopping at the reduced map's floor.
    const mapByArea: Record<ReligionArea, number> = {
        france: protestantSpacesInArea(G, "france"),
        netherlands: protestantSpacesInArea(G, "netherlands"),
        england: protestantSpacesInArea(G, "england"),
        scotland: protestantSpacesInArea(G, "scotland"),
    };
    const offMapTotal = Math.max(0, G.protestantSpacesStart - G.protestantSpacesMapAtStart);
    G.protestantOffMapInitial = apportionOffMapSpaces(offMapTotal, mapByArea);
    G.protestantOffMapConverted = {france: 0, netherlands: 0, england: 0, scotland: 0};

    // Scenario Book p. 12: in the two- to five-player configurations the HRE
    // is not a player power.  Set its Papacy/Venice/Ireland influence markers
    // aside until an ally activates it; `activateMajor` places them again.
    if (G.playerPowers !== undefined && scenarioId !== "tutorial") {
        powers.hre.influence = {};
    }

    // The VP track starts at the printed scenario value.  Keep that value as an
    // offset so the dynamic base/religious scoring below still moves from it.
    for (const p of POWERS) {
        powers[p].bonusVp = scenario.vpStart[p] - (baseVp(G, p) + religiousSpecialVp(G, p)) -
            (scenarioId === "tutorial" && p === "ottoman" ? tutorialFortressVp(G) : 0);
    }
    if ((numPlayers === 2 || numPlayers === 3 || numPlayers === 4) && scenarioId !== "tutorial") {
        G.activatedMajors!.ottoman = {ally: "england", baseline: powerVp(G, "ottoman")};
    }

    pushSetupLog(G, "scenario", {id: scenarioId, start: scenario.startTurn, end: scenario.endTurn},
        `Virgin Queen: ${scenario.nameZh}（第 ${scenario.startTurn}-${scenario.endTurn} 回合）`);
    const vpStart = POWERS.map((p) => `${POWER_NAMES[p].short} ${scenario.vpStart[p]}`).join(" / ");
    pushSetupLog(G, "vpStart", {values: vpStart}, `VP 起始：${vpStart}`);
    pushSetupLog(G, "protestantSpaces", {count: scenario.protestantSpaces},
        `新教地区起始：${scenario.protestantSpaces}`);
    pushSetupLog(G, "spacesPlaced", {count: Object.keys(scenario.spaces).length},
        `已按 Scenario Book 设置 ${Object.keys(scenario.spaces).length} 个地区。`);
    if (scenario.notes !== undefined) {
        for (const [index, note] of scenario.notes.entries()) {
            const noteZh = scenario.notesZh?.[index];
            pushSetupLog(G, "scenarioNote", noteZh === undefined ? {note} : {note, noteZh}, `场景说明：${note}`);
        }
    }
    const unknownPatrons = G.patronsAvailable.filter((id) => patronDef(id)?.rating === null);
    if (unknownPatrons.length > 0) {
        pushSetupLog(G, "unknownPatrons", {count: unknownPatrons.length},
            `注意：${unknownPatrons.length} 位赞助人的评级未转录，冬季赞助结算需要手动处理。`);
    }
    return G;
};

// --------------------------------------------------------------------------
// Cards, treasures, deck
// --------------------------------------------------------------------------

export const drawCards = (G: VQGame, ctx: Ctx, p: Power, n: number): string[] => {
    const drawn: string[] = [];
    if (ownerOf(G, p) === undefined) return drawn;
    for (let i = 0; i < n; i++) {
        if (G.deck.length === 0) {
            if (G.discard.length === 0) {
                break;
            }
            G.deck = shuffle(ctx, G.discard.slice());
            G.discard = [];
            pushLog(G, "Deck reshuffled from the discard pile.");
        }
        const c = G.deck.shift();
        if (c === undefined) {
            break;
        }
        G.powers[p].cards.push(c);
        drawn.push(c);
    }
    return drawn;
};

export const handCount = (G: VQGame, p: Power): number => G.powers[p].cards.length;

/**
 * Cards in a power's hand that may be randomly drawn, seized, exchanged,
 * gifted or discarded.  Rule 6.1 makes Home Cards immune; Scenario Book
 * card FAQ #6 says Selim II (#6) can never be chosen when a player is forced
 * to discard.  It must also stay with the Ottoman so it can take the throne.
 */
export const losableHandCards = (G: VQGame, p: Power): string[] =>
    G.powers[p].cards.filter((id) => cardById(id).kind !== "home" && id !== "vq-006");

/**
 * Rule 6.3 "Mixed Hand of Cards and Treasures": events, ransom, Europe-map
 * piracy hits and espionage results all draw a "card" at random, but when the
 * hand mixes cards and treasures the draw may take either kind:
 *   - more cards than treasures: draw from the cards (ignore treasures)
 *   - more treasures than cards, or an equal number: draw from the treasures
 * Home cards are ignored for the count and can never be drawn.
 *
 * Returns the treasure value when a treasure is drawn, or the card id.
 */
export const drawRandomMixedFromHand = (
    G: VQGame,
    ctx: Ctx,
    p: Power,
): {kind: "card"; cardId: string} | {kind: "treasure"; value: Treasure} | undefined => {
    const cards = losableHandCards(G, p);
    const treasures = G.powers[p].treasures;
    const treasureFirst = treasures.length > 0 && treasures.length >= cards.length;
    if (treasureFirst) {
        const index = shuffle(ctx, treasures.map((_, i) => i))[0];
        return {kind: "treasure", value: treasures.splice(index, 1)[0]};
    }
    if (cards.length > 0) {
        const cardId = shuffle(ctx, cards)[0];
        return {kind: "card", cardId};
    }
    if (treasures.length > 0) {
        const index = shuffle(ctx, treasures.map((_, i) => i))[0];
        return {kind: "treasure", value: treasures.splice(index, 1)[0]};
    }
    return undefined;
};

export const removeCardFromHand = (G: VQGame, p: Power, cardId: string): boolean => {
    const hand = G.powers[p].cards;
    const idx = hand.indexOf(cardId);
    if (idx < 0) {
        return false;
    }
    hand.splice(idx, 1);
    return true;
};

export const removeCardFromGame = (G: VQGame, cardId: string): void => {
    if (!G.removed.includes(cardId)) G.removed.push(cardId);
    G.deck = G.deck.filter((id) => id !== cardId);
    G.discard = G.discard.filter((id) => id !== cardId);
    G.futureDeck = G.futureDeck.filter((id) => id !== cardId);
    G.homeSetAside = G.homeSetAside.filter((id) => id !== cardId);
    for (const p of POWERS) {
        G.powers[p].cards = G.powers[p].cards.filter((id) => id !== cardId);
        // A Home card set aside face down during Spring is still a physical
        // copy; leaving it there put the same card in `removed` and the secret
        // set-aside at once (for example the Virgin Queen after Elizabeth I is
        // assassinated).
        G.powers[p].homeCardSetAside = G.powers[p].homeCardSetAside.filter((id) => id !== cardId);
    }
};

export const discardCard = (G: VQGame, p: Power, cardId: string, asEvent: boolean): void => {
    const def = cardById(cardId);
    // Rule 6.2: "A power may never retrieve a card from the discard pile that
    // this same power played as an Event, Response or Combat card earlier in the
    // turn."  Record every event-side play here so retrieval restrictions hold
    // for Combat cards, Responses and events alike.
    if (asEvent) {
        G.playedThisTurn = {...(G.playedThisTurn ?? {}),
            [p]: [...(G.playedThisTurn?.[p] ?? []), cardId]};
    }
    // Rule 20.10: Grand Tour (#53) leaves play if played after the League formed.
    if (cardId === "vq-053" && G.catholicLeagueFormed === true) {
        removeCardFromGame(G, cardId);
        return;
    }
    if (def.kind === "home") {
        // Used Home cards sit face up on the power card until the next Card
        // Draw.  A few Home cards (for example #111) are removed for good when
        // played as an event.
        if (def.removeAfterUse || (asEvent && def.removeOnEvent)) {
            G.removed.push(cardId);
        } else {
            G.homeSetAside.push(cardId);
        }
        return;
    }
    if (def.removeAfterUse || (asEvent && def.removeOnEvent) || (asEvent && def.kind === "event" && def.text?.includes("Remove from deck"))) {
        G.removed.push(cardId);
    } else {
        G.discard.push(cardId);
    }
};

/**
 * Home cards that are available to a power on the current turn (6.2 / 10).
 * "variable" cards enter only through their printed event, which this runtime
 * does not yet model, so they stay out of the annual hand.
 */
/**
 * Rule 6.2 retrieval filter, shared by the Virgin Queen card, its branch panel
 * and the battle-stage retrieve option so the three cannot drift apart.
 *
 * - Mandatory Events may never come back from the discard pile.
 * - Home cards are not in the discard pile at all (they sit on the power card).
 * - A power may not retrieve a card it played as an Event, Response or Combat
 *   card this turn — with the Scenario Book's #36 carve-out for a card whose
 *   event was canceled before it resolved.
 */
export const retrievableFromDiscard = (G: VQGame, power: Power, cardId: string): boolean => {
    const def = cardById(cardId);
    if (def.kind === "home" || def.officialKind === "mandatory") return false;
    if (!(G.playedThisTurn?.[power] ?? []).includes(cardId)) return true;
    return (G.cancelledThisTurn?.[power] ?? []).includes(cardId);
};

export const availableHomeCards = (G: VQGame, p: Power): string[] => {
    if (isActivatedMajor(G, p)) return [];
    const scenario = scenarioSetup(G.scenario, playerCount(G));
    const available: string[] = [];
    for (const number of scenario.cardsInPlay) {
        const card = OFFICIAL_CARDS[number - 1];
        if (card?.kind !== "home" || card.power !== p) {
            continue;
        }
        if (card.availableFromTurn === "variable") {
            // Rule 6.2: "When Catholic League Forms" cards enter play the turn
            // after the League has formed.
            if (G.catholicLeagueFormed !== true) continue;
        } else if (typeof card.availableFromTurn !== "number" || card.availableFromTurn > G.year) {
            continue;
        }
        if (G.removed.includes(card.id)) {
            continue;
        }
        // Rudolf II's marriage bonus: the Holy Roman Empire loses its Patron of
        // Arts & Sciences Home Card for the rest of the game.
        if (card.id === "vq-035" && G.rudolfHomeCardLost === true) {
            continue;
        }
        available.push(card.id);
    }
    return available;
};

export const homeCardsInHand = (G: VQGame, p: Power): string[] =>
    G.powers[p].cards.filter((id) => cardById(id).kind === "home");

/** While Suleiman is the Ottoman ruler, the Ottoman keeps both Home cards (6.1 / 10). */
export const suleimanIsOttomanRuler = (G: VQGame): boolean =>
    G.powers.ottoman.ruler === "suleiman";

/**
 * #87 installs Rudolf II as the HRE ruler and stores the stable ruler id
 * "rudolfII" (the royal pool id is "rudolf").  Accept the legacy spelling as
 * well so old saves and hand-built states remain valid.
 *
 * Once the royal is dead the ruler slot is stale: `applyRulerDeath` and the
 * assassination path must therefore be able to stop Patron of Arts from
 * re-placing the Prague marker.  A dead Rudolf is never the HRE ruler for
 * placement purposes even if the ruler string was not updated.
 */
export const rudolfIsHreRuler = (G: VQGame): boolean => {
    const named = G.powers.hre.ruler === "rudolfII" || G.powers.hre.ruler === "rudolf";
    if (!named) return false;
    return !G.royals.some((r) => (r.id === "rudolf" || r.id === "rudolfII") && !r.alive);
};

/** #35 FAQ: Rudolf's death (like his marriage) removes the Prague marker. */
export const removePragueCulturalCenterOnRudolfDeath = (G: VQGame): void => {
    if (G.pragueCulturalCenter !== undefined) {
        delete G.pragueCulturalCenter;
        pushLog(G, "Rudolf II dies; the +2 Prague Cultural Center marker is removed from the game.");
    }
};

export const keepsBothHomeCards = (G: VQGame, p: Power): boolean =>
    p === "ottoman" && suleimanIsOttomanRuler(G);

/** True when the active power still owes its secret Spring Home card choice. */
export const homeCardChoiceRequired = (G: VQGame, p: Power): boolean =>
    !keepsBothHomeCards(G, p) &&
    !G.powers[p].homeCardChoiceDone &&
    homeCardsInHand(G, p).length > 1;

/**
 * The secret religious preference is a six-player rule.  Spring Deployment
 * step 3 in the rules manual limits the choice to "the first turn of a
 * 6-player game", and Scenario Book p. 13 (Activated Major Powers, Additional
 * Considerations) tells players to skip the choice and its VP "in the 2 to
 * 5-player games".  Activating the non-player HRE in a smaller game gives the
 * ally control of a full power, but it does not add the six-player-only
 * preference; the Tutorial is likewise outside the rule.
 */
export const hreReligiousPreferenceEnabled = (G: VQGame): boolean =>
    G.scenario !== "tutorial" && playerCount(G) === 6;

export const hreReligiousPreferenceRequired = (G: VQGame, p: Power): boolean =>
    p === "hre" && hreReligiousPreferenceEnabled(G) && G.year === G.startTurn &&
    !G.hreReligiousPreferenceChosen && G.hreReligiousPreference === undefined;

/** Current ruler card/admin ratings, including deaths from marriage/assassination. */
export const rulerStats = (G: VQGame, p: Power): {cardBonus: number; admin: number} => {
    const dead = (id: string): boolean => G.royals.find((royal) => royal.id === id)?.alive === false;
    if (p === "england" && (G.powers.england.ruler === "elizabethDead" || dead("elizabeth"))) return {cardBonus: 0, admin: 1};
    if (p === "spain" && dead("philip")) return {cardBonus: 0, admin: 1};
    if (p === "france" && G.powers.france.ruler === "charlesIX" && dead("charlesIX")) return {cardBonus: 0, admin: 0};
    if (p === "france" && dead("henryIII")) return {cardBonus: 0, admin: 1};
    if (p === "hre" && (dead("rudolf") || dead("rudolfII"))) return {cardBonus: 0, admin: 1};
    if (G.powers[p].rulerAdmin !== undefined || G.powers[p].rulerCardBonus !== undefined) {
        return {
            cardBonus: G.powers[p].rulerCardBonus ?? POWER_INFO[p].ruler.cardBonus,
            admin: G.powers[p].rulerAdmin ?? POWER_INFO[p].ruler.admin,
        };
    }
    return {cardBonus: POWER_INFO[p].ruler.cardBonus, admin: POWER_INFO[p].ruler.admin};
};

export const drawCount = (G: VQGame, p: Power): number => {
    const keys = controlledKeys(G, p).length;
    if (G.scenario === "tutorial" && (p === "ottoman" || p === "spain")) {
        const table = TUTORIAL_POWER_CARDS[p].draw;
        const rulerBonus = p === "spain" || G.powers.ottoman.ruler === "selimII" ? 1 : 0;
        return Math.max(0, table[Math.min(keys, table.length - 1)] + rulerBonus + G.powers[p].cardModifier + (G.powers[p].marriageCardModifier ?? 0) + (G.tutorialEffects?.nextDraw[p] ?? 0));
    }
    const info = POWER_INFO[p];
    const base = p === "protestant"
        ? 4 + Math.min(3, Math.min(controlledKeysInNetherlands(G, p).length, protestantKeysOutsideNetherlands(G).length))
        : (info.drawByKeys[Math.min(keys, info.drawByKeys.length - 1)] ?? 3);
    const rulerBonus = rulerStats(G, p).cardBonus;
    return Math.max(1, base + rulerBonus + G.powers[p].cardModifier + (G.powers[p].marriageCardModifier ?? 0) + (G.espionage?.nextDraw[p] ?? 0));
};

/** True when any captain in an expedition is damaged (#106 FAQ capacity). */
export const worldCaptainDamaged = (expedition: {damaged: boolean; companionDamaged?: boolean}): boolean =>
    expedition.damaged || expedition.companionDamaged === true;

/** Card #43 Experienced Navigator (Veteran Pilot) rating: +1, capped at 3. */
export const veteranPilotNavigation = (captainId: string): number | undefined => {
    const captain = seaCaptainById(captainId);
    return captain === undefined ? undefined : Math.min(3, captain.navigation + 1);
};

/**
 * Captain currently carrying the #43 Veteran Pilot marker, if any.  Older
 * states and fixtures record the bonus only on an active expedition; treat
 * that as holding the marker so uniqueness and persistence still apply.
 */
export const veteranPilotHolder = (G: VQGame): string | undefined =>
    G.veteranPilot ?? Object.entries(G.worldCaptains).find(([, expedition]) => expedition.navigationBonus !== undefined)?.[0];

/** Effective Navigation rating for an active expedition. */
export const expeditionNavigation = (
    G: VQGame,
    captainId: string,
    expedition: NonNullable<VQGame["worldCaptains"][string]>,
): number => {
    if (expedition.navigationBonus !== undefined) return expedition.navigationBonus;
    if (G.veteranPilot !== undefined &&
        (G.veteranPilot === captainId || G.veteranPilot === expedition.companion)) {
        const bonus = veteranPilotNavigation(G.veteranPilot);
        if (bonus !== undefined) return bonus;
    }
    return seaCaptainById(captainId)?.navigation ?? 0;
};

/** Apply the #43 marker to a newly launched expedition captained by its holder. */
export const applyVeteranPilotMarker = (
    G: VQGame,
    captainId: string,
    expedition: NonNullable<VQGame["worldCaptains"][string]>,
): void => {
    if (G.veteranPilot === undefined) return;
    if (G.veteranPilot !== captainId && G.veteranPilot !== expedition.companion) return;
    const bonus = veteranPilotNavigation(G.veteranPilot);
    if (bonus !== undefined) expedition.navigationBonus = bonus;
};

/** Remove the #43 marker when its captain leaves the game. */
export const clearVeteranPilotMarker = (G: VQGame, captainId: string): void => {
    if (G.veteranPilot === captainId) delete G.veteranPilot;
};

/** Navigation Table check for a hazardous passage (16.4). */
const navigationRollText = (captainName: string, dice: number[], navigation: number, mapProjection: number, total: number): string =>
    `Navigation (${captainName}): [${dice.join(",")}] + ${navigation}` +
    `${mapProjection ? ` + ${mapProjection} Map Projection` : ""} = ${total}`;

/** Apply a Navigation Table result for the given final total. */
export const applyNavigationOutcome = (G: VQGame, captainId: string, total: number): boolean => {
    const expedition = G.worldCaptains[captainId];
    const captain = seaCaptainById(captainId);
    if (expedition === undefined || captain === undefined) return false;
    if (total <= 6) {
        if (expedition.companion !== undefined) {
            // #106: before removing a sea captain, each sea captain may first
            // take 1 damage.
            if (!expedition.damaged || !expedition.companionDamaged) {
                expedition.damaged = true;
                expedition.companionDamaged = true;
                pushLog(G, `#106: both captains take 1 damage before a sea captain is removed.`);
                return true;
            }
            pushLog(G, `${expedition.companion} is lost before ${captainId}; the companion is removed from the game.`);
            clearVeteranPilotMarker(G, expedition.companion);
            delete expedition.companion;
            delete expedition.companionDamaged;
            return true;
        }
        delete G.worldCaptains[captainId];
        if (captainId === "muratReis") {
            G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [captainId]: {power: expedition.power, turn: G.year + 1}};
            pushLog(G, "Murat Reis survives the elimination and returns to the Turn Track.");
        } else {
            G.powers[expedition.power].seaCaptains = G.powers[expedition.power].seaCaptains.filter((id) => id !== captainId);
            clearVeteranPilotMarker(G, captainId);
            pushLog(G, `${captain.nameEn}'s expedition is eliminated; the captain is removed from the game.`);
            if (captainId === "leTestu") removeLeTestuScientist(G);
        }
        return false;
    }
    if (total <= 8) {
        if (expedition.companion !== undefined) {
            if (!expedition.damaged) {
                expedition.damaged = true;
                pushLog(G, `${captain.nameEn}'s expedition is damaged.`);
                return true;
            }
            if (!expedition.companionDamaged) {
                expedition.companionDamaged = true;
                pushLog(G, `${captain.nameEn}'s expedition is damaged.`);
                return true;
            }
            const companion = expedition.companion;
            delete G.worldCaptains[captainId];
            G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [captainId]: {power: expedition.power, turn: G.year + 1},
                [companion]: {power: expedition.power, turn: G.year + 1}};
            pushLog(G, `${captain.nameEn}'s already damaged expedition is eliminated; the captains go to the Turn Track.`);
            return false;
        }
        if (expedition.damaged) {
            delete G.worldCaptains[captainId];
            G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [captainId]: {power: expedition.power, turn: G.year + 1}};
            pushLog(G, `${captain.nameEn}'s already damaged expedition is eliminated; the captain goes to the Turn Track.`);
            return false;
        }
        expedition.damaged = true;
        pushLog(G, `${captain.nameEn}'s expedition is damaged.`);
    }
    return true;
};

/** Finish an open #45 Scurvy response window. */
const predictedNavigationSurvival = (
    expedition: NonNullable<VQGame["worldCaptains"][string]>,
    total: number,
): boolean => {
    if (total <= 6) return expedition.companion !== undefined;
    if (total <= 8) {
        if (expedition.companion !== undefined) return !expedition.damaged || !expedition.companionDamaged;
        return !expedition.damaged;
    }
    return true;
};

export const resolvePendingNavigation = (G: VQGame, ctx: Ctx, applyPenalty: boolean): boolean => {
    const pending = G.pendingNavigation;
    if (pending === undefined) return false;
    delete G.pendingNavigation;
    const total = pending.total - (applyPenalty ? 1 : 0);
    G.lastRolls = navigationRollText(pending.captainName, pending.dice, pending.navigation, pending.mapProjection, total);
    pushLog(G, G.lastRolls);
    const survived = applyNavigationOutcome(G, pending.captain, total);
    if (survived && pending.deferredMove !== undefined) {
        const expedition = G.worldCaptains[pending.deferredMove.captain];
        if (expedition !== undefined && expedition.location === pending.deferredMove.from) {
            const {captain, from, to} = pending.deferredMove;
            expedition.location = to;
            expedition.movedImpulse = G.impulse;
            expedition.route = [...(expedition.route ?? [from]), to];
            pushLog(G, `${captain} sails to ${WORLD_SEA_ZONE_BY_ID[to].nameEn}.`);
            checkCircumnavigation(G, captain, from, to);
        }
    }
    // Resume any winter-at-sea navigation checks that were queued behind this
    // response window, opening a new window when another holder can respond.
    const queued = G.pendingNavigationQueue;
    if (queued !== undefined && queued.length > 0) {
        while (queued.length > 0 && G.pendingNavigation === undefined) {
            const captainId = queued.shift()!;
            if (G.worldCaptains[captainId] !== undefined) navigationCheck(G, ctx, captainId);
        }
        if (queued.length === 0) delete G.pendingNavigationQueue;
    }
    return survived;
};

/** Roll the two dice and apply a navigation check. */
const runNavigationRoll = (G: VQGame, ctx: Ctx, captainId: string): boolean => {
    const expedition = G.worldCaptains[captainId];
    const captain = seaCaptainById(captainId);
    if (expedition === undefined || captain === undefined) return false;
    involve(ctx, expedition.power);
    const mapProjection = G.powers[expedition.power].scienceBonuses.includes("mapProjection") ? 1 : 0;
    const dice = roll(ctx, 2);
    const navigation = expeditionNavigation(G, captainId, expedition) - (expedition.navigationPenalty ?? 0);
    delete expedition.navigationPenalty;
    const total = dice[0] + dice[1] + navigation + mapProjection;
    G.lastRolls = navigationRollText(captain.nameEn, dice, navigation, mapProjection, total);
    pushLog(G, G.lastRolls);
    // #45 Scurvy option 1: after the die roll, a power holding the card may
    // apply -1 before the result is applied.
    if (G.pendingNavigation === undefined) {
        const holder = POWERS.find((power) => G.powers[power].cards.includes("vq-045"));
        const holderOwner = holder === undefined ? undefined : ownerOf(G, holder);
        if (holder !== undefined && holderOwner !== undefined) {
            G.pendingNavigation = {
                captain: captainId, power: expedition.power, captainName: captain.nameEn,
                dice: [...dice], navigation, mapProjection, total, holder,
            };
            eventsOf(ctx).setActivePlayers({value: {[holderOwner]: "navigationResponse"}});
            return predictedNavigationSurvival(expedition, total);
        }
    }
    return applyNavigationOutcome(G, captainId, total);
};

export const navigationCheck = (G: VQGame, ctx: Ctx, captainId: string): boolean => {
    const expedition = G.worldCaptains[captainId];
    const captain = seaCaptainById(captainId);
    if (expedition === undefined || captain === undefined) return false;
    // #43 Experienced Navigator option as a before-roll response.  The window
    // opens before dice are rolled, so the current check can still benefit if
    // the chosen captain is the one checking.
    if (G.pendingNavigation === undefined) {
        const holder = POWERS.find((power) => G.powers[power].cards.includes("vq-043") && ownerOf(G, power) !== undefined);
        const holderOwner = holder === undefined ? undefined : ownerOf(G, holder);
        if (holder !== undefined && holderOwner !== undefined) {
            involve(ctx, expedition.power);
            G.pendingNavigation = {
                kind: "experiencedNavigator", captain: captainId, power: expedition.power, captainName: captain.nameEn,
                dice: [], navigation: 0, mapProjection: 0, total: 0, holder,
            };
            eventsOf(ctx).setActivePlayers({value: {[holderOwner]: "navigationResponse"}});
            return true;
        }
    }
    return runNavigationRoll(G, ctx, captainId);
};

/** Finish an #43 before-roll window: consume (if chosen) and then roll. */
export const resumePendingNavigator = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingNavigation;
    if (pending?.kind !== "experiencedNavigator") return false;
    const deferred = pending.deferredMove;
    const {captain: captainId} = pending;
    delete G.pendingNavigation;
    const survived = runNavigationRoll(G, ctx, captainId);
    // If the roll opened #45 Scurvy, carry the deferred movement to that window.
    const afterRoll = G.pendingNavigation as VQGame["pendingNavigation"];
    if (afterRoll !== undefined) {
        if (deferred !== undefined) afterRoll.deferredMove = deferred;
        return survived;
    }
    if (survived && deferred !== undefined) {
        const expedition = G.worldCaptains[deferred.captain];
        if (expedition !== undefined && expedition.location === deferred.from) {
            const {captain, from, to} = deferred;
            expedition.location = to;
            expedition.movedImpulse = G.impulse;
            expedition.route = [...(expedition.route ?? [from]), to];
            pushLog(G, `${captain} sails to ${WORLD_SEA_ZONE_BY_ID[to].nameEn}.`);
            checkCircumnavigation(G, captain, from, to);
        }
    }
    return survived;
};

/** 8.4 Colony Table: each established colony rolls for survival/rewards. */
/** 16.6 Circumnavigation, checked after an expedition enters an ocean zone. */
export const checkCircumnavigation = (G: VQGame, captainId: string, from: string, to: string): boolean => {
    const expedition = G.worldCaptains[captainId];
    if (expedition === undefined) return false;
    const recorded = expedition.route ?? [from];
    const route = recorded[recorded.length - 1] === to ? recorded.slice(0, -1) : recorded;
    const firstVisit = !route.includes(to);
    let circumnavigated = false;
    if (expedition.power === "ottoman") {
        const returns = route.filter((zone) => zone === "indianOcean").length === 1;
        const indianIndex = route.indexOf("indianOcean");
        let departedFromIndia = false;
        if (indianIndex >= 0) {
            const afterIndia = route.slice(indianIndex + 1);
            if (from === "guineaCoast") departedFromIndia = afterIndia.includes("southPacific");
            else if (from === "southPacific") departedFromIndia = afterIndia.includes("guineaCoast");
        }
        if (to === "indianOcean" && returns && departedFromIndia) circumnavigated = true;
    } else {
        const toIndiaFromGuinea = route.some((zone, i) => zone === "guineaCoast" && route[i + 1] === "indianOcean");
        const toChileFromAtlantic = route.some((zone, i) => zone === "southAtlantic" && route[i + 1] === "chileanCoast");
        if (to === "southAtlantic" && from === "chileanCoast" && firstVisit && toIndiaFromGuinea) circumnavigated = true;
        if (to === "guineaCoast" && from === "indianOcean" && firstVisit && toChileFromAtlantic) circumnavigated = true;
    }
    if (!circumnavigated) return false;
    const number = (G.circumnavigations ?? 0) + 1;
    G.circumnavigations = number;
    const vp = number === 1 ? 2 : 1;
    addVp(G, expedition.power, vp);
    // 16.6: immediately add any loot treasures to the player's hand.
    if (expedition.treasureValues !== undefined) G.powers[expedition.power].treasures.push(...expedition.treasureValues);
    delete G.worldCaptains[captainId];
    G.seaCaptainReturn = {...(G.seaCaptainReturn ?? {}), [captainId]: {power: expedition.power, turn: G.year + 1}};
    pushLog(G, `${captainId} completes a circumnavigation; ${powerLabel(expedition.power)} gains ${vp} VP.`);
    return true;
};

export const resolveColonies = (G: VQGame, ctx: Ctx): void => {
    if (G.scenario === "tutorial") return;
    G.colonyRolls = [];
    for (const [settlement, power] of Object.entries(G.worldColonies)) {
        if (power === undefined) continue;
        involve(ctx, power);
        // Colony Table (reference card): "+1 with Plantation Science Bonus".
        // A World Map fortress gives no modifier; it only protects treasures
        // from piracy (16.5) and rolls no colony die.
        const plantation = G.powers[power].scienceBonuses.includes("plantation") ? 1 : 0;
        const dice = roll(ctx, 2);
        const total = dice[0] + dice[1] + plantation;
        G.lastRolls = `Colony ${settlement}: [${dice.join(",")}] + ${plantation} plantation = ${total}`;
        pushLog(G, G.lastRolls);
        if (total <= 4) {
            delete G.worldColonies[settlement];
            if (G.worldControls[settlement] === power) delete G.worldControls[settlement];
            G.colonyRolls.push({settlement, power, total, result: "eliminated"});
            pushLog(G, `Colony ${settlement} is eliminated.`);
            // Rule 8.4: expeditions wintering at an eliminated colony move
            // immediately to the adjacent ocean zone.
            const colonyZone = WORLD_SETTLEMENT_BY_ID[settlement]?.seaZone;
            const adjacent = colonyZone === undefined ? [] : (WORLD_SEA_ZONE_BY_ID[colonyZone]?.adjacent ?? []);
            if (adjacent.length > 0) {
                for (const [captainId, expedition] of Object.entries(G.worldCaptains)) {
                    if (expedition.colonyWinter !== settlement) continue;
                    expedition.location = adjacent[0];
                    delete expedition.colonyWinter;
                    pushLog(G, `${captainId}'s expedition moves to ${WORLD_SEA_ZONE_BY_ID[adjacent[0]].nameEn} after ${settlement} is eliminated.`);
                }
            }
        } else if (total >= 12) {
            addTreasure(G, ctx, power, 1);
            addVp(G, power, 1);
            G.colonyRolls.push({settlement, power, total, result: "treasureVp"});
            pushLog(G, `Colony ${settlement} yields a treasure and 1 Virginia Dare VP.`);
        } else if (total >= 9) {
            addTreasure(G, ctx, power, 1);
            G.colonyRolls.push({settlement, power, total, result: "treasure"});
            pushLog(G, `Colony ${settlement} yields a treasure.`);
        } else {
            G.colonyRolls.push({settlement, power, total, result: "none"});
            pushLog(G, `Colony ${settlement} has no effect this turn.`);
        }
    }
    // The colony-winter attachment only matters for the Colony Table roll.
    for (const expedition of Object.values(G.worldCaptains)) delete expedition.colonyWinter;
};

/** Return sea captains from the Turn Track during Card Draw. */
export const returnSeaCaptains = (G: VQGame): void => {
    for (const [id, entry] of Object.entries(G.seaCaptainReturn ?? {})) {
        if (entry.turn > G.year) continue;
        if (!G.powers[entry.power].seaCaptains.includes(id)) G.powers[entry.power].seaCaptains.push(id);
        delete G.seaCaptainReturn![id];
        pushLog(G, `${id} returns to ${powerLabel(entry.power)}'s sea captain pool.`);
    }
};

/**
 * Rule 8.1 and the Scenario Book's Sea Captain Table (p. 34): a sea captain
 * joins its power's force pool during the Card Draw Phase of the turn printed
 * on his counter.  Captains already on an expedition, on the Turn Track, or
 * serving as a naval leader do not re-enter.  French/Protestant shared
 * captains are dealt into the shared pool at setup instead.
 */
export const arriveSeaCaptains = (G: VQGame): void => {
    for (const captain of SEA_CAPTAINS) {
        if (captain.turn !== G.year || captain.power === "france/protestant") continue;
        const power = captain.power as Power;
        if (ownerOf(G, power) === undefined) continue;
        if (G.powers[power].seaCaptains.includes(captain.id)) continue;
        if (G.worldCaptains?.[captain.id] !== undefined) continue;
        if (G.seaCaptainReturn?.[captain.id] !== undefined) continue;
        const leaderId = SEA_CAPTAIN_LEADER_BY_CAPTAIN[captain.id];
        if (leaderId !== undefined && G.leaders[leaderId] !== undefined) continue;
        G.powers[power].seaCaptains.push(captain.id);
        pushLog(G, `${captain.nameEn} joins ${powerLabel(power)}'s sea captain pool.`);
    }
};

/**
 * Rule 6.3: "Then deal treasures to fill the 3 boxes on the row for Portugal."
 * The row is filled every Card Draw, whether or not Portugal has entered play:
 * 16.5 lets any sea captain pirate Portugal even before #82, and the Scenario
 * Book's own example deals its three Portuguese boxes on Turn 3.  Only the
 * Winter award (20.7) waits for Portugal to enter play.
 */
export const refreshPortugueseTreasures = (G: VQGame, ctx: Ctx): void => {
    if (G.scenario === "tutorial") return;
    refreshTreasureRow(G, ctx, 3, "portuguese");
};

/** Portuguese galleons defending against world piracy (Rule 16.5). */
export const portugueseGalleonsFor = (G: VQGame, zone: string): number => {
    let total = 0;
    for (const space of SPACES) {
        if (space.ports === undefined) continue;
        const settlementZone = WORLD_SETTLEMENTS_FOR_ZONE(space.id);
        if (settlementZone !== zone) continue;
        total += G.spaces[space.id].naval.portugal?.galleon ?? 0;
    }
    return total;
};

// Zone of a Portuguese world settlement (kept in data/world.ts; duplicated
// here as a tiny lookup to avoid an import cycle).
const WORLD_SETTLEMENTS_FOR_ZONE = (spaceId: string): string | undefined => {
    if (spaceId === "lisbon" || spaceId === "oporto") return "northAtlantic";
    return undefined;
};

export const awardPortugueseTreasures = (G: VQGame, ctx: Ctx): void => {
    if (G.portugalEntered !== true || (G.portugueseTreasures?.length ?? 0) === 0) return;
    const controller = G.spaces.lisbon.control;
    if (isPower(controller) && G.portugueseTreasures !== undefined) {
        const index = randomSelection(ctx, G.portugueseTreasures.length) - 1;
        const [treasure] = G.portugueseTreasures.splice(index, 1);
        G.powers[controller].treasures.push(treasure);
        pushLog(G, `${powerLabel(controller)} takes a Portuguese treasure.`);
    }
    // Rule 20.7: "Additional Portuguese treasures are discarded."
    const remaining = G.portugueseTreasures ?? [];
    if (remaining.length > 0) discardTreasure(G, ...remaining);
    G.portugueseTreasures = [];
};

/**
 * Locate a borrowed naval unit by provenance: during the Action Phase the
 * borrower may move the loaned fleet away from the port named in the loan.
 * Legacy loan entries created before provenance tracking only have toPort.
 */
const loanedShipLocation = (G: VQGame, loan: NonNullable<VQGame["loanedNaval"]>[number]): string | undefined => {
    const locate = (location: string): string | undefined => {
        const naval = isSeaZone(location) ? G.seaZones[location as SeaZoneID]?.naval[loan.borrower] : G.spaces[location]?.naval[loan.borrower];
        if (naval === undefined || naval[loan.kind] < 1) return undefined;
        if (naval.sources !== undefined) {
            return naval.sources.some((source) =>
                source.owner === loan.lender && source.origin === loan.origin && (source[loan.kind] ?? 0) > 0)
                ? location : undefined;
        }
        return location === loan.toPort ? location : undefined;
    };
    const direct = locate(loan.toPort);
    if (direct !== undefined) return direct;
    for (const def of SPACES) {
        const found = locate(def.id);
        if (found !== undefined) return found;
    }
    for (const def of SEA_ZONES) {
        const found = locate(def.id);
        if (found !== undefined) return found;
    }
    return undefined;
};

/** 20.3: return loaned naval units to the lender. */
export const returnLoanedNaval = (G: VQGame): void => {
    for (const loan of G.loanedNaval ?? []) {
        const shipLocation = loanedShipLocation(G, loan);
        if (shipLocation === undefined) {
            if (loan.leader !== undefined && G.leaders[loan.leader]?.loanedTo === loan.borrower) {
                delete G.leaders[loan.leader].loanedTo;
            }
            continue;
        }
        const returned = takeNavalSourceUnit(G, shipLocation, loan.borrower, loan.kind, loan.lender, loan.origin);
        cleanupNaval(G, shipLocation, loan.borrower);
        if (returned === undefined) continue;
        // Rule 20.3/20.4: the borrowed fleet goes home to the nearest port
        // controlled by its owning power, not to the borrower or its original
        // port when another owned port is closer.
        const lenderPorts = SPACES
            .filter((def) => G.spaces[def.id].control === loan.lender && isPort(def.id) && !isInlandPort(def.id))
            .map((def) => def.id);
        const inPort = !isSeaZone(shipLocation) && isPort(shipLocation) && !isInlandPort(shipLocation) &&
            G.spaces[shipLocation]?.control === loan.lender;
        const fromZones = isSeaZone(shipLocation) ? [shipLocation as SeaZoneID] : portZones(shipLocation);
        const port = inPort ? shipLocation :
            lenderPorts
                .map((id) => ({id, distance: Math.min(...fromZones.map((zone) => winterNavalDistance(zone, id) ?? Number.POSITIVE_INFINITY))}))
                .filter((entry) => Number.isFinite(entry.distance))
                .sort((a, b) => a.distance - b.distance ||
                    winterPortRank(G, loan.lender, a.id) - winterPortRank(G, loan.lender, b.id) ||
                    a.id.localeCompare(b.id))[0]?.id;
        if (port === undefined) {
            // Rule 20.4: "If there is no valid port for a naval squadron to
            // return to, it is eliminated."  The lost counter still waits for
            // the force-pool rebuild like any other combat loss.
            recordNavalLoss(G, loan.lender, loan.kind, 1, loan.origin);
            if (loan.leader !== undefined && G.leaders[loan.leader] !== undefined) {
                const capital = CAPITAL_SPACES[loan.lender].find((cap) => G.spaces[cap]?.control === loan.lender);
                moveLeaders(G, G.leaders[loan.leader].location, capital ?? "pool", [loan.leader]);
                delete G.leaders[loan.leader].loanedTo;
            }
            pushLog(G, `${powerLabel(loan.lender)}'s loaned ${loan.kind} has no home port and is eliminated.`);
            continue;
        }
        addNavalUnitsWithSource(G, port, loan.lender, loan.kind, 1, loan.lender, loan.origin);
        if (loan.leader !== undefined && G.leaders[loan.leader] !== undefined) {
            moveLeaders(G, G.leaders[loan.leader].location, port, [loan.leader]);
            delete G.leaders[loan.leader].loanedTo;
        }
        pushLog(G, `${powerLabel(loan.lender)}'s loaned ${loan.kind} returns from ${powerLabel(loan.borrower)}.`);
    }
    G.loanedNaval = [];
};

/** Rebuild the Armada at strength 2 on its Turn Track year. */
export const rebuildArmada = (G: VQGame): void => {
    if (G.armada !== undefined || G.armadaReturn === undefined || G.armadaReturn > G.year) return;
    const port = ["seville", "corunna", "lisbon"].find((id) => G.spaces[id]?.control === "spain" && !G.spaces[id].unrest);
    if (port === undefined) return;
    G.armada = {strength: 2, location: port};
    delete G.armadaReturn;
    pushLog(G, `The Spanish Armada is rebuilt in ${SPACE_BY_ID[port].name}.`);
};

/** Deal a new year's hands. Home cards return, hands are trimmed to Admin. */
export const applyPendingCardDraws = (G: VQGame): Partial<Record<Power, number>> => {
    const bonuses: Partial<Record<Power, number>> = {};
    G.pendingCardDraws = (G.pendingCardDraws ?? []).filter((entry) => {
        if (entry.turn > G.year) return true;
        bonuses[entry.power] = (bonuses[entry.power] ?? 0) + entry.amount;
        return false;
    });
    return bonuses;
};

export const dealYear = (G: VQGame, ctx: Ctx, deferColonies = false): void => {
    returnSeaCaptains(G);
    arriveSeaCaptains(G);
    rebuildArmada(G);
    G.piracyActions = {};
    G.piracyZones = {};
    G.worldFortressesBuilt = 0;
    // Rule 6.2's retrieval restriction is per turn, so the record of cards
    // played this year resets when the new year's cards are dealt.
    G.playedThisTurn = {};
    G.cancelledThisTurn = {};
    refreshJesuits(G);
    for (const royal of arriveRoyals(G)) {
        pushLog(G, `${royal.name} enters the Royal Weddings pool.`);
    }
    const cardDrawBonuses = applyPendingCardDraws(G);
    const eligibleFuture: string[] = [];
    G.futureDeck = G.futureDeck.filter((id) => {
        const card = officialCardById(id);
        const released = card?.availableFromTurn === "variable"
            ? G.catholicLeagueFormed === true
            : typeof card?.availableFromTurn === "number" && card.availableFromTurn <= G.year;
        if (released) {
            eligibleFuture.push(id);
            return false;
        }
        return true;
    });
    G.deck = shuffle(ctx, [...G.deck, ...G.discard, ...eligibleFuture]);
    G.discard = [];
    // Rule 3.3 (Suleiman's card bonus) and Scenario Book FAQ #6: at the start
    // of Turn 2, if Selim II is still in the deck, give it to the Ottoman as a
    // bonus card instead of dealing it randomly.  In 2-4 player games the card
    // is instead triggered during the Turn 2 Winter Phase.
    if (G.scenario !== "tutorial" && G.year === 2 && playerCount(G) >= 5 &&
        G.powers.ottoman.ruler === "suleiman" && G.deck.includes("vq-006")) {
        G.deck = G.deck.filter((id) => id !== "vq-006");
        if (!G.powers.ottoman.cards.includes("vq-006")) G.powers.ottoman.cards.push("vq-006");
        pushLog(G, "Suleiman's card bonus gives Selim II to the Ottoman at the start of Turn 2.");
    }
    G.homeSetAside = [];
    for (const p of POWERS) {
        const ps = G.powers[p];
        if (ownerOf(G, p) === undefined) continue;
        // Home cards return to the power card after use / Spring set-aside and
        // are dealt again only if they are available this turn.
        ps.cards = ps.cards.filter((id) => cardById(id).kind !== "home");
        for (const id of availableHomeCards(G, p)) {
            ps.cards.push(id);
        }
        ps.homeCardSetAside = [];
        ps.homeCardChoiceDone = false;
        // Keep at most the ruler's admin rating of non-home cards.  Scenario
        // Book card FAQ #6: Selim II (#6) can never be forced to be discarded,
        // so keep it ahead of ordinary cards even when the hand is full.
        const nonHome = ps.cards.filter((c) => cardById(c).kind !== "home");
        const keep = Math.min(nonHome.length, G.scenario === "tutorial" ? 2 : rulerStats(G, p).admin);
        const ordered = [...nonHome.filter((c) => c === "vq-006"), ...nonHome.filter((c) => c !== "vq-006")];
        const dropped = ordered.slice(keep);
        for (const d of dropped) {
            ps.cards = ps.cards.filter((c) => c !== d);
            G.discard.push(d);
        }
        const n = drawCount(G, p) + (cardDrawBonuses[p] ?? 0);
        drawCards(G, ctx, p, n);
        if (G.espionage) delete G.espionage.nextDraw[p];
        if (G.tutorialEffects) delete G.tutorialEffects.nextDraw[p];
        ps.passed = false;
        ps.cp = 0;
        ps.cardPlayed = false;
        ps.treasurePlayed = false;
        ps.actionsThisImpulse = [];
        ps.cardActionCount = undefined;
        ps.cardRestriction = undefined;
    }
    for (const p of POWERS) G.powers[p].marriageCardModifier = 0;
    // Rule 6.2: "Once the card total has been updated, remove all +1/–1 Card
    // markers except those from foreign wars still in progress or from the
    // construction of the Suez Canal."  Foreign wars and Suez are persistent;
    // every other marker (for example Richard Topcliffe) lasts one deal only.
    for (const p of POWERS) {
        const ongoingForeignWars = G.foreignWars[p] !== undefined ? 1 : 0;
        const suezMarker = p === "ottoman" && G.suezDone ? 1 : 0;
        G.powers[p].cardModifier = suezMarker - ongoingForeignWars;
    }
    G.dealtYear = G.year;
    G.springDone = [];
    // Rule 10.1: the Treasure Fleet escort direction resets with the new Spring.
    delete G.treasureFleetDirection;
    G.patronizedThisTurn = [];
    G.cardDrawDone = [];
    // Rule 6.3: this is the treasure step, run in the printed order — mix the
    // spent counters back into the pool first, then fill the Spanish row (4
    // boxes, 5 once Spain holds the Philippines) and finally the 3 Portuguese
    // boxes.  Rule 8.4 colony rolls come after and also draw from this pool.
    if (G.scenario !== "tutorial") {
        mixTreasureDiscards(G, ctx);
        refreshTreasureRow(G, ctx, G.philippinesSpanish === true ? 5 : 4, "spanish");
        refreshPortugueseTreasures(G, ctx);
    }
    if (deferColonies && Object.keys(G.worldColonies).length) G.colonyCheckDue = true;
    else resolveColonies(G, ctx);
};

export const addTreasure = (G: VQGame, ctx: Ctx, p: Power, n: number): void => {
    if (G.scenario === "tutorial") return;
    for (let i = 0; i < n; i++) {
        const treasure = drawTreasure(G, ctx);
        // The pool can run dry during the turn; rule 6.3 only returns spent
        // counters in the final Card Draw step, so the draw is simply lost.
        if (treasure !== undefined) G.powers[p].treasures.push(treasure);
    }
};

// --------------------------------------------------------------------------
// Political / diplomatic state
// --------------------------------------------------------------------------

export const atWar = (G: VQGame, a: Power, b: Power): boolean =>
    G.powers[a].wars.includes(b) || G.powers[b].wars.includes(a);

/** Rule 20.10: no deals between Spain and France/Protestant in the next Diplomacy Segment. */
export const catholicLeagueDealsBlocked = (G: VQGame, a: Power, b: Power): boolean =>
    G.catholicLeagueNoDealsUntil === G.year &&
    ((a === "spain" && (b === "france" || b === "protestant")) ||
        (b === "spain" && (a === "france" || a === "protestant")));

export const atWarWithMinor = (G: VQGame, p: Power, m: MinorPower): boolean =>
    G.powers[p].warsMinors.includes(m);

export const minorAlly = (G: VQGame, minor: MinorPower): Power | undefined =>
    POWERS.find((p) => G.powers[p].alliedMinors.includes(minor));

export const minorAvailable = (G: VQGame, minor: MinorPower): boolean =>
    minor !== "portugal" || POWERS.some((p) => G.minorInfluenceDefaults[p].portugal !== undefined);

/**
 * Rule 9.4 "Restrictions at All Times": a free declaration of war is also
 * barred by the same list, so a power that is allied with (or co-seated with)
 * the activator, or already at war with it, has no choice to make.
 *
 * The N/A / "Possible Ally" bar applies only to the minor-power boxes
 * (`MINOR_WAR_COST` stores those as `undefined`); every major-power pair has a
 * printed cost, so no major-major declaration is forbidden on that ground.
 */
export const canDeclareWarAtAllTimes = (G: VQGame, a: Power, b: Power): boolean =>
    a !== b && !samePlayer(G, a, b) && !atWar(G, a, b) && !allied(G, a, b);

/**
 * Rule 12.5 displacement of one power's units out of the given spaces: land
 * units (with their army leaders) to the nearest friendly-controlled
 * fortified space, naval units (with their naval leaders) to the nearest
 * friendly-controlled port.  Units with no destination are eliminated.
 */
export const displacePowerUnits = (G: VQGame, power: Power, spaceIds: string[]): void => {
    for (const id of spaceIds) {
        const space = G.spaces[id];
        if (space === undefined) continue;
        const land = space.land[power];
        if (land !== undefined && landCount(land) > 0) {
            const destination = nearestFriendlyFortifiedFrom(G, power, id);
            const leaders = stackLeaders(G, id, power, "army");
            if (destination !== undefined) {
                moveLandStack(G, id, destination, power);
                if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                pushLog(G, `${powerLabel(power)} land units are displaced from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
            } else {
                delete space.land[power];
                if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                pushLog(G, `${powerLabel(power)} land units in ${SPACE_BY_ID[id].name} are eliminated (no friendly fortified space).`);
            }
        }
        const naval = space.naval[power];
        if (naval !== undefined && navalCount(naval) > 0) {
            const destination = nearestFriendlyPortFromSpace(G, power, id);
            const leaders = stackLeaders(G, id, power, "naval");
            if (destination !== undefined) {
                moveNavalStack(G, id, destination, power);
                if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                pushLog(G, `${powerLabel(power)} naval units are displaced from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
            } else {
                delete space.naval[power];
                if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                pushLog(G, `${powerLabel(power)} naval units in ${SPACE_BY_ID[id].name} are eliminated (no friendly port).`);
            }
        }
    }
};

/**
 * Rule 24.2 steps 3-6 for a minor that is not (or is no longer) allied:
 * clear the old ally's markers, let the winner take control, then run step 2
 * (the free war declarations of powers at war with the minor) and, once that
 * queue drains, the Irish special case.
 */
const finishMinorActivation = (G: VQGame, ctx: Ctx, minor: MinorPower, winner: Power): void => {
    if (minor === "ireland") {
        // Rule 24.2 step 6: clear every land unit from Ulster, add the
        // fortress, and place 3 Irish rebels there.
        const ulster = G.spaces.ulster;
        if (ulster !== undefined) {
            ulster.land = {};
            ulster.fortress = true;
            addLandFromPool(G, "ulster", "ireland", "regular", 3);
        }
        // Rule 24.2 step 6: the new ally may immediately declare war on
        // the power controlling Dublin at no CP; Spain may only do so
        // against England while their DOW cost is 3 or less.
        const dublin = G.spaces.dublin?.control;
        if (isPower(dublin) && dublin !== winner && ownerOf(G, dublin) !== undefined &&
            !allied(G, winner, dublin) && !atWar(G, winner, dublin) &&
            !(winner === "spain" && dublin === "england" && warCost(G, winner, dublin) > 3)) {
            setWar(G, winner, dublin, ctx);
            pushLog(G, `${powerLabel(winner)} declares war on ${powerLabel(dublin)} at no cost (24.2 step 6).`);
        }
        // Rule 24.2 step 6: one free formation move from Ulster to Dublin.
        G.pendingRebelMove = {power: winner, space: "ulster", minor: "ireland"};
        const allyOwner = ownerOf(G, winner);
        if (allyOwner !== undefined) eventsOf(ctx).setActivePlayers({value: {[allyOwner]: "rebelMoveChoice"}});
    }
};

/**
 * Rule 24.2 step 6: the Irish free move is limited to Ulster -> Dublin and
 * must be permissible under the current diplomatic status with Dublin's
 * controller.  Returns the legal destinations for the open choice.
 */
export const irishRebelMoveTargets = (G: VQGame): string[] => {
    const pending = G.pendingRebelMove;
    if (pending === undefined || pending.minor !== "ireland" || pending.space !== "ulster") return [];
    const destination = "dublin";
    const target = G.spaces[destination];
    if (target === undefined || !landNeighbors("ulster").some((neighbor) => neighbor.id === destination)) return [];
    const canEnter = friendlyControlled(G, pending.power, destination) || target.control === "independent" ||
        (isPower(target.control) ? atWar(G, pending.power, target.control)
            : atWarWithMinor(G, pending.power, target.control as MinorPower));
    const blockers = ownersWithLand(G, destination).filter((owner) =>
        !friendlyController(G, pending.power, owner) && owner !== "independent");
    const allEnemies = blockers.every((owner) =>
        isPower(owner) ? atWar(G, pending.power, owner) : atWarWithMinor(G, pending.power, owner as MinorPower));
    if (!canEnter && (blockers.length === 0 || !allEnemies)) return [];
    return [destination];
};

/** Rule 24.2 Activation Procedure, steps 1-6. */
export const activateMinorFor = (G: VQGame, ctx: Ctx, minor: MinorPower, winner: Power): void => {
    const def = MINOR_DIPLOMACY[minor];
    const oldAlly = minorAlly(G, minor);
    if (oldAlly !== undefined && oldAlly !== winner) {
        G.powers[oldAlly].alliedMinors = G.powers[oldAlly].alliedMinors.filter((m) => m !== minor);
        for (const s of SPACES.filter((space) => spaceHomes(space).includes(minor))) {
            if (G.spaces[s.id].control === oldAlly) G.spaces[s.id].control = minor;
        }
    }
    if (!G.powers[winner].alliedMinors.includes(minor)) G.powers[winner].alliedMinors.push(minor);
    // Step 2 runs before steps 3-4 flip control, so snapshot the spaces the
    // minor controls now; a power that declines loses its units from them.
    const controlled = SPACES.map((space) => space.id).filter((id) => G.spaces[id].control === minor);
    // A power "currently at war with this minor power" is one with an At War
    // marker in the minor's column; step 5 removes those markers below, so
    // read them first.
    const warPowers = POWERS.filter((p) => p !== winner && G.powers[p].warsMinors.includes(minor));
    // Rule 24.2 steps 3-4: only the printed Activate powers lose their
    // control markers here (a Deactivate-only power such as England in
    // Ireland keeps Dublin), and units of any other power in a flipped
    // space are displaced.
    const flipped: string[] = [];
    for (const s of SPACES.filter((space) => spaceHomes(space).includes(minor))) {
        const owner = G.spaces[s.id].control;
        if (owner === minor) {
            // The minor's own marker is simply replaced by its new ally.
            G.spaces[s.id].control = winner;
        } else if (isPower(owner) && def.activateOrder.includes(owner)) {
            // Rule 24.2 steps 3-4: a marker belonging to a major that was
            // eligible to activate this minor is removed, and units of any
            // other power in that space are displaced.
            G.spaces[s.id].control = winner;
            flipped.push(s.id);
        }
    }
    if (flipped.length > 0) displaceNonFriendlyUnits(G, winner, flipped);
    // Rule 24.2 step 5: remove all At War markers from the minor's column.
    for (const p of POWERS) G.powers[p].warsMinors = G.powers[p].warsMinors.filter((m) => m !== minor);
    pushLog(G, `${powerLabel(winner)} activates ${minor} as an ally.`);
    // Rule 24.2 step 2: every power at war with the minor may now declare war
    // on the activating major at no CP.  Restrictions at all times may bar the
    // declaration; a power that cannot (or will not) declare has its units
    // displaced out of the minor's controlled spaces, so those cases resolve
    // immediately.  The rest answer in Impulse order, which needs a queue.
    const responders: Power[] = [];
    for (const p of warPowers) {
        if (ownerOf(G, p) === undefined || !canDeclareWarAtAllTimes(G, p, winner)) {
            displacePowerUnits(G, p, controlled);
            pushLog(G, `${powerLabel(p)} cannot declare war on ${powerLabel(winner)} and its units leave ${minor}'s spaces (24.2 step 2).`);
        } else {
            responders.push(p);
        }
    }
    if (responders.length === 0) {
        finishMinorActivation(G, ctx, minor, winner);
        return;
    }
    G.pendingMinorWarDeclarations = {minor, activator: winner, remaining: responders, controlled};
    const first = responders[0];
    const owner = ownerOf(G, first);
    if (owner !== undefined) eventsOf(ctx).setActivePlayers({value: {[owner]: "minorWarDeclaration"}});
};

/** Evaluate one minor's influence track and apply the resulting activation. */
export const resolveMinorDiplomacy = (
    G: VQGame,
    ctx: Ctx,
    minor: MinorPower,
    options: {exclude?: Power[]; modifier?: Partial<Record<Power, number>>; intervention?: Power;
        skipMaryResponse?: boolean; scottishLordsAfter?: boolean} = {},
): Power | undefined => {
    if (!MINOR_POWERS.includes(minor) || G.minorDiplomacyResolved.includes(minor) || !minorAvailable(G, minor)) return undefined;
    // #89 option 1: a holder may add 4 French influence in Scotland before
    // Scotland's Diplomatic Status is resolved.  Defer the resolution until
    // the response window closes.
    if (minor === "scotland" && options.skipMaryResponse !== true && G.pendingCardEvent === undefined &&
        G.scenario !== "tutorial") {
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        const maryAlive = G.espionage?.mary !== "dead" && mary?.alive !== false;
        const holder = maryAlive
            ? POWERS.find((power) => G.powers[power].cards.includes("vq-089") && ownerOf(G, power) !== undefined)
            : undefined;
        if (holder !== undefined) {
            G.pendingCardEvent = {
                kind: "maryResponse", cardId: "vq-089", power: holder, responding: holder, step: "effect",
                resolveScotlandAfter: true, scottishLordsAfter: options.scottishLordsAfter,
                scotlandModifier: options.modifier,
            };
            eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, holder)!]: "cardEvent"}});
            return undefined;
        }
    }
    if (minor === "portugal") G.portugalEntered = true;
    const def = MINOR_DIPLOMACY[minor];
    const candidates = [...def.eligible, ...(G.scenario === "tutorial" && minor === "papacy" ? ["ottoman" as Power] : [])].filter((p) =>
        ownerOf(G, p) !== undefined &&
        !options.exclude?.includes(p) && !G.minorInfluenceBlocked[p]?.includes(minor));
    if (candidates.length === 0) {
        G.minorDiplomacyResolved.push(minor);
        return undefined;
    }
    involve(ctx, minor, ...candidates);
    const scotlandCatholic = minor === "scotland" &&
        SPACES.filter((s) => spaceHomes(s).includes("scotland") && G.spaces[s.id].religion === "catholic").length >= 3;
    const scotlandProtestant = minor === "scotland" &&
        SPACES.filter((s) => spaceHomes(s).includes("scotland") && G.spaces[s.id].religion === "protestant").length >= 3;
    const rolls = candidates.map((p) => {
        const dieRoll = die(ctx);
        const modifier = (options.modifier?.[p] ?? 0) +
            (p === "france" && scotlandCatholic ? 2 : 0) +
            (p === "protestant" && scotlandProtestant ? 2 : 0);
        return {power: p, die: dieRoll, influence: G.powers[p].influence[minor] ?? 0, modifier,
            total: dieRoll + (G.powers[p].influence[minor] ?? 0) + modifier};
    });
    rolls.sort((a, b) => b.total - a.total ||
        POWERS.indexOf(a.power) - POWERS.indexOf(b.power));
    const winner = rolls[0].power;
    const oldAlly = minorAlly(G, minor);
    pushLog(G, `${minor} diplomacy: ${rolls.map((r) => `${powerLabel(r.power)} ${r.die}+${r.influence}+${r.modifier}=${r.total}`).join("; ")}. ${powerLabel(winner)} wins.`);

    const deactivatesExistingAlly = (def.deactivate.includes(winner) || (G.scenario === "tutorial" && minor === "papacy" && winner === "ottoman")) && oldAlly !== undefined &&
        (!def.activateOrder.includes(winner) || oldAlly === winner);
    if (deactivatesExistingAlly) {
        G.powers[oldAlly].alliedMinors = G.powers[oldAlly].alliedMinors.filter((m) => m !== minor);
        for (const s of SPACES.filter((space) => spaceHomes(space).includes(minor))) {
            if (G.spaces[s.id].control === oldAlly) G.spaces[s.id].control = minor;
        }
        // Rule 24.4: return the minor's units home before the former ally
        // decides its next move (automated: nearest fortified home / port).
        returnCascadedMinorUnits(G, minor);
        pushLog(G, `${powerLabel(winner)} deactivates ${minor}.`);
    } else if (def.activateOrder.includes(winner) && oldAlly !== winner) {
        if (options.intervention !== undefined) {
            // Rule 9.4 step 4: a status check forced by a declaration of war
            // first offers the winner the choice to intervene.
            offerMinorIntervention(G, ctx, minor, winner, rolls.map((r) => r.power), options.intervention);
        } else {
            activateMinorFor(G, ctx, minor, winner);
        }
    }
    G.minorDiplomacyResolved.push(minor);
    return winner;
};

/**
 * Rule 9.4 step 4: "The power that wins the status check earns the right to
 * intervene on behalf of the Minor Power.  That player must then choose one of
 * these options …".  Only the printed Activate powers can become the ally, and
 * the option passes at most to the second-place finisher.
 */
const offerMinorIntervention = (
    G: VQGame, ctx: Ctx, minor: MinorPower, winner: Power, ranked: Power[], declarer: Power,
): void => {
    const def = MINOR_DIPLOMACY[minor];
    const remaining = ranked.slice(0, 2).filter((p) => def.activateOrder.includes(p));
    G.pendingMinorIntervention = {minor, declarer, winner, candidates: remaining, remaining};
    // A headless caller (a helper or test without the event API) cannot ask,
    // so the winner intervenes — the rule's default intent.  The same applies
    // when the winner has no controlling seat: leaving the window open would
    // strand it, since nobody could answer.
    const owner = ownerOf(G, winner);
    if (owner === undefined || typeof ctx?.events?.setActivePlayers !== "function") {
        applyMinorIntervention(G, ctx, winner);
        return;
    }
    eventsOf(ctx).setActivePlayers({value: {[owner]: "minorInterventionChoice"}});
};

/**
 * Apply Intervention: the minor becomes the chosen power's ally, that power is
 * at war with the declarer, and units of the two powers sharing a space are
 * displaced unless their power controls it (12.5).
 */
export const applyMinorIntervention = (G: VQGame, ctx: Ctx, power: Power): void => {
    const pending = G.pendingMinorIntervention;
    if (pending === undefined) return;
    delete G.pendingMinorIntervention;
    // The war comes first: rule 24.2 step 2 only offers a declaration to a
    // power that is not already at war with the activator, and the declarer
    // must not be asked to declare a war the intervention already created.
    if (!atWar(G, power, pending.declarer)) setWar(G, power, pending.declarer, ctx);
    activateMinorFor(G, ctx, pending.minor, power);
    const shared = SPACES.filter((def) => {
        const s = G.spaces[def.id];
        const has = (c: Power): boolean =>
            (s.land[c] !== undefined && landCount(s.land[c]!) > 0) ||
            (s.naval[c] !== undefined && navalCount(s.naval[c]!) > 0);
        return has(power) && has(pending.declarer);
    }).map((def) => def.id);
    for (const id of shared) {
        for (const p of [power, pending.declarer]) {
            if (G.spaces[id].control !== p) displacePowerUnits(G, p, [id]);
        }
    }
    pushLog(G, `${powerLabel(power)} intervenes for ${pending.minor} and is at war with ${powerLabel(pending.declarer)}.`);
};

/** Rule 9.4 step 4: Isolation forfeits the ally and avoids the war. */
export const setMinorIsolation = (G: VQGame, ctx: Ctx, power: Power): void => {
    const pending = G.pendingMinorIntervention;
    if (pending === undefined) return;
    pending.remaining = pending.remaining.filter((p) => p !== power);
    eventsOf(ctx).endStage();
    const next = pending.remaining[0];
    if (next !== undefined) {
        const owner = ownerOf(G, next);
        if (owner !== undefined) {
            eventsOf(ctx).setActivePlayers({value: {[owner]: "minorInterventionChoice"}});
            pushLog(G, `${powerLabel(power)} chooses isolation; ${powerLabel(next)} may still intervene for ${pending.minor}.`);
            return;
        }
    }
    delete G.pendingMinorIntervention;
    pushLog(G, `${pending.minor} remains inactive without a major-power ally (9.4 step 4).`);
};

/**
 * Safety net for an unanswered Intervention window (a seat that went silent or
 * a skipped choice): the winner intervenes.  Called at phase boundaries.
 */
export const autoResolveMinorIntervention = (G: VQGame, ctx: Ctx): void => {
    if (G.pendingMinorIntervention !== undefined) {
        // `remaining[0]` rather than `winner`: after an isolation the option has
        // passed to the second-place finisher, and it is that power (not the one
        // that isolated) that the fallback fulfils.
        const power = G.pendingMinorIntervention.remaining[0] ?? G.pendingMinorIntervention.winner;
        if (power !== undefined) applyMinorIntervention(G, ctx, power);
        else delete G.pendingMinorIntervention;
    }
};

/**
 * Rule 24.2 step 2 answer: `declare` adds the At War marker at no CP;
 * `decline` displaces that power's units out of the minor's controlled spaces.
 * `decline` is the automatic fallback for a skipped choice.
 *
 * `stage` is false for that automatic path (a phase hook has no stage to end
 * and must not leave a responder's stage behind for the next phase).
 */
export const resolveMinorWarDeclaration = (G: VQGame, ctx: Ctx, power: Power, declare: boolean, stage = true): void => {
    const pending = G.pendingMinorWarDeclarations;
    if (pending === undefined || pending.remaining[0] !== power) return;
    if (declare) {
        if (!atWar(G, power, pending.activator)) setWar(G, power, pending.activator, ctx);
        pushLog(G, `${powerLabel(power)} declares war on ${powerLabel(pending.activator)} at no cost (24.2 step 2).`);
    } else {
        displacePowerUnits(G, power, pending.controlled);
        pushLog(G, `${powerLabel(power)} declines to declare war; its units leave ${pending.minor}'s spaces (24.2 step 2).`);
    }
    pending.remaining = pending.remaining.slice(1);
    if (stage) eventsOf(ctx).endStage();
    const next = pending.remaining[0];
    if (next !== undefined) {
        const owner = ownerOf(G, next);
        if (owner !== undefined) {
            if (stage) eventsOf(ctx).setActivePlayers({value: {[owner]: "minorWarDeclaration"}});
            return;
        }
    }
    const activator = pending.activator;
    const minor = pending.minor;
    delete G.pendingMinorWarDeclarations;
    finishMinorActivation(G, ctx, minor, activator);
};

/** Safety net for an unanswered 24.2 step 2 queue: every power declines. */
export const autoResolveMinorWarDeclarations = (G: VQGame, ctx: Ctx): void => {
    for (let guard = 0; guard < POWERS.length && G.pendingMinorWarDeclarations !== undefined; guard++) {
        const pending = G.pendingMinorWarDeclarations;
        const power = pending.remaining[0];
        if (power === undefined) break;
        resolveMinorWarDeclaration(G, ctx, power, false, false);
    }
};

export const allied = (G: VQGame, a: Power, b: Power): boolean =>
    a !== b && (G.powers[a].allies.includes(b) || G.activatedMajors?.[a]?.ally === b ||
        G.activatedMajors?.[b]?.ally === a ||
        (G.scenario === "tutorial" && ((a === "hre" && G.tutorialHreAlly === b) || (b === "hre" && G.tutorialHreAlly === a))));

export const friendly = (G: VQGame, a: Power, b: Power): boolean => a === b || allied(G, a, b);

/**
 * #34 Holy Roman Intercession: the HRE joins one side of a war between two
 * *other* major powers, and may not do so while at war with either of them or
 * allied with the one it would attack (Card FAQ #34).  The Home card has no
 * other use, so playing it with no such war would silently burn it; `playCard`
 * rejects that instead.
 */
export const canPlayHolyRomanIntercession = (G: VQGame, target?: string): boolean => {
    // The effect is "join one side of a war", so a play without a chosen war
    // has nothing to resolve.  Rejecting it keeps the single-use Home card.
    if (target === undefined) return false;
    const [ally, enemy] = target.split(":");
    if (!isPower(ally) || !isPower(enemy)) return false;
    return ally !== enemy && ally !== "hre" && enemy !== "hre" && atWar(G, ally, enemy) &&
        !atWar(G, "hre", ally) && !atWar(G, "hre", enemy) && !allied(G, "hre", enemy);
};

/**
 * #2 Ottoman Tribute has no use when Spain, the HRE and Venice are all
 * unavailable (both majors allied to the Ottoman and Venice closed).  As with
 * #34 and the Virgin Queen, `playCard` rejects the Home card rather than
 * spending it for nothing, and rejects a target that is not currently offered.
 */
export const canPlayOttomanTributeEvent = (G: VQGame, target?: string): boolean => {
    // The printed card always names a threatened power, so a target is
    // required; the drawer supplies the first offered one by default.
    if (target === undefined) return false;
    return ottomanTributeTargets(G).includes(target.split(":")[0] as never);
};

/**
 * #2 Ottoman Tribute targets.  The card threatens Spain, the Holy Roman
 * Empire or Venice; the target must not already be allied with the Ottoman.
 * Venice is a minor power (it has no seat), so it is a target only while it is
 * still unaligned and its diplomacy track has not been resolved.
 */
export type OttomanTributeTarget = Power | "venice";

export const ottomanTributeTargets = (G: VQGame): OttomanTributeTarget[] => {
    const options: OttomanTributeTarget[] = (["spain", "hre"] as Power[])
        .filter((target) => !allied(G, "ottoman", target))
        // Scenario Book Card FAQ #2: the card may not be played as an event to
        // declare war on the HRE (or Venice) once that power's diplomatic
        // status was already resolved this turn.  Rule 24.6 likewise ignores a
        // second status check, so the threat would have no effect anyway.
        .filter((target) => target !== "hre" || !G.majorDiplomacyResolved?.includes("hre"));
    const venice = "venice";
    if (!G.powers.ottoman.warsMinors.includes(venice) &&
        !G.minorDiplomacyResolved.includes(venice) &&
        (!G.minorInfluenceBlocked.ottoman?.includes(venice))) {
        options.push(venice);
    }
    return options;
};

/** A major target that can choose tribute; Venice as a minor cannot. */
export const canPayOttomanTribute = (target: OttomanTributeTarget): target is Power => isPower(target) && target !== "ottoman";

/** The non-Home cards and treasures a power could hand over as tribute. */
export const tributeAssets = (G: VQGame, power: Power): {cards: string[]; treasures: Treasure[]} => ({
    cards: losableHandCards(G, power),
    treasures: G.powers[power].treasures,
});

/**
 * Applies the #2 war threat to a target that cannot (or will not) pay.
 * Venice is handled as a minor declaration of war, including the diplomatic
 * status check the rules trigger whenever a war starts in the Action Phase.
 */
export const declareOttomanTributeWar = (G: VQGame, ctx: Ctx, target: OttomanTributeTarget): void => {
    if (target === "venice") {
        if (!G.powers.ottoman.warsMinors.includes("venice")) {
            G.powers.ottoman.warsMinors.push("venice");
            pushLog(G, `${powerLabel("ottoman")} declares war on venice.`);
        }
        if (!G.minorInfluenceBlocked.ottoman.includes("venice")) G.minorInfluenceBlocked.ottoman.push("venice");
        delete G.powers.ottoman.influence.venice;
        delete G.minorInfluenceDefaults.ottoman.venice;
        // Rule 9.4 step 4: the power that wins this status check may intervene
        // on Venice's behalf (ally + war with the Ottoman) or choose isolation.
        resolveMinorDiplomacy(G, ctx, "venice", {exclude: ["ottoman"], intervention: "ottoman"});
        return;
    }
    // Rule 24.6: starting a war evaluates the target's diplomatic status.
    // A declaration of war from `declareWar` resolves the unseated HRE (or
    // Ottoman) first; the tribute threat must do the same, with the Ottoman
    // as the aggressor so it is dropped from the competing powers.
    if (G.majorInfluence?.[target] && ownerOf(G, target) === undefined) {
        resolveMajorDiplomacy(G, ctx, target, "ottoman");
    }
    setWar(G, "ottoman", target, ctx);
};

export const friendlyController = (G: VQGame, p: Power, owner: Controller): boolean => {
    if (owner === p) return true;
    if (isPower(owner)) return friendly(G, p, owner);
    if (owner === "independent") return false;
    return G.powers[p].alliedMinors.includes(owner as never);
};

/**
 * The major power whose seat decides for a controller (rule 24.3).  An active
 * minor's units are moved, fought and retreated by its allied major, while an
 * unaligned minor, an independent stack and a deactivated major have no seat
 * at all.  Naval combat uses this wherever a Controller can be a combatant but
 * only a major power owns cards, science bonuses or a player seat.
 */
export const seatedMajor = (G: VQGame, controller: Controller | undefined): Power | undefined => {
    if (controller === undefined) return undefined;
    if (isPower(controller)) return ownerOf(G, controller) === undefined ? undefined : controller;
    if (controller === "independent") return undefined;
    const ally = minorAlly(G, controller as MinorPower);
    return ally !== undefined && ownerOf(G, ally) !== undefined ? ally : undefined;
};

/** Player seat that answers for a controller, if any. */
export const seatOwnerOf = (G: VQGame, controller: Controller | undefined): string | undefined => {
    const major = seatedMajor(G, controller);
    return major === undefined ? undefined : ownerOf(G, major);
};

/**
 * The major a controller belongs to for shared attributes (science bonuses,
 * Combat cards, allied minors), whether or not that major currently has a seat.
 */
export const alliedMajor = (G: VQGame, controller: Controller): Power | undefined =>
    isPower(controller) ? controller :
        controller === "independent" ? undefined : minorAlly(G, controller as MinorPower);

/**
 * Sorting key for "impulse order" when the list can hold minors (rule 24.3:
 * a minor has no impulse of its own, so it acts with its allied major and
 * sorts right after that major's own stacks).
 */
export const controllerImpulse = (G: VQGame, controller: Controller): number => {
    if (isPower(controller)) return POWER_INDEX[controller] * 10;
    if (controller === "independent") return (POWERS.length + MINOR_POWERS.length) * 10;
    const ally = minorAlly(G, controller as MinorPower);
    const base = (ally === undefined ? POWERS.length : POWER_INDEX[ally]) * 10;
    return base + 1 + MINOR_POWERS.indexOf(controller as MinorPower);
};

/**
 * Rule 12.1: an LOC may start from "a home space for that power or one of its
 * allies (this even includes home spaces of minor powers allied to your major
 * power allies)".  A minor power is friendly when the active power is allied
 * to it directly, or when it is allied to one of the active power's major
 * allies.
 */
export const friendlyHomeController = (G: VQGame, p: Power, owner: Controller): boolean => {
    if (friendlyController(G, p, owner)) return true;
    if (isPower(owner) || owner === "independent") return false;
    return POWERS.some((ally) => ally !== p && friendly(G, p, ally) && G.powers[ally].alliedMinors.includes(owner as never));
};

/**
 * Rule 9.4: when two major powers become at war during the Action Phase and
 * both have naval units in the same sea zone, they fight an immediate naval
 * battle with the power earlier in Impulse Order as attacker.  The battles are
 * queued and drained by the settlement flow once the triggering action has
 * finished, so they cannot overwrite a pending interception or response window.
 */
const queueImmediateWarBattles = (G: VQGame, a: Power, b: Power, ctx?: Ctx): void => {
    if (ctx?.phase !== "action" || !isPower(a) || !isPower(b) || a === b) return;
    const hasFleet = (power: Power, zone: SeaZoneID): boolean =>
        navalCount(G.seaZones[zone].naval[power]) > 0 ||
        (power === "spain" && G.armada?.location === zone);
    const attacker = POWER_INDEX[a] < POWER_INDEX[b] ? a : b;
    const defender = attacker === a ? b : a;
    for (const zone of SEA_ZONES) {
        if (!hasFleet(a, zone.id) || !hasFleet(b, zone.id)) continue;
        const queue = G.pendingWarNavalBattles ?? [];
        if (queue.some((entry) => entry.attacker === attacker && entry.defender === defender &&
            entry.location === zone.id)) continue;
        queue.push({attacker, defender, location: zone.id});
        G.pendingWarNavalBattles = queue;
    }
};

export const setWar = (G: VQGame, a: Power, b: Power, ctx?: Ctx): void => {
    const wasAtWar = atWar(G, a, b);
    if (!G.powers[a].wars.includes(b)) {
        G.powers[a].wars.push(b);
    }
    if (!G.powers[b].wars.includes(a)) {
        G.powers[b].wars.push(a);
    }
    G.powers[a].allies = G.powers[a].allies.filter((x) => x !== b);
    G.powers[b].allies = G.powers[b].allies.filter((x) => x !== a);
    pushLog(G, `${powerLabel(a)} declares war on ${powerLabel(b)}.`);
    if (!wasAtWar) queueImmediateWarBattles(G, a, b, ctx);
};

export const clearWar = (G: VQGame, a: Power, b: Power): void => {
    G.powers[a].wars = G.powers[a].wars.filter((x) => x !== b);
    G.powers[b].wars = G.powers[b].wars.filter((x) => x !== a);
    pushLog(G, `${powerLabel(a)} and ${powerLabel(b)} make peace.`);
    if (G.morisco !== undefined && !atWar(G, "ottoman", "spain")) clearMorisco(G);
};

/**
 * Major-power DOW costs, transcribed from the printed Diplomatic Status Chart
 * on the PAC3 card (cross-referencing the two powers).  The England-Spain box
 * reads "See Notes" because rule 9.5 gives it a variable cost; `warCost` handles
 * that pair separately.
 */
const WAR_COST: Record<string, number> = {
    "england-france": 3,
    "england-hre": 3,
    "england-ottoman": 2,
    "england-protestant": 4,
    "france-hre": 3,
    "france-ottoman": 2,
    "france-protestant": 1,
    "france-spain": 3,
    "hre-ottoman": 2,
    "hre-protestant": 2,
    "hre-spain": 4,
    "ottoman-protestant": 2,
    "ottoman-spain": 2,
    "protestant-spain": 1,
};

/**
 * DOW cost against each minor power, straight from the same printed chart.
 * `undefined` means the chart shows "N/A" or "Possible Ally": the errata's
 * chart key says a Possible Ally may be influenced diplomatically but "may not
 * declare war", so both entries forbid a declaration.  The Ottoman's Papacy
 * box reads "Tutorial only via OTTOMAN TRIBUTE", which is not a Diplomacy-phase
 * declaration either.
 */
const MINOR_WAR_COST: Record<Power, Partial<Record<MinorPower, number>>> = {
    ottoman: {portugal: 1, venice: 1},
    spain: {portugal: 2},
    england: {ireland: 1},
    france: {portugal: 2},
    hre: {},
    protestant: {},
};

/** Printed DOW cost against a minor, or undefined when the chart forbids it. */
export const minorWarCost = (G: VQGame, p: Power, minor: MinorPower): number | undefined =>
    G.scenario === "tutorial" && p === "ottoman" && minor === "papacy"
        ? undefined
        : MINOR_WAR_COST[p]?.[minor];

export const warCost = (G: VQGame, a: Power, b: Power): number => {
    if ((a === "england" && b === "spain") || (a === "spain" && b === "england")) {
        // Rule 9.5 with the PAC3 chart: -2 while Mary is captured but not yet
        // executed, -3 once she is executed.  The two are not cumulative.
        const maryReduction = G.maryExecuted === true ? 3 : G.espionage?.mary === "captured" ? 2 : 0;
        return Math.max(1, G.doWCostEnglandSpain - (G.elizabethExcommunicated ? 2 : 0) - maryReduction);
    }
    return WAR_COST[[a, b].sort().join("-")] ?? 2;
};

/**
 * Scenario Book pp. 7 and 10 (with the p. 10 errata): the Campaign forbids
 * ending either starting war during Turn 1 negotiations, and the Tournament
 * forbids ending only the Ottoman-Spanish war during Turn 3 negotiations.  The
 * lock applies to the scenario's first turn alone.
 */
export const peaceLockedThisTurn = (G: VQGame, a: Power, b: Power): boolean => {
    const scenario = scenarioSetup(G.scenario, playerCount(G));
    if (G.year !== scenario.startTurn) return false;
    return (scenario.peaceLock ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
};

export const canDeclareWar = (G: VQGame, a: Power, b: Power): boolean => {
    if (a === b || samePlayer(G, a, b) || atWar(G, a, b) || allied(G, a, b)) {
        return false;
    }
    // Rule 9.2 forbids Spain and the Protestant from *allying*, not from going
    // to war.  They may declare war on each other (and do when the Catholic
    // League forms), so no extra restriction belongs here.
    if (G.peaceMadeThisPhase?.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) {
        return false;
    }
    return true;
};

/**
 * Powers whose victory in a diplomatic check would deactivate the target
 * major power instead of taking control of it (Scenario Book p. 13).
 */
const majorDeactivatePowers = (target: Power): Power[] =>
    target === "ottoman" ? ["spain"] : target === "hre" ? ["ottoman"] : [];

/** Scenario Book p. 14: deactivating the HRE also deactivates these allies. */
const HRE_DEACTIVATION_MINORS: MinorPower[] = ["papacy", "venice", "ireland"];

type MinorHome = (typeof SPACES)[number];

/** Nearest home space by printed map position; ties break by space id. */
const nearestHomeSpace = (from: string, candidates: MinorHome[]): MinorHome | undefined => {
    const origin = SPACE_BY_ID[from];
    if (origin === undefined) return undefined;
    // Prefer graph distance (printed adjacency) when available; fall back to
    // Euclidean only as a tie-break proxy for disconnected candidates.
    const graphDist = (id: string): number => {
        const d = landDistance(from, id);
        return d ?? Number.POSITIVE_INFINITY;
    };
    return [...candidates].sort((first, second) => {
        const gd = graphDist(first.id) - graphDist(second.id);
        if (gd !== 0 && Number.isFinite(gd)) return gd;
        return Math.hypot(first.lon - origin.lon, first.lat - origin.lat) -
            Math.hypot(second.lon - origin.lon, second.lat - origin.lat) ||
            first.id.localeCompare(second.id);
    })[0];
};

/** Sea-zone hops from a space or sea zone to a port (sea zones count as spaces). */
const navalDistanceToPort = (from: string, port: string): number | undefined => {
    if (from === port) return 0;
    const startZones = isSeaZone(from) ? [from as SeaZoneID] : portZones(from);
    let nearest: number | undefined;
    for (const zone of startZones) {
        const distance = winterNavalDistance(zone, port);
        if (distance !== undefined && (nearest === undefined || distance < nearest)) nearest = distance;
    }
    return nearest;
};

/** Map point of a space or sea zone (sea zones use their printed label). */
const mapPoint = (id: string): {lon: number; lat: number} | undefined => {
    const space = SPACE_BY_ID[id];
    if (space !== undefined) return space;
    const zone = SEA_ZONE_BY_ID[id];
    return zone === undefined ? undefined : {lon: zone.label[0], lat: zone.label[1]};
};

const nearestMinorHomePort = (G: VQGame, minor: MinorPower, from: string): MinorHome | undefined => {
    const origin = mapPoint(from);
    return SPACES.filter((def) => spaceHomes(def).includes(minor) && G.spaces[def.id].control === minor && isPort(def.id))
        .map((def) => ({
            def,
            distance: navalDistanceToPort(from, def.id),
            geographic: origin === undefined ? Number.POSITIVE_INFINITY :
                Math.hypot(def.lon - origin.lon, def.lat - origin.lat),
        }))
        .filter((entry): entry is {def: MinorHome; distance: number; geographic: number} => entry.distance !== undefined)
        .sort((first, second) => first.distance - second.distance ||
            first.geographic - second.geographic || first.def.id.localeCompare(second.def.id))[0]?.def;
};

/** Nearest friendly-controlled port for a displaced major (rule 12.5). */
const nearestFriendlyPortFromSpace = (G: VQGame, owner: Power, from: string): string | undefined => {
    const origin = mapPoint(from);
    return SPACES.filter((def) => isPort(def.id) && friendlyControlled(G, owner, def.id))
        .map((def) => ({
            def,
            distance: navalDistanceToPort(from, def.id),
            geographic: origin === undefined ? Number.POSITIVE_INFINITY :
                Math.hypot(def.lon - origin.lon, def.lat - origin.lat),
        }))
        .filter((entry): entry is {def: MinorHome; distance: number; geographic: number} => entry.distance !== undefined)
        .sort((first, second) => first.distance - second.distance ||
            first.geographic - second.geographic || first.def.id.localeCompare(second.def.id))[0]?.def.id;
};

/**
 * Rule 12.5: a displaced unit moves to the nearest friendly-controlled
 * fortified space, counting sea zones as spaces and ignoring intervening
 * control.
 */
const nearestFriendlyFortifiedFrom = (G: VQGame, owner: Power, from: string): string | undefined => {
    const origin = mapPoint(from);
    return SPACES.filter((def) => def.id !== from && friendlyControlled(G, owner, def.id) && isFortifiedSpace(G, def.id))
        .map((def) => ({
            def,
            distance: winterDistance(from, def.id),
            geographic: origin === undefined ? Number.POSITIVE_INFINITY :
                Math.hypot(def.lon - origin.lon, def.lat - origin.lat),
        }))
        .filter((entry): entry is {def: MinorHome; distance: number; geographic: number} => entry.distance !== undefined)
        .sort((first, second) => first.distance - second.distance ||
            first.geographic - second.geographic || first.def.id.localeCompare(second.def.id))[0]?.def.id;
};

const moveLandStack = (G: VQGame, from: string, to: string, owner: Controller): void => {
    const source = G.spaces[from].land[owner];
    if (source === undefined) return;
    const target = ensureLand(G, to, owner);
    addLandStackCounts(target, source, {controller: owner, sourceLocation: from, targetLocation: to});
    delete G.spaces[from].land[owner];
};

const moveNavalStack = (G: VQGame, from: string, to: string, owner: Controller): void => {
    const source = navalStateAt(G, from).naval[owner];
    if (source === undefined) return;
    const provenance = navalSourcesOfStack(from, owner, source).map((entry) => ({...entry}));
    delete navalStateAt(G, from).naval[owner];
    for (const entry of provenance) {
        for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
            if (entry[kind] > 0) addNavalUnitsWithSource(G, to, owner, kind, entry[kind], entry.owner, entry.origin);
        }
    }
};

const stackLeaders = (G: VQGame, location: string, owner: Power, kind: "army" | "naval"): string[] =>
    navalStateAt(G, location).leaders.filter((id) =>
        LEADER_BY_ID[id]?.power === owner && LEADER_BY_ID[id]?.kind === kind);

/**
 * Scenario Book p. 14 / rule 24.4: deactivating the HRE also deactivates the
 * Papacy, Venice or Ireland when they are its minor allies.  Their land units
 * return to the nearest friendly-controlled fortified home space (or the
 * nearest unfortified home space); naval units return to the nearest friendly-
 * controlled home port.  Units with no legal destination are eliminated.
 */
const returnCascadedMinorUnits = (G: VQGame, minor: MinorPower): void => {
    const homes = SPACES.filter((def) => spaceHomes(def).includes(minor) && G.spaces[def.id].control === minor);
    const fortifiedHomes = homes.filter((def) => isFortifiedSpace(G, def.id));
    for (const def of SPACES) {
        const stack = G.spaces[def.id].land[minor];
        if (stack === undefined || landCount(stack) === 0) continue;
        const destination = nearestHomeSpace(def.id, fortifiedHomes.length > 0 ? fortifiedHomes : homes);
        if (destination === undefined) {
            delete G.spaces[def.id].land[minor];
            pushLog(G, `${controllerLabel(minor)} land units in ${SPACE_BY_ID[def.id].name} are eliminated (no friendly home space).`);
            continue;
        }
        if (destination.id === def.id) continue;
        moveLandStack(G, def.id, destination.id, minor);
        pushLog(G, `${controllerLabel(minor)} land units return from ${SPACE_BY_ID[def.id].name} to ${SPACE_BY_ID[destination.id].name}.`);
    }
    for (const def of SPACES) {
        const stack = G.spaces[def.id].naval[minor];
        if (stack === undefined || navalCount(stack) === 0) continue;
        const destination = nearestMinorHomePort(G, minor, def.id);
        if (destination === undefined) {
            delete G.spaces[def.id].naval[minor];
            pushLog(G, `${controllerLabel(minor)} naval units in ${SPACE_BY_ID[def.id].name} are eliminated (no friendly home port).`);
            continue;
        }
        if (destination.id === def.id) continue;
        moveNavalStack(G, def.id, destination.id, minor);
        pushLog(G, `${controllerLabel(minor)} naval units return from ${SPACE_BY_ID[def.id].name} to ${SPACE_BY_ID[destination.id].name}.`);
    }
    for (const zone of SEA_ZONES) {
        const stack = G.seaZones[zone.id].naval[minor];
        if (stack === undefined || navalCount(stack) === 0) continue;
        const destination = nearestMinorHomePort(G, minor, zone.id);
        if (destination === undefined) {
            delete G.seaZones[zone.id].naval[minor];
            pushLog(G, `${controllerLabel(minor)} naval units in ${zone.name} are eliminated (no friendly home port).`);
            continue;
        }
        moveNavalStack(G, zone.id, destination.id, minor);
        pushLog(G, `${controllerLabel(minor)} naval units return from ${zone.name} to ${SPACE_BY_ID[destination.id].name}.`);
    }
};

/**
 * FAQ #74 (Scottish Lords Rebel): displace every land and naval unit in the
 * given spaces that is not friendly to the power that won the diplomatic
 * check.  Land units (with their army leaders) move to the nearest friendly-
 * controlled fortified space and naval units (with their naval leaders) to the
 * nearest friendly-controlled port.  Units with no legal destination are
 * eliminated and their leaders return to the pool.
 */
export const displaceNonFriendlyUnits = (G: VQGame, winner: Power, spaceIds: string[], includeAllies = false): void => {
    for (const id of spaceIds) {
        const space = G.spaces[id];
        if (space === undefined) continue;
        const controllers = new Set<Controller>([
            ...Object.keys(space.land),
            ...Object.keys(space.naval),
        ] as Controller[]);
        for (const controller of controllers) {
            if (includeAllies ? controller === winner : friendlyController(G, winner, controller)) continue;
            const owner = isPower(controller) ? controller :
                controller === "independent" ? undefined : minorAlly(G, controller);
            const land = space.land[controller];
            const naval = space.naval[controller];
            if (owner === undefined) {
                if (land !== undefined) delete space.land[controller];
                if (naval !== undefined) delete space.naval[controller];
                pushLog(G, `${controllerLabel(controller)} units in ${SPACE_BY_ID[id].name} are eliminated (no friendly power).`);
                continue;
            }
            if (land !== undefined && landCount(land) > 0) {
                const destination = nearestFriendlyFortifiedFrom(G, owner, id);
                const leaders = isPower(controller) ? stackLeaders(G, id, controller, "army") : [];
                if (destination !== undefined) {
                    moveLandStack(G, id, destination, controller);
                    if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                    pushLog(G, `${controllerLabel(controller)} land units withdraw from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
                } else {
                    delete space.land[controller];
                    if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                    pushLog(G, `${controllerLabel(controller)} land units in ${SPACE_BY_ID[id].name} are eliminated (no friendly fortified space).`);
                }
            }
            if (naval !== undefined && navalCount(naval) > 0) {
                const destination = nearestFriendlyPortFromSpace(G, owner, id);
                const leaders = isPower(controller) ? stackLeaders(G, id, controller, "naval") : [];
                if (destination !== undefined) {
                    moveNavalStack(G, id, destination, controller);
                    if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                    pushLog(G, `${controllerLabel(controller)} naval units withdraw from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
                } else {
                    delete space.naval[controller];
                    if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                    pushLog(G, `${controllerLabel(controller)} naval units in ${SPACE_BY_ID[id].name} are eliminated (no friendly port).`);
                }
            }
        }
    }
};

/**
 * Rule 24.4 displacement: after the former ally's control markers leave a
 * minor home space, units of other powers there move to the nearest friendly-
 * controlled fortified space (land) or port (naval).  The HRE's own units are
 * left for the ordinary deactivation relocation below.  Units without a legal
 * destination are removed (and any leaders return to the pool).
 */
const displaceFromHreMinorHomes = (G: VQGame, homeSpaces: string[], cascaded: Set<MinorPower>): void => {
    for (const id of homeSpaces) {
        const space = G.spaces[id];
        const controllers = new Set<Controller>([
            ...Object.keys(space.land),
            ...Object.keys(space.naval),
        ] as Controller[]);
        for (const controller of controllers) {
            // Independent units are not a power and the HRE's own units are
            // relocated by the ordinary deactivation pass below.  The units of
            // the cascaded minors are sent home by returnCascadedMinorUnits.
            if (controller === "independent" || controller === "hre" ||
                (!isPower(controller) && cascaded.has(controller))) continue;
            const owner = isPower(controller) ? controller : minorAlly(G, controller);
            const land = space.land[controller];
            const naval = space.naval[controller];
            if (owner === undefined) {
                if (land !== undefined) delete space.land[controller];
                if (naval !== undefined) delete space.naval[controller];
                pushLog(G, `${controllerLabel(controller)} units in ${SPACE_BY_ID[id].name} are eliminated (no friendly power).`);
                continue;
            }
            if (land !== undefined && landCount(land) > 0) {
                const destination = nearestFriendlyFortifiedFrom(G, owner, id);
                const leaders = isPower(controller) ? stackLeaders(G, id, controller, "army") : [];
                if (destination !== undefined) {
                    moveLandStack(G, id, destination, controller);
                    if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                    pushLog(G, `${controllerLabel(controller)} land units are displaced from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
                } else {
                    delete space.land[controller];
                    if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                    pushLog(G, `${controllerLabel(controller)} land units in ${SPACE_BY_ID[id].name} are eliminated (no friendly fortified space).`);
                }
            }
            if (naval !== undefined && navalCount(naval) > 0) {
                const destination = nearestFriendlyPortFromSpace(G, owner, id);
                const leaders = isPower(controller) ? stackLeaders(G, id, controller, "naval") : [];
                if (destination !== undefined) {
                    moveNavalStack(G, id, destination, controller);
                    if (leaders.length > 0) moveLeaders(G, id, destination, leaders);
                    pushLog(G, `${controllerLabel(controller)} naval units are displaced from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[destination].name}.`);
                } else {
                    delete space.naval[controller];
                    if (leaders.length > 0) moveLeaders(G, id, "pool", leaders);
                    pushLog(G, `${controllerLabel(controller)} naval units in ${SPACE_BY_ID[id].name} are eliminated (no friendly port).`);
                }
            }
        }
    }
};


export const settleActivatedMajorVp = (G: VQGame, only?: Power): void => {
    for (const power of POWERS) {
        if (only !== undefined && power !== only) continue;
        const activation = G.activatedMajors?.[power];
        if (!activation) continue;
        const change = Math.trunc((powerVp(G, power) - activation.baseline) / 2);
        if (change === 0) continue;
        addVp(G, activation.ally, change);
        activation.baseline += change * 2;
        pushLog(G, `${powerLabel(activation.ally)} receives ${change} VP from ${powerLabel(power)}.`);
    }
};

export const deactivateMajor = (G: VQGame, power: Power): void => {
    if (!G.activatedMajors?.[power]) return;
    settleActivatedMajorVp(G, power);
    delete G.activatedMajors[power];
    for (const other of POWERS) {
        G.powers[other].wars = G.powers[other].wars.filter((enemy) => enemy !== power);
        G.powers[other].allies = G.powers[other].allies.filter((ally) => ally !== power);
    }
    const state = G.powers[power];
    state.wars = [];
    state.allies = [];
    state.influence = {};
    for (const card of state.cards) discardCard(G, power, card, false);
    state.cards = [];
    // Scenario Book p. 14: all cards and treasures in the deactivating power's
    // hand are immediately discarded (rule 24.4 / Activated Major Deactivation).
    if (state.treasures.length > 0) {
        pushLog(G, `${powerLabel(power)} discards ${state.treasures.length} treasure(s).`);
        discardTreasure(G, ...state.treasures);
        state.treasures = [];
    }
    state.cp = 0;
    // Scenario Book Errata, Deactivation: "Remove all +1 Card and -1 Card
    // markers from this deactivating power's Power Card."  `cardModifier`
    // carries the per-turn markers and `marriageCardModifier` the ones from
    // marriage, Sack, Council of Troubles and similar cards.
    state.cardModifier = 0;
    state.marriageCardModifier = 0;
    // A deactivated major has no controlling seat and no cards, so it cannot
    // take an impulse.  If it was mid-impulse the Action Phase has to move on
    // (see `turnEnd`, which skips a deactivated `activePower`), and a deactivated
    // power must never block passing for whoever acts next either.
    state.cardPlayed = false;
    state.passed = false;
    state.treasurePlayed = false;
    state.actionsThisImpulse = [];
    state.cardActionCount = undefined;
    state.cardRestriction = undefined;
    G.majorDiplomacyResolved ??= [];
    if (!G.majorDiplomacyResolved.includes(power)) G.majorDiplomacyResolved.push(power);
    if (power === "hre") {
        const cascaded = new Set<MinorPower>();
        const freedHomeSpaces: string[] = [];
        for (const minor of state.alliedMinors) {
            for (const def of SPACES.filter((space) => spaceHomes(space).includes(minor))) {
                if (G.spaces[def.id].control === power) {
                    G.spaces[def.id].control = minor;
                    freedHomeSpaces.push(def.id);
                }
            }
            if (HRE_DEACTIVATION_MINORS.includes(minor)) {
                cascaded.add(minor);
                pushLog(G, `${minor} is deactivated with the Holy Roman Empire.`);
            }
        }
        state.alliedMinors = [];
        // Rule 24.4: first displace other powers from the home spaces whose
        // HRE control marker was just removed, then send the deactivated
        // minor powers' own units home (or eliminate them).
        displaceFromHreMinorHomes(G, freedHomeSpaces, cascaded);
        for (const minor of cascaded) returnCascadedMinorUnits(G, minor);
    }
    for (const def of SPACES) {
        for (const other of POWERS) {
            const relocate = other === power || G.spaces[def.id].control === power;
            if (!relocate) continue;
            const space = G.spaces[def.id];
            if (space.land[other]) {
                const destinations = SPACES.filter((candidate) => spaceHomes(candidate).includes(other) &&
                    G.spaces[candidate.id].control === other && isFortifiedSpace(G, candidate.id));
                const destination = destinations.sort((first, second) =>
                    Math.hypot(first.lon - def.lon, first.lat - def.lat) - Math.hypot(second.lon - def.lon, second.lat - def.lat))[0];
                if (destination && destination.id !== def.id) {
                    const target = ensureLand(G, destination.id, other);
                    const source = space.land[other]!;
                    addLandStackCounts(target, source, {controller: other, sourceLocation: def.id, targetLocation: destination.id});
                    delete space.land[other];
                    moveLeaders(G, def.id, destination.id, space.leaders.filter((id) => LEADER_BY_ID[id]?.power === other && leaderIsArmy(id)));
                }
            }
            if (space.naval[other]) {
                const destination = SPACES.find((candidate) => spaceHomes(candidate).includes(other) && candidate.id !== def.id &&
                    G.spaces[candidate.id].control === other && isPort(candidate.id));
                if (destination) {
                    const target = ensureNaval(G, destination.id, other);
                    for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) target[kind] += space.naval[other]![kind];
                    delete space.naval[other];
                    moveLeaders(G, def.id, destination.id, space.leaders.filter((id) => LEADER_BY_ID[id]?.power === other && leaderIsNaval(id)));
                }
            }
        }
    }
    for (const zone of SEA_ZONES) {
        const source = G.seaZones[zone.id].naval[power];
        if (!source) continue;
        const destination = nearestFriendlyPort(G, power, zone.id);
        if (destination) {
            const target = ensureNaval(G, destination, power);
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) target[kind] += source[kind];
            moveLeaders(G, zone.id, destination, G.seaZones[zone.id].leaders.filter((id) => LEADER_BY_ID[id]?.power === power));
        }
        delete G.seaZones[zone.id].naval[power];
    }
    pushLog(G, `${powerLabel(power)} is deactivated.`);
};

export const activateMajor = (G: VQGame, ctx: Ctx, power: Power, ally: Power, options: {war?: Power; defense?: Power} = {}): boolean => {
    if (!canActivateMajor(G, power) || isActivatedMajor(G, ally) || ownerOf(G, ally) === undefined || power === ally) return false;
    if (options.war && (samePlayer(G, ally, options.war) || options.war === power)) return false;
    deactivateMajor(G, power);
    G.activatedMajors![power] = {ally, baseline: powerVp(G, power)};
    G.majorDiplomacyResolved ??= [];
    if (!G.majorDiplomacyResolved.includes(power)) G.majorDiplomacyResolved.push(power);
    G.powers[power].influence = {...G.minorInfluenceDefaults[power]};
    if (options.defense && !samePlayer(G, ally, options.defense)) setWar(G, ally, options.defense, ctx);
    if (options.war) setWar(G, power, options.war, ctx);
    const cap = Math.max(0, ...participatingPowers(G).filter((other) => other !== power).map((other) => handCount(G, other)));
    const count = Math.min(drawCount(G, power), cap, options.war ? handCount(G, options.war) : Infinity);
    drawCards(G, ctx, power, count);
    pushLog(G, `${powerLabel(power)} is activated by ${powerLabel(ally)} and draws ${count} cards.`);
    return true;
};

export const resolveMajorDiplomacy = (G: VQGame, ctx: Ctx, target: Power, aggressor?: Power): void => {
    if (!G.majorInfluence?.[target] || G.majorDiplomacyResolved?.includes(target)) return;
    if (G.scenario === "tutorial" && target !== "hre") return;
    // Scenario Book p. 13: a declaration of war forces a status check, but the
    // declarer and every "Deactivate" power are removed from the candidates so
    // the winner becomes the new controlling ally.  The Deactivate powers stay
    // eligible for ordinary event-driven checks.
    const deactivators = aggressor === undefined ? [] : majorDeactivatePowers(target);
    const candidates = POWERS.filter((power) => power !== target && power !== aggressor &&
        !deactivators.includes(power) &&
        G.majorInfluence![target]![power] !== undefined &&
        (ownerOf(G, power) !== undefined || (G.scenario === "tutorial" && power === "ottoman")));
    involve(ctx, target, ...candidates);
    const results = candidates.map((power) => ({power, result: die(ctx) + (G.majorInfluence![target]![power] ?? 0)}))
        .sort((first, second) => second.result - first.result || POWERS.indexOf(first.power) - POWERS.indexOf(second.power));
    if (!results.length) return;
    const winner = results[0].power;
    G.majorDiplomacyResolved ??= [];
    G.majorDiplomacyResolved.push(target);
    pushLog(G, `${powerLabel(target)} diplomacy: ${results.map((entry) => `${powerLabel(entry.power)} ${entry.result}`).join("; ")}.`);
    const deactivate = majorDeactivatePowers(target).includes(winner);
    if (G.scenario === "tutorial") {
        G.tutorialHreAlly = deactivate ? undefined : "spain";
        return;
    }
    if (deactivate) {
        deactivateMajor(G, target);
        return;
    }
    if (G.activatedMajors?.[target]?.ally === winner) return;
    G.pendingActivation = {power: target, ally: winner, aggressor};
    eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, winner)!]: "activateMajor"}});
};

export const declareWar = (G: VQGame, a: Power, b: Power): boolean => {
    if (!canDeclareWar(G, a, b)) {
        return false;
    }
    setWar(G, a, b);
    return true;
};

// --------------------------------------------------------------------------
// Controlled spaces, keys, VP and religion
// --------------------------------------------------------------------------

export const controlled = (G: VQGame, p: Power, space: string): boolean => {
    const s = G.spaces[space];
    return s !== undefined && s.control === p;
};

export const friendlyControlled = (G: VQGame, p: Power, space: string): boolean => {
    const s = G.spaces[space];
    if (s === undefined) {
        return false;
    }
    return s.control === p || (isPower(s.control) && allied(G, p, s.control)) ||
        (!isPower(s.control) && s.control !== "independent" && G.powers[p].alliedMinors.includes(s.control));
};

// --------------------------------------------------------------------------
// Counter provenance (Protestant split pool, 23.6, and naval loans, 9.2)
// --------------------------------------------------------------------------

/** Protestant counters are Huguenot in France and Dutch in the Netherlands. */
export const protestantOriginForSpace = (location?: string): ProtestantOrigin =>
    location !== undefined && SPACE_BY_ID[location]?.area === "netherlands" ? "dutch" : "huguenot";

const landSourceTotal = (source: LandSource): number =>
    source.regular + source.merc + source.cav;

const navalSourceTotal = (source: NavalSource): number =>
    source.galley + source.galleon + source.racebuilt + source.corsair;

const emptyLandSource = (owner: Controller, origin?: ProtestantOrigin): LandSource => ({
    owner,
    ...(origin !== undefined ? {origin} : {}),
    regular: 0,
    merc: 0,
    cav: 0,
});

const emptyNavalSource = (owner: Controller, origin?: ProtestantOrigin): NavalSource => ({
    owner,
    ...(origin !== undefined ? {origin} : {}),
    galley: 0,
    galleon: 0,
    racebuilt: 0,
    corsair: 0,
});

const implicitLandSource = (location: string | undefined, controller: Controller, stack: LandStack): LandSource => {
    if (controller === "protestant") {
        return {owner: "protestant", origin: protestantOriginForSpace(location),
            regular: stack.regular, merc: stack.merc, cav: stack.cav};
    }
    return {owner: controller, regular: stack.regular, merc: stack.merc, cav: stack.cav};
};

const implicitNavalSource = (location: string | undefined, controller: Controller, stack: NavalStack): NavalSource => {
    if (controller === "protestant") {
        return {owner: "protestant", origin: protestantOriginForSpace(location),
            galley: stack.galley, galleon: stack.galleon, racebuilt: stack.racebuilt, corsair: stack.corsair};
    }
    return {owner: controller, galley: stack.galley, galleon: stack.galleon,
        racebuilt: stack.racebuilt, corsair: stack.corsair};
};

/** Read a stack's provenance without mutating the state. */
export const landSourcesOfStack = (
    location: string | undefined, controller: Controller, stack: LandStack,
): LandSource[] =>
    stack.sources !== undefined ? stack.sources : [implicitLandSource(location, controller, stack)];

/** Read a naval stack's provenance without mutating the state. */
export const navalSourcesOfStack = (
    location: string | undefined, controller: Controller, stack: NavalStack,
): NavalSource[] =>
    stack.sources !== undefined ? stack.sources : [implicitNavalSource(location, controller, stack)];

const writeLandSources = (stack: LandStack, controller: Controller, sources: LandSource[]): void => {
    const clean = sources.filter((source) => landSourceTotal(source) > 0);
    if (clean.length === 0 ||
        (clean.length === 1 && clean[0].owner === controller && clean[0].origin === undefined)) {
        delete stack.sources;
    } else {
        stack.sources = clean;
    }
};

const writeNavalSources = (stack: NavalStack, controller: Controller, sources: NavalSource[]): void => {
    const clean = sources.filter((source) => navalSourceTotal(source) > 0);
    if (clean.length === 0 ||
        (clean.length === 1 && clean[0].owner === controller && clean[0].origin === undefined)) {
        delete stack.sources;
    } else {
        stack.sources = clean;
    }
};

const mergeLandSourceInto = (sources: LandSource[], incoming: LandSource): LandSource[] => {
    if (landSourceTotal(incoming) === 0) return sources;
    const existing = sources.find((source) =>
        source.owner === incoming.owner && source.origin === incoming.origin);
    if (existing !== undefined) {
        existing.regular += incoming.regular;
        existing.merc += incoming.merc;
        existing.cav += incoming.cav;
    } else {
        sources.push({...incoming});
    }
    return sources;
};

const mergeNavalSourceInto = (sources: NavalSource[], incoming: NavalSource): NavalSource[] => {
    if (navalSourceTotal(incoming) === 0) return sources;
    const existing = sources.find((source) =>
        source.owner === incoming.owner && source.origin === incoming.origin);
    if (existing !== undefined) {
        existing.galley += incoming.galley;
        existing.galleon += incoming.galleon;
        existing.racebuilt += incoming.racebuilt;
        existing.corsair += incoming.corsair;
    } else {
        sources.push({...incoming});
    }
    return sources;
};

/**
 * Add newly created land counters and tag their provenance.  Moving existing
 * counters uses {@link takeLandUnitsFromStack} plus this helper with the
 * removed source, so the counter's origin and pool owner never drift.
 */
export const addLandUnitsWithSource = (
    G: VQGame,
    location: string,
    controller: Controller,
    kind: "regular" | "merc" | "cav",
    n: number,
    sourceOwner: Controller = controller,
    origin?: ProtestantOrigin,
): void => {
    if (n <= 0) return;
    const stack = ensureLand(G, location, controller);
    const resolvedOrigin = sourceOwner === "protestant"
        ? (origin ?? protestantOriginForSpace(location))
        : undefined;
    if (stack.sources === undefined && sourceOwner === controller &&
        controller !== "protestant" && resolvedOrigin === undefined) {
        stack[kind] += n;
        return;
    }
    const working = stack.sources !== undefined
        ? stack.sources
        : [controller === "protestant"
            ? implicitLandSource(location, controller, stack)
            : {owner: controller, regular: stack.regular, merc: stack.merc, cav: stack.cav}];
    const added = emptyLandSource(sourceOwner, resolvedOrigin);
    added[kind] = n;
    stack[kind] += n;
    writeLandSources(stack, controller, mergeLandSourceInto(working, added));
};

/** Add newly created naval counters with provenance. */
export const addNavalUnitsWithSource = (
    G: VQGame,
    location: string,
    controller: Controller,
    kind: "galley" | "galleon" | "racebuilt" | "corsair",
    n: number,
    sourceOwner: Controller = controller,
    origin?: ProtestantOrigin,
): void => {
    if (n <= 0) return;
    const stack = ensureNaval(G, location, controller);
    const resolvedOrigin = sourceOwner === "protestant"
        ? (origin ?? protestantOriginForSpace(location))
        : undefined;
    if (stack.sources === undefined && sourceOwner === controller &&
        controller !== "protestant" && resolvedOrigin === undefined) {
        stack[kind] += n;
        return;
    }
    const working = stack.sources !== undefined
        ? stack.sources
        : [controller === "protestant"
            ? implicitNavalSource(location, controller, stack)
            : {owner: controller, galley: stack.galley, galleon: stack.galleon,
                racebuilt: stack.racebuilt, corsair: stack.corsair}];
    const added = emptyNavalSource(sourceOwner, resolvedOrigin);
    added[kind] = n;
    stack[kind] += n;
    writeNavalSources(stack, controller, mergeNavalSourceInto(working, added));
};

/**
 * Remove `n` land counters of one kind and return their provenance chunks.
 * When a mixed Huguenot/Dutch stack loses a counter the rules do not specify
 * which colour is removed; the origin matching the current area is preferred,
 * then Huguenot, then Dutch (a deterministic, logged default).
 */
export const takeLandUnitsFromStack = (
    G: VQGame,
    location: string,
    controller: Controller,
    kind: "regular" | "merc" | "cav",
    n: number,
    preferredOrigin?: ProtestantOrigin,
): LandSource[] => {
    if (n <= 0) return [];
    const stack = G.spaces[location]?.land[controller];
    if (stack === undefined || stack[kind] <= 0) return [];
    const count = Math.min(n, stack[kind]);
    if (stack.sources === undefined && controller !== "protestant") {
        stack[kind] -= count;
        const removed = emptyLandSource(controller);
        removed[kind] = count;
        return [removed];
    }
    const working = stack.sources !== undefined
        ? stack.sources
        : [implicitLandSource(location, controller, stack)];
    const preference: ProtestantOrigin[] = preferredOrigin !== undefined
        ? [preferredOrigin, preferredOrigin === "huguenot" ? "dutch" : "huguenot"]
        : [protestantOriginForSpace(location), "huguenot", "dutch"];
    const ordered = [...working].sort((a, b) => {
        const rank = (source: LandSource): number => {
            if (source.owner !== "protestant" || source.origin === undefined) return -1;
            const index = preference.indexOf(source.origin);
            return index < 0 ? 99 : index;
        };
        return rank(a) - rank(b);
    });
    const removed: LandSource[] = [];
    let left = count;
    for (const source of ordered) {
        if (left === 0) break;
        const take = Math.min(left, source[kind]);
        if (take <= 0) continue;
        source[kind] -= take;
        left -= take;
        const chunk = emptyLandSource(source.owner, source.origin);
        chunk[kind] = take;
        removed.push(chunk);
    }
    stack[kind] -= count;
    writeLandSources(stack, controller, working);
    return removed;
};

/** Remove naval counters and return their provenance chunks. */
/**
 * Remove one naval counter belonging to a specific owner/origin from a mixed
 * stack.  Used when a loan returns a particular borrowed ship.
 */
export const takeNavalSourceUnit = (
    G: VQGame,
    location: string,
    controller: Controller,
    kind: "galley" | "galleon" | "racebuilt" | "corsair",
    owner: Controller,
    origin?: ProtestantOrigin,
): NavalSource | undefined => {
    const state = isSeaZone(location) ? G.seaZones[location as SeaZoneID] : G.spaces[location];
    const stack = state?.naval[controller];
    if (stack === undefined || stack[kind] <= 0) return undefined;
    if (stack.sources === undefined) {
        // Legacy saves may not carry provenance for a manually recorded loan.
        stack[kind] -= 1;
        const chunk = emptyNavalSource(owner, origin);
        chunk[kind] = 1;
        return chunk;
    }
    const source = stack.sources!.find((entry) =>
        entry.owner === owner && entry.origin === origin && entry[kind] > 0);
    if (source === undefined) return undefined;
    source[kind] -= 1;
    stack[kind] -= 1;
    writeNavalSources(stack, controller, stack.sources!);
    const chunk = emptyNavalSource(owner, origin);
    chunk[kind] = 1;
    return chunk;
};

export const takeNavalUnitsFromStack = (
    G: VQGame,
    location: string,
    controller: Controller,
    kind: "galley" | "galleon" | "racebuilt" | "corsair",
    n = 1,
    preferredOrigin?: ProtestantOrigin,
): NavalSource[] => {
    if (n <= 0) return [];
    const state = isSeaZone(location)
        ? G.seaZones[location as SeaZoneID]
        : G.spaces[location];
    const stack = state?.naval[controller];
    if (stack === undefined || stack[kind] <= 0) return [];
    const count = Math.min(n, stack[kind]);
    if (stack.sources === undefined && controller !== "protestant") {
        stack[kind] -= count;
        const removed = emptyNavalSource(controller);
        removed[kind] = count;
        return [removed];
    }
    const working = stack.sources !== undefined
        ? stack.sources
        : [implicitNavalSource(location, controller, stack)];
    const preference: ProtestantOrigin[] = preferredOrigin !== undefined
        ? [preferredOrigin, preferredOrigin === "huguenot" ? "dutch" : "huguenot"]
        : [protestantOriginForSpace(location), "huguenot", "dutch"];
    const ordered = [...working].sort((a, b) => {
        const rank = (source: NavalSource): number => {
            if (source.owner !== "protestant" || source.origin === undefined) return -1;
            const index = preference.indexOf(source.origin);
            return index < 0 ? 99 : index;
        };
        return rank(a) - rank(b);
    });
    const removed: NavalSource[] = [];
    let left = count;
    for (const source of ordered) {
        if (left === 0) break;
        const take = Math.min(left, source[kind]);
        if (take <= 0) continue;
        source[kind] -= take;
        left -= take;
        const chunk = emptyNavalSource(source.owner, source.origin);
        chunk[kind] = take;
        removed.push(chunk);
    }
    stack[kind] -= count;
    writeNavalSources(stack, controller, working);
    return removed;
};

/**
 * Remove the provenance for `counts` from a stack that is being moved.
 * Callers must invoke this before decrementing the stack's own counts.
 */
export const removeLandSourceCounts = (
    stack: LandStack,
    controller: Controller | undefined,
    location: string | undefined,
    counts: {regular: number; merc: number; cav: number},
): LandSource[] => {
    if (landCount(counts) === 0) return [];
    if (stack.sources === undefined) {
        const owner = controller ?? "protestant";
        if (controller !== undefined && controller !== "protestant") {
            return [{owner, regular: counts.regular, merc: counts.merc, cav: counts.cav}];
        }
        // A Protestant stack always has origins; materialize the implicit one
        // from the pre-move counts so the moved units keep their colour.
        stack.sources = [implicitLandSource(location, controller ?? "protestant", stack)];
    }
    const working = stack.sources;
    const preference = [protestantOriginForSpace(location), "huguenot", "dutch"] as ProtestantOrigin[];
    const ordered = [...working].sort((a, b) => {
        const rank = (source: LandSource): number => {
            if (source.origin === undefined) return -1;
            const index = preference.indexOf(source.origin);
            return index < 0 ? 99 : index;
        };
        return rank(a) - rank(b);
    });
    const removed: LandSource[] = [];
    for (const kind of ["regular", "merc", "cav"] as const) {
        let left = counts[kind];
        for (const source of ordered) {
            if (left === 0) break;
            const take = Math.min(left, source[kind]);
            if (take <= 0) continue;
            source[kind] -= take;
            left -= take;
            const existing = removed.find((entry) => entry.owner === source.owner && entry.origin === source.origin);
            if (existing !== undefined) existing[kind] += take;
            else {
                const chunk = emptyLandSource(source.owner, source.origin);
                chunk[kind] = take;
                removed.push(chunk);
            }
        }
    }
    if (controller !== undefined) writeLandSources(stack, controller, working);
    return removed;
};

/** Add moved provenance to a stack before its counts are incremented. */
export const addLandSourceCounts = (
    stack: LandStack,
    controller: Controller | undefined,
    location: string | undefined,
    incoming: LandSource[],
): void => {
    if (incoming.length === 0) return;
    const allOwn = incoming.every((source) =>
        (controller === undefined || source.owner === controller) && source.origin === undefined);
    if (controller !== undefined && controller !== "protestant" && stack.sources === undefined && allOwn) return;
    if (stack.sources === undefined) {
        if (controller === undefined) return;
        stack.sources = [implicitLandSource(location, controller, stack)];
    }
    for (const source of incoming) mergeLandSourceInto(stack.sources, source);
    if (controller !== undefined) writeLandSources(stack, controller, stack.sources);
};

// --------------------------------------------------------------------------
// Rule 13.1: only the formation that lost a field battle is restricted
// --------------------------------------------------------------------------

const activeLostBattleImpulse = (G: VQGame): NonNullable<VQGame["lostBattleImpulse"]> | undefined =>
    G.lostBattleImpulse?.impulse === G.impulse ? G.lostBattleImpulse : undefined;

/** Record the survivors of a losing formation at their current space. */
export const recordLostBattleFormation = (
    G: VQGame, owner: Controller, space: string, leaders: string[] = [],
): void => {
    const stack = G.spaces[space]?.land[owner];
    const units = stack === undefined
        ? {regular: 0, merc: 0, cav: 0}
        : {regular: stack.regular, merc: stack.merc, cav: stack.cav};
    const presentLeaders = leaders.filter((id) =>
        G.leaders[id]?.location === space && leaderIsArmy(id) &&
        LEADER_BY_ID[id]?.power === owner);
    if (landCount(units) === 0 && presentLeaders.length === 0) return;
    if (G.lostBattleImpulse?.impulse !== G.impulse) {
        G.lostBattleImpulse = {impulse: G.impulse, formations: []};
    }
    const current = G.lostBattleImpulse;
    current.formations ??= [];
    current.formations.push({owner, space, units, leaders: presentLeaders});
};

/**
 * True when the selected formation takes part in a Move-like action while it
 * still contains units or leaders of a formation that lost a field battle
 * earlier in this impulse.  Fresh formations of the same power remain free.
 */
export const formationMoveBlocked = (
    G: VQGame,
    owner: Controller,
    space: string,
    units: {regular?: number; merc?: number; cav?: number},
    leaders: string[] = [],
): boolean => {
    const lost = activeLostBattleImpulse(G);
    if (lost === undefined) return false;
    if (lost.formations === undefined) return lost.owners?.includes(owner) ?? false;
    const reserves = lost.formations.filter((entry) => entry.owner === owner && entry.space === space);
    if (reserves.length === 0) return false;
    if (leaders.some((id) => reserves.some((entry) => entry.leaders.includes(id)))) return true;
    for (const kind of ["regular", "merc", "cav"] as const) {
        const reserved = reserves.reduce((sum, entry) => sum + entry.units[kind], 0);
        const available = (G.spaces[space]?.land[owner]?.[kind] ?? 0) - reserved;
        if ((units[kind] ?? 0) > available) return true;
    }
    return false;
};

/** True when every remaining unit and leader of the stack is reserved. */
export const formationFullyReserved = (G: VQGame, owner: Controller, space: string): boolean => {
    const lost = activeLostBattleImpulse(G);
    if (lost === undefined) return false;
    if (lost.formations === undefined) return lost.owners?.includes(owner) ?? false;
    const reserves = lost.formations.filter((entry) => entry.owner === owner && entry.space === space);
    if (reserves.length === 0) return false;
    const stack = G.spaces[space]?.land[owner];
    const units = {regular: stack?.regular ?? 0, merc: stack?.merc ?? 0, cav: stack?.cav ?? 0};
    if (landCount(units) === 0 && leadersAt(G, space).every((id) =>
        LEADER_BY_ID[id]?.power !== owner || !leaderIsArmy(id))) return false;
    for (const kind of ["regular", "merc", "cav"] as const) {
        const reserved = reserves.reduce((sum, entry) => sum + entry.units[kind], 0);
        if (reserved < units[kind]) return false;
    }
    for (const id of leadersAt(G, space)) {
        if (LEADER_BY_ID[id]?.power !== owner || !leaderIsArmy(id)) continue;
        if (!reserves.some((entry) => entry.leaders.includes(id))) return false;
    }
    return true;
};

/** True when at least one unit or army leader of the stack may still move. */
export const hasUnblockedLandAt = (G: VQGame, owner: Controller, space: string): boolean => {
    const lost = activeLostBattleImpulse(G);
    if (lost === undefined) return true;
    if (lost.formations === undefined) return !(lost.owners?.includes(owner) ?? false);
    const stack = G.spaces[space]?.land[owner];
    for (const kind of ["regular", "merc", "cav"] as const) {
        if ((stack?.[kind] ?? 0) > 0) {
            // A formation can only move the units not reserved at this space.
            const reserved = lost.formations
                .filter((entry) => entry.owner === owner && entry.space === space)
                .reduce((sum, entry) => sum + entry.units[kind], 0);
            if ((stack?.[kind] ?? 0) > reserved) return true;
        }
    }
    return leadersAt(G, space).some((id) =>
        LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id) &&
        !lost.formations!.some((entry) => entry.owner === owner && entry.space === space && entry.leaders.includes(id)));
};

/** Keep reserves within the stack after losses, captures or other removals. */
const clampLostBattleReserves = (G: VQGame, space: string, owner: Controller): void => {
    const lost = activeLostBattleImpulse(G);
    if (lost?.formations === undefined) return;
    const stack = G.spaces[space]?.land[owner];
    const available = {regular: stack?.regular ?? 0, merc: stack?.merc ?? 0, cav: stack?.cav ?? 0};
    const kept: LostBattleFormation[] = [];
    for (const entry of lost.formations) {
        if (entry.owner !== owner || entry.space !== space) {
            kept.push(entry);
            continue;
        }
        for (const kind of ["regular", "merc", "cav"] as const) {
            const take = Math.min(entry.units[kind], available[kind]);
            entry.units[kind] = take;
            available[kind] -= take;
        }
        entry.leaders = entry.leaders.filter((id) => G.leaders[id]?.location === space);
        if (landCount(entry.units) > 0 || entry.leaders.length > 0) kept.push(entry);
    }
    lost.formations = kept;
    if (kept.length === 0 && lost.owners !== undefined && lost.owners.includes(owner)) {
        lost.owners = lost.owners.filter((entry) => entry !== owner);
    }
};


/**
 * Rule 17.3: a naval counter eliminated in combat or assault cannot be rebuilt
 * on the turn it was lost.  It waits on the next turn of the Turn Track and
 * returns to the force pool during that turn's Card Draw, so it keeps counting
 * against the unified pool until then.  Allied-minor counters follow the same
 * delay; the Dry Dock science bonus only returns a major power's own losses.
 */
export const recordNavalLoss = (
    G: VQGame, owner: Controller, kind: NavalKind, count = 1, origin?: ProtestantOrigin,
): void => {
    if (owner === "independent") return;
    // Dry Dock science bonus: "Those units immediately return to the power's
    // force pool when eliminated", so they must not be counted as pending
    // rebuilds against the counter limit.
    if (isPower(owner) && G.powers[owner].scienceBonuses.includes("dryDock")) return;
    if (owner === "protestant" && origin !== undefined) {
        G.protestantNavalLost ??= {};
        const originStack = G.protestantNavalLost[origin] ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
        originStack[kind] += count;
        G.protestantNavalLost[origin] = originStack;
        return;
    }
    G.navalLost ??= {};
    const stack = G.navalLost[owner] ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
    stack[kind] += count;
    G.navalLost[owner] = stack;
};

export const navalLostCount = (G: VQGame, c: Controller): number =>
    c === "protestant"
        ? navalCount(G.navalLost?.protestant) +
            navalCount(G.protestantNavalLost?.huguenot) + navalCount(G.protestantNavalLost?.dutch)
        : navalCount(G.navalLost?.[c]);

/**
 * Rule 16.2 step 8: "If both sides are eliminated, the side that rolled more
 * dice retains 1 unit."  The retained unit must be one of the types that side
 * actually had on the map before the casualties were applied — the printed
 * rule says "1 unit", not "1 galley" — so the caller reports the type to keep.
 */
export const restoreRetainedNavalUnit = (
    G: VQGame, owner: Controller, kind: NavalKind, origin?: ProtestantOrigin,
): void => {
    if (owner === "protestant") {
        if (origin !== undefined && G.protestantNavalLost?.[origin] !== undefined) {
            G.protestantNavalLost[origin]![kind] = Math.max(0, G.protestantNavalLost[origin]![kind] - 1);
            return;
        }
        for (const bucket of [G.protestantNavalLost?.huguenot, G.protestantNavalLost?.dutch, G.navalLost?.protestant]) {
            if (bucket !== undefined && bucket[kind] > 0) {
                bucket[kind] = Math.max(0, bucket[kind] - 1);
                return;
            }
        }
        return;
    }
    const lost = G.navalLost?.[owner];
    if (lost !== undefined) {
        // The retained counter is not a rebuild: undo its pending-loss
        // bookkeeping so it does not also block construction this year.
        lost[kind] = Math.max(0, lost[kind] - 1);
    }
};

export const navalForceCountController = (G: VQGame, c: Controller): number => {
    let total = 0;
    for (const zone of Object.values(G.seaZones)) total += navalCount(zone.naval[c]);
    for (const space of Object.values(G.spaces)) total += navalCount(space.naval[c]);
    // Rule 9.2: a loaned counter is still one of the lender's physical
    // counters.  The borrower's stack contains it on the map, so subtract
    // ships borrowed in and add back ships lent out.
    for (const loan of G.loanedNaval ?? []) {
        if (loan.borrower === c) total -= 1;
        if (loan.lender === c) total += 1;
    }
    return total;
};

/** Protestant counters of one origin currently on the map or loaned out. */
export const protestantNavalCountByOrigin = (G: VQGame, origin: ProtestantOrigin): number => {
    let total = 0;
    const stacks = [
        ...Object.values(G.seaZones).map((zone) => ({location: undefined as string | undefined, naval: zone.naval})),
        ...Object.entries(G.spaces).map(([id, space]) => ({location: id as string | undefined, naval: space.naval})),
    ];
    for (const {location, naval} of stacks) {
        for (const controller of Object.keys(naval) as Controller[]) {
            const stack = naval[controller];
            if (stack === undefined) continue;
            const sources = stack.sources !== undefined
                ? stack.sources
                : (controller === "protestant" ? [implicitNavalSource(location, controller, stack)] : []);
            for (const source of sources) {
                if (source.owner === "protestant" && source.origin === origin) {
                    total += source.galley + source.galleon + source.racebuilt + source.corsair;
                }
            }
        }
    }
    total += navalCount(G.protestantNavalLost?.[origin]);
    if (origin === "huguenot") total += navalCount(G.navalLost?.protestant);
    return total;
};

export const navalForceCount = (G: VQGame, p: Power): number => navalForceCountController(G, p);

/**
 * Unified naval force pool: counters on the map plus counters serving their
 * rule 17.3 rebuild delay.  Both block new construction until Card Draw.
 */
export const navalPoolUsed = (G: VQGame, c: Controller): number =>
    c === "protestant"
        ? protestantNavalCountByOrigin(G, "huguenot") + protestantNavalCountByOrigin(G, "dutch")
        : navalForceCountController(G, c) + navalLostCount(G, c);

/** Physical naval-counter allowance for a major power or allied minor. */
export const navalPoolLimit = (c: Controller): number =>
    isPower(c) ? NAVAL_LIMITS[c] : (MINOR_NAVAL_LIMITS[c] ?? 4);

/** Remaining room in a controller's unified naval force pool. */
export const navalPoolRoom = (G: VQGame, c: Controller, origin?: ProtestantOrigin): number => {
    if (c === "independent") return Number.POSITIVE_INFINITY;
    if (c === "protestant") {
        if (origin !== undefined) {
            return Math.max(0, PROTESTANT_NAVAL_LIMITS[origin] - protestantNavalCountByOrigin(G, origin));
        }
        return (["huguenot", "dutch"] as const).reduce((sum, key) =>
            sum + Math.max(0, PROTESTANT_NAVAL_LIMITS[key] - protestantNavalCountByOrigin(G, key)), 0);
    }
    return Math.max(0, navalPoolLimit(c) - navalPoolUsed(G, c));
};

/**
 * Unified land force pool (points).  Regulars are the same physical counters
 * as mercenaries for every power except the Ottoman, whose regulars back onto
 * cavalry (rule 5.3).  Units deployed to a foreign war or loaded on the
 * Spanish Armada still consume their owner's counters.
 */
export const landForceCountController = (G: VQGame, c: Controller): number => {
    let total = 0;
    for (const space of Object.values(G.spaces)) total += landCount(space.land[c]);
    if (isPower(c)) {
        const war = G.foreignWars[c]?.units;
        if (war !== undefined) total += landCount(war);
        if (c === "spain" && G.armada?.land !== undefined) total += landCount(G.armada.land);
    }
    return total;
};

export const landForceCount = (G: VQGame, p: Power): number => landForceCountController(G, p);

/** Protestant land counters of one origin currently in play. */
export const protestantLandCountByOrigin = (G: VQGame, origin: ProtestantOrigin): number => {
    let total = 0;
    for (const [location, space] of Object.entries(G.spaces)) {
        for (const controller of Object.keys(space.land) as Controller[]) {
            const stack = space.land[controller];
            if (stack === undefined) continue;
            const sources = stack.sources !== undefined
                ? stack.sources
                : (controller === "protestant" ? [implicitLandSource(location, controller, stack)] : []);
            for (const source of sources) {
                if (source.owner === "protestant" && source.origin === origin) {
                    total += source.regular + source.merc + source.cav;
                }
            }
        }
    }
    return total;
};

/** Physical land-counter allowance for a major power or allied minor. */
export const landPoolLimit = (c: Controller): number =>
    isPower(c) ? REGULAR_LIMITS[c] : (MINOR_REGULAR_LIMITS[c] ?? 12);

/** Remaining room in a controller's unified land force pool. */
export const landPoolRoom = (G: VQGame, c: Controller, origin?: ProtestantOrigin): number => {
    if (c === "independent") return Number.POSITIVE_INFINITY;
    if (c === "protestant") {
        if (origin !== undefined) {
            return Math.max(0, PROTESTANT_LAND_LIMITS[origin] - protestantLandCountByOrigin(G, origin));
        }
        return (["huguenot", "dutch"] as const).reduce((sum, key) =>
            sum + Math.max(0, PROTESTANT_LAND_LIMITS[key] - protestantLandCountByOrigin(G, key)), 0);
    }
    return Math.max(0, landPoolLimit(c) - landForceCountController(G, c));
};

/**
 * Regulars only (map + foreign wars + armada).  Informational — the physical
 * force pool is the unified `landForceCount`, since regulars/mercenaries and
 * Ottoman regulars/cavalry share the counters.
 */
export const regularCount = (G: VQGame, p: Power): number => {
    let total = 0;
    for (const space of Object.values(G.spaces)) total += space.land[p]?.regular ?? 0;
    total += G.foreignWars[p]?.units.regular ?? 0;
    if (p === "spain" && G.armada?.land !== undefined) total += G.armada.land.regular;
    return total;
};

/**
 * Rule 17.2(c): "the only unit which the Spanish player may build in the
 * Netherlands Religious Struggle area are Walloons.  The three Walloon regular
 * counters represent a special subset of the Spanish force pool.  They are
 * treated as Spanish regulars for all purposes.  The only exception is in unit
 * construction: they can only be constructed in spaces in the Netherlands, and
 * they are the only Spanish units that can be constructed in the Netherlands."
 *
 * The Walloon counters are ordinary Spanish regulars once on the map, so the
 * engine models the rule as a three-counter construction allowance rather than
 * a distinct unit type: `walloonsBuilt` counts the regulars Spain has built in
 * the Netherlands this game, and mercenaries/cavalry remain forbidden there.
 * #109 Union of Arras makes the Dutch spaces Spanish home spaces but does NOT
 * lift the restriction ("Even after this event, Walloons remain the only units
 * that Spain may build in the Netherlands." — Scenario Book p. 30).
 */
export const canBuildInNetherlands = (G: VQGame, p: Power, def: {area?: string}, kind: "regular" | "merc" | "cav"): boolean => {
    if (p !== "spain" || def.area !== "netherlands") return true;
    return kind === "regular" && (G.walloonsBuilt ?? 0) < WALLOON_LIMIT;
};

/** Record a Walloon regular just constructed in the Netherlands (rule 17.2c). */
export const recordWalloonBuilt = (G: VQGame, p: Power, def: {area?: string}, kind: "regular" | "merc" | "cav"): void => {
    if (p !== "spain" || def.area !== "netherlands" || kind !== "regular") return;
    G.walloonsBuilt = (G.walloonsBuilt ?? 0) + 1;
};

export const controlledKeys = (G: VQGame, p: Power): string[] =>
    (G.scenario === "tutorial" ? TUTORIAL_KEYS : KEY_SPACES).filter((id) => {
        const s = G.spaces[id];
        return s !== undefined && s.control === p && !s.unrest;
    });

export const controlledKeysInNetherlands = (G: VQGame, p: Power): string[] =>
    controlledKeys(G, p).filter((id) => DUTCH_KEYS.includes(id));

export const protestantKeysOutsideNetherlands = (G: VQGame): string[] =>
    controlledKeys(G, "protestant").filter((id) => !DUTCH_KEYS.includes(id));

export const baseVp = (G: VQGame, p: Power): number => {
    if (G.scenario === "tutorial" && (p === "ottoman" || p === "spain")) {
        const table = TUTORIAL_POWER_CARDS[p].vp;
        return table[Math.min(controlledKeys(G, p).length, table.length - 1)];
    }
    if (p === "protestant") {
        const keys = controlledKeys(G, "protestant");
        return keys.reduce((sum, id) => sum + (DUTCH_KEYS.includes(id) ? 3 : 2), 0);
    }
    const keys = controlledKeys(G, p).length;
    const table = POWER_INFO[p].vpByKeys;
    return table[Math.min(keys, table.length - 1)] ?? 0;
};

/** Number of Protestant spaces currently printed on the map. */
export const mapProtestantSpaceCount = (G: VQGame): number =>
    SPACES.filter((s) => s.area !== undefined && G.spaces[s.id].religion === "protestant" && !G.spaces[s.id].unrest).length;

/**
 * Official Protestant Spaces track.  The Scenario Book starts the marker at a
 * printed value (18 Campaign / 30 Tournament) that does not match the number
 * of spaces drawn on our reconstructed map.  The surplus is kept as off-map
 * spaces (`protestantOffMapInitial` / `protestantOffMapConverted`), so map
 * conversions and Catholic conversions of the missing spaces both move the
 * official marker.
 */
export const protestantSpaceCount = (G: VQGame): number => {
    const current = mapProtestantSpaceCount(G);
    if (G.protestantOffMapConverted === undefined) {
        return Math.max(0, G.protestantSpacesStart + (current - G.protestantSpacesMapAtStart));
    }
    const convertedOffMap = Object.values(G.protestantOffMapConverted).reduce((sum, n) => sum + n, 0);
    return Math.max(0, G.protestantSpacesStart + (current - G.protestantSpacesMapAtStart) - convertedOffMap);
};

/** Off-map Protestant spaces still counted by the printed track. */
export const protestantOffMapCount = (G: VQGame): number => {
    if (G.protestantOffMapInitial === undefined || G.protestantOffMapConverted === undefined) return 0;
    return Math.max(0, Object.values(G.protestantOffMapInitial).reduce((sum, n) => sum + n, 0) -
        Object.values(G.protestantOffMapConverted).reduce((sum, n) => sum + n, 0));
};

/** Off-map Protestant spaces still counted in one struggle area. */
export const protestantOffMapInArea = (G: VQGame, area: ReligionArea): number => {
    if (G.protestantOffMapInitial === undefined || G.protestantOffMapConverted === undefined) return 0;
    return Math.max(0, (G.protestantOffMapInitial[area] ?? 0) - (G.protestantOffMapConverted[area] ?? 0));
};

export const protestantSpacesInArea = (G: VQGame, area: ReligionArea): number =>
    SPACES.filter((s) => s.area === area && G.spaces[s.id].religion === "protestant" && !G.spaces[s.id].unrest).length;

const religiousVpRow = (state: VQGame): number =>
    Math.max(0, Math.min(7, Math.floor((protestantSpaceCount(state) - 10) / 5)));

export const hreReligiousVp = (G: VQGame): number => {
    if (!hreReligiousPreferenceEnabled(G) || G.hreReligiousPreference === undefined) return 0;
    const vp = {
        protestant: [0, 0, 0, 0, 1, 3, 5, 7],
        balanced: [0, 0, 2, 4, 4, 2, 0, 0],
        catholic: [7, 5, 3, 1, 0, 0, 0, 0],
    };
    return vp[G.hreReligiousPreference][religiousVpRow(G)];
};

export const religiousSpecialVp = (G: VQGame, p: Power): number => {
    if (G.scenario === "tutorial") return 0;
    const table = {
        spain: [7, 6, 5, 4, 3, 2, 1, 0],
        england: [0, 0, 1, 1, 2, 2, 3, 3],
        protestant: [0, 1, 2, 3, 4, 5, 6, 7],
    };
    switch (p) {
        case "spain":
        case "england":
        case "protestant":
            return table[p][religiousVpRow(G)];
        case "hre":
            return G.hreReligiousPreferenceRevealed ? hreReligiousVp(G) : 0;
        default:
            return 0;
    }
};

/**
 * Rule 25.3: award Paris and Master of Central Europe bonus VP during the
 * Victory Determination Phase. Paris pays 2 VP only from Turn 5 onward when
 * the power's ruler/leader condition is met; otherwise 1 VP. Central Europe
 * pays the Holy Roman 1 VP while Prague, Vienna and Buda are all controlled
 * and free of unrest.
 */
export const awardAnnualLocationVp = (G: VQGame): void => {
    if (G.scenario === "tutorial") {
        return;
    }
    const paris = G.spaces.paris;
    if (paris !== undefined && !paris.unrest &&
        (paris.control === "france" || paris.control === "spain" || paris.control === "protestant")) {
        const power = paris.control;
        const late = G.year >= 5 && G.year <= 7;
        const doubles =
            (power === "france" && late && (G.powers.france.ruler === "charlesIX" || G.powers.france.ruler === "henryIII")) ||
            (power === "spain" && late && G.leaders.guise?.location === "paris") ||
            (power === "protestant" && late && G.leaders.navarre?.location === "paris");
        const vp = doubles ? 2 : 1;
        addVp(G, power, vp);
        pushLog(G, `${powerLabel(power)} gains ${vp} Paris VP.`);
    }
    if (["prague", "vienna", "buda"].every((id) => G.spaces[id]?.control === "hre" && !G.spaces[id].unrest)) {
        addVp(G, "hre", 1);
        pushLog(G, "The Holy Roman Empire gains 1 Master of Central Europe VP.");
    }
};

/** One row of the VP breakdown panel: the same sources `powerVp` adds up. */
export interface VpBreakdown {
    power: Power;
    /** Keys held, shown next to the base-VP table result for context. */
    keyCount: number;
    baseVp: number;
    religiousVp: number;
    bonusVp: number;
    /** Tutorial only: Ottoman fortress VP (no unrest). */
    fortressVp: number;
    /** Tutorial only: captured Cyprus VP. */
    cyprusVp: number;
    total: number;
    /**
     * The HRE picked a religious preference that is still secret.  Its VP is
     * left out of `religiousVp`/`total` until the preference is revealed, and
     * the panel marks the hidden source instead of printing it.
     */
    secretReligiousVp: boolean;
}

export const vpBreakdown = (G: VQGame, p: Power): VpBreakdown => {
    const tutorial = G.scenario === "tutorial";
    const ottomanTutorial = tutorial && p === "ottoman";
    const base = baseVp(G, p);
    const religion = religiousSpecialVp(G, p);
    const bonus = G.powers[p].bonusVp;
    const fortressVp = ottomanTutorial ? tutorialFortressVp(G) : 0;
    const cyprusVp = ottomanTutorial && G.tutorialEffects?.cyprusTarget !== undefined &&
        G.spaces[G.tutorialEffects.cyprusTarget]?.control === "ottoman" ? 1 : 0;
    return {
        power: p,
        // The Protestant base-VP table ignores Netherlands keys, so show the
        // same keys the score actually counts in the breakdown column.
        keyCount: p === "protestant" ? protestantKeysOutsideNetherlands(G).length : controlledKeys(G, p).length,
        baseVp: base,
        religiousVp: religion,
        bonusVp: bonus,
        fortressVp,
        cyprusVp,
        total: base + religion + bonus + fortressVp + cyprusVp,
        secretReligiousVp: p === "hre" && G.hreReligiousPreferenceChosen === true &&
            G.hreReligiousPreferenceRevealed !== true,
    };
};

/** All player-controlled powers, highest score first; activated majors are excluded. */
export const vpBreakdowns = (G: VQGame): VpBreakdown[] =>
    participatingPowers(G).filter((p) => !isActivatedMajor(G, p))
        .map((p) => vpBreakdown(G, p))
        .sort((a, b) => b.total - a.total || POWERS.indexOf(a.power) - POWERS.indexOf(b.power));

export const powerVp = (G: VQGame, p: Power): number => vpBreakdown(G, p).total;

export const victoryStandings = (G: VQGame, includeSecretHreVp = false): { power: Power; vp: number }[] =>
    participatingPowers(G).filter((power) => !isActivatedMajor(G, power))
        .map((p) => ({power: p, vp: powerVp(G, p) +
            (p === "hre" && includeSecretHreVp && !G.hreReligiousPreferenceRevealed ? hreReligiousVp(G) : 0)}))
        .sort((a, b) => b.vp - a.vp);

export const addVp = (G: VQGame, p: Power, n: number): void => {
    G.powers[p].bonusVp += n;
};

// --------------------------------------------------------------------------
// Unit helpers
// --------------------------------------------------------------------------

export const exactLand = (G: VQGame, space: string, c: Controller): LandStack =>
    G.spaces[space].land[c] ?? emptyLand();

export const exactNaval = (G: VQGame, space: string, c: Controller): NavalStack =>
    G.spaces[space].naval[c] ?? emptyNaval();

export const ensureLand = (G: VQGame, space: string, c: Controller): LandStack => {
    const s = G.spaces[space];
    if (s.land[c] === undefined) {
        s.land[c] = emptyLand();
    }
    return s.land[c] as LandStack;
};

const navalStateAt = (G: VQGame, space: string) => G.seaZones[space as SeaZoneID] ?? G.spaces[space];

export const ensureNaval = (G: VQGame, space: string, c: Controller): NavalStack => {
    const s = navalStateAt(G, space);
    if (s.naval[c] === undefined) {
        s.naval[c] = emptyNaval();
    }
    return s.naval[c] as NavalStack;
};

export const cleanupLand = (G: VQGame, space: string, c: Controller): void => {
    const s = G.spaces[space];
    const stack = s.land[c] as LandStack | undefined;
    if (stack !== undefined) {
        if (stack.walloon !== undefined) {
            const clamped = Math.max(0, Math.min(stack.walloon, stack.regular));
            if (clamped <= 0) delete stack.walloon;
            else stack.walloon = clamped;
        }
        if (landCount(stack) <= 0) {
            delete s.land[c];
        }
    }
    clampLostBattleReserves(G, space, c);
};

export const cleanupNaval = (G: VQGame, space: string, c: Controller): void => {
    const s = navalStateAt(G, space);
    if (s.naval[c] !== undefined && navalCount(s.naval[c] as NavalStack) <= 0) {
        delete s.naval[c];
    }
};

export const addLand = (
    G: VQGame, space: string, c: Controller, kind: "regular" | "merc" | "cav", n: number,
    origin?: ProtestantOrigin,
): void => {
    addLandUnitsWithSource(G, space, c, kind, n, c, origin);
};

export const addNaval = (
    G: VQGame, space: string, c: Controller, kind: "galley" | "galleon" | "racebuilt" | "corsair", n: number,
    origin?: ProtestantOrigin,
): void => {
    addNavalUnitsWithSource(G, space, c, kind, n, c, origin);
};

/**
 * Add newly created land counters without exceeding the physical force pool.
 * Event cards, rebellions and replacements use this; movement, battle
 * survivors, loans, conversions and winter returns must keep using `addLand`
 * because they move counters that already exist.
 *
 * Returns the number of counters actually placed.
 */
export const addLandFromPool = (
    G: VQGame,
    space: string,
    c: Controller,
    kind: "regular" | "merc" | "cav",
    n: number,
    origin?: ProtestantOrigin,
): number => {
    const resolvedOrigin = c === "protestant" ? (origin ?? protestantOriginForSpace(space)) : undefined;
    const placed = Math.min(n, landPoolRoom(G, c, resolvedOrigin));
    if (placed > 0) addLandUnitsWithSource(G, space, c, kind, placed, c, resolvedOrigin);
    if (placed < n) {
        pushLog(G, `${controllerLabel(c)} land force pool is full; ${n - placed} ${kind} counter(s) could not be placed.`);
    }
    return placed;
};

/** Variant for new counters deployed directly to a foreign war card. */
export const addForeignWarLandFromPool = (G: VQGame, p: Power, kind: "regular" | "merc" | "cav", n: number): number => {
    const war = G.foreignWars[p];
    if (war === undefined) return 0;
    const placed = Math.min(n, landPoolRoom(G, p));
    if (placed > 0) war.units[kind] += placed;
    if (placed < n) {
        pushLog(G, `${powerLabel(p)} land force pool is full; ${n - placed} ${kind} counter(s) could not be added to the foreign war.`);
    }
    return placed;
};

/** Add newly created naval counters without exceeding the physical force pool. */
export const addNavalFromPool = (
    G: VQGame,
    space: string,
    c: Controller,
    kind: "galley" | "galleon" | "racebuilt" | "corsair",
    n: number,
    origin?: ProtestantOrigin,
): number => {
    const resolvedOrigin = c === "protestant" ? (origin ?? protestantOriginForSpace(space)) : undefined;
    const placed = Math.min(n, navalPoolRoom(G, c, resolvedOrigin));
    if (placed > 0) addNavalUnitsWithSource(G, space, c, kind, placed, c, resolvedOrigin);
    if (placed < n) {
        pushLog(G, `${controllerLabel(c)} naval force pool is full; ${n - placed} ${kind} counter(s) could not be placed.`);
    }
    return placed;
};

export const ownersWithLand = (G: VQGame, space: string): Controller[] =>
    Object.keys(G.spaces[space].land) as Controller[];

export const ownersWithNaval = (G: VQGame, space: string): Controller[] =>
    (Object.keys(navalStateAt(G, space).naval) as Controller[]).filter((owner) => navalCount(navalStateAt(G, space).naval[owner]) > 0);

/** Number of Walloon Guards tracked in a Spanish stack (a subset of regulars). */
export const walloonCountAt = (G: VQGame, space: string, c: Controller = "spain"): number =>
    G.spaces[space]?.land[c]?.walloon ?? 0;

/** Spanish regulars in a space that are not Walloon Guards. */
export const spanishRegularsExcludingWalloons = (G: VQGame, space: string): number => {
    const stack = G.spaces[space]?.land.spain;
    if (stack === undefined) return 0;
    return Math.max(0, stack.regular - (stack.walloon ?? 0));
};

/** All Spanish land units in a space except Walloon Guards. */
export const spanishLandExcludingWalloons = (G: VQGame, space: string): number => {
    const stack = G.spaces[space]?.land.spain;
    return stack === undefined ? 0 : Math.max(0, landCount(stack) - (stack.walloon ?? 0));
};

/** Number of Walloon Guards among `movedRegular` Spanish regulars moved from a stack. */
export const walloonsMoved = (source: LandStack, movedRegular: number): number => {
    const walloon = source.walloon ?? 0;
    if (walloon <= 0 || movedRegular <= 0) return 0;
    const nonWalloon = Math.max(0, source.regular - walloon);
    return Math.min(walloon, Math.max(0, movedRegular - nonWalloon));
};

/** Merge all unit counts (including the Walloon subset) into another stack. */
export const addLandStackCounts = (
    target: LandStack,
    source: LandStack,
    context?: {controller: Controller; sourceLocation?: string; targetLocation?: string},
): void => {
    if (context !== undefined) {
        addLandSourceCounts(target, context.controller, context.targetLocation,
            landSourcesOfStack(context.sourceLocation, context.controller, source));
    }
    target.regular += source.regular;
    target.merc += source.merc;
    target.cav += source.cav;
    if ((source.walloon ?? 0) > 0) target.walloon = (target.walloon ?? 0) + source.walloon!;
};

/** Move land counts from `source` to `target`, carrying the Walloon subset. */
export const moveLandWithWalloons = (source: LandStack, target: LandStack,
    units: {regular: number; merc: number; cav: number},
    context?: {
        sourceController?: Controller;
        sourceLocation?: string;
        targetController?: Controller;
        targetLocation?: string;
    }): void => {
    const sourceController = context?.sourceController ?? context?.targetController;
    const targetController = context?.targetController ?? context?.sourceController;
    const movedSources = removeLandSourceCounts(source, sourceController, context?.sourceLocation, units);
    addLandSourceCounts(target, targetController, context?.targetLocation, movedSources);
    const movedWalloons = walloonsMoved(source, units.regular);
    source.regular -= units.regular;
    source.merc -= units.merc;
    source.cav -= units.cav;
    target.regular += units.regular;
    target.merc += units.merc;
    target.cav += units.cav;
    if (movedWalloons > 0) target.walloon = (target.walloon ?? 0) + movedWalloons;
    if (source.walloon !== undefined) {
        const left = source.walloon - movedWalloons;
        if (left > 0) source.walloon = Math.min(left, source.regular);
        else delete source.walloon;
    }
};

/** Place Walloon Guards as a tracked subset of Spanish regulars. */
export const addWalloonGuards = (G: VQGame, space: string, n: number): void => {
    if (n <= 0) return;
    const stack = ensureLand(G, space, "spain");
    stack.regular += n;
    stack.walloon = (stack.walloon ?? 0) + n;
};

/** #27: space holding the Knights of St. John counter (Malta or a Spanish home port). */
export const knightsOfStJohnSpace = (G: VQGame): string | undefined => {
    for (const space of SPACES) {
        if ((G.spaces[space.id]?.land.independent?.regular ?? 0) <= 0) continue;
        if (space.id === "malta") return space.id;
        if (spaceHomes(space).includes("spain") && space.ports !== undefined && G.spaces[space.id].fortress) {
            return space.id;
        }
    }
    return undefined;
};

/** #27: the Knights of St. John counter is on the map. */
export const knightsOfStJohnOnMap = (G: VQGame): boolean =>
    knightsOfStJohnSpace(G) !== undefined;

/** #27: Knights satisfy the printed siege, connectivity and Ottoman activation conditions. */
export const knightsOfStJohnCanStrikeOttoman = (G: VQGame): boolean => {
    const location = knightsOfStJohnSpace(G);
    if (location === undefined || G.spaces[location].siege !== undefined) return false;
    if (isUnactivatedMajor(G, "ottoman")) return false;
    const reachableZones = new Set<string>(portZones(location));
    for (const zone of [...reachableZones]) {
        for (const adjacent of SEA_ZONE_BY_ID[zone as keyof typeof SEA_ZONE_BY_ID]?.adjacent ?? []) {
            reachableZones.add(adjacent);
        }
    }
    return SPACES.some((space) => space.ports?.some((zone) => reachableZones.has(zone)) &&
        G.spaces[space.id].control === "ottoman");
};

export const totalLand = (G: VQGame, space: string, owners: Controller[]): number =>
    owners.reduce((n, c) => n + landCount(G.spaces[space].land[c]), 0);

export const totalNaval = (G: VQGame, space: string, owners: Controller[]): number =>
    owners.reduce((n, c) => n + navalCount(navalStateAt(G, space).naval[c]), 0);

/** All powers currently besieging this space (allied double-sieges included). */
export const besiegerOwners = (G: VQGame, space: string): Power[] => {
    const siege = G.spaces[space]?.siege;
    if (siege === undefined) return [];
    return siege.besiegers ?? [siege.by];
};

/** Controllers whose land stacks are inside the fortification (defender side). */
export const defenderOwners = (G: VQGame, space: string): Controller[] => {
    const siege = G.spaces[space]?.siege;
    const owners = ownersWithLand(G, space);
    if (siege === undefined) return owners;
    if (siege.inside !== undefined) return owners.filter((c) => siege.inside!.includes(c));
    // Derived inside: the space controller (or its allies) and any stack at
    // war with a besieger count as inside.  Allied third parties and neutral
    // passers-by do not.
    const besiegers = besiegerOwners(G, space);
    return owners.filter((c) => {
        if (besiegers.includes(c as Power)) return false;
        if (!isPower(c)) return true;
        return besiegers.some((b) => atWar(G, b, c));
    });
};

export const defenderLandCount = (G: VQGame, space: string): number =>
    totalLand(G, space, defenderOwners(G, space));

/**
 * Rule 15.3: "A siege is broken immediately if the besieging stack no longer
 * contains more land units than are in the fortification (cavalry units are
 * included in these counts).  This may occur if part of the besieging force
 * leaves the space as part of a Move action, a successful interception, or a
 * successful avoid battle attempt."  When the siege breaks, "the stack must
 * retreat to any adjacent space that meets the following restrictions."
 *
 * Call this after any action that removes units from a besieging stack.  It
 * returns true when it lifted a siege (and already retreated the besiegers).
 */
export const reconcileSiege = (G: VQGame, space: string, departTo?: string): boolean => {
    const state = G.spaces[space];
    if (state?.siege === undefined) return false;
    const besiegers = [...besiegerOwners(G, space)];
    if (besiegers.length === 0) {
        delete state.siege;
        return true;
    }
    const staff = totalLand(G, space, besiegers);
    if (staff > defenderLandCount(G, space)) return false;
    delete state.siege;
    pushLog(G, `The siege of ${SPACE_BY_ID[space].name} is broken.`);
    // Rule 15.3 restrictions: no unrest, no non-allied units, not a sea zone,
    // and never the space the departing force just marched into.
    const captor = isPower(state.control) ? state.control : besiegers[0];
    const avoid = departTo === undefined ? [] : [departTo];
    for (const owner of besiegers) {
        if (!isPower(owner)) continue;
        if (totalLand(G, space, [owner]) === 0) continue;
        const leaders = G.spaces[space].leaders.filter((id) => LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id));
        retreatLand(G, owner, space, [owner], leaders, captor, avoid);
    }
    return true;
};

/** Add `power` to a space's besiegers, creating the siege if needed. */
export const addBesieger = (G: VQGame, space: string, power: Power): void => {
    const state = G.spaces[space];
    if (state === undefined) return;
    if (state.siege === undefined) {
        state.siege = {by: power, besiegers: [power], sinceImpulse: G.impulse};
    } else if (!besiegerOwners(G, space).includes(power)) {
        state.siege.besiegers = [...besiegerOwners(G, space), power];
        state.siege.by = state.siege.besiegers[0];
    }
};

/**
 * Rule 5.2: the maximum number of land units a single formation may contain,
 * based on its army leaders.  No leader caps the formation at 4 units; one
 * leader uses its Command Rating; two or more use the sum of the two highest
 * Command Ratings.  Army leaders themselves never count against the limit.
 */
export const formationCapacity = (leaders: string[]): number => {
    const commands = leaders
        .map((id) => LEADER_BY_ID[id]?.command ?? 0)
        .sort((a, b) => b - a)
        .slice(0, 2);
    if (commands.length === 0) return 4;
    return commands.reduce((sum, command) => sum + command, 0);
};

export const enemyOwners = (G: VQGame, p: Power, space: string): Controller[] =>
    ownersWithLand(G, space).filter((c) => {
        if (friendlyController(G, p, c) || c === "independent") return false;
        return isPower(c) ? atWar(G, p, c) : true;
    });

/**
 * Rule 16.2 step 9: whether two controllers are enemies for the purpose of
 * blocking a retreat.  `atWar` only compares major powers, so a minor or
 * independent fleet needs its own rule: a major is at war with a minor only
 * through its printed war record, and an independent fleet is hostile to
 * everyone.  Calling `atWar` with a minor used to crash because
 * `G.powers[minor]` does not exist.
 */
export const controllersEnemy = (G: VQGame, a: Controller, b: Controller): boolean => {
    if (a === b) return false;
    if (a === "independent" || b === "independent") return true;
    if (isPower(a)) {
        if (isPower(b)) return atWar(G, a, b);
        const minor = b as MinorPower;
        // A minor allied to `a` fights alongside it, so its fleet is friendly.
        if (minorAlly(G, minor) === a) return false;
        if (G.powers[a].warsMinors.includes(minor)) return true;
        const ally = minorAlly(G, minor);
        return ally !== undefined && atWar(G, a, ally);
    }
    if (isPower(b)) return controllersEnemy(G, b, a);
    return false;
};

export const spaceHasEnemyLand = (G: VQGame, p: Power, space: string): boolean =>
    enemyOwners(G, p, space).some((c) => landCount(G.spaces[space].land[c]) > 0);

export const spaceHasEnemyLeader = (G: VQGame, p: Power, space: string): boolean => {
    const leaders = G.spaces[space]?.leaders ?? [];
    return leaders.some((id) => {
        const owner = leaderPower(G, id);
        return owner !== undefined && owner !== p && !friendlyController(G, p, owner);
    });
};
export const spaceHasEnemyNaval = (G: VQGame, p: Power, space: string): boolean =>
    ownersWithNaval(G, space).some((c) => !friendlyController(G, p, c) &&
        (isPower(c) ? atWar(G, p, c) : c !== "independent") && navalCount(navalStateAt(G, space).naval[c]) > 0);

/**
 * Rule 14: "If units from two major powers defend together, battle and assault
 * losses are split evenly between the powers until a power is eliminated; roll
 * randomly to see who suffers any odd loss."  Within one power losses come from
 * mercenaries first, then regulars, then cavalry.
 */
export const removeLandLosses = (G: VQGame, space: string, owners: Controller[], hitsCount: number, ctx?: Ctx): void => {
    const live = owners.filter((c) => landCount(G.spaces[space].land[c]) > 0);
    if (live.length <= 1) {
        let left = hitsCount;
        for (const kind of ["merc", "regular", "cav"] as const) {
            for (const c of live) {
                const st = G.spaces[space].land[c];
                if (st === undefined) continue;
                while (left > 0 && st[kind] > 0) {
                    takeLandUnitsFromStack(G, space, c, kind, 1);
                    left -= 1;
                }
                cleanupLand(G, space, c);
                if (left === 0) return;
            }
        }
        return;
    }
    // Rule 14: "roll randomly to see who suffers any odd loss."  The choice
    // must come from the match's RNG, not `Math.random()`: a real engine
    // `Math.random()` here makes a seeded replay diverge (the vq-sim sweep
    // found one seed that crashed on CI but not locally), and it also lets a
    // client-invisible nondeterminism leak into the reducer.  Without a
    // context the split stays deterministic and is documented as such.
    const share = Math.floor(hitsCount / live.length);
    const remainder = hitsCount % live.length;
    const order = [...live];
    if (ctx !== undefined) {
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(randomSelection(ctx, i + 1)) % (i + 1);
            [order[i], order[j]] = [order[j], order[i]];
        }
    }
    const odd = new Set(order.slice(0, remainder));
    for (const c of live) {
        let owed = share + (odd.has(c) ? 1 : 0);
        const st = G.spaces[space].land[c];
        if (st === undefined) continue;
        for (const kind of ["merc", "regular", "cav"] as const) {
            const take = Math.min(owed, st[kind]);
            takeLandUnitsFromStack(G, space, c, kind, take);
            owed -= take;
            if (owed === 0) break;
        }
        cleanupLand(G, space, c);
    }
    // A power eliminated early cannot absorb its share; the remaining hits fall
    // on the survivors in the same even order.
    return;
};

export const removePortNavalLosses = (G: VQGame, port: string, owners: Controller[], hitsCount: number): void => {
    let left = hitsCount;
    for (const kind of ["galleon", "racebuilt", "corsair", "galley"] as const) {
        for (const c of owners) {
            const st = G.spaces[port].naval[c];
            if (st === undefined) {
                continue;
            }
            while (left > 0 && st[kind] > 0) {
                takeNavalUnitsFromStack(G, port, c, kind, 1);
                left -= 1;
            }
            cleanupNaval(G, port, c);
            if (left === 0) {
                return;
            }
        }
    }
};

export const removeSeaNavalLosses = (G: VQGame, zone: SeaZoneID, owners: Controller[], hitsCount: number): void => {
    let left = hitsCount;
    for (const kind of ["galleon", "racebuilt", "corsair", "galley"] as const) {
        for (const c of owners) {
            const st = G.seaZones[zone].naval[c];
            if (st === undefined) {
                continue;
            }
            while (left > 0 && st[kind] > 0) {
                takeNavalUnitsFromStack(G, zone, c, kind, 1);
                left -= 1;
            }
            if (st.galley + st.galleon + st.racebuilt + st.corsair === 0) {
                delete G.seaZones[zone].naval[c];
            }
            if (left === 0) {
                return;
            }
        }
    }
};

/** Pseudo-location used for army leaders aboard the Spanish Armada (23.2). */
export const ARMADA_LOCATION = "armada";

export const leadersAt = (G: VQGame, loc: string): string[] => {
    if (loc === ARMADA_LOCATION) return G.armada?.leaders ?? [];
    if (G.spaces[loc] !== undefined) {
        return G.spaces[loc].leaders;
    }
    const sea = G.seaZones[loc as SeaZoneID];
    return sea !== undefined ? sea.leaders : [];
};

export const leaderDef = (id: string): LeaderDef => LEADER_BY_ID[id];

export const leaderPower = (G: VQGame, id: string): Power | undefined =>
    G.leaders[id]?.loanedTo ?? LEADER_BY_ID[id]?.power;

export const bestBattle = (G: VQGame, loc: string, owners: Controller[], kind: "army" | "naval" = "army"): number => {
    let best = 0;
    for (const id of leadersAt(G, loc)) {
        const def = LEADER_BY_ID[id];
        // A `both` leader (Don John) uses his Battle Rating in either role.
        if (def === undefined || !leaderIsKind(id, kind)) {
            continue;
        }
        const owner = leaderPower(G, id);
        if (owner !== undefined && owners.includes(owner)) {
            best = Math.max(best, def.battle);
        }
    }
    return best;
};

export const bestPiracy = (G: VQGame, loc: string, owners: Controller[]): number => {
    let best = 0;
    for (const id of leadersAt(G, loc)) {
        const def = LEADER_BY_ID[id];
        const owner = leaderPower(G, id);
        if (def !== undefined && owner !== undefined && owners.includes(owner)) {
            best = Math.max(best, def.piracy ?? 0);
        }
    }
    return best;
};

export const moveLeaders = (G: VQGame, from: string, to: string, ids: string[]): void => {
    for (const id of ids) {
        const def = LEADER_BY_ID[id];
        if (def === undefined) {
            continue;
        }
        if (from === ARMADA_LOCATION) {
            if (G.armada?.leaders !== undefined) {
                G.armada.leaders = G.armada.leaders.filter((x) => x !== id);
                if (G.armada.leaders.length === 0) delete G.armada.leaders;
            }
        } else if (G.spaces[from] !== undefined) {
            G.spaces[from].leaders = G.spaces[from].leaders.filter((x) => x !== id);
        } else if (G.seaZones[from as SeaZoneID] !== undefined) {
            G.seaZones[from as SeaZoneID].leaders = G.seaZones[from as SeaZoneID].leaders.filter((x) => x !== id);
        }
        if (to === ARMADA_LOCATION) {
            if (G.armada === undefined) continue;
            G.armada.leaders = [...(G.armada.leaders ?? []), id];
        } else if (G.spaces[to] !== undefined) {
            G.spaces[to].leaders.push(id);
        } else if (G.seaZones[to as SeaZoneID] !== undefined) {
            G.seaZones[to as SeaZoneID].leaders.push(id);
        }
        G.leaders[id].location = to;
    }
};

/**
 * Rule 12.5: displaced land units and army leaders are placed in the nearest
 * fortified space controlled by their power (or their capital).  A leader that
 * has no such destination is eliminated and returns to the pool.  Rule 15.1
 * step 10 uses this when an assaulting force loses every one of its land
 * units: the surviving army leaders are displaced, not captured.
 */
export const displaceArmyLeaders = (G: VQGame, space: string, owners: Controller[]): void => {
    const leaders = (G.spaces[space]?.leaders ?? []).filter((id) => {
        const def = LEADER_BY_ID[id];
        return def !== undefined && owners.includes(def.power) && leaderIsArmy(id);
    });
    if (leaders.length === 0) return;
    const owner = owners.find((controller): controller is Power => isPower(controller));
    const destination = owner === undefined ? undefined : nearestFriendlyFortifiedFrom(G, owner, space);
    if (destination === undefined) {
        for (const id of leaders) {
            G.spaces[space].leaders = G.spaces[space].leaders.filter((leader) => leader !== id);
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
        }
        pushLog(G, `Displaced army leader(s) return to the pool (no friendly fortified space).`);
        return;
    }
    moveLeaders(G, space, destination, leaders);
    pushLog(G, `Displaced army leader(s) retire to ${SPACE_BY_ID[destination].name}.`);
};

/**
 * The Armada has been eliminated (combat, piracy or winter).  Land units on
 * the Armada are lost with it.  Army leaders aboard are captured when an
 * enemy caused the loss, otherwise they return to a Spanish capital (or the
 * pool when Spain controls none).  Rule 23.2 does not spell out the leaders'
 * fate, so this keeps them from dangling at the pseudo-location.
 */
export const eliminateArmada = (G: VQGame, captor?: Power): void => {
    const leaders = [...(G.armada?.leaders ?? [])];
    delete G.armada;
    for (const id of leaders) {
        if (captor !== undefined) {
            G.leaders[id] = {id, location: "captured", capturedBy: captor};
        } else {
            const capital = CAPITAL_SPACES.spain.find((space) => G.spaces[space]?.control === "spain");
            G.leaders[id] = {id, location: capital ?? "pool"};
            if (capital !== undefined) G.spaces[capital].leaders.push(id);
        }
    }
};

/**
 * Rule 21.4: "Elizabeth I, Henry III, Henry Navarre and William of Orange may
 * die from assassination.  In this situation the marriage is ended just as if
 * the 'Back in pool; no bonuses' result occurred, though the royal that died is
 * of course removed from play."  Two of those royals double as army leaders
 * under a different id.
 */
export const ARMY_LEADER_FOR_ROYAL: Record<string, string> = {
    williamOrange: "orange",
    henryIV: "navarre",
};

/** Royally-identified army leaders whose assassination also kills the royal. */
export const ROYAL_FOR_ARMY_LEADER: Record<string, string> = Object.fromEntries(
    Object.entries(ARMY_LEADER_FOR_ROYAL).map(([royal, leader]) => [leader, royal]),
);

export const captureLeaders = (G: VQGame, loc: string, owners: Controller[], captor: Power): number => {
    let n = 0;
    for (const id of [...leadersAt(G, loc)]) {
        const def = LEADER_BY_ID[id];
        if (def === undefined || !owners.includes(def.power)) {
            continue;
        }
        if (G.spaces[loc] !== undefined) {
            G.spaces[loc].leaders = G.spaces[loc].leaders.filter((x) => x !== id);
        } else if (G.seaZones[loc as SeaZoneID] !== undefined) {
            G.seaZones[loc as SeaZoneID].leaders = G.seaZones[loc as SeaZoneID].leaders.filter((x) => x !== id);
        }
        G.leaders[id] = {id, location: "captured", capturedBy: captor};
        n += 1;
    }
    if (n > 0) {
        pushLog(G, `${n} leader(s) captured by ${powerLabel(captor)}.`);
    }
    return n;
};

// --------------------------------------------------------------------------
// Geography
// --------------------------------------------------------------------------

export const isLandSpace = (id: string): boolean => SPACE_BY_ID[id] !== undefined;
export const isSeaZone = (id: string): boolean => SEA_ZONE_BY_ID[id] !== undefined;

export const landNeighbors = (id: string): { id: string; pass: boolean }[] =>
    LAND_NEIGHBORS[id] ?? [];

export const landAdjacent = (a: string, b: string): boolean =>
    landNeighbors(a).some((n) => n.id === b);

export const passBetween = (a: string, b: string): boolean =>
    landNeighbors(a).some((n) => n.id === b && n.pass);

/** Shortest land-only path length, or undefined when disconnected. */
export const landDistance = (from: string, to: string): number | undefined => {
    if (from === to) return 0;
    const seen = new Set([from]);
    const queue: {id: string; distance: number}[] = [{id: from, distance: 0}];
    while (queue.length > 0) {
        const current = queue.shift() as {id: string; distance: number};
        for (const next of landNeighbors(current.id)) {
            if (seen.has(next.id)) continue;
            if (next.id === to) return current.distance + 1;
            seen.add(next.id);
            queue.push({id: next.id, distance: current.distance + 1});
        }
    }
    return undefined;
};

/** All land spaces within `distance` steps of `from`, including `from`. */
export const landWithin = (from: string, distance: number): string[] => {
    const seen = new Set([from]);
    let frontier = [from];
    for (let step = 0; step < distance; step++) {
        const next: string[] = [];
        for (const id of frontier) {
            for (const neighbor of landNeighbors(id)) {
                if (seen.has(neighbor.id)) continue;
                seen.add(neighbor.id);
                next.push(neighbor.id);
            }
        }
        frontier = next;
    }
    return [...seen];
};

export const seaAdjacent = (a: SeaZoneID, b: SeaZoneID): boolean =>
    SEA_ZONE_BY_ID[a].adjacent.includes(b);

export const portZones = (space: string): SeaZoneID[] => SPACE_BY_ID[space]?.ports ?? [];

export const isPort = (space: string): boolean => portZones(space).length > 0;
/** True when a path of sea zones (without intermediate ports) connects two ports. */
export const seaPathBetweenPorts = (fromPort: string, toPort: string): boolean => {
    const starts = portZones(fromPort);
    const goals = new Set(portZones(toPort));
    if (starts.some((zone) => goals.has(zone))) return true;
    const visited = new Set(starts);
    const queue = [...starts];
    while (queue.length > 0) {
        const zone = queue.shift()!;
        for (const next of SEA_ZONE_BY_ID[zone].adjacent) {
            if (goals.has(next)) return true;
            if (visited.has(next)) continue;
            visited.add(next);
            queue.push(next);
        }
    }
    return false;
};

/** Rule 15.1: the attacker needs more non-corsair naval units than the port's defenders. */
export const navalBlockadeSatisfied = (G: VQGame, p: Power, space: string): boolean => {
    const state = G.spaces[space];
    if (state === undefined) return true;
    // Rule 15.1: an assault is prohibited outright while the power controlling
    // the fortified space has any non-corsair naval unit in an adjacent zone.
    const controller = state.control;
    for (const zone of portZones(space)) {
        const stack = G.seaZones[zone].naval[controller as Power];
        if (stack !== undefined && stack.galley + stack.galleon + stack.racebuilt > 0) {
            return false;
        }
        if (controller === "spain" && G.armada?.location === zone) {
            return false;
        }
    }
    const defenders = ownersWithNaval(G, space)
        .filter((owner) => !friendlyController(G, p, owner))
        .reduce((total, owner) => {
            const stack = state.naval[owner];
            return total + (stack ? stack.galley + stack.galleon + stack.racebuilt : 0);
        }, 0);
    if (defenders === 0) return true;
    let attackers = 0;
    for (const zone of portZones(space)) {
        const stack = G.seaZones[zone].naval[p];
        if (stack !== undefined) attackers += stack.galley + stack.galleon + stack.racebuilt;
        if (G.armada?.location === zone) attackers += Math.floor(G.armada.strength / 2);
    }
    return attackers > defenders;
};


export const zonePorts = (zone: SeaZoneID): string[] => SEA_PORTS[zone] ?? [];

export const navalAdjacent = (a: string, b: string): boolean => {
    const aZone = isSeaZone(a);
    const bZone = isSeaZone(b);
    if (aZone && bZone) {
        return seaAdjacent(a as SeaZoneID, b as SeaZoneID);
    }
    if (!aZone && bZone) {
        return portZones(a).includes(b as SeaZoneID);
    }
    if (aZone && !bZone) {
        return portZones(b).includes(a as SeaZoneID);
    }
    return false;
};

export const isFortifiedSpace = (G: VQGame, id: string): boolean => {
    if (G.scenario === "tutorial") return TUTORIAL_KEYS.includes(id) || TUTORIAL_FORTRESSES.includes(id);
    const def = SPACE_BY_ID[id];
    if (def === undefined) {
        return false;
    }
    return def.kind !== "open" || G.spaces[id].fortress;
};

export const capitalSpacesFor = (G: VQGame, p: Power): string[] => {
    if (p === "hre" && G.hreCapital !== undefined) {
        return [G.hreCapital, ...CAPITAL_SPACES.hre.filter((id) => id !== G.hreCapital)];
    }
    // Rule 23.6: the Protestant may have two capitals, one for Huguenot units
    // in France and one for Dutch units in the Netherlands.  Each is
    // designated during a rebellion in its own area; until then the printed
    // campaign capitals (La Rochelle and Amsterdam) serve as the fallbacks.
    // A marker the Protestant lost waits on the Turn Track, so its area has no
    // capital until a later rebellion designates one.
    if (p === "protestant") {
        const capitals: string[] = [];
        if (G.protestantCapitalOffMap !== true) capitals.push(G.protestantCapital ?? "laRochelle");
        if (G.dutchCapitalOffMap !== true) capitals.push(G.dutchCapital ?? "amsterdam");
        return [...new Set(capitals)];
    }
    return CAPITAL_SPACES[p];
};

/**
 * Rule 23.6: a designated capital "remains in that space unless the space
 * falls to another major power", when its marker goes to the Turn Track and a
 * later rebellion may designate a new one.  Called at the Winter Phase so the
 * return-home procedure never sends units to a capital that just fell.
 */
export const maintainProtestantCapitals = (G: VQGame): void => {
    if (G.protestantCapital !== undefined && G.spaces[G.protestantCapital]?.control !== "protestant") {
        pushLog(G, `The Protestant loses its Huguenot capital in ${SPACE_BY_ID[G.protestantCapital].name}.`);
        delete G.protestantCapital;
        G.protestantCapitalOffMap = true;
    }
    if (G.dutchCapital !== undefined && G.spaces[G.dutchCapital]?.control !== "protestant") {
        pushLog(G, `The Protestant loses its Dutch capital in ${SPACE_BY_ID[G.dutchCapital].name}.`);
        delete G.dutchCapital;
        G.dutchCapitalOffMap = true;
    }
};

export const capitalOf = (G: VQGame, p: Power): string | undefined => {
    const controlledCap = capitalSpacesFor(G, p).find((id) => {
        const c = G.spaces[id].control;
        return c === p || (isPower(c) && allied(G, p, c));
    });
    if (controlledCap !== undefined) {
        return controlledCap;
    }
    return KEY_SPACES.find((id) => G.spaces[id].control === p);
};

/** Bring leaders waiting in the pool onto the map (Spring Deployment, 10.4). */
const isDefaultLeader = (id: string): boolean => id.startsWith("default-");

/** A leader waiting on the Turn Track for a future Spring Deployment. */
export interface ScheduledLeaderEntry {
    id: string;
    power: Power;
    turn: number;
}

/**
 * Leaders in the pool whose arrival is scheduled after the current turn and
 * before the scenario ends.  This is the public Turn Track: the Leader Entry
 * Table (8.1) plus leaders returning from the pool (battle losses, Orange after
 * a rebellion).  Leaders held off-map have no `returnTurn` and are never
 * scheduled; default leaders are a fallback, not an entry.
 */
export const scheduledLeaderEntries = (G: VQGame): ScheduledLeaderEntry[] =>
    Object.keys(G.leaders)
        .filter((id) => {
            const def = LEADER_BY_ID[id];
            const state = G.leaders[id];
            return def !== undefined && !isDefaultLeader(id) && state.location === "pool" &&
                state.returnTurn !== undefined && state.returnTurn > G.year && state.returnTurn <= G.endTurn;
        })
        .map((id) => ({id, power: LEADER_BY_ID[id].power, turn: G.leaders[id].returnTurn!}))
        .sort((a, b) => a.turn - b.turn || POWER_INDEX[a.power] - POWER_INDEX[b.power] || a.id.localeCompare(b.id));

export const removeDefaultLeader = (G: VQGame, p: Power): void => {
    const def = DEFAULT_LEADER_BY_POWER[p];
    if (def === undefined) return;
    const state = G.leaders[def.id];
    if (state === undefined) return;
    if (G.spaces[state.location] !== undefined) {
        G.spaces[state.location].leaders = G.spaces[state.location].leaders.filter((id) => id !== def.id);
    } else if (G.seaZones[state.location as SeaZoneID] !== undefined) {
        G.seaZones[state.location as SeaZoneID].leaders = G.seaZones[state.location as SeaZoneID].leaders.filter((id) => id !== def.id);
    }
    delete G.leaders[def.id];
    pushLog(G, `${def.name} leaves play because a standard army leader arrived.`);
};

/** Rule 5.1: add a default army leader after the last standard army leader is removed. */
export const ensureDefaultLeader = (G: VQGame, p: Power): void => {
    const def = DEFAULT_LEADER_BY_POWER[p];
    if (def === undefined || G.leaders[def.id] !== undefined) return;
    const standardInPlay = Object.keys(G.leaders).some((id) => {
        const leader = LEADER_BY_ID[id];
        const state = G.leaders[id];
        return id !== def.id && leader?.power === p && isArmyKind(leader) &&
            state.location !== "pool" && state.location !== "offMap";
    });
    if (standardInPlay) return;
    G.leaders[def.id] = {id: def.id, location: "pool", returnTurn: G.year + 1};
    pushLog(G, `${powerLabel(p)} places a Default Leader on the Turn Track.`);
};

/** Home ports a returning naval leader may currently be placed in. */
export const homePortsFor = (G: VQGame, p: Power): string[] =>
    SPACES.filter((space) => spaceHomes(space).includes(p) && space.ports !== undefined &&
        G.spaces[space.id].siege === undefined && !G.spaces[space.id].unrest &&
        friendlyControlled(G, p, space.id)).map((space) => space.id);

export const placeArrivingLeader = (G: VQGame, id: string, destination: string): void => {
    const def = LEADER_BY_ID[id];
    G.spaces[destination].leaders.push(id);
    G.leaders[id] = {id, location: destination};
    pushLog(G, `${def?.name ?? id} arrives in ${SPACE_BY_ID[destination].name}.`);
};

/**
 * Safe fallback for a pending naval port choice: put the leader in the first
 * port that is still legal (normally the first option recorded on arrival).
 * If no port is legal the leader stays in the pool.
 */
export const autoPlaceNavalLeaderArrivals = (G: VQGame, p: Power): void => {
    const pending = (G.navalLeaderArrivals ?? []).filter((entry) => entry.power === p);
    if (pending.length === 0) return;
    for (const entry of pending) {
        const legal = homePortsFor(G, p);
        const destination = entry.ports.find((port) => legal.includes(port)) ?? legal[0];
        if (destination !== undefined) placeArrivingLeader(G, entry.leader, destination);
    }
    G.navalLeaderArrivals = (G.navalLeaderArrivals ?? []).filter((entry) => entry.power !== p);
    if (G.navalLeaderArrivals.length === 0) delete G.navalLeaderArrivals;
};

/**
 * Safe fallback for a skipped Tournament Orange choice: place him in the
 * Protestant capital.  If no friendly capital is available he stays in the pool
 * for a later Spring Deployment.
 */
export const autoResolveOrangeArrival = (G: VQGame): void => {
    if (!G.orangeArrivalPending) return;
    delete G.orangeArrivalPending;
    const cap = capitalOf(G, "protestant");
    if (cap !== undefined && G.spaces[cap] !== undefined && friendlyControlled(G, "protestant", cap) && !G.spaces[cap].unrest) {
        placeArrivingLeader(G, "orange", cap);
    }
};

/**
 * Bring leaders waiting in the pool onto the map (Spring Deployment, 10.4).
 * With `interactive`, naval leaders record a pending home-port choice for the
 * owning player instead of being placed immediately (the UI/choice stage then
 * calls chooseNavalLeaderPort). Without it, or when no port is legal, the
 * original automatic placement applies.
 */
/** Protestant army leaders the Scenario Book places directly instead of deferring. */
const ORANGE_ARRIVAL_LEADERS = ["orange"];

export const arriveLeaders = (G: VQGame, options?: {interactive?: boolean}): void => {
    for (const p of POWERS) {
        if (ownerOf(G, p) === undefined) continue;
        const cap = capitalOf(G, p);
        const ids = Object.keys(G.leaders);
        for (const id of ids) {
            const def = LEADER_BY_ID[id];
            const st = G.leaders[id];
            if (def === undefined || def.power !== p || isDefaultLeader(id) || st.location !== "pool" ||
                (st.returnTurn ?? 0) > G.year) continue;
            // Rule 10 step 4: "Don John is placed as either an army leader or a
            // naval leader."  A dual leader arrives as an army leader (into a
            // fortified home space) and may switch to naval later.
            if (isNavalKind(def) && !isArmyKind(def)) {
                const ports = homePortsFor(G, p);
                // No legal port: the leader keeps waiting in the pool.
                if (ports.length === 0) continue;
                if (options?.interactive) {
                    const pending = G.navalLeaderArrivals ?? [];
                    if (!pending.some((entry) => entry.leader === id)) {
                        G.navalLeaderArrivals = [...pending, {leader: id, power: p, ports}];
                        pushLog(G, `${def.name} returns from the pool; ${powerLabel(p)} must choose a home port.`);
                    }
                    continue;
                }
                placeArrivingLeader(G, id, ports[0]);
                continue;
            }
            // Tournament: Orange arrives with his entry-turn pool marker removed,
            // but the Protestant player may hold him back to lead a rebellion
            // (Scenario Book p. 9).  In interactive mode raise the flag and let
            // the player choose; non-interactive (and endPhaseTurn fallback)
            // places him in the capital automatically.
            if (options?.interactive && id === "orange" && G.scenario === "tournament" &&
                !G.orangeArrivalPending) {
                G.orangeArrivalPending = true;
                pushLog(G, "William of Orange has arrived; Protestant must choose to place him in the capital or hold him back for a rebellion.");
                continue;
            }
            // Rule 10.4: "Army leaders are placed in any fortified home space
            // under friendly control. ... If no such space exists, the leader
            // remains on the Turn Track until next turn.  The Protestant player
            // has the option of not immediately adding his leaders to the map
            // and instead waiting to add them during a rebellion action."
            // Protestant leaders therefore stay in the pool until a rebellion
            // brings them in; the rest take the capital when it is a fortified
            // friendly home space, else another such space.
            // Rule 10.4: "The Protestant player has the option of not
            // immediately adding his leaders to the map and instead waiting to
            // add them during a rebellion action."  Huguenot/Dutch army leaders
            // use their pool marker that way, so they are not auto-placed; the
            // Scenario Book still puts William of Orange in the capital.
            if (p === "protestant" && !ORANGE_ARRIVAL_LEADERS.includes(id)) continue;
            const fortifiedHome = (id: string): boolean =>
                G.spaces[id] !== undefined && isFortifiedSpace(G, id) && spaceHomes(SPACE_BY_ID[id]).includes(p) &&
                friendlyControlled(G, p, id) && !G.spaces[id].unrest;
            const destination = [cap, ...SPACES.map((def) => def.id).filter((id) => isFortifiedSpace(G, id))]
                .find((id): id is string => id !== undefined && fortifiedHome(id));
            if (destination === undefined) continue;
            placeArrivingLeader(G, id, destination);
        }
        const standardInPlay = Object.keys(G.leaders).some((id) => {
            const leader = LEADER_BY_ID[id];
            const state = G.leaders[id];
            return leader?.power === p && isArmyKind(leader) && !isDefaultLeader(id) &&
                state.location !== "pool" && state.location !== "offMap";
        });
        if (standardInPlay) {
            removeDefaultLeader(G, p);
            continue;
        }
        const defaultDef = DEFAULT_LEADER_BY_POWER[p];
        const defaultState = defaultDef === undefined ? undefined : G.leaders[defaultDef.id];
        if (defaultDef !== undefined && defaultState !== undefined && defaultState.location === "pool" &&
            (defaultState.returnTurn ?? 0) <= G.year &&
            cap !== undefined && G.spaces[cap] !== undefined && friendlyControlled(G, p, cap) && !G.spaces[cap].unrest) {
            G.spaces[cap].leaders.push(defaultDef.id);
            G.leaders[defaultDef.id] = {id: defaultDef.id, location: cap};
            pushLog(G, `${defaultDef.name} arrives in ${SPACE_BY_ID[cap].name}.`);
        }
    }
};

export const isHomeSpace = (id: string, p: Power): boolean => {
    const def = SPACE_BY_ID[id];
    return def !== undefined && spaceHomes(def).includes(p);
};

/** True when the space treats `p` as a home (any split-home half). */
export const spaceTreatsAsHome = (G: VQGame, def: SpaceDef, p: Power): boolean =>
    spaceHomes(def).includes(p) || (G.parisHuguenotHome === true && def.id === "paris" && p === "protestant");

/** #109: Netherlands spaces with both Spanish and Protestant home colours. */
export const isDutchTwoColorSpace = (def: SpaceDef): boolean =>
    def.area === "netherlands" && spaceHomes(def).includes("spain") && spaceHomes(def).includes("protestant");

/**
 * #18 City State Rebels (FAQ): an occupied, fortified home space is a legal
 * target only when its controller neither treats it as home nor is allied
 * with the home power that would receive the space if the garrison is wiped
 * out. An independent home power has no allies, so only the "treats it as
 * home" restriction can apply to those city states.
 */
export const isCityRebelsTarget = (G: VQGame, id: string): boolean => {
    const def = SPACE_BY_ID[id];
    const state = G.spaces[id];
    if (def === undefined || state === undefined || !isFortifiedSpace(G, id)) return false;
    // "Treats it as home": the controller is a home power for this space.
    if (spaceHomes(def).includes(state.control)) return false;
    // The receiving home is the home that would take the space when the
    // garrison is wiped — for a split-home space the non-initial half
    // (Protestant for both Dutch and Huguenot splits); otherwise the sole home.
    const receiver = cityRebelsReceiver(def);
    if (isPower(state.control)) {
        return !(isPower(receiver) && friendlyController(G, state.control as Power, receiver) ||
            (!isPower(receiver) && receiver !== "independent" && friendlyController(G, state.control as Power, receiver as never)));
    }
    return true;
};

export const cityRebelsReceiver = (def: SpaceDef): Controller =>
    def.homes !== undefined ? def.homes.find((h) => h !== def.home) ?? def.home : def.home;

export const nearestFriendlyFortified = (G: VQGame, p: Power, from: string): string | undefined => {
    const queue = [from];
    const seen = new Set([from]);
    while (queue.length > 0) {
        const cur = queue.shift() as string;
        if (cur !== from && friendlyControlled(G, p, cur) && isFortifiedSpace(G, cur) && !G.spaces[cur].unrest && !spaceHasEnemyLand(G, p, cur)) {
            return cur;
        }
        for (const n of landNeighbors(cur)) {
            if (seen.has(n.id)) {
                continue;
            }
            const ns = G.spaces[n.id];
            if (!friendlyControlled(G, p, n.id) || ns.unrest || spaceHasEnemyLand(G, p, n.id)) {
                continue;
            }
            seen.add(n.id);
            queue.push(n.id);
        }
    }
    return undefined;
};

export const nearestFriendlyPort = (G: VQGame, p: Power, fromZone: SeaZoneID): string | undefined => {
    for (const port of zonePorts(fromZone)) {
        if (friendlyControlled(G, p, port) && !G.spaces[port].unrest) {
            return port;
        }
    }
    return undefined;
};

/**
 * Line of communication (rules 12.1): BFS over land + sea.  Land steps go
 * through friendly, unrest-free, enemy-free spaces; sea steps go through a
 * sea zone containing friendly naval units with no enemy naval units, then
 * out to its ports.  Any number of sea zones may be chained.
 */
export const hasLOC = (G: VQGame, p: Power, target: string): boolean => {
    if (G.scenario === "tutorial") {
        if (!tutorialSpaceAllowed(target)) return false;
        const starts = SPACES.filter((space) => tutorialSpaceAllowed(space.id) && isFortifiedSpace(G, space.id) &&
            spaceHomes(space).some((home) => friendlyController(G, p, home)) && friendlyControlled(G, p, space.id) && !G.spaces[space.id].unrest).map((space) => space.id);
        const queue = [...starts];
        const visited = new Set(queue);
        while (queue.length) {
            const current = queue.shift()!;
            if (current === target) return true;
            const neighbors = isSeaZone(current) ? [...SEA_ZONE_BY_ID[current].adjacent, ...zonePorts(current as SeaZoneID)] :
                [...landNeighbors(current).map((neighbor) => neighbor.id), ...portZones(current)];
            for (const next of neighbors) {
                if (visited.has(next)) continue;
                if (next === target) return true;
                if (isSeaZone(next)) {
                    if (!ownersWithNaval(G, next).some((owner) => friendlyController(G, p, owner)) ||
                        ownersWithNaval(G, next).some((owner) => !friendlyController(G, p, owner))) continue;
                } else if (!tutorialSpaceAllowed(next) || !friendlyControlled(G, p, next) || G.spaces[next].unrest ||
                    spaceHasEnemyLand(G, p, next) || spaceHasEnemyNaval(G, p, next)) continue;
                visited.add(next);
                queue.push(next);
            }
        }
        return false;
    }
    if (SPACE_BY_ID[target] === undefined) {
        return false;
    }
    const passable = (id: string): boolean =>
        friendlyControlled(G, p, id) && !G.spaces[id].unrest && !spaceHasEnemyLand(G, p, id) &&
        !spaceHasEnemyNaval(G, p, id) && !spaceHasEnemyLeader(G, p, id);
    const starts: string[] = [];
    for (const def of SPACES) {
        if (friendlyControlled(G, p, def.id) && isFortifiedSpace(G, def.id) && !G.spaces[def.id].unrest &&
            spaceHomes(def).some((home) => friendlyHomeController(G, p, home))) {
            starts.push(def.id);
        }
    }
    // Unified BFS over land + sea (Rule 12.1): land steps through friendly,
    // unrest-free, enemy-free land; sea steps through a sea zone containing
    // friendly naval units with no enemy naval units, then to its ports.
    // This generalises the previous one-sea-hop simplification to any
    // number of sea zones in the chain.
    const queue: string[] = starts.slice();
    const seen = new Set<string>(starts);
    const seaPassable = (zone: SeaZoneID): boolean => {
        if (spaceHasEnemyNaval(G, p, zone)) return false;
        // Blocked by enemy naval presence anywhere in the zone.
        if (ownersWithNaval(G, zone).some((owner) => !friendlyController(G, p, owner))) return false;
        return ownersWithNaval(G, zone).some((owner) => friendlyController(G, p, owner));
    };
    while (queue.length > 0) {
        const cur = queue.shift() as string;
        if (cur === target) return true;
        const neighbors: string[] = isSeaZone(cur)
            ? [...SEA_ZONE_BY_ID[cur as SeaZoneID].adjacent, ...zonePorts(cur as SeaZoneID)]
            : [...landNeighbors(cur).map((n) => n.id), ...portZones(cur)];
        for (const next of neighbors) {
            if (seen.has(next)) continue;
            if (next === target) return true;
            if (isSeaZone(next)) {
                if (!seaPassable(next as SeaZoneID)) continue;
            } else if (!passable(next)) {
                continue;
            }
            seen.add(next);
            queue.push(next);
        }
    }
    return false;
};

export const ownersWithNavalInZone = (G: VQGame, zone: SeaZoneID): Controller[] =>
    Object.keys(G.seaZones[zone].naval) as Controller[];

export const canControlSpace = (G: VQGame, p: Power, space: string): { ok: boolean; reason?: string } => {
    const s = G.spaces[space];
    const def = SPACE_BY_ID[space];
    if (s === undefined || def === undefined) {
        return {ok: false, reason: "unknown space"};
    }
    if (isFortifiedSpace(G, space)) {
        return {ok: false, reason: "fortified spaces need a siege"};
    }
    if (s.control === p) {
        return {ok: false, reason: "already controlled"};
    }
    // Rule 12.2: "The space is not occupied by land units from another power
    // (unless those units are allies of the active power)."  Non-allied units
    // of any power — not only powers currently at war — block control.
    if (ownersWithLand(G, space).some((c) => !friendlyController(G, p, c) && landCount(G.spaces[space].land[c]) > 0)) {
        return {ok: false, reason: "enemy units present"};
    }
    if (!hasLOC(G, p, space)) {
        return {ok: false, reason: "no line of communication"};
    }
    // Rule 12.2: "The space is independent or controlled by an enemy power."
    // A minor power's space counts only when the active power is at war with
    // that minor; an allied minor's space is not a legal target either.
    const enemyControlled = s.control === "independent" ||
        (isPower(s.control) ? atWar(G, p, s.control) : atWarWithMinor(G, p, s.control as MinorPower));
    if (!enemyControlled) {
        return {ok: false, reason: "target must be independent or enemy-controlled"};
    }
    const friendlyPresent = ownersWithLand(G, space).some((c) => c === p && landCount(G.spaces[space].land[c]) > 0);
    if (friendlyPresent) {
        return {ok: true};
    }
    const adjacentFriendly = landNeighbors(space).some((n) => !n.pass && ownersWithLand(G, n.id).some((c) => c === p && landCount(G.spaces[n.id].land[c]) > 0));
    if (!adjacentFriendly) {
        return {ok: false, reason: "no friendly units in or adjacent to the space"};
    }
    const enemyAdjacent = landNeighbors(space).some((n) => !n.pass && spaceHasEnemyLand(G, p, n.id));
    if (enemyAdjacent) {
        return {ok: false, reason: "enemy units adjacent"};
    }
    return {ok: true};
};

// --------------------------------------------------------------------------
// Religion
// --------------------------------------------------------------------------

const PROTESTANT_POWERS: Controller[] = ["england", "protestant", "scotland"];
const CATHOLIC_POWERS: Controller[] = ["spain", "france", "papacy", "portugal", "venice", "ireland"];

export const unitReligion = (c: Controller): Religion | "unaligned" => {
    if (PROTESTANT_POWERS.includes(c)) {
        return "protestant";
    }
    if (CATHOLIC_POWERS.includes(c)) {
        return "catholic";
    }
    return "unaligned";
};

const spaceHasReligionUnits = (G: VQGame, space: string, religion: Religion): boolean => {
    const s = G.spaces[space];
    if (religion === "catholic" && G.espionage?.jesuits.includes(space)) return true;
    for (const c of Object.keys(s.land) as Controller[]) {
        if (unitReligion(c) === religion && (s.land[c]?.regular ?? 0) > 0) {
            return true;
        }
    }
    for (const c of Object.keys(s.naval) as Controller[]) {
        if (unitReligion(c) === religion && navalCount(s.naval[c]) > 0) {
            return true;
        }
    }
    return false;
};

const conversionCandidates = (G: VQGame, side: Religion, areas: ReligionArea[], base?: string[]): string[] => {
    const other: Religion = side === "protestant" ? "catholic" : "protestant";
    return areas.flatMap((area) => {
        const inArea = SPACES.filter((s) => s.area === area);
        const remainingOther = inArea.filter((s) => G.spaces[s.id].religion === other).length;
        if (remainingOther <= 1) {
            return [];
        }
        return inArea.filter((s) => {
            const st = G.spaces[s.id];
            // Rule 12.4: "Spaces under unrest may be the target of Protestant and
            // Catholic Conversion attempts or Rebellions."  Only the adjacent base
            // space must be unrest-free (checked below), not the target itself.
            if (st.religion !== other) {
                return false;
            }
            const isSide = (id: string): boolean =>
                base !== undefined ? base.includes(id) : G.spaces[id].religion === side;
            // Adjacent (or port-connected) space already of the target religion.
            const adjacent = landNeighbors(s.id).some((n) => isSide(n.id) && !G.spaces[n.id].unrest)
                || (s.ports ?? []).some((z) => zonePorts(z).some((port) => port !== s.id && isSide(port) && !G.spaces[port].unrest));
            if (!adjacent) {
                return false;
            }
            return true;
        }).map((s) => s.id);
    });
};

export const religionCandidates = (G: VQGame, side: Religion, area: ReligionArea, base?: string[]): string[] =>
    conversionCandidates(G, side, [area], base);

const conversionAreasOf = (area: ReligionArea | ReligionArea[]): ReligionArea[] =>
    Array.isArray(area) ? area : [area];

const conversionAreaLabel = (areas: ReligionArea[]): string =>
    areas.map((area) => AREA_NAMES[area].en).join(" + ");

const pickCandidate = (G: VQGame, ctx: Ctx, side: Religion, area: ReligionArea | ReligionArea[], allowUnits: boolean, base?: string[]): string | undefined => {
    let candidates = conversionCandidates(G, side, conversionAreasOf(area), base);
    if (!allowUnits) {
        candidates = candidates.filter((id) => !spaceHasReligionUnits(G, id, side === "protestant" ? "catholic" : "protestant"));
    }
    if (candidates.length === 0) {
        return undefined;
    }
    // Prefer keys, then randomly among the best.
    const keys = candidates.filter((id) => SPACE_BY_ID[id].kind === "key");
    const pool = keys.length > 0 ? keys : candidates;
    const shuffled = shuffle(ctx, pool.slice());
    return shuffled[0];
};

export const checkCyprusVp = (G: VQGame, power: Power, location: string): void => {
    if (power !== "ottoman" || G.cyprusAwarded === true || G.cyprusTarget !== location) return;
    G.cyprusAwarded = true;
    addVp(G, "ottoman", 1);
    pushLog(G, "The Ottoman seizes the Cyprus VP target and gains 1 VP.");
};

const rollConversionDice = (
    ctx: Ctx,
    attempts: number,
    autoSix: boolean,
    rollOptions: {fivesAsSix?: boolean; threesAsFour?: boolean},
): number[] => {
    const dice: number[] = [];
    for (let i = 0; i < attempts; i++) {
        dice.push(i === 0 && autoSix ? 6 : die(ctx, 6));
    }
    return dice.map((d) => rollOptions.fivesAsSix && d === 5 ? 6 :
        rollOptions.threesAsFour && d === 3 ? 4 : d);
};

/**
 * Apply a batch of already-adjusted conversion dice (rules 18.5), allocating
 * the major/minor conversions and unrest automatically.  The interactive
 * caller may lower one "6" to a "5" before calling this (Step 4).
 */
const ensureProtestantOffMapState = (G: VQGame): void => {
    // The reduced map may already be at an area's final Protestant space while
    // the printed track still counts spaces that are not drawn.  Catholic
    // conversions remove those off-map spaces so the official marker can fall
    // to the printed Catholic-victory threshold.
    if (G.protestantOffMapInitial === undefined) {
        const mapByArea: Record<ReligionArea, number> = {
            france: protestantSpacesInArea(G, "france"),
            netherlands: protestantSpacesInArea(G, "netherlands"),
            england: protestantSpacesInArea(G, "england"),
            scotland: protestantSpacesInArea(G, "scotland"),
        };
        G.protestantOffMapInitial = apportionOffMapSpaces(
            Math.max(0, G.protestantSpacesStart - G.protestantSpacesMapAtStart), mapByArea);
    }
    if (G.protestantOffMapConverted === undefined) {
        G.protestantOffMapConverted = {france: 0, netherlands: 0, england: 0, scotland: 0};
    }
};

const conversionBaseSpaces = (G: VQGame, side: Religion): string[] =>
    SPACES.filter((space) => G.spaces[space.id].religion === side).map((space) => space.id);

/** Legal target spaces for a conversion die. `allowUnits` is Step 6's saved-major exception. */
const conversionAllowedTargets = (
    G: VQGame, pending: PendingConversion, allowUnits: boolean, base: string[],
): string[] => {
    let candidates = conversionCandidates(G, pending.side, pending.areas ?? [pending.area], base);
    if (!allowUnits) {
        const other: Religion = pending.side === "protestant" ? "catholic" : "protestant";
        candidates = candidates.filter((id) => !spaceHasReligionUnits(G, id, other));
    }
    return candidates;
};

const tryRestoreOffMapConversion = (G: VQGame, pending: PendingConversion): boolean => {
    const allocation = pending.allocation;
    if (allocation === undefined || pending.side !== "protestant" ||
        G.protestantOffMapConverted === undefined) return false;
    for (const targetArea of pending.areas ?? [pending.area]) {
        // Only fall back to a missing (off-map) space when the map itself has
        // at most its final Catholic space in this area.
        const remainingCatholic = SPACES.filter((s) => s.area === targetArea &&
            G.spaces[s.id].religion === "catholic").length;
        const convertedOffMap = G.protestantOffMapConverted[targetArea] ?? 0;
        if (remainingCatholic > 1 || remainingCatholic + convertedOffMap <= 1) continue;
        G.protestantOffMapConverted[targetArea] -= 1;
        allocation.offMapRestored += 1;
        return true;
    }
    return false;
};

const tryConvertOffMapConversion = (G: VQGame, pending: PendingConversion): boolean => {
    const allocation = pending.allocation;
    if (allocation === undefined || pending.side !== "catholic" ||
        G.protestantOffMapInitial === undefined || G.protestantOffMapConverted === undefined) return false;
    for (const targetArea of pending.areas ?? [pending.area]) {
        const remainingMap = SPACES.filter((s) => s.area === targetArea &&
            G.spaces[s.id].religion === "protestant").length;
        if (remainingMap !== 1) continue;
        const remaining = (G.protestantOffMapInitial[targetArea] ?? 0) -
            (G.protestantOffMapConverted[targetArea] ?? 0);
        if (remaining <= 0) continue;
        G.protestantOffMapConverted[targetArea] += 1;
        allocation.offMapConverted += 1;
        return true;
    }
    return false;
};

/**
 * Rule 18.5 steps 5-7 interactive allocation.  Starts after the Step 4
 * (nullify) decision and returns true when no player decision is left.
 */
export const beginConversionAllocation = (G: VQGame, pending: PendingConversion, nullified: boolean): boolean => {
    ensureProtestantOffMapState(G);
    const ones = pending.dice.filter((die) => die === 1).length;
    const markers = pending.unrestOnOnes
        ? Math.max(0, ones + pending.extraUnrest - (nullified ? 1 : 0))
        : Math.max(0, (ones > 0 ? 1 : 0) + pending.extraUnrest - (nullified ? 1 : 0));
    pending.allocation = {
        majorPending: pending.dice.filter((die) => die === 6).length,
        savedMajors: 0,
        minors: pending.dice.filter((die) => die === 4 || die === 5).length,
        converted: [],
        markers,
        baseMajor: conversionBaseSpaces(G, pending.side),
        offMapConverted: 0,
        offMapRestored: 0,
        unrestPlaced: 0,
    };
    return advanceConversionAllocation(G, pending);
};

/**
 * Consume any forced/off-map conversions and report whether the batch is done.
 * Returning false means the player still has to choose a Step 5 major action,
 * a Step 6 target, or a Step 7 Unrest space.
 */
export const advanceConversionAllocation = (G: VQGame, pending: PendingConversion): boolean => {
    const allocation = pending.allocation;
    if (allocation === undefined) return false;
    if (allocation.majorPending > 0) return false;
    if (allocation.baseMinor === undefined) allocation.baseMinor = conversionBaseSpaces(G, pending.side);
    let guard = 0;
    while (guard++ < 500) {
        if (allocation.minors > 0) {
            if (conversionAllowedTargets(G, pending, false, allocation.baseMinor).length > 0) return false;
            if (tryRestoreOffMapConversion(G, pending) || tryConvertOffMapConversion(G, pending)) {
                allocation.minors -= 1;
                continue;
            }
            allocation.minors = 0;
            continue;
        }
        if (allocation.savedMajors > 0) {
            if (conversionAllowedTargets(G, pending, true, allocation.baseMinor).length > 0) return false;
            if (tryRestoreOffMapConversion(G, pending) || tryConvertOffMapConversion(G, pending)) {
                allocation.savedMajors -= 1;
                continue;
            }
            allocation.savedMajors = 0;
            continue;
        }
        break;
    }
    if (allocation.markers > 0 && allocation.converted.some((id) => !G.spaces[id].unrest)) return false;
    allocation.markers = 0;
    return true;
};

/** Options for the current interactive conversion allocation step. */
export const conversionAllocationChoices = (G: VQGame, pending: PendingConversion): {id: string; label: string}[] => {
    const allocation = pending.allocation;
    if (allocation === undefined) return [];
    const choice = (id: string, label: string): {id: string; label: string} => ({id, label});
    const name = (id: string): string => SPACE_BY_ID[id]?.name ?? id;
    const result: {id: string; label: string}[] = [];
    if (allocation.majorPending > 0) {
        result.push(choice("save", "Save this 6 for Step 6"));
        for (const id of conversionAllowedTargets(G, pending, false, allocation.baseMajor)) {
            result.push(choice(`flip:${id}`, `Flip ${name(id)} (major conversion)`));
        }
        return result;
    }
    if (allocation.minors > 0 && allocation.baseMinor !== undefined) {
        for (const id of conversionAllowedTargets(G, pending, false, allocation.baseMinor)) {
            result.push(choice(`minor:${id}`, `Minor conversion: ${name(id)}`));
        }
    }
    if (allocation.savedMajors > 0 && allocation.baseMinor !== undefined) {
        for (const id of conversionAllowedTargets(G, pending, true, allocation.baseMinor)) {
            result.push(choice(`major:${id}`, `Saved major conversion: ${name(id)}`));
        }
    }
    if (allocation.minors === 0 && allocation.savedMajors === 0 && allocation.markers > 0) {
        for (const id of allocation.converted.filter((space) => !G.spaces[space].unrest)) {
            result.push(choice(`unrest:${id}`, `Place Unrest in ${name(id)}`));
        }
    }
    return result;
};

/** Apply one already-validated allocation choice; returns false without mutating on mismatch. */
export const applyConversionAllocationChoice = (G: VQGame, pending: PendingConversion, choice: string): boolean => {
    const allocation = pending.allocation;
    if (allocation === undefined) return false;
    if (choice === "save") {
        if (allocation.majorPending <= 0) return false;
        allocation.majorPending -= 1;
        allocation.savedMajors += 1;
        return true;
    }
    const separator = choice.indexOf(":");
    if (separator < 0) return false;
    const kind = choice.slice(0, separator);
    const target = choice.slice(separator + 1);
    if (kind === "flip") {
        if (allocation.majorPending <= 0 ||
            !conversionAllowedTargets(G, pending, false, allocation.baseMajor).includes(target)) return false;
        G.spaces[target].religion = pending.side;
        allocation.converted.push(target);
        allocation.majorPending -= 1;
        return true;
    }
    if (kind === "minor") {
        if (allocation.minors <= 0 || allocation.baseMinor === undefined ||
            !conversionAllowedTargets(G, pending, false, allocation.baseMinor).includes(target)) return false;
        G.spaces[target].religion = pending.side;
        allocation.converted.push(target);
        allocation.minors -= 1;
        return true;
    }
    if (kind === "major") {
        if (allocation.savedMajors <= 0 || allocation.baseMinor === undefined ||
            !conversionAllowedTargets(G, pending, true, allocation.baseMinor).includes(target)) return false;
        G.spaces[target].religion = pending.side;
        allocation.converted.push(target);
        allocation.savedMajors -= 1;
        return true;
    }
    if (kind === "unrest") {
        if (allocation.majorPending > 0 || allocation.minors > 0 || allocation.savedMajors > 0 ||
            allocation.markers <= 0 || !allocation.converted.includes(target) || G.spaces[target].unrest) return false;
        G.spaces[target].unrest = true;
        allocation.markers -= 1;
        allocation.unrestPlaced += 1;
        return true;
    }
    return false;
};

/** Public log lines once every allocation die has been spent. */
export const finishConversionAllocation = (G: VQGame, pending: PendingConversion): void => {
    const allocation = pending.allocation;
    if (allocation === undefined) return;
    const areas = pending.areas ?? [pending.area];
    G.lastRolls = `${pending.side} conversions in ${conversionAreaLabel(areas)}: [${pending.dice.join(", ")}]`;
    pushLog(G, `${powerLabel(pending.power)}: ${G.lastRolls}`);
    if (allocation.converted.length > 0) {
        pushLog(G, `Converted: ${allocation.converted.map((id) => SPACE_BY_ID[id].name).join(", ")}${allocation.unrestPlaced > 0 ? `; unrest in ${allocation.unrestPlaced} space(s)` : ""}.`);
    } else if (allocation.offMapConverted === 0 && allocation.offMapRestored === 0) {
        pushLog(G, "No conversions possible.");
    }
    if (allocation.offMapConverted > 0) {
        pushLog(G, `Converted off-map: ${allocation.offMapConverted} Protestant space(s).`);
    }
    if (allocation.offMapRestored > 0) {
        pushLog(G, `Restored off-map: ${allocation.offMapRestored} Protestant space(s).`);
    }
};

/** Safety net only: finish an allocation with deterministic first choices. */
export const autoCompleteConversionAllocation = (G: VQGame, pending: PendingConversion): void => {
    let guard = 0;
    while (!advanceConversionAllocation(G, pending) && guard++ < 2000) {
        const choices = conversionAllocationChoices(G, pending);
        if (choices.length === 0) break;
        if (!applyConversionAllocationChoice(G, pending, choices[0].id)) break;
    }
    finishConversionAllocation(G, pending);
};

const conversionInteractive = (ctx: Ctx): boolean => ctx.events?.setActivePlayers !== undefined;

export const applyConversionRolls = (
    G: VQGame,
    ctx: Ctx,
    p: Power,
    side: Religion,
    area: ReligionArea | ReligionArea[],
    adjusted: number[],
    extraUnrest = 0,
    unrestOnOnes = false,
    nullifyOneUnrest = false,
): string => {
    const areas = conversionAreasOf(area);
    const ones = adjusted.filter((d) => d === 1).length;
    const minor = adjusted.filter((d) => d === 4 || d === 5).length;
    const major = adjusted.filter((d) => d === 6).length;
    const converted: string[] = [];
    let offMapConverted = 0;
    let offMapRestored = 0;
    ensureProtestantOffMapState(G);
    const convertOffMap = (): boolean => {
        if (side !== "catholic" || G.protestantOffMapInitial === undefined ||
            G.protestantOffMapConverted === undefined) return false;
        for (const targetArea of areas) {
            const remainingMap = SPACES.filter((s) => s.area === targetArea &&
                G.spaces[s.id].religion === "protestant").length;
            if (remainingMap !== 1) continue;
            const remaining = (G.protestantOffMapInitial[targetArea] ?? 0) - (G.protestantOffMapConverted[targetArea] ?? 0);
            if (remaining <= 0) continue;
            G.protestantOffMapConverted[targetArea] += 1;
            offMapConverted += 1;
            return true;
        }
        return false;
    };
    const restoreOffMap = (): boolean => {
        if (side !== "protestant" || G.protestantOffMapConverted === undefined) return false;
        for (const targetArea of areas) {
            // Only fall back to a missing (off-map) space when the map itself has
            // at most its final Catholic space in this area.  Otherwise the normal
            // adjacency and core-presence checks stay authoritative.
            const remainingCatholic = SPACES.filter((s) => s.area === targetArea &&
                G.spaces[s.id].religion === "catholic").length;
            const convertedOffMap = G.protestantOffMapConverted[targetArea] ?? 0;
            if (remainingCatholic > 1 || remainingCatholic + convertedOffMap <= 1) continue;
            G.protestantOffMapConverted[targetArea] -= 1;
            offMapRestored += 1;
            return true;
        }
        return false;
    };
    // Rule 18.5 condition (b): the adjacent base space must have carried the
    // converting religion "at the start of this step", so conversions made by
    // this action may not extend the base for the next die.
    const baseSpaces = SPACES.filter((def) => G.spaces[def.id].religion === side).map((def) => def.id);
    for (let i = 0; i < major; i++) {
        const target = pickCandidate(G, ctx, side, area, true, baseSpaces);
        if (target === undefined) {
            if (restoreOffMap() || convertOffMap()) continue;
            break;
        }
        G.spaces[target].religion = side;
        converted.push(target);
    }
    for (let i = 0; i < minor; i++) {
        const target = pickCandidate(G, ctx, side, area, false, baseSpaces);
        if (target === undefined) {
            if (restoreOffMap() || convertOffMap()) continue;
            break;
        }
        G.spaces[target].religion = side;
        converted.push(target);
    }
    let unrestTokens = 0;
    // Rule 18.5 step 7: "Add each Unrest marker taken in Step 4 to the map.
    // The space is chosen by the power taking the conversion attempts. It must
    // be a space converted during this action or event. Skip placing excess
    // markers if you have more Unrest markers than spaces converted."
    // Iconoclastic Fury takes one marker per rolled "1", but they still land on
    // converted spaces only.
    if (unrestOnOnes) {
        const markers = Math.max(0, ones + extraUnrest - (nullifyOneUnrest ? 1 : 0));
        for (const target of converted.slice(0, markers)) {
            if (G.spaces[target].unrest) continue;
            G.spaces[target].unrest = true;
            unrestTokens += 1;
        }
    } else {
        const markers = Math.max(0, (ones > 0 ? 1 : 0) + extraUnrest - (nullifyOneUnrest ? 1 : 0));
        unrestTokens = Math.min(markers, converted.length);
        for (let i = 0; i < unrestTokens; i++) {
            const target = converted[i % converted.length];
            if (target !== undefined) {
                G.spaces[target].unrest = true;
            }
        }
    }
    G.lastRolls = `${side} conversions in ${conversionAreaLabel(areas)}: [${adjusted.join(", ")}]`;
    pushLog(G, `${powerLabel(p)}: ${G.lastRolls}`);
    if (converted.length > 0) {
        pushLog(G, `Converted: ${converted.map((id) => SPACE_BY_ID[id].name).join(", ")}${unrestTokens > 0 ? `; unrest in ${unrestTokens} space(s)` : ""}.`);
    } else if (offMapConverted === 0 && offMapRestored === 0) {
        pushLog(G, "No conversions possible.");
    }
    if (offMapConverted > 0) {
        pushLog(G, `Converted off-map: ${offMapConverted} Protestant space(s).`);
    }
    if (offMapRestored > 0) {
        pushLog(G, `Restored off-map: ${offMapRestored} Protestant space(s).`);
    }
    return G.lastRolls;
};

const hasConversionChoice = (dice: number[]): boolean => dice.includes(1) && dice.includes(6);

const conversionPendingLabel = (pending: PendingConversion): string =>
    conversionAreaLabel(pending.areas ?? [pending.area]);

const logPendingConversion = (G: VQGame, pending: PendingConversion): void => {
    const label = conversionPendingLabel(pending);
    G.lastRolls = `${pending.side} conversions in ${label}: [${pending.dice.join(", ")}]`;
    pushLog(G, `${powerLabel(pending.power)}: conversion dice for ${label} await the Step 4 choice: [${pending.dice.join(", ")}]`);
    pushLog(G, "The conversion may cancel one Unrest by reducing a 6 to a 5.");
};

/**
 * Queue a rolled conversion batch.  The batch at the head of the queue pauses
 * for `chooseConversionNullify` when Step 4 offers a choice; batches behind it
 * wait even if they have no choice, so conversions keep their printed order.
 */
const enqueueConversion = (G: VQGame, ctx: Ctx, pending: PendingConversion): void => {
    if (G.pendingConversion === undefined && (G.pendingConversionQueue?.length ?? 0) === 0) {
        if (hasConversionChoice(pending.dice)) {
            G.pendingConversion = pending;
            logPendingConversion(G, pending);
            return;
        }
        if (conversionInteractive(ctx)) {
            G.pendingConversion = pending;
            if (beginConversionAllocation(G, pending, false)) {
                finishConversionAllocation(G, pending);
                delete G.pendingConversion;
            }
            return;
        }
        applyConversionRolls(G, ctx, pending.power, pending.side, pending.areas ?? pending.area, pending.dice,
            pending.extraUnrest, pending.unrestOnOnes);
        return;
    }
    G.pendingConversionQueue = [...(G.pendingConversionQueue ?? []), pending];
};

/**
 * Resolve a batch of conversion attempts (rules 18.5).  Rolls are made
 * immediately; an interactive table pauses for the Step 4 nullify choice and
 * the Step 5-7 allocations.  A headless caller keeps the automatic allocation.
 */
export const resolveConversions = (
    G: VQGame,
    ctx: Ctx,
    p: Power,
    side: Religion,
    area: ReligionArea | ReligionArea[],
    attempts: number,
    autoSix = false,
    extraUnrest = 0,
    rollOptions: {fivesAsSix?: boolean; threesAsFour?: boolean} = {},
    unrestOnOnes = false,
): string => {
    const adjusted = rollConversionDice(ctx, attempts, autoSix, rollOptions);
    const areas = conversionAreasOf(area);
    involve(ctx, p);
    enqueueConversion(G, ctx, {power: p, side, area: areas[0], ...(areas.length > 1 ? {areas} : {}),
        dice: adjusted, extraUnrest, unrestOnOnes});
    return G.lastRolls;
};

/** Apply the head batch and surface the next queued batch that needs a choice. */
export const advanceConversionQueue = (G: VQGame, ctx: Ctx): void => {
    while (G.pendingConversionQueue !== undefined && G.pendingConversionQueue.length > 0) {
        const [next, ...rest] = G.pendingConversionQueue;
        G.pendingConversionQueue = rest.length > 0 ? rest : undefined;
        if (hasConversionChoice(next.dice)) {
            G.pendingConversion = next;
            logPendingConversion(G, next);
            return;
        }
        if (conversionInteractive(ctx)) {
            G.pendingConversion = next;
            if (!beginConversionAllocation(G, next, false)) return;
            finishConversionAllocation(G, next);
            delete G.pendingConversion;
            continue;
        }
        applyConversionRolls(G, ctx, next.power, next.side, next.areas ?? next.area, next.dice,
            next.extraUnrest, next.unrestOnOnes);
    }
};

/** Safety net: an abandoned conversion choice keeps every Unrest and drains the queue. */
export const autoResolvePendingConversion = (G: VQGame, ctx: Ctx): void => {
    const batches = [
        ...(G.pendingConversion === undefined ? [] : [G.pendingConversion]),
        ...(G.pendingConversionQueue ?? []),
    ];
    delete G.pendingConversion;
    delete G.pendingConversionQueue;
    for (const pending of batches) {
        if (pending.allocation !== undefined) {
            autoCompleteConversionAllocation(G, pending);
            continue;
        }
        applyConversionRolls(G, ctx, pending.power, pending.side, pending.areas ?? pending.area, pending.dice,
            pending.extraUnrest, pending.unrestOnOnes);
    }
};

// --------------------------------------------------------------------------
// Battles and sieges
// --------------------------------------------------------------------------

/** Rule 14.1/15.3 legal retreat destinations, fortified friendly spaces first. */
export const retreatDestinationsFor = (G: VQGame, p: Power, from: string, avoid: string[]): string[] => {
    const options = landNeighbors(from)
        .map((n) => n.id)
        .filter((id) => !avoid.includes(id))
        .filter((id) => !G.spaces[id].unrest)
        // Rules 14.1/15.3: a retreat may not enter a space containing units
        // that are not from (or allied to) the retreating power.  This is
        // stricter than `spaceHasEnemyLand`, which only counts at-war powers.
        .filter((id) => ownersWithLand(G, id).every((owner) => friendlyController(G, p, owner)))
        .filter((id) => friendlyControlled(G, p, id));
    // Prefer fortified friendly spaces.
    options.sort((a, b) => Number(isFortifiedSpace(G, b)) - Number(isFortifiedSpace(G, a)));
    return options;
};

const retreatDestination = (G: VQGame, p: Power, from: string, avoid: string[]): string | undefined =>
    retreatDestinationsFor(G, p, from, avoid)[0];

export const retreatLand = (G: VQGame, p: Power, from: string, owners: Controller[], leaders: string[], captor: Power, avoid: string[] = []): boolean => {
    const dest = retreatDestination(G, p, from, avoid);
    if (dest === undefined) {
        for (const c of owners) {
            delete G.spaces[from].land[c];
        }
        captureLeaders(G, from, owners, captor);
        pushLog(G, `${powerLabel(p)} has no retreat; its force is destroyed.`);
        return false;
    }
    for (const c of owners) {
        const st = G.spaces[from].land[c];
        if (st === undefined) {
            continue;
        }
        const tgt = ensureLand(G, dest, c);
        addLandStackCounts(tgt, st, {controller: c, sourceLocation: from, targetLocation: dest});
        delete G.spaces[from].land[c];
    }
    moveLeaders(G, from, dest, leaders);
    pushLog(G, `${powerLabel(p)} retreats to ${SPACE_BY_ID[dest].name}.`);
    return true;
};

/**
 * Move `count` units out of a space to a legal adjacent retreat, or eliminate
 * them when no legal space exists (rule 14.1). Used for the surplus above the
 * four units that may withdraw into a fortification.
 */
const retreatSurplusLand = (
    G: VQGame,
    p: Power,
    space: string,
    owners: Controller[],
    count: number,
    avoid: string[],
): void => {
    let left = count;
    const dest = retreatDestination(G, p, space, avoid);
    if (dest === undefined) {
        for (const kind of ["cav", "merc", "regular"] as const) {
            for (const c of owners) {
                const st = G.spaces[space].land[c];
                if (st === undefined) continue;
                while (left > 0 && st[kind] > 0) {
                    takeLandUnitsFromStack(G, space, c, kind, 1);
                    left -= 1;
                }
                cleanupLand(G, space, c);
            }
        }
        pushLog(G, `${left} surplus defender(s) are eliminated for want of a retreat.`);
        return;
    }
    for (const kind of ["cav", "merc", "regular"] as const) {
        for (const c of owners) {
            const st = G.spaces[space].land[c];
            if (st === undefined) continue;
            const move = Math.min(left, st[kind]);
            if (move > 0) {
                const targetStack = ensureLand(G, dest, c);
                const movedWalloons = kind === "regular" ? walloonsMoved(st, move) : 0;
                const provenance = takeLandUnitsFromStack(G, space, c, kind, move);
                addLandSourceCounts(targetStack, c, dest, provenance);
                targetStack[kind] += move;
                if (movedWalloons > 0) {
                    targetStack.walloon = (targetStack.walloon ?? 0) + movedWalloons;
                    if (st.walloon !== undefined) {
                        const leftWalloons = st.walloon - movedWalloons;
                        if (leftWalloons > 0) st.walloon = Math.min(leftWalloons, st.regular);
                        else delete st.walloon;
                    }
                }
                left -= move;
            }
            if (landCount(st) === 0) delete G.spaces[space].land[c];
        }
    }
    pushLog(G, `${count} surplus defender(s) retreat to ${SPACE_BY_ID[dest].name}.`);
};
export interface BattleResult {
    attackerHits: number;
    defenderHits: number;
    attackerDice: number;
    defenderDice: number;
    winner: "attacker" | "defender";
}

export const fieldBattle = (
    G: VQGame,
    ctx: Ctx,
    space: string,
    attacker: Power,
    defenderOwners: Controller[],
    from: string,
    /** Rule 16.3.4: transported units are eliminated, not retreated, if the battle is lost. */
    transported = false,
    /**
     * Owners of the attacking stack. A power may march an ally's formation
     * (rule 9.1), so the acting power is not always the unit owner; the dice,
     * losses and retreats all follow the units that actually entered.
     */
    attackerOwners: Controller[] = [attacker],
    /**
     * Rule 14 step 2: "If the attacker has more units in the space than
     * allowed in the moving formation, excess units do not contribute dice."
     * The cap applies only to the moving formation, so callers that resolve a
     * relief force (15.2) pass `undefined` to keep every defender-free unit.
     */
    attackerFormationCap?: number,
    /** Declared Combat cards for this battle; omitted in automatic (headless) callers. */
    declaredCards?: Partial<Record<Power, string[]>>,
    /**
     * Rule 13.4: a formation that continued into `space` after the defenders
     * withdrew into their fortifications "is eliminated" if it is later forced
     * to retreat back into that fortified space.  For a continuation the
     * retreat space (`from`) *is* that fortress, so a loss eliminates it.
     */
    continued?: boolean,
): BattleResult => {
    const attackers = attackerOwners.length > 0 ? attackerOwners : [attacker];
    if (declaredCards === undefined && traceOf(ctx) !== undefined && ctx.events?.setActivePlayers !== undefined) {
        const responders = [...new Set([...attackers, ...defenderOwners])]
            .filter((c): c is Power => isPower(c) && ownerOf(G, c) !== undefined && fieldCardChoices(G, c).length > 0);
        if (responders.length > 0) {
            G.pendingFieldCards = {
                space, attacker, defenderOwners: [...defenderOwners], from,
                transported, attackerOwners: [...attackers], attackerFormationCap,
                remaining: responders, cards: {},
            };
            advanceFieldBattleCards(G, ctx);
            return {attackerHits: 0, defenderHits: 0, attackerDice: 0, defenderDice: 0, winner: "defender"};
        }
    }
    recordBattle(ctx, "field", attacker, ...attackers, ...defenderOwners);
    let attackerUnits = totalLand(G, space, attackers);
    let defenderUnits = totalLand(G, space, defenderOwners);
    let attackerDiceUnits = attackerFormationCap === undefined ? attackerUnits : Math.min(attackerUnits, attackerFormationCap);
    // Formal (automatic) field battles read the held Combat cards the same way
    // the interactive battle window does.  The cards are optional in the
    // printed rules; following the campaign assault convention, the engine
    // plays beneficial held cards automatically and records the play.
    const consume = (power: Controller, cardId: string): boolean => {
        if (!isPower(power)) return false;
        // In declared mode the chooser already removed, discarded and logged the card.
        if (declaredCards !== undefined) return declaredCards[power]?.includes(cardId) ?? false;
        if (!G.powers[power].cards.includes(cardId)) return false;
        removeCardFromHand(G, power, cardId);
        discardCard(G, power, cardId, true);
        pushLog(G, `${powerLabel(power)} plays ${cardById(cardId).name} for the field battle.`);
        return true;
    };
    let aBonusDice = 0;
    let aEliteDice = 0;
    let dBonusDice = 0;
    let dEliteDice = 0;
    for (const power of new Set(attackers)) {
        if (consume(power, "vq-008")) {
            aBonusDice += 3;
            if (power === "ottoman" || power === "spain") aEliteDice += 3;
        }
        if (consume(power, "vq-040")) aBonusDice += power === "england" ? 4 : 2;
    }
    for (const power of new Set(defenderOwners)) {
        if (consume(power, "vq-008")) {
            dBonusDice += 3;
            if (power === "ottoman" || power === "spain") dEliteDice += 3;
        }
        if (consume(power, "vq-040")) dBonusDice += power === "england" ? 4 : 2;
    }
    // #13 Reiters may be played before a battle by a participating power.
    const playReiters = (power: Power): void => {
        if (declaredCards !== undefined) {
            if (!declaredCards[power]?.includes("vq-013")) return;
        } else {
            if (!G.powers[power].cards.includes("vq-013")) return;
            removeCardFromHand(G, power, "vq-013");
            discardCard(G, power, "vq-013", true);
            pushLog(G, `${powerLabel(power)} plays Reiters for the field battle.`);
        }
        if (power === "ottoman") {
            let remaining = 2;
            for (const owner of [...new Set([...attackers, ...defenderOwners])]) {
                if (remaining === 0) break;
                const stack = G.spaces[space].land[owner];
                if (stack === undefined) continue;
                const take = Math.min(remaining, stack.merc);
                if (take > 0) {
                    takeLandUnitsFromStack(G, space, owner, "merc", take);
                    cleanupLand(G, space, owner);
                    remaining -= take;
                }
            }
            for (const candidate of SPACES) {
                if (remaining === 0) break;
                const state = G.spaces[candidate.id];
                for (const owner of Object.keys(state.land) as Controller[]) {
                    if (remaining === 0) break;
                    const stack = state.land[owner];
                    if (stack === undefined) continue;
                    const take = Math.min(remaining, stack.merc);
                    if (take > 0) {
                        takeLandUnitsFromStack(G, candidate.id, owner, "merc", take);
                        cleanupLand(G, candidate.id, owner);
                        remaining -= take;
                    }
                }
            }
            return;
        }
        const eligible = (id: string): boolean => {
            const state = G.spaces[id];
            return state !== undefined && state.control === power && state.siege === undefined && !state.unrest &&
                ownersWithLand(G, id).every((owner) => !isPower(owner) || owner === power);
        };
        const target = eligible(space) ? space : SPACES.find((candidate) => eligible(candidate.id))?.id;
        if (target === undefined) return;
        const nearHre = SPACES.some((candidate) =>
            spaceHomes(candidate).includes("hre") && (landDistance(target, candidate.id) ?? 99) <= 2);
        addLandFromPool(G, target, power, "merc", nearHre ? 4 : 2);
    };
    for (const power of new Set(attackers)) {
        if (isPower(power) && (declaredCards === undefined || declaredCards[power]?.includes("vq-013"))) playReiters(power);
    }
    for (const power of new Set(defenderOwners)) {
        if (isPower(power) && (declaredCards === undefined || declaredCards[power]?.includes("vq-013"))) playReiters(power);
    }
    // Reiters can add or remove mercenaries in the battle space before dice.
    attackerUnits = totalLand(G, space, attackers);
    defenderUnits = totalLand(G, space, defenderOwners);
    attackerDiceUnits = attackerFormationCap === undefined ? attackerUnits : Math.min(attackerUnits, attackerFormationCap);
    const aBaseDice = attackerDiceUnits + bestBattle(G, space, attackers, "army") + aBonusDice - aEliteDice;
    const dBaseDice = defenderUnits + bestBattle(G, space, defenderOwners, "army") + 1 + dBonusDice - dEliteDice;
    const aDice = aBaseDice + aEliteDice;
    const dDice = dBaseDice + dEliteDice;
    const aBaseRolls = roll(ctx, aBaseDice);
    const dBaseRolls = roll(ctx, dBaseDice);
    const aEliteRolls = roll(ctx, aEliteDice);
    const dEliteRolls = roll(ctx, dEliteDice);
    const aRolls = [...aBaseRolls, ...aEliteRolls];
    const dRolls = [...dBaseRolls, ...dEliteRolls];
    const aHits = hits(aBaseRolls) + aEliteRolls.filter((value) => value >= 4).length;
    const dHits = hits(dBaseRolls) + dEliteRolls.filter((value) => value >= 4).length;
    G.lastRolls = `Field battle: ${powerLabel(attacker)} ${aHits} hits (${aDice} dice) vs ${defenderUnits} defenders ${dHits} hits (${dDice} dice)`;
    pushLog(G, G.lastRolls);
    removeLandLosses(G, space, defenderOwners, aHits, ctx);
    removeLandLosses(G, space, attackers, dHits, ctx);
    // Rule 14 step 8: if both sides are eliminated, the side that rolled more
    // dice retains 1 unit; on equal dice the defender retains it.
    if (totalLand(G, space, defenderOwners) === 0 && totalLand(G, space, attackers) === 0) {
        const survivor = attackers.find(isPower) ?? attackers[0];
        if (aDice > dDice) {
            ensureLand(G, space, survivor).regular += 1;
            pushLog(G, `${powerLabel(attacker)} retains 1 unit after both sides are eliminated.`);
        } else {
            const defender = defenderOwners.find(isPower) ?? defenderOwners[0];
            if (defender !== undefined) {
                ensureLand(G, space, defender).regular += 1;
                pushLog(G, `${controllerLabel(defender)} retains 1 unit after both sides are eliminated.`);
            }
        }
    }
    const winner: "attacker" | "defender" = aHits > dHits ? "attacker" : "defender";
    const defenderLeaders = leadersAt(G, space).filter((id) => {
        const def = LEADER_BY_ID[id];
        return def !== undefined && defenderOwners.includes(def.power);
    });
    const attackerLeaders = leadersAt(G, space).filter((id) => LEADER_BY_ID[id] !== undefined && attackers.includes(LEADER_BY_ID[id].power));

    // Interactive table: the defender chooses the 14.1 withdrawal/retreat
    // instead of the automatic first-destination fallback.  Headless callers
    // and non-interactive tests keep the automatic path below.
    if (winner === "attacker" && ctx.events?.setActivePlayers !== undefined) {
        const defendersLeft = totalLand(G, space, defenderOwners);
        // The deciding seat is the major that owns the defenders: a defending
        // minor's units are decided by its allied major (rule 24.3), so an
        // activated minor's garrison gets the 14.1 choice too.  An independent
        // or unaligned garrison has no seat and keeps the automatic path.
        const defenderMajor = defenderOwners
            .map((c): Power | undefined => {
                if (isPower(c)) return ownerOf(G, c) === undefined ? undefined : c;
                if (c === "independent") return undefined;
                const ally = minorAlly(G, c as MinorPower);
                return ally !== undefined && ownerOf(G, ally) !== undefined ? ally : undefined;
            })
            .find((p): p is Power => p !== undefined);
        const retreatOwner = defenderMajor === undefined ? undefined : ownerOf(G, defenderMajor);
        if (defendersLeft > 0 && defenderMajor !== undefined && retreatOwner !== undefined) {
            const defendersControlSpace = defenderOwners.some((c) => !isPower(c) || friendlyControlled(G, c, space));
            G.pendingFieldRetreat = {
                space, from, attacker, attackers, defenders: defenderOwners, defenderMajor,
                defenderLeaders, attackerLeaders,
                canWithdraw: isFortifiedSpace(G, space) && defendersControlSpace,
                destinations: retreatDestinationsFor(G, defenderMajor, space, [from]),
            };
            eventsOf(ctx).setActivePlayers({value: {[retreatOwner]: "fieldRetreatChoice"}});
            pushLog(G, `${powerLabel(defenderMajor)} must choose the retreat after losing the field battle.`);
            return {attackerHits: aHits, defenderHits: dHits, attackerDice: aDice, defenderDice: dDice, winner};
        }
    }

    if (winner === "attacker") {
        const defendersLeft = totalLand(G, space, defenderOwners);
        const attackerLeft = totalLand(G, space, attackers);
        // Rule 14.1: only a power that controls the fortified space may
        // withdraw behind its walls after losing a field battle.
        const defendersControlSpace = defenderOwners.some((c) => !isPower(c) || friendlyControlled(G, c, space));
        if (defendersLeft === 0) {
            captureLeaders(G, space, defenderOwners, attacker);
        } else if (isFortifiedSpace(G, space) && defendersControlSpace) {
            const inside = Math.min(4, defendersLeft);
            const surplus = defendersLeft - inside;
            if (surplus > 0) {
                // Rules 24.1/24.7: an inactive-minor or independent garrison
                // that loses a field battle "retain[s] up to 4 units which
                // withdraw into the fortifications; all other land units in
                // excess of 4 are eliminated" — it does not retreat.  An
                // activated minor's surplus follows its allied major instead
                // (rule 24.3), so look the ally up before giving up on a retreat.
                const defenderMajor = defenderOwners.find((c) => isPower(c)) as Power | undefined;
                const minorMajor = defenderOwners
                    .map((c) => isPower(c) ? c : c === "independent" ? undefined : minorAlly(G, c as MinorPower))
                    .find((major): major is Power => major !== undefined);
                const retreatingMajor = defenderMajor ?? minorMajor;
                if (retreatingMajor !== undefined) {
                    retreatSurplusLand(G, retreatingMajor, space, defenderOwners, surplus, [from]);
                } else {
                    let left = surplus;
                    for (const c of defenderOwners) {
                        const st = G.spaces[space].land[c];
                        if (st === undefined) continue;
                        for (const kind of ["cav", "merc", "regular"] as const) {
                            const take = Math.min(left, st[kind]);
                            st[kind] -= take;
                            left -= take;
                        }
                        cleanupLand(G, space, c);
                    }
                    pushLog(G, `${surplus} surplus defender(s) are eliminated for want of a retreat.`);
                }
            }
            pushLog(G, `${inside} defender(s) withdraw into the fortifications.`);
            for (const owner of defenderOwners) {
                recordLostBattleFormation(G, owner, space, defenderLeaders);
            }
        } else {
            const defenderMajor = defenderOwners.find((c) => isPower(c)) as Power | undefined;
            if (defenderMajor !== undefined) {
                const retreatDest = retreatDestination(G, defenderMajor, space, [from]);
                retreatLand(G, defenderMajor, space, defenderOwners, defenderLeaders, attacker, [from]);
                if (retreatDest !== undefined) {
                    for (const owner of defenderOwners) {
                        recordLostBattleFormation(G, owner, retreatDest, defenderLeaders);
                    }
                }
            } else {
                // Independent / minor units do not retreat.
                for (const c of defenderOwners) {
                    delete G.spaces[space].land[c];
                }
                pushLog(G, "The independent garrison is destroyed.");
            }
        }
        const defendersAfter = totalLand(G, space, defenderOwners);
        // A fortress the attacker already controls needs no siege marker.
        if (isFortifiedSpace(G, space) && !friendlyControlled(G, attacker, space) && attackerLeft > defendersAfter) {
            addBesieger(G, space, attacker);
            if (G.spaces[space].siege?.inside === undefined) {
                G.spaces[space].siege!.inside = ownersWithLand(G, space).filter((c) => defenderOwners.includes(c));
            }
            pushLog(G, `${SPACE_BY_ID[space].name} is under siege.`);
        } else if (isFortifiedSpace(G, space) && attackerLeft > 0 && defendersAfter > 0 && G.spaces[from] !== undefined) {
            // Not enough troops to besiege: the formation withdraws.
            const st = G.spaces[space].land[attacker];
            if (st !== undefined) {
                const tgt = ensureLand(G, from, attacker);
                addLandStackCounts(tgt, st, {controller: attacker, sourceLocation: space, targetLocation: from});
                delete G.spaces[space].land[attacker];
            }
            moveLeaders(G, space, from, attackerLeaders);
            pushLog(G, `${powerLabel(attacker)} cannot besiege ${SPACE_BY_ID[space].name} and withdraws.`);
        }
    } else {
        // Attacker loses. Survivors return to the space they came from.  A
        // retreat follows each participating stack, so an ally's surviving
        // units go home with the rest instead of staying in the contested space.
        const attackerLeft = totalLand(G, space, attackers);
        const captor = defenderOwners.find((c) => isPower(c)) as Power | undefined ?? attacker;
        if (transported) {
            // Rule 16.3.4: a lost field battle at the end of a naval
            // transport eliminates the transported units; leaders are captured.
            for (const owner of attackers) {
                const st = G.spaces[space].land[owner];
                if (st === undefined) continue;
                const count = landCount(st);
                delete G.spaces[space].land[owner];
                pushLog(G, `${powerLabel(attacker)} loses the battle at the end of a naval transport; ${count} transported unit(s) are eliminated.`);
            }
            captureLeaders(G, space, attackers, captor);
        } else if (continued === true && attackerLeft > 0) {
            // Rule 13.4: "[However, if they are later forced to retreat from
            // this new space back into the fortified space, they are
            // eliminated.]"  `from` is that fortified space for a continuation.
            for (const owner of attackers) {
                const st = G.spaces[space].land[owner];
                if (st === undefined) continue;
                const count = landCount(st);
                delete G.spaces[space].land[owner];
                pushLog(G, `${powerLabel(attacker)} is forced to retreat into the fortification it continued from; ${count} unit(s) are eliminated.`);
            }
            captureLeaders(G, space, attackers, captor);
        } else if (attackerLeft === 0) {
            captureLeaders(G, space, attackers, captor);
        } else if (G.spaces[from] !== undefined) {
            for (const owner of attackers) {
                const st = G.spaces[space].land[owner];
                if (st === undefined) continue;
                const tgt = ensureLand(G, from, owner);
                addLandStackCounts(tgt, st, {controller: owner, sourceLocation: space, targetLocation: from});
                delete G.spaces[space].land[owner];
            }
            moveLeaders(G, space, from, attackerLeaders);
            pushLog(G, `${powerLabel(attacker)} retreats to ${SPACE_BY_ID[from].name}.`);
            for (const owner of attackers) {
                recordLostBattleFormation(G, owner, from, attackerLeaders);
            }
        }
    }
    return {attackerHits: aHits, defenderHits: dHits, attackerDice: aDice, defenderDice: dDice, winner};
};


/** Field-battle Combat cards that may be declared by a participating power. */
export const fieldCardChoices = (G: VQGame, power: Power): string[] =>
    ["vq-008", "vq-013", "vq-040"].filter((id) => G.powers[power].cards.includes(id));

/** Advance formal field-battle Combat-card declarations to the next seated power. */
export const advanceFieldBattleCards = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingFieldCards;
    if (pending === undefined) return false;
    while (pending.remaining.length > 0) {
        const power = pending.remaining[0];
        if (ownerOf(G, power) === undefined || fieldCardChoices(G, power).length === 0) {
            pending.remaining.shift();
            continue;
        }
        pending.responder = power;
        eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, power)!]: "fieldCardsChoice"}});
        return true;
    }
    delete G.pendingFieldCards;
    return false;
};

/** Rule 14: a side declares one Combat card, or done, before the field battle dice. */
export const chooseFieldBattleCard = (
    G: VQGame, ctx: Ctx, args: {choice: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingFieldCards;
    if (pending === undefined || pending.responder === undefined) return INVALID_MOVE;
    const power = pending.responder;
    if (ownerOf(G, power) === undefined || ownerOf(G, power) !== ctx.playerID) return INVALID_MOVE;
    if (args.choice !== "done") {
        if (!fieldCardChoices(G, power).includes(args.choice)) return INVALID_MOVE;
        removeCardFromHand(G, power, args.choice);
        discardCard(G, power, args.choice, true);
        pending.cards[power] ??= [];
        pending.cards[power]!.push(args.choice);
        pushLog(G, `${powerLabel(power)} plays ${cardById(args.choice).name} for the field battle.`);
        return;
    }
    const snapshot = {...pending, cards: {...pending.cards}};
    pending.remaining.shift();
    delete pending.responder;
    eventsOf(ctx).endStage();
    if (advanceFieldBattleCards(G, ctx)) return;
    fieldBattle(G, ctx, snapshot.space, snapshot.attacker, snapshot.defenderOwners,
        snapshot.from, snapshot.transported, snapshot.attackerOwners,
        snapshot.attackerFormationCap, snapshot.cards);
};

/**
 * Complete the interactive Rule 14.1 defender retreat.  `keep` is the
 * composition (by unit type) that withdraws into the fortifications (when
 * allowed); any remaining units retreat to `destination` or are eliminated
 * when no legal destination exists.
 */
export const applyFieldRetreat = (
    G: VQGame, args: {destination?: string; keep?: Partial<LandStack>},
): boolean => {
    const pending = G.pendingFieldRetreat;
    if (pending === undefined) return false;
    const {space, from, attacker, attackers, defenders, defenderMajor, defenderLeaders, attackerLeaders, canWithdraw, destinations} = pending;
    const totals: LandStack = {regular: 0, merc: 0, cav: 0};
    for (const c of defenders) {
        const st = G.spaces[space].land[c];
        if (st === undefined) continue;
        totals.regular += st.regular;
        totals.merc += st.merc;
        totals.cav += st.cav;
    }
    const total = landCount(totals);
    if (total <= 0) {
        delete G.pendingFieldRetreat;
        return true;
    }
    let keep: LandStack = {regular: 0, merc: 0, cav: 0};
    if (canWithdraw) {
        if (args.keep === undefined) {
            // Default (headless callers): the old automatic choice retained up
            // to four units, sending surplus cavalry, mercenaries, regulars.
            let surplus = Math.max(0, total - 4);
            keep = {...totals};
            for (const kind of ["cav", "merc", "regular"] as const) {
                const take = Math.min(surplus, keep[kind]);
                keep[kind] -= take;
                surplus -= take;
            }
        } else {
            for (const kind of ["regular", "merc", "cav"] as const) {
                const value = args.keep[kind] ?? 0;
                if (!Number.isInteger(value) || value < 0 || value > totals[kind]) return false;
                keep[kind] = value;
            }
        }
    } else if (args.keep !== undefined &&
        (args.keep.regular ?? 0) + (args.keep.merc ?? 0) + (args.keep.cav ?? 0) > 0) {
        return false;
    }
    const keepTotal = landCount(keep);
    if (canWithdraw && keepTotal > 4) return false;
    const outside: LandStack = {
        regular: totals.regular - keep.regular,
        merc: totals.merc - keep.merc,
        cav: totals.cav - keep.cav,
    };
    const outsideTotal = landCount(outside);
    let destination: string | undefined;
    if (outsideTotal > 0 && destinations.length > 0) {
        if (args.destination === undefined || !destinations.includes(args.destination)) return false;
        destination = args.destination;
    }
    if (outsideTotal > 0) {
        if (destination === undefined) {
            // No legal retreat space (or the player withdrew everything the
            // rules allow): eliminate the outside stack as in 14.1.
            for (const kind of ["cav", "merc", "regular"] as const) {
                let left = outside[kind];
                for (const c of defenders) {
                    const st = G.spaces[space].land[c];
                    if (st === undefined) continue;
                    const take = Math.min(left, st[kind]);
                    if (take > 0) {
                        takeLandUnitsFromStack(G, space, c, kind, take);
                        left -= take;
                    }
                    cleanupLand(G, space, c);
                    if (left === 0) break;
                }
            }
            pushLog(G, `${outsideTotal} defender(s) are eliminated for want of a retreat.`);
            if (!canWithdraw) captureLeaders(G, space, defenders, attacker);
        } else {
            for (const kind of ["cav", "merc", "regular"] as const) {
                let left = outside[kind];
                for (const c of defenders) {
                    const st = G.spaces[space].land[c];
                    if (st === undefined) continue;
                    const move = Math.min(left, st[kind]);
                    if (move > 0) {
                        const targetStack = ensureLand(G, destination, c);
                        const movedWalloons = kind === "regular" ? walloonsMoved(st, move) : 0;
                        const provenance = takeLandUnitsFromStack(G, space, c, kind, move);
                        addLandSourceCounts(targetStack, c, destination, provenance);
                        targetStack[kind] += move;
                        if (movedWalloons > 0) {
                            targetStack.walloon = (targetStack.walloon ?? 0) + movedWalloons;
                            if (st.walloon !== undefined) {
                                const leftWalloons = st.walloon - movedWalloons;
                                if (leftWalloons > 0) st.walloon = Math.min(leftWalloons, st.regular);
                                else delete st.walloon;
                            }
                        }
                        left -= move;
                    }
                    if (landCount(st) === 0) delete G.spaces[space].land[c];
                }
            }
            if (!canWithdraw) moveLeaders(G, space, destination, defenderLeaders);
        }
    }
    if (canWithdraw) {
        pushLog(G, `${keepTotal} defender(s) withdraw into the fortifications.`);
        for (const owner of defenders) {
            recordLostBattleFormation(G, owner, space, defenderLeaders);
        }
    } else if (destination !== undefined) {
        pushLog(G, `${powerLabel(defenderMajor)} retreats to ${SPACE_BY_ID[destination].name}.`);
        for (const owner of defenders) {
            recordLostBattleFormation(G, owner, destination, defenderLeaders);
        }
    }
    const defendersAfter = totalLand(G, space, defenders);
    const attackerLeft = totalLand(G, space, attackers);
    if (isFortifiedSpace(G, space) && !friendlyControlled(G, attacker, space) && attackerLeft > defendersAfter) {
        addBesieger(G, space, attacker);
        if (G.spaces[space].siege?.inside === undefined) {
            G.spaces[space].siege!.inside = ownersWithLand(G, space).filter((c) => defenders.includes(c));
        }
        pushLog(G, `${SPACE_BY_ID[space].name} is under siege.`);
    } else if (isFortifiedSpace(G, space) && attackerLeft > 0 && defendersAfter > 0 && G.spaces[from] !== undefined) {
        // Not enough troops to besiege: the formation withdraws.
        const st = G.spaces[space].land[attacker];
        if (st !== undefined) {
            const tgt = ensureLand(G, from, attacker);
            addLandStackCounts(tgt, st, {controller: attacker, sourceLocation: space, targetLocation: from});
            delete G.spaces[space].land[attacker];
        }
        moveLeaders(G, space, from, attackerLeaders);
        pushLog(G, `${powerLabel(attacker)} cannot besiege ${SPACE_BY_ID[space].name} and withdraws.`);
    }
    delete G.pendingFieldRetreat;
    return true;
};

export interface ReliefResult {
    attackerHits: number;
    defenderHits: number;
    attackerDice: number;
    defenderDice: number;
    winner: "attacker" | "defender";
}

/** Move up to `count` units of one power from `from` to `to` (mercenaries first). */
const transferLandUnits = (G: VQGame, from: string, to: string, p: Power, count: number): number => {
    const stack = G.spaces[from].land[p];
    if (stack === undefined || count <= 0) return 0;
    let left = count;
    let moved = 0;
    for (const kind of ["merc", "cav", "regular"] as const) {
        const n = Math.min(left, stack[kind]);
        if (n <= 0) continue;
        const provenance = takeLandUnitsFromStack(G, from, p, kind, n);
        const target = ensureLand(G, to, p);
        addLandSourceCounts(target, p, to, provenance);
        target[kind] += n;
        moved += n;
        left -= n;
        if (left === 0) break;
    }
    cleanupLand(G, from, p);
    return moved;
};
/**
 * Field battle fought by a relief force entering a besieged fortification
 * (rule 15.2).  All friendly units inside the fortification participate; on a
 * loss, up to 4 units remain inside and the rest fall back to the relief
 * force's origin.  The player choices (withholding units, which losses, which
 * units retreat inside) are resolved automatically for now.
 */
/** Move an exact composition of one power's units from `from` to `to`. */
const transferLandUnitsByKind = (G: VQGame, from: string, to: string, p: Power, counts: LandStack): number => {
    const stack = G.spaces[from].land[p];
    if (stack === undefined) return 0;
    let moved = 0;
    for (const kind of ["merc", "cav", "regular"] as const) {
        const n = Math.min(counts[kind], stack[kind]);
        if (n <= 0) continue;
        const provenance = takeLandUnitsFromStack(G, from, p, kind, n);
        const target = ensureLand(G, to, p);
        addLandSourceCounts(target, p, to, provenance);
        target[kind] += n;
        moved += n;
    }
    cleanupLand(G, from, p);
    return moved;
};

export const reliefBattle = (
    G: VQGame,
    ctx: Ctx,
    space: string,
    p: Power,
    from: string,
    reliefStack: LandStack,
    reliefLeaders: string[],
    pUnitsInside: number,
): ReliefResult => {
    const siege = G.spaces[space].siege;
    if (siege === undefined) {
        return {attackerHits: 0, defenderHits: 0, attackerDice: 0, defenderDice: 0, winner: "defender"};
    }
    const besiegers = besiegerOwners(G, space);
    const besieger = siege.by;
    // Rule 15.2: only units friendly to the relief power and not a besieger
    // fight on the relief side; third-party besiegers fight with the defenders.
    // A siege without an explicit `inside` list treats non-besiegers at war
    // with a besieger as inside (the pre-existing besiegeRouen setup).
    const inside = siege.inside !== undefined ? new Set<Controller>(siege.inside) : undefined;
    // Rule 15.2: "units and army leaders inside the fortification that are
    // controlled by the same major power as the relief force may participate in
    // the field battle" — allied stacks do not add dice on the relief side.
    const attackers = ownersWithLand(G, space).filter((c) => c === p);
    const defenders = ownersWithLand(G, space).filter((c) => besiegers.includes(c as Power) || !friendlyController(G, p, c));
    recordBattle(ctx, "field", p, ...defenders);
    const attackerUnits = totalLand(G, space, attackers);
    const defenderUnits = totalLand(G, space, defenders);
    const aDice = attackerUnits + bestBattle(G, space, attackers, "army");
    const dDice = defenderUnits + bestBattle(G, space, defenders, "army") + 1;
    const aHits = hits(roll(ctx, aDice));
    const dHits = hits(roll(ctx, dDice));
    pushLog(G, `${powerLabel(p)} brings ${landCount(reliefStack)} relief unit(s) into ${SPACE_BY_ID[space].name}.`);
    G.lastRolls = `Relief battle at ${SPACE_BY_ID[space].name}: ${powerLabel(p)} ${aHits} hits (${aDice} dice) vs besiegers ${dHits} hits (${dDice} dice)`;
    pushLog(G, G.lastRolls);
    removeLandLosses(G, space, defenders, aHits, ctx);
    // Attacker losses come from the relief force first, then from allies inside.
    const pBefore = totalLand(G, space, [p]);
    removeLandLosses(G, space, [p], dHits, ctx);
    const pRemoved = pBefore - totalLand(G, space, [p]);
    const otherAttackers = attackers.filter((c) => c !== p);
    if (dHits > pRemoved) removeLandLosses(G, space, otherAttackers, dHits - pRemoved, ctx);
    const winner: "attacker" | "defender" = aHits > dHits ? "attacker" : "defender";
    const besiegerLeaders = leadersAt(G, space).filter((id) => LEADER_BY_ID[id]?.power === besieger);
    if (winner === "attacker") {
        const defendersLeft = totalLand(G, space, defenders);
        if (defendersLeft === 0) {
            captureLeaders(G, space, defenders, p);
        } else {
            retreatLand(G, besieger, space, defenders, besiegerLeaders, p, [from]);
        }
        delete G.spaces[space].siege;
        pushLog(G, `${powerLabel(p)} wins the relief battle; the siege of ${SPACE_BY_ID[space].name} is broken.`);
        return {attackerHits: aHits, defenderHits: dHits, attackerDice: aDice, defenderDice: dDice, winner};
    }
    // The relief force loses.  Units that were already inside may retreat back
    // inside (at most 4); the relief force falls back to where it came from.
    const pUnits = totalLand(G, space, [p]);
    // Equal hits: any participating unit may retreat inside (max 4).  A
    // decisive loss: only units that started the impulse inside may stay.
    const keepLimit = Math.min(4, aHits === dHits ? pUnits : pUnitsInside);
    // Interactive: let the player choose how many units stay inside.
    G.pendingReliefSplit = {space, from, power: p, keepLimit, pUnits};
    pushLog(G, `${powerLabel(p)} relief force is defeated; choose how many units stay inside (max ${keepLimit}).`);
    return {attackerHits: aHits, defenderHits: dHits, attackerDice: aDice, defenderDice: dDice, winner};
};

export const chooseReliefSplit = (
    G: VQGame, ctx: Ctx, args: {keep: number; keepUnits?: Partial<LandStack>},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingReliefSplit;
    if (!pending) return INVALID_MOVE;
    const {space, from, power: p, keepLimit, pUnits} = pending;
    let keep = Math.max(0, Math.min(args.keep, keepLimit));
    let moveCounts: LandStack | undefined;
    if (args.keepUnits !== undefined) {
        const stack = G.spaces[space].land[p];
        if (stack === undefined) return INVALID_MOVE;
        const requested: LandStack = {regular: 0, merc: 0, cav: 0};
        for (const kind of ["regular", "merc", "cav"] as const) {
            const amount = args.keepUnits[kind] ?? 0;
            if (!Number.isInteger(amount) || amount < 0 || amount > stack[kind]) return INVALID_MOVE;
            requested[kind] = amount;
        }
        keep = landCount(requested);
        if (keep > keepLimit) return INVALID_MOVE;
        moveCounts = {
            regular: stack.regular - requested.regular,
            merc: stack.merc - requested.merc,
            cav: stack.cav - requested.cav,
        };
    }
    const moveOut = Math.max(0, pUnits - keep);
    if (moveOut > 0) {
        if (moveCounts === undefined) transferLandUnits(G, space, from, p, moveOut);
        else transferLandUnitsByKind(G, space, from, p, moveCounts);
    }
    const besieger = G.spaces[space].siege?.by;
    if (totalLand(G, space, [p]) === 0) {
        if (besieger !== undefined) captureLeaders(G, space, [p], besieger);
    } else if (moveOut > 0) {
        const reliefLeaders = G.spaces[space].leaders.filter((id) => (LEADER_BY_ID as any)[id]?.power === p && (LEADER_BY_ID as any)[id]?.kind === "army");
        if (reliefLeaders.length > 0) moveLeaders(G, space, from, reliefLeaders);
    }
    if (besieger !== undefined) {
        const besiegers = besiegerOwners(G, space);
        const insideAfter = defenderOwners(G, space);
        const besiegersLeft = totalLand(G, space, besiegers);
        const defendersLeft = totalLand(G, space, insideAfter);
        if (besiegersLeft === 0) {
            const besiegerLeaders = leadersAt(G, space).filter((id) => LEADER_BY_ID[id]?.power === besieger);
            if (besiegerLeaders.length > 0) captureLeaders(G, space, [besieger], p);
            delete G.spaces[space].siege;
        } else if (besiegersLeft <= defendersLeft) {
            const besiegerLeaders = leadersAt(G, space).filter((id) => LEADER_BY_ID[id]?.power === besieger);
            retreatLand(G, besieger, space, [besieger], besiegerLeaders, p, [from]);
            delete G.spaces[space].siege;
            pushLog(G, `The siege of ${SPACE_BY_ID[space].name} is broken.`);
        }
    }
    pushLog(G, `${keep} unit(s) stay inside; ${moveOut} fall back to ${SPACE_BY_ID[from]?.name ?? from}.`);
    delete G.pendingReliefSplit;
};

/**
 * Automatic land avoid-battle attempts (13.3).  Each defending major power
 * attempts to move its whole stack to the first legal adjacent space; the
 * player choices are resolved automatically.
 */

/**
 * Rule 15.2: the relief-moving player chooses units that started the impulse
 * inside the fortification to withhold from the field battle.  The withheld
 * units remain inside (they take no part in losses or dice).
 */
export const chooseReliefWithhold = (
    G: VQGame, ctx: Ctx, args: {withhold?: Partial<LandStack>},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingReliefWithhold;
    if (pending === undefined) return INVALID_MOVE;
    const {space, from, power: p, inside, reliefUnits, reliefLeaders} = pending;
    if (ctx.playerID !== ownerOf(G, p)) return INVALID_MOVE;
    const withhold: LandStack = {regular: 0, merc: 0, cav: 0};
    for (const kind of ["regular", "merc", "cav"] as const) {
        const amount = args.withhold?.[kind] ?? 0;
        if (!Number.isInteger(amount) || amount < 0 || amount > inside[kind]) return INVALID_MOVE;
        withhold[kind] = amount;
    }
    const pUnitsInside = landCount(inside);
    delete G.pendingReliefWithhold;
    const stack = G.spaces[space].land[p];
    if (stack === undefined) return INVALID_MOVE;
    for (const kind of ["regular", "merc", "cav"] as const) stack[kind] -= withhold[kind];
    if (landCount(stack) === 0) delete G.spaces[space].land[p];
    const result = reliefBattle(G, ctx, space, p, from, reliefUnits, reliefLeaders, pUnitsInside);
    // Put the withheld units back inside: they never took part in the battle.
    const restored = ensureLand(G, space, p);
    for (const kind of ["regular", "merc", "cav"] as const) restored[kind] += withhold[kind];
    if (G.pendingReliefSplit !== undefined) {
        // The split move counts from the full surviving stack, including the
        // withheld units that remain inside.
        const pUnits = totalLand(G, space, [p]);
        G.pendingReliefSplit.pUnits = pUnits;
        if (result.attackerHits === result.defenderHits) G.pendingReliefSplit.keepLimit = Math.min(4, pUnits);
    }
    pushLog(G, `${powerLabel(p)} withholds ${landCount(withhold)} unit(s) inside ${SPACE_BY_ID[space].name}.`);
};

/** Eligible land-avoid groups and their legal destinations (rule 13.3). */
export const landAvoidOptions = (
    G: VQGame, active: Power, space: string, from: string,
): {owner: Controller; major: Power; destinations: string[]}[] => {
    if (G.scenario === "tutorial") return [];
    const defenders = ownersWithLand(G, space)
        .filter((owner) => !friendlyController(G, active, owner) &&
            (isPower(owner) || minorAlly(G, owner as MinorPower) !== undefined));
    const options: {owner: Controller; major: Power; destinations: string[]}[] = [];
    for (const owner of defenders) {
        const siege = G.spaces[space].siege;
        if (siege !== undefined && (siege.inside === undefined || siege.inside.includes(owner))) continue;
        const stack = G.spaces[space].land[owner];
        if (stack === undefined || landCount(stack) === 0) continue;
        if (G.interceptedByThisMove?.[space] === owner) continue;
        const major = isPower(owner) ? owner : minorAlly(G, owner as MinorPower);
        if (major === undefined) continue;
        const destinations = landNeighbors(space)
            .filter((neighbor) => neighbor.id !== from)
            .map((neighbor) => neighbor.id)
            .filter((id) => {
                const state = G.spaces[id];
                if (state === undefined || state.unrest) return false;
                if (state.control !== owner && !(isPower(state.control) && friendlyController(G, major, state.control))) return false;
                return ownersWithLand(G, id).every((other) => friendlyController(G, major, other));
            });
        if (destinations.length > 0) options.push({owner, major, destinations});
    }
    return options;
};

/** Advance the interactive rule 13.3 land-avoid prompt to the next eligible group. */
export const advanceLandAvoid = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingLandAvoid;
    if (pending === undefined) return false;
    while (pending.owners.length > 0) {
        const entry = pending.owners[0];
        const option = landAvoidOptions(G, pending.active, pending.space, pending.from)
            .find((candidate) => candidate.owner === entry.owner && candidate.major === entry.major);
        if (option === undefined) {
            pending.owners.shift();
            continue;
        }
        pending.owner = option.owner;
        pending.major = option.major;
        pending.destinations = option.destinations;
        const seat = ownerOf(G, option.major);
        if (seat === undefined) {
            pending.owners.shift();
            continue;
        }
        eventsOf(ctx).setActivePlayers({value: {[seat]: "landAvoidChoice"}});
        return true;
    }
    delete G.pendingLandAvoid;
    return false;
};

export const attemptLandAvoidBattle = (
    G: VQGame,
    ctx: Ctx,
    active: Power,
    space: string,
    from: string,
): boolean => {
    if (G.scenario === "tutorial") return false;
    let moved = false;
    // Rule 13.3: "Minor power allies in that space avoid battle as a single
    // group with units of their affiliated major power."  Include minor-power
    // stacks (not only major powers) so their units are not silently skipped.
    const defenders = ownersWithLand(G, space)
        .filter((owner) => !friendlyController(G, active, owner) &&
            (isPower(owner) || minorAlly(G, owner as MinorPower) !== undefined));
    for (const owner of defenders) {
        // Rule 13.3: only units currently under siege may not avoid battle.
        const siege = G.spaces[space].siege;
        if (siege !== undefined && (siege.inside === undefined || siege.inside.includes(owner))) continue;
        const stack = G.spaces[space].land[owner];
        if (stack === undefined || landCount(stack) === 0) continue;
        // Rule 13.3: "Units of a power may not avoid battle if any units of
        // that power intercepted into the battle space during this Move
        // action."  Other defending powers in the same space still may.
        if (G.interceptedByThisMove?.[space] === owner) continue;
        // A minor power's units use their allied major power for friendliness
        // and science checks, since `G.powers` has no minor entry.
        const major = isPower(owner) ? owner : minorAlly(G, owner as MinorPower);
        if (major === undefined) continue;
        const destinations = landNeighbors(space)
            .filter((neighbor) => neighbor.id !== from)
            .map((neighbor) => neighbor.id)
            .filter((id) => {
                const state = G.spaces[id];
                if (state === undefined || state.unrest) return false;
                if (state.control !== owner && !(isPower(state.control) && friendlyController(G, major, state.control))) return false;
                return ownersWithLand(G, id).every((other) => friendlyController(G, major, other));
            });
        if (destinations.length === 0) continue;
        const leaders = G.spaces[space].leaders.filter((id) =>
            LEADER_BY_ID[id]?.power === owner && leaderIsArmy(id));
        const coveredByLostBattle = formationFullyReserved(G, owner, space);
        const ottomanCavalry = owner === "ottoman" && stack.cav > 0 ? 1 : 0;
        const enemyCavalry = owner !== "ottoman" && (G.spaces[space].land.ottoman?.cav ?? 0) > 0 ? -1 : 0;
        const telescope = G.powers[major].scienceBonuses.includes("telescope") ? 1 : 0;
        const modifier = bestBattle(G, space, [owner], "army") + ottomanCavalry + enemyCavalry + telescope;
        const label = controllerLabel(owner);
        involve(ctx, active, owner);
        if (!coveredByLostBattle) {
            const dice = roll(ctx, 2);
            const total = dice[0] + dice[1] + modifier;
            pushLog(G, `${label} avoid-battle at ${SPACE_BY_ID[space].name}: [${dice.join(",")}] + ${modifier} = ${total}.`);
            if (total < 9) continue;
        } else {
            pushLog(G, `${label} automatically avoids battle after losing a field battle.`);
        }
        const destination = destinations[0];
        const target = ensureLand(G, destination, owner);
        addLandStackCounts(target, stack, {controller: owner, sourceLocation: space, targetLocation: destination});
        delete G.spaces[space].land[owner];
        moveLeaders(G, space, destination, leaders);
        pushLog(G, `${label} avoids battle and moves to ${SPACE_BY_ID[destination].name}.`);
        // Rule 15.3: a successful avoid-battle attempt that strips units out of
        // a besieging stack breaks that siege immediately.
        reconcileSiege(G, space, destination);
        moved = true;
    }
    return moved;
};

/**
 * Automatic land interception (rule 13.2): an enemy stack adjacent to the
 * destination may attempt to intercept.  Formations are selected
 * automatically (up to the best leaders' command capacity); every eligible
 * stack may roll once, and the first success joins the destination.
 */
/** Rule 13.2 candidate stacks adjacent to the destination, in power order. */
export const landInterceptCandidates = (
    G: VQGame, active: Power, from: string, to: string,
): {space: string; power: Power}[] => {
    if (G.scenario === "tutorial") return [];
    if (friendlyControlled(G, active, to) && isFortifiedSpace(G, to) && G.spaces[to].siege === undefined) return [];
    const destinationOwners = ownersWithLand(G, to);
    if (G.interceptedThisImpulse?.impulse !== G.impulse) G.interceptedThisImpulse = {impulse: G.impulse, spaces: []};
    const used = G.interceptedThisImpulse.spaces;
    const candidates: {space: string; power: Power}[] = [];
    for (const link of landNeighbors(to)) {
        if (link.pass || link.id === from || used.includes(link.id)) continue;
        const state = G.spaces[link.id];
        if (state === undefined) continue;
        for (const owner of ownersWithLand(G, link.id)) {
            const siege = state.siege;
            if (siege !== undefined && (siege.inside === undefined || siege.inside.includes(owner))) continue;
            if (!isPower(owner) || !atWar(G, owner, active)) continue;
            if (destinationOwners.length > 0 && !destinationOwners.every((c) => friendlyController(G, owner, c))) continue;
            const control = G.spaces[to].control;
            if (destinationOwners.length === 0 && isFortifiedSpace(G, to) && isPower(control) &&
                control !== owner && !allied(G, owner, control)) continue;
            if (isPower(control) && control !== owner && !allied(G, owner, control) && !atWar(G, owner, control)) continue;
            candidates.push({space: link.id, power: owner});
        }
    }
    candidates.sort((a, b) => POWERS.indexOf(a.power) - POWERS.indexOf(b.power) || a.space.localeCompare(b.space));
    return candidates;
};

/** Advance the interactive rule 13.2 interception prompt to the next candidate. */
export const advanceLandIntercept = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingLandIntercept;
    if (pending === undefined) return false;
    while (pending.candidates.length > 0) {
        const candidate = pending.candidates[0];
        if ((pending.skippedPowers ?? []).includes(candidate.power) ||
            (pending.succeededPower !== undefined && candidate.power !== pending.succeededPower)) {
            pending.candidates.shift();
            continue;
        }
        const stack = G.spaces[candidate.space].land[candidate.power];
        if (stack === undefined || landCount(stack) === 0) {
            pending.candidates.shift();
            continue;
        }
        const seat = ownerOf(G, candidate.power);
        if (seat === undefined) {
            pending.candidates.shift();
            continue;
        }
        pending.current = candidate;
        pending.candidates.shift();
        eventsOf(ctx).setActivePlayers({value: {[seat]: "landInterceptChoice"}});
        return true;
    }
    delete G.pendingLandIntercept;
    return false;
};

export const attemptLandInterception = (
    G: VQGame,
    ctx: Ctx,
    active: Power,
    from: string,
    to: string,
): boolean => {
    // Rule 13.2: "Formations moving into a friendly fortified space that is not
    // under siege may not be intercepted."  Any other destination — including a
    // friendly unfortified space holding only the mover's own units — remains
    // open to interception.
    if (G.scenario === "tutorial") return false;
    if (friendlyControlled(G, active, to) && isFortifiedSpace(G, to) && G.spaces[to].siege === undefined) return false;
    const destinationOwners = ownersWithLand(G, to);
    if (G.interceptedThisImpulse?.impulse !== G.impulse) G.interceptedThisImpulse = {impulse: G.impulse, spaces: []};
    const used = G.interceptedThisImpulse.spaces;
    const candidates: {space: string; power: Power}[] = [];
    for (const link of landNeighbors(to)) {
        if (link.pass || link.id === from || used.includes(link.id)) continue;
        const state = G.spaces[link.id];
        if (state === undefined) continue;
        for (const owner of ownersWithLand(G, link.id)) {
            // Rule 13.2: only stacks currently under siege may not intercept.
            const siege = state.siege;
            if (siege !== undefined && (siege.inside === undefined || siege.inside.includes(owner))) continue;
            if (!isPower(owner) || !atWar(G, owner, active)) continue;
            if (destinationOwners.length > 0 && !destinationOwners.every((c) => friendlyController(G, owner, c))) continue;
            const control = G.spaces[to].control;
            // Rule 13.2: "This rule also prevents intercepts into an empty,
            // fortified space by units that are not either from the power that
            // controls the space or an ally of that controlling power."
            if (destinationOwners.length === 0 && isFortifiedSpace(G, to) && isPower(control) &&
                control !== owner && !allied(G, owner, control)) continue;
            if (isPower(control) && control !== owner && !allied(G, owner, control) && !atWar(G, owner, control)) continue;
            candidates.push({space: link.id, power: owner});
        }
    }
    candidates.sort((a, b) => POWERS.indexOf(a.power) - POWERS.indexOf(b.power) || a.space.localeCompare(b.space));
    // Rule 13.2: "Once one power succeeds, no other power may attempt an
    // interception ... Formations belonging to the successful intercepting
    // power may however continue to attempt to intercept from any number of
    // adjacent spaces."
    let succeededPower: Power | undefined;
    for (const candidate of candidates) {
        if (succeededPower !== undefined && candidate.power !== succeededPower) continue;
        const source = G.spaces[candidate.space];
        const stack = source.land[candidate.power];
        if (stack === undefined || landCount(stack) === 0) continue;
        if (!used.includes(candidate.space)) used.push(candidate.space);
        // Rule 5.2: pick the two leaders that give the largest formation, and
        // break a tie on command rating by the better battle rating.
        const leaders = interceptLeaders(G, candidate.space, candidate.power);
        const capacity = formationCapacity(leaders);
        const moving = emptyLand();
        let remaining = capacity;
        for (const kind of ["regular", "merc", "cav"] as const) {
            const n = Math.min(remaining, stack[kind]);
            moving[kind] = n;
            remaining -= n;
        }
        if (landCount(moving) === 0) continue;
        involve(ctx, active, candidate.power);
        const ottomanCavalry = candidate.power === "ottoman" && moving.cav > 0 ? 1 : 0;
        // Rule 13.2: the penalty applies when intercepting the Ottoman stack
        // that is moving, not Ottoman cavalry already sitting at the destination.
        const enemyCavalry = candidate.power !== "ottoman" && active === "ottoman" &&
            (G.spaces[from].land.ottoman?.cav ?? 0) > 0 ? -1 : 0;
        const telescope = G.powers[candidate.power].scienceBonuses.includes("telescope") ? 1 : 0;
        const modifier = bestBattle(G, candidate.space, [candidate.power], "army") + ottomanCavalry + enemyCavalry + telescope;
        const dice = roll(ctx, 2);
        const total = dice[0] + dice[1] + modifier;
        pushLog(G, `${powerLabel(candidate.power)} interception from ${SPACE_BY_ID[candidate.space].name}: [${dice.join(",")}] + ${modifier} = ${total}.`);
        if (total < 9) continue;
        const target = ensureLand(G, to, candidate.power);
        for (const kind of ["regular", "merc", "cav"] as const) {
            stack[kind] -= moving[kind];
            target[kind] += moving[kind];
        }
        cleanupLand(G, candidate.space, candidate.power);
        moveLeaders(G, candidate.space, to, leaders);
        pushLog(G, `${powerLabel(candidate.power)} intercepts the move into ${SPACE_BY_ID[to].name}.`);
        // Rule 15.3: a successful interception may strip units out of a
        // besieging stack, which breaks that siege immediately.
        reconcileSiege(G, candidate.space, to);
        // Rule 13.3: a power whose units intercepted into this space may not
        // avoid battle; other defending powers in the space still may.
        G.interceptedByThisMove = {...(G.interceptedByThisMove ?? {}), [to]: candidate.power};
        succeededPower = candidate.power;
    }
    return succeededPower !== undefined;
};

/**
 * Rule 13.2: the leaders that let an intercepting stack form the largest legal
 * formation (two highest Command Ratings), preferring the better Battle
 * Rating only to break a command tie.  The automatic interception uses this to
 * pick the formation it declares.
 */
export const interceptLeaders = (G: VQGame, space: string, power: Power): string[] =>
    G.spaces[space].leaders
        .filter((id) => LEADER_BY_ID[id]?.power === power && leaderIsArmy(id))
        .sort((a, b) => (LEADER_BY_ID[b].command ?? 0) - (LEADER_BY_ID[a].command ?? 0) ||
            (LEADER_BY_ID[b].battle ?? 0) - (LEADER_BY_ID[a].battle ?? 0))
        .slice(0, 2);

/**
 * Rule 13.4 continuation entry test.  The continuation is itself a Move
 * action, so it follows the rule 13.1 entry restrictions exactly: a space
 * holding only enemies may be entered (that is what starts the field battle),
 * while a neutral power's stack may not be walked into.
 */
export const canContinueLandTo = (
    G: VQGame,
    pending: NonNullable<VQGame["pendingContinue"]>,
    to: string,
): boolean => {
    const destination = G.spaces[to];
    if (destination === undefined || to === pending.origin || !landAdjacent(pending.space, to)) return false;
    const canEnter = friendlyControlled(G, pending.power, to) || destination.control === "independent" ||
        (isPower(destination.control) ? atWar(G, pending.power, destination.control)
            : atWarWithMinor(G, pending.power, destination.control as MinorPower));
    const blockers = ownersWithLand(G, to)
        .filter((owner) => !friendlyController(G, pending.power, owner) && owner !== "independent");
    const allEnemies = blockers.every((owner) =>
        isPower(owner) ? atWar(G, pending.power, owner) : atWarWithMinor(G, pending.power, owner as MinorPower));
    return canEnter && (blockers.length === 0 || allEnemies);
};

/** Rule 13.1/13.4: destinations a retreating formation may still march into. */
export const continueTargets = (G: VQGame, pending: NonNullable<VQGame["pendingContinue"]>): string[] =>
    landNeighbors(pending.space)
        .filter((neighbor) => neighbor.id !== pending.origin)
        .map((neighbor) => neighbor.id)
        .filter((to) => canContinueLandTo(G, pending, to));


/**
 * #11 Dragut Falls: after a battle or piracy involving Dragut ends, open the
 * printed response window for a power that holds the card and is not the
 * active seat.  The active power already has the direct roll action.
 */
export const offerDragutFalls = (G: VQGame, ctx: Ctx): void => {
    if (G.dragutFought !== true || G.pendingCardEvent !== undefined || G.pendingBattle !== undefined) return;
    const holder = POWERS.find((power) => G.powers[power].cards.includes("vq-011"));
    if (holder === undefined) return;
    const holderOwner = ownerOf(G, holder);
    if (holderOwner === undefined || holderOwner === ownerOf(G, G.activePower)) return;
    G.pendingCardEvent = {kind: "dragutFalls", cardId: "vq-011", power: holder, responding: holder, step: "effect"};
    eventsOf(ctx).setActivePlayers({value: {[holderOwner]: "cardEvent"}});
};

export const assaultSpace = (
    G: VQGame, ctx: Ctx, p: Power, space: string,
    declaredCards?: Partial<Record<Power, string[]>>,
): boolean => {
    // #11 Dragut Falls: a port assault involving Dragut is a battle.
    if (leadersAt(G, space).includes("dragut")) G.dragutFought = true;
    const s = G.spaces[space];
    const siege = s.siege;
    if (siege === undefined || !besiegerOwners(G, space).includes(p)) {
        return false;
    }
    // Rule 15.1: defenders are the units inside the fortification fighting the
    // besiegers, not every non-besieger stack (allied second besiegers and
    // third-party passers-by do not inflate defender dice).
    const defendersList = defenderOwners(G, space).filter((c) => c !== p);
    if (declaredCards === undefined && traceOf(ctx) !== undefined && ctx.events?.setActivePlayers !== undefined) {
        const responders = [...new Set([p, ...defendersList.filter(isPower)])]
            .filter((power) => ownerOf(G, power) !== undefined &&
                assaultCardChoices(G, power, p, defendersList, space).length > 0);
        if (responders.length > 0) {
            G.pendingAssaultCards = {
                space, attacker: p, defenders: [...defendersList],
                remaining: responders, cards: {},
            };
            advanceAssaultCards(G, ctx);
            return false;
        }
    }
    recordBattle(ctx, "assault", p, s.control, ...defendersList, ...besiegerOwners(G, space));
    const defendersUnits = totalLand(G, space, defendersList);
    // Rule 15.1: only a single formation may assault, even when more friendly
    // units are present in the space.
    const attackerLeaders = G.spaces[space].leaders.filter(
        (id) => LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
    const attackerNonCavalry = (G.spaces[space].land[p]?.regular ?? 0) + (G.spaces[space].land[p]?.merc ?? 0);
    const declared = declaredCards;
    const declaredFor = (power: Power): string[] => declared?.[power] ?? [];
    const defending = defendersList.find(isPower);
    let floodingCanceled = false;
    // #39 Flooding cannot prevent a #31 Treachery assault.  Treachery opens
    // its battle through `startBattle`, so the defensive auto-play shortcut
    // must not fire while such a battle is pending.
    if (declared !== undefined) {
        const floodingDefender = defendersList.find((c): c is Power => isPower(c) && declaredFor(c).includes("vq-039"));
        if (G.pendingBattle?.treachery !== true && floodingDefender !== undefined &&
            SPACE_BY_ID[space]?.area === "netherlands") {
            if (declaredFor(p).includes("vq-010")) {
                floodingCanceled = true;
                pushLog(G, "Siege Engineering cancels Flooding.");
            } else {
                const stack = s.land[p];
                if (stack !== undefined) stack.merc -= Math.ceil(stack.merc / 2);
                const leaders = s.leaders.filter((id) => LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
                delete s.siege;
                retreatLand(G, p, space, [p], leaders, isPower(s.control) ? s.control : p);
                pushLog(G, "Flooding lifts the siege and halves the attacker's mercenaries.");
                return false;
            }
        }
    } else if (G.pendingBattle?.treachery !== true && defending !== undefined && SPACE_BY_ID[space]?.area === "netherlands" &&
        G.powers[defending].cards.includes("vq-039")) {
        removeCardFromHand(G, defending, "vq-039");
        discardCard(G, defending, "vq-039", true);
        if (G.powers[p].cards.includes("vq-010")) {
            removeCardFromHand(G, p, "vq-010");
            discardCard(G, p, "vq-010", true);
            pushLog(G, "Siege Engineering cancels Flooding.");
        } else {
            const stack = s.land[p];
            if (stack !== undefined) stack.merc -= Math.ceil(stack.merc / 2);
            const leaders = s.leaders.filter((id) => LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));
            delete s.siege;
            retreatLand(G, p, space, [p], leaders, isPower(s.control) ? s.control : p);
            pushLog(G, "Flooding lifts the siege and halves the attacker's mercenaries.");
            return false;
        }
    }
    const desperate = declared !== undefined ? declaredFor(p).includes("vq-007") : G.powers[p].cards.includes("vq-007");
    const siegeEngineering = !desperate && !floodingCanceled &&
        (declared !== undefined ? declaredFor(p).includes("vq-010") : G.powers[p].cards.includes("vq-010"));
    if (declared === undefined) {
        if (desperate) {
            removeCardFromHand(G, p, "vq-007");
            discardCard(G, p, "vq-007", true);
            pushLog(G, "Desperate Assault makes attacker hits 4-6 and doubles defender dice.");
        } else if (siegeEngineering) {
            removeCardFromHand(G, p, "vq-010");
            discardCard(G, p, "vq-010", true);
            pushLog(G, "Siege Engineering adds 3 dice to the assault.");
        }
    }
    let tilburyAttacker = 0;
    if (declared !== undefined) {
        if (declaredFor(p).includes("vq-040")) tilburyAttacker = p === "england" ? 4 : 2;
    } else if (!desperate && !siegeEngineering && G.powers[p].cards.includes("vq-040")) {
        removeCardFromHand(G, p, "vq-040");
        discardCard(G, p, "vq-040", true);
        tilburyAttacker = p === "england" ? 4 : 2;
        pushLog(G, `Tilbury Speech adds ${tilburyAttacker} dice to the assault.`);
    }
    let tilburyDefender = 0;
    if (declared !== undefined) {
        for (const defenderPower of new Set(defendersList.filter(isPower))) {
            if (declaredFor(defenderPower).includes("vq-040")) tilburyDefender += defenderPower === "england" ? 4 : 2;
        }
    } else if (defending !== undefined && G.powers[defending].cards.includes("vq-040")) {
        removeCardFromHand(G, defending, "vq-040");
        discardCard(G, defending, "vq-040", true);
        tilburyDefender = defending === "england" ? 4 : 2;
        pushLog(G, `Tilbury Speech adds ${tilburyDefender} dice to the defense.`);
    }
    // Rule 15.1 step 3/4: cavalry units are ignored when adding assault dice
    // (they still count for the "1 or more defending land units" condition and
    // for breaking a siege under 15.3).
    const cavalryIn = (owners: Controller[]): number =>
        owners.reduce((total, c) => total + (G.spaces[space].land[c]?.cav ?? 0), 0);
    const attackerDiceUnits = Math.min(formationCapacity(attackerLeaders), attackerNonCavalry);
    const defenderDiceUnits = defendersUnits - cavalryIn(defendersList);
    const aDice = (defendersUnits > 0 ? Math.ceil(attackerDiceUnits / 2) : attackerDiceUnits) + bestBattle(G, space, [p], "army") + (siegeEngineering ? 3 : 0) + tilburyAttacker;
    const defendingPower = defendersList.find(isPower);
    const ravelin = defendingPower !== undefined && G.powers[defendingPower].scienceBonuses.includes("ravelin") ? 1 : 0;
    const dDice = (defenderDiceUnits + bestBattle(G, space, defendersList, "army") + 1 + ravelin) * (desperate ? 2 : 1) + tilburyDefender;
    const aRoll = roll(ctx, aDice);
    const aHits = desperate ? aRoll.filter((die) => die >= 4).length : hits(aRoll);
    const dHits = hits(roll(ctx, dDice));
    G.lastRolls = `Assault on ${SPACE_BY_ID[space].name}: ${aHits} hits (${aDice} dice) vs ${dHits} hits (${dDice} dice)`;
    pushLog(G, G.lastRolls);
    removeLandLosses(G, space, defendersList, aHits, ctx);
    removeLandLosses(G, space, [p], dHits, ctx);
    const defendersListLeft = totalLand(G, space, defendersList);
    const attackerLeft = totalLand(G, space, [p]);
    if (defendersListLeft === 0 && aHits > 0 && attackerLeft > 0) {
        const defenders = isPower(s.control) ? [s.control] : [];
        s.control = p;
        delete s.siege;
        G.lastCapture = {space, attacker: p, impulse: G.impulse, defenders};
        // Card #6 Selim II: seizing the marked Cyprus target awards 1 VP.
        checkCyprusVp(G, p, space);
        // Rule 15.1 step 9: naval units and naval leaders in a captured port go
        // to the next turn of the Turn Track; they may be rebuilt later.
        for (const c of ownersWithNaval(G, space)) {
            if (c === p) continue;
            const stack = s.naval[c];
            if (stack !== undefined) {
                for (const source of navalSourcesOfStack(space, c, stack)) {
                    for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                        if (source[kind] > 0) recordNavalLoss(G, source.owner, kind, source[kind], source.origin);
                    }
                }
            }
            delete s.naval[c];
        }
        const navalLeaders = leadersAt(G, space).filter((id) => {
            const def = LEADER_BY_ID[id];
            return isNavalKind(def) && defendersList.includes(def.power);
        });
        for (const id of navalLeaders) {
            s.leaders = s.leaders.filter((leader) => leader !== id);
            G.leaders[id] = {id, location: "pool", returnTurn: G.year + 1};
        }
        captureLeaders(G, space, defendersList, p);
        pushLog(G, `${powerLabel(p)} captures ${SPACE_BY_ID[space].name}!`);
        return true;
    }
    // Rule 15.1 step 10: an assaulting force that lost every land unit leaves
    // its surviving army leaders displaced (12.5) rather than standing alone in
    // the contested space.
    if (attackerLeft === 0) displaceArmyLeaders(G, space, [p]);
    // Rule 15.1 step 10 / 15.3: the siege breaks only when the *besieging*
    // land units no longer exceed the garrison.  Allied co-besiegers count, so
    // a single assaulting power that took heavy losses does not lift the siege
    // while its allies still outnumber the garrison; and when the siege does
    // break, the whole besieging stack retreats (15.3), not just the assailant.
    const besiegingLeft = totalLand(G, space, besiegerOwners(G, space));
    if (besiegingLeft <= defendersListLeft) {
        reconcileSiege(G, space);
    } else {
        // Rule 15.1: an unsuccessful assault leaves the siege in place.  Keep
        // the original `sinceImpulse` — re-dating it to this impulse would let
        // a failed assault block the besiegers from marching away under 13.1,
        // although the siege was placed in an earlier impulse.
        const besiegers = besiegerOwners(G, space);
        s.siege = {by: s.siege?.by ?? p, besiegers, inside: [...defendersList],
            sinceImpulse: s.siege?.sinceImpulse ?? G.impulse, ...(s.siege?.assaultedIn ? {assaultedIn: s.siege.assaultedIn} : {})};
    }
    return false;
};

/** Assault Combat cards an attacker or a defending major may declare. */
export const assaultCardChoices = (
    G: VQGame, power: Power, attacker: Power, defenders: Controller[], space: string,
): string[] => {
    if (power === attacker) return G.powers[power].cards.filter((id) => ["vq-007", "vq-010", "vq-040"].includes(id));
    if (!defenders.includes(power)) return [];
    return G.powers[power].cards.filter((id) =>
        id === "vq-040" || (id === "vq-039" && SPACE_BY_ID[space]?.area === "netherlands"));
};

export const advanceAssaultCards = (G: VQGame, ctx: Ctx): boolean => {
    const pending = G.pendingAssaultCards;
    if (pending === undefined) return false;
    while (pending.remaining.length > 0) {
        const power = pending.remaining[0];
        if (ownerOf(G, power) === undefined ||
            assaultCardChoices(G, power, pending.attacker, pending.defenders, pending.space).length === 0) {
            pending.remaining.shift();
            continue;
        }
        pending.responder = power;
        eventsOf(ctx).setActivePlayers({value: {[ownerOf(G, power)!]: "assaultCardsChoice"}});
        return true;
    }
    delete G.pendingAssaultCards;
    return false;
};

export const chooseAssaultCard = (
    G: VQGame, ctx: Ctx, args: {choice: string},
): void | typeof INVALID_MOVE => {
    const pending = G.pendingAssaultCards;
    if (pending === undefined || pending.responder === undefined) return INVALID_MOVE;
    const power = pending.responder;
    if (ownerOf(G, power) === undefined || ownerOf(G, power) !== ctx.playerID) return INVALID_MOVE;
    if (args.choice !== "done") {
        if (!assaultCardChoices(G, power, pending.attacker, pending.defenders, pending.space).includes(args.choice)) {
            return INVALID_MOVE;
        }
        removeCardFromHand(G, power, args.choice);
        discardCard(G, power, args.choice, true);
        pending.cards[power] ??= [];
        pending.cards[power]!.push(args.choice);
        pushLog(G, `${powerLabel(power)} plays ${cardById(args.choice).name} for the assault.`);
        return;
    }
    const snapshot = {...pending, cards: {...pending.cards}};
    pending.remaining.shift();
    delete pending.responder;
    eventsOf(ctx).endStage();
    if (advanceAssaultCards(G, ctx)) return;
    assaultSpace(G, ctx, snapshot.attacker, snapshot.space, snapshot.cards);
};


// --------------------------------------------------------------------------
// Rebellion
// --------------------------------------------------------------------------

export const rebellionTargets = (G: VQGame): string[] =>
    SPACES.filter((def) => {
        if (def.area !== "france" && def.area !== "netherlands") {
            return false;
        }
        if (G.unionOfArrasTurn === G.year && def.area === "netherlands") {
            return false;
        }
        // Rule 18.4: "Rebellions may not be started in France if the
        // Protestant is currently allied with France."
        if (def.area === "france" && allied(G, "protestant", "france")) {
            return false;
        }
        // #33 Gouvernante de France option 2 blocks rebellions in France for
        // the rest of the turn only; the Netherlands remain available.
        if (def.area === "france" && G.protestantRebellionBlockedTurn === G.year) {
            return false;
        }
        const s = G.spaces[def.id];
        if (s.religion !== "protestant" || s.siege !== undefined) {
            return false;
        }
        return def.area === "france" ? s.control === "france" : s.control === "spain";
    }).map((d) => d.id);

export const resolveRebellion = (G: VQGame, ctx: Ctx, p: Power, space: string, cp: number): boolean => {
    if (p !== "protestant" || cp < 2 || cp > 7) {
        return false;
    }
    const def = SPACE_BY_ID[space];
    if (def === undefined || (def.area !== "france" && def.area !== "netherlands") ||
        (G.unionOfArrasTurn === G.year && def.area === "netherlands")) {
        return false;
    }
    const s = G.spaces[space];
    const enemyPower: Power = def.area === "france" ? "france" : "spain";
    if (s.control !== enemyPower || s.religion !== "protestant") {
        return false;
    }
    if (def.area === "france" && (allied(G, p, "france") ||
        (G.protestantRebellionBlockedTurn === G.year))) {
        return false;
    }
    if (G.rebellionAreasThisImpulse?.impulse !== G.impulse) G.rebellionAreasThisImpulse = {impulse: G.impulse, areas: []};
    if (G.rebellionAreasThisImpulse.areas.includes(def.area)) return false;
    // Rule 18.4: "A religious struggle area may not be targeted by a Rebellion
    // more than once in the same impulse."  Record the area up front so a
    // failed rebellion still consumes the area for this impulse.
    G.rebellionAreasThisImpulse.areas.push(def.area);
    // Rule 18.5 Step 2: Catholic units are "either regulars or naval units but
    // not mercenaries", so a port holding only a Catholic fleet is not an
    // automatic success.
    // Rule 18.5 rebellion step 2: the power controlling the space (France or
    // Spain, plus any minor ally's units treated as its own) fights the
    // rebellion; Catholic units of a third power do not defend it.
    const ownerSide = (c: Controller): boolean =>
        c === enemyPower || (!isPower(c) && c !== "independent" && minorAlly(G, c as MinorPower) === enemyPower);
    const catholicOwners = ownersWithLand(G, space).filter((c) => unitReligion(c) === "catholic" && ownerSide(c));
    const catholicNavalOwners = ownersWithNaval(G, space).filter((c) => unitReligion(c) === "catholic" && ownerSide(c));
    let successful = true;
    if (catholicOwners.length > 0 || catholicNavalOwners.length > 0) {
        const diceN = cp + (spaceHomes(def).includes("protestant") ? 1 : 0);
        const r = roll(ctx, diceN);
        const hitN = hits(r);
        G.lastRolls = `Rebellion dice: [${r.join(", ")}] = ${hitN} hit(s)`;
        pushLog(G, G.lastRolls);
        let remaining = hitN;
        for (const c of catholicOwners) {
            const st = s.land[c];
            if (st === undefined) {
                continue;
            }
            while (remaining > 0 && st.regular > 0) {
                st.regular -= 1;
                remaining -= 1;
            }
            cleanupLand(G, space, c);
        }
        // Remaining hits eliminate Catholic naval units in the space.
        for (const c of catholicNavalOwners) {
            const stack = s.naval[c];
            if (stack === undefined) continue;
            for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                while (remaining > 0 && stack[kind] > 0) {
                    stack[kind] -= 1;
                    remaining -= 1;
                }
            }
            if (navalCount(stack) === 0) delete s.naval[c];
        }
        if (ownersWithLand(G, space).some((c) => ownerSide(c) && (G.spaces[space].land[c]?.regular ?? 0) > 0) ||
            ownersWithNaval(G, space).some((c) => ownerSide(c) && navalCount(G.spaces[space].naval[c]) > 0)) {
            successful = false;
        }
    }
    if (!successful) {
        pushLog(G, "The rebellion fails.");
        return false;
    }
    // Displace non-Catholic units, leaders, and naval stacks.
    // Leaders of non-Protestant powers return to the pool.
    const displacedLeaders = (G.spaces[space].leaders ?? []).filter((id) => {
        const lp = leaderPower(G, id);
        return lp !== undefined && lp !== "protestant";
    });
    for (const id of displacedLeaders) {
        G.spaces[space].leaders = G.spaces[space].leaders.filter((l) => l !== id);
        if (G.leaders[id] !== undefined) G.leaders[id].location = "pool";
    }
    // Naval units of non-Protestant controllers retreat / are displaced.
    for (const c of [...ownersWithNaval(G, space)]) {
        if (c === "protestant") continue;
        delete G.spaces[space].naval[c];
    }
    for (const c of ownersWithLand(G, space)) {
        if (c !== "protestant" && !friendlyController(G, "protestant", c)) {
            const owner = isPower(c) ? c : (minorAlly(G, c as never) ?? "spain");
            const dest = nearestFriendlyFortified(G, owner, space);
            if (dest !== undefined) {
                const st2 = s.land[c];
                if (st2 !== undefined) {
                    const tgt = ensureLand(G, dest, c);
                    addLandStackCounts(tgt, st2, {controller: c, sourceLocation: space, targetLocation: dest});
                    delete s.land[c];
                }
            } else {
                delete s.land[c];
            }
        }
    }
    s.control = "protestant";
    pushLog(G, `The Protestant seizes ${def.name}.`);
    // Adjacent spaces with Protestant influence.
    let flips = cp - 1;
    for (const n of landNeighbors(space)) {
        if (flips <= 0) {
            break;
        }
        const ns = G.spaces[n.id];
        if (SPACE_BY_ID[n.id].area === def.area && ns.religion === "protestant" && !spaceHasReligionUnits(G, n.id, "catholic") &&
            ns.control === enemyPower && ns.siege === undefined) {
            // Displace non-Protestant units.
            for (const c of [...ownersWithLand(G, n.id)]) {
                if (c === "protestant") continue;
                const dest = nearestFriendlyFortified(G, isPower(c) ? c : "spain", n.id);
                if (dest !== undefined) {
                    const st = ns.land[c];
                    if (st !== undefined) {
                        const tgt = ensureLand(G, dest, c);
                        addLandStackCounts(tgt, st, {controller: c, sourceLocation: n.id, targetLocation: dest});
                        delete ns.land[c];
                    }
                }
            }
            ns.control = "protestant";
            flips -= 1;
        }
    }
    addLandFromPool(G, space, "protestant", "regular", Math.floor(cp / 2));
    if (enemyPower === "france") {
        setWar(G, "protestant", "france", ctx);
    } else {
        setWar(G, "protestant", "spain", ctx);
    }
    // Rule 18.5 step 7: "The space chosen must be under Protestant political
    // control and must be a fortified Protestant home space… It does not have
    // to be the target space chosen in Step 1."  Prefer the target when it
    // qualifies, otherwise any controlled fortified Protestant home space.
    // Rule 23.6: each area designates its own capital — France the Huguenot
    // capital, the Netherlands the Dutch one.
    const area = def.area;
    // "If the Protestant does not have a capital designated for this religious
    // struggle area (and his capital is not on the Turn Track due to capture
    // earlier this turn), he may add one."  A marker still recorded when its
    // space has fallen was captured earlier this turn, so no new designation is
    // allowed now; `maintainProtestantCapitals` moves it to the Turn Track at
    // Winter, after which a later rebellion may designate a new capital.
    const designated = area === "france" ? G.protestantCapital : G.dutchCapital;
    const hasCapital = designated !== undefined;
    if (!hasCapital) {
        const inArea = (candidate: (typeof SPACES)[number]): boolean =>
            spaceHomes(candidate).includes("protestant") && isFortifiedSpace(G, candidate.id) &&
            G.spaces[candidate.id].control === "protestant" && candidate.area === area;
        const capital = inArea(def) ? space : SPACES.find(inArea)?.id;
        if (capital !== undefined) {
            if (area === "france") G.protestantCapital = capital;
            else G.dutchCapital = capital;
            if (area === "france") delete G.protestantCapitalOffMap;
            else delete G.dutchCapitalOffMap;
            pushLog(G, `The Protestant designates ${SPACE_BY_ID[capital].name} as its ${area === "france" ? "Huguenot" : "Dutch"} capital.`);
        }
    }
    // Place an available army leader in the target space.  Only leaders who
    // have already arrived (8.1 Leader Entry Table / Turn Track) and are
    // waiting on the power card qualify; a removed leader never returns.
    const availableLeader = LEADERS.find((l) => l.power === "protestant" && l.kind === "army" &&
        G.leaders[l.id]?.location === "pool" && (G.leaders[l.id].returnTurn ?? 0) <= G.year);
    if (availableLeader !== undefined) {
        G.leaders[availableLeader.id] = {id: availableLeader.id, location: space};
        if (!G.spaces[space].leaders.includes(availableLeader.id)) {
            G.spaces[space].leaders.push(availableLeader.id);
        }
        pushLog(G, `${availableLeader.name} joins the rebellion in ${SPACE_BY_ID[space].name}.`);
    }
    return true;
};

// --------------------------------------------------------------------------
// Winter, marriages, victory
// --------------------------------------------------------------------------

const applyRulerDeath = (G: VQGame, id: string): void => {
    if (id === "elizabeth") {
        G.powers.england.ruler = "elizabethDead";
        // Rule 21.4: death ends any betrothal; remove Elizabeth from the pool.
        G.betrothals = G.betrothals.filter((betrothal) => betrothal.male !== "elizabeth" && betrothal.female !== "elizabeth");
        const elizabeth = G.royals.find((royal) => royal.id === "elizabeth");
        if (elizabeth !== undefined) {elizabeth.alive = false; elizabeth.status = "dead";}
        // #36 stays available for CP until the end of this turn, then is
        // removed from play during winter cleanup (card FAQ).
        if (G.espionage?.mary === "captured") {
            G.espionage.mary = "dead";
            const mary = G.royals.find((royal) => royal.id === "maryScots");
            if (mary !== undefined) {mary.alive = false; mary.status = "dead";}
            addVp(G, "england", -1);
            G.maryExecuted = true;
            pushLog(G, "Mary Queen of Scots is executed after Elizabeth's death (−1 VP).");
        }
        pushLog(G, "Elizabeth I dies; England drops to 1 Admin and 0 card bonus.");
    } else if (id === "henryIII") {
        const state = G.leaders.henryIII;
        if (state !== undefined) {
            if (G.spaces[state.location] !== undefined) {
                G.spaces[state.location].leaders = G.spaces[state.location].leaders.filter((leader) => leader !== "henryIII");
            } else if (G.seaZones[state.location as SeaZoneID] !== undefined) {
                G.seaZones[state.location as SeaZoneID].leaders = G.seaZones[state.location as SeaZoneID].leaders.filter((leader) => leader !== "henryIII");
            }
            delete G.leaders.henryIII;
        }
        pushLog(G, "Henry III is murdered; France drops to 1 Admin and 0 card bonus.");
    } else if (id === "philip") {
        pushLog(G, "Philip II is murdered; Spain drops to 1 Admin and 0 card bonus.");
    } else if (id === "charlesIX") {
        pushLog(G, "Charles IX is murdered; France drops to 0 Admin and 0 card bonus until Henry III takes the throne.");
    } else if (id === "rudolf" || id === "rudolfII") {
        // #35 FAQ: the +2 Prague Cultural Center marker is removed not only
        // when Rudolf marries, but also when he dies (here through murder or
        // death in childbirth in the marriage table; assassination kills the
        // royal directly, so see the direct-death cleanup in espionage too).
        // The pool hosts both spellings: "rudolf" from the initial setup and
        // "rudolfII" from the scenario-book data.
        removePragueCulturalCenterOnRudolfDeath(G);
        pushLog(G, "Rudolf II is murdered; the Holy Roman Empire drops to 1 Admin and 0 card bonus.");
    } else if (id === "maryScots") {
        if (G.espionage !== undefined) G.espionage.mary = "dead";
        pushLog(G, "Mary Queen of Scots dies.");
    }
};

/** Add diplomatic influence to a minor, capped at the printed track limit. */
export const addMinorInfluence = (G: VQGame, p: Power, minor: MinorPower, amount: number): void => {
    G.powers[p].influence[minor] = Math.min(9, (G.powers[p].influence[minor] ?? 0) + amount);
};

/**
 * The suppression area a marriage bonus resolves automatically.  Rule 18.3
 * lets France choose France or Scotland, and Spain always suppresses in the
 * Netherlands; the bonus is not a normal action, so the engine picks the
 * eligible area with the most conversion targets (France before Scotland on a
 * tie) instead of opening a choice window.
 */
const automaticSuppressArea = (G: VQGame, p: Power): ReligionArea | undefined => {
    if (p === "spain") {
        return religionCandidates(G, "catholic", "netherlands").length > 0 ? "netherlands" : undefined;
    }
    if (p === "france") {
        const candidates: ReligionArea[] = ["france", "scotland"];
        return candidates
            .filter((area) => religionCandidates(G, "catholic", area).length > 0)
            .sort((a, b) => religionCandidates(G, "catholic", b).length - religionCandidates(G, "catholic", a).length)[0];
    }
    return undefined;
};

/**
 * Bonuses that resolve immediately after a royal's wedding (Scenario Book
 * p. 33 "Marriage Bonuses").  Deaths and Last Minute Cancellation do not
 * cancel them; only the 9 result does, which never reaches this helper.
 */
const resolveImmediateMarriageActions = (G: VQGame, ctx: Ctx, male: RoyalDef, female: RoyalDef): void => {
    const ids = [male.id, female.id];
    // Earl of Arran: the Protestant immediately preaches a sermon in Scotland.
    if (ids.includes("arran")) {
        resolveConversions(G, ctx, "protestant", "protestant", "scotland", 5);
        pushLog(G, "Earl of Arran's marriage: the Protestant preaches a sermon in Scotland.");
    }
    // Mary Queen of Scots: her husband's power adds 2 influence in Scotland.
    if (ids.includes("maryScots")) {
        const husband = male.id === "maryScots" ? female : male;
        addMinorInfluence(G, husband.power, "scotland", 2);
        pushLog(G, `${powerLabel(husband.power)} adds 2 influence in Scotland for the marriage to Mary Queen of Scots.`);
    }
    // Henry, Lord Darnley: 2 French influence in Scotland when he marries Mary.
    if (ids.includes("darnley") && ids.includes("maryScots")) {
        addMinorInfluence(G, "france", "scotland", 2);
        pushLog(G, "Henry, Lord Darnley's marriage adds 2 French influence in Scotland.");
    }
    // Elisabeth of Austria: her husband's power suppresses heresy immediately.
    if (ids.includes("elisabethAustria")) {
        const husband = male.id === "elisabethAustria" ? female : male;
        const area = automaticSuppressArea(G, husband.power);
        if (area !== undefined) {
            resolveConversions(G, ctx, husband.power, "catholic", area, 5);
            pushLog(G, `Elisabeth of Austria's marriage: ${powerLabel(husband.power)} suppresses heresy in ${AREA_NAMES[area].en}.`);
        }
    }
};

/**
 * Resolve one betrothed couple against the Royal Wedding Table (21.1),
 * including every royal-specific marriage bonus.
 */
export const resolveMarriage = (G: VQGame, ctx: Ctx, betrothal: { male: string; female: string }): void => {
    const male = G.royals.find((r) => r.id === betrothal.male);
    const female = G.royals.find((r) => r.id === betrothal.female);
    if (male === undefined || female === undefined || !male.alive || !female.alive || male.married || female.married) {
        return;
    }
    const dice = [die(ctx, 6), die(ctx, 6)];
    // Don Carlos rerolls the highest die; Anna of Austria may reroll the
    // lowest (automatic when the reroll improves it).
    if (male.id === "donCarlos" || female.id === "donCarlos") {
        const high = dice[0] >= dice[1] ? 0 : 1;
        dice[high] = die(ctx, 6);
    }
    if (male.id === "annaAustria" || female.id === "annaAustria") {
        const low = dice[0] <= dice[1] ? 0 : 1;
        const reroll = die(ctx, 6);
        if (reroll > dice[low]) dice[low] = reroll;
    }
    // Scenario Book #95 clarification: Louise is treated as a royal of the
    // power that played the card, so only the higher eligibility is used.
    const louiseMarriage = female.id === "louiseLorraine" || male.id === "louiseLorraine";
    const samePower = male.power === female.power || louiseMarriage;
    const festivities = G.marriageFestivities === "france" &&
        (male.power === "france" || female.power === "france") ? 2 : 0;
    if (festivities > 0) delete G.marriageFestivities;
    const ratings = (samePower
        ? Math.max(male.eligibility ?? 0, female.eligibility ?? 0)
        : (male.eligibility ?? 0) + (female.eligibility ?? 0)) + festivities;
    const total = dice[0] + dice[1] + ratings;
    G.lastRolls = `Marriage roll: ${dice[0]}+${dice[1]}+${ratings}=${total}`;
    pushLog(G, `${male.name} & ${female.name}: ${G.lastRolls}`);
    // Record that the Campaign's prearranged Philip II / Elisabeth de
    // Valois wedding actually happened, so its bonus is not charged.  Any
    // table result other than 9 is a wedding, including "wife dies in
    // childbirth" and "husband murdered" (neither cancels the agreement).
    if (total !== 9 &&
        [male.id, female.id].includes("philip") && [male.id, female.id].includes("elisabethValois") &&
        G.prearrangedValoisMarriage !== undefined) {
        G.prearrangedValoisMarriage.honoured = true;
    }
    const involved = [...new Set([male.power, female.power])];
    involve(ctx, ...involved);
    const grantVp = (amount: number): void => {
        for (const p of involved) addVp(G, p, amount);
    };
    const grantCardMarker = (amount: number): void => {
        for (const p of involved) G.powers[p].marriageCardModifier = (G.powers[p].marriageCardModifier ?? 0) + amount;
    };
    if (total >= 15) {
        grantVp(2);
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "Founders of a Dynasty: each power gains 2 Wedding VP.");
    } else if (total === 14) {
        grantVp(1);
        grantCardMarker(1);
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "True Love: each power gains 1 Wedding VP and a +1 Card marker.");
    } else if (total === 13) {
        grantVp(1);
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "Several Children: each power gains 1 Wedding VP.");
    } else if (total === 12) {
        grantCardMarker(1);
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "Benevolent Rulers: each power gains a +1 Card marker.");
    } else if (total === 10 || total === 11) {
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "No Issue: the marriage produces no effect.");
    } else if (total === 9) {
        pushLog(G, "Last Minute Cancellation: both royals return to the pool.");
    } else if (total === 8) {
        grantCardMarker(-1);
        male.married = true;
        female.married = true;
        G.marriages += 1;
        pushLog(G, "Always Feuding: each power gains a -1 Card marker.");
    } else if (total === 7) {
        female.alive = false;
        female.status = "dead";
        male.married = true;
        G.marriages += 1;
        applyRulerDeath(G, female.id);
        pushLog(G, `Death in Childbirth: ${female.name} dies.`);
    } else {
        male.alive = false;
        male.status = "dead";
        female.married = true;
        G.marriages += 1;
        applyRulerDeath(G, male.id);
        // Rule 21.1: if the husband was an army leader, remove him from
        // the map and place a default leader if he was the only one.  Some
        // royals double as army leaders under a different id (William of
        // Orange -> `orange`, Henry of Navarre -> `navarre`).
        const leaderId = ARMY_LEADER_FOR_ROYAL[male.id] ?? male.id;
        const leaderDef = LEADER_BY_ID[leaderId];
        if (leaderDef !== undefined && leaderDef.kind === "army") {
            const state = G.leaders[leaderId];
            if (state !== undefined) {
                if (G.spaces[state.location] !== undefined) {
                    G.spaces[state.location].leaders = G.spaces[state.location].leaders.filter((l) => l !== leaderId);
                } else if (G.seaZones[state.location as SeaZoneID] !== undefined) {
                    G.seaZones[state.location as SeaZoneID].leaders = G.seaZones[state.location as SeaZoneID].leaders.filter((l) => l !== leaderId);
                }
                delete G.leaders[leaderId];
            }
            ensureDefaultLeader(G, leaderDef.power);
        }
        pushLog(G, `Rumors of Murder: ${male.name} is murdered.`);
    }
    if (total !== 9) {
        // Valois marriage bonus: +1 VP for each Valois royal who weds.
        for (const royal of [male, female]) {
            if (royal.family === "valois") addVp(G, "france", 1);
        }
        const ids = [male.id, female.id];
        // #35 FAQ: Rudolf II's marriage removes the +2 Prague Cultural
        // Center marker from play.  Death removes it too (handled in
        // applyRulerDeath), so only a Rudolf who is still alive here needs
        // the explicit cleanup; a wife dying in childbirth (7) still counts
        // as Rudolf marrying.
        const rudolfRoyal = [male, female].find((royal) => royal.id === "rudolf" || royal.id === "rudolfII");
        if (rudolfRoyal !== undefined && rudolfRoyal.alive && G.pragueCulturalCenter !== undefined) {
            delete G.pragueCulturalCenter;
            pushLog(G, "Rudolf II marries; the +2 Prague Cultural Center marker is removed from the game.");
        }
        if (ids.includes("annaSaxony")) {
            G.powers[male.power].marriageCardModifier = (G.powers[male.power].marriageCardModifier ?? 0) + 1;
        }
        if (ids.includes("charlesII") && (female.power === "england" || female.power === "protestant")) {
            G.powers[female.power].marriageCardModifier = (G.powers[female.power].marriageCardModifier ?? 0) - 1;
        }
        if (ids.includes("louiseColigny") && (male.power === "england" || male.power === "protestant")) {
            G.powers[male.power].marriageCardModifier = (G.powers[male.power].marriageCardModifier ?? 0) + 1;
        }
        // #95 clarification/FAQ: Louise played by France is not a French
        // royal for Henry of Navarre's marriage bonus.
        if (ids.includes("henryIV") && female.power === "france" && female.id !== "louiseLorraine") {
            G.powers[male.power].marriageCardModifier = (G.powers[male.power].marriageCardModifier ?? 0) + 1;
        }
        if (ids.includes("isabellaClaraEugenia") &&
            ["philip", "charlesIX", "henryIII", "rudolf", "rudolfII"].includes(male.id)) {
            G.powers[male.power].patronageModifier += 1;
        }
        const william = [male, female].find((royal) => royal.id === "williamOrange");
        if (william !== undefined && [7, 8, 10, 11, 12].includes(total)) {
            william.married = false;
            william.status = "available";
            william.eligibility = 2;
            william.turn = G.year + 1;
            pushLog(G, "William of Orange returns to the pool at eligibility 2 next turn.");
        }
        // Rudolf II loses the patronage Home Card bonus when he marries
        // (a marker on the HRE power card; Scenario Book p. 33).  The marker
        // must survive the wedding, so it lives on the game state and
        // `availableHomeCards` filters vq-035 while it is set.  The table's
        // "wife dies" and "husband murdered" results explicitly "do not affect
        // award of any bonuses", so the loss still applies to those totals.
        if (ids.includes("rudolf") || ids.includes("rudolfII")) {
            G.rudolfHomeCardLost = true;
            G.powers.hre.cards = G.powers.hre.cards.filter((id) => id !== "vq-035");
            removeCardFromGame(G, "vq-035");
            pushLog(G, "Rudolf II's marriage: the Holy Roman Empire loses the Patron of Arts & Sciences Home Card.");
        }
        // Arran / Mary Queen of Scots / Darnley / Elisabeth of Austria all
        // resolve an action immediately after the wedding.
        resolveImmediateMarriageActions(G, ctx, male, female);
    }
};

/**
 * Rule 21: a marriage with Mary Queen of Scots is resolved immediately when
 * the betrothal is agreed, rather than waiting for the Marriage Resolution
 * Phase.  Callers invoke this right after a betrothal is recorded.
 */
export const resolveImmediateBetrothals = (G: VQGame, ctx: Ctx): void => {
    const immediate = G.betrothals.filter((betrothal) =>
        betrothal.male === "maryScots" || betrothal.female === "maryScots");
    if (immediate.length === 0) return;
    G.betrothals = G.betrothals.filter((betrothal) => !immediate.includes(betrothal));
    for (const betrothal of immediate) {
        pushLog(G, "Mary Queen of Scots' wedding is resolved immediately (rule 21).");
        resolveMarriage(G, ctx, betrothal);
    }
};

/** Resolve this year's betrothals in the Marriage Resolution Phase (21.1). */
export const resolveMarriages = (G: VQGame, ctx: Ctx): void => {
    for (const betrothal of G.betrothals) {
        resolveMarriage(G, ctx, betrothal);
    }
    G.betrothals = [];
};

/**
 * Philip II's marriage bonus (Scenario Book pp. 7 and 33): Spain draws one
 * card less on Turn 2 when the Campaign's prearranged marriage to Elisabeth de
 * Valois is broken.  Breaking it means either side married someone else, or
 * the Turn 1 wedding produced a Last Minute Cancellation.  The check runs in
 * the Marriage Resolution Phase, before the next year's card draw consumes the
 * pending marker.
 */
export const settlePrearrangedValoisMarriage = (G: VQGame): void => {
    const prearranged = G.prearrangedValoisMarriage;
    if (prearranged === undefined || prearranged.broken === true) return;
    // Only the turn in which the agreement was due can break it.
    if (G.year !== prearranged.year) return;
    if (prearranged.honoured === true) {
        prearranged.broken = true;
        return;
    }
    prearranged.broken = true;
    // Spain draws one card less on the turn after the agreement lapses.
    G.pendingCardDraws = [...(G.pendingCardDraws ?? []), {power: "spain", turn: prearranged.year + 1, amount: -1}];
    pushLog(G, "Philip II's prearranged marriage to Elisabeth de Valois is broken: Spain draws one card less next turn.");
};

const bestPatronageVpAward = (
    G: VQGame,
    kind: "artist" | "scientist",
    maxVp: number,
    artistType?: "writer" | "painter" | "architect",
): PatronageVpAward | undefined => G.vpAwardsAvailable
    .map((id) => PATRONAGE_VP_AWARD_BY_ID[id])
    .filter((award): award is PatronageVpAward => award !== undefined && award.kind === kind && award.vp <= maxVp &&
        (kind === "scientist" || award.vp === 1 || award.artistType === artistType))
    .sort((a, b) => b.vp - a.vp)[0];

const claimPatronageVpAward = (G: VQGame, p: Power, awardId: string | undefined): number => {
    if (awardId === undefined || !G.vpAwardsAvailable.includes(awardId)) {
        return 0;
    }
    const award = PATRONAGE_VP_AWARD_BY_ID[awardId];
    if (award === undefined) {
        return 0;
    }
    G.vpAwardsAvailable = G.vpAwardsAvailable.filter((id) => id !== awardId);
    addVp(G, p, award.vp);
    pushLog(G, `${powerLabel(p)} claims ${award.nameEn} (+${award.vp} VP).`);
    return award.vp;
};

/** All unclaimed science bonuses the power may choose under rule 22.2. */
export const eligibleScienceBonuses = (G: VQGame, p: Power) =>
    G.scienceBonusesAvailable
        .map((id) => scienceBonusById(id))
        .filter((bonus): bonus is NonNullable<typeof bonus> => bonus !== undefined &&
            (bonus.eligible === "any" ||
                (bonus.eligible === "any-except-spain" && p !== "spain") ||
                (Array.isArray(bonus.eligible) && bonus.eligible.includes(p))));

const eligibleScienceBonus = (G: VQGame, p: Power) => eligibleScienceBonuses(G, p)[0];

const claimScienceBonus = (G: VQGame, p: Power): string | undefined => {
    const bonus = eligibleScienceBonus(G, p);
    if (bonus === undefined) {
        return undefined;
    }
    G.scienceBonusesAvailable = G.scienceBonusesAvailable.filter((id) => id !== bonus.id);
    G.powers[p].scienceBonuses.push(bonus.id);
    pushLog(G, `${powerLabel(p)} claims science bonus ${bonus.nameEn}.`);
    return bonus.id;
};

/**
 * Rule 22.2 (Le Testu): he doubles as a sea captain.  "If any result other than
 * a 9 is received when evaluating his work as a scientist, remove the sea
 * captain marker from play as well.  Likewise if he is eliminated while on the
 * World Map as a sea captain, be sure to also remove the scientist counter."
 * Call this wherever Le Testu leaves the game as a captain.
 */
export const removeLeTestuScientist = (G: VQGame): void => {
    if (G.patronsAvailable.includes("leTestu")) {
        G.patronsAvailable = G.patronsAvailable.filter((id) => id !== "leTestu");
        pushLog(G, "Le Testu's scientist counter is removed from play with his sea captain marker.");
    }
};

const removePatronFromPool = (G: VQGame, patronId: string): void => {
    G.patronsAvailable = G.patronsAvailable.filter((id) => id !== patronId);
    // Rule 22.2 (Le Testu): "If any result other than a 9 is received when
    // evaluating his work as a scientist, remove the sea captain marker from
    // play as well."  The reverse direction is handled wherever a sea captain
    // is eliminated.
    if (patronId === "leTestu") {
        G.powers.france.seaCaptains = G.powers.france.seaCaptains.filter((id) => id !== "leTestu");
        clearVeteranPilotMarker(G, "leTestu");
        delete G.worldCaptains.leTestu;
        pushLog(G, "Le Testu's sea captain marker is removed from play with his scientific work.");
    }
};

/** Resolve the year's artists and scientists against the remaining award pool. */
export const restorePatrons = (G: VQGame): void => {
    for (const [patronId, turn] of Object.entries(G.patronReturn ?? {})) {
        if (turn > G.year) continue;
        if (!G.patronsAvailable.includes(patronId)) G.patronsAvailable.push(patronId);
        delete G.patronReturn![patronId];
    }
};

export const resolvePatronage = (G: VQGame, ctx: Ctx): void => {
    const pending = G.pendingPatronage.slice().sort((a, b) => {
        const pa = patronDef(a.patronId);
        const pb = patronDef(b.patronId);
        if (pa?.kind !== pb?.kind) {
            return pa?.kind === "artist" ? -1 : 1;
        }
        const ratingDifference = (pb?.rating ?? 0) - (pa?.rating ?? 0);
        return ratingDifference || POWER_INDEX[a.power] - POWER_INDEX[b.power];
    });

    for (const attempt of pending) {
        const patron = patronDef(attempt.patronId);
        if (patron === undefined || patron.rating === null) {
            continue;
        }
        const cpBonus = attempt.cp - 2;
        involve(ctx, attempt.power);
        const observatoryBonus = patron.kind === "scientist" && G.powers[attempt.power].scienceBonuses.includes("observatory") ? 2 : 0;
        const pragueBonus = G.pragueCulturalCenter === patron.id ? 2 : 0;
        const modifier = cpBonus + G.powers[attempt.power].patronageModifier + observatoryBonus + pragueBonus;
        const d1 = die(ctx);
        const d2 = die(ctx);
        const result = d1 + d2 + patron.rating + modifier;
        G.lastRolls = `Patronage: ${patron.name} ${d1}+${d2}+rating ${patron.rating}+bonus ${modifier}=${result}`;
        pushLog(G, `${powerLabel(attempt.power)} ${G.lastRolls}`);

        if (result <= 6) {
            removePatronFromPool(G, patron.id);
            pushLog(G, `${patron.name} is removed from play (result 6 or less).`);
            continue;
        }
        if (result <= 8) {
            if (patron.rating === 1) {
                removePatronFromPool(G, patron.id);
                pushLog(G, `${patron.name} is removed from play (rating 1; result 7-8).`);
            } else {
                pushLog(G, `${patron.name} returns to the available pool (result 7-8).`);
            }
            continue;
        }
        if (result === 9) {
            pushLog(G, `${patron.name} returns to the available pool (result 9).`);
            continue;
        }

        let rewarded = false;
        let claimedScienceBonus: string | undefined;
        if (patron.kind === "artist") {
            const maxVp = result >= 15 ? 3 : result >= 13 ? 2 : 1;
            const award = bestPatronageVpAward(G, "artist", maxVp, patron.artistType);
            rewarded = claimPatronageVpAward(G, attempt.power, award?.id) > 0;
        } else {
            const maxVp = result >= 13 ? 2 : 1;
            const bonusAvailable = eligibleScienceBonus(G, attempt.power) !== undefined;
            let vpClaimed = 0;
            if (result >= 15) {
                const award = bestPatronageVpAward(G, "scientist", 2);
                vpClaimed = claimPatronageVpAward(G, attempt.power, award?.id);
                claimedScienceBonus = claimScienceBonus(G, attempt.power);
                rewarded = claimedScienceBonus !== undefined || rewarded;
            } else if (result >= 13 && G.patronagePreference?.[attempt.power] !== "vp" && bonusAvailable &&
                G.vpAwardsAvailable.some((id) => PATRONAGE_VP_AWARD_BY_ID[id]?.kind === "scientist" && PATRONAGE_VP_AWARD_BY_ID[id]?.vp === 1)) {
                // Rule 22.2: a 13-14 "allows the player to choose how to divide
                // the award between VP and Bonuses."  The default (and the
                // historical behaviour) splits one VP with the bonus.
                const oneVp = G.vpAwardsAvailable.find((id) => {
                    const award = PATRONAGE_VP_AWARD_BY_ID[id];
                    return award?.kind === "scientist" && award.vp === 1;
                });
                vpClaimed = claimPatronageVpAward(G, attempt.power, oneVp);
                claimedScienceBonus = claimScienceBonus(G, attempt.power);
                rewarded = claimedScienceBonus !== undefined || rewarded;
            } else if (result >= 13) {
                // The player asked for VP, or no 1-VP marker was left to split
                // with a bonus: take the best VP marker within the 2-VP limit.
                const award = bestPatronageVpAward(G, "scientist", 2);
                vpClaimed = claimPatronageVpAward(G, attempt.power, award?.id);
                // Rule 22.2: "If no VP marker can be claimed by this roll, a
                // bonus must be chosen."
                if (vpClaimed === 0 && bonusAvailable) {
                    claimedScienceBonus = claimScienceBonus(G, attempt.power);
                    rewarded = claimedScienceBonus !== undefined;
                }
            } else if (G.patronagePreference?.[attempt.power] === "bonus" && bonusAvailable) {
                // Rule 22.2: a 10-12 may also be split, so a power that asked
                // for the bonus takes it instead of the lone VP.
                claimedScienceBonus = claimScienceBonus(G, attempt.power);
                rewarded = claimedScienceBonus !== undefined;
            } else {
                const oneVp = bestPatronageVpAward(G, "scientist", 1);
                vpClaimed = claimPatronageVpAward(G, attempt.power, oneVp?.id);
                if (vpClaimed === 0) {
                    claimedScienceBonus = claimScienceBonus(G, attempt.power);
                    rewarded = claimedScienceBonus !== undefined;
                }
            }
            rewarded = rewarded || vpClaimed > 0;
        }

        // Science Bonuses table (Scenario Book p. 35): "Observatory ... return
        // this scientist to pool" — he stays available for a future turn.
        if (claimedScienceBonus === "observatory") {
            pushLog(G, `${patron.name} returns to the available pool with the Observatory bonus.`);
            continue;
        }
        if (rewarded) {
            G.powers[attempt.power].patrons.push(patron.id);
            removePatronFromPool(G, patron.id);
            pushLog(G, `${patron.name} is finished and removed from the available pool.`);
        } else {
            pushLog(G, `${patron.name} returns to the available pool because no award was available.`);
        }
    }
    G.pendingPatronage = [];
};

// --------------------------------------------------------------------------
// Winter return home (rule 20.4)
// --------------------------------------------------------------------------

/** Adjacency used by the winter return paths: land links plus port/sea hops. */
const winterNeighbors = (id: string): string[] => {
    if (isSeaZone(id)) {
        const zone = SEA_ZONE_BY_ID[id as SeaZoneID];
        return [...zone.adjacent, ...zonePorts(id as SeaZoneID)];
    }
    return [...landNeighbors(id).map((neighbor) => neighbor.id), ...portZones(id)];
};

/** Shortest distance ignoring political control, as required for "nearest" (20.4). */
const winterDistance = (from: string, to: string): number | undefined => {
    if (from === to) return 0;
    const seen = new Set<string>([from]);
    const queue: {id: string; distance: number}[] = [{id: from, distance: 0}];
    while (queue.length > 0) {
        const current = queue.shift() as {id: string; distance: number};
        for (const next of winterNeighbors(current.id)) {
            if (seen.has(next)) continue;
            if (next === to) return current.distance + 1;
            seen.add(next);
            queue.push({id: next, distance: current.distance + 1});
        }
    }
    return undefined;
};

/**
 * True when a winter move can trace a path where every space after the origin
 * is friendly-controlled and free of unrest.  Enemy units are ignored and any
 * number of sea zones may be crossed (rule 20.4).
 */
const winterCleanPath = (G: VQGame, p: Power, from: string, to: string): boolean => {
    if (from === to) return true;
    const seen = new Set<string>([from]);
    const queue = [from];
    while (queue.length > 0) {
        const current = queue.shift() as string;
        for (const next of winterNeighbors(current)) {
            if (seen.has(next)) continue;
            if (!isSeaZone(next)) {
                const state = G.spaces[next];
                if (state === undefined || !friendlyControlled(G, p, next) || state.unrest) continue;
            }
            seen.add(next);
            if (next === to) return true;
            queue.push(next);
        }
    }
    return false;
};

/** Distance from a sea zone to a port, counted in sea-zone hops. */
const winterNavalDistance = (from: SeaZoneID, port: string): number | undefined => {
    const seen = new Set<SeaZoneID>([from]);
    const queue: {zone: SeaZoneID; distance: number}[] = [{zone: from, distance: 0}];
    while (queue.length > 0) {
        const current = queue.shift() as {zone: SeaZoneID; distance: number};
        if (zonePorts(current.zone).includes(port)) return current.distance + 1;
        for (const next of SEA_ZONE_BY_ID[current.zone].adjacent) {
            if (seen.has(next)) continue;
            seen.add(next);
            queue.push({zone: next, distance: current.distance + 1});
        }
    }
    return undefined;
};

const winterPortRank = (G: VQGame, major: Controller, port: string): number =>
    isPower(major) && capitalSpacesFor(G, major).includes(port) ? 0 : 1;

/**
 * Home capitals (and, for a controlled minor's units, that minor's home keys)
 * that can receive a land stack.  Rule 20.4 exception 3 / 23.6: Huguenot
 * units return to the Huguenot capital and Dutch units to the Dutch capital,
 * determined by each counter's origin rather than the current space.
 */
const winterHomeCapitals = (
    G: VQGame, p: Power, controller: Controller = p, origin?: ProtestantOrigin,
): string[] => {
    const controlled = capitalSpacesFor(G, p).filter((id) => G.spaces[id]?.control === p);
    const capitals = p === "protestant" && origin !== undefined
        ? (() => {
            const wanted = origin === "dutch"
                ? (G.dutchCapital ?? "amsterdam")
                : (G.protestantCapital ?? "laRochelle");
            return controlled.includes(wanted) ? [wanted] : [];
        })()
        : controlled;
    if (isPower(controller)) return capitals;
    const minorKeys = SPACES.filter((def) => def.kind === "key" &&
        spaceHomes(def).includes(controller) &&
        friendlyControlled(G, p, def.id) &&
        G.spaces[def.id]?.control !== "independent").map((def) => def.id);
    return [...new Set([...capitals, ...minorKeys])];
};

const winterIsCapital = (
    G: VQGame, p: Power, id: string, controller: Controller = p, origin?: ProtestantOrigin,
): boolean => winterHomeCapitals(G, p, controller, origin).includes(id);

/** Lose half of a moving stack, rounded up.  Returns the units removed. */
const winterAttrition = (units: LandStack): LandStack => {
    const losses = Math.ceil(landCount(units) / 2);
    let left = losses;
    const removed = emptyLand();
    const counts = emptyLand();
    for (const kind of ["merc", "cav", "regular"] as const) {
        const n = Math.min(left, units[kind]);
        counts[kind] = n;
        left -= n;
        if (left === 0) break;
    }
    const provenance = units.sources !== undefined
        ? removeLandSourceCounts(units, undefined, undefined, counts)
        : [];
    for (const kind of ["merc", "cav", "regular"] as const) {
        units[kind] -= counts[kind];
        removed[kind] = counts[kind];
    }
    if (provenance.length > 0) removed.sources = provenance;
    return removed;
};

/** Next id for a winter return record; ids tie loss records to their return. */
export const nextWinterChoiceId = (G: VQGame): number => {
    const id = (G.winterChoiceSeq ?? 0) + 1;
    G.winterChoiceSeq = id;
    return id;
};

/**
 * Record a winter attrition loss so its owner may pick the units lost during
 * the Card Draw phase.  The automatic losses are already applied; a skipped
 * choice therefore keeps the automatic composition.  `confirmOnly` marks a
 * removal that is already final (the Morisco regulars leaving play with card
 * #28), so the owner may only confirm it during Card Draw.  `returnId` ties the
 * loss to the return move that produced it, so re-deciding that return can
 * discard a now-stale loss.
 */
const recordWinterLossChoice = (
    G: VQGame, p: Power, space: string, removed: LandStack,
    options: {confirmOnly?: boolean; returnId?: number; controller?: Controller; origin?: ProtestantOrigin} = {},
): void => {
    const amount = landCount(removed);
    if (amount === 0 || G.spaces[space] === undefined) return;
    const entry: WinterLossChoice = {power: p, space, amount, removed: {...removed}};
    if (options.controller !== undefined && options.controller !== p) entry.controller = options.controller;
    if (options.origin !== undefined) entry.origin = options.origin;
    if (options.confirmOnly) entry.confirmOnly = true;
    if (options.returnId !== undefined) entry.returnId = options.returnId;
    G.winterLossChoices = [...(G.winterLossChoices ?? []), entry];
};

/**
 * Safe fallback for a pending winter loss choice.  The automatic losses are
 * already on the board, so dropping the records keeps that composition.  With
 * no power given every pending choice is dropped (used when the Card Draw
 * phase ends or the next phase begins).
 */
export const autoResolveWinterLossChoices = (G: VQGame, p?: Power): void => {
    const pending = G.winterLossChoices;
    if (pending === undefined) return;
    const remaining = p === undefined ? [] : pending.filter((entry) => entry.power !== p);
    if (p !== undefined && remaining.length !== pending.length) {
        pushLog(G, `${powerLabel(p)} keeps the automatic winter loss composition.`);
    }
    if (remaining.length === 0) delete G.winterLossChoices;
    else G.winterLossChoices = remaining;
};

/**
 * Record a no-port naval elimination so its owner may confirm the lost ship
 * types during the Card Draw phase. Rule 20.4 removes the whole squadron, so
 * the automatic elimination is already applied and the record cannot save any
 * ship; a skipped choice keeps that automatic composition.
 */
const recordWinterNavalLossChoice = (
    G: VQGame, p: Power, zone: string, removed: NavalStack, controller?: Controller,
): void => {
    const amount = navalCount(removed);
    if (amount === 0 || G.seaZones[zone as SeaZoneID] === undefined) return;
    const entry: WinterNavalLossChoice = {power: p, zone, amount, removed};
    if (controller !== undefined && controller !== p) entry.controller = controller;
    G.winterNavalLossChoices = [...(G.winterNavalLossChoices ?? []), entry];
};

/**
 * Safe fallback for a pending winter naval loss choice.  The automatic
 * elimination is already on the board, so dropping the records keeps the
 * automatic ship-type composition.  With no power given every pending naval
 * choice is dropped (used when Card Draw ends or the next phase begins).
 */
export const autoResolveWinterNavalLossChoices = (G: VQGame, p?: Power): void => {
    const pending = G.winterNavalLossChoices;
    if (pending === undefined) return;
    const remaining = p === undefined ? [] : pending.filter((entry) => entry.power !== p);
    if (p !== undefined && remaining.length !== pending.length) {
        pushLog(G, `${powerLabel(p)} keeps the automatic winter naval loss composition.`);
    }
    if (remaining.length === 0) delete G.winterNavalLossChoices;
    else G.winterNavalLossChoices = remaining;
};

const winterAddUnits = (G: VQGame, space: string, controller: Controller, units: LandStack): void => {
    if (landCount(units) === 0) return;
    const target = ensureLand(G, space, controller);
    addLandStackCounts(target, units, {controller, targetLocation: space});
};

const winterArmyLeaders = (G: VQGame, space: string, p: Controller): string[] =>
    G.spaces[space].leaders.filter((id) =>
        LEADER_BY_ID[id]?.power === p && leaderIsArmy(id));

/** A displaced leader returns to a controlled capital, or waits in the pool. */
const winterLeadersHome = (G: VQGame, from: string, p: Power, leaders: string[]): void => {
    if (leaders.length === 0) return;
    const capital = CAPITAL_SPACES[p].find((id) => G.spaces[id]?.control === p);
    let moving = leaders;
    // Rule 20.10: if winter return would force Guise out of the French
    // religious struggle area, he is eliminated instead.
    if (p === "france" && moving.includes("guise") &&
        (capital === undefined || !inFrenchReligiousArea(capital))) {
        G.spaces[from].leaders = G.spaces[from].leaders.filter((id) => id !== "guise");
        delete G.leaders.guise;
        moving = moving.filter((id) => id !== "guise");
        pushLog(G, "The Duke of Guise cannot leave the French religious struggle area and is eliminated.");
    }
    if (moving.length === 0) return;
    moveLeaders(G, from, capital ?? "pool", moving);
    pushLog(G, `${powerLabel(p)} returns ${moving.length} leader(s) home for the winter.`);
};

export const encodeWinterNavalAllocation = (allocation: Record<string, Partial<Record<NavalKind, number>>>): string =>
    Object.keys(allocation)
        .filter((port) => WINTER_NAVAL_KINDS.some((kind) => (allocation[port]?.[kind] ?? 0) > 0))
        .sort()
        .map((port) => `${port}=${WINTER_NAVAL_KINDS
            .filter((kind) => (allocation[port]?.[kind] ?? 0) > 0)
            .map((kind) => `${kind}:${allocation[port]?.[kind]}`).join(",")}`)
        .join(";");

/** Parse the review-panel encoding produced by {@link encodeWinterNavalAllocation}. */
export const parseWinterNavalAllocation = (value: string): WinterNavalAllocation | undefined => {
    if (typeof value !== "string" || value.length === 0) return undefined;
    const result: WinterNavalAllocation = {};
    for (const part of value.split(";")) {
        if (part.length === 0) return undefined;
        const eq = part.indexOf("=");
        if (eq <= 0 || eq === part.length - 1) return undefined;
        const port = part.slice(0, eq);
        if (Object.prototype.hasOwnProperty.call(result, port)) return undefined;
        const counts: Partial<Record<NavalKind, number>> = {};
        for (const token of part.slice(eq + 1).split(",")) {
            const colon = token.indexOf(":");
            if (colon <= 0 || colon === token.length - 1) return undefined;
            const kind = token.slice(0, colon) as NavalKind;
            const raw = token.slice(colon + 1);
            if (!WINTER_NAVAL_KINDS.includes(kind) || counts[kind] !== undefined || !/^\d+$/.test(raw)) return undefined;
            const count = Number(raw);
            if (!Number.isInteger(count) || count <= 0) return undefined;
            counts[kind] = count;
        }
        result[port] = counts;
    }
    return Object.keys(result).length > 0 ? result : undefined;
};

export const navalReturnAllocation = (record: WinterNavalReturnChoice): Record<string, NavalStack> => {
    if (record.allocation !== undefined) return record.allocation;
    return {[record.auto]: copyNaval(record.units)};
};

const allocationTotal = (stack: Partial<NavalStack> | undefined): number =>
    (stack?.galley ?? 0) + (stack?.galleon ?? 0) + (stack?.racebuilt ?? 0) + (stack?.corsair ?? 0);

/**
 * Validate a proposed port distribution against the original squadron and
 * rebuild it with the original provenance divided among the ports.
 */
const buildNavalReturnAllocation = (
    record: WinterNavalReturnChoice, counts: WinterNavalAllocation,
): Record<string, NavalStack> | undefined => {
    if (counts === null || typeof counts !== "object" || Array.isArray(counts)) return undefined;
    const ports = Object.keys(counts);
    if (ports.length === 0 || ports.some((port) => !record.options.includes(port))) return undefined;
    const wanted: Record<NavalKind, number> = {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
    for (const port of ports) {
        const entry = counts[port];
        if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return undefined;
        for (const kind of WINTER_NAVAL_KINDS) {
            const value = entry[kind] ?? 0;
            if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return undefined;
            wanted[kind] += value;
        }
    }
    if (WINTER_NAVAL_KINDS.some((kind) => wanted[kind] !== record.units[kind])) return undefined;
    const pool = (record.provenance ?? navalSourcesOfStack(record.zone, record.controller, record.units))
        .map((source) => ({...source}));
    for (const kind of WINTER_NAVAL_KINDS) {
        if (pool.reduce((sum, source) => sum + source[kind], 0) !== record.units[kind]) return undefined;
    }
    const allocation: Record<string, NavalStack> = {};
    for (const port of record.options.filter((id) => ports.includes(id))) {
        const entry = counts[port];
        if (entry === undefined || allocationTotal(entry) === 0) continue;
        const remaining: Record<NavalKind, number> = {
            galley: entry.galley ?? 0, galleon: entry.galleon ?? 0,
            racebuilt: entry.racebuilt ?? 0, corsair: entry.corsair ?? 0,
        };
        const sources: NavalSource[] = [];
        for (const source of pool) {
            const chunk = emptyNavalSource(source.owner, source.origin);
            for (const kind of WINTER_NAVAL_KINDS) {
                const take = Math.min(remaining[kind], source[kind]);
                if (take <= 0) continue;
                source[kind] -= take;
                remaining[kind] -= take;
                chunk[kind] += take;
            }
            mergeNavalSourceInto(sources, chunk);
        }
        if (WINTER_NAVAL_KINDS.some((kind) => remaining[kind] !== 0)) return undefined;
        const stack = emptyNaval();
        for (const kind of WINTER_NAVAL_KINDS) stack[kind] = entry[kind] ?? 0;
        if (sources.length > 0 && !(sources.length === 1 &&
            sources[0].owner === record.controller && sources[0].origin === undefined)) {
            stack.sources = sources;
        }
        allocation[port] = stack;
    }
    return Object.keys(allocation).length > 0 ? allocation : undefined;
};

const addNavalAllocationToPort = (
    G: VQGame, port: string, controller: Controller, allocation: NavalStack,
): void => {
    if (allocation.sources !== undefined) {
        for (const source of allocation.sources) {
            for (const kind of WINTER_NAVAL_KINDS) {
                if (source[kind] > 0) addNavalUnitsWithSource(G, port, controller, kind, source[kind], source.owner, source.origin);
            }
        }
        return;
    }
    for (const kind of WINTER_NAVAL_KINDS) {
        if (allocation[kind] > 0) addNavalUnitsWithSource(G, port, controller, kind, allocation[kind], controller);
    }
};

const removeNavalAllocationFromPort = (
    G: VQGame, port: string, controller: Controller, allocation: NavalStack,
): boolean => {
    const state = G.spaces[port];
    const stack = state?.naval[controller];
    if (stack === undefined || WINTER_NAVAL_KINDS.some((kind) => stack[kind] < allocation[kind])) return false;
    if (allocation.sources !== undefined && stack.sources !== undefined) {
        for (const source of allocation.sources) {
            const target = stack.sources.find((entry) => entry.owner === source.owner && entry.origin === source.origin);
            if (target === undefined || WINTER_NAVAL_KINDS.some((kind) => target[kind] < source[kind])) return false;
        }
        for (const source of allocation.sources) {
            const target = stack.sources.find((entry) => entry.owner === source.owner && entry.origin === source.origin)!;
            for (const kind of WINTER_NAVAL_KINDS) {
                target[kind] -= source[kind];
                stack[kind] -= source[kind];
            }
        }
        writeNavalSources(stack, controller, stack.sources);
    } else if (allocation.sources !== undefined) {
        for (const kind of WINTER_NAVAL_KINDS) stack[kind] -= allocation[kind];
    } else {
        for (const kind of WINTER_NAVAL_KINDS) {
            if (allocation[kind] > 0) takeNavalUnitsFromStack(G, port, controller, kind, allocation[kind]);
        }
    }
    cleanupNaval(G, port, controller);
    return true;
};

const reparkReturningNavalLeaders = (
    G: VQGame, record: WinterNavalReturnChoice, allocation: Record<string, NavalStack>,
): void => {
    const populated = record.options.filter((port) => allocationTotal(allocation[port]) > 0);
    if (populated.length === 0) return;
    for (const id of record.leaders) {
        const state = G.leaders[id];
        if (state === undefined || populated.includes(state.location)) continue;
        const destination = populated[0];
        if (G.spaces[state.location] !== undefined || G.seaZones[state.location as SeaZoneID] !== undefined) {
            moveLeaders(G, state.location, destination, [id]);
        } else {
            G.leaders[id] = {...state, location: destination};
            if (!G.spaces[destination].leaders.includes(id)) G.spaces[destination].leaders.push(id);
        }
    }
};

const winterReturnNaval = (G: VQGame): void => {
    // A stale Don John record from an abandoned earlier phase is superseded by
    // this Winter's fleet movement.
    delete G.pendingDonJohnReturn;
    for (const zoneDef of SEA_ZONES) {
        const zone = G.seaZones[zoneDef.id];
        const controllers = (Object.keys(zone.naval) as Controller[])
            .filter((c) => navalCount(zone.naval[c]) > 0);
        const destinations: Partial<Record<Controller, string>> = {};
        for (const c of controllers) {
            const stack = zone.naval[c] as NavalStack;
            if (!isPower(c) && minorAlly(G, c as MinorPower) === undefined) continue;
            const major: Power = isPower(c) ? c : minorAlly(G, c as MinorPower)!;
            // Rule 20.4: "Squadrons of a controlled minor power have the option
            // to go to the nearest home port of that minor power instead as long
            // as it is also under control of their major power ally."
            const majorPorts = SPACES
                .filter((def) => G.spaces[def.id].control === major && isPort(def.id) && !isInlandPort(def.id))
                .map((def) => def.id);
            const minorHomePorts = isPower(c) ? [] : SPACES
                .filter((def) => spaceHomes(def).includes(c) && isPort(def.id) && !isInlandPort(def.id) &&
                    G.spaces[def.id].control === major)
                .map((def) => def.id);
            const nearestPorts = (ports: string[]): string[] => {
                const ranked: {port: string; distance: number}[] = [];
                for (const port of [...new Set(ports)]) {
                    const distance = winterNavalDistance(zoneDef.id, port);
                    if (distance !== undefined) ranked.push({port, distance});
                }
                if (ranked.length === 0) return [];
                const nearest = Math.min(...ranked.map((entry) => entry.distance));
                return ranked
                    .filter((entry) => entry.distance === nearest)
                    .sort((a, b) =>
                        winterPortRank(G, major, a.port) - winterPortRank(G, major, b.port) ||
                        a.port.localeCompare(b.port))
                    .map((entry) => entry.port);
            };
            const majorNearest = nearestPorts(majorPorts);
            const minorNearest = nearestPorts(minorHomePorts);
            const candidates = [...new Set([...majorNearest, ...minorNearest])];
            const bestPort = majorNearest[0] ?? minorNearest[0];
            if (bestPort === undefined) {
                const removed = copyNaval(stack);
                pushLog(G, `${controllerLabel(c)} fleet in ${zoneDef.name} has no port to return to and is eliminated.`);
                const owner = isPower(c) ? c : minorAlly(G, c as MinorPower);
                delete zone.naval[c];
                // The whole squadron is gone (20.4). The owner still confirms
                // its ship-type composition during Card Draw; a skipped choice
                // keeps this automatic result.
                if (owner !== undefined) recordWinterNavalLossChoice(G, owner, zoneDef.id, removed, c);
                continue;
            }
            const provenance = navalSourcesOfStack(zoneDef.id, c, stack).map((source) => ({...source}));
            const units = copyNaval(stack);
            delete zone.naval[c];
            for (const source of provenance) {
                for (const kind of ["galley", "galleon", "racebuilt", "corsair"] as const) {
                    if (source[kind] > 0) addNavalUnitsWithSource(G, bestPort, c, kind, source[kind], source.owner, source.origin);
                }
            }
            destinations[c] = bestPort;
            pushLog(G, `${controllerLabel(c)} fleet returns from ${zoneDef.name} to ${SPACE_BY_ID[bestPort].name}.`);
            const owner = isPower(c) ? c : minorAlly(G, c as MinorPower);
            if (owner !== undefined && candidates.length > 1) {
                // The owner may still pick another equidistant port, or split
                // the squadron between them, during Card Draw.
                const followers = zone.leaders.filter((id) => {
                    const def = LEADER_BY_ID[id];
                    return isNavalKind(def) && def.power === owner;
                });
                const base: WinterNavalReturnChoice = {
                    id: nextWinterChoiceId(G),
                    power: owner,
                    controller: c,
                    zone: zoneDef.id,
                    options: candidates,
                    units,
                    auto: bestPort,
                    leaders: followers,
                    provenance,
                };
                const allocation = buildNavalReturnAllocation(base, {
                    [bestPort]: {galley: units.galley, galleon: units.galleon, racebuilt: units.racebuilt, corsair: units.corsair},
                });
                G.winterNavalReturnChoices = [...(G.winterNavalReturnChoices ?? []), {
                    ...base,
                    ...(allocation !== undefined ? {allocation} : {}),
                }];
            }
        }
        // A naval leader must return to a port with one of the units that
        // started the phase in this sea zone (rule 20.4).  This includes a
        // controlled minor's squadron treated as the major's own units.
        for (const id of [...zone.leaders]) {
            const def = LEADER_BY_ID[id];
            if (def === undefined || !isNavalKind(def)) continue;
            const leaderPorts = controllers
                .filter((c) => (isPower(c) ? c : minorAlly(G, c as MinorPower)) === def.power && destinations[c] !== undefined)
                .map((c) => destinations[c]!)
                .sort((a, b) => winterPortRank(G, def.power, a) - winterPortRank(G, def.power, b) || a.localeCompare(b));
            const port = leaderPorts[0];
            if (id === "donJohn") {
                // Rule 20.4: Don John "also has the option to switch into an
                // Army Leader and return to either Spanish capital."  This
                // option exists even if his fleet has no port and is destroyed.
                const capitals = [...CAPITAL_SPACES.spain];
                if (capitals.length > 0) {
                    G.pendingDonJohnReturn = {zone: zoneDef.id, ...(port !== undefined ? {port} : {}), capitals};
                }
            }
            if (port !== undefined) {
                moveLeaders(G, zoneDef.id, port, [id]);
                pushLog(G, `${def.name} returns to ${SPACE_BY_ID[port].name} with the fleet.`);
                continue;
            }
            // No friendly port survived for the fleet: the leader is stranded
            // with a destroyed fleet and returns on the next turn's Turn Track
            // (8.1 / 16.2 step 10), not to a capital immediately.
            moveLeaders(G, zoneDef.id, "pool", [id]);
            G.leaders[id].returnTurn = G.year + 1;
            pushLog(G, `${def.name} is placed on the Turn Track after his fleet is destroyed.`);
        }
    }
    if (G.armada !== undefined && isSeaZone(G.armada.location)) {
        const ports = SPACES.filter((def) => G.spaces[def.id].control === "spain" && isPort(def.id) && !isInlandPort(def.id))
            .map((def) => def.id)
            .map((port) => ({port, distance: winterNavalDistance(G.armada!.location as SeaZoneID, port)}))
            .filter((entry): entry is {port: string; distance: number} => entry.distance !== undefined)
            .sort((a, b) => a.distance - b.distance || a.port.localeCompare(b.port));
        if (ports.length === 0) {
            eliminateArmada(G);
            pushLog(G, "The Armada has no port to return to and is eliminated.");
        } else {
            G.armada.location = ports[0].port;
            pushLog(G, `The Armada returns to ${SPACE_BY_ID[ports[0].port].name}.`);
        }
    }
};

const WINTER_LAND_KINDS = ["regular", "merc", "cav"] as const;
const WINTER_NAVAL_KINDS = ["galley", "galleon", "racebuilt", "corsair"] as const;

/** Snapshot of a land stack, safe to keep after the board changes. */
const copyLand = (stack: LandStack): LandStack =>
    ({regular: stack.regular, merc: stack.merc, cav: stack.cav,
        ...(stack.walloon !== undefined ? {walloon: stack.walloon} : {}),
        ...(stack.sources !== undefined ? {sources: stack.sources.map((source) => ({...source}))} : {})});

/** Snapshot of a naval stack, safe to keep after the board changes. */
const copyNaval = (stack: NavalStack): NavalStack =>
    ({galley: stack.galley, galleon: stack.galleon, racebuilt: stack.racebuilt, corsair: stack.corsair,
        ...(stack.sources !== undefined ? {sources: stack.sources.map((source) => ({...source}))} : {})});

/**
 * Take `count` units from `stack` in the printed order (mercenaries, then
 * cavalry, then regulars), removing them from `stack`.
 */
const winterTakeFrom = (stack: LandStack, count: number): LandStack => {
    const taken = emptyLand();
    let left = count;
    const counts = emptyLand();
    for (const kind of ["merc", "cav", "regular"] as const) {
        const n = Math.min(left, stack[kind]);
        counts[kind] = n;
        left -= n;
        if (left === 0) break;
    }
    const provenance = stack.sources !== undefined
        ? removeLandSourceCounts(stack, undefined, undefined, counts)
        : [];
    for (const kind of ["merc", "cav", "regular"] as const) {
        stack[kind] -= counts[kind];
        taken[kind] = counts[kind];
    }
    if (provenance.length > 0) taken.sources = provenance;
    return taken;
};

/**
 * Rule 20.10: the Duke of Guise may not leave the French religious struggle
 * area; a winter move that would force him out eliminates him instead of
 * moving him.  Returns the leaders that still move.
 */
const winterEliminateGuise = (
    G: VQGame, from: string, p: Controller, leaders: string[], destination: string,
): string[] => {
    if (p !== "france" || !leaders.includes("guise") || inFrenchReligiousArea(destination)) {
        return leaders;
    }
    G.spaces[from].leaders = G.spaces[from].leaders.filter((id) => id !== "guise");
    delete G.leaders.guise;
    pushLog(G, "The Duke of Guise cannot leave the French religious struggle area and is eliminated.");
    return leaders.filter((id) => id !== "guise");
};

/** A land move the Winter Phase applied, kept for its log line and its record. */
interface WinterLandMove {
    /** Units that arrived (attrition already applied). */
    settled: LandStack;
    /** Units lost to winter attrition on the way. */
    lost: LandStack;
    /** Id of the return record created for this move, when the owner has one. */
    id?: number;
    /** Leaders eliminated by rule 20.10 on this move (Guise). */
    eliminated?: string[];
}

/**
 * Apply one land move that has already been decided: take `move` off the
 * current origin stack, apply attrition when the path is not clean, place the
 * survivors, move the leaders and record both the resulting loss and the
 * owner's chance to change the destination or the composition.
 */
const applyWinterLandMove = (
    G: VQGame, p: Power, controller: Controller, from: string, to: string, before: LandStack, move: LandStack,
    leaders: string[], options: string[], origin?: ProtestantOrigin,
): WinterLandMove => {
    const remaining = copyLand(G.spaces[from].land[controller] ?? emptyLand());
    for (const kind of WINTER_LAND_KINDS) remaining[kind] -= move[kind];
    const vacated = landCount(remaining) === 0;
    if (!vacated) G.spaces[from].land[controller] = remaining;
    else delete G.spaces[from].land[controller];
    const settled = copyLand(move);
    const lost = winterCleanPath(G, p, from, to) ? emptyLand() : winterAttrition(settled);
    if (landCount(settled) > 0) winterAddUnits(G, to, controller, settled);
    // Rule 20.4 step 3: an army leader in a space that is vacated must
    // accompany the units leaving or return to the capital.  A space that
    // keeps units (an overstacked fortress) keeps its leaders.
    let eliminated: string[] = [];
    if (vacated) {
        const moving = winterEliminateGuise(G, from, controller, leaders, to);
        eliminated = leaders.filter((id) => !moving.includes(id));
        if (moving.length > 0) moveLeaders(G, from, to, moving);
    }
    const id = recordWinterLandReturn(G, p, controller, from, to, before, move, lost, options,
        vacated ? leaders : [], origin, false, eliminated);
    if (landCount(lost) > 0 && landCount(settled) > 0) {
        recordWinterLossChoice(G, p, to, lost, {returnId: id, controller, origin});
    }
    return {settled, lost, id, ...(eliminated.length > 0 ? {eliminated} : {})};
};

/**
 * Undo the automatic placement of a `WinterReturnChoice`: give the units that
 * left back to the origin and take the survivors back off the destination.
 * Units added afterwards (capital replacements, another stack's return) are
 * untouched because only this move's own units are moved back.
 */
const undoWinterLandReturn = (G: VQGame, record: WinterReturnChoice): void => {
    const controller = record.controller ?? record.power;
    const origin = ensureLand(G, record.from, controller);
    const movedProvenance = record.autoMoved.sources !== undefined
        ? record.autoMoved.sources.map((source) => ({...source}))
        : undefined;
    if (movedProvenance !== undefined) addLandSourceCounts(origin, controller, record.from, movedProvenance);
    for (const kind of WINTER_LAND_KINDS) {
        const arrived = record.autoMoved[kind] - record.autoLost[kind];
        if (arrived > 0) takeLandUnitsFromStack(G, record.autoTo, controller, kind, arrived);
        origin[kind] += record.autoMoved[kind];
    }
    cleanupLand(G, record.autoTo, controller);
    // Rule 20.10: an automatic move outside the French religious struggle
    // area eliminated Guise; revisiting the record with an inside destination
    // must bring him back to the origin so the new move can carry him.
    for (const id of record.autoEliminated ?? []) {
        if (G.leaders[id] !== undefined || LEADER_BY_ID[id] === undefined) continue;
        const space = G.spaces[record.from];
        if (space === undefined) continue;
        if (!space.leaders.includes(id)) space.leaders.push(id);
        G.leaders[id] = {id, location: record.from};
    }
    if (record.leaders.length > 0) {
        const back = record.leaders.filter((id) => G.leaders[id]?.location === record.autoTo);
        if (back.length > 0) moveLeaders(G, record.autoTo, record.from, back);
    }
    if (G.winterLossChoices !== undefined) {
        const kept = G.winterLossChoices.filter((entry) => entry.returnId !== record.id);
        if (kept.length === 0) delete G.winterLossChoices;
        else G.winterLossChoices = kept;
    }
    G.winterReturnChoices = (G.winterReturnChoices ?? []).filter((entry) => entry !== record);
    if (G.winterReturnChoices.length === 0) delete G.winterReturnChoices;
};

/**
 * Destinations a winter land return may still use.  Rule 20.4 caps a
 * non-capital at 4 units, and several returns can target the same fortress, so
 * the snapshot taken during Winter may be stale — the board and the self-play
 * harness both re-check it.
 */
export const legalWinterLandReturnOptions = (G: VQGame, p: Power, record: WinterReturnChoice): string[] =>
    record.options.filter((to) => to === record.from
        // Staying put is only possible when no units must leave.  A fortress
        // that must shed units can still keep four, and that is represented by
        // its own automatic destination, not by the origin.
        ? record.minMove === 0
        : winterIsCapital(G, p, to, record.controller ?? record.power, record.origin) ||
            landCount(G.spaces[to]?.land[record.controller ?? record.power]) - ownContribution(record, to) + record.minMove <= 4);

/** Units this very return already placed in `to`, so room can be judged. */
const ownContribution = (record: WinterReturnChoice, to: string): number =>
    to === record.autoTo ? landCount(record.autoMoved) : 0;

/**
 * Land compositions this return may send to `to`.  A fortress sends between
 * its excess and its whole stack; a stack outside winter quarters sends
 * everything.  `[{0,0,0}]` (stay put) is only offered for the origin.
 */
export const legalWinterLandReturnUnits = (
    G: VQGame, p: Power, record: WinterReturnChoice, to: string,
): LandStack[] => {
    // Staying put moves nothing, and is only offered when no units are forced
    // out of the origin.
    if (to === record.from) return record.minMove > 0 ? [] : [emptyLand()];
    // A stack that must leave winter quarters sends everything; an overstacked
    // fortress may shed as little as its excess and as much as the whole stack.
    const controller = record.controller ?? record.power;
    const room = winterIsCapital(G, p, to, controller, record.origin)
        ? landCount(record.before)
        : 4 - (landCount(G.spaces[to]?.land[controller]) - ownContribution(record, to));
    const out: LandStack[] = [];
    for (let merc = 0; merc <= record.before.merc; merc += 1) {
        for (let cav = 0; cav <= record.before.cav; cav += 1) {
            for (let regular = 0; regular <= record.before.regular; regular += 1) {
                const total = regular + merc + cav;
                if (total < Math.max(record.minMove, 1) || total > room) continue;
                out.push({regular, merc, cav});
            }
        }
    }
    return out;
};

/**
 * Apply the owner's decision for a winter land return.  The automatic move is
 * undone, then the chosen units are sent to the chosen destination (attrition
 * applies again for the new path).  Returns false when the arguments are not
 * legal for this record, leaving the board untouched.  `move` is optional; an
 * omitted `move` keeps the automatic composition for an overstacked fortress
 * and sends everything that must leave otherwise.
 */
export const applyWinterLandReturnChoice = (
    G: VQGame, p: Power, id: number, to: string, move?: LandStack,
): boolean => {
    const record = (G.winterReturnChoices ?? []).find((entry) => entry.id === id && entry.power === p);
    if (record === undefined || !record.options.includes(to)) return false;
    const legalUnits = legalWinterLandReturnUnits(G, p, record, to);
    // Staying put moves nothing; otherwise an overstacked fortress sends at
    // least its excess and a stack outside winter quarters sends everything.
    const wanted = move ?? (to === record.from
        ? emptyLand()
        : record.minMove === 0
            ? copyLand(record.before)
            : winterTakeFrom({...record.before}, record.minMove));
    if (!legalUnits.some((candidate) => candidate.regular === wanted.regular &&
        candidate.merc === wanted.merc && candidate.cav === wanted.cav)) return false;
    const moving = copyLand(wanted);
    undoWinterLandReturn(G, record);
    if (to === record.from) {
        // The owner keeps the units where they are; the undo already put the
        // whole stack back at the origin.
        pushLog(G, `${powerLabel(p)} keeps ${landCount(record.before)} unit(s) in ${SPACE_BY_ID[record.from].name} for the winter.`);
        return true;
    }
    const controller = record.controller ?? record.power;
    const waiting = winterArmyLeaders(G, record.from, controller);
    const carried = record.leaders.filter((leader) => waiting.includes(leader));
    const {settled, lost} = applyWinterLandMove(G, p, controller, record.from, to, record.before, moving,
        carried, record.options, record.origin);
    const arrives = landCount(settled);
    pushLog(G, `${controller === record.power ? powerLabel(record.power) : controllerLabel(controller)} moves ${arrives} unit(s) from ${SPACE_BY_ID[record.from].name} to ${SPACE_BY_ID[to].name} for the winter${landCount(lost) > 0 ? ` (${landCount(lost)} lost to winter attrition)` : ""}.`);
    return true;
};

/**
 * Apply the owner's decision for a winter naval return (rule 20.4).  A port
 * string moves the whole squadron there; an allocation splits it between any
 * equidistant ports.  The record stays until Card Draw ends so the owner may
 * revise the distribution, matching winter land returns.  Returns false when
 * the choice is not legal, leaving the board untouched.
 */
export const applyWinterNavalReturnChoice = (
    G: VQGame, p: Power, id: number, choice: string | WinterNavalAllocation,
): boolean => {
    const record = (G.winterNavalReturnChoices ?? []).find((entry) => entry.id === id && entry.power === p);
    if (record === undefined) return false;
    let counts: WinterNavalAllocation;
    if (typeof choice === "string") {
        if (choice.includes("=")) {
            const parsed = parseWinterNavalAllocation(choice);
            if (parsed === undefined) return false;
            counts = parsed;
        } else {
            if (!record.options.includes(choice)) return false;
            counts = {[choice]: {galley: record.units.galley, galleon: record.units.galleon,
                racebuilt: record.units.racebuilt, corsair: record.units.corsair}};
        }
    } else if (choice !== null && typeof choice === "object" && !Array.isArray(choice)) {
        counts = choice;
    } else {
        return false;
    }
    const next = buildNavalReturnAllocation(record, counts);
    if (next === undefined) return false;
    const current = navalReturnAllocation(record);
    if (encodeWinterNavalAllocation(current) === encodeWinterNavalAllocation(next)) return true;
    for (const [port, stack] of Object.entries(current)) {
        if (navalCount(stack) > 0 && !removeNavalAllocationFromPort(G, port, record.controller, stack)) return false;
    }
    for (const [port, stack] of Object.entries(next)) addNavalAllocationToPort(G, port, record.controller, stack);
    record.allocation = next;
    reparkReturningNavalLeaders(G, record, next);
    const ports = record.options.filter((port) => allocationTotal(next[port]) > 0);
    if (ports.length === 1) {
        pushLog(G, `${controllerLabel(record.controller)} fleet moves from ${SPACE_BY_ID[record.auto].name} to ${SPACE_BY_ID[ports[0]].name} for the winter.`);
    } else {
        pushLog(G, `${controllerLabel(record.controller)} fleet splits between ${ports.map((port) => SPACE_BY_ID[port].name).join(", ")} for the winter.`);
    }
    return true;
};

/**
 * Rule 20.4: Don John may switch to an Army Leader and return to either
 * Spanish capital instead of wintering with his fleet (or on the Turn Track
 * when no port survives).
 */
export const applyDonJohnReturn = (G: VQGame, capital: string): boolean => {
    const pending = G.pendingDonJohnReturn;
    const state = G.leaders.donJohn;
    if (pending === undefined || !pending.capitals.includes(capital) || state === undefined) return false;
    for (const location of [state.location, pending.port]) {
        if (location === undefined) continue;
        const space = G.spaces[location];
        if (space !== undefined) space.leaders = space.leaders.filter((id) => id !== "donJohn");
        const zone = G.seaZones[location as keyof VQGame["seaZones"]];
        if (zone !== undefined) zone.leaders = zone.leaders.filter((id) => id !== "donJohn");
    }
    const next = {...state, location: capital};
    delete next.returnTurn;
    delete next.capturedBy;
    G.leaders.donJohn = next;
    if (!G.spaces[capital].leaders.includes("donJohn")) G.spaces[capital].leaders.push("donJohn");
    delete G.pendingDonJohnReturn;
    return true;
};

/**
 * Safe fallback for a pending winter return: the automatic placement is
 * already on the board, so dropping the records keeps it.  With no power given
 * every pending return is dropped (used when Card Draw ends).
 */
export const autoResolveWinterReturnChoices = (G: VQGame, p?: Power): void => {
    const land = G.winterReturnChoices;
    if (land !== undefined) {
        const remaining = p === undefined ? [] : land.filter((entry) => entry.power !== p);
        if (p !== undefined && remaining.length !== land.length) {
            pushLog(G, `${powerLabel(p)} keeps the automatic winter return moves.`);
        }
        if (remaining.length === 0) delete G.winterReturnChoices;
        else G.winterReturnChoices = remaining;
    }
    const naval = G.winterNavalReturnChoices;
    if (naval !== undefined) {
        const remaining = p === undefined ? [] : naval.filter((entry) => entry.power !== p);
        if (p !== undefined && remaining.length !== naval.length) {
            pushLog(G, `${powerLabel(p)} keeps the automatic winter ports.`);
        }
        if (remaining.length === 0) delete G.winterNavalReturnChoices;
        else G.winterNavalReturnChoices = remaining;
    }
    // Rule 20.4: Don John keeps his automatic winter berth (his fleet's port,
    // or the Turn Track when the fleet was destroyed) when the choice is
    // skipped, so the record is simply dropped.
    if (G.pendingDonJohnReturn !== undefined && (p === undefined || p === "spain")) {
        if (p !== undefined) {
            pushLog(G, G.pendingDonJohnReturn.port !== undefined
                ? "Spain keeps Don John with his fleet for the winter."
                : "Spain keeps Don John on the Turn Track after his fleet is destroyed.");
        }
        delete G.pendingDonJohnReturn;
    }
};

/**
 * Record a land return the owner may still revise.  `before` is the origin
 * stack, `move` the units that left it and `lost` their attrition.  The
 * record is dropped when the owner has no real choice: a single destination
 * and no composition decision.
 */
const recordWinterLandReturn = (
    G: VQGame, p: Power, controller: Controller, from: string, to: string, before: LandStack, move: LandStack,
    lost: LandStack, options: string[], leaders: string[], origin?: ProtestantOrigin, force = false,
    eliminated: string[] = [],
): number | undefined => {
    const destinations = [...new Set([to, ...options])];
    const compositionChoice = landCount(move) > 0 && landCount(move) < landCount(before) &&
        WINTER_LAND_KINDS.filter((kind) => before[kind] > 0).length > 1;
    if (!force && destinations.length < 2 && !compositionChoice) return undefined;
    const id = nextWinterChoiceId(G);
    G.winterReturnChoices = [...(G.winterReturnChoices ?? []), {
        id,
        power: p,
        ...(controller !== p ? {controller} : {}),
        ...(origin !== undefined ? {origin} : {}),
        from,
        options: destinations,
        before: copyLand(before),
        autoTo: to,
        autoMoved: copyLand(move),
        autoLost: copyLand(lost),
        leaders: [...leaders],
        ...(eliminated.length > 0 ? {autoEliminated: [...eliminated]} : {}),
        minMove: landCount(move),
    }];
    return id;
};

const winterReturnLand = (
    G: VQGame, p: Power, controller: Controller = p, origin?: ProtestantOrigin, forceVoluntary = false,
): void => {
    const label = controller === p ? powerLabel(p) : controllerLabel(controller);
    const origins = SPACES.map((def) => def.id)
        .filter((id) => landCount(G.spaces[id].land[controller]) > 0);
    // 1. Fortified spaces (rule 20.4 step 1).  More than 4 units must send the
    // excess to the home capital; other units there may also go home.
    for (const id of origins) {
        const state = G.spaces[id];
        const stack = state.land[controller];
        if (stack === undefined || landCount(stack) === 0) continue;
        // Rule 23.1: the Morisco unit never moves during the Winter Phase.
        if (controller === "ottoman" && p === "ottoman" && G.morisco?.space === id) continue;
        if (!isFortifiedSpace(G, id) || (state.control !== controller && state.control !== p) ||
            winterIsCapital(G, p, id, controller, origin)) continue;
        const before = copyLand(stack);
        const excess = Math.max(0, landCount(before) - 4);
        const leaders = winterArmyLeaders(G, id, controller);
        const capitals = winterHomeCapitals(G, p, controller, origin)
            .map((cap) => ({id: cap, distance: winterDistance(id, cap)}))
            .filter((candidate): candidate is {id: string; distance: number} => candidate.distance !== undefined)
            .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
            .map((candidate) => candidate.id);
        if (excess === 0) {
            // Rule 20.4 step 1: units in a friendly fortified non-capital space
            // may voluntarily return to the home capital (or a controlled
            // minor's home key).  Record the option so Card Draw can choose it.
            if (forceVoluntary && capitals.length > 0 &&
                !G.winterReturnChoices?.some((entry) => entry.from === id &&
                    (entry.controller ?? entry.power) === controller && entry.origin === origin && entry.minMove === 0)) {
                recordWinterLandReturn(G, p, controller, id, id, before, emptyLand(), emptyLand(),
                    [id, ...capitals], leaders, origin, true);
            }
            continue;
        }
        if (capitals.length === 0) {
            // No home capital can receive the excess, so it is destroyed.
            removeLandLosses(G, id, [controller], excess);
            cleanupLand(G, id, controller);
            const surviving = G.spaces[id].land[controller];
            if (surviving !== undefined) {
                const removed = emptyLand();
                for (const kind of WINTER_LAND_KINDS) removed[kind] = before[kind] - surviving[kind];
                recordWinterLossChoice(G, p, id, removed, {controller, origin});
            }
            pushLog(G, `${label} has no capital and loses ${excess} overstacked unit(s) in ${SPACE_BY_ID[id].name}.`);
            continue;
        }
        // Automatic default: exactly the excess leaves for the nearest capital.
        const autoTo = capitals[0];
        const moving = winterTakeFrom(copyLand(before), excess);
        const {lost} = applyWinterLandMove(G, p, controller, id, autoTo, before, moving, leaders, capitals, origin);
        const arrived = landCount(moving) - landCount(lost);
        pushLog(G, `${label} returns ${arrived} overstacked unit(s) from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[autoTo].name}${landCount(lost) > 0 ? ` (${landCount(lost)} lost to winter attrition)` : ""}.`);
    }
    // 2. Units outside friendly winter quarters must return home (rule 20.4
    // step 2), to the home capital or the nearest friendly fortification with
    // room.  The owner may later choose another legal destination.
    for (const id of origins) {
        const state = G.spaces[id];
        const stack = state.land[controller];
        if (stack === undefined || landCount(stack) === 0) continue;
        // Rule 23.1: the Morisco unit never moves during the Winter Phase.
        if (controller === "ottoman" && p === "ottoman" && G.morisco?.space === id) continue;
        // Friendly fortifications (including capitals) are valid winter quarters.
        if ((state.control === controller || state.control === p) && isFortifiedSpace(G, id)) continue;
        const before = copyLand(stack);
        const capitals = winterHomeCapitals(G, p, controller, origin);
        const destinations = SPACES.filter((def) => {
            if (def.id === id) return false;
            const target = G.spaces[def.id];
            if (target.control !== p && target.control !== controller) return false;
            const homeCapital = winterIsCapital(G, p, def.id, controller, origin);
            if (!isFortifiedSpace(G, def.id) && !homeCapital) return false;
            if (homeCapital) return capitals.includes(def.id);
            // Rule 20.4 step 2: a fortified space may not be overfilled, so the
            // whole returning stack must fit under the 4-unit limit.
            return landCount(target.land[controller]) + landCount(before) <= 4;
        }).map((def) => def.id);
        const scored = destinations.map((dest) => ({
            dest,
            distance: winterDistance(id, dest) ?? Number.POSITIVE_INFINITY,
            clean: winterCleanPath(G, p, id, dest),
            capital: winterIsCapital(G, p, dest, controller, origin),
        })).filter((candidate) => Number.isFinite(candidate.distance));
        const nearestFort = Math.min(
            ...scored.filter((candidate) => !candidate.capital).map((candidate) => candidate.distance),
        );
        // The legal choices are the home capital(s) or the nearest fortification
        // with room; a clean path is preferred for the automatic default.
        const legal = scored.filter((candidate) =>
            candidate.capital || candidate.distance === nearestFort);
        const leaders = winterArmyLeaders(G, id, controller);
        // Rule 20.10: Guise is eliminated if the return would force him out of
        // the French religious area; the other leaders and land units still
        // return to their legal winter quarters.
        const allowed = legal;
        if (allowed.length === 0) {
            const count = landCount(before);
            delete state.land[controller];
            winterLeadersHome(G, id, p, leaders);
            recordWinterLossChoice(G, p, id, copyLand(before), {controller, origin});
            pushLog(G, `${label} loses ${count} unit(s) in ${SPACE_BY_ID[id].name}: no winter quarters.`);
            continue;
        }
        allowed.sort((a, b) =>
            Number(b.clean) - Number(a.clean) ||
            a.distance - b.distance ||
            Number(b.capital) - Number(a.capital) ||
            a.dest.localeCompare(b.dest));
        const chosen = allowed[0];
        const {settled, lost} = applyWinterLandMove(G, p, controller, id, chosen.dest, before, copyLand(before), leaders,
            allowed.map((candidate) => candidate.dest), origin);
        pushLog(G, `${label} withdraws ${landCount(settled)} unit(s) from ${SPACE_BY_ID[id].name} to ${SPACE_BY_ID[chosen.dest].name}${landCount(lost) > 0 ? ` (${landCount(lost)} lost to winter attrition)` : ""}.`);
    }
};

const landStackFromSources = (sources: LandSource[]): LandStack => {
    const stack: LandStack = {regular: 0, merc: 0, cav: 0};
    for (const source of sources) {
        stack.regular += source.regular;
        stack.merc += source.merc;
        stack.cav += source.cav;
    }
    const clean = sources.filter((source) => landSourceTotal(source) > 0)
        .map((source) => ({...source}));
    if (clean.length > 0) stack.sources = clean;
    return stack;
};

/**
 * Rule 23.6: Huguenot and Dutch units use different capitals.  Process each
 * origin as its own return group, temporarily isolating its counters so the
 * destination and capital rules see the right colour.
 */
const winterReturnProtestant = (G: VQGame, p: Power): void => {
    for (const space of SPACES) {
        const stack = G.spaces[space.id]?.land.protestant;
        if (stack !== undefined && stack.sources === undefined) {
            stack.sources = landSourcesOfStack(space.id, "protestant", stack)
                .map((source) => ({...source}));
        }
    }
    const origins: ProtestantOrigin[] = [];
    for (const space of SPACES) {
        const stack = G.spaces[space.id]?.land.protestant;
        if (stack === undefined) continue;
        for (const source of landSourcesOfStack(space.id, "protestant", stack)) {
            if (source.owner === "protestant" && source.origin !== undefined &&
                !origins.includes(source.origin)) origins.push(source.origin);
        }
    }
    if (origins.length === 0) {
        // Legacy unsourced stack: fall back to the old area-based inference.
        if (SPACES.some((space) => landCount(G.spaces[space.id]?.land.protestant) > 0)) {
            winterReturnLand(G, p, "protestant", undefined, true);
        }
        return;
    }
    for (const origin of origins) {
        const saved = new Map<string, LandStack>();
        for (const space of SPACES) {
            const stack = G.spaces[space.id]?.land.protestant;
            if (stack === undefined) continue;
            const sources = landSourcesOfStack(space.id, "protestant", stack);
            const groupSources = sources.filter((source) =>
                source.owner === "protestant" && source.origin === origin);
            const otherSources = sources.filter((source) =>
                !(source.owner === "protestant" && source.origin === origin));
            if (otherSources.length > 0) saved.set(space.id, landStackFromSources(otherSources));
            if (groupSources.length > 0) {
                G.spaces[space.id].land.protestant = landStackFromSources(groupSources);
            } else {
                delete G.spaces[space.id].land.protestant;
            }
        }
        winterReturnLand(G, p, "protestant", origin, true);
        for (const [spaceId, other] of saved) {
            const target = ensureLand(G, spaceId, "protestant");
            addLandStackCounts(target, other, {controller: "protestant", targetLocation: spaceId});
        }
    }
};

// --------------------------------------------------------------------------
// Catholic League (rule 20.10)
// --------------------------------------------------------------------------

/**
 * French religious struggle area (2.3): French home spaces, Huguenot home
 * spaces in France, and Metz (explicitly included by 20.10).
 */
export const inFrenchReligiousArea = (id: string): boolean => {
    const def = SPACE_BY_ID[id];
    return def !== undefined && (spaceHomes(def).includes("france") ||
        (spaceHomes(def).includes("protestant") && def.area === "france") || id === "metz");
};

const frenchHomeSpaces = (): string[] =>
    SPACES.filter((def) => spaceHomes(def).includes("france")).map((def) => def.id);

const frenchKeySpaces = (): string[] =>
    SPACES.filter((def) => def.kind === "key" && inFrenchReligiousArea(def.id)).map((def) => def.id);

/** Remove a specific unit type, taking from the largest stacks first. */
const removeLandKind = (G: VQGame, p: Power, kind: "regular" | "merc" | "cav", count: number): number => {
    let left = count;
    const spaces = SPACES.filter((def) => (G.spaces[def.id].land[p]?.[kind] ?? 0) > 0)
        .sort((a, b) => (G.spaces[b.id].land[p]?.[kind] ?? 0) - (G.spaces[a.id].land[p]?.[kind] ?? 0) ||
            a.id.localeCompare(b.id));
    for (const def of spaces) {
        const stack = G.spaces[def.id].land[p];
        if (stack === undefined) continue;
        while (left > 0 && stack[kind] > 0) {
            stack[kind] -= 1;
            left -= 1;
        }
        cleanupLand(G, def.id, p);
        if (left === 0) break;
    }
    return count - left;
};

/** A fortress built at Reims before the League forms displaces its garrison (12.5). */
const displaceReimsGarrison = (G: VQGame): void => {
    const reims = G.spaces.reims;
    if (reims === undefined || !reims.fortress) return;
    for (const owner of ownersWithLand(G, "reims")) {
        const stack = reims.land[owner];
        if (stack === undefined) continue;
        if (!isPower(owner)) {
            delete reims.land[owner];
            continue;
        }
        const dest = nearestFriendlyFortified(G, owner, "reims");
        if (dest === undefined) {
            delete reims.land[owner];
            continue;
        }
        winterAddUnits(G, dest, owner, stack);
        delete reims.land[owner];
        const leaders = reims.leaders.filter((id) => LEADER_BY_ID[id]?.power === owner);
        if (leaders.length > 0) moveLeaders(G, "reims", dest, leaders);
    }
};

/**
 * Check for Catholic League formation at the end of Winter (rule 20.10).
 * Reims and the reduced French forces are applied immediately; Spain then
 * chooses the two additional unfortified French home spaces during the next
 * Diplomacy Phase (see chooseCatholicLeagueSpace).  If the choice is still
 * pending when Spring Deployment begins, resolvePendingCatholicLeague applies
 * a deterministic fallback.
 */
export const checkCatholicLeague = (G: VQGame, ctx: Ctx): boolean => {
    if (G.scenario === "tutorial" || G.catholicLeagueFormed === true || G.year < 3 || G.year > 6) {
        return false;
    }
    const keys = frenchKeySpaces().filter((id) => G.spaces[id].control === "protestant").length;
    involve(ctx, "france", "protestant", "spain");
    const homes = frenchHomeSpaces().filter((id) => G.spaces[id].control === "protestant").length;
    let formed = false;
    if (keys >= 3) {
        formed = true;
        pushLog(G, `Catholic League check: the Protestants control ${keys} keys in France, so the League forms automatically.`);
    } else if (homes <= 5) {
        pushLog(G, `Catholic League check: ${homes} French home space(s) under Protestant control; not formed this year.`);
        return false;
    } else {
        const rolled = die(ctx);
        const total = rolled + homes;
        formed = total >= 12;
        pushLog(G, `Catholic League check: ${homes} French home space(s) + die ${rolled} = ${total}${formed ? " — formed!" : " — not formed."}`);
    }
    if (!formed) return false;

    displaceReimsGarrison(G);
    G.spaces.reims.control = "spain";
    G.spaces.reims.religion = "catholic";
    G.catholicLeagueSpaces = ["reims"];
    G.pendingCatholicLeague = {remaining: 2};
    pushLog(G, "Catholic League: Spain takes Reims; Spain must now choose 2 unfortified French home spaces.");

    const regularsBefore = SPACES.reduce((n, def) => n + (G.spaces[def.id].land.france?.regular ?? 0), 0);
    const mercsBefore = SPACES.reduce((n, def) => n + (G.spaces[def.id].land.france?.merc ?? 0), 0);
    const regularsRemoved = removeLandKind(G, "france", "regular", Math.ceil(regularsBefore / 3));
    const mercsRemoved = removeLandKind(G, "france", "merc", Math.ceil(mercsBefore / 3));
    if (regularsRemoved > 0 || mercsRemoved > 0) {
        pushLog(G, `Catholic League: France removes ${regularsRemoved} regular(s) and ${mercsRemoved} mercenar(y/ies).`);
    }
    if (regularsRemoved > 0) addLandFromPool(G, "reims", "spain", "regular", regularsRemoved);
    if (mercsRemoved > 0) addLandFromPool(G, "reims", "spain", "merc", mercsRemoved);
    const spanishRegulars = G.spaces.reims.land.spain?.regular ?? 0;
    if (spanishRegulars < 4) {
        const placed = addLandFromPool(G, "reims", "spain", "regular", 4 - spanishRegulars);
        if (placed > 0) pushLog(G, `Catholic League: Spain adds ${placed} regular(s) to the Reims garrison.`);
    }
    G.spaces.reims.fortress = true;
    const guise = G.leaders.guise;
    if (guise !== undefined) {
        if (G.spaces[guise.location] !== undefined || G.seaZones[guise.location as SeaZoneID] !== undefined) {
            moveLeaders(G, guise.location, "reims", ["guise"]);
        } else if (!G.spaces.reims.leaders.includes("guise")) {
            G.spaces.reims.leaders.push("guise");
            G.leaders.guise = {id: "guise", location: "reims"};
        }
        pushLog(G, "Catholic League: the Duke of Guise joins the League in Reims.");
    }
    if (!atWar(G, "spain", "france")) setWar(G, "spain", "france");
    if (!atWar(G, "spain", "protestant")) setWar(G, "spain", "protestant");
    G.catholicLeagueNoDealsUntil = G.year + 1;
    G.catholicLeagueFormed = true;
    pushLog(G, "The Catholic League has formed; Spain may make no deals with France or the Protestant this coming Diplomacy Segment.");
    return true;
};

/**
 * Unfortified French home spaces Spain may take for the League (rule 20.10
 * step 1): "Reims and 2 other unfortified French home spaces that are not
 * Huguenot home spaces (i.e., solid blue spaces)."  The white/blue split
 * spaces of the Netherlands and the French two-color spaces are Huguenot
 * homes, so they are not eligible.
 */
export const catholicLeagueSpaceOptions = (G: VQGame): string[] => {
    if (G.pendingCatholicLeague === undefined) return [];
    return SPACES.filter((def) => spaceHomes(def).includes("france") && def.id !== "reims" &&
        !spaceHomes(def).includes("protestant") &&
        !isFortifiedSpace(G, def.id) && !(G.catholicLeagueSpaces ?? []).includes(def.id))
        .map((def) => def.id);
};

export const applyCatholicLeagueSpace = (G: VQGame, id: string): void => {
    if (G.pendingCatholicLeague === undefined) return;
    G.spaces[id].control = "spain";
    G.spaces[id].religion = "catholic";
    G.catholicLeagueSpaces = [...(G.catholicLeagueSpaces ?? []), id];
    G.pendingCatholicLeague.remaining -= 1;
    pushLog(G, `Catholic League: Spain takes ${SPACE_BY_ID[id].name}.`);
    if (G.pendingCatholicLeague.remaining <= 0) {
        delete G.pendingCatholicLeague;
        pushLog(G, `Catholic League spaces: ${(G.catholicLeagueSpaces ?? []).map((space) => SPACE_BY_ID[space].name).join(", ")}.`);
    }
};

/** Fallback when Spain has not chosen by Spring Deployment. */
export const resolvePendingCatholicLeague = (G: VQGame): void => {
    if (G.pendingCatholicLeague === undefined) return;
    const priority = (id: string): number => {
        const control = G.spaces[id].control;
        return control === "protestant" ? 0 : control === "france" ? 1 : 2;
    };
    const sorted = [...catholicLeagueSpaceOptions(G)].sort((a, b) =>
        priority(a) - priority(b) ||
        (winterDistance("reims", a) ?? 999) - (winterDistance("reims", b) ?? 999) ||
        a.localeCompare(b));
    const remaining = G.pendingCatholicLeague.remaining;
    for (let i = 0; i < remaining; i++) {
        const id = sorted[i];
        if (id === undefined) break;
        applyCatholicLeagueSpace(G, id);
    }
    if (G.pendingCatholicLeague !== undefined) {
        pushLog(G, "Catholic League: no further unfortified French home spaces are available.");
        delete G.pendingCatholicLeague;
    }
};

export type HreReplacementChoice = "regular" | "mercs" | "marker";

export const applyHreReplacement = (G: VQGame, choice: HreReplacementChoice): boolean => {
    const pending = G.pendingHreReplacement;
    if (pending === undefined) return false;
    // Rule 20.6: the replacement goes to the HRE capital, which moves from
    // Vienna to Prague when #87 Rudolf II relocates it.
    const capital = capitalSpacesFor(G, "hre")[0];
    if (choice === "regular") {
        if (!pending.canRegular || landPoolRoom(G, "hre") < 1) return false;
        addLandFromPool(G, capital, "hre", "regular", 1);
        pushLog(G, `Holy Roman replacement: +1 regular in ${SPACE_BY_ID[capital].name}.`);
    } else if (choice === "mercs") {
        if (!pending.canMercs || landPoolRoom(G, "hre") < 2) return false;
        addLandFromPool(G, capital, "hre", "merc", 2);
        pushLog(G, `Holy Roman replacement: +2 mercenaries in ${SPACE_BY_ID[capital].name}.`);
    } else {
        if (!pending.canMarker || G.mercenariesForHire !== 0) return false;
        G.mercenariesForHire = 4;
        pushLog(G, "Holy Roman replacement: Mercenaries for Hire marker moves from 0 to 4.");
    }
    delete G.pendingHreReplacement;
    return true;
};

/** Fallback if the HRE choice was not made by Spring Deployment. */
export const resolvePendingHreReplacement = (G: VQGame): void => {
    const pending = G.pendingHreReplacement;
    if (pending === undefined) return;
    if (pending.canRegular) {applyHreReplacement(G, "regular"); return;}
    if (pending.canMercs) {applyHreReplacement(G, "mercs"); return;}
    if (pending.canMarker) {applyHreReplacement(G, "marker"); return;}
    delete G.pendingHreReplacement;
};

// --------------------------------------------------------------------------
// Morisco Revolt (card #28 / rule 20.1)
// --------------------------------------------------------------------------

/** Rule 20.1: the unoccupied spaces within two of the Morisco unit. */
export const moriscoUnrestOptions = (G: VQGame, center: string): string[] =>
    landWithin(center, 2).filter((id) =>
        id !== center && G.spaces[id] !== undefined && !G.spaces[id].unrest &&
        ownersWithLand(G, id).length === 0 && ownersWithNaval(G, id).length === 0 &&
        (G.spaces[id].leaders?.length ?? 0) === 0);

const markMoriscoUnrest = (G: VQGame, ids: string[]): void => {
    for (const id of ids) {
        G.spaces[id].unrest = true;
        pushLog(G, `Morisco Revolt: unrest in ${SPACE_BY_ID[id].name}.`);
    }
};

/**
 * Card #28's own event scatters two Unrest markers inside `playCard`, so the
 * engine takes the printed order there.  The Winter Phase hands the same
 * placement to the Ottoman's owner instead (rule 20.1).
 */
export const placeMoriscoUnrest = (G: VQGame, origin?: string): string[] => {
    if (G.morisco === undefined) return [];
    const center = origin ?? G.morisco.space;
    const chosen = moriscoUnrestOptions(G, center).slice(0, 2);
    markMoriscoUnrest(G, chosen);
    if (chosen.length < 2) {
        pushLog(G, `Morisco Revolt: only ${chosen.length} unoccupied space(s) within 2 of ${SPACE_BY_ID[center]?.name ?? center}.`);
    }
    return chosen;
};

/**
 * Rule 20.1: at Winter "the Ottoman player places Unrest markers on 2
 * unoccupied spaces within 2 spaces of this unit."  In 2-4 player games
 * England makes that choice because it controls the activated Ottoman, which
 * `ownerOf` resolves on its own.  The automatic pair is marked immediately so
 * a skipped choice still places the markers; the owner may then replace it
 * with any other legal pair during Card Draw.
 */
export const recordMoriscoUnrestChoice = (G: VQGame): void => {
    const morisco = G.morisco;
    if (morisco === undefined) return;
    const options = moriscoUnrestOptions(G, morisco.space);
    const auto = options.slice(0, 2);
    if (options.length === 0) {
        pushLog(G, `Morisco Revolt: no unoccupied space within 2 of ${SPACE_BY_ID[morisco.space]?.name ?? morisco.space}.`);
        return;
    }
    markMoriscoUnrest(G, auto);
    G.pendingMoriscoUnrest = {power: "ottoman", origin: morisco.space, auto, count: Math.min(2, options.length)};
};

/**
 * Safe fallback: the automatic pair is already on the map, so dropping the
 * record keeps it.  With no power given every pending placement is dropped
 * (used when Card Draw ends or the next phase begins).
 */
export const autoResolveMoriscoUnrest = (G: VQGame, p?: Power): void => {
    const pending = G.pendingMoriscoUnrest;
    if (pending === undefined) return;
    if (p !== undefined && pending.power !== p) return;
    if (p !== undefined) pushLog(G, `${powerLabel(p)} keeps the automatic Morisco unrest placement.`);
    delete G.pendingMoriscoUnrest;
};

/**
 * Replace the automatic winter unrest pair with the owner's chosen pair.  Only
 * the markers this record placed are withdrawn, and the chosen spaces are
 * marked instead.  Invalid input leaves the record in place.
 */
export const applyMoriscoUnrestChoice = (G: VQGame, p: Power, spaces: string[]): boolean => {
    const pending = G.pendingMoriscoUnrest;
    if (pending === undefined || pending.power !== p) return false;
    // Read the legal spaces fresh: winter replacements happen after rule 20.1
    // marks the automatic pair, so a capital that received its regular must not
    // be offered any more.  The automatic pair stays legal because its own
    // markers keep those spaces unoccupied.
    const allowed = new Set([...moriscoUnrestOptions(G, pending.origin), ...pending.auto]);
    if (!Array.isArray(spaces) || spaces.length !== pending.count || new Set(spaces).size !== spaces.length ||
        spaces.some((id) => !allowed.has(id))) return false;
    for (const id of pending.auto) {
        if (spaces.includes(id) || G.spaces[id]?.unrest !== true) continue;
        G.spaces[id].unrest = false;
        pushLog(G, `Morisco Revolt: the unrest marker in ${SPACE_BY_ID[id].name} is withdrawn.`);
    }
    markMoriscoUnrest(G, spaces.filter((id) => !pending.auto.includes(id)));
    delete G.pendingMoriscoUnrest;
    return true;
};

/**
 * Remove the Morisco unit and card #28.  The Morisco counters are regular
 * units, so the removal is recorded as a winter loss choice when it happens
 * during the Winter Phase (`recordWinterChoice`); the owner then confirms the
 * removed unit types in the following Card Draw phase.  That choice is
 * confirmation-only: the cards left play with the Morisco, so their regulars
 * cannot be swapped for other unit types in the surviving stack.  Peace and
 * status checks during the Action Phase keep the default and remove the unit
 * immediately, without leaving a choice that would block that phase.
 */
export const clearMorisco = (G: VQGame, recordWinterChoice = false): void => {
    const morisco = G.morisco;
    if (morisco === undefined) return;
    const space = morisco.space;
    const stack = G.spaces[space]?.land.ottoman;
    let removed = 0;
    if (stack !== undefined) {
        removed = Math.min(morisco.units, stack.regular);
        stack.regular -= removed;
        cleanupLand(G, space, "ottoman");
    }
    delete G.morisco;
    removeCardFromGame(G, "vq-028");
    pushLog(G, "Morisco Revolt ends: the Morisco unit is removed and card #28 leaves play.");
    if (recordWinterChoice && removed > 0) {
        // The automatic removal is already applied and final; the owner only
        // confirms it, so no surviving mercenary or cavalry can replace it.
        recordWinterLossChoice(G, "ottoman", space, {regular: removed, merc: 0, cav: 0}, {confirmOnly: true});
    }
};

export const checkMoriscoStatus = (G: VQGame, recordWinterChoice = false): void => {
    const morisco = G.morisco;
    if (morisco === undefined) return;
    if (!atWar(G, "ottoman", "spain")) {
        clearMorisco(G, recordWinterChoice);
        return;
    }
    const count = G.spaces[morisco.space] === undefined ? 0 : landCount(G.spaces[morisco.space].land.ottoman);
    if (count <= 0) {
        clearMorisco(G, recordWinterChoice);
        return;
    }
    morisco.units = Math.min(morisco.units, count);
};

/** Resolve card #28: the Morisco unit appears in Granada (rule 23.1). */
export const resolveMoriscoRevolt = (G: VQGame, _p: Power): boolean => {
    if (!atWar(G, "ottoman", "spain") || G.morisco !== undefined) return false;
    const granada = G.spaces.granada;
    if (granada === undefined) return false;
    const leaderOwners = [...new Set(granada.leaders.map((id) => LEADER_BY_ID[id]?.power).filter((power): power is Power => power !== undefined))];
    captureLeaders(G, "granada", leaderOwners, "ottoman");
    granada.land = {};
    granada.unrest = true;
    const placed = addLandFromPool(G, "granada", "ottoman", "regular", 2);
    G.morisco = {space: "granada", units: placed};
    placeMoriscoUnrest(G, "granada");
    pushLog(G, `Morisco Revolt: Granada is cleared, unrest spreads, and ${placed} Morisco unit(s) appear.`);
    return true;
};

const winterMorisco = (G: VQGame): void => {
    const morisco = G.morisco;
    if (morisco === undefined) return;
    if (!atWar(G, "ottoman", "spain")) {
        clearMorisco(G, true);
        return;
    }
    const state = G.spaces[morisco.space];
    if (state?.siege !== undefined && besiegerOwners(G, morisco.space).includes("ottoman") && isFortifiedSpace(G, morisco.space)) {
        pushLog(G, "Morisco Revolt: the Morisco unit is besieging a fortified space at Winter and is eliminated.");
        clearMorisco(G, true);
        return;
    }
    recordMoriscoUnrestChoice(G);
    checkMoriscoStatus(G, true);
};

/** Rule 20.4: ocean zones a returning captain may be taken off the map at. */
const WORLD_ENTRY_ZONES = (p: Power): string[] =>
    p === "ottoman" ? ["indianOcean"] : ["northAtlantic", "guineaCoast"];

/** Rule 20.4: can the captain reach `to` without crossing a Hazardous Passage? */
const worldSafePath = (from: string, to: string): boolean => {
    if (from === to) return true;
    const seen = new Set<string>([from]);
    const queue = [from];
    while (queue.length > 0) {
        const current = queue.shift() as string;
        for (const next of WORLD_SEA_ZONE_BY_ID[current]?.adjacent ?? []) {
            if (seen.has(next)) continue;
            if (WORLD_HAZARDS.has(`${current}|${next}`)) continue;
            if (next === to) return true;
            seen.add(next);
            queue.push(next);
        }
    }
    return false;
};

/** Rule 16.5 step 7: may this expedition reach an entry zone without a Hazardous Passage? */
export const worldCaptainCanReturnHome = (G: VQGame, captainId: string): boolean => {
    const expedition = G.worldCaptains[captainId];
    if (expedition === undefined) return false;
    return WORLD_ENTRY_ZONES(expedition.power).some((zone) => worldSafePath(expedition.location, zone));
};

const cloneExpedition = (expedition: WorldExpedition): WorldExpedition =>
    JSON.parse(JSON.stringify(expedition)) as WorldExpedition;

const removeSeaCaptainFromPool = (G: VQGame, power: Power, captainId: string): void => {
    const index = G.powers[power].seaCaptains.indexOf(captainId);
    if (index >= 0) G.powers[power].seaCaptains.splice(index, 1);
};

const removeTreasuresFromHand = (G: VQGame, power: Power, values: Treasure[] | undefined): void => {
    for (const value of values ?? []) {
        const index = G.powers[power].treasures.findIndex((treasure) => treasure === value);
        if (index >= 0) G.powers[power].treasures.splice(index, 1);
    }
};

const winterCaptainColonyOptions = (G: VQGame, power: Power, from: string): {settlement: string; seaZone: string}[] =>
    Object.entries(G.worldColonies ?? {})
        .filter(([settlement, owner]) => owner === power && WORLD_SETTLEMENT_BY_ID[settlement]?.seaZone !== undefined)
        .map(([settlement]) => ({settlement, seaZone: WORLD_SETTLEMENT_BY_ID[settlement]!.seaZone as string}))
        .filter((candidate) => worldSafePath(from, candidate.seaZone))
        .sort((a, b) => a.settlement.localeCompare(b.settlement));

/** Rule 20.4: destinations a wintering World Map expedition may still pick. */
export const legalWinterCaptainReturnOptions = (G: VQGame, record: WinterCaptainChoice): string[] =>
    record.options.filter((option) => {
        if (option === "entry") {
            return WORLD_ENTRY_ZONES(record.power).some((zone) => worldSafePath(record.from, zone));
        }
        if (!option.startsWith("colony:")) return false;
        const settlement = option.slice("colony:".length);
        const def = WORLD_SETTLEMENT_BY_ID[settlement];
        return G.worldColonies[settlement] === record.power && def?.seaZone !== undefined &&
            worldSafePath(record.from, def.seaZone);
    });

/**
 * Apply the owner's Card Draw revision of a Rule 20.4 World Map winter return:
 * switch the expedition between an entry zone (off the map, treasures to hand)
 * and any reachable established colony (on the map, treasures kept, the #43
 * Experienced Navigator marker lost).  Returns false when the destination is
 * no longer legal, leaving the board untouched.
 */
export const applyWinterCaptainReturnChoice = (
    G: VQGame, p: Power, id: number, destination: string,
): boolean => {
    const record = (G.winterCaptainChoices ?? []).find((entry) => entry.id === id && entry.power === p);
    if (record === undefined || !legalWinterCaptainReturnOptions(G, record).includes(destination)) return false;
    const current = G.worldCaptains[record.captain];
    if (current !== undefined) {
        // Undo a colony wintering (the automatic result or an earlier pick).
        delete G.worldCaptains[record.captain];
        if (record.marker !== undefined && G.veteranPilot === record.marker) delete G.veteranPilot;
    } else {
        // Undo an entry-zone return: back out the pool and hand additions.
        removeTreasuresFromHand(G, p, record.before.treasureValues);
    }
    removeSeaCaptainFromPool(G, p, record.captain);
    if (record.before.companion !== undefined) removeSeaCaptainFromPool(G, p, record.before.companion);
    if (destination === "entry") {
        if (!G.powers[p].seaCaptains.includes(record.captain)) G.powers[p].seaCaptains.push(record.captain);
        if (record.before.companion !== undefined && !G.powers[p].seaCaptains.includes(record.before.companion)) {
            G.powers[p].seaCaptains.push(record.before.companion);
        }
        if (record.before.treasureValues !== undefined) G.powers[p].treasures.push(...record.before.treasureValues);
        if (record.marker !== undefined) G.veteranPilot = record.marker;
        pushLog(G, `${record.captain} returns to ${powerLabel(p)}'s sea captain pool at Winter.`);
    } else {
        const settlement = destination.slice("colony:".length);
        const def = WORLD_SETTLEMENT_BY_ID[settlement];
        if (def === undefined || def.seaZone === undefined) return false;
        const restored = cloneExpedition(record.before);
        restored.location = def.seaZone;
        delete restored.navigationBonus;
        delete restored.movedImpulse;
        restored.colonyWinter = settlement;
        G.worldCaptains[record.captain] = restored;
        if (record.marker !== undefined) {
            if (G.veteranPilot === record.marker) delete G.veteranPilot;
            pushLog(G, `${record.captain} winters in a colony and loses the Experienced Navigator marker.`);
        } else {
            pushLog(G, `${record.captain} winters in ${def.nameEn}.`);
        }
    }
    // Keep the record so the owner may revise the destination again until
    // Card Draw ends; its `auto` now names the current placement.
    record.auto = destination;
    return true;
};

/**
 * Safe fallback for a pending Rule 20.4 World Map winter destination: the
 * automatic result is already applied, so dropping the record keeps it.
 */
export const autoResolveWinterCaptainChoices = (G: VQGame, p?: Power): void => {
    const pending = G.winterCaptainChoices;
    if (pending === undefined) return;
    const remaining = p === undefined ? [] : pending.filter((entry) => entry.power !== p);
    if (p !== undefined && remaining.length !== pending.length) {
        pushLog(G, `${powerLabel(p)} keeps the automatic winter destinations.`);
    }
    if (remaining.length === 0) delete G.winterCaptainChoices;
    else G.winterCaptainChoices = remaining;
};

export const returnWorldCaptains = (G: VQGame, ctx?: Ctx): void => {
    for (const [id, expedition] of Object.entries(G.worldCaptains)) {
        if (G.worldCaptains[id] !== expedition) continue;
        const from = expedition.location;
        const entryZone = WORLD_ENTRY_ZONES(expedition.power).find((zone) => worldSafePath(from, zone));
        const reachableColonies = winterCaptainColonyOptions(G, expedition.power, from);
        if (entryZone === undefined && reachableColonies.length === 0) {
            // Rule 20.4: "If a captain cannot reach a colony or entry zone
            // without crossing a Hazardous Passage, he remains in his current
            // ocean zone but must immediately roll another Navigation Check."
            delete expedition.colonyWinter;
            pushLog(G, `${id} cannot sail home without a Hazardous Passage and winters at sea.`);
            if (ctx !== undefined) {
                if (G.pendingNavigation !== undefined) {
                    G.pendingNavigationQueue = [...(G.pendingNavigationQueue ?? []), id];
                } else {
                    navigationCheck(G, ctx, id);
                }
            }
            continue;
        }
        const markerHolder = G.veteranPilot === id || G.veteranPilot === expedition.companion ? G.veteranPilot : undefined;
        const before = cloneExpedition(expedition);
        delete before.colonyWinter;
        const options = [
            ...(entryZone !== undefined ? ["entry"] : []),
            ...reachableColonies.map((colony) => `colony:${colony.settlement}`),
        ];
        const auto = entryZone !== undefined ? "entry" : `colony:${reachableColonies[0].settlement}`;
        if (options.length > 1) {
            const record: WinterCaptainChoice = {
                id: nextWinterChoiceId(G),
                power: expedition.power,
                captain: id,
                from,
                options,
                auto,
                before,
                ...(markerHolder !== undefined ? {marker: markerHolder} : {}),
            };
            G.winterCaptainChoices = [...(G.winterCaptainChoices ?? []), record];
        }
        if (auto === "entry") {
            if (!G.powers[expedition.power].seaCaptains.includes(id)) G.powers[expedition.power].seaCaptains.push(id);
            if (expedition.companion !== undefined && !G.powers[expedition.power].seaCaptains.includes(expedition.companion)) {
                G.powers[expedition.power].seaCaptains.push(expedition.companion);
            }
            if (expedition.treasureValues !== undefined) G.powers[expedition.power].treasures.push(...expedition.treasureValues);
            delete G.worldCaptains[id];
            pushLog(G, `${id} returns to ${powerLabel(expedition.power)}'s sea captain pool at Winter.`);
            continue;
        }
        // Rule 20.4: winter in one of the power's colonies.  The expedition
        // stays on the map (in the colony's adjacent ocean zone), keeps its
        // treasures and unplaced colony, and loses the #43 marker.
        const colony = reachableColonies.find((candidate) => `colony:${candidate.settlement}` === auto)!;
        expedition.location = colony.seaZone;
        expedition.colonyWinter = colony.settlement;
        delete expedition.navigationBonus;
        delete expedition.movedImpulse;
        removeSeaCaptainFromPool(G, expedition.power, id);
        if (expedition.companion !== undefined) removeSeaCaptainFromPool(G, expedition.power, expedition.companion);
        if (markerHolder !== undefined && G.veteranPilot === markerHolder) delete G.veteranPilot;
        if (markerHolder !== undefined || before.navigationBonus !== undefined) {
            pushLog(G, `${id} winters in a colony and loses the Experienced Navigator marker.`);
        } else {
            pushLog(G, `${id} winters in ${WORLD_SETTLEMENT_BY_ID[colony.settlement]?.nameEn ?? colony.settlement}.`);
        }
    }
};

const winterCleanup = (G: VQGame): void => {
    // The attached-marriage window opened by #95 closes with the turn.
    delete G.louiseAttachment;
    // Card #36 FAQ: if Elizabeth died while the Virgin Queen was still in
    // hand, it may only be played for CP this turn and is removed at the end
    // of the turn.  Clear every zone at that point.
    if (!G.royals.some((royal) => royal.id === "elizabeth" && royal.alive)) {
        removeCardFromGame(G, "vq-036");
        removeCardFromGame(G, "vq-home-virgin-queen");
    }
    // Scenario Book FAQ #6: in the tutorial and in 2-4 player games, if Selim
    // II was not dealt during Turn 1 (the Ottoman may be deactivated there),
    // retrieve it and trigger its event in the Turn 2 Winter Phase.  Selim II
    // must always be the Ottoman ruler at the start of Turn 3.
    const selimWinterTrigger = G.year === 2 && G.powers.ottoman.ruler === "suleiman" &&
        (G.scenario === "tutorial" || (playerCount(G) < 5 && ownerOf(G, "ottoman") === undefined));
    if (selimWinterTrigger) {
        G.deck = G.deck.filter((id) => id !== "vq-006");
        G.discard = G.discard.filter((id) => id !== "vq-006");
        G.futureDeck = G.futureDeck.filter((id) => id !== "vq-006");
        for (const power of POWERS) G.powers[power].cards = G.powers[power].cards.filter((id) => id !== "vq-006");
        G.powers.ottoman.ruler = "selimII";
        G.powers.ottoman.rulerAdmin = 2;
        G.powers.ottoman.rulerCardBonus = 1;
        G.cyprusTarget = ["cyprus", "candia", "corfu"].find((space) => G.spaces[space].control !== "ottoman");
        if (G.tutorialEffects !== undefined) G.tutorialEffects.cyprusTarget = G.cyprusTarget;
        if (!G.removed.includes("vq-006")) G.removed.push("vq-006");
        pushLog(G, "Selim II succeeds Suleiman before Turn 3 (Scenario Book card clarification #6).");
    }
    winterMorisco(G);
    // English sea captains used as naval leaders return to the World Map pool.
    for (const [captain, leaderId] of Object.entries(SEA_CAPTAIN_LEADER_BY_CAPTAIN)) {
        const state = G.leaders[leaderId];
        if (state === undefined) continue;
        if (G.spaces[state.location] !== undefined) {
            G.spaces[state.location].leaders = G.spaces[state.location].leaders.filter((id) => id !== leaderId);
        } else if (G.seaZones[state.location as SeaZoneID] !== undefined) {
            G.seaZones[state.location as SeaZoneID].leaders = G.seaZones[state.location as SeaZoneID].leaders.filter((id) => id !== leaderId);
        }
        delete G.leaders[leaderId];
        if (!G.powers.england.seaCaptains.includes(captain)) G.powers.england.seaCaptains.push(captain);
        pushLog(G, `${captain} returns to England's sea captain pool.`);
    }
    const neutralized = G.informants.filter((i) => i.neutralized).length;
    G.informants = G.informants.filter((i) => !i.neutralized);
    G.assassinationUsed = [];
    // Sea captains are not repaired at Winter: damage persists until the
    // counter returns to the pool, and a rebuilt expedition starts undamaged
    // (17.4).  Do not clear `damaged` here.
    if (neutralized > 0) pushLog(G, `${neutralized} neutralized informant(s) returned to their owners.`);
    // Captains finish their annual expedition in place; a colony already placed remains on the map.
    returnLoanedNaval(G);
};

const winterQuarters = (G: VQGame): void => {
    // Rule 23.6: a designated capital whose space fell to another major power
    // returns its marker to the Turn Track before the return-home procedure
    // runs, so no unit is sent to a lost capital.
    maintainProtestantCapitals(G);
    for (const power of POWERS) {
        if (power === "protestant") winterReturnProtestant(G, power);
        else winterReturnLand(G, power, power, undefined, true);
    }
    // Rule 24.3: military units of an activated minor power winter like their
    // major ally's units, and may also return to a home key of the minor.
    for (const minor of MINOR_POWERS) {
        const ally = minorAlly(G, minor);
        if (ally === undefined) continue;
        if (SPACES.some((space) => landCount(G.spaces[space.id]?.land[minor]) > 0)) {
            winterReturnLand(G, ally, minor, undefined, true);
        }
    }
};

const winterReplacements = (G: VQGame): void => {
    for (const p of POWERS) {
        // Replacements at each controlled capital (rule 20.6).
        if (ownerOf(G, p) !== undefined && p === "hre") {
            const cap = capitalSpacesFor(G, "hre")[0];
            const state = G.spaces[cap];
            const friendlyCapital = (state.control === p || (isPower(state.control) && allied(G, p, state.control))) && !state.unrest;
            const canRegular = friendlyCapital && landPoolRoom(G, "hre") >= 1;
            const canMercs = friendlyCapital && landPoolRoom(G, "hre") >= 2;
            const canMarker = G.mercenariesForHire === 0;
            if (canRegular || canMercs || canMarker) {
                G.pendingHreReplacement = {canRegular, canMercs, canMarker};
                pushLog(G, "Holy Roman replacement: choose 1 regular, 2 mercenaries, or the Mercenaries for Hire marker 0→4.");
            }
        } else if (ownerOf(G, p) !== undefined) {
            for (const cap of capitalSpacesFor(G, p)) {
                const state = G.spaces[cap];
                if ((state.control === p || (isPower(state.control) && allied(G, p, state.control))) && !state.unrest) {
                    addLandFromPool(G, cap, p, "regular", 1);
                }
            }
        }
        // Rule 20.2: "Discard any treasures still remaining in a player's hand
        // (that he was not able to spend during the Action Phase)."  They join
        // the treasure discard pile and return to the pool at the next Card
        // Draw's final step (rule 6.3).
        if (G.powers[p].treasures.length > 0) {
            discardTreasure(G, ...G.powers[p].treasures);
            G.powers[p].treasures = [];
        }
        G.powers[p].cp = 0;
        // Jilted compensation is immediate/current-turn only.
        delete G.powers[p].jiltedCp;
        G.powers[p].cardPlayed = false;
        G.powers[p].passed = false;
    }
};

const winterInfluence = (G: VQGame): void => {
    // Rule 20.9: "All influence markers in a 'Resolved this turn' box on the
    // Diplomatic Influence Table are reset to their default values."  Only the
    // tracks that were actually resolved this turn reset; influence bought and
    // never resolved persists into the next turn.
    const resolvedMinors = new Set<MinorPower>(G.minorDiplomacyResolved ?? []);
    for (const p of POWERS) {
        // Keep the non-player HRE's Papacy/Venice/Ireland markers set aside
        // until it is activated (Scenario Book p. 12).
        if (G.scenario !== "tutorial" && G.playerPowers !== undefined && p === "hre" &&
            G.activatedMajors?.hre === undefined) {
            G.powers[p].influence = {};
            continue;
        }
        const influence = {...G.powers[p].influence};
        for (const minor of resolvedMinors) {
            const defaultValue = G.minorInfluenceDefaults[p][minor];
            if (defaultValue === undefined) delete influence[minor];
            else influence[minor] = defaultValue;
        }
        G.powers[p].influence = influence;
    }
    G.minorDiplomacyResolved = [];
    G.piracyUsed = {};
    G.piracyActions = {};
    G.piracyZones = {};
    for (const target of G.majorDiplomacyResolved ?? []) {
        if (!G.majorInfluence?.[target]) continue;
        // Rule 20.9: reset the resolved track to the printed default boxes.
        // The Ottoman track keeps the 2-player column absent; the HRE track's
        // English/French/Protestant markers start at 1 in campaigns and 0 in
        // the tutorial.
        if (target === "ottoman") G.majorInfluence![target] = {
            spain: 1, england: 0, protestant: 0,
            ...(G.majorInfluence![target]?.france !== undefined ? {france: 0} : {}),
        };
        if (target === "hre") {
            const nonTutorial = G.scenario === "tutorial" ? 0 : 1;
            G.majorInfluence![target] = {
                ottoman: 3, spain: 1, england: nonTutorial, france: nonTutorial, protestant: nonTutorial,
            };
        }
    }
    G.majorDiplomacyResolved = [];
    // Sieges with no besieging force left are lifted (Rule 15.3).
    for (const def of SPACES) {
        const s = G.spaces[def.id];
        if (s.siege === undefined) {
            continue;
        }
        const besiegers = totalLand(G, def.id, besiegerOwners(G, def.id));
        const defenders = defenderLandCount(G, def.id);
        if (besiegers === 0 || besiegers <= defenders) {
            delete s.siege;
        }
    }
};

const winterVoyages = (G: VQGame, ctx: Ctx): void => {
    returnWorldCaptains(G, ctx);
    G.powers.spain.treasures.push(...(G.spanishTreasureRow ?? []));
    G.spanishTreasureRow = [];
    if (G.espionage) {delete G.espionage.walsingham; delete G.espionage.maryBonusTurn; G.espionage.inspections = [];}
    awardPortugueseTreasures(G, ctx);
};

const winterAging = (G: VQGame, ctx: Ctx): void => {
    // The Virgin Queen bonus: up to 5 VP for years Elizabeth remains unmarried (21.2).
    const elizabeth = G.royals.find((r) => r.id === "elizabeth");
    const virginQueenVp = G.virginQueenVpAwarded ?? 0;
    if (elizabeth !== undefined && royalAvailable(elizabeth) && !elizabeth.married && virginQueenVp < 5) {
        addVp(G, "england", 1);
        G.virginQueenVpAwarded = virginQueenVp + 1;
        pushLog(G, `Elizabeth I remains unmarried: England gains 1 Virgin Queen VP (${G.virginQueenVpAwarded}/5).`);
    }
    // Aging (21.3): a royal at eligibility 0 leaves the marriage pool.
    // Leicester's bonus is the printed exception: while Elizabeth I is in the
    // game and unmarried, he stays in the pool as a 1 every turn.
    const leicesterAnchored = (royal: RoyalDef): boolean => {
        if (royal.id !== "leicester") return false;
        const elizabeth = G.royals.find((candidate) => candidate.id === "elizabeth");
        return elizabeth !== undefined && royalAvailable(elizabeth);
    };
    for (const r of G.royals) {
        if (!royalAvailable(r) || (r.turn ?? 1) > G.year) {
            continue;
        }
        if (leicesterAnchored(r)) {
            r.eligibility = 1;
            continue;
        }
        let next = r.eligibility ?? 0;
        involve(ctx, r.power);
        if (r.gender === "female" || die(ctx) <= 4) {
            next = Math.max(0, next - 1);
        }
        if (next <= 0) {
            r.eligibility = 0;
            r.status = "aged";
            pushLog(G, `${r.name} is no longer eligible to marry.`);
        } else {
            r.eligibility = next;
        }
    }
    // Philip II's prearranged Turn 1 marriage is checked in this phase, before
    // the next year's card draw consumes the penalty marker (21.1).
    settlePrearrangedValoisMarriage(G);
};

const winterScoring = (G: VQGame): void => {
    awardAnnualLocationVp(G);
    settleActivatedMajorVp(G);
};

const winterVictory = (G: VQGame): void => {
    if (!G.royals.some((royal) => royal.id === "elizabeth" && royal.alive)) {
        removeCardFromGame(G, "vq-036");
        removeCardFromGame(G, "vq-home-virgin-queen");
    }
    G.year += 1;
    G.checkVictory = true;
    updateAnnualStandings(G);
    pushLog(G, G.year <= G.endTurn ? `Winter ends. Turn ${G.year} begins.` : `Winter ends. Scenario turn ${G.endTurn} is complete.`);
};

export const updateAnnualStandings = (G: VQGame): void => {
    if (hreReligiousPreferenceEnabled(G) && !G.hreReligiousPreferenceRevealed && hreReligiousVp(G) > 0) {
        const publicVictory = checkVictory(G);
        const secretVictory = checkVictory(G, true);
        if ((secretVictory?.winner === "hre" && publicVictory?.winner !== "hre") ||
            (publicVictory?.reason === "domination" && publicVictory.winner !== "hre" &&
                secretVictory?.reason !== "domination")) {
            G.hreReligiousPreferenceRevealed = true;
            pushLog(G, `Holy Roman reveals religious preference: ${HRE_RELIGIOUS_PREFERENCE_NAMES[G.hreReligiousPreference!].zh} (${hreReligiousVp(G)} VP).`);
        }
    }
    G.vpHistory[String(G.year - 1)] = Object.fromEntries(POWERS.map((p) => [p, powerVp(G, p)]));
};

export const winterRules: Record<WinterStep, (state: VQGame, ctx: Ctx) => void> = {
    cleanup: winterCleanup, ports: winterReturnNaval, quarters: winterQuarters,
    alliances: (state) => {for (const power of POWERS) state.powers[power].allies = [];},
    replacements: winterReplacements, voyages: winterVoyages, influence: winterInfluence,
    league: checkCatholicLeague, marriages: resolveMarriages, aging: winterAging, patronage: resolvePatronage,
    scoring: winterScoring, annual: winterVictory,
};

export const winter = (G: VQGame, ctx: Ctx): void => {
    for (const step of winterSteps) winterRules[step](G, ctx);
};

/**
 * Every automatic victory condition currently met, in resolution order.
 * Rule 25.1 resolves simultaneous conditions by VP, so callers need the whole
 * list rather than only the first hit.
 */
export const automaticVictoryCandidates = (G: VQGame): { winner: Power; reason: VictoryReason }[] => {
    if (G.scenario === "tutorial") {
        return controlledKeys(G, "ottoman").length >= TUTORIAL_POWER_CARDS.ottoman.military
            ? [{winner: "ottoman", reason: "military"}] : [];
    }
    const candidates: { winner: Power; reason: VictoryReason }[] = [];
    if (G.espionage?.catholicRebellionVictory) candidates.push({winner: "spain", reason: "catholicRebellion"});
    const n = protestantSpaceCount(G);
    if (n >= 50) {
        candidates.push({winner: "protestant", reason: "protestantReligious"});
    }
    if (n <= 9) {
        const franceAndScotland = protestantSpacesInArea(G, "france") + protestantSpacesInArea(G, "scotland") +
            protestantOffMapInArea(G, "france") + protestantOffMapInArea(G, "scotland");
        candidates.push({winner: franceAndScotland <= 3 ? "france" : "spain", reason: "catholicReligious"});
    }
    for (const p of POWERS) {
        if (ownerOf(G, p) === undefined || isActivatedMajor(G, p)) continue;
        const keys = p === "protestant" ? protestantKeysOutsideNetherlands(G).length : controlledKeys(G, p).length;
        if (keys >= POWER_INFO[p].autoWinKeys && keys > G.militaryVictoryBaseline[p]) {
            candidates.push({winner: p, reason: "military"});
        }
    }
    return candidates;
};

export const checkImmediateVictory = (G: VQGame, phase?: string): { winner: Power; reason: VictoryReason } | undefined => {
    // Rule 25.1: automatic victories are resolved in the Action Phase.  A key
    // gained during Diplomacy does not end the game unless it is still held
    // when the Action Phase begins.
    if (phase !== undefined && phase !== "action") return undefined;
    if (pendingActionBlock(G) !== undefined) return undefined;
    const candidates = automaticVictoryCandidates(G);
    const winners = [...new Set(candidates.map((c) => c.winner))];
    if (winners.length <= 1) return candidates[0];
    // Rule 25.1: two powers earning automatic victories from the same action
    // are resolved by current VP, then the Standard Victory tie-breaker
    // starting from the last completed turn.
    const best = Math.max(...winners.map((p) => powerVp(G, p)));
    const tied = winners.filter((p) => powerVp(G, p) === best);
    const winner = breakVpTie(G, tied, G.year - 1);
    return candidates.find((c) => c.winner === winner);
};

/** One comparison made while stepping back through the Victory Record Sheet. */
export interface VpTieBreakStep {
    /** Turn whose recorded end-of-turn VP broke (or failed to break) the tie. */
    year: number;
    /** Recorded VP for the powers that were still tied when the turn was read. */
    vp: Partial<Record<Power, number>>;
    /** Powers that remained tied after this comparison. */
    leaders: Power[];
}

export interface VpTieBreak {
    /** Powers tied on the score that triggered the tie-break, in Impulse Order. */
    tied: Power[];
    /** First turn examined (the turn before the one being decided). */
    fromYear: number;
    /** Comparisons that actually narrowed the tie, most recent first. */
    steps: VpTieBreakStep[];
    winner: Power;
    /** `history` when an earlier turn decided it, `impulseOrder` on an unbreakable tie. */
    decidedBy: "history" | "impulseOrder";
}

/**
 * Rule 25.3 tie-breaker.  Compare the tied powers' totals on the previous
 * turn; keep only the leaders and step back one turn at a time until a single
 * power remains.  A turn is only usable when every still-tied power has a
 * recorded total, so a partially filled Victory Record Sheet cannot silently
 * treat a missing total as zero.  Recorded totals exclude unrevealed HRE
 * religious VP (23.5).
 *
 * When the trail reaches the scenario's first turn without breaking the tie,
 * the rules define no further comparison.  Fall back to Impulse Order, the
 * convention the errata adopts for other unresolved ties, so the result stays
 * deterministic and explainable.
 */
export const vpTieBreak = (G: VQGame, tied: Power[], fromYear: number): VpTieBreak => {
    const candidates = [...new Set(tied)];
    let remaining = candidates;
    const steps: VpTieBreakStep[] = [];
    for (let year = fromYear; year >= G.startTurn && remaining.length > 1; year--) {
        const hist = G.vpHistory[String(year)];
        if (hist === undefined || !remaining.every((p) => hist[p] !== undefined)) continue;
        const best = Math.max(...remaining.map((p) => hist[p]!));
        const leaders = remaining.filter((p) => hist[p] === best);
        steps.push({
            year,
            vp: Object.fromEntries(remaining.map((p) => [p, hist[p]!])),
            leaders,
        });
        remaining = leaders;
    }
    const impulseOrder = [...remaining].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b));
    return {
        tied: [...candidates].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b)),
        fromYear,
        steps,
        winner: impulseOrder[0] ?? candidates[0],
        decidedBy: remaining.length === 1 ? "history" : "impulseOrder",
    };
};

export const breakVpTie = (G: VQGame, tied: Power[], fromYear: number): Power =>
    vpTieBreak(G, tied, fromYear).winner;

export const checkVictory = (
    G: VQGame, includeSecretHreVp = false, phase: string | null = G.checkVictory ? null : "action",
): { winner: Power; reason: string } | undefined => {
    if (phase === "action") return checkImmediateVictory(G, phase);
    if (phase !== null || !G.checkVictory) return undefined;
    if (G.scenario === "tutorial") {
        if (powerVp(G, "ottoman") >= 20) return {winner: "ottoman", reason: "standard"};
        if (G.year > G.endTurn) return {winner: "spain", reason: "timeLimit"};
        return undefined;
    }
    const standings = victoryStandings(G, includeSecretHreVp);
    const top = standings[0];
    const second = standings[1];
    // Victory Determination runs after Winter advanced G.year, so the turn
    // just completed is G.year - 1 and the "previous turn" is G.year - 2.
    const tiedWinner = (): Power =>
        breakVpTie(G, standings.filter((s) => s.vp === top.vp).map((s) => s.power), G.year - 2);
    // Rule 25.3 order: check Standard, then Domination, and only then ask
    // whether the final turn has passed.  A power that reaches 25 VP through
    // Winter bonuses in Turn 7 wins a Standard Victory, not a Time Limit one.
    if (top.vp >= 25) {
        return {winner: tiedWinner(), reason: "standard"};
    }
    if (G.year > 4 && top.vp - second.vp >= 5) {
        return {winner: top.power, reason: "domination"};
    }
    if (G.year > G.endTurn) {
        return {winner: tiedWinner(), reason: "timeLimit"};
    }
    return undefined;
};

// --------------------------------------------------------------------------
// Events
// --------------------------------------------------------------------------

export const resolveEvent = (G: VQGame, ctx: Ctx, p: Power, effect: CardDef["effect"]): void => {
    if (effect === undefined) {
        return;
    }
    const effects = Array.isArray(effect) ? effect : [effect];
    for (const [index, event] of effects.entries()) {
        if (index > 0 && deferStep(ctx, {kind: "event", power: p, effect: event})) continue;
        resolveOneEvent(G, ctx, p, event);
    }
};

/** Resolve the subset of official card-table effects with deterministic targets. */
export const resolveOfficialCardEffect = (
    G: VQGame,
    ctx: Ctx,
    p: Power,
    card: CardDef,
    target?: string,
): boolean => {
    const effect = card.officialEffect;
    if (effect === undefined || effect.kind === "manual" || effect.kind === "combat") {
        return false;
    }
    switch (effect.kind) {
        case "conversion": {
            const area = target !== undefined && effect.areas.includes(target as ReligionArea)
                ? target as ReligionArea
                : effect.areas.length === 1 ? effect.areas[0] : undefined;
            if (area === undefined) return false;
            resolveConversions(G, ctx, p, effect.side, area, effect.dice, effect.autoSix, 0,
                {fivesAsSix: effect.fivesAsSix, threesAsFour: effect.threesAsFour});
            return true;
        }
        case "units": {
            if (!effect.placement?.includes("any controlled space")) return false;
            const candidates = SPACES.filter((def) => {
                const state = G.spaces[def.id];
                return state.control === p && !state.unrest && state.siege === undefined;
            }).map((def) => def.id);
            const space = target !== undefined && candidates.includes(target)
                ? target
                : candidates[0];
            if (space === undefined) return false;
            const placed = addLandFromPool(G, space, p, effect.unit, effect.count);
            if (placed > 0) {
                pushLog(G, `${powerLabel(p)} places ${placed} ${effect.unit} unit(s) in ${SPACE_BY_ID[space].name}.`);
            }
            return true;
        }
        case "draw": {
            const drawn = drawCards(G, ctx, p, effect.count);
            pushLog(G, `${powerLabel(p)} draws ${drawn.length} card(s).`);
            return true;
        }
        case "treasure":
            addTreasure(G, ctx, p, effect.count);
            pushLog(G, `${powerLabel(p)} gains ${effect.count} treasure(s).`);
            return true;
        case "vp": {
            const recipient = effect.power ?? p;
            addVp(G, recipient, effect.amount);
            pushLog(G, `${powerLabel(recipient)} gains ${effect.amount} VP.`);
            return true;
        }
        case "unrest": {
            const candidates = SPACES.filter((space) =>
                (effect.areas === undefined || effect.areas.includes(space.area as ReligionArea)) && !G.spaces[space.id].unrest);
            const chosen = shuffle(ctx, candidates.map((space) => space.id)).slice(0, effect.count);
            chosen.forEach((id) => { G.spaces[id].unrest = true; });
            pushLog(G, `Unrest is placed in ${chosen.map((id) => SPACE_BY_ID[id].name).join(", ") || "no eligible spaces"}.`);
            return true;
        }
        default:
            return false;
    }
};

const resolveOneEvent = (G: VQGame, ctx: Ctx, p: Power, e: EventEffect): void => {
    switch (e.kind) {
        case "conversion":
            resolveConversions(G, ctx, p, e.side, e.area, e.dice, e.autoSix, e.unrest ?? 0);
            break;
        case "unrestSpanish": {
            const candidates = SPACES.filter((s) => spaceHomes(s).includes("spain") && !G.spaces[s.id].unrest);
            const picked = shuffle(ctx, candidates.map((s) => s.id)).slice(0, e.count);
            for (const id of picked) {
                G.spaces[id].unrest = true;
                pushLog(G, `Unrest in ${SPACE_BY_ID[id].name}.`);
            }
            break;
        }
        case "unrestArea": {
            const candidates = SPACES.filter((s) => s.area === e.area && !G.spaces[s.id].unrest);
            const picked = shuffle(ctx, candidates.map((s) => s.id)).slice(0, e.count);
            for (const id of picked) {
                G.spaces[id].unrest = true;
                pushLog(G, `Unrest in ${SPACE_BY_ID[id].name}.`);
            }
            break;
        }
        case "draw": {
            const drawn = drawCards(G, ctx, p, e.count);
            pushLog(G, `${powerLabel(p)} draws ${drawn.length} card(s).`);
            break;
        }
        case "treasure":
            addTreasure(G, ctx, p, e.count);
            pushLog(G, `${powerLabel(p)} gains ${e.count} treasure(s).`);
            break;
        case "vp": {
            const target = e.power ?? p;
            if (e.condition === "unmarriedElizabeth") {
                const elizabeth = G.royals.find((r) => r.id === "elizabeth");
                if (elizabeth === undefined || !elizabeth.alive || elizabeth.married) {
                    break;
                }
            }
            if (e.condition === "atWarEngland" && target === "spain" && !atWar(G, "spain", "england")) {
                break;
            }
            if (e.condition === "controlsDutchKeys" && target === "spain") {
                if (!DUTCH_KEYS.every((id) => G.spaces[id].control === "spain")) {
                    break;
                }
            }
            addVp(G, target, e.amount);
            pushLog(G, `${powerLabel(target)} gains ${e.amount} VP.`);
            break;
        }
        case "mercs": {
            const cap = capitalOf(G, p);
            if (cap !== undefined && friendlyControlled(G, p, cap) && !G.spaces[cap].unrest) {
                const placed = addLandFromPool(G, cap, p, "merc", e.count);
                if (placed > 0) {
                    pushLog(G, `${powerLabel(p)} raises ${placed} mercenary unit(s) in ${SPACE_BY_ID[cap].name}.`);
                }
            }
            break;
        }
        case "dowCost":
            G.doWCostEnglandSpain = Math.max(1, G.doWCostEnglandSpain + e.amount);
            pushLog(G, `England-Spain war cost is now ${G.doWCostEnglandSpain} CP.`);
            break;
        case "suez": {
            if (G.suezDone) {
                break;
            }
            const r = die(ctx, 6);
            const scienceBonus = G.powers.ottoman.scienceBonuses.includes("excavation") ? 2 : 0;
            const total = r + G.suezAttempts + scienceBonus;
            G.lastRolls = `Suez Canal attempt: ${r} + ${G.suezAttempts}${scienceBonus ? ` + ${scienceBonus} science` : ""} = ${total}`;
            pushLog(G, G.lastRolls);
            if (total >= 6) {
                G.suezDone = true;
                addVp(G, "ottoman", 2);
                G.powers.ottoman.cardModifier += 1;
                pushLog(G, "The Suez Canal is completed! Ottoman gains 2 VP and +1 card.");
            } else {
                G.suezAttempts += 1;
            }
            break;
        }
        case "armada": {
            const port = ["seville", "corunna"].find((id) => G.spaces[id].control === "spain") ?? "seville";
            const placed = addNavalFromPool(G, port, "spain", "galleon", 2);
            addVp(G, "spain", 1);
            pushLog(G, `The Armada is reinforced with ${placed} galleon(s) in ${SPACE_BY_ID[port].name} (+1 VP).`);
            break;
        }
        case "discard": {
            const hand = losableHandCards(G, p);
            const picked = shuffle(ctx, hand).slice(0, e.count);
            for (const id of picked) {
                removeCardFromHand(G, p, id);
                discardCard(G, p, id, false);
            }
            pushLog(G, `${powerLabel(p)} discards ${picked.length} card(s).`);
            break;
        }
        case "influence": {
            const minor = MINOR_POWERS.find((m) => (G.powers[p].influence[m] ?? 0) < 9) ?? "papacy";
            // Rule 24.5: the Influence track stops at 9; excess influence is lost.
            G.powers[p].influence[minor] = Math.min(9, (G.powers[p].influence[minor] ?? 0) + e.count);
            pushLog(G, `${powerLabel(p)} gains ${e.count} influence with ${minor}.`);
            break;
        }
        default:
            break;
    }
};

export const patronTaken = (G: VQGame, id: string): boolean =>
    POWERS.some((p) => G.powers[p].patrons.includes(id));

// --------------------------------------------------------------------------
// Legal action targets (map highlighting)
// --------------------------------------------------------------------------

/**
 * The board's action modes.  Every entry mirrors one `moves.ts` move; the UI
 * calls `legalTargets` with the currently selected mode to highlight only the
 * spaces that the current step can legally act on.
 */
export type LegalTargetMode =
    | "inspect" | "recruitRegular" | "recruitMerc" | "recruitCav"
    | "buildGalley" | "buildGalleon" | "buildRacebuilt" | "buildCorsair"
    | "moveLand" | "moveNaval" | "navalTransport" | "spring"
    | "control" | "assault" | "buildFortress" | "rebellion";

/** All land-space ids known to the running game, in scenario order. */
const legalTargetSpaceIds = (G: VQGame): string[] => Object.keys(G.spaces);

/** Rule 17.2 recruitment: mirrors the body of the `recruit` move. */
const canRecruitAt = (G: VQGame, p: Power, id: string, kind: "regular" | "merc" | "cav"): boolean => {
    const s = G.spaces[id];
    const def = SPACE_BY_ID[id];
    if (s === undefined || def === undefined) return false;
    const cost = kind === "regular" ? 2 : 1;
    if (G.powers[p].cp < cost) return false; // `spend()` in `recruit`.
    const homes = spaceHomes(def);
    // Tutorial seam: Spain may recruit in an HRE home when the HRE is its tutorial ally.
    if (G.scenario === "tutorial" && p === "spain" && G.tutorialHreAlly === "spain" && homes.includes("hre")) {
        return s.control === "hre" && !s.unrest && s.siege === undefined && kind !== "cav";
    }
    // Rule 24: regulars may be raised in an allied minor's home.
    const minorHome = homes.find((h) => !isPower(h) && h !== "independent" && G.powers[p].alliedMinors.includes(h as never));
    if (minorHome !== undefined) {
        return kind === "regular" && s.control === minorHome && !s.unrest && !spaceHasEnemyLand(G, p, id) &&
            landForceCountController(G, minorHome) < (MINOR_REGULAR_LIMITS[minorHome] ?? 12);
    }
    // Rule 17.2: a controlled home space not occupied by enemy units.
    if (s.control !== p || s.unrest || spaceHasEnemyLand(G, p, id)) return false;
    const spanishDutchHome = G.dutchSpanishHome === true && p === "spain" && isDutchTwoColorSpace(def);
    if (!homes.includes(p) && !spanishDutchHome && !spaceTreatsAsHome(G, def, p)) return false;
    if (kind === "cav" && p !== "ottoman") return false;
    if (kind === "merc" && p === "ottoman") return false;
    if (p === "ottoman" && (id === "algiers" || id === "tripoli")) return false;
    if (p === "spain" && (id === "oran" || id === "malta")) return false;
    // Rule 17.2(c): Spain may only build Walloon regulars in the Netherlands.
    if (!canBuildInNetherlands(G, p, def, kind)) return false;
    // Rule 17.1: regulars, mercenaries and Ottoman cavalry share one pool;
    // the Protestant pool is split between Huguenot and Dutch counters.
    if (p === "protestant") {
        const origin = protestantOriginForSpace(id);
        if (protestantLandCountByOrigin(G, origin) >= PROTESTANT_LAND_LIMITS[origin]) return false;
    } else if (landForceCount(G, p) >= REGULAR_LIMITS[p]) return false;
    return true;
};

/** Rule 16.7 naval construction: mirrors the body of the `buildNaval` move. */
const canBuildNavalAt = (G: VQGame, p: Power, port: string, kind: NavalKind): boolean => {
    const s = G.spaces[port];
    const def = SPACE_BY_ID[port];
    if (s === undefined || def === undefined || !isPort(port) || isInlandPort(port)) return false;
    const cost = kind === "corsair" ? 1 : 2;
    if (G.powers[p].cp < cost) return false;
    const homes = spaceHomes(def);
    const minorHome = homes.find((h) => !isPower(h) && h !== "independent" && G.powers[p].alliedMinors.includes(h as never));
    if (minorHome !== undefined) {
        if (s.control !== minorHome || s.unrest || spaceHasEnemyLand(G, p, port)) return false;
    } else {
        if (s.control !== p || s.unrest || spaceHasEnemyLand(G, p, port)) return false;
        const spanishDutchHome = G.dutchSpanishHome === true && p === "spain" && isDutchTwoColorSpace(def);
        if (!homes.includes(p) && !spanishDutchHome && !spaceTreatsAsHome(G, def, p)) return false;
    }
    if (kind === "racebuilt" && p !== "england") return false;
    if (kind === "corsair" && p !== "ottoman") return false;
    if (kind === "galley" && !["ottoman", "spain", "france", "hre"].includes(p)) return false;
    if (kind === "galleon" && !["spain", "england", "france", "protestant"].includes(p)) return false;
    if (p === "ottoman" && kind === "galley" && (port === "algiers" || port === "tripoli")) return false;
    // Rule 17.3 plus card FAQ #109: Spain may never build galleys or galleons
    // in the Netherlands religious struggle area, even after Union of Arras.
    if (p === "spain" && (kind === "galley" || kind === "galleon") && def.area === "netherlands") return false;
    // Rule 17.1/17.3: every ship type and the rebuild delay share one pool.
    if (minorHome === undefined) {
        if (p === "protestant") {
            const origin = protestantOriginForSpace(port);
            if (protestantNavalCountByOrigin(G, origin) >= PROTESTANT_NAVAL_LIMITS[origin]) return false;
        } else if (navalPoolUsed(G, p) >= NAVAL_LIMITS[p]) return false;
    }
    if (kind === "galleon" && !portZones(port).some((z) =>
        z === "atlanticOcean" || z === "englishChannel" || z === "northSea" || z === "irishSea" || z === "bayOfBiscay")) {
        return false;
    }
    if (minorHome !== undefined && navalPoolUsed(G, minorHome) >= (MINOR_NAVAL_LIMITS[minorHome] ?? 4)) {
        return false;
    }
    return true;
};

/** Rule 17.2 fortress construction: mirrors the body of `buildFortress`. */
const canBuildFortressAt = (G: VQGame, p: Power, id: string): boolean => {
    const s = G.spaces[id];
    const def = SPACE_BY_ID[id];
    if (s === undefined || def === undefined) return false;
    if (G.powers[p].cp < 2) return false;
    // Rule 17.5: the space must be a controlled, unfortified home space of the
    // building power.  Rule 24.3 grants allies no fortress building in an
    // active minor's home spaces.
    if (def.kind !== "open" || s.fortress || s.control !== p) return false;
    if (s.unrest) return false;
    // Rule 17.5: "not occupied by enemy units".  Keep this in step with the
    // `buildFortress` guard so the map never highlights an illegal target.
    if (spaceHasEnemyLand(G, p, id)) return false;
    if (!spaceHomes(def).includes(p) && !spaceTreatsAsHome(G, def, p)) return false;
    return true;
};

/** Rule 15.2 assault: mirrors the body of the `assault` move. */
const canAssaultAt = (G: VQGame, p: Power, id: string): boolean => {
    const s = G.spaces[id];
    if (s === undefined || s.siege === undefined || !besiegerOwners(G, id).includes(p)) return false;
    if (s.siege.sinceImpulse >= G.impulse) return false; // rule 15.1: one impulse of siege first
    // Rule 15.1: "A space may only be subjected to one assault in a single
    // impulse."
    if (s.siege.assaultedIn?.impulse === G.impulse) return false;
    if (!hasLOC(G, p, id)) return false;
    // Rule 16.7: the inland-waterway link blocks an assault unless the
    // attacker holds the North Sea (or plays #10).
    const link = inlandPortLink(id);
    if (link !== undefined && G.spaces[link]?.control === s.control &&
        navalCount(G.seaZones.northSea.naval[p]) === 0 && !G.powers[p].cards.includes("vq-010")) return false;
    if (!navalBlockadeSatisfied(G, p, id)) return false;
    if (G.powers[p].cp < 1) return false;
    return true;
};

/** Rule 10.6: the capital a Spring Deployment may start from. */
const canSpringFrom = (G: VQGame, p: Power, from: string): boolean => {
    if (G.springDone.includes(p)) return false;
    const s = G.spaces[from];
    if (s === undefined || !capitalSpacesFor(G, p).includes(from)) return false;
    if (s.control !== p && !friendlyControlled(G, p, from)) return false;
    return landCount(s.land[p]) > 0;
};

/**
 * Rule 10.6: a sea zone may not be crossed during Spring Deployment while any
 * other major power has naval units in one of its ports, even an ally's.
 * Units loaned to the deploying power are already stacked as that power's
 * units (the `loanedNaval` record tracks their return), so they do not block.
 */
export const springSeaCrossingBlocked = (G: VQGame, p: Power, zone: SeaZoneID): boolean =>
    zonePorts(zone).some((port) => ownersWithNaval(G, port).some((owner) => isPower(owner) && owner !== p));

/**
 * Rule 10.6 destinations: trace a path of any length from the capital,
 * crossing at most one sea zone, with no passes, unrest, foreign units or
 * foreign leaders on the path.  Mirrors the BFS in `springDeploy`.
 */
export const springTargetsFrom = (G: VQGame, p: Power, from: string, unitCount?: number): Set<string> => {
    const out = new Set<string>();
    const source = G.spaces[from]?.land[p];
    if (source === undefined || landCount(source) === 0) return out;
    const pathSpaceAllowed = (id: string): boolean => {
        const state = G.spaces[id];
        if (state === undefined || !friendlyControlled(G, p, id) || state.unrest) return false;
        if (ownersWithLand(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        if (G.scenario === "tutorial") return tutorialSpaceAllowed(id);
        if (ownersWithNaval(G, id).some((owner) => !friendlyController(G, p, owner))) return false;
        return state.leaders.every((leader) => {
            const def = LEADER_BY_ID[leader];
            return def === undefined || friendlyController(G, p, def.power);
        });
    };
    const canCrossSea = (unitCount ?? landCount(source)) <= 5;
    const seen = new Set<string>([`${from}:false`]);
    const queue: {id: string; crossedSea: boolean}[] = [{id: from, crossedSea: false}];
    while (queue.length > 0) {
        const current = queue.shift() as {id: string; crossedSea: boolean};
        for (const neighbor of landNeighbors(current.id)) {
            if (neighbor.pass || !pathSpaceAllowed(neighbor.id)) continue;
            const key = `${neighbor.id}:${current.crossedSea}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.add(neighbor.id);
            queue.push({id: neighbor.id, crossedSea: current.crossedSea});
        }
        if (current.crossedSea || !canCrossSea) continue;
        for (const zone of portZones(current.id)) {
            // Other major powers' naval units in the zone's ports block the
            // crossing even when allied (10.6).
            if (G.scenario === "tutorial") {
                if (zonePorts(zone).some((port) => ownersWithNaval(G, port).some((owner) => owner !== p)) ||
                    ownersWithNaval(G, zone).some((owner) => owner !== p)) continue;
            } else {
                if (springSeaCrossingBlocked(G, p, zone)) continue;
                if (ownersWithNaval(G, zone).some((owner) => !friendlyController(G, p, owner))) continue;
            }
            for (const port of zonePorts(zone)) {
                if (port === current.id || !pathSpaceAllowed(port)) continue;
                const key = `${port}:true`;
                if (seen.has(key)) continue;
                seen.add(key);
                out.add(port);
                queue.push({id: port, crossedSea: true});
            }
        }
    }
    out.delete(from); // `springDeploy` rejects a zero-length redeployment.
    return out;
};

/**
 * Rule 9.5 "Spanish Units Entering Ireland or Scotland": true for a home space
 * of the minor powers Ireland and Scotland, the two spaces Spain is barred
 * from while the England-Spain DOW cost is above 3 CP.
 */
export const isIrishOrScottishHome = (space: string): boolean => {
    const def = SPACE_BY_ID[space];
    return def !== undefined && spaceHomes(def).some((home) => home === "ireland" || home === "scotland");
};

/**
 * Rule 9.5: "Spanish units may not enter a home space for the minor powers
 * Ireland and Scotland at the start of the game for any reason.  However, once
 * the cost of a DOW between England and Spain drops to 3 CP or less, Spain may
 * move land and naval units into home spaces for these two powers."  The gate
 * is the live DOW cost, not the war state: a Spanish war declared at 5 CP does
 * not by itself open these spaces.
 */
export const spanishEntryRestricted = (G: VQGame, p: Power, space: string): boolean =>
    p === "spain" && isIrishOrScottishHome(space) && warCost(G, "spain", "england") > 3;

/**
 * Rule 9.5 immediate war trigger: "A Spanish unit entering one of these spaces
 * is an immediate war trigger."  It runs only for a legal entry (one the cost
 * has already opened), so it never rescues a move the restriction forbids.
 */
export const triggerSpanishEntryWar = (G: VQGame, p: Power, space: string, ctx?: Ctx): void => {
    if (p !== "spain" || !isIrishOrScottishHome(space) || atWar(G, "spain", "england")) return;
    setWar(G, "spain", "england", ctx);
};

/** Rule 5.2 land movement: mirrors the destination checks in `moveLand`. */
export const canMoveLandTo = (G: VQGame, p: Power, from: string, to: string, selectedOwner?: Controller): boolean => {
    const src = G.spaces[from];
    const dst = G.spaces[to];
    if (src === undefined || dst === undefined || from === to) return false;
    if (!landNeighbors(from).some((n) => n.id === to)) return false;
    const unitPowers = (Object.keys(src.land) as Controller[])
        .filter((owner) => (selectedOwner === undefined || selectedOwner === owner) && friendlyController(G, p, owner) && landCount(src.land[owner]) > 0);
    // Rule 13.1: one or more army leaders may also move without land units.
    const leaderOnly = src.leaders.some((id) => leaderIsArmy(id) &&
        friendlyController(G, p, LEADER_BY_ID[id].power));
    if (unitPowers.length === 0 && !leaderOnly) return false;
    const defTo = SPACE_BY_ID[to];
    if (spanishEntryRestricted(G, p, to)) return false;
    const cost = passBetween(from, to) ? 2 : 1;
    if (G.powers[p].cp < cost) return false;
    const destinationChecks = (unitPower: Controller): boolean => {
        // Rule 23.1: Morisco units may never move more than 2 spaces from Granada.
        if (p === "ottoman" && unitPower === "ottoman" && G.morisco?.space === from &&
            (landDistance("granada", to) ?? Number.POSITIVE_INFINITY) > 2) return false;
        if (!hasUnblockedLandAt(G, unitPower, from)) return false;
        // Units inside a besieged fortress may not march out; nor may the
        // besiegers leave in the impulse they closed the siege (rule 13.1).
        if (spaceHasEnemyLand(G, p, from) && src.siege !== undefined && !besiegerOwners(G, from).includes(p)) return false;
        if (src.siege?.by === p && src.siege.sinceImpulse >= G.impulse) return false;
        const declaresWar = (p === "england" && defTo?.area === "netherlands" && dst.control === "spain") ||
            (p === "spain" && dst.control === "england" && spaceHomes(defTo).some((home) => home === "ireland" || home === "scotland"));
        const canEnter = declaresWar || friendlyControlled(G, p, to) || dst.control === "independent" ||
            (isPower(dst.control) ? atWar(G, p, dst.control) : atWarWithMinor(G, p, dst.control as MinorPower));
        // Rule 13.1: independent regulars in an independent key never prevent
        // the entry of a formation, so they are not blockers.
        const otherUnits = ownersWithLand(G, to).filter((owner) => !friendlyController(G, p, owner) && owner !== "independent");
        // Rule 13.1: entering a space holding another power's units requires
        // every one of those units to be an enemy (at war).
        const allEnemies = otherUnits.every((owner) =>
            isPower(owner) ? atWar(G, p, owner) : atWarWithMinor(G, p, owner as MinorPower));
        if (!canEnter && (G.scenario === "tutorial" || otherUnits.length === 0 || !allEnemies)) return false;
        return true;
    };
    if (unitPowers.length > 0) return unitPowers.some(destinationChecks);
    // A leader-only move uses its own power for the destination checks.
    return destinationChecks(selectedOwner ?? p);
};

/** Rule 16.1 naval movement: mirrors the destination checks in `moveNaval`. */
export const canMoveNavalTo = (G: VQGame, p: Power, from: string, to: string): boolean => {
    if (!isSeaZone(from) && G.spaces[from] === undefined) return false;
    if (!isSeaZone(to) && G.spaces[to] === undefined) return false;
    if (!navalAdjacent(from, to)) return false;
    if (isInlandPort(from) || isInlandPort(to)) return false;
    const stack = isSeaZone(from) ? G.seaZones[from as SeaZoneID].naval[p] : G.spaces[from].naval[p];
    const armadaHere = p === "spain" && G.armada?.location === from;
    if (navalCount(stack) === 0 && !armadaHere) return false;
    // Rule 16.1: a stack that lost a naval combat earlier in the impulse may
    // not take a Naval Move.
    if (G.lostNavalCombatImpulse?.impulse === G.impulse && G.lostNavalCombatImpulse.owners.includes(p)) return false;
    if (G.spaces[to] !== undefined) {
        // Rule 9.5 bars a Spanish port entry in Ireland/Scotland, ally-owned or
        // enemy-held alike, until the England-Spain DOW cost is 3 CP or less.
        if (spanishEntryRestricted(G, p, to)) return false;
        const enemyNaval = ownersWithNaval(G, to).some((c) => isPower(c) && atWar(G, p, c));
        if (G.spaces[to].control !== p && !enemyNaval) return false;
    }
    // Each Naval Move action costs 1 CP, including a second action this impulse.
    if (G.powers[p].cp < 1) return false;
    const destinationHadEnemy = ownersWithNaval(G, to).some((owner) => !friendlyController(G, p, owner));
    if (stack === undefined && destinationHadEnemy) return false;
    return true;
};

/** Rule 16.3 naval transport: the sea zones reachable as the first leg. */
const transportZonesFrom = (G: VQGame, p: Power, from: string): Set<string> => {
    const out = new Set<string>();
    if (G.navalTransportImpulse === G.impulse) return out; // one formation per impulse
    const s = G.spaces[from];
    if (s === undefined || landCount(s.land[p]) === 0 || !isPort(from)) return out;
    if (s.siege !== undefined && s.siege.by !== p) return out;
    if (isInlandPort(from)) {
        // Rule 16.7: the inland leg is a direct 1 CP move through the North Sea
        // while the linked port (Flushing/Brielle) is controlled.
        const link = inlandPortLink(from);
        if (link !== undefined && G.spaces[link]?.control === p && G.powers[p].cp >= 1 &&
            navalCount(G.seaZones.northSea.naval[p]) > 0) {
            out.add("northSea");
        }
        return out;
    }
    if (G.powers[p].cp < 2) return out; // one sea zone costs 2 CP
    for (const zone of portZones(from)) {
        if (navalCount(G.seaZones[zone].naval[p]) > 0) out.add(zone);
    }
    return out;
};

/**
 * Return the space ids (and, for `moveNaval`/`navalTransport`, sea-zone ids)
 * that `mode` can legally act on for the current step.
 *
 * Movement modes follow the "choose origin, then target" flow: with no
 * `from` they return the legal origins, with a `from` the legal destinations.
 * The function is pure and allocation-light so the board may call it on every
 * render.  Global response windows and storm/harem restrictions are honoured
 * through the same `moveError` policy the moves themselves use.
 */
export const legalTargets = (
    G: VQGame,
    me: Power | undefined,
    mode: LegalTargetMode | string,
    from?: string | null,
): Set<string> => {
    const targets = new Set<string>();
    if (mode === "inspect") return targets; // nothing to highlight
    // Only the active power may act; stale seats and spectators get no targets.
    if (me === undefined || G.powers[me] === undefined || me !== G.activePower) return targets;
    const origin = from === undefined || from === null || from === "" ? null : from;
    const moveAllowed = (move: string, args: unknown): boolean => moveError(G, move, args) === undefined;

    switch (mode) {
        case "recruitRegular":
        case "recruitMerc":
        case "recruitCav": {
            const kind = mode === "recruitRegular" ? "regular" : mode === "recruitMerc" ? "merc" : "cav";
            for (const id of legalTargetSpaceIds(G)) {
                if (canRecruitAt(G, me, id, kind) && moveAllowed("recruit", {space: id, kind})) targets.add(id);
            }
            return targets;
        }
        case "buildGalley":
        case "buildGalleon":
        case "buildRacebuilt":
        case "buildCorsair": {
            const kind: NavalKind = mode === "buildGalley" ? "galley" :
                mode === "buildGalleon" ? "galleon" : mode === "buildRacebuilt" ? "racebuilt" : "corsair";
            for (const id of legalTargetSpaceIds(G)) {
                if (canBuildNavalAt(G, me, id, kind) && moveAllowed("buildNaval", {port: id, kind})) targets.add(id);
            }
            return targets;
        }
        case "buildFortress": {
            for (const id of legalTargetSpaceIds(G)) {
                if (canBuildFortressAt(G, me, id) && moveAllowed("buildFortress", {space: id})) targets.add(id);
            }
            return targets;
        }
        case "control": {
            // Rule 12: exactly the `canControlSpace` check; the move itself
            // also charges 1 CP (see `controlSpace`).
            for (const id of legalTargetSpaceIds(G)) {
                if (canControlSpace(G, me, id).ok) targets.add(id);
            }
            return targets;
        }
        case "assault": {
            for (const id of legalTargetSpaceIds(G)) {
                if (canAssaultAt(G, me, id) && moveAllowed("assault", {space: id})) targets.add(id);
            }
            return targets;
        }
        case "rebellion": {
            // Rule 20.10: the Reformed rebellion in France/the Netherlands.
            if (me !== "protestant" || G.powers[me].cp < 2) return targets;
            for (const id of rebellionTargets(G)) {
                if (moveAllowed("rebellion", {space: id, cp: 2})) targets.add(id);
            }
            return targets;
        }
        case "spring": {
            if (origin === null) {
                for (const capital of capitalSpacesFor(G, me)) {
                    if (canSpringFrom(G, me, capital) && moveAllowed("springDeploy", {from: capital})) {
                        targets.add(capital);
                    }
                }
                return targets;
            }
            if (!canSpringFrom(G, me, origin) || !moveAllowed("springDeploy", {from: origin})) return targets;
            for (const id of springTargetsFrom(G, me, origin)) {
                if (moveAllowed("springDeploy", {from: origin, to: id})) targets.add(id);
            }
            return targets;
        }
        case "moveLand": {
            if (origin === null) {
                // Origins: a friendly controller (self or ally) has land units.
                if (G.powers[me].cp < 1) return targets;
                for (const id of legalTargetSpaceIds(G)) {
                    const s = G.spaces[id];
                    if (s === undefined) continue;
                    const movable = (Object.keys(s.land) as Controller[]).filter((owner) =>
                        friendlyController(G, me, owner) && landCount(s.land[owner]) > 0 &&
                        hasUnblockedLandAt(G, owner, id));
                    if (movable.length === 0) continue;
                    if (spaceHasEnemyLand(G, me, id) && s.siege !== undefined && !besiegerOwners(G, id).includes(me)) continue;
                    if (!moveAllowed("moveLand", {from: id})) continue;
                    targets.add(id);
                }
                return targets;
            }
            if (G.powers[me].cp < 1) return targets;
            for (const neighbor of landNeighbors(origin)) {
                if (canMoveLandTo(G, me, origin, neighbor.id) && moveAllowed("moveLand", {from: origin, to: neighbor.id})) {
                    targets.add(neighbor.id);
                }
            }
            return targets;
        }
        case "moveNaval": {
            const canSailNow = G.powers[me].cp >= 1;
            if (!canSailNow || !moveAllowed("moveNaval", {})) return targets;
            if (origin === null) {
                // Origins: sea zones and ports holding this power's naval units.
                for (const zone of SEA_ZONES) {
                    if (navalCount(G.seaZones[zone.id].naval[me]) > 0) targets.add(zone.id);
                }
                for (const id of legalTargetSpaceIds(G)) {
                    const s = G.spaces[id];
                    if (s === undefined || isInlandPort(id)) continue;
                    if (navalCount(s.naval[me]) > 0) targets.add(id);
                }
                const armada = G.armada?.location;
                if (me === "spain" && armada !== undefined && !isInlandPort(armada) &&
                    (isSeaZone(armada) || G.spaces[armada] !== undefined)) {
                    targets.add(armada);
                }
                return targets;
            }
            const candidates = new Set<string>();
            if (isSeaZone(origin)) {
                for (const zone of SEA_ZONE_BY_ID[origin].adjacent) candidates.add(zone);
                for (const port of zonePorts(origin as SeaZoneID)) candidates.add(port);
            } else {
                for (const zone of portZones(origin)) candidates.add(zone);
            }
            for (const id of candidates) {
                if (canMoveNavalTo(G, me, origin, id) && moveAllowed("moveNaval", {from: origin, to: id})) targets.add(id);
            }
            return targets;
        }
        case "navalTransport": {
            if (!moveAllowed("navalTransport", origin === null ? {} : {from: origin})) return targets;
            if (origin === null) {
                // Origins: ports holding this power's land units.
                for (const id of legalTargetSpaceIds(G)) {
                    if (transportZonesFrom(G, me, id).size > 0) targets.add(id);
                }
                return targets;
            }
            for (const zone of transportZonesFrom(G, me, origin)) targets.add(zone);
            return targets;
        }
        default:
            return targets;
    }
};
