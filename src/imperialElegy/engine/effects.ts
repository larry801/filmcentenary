import {Ctx} from "boardgame.io";
import {markMinorGwBelligerent} from "./greatWar";
import {
  CardId,
  ImperialElegyState,
  PendingDecision,
  PendingOption,
  Power,
  POWERS,
  PowerOrMinor,
  SpaceId,
  Unit,
} from "../types";
import {CardDef, Effect, SpaceFilter} from "../constant/cards";
import {SPACES, isNavalBox, neighboursOf, spaceLabel} from "../constant/spaces";
import {FLASHPOINTS, POWER_DEFS} from "../constant/powers";
import {CAMPAIGN_SETUP, MINOR_POWER_HOMES} from "../constant/setup";
import {cardById, CARD_BY_ID, discardCard, drawCards, isCardId, removeCard} from "./deck";
import {
  ARAB_KEY_SPACES,
  adjacentForLandMove,
  allied,
  atWar,
  changeStability,
  changeWtt,
  computePowerProjection,
  die,
  randomIndex,
  EGYPTIAN_SPACES,
  controlledBy,
  crossesSuez,
  displacementTargetForLoc,
  dominatedFlashpoints,
  effectiveKeyType,
  enemiesOf,
  friendlySpace,
  hasPacificationMarker,
  hasLoc,
  hostileOwner,
  isHomeSpace,
  isMinorPowerOwner,
  italianMinorSpaces,
  minorController,
  minorFriendlySpace,
  minorHasLoc,
  minorAlliesOf,
  minorUpkeepPower,
  navalUnitsIn,
  PAPAL_STATES_SPACE,
  PORT_NAVAL_LIMIT,
  SETUP_PLACEMENT_FLAG,
  efDestinationAllowed,
  isArmyKind,
  isPower,
  landUnitsIn,
  log,
  ownsKey,
  unitsIn,
  recomputeTracks,
  reducedRebelSpaces,
  refreshPowerProjection,
  setSpaceControl,
  spendCpFor,
  unitById,
  unitsOfPower,
  BISMARCK_HOME_CARD,
  AUX_ARMES_HOME_CARD,
  JIHAD_HOME_CARD,
  RUSSO_TURKISH_WARS_HOME_CARD,
  grantWarDeclarationEntitlement,
} from "./rules";
import {POLAND, isPolandIndependent, polishController, polishHasLoc, polishReserveIds} from "./poland";
import {closeDecision, decision, openDecision, option} from "./pending";
import {gwExhaustionTurnZero, removesAfterPlay} from "./playability";
import {influencePlacementProblem, minorAllianceProblem} from "./foreignAffairs";
import {BALKAN_MINORS} from "./crisisTable";
import {facedownGwCombatCards, flipGwCombatCardFaceup} from "./combatCards";
import {GOALS_BY_ID} from "../constant/goals";
import {crisisRoll, italyTable, openCrisisDecision, unifyItaly, checkItalianUnification} from "./greatWar";
import {
  addPressuredPower,
  adjacentToEnemyArmies,
  drawReplacementGwCard,
  enterGwAlly,
  LAND_ATTACK_TURN_FLAG,
  majorEntryCandidates,
  maxIndustryOf,
  queueGwExhaustion,
  resolveMajorPowerEntry,
  usAllianceBox,
} from "./greatWarFlow";
import {
  applyItalyAllianceResolution,
  isCommittedBox,
  italyAllianceBox,
  italyEntryOdds,
  rollItalyAllianceResolution,
  type ItalyAllianceShift,
} from "./italyEntry";
import {checkGermanUnification} from "./victory";
import {noteGwUnitEliminated} from "./gwMajors";
import {ALLIANCE_TRACK, allianceMembers, canJoinAlliance, shiftAlliance, sideOfAllianceBox, stepAllianceBox, type AllianceShiftResult} from "./alliance";
import {initialNonPlayerBuildBox, unitMinor} from "./endPhase";
import {hasCounterFor, nonPlayerCounterKindFor, nonPlayerHasCounterFor} from "./counters";
import {attemptPacification, pacificationProblem} from "./pacification";
import {friendlyPort} from "./rules";
import {
  AU_NATIONALITIES,
  auCitizenshipBlocked,
  auRightsDecision,
  canGrantCitizenship,
  grantAuCitizenship,
  isIndependentIndia,
  planIndiaIndependence,
  planIndianArmyDisplacement,
} from "./characteristics";
import {
  eligibleNationalistUprisingSpaces,
  matchedAuCitizenshipCount,
  minorityNationalitiesFor,
} from "./nationality";
import {nationalityLabel} from "./nationality";
import {minorLabel} from "./minorLabel";

export interface EffectContext {
  /** Extra data supplied by a target decision. */
  targetSpace?: SpaceId;
  targetPower?: Power;
  targetUnit?: string;
  choice?: string;
  /** Effects to run after a decision resolves. */
  resume?: Effect[];
  [key: string]: unknown;
}

const powerOf = (G: ImperialElegyState, actor: Power, target?: "self" | Power): Power =>
  target === undefined || target === "self" ? actor : target;

/** First of the eight AU nationalities that has not been assigned yet. */
const nextAuNationality = (assigned: readonly string[]): string | undefined =>
  AU_NATIONALITIES.find((nationality) => !assigned.includes(nationality));

/**
 * The powers a card flag applies to.  `"others"` is A75's printed "all other
 * players"; `"self"` keeps the historical per-power bag for every other
 * `duration: "turn"`/`"war"` card.  The `"global"` scope never reaches here.
 */
const flagRecipients = (actor: Power, scope: "self" | "others"): readonly Power[] =>
  scope === "others" ? POWERS.filter((power) => power !== actor) : [actor];

export const placeUnit = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: Unit["kind"],
  space: SpaceId | null,
  steps: 1 | 2,
  extra: Partial<Unit> = {},
): Unit => {
  const id = `u${G.nextUnitId++}`;
  const unit: Unit = {
    id,
    kind,
    owner,
    steps,
    space,
    naval: ["squadron", "dreadnought"].includes(kind),
    ...extra,
  };
  G.units[id] = unit;
  if (space !== null && G.spaces[space]) G.spaces[space].units.push(id);
  return unit;
};

/**
 * Rule 4.2 — place a **non-player** counter only while its printed chart row
 * still has that counter available.
 *
 * Legacy creation sites (20.3 minor builds, the 22.4 Italian rebuild, the 25.2
 * US entry, and the Zulu/Mahdi/Boxer/Meiji event placements) used to call
 * `placeUnit` directly, which could exceed the transposed non-player mix.  They
 * now call this guard: an exhausted row logs `nonPlayerCounterExhausted` and
 * skips the placement instead of over-placing.  Owners the chart does not print
 * (Tuscany, Egypt, `REBEL:Sepoy`, …) keep the deliberate "no invented cap"
 * behaviour of `nonPlayerHasCounterFor` and are always placed.
 *
 * Player powers are not routed through here; their own builds already go
 * through `hasCounterFor` in `recruit`/`constructFleet`/`buildEf`/the GW draft.
 */
export const placeNonPlayerCounter = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: Unit["kind"],
  space: SpaceId | null,
  steps: 1 | 2,
  extra: Partial<Unit> = {},
): Unit | null => {
  if (!isPower(owner)) {
    const poolKind = nonPlayerCounterKindFor(kind);
    if (poolKind !== null && !nonPlayerHasCounterFor(G, owner, poolKind)) {
      log(G, undefined, "nonPlayerCounterExhausted", {owner, kind, pool: poolKind, space});
      return null;
    }
  }
  return placeUnit(G, owner, kind, space, steps, extra);
};

export const removeUnit = (G: ImperialElegyState, unitId: string): void => {
  const unit = G.units[unitId];
  if (!unit) return;
  // 32.1: an eliminated US army costs the US 1 stability (and may surrender it).
  if (G.gw?.active) noteGwUnitEliminated(G, unit);
  if (!G.units[unitId]) return;
  // 22.4: destroyed Italian units go to the Italy space of the Minor Power
  // Build Box, from where 20.3 rebuilds them at full strength.
  if (unit.owner === "IT" && (unit.kind === "italianArmy" || unit.kind === "squadron" || unit.kind === "dreadnought")) {
    const box = (G.nonPlayerBuildBox ??= initialNonPlayerBuildBox());
    box.italy[unit.kind] += 1;
  }
  const space = unit.space;
  if (space && G.spaces[space]) {
    G.spaces[space].units = G.spaces[space].units.filter((id) => id !== unitId);
    // 21.0: "If a rebel army under a WoI marker is ever eliminated, the WoI
    // marker is also removed, and the player regains control of the space."
    // The rebellion record carries the WoI step and its rebel ids; leaving a
    // stale id behind would keep the key penalty and the WoI alive forever.
    if (unit.kind === "rebelArmy") {
      const state = G.spaces[space];
      if (state.rebellion) {
        state.rebellion.rebels = state.rebellion.rebels.filter((id) => id !== unitId);
      }
      const otherRebels = state.units.some((id) => G.units[id]?.kind === "rebelArmy");
      if (!otherRebels) state.rebellion = null;
    }
  }
  delete G.units[unitId];
  // 4.2: a reserve army is listed twice — in `G.units` and in its owner's
  // reserve box.  A counter destroyed while it sits in that box (a Great War
  // loss can name one) must leave the box too, or every later invariant pass
  // reads a reserve id that resolves to nothing.
  const box = (G.powers as Record<string, {reserves?: string[]} | undefined>)[String(unit.owner)];
  if (box?.reserves?.includes(unitId)) {
    box.reserves = box.reserves.filter((id) => id !== unitId);
  }
  // 10.3 / A094: the Boxers' -1 card marker lasts "until all the rebels are
  // destroyed"; the last Boxer elimination removes it from every marked power.
  if (unit.owner === "REBEL:Boxer" && unit.kind === "rebelArmy") {
    const boxersLeft = Object.values(G.units).some(
      (other) => other.owner === "REBEL:Boxer" && other.kind === "rebelArmy",
    );
    if (!boxersLeft) {
      for (const power of POWERS) {
        if (G.persistent[`boxerCardMarker_${power}`] !== 1) continue;
        delete G.persistent[`boxerCardMarker_${power}`];
        G.powers[power].persistentCardMarkers = (G.powers[power].persistentCardMarkers ?? 0) + 1;
      }
    }
  }
};

/**
 * Rule 33.2.3 — place or upgrade the Indian Fort.
 *
 * The UK can only do this with one of their home cards (the Sun Never Sets
 * card); the standard Construct Fort action can neither place nor upgrade it.
 * The marker lives in India, its maximum level is 2, and its `indian` flag is
 * what exempts it from the 20.2 end-phase degradation.  An existing Indian
 * fort is upgraded rather than replaced, so a level-1 marker becomes level 2.
 */
export const placeIndianFort = (G: ImperialElegyState, space: SpaceId = "india", level: 1 | 2 = 1): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 33.2.2: independence removes the Indian Fort and it can never come back.
  if (G.powers.UK.indiaIndependent === true && space === "india") return false;
  if (state.fort && state.fort.indian !== true) return false;
  const current = state.fort?.level ?? 0;
  // First placement is level 1; the card's other use upgrades it to level 2.
  const next = (current >= 1 && level < 2 ? 2 : Math.max(current, level)) as 1 | 2;
  state.fort = {power: "UK", level: next, indian: true};
  log(G, "UK", "indianFortPlaced", {space, level: next});
  return true;
};

/** Move an on-map unit to another space without any rule checks. */
const moveUnitTo = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  if (unit.space) {
    const from = G.spaces[unit.space];
    if (from) from.units = from.units.filter((id) => id !== unit.id);
  }
  G.spaces[to].units.push(unit.id);
  unit.space = to;
};

// ---------------------------------------------------------------------------
// 5.7 — general displacement
// ---------------------------------------------------------------------------

export interface UnitDisplacementResult {
  unitId: string;
  owner: PowerOrMinor;
  from: SpaceId;
  /** Destination, or null when the unit had nowhere legal to go and was eliminated. */
  to: SpaceId | null;
  kind: "land" | "naval";
  eliminated: boolean;
}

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
 * 5.7: "Displaced land units are moved to the closest friendly controlled
 * space with a LoC.  There are no restrictions around this.  They are just
 * picked up and moved (teleported)."
 *
 * The BFS walks the printed connection order and returns the first qualifying
 * space, so the result is stable across saves.  An independent minor traces to
 * its own controlled spaces (5.6.1); a controlled minor uses its controller's
 * friendly spaces and LoC.  A rebel (or a non-player major with no anchor) has
 * no friendly controlled space, so it is eliminated by the caller.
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

/**
 * 5.7: "Naval units displace to an adjacent naval box."  Adjacent boxes are
 * tried in id order, preferring a box without hostile units; a Suez crossing
 * still requires the canal to be open.
 */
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

/**
 * 5.7 — move one on-map unit to the closest friendly controlled space with a
 * LoC (land) or to an adjacent naval box (naval), with any unit that has no
 * legal destination eliminated.  This is the single reusable displacement
 * helper: the WoI independence step, the treaty cession settlement, the
 * Balkan/American event specials and the demobilisation paths all call it, so
 * they share the printed tie-breaking instead of hand-rolling a "first
 * friendly space" search.
 *
 * Returns null for an unknown unit or a unit that is already off map (in a
 * reserve holding box, for example); such a unit is not displaced.
 */
export const displaceUnitToFriendlyLoc = (
  G: ImperialElegyState,
  unitId: string,
): UnitDisplacementResult | null => {
  const unit = G.units[unitId];
  if (!unit || !unit.space || !G.spaces[unit.space]) return null;
  const from = unit.space;
  const kind: "land" | "naval" = unit.naval === true ? "naval" : "land";
  const to =
    kind === "naval"
      ? navalDisplacementTarget(G, unit.owner, from)
      : landDisplacementTarget(G, unit.owner, from);
  const actor = isPower(unit.owner) ? unit.owner : undefined;
  if (to === null) {
    removeUnit(G, unitId);
    log(G, actor, "unitDisplaced", {
      unit: unitId,
      owner: unit.owner,
      from,
      to: null,
      kind,
      unitKind: unit.kind,
      eliminated: true,
    });
    return {unitId, owner: unit.owner, from, to: null, kind, eliminated: true};
  }
  moveUnitTo(G, unit, to);
  log(G, actor, "unitDisplaced", {
    unit: unitId,
    owner: unit.owner,
    from,
    to,
    kind,
    unitKind: unit.kind,
    eliminated: false,
  });
  return {unitId, owner: unit.owner, from, to, kind, eliminated: false};
};

/**
 * True when a unit owned by `owner` may stay in a space that is now controlled
 * by `keeper` (a treaty cession or a liberation).  Enemy units leave; the
 * beneficiary's own units, its player allies and its allied minor troops stay.
 */
const unitStaysWithController = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  state: {ally?: Power | null},
  keeper: PowerOrMinor,
): boolean => {
  if (owner === keeper) return true;
  if (isPower(keeper)) {
    if (isPower(owner) && allied(G, keeper, owner)) return true;
    if (!isPower(owner) && state.ally === keeper) return true;
    if ((owner === "US" || owner === "IT") && !hostileOwner(G, keeper, owner)) return true;
  }
  return false;
};

/**
 * 5.7 / 16.2.1: after a treaty cedes or liberates a space, every unit that is
 * not friendly to the new controller is displaced (to its closest friendly
 * controlled space with a LoC, or eliminated when none exists).
 */
export const displaceUnitsNotFriendlyTo = (
  G: ImperialElegyState,
  space: SpaceId,
  keeper: PowerOrMinor,
): UnitDisplacementResult[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const displaced: UnitDisplacementResult[] = [];
  for (const id of [...state.units]) {
    const unit = G.units[id];
    if (!unit) continue;
    if (unitStaysWithController(G, unit.owner, state, keeper)) continue;
    const result = displaceUnitToFriendlyLoc(G, id);
    if (result) displaced.push(result);
  }
  return displaced;
};

/**
 * 22.5 / 3.8: the Polish reserve armies holding box is created the first time
 * Poland becomes independent.  Add Poland to the End Phase Build Box roster
 * (20.3 only builds for powers in the box) and create its reserve box.
 *
 * 22.5(1) caps **all** Polish army counters (on the map plus this holding box)
 * at the Polish spaces controlled + 1, so independence does not hand Poland two
 * free reserve counters: the 4th and 5th army counters are built by the 20.3
 * build step (once the three standing counters are on the map) or by 12.8
 * recruitment, and live in this box during peacetime.  Idempotent: a second call
 * never creates a second box.
 */
export const registerPolishIndependence = (G: ImperialElegyState): boolean => {
  if (!isPolandIndependent(G)) return false;
  const box = (G.nonPlayerBuildBox ??= initialNonPlayerBuildBox());
  let changed = false;
  if (!box.minors.includes(POLAND)) {
    box.minors.push(POLAND);
    changed = true;
  }
  if (box.poland === undefined) {
    box.poland = {reserveArmies: []};
    changed = true;
  }
  if (changed) {
    log(G, undefined, "polishIndependence", {
      spaces: Object.values(G.spaces).filter((s) => s.control === POLAND).length,
      reserves: polishReserveIds(G).length,
    });
  }
  return changed;
};

/**
 * 20.8 / A97: give one WoI space its independence.
 *
 * Printed sequence: every unit except those belonging to the newly independent
 * minor is displaced (5.7), the player who lost the space loses 1 stability,
 * and the space is controlled by the new minor.  A97 Diplomatic Recognition
 * reaches the same result from a card, so both paths share this helper instead
 * of the card silently writing a control marker.
 */
export const applyWoiIndependence = (
  G: ImperialElegyState,
  ctx: Ctx,
  space: SpaceId,
  minor: string,
  controller: Power | null,
): void => {
  const state = G.spaces[space];
  if (!state) return;
  if (controller !== null) {
    changeStability(G, controller, -1, ctx, {cause: "other", space});
  }
  for (const unitId of [...state.units]) {
    const unit = G.units[unitId];
    if (!unit) continue;
    if (unitMinor(unit.owner) === minor) continue;
    displaceUnitToFriendlyLoc(G, unitId);
  }
  setSpaceControl(G, space, isIndependentIndia(G, space) ? null : minor);
  state.rebellion = null;
  if (isIndependentIndia(G, space)) {
    log(G, undefined, "indiaMarkerRejected", {space, marker: "control"});
  }
  // 22.5 / 3.8: an independent Poland gets its reserve holding box and joins
  // the 20.3 build roster.
  if (minor === "Poland") registerPolishIndependence(G);
  log(G, undefined, "woiIndependence", {
    space,
    minor,
    stability: controller === null ? 0 : -1,
    power: controller ?? undefined,
  });
};

/**
 * 33.2 The Indian Army: "Indian armies automatically displace to Bengal or
 * India: (1) at the end of a turn, or (2) the conclusion of a war the UK
 * participated in."
 *
 * Pure planning lives in `characteristics.ts#planIndianArmyDisplacement`; this
 * applies it, keeps every unit on the map and returns how many armies moved.
 */
export const displaceIndianArmies = (
  G: ImperialElegyState,
  reason: "endOfTurn" | "warEnd",
): number => {
  if (G.powers.UK.eliminated) return 0;
  let moved = 0;
  for (const entry of planIndianArmyDisplacement(G)) {
    if (entry.to === null) continue;
    const unit = G.units[entry.unitId];
    if (!unit) continue;
    moveUnitTo(G, unit, entry.to);
    moved += 1;
    log(G, "UK", "indianArmyDisplaced", {unit: unit.id, from: entry.from, to: entry.to, reason});
  }
  return moved;
};

/**
 * 33.2.2 India independence.  Applies the printed sequence:
 *   - displace all units in India (skipped during the GW);
 *   - eliminate the Indian Fort and all Indian armies except one;
 *   - the UK is limited to 1 Indian army for the rest of the game;
 *   - India cannot be controlled by any player for the rest of the game.
 *
 * Bengal is a separate space (33.2.2 "Important") and is never touched here.
 * Returns false when India was already independent (idempotent).
 */
export const applyIndiaIndependence = (G: ImperialElegyState): boolean => {
  const uk = G.powers.UK;
  if (uk.indiaIndependent === true) return false;
  const plan = planIndiaIndependence(G);
  let displaced = 0;
  for (const entry of [...plan.landDisplacements, ...plan.navalDisplacements]) {
    const unit = G.units[entry.unitId];
    if (!unit) continue;
    moveUnitTo(G, unit, entry.to);
    displaced += 1;
  }
  for (const id of plan.eliminatedUnitIds) removeUnit(G, id);
  const fortRemoved = plan.removeFort;
  G.spaces.india.fort = null;
  for (const id of plan.eliminateIndianArmyIds) removeUnit(G, id);
  uk.indiaIndependent = true;
  uk.indiaStable = false;
  const india = G.spaces.india;
  india.control = null;
  india.influence = null;
  india.diplomacy = null;
  india.ally = null;
  india.occupiedBy = null;
  india.pacification = 0;
  // 30.0/6.x key counting lives in recomputeTracks; India now contributes none.
  recomputeTracks(G);
  log(G, "UK", "indiaIndependence", {
    displaced,
    eliminated: plan.eliminatedUnitIds.length,
    armiesKept: plan.keepIndianArmyId === null ? 0 : 1,
    armiesEliminated: plan.eliminateIndianArmyIds.length,
    fortRemoved,
  });
  return true;
};

/**
 * 33.2.2 errata (March 2026): "the marker is also flipped to its unstable side
 * if either India or Bengal are occupied by enemy forces during wartime,
 * including the GW."
 *
 * The question is enemy *troops* in the space, so this reads land units, not
 * the 15.3 `occupiedBy` marker: a UK-controlled space suppresses the marker
 * while a battle rages in it, and a stale marker can outlive the troops that
 * set it.  Rebels are not "enemy forces" — Sepoy Mutiny flips the marker on
 * its own, and a Sepoy combined with an enemy in Bengal must not read as two
 * occupied spaces.
 */
const indiaEnemyOccupied = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  return landUnitsIn(G, space).some((unit) =>
    !String(unit.owner).startsWith("REBEL:") &&
    hostileOwner(G, "UK", unit.owner, space),
  );
};

/**
 * Apply the 33.2.2 errata settlement.  Returns true when it changed G.
 *
 * Idempotent and non-stabilising: lifting an occupation leaves the marker
 * unstable (only the prep-phase discard, 10.4, turns it stable again).
 */
export const settleIndiaOccupation = (G: ImperialElegyState): boolean => {
  const uk = G.powers?.UK;
  if (!uk || uk.eliminated === true || uk.indiaIndependent === true) return false;
  if (G.war === null && G.gw?.active !== true) return false;
  const occupied = (["india", "bengal"] as SpaceId[]).filter((space) => indiaEnemyOccupied(G, space));
  if (occupied.length === 0) return false;
  // "if both spaces are occupied India immediately gains independence", even
  // while the marker still reads stable.
  if (occupied.length === 2) return applyIndiaIndependence(G);
  if (uk.indiaStable === false) return false;
  uk.indiaStable = false;
  log(G, undefined, "indiaOccupationUnstable", {space: occupied[0]});
  return true;
};

/**
 * 33.2 Rapid Deployment: grant the UK one free naval movement action for
 * entering `scope` (a limited war or the Great War).  The grant is refreshed
 * for each new limited war and only once per Great War; `spent` is set by the
 * move layer when the action is used or declined.
 */
export const grantRapidDeployment = (G: ImperialElegyState, scope: "limited" | "gw"): boolean => {
  const uk = G.powers.UK;
  if (!uk || uk.eliminated === true) return false;
  // A new limited war always refreshes the grant; the Great War grants it once.
  if (scope === "gw" && uk.rapidDeployment?.scope === "gw") return false;
  uk.rapidDeployment = {scope, turn: G.turn, spent: false};
  return true;
};

export const damageUnit = (G: ImperialElegyState, unitId: string, steps = 1): void => {
  const unit = G.units[unitId];
  if (!unit) return;
  unit.steps -= steps;
  if (unit.steps <= 0) removeUnit(G, unitId);
};

/**
 * 25.6: a National Will EC is attached to (and deploys with) a reserve army in
 * the holder's box.  When a reserve army leaves the box for the map, any EC
 * whose `attachedTo` is that army follows it to the same space, so the printed
 * "deployed with" never strands the corps off the board.
 *
 * `movementEndProblem` already refused a deploy that would overstack the
 * *reserve armies*; the EC is a dependent counter and 5.1.3 attaches it to its
 * host, so it comes along (the printed clause allows more than one EC per
 * army).  Called by both deploy paths and the neutral free deploy.
 */
export const deployAttachedEliteCorps = (
  G: ImperialElegyState,
  power: Power,
  hostIds: readonly string[],
  space: SpaceId,
): string[] => {
  const hosts = new Set(hostIds);
  const moved: string[] = [];
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== power || unit.kind !== "eliteCorps") continue;
    if (unit.attachedTo === null || unit.attachedTo === undefined || !hosts.has(unit.attachedTo)) continue;
    // Only a box EC follows its host; one already on the map (25.6.1's UK
    // army, a 27.5.3 purchase) stays where it stands.
    if (unit.space !== null && unit.space !== undefined) continue;
    // A save written before this rule could hold the EC's id in the box;
    // dropping it here keeps the counter count from reading a phantom entry.
    G.powers[power].reserves = G.powers[power].reserves.filter((id) => id !== unit.id);
    unit.space = space;
    unit.flags = {...(unit.flags ?? {}), deployedThisImpulse: true};
    G.spaces[space].units.push(unit.id);
    moved.push(unit.id);
  }
  return moved;
};

/**
 * The ids in a power's holding box that a deploy reserves action may place.
 *
 * A reserve army is the printed resident, and 25.6's bonus army from a maxed
 * track boost is a reserve army too, so both kinds deploy.  An EC is
 * deliberately excluded: it is a dependent counter
 * (5.1.3) that travels with its host (`deployAttachedEliteCorps`) and must
 * never be a deploy action's own choice.
 */
export const deployableReserveIds = (G: ImperialElegyState, power: Power): string[] =>
  G.powers[power].reserves.filter((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit.owner === power && (unit.kind === "reserveArmy" || unit.kind === "army");
  });

export const addReserve = (G: ImperialElegyState, power: Power, count: number, steps: 1 | 2 = 2): void => {
  const p = G.powers[power];
  for (let i = 0; i < count; i += 1) {
    // 4.2: a reserve army is a physical counter, so a card that grants more
    // than the power still owns cannot place them.  Aux Armes could take France
    // past its nine reserve counters this way.
    if (!hasCounterFor(G, power, "reserveArmy")) {
      log(G, power, "reserveArmyLimited", {});
      break;
    }
    const unit = placeUnit(G, power, "reserveArmy", null, steps);
    p.reserves.push(unit.id);
  }
};

export const spendReserveSteps = (G: ImperialElegyState, power: Power, steps: number): number => {
  const p = G.powers[power];
  let remaining = steps;
  for (const id of [...p.reserves]) {
    const unit = G.units[id];
    if (!unit) {
      p.reserves = p.reserves.filter((x) => x !== id);
      continue;
    }
    const take = Math.min(unit.steps, remaining);
    unit.steps -= take;
    remaining -= take;
    if (unit.steps <= 0) {
      removeUnit(G, id);
      p.reserves = p.reserves.filter((x) => x !== id);
    }
    if (remaining <= 0) break;
  }
  return steps - remaining;
};

const matchesFilter = (G: ImperialElegyState, actor: Power, id: SpaceId, filter: SpaceFilter): boolean => {
  const def = SPACES[id];
  const state = G.spaces[id];
  if (!def || !state) return false;
  if (filter.region && def.region !== filter.region) return false;
  if (filter.submap && def.submap !== filter.submap) return false;
  if (filter.type && def.type !== filter.type) return false;
  if (filter.colonial && effectiveKeyType(G, id) !== "colonial") return false;
  if (filter.homeSpace && def.home !== actor) return false;
  if (filter.homeOf === "self" && def.home !== actor) return false;
  if (filter.homeOf === "other" && (def.home === actor || def.home === null)) return false;
  if (filter.uncontrolled && state.control !== null) return false;
  if (filter.controlledBy === "self" && !controlledBy(G, id, actor)) return false;
  if (filter.controlledBy === "enemy" && (state.control === null || !isPower(state.control) || !atWar(G, actor, state.control))) return false;
  if (filter.controlledBy === "neutral" && (state.control === null || isPower(state.control))) return false;
  if (filter.hasUnit && state.units.length === 0) return false;
  if (filter.hasPort && (!def.ports || def.ports.length === 0)) return false;
  if (filter.inFlashpoint && !def.flashpoints?.includes(filter.inFlashpoint)) return false;
  if (filter.excluding?.includes(id)) return false;
  return true;
};

export const legalSpaces = (G: ImperialElegyState, actor: Power, filter: SpaceFilter = {}): SpaceId[] =>
  Object.keys(SPACES).filter((id) => matchesFilter(G, actor, id, filter));

