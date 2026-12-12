/** Card names as the UI prints them, with 【M】/【C】 for mandatory events and combat cards; one place so row, face, inspector, log and card table cannot drift. */
import type {CardDef} from "../constant/cards";
import type {GoalDef} from "../constant/goals";
import {GOALS_BY_ID} from "../constant/goals";
import {CARD_BY_ID} from "../engine/deck";

export type CardNameLocale = "en" | "zh_CN";

/** The bracketed letter that marks a mandatory event or a combat card. */
export const cardTypeMark = (card: CardDef | GoalDef): string => {
  if ("type" in card) {
    if (card.type === "mandatory") return "【M】";
    if (card.type === "combat") return "【C】";
  }
  return "";
};

/** A card or goal's title in the UI language, with its printed-type mark. */
export const cardDisplayName = (card: CardDef | GoalDef, locale: CardNameLocale): string =>
  `${cardTypeMark(card)}${locale === "zh_CN" ? card.titleZh : card.title}`;

/** The same by id; an unknown id still renders as itself. */
export const cardDisplayNameById = (id: string, locale: CardNameLocale): string => {
  const card = CARD_BY_ID[id];
  if (card !== undefined) return cardDisplayName(card, locale);
  const goal = GOALS_BY_ID[id];
  return goal !== undefined ? cardDisplayName(goal, locale) : id;
};

/**
 * The hand as the tray prints it: home cards first, then the rest.  A home card is
 * always legal to play (12.0), so a long hand pins it to the front; order within
 * groups is unchanged and an unknown id stays put.
 */
export const pinHomeCards = (hand: readonly string[]): string[] => {
  const home: string[] = [];
  const rest: string[] = [];
  for (const id of hand) {
    if (CARD_BY_ID[id]?.kind === "home") home.push(id);
    else rest.push(id);
  }
  return [...home, ...rest];
};

/**
 * A card's chip label: the same name the row prints, without the printed-type
 * mark (the chip already carries the CP value) and without a leading article,
 * so "【M】殖民冲突" reads "殖民冲突" on the bar.
 */
export const cardChipLabel = (card: CardDef, locale: CardNameLocale): string =>
  cardDisplayName(card, locale).replace(/^【[MC]】\s*/, "").replace(/^(The|A|An)\s+/i, "");
