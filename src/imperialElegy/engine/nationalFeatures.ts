/**
 * National characteristics, as live state for the board.
 *
 * The printed displays and `POWER_DEFS[p].characteristics` hold the *rules* text.
 * This module answers the other question a player asks of them: "which of my
 * power's special rules are doing something for me right now?"  Every number here
 * is read from the same engine helpers the moves and the settlement use —
 * `cardDrawModifier`, `recruitmentLimits`, `pacificationCost`, `governmentBenefits`,
 * `industryRoll`, `superiorStaffWorkFreeDeploy`, `rapidDeploymentGrant`, `tsrrRail`,
 * `culturalSymbolLoss`, `dualMonarchy`, `auDualMonarchyFormed`, `eliteCorpsCap`,
 * `PASS_FORBIDDING_CARDS`, `germanConfederationCandidates` — so a feature cell can
 * never disagree with the rules.
 *
 * Presentation only: nothing in this file mutates the game or decides a move.
 */
import type {ImperialElegyState, Power, PowerState} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {
  AU_NATIONALITIES,
  GE_UNIFICATION_GOAL,
  PASS_FORBIDDING_CARDS,
  auCitizenshipBlocked,
  auDualMonarchyFormed,
  cardDrawModifier,
  culturalSymbolLoss,
  dualMonarchy,
  eliteCorpsCap,
  germanConfederationCandidates,
  governmentBenefits,
  industryRoll,
  pacificationCost,
  rapidDeploymentGrant,
  recruitmentLimits,
  superiorStaffWorkFreeDeploy,
  superiorStaffWorkGwFreeDeploy,
  tsrrImpulseKey,
} from "./characteristics";
import {cardsToDraw} from "./rules";
import {reserveAllowance} from "./economy";
import {isMetternichTurn, scenarioFirstTurn} from "./scenario";

// ---- Types ----------------------------------------------------------------

/**
 * How a characteristic stands right now:
 *   active    the rule is doing something for this seat
 *   available the rule could apply but does not yet (a threshold is unmet)
 *   spent     the rule was used, expired or has been superseded
 *   blocked   the rule is actively withheld by the current situation
 *   info      a fact of the seat with no on/off state (two manpower pools, allies)
 */
export type NationalFeatureState = "active" | "available" | "spent" | "blocked" | "info";

export interface NationalFeatureProgress {
  current: number;
  max: number;
  /** The number that triggers the rule; defaults to `max`. */
  threshold?: number;
}

/**
 * The model is language-free: every printed string is an `{en, zh}` pair and the
 * caller asks for one. The board asks for the reader's language and a test asks
 * for both, so a cell can never ship in one language only.
 */
export interface LocalizedText {
  en: string;
  zh: string;
}

export interface NationalFeature {
  /** Stable id, e.g. `"tsrr"`; used for test ids, never translated. */
  id: string;
  /** The cell's caption. */
  label: LocalizedText;
  state: NationalFeatureState;
  /** The big figure the cell leads with. */
  value: LocalizedText;
  /** Where the value comes from and what it unlocks, in one line. */
  detail: LocalizedText;
  /** The threshold a progress feature is measured against. */
  threshold?: LocalizedText;
  /** What happens when the threshold is met, or what the active rule grants. */
  reward?: LocalizedText;
  progress?: NationalFeatureProgress;
}

export interface NationalFeatures {
  power: Power;
  /** Every live characteristic, in the printed display's order. */
  all: NationalFeature[];
  /** The cells the panel leads with; today that is the whole printed set. */
  featured: NationalFeature[];
}

// ---- Shared literals ------------------------------------------------------

/** The German unification goal the printed 33.1 Blood and Iron! searches for. */
const GE_UNIFICATION_ID = GE_UNIFICATION_GOAL;

/** 33.2 British Banking: the hand size that may pass, and the cards saved. */
const UK_PASS_LIMIT = 2;
const UK_SAVE_LIMIT = 2;

/** 33.3 Cultural Symbol: the City of Light points that print +1 card, and the cap. */
const CITY_OF_LIGHT_THRESHOLD = 4;
const CITY_OF_LIGHT_MAX = 6;

/** 33.6 Jihad: markers granted at the outbreak of the Great War. */
const JIHAD_MARKERS_AT_GW = 3;

/** 33.4.1 A New Way Forward: the nationalities that must hold full citizenship. */
const AU_CITIZENSHIP_TARGET = 4;

/** 33.3 Napoleon's Legacy: the declaration discount a revealed goal gives. */
const NAPOLEONS_LEGACY_GOAL = "NG-24";

/** 33.5 The Second Rome: the VP controlling Istanbul is worth. */
const SECOND_ROME_VP = 2;

// ---- Helpers ---------------------------------------------------------------

/** A printed string in both languages. */
const L = (en: string, zh: string): LocalizedText => ({en, zh});

/** `progress` for a counter with a printed ceiling. */
const toward = (current: number, max: number, threshold = max): NationalFeatureProgress => ({current, max, threshold});

/** A rule with no live state worth colouring: it is always in force. */
const standing = (id: string, label: [string, string], value: [string, string], detail: [string, string]): NationalFeature =>
  ({id, label: L(...label), state: "active", value: L(...value), detail: L(...detail)});

// ---- Germany ---------------------------------------------------------------

