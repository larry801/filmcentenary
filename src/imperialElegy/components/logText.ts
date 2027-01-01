import {LogEntry, POWERS} from "../types";
import {CARD_BY_ID} from "../engine/deck";
import {POWER_DEFS} from "../constant/powers";
import {SPACES, spaceLabel} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {SCENARIOS} from "../constant/scenarios";
import {GOALS_BY_ID} from "../constant/goals";
import {CARDS} from "../constant/cards.data";
import {ieStringsFor} from "./i18n";
import {cardDisplayName} from "./cardDisplay";
import type {PlayBlockReason} from "../engine/playability";
import {nationalityLabel} from "../engine/nationality";
import {minorPowerName, unitVariantLabel} from "./boardHelpers";
import {engineReasonText} from "./reasonText";

/**
 * Bilingual, key-driven rendering for the Imperial Elegy engine log: the single
 * display-time mapping from the engine's stable key + arguments to English or
 * Simplified Chinese, so the log is not locale-dependent state and player views
 * never leak raw JSON.
 */

export type LogLocale = "en" | "zh_CN";

/** The fields the formatter needs.  Full `LogEntry` values are assignable. */
export type LogTextEntry = Pick<LogEntry, "key" | "args" | "power">;

/**
 * A rendered log entry split so the board can draw a card as a control: the
 * formatter produces one sentence, each card name carried as a `card` segment
 * so the caller renders `text` as written and `card` as a chip opening the
 * inspector.  {@link logText} joins them back into plain text.
 */
export type LogSegment =
  | {kind: "text"; text: string}
  | {kind: "card"; id: string};

type Formatter = (entry: LogTextEntry, locale: LogLocale) => string;

const text = (locale: LogLocale, en: string, zh: string): string => (locale === "zh_CN" ? zh : en);

const str = (value: unknown): string => (value === undefined || value === null ? "" : String(value));

/**
 * An engine reason list as the log prints it: reasons are English joined with
 * " | ", so each part is translated through the shared `reasonText.ts` table the
 * action rows also use.
 */
const reasonList = (value: unknown, locale: LogLocale): string => engineReasonText(locale, str(value));

/** The AU special-action codes a rejection names, in both UI languages. */
const AU_ACTION_LABELS: Readonly<Record<string, {en: string; zh: string}>> = {
  reforms: {en: "reforms", zh: "改革"},
  expandCitizenship: {en: "citizenship", zh: "扩大公民权"},
  incorporate: {en: "incorporate", zh: "吞并"},
};

/** An AU action code as the log prints it; an unknown code prints as stored. */
const auActionLabel = (action: string, locale: LogLocale): string => {
  const entry = AU_ACTION_LABELS[action];
  if (entry === undefined) return action;
  return locale === "zh_CN" ? entry.zh : entry.en;
};

const num = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const goalLabel = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  const goal = GOALS_BY_ID[id];
  if (!goal) return id;
  return locale === "zh_CN" ? goal.titleZh : goal.title;
};

const signed = (value: number): string => (value >= 0 ? `+${value}` : String(value));

const bool = (value: unknown): boolean => value === true || value === "true";

const list = (value: unknown): string[] =>
  str(value).split(",").map((part) => part.trim()).filter((part) => part.length > 0);

const cardWord = (count: number): string => (count === 1 ? "card" : "cards");

const unitWord = (count: number): string => (count === 1 ? "unit" : "units");

const stepWord = (count: number): string => (count === 1 ? "step" : "steps");

const article = (word: string): string => (/^[aeiou]/i.test(word) ? "an" : "a");

const HIDDEN_CARD = "hidden";

/**
 * Sentinels around a card id inside a formatted sentence: wrapping the id (not
 * the name) keeps every template untouched while {@link logSegments} can hand
 * the id to the board for a CP chip.  The control codes cannot occur in an
 * engine argument, and {@link logText} strips them.
 */
const CARD_MARK_OPEN = "\u0001";
const CARD_MARK_CLOSE = "\u0002";

/** The printed title of a card, or the fallback wording for a blank/hidden id. */
const cardName = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  if (id === "") return text(locale, "an unknown card", "未知卡牌");
  if (id === HIDDEN_CARD) return text(locale, "a hidden card", "隐藏卡牌");
  const card = CARD_BY_ID[id];
  if (card === undefined) return id;
  return cardDisplayName(card, locale);
};

/**
 * A card as a sentence names it: the marked id for a real card (a chip in the
 * log), plain wording for a hidden or unknown card, which must never be a link.
 */
const cardLabel = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  if (id === "" || id === HIDDEN_CARD || CARD_BY_ID[id] === undefined) return cardName(id, locale);
  return `${CARD_MARK_OPEN}${id}${CARD_MARK_CLOSE}`;
};

/** One 29.2 colonial-war modifier source, in words (`ef:GE` → "EF (Germany)"). */
const colonialWarSourceLabel = (code: string, locale: LogLocale): string => {
  const [kind, owner = ""] = code.split(":");
  if (kind === "navalSupremacy") return text(locale, "naval supremacy", "海军霸权");
  const who = powerLabel(owner, locale);
  switch (kind) {
    case "eliteColonialEf": return text(locale, `elite colonial EF (${who})`, `精英殖民远征军（${who}）`);
    case "zouave": return text(locale, `Zouaves (${who})`, `祖阿夫（${who}）`);
    case "elite": return text(locale, `elite corps (${who})`, `精锐军团（${who}）`);
    case "ef": return text(locale, `EF (${who})`, `远征军（${who}）`);
    case "army": return text(locale, `army (${who})`, `军团（${who}）`);
    default: return code;
  }
};

const EXTRA_POWER_LABELS: Record<string, {en: string; zh: string}> = {
  IT: {en: "Italy", zh: "意大利"},
  US: {en: "United States", zh: "美国"},
  Japan: {en: "Japan", zh: "日本"},
};

const powerLabel = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  if (id === "") return text(locale, "an unknown power", "未知势力");
  const def = (POWER_DEFS as Record<string, {name: string; nameZh: string} | undefined>)[id];
  if (def !== undefined) return locale === "zh_CN" ? def.nameZh : def.name;
  const extra = EXTRA_POWER_LABELS[id];
  if (extra !== undefined) return locale === "zh_CN" ? extra.zh : extra.en;
  return locale === "zh_CN" ? minorPowerName(locale, id) : id;
};

export const industrializationText = (entry: LogTextEntry, locale: LogLocale) => {
  const {cp, roll, drm, target, success, before, after} = entry.args ?? {};
  const automatic = roll === null;
  const outcome = automatic ? text(locale, "Automatic success", "自动成功")
    : bool(success) ? text(locale, "Success", "成功") : text(locale, "Failure", "失败");
  const note = !bool(success) ? text(locale, "Next attempt succeeds automatically", "下次投入工业化牌时自动成功")
    : before === after ? text(locale, "Already at the limit", "已达上限") : "";
  const change = `${text(locale, "Industry", "工业")} ${before} → ${after}`;
  const modifier = `${num(drm) < 0 ? "−" : "+"} ${Math.abs(num(drm))} DRM`;
  const total = num(roll) + num(cp) + num(drm);
  const calculation = automatic ? text(locale, `${cp} CP · No roll`, `${cp} CP · 免掷骰`)
    : `${text(locale, "Die", "骰点")} ${roll} + ${cp} CP ${modifier} = ${total} ${bool(success) ? "≥" : "<"} ${target}`;
  return {power: powerLabel(entry.power, locale), card: cardName(entry.args?.card, locale), outcome, note, change, calculation};
};

const spaceName = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  if (id === "") return text(locale, "an unknown space", "未知地区");
  const space = SPACES[id];
  return space === undefined ? id : spaceLabel(id, locale);
};

const spaceList = (value: unknown, locale: LogLocale): string => {
  const ids = list(value);
  if (ids.length === 0) return text(locale, "none", "无");
  return ids.map((id) => spaceName(id, locale)).join(locale === "zh_CN" ? "、" : ", ");
};

const powerList = (value: unknown, locale: LogLocale): string => {
  const ids = list(value);
  if (ids.length === 0) return text(locale, "none", "无");
  return ids.map((id) => powerLabel(id, locale)).join(locale === "zh_CN" ? "、" : ", ");
};

const UNIT_KINDS: Record<string, {en: string; zh: string}> = {
  army: {en: "army", zh: "军团"},
  reserveArmy: {en: "reserve army", zh: "预备军"},
  eliteCorps: {en: "elite corps", zh: "精英军"},
  expeditionary: {en: "expeditionary force", zh: "远征军"},
  eliteColonialEf: {en: "elite colonial EF", zh: "殖民远征军"},
  zouave: {en: "zouave", zh: "祖阿夫"},
  minorArmy: {en: "minor army", zh: "小国军团"},
  rebelArmy: {en: "rebel army", zh: "叛军"},
  italianArmy: {en: "Italian army", zh: "意大利军团"},
  usArmy: {en: "US army", zh: "美军"},
  squadron: {en: "squadron", zh: "分舰队"},
  dreadnought: {en: "dreadnought", zh: "无畏舰"},
  // A displacement entry may carry only the domain (`"land" | "naval"`) when
  // the emitting path has no unit at hand; it must never print the raw code.
  land: {en: "land unit", zh: "陆军单位"},
  naval: {en: "naval unit", zh: "海军单位"},
};

const unitKind = (value: unknown, locale: LogLocale): string => {
  const kind = str(value);
  const entry = UNIT_KINDS[kind];
  if (entry === undefined) return kind === "" ? text(locale, "unit", "单位") : kind;
  return locale === "zh_CN" ? entry.zh : entry.en;
};

/**
 * The named counter an entry carries as `args.unit` ({owner, kind, flags}), in
 * the same words as its chip (`1st Army`, `Indian army`, `Turkish reserve
 * army`…).  Null for an older entry that recorded no snapshot, so callers keep
 * their generic wording.  The owner is printed only when it is not the actor.
 */
const counterName = (entry: LogTextEntry, locale: LogLocale): string | null => {
  const raw = entry.args?.unit;
  if (raw === null || typeof raw !== "object") return null;
  const snap = raw as {owner?: unknown; kind?: unknown; flags?: unknown};
  const owner = str(snap.owner);
  const kind = str(snap.kind);
  if (owner === "" || kind === "") return null;
  const flags = snap.flags !== null && typeof snap.flags === "object" && !Array.isArray(snap.flags)
    ? snap.flags as Record<string, boolean | string | number>
    : {};
  const base = unitVariantLabel({owner, kind, flags}, locale) ?? unitKind(kind, locale);
  return owner === str(entry.power) ? base : `${powerLabel(owner, locale)} ${base}`;
};

const DECADES: Record<string, {en: string; zh: string}> = {
  "1850s": {en: "1850s", zh: "1850 年代"},
  "1860s": {en: "1860s", zh: "1860 年代"},
  "1870s": {en: "1870s", zh: "1870 年代"},
  "1880s": {en: "1880s", zh: "1880 年代"},
  "1890s": {en: "1890s", zh: "1890 年代"},
  "1900s": {en: "1900s", zh: "1900 年代"},
  "1910s": {en: "1910s", zh: "1910 年代"},
};

const decadeLabel = (value: unknown, locale: LogLocale): string => {
  const decade = str(value);
  const entry = DECADES[decade];
  if (entry !== undefined) return locale === "zh_CN" ? entry.zh : entry.en;
  return decade;
};

const AIM_LABELS: Record<string, {en: string; zh: string}> = {
  conquest: {en: "conquest", zh: "征服"},
  liberation: {en: "liberation", zh: "解放"},
  unification: {en: "unification", zh: "统一"},
};

const aimLabel = (value: unknown, locale: LogLocale): string => {
  const aim = str(value);
  const entry = AIM_LABELS[aim];
  if (entry !== undefined) return locale === "zh_CN" ? entry.zh : entry.en;
  return aim;
};

const REGION_LABELS: Record<string, {en: string; zh: string}> = {
  africa: {en: "Africa", zh: "非洲"},
  asia: {en: "Asia", zh: "亚洲"},
};

const regionLabel = (value: unknown, locale: LogLocale): string => {
  const region = str(value);
  const entry = REGION_LABELS[region];
  if (entry !== undefined) return locale === "zh_CN" ? entry.zh : entry.en;
  return region;
};

const trackLabel = (value: unknown, locale: LogLocale): string => {
  const track = str(value);
  if (track === "neutral") return text(locale, "neutral", "中立");
  if (track === "te") return "TE";
  if (track === "ta") return "TA";
  return track;
};

const sideLabel = (value: unknown, locale: LogLocale): string => {
  const side = str(value);
  if (side === "te") return "TE";
  if (side === "ta") return "TA";
  if (side === "attacker") return text(locale, "attacker", "进攻方");
  if (side === "defender") return text(locale, "defender", "防守方");
  return side;
};

/** Alliance Track boxes (25.2/25.3) as printed. */
const allianceBoxLabel = (value: unknown, locale: LogLocale): string => {
  const box = str(value);
  if (box === "teAligned") return text(locale, "TE aligned", "协约国倾向框");
  if (box === "teCommitted") return text(locale, "TE committed", "协约国承诺框");
  if (box === "taAligned") return text(locale, "TA aligned", "同盟国倾向框");
  if (box === "taCommitted") return text(locale, "TA committed", "同盟国承诺框");
  return text(locale, "neutral", "中立框");
};

const REASON_LABELS: Record<string, {en: string; zh: string}> = {
  endOfTurn7: {en: "turn limit reached", zh: "达到回合上限"},
  elimination: {en: "elimination", zh: "消灭"},
  turnLimit: {en: "turn limit", zh: "回合上限"},
  "gwTurnLimit:neutralVp": {en: "Great War turn limit: neutral VP", zh: "大战回合上限：中立国 VP"},
  "gwTurnLimit:stability": {en: "Great War turn limit: stability", zh: "大战回合上限：稳定"},
  "greatWar:te": {en: "Great War: TE victory", zh: "大战：TE 胜利"},
  "greatWar:ta": {en: "Great War: TA victory", zh: "大战：TA 胜利"},
};

export const reasonLabel = (value: unknown, locale: LogLocale): string => {
  const reason = str(value);
  const entry = REASON_LABELS[reason];
  if (entry !== undefined) return locale === "zh_CN" ? entry.zh : entry.en;
  if (/^endOfTurn\d+$/.test(reason)) return text(locale, "Turn limit reached", "达到回合上限");
  if (reason === "tutorialNoVp") return text(locale, "Tutorial · no scoring", "教学局 · 不计分");
  if (reason.startsWith("autoVictory:")) {
    const power = reason.slice("autoVictory:".length);
    return text(locale, `auto-victory: ${powerLabel(power, locale)}`, `自动胜利：${powerLabel(power, locale)}`);
  }
  return reason === "" ? text(locale, "game end", "游戏结束") : reason;
};

/** Minors with no `MINOR_POWER_HOMES` row (no namesake space of their own). */
const EXTRA_MINOR_LABELS: Record<string, {en: string; zh: string}> = {
  Italy: {en: "Italy", zh: "意大利"},
  Poland: {en: "Poland", zh: "波兰"},
  "United States": {en: "United States", zh: "美国"},
  Japan: {en: "Japan", zh: "日本"},
};

const minorLabel = (value: unknown, locale: LogLocale): string => {
  const minor = str(value);
  if (minor === "") return text(locale, "a minor power", "一个中立方");
  // The German-unification realignment treats several minors as one group.
  if (minor === "German minors") return text(locale, "the German minors", "德意志诸小国");
  const home = MINOR_POWER_HOMES[minor];
  if (home !== undefined && SPACES[home] !== undefined) return spaceLabel(home, locale);
  const extra = EXTRA_MINOR_LABELS[minor];
  if (extra !== undefined) return locale === "zh_CN" ? extra.zh : extra.en;
  return minor;
};

/**
 * A war participant: a player power's name, else a non-player power's, so 32.4/
 * 30.2 lines naming "Belgium"/"Poland" do not print the raw English name.
 */
const nonPlayerLabel = (value: unknown, locale: LogLocale): string => {
  const id = str(value);
  if (id === "") return powerLabel(id, locale);
  if ((POWER_DEFS as Record<string, unknown>)[id] !== undefined) return powerLabel(id, locale);
  return minorLabel(id, locale);
};

/** 34.1/34.4.5 bot difficulty; the engine stores the lowercase level. */
const DIFFICULTY_LABELS: Record<string, {en: string; zh: string}> = {
  easy: {en: "easy", zh: "简单"},
  normal: {en: "normal", zh: "普通"},
  hard: {en: "hard", zh: "困难"},
};

const difficultyLabel = (value: unknown, locale: LogLocale): string => {
  const key = str(value).toLowerCase();
  const entry = DIFFICULTY_LABELS[key];
  if (entry === undefined) return str(value);
  return locale === "zh_CN" ? entry.zh : entry.en;
};

/** 19.x naval-path refusals: the engine stores these as reason codes. */
const NAVAL_REASON_LABELS: Record<string, {en: string; zh: string}> = {
  ok: {en: "the route is legal", zh: "路线合法"},
  unknownSpace: {en: "unknown space", zh: "未知空间"},
  notNavalSpace: {en: "that is not a naval space", zh: "该处不是海域"},
  enemyBox: {en: "the route crosses an enemy-controlled box", zh: "路线经过敌方控制的海域"},
  enemyPort: {en: "the route enters an enemy port", zh: "路线进入敌方港口"},
  usSouth: {en: "the route crosses the closed Southern waters", zh: "路线经过封闭的南方海域"},
  suezClosed: {en: "the Suez Canal is closed", zh: "苏伊士运河已关闭"},
  suezBlocked: {en: "the Suez Canal is blockaded", zh: "苏伊士运河被封锁"},
  dardanellesDenied: {en: "the Dardanelles passage was refused", zh: "达达尼尔海峡通行被拒"},
  dardanellesPermission: {en: "the Dardanelles passage needs permission", zh: "达达尼尔海峡需要通行许可"},
  denmarkDenied: {en: "the Danish straits passage was refused", zh: "丹麦海峡通行被拒"},
  denmarkPermission: {en: "the Danish straits passage needs permission", zh: "丹麦海峡需要通行许可"},
  disconnected: {en: "there is no connected route", zh: "没有连通的海路"},
  route: {en: "the route is not connected", zh: "路线不连通"},
};

const navalReasonLabel = (value: unknown, locale: LogLocale): string => {
  const key = str(value);
  const entry = NAVAL_REASON_LABELS[key];
  if (entry === undefined) return text(locale, "an illegal route", "路线不合法");
  return locale === "zh_CN" ? entry.zh : entry.en;
};

const VICTORY_KIND_LABELS: Record<string, {en: string; zh: string}> = {
  major: {en: "major", zh: "重大"},
  normal: {en: "normal", zh: "普通"},
  defensive: {en: "defensive", zh: "防御"},
  negotiated: {en: "negotiated", zh: "协商"},
  whitePeace: {en: "white-peace", zh: "白和"},
  allyKnockout: {en: "ally-knockout", zh: "盟国崩溃"},
};

const victoryKindLabel = (value: unknown, locale: LogLocale): string => {
  const kind = str(value);
  const entry = VICTORY_KIND_LABELS[kind];
  if (entry === undefined) return kind;
  return locale === "zh_CN" ? entry.zh : entry.en;
};

const TREATY_OPTION_LABELS: Record<string, {en: string; zh: string}> = {
  territorialCession: {en: "territorial cession", zh: "领土割让"},
  realignment: {en: "realignment", zh: "重新结盟"},
  warReparations: {en: "war reparations", zh: "战争赔款"},
  righteousDefense: {en: "righteous defense", zh: "正义防御"},
  colonialCession: {en: "colonial cession", zh: "殖民地割让"},
};

const treatyOptionLabel = (value: unknown, locale: LogLocale): string => {
  const option = str(value);
  const entry = TREATY_OPTION_LABELS[option];
  if (entry === undefined) return option;
  return locale === "zh_CN" ? entry.zh : entry.en;
};

/**
 * `settleLimitedWar` reports stable codes; decode the ones it can emit, and let
 * anything newer render as a readable token rather than an empty sentence.
 */
const settlementIssueLabel = (value: unknown, locale: LogLocale): string => {
  const issue = str(value);
  if (issue === "") return text(locale, "an unspecified issue", "未指明的问题");
  if (issue === "no-active-war") return text(locale, "no active war", "没有正在进行的战争");
  if (issue.startsWith("too-many-treaties:")) {
    const [chosenRaw, allowedRaw] = issue.slice("too-many-treaties:".length).split(">");
    const chosen = num(chosenRaw);
    const allowed = num(allowedRaw);
    return text(
      locale,
      `${chosen} treaty ${chosen === 1 ? "option" : "options"} chosen but only ${allowed} allowed`,
      `已选 ${chosen} 个条约选项，但只允许 ${allowed} 个`,
    );
  }
  if (issue.startsWith("treaty-not-applied:")) {
    const option = treatyOptionLabel(issue.slice("treaty-not-applied:".length), locale);
    return text(locale, `${option} was not applied`, `${option}未生效`);
  }
  return issue;
};

const victorLabel = (value: unknown, locale: LogLocale): string => {
  const victor = str(value);
  if (victor === "attacker") return text(locale, "attacker victory", "进攻方胜利");
  if (victor === "defender") return text(locale, "defender victory", "防守方胜利");
  if (victor === "whitePeace") return text(locale, "white peace", "白和");
  return victor;
};

/**
 * Prefix a body with the acting power: English needs a space, Chinese does not;
 * entries without a power read as standalone sentences.
 */
const withActor = (entry: LogTextEntry, locale: LogLocale, enBody: string, zhBody: string): string => {
  const name = entry.power === undefined ? "" : powerLabel(entry.power, locale);
  if (locale === "zh_CN") return `${name}${zhBody}`;
  return name === "" ? enBody : `${name} ${enBody}`;
};

const discardText = (reasonEn: string, reasonZh: string): Formatter => (entry, locale) => {
  const card = cardLabel(entry.args?.card, locale);
  return withActor(entry, locale, `discarded ${card}${reasonEn}.`, `弃置了 ${card}${reasonZh}。`);
};

/** Tabletop correction: the printed name of the figure being corrected. */
const TABLETOP_FIELDS: Record<string, {en: string; zh: string}> = {
  stability: {en: "stability", zh: "稳定"},
  industry: {en: "industry", zh: "工业"},
  vp: {en: "VP", zh: "VP"},
  alliance: {en: "alliance box", zh: "同盟轨"},
  mpitTe: {en: "MPIT TE", zh: "MPIT 协约"},
  mpitTa: {en: "MPIT TA", zh: "MPIT 同盟"},
  mpitNeutral: {en: "MPIT neutral", zh: "MPIT 中立"},
  control: {en: "control", zh: "控制"},
  occupiedBy: {en: "occupation", zh: "占领"},
  influence: {en: "influence", zh: "影响"},
  diplomacy: {en: "diplomacy", zh: "外交"},
  ally: {en: "alliance", zh: "联盟"},
  trenchLine: {en: "trench line", zh: "堑壕线"},
  strictNeutrality: {en: "strict neutrality", zh: "严格中立"},
  keyTypeOverride: {en: "key type", zh: "关键区类型"},
  homeOverride: {en: "home power", zh: "本土归属"},
  fort: {en: "fort", zh: "要塞"},
  pacification: {en: "pacification", zh: "绥靖"},
};

const TABLETOP_MARKERS: Record<string, {en: string; zh: string}> = {
  suezCanal: {en: "Suez Canal", zh: "苏伊士运河"},
  kielCanal: {en: "Kiel Canal", zh: "基尔运河"},
  machineGuns: {en: "machine guns", zh: "机枪"},
  hydraulicRecoil: {en: "hydraulic recoil", zh: "液压后座"},
  conferenceUsed: {en: "International Conference used", zh: "国际会议已用"},
  italyUnified: {en: "Italy unified", zh: "意大利统一"},
  italyIndependent: {en: "Italy independent", zh: "意大利独立"},
  otTwoElite: {en: "Ottoman second elite corps", zh: "奥斯曼第二精锐军"},
  dualMonarchy: {en: "Dual Monarchy", zh: "二元君主国"},
  dreadnoughts: {en: "dreadnoughts available", zh: "无畏舰可用"},
  suezBlockedBy: {en: "Suez blocked by", zh: "苏伊士封锁者"},
  usAlliance: {en: "US alliance chit", zh: "美国同盟标记"},
  italyAlliance: {en: "Italy alliance chit", zh: "意大利同盟标记"},
  goe: {en: "Graveyard of Empires", zh: "帝国坟场"},
  boers: {en: "Boers", zh: "布尔人"},
};

const TABLETOP_ALLIANCE_BOXES: Record<string, {en: string; zh: string}> = {
  neutral: {en: "neutral", zh: "中立"},
  teAligned: {en: "TE aligned", zh: "协约倾向"},
  teCommitted: {en: "TE committed", zh: "协约承诺"},
  taAligned: {en: "TA aligned", zh: "同盟倾向"},
  taCommitted: {en: "TA committed", zh: "同盟承诺"},
};

