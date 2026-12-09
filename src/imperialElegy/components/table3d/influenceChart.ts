/**
 * The printed Major Power Influence Track (MPIT), as arithmetic.
 *
 * The chart image (`public/imperial-elegy/charts/influence-track.png`, 1854 x
 * 2746) prints one ladder per major power.  Each column's box centres and the
 * row pitch are fixed; they were read off the published chart and pinned to
 * the setup markers in `campaign-setup.json`:
 *
 *   - columns: GE 215, UK 448, FR 684, AU 916, RU 1151, OT 1389, IT 1630 px;
 *   - box 0's centre at y = 613, then a box every 170 px (11 boxes).
 *
 * The table lays the chart beside the map sheet.  A click on the table is
 * unprojected to board units, converted into the chart's own pixels, and this
 * module says which power's ladder it landed on.  Italy's column is printed
 * here but is not one of the six seats, so it is read from `G.italyMpit`.
 */
import type {Power} from "../../types";
import type {BoardBox, Vec2} from "./camera";

export type ChartPower = Power | "IT";
export type MpitTrack = "te" | "ta" | "neutral";

/**
 * The chart's placement controls, threaded from the board to the table.
 *
 * Kept beside the chart geometry rather than in `TableMap` so the sheet's
 * `MapPanel` can name the prop without importing the lazy three.js chunk.
 */
export interface TableMpitControl {
  /** The seat may place a marker now (its own action phase). */
  canPlace: boolean;
  /** It can pay the 1 CP. */
  canAfford: boolean;
  /** Why it cannot, when the phase rather than the seat blocks it. */
  reason?: string;
  place: (power: Power, track: MpitTrack) => void;
}

/** The chart's footprint on the table, in board units. */
export const INFLUENCE_CHART: BoardBox = {x: 8026, y: 1531, width: 1620, height: 2400};

/** The published chart image, in its own pixels. */
export const CHART_IMAGE = {width: 1854, height: 2746};

export const CHART_COLUMNS: readonly {power: ChartPower; x: number}[] = [
  {power: "GE", x: 215},
  {power: "UK", x: 448},
  {power: "FR", x: 684},
  {power: "AU", x: 916},
  {power: "RU", x: 1151},
  {power: "OT", x: 1389},
  {power: "IT", x: 1630},
];

/** Box 0's centre and the step to the next box, in chart pixels. */
export const CHART_ROW_Y0 = 613;
export const CHART_ROW_PITCH = 170;
export const CHART_ROWS = 11;
/** A box's printed half-width/height, with a little slack for a finger. */
const COLUMN_TOLERANCE = 95;
const ROW_TOP = CHART_ROW_Y0 - 79;
const ROW_BOTTOM = CHART_ROW_Y0 + (CHART_ROWS - 1) * CHART_ROW_PITCH + 79;

/** The centre of `power`'s box holding `value`, in chart pixels. */
export const chartPosition = (power: ChartPower, value: number): {x: number; y: number} => {
  const column = CHART_COLUMNS.find((entry) => entry.power === power) ?? CHART_COLUMNS[0];
  const v = Math.min(CHART_ROWS - 1, Math.max(0, Math.floor(value)));
  return {x: column.x, y: CHART_ROW_Y0 + v * CHART_ROW_PITCH};
};

/** The nearest ladder a chart-pixel point falls on, or null outside the grid. */
export const chartHitFromImage = (point: Vec2): {power: ChartPower; columnX: number} | null => {
  if (point.y < ROW_TOP || point.y > ROW_BOTTOM) return null;
  let best: {power: ChartPower; columnX: number} | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const column of CHART_COLUMNS) {
    const distance = Math.abs(point.x - column.x);
    if (distance < bestDistance) {
      best = {power: column.power, columnX: column.x};
      bestDistance = distance;
    }
  }
  return bestDistance <= COLUMN_TOLERANCE ? best : null;
};

/** Board point -> the chart's own pixels, or null when outside the chart. */
export const boardToChart = (point: Vec2): Vec2 | null => {
  const x = ((point.x - INFLUENCE_CHART.x) / INFLUENCE_CHART.width) * CHART_IMAGE.width;
  const y = ((point.y - INFLUENCE_CHART.y) / INFLUENCE_CHART.height) * CHART_IMAGE.height;
  return x < 0 || y < 0 || x > CHART_IMAGE.width || y > CHART_IMAGE.height ? null : {x, y};
};

/** Board point -> the ladder it is over, or null. */
export const chartHitFromBoard = (point: Vec2): {power: ChartPower; columnX: number} | null => {
  const chart = boardToChart(point);
  return chart === null ? null : chartHitFromImage(chart);
};

/** The printed counter a marker wears on the chart. */
export const chartMarkerArt = (power: ChartPower, track: MpitTrack): string => {
  if (track === "neutral") return "Neutral-Influence.png";
  if (power === "IT") return "IT-Influence.png";
  return `${power}-${track === "te" ? "TE" : "TA"}-Influence.png`;
};
