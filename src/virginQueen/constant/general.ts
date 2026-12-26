import type {CardEffect as OfficialCardEffect} from "../data/types";

/**
 * Virgin Queen: Wars of Religion ~ 1559-1598
 *
 * Core types for the six-power, card-driven game. The rulebook supplied with the
 * project ("vq_rules_final_lo-res.pdf") contains the rules but not the scenario
 * book, the map, or the 112-card deck, so the map and deck in this module are a
 * curated reconstruction (see VIRGIN_QUEEN.md).
 */

export const POWERS = [
    "ottoman",
    "spain",
    "england",
    "france",
    "hre",
    "protestant",
] as const;

export type Power = typeof POWERS[number];

export type ScenarioID = "campaign" | "tournament" | "tutorial";

export const POWER_INDEX: Record<Power, number> = {
    ottoman: 0,
    spain: 1,
    england: 2,
    france: 3,
    hre: 4,
    protestant: 5,
};

export const powerAt = (playerID: string | null | undefined): Power => {
    const idx = Number(playerID);
    return POWERS[Number.isFinite(idx) && idx >= 0 && idx < POWERS.length ? idx : 0];
};

export const isPower = (value: string): value is Power =>
    (POWERS as readonly string[]).includes(value);

/**
 * Physical land-counter limits (points) for each major power.  Regulars,
 * mercenaries and Ottoman cavalry describe the two sides of the same
 * counters (rule 5.3), so `landForceCount` sums all three against this one
 * pool instead of tracking a separate mercenary or cavalry allowance.
 */
export const REGULAR_LIMITS: Record<Power, number> = {
    ottoman: 39,
    spain: 42,
    england: 25,
    france: 32,
    hre: 29,
    protestant: 48,
};

/**
 * Physical naval counters per major power (rule 5.4).  Most powers' ships are
 * two-sided — galley/corsair for the Ottoman, galley/galleon for Spain and
 * France, galleon/race-built for England — so every ship type draws from the
 * same pool of `NAVAL_LIMITS` counters.
 */
export const NAVAL_LIMITS: Record<Power, number> = {
    ottoman: 9,
    spain: 7,
    england: 6,
    france: 4,
    hre: 1,
    protestant: 4,
};

/** Rule 23.6: the Protestant force pool is split between Huguenot and Dutch counters. */
export type ProtestantOrigin = "huguenot" | "dutch";

export const PROTESTANT_LAND_LIMITS: Record<ProtestantOrigin, number> = {
    huguenot: 24,
    dutch: 24,
};

export const PROTESTANT_NAVAL_LIMITS: Record<ProtestantOrigin, number> = {
    huguenot: 2,
    dutch: 2,
};

/**
 * Rule 17.2(c): "the only unit which the Spanish player may build in the
 * Netherlands Religious Struggle area are Walloons.  The three Walloon regular
 * counters represent a special subset of the Spanish force pool. ... they can
 * only be constructed in spaces in the Netherlands, and they are the only
 * Spanish units that can be constructed in the Netherlands."
 *
 * The Walloon counters are ordinary Spanish regulars for play purposes, so the
 * engine tracks the three counters as a separate build allowance rather than a
 * new unit type.
 */
export const WALLOON_LIMIT = 3;

/**
 * Minor-power force-pool caps from the printed counter mix (Rule 24.3).
 *
 * Every minor regular is a two-sided 1/2 counter, so a power with two pieces
 * can field at most four regulars and Venice/Ireland (three pieces) at most
 * six.  These are the physical limits; they replace the old placeholder of
 * twelve regulars for every minor.  Scotland and Ireland have no ship
 * counters at all, so their naval allowance is zero rather than the old
 * two-counter proxy.
 */
export const MINOR_REGULAR_LIMITS: Record<string, number> = {
    scotland: 4,
    ireland: 6,
    portugal: 4,
    papacy: 4,
    venice: 6,
};

export const MINOR_NAVAL_LIMITS: Record<string, number> = {
    scotland: 0,
    ireland: 0,
    portugal: 2,
    papacy: 1,
    venice: 4,
};

export const POWER_NAMES: Record<Power, { en: string; zh: string; short: string }> = {
    ottoman: {en: "Ottoman Empire", zh: "奥斯曼帝国", short: "Ottoman"},
    spain: {en: "Spain", zh: "西班牙", short: "Spain"},
    england: {en: "England", zh: "英格兰", short: "England"},
    france: {en: "France", zh: "法国", short: "France"},
    hre: {en: "Holy Roman Empire", zh: "神圣罗马帝国", short: "Holy Roman"},
    protestant: {en: "Protestants", zh: "新教联盟", short: "Protestant"},
};

export const POWER_COLORS: Record<Power, string> = {
    ottoman: "#1b5e20",
    spain: "#e0b42a",
    england: "#c62828",
    france: "#1a3f8f",
    hre: "#2b2b2b",
    protestant: "#ef7d1a",
};

export type MinorPower = "ireland" | "papacy" | "portugal" | "scotland" | "venice";
export type Independent = "independent";

export const MINOR_POWERS: MinorPower[] = [
    "scotland",
    "ireland",
    "portugal",
    "papacy",
    "venice",
];

export type Controller = Power | MinorPower | Independent;

export const MINOR_NAMES: Record<MinorPower | Independent, { en: string; zh: string }> = {
    scotland: {en: "Scotland", zh: "苏格兰"},
    ireland: {en: "Ireland", zh: "爱尔兰"},
    portugal: {en: "Portugal", zh: "葡萄牙"},
    papacy: {en: "Papacy", zh: "教宗国"},
    venice: {en: "Venice", zh: "威尼斯"},
    independent: {en: "Independent", zh: "独立"},
};

export const CONTROLLER_COLORS: Record<Controller, string> = {
    ...POWER_COLORS,
    scotland: "#4fc3f7",
    ireland: "#66bb6a",
    portugal: "#6d1b1b",
    papacy: "#8e24aa",
    venice: "#ec407a",
    independent: "#9e9e9e",
};

export type VQLocale = "en" | "zh_CN";

/** Picks the active locale's display name from a bilingual data entry. */
export const localizedName = (
    entry: {name: string; nameZh?: string},
    locale: VQLocale = "zh_CN",
): string => locale === "en" ? entry.name : (entry.nameZh ?? entry.name);

export const powerName = (p: Power, locale: VQLocale = "zh_CN"): string => {
    // Panels occasionally receive a stale or unexpected controller during a
    // pending event; echo the raw value instead of crashing the whole board.
    const entry = POWER_NAMES[p];
    if (entry === undefined) return String(p);
    return entry[locale === "en" ? "en" : "zh"];
};

/** Compact power label for dense rows: the English short form, or the Chinese name. */
export const powerShortName = (p: Power, locale: VQLocale = "zh_CN"): string => {
    const entry = POWER_NAMES[p];
    if (entry === undefined) return String(p);
    return locale === "en" ? entry.short : entry.zh;
};

export const minorName = (m: MinorPower | Independent, locale: VQLocale = "zh_CN"): string => {
    const entry = MINOR_NAMES[m];
    if (entry === undefined) return String(m);
    return entry[locale === "en" ? "en" : "zh"];
};

export const controllerName = (c: Controller, locale: VQLocale = "zh_CN"): string =>
    isPower(c) ? powerName(c, locale) : minorName(c as MinorPower | Independent, locale);

export type Religion = "catholic" | "protestant";
export type HreReligiousPreference = Religion | "balanced";
export const HRE_RELIGIOUS_PREFERENCE_NAMES: Record<HreReligiousPreference, { en: string; zh: string }> = {
    catholic: {en: "Catholic", zh: "天主教"},
    protestant: {en: "Protestant", zh: "新教"},
    balanced: {en: "Balanced", zh: "平衡"},
};
export const hreReligiousPreferenceName = (
    pref: HreReligiousPreference,
    locale: VQLocale = "zh_CN",
): string => {
    const entry = HRE_RELIGIOUS_PREFERENCE_NAMES[pref];
    if (entry === undefined) return String(pref);
    return entry[locale === "en" ? "en" : "zh"];
};
export type ReligionArea = "england" | "scotland" | "netherlands" | "france";

export const RELIGION_AREAS: ReligionArea[] = [
    "england",
    "scotland",
    "netherlands",
    "france",
];

export const AREA_NAMES: Record<ReligionArea, { en: string; zh: string }> = {
    england: {en: "England", zh: "英格兰"},
    scotland: {en: "Scotland", zh: "苏格兰"},
    netherlands: {en: "Netherlands", zh: "尼德兰"},
    france: {en: "France", zh: "法国"},
};

export const areaName = (area: ReligionArea, locale: VQLocale = "zh_CN"): string => {
    const entry = AREA_NAMES[area];
    if (entry === undefined) return String(area);
    return entry[locale === "en" ? "en" : "zh"];
};

export interface LandStack {
    regular: number;
    merc: number;
    cav: number;
    /** Walloon Guards are ordinary Spanish regulars, tracked as a subset. */
    walloon?: number;
    /**
     * Counter provenance (rule 23.6 split pools, rule 9.2 loans).  Absent
     * means the whole stack belongs to the controller; for an unmarked
     * Protestant stack the legacy origin is inferred from the current space.
     */
    sources?: LandSource[];
}

export type LandKind = "regular" | "merc" | "cav";
export type NavalKind = "galley" | "galleon" | "racebuilt" | "corsair";

export interface NavalStack {
    galley: number;
    galleon: number;
    racebuilt: number;
    corsair: number;
    /** Counter provenance; absent means the stack belongs to its controller. */
    sources?: NavalSource[];
}

export interface LandSource {
    owner: Controller;
    origin?: ProtestantOrigin;
    regular: number;
    merc: number;
    cav: number;
}

