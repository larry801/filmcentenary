/**
 * Roll notices: every die the engine rolls gets said out loud on the board.
 *
 * Battle, City of Light, the Italy tables, pacification, industrialization and
 * 8.6 already keep a public `G.*Report` and raise their own dialog.  The rest —
 * AU's Expand Citizenship, the Unstable Situation check, God Save the Tsar's
 * railroad, the Italy–Ottoman war, GW minor/major entry, the crisis table,
 * interception, avoidance, harsh terms, the American Civil War — only ever wrote
 * a log line, so the seat that paid for the roll saw nothing happen unless it
 * opened the Log tab.
 *
 * No new state and no `playerView` change: the log is already public (or
 * seat-redacted), so the board reads it.  Ordinary rolls are a polite toast, a
 * rising edge like the prep discard (`randomDiscardNotice.ts`) so a reconnect
 * does not replay them; the four that decide something bought or lost raise a
 * dismissible dialog, dismissed by entry id like the battle report so a reload
 * cannot swallow a paid roll.  The body copy is the entry's own
 * {@link logText} sentence, so there is one sentence table, not two.
 */
import React from "react";
import type {LogEntry} from "../types";
import {logText, type LogTextEntry, type LogLocale} from "./logText";
import {bi} from "./boardHelpers";
import {nationalityLabel} from "../engine/nationality";

/** The log fields this module reads; full `LogEntry` values are assignable. */
export type RollLogEntry = Pick<LogEntry, "id" | "key" | "args" | "power">;

export type RollNoticeForm = "toast" | "modal";

export interface RollNoticeDef {
  form: RollNoticeForm;
  /** The dialog/toast heading, kept short: the sentence below it says the rest. */
  title: {en: string; zh: string};
  /**
   * Same key, but this line did not roll a die (the US's GW entry shifts a box
   * with no die; a crisis roll that cannot happen logs a 0).  Skip those.
   */
  when?: (args: Record<string, unknown>) => boolean;
}

/** God Save the Tsar's TSRR roll; the literal the engine and `logText` use. */
export const GOD_SAVE_TSRR_KEY = "godSaveTsrr";

/**
 * Every roll key that gets a notice, and the form that fits it.  The four modal
 * keys are the rolls that decide a purchase or a loss; a toast would be too easy
 * to miss mid-turn.
 */
export const ROLL_NOTICES: Record<string, RollNoticeDef> = {
  auCitizenshipRoll: {
    form: "modal",
    title: {en: "Expanded citizenship", zh: "扩大公民权"},
  },
  [GOD_SAVE_TSRR_KEY]: {
    form: "modal",
    title: {en: "God Save the Tsar", zh: "天佑沙皇"},
  },
  italyOttomanWar: {
    form: "modal",
    title: {en: "Italy's Ottoman war", zh: "意大利—奥斯曼战争"},
    // Only the two dice outcomes; `alliedNeutral` and `treatedAs5` never rolled.
    when: (args) => args.result === "won" || args.result === "lost",
  },
  gwMajorEntry: {
    form: "modal",
    title: {en: "Italy joins the Great War", zh: "意大利参战"},
    // GW #2's Italy half rolls 4-6; the US half logs `roll: null` and no die.
    when: (args) => typeof args.roll === "number",
  },

  auUnstable: {form: "toast", title: {en: "Unstable Situation", zh: "动荡局势"}},
  harshTermsShift: {form: "toast", title: {en: "Harsh terms", zh: "苛刻条款"}},
  gwMinorJoined: {form: "toast", title: {en: "Minor power joins", zh: "小国参战"}},
  gwMinorDeclined: {form: "toast", title: {en: "Minor power declines", zh: "小国拒绝参战"}},
  stabilityOrCardBackfire: {form: "toast", title: {en: "Event backfire", zh: "事件反噬"}},
  navalInterception: {form: "toast", title: {en: "Interception", zh: "拦截"}},
  navalAvoidance: {form: "toast", title: {en: "Avoid battle", zh: "避战"}},
  impulsiveRuler: {form: "toast", title: {en: "Impulsive Ruler", zh: "冲动的统治者"}},
  minorAidRoll: {form: "toast", title: {en: "Aid roll-off", zh: "求援掷骰"}},
  gwItalyOutbreak: {form: "toast", title: {en: "Italy at the outbreak", zh: "意大利参战判定"}},
  gwAllianceRoll: {form: "toast", title: {en: "Outbreak alliance", zh: "爆发同盟掷骰"}},
  acwRoll: {form: "toast", title: {en: "American Civil War", zh: "美国内战"}},
  colonialWar: {form: "toast", title: {en: "Colonial war", zh: "殖民战争"}},
  crisisRoll: {
    form: "toast",
    title: {en: "Crisis Table", zh: "危机表"},
    // 23.5's "no legal alliance" lines log `roll: 0, impossible: true`: no die.
    when: (args) => args.impossible !== true,
  },
  allianceShifted: {
    form: "toast",
    title: {en: "Italy's chit", zh: "意大利联盟标记"},
    // 8.2's dice shift is the only die here; every other shift is deterministic
    // (and 8.6 has its own dialog).
    when: (args) => args.random === true,
  },
};

