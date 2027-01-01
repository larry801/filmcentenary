/**
 * Imperial Elegy — shared types.
 *
 * State stays JSON-serializable: boardgame.io persists it and sends it to every
 * client.  Unit counters live in a flat record and stacks are arrays of unit ids.
 */

import type {ScenarioId} from "./constant/scenarios/ids";

export type Power = "GE" | "UK" | "FR" | "AU" | "RU" | "OT";

export const POWERS: readonly Power[] = ["GE", "UK", "FR", "AU", "RU", "OT"] as const;

/** Boardgame.io seat order is fixed by the rulebook (4.3): GE, UK, FR, AU, RU, OT. */
export const SEAT_ORDER: readonly Power[] = POWERS;

export type PowerOrMinor = Power | string;

/**
 * Rule 8.5 / 13.4.1 — the MPIT column of a unified Italy.  Italy is not a player
 * power, so its three influence counters live here rather than on `PowerState`.
 */
export interface ItalyMpit {
  te: number;
  ta: number;
  neutral: number;
}

export type SpaceId = string;
export type CardId = string;
export type GoalId = string;

export type GamePhase =
  | "prep"
  | "diplomacy"
  | "action"
  | "wartime"
  | "end"
  | "gwOutbreak"
  | "gwPlanning"
  | "gwManeuver"
  | "gwWinter"
  | "gameOver";

export type SpaceType = "key" | "capital" | "subcapital" | "territory" | "navalBase" | "navalBox";
export type KeyType = "territorial" | "colonial";
export type Region = "europe" | "africa" | "asia" | "northAmerica" | "pacific" | "naval";
export type Submap = "main" | "africa" | "asia" | "northAmerica" | "naval";
export type ConnectionType = "clear" | "difficult" | "severe" | "sea" | "tsrr";

export type AllianceBox =
  | "neutral"
  | "teAligned"
  | "teCommitted"
  | "taAligned"
  | "taCommitted";

/** The two Great War alliances (25.1): Triple Entente / Triple Alliance. */
export type GwSide = "te" | "ta";

/**
 * GW-10 Exhaustion: the two printed effects.  The choice is queued when the
 * card resolves and only takes effect at the end of the playing impulse.
 */
export type GwExhaustionMode = "stability" | "vp";

/** 27.1–27.3: action identities, shared by the flow, cards and controls. */
export type GwActionKind = "deploy" | "draft" | "refit" | "refitFleet" | "eliteCorps" |
  "landBattle" | "rail" | "march" | "naval" | "jointNaval";

export interface GwImpulseState {
  power: Power;
  turn: number;
  index: number;
  /** A new serial even when the same player/slot acts twice in succession. */
  serial: number;
  /** Legacy saves knew only that an action occurred, not which action. */
  budgetAction?: GwActionKind | "legacy";
  bonusAction?: GwActionKind;
  bonusPending?: boolean;
  /** Presence only: a CP-spent card's identity is private. */
  cardPlayed?: boolean;
  /**
   * The card this impulse played.  Public at that moment — 27.1/27.2 plays it
   * faceup and the log announces it — so the dock can name the card funding the
   * bonus action; storing it earlier would leak a card still in hand.  Only
   * `noteGwCard` sets it, at the play.
   */
  cardId?: CardId;
  acted: boolean;
}

/**
 * GW-10 Exhaustion's queued choice.  `turn` pins it to the GW turn it was played
 * in, so a stale save cannot fire it later.
 */
export interface GwExhaustionPending {
  mode: GwExhaustionMode;
  power: Power;
  turn: number;
}

export interface SpaceDef {
  id: SpaceId;
  name: string;
  nameZh: string;
  type: SpaceType;
  keyType?: KeyType;
  region: Region;
  submap: Submap;
  /** Ports list the naval boxes this space touches. */
  ports?: string[];
  /**
   * A printed naval-base station inside an ordinary port space (3.3.1): a
   * circle/triangle combined space, not a separate triangle.  Used by
   * `computePowerProjection` for the port+base pairing.
   */
  navalBase?: boolean;
  /** Minor power or player power that considers the space home. */
  home?: Power | null;
  minorHome?: string | null;
  /** Initial control: a power, an independent minor power, or null. */
  control: PowerOrMinor | null;
  /** Initial influence marker, if any. */
  influence?: Power | null;
  /** Flashpoint membership. */
  flashpoints?: string[];
  /** Printed map position (zone centroid from the VASSAL module). */
  x: number;
  y: number;
  /** Polygon in module coordinates. */
  polygon?: number[][];
  /** Special spaces from rules 3.4. */
  special?: "dardanelles" | "suez" | "egypt" | "tripoli" | "istanbul" | "denmark";
  /** Nationalities printed in the space. */
  nationalities?: string[];
  /**
   * 33.6 Local Autonomy: "Tunisia and Tripoli neither count as keys nor for power
   * projection unless OT can trace a LoC to the keys by land."  The two spaces print
   * no `keyType`; this conditional type is Ottoman-only and `recomputeTracks` still
   * applies the land-LoC test.
   */
  otLandLocKeyType?: KeyType;
}

export interface ConnectionDef {
  a: SpaceId;
  b: SpaceId;
  type: ConnectionType;
  /** For sea connections: the naval box or port pair. */
  note?: string;
}

export type UnitKind =
  | "army"
  | "reserveArmy"
  | "eliteCorps"
  | "expeditionary"
  | "eliteColonialEf"
  | "zouave"
  | "squadron"
  | "dreadnought"
  | "rebelArmy"
  | "italianArmy"
  | "usArmy"
  | "minorArmy";

export interface Unit {
  id: string;
  kind: UnitKind;
  /** Player power, minor power name, "REBEL:<name>", "IT", or "US". */
  owner: PowerOrMinor;
  /** Steps remaining: 2 = full, 1 = reduced, EC/EF = 1. */
  steps: number;
  space?: SpaceId | null;
  /** Naval units sit in a naval box or a port. */
  naval?: boolean;
  /** Attached to an army for ECs. */
  attachedTo?: string | null;
  /** Elite units have one step only. */
  elite?: boolean;
  /** Indian / Arab / scenario-specific markers. */
  flags?: Record<string, boolean | string | number>;
}

/**
 * The fields that decide a counter's display family (UK/OT variants): a live
 * `Unit` or the compact snapshot a log entry carries in place of the counter.
 */
export interface UnitIdentity {
  owner: string;
  kind: string;
  flags?: Record<string, boolean | string | number>;
}

export interface Fort {
  power: PowerOrMinor;
  level: 1 | 2 | 3;
  /** Indian fort never degrades (33.2.3). */
  indian?: boolean;
  /**
   * Rule 20.1: this phase's Militarism benefit protects the fort from the 20.2
   * degradation; 20.2 consumes and clears the flag immediately afterwards.
   */
  protectedThisPhase?: boolean;
}

export interface Rebellion {
  minor: string;
  /** 0 or +1 WoI marker (rules 20.8). */
  step: 0 | 1;
  /** Rebel armies are hostile to everybody unless liberated. */
  rebels: string[];
  /** 21.0 non-WoI rebels (Boxer, Qing intervention): tracked for the armies, not a WoI marker. */
  noWoi?: boolean;
}

export interface SpaceState {
  control: PowerOrMinor | null;
  /** Dynamic home-space changes (unification, annexation). */
  homeOverride?: Power | null;
  /** 4.7.1 / 16.2.4: a liberated nationality's home, retained after reconquest. */
  independentHome?: {power: string; nationality: string};
  /**
   * Dynamic key classification: A71 Urabi Revolt makes the Egyptian spaces
   * colonial home spaces for a UK/FR winner, so the Egypt key counts as colonial
   * instead of the printed territorial key.
   */
  keyTypeOverride?: KeyType;
  /** Wartime occupation is distinct from control (15.3). */
  occupiedBy?: PowerOrMinor | null;
  influence?: Power | null;
  diplomacy?: Power | null;
  /**
   * A032 American Civil War: while it is in effect, the UK and France may each
   * keep one diplomacy marker in The South.  `diplomacy` still holds the first
   * holder (so every single-marker reader sees one), and this holds any further
   * makers that coexist with it.  Ordinary spaces never carry more than one.
   */
  diplomacyExtra?: Power[];
  ally?: Power | null;
  fort?: Fort | null;
  /** Pacification value (0, 1, 2, ...). */
  pacification?: number;
  /**
   * True while a pacification marker is physically in the space: a 0-value marker
   * is real (12.11/12.11.2), so the value alone cannot tell "none" from "0".
   */
  pacificationMarker?: boolean;
  rebellion?: Rebellion | null;
  units: string[];
  /**
   * Trench battle marker (GW).  `attacker` is 28.1.1's printed Attacker — the
   * power(s) that attacked into the space when the marker was placed — because
   * afterwards either side may launch attacks there and the status names are
   * relative to that role.  Absent in saves written before the field existed.
   */
  trench?: { status: "attacker" | "deadlock" | "defender"; turn: number; attacker?: Power } | null;
  /**
   * GW terrain: the space contains trenches (28.1 gives every key one from GW turn
   * 1).  The battle *marker* above is only placed once an attacker has entered.
   */
  trenchLine?: boolean;
  /**
   * GW-01 Minor Power Entry: "powers with a strict neutrality marker cannot join
   * the GW."  Placed on an independent minor's home space and cleared if that
   * minor is ever brought in, so the join paths refuse first.
   */
  strictNeutrality?: boolean;
}

/**
 * One line of a power's final score, shared by the engine's goal scoring and the
 * stored breakdown so the panel prints the numbers the winner calculation used.
 */
export interface ScoreLine {
  goal: GoalId;
  vp: number;
  /** Ranked-goal metric and place, when the goal is not an achievement. */
  metric?: number;
  rank?: number;
  note?: string;
}