const germanFeatures = (G: ImperialElegyState, p: PowerState): NationalFeature[] => {
  const unified = p.unified === true;
  const pacification = pacificationCost(G, "GE");
  const pendingDeploy = superiorStaffWorkFreeDeploy(G, "GE") || superiorStaffWorkGwFreeDeploy(G);
  const deployUsed = p.flags.superiorStaffWorkUsed === true || p.flags.superiorStaffWorkGwUsed === true;
  const goalHeld = p.goals.includes(GE_UNIFICATION_ID);
  const confederation = germanConfederationCandidates(G);
  const pacificationBlocked = pacification.sources.includes("continentalFocus");
  return [
    {
      id: "unification",
      label: L("Unification", "统一状态"),
      state: unified ? "active" : "available",
      value: L(unified ? "Unified" : "Not unified", unified ? "已统一" : "未统一"),
      detail: L(
        unified ? "Imperial Germany has been founded" : "Not unified: the naval cap and pacification cost are still held by Continental Focus",
        unified ? "德意志帝国已成立" : "未统一：海运上限与绥靖费用受大陆重心限制",
      ),
      threshold: L("Winning a war of unification", "赢得统一战争"),
      reward: L(
        unified ? "The one-time +1 manpower was settled in the end phase" : "After a war of unification, annex a German minor ally",
        unified ? "结束阶段一次性 +1 人力（已结算）" : "统一后可吞并一个德意志小国",
      ),
    },
    {
      id: "continentalFocus",
      label: L("Pacification cost", "绥靖费用"),
      state: pacificationBlocked ? "blocked" : "active",
      value: L(`${pacification.cost} CP`, `${pacification.cost} CP`),
      detail: L(
        pacificationBlocked ? "Continental Focus: pacification costs 2 CP until Germany unifies" : "Back to 1 CP once Germany unifies",
        pacificationBlocked ? "大陆重心：统一前绥靖花费 2 CP" : "统一后恢复为 1 CP",
      ),
      threshold: L("1 CP after unification", "统一后 1 CP"),
      reward: L(
        pacificationBlocked ? "One extra CP per pacification until unification" : "Restriction lifted",
        pacificationBlocked ? "统一前每回合多花 1 CP" : "已解除限制",
      ),
    },
    standing("bewegungskrieg", ["Bewegungskrieg", "运动战"], ["Wins ties", "平局先手"],
      ["When initiative is determined at the start of a war Germany wins every tie; during the GW Germany's alliance always goes first.",
        "开战决定先手时德国赢得所有平局；大战期间德国所在同盟永远先行动。"]),
    {
      id: "superiorStaffWork",
      label: L("Free deploy reserves", "免费部署预备军"),
      state: pendingDeploy ? "active" : deployUsed ? "spent" : "available",
      value: L(pendingDeploy ? "Available" : deployUsed ? "Used" : "Not triggered", pendingDeploy ? "可用" : deployUsed ? "已用" : "未触发"),
      detail: L(
        pendingDeploy
          ? "One free deploy reserves action this impulse"
          : deployUsed
            ? "This war's (or the GW's) free deploy has been used"
            : "Granted in Germany's first impulse of a war or the GW",
        pendingDeploy
          ? "本行动轮可免费执行一次部署预备军"
          : deployUsed
            ? "本场战争或大战的免费部署已使用"
            : "在战争或大战的德国首个行动轮触发",
      ),
      threshold: L("First impulse", "首个行动轮"),
      reward: L("One free deploy reserves action", "免费部署 1 次预备军"),
    },
    {
      id: "imperialGermany",
      label: L("Imperial Germany", "德意志帝国"),
      state: unified ? "spent" : "available",
      value: L(unified ? "+1 manpower" : "—", unified ? "+1 人力" : "—"),
      detail: L(
        unified ? "The one-time +1 manpower was settled in the end phase" : "On unification, gain +1 manpower in the end phase (once)",
        unified ? "统一时的一次性 +1 人力已在结束阶段结算" : "统一时在结束阶段获得 +1 人力（一次性）",
      ),
      threshold: L("Unification", "统一"),
      reward: L("+1 manpower (once)", "+1 人力（一次性）"),
    },
    standing("zollverein", ["Zollverein", "关税同盟"], ["Territorial keys", "领土关键区"],
      ["German unification spaces always count as territorial keys for Germany.",
        "德意志统一空间对德国永远视为领土关键区。"]),
    {
      id: "germanConfederation",
      label: L("German Confederation", "德意志邦联"),
      state: confederation.length > 0 ? "active" : goalHeld ? "available" : "spent",
      value: confederation.length > 0
        ? L(confederation.map((candidate) => candidate.minor).join(", "), confederation.map((candidate) => candidate.minor).join("、"))
        : L(goalHeld ? "Pending" : "No candidate", goalHeld ? "待吞并" : "无候选"),
      detail: L(
        confederation.length > 0
          ? "Annexable after a won war of unification"
          : goalHeld
            ? "The minor must be a German ally still holding its home space"
            : "Requires holding and playing the Unification goal",
        confederation.length > 0
          ? "赢得统一战争后仍可吞并其中之一"
          : goalHeld
            ? "可吞并的小国需为盟友并保有本土"
            : "需持有并打出统一战争目标",
      ),
      threshold: L("Won war of unification", "赢得统一战争"),
    },
  ];
};

// ---- United Kingdom --------------------------------------------------------

