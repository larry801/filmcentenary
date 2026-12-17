/**
 * Live progress hints for National Goals.  Selection cards and a seat's held
 * goals read the same sentence, built from `rankedGoalStanding` so the place
 * and VP a player sees can never disagree with the final scoring in
 * `scoreGoals`.
 */
import {ImperialElegyState, Power} from "../types";
import {GOALS_BY_ID} from "../constant/goals";
import {achievementReached, rankedGoalStanding} from "../engine/victory";
import {bi} from "./boardHelpers";

/** The live status of a Goal without its title: ranked standing or met/unmet. */
export const goalProgressDetail = (
  G: ImperialElegyState,
  power: Power,
  goalId: string,
  locale: "en" | "zh_CN",
): string => {
  const goal = GOALS_BY_ID[goalId];
  if (!goal) return "";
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
  return bi(locale,
    `current ${standing.metric} · ${place} (${standing.vp} VP now)`,
    `当前 ${standing.metric} · ${place}（现得 ${standing.vp} VP）`);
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
  const title = locale === "zh_CN" ? goal.titleZh : goal.title;
  const detail = goalProgressDetail(G, power, goalId, locale);
  return detail ? bi(locale, `${title}: ${detail}`, `${title}：${detail}`) : title;
};
