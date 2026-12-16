import {LeaderDef, POWERS, Power} from "./general";
import {LEADER_NAME_ZH} from "./names";

/**
 * Leader ratings derived from tutorial battle examples, VASSAL module counter
 * images, and printed rules references.  Schwendi command 8 and Zrinyi
 * command 6 are confirmed in the 2024 Living Rules (rule 5.1 example).
 * Don John battle 1 and Drake piracy 2 are confirmed in the Scenario Book
 * tutorial (pp. 28-29).  Remaining values follow the VASSAL 4.6 counter set.
 */
export const LEADERS: LeaderDef[] = [
    // Ottoman
    {id: "mehmed", name: "Mehmed Pasha", power: "ottoman", kind: "army", battle: 1, command: 5, start: "pool"},
    {id: "lalaMustafa", name: "Lala Mustafa Pasha", power: "ottoman", kind: "army", battle: 1, command: 5, start: "istanbul"},
    {id: "sinanPasha", name: "Sinan Pasha", power: "ottoman", kind: "army", battle: 1, command: 6, start: "buda"},
    {id: "piyale", name: "Piyale Pasha", power: "ottoman", kind: "naval", battle: 2, start: "istanbul"},
    {id: "dragut", name: "Dragut", power: "ottoman", kind: "naval", battle: 2, piracy: 2, start: "algiers"},
    {id: "uluchAli", name: "Uluch Ali", power: "ottoman", kind: "naval", battle: 2, piracy: 1, start: "pool"},

    // Spain
    {id: "alba", name: "Duke of Alba", power: "spain", kind: "army", battle: 2, command: 6, start: "brussels"},
    {id: "parma", name: "Duke of Parma", power: "spain", kind: "army", battle: 2, command: 6, start: "milan"},
    // Rule 10 step 4 / 19.3 / 20.4: Don John may serve as an army leader or a
    // naval leader and may switch between the two.
    {id: "donJohn", name: "Don John of Austria", power: "spain", kind: "both", battle: 1, command: 5, start: "madrid"},
    {id: "santaCruz", name: "Marquis of Santa Cruz", power: "spain", kind: "naval", battle: 2, start: "seville"},
    {id: "medinaSidonia", name: "Duke of Medina Sidonia", power: "spain", kind: "naval", battle: 0, start: "corunna"},

    // England
    {id: "leicester", name: "Earl of Leicester", power: "england", kind: "army", battle: 1, command: 4, start: "london"},
    // Battle 1 / command 6 from the printed counter; enters on turn 4 (Leader Entry Table).
    {id: "norreys", name: "John Norreys", power: "england", kind: "army", battle: 1, command: 6, start: "pool"},
    {id: "howard", name: "Lord Howard of Effingham", power: "england", kind: "naval", battle: 1, start: "london"},
    {id: "drake", name: "Francis Drake", power: "england", kind: "naval", battle: 2, piracy: 2, start: "plymouth"},
    {id: "hawkins", name: "John Hawkins", power: "england", kind: "naval", battle: 1, piracy: 1, start: "portsmouth"},

    // France
    {id: "guise", name: "Duke of Guise", power: "france", kind: "army", battle: 2, command: 5, start: "paris"},
    {id: "montmorency", name: "Anne de Montmorency", power: "france", kind: "army", battle: 1, command: 6, start: "lyon"},
    {id: "henryIII", name: "Henry III", power: "france", kind: "army", battle: 0, command: 4, start: "paris"},
    {id: "joyeuse", name: "Duke of Joyeuse", power: "france", kind: "army", battle: 0, command: 4, start: "bordeaux"},

    // Holy Roman Empire
    {id: "schwendi", name: "Lazarus von Schwendi", power: "hre", kind: "army", battle: 2, command: 8, start: "vienna"},
    {id: "zrinyi", name: "Nikola Zrinyi", power: "hre", kind: "army", battle: 2, command: 6, start: "pressburg"},
    {id: "mansfeld", name: "Count of Mansfeld", power: "hre", kind: "army", battle: 1, command: 5, start: "prague"},

    // Protestant
    {id: "coligny", name: "Gaspard de Coligny", power: "protestant", kind: "army", battle: 1, command: 5, start: "laRochelle"},
    {id: "navarre", name: "Henry of Navarre", power: "protestant", kind: "army", battle: 2, command: 6, start: "toulouse"},
    {id: "orange", name: "William of Orange", power: "protestant", kind: "army", battle: 0, command: 5, start: "pool"},
    {id: "maurice", name: "Maurice of Nassau", power: "protestant", kind: "army", battle: 2, command: 6, start: "pool"},
];

