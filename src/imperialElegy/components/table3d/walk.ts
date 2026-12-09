/** The camera's walk: pure arithmetic behind WASD and the touch stick, testable without a browser; a unit is a fraction of full speed. */
export interface WalkInput {
  /** Positive walks up the screen, away from the camera. */
  forward: number;
  /** Positive walks toward the right of the screen. */
  right: number;
}

export const STILL: WalkInput = {forward: 0, right: 0};

/** Walking speed of a held key or fully deflected stick, in CSS pixels per second — expressed as a drag, so phone and desk match. */
export const WALK_PIXELS_PER_SECOND = 620;

const clampAxis = (value: number): number => Math.max(-1, Math.min(1, value));

/** One axis of a stick drag, clamped to the knob's travel. */
export const stickAxis = (offset: number, radius: number): number => {
  if (radius <= 0) return 0;
  return clampAxis(offset / radius);
};

/** The walk held keys ask for; a key and its opposite cancel, and any other key is ignored so the map shortcuts work. */
export const keysWalk = (keys: Iterable<string>): WalkInput => {
  let forward = 0;
  let right = 0;
  for (const key of keys) {
    if (key === "w") forward += 1;
    if (key === "s") forward -= 1;
    if (key === "d") right += 1;
    if (key === "a") right -= 1;
  }
  return {forward: clampAxis(forward), right: clampAxis(right)};
};

/** The two controls summed: a key and a stick may both be pushing. */
export const sumWalk = (key: WalkInput, stick: WalkInput): WalkInput => ({
  forward: clampAxis(key.forward + stick.forward),
  right: clampAxis(key.right + stick.right),
});

/** The stick's knob offset for a pointer, clamped to the rim. */
export const stickOffset = (
  pointer: {x: number; y: number},
  centre: {x: number; y: number},
  radius: number,
): {x: number; y: number} => {
  const dx = pointer.x - centre.x;
  const dy = pointer.y - centre.y;
  const travel = Math.hypot(dx, dy);
  const scale = travel > radius && radius > 0 ? radius / travel : 1;
  return {x: dx * scale, y: dy * scale};
};