/** Everything that contributes to one power's final VP total. */
export interface ScoreBreakdown {
  /** VP already on the power display before end-of-game goal scoring. */
  bankedVp: number;
  /**
   * Goal VP included in `bankedVp`: 25.5 scores National Goals at the Great War
   * outbreak and clears the cards before the war begins.
   */
  bankedGoals: ScoreLine[];
  /** Second Rome VP included in `bankedVp` (the outbreak half of rule 33.5). */
  bankedSecondRomeVp: number;
  /** National Goals still in hand and scored at the end of the game. */
  goals: ScoreLine[];
  /**
   * Victoria bot (v2): a bot scores at most 10 VP from NG cards; `null` on a seat
   * with no cap (every human seat and the printed Rule 34 bot).  `goals` above keep
   * every scored card, so the cap is visible without hiding a line.
   */
  goalCap: number | null;
  /** Stability-track VP from the power display. */
  stabilityVp: number;
  /** End-of-game half of rule 33.5 (2 VP while Russia holds Istanbul). */
  secondRomeVp: number;
  /** 2.2.1 special VP from the GE Colonial Keys track (6+: +2 VPs). */
  colonialVp: number;
  gwVictoryBonus: number;
  total: number;
}

export interface PowerState {
  stability: number;
  manpower: number;
  /** UK colonial manpower / OT Arab manpower. */
  secondaryManpower?: number;
  industry: number;
  territorialKeys: number;
  colonialKeys: number;
  /** OT Arab keys. */
  arabKeys?: number;
  /** Markers / once-per-game flags. */
  cityOfLight?: number;
  citizenship: string[];
  rights: string[];
  /** Second Empire vs Third Republic (FR). */
  government?: "secondEmpire" | "thirdRepublic";
  /** GE unification state. */
  unified?: boolean;
  /** RU TSRR completion. */
  tsrr?: boolean;
  /** RU Scorched Earth still available. */
  scorchedEarth?: boolean;
  /** OT Jihad markers. */
  jihad?: number;
  /** UK India stability. */
  indiaStable?: boolean;
  /** UK imperial stability / India independent. */
  indiaIndependent?: boolean;
  /**
   * 33.2 Rapid Deployment: the once-per-war free naval movement action the UK gets
   * on entering a war (the Great War included).  `scope` records the granting war
   * and `spent` is set when used or declined, so it is never offered twice.
   */
  rapidDeployment?: RapidDeploymentGrant | null;
  /** Counters / cards. */
  hand: CardId[];
  homeCards: CardId[];
  selectedHomeCard: CardId | null;
  goals: GoalId[];
  goalDeck: GoalId[];
  /** VP scored so far (end of turn 7 / GW outbreak). */
  vp: number;
  /** 25.5: National Goal VP banked at the outbreak, kept for the score panel. */
  outbreakGoalScores?: ScoreLine[];
  /** 25.5: stability VP snapshot applied when the outbreak goals were scored. */
  outbreakStabilityVp?: number;
  /** 33.5: Second Rome VP banked at the outbreak, kept for the score panel. */
  outbreakSecondRomeVp?: number;
  alliance: AllianceBox;
  mpit: { te: number; ta: number; neutral: number };
  /** Reserve armies held off map. */
  reserves: string[];
  /** CP chain cards (max 2). */
  cpChain: CardId[];
  /** Industrialization card. */
  industryCard: CardId | null;
  autoIndustry: boolean;
  /**
   * Faceup reminder cards placed in front of this player (e.g. A082 Wilhelm II
   * in front of Germany). Public information, kept out of discard/discard piles.
   */
  reminders?: CardId[];
  /** Generic persistent card flags, e.g. machineGuns. */
  flags: Record<string, number | boolean | string>;
  /** Wartime / GW bookkeeping. */
  warBudget?: number;
  gwBudget?: number;
  gwCard?: CardId | null;
  gwHandLimit?: number;
  eliminated?: boolean;
  /**
   * 29.1 blockade: the player's current *maximum* industry level — printed 7 for
   * Germany, 6 for the rest — dropping by one at the end of every GW year (never
   * below 3), with current industry clamped to it.  Optional so older saves fall
   * back to the printed maximum.
   */
  maxIndustry?: number;
  /** Bonus card markers (+1 / -1).  These are discarded after the deal (10.3). */
  cardMarkers: number;
  /**
   * 10.3's exception: A094 The Boxer Rebellion's -1 card marker "until all the
   * rebels are destroyed".  Added to the transient `cardMarkers` at the deal and
   * never cleared by the end-of-deal discard.
   */
  persistentCardMarkers?: number;
}

/**
 * 20.3 — Non-Player Power Build Step bookkeeping.
 *
 * `minors` is the End Phase Build Box roster (3.5); `italy` counts destroyed
 * Italian units that 22.4 rebuilds once Italy is unified.  Optional so older saves
 * load; `endPhase.ts#buildBoxOf` falls back to the printed campaign roster.
 */
export interface NonPlayerBuildBox {
  minors: string[];
  italy: {italianArmy: number; squadron: number; dreadnought: number};
  /**
   * Rule 22.5(1): the Polish reserve armies holding box (3.8).  The Polish 4th and
   * 5th armies live here in peacetime and may be deployed by Poland's controller in
   * wartime; `engine/poland.ts` creates the box when Poland becomes independent.
   */
  poland?: PolishReserveBox;
}

/** Rule 22.5: the two Polish reserve-army counters held off map (3.8). */
export interface PolishReserveBox {
  /** Unit ids of the reserve armies currently held in the Polish box. */
  reserveArmies: string[];
}

/**
 * Alternate-GW build points (playbook p. 8, setup step 2): "Players can spend build
 * points to increase their industry and stability, each build point increases either
 * industry and stability by one."
 */
export interface BuildPointState {
  /** Build points still unspent, per power. */
  remaining: Partial<Record<Power, number>>;
  /** Total each power was granted, for the summary panel. */
  granted: Partial<Record<Power, number>>;
  /** Spends recorded so far, in order. */
  spends: {power: Power; field: "stability" | "industry"}[];
}

/**
 * Alternate-GW printed setup cursor (playbook p. 8 steps 3-5): public progress
 * only.  The secret unit positions live in each power's private flag bag until
 * every seat has deployed, when they are materialised on the board together.
 */
export interface AltGwSetupState {
  /** Step 3: powers in GW turn order, then the remaining seats. */
  keyOrder?: Power[];
  /** Step 3: printed Africa/Asia claims still owed by each power. */
  keyRemaining?: Partial<Record<Power, {africa: number; asia: number}>>;
  /** Step 3: current cursor in `keyOrder`. */
  keyIndex?: number;
  /** Step 3: picks left in the current placement (UK two, others one). */
  keyPicksLeft?: number;
  /** Step 3: public count of claimed keys, for the summary log. */
  keyClaimed?: number;
  /** True once step 3 ended and step 4 derived manpower from the final board. */
  keysDone?: boolean;
  /** Step 5: cursor over the six player powers. */
  deployPowerIndex?: number;
  /** Step 5: next on-map counter in that power's printed inventory. */
  deployUnitIndex?: number;
  /** True once step 5 began (the non-player Italian inventory is placed then). */
  deployStarted?: boolean;
  /** True once every player's secret deployment has been materialised. */
  done?: boolean;
}

export interface LogEntry {
  id: number;
  turn: number;
  phase: GamePhase;
  power?: Power;
  key: string;
  args?: Record<string, unknown>;
  /**
   * The Great War turn the entry happened in.  `turn` is the campaign turn, which
   * stops advancing at the outbreak (27.0), so the log's marker reads `GW n` from
   * this field.
   */
  gwTurn?: number;
  /** Public text is rendered from the key + args by the board. */
  text?: string;
}

/**
 * 33.2 Rapid Deployment: one free naval movement action, granted the first time the
 * UK enters a given war (a limited war or the Great War).
 */
export interface RapidDeploymentGrant {
  /** Which war the grant belongs to. */
  scope: "limited" | "gw";
  /** Turn of the grant (public bookkeeping only). */
  turn: number;
  /** True once the free action has been used or deliberately declined. */
  spent: boolean;
}

/** Rule 17.0: one free redeployment / naval movement action taken after a war. */
export interface WarFreeActionRecord {
  power: Power;
  side: "attacker" | "defender";
  action: "redeploy" | "naval";
  /**
   * Rule 17.0 / 12.15: a single free redeployment (or naval) action moves *all* the
   * power's eligible units, so `unitIds` is every unit moved; `from`/`to` describe
   * the first move and `moves` carries each unit's endpoints.
   */
  unitIds: string[];
  from: SpaceId;
  to: SpaceId;
  moves?: {unitId: string; from: SpaceId; to: SpaceId}[];
}

/**
 * Rule 8.2 / 14.2 — the declaration-driven Alliance Track shift: "A declaration of war
 * causes the defending power to shift away from the attacker one space ... If both
 * powers are in the neutral box, the defending power chooses which alliance box to shift
 * into."
 *
 * Kept on the war so the both-neutral choice is resumable (`moves.chooseAllianceShift`,
 * with `startWarManeuver` applying the default); `forced` records the 8.4 exception for a
 * fourth join.
 */
export interface DefenderDeclarationShift {
  /** The box the defender's chit started in. */
  from: AllianceBox;
  /** The box it reached, or null while the both-neutral choice is open. */
  to: AllianceBox | null;
  /** How many boxes the chit actually moved (0 at the track's extremes). */
  steps: number;
  /** True when rule 8.4's printed declaration exception allowed a fourth join. */
  forced: boolean;
  /** True while the defender still has to choose the first alliance box. */
  choice: boolean;
}

/**
 * Rule 8.2 applies to each attacked power: a two-power declaration straightens both
 * chits, and the co-defender can be forced into a full alliance just like the primary.
 * Kept beside `defenderShift` so the 8.4 exception stays countable (A12).
 */
export interface CoDefenderDeclarationShift extends DefenderDeclarationShift {
  /** The attacked co-defender whose chit moved. */
  power: Power;
}

/**
 * Rule 15.6 / 16.1.6: a player ally knocked out of a limited war because its capital
 * was occupied.  Recorded at the moment it happens, so a later recapture cannot erase
 * the treaty option the occupier earned ("Regardless of the war's outcome, an ally
 * knockout still occurs").
 */