export const tabletopField = (value: unknown, locale: LogLocale): string => {
  const key = str(value);
  const entry = TABLETOP_FIELDS[key];
  if (entry !== undefined) return locale === "zh_CN" ? entry.zh : entry.en;
  const generic = BUTTON_LABELS[key];
  if (generic !== undefined) return locale === "zh_CN" ? generic.zh : generic.en;
  return key;
};

/** A correction's before/after value in words (numbers stay numbers). */
export const tabletopValue = (value: unknown, locale: LogLocale): string => {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? text(locale, "on", "开") : text(locale, "off", "关");
  if (typeof value === "number") return String(value);
  const id = String(value);
  const box = TABLETOP_ALLIANCE_BOXES[id];
  if (box !== undefined) return locale === "zh_CN" ? box.zh : box.en;
  if (id === "territorial") return text(locale, "territorial key", "领土关键区");
  if (id === "colonial") return text(locale, "colonial key", "殖民地关键区");
  const power = (POWER_DEFS as Record<string, {name?: string; nameZh?: string} | undefined>)[id];
  if (power !== undefined) return powerLabel(id, locale);
  const extra = EXTRA_POWER_LABELS[id];
  if (extra !== undefined) return locale === "zh_CN" ? extra.zh : extra.en;
  const space = SPACES[id];
  if (space !== undefined) return spaceLabel(id, locale);
  return locale === "zh_CN" ? minorPowerName(locale, id) : id;
};

/** How a tabletop correction names an operation in the log. */
const BUTTON_LABELS: Record<string, {en: string; zh: string}> = {
  space: {en: "position", zh: "位置"},
  add: {en: "placed", zh: "放置"},
  remove: {en: "removed", zh: "移除"},
  move: {en: "moved", zh: "移动"},
  steps: {en: "steps", zh: "步骤"},
  owner: {en: "owner", zh: "归属"},
};

/**
 * The defaults an "Automatic fallback" takes, in both UI languages.  The engine
 * records one `engineDefault` line wherever the printed rule offered a choice
 * the engine had to settle itself (README.md, settlement review), so the table can
 * see what the engine decided and why.
 */
const ENGINE_DEFAULT_NOTES: Readonly<Record<string, {en: string; zh: string}>> = {
  "outbreak-target": {en: "the opposing alliance had no members, so the engine rolled for the neutral target", zh: "对方阵营没有成员，引擎已掷骰选定中立目标"},
  "defender-shift": {en: "the defending power used the default alliance shift", zh: "防守方按默认顺序移动了同盟标记"},
  "crisis-neutrals": {en: "the drawn neutral powers were assigned sides randomly", zh: "被卷入的中立国由引擎随机分配了阵营"},
  "crisis-respondent": {en: "the printed respondent fallback was used", zh: "采用了印刷的应战国默认值"},
  "crisis-blame": {en: "no bordering nation was legal, so the first opposing player was blamed", zh: "没有合法的接壤国，改由反对阵营的首位玩家承担责任"},
  "crisis-italy": {en: "unified Italy was the only legal bordering power", zh: "统一意大利是唯一合法的接壤国"},
  "crisis-balkan": {en: "the first independent Balkan state was used after repeated rerolls", zh: "反复重掷后采用了首个独立的巴尔干国家"},
  "crisis-reroll": {en: "repeated conference rerolls were stopped and the Great War forced", zh: "多次会议重掷后改为强制爆发大战"},
  "crisis-fallback-row": {en: "the fallback Crisis Table row answered", zh: "危机表采用了兜底行"},
  "italy-drm": {en: "the Italy Flashpoint dominator's −2 DRM was applied automatically", zh: "意大利热点支配方的 −2 DRM 已自动应用"},
  "outbreak-goal": {en: "the highest printed-VP National Goal was kept", zh: "保留了印刷 VP 最高的国家目标"},
  "outbreak-boost": {en: "the track boosts were taken in engine order", zh: "轨道提升按引擎顺序选择"},
  "outbreak-alliance": {en: "the alliance order was taken in engine order", zh: "同盟顺序按引擎顺序确定"},
  "concession-affected": {en: "the affected armies were picked in space and id order", zh: "受影响的部队按空间与编号顺序选定"},
};

