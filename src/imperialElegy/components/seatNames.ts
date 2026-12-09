/**
 * The printed name of a great power.  A047 The Dual Monarchy changes "The
 * Austrian Empire" to "The Austro-Hungarian Empire", so the seat name must
 * follow the state (or the scenario's opening decade before a match exists).
 */
import type {ImperialElegyState, Power} from "../types";
import type {ScenarioId} from "../constant/scenarios";
import {auDualMonarchyFormed} from "../engine/characteristics";
import type {IELocale, IEStrings} from "./i18n";

export interface AuNames {
  formed: {en: string; zh_CN: string};
  empire: {en: string; zh_CN: string};
}

/** The two AU names; kept beside the helper so every caller prints the same pair. */
export const AU_NAMES: AuNames = {
  formed: {en: "Austria-Hungary", zh_CN: "奥匈帝国"},
  empire: {en: "Austrian Empire", zh_CN: "奥地利帝国"},
};

/**
 * True once A047 (or a later decade) has made the Dual Monarchy historical
 * fact; one predicate for the UI and the Metternich log line.
 */
export const auFormedForState = (G: ImperialElegyState): boolean => auDualMonarchyFormed(G);

/**
 * The scenario a setup screen is about to deal.  The two 1850 openings (campaign
 * first turn, 1850 tutorial) are the Austrian Empire; 1870 onward is
 * Austria-Hungary.  A live match uses `auFormedForState` instead.
 */
export const auFormedForScenario = (scenario: ScenarioId): boolean =>
  scenario !== "campaign" && scenario !== "tutorial1850";

/** A seat's printed name in the UI language. */
export const seatPowerName = (
  t: IEStrings,
  power: Power,
  locale: IELocale,
  auFormed: boolean,
): string => {
  if (power !== "AU") return t.seats[power];
  const names = auFormed ? AU_NAMES.formed : AU_NAMES.empire;
  return locale === "en" ? names.en : names.zh_CN;
};