export interface WarKnockoutRecord {
  /** The player ally that was knocked out (never a minor power, 15.6). */
  power: Power;
  /** The war side that occupied the capital. */
  by: "attacker" | "defender";
  /** Primary belligerent of the occupying side, for the log/treaty step. */
  occupier: Power;
  /**
   * Rule 16.1.6 — the power that actually made the knockout (the captor of the
   * capital), which chooses the losing side's treaty option.  Optional: older saves
   * fall back to `occupier`.
   */
  captor?: Power;
  /** 15.6 errata: no unoccupied home remains, so the captor chooses the destination. */
  needsDisplacement?: boolean;
  /** The capital that was occupied (kept even after a recapture). */
  capital: SpaceId;
  /** Campaign turn in which the knockout happened. */
  turn: number;
}

export interface WarSide {
  attacker: Power;
  /**
   * The defending primary belligerent.  13.4 resolves a declaration on a non-player with
   * a player ally to that ally; 15.4.2's lone non-player defender has no seat, so its
   * control id ("Serbia", "IT") is stored here, `minorTarget.ally === null` marks the war,
   * and player-only paths must check `isPower(war.defender)` / `isLoneMinorWar(war)`.
   */
  defender: Power;
  /** Secondary belligerents that joined. */
  attackerAllies: Power[];
  defenderAllies: Power[];
  /** Minor powers fighting on each side. */
  attackerMinors: string[];
  defenderMinors: string[];
  warAim: "liberation" | "unification" | "conquest" | null;
  objectives: SpaceId[];
  /**
   * The war's rung — the only values the engine writes.  `startWarManeuver` resolves the
   * printed alliance-shift and initiative steps, the victory step carries the 16.2 treaty
   * chooser and `limitedWar.ts#demobilizeWar` its demobilisation tail; `phaseSteps.ts`
   * keeps the intermediate printed steps for the reference panel only.
   */
  status: "warAim" | "alliance" | "maneuver" | "victory" | "done";
  /**
   * Rule 14.0: player allies called into this war who refused; an ally cannot be
   * asked twice in the same war.  Optional for older saves.
   */
  refusedAllies?: Power[];
  /**
   * Rule 17.0: powers entitled to a free redeployment + free naval movement after the
   * war, in rule order (winning side first), recorded on the archived war.
   */
  freeActionEntitlements?: {power: Power; side: "attacker" | "defender"; order: 1 | 2}[];
  /** Rule 17.0: free actions actually taken, recorded on the archived war. */
  freeActions?: WarFreeActionRecord[];
  /**
   * Rule 8.2 / 14.2: the defender's declaration-driven Alliance Track shift; absent
   * for wars not declared with a live `declareWar` move (and for older saves).
   */
  defenderShift?: DefenderDeclarationShift | null;
  /**
   * Rule 8.2 / 14.1: the second attacked power's shift in a two-power declaration.
   * The primary's both-neutral choice uses `defenderShift`; the co-defender's
   * deterministic fallback is recorded here, with the same 8.4 `forced` flag.
   */
  coDefenderShift?: CoDefenderDeclarationShift | null;
  /**
   * The card that caused this declaration, when one did: Balance of Power "cannot be
   * played in response to Otto von Bismarck", so the UK's declaration-response move
   * reads this typed record instead of a face-down resolution flag.
   */
  declarationCard?: CardId | null;
  /**
   * Rule 14.2.1 / the Balance of Power card: powers that draw a card when this
   * war ends (the UK for entering, plus the one invited player that joined).
   */
  postWarDraws?: Power[];
  /** Balance of Power: players the UK invited and who actually joined. */
  postWarDrawCandidates?: Power[];
  /** The one invited player the UK selected for the card's additional draw. */
  postWarDrawChoice?: Power;
  /** CP war budgets. */
  budgets: Partial<Record<Power, number>>;
  /**
   * 13.7: defender cards played to add their CP to the war budget, one per defending
   * power, archived with the war for the log and the UI.
   */
  defenderBudgetCards?: {power: Power; card: CardId}[];
  initiative: Power[];
  /**
   * Rule 15.6: player allies knocked out of this war, in recorded order.  Written the
   * moment a capital is occupied so `classifyVictory` can still award the 16.1.6
   * treaty option after a recapture; classification also falls back to the live check.
   */
  knockedOut?: WarKnockoutRecord[];
  /** Treaties chosen by the victor. */
  treaties: string[];
  /**
   * 16.2: each applied treaty option with its target.  The rule allows at most one
   * option on a non-primary player, so the cap needs the allocation history, not just
   * the names in `treaties`.  A territorial cession in a 14.1 two-power declaration
   * covers both named defenders' spaces, so `targets` lists every non-primary power
   * the one option reached, while `target` stays the primary loser.
   */
  treatyTargets?: {option: string; target: PowerOrMinor | null; targets?: PowerOrMinor[]}[];
  /** 8.3 / 16.2: the two-primary harsh-terms shift has already resolved. */
  harshTermsApplied?: boolean;
  /** Who won (null if white peace). */
  victor: "attacker" | "defender" | null;
  /**
   * Rule 16.1/17.1: the primary victory classification, kept on the archived war for
   * the demobilisation blockade check (a player that won a major victory "can never be
   * blockaded"), which runs after the interactive treaty chooser.
   */
  victoryPrimary?: "major" | "normal" | "defensive" | "negotiated" | "whitePeace";
  /** Turns remaining on the truce after the war. */
  truceTurns: number;
  /** 15.0: consecutive passes since the last action. */
  passed: Power[];
  /** 15.2: more stacks can move as part of the same paid action. */
  movement?: {kind: "march" | "rail" | "naval"; unitIds: string[]; transported?: boolean};
  startedTurn: number;
  /**
   * Rule 13.4/13.5: set when this war was declared on a non-player power; the player
   * ally (when there is one) is the defending primary.  Optional for older wars.
   */
  minorTarget?: MinorWarTarget;
  /**
   * Rule 14.1 / the Bismarck and Aux Armes home cards: a declaration may name two
   * player powers.  The second also sits in `defenderAllies` so side-based helpers see
   * it as a belligerent, while `coDefenders` records that it was attacked rather than
   * joining voluntarily; the primary defender stays `defender`.
   */
  coDefenders?: Power[];
  /**
   * Rule 14.1: the defending players have settled the primary.  A two-power
   * declaration starts with the attacker's designation (the printed fallback);
   * the current primary may concede to a co-defender once, which is the live
   * "defenders determine, between the two of them" step.
   */
  primarySettled?: boolean;
  /** 13.6–14.3: the primary defender closed its post-declaration setup window. */
  defenderSetupDone?: boolean;
  /**
   * A non-player power named by the same declaration.  It sits in `defenderMinors`;
   * a player ally of it is a co-defender instead (13.4 resolves to that player).
   */
  coDefenderMinors?: string[];
  /**
   * Bismarck: "After declaring war you may choose to forbid other players from
   * joining the war.  Minor power allies may join the war as normal."  While set,
   * 14.0 player-ally calls are refused; `joinWarAsMinor` is not.
   */
  forbidPlayerJoins?: boolean;
  /**
   * Aux Armes: a conquest war aim may target two keys and two different powers, but
   * "if you do either, neutral powers can join the war against you" — such a neutral
   * may then join the defending side without an invitation.
   */
  allowNeutralJoin?: boolean;
  /**
   * Rule 13.2.1: the Italian state the attacker named at declaration to receive
   * conquered land, carried only by an Italian war of unification ("this must be
   * either Sardinia-Piedmont or the Kingdom of the Two Sicilies").  The 16.2.1
   * mandatory cession reads it to route the ceded spaces.
   */
  italianBeneficiary?: string;
  /**
   * Rule 15.6: a unified Italy knocked out when Rome fell.  Italy is a non-player major,
   * not one of the player allies in `knockedOut`; the captor keeps the 16.1.6 option.
   */
  italyKnockedOut?: {by: "attacker" | "defender"; captor: Power; capital: SpaceId; turn: number};
  /**
   * Rule 15.4.1: Italy's own war budget, which "always starts at 2" and is spent
   * during the Italian impulse (always last).
   */
  italyBudget?: number;
  /** Italy passes independently of the player commanding it. */
  italyPassed?: boolean;
  /**
   * Rule 15.2.2: a joint naval operations marker.  The action spends 1 CP and marks
   * the units that move with an ally in a later impulse; all markers clear when the
   * operation is conducted (or at war's end) and the CP is never refunded.
   */
  jointNavalMarkers?: {power: Power; unitIds: string[]; space: SpaceId}[];
  /**
   * Rules 16.1.4 / 16.1.5: the primaries' agreed peace.  `kind` is the printed choice,
   * `conceding` names the side giving up one treaty option, and `treaty` is the
   * option agreed on, binding when present.
   */
  peace?: {
    kind: "negotiated" | "white";
    conceding?: "attacker" | "defender";
    treaty?: {option: string; spaces?: SpaceId[]; target?: PowerOrMinor};
  };
}

/**
 * Rule 13.4 — a limited war declared on a non-player power.
 *
 * `ally` records the player side: 13.4 turns a declaration on an allied non-player
 * into one on that player.  When no player defends (13.4.2 Seeking Aid found none, or
 * 13.4.1 abandoned the minor), `ally` is null: the non-player defends alone under
 * 15.4.2, the war is live in its own right (also mirrored into
 * `ImperialElegyState.minorDeclarations`), `WarState.defender` is the non-player's
 * control id and `defenderMinors` lists it.
 */
export interface MinorWarTarget {
  /** The non-player power attacked: "Italy" or a minor power name. */
  minor: string;
  /**
   * Rule 13.4: the player ally that defends; `null` means none does (13.4.2 found no
   * aid, or 13.4.1 abandoned the minor) and the non-player fights alone per 15.4.2.
   */
  ally: Power | null;
}

/**
 * Rule 13.4/8.2 — the declaration ledger for a non-player power no player defends.
 * Since 15.4.2 the declaration also creates the live `WarState`
 * (`minorTarget.ally === null`); this keeps the announcement itself, including the
 * printed 8.2 random Italy shift (1-3 Triple Entente, 4-6 Triple Alliance).
 */
