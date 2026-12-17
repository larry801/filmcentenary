import {AllianceBox, GoalId, Power, PowerOrMinor, SpaceId, UnitKind} from "../../types";
import type {ScenarioId} from "./ids";

/**
 * One unit of a scenario's printed setup: the campaign shape plus the two
 * markers later scenarios print (`eliteColonialEf`, `arab`).
 */
export interface ScenarioUnitSetup {
  owner: PowerOrMinor;
  kind: UnitKind;
  space: SpaceId | null;
  /** null = reserve armies holding box. */
  steps: 1 | 2;
  special?: "indian" | "arab" | "eliteColonialEf";
}

export interface ScenarioFortSetup {
  space: SpaceId;
  power: PowerOrMinor;
  level: 1 | 2 | 3;
  /** 33.2.3: the Indian fort never degrades. */
  indian?: boolean;
}

/** A printed `power` value start on one of a power's tracks. */
export interface ScenarioPowerStart {
  stability: number;
  /** Printed manpower marker; omitted means "derive from the key tracks". */
  manpower?: number;
  /** UK colonial / OT Arab manpower. */
  secondaryManpower?: number;
  industry: number;
  /** Printed territorial key total (used when the board cannot derive it). */
  territorialKeys?: number;
  /** Printed colonial key total (used when the board cannot derive it). */
  colonialKeys?: number;
  /** Printed Arab key total. */
  arabKeys?: number;
  cityOfLight?: number;
  citizenship?: string[];
  government?: "secondEmpire" | "thirdRepublic";
  unified?: boolean;
  tsrr?: boolean;
  autoIndustry?: boolean;
  alliance?: AllianceBox;
  /** Alliance Track boxes of the Major Power Influence Track chits. */
  mpit?: {te: number; ta: number; neutral: number};
  powerProjection?: number;
  cardMarkers?: number;
  /** National Goals kept from the opening `draw 3, keep 1` (1870/1880 print one). */
  startingGoals?: number;
  /**
   * 33.1 Imperial Germany: the one-time "+1 manpower during the end phase" after
   * unification was already granted before this scenario's start.  1880 starts
   * with Germany unified and prints Manpower 5 on 10 territorial keys (the track
   * gives 4), so the bonus is in force from the opening.
   */
  imperialGermanyGranted?: boolean;
}

/**
 * Italy's printed status: before unification the four minor powers, otherwise
 * the unified Kingdom with its own units and control markers.
 */
export interface ScenarioItalySetup {
  /** True when the scenario starts with the Kingdom of Italy on the map. */
  unified: boolean;
  /** 22.3.1-style extra counters granted by the scenario's own setup. */
  reinforcements?: {armies: number; squadrons: number; dreadnoughts?: number};
  /** Alliance Track box of Italy's own chit. */
  alliance?: AllianceBox;
  /** Printed influence of Italy's own MPIT column. */
  mpit?: {te: number; ta: number; neutral: number};
}

/** A truce printed on a scenario's display setup ("1 turn FR Truce"). */
export interface ScenarioTruce {
  a: Power;
  b: Power;
  turns: number;
}

/**
 * Scenario-specific rules that are not setup data, transcribed from the
 * playbook pages and read through `engine/scenario.ts` rather than hard-coded.
 */
