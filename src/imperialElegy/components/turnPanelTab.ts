/**
 * Which turn-panel body is in front. The bodies (Orders, War, Tracks, Log) are chosen
 * in two places — the desktop tab strip and the phone's bottom sheet — so the mapping
 * lives here: the model stores `mobileTab`.
 *
 * The War body is always present: a declaration happens before any war exists, so
 * hiding the tab until a war starts pushed declarations back onto the map. The Tracks
 * body (8.0's matrix beside the printed Alliance Track) is a desktop page: the phone
 * opens the same panel as a sheet from the map's View menu, so it never holds the
 * dock's `tracks` page.
 */
import type {MobileTab} from "./modelValues";

/** The bodies a turn panel can show. */
export type TurnTab = "action" | "war" | "tracks" | "log";

/** The reading order of the bodies. */
export const turnTabKeys = (): TurnTab[] => ["action", "war", "tracks", "log"];

/** The requested body, or Orders when the name is not one of the four. */
export const resolveTurnTab = (requested: string): TurnTab =>
  turnTabKeys().includes(requested as TurnTab) ? requested as TurnTab : "action";

/** The dock body for a turn-panel body; Hand/Mat have no counterpart. */
export const mobileTabForTurnTab = (tab: TurnTab): MobileTab =>
  tab === "war" ? "war" : tab === "tracks" ? "tracks" : tab === "log" ? "log" : "orders";

/** The turn-panel body a dock tab leaves in front. */
export const turnTabForMobileTab = (tab: MobileTab): TurnTab =>
  tab === "war" ? "war" : tab === "tracks" ? "tracks" : tab === "log" ? "log" : "action";
