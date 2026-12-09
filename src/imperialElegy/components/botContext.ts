/**
 * React context carrying the hotseat bot-seat set into every BoardClient
 * instance without circular imports between local.tsx and board.tsx.  It also
 * publishes a handover callback so a seat's own board can hand itself to the
 * bot, or take itself back, while the match runs; a standalone online board
 * gets the default value (the join page owns handover through the lobby API).
 */
import React from "react";
import {Power} from "../types";

export interface BotSeatsValue {
  /** Seats the bot plays right now. */
  seats: ReadonlySet<Power>;
  /**
   * Hand `power` to the bot (`bot: true`) or take it back.  Only in the local
   * hotseat shell, where the person at the keyboard owns every seat.
   */
  setSeatBot?: (power: Power, bot: boolean) => void;
}
export const DEFAULT_BOT_SEATS: BotSeatsValue = {seats: new Set<Power>()};

export const BotSeatsContext = React.createContext<BotSeatsValue>(DEFAULT_BOT_SEATS);