const britishFeatures = (G: ImperialElegyState, p: PowerState): NationalFeature[] => {
  const controlsIndia = G.spaces.india?.control === "UK";
  const indiaStable = controlsIndia && p.indiaStable !== false;
  const independent = p.indiaIndependent === true;
  const draw = cardDrawModifier(G, "UK");
  const limits = recruitmentLimits(G, "UK");
  const british = limits.british;
  const passCards = PASS_FORBIDDING_CARDS.filter((id) => p.hand.includes(id));
  const canPass = p.hand.length <= UK_PASS_LIMIT;
  const grant = rapidDeploymentGrant(G);
  const total = cardsToDraw(G, "UK");
  return [
    {
      id: "india",
      label: L("India: control and stability", "印度控制与稳定"),
      state: independent ? "spent" : !controlsIndia ? "blocked" : indiaStable ? "active" : "blocked",
      value: independent
        ? L("Independent", "独立")
        : controlsIndia
          ? L(indiaStable ? "Stable" : "Unstable", indiaStable ? "稳定" : "不稳定")
          : L("Not controlled", "未控制"),
      detail: L(
        independent
          ? "India is independent: the Crown Jewel and the card bonus are lost"
          : controlsIndia
            ? indiaStable
              ? "India stable: +1 card and no penalty on Indian armies"
              : "India unstable: one fewer card and −1 DRM on Indian armies in land battles"
            : "India not controlled: no Crown Jewel and no card bonus",
        independent
          ? "印度已独立，皇冠明珠与抽牌加成失效"
          : controlsIndia
            ? indiaStable
              ? "印度稳定：抽牌 +1，印度军团无惩罚"
              : "印度不稳定：抽牌少 1 张，印度军团陆战 −1 DRM"
            : "未控制印度：皇冠明珠不计，抽牌加成失效",
      ),
      threshold: L("Controlled and stable", "控制且稳定"),
      reward: L("+1 card per turn", "+1 张牌／回合"),
      progress: toward(controlsIndia && indiaStable ? 1 : 0, 1),
    },
    {
      id: "crownJewel",
      label: L("Crown Jewel", "皇冠明珠"),
      state: independent ? "spent" : controlsIndia ? "active" : "available",
      value: L(controlsIndia ? "+2 keys" : "0", controlsIndia ? "+2 关键区" : "0"),
      detail: L("Controlling India counts as controlling two colonial keys.",
        "控制印度视为控制两个殖民地关键区。"),
      threshold: L("Control India", "控制印度"),
      reward: L("Colonial keys +1 (counted as 2)", "殖民地关键区 +1（计为 2）"),
    },
    {
      id: "drawBonus",
      label: L("Card draw", "抽牌加成"),
      state: draw.delta > 0 ? "active" : "blocked",
      value: L(`${total} cards`, `${total} 张`),
      detail: L(
        draw.sources.map((source) => source.note).join("; ") || "No card-draw modifier",
        draw.sources.map((source) => source.note).join("；") || "无抽牌修正",
      ),
      threshold: L("Stable India", "印度稳定"),
      reward: draw.delta > 0
        ? L(`+${draw.delta} card per turn (in effect)`, `+${draw.delta} 张牌／回合（已生效）`)
        : L("+1 card once India is stable", "稳定印度后 +1 张牌"),
    },
    {
      id: "professionalArmy",
      label: L("Professional Army", "职业陆军限制"),
      state: british === null ? "info" : british.preGw ? "blocked" : "active",
      value: british === null
        ? L("—", "—")
        : british.preGw
          ? L("1st Army only", "第 1 军团")
          : L("No standing cap", "无现役上限"),
      detail: british === null
        ? L("No Professional Army restriction", "无职业陆军限制")
        : L(
          `${british.currentBritishArmies} British armies built; no reserve armies`,
          `现有英国军团 ${british.currentBritishArmies}，不能建造预备军`,
        ),
      threshold: L("GW outbreak", "大战爆发"),
      reward: british?.preGw
        ? L("Before the GW only the 1st British Army (+1 innate DRM)", "大战前只能建造第 1 军团（固有 +1 DRM）")
        : L("During the GW British armies are built by draft using British manpower", "大战期间英国军团消耗英国人力征召建造"),
    },
    {
      id: "colonialManpower",
      label: L("Colonial manpower", "殖民地人力"),
      state: british === null || british.cwArmyLimit <= 0 ? "blocked" : "active",
      value: L(`${p.secondaryManpower ?? 0}`, `${p.secondaryManpower ?? 0}`),
      detail: british === null
        ? L("—", "—")
        : L(
          `Indian armies ${british.currentIndianArmies}, Commonwealth armies ${british.currentCwArmies}, ceiling ${british.cwArmyLimit}`,
          `印度军团 ${british.currentIndianArmies}，联邦军团 ${british.currentCwArmies}，合计上限 ${british.cwArmyLimit}`,
        ),
      progress: british === null
        ? undefined
        : toward(british.currentIndianArmies + british.currentCwArmies, Math.max(1, british.cwArmyLimit)),
      reward: L("Colonial manpower sets the Indian and Commonwealth army count", "殖民地人力决定印度与联邦军团数量"),
    },
    {
      id: "britishBanking",
      label: L("British Banking", "英国银行"),
      state: passCards.length > 0 ? "info" : canPass ? "active" : "available",
      value: L(`Pass at ≤ ${UK_PASS_LIMIT}`, `停牌 ≤ ${UK_PASS_LIMIT}`),
      detail: L(
        passCards.length > 0
          ? `Cards that forbid passing: ${passCards.join(", ")}`
          : canPass
            ? "Two cards in hand: the UK may pass"
            : "With more than two cards the UK may not pass",
        passCards.length > 0
          ? `持有锁定停牌的牌：${passCards.join("、")}`
          : canPass
            ? "手牌已至 2 张，可以停牌"
            : "手牌多于 2 张时不能停牌",
      ),
      threshold: L("Hand ≤ 2", "手牌 ≤ 2"),
      reward: L(`Keep ${UK_SAVE_LIMIT} cards for the next turn`, `可保留 ${UK_SAVE_LIMIT} 张牌到下一回合`),
    },
    {
      id: "rapidDeployment",
      label: L("Rapid Deployment", "快速部署"),
      state: grant === null ? "available" : grant.spent ? "spent" : "active",
      value: grant === null
        ? L("Not triggered", "未触发")
        : grant.spent
          ? L("Used", "已用")
          : L("Available", "可用"),
      detail: L("The UK gets one free naval movement action on entering a war.",
        "英国参战时获得一次免费海军移动行动。"),
      threshold: L("Entering a war", "参战"),
      reward: L("One free naval movement", "免费海军移动 1 次"),
    },
    {
      id: "reserveLimit",
      label: L("Reserve armies", "预备军上限"),
      state: "blocked",
      value: L("0", "0"),
      detail: L("Professional Army: the UK can never build reserve armies.",
        "职业陆军：英国永远不能建造预备军"),
      threshold: L("—", "无"),
      reward: L("No reserve armies", "不能建造预备军"),
    },
  ];
};

