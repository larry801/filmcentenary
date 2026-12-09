/**
 * The map space-action popover.
 *
 * Right-clicking a space (desktop) or long-pressing it (a finger) opens this
 * card: the space's legal rows, drawn from the same `spaceActions` the Orders
 * drawer uses, so the labels, costs and printed refusal reasons cannot drift
 * between the two entries.  Map-first is the point — the fast half of a turn no
 * longer needs the Orders drawer — while the drawer keeps its full list.
 *
 * It is a non-modal dialog: Escape or an outside press closes it, focus enters
 * on the close button and returns to whatever opened it.  No state lives here
 * and nothing imports the theme or the game hook, so the node-environment static
 * tests can render it without mocks.
 */
import React from "react";
import {SPACES} from "../constant/spaces";
import type {SpaceId} from "../types";
import type {SpaceAction} from "./actionAvailability";
import {bi} from "./boardHelpers";

export interface SpaceActionPopoverProps {
  /** The space the popover describes; always named in the header. */
  space: SpaceId;
  locale: "en" | "zh_CN";
  rows: SpaceAction[];
  /**
   * Where the pointer asked for the card, in client pixels.  Omitted means
   * "docked to the space card" — its button has no pointer point to hang from.
   */
  at?: {clientX: number; clientY: number} | null;
  onClose: () => void;
  /** Opens the full Orders drawer for this space; omitted hides the link. */
  onOpenOrders?: () => void;
  /** Whether a seat is allowed to act here (spectator / bot: read only). */
  canAct: boolean;
  testId?: string;
}

/**
 * How far the card may be pushed into the stage before it is clamped back.
 * The stage clips its children (`overflow: hidden`), so a card anchored near an
 * edge would otherwise lose its last rows unreachably.
 */
const EDGE = 8;
const CARD_WIDTH = 300;
const CARD_HEIGHT = 340;

const spaceName = (space: SpaceId, locale: "en" | "zh_CN"): string => {
  const def = SPACES[space];
  if (!def) return space;
  return locale === "zh_CN" ? def.nameZh : def.name;
};

export const SpaceActionPopover = ({
  space, locale, rows, at = null, onClose, onOpenOrders, canAct, testId = "ie-space-actions-popover",
}: SpaceActionPopoverProps): React.JSX.Element => {
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const latestClose = React.useRef(onClose);
  latestClose.current = onClose;

  React.useEffect(() => {
    const node = closeRef.current;
    const restore = document.activeElement as HTMLElement | null;
    node?.focus({preventScroll: true});
    // Escape belongs to the card while it is open.  The board's own key
    // handler is registered earlier and runs on the bubble path, so this one
    // listens in the capture phase and stops the event before the board can
    // cancel targeting or drop the selection underneath the card.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      event.preventDefault();
      event.stopPropagation();
      latestClose.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      // Focus returns to the control that opened the card, unless the player has
      // already moved it somewhere else (a row may have opened a dialog).
      if (restore && restore.isConnected && document.activeElement === document.body) {
        restore.focus({preventScroll: true});
      }
    };
  }, []);

  const enabled = React.useMemo(
    () => rows.filter((row) => row.enabled).sort((a, b) => a.cost - b.cost),
    [rows],
  );
  const refused = React.useMemo(() => rows.filter((row) => !row.enabled), [rows]);
  const title = spaceName(space, locale);

  // Position: the card hangs below-right of the pointer, flipped back inside
  // the stage when it would clip, and always clamped to the visible box.
  // (`window` is absent under the node renderer, which renders the card for its
  // markup only; there the card docks instead.)
  const style: React.CSSProperties | undefined = at === null || typeof window === "undefined" ? undefined : {
    left: Math.max(EDGE, Math.min(at.clientX + 12, window.innerWidth - CARD_WIDTH - EDGE)),
    top: Math.max(EDGE, Math.min(at.clientY + 12, window.innerHeight - CARD_HEIGHT - EDGE)),
  };

  return (
    <div
      className={`ie-space-actions-popover${at === null ? " ie-space-actions-popover-docked" : ""}`}
      style={style}
      role="dialog"
      aria-modal={false}
      aria-label={bi(locale, `Actions in ${title}`, `${title}的行动`)}
      data-testid={testId}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="ie-space-actions-popover-head">
        <span className="ie-space-actions-title" data-testid="ie-space-actions-title">{title}</span>
        <button
          ref={closeRef}
          type="button"
          className="ie-space-actions-close"
          data-testid="ie-space-actions-close"
          aria-label={bi(locale, "Close", "关闭")}
          title={bi(locale, "Close (Esc)", "关闭（Esc）")}
          onClick={() => latestClose.current()}
        >×</button>
      </div>

      {!canAct ? (
        <p className="ie-space-actions-note" data-testid="ie-space-actions-readonly">
          {bi(locale, "Read-only: this seat cannot act here right now.", "只读：本座位当前不能在此行动。")}
        </p>
      ) : enabled.length === 0 ? (
        <p className="ie-space-actions-note" data-testid="ie-space-actions-none">
          {bi(locale, "No action is legal in this space right now.", "此空间当前没有可执行的行动。")}
        </p>
      ) : (
        <div className="ie-space-actions-grid" role="group" aria-label={bi(locale, "Available now", "现在可用")}>
          {/* One accent per surface: the list's first row is the cheapest legal
              move and keeps the filled button; the rest are outlined. */}
          {enabled.map((row, index) => (
            <button
              key={row.uid ?? row.id}
              type="button"
              className={index === 0 ? "ie-btn ie-space-action" : "ie-btn secondary ie-space-action"}
              data-testid={`ie-space-action-${row.uid ?? row.id}`}
              title={row.label}
              onClick={() => {
                row.run();
                latestClose.current();
              }}
            >
              <span className="ie-space-action-label">{row.label}</span>
              {row.cost > 0 && <span className="ie-action-cost" aria-hidden="true"> · {row.cost} CP</span>}
            </button>
          ))}
        </div>
      )}

      {canAct && refused.length > 0 && (
        <details className="ie-space-actions-refused">
          <summary>{bi(locale, `Unavailable (${refused.length})`, `不可用（${refused.length}）`)}</summary>
          <ul>
            {refused.map((row) => (
              <li key={row.uid ?? row.id} data-testid={`ie-space-action-refused-${row.uid ?? row.id}`}>
                <span className="ie-space-action-label">{row.label}</span>
                {row.reason !== undefined && <span className="ie-action-reason">{row.reason}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {onOpenOrders !== undefined && (
        <button
          type="button"
          className="ie-btn secondary ie-btn-xs ie-space-actions-orders"
          data-testid="ie-space-actions-orders"
          onClick={() => {
            onOpenOrders();
            latestClose.current();
          }}
        >
          {bi(locale, "All actions in Orders", "在指令面板查看全部行动")}
        </button>
      )}
    </div>
  );
};