export interface NonPlayerWarDeclaration {
  attacker: Power;
  /** The non-player power attacked. */
  minor: string;
  aim: "liberation" | "unification" | "conquest";
  objectives: SpaceId[];
  /** The turn the declaration happened. */
  turn: number;
  /** The printed 8.2 Italy shift, when the clause applied. */
  italyShift: {roll: number | null; random: boolean; side: "te" | "ta"; from: AllianceBox; to: AllianceBox} | null;
}

/**
 * A GW combat card played and now in front of a player.  Facedown cards are public
 * information (26.1): anyone may inspect them, but they cannot be used until flipped
 * faceup in a later planning step (or by GW-05) and never count against the hand limit.
 */
export interface GwCombatCardInFront {
  /** The player in front of whom the card sits (its future controller). */
  holder: Power;
  cardId: CardId;
  faceup: boolean;
}

/**
 * Rule 32.4 — a non-player power brought into the Great War by a player's declaration.
 *
 * `side` is the alliance that receives it, `ally` the player whose marker sits in its
 * home space.  A minor stays in this ledger after 30.2 makes it "effectively
 * eliminated from the war" (`eliminated: true`), so history and the log stay
 * auditable; it is then no longer a legal target or hostile.
 */
export interface GwNonPlayerBelligerent {
  /** The non-player power: a minor power name or the unified Italy (`"IT"`). */
  power: string;
  /** The alliance it fights for. */
  side: GwSide;
  /** The player from that alliance controlling it (its ally marker owner). */
  ally: Power | null;
  /** The player whose declaration brought it in. */
  declaredBy: Power;
  /** GW turn of the declaration. */
  turn: number;
  /** Its home spaces (32.4 places the alliance marker there). */
  spaces: SpaceId[];
  /** 30.2: all troops gone and every home space occupied — out of the war. */
  eliminated?: boolean;
  /** GW turn in which 30.2 eliminated it. */
  eliminatedTurn?: number;
}

export interface GreatWarState {
  active: boolean;
  /** GW turn 0..5. */
  turn: number;
  /** Turn order, including bonus impulses (null slot). */
  order: (Power | "bonus" | "IT" | "US" | null)[];
  /**
   * 25.7: the alliance-set GW impulse orders chosen in GW turn 0 planning.  `null`
   * means "keep the seat order" (the deterministic default).  Optional for older saves.
   */
  orderChoice?: {te: Power[] | null; ta: Power[] | null};
  /**
   * Rule 30.1: the alliance owning bonus-impulse markers on the wartime initiative
   * track.  Each bonus slot stays the generic `"bonus"` entry; this only records whose
   * marker it is, so a slot earned by an elimination is not re-derived from the current
   * alliance sizes.  Absent on older saves, where the side is derived as before.
   */
  bonusImpulseSide?: GwSide | null;
  /** Live 27.1 action allowance; absent in legacy saves until the next action. */
  impulse?: GwImpulseState;
  impulseSeq?: number;
  /** Major powers pass on their own budget, never on their controller's. */
  majorPassed?: Partial<Record<"US" | "IT", boolean>>;
  /** 27.4 neutral event impulses after the belligerents finish maneuvering. */
  neutralImpulses?: {order: Power[]; index: number};
  /** Which powers are belligerent. */
  belligerents: Power[];
  /** Neutral players still outside the war. */
  neutrals: Power[];
  /** Alliances. */
  te: Power[];
  ta: Power[];
  /** US and Italy entry. */
  usIn: boolean;
  italyIn: boolean;
  /**
   * Blockade state (GW-07 Submarines needs "currently blockaded" and "blockaded last
   * turn"): `blockaded` is resolved at the winter that opened this GW turn,
   * `blockadedLastTurn` is the previous GW turn's set.
   */
  blockaded?: Power[];
  blockadedLastTurn?: Power[];
  /** Stability / manpower for non-player majors. */
  usStability: number;
  usManpower: number;
  usBudget: number;
  italyStability: number;
  italyManpower: number;
  italyBudget: number;
  /**
   * Rule 32.4: non-player powers brought into the war by declarations, with the
   * receiving alliance and the player whose marker controls them.  A missing list
   * reads as empty (`gwNonPlayerBelligerents`).
   */
  nonPlayerBelligerents?: GwNonPlayerBelligerent[];
  /**
   * 30.2: a major that surrendered is out of the war for good (units removed, no
   * re-entry).  Optional for older saves and test states.
   */
  usSurrendered?: boolean;
  italySurrendered?: boolean;
  /** 32.2: Italian home keys currently lost to the enemy (stability charged). */
  italyLostKeys?: SpaceId[];
  /**
   * 25.3: the Alliance Track box of a unified Italy, which keeps a position like the
   * US chit (25.2).  Absent = the neutral box.
   */
  italyAlliance?: AllianceBox;
  /** Trench battles. */
  trenches: Record<SpaceId, "attacker" | "deadlock" | "defender">;
  /** Winter / colonial war results. */
  lastColonialWar?: { africa?: string; asia?: string } | null;
  /** Winner of the GW: "te" | "ta" | null. */
  victor: "te" | "ta" | null;
  /** Flags for one-off steps. */
  outbreakDone: boolean;
  nationalWillDone: boolean;
  /**
   * GW tutorial (playbook p. 7): "If AU does not launch a land battle against Serbia on
   * GW turn 0 they lose one stability."  Turn-0 battles are recorded so the winter step
   * can check it.
   */
  turnZeroBattles?: {attacker: Power; to: SpaceId}[];
  /** Bonus impulses. */
  bonusImpulses: string[];
  /**
   * 29.3: the interactive winter neutral-entry sequence — the roll-off order, the
   * neutral currently deciding and its free-action bookkeeping — so the pending
   * decisions are resumable and auditable.
   */
  neutralEntry?: GwNeutralEntryState | null;
  /**
   * 29.1/29.2: the winter-resolution bookkeeping, so `resolveGwWinter` applies the
   * blockade and colonial war exactly once and then waits for the neutral-entry
   * decisions.  Cleared when the next planning step begins.
   */
  winter?: GwWinterState | null;
  /**
   * GW-10 Exhaustion: "This event takes effect at the end of this impulse."  The
   * chosen mode is queued here while the card resolves and activated when the playing
   * impulse ends (`gwPass`/`gwEndTurn`).
   */
  exhaustionPending?: GwExhaustionPending | null;
  /**
   * Bonus CP promised for the *next* planning step (29.2 colonial war, 29.3 neutral
   * gift); `beginGwTurn` adds it once per turn (`budgetTurn` guards a double hook).
   */
  bonusCp?: Partial<Record<Power, number>>;
  /** GW turn whose planning budgets were already set. */
  budgetTurn?: number;
  /**
   * GW combat cards played for their event and placed in front of a player (26.1).
   * Optional for saves predating the lifecycle.
   */
  combatCardsInFront?: GwCombatCardInFront[];
  /**
   * Great War discard pile: GW combat cards played after the dice (GW-05/GW-06) go
   * here, never to `G.discard`, which is reshuffled into the action deck.  GW-03/GW-04
   * enter neither pile.
   */
  discard?: CardId[];
  /**
   * GW-01/GW-02 reminder cards parked in `powers[].reminders`: GW turn at whose
   * end the card is discarded back to the GW discard (printed card face).
   */
  gwReminderDue?: Partial<Record<CardId, number>>;
}

/** 29.1/29.2 result of the winter step before the neutral-entry decisions. */
export interface GwWinterState {
  /** The GW turn whose winter this is. */
  turn: number;
  /** 29.1: players that cannot trace a capital LoC to an allowed naval box. */
  blockaded: Power[];
  /** 29.1: players whose maximum industry actually dropped this winter. */
  industryLost: Power[];
  /** 29.2: opposed colonial-war rolls, including losses and transfers. */
  colonialWar: {africa: GwColonialWarRollState; asia: GwColonialWarRollState};
  /** 29.2.1: stability changes caused by the colonial war. */
  colonialStability: {power: Power; delta: number; reason: string}[];
  /** Older saves already applied 29.2.1 before opening the transfer choices. */
  colonialStabilityPending?: boolean;
  /** 29.3: neutral players that joined the war this winter. */
  joinedNeutrals: {power: Power; side: "te" | "ta"}[];
  /** 29.2 bonus CP / 29.3 gifts owed at the next planning step. */
  bonusCp: Partial<Record<Power, number>>;
  /** 29.1.1: stability the US lost to enemy ships in the North Atlantic. */
  usStabilityLoss: number;
  /** GW-08/09: pressured players that failed the attack condition. */
  politicalPressureLosses: Power[];
  /**
   * 29.2: the live loss choices still to answer.  Only the interactive winter creates
   * these; the deterministic fallback applies the losses at once and leaves the list
   * empty.
   */
  colonialLosses?: GwColonialLossChoice[];
  /**
   * 29.2: the live transfer choices still to answer.  Only the interactive winter
   * creates these; the deterministic fallback applies the transfer at once.
   */
  colonialTransfers?: GwColonialTransferChoice[];
  /** 29.2.1: the live bonus-CP allocations (computed after the transfers). */
  colonialBonus?: GwColonialBonusChoice[];
  /** True once `colonialBonus` has been computed for this winter. */
  colonialBonusPlanned?: boolean;
}

/** 29.2: one losing alliance's pending "which unit takes the loss" choice. */
export interface GwColonialLossChoice {
  region: "africa" | "asia";
  side: "te" | "ta";
  /** The deterministic controller of the losing alliance that answers it. */
  by: Power;
  /** Losses still to take (1, or 2 on a differential of 4+). */
  remaining: number;
  done: boolean;
}

/** 29.2: one winning alliance's pending "take an unoccupied space" choice. */
export interface GwColonialTransferChoice {
  region: "africa" | "asia";
  side: "te" | "ta";
  /** The deterministic controller that answers the decision. */
  by: Power;
  /** Spaces still to take (1, or 2 on a differential of 4+). */
  remaining: number;
  /** Spaces already taken by this choice, in order. */
  taken: SpaceId[];
  done: boolean;
}

/** 29.2.1: one winning alliance's pending bonus-CP allocation. */
export interface GwColonialBonusChoice {
  side: "te" | "ta";
  /** The printed 1 or 3 CP pool. */
  pool: number;
  /** The deterministic controller that answers the decision. */
  by: Power;
  /** Living, non-blockaded alliance members that may receive the CP. */
  eligible: Power[];
  /** CP still unallocated. */
  remaining: number;
  /** The split chosen so far (for the result/log). */
  allocation: Partial<Record<Power, number>>;
  done: boolean;
}