const promptSpaceOptions = (G: ImperialElegyState, actor: Power, filter: SpaceFilter) =>
  legalSpaces(G, actor, filter).map((id) =>
    option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN")));

export const resolveCard = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  card: CardDef,
  effectsOverride?: Effect[],
): boolean => {
  // Legacy mid-impulse saves may lack the start snapshot. Capture it before
  // any card changes the chit, and retain it across chained mandatory events.
  if (G.phase === "action") G.powers[actor].flags.allianceAtImpulseStart ??= G.powers[actor].alliance;
  G.resolvingCard = card.id;
  // A card may carry several printed plays (its `options`) while only one of
  // them is this play's mode: A65's normal-event half is the rebel flip, not
  // the pre-roll marker half.  `playCard` passes the chosen list explicitly so
  // the OR chooser is not opened for that play.
  if (effectsOverride === undefined && card.options && card.options.length > 0) {
    openDecision(G, ctx, decision(
      "eventChoice",
      actor,
      "Choose an event option",
      card.options.map((o, index) => option(`opt${index}`, o.label, {index}, false, o.labelZh)),
      {cardId: card.id, options: card.options.map((o) => o.effects)},
    ));
    return false;
  }
  return resolveEffects(G, ctx, actor, effectsOverride ?? card.effects, {});
};

/** Run effects in order.  Returns false when a decision interrupts the chain. */
export const resolveEffects = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  effects: Effect[],
  data: EffectContext,
): boolean => {
  for (let i = 0; i < effects.length; i += 1) {
    const effect = effects[i];
    const resume = effects.slice(i + 1);
    const done = performEffect(G, ctx, actor, effect, data, resume);
    if (!done) return false;
  }
  // 23.0/23.1: several inciting events raise the WTT inside a special handler
  // (Powder Keg, Naval Arms Race, Balkan Wars, Bosnian Crisis) instead of the
  // `wtt` effect.  Catch that here, once the handler's own text has been
  // followed, so those printed Crisis Table rows are reachable in live play.
  // A decision opened mid-chain returns false above and never reaches this.
  if (G.wtt >= 5 && !G.gw?.active && G.pending === null) {
    openCrisisDecision(G, ctx, actor, []);
    return false;
  }
  return true;
};

export const resumeEffects = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision, data: EffectContext): void => {
  const resume = (pending.context?.resume as Effect[] | undefined) ?? [];
  const actor = pending.power;
  if (resume.length > 0) {
    resolveEffects(G, ctx, actor, resume, data);
  }
  // A later decision still belongs to this card (including its Crisis Table
  // row). Do not erase the inciting card while an alliance tie is outstanding.
  if (G.pending !== null) return;
  // 23.0/23.1: a special handler that raised the WTT inside a card-choice chain
  // (e.g. Naval Arms Race) must still open the Crisis Table once the chain's
  // printed text has been followed.  `resolveEffects` already does this for
  // chains with a non-empty resume list; this covers the chain-special path.
  if (G.wtt >= 5 && !G.gw?.active && G.pending === null) {
    openCrisisDecision(G, ctx, actor, []);
    return;
  }
  G.resolvingCard = null;
  // 9.1.4: a mandatory event discarded while this chain ran now fires.
  drainMandatoryDiscardQueue(G, ctx);
};

const openTargetSpace = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  effect: Extract<Effect, {type: "targetSpace"}>,
  resume: Effect[],
): boolean => {
  const options = promptSpaceOptions(G, actor, effect.filter);
  if (options.length === 0) {
    log(G, actor, "noLegalTarget", {card: G.resolvingCard});
    return true;
  }
  openDecision(G, ctx, decision(
    "eventTargetSpace",
    actor,
    "Choose a space",
    options,
    {resume, then: effect.then, filter: effect.filter, count: effect.count ?? 1},
  ));
  return false;
};

const openTargetPower = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  effect: Extract<Effect, {type: "targetPower"}>,
  resume: Effect[],
): boolean => {
  const powers = POWERS.filter((p) => p !== actor || effect.filter.side === "self");
  const filtered = powers.filter((p) => {
    if (effect.filter.side === "enemy" && !atWar(G, actor, p)) return false;
    if (effect.filter.side === "ally" && !allied(G, actor, p)) return false;
    if (effect.filter.side === "neutral" && G.powers[p].alliance !== "neutral") return false;
    if (effect.filter.hasCards && G.powers[p].hand.length === 0) return false;
    if (effect.filter.stabilityAtMost !== undefined && G.powers[p].stability > effect.filter.stabilityAtMost) return false;
    return true;
  });
  if (filtered.length === 0) {
    log(G, actor, "noLegalTarget", {card: G.resolvingCard});
    return true;
  }
  openDecision(G, ctx, decision(
    "eventTargetPower",
    actor,
    "Choose a power",
    powerOptions(filtered),
    {resume, then: effect.then},
  ));
  return false;
};

/**
 * Open an explicit "choose a space" decision for a card special.
 *
 * Returning true when there is no legal space keeps the old behaviour of a
 * special with no target: the remaining effects continue immediately.
 */
const openSpecialSpace = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  handler: string,
  spaces: SpaceId[],
  prompt: string,
  resume: Effect[],
  promptZh?: string,
): boolean => {
  if (spaces.length === 0) return true;
  openDecision(G, ctx, decision(
    "eventTargetSpace",
    actor,
    prompt,
    spaces.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))),
    {resume, special: handler},
    undefined,
    promptZh,
  ));
  return false;
};

/**
 * A070 Papal Influence: "gain an alliance with the Papal States (Rome)",
 * removing an opposing diplomacy/ally marker in the space first.  Also used
 * for the card's second mode, which targets another Italian minor power.
 */
/** 4.2.1: "Players can have a maximum of five minor power allies." */
export const MINOR_ALLY_CAP = 5;

/**
 * 4.2.1 on the event paths.  `minorAlliance` (12.8) has always refused a sixth
 * distinct minor ally, but the card handlers wrote `state.ally` directly, so an
 * event — or 22.1.1's Italian petition (and its diplomatic-recognition follow-up)
 * for an already allied minor — could take a player to six, seven, … allies.
 * A minor that is already allied does not count twice, so re-affirming an
 * existing alliance is always allowed.
 */
export const canGainMinorAlly = (G: ImperialElegyState, actor: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // Only a minor power's space is a minor-ally target; a player's space is not.
  if (state.control === actor || (state.control !== null && isPower(state.control))) return false;
  if (state.ally === actor) return true;
  const allied = minorAlliesOf(G, actor).filter((minor) => minor !== state.control);
  return allied.length < MINOR_ALLY_CAP;
};

const allyItalianMinor = (G: ImperialElegyState, actor: Power, space: SpaceId): void => {
  const state = G.spaces[space];
  if (!state) return;
  if (!canGainMinorAlly(G, actor, space)) {
    log(G, actor, "minorAllyCapRefused", {space, cap: MINOR_ALLY_CAP});
    return;
  }
  // An alliance marker replaces whatever diplomacy/ally marker is present.
  state.diplomacy = null;
  state.ally = actor;
  log(G, actor, "minorAlliance", {space});
};

/**
 * The card's Special: "+1 card marker" when the player is allied to the Papal
 * States and at least one other Italian minor power after the event resolves.
 */
const papalInfluenceCardBonus = (G: ImperialElegyState, actor: Power): boolean =>
  G.spaces[PAPAL_STATES_SPACE]?.ally === actor &&
  italianMinorSpaces(G).some((id) => id !== PAPAL_STATES_SPACE && G.spaces[id]?.ally === actor);

/**
 * 12.8: an alliance grows out of the player's own diplomacy marker, and the
 * marker is spent turning into the ally side.
 */
export const gainMinorAlliance = (G: ImperialElegyState, actor: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 4.2.1 applies to every path that creates an alliance, card events included.
  if (!canGainMinorAlly(G, actor, space)) {
    log(G, actor, "minorAllyCapRefused", {space, cap: MINOR_ALLY_CAP});
    return false;
  }
  state.diplomacy = null;
  state.ally = actor;
  log(G, actor, "minorAlliance", {space});
  // 3.3.1 counts allied-minor naval units in Power Projection; refresh the
  // cached track as soon as the alliance is live.
  recomputeTracks(G);
  return true;
};

/**
 * Russo-Turkish Wars: "If possible gain an alliance with a Balkan minor power
 * with which you have a diplomacy marker."
 *
 * The shared 12.8 gate (`minorAllianceProblem`) supplies "if possible": a
 * marker that cannot become an alliance — the minor is allied elsewhere or the
 * five-ally cap is reached — is skipped.  When more than one marker qualifies
 * the card prints no order, so the Russian player picks.
 */
const balkanAllianceCandidates = (G: ImperialElegyState): SpaceId[] =>
  Object.entries(G.spaces)
    .filter(([, state]) =>
      typeof state.control === "string" &&
      (BALKAN_MINORS as readonly string[]).includes(state.control) &&
      state.diplomacy === "RU")
    .map(([space]) => space as SpaceId)
    .filter((space) => minorAllianceProblem(G, "RU", space) === null);

const applyPacification = (G: ImperialElegyState, space: SpaceId, value: number): void => {
  const state = G.spaces[space];
  if (!state) return;
  state.pacification = Math.max(0, (state.pacification ?? 0) + value);
  // A 0-value marker is still a marker: record its presence separately.
  state.pacificationMarker = true;
};

/** One player's resolved alliance step, for logs and tests. */
export interface AllianceResolutionEntry {
  power: Power;
  /** Total MPIT influence that decided the resolution order (8.6). */
  total: number;
  /** The marker results; null when only one marker was in play (automatic shift). */
  rolls: {te: number; ta: number; neutral: number} | null;
  direction: "te" | "ta" | "neutral" | null;
  /** The shift actually applied (null when the marker did not move). */
  shift: AllianceShiftResult | null;
  /** True when the printed shift was refused because the alliance was full. */
  blocked: boolean;
}

// ------------------------------------------------------------------ card choice chains
/**
 * Multi-step card events (the printed "choose a player, who then chooses a
 * space", the card auctions and the placement rounds) are driven as a chain of
 * ordinary pending decisions.  Every decision carries `context.special` naming
 * the chain plus the remaining `queue`, and `resolveCardDecision` dispatches it
 * back into `resolveCardChain`.  Only `eventTargetSpace` / `eventTargetPower` /
 * `eventChoice` are used, so the generic pending-decision panel renders every
 * step without any UI change.
 *
 * Privacy: the deciding seat is `pending.power`, and `playerView` hides every
 * other seat's options, context and prompt arguments, so an auction bid (the
 * card being played face down) never leaks to the other bidders.
 */
const CARD_CHAIN_SPECIALS: ReadonlySet<string> = new Set([
  "secondOpiumWar",
  "rebellionsInChina",
  "berlinConference",
  "urabiRevolt",
  "moroccanCrisis",
  "navalArmsRace",
  "highSeasFleet",
  "empireOfTheSun",
  "balkanWars",
  "gwSubmarines",
  "gwPoliticalPressure",
  "gwExhaustion",
  "economicPanic",
  "worldsFair",
  "polishRevolt",
  "revolution1905",
  "gwMinorPowerEntry",
  "modernization",
  "stabilityOrCard",
]);

const QING_CHINA_SPACES = (): SpaceId[] =>
  Object.values(SPACES).filter((s) => s.minorHome === "Qing China").map((s) => s.id);

/** Qing-controlled China spaces that do not already hold a player marker. */
const qingChoiceSpaces = (G: ImperialElegyState, exclude: SpaceId[] = []): SpaceId[] =>
  QING_CHINA_SPACES().filter((id) => G.spaces[id].control === "Qing China" && !exclude.includes(id));

/** Africa-submap spaces that can take an influence marker (12.5.1). */
const africanInfluenceSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => s.submap === "africa" && G.spaces[s.id].control === null && G.spaces[s.id].influence === null)
    .map((s) => s.id);

/** Africa-submap spaces with no control marker (a control marker may be placed). */
const africanControlSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => s.submap === "africa" && G.spaces[s.id].control === null)
    .map((s) => s.id);

const spaceOptions = (G: ImperialElegyState, spaces: SpaceId[]) =>
  spaces.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN")));

const powerOptions = (powers: readonly Power[]) =>
  powers.map((p) => option(p, POWER_DEFS[p].name, undefined, false, POWER_DEFS[p].nameZh));

/**
 * 12.7 — one marker of the Major Power Influence Track.
 *
 * A marker is a (column, track) pair: the column is the power whose track is
 * being advanced and the track is Triple Entente / Triple Alliance / neutral.
 * The printed action lets a player influence *any* power's column in *any*
 * direction, so the options are the cross product rather than one prompt per
 * track with the actor's own column implied.  Option ids are `POWER:track`,
 * which is what `resolveCardDecision`'s `mpitAllocation` branch reads back.
 */
const mpitAllocationOptions = () => {
  const tracks: {id: "te" | "ta" | "neutral"; en: string; zh: string}[] = [
    {id: "te", en: "Triple Entente", zh: "协约国"},
    {id: "ta", en: "Triple Alliance", zh: "同盟国"},
    {id: "neutral", en: "Neutral", zh: "中立"},
  ];
  return POWERS.flatMap((p) => tracks.map((track) => option(
    `${p}:${track.id}`,
    `${POWER_DEFS[p].name} · ${track.en}`,
    {power: p, track: track.id},
    false,
    `${POWER_DEFS[p].nameZh} · ${track.zh}`,
  )));
};

const chainQueue = (G: ImperialElegyState, powers: readonly Power[]): Power[] =>
  powers.filter((p) => !G.powers[p].eliminated);

/** Close a completed chain and continue the card's remaining effects. */
/** 9.1.4: mandatory events discarded this way still trigger, in seat order. */
const MANDATORY_DISCARD_QUEUE = "mandatoryDiscardQueue";

const readMandatoryDiscardQueue = (G: ImperialElegyState): {power: Power; card: CardId}[] => {
  const raw = G.flags[MANDATORY_DISCARD_QUEUE];
  if (typeof raw !== "string" || raw.length === 0) return [];
  return raw.split(",").map((entry) => {
    const index = entry.indexOf(":");
    return {power: entry.slice(0, index) as Power, card: entry.slice(index + 1) as CardId};
  }).filter((entry) => entry.power.length > 0 && entry.card.length > 0);
};

const writeMandatoryDiscardQueue = (G: ImperialElegyState, queue: {power: Power; card: CardId}[]): void => {
  if (queue.length === 0) delete G.flags[MANDATORY_DISCARD_QUEUE];
  else G.flags[MANDATORY_DISCARD_QUEUE] = queue.map((entry) => `${entry.power}:${entry.card}`).join(",");
};

/** 9.1.4: a discarded mandatory event is resolved by the player that discarded it. */
export const queueMandatoryDiscardTrigger = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): void => {
  const card = cardById(cardId);
  if (card.type !== "mandatory" && card.type !== "mandatoryResponse") return;
  writeMandatoryDiscardQueue(G, [...readMandatoryDiscardQueue(G), {power, card: cardId}]);
};

/**
 * Resolve queued mandatory-discard triggers in 4.3 seat order.  Called when a
 * chain finishes and no decision/battle is open; a triggered event that opens a
 * decision leaves the rest queued, and its own resume drains them later.
 */
export const drainMandatoryDiscardQueue = (G: ImperialElegyState, ctx: Ctx): void => {
  for (;;) {
    if (G.pending !== null || G.battle !== null) return;
    const queue = readMandatoryDiscardQueue(G);
    if (queue.length === 0) {
      G.resolvingCard = null;
      return;
    }
    queue.sort((a, b) => POWERS.indexOf(a.power) - POWERS.indexOf(b.power));
    const [next, ...rest] = queue;
    writeMandatoryDiscardQueue(G, rest);
    G.resolvingCard = next.card;
    const done = resolveCard(G, ctx, next.power, cardById(next.card));
    if (!done) return;
  }
};

/** 9.1.4: discard a random hand card, queueing a mandatory event's trigger. */
export const discardRandomHandCardTriggering = (
  G: ImperialElegyState,
  power: Power,
  reason: string,
  ctx: Ctx,
): CardId | null => {
  const hand = G.powers[power].hand;
  if (hand.length === 0) return null;
  const cardId = hand[randomIndex(ctx, hand.length)];
  discardCard(G, power, cardId, reason);
  queueMandatoryDiscardTrigger(G, power, cardId);
  return cardId;
};

const finishCardChain = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision): void => {
  closeDecision(G, ctx);
  resumeEffects(G, ctx, pending, {});
};

/**
 * 33.2.2: after independence "India cannot be controlled by any player for the
 * rest of the game".  Every event/treaty marker write funnels through here so a
 * legacy or card path cannot quietly re-control India; the write is skipped and
 * the rejection is logged.  Bengal is a separate space (33.2.2 "Important").
 */
const rejectIndependentIndiaMarker = (
  G: ImperialElegyState,
  actor: Power | undefined,
  space: SpaceId | undefined,
  marker: "control" | "influence" | "diplomacy" | "ally",
): boolean => {
  if (!space || !isIndependentIndia(G, space)) return false;
  log(G, actor, "indiaMarkerRejected", {space, marker});
  return true;
};

/** A79 Loose Grip names these three Ottoman spaces; it takes all it can. */
export const LOOSE_GRIP_CARD = "IE-A079" as const;
export const LOOSE_GRIP_SPACES: readonly SpaceId[] = ["tripoli", "benghazi", "tunisia"];

/**
 * A79: "Remove from the game if Tunisia and Libya are no longer Ottoman
 * controlled."  Libya is the two printed spaces (Tripoli and Benghazi), so the
 * condition holds once none of the three is Ottoman controlled.
 */
export const looseGripRemovalDue = (G: ImperialElegyState): boolean =>
  LOOSE_GRIP_SPACES.every((id) => G.spaces[id]?.control !== "OT");

/**
 * A79: move the card to the removed pile when its printed condition holds.
 * `reason` is public provenance only (a live control change, the event, or a
 * CP play); the card id is public because the removal is a deck event.
 */
export const removeLooseGripIfDue = (
  G: ImperialElegyState,
  reason: "control" | "cp" | "event",
): boolean => {
  if (!looseGripRemovalDue(G)) return false;
  // The check runs at every live control change; only the first removal logs.
  if (G.removed.includes(LOOSE_GRIP_CARD)) return false;
  removeCard(G, LOOSE_GRIP_CARD);
  log(G, undefined, "looseGripRemoved", {reason});
  return true;
};

/** Give a power a control marker, clearing the minor markers it replaces. */
export const placeControlMarker = (G: ImperialElegyState, space: SpaceId, control: PowerOrMinor): void => {
  const state = G.spaces[space];
  if (!state) return;
  if (rejectIndependentIndiaMarker(G, isPower(control) ? control : undefined, space, "control")) return;
  setSpaceControl(G, space, control, {clearInfluence: true, clearDiplomacy: true});
  // A79: a live control change on Tunisia/Libya can trigger the card's printed
  // removal from the game (this path covers every event/treaty marker write).
  if (LOOSE_GRIP_SPACES.includes(space)) removeLooseGripIfDue(G, "control");
};

/**
 * Displace every unit in `space` that does not belong to `keep` (or to a minor
 * power allied with `keep`) to a friendly space, eliminating units with nowhere
 * to go ("Displace units" on the Balkan cards).
 */
const displaceUnits = (G: ImperialElegyState, space: SpaceId, keep: PowerOrMinor): SpaceId[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const moved: SpaceId[] = [];
  for (const id of [...state.units]) {
    const unit = G.units[id];
    if (!unit) continue;
    if (unit.owner === keep) continue;
    if (!isPower(unit.owner) && state.ally === keep) continue;
    // 5.7: the general helper picks the closest friendly LoC space instead of
    // the old first-in-SPACES haven, and handles minor-owned units too.
    const result = displaceUnitToFriendlyLoc(G, id);
    if (result?.to) moved.push(result.to);
  }
  return moved;
};

// ------------------------------------------------------------------ auctions
/** Cards a player may play face down in an auction ("not a mandatory event"). */
const auctionCards = (G: ImperialElegyState, power: Power): CardId[] =>
  G.powers[power].hand.filter((id) => {
    const card = cardById(id);
    return card.kind !== "home" && card.type !== "mandatory" && card.type !== "mandatoryResponse";
  });

const auctionOptions = (G: ImperialElegyState, power: Power) => [
  ...auctionCards(G, power).map((id) => option(`card:${id}`, cardById(id).title, {card: id}, true, cardById(id).titleZh)),
  option("pass", "Play no card"),
];

const AUCTION_BID_FLAG = "auctionBid";
const AUCTION_CARD_FLAG = "auctionCard";

/** Play an auction card face down: it leaves the hand and its printed CP is bid. */
const playAuctionCard = (G: ImperialElegyState, power: Power, cardId: CardId): number => {
  const card = cardById(cardId);
  G.powers[power].hand = G.powers[power].hand.filter((id) => id !== cardId);
  if (removesAfterPlay(G, cardId)) G.removed.push(cardId);
  else G.discard.push(cardId);
  // Remember the face-down card privately; the public reveal happens once the
  // whole auction resolves (`auctionCardsRevealed`).
  G.powers[power].flags[AUCTION_CARD_FLAG] = cardId;
  return card.cp;
};

const auctionBid = (G: ImperialElegyState, power: Power): number =>
  Number(G.powers[power].flags[AUCTION_BID_FLAG] ?? 0);

/** The face-down card a power played in the current auction, if any. */
const auctionCard = (G: ImperialElegyState, power: Power): CardId | null => {
  const card = G.powers[power].flags[AUCTION_CARD_FLAG];
  return typeof card === "string" && card !== "" ? card : null;
};

/** Public reveal of the auction's played cards, after every bid is in. */
const revealAuctionCards = (G: ImperialElegyState, auction: "urabi" | "morocco", powers: readonly Power[]): void => {
  const cards = [...new Set(powers)]
    .map((power) => auctionCard(G, power))
    .filter((card): card is CardId => card !== null);
  if (cards.length > 0) log(G, undefined, "auctionCardsRevealed", {auction, cards: cards.join(",")});
};

const clearAuctionBids = (G: ImperialElegyState, powers: readonly Power[]): void => {
  for (const power of powers) {
    delete G.powers[power].flags[AUCTION_BID_FLAG];
    delete G.powers[power].flags[AUCTION_CARD_FLAG];
  }
};

/**
 * Highest d6 + bonus wins; ties are rerolled among the tied leaders.  The
 * printed auctions are resolved with the server-authoritative dice, so the
 * result is deterministic for a given seed.
 */
const auctionWinner = (
  G: ImperialElegyState,
  ctx: Ctx,
  contenders: {power: Power; bonus: number}[],
): {winner: Power; totals: Partial<Record<Power, number>>} => {
  let remaining: {power: Power; bonus: number}[] = [...contenders];
  let totals: Partial<Record<Power, number>> = {};
  for (let attempt = 0; attempt < 30 && remaining.length > 0; attempt += 1) {
    const scored = remaining.map((entry) => ({power: entry.power, bonus: entry.bonus, total: entry.bonus + die(ctx, 6)}));
    totals = {};
    for (const entry of scored) totals[entry.power] = entry.total;
    const best = Math.max(...scored.map((entry) => entry.total));
    const leaders = scored.filter((entry) => entry.total === best);
    if (leaders.length === 1) return {winner: leaders[0].power, totals};
    remaining = leaders;
  }
  return {winner: remaining[0]?.power ?? contenders[0].power, totals};
};

/**
 * Rule 8.6: alliance resolutions run from the highest total influence down,
 * with ties broken by turn order (the fixed GE, UK, FR, AU, RU, OT seat order).
 * Powers with no influence at all have nothing to resolve and are skipped.
 */
export const allianceResolutionOrder = (G: ImperialElegyState): Power[] =>
  POWERS.map((power, index) => ({power, index, total: G.powers[power].mpit.te + G.powers[power].mpit.ta + G.powers[power].mpit.neutral}))
    .filter((entry) => entry.total > 0)
    .sort((a, b) => b.total - a.total || a.index - b.index)
    .map((entry) => entry.power);

/**
 * Rule 8.6's tie-break is "the player chooses how they shift".  The
 * deterministic default prefers the direction of the power's current box (a
 * player moving toward the alliance they are already in), then TE, TA, neutral
 * in printed track order.  The live 20.9 step asks the player instead; this
 * default is used by the action-phase alliance events and as the pending
 * decision's decline fallback, so no game can stall on a tie.
 */
const tieBreakDirection = (
  G: ImperialElegyState,
  power: Power,
  tied: readonly AllianceDirection[],
): AllianceDirection => {
  const current = sideOfAllianceBox(G.powers[power].alliance) ?? "neutral";
  if (tied.includes(current)) return current;
  return tied[0];
};

export type AllianceDirection = "te" | "ta" | "neutral";

/** One power's 8.6 roll, before the shift is applied. */
export interface AllianceResolutionRoll {
  power: Power;
  /** MPIT influence at the moment the power resolved. */
  influence: {te: number; ta: number; neutral: number};
  /** The total that fixed the resolution order. */
  total: number;
  /** The marker results; null when only one marker was in play (automatic shift). */
  rolls: {te: number; ta: number; neutral: number} | null;
  /** Directions by result, highest first (printed TE/TA/neutral order on ties). */
  ranked: {side: AllianceDirection; result: number}[];
  /**
   * Directions tied for the highest result.  More than one is the printed
   * "in the case of a tie the player chooses how they shift" (8.6).
   */
  tied: AllianceDirection[];
  /** The direction a non-interactive caller takes (8.6's deterministic default). */
  direction: AllianceDirection;
}

/**
 * Rule 8.6, first half: total a power's influence and roll the markers.
 *
 *  - one influence type ≥ 1: the chit shifts one box in that direction
 *    automatically, no die roll;
 *  - two or three types ≥ 1: one die is rolled for each present marker and the
 *    influence is added as a DRM; the highest result wins, and a differential
 *    of 10 or more shifts two boxes (8.6.1);
 *  - a tie among the top results is the deciding player's choice.
 *
 * The rolls are performed here (and only here) so an interactive caller can
 * suspend the step without re-rolling when play resumes.
 */
export const rollAllianceResolution = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
): AllianceResolutionRoll => {
  const p = G.powers[power];
  const influence = {te: p.mpit.te, ta: p.mpit.ta, neutral: p.mpit.neutral};
  const present = (["te", "ta", "neutral"] as const).filter((side) => influence[side] >= 1);
  if (present.length === 1) {
    const side = present[0];
    return {
      power,
      influence,
      total: influence.te + influence.ta + influence.neutral,
      rolls: null,
      ranked: [{side, result: influence[side]}],
      tied: [],
      direction: side,
    };
  }
  const rolls = {
    te: present.includes("te") ? die(ctx, 6) + influence.te : 0,
    ta: present.includes("ta") ? die(ctx, 6) + influence.ta : 0,
    neutral: present.includes("neutral") ? die(ctx, 6) + influence.neutral : 0,
  };
  const ranked = present
    .map((side) => ({side, result: rolls[side]}))
    .sort((a, b) => b.result - a.result || ["te", "ta", "neutral"].indexOf(a.side) - ["te", "ta", "neutral"].indexOf(b.side));
  const top = ranked[0];
  const tied = ranked.filter((entry) => entry.result === top.result).map((entry) => entry.side);
  return {
    power,
    influence,
    total: influence.te + influence.ta + influence.neutral,
    rolls,
    ranked,
    tied,
    direction: tied.length > 1 ? tieBreakDirection(G, power, tied) : top.side,
  };
};

/**
 * Rule 8.6.1: a differential of 10+ between the highest and second-highest
 * results shifts the chit twice "if possible".  A second-highest result is
 * always a remaining marker; on a tie the differential is 0.
 */
export const allianceStepsFor = (roll: AllianceResolutionRoll, direction: AllianceDirection): number => {
  const top = roll.ranked[0];
  const second = roll.ranked.find((entry) => entry.side !== direction);
  return top !== undefined && second !== undefined && top.result - second.result >= 10 ? 2 : 1;
};

/**
 * Rule 8.6, second half: shift the chit, then reset the MPIT except for the
 * marker matching the new Alliance Track box, which is set to 1 (8.5).
 */
export const applyAllianceResolution = (
  G: ImperialElegyState,
  roll: AllianceResolutionRoll,
  direction: AllianceDirection,
  preventNeutral?: Power,
): AllianceResolutionEntry => {
  const power = roll.power;
  const p = G.powers[power];
  const steps = allianceStepsFor(roll, direction);
  const shift = shiftAlliance(G, power, direction, steps, {preventNeutral: preventNeutral === power});
  p.mpit = {te: 0, ta: 0, neutral: 0};
  const position = sideOfAllianceBox(p.alliance);
  if (position === "te") p.mpit.te = 1;
  else if (position === "ta") p.mpit.ta = 1;
  else p.mpit.neutral = 1;
  log(G, power, "allianceResolution", {
    te: roll.rolls?.te ?? roll.influence.te,
    ta: roll.rolls?.ta ?? roll.influence.ta,
    neutral: roll.rolls?.neutral ?? roll.influence.neutral,
    steps: shift.steps,
    blocked: shift.blocked,
    to: p.alliance,
  });
  return {
    power,
    total: roll.total,
    rolls: roll.rolls,
    direction,
    shift,
    blocked: shift.blocked,
  };
};

