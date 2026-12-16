/**
 * The public history, rendered by both the Log tab (and phone dock) and the
 * reference drawer.  Each visible card comes from `logSegments` as its own chip
 * carrying the printed CP, and opens the same `CardInspector` the hand uses —
 * read-only, since a log line is an affordance, not an operation.
 */
import React from "react";
import type {LogEntry} from "../types";
import {CARD_BY_ID} from "../engine/deck";
import {bi} from "./boardHelpers";
import {cardDisplayName} from "./cardDisplay";
import {CardInspector} from "./CardInspector";
import {logSegments} from "./logText";
import type {CardFaceMode} from "./preferences";

export interface LogListProps {
  /** Newest-first entries, already sliced by the caller. */
  entries: readonly LogEntry[];
  locale: "en" | "zh_CN";
  /** Card face preference; a log view defaults to the vector face. */
  mode?: CardFaceMode;
  /** `data-testid` of the scroll container (the tab and the drawer differ). */
  testId?: string;
  /** Replaces the default `ie-log` class when a container needs its own. */
  className?: string;
  /** Changing games/locales must not carry the open card over to a different log. */
  windowKey?: string;
  /** A static snapshot for reference, rather than the live board log. */
  live?: boolean;
  /** Keep this seat's already-read rows while new opponents' lines enter above. */
  recordOwner?: string | null;
  /** Shared lines (no power) stay with the public reading column. */
  sharedOnly?: boolean;
}

/** One card named by a log line: its CP and title, as a button. */
const LogCard = ({id, locale, onOpen}: {
  id: string;
  locale: "en" | "zh_CN";
  onOpen: (id: string) => void;
}) => {
  const card = CARD_BY_ID[id];
  // `logSegments` only marks cards it resolved; a guard, not a live branch.
  if (card === undefined) return <>{id}</>;
  const title = cardDisplayName(card, locale);
  return (
    <button
      type="button"
      className="ie-log-card"
      data-testid={`ie-log-card-${id}`}
      data-card-id={id}
      aria-haspopup="dialog"
      aria-label={bi(locale, `Card: ${title} (${card.cp} CP)`, `卡牌：${title}（${card.cp} CP）`)}
      title={bi(locale, `Open ${title}`, `查看 ${title}`)}
      onClick={() => onOpen(id)}
    >
      <span className="ie-log-card-cp" aria-hidden="true">{card.cp}</span>
      <span className="ie-log-card-name">{title}</span>
    </button>
  );
};

/**
 * The time marker at the head of a line.  `entry.turn` stops at the outbreak
 * (27.0), so a Great War line carries its own `gwTurn` and reads `GW n`.
 */
const TimeMarker = ({entry}: {entry: LogEntry}) =>
  entry.gwTurn === undefined
    ? <span className="t">T{entry.turn}</span>
    : <span className="t" data-gw-turn="true">GW {entry.gwTurn}</span>;

/**
 * One log line, memoized on the entry's identity: boardgame.io keeps previous
 * entries by reference, so only the newest line re-renders.
 */
const LogLine = React.memo(({entry, locale, onOpen}: {
  entry: LogEntry;
  locale: "en" | "zh_CN";
  onOpen: (id: string) => void;
}) => (
  <div className="ie-log-line" data-testid={`ie-log-entry-${entry.id}`}>
    <TimeMarker entry={entry}/>
    {logSegments(entry, locale).map((segment, index) => (
      segment.kind === "card"
        ? <LogCard key={`${segment.id}-${index}`} id={segment.id} locale={locale} onOpen={onOpen}/>
        : <React.Fragment key={index}>{segment.text}</React.Fragment>
    ))}
  </div>
));

export const LogList = ({entries, locale, mode = "svg", testId, className, windowKey = "", live = true, recordOwner = null, sharedOnly = false}: LogListProps) => {
  const [inspecting, setInspecting] = React.useState<{id: string; windowKey: string} | null>(null);
  const card = inspecting?.windowKey === windowKey ? CARD_BY_ID[inspecting.id] : undefined;
  const open = React.useCallback((id: string) => setInspecting({id, windowKey}), [windowKey]);
  return (
    <>
      <div key={`${windowKey}:${recordOwner ?? "guest"}:${locale}`} className={`${className ?? "ie-log"} ie-log-board`} data-testid={testId ?? "ie-log"}
        data-live={live ? "true" : "false"} aria-label={bi(locale, "Game log", "对局记录")}>
        <div className="ie-log-reading-columns">
          <section className="ie-log-latest-column" aria-label={bi(locale, "Latest public entries", "最新公开记录")} tabIndex={live ? 0 : undefined}>
            {live && <p className="ie-log-reading-note">{bi(locale, "New entries from other seats appear here. This column scrolls independently.", "其他席位的新记录在此显示，此列独立滚动。")}</p>}
            <LogEntries entries={live && recordOwner ? entries.filter(entry => !entry.power || entry.power !== recordOwner) : entries} locale={locale} onOpen={open}/>
          </section>
          {live && <section className="ie-log-paper" data-testid={`${testId ?? "ie-log"}-reading`}
            key={`${windowKey}:${recordOwner ?? "guest"}:${locale}`}
            aria-label={bi(locale, "Your reading position", "你的阅读位置")} tabIndex={0}>
            <OwnLogReading entries={entries.filter(entry => sharedOnly ? !entry.power : (!entry.power || entry.power === recordOwner))} locale={locale} onOpen={open}/>
          </section>}
        </div>
      </div>
      {card !== undefined && (
        <CardInspector open onClose={() => setInspecting(null)} locale={locale} face={{card}} mode={mode}
          actions={<p className="ie-muted ie-log-card-note" data-testid="ie-log-card-note">{bi(locale,
            "Read-only card from the log. Its operations are in your hand while the card is yours to play.",
            "这是记录中的卡牌，仅供查看。卡牌在你手中时，操作按钮才会出现在手牌里。")}</p>}/>
      )}
    </>
  );
};

export const LogEntries = ({entries: displayed, locale, onOpen: open}: {
  entries: readonly LogEntry[]; locale: "en" | "zh_CN"; onOpen: (id: string) => void;
}) => (
  <>
        {displayed.map((entry, index) => {
          const previous = displayed[index - 1];
          const newTurn = !previous || previous.turn !== entry.turn || previous.gwTurn !== entry.gwTurn;
          return (
            <React.Fragment key={entry.id}>
              {newTurn && <h4 className="ie-log-turn">{entry.gwTurn == null
                ? bi(locale, `Turn ${entry.turn}`, `第 ${entry.turn} 回合`)
                : bi(locale, `Great War · ${entry.gwTurn}`, `大战 · 第 ${entry.gwTurn} 回合`)}</h4>}
              <LogLine entry={entry} locale={locale} onOpen={open}/>
            </React.Fragment>
          );
        })}
  </>
);

const OwnLogReading = ({entries, locale, onOpen}: {
  entries: readonly LogEntry[]; locale: "en" | "zh_CN"; onOpen: (id: string) => void;
}) => (
  <>
    {entries.every(entry => !entry.power) && <p className="ie-muted ie-log-paper-hint">{bi(locale,
      "Your entries and shared entries are added below without moving the lines you are reading.",
      "你的记录与共享记录会在下方追加，不移动正在读取的行。上方独立的公开列可单独滚动，随时查看其他玩家。")}</p>}
    <LogEntries entries={entries} locale={locale} onOpen={onOpen}/>
  </>
);
