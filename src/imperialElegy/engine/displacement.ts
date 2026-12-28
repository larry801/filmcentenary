/**
 * Rule 5.7 — general displacement destinations.  Pure functions shared by the
 * effect helpers and India's independence/Indian Army rules; kept out of
 * `effects.ts` so `characteristics.ts` can plan a displacement without creating
 * a reverse import into the effect layer.
 */
import type {ImperialElegyState, PowerOrMinor, SpaceId} from "../types";
import {isNavalBox, neighboursOf} from "../constant/spaces";
import {
  crossesSuez,
  displacementTargetForLoc,
  hostileOwner,
  isMinorPowerOwner,
  isPower,
  minorController,
  minorFriendlySpace,
  minorHasLoc,
  minorUpkeepPower,
  unitsIn,
} from "./rules";
import {POLAND, polishController, polishHasLoc} from "./poland";

/** Deterministic breadth-first search for the closest space satisfying `accept`. */
const closestSpace = (
  G: ImperialElegyState,
  from: SpaceId,
  accept: (space: SpaceId) => boolean,
): SpaceId | null => {
  if (!G.spaces[from]) return null;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      seen.add(next);
      if (accept(next)) return next;
      queue.push(next);
    }
  }
  return null;
};

/**
 * 5.7: displaced land units teleport to the closest friendly LoC space; the BFS runs
 * in printed connection order, and a minor traces to its own (5.6.1) spaces.
 */
export const landDisplacementTarget = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  from: SpaceId,
): SpaceId | null => {
  if (!G.spaces[from]) return null;
  if (isPower(owner)) return displacementTargetForLoc(G, owner, from);
  if (owner === POLAND) {
    const controller = polishController(G);
    if (controller !== null) return displacementTargetForLoc(G, controller, from);
    return closestSpace(
      G,
      from,
      (space) =>
        (G.spaces[space]?.control === POLAND || G.spaces[space]?.occupiedBy === POLAND) &&
        polishHasLoc(G, space),
    );
  }
  if (isMinorPowerOwner(owner)) {
    const controller = minorController(G, owner) ?? minorUpkeepPower(G, owner);
    if (controller !== null) return displacementTargetForLoc(G, controller, from);
    return closestSpace(
      G,
      from,
      (space) => minorFriendlySpace(G, owner, space) && minorHasLoc(G, owner, space),
    );
  }
  return null;
};

/** 5.7: naval units displace to an adjacent naval box (no hostile unit preferred; Suez open). */
export const navalDisplacementTarget = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  from: SpaceId,
): SpaceId | null => {
  const boxes = neighboursOf(from)
    .filter((next) => isNavalBox(next))
    .filter((next) => !(crossesSuez(from, next) && G.persistent.suezCanal !== true))
    .sort();
  if (boxes.length === 0) return null;
  const hostile = (box: SpaceId): boolean =>
    unitsIn(G, box).some((unit) => unit.owner !== owner && isPower(owner) && hostileOwner(G, owner, unit.owner));
  return boxes.find((box) => !hostile(box)) ?? boxes[0];
};
