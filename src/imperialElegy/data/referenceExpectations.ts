/**
 * Independent reference expectations for the map and tracks, each read from a
 * source other than `constant/spaces.ts`:
 *
 *  - `PLAYBOOK_START_KEYS` from the saved campaign-setup markers
 *    (`data/generated/campaign-setup.json`, authoritative — the UK colonial marker
 *    is on box 7) and the circled spaces on the printed displays.
 *  - `TRACK_LENGTHS` and the printed-value tables from the six display images in
 *    `public/imperial-elegy/displays/`; an array is indexed by track box.
 *  - `ZONE_ALIASES`, `NON_SPACE_ZONES`, `SPACES_WITHOUT_ZONE` from the VASSAL
 *    `Main Map` zone metadata (`data/generated/module.json`).
 *
 * Reference data only; the assertions live in `mapValidation.test.ts`.
 */
import {Power} from "../types";

export interface KeyStart {
  territorial: number;
  colonial: number;
  arab?: number;
}

/** Campaign setup key totals, read from the playbook display markers. */
export const PLAYBOOK_START_KEYS: Record<Power, KeyStart> = {
  GE: {territorial: 5, colonial: 0},
  // The saved marker is on Colonial Key-7, not 9. India counts twice (Crown Jewel),
  // so the seven boxes are Canada, South Africa, India (x2), Bengal, Singapore and Australia/New Zealand.
  UK: {territorial: 5, colonial: 7},
  FR: {territorial: 9, colonial: 0},
  AU: {territorial: 9, colonial: 0},
  RU: {territorial: 12, colonial: 0},
  OT: {territorial: 8, colonial: 0, arab: 5},
};

/** Manpower per key-track box, transcribed from the displays; indexed by keys held. */
export const KEY_MANPOWER_EXPECTED: Record<Power, number[]> = {
  GE: [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5],
  UK: [1, 1, 1, 2, 2, 3],
  FR: [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5],
  AU: [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5],
  RU: [2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 6],
  OT: [1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4],
};

export interface TrackLengths {
  stability: number;
  industryCards: number;
  keyManpower: number;
  secondaryKeyManpower?: number;
}

/**
 * Printed boxes per display. A final box printing only "AUTO VICTORY" is omitted
 * (GE/FR/AU 15, RU 20, OT 14); one that also prints manpower is kept (UK 17+).
 */
export const TRACK_LENGTHS: Record<Power, TrackLengths> = {
  GE: {stability: 7, industryCards: 8, keyManpower: 15},
  UK: {stability: 7, industryCards: 7, keyManpower: 6, secondaryKeyManpower: 18},
  FR: {stability: 7, industryCards: 7, keyManpower: 15},
  AU: {stability: 7, industryCards: 7, keyManpower: 15},
  RU: {stability: 7, industryCards: 7, keyManpower: 20},
  OT: {stability: 7, industryCards: 7, keyManpower: 14, secondaryKeyManpower: 7},
};

/**
 * Printed UK Colonial Keys manpower: box 4 = 1, box 8 = 2, box 12 = 3, 17+ = 4.
 * Box 14 prints "+1 card", a card bonus, so it is not asserted here.
 */
export const UK_SECONDARY_KEY_MANPOWER_EXPECTED: {index: number; value: number}[] = [
  {index: 7, value: 1},
  {index: 8, value: 2},
  {index: 9, value: 2},
  {index: 10, value: 2},
  {index: 11, value: 2},
  {index: 12, value: 3},
  {index: 13, value: 3},
  {index: 14, value: 3},
  {index: 15, value: 3},
  {index: 16, value: 3},
  {index: 17, value: 4},
];

/**
 * 33.6's Arab key spaces for the Ottomans, duplicated intentionally so a change in
 * the engine constant cannot make the validation agree with itself.
 */
export const OT_ARAB_KEY_SPACES: string[] = ["syria", "mecca", "baghdad", "mosul", "palestine"];

/** `Main Map` zone names that are not spaces. */
export const NON_SPACE_ZONES: string[] = [
  "End Phase Build Box",
  "The Alliance Track",
  "Wartime Initiative Order",
  "VP & PP",
];

/**
 * Spaces absent from the generated `Main Map` zones: the North America inset, the
 * Africa inset and Rome. VASSAL has no zone for the Papal capital, so Rome's
 * coordinates are reviewed against the map image rather than a bounding box.
 */
export const SPACES_WITHOUT_ZONE: string[] = [
  "the-south",
  "mexico",
  "rome",
  "morocco",
  "nigeria",
  "cameroon",
  "west-congo",
  "central-congo",
  "east-africa",
  "somalia",
  "sudan",
  "southwest-africa",
  "rhodesia",
  "madagascar",
];

/** Printed zone-name typos/aliases mapped directly to a space id. */
export const ZONE_ALIASES: Record<string, string> = {
  "Austrila & New Zeland": "australia-new-zealand",
  Aquitane: "aquitaine",
  Popmerania: "pomerania",
  "Afganistan - The Great Game": "afghanistan",
  "Alsace Lorraine": "alsace-lorraine",
  "St Petersburg": "st-petersburg",
};

/** Region suffixes the VASSAL map appends to some zone names. */
export const ZONE_REGION_SUFFIXES: string[] = [
  "Low Countries",
  "Central Europe",
  "Balkans",
  "Africa",
  "Caucasus",
  "The Great Game",
  "China & Japan",
];

/** Maximum allowed difference between a space's x/y and a zone's bbox centre. */
export const ZONE_CENTER_TOLERANCE = 2;