/**
 * Roll keys that already raise their own dialog — listing them here keeps the
 * coverage test honest about the *complete* inventory rather than about
 * whatever happens to be missing from {@link ROLL_NOTICES}.
 */
export const EXCLUDED_ROLL_KEYS: readonly string[] = [
  "battleRoll",
  "battleReroll",
  "cityOfLightRoll",
  "pacified",
  "pacificationFailed",
  "industrializationResolved",
];

/** Who should hear this line: the seat that rolled, the whole table, or nobody. */
export type RollNoticeAudience = "self" | "table" | "none";

/**
 * A line with no `power` was rolled for the table (the ACW, the crisis table,
 * the colonial war, the outbreak alliance, the aid roll-off), so everyone sees
 * it; a line with one belongs to that seat.
 */
export const rollNoticeAudience = (
  entry: RollLogEntry,
  viewer: string | null | undefined,
): RollNoticeAudience => {
  if (entry.power === undefined || entry.power === null) return "table";
  if (viewer === undefined || viewer === null) return "none";
  return entry.power === viewer ? "self" : "none";
};

/** The notice a log entry raises, or null when it raises none (or no die). */
export const rollNoticeOf = (entry: RollLogEntry): RollNoticeDef | null => {
  const def = ROLL_NOTICES[entry.key];
  if (def === undefined) return null;
  if (def.when !== undefined && def.when(entry.args ?? {}) === false) return null;
  return def;
};

/** The heading for a roll entry in the reader's language. */
export const rollNoticeTitle = (entry: RollLogEntry, locale: LogLocale): string => {
  const def = ROLL_NOTICES[entry.key];
  return def === undefined
    ? bi(locale, "Die roll", "掷骰")
    : bi(locale, def.title.en, def.title.zh);
};

export interface RollNoticeToast {
  title: string;
  body: string;
  tone: "info";
  /** The log line the notice came from: the toast offers to open it. */
  logEntryId: number;
}

/** The toast for one roll entry: the table's heading and the entry's sentence. */
export const rollToastNotice = (entry: RollLogEntry, locale: LogLocale): RollNoticeToast => ({
  title: rollNoticeTitle(entry, locale),
  body: logText(entry as LogTextEntry, locale),
  tone: "info",
  logEntryId: entry.id,
});

const covers = (entry: RollLogEntry, viewer: string | null | undefined): boolean =>
  rollNoticeAudience(entry, viewer) !== "none";

/** The newest qualifying toast-form entry above `afterId`, or null. */
export const latestRollToastAfter = (
  entries: readonly RollLogEntry[],
  afterId: number,
  viewer: string | null | undefined,
): RollLogEntry | null => {
  let latest: RollLogEntry | null = null;
  for (const entry of entries) {
    if (entry.id <= afterId) continue;
    if (rollNoticeOf(entry)?.form !== "toast") continue;
    if (!covers(entry, viewer)) continue;
    if (latest === null || entry.id > latest.id) latest = entry;
  }
  return latest;
};

/**
 * The oldest qualifying modal-form entry above `afterId`, or null.  Oldest, not
 * newest: two rolls arriving in one update are read in the order they happened.
 */
export const pickRollModal = (
  entries: readonly RollLogEntry[],
  afterId: number,
  viewer: string | null | undefined,
): RollLogEntry | null => {
  let next: RollLogEntry | null = null;
  for (const entry of entries) {
    if (entry.id <= afterId) continue;
    if (rollNoticeOf(entry)?.form !== "modal") continue;
    if (!covers(entry, viewer)) continue;
    if (next === null || entry.id < next.id) next = entry;
  }
  return next;
};

const maxLogId = (entries: readonly RollLogEntry[]): number =>
  entries.reduce((max, entry) => Math.max(max, entry.id), 0);

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export interface RollDetailRow {
  label: string;
  value: string;
}

/**
 * The couple of figures under the modal's sentence: the die, what it had to
 * beat, and what the result was — the parts a reader squints at.
 */