export interface NavalSource {
    owner: Controller;
    origin?: ProtestantOrigin;
    galley: number;
    galleon: number;
    racebuilt: number;
    corsair: number;
}

/** Surviving members of a formation that lost a field battle this impulse. */
export interface LostBattleFormation {
    owner: Controller;
    space: string;
    units: LandStack;
    leaders: string[];
}

/**
 * Rule 18.5 step 4: after the conversion dice are rolled the power taking the
 * conversions may cancel one Unrest marker by reducing a rolled "6" to a "5".
 * The choice is resolved before the major/minor conversions are allocated, so
 * it can change whether one conversion may enter a space with a Catholic unit
 * or Jesuit.
 */
export interface PendingConversion {
    power: Power;
    side: Religion;
    /** Primary area; use `areas` when the batch spans more than one area. */
    area: ReligionArea;
    /** All areas this batch may convert in (e.g. Edmund Campion: England and Scotland). */
    areas?: ReligionArea[];
    /** Adjusted dice values after Belgic Confession / Iconoclastic Fury. */
    dice: number[];
    extraUnrest: number;
    unrestOnOnes: boolean;
    /**
     * Rule 18.5 steps 5-7 interactive state, created after the Step 4 nullify
     * decision (or directly for a batch without a Step 4 choice).
     */
    allocation?: {
        /** A 6 that still has to be saved for Step 6 or flipped in Step 5. */
        majorPending: number;
        /** 6s saved in Step 5 for a Step 6 major conversion. */
        savedMajors: number;
        /** 4s and 5s remaining in Step 6. */
        minors: number;
        converted: string[];
        markers: number;
        baseMajor: string[];
        baseMinor?: string[];
        offMapConverted: number;
        offMapRestored: number;
        unrestPlaced: number;
    };
}

/**
 * A winter attrition loss whose unit composition has not been confirmed by the
 * owner yet. The automatic losses have already been applied; choosing another
 * composition restores the automatically removed units to `space` and takes
 * the chosen units instead. If the choice is skipped the automatic result
 * stands. The Morisco regulars removed by the Winter Phase are recorded as a
 * confirmation-only choice, because they leave play with card #28 and cannot
 * be exchanged for other unit types in the surviving stack.
 */
export interface WinterLossChoice {
    /** Stable id, used to keep a winter return move in step with its loss. */
    id?: number;
    power: Power;
    /** Stack controller when it differs from the owning major (controlled minor). */
    controller?: Controller;
    /** Protestant counter origin this return applies to (23.6). */
    origin?: ProtestantOrigin;
    /** Space holding the surviving stack the losses came from. */
    space: string;
    /** Number of units lost to winter attrition. */
    amount: number;
    /** Unit types removed by the automatic mercenary/cavalry/regular rule. */
    removed: LandStack;
    /**
     * The removal is already final: the owner may only confirm it with
     * `kind: "auto"`. Used for the Morisco regulars removed at Winter, which
     * cannot be swapped for mercenaries or cavalry even when the stack at
     * `space` has survivors of those types.
     */
    confirmOnly?: boolean;
    /**
     * Id of the `WinterReturnChoice` whose winter return produced this loss.
     * Re-deciding that return removes the loss together with the automatic
     * placement, so a stale loss can never be swapped onto a new destination.
     */
    returnId?: number;
}

/**
 * The two Unrest markers rule 20.1 has the Ottoman place within two spaces of
 * the Morisco unit at Winter.  The engine marks the automatic pair so a
 * skipped choice has a defined result; during Card Draw the power's owner may
 * replace it with any other legal pair before the Diplomacy Phase begins.  The
 * choosing power is always the Ottoman, which England controls in 2-4 player
 * games (`ownerOf` resolves that seat).
 */
export interface MoriscoUnrestChoice {
    /** Power that places the markers: the Ottoman. */
    power: Power;
    /** Center of the two-space radius: the Morisco unit's space. */
    origin: string;
    /** The pair already marked; its markers are removed if another pair is chosen. */
    auto: string[];
    /**
     * Markers to place: fewer than two when too few spaces are unoccupied.
     * The legal spaces are `moriscoUnrestOptions(G, origin)` plus `auto`, read
     * fresh when the choice is applied so a capital that received its winter
     * replacement is no longer offered.
     */
    count: number;
}

/**
 * A land stack the Winter Phase moved (rule 20.4) whose owner may still pick a
 * different destination or a different set of units.  The automatic placement
 * is already on the board, so skipping the choice keeps it.  The owner chooses
 * among the legal destinations — the home capital(s) and the nearest friendly
 * fortification(s) with room — and, for an overstacked fortress, which units
 * leave for the capital.  `before` is the origin stack right before the
 * automatic move, so a changed choice is recomputed from scratch (including
 * attrition) rather than patched.
 */
export interface WinterReturnChoice {
    /** Stable id, also stamped on the loss records this return produced. */
    id: number;
    power: Power;
    /** Stack controller when it differs from the owning major (controlled minor). */
    controller?: Controller;
    /** Protestant counter origin this return applies to (23.6). */
    origin?: ProtestantOrigin;
    /** Space the stack started the Winter Phase in. */
    from: string;
    /** Legal destinations: home capital(s) and nearest fortifications. */
    options: string[];
    /** The origin stack immediately before the automatic return. */
    before: LandStack;
    /** Destination the automatic rule used. */
    autoTo: string;
    /** Units that left the origin on the automatic move, before attrition. */
    autoMoved: LandStack;
    /** Units lost to attrition on the automatic move. */
    autoLost: LandStack;
    /**
     * Army leaders the automatic move carried, so a re-decision can bring them
     * back with the units.  Empty when the origin keeps units.
     */
    leaders: string[];
    /**
     * Leaders eliminated by the automatic move under rule 20.10 (Guise forced
     * outside the French religious struggle area).  A revised destination may
     * bring them back if it is inside the area.
     */
    autoEliminated?: string[];
    /**
     * Minimum units that must leave the origin.  An overstacked fortress may
     * send only its excess, so the origin keeps at most 4 units; any other
     * stack must leave in full.
     */
    minMove: number;
}

/**
 * A sea captain on the World Map.  When the captain winters in a colony
 * (rule 20.4), `colonyWinter` records which colony he is attached to until
 * the Colony Table roll for the new turn has been resolved (rule 8.4).
 */
export interface WorldExpedition {
    power: Power;
    location: string;
    damaged: boolean;
    colony: boolean;
    movedImpulse?: number;
    route?: string[];
    navigationBonus?: number;
    navigationPenalty?: number;
    companion?: string;
    companionDamaged?: boolean;
    treasureValues?: Treasure[];
    drakeHawkins?: boolean;
    colonyWinter?: string;
}

/**
 * A World Map expedition the Winter Phase returned to an entry zone or a
 * colony.  The automatic result is already applied; during Card Draw the owner
 * may switch between the reachable destinations (rule 20.4).  `options` holds
 * `"entry"` and/or `"colony:<settlementId>"`.  `marker` records if the #43
 * Experienced Navigator marker was carried by this expedition before Winter, so
 * switching to a colony loses it and switching back restores it.
 */
export interface WinterCaptainChoice {
    id: number;
    power: Power;
    captain: string;
    from: string;
    options: string[];
    auto: string;
    before: WorldExpedition;
    marker?: string;
}

/**
 * A naval squadron the Winter Phase returned to port (rule 20.4) whose owner
 * may still pick between equidistant ports, including splitting the squadron
 * among several of them.  The current board placement is kept in `allocation`;
 * skipping the choice keeps it.
 */
export type WinterNavalAllocation = Record<string, Partial<Record<NavalKind, number>>>;

export interface WinterNavalReturnChoice {
    id: number;
    power: Power;
    /** Controller of the squadron, which may be a controlled minor power. */
    controller: Controller;
    /** Sea zone the squadron started the Winter Phase in. */
    zone: string;
    /** Equidistant ports the owner may choose between. */
    options: string[];
    /** The squadron before it moved. */
    units: NavalStack;
    /** Port the automatic rule used. */
    auto: string;
    /** Naval leaders that accompanied this squadron, so they can follow it. */
    leaders: string[];
    /** Current distribution of the returning squadron by port (with provenance). */
    allocation?: Record<string, NavalStack>;
    /** Original counter provenance, kept so a redistribution preserves origins. */
    provenance?: NavalSource[];
}

/**
 * A winter naval loss whose ship-type composition has not been confirmed by
 * the owner yet. Rule 20.4 eliminates a squadron that has no port to return
 * to, so the automatic result is already applied in full; the Card Draw
 * choice only records which ship types the owner declares lost (and keeps the
 * automatic order when skipped). A no-port squadron is never partially saved.
 */
export interface WinterNavalLossChoice {
    power: Power;
    /** Squadron controller when it differs from the owning major. */
    controller?: Controller;
    /** Sea zone the eliminated squadron started the Winter Phase in. */
    zone: string;
    /** Number of ships eliminated by the automatic no-port rule. */
    amount: number;
    /** Ship types removed by the automatic elimination. */
    removed: NavalStack;
}

/**
 * #18 City State Rebels: the target fortress controller allocates each hit to
 * one of its land or naval units. The dice are already rolled and `remaining`
 * counts the hits still to allocate; the automatic
 * mercenary/regular/cavalry then corsair/galley/galleon/race-built order is
 * used for any hit the controller leaves to the auto fallback.
 */
export interface CityRebelsLossChoice {
    /** Power that played the event; captures army leaders when the target empties. */
    power: Power;
    /** Controller of the target fortress and choosing the losses. */
    controller: Controller;
    /** Fortress whose garrison is taking the losses. */
    space: string;
    /** Hits still to allocate, at most the five dice rolled. */
    remaining: number;
    /** The five dice, kept for the final log line. */
    values: number[];
}

