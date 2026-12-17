/**
 * Markers the printed map board carries besides units: campaign turn, Great War
 * turn, World Tension, and one alliance chit per power on the Alliance Track.
 *
 * Positions are the printed boxes read off `maps/world.jpg` (136 px boxes on a
 * 180 px pitch; alliance boxes at 2227 + 366·box, y = 4656) and agree with the
 * vector board in `PrintedBoard.tsx`.  The scene lays one textured quad each.
 */
import type {AllianceBox, ImperialElegyState, Power} from "../../types";
import {SPACES, SPACE_IDS} from "../../constant/spaces";
import {shrinkMarkers} from "../map-geometry";
import {markerRadius} from "../printedStyle";
import {type PlacedCounter, spaceCounters} from "../spaceCounters";

const radii = shrinkMarkers(SPACE_IDS.map((id) => ({
  id, x: SPACES[id].x, y: SPACES[id].y, radius: markerRadius(SPACES[id]),
})));

export const tableSpaceCounters = (
  game: ImperialElegyState, locale: "en" | "zh_CN" = "en",
): PlacedCounter[] =>
  SPACE_IDS.flatMap((id) => game.spaces[id]
    ? spaceCounters(SPACES[id], game.spaces[id], radii.get(id) ?? markerRadius(SPACES[id]), locale)
    : []);

export interface MapToken {
  key: string;
  x: number;
  y: number;
  art: string;
  /** Edge length in board units; printed counters are a little over 100. */
  size: number;
}

const TURN_Y = 3551;
const GW_TURN_Y = 3757;
const WTT_Y = 3973;
const TRACK_X0 = 5915;
const TRACK_PITCH = 180;

const ALLIANCE_X0 = 2227;
const ALLIANCE_PITCH = 366;
const ALLIANCE_Y = 4656;

/** The printed box index of each alliance state, west to east. */
export const ALLIANCE_INDEX: Record<AllianceBox, number> = {
  taCommitted: 0,
  taAligned: 1,
  neutral: 2,
  teAligned: 3,
  teCommitted: 4,
};

export const ALLIANCE_ART: Record<Power, string> = {
  GE: "GE-Alliance.png",
  UK: "UK-Alliance-Blue.png",
  FR: "FR-Alliance-Blue.png",
  AU: "AU-Alliance.png",
  RU: "RU-Alliance.png",
  OT: "OT-Alliance.png",
};

const clampIndex = (value: number, last: number): number =>
  Math.min(last, Math.max(0, Math.round(value)));

/** Every map-printed marker the current state puts on the sheet. */
export const mapTokens = (G: ImperialElegyState): MapToken[] => {
  const tokens: MapToken[] = [];
  const turn = clampIndex(G.turn - 1, 6);
  tokens.push({key: "turn", x: TRACK_X0 + TRACK_PITCH * turn, y: TURN_Y, art: "Mkr-Turn.png", size: 104});
  if (G.gw !== null) {
    const gwTurn = clampIndex(G.gw.turn, 5);
    tokens.push({key: "gw-turn", x: TRACK_X0 + 2 + TRACK_PITCH * gwTurn, y: GW_TURN_Y, art: "Mkr-Turn-GW.png", size: 104});
  }
  const wtt = clampIndex(G.wtt, 5);
  tokens.push({key: "wtt", x: TRACK_X0 + 6 + TRACK_PITCH * wtt, y: WTT_Y, art: "Mkr-World-Tension.png", size: 104});
  for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]) {
    const state = G.powers[power];
    if (state === undefined) continue;
    const index = ALLIANCE_INDEX[state.alliance] ?? ALLIANCE_INDEX.neutral;
    tokens.push({
      key: `alliance-${power}`,
      x: ALLIANCE_X0 + ALLIANCE_PITCH * index,
      y: ALLIANCE_Y,
      art: ALLIANCE_ART[power],
      size: 112,
    });
  }
  return tokens;
};
