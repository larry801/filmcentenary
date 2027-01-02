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
    handHint: string;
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
    resetRound: string;
    resetAll: string;
    actionName: Record<string, string>;
}

const zh_CN: Flip7Strings = {
    title: "Flip 7 记牌器",
    subtitle: "点牌面记录已出现的牌，点亮你面前的数字，随时看下一张会不会爆牌",
    hand: "我的手牌",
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
    handHint: "这些开关只标记你面前的数字，不改动上面的剩余张数",
    handSum: (sum) => `点数 ${sum}`,
    flipSevenProgress: (missing) => `再凑 ${missing} 张不同数字就是 Flip 7（+15）`,
    flipSevenReached: "已经 Flip 7",
    noRisk: "手上的数字都没有副本留在牌库",
    riskEntry: (value, remaining) => `${value} 剩 ${remaining} 张`,
    remaining: (left, total) => `剩 ${left} / ${total}`,
    seenHint: "点一下记一张，点到底变灰",
    undo: "撤销",
    resetRound: "重置本轮",
    resetAll: "重置全部",
    actionName: {
        aFreeze: "冻结",
        aFlip3: "翻三张",
        aSecond: "第二次机会",
    },
};

const en: Flip7Strings = {
    title: "Flip 7 counter",
    subtitle: "Tap the cards that have appeared, light up your numbers, and read the next flip",
    hand: "My hand",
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
    handHint: "These toggles only mark your own numbers; the counts above stay as recorded",
    handSum: (sum) => `Sum ${sum}`,
    flipSevenProgress: (missing) => `${missing} more distinct for Flip 7 (+15)`,
    flipSevenReached: "Flip 7 reached",
    noRisk: "No copies of your numbers are left in the deck",
    riskEntry: (value, remaining) => `${value}: ${remaining} left`,
    remaining: (left, total) => `${left} / ${total} left`,
    seenHint: "Tap to record one, greyed out when exhausted",
    undo: "Undo",
    resetRound: "Reset round",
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