export const emptyLand = (): LandStack => ({regular: 0, merc: 0, cav: 0});

export const emptyNaval = (): NavalStack => ({
    galley: 0,
    galleon: 0,
    racebuilt: 0,
    corsair: 0,
});

export const landCount = (s: LandStack | undefined): number =>
    s === undefined ? 0 : s.regular + s.merc + s.cav;

export const navalCount = (s: NavalStack | undefined): number =>
    s === undefined ? 0 : s.galley + s.galleon + s.racebuilt + s.corsair;

/**
 * Rule 10 step 4: "Don John is placed as either an army leader or a naval
 * leader.  He may switch leader type at any time during a Spanish impulse if he
 * occupies a port space under friendly control."  `both` models such a leader:
 * he counts as an army leader and as a naval leader wherever either matters.
 */
export type LeaderKind = "army" | "naval" | "both";

export interface LeaderDef {
    id: string;
    name: string;
    /** Chinese display name; falls back to `name` when absent. */
    nameZh?: string;
    power: Power;
    kind: LeaderKind;
    /** Battle rating: adds dice and modifies intercept/avoid rolls. */
    battle: number;
    /** Command rating (army leaders only). */
    command?: number;
    /** Extra piracy dice (naval leaders such as Dragut). */
    piracy?: number;
    /** Starting location: a space id, a sea zone id, or "pool". */
    start?: string;
}

export interface LeaderState {
    id: string;
    /**
     * Space id, sea zone id, "pool" (power card / Turn Track, enters once
     * `returnTurn` is reached), "offMap" (out of play until a specific rule
     * brings him in) or "captured".
     */
    location: string;
    capturedBy?: Power;
    returnTurn?: number;
    /** Naval leader temporarily loaned to an ally (rule 9.2). */
    loanedTo?: Power;
}

export interface Ruler {
    /** Stable ruler id, used for ruler-dependent rules such as the Home card exception. */
    id: string;
    name: string;
    /** Number of cards that may be kept between turns. */
    admin: number;
    /** Extra cards dealt each turn. */
    cardBonus: number;
}

export interface PowerInfo {
    power: Power;
    ruler: Ruler;
    /** Cards dealt (before ruler bonus) for 0,1,2,... controlled keys. */
    drawByKeys: number[];
    /** Base VP for 0,1,2,... controlled keys (Protestant uses its own rule). */
    vpByKeys: number[];
    /** Keys (not in unrest) needed for an immediate military victory. */
    autoWinKeys: number;
    homeCards: string[];
}

export const POWER_INFO: Record<Power, PowerInfo> = {
    ottoman: {
        power: "ottoman",
        ruler: {id: "suleiman", name: "Suleiman the Magnificent", admin: 2, cardBonus: 1},
        // Printed Ottoman power card, "Cards and VP Per Key" (keys 0-9).
        drawByKeys: [1, 2, 2, 2, 3, 3, 4, 4, 5, 5],
        // Printed Ottoman power card, keys 0-9 (Auto Win at 10).
        vpByKeys: [0, 1, 3, 5, 7, 9, 11, 13, 15, 17],
        // Printed Ottoman power card: the Auto Win box is the tenth key.
        autoWinKeys: 10,
        homeCards: ["vq-001", "vq-002"],
    },
    spain: {
        power: "spain",
        ruler: {id: "philipII", name: "Philip II", admin: 1, cardBonus: 0},
        // Printed Spanish power card, "Cards and VP Per Key" (keys 0-13).
        drawByKeys: [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6],
        // Printed Spanish power card, keys 0-13 (Auto Win at 14).
        vpByKeys: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
        // Printed Spanish power card: the Auto Win box is the fourteenth key.
        autoWinKeys: 14,
        homeCards: ["vq-003", "vq-099"],
    },
    england: {
        power: "england",
        ruler: {id: "elizabethI", name: "Elizabeth I", admin: 2, cardBonus: 1},
        // Printed English power card, "Cards and VP Per Key" (keys 0-6).
        drawByKeys: [1, 2, 2, 2, 3, 3, 4],
        // Printed English power card, keys 0-6 (Auto Win at 7).
        vpByKeys: [0, 0, 2, 4, 6, 8, 10],
        // Printed English power card: the Auto Win box is the seventh key.
        autoWinKeys: 7,
        homeCards: ["vq-036", "vq-081"],
    },
    france: {
        power: "france",
        ruler: {id: "henryIII", name: "Henry III", admin: 1, cardBonus: 0},
        // Printed French power card, "Cards and VP Per Key" (keys 0-9).
        drawByKeys: [1, 2, 2, 3, 3, 3, 4, 4, 4, 5],
        // Printed French power card, keys 0-9 (Auto Win at 10).
        vpByKeys: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        // Printed French power card: the Auto Win box is the tenth key.
        autoWinKeys: 10,
        homeCards: ["vq-033", "vq-080"],
    },
    hre: {
        power: "hre",
        ruler: {id: "ferdinandI", name: "Ferdinand I", admin: 2, cardBonus: 0},
        // Printed Holy Roman power card, "Cards and VP Per Key" (keys 0-7).
        drawByKeys: [1, 2, 3, 3, 4, 4, 5, 5],
        // Printed Holy Roman power card, keys 0-7 (Auto Win at 8).
        vpByKeys: [0, 2, 4, 6, 8, 10, 12, 14],
        // Printed Holy Roman power card: the Auto Win box is the eighth key.
        autoWinKeys: 8,
        homeCards: ["vq-034", "vq-035"],
    },
    protestant: {
        power: "protestant",
        ruler: {id: "reformedChurches", name: "Council of the Reformed Churches", admin: 2, cardBonus: 0},
        // Protestant uses the two-row key balance rule (23.6) in drawCount.
        drawByKeys: [4, 5, 6, 7],
        // The Protestant power card uses 3 VP per Dutch key and 2 VP per key
        // outside the Netherlands; baseVp handles that rule directly.
        vpByKeys: [0, 2, 4, 6, 8, 10],
        // Printed Protestant power card: five keys outside the Netherlands.
        autoWinKeys: 5,
        homeCards: ["vq-032", "vq-111"],
    },
};

/** Display names for the ruler ids stored on each power state. */
export const RULER_NAMES: Record<string, { en: string; zh: string }> = {
    suleiman: {en: "Suleiman the Magnificent", zh: "苏莱曼一世"},
    selimII: {en: "Selim II", zh: "塞利姆二世"},
    muradIII: {en: "Murad III", zh: "穆拉德三世"},
    philipII: {en: "Philip II", zh: "腓力二世"},
    elizabethI: {en: "Elizabeth I", zh: "伊丽莎白一世"},
    henryIII: {en: "Henry III", zh: "亨利三世"},
    ferdinandI: {en: "Ferdinand I", zh: "斐迪南一世"},
    reformedChurches: {en: "Council of the Reformed Churches", zh: "改革派教会会议"},
};
export const rulerName = (id: string, locale: VQLocale = "zh_CN"): string => {
    const entry = RULER_NAMES[id];
    if (entry === undefined) return id;
    return locale === "en" ? entry.en : entry.zh;
};

export type SeaZoneID =
    | "atlanticOcean"
    | "irishSea"
    | "englishChannel"
    | "northSea"
    | "bayOfBiscay"
    | "gulfOfLyon"
    | "tyrrhenian"
    | "ionian"
    | "adriatic"
    | "aegean"
    | "easternMediterranean"
    | "barbaryCoast"
    | "northAfricanCoast";

export type SeaZoneKind = "atlantic" | "mediterranean";

export interface SeaZoneDef {
    id: SeaZoneID;
    name: string;
    /** Chinese display name; falls back to `name` when absent. */
    nameZh?: string;
    kind: SeaZoneKind;
    /** Label position (lon, lat) used by the schematic map. */
    label: [number, number];
    adjacent: SeaZoneID[];
    ports: string[];
}

export type SpaceKind = "key" | "fortress" | "open";

export interface SpaceDef {
    id: string;
    name: string;
    /** Chinese display name; falls back to `name` when absent. */
    nameZh?: string;
    /** Geographic coordinates used to place the space on the schematic map. */
    lon: number;
    lat: number;
    /** Historical home power of the space. */
    home: Controller;
    /**
     * All home powers for split-home spaces (Rule 2.5).  `home` remains the
     * initial (bottom) home for back-compat reads; `homes` is authoritative
     * for construction, return, LOC and #18 eligibility.
     */
    homes?: Controller[];
    kind: SpaceKind;
    capitalOf?: Power;
    area?: ReligionArea;
    ports?: SeaZoneID[];
    /** Initial political control, when it differs from the home power. */
    control?: Controller;
    /** Initial religious influence (defaults to Catholic). */
    religion?: Religion;
    initial?: Partial<Record<Controller, Partial<LandStack>>>;
    initialNaval?: Partial<Record<Controller, Partial<NavalStack>>>;
}

/** All home powers for a space (split-home aware). */
export const spaceHomes = (def: SpaceDef): Controller[] => def.homes ?? [def.home];

export type CardKind = "event" | "home" | "command";

export type EventEffect =
    | {kind: "conversion"; side: Religion; area: ReligionArea; dice: number; autoSix?: boolean; unrest?: number}
    | {kind: "unrestSpanish"; count: number}
    | {kind: "unrestArea"; area: ReligionArea; count: number}
    | {kind: "draw"; count: number}
    | {kind: "treasure"; count: number}
    | {kind: "vp"; power?: Power; relative?: boolean; amount: number; condition?: "unmarriedElizabeth" | "atWarEngland" | "controlsDutchKeys"}
    | {kind: "mercs"; count: number}
    | {kind: "dowCost"; amount: number}
    | {kind: "suez"}
    | {kind: "armada"}
    | {kind: "discard"; count: number}
    | {kind: "influence"; count: number};

