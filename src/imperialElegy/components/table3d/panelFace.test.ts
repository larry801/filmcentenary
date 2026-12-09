/** The panel painter maps scan-pixel marker centres onto the canvas size. */
import {PANEL_IMAGE} from "./panelLayout";
import {paintPanel} from "./panelFace";

interface Draw {
  args: unknown[];
}

const stubContext = (draws: Draw[]): CanvasRenderingContext2D => ({
  clearRect: () => undefined,
  fillRect: () => undefined,
  drawImage: (...args: unknown[]) => { draws.push({args}); },
  measureText: () => ({width: 12}),
  fillText: () => undefined,
  set fillStyle(_value: string) { /* no-op */ },
  set font(_value: string) { /* no-op */ },
  set textAlign(_value: string) { /* no-op */ },
  set textBaseline(_value: string) { /* no-op */ },
} as unknown as CanvasRenderingContext2D);

describe("panel face", () => {
  it("scales a marker's printed centre to the texture size", () => {
    const draws: Draw[] = [];
    const image = {width: 140, height: 140};
    paintPanel(
      stubContext(draws), 1000, Math.round((1000 * PANEL_IMAGE.height) / PANEL_IMAGE.width),
      {paper: "#f2ead7", ink: "#2b241a"}, "GE", null,
      [{image: image as unknown as CanvasImageSource, x: 1235, y: 1587, size: 116}],
    );
    // One draw for the marker; the absent scan adds no background draw.
    expect(draws).toHaveLength(1);
    const args = draws[0].args as number[];
    const scale = 1000 / PANEL_IMAGE.width;
    expect(args[0]).toBe(image);
    expect(args[1]).toBeCloseTo(1235 * scale - (116 * scale) / 2, 4);
    expect(args[2]).toBeCloseTo(1587 * scale - (116 * scale) / 2, 4);
    expect(args[3]).toBeCloseTo(116 * scale, 4);
    expect(args[4]).toBeCloseTo(116 * scale, 4);
  });
});
