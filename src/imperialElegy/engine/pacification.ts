/** 12.11 Pacification — printed legality and marker lifecycle: once per space per impulse, a land unit required, a rebel army blocks (12.12.1), and the marker leaves with the last unit.  `moves.ts#pacify` and `actionAvailability.ts` share this. */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, SpaceId} from "../types";
import {SPACES, isNavalBox} from "../constant/spaces";
import {isIndependentIndia, pacificationModifier} from "./characteristics";
import {die, hasPacificationMarker, isPower, landUnitsIn, log, navalUnitsIn, recomputeTracks, setSpaceControl} from "./rules";

/** Why 12.11's pacification action cannot be taken here, or null when it can. */
export type PacificationProblem =
  | "unknown-space"
  /** 33.2.2: independent India takes no influence, marker or pacification. */
  | "independent-india"
  | "naval-box"
  /** An uncontrolled space needs the acting power's influence marker. */
  | "no-influence"
  /** A controlled space's event marker is cleared by its controller only. */
  | "not-controller"
  /** A controlled space with no marker has nothing to pacify. */
  | "no-marker"
  /** 12.11: "Players must have a land unit in a space to pacify it." */
  | "no-land-unit"
  /** 12.12.1: the rebel army has to be beaten first. */
  | "rebel-present"
  /** 12.11: once per space, per impulse. */
  | "already-this-impulse";

/** The impulse-scoped "already attempted here" flag (12.11). */
const attemptFlag = (space: SpaceId): string => `pacifiedThisImpulse:${space}`;

/** True when this power already rolled for `space` during the current impulse. */
export const pacifiedThisImpulse = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  G.powers[power]?.flags[attemptFlag(space)] === true;

/** Record this impulse's attempt (12.11's once-per-space limit). */
export const notePacificationAttempt = (G: ImperialElegyState, power: Power, space: SpaceId): void => {
  G.powers[power].flags[attemptFlag(space)] = true;
};

/** Drop impulse-scoped attempt flags when the impulse passes (12.11), plus the legacy permanent flag so old saves unlock. */
export const clearPacificationImpulse = (G: ImperialElegyState): void => {
  for (const power of Object.keys(G.powers) as Power[]) {
    const flags = G.powers[power]?.flags;
    if (!flags) continue;
    for (const key of Object.keys(flags)) {
      if (key.startsWith("pacifiedThisImpulse:")) delete flags[key];
      // Legacy saves carry the pre-fix permanent flag; drop it so an existing
      // match is unlocked too.
      if (key.startsWith("pacified_")) delete flags[key];
    }
  }
};

/** True when a rebel army still holds the space (12.12.1). */
const rebelPresent = (G: ImperialElegyState, space: SpaceId): boolean =>
  landUnitsIn(G, space).some((unit) => unit.kind === "rebelArmy" && unit.steps > 0);

/** 12.11 legality in printed order: pacifiable land (not independent India), influence or controller marker (12.11.2), a land unit, no rebel (12.12.1), once per impulse. */
export const pacificationProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): PacificationProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  if (isIndependentIndia(G, space)) return "independent-india";
  if (isNavalBox(space)) return "naval-box";
  const state = G.spaces[space];
  if (state.control !== null && state.control !== undefined) {
    // 12.11.2: a marker in a player-controlled space is cleared by that
    // controller, not by an influence marker the controller does not have.
    if (state.control !== power) return "not-controller";
    if (!hasPacificationMarker(G, space)) return "no-marker";
  } else if (state.influence !== power) {
    return "no-influence";
  }
  // 12.11: a land unit must be in the space.  Any of the actor's own land
  // units counts; an allied minor's army does not pacify on its own.
  if (!landUnitsIn(G, space).some((unit) => unit.owner === power)) {
    return "no-land-unit";
  }
  if (rebelPresent(G, space)) return "rebel-present";
  if (pacifiedThisImpulse(G, power, space)) return "already-this-impulse";
  return null;
};

/** 12.11's marker lifecycle, reconciled each impulse: a land unit entering an uncontrolled space places its marker (2 in a naval base), and the last unit leaving removes it.  Covers every movement path; controlled spaces keep their event marker. */
export const reconcilePacificationMarkers = (G: ImperialElegyState): void => {
  for (const [space, state] of Object.entries(G.spaces)) {
    if (!state) continue;
    if (isNavalBox(space)) continue;
    // A controlled space's marker comes from an event, not from a force.
    if (state.control !== null) continue;
    const occupied = landUnitsIn(G, space as SpaceId).length > 0;
    if (occupied) {
      if (!hasPacificationMarker(G, space as SpaceId)) {
        state.pacification = pacificationEntryValue(space as SpaceId);
        state.pacificationMarker = true;
      }
      continue;
    }
    if (hasPacificationMarker(G, space as SpaceId)) {
      state.pacification = 0;
      state.pacificationMarker = false;
    }
  }
};

