/**
 * 30.2 / 32.1 / 32.2 / 29.1.1: US/Italy GW stability and surrender.  Both start at 3
 * and surrender at 0; the US loses 1 per eliminated US army, US-led decisive
 * defeat, or enemy ships in the North Atlantic at winter; Italy loses 1 per
 * occupied home key or Italian-led defeat, gains 1 on a retake, and also
 * surrenders if Rome falls.  Surrender removes all their units.  Only reads and
 * writes `G` (no `effects.ts` import).
 */
import {Ctx} from "boardgame.io";
import {ImperialElegyState, Power, SpaceId, Unit} from "../types";
import {SPACES} from "../constant/spaces";
import {
  displaceAlliedUnitsInTerritory,
  gwMajorSide,
  gwSideOfPower,
  isArmyKind,
  isMinorPowerOwner,
  isPower,
  log,
  minorController,
  occupyingOwners,
  removeAllUnitsOf,
  removeGwSurrenderMarkers,
  sweepOrphanedMinorUnits,
} from "./rules";
import {gwNonPlayerSide} from "./gwNonPlayer";
import {isItalyUnified} from "./italyEntry";

export type GwMajor = "US" | "IT";

/** Printed maximum (and starting value) of the US/Italian stability tracks. */
export const GW_MAJOR_MAX_STABILITY = 3;

/** 29.1.1 / 32.1: the naval box whose enemy occupation costs the US stability. */
export const US_BLOCKADE_BOX: SpaceId = "north-atlantic";

/** 30.2: "Italy also surrenders if Rome is taken" — Rome is the Papal States' capital (3.2.2) and Italy's once unified. */
export const ITALIAN_CAPITAL: SpaceId = "rome";

const US_ARMY_KINDS: ReadonlySet<Unit["kind"]> = new Set(["usArmy", "army"]);

const isKeyType = (type: string | undefined): boolean =>
  type === "key" || type === "capital" || type === "subcapital";

/** 32.2: Italy's home keys — Italian-flashpoint keys not owned by a player (Lombardy stays AU), plus Rome. */
export const italianHomeKeys = (): SpaceId[] =>
  Object.values(SPACES)
    .filter(
      (def) =>
        (def.flashpoints?.includes("italy") === true && isKeyType(def.type) && !def.home) ||
        def.id === ITALIAN_CAPITAL,
    )
    .map((def) => def.id);

const stabilityOf = (G: ImperialElegyState, major: GwMajor): number =>
  major === "US" ? G.gw?.usStability ?? 0 : G.gw?.italyStability ?? 0;

const setStability = (G: ImperialElegyState, major: GwMajor, value: number): void => {
  if (!G.gw) return;
  if (major === "US") G.gw.usStability = value;
  else G.gw.italyStability = value;
};

export const hasSurrendered = (G: ImperialElegyState, major: GwMajor): boolean =>
  major === "US" ? G.gw?.usSurrendered === true : G.gw?.italySurrendered === true;

/** 25.3 / GW #2: a unified Italy that stayed out can still be brought in; shared with `majorEntryCandidates` so the play gate and resolver agree. */
export const italyEntryAvailable = (G: ImperialElegyState): boolean =>
  isItalyUnified(G) &&
  !G.gw?.italyIn &&
  G.persistent.italyIndependent !== true &&
  !hasSurrendered(G, "IT") &&
  (G.gw?.italyStability ?? 0) > 0;

/** GW #2 is printed "cannot be played on GW turn 0".  `gwCardProblem` reads this too, so the tray cannot offer a refused play. */
export const gw02EventOpen = (G: ImperialElegyState, power: Power): boolean => {
  if (G.gw?.active !== true) return false;
  if (!G.gw.te.includes(power) && !G.gw.ta.includes(power)) return false;
  return (G.gw.turn ?? 0) > 0;
};

/** Whether `major` is currently fighting in the Great War. */
export const gwMajorFighting = (G: ImperialElegyState, major: GwMajor): boolean =>
  G.gw?.active === true && !hasSurrendered(G, major) && gwMajorSide(G, major) !== null;

/**
 * 30.2/32.1: whether `owner` is an enemy of `major`'s GW side.  A neutral player or
 * an undeclared, uncontrolled minor is NOT an enemy (32.3); a minor is hostile only
 * when 32.4 put it on the opposing side or a player on that side controls it.  This
 * is the same question `rules.ts#hostileOwner` answers for a player, so the two
 * gates (battles and the US stability lists) agree.
 */
