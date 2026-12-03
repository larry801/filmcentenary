/**
 * The standee layout maths, checked against the geometry the old per-counter
 * `Group` produced.  These are pure functions: no WebGL, so CI runs them.
 */
import {standeeTransform, type StandeePlacement} from "./standee";

const placement: StandeePlacement = {
  x: 1.25,
  z: -0.5,
  key: "GE|army|f",
  entry: {power: "GE", kind: "army", count: 1, reduced: false},
  size: 0.2,
  height: 0.2,
  jitter: 0.014,
};

describe("standeeTransform", () => {
  test("the body stands on the table, half its height up", () => {
    const body = standeeTransform(placement, "body", 0);
    expect(body.position.y).toBeCloseTo(0.1, 9);
    // 0.045 x 0.2 thick, pushed half its thickness behind the counter plane.
    expect(body.scale.z).toBeCloseTo(0.009, 9);
    expect(body.scale.x).toBeCloseTo(0.2, 9);
    expect(body.scale.y).toBeCloseTo(0.2, 9);
    const offset = Math.hypot(body.position.x - placement.x, body.position.z - placement.z);
    expect(offset).toBeCloseTo(0.0045, 9);
  });

  test("the printed face sits just in front of the body", () => {
    const front = standeeTransform(placement, "front", 0);
    const body = standeeTransform(placement, "body", 0);
    // At yaw 0 the heading is the tilt, so measure along the counter's own
    // depth axis: the face is 0.0004 in front of the counter plane, the body's
    // centre 0.0045 behind it.
    const heading = placement.jitter;
    const depth = (position: {x: number; z: number}) =>
      (position.z - placement.z) * Math.cos(heading) + (position.x - placement.x) * Math.sin(heading);
    expect(depth(front.position) - depth(body.position)).toBeCloseTo(0.0004 + 0.0045, 9);
    expect(front.scale).toEqual({x: 0.2, y: 0.2, z: 1});
  });

  test("the back is the same plane turned a half turn further", () => {
    const front = standeeTransform(placement, "front", 0.3);
    const back = standeeTransform(placement, "back", 0.3);
    expect(back.rotationY - front.rotationY).toBeCloseTo(Math.PI, 12);
    // Its depth offset stays along the counter's own heading, so the two faces
    // straddle the body by the same amount (0.0004 in front, 0.0045 behind).
    const heading = placement.jitter + 0.3;
    const frontDepth = (front.position.z - placement.z) / Math.cos(heading);
    const backDepth = (back.position.z - placement.z) / Math.cos(heading);
    expect(frontDepth - backDepth).toBeCloseTo(0.0004 + 0.2 * 0.0451, 9);
  });

  test("the base is a squat cylinder under the paper", () => {
    const base = standeeTransform(placement, "base", 0);
    expect(base.position.y).toBeCloseTo((0.2 * 0.03) / 2, 9);
    // The unit cylinder already has the base's proportions; the instance only
    // carries the counter's size (the same uniform scale the old geometry had).
    expect(base.scale).toEqual({x: 0.2, y: 0.2, z: 0.2});
    expect(base.rotationY).toBeCloseTo(placement.jitter, 9);
  });

  test("the whole counter turns with the camera", () => {
    const a = standeeTransform(placement, "front", 0);
    const b = standeeTransform(placement, "front", Math.PI / 2);
    expect(a.rotationY).toBeCloseTo(placement.jitter, 12);
    expect(b.rotationY).toBeCloseTo(placement.jitter + Math.PI / 2, 12);
    // A pure camera orbit moves the depth offset, never the standee's height.
    expect(b.position.y).toBeCloseTo(a.position.y, 12);
  });

  test("the depth offset follows the heading, not the half-turn", () => {
    const yaw = 1.1;
    const front = standeeTransform(placement, "front", yaw);
    const back = standeeTransform(placement, "back", yaw);
    const heading = yaw + placement.jitter;
    // Both offsets point along (sin heading, cos heading); the back is behind.
    expect(front.position.x - placement.x).toBeCloseTo(Math.sin(heading) * 0.0004, 9);
    expect(back.position.x - placement.x).toBeCloseTo(Math.sin(heading) * -(0.2 * 0.0451), 9);
    void back.rotationY;
  });

  test("a hull keeps its printed proportions", () => {
    const hull: StandeePlacement = {...placement, key: "UK|squadron|f", height: 0.2 / (200 / 120)};
    expect(standeeTransform(hull, "front", 0).scale.y).toBeCloseTo(0.12, 9);
    expect(standeeTransform(hull, "front", 0).scale.x).toBeCloseTo(0.2, 9);
  });
});
