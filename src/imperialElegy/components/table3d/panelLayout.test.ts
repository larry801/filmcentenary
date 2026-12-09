/**
 * The display layout must agree with the published setup markers.
 *
 * `campaign-setup.json` records where every printed marker starts on each
 * player display, in the display scan's own pixels.  The layout's job is to
 * reproduce those boxes from a grid, so a start value's computed centre has to
 * land on the marker the module itself places.  This is the test that keeps
 * the origin/pitch table honest across all six displays.
 */
import setup from "../../data/generated/campaign-setup.json";
import {POWER_DEFS} from "../../constant/powers";
import type {Power} from "../../types";
import {
  PANEL_ORDER,
  PANEL_SLOTS,
  PANEL_TRACKS,
  TABLE_BOUNDS,
  panelTrackMarkers,
  trackPosition,
  type PanelTrackKey,
} from "./panelLayout";
import {INFLUENCE_CHART} from "./influenceChart";

interface SetupPiece {
  name: string;
  board: string;
  x: number;
  y: number;
}

const PIECES = (setup as {pieces: SetupPiece[]}).pieces;

const BOARD: Record<Power, string> = {
  GE: "Germany",
  UK: "United Kingdom",
  FR: "France",
  AU: "Austria-Hungary",
  RU: "Russia",
  OT: "Ottoman",
};

/** The printed marker that pins each ladder's start box. */
const SETUP_NAME: Record<Power, Partial<Record<PanelTrackKey, string>>> = {
  GE: {
    stability: "Germany Stability",
    manpower: "Germany Manpower",
    industry: "Germany Industry",
    territorialKeys: "Germany Territorial Keys",
    colonialKeys: "Germany Colonial Keys",
  },
  UK: {
    stability: "United Kingdom Stability",
    manpower: "United Kingdom Manpower",
    secondaryManpower: "UK Colonial Manpower",
    industry: "United Kingdom Industry",
    territorialKeys: "United Kingdom Territorial Keys",
    colonialKeys: "United Kingdom Colonial Keys",
  },
  FR: {
    stability: "France Stability",
    manpower: "France Manpower",
    industry: "France Industry",
    territorialKeys: "France Territorial Keys",
    colonialKeys: "France Colonial Keys",
  },
  AU: {
    stability: "Austria-Hungarian Stability",
    manpower: "Austria-Hungarian Manpower",
    industry: "Austria-Hungarian Industry",
    territorialKeys: "Austria-Hungarian Territorial Keys",
  },
  RU: {
    stability: "Russia Stability",
    manpower: "Russia Manpower",
    industry: "Russia Industry",
    territorialKeys: "Russia Total Keys",
  },
  OT: {
    stability: "Ottoman Stability",
    manpower: "Turkish Manpower",
    secondaryManpower: "Arab Manpower",
    industry: "Ottoman Industry",
    territorialKeys: "Ottoman All Other Keys",
    arabKeys: "Arab Keys",
  },
};

const startValue = (power: Power, key: PanelTrackKey): number => {
  const start = POWER_DEFS[power].start;
  switch (key) {
    case "secondaryManpower": return start.secondaryManpower ?? 0;
    case "arabKeys": return start.arabKeys ?? 0;
    default: return start[key];
  }
};

describe("panel layout", () => {
  it("lays three panels above and three below the sheet", () => {
    expect(PANEL_ORDER).toHaveLength(6);
    const top = PANEL_ORDER.slice(0, 3).map((power) => PANEL_SLOTS[power]);
    const bottom = PANEL_ORDER.slice(3).map((power) => PANEL_SLOTS[power]);
    expect(new Set(top.map((slot) => slot.y)).size).toBe(1);
    expect(new Set(bottom.map((slot) => slot.y)).size).toBe(1);
    expect(top[0].y).toBeLessThan(0);
    expect(bottom[0].y).toBeGreaterThan(5462);
    for (const row of [top, bottom]) {
      for (let index = 1; index < row.length; index += 1) {
        expect(row[index].x).toBeGreaterThan(row[index - 1].x + row[index - 1].width);
      }
    }
  });

  it("keeps the sheet, both rows and the chart inside TABLE_BOUNDS", () => {
    const boxes = [
      {x: 0, y: 0, width: 7706, height: 5462},
      INFLUENCE_CHART,
      ...PANEL_ORDER.map((power) => PANEL_SLOTS[power]),
    ];
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(TABLE_BOUNDS.x);
      expect(box.y).toBeGreaterThanOrEqual(TABLE_BOUNDS.y);
      expect(box.x + box.width).toBeLessThanOrEqual(TABLE_BOUNDS.x + TABLE_BOUNDS.width);
      expect(box.y + box.height).toBeLessThanOrEqual(TABLE_BOUNDS.y + TABLE_BOUNDS.height);
    }
  });

  it.each(PANEL_ORDER)("puts %s's start markers on the setup's own boxes", (power) => {
    for (const [key, grid] of Object.entries(PANEL_TRACKS[power])) {
      const name = SETUP_NAME[power][key as PanelTrackKey];
      expect(name).toBeDefined();
      const expected = trackPosition(grid!, startValue(power, key as PanelTrackKey));
      const candidates = PIECES.filter((piece) => piece.board === BOARD[power] && piece.name.startsWith(name!));
      expect(candidates.length).toBeGreaterThan(0);
      const nearest = Math.min(...candidates.map((piece) => Math.hypot(piece.x - expected.x, piece.y - expected.y)));
      expect(nearest).toBeLessThan(20);
    }
  });

  it("wraps a two-row key ladder onto its second row", () => {
    const uk = PANEL_TRACKS.UK.colonialKeys!;
    const box0 = trackPosition(uk, 0);
    const box9 = trackPosition(uk, 9);
    expect(box9.y).toBeGreaterThan(box0.y);
    expect(box9.x).toBe(box0.x);
    const ru = PANEL_TRACKS.RU.territorialKeys!;
    expect(trackPosition(ru, 12)).toEqual({x: ru.x0, y: ru.y0 + ru.pitchY});
  });

  it("draws every ladder the power prints", () => {
    const state = {
      stability: 3, manpower: 2, secondaryManpower: 1, industry: 1,
      territorialKeys: 5, colonialKeys: 0, arabKeys: 5,
    };
    for (const power of PANEL_ORDER) {
      const markers = panelTrackMarkers(power, state);
      expect(markers.map((marker) => marker.track).sort())
        .toEqual(Object.keys(PANEL_TRACKS[power]).sort());
    }
  });
});