export interface CardDef {
    id: string;
    name: string;
    /** Command point value. */
    cp: number;
    kind: CardKind;
    /** Official Home cards for this power; availability is checked each turn. */
    power?: Power;
    text?: string;
    /** English effect text for official cards whose `text` is the Chinese OCR. */
    textEn?: string;
    effect?: EventEffect | EventEffect[];
    /** Metadata preserved from the official 112-card table. */
    officialNumber?: number;
    officialKind?: "event" | "response" | "combat" | "mandatory" | "home";
    /** Full typed effect from the official card table. */
    officialEffect?: OfficialCardEffect;
    removeOnEvent?: boolean;
    removeAfterUse?: boolean;
}

export interface CardWindow {
    kind: "response" | "combat";
    phase?: "field" | "naval" | "assault";
    location?: string;
    attacker?: Power;
    affectedPower?: Power;
}

export interface SiegeState {
    /** Legacy single-besieger field; kept for back-compat reads. New writes populate `besiegers`. */
    by: Power;
    /** All allied besiegers (Rules: two allied powers may besiege at once). */
    besiegers?: Power[];
    /** Controllers whose stacks are physically inside the fortification. When absent, derived from control/allies. */
    inside?: Controller[];
    /** Impulse number in which the siege began. */
    sinceImpulse: number;
    /**
     * Rule 15.1: "A space may only be subjected to one assault in a single
     * impulse."  Rule 15.1 also forbids an assault "in the same impulse in
     * which the space was first put under siege by that power", so the record
     * is keyed by besieging power and impulse.
     */
    assaultedIn?: {impulse: number; powers: Power[]};
}

export interface SpaceState {
    control: Controller;
    religion: Religion;
    /** Land units, keyed by their owner (major, minor or independent). */
    land: Partial<Record<Controller, LandStack>>;
    /** Naval units in the port. */
    naval: Partial<Record<Controller, NavalStack>>;
    leaders: string[];
    unrest: boolean;
    /** A fortress marker is present. Keys are fortified by definition. */
    fortress: boolean;
    siege?: SiegeState;
}

export interface SeaState {
    naval: Partial<Record<Controller, NavalStack>>;
    leaders: string[];
}

/**
 * Rule 11: treasure counters are either CP values 1-5 or one of the three
 * automatic treasures.  Special treasures have no CP value; playing one
 * resolves its printed effect instead of extending the impulse with CP.
 */
export type SpecialTreasure = "drawCard" | "scienceBonus" | "vp";
export type Treasure = number | SpecialTreasure;

/** The official 30-counter mix (BGG counter list): 1x5CP, 5x4CP, 7x3CP, 8x2CP, 5x1CP, 2 Draw Card, 1 Science Bonus, 1 VP. */
export const TREASURE_TABLE: Treasure[] = [
    1, 2, 3, 4, 5,
    1, 1, 1, 1,
    2, 2, 2, 2, 2, 2, 2,
    3, 3, 3, 3, 3, 3,
    4, 4, 4, 4,
    "drawCard", "drawCard", "scienceBonus", "vp",
];

export const isSpecialTreasure = (t: Treasure): t is SpecialTreasure => typeof t !== "number";

/** CP value of a treasure; special treasures are worth nothing for CP. */
export const treasureCp = (t: Treasure): number => typeof t === "number" ? t : 0;

const SPECIAL_TREASURE_NAMES: Record<SpecialTreasure, {en: string; zh: string}> = {
    drawCard: {en: "Draw Card", zh: "抽一张牌"},
    scienceBonus: {en: "Science Bonus", zh: "科学奖励"},
    vp: {en: "1 VP", zh: "1 胜利点"},
};

/** Human-readable treasure label used by the hand and log panels. */
export const treasureName = (t: Treasure, locale: VQLocale = "zh_CN"): string =>
    typeof t === "number" ? `${t} CP` : (locale === "en" ? SPECIAL_TREASURE_NAMES[t].en : SPECIAL_TREASURE_NAMES[t].zh);

export interface PowerState {
    power: Power;
    /** Current ruler id (the Ottoman changes from Suleiman to Selim II). */
    ruler: string;
    cards: string[];
    treasures: Treasure[];
    /** Command points left in the current impulse. */
    cp: number;
    cardPlayed: boolean;
    treasurePlayed: boolean;
    actionsThisImpulse?: string[];
    cardActionCount?: number;
    /**
     * Rule 11: whether the impulse's opening card restricts the action types a
     * played treasure may use.  `"card"` for a card played for CP and for a
     * Mandatory Event's 2 CP; `"none"` for a card played as an event (and for
     * the CP granted by an event, which is not "playing a card for CP").
     */
    cardRestriction?: "none" | "card";
    /** Accumulated bonus VP (patronage, piracy, marriages, events). */
    bonusVp: number;
    /** Persistent -1/+1 card markers (foreign wars, Suez, etc.). */
    cardModifier: number;
    /** Temporary marriage +1/-1 card markers, removed after the next Card Draw. */
    marriageCardModifier?: number;
    /**
     * #36 "Jilted by Elizabeth" compensation CP.  Rule 23.3 restricts the
     * grant to Diplomatic Influence and/or mercenary recruitment, so it is
     * kept out of the general `cp` pool and consumed first by those actions.
     */
    jiltedCp?: number;
    rulerAdmin?: number;
    rulerCardBonus?: number;
    wars: Power[];
    warsMinors: MinorPower[];
    allies: Power[];
    /** Minor powers allied through the scenario setup. */
    alliedMinors: MinorPower[];
    influence: Partial<Record<MinorPower, number>>;
    patrons: string[];
    /** Sea captains currently available to this power. */
    seaCaptains: string[];
    /** Science bonuses this power has acquired. */
    scienceBonuses: string[];
    /** Persistent patronage roll modifier (for example, Isabella Eugenia). */
    patronageModifier: number;
    /** Square control markers printed on the power card. */
    scmOnCard: number;
    /** True when the power has passed and no one has acted since. */
    passed: boolean;
    /**
     * Home cards placed face down on the power card during Spring Deployment
     * because they were not chosen. Their identities are secret until the next
     * Card Draw; used Home cards go to the public homeSetAside list instead.
     */
    homeCardSetAside: string[];
    /** True once this power has resolved its Spring Home card choice. */
    homeCardChoiceDone: boolean;
}

/** A setup log line that can be translated when the log is rendered. */
export interface SetupLogCode {
    /** Index in `VQGame.log`. */
    at: number;
    key: "scenario" | "vpStart" | "protestantSpaces" | "spacesPlaced" | "scenarioNote" | "unknownPatrons";
    params: Record<string, string | number>;
}