/**
 * Rule 8.6 — conduct the Alliance Resolution Step.
 *
 * Each player totals their MPIT influence (TE + TA + neutral).  Resolutions run
 * from the highest total down (ties by turn order, 8.6) because the order
 * decides who can still enter an alliance at the three-player cap (8.4).
 * A tied highest roll is resolved with the deterministic default; the live
 * 20.9 end-phase step asks the player instead (`rollAllianceResolution` /
 * `applyAllianceResolution`).
 *
 * Afterwards the MPIT is reset, except the marker matching the new Alliance
 * Track box, which is set to 1 (8.5).
 */
export const resolveAllianceStep = (G: ImperialElegyState, ctx: Ctx): AllianceResolutionEntry[] => {
  const resolved: AllianceResolutionEntry[] = [];
  for (const power of allianceResolutionOrder(G)) {
    const roll = rollAllianceResolution(G, ctx, power);
    resolved.push(applyAllianceResolution(G, roll, roll.direction));
  }
  return resolved;
};

/**
 * Rule 8.6 — the live action-phase Alliance Resolution Step of the Alliance
 * System / Shifting Alliances events.
 *
 * The printed tie ("in the case of a tie the player chooses how they shift")
 * suspends the card exactly like the live 20.9 step: the already-rolled dice
 * and the resolution cursor are kept in the pending decision's context, and
 * the same `allianceTie` pending kind is used for both callers.  Returns false
 * when the card chain suspended on a tie, true when every resolution ran.
 */
export const continueAllianceResolutionEvent = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  order: readonly Power[],
  index: number,
  resume: Effect[],
  resumeOnComplete: boolean,
  preventNeutral?: Power,
): boolean => {
  for (let i = Math.max(0, index); i < order.length; i += 1) {
    const power = order[i];
    const roll = rollAllianceResolution(G, ctx, power);
    if (roll.tied.length > 1) {
      openDecision(G, ctx, decision(
        "allianceTie",
        power,
        `${POWER_DEFS[power].name}: the alliance resolution roll is tied — choose the shift`,
        roll.tied.map((side) => option(
          side,
          side === "te" ? "Triple Entente" : side === "ta" ? "Triple Alliance" : "Neutral",
          undefined,
          false,
          side === "te" ? "协约国" : side === "ta" ? "同盟国" : "中立",
        )),
        {special: "allianceResolution", actor, preventNeutral, order: [...order], index: i, roll, resume},
        undefined,
        `${POWER_DEFS[power].nameZh}：同盟结算掷骰平局——选择偏移方向`,
      ));
      return false;
    }
    applyAllianceResolution(G, roll, roll.direction, preventNeutral);
  }
  // Rule 8.6: "all players and a unified Italy determine if they shift".  Italy
  // is not a player power, so its own typed MPIT column resolves after the
  // players (it is exempt from the 8.4 cap, so its position cannot change any
  // player's shift) with the printed Italian tie reroll rather than a decision.
  resolveItalyAllianceStep(G, ctx);
  G.flags.allianceResolutionRequested = true;
  // When the effect chain continues synchronously the outer `resolveEffects`
  // loop runs `resume`; only the suspended-and-resumed path owns it here.
  if (resumeOnComplete && resume.length > 0) resolveEffects(G, ctx, actor, resume, {});
  return true;
};

/** Rule 8.6: start the live action-phase resolution for a card event. */
export const beginAllianceResolutionEvent = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  resume: Effect[],
  preventNeutral?: Power,
): boolean => continueAllianceResolutionEvent(G, ctx, actor, allianceResolutionOrder(G), 0, resume, false, preventNeutral);

/**
 * Rules 8.5/8.6: resolve a unified Italy's own MPIT column.
 *
 * "During this step all players and a unified Italy determine if they shift on
 * the alliance track."  Italy rolls like a player power (one marker shifts
 * automatically; two or three roll one die per marker with influence as a DRM) but
 * rerolls a tie instead of opening a decision.  The 20.9 end phase and the
 * action-phase Alliance System / Shifting Alliances events share this one
 * resolver so their printed behaviour cannot drift apart.
 *
 * Returns the applied shift, or null when Italy is not unified / has no
 * influence (both are legal no-ops).
 */
export const resolveItalyAllianceStep = (
  G: ImperialElegyState,
  ctx: Ctx,
): ItalyAllianceShift | null => {
  if (G.persistent.italyUnified !== true) return null;
  const roll = rollItalyAllianceResolution(G, () => die(ctx, 6));
  if (roll === null) return null;
  const shift = applyItalyAllianceResolution(G, roll);
  log(G, undefined, "italyAllianceResolution", {
    major: "IT",
    te: roll.rolls?.te ?? roll.influence.te,
    ta: roll.rolls?.ta ?? roll.influence.ta,
    neutral: roll.rolls?.neutral ?? roll.influence.neutral,
    direction: roll.direction,
    steps: shift.steps,
    blocked: shift.blocked,
    from: shift.from,
    to: shift.to,
  });
  return shift;
};

/**
 * Rule 8.6 — finish a suspended action-phase resolution when its tie is
 * answered (or declined to the deterministic default).
 */
export const resolveAllianceResolutionTie = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): boolean => {
  const context = pending.context ?? {};
  const roll = context.roll as AllianceResolutionRoll | undefined;
  const order = context.order;
  const index = Number(context.index);
  if (roll === undefined || !Array.isArray(order) || !Number.isFinite(index)) return false;
  if (!roll.tied.includes(optionId as AllianceDirection)) return false;
  const preventNeutral = context.preventNeutral as Power | undefined;
  applyAllianceResolution(G, roll, optionId as AllianceDirection, preventNeutral);
  const resume = (context.resume as Effect[] | undefined) ?? [];
  // The continuation may suspend again on a later power's tie; either way the
  // answered tie was handled.
  const actor = isPower(context.actor) ? context.actor : G.activePower;
  continueAllianceResolutionEvent(G, ctx, actor, order as Power[], index + 1, resume, true, preventNeutral);
  return true;
};

/**
 * A032 American Civil War — "At the start of the end phase roll a die; on a
 * result of 6 or more the CSA becomes an independent country.  The UK and
 * France may add positive DRMs by placing diplomacy markers in and moving naval
 * units to The South space (+1 each, maximum one diplomacy marker and one
 * squadron each).  If the CSA gains independence the power with the most
 * counters in The South gains a permanent alliance with the CSA and +1 colonial
 * key.  All powers that supported the CSA gain a -1 card marker."
 *
 * Called once at the start of each end phase while the ACW is in effect.
 * Returns the roll so callers can log it.
 */
export const resolveAmericanCivilWarEndPhase = (
  G: ImperialElegyState,
  ctx: Ctx,
): {roll: number; drm: number; independent: boolean} | null => {
  if (G.persistent.acw !== true || G.persistent.csaIndependent === true) return null;
  const south = G.spaces["the-south"];
  if (!south) return null;
  const supporters: Power[] = [];
  let drm = 0;
  for (const power of ["UK", "FR"] as Power[]) {
    if (G.powers[power].eliminated) continue;
    let support = 0;
    // "+1 each" for a diplomacy marker in The South, capped at one marker.
    if (south.diplomacy === power) support += 1;
    // "+1 … maximum one … squadron each".
    const squadrons = Object.values(G.units).filter(
      (u) => u.owner === power && u.kind === "squadron" && u.space === "the-south",
    );
    if (squadrons.length > 0) support += 1;
    if (support > 0) {
      drm += support;
      supporters.push(power);
    }
  }
  const raw = die(ctx, 6);
  const total = raw + drm;
  const independent = total >= 6;
  log(G, undefined, "acwRoll", {roll: raw, drm, total, independent});
  if (!independent) return {roll: raw, drm, independent: false};
  G.persistent.csaIndependent = true;
  // "the power with the most counters in The South gains a permanent alliance
  // with the CSA and +1 colonial key."
  const counts = new Map<Power, number>();
  for (const unit of Object.values(G.units)) {
    if (unit.space !== "the-south") continue;
    if (!isPower(unit.owner)) continue;
    counts.set(unit.owner, (counts.get(unit.owner) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // A tie leaves nobody the printed "the power with the most" winner.
  const winner = ranked.length > 0 && (ranked.length === 1 || ranked[0][1] > ranked[1][1])
    ? ranked[0][0]
    : null;
  if (winner !== null) {
    G.spaces["the-south"].ally = winner;
    G.powers[winner].colonialKeys += 1;
    log(G, winner, "csaAlly", {space: "the-south"});
  }
  // "All powers that supported the CSA gain a -1 card marker."
  for (const power of supporters) G.powers[power].cardMarkers -= 1;
  return {roll: raw, drm, independent: true};
};

/**
 * A051 Polish Revolt: "Place a Polish army and a 0 War of Independence marker
 * in two spaces that player controls (or one if only one)."  One call places
 * one army in one chosen space; a rebellion record that has already lost its
 * rebels is reset instead of being orphaned by the new marker.
 */
const placePolishRevoltRebels = (G: ImperialElegyState, victim: Power, space: SpaceId): void => {
  const state = G.spaces[space];
  if (!state.rebellion || state.rebellion.rebels.every((id) => G.units[id]?.space !== space)) {
    state.rebellion = {minor: "Poland", step: 0, rebels: []};
  }
  const rebel = placeNonPlayerCounter(G, "REBEL:Poland", "rebelArmy", space, 2);
  if (rebel && !state.rebellion!.rebels.includes(rebel.id)) state.rebellion!.rebels.push(rebel.id);
  log(G, victim, "polishRevoltRebels", {spaces: space});
};

/**
 * A073 Economic Panic — "All players must either discard a random card or lose
 * one stability.  If a player chooses to discard a card but cannot do so they
 * receive a -1 card marker."
 *
 * Every uneliminated power is asked in print order, so the choice is genuinely
 * the player's rather than the engine always discarding.  A power with an
 * empty hand is asked too: the printed "chooses to discard a card but cannot
 * do so" branch converts its discard into the -1 card marker.
 */
const panicQueue = (G: ImperialElegyState): Power[] =>
  POWERS.filter((p) => !G.powers[p].eliminated);

const openEconomicPanicStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  owner: Power,
  queue: Power[],
  pending: Power[] = [],
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest[0];
    if (G.powers[power].eliminated) {
      rest.shift();
      continue;
    }
    openDecision(G, ctx, decision(
      "eventChoice",
      power,
      "Economic Panic: discard a random card or lose one stability",
      [
        option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
        option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
      ],
      {resume, special: "economicPanic", stage: "player", queue: rest.slice(1), answered: pending, owner, required: true},
    ));
    return true;
  }
  // Every power answered: log the outcome and continue the card.
  log(G, owner, "economicPanicResolved", {powers: pending.join(",")});
  return false;
};

/**
 * 12.13.1 — Ottoman Industrialization.
 *
 * "The OT player does not industrialize like the other players; they can only
 * industrialize through the play of their Modernization home card.  When this
 * card is played, each player can offer the OT player a card.  To do so they
 * tell the OT player the CP value of the card they will give them (and they
 * cannot lie).  The OT player accepts one of these cards and places an
 * industrialization chit on it, the gifting player then draws a card.  If a
 * player gives OT a mandatory event, the OT player conducts the event.  If no
 * player gives OT a card they may use their home card for 3 CP worth of
 * actions instead."
 *
 * The offers are public (the printer's "they cannot lie" means the CP value is
 * announced), so every power with a givable card is asked in seat order.  The
 * giver's reward is the replacement draw; the card itself becomes OT's
 * industrialization card.  Because the rule says "the OT player accepts one",
 * a round with at least one offer has no "take the 3 CP instead" answer: the 3
 * CP are the fallback for a round in which *nobody* gave OT a card.
 *
 * A gifted mandatory event is then conducted by the Ottoman seat, but its CP
 * are not granted — the card is busy industrializing, not being played for CP
 * (12.13's "played into industrialization still trigger" clause).
 */
const openModernizationStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  owner: Power,
  queue: Power[],
  offers: {power: Power; card: CardId}[] = [],
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest[0];
    const offerable = G.powers[power].hand.filter((id) => {
      const def = cardById(id);
      // A home card is the power's own reserved card, never a gift.  Everything
      // else can be offered, mandatory events included: 12.13.1 prints exactly
      // what happens when one is given ("the OT player conducts the event").
      return def.kind !== "home";
    });
    if (G.powers[power].eliminated || power === owner || offerable.length === 0) {
      rest.shift();
      continue;
    }
    openDecision(G, ctx, decision(
      "eventChoice",
      power,
      "Modernization: offer the Ottomans a card?",
      [
        option("pass", "Offer nothing", undefined, false, "不提供牌"),
        ...offerable.map((id) => option(
          `offer:${id}`,
          `Offer ${cardById(id).title} (${cardById(id).cp} CP)`,
          {card: id},
          false,
          `提供 ${cardById(id).titleZh}（${cardById(id).cp} CP）`,
        )),
      ],
      {resume, special: "modernization", stage: "offer", queue: rest.slice(1), offers, owner, required: true},
      undefined,
      "现代化：向奥斯曼提供 1 张牌？",
    ));
    return true;
  }
  // Every power has answered.  With no offer the home card is its printed 3 CP;
  // otherwise the Ottoman player must accept one of the offered cards.
  if (offers.length === 0) {
    G.cpRemaining += 3;
    log(G, owner, "modernizationNoOffer", {cp: 3});
    return false;
  }
  openDecision(G, ctx, decision(
    "eventChoice",
    owner,
    "Modernization: accept one offered card",
    offers.map((entry) => {
      const def = cardById(entry.card);
      return option(
        `accept:${entry.card}`,
        `Accept ${def.title} from ${POWER_DEFS[entry.power].name} (${def.cp} CP)`,
        {card: entry.card, power: entry.power},
        false,
        `接受 ${POWER_DEFS[entry.power].nameZh} 的 ${def.titleZh}（${def.cp} CP）`,
      );
    }),
    {resume, special: "modernization", stage: "accept", offers, owner, required: true},
    undefined,
    "现代化：接受 1 张被提供的牌",
  ));
  return true;
};

/**
 * A107 World's Fair — "each player (including you) may discard a card of their
 * choice … If at least 3 players discard … decrease the WTT by 1.  If 5 or
 * more … by 2.  These decreases are not cumulative."
 *
 * Each power chooses whether to discard at all, so the count is the number of
 * players who actually discarded.
 */
const openWorldsFairStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  owner: Power,
  queue: Power[],
  discarded: Power[] = [],
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest[0];
    const discardable = G.powers[power].hand.filter((id) => cardById(id).type !== "mandatory");
    if (G.powers[power].eliminated || discardable.length === 0) {
      rest.shift();
      continue;
    }
    openDecision(G, ctx, decision(
      "eventChoice",
      power,
      "World's Fair: discard a card?",
      [
        option("pass", "Keep every card", undefined, false, "保留所有牌"),
        ...discardable.map((id) => option(
          `discard:${id}`,
          `Discard ${cardById(id).title}`,
          {card: id},
          false,
          `弃置 ${cardById(id).titleZh}`,
        )),
      ],
      {resume, special: "worldsFair", stage: "player", queue: rest.slice(1), answered: discarded, owner, required: true},
    ));
    return true;
  }
  if (discarded.length >= 5) changeWtt(G, -2, ctx);
  else if (discarded.length >= 3) changeWtt(G, -1, ctx);
  log(G, owner, "worldsFairResolved", {discarded: discarded.length});
  return false;
};

/**
 * A039 Uprising in Ireland — the printed event body, shared by the immediate
 * path (UK is the actor, or holds no 3/4 CP card) and the UK cancel window.
 *
 * "Place an Irish army and a 0 WoI marker in Ireland.  The player that controls
 * Ireland decreases their stability by 1 and gains a -1 card marker."
 */
const resolveUprisingInIreland = (G: ImperialElegyState, ctx: Ctx, actor: Power): boolean => {
  G.spaces.ireland.rebellion = {minor: "Ireland", step: 0, rebels: []};
  const rebel = placeNonPlayerCounter(G, "REBEL:Ireland", "rebelArmy", "ireland", 2);
  if (rebel) G.spaces.ireland.rebellion.rebels.push(rebel.id);
  const controller = G.spaces.ireland.control;
  if (isPower(controller)) {
    changeStability(G, controller, -1, ctx);
    G.powers[controller].cardMarkers -= 1;
  }
  return true;
};

// ------------------------------------------------------------------ chain steps
/**
 * Open the next decision of a chain.  Returns true when a decision was opened
 * and false when the chain has nothing left to ask (the caller then finishes
 * the chain, or - from `doSpecial` - simply continues the effect list).
 */
const openSecondOpiumWarStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  queue: Power[],
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest.shift()!;
    if (G.powers[power].eliminated) continue;
    const spaces = qingChoiceSpaces(G);
    if (spaces.length === 0) {
      log(G, power, "noLegalTarget", {card: G.resolvingCard});
      continue;
    }
    openDecision(G, ctx, decision(
      "eventTargetSpace",
      power,
      `Second Opium War: ${POWER_DEFS[power].name} places a control marker in Qing China`,
      spaceOptions(G, spaces),
      {resume, special: "secondOpiumWar", queue: rest, owner: power, required: true},
      undefined,
      `第二次鸦片战争：${POWER_DEFS[power].nameZh} 在清帝国放置 1 个控制标记`,
    ));
    return true;
  }
  return false;
};

const openRebellionsInChinaPlacement = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  power: Power,
  owner: Power,
  stage: "place" | "secondPlace",
): boolean => {
  if (G.powers[power].eliminated) return false;
  const spaces = qingChoiceSpaces(G);
  if (spaces.length === 0) {
    log(G, power, "noLegalTarget", {card: G.resolvingCard});
    return false;
  }
  openDecision(G, ctx, decision(
    "eventTargetSpace",
    power,
    stage === "place"
      ? "Rebellions in China: place your control marker in Qing China"
      : "Rebellions in China: place a control marker in Qing China",
    spaceOptions(G, spaces),
    {resume, special: "rebellionsInChina", stage, owner, required: true},
    undefined,
    stage === "place"
      ? "中国叛乱：在清帝国放置你的控制标记"
      : "中国叛乱：在清帝国放置 1 个控制标记",
  ));
  return true;
};

/**
 * A074 The Berlin Conference (March 2026 errata): "First, the active player
 * places one influence marker on the Africa submap.  Then proceeding in the
 * following order, the UK, FR, GE and a unified Italy (IT), players place one
 * influence marker on the Africa submap until all uncontrolled spaces on the
 * submap contain a player marker."  Every round rebuilds this seat order.
 */
const berlinConferenceOrder = (G: ImperialElegyState, actor: Power): {seat: Power; label: string}[] => {
  const order: {seat: Power; label: string}[] = [{seat: actor, label: POWER_DEFS[actor].name}];
  for (const p of ["UK", "FR", "GE"] as Power[]) {
    if (p !== actor) order.push({seat: p, label: POWER_DEFS[p].name});
  }
  if (G.persistent.italyUnified === true) {
    // "A player allied with Italy places Italy's markers; if Italy has no
    // ally the active player places them."  Italy is not a player power, so
    // its marker is represented by its controlling ally's influence marker.
    const ally = POWERS.find(
      (p) => p !== actor && Object.values(SPACES).some(
        (s) => G.spaces[s.id].control === "Italy" && G.spaces[s.id].ally === p,
      ),
    );
    order.push({seat: ally ?? actor, label: "Italy"});
  }
  return order;
};

const openBerlinConferenceStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  queue: {seat: Power; label: string}[],
  owner: Power,
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const entry = rest[0];
    if (G.powers[entry.seat].eliminated) {
      rest.shift();
      continue;
    }
    const spaces = africanInfluenceSpaces(G);
    if (spaces.length === 0) {
      log(G, entry.seat, "noLegalTarget", {card: G.resolvingCard});
      rest.shift();
      continue;
    }
    openDecision(G, ctx, decision(
      "eventTargetSpace",
      entry.seat,
      `Berlin Conference: ${entry.label} places one influence marker in Africa`,
      spaceOptions(G, spaces),
      {resume, special: "berlinConference", stage: "influence", queue: rest.slice(1), seat: entry.seat, label: entry.label, owner, required: true},
      undefined,
      `柏林会议：${entry.label} 在非洲放置 1 个影响标记`,
    ));
    return true;
  }
  // Errata: the seat order repeats "until all uncontrolled spaces on the
  // submap contain a player marker", so a drained queue starts the next round
  // while uncontrolled African spaces remain.
  if (africanInfluenceSpaces(G).length > 0) {
    return openBerlinConferenceStep(G, ctx, resume, berlinConferenceOrder(G, owner), owner);
  }
  // The Belgian ally places the Belgian control marker once, in addition to
  // their own marker (the printed card's optional extra placement).
  const belgian = POWERS.find((p) => G.spaces.belgium.ally === p && !G.powers[p].eliminated);
  if (belgian) {
    const spaces = africanControlSpaces(G);
    if (spaces.length > 0) {
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        belgian,
        "Berlin Conference: you may place the Belgian control marker in Africa",
        [...spaceOptions(G, spaces), option("done", "Decline the Belgian control marker")],
        {resume, special: "berlinConference", stage: "belgium", owner, required: true},
      ));
      return true;
    }
  }
  return false;
};

const openUrabiBid = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  queue: Power[],
  owner: Power,
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest.shift()!;
    if (G.powers[power].eliminated) continue;
    const options = auctionOptions(G, power);
    if (options.length <= 1) {
      // No playable card: the power still rolls, with 0 CP bid.
      G.powers[power].flags[AUCTION_BID_FLAG] = 0;
      continue;
    }
    openDecision(G, ctx, decision(
      "eventChoice",
      power,
      "Urabi Revolt: play a card face down (its CP is your bid) or pass",
      options,
      {resume, special: "urabiRevolt", stage: "bid", queue: rest, owner, required: true},
    ));
    return true;
  }
  return false;
};

/** Roll the Urabi auction and hand Egypt to the highest bidder. */
const resolveUrabiAuction = (G: ImperialElegyState, ctx: Ctx): void => {
  const bidders = chainQueue(G, ["UK", "FR", "OT"]);
  const played = bidders.filter((p) => auctionBid(G, p) > 0).length;
  const contenders = bidders.map((power) => ({
    power,
    bonus: auctionBid(G, power) + (G.spaces.egypt.diplomacy === power || G.spaces.egypt.ally === power ? 2 : 0),
  }));
  if (contenders.length === 0) return;
  const {winner, totals} = auctionWinner(G, ctx, contenders);
  for (const id of EGYPTIAN_SPACES) {
    const state = G.spaces[id];
    if (!state) continue;
    setSpaceControl(G, id, winner, {clearInfluence: true, clearDiplomacy: true});
    state.influence = null;
    state.diplomacy = null;
    // "If the UK or France wins, all Egyptian spaces become colonial home
    // spaces": the home-space half is live.  The Egypt key also becomes a
    // colonial key for that player (the other two spaces are not keys, so
    // they get the home override but keep their printed territory type).
    if (winner === "UK" || winner === "FR") {
      state.homeOverride = winner;
      if (SPACES[id]?.keyType !== undefined) state.keyTypeOverride = "colonial";
    }
  }
  if (played >= 2) changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
  // Every bid is in: the face-down cards are no longer secret, so reveal their
  // titles publicly before the private bid flags are cleared.
  revealAuctionCards(G, "urabi", bidders);
  clearAuctionBids(G, bidders);
  if (winner === "UK" || winner === "FR") G.persistent.egyptColonialHome = winner;
  // Keep the public track totals in step with the new control/key type; the
  // end phase would otherwise be the first recompute after the event.
  recomputeTracks(G);
};

const openMoroccanBid = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  queue: Power[],
  owner: Power,
  controller: Power,
): boolean => {
  const rest = [...queue];
  while (rest.length > 0) {
    const power = rest.shift()!;
    if (G.powers[power].eliminated) continue;
    const options = auctionOptions(G, power);
    if (options.length <= 1) {
      G.powers[power].flags[AUCTION_BID_FLAG] = 0;
      continue;
    }
    openDecision(G, ctx, decision(
      "eventChoice",
      power,
      "Moroccan Crisis: play a card face down (its CP is your bid) or pass",
      options,
      {resume, special: "moroccanCrisis", stage: "bid", queue: rest, owner, controller, required: true},
    ));
    return true;
  }
  // The UK may join one side if it is not already involved.
  if (owner !== "UK" && controller !== "UK" && !G.powers.UK.eliminated && auctionCards(G, "UK").length > 0) {
    const options = [
      ...auctionCards(G, "UK").map((id) => option(`card:${id}:a`, cardById(id).title, {card: id, side: "a"}, true, cardById(id).titleZh)),
      ...auctionCards(G, "UK").map((id) => option(`card:${id}:b`, cardById(id).title, {card: id, side: "b"}, true, cardById(id).titleZh)),
      option("pass", "Stay out of the crisis"),
    ];
    openDecision(G, ctx, decision(
      "eventChoice",
      "UK",
      "Moroccan Crisis: you may play a card to help one side",
      options,
      {resume, special: "moroccanCrisis", stage: "uk", owner, controller, required: true},
    ));
    return true;
  }
  return false;
};

const resolveMoroccanAuction = (G: ImperialElegyState, ctx: Ctx, owner: Power, controller: Power): void => {
  const ukFlags = G.powers.UK.flags;
  const ukAid = ukFlags.moroccoUkSide as "a" | "b" | undefined;
  const ukCp = Number(ukFlags.moroccoUkCp ?? 0);
  const contestants = [owner, controller].filter((p) => !G.powers[p].eliminated);
  const played = [owner, controller, "UK" as Power].filter(
    (p) => !G.powers[p].eliminated && auctionBid(G, p) > 0,
  ).length;
  const contenders = contestants.map((power) => ({
    power,
    bonus:
      auctionBid(G, power) +
      (power === owner && ukAid === "a" ? ukCp : 0) +
      (power === controller && ukAid === "b" ? ukCp : 0),
  }));
  if (contenders.length > 0) {
    const {winner} = auctionWinner(G, ctx, contenders);
    placeControlMarker(G, "morocco", winner);
  }
  if (played >= 2) changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
  // Every bid (including the UK's optional aid card) is in; reveal the titles.
  revealAuctionCards(G, "morocco", [owner, controller, "UK"]);
  clearAuctionBids(G, [owner, controller, "UK"]);
  delete ukFlags.moroccoUkSide;
  delete ukFlags.moroccoUkCp;
};

/** Every space in the Balkans flashpoint (Istanbul included). */
const BALKAN_SPACES: readonly SpaceId[] = [
  "bosnia-herzegovina",
  "serbia",
  "bulgaria",
  "macedonia",
  "greece",
  "romania",
  "istanbul",
];

/** The Balkan minor an independent space belongs to (or null when unknown). */
const balkanMinorOf = (space: SpaceId): string | null => {
  const entry = Object.entries(MINOR_POWER_HOMES).find(([, home]) => home === space);
  return entry ? entry[0] : null;
};

const isIndependentBalkanMinor = (G: ImperialElegyState, space: SpaceId): boolean => {
  const minor = balkanMinorOf(space);
  return minor !== null && G.spaces[space].control === minor;
};

/** Give one Balkan space its independence and displace the occupiers. */
const grantBalkanIndependence = (G: ImperialElegyState, space: SpaceId): void => {
  const minor = balkanMinorOf(space) ?? "Independent";
  placeControlMarker(G, space, minor);
  displaceUnits(G, space, minor);
};

const openBalkanAward = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  owner: Power,
): boolean => {
  const options: {id: string; label: string; labelZh: string}[] = [];
  for (const space of ["greece", "bulgaria", "serbia"] as SpaceId[]) {
    if (isIndependentBalkanMinor(G, space)) {
      options.push({id: space, label: SPACES[space]?.name ?? space, labelZh: SPACES[space]?.nameZh ?? space});
    }
  }
  options.push({id: "OT", label: POWER_DEFS.OT.name, labelZh: POWER_DEFS.OT.nameZh});
  openDecision(G, ctx, decision(
    "eventChoice",
    owner,
    "The Balkan Wars: give Macedonia to Greece, Bulgaria, Serbia or the Ottomans",
    options.map((entry) => option(entry.id, entry.label, undefined, false, entry.labelZh)),
    {resume, special: "balkanWars", stage: "award", owner, required: true},
  ));
  return true;
};

