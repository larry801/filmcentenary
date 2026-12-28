/**
 * What the player may do in a space, and what it costs: `spaceActions` describes the
 * Actions tab as one row per printed action. The engine stays the only authority —
 * an enabled row may still be refused (the rejection toast), but a disabled row must
 * be one it would refuse. The drift test pins every cost to the engine's CP spend.
 */
import type {GwActionKind, ImperialElegyState, Power, SpaceId} from "../types";
// Engine refusal reasons are English state; this is the shared display table.
import {engineReasonText} from "./reasonText";
import {gwDraftProblem, gwLandMoveProblem} from "../engine/greatWarFlow";
import {SPACES, portBoxes, spaceLabel} from "../constant/spaces";
import {
  efDestinationAllowed, eliteColonialEfDestinationAllowed, freeGrantCp, friendlyPort, gwAllyImpulseFor, isArmyKind,
  isHomeSpace, isPower, isTerritorialKeyForPower, landUnitsIn, ownsKey, unitsIn,
} from "../engine/rules";
import {
  diplomacyPlacementProblem,
  influencePlacementProblem,
  minorAllianceProblem,
  removeAllianceCost,
  removeMarkerProblem,
  removeMinorAllianceProblem,
  type DiplomacyProblem,
  type InfluenceProblem,
  type MinorAllianceProblem,
  type RemoveAllianceProblem,
  type RemoveMarkerProblem,
} from "../engine/foreignAffairs";
import {gwActionAllowance, type GwActionAllowance} from "../engine/gwImpulse";
import {planNavalTransport} from "../engine/navalMovement";
import {
  buildableMinorAllies,
  canRecruitIn,
  isCwArmySpace,
  minorBuildDecision,
  ottomanArmyTypeFor,
  pacificationCost,
} from "../engine/characteristics";
import {canRebuildEliteColonialEf, hasCounterFor} from "../engine/counters";
import {phaseActionProblem, type ActionFamily} from "../engine/phaseActions";
import {
  pacificationPreview,
  pacificationProblem,
  type PacificationProblem,
} from "../engine/pacification";
import {twoDiceAtLeast, twoDiceNeedText} from "../engine/diceOdds";
import {polishReserveDeployer} from "../engine/poland";
import {directCost, legalStackTargets} from "./legalTargets";
import {recruitReserveHint, deployReserveHint} from "./reserveSummary";
import {deployReserveLimit} from "../engine/limitedWar";
import {landBattleBlocker, sameSpaceBattle, type LandBattleBlocker} from "./landBattleStatus";
import {navalBattleBlocker, type NavalBattleBlocker} from "./navalBattleStatus";
import {gwImpulseReasonText, transportReasonText, unitIsCommanded} from "./boardHelpers";
import type {RecruitDecision} from "../engine/characteristics";

export type ActionId =
  | "recruitArmy" | "recruitCw" | "recruitReserve" | "recruitEc" | "polishArmy" | "polishReserve"
  | "minorArmy" | "minorSquadron" | "minorDreadnought" | "minorEliteCorps"
  | "buildSquadron" | "buildDreadnought" | "refitFleet" | "buildFort" | "buildFort2" | "upgradeFort"
  | "buildEf" | "moveEf" | "rebuildEliteEf"
  | "influence" | "diplomacy" | "minorAlliance" | "removeInfluence" | "breakAlliance" | "pacify"
  | "pacifyA065Marker"
  | "move" | "gwNaval" | "gwMarch" | "gwRail" | "refit" | "rapidDeploy"
  | "deployReserves" | "landBattle" | "navalBattle" | "jointNaval" | "gwDraft" | "gwDeploy" | "gwElite";

/**
 * The player aid's cost list, in the order it prints them; `rebuildZouave` and
 * `placeMpit` live in their own panels but use the same table.
 */
export const ACTION_COSTS: Record<ActionId | "rebuildZouave" | "placeMpit", number> = {
  recruitArmy: 1,
  recruitCw: 1,
  recruitReserve: 1,
  recruitEc: 2,
  polishArmy: 2,
  polishReserve: 2,
  minorArmy: 1,
  minorSquadron: 2,
  minorDreadnought: 3,
  minorEliteCorps: 2,
  buildSquadron: 2,
  buildDreadnought: 3,
  refitFleet: 1,
  buildFort: 1,
  buildFort2: 2,
  upgradeFort: 1,
  buildEf: 2,
  moveEf: 1,
  rebuildEliteEf: 1,
  influence: 1,
  diplomacy: 1,
  minorAlliance: 3,
  removeInfluence: 1,
  breakAlliance: 4,
  pacify: 1,
  pacifyA065Marker: 1,
  move: 1,
  gwNaval: 1,
  gwMarch: 1,
  gwRail: 1,
  refit: 1,
  rapidDeploy: 0,
  deployReserves: 1,
  landBattle: 1,
  navalBattle: 1,
  jointNaval: 1,
  gwDraft: 1,
  gwDeploy: 1,
  gwElite: 1,
  rebuildZouave: 1,
  placeMpit: 1,
};

/** Every fixed-cost action, in the player aid's order. */
export const ACTION_COST_ORDER: readonly ActionId[] = [
  "recruitArmy", "recruitReserve", "recruitEc", "recruitCw", "polishArmy", "polishReserve",
  "minorArmy", "minorSquadron", "minorDreadnought", "minorEliteCorps",
  "buildSquadron", "buildDreadnought", "refitFleet", "buildFort", "buildFort2", "upgradeFort", "buildEf", "moveEf", "rebuildEliteEf",
  "influence", "diplomacy", "pacify", "removeInfluence", "minorAlliance", "breakAlliance",
  "move", "deployReserves", "landBattle", "navalBattle", "gwDraft", "gwDeploy", "gwElite",
  "refit", "gwMarch", "gwRail", "gwNaval", "rapidDeploy",
];

const LABELS: Record<ActionId | "rebuildZouave" | "placeMpit", {en: string; zh: string}> = {
  recruitArmy: {en: "Recruit army", zh: "征募军团"},
  recruitCw: {en: "Commonwealth army", zh: "自治领军"},
  recruitReserve: {en: "Recruit reserve army", zh: "征募预备军"},
  recruitEc: {en: "Recruit elite corps", zh: "征募精锐军团"},
  polishArmy: {en: "Polish army", zh: "波兰军团"},
  polishReserve: {en: "Polish reserve army", zh: "波兰预备军"},
  minorArmy: {en: "Allied minor army", zh: "盟国小国军团"},
  minorSquadron: {en: "Allied minor squadron", zh: "盟国小国分舰队"},
  minorDreadnought: {en: "Allied minor dreadnought", zh: "盟国小国无畏舰"},
  minorEliteCorps: {en: "Allied minor elite corps", zh: "盟国小国精锐军"},
  buildSquadron: {en: "Build squadron", zh: "建造分舰队"},
  buildDreadnought: {en: "Build dreadnought", zh: "建造无畏舰"},
  refitFleet: {en: "Refit fleet", zh: "整补舰队"},
  buildFort: {en: "Build fort", zh: "建造要塞"},
  buildFort2: {en: "Build level 2 fort", zh: "建造 2 级要塞"},
  upgradeFort: {en: "Upgrade fort", zh: "升级要塞"},
  buildEf: {en: "Build expeditionary force", zh: "建造远征军"},
  moveEf: {en: "Move expeditionary force here", zh: "远征军移至此处"},
  rebuildEliteEf: {en: "Rebuild elite colonial EF", zh: "重建精锐殖民远征军"},
  influence: {en: "Place influence", zh: "放置影响标记"},
  diplomacy: {en: "Place diplomacy", zh: "放置外交标记"},
  minorAlliance: {en: "Minor alliance", zh: "小国联盟"},
  removeInfluence: {en: "Remove influence", zh: "移除影响"},
  breakAlliance: {en: "Break minor alliance", zh: "解除小国联盟"},
  pacify: {en: "Pacify", zh: "绥靖"},
  pacifyA065Marker: {en: "Pacify with Indian Ocean Arms Trade (−1 marker)", zh: "打出《印度洋军火贸易》绥靖（标记 -1）"},
  move: {en: "Move selected units…", zh: "移动所选单位…"},
  gwNaval: {en: "Naval move here", zh: "海军移动至此"},
  gwMarch: {en: "March here", zh: "行军至此"},
  gwRail: {en: "Rail here", zh: "铁路运输至此"},
  refit: {en: "Refit unit", zh: "整补单位"},
  rapidDeploy: {en: "Rapid Deployment", zh: "快速部署"},
  deployReserves: {en: "Deploy reserves", zh: "部署预备军"},
  landBattle: {en: "Land battle here", zh: "在此发动陆战"},
  navalBattle: {en: "Naval battle here", zh: "在此发动海战"},
  jointNaval: {en: "Joint naval operations here", zh: "在此进行联合海上行动"},
  gwDraft: {en: "Draft", zh: "征召"},
  gwDeploy: {en: "Deploy reserve army here", zh: "在此部署预备军"},
  gwElite: {en: "Attach elite corps", zh: "编入精锐军团"},
  rebuildZouave: {en: "Rebuild the Zouaves", zh: "重建祖阿夫"},
  placeMpit: {en: "Place major-power influence", zh: "放置大国影响力"},
};

