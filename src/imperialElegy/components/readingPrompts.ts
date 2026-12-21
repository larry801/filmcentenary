/**
 * "The reader is on the History page" — the one predicate behind deferring
 * prompts while someone reads the log.
 *
 * Reading history is not a modal state: the phone keeps the log in its bottom
 * sheet (which must be open on the Log tab), the desktop keeps it in the right
 * archive column (open, with the player panel not covering it), and the
 * reference drawer shows the same list under its own Log tab.  Anything that
 * would raise a report or drag the page away consults this instead of guessing.
 */
import type {MobileTab} from "./modelValues";

export interface ReadingView {
  isPhone: boolean;
  /** The page in front: the dock's tab on a phone, the archive's tab on desktop. */
  mobileTab: MobileTab;
  /** The phone sheet is up (a collapsed sheet shows no page). */
  trayOpen: boolean;
  /** The desktop archive column is open. */
  panelOpen: boolean;
  /** The player panel owns the right column in place of the archive. */
  playerPanelOpen: boolean;
  /** The reference drawer is open on its History tab (`rules:log`). */
  logAnchor: boolean;
}

/** Whether the log itself is the page in front, in the shell the reader has. */
export const historyInFront = (view: ReadingView): boolean => {
  if (view.logAnchor) return true;
  if (view.isPhone) return view.mobileTab === "log" && view.trayOpen;
  return view.mobileTab === "log" && view.panelOpen && !view.playerPanelOpen;
};

/**
 * Whether prompts hold while the reader is on History: the preference is on and
 * the log is in front.  Off (or anywhere else) keeps today's immediate behaviour.
 */
export const deferredWhileReading = (enabled: boolean, view: ReadingView): boolean =>
  enabled && historyInFront(view);

/**
 * The phone sheet's jump to Orders, on the owed decision's rising edge: forced
 * unless the reader is on History, where the page stays theirs and nothing is
 * remembered to restore afterwards.
 */
export const forcesDecisionPage = (owed: boolean, wasOwed: boolean, reading: boolean): boolean =>
  owed && !wasOwed && !reading;

/**
 * The desktop panel opening because this seat owes a decision or a battle: not
 * while the reader is on History, whose log is that same panel.
 */
export const opensPanelForPrompt = (hasPrompt: boolean, reading: boolean): boolean =>
  hasPrompt && !reading;
