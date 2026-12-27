/**
 * The phone sheet's two gestures, as pure arithmetic so the thresholds are
 * testable without a browser.
 *
 * A drag on the sheet's title bar moves it one position (closed / half / full);
 * a horizontal swipe on the body steps one page along the tab strip, never past
 * either end.  Both are extra channels only: the toggle, the expand button and
 * the tabs stay exactly where they were, and every gesture works with the same
 * `data-open` / `data-expanded` / `data-tab` the buttons write.
 */

/** The three heights the sheet has (`data-open` + `data-expanded`). */
export type SheetPosition = "closed" | "half" | "full";

/** Vertical travel on the title bar before it snaps to the next position. */
export const SHEET_DRAG_PX = 40;

/** Horizontal travel on the body before the tab strip steps. */
export const SHEET_SWIPE_PX = 56;

/**
 * Which position a drag that moved `dy` pixels (up is negative) reaches from
 * `start`.  A decision caps the sheet at half, so an upward drag there does
 * nothing; a drag shorter than the threshold leaves it alone.
 */
export const sheetPosition = (
  start: SheetPosition,
  dy: number,
  decision = false,
): SheetPosition => {
  const order: SheetPosition[] = ["closed", "half", "full"];
  const ceiling = decision ? 1 : 2;
  const index = Math.min(order.indexOf(start), ceiling);
  if (Math.abs(dy) < SHEET_DRAG_PX) return order[index];
  const next = dy < 0 ? index + 1 : index - 1;
  return order[Math.max(0, Math.min(ceiling, next))];
};

/**
 * Which way a swipe went: `1` is left (the next page), `-1` is right (the
 * previous one), `0` is a tap, a vertical scroll or a diagonal short enough to
 * be neither.  The horizontal travel must also dominate the vertical, so a
 * thumb that drifts while scrolling the body never changes the page.
 */
export const swipeDirection = (dx: number, dy: number): -1 | 0 | 1 => {
  if (Math.abs(dx) < SHEET_SWIPE_PX) return 0;
  if (Math.abs(dx) <= Math.abs(dy) * 2) return 0;
  return dx < 0 ? 1 : -1;
};

/**
 * The page `step` tabs from `current` in `direction`: a swipe stops at the ends
 * instead of wrapping, because a wrap would read as a jump to a stranger page.
 */
export const stepTab = <T extends string>(tabs: readonly T[], current: T, direction: -1 | 0 | 1): T => {
  const index = tabs.indexOf(current);
  if (index < 0 || direction === 0) return current;
  const next = index + direction;
  if (next < 0 || next >= tabs.length) return current;
  return tabs[next];
};

/**
 * The item `direction` steps from `current` around a ring: unlike `stepTab`,
 * the ends wrap, because the pinned hand is browsed as a loop over its own
 * cards. An unknown current or no direction is a no-op.
 */
export const stepCyclic = <T>(items: readonly T[], current: T, direction: -1 | 0 | 1): T => {
  const index = items.indexOf(current);
  if (index < 0 || direction === 0) return current;
  return items[(index + direction + items.length) % items.length];
};