export const actionCostLabel = (id: ActionId | "rebuildZouave" | "placeMpit", locale: "en" | "zh_CN"): string =>
  locale === "zh_CN" ? LABELS[id].zh : LABELS[id].en;

/** Every refusal code the foreign-affairs gates can return. */
export type ForeignAffairsProblem =
  | DiplomacyProblem | InfluenceProblem | MinorAllianceProblem | RemoveMarkerProblem | RemoveAllianceProblem;

/** The wording for every refusal code, typed so a new one fails to compile untranslated. */
const FOREIGN_AFFAIRS_TEXT: Record<ForeignAffairsProblem, [string, string]> = {
  "unknown-space": ["That is not a space on the map.", "地图上没有这个空间。"],
  "independent-india": ["India is independent and cannot be marked.", "印度已独立，不能放置标记。"],
  // 12.5.1 / 12.5.3
  "already-controlled": ["This space is already controlled.", "此空间已被控制。"],
  "already-influenced": ["This space already has an influence marker.", "此空间已有影响标记。"],
  "already-marked": ["This space already has a diplomacy marker.", "此空间已有外交标记。"],
  "africa-limit": ["Only one influence marker in Africa before the Berlin Conference.", "柏林会议前，每个玩家在非洲只能有 1 个影响标记。"],
  "no-loc": ["This space is outside your supply line.", "此空间超出你的补给线。"],
  "naval-box": ["Influence can only be placed in land spaces, not naval boxes.", "影响标记只能放在陆地空间，不能放在海军区。"],
  "not-minor-power": ["Diplomacy markers go only in minor power spaces.", "外交标记只能放在小国空间。"],
  "qing-china": ["No diplomacy markers may be placed in Qing China.", "不能在清帝国空间放置外交标记。"],
  "the-south": ["The South is out of play until the American Civil War.", "美国内战爆发前，南方不在游戏中。"],
  "japan-not-in-play": ["Japan enters play through Meiji Restoration.", "日本需通过“明治维新”进入游戏。"],
  "minor-home-space": ["Place the marker on the minor power's own home space.", "请放在该小国的同名本土空间。"],
  // 12.8 / 4.2.1
  "needs-diplomacy": ["You need a diplomacy marker here first.", "需先在此放置外交标记。"],
  "allied-elsewhere": ["That minor power is already allied to another player.", "该小国已与其它玩家结盟。"],
  "already-allied": ["This space already has a minor ally.", "此空间已有小国盟友。"],
  "ally-limit": ["Minor ally limit reached (5).", "已达小国联盟上限（5）。"],
  // 12.6 / 12.9
  "no-own-marker": ["No own marker here.", "此处无己方标记。"],
  "africa-after-berlin": ["Influence cannot be removed in Africa after the Berlin Conference.", "柏林会议后不能在非洲移除影响标记。"],
  "foreign-unit-present": ["Another player's unit is in this space.", "此空间内有他国单位。"],
  "no-ally": ["There is no minor ally marker here.", "此处没有小国盟友标记。"],
};

/** One refusal code's bilingual sentence. */
export const foreignAffairsText = (problem: ForeignAffairsProblem, locale: "en" | "zh_CN"): string => {
  const entry = FOREIGN_AFFAIRS_TEXT[problem];
  return locale === "zh_CN" ? entry[1] : entry[0];
};

/** 15.2 / 27.5: why a peacetime action is not on this phase's action list. */
export const PHASE_ACTION_TEXT: Record<"wartime-only" | "gw-only" | "peacetime-only", [string, string]> = {
  "wartime-only": [
    "15.2 replaces the peacetime actions during a war: only naval movement, joint naval, deploy reserves, march, rail and land battle are allowed.",
    "战时 15.2 以新行动表取代和平时期行动：只允许海军移动、联合海军、部署预备军、行军、铁路移动与陆战。",
  ],
  "gw-only": [
    "27.5 prints the Great War action list; this peacetime action is not on it.",
    "27.5 规定大战行动表，此和平时期行动不在其中。",
  ],
  "peacetime-only": [
    "This is an action-phase action.",
    "此行动只在行动阶段可用。",
  ],
};

/** 12.11 / 12.12.1's bilingual refusal sentences. */
export const PACIFICATION_TEXT: Record<PacificationProblem, [string, string]> = {
  "unknown-space": ["No such space.", "没有该空间。"],
  "independent-india": ["India is independent and cannot be marked or pacified.", "印度已独立，不能放置标记或绥靖。"],
  "naval-box": ["Naval boxes cannot be pacified.", "海军区不能绥靖。"],
  "no-influence": ["You need your own influence marker here.", "此处需有己方影响标记。"],
  "not-controller": ["Only the power that controls this space can clear its pacification marker.", "只有控制该空间的玩家可以清除此处的绥靖标记。"],
  "no-marker": ["There is no pacification marker here.", "此处没有绥靖标记。"],
  "no-land-unit": ["12.11 requires one of your land units in the space to pacify it.", "12.11：绥靖需在该空间有你的陆军单位。"],
  "rebel-present": ["12.12.1: a rebel army here must be eliminated in a land battle before you can pacify.", "12.12.1：须先以陆战消灭此处的叛军，才能绥靖。"],
  "already-this-impulse": ["12.11: one pacification per space per impulse — retry in a later impulse.", "12.11：每个空间每行动轮只能绥靖一次，请在后续行动轮再试。"],
};

export const pacificationText = (problem: PacificationProblem, locale: "en" | "zh_CN"): string => {
  const entry = PACIFICATION_TEXT[problem];
  return locale === "zh_CN" ? entry[1] : entry[0];
};

/** The two refusals land and naval battles share, so the tables cannot drift. */
const battleInProgressText = (locale: "en" | "zh_CN"): string =>
  bi(locale, "Resolve the battle in progress first.", "请先结算当前战斗。");
const pendingDecisionText = (locale: "en" | "zh_CN"): string =>
  bi(locale, "Resolve the pending decision first.", "请先处理待决事项。");

/**
 * The wording for every reason a land battle cannot start: an exhaustive switch on
 * `LandBattleBlocker`, shared by row, War tab and toast.
 */
export const landBattleBlockerText = (
  blocker: LandBattleBlocker,
  locale: "en" | "zh_CN",
): string => {
  const space = (id: string): string => spaceLabel(id as never, locale);
  switch (blocker.code) {
    case "battle-in-progress":
      return battleInProgressText(locale);
    case "pending-decision":
      return pendingDecisionText(locale);
    case "no-commanded-land-unit":
      return bi(locale, "No land unit of yours here can attack.", "此处没有可进攻的己方陆军单位。");
    case "wrong-phase":
      return bi(
        locale,
        "Land battle is on the wartime and Great War action lists, not this phase's.",
        "陆战只在战时与大战的行动表上，本阶段不可用。",
      );
    case "not-your-turn":
      return REASON.notYourTurn(locale);
    case "needs-cp":
      return REASON.cp(locale, blocker.cp);
    case "gw":
      return gwImpulseReasonText(locale, blocker.reason)
        ?? bi(locale, "The Great War impulse allowance refuses this action.", "大战行动轮额度不允许此行动。");
    case "attacker-deployed":
      return bi(locale, "That unit deployed this impulse and cannot attack (15.2.3).", "该单位本行动轮刚部署，不能进攻（15.2.3）。");
    case "no-enemy":
      return bi(locale, "No adjacent space holds an enemy army or fort.", "相邻空间没有敌军，也没有敌方要塞。");
    case "foreign-not-belligerent":
      // Deliberately no "go and declare war": a Great War neutral player has no
      // declaration path, so that advice would be unactionable.
      return bi(
        locale,
        `The forces in ${space(blocker.space)} are not belligerents, so you cannot attack them yet; make them belligerents first (12.16/13.4/32.3).`,
        `${space(blocker.space)}的部队不是交战方，目前不能进攻；须先使其成为交战方（12.16/13.4/32.3）。`,
      );
    case "engine":
      switch (blocker.problem) {
        case "not-adjacent":
          return bi(locale, "The defending space is not adjacent to the attacking space (15.2.6).", "目标空间与出发空间不相邻（15.2.6）。");
        case "us-south":
          return bi(locale, "Only US units may enter the South (32.1).", "只有美国单位可以进入南方（32.1）。");
        case "attackers-deployed-this-impulse":
          return bi(locale, "Every unit that could attack deployed this impulse (15.2.3).", "可进攻的单位本行动轮都刚部署，不能进攻（15.2.3）。");
        case "attackers-gw-entry-locked":
          return bi(locale, "Units of a power that just entered the Great War cannot attack until after the active player's next impulse.", "刚参战的小国部队在活跃玩家下一次行动轮结束前不能进攻。");
        case "no-attacker":
          return bi(locale, "No land unit of yours here can attack.", "此处没有可进攻的己方陆军单位。");
        case "no-defender":
          return bi(locale, `${space(blocker.space)} has no enemy army or fort to attack.`, `${space(blocker.space)}没有可进攻的敌军或要塞。`);
        case "defender-not-a-belligerent":
          return bi(
            locale,
            `You may not attack the forces in ${space(blocker.space)}: declare war or make them a belligerent first (12.16/13.4).`,
            `不能进攻${space(blocker.space)}的部队：须先宣战或使其成为交战方（12.16/13.4）。`,
          );
        case "trench-marker-from-outside":
          return bi(
            locale,
            `${space(blocker.space)} has a trench battle marker: only units already there may attack it (28.1.2).`,
            `${space(blocker.space)}有战壕战标记：只能由已在该空间的部队进攻（28.1.2）。`,
          );
        case "same-space-needs-trench-or-rebels":
          return bi(
            locale,
            "A battle in your own space needs a trench battle marker or a rebel-only defence (12.16/28.1.2).",
            "在同格开战需要战壕战标记，或防守方仅有叛军（12.16/28.1.2）。",
          );
        case "gw-trench-needs-full-strength-army":
          return bi(
            locale,
            `Attacking ${space(blocker.space)} needs a full-strength army in the attack force (28.1).`,
            `进攻${space(blocker.space)}需要进攻部队中有满编军团（28.1）。`,
          );
      }
  }
};