export const rollNoticeDetails = (entry: RollLogEntry, locale: LogLocale): RollDetailRow[] => {
  const args = entry.args ?? {};
  const rows: RollDetailRow[] = [];
  const die = num(args.roll);
  const needed = num(args.needed);
  if (entry.key === "auCitizenshipRoll") {
    if (die !== null) rows.push({label: bi(locale, "Die", "骰点"), value: String(die)});
    if (needed !== null) rows.push({label: bi(locale, "Needed", "需要"), value: `${needed}+`});
    const nationality = String(args.nationality ?? "");
    if (nationality !== "") {
      rows.push({label: bi(locale, "Nationality", "民族"), value: nationalityLabel(nationality, locale)});
    }
    rows.push({
      label: bi(locale, "Outcome", "结果"),
      value: args.success === true ? bi(locale, "Full citizenship granted", "取得完整公民权")
        : bi(locale, "Attempt failed", "尝试失败"),
    });
    if (args.stabilitySpent === true) {
      rows.push({label: bi(locale, "Stability", "稳定"), value: bi(locale, "-1 for +2 DRM", "-1 换 +2 DRM")});
    }
    return rows;
  }
  if (entry.key === GOD_SAVE_TSRR_KEY) {
    if (die !== null) rows.push({label: bi(locale, "Die", "骰点"), value: String(die)});
    rows.push({
      label: bi(locale, "Outcome", "结果"),
      value: args.complete === true
        ? bi(locale, "Railroad completed", "铁路建成")
        : bi(locale, "Railroad not completed", "铁路未建成"),
    });
    return rows;
  }
  if (entry.key === "italyOttomanWar") {
    if (die !== null) rows.push({label: bi(locale, "Modified roll", "修正后骰值"), value: String(die)});
    const drm = num(args.drm);
    if (drm !== null) rows.push({label: bi(locale, "DRM", "修正"), value: drm === 0 ? bi(locale, "none", "无") : String(drm)});
    rows.push({
      label: bi(locale, "Outcome", "结果"),
      value: args.result === "won" ? bi(locale, "Italy won", "意大利获胜")
        : bi(locale, "Italy lost", "意大利失败"),
    });
    return rows;
  }
  if (entry.key === "gwMajorEntry") {
    if (die !== null) rows.push({label: bi(locale, "Die", "骰点"), value: String(die)});
    rows.push({
      label: bi(locale, "Outcome", "结果"),
      value: args.entered === true ? bi(locale, "Italy joins the war", "意大利参战")
        : bi(locale, "Italy stays out", "意大利未参战"),
    });
    return rows;
  }
  return rows;
};

/**
 * Watch the seat's visible log for a new roll and say it as a toast.  The first
 * render records the existing log, so a reconnect never re-announces old rolls;
 * a shrinking log (undo) resets the watermark so a later roll is still seen.
 */
export const useRollNoticeToast = (
  log: readonly RollLogEntry[] | undefined,
  viewer: string | null,
  locale: LogLocale,
  setToast: (toast: RollNoticeToast) => void,
  /** False for a bot's own board: its rolls stay in the log, not on a toaster. */
  enabled = true,
): void => {
  // Keyed on the seat, like the modal hook: the hotseat shell reuses this board
  // instance, and a new seat must not be flooded with its own earlier rolls.
  const watermark = React.useRef<{viewer: string | null; mark: number} | null>(null);
  React.useEffect(() => {
    const entries = log ?? [];
    const maxId = maxLogId(entries);
    const previous = watermark.current;
    if (previous === null || previous.viewer !== viewer || maxId <= previous.mark) {
      watermark.current = {viewer, mark: maxId};
      return;
    }
    watermark.current = {viewer, mark: maxId};
    if (!enabled) return;
    const entry = latestRollToastAfter(entries, previous.mark, viewer);
    if (entry !== null) setToast(rollToastNotice(entry, locale));
  }, [log, viewer, locale, setToast, enabled]);
};

/** The dismissal of one entry, forgotten when the board changes seat. */
const useSeatDismissal = (
  viewer: string | null,
): [number | null, (id: number) => void] => {
  const [dismissed, setDismissed] = React.useState<{viewer: string | null; id: number} | null>(null);
  const current = dismissed !== null && dismissed.viewer === viewer ? dismissed.id : null;
  const dismissEntry = React.useCallback((id: number) => setDismissed({viewer, id}), [viewer]);
  return [current, dismissEntry];
};

/**
 * The modal-form rolls of this seat that the reader has not dismissed.
 *
 * A *report*, not a rising edge: dismissed by entry id and nothing else, so a
 * reload or a reconnect raises an unanswered paid roll again instead of silently
 * dropping it — the same contract `battleReport` and `cityOfLightReport` keep.
 * A dismissal whose entry vanished (undo) is ignored, so the dialog comes back
 * rather than silencing the id forever.  The dismissal is keyed on `viewer`,
 * because the hotseat shell reuses one board instance across seats, and a new
 * seat must see its own unanswered roll.
 */
export const useRollNoticeModal = (
  log: readonly RollLogEntry[],
  viewer: string | null,
  open: boolean,
  /** False for a bot's own board: nobody is reading it. */
  enabled = true,
): {entry: RollLogEntry | null; dismiss: () => void} => {
  const [dismissedId, dismissEntry] = useSeatDismissal(viewer);
  const dismissedPresent = dismissedId !== null && log.some(entry => entry.id === dismissedId);
  const floor = dismissedPresent ? dismissedId : 0;
  const entry = open && enabled ? pickRollModal(log, floor, viewer) : null;
  const dismiss = React.useCallback(() => {
    if (entry !== null) dismissEntry(entry.id);
  }, [entry, dismissEntry]);
  return {entry, dismiss};
};
