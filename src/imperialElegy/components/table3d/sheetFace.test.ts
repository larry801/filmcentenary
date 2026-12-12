/** The sheet's pre-scan stand-in is paper, framed, and says what it is. */
import {paintSheetStandIn} from "./sheetFace";

interface Draws {
  fills: unknown[][];
  texts: string[];
  strokes: number;
}

const stubContext = (draws: Draws): CanvasRenderingContext2D => ({
  clearRect: () => undefined,
  fillRect: (...args: unknown[]) => { draws.fills.push(args); },
  strokeRect: () => { draws.strokes += 1; },
  fillText: (text: string) => { draws.texts.push(text); },
  set fillStyle(_value: string) { /* no-op */ },
  set strokeStyle(_value: string) { /* no-op */ },
  set lineWidth(_value: number) { /* no-op */ },
  set font(_value: string) { /* no-op */ },
  set textAlign(_value: string) { /* no-op */ },
  set textBaseline(_value: string) { /* no-op */ },
} as unknown as CanvasRenderingContext2D);

describe("sheet stand-in", () => {
  it("paints the whole sheet, its trim and the module name", () => {
    const draws: Draws = {fills: [], texts: [], strokes: 0};
    paintSheetStandIn(stubContext(draws), 512, 363, {paper: "#f2ead7", ink: "#241c14"}, "帝国挽歌");
    expect(draws.fills).toEqual([[0, 0, 512, 363]]);
    expect(draws.strokes).toBe(1);
    expect(draws.texts).toEqual(["帝国挽歌"]);
  });
});