export interface VQGame {
    settlementReviews?: import("../settlement").SettlementReview[];
    settlementSequence?: number;
    settlementNext?: import("../settlementSteps").SettlementStep[];
    settlementWindow?: {stages: Record<string, string>; endTurn?: boolean};
    settlementVictory?: "annual" | "automatic";
    victoryBasis?: import("../settlement").ReviewField[];
    winterComplete?: boolean;
    colonyCheckDue?: boolean;
    espionage?: import("../espionageTypes").EspionageState;
    pendingEspionage?: import("../espionageTypes").PendingEspionage;
    /**
     * #45 Scurvy option 1: after a voyage check die roll, a holder may apply
     * -1 before the outcome is applied.
     */
    /** Winter-at-sea Navigation Checks waiting behind the current #45 window. */
    pendingNavigationQueue?: string[];
    pendingNavigation?: {
        kind?: "experiencedNavigator";
        captain: string;
        power: Power;
        captainName: string;
        dice: number[];
        navigation: number;
        mapProjection: number;
        total: number;
        holder: Power;
        deferredMove?: {captain: string; from: string; to: string; power: Power};
    };
    /**
     * #33 Gouvernante de France option 2: the Protestant chooses which French
     * spaces to convert after the die roll.
     */
    pendingGouvernante?: {
        result: number;
        eligible: string[];
        chooser: Power;
        playedBy: Power;
    };
    /**
     * #63 Nostradamus' Prophecies: the drawn cards stay in hand until the
     * executing player chooses the one to keep; the rest are shuffled back.
     */
    pendingNostradamus?: {
        power: Power;
        drawn: string[];
    };
    /**
     * #80 The Black Queen option 3: the target's hand has been inspected and
     * France must choose between taking a random non-home card or drawing two.
     */
    pendingBlackQueen?: {
        power: Power;
        target: Power;
    };
    /**
     * #38 Treasure Fleet step 3: the English player may reroll the attack-zone
     * die once when an English expedition is in a Treasure Fleet zone and an
     * English Informant is spying on Spain.
     */
    pendingTreasureFleet?: {
        power: Power;
        fleet: Treasure[];
        escorts: number;
        zone: string;
        zoneRoll: number;
        target?: string;
    };
    playerPowers?: Record<string, Power[]>;
    activatedMajors?: Partial<Record<Power, {ally: Power; baseline: number}>>;
    majorInfluence?: Partial<Record<Power, Partial<Record<Power, number>>>>;
    pendingActivation?: {power: Power; ally: Power; aggressor?: Power};
    /**
     * Rule 24.2 step 2: each power at war with a just-activated minor may
     * declare war on the activating major at no CP.  `remaining` is a queue
     * in Impulse order; a power that declines has its units displaced out of
     * the spaces listed in `controlled`.
     */
    pendingMinorWarDeclarations?: {
        minor: MinorPower;
        activator: Power;
        remaining: Power[];
        /** Spaces the minor controlled at step 2 (before steps 3-4 flip them). */
        controlled: string[];
    };
    /**
     * Rule 9.4 step 4: the winner of a minor's diplomatic status check (and,
     * on Isolation, each lower finisher in turn) chooses Intervention or
     * Isolation.  `remaining` lists the finishers in ranked order.
     */
    pendingMinorIntervention?: {
        minor: MinorPower;
        declarer: Power;
        /** The status-check winner, kept for the headless auto-resolution. */
        winner?: Power;
        candidates: Power[];
        remaining: Power[];
    };
    majorDiplomacyResolved?: Power[];
    tutorialHreAlly?: Power;
    tutorialEffects?: {
        nextDraw: Partial<Record<Power, number>>;
        skip: Power[];
        piracyVp: number;
        cyprusTarget?: string;
        cyprusAwarded?: boolean;
        haremImpulse?: number;
    dragutFought?: boolean;
    pendingAbjuration?: {offers: {power: Power; space: string}[]};
    lockedCards?: Partial<Record<Power, string[]>>;
    elizabethExcommunicated?: boolean;
        dragutWindow?: boolean;
        moriscoSpace?: string;
        stormImpulse?: number;
        movedAfterStorm?: string[];
    };
    pendingCardEvent?: {
        kind: "grandVizier";
        cardId: string;
        responding: "ottoman";
        step: "effect" | "recruit";
        remaining: number;
    } | {
        kind: "cancelEvent";
        cardId: string;
        power: Power;
        responding: Power;
        responseCard?: string;
        target?: string;
    } | {
        kind: "treasureFleet";
        cardId: string;
        power: Power;
        responding: "spain";
        step: "effect";
    } | {
        kind: "papalBull";
        cardId: string;
        power: Power;
        responding: Power;
        step: "effect";
    } | {
        kind: "dragutFalls";
        cardId: string;
        power: Power;
        responding: Power;
        step: "effect";
    } | {
        kind: "borderReivers";
        cardId: string;
        power: Power;
        responding: Power;
        step: "effect";
        resolveScotlandAfter?: boolean;
    } | {
        kind: "maryResponse";
        cardId: string;
        power: Power;
        responding: Power;
        step: "effect";
        resolveScotlandAfter?: boolean;
        scottishLordsAfter?: boolean;
        scotlandModifier?: Partial<Record<Power, number>>;
    };
    pendingTutorialEvent?: {
        cardId: string;
        power: Power;
        responding: Power;
        step: string;
        remaining: number;
        space?: string;
        targetPower?: Power;
        tracks: string[];
        roadFormation?: {units: Partial<Record<Controller, LandStack>>; leaders: string[]};
    };
    pendingTribute?: {
        target: Power;
        /** The power answering now: the target offers tribute, then the Ottoman accepts or declines. */
        responding: Power;
        step: "offer" | "accept";
        choices: string[];
    };
    /**
     * #65 Puritans: "Have the England player choose one of the following for
     * you to perform".  England picks the branch (and, after a random draw,
     * whether to discard or hand the card to the Protestant), so this window
     * belongs to England's seat, not to the card player.
     */
    pendingPuritans?: {power: Power; responding: Power; step: "choice" | "result"; card?: string};
    /**
     * #34 Holy Roman Intercession: the power just at war with the HRE rolls
     * five dice and may place one Unrest per 1 in any HRE home space.
     * `remaining` counts the dice still to place; the chooser is the
     * `responding` power (the enemy, not the HRE that played the card).
     */
    pendingIntercession?: {power: Power; responding: Power; ally: Power; enemy: Power; dice: number[]; remaining: number};
    pendingMutiny?: {space: string; owner: Power};
    pendingPolishElection?: {bids: Partial<Record<Power, string>>; remaining: Power[]};
    pendingPiracy?: {power: Power; target: Power; zone: SeaZoneID; step: "losses" | "rewards"; remaining: number; rewards: Record<string, number>};
    piracyUsed?: Partial<Record<Power, SeaZoneID[]>>;
    pendingAction?: {power: Power; responder?: Power; /** Every eligible responder; `responder` is the first. */ responders?: Power[]; move: "moveLand" | "moveNaval" | "navalTransport" | "assault" | "piracy" | "impulse"; args: {from?: string; to?: string; fleets?: {from: string; to: string}[]; space?: string; zone?: string; target?: Power; units?: Partial<LandStack>; leaders?: string[]; unitPower?: Controller; zones?: string[]}};
    resumeAction?: boolean;
    pendingNavalOrder?: {attacker: Power; location: string; enemies: Controller[]};
    /** Rule 16.1 step 5: the enemy fleet chooses whether/how to avoid battle. */
    pendingNavalAvoid?: {
        active: Power;
        location: string;
        enemies: Controller[];
        defender?: Controller;
        candidates?: string[];
    };
    /** Rule 16.2 step 9: the losing (or port-attacking) fleet chooses its retreat. */
    pendingNavalRetreat?: {
        location: string;
        owners: Controller[];
        portAttacker: boolean;
        decider: Power;
        candidates: string[];
        continuation:
            | {kind: "combat"; attacker: Power; intercepted: boolean}
            | {kind: "navalOrder"}
            | {kind: "warNaval"};
    };
    /** Rule 13.3: each defending group chooses a destination and units to avoid battle. */
    pendingLandAvoid?: {
        active: Power;
        space: string;
        from: string;
        unitPower: Controller;
        stack: LandStack;
        leaders: string[];
        intercepted: boolean;
        transported?: boolean;
        /** Rule 13.4: the arrival was the paid continuation of a withdrawal march. */
        continued?: boolean;
        owners: {owner: Controller; major: Power}[];
        owner?: Controller;
        major?: Power;
        destinations?: string[];
    };
    /** Rule 16.2 steps 3-4: attacker then defender declare naval Combat cards. */
    pendingNavalCards?: {
        location: string;
        attacker: Power;
        enemy: Controller;
        continuation?: {kind: "combat"; attacker: Power; intercepted: boolean} | {kind: "navalOrder"} | {kind: "warNaval"};
        remaining: Controller[];
        responder?: Controller;
        cards: Partial<Record<Controller, string[]>>;
    };
    /** Rule 16.2 step 6: Galleasses may be declared after both sides roll. */
    pendingNavalAfterRoll?: {
        location: string;
        attacker: Power;
        enemy: Controller;
        continuation?: {kind: "combat"; attacker: Power; intercepted: boolean} | {kind: "navalOrder"} | {kind: "warNaval"};
        aRolls: number[];
        dRolls: number[];
        aDice: number;
        dDice: number;
        remaining: Controller[];
        responder?: Controller;
        cards: Partial<Record<Controller, string[]>>;
    };
    /**
     * Rule 16.2 step 8: the side taking the losses chooses which of its own
     * ships are removed, and Spain may choose to satisfy hits by downgrading
     * the Armada (23.2) before any ship is lost.
     */
    pendingNavalCasualties?: {
        location: string;
        attacker: Power;
        enemy: Controller;
        continuation?: {kind: "combat"; attacker: Power; intercepted: boolean} | {kind: "navalOrder"} | {kind: "warNaval"};
        aHits: number;
        dHits: number;
        aRolls: number[];
        dRolls: number[];
        aDice: number;
        dDice: number;
        winner: "attacker" | "defender";
        before: {attacker: NavalStack; enemy: NavalStack};
        hits: {attacker: number; defender: number};
        side: "attacker" | "defender";
        step: "armada" | "ships";
        decider?: Controller;
    };
    /** Rule 14 step 1: each side declares Combat cards before the field battle. */
    pendingFieldCards?: {
        space: string;
        attacker: Power;
        defenderOwners: Controller[];
        from: string;
        transported: boolean;
        attackerOwners: Controller[];
        attackerFormationCap?: number;
        remaining: Power[];
        responder?: Power;
        cards: Partial<Record<Power, string[]>>;
    };
    /** Rule 15.1 steps 5-6: attacker and defenders declare assault Combat cards. */
    pendingAssaultCards?: {
        space: string;
        attacker: Power;
        defenders: Controller[];
        remaining: Power[];
        responder?: Power;
        cards: Partial<Record<Power, string[]>>;
    };
    /** Rule 13.2: the adjacent enemy owner declares an intercepting formation. */
    pendingLandIntercept?: {
        active: Power;
        from: string;
        to: string;
        unitPower: Controller;
        stack: LandStack;
        leaders: string[];
        leadersOnly: boolean;
        candidates: {space: string; power: Power}[];
        current?: {space: string; power: Power};
        succeededPower?: Power;
        skippedPowers?: Power[];
        intercepted: boolean;
        /** Rule 13.4: this move is the paid continuation of a withdrawal march. */
        continued?: boolean;
    };
    /** All fleets have moved simultaneously; resolve each destination before another action. */
    pendingNavalMoves?: {power: Power; arrivals: {from: string; to: string; destinationHadEnemy: boolean; destinationHadFriendly?: boolean}[]};
    pendingWithdraw?: {
        active: Power;
        /** Owner of the incoming stack; may be an ally of `active`. */
        unitPower?: Controller;
        defender: Power;
        space: string;
        origin: string;
        /** Rule 14 step 2: the command capacity of the formation that forced the battle. */
        formationCap?: number;
        /** Rule 16.3.4: units that arrived by naval transport are eliminated if they lose. */
        transported?: boolean;
        /** Rule 13.4: the arrival was the paid continuation of a withdrawal march. */
        continued?: boolean;
    };
    pendingReliefSplit?: {space: string; from: string; power: Power; keepLimit: number; pUnits: number};
    /**
     * Rule 15.2: units inside the fortification may be withheld from the
     * relief battle.  The moving power chooses the withheld composition.
     */
    pendingReliefWithhold?: {
        space: string;
        from: string;
        power: Power;
        inside: LandStack;
        insideLeaders: string[];
        reliefUnits: LandStack;
        reliefLeaders: string[];
    };
    /**
     * Rule 14.1: after a field battle the defender chooses how many (and
     * which) units withdraw into fortifications and the retreat destination.
     */
    pendingFieldRetreat?: {
        space: string;
        from: string;
        attacker: Power;
        attackers: Controller[];
        defenders: Controller[];
        defenderMajor: Power;
        defenderLeaders: string[];
        attackerLeaders: string[];
        canWithdraw: boolean;
        destinations: string[];
        /** Opened by the interactive battle engine: its completion also ends the battle. */
        battle?: true;
    };
    /**
     * Rule 13.4: after the defenders withdrew into their fortifications, the
     * active formation may spend 1 CP (2 across a pass) to continue into an
     * adjacent space, or return to `origin`, the space the move began from.
     * `unitPower` owns the moving stack; it may be an ally of `power` (9.1).
     */
    pendingContinue?: {power: Power; unitPower?: Controller; origin: string; space: string; units: LandStack; leaders: string[]};
    pendingIntercept?: {power: Power; defender: Power; from: string; to: string; phase: "field" | "naval"; attackers: Controller[]; attempted: string[]; succeeded: boolean; transported?: boolean};
    /** #14 response window: a home-port interception attempt waits for the defender before its roll. */
    pendingBeacon?: {power: Power; defender: Power; from: string; moveFrom: string; to: string; destinationHadEnemy: boolean};
    /**
     * Rule 13.2 order choice: the intercepting power announces which of its
     * adjacent stacks attempts next.  Only opened when that power has more
     * than one eligible stack; impulse order still decides between powers.
     */
    pendingInterceptionOrder?: {power: Power; defender: Controller; moveFrom: string; to: string; destinationHadEnemy: boolean};
    interceptedThisImpulse?: {impulse: number; spaces: string[]};
    /**
     * Rule 16.1 step 4: the power whose naval interception into `to` has
     * already succeeded for this Move action.  Other powers may no longer
     * attempt; the successful power's own stacks may, and all successes
     * combine into one stack.
     */
    navalInterceptedThisMove?: {from: string; to: string; power: Controller};
    /**
     * Rule 13.3: the power whose interception succeeded into a space, keyed by
     * that space.  Only that power is barred from avoiding battle there.
     */
    interceptedByThisMove?: Partial<Record<string, Power>>;
    pendingBattle?: {
        phase: "field" | "naval" | "assault";
        location: string;
        from: string;
        attacker: Power;
        attackers: Controller[];
        defenders: Controller[];
        defender: Power;
        responding: Power;
        step: "defend" | "attackerCards" | "defenderCards" | "attackerAfterRoll" | "defenderAfterRoll" | "attackerLosses" | "defenderLosses" | "retreat";
        treachery?: boolean;
        intercepted?: boolean;
        transported?: boolean;
        /** Rule 14 step 5: the defender-side majors still to declare Combat cards. */
        defenderCardQueue?: Power[];
        cards: Partial<Record<Power, string[]>>;
        rolls?: {attacker: number[]; defender: number[]};
        hitCounts?: {attacker: number; defender: number};
        losses?: {attacker: number; defender: number};
        loser?: Power;
    };
    /**
     * Rule 9.4 "DOW during the Action Phase": a newly declared war may require
     * an immediate naval battle in every sea zone where both powers have
     * naval units.  The earlier power in Impulse Order is the attacker.
     */
    pendingWarNavalBattles?: {attacker: Power; defender: Power; location: SeaZoneID}[];
    /** Scenario selected when the match was created. */
    scenario: ScenarioID;
    /** First official turn of the scenario (1 for Campaign, 3 for Tournament). */
    startTurn: number;
    /** Last official turn of the scenario (7 for Campaign, 6 for Tournament). */
    endTurn: number;
    /** 1-based game turn (the rulebook's seven turns compress 1559-1598). */
    year: number;
    dealtYear: number;
    turnsCompleted: number;
    phaseTurns: number;
    consecutivePasses: number;
    /** Monotonic action-turn counter; kept across winter for siege and informant timing. */
    impulse: number;
    activePower: Power;
    spaces: Record<string, SpaceState>;
    seaZones: Record<SeaZoneID, SeaState>;
    powers: Record<Power, PowerState>;
    leaders: Record<string, LeaderState>;
    deck: string[];
    /** Official cards which enter the deck in later scenario turns. */
    futureDeck: string[];
    discard: string[];
    removed: string[];
    /** Home cards set aside after being played this year. */
    homeSetAside: string[];
    /** England-Spain declaration-of-war cost, reduced by events. */
    doWCostEnglandSpain: number;
    suezAttempts: number;
    suezDone: boolean;
    mercenariesForHire: number;
    /** Betrothals announced during the current Diplomacy Phase. */
    betrothals: { male: string; female: string; louiseAttached?: boolean }[];
    /** Marriage proposal awaiting the target power's response. */
    pendingBetrothal: { male: string; female: string; proposer: Power; target: Power; louiseAttached?: boolean } | null;
    /**
     * #95 Louise of Lorraine was played this Diplomacy Phase.  She is attached
     * to the playing power, which is also her royal power for the wedding roll.
     * `available` becomes false once an attached marriage is agreed; the whole
     * marker is cleared when the Diplomacy Phase (or winter) ends.
     */
    louiseAttachment?: { power: Power; available: boolean };
    /** Royal marriages resolved this year (used for "Virgin Queen" VP). */
    marriages: number;
    /** Virgin Queen bonus VP already awarded (maximum 5 per game). */
    virginQueenVpAwarded?: number;
    /**
     * Scenario Book Campaign setup: Elisabeth de Valois is prearranged to
     * marry Philip II on Turn 1.  Neither player is bound to the agreement,
     * but Philip II's marriage bonus charges Spain one card on Turn 2 when it
     * is broken (including a Last Minute Cancellation).  `year` is the turn
     * the prearranged marriage is due; `broken` records that the penalty has
     * already been applied so it can never double charge.
     */
    prearrangedValoisMarriage?: {year: number; broken?: boolean; honoured?: boolean};
    /**
     * Rudolf II's marriage bonus: after he marries, the HRE loses the Patron
     * of Arts & Sciences Home Card.  Recorded here because the loss must
     * outlive the wedding itself.
     */
    rudolfHomeCardLost?: boolean;
    log: string[];
    /**
     * Turn/phase markers pointing into {@link log}.  Recorded when a phase
     * begins so the log panel can group entries without changing the plain
     * string log that the moves and tests consume.
     */
    logMarks?: {at: number; turn: number; phase: string; year?: number}[];
    /**
     * Localizable setup messages, keyed by their index in {@link log}.  The
     * board translates these when it renders the log so an English client sees
     * English setup notes even when the match was created by a server running
     * the default locale.
     */
    logI18n?: SetupLogCode[];
    vpHistory: Record<string, Partial<Record<Power, number>>>;
    hreReligiousPreference?: HreReligiousPreference;
    hreReligiousPreferenceChosen: boolean;
    hreReligiousPreferenceRevealed: boolean;
    /** Catholic League formed (rule 20.10); the check is skipped afterwards. */
    catholicLeagueFormed?: boolean;
    /** Year whose Diplomacy Segment bars deals between Spain and France/Protestant. */
    catholicLeagueNoDealsUntil?: number;
    /** The spaces Spain took when the League formed (Reims first). */
    catholicLeagueSpaces?: string[];
    /** Spain still has to choose the League's two additional French spaces. */
    pendingCatholicLeague?: {remaining: number};
    /** HRE winter replacement choice (20.6), made during the next Diplomacy Phase. */
    pendingHreReplacement?: {canRegular: boolean; canMercs: boolean; canMarker: boolean};
    /** Morisco Revolt unit (rule 20.1 / card #28), if in play. */
    morisco?: {space: string; units: number};
    peaceMadeThisPhase?: [Power, Power][];
    /** Per-phase diplomacy gift counts. Key is "giver->receiver". */
    diplomacyGifts?: Record<string, {cards: number; treasures: number; mercenaries: number}>;
    /** Private negotiation table and the public record of concluded deals. */
    negotiation?: import("../negotiation").NegotiationState;
    lostBattleImpulse?: {
        impulse: number;
        /**
         * Rule 13.1 restricts the formation that lost the field battle, not
         * every unit of the power.  Each record reserves the surviving units
         * and army leaders of one losing formation at its current space.
         */
        formations?: LostBattleFormation[];
        /** Legacy saves only: old power-wide restriction. */
        owners?: Controller[];
    };
    /**
     * Rule 16.1: "No naval unit may participate in a Naval Move if it was part
     * of a stack of naval units that lost a naval combat earlier in the
     * impulse."  Tracked separately from `lostBattleImpulse`, which only
     * restricts land movement (rule 13.1).
     */
    lostNavalCombatImpulse?: {impulse: number; owners: Controller[]};
    rebellionAreasThisImpulse?: {impulse: number; areas: string[]};
    /** Most recent fortress capture; gates Sack! (#44) and Spanish Fury (#46). */
    lastCapture?: {space: string; attacker: Power; impulse: number; defenders?: Power[]};
    /**
     * Rule 6.3: the physical pool of 30 treasure counters.  The pool is
     * *exhaustible*: every draw removes one counter, and a spent counter goes to
     * {@link treasureDiscard} instead of back into the pool.  Only the Card Draw
     * phase's final step mixes the discard pile back in.  Older saves may lack
     * the field; `treasurePoolFor` rebuilds it from the official mix.
     */
    treasurePool?: Treasure[];
    /**
     * Rule 6.3: "As treasures are spent during play, set them aside with their
     * values revealed to form a discard pile of treasures expended that turn.
     * These counters are mixed back into the treasure pool as part of the final
     * step of the Card Draw Phase."  A 1 VP treasure never enters this pile.
     */
    treasureDiscard?: Treasure[];
    spanishTreasureRow?: Treasure[];
    /** Impulse in which a naval transport was already made (16.3). */
    navalTransportImpulse?: number;
    /** Set at the end of the Action Phase so endIf can score the winter. */
    checkVictory: boolean;
    /** Key counts at setup, so starting positions do not trigger military victory. */
    militaryVictoryBaseline: Record<Power, number>;
    lastAction: string;
    lastRolls: string;
    royals: RoyalDef[];
    /** Printed royals still due to enter on a later turn (rule 8.1). */
    royalArrivals?: string[];
    /** Patrons available under this scenario's patronage chart. */
    patronsAvailable: string[];
    /** VP award markers still available to claim from the patronage chart. */
    vpAwardsAvailable: string[];
    /** Artists and scientists sponsored this year, resolved in the Winter Phase. */
    pendingPatronage: {power: Power; patronId: string; cp: number}[];
    /** Starting diplomatic influence markers, restored at Winter reset. */
    minorInfluenceDefaults: Record<Power, Partial<Record<MinorPower, number>>>;
    /** Minor powers whose diplomacy has already been resolved this turn. */
    minorDiplomacyResolved: MinorPower[];
    /** Powers permanently barred from influencing a minor after declaring war on it. */
    minorInfluenceBlocked: Record<Power, MinorPower[]>;
    /** Informants on major-power cards; neutralized informants return in winter. */
    informants: {owner: Power; target: Power; neutralized: boolean; plantedImpulse: number}[];
    /** Powers that have used their once-per-turn assassination action. */
    assassinationUsed: Power[];
    /** Sea captains currently on the World Map, with an optional colony aboard. */
    worldCaptains: Record<string, WorldExpedition>;
    /** Sea captain carrying the #43 Experienced Navigator (Veteran Pilot) marker, if any. */
    veteranPilot?: string;
    /** Settlements already occupied by a permanent colony. */
    worldColonies: Partial<Record<string, Power>>;
    /** Colony Table results from the current Card Draw (rule 8.4). */
    colonyRolls?: {settlement: string; power: Power; total: number; result: "eliminated" | "none" | "treasure" | "treasureVp"}[];
    /** Starting or event-granted world-space control markers. */
    worldControls: Partial<Record<string, Power>>;
    /** Spanish patrols by ocean zone. */
    worldPatrols?: Partial<Record<string, number>>;
    /** World Map fortresses by settlement. */
    worldFortresses?: Partial<Record<string, Power>>;
    /** Piracy actions and targeted zones this turn. */
    piracyActions?: Partial<Record<Power, number>>;
    piracyZones?: Partial<Record<string, Power[]>>;
    /**
     * Rule 16.5: when a Spanish fortress is connected to the ocean zone, Spain
     * withholds one treasure from a world-piracy draw.  Stored as the index into
     * `powers.spain.treasures`.
     */
    worldPiracyWithholds?: Partial<Record<Power, number>>;
    /**
     * Rule 16.5 interactive resolution: hits, fortress protection and reward
     * choices remain open until the Spain/England decision maker and (for
     * excess loot) the expedition owner have answered.
     */
    pendingWorldPiracy?: {
        power: Power;
        captain: string;
        target: "spain" | "portugal";
        zone: string;
        hits: number;
        rewards: Record<string, number>;
        step: "fortress" | "withhold" | "reward" | "discard";
        fortressProtection: boolean;
        fortressCandidates?: string[];
        withheld?: {index: number; value: Treasure};
    };
    worldFortressesBuilt?: number;
    /** Spanish Armada: strength 2/4/6/8 and current port or sea zone. */
    armada?: {strength: 2 | 4 | 6 | 8; location: string; land?: LandStack; leaders?: string[]};
    /** Armada Turn Track return year after elimination. */
    armadaReturn?: number;
    /** Spain has conquered the Philippines and uses the fifth treasure box. */
    philippinesSpanish?: boolean;
    pragueCulturalCenter?: string;
    hreCapital?: string;
    /** Rule 23.6: the Huguenot (France) capital, designated by a rebellion. */
    protestantCapital?: string;
    /** Rule 23.6: the Dutch (Netherlands) capital, designated by a rebellion. */
    dutchCapital?: string;
    /** Rule 23.6: the area's capital marker is on the Turn Track after a loss. */
    protestantCapitalOffMap?: boolean;
    dutchCapitalOffMap?: boolean;
    unionOfArras?: boolean;
    /** Year in which #109 blocks Protestant rebellions in the Netherlands. */
    unionOfArrasTurn?: number;
    dutchSpanishHome?: boolean;
    /** #111: Paris is treated as a split French/Huguenot home space. */
    parisHuguenotHome?: boolean;
    /**
     * Rule 17.2(c): Spanish regulars (Walloons) built in the Netherlands so far
     * this game.  The three printed Walloon counters are the whole allowance.
     */
    walloonsBuilt?: number;
    gregorianNext?: Power;
    /** #101 response window opened after the named power finished its turn. */
    gregorianResponse?: {after: Power; responder: Power};
    hawkinsBonus?: boolean;
    patronReturn?: Record<string, number>;
    pendingCardDraws?: {power: Power; turn: number; amount: number}[];
    skipImpulse?: Power[];
    /** Action-phase impulses each power has taken this turn (year). */
    actionTurnsThisTurn?: Partial<Record<Power, number>>;
    stormImpulse?: number;
    stormMoved?: string[];
    haremImpulse?: number;
    /**
     * Impulse in which each power declined its #16 impulse-start window.  The
     * card is offered at most once per holder per Ottoman impulse, so only a
     * holder that actually declined is suppressed for the rest of that
     * impulse; a card transferred to another power can still be offered to the
     * new holder.
     */
    haremDeclinedImpulse?: Partial<Record<Power, number>>;
    dragutFought?: boolean;
    pendingAbjuration?: {offers: {power: Power; space: string}[]};
    /**
     * Rule 6.2: a power may never retrieve from the discard pile a card it
     * played as an Event, Response or Combat card during the same turn.  The
     * Virgin Queen (#36), Gouvernante de France (#33 -> Grand Tour) and Papal
     * Bull (#5 -> Holy League) retrievals all have to honour it.
     */
    playedThisTurn?: Partial<Record<Power, string[]>>;
    /**
     * Scenario Book Card FAQ #36: the Virgin Queen "can be used to retrieve a
     * previously canceled card from the discard pile".  Played-but-canceled
     * cards are recorded here as well as in `playedThisTurn`, so the retrieval
     * filter can lift the rule 6.2 bar for exactly those cards.
     */
    cancelledThisTurn?: Partial<Record<Power, string[]>>;
    lockedCards?: Partial<Record<Power, string[]>>;
    elizabethExcommunicated?: boolean;
    /** Rule 9.5: England executed Mary Queen of Scots (a -3 CP reduction). */
    maryExecuted?: boolean;
    /**
     * Rule 9.4 step 3: one payment covers the total CP cost of every
     * declaration made in the same diplomacy step, so overpaid CP carries over
     * to the next declaration of that step.
     */
    warCredit?: Partial<Record<Power, number>>;
    cyprusTarget?: string;
    cyprusAwarded?: boolean;
    /**
     * Rule 17.3: naval counters eliminated in combat or assault wait on the
     * next turn of the Turn Track and return to the force pool during that
     * turn's Card Draw.  Keyed by controller so allied-minor counters obey the
     * same rebuild delay.  Dry Dock losses are not recorded.
     */
    navalLost?: Partial<Record<Controller, NavalStack>>;
    /** Protestant ships in their rule 17.3 rebuild delay, by origin (23.6). */
    protestantNavalLost?: Partial<Record<ProtestantOrigin, NavalStack>>;
    /**
     * Naval leaders returning from the pool whose home port has not been
     * chosen yet. The leader stays in the pool until the owning player picks
     * one of `ports` during Spring Deployment; if the turn is ended first, the
     * first still-legal port is used automatically.
     */
    navalLeaderArrivals?: {leader: string; power: Power; ports: string[]}[];
    /**
     * Tournament scenario: William of Orange has arrived on the Turn Track but
     * the Protestant player has not yet chosen whether to place him in the
     * capital (La Rochelle) or hold him in the pool so he can lead a rebellion.
     * Rule: Scenario Book p. 9 "Leaders Held Off-Map" footnote.
     */
    orangeArrivalPending?: boolean;
    /**
     * #18 City State Rebels losses awaiting the target controller's allocation.
     * Each hit is assigned to one land or naval unit by `chooseCityRebelsLoss`;
     * the automatic order resolves any hits left to the fallback. Because the
     * choice is only opened while more units than hits remain, it can never
     * change whether the fortress is emptied, only which units are removed.
     */
    pendingCityRebels?: CityRebelsLossChoice;
    /**
     * A Science Bonus treasure was played and the power must choose one of the
     * unclaimed bonuses it is eligible for (rule 11 / 22.2).
     */
    pendingScienceTreasure?: {power: Power};
    /** Rule 18.5 step 4 choice pending before conversions are allocated. */
    pendingConversion?: PendingConversion;
    /**
     * Further conversion batches from the same event/action, kept in order
     * behind `pendingConversion`.  Batches without a Step 4 choice wait here
     * too, so their target selection still runs after the earlier batches.
     */
    pendingConversionQueue?: PendingConversion[];
    /**
     * After Irish Rebellion places rebels in Ulster, the allied power may
     * move them one space as per section 24.2 step 6.
     */
    pendingRebelMove?: {power: Power; space: string; minor: MinorPower};
    /**
     * #57 FAQ: after Ireland allies, England removes half (rounded down) of
     * the combined Dublin + Kinsale regulars, then mercenaries, in any
     * combination across the two spaces.  Each move takes one unit.
     */
    pendingIrishLoss?: {power: Power; regular: number; merc: number};
    /**
     * Winter attrition losses awaiting the owner's choice of unit type. The
     * automatic result is already on the board; the Card Draw choice stage may
     * swap it, and ending the turn keeps the automatic composition. A stack
     * eliminated outright for want of winter quarters is recorded too, so its
     * owner can confirm the removed composition.
     */
    winterLossChoices?: WinterLossChoice[];
    /**
     * Land stacks the Winter Phase returned home which the owner may still
     * re-target or re-split during Card Draw.  The automatic placement is
     * already on the board, so dropping the record keeps it (rule 20.4).
     */
    winterReturnChoices?: WinterReturnChoice[];
    /**
     * Naval squadrons the Winter Phase returned to a port which the owner may
     * still move between equidistant ports during Card Draw (rule 20.4).
     */
    winterNavalReturnChoices?: WinterNavalReturnChoice[];
    /**
     * World Map expeditions the Winter Phase sent to an entry zone or a colony
     * which the owner may still re-target during Card Draw (rule 20.4). The
     * automatic result is already applied, so dropping the record keeps it.
     */
    winterCaptainChoices?: WinterCaptainChoice[];
    /** Next id handed to a winter return / loss record. */
    winterChoiceSeq?: number;
    /**
     * Winter naval losses awaiting the owner's confirmation. Rule 20.4
     * eliminates the whole squadron when no port can receive it; the automatic
     * elimination is already on the board, and the Card Draw choice stage lets
     * the owner record the lost ship types or keep the automatic composition.
     */
    winterNavalLossChoices?: WinterNavalLossChoice[];
    /**
     * Rule 20.1: the two Unrest markers the Ottoman places near the Morisco
     * unit at Winter.  The automatic pair is already on the map; achieving the
     * choice during Card Draw replaces it before Diplomacy begins, and skipping
     * keeps it.
     */
    pendingMoriscoUnrest?: MoriscoUnrestChoice;
    /**
     * Rule 20.4: Don John may switch into an Army Leader and return to either
     * Spanish capital instead of wintering in port with his fleet.  The
     * automatic result keeps him as a naval leader; the Card Draw choice may
     * switch him, and skipping keeps the automatic result.
     */
    pendingDonJohnReturn?: {zone: string; port?: string; capitals: string[]};
    /**
     * Rule 22.2: a modified 10-12 or 13-14 lets the player choose how to split
     * the scientist award between VP and a science bonus.  Unset keeps the
     * previous automatic split.
     */
    patronagePreference?: Partial<Record<Power, "vp" | "bonus">>;
    spanishRoadAvailable?: boolean;
    /** Impulse in which #3's special move may still be used. */
    spanishRoadImpulse?: number;
    /** Army leaders in a besieged space at the start of this impulse (#3 FAQ). */
    leadersBesiegedAtImpulse?: {impulse: number; leaders: string[]};
    /** Beacon Fires: next interception by this power succeeds and gains +2 dice. */
    navalDiceBonus?: {power: Power; amount: number};
    /** Naval units loaned to an ally for one turn (rule 9.2). */
    loanedNaval?: {lender: Power; borrower: Power; kind: "galley" | "galleon" | "racebuilt"; fromPort: string; toPort: string; leader?: string; origin?: ProtestantOrigin}[];
    /** Portugal has entered play and its three-treasure row. */
    portugalEntered?: boolean;
    portugueseTreasures?: Treasure[];
    /** Galleons assigned to the Treasure Fleet escorts box. */
    treasureFleetEscorts?: number;
    /**
     * Rule 10.1: galleons move into *or* out of the Treasure Fleet Escorts
     * box, "but not in both directions in the same turn".  Reset in Spring.
     */
    treasureFleetDirection?: "in" | "out";
    /** Number of completed circumnavigations (first 2 VP, later 1 VP). */
    circumnavigations?: number;
    /** +2 Wedding Festivities marker placed on a French marriage. */
    marriageFestivities?: Power;
    /** Year in which Protestant rebellions in France are blocked by #33. */
    protestantRebellionBlockedTurn?: number;
    /** Sea captains on the Turn Track, returning to the pool in a future year. */
    seaCaptainReturn?: Record<string, {power: Power; turn: number}>;
    /** Ottoman/Persian and HRE/Polish off-map conflicts. */
    foreignWars: Partial<Record<Power, ForeignWarState>>;
    /**
     * A Foreign War card has just been played and the affected power still has
     * to choose its 3-8 land units.  The affected power acts even when another
     * power played the event, so this is a separate interaction window.
     */
    pendingForeignWar?: {power: "ottoman" | "hre"};
    /** Context gates response and combat cards at their printed timing. */
    cardWindow?: CardWindow;
    /** Sea captains available under this scenario's power cards. */
    seaCaptainsAvailable: string[];
    /** Science bonuses available under this scenario's patronage chart. */
    scienceBonusesAvailable: string[];
    /** Official Protestant Spaces track at setup, and the map count then. */
    protestantSpacesStart: number;
    protestantSpacesMapAtStart: number;
    /**
     * Protestant spaces that the printed track counts but the reduced map does
     * not draw, split by religious struggle area.  `Initial` is the printed
     * surplus at setup; `Converted` records how many of those spaces Catholic
     * conversions have removed.
     */
    protestantOffMapInitial?: Record<ReligionArea, number>;
    protestantOffMapConverted?: Record<ReligionArea, number>;
    /** Filled in by playerView: public counts, hidden deck contents. */
    deckCount?: number;
    futureDeckCount?: number;
    discardCount?: number;
    handCounts?: Partial<Record<Power, number>>;
    treasureCounts?: Partial<Record<Power, number>>;
    /** Public count of the face-down treasure pool (rule 6.3). */
    treasurePoolCount?: number;
    /** Public count of the Portuguese row, whose values no player may view (6.3). */
    portugueseTreasureCount?: number;
    /** Public count of each power's face-down Home cards (identities hidden). */
    homeCardSetAsideCounts?: Partial<Record<Power, number>>;
    springDone: Power[];
    patronizedThisTurn: string[];
    cardDrawDone: Power[];
}