/** Serializable shape of one colonial-war roll (29.2). */
export interface GwColonialWarRollState {
  region: "africa" | "asia";
  /** Final totals after modifiers and the "controls the continent" rule. */
  te: number;
  ta: number;
  winner: "te" | "ta" | null;
  /** Raw die faces, kept for the log and the stability rule. */
  teRoll: number;
  taRoll: number;
  /** Modifier totals. */
  teMod: number;
  taMod: number;
  /** Human-readable modifier sources (`ef:GE`, `elite:FR`, …). */
  teModifiers: string[];
  taModifiers: string[];
  /** The alliance that controls every counted space on the submap. */
  controllingSide: "te" | "ta" | null;
  /** Losses the losing alliance actually took. */
  losses: {power: Power; unitId: string; kind: string; eliminated: boolean}[];
  /** Control transfers the winning alliance actually made. */
  transfers: {side: "te" | "ta"; by: Power; space: SpaceId; from: string | null}[];
}

/** 29.3 neutral-entry sequence bookkeeping. */
export interface GwNeutralEntryState {
  /** Neutrals still to choose, in roll-off order (highest roll first). */
  queue: Power[];
  /** The neutral currently deciding. */
  current: Power | null;
  /** Roll-off results, for the log/audit. */
  rolls: {power: Power; roll: number}[];
  /** The current neutral's choice: a side, "stay", or null before choosing. */
  choice: "te" | "ta" | "stay" | null;
  /** Free actions already taken by the current neutral. */
  usedRedeploy: boolean;
  usedDeploy: boolean;
  /** Unit chosen for the free redeployment while its destination is picked. */
  unitId: string | null;
  /**
   * 12.15 / 29.3: a free redeployment moves all of the power's land units, each once;
   * this records the ones already moved.
   */
  redeployedUnits?: string[];
}

/**
 * Every pending-decision kind, in one runtime list so the UI can check that its
 * bilingual label map covers exactly the union.  `PendingKind` is derived from this
 * array, so adding a kind without a label fails `pendingKindLabels.test.tsx`.
 */
export const PENDING_KINDS = [
  "eventTargetSpace",
  "eventTargetPower",
  "eventChoice",
  "combatSupport",
  /** 19.1: a port's ships may attempt to intercept a naval move into the box. */
  "navalInterception",
  /** 19.5 footnote: the attacker chooses the adjacent box of a two-box port. */
  "navalPortBox",
  /** 19.2: the naval defender chooses to fight or attempt to avoid battle. */
  "navalAvoid",
  /** 19.1: after winning an interception battle the mover may finish the move. */
  "navalContinuation",
  /** 19.8: the active player may move the battle's units into an adjacent friendly port. */
  "navalPortContinuation",
  /** 19.4: after two mine hits the attacker may retreat instead of taking the rest. */
  "mineRetreat",
  "combatElite",
  "combatCard",
  "combatDiscard",
  "combatLosses",
  /** A091 / 18.4: the victor may opt to inflict the `*` row's +1 loss to both sides. */
  "hydraulicRecoil",
  "decisiveBattle",
  "combatRetreat",
  "combatAdvance",
  "movementDestination",
  /** 13.4.1/13.4.2: the called ally accepts or refuses the call. */
  "warAllyConsent",
  /** 13.4.1: a player ally may abandon the non-player power that was attacked. */
  "minorAbandon",
  /** 13.4.2: a player is asked to aid the attacked non-player power. */
  "minorAid",
  /** UK Balance of Power: the defender agrees (or not) to the UK becoming primary. */
  "balanceOfPower",
  "treatyOption",
  "treatySpace",
  /** 16.1.6: a two-sided white-peace knockout has no printed chooser order. */
  "whitePeaceOrder",
  /** 16.1.4/16.1.5: the other primary belligerent answers a peace proposal. */
  "warPeace",
  "demobilizationFreeAction",
  "goalChoice",
  "mpitAllocation",
  /** 22.1.3: choose Sardinia-Piedmont or the Kingdom of the Two Sicilies. */
  "italianInternalWar",
  /** 22.1.2: remove an ally marker from one of the two Italian minors. */
  "italianPetition",
  /** 22.1.4: choose the minor and the two Italian keys it gains. */
  "italianNationalistWave",
  /** 22.1: the Italy Flashpoint dominator may apply the optional -2 DRM. */
  "italyDominatorDrm",
  /** 22.3.1 result 3–4: choose an uncontrolled naval base for Italy. */
  "italyNavalBase",
  /** 22.3.1 result 7+: choose Tunisia or Libya after the Ottoman war roll. */
  "italyOttomanWar",
  "crisis",
  /** 23.3: the active player chooses the bordering nation / Balkan state. */
  "crisisIncident",
  /** 23.5: a single neutral player chooses the alliance it joins. */
  "crisisAlliance",
  "gwDraft",
  /** 25.2.2: the alliance with players names the neutral it declares war on. */
  "gwOutbreakTarget",
  /** 25.5: the outbreak draws three NGs and the player keeps one. */
  "outbreakGoal",
  /** 25.6: the player picks which display track a National Will boost raises. */
  "nationalWillBoost",
  /** 25.6.1: the UK picks the on-map army its National Will EC attaches to. */
  "nationalWillEcHost",
  /** 25.7.1: the alliance chooses a player for its bonus impulse, or passes. */
  "gwBonusImpulse",
  "confirm",
  /** 5.5.3 / 5.6.2: the owning player chooses which unit loses a step. */
  "impulseLoss",
  /** 20.1 Militarism: one army step or protect a fort from degrading. */
  "militarism",
  /** 20.5 Set manpower: the owner picks the standing armies over the new limit. */
  "manpowerExcess",
  /** 8.6 / 20.9: the player chooses the direction of a tied alliance roll. */
  "allianceTie",
  /** 33.3 The Third Republic: FR spends its 2 free alliance-track CP at the start of 20.9. */
  "thirdRepublicCp",
  /** A026: the Qing army survived the turn — the owner's stability-or-marker choice. */
  "qingPenalty",
  /** 32.4: a neutral player with a marker in the attacked non-player's space. */
  "gwNonPlayerJoin",
  /** 29.3: a neutral player chooses whether to join an alliance or stay out. */
  "gwNeutralEntry",
  /** 29.3: a neutral player's free redeployment / deploy reserves / bonus CP. */
  "gwNeutralAction",
  /** 29.3: choose which unit takes the free redeployment. */
  "gwNeutralUnit",
  /** 29.3: choose the free redeployment destination. */
  "gwNeutralDestination",
  /** 29.3: choose the space for the free deploy-reserves action. */
  "gwNeutralDeploy",
  /** 29.2: the losing alliance chooses which unit takes the colonial-war loss. */
  "gwColonialLoss",
  /** 29.2: the winning alliance chooses an unoccupied colonial space to take. */
  "gwColonialTransfer",
  /** 29.2.1: the winning alliance allocates (or loses) its colonial bonus CP. */
  "gwColonialBonusCp",
  /** 33.4 Unstable Situation: discard a random card or take a -1 card marker. */
  "auUnstable",
  /** 33.1 Blood and Iron!: turn-1 end phase, search the NG deck for Unification!. */
  "bloodAndIron",
  /** 33.1 German Confederation: take control of a German minor ally after a unification win. */
  "germanConfederation",
  /** 33.3 Napoleon's Legacy: optionally reveal NG-24 when launching a war of conquest. */
  "napoleonsLegacy",
  /** 33.4 Metternich's Legacy: AU chooses its two minor-power allies on turn 1. */
  "metternich",
  /** 3.4.1: the Dardanelles controller's permission for one passage. */
  "dardanellesPassage",
  /** 3.4.2: Denmark's controller decides whether the straits stay open. */
  "denmarkPassage",
  /** 1870 scenario: FR may concede the Franco-Prussian War before the first prep. */
  "francoPrussianConcession",
  /** A scenario's opening "draw N NGs, keep one, return the rest" choice. */
  "startingGoal",
  /** 1870/1880 scenario: AU drops one of the two printed National Goals. */
  "scenarioGoalChoice",
  /** Alternate GW: spend a build point on stability or industry (p. 8 step 2). */
  "gwBuildPoint",
  /** Alternate GW: claim one legal uncontrolled key (p. 8 step 3). */
  "gwUncontrolledKey",
  /** Alternate GW: secretly place one printed counter (p. 8 step 5). */
  "gwDeployUnit",
] as const;

export type PendingKind = (typeof PENDING_KINDS)[number];

export interface PendingDecision {
  id: string;
  kind: PendingKind;
  /** The power that must decide. */
  power: Power;
  /** Public prompt key; no hidden information. */
  prompt: string;
  /**
   * Optional pre-localized prompt.  A prompt built from state (a power or space name,
   * a count, a stage) carries its own Chinese wording; a fixed prompt falls back to
   * `PROMPT_ZH` and then to `prompt`.
   */
  promptZh?: string;
  /** Prompt arguments, public. */
  promptArgs?: Record<string, unknown>;
  /**
   * Optional public detail lines printed under the prompt: what each choice does,
   * step by step (e.g. the six printed Franco-Prussian adjustments).  They carry
   * no hidden information and every viewer reads them, not only the decider.
   */
  details?: string[];
  /** Localized `details`; a decision that ships both languages sets this too. */
  detailsZh?: string[];
  /** Legal options.  Sensitive options are filtered in playerView. */
  options: PendingOption[];
  /** Opaque context needed to resume the interrupted action. */
  context?: Record<string, unknown>;
  /** Card that caused the decision, if any. */
  cardId?: CardId;
  /** When true, the decision is part of a battle and blocks everything else. */
  blocking?: boolean;
  createdAt: number;
}

export interface PendingOption {
  id: string;
  label: string;
  /**
   * Optional pre-localized label.  Engine-created options whose label is built from
   * state (names, counts) set it; the board falls back to `OPTION_ZH`, then `label`.
   */
  labelZh?: string;
  /** Hidden detail (e.g. card id) is stripped for other players. */
  secret?: boolean;
  data?: Record<string, unknown>;
}

