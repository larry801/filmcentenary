/**
 * The phone sheet's interruption restore rule. A decision or battle raises the
 * sheet on Orders at half height; when it ends, the page and sheet state the
 * reader had before are restored — unless the reader deliberately changed the
 * page, collapsed the sheet or expanded it in the meantime. Pure, so the "own
 * choice wins" branch is testable without a browser.
 */
import type {MobileTab} from "./modelValues";

export interface MobilePageState {
  tab: MobileTab;
  trayOpen: boolean;
  trayExpanded: boolean;
}

/** The page the board forces while a decision or battle owns the screen. */
export const DECISION_PAGE: MobilePageState = {tab: "orders", trayOpen: true, trayExpanded: false};

export const pageSnapshot = (tab: MobileTab, trayOpen: boolean, trayExpanded: boolean): MobilePageState =>
  ({tab, trayOpen, trayExpanded});

/** True when the reader has not touched the page since the interruption forced it. */
export const pageStillForced = (
  current: MobilePageState,
  forced: MobilePageState = DECISION_PAGE,
): boolean =>
  current.tab === forced.tab && current.trayOpen === forced.trayOpen && current.trayExpanded === forced.trayExpanded;