/** Kept for callers that only need the "last unit left" half of 12.11. */
export const removeOrphanedPacificationMarkers = (G: ImperialElegyState): number => {
  let removed = 0;
  for (const [space, state] of Object.entries(G.spaces)) {
    if (!state) continue;
    if (state.control !== null) continue;
    if (!hasPacificationMarker(G, space as SpaceId)) continue;
    if (isNavalBox(space)) continue;
    if (landUnitsIn(G, space as SpaceId).length > 0) continue;
    state.pacification = 0;
    state.pacificationMarker = false;
    removed += 1;
  }
  return removed;
};

/** 12.11's entry marker value: 0, or 2 in a naval base.  Lifecycle lives in `rules.ts` (import cycle). */
export const pacificationEntryValue = (space: SpaceId): number =>
  SPACES[space]?.type === "navalBase" ? 2 : 0;

/** True when `power` has a naval unit in a box adjacent to `space` (12.11's +1). */
const hasAdjacentNaval = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  (SPACES[space]?.ports ?? []).some((box) => navalUnitsIn(G, box).some((unit) => unit.owner === power));

/** 12.11's two-dice roll, shared by `moves.ts#pacify` and A25 Divide and Conquer: adds marker value, adjacent-naval +1 and characteristic DRMs, then control or marker +1. */
export const attemptPacification = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  space: SpaceId,
  cost = 0,
  options?: {autoSuccess?: boolean},
): void => {
  const state = G.spaces[space];
  if (!state) return;
  const value = state.pacification ?? 0;
  const modifier = pacificationModifier(G, power, space);
  // B1: a bot attempting a space with pacification value ≥ 1 always succeeds.
  // Represent the automatic success with the best printed dice pair and no RNG use.
  const autoSuccess = options?.autoSuccess === true;
  const dice: [number, number] = autoSuccess ? [6, 6] : [die(ctx, 6), die(ctx, 6)];
  const navalBonus = hasAdjacentNaval(G, power, space) ? 1 : 0;
  const roll = dice[0] + dice[1] + value + navalBonus + modifier.drm;
  const target = pacificationTarget(G, space);
  const success = autoSuccess || roll >= target;
  const gainedControl = success && state.control !== power;
  const tracks = ["territorialKeys", "colonialKeys", "arabKeys"] as const;
  const keysBefore = tracks.map(track => ({track, before: G.powers[power][track] ?? 0}));
  const reportId = `pacification-${G.turn}-${G.nextLogId}`;
  notePacificationAttempt(G, power, space);
  if (success) {
    // An uncontrolled space becomes controlled; an event marker in a space the
    // power already controls simply goes away (12.11.2).
    if (gainedControl) setSpaceControl(G, space, power, {clearInfluence: true});
    state.pacification = 0;
    state.pacificationMarker = false;
    // 12.11.2: "Remove the counter once the space is pacified."
    if (G.persistent?.goe === space) delete G.persistent.goe;
    if (G.persistent?.boers === space) delete G.persistent.boers;
    recomputeTracks(G);
    log(G, power, "pacified", {space, roll, cost, target});
  } else {
    state.pacification = value + 1;
    state.pacificationMarker = true;
    // 12.11: a failed roll can place or raise a marker in a controlled space,
    // which reduces the controller's keys by 1 immediately.
    recomputeTracks(G);
    log(G, power, "pacificationFailed", {space, roll, cost, target});
  }
  G.pacificationReport = {
    id: reportId,
    power, space, cost, dice, markerBefore: value, navalBonus, unitReasons: modifier.reasons,
    total: roll, target, success, gainedControl, automatic: autoSuccess,
    markerAfter: state.pacificationMarker ? state.pacification : null,
    keyChanges: keysBefore.map(({track, before}) => ({track, before, after: G.powers[power][track] ?? 0}))
      .filter(({before, after}) => before !== after),
  };
};

/** 12.11.2's special targets: Graveyard of Empires 12+, the Boers 11+. */
export const pacificationTarget = (G: ImperialElegyState, space: SpaceId): number => {
  if (G.persistent?.goe === space) return 12;
  if (G.persistent?.boers === space) return 11;
  return 10;
};

/** 12.11's two-dice arithmetic, before the roll: what total the pair needs. */
export interface PacificationPreview {
  target: number;
  /** The marker's current value (0 normally, 2 in a naval base, +1 per failure). */
  marker: number;
  /** 12.11's +1 for a naval unit next to the space. */
  navalBonus: number;
  /** Zouaves / elite colonial EF (33.3 / A78). */
  unitDrm: number;
  bonus: number;
  /** The 2d6 total needed, after the bonus. */
  needed: number;
}

/**
 * The numbers `attemptPacification` will add, without rolling.
 *
 * `markerReduced` prices the A65 marker row ("play prior to a pacification
 * roll"): the marker is lowered by 1 first, exactly as the move does.
 */
export const pacificationPreview = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  options: {markerReduced?: boolean} = {},
): PacificationPreview => {
  const raw = G.spaces[space]?.pacification ?? 0;
  const marker = Math.max(0, raw - (options.markerReduced === true ? 1 : 0));
  const navalBonus = hasAdjacentNaval(G, power, space) ? 1 : 0;
  const unitDrm = pacificationModifier(G, power, space).drm;
  const target = pacificationTarget(G, space);
  const bonus = marker + navalBonus + unitDrm;
  return {target, marker, navalBonus, unitDrm, bonus, needed: target - bonus};
};