// ---- France ----------------------------------------------------------------

const frenchFeatures = (G: ImperialElegyState): NationalFeature[] => {
  const p = G.powers.FR;
  const government = p.government ?? null;
  const secondEmpire = government === "secondEmpire";
  const thirdRepublic = government === "thirdRepublic";
  const benefits = governmentBenefits(G, "FR");
  const draw = cardDrawModifier(G, "FR");
  const points = p.cityOfLight ?? 0;
  const cultural = culturalSymbolLoss(G);
  const legacyHeld = p.goals.includes(NAPOLEONS_LEGACY_GOAL);
  const legacyRevealed = G.revealedGoals?.includes(NAPOLEONS_LEGACY_GOAL) === true;
  return [
    {
      id: "government",
      label: L("Government", "政体"),
      state: thirdRepublic ? "active" : secondEmpire ? "info" : "available",
      value: thirdRepublic
        ? L("Third Republic", "第三共和国")
        : secondEmpire
          ? L("Second Empire", "第二帝国")
          : L("Undecided", "未确定"),
      detail: L(
        thirdRepublic
          ? "The Third Republic followed a lost war"
          : secondEmpire
            ? "A lost war (or stability 1) turns the Second Empire into the Third Republic"
            : "The government is not decided yet",
        thirdRepublic
          ? "输掉战争后转为第三共和国"
          : secondEmpire
            ? "输掉一场战争（或稳定降至 1）后转为第三共和国"
            : "尚未确定政体",
      ),
      threshold: L("A lost war or stability 1", "战败或稳定 1"),
      reward: L("Becomes the Third Republic", "转为第三共和国"),
    },
    {
      id: "warBudget",
      label: L("War budget", "战争预算"),
      state: secondEmpire ? "active" : "spent",
      value: L(`+${benefits.warBudgetBonus} CP`, `+${benefits.warBudgetBonus} CP`),
      detail: L(
        secondEmpire ? "The war budget (the GW's included) is automatically +1" : "The Second Empire bonus retired with the government",
        secondEmpire ? "计算战争预算（含大战）后自动 +1 CP" : "第二帝国加成已随政体失效",
      ),
    },
    {
      id: "allianceTrackCp",
      label: L("Alliance CP", "联盟 CP"),
      state: thirdRepublic ? "active" : "available",
      value: L(`+${benefits.allianceTrackCp} CP`, `+${benefits.allianceTrackCp} CP`),
      detail: L(
        thirdRepublic
          ? "2 free CP at the start of the alliance resolution step, every turn"
          : "Granted once France is the Third Republic",
        thirdRepublic
          ? "每回合联盟结算阶段开始时获得 2 点免费 CP"
          : "成为第三共和国后生效",
      ),
      threshold: L("Third Republic", "第三共和国"),
      reward: L("+2 free alliance-track CP per turn", "联盟轨道 +2 免费 CP／回合"),
    },
    {
      id: "cityOfLight",
      label: L("City of Light", "光之城"),
      state: points >= CITY_OF_LIGHT_THRESHOLD ? "active" : "available",
      value: L(`${points}/${CITY_OF_LIGHT_MAX}`, `${points}/${CITY_OF_LIGHT_MAX}`),
      detail: L(
        cultural.applies
          ? `Paris occupied: −1 this occupation (${cultural.points} → ${cultural.next})`
          : "Four points draw one extra card a turn",
        cultural.applies
          ? `巴黎被敌军占领：本占领期 −1（${cultural.points} → ${cultural.next}）`
          : "达到 4 点后每回合抽牌 +1",
      ),
      threshold: L(`${CITY_OF_LIGHT_THRESHOLD}`, `${CITY_OF_LIGHT_THRESHOLD}`),
      reward: draw.cityOfLight.delta > 0
        ? L("+1 card per turn (in effect)", "+1 张牌／回合（已生效）")
        : L("+1 card per turn", "+1 张牌／回合"),
      progress: toward(points, CITY_OF_LIGHT_MAX, CITY_OF_LIGHT_THRESHOLD),
    },
    {
      id: "draw",
      label: L("Card draw", "抽牌"),
      state: draw.delta > 0 ? "active" : "available",
      value: L(`${cardsToDraw(G, "FR")} cards`, `${cardsToDraw(G, "FR")} 张`),
      detail: L(
        draw.sources.map((source) => source.note).join("; ") || "No card-draw modifier",
        draw.sources.map((source) => source.note).join("；") || "无抽牌修正",
      ),
    },
    standing("zouaves", ["The Zouaves", "祖阿夫"], ["+1 pacification · +1 optional land battle", "绥靖 +1 · 陆战可选 +1"],
      ["An elite colonial EF: +1 pacification, and may commit its bonus for +1 in a land battle; rebuilt in Algeria for 1 CP, and free at the start of any Prep phase.",
        "祖阿夫：精英殖民远征军，绥靖 +1，可在陆战中自愿投入以获得 +1；可在阿尔及利亚花 1 CP 重建，并在任一准备阶段开始时免费重建。"]),
    {
      id: "napoleonsLegacy",
      label: L("Napoleon's Legacy", "拿破仑的遗产"),
      state: legacyRevealed ? "active" : legacyHeld ? "available" : "spent",
      value: legacyRevealed
        ? L("−2 loss", "−2 损失")
        : legacyHeld
          ? L("Revealable", "可明置")
          : L("Not held", "未持有"),
      detail: L(
        legacyRevealed
          ? "Revealed: a war of conquest costs 2 less stability at the declaration"
          : legacyHeld
            ? "Reveal it when declaring a war of conquest"
            : "France does not hold this National Goal",
        legacyRevealed
          ? "已明置：征服战争的宣战稳定损失 −2"
          : legacyHeld
            ? "发动征服战争的宣战时明置该目标"
            : "未持有该国家目标",
      ),
      threshold: L("A war of conquest", "征服战争宣战"),
      reward: L("−2 declaration stability loss", "宣战稳定损失 −2"),
    },
  ];
};