export interface ForeignWarState {
    power: "ottoman" | "hre";
    cardId: string;
    enemy: "Persia" | "Poland";
    enemyUnits: number;
    /** Major-power units and an optional army leader sent off-map. */
    units: LandStack;
    leaderId?: string;
    winnerVp: boolean;
    status: "setup" | "active";
}

export interface RoyalDef {
    id: string;
    name: string;
    nameZh?: string;
    power: Power;
    gender: "male" | "female";
    /** Family tag: Valois or Hapsburg royals may not intermarry. */
    family?: "valois" | "hapsburg";
    /** Age is not printed in the Scenario Book; it is left undefined. */
    age?: number;
    /** Turn the royal enters the game. */
    turn?: number;
    /** Current eligibility rating (campaign/tournament may lower it). */
    eligibility?: number;
    /** Scenario status: captured/dead/unused royals cannot be betrothed. */
    status?: "captured" | "dead" | "unused" | "available" | "aged";
    alive: boolean;
    married: boolean;
}

export const ROYALS: RoyalDef[] = [
    {id: "elizabeth", name: "Elizabeth I", power: "england", gender: "female", age: 26, alive: true, married: false},
    {id: "philip", name: "Philip II", power: "spain", gender: "male", family: "hapsburg", age: 32, alive: true, married: false},
    {id: "maryScots", name: "Mary Queen of Scots", power: "france", gender: "female", age: 17, alive: true, married: false},
    {id: "henryIII", name: "Henry III", power: "france", gender: "male", family: "valois", age: 28, alive: true, married: false},
    {id: "rudolf", name: "Rudolf II", power: "hre", gender: "male", family: "hapsburg", age: 17, alive: true, married: false},
];