/** The naval counterpart of `landBattleBlockerText`, same exhaustive switch. */
export const navalBattleBlockerText = (
  blocker: NavalBattleBlocker,
  locale: "en" | "zh_CN",
): string => {
  const space = (id: string): string => spaceLabel(id as never, locale);
  switch (blocker.code) {
    case "battle-in-progress":
      return battleInProgressText(locale);
    case "pending-decision":
      return pendingDecisionText(locale);
    case "no-commanded-naval-unit":
      return bi(locale, "No naval unit of yours here can fight.", "此处没有可作战的己方海军单位。");
    case "wrong-phase":
      return bi(
        locale,
        "Naval battle is on the peacetime, wartime and Great War action lists, not this phase's.",
        "海战只在平时、战时与大战的行动表上，本阶段不可用。",
      );
    case "not-your-turn":
      return REASON.notYourTurn(locale);
    case "needs-cp":
      return REASON.cp(locale, blocker.cp);
    case "gw":
      return gwImpulseReasonText(locale, blocker.reason)
        ?? bi(locale, "The Great War impulse allowance refuses this action.", "大战行动轮额度不允许此行动。");
    case "no-enemy-fleet":
      return bi(locale, "No enemy fleet is adjacent.", "相邻海域没有敌方舰队。");
    case "foreign-not-belligerent":
      return bi(
        locale,
        `The fleet in ${space(blocker.space)} belongs to no belligerent you may attack yet; it must become one first (13.4/32.3).`,
        `${space(blocker.space)}的舰队不是交战方，目前不能进攻；须先使其成为交战方（13.4/32.3）。`,
      );
  }
};

/**
 * The 12.1 family of each Orders row, so 15.2 / 27.5 gate the list once. Unlisted
 * rows are printed on the war/GW lists themselves (march, rail, battle, deploy, …).
 */
const ACTION_PHASE_FAMILY: Partial<Record<ActionId, ActionFamily>> = {
  recruitArmy: "recruit",
  recruitCw: "recruit",
  recruitReserve: "recruit",
  recruitEc: "recruit",
  polishArmy: "recruit",
  polishReserve: "recruit",
  minorArmy: "minorAlliance",
  minorSquadron: "minorAlliance",
  minorDreadnought: "minorAlliance",
  minorEliteCorps: "minorAlliance",
  buildSquadron: "constructFleet",
  buildDreadnought: "constructFleet",
  refitFleet: "refitFleet",
  buildFort: "buildFort",
  buildFort2: "buildFort",
  upgradeFort: "buildFort",
  buildEf: "buildEf",
  moveEf: "buildEf",
  rebuildEliteEf: "buildEf",
  influence: "placeInfluence",
  diplomacy: "placeDiplomacy",
  minorAlliance: "minorAlliance",
  removeInfluence: "removeInfluence",
  breakAlliance: "breakAlliance",
  pacify: "pacify",
  pacifyA065Marker: "pacify",
  rapidDeploy: "navalMovement",
};

/** The groups, in the order the player aid prints them. */
export type ActionGroupId = "recruit" | "build" | "diplomacy" | "move" | "greatWar";

export const ACTION_GROUP_LABELS: Record<ActionGroupId, {en: string; zh: string}> = {
  recruit: {en: "Recruit", zh: "征募"},
  build: {en: "Build", zh: "建造"},
  diplomacy: {en: "Diplomacy & influence", zh: "外交与影响"},
  move: {en: "Move & battle", zh: "移动与战斗"},
  greatWar: {en: "Great War", zh: "大战"},
};

export const ACTION_GROUP_ORDER: readonly ActionGroupId[] = ["recruit", "build", "diplomacy", "move", "greatWar"];

export interface SpaceAction {
  id: ActionId;
  /** Render-unique key: one `id` can occur twice ("Joint naval with <ally>"); defaults to `id`. */
  uid?: string;
  group: ActionGroupId;
  label: string;
  /** CP cost; `0` for Rapid Deployment and staff deploy. */
  cost: number;
  /** A second printed cost beside CP: 27.5.2's draft is "1 CP and 1 Manpower" (27.6). */
  extra?: string;
  /** Live status under the button (reserve full/reduced summaries), shown even while enabled. */
  hint?: string;
  enabled: boolean;
  /** Why the row is disabled (cleared when enabled). */
  reason?: string;
  run: () => void;
}

export interface SpaceActionsInput {
  G: ImperialElegyState;
  viewer: Power;
  phase: string;
  /** The selected space. */
  space: SpaceId;
  selectedUnit: string | null;
  selectedUnitIds?: readonly string[];
  cp: number;
  canAct: boolean;
  canActionCard: boolean;
  war: ImperialElegyState["war"];
  me: ImperialElegyState["powers"][Power];
  moves: Record<string, (...args: any[]) => void>;
  /** Runs a move; `describe` lets the board explain a refusal. */
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  myOnMapArmies: number;
  myForts: number;
  myMinorAllies: number;
  ownLandInSelected: import("../types").Unit[];
  ownNavalInSelected: import("../types").Unit[];
  /** The map's land-battle rings; the row asks `landBattleBlocker` instead of trusting them. */
  potentialLandTargets: SpaceId[];
  /** Same contract as `potentialLandTargets`: the naval row asks `navalBattleBlocker`. */
  potentialNavalTargets: SpaceId[];
  deployLimit: number;
  deployFree: boolean;
  canDeployHere: boolean;
  canGwDraft: boolean;
  canGwDeployHere: boolean;
  polishArmyDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  /** 22.5's Polish reserve army: no space, so `spacelessActionRows` reads it, not the per-space list. */
  polishReserveDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  /** 22.x: the viewer may decline the optional Polish reserve army. */
  polishReserve: boolean;
  gwJointNavalAllies: Power[];
  gwJointNavalUnitIds: (ally: Power) => string[];
  startBattle: () => void;
  startNavalBattle: () => void;
  /**
   * Arm the map's move rings (12.15/16.1 row); the player clicks the destination and
   * the panel never guesses one.
   */
  startMove?: () => void;
  /** Hands the row's label and reason to `doAction` so a refusal echoes the row. */
  describeRow: (row: {id: string; label: string; reason?: string}) => {label: string; reason?: string};
  locale: "en" | "zh_CN";
}

const bi = (locale: "en" | "zh_CN", en: string, zh: string): string => (locale === "zh_CN" ? zh : en);


/** Short reason builders, shared with the tests. */
export const REASON = {
  cp: (locale: "en" | "zh_CN", n: number) => bi(locale, `Needs ${n} CP in this impulse.`, `本行动轮需要 ${n} CP。`),
  notYourTurn: (locale: "en" | "zh_CN") => bi(locale, "Only during your own impulse.", "仅限你的行动轮。"),
  pending: (locale: "en" | "zh_CN") => bi(locale, "Resolve the pending decision first.", "请先处理待决事项。"),
  noSpace: (locale: "en" | "zh_CN") => bi(locale, "Click a space on the map first.", "请先在地图上选择一个空间。"),
};

const recruitReason = (locale: "en" | "zh_CN", decision: RecruitDecision): string =>
  decision.reasons.length === 0
    ? bi(locale, "Not allowed here.", "此处不允许。")
    : decision.reasons.join(" · ");