const FORMATTERS: Record<string, Formatter> = {
  settlementConfirmed: (entry, locale) => withActor(entry, locale, `confirmed rule ${entry.args?.rule}.`, `确认了规则 ${entry.args?.rule} 的结算。`),
  settlementAdjusted: (entry, locale) => {
    const args = entry.args ?? {};
    const change = `${tabletopValue(args.target, locale)} · ${tabletopField(args.field, locale)} ${tabletopValue(args.from, locale)} → ${tabletopValue(args.to, locale)}${args.reason ? ` (${args.reason})` : ""}`;
    return withActor(entry, locale, `adjusted rule ${args.rule} · ${change}`, `修正了规则 ${args.rule} · ${change}`);
  },
  // ------------------------------------------------------------------ setup / deck
  campaignStarted: (_entry, locale) =>
    text(locale, "Campaign begins in 1850 with six powers.", "战役开始：1850 年，六强并立。"),

  seatOrder: (entry, locale) => {
    const order = list(entry.args?.order);
    const powers = (order.length > 0 ? order : [...POWERS]).map((power) => powerLabel(power, locale));
    return text(locale, `Seat order: ${powers.join(", ")}.`, `席位顺序：${powers.join("、")}。`);
  },

  botSeatChanged: (entry, locale) => {
    const bot = bool(entry.args?.bot);
    return withActor(
      entry,
      locale,
      bot ? "handed its seat over to the bot." : "took its seat back from the bot.",
      bot ? "将席位交给机器人托管。" : "从机器人手中收回了席位。",
    );
  },

  tabletopAdjusted: (entry, locale) => {
    const args = entry.args ?? {};
    const scope = str(args.scope);
    const field = tabletopField(args.field, locale);
    const from = tabletopValue(args.from, locale);
    const to = tabletopValue(args.to, locale);
    const arrow = ` ${from} → ${to}`;
    if (scope === "power") {
      const power = powerLabel(args.power, locale);
      return withActor(
        entry,
        locale,
        `corrected ${power}: ${field}${arrow}.`,
        `修正了${power}：${field}${arrow}。`,
      );
    }
    if (scope === "space") {
      const space = spaceName(args.space, locale);
      return withActor(entry, locale, `corrected ${space}: ${field}${arrow}.`, `修正了${space}：${field}${arrow}。`);
    }
    if (scope === "fort") {
      const space = spaceName(args.space, locale);
      const owner = args.power === null || args.power === undefined ? null : powerLabel(args.power, locale);
      const level = (value: unknown): string => {
        const n = num(value);
        return n === 0 ? text(locale, "none", "无") : `${n}`;
      };
      return withActor(
        entry,
        locale,
        `corrected the fort at ${space}${owner === null ? "" : ` (${owner})`}: level ${level(args.from)} → ${level(args.to)}.`,
        `修正了${space}要塞${owner === null ? "" : `（${owner}）`}：等级 ${level(args.from)} → ${level(args.to)}。`,
      );
    }
    if (scope === "pacification") {
      const space = spaceName(args.space, locale);
      const marker = bool(args.marker);
      return withActor(
        entry,
        locale,
        `corrected pacification at ${space}: ${from} → ${to}${marker ? " (marker)" : " (no marker)"}.`,
        `修正了${space}绥靖：${from} → ${to}${marker ? "（有标记）" : "（无标记）"}。`,
      );
    }
    if (scope === "card") {
      const card = cardName(args.card, locale);
      return withActor(
        entry,
        locale,
        `corrected ${card}: ${from} → ${to}.`,
        `修正了${card}：${from} → ${to}。`,
      );
    }
    if (scope === "marker") {
      const key = str(args.marker);
      const label = TABLETOP_MARKERS[key];
      const marker = label === undefined ? key : locale === "zh_CN" ? label.zh : label.en;
      return withActor(
        entry,
        locale,
        `corrected the ${marker} marker: ${from} → ${to}.`,
        `修正了${marker}标记：${from} → ${to}。`,
      );
    }
    if (scope === "unit") {
      const kind = unitKind(args.kind, locale);
      const owner = powerLabel(args.owner, locale);
      const space = args.space === null || args.space === undefined
        ? text(locale, "the holding box", "待命区")
        : spaceName(args.space, locale);
      const action = str(args.action);
      if (action === "add") {
        const steps = num(args.steps);
        return withActor(
          entry,
          locale,
          `placed ${kind} (${owner}) at ${space} with ${steps} step${steps === 1 ? "" : "s"}.`,
          `在${space}放置了${kind}（${owner}），${steps} 步骤。`,
        );
      }
      if (action === "remove") {
        return withActor(entry, locale, `removed ${kind} (${owner}) from ${space}.`, `移除了${space}的${kind}（${owner}）。`);
      }
      if (action === "move") {
        return withActor(
          entry,
          locale,
          `moved ${kind} (${owner}): ${tabletopValue(args.from, locale)} → ${tabletopValue(args.to, locale)}.`,
          `移动了${kind}（${owner}）：${tabletopValue(args.from, locale)} → ${tabletopValue(args.to, locale)}。`,
        );
      }
      if (action === "steps") {
        return withActor(
          entry,
          locale,
          `corrected ${kind} (${owner}) at ${space}: ${from} → ${to} steps.`,
          `修正了${space}的${kind}（${owner}）：${from} → ${to} 步骤。`,
        );
      }
      return withActor(
        entry,
        locale,
        `corrected ${kind} at ${space}: owner ${from} → ${to}.`,
        `修正了${space}的${kind}归属：${from} → ${to}。`,
      );
    }
    return withActor(entry, locale, "recorded a tabletop correction.", "记录了一次桌游修正。");
  },

  deckPrepared: (entry, locale) => {
    const decade = decadeLabel(entry.args?.decade, locale);
    const entering = num(entry.args?.entering);
    const deck = num(entry.args?.deck);
    return text(
      locale,
      `Deck prepared for the ${decade}: ${entering} new ${cardWord(entering)}, ${deck} in deck.`,
      `为${decade}准备了牌堆：新增 ${entering} 张牌，牌堆共 ${deck} 张。`,
    );
  },

  deckReshuffled: (entry, locale) => {
    const deck = num(entry.args?.deck);
    return text(
      locale,
      `Discard pile reshuffled into the deck (${deck} ${cardWord(deck)}).`,
      `弃牌堆洗回牌堆（共 ${deck} 张牌）。`,
    );
  },

  cardsDrawn: (entry, locale) => {
    const count = num(entry.args?.count);
    return withActor(entry, locale, `drew ${count} ${cardWord(count)}.`, `抽了 ${count} 张牌。`);
  },

  cardRemoved: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    if (entry.power === undefined) {
      return text(locale, `${card} was removed from the game.`, `${card} 被移出游戏。`);
    }
    return withActor(entry, locale, `removed ${card} from the game.`, `将 ${card} 移出游戏。`);
  },

  bismarckRemoved: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return text(
      locale,
      `${card} was removed from the game at the end of the turn (Wilhelm II).`,
      `${card} 在回合结束时被移出游戏（威廉二世）。`,
    );
  },

  reminderCardPlaced: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const holder = powerLabel(entry.power, locale);
    return text(
      locale,
      `${card} was placed in front of ${holder} as a reminder.`,
      `${card} 已放在${holder}面前作为提醒。`,
    );
  },

  nationalRailroadEvent: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `played ${card} for its event; it has no effect unless committed to industrialization.`,
      `打出 ${card} 的事件；若不是投入工业化则没有效果。`,
    );
  },

  // `discardCard` uses a reason as the log key.  Each reason gets its own
  // readable sentence instead of falling through to the generic formatter.
  discard: discardText("", ""),
  endOfTurnDiscard: discardText(" at the end of the turn", "（回合结束时）"),
  gwOutbreakDiscard: discardText(" when the Great War broke out", "（大战爆发时）"),
  polishRevolt: discardText(" to the Polish Revolt", "（因波兰起义）"),
  nationalism: discardText(" to Nationalism", "（因民族主义）"),
  nationalistUprising: discardText(" to a nationalist uprising", "（因民族起义）"),
  economicPanic: discardText(" in the Economic Panic", "（因经济恐慌）"),
  worldsFair: discardText(" for the World's Fair", "（因世界博览会）"),
  revolution1905: discardText(" in the Revolution of 1905", "（因 1905 年革命）"),
  uprisingInIreland: discardText(" to Uprising in Ireland", "（因爱尔兰起义）"),
  eventDiscard: discardText(" to a card event", "（因卡牌事件）"),
  prepStabilityDiscard: discardText(" for +1 stability", "（换取 +1 稳定）"),
  prepIndiaStabilityDiscard: discardText(" to stabilise India (10.4)", "（稳定印度，10.4）"),
  // The Victoria bot (v2) discards Impulsive Ruler instead of paying its 2 CP.
  impulsiveRulerDiscard: discardText(" to settle Impulsive Ruler", "（以结算冲动的统治者）"),

  // A17/A18/A56: the victim chooses stability -1 or a random discard.
  stabilityOrCard: (entry, locale) => {
    const discarded = str(entry.args?.choice) === "discard";
    const forced = entry.args?.forced === true;
    return withActor(
      entry,
      locale,
      discarded
        ? "discarded a random card for the event."
        : `took a -1 stability loss for the event${forced ? " (no card to discard)" : ""}.`,
      discarded
        ? "为该事件随机弃置了 1 张牌。"
        : `为该事件承受 -1 稳定度${forced ? "（无牌可弃）" : ""}。`,
    );
  },

  stabilityOrCardBackfire: (entry, locale) => {
    const roll = num(entry.args?.roll);
    return withActor(
      entry,
      locale,
      `rolled ${roll} for the event backfire${roll === 1 ? " and suffers the same effect." : "."}`,
      `事件反噬掷出 ${roll}${roll === 1 ? "，承受同样的效果。" : "。"}`
    );
  },

  stabilityOrCardGain: (entry, locale) =>
    withActor(entry, locale, "gained 1 stability.", "获得 1 点稳定度。"),
  multiculturalEmpire: (entry, locale) =>
    withActor(entry, locale, "chose to decrease Austrian stability by 1.", "选择令奥地利稳定 -1。"),
  atAnyCostDiscard: discardText(" to play At Any Cost from the discard pile", "（以从弃牌堆打出不惜一切）"),

  // ------------------------------------------------------------------ action phase
  cardPlayed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const mode = str(entry.args?.mode);
    if (mode === "cp") {
      return withActor(entry, locale, `played ${card} for CP.`, `将 ${card} 作为 CP 打出。`);
    }
    if (mode === "event") {
      return withActor(entry, locale, `played ${card} as an event.`, `将 ${card} 作为事件打出。`);
    }
    return withActor(entry, locale, `played ${card}.`, `打出 ${card}。`);
  },

  /** 27.1/27.2: a Great War card, played from its own slot. */
  gwCardPlayed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    if (str(entry.args?.mode) === "event") {
      return withActor(entry, locale,
        `played ${card} as a Great War event.`,
        `将 ${card} 作为大战事件打出。`);
    }
    return withActor(entry, locale,
      `played ${card} for its Great War bonus action.`,
      `将 ${card} 作为大战奖励行动打出。`);
  },

  passed: (entry, locale) => withActor(entry, locale, "passed.", "停牌。"),

  // The Victoria bot (v2) declaration gates: a bot declares only with its home
  // card or a surprise war, and a human cannot use their final card on a bot.
  declareWarRefused: (entry, locale) => {
    const final = str(entry.args?.reason) === "victoria-human-final-card";
    return withActor(
      entry,
      locale,
      final
        ? "could not declare war: a Victoria bot may not be attacked with the last card in hand."
        : "could not declare war: the Victoria bot declares only with its home card or a surprise war.",
      final
        ? "无法宣战：不能用手里最后一张牌向维多利亚机器人宣战。"
        : "无法宣战：维多利亚机器人只能用本土牌或突然战争宣战。",
    );
  },

  warDeclared: (entry, locale) => {
    const target = powerLabel(entry.args?.target, locale);
    const aim = aimLabel(entry.args?.aim, locale);
    const objectives = spaceList(entry.args?.objectives, locale);
    return withActor(
      entry,
      locale,
      `declared war on ${target} (aim: ${aim}; objectives: ${objectives}).`,
      `向${target}宣战（战争目标：${aim}；目标空间：${objectives}）。`,
    );
  },

  combatCardPlayed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `played combat card ${card} at ${space}.`,
      `在${space}打出战斗牌 ${card}。`,
    );
  },

  battleRoll: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const from = spaceName(entry.args?.from, locale);
    const attack = num(entry.args?.attackerRoll);
    const defence = num(entry.args?.defenderRoll);
    const differential = num(entry.args?.differential);
    const attackerLosses = num(entry.args?.attackerLosses);
    const defenderLosses = num(entry.args?.defenderLosses);
    return withActor(
      entry,
      locale,
      `fought at ${to} (from ${from}): ${attack} vs ${defence}, differential ${differential}, losses ${attackerLosses}/${defenderLosses}.`,
      `在${to}（自 ${from}）交战：${attack} 对 ${defence}，差值 ${differential}，损失 ${attackerLosses}/${defenderLosses}。`,
    );
  },

  battleEnded: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const decisive = bool(entry.args?.decisive);
    if (str(entry.args?.winner) === "defender") {
      return withActor(
        entry,
        locale,
        `lost the battle at ${to}${decisive ? " (decisive)" : ""}.`,
        `在${to}战败${decisive ? "（决战）" : ""}。`,
      );
    }
    return withActor(
      entry,
      locale,
      `won the battle at ${to}${decisive ? " (decisive)" : ""}.`,
      `在${to}赢得战斗${decisive ? "（决战）" : ""}。`,
    );
  },

  decisiveFollowUpBattle: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(
      entry,
      locale,
      `used the decisive-victory bonus to attack from ${from} to ${to}.`,
      `利用决战奖励从${from}进攻${to}。`,
    );
  },

  decisiveFollowUpMove: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(
      entry,
      locale,
      `used the decisive-victory bonus to move one space from ${from} to ${to}.`,
      `利用决战奖励从${from}移动一格至${to}。`,
    );
  },

  decisiveFollowUpFailed: (entry, locale) => {
    const to = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `could not use the decisive-victory bonus at ${to}.`,
      `无法在${to}使用决战奖励。`,
    );
  },

  battleReroll: (entry, locale) => {
    const side = sideLabel(entry.args?.side, locale);
    const attack = num(entry.args?.attackerRoll);
    const defence = num(entry.args?.defenderRoll);
    const differential = num(entry.args?.differential);
    const attackerLosses = num(entry.args?.attackerLosses);
    const defenderLosses = num(entry.args?.defenderLosses);
    return withActor(
      entry,
      locale,
      `rerolled the ${side} die: ${attack} vs ${defence}, differential ${differential}, losses ${attackerLosses}/${defenderLosses}.`,
      `重掷${side}掷骰：${attack} 对 ${defence}，差值 ${differential}，损失 ${attackerLosses}/${defenderLosses}。`,
    );
  },

  acwRoll: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const drm = num(entry.args?.drm);
    const total = num(entry.args?.total);
    if (bool(entry.args?.independent)) {
      return text(locale, `American Civil War roll ${roll}${drm ? ` +${drm}` : ""} = ${total}: the CSA becomes independent.`, `美国内战掷骰 ${roll}${drm ? ` +${drm}` : ""} = ${total}：南方邦联独立。`);
    }
    return text(locale, `American Civil War roll ${roll}${drm ? ` +${drm}` : ""} = ${total}: the CSA stays in the Union.`, `美国内战掷骰 ${roll}${drm ? ` +${drm}` : ""} = ${total}：南方邦联未能独立。`);
  },

  csaAlly: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `gained a permanent alliance with the CSA and +1 colonial key (${space}).`, `获得与南方邦联的永久同盟及 +1 殖民关键区（${space}）。`);
  },

  acwTie: (entry, locale) => {
    const tied = powerList(entry.args?.tied, locale);
    const winner = powerLabel(entry.args?.winner, locale);
    const rounds = str(entry.args?.rounds);
    return text(
      locale,
      `American Civil War tie on counters in The South between ${tied}; tie roll ${rounds}: ${winner} wins the CSA alliance.`,
      `美国内战南方计数片平局：${tied} 掷骰决胜（${rounds}），${winner} 赢得南方邦联同盟。`,
    );
  },

  quagmire: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed the Quagmire effect in ${space}: -1 card marker and -2 pacification.`, `在${space}结算泥潭：-1 抽牌标记、绥靖 -2。`);
  },

  dreadnoughtBonus: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `gained a second dreadnought at ${space} (first card this turn).`, `在${space}额外获得 1 艘无畏舰（本回合首牌）。`);
  },

  uprisingIgnored: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `discarded ${card} to ignore Uprising in Ireland.`, `弃置${card}以忽略爱尔兰起义。`);
  },

  gwMinorJoined: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const roll = num(entry.args?.roll);
    return withActor(entry, locale, `rolled ${roll} and brought the minor power at ${space} into the Great War.`, `掷出 ${roll}，使${space}的小国加入大战。`);
  },

  gwMinorDeclined: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const roll = num(entry.args?.roll);
    return withActor(entry, locale, `rolled ${roll}; the minor power at ${space} did not join.`, `掷出 ${roll}，${space}的小国未参战。`);
  },

  economicPanicResolved: (entry, locale) =>
    withActor(entry, locale, "resolved Economic Panic for every player.", "为所有玩家结算了经济恐慌。"),

  worldsFairResolved: (entry, locale) => {
    const discarded = num(entry.args?.discarded);
    return withActor(entry, locale, `resolved World's Fair: ${discarded} player(s) discarded.`, `结算世界博览会：${discarded} 名玩家弃牌。`);
  },

  cityOfLightRoll: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const drm = num(entry.args?.drm);
    const total = num(entry.args?.total);
    const points = num(entry.args?.points);
    const modifierEn = drm > 0 ? ` -${drm} DRM = ${total}` : "";
    const modifierZh = drm > 0 ? `，-${drm} 修正后 ${total}` : "";
    if (bool(entry.args?.gained)) {
      return withActor(
        entry,
        locale,
        `rolled ${roll}${modifierEn} for The City of Light and gained a point (${points} points).`,
        `为“光之城”掷出 ${roll}${modifierZh}，获得 1 点（共 ${points} 点）。`,
      );
    }
    return withActor(
      entry,
      locale,
      `rolled ${roll}${modifierEn} for The City of Light and gained no point.`,
      `为“光之城”掷出 ${roll}${modifierZh}，未获得点数。`,
    );
  },

  polishRevoltRebels: (entry, locale) => {
    const spaces = spaceList(entry.args?.spaces, locale);
    return withActor(
      entry,
      locale,
      spaces ? `placed Polish rebels in ${spaces}.` : "placed no Polish rebels (no eligible space).",
      spaces ? `在${spaces}放置波兰叛军。` : "未放置波兰叛军（无合法空间）。",
    );
  },

  /** A026: the Qing army survived the turn, so it and the control marker go. */
  qingInterventionExpired: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `let the Qing army at ${space} survive the turn — the Qing army and their control marker were removed.`,
      `未能在回合结束前消灭${space}的清军 — 清军与其控制标记被移除。`,
    );
  },

  eliteBonusCommitted: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const side = sideLabel(entry.args?.side, locale);
    const drm = num(entry.args?.drm);
    return withActor(
      entry,
      locale,
      `committed an elite unit at ${to} for the ${side} (+${drm}).`,
      `在${to}为${side}投入精英单位（+${drm}）。`,
    );
  },

  eliteBonusDestroyed: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const kind = unitKind(entry.args?.kind, locale);
    return text(
      locale,
      `the ${kind} that used its bonus at ${to} was automatically eliminated.`,
      `在${to}使用加值的${kind}自动消灭。`,
    );
  },

  gwStrictNeutrality: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed a strict neutrality marker on ${space}.`, `在${space}放置严格中立标记。`);
  },

  hydraulicRecoilApplied: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const optional = bool(entry.args?.optional);
    if (!optional) {
      return withActor(
        entry,
        locale,
        `declined Hydraulic Recoil's optional loss at ${to}.`,
        `放弃了液压后坐在${to}的可选损失。`,
      );
    }
    return withActor(
      entry,
      locale,
      `applied Hydraulic Recoil at ${to}: both sides take +1 loss.`,
      `在${to}结算液压后坐：双方各 +1 损失。`,
    );
  },

  supportDenied: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const battle = spaceName(entry.args?.battle, locale);
    return withActor(
      entry,
      locale,
      `denied support from ${space} in the battle at ${battle}.`,
      `阻止了${space}对${battle}之战的支援。`,
    );
  },

  noLegalTarget: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `had no legal target for ${card}; the effect was skipped.`,
      `${card}没有合法目标，效果跳过。`,
    );
  },

  // ------------------------------------------------------------------ alliance / special effects
  allianceResolution: (entry, locale) => {
    const te = num(entry.args?.te);
    const ta = num(entry.args?.ta);
    const steps = num(entry.args?.steps);
    return withActor(
      entry,
      locale,
      `resolved alliance influence: TE ${te} vs TA ${ta}, ${steps} ${stepWord(steps)} shifted.`,
      `结算联盟影响：TE ${te} 对 TA ${ta}，移动 ${steps} 步。`,
    );
  },

  // Rule 8.2 / 14.2: the declaration-driven defender shift.
  allianceShifted: (entry, locale) => {
    const from = allianceBoxLabel(entry.args?.from, locale);
    const to = allianceBoxLabel(entry.args?.to, locale);
    const steps = num(entry.args?.steps);
    const flags: string[] = [];
    if (bool(entry.args?.statusQuo)) flags.push(locale === "zh_CN" ? "维持现状" : "Status Quo");
    if (bool(entry.args?.forced)) flags.push(locale === "zh_CN" ? "8.4 例外" : "8.4 exception");
    if (bool(entry.args?.chosen)) flags.push(locale === "zh_CN" ? "防御方选择" : "defender's choice");
    if (bool(entry.args?.fallback)) flags.push(locale === "zh_CN" ? "默认方向" : "default direction");
    if (bool(entry.args?.blocked)) flags.push(locale === "zh_CN" ? "8.4 上限" : "blocked by 8.4");
    if (entry.args?.aidMinor !== undefined) {
      const minor = powerLabel(entry.args?.aidMinor, locale);
      flags.push(locale === "zh_CN" ? `援助${minor}` : `aiding ${minor}`);
    }
    if (bool(entry.args?.random)) {
      flags.push(locale === "zh_CN" ? `意大利随机 ${num(entry.args?.roll)}` : `Italy random ${num(entry.args?.roll)}`);
    } else if (bool(entry.args?.italy)) {
      flags.push(locale === "zh_CN" ? "意大利宣战" : "Italy declaration shift");
    }
    const suffix = flags.length > 0 ? ` (${flags.join(", ")})` : "";
    return withActor(
      entry,
      locale,
      `shifted its alliance chit from ${from} to ${to} (${steps} ${stepWord(steps)})${suffix}.`,
      `将联盟标记从${from}移至${to}（${steps} 步）${suffix}。`,
    );
  },

  allianceShiftChoice: (entry, locale) => {
    const attacker = powerLabel(entry.args?.attacker, locale);
    const from = allianceBoxLabel(entry.args?.from, locale);
    return withActor(
      entry,
      locale,
      `was declared on by ${attacker} from the ${from} box and must choose the alliance box its chit shifts into (rule 8.2).`,
      `被${attacker}宣战（原位于${from}），须选择联盟标记移入的阵营框（规则 8.2）。`,
    );
  },

  woiIndependence: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const minor = minorLabel(entry.args?.minor, locale);
    const stability = num(entry.args?.stability);
    return withActor(
      entry,
      locale,
      `${space} gained independence as ${minor}${stability < 0 ? " (the old controller loses 1 stability)" : ""}.`,
      `${space}以${minor}的身份独立${stability < 0 ? "（原控制方稳定 -1）" : ""}。`,
    );
  },

  // ------------------------------------------------------------------ 20.1 / 20.5
  militarism: (entry, locale) => {
    const choice = str(entry.args?.choice);
    const space = entry.args?.space === undefined || entry.args?.space === null
      ? ""
      : spaceName(entry.args?.space, locale);
    if (choice === "army") {
      return withActor(
        entry,
        locale,
        `took a standing army step in ${space} for Militarism (20.1).`,
        `因军事主义（20.1）在${space}获得一个常备军团步。`,
      );
    }
    if (choice === "reserve") {
      return withActor(
        entry,
        locale,
        "took a reserve army step for Militarism (20.1).",
        "因军事主义（20.1）获得一个预备军步。",
      );
    }
    if (choice === "fort") {
      const level = num(entry.args?.level);
      return withActor(
        entry,
        locale,
        `protected the level ${level} fort in ${space} from degrading (20.1).`,
        `保护${space}的 ${level} 级堡垒免于降级（20.1）。`,
      );
    }
    return withActor(
      entry,
      locale,
      "had no Militarism benefit (20.1).",
      "没有获得军事主义收益（20.1）。",
    );
  },

  manpowerExcess: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `eliminated a standing army in ${space} to meet the new manpower limit (20.5).`,
      `为符合新的人力上限（20.5），消灭了${space}的一个常备军团。`,
    );
  },

  gwBonusVps: (entry, locale) => {
    const bonus = Number(entry.args?.bonus);
    const powers = powerList(entry.args?.powers, locale);
    const sentence = locale === "zh_CN"
      ? `大战在第 ${entry.args?.turn} 回合结束：${powers} 因胜利方加成获得 ${bonus} VP（2.2.2）。`
      : `the GW ended on turn ${entry.args?.turn}: ${powers} score the winning-alliance bonus of ${bonus} VP (2.2.2).`;
    return withActor(entry, locale, sentence, sentence);
  },

  russianAsiaReserveEliminated: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `lost the Asian-submap reserve privilege: the reserve army in ${space} is not on the Asia submap (A81) and is eliminated.`,
      `失去亚洲地图预备军特权：${space}的预备军不在亚洲地图上（征服中亚），被消灭。`,
    );
  },

  russianAsiaRetained: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `leaves one reserve army on the map through demobilization (A81), in ${space}.`,
      `战时复员阶段在${space}保留 1 个地图上的预备军（征服中亚）。`,
    );
  },

  extremeMilitarismRefund: (entry, locale) => {
    const count = num(entry.args?.count);
    const timesEn = count === 1 ? "one play" : `${count} plays`;
    const timesZh = `${count} 次`;
    return withActor(
      entry,
      locale,
      `regains ${count} VP: the Great War has broken out, so Extreme Militarism's ${timesEn} no longer cost anything (A110).`,
      `大战已爆发，收回 ${count} VP：极端军国主义的 ${timesZh}不再有代价（A110）。`,
    );
  },

  nonPlayerBuild: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const space = spaceName(entry.args?.space, locale);
    const kind = unitKind(entry.args?.kind, locale);
    if (bool(entry.args?.promoted)) {
      if (bool(entry.args?.reserve)) {
        return text(
          locale,
          `${minor} brought its ${kind} in its reserve armies holding box up to full strength.`,
          `${minor}将其预备军集结框中的${kind}补至满员。`,
        );
      }
      return text(locale, `${minor} brought its ${kind} in ${space} up to full strength.`, `${minor}将${space}的${kind}补至满员。`);
    }
    if (bool(entry.args?.reserve)) {
      return text(
        locale,
        `${minor} placed a reduced ${kind} in its reserve armies holding box.`,
        `${minor}在其预备军集结框放入一个减员${kind}。`,
      );
    }
    return text(locale, `${minor} placed a reduced ${kind} in ${space}.`, `${minor}在${space}放置了减员${kind}。`);
  },

  nonPlayerCounterExhausted: (entry, locale) => {
    const owner = nonPlayerLabel(entry.args?.owner, locale);
    const kind = unitKind(entry.args?.kind, locale);
    const space = spaceName(entry.args?.space, locale);
    const place = str(entry.args?.space) === "" ? "" : ` in ${space}`;
    return text(
      locale,
      `${owner} could not place a ${kind}${place}: its printed 4.2 non-player counter pool is exhausted.`,
      `${owner}无法放置${kind}${str(entry.args?.space) === "" ? "" : `于${space}`}：其 4.2 非玩家计数器池已耗尽。`,
    );
  },

  meiji: (entry, locale) =>
    withActor(
      entry,
      locale,
      "proclaimed the Meiji Restoration; Japan modernizes.",
      "宣布明治维新；日本开始近代化。",
    ),

  looseGrip: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `seized ${space} as the old empire's grip loosened.`,
      `趁旧帝国控制松动夺取了${space}。`,
    );
  },

  looseGripRemoved: (entry, locale) =>
    withActor(
      entry,
      locale,
      "found Tunisia and Libya no longer Ottoman controlled and removed Loose Grip from the game.",
      "发现突尼斯与利比亚已不再由奥斯曼控制，将“控制松弛”移出游戏。",
    ),

  gwTurnZero: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `played ${card}, but neither event triggers on GW turn 0.`,
      `打出了${card}，但首轮大战不触发任一效果。`,
    );
  },

  gwExhaustionActivated: (entry, locale) => {
    const mode = str(entry.args?.mode);
    return withActor(
      entry,
      locale,
      mode === "vp"
        ? "Exhaustion took effect at the end of the impulse: all Great War belligerents lose 1 VP."
        : "Exhaustion took effect at the end of the impulse: major defeats cost 2 stability this turn.",
      mode === "vp"
        ? "“精疲力竭”在行动轮结束时生效：所有大战参战方 -1 VP。"
        : "“精疲力竭”在行动轮结束时生效：本回合重大失败稳定 -2。",
    );
  },

  minorAllianceRemoved: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `removed the minor alliance at ${space}.`, `移除了${space}的小国联盟。`);
  },

  unhandledSpecial: (entry, locale) => {
    const handler = str(entry.args?.handler);
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `hit the unhandled special "${handler}" for ${card}.`,
      `${card}的特殊处理“${handler}”尚未实现。`,
    );
  },

  // ------------------------------------------------------------------ Italy / Great War
  gwFortDegraded: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const level = num(entry.args?.level);
    return text(
      locale,
      level <= 0
        ? `28.2: the defending fort at ${space} is removed after the battle.`
        : `28.2: the defending fort at ${space} drops to level ${level} after the battle.`,
      level <= 0
        ? `28.2：战斗结束后，${space}的防守要塞被移除。`
        : `28.2：战斗结束后，${space}的防守要塞降为 ${level} 级。`,
    );
  },

  gwFortCancelsRetreat: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `removed the friendly fort at ${space} to cancel the retreat.`,
      `移除了${space}的友方要塞，取消了撤退。`,
    );
  },

  italyPetition: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const removed = num(entry.args?.removed);
    return withActor(
      entry,
      locale,
      `removed ${removed} ally marker(s) from ${minor} for Petition for Aid.`,
      `因“请求援助”移除了${minor}的 ${removed} 个盟友标记。`,
    );
  },

  italyUnificationMpitCp: (entry, locale) => {
    const cp = num(entry.args?.cp);
    return withActor(
      entry,
      locale,
      `won the Italian unification war and gained ${cp} free CP to influence Italy's MPIT.`,
      `赢得了意大利统一战争，获得 ${cp} 点免费 CP 用于影响意大利的大国影响力。`,
    );
  },

  italyUnificationMpit: (entry, locale) => {
    const track = trackLabel(entry.args?.track, locale);
    const remaining = num(entry.args?.remaining);
    return withActor(
      entry,
      locale,
      `spent 1 free unification-war CP on Italy's ${track} MPIT (${remaining} left).`,
      `花费 1 点统一战争免费 CP，增加意大利的${track}影响力（剩余 ${remaining} 点）。`,
    );
  },

  italyUnificationCardMarker: (_entry, locale) =>
    text(
      locale,
      "Placed the +1 card marker in the Italian unification box.",
      "在意大利统一格放置了 +1 抽牌标记。",
    ),

  italyNationalistWave: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const keys = String(entry.args?.keys ?? "").split(",").filter(Boolean).map((id) => spaceName(id, locale)).join(", ");
    return withActor(
      entry,
      locale,
      `Nationalist Wave: ${minor} gains ${keys}.`,
      `民族主义浪潮：${minor}获得${keys}。`,
    );
  },

  italyNavalBase: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed Italy's control marker in ${space}.`, `在${space}放置了意大利控制标记。`);
  },

  italyOttomanWar: (entry, locale) => {
    // 22.3.1: an Italy allied to the Ottomans ends the procedure in the
    // neutral box instead of going to war, so the generic "declares war" line
    // would be wrong for that result.
    const result = str(entry.args?.result);
    if (result === "alliedNeutral") {
      return text(
        locale,
        "Italy is allied to the Ottoman Empire: its chit shifts to the neutral box and the procedure ends.",
        "意大利与奥斯曼结盟：其标记移入中立格，本流程结束。",
      );
    }
    if (result === "treatedAs5") {
      return text(
        locale,
        "Italy cannot reach an Ottoman target; the result is treated as a 5 (Italy gains a reserve army and a naval unit).",
        "意大利找不到奥斯曼目标；按 5 点结果处理（获得 1 支预备军和 1 支海军）。",
      );
    }
    return text(
      locale,
      "Italy declares war on the Ottoman Empire for an Eastern Mediterranean base.",
      "意大利为取得东地中海基地向奥斯曼帝国宣战。",
    );
  },

  qingArmyPlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed the Qing army at full strength in ${space}.`, `在${space}以满员放置清军。`);
  },

  qingAidCardMarker: (entry, locale) =>
    withActor(
      entry,
      locale,
      "aided the Qing in the war of conquest and gains a +1 card marker.",
      "在征服战争中援助清廷，获得 +1 抽牌标记。",
    ),

  italyKnockedOut: (entry, locale) =>
    withActor(
      entry,
      locale,
      "occupied Rome and knocked Italy out of the war; the captor gains a 16.1.6 special treaty option against Italy.",
      "占领罗马并将意大利逐出战争；占领方获得针对意大利的 16.1.6 特殊条约选项。",
    ),

  italyKnockoutCession: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `imposed the 16.1.6 treaty option on the knocked-out Italy: ${space}.`, `对被逐出战争的意大利执行 16.1.6 条约选项：${space}。`);
  },

  italyImpulseStarted: (entry, locale) =>
    withActor(
      entry,
      locale,
      "takes the Italian wartime impulse last with Italy's 2 CP budget.",
      "最后进行意大利战时行动轮，使用意大利的 2 CP 预算。",
    ),

  italyImpulseEnded: (entry, locale) =>
    withActor(entry, locale, "ended the Italian wartime impulse.", "结束意大利战时行动轮。"),

  italyPetitionMarkerGained: (entry, locale) =>
    withActor(
      entry,
      locale,
      "won the Italian war of unification and takes the +1 card marker from the Italian unification box.",
      "赢得意大利统一战争，取得意大利统一格中的 +1 抽牌标记。",
    ),

  jointNavalMarkerPlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const count = Number(entry.args?.count ?? 0);
    return withActor(
      entry,
      locale,
      `placed a joint naval operations marker on ${count} naval unit(s) in ${space}.`,
      `在${space}的 ${count} 支海军单位上放置联合海上行动标记。`,
    );
  },

  jointNavalMove: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const count = Number(entry.args?.count ?? 0);
    const allies = powerList(entry.args?.allies, locale);
    return withActor(
      entry,
      locale,
      `conducted a joint naval operation with ${allies || "an ally"}: ${count} naval unit(s) moved from ${from} to ${to}.`,
      `与${allies || "盟友"}进行联合海上行动：${count} 支海军单位从${from}移动到${to}。`,
    );
  },

  jointNavalRejected: (entry, locale) =>
    withActor(
      entry,
      locale,
      `could not conduct the joint naval operation (${navalReasonLabel(entry.args?.reason, locale)}).`,
      `无法进行联合海上行动（${navalReasonLabel(entry.args?.reason, locale)}）。`,
    ),

  warPeaceProposed: (entry, locale) => {
    const kind = str(entry.args?.kind);
    const label = kind === "white"
      ? text(locale, "a white peace", "白和")
      : text(locale, "a negotiated peace (one side concedes one treaty option)", "协商和平（一方让出一项条约选项）");
    return withActor(entry, locale, `proposed ${label}.`, `提议${label}。`);
  },

  warPeaceAccepted: (entry, locale) => {
    const kind = str(entry.args?.kind);
    return withActor(
      entry,
      locale,
      kind === "white"
        ? "accepted the white peace; the war ends with no treaty options."
        : "accepted the negotiated peace; the war ends with one treaty option.",
      kind === "white"
        ? "接受白和；战争结束，双方不获得条约选项。"
        : "接受协商和平；战争结束，胜方获得一项条约选项。",
    );
  },

  warPeaceRefused: (entry, locale) =>
    withActor(
      entry,
      locale,
      "refused the peace proposal; the war continues.",
      "拒绝和平提议；战争继续。",
    ),

  warPrimaryChanged: (entry, locale) => {
    const from = powerLabel(entry.args?.from, locale);
    const to = powerLabel(entry.args?.to, locale);
    return text(
      locale,
      `the defenders settle the primary: ${to} becomes primary, ${from} a co-defender (14.1).`,
      `防守方确定主防御者：${to} 为主防御者，${from} 为共同防御方（14.1）。`,
    );
  },

  italyLostDream: (_entry, locale) =>
    text(locale, "Italy's imperial dream fades; no effect.", "意大利的帝国梦想破灭；本次无效。"),

  italyUnified: (_entry, locale) => text(locale, "Italy is unified.", "意大利完成统一。"),
  italyLoneDisplacement: (entry, locale) => {
    const spaces = str(entry.args?.spaces).split(",").filter(Boolean).map((id) => spaceLabel(id, locale)).join(", ");
    return text(locale, "Italy defending alone displaces its standing armies to " + spaces + ".", "意大利独自防守，常备军转移至" + spaces + "。");
  },
  italyReserveDeployed: (entry, locale) => {
    const space = spaceLabel(str(entry.args?.space), locale);
    return text(locale, "Italy deploys a reserve army to " + space + ".", "意大利向" + space + "部署一支预备军。");
  },

  // 25.3: what the Alliance Track chit of a unified Italy does at the outbreak.
  gwItalyOutbreak: (entry, locale) => {
    const outcome = str(entry.args?.outcome);
    const box = allianceBoxLabel(entry.args?.box, locale);
    const side = sideLabel(entry.args?.side, locale);
    const roll = num(entry.args?.roll);
    // A join that `enterGwAlly` refused (surrendered Italy, no stability) is not a
    // join; older entries without the field read as the entry that was planned.
    const failed = entry.args?.entered === false;
    switch (outcome) {
      case "alignedJoined":
        return text(
          locale,
          failed
            ? `25.3: Italy rolls ${roll} from the ${box} but cannot enter the war on the ${side} side.`
            : `25.3: Italy rolls ${roll} from the ${box} and joins the Great War on the ${side} side.`,
          failed
            ? `25.3：意大利自${box}掷出 ${roll}，但无法加入 ${side} 一方参战。`
            : `25.3：意大利自${box}掷出 ${roll}，加入大战，站在 ${side} 一方。`,
        );
      case "alignedWithdrew":
        return text(
          locale,
          `25.3: Italy rolls ${roll} from the ${box} and withdraws to the neutral box; it does not join the war at this time.`,
          `25.3：意大利自${box}掷出 ${roll}，退回中立框，此次不参战。`,
        );
      case "committed":
        return text(
          locale,
          failed
            ? `25.3: Italy is committed to the ${side} alliance but cannot enter the war.`
            : `25.3: Italy is committed to the ${side} alliance and joins the Great War automatically.`,
          failed
            ? `25.3：意大利已承诺加入 ${side} 一方，但无法参战。`
            : `25.3：意大利已承诺加入 ${side} 一方，自动参战。`,
        );
      case "blamed":
        return text(
          locale,
          failed
            ? `23.3/25.3: the Crisis Table names Italy as the bordering nation and it shifts toward the ${side} alliance, but it cannot enter the war.`
            : `23.3/25.3: the Crisis Table names Italy as the bordering nation, so it shifts into the alliance opposing the target and joins the Great War on the ${side} side.`,
          failed
            ? `23.3/25.3：危机表选中意大利为边境国，其移向 ${side} 同盟，但无法参战。`
            : `23.3/25.3：危机表选中意大利为边境国，其移向与目标敌对的同盟，加入大战，站在 ${side} 一方。`,
        );
      case "neutral":
        return text(locale, "25.3: Italy is in the neutral box and does not join the war.", "25.3：意大利位于中立框，不参战。");
      default:
        return text(locale, "25.3: Italy is not unified; it takes no part in the outbreak.", "25.3：意大利尚未统一，不参与大战爆发。");
    }
  },

  // 25.3 / 32.2: the Kingdom of Italy takes the field.
  gwItalyPresence: (entry, locale) => {
    const spaces = str(entry.args?.spaces).split(",").filter(Boolean).map((id) => spaceName(id, locale));
    const reserve = num(entry.args?.reserve);
    const placed = spaces.length === 0 ? text(locale, "no field armies", "没有野战军") : spaces.join(", ");
    return text(
      locale,
      `Italy takes the field: armies in ${placed}${reserve > 0 ? `, ${reserve} more in its reserve box` : ""}.`,
      `意大利出师：在 ${placed} 部署军团${reserve > 0 ? `，另有 ${reserve} 个置于后备区` : ""}。`,
    );
  },

  greatWarOutbreak: (entry, locale) => {
    const incident = str(entry.args?.incident);
    const incited = incident === "" ? "" : text(locale, ` (incited by ${cardLabel(incident, locale)})`, `（由${cardLabel(incident, locale)}引发）`);
    const te = powerList(entry.args?.te, locale);
    const ta = powerList(entry.args?.ta, locale);
    // A scenario opening inside the war prints its unified Italy in the neutral
    // box; `italy: "neutral"` adds it to the sentence only, not to the state.
    const neutralIds = list(entry.args?.neutrals);
    if (str(entry.args?.italy) === "neutral" && !neutralIds.includes("IT")) neutralIds.push("IT");
    const neutrals = powerList(neutralIds.join(","), locale);
    return text(
      locale,
      `The Great War breaks out${incited}. TE: ${te}; TA: ${ta}; neutrals: ${neutrals}.`,
      `大战爆发${incited}。TE：${te}；TA：${ta}；中立：${neutrals}。`,
    );
  },

  crisisRoll: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const inciting = str(entry.args?.inciting);
    const incited = inciting === "" ? "" : text(locale, ` (incited by ${cardLabel(inciting, locale)})`, `（由${cardLabel(inciting, locale)}引发）`);
    return withActor(
      entry,
      locale,
      `rolled ${roll} on the Crisis Table${incited}.`,
      `在危机表上掷出 ${roll}${incited}。`,
    );
  },

  engineDefault: (entry, locale) => {
    const rule = str(entry.args?.rule);
    const note = ENGINE_DEFAULT_NOTES[str(entry.args?.kind)];
    const detail = note === undefined
      ? text(
          locale,
          str(entry.args?.detailEn) || "a printed choice was resolved automatically",
          str(entry.args?.detailZh) || "一项印刷选择由引擎自动结算",
        )
      : text(locale, note.en, note.zh);
    const ruleText = rule === "" ? "" : text(locale, ` (rule ${rule})`, `（规则 ${rule}）`);
    return withActor(
      entry,
      locale,
      `Engine default${ruleText}: ${detail}.`,
      `引擎默认${ruleText}：${detail}。`,
    );
  },

  internationalConference: (_entry, locale) =>
    text(
      locale,
      "The international conference defuses the crisis; World Tension falls to 4.",
      "国际会议化解危机；世界紧张降至 4。",
    ),

  gwPlanning: (entry, locale) => {
    const turn = num(entry.args?.turn);
    return text(locale, `Great War planning begins for turn ${turn}.`, `大战第 ${turn} 回合计划阶段开始。`);
  },

  gwOrderChosen: (entry, locale) => {
    const side = str(entry.args?.side) === "te" ? "Triple Entente" : "Triple Alliance";
    const order = powerList(entry.args?.order, locale);
    // 25.7: an alliance that could not decide rolls its order, so say so plainly.
    if (str(entry.args?.rolled) === "true" || entry.args?.rolled === true) {
      return withActor(
        entry,
        locale,
        `rolled the ${side} GW impulse order: ${order}.`,
        `掷骰决定了${side === "Triple Entente" ? "协约国" : "同盟国"}的大战行动顺序：${order}。`,
      );
    }
    return withActor(
      entry,
      locale,
      `set the ${side} GW impulse order: ${order}.`,
      `设定了${side === "Triple Entente" ? "协约国" : "同盟国"}的大战行动顺序：${order}。`,
    );
  },

  gwManeuver: (entry, locale) => {
    const turn = num(entry.args?.turn);
    return text(locale, `Great War maneuver begins for turn ${turn}.`, `大战第 ${turn} 回合机动阶段开始。`);
  },

  colonialWar: (entry, locale) => {
    const region = regionLabel(entry.args?.region, locale);
    const te = num(entry.args?.teRoll);
    const ta = num(entry.args?.taRoll);
    const teMod = num(entry.args?.teMod);
    const taMod = num(entry.args?.taMod);
    const controlling = str(entry.args?.controlling);
    const winner = str(entry.args?.winner);
    const outcome =
      winner === "te"
        ? text(locale, "TE wins", "TE 获胜")
        : winner === "ta"
          ? text(locale, "TA wins", "TA 获胜")
          : text(locale, "no winner", "无人获胜");
    // 29.2's modifiers are per unit on the submap plus naval supremacy; spelling
    // out the engine's source list lets a reader check the totals.
    const breakdown = (value: unknown): string => {
      const codes = str(value).split(",").filter(Boolean);
      const counts = new Map<string, number>();
      for (const code of codes) {
        const label = colonialWarSourceLabel(code, locale);
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      if (counts.size === 0) return text(locale, "none", "无");
      return [...counts.entries()].map(([label, count]) => (count > 1 ? `${label} ×${count}` : label)).join(text(locale, ", ", "、"));
    };
    const modifiers =
      teMod === 0 && taMod === 0
        ? ""
        : text(
            locale,
            ` (modifiers TE +${teMod}, TA +${taMod} — TE: ${breakdown(entry.args?.teSources)}; TA: ${breakdown(entry.args?.taSources)})`,
            `（修正 TE +${teMod}，TA +${taMod}：TE = ${breakdown(entry.args?.teSources)}；TA = ${breakdown(entry.args?.taSources)}）`,
          );
    const continent =
      controlling === "te" || controlling === "ta"
        ? text(
            locale,
            ` TE controls the ${region} submap, so the other total counts as 0.`,
            ` TE 控制${region}子地图，对方总计按 0 计算。`,
          )
        : "";
    return text(
      locale,
      `Colonial war in ${region}: TE rolled ${te}, TA rolled ${ta}${modifiers}; ${outcome}.${continent}`,
      `${region}殖民战争：TE 掷出 ${te}，TA 掷出 ${ta}${modifiers}；${outcome}。${continent}`,
    );
  },

  greatWarEnded: (entry, locale) => {
    const winners = powerList(entry.args?.winners, locale);
    const reason = str(entry.args?.reason);
    const victor = str(entry.args?.victor);
    if (reason === "turnLimit") {
      return text(
        locale,
        `The Great War ends at the turn limit. Winners: ${winners}.`,
        `大战因回合上限结束。获胜者：${winners}。`,
      );
    }
    if (victor === "") {
      return text(locale, `The Great War ends. Winners: ${winners}.`, `大战结束。获胜者：${winners}。`);
    }
    const side = sideLabel(victor, locale);
    return text(
      locale,
      `The Great War ends: ${side} wins. Winners: ${winners}.`,
      `大战结束：${side} 获胜。获胜者：${winners}。`,
    );
  },

  // ------------------------------------------------------------------ power status
  auUnstable: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const rights = num(entry.args?.rights);
    return withActor(
      entry,
      locale,
      `failed an Unstable Situation check (roll ${roll} + rights ${rights} < 6).`,
      `未通过不稳定局势检定（掷骰 ${roll} + 权利 ${rights} < 6）。`,
    );
  },

  frThirdRepublic: (entry, locale) =>
    withActor(entry, locale, "became the Third Republic.", "成为第三共和国。"),

  powerEliminated: (entry, locale) => withActor(entry, locale, "was eliminated.", "被消灭。"),

  // 30.1: the eliminated player's minor-power ally markers move to a surviving
  // alliance member (deterministically chosen when the allies cannot agree).
  allyMarkerReassigned: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const from = powerLabel(entry.args?.from, locale);
    const to = str(entry.args?.to);
    if (to === "") {
      return text(
        locale,
        `The ally marker in ${space} was removed (${from} left the war).`,
        `移除${space}的盟友标记（${from}已退出战争）。`,
      );
    }
    return text(
      locale,
      `${powerLabel(to, locale)} took over the ally marker in ${space} from ${from}.`,
      `由${powerLabel(to, locale)}接替${from}在${space}的盟友标记。`,
    );
  },

  // 30.1: an eliminated player's minor allies that no surviving alliance
  // member inherited are disbanded (5.7 displacement, or elimination when the
  // minor has no friendly space with a LoC).
  minorUnitsDisbanded: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const displaced = num(entry.args?.displaced);
    const eliminated = num(entry.args?.eliminated);
    return withActor(
      entry,
      locale,
      `disbanded ${minor}'s remaining forces after leaving the war (${displaced} displaced, ${eliminated} eliminated).`,
      `退出战争后解散${minor}的残余部队（移防 ${displaced} 个，消灭 ${eliminated} 个）。`,
    );
  },

  // 15.6: a limited-war ally is knocked out the moment its capital is taken
  // (recorded at the capture, so a recapture does not erase it).
  warAllyKnockout: (entry, locale) => {
    const victim = powerLabel(entry.args?.power, locale);
    const side = sideLabel(entry.args?.by, locale);
    const space = spaceName(entry.args?.capital, locale);
    return text(
      locale,
      `${victim} was knocked out of the war: the ${side} side took ${space}.`,
      `${victim}被逐出战争：${side} 一方攻占了${space}。`,
    );
  },

  // 15.6: the knocked-out power's own armies overstack in one unoccupied home
  // space (charged to the captor's seat).
  warKnockoutDisplacement: (entry, locale) => {
    const victim = powerLabel(entry.args?.power, locale);
    const space = spaceName(entry.args?.to, locale);
    const count = entry.args?.count ?? 0;
    return text(
      locale,
      `${victim}'s armies displaced to ${space} and overstack there (15.6): ${count} army counters.`,
      `${victim}的军队转移至${space}并允许超限堆叠（15.6）：${count} 个军团。`,
    );
  },

  warKnockoutDisplacementBlocked: (entry, locale) => {
    const victim = powerLabel(entry.args?.power, locale);
    return text(
      locale,
      `${victim} has no unoccupied home space, so the captor must choose where its armies displace (15.6).`,
      `${victim}没有空闲本土空间，须由占领者选择其军队转移地（15.6）。`,
    );
  },

  // 17.1: a blockaded power gains a -1 card marker (the blockader itself is
  // not logged; the entry is charged to the blockaded power).
  warBlockade: (entry, locale) =>
    withActor(
      entry,
      locale,
      `lost 1 card marker to an enemy wartime blockade (now ${num(entry.args?.cardMarkers)}).`,
      `因敌方战时封锁失去 1 个卡牌标记（现为 ${num(entry.args?.cardMarkers)} 个）。`,
    ),

  wttMax: (entry, locale) => {
    const inciting = str(entry.args?.incitingCard);
    const incited = inciting === "" ? "" : text(locale, ` (incited by ${cardLabel(inciting, locale)})`, `（由${cardLabel(inciting, locale)}引发）`);
    return text(
      locale,
      `World Tension reaches its maximum${incited}.`,
      `世界紧张达到上限${incited}。`,
    );
  },

  germanUnification: (entry, locale) =>
    withActor(
      entry,
      locale,
      "completed German unification (Imperial Germany: +1 manpower from the next end phase).",
      "完成德国统一（德意志帝国：自下一个结束阶段起 +1 人力）。",
    ),

  imperialGermanyManpower: (entry, locale) =>
    withActor(entry, locale, "gained Imperial Germany's +1 manpower.", "获得德意志帝国的 +1 人力。"),

  superiorStaffWork: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const count = num(entry.args?.count);
    const scope = str(entry.args?.scope) === "gw" ? text(locale, "Great War", "大战") : text(locale, "war", "战争");
    return withActor(
      entry,
      locale,
      `used Superior Staff Work to deploy ${count} reserve ${count === 1 ? "army" : "armies"} in ${space} for free during its first ${scope} impulse.`,
      `利用“卓越参谋工作”在${scope}首个行动轮免费向${space}部署 ${count} 个预备军。`,
    );
  },

  superiorStaffWorkDeclined: (entry, locale) => {
    const scope = str(entry.args?.scope) === "gw" ? text(locale, "Great War", "大战") : text(locale, "war", "战争");
    return withActor(
      entry,
      locale,
      `did not use Superior Staff Work during its first ${scope} impulse.`,
      `在${scope}首个行动轮未使用“卓越参谋工作”。`,
    );
  },

  germanConfederation: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `used German Confederation: took control of ${minor} in ${space}, removed its units and permanently eliminated it.`,
      `使用“德意志邦联”：控制${space}的${minor}，移除其单位并永久将其消灭。`,
    );
  },

  germanConfederationDeclined: (entry, locale) =>
    withActor(entry, locale, "declined German Confederation.", "放弃了“德意志邦联”。"),

  bloodAndIron: (entry, locale) => {
    const goal = str(entry.args?.goal);
    return withActor(
      entry,
      locale,
      `used Blood and Iron! to search the NG deck for Unification! (${goal}) and played it faceup.`,
      `使用“铁血政策”从国家目标牌堆搜索“统一！”（${goal}）并明置。`,
    );
  },

  napoleonsLegacyRevealed: (entry, locale) => {
    const discount = num(entry.args?.discount);
    return withActor(
      entry,
      locale,
      `revealed Napoleon's Legacy: war-of-conquest stability losses are reduced by ${discount}.`,
      `揭示“拿破仑的遗产”：征服战争的稳定度损失减少 ${discount}。`,
    );
  },

  // ------------------------------------------------------------------ game flow
  gameOver: (entry, locale) => {
    const winners = powerList(entry.args?.winners, locale);
    const reason = reasonLabel(entry.args?.reason, locale);
    return text(locale, `Game over (${reason}). Winners: ${winners}.`, `游戏结束（${reason}）。获胜者：${winners}。`);
  },

  diplomacyStarted: (_entry, locale) => text(locale, "The Diplomacy phase begins.", "外交阶段开始。"),

  actionPhaseStarted: (_entry, locale) => text(locale, "The Action phase begins.", "行动阶段开始。"),

  homeCardChosen: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `chose home card ${card}.`, `选择了本土牌 ${card}。`);
  },

  homeCardRevealed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `revealed home card ${card} from its pile (34.2).`,
      `从牌堆顶揭示了本土牌 ${card}（34.2）。`,
    );
  },

  metternichAlliance: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    // A047: an 1850 log must not call the seat Austria-Hungary before the card
    // resolves.  Older saves carry no `formed` argument and read as formed.
    const name = entry.args?.formed === false
      ? text(locale, "the Austrian Empire", "奥地利帝国")
      : text(locale, "Austria-Hungary", "奥匈帝国");
    return text(
      locale,
      `Metternich's Legacy: ${space} joins ${name}.`,
      `梅特涅的遗产：${space}加入${name}。`,
    );
  },

  // ------------------------------------------------------ 11.0 / 11.1 negotiation
  cardShownPublic: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `showed ${card} to the table.`, `向全桌展示了 ${card}。`);
  },

  /** 11.0: a private show names only the two powers — the card stays private. */
  cardShownPrivate: (entry, locale) => {
    const target = powerLabel(entry.args?.to, locale);
    return withActor(entry, locale, `showed a card to ${target}.`, `向${target}展示了一张手牌。`);
  },

  cardHidden: (entry, locale) =>
    withActor(entry, locale, `took a card back face down.`, `将一张手牌收回背面。`),

  /** 9.1: the seat is done talking; the home-card step waits for the table. A solo table closes the lone human's segment as the phase opens. */
  negotiationFinished: (entry, locale) =>
    entry.args?.auto === true
      ? withActor(
        entry,
        locale,
        `closed its negotiation automatically — every other seat is a bot.`,
        `自动结束了谈判——其余席位都是机器人。`,
      )
      : withActor(entry, locale, `finished negotiating.`, `结束了谈判。`),

  dealProposed: (entry, locale) => {
    const target = powerLabel(entry.args?.to, locale);
    return withActor(entry, locale, `proposed a deal to ${target}.`, `向${target}提出了一项交易。`);
  },

  dealAccepted: (entry, locale) => {
    const from = powerLabel(entry.args?.from, locale);
    return withActor(entry, locale, `confirmed ${from}'s deal.`, `确认了${from}的交易。`);
  },

  dealRefused: (entry, locale) => {
    const from = powerLabel(entry.args?.from, locale);
    return withActor(entry, locale, `refused ${from}'s deal.`, `拒绝了${from}的交易。`);
  },

  dealCountered: (entry, locale) => {
    const from = powerLabel(entry.args?.from, locale);
    return withActor(entry, locale, `answered ${from} with a counter-offer.`, `向${from}提出了还价。`);
  },

  dealWithdrawn: (entry, locale) => {
    const target = powerLabel(entry.args?.to, locale);
    return withActor(entry, locale, `withdrew its deal with ${target}.`, `撤回了一项向${target}提出的交易。`);
  },

  /** 11.1: "The random card draw is done in full view of all players." */
  dealCardDrawn: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const to = powerLabel(entry.args?.to, locale);
    return withActor(entry, locale, `drew ${card} at random for ${to}.`, `随机抽出 ${card} 交给${to}。`);
  },

  dealSettled: (entry, locale) => {
    const target = powerLabel(entry.args?.to, locale);
    const given = num(entry.args?.given);
    const taken = num(entry.args?.taken);
    return withActor(
      entry,
      locale,
      `settled its deal with ${target}: ${given} card${given === 1 ? "" : "s"} given, ${taken} received.`,
      `与${target}的交易结算完毕：交出 ${given} 张，收到 ${taken} 张。`,
    );
  },

  dealShortfall: (entry, locale) => {
    const target = powerLabel(entry.args?.to, locale);
    return withActor(
      entry,
      locale,
      `could not pay every promised card to ${target}; the deal moved what was left in hand.`,
      `无法付清向${target}承诺的全部卡牌，交易只转交了当时仍在手牌中的牌。`,
    );
  },

  /** 11.1 requires a confirmation, so an unanswered offer simply lapses. */
  dealsExpired: (entry, locale) => {
    const count = num(entry.args?.count);
    return text(
      locale,
      `${count} unconfirmed deal${count === 1 ? "" : "s"} lapsed when the diplomacy phase closed.`,
      `外交阶段结束时，${count} 项未获确认的交易自动失效。`,
    );
  },

  // 12.2 / 12.4 (errata) + 12.8: a player builds a unit for an allied minor.
  minorBuilt: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const space = spaceName(entry.args?.space, locale);
    const kind = unitKind(entry.args?.kind, locale);
    const steps = num(entry.args?.steps) || 1;
    return withActor(
      entry,
      locale,
      steps === 2 && kind === "army"
        ? `built a full-strength ${minor} army at ${space}.`
        : `built ${article(kind)} ${kind} for ${minor} at ${space}.`,
      steps === 2 && kind === "army"
        ? `在${space}为${minor}建造了一支满编军团。`
        : `在${space}为${minor}建造了${kind}。`,
    );
  },

  minorBuildRejected: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not build for ${minor}: ${reasons}.`,
      `无法为${minor}建造：${reasons}。`,
    );
  },

  recruited: (entry, locale) => {
    const kind = unitKind(entry.args?.kind, locale);
    const space = spaceName(entry.args?.space, locale);
    const named = counterName(entry, locale);
    // 12.2: a reserve army is built into the off-map box, so the move logs no
    // space — printing `spaceName("")` would read "an unknown space".
    if (str(entry.args?.kind) === "reserveArmy" && str(entry.args?.space) === "") {
      const name = named ?? text(locale, "reserve army", "预备军");
      return withActor(
        entry,
        locale,
        `recruited ${article(name)} ${name} into its holding box.`,
        `征募了${name}，放入场外预备军框。`,
      );
    }
    if (bool(entry.args?.cw)) {
      const name = named ?? text(locale, "CW army", "自治领军");
      return withActor(
        entry,
        locale,
        `recruited ${article(name)} ${name} in ${space} (colonial manpower).`,
        `在${space}征募了${name}（殖民地人力）。`,
      );
    }
    if (bool(entry.args?.indian)) {
      const name = named ?? text(locale, "Indian army", "英印军");
      return withActor(
        entry,
        locale,
        `recruited ${article(name)} ${name} in ${space} (colonial manpower).`,
        `在${space}征募了${name}（殖民地人力）。`,
      );
    }
    if (entry.args?.ottoman === "arab") {
      const name = named ?? text(locale, "Arab army", "阿拉伯军团");
      return withActor(
        entry,
        locale,
        `recruited ${article(name)} ${name} in ${space} (Arab manpower).`,
        `在${space}征募了${name}（阿拉伯人力）。`,
      );
    }
    const name = named ?? kind;
    return withActor(
      entry,
      locale,
      `recruited ${article(name)} ${name} in ${space}.`,
      `在${space}征募了${name}。`,
    );
  },

  refilled: (entry, locale) => {
    const space = entry.args?.space;
    const name = counterName(entry, locale) ?? unitKind(entry.args?.kind, locale);
    if (str(entry.args?.kind) === "reserveArmy" && (space === null || space === undefined || str(space) === "")) {
      return withActor(
        entry,
        locale,
        `refilled its ${name} in its holding box.`,
        `将场外预备军框中的${name}补充至满编。`,
      );
    }
    const place = spaceName(space, locale);
    return withActor(
      entry,
      locale,
      `refilled its ${name} at ${place}.`,
      `在${place}将${name}补充至满编。`,
    );
  },

  deployedReserves: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const count = num(entry.args?.count);
    const free = entry.args?.free === true;
    const attached = num(entry.args?.attached);
    const ecEn = attached > 0 ? ` ${attached} attached Elite Corps deployed with it.` : "";
    const ecZh = attached > 0 ? `附带 ${attached} 个精锐军一同部署。` : "";
    return withActor(
      entry,
      locale,
      `deployed ${count} reserve ${count === 1 ? "army" : "armies"} at ${space}${free ? " (free)" : ""}.${ecEn}`,
      `在${space}部署了 ${count} 个预备军${free ? "（免费）" : ""}。${ecZh}`,
    );
  },

  fleetBuilt: (entry, locale) => {
    const kind = unitKind(entry.args?.kind, locale);
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `built ${article(kind)} ${kind} at ${space}.`,
      `在${space}建造了${kind}。`,
    );
  },

  fleetRefitted: (entry, locale) => {
    const kind = unitKind(entry.args?.kind, locale);
    const name = counterName(entry, locale) ?? kind;
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `refitted ${article(name)} ${name} to full strength at ${space}.`,
      `在${space}将${name}整补至满员。`,
    );
  },

  navalMove: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const count = num(entry.args?.count);
    return withActor(
      entry,
      locale,
      `moved ${count} naval ${unitWord(count)} from ${from} to ${to}.`,
      `将 ${count} 个海军单位从${from}移动到${to}。`,
    );
  },

  navalTransport: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const naval = list(entry.args?.naval).length;
    return withActor(
      entry,
      locale,
      `moved one land unit and ${naval} naval ${unitWord(naval)} by sea from ${from} to ${to}.`,
      `经海路将 1 个陆军单位和 ${naval} 个海军单位从${from}运送到${to}。`,
    );
  },

  navalReturnToPort: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = entry.args?.to === null || entry.args?.to === undefined ? "" : spaceName(entry.args?.to, locale);
    const count = num(entry.args?.count);
    if (bool(entry.args?.eliminated)) {
      return withActor(
        entry,
        locale,
        `lost ${count} naval ${unitWord(count)} at sea: no friendly port controls them.`,
        `在海上损失 ${count} 个海军单位：没有可用的友方港口。`,
      );
    }
    return withActor(
      entry,
      locale,
      `returned ${count} naval ${unitWord(count)} from ${from} to ${to} for the end phase.`,
      `在结束阶段将 ${count} 个海军单位从${from}返回${to}。`,
    );
  },

  expeditionary: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `built an expeditionary force in ${space}.`, `在${space}建立远征军。`);
  },

  influencePlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed influence in ${space}.`, `在${space}放置影响。`);
  },

  diplomacyPlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `placed diplomacy in ${space}.`, `在${space}放置外交。`);
  },

  // An event's control-marker write (China, the Balkans, Morocco, Japan's
  // conquest…). `args.control` is the marker's owner; `entry.power` is who
  // placed it, which differs for a non-player marker (Japan, Belgium, an
  // independent minor). `powerLabel` resolves those through
  // `boardHelpers.ts#minorPowerName`, so "Qing China" reads 清帝国 — not the
  // 上海 that `minorLabel`'s home-space mapping would print.
  controlMarkerPlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const control = str(entry.args?.control);
    const owner = powerLabel(control, locale);
    if ((POWER_DEFS as Record<string, unknown>)[control] !== undefined) {
      return withActor(entry, locale, `placed a control marker in ${space}.`, `在${space}放置了 1 个控制标记。`);
    }
    if (entry.power === undefined) {
      return text(locale, `The ${owner} control marker was placed in ${space}.`, `在${space}放置了${owner}控制标记。`);
    }
    return withActor(
      entry,
      locale,
      `placed the ${owner} control marker in ${space}.`,
      `在${space}放置了${owner}控制标记。`,
    );
  },

  minorAlliance: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `formed a minor alliance with ${space}.`, `与${space}结盟。`);
  },

  markerRemoved: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `removed a marker in ${space}.`, `移除了${space}的标记。`);
  },

  passRefused: (entry, locale) => {
    const reason = str(entry.args?.reason);
    const phaseCode = str(entry.args?.phase);
    const phases = ieStringsFor(locale).phases as Record<string, string>;
    const phaseName = phases[phaseCode] ?? phaseCode;
    const reasonText = reason === "wrong-phase"
      ? (locale === "zh_CN" ? `当前为${phaseName}阶段` : `this is the ${phaseName} phase`)
      : (locale === "zh_CN" ? "当前不可停牌" : "a pass is not legal now");
    return withActor(
      entry,
      locale,
      `could not pass the action-phase impulse: ${reasonText}.`,
      `无法在行动阶段停牌：${reasonText}。`,
    );
  },

  gwPassRefused: (entry, locale) => {
    const reason = str(entry.args?.reason);
    const reasonEn: Record<string, string> = {
      mustAct: "a budget action is still owed",
      bonusPending: "the card's bonus action is still owed",
      exhaustion: "Exhaustion must resolve first",
      notActive: "not this power's impulse",
      notBelligerent: "not a belligerent",
      busy: "a decision or battle is open",
    };
    const reasonZh: Record<string, string> = {
      mustAct: "尚需一次预算行动",
      bonusPending: "牌面奖励行动尚未结算",
      exhaustion: "须先结算“耗竭”",
      notActive: "非该势力之行动轮",
      notBelligerent: "非参战方",
      busy: "尚有决策或战斗未结算",
    };
    return withActor(
      entry,
      locale,
      `could not end the Great War impulse: ${reasonEn[reason] ?? reason}.`,
      `无法结束大战行动轮：${reasonZh[reason] ?? reason}。`,
    );
  },

  minorAllyCapRefused: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const cap = num(entry.args?.cap);
    return withActor(
      entry,
      locale,
      `did not ally with ${space}: the ${cap}-minor-ally limit (4.2.1) is already reached.`,
      `未与${space}结盟：已达 4.2.1 的 ${cap} 个小国盟友上限。`,
    );
  },

  pacified: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const roll = num(entry.args?.roll);
    return withActor(entry, locale, `pacified ${space} (roll ${roll}).`, `绥靖${space}成功（掷骰 ${roll}）。`);
  },

  pacificationFailed: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const roll = num(entry.args?.roll);
    return withActor(entry, locale, `failed to pacify ${space} (roll ${roll}).`, `绥靖${space}失败（掷骰 ${roll}）。`);
  },

  fortBuilt: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const level = num(entry.args?.level);
    return withActor(entry, locale, `built a level ${level} fort in ${space}.`, `在${space}建造 ${level} 级要塞。`);
  },

  fortUpgraded: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const level = num(entry.args?.level);
    return withActor(entry, locale, `upgraded the fort in ${space} to level ${level}.`, `将${space}的要塞升级为 ${level} 级。`);
  },

  indianFortPlaced: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const level = num(entry.args?.level);
    return text(
      locale,
      `The Indian Fort (level ${level}) was placed in ${space}.`,
      `印度要塞（${level} 级）已放置在${space}。`,
    );
  },

  industrializeCard: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `committed ${card} to industrialization.`, `将 ${card} 投入工业化。`);
  },

  industrializationResolved: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const {outcome, note, change, calculation} = industrializationText(entry, locale);
    return withActor(entry, locale,
      `resolved industrialization with ${card} — ${outcome}. ${calculation}. ${change}.${note ? ` ${note}.` : ""}`,
      `工业化${outcome}（${card}）。${calculation}。${change}。${note ? `${note}。` : ""}`,
    );
  },

  cpChained: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `chained ${card} for CP.`, `将 ${card} 加入 CP 链。`);
  },

  warBudgetCard: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `played ${card} for +${str(entry.args?.cp)} CP of war budget.`,
      `打出 ${card}，战争预算 +${str(entry.args?.cp)} CP。`,
    );
  },

  // B2's bot war-budget procedure: a bot's top card is private, so the line
  // names no card at all.
  warBudgetCardSetAside: (entry, locale) =>
    withActor(
      entry,
      locale,
      "set a card aside and drew the next one for the war budget.",
      "为战争预算将一张牌放回牌堆，改抽下一张。",
    ),

  cardTaken: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const from = str(entry.args?.from);
    return withActor(
      entry,
      locale,
      from === "discard" ? `took ${card} back from the discard pile.` : `took ${card}.`,
      from === "discard" ? `从弃牌堆取回 ${card}。` : `取得 ${card}。`,
    );
  },

  eliteCorpsGained: (entry, locale) => {
    const where = spaceName(str(entry.args?.space), locale);
    return withActor(
      entry,
      locale,
      `gained ${str(entry.args?.count)} elite corps in ${where}.`,
      `在${where}获得 ${str(entry.args?.count)} 个精英军。`,
    );
  },

  eliteColonialEfRebuilt: (entry, locale) => {
    const where = spaceName(str(entry.args?.space), locale);
    return withActor(
      entry,
      locale,
      `rebuilt the elite colonial EF in ${where} for 1 CP.`,
      `花费 1 CP 在${where}重建精锐殖民远征军。`,
    );
  },

  cpChainUsed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `spent the CP chain with ${card}: ${str(entry.args?.cp)} CP for one action.`,
      `用 ${card} 启动 CP 链：${str(entry.args?.cp)} CP 用于一次行动。`,
    );
  },

  // ------------------------------------------------------------------ Great War flow
  gwImpulse: (entry, locale) => {
    const kind = str(entry.args?.kind);
    const index = num(entry.args?.index);
    const slot = str(entry.args?.slot);
    const slotName = slot === "" ? "" : slot === "bonus" ? text(locale, "bonus", "奖励") : powerLabel(slot, locale);
    const slotSuffix = slotName === "" ? "" : text(locale, ` (slot ${slotName})`, `（槽位 ${slotName}）`);
    if (kind === "end") {
      return text(
        locale,
        `The Great War impulse round ends at index ${index}.`,
        `大战行动轮在第 ${index} 位结束。`,
      );
    }
    const label = kind === "bonus" ? "bonus Great War" : kind === "ally" ? "allied Great War" : "Great War";
    const labelZh = kind === "bonus" ? "大战奖励" : kind === "ally" ? "大战盟国" : "大战";
    return withActor(
      entry,
      locale,
      `took a ${label} impulse${slotSuffix} at index ${index}.`,
      `进行${labelZh}行动轮${slotSuffix}，序号 ${index}。`,
    );
  },

  gwCpTransfer: (entry, locale) => {
    const to = powerLabel(entry.args?.to, locale);
    const amount = num(entry.args?.amount);
    return withActor(
      entry,
      locale,
      `transferred ${amount} CP to ${to}.`,
      `将 ${amount} 点 CP 转交给${to}。`,
    );
  },

  // 26.1: a faceup in-front combat card given to an ally during planning.
  gwCombatCardGifted: (entry, locale) => {
    const to = powerLabel(entry.args?.to, locale);
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `gave combat card ${card} to ${to}.`,
      `将战斗牌 ${card} 赠予${to}。`,
    );
  },

  gwCombatCardFaceup: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `revealed combat card ${card}.`, `亮出战斗牌 ${card}。`);
  },

  gwCombatCardFlipped: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `flipped Great War combat card ${card} faceup.`,
      `将大战战斗牌 ${card} 翻至正面。`,
    );
  },

  gwUsNorthAmericaBlocked: (entry, locale) => {
    const to = spaceName(entry.args?.to, locale);
    const missing = spaceList(entry.args?.unoccupied, locale);
    return withActor(
      entry,
      locale,
      `32.1: US armies cannot leave North America for ${to} until ${missing} is occupied.`,
      `32.1：在占领${missing}之前，美军不能离开北美次地图前往${to}。`,
    );
  },

  // 27.5.2: the second drafted army is a separate pending choice, and it can
  // be forfeited when the first placement was the only legal home key.
  gwDraftSecond: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const first = spaceName(entry.args?.first, locale);
    const kind = str(entry.args?.kind);
    if (kind === "expeditionary") {
      return withActor(
        entry,
        locale,
        `substituted an EF at ${space} for the second drafted army (the first was at ${first}).`,
        `在${space}以远征军替代第二支征召军团（第一支在${first}）。`,
      );
    }
    if (kind === "eliteColonialEf") {
      return withActor(
        entry,
        locale,
        `substituted an elite colonial EF at ${space} for the second drafted army (the first was at ${first}).`,
        `在${space}以精锐殖民远征军替代第二支征召军团（第一支在${first}）。`,
      );
    }
    if (kind === "zouave") {
      return withActor(
        entry,
        locale,
        `rebuilt the Zouaves at ${space} for the second drafted army (the first was at ${first}).`,
        `在${space}重建祖阿夫军团以替代第二支征召军团（第一支在${first}）。`,
      );
    }
    if (kind === "minorArmy") {
      const minor = minorLabel(entry.args?.minor, locale);
      return withActor(
        entry,
        locale,
        `substituted a ${minor} army at ${space} for the second drafted army (the first was at ${first}).`,
        `在${space}以${minor}军团替代第二支征召军团（第一支在${first}）。`,
      );
    }
    return withActor(
      entry,
      locale,
      `placed the second drafted army at ${space} (the first was at ${first}).`,
      `在${space}放置了第二支征召军团（第一支在${first}）。`,
    );
  },

  gwDraftSecondForfeited: (entry, locale) => {
    const declined = str(entry.args?.reason) === "declined";
    return withActor(
      entry,
      locale,
      declined
        ? "declined the second drafted army; it is forfeited."
        : "forfeited the second drafted army: no legal second home key.",
      declined
        ? "放弃了第二支征召军团，该军团作废。"
        : "第二支征召军团作废：没有其他合法的本土关键空间。",
    );
  },

  gwManeuverAction: (entry, locale) => {
    const kind = str(entry.args?.kind);
    const cost = num(entry.args?.cost);
    const to = spaceName(entry.args?.to, locale);
    const from = spaceName(entry.args?.from, locale);
    const ally = powerLabel(entry.args?.ally, locale);
    const count = Array.isArray(entry.args?.unitIds) ? entry.args.unitIds.length : 0;
    switch (kind) {
      case "deploy":
        return withActor(entry, locale, `deployed reserves at ${to} (${cost} CP).`, `在${to}部署预备军（${cost} CP）。`);
      case "draft":
        return withActor(
          entry,
          locale,
          `drafted one army at ${to} (${cost} CP); the second placement follows.`,
          `在${to}征召一个军团（${cost} CP）；第二支军团随后放置。`,
        );
      case "refit": {
        const name = counterName(entry, locale);
        return withActor(
          entry,
          locale,
          name === null ? `refit a land unit (${cost} CP).` : `refitted its ${name} (${cost} CP).`,
          name === null ? `整补一个陆军单位（${cost} CP）。` : `将${name}整补至满编（${cost} CP）。`,
        );
      }
      case "refitFleet": {
        const name = counterName(entry, locale);
        return withActor(
          entry,
          locale,
          name === null ? `refit a fleet (${cost} CP).` : `refitted its ${name} (${cost} CP).`,
          name === null ? `整补一支舰队（${cost} CP）。` : `将${name}整补至满编（${cost} CP）。`,
        );
      }
      case "landBattle": {
        const defender = powerLabel(entry.args?.defender, locale);
        return withActor(
          entry,
          locale,
          `attacked from ${from} to ${to} against ${defender} (${cost} CP).`,
          `从${from}向${to}的${defender}发动进攻（${cost} CP）。`,
        );
      }
      case "rail":
        return withActor(
          entry,
          locale,
          `railed a unit from ${from} to ${to} (${cost} CP).`,
          `将单位从${from}铁路运输到${to}（${cost} CP）。`,
        );
      case "march":
        return withActor(
          entry,
          locale,
          `marched a unit from ${from} to ${to} (${cost} CP).`,
          `将单位从${from}行军到${to}（${cost} CP）。`,
        );
      case "naval":
        return withActor(
          entry,
          locale,
          `moved ${count} naval ${unitWord(count)} from ${from} to ${to} (${cost} CP).`,
          `将 ${count} 个海军单位从${from}移动到${to}（${cost} CP）。`,
        );
      case "jointNaval":
        return withActor(
          entry,
          locale,
          `moved ${count} joint naval ${unitWord(count)} with ${ally} from ${from} to ${to} (${cost} CP).`,
          `与${ally}联合调动 ${count} 个海军单位从${from}到${to}（${cost} CP）。`,
        );
      default:
        return withActor(
          entry,
          locale,
          `took the Great War maneuver action ${kind} (${cost} CP).`,
          `执行大战机动行动 ${kind}（${cost} CP）。`,
        );
    }
  },

  gwFreeMarch: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const former = powerLabel(entry.args?.control, locale);
    return withActor(
      entry,
      locale,
      `marched from ${from} to ${to} through ${former}'s former territory (30.1).`,
      `从${from}行军至${to}，穿过${former}的旧领土（30.1）。`,
    );
  },

  gwNeutralEntry: (entry, locale) => {
    const side = sideLabel(entry.args?.side, locale);
    const slot = num(entry.args?.slot);
    const placed =
      str(entry.args?.slot) === ""
        ? ""
        : text(locale, ` It takes GW order slot ${slot}.`, ` 占据大战行动顺序第 ${slot} 位。`);
    return withActor(
      entry,
      locale,
      `entered the Great War on the ${side} side.${placed}`,
      `加入大战，站在 ${side} 一方。${placed}`,
    );
  },

  gwNeutralEntryBlocked: (entry, locale) => {
    const side = sideLabel(entry.args?.side, locale);
    const reason = str(entry.args?.reason);
    if (reason === "noLegalAlliance") {
      return withActor(
        entry,
        locale,
        "stayed neutral: there is no legal alliance to join.",
        "保持中立：没有可加入的合法同盟。",
      );
    }
    if (reason === "illegalAlliance") {
      return withActor(
        entry,
        locale,
        `stayed neutral: the ${side} alliance is not a legal destination.`,
        `保持中立：${side} 同盟不是合法去向。`,
      );
    }
    return withActor(
      entry,
      locale,
      `stayed neutral: the ${side} alliance already has three player powers.`,
      `保持中立：${side} 同盟已有三名玩家势力。`,
    );
  },

  gwNeutralStayOut: (entry, locale) =>
    withActor(entry, locale, "chose to stay neutral.", "选择保持中立。"),

  gwNeutralBonusCp: (entry, locale) => {
    const target = powerLabel(entry.args?.target, locale);
    return withActor(
      entry,
      locale,
      `gave 1 bonus CP to ${target} for the next planning step.`,
      `给予${target} 1 点奖励 CP，用于下一个计划阶段。`,
    );
  },

  gwNeutralRedeploy: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(
      entry,
      locale,
      `used the free redeployment to move a unit from ${from} to ${to}.`,
      `使用免费重新部署，将一个单位从${from}移动到${to}。`,
    );
  },

  gwNeutralDeploy: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const units = str(entry.args?.units).split(",").filter((part) => part !== "");
    const count = units.length;
    return withActor(
      entry,
      locale,
      `used the free deploy reserves to place ${count} reserve ${count === 1 ? "army" : "armies"} in ${space}.`,
      `使用免费部署预备军，在${space}放置 ${count} 个预备军。`,
    );
  },

  gwBonusImpulseSkipped: (entry, locale) => text(locale,
    `${sideLabel(entry.args?.side, locale)} passes its bonus impulse.`,
    `${sideLabel(entry.args?.side, locale)}跳过本次奖励行动轮。`,
  ),
  gwBonusImpulse: (entry, locale) => {
    const side = sideLabel(entry.args?.side, locale);
    if (entry.args?.reason === "elimination") return text(locale,
      `${side} gains a bonus impulse in the eliminated player's slot.`,
      `${side}在被淘汰玩家的位置获得奖励行动轮。`,
    );
    return withActor(
      entry,
      locale,
      `gained a bonus impulse: the ${side} alliance is outnumbered.`,
      `获得奖励行动轮：${side} 同盟人数处于劣势。`,
    );
  },

  gwBonusImpulseRemoved: (entry, locale) => {
    if (entry.args?.reason === "neutralEntry") return withActor(entry, locale,
      "takes the earliest available initiative slot, replacing its bonus marker.",
      "进入最靠前的可用行动顺位，替换该位置的奖励标记。",
    );
    if (entry.args?.reason === "elimination") return text(locale,
      "Both alliances' bonus impulses are removed and the initiative track closes up.",
      "移除双方联盟的奖励行动轮标记，并前移行动顺位以填补空位。",
    );
    return withActor(
      entry,
      locale,
      "lost its bonus impulse: the alliances are now equal in size.",
      "失去奖励行动轮：双方同盟人数现已相等。",
    );
  },

  gwBlockade: (entry, locale) => {
    const max = num(entry.args?.maxIndustry);
    const industry = num(entry.args?.industry);
    const reduced = bool(entry.args?.reduced);
    if (!reduced) {
      return withActor(
        entry,
        locale,
        `is blockaded; its maximum industry is already at the floor of ${max}.`,
        `被封锁；其工业上限已处于下限 ${max}。`,
      );
    }
    return withActor(
      entry,
      locale,
      `is blockaded: maximum industry drops to ${max} and current industry is ${industry}.`,
      `被封锁：工业上限降至 ${max}，当前工业为 ${industry}。`,
    );
  },

  gwColonialLoss: (entry, locale) => {
    const region = regionLabel(entry.args?.region, locale);
    if (bool(entry.args?.skip)) {
      return withActor(
        entry,
        locale,
        `had no unit left to lose in the ${region} colonial war.`,
        `在${region}殖民战争中已无单位可损失。`,
      );
    }
    const space = spaceName(entry.args?.space, locale);
    const eliminated = bool(entry.args?.eliminated);
    const unit = unitKind(entry.args?.kind, locale);
    return withActor(
      entry,
      locale,
      eliminated
        ? `lost a ${unit} in ${space} to the ${region} colonial war.`
        : `took a step loss on a ${unit} in ${space} in the ${region} colonial war.`,
      eliminated
        ? `在${region}殖民战争中于${space}损失一个${unit}。`
        : `在${region}殖民战争中于${space}的一个${unit}承受一级损失。`,
    );
  },

  gwColonialTransfer: (entry, locale) => {
    const region = regionLabel(entry.args?.region, locale);
    if (bool(entry.args?.skip)) {
      return withActor(
        entry,
        locale,
        `found no unoccupied space it could take with a LoC in the ${region} colonial war.`,
        `未能在${region}殖民战争中找到可沿补给线取得的空置地区。`,
      );
    }
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `took control of ${space} in the ${region} colonial war.`,
      `在${region}殖民战争中取得${space}的控制权。`,
    );
  },

  gwColonialStability: (entry, locale) => {
    const delta = num(entry.args?.delta);
    const reason = reasonList(entry.args?.reason, locale);
    return withActor(
      entry,
      locale,
      `lost ${Math.abs(delta) === 1 ? "1 stability" : `${Math.abs(delta)} stability`}: ${reason}.`,
      `损失 ${Math.abs(delta)} 点稳定度：${reason}。`,
    );
  },

  gwColonialBonusCp: (entry, locale) => {
    const side = sideLabel(entry.args?.side, locale);
    const pool = num(entry.args?.pool);
    const lost = bool(entry.args?.lost);
    const recipients = powerList(entry.args?.recipients, locale);
    if (lost) {
      if (str(entry.args?.reason) === "disagreement") {
        return text(
          locale,
          `The ${side} alliance could not agree how to split its ${pool} colonial bonus CP; all are lost.`,
          `${side} 同盟无法就 ${pool} 点殖民奖励 CP 的分配达成一致；全部作废。`,
        );
      }
      return text(
        locale,
        `The ${side} alliance controls a colonial continent but all its members are blockaded; ${pool} bonus CP are lost.`,
        `${side} 同盟控制了一个殖民大陆，但其成员均被封锁；${pool} 点奖励 CP 作废。`,
      );
    }
    return text(
      locale,
      `The ${side} alliance controls a colonial continent: ${pool} bonus CP for ${recipients} next planning step.`,
      `${side} 同盟控制了一个殖民大陆：下个计划阶段 ${recipients} 获得 ${pool} 点奖励 CP。`,
    );
  },

  gwKeyLost: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const by = powerLabel(entry.args?.by, locale);
    const delta = num(entry.args?.stability);
    if (delta === 0) {
      return withActor(
        entry,
        locale,
        `lost ${space} to ${by} with no stability loss (Scorched Earth).`,
        `${space}被${by}夺取，未损失稳定度（焦土政策）。`,
      );
    }
    return withActor(
      entry,
      locale,
      `lost ${space} to ${by} and 1 stability.`,
      `${space}被${by}夺取，损失 1 点稳定度。`,
    );
  },

  gwKeyLossExempt: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const by = powerLabel(entry.args?.by, locale);
    return withActor(
      entry,
      locale,
      `lost ${space} to ${by} with no stability loss (Local Autonomy).`,
      `${space}被${by}夺取，未损失稳定度（地方自治）。`,
    );
  },

  gwKeyRecaptured: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `recaptured ${space} (+1 stability).`, `收复${space}（稳定度 +1）。`);
  },

  gwMajorEntry: (entry, locale) => {
    const major = powerLabel(entry.args?.major, locale);
    const side = sideLabel(entry.args?.side, locale);
    const entered = bool(entry.args?.entered);
    if (str(entry.args?.major) === "IT") {
      const roll = num(entry.args?.roll);
      // `from` is the box before the shift, `to` the one after (older logs carry only `box`).
      const from = allianceBoxLabel(entry.args?.from ?? entry.args?.box, locale);
      const to = allianceBoxLabel(entry.args?.to ?? entry.args?.box, locale);
      return withActor(
        entry,
        locale,
        entered
          ? `rolled ${roll} for ${major} (${from}): it shifts toward the ${side} alliance (${to}) and joins the war.`
          : `rolled ${roll} for ${major} (${from}): no effect.`,
        entered
          ? `为${major}掷出 ${roll}（${from}）：移向 ${side} 联盟（${to}）并参战。`
          : `为${major}掷出 ${roll}（${from}）：无效果。`,
      );
    }
    const box = str(entry.args?.box);
    return withActor(
      entry,
      locale,
      `shifted ${major} to ${allianceBoxLabel(box, locale)}${entered ? `; it joins the ${side} side` : ""}.`,
      `将${major}移至${allianceBoxLabel(box, locale)}${entered ? `，加入 ${side} 一方` : ""}。`,
    );
  },

  gwMajorEntryNone: (entry, locale) =>
    withActor(
      entry,
      locale,
      `could not bring Italy or the US into the war; Major Power Entry is removed${bool(entry.args?.drew) ? " and a replacement drawn" : ""}.`,
      `无法让意大利或美国参战；“大国参战”移出游戏${bool(entry.args?.drew) ? "并补抽一张" : ""}。`,
    ),

  gwAllyEntry: (entry, locale) => {
    const ally = powerLabel(entry.args?.ally, locale);
    const side = sideLabel(entry.args?.side, locale);
    return text(
      locale,
      `${ally} enters the Great War on the ${side} side.`,
      `${ally}加入大战，站在 ${side} 一方。`,
    );
  },

  gwMajorStability: (entry, locale) => {
    const major = powerLabel(entry.args?.major, locale);
    const delta = num(entry.args?.delta);
    const stability = num(entry.args?.stability);
    const space = spaceName(entry.args?.space, locale);
    const causes: Record<string, [string, string]> = {
      usArmyEliminated: ["a US army was eliminated", "一支美国集团军被消灭"],
      decisiveDefeat: [`a decisive defeat at ${space}`, `在${space}遭遇决定性失败`],
      northAtlantic: ["enemy ships in the North Atlantic", "北大西洋有敌方舰队"],
      homeKeyLost: [`the enemy occupied ${space}`, `敌军占领${space}`],
      homeKeyRetaken: [`${space} was retaken`, `收复${space}`],
    };
    const [en, zh] = causes[str(entry.args?.cause)] ?? [str(entry.args?.cause), str(entry.args?.cause)];
    const sign = delta > 0 ? `+${delta}` : String(delta);
    return text(
      locale,
      `${major} stability ${sign} (${en}); now ${stability}.`,
      `${major}稳定度 ${sign}（${zh}），现为 ${stability}。`,
    );
  },

  gwMajorSurrender: (entry, locale) => {
    const major = powerLabel(entry.args?.major, locale);
    const capital = str(entry.args?.reason) === "capital";
    return text(
      locale,
      `${major} surrenders${capital ? " after losing Rome" : " at 0 stability"}; its units are removed from play.`,
      `${major}${capital ? "因失去罗马" : "稳定度归零"}而投降，其单位全部移出游戏。`,
    );
  },

  gwItalyCapitalTaken: (entry, locale) => {
    const by = powerLabel(entry.args?.by, locale);
    return text(locale, `${by} takes Rome.`, `${by}攻占罗马。`);
  },

  // ------------------------------------------------------------------ limited war
  minorJoinedWar: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const side = sideLabel(entry.args?.side, locale);
    return withActor(
      entry,
      locale,
      `called ${minor} into the war on the ${side} side.`,
      `召唤${minor}参战，加入 ${side} 一方。`,
    );
  },

  minorAllyAsked: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const power = powerLabel(entry.args?.power, locale);
    const step = num(entry.args?.step);
    const CHOICES: Record<number, [string, string]> = {
      2: ["1st Choice", "第一选择"],
      3: ["2nd Choice", "第二选择"],
      4: ["3rd Choice", "第三选择"],
    };
    const [enWhere, zhWhere] = CHOICES[step] ?? ["", ""];
    if (step === 0) {
      return withActor(
        entry,
        locale,
        `asked ${power} whether it will fight for ${minor} or abandon it (13.4.1).`,
        `询问${power}是否愿意为${minor}作战，还是放弃它（13.4.1）。`,
      );
    }
    const enSource = bool(entry.args?.diplomacy) ? "diplomacy marker" : enWhere;
    const zhSource = bool(entry.args?.diplomacy) ? "外交标记" : zhWhere;
    // 13.4.2: the attacked minor asks for aid.  The entry is logged without a
    // player actor because the minor is not a Power, so name it as the subject.
    return text(
      locale,
      `${minor} asks ${power} to aid it (13.4.2, ${enSource || "table"}).`,
      `${minor}请求${power}援助（13.4.2，${zhSource || "表格"}）。`,
    );
  },

  minorAidRoll: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const order = powerList(entry.args?.order, locale);
    return text(
      locale,
      `Roll-off for ${minor}'s 13.4.3 alliance choice; the order is ${order}.`,
      `为${minor}的 13.4.3 联盟选择掷骰，顺序为 ${order}。`,
    );
  },

  minorAidGranted: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    return withActor(
      entry,
      locale,
      `answers ${minor}'s call for aid and gains its alliance (13.4.2).`,
      `响应${minor}的求援并获得其结盟（13.4.2）。`,
    );
  },

  minorAbandoned: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    const from = allianceBoxLabel(entry.args?.from, locale);
    const to = allianceBoxLabel(entry.args?.to, locale);
    const stability = Math.abs(num(entry.args?.stability));
    const italy = num(entry.args?.italyInfluence);
    // 13.4.1's Italy clause now writes to Italy's own typed MPIT column
    // (8.5); the dedicated `italyMpitGained` entry records the counter delta.
    const extra = italy > 0
      ? text(
          locale,
          ` Italy gains +${italy} neutral influence on its MPIT (13.4.1).`,
          ` 意大利在其 MPIT 上获得 ${italy} 点中立影响力（13.4.1）。`,
        )
      : "";
    return withActor(
      entry,
      locale,
      `abandons ${minor}: -${stability} stability and the alliance chit shifts from ${from} to ${to} (13.4.1).${extra}`,
      `放弃${minor}：稳定度 -${stability}，联盟标记从${from}移至${to}（13.4.1）。${extra}`,
    );
  },

  // Rules 13.4.1 / 8.5: neutral influence added to Italy's own MPIT column.
  italyMpitGained: (entry, locale) => {
    const track = str(entry.args?.track);
    const side = track === "te" ? "Triple Entente" : track === "ta" ? "Triple Alliance" : "neutral";
    const sideZh = track === "te" ? "协约国" : track === "ta" ? "同盟国" : "中立";
    const amount = num(entry.args?.amount);
    const total = num(entry.args?.total);
    const reason = str(entry.args?.reason);
    const cause = reason === "abandoned"
      ? text(locale, "a player abandoned Italy (13.4.1)", "有玩家放弃了意大利（13.4.1）")
      : text(locale, "players refused to aid Italy (13.4.1)", "多名玩家拒绝援助意大利（13.4.1）");
    return text(
      locale,
      `Italy's MPIT gains +${amount} ${side} influence (${cause}); its ${side} influence is now ${total}.`,
      `意大利 MPIT 获得 +${amount} 点${sideZh}影响力（${cause}）；其${sideZh}影响力现为 ${total}。`,
    );
  },

  // Rules 8.5/8.6: the unified Italy's own end-phase alliance resolution.
  italyAllianceResolution: (entry, locale) => {
    const te = num(entry.args?.te);
    const ta = num(entry.args?.ta);
    const neutral = num(entry.args?.neutral);
    const direction = str(entry.args?.direction);
    const directionLabel = direction === "te" ? "Triple Entente" : direction === "ta" ? "Triple Alliance" : "neutrality";
    const directionZh = direction === "te" ? "协约国" : direction === "ta" ? "同盟国" : "中立";
    const steps = num(entry.args?.steps);
    const from = allianceBoxLabel(entry.args?.from, locale);
    const to = allianceBoxLabel(entry.args?.to, locale);
    const blocked = bool(entry.args?.blocked)
      ? text(locale, " (stopped at the track end)", "（在轨道端点停止）")
      : "";
    return text(
      locale,
      `Italy resolves its alliance: TE ${te} vs TA ${ta} vs neutral ${neutral}, shifting ${steps} ${stepWord(steps)} toward ${directionLabel} from ${from} to ${to}${blocked}.`,
      `意大利结算其联盟：协约国 ${te} 对同盟国 ${ta} 对中立 ${neutral}，向${directionZh}移动 ${steps} 步，从${from}到${to}${blocked}。`,
    );
  },

  minorAidForbidden: (entry, locale) => {
    const minor = minorLabel(entry.args?.minor, locale);
    return withActor(
      entry,
      locale,
      `forbids other players from joining the war; ${minor} defends alone (13.4.2).`,
      `禁止其他玩家参战；${minor}独自防守（13.4.2）。`,
    );
  },

  minorUnopposed: (entry, locale) => {
    const minor = minorLabel(entry.args?.target, locale);
    return withActor(
      entry,
      locale,
      `declares war on ${minor}; no player aids it, so the declaration proceeds unopposed (13.4.2).`,
      `向${minor}宣战；无人援助，宣战照常进行（13.4.2）。`,
    );
  },

  warSurrender: (entry, locale) => {
    const attacker = powerLabel(entry.args?.attacker, locale);
    switch (entry.args?.result) {
      case "offered":
        return withActor(entry, locale, "offers to surrender; the defending primary decides (15.5).", "提出投降，等待主要防守方决定（15.5）。");
      case "accepted":
        return withActor(entry, locale, `accepts ${attacker}'s surrender and wins a major victory (15.5).`, `接受${attacker}投降，取得重大胜利（15.5）。`);
      case "refused":
        return withActor(entry, locale, `refuses ${attacker}'s surrender; the war continues (15.5).`, `拒绝${attacker}投降，战争继续（15.5）。`);
      default:
        return withActor(entry, locale, "surrenders; proceed to the victory step.", "投降，进入胜利结算步骤。");
    }
  },

  warVictory: (entry, locale) => {
    const kind = str(entry.args?.kind);
    const treaties = num(entry.args?.treaties);
    const victor = victorLabel(entry.args?.victor, locale);
    if (kind === "whitePeace") {
      return text(
        locale,
        `The war ends in a white peace (${treaties} treaty ${treaties === 1 ? "option" : "options"}).`,
        `战争以白和结束（${treaties} 个条约选项）。`,
      );
    }
    // Rule 15.4.2: an unaided non-player defender can win (the attacker
    // surrenders) but has no player log actor and imposes no treaty options.
    if (entry.power === undefined && str(entry.args?.victor) === "defender") {
      return text(
        locale,
        `The non-player defender wins a ${victoryKindLabel(kind, locale)} victory (${treaties} treaty ${
          treaties === 1 ? "option" : "options"
        }).`,
        `非玩家防守方取得${victoryKindLabel(kind, locale)}胜利（${treaties} 个条约选项）。`,
      );
    }
    // Legacy: every other actor-less classification (white peace with several
    // knockouts) reads as a white peace, as before.
    if (entry.power === undefined) {
      return text(
        locale,
        `The war ends in a white peace (${treaties} treaty ${treaties === 1 ? "option" : "options"}).`,
        `战争以白和结束（${treaties} 个条约选项）。`,
      );
    }
    const label = victoryKindLabel(kind, locale);
    return withActor(
      entry,
      locale,
      `won a ${label} victory (${treaties} treaty ${treaties === 1 ? "option" : "options"}; ${victor}).`,
      `取得${label}胜利（${treaties} 个条约选项；${victor}）。`,
    );
  },

  warWinStability: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `won the war declared with ${card} and gained 1 stability.`,
      `赢得以${card}宣战的战争，获得 1 点稳定度。`,
    );
  },

  harshTermsShift: (entry, locale) => {
    const from = allianceBoxLabel(entry.args?.from, locale);
    const to = allianceBoxLabel(entry.args?.to, locale);
    const opponent = powerLabel(entry.args?.opponent, locale);
    const roll = entry.args?.roll;
    const rolled = typeof roll === "number" ? text(locale, ` (die ${roll})`, `（掷骰 ${roll}）`) : "";
    const blocked = bool(entry.args?.blocked)
      ? text(locale, "; the three-player alliance limit blocks the shift", "；因同盟三名玩家上限而无法移动")
      : "";
    return withActor(
      entry,
      locale,
      `resolves harsh terms against ${opponent}: ${from} → ${to}${rolled}${blocked} (8.3).`,
      `结算与${opponent}之间的苛刻条款：${from} → ${to}${rolled}${blocked}（8.3）。`,
    );
  },

  treatyApplied: (entry, locale) => {
    const option = str(entry.args?.option);
    const spaces = spaceList(entry.args?.spaces, locale);
    const target = powerLabel(entry.args?.target, locale);
    const minor = minorLabel(entry.args?.minor, locale);
    const hasTarget = str(entry.args?.target) !== "";
    // Rule 16.2: a concession may be awarded to an ally, including an
    // independent minor power, instead of the primary belligerent.
    const awardedToAlly = str(entry.args?.allocatedTo) === "ally";
    const rawBeneficiary = str(entry.args?.beneficiary);
    const beneficiary = rawBeneficiary === ""
      ? ""
      : (POWER_DEFS as Record<string, unknown>)[rawBeneficiary] !== undefined
        ? powerLabel(rawBeneficiary, locale)
        : minorLabel(rawBeneficiary, locale);
    const recipientEn = awardedToAlly && beneficiary !== "" ? ` to ${beneficiary}` : "";
    const recipientZh = awardedToAlly && beneficiary !== "" ? `，交给${beneficiary}` : "";
    switch (option) {
      case "territorialCession":
        return withActor(
          entry,
          locale,
          `took ${spaces} by territorial cession${recipientEn}.`,
          `通过领土割让取得${spaces}${recipientZh}。`,
        );
      case "realignment":
        return withActor(
          entry,
          locale,
          `realigned ${minor} to its side.`,
          `将${minor}重新结盟至己方。`,
        );
      case "warReparations":
        return withActor(
          entry,
          locale,
          hasTarget ? `took war reparations from ${target}${recipientEn}.` : "took war reparations.",
          hasTarget ? `向${target}索取战争赔款${recipientZh}。` : "索取战争赔款。",
        );
      case "righteousDefense":
        if (entry.args?.righteousMode === "liberate") {
          return withActor(entry, locale,
            `liberated ${minor} in ${spaces} and gained its alliance under righteous defense.`,
            `以正义防御解放${spaces}的${nationalityLabel(str(entry.args?.nationality), "zh_CN")}民族，并立即与其结盟。`);
        }
        return withActor(
          entry,
          locale,
          `took ${spaces} under righteous defense${recipientEn}.`,
          `以正义防御取得${spaces}${recipientZh}。`,
        );
      case "colonialCession":
        return withActor(
          entry,
          locale,
          `took ${spaces} by colonial cession${recipientEn}.`,
          `通过殖民地割让取得${spaces}${recipientZh}。`,
        );
      default:
        return withActor(
          entry,
          locale,
          `applied the treaty option ${treatyOptionLabel(option, locale)}.`,
          `执行条约选项：${treatyOptionLabel(option, locale)}。`,
        );
    }
  },

  warSettlementIssues: (entry, locale) => {
    const issues = list(entry.args?.issues);
    const rendered = issues.length === 0
      ? text(locale, "an unspecified issue", "未指明的问题")
      : issues.map((issue) => settlementIssueLabel(issue, locale)).join(locale === "zh_CN" ? "；" : "; ");
    return text(
      locale,
      `The war settlement reported issues: ${rendered}.`,
      `战争结算报告了问题：${rendered}。`,
    );
  },

  warEnded: (entry, locale) => {
    const victor = str(entry.args?.victor);
    const loserId = str(entry.args?.loser);
    const loser = loserId === "" ? "" : powerLabel(loserId, locale);
    const major = bool(entry.args?.major);
    const truceTurns = num(entry.args?.truceTurns);
    const reserves = num(entry.args?.reserves);
    const detailsEn: string[] = [];
    const detailsZh: string[] = [];
    if (truceTurns > 0) {
      detailsEn.push(`${truceTurns}-turn truce`);
      detailsZh.push(`停战 ${truceTurns} 回合`);
    }
    if (reserves > 0) {
      detailsEn.push(`${reserves} reserve ${unitWord(reserves)} returned`);
      detailsZh.push(`归还 ${reserves} 个预备军单位`);
    }
    const suffixEn = detailsEn.length === 0 ? "" : ` (${detailsEn.join("; ")})`;
    const suffixZh = detailsZh.length === 0 ? "" : `（${detailsZh.join("；")}）`;
    if (victor === "whitePeace") {
      if (loser === "") {
        return text(locale, `The war ends in a white peace${suffixEn}.`, `战争以白和结束${suffixZh}。`);
      }
      return withActor(
        entry,
        locale,
        `made a white peace with ${loser}${suffixEn}.`,
        `与${loser}白和${suffixZh}。`,
      );
    }
    if (loser !== "") {
      return withActor(
        entry,
        locale,
        `defeated ${loser}${major ? " decisively" : ""} and ended the war${suffixEn}.`,
        `击败${loser}${major ? "（决定性胜利）" : ""}，结束战争${suffixZh}。`,
      );
    }
    return withActor(
      entry,
      locale,
      `won the war${major ? " decisively" : ""}${suffixEn}.`,
      `赢得战争${major ? "（决定性胜利）" : ""}${suffixZh}。`,
    );
  },

  // 14.0: a joining ally plays a card whose CP funds its public war budget, so the
  // card is named (13.7's `warBudgetCard` reads the same way). A save or an older
  // fixture without the card keeps the short sentence.
  allyJoinedWar: (entry, locale) => {
    const ally = powerLabel(entry.args?.ally, locale);
    const card = cardLabel(entry.args?.card, locale);
    const cp = CARD_BY_ID[str(entry.args?.card)]?.cp;
    const named = str(entry.args?.card) !== "" && cp !== undefined;
    if (bool(entry.args?.neutralVolunteer)) {
      return named
        ? withActor(entry, locale, `volunteered for the defending side with ${card} (+${cp} CP).`, `以 ${card} 志愿参加防守方（+${cp} CP）。`)
        : withActor(entry, locale, "volunteered for the defending side.", "志愿参加防守方。");
    }
    return named
      ? withActor(entry, locale, `called ${ally} into the war with ${card} (+${cp} CP).`, `召唤${ally}参战，打出 ${card}（+${cp} CP）。`)
      : withActor(entry, locale, `called ${ally} into the war.`, `召唤${ally}参战。`);
  },

  // ------------------------------------------------------------------ card economy / MPIT
  responsePlayed: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `played response card ${card}.`, `打出响应牌 ${card}。`);
  },

  saveCard: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    if (bool(entry.args?.saved)) {
      return withActor(entry, locale, `saved ${card} for the end of turn.`, `保留 ${card} 至回合结束。`);
    }
    return withActor(entry, locale, `stopped saving ${card}.`, `取消保留 ${card}。`);
  },

  // 9.1.3's private reservation: the table only learns that a response was
  // reserved (never which card), so an opponent's line names no card.
  reservedResponse: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale,
      `reserved ${card} for its printed window.`,
      `预约了 ${card}，在卡面窗口自动打出。`);
  },

  cancelReservedResponse: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `cancelled the reservation on ${card}.`, `取消了 ${card} 的预约。`);
  },

  mpitPlaced: (entry, locale) => {
    const target = powerLabel(entry.args?.target, locale);
    const track = trackLabel(entry.args?.track, locale);
    return withActor(
      entry,
      locale,
      `placed MPIT influence on ${target} (${track}).`,
      `在${target}的 MPIT 上放置影响力（${track}）。`,
    );
  },

  // A019 Skilled Diplomats allocates its printed CP one marker at a time.
  mpitInfluenceAllocated: (entry, locale) => {
    const target = powerLabel(entry.args?.target, locale);
    const track = trackLabel(entry.args?.track, locale);
    return withActor(
      entry,
      locale,
      `spent a CP of influence on ${target} (${track}).`,
      `花费 1 CP 影响力：${target}（${track}）。`,
    );
  },

  // A86 Boer Wars: 12.11.2's special 11+ counter.
  boerWars: (entry, locale) => {
    const where = spaceName(str(entry.args?.space), locale);
    return withActor(
      entry,
      locale,
      `placed the Boer pacification marker in ${where} (pacified on 11+).`,
      `在${where}放置布尔绥靖标记（需掷 11+ 才能绥靖）。`,
    );
  },

  // A25 Divide and Conquer: the card chooses a space instead of defaulting.
  divideAndConquer: (entry, locale) => {
    const mode = str(entry.args?.mode);
    const where = spaceName(str(entry.args?.space), locale);
    if (mode === "egypt") {
      return withActor(
        entry,
        locale,
        "used Divide and Conquer to eliminate the Egyptian army; all Egyptian spaces reverted to Ottoman control.",
        "使用“分而治之”消灭埃及军队；所有埃及空间回归奥斯曼控制。",
      );
    }
    return withActor(
      entry,
      locale,
      mode === "pacify"
        ? `used Divide and Conquer to add 2 to the pacification value in ${where} and roll.`
        : `used Divide and Conquer to eliminate the rebels in ${where} and attempt pacification.`,
      mode === "pacify"
        ? `使用“分而治之”在${where}增加 2 点绥靖值并掷骰。`
        : `使用“分而治之”消灭${where}的叛军并尝试绥靖。`,
    );
  },

  // OT-11 Modernization: the 12.13.1 offer round.
  modernizationOffered: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `offered ${card} to the Ottomans (${str(entry.args?.cp)} CP).`,
      `向奥斯曼提供 ${card}（${str(entry.args?.cp)} CP）。`,
    );
  },

  modernizationAccepted: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const from = powerLabel(entry.args?.from, locale);
    return withActor(
      entry,
      locale,
      `placed ${card} from ${from} into Ottoman industrialization; ${from} draws a card.`,
      `将${from}的 ${card} 放入奥斯曼工业化区；${from} 抽 1 张牌。`,
    );
  },

  modernizationNoOffer: (entry, locale) =>
    withActor(
      entry,
      locale,
      "received no industrialization card and used Modernization for 3 CP.",
      "未获赠工业化卡牌，将“现代化”当 3 CP 使用。",
    ),

  warManeuverStarted: (entry, locale) =>
    withActor(entry, locale, "started the war maneuver.", "开始战争机动。"),

  warDefenseSetupFinished: (entry, locale) =>
    withActor(entry, locale, "finished the defender's pre-maneuver decisions.", "完成机动前的防守方决策。"),

  warManeuverRefused: (entry, locale) =>
    str(entry.args?.reason) === "defender-setup-open"
      ? withActor(entry, locale, "cannot begin maneuver until the defender closes its setup choices.", "防守方完成准备决策前不能开始机动。")
      : withActor(entry, locale, "cannot advance the war past its aim and alliance steps: only the attacker opens the maneuver.", "只有进攻方可以宣布战争目标并开始机动。"),

  warDefenseRefused: (entry, locale) =>
    withActor(entry, locale,
      "cannot finish defense setup while the alliance shift is still open (8.2).",
      "同盟转换（8.2）尚未确定，不能完成防守准备。"),

  warPassRefused: (entry, locale) =>
    withActor(entry, locale, "cannot pass the war impulse now.", "当前无法战争停牌。"),

  warResolveRefused: (entry, locale) =>
    withActor(entry, locale, "cannot settle the war until every belligerent has passed.", "所有参战方停牌后才能结算战争。"),

  gwPoliticalPressureSatisfied: (entry, locale) => {
    const where = spaceName(str(entry.args?.space), locale);
    return withActor(entry, locale, `occupied ${where}, satisfying Political Pressure.`, `占领${where}，满足“政治压力”的攻击条件。`);
  },

  wartimeMoveRejected: (entry, locale) => {
    const kind = str(entry.args?.kind) === "rail" ? "rail move" : "march";
    const where = spaceName(str(entry.args?.to), locale);
    const reason = str(entry.args?.reason);
    const reasons: Record<string, [string, string]> = {
      "not-commanded": ["that unit is not yours to move", "该单位不归你指挥"],
      "not-land": ["only land units march or rail", "只有陆军可行军或铁路移动"],
      "no-origin": ["the unit is not on the map", "该单位不在地图上"],
      "same-space": ["the origin and destination are the same space", "起点与终点相同"],
      "no-connection": ["there is no land connection", "没有陆路连接"],
      "too-far": ["a march is one space, or two spaces on clear connections", "行军为 1 格；连接皆为通畅时可 2 格"],
      "enemy-units": ["the destination holds enemy land units or a fort", "目的地有敌方陆军或要塞"],
      "enemy-fort": ["the destination holds an enemy fort", "目的地有敌方要塞"],
      "neutral": ["a march may not enter neutral territory", "行军不能进入中立领土"],
      "rebel-stop": ["the march must stop in the rebel-held space", "行军必须在叛军控制的空间停下"],
      "trench-first-hop": ["leaving a trench battle space needs a friendly or trench first space", "离开堑壕战空间时首站须为友方或堑壕空间"],
      "naval-base": ["armies cannot enter naval bases", "陆军不能进入海军基地"],
      "no-rail-path": ["there is no friendly rail path", "没有友方铁路路径"],
      "rail-allowance": ["this power has already railed its allowance", "该势力本行动轮铁路额度已用完"],
    };
    const [en, zh] = reasons[reason] ?? ["the move is not legal", "该移动不合法"];
    return withActor(entry, locale, `could not ${kind} into ${where}: ${en}.`, `无法${kind === "rail move" ? "铁路移动" : "行军"}至${where}：${zh}。`);
  },

  wartimeMarch: (entry, locale) => {
    const to = spaceName(str(entry.args?.to), locale);
    return withActor(entry, locale, `marched an army into ${to}.`, `行军 1 支军团至${to}。`);
  },

  // 9.1.5: the mandatory response grants no CP but draws another card.
  impulsiveRuler: (entry, locale) =>
    withActor(entry, locale, "resolved Impulsive Ruler (no CP, one card drawn).", "结算“冲动的统治者”（不获得 CP，抽 1 张牌）。"),

  wartimeRail: (entry, locale) => {
    const to = spaceName(str(entry.args?.to), locale);
    return withActor(entry, locale, `railed an army into ${to}.`, `以铁路移动 1 支军团至${to}。`);
  },

  // ------------------------------------------- 33 national characteristics
  recruitRejected: (entry, locale) => {
    const kind = unitKind(entry.args?.kind, locale);
    const raw = str(entry.args?.space);
    const where = raw === "" ? "" : ` in ${spaceName(raw, locale)}`;
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not recruit ${article(kind)} ${kind}${where}: ${reasons}.`,
      `无法征募${kind}${raw === "" ? "" : `（${spaceName(raw, locale)}）`}：${reasons}。`,
    );
  },

  industrializeRejected: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const raw = str(entry.args?.reasons);
    const reasons = ieStringsFor(locale).playBlock[raw as PlayBlockReason] ?? reasonList(raw, locale);
    return withActor(
      entry,
      locale,
      `could not industrialize with ${card}: ${reasons}.`,
      `无法用 ${card} 进行工业化：${reasons}。`,
    );
  },

  eventNotPlayable: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const reason = str(entry.args?.reason) as PlayBlockReason;
    const reasonText = ieStringsFor(locale).playBlock[reason] ?? str(entry.args?.reason);
    return withActor(
      entry,
      locale,
      `could not play ${card} as an event: ${reasonText}`,
      `无法将 ${card} 作为事件打出：${reasonText}`,
    );
  },

  cardCpNotPlayable: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    const reason = str(entry.args?.reason) as PlayBlockReason;
    const reasonText = ieStringsFor(locale).playBlock[reason] ?? str(entry.args?.reason);
    return withActor(
      entry,
      locale,
      `could not play ${card} for CP: ${reasonText}`,
      `无法将 ${card} 作为 CP 打出：${reasonText}`,
    );
  },

  auActionRejected: (entry, locale) => {
    const action = auActionLabel(str(entry.args?.action), locale);
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not resolve the ${action} special action: ${reasons}.`,
      `无法执行 ${action} 特殊行动：${reasons}。`,
    );
  },

  auRightsGranted: (entry, locale) => {
    const nationality = nationalityLabel(str(entry.args?.nationality), locale === "zh_CN" ? "zh_CN" : "en");
    return withActor(
      entry,
      locale,
      `granted rights to the ${nationality}.`,
      `授予${nationality}权利。`,
    );
  },

  auCitizenshipGranted: (entry, locale) => {
    const nationality = nationalityLabel(str(entry.args?.nationality), locale === "zh_CN" ? "zh_CN" : "en");
    return withActor(
      entry,
      locale,
      `granted the ${nationality} full citizenship.`,
      `授予${nationality}完整公民权。`,
    );
  },

  auCitizenshipRoll: (entry, locale) => {
    const nationality = nationalityLabel(str(entry.args?.nationality), locale === "zh_CN" ? "zh_CN" : "en");
    const roll = num(entry.args?.roll);
    const needed = num(entry.args?.needed);
    const success = entry.args?.success === true;
    return withActor(
      entry,
      locale,
      `rolled ${roll} (needed ${needed}) to grant the ${nationality} full citizenship: ${success ? "success" : "failure"}.`,
      `为${nationality}争取完整公民权掷出 ${roll}（需要 ${needed}）：${success ? "成功" : "失败"}。`,
    );
  },

  auIncorporated: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const minor = minorLabel(entry.args?.minor, locale);
    return withActor(entry, locale, `incorporated ${minor} at ${space}.`, `吞并了${space}的${minor}。`);
  },

  auUnstableDiscard: discardText(" to Unstable Situation", "（因不稳定局势）"),

  dualMonarchyAdded: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(entry, locale, `added ${card} to hand.`, `将 ${card} 加入手牌。`);
  },

  thirdRepublicCp: (entry, locale) => {
    const cp = num(entry.args?.cp);
    return withActor(
      entry,
      locale,
      `gained ${cp} free alliance-track CP as the Third Republic.`,
      `作为第三共和国获得 ${cp} 点免费联盟轨道 CP。`,
    );
  },

  zouaveRebuilt: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const free = entry.args?.free === true;
    return withActor(
      entry,
      locale,
      `rebuilt the Zouaves at ${space}${free ? " for free" : " for 1 CP"}.`,
      `在${space}重建祖阿夫${free ? "（免费）" : "（花费 1 CP）"}。`,
    );
  },

  zouaveRebuildRejected: (entry, locale) => {
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(entry, locale, `could not rebuild the Zouaves: ${reasons}.`, `无法重建祖阿夫：${reasons}。`);
  },

  tsrrRail: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(
      entry,
      locale,
      `railed one army along the Trans-Siberian Railroad from ${from} to ${to}.`,
      `沿西伯利亚铁路将 1 个军团从${from}运至${to}。`,
    );
  },

  tsrrRailRejected: (entry, locale) => {
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not use the Trans-Siberian Railroad: ${reasons}.`,
      `无法使用西伯利亚铁路：${reasons}。`,
    );
  },

  jihadMarkersGained: (entry, locale) => {
    const markers = num(entry.args?.markers);
    const total = num(entry.args?.total);
    return withActor(
      entry,
      locale,
      `gained ${markers} Jihad markers (${total} total).`,
      `获得 ${markers} 个圣战标记（共 ${total} 个）。`,
    );
  },

  jihadRejected: (entry, locale) => {
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(entry, locale, `could not use a Jihad marker: ${reasons}.`, `无法使用圣战标记：${reasons}。`);
  },

  jihadUsed: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const opponent = powerLabel(entry.args?.opponent, locale);
    const markers = num(entry.args?.markers);
    return withActor(
      entry,
      locale,
      `spent a Jihad marker at ${space}: ${opponent} -1 (${markers} left).`,
      `在${space}弃置 1 个圣战标记：${opponent} -1（剩余 ${markers} 个）。`,
    );
  },

  jihadDiscarded: (entry, locale) => {
    const markers = num(entry.args?.markers);
    return withActor(
      entry,
      locale,
      `discarded ${markers} Jihad markers at the end of the war.`,
      `战争结束时弃置 ${markers} 个圣战标记。`,
    );
  },

  secondRome: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `took control of ${space} under The Second Rome.`,
      `依据“第二罗马”取得${space}的控制权。`,
    );
  },

  secondRomeVp: (entry, locale) => {
    const vp = num(entry.args?.vp);
    return withActor(
      entry,
      locale,
      `controlled Istanbul at the start of the Great War and scored ${vp} VPs under The Second Rome.`,
      `在大战开始时控制伊斯坦布尔，依据“第二罗马”获得 ${vp} VP。`,
    );
  },

  // ------------------------------------------------------------------ rule 14.0 consent
  // Rule 14.2.1 / the UK home card.
  balanceOfPower: (entry, locale) => {
    const defender = nonPlayerLabel(entry.args?.defender, locale);
    const navalBase = str(entry.args?.navalBase);
    switch (str(entry.args?.result)) {
      case "accepted":
        return withActor(
          entry,
          locale,
          `played Balance of Power: ${defender} agreed and the UK became the primary defender` +
            `${navalBase === "" ? "" : `, taking control of ${spaceName(navalBase, locale)}`}.`,
          `打出“势力均衡”：${defender}同意，英国成为主要防守方` +
            `${navalBase === "" ? "" : `，并取得${spaceName(navalBase, locale)}的控制权`}。`,
        );
      case "declined":
        return withActor(
          entry,
          locale,
          `played Balance of Power: ${defender} declined, so the UK drew a card.`,
          `打出“势力均衡”：${defender}拒绝，英国抽 1 张牌。`,
        );
      default:
        return withActor(
          entry,
          locale,
          `played Balance of Power and offered to become the primary defender on ${defender}'s side.`,
          `打出“势力均衡”，提出成为${defender}一方的主要防守方。`,
        );
    }
  },

  allyCalledToWar: (entry, locale) => {
    const ally = powerLabel(entry.args?.ally, locale);
    if (bool(entry.args?.statusQuo)) {
      return withActor(
        entry,
        locale,
        `invoked Maintaining the Status Quo to invite neutral ${ally} into the war.`,
        `援引“维持现状”，邀请中立的${ally}参战。`,
      );
    }
    return withActor(entry, locale, `called ${ally} to join the war.`, `召唤${ally}参战。`);
  },

  allyRefusedWar: (entry, locale) => {
    const caller = powerLabel(entry.args?.caller, locale);
    if (bool(entry.args?.exemptForTruce)) {
      return withActor(entry, locale, `refused ${caller}'s call (existing truce, no penalty).`, `拒绝${caller}的召唤（已有停战，无惩罚）。`);
    }
    const stability = num(entry.args?.stability);
    const influence = num(entry.args?.neutralInfluence);
    const parts: string[] = [];
    if (stability !== 0) parts.push(locale === "zh_CN" ? `稳定 ${stability}` : `${stability} stability`);
    if (influence !== 0) parts.push(locale === "zh_CN" ? `${influence} 中立影响力` : `${influence} neutral influence`);
    const penalty = parts.length > 0 ? parts.join(locale === "zh_CN" ? "、" : ", ") : (locale === "zh_CN" ? "无额外惩罚" : "no further penalty");
    return withActor(entry, locale, `refused ${caller}'s call to war (${penalty}).`, `拒绝${caller}的参战召唤（${penalty}）。`);
  },

  // ------------------------------------------------------------------ rule 17.0 free actions
  demobilizationFreeAction: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    if (entry.args?.action === "naval") {
      return withActor(entry, locale, `used the free post-war naval move from ${from} to ${to}.`, `使用战后免费海军移动：${from} → ${to}。`);
    }
    return withActor(entry, locale, `used the free post-war redeployment from ${from} to ${to}.`, `使用战后免费重新部署：${from} → ${to}。`);
  },

  demobilizationFreeActionSkipped: (entry, locale) => {
    const reason = str(entry.args?.reason);
    const reasonText = reason === "eliminated"
      ? (locale === "zh_CN" ? "已消灭" : "eliminated")
      : (locale === "zh_CN" ? "没有合法行动" : "no legal action");
    return withActor(entry, locale, `skipped the post-war free actions (${reasonText}).`, `跳过战后免费行动（${reasonText}）。`);
  },

  demobilizationFreeActionsFinished: (entry, locale) => {
    const reason = str(entry.args?.reason);
    const reasonText = reason === "declined"
      ? (locale === "zh_CN" ? "玩家放弃" : "declined")
      : (locale === "zh_CN" ? "已完成" : "completed");
    return text(locale, `Demobilisation free actions finished (${reasonText}).`, `复员免费行动结束（${reasonText}）。`);
  },

  // ------------------------------------------------------------------ 5.5.3 / 5.6.2 upkeep
  brokenLocDisplaced: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const kind = unitKind(entry.args?.kind, locale);
    return withActor(entry, locale, `displaced a ${kind} with a broken LoC from ${from} to ${to}.`, `将补给线中断的${kind}从${from}转移至${to}。`);
  },

  impulseUpkeepLoss: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const kind = unitKind(entry.args?.kind, locale);
    const cause = str(entry.args?.cause);
    const causeEn = cause === "brokenLoc" ? "a broken LoC" : "overstacking";
    const causeZh = cause === "brokenLoc" ? "补给线中断" : "超堆叠";
    return withActor(
      entry,
      locale,
      `took one step loss on a ${kind} in ${space} at the start of the impulse (${causeEn}).`,
      `行动轮开始时，${space}的${kind}因${causeZh}承受 1 步损失。`,
    );
  },

  // ------------------------------------------------------------------ 5.1.3 / 5.1.5 / 5.1.6
  aloneEliteEliminated: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const kind = unitKind(entry.args?.kind, locale);
    const owner = str(entry.args?.owner);
    const ownerLabel = entry.power ? powerLabel(entry.power, locale) : minorLabel(owner, locale);
    return text(
      locale,
      `${ownerLabel}'s ${kind} was alone in ${space} and was eliminated (5.1.3).`,
      `${ownerLabel}的${kind}独自滞留于${space}，因而被消灭（5.1.3）。`,
    );
  },

  // ------------------------------------------------------------------ 18.6.3 loss coupling
  efLossCoupling: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const kind = unitKind(entry.args?.kind, locale);
    const owner = str(entry.args?.owner);
    const ownerLabel = entry.power ? powerLabel(entry.power, locale) : minorLabel(owner, locale);
    return text(
      locale,
      `${ownerLabel} lost a ${kind} in ${space} with the step loss on its army (18.6.3).`,
      `${ownerLabel}在${space}因军团承受步骤损失而同时损失了${kind}（18.6.3）。`,
    );
  },

  // ------------------------------------------------------------------ 5.7 general displacement
  unitDisplaced: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    // Prefer the counter's own kind (army / elite corps / …) so two units from
    // one space differ; the domain-only fallback still names the arm.
    const kind = entry.args?.unitKind !== undefined
      ? unitKind(entry.args?.unitKind, locale)
      : unitKind(entry.args?.kind, locale);
    const owner = str(entry.args?.owner);
    const ownerLabel = entry.power ? powerLabel(entry.power, locale) : minorLabel(owner, locale);
    if (bool(entry.args?.eliminated)) {
      return text(
        locale,
        `${ownerLabel} eliminated a ${kind} displaced from ${from}: no friendly controlled space with a LoC was available (5.7).`,
        `${ownerLabel}消灭了从${from}被转移的${kind}：没有可用的、有补给线的友方控制区（5.7）。`,
      );
    }
    return text(
      locale,
      `${ownerLabel} displaced a ${kind} from ${from} to ${to} (5.7).`,
      `${ownerLabel}将${kind}从${from}转移至${to}（5.7）。`,
    );
  },

  // ------------------------------------------------------------------ 22.5 Poland
  polishIndependence: (entry, locale) => {
    const spaces = num(entry.args?.spaces);
    const reserves = num(entry.args?.reserves);
    return text(
      locale,
      `Poland gained independence (${spaces} Polish space${spaces === 1 ? "" : "s"}); its 22.5 reserve armies holding box received ${reserves} reserve armies.`,
      `波兰独立（控制 ${spaces} 个波兰地区）；其 22.5 预备军存放区放入 ${reserves} 个预备军。`,
    );
  },

  deployedPolishReserve: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(
      entry,
      locale,
      `also deployed one Polish reserve army in ${space} (22.5).`,
      `额外在${space}部署了 1 个波兰预备军（22.5）。`,
    );
  },

  polishReserveReturned: (entry, locale) => {
    const count = num(entry.args?.count);
    return text(
      locale,
      `returned ${count} Polish reserve arm${count === 1 ? "y" : "ies"} to the Polish reserve armies holding box (22.5).`,
      `将 ${count} 个波兰预备军放回波兰预备军存放区（22.5）。`,
    );
  },

  polishRecruited: (entry, locale) => {
    const kind = str(entry.args?.kind);
    const label = kind === "reserveArmy" ? "reserve army" : kind === "eliteCorps" ? "elite corps" : "army";
    const cost = num(entry.args?.cost);
    const space = entry.args?.space ? spaceName(entry.args.space, locale) : "";
    const zhLabel = label === "army" ? "军团" : label === "reserve army" ? "预备军" : "精锐军";
    const upgrade = entry.args?.upgrade === true;
    return withActor(
      entry,
      locale,
      upgrade
        ? `flipped one reduced Polish ${label} to full strength for ${cost} CP (12.2/22.5).`
        : `built one Polish ${label}${space === "" ? "" : ` in ${space}`} for ${cost} CP (12.2/22.5).`,
      upgrade
        ? `支付 ${cost} CP，将 1 个减员的波兰${zhLabel}翻回满员（12.2/22.5）。`
        : `支付 ${cost} CP，在${space === "" ? "波兰" : space}建造 1 个波兰${zhLabel}（12.2/22.5）。`,
    );
  },

  homeCardSkipped: (entry, locale) =>
    withActor(
      entry,
      locale,
      "skips its home card this turn (Franco-Prussian War branch).",
      "本回合不选择本土牌（普法战争分支）。",
    ),

  homeCardRejected: (entry, locale) => {
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not select that home card: ${reasons}.`,
      `无法选择该本土牌：${reasons}。`,
    );
  },

  scenarioCardMissing: (entry, locale) => {
    // The scenario data names the card by its printed English title.
    const title = str(entry.args?.card);
    const zh = CARDS.actions.find((card) => card.title === title)?.titleZh ?? title;
    const shown = locale === "zh_CN" ? zh : title;
    return text(
      locale,
      `Scenario setup names the removed card "${shown}", which is not in the card data.`,
      `剧本设定要求移除的卡“${shown}”不在卡牌数据中。`,
    );
  },

  scenarioStarted: (entry, locale) => {
    // The stored name is the English print; a Chinese log names the scenario
    // from its own data so no English leaks into the line.
    const id = str(entry.args?.scenario);
    const def = (SCENARIOS as Record<string, {name: string; nameZh: string} | undefined>)[id];
    const name = locale === "zh_CN" ? def?.nameZh ?? str(entry.args?.name) : def?.name ?? str(entry.args?.name);
    const first = num(entry.args?.firstTurn);
    const last = num(entry.args?.lastTurn);
    const span = first === last ? `${first}` : `${first}-${last}`;
    return locale === "zh_CN" ? `${name}：第 ${span} 回合。` : `${name}: ${first === last ? "turn" : "turns"} ${span}.`;
  },

  goalDeckAdded: (entry, locale) => {
    const goal = str(entry.args?.goal);
    return withActor(entry, locale, `added ${goal} to the NG deck.`, `将 ${goal} 加入国家目标牌堆。`);
  },

  goalRemoved: (entry, locale) => {
    const goal = str(entry.args?.goal);
    const kept = str(entry.args?.kept);
    // A printed deck edit removes the card from the deck; the >3-NG rule
    // returns a held card to it.  They must not read the same.
    if (str(entry.args?.mode) === "deckEdit") {
      return withActor(
        entry,
        locale,
        `removed ${goal} from the NG deck and kept ${kept}.`,
        `将 ${goal} 从国家目标牌堆移除，保留 ${kept}。`,
      );
    }
    return withActor(
      entry,
      locale,
      `returned ${goal} to the NG deck and kept ${kept}.`,
      `将 ${goal} 放回国家目标牌堆，保留 ${kept}。`,
    );
  },

  francoPrussianConcession: (entry, locale) => {
    const geKeys = num(entry.args?.geKeys);
    const frKeys = num(entry.args?.frKeys);
    // A save recorded before the printed steps were logged carries only the two
    // key totals; the clauses are built from what the entry actually has.
    const hasSteps = entry.args?.geSpaces !== undefined;
    if (!hasSteps) {
      return withActor(
        entry,
        locale,
        `conceded the Franco-Prussian War: the printed adjustments leave GE ${geKeys} and FR ${frKeys} territorial keys.`,
        `放弃普法战争：按印刷调整后德国 ${geKeys} 个、法国 ${frKeys} 个领土关键区。`,
      );
    }
    const spaces = spaceList(entry.args?.geSpaces, locale);
    const minorArmies = num(entry.args?.geMinorArmies);
    const geEc = num(entry.args?.geEliteCorps);
    const geStepLoss = num(entry.args?.geStepLoss);
    const frDisplaced = num(entry.args?.frDisplaced);
    const frArmies = num(entry.args?.frArmies);
    const frEc = num(entry.args?.frEliteCorps);
    const truce = num(entry.args?.truce);
    const geBox = allianceBoxLabel(entry.args?.geBox, locale);
    const frBox = allianceBoxLabel(entry.args?.frBox, locale);
    const geMarker = num(entry.args?.geMarker);
    const frMarker = num(entry.args?.frMarker);
    const skipGe = bool(entry.args?.skipGeImpulse);
    const noHome = str(entry.args?.noHomeCard);
    const frMinusOne = bool(entry.args?.frMinusOne);

    // GE clause: the three keys and what was removed/weakened there.
    const geLosses: string[] = [];
    if (minorArmies > 0) geLosses.push(text(locale, `${minorArmies} minor armies`, `${minorArmies} 个小国军团`));
    if (geEc > 0) geLosses.push(text(locale, `${geEc} GE ECs`, `德国 ${geEc} 个精英军`));
    const geElim = geLosses.length > 0
      ? text(locale, ` and eliminates the ${geLosses.join(" and ")}`, `，消灭 ${geLosses.join("、")}`)
      : "";
    const geStep = geStepLoss > 0
      ? text(locale, " (one GE army takes a step loss)", "，1 个德国军团降一级")
      : "";
    const geClause = text(
      locale,
      `GE takes ${spaces}${geElim}${geStep}; GE has ${geKeys} territorial keys${geMarker > 0 ? ` and gains a +${geMarker} card marker` : ""}`,
      `德国取得${spaces}${geElim}${geStep}（关键区 ${geKeys}${geMarker > 0 ? `，+${geMarker} 抽牌标记` : ""}）`,
    );
    // FR clause.
    const frDisplace = frDisplaced > 0
      ? text(locale, ` displaces ${frDisplaced === 1 ? "1 unit" : `${frDisplaced} units`} from Alsace-Lorraine`, `转移在阿尔萨斯-洛林的 ${frDisplaced} 个单位`)
      : "";
    const frLosses: string[] = [];
    if (frArmies > 0) frLosses.push(text(locale, `${frArmies} armies`, `${frArmies} 个军团`));
    if (frEc > 0) frLosses.push(text(locale, `${frEc} EC`, `${frEc} 个精英军`));
    const frElim = frLosses.length > 0
      ? text(locale, ` and eliminates ${frLosses.join(" and ")}`, `，消灭 ${frLosses.join("、")}`)
      : "";
    const frClause = text(
      locale,
      `FR${frDisplace}${frElim}; FR has ${frKeys} territorial keys${frMarker < 0 ? ` and gains a ${frMarker} card marker` : ""}`,
      `法国${frDisplace}${frElim}（关键区 ${frKeys}${frMarker < 0 ? `，−${Math.abs(frMarker)} 抽牌标记` : ""}）`,
    );
    const truceClause = truce > 0
      ? text(locale, `the two powers gain a ${truce}-turn truce`, `双方停战 ${truce} 回合`)
      : "";
    const boxClause = text(
      locale,
      `GE enters the ${geBox} box and FR the ${frBox} box`,
      `德国进入${geBox}、法国进入${frBox}`,
    );
    const cardClause: string[] = [];
    if (noHome !== "") cardClause.push(text(locale, `${powerLabel(noHome, locale)} skips its home card`, `${powerLabel(noHome, locale)}不选本土牌`));
    if (frMinusOne) cardClause.push(text(locale, "FR draws one fewer card", "法国少抽 1 张"));
    const firstTurnClause = cardClause.length > 0
      ? text(locale, `on the first turn ${cardClause.join(" and ")}`, `首回合${cardClause.join("、")}`)
      : "";
    const impulseClause = skipGe
      ? text(locale, "GE's first impulse is skipped", "跳过德国的首个行动轮")
      : "";
    const clauses = [geClause, frClause, truceClause, boxClause, firstTurnClause, impulseClause].filter((part) => part !== "");
    return withActor(
      entry,
      locale,
      `conceded the Franco-Prussian War, applying the printed adjustments: ${clauses.join("; ")}.`,
      `放弃普法战争，按印刷调整结算：${clauses.join("；")}。`,
    );
  },

  francoPrussianFought: (entry, locale) =>
    withActor(entry, locale, "will fight the Franco-Prussian War.", "将进行普法战争。"),

  francoPrussianTrackMarker: (entry, locale) => {
    const turn = num(entry.args?.turn);
    const delta = num(entry.args?.delta);
    const markers = num(entry.args?.cardMarkers);
    return withActor(
      entry,
      locale,
      `applies the ${delta} card marker placed on turn ${turn} (now ${markers} card markers).`,
      `结算第 ${turn} 回合轨道上的 ${delta} 抽牌标记（当前 ${markers} 个抽牌标记）。`,
    );
  },

  offMapControlMarker: (entry, locale) => {
    const name = locale === "zh_CN"
      ? (str(entry.args?.nameZh) || str(entry.args?.name))
      : str(entry.args?.name);
    return withActor(
      entry,
      locale,
      `holds the off-map control marker ${name}.`,
      `持有离图控制标记${name}。`,
    );
  },

  gwBuildPointSpent: (entry, locale) => {
    const field = str(entry.args?.field);
    const remaining = num(entry.args?.remaining);
    const label = field === "stability" ? text(locale, "stability", "稳定度") : text(locale, "industry", "工业");
    return withActor(
      entry,
      locale,
      `spent a build point on ${label} (${remaining} left).`,
      `花费 1 点建设点提升${label}（剩余 ${remaining} 点）。`,
    );
  },

  altGwUnitsPlaced: (entry, locale) => {
    const count = num(entry.args?.count);
    return withActor(entry, locale, `placed ${count} printed units.`, `放置了 ${count} 个单位。`);
  },

  buildPointsGranted: (entry, locale) => {
    const points = num(entry.args?.points);
    return withActor(entry, locale, `receives ${points} build points.`, `获得 ${points} 点建设点。`);
  },

  altGwUncontrolledKeys: (entry, locale) => {
    const count = num(entry.args?.count);
    return text(
      locale,
      `Alternate setup: ${count} printed uncontrolled keys were claimed.`,
      `架空剧本开局：取得了 ${count} 个印刷的无人关键区。`,
    );
  },

  gwSetupControl: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `took control of ${space} during setup.`, `开局时取得 ${space} 的控制权。`);
  },

  gwSetupControlShortfall: (entry, locale) => {
    const region = str(entry.args?.region);
    const missing = num(entry.args?.missing);
    const label = region === "africa" ? text(locale, "Africa", "非洲") : text(locale, "Asia", "亚洲");
    return withActor(
      entry,
      locale,
      `could not trace a LoC to ${missing} more key(s) in ${label}.`,
      `在${label}还有 ${missing} 个关键区无法建立补给线。`,
    );
  },

  scenarioStartingWar: (entry, locale) => {
    const attacker = powerLabel(entry.args?.attacker, locale);
    const defender = nonPlayerLabel(entry.args?.defender, locale);
    const ally = str(entry.args?.ally);
    if (ally === "") {
      return text(locale, `${attacker} starts at war with ${defender}.`, `${attacker}开局即与${defender}交战。`);
    }
    const allyName = powerLabel(ally, locale);
    return text(
      locale,
      `${attacker} starts at war with ${defender} (allied to ${allyName}).`,
      `${attacker}开局即与${defender}交战（后者与${allyName}结盟）。`,
    );
  },

  nationalWillEc: (entry, locale) => {
    const space = str(entry.args?.space);
    if (space === "") return withActor(entry, locale, `gained an Elite Corps from the National Will Step.`, `在全国意志阶段获得 1 个精锐军。`);
    return withActor(
      entry,
      locale,
      `gained an Elite Corps attached to ${spaceName(space, locale)}.`,
      `获得 1 个精锐军，附着于 ${spaceName(space, locale)}。`,
    );
  },

  outbreakStabilityGrant: (entry, locale) =>
    withActor(
      entry,
      locale,
      "joined the Great War at 0 stability and gained 1 (25.4).",
      "以 0 稳定参战，获得 1 点稳定（25.4）。",
    ),

  boostReserveArmy: (entry, locale) =>
    withActor(
      entry,
      locale,
      "placed a bonus reserve army from a maxed-out track boost (25.6).",
      "因已满格的国家意志增益，放置一个奖励预备军（25.6）。",
    ),

  reserveArmyLimited: (entry, locale) =>
    withActor(
      entry,
      locale,
      "already holds every reserve army counter, so the gain is limited to the pool.",
      "已持有全部预备军棋子，获得数量受棋子上限限制。",
    ),

  nationalWillEcLimited: (entry, locale) =>
    withActor(
      entry,
      locale,
      "already holds every Elite Corps counter, so the National Will Step grants none.",
      "已持有全部精锐军棋子，全国意志阶段不再获得。",
    ),

  nationalWillEcUnhosted: (entry, locale) =>
    withActor(
      entry,
      locale,
      "has no reserve army in the holding box and no army on the map, so the National Will Elite Corps has no host (25.6).",
      "预备军盒中没有预备军、场上也没有军团，全国意志阶段的精锐军无处附着（25.6）。",
    ),

  pacificationRemoved: (_entry, locale) =>
    text(locale, "The National Will Step removes all pacification markers.", "全国意志阶段结束：移除全部镇压标记。"),

  goalDrawn: (entry, locale) => {
    const count = num(entry.args?.count);
    const kept = str(entry.args?.kept);
    return withActor(
      entry,
      locale,
      `drew ${count} National Goals and kept ${kept}.`,
      `抽取 ${count} 张国家目标，保留 ${kept}。`,
    );
  },

  // 2.4/20.11: the scenario's opening "draw 3, keep 1" answer.
  goalKept: (entry, locale) => {
    const goal = str(entry.args?.goal);
    const returned = num(entry.args?.returned);
    return withActor(
      entry,
      locale,
      `kept ${goal} as a starting National Goal and returned ${returned} to the NG deck.`,
      `保留 ${goal} 作为起始国家目标，其余 ${returned} 张放回国家目标牌堆。`,
    );
  },

  goalRemovalDeclined: (entry, locale) =>
    withActor(entry, locale, "kept both printed National Goals.", "保留了两张印刷国家目标。"),

  // 34.1: the bot NG batch dealt at the game end / GW start.
  botGoalsDrawn: (entry, locale) => {
    const count = num(entry.args?.count);
    const difficulty = difficultyLabel(entry.args?.difficulty, locale);
    return withActor(
      entry,
      locale,
      `drew ${count} National Goals for its ${difficulty} difficulty (34.1).`,
      `按${difficulty}难度抽取了 ${count} 张国家目标（34.1）。`,
    );
  },

  // 25.5: the outbreak top-up for a player who entered the GW with fewer than 3.
  outbreakGoalTopUp: (entry, locale) => {
    const goalId = str(entry.args?.goal);
    const goal = goalId ? goalLabel(goalId, locale) : (locale === "zh_CN" ? "一张国家目标" : "a National Goal");
    const hand = num(entry.args?.goals);
    const drawnCount = num(entry.args?.drawn);
    const drawnGoals = list(entry.args?.drawnGoals);
    const returned = list(entry.args?.returnedGoals);
    const round = num(entry.args?.round);
    const short = bool(entry.args?.short);
    if (drawnGoals.length === 0) {
      const returnedCount = Math.max(0, (drawnCount || 1) - 1);
      return withActor(
        entry,
        locale,
        `drew ${drawnCount || 1} National Goal${(drawnCount || 1) === 1 ? "" : "s"} in the 25.5 top-up and kept ${goal}${returnedCount > 0 ? ` (returned ${returnedCount} to the NG deck)` : ""}; ${hand}/3 in hand.`,
        `在 25.5 补抽中抽了 ${drawnCount || 1} 张国家目标并保留${goal}${returnedCount > 0 ? `（其余 ${returnedCount} 张放回国家目标牌堆）` : ""}；现有 ${hand}/3 张。`,
      );
    }
    const drawnText = drawnGoals.map((id) => goalLabel(id, locale)).join(locale === "zh_CN" ? "、" : ", ");
    const returnedText = returned.map((id) => goalLabel(id, locale)).join(locale === "zh_CN" ? "、" : ", ");
    const roundEn = round > 0 ? ` (round ${round})` : "";
    const roundZh = round > 0 ? `（第 ${round} 轮）` : "";
    const shortEn = short ? " (short draw: the NG deck ran out)" : "";
    const shortZh = short ? "（牌堆不足，只抽到部分）" : "";
    return withActor(
      entry,
      locale,
      `drew ${drawnText} in the 25.5 top-up${roundEn} and kept ${goal}; returned ${returnedText || "none"} to the NG deck (${hand}/3 in hand${shortEn}).`,
      `在 25.5 补抽${roundZh}中抽到 ${drawnText}，保留${goal}，将 ${returnedText || "无"}放回国家目标牌堆（现有 ${hand}/3 张${shortZh}）。`,
    );
  },

  outbreakGoalShortDeck: (entry, locale) => {
    const requested = num(entry.args?.requested);
    const available = num(entry.args?.available);
    return withActor(
      entry,
      locale,
      `drew only ${available} of ${requested} National Goals for the 25.5 top-up: the NG deck ran short.`,
      `25.5 补抽时国家目标牌堆不足，只抽到 ${available}/${requested} 张。`,
    );
  },

  outbreakGoalDeckEmpty: (entry, locale) =>
    withActor(
      entry,
      locale,
      "could not top up National Goals at the outbreak: the NG deck is empty (25.5).",
      "大战爆发补抽国家目标时牌堆已空，无法补抽（25.5）。",
    ),

  outbreakGoalsScored: (entry, locale) => {
    const goals = list(entry.args?.goals);
    const vps = list(entry.args?.vps);
    const lines = goals.map((goal, index) => `${goalLabel(goal, locale)} ${num(vps[index])} VP`);
    const goalsVp = num(entry.args?.goalsVp);
    const stability = num(entry.args?.stability);
    const total = num(entry.args?.total);
    return withActor(
      entry,
      locale,
      `revealed and scored outbreak National Goals: ${lines.join(", ")} (goals ${goalsVp} VP, stability ${signed(stability)} VP, total ${total} VP; 25.5).`,
      `公开并结算大战爆发国家目标：${lines.join("、")}（目标 ${goalsVp} VP，稳定度 ${signed(stability)} VP，合计 ${total} VP；25.5）。`,
    );
  },

  // 25.2.2: the outbreak's alliance formation.
  gwAllianceRoll: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const first = powerLabel(str(entry.args?.first) as never, locale);
    const second = powerLabel(str(entry.args?.second) as never, locale);
    return text(
      locale,
      `25.2.2: crisis die ${roll} makes ${first} and ${second} go to war.`,
      `25.2.2：危机掷骰 ${roll}，${first}与${second}开战。`,
    );
  },

  gwAllianceTarget: (entry, locale) => {
    const target = powerLabel(str(entry.args?.target) as never, locale);
    const side = str(entry.args?.side) === "te" ? text(locale, "the Triple Entente", "三国协约") : text(locale, "the Triple Alliance", "三国同盟");
    return text(
      locale,
      `25.2.2: the empty alliance declares war on ${target}, who joins ${side}.`,
      `25.2.2：空阵营向${target}宣战，${target}加入${side}。`,
    );
  },

  polishRecruitRejected: (entry, locale) => {
    const reasons = reasonList(entry.args?.reasons, locale);
    return withActor(
      entry,
      locale,
      `could not build a Polish unit: ${reasons}.`,
      `无法建造波兰单位：${reasons}。`,
    );
  },

  // ------------------------------------------------------------------ 19.10 amphibious / 19.1 interception
  amphibiousAssault: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const units = list(entry.args?.units).length;
    return withActor(entry, locale, `launched an amphibious assault from ${from} against ${to} (${units} units).`, `从${from}对${to}发动两栖登陆（${units} 个单位）。`);
  },

  amphibiousLanding: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const units = list(entry.args?.units).length;
    return withActor(entry, locale, `landed ${units} units from ${from} at ${to}.`, `将 ${units} 个单位从${from}登陆${to}。`);
  },

  portNavalDisplacement: (entry, locale) => {
    const port = spaceName(entry.args?.port, locale);
    const box = spaceName(entry.args?.box, locale);
    const ships = list(entry.args?.ships).length;
    if (bool(entry.args?.eliminated)) {
      return withActor(
        entry,
        locale,
        `eliminated ${ships} naval units displaced out of ${port}: no adjacent naval box was reachable (5.7 / 19.11).`,
        `消灭了从${port}被转移的 ${ships} 个海军单位：没有可用的相邻海域（5.7 / 19.11）。`,
      );
    }
    return withActor(
      entry,
      locale,
      `displaced ${ships} naval units out of the captured port ${port} into ${box} (19.11).`,
      `将 ${ships} 个海军单位从被占领的港口${port}转移至${box}（19.11）。`,
    );
  },

  portNavalBattle: (entry, locale) => {
    const port = spaceName(entry.args?.port, locale);
    const box = spaceName(entry.args?.box, locale);
    const ships = list(entry.args?.ships).length;
    return withActor(
      entry,
      locale,
      `attacked with the ${ships} naval units displaced from ${port} into ${box} (19.11).`,
      `以从${port}转移至${box}的 ${ships} 个海军单位发起攻击（19.11）。`,
    );
  },

  portNavalInterceptionWindow: (entry, locale) => {
    const port = spaceName(entry.args?.port, locale);
    const box = spaceName(entry.args?.box, locale);
    const ships = list(entry.args?.ships).length;
    return withActor(
      entry,
      locale,
      `gave the ports adjacent to ${box} a chance to intercept the ${ships} ships displaced from ${port} (19.11).`,
      `让相邻于${box}的港口有机会拦截从${port}转移的 ${ships} 艘舰船（19.11）。`,
    );
  },

  navalInterception: (entry, locale) => {
    const port = spaceName(entry.args?.port, locale);
    const box = spaceName(entry.args?.box, locale);
    const roll = num(entry.args?.roll);
    const drm = num(entry.args?.drm);
    const total = num(entry.args?.total);
    if (bool(entry.args?.success)) {
      return withActor(entry, locale, `intercepted the enemy fleet at ${box} (roll ${roll}+${drm}=${total}).`, `在${box}拦截敌方舰队（掷骰 ${roll}+${drm}=${total}）。`);
    }
    const reason = str(entry.args?.reason);
    const reasonText = reason === "noShips" ? (locale === "zh_CN" ? "港内无舰" : "no ships in port") : (locale === "zh_CN" ? "未成功" : "failed");
    return withActor(entry, locale, `failed to intercept from ${port} to ${box} (roll ${roll}+${drm}=${total}; ${reasonText}).`, `从${port}向${box}的拦截失败（掷骰 ${roll}+${drm}=${total}；${reasonText}）。`);
  },

  navalAvoidance: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const destination = spaceName(entry.args?.to, locale);
    const roll = num(entry.args?.roll);
    const drm = num(entry.args?.drm);
    const total = num(entry.args?.total);
    if (bool(entry.args?.success)) {
      return withActor(entry, locale, `avoided battle at ${space} by moving to ${destination} (roll ${roll}+${drm}=${total}).`, `在${space}避战并转移至${destination}（掷骰 ${roll}+${drm}=${total}）。`);
    }
    return withActor(entry, locale, `failed to avoid battle at ${space} (roll ${roll}+${drm}=${total}); the battle is fought with a -1 modifier.`, `在${space}避战失败（掷骰 ${roll}+${drm}=${total}）；战斗以 -1 修正进行。`);
  },

  navalContinuation: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const units = num(entry.args?.units);
    if (bool(entry.args?.stopped)) {
      return withActor(entry, locale, `stopped the interrupted naval movement at ${from}.`, `在${from}结束被中断的海军移动。`);
    }
    const to = spaceName(entry.args?.to, locale);
    return withActor(entry, locale, `finished the interrupted naval movement from ${from} to ${to} (${units} units).`, `完成被中断的海军移动：从${from}到${to}（${units}个单位）。`);
  },

  navalPortBoxChoice: (entry, locale) => {
    const port = spaceName(entry.args?.port, locale);
    const box = spaceName(entry.args?.box, locale);
    return withActor(entry, locale, `chose ${box} as the adjacent box for the port battle at ${port} (19.5).`, `为${port}的港口战斗选择${box}作为相邻海域（19.5）。`);
  },

  // 34.4.5: the bot's free start-of-maneuver redeployment.
  botFreeRedeploy: (entry, locale) => {
    const difficulty = entry.args?.difficulty === undefined ? "—" : difficultyLabel(entry.args?.difficulty, locale);
    const armies = entry.args?.armies ?? 0;
    const count = entry.args?.count ?? 0;
    return withActor(
      entry,
      locale,
      `redeployed ${count} of ${armies} armies for free at the start of the maneuver step (${difficulty}, 34.4.5).`,
      `机动阶段开始时免费重新部署了${count}支军队（共${armies}支，${difficulty}，34.4.5）。`,
    );
  },

  // 15.1: opposing fleets already sharing a box fight as the maneuver step opens.
  navalStartBattle: (entry, locale) => {
    const box = spaceName(entry.args?.box, locale);
    const defender = nonPlayerLabel(entry.args?.defender, locale);
    return withActor(
      entry,
      locale,
      `started the maneuver step with an immediate naval battle at ${box} against ${defender} (15.1).`,
      `机动阶段开始时在${box}立即与${defender}进行海战（15.1）。`,
    );
  },

  navalPortContinuation: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const units = num(entry.args?.units);
    if (bool(entry.args?.stopped)) {
      return withActor(entry, locale, `kept the winning fleet at sea at ${from} (19.8).`, `在${from}让获胜舰队留在海上（19.8）。`);
    }
    // A 19.8 split names every port its units moved to; a whole-force move
    // keeps the single `to` destination.
    const destinationList = typeof entry.args?.destinations === "string" && entry.args.destinations.length > 0
      ? entry.args.destinations.split(",").map((id) => spaceName(id, locale)).join(locale === "zh_CN" ? "、" : ", ")
      : null;
    if (destinationList !== null) {
      return withActor(
        entry,
        locale,
        `moved ${units} participating units into the friendly ports ${destinationList} after the naval battle at ${from} (19.8).`,
        `在${from}海战结束后将${units}个参战单位分入友方港口${destinationList}（19.8）。`,
      );
    }
    const to = spaceName(entry.args?.to, locale);
    return withActor(entry, locale, `moved ${units} participating units into the friendly port ${to} after the naval battle at ${from} (19.8).`, `在${from}海战结束后将${units}个参战单位移入友方港口${to}（19.8）。`);
  },

  mineRetreat: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const from = spaceName(entry.args?.from, locale);
    const hits = num(entry.args?.hits);
    const ignored = num(entry.args?.ignored);
    return withActor(entry, locale, `retreated from the minefield at ${space} after ${hits} hits, ignoring ${ignored} further mine hits (19.4).`, `在${space}的水雷区承受${hits}次命中后撤退，忽略其余${ignored}次水雷命中（19.4）。`);
  },

  combatRetreat: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(entry, locale, `retreated from the battle at ${space} to ${to}.`, `从${space}的战斗撤退至${to}。`);
  },

  dardanellesPassageRequested: (entry, locale) => {
    const controller = powerLabel(entry.args?.controller, locale);
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(entry, locale, `asked ${controller} for permission to pass the Dardanelles (${from} → ${to}).`, `请求${controller}允许通过达达尼尔海峡（${from} → ${to}）。`);
  },

  dardanellesPassage: (entry, locale) => {
    const requesting = powerLabel(entry.args?.requesting, locale);
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    if (bool(entry.args?.granted)) {
      return withActor(entry, locale, `granted ${requesting} permission to pass the Dardanelles (${from} → ${to}).`, `允许${requesting}通过达达尼尔海峡（${from} → ${to}）。`);
    }
    return withActor(entry, locale, `refused ${requesting} permission to pass the Dardanelles (${from} → ${to}).`, `拒绝${requesting}通过达达尼尔海峡（${from} → ${to}）。`);
  },

  easternAmbitionsRejected: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `could not use Eastern Ambitions on ${space}.`, `无法对${space}使用“东方野心”。`);
  },

  easternAmbitionsRevealed: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `revealed Eastern Ambitions and took control of ${space} (3 CP).`, `揭示“东方野心”并取得${space}的控制（3 CP）。`);
  },

  landUnitsCaughtInBox: (_entry, locale) => {
    return text(
      locale,
      "Land units caught alone in a naval box were eliminated (19.6.1).",
      "在海军海域中无舰队伴随的陆军被歼灭（19.6.1）。",
    );
  },

  denmarkPassageRequested: (entry, locale) => {
    const controller = powerLabel(entry.args?.controller, locale);
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    return withActor(entry, locale, `asked ${controller} to open the Danish straits (${from} → ${to}).`, `请求${controller}开放丹麦海峡（${from} → ${to}）。`);
  },

  denmarkPassage: (entry, locale) => {
    const requesting = powerLabel(entry.args?.requesting, locale);
    if (bool(entry.args?.granted)) {
      return withActor(entry, locale, `opened the Danish straits to ${requesting}.`, `向${requesting}开放丹麦海峡。`);
    }
    return withActor(entry, locale, `closed the Danish straits to ${requesting}.`, `对${requesting}关闭丹麦海峡。`);
  },

  // 32.5: player units immediately displace out of a rebel space when the GW
  // starts; the count keeps the automatic step visible.
  rebelDisplacement: (entry, locale) => {
    const count = num(entry.args?.count);
    return text(
      locale,
      `The Great War outbreak displaced ${count} unit${count === 1 ? "" : "s"} out of rebel-held spaces (32.5).`,
      `大战爆发时从叛乱空间移防了 ${count} 个单位（32.5）。`,
    );
  },

  // ------------------------------------------------------------------ 28.1 trenches
  trenchesPlaced: (entry, locale) => {
    const count = num(entry.args?.count);
    const turn = num(entry.args?.turn);
    return text(
      locale,
      `placed trenches on ${count} key spaces at the start of GW turn ${turn}.`,
      `在大战第 ${turn} 轮开始时，于 ${count} 个关键区放置战壕。`,
    );
  },

  trenchBattle: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const status = str(entry.args?.status);
    const statusEn = status === "attackerAdvantage" ? "attacker advantage" : status === "defenderAdvantage" ? "defender advantage" : "deadlock";
    const statusZh = status === "attackerAdvantage" ? "进攻方优势" : status === "defenderAdvantage" ? "防守方优势" : "僵局";
    return withActor(entry, locale, `resolved a trench battle at ${space}: the marker is now ${statusEn}.`, `在${space}进行战壕战：标记转为${statusZh}。`);
  },

  trenchBattleLifted: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return withActor(entry, locale, `lifted the trench battle marker at ${space}.`, `移除${space}的战壕战标记。`);
  },

  // ------------------------------------------------------------------ 33.2 India / UK characteristics
  indianArmyDisplaced: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const reason = str(entry.args?.reason);
    const reasonText = reason === "warEnd"
      ? (locale === "zh_CN" ? "战争结束时" : "at the end of the war")
      : (locale === "zh_CN" ? "回合结束时" : "at the end of the turn");
    return withActor(
      entry,
      locale,
      `displaced an Indian army from ${from} to ${to} ${reasonText}.`,
      `${reasonText}，将印度军团从${from}转移至${to}。`,
    );
  },

  indiaIndependence: (entry, locale) => {
    const displaced = num(entry.args?.displaced);
    const eliminated = num(entry.args?.eliminated);
    const kept = num(entry.args?.armiesKept);
    const removed = num(entry.args?.armiesEliminated);
    const fort = bool(entry.args?.fortRemoved);
    return text(
      locale,
      `India gained independence: ${displaced} units left India, ${eliminated} were eliminated, the UK keeps ${kept} Indian army (${removed} removed)${fort ? " and the Indian Fort is gone" : ""}. India can no longer be controlled.`,
      `印度独立：${displaced} 个单位离开印度，${eliminated} 个单位被消灭，英国保留 ${kept} 个印度军团（移除 ${removed} 个）${fort ? "，印度要塞被移除" : ""}。印度不再受任何玩家控制。`,
    );
  },

  indiaOccupationUnstable: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    return text(
      locale,
      `${space} is occupied by enemy forces: the Indian Stability marker is flipped to unstable (33.2.2).`,
      `${space}被敌军占领：印度稳定标记翻至不稳定面（33.2.2）。`,
    );
  },

  indiaMarkerRejected: (entry, locale) => {
    const space = spaceName(entry.args?.space, locale);
    const marker = str(entry.args?.marker);
    const markerText = marker === "influence"
      ? (locale === "zh_CN" ? "影响" : "influence")
      : marker === "diplomacy"
        ? (locale === "zh_CN" ? "外交" : "diplomacy")
        : marker === "ally"
          ? (locale === "zh_CN" ? "联盟" : "alliance")
          : (locale === "zh_CN" ? "控制" : "control");
    return withActor(
      entry,
      locale,
      `tried to place a ${markerText} marker in ${space}, but independent India cannot be controlled; the write was skipped (33.2.2).`,
      `试图在${space}放置${markerText}标记，但独立的印度不受控制；该写入已被跳过（33.2.2）。`,
    );
  },

  rapidDeployment: (entry, locale) => {
    const from = spaceName(entry.args?.from, locale);
    const to = spaceName(entry.args?.to, locale);
    const count = num(entry.args?.count);
    return withActor(
      entry,
      locale,
      `used Rapid Deployment for a free naval move from ${from} to ${to} (${count} units).`,
      `使用“快速部署”免费海军移动：${from} → ${to}（${count} 个单位）。`,
    );
  },

  joinYourCountrysArmy: (entry, locale) => {
    const armies = num(entry.args?.armies);
    return text(
      locale,
      `Join Your Country's Army!: ${armies} British armies were placed in London at full strength (no manpower).`,
      `“参军去吧！”：${armies} 个英国军团以满员状态放置在伦敦（不消耗人力）。`,
    );
  },

  joinYourCountrysArmyLimited: (entry, locale) => {
    const gained = num(entry.args?.gained);
    const placeable = num(entry.args?.placeable);
    return text(
      locale,
      `Join Your Country's Army!: gained ${gained} free armies but the 4.2 UK army counter pool left room for ${placeable}; the excess is not fielded.`,
      `“参军去吧！”：获得 ${gained} 个免费军团，但 4.2 英国军团棋子池只剩 ${placeable} 个空位；超出部分不予上场。`,
    );
  },

  // ------------------------------------------------------------------ card discard reasons
  auctionCardsRevealed: (entry, locale) => {
    const cards = list(entry.args?.cards).map((id) => cardLabel(id, locale));
    const auction = str(entry.args?.auction);
    const nameEn = auction === "morocco" ? "Moroccan Crisis" : "Urabi Revolt";
    const nameZh = auction === "morocco" ? "摩洛哥危机" : "阿拉比起义";
    const joined = cards.join(locale === "zh_CN" ? "、" : ", ");
    return text(
      locale,
      `${nameEn} auction resolved: the face-down cards were ${joined}.`,
      `${nameZh}拍卖结算：暗置打出的牌为${joined}。`,
    );
  },

  gwNonPlayerWarDeclared: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    const side = str(entry.args?.side) === "te"
      ? text(locale, "the Triple Entente", "协约国")
      : text(locale, "the Triple Alliance", "同盟国");
    const ally = powerLabel(entry.args?.ally, locale);
    return withActor(
      entry,
      locale,
      `declared war on ${target} (32.4); ${ally} places an alliance marker for ${side}.`,
      `向${target}宣战（32.4）；${ally}为${side}放置盟友标记。`,
    );
  },

  gwNonPlayerJoinAsked: (entry, locale) => {
    const neutral = nonPlayerLabel(entry.args?.neutral, locale);
    const target = nonPlayerLabel(entry.args?.target, locale);
    return text(
      locale,
      `${neutral} may join the war against ${target} (32.4).`,
      `${neutral}可以选择加入对${target}的战争（32.4）。`,
    );
  },

  gwNonPlayerJoin: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    const side = str(entry.args?.side) === "te"
      ? text(locale, "the Triple Entente", "协约国")
      : text(locale, "the Triple Alliance", "同盟国");
    return withActor(
      entry,
      locale,
      `joined ${side} against ${target} (32.4).`,
      `加入${side}，对抗${target}（32.4）。`,
    );
  },

  gwNonPlayerJoinBlocked: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    return withActor(
      entry,
      locale,
      `could not join the war against ${target} (alliance limit).`,
      `无法加入对${target}的战争（同盟人数限制）。`,
    );
  },

  gwNonPlayerStayOut: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    return withActor(
      entry,
      locale,
      `stayed neutral instead of joining the war against ${target} (32.4).`,
      `选择保持中立，没有加入对${target}的战争（32.4）。`,
    );
  },

  gwNonPlayerEliminated: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    const surrender = str(entry.args?.reason) === "30.2-surrender";
    return text(
      locale,
      surrender
        ? `${target} surrendered and leaves the Great War (30.2).`
        : `${target} lost all its troops and its home space(s); it is effectively eliminated from the war (30.2).`,
      surrender
        ? `${target}投降，退出大战（30.2）。`
        : `${target}损失全部部队且本土空间被占领，实际上已退出大战（30.2）。`,
    );
  },

  gwNonPlayerAllyInherited: (entry, locale) => {
    const target = nonPlayerLabel(entry.args?.target, locale);
    return withActor(
      entry,
      locale,
      `inherited the alliance marker of ${target} (30.1/30.2).`,
      `继承了${target}的盟友标记（30.1/30.2）。`,
    );
  },

  empireOfTheSun: (entry, locale) => {
    const card = cardLabel(entry.args?.card, locale);
    return withActor(
      entry,
      locale,
      `discarded ${card} to Japan's Empire of the Sun.`,
      `因“太阳帝国”弃置 ${card}。`,
    );
  },
  habsburgCardMarker: (entry, locale) => {
    const minors = spaceList(entry.args?.minors, locale);
    return withActor(
      entry,
      locale,
      `is allied with two German minor powers (${minors}) and gains a +1 card marker.`,
      `与两个德意志小国（${minors}）结盟，获得 +1 抽牌标记。`,
    );
  },

  godSaveBuilds: (entry, locale) => {
    const cp = num(entry.args?.cp);
    return withActor(
      entry,
      locale,
      `grants ${cp} CP for recruitment and construct-fort actions.`,
      `获得 ${cp} 点仅可用于征募和建造要塞的 CP。`,
    );
  },

  godSaveTsrr: (entry, locale) => {
    const roll = num(entry.args?.roll);
    const complete = entry.args?.complete === true;
    return withActor(
      entry,
      locale,
      complete
        ? `rolls ${roll} and completes the Trans-Siberian Railroad.`
        : `rolls ${roll} and fails to complete the Trans-Siberian Railroad.`,
      complete ? `掷出 ${roll}，西伯利亚铁路建成。` : `掷出 ${roll}，西伯利亚铁路未能建成。`,
    );
  },
};

