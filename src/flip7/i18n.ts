/**
 * Labels for the Flip 7 counter.
 *
 * The page is a tool, not a game section: it has no nav entry and no strings in
 * the global locale files, so its text lives here and follows the active UI
 * language the same way the Imperial Elegy screens do (`ieLocale()`).
 */

import i18n from "../constant/i18n";

export type Flip7Locale = "en" | "zh_CN";

export const flip7Locale = (): Flip7Locale => (i18n.getLocaleName() === "en" ? "en" : "zh_CN");

export interface Flip7Strings {
    title: string;
    subtitle: string;
    /** Seats. */
    playerName: (index: number) => string;
    addPlayer: string;
    removePlayer: string;
    seatLimit: string;
    seatHint: string;
    status: Record<"active" | "freeze" | "bust", string>;
    roundScore: (score: number) => string;
    totalScore: (total: number) => string;
    reachedTwoHundred: string;
    /** Section headings. */
    hand: string;
    seen: string;
    modifiers: string;
    actions: string;
    risk: string;
    /** Bottom summary bar. */
    deck: string;
    bust: string;
    /** Shown instead of the percentage once the deck is empty. */
    deckEmpty: string;
    secondChanceToggle: string;
    secondChanceRisk: (percent: string) => string;
    secondChanceNote: string;
    flipThreeToggle: string;
    flipThreeRisk: (percent: string) => string;
    /** Hand helpers. */
    handSum: (sum: number) => string;
    flipSevenProgress: (missing: number) => string;
    flipSevenReached: string;
    noRisk: string;
    riskEntry: (value: number, remaining: number) => string;
    /** Card tiles. */
    remaining: (left: number, total: number) => string;
    seenHint: string;
    /** Tools. */
    undo: string;
    settleRound: string;
    settleHint: string;
    resetAll: string;
    /** Action cards, keyed by their deck id. */
    actionName: Record<string, string>;
}

const zh_CN: Flip7Strings = {
    title: "Flip 7 记牌器",
    subtitle: "牌组众人共用：记下已出现的牌，按座位记手牌，随时看谁会爆",
    playerName: (index) => `玩家 ${index}`,
    addPlayer: "＋ 玩家",
    removePlayer: "移除这位",
    seatLimit: "最多 8 位玩家",
    seatHint: "数字改这位玩家的手牌；点下面的牌组才是记录已出",
    status: {active: "在局", freeze: "停牌", bust: "爆牌"},
    roundScore: (score) => `本轮 ${score} 分`,
    totalScore: (total) => `累计 ${total}`,
    reachedTwoHundred: "已达 200",
    hand: "手牌",
    seen: "已出现的牌",
    modifiers: "修正卡",
    actions: "行动卡",
    risk: "重复风险",
    deck: "牌库剩余",
    bust: "下一张爆牌",
    deckEmpty: "牌库已空，本轮结束",
    secondChanceToggle: "持有 Second Chance",
    secondChanceRisk: (percent) => `用掉后仍爆 ${percent}`,
    secondChanceNote: "第一张重复只抵消 Second Chance，不算爆牌",
    flipThreeToggle: "正在翻三张",
    flipThreeRisk: (percent) => `三张内爆牌 ${percent}`,
    handSum: (sum) => `点数 ${sum}`,
    flipSevenProgress: (missing) => `再凑 ${missing} 张不同数字就是 Flip 7（+15）`,
    flipSevenReached: "已经 Flip 7（+15）",
    noRisk: "手上的数字都没有副本留在牌库",
    riskEntry: (value, remaining) => `${value} 剩 ${remaining} 张`,
    remaining: (left, total) => `剩 ${left} / ${total}`,
    seenHint: "点一下记一张，点到底变灰",
    undo: "撤销",
    settleRound: "结算本轮",
    settleHint: "把本轮得分记进累计，然后重新洗牌",
    resetAll: "重置全部",
    actionName: {
        aFreeze: "冻结",
        aFlip3: "翻三张",
        aSecond: "第二次机会",
    },
};

const en: Flip7Strings = {
    title: "Flip 7 counter",
    subtitle: "One shared deck: record what appeared, track each seat's hand, read who busts next",
    playerName: (index) => `Player ${index}`,
    addPlayer: "+ Seat",
    removePlayer: "Remove this seat",
    seatLimit: "Up to 8 seats",
    seatHint: "The numbers edit this seat's hand; the grids below only record what has appeared",
    status: {active: "In", freeze: "Frozen", bust: "Busted"},
    roundScore: (score) => `Round ${score}`,
    totalScore: (total) => `Total ${total}`,
    reachedTwoHundred: "Reached 200",
    hand: "Hand",
    seen: "Cards seen",
    modifiers: "Modifiers",
    actions: "Actions",
    risk: "Duplicate risk",
    deck: "Deck left",
    bust: "Next card busts",
    deckEmpty: "Deck empty — round over",
    secondChanceToggle: "Holding Second Chance",
    secondChanceRisk: (percent) => `still busts after it ${percent}`,
    secondChanceNote: "The first duplicate only spends Second Chance",
    flipThreeToggle: "Mid Flip Three",
    flipThreeRisk: (percent) => `Busts within three ${percent}`,
    handSum: (sum) => `Sum ${sum}`,
    flipSevenProgress: (missing) => `${missing} more distinct for Flip 7 (+15)`,
    flipSevenReached: "Flip 7 reached (+15)",
    noRisk: "No copies of this seat's numbers are left in the deck",
    riskEntry: (value, remaining) => `${value}: ${remaining} left`,
    remaining: (left, total) => `${left} / ${total} left`,
    seenHint: "Tap to record one; tiles grey out when exhausted",
    undo: "Undo",
    settleRound: "Bank the round",
    settleHint: "Add round scores to the totals, then shuffle a fresh deck",
    resetAll: "Reset all",
    actionName: {
        aFreeze: "Freeze",
        aFlip3: "Flip Three",
        aSecond: "Second Chance",
    },
};

const STRINGS: Record<Flip7Locale, Flip7Strings> = {en, zh_CN};

export const flip7StringsFor = (locale: Flip7Locale): Flip7Strings => STRINGS[locale];

export const flip7Strings = (): Flip7Strings => STRINGS[flip7Locale()];
