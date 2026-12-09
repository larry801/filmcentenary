/**
 * Which seats of a match a human can take; kept free of React/MUI so it can be
 * unit tested in node.  Invite links list only human seats, and a join URL aimed at
 * a bot seat is refused with an explanation instead of a server 409.  Other games
 * seat exactly their players, so `null` ("no filtering") is the answer there.
 */

import {Player} from "../../Game";
import {imperialElegyName} from "../../constant/multi-games";
import {IE_SEATS, seatPower} from "../../imperialElegy/configuration";
import type {Power} from "../../imperialElegy/types";

/** The bot powers named by a match's `setupData`, ignoring anything unknown. */
const botPowersIn = (setupData?: Record<string, unknown>): Set<Power> => {
    const raw = setupData?.bots;
    if (!Array.isArray(raw)) return new Set<Power>();
    return new Set<Power>(
        raw.filter((power): power is Power => typeof power === "string" && (IE_SEATS as readonly string[]).includes(power)),
    );
};

/**
 * The joinable seats of a match, or `null` when every seat is joinable.
 *
 * Imperial Elegy seats all six powers; the Rule 34 bot's seats are named in the
 * metadata (seated at creation) and in `setupData.bots`, so a seat is human when it
 * is a real seat and not a bot power.  `Player.SPECTATE` is never a seat.
 */
export const humanSeatIds = (
    gameName: string,
    players: Map<Player, string | null>,
    setupData?: Record<string, unknown>,
): Set<string> | null => {
    if (gameName !== imperialElegyName) return null;
    const bots = botPowersIn(setupData);
    const seats = new Set<string>();
    players.forEach((_name, seat) => {
        if (seat === Player.SPECTATE) return;
        const power = seatPower(seat);
        if (power !== undefined && bots.has(power)) return;
        seats.add(seat);
    });
    return seats;
};

export default humanSeatIds;