/** Rule 5.1 default army leaders: battle 0, command 6 (Ottoman 8). */
export const DEFAULT_LEADERS: LeaderDef[] = [
    {id: "default-ottoman", name: "Default Ottoman Leader", power: "ottoman", kind: "army", battle: 0, command: 8},
    {id: "default-spain", name: "Default Spanish Leader", power: "spain", kind: "army", battle: 0, command: 6},
    {id: "default-england", name: "Default English Leader", power: "england", kind: "army", battle: 0, command: 6},
    {id: "default-france", name: "Default French Leader", power: "france", kind: "army", battle: 0, command: 6},
    {id: "default-hre", name: "Default Holy Roman Leader", power: "hre", kind: "army", battle: 0, command: 6},
    {id: "default-protestant", name: "Default Protestant Leader", power: "protestant", kind: "army", battle: 0, command: 6},
];

export const DEFAULT_LEADER_BY_POWER: Partial<Record<Power, LeaderDef>> = Object.fromEntries(
    DEFAULT_LEADERS.map((leader) => [leader.power, leader]),
);

/** English sea captains that can be used as naval leaders for one turn (10.2). */
export const SEA_CAPTAIN_LEADERS: LeaderDef[] = [
    {id: "captain-hawkins", name: "Hawkins", power: "england", kind: "naval", battle: 1},
    {id: "captain-drake", name: "Francis Drake", power: "england", kind: "naval", battle: 1},
    {id: "captain-frobisher", name: "Frobisher", power: "england", kind: "naval", battle: 1},
    {id: "captain-raleigh", name: "Raleigh", power: "england", kind: "naval", battle: 1},
    {id: "captain-cavendish", name: "Cavendish", power: "england", kind: "naval", battle: 1},
];

export const SEA_CAPTAIN_LEADER_BY_CAPTAIN: Record<string, string> = {
    hawkins: "captain-hawkins",
    drake: "captain-drake",
    frobisher: "captain-frobisher",
    raleigh: "captain-raleigh",
    cavendish: "captain-cavendish",
};

export const LEADER_BY_ID: Record<string, LeaderDef> = Object.fromEntries(
    [...LEADERS, ...DEFAULT_LEADERS, ...SEA_CAPTAIN_LEADERS].map((l) => [l.id, l]),
);

for (const leader of [...LEADERS, ...DEFAULT_LEADERS, ...SEA_CAPTAIN_LEADERS]) {
    leader.nameZh ??= LEADER_NAME_ZH[leader.id];
}

/**
 * Is this leader usable in the given role?  A `both` leader (Don John) counts
 * as an army leader and as a naval leader wherever either role matters.
 */
export const leaderIsArmy = (id: string): boolean => {
    const kind = LEADER_BY_ID[id]?.kind;
    return kind === "army" || kind === "both";
};

export const leaderIsNaval = (id: string): boolean => {
    const kind = LEADER_BY_ID[id]?.kind;
    return kind === "naval" || kind === "both";
};

export const leaderIsKind = (id: string, role: "army" | "naval"): boolean =>
    role === "army" ? leaderIsArmy(id) : leaderIsNaval(id);

/** Same role test applied to a definition the caller already holds. */
export const isArmyKind = (def: {kind?: string} | undefined): boolean =>
    def?.kind === "army" || def?.kind === "both";

export const isNavalKind = (def: {kind?: string} | undefined): boolean =>
    def?.kind === "naval" || def?.kind === "both";

export const leaderName = (id: string, locale: "en" | "zh_CN" = "zh_CN"): string => {
    const def = LEADER_BY_ID[id];
    if (def === undefined) return id;
    return locale === "en" ? def.name : (def.nameZh ?? def.name);
};

export const leadersOf = (p: Power): LeaderDef[] => LEADERS.filter((l) => l.power === p);

export const startingLeaders: Record<Power, string[]> = Object.fromEntries(
    POWERS.map((p) => [p, leadersOf(p).filter((l) => l.start !== "pool").map((l) => l.id)]),
) as Record<Power, string[]>;
