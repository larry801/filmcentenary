/**
 * Which turn-panel body is in front. The three bodies (Orders, War, Log) are chosen in
 * two places — the desktop tab strip and the phone's bottom sheet — so the mapping
 * lives here: the model stores `railTab`, the dock `mobileTab`.
 *
 * The War body is always present: a declaration happens before any war exists, so
 * hiding the tab until a war starts pushed declarations back onto the map.
 */
import type {MobileTab} from "./modelValues";

/** The bodies a turn panel can show. */
export type TurnTab = "action" | "war" | "log";

/** The reading order of the bodies. */
export const turnTabKeys = (): TurnTab[] => ["action", "war", "log"];

/** The requested body, or Orders when the name is not one of the three. */
export const resolveTurnTab = (requested: string): TurnTab =>
  turnTabKeys().includes(requested as TurnTab) ? requested as TurnTab : "action";

/** The dock body for a turn-panel body; Hand/Mat have no counterpart. */
export const mobileTabForTurnTab = (tab: TurnTab): MobileTab =>
  tab === "war" ? "war" : tab === "log" ? "log" : "orders";

/** The turn-panel body a dock tab leaves in front. */
export const turnTabForMobileTab = (tab: MobileTab): TurnTab =>
  tab === "war" ? "war" : tab === "log" ? "log" : "action";
