/**
 * The 3D table's camera, as plain arithmetic: the scene builds a
 * `THREE.PerspectiveCamera` from these numbers and the pointer handling, hit testing
 * and HTML overlay all project with the same functions, so it is unit-testable in Node
 * without WebGL (`unproject(project(p))` must round-trip). Board units are the SVG
 * map's (x right, y down, 7706 x 5462); world units divide by `WORLD_SCALE`, y up.
 */
export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface BoardBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TableArt = "felt" | "paper";

export interface TableCamera {
  /** Orbit angle, radians; 0 looks from the south edge. */
  yaw: number;
  /** Elevation, radians; 0 grazing, PI/2 overhead. */
  pitch: number;
  distance: number;
  /** Look-at point on the table, board units. */
  target: Vec2;
  fov: number;
}

/** Board units per world unit. */
export const WORLD_SCALE = 1000;

/**
 * The lowest reachable elevation, radians (~29°): lower, the sheet foreshortens into a
 * sliver and names hide behind counters. A limit, not a preference.
 */
export const MIN_PITCH = 0.5;
export const MAX_PITCH = 1.45;
export const MIN_DISTANCE = 0.45;
export const MAX_DISTANCE = 60;
export const DEFAULT_FOV = 45;
/** One-press return to the most readable angle. */
export const OVERHEAD_PITCH = 1.32;
const NEAR = 0.05;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const defaultCamera = (target: Vec2 = {x: 3853, y: 2731}): TableCamera => ({
  yaw: 0,
  pitch: OVERHEAD_PITCH,
  distance: 13,
  target,
  fov: DEFAULT_FOV,
});

/** The camera's eye in world units. */
export const cameraPosition = (camera: TableCamera): Vec3 => {
  const cosPitch = Math.cos(camera.pitch);
  return {
    x: (camera.target.x / WORLD_SCALE) + Math.sin(camera.yaw) * cosPitch * camera.distance,
    y: Math.sin(camera.pitch) * camera.distance,
    z: (camera.target.y / WORLD_SCALE) + Math.cos(camera.yaw) * cosPitch * camera.distance,
  };
};

export const boardToWorld = (point: Vec2): Vec3 => ({
  x: point.x / WORLD_SCALE,
  y: 0,
  z: point.y / WORLD_SCALE,
});

export const worldToBoard = (point: Vec3): Vec2 => ({
  x: point.x * WORLD_SCALE,
  y: point.z * WORLD_SCALE,
});

const subtract = (a: Vec3, b: Vec3): Vec3 => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z});
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

const normalise = (v: Vec3): Vec3 => {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return {x: v.x / length, y: v.y / length, z: v.z / length};
};

/** The camera basis: forward, right and up in world space. */
export const cameraBasis = (camera: TableCamera): {forward: Vec3; right: Vec3; up: Vec3} => {
  const eye = cameraPosition(camera);
  const target = boardToWorld(camera.target);
  const forward = normalise(subtract(target, eye));
  // Pitch is clamped below PI/2, so world up is always a safe reference.
  const right = normalise(cross(forward, {x: 0, y: 1, z: 0}));
  const up = cross(right, forward);
  return {forward, right, up};
};

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
}

/** Board point -> CSS pixel, or null when off-camera. */
export const projectPoint = (
  point: Vec2,
  camera: TableCamera,
  viewport: Viewport,
): ProjectedPoint | null => {
  const eye = cameraPosition(camera);
  const {forward, right, up} = cameraBasis(camera);
  const offset = subtract(boardToWorld(point), eye);
  const depth = dot(offset, forward);
  if (depth <= NEAR) return null;
  const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
  const aspect = viewport.width / Math.max(1, viewport.height);
  const ndcX = dot(offset, right) / (depth * tanHalf * aspect);
  const ndcY = dot(offset, up) / (depth * tanHalf);
  return {
    x: (ndcX + 1) * 0.5 * viewport.width,
    y: (1 - ndcY) * 0.5 * viewport.height,
    depth,
  };
};

