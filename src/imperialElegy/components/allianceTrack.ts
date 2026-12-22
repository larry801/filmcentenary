/**
 * The printed Alliance Track, as data.
 *
 * Five boxes west to east (`ALLIANCE_TRACK`, `engine/italyEntry.ts`): the Triple
 * Alliance's committed and aligned boxes, the neutral box, then the Triple
 * Entente's.  Peacetime each living power's chit sits on its box; a unified Italy
 * prints its own chit beside the powers, carrying its own MPIT column.  Once the
 * Great War runs the track is resolved into `G.gw`'s rosters (25.1), so the
 * reader switches to those.
 *
 * Presentation only, and pure: the map overlay and any future host read the same
 * answer without mounting a component, and every name comes from `allianceBoxLabel`.
 */
import {POWERS, type AllianceBox, type ImperialElegyState, type ItalyMpit, type Power} from "../types";
import {ALLIANCE_TRACK, isItalyUnified, italyAllianceBox, italyMpitOf} from "../engine/italyEntry";

export interface AllianceTrackGroup {
  box: AllianceBox;
  /** Living powers whose chit sits in this box, in seat order. */
  powers: Power[];
}

/** The Great War's two rosters plus the powers that stayed out. */
export interface GreatWarRosters {
  te: Power[];
  ta: Power[];
  neutrals: Power[];
}

export interface AllianceTrackModel {
  /** 25.1: the outbreak resolved the track; `groups` is then the empty peacetime list. */
  greatWar: boolean;
  /** The five printed boxes, occupied powers only; empty once the Great War runs. */
  groups: AllianceTrackGroup[];
  /** The Great War's rosters, when it runs. */
  rosters?: GreatWarRosters;
  /** A unified Italy's chit (8.5); `null` before unification. */
  italy: {box: AllianceBox; mpit: ItalyMpit} | null;
}

/** Every printed box with the living powers on it, in reading order. */
export const allianceTrackGroups = (G: ImperialElegyState): AllianceTrackGroup[] =>
  ALLIANCE_TRACK.map((box) => ({
    box,
    powers: POWERS.filter((power) => {
      const state = G.powers[power];
      return state !== undefined && state.eliminated !== true && state.alliance === box;
    }),
  }));

/**
 * The track as the reader sees it now: the printed boxes before the outbreak, the
 * resolved rosters after it, and Italy's chit whenever it is unified.
 */
export const allianceTrackModel = (G: ImperialElegyState): AllianceTrackModel => {
  const greatWar = G.gw?.active === true;
  const italy = isItalyUnified(G) ? {box: italyAllianceBox(G), mpit: italyMpitOf(G)} : null;
  if (!greatWar || G.gw === null) {
    return {greatWar: false, groups: allianceTrackGroups(G), italy};
  }
  return {
    greatWar: true,
    groups: [],
    rosters: {
      te: G.gw.te.filter((power) => G.powers[power]?.eliminated !== true),
      ta: G.gw.ta.filter((power) => G.powers[power]?.eliminated !== true),
      neutrals: G.gw.neutrals.filter((power) => G.powers[power]?.eliminated !== true),
    },
    italy,
  };
};
