/**
 * Pointer -> space for the 3D table: the SVG map hits tests in screen pixels, the table
 * in board units after a perspective ray. Either way the nearest marker wins and a legal
 * target wins a tie.
 */
import {MAX_HIT_UNITS, MIN_HIT_UNITS, MOUSE_HIT_PX, TOUCH_HIT_PX, nearestCandidate} from "../map-geometry";
import {type TableCamera, type Vec2, type Viewport, boardPerPixel} from "./camera";

export interface PickableSpace {
  id: string;
  x: number;
  y: number;
}

/** Pick radius, in board units, at this camera distance. */
export const pickRadius = (
  camera: TableCamera,
  viewport: Viewport,
  coarse: boolean,
): number => {
  const pixels = coarse ? TOUCH_HIT_PX : MOUSE_HIT_PX;
  return Math.min(MAX_HIT_UNITS, Math.max(MIN_HIT_UNITS, pixels * boardPerPixel(camera, viewport)));
};

/** The space under a board point; the move's `targets` beat an inert neighbour. */
export const pickSpace = (
  point: Vec2,
  radius: number,
  spaces: readonly PickableSpace[],
  targets: ReadonlySet<string> = new Set(),
): string | null => {
  // As on the SVG rings: a target is pulled a quarter of the pick radius toward the
  // pointer, winning a tie but never stealing a nearer marker's click.
  const candidates = spaces.map((space) => ({
    ...space,
    weight: targets.has(space.id) ? radius * 0.25 : 0,
  }));
  return nearestCandidate(point, candidates, radius)?.id ?? null;
};
