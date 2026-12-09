/**
 * Where the player displays, the influence chart and the printed-track tokens
 * lie on the 3D table, and where each live marker sits on a display.
 *
 * The six published display images (`public/imperial-elegy/displays/`) are
 * 2470 x 3169 scans of the physical player boards.  Their track boxes are
 * printed at a fixed grid, so a marker's box is arithmetic: the origin of each
 * ladder and its pitch were read off the images, and every origin is pinned to
 * a marker in `data/generated/campaign-setup.json` by `panelLayout.test.ts`.
 * A display is therefore drawn as its own printed art with the live markers
 * painted on top — never a re-drawn panel.
 *
 * Board units are the map's (7706 x 5462); display pixels are the scan's.  The
 * same numbers drive the canvas painter at any texture size.
 */
import type {ImperialElegyState, Power, PowerState} from "../../types";
import type {BoardBox} from "./camera";
import {INFLUENCE_CHART} from "./influenceChart";

/** The published display scan, in its own pixels. */
export const PANEL_IMAGE = {width: 2470, height: 3169};

/** A panel's footprint on the table, in board units (same aspect as the scan). */
export const PANEL_WIDTH = 1700;
export const PANEL_HEIGHT = Math.round((PANEL_WIDTH * PANEL_IMAGE.height) / PANEL_IMAGE.width);
const PANEL_GAP = 180;
/** 300 board units of bare table between a row and the map sheet. */
const ROW_CLEARANCE = 300;
const ROW_WIDTH = PANEL_WIDTH * 3 + PANEL_GAP * 2;
const ROW_X = Math.round(((7706 - ROW_WIDTH) / 2));
const TOP_Y = -(PANEL_HEIGHT + ROW_CLEARANCE);
const BOTTOM_Y = 5462 + ROW_CLEARANCE;

/** Which display sits where: three above the sheet, three below. */
export const PANEL_ORDER: readonly Power[] = ["GE", "UK", "FR", "AU", "RU", "OT"];

