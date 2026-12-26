import {SPACES} from "../../constant/spaces";
import {theatreById} from "../map-geometry";
import {boardPerPixel, defaultCamera, fitDistance, frameBox, projectPoint, type BoardBox} from "./camera";
import {openingTableBox} from "./openingView";

const PAPER: BoardBox = {x: 0, y: 0, width: 7706, height: 5462};
const VIEWPORT = {width: 960, height: 760};

describe("the 3D table's opening frame", () => {
  test("opens on the live seat's capital theatre rather than the whole paper", () => {
    const box = openingTableBox("berlin", null, PAPER);
    // Berlin sits in Central Europe & Italy, not the whole-sheet fallback.
    expect(box).toEqual(theatreById("centralEurope")!.box);
    expect(box).not.toEqual(PAPER);

    const camera = frameBox(defaultCamera(), VIEWPORT, box);
    const wholeSheetDistance = fitDistance(defaultCamera(), VIEWPORT, PAPER);
    expect(camera.distance).toBeLessThan(wholeSheetDistance * 0.75);
    expect(boardPerPixel(camera, VIEWPORT)).toBeLessThan(boardPerPixel(defaultCamera(), VIEWPORT) * 0.25);

    const berlin = projectPoint({x: SPACES.berlin.x, y: SPACES.berlin.y}, camera, VIEWPORT);
    expect(berlin).not.toBeNull();
    expect(berlin!.x).toBeGreaterThan(0);
    expect(berlin!.x).toBeLessThan(VIEWPORT.width);
    expect(berlin!.y).toBeGreaterThan(0);
    expect(berlin!.y).toBeLessThan(VIEWPORT.height);
  });

  test("keeps a chosen atlas section and falls back to the paper for spectators", () => {
    const asia: BoardBox = {x: 4920, y: 532, width: 2253, height: 2400};
    expect(openingTableBox("berlin", asia, PAPER)).toBe(asia);
    expect(openingTableBox(null, null, PAPER)).toBe(PAPER);
    expect(openingTableBox(undefined, null, PAPER)).toBe(PAPER);
  });
});