const enemyOfMajor = (G: ImperialElegyState, major: GwMajor, owner: unknown): boolean => {
  if (typeof owner !== "string") return false;
  const side = gwMajorSide(G, major);
  if (!G.gw || side === null) return false;
  if (owner === major) return false;
  if (isPower(owner)) {
    if (G.powers[owner]?.eliminated) return false;
    const other = side === "te" ? G.gw.ta : G.gw.te;
    return other.includes(owner);
  }
  if (owner === "US" || owner === "United States" || owner === "IT" || owner === "Italy") {
    const other = owner === "US" || owner === "United States" ? "US" : "IT";
    if (other === major) return false;
    const otherSide = gwMajorSide(G, other) ?? gwNonPlayerSide(G, other);
    return otherSide !== null && otherSide !== side;
  }
  if (isMinorPowerOwner(owner)) {
    // 32.4: a declared non-player fights for the alliance that declared on it.
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) return declared !== side;
    // 15.4: a player-controlled minor follows that controller's side.
    const controller = minorController(G, owner);
    if (controller !== null) {
      const controllerSide = gwSideOfPower(G, controller);
      return controllerSide !== null && controllerSide !== side;
    }
  }
  return false;
};

const friendOfMajor = (G: ImperialElegyState, major: GwMajor, owner: unknown): boolean => {
  if (typeof owner !== "string") return false;
  const side = gwMajorSide(G, major);
  if (!G.gw || side === null) return false;
  if (owner === major) return true;
  if (isPower(owner)) return (side === "te" ? G.gw.te : G.gw.ta).includes(owner);
  if (owner === "US" || owner === "United States" || owner === "IT" || owner === "Italy") {
    const other = owner === "US" || owner === "United States" ? "US" : "IT";
    return (gwMajorSide(G, other) ?? gwNonPlayerSide(G, other)) === side;
  }
  if (isMinorPowerOwner(owner)) {
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) return declared === side;
    const controller = minorController(G, owner);
    return controller !== null && gwSideOfPower(G, controller) === side;
  }
  return false;
};

/** 30.2: change US/Italian stability, clamped to 0..3; reaching 0 surrenders at once.  Returns the delta applied; inert when not fighting. */
export const changeGwMajorStability = (
  G: ImperialElegyState,
  major: GwMajor,
  delta: number,
  cause: string,
  ctx?: Ctx,
  args: Record<string, unknown> = {},
): number => {
  if (!gwMajorFighting(G, major) || delta === 0) return 0;
  const before = stabilityOf(G, major);
  const after = Math.max(0, Math.min(GW_MAJOR_MAX_STABILITY, before + delta));
  if (after === before) return 0;
  setStability(G, major, after);
  log(G, undefined, "gwMajorStability", {major, delta: after - before, stability: after, cause, ...args});
  if (after <= 0) surrenderGwMajor(G, major, "stability", ctx);
  return after - before;
};

/** 30.2: the major surrenders — units leave play, its budget empties, it never re-enters; the side is kept for history. */
export const surrenderGwMajor = (
  G: ImperialElegyState,
  major: GwMajor,
  reason: "stability" | "capital",
  ctx?: Ctx,
): void => {
  if (!G.gw || hasSurrendered(G, major)) return;
  // Capture the side before `usIn`/`italyIn` is cleared (gwMajorSide reads it).
  const side = gwMajorSide(G, major);
  if (major === "US") {
    G.gw.usSurrendered = true;
    G.gw.usIn = false;
    G.gw.usBudget = 0;
  } else {
    G.gw.italySurrendered = true;
    G.gw.italyIn = false;
    G.gw.italyBudget = 0;
  }
  // 30.1: the same unit-removal and marker bookkeeping `eliminatePower` uses for
  // player powers — Italy's Alliance Track chit and the major's initiative slot become the alliance's bonus impulse.
  const removed = removeAllUnitsOf(G, major);
  removeGwSurrenderMarkers(G, major, side, ctx);
  // 15.6: "when a player ally (or Italy) is knocked out, displace any allied
  // units in their territory" — the same 5.7 displacement a player elimination runs, with the side captured before the chit is cleared.
  displaceAlliedUnitsInTerritory(G, major, side);
  // 30.1/15.6: the same permanent-minor / orphan-commander sweep a player elimination runs, so no eliminated minor's counters are left on the map.
  sweepOrphanedMinorUnits(G, {leaving: major});
  log(G, undefined, "gwMajorSurrender", {major, side, reason, removed});
};

/** 32.1: called by `removeUnit` before deletion — an eliminated US army costs 1 stability (surrender clean-up deletes directly). */
export const noteGwUnitEliminated = (G: ImperialElegyState, unit: Unit): void => {
  if (unit.owner !== "US" || !US_ARMY_KINDS.has(unit.kind)) return;
  changeGwMajorStability(G, "US", -1, "usArmyEliminated", undefined, {space: unit.space ?? null});
};

