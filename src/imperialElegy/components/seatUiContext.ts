import React from "react";
import {ImperialElegyState, Power} from "../types";
import type {SeatStatus} from "./SeatStrip";

/** Hotseat-only bridge between the seat strip (local.tsx) and the six mounted boards; an online board gets the no-op default. */
export interface SeatUi {
  currentSeat: Power | null;
  onSwitchSeat?: (power: Power) => void;
  onGameState?: (G: ImperialElegyState) => void;
  /** The seat tabs the shell derives, rendered inside the board's top row. */
  seats?: SeatStatus[];
  /** The hotseat shell's own controls, in the board menu to avoid a second header row. */
  shellMenu?: React.ReactNode;
}

export const SeatUiContext = React.createContext<SeatUi>({currentSeat: null});