const recruitReasonText = (locale: "en" | "zh_CN", reason: string): string =>
  // The engine speaks English; `reasonText.ts` is the shared translation table
  // (manpower ceilings, AU nationalities, the stacking gates, …).
  engineReasonText(locale, reason);

/** Every action row for the space, grouped; illegal rows come back disabled with a reason. */
export const spaceActions = (input: SpaceActionsInput): SpaceAction[] => {
  const {
    G, viewer, phase, space, selectedUnit, canAct, war, me, moves, doAction,
    myOnMapArmies, myForts, ownLandInSelected, ownNavalInSelected,
    deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserve, gwJointNavalAllies,
    gwJointNavalUnitIds, startBattle, startNavalBattle, locale, describeRow,
  } = input;
  const rows: SpaceAction[] = [];
  const gw = phase === "gwManeuver";
  const commandOwner = gwAllyImpulseFor(G, viewer) ?? viewer;
  const canSpend = (cost: number): boolean => canAct && input.cp >= cost;
  const spendReason = (cost: number): string => !canAct ? REASON.notYourTurn(locale) : REASON.cp(locale, cost);
  // A088/UK-3: the free CP grants pay for their printed actions before the
  // ordinary wallet, so a row that spends one must not be disabled for want of
  // CP. The grants have different scopes:
  //   freeColonialCp — naval movement, construct fleet, EF, pacification (A088)
  //   freeOperationCp — EF, pacification, naval movement (UK-3 naval option)
  //   freeIndianCp — Indian army steps or an EF in India/Bengal (UK-3 India)
  const freeColonial = Number(me.flags.freeColonialCp ?? 0);
  const freeOperation = Number(me.flags.freeOperationCp ?? 0);
  const freeIndian = Number(me.flags.freeIndianCp ?? 0);
  const indianSpace = space === "india" || space === "bengal";
  const operationBudget = freeColonial + freeOperation;
  const canSpendColonial = (cost: number): boolean =>
    canAct && operationBudget + (indianSpace ? freeIndian : 0) + input.cp >= cost;
  const canSpendOperation = (cost: number): boolean =>
    canAct && operationBudget + input.cp >= cost;
  const canSpendFleet = (cost: number): boolean =>
    canAct && freeColonial + input.cp >= cost;
  const canSpendIndianArmy = (cost: number): boolean =>
    canAct && freeIndian + input.cp >= cost;
  const colonialSpendReason = (cost: number): string =>
    !canAct ? REASON.notYourTurn(locale) : spendReason(cost);
  const selected = selectedUnit ? G.units[selectedUnit] : undefined;
  const commandsSelected = (unitId: string): boolean => {
    const unit = G.units[unitId];
    return unit !== undefined && unitIsCommanded(G, viewer, unit, phase);
  };
  const unitSelected = selected !== undefined && commandsSelected(selected.id);
  const selectedIsOther = selected !== undefined && !unitSelected;
  const spaceDef = SPACES[space];
  const gwAllowed = (kind: GwActionKind): GwActionAllowance => gwActionAllowance(G, viewer, kind);
  /** The GW allowance's own refusal; "not your impulse" hid a spent budget action (27.1–27.3). */
  const gwRefusal = (allowance: GwActionAllowance): string =>
    allowance.ok
      ? ""
      : gwImpulseReasonText(locale, allowance.reason) ??
        bi(locale, "Only during your Great War impulse.", "仅限你的大战行动轮。");

  const push = (row: Omit<SpaceAction, "label" | "cost"> & {cost?: number; label?: string; extra?: string}): void => {
    const cost = row.cost ?? ACTION_COSTS[row.id];
    const label = row.label ?? actionCostLabel(row.id, locale);
    rows.push({
      ...row,
      cost,
      label,
      // Every row's move goes through the board's rejection notice with this row's text.
      run: () => doAction(() => row.run(), describeRow({id: row.uid ?? row.id, label, reason: row.reason})),
    });
  };

  // ---------------------------------------------------------------- recruit
  // The GW ladder has its own actions; campaign recruitment stays (27.5's draft
  // replaces it only where the GW prints it).
  {
    // 33.6: Turkish or Arab by the key, separate ceilings — the panel must ask
    // `canRecruitIn` what `moves.recruit` asks or it hides a legal Arab build.
    const ottoman = viewer === "OT" ? ottomanArmyTypeFor(space) : undefined;
    const army = canRecruitIn(G, viewer, space, "army", {ottoman});
    const armyCost = ACTION_COSTS.recruitArmy;
    // 33.2: a UK army built in India/Bengal is Indian, so the India grant may pay.
    const armyEnabled = army.allowed && (viewer === "UK" && indianSpace
      ? canSpendIndianArmy(armyCost)
      : canSpend(armyCost));
    const armyLabel = ottoman === "arab"
      ? bi(locale, "Recruit Arab army", "征募阿拉伯军团")
      : ottoman === "turkish"
        ? bi(locale, "Recruit Turkish army", "征募土耳其军团")
        : viewer === "UK"
          ? indianSpace
            ? bi(locale, "Recruit Indian army", "征募英印军")
            : bi(locale, "Recruit British army", "征募英国本土军")
          : bi(locale, "Recruit army", "征募军团");
    push({
      id: "recruitArmy", group: "recruit", enabled: armyEnabled,
      label: armyLabel,
      reason: armyEnabled ? undefined : !army.allowed ? recruitReasonText(locale, recruitReason(locale, army)) : spendReason(armyCost),
      run: () => doAction(() => moves.recruit(space, "army", 1, ottoman === undefined ? {} : {ottoman})),
    });
    if (viewer === "UK") {
      const cw = canRecruitIn(G, viewer, space, "army", {cw: true});
      const cwEnabled = gw === false && cw.allowed && canSpend(armyCost);
      push({
        id: "recruitCw", group: "recruit", enabled: cwEnabled,
        reason: cwEnabled ? undefined
          : phase !== "gwManeuver" && !isCwArmySpace(space) ? bi(locale, "Only in Australia/New Zealand or Canada, during the Great War.", "仅限大战期间在澳新或加拿大。")
            : !cw.allowed ? recruitReasonText(locale, recruitReason(locale, cw)) : spendReason(armyCost),
        run: () => doAction(() => moves.recruit(space, "army", 1, {cw: true})),
      });
    }
    // 12.2's reserve recruit needs no space (the box is off map), so it is not a
    // row here: `spacelessActionRows` owns it, printed once above the Orders list.
    const ec = canRecruitIn(G, viewer, space, "eliteCorps");
    const ecEnabled = ec.allowed && canSpend(ACTION_COSTS.recruitEc);
    push({
      id: "recruitEc", group: "recruit", enabled: ecEnabled,
      reason: ecEnabled ? undefined : !ec.allowed ? recruitReasonText(locale, recruitReason(locale, ec)) : spendReason(ACTION_COSTS.recruitEc),
      run: () => doAction(() => moves.recruit(space, "eliteCorps", 1)),
    });
    if (polishArmyDecision !== null) {
      const cost = polishArmyDecision.cost;
      const enabled = polishArmyDecision.allowed === true && canSpend(cost);
      push({
        id: "polishArmy", group: "recruit", cost, enabled,
        reason: enabled ? undefined : polishArmyDecision.allowed ? spendReason(cost) : recruitReasonText(locale, polishArmyDecision.reasons.join(" · ")),
        run: () => doAction(() => moves.polishRecruit("army", space, 2)),
      });
    }
    // 22.5's Polish reserve army also goes to its holding box, so it lives in
    // `spacelessActionRows` too; the space's own Polish army row stays here.
    // 12.2 / 12.4 (errata) + 12.8: only the minor whose home this is gets a row.
    const homeMinor = spaceDef?.minorHome ?? null;
    if (
      homeMinor !== null && homeMinor !== undefined &&
      !isPower(homeMinor) && homeMinor !== "IT" && homeMinor !== "US" &&
      buildableMinorAllies(G, viewer).includes(homeMinor)
    ) {
      const minorArmy = minorBuildDecision(G, viewer, homeMinor, "army", space, 1);
      const armyRowEnabled = minorArmy.allowed && canSpend(ACTION_COSTS.minorArmy);
      push({
        id: "minorArmy", group: "recruit", enabled: armyRowEnabled,
        reason: armyRowEnabled ? undefined
          : !minorArmy.allowed ? recruitReasonText(locale, minorArmy.reasons.join(" · "))
            : spendReason(ACTION_COSTS.minorArmy),
        run: () => doAction(() => moves.buildForMinor(homeMinor, "army", space, 1)),
      });
      const minorEc = minorBuildDecision(G, viewer, homeMinor, "eliteCorps", space, 2);
      const ecEnabled = minorEc.allowed && canSpend(2);
      push({
        id: "minorEliteCorps", group: "recruit", cost: 2, enabled: ecEnabled,
        reason: ecEnabled ? undefined
          : !minorEc.allowed ? recruitReasonText(locale, minorEc.reasons.join(" · "))
            : spendReason(2),
        run: () => doAction(() => moves.buildForMinor(homeMinor, "eliteCorps", space, 2)),
      });
      if ((spaceDef.ports?.length ?? 0) > 0) {
        const squadron = minorBuildDecision(G, viewer, homeMinor, "squadron", space);
        const sqEnabled = squadron.allowed && canSpend(ACTION_COSTS.minorSquadron);
        push({
          id: "minorSquadron", group: "build", enabled: sqEnabled,
          reason: sqEnabled ? undefined
            : !squadron.allowed ? recruitReasonText(locale, squadron.reasons.join(" · "))
              : spendReason(ACTION_COSTS.minorSquadron),
          run: () => doAction(() => moves.buildForMinor(homeMinor, "squadron", space, 2)),
        });
        const dread = minorBuildDecision(G, viewer, homeMinor, "dreadnought", space);
        const dnEnabled = dread.allowed && canSpend(ACTION_COSTS.minorDreadnought);
        push({
          id: "minorDreadnought", group: "build", enabled: dnEnabled,
          reason: dnEnabled ? undefined
            : !dread.allowed ? recruitReasonText(locale, dread.reasons.join(" · "))
              : spendReason(ACTION_COSTS.minorDreadnought),
          run: () => doAction(() => moves.buildForMinor(homeMinor, "dreadnought", space, 2)),
        });
      }
    }
  }

  // ------------------------------------------------------------------ build
  {
    const hasPort = portBoxes(space).length > 0;
    const homeKey = isHomeSpace(G, space, viewer) && ownsKey(G, space, viewer);
    const homeReason = !isHomeSpace(G, space, viewer)
      ? bi(locale, "Must be your own home space.", "必须是本国核心领土。")
      : !ownsKey(G, space, viewer) ? bi(locale, "You must control a key in this space.", "必须控制此空间的关键区。") : null;
    // 12.4: "a controlled, territorial home key on the main map with a port" — no submap.
    const fleetHomeReason = homeReason ?? (SPACES[space]?.submap !== "main" || !isTerritorialKeyForPower(G, space, viewer)
      ? bi(locale, "New fleets need a territorial home key on the main map.", "新建舰队需位于主地图的本国领土关键区。")
      : null);
    if (hasPort) {
      const sqEnabled = fleetHomeReason === null && canSpendFleet(ACTION_COSTS.buildSquadron);
      push({
        id: "buildSquadron", group: "build", enabled: sqEnabled,
        reason: sqEnabled ? undefined : fleetHomeReason ?? colonialSpendReason(ACTION_COSTS.buildSquadron),
        run: () => doAction(() => moves.constructFleet(space, "squadron", false)),
      });
      const dreadnoughtLocked = G.persistent.dreadnoughts !== true && !me.flags.navalLimit;
      const dnEnabled = fleetHomeReason === null && !dreadnoughtLocked && canSpendFleet(ACTION_COSTS.buildDreadnought);
      push({
        id: "buildDreadnought", group: "build", enabled: dnEnabled,
        reason: dnEnabled ? undefined
          : fleetHomeReason ?? (dreadnoughtLocked ? bi(locale, "Dreadnought must have been played.", "需先打出“无畏舰”。") : colonialSpendReason(ACTION_COSTS.buildDreadnought)),
        // The button's label is the panel's English key; keep the printed name.
        run: () => doAction(() => moves.constructFleet(space, "dreadnought", false)),
      });
    }
    void homeKey;
    // 12.1's fort action: 1–2 CP for a new fort (level = CP), 1 CP to upgrade your own
    // (never to level 3), in a main-map space you control or occupy.
    const existingFort = G.spaces[space]?.fort ?? null;
    const fortMobile = landUnitsIn(G, space).some((unit) => unit.owner === viewer);
    const fortPlaceable = G.spaces[space]?.control === viewer || fortMobile;
    // An unknown space id is a plain refusal, not a crash of the Orders list.
    const fortPlaceReason = spaceDef === undefined ? bi(locale, "Fortresses can only be built on the map.", "只能在地图上的空间建造要塞。")
      : spaceDef.submap !== "main" ? bi(locale, "Forts can only be built on the main map.", "要塞只能在主地图建造。")
        : !fortPlaceable ? bi(locale, "A new fort needs a space you control or occupy with a land unit.", "新建要塞需位于你控制、或驻有你陆军单位的空间。")
          : null;
    const fortOwn = existingFort !== null && existingFort.power === viewer;
    // The Indian Fort is upgraded by its home card, so no row offers `buildFort` here.
    const indianFortHere = existingFort?.indian === true;
    const fortActionOnMap = spaceDef !== undefined && spaceDef.submap === "main" && !indianFortHere;
    const fortUpgradable = fortOwn && existingFort.level < 2 && fortActionOnMap;
    const fortBuildReason = fortPlaceReason
      ?? (existingFort !== null
        ? fortOwn
          ? bi(locale, "This space already holds your fort; upgrade it for 1 CP.", "此空间已有你的要塞：可花 1 CP 升级。")
          : bi(locale, "This space already has another power's fort.", "此空间已有其他势力的要塞。")
        : myForts >= 3 ? bi(locale, "Fort limit reached (3).", "已达要塞上限（3座）。") : null);
    const fortEnabled = fortBuildReason === null && canSpend(ACTION_COSTS.buildFort);
    push({
      id: "buildFort", group: "build", enabled: fortEnabled,
      reason: fortEnabled ? undefined : fortBuildReason ?? spendReason(ACTION_COSTS.buildFort),
      run: () => doAction(() => moves.buildFort(space, 1)),
    });
    const fort2Enabled = fortBuildReason === null && !fortOwn && canSpend(ACTION_COSTS.buildFort2);
    push({
      id: "buildFort2", group: "build", enabled: fort2Enabled,
      reason: fort2Enabled
        ? undefined
        : fortBuildReason
          ?? (fortOwn
            ? bi(locale, "A level 2 fort is a new fort only; upgrade instead.", "2 级要塞只能新建；已有要塞请用升级。")
            : spendReason(ACTION_COSTS.buildFort2)),
      run: () => doAction(() => moves.buildFort(space, 2)),
    });
    const upgradeEnabled = fortUpgradable && canSpend(ACTION_COSTS.upgradeFort);
    push({
      id: "upgradeFort", group: "build", enabled: upgradeEnabled,
      reason: upgradeEnabled
        ? undefined
        : !fortOwn
          ? bi(locale, "No fort of yours here to upgrade.", "此处没有你的要塞可升级。")
          : indianFortHere
            ? bi(locale, "The Indian Fort is upgraded by its home-card event, not by this action.", "印度要塞由其本土牌事件升级，不走建造要塞行动。")
            : !fortActionOnMap
              ? bi(locale, "Forts can only be built on the main map.", "要塞只能在主地图建造。")
              : fortUpgradable
                ? spendReason(ACTION_COSTS.upgradeFort)
                : bi(locale, "A fort cannot be upgraded past level 2.", "要塞最高只能到 2 级。"),
      run: () => doAction(() => moves.buildFort(space, 1)),
    });
    // 12.10: the EF teleports only into a printed destination, via the move's own
    // predicate.
    const efReason = efDestinationAllowed(G, space, viewer)
      ? null
      : bi(locale, "An EF needs a friendly controlled or home space, or your influence marker.", "远征军需置于友方控制区、本国核心领土，或有你影响标记的空间。");
    const efEnabled = efReason === null && canSpendColonial(ACTION_COSTS.buildEf);
    push({
      id: "buildEf", group: "build", enabled: efEnabled,
      reason: efEnabled ? undefined : efReason ?? colonialSpendReason(ACTION_COSTS.buildEf),
      run: () => doAction(() => moves.buildEf(space)),
    });
    if (selectedUnit !== null && selected?.kind === "expeditionary" && selected.owner === viewer && selected.space !== space) {
      const moveEnabled = efReason === null && canSpendOperation(ACTION_COSTS.moveEf);
      push({
        id: "moveEf", group: "build", enabled: moveEnabled,
        reason: moveEnabled ? undefined : efReason ?? spendReason(ACTION_COSTS.moveEf),
        run: () => doAction(() => moves.buildEf(space, selectedUnit)),
      });
    }
    if (canRebuildEliteColonialEf(G, viewer)) {
      const allowed = eliteColonialEfDestinationAllowed(G, space, viewer);
      const rebuildEnabled = allowed && canSpend(ACTION_COSTS.rebuildEliteEf);
      const reason = viewer === "RU"
        ? bi(locale, "Choose a controlled space on the Asian submap.", "请选择你控制的亚洲分图空间。")
        : bi(locale, "Choose a controlled colonial key.", "请选择你控制的殖民地关键区。");
      push({
        id: "rebuildEliteEf", group: "build", enabled: rebuildEnabled,
        reason: rebuildEnabled ? undefined : allowed ? spendReason(ACTION_COSTS.rebuildEliteEf) : reason,
        run: () => doAction(() => moves.rebuildEliteColonialEf(space)),
      });
    }
  }

  // -------------------------------------------------------------- diplomacy
  {
    const influenced = me.flags.alreadyInfluenced === true;
    // Both gates come from `engine/foreignAffairs`, the module the moves consult, so a
    // row never offers a refused marker (12.5.1 / 12.5.3).
    const influenceProblem = influencePlacementProblem(G, viewer, space);
    const influenceReason = influenced ? bi(locale, "You already influenced this impulse.", "本行动轮已使用影响。")
      : influenceProblem === null ? null
        : foreignAffairsText(influenceProblem, locale);
    const influenceEnabled = influenceReason === null && canSpend(ACTION_COSTS.influence);
    push({
      id: "influence", group: "diplomacy", enabled: influenceEnabled,
      reason: influenceEnabled ? undefined : influenceReason ?? spendReason(ACTION_COSTS.influence),
      run: () => doAction(() => moves.placeInfluence(space)),
    });
    const diplomacyProblem = diplomacyPlacementProblem(G, space, viewer);
    const diplomacyReason = influenced ? bi(locale, "You already influenced this impulse.", "本行动轮已使用影响。")
      : diplomacyProblem === null ? null
        : foreignAffairsText(diplomacyProblem, locale);
    const diplomacyEnabled = diplomacyReason === null && canSpend(ACTION_COSTS.diplomacy);
    push({
      id: "diplomacy", group: "diplomacy", enabled: diplomacyEnabled,
      reason: diplomacyEnabled ? undefined : diplomacyReason ?? spendReason(ACTION_COSTS.diplomacy),
      run: () => doAction(() => moves.placeDiplomacy(space)),
    });
    const allyProblem = minorAllianceProblem(G, viewer, space);
    const allyReason = allyProblem === null ? null : foreignAffairsText(allyProblem, locale);
    const allyEnabled = allyReason === null && canSpend(ACTION_COSTS.minorAlliance);
    push({
      id: "minorAlliance", group: "diplomacy", enabled: allyEnabled,
      reason: allyEnabled ? undefined : allyReason ?? spendReason(ACTION_COSTS.minorAlliance),
      run: () => doAction(() => moves.minorAlliance(space)),
    });
    const removeProblem = removeMarkerProblem(G, viewer, space);
    const removeInfluenceReason = me.flags.alreadyRemovedInfluence === true ? bi(locale, "You already removed influence this impulse.", "本行动轮已移除影响。")
      : removeProblem === null ? null
        : foreignAffairsText(removeProblem, locale);
    const removeInfluenceEnabled = removeInfluenceReason === null && canSpend(ACTION_COSTS.removeInfluence);
    push({
      id: "removeInfluence", group: "diplomacy", enabled: removeInfluenceEnabled,
      reason: removeInfluenceEnabled ? undefined : removeInfluenceReason ?? spendReason(ACTION_COSTS.removeInfluence),
      run: () => doAction(() => moves.removeInfluence(space)),
    });
    // 12.9: any player may flip an ally marker back to diplomacy, so the row is not
    // limited to the alliance's owner. 12.9.1: 3 CP instead of 4 when the viewer
    // outnumbers the ally across an adjacent naval box.
    const breakProblem = removeMinorAllianceProblem(G, space);
    const breakCost = removeAllianceCost(G, viewer, space);
    const breakReason = breakProblem === null ? null : foreignAffairsText(breakProblem, locale);
    const breakEnabled = breakReason === null && canSpend(breakCost);
    push({
      id: "breakAlliance", group: "diplomacy", enabled: breakEnabled, cost: breakCost,
      reason: breakEnabled ? undefined : breakReason ?? spendReason(breakCost),
      run: () => doAction(() => moves.removeMinorAlliance(space)),
    });
    const pacifyCost = pacificationCost(G, viewer).cost;
    // 12.11 / 12.12.1: the row reads the gate `pacify` enforces (own marker, a land unit,
    // no rebel army, once per space per impulse).
    const pacifyProblem = pacificationProblem(G, viewer, space);
    const pacifyReason = pacifyProblem === null ? null : pacificationText(pacifyProblem, locale);
    const pacifyEnabled = pacifyReason === null
      && phaseActionProblem(G, "pacify") === null
      && canSpendOperation(pacifyCost);
    // 12.11's two-dice roll: name the total the pair needs before it is paid for.
    const pacifyOddsHint = (markerReduced: boolean): string | undefined => {
      if (pacifyReason !== null) return undefined;
      const preview = pacificationPreview(G, viewer, space, {markerReduced});
      const probability = twoDiceAtLeast(preview.needed, 0);
      return twoDiceNeedText(preview.needed, probability, locale);
    };
    push({
      // 12.1's cost is not flat (GE 2 CP until unified, AU always 2), so quote the move's.
      id: "pacify", group: "diplomacy", enabled: pacifyEnabled, cost: pacifyCost,
      hint: pacifyOddsHint(false),
      reason: pacifyEnabled ? undefined : pacifyReason ?? colonialSpendReason(pacifyCost),
      run: () => doAction(() => moves.pacify(space)),
    });
    // A65's marker half is "Play prior to a pacification roll"; the roll is a move.
    if (pacifyEnabled && me.hand.includes("IE-A065")) {
      push({
        id: "pacifyA065Marker", group: "diplomacy", enabled: true, cost: pacifyCost,
        hint: pacifyOddsHint(true),
        run: () => doAction(() => moves.pacify(space, "marker")),
      });
    }
  }

  // ----------------------------------------------------------- move & battle
  /**
   * 12.15 / 16.1: the move row lives in the unit's **own** space, not the destination,
   * so a move is one click plus a destination click.
   */
  const unitElsewhere = selectedUnit !== null && selected !== undefined && selected.space !== space;
  if (!gw && selectedUnit !== null && selected !== undefined && selected.space === space
    && unitSelected && !selected.naval) {
    const cost = directCost(G, viewer, false, "redeploy");
    const targets = legalStackTargets(G, viewer, space, input.selectedUnitIds?.length ? input.selectedUnitIds : [selected.id]);
    const moveEnabled = canAct && cost !== null && targets.size > 0;
    push({
      id: "move", group: "move", enabled: moveEnabled, cost: cost ?? ACTION_COSTS.move,
      reason: moveEnabled ? undefined
        : cost !== null && targets.size === 0 ? bi(locale, "No legal destination from here.", "此处没有合法的移动目的地。")
          : spendReason(ACTION_COSTS.move),
      run: () => doAction(() => input.startMove?.()),
    });
  }
  if (gw && unitElsewhere && selectedIsOther) {
    // Another power's unit: the rail allowance is that power's business (23.x).
    push({id: "gwRail", group: "move", enabled: false, reason: bi(locale, "That unit is not yours to move.", "该单位不归你指挥。"), run: () => undefined});
  }
  if (gw && unitElsewhere && selected !== undefined) {
    if (selected.naval) {
      const allowance = gwAllowed("naval");
      const enabled = allowance.ok;
      push({
        id: "gwNaval", group: "move", enabled,
        reason: enabled ? undefined : gwRefusal(allowance),
        run: () => doAction(() => moves.navalMove([selected.id], space)),
      });
      if (selected.owner === viewer) {
        for (const ally of gwJointNavalAllies) {
          const joint = gwAllowed("jointNaval");
          rows.push({
            id: "gwNaval", uid: `gwNaval@${ally}`, group: "move", cost: ACTION_COSTS.gwNaval,
            label: bi(locale, `Joint naval with ${input.G.powers[ally] ? ally : ally}`, `与${ally}联合海军`),
            enabled: joint.ok,
            reason: joint.ok ? undefined : gwRefusal(joint),
            run: () => doAction(() => moves.gwJointNaval(ally, [selected.id], gwJointNavalUnitIds(ally), space)),
          });
        }
      }
    } else {
      // 15.2.3/30.1/32.1: `gwLandMoveProblem` is the engine's question for a march or rail
      // destination; without it the row offers a Rail the move refuses.
      const moveIds = input.selectedUnitIds?.length ? [...input.selectedUnitIds] : [selected.id];
      const source = G.units[moveIds[0]]?.space;
      const stackIntents = source === undefined || source === null
        ? []
        : legalStackTargets(G, viewer, source, moveIds).get(space) ?? [];
      const march = gwAllowed("march");
      const marchProblem = gwLandMoveProblem(G, viewer, selected.id, space, "march");
      push({
        id: "gwMarch", group: "move",
        enabled: march.ok && stackIntents.includes("gwMarch"),
        reason: !march.ok ? gwRefusal(march)
          : !stackIntents.includes("gwMarch") ? engineReasonText(locale, marchProblem?.message ?? "That move is not legal for the selected stack") : undefined,
        run: () => doAction(() => moves.gwMarch(moveIds.length === 1 ? moveIds[0] : moveIds, space)),
      });
      const rail = gwAllowed("rail");
      const railProblem = gwLandMoveProblem(G, viewer, selected.id, space, "rail");
      push({
        id: "gwRail", group: "move",
        enabled: rail.ok && stackIntents.includes("gwRail"),
        reason: !rail.ok ? gwRefusal(rail)
          : !stackIntents.includes("gwRail") ? engineReasonText(locale, railProblem?.message ?? "That move is not legal for the selected stack") : undefined,
        run: () => doAction(() => moves.gwRail(moveIds.length === 1 ? moveIds[0] : moveIds, space)),
      });
    }
  }
  if (gw && selected !== undefined && selected.owner === commandOwner && selected.steps < 2) {
    const refit = gwAllowed(selected.naval ? "refitFleet" : "refit");
    push({
      id: "refit", group: "move", enabled: refit.ok,
      reason: refit.ok ? undefined : bi(locale, "Only a reduced unit in a friendly port can refit.", "仅限友好港口内的减员单位整补。"),
      run: () => doAction(() => selected.naval ? moves.gwRefitFleet(selected.id) : moves.gwRefit(selected.id)),
    });
  }
  if (!gw && phase === "action" && selected !== undefined && selected.owner === viewer
    && selected.naval && selected.steps < 2 && selected.space === space) {
    // 12.4's chart: "Refit Naval Unit - 1 CP", only in a friendly port.
    const port = friendlyPort(G, viewer, space);
    const enabled = port && canSpend(ACTION_COSTS.refitFleet);
    push({
      id: "refitFleet", group: "move", enabled,
      reason: enabled ? undefined
        : port ? spendReason(ACTION_COSTS.refitFleet) : bi(locale, "A reduced fleet can only refit in a friendly port.", "减员舰队只能在友好港口内整补。"),
      run: () => doAction(() => moves.refitNavalUnit(selected.id)),
    });
  }
  const rapidGrant = me.rapidDeployment;
  const rapidGrantActive = rapidGrant != null && !rapidGrant.spent
    && ((phase === "wartime" && rapidGrant.scope === "limited")
      || (phase === "gwManeuver" && rapidGrant.scope === "gw"));
  if (viewer === "UK" && rapidGrantActive && selectedIsOther === false
    && selected !== undefined && selected.owner === "UK" && selected.naval && selected.space !== space
    && (phase === "wartime" || gw)) {
    rows.push({
      id: "rapidDeploy", group: "move", cost: 0,
      label: bi(locale, "Rapid Deployment (free naval move)", "快速部署（免费海军移动）"),
      enabled: canAct,
      reason: canAct ? undefined : REASON.notYourTurn(locale),
      run: () => doAction(() => moves.rapidDeploy([selected.id], space)),
    });
  }
  if (viewer === "UK" && rapidGrantActive && selectedIsOther === false
    && selected !== undefined && selected.owner === "UK" && !selected.naval
    && selected.space !== undefined && selected.space !== null && selected.space !== space
    && (phase === "wartime" || gw)) {
    const fleet = unitsIn(G, selected.space).filter((unit) => unit.owner === "UK" && unit.naval);
    if (fleet.length > 0) {
      const plan = planNavalTransport(G, "UK", selected, fleet, space);
      push({
        id: "rapidDeploy", group: "move", cost: 0,
        label: bi(locale, "Rapid Deployment (free transport)", "快速部署（免费海运）"),
        enabled: canAct && plan.ok,
        reason: !canAct
          ? REASON.notYourTurn(locale)
          : plan.ok
            ? undefined
            : transportReasonText(locale, plan.reason === "ok" ? undefined : plan.reason),
        run: () => doAction(() => moves.rapidDeploy(fleet.map((unit) => unit.id), space, selected.id)),
      });
    }
  }
  if (phase === "wartime" && me.reserves.length > 0) {
    push({
      id: "deployReserves", group: "move", cost: deployFree ? 0 : ACTION_COSTS.deployReserves,
      hint: deployReserveHint(G, viewer, space, deployLimit, locale),
      enabled: canDeployHere,
      reason: canDeployHere ? undefined
        : me.reserves.length === 0 ? bi(locale, "No reserve army is available.", "没有可用的预备军。")
          : deployLimit <= 0 ? bi(locale, "No reserve army may deploy this impulse.", "本行动轮不能部署预备军。")
            : bi(locale, "This space cannot take another army right now.", "此空间目前无法再容纳军团。"),
      run: () => doAction(() => moves.deployReserves(space, deployLimit, {polishReserve: polishReserveDeployer(G) === viewer && polishReserve})),
    });
  }
  // The row asks `landBattleBlocker`, so enable and reason cannot drift from the click.
  // Documented exception to "every row reads its cost gate": it replaces canSpend.
  if (ownLandInSelected.length > 0) {
    const gate = {canAct, cp: input.cp, gw};
    const blocker = landBattleBlocker(G, viewer, space, phase, gate);
    const enabled = blocker === null;
    push({
      id: "landBattle", group: "move", enabled,
      reason: blocker === null ? undefined : landBattleBlockerText(blocker, locale),
      run: startBattle,
    });
  }
  // 12.16 / 28.1.2: the same-space battle (rebels or a trench marker) needs its own
  // row, since no map ring can express "attack here".
  {
    const same = sameSpaceBattle(G, viewer, space, phase, {canAct, cp: input.cp, gw});
    if (same.present && ownLandInSelected.length > 0) {
      push({
        id: "landBattle", uid: "landBattle@here",
        label: bi(locale, "Land battle in this space", "在本空间发动陆战"),
        group: "move", enabled: same.enabled,
        reason: same.blocker === null ? undefined : landBattleBlockerText(same.blocker, locale),
        run: () => moves.landBattle(space, space),
      });
    }
  }
  if (ownNavalInSelected.length > 0) {
    // Same shape as the land row: one shared gate decides enable and reason.
    const blocker = navalBattleBlocker(G, viewer, space, phase, {canAct, cp: input.cp, gw});
    push({
      id: "navalBattle", group: "move", enabled: blocker === null,
      reason: blocker === null ? undefined : navalBattleBlockerText(blocker, locale),
      run: startNavalBattle,
    });
  }
  // 15.2.2: joint naval — 1 CP to mark the fleet on its own space; a destination clears
  // the markers and moves the contingents together.
  if (!gw && phase === "wartime" && selectedUnit !== null && selected !== undefined
    && selected.naval && selected.owner === viewer) {
    if (selected.space === space) {
      const enabled = canSpend(ACTION_COSTS.jointNaval);
      push({
        id: "jointNaval", group: "move", enabled,
        reason: enabled ? undefined : spendReason(ACTION_COSTS.jointNaval),
        run: () => doAction(() => moves.jointNaval([selected.id])),
      });
    } else if (selected.space !== undefined && selected.space !== null
      && (G.war?.jointNavalMarkers ?? []).some((marker) =>
        marker.power !== viewer && marker.space === selected.space)) {
      const enabled = canSpend(ACTION_COSTS.jointNaval);
      push({
        id: "jointNaval", group: "move", enabled,
        reason: enabled ? undefined : spendReason(ACTION_COSTS.jointNaval),
        run: () => doAction(() => moves.jointNaval([selected.id], space)),
      });
    }
  }

  // -------------------------------------------------------------- great war
  if (gw) {
    const draft = gwAllowed("draft");
    // 27.5.2: the space and counter pool decide a draft too, so the row asks
    // `gwDraftProblem` and names the condition that failed.
    const draftProblem = gwDraftProblem(G, viewer, space);
    // `canGwDraft` folds this in, but the engine check stays beside the reason: a caller
    // that forgets the model must still not offer a draft the move refuses.
    const draftEnabled = canGwDraft && draftProblem === null;
    push({
      id: "gwDraft", group: "greatWar", cost: draft.ok ? draft.cost : ACTION_COSTS.gwDraft,
      label: viewer === "UK" && isCwArmySpace(space) ? bi(locale, "Draft Commonwealth army", "征召自治领军") : undefined,
      extra: bi(locale, "1 manpower", "1 人力"),
      enabled: draftEnabled,
      reason: draftEnabled ? undefined
        : !draft.ok ? gwRefusal(draft)
          : draftProblem !== null ? engineReasonText(locale, draftProblem.message)
            : bi(locale, "No manpower or this space cannot draft.", "人力不足或此空间不能征召。"),
      run: () => doAction(() => moves.gwDraft(space)),
    });
    const deploy = gwAllowed("deploy");
    push({
      // 33.1 Superior Staff Work funds GE's first GW deploy: charge no CP the engine skips.
      id: "gwDeploy", group: "greatWar", cost: deploy.ok ? deploy.cost : ACTION_COSTS.gwDeploy,
      hint: deployReserveHint(G, viewer, space, deployReserveLimit(G, viewer), locale),
      enabled: canGwDeployHere,
      reason: canGwDeployHere ? undefined
        : !deploy.ok ? gwRefusal(deploy)
          : bi(locale, "Needs reserve armies, room for them, and a friendly home or key without a trench.", "需要预备军、堆叠空间，以及无战壕的友方核心区或关键区。"),
      run: () => doAction(() => moves.gwDeploy(space)),
    });
    if (selected !== undefined && !selected.naval && isArmyKind(selected.kind)) {
      const elite = gwAllowed("eliteCorps");
      push({
        id: "gwElite", group: "greatWar", enabled: elite.ok,
        reason: elite.ok ? undefined : gwRefusal(elite),
        run: () => doAction(() => moves.gwEliteCorps(selected.id)),
      });
    }
  }

  void selectedIsOther;
  void input.canActionCard;

  applyPhaseGate(G, rows, locale);

  return rows;
};

