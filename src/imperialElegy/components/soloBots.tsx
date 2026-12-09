/**
 * The headless bot seat of a solo match.  Only the player's board is mounted, so
 * the five bot seats need a driver that renders no seat interface; it mounts one
 * of boardgame.io's per-seat clients and submits the same Rule 34 decision the
 * hotseat shell would; `moves` stay on that client so the engine sees the bot's
 * player id.  `useBotAutoSubmit` owns the loop for both shells.
 */
import React from "react";
import {Ctx} from "boardgame.io";
import {ImperialElegyState, Power} from "../types";
import {powerForPlayer, useBotAutoSubmit} from "./botDriver";

export interface SoloBotSeatProps {
  G: ImperialElegyState;
  ctx: Ctx;
  moves: Record<string, (...args: any[]) => void>;
  playerID: string | null;
}

/**
 * Raised when a bot's own escape move was refused too: the match can no longer
 * advance automatically.  A context, not a prop, because boardgame.io's `Client`
 * only forwards its own props and the page must not rebuild the cached client.
 */
export interface SoloStuckDetail {
  power: Power;
  reason: string;
  move: string;
}

export const SoloStuckContext = React.createContext<((detail: SoloStuckDetail) => void) | undefined>(undefined);

export {powerForPlayer};

/** Drive one bot seat and render nothing. */
export const SoloBotSeat = ({G, ctx, moves, playerID}: SoloBotSeatProps) => {
  const reportStuck = React.useContext(SoloStuckContext);
  const viewer = powerForPlayer(playerID);
  useBotAutoSubmit({
    G,
    ctx,
    moves,
    viewer,
    enabled: true,
    label: "[IE solo bot]",
    onStuck: viewer === null || reportStuck === undefined
      ? undefined
      : (detail) => reportStuck({power: viewer, ...detail}),
  });
  return null;
};