export type VictoryReason =
    | "military"
    | "protestantReligious"
    | "catholicReligious"
    | "catholicRebellion"
    | "standard"
    | "domination"
    | "timeLimit";

export const VICTORY_TEXT: Record<VictoryReason, { en: string; zh: string }> = {
    military: {en: "Military victory: control enough key cities", zh: "军事胜利：控制足够多的关键城市"},
    protestantReligious: {en: "Protestant religious victory: at least 50 Protestant spaces", zh: "新教宗教胜利：新教地区达到 50 个"},
    catholicReligious: {en: "Catholic religious victory: Protestant spaces reduced to 9 or fewer", zh: "天主教宗教胜利：新教地区降至 9 个或以下"},
    catholicRebellion: {en: "Catholic rebellion victory: the Gunpowder Plot succeeds and Spain wins", zh: "天主教叛乱胜利：火药阴谋成功，西班牙获胜"},
    standard: {en: "Standard victory: reach 25 VP", zh: "标准胜利：达到 25 分"},
    domination: {en: "Domination victory: from Turn 4, under 25 VP and at least 5 VP ahead of every opponent", zh: "支配胜利：第 4 回合起，VP 低于 25 且领先所有对手至少 5 分"},
    timeLimit: {en: "Time-limit victory: highest score at the end of turn 7", zh: "时限胜利：第 7 回合结束时分数最高"},
};
export const victoryText = (reason: VictoryReason, locale: VQLocale = "zh_CN"): string => {
    const entry = VICTORY_TEXT[reason];
    return locale === "en" ? entry.en : entry.zh;
};
export const royalName = (royal: RoyalDef, locale: VQLocale = "zh_CN"): string =>
    locale === "en" ? royal.name : (royal.nameZh ?? royal.name);