/** Every engine log key understood by {@link logText}. */
export const LOG_TEXT_KEYS: readonly string[] = Object.freeze(Object.keys(FORMATTERS).sort());

const humanizeKey = (key: string): string => {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return spaced.replace(/^./, (first) => first.toUpperCase());
};

/**
 * Format one engine log entry: known keys return a translated sentence, an
 * unknown key a readable label rather than raw JSON.  Card markers are invisible
 * here, so callers wanting a string (exports, tests, `copy`) get one.
 */
export const logText = (entry: LogTextEntry, locale: LogLocale): string =>
  logSegments(entry, locale)
    .map((segment) => (segment.kind === "card" ? cardName(segment.id, locale) : segment.text))
    .join("");

/**
 * The same sentence as {@link logText}, split into text and cards so the board
 * renders each card segment as a control showing its CP and opening on click.
 * A sentence without a visible card yields one text segment.
 */
export const logSegments = (entry: LogTextEntry, locale: LogLocale): LogSegment[] => {
  const formatter = FORMATTERS[entry.key];
  const raw = formatter === undefined
    ? text(locale, `Untranslated log entry: ${humanizeKey(entry.key)}`, `未翻译的日志：${humanizeKey(entry.key)}`)
    : formatter({...entry, args: entry.args ?? {}}, locale);

  const segments: LogSegment[] = [];
  let rest = raw;
  while (rest.length > 0) {
    const open = rest.indexOf(CARD_MARK_OPEN);
    if (open === -1) {
      segments.push({kind: "text", text: rest});
      break;
    }
    if (open > 0) segments.push({kind: "text", text: rest.slice(0, open)});
    const close = rest.indexOf(CARD_MARK_CLOSE, open + 1);
    // An unbalanced marker cannot come from this module; keep the rest as text
    // rather than dropping it.
    if (close === -1) {
      segments.push({kind: "text", text: rest.slice(open + 1)});
      break;
    }
    segments.push({kind: "card", id: rest.slice(open + 1, close)});
    rest = rest.slice(close + 1);
  }
  return segments;
};