const resolveEmpireOfTheSun = (
  G: ImperialElegyState,
  ctx: Ctx,
  owner: Power,
  target: SpaceId,
  discard: boolean,
): void => {
  // "At the end of the war the active player becomes the ally of Japan": the
  // player's ally marker goes on Japan (the minor's home space), which is what
  // `friendlySpace` and `minorAlliesOf` read.
  // "At the end of the war the active player becomes the ally of Japan" — the
  // alliance is not immediate.  Record the pending claim; `demobilizeWar`
  // applies it when the war actually ends.
  const crownJapanAlliance = (): void => {
    G.flags.japanAlliancePending = owner;
  };
  const defender = G.spaces[target].control;
  if (!isPower(defender)) {
    placeControlMarker(G, target, "Japan");
    G.spaces[target].ally = owner;
    crownJapanAlliance();
    return;
  }
  // Defending naval units in or adjacent to the Pacific Ocean: the box itself
  // plus every port space that touches it.
  const pacificBox: SpaceId = "pacific-ocean";
  const defendingNavy = Object.values(G.units).filter((unit) => {
    if (unit.owner !== defender || unit.naval !== true) return false;
    if (unit.space === pacificBox) return true;
    return Boolean(unit.space) && (SPACES[unit.space as SpaceId]?.ports ?? []).includes(pacificBox);
  });
  if (discard && G.powers[defender].hand.length > 0) {
    const index = randomIndex(ctx, G.powers[defender].hand.length);
    discardCard(G, defender, G.powers[defender].hand[index], "empireOfTheSun");
  }
  // "-1 DRM for each defending naval unit in or adjacent to the Pacific, -1 if
  // the defender immediately discards a random card.  On 3 or more Japan wins."
  const roll = die(ctx, 6) - defendingNavy.length - (discard ? 1 : 0);
  const won = roll >= 3;
  if (won) placeControlMarker(G, target, "Japan");
  if (won) G.spaces[target].ally = owner;
  changeStability(G, defender, -1, ctx);
  // "The defending player decreases stability by 1 and eliminates all their
  // naval units in or adjacent to the Pacific Ocean" (win or lose).
  for (const unit of defendingNavy) removeUnit(G, unit.id);
  crownJapanAlliance();
};

// ------------------------------------------------------------------ GW card helpers
/** Naval boxes a power is adjacent to: its controlled ports and its fleets. */
const navalBoxesOf = (G: ImperialElegyState, power: Power): SpaceId[] => {
  const boxes = new Set<SpaceId>();
  for (const def of Object.values(SPACES)) {
    const state = G.spaces[def.id];
    if (!state || !def.ports?.length) continue;
    if (state.control === power || state.occupiedBy === power) {
      for (const box of def.ports) boxes.add(box);
    }
  }
  for (const unit of unitsOfPower(G, power)) {
    if (unit.naval === true && unit.space) boxes.add(unit.space);
  }
  return [...boxes];
};

const sharedNavalBox = (G: ImperialElegyState, a: Power, b: Power): boolean => {
  const boxes = new Set(navalBoxesOf(G, a));
  return navalBoxesOf(G, b).some((box) => boxes.has(box));
};

/**
 * One card-driven alliance step.  Rule 8.4's cap is absolute ("Only three
 * player powers can ever be in an alliance"), so every event shift goes
 * through the shared `shiftAlliance` helper rather than writing the chit
 * directly; a blocked step is logged with the same suffix as 20.9's.
 */
const shiftAllianceOnce = (
  G: ImperialElegyState,
  power: Power,
  direction: "te" | "ta",
): AllianceShiftResult => {
  const result = shiftAlliance(G, power, direction, 1);
  log(G, power, "allianceShifted", {
    from: result.from,
    to: result.to,
    steps: result.steps,
    blocked: result.blocked,
  });
  return result;
};

/**
 * A92: "Shift both powers away from each other on the Alliance Track (if both
 * neutral, determine shifts randomly)."
 */
const shiftAllianceAway = (G: ImperialElegyState, ctx: Ctx, a: Power, b: Power): void => {
  const indexA = ALLIANCE_TRACK.indexOf(G.powers[a].alliance);
  const indexB = ALLIANCE_TRACK.indexOf(G.powers[b].alliance);
  if (indexA === indexB) {
    // Both neutral (allied powers are never legal targets): one goes each way.
    const roll = die(ctx, 2);
    shiftAllianceOnce(G, a, roll === 1 ? "te" : "ta");
    shiftAllianceOnce(G, b, roll === 1 ? "ta" : "te");
    return;
  }
  shiftAllianceOnce(G, a, indexA < indexB ? "ta" : "te");
  // "Shift both powers away from each other": b moves up the track when it
  // sits below a, and down when it sits above (a is always already moving
  // away).  The old inverted ternary pulled b toward a in every mixed case.
  shiftAllianceOnce(G, b, indexB > indexA ? "te" : "ta");
};

const applyNavalArmsRace = (G: ImperialElegyState, ctx: Ctx, actor: Power, target: Power): void => {
  // "You and the chosen power receive a 1 CP discount when constructing naval
  // squadrons or dreadnoughts for the rest of this turn and during the next
  // turn."  `constructFleet` reads the flag and its expiry turn.
  for (const power of [actor, target]) {
    const p = G.powers[power];
    p.flags.navalDiscount = 1;
    p.flags.navalDiscountThrough = G.turn + 1;
  }
  shiftAllianceAway(G, ctx, actor, target);
  const raised = [actor, target].filter((p) => p === "OT" || p === "AU" || p === "GE");
  if (raised.length > 0) {
    const current = String(G.persistent.navalLimitRaised ?? "").split(",").filter(Boolean);
    for (const power of raised) {
      if (!current.includes(power)) current.push(power);
      G.powers[power].flags.navalLimitRaised = 4;
      G.powers[power].flags.navalSquadronLimit = 4;
      G.powers[power].flags.navalDreadnoughtLimit = 4;
    }
    G.persistent.navalLimitRaised = current.join(",");
  }
  changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
};

/** GW-07: apply the chosen die modifier, roll and resolve the printed table. */
/** 25.2: the US alliance chit is absent when the CSA won or the ACW runs. */
const usChitOnTrack = (G: ImperialElegyState): boolean =>
  G.persistent.acw !== true && G.persistent.csaIndependent !== true;

const applySubmarines = (
  G: ImperialElegyState,
  ctx: Ctx,
  context: Record<string, unknown>,
  optionId: string,
): void => {
  const target = context.target as Power | undefined;
  if (!target) return;
  const drm = optionId === "plus2" ? 2 : optionId === "minus2" ? -2 : 0;
  const raw = die(ctx, 6) + drm;
  // The printed table only covers 1-6; a modified roll is clamped to it.
  const total = Math.max(1, Math.min(6, raw));
  const loss = total <= 3 ? 1 : 2;
  const before = G.powers[target].gwBudget ?? 0;
  // "On 4-6 the loss cannot reduce a budget below 1."
  const after = total >= 4 ? Math.max(1, before - loss) : Math.max(0, before - loss);
  G.powers[target].gwBudget = after;
  let usBox: string | null = null;
  if (total === 6) {
    const box = G.powers[target].alliance;
    const side: "te" | "ta" | null = box.startsWith("te") ? "te" : box.startsWith("ta") ? "ta" : null;
    if (side !== null) {
      const index = ALLIANCE_TRACK.indexOf(usAllianceBox(G));
      const next = ALLIANCE_TRACK[Math.max(0, Math.min(ALLIANCE_TRACK.length - 1, index + (side === "te" ? 1 : -1)))];
      G.persistent.usAlliance = next;
      usBox = next;
      // 25.2: without the US chit on the alliance track there is nothing to
    // shift — the ACW exception (CSA won, or the war still running) keeps the
    // US out of the GW even on a GW-07 six.
    if (isCommittedBox(next) && usChitOnTrack(G)) enterGwAlly(G, ctx, "US", side);
    }
  }
};

/**
 * A17 Assassination!, A18 Socialist Musings and A56 Nationalism: the chosen
 * player "must either decrease their stability by 1 or discard a random card
 * (they must decrease their stability if they cannot discard a card)".
 *
 * The victim makes the choice, so this opens an `eventChoice` owned by that
 * player.  With an empty hand the stability loss is forced and no decision is
 * needed.  Returns true when a decision was opened.
 */
const openStabilityOrCardChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  context: Record<string, unknown>,
): boolean => {
  if (G.powers[power].hand.length === 0) {
    changeStability(G, power, -1, ctx);
    log(G, power, "stabilityOrCard", {choice: "stability", forced: true});
    return false;
  }
  openDecision(G, ctx, decision(
    "eventChoice",
    power,
    "Decrease stability by 1 or discard a random card",
    [
      option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
      option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
    ],
    context,
  ));
  return true;
};

/** Apply the victim's (or backfiring actor's) stability-or-card choice. */
const applyStabilityOrCardChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  choice: string,
): void => {
  const hand = G.powers[power].hand;
  if (choice === "discard" && hand.length > 0) {
    const index = randomIndex(ctx, hand.length);
    discardCard(G, power, hand[index], "eventDiscard");
    log(G, power, "stabilityOrCard", {choice: "discard"});
    return;
  }
  changeStability(G, power, -1, ctx);
  log(G, power, "stabilityOrCard", {choice: "stability"});
};

/**
 * The chain dispatcher.  Called from `resolveCardDecision` before the generic
 * target/choice handling; it consumes the option and either opens the next
 * step or closes the chain.
 *//**
 * The chain dispatcher.  Called from `resolveCardDecision` before the generic
 * target/choice handling; it consumes the option and either opens the next
 * step or closes the chain.
 */
