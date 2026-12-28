/**
 * The phone's single bottom sheet.
 *
 * Below 768 px the map and the turn panel / player panel / hand tray become one
 * sheet with a tab bar: Orders, Hand, Panel, Log (and War while a war runs).  The
 * sheet is controlled from outside (`BoardLayout` + `useBoardModel`), so this
 * component owns markup only:
 *
 *   open/expanded   the tray's two positions: peek (closed), half, full
 *   tab/tabs        which body is in front, and which tabs exist
 *   decision        a decision is owed, so the sheet must never pass half
 *
 * `data-open` / `data-expanded` / `data-tab` / `data-decision` are the contract
 * with the stylesheet: every height and show/hide below 768 px is CSS, nothing
 * is unmounted when a tab is not selected (the panels' state and test ids
 * survive a switch), and on desktop the wrapper and body are `display: contents`
 * so the three panels keep their grid areas and the tab bar is hidden.
 */
import React from "react";
import {Icon, type IconName} from "./Icon";
import {bi} from "./boardHelpers";
import type {MobileTab} from "./modelValues";
import {useRovingTabs} from "./useRovingTabs";
import {sheetPosition, swipeDirection, stepTab, type SheetPosition} from "./sheetGesture";

export interface MobileDockTab {
  key: MobileTab;
  label: string;
  /** The tab's icon; the printed family, 16 px, over its label on a phone. */
  icon?: IconName;
  /** Optional marker on the tab, e.g. "!" for an owed decision or "⚔" for war. */
  badge?: React.ReactNode;
}

export interface MobileDockProps {
  open: boolean;
  expanded: boolean;
  tab: MobileTab;
  tabs: MobileDockTab[];
  onTab: (tab: MobileTab) => void;
  onToggleOpen: () => void;
  onToggleExpanded: () => void;
  /** A decision or battle is owed: the sheet may open to half, never higher. */
  decision: boolean;
  locale: "en" | "zh_CN";
  children: React.ReactNode;
  /** The phone layout: enables the drag and swipe gestures (desktop has none). */
  phone?: boolean;
  /**
   * Where a drag on the title bar lands. The host writes the same
   * `trayOpen`/`trayExpanded` pair the toggle and expand buttons write.
   */
  onSheetPosition?: (position: SheetPosition) => void;
}

/**
 * Whether a pointer target sits over something the swipe must leave alone: a
 * text field, a select, its label, or a row that scrolls horizontally.  Buttons
 * are not excluded — a tap is shorter than the swipe threshold and its click
 * passes, while a swipe that starts on a card or an action row still turns the
 * page, which is what makes the hand and orders pages usable.
 */
const ownsPointer = (target: EventTarget | null, root: Element | null): boolean => {
  const node = target as (Element & {closest?: (selector: string) => Element | null}) | null;
  if (node === null || typeof node.closest !== "function") return false;
  if (node.closest("input, select, textarea, label, a, summary") !== null) return true;
  // Deciding by geometry rather than by a class list means a new chip row is
  // covered without another rule: any ancestor that scrolls sideways keeps its
  // own horizontal drag.
  for (let el: Element | null = node; el !== null && el !== root; el = el.parentElement) {
    if (el.scrollWidth - el.clientWidth > 1) return true;
  }
  return false;
};