// ---- Austria-Hungary -------------------------------------------------------

const austrianFeatures = (G: ImperialElegyState, p: PowerState): NationalFeature[] => {
  const formed = auDualMonarchyFormed(G);
  const duel = dualMonarchy(G);
  const citizens = p.citizenship.length;
  const rights = p.rights.length;
  // 33.4.1: a citizen is no longer a minority nationality, so it adds no DRM.
  const minorityRights = p.rights.filter((nationality) => !p.citizenship.includes(nationality)).length;
  const blocked = auCitizenshipBlocked(G);
  return [
    {
      id: "dualMonarchy",
      label: L("Dual Monarchy", "二元君主国"),
      state: formed ? "active" : "available",
      value: L(formed ? "Formed" : "Not formed", formed ? "已成" : "未成"),
      detail: L(
        formed
          ? "Austria-Hungary was founded by the 1867 Compromise"
          : duel.shouldAddToHand
            ? "The turn-2 prep phase put The Dual Monarchy into the hand"
            : duel.played
              ? "The Dual Monarchy has been played"
              : "Play The Dual Monarchy on turn 1 to form it",
        formed
          ? "奥匈帝国于 1867 年妥协后成立"
          : duel.shouldAddToHand
            ? "第 2 回合准备阶段已将其加入手牌"
            : duel.played
              ? "已打出「二元君主国」"
              : "在第 1 回合打出「二元君主国」以成立",
      ),
      threshold: L("Play The Dual Monarchy", "打出「二元君主国」"),
      reward: L("+1 stability and citizenship for the Hungarians", "稳定 +1，匈牙利人获得公民权"),
    },
    {
      id: "citizenship",
      label: L("Full citizenship", "完整公民权"),
      state: blocked ? "blocked" : citizens >= AU_CITIZENSHIP_TARGET ? "active" : "available",
      value: L(`${citizens}/${AU_CITIZENSHIP_TARGET}`, `${citizens}/${AU_CITIZENSHIP_TARGET}`),
      detail: L(
        blocked
          ? "No rights or citizenship may be granted this turn"
          : "Four nationalities with full citizenship complete A New Way Forward",
        blocked ? "本回合无法授予公民权" : "4 个民族获得完整公民权可触发「新出路」",
      ),
      threshold: L(`${AU_CITIZENSHIP_TARGET}`, `${AU_CITIZENSHIP_TARGET}`),
      reward: L("+1 manpower (and a war of unification)", "+1 人力（并促成统一战争）"),
      progress: toward(citizens, AU_CITIZENSHIP_TARGET),
    },
    {
      id: "rights",
      label: L("Rights of the eight nationalities", "八民族权利"),
      state: rights >= AU_NATIONALITIES.length ? "active" : "available",
      value: L(`${rights}/${AU_NATIONALITIES.length}`, `${rights}/${AU_NATIONALITIES.length}`),
      detail: L(
        "Reforms (3 CP) grant rights; Expand Citizenship (3 CP) rolls 3+ for full citizenship",
        "改革（3 CP）授予权利；扩大公民权（3 CP）掷 3+ 授予完整公民权",
      ),
      threshold: L(`${AU_NATIONALITIES.length}`, `${AU_NATIONALITIES.length}`),
      reward: L("Raises the Unstable Situation roll", "提升动荡局势掷骰"),
      progress: toward(rights, AU_NATIONALITIES.length),
    },
    {
      id: "newWayForward",
      label: L("A New Way Forward", "新出路"),
      state: citizens >= AU_CITIZENSHIP_TARGET ? "active" : "available",
      value: L(`${p.manpower} manpower`, `${p.manpower} 人力`),
      detail: L(
        citizens >= AU_CITIZENSHIP_TARGET
          ? "Four nationalities hold citizenship: the manpower condition is met"
          : "Four nationalities need full citizenship and an owned space of that nationality",
        citizens >= AU_CITIZENSHIP_TARGET
          ? "4 个民族拥有公民权，额外人力条件满足"
          : "需 4 个民族拥有完整公民权并控制相应民族空间",
      ),
      threshold: L("4 nationalities", "4 个民族"),
      reward: L("+1 manpower", "+1 人力"),
      progress: toward(Math.min(citizens, AU_CITIZENSHIP_TARGET), AU_CITIZENSHIP_TARGET),
    },
    {
      id: "unstableSituation",
      label: L("Unstable Situation", "动荡局势"),
      state: "info",
      value: L(`+${minorityRights}`, `+${minorityRights}`),
      detail: L(
        "On a stability loss roll a die, +1 per nationality with rights; 6+ nothing, else discard a card or take a −1 card marker",
        "失去稳定时掷骰，每个拥有权利的民族 +1；6+ 无事，否则弃 1 张牌或获得 −1 抽牌标记。",
      ),
      threshold: L("6+", "6+"),
      progress: toward(minorityRights, 6),
    },
    {
      id: "continentalPower",
      label: L("Continental Power", "大陆强权"),
      state: "active",
      value: L(`${pacificationCost(G, "AU").cost} CP`, `${pacificationCost(G, "AU").cost} CP`),
      detail: L("Austro-Hungarian pacification actions cost 2 CP.", "奥匈的绥靖行动花费 2 CP。"),
    },
    {
      id: "metternich",
      label: L("Metternich's Legacy", "梅特涅的遗产"),
      // 33.4 is the printed turn 1, so a scenario whose first turn is later
      // (1870, 1880, the GW setups) never has the window at all.
      state: scenarioFirstTurn(G) !== 1 ? "blocked" : isMetternichTurn(G) ? "available" : "spent",
      value: L(
        scenarioFirstTurn(G) !== 1 ? "Not in this scenario" : isMetternichTurn(G) ? "Pending" : "Settled",
        scenarioFirstTurn(G) !== 1 ? "本剧本不触发" : isMetternichTurn(G) ? "待触发" : "已结算",
      ),
      detail: L(
        scenarioFirstTurn(G) !== 1
          ? "Only the campaign and the 1850 tutorial play the printed turn 1; this scenario opens later"
          : "At the end of the turn-1 diplomacy phase Austria gains alliances with two free minors",
        scenarioFirstTurn(G) !== 1
          ? "只有战役与 1850 教学从印刷的第 1 回合开始，本剧本开局更晚"
          : "第 1 回合外交阶段结束时获得两个不含对手外交标记的小国盟友。",
      ),
      threshold: L("Turn-1 diplomacy phase", "第 1 回合外交阶段"),
    },
  ];
};