/**
 * Rule 20.0 — the live end phase suspends while a player decides.
 *
 * `resolveEnd` in `moves.ts` walks `endPhaseOrder` from `step`.  A step that opens a
 * pending decision (20.1 Militarism, 20.5 excess armies, 20.9's tied roll) records its
 * progress here so the handler resumes that step without replaying earlier ones; the
 * object is deleted when 20.12 completes.
 */
export interface EndPhaseProgress {
  /** Index into `economy.ts#endPhaseOrder` of the step being applied. */
  step: number;
  /** 20.1: powers whose Militarism benefit is already recorded, in seat order. */
  militarismSettled?: Power[];
  /** 20.5: true once `recomputeTracks` has run for this end phase. */
  manpowerSet?: boolean;
  /**
   * 20.9: the resolutions left to run, in 8.6 order, and the cursor.  The die
   * results of the power at `index` are kept in the pending decision's context
   * (a suspended roll must not be re-rolled).
   */
  alliance?: {
    order: Power[];
    index: number;
    /**
     * Rules 8.5/8.6: a unified Italy's own resolution runs after the players' (Italy is
     * exempt from 8.4's three-player cap, so its position cannot change a player's
     * shift).  Set once resolved so a resumed step never rolls Italy twice.
     */
    italyDone?: boolean;
    /**
     * 8.6: the public settlement accumulated across a tie suspension, so a resumed
     * step still reports every power (and Italy) in the result dialog.
     */
    entries?: AllianceResolutionReportEntry[];
    italy?: ItalyAllianceResolutionReportEntry | null;
  };
  /**
   * 20.11: the next power to draw NGs.  Set when the Blood and Iron! choice
   * suspends the draw step so the remaining powers are drawn exactly once.
   */
  ngDraw?: {index: number};
}

/**
 * 19.1: the interrupted naval movement, recorded when the interception window opens and
 * consumed by `finishBattle` once the interception battle resolves.
 */
export interface NavalContinuationState {
  /** The active power whose naval movement was interrupted. */
  power: Power;
  /** The space the naval move started from. */
  from: SpaceId;
  /** The space the move was stopped in (the interception battle space). */
  contact: SpaceId;
  /** The units that made the move and may finish it. */
  unitIds: string[];
  /** A GW joint naval operation's allied power, when one took part. */
  ally?: Power;
  /** 15.2.2 joint naval operation's allied powers, when more than one took part. */
  allies?: Power[];
  /** 19.1: the interception window actually opened for this move. */
  intercepted: boolean;
}

/**
 * 19.1 transit interception: a multi-box naval move interrupted by a port adjacent to
 * an intermediate box.  The move already paid its action, so with no interception it
 * resumes from `path[index]` to the original destination without spending again.
 */
export interface NavalTransitState {
  /** The active power making the move. */
  power: Power;
  /** A GW joint naval operation's allied power, when one takes part. */
  ally?: Power;
  /** 15.2.2 joint naval operation's allied powers, when more than one takes part. */
  allies?: Power[];
  /** The mover's units still taking part (a 12.3 transport also carries its land unit). */
  unitIds: string[];
  /** The whole planned 12.3 route: origin first, final destination last. */
  path: SpaceId[];
  /** Index in `path` of the box the units currently occupy. */
  index: number;
}

/**
 * 22.3.1 Kingdom of Italy Table, result 5–6: "Italy permanently gains an additional
 * reserve army and an additional naval unit."  Counts are capped by the printed
 * Italian counter row (two spare armies beyond 22.2's three, two spare squadrons).
 */
export interface ItalyReinforcements {
  armies: number;
  squadrons: number;
}

/**
 * Rule 11.1 — one non-binding promise attached to a deal.  Every deal is non-binding
 * apart from 11.1's card transfer, so a promise is text the table can read: the engine
 * records it and never enforces it.
 */
export interface DealPromise {
  /** The power making the promise. */
  from: Power;
  /** Free text, truncated by the move. */
  text: string;
}

/** Rule 11.1 — the lifecycle of one offer. */
export type DealStatus = "proposed" | "accepted" | "refused" | "withdrawn" | "countered";

/**
 * Rule 11.1 — "Players can give other players a number of cards … This must be a formal
 * agreement between both players".
 *
 * A deal moves randomly drawn action cards both ways: nobody may name a card ("all card
 * draws must be random") and home cards are never drawn, so `give`/`take` are counts.
 * The offer settles when the diplomacy phase closes, not when accepted ("it is done at
 * the end of the diplomacy phase").
 */
export interface DealOffer {
  /** Stable id, `deal-<n>`. */
  id: string;
  /** The proposing (announcing) power. */
  from: Power;
  /** The power that must confirm it. */
  to: Power;
  /** Cards `from` gives `to` at settlement, drawn at random. */
  give: number;
  /** Cards `to` gives `from` at settlement, drawn at random. */
  take: number;
  promises: DealPromise[];
  status: DealStatus;
  /** The offer this one was a counter to, for the printed back-and-forth. */
  counterOf?: string;
  /** Campaign turn the offer was made in. */
  turn: number;
  /** Monotonic creation order, so the log and the panel read in order. */
  seq: number;
}

/** Rule 11.1 — one settled deal, announced in full view of all players. */
export interface DealSettlement {
  id: string;
  turn: number;
  from: Power;
  to: Power;
  /** The cards actually drawn for `from` → `to`, public by rule. */
  given: CardId[];
  /** The cards actually drawn for `to` → `from`, public by rule. */
  taken: CardId[];
  /** True when a hand ran short, so fewer cards moved than the deal promised. */
  shortfall: boolean;
}

/**
 * Rule 11.0 — "Players are allowed to show other players their action cards".
 *
 * A shown card is visible to `to`, or to the whole table when `to` is `null`, and lasts
 * only for the diplomacy phase that showed it (`diplomacyBegin` clears the list).
 */
export interface ShownCard {
  card: CardId;
  from: Power;
  /** `null` shows the card to the whole table (spectators included). */
  to: Power | null;
  turn: number;
}

/** Rules 11.0 / 11.1 — the diplomacy phase's negotiation table. */
export interface DiplomacyDeals {
  /** Offers still on the table (proposed or accepted, not yet settled). */
  offers: DealOffer[];
  /** Deals already settled — public, announced in turn order. */
  history: DealSettlement[];
  /** Cards shown to the table or to one power during this diplomacy phase. */
  shown: ShownCard[];
  nextId: number;
  /**
   * The campaign turn the offers were already settled for; `settleDeals` is idempotent
   * through this stamp, so re-entering the action phase never draws the cards twice.
   */
  settledTurn?: number;
}

/**
 * The serialized game state.
 *
 * The `?` fields are the round 1–6 additions; their documented defaults and legacy
 * `persistent` → typed folds (e.g. `italy_mpit_*` → `italyMpit`) live in
 * `engine/migrations.ts#ensureStateDefaults`, which runs at `setupImperialElegy`, at
 * the prep `onBegin` and defensively in `moves.ts#resolveEnd`.
 */
