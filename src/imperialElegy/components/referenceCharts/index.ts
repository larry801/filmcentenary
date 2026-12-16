/**
 * The eleven published reference charts transcribed as bilingual markup, keyed by
 * the same ids as `CHARTS` in `ChartLightbox.tsx`.  A missing transcription is a
 * bug, not a fallback: `chartTextById` resolves all eleven and the tests assert it.
 */
import {BOT_PLAYER_AID_1} from "./botPlayerAid1";
import {BOT_PLAYER_AID_2} from "./botPlayerAid2";
import {COLONIAL_GREAT_WARS} from "./colonialGreatWars";
import {COMBAT_CRT} from "./combatCrt";
import {COUNTER_COUNT} from "./counterCount";
import {CRISIS} from "./crisis";
import {INFLUENCE_TRACK} from "./influenceTrack";
import {ITALY_LEGEND} from "./italyLegend";
import {MAP_FLASHPOINTS} from "./mapFlashpoints";
import {SEQUENCE_OF_PLAY} from "./sequenceOfPlay";
import {WAR_AIMS_MINORS} from "./warAimsMinors";
import type {ChartText} from "./types";

export type {Bi, ChartBlock, ChartSection, ChartText} from "./types";

/** The eleven transcriptions, in the published chart order. */
export const CHART_TEXTS: readonly ChartText[] = [
  MAP_FLASHPOINTS,
  COMBAT_CRT,
  COLONIAL_GREAT_WARS,
  WAR_AIMS_MINORS,
  CRISIS,
  INFLUENCE_TRACK,
  ITALY_LEGEND,
  SEQUENCE_OF_PLAY,
  COUNTER_COUNT,
  BOT_PLAYER_AID_1,
  BOT_PLAYER_AID_2,
];

const BY_ID = new Map(CHART_TEXTS.map((chart) => [chart.id, chart]));

/** The transcription of one chart, or `undefined` when it has none. */
export const chartTextById = (id: string): ChartText | undefined => BY_ID.get(id);