// ---- Russia ----------------------------------------------------------------

const russianFeatures = (G: ImperialElegyState, p: PowerState): NationalFeature[] => {
  const tsrr = p.tsrr === true;
  const reserve = reserveAllowance(G, "RU");
  const railUsed = p.flags.tsrrRailImpulse === tsrrImpulseKey(G);
  const industry = industryRoll(G, "RU", 0);
  return [
    {
      id: "tsrr",
      label: L("Trans-Siberian Railroad", "西伯利亚铁路"),
      state: tsrr ? "active" : "available",
      value: L(tsrr ? "Complete" : "Not complete", tsrr ? "已建成" : "未建成"),
      detail: L(
        tsrr
          ? "+1 card per turn, +2 keys and one army may rail per impulse"
          : "Completing the project grants the bonuses",
        tsrr
          ? "每回合 +1 张牌、+2 关键区，并且每个行动轮可沿铁路移动 1 个军团"
          : "完成项目后获得加成",
      ),
      threshold: L("Complete the TSRR", "建成 TSRR"),
      reward: L("+1 card/turn · +2 keys · 1 rail move per impulse", "+1 张牌／回合 · +2 关键区 · 每行动轮 1 次铁路移动"),
    },
    {
      id: "tsrrRail",
      label: L("Rail move", "铁路移动"),
      state: !tsrr ? "blocked" : railUsed ? "spent" : "active",
      value: !tsrr ? L("—", "—") : railUsed ? L("Used", "已用") : L("Available", "可用"),
      detail: L(
        !tsrr
          ? "The railroad is not complete"
          : railUsed
            ? "The rail move was already used this impulse"
            : "One army may rail this impulse",
        !tsrr
          ? "铁路未建成"
          : railUsed
            ? "本行动轮的铁路移动已使用"
            : "本行动轮可沿铁路移动 1 个军团",
      ),
      threshold: L("A complete railroad", "铁路建成"),
    },
    {
      id: "scorchedEarth",
      label: L("Scorched Earth", "焦土政策"),
      state: !G.gw?.active ? "available" : p.scorchedEarth === true ? "active" : "spent",
      value: L(
        !G.gw?.active ? "Not triggered" : p.scorchedEarth === true ? "Available" : "Used",
        !G.gw?.active ? "未触发" : p.scorchedEarth === true ? "可用" : "已用",
      ),
      detail: L(
        !G.gw?.active
          ? "From the outbreak: the first key Russia loses does not lower stability"
          : p.scorchedEarth === true
            ? "Still cancels the first key loss during the Great War"
            : "Already cancelled one key loss",
        !G.gw?.active
          ? "大战爆发时生效：俄国失去的第一个关键区不降低稳定"
          : p.scorchedEarth === true
            ? "大战期间仍可抵消第一次关键区损失"
            : "已抵消一次关键区损失",
      ),
      threshold: L("GW outbreak", "大战爆发"),
      reward: L("The first key loss costs no stability (once)", "第一次关键区损失不降低稳定（一次）"),
    },
    {
      id: "reserveLimit",
      label: L("Reserve armies", "预备军上限"),
      state: "active",
      value: L(`${p.reserves.length}/${reserve}`, `${p.reserves.length}/${reserve}`),
      detail: L("Russian Steamroller: the lower of manpower or industry, +1",
        "俄国压路机：人力与工业中较低者 +1"),
      reward: L(`Ceiling ${Math.min(p.manpower, p.industry) + 1}`, `上限 ${Math.min(p.manpower, p.industry) + 1}`),
      progress: toward(p.reserves.length, Math.max(1, reserve)),
    },
    {
      id: "industry",
      label: L("Industrialization", "工业化"),
      state: industry.impossible ? "blocked" : "active",
      value: L(`Die ≥ ${Math.max(1, industry.rollNeeded)}`, `骰 ≥ ${Math.max(1, industry.rollNeeded)}`),
      detail: L(
        industry.impossible
          ? "CP and DRMs are not enough to industrialize right now"
          : `Agrarian: needs a 6 after DRMs, current DRM +${industry.drm}`,
        industry.impossible
          ? "当前 CP 与 DRM 不足，无法工业化"
          : `农业国：需要 6（含 DRM），当前 DRM +${industry.drm}`,
      ),
      threshold: L("A 6 after DRMs", "含 DRM 掷出 6"),
      reward: L("+1 industry on a successful industrialization", "成功 industrialized 时工业 +1"),
    },
    {
      id: "stabilityReward",
      label: L("Stability bonus", "稳定奖励"),
      state: p.stability === 5 ? "active" : p.stability >= 6 ? "spent" : "available",
      value: L(p.stability >= 5 ? "+1 card" : "—", p.stability >= 5 ? "+1 张牌" : "—"),
      detail: L(
        p.stability === 5
          ? "Tsarist Repression: +1 card at stability 5"
          : p.stability >= 6
            ? "The stability-6 card is already in the track"
            : "+1 card at stability 5 (not cumulative with stability 6)",
        p.stability === 5
          ? "沙皇镇压：稳定 5 时 +1 张牌"
          : p.stability >= 6
            ? "稳定 6 的 +1 张牌已计入稳定轨"
            : "稳定 5 时 +1 张牌（不与稳定 6 叠加）",
      ),
      threshold: L("Stability 5", "稳定 5"),
      reward: L("+1 card per turn", "+1 张牌／回合"),
    },
    {
      id: "secondRome",
      label: L("The Second Rome", "第二罗马"),
      state: G.spaces.istanbul?.control === "RU" || G.spaces.istanbul?.occupiedBy === "RU" ? "active" : "available",
      value: L(`${SECOND_ROME_VP} VP`, `${SECOND_ROME_VP} VP`),
      detail: L("Controlling Istanbul: +2 VP at the end of the game / GW start.",
        "控制伊斯坦布尔：游戏结束／大战开始时 +2 VP。"),
      threshold: L("Control Istanbul", "控制伊斯坦布尔"),
      reward: L("+2 VP", "+2 VP"),
    },
    standing("endlessSpace", ["Endless Space", "无尽空间"], ["50% support FP", "支援火力 50%"],
      ["Armies supporting into or out of a Russian home space contribute half FP.",
        "支援进入或离开俄国本土空间的军团只提供一半火力。"]),
  ];
};