export interface ImperialElegyState {
  /**
   * Match configuration: the printed scenario being played.  `IE_playbook.pdf` prints
   * Scenario 1 (campaign), the 1850 tutorial (p. 3), Scenario 2 1870 (p. 4), Scenario 3
   * 1880 (p. 5), the Historical GW tutorial (p. 7) and Alternates 1-3 (pp. 8-10);
   * Scenario 4 "No GW" is a modifier and lives in `noGw`.  A pre-scenario save reads as
   * the campaign (`engine/scenario.ts#scenarioOf`).
   */
  scenario: ScenarioId;
  /**
   * Scenario 4 "No GW" (playbook p. 7): when true a Great War that starts is
   * decided by alliance VP totals instead of the printed GW rules.  Optional so
   * a normal match does not carry the field.
   */
  noGw?: boolean;
  settlementReviews?: import("./engine/settlement").SettlementReview[];
  /**
   * The alternate-GW build-point ledger (playbook p. 8 step 2).  Absent for
   * every non-alternate scenario.
   */
  buildPoints?: BuildPointState;
  /**
   * Alternate-GW setup cursor for printed steps 3-5.  Absent outside the
   * alternate scenarios (and on older saves whose setup already finished).
   */
  altGwSetup?: AltGwSetupState;
  turn: number;
  decade: string;
  phase: GamePhase;
  activePower: Power;
  /** Turn-order index for the active phase. */
  turnIndex: number;
  powers: Record<Power, PowerState>;
  /**
   * Rule 34 seats of an online match: powers the server drives because no human took
   * them (all six always exist, so 2–6 humans leaves bots).  Public information, and
   * empty for a hotseat match, where the client's per-seat toggles decide.
   */
  bots?: Power[];
  /**
   * Rule 34.1: the difficulty of this match's bot seats — one level for all, as the
   * rulebook notes per-bot levels are impractical.  Defaults to "normal".
   */
  botDifficulty?: "easy" | "normal" | "hard";
  /**
   * The bot policy of this match's bot seats: `rule34` (the printed B1/B2 PAC, the
   * default) or `victoria` (the Victoria bot v2 aid's pile policy, a third-party
   * design).  Absent on older saves and hotseat matches, which read as `rule34`.
   */
  botProfile?: "rule34" | "victoria";
  spaces: Record<SpaceId, SpaceState>;
  units: Record<string, Unit>;
  nextUnitId: number;
  deck: CardId[];
  discard: CardId[];
  removed: CardId[];
  /** Cards that enter on a later decade (10.1). */
  delayedCards: Record<string, CardId[]>;
  wtt: number;
  worldTensionMax: number;
  /** Passes in the current action round. */
  passed: Power[];
  /** Cards played / CP remaining in the current impulse. */
  cpRemaining: number;
  impulseCard: CardId | null;
  /**
   * Errata 12.17: the printed CP value of the card paying for this action impulse; a war
   * declaration must commit all of it.  Absent = "no card restriction".
   */
  impulseCardCp?: number | null;
  /** The card event currently being resolved. */
  resolvingCard: CardId | null;
  /** A limited war in progress. */
  war: WarState | null;
  /** Completed wars, for history / truces. */
  wars: WarState[];
  /**
   * 13.4/8.2: live declarations against non-player powers that no player defends.
   */
  minorDeclarations?: NonPlayerWarDeclaration[];
  /**
   * Rules 8.5 / 13.4.1: the MPIT column of a unified Italy — its three counters live
   * here, not on `PowerState.mpit`.  Missing reads as zeroes plus any legacy
   * `persistent.italy_mpit_*` values.
   */
  italyMpit?: ItalyMpit;
  /**
   * Rule 16.2: card markers awarded to independent minors as treaty beneficiaries.  A
   * minor has no hand, so the marker is bookkeeping only, kept typed and public.
   */
  minorCardMarkers?: Record<string, number>;
  /** Great War, if it has broken out. */
  gw: GreatWarState | null;
  /** Active battle state. */
  battle: BattleState | null;
  /**
   * The last battle's public result, kept after `battle` clears so every seat can see
   * the dice, the winner and both sides' losses.
   */
  battleReport?: BattleReport | null;
  /**
   * The last H-FR-5 City of Light roll, public so every seat raises the same result
   * dialog; a newer roll replaces it and each client dismisses its copy by id.
   */
  cityOfLightReport?: CityOfLightReport | null;
  /**
   * The last 22.1/22.3.1 Italy-table roll, public so the narrative result has a
   * board visual for every seat (not only the log line).  A newer roll replaces it.
   */
  italyTableReport?: ItalyTableReport | null;
  pacificationReport?: PacificationReport | null;
  /**
   * Rule 8.6: the last resolved MPIT / Alliance Resolution Step (20.9 or an
   * action-phase card event), public so every seat sees the influence, the dice
   * and the shift in a dismissible result dialog.  A newer batch replaces it.
   */
  allianceReport?: AllianceResolutionReport | null;
  /** Pending decision that blocks the active action. */
  pending: PendingDecision | null;
  /** Stack of suspended decisions (nested responses). */
  pendingStack: PendingDecision[];
  /** Randomizer bookkeeping (server-authoritative). */
  seed: number;
  /** Public log; hidden details are stripped by playerView. */
  log: LogEntry[];
  /**
   * Redacted views only: how many entries the full log holds.  A view carries
   * only its newest `LOG_TAIL` entries (`engine/privacy.ts`), so the Log tab
   * offers to fetch the rest on demand when this exceeds `log.length`.
   */
  logCount?: number;
  /** Redacted views only: index of the first entry `log` carries. */
  logOffset?: number;
  nextLogId: number;
  /** Per-turn flags. */
  flags: Record<string, boolean | number | string>;
  /** Final result when the game ends. */
  result?: {
    winners: Power[];
    reason: string;
    scores: Partial<Record<Power, number>>;
    /**
     * Per-power score sources; the panel falls back to the live calculation when
     * absent (results saved before it existed).
     */
    breakdown?: Partial<Record<Power, ScoreBreakdown>>;
  } | null;
  /**
   * 3.4.1: the controller granted `requesting` permission to cross the strait this turn.
   */
  dardanellesPassage?: {requesting: Power; granting: Power; turn: number; gwTurn?: number} | null;
  /**
   * 3.4.1: every permission granted this turn.  A joint naval operation moves two
   * powers' units, so both need their own grant; `dardanellesPassage` keeps the latest
   * for saves/tests that read a single record.
   */
  dardanellesPassages?: {requesting: Power; granting: Power; turn: number; gwTurn?: number}[] | null;
  /**
   * 3.4.2: while Denmark is at war its controller may deny the North Atlantic / Baltic
   * passage; a grant lets `requesting` use the strait for the rest of the turn.
   */
  denmarkPassages?: {requesting: Power; granting: Power; turn: number; gwTurn?: number}[] | null;
  /**
   * 19.1: a naval move whose interception window was opened.  The action is already
   * paid, so winning the interception battle (in European Waters) lets the mover finish
   * the movement via the typed `navalContinuation` decision without spending again.
   */
  navalContinuation?: NavalContinuationState | null;
  /**
   * 19.1 transit interception: a multi-box move stopped in an intermediate box whose
   * adjacent enemy port may intercept it.
   */
  navalTransit?: NavalTransitState | null;
  /**
   * Rules 11.0 / 11.1: the diplomacy phase's negotiation table (shown cards, offers on
   * the table, settled deals).  `negotiationOf` gives the documented empty default.
   */
  negotiation?: DiplomacyDeals;
  /** Public scoreboard after scoring. */
  scores?: Partial<Record<Power, number>>;
  /** Card effects that persist for the whole game. */
  persistent: Record<string, boolean | number | string>;
  /**
   * 22.3.1: the permanent Italian reserve-army / naval grants from the Kingdom of Italy
   * table (absent = no grant yet).
   */
  italyReinforcements?: ItalyReinforcements;
  /**
   * National Goals revealed faceup during play (33.1's Unification!, 33.3 Napoleon's
   * Legacy).  The owner's `goals` stay private in `playerView`; this is the public record.
   */
  revealedGoals?: GoalId[];
  /**
   * Minor powers permanently eliminated by 33.1 German Confederation: markers and units
   * are gone and they can never return as an ally.
   */
  eliminatedMinors?: string[];
  /**
   * 20.3 End Phase Build Box bookkeeping; the end-phase helpers fall back to the printed
   * campaign roster when absent.
   */
  nonPlayerBuildBox?: NonPlayerBuildBox;
  /** Live end-phase cursor while a 20.1/20.5/20.9 decision is open. */
  endPhase?: EndPhaseProgress;
  /** Current decision sequence, used to keep ids unique. */
  decisionSeq: number;
  /** Version for migrations. */
  version: number;
}

/** WarState is kept separate from The Great War so the two can coexist. */
export type WarState = WarSide;

/**
 * One named dice-roll modifier in a battle.  The table asked to see *where* every DRM
 * came from, so each site that changes `attackerDrm`/`defenderDrm` records an entry;
 * `key` selects the bilingual label, `detail` carries the values it interpolates.
 */
export interface BattleDrmSource {
  /** Stable label key, e.g. `"amphibious"` or `"combatCard"`. */
  key: string;
  side: "attacker" | "defender";
  /** Signed contribution to this side's roll. */
  drm: number;
  /** Which family the source belongs to, for grouping in the UI. */
  origin?: "rule" | "national" | "event" | "flag" | "card" | "support" | "elite" | "jihad";
  /** Values the label may interpolate (a space, a card id, a count, a power). */
  detail?: {
    space?: SpaceId;
    card?: string;
    count?: number;
    power?: string;
    value?: number;
  };
}

/** The complete DRM list for both sides, ready to render. */
export interface BattleDrmBreakdown {
  attacker: BattleDrmSource[];
  defender: BattleDrmSource[];
}