export interface ScenarioSpecialRules {
  /**
   * `IE_playbook.pdf` p. 3: tutorial VPs are not counted; false means the final
   * score is stability only.
   */
  countVp: boolean;
  /**
   * Decisive end-of-turn NG draw turns: campaign 1/3/5 (2.4 / 20.11), 1870 3/5,
   * 1880 4/6 ("instead of turns 3 and 5").
   */
  ngDrawTurns: number[];
  /** How many NGs a power draws before the first prep phase (0 = none). */
  startingGoalDraw?: Partial<Record<Power, number>>;
  /**
   * 20.11 end-phase draw-size overrides: 1870/1880 print GE drawing only 2 NGs.
   */
  ngDrawCount?: Partial<Record<Power, number>>;
  /** 33.1 Blood and Iron! (campaign only): GE may search its deck for Unification!. */
  bloodAndIron?: boolean;
  /** Per-scenario extra cards dealt in every prep phase. */
  extraPrepCards?: Partial<Record<Power, number>>;
  /** 1870: FR may concede the Franco-Prussian War before the first prep phase. */
  francoPrussianWar?: boolean;
  /** 1880: five random action cards plus the Berlin Conference on top of the deck. */
  berlinConference?: boolean;
  /**
   * Scenario 4 (p. 7) is a modifier but a scenario may print its own "no GW"
   * reading; `noGw` is the runtime setupData flag.
   */
  allowsNoGw?: boolean;
  /** Playbook p. 7-10: the Great War tutorial starts at GW turn 0's maneuver step. */
  gwTutorial?: GwTutorialSetup;
  /** Playbook pp. 8-10: alternate-history GW setups use the common procedure. */
  altGw?: AltenateGwSetup;
  /** Printed GW-specific special rules (tutorial p. 7). */
  gwSpecial?: {
    /** "If AU does not launch a land battle against Serbia on GW turn 0 they lose one stability." */
    auSerbiaBattleOrStability?: boolean;
    /** "The UK cannot amphibiously assault GE home spaces containing a GE naval unit(s)." */
    ukNoAmphibiousGermanPorts?: boolean;
    /** "OT will join the Triple Alliance during the winter step of GW turn 0." */
    ottomanJoinsTaInWinter?: boolean;
  };
}

/** Playbook p. 7: the Great War tutorial's printed starting position. */
export interface GwTutorialSetup {
  /** GW turn the scenario opens with. */
  turn: number;
  /** Printed wartime initiative order, with the bonus slot spelled out. */
  order: (Power | "bonus")[];
  /** The power that takes the bonus impulse on GW turn 1. */
  bonusFor?: Power[];
  te: Power[];
  ta: Power[];
  neutrals: Power[];
  /** Permanent events in effect at the start. */
  permanentEvents: {machineGuns?: boolean; hydraulicRecoil?: boolean};
  /** Canals in effect at the start. */
  canals: {suez?: boolean; kiel?: boolean};
  /** UK "I Want You" bonus armies from the National Will Step. */
  ukBonusArmies?: number;
}

/**
 * Playbook pp. 8-10: the alternate-history GW setups, transcribed from the printed
 * procedure; numbered "control N keys" choices stay player decisions.
 */
export interface AltenateGwSetup {
  /** Printed alliances ("Alliances: TA: UK, AU, and RU. TE: GE, FR, and OT."). */
  te: Power[];
  ta: Power[];
  neutrals: Power[];
  /** Common: each power's printed list of explicit control. */
  control: Partial<Record<Power | "Italy", SpaceId[]>>;
  /** "Control all home spaces" shorthand. */
  allHomeSpaces?: Partial<Record<Power | "Italy", boolean>>;
  /** Number of uncontrolled keys each power may take, split by region. */
  uncontrolledKeys: Partial<Record<Power | "Italy", {africa: number; asia: number}>>;
  /** Build points per power (each raises stability or industry by one). */
  buildPoints: Partial<Record<Power | "Italy", number>>;
  /**
   * Printed unit inventories.  `flags` carries the printed distinctions a plain
   * kind lacks (UK "1 British, 3 Indian", OT "3 Turkish, 1 Arab") per 33.2.1/33.6.
   */
  units: Partial<Record<Power | "Italy", {kind: UnitKind; count: number; flags?: {indian?: true; arab?: true; cw?: true}}[]>>;
  /** Powers that start the scenario at war. */
  startingWars?: {attacker: Power; defender: Power | string; minorTarget?: {minor: string; ally: Power | null}}[];
  /** "Trans-Siberian RR: Complete". */
  tsrrComplete?: Power[];
  /** Independent Poland's printed markers (scenario 2). */
  independentPoland?: boolean;
  /** Minor power / Italian control the setup writes outside the player lists. */
  minorControl?: {space: SpaceId; control: PowerOrMinor}[];
  /** Printed extra alliances with minor powers ("Alliance with Papal States"). */
  minorAlliances?: {power: Power; minor: string}[];
}