const resolveCardChain = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): void => {
  const context = pending.context ?? {};
  const resume = (context.resume as Effect[] | undefined) ?? [];
  const special = String(context.special ?? "");
  const owner = (context.owner as Power | undefined) ?? pending.power;
  switch (special) {
    case "gwMinorPowerEntry": {
      const stage = String(context.stage ?? "");
      if (stage === "mode") {
        const minors = Object.values(SPACES)
          .filter((s) => s.minorHome && G.spaces[s.id].control === s.minorHome && !s.keyType)
          .filter((s) => G.spaces[s.id].strictNeutrality !== true)
          .map((s) => s.id);
        if (minors.length === 0) {
          finishCardChain(G, ctx, pending);
          return;
        }
        openDecision(G, ctx, decision(
          "eventTargetSpace",
          owner,
          optionId === "neutral"
            ? "Minor Power Entry: choose the minor power to mark strictly neutral"
            : "Minor Power Entry: choose an independent minor power to roll for",
          minors.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))),
          {resume, special: "gwMinorPowerEntry", stage: optionId, owner, required: true},
          undefined,
          optionId === "neutral"
            ? "小国参战：选择标记为严格中立的小国"
            : "小国参战：选择为其掷骰的独立小国",
        ));
        return;
      }
      const space = optionId as SpaceId;
      if (!G.spaces[space]) {
        finishCardChain(G, ctx, pending);
        return;
      }
      if (stage === "neutral") {
        // "place a strict neutrality marker on a minor power; powers with a
        // strict neutrality marker cannot join the GW."
        G.spaces[space].strictNeutrality = true;
        log(G, owner, "gwStrictNeutrality", {space});
        finishCardChain(G, ctx, pending);
        return;
      }
      // The roll branch: 5+ joins on the active player's side.
      const minorHome = SPACES[space]?.minorHome;
      const roll = die(ctx, 6);
      if (minorHome && roll >= 5) {
        G.spaces[space].ally = owner;
        // GW-01 draws the minor into the GW (25.2.1): record it as a belligerent
        // the same way a `**` crisis result does.
        markMinorGwBelligerent(G, space);
        placeNonPlayerCounter(G, minorHome, "minorArmy", space, 2);
        log(G, owner, "gwMinorJoined", {space, roll});
      } else {
        log(G, owner, "gwMinorDeclined", {space, roll});
      }
      finishCardChain(G, ctx, pending);
      return;
    }
    case "polishRevolt": {
      // Step 1 picks the victim; steps 2–3 place the Polish armies in two
      // spaces that victim controls (the print names no nationality for them);
      // step 4 is that player's stability-or-discard choice.
      const stage = String(context.stage ?? "");
      const victim = stage === "choice"
        ? pending.power
        : stage === "space1" || stage === "space2"
          ? (context.victim as Power)
          : (optionId as Power);
      const openVictimChoice = (): void => {
        if (G.powers[victim].hand.length > 0) {
          openDecision(G, ctx, decision(
            "eventChoice",
            victim,
            "Polish Revolt: decrease stability by 1 or discard a random card",
            [
              option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
              option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
            ],
            {resume, special, stage: "choice", required: true},
            undefined,
            "波兰起义：稳定 -1 或随机弃 1 张牌",
          ));
          return;
        }
        changeStability(G, victim, -1, ctx);
        finishCardChain(G, ctx, pending);
      };
      if (stage === "choice") {
        if (optionId === "discard") {
          const hand = G.powers[victim].hand;
          if (hand.length > 0) discardCard(G, victim, hand[randomIndex(ctx, hand.length)], "polishRevolt");
          else changeStability(G, victim, -1, ctx);
        } else {
          changeStability(G, victim, -1, ctx);
        }
        finishCardChain(G, ctx, pending);
        return;
      }
      const targets = Object.values(SPACES).filter((s) => G.spaces[s.id].control === victim).map((s) => s.id);
      if (stage === "space1" || stage === "space2") {
        placePolishRevoltRebels(G, victim, optionId as SpaceId);
        if (stage === "space1") {
          const rest = targets.filter((id) => id !== optionId);
          if (rest.length === 1) {
            // "(or one if only one)": the second space has no choice to offer.
            placePolishRevoltRebels(G, victim, rest[0]);
            openVictimChoice();
            return;
          }
          openDecision(G, ctx, decision(
            "eventTargetSpace",
            owner,
            "Polish Revolt: choose the second space",
            spaceOptions(G, rest),
            {resume, special, stage: "space2", owner, victim, required: true},
            undefined,
            "波兰起义：选择第二个空间",
          ));
          return;
        }
        openVictimChoice();
        return;
      }
      if (targets.length === 1) {
        placePolishRevoltRebels(G, victim, targets[0]);
        openVictimChoice();
        return;
      }
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        owner,
        "Polish Revolt: choose the first space",
        spaceOptions(G, targets),
        {resume, special, stage: "space1", owner, victim, required: true},
        undefined,
        "波兰起义：选择第一个空间",
      ));
      return;
    }
    case "revolution1905": {
      // Russia answered the shared stability-or-card choice.
      if (optionId === "discard") {
        const hand = G.powers.RU.hand;
        if (hand.length > 0) discardRandomHandCardTriggering(G, "RU", "revolution1905", ctx);
        else changeStability(G, "RU", -1, ctx);
      } else {
        changeStability(G, "RU", -1, ctx);
      }
      finishCardChain(G, ctx, pending);
      return;
    }
    case "economicPanic": {
      // The deciding power answered; apply and move to the next player.
      const queue = (context.queue as Power[] | undefined) ?? [];
      const answered = (context.answered as Power[] | undefined) ?? [];
      const power = pending.power;
      if (optionId === "discard") {
        const hand = G.powers[power].hand;
        if (hand.length > 0) {
          discardRandomHandCardTriggering(G, power, "economicPanic", ctx);
        } else {
          // "If a player chooses to discard a card but cannot do so they
          // receive a -1 card marker."
          G.powers[power].cardMarkers -= 1;
        }
      } else {
        changeStability(G, power, -1, ctx);
      }
      const next = [...answered, power];
      if (openEconomicPanicStep(G, ctx, resume, owner, queue, next)) return;
      finishCardChain(G, ctx, pending);
      return;
    }
    case "worldsFair": {
      const queue = (context.queue as Power[] | undefined) ?? [];
      const answered = (context.answered as Power[] | undefined) ?? [];
      const power = pending.power;
      let discarded = [...answered];
      if (optionId.startsWith("discard:")) {
        const cardId = optionId.slice("discard:".length) as CardId;
        if (G.powers[power].hand.includes(cardId)) {
          discardCard(G, power, cardId, "worldsFair");
          discarded = [...discarded, power];
        }
      }
      if (openWorldsFairStep(G, ctx, resume, owner, queue, discarded)) return;
      finishCardChain(G, ctx, pending);
      return;
    }
    case "stabilityOrCard": {
      const owner = (context.owner as Power | undefined) ?? pending.power;
      const rollBackfire = context.rollBackfire === true;
      const actorStability = context.actorStability === true;
      const stage = String(context.stage ?? "");
      let target = context.target as Power | undefined;
      let applied = false;
      if (stage === "target") {
        target = optionId as Power;
        if (!G.powers[target] || target === owner) {
          finishCardChain(G, ctx, pending);
          return;
        }
        const next = {...context, target, stage: "choice", owner};
        if (openStabilityOrCardChoice(G, ctx, target, next)) return;
        applied = true;
      } else if (stage === "choice") {
        applyStabilityOrCardChoice(G, ctx, pending.power, optionId);
        applied = true;
      } else if (stage === "backfireChoice") {
        applyStabilityOrCardChoice(G, ctx, owner, optionId);
        applied = true;
      }
      if (applied && rollBackfire) {
        const roll = die(ctx, 6);
        log(G, owner, "stabilityOrCardBackfire", {roll, target: target ?? null});
        if (roll === 1) {
          const next = {...context, target, stage: "backfireChoice", owner};
          if (openStabilityOrCardChoice(G, ctx, owner, next)) return;
        }
      }
      if (applied && actorStability) {
        changeStability(G, owner, 1, ctx);
        log(G, owner, "stabilityOrCardGain", {amount: 1});
      }
      finishCardChain(G, ctx, pending);
      return;
    }
    case "secondOpiumWar": {
      if (G.spaces[optionId]?.control === "Qing China") {
        placeControlMarker(G, optionId, pending.power);
      }
      const queue = (context.queue as Power[] | undefined) ?? [];
      if (!openSecondOpiumWarStep(G, ctx, resume, queue)) finishCardChain(G, ctx, pending);
      return;
    }
    case "rebellionsInChina": {
      if (context.stage === "place") {
        placeControlMarker(G, optionId, pending.power);
        const others = POWERS.filter(
          (p) => p !== pending.power && !G.powers[p].eliminated && qingChoiceSpaces(G).length > 0,
        );
        if (others.length === 0) {
          log(G, pending.power, "noLegalTarget", {card: G.resolvingCard});
          finishCardChain(G, ctx, pending);
          return;
        }
        openDecision(G, ctx, decision(
          "eventTargetPower",
          pending.power,
          "Rebellions in China: choose another player to place a control marker",
          powerOptions(others),
          {resume, special: "rebellionsInChina", stage: "choosePlayer", owner, required: true},
        ));
        return;
      }
      if (context.stage === "choosePlayer") {
        const chosen = optionId as Power;
        if (!openRebellionsInChinaPlacement(G, ctx, resume, chosen, owner, "secondPlace")) {
          finishCardChain(G, ctx, pending);
        }
        return;
      }
      placeControlMarker(G, optionId, pending.power);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "berlinConference": {
      if (context.stage === "belgium") {
        if (optionId !== "done") {
          G.spaces[optionId].influence = null;
          placeControlMarker(G, optionId, "Belgium");
        }
        finishCardChain(G, ctx, pending);
        return;
      }
      const seat = (context.seat as Power | undefined) ?? pending.power;
      G.spaces[optionId].influence = seat;
      log(G, seat, "influencePlaced", {space: optionId});
      const queue = (context.queue as {seat: Power; label: string}[] | undefined) ?? [];
      if (!openBerlinConferenceStep(G, ctx, resume, queue, owner)) finishCardChain(G, ctx, pending);
      return;
    }
    case "urabiRevolt": {
      if (optionId === "pass") G.powers[pending.power].flags[AUCTION_BID_FLAG] = 0;
      else if (optionId.startsWith("card:")) {
        G.powers[pending.power].flags[AUCTION_BID_FLAG] = playAuctionCard(G, pending.power, optionId.slice(5));
      }
      const queue = (context.queue as Power[] | undefined) ?? [];
      if (openUrabiBid(G, ctx, resume, queue, owner)) return;
      resolveUrabiAuction(G, ctx);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "moroccanCrisis": {
      const controller = (context.controller as Power | undefined) ?? owner;
      if (context.stage === "uk") {
        if (optionId === "pass") {
          delete G.powers.UK.flags.moroccoUkSide;
          delete G.powers.UK.flags.moroccoUkCp;
        } else if (optionId.startsWith("card:")) {
          const [, cardId, side] = optionId.split(":");
          const cp = playAuctionCard(G, "UK", cardId);
          // Private per-power flags keep the aid card off the public state.
          G.powers.UK.flags.moroccoUkCp = cp;
          G.powers.UK.flags.moroccoUkSide = side;
          G.powers.UK.flags[AUCTION_BID_FLAG] = cp;
        }
        resolveMoroccanAuction(G, ctx, owner, controller);
        finishCardChain(G, ctx, pending);
        return;
      }
      if (optionId === "pass") G.powers[pending.power].flags[AUCTION_BID_FLAG] = 0;
      else if (optionId.startsWith("card:")) {
        G.powers[pending.power].flags[AUCTION_BID_FLAG] = playAuctionCard(G, pending.power, optionId.slice(5));
      }
      const queue = (context.queue as Power[] | undefined) ?? [];
      if (openMoroccanBid(G, ctx, resume, queue, owner, controller)) return;
      resolveMoroccanAuction(G, ctx, owner, controller);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "navalArmsRace": {
      applyNavalArmsRace(G, ctx, owner, optionId as Power);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "highSeasFleet": {
      if (context.stage === "power") {
        const target = optionId as Power;
        const ports = Object.values(SPACES)
          .filter((s) => (s.ports?.length ?? 0) > 0 && G.spaces[s.id].control === target)
          .map((s) => s.id);
        if (ports.length === 0) {
          log(G, target, "noLegalTarget", {card: G.resolvingCard});
          finishCardChain(G, ctx, pending);
          return;
        }
        openDecision(G, ctx, decision(
          "eventTargetSpace",
          owner,
          `High Seas Fleet: choose a port for ${POWER_DEFS[target].name}'s dreadnought`,
          spaceOptions(G, ports),
          {resume, special: "highSeasFleet", stage: "port", target, owner, required: true},
          undefined,
          `公海舰队：为 ${POWER_DEFS[target].nameZh} 的无畏舰选择港口`,
        ));
        return;
      }
      const target = (context.target as Power | undefined) ?? owner;
      placeUnit(G, target, "dreadnought", optionId, 2);
      log(G, target, "fleetBuilt", {space: optionId, kind: "dreadnought"});
      finishCardChain(G, ctx, pending);
      return;
    }
    case "empireOfTheSun": {
      if (context.stage === "target") {
        const target = optionId;
        const controller = G.spaces[target].control;
        if (!isPower(controller)) {
          resolveEmpireOfTheSun(G, ctx, owner, target, false);
          finishCardChain(G, ctx, pending);
          return;
        }
        // The defender may discard a random card for -1; it is only worth a
        // decision when the defender is a different player with a card in hand.
        if (controller !== owner && G.powers[controller].hand.length > 0) {
          openDecision(G, ctx, decision(
            "eventChoice",
            controller,
            "Empire of the Sun: discard a random card to give Japan -1?",
            [option("discard", "Discard a random card (-1 to Japan's roll)"), option("done", "Keep the cards")],
            {resume, special: "empireOfTheSun", stage: "defender", target, owner, required: true},
          ));
          return;
        }
        resolveEmpireOfTheSun(G, ctx, owner, target, false);
        finishCardChain(G, ctx, pending);
        return;
      }
      const target = (context.target as SpaceId | undefined) ?? "korea";
      resolveEmpireOfTheSun(G, ctx, owner, target, optionId === "discard");
      finishCardChain(G, ctx, pending);
      return;
    }
    case "balkanWars": {
      if (context.stage === "independence") {
        grantBalkanIndependence(G, optionId);
        const chosen = [...((context.chosen as SpaceId[] | undefined) ?? []), optionId];
        const needed = Number(context.needed ?? 0) - 1;
        const remaining = ((context.candidates as SpaceId[] | undefined) ?? []).filter(
          (id) => !chosen.includes(id),
        );
        if (needed > 0 && remaining.length >= needed) {
          openDecision(G, ctx, decision(
            "eventTargetSpace",
            owner,
            "The Balkan Wars: choose another Ottoman space to gain independence",
            spaceOptions(G, remaining),
            {resume, special: "balkanWars", stage: "independence", chosen, needed, candidates: remaining, owner, required: true},
          ));
          return;
        }
        // The remaining choices are forced when every candidate must go.
        for (const space of remaining.slice(0, Math.max(0, needed))) {
          grantBalkanIndependence(G, space);
        }
        // The remaining card effects own the second WTT increase and award.
        // Resolving the crisis here must precede choosing Macedonia's owner.
        // Legacy saves already charged the second increase before this choice
        // and carry no award effect. Resume their old tail without charging it twice.
        if (!resume.some((effect) => effect.type === "special" && effect.handler === "balkanWarsAward")) {
          openBalkanAward(G, ctx, resume, owner);
          return;
        }
        finishCardChain(G, ctx, pending);
        return;
      }
      const award = optionId;
      const control = award === "OT" ? "OT" : (balkanMinorOf(award) ?? "Independent");
      placeControlMarker(G, "macedonia", control);
      displaceUnits(G, "macedonia", control);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "modernization": {
      const stage = String(context.stage ?? "");
      const offers = (context.offers as {power: Power; card: CardId}[] | undefined) ?? [];
      const queue = (context.queue as Power[] | undefined) ?? [];
      if (stage === "offer") {
        const power = pending.power;
        let recorded = offers;
        if (optionId.startsWith("offer:")) {
          const cardId = optionId.slice("offer:".length) as CardId;
          if (G.powers[power].hand.includes(cardId)) {
            recorded = [...offers, {power, card: cardId}];
            log(G, power, "modernizationOffered", {card: cardId, cp: cardById(cardId).cp});
          }
        }
        if (openModernizationStep(G, ctx, resume, owner, queue, recorded)) return;
        finishCardChain(G, ctx, pending);
        return;
      }
      // The Ottoman seat answered.  "The OT player accepts one of these cards":
      // a round that produced an offer has no "take the 3 CP instead" answer, so
      // an unknown choice (a legacy save still carrying `accept:none`) falls back
      // to the 3 CP rather than stalling the card.
      const choice = optionId.startsWith("accept:") ? optionId.slice("accept:".length) : "none";
      const entry = choice === "none" ? undefined : offers.find((o) => o.card === choice);
      if (entry === undefined || G.powers.OT.industryCard !== null) {
        G.cpRemaining += 3;
        log(G, owner, "modernizationNoOffer", {cp: 3});
        finishCardChain(G, ctx, pending);
        return;
      }
      // "places an industrialization chit on it, the gifting player then draws a
      // card": the offered card becomes OT's industrialization card and the
      // giver is replaced with a fresh draw.
      const def = cardById(entry.card);
      const giver = G.powers[entry.power];
      giver.hand = giver.hand.filter((id) => id !== entry.card);
      giver.cpChain = giver.cpChain.filter((id) => id !== entry.card);
      drawCards(G, ctx, entry.power, 1);
      // The face-up card must be in the slot *before* the event chain unwinds:
      // `isHeldAsIndustryCard` keeps `finalizePendingCard` from discarding it.
      G.powers.OT.industryCard = entry.card;
      // 12.13: "All players with auto industrialization chits automatically
      // industrialize if they played a card, of any CP value, into
      // industrialization."  A gift is such a card, so the chit stays (`the
      // playbook's own OT example accepts a 1 CP card precisely to cash it in).
      log(G, owner, "modernizationAccepted", {card: entry.card, from: entry.power});
      finishCardChain(G, ctx, pending);
      // "If a player gives OT a mandatory event, the OT player conducts the
      // event."  The card is industrializing, not played for CP, so no CP are
      // granted; `pendingCard` still names the Modernization home card, which is
      // what the outer chain finalizes once the event's own decisions are done.
      if (def.type === "mandatory" || def.type === "mandatoryResponse") {
        const done = resolveCard(G, ctx, "OT", def);
        if (!done) return;
        G.resolvingCard = null;
      }
      return;
    }
    case "gwSubmarines": {
      if (context.stage === "target") {
        const target = optionId as Power;
        openDecision(G, ctx, decision(
          "eventChoice",
          owner,
          "Submarines: you may add +2 or -2 to the die before rolling",
          [
            option("plus2", "+2 DRM", undefined, false, "+2 修正"),
            option("zero", "No modifier", undefined, false, "无修正"),
            option("minus2", "-2 DRM", undefined, false, "-2 修正"),
          ],
          {resume, special: "gwSubmarines", stage: "drm", target, owner, required: true},
        ));
        return;
      }
      applySubmarines(G, ctx, context, optionId);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "gwPoliticalPressure": {
      const target = optionId as Power;
      addPressuredPower(G, target);
      // "must make an attack later this turn": earlier attacks do not count.
      G.powers[target].flags[LAND_ATTACK_TURN_FLAG] = -1;
      finishCardChain(G, ctx, pending);
      return;
    }
    case "gwExhaustion": {
      // "This event takes effect at the end of this impulse": queue the mode
      // and let `activateGwExhaustion` apply it when the impulse ends.
      const mode = optionId === "vp" ? "vp" : "stability";
      queueGwExhaustion(G, owner, mode);
      finishCardChain(G, ctx, pending);
      return;
    }
    default:
      return;
  }
};

/** The two ship types UK-3 Sun Never Sets may build for free. */
type SunNeverSetsFleet = "squadron" | "dreadnought";

/**
 * UK-3 Sun Never Sets: the printed free fleet must satisfy 12.4's placement
 * rules.  Prefer London, then the first other legal controlled territorial
 * home key on the main map with a free port slot.
 */
const sunNeverSetsPort = (G: ImperialElegyState, power: Power): SpaceId | null => {
  const candidates = Object.keys(SPACES).filter((id) => {
    const def = SPACES[id];
    const state = G.spaces[id];
    if (!state || def.submap !== "main") return false;
    if (!isHomeSpace(G, id, power) || !ownsKey(G, id, power)) return false;
    if (effectiveKeyType(G, id) !== "territorial") return false;
    if ((def.ports?.length ?? 0) === 0) return false;
    return navalUnitsIn(G, id).length < PORT_NAVAL_LIMIT;
  });
  if (candidates.includes("london")) return "london";
  candidates.sort();
  return candidates[0] ?? null;
};

/** The ship types the UK can actually add with this card right now. */
const sunNeverSetsFleetKinds = (G: ImperialElegyState, power: Power): SunNeverSetsFleet[] => {
  if (sunNeverSetsPort(G, power) === null) return [];
  const out: SunNeverSetsFleet[] = [];
  if (hasCounterFor(G, power, "squadron")) out.push("squadron");
  const dreadnoughtUnlocked = G.persistent.dreadnoughts === true || G.powers[power].flags.navalLimit;
  if (dreadnoughtUnlocked && hasCounterFor(G, power, "dreadnought")) out.push("dreadnought");
  return out;
};

/** Place the free UK-3 ship and log it like a constructed fleet. */
const placeSunNeverSetsFleet = (
  G: ImperialElegyState,
  power: Power,
  kind: SunNeverSetsFleet,
): boolean => {
  const port = sunNeverSetsPort(G, power);
  if (port === null || !hasCounterFor(G, power, kind)) return false;
  placeUnit(G, power, kind, port, 2);
  refreshPowerProjection(G);
  log(G, power, "fleetBuilt", {space: port, kind});
  return true;
};

/** UK-3 India option: stable marker, Indian Fort, and the 2 CP Indian grant. */
const applySunNeverSetsIndia = (G: ImperialElegyState): void => {
  G.powers.UK.indiaStable = G.powers.UK.indiaIndependent === true ? false : true;
  placeIndianFort(G, "india");
  G.powers.UK.flags.freeIndianCp = 2;
};

/**
 * H-FR-5 The City of Light: roll the die, apply the purchased `-drm`, and grant
 * the point when the modified result is less than or equal to the current turn
 * ("if the result is less than or equal to the current turn").  The roll is
 * clamped to 1 so a fully discounted die cannot score below the printed scale.
 */
const rollCityOfLight = (G: ImperialElegyState, ctx: Ctx, drm: number): boolean => {
  const raw = die(ctx, 6);
  const total = Math.max(1, Math.min(6, raw - drm));
  const gained = total <= G.turn;
  const pointsBefore = G.powers.FR.cityOfLight ?? 0;
  if (gained) G.powers.FR.cityOfLight = Math.min(6, pointsBefore + 1);
  // The report id comes from the log sequence taken before `log` bumps it, so
  // two rolls in one turn differ and every client can dismiss its own copy.
  const logId = G.nextLogId;
  log(G, "FR", "cityOfLightRoll", {roll: raw, drm, total, gained, points: G.powers.FR.cityOfLight ?? 0});
  // Public like `battleReport`: the result dialog is a report for every seat,
  // not the French seat's private notification.
  G.cityOfLightReport = {
    id: `city-of-light-${G.turn}-${logId}`,
    power: "FR",
    roll: raw,
    drm,
    total,
    turn: G.turn,
    gained,
    pointsBefore,
    points: G.powers.FR.cityOfLight ?? 0,
  };
  return gained;
};

/** H-FR-6 war half: 2 reserve army steps, then the CP-valued war declaration.
 *
 * Errata 12.17: the event banks no ordinary CP; it leaves the declaration
 * entitlement that `declareWar` consumes, and the impulse stays open until the
 * seat declares or hands it over.
 */
const applyAuxArmesWarHalf = (G: ImperialElegyState): void => {
  // The card grants 2 reserve army steps, not 2 full armies: two 1-step
  // counters, the same reading the militarism step applies to its one army
  // step (moves.ts#endPhaseMilitarism).
  addReserve(G, "FR", 2, 1);
  grantWarDeclarationEntitlement(
    G,
    "FR",
    isCardId(G.resolvingCard) ? G.resolvingCard : AUX_ARMES_HOME_CARD,
  );
};

const doSpecial = (G: ImperialElegyState, ctx: Ctx, actor: Power, handler: string, args: Record<string, unknown> = {}, resume: Effect[]): boolean => {
  switch (handler) {
    case "colonialConflict": {
      const candidates = legalSpaces(G, actor, {region: "africa"})
        .concat(legalSpaces(G, actor, {region: "asia"}))
        .concat(legalSpaces(G, actor, {region: "northAmerica"}))
        .filter((id) => {
          const s = G.spaces[id];
          // "controlled by a player": a minor-controlled space is not a
          // colonial conflict target.
          if (!isPower(s.control)) return false;
          const home = SPACES[id].home;
          if (home === s.control) return false;
          // "As each space can only contain a single pacification marker":
          // an existing marker (including a 0-value one) makes it ineligible.
          if (hasPacificationMarker(G, id)) return false;
          return true;
        });
      if (candidates.length === 0) return true;
      openDecision(G, ctx, decision("eventTargetSpace", actor, "Choose a colonial space", candidates.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))), {resume, special: handler}));
      return false;
    }
    case "shiftingAlliances": {
      const p = G.powers[actor];
      // 8.0: a shift is exactly one adjacent box, never a stay or a jump
      // straight from committed to neutral. 8.4 also governs this choice.
      const choices = (["te", "ta"] as const).flatMap((direction) => {
        const to = stepAllianceBox(p.alliance, direction);
        const side = sideOfAllianceBox(to);
        if (to === p.alliance || (side !== null && !canJoinAlliance(G, actor, side))) return [];
        const id = to === "neutral" ? "neutral" : direction;
        const labels = {
          teCommitted: ["Triple Entente — committed", "协约国承诺框"],
          teAligned: ["Triple Entente — aligned", "协约国倾向框"],
          neutral: ["Neutral", "中立"],
          taAligned: ["Triple Alliance — aligned", "同盟国倾向框"],
          taCommitted: ["Triple Alliance — committed", "同盟国承诺框"],
        };
        return [option(id, labels[to][0], {direction}, false, labels[to][1])];
      });
      const startedNeutral = (p.flags.allianceAtImpulseStart ?? p.alliance) === "neutral";
      const continuation = resume.map((effect): Effect => effect.type === "allianceResolution" && startedNeutral
        ? {...effect, preventNeutral: actor}
        : effect);
      openDecision(G, ctx, decision("eventChoice", actor, "Shift your alliance marker", choices, {resume: continuation, special: handler}));
      return false;
    }
    case "allianceSystemTension": {
      // Count player powers only, after every player and Italy has resolved.
      // The printed OR grants one increase even when both conditions hold.
      const te = allianceMembers(G, "te").length;
      const ta = allianceMembers(G, "ta").length;
      if (te + ta > POWERS.length - te - ta || te >= 3 || ta >= 3) {
        return performEffect(G, ctx, actor, {type: "wtt", delta: 1}, {}, resume);
      }
      return true;
    }
    case "liberalReforms": {
      for (const p of POWERS) spendReserveSteps(G, p, 2);
      G.powers[actor].flags.noBuildArmiesThisImpulse = true;
      return true;
    }
    case "choosePlayerStabilityOrCard": {
      // A17/A18 choose any player; A56 additionally requires a player that
      // controls a space with a minority nationality and gives the actor +1
      // stability.
      const minorityOnly = args.minorityOnly === true;
      const candidates = POWERS.filter(
        (p) =>
          p !== actor &&
          !G.powers[p].eliminated &&
          (!minorityOnly ||
            Object.values(SPACES).some((space) =>
              G.spaces[space.id]?.control === p &&
              minorityNationalitiesFor(G, space.id, p).length > 0)),
      );
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        if (args.actorStability === true) changeStability(G, actor, 1, ctx);
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        minorityOnly ? "Choose a player controlling a minority-nationality space" : "Choose a player",
        powerOptions(candidates),
        {
          resume,
          special: "stabilityOrCard",
          stage: "target",
          owner: actor,
          rollBackfire: args.rollBackfire === true,
          actorStability: args.actorStability === true || Number(args.actorStability ?? 0) > 0,
        },
      ));
      return false;
    }
    case "newAdministration": {
      const p = G.powers[actor];
      const drawn = p.goalDeck.splice(0, 3);
      if (drawn.length === 0) return true;
      openDecision(G, ctx, decision(
        "goalChoice",
        actor,
        "Draw three National Goals and keep one",
        drawn.map((id) => option(id, GOALS_BY_ID[id]?.title ?? id, undefined, false, GOALS_BY_ID[id]?.titleZh)),
        {resume, drawn, keep: 1},
      ));
      return false;
    }
    case "divideAndConquer": {
      // Printed: "Add two to the pacification value in a space. Roll to pacify
      // that space. OR eliminate a rebel army in a space you control or
      // influence, then you may place an EF in (or move an existing EF to) the
      // chosen space and immediately make a pacification attempt."
      //
      // The space itself was never chosen: the old handler added 2 to the
      // first legal space and removed the first rebel on the board.  Every
      // printed target is now an option, with the same 12.11 legality the
      // pacification action uses (own land unit, own influence, no rebel) and
      // the errata's Egyptian special (independent Egypt plus a diplomacy
      // marker).
      const options: PendingOption[] = [];
      for (const id of Object.keys(G.spaces).sort() as SpaceId[]) {
        if (pacificationProblem(G, actor, id) !== null) continue;
        options.push(option(
          `pacify:${id}`,
          `Add 2 to the pacification value in ${spaceLabel(id, "en")} and roll`,
          {space: id},
          false,
          `在${spaceLabel(id, "zh_CN")}增加 2 点绥靖值并掷骰`,
        ));
      }
      for (const id of Object.keys(G.spaces).sort() as SpaceId[]) {
        const state = G.spaces[id];
        if (!state) continue;
        if (state.influence !== actor && !controlledBy(G, id, actor)) continue;
        if (!landUnitsIn(G, id).some((unit) => unit.kind === "rebelArmy")) continue;
        options.push(option(
          `rebel:${id}`,
          `Eliminate the rebel army in ${spaceLabel(id, "en")} and pacify`,
          {space: id},
          false,
          `消灭${spaceLabel(id, "zh_CN")}的叛军并绥靖`,
        ));
      }
      const egypt = G.spaces.egypt;
      if (
        egypt &&
        egypt.control === "Egypt" &&
        egypt.diplomacy === actor &&
        !isPower(egypt.ally)
      ) {
        options.push(option(
          "egypt",
          "Eliminate the Egyptian army; all Egyptian spaces revert to Ottoman control",
          undefined,
          false,
          "消灭埃及军队；所有埃及空间回归奥斯曼控制",
        ));
      }
      if (options.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Divide and Conquer: choose a space",
        options,
        {resume, special: handler, stage: "mode"},
      ));
      return false;
    }
    case "foreignInvestment": {
      const choices = POWERS.filter((p) => p === "OT" || p === "RU")
        .map((p) => option(p, POWER_DEFS[p].name, undefined, false, POWER_DEFS[p].nameZh));
      openDecision(G, ctx, decision("eventTargetPower", actor, "Give the card to the Ottomans or Russians", choices, {resume, special: handler}));
      return false;
    }
    case "influenceSeaPower": {
      refreshPowerProjection(G);
      for (const p of POWERS) {
        if (dominatedFlashpoints(G, p).includes("powerProjection")) {
          if (p === "UK") {
            const ukPp = Number(G.powers.UK.flags.powerProjection ?? 0);
            const others = POWERS.filter((x) => x !== "UK").map((x) => Number(G.powers[x].flags.powerProjection ?? 0));
            const maxOther = Math.max(0, ...others);
            if (ukPp > 0 && ukPp >= maxOther * 2) G.powers.UK.cardMarkers += 1;
          } else {
            G.powers[p].cardMarkers += 1;
          }
        }
      }
      return true;
    }
    case "italy": {
      // 22.1.3: the live card asks the active player to choose the Italian
      // minor when both are legal; a suspended decision keeps the card open.
      return italyTable(G, ctx, actor, {interactive: true});
    }
    case "sepoyMutiny": {
      G.powers.UK.indiaStable = false;
      G.spaces.india.rebellion = {minor: "Sepoy", step: 0, rebels: []};
      const rebel = placeNonPlayerCounter(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
      if (rebel) G.spaces.india.rebellion.rebels.push(rebel.id);
      // 21.1: the rebel army takes India's double colonial key away now, not
      // only at the next end phase.  `recomputeTracks` is not automatic.
      recomputeTracks(G);
      return true;
    }
    case "secondOpiumWar": {
      // "The UK player and French player place a control marker in China (the
      // UK places first)."  Each of the two chooses; a power with no legal
      // space is skipped and logged.
      return openSecondOpiumWarStep(G, ctx, resume, chainQueue(G, ["UK", "FR"]));
    }
    case "britishTrade": {
      const uk = G.powers.UK;
      const other = uk.homeCards.find((id) => id !== uk.selectedHomeCard);
      if (other && !uk.hand.includes(other)) uk.hand.push(other);
      return true;
    }
    case "suezCanal": {
      G.persistent.suezCanal = true;
      SPACES.egypt.ports = ["western-mediterranean", "indian-ocean"];
      G.flags.suezBuilt = true;
      return true;
    }
    case "meijiRestoration": {
      G.flags.meiji = true;
      G.persistent.meiji = true;
      setSpaceControl(G, "japan", "Japan");
      // "Place 1 Japanese army and 1 naval squadron in Japan."
      placeNonPlayerCounter(G, "Japan", "minorArmy", "japan", 2);
      placeNonPlayerCounter(G, "Japan", "squadron", "japan", 2);
      log(G, actor, "meiji", {});
      return true;
    }
    case "americanCivilWar": {
      G.persistent.acw = true;
      G.flags.acw = true;
      return true;
    }
    case "boxerRebellion": {
      for (const id of ["shandong-peninsula", "shanghai", "guangzhou"]) {
        if (G.spaces[id].control !== null) {
          G.spaces[id].rebellion = {minor: "Boxer", step: 0, rebels: []};
          const rebel = placeNonPlayerCounter(G, "REBEL:Boxer", "rebelArmy", id, 2);
          if (rebel) G.spaces[id].rebellion.rebels.push(rebel.id);
        }
      }
      // "All players with control markers in Qing China gain a -1 card marker
      // until all the rebels are destroyed.  Special: players do not lose this
      // -1 card marker until all the Boxers are eliminated."  The marker is
      // therefore persistent rather than a one-deal `cardMarkers` entry.
      const marked = new Set<Power>();
      for (const [spaceId, state] of Object.entries(G.spaces)) {
        if (SPACES[spaceId]?.minorHome !== "Qing China") continue;
        if (isPower(state.control)) marked.add(state.control);
      }
      for (const power of marked) {
        G.powers[power].persistentCardMarkers = (G.powers[power].persistentCardMarkers ?? 0) - 1;
        G.persistent[`boxerCardMarker_${power}`] = 1;
      }
      return true;
    }
    case "berlinConference": {
      // "The limit of one influence marker in Africa is lifted for the rest of
      // the game."  `placeInfluence`/`removeInfluence` read this flag (12.5.2 /
      // 12.6).
      G.persistent.berlinConference = true;
      return openBerlinConferenceStep(G, ctx, resume, berlinConferenceOrder(G, actor), actor);
    }
    case "quagmire": {
      // "Give a -1 card marker to any player that is pacifying a space.
      // Additionally, decrease the value of their pacification marker by 2 to a
      // minimum of 0."  The targets are the spaces whose pacification marker is
      // still in play (a marker at 0 is not "pacifying"), on any map and for
      // any owner, not only enemy-held African spaces.
      const candidates = Object.values(SPACES)
        .filter((s) => (G.spaces[s.id]?.pacification ?? 0) > 0)
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision("eventTargetSpace", actor, "Choose a space being pacified", candidates.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))), {resume, special: handler}));
      return false;
    }
    case "looseGrip": {
      // "Take control of the two spaces in Libya (Tripoli and Benghazi) if they
      // are Ottoman controlled. Take control of Tunisia if it is Ottoman
      // controlled."  The card takes every named space that still qualifies —
      // it is not a choice — and the event is removed from the game once
      // Tunisia and Libya are no longer Ottoman controlled.
      const named = LOOSE_GRIP_SPACES.filter((id) => G.spaces[id]?.control === "OT");
      if (named.length === 0) {
        // "Remove from the game if Tunisia and Libya are no longer Ottoman
        // controlled."  The card is being resolved, so remove it now instead of
        // letting the normal event play discard it.
        removeLooseGripIfDue(G, "event");
        return true;
      }
      for (const id of named) {
        setSpaceControl(G, id, actor);
        log(G, actor, "looseGrip", {space: id});
      }
      return true;
    }
    case "indianNationalism": {
      // 33.2.2: "If the Indian Stability marker was already on its unstable
      // side India immediately gains independence."  The card is the only
      // printed flip-to-unstable event with that clause (Sepoy Mutiny only
      // flips the marker), so independence is applied here.
      if (G.powers.UK.indiaStable === false) applyIndiaIndependence(G);
      else G.powers.UK.indiaStable = false;
      return true;
    }
    case "deathOfFranzJoseph": {
      changeStability(G, "AU", -1, ctx);
      return true;
    }
    case "impulsiveRuler": {
      // 9.1.5: "It must be played as a response card when its conditions are
      // met. Once its event is resolved, the player who played it does not get
      // any CP to spend (as it would with a mandatory event) but instead draws
      // another card."  The card text repeats both halves and adds the response
      // play's WTT increase.  `playCard` gives every mandatory response its
      // printed CP, so the CP this handler must not grant is cleared here; the
      // draw is the printed compensation.
      if (G.resolvingCard === "IE-A105") {
        G.cpRemaining = 0;
        changeWtt(G, 1, ctx, "IE-A105");
        drawCards(G, ctx, actor, 1);
        log(G, actor, "impulsiveRuler", {wtt: G.wtt});
      }
      return true;
    }
    case "removeAnyMinorAlliance": {
      // "Remove an alliance marker from one minor power of your choice."  The
      // printed text names no region, so every allied minor is a candidate.
      const candidates = Object.values(SPACES)
        .filter((s) => G.spaces[s.id].ally !== null)
        .map((s) => s.id);
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Choose a minor power alliance to remove", resume, "选择一个要解除的小国联盟");
    }
    case "chineseIntervention": {
      const candidates = Object.values(SPACES)
        .filter((s) => {
          if (s.minorHome !== "Qing China") return false;
          const control = G.spaces[s.id].control;
          return isPower(control) || control === "Japan";
        })
        .map((s) => s.id);
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Choose a space in Qing China for the Qing army", resume, "在清帝国选择一个空间放置清军");
    }
    case "graveyardOfEmpires": {
      G.persistent.goe = "afghanistan";
      const ef = landUnitsIn(G, "afghanistan").find((u) => u.kind === "expeditionary");
      if (ef) removeUnit(G, ef.id);
      // "The player with an influence or control marker in Afghanistan gains a
      // -1 card marker, then remove the marker from the space."  One player
      // holds one marker: control (a pacified space's influence was replaced)
      // outranks a bare influence marker, and both never coexist for different
      // players in an uncontrolled space.
      const holder = isPower(G.spaces.afghanistan.control)
        ? G.spaces.afghanistan.control as Power
        : isPower(G.spaces.afghanistan.influence) ? G.spaces.afghanistan.influence as Power : null;
      if (holder !== null) {
        G.powers[holder].cardMarkers -= 1;
        if (G.spaces.afghanistan.control === holder) G.spaces.afghanistan.control = null;
        if (G.spaces.afghanistan.influence === holder) G.spaces.afghanistan.influence = null;
      }
      return true;
    }
    case "declineOfQing": {
      const qingControlled = Object.values(SPACES)
        .filter((s) => s.minorHome === "Qing China" && G.spaces[s.id].control === "Qing China")
        .map((s) => s.id);
      const replaceable = Object.values(SPACES)
        .filter((s) => s.minorHome === "Qing China" && isPower(G.spaces[s.id].control) && G.spaces[s.id].control !== actor)
        .map((s) => s.id);
      const choosingQing = qingControlled.length > 0;
      return openSpecialSpace(
        G,
        ctx,
        actor,
        handler,
        choosingQing ? qingControlled : replaceable,
        choosingQing ? "Choose a Qing-controlled space" : "Choose another player's space to replace",
        resume,
        choosingQing ? "选择一个清帝国控制的空间" : "选择另一名玩家的空间以替换",
      );
    }
    case "sickMan": {
      if (matchedAuCitizenshipCount(G) < 4) changeStability(G, "AU", -1, ctx);
      if (G.powers.OT.industry < 4) changeStability(G, "OT", -1, ctx);
      return true;
    }
    case "rebellionsInChina": {
      // "Place a control marker in a Qing-controlled space in China, then
      // choose another player to do the same.  ... does not allow players to
      // place control markers in spaces that already contain control markers."
      return openRebellionsInChinaPlacement(G, ctx, resume, actor, actor, "place");
    }
    case "greatGame": {
      // Errata: "Place an influence marker and an EF … If you already have an
      // influence marker, just place the EF.  You must follow normal placement
      // restrictions.  Then immediately make a pacification roll."
      const targets = ["qajar-persia", "kuwait", "balochistan", "central-asia", "afghanistan"]
        .filter((id) => {
          if (!G.spaces[id]) return false;
          if (!hasCounterFor(G, actor, "expeditionary")) return false;
          const influence = G.spaces[id].influence ?? null;
          // The card places the influence marker first, then the EF, so the
          // destination only has to be EF-friendly *after* that placement.
          if (influence === actor) return efDestinationAllowed(G, id as SpaceId, actor);
          if (influence !== null) return false;
          return influencePlacementProblem(G, actor, id as SpaceId) === null;
        });
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, targets, "Choose a space for influence and an EF", resume, "选择一个空间以放置影响与远征军");
    }
    case "uprisingInIreland": {
      // "The UK player may immediately discard a 3 or 4 CP card of their
      // choice to ignore this event."  The print restricts neither who the
      // actor is nor the card kind: the UK may cancel even when it plays the
      // event itself, and a home card may be discarded.
      const cancelable = G.powers.UK.hand.filter((id) => {
        const def = cardById(id);
        return def.cp === 3 || def.cp === 4;
      });
      if (!G.powers.UK.eliminated && cancelable.length > 0) {
        openDecision(G, ctx, decision(
          "eventChoice",
          "UK",
          "Uprising in Ireland: discard a 3 or 4 CP card to ignore this event",
          [
            option("decline", "Let the event resolve (no card discarded)", undefined, false, "不弃牌，事件生效"),
            ...cancelable.map((id) => option(`discard:${id}`, `Discard ${cardById(id).title}`, {card: id}, false, `弃置 ${cardById(id).titleZh}`)),
          ],
          {resume, special: handler, owner: actor, required: false},
        ));
        return false;
      }
      return resolveUprisingInIreland(G, ctx, actor);
    }
    case "prussianTradition": {
      // "This event has no effect during the Great War."  The card can still be
      // played as a standard event during a German GW impulse (the response
      // window itself is closed there by playability), but it does nothing.
      if (G.gw?.active === true) return true;
      G.powers.GE.flags.landDrm = 1;
      return true;
    }
    case "folieDeGrandeur": {
      // "Place a pacification marker in a space in Asia, Africa or North America
      // that France controls."
      changeStability(G, "FR", -1, ctx);
      G.powers.FR.cardMarkers -= 1;
      const candidates = Object.values(SPACES)
        .filter((s) => (s.region === "asia" || s.region === "africa" || s.region === "northAmerica")
          && G.spaces[s.id].control === "FR")
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(
        G,
        ctx,
        actor,
        handler,
        candidates,
        "Folie de Grandeur: choose a French colonial space to pacify",
        resume,
        "伟大的疯狂：选择一个法国殖民空间进行绥靖",
      );
    }
    case "frenchIntervention": {
      // Indochina and Mexico are the card's special targets; they may still
      // be held by a minor power (but not by a player or the United States).
      // The printed card bars nothing else - "an eligible uncontrolled space"
      // includes Europe - so no region filter applies to the general list.
      const preferred = ["indochina", "mexico"].filter((id) =>
        G.spaces[id] && !isPower(G.spaces[id].control) && G.spaces[id].control !== "United States");
      const general = legalSpaces(G, actor, {uncontrolled: true})
        .filter((id) => !preferred.includes(id));
      return openSpecialSpace(
        G,
        ctx,
        actor,
        handler,
        [...preferred, ...general],
        "Choose an uncontrolled space for French influence and an EF",
        resume,
        "选择一个无人控制的空间放置法国影响与远征军",
      );
    }
    case "dualMonarchy": {
      // The +1 stability is the card's own declared `stability` effect, which
      // `resolveEffects` already applied; applying it here as well granted +2.
      // 33.4.1: the card grants full citizenship; the nationality also keeps
      // the benefits of rights, so both tracks are recorded.
      grantAuCitizenship(G, "Hungarians");
      G.persistent.dualMonarchy = true;
      G.persistent.dualMonarchyPlayed = true;
      return true;
    }
    case "multiculturalEmpire": {
      // A85 Hungarian Obstinacy blocks both branches of the card.
      if (auCitizenshipBlocked(G)) return true;
      changeStability(G, "AU", -1, ctx);
      // "If The Dual Monarchy has been played choose one of the following
      // options: (1) Austria grants rights to one nationality, or (2) Austria
      // attempts to grant citizenship to a nationality; this attempt succeeds
      // on a roll of 4 or more on one die."
      if (G.persistent.dualMonarchyPlayed !== true && G.persistent.dualMonarchy !== true) {
        log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        "Multicultural Empire: grant rights or attempt citizenship",
        [
          option("rights", "Grant rights to one nationality", undefined, false, "给予一个民族权利"),
          option("citizenship", "Attempt citizenship (roll 4+ on one die)", undefined, false, "尝试完整公民权（掷 4+）"),
        ],
        {resume, special: handler, owner: actor, required: true},
      ));
      return false;
    }
    case "southGermanConfederation": {
      setSpaceControl(G, "bavaria", "AU");
      G.spaces.bavaria.homeOverride = "AU";
      for (const id of Object.keys(G.units)) {
        if (G.units[id].owner === "Bavaria") removeUnit(G, id);
      }
      return true;
    }
    case "reforms1860s": {
      const roll = die(ctx, 6);
      if (roll <= 2) changeStability(G, "RU", -1, ctx);
      else if (roll <= 4) changeStability(G, "RU", 1, ctx);
      else {
        changeStability(G, "RU", 1, ctx);
        G.powers.RU.cardMarkers += 1;
      }
      return true;
    }
    case "polishRevolt": {
      // "Choose a player that controls a space with Polish nationality.  Place
      // a Polish army and a 0 War of Independence marker in two spaces that
      // player controls (or one if only one).  That player must either decrease
      // stability by 1 or discard a random card."
      const polish = Object.values(SPACES).filter((s) => s.nationalities?.includes("Poles") || s.id === "poland");
      const controllers = [...new Set(
        polish.map((s) => G.spaces[s.id].control).filter((c): c is Power => isPower(c) && !G.powers[c].eliminated),
      )];
      if (controllers.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        "Polish Revolt: choose a player controlling a Polish space",
        powerOptions(controllers),
        {resume, special: handler, owner: actor, required: true},
      ));
      return false;
    }
    case "easternOrthodoxy": {
      // "The Russian player chooses a Balkan minor power (not Bosnia).  Remove
      // any diplomacy markers belonging to another power.  Russia gains an
      // alliance with that power.  This event can replace another player's
      // alliance marker."
      const candidates = ["greece", "serbia", "bulgaria", "romania", "macedonia"]
        .filter((id) => G.spaces[id] && G.spaces[id].control !== null && !isPower(G.spaces[id].control));
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(
        G,
        ctx,
        actor,
        handler,
        candidates,
        "Eastern Orthodoxy: choose a Balkan minor power",
        resume,
        "东正教：选择一个巴尔干小国",
      );
    }
    case "powderKeg": {
      // The card data raises the WTT first (rule 23.1: on outbreak the rest of
      // the text is ignored); this handler is the "rest of the text".  Errata:
      // "Place 2 rebel armies in OT controlled spaces in the Balkans (they
      // cannot be placed in Istanbul), and place a 0 War of Independence
      // marker in each space."  The errata drops the two-different-spaces
      // clause, so the same space may take both armies.
      const candidates = Object.values(SPACES)
        .filter((s) => (s.flashpoints ?? []).includes("balkans")
          && s.id !== "istanbul" && G.spaces[s.id].control === "OT")
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        actor,
        "Powder Keg: choose an Ottoman-controlled Balkan space for the first rebel army",
        spaceOptions(G, candidates),
        {resume, special: handler, stage: "keg1", required: true},
        undefined,
        "火药桶：为第一支叛军选择奥斯曼控制的巴尔干空间",
      ));
      return false;
    }
    case "failedReforms": {
      const armies = Object.values(G.units).filter((u) => u.owner === "OT" && u.kind === "army" && u.steps === 2).slice(0, 2);
      for (const army of armies) army.steps = 1;
      drawCards(G, ctx, actor, 1);
      return true;
    }
    case "nationalism": {
      const candidates = POWERS.filter((p) => p !== actor && Object.values(SPACES).some((s) => s.nationalities?.length && G.spaces[s.id].control === p));
      const target = candidates[0] ?? "AU";
      if (G.powers[target].hand.length > 0) {
        const index = randomIndex(ctx, G.powers[target].hand.length);
        discardCard(G, target, G.powers[target].hand[index], "nationalism");
      } else changeStability(G, target, -1, ctx);
      changeStability(G, actor, 1, ctx);
      return true;
    }
    case "miscommunication": {
      G.flags.miscommunication = true;
      return true;
    }
    case "secretTreaty": {
      // "Choose a minor power allied with an enemy player.  Remove that
      // player's ally marker and replace it with your own."  The printed text
      // names no region, so every enemy-allied minor is a candidate, and the
      // actor's own 4.2.1 five-ally cap still bounds the gain.
      const candidates = Object.values(SPACES)
        .filter((s) => {
          const ally = G.spaces[s.id].ally;
          return typeof ally === "string" && isPower(ally) && ally !== actor
            && atWar(G, actor, ally) && canGainMinorAlly(G, actor, s.id);
        })
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Secret Treaty: choose a minor power allied with an enemy player", resume, "秘密条约：选择一个与敌方玩家结盟的小国");
    }
    case "indianOceanArms": {
      // "Decrease the value of a pacification marker by 1": the marker is the
      // player's choice, not the first one on the board.
      const candidates = Object.values(SPACES)
        .filter((s) => (G.spaces[s.id].pacification ?? 0) > 0)
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Indian Ocean Arms Trade: choose a pacification marker to reduce", resume, "印度洋军火贸易：选择要降低的绥靖标记");
    }
    case "flipReducedRebelToFull": {
      // Printed normal-event half: "flip a rebel army from reduced to full
      // strength. Draw an additional card."  The player chooses which rebel
      // army (the same choice the marker half gives), so offer every space that
      // holds a reduced rebel.  The marker half is the pre-roll response and
      // never reaches this handler.
      const spaces = reducedRebelSpaces(G);
      if (spaces.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(
        G,
        ctx,
        actor,
        handler,
        spaces,
        "Indian Ocean Arms Trade: choose a rebel army to flip to full strength",
        resume,
        "印度洋军火贸易：选择要翻回满编的减员叛军",
      );
    }
    case "internationalConference": {
      G.flags.crisisDrm = Number(G.flags.crisisDrm ?? 0) + 2;
      return true;
    }
    case "theUnitedStates": {
      if (G.persistent.acw) return true;
      // "American Trade: draw one card and gain a +1 card marker.  OR Carry a
      // Big Stick: place an American control marker in either Mexico or Japan."
      // The printed OR is the player's choice, not a die roll.
      const targets = ["mexico", "japan"].filter((id) => G.spaces[id]);
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "The United States: choose American Trade or Carry a Big Stick",
        [
          option("trade", "American Trade: draw a card and gain a +1 card marker", undefined, false, "美国贸易：抽 1 张牌并获得 +1 抽牌标记"),
          ...targets.map((id) => option(
            `marker:${id}`,
            `Carry a Big Stick: place an American marker in ${spaceLabel(id, "en")}`,
            {space: id},
            false,
            `挥舞大棒：在${spaceLabel(id, "zh_CN")}放置美国标记`,
          )),
        ],
        {resume, special: handler, owner: actor, required: true},
      ));
      return false;
    }
    case "papalInfluence": {
      // "event cannot be played after Italy unifies" and "you cannot trigger
      // this effect if you dominate the Italy flashpoint".
      if (G.persistent.italyUnified === true) return true;
      if (dominatedFlashpoints(G, actor).includes("italy")) return true;
      if (!G.spaces[PAPAL_STATES_SPACE]) return true;
      if (G.spaces[PAPAL_STATES_SPACE].ally === actor) {
        // Already allied: reach one of the other Italian minor powers.
        const targets = italianMinorSpaces(G).filter(
          (id) => id !== PAPAL_STATES_SPACE && G.spaces[id]?.ally !== actor,
        );
        return openSpecialSpace(
          G,
          ctx,
          actor,
          "papalInfluence",
          targets,
          "Papal Influence: choose another Italian minor power to ally",
          resume,
          "教宗影响：选择另一个意大利小国结盟",
        );
      }
      allyItalianMinor(G, actor, PAPAL_STATES_SPACE);
      if (papalInfluenceCardBonus(G, actor)) G.powers[actor].cardMarkers += 1;
      return true;
    }
    case "urabiRevolt": {
      // "Eliminate the minor power army in Egypt."  Then the printed auction:
      // the UK, France and the Ottomans may each play a card face down (not a
      // mandatory event), each rolls d6 + the card's CP (+2 with a diplomacy or
      // ally marker in Egypt) and the highest total controls all of Egypt.
      for (const id of EGYPTIAN_SPACES) {
        for (const u of landUnitsIn(G, id)) if (u.owner === "Egypt") removeUnit(G, u.id);
      }
      // With no bidders holding a card the auction still has to resolve (every
      // power rolls d6), so only an actually-opened decision interrupts play.
      if (openUrabiBid(G, ctx, resume, chainQueue(G, ["UK", "FR", "OT"]), actor)) return false;
      resolveUrabiAuction(G, ctx);
      return true;
    }
    case "economicPanic": {
      // "All players must either discard a random card or lose one stability.
      //  If a player chooses to discard a card but cannot do so they receive a
      //  -1 card marker."  Every uneliminated player is asked; the empty-hand
      //  conversion happens at the player's own step, not up front.
      return openEconomicPanicStep(G, ctx, resume, actor, panicQueue(G));
    }
    case "zulus": {
      placeNonPlayerCounter(G, "REBEL:Zulu", "rebelArmy", "south-africa", 1);
      const controller = G.spaces["south-africa"].control;
      if (isPower(controller)) G.powers[controller].cardMarkers -= 1;
      return true;
    }
    case "crackColonialTroops": {
      // A71 can make Egypt a colonial key, so read the live type.  "Place an
      // elite colonial EF in a colonial key you control (Russia can place it
      // in any space they control on the Asian submap)" — the player picks the
      // space.  The elite colonial EF arrives alone (it is an expedition, not
      // a corps attached to an army), so this placement carries 5.1.3's
      // placement exemption until the game has moved on (SETUP_PLACEMENT_FLAG).
      const candidates = Object.values(SPACES)
        .filter((s) => actor === "RU"
          ? SPACES[s.id].submap === "asia" && G.spaces[s.id].control === actor
          : effectiveKeyType(G, s.id) === "colonial" && G.spaces[s.id].control === actor)
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Crack Colonial Troops: choose a space", resume, "精锐殖民地部队：选择一个空间");
    }
    case "conquestCentralAsia": {
      G.spaces["central-asia"].homeOverride = "RU";
      setSpaceControl(G, "central-asia", "RU");
      placeUnit(G, "RU", "reserveArmy", "central-asia", 2);
      G.persistent.russianAsiaReserve = true;
      return true;
    }
    case "nationalistUprising": {
      const candidates = eligibleNationalistUprisingSpaces(G);
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Choose a space containing a minority nationality", resume, "选择一个包含少数民族的空间");
    }
    case "boerWars": {
      // "Place the Boer pacification marker in South Africa.  The Boers are
      // pacified on a roll of 11 or more."  This is one of 12.11.2's special
      // counters: it raises the roll target, it does not add +2 to the normal
      // 10+ marker (which made the Boers easier, the opposite of the print).
      G.spaces["south-africa"].pacification = 0;
      G.spaces["south-africa"].pacificationMarker = true;
      G.persistent.boers = "south-africa";
      const controller = G.spaces["south-africa"].control;
      if (isPower(controller)) G.powers[controller].cardMarkers -= 1;
      log(G, actor, "boerWars", {space: "south-africa"});
      return true;
    }
    case "mahdistWar": {
      const candidates = Object.values(SPACES)
        .filter((s) => s.region === "africa" && (isPower(G.spaces[s.id].influence) || isPower(G.spaces[s.id].control)))
        .map((s) => s.id);
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Choose an African space with a player marker", resume, "选择一个带玩家标记的非洲空间");
    }
    case "ourPlaceInTheSun": {
      G.powers[actor].flags.freeColonialCp = 5;
      return true;
    }
    case "navalArmsRace": {
      // "Choose one player with whom you are not allied.  That player must
      // either (1) be the UK, or (2) be adjacent to a naval box you are also
      // adjacent to."
      const targets = POWERS.filter(
        (p) => p !== actor &&
          !G.powers[p].eliminated &&
          !allied(G, actor, p) &&
          (p === "UK" || sharedNavalBox(G, actor, p)),
      );
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        "Naval Arms Race: choose a non-allied player (the UK, or a shared naval box)",
        powerOptions(targets),
        {resume, special: "navalArmsRace", owner: actor, required: true},
      ));
      return false;
    }
    case "empireOfTheSun": {
      // "Japan gains 1 naval unit.  Japan attempts to conquer either Korea or
      // Manchuria (active player's choice).  Do not increase the WTT."
      placeNonPlayerCounter(G, "Japan", "squadron", "japan", 2);
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Empire of the Sun: choose Korea or Manchuria",
        [
          option("korea", SPACES.korea.name, undefined, false, SPACES.korea.nameZh),
          option("manchuria", SPACES.manchuria.name, undefined, false, SPACES.manchuria.nameZh),
        ],
        {resume, special: "empireOfTheSun", stage: "target", owner: actor, required: true},
      ));
      return false;
    }
    case "diplomaticRecognition": {
      // "Flip a 0 WoI marker to its +1 side.  A space with a +1 WoI marker
      // immediately gains independence."  With more than one 0 marker the
      // active player chooses; the chosen space then runs 20.8's independence
      // sequence (displace non-minor units, losing player -1 stability, control
      // to the new minor), not just a silent control write on the first marker.
      const targets = Object.values(SPACES)
        .filter((s) => G.spaces[s.id]?.rebellion?.step === 0)
        .map((s) => s.id);
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(
        G, ctx, actor, handler, targets,
        "Diplomatic Recognition: choose a 0 WoI marker to flip",
        resume,
        "外交承认：选择一个 0 独立战争标记翻面",
      );
    }
    case "dreadnought": {
      // "Gain a dreadnought and place it in a friendly port space in Europe."
      // The port is the player's choice; a power with no friendly European
      // port gains nothing rather than docking in a foreign port.
      const candidates = Object.values(SPACES)
        .filter((s) => s.region === "europe" && (s.ports?.length ?? 0) > 0 && friendlyPort(G, actor, s.id))
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Dreadnought: choose a friendly European port", resume, "无畏舰：选择一个欧洲友方港口");
    }
    case "balkanWars": {
      // 23.1: "Increase the WTT by 1. If the Ottomans control space(s) in the
      // Balkans …".  The card prints TWO WTT increases, and each may incite a
      // crisis, so this handler can be reached a second time through a crisis
      // resume list.  Re-running the independence roll / step losses would be
      // wrong: the printed text says it happens once.  `balkanWarsDone` marks
      // the body as spent so the second arrival just continues the tail.
      if (G.flags.balkanWarsDone === G.resolvingCard) return true;
      if (G.resolvingCard) G.flags.balkanWarsDone = G.resolvingCard;
      const openBalkanIndependence = (candidates: SpaceId[]): boolean => {
        const needed = Math.min(2, candidates.length);
        if (needed === 0) return false;
        if (candidates.length <= needed) {
          // No choice to make: every remaining Ottoman Balkan space goes.
          for (const space of candidates) grantBalkanIndependence(G, space);
          return false;
        }
        openDecision(G, ctx, decision(
          "eventTargetSpace",
          actor,
          "The Balkan Wars: choose an Ottoman Balkan space to gain independence",
          spaceOptions(G, candidates),
          {resume, special: "balkanWars", stage: "independence", chosen: [], needed, candidates, owner: actor, required: true},
        ));
        return true;
      };
      // The card data raises the WTT first (rule 23.1: on outbreak the rest of
      // the text is ignored); this handler is the "rest of the text".
      // "If the Ottomans control space(s) in the Balkans other than Istanbul,
      // remove all Ottoman ally markers in the Balkans and roll a die."
      const otBalkan = BALKAN_SPACES.filter((id) => id !== "istanbul" && G.spaces[id].control === "OT");
      if (otBalkan.length > 0) {
        for (const space of BALKAN_SPACES) {
          if (G.spaces[space].ally === "OT") G.spaces[space].ally = null;
        }
        const nonPlayerArmies = BALKAN_SPACES.reduce(
          (sum, id) => sum + landUnitsIn(G, id).filter((u) => isArmyKind(u.kind) && !isPower(u.owner)).length,
          0,
        );
        const otArmies = BALKAN_SPACES.reduce(
          (sum, id) => sum + landUnitsIn(G, id).filter((u) => isArmyKind(u.kind) && u.owner === "OT").length,
          0,
        );
        const roll = die(ctx, 6) + nonPlayerArmies - otArmies;
        if (roll >= 5) {
          return !openBalkanIndependence(otBalkan);
        }
        // "all rebel armies in the Balkans and each independent Balkan minor
        // power army suffer a step loss."
        for (const space of BALKAN_SPACES) {
          for (const unit of landUnitsIn(G, space)) {
            if (!isArmyKind(unit.kind)) continue;
            const independentMinor = !isPower(unit.owner) && G.spaces[space].control === unit.owner;
            if (unit.kind === "rebelArmy" || independentMinor) damageUnit(G, unit.id, 1);
          }
        }
      }
      return true;
    }
    case "balkanWarsAward": {
      // "The active player gives Macedonia to Greece, Bulgaria, Serbia or the
      // Ottomans (a minor power must be independent)."
      return !openBalkanAward(G, ctx, resume, actor);
    }
    case "moroccanCrisis": {
      // "You and the player currently controlling Morocco may play a card
      // facedown ... Then, if not already involved, the UK may play a card to
      // help either side.  The chosen players roll a die adding the CP of the
      // card they played.  The player with the higher total gains control."
      const controller = G.spaces.morocco.control;
      if (!isPower(controller) || controller === actor) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      if (openMoroccanBid(G, ctx, resume, [actor, controller], actor, controller)) return false;
      resolveMoroccanAuction(G, ctx, actor, controller);
      return true;
    }
    case "bosnianCrisis": {
      setSpaceControl(G, "bosnia-herzegovina", "AU");
      G.spaces["bosnia-herzegovina"].homeOverride = "AU";
      // A103 grants Bosnians rights; A85 blocks the grant, not the annexation.
      if (!auCitizenshipBlocked(G) && !G.powers.AU.rights.includes("Bosnians")) {
        G.powers.AU.rights.push("Bosnians");
      }
      if (die(ctx, 6) >= 4) changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
      return true;
    }
    case "youngTurks": {
      // "Place an Ottoman elite corps with an Ottoman army.  Permanent: (1)
      // increase Turkish manpower by one and (2) the Ottoman player can field
      // 2 ECs instead of one."  `recruit` reads `otTwoElite` for the EC cap and
      // `otManpowerBonus` for the manpower ceiling.  A54 Failed Reforms is
      // printed "Cannot be played after The Young Turks", so record the turn
      // gate for `playability.ts#youngTurksBlocksFailedReforms`.
      const army = Object.values(G.units).find((u) => u.owner === "OT" && u.kind === "army");
      placeUnit(G, "OT", "eliteCorps", army?.space ?? "istanbul", 1);
      G.powers.OT.manpower += 1;
      G.persistent.otTwoElite = true;
      G.persistent.otManpowerBonus = 1;
      G.persistent.youngTurks = true;
      return true;
    }
    case "worldsFair": {
      // "In turn order, each player (including you) may discard a card of their
      // choice (players cannot discard a mandatory event)."
      return openWorldsFairStep(G, ctx, resume, actor, [...POWERS]);
    }
    case "highSeasFleet": {
      // "A non-British player of your choice gains one dreadnought."
      const targets = POWERS.filter((p) => p !== "UK" && !G.powers[p].eliminated);
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        "High Seas Fleet: choose the non-British player who gains a dreadnought",
        powerOptions(targets),
        {resume, special: "highSeasFleet", stage: "power", owner: actor, required: true},
      ));
      return false;
    }
    case "revolution1905": {
      // "The Russian player must either decrease their stability by 1 or
      // discard a random card (they must decrease their stability if they
      // cannot discard a card).  Draw an additional card."
      drawCards(G, ctx, actor, 1);
      const hasCards = G.powers.RU.hand.length > 0;
      if (!hasCards) {
        changeStability(G, "RU", -1, ctx);
        log(G, "RU", "stabilityOrCard", {choice: "stability", forced: true});
        return true;
      }
      // The choice belongs to Russia, so the decision is owned by that seat.
      openDecision(G, ctx, decision(
        "eventChoice",
        "RU",
        "Revolution of 1905: decrease stability by 1 or discard a random card",
        [
          option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
          option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
        ],
        {resume, special: handler, owner: actor, required: true},
      ));
      return false;
    }
    case "extremeMilitarism": {
      G.powers[actor].flags.reserveLimitBonus = 1;
      // A110: "If the Great War does not occur you receive -1 VP for playing
      // this event."  The charge is provisional: outbreakGreatWar refunds one
      // VP per recorded play once the GW does occur.
      if (G.gw === null) {
        G.powers[actor].vp -= 1;
        const key = `extremeMilitarism_${actor}`;
        G.flags[key] = Number(G.flags[key] ?? 0) + 1;
      }
      return true;
    }
    case "grantRightsOrCitizenship": {
      // A95 Death of Franz Joseph is the prerequisite A112 Franz Ferdinand
      // prints; the two cards share their effect text, so tag the state while
      // A95 itself resolves.  A85 blocks the grant itself but not the record
      // that Franz Joseph has died.
      if (G.resolvingCard === "IE-A095") G.persistent.franzJosephDead = true;
      if (auCitizenshipBlocked(G)) return true;
      // Printed OR: "grants full citizenship to a nationality that already has
      // rights. OR … grants rights to a nationality."  Open the choice when
      // both halves are legal; a single legal half resolves directly.
      const citizenshipCandidate = AU_NATIONALITIES.find(
        (nationality) => G.powers.AU.rights.includes(nationality) && !G.powers.AU.citizenship.includes(nationality),
      );
      const rightsCandidate = nextAuNationality(G.powers.AU.rights);
      if (citizenshipCandidate !== undefined && rightsCandidate !== undefined) {
        openDecision(G, ctx, decision(
          "eventChoice",
          actor,
          "AU grant: full citizenship for a nationality with rights, or rights for a nationality",
          [
            option("citizenship", "Grant full citizenship", undefined, false, "授予完整公民权"),
            option("rights", "Grant rights", undefined, false, "授予权利"),
          ],
          {resume, special: handler, stage: "mode"},
        ));
        return false;
      }
      if (citizenshipCandidate !== undefined) grantAuCitizenship(G, citizenshipCandidate);
      else if (rightsCandidate !== undefined) G.powers.AU.rights.push(rightsCandidate);
      return true;
    }
    case "germanGeneralStaff": {
      changeStability(G, "GE", 1, ctx);
      const retrievable = G.discard.filter((id) => ["response", "combat"].includes(cardById(id).type));
      // Printed OR: take a response/combat card from the discard pile, or gain
      // two elite corps.  With no eligible discard card only the EC option
      // remains.
      if (retrievable.length === 0) {
        grantEliteCorps(G, actor);
        return true;
      }
      const options = [
        option("card", "Take a response or combat card from the discard pile", undefined, false,
          "从弃牌堆取 1 张响应或战斗牌"),
        option("ec", "Gain two elite corps", undefined, false, "获得 2 个精英军"),
      ];
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "German General Staff: take a card or gain two elite corps",
        options,
        {resume, special: handler, stage: "mode"},
      ));
      return false;
    }
    case "sunNeverSets": {
      // The +1 stability is the card's declared `stability` effect already
      // applied by `resolveEffects`; repeating it here granted +2.
      //
      // The printed card is a choice between its two halves:
      //   naval — build 1 squadron or dreadnought, then 2 CP on EF,
      //           pacification and/or naval movement;
      //   india — flip the Indian Stability marker, spend up to 2 CP on Indian
      //           army steps or an EF in India/Bengal, and place/upgrade the
      //           Indian Fort.
      // The old handler resolved *both* halves at once (and always placed a
      // London squadron), so the UK never got to choose.
      const kinds = sunNeverSetsFleetKinds(G, "UK");
      const options: PendingOption[] = [];
      if (kinds.length > 0) {
        options.push(option(
          "naval",
          "Build 1 naval squadron or dreadnought and spend 2 CP on expeditionary force, pacification and/or naval movement",
          undefined,
          false,
          "建造 1 个分舰队/无畏舰，并花 2 CP 于远征军、绥靖或海军移动",
        ));
      }
      options.push(option(
        "india",
        "Flip the Indian Stability marker, spend up to 2 CP on Indian army steps or an EF in India/Bengal, and place/upgrade the Indian Fort",
        undefined,
        false,
        "将印度稳定翻到稳定面，花至多 2 CP 在印度/孟加拉建造印度军团或远征军，并放置/升级印度要塞",
      ));
      if (options.length === 1) {
        // No legal free fleet (no port slot or counter): the India half is the
        // only resolvable printed option, so do not make the seat click once.
        applySunNeverSetsIndia(G);
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Sun Never Sets: choose the naval build or the India option",
        options,
        {resume, special: handler, stage: "mode", required: true},
        undefined,
        "日不落：选择海军建造或印度选项",
      ));
      return false;
    }
    case "balanceOfPower": {
      // Option B of the card: "Playable as an event to gain 1 stability.  Draw
      // a card."  Option A (becoming the primary defender of a just-declared
      // war) is the dedicated `moves.playBalanceOfPower` path; the flag below
      // is the public record of either resolution.
      G.powers.UK.flags.balanceOfPower = true;
      changeStability(G, "UK", 1, ctx);
      drawCards(G, ctx, actor, 1);
      return true;
    }
    case "cityOfLightHome": {
      // The +1 stability is the card's declared `stability` effect already
      // applied by `resolveEffects`; repeating it here granted +2.
      G.cpRemaining += 3;
      // "…and 3 CP to spend.  Roll a die; if the result is less than or equal
      // to the current turn gain 1 City of Light point.  Before rolling you may
      // forgo X CP to apply a -X DRM to the die roll."  The CP arrive first and
      // the printed pre-roll offer must be put to the seat: rolling straight
      // away silently denied the DRM.  X is the card's own 3 CP (and never more
      // than the wallet holds); a lower roll is the better result here, so the
      // DRM is a real purchase.
      const spendable = Math.max(0, Math.min(3, G.cpRemaining));
      if (spendable === 0) {
        rollCityOfLight(G, ctx, 0);
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "The City of Light: forgo CP before rolling?",
        [
          option("x0", "Roll with no DRM", undefined, false, "无修正掷骰"),
          ...Array.from({length: spendable}, (_, index) => {
            const amount = index + 1;
            return option(
              `x${amount}`,
              `Spend ${amount} CP: -${amount} DRM`,
              undefined,
              false,
              `耗用 ${amount} CP：掷骰 -${amount}`,
            );
          }),
        ],
        {special: "cityOfLightHome", stage: "drm", resume},
        undefined,
        "光之城：掷骰前是否放弃 CP 换取掷骰修正？",
      ));
      return false;
    }
    case "auxArmes": {
      // Printed OR (the playbook calls the retrieval the card's "secondary
      // ability"): the war half — 2 reserve army steps, then the CP-valued war
      // declaration with its conquest clauses and win-stability bonus — or the
      // retrieval half — French Intervention or Papal Influence from the
      // discard pile, playable immediately.  With nothing retrievable only the
      // war half remains.
      const retrievable = ["IE-A046", "IE-A070"].filter((id) => G.discard.includes(id as CardId)) as CardId[];
      if (retrievable.length === 0) {
        applyAuxArmesWarHalf(G);
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "FR",
        "Aux Armes: declare war with 2 reserve army steps, or take French Intervention / Papal Influence from the discard pile",
        [
          option("war", "Gain 2 reserve army steps and declare war using this card's CP", undefined, false, "获得 2 个预备军步骤并用本牌 CP 宣战"),
          option("retrieve", "Take French Intervention or Papal Influence from the discard pile", undefined, false, "从弃牌堆取“法国干预”或“教宗影响”"),
        ],
        {resume, special: handler, stage: "mode"},
        undefined,
        "公民们，拿起武器！：用 2 个预备军步骤宣战，或从弃牌堆取“法国干预”或“教宗影响”",
      ));
      return false;
    }
    case "habsburgDynasty": {
      // "Choose an independent minor power in Europe.  Remove an opposing
      // player's diplomacy marker, if present, and gain an alliance with that
      // minor power."
      // 12.8: "Each minor power can only be allied with one player", so a
      // minor wearing another player's ally marker is out of reach — except a
      // German minor, whose marker the card's Special may remove.
      const candidates = Object.values(SPACES)
        .filter((s) => s.region === "europe"
          && s.minorHome !== undefined
          && G.spaces[s.id].control === s.minorHome
          && !isPower(G.spaces[s.id].control)
          && (!isPower(G.spaces[s.id].ally) || G.spaces[s.id].ally === "AU"
            || HABSBURG_GERMAN_MINORS.includes(s.id)))
        .map((s) => s.id);
      if (candidates.length === 0) {
        log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(
        G,
        ctx,
        "AU",
        handler,
        candidates,
        "Habsburg Dynasty: choose an independent European minor power",
        resume,
        "哈布斯堡王朝：选择一个独立的欧洲小国",
      );
    }
    case "kaiserreich": {
      // The printed card is a choice between its two options, both opening
      // with "Gain 1 stability":
      //   rights — grant rights to a nationality;
      //   citizenship — attempt to grant citizenship to a nationality that
      //   already has rights (roll 3+, +1 difficulty per nationality with
      //   citizenship; before rolling you may forgo the stability increase for
      //   a +2 DRM).  Playable after The Dual Monarchy has been played.
      const rightsCandidates = AU_NATIONALITIES.filter(
        (n) => auRightsDecision(G, n).allowed,
      );
      const citizenshipCandidates = AU_NATIONALITIES.filter((n) =>
        canGrantCitizenship(G, "AU", n).allowed,
      );
      const options: PendingOption[] = [];
      if (rightsCandidates.length > 0) {
        options.push(option("rights", "Grant rights to a nationality", undefined, false, "给予一个民族权利"));
      }
      if (citizenshipCandidates.length > 0) {
        options.push(option("citizenship", "Attempt to grant citizenship to a nationality with rights", undefined, false, "尝试给予已有权利民族完整公民权"));
      }
      if (options.length === 0) {
        changeStability(G, "AU", 1, ctx);
        log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      if (options.length === 1) {
        const mode = options[0].id;
        const candidates = mode === "rights" ? rightsCandidates : citizenshipCandidates;
        if (candidates.length === 1) {
          resolveKaiserreich(G, ctx, mode, candidates[0], resume, handler);
          return false;
        }
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        "Kaiserreich: grant rights, or attempt to grant citizenship",
        options,
        {resume, special: handler, stage: "mode", required: true},
        undefined,
        "帝国：给予权利，或尝试给予完整公民权",
      ));
      return false;
    }
    case "russoTurkishWars": {
      // "Then declare war against the Ottomans using this card's CP value."
      // The target and aim restrictions live in the card's declaration policy
      // (`engine/rules.ts`): only OT, either liberation or conquest, and the
      // 13.1.2 Balkan liberation exception / conquest penalty exemption.
      const candidates = balkanAllianceCandidates(G);
      if (candidates.length > 1) {
        // The card prints no order, so the Russian player chooses which of
        // their Balkan diplomacy markers becomes an alliance.
        openDecision(G, ctx, decision(
          "eventTargetSpace",
          "RU",
          "Russo-Turkish Wars: choose the Balkan minor to ally",
          candidates.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))),
          {special: "russoTurkishWarsAlliance"},
        ));
        grantWarDeclarationEntitlement(
          G,
          "RU",
          isCardId(G.resolvingCard) ? G.resolvingCard : RUSSO_TURKISH_WARS_HOME_CARD,
        );
        return false;
      }
      if (candidates.length === 1) gainMinorAlliance(G, "RU", candidates[0]);
      grantWarDeclarationEntitlement(
        G,
        "RU",
        isCardId(G.resolvingCard) ? G.resolvingCard : RUSSO_TURKISH_WARS_HOME_CARD,
      );
      return true;
    }
    case "godSaveTheTsar": {
      // The printed card is a choice between its two halves, both opening with
      // "Gain 1 stability":
      //   builds — spend 4 CP on recruitment and construct fort actions, with
      //            the printed "you can only gain 1 elite corps through this
      //            event" cap riding on the grant wallet;
      //   tsrr — attempt the Trans-Siberian Railroad: roll <= current turn.
      // A093 Nicholas II keeps its own gate on the stability grant ("Russia's
      // God Save the Tsar home card only grants a stability on a roll of 3 or
      // more"), rolled once per play before the chosen half resolves.
      openDecision(G, ctx, decision(
        "eventChoice",
        "RU",
        "God Save the Tsar: spend 4 CP on recruitment and construct fort actions, or attempt the Trans-Siberian Railroad",
        [
          option("builds", "Spend 4 CP on recruitment and construct fort actions", undefined, false, "花 4 CP 于征募和建造要塞"),
          option("tsrr", "Attempt the Trans-Siberian Railroad", undefined, false, "尝试修建西伯利亚铁路"),
        ],
        {resume, special: handler, stage: "mode", required: true},
        undefined,
        "天佑沙皇：花 4 CP 于征募和建造要塞，或尝试修建西伯利亚铁路",
      ));
      return false;
    }
    case "modernization": {
      // 12.13.1: "+1 stability" (the card's own printed first clause) and then
      // the offer round.  The card's 3 CP are not banked up front: only when no
      // player offers a card does the Ottoman seat "use their home card for 3 CP
      // worth of actions instead".
      changeStability(G, "OT", 1, ctx);
      // An industry slot that is already taken (A027 Foreign Investment parks a
      // card there) cannot receive a second chit, and overwriting it would make
      // the parked card vanish from every zone.  The offer round is skipped and
      // the home card is spent for its printed 3 CP.
      if (G.powers.OT.industryCard !== null) {
        G.cpRemaining += 3;
        log(G, "OT", "modernizationNoOffer", {cp: 3, reason: "industry-slot-full"});
        return true;
      }
      return openModernizationStep(G, ctx, resume, "OT", chainQueue(G, POWERS));
    }
    case "jihadWar": {
      // "Declare war against a power that controls an OT home space or RU using
      // this card's CP value … Do not increase the WTT or decrease your
      // stability."  The target list and penalty exemption are the card's
      // declaration policy.
      grantWarDeclarationEntitlement(
        G,
        "OT",
        isCardId(G.resolvingCard) ? G.resolvingCard : JIHAD_HOME_CARD,
      );
      return true;
    }
    case "bismarckWar": {
      // "Gain 1 stability.  Declare a war of unification using this card's CP
      // value."  The +1 stability is the card's declared `stability` effect
      // already applied by `resolveEffects`; repeating it here granted +2.
      // The declaration itself is an entitlement (errata 12.17: all the CP
      // from a card go into the war), consumed by `moves.declareWar`.  It is
      // the selected home card's own CP that funds the war.
      const card = G.resolvingCard;
      grantWarDeclarationEntitlement(
        G,
        "GE",
        isCardId(card) ? card : BISMARCK_HOME_CARD,
      );
      return true;
    }
    case "southGermanConfederationHome": {
      return true;
    }
    case "gwMinorPowerEntry": {
      // "Choose an independent minor power and roll a die.  On a roll of 5 or
      // more that power joins the GW on a side of your choice. … OR place a
      // strict neutrality marker on a minor power; powers with a strict
      // neutrality marker cannot join the GW."
      const minors = Object.values(SPACES)
        .filter((s) => s.minorHome && G.spaces[s.id].control === s.minorHome && !s.keyType)
        .map((s) => s.id);
      // The neutrality branch needs a minor that is not already marked; the
      // join branch needs one that is.
      const joinable = minors.filter((id) => G.spaces[id].strictNeutrality !== true);
      const markable = minors.filter((id) => G.spaces[id].strictNeutrality !== true);
      if (joinable.length === 0 && markable.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      const options = [
        ...(joinable.length > 0
          ? [option("join", "Roll for a minor power to join the GW", undefined, false, "掷骰让一个小国参战")]
          : []),
        ...(markable.length > 0
          ? [option("neutral", "Place a strict neutrality marker", undefined, false, "放置严格中立标记")]
          : []),
      ];
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Minor Power Entry: choose how this card resolves",
        options,
        {resume, special: handler, stage: "mode", owner: actor, required: true},
      ));
      return false;
    }
    case "gwMajorPowerEntry": {
      // The play itself is gated by `playGwCardMove` (GW #2 "cannot be played on
      // GW turn 0" except for Italy inside the Outbreak Step).  Here only who
      // can still join matters — the outbreak flag is spent by this very play.
      // The play already checked GW #2's timing; here only who can join matters.
      const majors = majorEntryCandidates(G, actor, "resolve");
      if (majors.length === 0) {
        // "Remove from the game and draw another card if neither Italy nor
        // the US can join."  `playGwCardMove` removes the card afterwards.
        G.flags.gwRemoveAfterEvent = G.resolvingCard ?? "";
        const replacement = drawReplacementGwCard(G, ctx, actor);
        log(G, actor, "gwMajorEntryNone", {drew: replacement !== null});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Major Power Entry: shift Italy or the US toward your alliance",
        majors.map((major) => major === "IT"
          ? option(
              major,
              `Italy (in ${italyAllianceBox(G)}; ${italyEntryOdds(italyAllianceBox(G))})`,
              undefined,
              false,
              `意大利（${italyAllianceBox(G)}；${italyEntryOdds(italyAllianceBox(G))}）`,
            )
          : option(
              major,
              `United States (now ${usAllianceBox(G)})`,
              undefined,
              false,
              `美国（当前 ${usAllianceBox(G)}）`,
            )),
        {resume, special: "gwMajorEntry"},
      ));
      return false;
    }
    case "gwCapableCommander": {
      G.persistent.gwCardFlipped = true;
      const facedown = facedownGwCombatCards(G);
      if (facedown.length === 0) return true;
      // GW-05's event mode chooses one facedown in-front card and flips it.
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Flip a facedown GW combat card faceup",
        facedown.map((entry, index) => {
          const card = cardById(entry.cardId);
          return option(
            `flip${index}`,
            `${card.title} (${POWER_DEFS[entry.holder]?.name ?? entry.holder})`,
            undefined,
            false,
            `${card.titleZh}（${POWER_DEFS[entry.holder]?.nameZh ?? entry.holder}）`,
          );
        }),
        {
          resume,
          special: "gwCombatFlip",
          flipTargets: facedown.map((entry) => ({holder: entry.holder, cardId: entry.cardId})),
        },
      ));
      return false;
    }
    case "gwSubmarines": {
      // "Choose a player that is not currently blockaded and was not blockaded
      // last turn, then roll a die."  The pre-roll modifier is a second
      // decision (see `resolveCardChain`).
      const blockedNow = G.gw?.blockaded ?? [];
      const blockedLast = G.gw?.blockadedLastTurn ?? [];
      const targets = POWERS.filter(
        (p) =>
          !G.powers[p].eliminated &&
          !blockedNow.includes(p) &&
          !blockedLast.includes(p),
      );
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        "Submarines: choose a player that is not blockaded now or last turn",
        powerOptions(targets),
        {resume, special: "gwSubmarines", stage: "target", owner: actor, required: true},
      ));
      return false;
    }
    case "gwPoliticalPressure": {
      // "Choose a player with a war budget of at least 2 CP. ... a player not
      // adjacent to any enemy armies can neither be targeted nor affected."
      const targets = POWERS.filter(
        (p) =>
          p !== actor &&
          !G.powers[p].eliminated &&
          (G.powers[p].gwBudget ?? 0) >= 2 &&
          adjacentToEnemyArmies(G, p),
      );
      if (targets.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetPower",
        actor,
        "Political Pressure: choose a player that must attack this GW turn",
        powerOptions(targets),
        {resume, special: "gwPoliticalPressure", owner: actor, required: true},
      ));
      return false;
    }
    case "gwExhaustion": {
      // "Neither event triggers on GW turn 0."  GW-10 is mandatory, so playing
      // it stays legal (27.3); only the event trigger is gated.
      if (gwExhaustionTurnZero(G)) {
        log(G, actor, "gwTurnZero", {card: G.resolvingCard ?? "IE-GW-10"});
        return true;
      }
      // "OR all players fighting in the GW lose 1 VP; this option can only be
      // chosen if there is currently a neutral player(s)."
      const options = [option("stability", "All major defeats cost 2 stability this turn", undefined, false, "本回合所有重大失败损失 2 点稳定度")];
      const neutrals = G.gw?.neutrals ?? [];
      if (neutrals.length > 0) options.push(option("vp", "All GW players lose 1 VP", undefined, false, "所有大战玩家失去 1 VP"));
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Exhaustion: choose this GW turn's effect",
        options,
        {resume, special: "gwExhaustion", owner: actor, required: true},
      ));
      return false;
    }
    default:
      log(G, actor, "unhandledSpecial", {handler, card: G.resolvingCard});
      return true;
  }
};