export interface BattleState {
  reviewStart?: import("./engine/settlement").BoardSnapshot;
  kind: "land" | "naval";
  attacker: Power;
  defender: Power;
  /**
   * 15.4.2 / 32.4: when no player commands the defence (a lone non-player minor, or a
   * declared non-player whose marker is not yet inherited), the non-player holding the
   * space.  `defender` keeps the attacker as a legacy fallback for loss/retreat helpers,
   * so the log/report read this field instead of showing a civil war.
   */
  defenderNonPlayer?: PowerOrMinor;
  from: SpaceId;
  to: SpaceId;
  mainAttack: string[];
  mainDefense: string[];
  /**
   * Owners of the main forces at the start (32.1/32.2 "US-/Italian-led force"), kept
   * because eliminated units leave `G.units`.
   */
  forceOwners?: {attacker: string[]; defender: string[]};
  supportAttack: {space: SpaceId; units: string[]; fp: number}[];
  supportDefense: {space: SpaceId; units: string[]; fp: number}[];
  stage: "support" | "cards" | "roll" | "lossesAttack" | "lossesDefense" | "retreat" | "advance" | "done";
  supportSide: "attacker" | "defender";
  cardSide?: "attacker" | "defender";
  attackerDrm: number;
  defenderDrm: number;
  /**
   * Named sources behind `attackerDrm`/`defenderDrm`, recorded as each modifier is
   * applied.  Older saves and tests keep only the totals; the UI falls back to `notes`.
   */
  drmSources?: BattleDrmBreakdown;
  /**
   * The snapshot taken when the dice were rolled: every named modifier plus the derived
   * elite-bonus and force-point entries, so the after-battle report lists exactly what
   * produced a past roll even after units and support have left the board.
   */
  drmBreakdown?: BattleDrmBreakdown;
  attackerRoll?: number;
  defenderRoll?: number;
  diff?: number;
  attackerLosses: number;
  defenderLosses: number;
  /** 18.6: the first step loss must be taken from the main force. */
  firstLossAttack?: boolean;
  firstLossDefense?: boolean;
  decisive: boolean;
  winner?: "attacker" | "defender";
  /**
   * The printed CRT footnotes for the result row (18.4): `star` is the `*` row ("the
   * victor may opt to inflict +1 loss to both sides"), `doubleStar` the `**` row.  Inert
   * until A091 Hydraulic Recoil is in play.
   */
  star?: boolean;
  doubleStar?: boolean;
  /**
   * A080/A091: elite units whose optional +1 bonus was committed.  A committed unit is
   * destroyed after the battle when the opposing main force is a non-rebel army (A078).
   */
  eliteBonusAttack?: string[];
  eliteBonusDefense?: string[];
  /**
   * The unit kinds committed per side, recorded at the decision so the auto-elimination
   * clause can tell an ordinary EC from A078's elite colonial EF.
   */
  eliteBonusKinds?: {attacker?: string[]; defender?: string[]};
  /**
   * The owners of the committed elite units, recorded at commit time so the destruction
   * log names the right power after the counter has left the board.
   */
  eliteBonusOwners?: {attacker?: string[]; defender?: string[]};
  /** The elite-bonus decision has been offered for this side. */
  eliteBonusAsked?: {attacker?: boolean; defender?: boolean};
  /**
   * Whether the opposing main force was a rebel army when the bonus was committed,
   * recorded then because the units may be gone when the battle ends.
   */
  eliteBonusVsRebel?: {attacker?: boolean; defender?: boolean};
  /** A091's `*` option has been offered/taken for this battle. */
  hydraulicRecoilResolved?: boolean;
  /** A091's `*` option is waiting for the victor's answer. */
  hydraulicRecoilPending?: boolean;
  amphibious?: boolean;
  /** 19.4: mine hits inflicted on the attacker before the battle dice. */
  mines?: number;
  /** 19.3 step 1: the mine dice have already been rolled for this battle. */
  minesRolled?: boolean;
  trench?: boolean;
  notes: string[];
  /**
   * The two BDRM totals actually used for the roll.  GW-05 rerolls one die and must
   * recompute the differential/CRT without recalculating support, so they are recorded.
   */
  attackDrmTotal?: number;
  defenceDrmTotal?: number;
  /** Spaces denied support by A062 for the rest of this battle. */
  supportDenied?: SpaceId[];
  /** A062 is waiting for its controller to choose the denied space. */
  pendingSupportDeny?: boolean;
  /** Players who draw an extra card when the battle ends (A058/A059/A062). */
  extraDraws?: Power[];
  /** GW-03/GW-04 cards to place facedown in front of the opponent at battle end. */
  faceDownCards?: {cardId: CardId; holder: Power}[];
  /** GW-05 is waiting for its controller to choose which side rerolls. */
  rerollPending?: boolean;
  /** A GW-05 reroll has already been resolved in this battle. */
  rerollUsed?: boolean;
  /** Errata 18.1: each side may play at most one combat card in a battle. */
  combatCardsPlayed?: {attacker?: CardId; defender?: CardId};
  /** 33.6: an Ottoman Jihad marker was spent in this battle (opponent -1). */
  jihadUsed?: boolean;
  /**
   * 19.5 footnote: for a battle in a port, the embattled area is the adjacent naval box
   * the attacker chose (kept for audit/tests).
   */
  portBox?: SpaceId;
  /** 18.7 / 28.1.1: the retreat destination chosen in a `combatRetreat` decision. */
  retreatTo?: SpaceId;
  /**
   * 18.7 / 28.1.1: per-unit retreat destinations for a mixed losing force; takes
   * precedence over `retreatTo` in `finishBattle`.
   */
  retreatAssignments?: {unitId: string; space: SpaceId}[];
  /** 18.7.1: main-attack units chosen to advance after combat (including allied/minor units). */
  advanceUnitIds?: string[];
  /**
   * 19.4/19.6: "the majority (more than half) of step losses ... must be taken by
   * dreadnoughts if any are present".  The quota is fixed at the loss roll so the
   * allocation enforces it while the owner picks which dreadnought takes each step.
   */
  dreadnoughtRequired?: {attacker: number; defender: number};
  /** 19.4/19.6: dreadnought steps already taken in this battle. */
  dreadnoughtLosses?: {attacker: number; defender: number};
  /**
   * 30.0: owners of dreadnoughts eliminated here.  The GW stability loss ("Losing a
   * dreadnought in battle: -1 stability") applies after the battle's own effects, so a
   * mid-battle surrender cannot truncate the loss/reward sequence.
   */
  dreadnoughtsSunk?: string[];
  /**
   * 18.6: step losses actually taken by each side.  The live counters are decremented as
   * a seat answers, so these preserve what the battle really cost for the report.
   */
  lossesTaken?: {attacker: number; defender: number};
  /** 18.6: the unit counters that took those losses, for the report. */
  casualties?: {attacker: BattleLossRecord[]; defender: BattleLossRecord[]};
  /** 18.6.3: the EFs the printed loss coupling eliminated (both sides). */
  efCouplings?: string[];
}

/** One unit counter's share of a battle's step losses (18.6). */
export interface BattleLossRecord {
  unitId: string;
  owner: string;
  kind: string;
  /** Steps this counter lost in the battle. */
  steps: number;
  /** True when the counter lost its last step; false when it was reduced. */
  eliminated: boolean;
}

/**
 * The public result of a finished battle, kept in `G` (not only the log) so every
 * client raises the same dialog from shared state: the dice, the winner and each side's
 * actual step losses.
 */
export interface BattleReport {
  /** Stable per-battle id; a client dismisses the dialog by this id. */
  id: string;
  kind: "land" | "naval";
  from: SpaceId;
  to: SpaceId;
  attacker: Power;
  defender: Power;
  /** 15.4.2 / 32.4: the non-player that actually defended (see BattleState). */
  defenderNonPlayer?: PowerOrMinor;
  winner: "attacker" | "defender";
  decisive: boolean;
  attackerRoll?: number;
  defenderRoll?: number;
  differential?: number;
  attackerDrm: number;
  defenderDrm: number;
  /**
   * The named modifiers behind the two DRM totals (18.2.1/19.5), so the result dialog
   * explains each roll instead of only its total.  Absent in older reports.
   */
  drmSources?: BattleDrmBreakdown;
  /** Step losses actually taken, not the CRT's required loss budget. */
  attackerLosses: number;
  defenderLosses: number;
  attackerUnits: BattleLossRecord[];
  defenderUnits: BattleLossRecord[];
  /** 18.6.3: the EFs the printed loss coupling eliminated, both sides. */
  efCouplings?: string[];
  /** 19.4 mine hits included in the attacker's losses. */
  mines: number;
  /** 28.1: this was a trench battle (the attacker pays the extra loss). */
  trench: boolean;
  retreatTo?: SpaceId;
  noRetreat: boolean;
  turn: number;
}

/**
 * H-FR-5 The City of Light's public roll record.
 *
 * "Roll a die; if the result is less than or equal to the current turn gain 1 City of
 * Light point."  Kept after the roll so every seat raises the same dialog, like
 * {@link BattleReport}.
 */
export interface CityOfLightReport {
  /** Stable per-roll id; a client dismisses the dialog by this id. */
  id: string;
  /** The rolling power.  Always "FR" today; typed so the report explains itself. */
  power: Power;
  /** The raw die (before the purchased DRM). */
  roll: number;
  /** The CP the seat chose to forgo; the die was reduced by this much. */
  drm: number;
  /** The modified result, clamped to the printed 1–6 scale. */
  total: number;
  /** The campaign turn the roll was compared against. */
  turn: number;
  /** Whether the modified result was ≤ the turn and the point was gained. */
  gained: boolean;
  /** The counter before the roll (6 means the point was already capped). */
  pointsBefore: number;
  /** The counter after the roll, capped at the printed six. */
  points: number;
}

export interface PacificationReport {
  id: string;
  power: Power;
  space: SpaceId;
  cost: number;
  dice: [number, number];
  markerBefore: number;
  navalBonus: number;
  unitReasons: string[];
  total: number;
  target: number;
  success: boolean;
  gainedControl: boolean;
  markerAfter: number | null;
  keyChanges: {track: "territorialKeys" | "colonialKeys" | "arabKeys"; before: number; after: number}[];
  /** True when a bot seat's automatic success skipped the roll (B1); `dice` is then only a placeholder. */
  automatic?: boolean;
}

/**
 * 22.1 / 22.3.1 — one Italy-table roll, kept after resolution so every seat raises
 * the same narrative result, including the results that otherwise only wrote a log
 * line (A Lost Dream, Uprising, Internal War, Nationalist Wave, the Kingdom rows).
 */
export interface ItalyTableReport {
  /** Stable per-roll id; a client dismisses the dialog by this id. */
  id: string;
  /** The power that rolled. */
  power: Power;
  /** 22.1's minor table or 22.3.1's Kingdom of Italy table. */
  table: "minor" | "kingdom";
  /** The raw die. */
  roll: number;
  /** The printed DRM (the Italy-flashpoint -2, or the Kingdom turn-5 +1). */
  drm: number;
  /** The modified result. */
  total: number;
  /** English result text as printed. */
  resultEn: string;
  /** Chinese result text as printed. */
  resultZh: string;
  /** The campaign turn of the roll. */
  turn: number;
  /**
   * 22.1: true only when the −2 DRM was applied with nobody asked (a deterministic
   * caller).  A dominator who answered "apply" chose it, and the result dialog must
   * not label that a default.
   */
  engineDefault?: boolean;
}

/** One power's resolved 8.6 alliance step, kept for the public result dialog. */
export interface AllianceResolutionReportEntry {
  power: Power;
  /** MPIT influence at the moment the power resolved (before the 8.5 reset). */
  influence: ItalyMpit;
  /** Raw d6 per track; null when only one marker was in play (automatic shift). */
  dice: ItalyMpit | null;
  /** Die + influence results per track (or the influence itself when automatic). */
  totals: ItalyMpit;
  direction: "te" | "ta" | "neutral";
  /** Steps the 8.6.1 differential called for (1 or 2). */
  plannedSteps: number;
  /** Steps actually moved (the 8.4 cap or a track end can stop it). */
  steps: number;
  blocked: boolean;
  from: AllianceBox;
  to: AllianceBox;
  /** True when several markers tied and the player chose the direction. */
  tied: boolean;
  /** The influence total that fixed the resolution order. */
  orderTotal: number;
}

/** Unified Italy's own resolved 8.6 step, kept for the public result dialog. */
export interface ItalyAllianceResolutionReportEntry {
  influence: ItalyMpit;
  dice: ItalyMpit | null;
  totals: ItalyMpit;
  direction: "te" | "ta" | "neutral";
  plannedSteps: number;
  steps: number;
  blocked: boolean;
  from: AllianceBox;
  to: AllianceBox;
}

export interface AllianceResolutionReport {
  /** Stable per-batch id; a client dismisses the dialog by this id. */
  id: string;
  turn: number;
  /** 20.9's end-phase step or an action-phase card event. */
  source: "endPhase" | "card";
  /**
   * The card whose event ran this step, so the dialog names it instead of the
   * turn.  Only a card-sourced batch sets it; an end-phase step and a save that
   * predates the field leave it undefined.
   */
  card?: CardId | null;
  entries: AllianceResolutionReportEntry[];
  italy: ItalyAllianceResolutionReportEntry | null;
}

export interface MoveContext {
  playerID: string | null;
}