/** One complete printed scenario. */
export interface ScenarioDef {
  id: ScenarioId;
  name: string;
  nameZh: string;
  /** Campaign turn the scenario starts on (1-based, shared with the campaign). */
  firstTurn: number;
  /** Campaign turn the scenario ends on. */
  lastTurn: number;
  wtt: number;
  powers: Record<Power, ScenarioPowerStart>;
  units: ScenarioUnitSetup[];
  forts: ScenarioFortSetup[];
  diplomacy: {power: Power; space: SpaceId}[];
  influence: {power: Power; space: SpaceId}[];
  pacification: {space: SpaceId; value: number}[];
  /**
   * Printed "Ally marker" entries: a minor already allied at the start (4.8 /
   * 12.5.3) — 1870 GE has Bavaria and Saxony; 1880 RU has Romania, Serbia, Bulgaria.
   */
  allyMarkers?: {power: Power; minor: string; space: SpaceId}[];
  controlOverrides: {space: SpaceId; control: PowerOrMinor | null; home?: Power | null; keyType?: "territorial" | "colonial"}[];
  /** Printed control markers for places absent from this map, kept as off-map state records. */
  offMapControlMarkers?: {key: string; power: Power; name: string; nameZh: string}[];
  powerProjection: Record<Power, number>;
  removedCards: string[];
  /**
   * Removed cards whose *effects* the scenario treats as already in force.  A
   * card in `removedCards` is gone from the game, so a live predicate that keys
   * off "was this played" would read the scenario as if the event never
   * happened; these flags seed that state at setup.  1870/1880 remove The Dual
   * Monarchy (AU starts with Hungarian citizenship) and 1880 also removes Meiji
   * Restoration (Japan stands on the board with 1 army and 1 squadron, 3.4.6).
   */
  historicalEvents?: {
    /** A047: AU-8 Kaiserreich and A048 Multicultural Empire become playable. */
    dualMonarchy?: boolean;
    /** A072: Japan is in play (12.5.3 diplomacy, 3.4.6, A096). */
    meiji?: boolean;
  };
  /** 20.3 End Phase Build Box roster. */
  buildBox: string[];
  truces?: ScenarioTruce[];
  /** Scenario plainly marks the Suez Canal complete. */
  suezComplete?: boolean;
  kielComplete?: boolean;
  italy?: ScenarioItalySetup;
  /** Minor powers that start with an IMP (independent minor power) marker. */
  independentMinors?: string[];
  /**
   * Spaces carrying the printed IMP marker.  Marker and control are separate
   * facts: the campaign prints it on Egypt, Great Sand Sea and Sinai, and 1870
   * prints the markers without handing those spaces to Egypt.
   */
  independentMinorMarkers?: {minor: string; space: SpaceId}[];
  /**
   * Printed National Goal deck edits: add a goal, then drop one of two.
   */
  goalDeck?: {power: Power; add?: GoalId; removeOneOf?: GoalId[]}[];
  /**
   * Minor powers absorbed into a major power before the scenario's own start
   * (1880: "they have already unified Germany", so Bavaria, Saxony and Hanover
   * no longer exist).  Recorded in `G.eliminatedMinors` at setup so 4.2's counter
   * limits, 4.8's minor diplomacy and 16.2's nationality options read history.
   */
  absorbedMinors?: string[];
  special: ScenarioSpecialRules;
  notes: string[];
}

/** `CAMPAIGN_SETUP` compatibility alias: the campaign is a scenario like any other. */
export type CampaignSetup = ScenarioDef;