/**
 * 15.2 / 27.5: one phase gate over a whole list, so a forbidden row shows disabled
 * with the printed reason rather than being refused on click. Shared by the space
 * list and the off-map rows so both answer the same way.
 */
const applyPhaseGate = (
  G: ImperialElegyState,
  rows: SpaceAction[],
  locale: "en" | "zh_CN",
): void => {
  for (const row of rows) {
    const family = ACTION_PHASE_FAMILY[row.id];
    if (family === undefined) continue;
    const problem = phaseActionProblem(G, family);
    if (problem === null) continue;
    const [en, zh] = PHASE_ACTION_TEXT[problem];
    row.enabled = false;
    row.reason = bi(locale, en, zh);
  }
};

/** The inputs the off-map rows read: no space, no selection, no battle rings. */
export interface SpacelessActionsInput {
  G: ImperialElegyState;
  viewer: Power;
  phase: string;
  /** This impulse's wallet (`cpBudget`). */
  cp: number;
  canAct: boolean;
  me: ImperialElegyState["powers"][Power];
  moves: Record<string, (...args: any[]) => void>;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  /** 22.5's Polish reserve: `null` when Poland is not the viewer's to build for. */
  polishReserveDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  describeRow: (row: {id: string; label: string; reason?: string}) => {label: string; reason?: string};
  locale: "en" | "zh_CN";
}

