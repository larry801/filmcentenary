import React from "react";
import {Ctx} from "boardgame.io";
import {ImperialElegyState} from "../types";
import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {BotSeatsContext} from "./botContext";
import {SeatUiContext} from "./seatUiContext";
import {powerForPlayer, useBotAutoSubmit} from "./botDriver";
import {IEBoardBoundary} from "./ErrorBoundary";

export interface IEBoardProps {
  G: ImperialElegyState;
  ctx: Ctx;
  moves: Record<string, (...args: any[]) => void>;
  playerID: string | null;
  isConnected?: boolean | null;
  matchID?: string;
  /** The seat's credentials, passed down by the boardgame.io React client. */
  credentials?: string;
  /**
   * boardgame.io's own flag: true when a remote transport is attached.  Hotseat
   * and solo play run a local master, so there is no server log to fetch.
   */
  isMultiplayer?: boolean;
  hotseat?: boolean;
  /** Whether Rule 34's seat hand-over control is offered (default true; the solo page turns it off). */
  allowSeatHandover?: boolean;
  /** Whether the hand tray starts expanded (default collapsed: the map needs the height and one press opens it). */
  handOpen?: boolean;
  /** Draw every hand card's operations inline, for rules-level tests and embedders. */
  expandHand?: boolean;
  /** Open the player panel from the first render (embeds and static-markup suites). */
  playerPanelOpen?: boolean;
  /** Published plugin data read only for the one-step undo; the snapshot never leaves the authoritative side. */
  plugins?: {[name: string]: {data?: unknown}};
}

/** The full board for the seat that is in front of the reader. */
const VisibleSeat = React.memo(function VisibleSeat(props: IEBoardProps) {
  const model = useBoardModel(props);
  return <BoardLayout model={model}/>;
});

/**
 * A hotseat seat that is *not* in front.  Building five hidden boards was 81 % of the
 * page's DOM; a hidden seat still owes the match its bot, which `useBotAutoSubmit`
 * submits without drawing anything (Rule 34 needs that client).
 */
const HiddenSeat = React.memo(function HiddenSeat(props: IEBoardProps) {
  const botSeats = React.useContext(BotSeatsContext)?.seats;
  const viewer = powerForPlayer(props.playerID);
  useBotAutoSubmit({
    G: props.G,
    ctx: props.ctx,
    moves: props.moves,
    viewer,
    enabled: props.hotseat === true && viewer !== null && (botSeats?.has(viewer) ?? false),
  });
  return null;
});

/**
 * The board composes the state hook (`useBoardModel`) with the presentational layout,
 * which owns every test id and CSS class.  Only the seat in front renders in the
 * hotseat shell (see `HiddenSeat`); online/solo boards render fully.
 */
export const ImperialElegyBoard = (props: IEBoardProps) => {
  // A test renderer may mock `useContext` without the provider's default value;
  // the shared default (`currentSeat: null`) is what a missing value means.
  const currentSeat = React.useContext(SeatUiContext)?.currentSeat ?? null;
  const seat = powerForPlayer(props.playerID);
  const hidden = props.hotseat === true && currentSeat !== null && seat !== currentSeat;
  // A render or effect error in the visible board must not take the whole page
  // down: the boundary keeps the failure on the board and shows a localized way
  // out.  `HiddenSeat` is deliberately outside it — it draws nothing, and a
  // bot's failure should not replace the board the reader is looking at.
  return hidden ? <HiddenSeat {...props}/> : (
    <IEBoardBoundary>
      <VisibleSeat {...props}/>
    </IEBoardBoundary>
  );
};
