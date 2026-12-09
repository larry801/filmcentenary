/** The influence chart's printed grid, and the board-to-chart mapping. */
import {
  CHART_COLUMNS,
  CHART_IMAGE,
  CHART_ROWS,
  INFLUENCE_CHART,
  boardToChart,
  chartHitFromBoard,
  chartHitFromImage,
  chartPosition,
} from "./influenceChart";

describe("influence chart", () => {
  it("centres every power's ladder on its printed column", () => {
    expect(CHART_COLUMNS.map((column) => column.power)).toEqual(["GE", "UK", "FR", "AU", "RU", "OT", "IT"]);
    for (const column of CHART_COLUMNS) {
      expect(chartPosition(column.power, 0)).toEqual({x: column.x, y: 613});
      expect(chartPosition(column.power, 10).y).toBe(613 + 10 * 170);
    }
    expect(CHART_ROWS).toBe(11);
  });

  it("hits the nearest ladder inside the grid and nothing outside", () => {
    expect(chartHitFromImage({x: 215, y: 613})?.power).toBe("GE");
    expect(chartHitFromImage({x: 448, y: 1300})?.power).toBe("UK");
    expect(chartHitFromImage({x: 1630, y: 1800})?.power).toBe("IT");
    expect(chartHitFromImage({x: 0, y: 613})).toBeNull();
    expect(chartHitFromImage({x: 215, y: 100})).toBeNull();
  });

  it("maps the table's chart rectangle onto the image", () => {
    expect(boardToChart({x: INFLUENCE_CHART.x, y: INFLUENCE_CHART.y})).toEqual({x: 0, y: 0});
    const centre = boardToChart({
      x: INFLUENCE_CHART.x + INFLUENCE_CHART.width / 2,
      y: INFLUENCE_CHART.y + INFLUENCE_CHART.height / 2,
    });
    expect(centre).toEqual({x: CHART_IMAGE.width / 2, y: CHART_IMAGE.height / 2});
    expect(boardToChart({x: 0, y: 0})).toBeNull();
  });

  it("hits a ladder from a board point over the chart", () => {
    const board = {
      x: INFLUENCE_CHART.x + (448 / CHART_IMAGE.width) * INFLUENCE_CHART.width,
      y: INFLUENCE_CHART.y + (783 / CHART_IMAGE.height) * INFLUENCE_CHART.height,
    };
    expect(chartHitFromBoard(board)?.power).toBe("UK");
  });
});
