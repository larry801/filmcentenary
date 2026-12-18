/**
 * Live progress hints for National Goals.  Selection cards and a seat's held
 * goals read the same sentence, built from `rankedGoalStanding` so the place
 * and VP a player sees can never disagree with the final scoring in
 * `scoreGoals`.  A ranked Goal also prints the other seats' live totals, since
 * the place is a comparison the reader cannot verify from their own number.
 */
import {ImperialElegyState, Power, POWERS} from "../types";
import {GOALS_BY_ID} from "../constant/goals";
import {achievementReached, goalMetric, rankedGoalStanding} from "../engine/victory";
import {bi} from "./boardHelpers";

/**
 * Compact seat names for the crowded comparison line.  "Austria" keeps the
 * line short before A047 has formed the Dual Monarchy; the long names live in
 * `constant/powers.ts` and are used where there is room.
 */
const SHORT_POWER: Record<Power, {en: string; zh: string}> = {
  GE: {en: "Germany", zh: "德国"},
  UK: {en: "Britain", zh: "英国"},
  FR: {en: "France", zh: "法国"},
  AU: {en: "Austria", zh: "奥匈"},
  RU: {en: "Russia", zh: "俄国"},
  OT: {en: "Ottomans", zh: "奥斯曼"},
};

/** The other seats' live metrics, highest first, ties kept in seat order. */
const otherMetrics = (
  G: ImperialElegyState,
  power: Power,
  goalId: string,
  locale: "en" | "zh_CN",
): string => {
  const goal = GOALS_BY_ID[goalId];
  if (!goal) return "";
  const rows = POWERS
    .filter((p) => p !== power)
    .map((p, index) => ({power: p, index, metric: goalMetric(G, p, goal)}))
    .sort((a, b) => b.metric - a.metric || a.index - b.index);
  return rows
    .map(({power: p, metric}) => `${SHORT_POWER[p][locale === "zh_CN" ? "zh" : "en"]} ${metric}`)
    .join(" · ");
};

/** The live status of a Goal without its title: ranked standing or met/unmet. */
export const goalProgressDetail = (
  G: ImperialElegyState,
  power: Power,
  goalId: string,
  locale: "en" | "zh_CN",
): string => {
  const goal = GOALS_BY_ID[goalId];
  if (!goal) return "";
  // "Peace in Our Time" needs the GW not to occur, which is true before the
  // outbreak, so a live met/unmet hint would say "met" from turn 1 and then
  // flip when it actually resolves.  The card face prints the rule; no hint.
  if (goal.noGreatWar) return "";
  if (goal.kind === "achievement") {
    const met = achievementReached(G, power, goal) > 0;
    return bi(locale,
      met ? `met (+${goal.vp} VP)` : "not met yet",
      met ? `已达成（+${goal.vp} VP）` : "尚未达成");
  }
  const standing = rankedGoalStanding(G, power, goal);
  const place = standing.tied
    ? bi(locale, `tied place ${standing.place}`, `并列第 ${standing.place} 名`)
    : bi(locale, `place ${standing.place}`, `第 ${standing.place} 名`);
  const others = otherMetrics(G, power, goalId, locale);
  const standingText = bi(locale,
    `current ${standing.metric} · ${place} (${standing.vp} VP now)`,
    `当前 ${standing.metric} · ${place}（现得 ${standing.vp} VP）`);
  if (!others) return standingText;
  return bi(locale, `${standingText} — others: ${others}`, `${standingText}——其他玩家：${others}`);
};

/** The title plus its live status, for a card face or a list that carries no title. */
export const goalProgressLabel = (
  G: ImperialElegyState,
  power: Power,
  goalId: string,
  locale: "en" | "zh_CN",
): string => {
  const goal = GOALS_BY_ID[goalId];
  if (!goal) return "";
  const detail = goalProgressDetail(G, power, goalId, locale);
  // A Goal with no live hint prints nothing at all: the face already carries its title.
  if (!detail) return "";
  const title = locale === "zh_CN" ? goal.titleZh : goal.title;
  return bi(locale, `${title}: ${detail}`, `${title}：${detail}`);
};