/** Who led a force: a major leads when its units are the majority of the main force. */
export const forceLeaderFromOwners = (owners: readonly string[]): GwMajor | null => {
  const counts = {US: 0, IT: 0, other: 0};
  for (const owner of owners) {
    if (owner === "US" || owner === "IT") counts[owner] += 1;
    else counts.other += 1;
  }
  if (counts.US > counts.other + counts.IT) return "US";
  if (counts.IT > counts.other + counts.US) return "IT";
  return null;
};

/** `forceLeaderFromOwners` for units that are still on the board. */
export const forceLeader = (G: ImperialElegyState, unitIds: readonly string[]): GwMajor | null =>
  forceLeaderFromOwners(
    unitIds.map((id) => G.units[id]?.owner).filter((owner): owner is string => typeof owner === "string"),
  );

/** 32.1 / 32.2: a decisive defeat of a US/Italian-led force; the caller checks 30.0's two-unit threshold. */
export const applyGwMajorDecisiveDefeat = (
  G: ImperialElegyState,
  major: GwMajor,
  space: SpaceId,
  ctx?: Ctx,
): number => changeGwMajorStability(G, major, -1, "decisiveDefeat", ctx, {space});

const enemyOccupies = (G: ImperialElegyState, major: GwMajor, spaceId: SpaceId): boolean =>
  // 15.3 occupation (marker or land unit) through the shared helper so the major's Rome path and the 30.1 player path agree on what "occupied" means.
  occupyingOwners(G, spaceId).some((owner) => enemyOfMajor(G, major, owner));

const friendRetook = (G: ImperialElegyState, spaceId: SpaceId): boolean => {
  const state = G.spaces[spaceId];
  if (!state) return false;
  if (friendOfMajor(G, "IT", state.occupiedBy)) return true;
  return state.units.some((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.naval !== true && friendOfMajor(G, "IT", unit!.owner);
  });
};

/** Italian home keys an enemy currently occupies (for the entry baseline). */
export const enemyOccupiedItalianKeys = (G: ImperialElegyState): SpaceId[] =>
  italianHomeKeys().filter((id) => enemyOccupies(G, "IT", id));

/** 32.2 / 30.2: reconcile Italy's home keys — a newly lost key costs 1, a retaken one gives 1, an enemy in Rome surrenders; `italyLostKeys` charges each loss once. */
export const syncItalianHomeKeys = (G: ImperialElegyState, ctx?: Ctx): void => {
  if (!G.gw || !gwMajorFighting(G, "IT")) return;
  const lost = new Set(G.gw.italyLostKeys ?? []);
  for (const spaceId of italianHomeKeys()) {
    if (!gwMajorFighting(G, "IT")) break;
    if (enemyOccupies(G, "IT", spaceId)) {
      if (spaceId === ITALIAN_CAPITAL) {
        lost.add(spaceId);
        G.gw.italyLostKeys = [...lost];
        log(G, undefined, "gwItalyCapitalTaken", {space: spaceId, by: G.spaces[spaceId]?.occupiedBy ?? null});
        surrenderGwMajor(G, "IT", "capital", ctx);
        return;
      }
      if (lost.has(spaceId)) continue;
      lost.add(spaceId);
      G.gw.italyLostKeys = [...lost];
      changeGwMajorStability(G, "IT", -1, "homeKeyLost", ctx, {space: spaceId});
    } else if (lost.has(spaceId) && friendRetook(G, spaceId)) {
      lost.delete(spaceId);
      G.gw.italyLostKeys = [...lost];
      changeGwMajorStability(G, "IT", 1, "homeKeyRetaken", ctx, {space: spaceId});
    }
  }
  if (G.gw) G.gw.italyLostKeys = [...lost];
};

/** 29.1.1 / 32.1: enemy naval units in the North Atlantic at the winter step. */
export const usNorthAtlanticCheck = (G: ImperialElegyState, ctx?: Ctx): number => {
  if (!gwMajorFighting(G, "US")) return 0;
  const state = G.spaces[US_BLOCKADE_BOX];
  if (!state) return 0;
  const enemyNaval = state.units.some((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.naval === true && enemyOfMajor(G, "US", unit!.owner);
  });
  if (!enemyNaval) return 0;
  return changeGwMajorStability(G, "US", -1, "northAtlantic", ctx, {space: US_BLOCKADE_BOX});
};

/** Player powers are never majors; exported for callers that branch on it. */
export const isGwMajor = (owner: unknown): owner is GwMajor => owner === "US" || owner === "IT";

// ---------------------------------------------------------------------------
// 32.1 US armies in North America
// ---------------------------------------------------------------------------