export const performEffect = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  effect: Effect,
  data: EffectContext,
  resume: Effect[],
): boolean => {
  switch (effect.type) {
    case "stability": {
      changeStability(G, powerOf(G, actor, effect.target), effect.delta, ctx);
      return true;
    }
    case "draw": {
      drawCards(G, ctx, powerOf(G, actor, effect.target), effect.count);
      return true;
    }
    case "discard": {
      const p = powerOf(G, actor, effect.target);
      const candidates = G.powers[p].hand.filter((id) => effect.allowHome || cardById(id).kind !== "home");
      for (let i = 0; i < effect.count && candidates.length > 0; i += 1) {
        const index = effect.random ? die(ctx, candidates.length) - 1 : 0;
        discardCard(G, p, candidates.splice(index, 1)[0], "eventDiscard");
      }
      return true;
    }
    case "wtt": {
      changeWtt(G, effect.delta, ctx, G.resolvingCard ?? undefined);
      if (G.wtt >= 5 && !G.gw?.active) {
        // 23.0/23.1: the crisis roll happens as soon as the WTT reaches 5, and
        // the rest of the inciting event is suspended until it resolves.
        openCrisisDecision(G, ctx, actor, resume);
        return false;
      }
      return true;
    }
    case "vp": {
      G.powers[powerOf(G, actor, effect.target)].vp += effect.delta;
      return true;
    }
    case "mpit": {
      const target = powerOf(G, actor, effect.target);
      G.powers[target].mpit[effect.track] += effect.amount;
      return true;
    }
    case "mpitChoice": {
      // 12.7: the CP buy influence on the Major Power Influence Track, one
      // marker per CP, and "players can move … MPIT markers belonging to other
      // powers … in any direction".  The decision therefore offers a column and
      // a track (two answers per marker served on one prompt), and it stays
      // open until the printed amount is fully allocated.
      openDecision(G, ctx, decision(
        "mpitAllocation",
        actor,
        "Allocate influence",
        mpitAllocationOptions(),
        {resume, amount: effect.amount, track: effect.track},
        undefined,
        "分配影响力",
      ));
      return false;
    }
    case "allianceShift": {
      // 8.4: the cap is enforced by the shared shift helper.
      const direction = effect.direction === "te" ? "te" : effect.direction === "ta" ? "ta" : "neutral";
      shiftAlliance(G, actor, direction, direction === "neutral" ? ALLIANCE_TRACK.length : effect.steps ?? 1);
      return true;
    }
    case "allianceResolution": {
      // Rule 8.6: a tied marker roll is the player's choice, so the action-
      // phase event suspends on the shared 20.9 `allianceTie` pending instead
      // of applying the deterministic default.
      return beginAllianceResolutionEvent(G, ctx, actor, resume, effect.preventNeutral);
    }
    case "placeInfluence":
    case "placeDiplomacy":
    case "removeInfluence":
    case "removeDiplomacy":
    case "minorAlliance":
    case "removeMinorAlliance":
    case "controlSpace":
    case "pacification":
    case "fort":
    case "units":
    case "removeUnits":
    case "rebel":
    case "minorIndependence": {
      const target = data.targetSpace;
      if (!target && effect.type !== "fort" && effect.type !== "units") {
        const filter = "filter" in effect ? effect.filter ?? {} : {};
        return openTargetSpace(G, ctx, actor, {type: "targetSpace", filter, then: [effect]}, resume);
      }
      switch (effect.type) {
        case "placeInfluence": {
          const id = target ?? legalSpaces(G, actor, effect.filter)[0];
          if (id && !rejectIndependentIndiaMarker(G, actor, id, "influence")) G.spaces[id].influence = actor;
          break;
        }
        case "placeDiplomacy": {
          const id = target ?? legalSpaces(G, actor, effect.filter)[0];
          if (id && !rejectIndependentIndiaMarker(G, actor, id, "diplomacy") && !G.spaces[id].diplomacy) G.spaces[id].diplomacy = actor;
          break;
        }
        case "removeInfluence": {
          const id = target;
          if (id && G.spaces[id].influence === actor) G.spaces[id].influence = null;
          break;
        }
        case "removeDiplomacy": {
          const id = target;
          if (id && G.spaces[id].diplomacy === actor) G.spaces[id].diplomacy = null;
          break;
        }
        case "minorAlliance": {
          const id = target;
          if (id && G.spaces[id].diplomacy === actor && !rejectIndependentIndiaMarker(G, actor, id, "ally")) {
            G.spaces[id].diplomacy = null;
            G.spaces[id].ally = actor;
          }
          break;
        }
        case "removeMinorAlliance": {
          const id = target;
          if (id && G.spaces[id].ally !== null) {
            G.spaces[id].ally = null;
          }
          break;
        }
        case "controlSpace": {
          const id = target;
          if (id && !rejectIndependentIndiaMarker(G, actor, id, "control")) {
            setSpaceControl(G, id, actor, {clearInfluence: true, clearDiplomacy: true});
          }
          break;
        }
        case "pacification": {
          const id = target;
          if (id) applyPacification(G, id, effect.value ?? 0);
          break;
        }
        case "fort": {
          const id = target ?? (effect.filter ? legalSpaces(G, actor, effect.filter)[0] : undefined);
          if (id && !effect.remove) G.spaces[id].fort = {power: actor, level: effect.level ?? 1};
          if (id && effect.remove) G.spaces[id].fort = null;
          break;
        }
        case "units": {
          const id = target ?? (effect.filter ? legalSpaces(G, actor, effect.filter)[0] : undefined);
          if (id) {
            const owner = effect.target && effect.target !== "self" ? effect.target : actor;
            for (let i = 0; i < effect.count; i += 1) {
              placeNonPlayerCounter(G, owner, effect.unit as Unit["kind"], id, effect.reduced ? 1 : 2);
            }
          }
          break;
        }
        case "removeUnits": {
          const id = target;
          if (id) {
            const victims = landUnitsIn(G, id).filter((u) => (effect.target === "self" ? u.owner === actor : u.owner !== actor));
            for (let i = 0; i < effect.count && i < victims.length; i += 1) removeUnit(G, victims[i].id);
          }
          break;
        }
        case "rebel": {
          const id = target;
          if (id) {
            const rebellion = G.spaces[id].rebellion ?? {minor: effect.nationality ?? "Rebels", step: 0 as const, rebels: []};
            G.spaces[id].rebellion = rebellion;
            for (let i = 0; i < (effect.count ?? 1); i += 1) {
              const rebel = placeNonPlayerCounter(G, `REBEL:${rebellion.minor}`, "rebelArmy", id, 2);
              if (rebel) rebellion.rebels.push(rebel.id);
            }
          }
          break;
        }
        case "minorIndependence": {
          const id = target;
          if (id) {
            setSpaceControl(G, id, G.spaces[id].rebellion?.minor ?? "Independent");
            G.spaces[id].rebellion = null;
          }
          break;
        }
      }
      return true;
    }
    case "reserve": {
      addReserve(G, powerOf(G, actor, effect.target), effect.count);
      return true;
    }
    case "industry": {
      const target = powerOf(G, actor, effect.target);
      G.powers[target].industry = Math.max(0, Math.min(maxIndustryOf(G, target), G.powers[target].industry + effect.delta));
      return true;
    }
    case "keys": {
      const p = G.powers[powerOf(G, actor, effect.target)];
      if (effect.territorial) p.territorialKeys += effect.territorial;
      if (effect.colonial) p.colonialKeys += effect.colonial;
      if (effect.arab) p.arabKeys = (p.arabKeys ?? 0) + effect.arab;
      return true;
    }
    case "manpower": {
      const target = powerOf(G, actor, effect.target);
      G.powers[target].manpower = Math.max(0, G.powers[target].manpower + effect.delta);
      return true;
    }
    case "cityOfLight": {
      G.powers.FR.cityOfLight = Math.max(0, Math.min(6, (G.powers.FR.cityOfLight ?? 0) + effect.delta));
      return true;
    }
    case "indiaStability": {
      // 33.2.2: flipping the marker to unstable while it is already unstable
      // triggers the independence sequence; independence is permanent.
      if (G.powers.UK.indiaIndependent === true) {
        G.powers.UK.indiaStable = false;
      } else if (effect.stable === false && G.powers.UK.indiaStable === false) {
        applyIndiaIndependence(G);
      } else {
        G.powers.UK.indiaStable = effect.stable;
      }
      return true;
    }
    case "tsrr": {
      G.powers.RU.tsrr = effect.complete ?? true;
      return true;
    }
    case "flag": {
      const duration = effect.duration ?? "game";
      const scope = effect.scope ?? "self";
      if (duration === "game") {
        // Permanent flags live in the public `persistent` bag, except A75-style
        // per-player grants which belong to each recipient's own bag.
        if (scope === "others") {
          for (const power of flagRecipients(actor, scope)) G.powers[power].flags[effect.flag] = effect.value;
        } else {
          G.persistent[effect.flag] = effect.value;
        }
      } else if (duration === "war" && G.war) {
        // War-duration flags live directly on `G.flags`; combat reads them
        // there (e.g. A023/A024 write `warLandDrm`).  `"others"` war cards
        // would target each other power instead.
        if (scope === "others") {
          for (const power of flagRecipients(actor, scope)) G.powers[power].flags[effect.flag] = effect.value;
        } else {
          G.flags[effect.flag] = effect.value;
        }
      } else if (scope === "global") {
        // A85 Hungarian Obstinacy is a public Austria-wide restriction: every
        // reader (`canGrantCitizenship`, `auRightsDecision`, the AU card
        // handlers) reads the single `G.flags` slot, whichever power played it.
        G.flags[effect.flag] = effect.value;
      } else {
        for (const power of flagRecipients(actor, scope)) G.powers[power].flags[effect.flag] = effect.value;
      }
      return true;
    }
    case "removeCard": {
      if (effect.card) removeCard(G, effect.card);
      return true;
    }
    case "removeThisCard": {
      if (G.resolvingCard) removeCard(G, G.resolvingCard);
      return true;
    }
    case "drawReplacement": {
      drawCards(G, ctx, actor, 1);
      return true;
    }
    case "war": {
      openDecision(G, ctx, decision("eventChoice", actor, "Declare war", [
        option("conquest", "War of conquest", undefined, false, "征服战争"),
        option("liberation", "War of liberation", undefined, false, "解放战争"),
        option("unification", "War of unification", undefined, false, "统一战争"),
      ], {resume, special: "warDeclaration", free: effect.free}));
      return false;
    }
    case "peace": {
      G.flags.peaceOffered = true;
      return true;
    }
    case "shiftAllianceOf": {
      const target = powerOf(G, actor, effect.target);
      const direction = effect.direction === "te" ? "te" : effect.direction === "ta" ? "ta" : "neutral";
      shiftAlliance(G, target, direction, direction === "neutral" ? ALLIANCE_TRACK.length : 1);
      return true;
    }
    case "suez": {
      G.persistent.suezCanal = effect.build ?? true;
      if (effect.blockedBy === false) delete G.persistent.suezBlockedBy;
      else if (effect.blockedBy !== undefined) G.persistent.suezBlockedBy = effect.blockedBy;
      return true;
    }
    case "italy": {
      if (effect.action === "unify") {
        unifyItaly(G, ctx, actor);
        return true;
      }
      if (effect.action === "roll" || effect.action === "table") {
        return italyTable(G, ctx, actor, {interactive: true});
      }
      return true;
    }
    case "meiji": {
      return doSpecial(G, ctx, actor, "meijiRestoration", {}, resume);
    }
    case "americanCivilWar": {
      G.persistent.acw = true;
      if (effect.side) G.persistent.acwSide = effect.side;
      return true;
    }
    case "jihad": {
      G.powers.OT.jihad = (G.powers.OT.jihad ?? 0) + effect.count;
      return true;
    }
    case "germanUnificationCheck": {
      checkGermanUnification(G, ctx);
      return true;
    }
    case "italianUnificationCheck": {
      checkItalianUnification(G, ctx, actor);
      return true;
    }
    case "crisis": {
      openCrisisDecision(G, ctx, actor, resume);
      return false;
    }
    case "choice": {
      openDecision(G, ctx, decision(
        "eventChoice",
        actor,
        "Choose",
        effect.options.map((o, i) => option(`opt${i}`, o.label, undefined, false, o.labelZh)),
        {resume, options: effect.options.map((o) => o.effects)},
      ));
      return false;
    }
    case "targetSpace": {
      return openTargetSpace(G, ctx, actor, effect, resume);
    }
    case "targetPower": {
      return openTargetPower(G, ctx, actor, effect, resume);
    }
    case "if": {
      // Conditions are evaluated by dedicated code paths; unknown conditions
      // are treated as true so an event is never silently dropped.
      const branch = effect.condition.startsWith("!") ? effect.otherwise ?? [] : effect.then;
      return resolveEffects(G, ctx, actor, branch, data);
    }
    case "special": {
      return doSpecial(G, ctx, actor, effect.handler, effect.args ?? {}, resume);
    }
    case "note":
      return true;
    default:
      return true;
  }
};