/**
 * CSS pixel -> board point on the table plane, from the same basis as `projectPoint`,
 * so a drag and a click on a marker agree to the pixel.
 */
export const unprojectPoint = (
  screen: Vec2,
  camera: TableCamera,
  viewport: Viewport,
): Vec2 | null => {
  const eye = cameraPosition(camera);
  const {forward, right, up} = cameraBasis(camera);
  const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
  const aspect = viewport.width / Math.max(1, viewport.height);
  const ndcX = (screen.x / Math.max(1, viewport.width)) * 2 - 1;
  const ndcY = 1 - (screen.y / Math.max(1, viewport.height)) * 2;
  const direction = normalise({
    x: forward.x + right.x * ndcX * tanHalf * aspect + up.x * ndcY * tanHalf,
    y: forward.y + right.y * ndcX * tanHalf * aspect + up.y * ndcY * tanHalf,
    z: forward.z + right.z * ndcX * tanHalf * aspect + up.z * ndcY * tanHalf,
  });
  if (Math.abs(direction.y) < 1e-6) return null;
  const t = -eye.y / direction.y;
  if (t <= 0) return null;
  return worldToBoard({x: eye.x + direction.x * t, y: 0, z: eye.z + direction.z * t});
};

export const clampCamera = (camera: TableCamera): TableCamera => ({
  ...camera,
  pitch: clamp(camera.pitch, MIN_PITCH, MAX_PITCH),
  distance: clamp(camera.distance, MIN_DISTANCE, MAX_DISTANCE),
  yaw: ((camera.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
});

/** Drag: horizontal orbits, vertical tilts. */
export const orbitCamera = (
  camera: TableCamera,
  dxPixels: number,
  dyPixels: number,
): TableCamera => clampCamera({
  ...camera,
  yaw: camera.yaw - dxPixels * 0.006,
  pitch: camera.pitch - dyPixels * 0.005,
});

/** Multiply the distance (`factor` < 1 moves closer). */
export const zoomCamera = (camera: TableCamera, factor: number): TableCamera =>
  clampCamera({...camera, distance: camera.distance * factor});

/** World units per CSS pixel at the look-at point. */
export const zoomAt = (camera: TableCamera, factor: number, pixel: Vec2, viewport: Viewport): TableCamera => {
  const before = unprojectPoint(pixel, camera, viewport);
  const zoomed = zoomCamera(camera, factor);
  const after = unprojectPoint(pixel, zoomed, viewport);
  if (!before || !after) return zoomed;
  return {...zoomed, target: {
    x: zoomed.target.x + before.x - after.x,
    y: zoomed.target.y + before.y - after.y,
  }};
};

export const worldPerPixel = (camera: TableCamera, viewport: Viewport): number =>
  (2 * camera.distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewport.height);

/** Board units per CSS pixel at the look-at point. */
export const boardPerPixel = (camera: TableCamera, viewport: Viewport): number =>
  worldPerPixel(camera, viewport) * WORLD_SCALE;

/** Slide the look-at point across the table by a screen drag. */
export const panCamera = (
  camera: TableCamera,
  dxPixels: number,
  dyPixels: number,
  viewport: Viewport,
): TableCamera => {
  const perPixel = worldPerPixel(camera, viewport);
  const {forward, right} = cameraBasis(camera);
  // "Screen up" flattened onto the table.
  const flat = normalise({x: forward.x, y: 0, z: forward.z});
  const target = {
    x: camera.target.x + (-right.x * dxPixels + flat.x * dyPixels) * perPixel * WORLD_SCALE,
    y: camera.target.y + (-right.z * dxPixels + flat.z * dyPixels) * perPixel * WORLD_SCALE,
  };
  return clampCamera({...camera, target});
};

/** Keep a look-at point on the sheet. */
export const clampTarget = (point: Vec2, box: BoardBox): Vec2 => ({
  x: clamp(point.x, box.x, box.x + box.width),
  y: clamp(point.y, box.y, box.y + box.height),
});

/**
 * Walk the look-at point by one step of a held control, in screen pixels like
 * `panCamera`; a held key repeats forever, so `bounds` keeps it on the sheet.
 */
export const walkCamera = (
  camera: TableCamera,
  forward: number,
  right: number,
  viewport: Viewport,
  bounds?: BoardBox,
): TableCamera => {
  const moved = panCamera(camera, -right, forward, viewport);
  return bounds === undefined ? moved : {...moved, target: clampTarget(moved.target, bounds)};
};

export const boundsOf = (points: readonly Vec2[]): BoardBox => {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y};
};

const boxCorners = (box: BoardBox): Vec2[] => [
  {x: box.x, y: box.y},
  {x: box.x + box.width, y: box.y},
  {x: box.x, y: box.y + box.height},
  {x: box.x + box.width, y: box.y + box.height},
];

const boxFits = (camera: TableCamera, viewport: Viewport, corners: Vec2[], inset: number): boolean =>
  corners.every((corner) => {
    const projected = projectPoint(corner, camera, viewport);
    if (projected === null) return false;
    return projected.x >= inset && projected.x <= viewport.width - inset &&
      projected.y >= inset && projected.y <= viewport.height - inset;
  });

/**
 * The distance at which `box` fills the viewport: bisection, because the extent of a
 * tilted rectangle depends on both angles and must match `projectPoint` exactly.
 */
export const fitDistance = (
  camera: TableCamera,
  viewport: Viewport,
  box: BoardBox,
  inset = 24,
): number => {
  const corners = boxCorners(box);
  // The tightest framing is the closest distance that fits; further only wastes view.
  if (boxFits({...camera, distance: MIN_DISTANCE}, viewport, corners, inset)) return MIN_DISTANCE;
  if (!boxFits({...camera, distance: MAX_DISTANCE}, viewport, corners, inset)) return MAX_DISTANCE;
  let near = MIN_DISTANCE;
  let far = MAX_DISTANCE;
  for (let i = 0; i < 32; i += 1) {
    const mid = (near + far) / 2;
    if (boxFits({...camera, distance: mid}, viewport, corners, inset)) far = mid;
    else near = mid;
  }
  return far;
};

/** A camera framing `box` from the current angle. */
export const frameBox = (
  camera: TableCamera,
  viewport: Viewport,
  box: BoardBox,
  inset = 24,
): TableCamera => {
  // The fit must be measured from the new look-at point: `fitDistance` projects
  // the box from the camera's eye, and using the old target put the eye over the
  // previous view, so a distant sheet (Asia/Africa) was framed far too wide.
  const targeted: TableCamera = {
    ...camera,
    target: {x: box.x + box.width / 2, y: box.y + box.height / 2},
  };
  return clampCamera({
    ...targeted,
    distance: fitDistance(targeted, viewport, box, inset),
  });
};

const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;

/** Shortest angular path, so a tween never spins the long way. */
export const shortestAngle = (from: number, to: number): number => {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
};

/** Sample a camera tween; `t` is 0..1, eased here. */
export const tweenCamera = (from: TableCamera, to: TableCamera, t: number): TableCamera => {
  const eased = easeInOut(clamp(t, 0, 1));
  return {
    yaw: from.yaw + shortestAngle(from.yaw, to.yaw) * eased,
    pitch: from.pitch + (to.pitch - from.pitch) * eased,
    distance: from.distance + (to.distance - from.distance) * eased,
    target: {
      x: from.target.x + (to.target.x - from.target.x) * eased,
      y: from.target.y + (to.target.y - from.target.y) * eased,
    },
    fov: from.fov + (to.fov - from.fov) * eased,
  };
};