/** 32.1: "If Mexico and/or Canada are now enemies of the US, the US (or US allies) must first occupy both ... before US armies can leave the North America submap." */
export interface NorthAmericaExitCheck {
  /** True when no enemy-held space still has to be occupied. */
  allowed: boolean;
  /** Enemy-controlled spaces that must be occupied first (Mexico and/or Canada). */
  required: SpaceId[];
  /** The subset of `required` without a US or US-allied land unit in it. */
  unoccupied: SpaceId[];
}

/** The two North America submap spaces the printed rule names. */
export const NORTH_AMERICA_GATE_SPACES: readonly SpaceId[] = ["mexico", "canada"];

/** Whether an owner belongs to the US's Great War side (US or an ally, including an allied minor). */
const usSideOwner = (G: ImperialElegyState, owner: unknown): boolean => {
  if (owner === "US" || owner === "United States") return true;
  const side = gwMajorSide(G, "US");
  if (side === null || !G.gw) return false;
  if (owner === "IT" || owner === "Italy") {
    return (gwMajorSide(G, "IT") ?? gwNonPlayerSide(G, "IT")) === side;
  }
  if (isPower(owner)) return (side === "te" ? G.gw.te : G.gw.ta).includes(owner);
  if (typeof owner === "string" && isMinorPowerOwner(owner)) {
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) return declared === side;
    const controller = minorController(G, owner);
    return controller !== null && gwSideOfPower(G, controller) === side;
  }
  return false;
};

/** Enemy control, occupation, alliance marker or land unit in a gate space (32.1 "now enemies of the US"). */
const usEnemyHolds = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 32.5: active rebels are hostile to every power involved in the GW.
  const hostile = (owner: unknown): boolean =>
    enemyOfMajor(G, "US", owner) ||
    (typeof owner === "string" && owner.startsWith("REBEL:"));
  if (hostile(state.control)) return true;
  if (hostile(state.occupiedBy)) return true;
  if (hostile(state.ally)) return true;
  return state.units.some((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.naval !== true && hostile(unit!.owner);
  });
};

/** Whether the US or one of its allies occupies `space` with a land unit. */
const usSideOccupies = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.occupiedBy !== null && state.occupiedBy !== undefined && usSideOwner(G, state.occupiedBy)) {
    return true;
  }
  return state.units.some((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.naval !== true && usSideOwner(G, unit!.owner);
  });
};

/** 32.1: the enemy-held gate spaces (Mexico/Canada) the US still has to occupy, evaluated live. */
export const usCanLeaveNorthAmerica = (G: ImperialElegyState): NorthAmericaExitCheck => {
  if (!G.gw?.active || G.gw.usIn !== true || gwMajorSide(G, "US") === null) {
    return {allowed: true, required: [], unoccupied: []};
  }
  const required = NORTH_AMERICA_GATE_SPACES.filter((space) => usEnemyHolds(G, space));
  const unoccupied = required.filter((space) => !usSideOccupies(G, space));
  return {allowed: unoccupied.length === 0, required: [...required], unoccupied};
};

/** 32.1: the space the US entry force occupies — only the US may hold units there. */
export const US_SOUTH_SPACE: SpaceId = "the-south";

/** 32.1: "Only the US can have units in the South space"; returns the refusal for a non-US unit.  Scoped to an active GW (the ACW's supporting squadrons, 12.5.3, reach it earlier). */
export const usSouthEntryRefusal = (G: ImperialElegyState, owner: string, to: SpaceId): string | null => {
  if (to !== US_SOUTH_SPACE || !G.gw?.active) return null;
  if (owner === "US") return null;
  return "Only the US can have units in the South space";
};

/**
 * 32.1 on the units actually entering: US units may enter their own home, every
 * other owner may not.  The acting player is not the US (26.3), so the live move
 * gates must ask the force, not the seat.
 */
export const usSouthOwnersRefusal = (
  G: ImperialElegyState,
  owners: readonly string[],
  to: SpaceId,
): string | null => {
  if (to !== US_SOUTH_SPACE || !G.gw?.active || owners.length === 0) return null;
  if (owners.every((owner) => owner === "US" || owner === "United States")) return null;
  return "Only the US can have units in the South space";
};

export const usSouthForceRefusal = (
  G: ImperialElegyState,
  units: readonly Unit[],
  to: SpaceId,
): string | null => usSouthOwnersRefusal(G, units.map((unit) => String(unit.owner)), to);

/** 32.1: only a US army leaving North America is restricted; fleets and moves inside North America are not. */
export const usArmyMayLeaveNorthAmerica = (G: ImperialElegyState, unit: Unit, to: SpaceId): boolean => {
  if (unit.owner !== "US" || !isArmyKind(unit.kind)) return true;
  if (!unit.space) return true;
  if (SPACES[unit.space]?.submap !== "northAmerica") return true;
  if (SPACES[to]?.submap === "northAmerica") return true;
  return usCanLeaveNorthAmerica(G).allowed;
};