/**
 * 12.2 / 22.5: the two recruits that need no space. A reserve army sits in its
 * off-map holding box, so `moves.recruit` ignores the space for it; printing the
 * row inside a space's list made the same button appear in every space and hid it
 * behind a map click. The gates here mirror that branch of `recruit` (limits,
 * room, a counter, and — 12.2 — a reduced counter to flip before a new one).
 */
export const spacelessActionRows = (input: SpacelessActionsInput): SpaceAction[] => {
  const {G, viewer, cp, canAct, me, moves, doAction, polishReserveDecision, describeRow, locale} = input;
  const rows: SpaceAction[] = [];
  const canSpend = (cost: number): boolean => canAct && cp >= cost;
  const spendReason = (cost: number): string => !canAct ? REASON.notYourTurn(locale) : REASON.cp(locale, cost);
  const push = (row: Omit<SpaceAction, "label" | "cost"> & {cost?: number; label?: string}): void => {
    const cost = row.cost ?? ACTION_COSTS[row.id];
    const label = row.label ?? actionCostLabel(row.id, locale);
    rows.push({
      ...row,
      cost,
      label,
      run: () => doAction(() => row.run(), describeRow({id: row.uid ?? row.id, label, reason: row.reason})),
    });
  };

  // --- 12.2 / 33.5: a reserve army step, in the box the printed formula caps.
  {
    // The A16/A83 "no new armies this impulse" and 33.2 Professional Army gates
    // live in `canRecruitIn`; only its at-cap refusal is overridden below, because
    // 12.2 still flips a reduced counter at the cap.
    const decision = canRecruitIn(G, viewer, null, "reserveArmy");
    const reduced = me.reserves
      .map((id) => G.units[id])
      .find((unit) => unit !== undefined && unit.kind === "reserveArmy" && unit.steps < 2);
    const allowedByGates = decision.allowed || (reduced !== undefined
      && decision.reasons.every((reason) => /^Reserve limit \d+ reached$/.test(reason)));
    const counter = hasCounterFor(G, viewer, "reserveArmy");
    // A093's 4 CP is a build grant (`moves.recruit` pays with `freeBuildCp` first).
    const gift = freeGrantCp(G, viewer, "freeBuildCp");
    const affordable = canAct && cp + gift >= ACTION_COSTS.recruitReserve;
    const enabled = allowedByGates && (reduced !== undefined || counter) && affordable;
    push({
      id: "recruitReserve", group: "recruit", enabled,
      hint: recruitReserveHint(G, viewer, locale),
      reason: enabled ? undefined
        : !allowedByGates ? recruitReasonText(locale, decision.reasons.join(" · "))
          : !counter ? bi(locale, "No reserve army counter is left.", "已无预备军棋子。")
            : spendReason(ACTION_COSTS.recruitReserve),
      run: () => doAction(() => moves.recruit(null, "reserveArmy", 1)),
    });
  }

  // --- 22.5: the Polish reserve army, also built into a holding box.
  if (polishReserveDecision !== null) {
    const cost = polishReserveDecision.cost;
    const enabled = polishReserveDecision.allowed === true && canSpend(cost);
    push({
      id: "polishReserve", group: "recruit", cost, enabled,
      reason: enabled ? undefined : polishReserveDecision.allowed ? spendReason(cost) : recruitReasonText(locale, polishReserveDecision.reasons.join(" · ")),
      run: () => doAction(() => moves.polishRecruit("reserveArmy", null, 2)),
    });
  }

  applyPhaseGate(G, rows, locale);
  return rows;
};