/** H-GE-2's "gain two elite corps"; ECs must stack with an army (5.1.3). */
const grantEliteCorps = (G: ImperialElegyState, power: Power, count = 2): number => {
  const army = Object.values(G.units).find(
    (unit) => unit.owner === power && unit.space !== null && unit.space !== undefined && isArmyKind(unit.kind),
  );
  if (!army || !army.space) {
    log(G, power, "noLegalTarget", {card: G.resolvingCard});
    return 0;
  }
  let placed = 0;
  for (let i = 0; i < count; i += 1) {
    if (!hasCounterFor(G, power, "eliteCorps")) break;
    placeUnit(G, power, "eliteCorps", army.space, 1);
    placed += 1;
  }
  if (placed > 0) log(G, power, "eliteCorpsGained", {space: army.space, count: placed});
  return placed;
};

/** H-AU-7's Special names exactly these three German minors. */
const HABSBURG_GERMAN_MINORS: readonly SpaceId[] = ["bavaria", "saxony", "hanover"];

/** A046 French Intervention: "(or moves an EF)" — the chosen EF teleports. */
const moveFrenchInterventionEf = (G: ImperialElegyState, unitId: string, space: SpaceId): void => {
  const unit = G.units[unitId];
  if (!unit || unit.kind !== "expeditionary" || unit.owner !== "FR") return;
  if (unit.space) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((id) => id !== unitId);
  unit.space = space;
  G.spaces[space].units.push(unitId);
};

/** "After playing this card, if you are allied with at least two German minor powers gain a +1 card marker." */
const finishHabsburgDynasty = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): void => {
  gainMinorAlliance(G, "AU", space);
  const germanAllies = HABSBURG_GERMAN_MINORS.filter((id) => G.spaces[id]?.ally === "AU");
  if (germanAllies.length >= 2) {
    G.powers.AU.cardMarkers += 1;
    log(G, "AU", "habsburgCardMarker", {minors: germanAllies.join(",")});
  }
};

/**
 * H-AU-8 Kaiserreich: resolve the chosen half of the printed two-option card.
 * Both options open with "Gain 1 stability"; the citizenship attempt may forgo
 * it for a +2 DRM before the roll (3+, +1 difficulty per nationality that
 * already has citizenship — the shared 33.4.1 mechanic).
 */
const resolveKaiserreich = (
  G: ImperialElegyState,
  ctx: Ctx,
  mode: string,
  nationality: string,
  resume: Effect[],
  special: string,
  sacrificeStability = false,
): void => {
  if (mode === "citizenship") {
    const decision = canGrantCitizenship(G, "AU", nationality, {sacrificeStability});
    if (!decision.allowed) {
      changeStability(G, "AU", 1, ctx);
      log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
      return;
    }
    if (sacrificeStability && decision.requiresStabilityLoss) changeStability(G, "AU", -1, ctx);
    else changeStability(G, "AU", 1, ctx);
    const roll = die(ctx, 6);
    const success = roll >= decision.rollNeeded;
    if (success) grantAuCitizenship(G, nationality);
    log(G, "AU", "auCitizenshipRoll", {
      nationality,
      roll,
      needed: decision.rollNeeded,
      success,
      stabilitySpent: decision.requiresStabilityLoss,
    });
    return;
  }
  const rights = auRightsDecision(G, nationality);
  if (!rights.allowed) {
    changeStability(G, "AU", 1, ctx);
    log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
    return;
  }
  changeStability(G, "AU", 1, ctx);
  G.powers.AU.rights.push(nationality);
  log(G, "AU", "auRightsGranted", {nationality});
};