export const PANEL_SLOTS: Record<Power, BoardBox> = {
  GE: {x: ROW_X, y: TOP_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
  UK: {x: ROW_X + PANEL_WIDTH + PANEL_GAP, y: TOP_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
  FR: {x: ROW_X + (PANEL_WIDTH + PANEL_GAP) * 2, y: TOP_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
  AU: {x: ROW_X, y: BOTTOM_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
  RU: {x: ROW_X + PANEL_WIDTH + PANEL_GAP, y: BOTTOM_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
  OT: {x: ROW_X + (PANEL_WIDTH + PANEL_GAP) * 2, y: BOTTOM_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT},
};

/** The sheet, both panel rows and the influence chart, padded. */
export const TABLE_BOUNDS: BoardBox = (() => {
  const left = Math.min(0, ...PANEL_ORDER.map((power) => PANEL_SLOTS[power].x), INFLUENCE_CHART.x);
  const top = Math.min(0, ...PANEL_ORDER.map((power) => PANEL_SLOTS[power].y), INFLUENCE_CHART.y);
  const right = Math.max(7706, ...PANEL_ORDER.map((power) => PANEL_SLOTS[power].x + PANEL_SLOTS[power].width),
    INFLUENCE_CHART.x + INFLUENCE_CHART.width);
  const bottom = Math.max(5462, ...PANEL_ORDER.map((power) => PANEL_SLOTS[power].y + PANEL_SLOTS[power].height),
    INFLUENCE_CHART.y + INFLUENCE_CHART.height);
  const pad = 400;
  return {x: left - pad, y: top - pad, width: right - left + pad * 2, height: bottom - top + pad * 2};
})();

export type PanelTrackKey =
  | "stability"
  | "manpower"
  | "secondaryManpower"
  | "industry"
  | "territorialKeys"
  | "colonialKeys"
  | "arabKeys";

/**
 * One printed ladder.
 *
 * `x0`/`y0` are the centre of box 0 in scan pixels; `rowPitch` is the gap to
 * the box below when a ladder wraps (the key ladders print two rows);
 * `perRow` is how many boxes the top row carries.  `rows` bounds the ladder so
 * a value past the printed board stays on its last box instead of floating in
 * the margin.
 */
export interface TrackGrid {
  x0: number;
  y0: number;
  pitchX: number;
  pitchY: number;
  perRow: number;
  rows: number;
}

const row = (x0: number, y0: number, pitchX = 150): TrackGrid =>
  ({x0, y0, pitchX, pitchY: 162, perRow: 99, rows: 1});
const ladder = (x0: number, y0: number, perRow: number, rows = 2, pitchX = 150): TrackGrid =>
  ({x0, y0, pitchX, pitchY: 162, perRow, rows});

/**
 * Each power's printed ladders.  The origins come from the setup markers
 * (`campaign-setup.json`) and the pitches from the printed box edges: 150 px
 * for the international displays, 147.5 px for the UK's narrower ladders.
 */
export const PANEL_TRACKS: Record<Power, Partial<Record<PanelTrackKey, TrackGrid>>> = {
  GE: {
    stability: row(180, 531),
    manpower: row(180, 790),
    industry: row(180, 1055),
    territorialKeys: ladder(180, 1301, 8),
    colonialKeys: ladder(1428, 1300, 4, 1),
  },
  UK: {
    stability: row(220, 594, 147.5),
    manpower: row(220, 800, 147.5),
    secondaryManpower: row(220, 851, 147.5),
    industry: row(220, 1048, 147.5),
    territorialKeys: ladder(220, 1272, 3, 2, 147.5),
    colonialKeys: ladder(719, 1276, 9, 2, 147.5),
  },
  FR: {
    stability: row(180, 538),
    manpower: row(180, 794),
    industry: row(180, 1056),
    territorialKeys: ladder(180, 1300, 8),
    colonialKeys: ladder(1423, 1299, 4, 1),
  },
  AU: {
    stability: row(180, 538),
    manpower: row(180, 796),
    industry: row(180, 1056),
    territorialKeys: ladder(180, 1303, 8),
  },
  RU: {
    stability: row(180, 528),
    manpower: row(180, 777),
    industry: row(180, 1030),
    territorialKeys: ladder(180, 1269, 12),
  },
  OT: {
    stability: row(180, 534),
    manpower: row(180, 811),
    secondaryManpower: row(181, 767),
    industry: row(180, 1046),
    territorialKeys: ladder(180, 1293, 8),
    arabKeys: ladder(1430, 1293, 4),
  },
};

/** The centre of the box holding `value` on `grid`, in display pixels. */
export const trackPosition = (grid: TrackGrid, value: number): {x: number; y: number} => {
  const last = grid.perRow * grid.rows - 1;
  const v = Math.min(last, Math.max(0, Math.floor(value)));
  return {
    x: grid.x0 + (v % grid.perRow) * grid.pitchX,
    y: grid.y0 + Math.floor(v / grid.perRow) * grid.pitchY,
  };
};

/** The published marker counter for each ladder. */
export const PANEL_ART: Record<Power, Partial<Record<PanelTrackKey, string>>> = {
  GE: {
    stability: "GE-Stability.png",
    manpower: "GE-Manpower.png",
    industry: "GE-Industry.png",
    territorialKeys: "GE-Keys.png",
    colonialKeys: "GE-Colonial-Keys.png",
  },
  UK: {
    stability: "UK-Stability.png",
    manpower: "UK-Manpower.png",
    secondaryManpower: "UK-Colonial-Manpower.png",
    industry: "UK-Industry.png",
    territorialKeys: "UK-Territorial-Keys.png",
    colonialKeys: "UK-Colonial-Keys.png",
  },
  FR: {
    stability: "FR-Stability.png",
    manpower: "FR-Manpower.png",
    industry: "FR-Industry.png",
    territorialKeys: "FR-Keys.png",
    colonialKeys: "FR-Colonial-Keys.png",
  },
  AU: {
    stability: "AU-Stability.png",
    manpower: "AU-Manpower.png",
    industry: "AU-Industry.png",
    territorialKeys: "AU-Keys.png",
  },
  RU: {
    stability: "RU-Stability.png",
    manpower: "RU-Manpower.png",
    industry: "RU-Industry.png",
    territorialKeys: "RU-Territorial-Keys.png",
  },
  OT: {
    stability: "Ot-Stability.png",
    manpower: "OT-Turkish-Manpower.png",
    secondaryManpower: "OT-Arab-Manpower.png",
    industry: "Ot-Industry.png",
    territorialKeys: "OT-all-other-Keys.png",
    arabKeys: "Ot-Arab-Keys.png",
  },
};

/** The fixed boxes printed on every display, in display pixels. */
export const PANEL_FIXED = {
  warBudget: {x: 1081, y: 1721},
  truce: {x: 1081, y: 1962},
  cpChain: {x: 1081, y: 2285},
  reserves: {x: 2092, y: 1445},
} as const;

export const PANEL_FIXED_ART = {
  warBudget: (power: Power): string => `${power}-War-Budget.png`,
  cpChain: (power: Power): string => `${power}-CP-Chain.png`,
} as const;

export const TRUCE_ART: Record<Power, string> = {
  GE: "GE-1-Turn-Truce.png",
  UK: "UK-1-Turn-Truce.png",
  FR: "Fr-1-Turn-Truce.png",
  AU: "AU-1-Turn-Truce.png",
  RU: "RU-1-turn-truce.png",
  OT: "OT-1-Turn-Truce.png",
};

export const RESERVE_ART: Record<Power, string> = {
  GE: "Army-GE.png",
  UK: "Army-UK.png",
  FR: "Army-France.png",
  AU: "Army-AU.png",
  RU: "Army-RU.png",
  OT: "OT-Army.png",
};

/** How large a painted marker counter is, in display scan pixels. */
export const PANEL_MARKER_SIZE = 116;

export interface PanelTrackMarker {
  track: PanelTrackKey;
  value: number;
  x: number;
  y: number;
  art: string;
}

/**
 * The live markers of one display, in scan pixels.
 *
 * Every ladder the power prints is drawn even at its start box (the physical
 * display starts with its markers on the board); a ladder the power does not
 * have is omitted.  Fixed boxes (war budget, CP chain) are drawn by the scene
 * because they carry a count as well as a marker.
 */
export const panelTrackMarkers = (
  power: Power,
  state: Pick<PowerState, "stability" | "manpower" | "secondaryManpower" | "industry"
    | "territorialKeys" | "colonialKeys" | "arabKeys">,
): PanelTrackMarker[] => {
  const grids = PANEL_TRACKS[power];
  const arts = PANEL_ART[power];
  const valueOf = (key: PanelTrackKey): number => {
    switch (key) {
      case "stability": return state.stability;
      case "manpower": return state.manpower;
      case "secondaryManpower": return state.secondaryManpower ?? 0;
      case "industry": return state.industry;
      case "territorialKeys": return state.territorialKeys;
      case "colonialKeys": return state.colonialKeys;
      case "arabKeys": return state.arabKeys ?? 0;
    }
  };
  const markers: PanelTrackMarker[] = [];
  for (const key of Object.keys(grids) as PanelTrackKey[]) {
    const grid = grids[key];
    const art = arts[key];
    if (grid === undefined || art === undefined) continue;
    const value = valueOf(key);
    const at = trackPosition(grid, value);
    markers.push({track: key, value, x: at.x, y: at.y, art});
  }
  return markers;
};

/** Whether a war the power fights in has a truce still running. */
export const truceActive = (G: ImperialElegyState, power: Power): boolean => {
  const wars = [...(G.war === null ? [] : [G.war]), ...(G.wars ?? [])];
  return wars.some((war) => war.truceTurns > 0 &&
    (war.attacker === power || war.defender === power ||
      war.attackerAllies.includes(power) || war.defenderAllies.includes(power)));
};