/** The inputs one reduced army's refill button reads. */
export interface ArmyRefillInput {
  G: ImperialElegyState;
  viewer: Power;
  space: SpaceId;
  unit: import("../types").Unit;
  phase: string;
  /** This impulse's wallet (`cpBudget`). */
  cp: number;
  canAct: boolean;
  moves: Record<string, (...args: any[]) => void>;
  locale: "en" | "zh_CN";
}

/** One reduced army's refill button: the row's data, with `run` left for the picker's `doAction`. */
export interface ArmyRefill {
  label: string;
  cost: number;
  enabled: boolean;
  reason?: string;
  /** The engine call, unwrapped so the caller makes the one `doAction` (never twice). */
  run: () => void;
}

/**
 * 12.2: flip *this* reduced army back to full strength, 1 CP — the picker's shortcut
 * beside a reduced own army's button. It reads the same gates as the space's
 * `recruitArmy` row (`canRecruitIn`, the phase family, the wallet) and passes the
 * army's own nationality family, so the move flips the counter the player chose
 * instead of the first reduced one in the space. `null` when the button should not
 * be offered at all: action phase only (the GW keeps its 27.5.1 `refit` row),
 * own standing armies only, and only reduced counters standing here.
 */
export const armyRefillAction = (input: ArmyRefillInput): ArmyRefill | null => {
  const {G, viewer, space, unit, phase, cp, canAct, moves, locale} = input;
  if (phase !== "action") return null;
  if (unit.kind !== "army" || unit.owner !== viewer || unit.steps >= 2) return null;
  if (unit.space !== space) return null;
  const cost = ACTION_COSTS.recruitArmy;
  const family = {
    cw: unit.flags?.cw === true,
    indian: unit.flags?.indian === true,
    ...(viewer === "OT" ? {ottoman: unit.flags?.arab === true ? "arab" as const : "turkish" as const} : {}),
  };
  const decision = canRecruitIn(G, viewer, space, "army", family);
  const problem = phaseActionProblem(G, "recruit");
  const [problemEn, problemZh] = problem === null ? ["", ""] : PHASE_ACTION_TEXT[problem];
  const affordable = unit.flags?.indian === true
    ? Number(G.powers[viewer].flags.freeIndianCp ?? 0) + cp >= cost
    : cp >= cost;
  const enabled = canAct && decision.allowed && problem === null && affordable;
  const reason = enabled
    ? undefined
    : !canAct ? REASON.notYourTurn(locale)
      : problem !== null ? bi(locale, problemEn, problemZh)
        : !decision.allowed ? engineReasonText(locale, decision.reasons.join(" · "))
          : REASON.cp(locale, cost);
  return {
    label: bi(locale, `Refill · ${cost} CP`, `补满 · ${cost} CP`),
    cost,
    enabled,
    reason,
    run: () => moves.recruit(space, "army", 1, {...family, unitId: unit.id}),
  };
};