/** Resolve a decision produced by a card effect. */
export const resolveCardDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
  optData: Record<string, unknown>,
): void => {
  const context = pending.context ?? {};
  const resume = (context.resume as Effect[] | undefined) ?? [];
  const special = context.special as string | undefined;
  const actor = pending.power;
  // The multi-step card chains own their own bookkeeping: they must run before
  // the generic target/choice branches below.
  if (special !== undefined && CARD_CHAIN_SPECIALS.has(special)) {
    resolveCardChain(G, ctx, pending, optionId);
    return;
  }
  const data: EffectContext = {...context, choice: optionId, targetSpace: optData.space as SpaceId | undefined, targetPower: optData.power as Power | undefined};
  if (special === "cityOfLightHome" && context.stage === "drm") {
    // H-FR-5: the seat's pre-roll purchase.  `xN` spends N of the card's CP for
    // a -N DRM; `x0` rolls plainly.  The CP belong to this impulse's wallet, so
    // they are charged through the normal spend path rather than by decrementing
    // the raw counter.
    const amount = optionId === "x0" ? 0 : Math.max(0, Number(optionId.slice(1)) || 0);
    // The DRM is only bought when the CP are actually paid; a short wallet rolls
    // plainly rather than granting the discount for free.
    const paid = amount > 0 && spendCpFor(G, actor, amount) ? amount : 0;
    rollCityOfLight(G, ctx, paid);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "grantRightsOrCitizenship" && context.stage === "mode") {
    // A95/A112's printed OR choice.  Each half targets its first eligible
    // nationality: citizenship needs a rights-holder without citizenship,
    // rights the next nationality without rights.
    if (optionId === "citizenship") {
      const candidate = AU_NATIONALITIES.find(
        (nationality) => G.powers.AU.rights.includes(nationality) && !G.powers.AU.citizenship.includes(nationality),
      );
      if (candidate !== undefined) grantAuCitizenship(G, candidate);
    } else if (optionId === "rights") {
      const candidate = nextAuNationality(G.powers.AU.rights);
      if (candidate !== undefined) G.powers.AU.rights.push(candidate);
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "auxArmes" && context.stage === "mode") {
    if (optionId === "retrieve") {
      const retrievable = ["IE-A046", "IE-A070"].filter((id) => G.discard.includes(id as CardId)) as CardId[];
      // Taking is mandatory when one is in the discard; the free-play marker
      // lets `playCard` ignore 12.0's one-card limit for that exact card once.
      openDecision(G, ctx, decision(
        "eventChoice",
        "FR",
        "Aux Armes: take French Intervention or Papal Influence from the discard pile",
        retrievable.map((id) => option(`take:${id}`, cardById(id).title, {card: id}, false, cardById(id).titleZh)),
        {resume: context.resume, special, stage: "retrieve"},
      ));
      return;
    }
    applyAuxArmesWarHalf(G);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "auxArmes" && context.stage === "retrieve") {
    const separator = optionId.indexOf(":");
    const cardId = (optData.card as CardId | undefined) ??
      (separator >= 0 ? optionId.slice(separator + 1) as CardId : undefined);
    if (cardId !== undefined && G.discard.includes(cardId) && ["IE-A046", "IE-A070"].includes(cardId)) {
      G.discard = G.discard.filter((id) => id !== cardId);
      G.powers.FR.hand.push(cardId);
      // Public marker: `playCard` may spend this one card despite the impulse
      // already having played the home card.  A second play is still refused.
      G.powers.FR.flags.auxArmesFreePlay = cardId;
      log(G, "FR", "cardTaken", {card: cardId, from: "discard"});
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "powderKeg" && (context.stage === "keg1" || context.stage === "keg2")) {
    const space = optionId as SpaceId;
    G.spaces[space].rebellion = G.spaces[space].rebellion ?? {minor: "Balkans", step: 0, rebels: []};
    const rebel = placeNonPlayerCounter(G, "REBEL:Balkans", "rebelArmy", space, 2);
    if (rebel) G.spaces[space].rebellion!.rebels.push(rebel.id);
    if (context.stage === "keg1") {
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        actor,
        "Powder Keg: choose an Ottoman-controlled Balkan space for the second rebel army",
        spaceOptions(G, Object.values(SPACES)
          .filter((s) => (s.flashpoints ?? []).includes("balkans")
            && s.id !== "istanbul" && G.spaces[s.id].control === "OT")
          .map((s) => s.id)),
        {resume: context.resume, special, stage: "keg2", required: true},
        undefined,
        "火药桶：为第二支叛军选择奥斯曼控制的巴尔干空间",
      ));
      return;
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "nationalistUprising" && context.stage === "victimChoice") {
    const controller = pending.power;
    if (optionId === "discard" && G.powers[controller].hand.length > 0) {
      const index = randomIndex(ctx, G.powers[controller].hand.length);
      discardCard(G, controller, G.powers[controller].hand[index], "nationalistUprising");
    } else {
      changeStability(G, controller, -1, ctx);
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "frenchIntervention" && context.stage === "efMode") {
    const space = context.space as SpaceId;
    if (optionId === "place") {
      if (hasCounterFor(G, "FR", "expeditionary")) placeUnit(G, "FR", "expeditionary", space, 1);
    } else if (optionId.startsWith("move:")) {
      moveFrenchInterventionEf(G, optionId.slice("move:".length), space);
    }
    attemptPacification(G, ctx, "FR", space, 0);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "habsburgDynasty" && context.stage === "germanAlly") {
    const space = context.space as SpaceId;
    if (optionId === "remove" && isPower(context.foreignAlly)) {
      const ally = context.foreignAlly as Power;
      G.spaces[space].ally = null;
      log(G, "AU", "minorAllianceRemoved", {space, by: ally});
    }
    if (optionId === "remove") finishHabsburgDynasty(G, ctx, space);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "kaiserreich") {
    const stage = String(context.stage ?? "mode");
    if (stage === "mode") {
      const candidates = optionId === "rights"
        ? AU_NATIONALITIES.filter((n) => auRightsDecision(G, n).allowed)
        : AU_NATIONALITIES.filter((n) => canGrantCitizenship(G, "AU", n).allowed);
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        optionId === "rights"
          ? "Kaiserreich: choose the nationality to grant rights"
          : "Kaiserreich: choose the nationality to attempt citizenship",
        candidates.map((n) => option(n, n, undefined, false, nationalityLabel(n, "zh_CN"))),
        {resume: context.resume, special, stage: "nationality", mode: optionId, required: true},
        undefined,
        optionId === "rights" ? "帝国：选择给予权利的民族" : "帝国：选择尝试公民权的民族",
      ));
      return;
    }
    if (stage === "nationality") {
      const mode = String(context.mode ?? "rights");
      if (mode === "rights") {
        resolveKaiserreich(G, ctx, mode, optionId, context.resume as Effect[], special);
        return;
      }
      // "Before rolling, you may forgo the stability increase to apply a +2
      // DRM to the citizenship roll."
      const citizenshipDecision = canGrantCitizenship(G, "AU", optionId);
      if (!citizenshipDecision.stabilitySacrificeAvailable || citizenshipDecision.existingCitizenships + citizenshipDecision.baseDifficulty > 6) {
        resolveKaiserreich(G, ctx, mode, optionId, context.resume as Effect[], special);
        return;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        "Kaiserreich: forgo the stability increase for a +2 DRM?",
        [
          option("keep", "Keep the stability increase", undefined, false, "保留稳定 +1"),
          option("sacrifice", "Forgo it for a +2 DRM", undefined, false, "放弃稳定 +1 换取 +2 DRM"),
        ],
        {resume: context.resume, special, stage: "sacrifice", mode, nationality: optionId, required: true},
        undefined,
        "帝国：是否放弃稳定 +1 换取 +2 DRM？",
      ));
      return;
    }
    if (stage === "sacrifice") {
      resolveKaiserreich(
        G,
        ctx,
        String(context.mode ?? "citizenship"),
        String(context.nationality ?? ""),
        context.resume as Effect[],
        special,
        optionId === "sacrifice",
      );
      return;
    }
  }
  if (special === "godSaveTheTsar") {
    const stage = String(context.stage ?? "mode");
    if (stage === "mode") {
      // A093 Nicholas II gates the shared "Gain 1 stability" of both halves.
      const stabilityRoll = die(ctx, 6);
      if (G.persistent.nicholasII !== true || stabilityRoll >= 3) changeStability(G, "RU", 1, ctx);
      if (optionId === "tsrr") {
        const roll = die(ctx, 6);
        const complete = roll <= G.turn;
        if (complete) G.powers.RU.tsrr = true;
        log(G, "RU", "godSaveTsrr", {roll, complete});
      } else {
        G.powers.RU.flags.freeBuildCp = 4;
        G.flags.godSaveTsarEc = false;
        log(G, "RU", "godSaveBuilds", {cp: 4});
      }
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
  }
  if (special === "sunNeverSets") {
    const stage = String(context.stage ?? "mode");
    if (stage === "mode" && optionId === "naval") {
      const kinds = sunNeverSetsFleetKinds(G, actor);
      if (kinds.length > 1) {
        // "Build 1 naval squadron or Dreadnought": both counters and a legal
        // port are available, so the printed ship type is the player's choice.
        openDecision(G, ctx, decision(
          "eventChoice",
          actor,
          "Sun Never Sets: build a squadron or a dreadnought",
          [
            option("squadron", "Build a squadron", undefined, false, "建造 1 个分舰队"),
            option("dreadnought", "Build a dreadnought", undefined, false, "建造 1 艘无畏舰"),
          ],
          {resume: context.resume, special, stage: "fleet", required: true},
          undefined,
          "日不落：建造分舰队还是无畏舰",
        ));
        return;
      }
      if (kinds.length === 1) placeSunNeverSetsFleet(G, actor, kinds[0]);
      G.powers[actor].flags.freeOperationCp = 2;
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    if (stage === "mode" && optionId === "india") {
      applySunNeverSetsIndia(G);
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    if (stage === "fleet" && (optionId === "squadron" || optionId === "dreadnought")) {
      const kind = optionId as SunNeverSetsFleet;
      if (sunNeverSetsFleetKinds(G, actor).includes(kind)) placeSunNeverSetsFleet(G, actor, kind);
      G.powers[actor].flags.freeOperationCp = 2;
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
  }
  if (special === "germanGeneralStaff") {
    const stage = String(context.stage ?? "mode");
    if (stage === "mode") {
      if (optionId === "ec") {
        grantEliteCorps(G, actor);
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      if (optionId === "card") {
        const retrievable = G.discard.filter((id) => ["response", "combat"].includes(cardById(id).type));
        if (retrievable.length > 0) {
          openDecision(G, ctx, decision(
            "eventChoice",
            actor,
            "German General Staff: choose a card from the discard pile",
            retrievable.map((id) => option(id, cardById(id).title, undefined, false, cardById(id).titleZh)),
            {resume: context.resume, special, stage: "card"},
          ));
          return;
        }
      }
    }
    if (stage === "card") {
      if (G.discard.includes(optionId) && ["response", "combat"].includes(cardById(optionId).type)) {
        G.discard = G.discard.filter((id) => id !== optionId);
        G.powers[actor].hand.push(optionId);
      }
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
  }
  if (special === "divideAndConquer") {
    // A25 is resolved entirely from the option ids (`pacify:<space>`,
    // `rebel:<space>`, `egypt`, then the EF choice), so the printed card no
    // longer silently picks the first legal space or removes a rebel anywhere.
    const stage = String(context.stage ?? "mode");
    const chosenSpace = (optData.space as SpaceId | undefined) ?? (context.space as SpaceId | undefined);
    if (stage === "ef" && chosenSpace !== undefined) {
      if (optionId === "new") {
        if (hasCounterFor(G, actor, "expeditionary") && efDestinationAllowed(G, chosenSpace, actor)) {
          placeUnit(G, actor, "expeditionary", chosenSpace, 1);
        }
      } else if (optionId.startsWith("move:")) {
        const unitId = optionId.slice("move:".length);
        const unit = G.units[unitId];
        if (unit && unit.kind === "expeditionary" && unit.owner === actor) {
          if (unit.space) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((id) => id !== unitId);
          unit.space = chosenSpace;
          if (!G.spaces[chosenSpace].units.includes(unitId)) G.spaces[chosenSpace].units.push(unitId);
        }
      }
      G.spaces[chosenSpace].pacification = G.spaces[chosenSpace].pacification ?? 0;
      attemptPacification(G, ctx, actor, chosenSpace, 0);
      log(G, actor, "divideAndConquer", {mode: "rebel", space: chosenSpace});
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    if (stage === "mode") {
      if (optionId === "egypt") {
        for (const id of EGYPTIAN_SPACES) {
          for (const unit of landUnitsIn(G, id)) if (unit.owner === "Egypt") removeUnit(G, unit.id);
          setSpaceControl(G, id, "OT", {clearInfluence: true, clearDiplomacy: true});
        }
        log(G, actor, "divideAndConquer", {mode: "egypt"});
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      const separator = optionId.indexOf(":");
      const space = (optData.space as SpaceId | undefined) ??
        (separator >= 0 ? optionId.slice(separator + 1) as SpaceId : undefined);
      if (space !== undefined && optionId.startsWith("pacify:")) {
        applyPacification(G, space, 2);
        attemptPacification(G, ctx, actor, space, 0);
        log(G, actor, "divideAndConquer", {mode: "pacify", space});
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      if (space !== undefined && optionId.startsWith("rebel:")) {
        const rebel = landUnitsIn(G, space).find((unit) => unit.kind === "rebelArmy");
        if (rebel) removeUnit(G, rebel.id);
        const efOptions: PendingOption[] = [];
        if (hasCounterFor(G, actor, "expeditionary") && efDestinationAllowed(G, space, actor)) {
          efOptions.push(option("new", "Place a new EF here", {space}, false, "在此放置 1 支新远征军"));
        }
        for (const unit of unitsOfPower(G, actor).filter((u) => u.kind === "expeditionary")) {
          const from = unit.space ? spaceLabel(unit.space, "en") : "the reserve box";
          const fromZh = unit.space ? spaceLabel(unit.space, "zh_CN") : "预备箱";
          efOptions.push(option(`move:${unit.id}`, `Move the EF from ${from} here`, {space}, false, `将${fromZh}的远征军移到这里`));
        }
        efOptions.push(option("none", "Do not place or move an EF", {space}, false, "不放置或移动远征军"));
        closeDecision(G, ctx);
        openDecision(G, ctx, decision(
          "eventChoice",
          actor,
          "Divide and Conquer: place or move an EF, then pacify",
          efOptions,
          {resume: context.resume, special, stage: "ef", space},
        ));
        return;
      }
    }
  }
  if (pending.kind === "eventTargetSpace") {
    const space = optionId;
    data.targetSpace = space;
    if (special === "colonialConflict") {
      const value = SPACES[space]?.type === "navalBase" ? 2 : 0;
      applyPacification(G, space, value);
    } else if (special === "quagmire") {
      // "decrease the value of their pacification marker by 2 to a minimum of 0"
      applyPacification(G, space, -2);
      // "Give a -1 card marker to any player that is pacifying a space."
      const p = G.spaces[space].control;
      const pacifier = isPower(p) ? p : (isPower(G.spaces[space].influence) ? G.spaces[space].influence as Power : null);
      if (pacifier !== null) G.powers[pacifier].cardMarkers -= 1;
      log(G, actor, "quagmire", {space, pacifier});
    } else if (special === "looseGrip") {
      if (!rejectIndependentIndiaMarker(G, actor, space, "control")) {
        setSpaceControl(G, space, actor);
        log(G, actor, "looseGrip", {space});
      }
    } else if (special === "berlinConference") {
      if (!rejectIndependentIndiaMarker(G, actor, space, "influence")) G.spaces[space].influence = actor;
    } else if (special === "folieDeGrandeur") {
      // 12.11 places a 0-value marker (2 on a naval base); the card names no
      // bonus value, so the placed marker is the printed default.
      applyPacification(G, space, SPACES[space]?.type === "navalBase" ? 2 : 0);
    } else if (special === "habsburgDynasty") {
      // "Remove an opposing player's diplomacy marker, if present, and gain an
      // alliance with that minor power.  Special: If you choose a German minor
      // power (Bavaria, Saxony or Hanover) you may remove an opposing player's
      // alliance marker from the chosen space."
      const foreignAlly = isPower(G.spaces[space].ally) && G.spaces[space].ally !== "AU"
        ? G.spaces[space].ally as Power
        : null;
      if (foreignAlly !== null) {
        openDecision(G, ctx, decision(
          "eventChoice",
          "AU",
          "Habsburg Dynasty: remove the opposing alliance marker?",
          [
            option("remove", `Remove the ${minorLabel(foreignAlly, "en")} alliance marker`, undefined, false, `移除${minorLabel(foreignAlly, "zh_CN")}的联盟标记`),
            option("keep", "Keep the marker and skip the alliance", undefined, false, "保留标记并放弃结盟"),
          ],
          {resume: context.resume, special, stage: "germanAlly", space, foreignAlly},
          undefined,
          "哈布斯堡王朝：是否移除对手的联盟标记？",
        ));
        return;
      }
      finishHabsburgDynasty(G, ctx, space);
    } else if (special === "easternOrthodoxy") {
      // "Remove any diplomacy markers belonging to another power.  Russia gains
      // an alliance with that power."
      G.spaces[space].diplomacy = null;
      G.spaces[space].ally = "RU";
      log(G, "RU", "minorAlliance", {space});
    } else if (special === "russoTurkishWarsAlliance") {
      gainMinorAlliance(G, actor, space);
    } else if (special === "greatGame") {
      if (!rejectIndependentIndiaMarker(G, actor, space, "influence")) {
        if (G.spaces[space].influence !== actor) G.spaces[space].influence = actor;
        G.spaces[space].pacification = G.spaces[space].pacification ?? 0;
        placeUnit(G, actor, "expeditionary", space, 1);
        // "Then immediately make a pacification roll in the chosen space."
        attemptPacification(G, ctx, actor, space, 0);
      }
    } else if (special === "dreadnought") {
      // "Gain a dreadnought and place it in a friendly port space in Europe."
      placeUnit(G, actor, "dreadnought", space, 2);
      // "Special: if this is the first card you play this turn, gain an
      // additional dreadnought."  `playCard` stamps `firstCardThisTurn` before
      // the event resolves.
      if (G.flags.firstCardThisTurn === true) {
        placeUnit(G, actor, "dreadnought", space, 2);
        log(G, actor, "dreadnoughtBonus", {space});
      }
      G.persistent.dreadnoughts = true;
    } else if (special === "frenchIntervention") {
      if (!rejectIndependentIndiaMarker(G, "FR", space, "influence")) {
        G.spaces[space].influence = "FR";
        // "France places an influence marker and an EF (or moves an EF) to an
        // eligible uncontrolled space.  They then immediately make a
        // pacification roll in the chosen space."
        const canPlace = hasCounterFor(G, "FR", "expeditionary");
        const moving = Object.values(G.units).filter(
          (u) => u.kind === "expeditionary" && u.owner === "FR" && u.space !== null && u.space !== space,
        );
        if (canPlace && moving.length > 0) {
          const options: PendingOption[] = [option("place", "Place a new EF", undefined, false, "放置新的远征军")];
          for (const unit of moving) {
            options.push(option(`move:${unit.id}`, `Move the EF in ${spaceLabel(unit.space!, "en")}`, undefined, false, `移动${spaceLabel(unit.space!, "zh_CN")}的远征军`));
          }
          openDecision(G, ctx, decision(
            "eventChoice",
            "FR",
            "French Intervention: place a new EF or move an existing one?",
            options,
            {resume: context.resume, special, stage: "efMode", space},
            undefined,
            "法国干预：放置新的远征军，还是移动已有的远征军？",
          ));
          return;
        }
        if (canPlace) placeUnit(G, "FR", "expeditionary", space, 1);
        else if (moving.length > 0) moveFrenchInterventionEf(G, moving[0].id, space);
        attemptPacification(G, ctx, "FR", space, 0);
      }
    } else if (special === "papalInfluence") {
      allyItalianMinor(G, actor, space);
      if (papalInfluenceCardBonus(G, actor)) G.powers[actor].cardMarkers += 1;
    } else if (special === "chineseIntervention") {
      G.spaces[space].rebellion = {minor: "Qing", step: 0, rebels: []};
      const rebel = placeNonPlayerCounter(G, "REBEL:Qing", "rebelArmy", space, 1);
      if (rebel) G.spaces[space].rebellion!.rebels.push(rebel.id);
      G.flags[`qingIntervention_${space}`] = G.turn;
    } else if (special === "declineOfQing") {
      if (!rejectIndependentIndiaMarker(G, actor, space, "control")) setSpaceControl(G, space, actor);
    } else if (special === "nationalistUprising") {
      const nationalities = SPACES[space]?.nationalities ?? ["Rebels"];
      G.spaces[space].rebellion = {minor: "Rebels", step: 0, rebels: []};
      const rebel = placeNonPlayerCounter(G, `REBEL:${nationalities[0]}`, "rebelArmy", space, 2);
      if (rebel) G.spaces[space].rebellion!.rebels.push(rebel.id);
      // "The controlling player must either decrease stability by 1 or discard
      // a random card."  The victim chooses; an empty hand resolves the choice
      // at the answer step (the discard converts to the stability loss).
      const controller = G.spaces[space].control as Power;
      if (isPower(controller)) {
        openDecision(G, ctx, decision(
          "eventChoice",
          controller,
          "Nationalist Uprising: decrease stability by 1 or discard a random card",
          [
            option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
            option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
          ],
          {resume: context.resume, special, stage: "victimChoice", required: true},
          undefined,
          "民族起义：稳定 -1 或随机弃 1 张牌",
        ));
        return;
      }
    } else if (special === "mahdistWar") {
      placeNonPlayerCounter(G, "REBEL:Mahdi", "rebelArmy", space, 1);
      // "Place the reduced Mahdist army and a pacification marker in the chosen
      // space (if the space already contains a pacification marker reduce its
      // value by 1 to a minimum of 0)."
      if (hasPacificationMarker(G, space)) applyPacification(G, space, -1);
      else {
        G.spaces[space].pacification = 0;
        G.spaces[space].pacificationMarker = true;
      }
      // "The owner of the chosen space gains a -1 card marker": whichever
      // player marker the space carries (control first, then influence).
      const owner = isPower(G.spaces[space].control)
        ? G.spaces[space].control as Power
        : isPower(G.spaces[space].influence) ? G.spaces[space].influence as Power : null;
      if (owner !== null) G.powers[owner].cardMarkers -= 1;
    } else if (special === "diplomaticRecognition") {
      const rebellion = G.spaces[space].rebellion;
      if (rebellion) {
        const controller = isPower(G.spaces[space].control) ? G.spaces[space].control : null;
        applyWoiIndependence(G, ctx, space, rebellion.minor, controller);
      }
    } else if (special === "removeAnyMinorAlliance") {
      // A020 / 12.9: the alliance marker flips to its diplomacy side, so the
      // same power's diplomacy marker remains on the minor.
      const formerAlly = isPower(G.spaces[space].ally) ? G.spaces[space].ally as Power : null;
      G.spaces[space].ally = null;
      if (formerAlly !== null && G.spaces[space].diplomacy === null) G.spaces[space].diplomacy = formerAlly;
      log(G, actor, "minorAllianceRemoved", {space});
    } else if (special === "secretTreaty") {
      // "Remove that player's ally marker and replace it with your own."
      gainMinorAlliance(G, actor, space);
    } else if (special === "indianOceanArms") {
      // "Decrease the value of a pacification marker by 1 (to a minimum of
      // 0). Draw a card."
      applyPacification(G, space, -1);
      drawCards(G, ctx, actor, 1);
    } else if (special === "flipReducedRebelToFull") {
      // A65's normal-event half: flip the chosen reduced rebel to full strength
      // and draw the printed additional card.
      const rebel = landUnitsIn(G, space).find(
        (unit) => unit.kind === "rebelArmy" && unit.steps === 1,
      );
      if (rebel) {
        rebel.steps = 2;
        drawCards(G, ctx, actor, 1);
      }
    } else if (special === "crackColonialTroops") {
      // The elite colonial EF arrives alone (it is an expedition, not a corps
      // attached to an army), so this placement carries 5.1.3's placement
      // exemption until the game has moved on (SETUP_PLACEMENT_FLAG).
      placeUnit(G, actor, "eliteColonialEf", space, 1, {elite: true, flags: {[SETUP_PLACEMENT_FLAG]: G.turn}});
    } else {
      const then = (context.then as Effect[] | undefined) ?? [];
      if (then.length > 0) resolveEffects(G, ctx, actor, then, data);
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (pending.kind === "eventTargetPower") {
    const target = optionId as Power;
    data.targetPower = target;
    if (special === "stabilityOrCard") {
      const p = G.powers[target];
      if (p.hand.length > 0) {
        const index = randomIndex(ctx, p.hand.length);
        discardCard(G, target, p.hand[index], "eventDiscard");
      } else {
        changeStability(G, target, -1, ctx);
      }
    } else if (special === "foreignInvestment") {
      // The chosen power receives the card as its industrialization card and
      // automatically industrializes in the end phase.
      const card = G.resolvingCard;
      if (card) {
        G.powers[target].industryCard = card;
        G.powers[target].autoIndustry = true;
        // The event play already pushed this card into the discard pile (the
        // slot was not filled yet when `playCard` finished).  A physical card
        // lives in one zone, so take it back out of the discard/removed piles
        // and out of every hand.
        for (const pile of [G.discard, G.removed, G.deck] as CardId[][]) {
          for (let index = pile.indexOf(card); index >= 0; index = pile.indexOf(card)) pile.splice(index, 1);
        }
        for (const power of POWERS) {
          G.powers[power].hand = G.powers[power].hand.filter((id) => id !== card);
          G.powers[power].cpChain = G.powers[power].cpChain.filter((id) => id !== card);
        }
      }
    } else {
      const then = (context.then as Effect[] | undefined) ?? [];
      if (then.length > 0) resolveEffects(G, ctx, actor, then, data);
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (pending.kind === "eventChoice") {
    const options = (context.options as Effect[][] | undefined) ?? [];
    const index = Number.isFinite(Number(optionId)) ? Number(optionId) : Number(optData.index);
    const chosen = options[index];
    if (special === "shiftingAlliances") {
      const direction = optData.direction ?? optionId;
      shiftAlliance(G, actor, direction === "te" ? "te" : direction === "ta" ? "ta" : "neutral", 1);
    } else if (special === "divideAndConquer") {
      if (optionId === "pacify") {
        const candidates = legalSpaces(G, actor, {});
        if (candidates.length > 0) {
          const space = candidates[0];
          G.spaces[space].pacification = (G.spaces[space].pacification ?? 0) + 2;
        }
      } else {
        const rebels = Object.values(G.units).filter((u) => u.kind === "rebelArmy");
        if (rebels.length > 0) removeUnit(G, rebels[0].id);
      }
    } else if (special === "multiculturalEmpire") {
      if (optionId === "rights") {
        const nationality = nextAuNationality(G.powers.AU.rights) ?? AU_NATIONALITIES[0];
        G.powers.AU.rights.push(nationality);
        log(G, "AU", "rightsGranted", {nationality});
      } else {
        // "this attempt succeeds on a roll of 4 or more on one die."
        const citizenship = nextAuNationality(G.powers.AU.citizenship);
        const roll = die(ctx, 6);
        if (roll >= 4 && citizenship) {
          grantAuCitizenship(G, citizenship);
          log(G, "AU", "citizenshipGranted", {nationality: citizenship, roll});
        } else {
          log(G, "AU", "citizenshipFailed", {roll, nationality: citizenship ?? null});
        }
      }
    } else if (special === "theUnitedStates") {
      if (optionId === "trade") {
        drawCards(G, ctx, actor, 1);
        G.powers[actor].cardMarkers += 1;
      } else if (optionId.startsWith("marker:")) {
        const target = optionId.slice("marker:".length) as SpaceId;
        if (G.spaces[target]) {
          setSpaceControl(G, target, "United States", {clearDiplomacy: true});
          G.spaces[target].diplomacy = null;
          for (const id of [...G.spaces[target].units]) {
            const u = G.units[id];
            if (u && u.owner !== "United States") displaceUnitToFriendlyLoc(G, id);
          }
          G.cpRemaining += 3;
        }
      }
    } else if (special === "uprisingInIreland") {
      // "discard a 3 or 4 CP card of their choice to ignore this event."
      if (optionId.startsWith("discard:")) {
        const cardId = optionId.slice("discard:".length) as CardId;
        if (G.powers.UK.hand.includes(cardId)) {
          discardCard(G, "UK", cardId, "uprisingInIreland");
          log(G, "UK", "uprisingIgnored", {card: cardId});
        }
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      resolveUprisingInIreland(G, ctx, actor);
    } else if (special === "gwMajorEntry") {
      if (optionId === "IT" || optionId === "US") resolveMajorPowerEntry(G, ctx, actor, optionId);
    } else if (special === "gwCombatFlip") {
      const index = optionId.startsWith("flip") ? Number(optionId.slice(4)) : -1;
      const targets = (context.flipTargets as {holder: Power; cardId: CardId}[] | undefined) ?? [];
      const target = targets[index];
      if (target) {
        flipGwCombatCardFaceup(G, target.holder, target.cardId);
        log(G, actor, "gwCombatCardFlipped", {card: target.cardId, holder: target.holder});
      }
    } else if (chosen) {
      resolveEffects(G, ctx, actor, chosen, data);
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (pending.kind === "mpitAllocation") {
    // 12.7: "Players can move their own MPIT markers or MPIT markers belonging
    // to other powers … Players are not limited to influencing a single power,
    // likewise players can influence powers in any direction."  The card buys
    // influence with CP (1 CP per marker), so A019's 4 points are allocated one
    // marker at a time — same column, another column, any track — instead of
    // being dumped into a single cell by one answer.
    const total = Math.max(1, Number(context.amount ?? 1));
    const [columnId, trackId] = optionId.split(":");
    const target = isPower(columnId) ? columnId : actor;
    const chosen: "te" | "ta" | "neutral" = trackId === "te" || trackId === "ta" ? trackId : "neutral";
    G.powers[target].mpit[chosen] += 1;
    log(G, actor, "mpitInfluenceAllocated", {target, track: chosen, remaining: total - 1});
    const left = total - 1;
    if (left > 0) {
      // One marker per answer: re-open the same decision with the rest.
      closeDecision(G, ctx);
      openDecision(G, ctx, decision(
        "mpitAllocation",
        actor,
        "Allocate influence",
        mpitAllocationOptions(),
        {...context, amount: left},
        undefined,
        "分配影响力",
      ));
      return;
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (pending.kind === "goalChoice") {
    const p = G.powers[pending.power];
    if (context.mode === "return") {
      // 2.4 / 20.11 / A22: "if a player has more than 3 NG cards, they choose
      // one and return it to their NG deck."  The old handler removed the
      // oldest automatically.
      if (p.goals.includes(optionId)) {
        p.goals = p.goals.filter((id) => id !== optionId);
        p.goalDeck.push(optionId);
        log(G, pending.power, "goalRemoved", {goal: optionId, kept: p.goals.join(",")});
      }
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    const drawn = (context.drawn as string[] | undefined) ?? [];
    if (drawn.includes(optionId)) {
      p.goals.push(optionId);
      p.goalDeck.push(...drawn.filter((id) => id !== optionId));
      if (p.goals.length > 3) {
        // Ask which Goal to return instead of silently dropping the oldest.
        openDecision(G, ctx, decision(
          "goalChoice",
          pending.power,
          "Return one National Goal to your NG deck",
          p.goals.map((id) => option(id, GOALS_BY_ID[id]?.title ?? id, undefined, false, GOALS_BY_ID[id]?.titleZh)),
          {mode: "return", resume: context.resume},
        ));
        return;
      }
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
  }
};

/** Cards with mandatory/removal bookkeeping. */
export const finishCard = (G: ImperialElegyState, actor: Power, cardId: CardId): void => {
  const card = CARD_BY_ID[cardId];
  if (!card) return;
  if (removesAfterPlay(G, cardId)) removeCard(G, cardId);
  else discardCard(G, actor, cardId, "cardPlayed");
};