// ---- Ottoman Empire --------------------------------------------------------

const ottomanFeatures = (G: ImperialElegyState, p: PowerState): NationalFeature[] => {
  const limits = recruitmentLimits(G, "OT");
  const arabCap = limits.ottoman?.arabKeySpaces.length ?? 6;
  const arabKeys = p.arabKeys ?? 0;
  const jihad = p.jihad ?? 0;
  const industry = industryRoll(G, "OT", 0);
  const elite = eliteCorpsCap(G, "OT");
  return [
    {
      id: "manpower",
      label: L("Turkish / Arab manpower", "土耳其／阿拉伯人力"),
      state: "info",
      value: L(`${p.manpower} / ${p.secondaryManpower ?? 0}`, `${p.manpower} / ${p.secondaryManpower ?? 0}`),
      detail: L(
        "Turkish armies come from keys without a minority nationality, Arab armies from Arab keys only; the pools are tracked apart",
        "土耳其军团建在无少数民族的关键区，阿拉伯军团只建在阿拉伯关键区；两套人力分开记录。",
      ),
      progress: {current: p.secondaryManpower ?? 0, max: Math.max(1, arabCap)},
    },
    {
      id: "arabKeys",
      label: L("Arab keys", "阿拉伯关键区"),
      state: arabKeys > 0 ? "active" : "available",
      value: L(`${arabKeys}`, `${arabKeys}`),
      detail: L(
        "Arab or Egyptian keys count only as Arab keys; Tunisia and Tripoli need a land LoC",
        "阿拉伯／埃及民族的关键区只计入阿拉伯关键区；突尼斯和的黎波里需沿陆路追溯交通线。",
      ),
      threshold: L(`${arabCap} spaces`, `${arabCap} 个区域`),
      reward: L("The source of Arab manpower", "阿拉伯人力的来源"),
      progress: toward(arabKeys, Math.max(1, arabCap)),
    },
    {
      id: "jihad",
      label: L("Jihad markers", "圣战标记"),
      state: !G.gw?.active ? "available" : jihad > 0 ? "active" : "spent",
      value: L(`${jihad}/${JIHAD_MARKERS_AT_GW}`, `${jihad}/${JIHAD_MARKERS_AT_GW}`),
      detail: L(
        !G.gw?.active
          ? "Three Jihad markers are granted when the Great War starts"
          : jihad > 0
            ? "Discard one in a qualifying battle to give the opponent −1"
            : "Every Jihad marker is spent",
        !G.gw?.active
          ? "大战开始时获得 3 个圣战标记"
          : jihad > 0
            ? "在符合条件的战斗中弃 1 个使对手 −1"
            : "圣战标记已全部消耗",
      ),
      threshold: L("GW outbreak", "大战爆发"),
      reward: L("−1 to the opponent in a qualifying land battle", "符合条件的陆战中弃 1 个使对手 −1"),
      progress: toward(jihad, JIHAD_MARKERS_AT_GW),
    },
    {
      id: "industry",
      label: L("Industrialization restriction", "工业化限制"),
      state: "blocked",
      value: L(`Die ≥ ${Math.max(1, industry.rollNeeded)}`, `骰 ≥ ${Math.max(1, industry.rollNeeded)}`),
      detail: L(
        "Europeanization: an Ottoman card may not industrialize and the roll needs a 6 after DRMs",
        "欧洲化：不能用本国牌进行工业化，且需要掷出 6（含 DRM）",
      ),
      threshold: L("A 6", "掷出 6"),
      reward: L("Cannot industrialize with an own card", "不能以本国牌工业化"),
    },
    {
      id: "eliteCorps",
      label: L("Elite corps ceiling", "精英远征军上限"),
      state: elite === 2 ? "active" : "blocked",
      value: L(`${elite ?? "—"}`, `${elite ?? "—"}`),
      detail: L(
        elite === 2 ? "Two elite corps may now be built" : "One elite corps only until the Young Turks",
        elite === 2 ? "已可建造 2 个精英远征军" : "青年土耳其党生效前只能建造 1 个精英远征军",
      ),
      threshold: L("Playing the Young Turks", "打出「青年土耳其党」"),
      reward: L("Elite corps ceiling of 2", "精英远征军上限 2"),
    },
    {
      id: "localAutonomy",
      label: L("Local Autonomy", "地方自治"),
      state: "active",
      value: L("Arab / Egyptian", "阿拉伯／埃及"),
      detail: L("Keys with an Arab or Egyptian nationality count only as Arab keys.",
        "拥有阿拉伯或埃及民族的关键区只计入阿拉伯关键区。"),
    },
    {
      id: "poorInfrastructure",
      label: L("Infrastructure", "基础设施"),
      state: "blocked",
      value: L("Stacking ≤ 2", "堆叠 ≤ 2"),
      detail: L("Every Ottoman home space, European ones included, has a stacking limit of 2.",
        "所有奥斯曼本土空间（包括欧洲部分）堆叠上限为 2。"),
      threshold: L("—", "无"),
    },
  ];
};

// ---- Public API ------------------------------------------------------------

const BUILDERS: Record<Power, (G: ImperialElegyState, p: PowerState) => NationalFeature[]> = {
  GE: germanFeatures,
  UK: britishFeatures,
  FR: frenchFeatures,
  AU: austrianFeatures,
  RU: russianFeatures,
  OT: ottomanFeatures,
};

/**
 * The live national characteristics of `power`, in both languages. Every feature is
 * computed from the engine's own helpers, so the panel's figures are the
 * settlement's figures.
 */
export const nationalFeaturesFor = (G: ImperialElegyState, power: Power): NationalFeatures => {
  const all = BUILDERS[power](G, G.powers[power]);
  return {power, all, featured: all};
};

/** The rules text the printed display prints, for the panel's expandable rule list. */
export const nationalRulesFor = (power: Power): {en: string; zh: string}[] => POWER_DEFS[power].characteristics;

export type NationalRules = ReturnType<typeof nationalRulesFor>;

/** One localized string for a reader's language. */
export const localeText = (text: LocalizedText, locale: "en" | "zh_CN"): string =>
  locale === "zh_CN" ? text.zh : text.en;
