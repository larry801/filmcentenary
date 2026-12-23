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
  /**
   * The line to bring into view and mark (`ie-log-focus`): its turn unfolds
   * even when it is not the newest, so a notice can jump to its own record.
   */
  focusEntryId?: number | null;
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

/** The heading text of one turn group. */
export const turnLabel = (entry: LogEntry, locale: "en" | "zh_CN"): string =>
  entry.gwTurn == null
    ? bi(locale, `Turn ${entry.turn}`, `第 ${entry.turn} 回合`)
    : bi(locale, `Great War · ${entry.gwTurn}`, `大战 · 第 ${entry.gwTurn} 回合`);

interface TurnGroup {
  key: string;
  first: LogEntry;
  entries: LogEntry[];
}

/**
 * Split newest-first entries into turn blocks.  A campaign turn and a Great War
 * turn never share a block even when their numbers match: `turn` is frozen at
 * the outbreak while `gwTurn` advances.
 */
const turnGroups = (entries: readonly LogEntry[]): TurnGroup[] => {
  const groups: TurnGroup[] = [];
  for (const entry of entries) {
    const key = entry.gwTurn == null ? `t${entry.turn}` : `gw${entry.gwTurn}`;
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === key) last.entries.push(entry);
    else groups.push({key, first: entry, entries: [entry]});
  }
  return groups;
};

/**
 * One log line, memoized on the entry's identity: boardgame.io keeps previous
 * entries by reference, so only the newest line re-renders.
 */
const LogLine = React.memo(({entry, locale, onOpen, focused}: {
  entry: LogEntry;
  locale: "en" | "zh_CN";
  onOpen: (id: string) => void;
  /** The line a notice jumped to: marked, and the scroll target. */
  focused: boolean;
}) => (
  <div
    className={focused ? "ie-log-line ie-log-focus" : "ie-log-line"}
    data-testid={`ie-log-entry-${entry.id}`}
    data-focused={focused ? "true" : undefined}
    // `tabIndex` only on the jumped line: it is where focus lands, so a
    // keyboard reader hears the sentence instead of losing their place.
    tabIndex={focused ? -1 : undefined}
  >
    <TimeMarker entry={entry}/>
    {logSegments(entry, locale).map((segment, index) => (
      segment.kind === "card"
        ? <LogCard key={`${segment.id}-${index}`} id={segment.id} locale={locale} onOpen={onOpen}/>
        : <React.Fragment key={index}>{segment.text}</React.Fragment>
    ))}
  </div>
));

export const LogList = ({entries, locale, mode = "svg", testId, className, focusEntryId = null}: LogListProps) => {
  const [inspecting, setInspecting] = React.useState<string | null>(null);
  const card = inspecting === null ? undefined : CARD_BY_ID[inspecting];
  const open = React.useCallback((id: string) => setInspecting(id), []);
  const container = React.useRef<HTMLDivElement | null>(null);
  const groups = turnGroups(entries);

  /** The group holding the jumped line, so its turn unfolds past the newest rule. */
  const focusKey = focusEntryId === null
    ? null
    : (groups.find(group => group.entries.some(entry => entry.id === focusEntryId))?.key ?? null);

  // Bring the marked line into view once it is rendered.  `open` on the details
  // above is a prop, so the line exists in this same pass and can be scrolled.
  React.useEffect(() => {
    if (focusEntryId === null) return;
    const line = container.current?.querySelector<HTMLElement>(`[data-testid="ie-log-entry-${focusEntryId}"]`);
    if (line === undefined || line === null) return;
    line.scrollIntoView?.({block: "center"});
    line.focus?.({preventScroll: true});
  }, [focusEntryId]);

  return (
    <>
      <div ref={container} className={className ?? "ie-log"} data-testid={testId ?? "ie-log"}>
        {groups.map((group, index) => (
          // Newest turn open, every completed turn folded; children stay
          // mounted while folded, so a card chip in an old line still opens.
          // A jumped-to line's turn opens regardless of its age.
          <details
            key={group.key}
            className="ie-log-turn-group"
            data-testid={`ie-log-turn-${group.key}`}
            open={index === 0 || group.key === focusKey}
          >
            <summary className="ie-log-turn">
              {turnLabel(group.first, locale)}
              <span className="ie-log-turn-count">
                {bi(locale,
                  `${group.entries.length} ${group.entries.length === 1 ? "entry" : "entries"}`,
                  `${group.entries.length} 条`)}
              </span>
            </summary>
            {group.entries.map((entry) => (
              <LogLine key={entry.id} entry={entry} locale={locale} onOpen={open}
                focused={entry.id === focusEntryId}/>
            ))}
          </details>
        ))}
      </div>
      {card !== undefined && (
        <CardInspector
          open
          onClose={() => setInspecting(null)}
          locale={locale}
          face={{card}}
          mode={mode}
          actions={
            <p className="ie-muted ie-log-card-note" data-testid="ie-log-card-note">
              {bi(locale,
                "Read-only card from the log. Its operations are in your hand while the card is yours to play.",
                "这是记录中的卡牌，仅供查看。卡牌在你手中时，操作按钮才会出现在手牌里。")}
            </p>
          }
        />
      )}
    </>
  );
};
