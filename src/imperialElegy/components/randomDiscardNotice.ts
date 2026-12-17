/**
 * The prep discard for +1 stability (and 10.4's India discard) is drawn at
 * random from the seat's hand: the player never picks the card, so without a
 * notice the card simply vanishes from the hand.  The seat's own view of the log
 * still names the card (`prepStabilityDiscard` / `prepIndiaStabilityDiscard`);
 * every other seat's view redacts it to "hidden".  This module turns that new
 * log entry into a toast for the acting seat only.
 */
import React from "react";
import {cardDisplayNameById} from "./cardDisplay";

const DISCARD_TITLES: Readonly<Record<string, {en: string; zh: string}>> = {
  prepStabilityDiscard: {en: "Random discard for +1 stability", zh: "随机弃牌换取 +1 稳定"},
  prepIndiaStabilityDiscard: {en: "Random discard to stabilise India", zh: "随机弃牌使印度恢复稳定"},
};

const HIDDEN_CARD = "hidden";

export interface RandomDiscardLogEntry {
  id: number;
  key: string;
  power?: string;
  args?: Record<string, unknown>;
}

export interface RandomDiscardToast {
  title: string;
  body?: string;
  tone: "info" | "warn" | "error";
}

/** The card id a log entry discarded, or null when hidden/absent/unknown. */
const visibleDiscardedCard = (entry: RandomDiscardLogEntry): string | null => {
  const card = entry.args?.card;
  if (typeof card !== "string" || card === "" || card === HIDDEN_CARD) return null;
  return card;
};

/** The toast naming the card a random prep discard removed, or null if not that entry. */
export const randomDiscardNotice = (
  entry: RandomDiscardLogEntry,
  locale: "en" | "zh_CN",
): RandomDiscardToast | null => {
  const title = DISCARD_TITLES[entry.key];
  if (title === undefined) return null;
  const card = visibleDiscardedCard(entry);
  if (card === null) return null;
  const name = cardDisplayNameById(card, locale);
  return {
    title: locale === "zh_CN" ? title.zh : title.en,
    body: locale === "zh_CN" ? `你弃掉了：${name}` : `You discarded ${name}.`,
    tone: "info",
  };
};

/** The newest owner-visible random prep discard in `entries` with an id above `afterId`. */
export const latestRandomDiscardAfter = (
  entries: readonly RandomDiscardLogEntry[],
  afterId: number,
  power: string | null,
): RandomDiscardLogEntry | null => {
  if (power === null) return null;
  let latest: RandomDiscardLogEntry | null = null;
  for (const entry of entries) {
    if (entry.id <= afterId) continue;
    if (DISCARD_TITLES[entry.key] === undefined) continue;
    if (entry.power !== power) continue;
    if (visibleDiscardedCard(entry) === null) continue;
    if (latest === null || entry.id > latest.id) latest = entry;
  }
  return latest;
};

/**
 * Watch the seat's visible log for a new random prep discard of its own and
 * surface it as a toast.  The first render records the existing log so a
 * reconnect never re-announces old discards; a shrinking log (undo) resets the
 * watermark so a later discard is still seen.
 */
export const useRandomDiscardNotice = (
  log: readonly RandomDiscardLogEntry[] | undefined,
  viewer: string | null,
  locale: "en" | "zh_CN",
  setToast: (toast: RandomDiscardToast) => void,
): void => {
  const watermark = React.useRef<number | null>(null);
  React.useEffect(() => {
    const entries = log ?? [];
    const maxId = entries.reduce((max, entry) => Math.max(max, entry.id), 0);
    const previous = watermark.current;
    if (previous === null || maxId <= previous) {
      watermark.current = maxId;
      return;
    }
    watermark.current = maxId;
    const entry = latestRandomDiscardAfter(entries, previous, viewer);
    if (entry === null) return;
    const notice = randomDiscardNotice(entry, locale);
    if (notice !== null) setToast(notice);
  }, [log, viewer, locale, setToast]);
};
