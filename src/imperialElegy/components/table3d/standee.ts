/**
 * Standee placement maths for the 3D table (pure, no three.js).
 *
 * The scene paints a counter as four pieces: a paper body, the printed face,
 * the printed back and the ink base.  Batching them into `InstancedMesh`es
 * means the per-piece transform has to be computed here, once, instead of
 * being expressed as a parent `Group` with child meshes.  Keeping the maths
 * pure is what lets a suite check the layout without a WebGL context.
 *
 * Conventions (same as the scene): board units / 1000, y up.  A standee stands
 * on the table at `(x, 0, z)`, its body centred at `height / 2`, and the whole
 * counter turns about y with the camera so its printed face reads upright.
 */

import type {StackEntry} from "../stackSummary";

/** Which part of a standee a transform is for. */
export type StandeePiece = "body" | "front" | "back" | "base";

export interface StandeePlacement {
  x: number;
  z: number;
  /** The printed face key (`power|kind|reduced`); the scene groups faces by it. */
  key: string;
  /** The stack group this counter stands for (its face, owner, kind, step). */
  entry: StackEntry;
  /** The counter's width on the table. */
  size: number;
  /** The counter's height: `size / art.aspect`, so a hull is 200:120. */
  height: number;
  /** A small fixed tilt per slot, so a row of counters is not mechanical. */
  jitter: number;
}

export interface StandeeTransform {
  position: {x: number; y: number; z: number};
  /** Rotation about y, radians. */
  rotationY: number;
  scale: {x: number; y: number; z: number};
}

/** The body is `0.045 * size` thick, centred on the counter's own plane. */
const BODY_DEPTH = 0.045;
/** The printed face floats a hair in front of the body. */
const FACE_OFFSET = 0.0004;
/** The printed back's plane, measured from the counter's own front face. */
const BACK_DEPTH = 0.0451;
/** The base is a squat cylinder, `0.03 * size` tall. */
const BASE_HEIGHT = 0.03;

/**
 * One piece's world transform for a standee seen at `yaw`.
 *
 * `yaw` is the camera's orbit; the counter turns with it (plus its own jitter),
 * so the printed face always looks at the camera and the printed back looks
 * away.  The back is the same plane turned a half turn further, but its depth
 * offset stays measured along the *counter's* heading — exactly what
 * `back.rotation.y = PI` on a child mesh used to produce.
 */
export const standeeTransform = (
  placement: StandeePlacement,
  piece: StandeePiece,
  yaw: number,
): StandeeTransform => {
  const heading = yaw + placement.jitter;
  const {size, height} = placement;
  let localY: number;
  let localZ: number;
  let scaleX: number;
  let scaleY: number;
  let scaleZ: number;
  if (piece === "body") {
    localY = height / 2;
    localZ = -(size * BODY_DEPTH) / 2;
    scaleX = size;
    scaleY = height;
    scaleZ = size * BODY_DEPTH;
  } else if (piece === "front") {
    localY = height / 2;
    localZ = FACE_OFFSET;
    scaleX = size;
    scaleY = height;
    scaleZ = 1;
  } else if (piece === "back") {
    localY = height / 2;
    // The old `back.position.z`: just behind the body's own rear face.
    localZ = -size * BACK_DEPTH;
    scaleX = size;
    scaleY = height;
    scaleZ = 1;
  } else {
    // The unit cylinder already carries the base's proportions (radius .26/.3,
    // height .03); the instance scales it uniformly, exactly like the old
    // `CylinderGeometry(size * .26, size * .3, size * .03)`.
    localY = (size * BASE_HEIGHT) / 2;
    localZ = 0;
    scaleX = size;
    scaleY = size;
    scaleZ = size;
  }
  // A point `localZ` in front of the counter, rotated by the counter's heading:
  // the same arithmetic as a child mesh at (0, localY, localZ) under a group
  // with `rotation.y = heading`.
  return {
    position: {
      x: placement.x + Math.sin(heading) * localZ,
      y: localY,
      z: placement.z + Math.cos(heading) * localZ,
    },
    rotationY: heading + (piece === "back" ? Math.PI : 0),
    scale: {x: scaleX, y: scaleY, z: scaleZ},
  };
};