export const MobileDock = ({
  open, expanded, tab, tabs, onTab, onToggleOpen, onToggleExpanded, decision, locale, children,
  phone = false, onSheetPosition,
}: MobileDockProps) => {
  const canExpand = open && !decision;
  const isExpanded = canExpand && expanded;
  const chevron = <Icon name={open ? "chevron-down" : "chevron-up"} size={16}/>;
  const choose = (key: MobileTab) => {
    onTab(key);
    // Choosing a body while the sheet is folded brings it back to half height
    // (the model opens it without expanding it).
    if (!open) onToggleOpen();
  };
  // The tab strip is one tab stop: arrows/Home/End move between the tabs and
  // select as they focus, exactly like the other tablists in the board.
  const roving = useRovingTabs(tabs.map((entry) => entry.key), tab, (key) => choose(key as MobileTab));
  // The expand control only means anything while the sheet is open, and a
  // decision caps the sheet at half height, so both cases ignore the click.
  const expand = () => {
    if (!canExpand) return;
    onToggleExpanded();
  };

  /* ------------------------------ gestures ------------------------------ */
  // A drag on the title bar changes the sheet's position; a horizontal swipe on
  // the body steps one page. Both are secondary to the buttons above and below
  // them, which stay in place. The threshold arithmetic lives in
  // `sheetGesture.ts`; this component only turns pointers into those numbers.
  const drag = React.useRef<{y: number} | null>(null);
  const swipe = React.useRef<{x: number; y: number} | null>(null);
  // One flag for "this gesture already did something", so the click the browser
  // synthesizes on release cannot also press the control under the finger.
  const consumed = React.useRef(false);
  const [dragging, setDragging] = React.useState(false);

  const position: SheetPosition = !open ? "closed" : isExpanded ? "full" : "half";
  const gestures = phone && onSheetPosition !== undefined;

  /**
   * The whole bar starts a drag, its buttons included: a press shorter than the
   * threshold leaves the position alone and lets the button's click through, so
   * the tabs and the two toggles behave exactly as before; a real drag lands on
   * the next position and swallows the click it would otherwise have fired.
   */
  const onBarDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!gestures) return;
    consumed.current = false;
    drag.current = {y: event.clientY};
  };
  /**
   * The pointer is captured only once the press has become a drag.  Capturing
   * on `pointerdown` would redirect the release (and the click that follows it)
   * to the bar, so a plain tap on a tab or a toggle would stop working.
   */
  const onBarMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!gestures) return;
    const start = drag.current;
    if (start === null || dragging) return;
    if (Math.abs(event.clientY - start.y) < 8) return;
    setDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // No active pointer to capture (a synthetic one).
    }
  };
  const onBarUp = (event: React.PointerEvent<HTMLElement>) => {
    if (!gestures) return;
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (start === null) return;
    const dy = event.clientY - start.y;
    const next = sheetPosition(position, dy, decision);
    if (next === position) return;
    consumed.current = Math.abs(dy) >= 8;
    onSheetPosition?.(next);
  };
  const onBarCancel = () => {
    drag.current = null;
    setDragging(false);
  };

  const onBodyDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!phone) return;
    // A fresh press clears the previous gesture's click guard before any early
    // return, so a tap on a control is never mistaken for that stale click.
    consumed.current = false;
    if (event.pointerType === "mouse") return;
    if (ownsPointer(event.target, event.currentTarget)) return;
    swipe.current = {x: event.clientX, y: event.clientY};
  };
  const onBodyUp = (event: React.PointerEvent<HTMLElement>) => {
    if (!phone) return;
    const start = swipe.current;
    swipe.current = null;
    if (start === null) return;
    const direction = swipeDirection(event.clientX - start.x, event.clientY - start.y);
    if (direction === 0) return;
    const next = stepTab(tabs.map((entry) => entry.key), tab, direction);
    if (next === tab) return;
    consumed.current = true;
    choose(next);
  };
  const onBodyCancel = () => { swipe.current = null; };

  // The gesture's own click is dropped at the dock, in the capture phase, so it
  // never reaches the tab or button the finger released over.
  const onClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!consumed.current) return;
    consumed.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      className="ie-mobile-dock"
      data-testid="ie-mobile-dock"
      data-open={open ? "true" : "false"}
      data-expanded={isExpanded ? "true" : "false"}
      data-tab={tab}
      data-decision={decision ? "true" : "false"}
      data-dragging={dragging ? "true" : undefined}
      onClickCapture={onClickCapture}
    >
      <header
        className="ie-mobile-bar"
        onPointerDown={onBarDown}
        onPointerMove={onBarMove}
        onPointerUp={onBarUp}
        onPointerCancel={onBarCancel}
      >
        <button
          type="button"
          className="ie-mobile-toggle"
          data-testid="ie-mobile-toggle"
          aria-expanded={open}
          aria-controls="ie-mobile-body"
          aria-label={open ? bi(locale, "Collapse the panel", "收起面板") : bi(locale, "Expand the panel", "展开面板")}
          title={open ? bi(locale, "Collapse the panel", "收起面板") : bi(locale, "Expand the panel", "展开面板")}
          onClick={onToggleOpen}
        >
          <span aria-hidden="true">{chevron}</span>
        </button>

        <div className="ie-mobile-tabs" role="tablist" aria-label={bi(locale, "Board sections", "面板分页")}>
          {tabs.map(({key, label, icon, badge}) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`ie-mobile-tab-${key}`}
              data-testid={`ie-mobile-tab-${key}`}
              aria-selected={key === tab}
              aria-controls="ie-mobile-body"
              className={`ie-mobile-tab${key === tab ? " selected" : ""}${key === "orders" && decision ? " urgent" : ""}`}
              {...roving(key)}
              onClick={() => choose(key)}
            >
              {icon !== undefined && <span className="ie-mobile-tab-icon" aria-hidden="true"><Icon name={icon} size={16}/></span>}
              <span className="ie-mobile-tab-label">{label}</span>
              {badge !== undefined && badge !== null && <span className="ie-mobile-tab-badge">{badge}</span>}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="ie-mobile-expand"
          data-testid="ie-mobile-expand"
          disabled={!canExpand}
          aria-pressed={isExpanded}
          aria-label={isExpanded ? bi(locale, "Half-height panel", "半屏面板") : bi(locale, "Full-height panel", "全屏面板")}
          title={isExpanded ? bi(locale, "Half-height panel", "半屏面板") : bi(locale, "Full-height panel", "全屏面板")}
          onClick={expand}
        >
          <span aria-hidden="true"><Icon name={isExpanded ? "minimize" : "maximize"} size={16}/></span>
        </button>

      </header>

      <div
        className="ie-mobile-body"
        id="ie-mobile-body"
        data-testid="ie-mobile-body"
        role="tabpanel"
        aria-labelledby={tabs.some((entry) => entry.key === tab) ? `ie-mobile-tab-${tab}` : undefined}
        tabIndex={-1}
        onPointerDown={onBodyDown}
        onPointerUp={onBodyUp}
        onPointerCancel={onBodyCancel}
      >
        {children}
      </div>
    </div>
  );
};
