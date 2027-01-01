import {Ctx} from "boardgame.io";
import {gwMinorBelligerents, markMinorGwBelligerent} from "./greatWar";
import {
  AllianceBox,
  AllianceResolutionReportEntry,
  CardId,
  GwSide,
  ImperialElegyState,
  ItalyAllianceResolutionReportEntry,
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
import {responseCardEligibility} from "./responseWindows";
import {clearReservedResponse, reservedResponseList} from "./reservedResponse";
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
  dominatedFlashpoints,
  effectiveKeyType,
  eliteColonialEfDestinationAllowed,
  enemiesOf,
  friendlySpace,
  hasLiveRebelArmy,
  hasPacificationMarker,
  hasLoc,
  hostileOwner,
  isHomeSpace,
  italianMinorSpaces,
  minorAlliesOf,
  navalUnitsIn,
  PAPAL_STATES_SPACE,
  PORT_NAVAL_LIMIT,
  SETUP_PLACEMENT_FLAG,
  efDestinationAllowed,
  isArmyKind,
  isPower,
  landUnitsIn,
  log,
  markerHolderPower,
  pacifiedSpaces,
  africanMarkedSpaces,
  polishNationalitySpaces,
  qingInterventionSpaces,
  highSeasFleetGainers,
  woiZeroSpaces,
  ownsKey,
  unitsIn,
  recomputeTracks,
  reducedRebelSpaces,
  refreshPowerProjection,
  resolveWoiIndependenceMinor,
  mayControlIndia,
  setSpaceControl,
  spendCpFor,
  unitById,
  unitsOfPower,
  BISMARCK_HOME_CARD,
  AUX_ARMES_HOME_CARD,
  JIHAD_HOME_CARD,
  RUSSO_TURKISH_WARS_HOME_CARD,
  grantWarDeclarationEntitlement,
  limitedWarSide,
} from "./rules";
import {isIndependentMinor} from "./limitedWar";
import {POLAND, isPolandIndependent, polishReserveIds} from "./poland";
import {landDisplacementTarget, navalDisplacementTarget} from "./displacement";
import {closeDecision, decision, openDecision, option} from "./pending";
import {gwExhaustionTurnZero, powerListAllows, removesAfterEvent, removesAfterPlay} from "./playability";
import {
  addDiplomacyMarker,
  clearDiplomacyMarkers,
  diplomacyHolders,
  influencePlacementProblem,
  minorAllianceProblem,
  removeDiplomacyMarker,
} from "./foreignAffairs";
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
  allianceBoxLabel,
  applyItalyAllianceResolution,
  isCommittedBox,
  isItalyUnified,
  italyAllianceBox,
  italyEntryOdds,
  rollItalyAllianceResolution,
  type ItalyAllianceRoll,
  type ItalyAllianceShift,
} from "./italyEntry";
import {checkGermanUnification} from "./victory";
import {noteGwUnitEliminated} from "./gwMajors";
import {ALLIANCE_TRACK, allianceMembers, canJoinAlliance, shiftAlliance, sideOfAllianceBox, stepAllianceBox, type AllianceShiftResult} from "./alliance";
import {initialNonPlayerBuildBox, unitMinor} from "./endPhase";
import {hasCounterFor, hasEliteColonialEfCounter, isEliteColonialEf, nonPlayerCounterKindFor, nonPlayerHasCounterFor, raiseNavalCounterLimit} from "./counters";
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
  liberatedPowerFor,
  matchedAuCitizenshipCount,
  minorityNationalitiesFor,
  nationalityLabel,
} from "./nationality";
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

/** The two printed halves of A95/A112 and A48. */
type AuGrantMode = "rights" | "citizenship";

/** Nationalities that may receive rights (A95/A112's second half, A48's first). */
const auRightsCandidates = (G: ImperialElegyState): string[] =>
  AU_NATIONALITIES.filter((nationality) => auRightsDecision(G, nationality).allowed);

/** A95/A112 grant citizenship outright: every rights-holder without it is legal. */
const auCitizenshipCandidates = (G: ImperialElegyState): string[] =>
  AU_NATIONALITIES.filter((nationality) => canGrantCitizenship(G, "AU", nationality).allowed);

/** A48 prints its own flat 4+ attempt, so only the rights prerequisite applies. */
const auCitizenshipAttemptCandidates = (G: ImperialElegyState): string[] =>
  AU_NATIONALITIES.filter(
    (nationality) =>
      G.powers.AU.rights.includes(nationality) && !G.powers.AU.citizenship.includes(nationality),
  );

const auGrantCandidates = (
  G: ImperialElegyState,
  mode: AuGrantMode,
  automaticCitizenship: boolean,
): string[] =>
  mode === "rights"
    ? auRightsCandidates(G)
    : automaticCitizenship
      ? auCitizenshipCandidates(G)
      : auCitizenshipAttemptCandidates(G);

const auNationalityOptions = (candidates: readonly string[]): PendingOption[] =>
  candidates.map((nationality) =>
    option(nationality, nationality, undefined, false, nationalityLabel(nationality, "zh_CN")),
  );

/** Open the second step (which nationality) of an AU grant card. */
const openAuNationalityChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  special: string,
  mode: AuGrantMode,
  candidates: readonly string[],
  resume: Effect[],
): boolean => {
  if (candidates.length === 0) return false;
  openDecision(G, ctx, decision(
    "eventChoice",
    "AU",
    mode === "rights"
      ? "Austria-Hungary: choose the nationality to grant rights"
      : "Austria-Hungary: choose the nationality for full citizenship",
    auNationalityOptions(candidates),
    {resume, special, stage: "nationality", mode, required: true},
    undefined,
    mode === "rights" ? "奥匈：选择给予权利的民族" : "奥匈：选择授予完整公民权的民族",
  ));
  return true;
};

/** Apply a chosen rights/citizenship grant; A48 rolls its printed 4+ itself. */
const applyAuGrant = (
  G: ImperialElegyState,
  ctx: Ctx,
  mode: AuGrantMode,
  nationality: string,
  automaticCitizenship: boolean,
): void => {
  if (mode === "rights") {
    if (!auRightsDecision(G, nationality).allowed) {
      log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
      return;
    }
    G.powers.AU.rights.push(nationality);
    log(G, "AU", "auRightsGranted", {nationality});
    return;
  }
  if (automaticCitizenship) {
    if (!canGrantCitizenship(G, "AU", nationality).allowed) {
      log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
      return;
    }
    grantAuCitizenship(G, nationality);
    log(G, "AU", "auCitizenshipGranted", {nationality});
    return;
  }
  if (
    !G.powers.AU.rights.includes(nationality) ||
    G.powers.AU.citizenship.includes(nationality)
  ) {
    log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
    return;
  }
  // A48: "this attempt succeeds on a roll of 4 or more on one die."
  const roll = die(ctx, 6);
  const success = roll >= 4;
  if (success) grantAuCitizenship(G, nationality);
  log(G, "AU", "auCitizenshipRoll", {nationality, roll, needed: 4, success});
};

/** The powers a card flag applies to; `"others"` is A75's "all other players". */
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
  if (space !== null && G.spaces[space]) {
    G.spaces[space].units.push(id);
    // 21.1: while a space contains rebel units it cannot be controlled, so the
    // controlling power's keys and manpower change as soon as rebels appear.
    if (kind === "rebelArmy") recomputeTracks(G);
  }
  return unit;
};

/** 5.1.5 / 27.5.2: putting the unique counter back into play clears its rebuild option. */
export const placeEliteColonialEf = (G: ImperialElegyState, power: Power, space: SpaceId): Unit => {
  delete G.powers[power].flags.eliteColonialEfRebuild;
  return placeUnit(G, power, "eliteColonialEf", space, 1, {
    elite: true, flags: {[SETUP_PLACEMENT_FLAG]: G.turn, a078: true},
  });
};

/**
 * Rule 4.2 — place a **non-player** counter only while its printed chart row has
 * one; an exhausted row logs `nonPlayerCounterExhausted` and skips.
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
  const wasRebel = unit.kind === "rebelArmy";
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
    // 21.0: eliminating a rebel army under a WoI marker removes the marker and
    // returns control; a stale id would keep the key penalty alive forever.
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
  if (isEliteColonialEf(unit) && isPower(unit.owner)) {
    G.powers[unit.owner].flags.eliteColonialEfRebuild = 1;
  }
  // 4.2: a reserve army is listed twice (in `G.units` and the reserve box), and
  // a counter destroyed in the box must leave it or invariants read a dead id.
  const box = (G.powers as Record<string, {reserves?: string[]} | undefined>)[String(unit.owner)];
  if (box?.reserves?.includes(unitId)) {
    box.reserves = box.reserves.filter((id) => id !== unitId);
  }
  // 10.3 / A094: the Boxers' -1 card marker lasts "until all the rebels are
  // destroyed"; the last Boxer elimination removes it from every marked power.
  // Only armies in play count — a reduced Boxer left in `p.reserves` (an
  // unplaced counter) is not on the board.
  if (unit.owner === "REBEL:Boxer" && unit.kind === "rebelArmy") {
    const boxersLeft = Object.values(G.units).some(
      (other) => other.owner === "REBEL:Boxer" && other.kind === "rebelArmy" && other.space !== null,
    );
    if (!boxersLeft) {
      for (const power of POWERS) {
        if (G.persistent[`boxerCardMarker_${power}`] !== 1) continue;
        delete G.persistent[`boxerCardMarker_${power}`];
        G.powers[power].persistentCardMarkers = (G.powers[power].persistentCardMarkers ?? 0) + 1;
      }
    }
    // "When a Boxer army is eliminated, displace any units belonging to players
    // that do not control the space."  Outside a battle it applies at once;
    // inside a battle the space is recorded and `sweepBoxerDisplacement` runs
    // once combat and its retreats/advances settle (`resolvePending` and the
    // battle-end hooks), so Boxer kills in battle also displace without pulling
    // a living attacker's stack out mid-combat.
    if (space) {
      if (G.battle === null) {
        displaceNonControllerUnitsInSpace(G, space);
      } else {
        const pendingSpaces = String(G.flags.boxerDisplaceSpaces ?? "")
          .split(",")
          .filter(Boolean);
        if (!pendingSpaces.includes(space)) pendingSpaces.push(space);
        G.flags.boxerDisplaceSpaces = pendingSpaces.join(",");
      }
    }
  }
  // 21.1: eliminating the last rebel army returns the space's keys and manpower.
  if (wasRebel && space && G.spaces[space]) recomputeTracks(G);
};

/** A094: displace every player unit in `space` whose owner does not hold its control marker. */
const displaceNonControllerUnitsInSpace = (G: ImperialElegyState, space: SpaceId): void => {
  const state = G.spaces[space];
  if (!state) return;
  const controller = state.control;
  for (const otherId of [...state.units]) {
    const other = G.units[otherId];
    if (!other || !isPower(other.owner) || other.owner === controller) continue;
    displaceUnitToFriendlyLoc(G, otherId);
  }
};

/** A094: apply Boxer-elimination displacement deferred until a battle and its retreats settled. */
export const sweepBoxerDisplacement = (G: ImperialElegyState): void => {
  if (G.battle !== null || G.flags.boxerDisplaceSpaces === undefined) return;
  const spaces = String(G.flags.boxerDisplaceSpaces).split(",").filter(Boolean);
  delete G.flags.boxerDisplaceSpaces;
  for (const space of spaces) displaceNonControllerUnitsInSpace(G, space as SpaceId);
};

/** Rule 33.2.3 — place/upgrade the Indian Fort (UK home card, max 2; `indian` skips 20.2). */
export const placeIndianFort = (G: ImperialElegyState, space: SpaceId = "india", level: 1 | 2 = 1): boolean => {
  // 33.2.3: the Indian Fort exists only in India, at level 1 or 2.
  if (space !== "india") return false;
  const state = G.spaces[space];
  if (!state) return false;
  // 33.2.2: independence removes the Indian Fort and it can never come back.
  if (G.powers.UK.indiaIndependent === true) return false;
  if (state.fort && state.fort.indian !== true) return false;
  const current = state.fort?.level ?? 0;
  // The first placement is level 1; a second use of the card upgrades level 1
  // to level 2. There is nothing to do at level 2.
  if (current >= 2) return false;
  const next = level === 2 || current >= 1 ? 2 : 1;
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

// 5.7 displacement destinations live in `engine/displacement.ts`; re-exported for existing callers.
export {landDisplacementTarget, navalDisplacementTarget} from "./displacement";

/** 5.7 — displace one unit to the closest friendly LoC space or naval box; eliminates if none. */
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

/** True when `owner`'s unit may stay under `keeper`: own and allied units stay. */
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

/** 5.7 / 16.2.1: displace every unit not friendly to the new controller (or eliminate it). */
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
 * 22.5 / 3.8: create Poland's reserve box on first independence and add it to the
 * 20.3 roster; 22.5(1) caps all Polish armies at spaces + 1. Idempotent.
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
 * 20.8 / A97: one WoI space gains independence — non-minor units displaced (5.7),
 * loser −1 stability, the minor controls it. A97 shares this path.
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
  // A33 Sepoy Mutiny puts a WoI marker in India with a Sepoy rebel army, not a
  // minor power.  When that marker matures (or A97 grants it independence) the
  // printed 33.2.2 Indian independence sequence applies, not control by a
  // phantom "Sepoy" minor.
  const indiaSepoy = space === "india" && minor === "Sepoy";
  const independentMinor = resolveWoiIndependenceMinor(space, minor);
  if (controller !== null) {
    changeStability(G, controller, -1, ctx, {cause: "other", space});
  }
  if (indiaSepoy) {
    applyIndiaIndependence(G);
    state.rebellion = null;
    log(G, undefined, "woiIndependence", {
      space,
      minor: "India",
      stability: controller === null ? 0 : -1,
      power: controller ?? undefined,
    });
    return;
  }
  for (const unitId of [...state.units]) {
    const unit = G.units[unitId];
    if (!unit) continue;
    if (unitMinor(unit.owner) === independentMinor) continue;
    displaceUnitToFriendlyLoc(G, unitId);
  }
  setSpaceControl(G, space, isIndependentIndia(G, space) ? null : independentMinor);
  if (MINOR_POWER_HOMES[independentMinor] === undefined && !isPower(independentMinor)) {
    const nationality = SPACES[space]?.nationalities?.find((nat) => liberatedPowerFor(space, nat) === independentMinor)
      ?? SPACES[space]?.nationalities?.[0]
      ?? independentMinor;
    state.independentHome = {power: independentMinor, nationality};
  }
  state.rebellion = null;
  if (isIndependentIndia(G, space)) {
    log(G, undefined, "indiaMarkerRejected", {space, marker: "control"});
  }
  // 22.5 / 3.8: an independent Poland gets its reserve holding box and joins
  // the 20.3 build roster.
  if (independentMinor === "Poland") registerPolishIndependence(G);
  log(G, undefined, "woiIndependence", {
    space,
    minor: independentMinor,
    stability: controller === null ? 0 : -1,
    power: controller ?? undefined,
  });
};

/** 33.2: Indian armies displace to Bengal/India at turn end or after a UK war. */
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
 * 33.2.2 India independence: displace units, drop the fort and all but one Indian
 * army, limit the UK to 1, make India uncontrollable (Bengal is separate).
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
  clearDiplomacyMarkers(india);
  india.ally = null;
  // 15.3: the occupation marker follows the units. During the GW displacement is
  // skipped, so enemy units may remain in India and their marker must survive.
  if (plan.displace) india.occupiedBy = null;
  india.pacification = 0;
  india.pacificationMarker = false;
  // During the GW displacement is skipped, so a Sepoy rebellion can still have
  // live rebel armies in India; keep its marker while those units remain.
  if (!hasLiveRebelArmy(G, "india")) india.rebellion = null;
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
 * 33.2.2 errata: enemy-held India/Bengal in wartime (GW included) flips the marker
 * unstable. Reads troops, not 15.3 `occupiedBy`; rebels are not "enemy forces".
 */
const indiaEnemyOccupied = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  return landUnitsIn(G, space).some((unit) =>
    !String(unit.owner).startsWith("REBEL:") &&
    hostileOwner(G, "UK", unit.owner, space),
  );
};

/** Apply the 33.2.2 errata; lifting an occupation stays unstable until the 10.4 prep discard. */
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

/** 33.2 Rapid Deployment: one free naval move per limited war, once per GW. */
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

/** 25.6: a National Will EC deploys with its reserve army (5.1.3); only box ECs follow. */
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

/** Box ids a deploy may place: reserve armies; an EC only travels with its host. */
export const deployableReserveIds = (G: ImperialElegyState, power: Power): string[] =>
  G.powers[power].reserves.filter((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit.owner === power && (unit.kind === "reserveArmy" || unit.kind === "army");
  });

export const addReserve = (G: ImperialElegyState, power: Power, count: number, steps: 1 | 2 = 2): void => {
  const p = G.powers[power];
  for (let i = 0; i < count; i += 1) {
    // 4.2: a reserve army is a physical counter; a card granting more than the
    // power owns cannot place them (Aux Armes could exceed France's nine).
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
  const previousCard = G.resolvingCard;
  G.resolvingCard = card.id;
  // A100's re-entry guard is scoped to one resolution; a later replay must run its body again.
  if (previousCard !== card.id) delete G.flags.balkanWarsDone;
  // A card may carry several printed plays while one is this play's mode: A65's
  // normal-event half is the rebel flip, so `playCard` passes the list explicitly.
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
    // A handler may open a decision as a side effect (e.g. AU's Unstable
    // Situation from `changeStability`): stop the chain so the caller treats
    // the card as pending instead of finalizing it while the decision is open.
    if (G.pending !== null) return false;
  }
  // 23.0/23.1: the handler itself raised the WTT (Powder Keg, Naval Arms Race,
  // Balkan Wars, Bosnian Crisis), so open the Crisis Table here once.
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
  // A later decision still belongs to this card (its Crisis Table row too): do
  // not erase the inciting card while an alliance tie is outstanding.
  if (G.pending !== null) return;
  // 23.0/23.1: a handler that raised the WTT inside a card-choice chain must
  // still open the Crisis Table once the printed text is followed.
  if (G.wtt >= 5 && !G.gw?.active && G.pending === null) {
    openCrisisDecision(G, ctx, actor, []);
    return;
  }
  G.resolvingCard = null;
  // A094: Boxer eliminations deferred mid-battle displace once battle and chain settle.
  if (G.battle === null) sweepBoxerDisplacement(G);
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

/** Open a "choose a space" decision for a card special; true when no legal space. */
/** GW-01: one independent minor power per primary home space (no duplicate Qing/Denmark choices). */
const independentMinorPowersForGw = (
  G: ImperialElegyState,
): {minor: string; space: SpaceId}[] => {
  const out: {minor: string; space: SpaceId}[] = [];
  for (const [minor, space] of Object.entries(MINOR_POWER_HOMES)) {
    // The United States is a major-power entry (GW-02), not a minor power.
    if (minor === "United States") continue;
    const state = G.spaces[space];
    if (!state || state.control !== minor) continue;
    out.push({minor, space});
  }
  return out;
};

const minorIsGwBelligerent = (G: ImperialElegyState, minor: string, space: SpaceId): boolean => {
  if (gwMinorBelligerents(G).includes(space)) return true;
  const entries = G.gw?.nonPlayerBelligerents;
  return Array.isArray(entries) && entries.some(
    (entry) => entry.eliminated !== true && (entry.power === minor || entry.spaces.includes(space)),
  );
};

const gwMinorJoinableSpaces = (G: ImperialElegyState): SpaceId[] =>
  independentMinorPowersForGw(G)
    .filter(({minor, space}) => G.spaces[space].strictNeutrality !== true && !minorIsGwBelligerent(G, minor, space))
    .map(({space}) => space);

const gwMinorMarkableSpaces = (G: ImperialElegyState): SpaceId[] =>
  independentMinorPowersForGw(G)
    .filter(({minor, space}) => G.spaces[space].strictNeutrality !== true && !minorIsGwBelligerent(G, minor, space))
    .map(({space}) => space);

const minorForPrimaryHome = (space: SpaceId): string | null =>
  Object.entries(MINOR_POWER_HOMES).find(([, home]) => home === space)?.[0] ?? null;

const isBalkanMinorHome = (space: SpaceId): boolean => {
  const minor = minorForPrimaryHome(space);
  return minor !== null && (BALKAN_MINORS as readonly string[]).includes(minor);
};

/** A053 rebel nationality: the home minor of its namesake space, else the space's minority power (20.8 independence). */
const powderKegMinorFor = (G: ImperialElegyState, space: SpaceId): string => {
  const homeMinor = minorForPrimaryHome(space);
  if (homeMinor !== null && (BALKAN_MINORS as readonly string[]).includes(homeMinor)) return homeMinor;
  const controller = G.spaces[space]?.control ?? "OT";
  const minorities = minorityNationalitiesFor(G, space, controller);
  const balkanNat = minorities.find((nat) => (BALKAN_MINORS as readonly string[]).includes(liberatedPowerFor(space, nat)));
  const nationality = balkanNat ?? minorities[0] ?? SPACES[space]?.nationalities?.[0] ?? "Balkans";
  return liberatedPowerFor(space, nationality);
};

/** Powder Keg rebel targets: Ottoman-controlled spaces in the Balkans (Istanbul excluded). */
const powderKegRebelTargets = (G: ImperialElegyState, exclude?: SpaceId): SpaceId[] =>
  Object.values(SPACES)
    .filter((s) => (s.flashpoints ?? []).includes("balkans")
      && s.id !== "istanbul" && s.id !== exclude && G.spaces[s.id].control === "OT")
    .map((s) => s.id);

/** The minor's pre-GW player ally, snapshotted at the GW outbreak (legacy states fall back to the marker). */
const preGwMinorAlly = (G: ImperialElegyState, space: SpaceId): Power | null => {
  if (typeof G.flags.preGwMinorAllies === "string") {
    const raw = G.flags.preGwMinorAllies;
    for (const entry of raw.split(",").filter(Boolean)) {
      const [home, ally] = entry.split(":");
      if (home === space && isPower(ally)) return ally;
    }
    return null;
  }
  const ally = G.spaces[space]?.ally;
  return isPower(ally) ? ally : null;
};

const gwSideMembers = (G: ImperialElegyState, side: GwSide): Power[] => {
  const list = side === "te" ? G.gw?.te ?? [] : G.gw?.ta ?? [];
  return list.filter((p) => isPower(p) && G.powers[p] !== undefined && !G.powers[p].eliminated);
};

/** GW-01 "on a side of your choice", excluding a side that fights its pre-GW ally (Balkan powers excepted). */
const gwMinorJoinSides = (G: ImperialElegyState, space: SpaceId): GwSide[] => {
  const out: GwSide[] = [];
  for (const side of ["te", "ta"] as GwSide[]) {
    if (gwSideMembers(G, side).length === 0) continue;
    if (!isBalkanMinorHome(space)) {
      const ally = preGwMinorAlly(G, space);
      if (ally !== null && !G.powers[ally]?.eliminated) {
        const allySide = G.gw?.te.includes(ally) ? "te" : G.gw?.ta.includes(ally) ? "ta" : null;
        if (allySide !== null && allySide !== side) continue;
      }
    }
    out.push(side);
  }
  return out;
};

/** Commit GW-01's successful entry: controller marker, one army (if able), and the printed entry lock. */
const applyGwMinorEntry = (
  G: ImperialElegyState,
  owner: Power,
  space: SpaceId,
  side: GwSide,
  controller: Power,
  roll: number,
): void => {
  const minor = minorForPrimaryHome(space);
  if (minor === null) return;
  const state = G.spaces[space];
  state.ally = controller;
  clearDiplomacyMarkers(state);
  markMinorGwBelligerent(G, space);
  // "The minor power gains one army (if able)."
  placeNonPlayerCounter(G, minor, "minorArmy", space, 2);
  // "When a power enters the GW its units cannot move or attack until after
  // the active player's next impulse."  `advanceGwEntryLocks` lifts the stamp.
  const lockTurn = G.gw?.turn ?? 0;
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== minor) continue;
    unit.flags = {
      ...(unit.flags ?? {}),
      gwEntryLockPower: owner,
      gwEntryLockTurn: lockTurn,
      gwEntryLockDone: false,
    };
  }
  log(G, owner, "gwMinorJoined", {space, side, controller, roll});
};

const openSpecialSpace = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  handler: string,
  spaces: SpaceId[],
  prompt: string,
  resume: Effect[],
  promptZh?: string,
  decisionPower: Power = actor,
): boolean => {
  if (spaces.length === 0) {
    // An empty list means the printed "possible that there are no eligible
    // spaces, in which case this event has no effect" case. Every such handler
    // records it the same way, so the log (and the card inspector's
    // "no effect" line) can say so instead of the card silently doing nothing.
    log(G, actor, "noLegalTarget", {card: G.resolvingCard});
    return true;
  }
  openDecision(G, ctx, decision(
    "eventTargetSpace",
    decisionPower,
    prompt,
    spaces.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))),
    {resume, special: handler},
    undefined,
    promptZh,
  ));
  return false;
};

/** A070 Papal Influence: alliance with the Papal States (second mode: another Italian minor). */
/** 4.2.1: "Players can have a maximum of five minor power allies." */
export const MINOR_ALLY_CAP = 5;

/**
 * 4.2.1 on event paths: enforce the five-ally cap; re-affirming never counts twice.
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
  clearDiplomacyMarkers(state);
  state.ally = actor;
  log(G, actor, "minorAlliance", {space});
};

/** The card's Special: +1 card marker when allied to the Papal States and another Italian minor, unless Italy is dominated. */
const papalInfluenceCardBonus = (G: ImperialElegyState, actor: Power): boolean =>
  !dominatedFlashpoints(G, actor).includes("italy") &&
  G.spaces[PAPAL_STATES_SPACE]?.ally === actor &&
  italianMinorSpaces(G).some((id) => id !== PAPAL_STATES_SPACE && G.spaces[id]?.ally === actor);

/** 12.8: an alliance spends the player's diplomacy marker, which becomes the ally side. */
export const gainMinorAlliance = (G: ImperialElegyState, actor: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 4.2.1 applies to every path that creates an alliance, card events included.
  if (!canGainMinorAlly(G, actor, space)) {
    log(G, actor, "minorAllyCapRefused", {space, cap: MINOR_ALLY_CAP});
    return false;
  }
  clearDiplomacyMarkers(state);
  state.ally = actor;
  log(G, actor, "minorAlliance", {space});
  // 3.3.1 counts allied-minor naval units in Power Projection; refresh the
  // cached track as soon as the alliance is live.
  recomputeTracks(G);
  return true;
};

/**
 * Russo-Turkish Wars: ally a Balkan minor holding a diplomacy marker; the 12.8 gate
 * supplies "if possible" and Russia picks among several.
 */
const balkanAllianceCandidates = (G: ImperialElegyState): SpaceId[] =>
  Object.entries(G.spaces)
    .filter(([, state]) =>
      typeof state.control === "string" &&
      (BALKAN_MINORS as readonly string[]).includes(state.control) &&
      diplomacyHolders(state).includes("RU"))
    .map(([space]) => space as SpaceId)
    .filter((space) => minorAllianceProblem(G, "RU", space) === null);

const applyPacification = (G: ImperialElegyState, space: SpaceId, value: number): void => {
  const state = G.spaces[space];
  if (!state) return;
  state.pacification = Math.max(0, (state.pacification ?? 0) + value);
  // A 0-value marker is still a marker: record its presence separately.
  state.pacificationMarker = true;
  // 12.11: a marker in a controlled space reduces the controller's keys by 1.
  recomputeTracks(G);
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
  /** Settlement-dialog detail: MPIT before the 8.5 reset. */
  influence: {te: number; ta: number; neutral: number};
  /** Raw d6 per track (rolls minus influence); null for an automatic single-marker shift. */
  dice: {te: number; ta: number; neutral: number} | null;
  /** Steps 8.6.1 called for before the 8.4 cap or a track end stopped them. */
  plannedSteps: number;
  from: AllianceBox;
  to: AllianceBox;
  /** True when several markers tied and the player chose the direction. */
  tied: boolean;
}

// ------------------------------------------------------------------ card choice chains
/**
 * Multi-step card events run as decisions carrying `context.special` and the
 * remaining `queue`, dispatched by `resolveCardChain`; `playerView` hides other
 * seats' context, so bids never leak.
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
  "failedReforms",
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

/** 12.7 — one MPIT marker: a (column, track) pair; ids are `POWER:track`. */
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
  // 9.1.4 covers mandatory event cards; the mandatory response (A105) only
  // triggers when it is played as a response (9.1.5), not when discarded.
  if (card.type !== "mandatory") return;
  writeMandatoryDiscardQueue(G, [...readMandatoryDiscardQueue(G), {power, card: cardId}]);
};

/** Drain queued 9.1.4 mandatory-discard triggers in 4.3 seat order. */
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

/** Cards a random discard may hit: never a home card (still in its home slot). */
export const randomDiscardCandidates = (G: ImperialElegyState, power: Power): CardId[] =>
  G.powers[power].hand.filter((id) => cardById(id).kind !== "home");

/** 9.1.4: discard a random hand card, queueing a mandatory event's trigger. */
export const discardRandomHandCardTriggering = (
  G: ImperialElegyState,
  power: Power,
  reason: string,
  ctx: Ctx,
): CardId | null => {
  const hand = randomDiscardCandidates(G, power);
  if (hand.length === 0) return null;
  const cardId = hand[randomIndex(ctx, hand.length)];
  discardCard(G, power, cardId, reason);
  queueMandatoryDiscardTrigger(G, power, cardId);
  return cardId;
};

// ------------------------------------------------------------------ reserved responses

/**
 * Settle a reserved response card at the impulse boundary, the same body a
 * manual `playResponseCard` runs once it passes its gate.  Shared so the two
 * paths cannot drift; the A063/A023/A024 war flags and the `pendingResponse`
 * bookkeeping are the same in both.
 */
export const settleResponseCard = (G: ImperialElegyState, ctx: Ctx, power: Power, cardId: CardId): void => {
  const card = cardById(cardId);
  const p = G.powers[power];
  // Playing a reserved card by hand consumes the reservation too; otherwise a
  // stale id stays in `flags.reservedResponses` and can fire a later window if
  // the same card re-enters this hand.
  clearReservedResponse(p.flags, cardId);
  if (cardId === "IE-A067") {
    // Crisis window: the printed response use is the +2 DRM; never the OR chooser.
    p.hand = p.hand.filter((id) => id !== cardId);
    G.flags.crisisDrm = Number(G.flags.crisisDrm ?? 0) + 2;
    discardCard(G, power, cardId);
    log(G, power, "responsePlayed", {card: cardId});
    return;
  }
  p.hand = p.hand.filter((id) => id !== cardId);
  G.resolvingCard = cardId;
  log(G, power, "responsePlayed", {card: cardId, reserved: true});
  // A105 must not clear another seat's CP: the marker tells a handler this is a response play.
  G.flags.resolvingResponseCard = true;
  let done: boolean;
  try {
    done = resolveCard(G, ctx, power, card);
  } finally {
    delete G.flags.resolvingResponseCard;
  }
  if (cardId === "IE-A063" && G.flags.rapidMobilization === true) {
    // A063's war flag is shared on `G.flags`; stamp the playing belligerent so `startWarManeuver` knows whose initiative it must win.
    G.powers[power].flags.rapidMobilization = true;
  }
  if ((cardId === "IE-A023" || cardId === "IE-A024") && Number(G.flags.warLandDrm ?? 0) !== 0) {
    // A023/A024's +1 is a war-duration DRM on `G.flags`; stamp the belligerent so `beginLandBattle` gives that side the +1 (errata: total +1).
    G.powers[power].flags.warLandDrm = true;
  }
  if (!done || G.pending !== null) {
    G.flags.pendingCard = cardId;
    G.flags.pendingMandatory = false;
    G.flags.pendingResponse = true;
    return;
  }
  if (removesAfterEvent(G, cardId)) removeCard(G, cardId);
  else if (card.kind !== "home") G.discard.push(cardId);
  // A removed card must not also sit in the discard, or a reshuffle returns it.
  if (G.removed.length > 0) {
    const removed = new Set(G.removed);
    G.discard = G.discard.filter((id) => !removed.has(id));
  }
  G.resolvingCard = null;
  // `G.impulseCard` / `G.impulseCardCp` describe the *acting seat's* card for this
  // impulse (errata 12.17: a declaration must commit that card whole). A response
  // card is not that card, and the responder is often another seat, so settling
  // one here must leave the record alone — clearing it would let the acting seat
  // pay for a war declaration with a fraction of the card it played.
};

/**
 * Fire every reservation whose printed window has just opened, in 4.3 seat order
 * (POWERS), before the acting seat takes its first action.  Stops at the first
 * open decision or battle, and re-runs from `resolvePending`/`declinePending`
 * once that closes.  A reservation whose card has left the hand, or whose own
 * printed gate now refuses it, is logged and dropped so it cannot fire later
 * from a stale window.
 */
export const fireReservedResponses = (G: ImperialElegyState, ctx: Ctx): void => {
  // An already-running drain (a fired card that opened a decision) must not reenter.
  if (G.flags.reservedResponseDraining === true) return;
  G.flags.reservedResponseDraining = true;
  try {
    for (;;) {
      // A fired response only opens `eventChoice`-style decisions (resolvePending
      // drains them) and never a battle, so stopping here and resuming from the
      // decision tail covers everything; `finishBattle` needs no drain.
      if (G.pending !== null || G.battle !== null) return;
      // One pass per seat: the first seat (4.3 order) with a reservation its own
      // printed gate accepts now fires; the outer loop restarts after it settles.
      let fired = false;
      for (const power of POWERS) {
        if (fired || G.powers[power] === undefined || G.powers[power].eliminated) continue;
        const cardId = reservedResponseList(G.powers[power].flags)
          .find((id) => G.powers[power].hand.includes(id) && responseCardEligibility(G, power, id).ok);
        if (cardId === undefined) continue;
        clearReservedResponse(G.powers[power].flags, cardId);
        settleResponseCard(G, ctx, power, cardId);
        fired = true;
      }
      // No seat fired: the queue is empty for this window.
      if (!fired) return;
    }
  } finally {
    delete G.flags.reservedResponseDraining;
  }
};

/**
 * Clear a reservation whose card has left its owner's hand: the printed window
 * can never fire for a card the seat no longer holds.  Called from `discardCard`
 * and every other hand-removal path, so a stale reservation cannot survive a
 * discard and fire later.
 */
export {clearReservedResponseEverywhere} from "./reservedResponse";

const finishCardChain = (G: ImperialElegyState, ctx: Ctx, pending: PendingDecision): void => {
  closeDecision(G, ctx);
  resumeEffects(G, ctx, pending, {});
};

/**
 * 33.2.2 marker guard: only the UK may control India (and never after
 * independence); after independence India also takes no influence, diplomacy or
 * alliance marker.  Every effect path that writes a marker funnels here so the
 * rejection is logged rather than silently skipped.
 */
const rejectIndiaMarker = (
  G: ImperialElegyState,
  actor: Power | undefined,
  space: SpaceId | undefined,
  marker: "control" | "influence" | "diplomacy" | "ally",
  proposedControl?: PowerOrMinor | null,
): boolean => {
  if (!space || space !== "india") return false;
  if (marker === "control") {
    if (proposedControl === undefined || !mayControlIndia(G, proposedControl)) {
      log(G, actor, "indiaMarkerRejected", {space, marker});
      return true;
    }
    return false;
  }
  if (!isIndependentIndia(G, space)) return false;
  log(G, actor, "indiaMarkerRejected", {space, marker});
  return true;
};

/** A79 Loose Grip names these three Ottoman spaces; it takes all it can. */
export const LOOSE_GRIP_CARD = "IE-A079" as const;
export const LOOSE_GRIP_SPACES: readonly SpaceId[] = ["tripoli", "benghazi", "tunisia"];

/** A79: "Remove from the game if Tunisia and Libya are no longer Ottoman controlled" (Libya = Tripoli + Benghazi). */
export const looseGripRemovalDue = (G: ImperialElegyState): boolean =>
  LOOSE_GRIP_SPACES.every((id) => G.spaces[id]?.control !== "OT");

/** A79: remove the card when its printed condition holds; `reason` is public provenance. */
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

/**
 * Give a power a control marker, clearing the minor markers it replaces.
 *
 * `actor` is who places it, when that differs from the marker's owner (Japan,
 * Belgium, an independent minor): the public record then names the acting
 * power, with `control` carrying the marker's own owner. A player-owned marker
 * is always recorded under its owner.
 */
export const placeControlMarker = (
  G: ImperialElegyState,
  space: SpaceId,
  control: PowerOrMinor,
  actor?: Power,
): void => {
  const state = G.spaces[space];
  if (!state) return;
  if (rejectIndiaMarker(G, isPower(control) ? control : actor, space, "control", control)) return;
  setSpaceControl(G, space, control, {clearInfluence: true, clearDiplomacy: true});
  recomputeTracks(G);
  // A player's own marker is logged under that player (the winner of an auction
  // need not be the card's player); a non-player marker under whoever placed it.
  log(G, isPower(control) ? control : actor, "controlMarkerPlaced", {space, control});
  // A79: a live control change on Tunisia/Libya can trigger the card's printed
  // removal from the game (this path covers every event/treaty marker write).
  if (LOOSE_GRIP_SPACES.includes(space)) removeLooseGripIfDue(G, "control");
};

/** Displace every unit not `keep`'s (or its allied minor) to a friendly space, eliminating it if none. */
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

/** §23.5: remember the players explicitly involved in a WTT-raising event card. */
const recordCrisisInvolved = (G: ImperialElegyState, powers: readonly Power[]): void => {
  const card = G.resolvingCard;
  if (card === null) return;
  const unique = [...new Set(powers)];
  G.flags.crisisInvolved = `${card}:${unique.join(",")}`;
};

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

/** Highest d6 + bonus wins; ties reroll among leaders. Deterministic per seed (server dice). */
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

/** Rule 8.6: resolutions run from the highest influence total down, ties by seat order. */
export const allianceResolutionOrder = (G: ImperialElegyState): Power[] =>
  POWERS.map((power, index) => ({power, index, total: G.powers[power].mpit.te + G.powers[power].mpit.ta + G.powers[power].mpit.neutral}))
    .filter((entry) => entry.total > 0)
    .sort((a, b) => b.total - a.total || a.index - b.index)
    .map((entry) => entry.power);

/** Rule 8.6's deterministic tie fallback (current box, then TE/TA/neutral) so play never stalls. */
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
  /** Directions tied for the highest result — the printed player's choice (8.6). */
  tied: AllianceDirection[];
  /** The direction a non-interactive caller takes (8.6's deterministic default). */
  direction: AllianceDirection;
}

/**
 * Rule 8.6, first half: one influence type ≥1 shifts alone; two or three roll +
 * influence (10+ shifts twice, 8.6.1); ties are chosen. Rolls happen only here.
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

/** Rule 8.6.1: a 10+ differential between the top two results shifts twice; on a tie it is 0. */
export const allianceStepsFor = (roll: AllianceResolutionRoll, direction: AllianceDirection): number => {
  const top = roll.ranked[0];
  const second = roll.ranked.find((entry) => entry.side !== direction);
  return top !== undefined && second !== undefined && top.result - second.result >= 10 ? 2 : 1;
};

/** Raw d6 per track, recovered from the die+influence totals (null when no die was rolled). */
const rawAllianceDice = (
  influence: {te: number; ta: number; neutral: number},
  rolls: {te: number; ta: number; neutral: number} | null,
): {te: number; ta: number; neutral: number} | null =>
  rolls === null ? null : {
    te: rolls.te - influence.te,
    ta: rolls.ta - influence.ta,
    neutral: rolls.neutral - influence.neutral,
  };

/** Rule 8.6, second half: shift the chit, reset the MPIT except the new box's marker = 1 (8.5). */
export const applyAllianceResolution = (
  G: ImperialElegyState,
  roll: AllianceResolutionRoll,
  direction: AllianceDirection,
  preventNeutral?: Power,
): AllianceResolutionEntry => {
  const power = roll.power;
  const p = G.powers[power];
  const plannedSteps = allianceStepsFor(roll, direction);
  const shift = shiftAlliance(G, power, direction, plannedSteps, {preventNeutral: preventNeutral === power});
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
    influence: {...roll.influence},
    dice: rawAllianceDice(roll.influence, roll.rolls),
    plannedSteps,
    from: shift.from,
    to: p.alliance,
    tied: roll.tied.length > 1,
  };
};

/** One resolved power as the public result dialog shows it. */
export const allianceReportEntry = (entry: AllianceResolutionEntry): AllianceResolutionReportEntry => ({
  power: entry.power,
  influence: {...entry.influence},
  dice: entry.dice === null ? null : {...entry.dice},
  totals: {
    te: entry.rolls?.te ?? entry.influence.te,
    ta: entry.rolls?.ta ?? entry.influence.ta,
    neutral: entry.rolls?.neutral ?? entry.influence.neutral,
  },
  direction: entry.direction ?? "neutral",
  plannedSteps: entry.plannedSteps,
  steps: entry.shift?.steps ?? 0,
  blocked: entry.blocked,
  from: entry.from,
  to: entry.to,
  tied: entry.tied,
  orderTotal: entry.total,
});

/** Publish the finished 8.6 batch for the result dialog; an empty batch publishes nothing. */
export const recordAllianceReport = (
  G: ImperialElegyState,
  source: "endPhase" | "card",
  entries: readonly AllianceResolutionReportEntry[],
  italy: ItalyAllianceResolutionReportEntry | null,
): void => {
  if (entries.length === 0 && italy === null) return;
  // A card event's dialog names the card that ran it.  `resolvingCard` is still
  // this card here: the synchronous chain never cleared it, and the suspended-tie
  // path finalizes the pending card only after the resumed chain records the
  // batch.  The end-phase step names the turn instead, so it records no card.
  const card = source === "card" && isCardId(G.resolvingCard) ? G.resolvingCard : null;
  G.allianceReport = {
    id: `alliance-${G.turn}-${G.nextLogId}`,
    turn: G.turn,
    source,
    card,
    entries: entries.map((entry) => ({...entry, influence: {...entry.influence}, dice: entry.dice === null ? null : {...entry.dice}, totals: {...entry.totals}})),
    italy,
  };
};

/**
 * The dice and modifier lines printed under an `allianceTie` decision: the tie is
 * public information, so every seat reads what was rolled, while only the deciding
 * seat chooses the direction.
 */
export const allianceTieDetails = (roll: AllianceResolutionRoll, locale: "en" | "zh_CN"): string[] => {
  const label = (side: AllianceDirection): string =>
    locale === "zh_CN"
      ? side === "te" ? "协约国" : side === "ta" ? "同盟国" : "中立"
      : side === "te" ? "Triple Entente" : side === "ta" ? "Triple Alliance" : "Neutral";
  const lines: string[] = [];
  for (const side of ["te", "ta", "neutral"] as const) {
    const influence = roll.influence[side];
    if (influence < 1) continue;
    const total = roll.rolls === null ? influence : roll.rolls[side];
    const die = roll.rolls === null ? null : total - influence;
    lines.push(locale === "zh_CN"
      ? `${label(side)}：${die === null ? "" : `骰点 ${die} + `}影响力 ${influence}${die === null ? "" : ` = ${total}`}`
      : `${label(side)}: ${die === null ? "" : `die ${die} + `}influence ${influence}${die === null ? "" : ` = ${total}`}`);
  }
  lines.push(locale === "zh_CN"
    ? `最高结果平局（${roll.tied.map(label).join("、")}）——由该玩家选择偏移方向。`
    : `Tied for highest (${roll.tied.map(label).join(", ")}) — the player chooses the shift direction.`);
  lines.push(locale === "zh_CN"
    ? "最高与次高相差 10 点或以上时移动两格（8.6.1）。"
    : "A lead of 10 or more over the second result shifts two boxes (8.6.1).");
  return lines;
};

/**
 * Rule 8.6 — Alliance Resolution Step: highest influence first (the 8.4 cap), then
 * MPIT resets except the new box = 1.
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
 * Rule 8.6 — live action-phase resolution for the Alliance System / Shifting
 * Alliances events; a tie suspends on the shared `allianceTie` pending.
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
  /** Powers already resolved before a tie suspended this chain. */
  resolved: readonly AllianceResolutionReportEntry[] = [],
): boolean => {
  const entries = [...resolved];
  for (let i = Math.max(0, index); i < order.length; i += 1) {
    const power = order[i];
    const roll = rollAllianceResolution(G, ctx, power);
    if (roll.tied.length > 1) {
      openDecision(G, ctx, {
        ...decision(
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
          {special: "allianceResolution", actor, preventNeutral, order: [...order], index: i, roll, resume, resolved: entries},
          undefined,
          `${POWER_DEFS[power].nameZh}：同盟结算掷骰平局——选择偏移方向`,
        ),
        details: allianceTieDetails(roll, "en"),
        detailsZh: allianceTieDetails(roll, "zh_CN"),
      });
      return false;
    }
    entries.push(allianceReportEntry(applyAllianceResolution(G, roll, roll.direction, preventNeutral)));
  }
  // Rule 8.6: "all players and a unified Italy determine if they shift". Italy
  // resolves after the players (exempt from the 8.4 cap) with its own tie reroll.
  const italy = resolveItalyAllianceStep(G, ctx);
  recordAllianceReport(G, "card", entries, italy === null ? null : italyReportEntry(italy));
  G.flags.allianceResolutionRequested = true;
  // When the chain continues synchronously the outer `resolveEffects` runs
  // `resume`; only the suspended-and-resumed path owns it here.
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

/** A unified Italy's 8.6 roll plus the shift it applied. */
export interface ItalyAllianceOutcome {
  roll: ItalyAllianceRoll;
  shift: ItalyAllianceShift;
}

export const italyReportEntry = ({roll, shift}: ItalyAllianceOutcome): ItalyAllianceResolutionReportEntry => ({
  influence: {...roll.influence},
  dice: rawAllianceDice(roll.influence, roll.rolls),
  totals: roll.rolls === null
    ? {...roll.influence}
    : {te: roll.rolls.te, ta: roll.rolls.ta, neutral: roll.rolls.neutral},
  direction: roll.direction,
  plannedSteps: roll.steps,
  steps: shift.steps,
  blocked: shift.blocked,
  from: shift.from,
  to: shift.to,
});

/**
 * Rules 8.5/8.6: a unified Italy's MPIT column — rolls but rerolls a tie; null when
 * not unified / no influence.
 */
export const resolveItalyAllianceStep = (
  G: ImperialElegyState,
  ctx: Ctx,
): ItalyAllianceOutcome | null => {
  if (!isItalyUnified(G)) return null;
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
  return {roll, shift};
};

/** Rule 8.6 — finish a suspended action-phase resolution once its tie is answered. */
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
  const resolved = Array.isArray(context.resolved) ? (context.resolved as AllianceResolutionReportEntry[]) : [];
  const entries = [...resolved, allianceReportEntry(applyAllianceResolution(G, roll, optionId as AllianceDirection, preventNeutral))];
  const resume = (context.resume as Effect[] | undefined) ?? [];
  // The continuation may suspend again on a later power's tie; either way the
  // answered tie was handled.
  const actor = isPower(context.actor) ? context.actor : G.activePower;
  continueAllianceResolutionEvent(G, ctx, actor, order as Power[], index + 1, resume, true, preventNeutral, entries);
  return true;
};

/**
 * A032 American Civil War — each end phase rolls 6+ (UK/FR add +1 per marker and
 * squadron in The South); the strongest power there gains the CSA alliance.
 */
interface AcwTieRound {
  rolls: Partial<Record<Power, number>>;
  leaders: Power[];
}

/** A032's "(roll to break a tie)": the tied leaders roll d6; reroll remaining ties. */
const breakAcwTie = (
  ctx: Ctx,
  tied: Power[],
): {winner: Power; rounds: AcwTieRound[]} => {
  // Seat order fixes which die belongs to which leader under a seeded server roll.
  let remaining = [...tied].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b));
  const rounds: AcwTieRound[] = [];
  let guard = 0;
  while (remaining.length > 1 && guard < 30) {
    guard += 1;
    const rolls: Partial<Record<Power, number>> = {};
    for (const power of remaining) rolls[power] = die(ctx, 6);
    const best = Math.max(...remaining.map((power) => rolls[power] ?? 0));
    const leaders = remaining.filter((power) => rolls[power] === best);
    rounds.push({rolls, leaders});
    remaining = leaders;
  }
  // Constant dice cannot break the tie forever; the printed seat order is the
  // deterministic fallback (as elsewhere in the engine).
  const winner = remaining.length === 1
    ? remaining[0]
    : [...remaining].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b))[0];
  return {winner, rounds};
};

export const resolveAmericanCivilWarEndPhase = (
  G: ImperialElegyState,
  ctx: Ctx,
): {
  roll: number;
  drm: number;
  independent: boolean;
  /** After the tie roll-off, who takes the CSA alliance and +1 colonial key. */
  winner?: Power | null;
  /** The powers that tied for the most counters, when a roll-off was needed. */
  tied?: Power[];
} | null => {
  if (G.persistent.acw !== true || G.persistent.csaIndependent === true) return null;
  const south = G.spaces["the-south"];
  if (!south) return null;
  const supporters: Power[] = [];
  let drm = 0;
  for (const power of ["UK", "FR"] as Power[]) {
    if (G.powers[power].eliminated) continue;
    let support = 0;
    // "+1 each" for a diplomacy marker in The South, capped at one marker.
    if (diplomacyHolders(south).includes(power)) support += 1;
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
  // "All powers that supported the CSA gain a -1 card marker." The sentence is
  // unconditional: support costs the marker whether or not the CSA wins out.
  for (const power of supporters) G.powers[power].cardMarkers -= 1;
  if (!independent) return {roll: raw, drm, independent: false};
  G.persistent.csaIndependent = true;
  // "the player with the most counters in The South (roll to break a tie) gains
  // a permanent alliance with the CSA and +1 colonial key."  The project's
  // space counters include diplomacy markers (4.2.1 calls markers counters),
  // so a UK/FR marker counts alongside that power's units.  The card itself
  // grants those two powers a marker here, so this is the unit + marker total.
  const counts = new Map<Power, number>();
  for (const unit of Object.values(G.units)) {
    if (unit.space !== "the-south") continue;
    if (!isPower(unit.owner)) continue;
    counts.set(unit.owner, (counts.get(unit.owner) ?? 0) + 1);
  }
  for (const holder of diplomacyHolders(south)) {
    if (!G.powers[holder] || G.powers[holder].eliminated) continue;
    counts.set(holder, (counts.get(holder) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || POWERS.indexOf(a[0]) - POWERS.indexOf(b[0]),
  );
  const top = ranked[0]?.[1] ?? 0;
  const tied = top > 0 ? ranked.filter(([, count]) => count === top).map(([power]) => power) : [];
  let winner: Power | null = null;
  if (tied.length === 1) {
    winner = tied[0];
  } else if (tied.length > 1) {
    const tie = breakAcwTie(ctx, tied);
    winner = tie.winner;
    log(G, undefined, "acwTie", {
      tied: tied.join(","),
      rounds: tie.rounds.map((round) => Object.entries(round.rolls)
        .map(([power, roll]) => `${power}:${roll}`).join("/")).join(" | "),
      winner,
    });
  }
  if (winner !== null) {
    G.spaces["the-south"].ally = winner;
    // The +1 colonial key is permanent: keep it across later `recomputeTracks`
    // recomputations from the board.
    G.persistent.csaColonialWinner = winner;
    G.powers[winner].colonialKeys += 1;
    log(G, winner, "csaAlly", {space: "the-south"});
  }
  return {
    roll: raw, drm, independent: true, winner,
    ...(tied.length > 1 ? {tied} : {}),
  };
};

/**
 * A051 Polish Revolt: "Place a Polish army and a 0 WoI marker in two spaces that
 * player controls (or one…)." One call = one army; an orphaned record is reset.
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
 * A073 Economic Panic — "…either discard a random card or lose one stability. If a
 * player chooses to discard a card but cannot do so they receive a -1 card marker."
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
 * 12.13.1 — Ottoman Industrialization: only the Modernization home card lets OT
 * industrialize; offered cards announce their CP, OT accepts one and the giver
 * redraws, and with no offer OT takes 3 CP.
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
      // A home card is the power's own reserved card, never a gift; anything else
      // (mandatory events included) may be offered — 12.13.1.  A card whose
      // printed851 printed power list excludes the recipient (e.g. A21 "cannot be played
      // by OT") cannot be gifted as OT's industrialization card.
      return def.kind !== "home" && powerListAllows(G, owner, id);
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
    offers.filter((entry) => powerListAllows(G, owner, entry.card)).map((entry) => {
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

/** A107 World's Fair — 3+ discards lower the WTT by 1, 5+ by 2 (not cumulative). */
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
    const discardable = G.powers[power].hand.filter((id) => {
      const type = cardById(id).type;
      return type !== "mandatory" && type !== "mandatoryResponse";
    });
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
 * A039 Uprising in Ireland — "Place an Irish army and a 0 WoI marker… The player
 * controlling Ireland decreases stability by 1 and gains a -1 card marker."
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
/** Open the next decision of a chain; false when nothing is left to ask. */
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
 * A074 The Berlin Conference (March 2026 errata): active player, then UK/FR/GE and
 * unified Italy place influence in Africa until all uncontrolled spaces carry one.
 */
const berlinConferenceOrder = (
  G: ImperialElegyState,
  actor: Power,
  firstRound = false,
): {seat: Power; label: string}[] => {
  // Printed: "First, the active player places one influence marker… Then
  // proceeding in the following order, the UK, FR, GE and a unified Italy take
  // turns…"  Only the opening placement is outside the UK/FR/GE/IT rotation;
  // later rounds must not put the active player back at the front.
  const order: {seat: Power; label: string}[] = firstRound
    ? [{seat: actor, label: POWER_DEFS[actor].name}]
    : [];
  // The active player's opening placement is extra: the normal UK/FR/GE cycle
  // still includes them when they are one of those three, then repeats.
  for (const p of ["UK", "FR", "GE"] as Power[]) {
    order.push({seat: p, label: POWER_DEFS[p].name});
  }
  if (isItalyUnified(G)) {
    // "A player allied with Italy places Italy's markers; if Italy has no ally
    // the active player places them." Italy rides on its ally's marker.
    // Unified Italy controls its spaces with the non-player id "IT" (legacy
    // states may still say "Italy"), and its ally marker rides on those spaces.
    const ally = POWERS.find(
      (p) => p !== actor && Object.values(SPACES).some((s) => {
        const state = G.spaces[s.id];
        const control = state?.control;
        return (control === "IT" || control === "Italy") && state?.ally === p;
      }),
    );
    order.push({seat: ally ?? actor, label: "Italy"});
  }
  return order;
};

const berlinConferencePlayerZh = (entry: {seat: Power; label: string}): string =>
  entry.label === "Italy" ? "意大利" : POWER_DEFS[entry.seat]?.nameZh ?? entry.label;

const openBerlinConferenceStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  resume: Effect[],
  queue: {seat: Power; label: string}[],
  owner: Power,
  belgiumDone = false,
  allowBelgium = true,
): boolean => {
  // Errata: the player allied with Belgium may place the Belgian control marker
  // once during the sequence, in addition to their own influence placement. Offer
  // it on an empty African space so it never replaces another player's marker.
  // It waits until after the active player's opening influence placement.
  if (allowBelgium && !belgiumDone) {
    const belgian = POWERS.find((p) => G.spaces.belgium.ally === p && !G.powers[p].eliminated);
    if (belgian) {
      const spaces = africanInfluenceSpaces(G);
      if (spaces.length > 0) {
        openDecision(G, ctx, decision(
          "eventTargetSpace",
          belgian,
          "Berlin Conference: you may place the Belgian control marker in Africa",
          [...spaceOptions(G, spaces), option("done", "Decline the Belgian control marker")],
          {resume, special: "berlinConference", stage: "belgium", queue, owner, required: true},
        ));
        return true;
      }
    }
  }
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
      {resume, special: "berlinConference", stage: "influence", queue: rest.slice(1), seat: entry.seat, label: entry.label, owner, belgiumDone, required: true},
      undefined,
      `柏林会议：${berlinConferencePlayerZh(entry)} 在非洲放置 1 个影响标记`,
    ));
    return true;
  }
  // Errata: the order repeats "until all uncontrolled spaces on the submap
  // contain a player marker", so a drained queue starts the next round.
  if (africanInfluenceSpaces(G).length > 0) {
    return openBerlinConferenceStep(G, ctx, resume, berlinConferenceOrder(G, owner), owner, belgiumDone);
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
    bonus: auctionBid(G, power) + (diplomacyHolders(G.spaces.egypt).includes(power) || G.spaces.egypt.ally === power ? 2 : 0),
  }));
  if (contenders.length === 0) return;
  const {winner, totals} = auctionWinner(G, ctx, contenders);
  for (const id of EGYPTIAN_SPACES) {
    const state = G.spaces[id];
    if (!state) continue;
    setSpaceControl(G, id, winner, {clearInfluence: true, clearDiplomacy: true});
    log(G, winner, "controlMarkerPlaced", {space: id, control: winner});
    state.influence = null;
    clearDiplomacyMarkers(state);
    // "If the UK or France wins, all Egyptian spaces become colonial home
    // spaces"; the Egypt key also becomes a colonial key for them. Clear a
    // previous UK/FR winner's override when another power (e.g. OT on a replay)
    // takes Egypt, so the old winner never keeps a stale colonial home.
    if (winner === "UK" || winner === "FR") {
      state.homeOverride = winner;
      if (SPACES[id]?.keyType !== undefined) state.keyTypeOverride = "colonial";
    } else if (state.homeOverride === "UK" || state.homeOverride === "FR") {
      state.homeOverride = undefined;
      state.keyTypeOverride = undefined;
    }
  }
  if (played >= 2) changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
  // §23.5: every player who played a face-down card was involved in the event.
  recordCrisisInvolved(G, bidders.filter((power) => auctionBid(G, power) > 0));
  // Every bid is in: reveal the face-down titles before the private bid flags
  // are cleared.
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
    // Name each side in the label: the same card appears twice, once aiding
    // each contestant, and identical titles gave no way to tell which was which.
    const options = [
      ...auctionCards(G, "UK").map((id) => option(
        `card:${id}:a`,
        `Help ${POWER_DEFS[owner].name}: ${cardById(id).title}`,
        {card: id, side: "a"},
        true,
        `协助${POWER_DEFS[owner].nameZh}：${cardById(id).titleZh}`,
      )),
      ...auctionCards(G, "UK").map((id) => option(
        `card:${id}:b`,
        `Help ${POWER_DEFS[controller].name}: ${cardById(id).title}`,
        {card: id, side: "b"},
        true,
        `协助${POWER_DEFS[controller].nameZh}：${cardById(id).titleZh}`,
      )),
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
  // §23.5: the card players (including UK aid) were involved in the event.
  recordCrisisInvolved(
    G,
    [owner, controller, "UK" as Power].filter(
      (power) => auctionBid(G, power) > 0 || (power === "UK" && ukAid !== undefined),
    ),
  );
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
const grantBalkanIndependence = (G: ImperialElegyState, space: SpaceId, actor?: Power): void => {
  const minor = balkanMinorOf(space) ?? "Independent";
  placeControlMarker(G, space, minor, actor);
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
  // "At the end of the war the active player becomes the ally of Japan" — not
  // immediate: record the pending claim, which `demobilizeWar` applies.
  const crownJapanAlliance = (): void => {
    G.flags.japanAlliancePending = owner;
  };
  const defender = G.spaces[target].control;
  if (!isPower(defender)) {
    placeControlMarker(G, target, "Japan", owner);
    // "At the end of the war the active player becomes the ally of Japan" — the
    // target space is not itself an alliance marker.  Keep only the pending
    // claim; `demobilizeWar` puts the marker on Japan.
    crownJapanAlliance();
    return;
  }
  // Defending naval units in or adjacent to the Pacific Ocean box: the box
  // itself plus every naval box connected to it (Indian Ocean, South & Central
  // Pacific). Fleets sit in naval boxes, never inside a land port's box list.
  const pacificBox: SpaceId = "pacific-ocean";
  const adjacentPacificBoxes = new Set<SpaceId>(
    neighboursOf(pacificBox).filter((id) => isNavalBox(id)),
  );
  const defendingNavy = Object.values(G.units).filter((unit) => {
    if (unit.owner !== defender || unit.naval !== true) return false;
    if (unit.space === pacificBox) return true;
    if (!unit.space) return false;
    const space = unit.space as SpaceId;
    return adjacentPacificBoxes.has(space) || (SPACES[space]?.ports ?? []).includes(pacificBox);
  });
  if (discard && randomDiscardCandidates(G, defender).length > 0) {
    discardRandomHandCardTriggering(G, defender, "empireOfTheSun", ctx);
  }
  // "-1 DRM for each defending naval unit in or adjacent to the Pacific, -1 if
  // the defender immediately discards a random card.  On 3 or more Japan wins."
  const roll = die(ctx, 6) - defendingNavy.length - (discard ? 1 : 0);
  const won = roll >= 3;
  if (won) placeControlMarker(G, target, "Japan", owner);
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
 * One card-driven alliance step: 8.4's cap is absolute, so it goes through
 * `shiftAlliance` and a blocked step is logged like 20.9's.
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

/** A92: "Shift both powers away from each other on the Alliance Track (both neutral: random)." */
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
  // "Shift both powers away from each other": b moves toward the side it sits
  // away from a.
  shiftAllianceOnce(G, b, indexB > indexA ? "te" : "ta");
};

const applyNavalArmsRace = (G: ImperialElegyState, ctx: Ctx, actor: Power, target: Power): void => {
  // "You and the chosen power get a 1 CP naval discount this turn and next";
  // `constructFleet` reads the flag and expiry.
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
      raiseNavalCounterLimit(G, power);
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
  // 25.2: without the US chit on the alliance track there is nothing to shift
  // — the ACW exception (CSA won, or the war running) keeps the US out.
  // 32.1: once the US joins the GW its chit stays put — it will not switch sides.
  if (total === 6 && usChitOnTrack(G) && G.gw?.usIn !== true && G.gw?.usSurrendered !== true) {
    const box = G.powers[target].alliance;
    const side: "te" | "ta" | null = box.startsWith("te") ? "te" : box.startsWith("ta") ? "ta" : null;
    if (side !== null) {
      const index = ALLIANCE_TRACK.indexOf(usAllianceBox(G));
      const next = ALLIANCE_TRACK[Math.max(0, Math.min(ALLIANCE_TRACK.length - 1, index + (side === "te" ? 1 : -1)))];
      G.persistent.usAlliance = next;
      if (isCommittedBox(next)) enterGwAlly(G, ctx, "US", side);
    }
  }
};

/**
 * A17 Assassination!, A18 Socialist Musings, A56 Nationalism: the victim "must
 * either decrease their stability by 1 or discard a random card (…if they cannot
 * discard)"; an empty hand forces the loss.
 */
const openStabilityOrCardChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  context: Record<string, unknown>,
): boolean => {
  if (randomDiscardCandidates(G, power).length === 0) {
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
  if (choice === "discard" && randomDiscardCandidates(G, power).length > 0) {
    discardRandomHandCardTriggering(G, power, "eventDiscard", ctx);
    log(G, power, "stabilityOrCard", {choice: "discard"});
    return;
  }
  changeStability(G, power, -1, ctx);
  log(G, power, "stabilityOrCard", {choice: "stability"});
};

/** The chain dispatcher: consumes the option and opens the next step or closes. */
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
        const minors = optionId === "neutral" ? gwMinorMarkableSpaces(G) : gwMinorJoinableSpaces(G);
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
      if (stage === "neutral") {
        const space = optionId as SpaceId;
        if (!gwMinorMarkableSpaces(G).includes(space)) {
          finishCardChain(G, ctx, pending);
          return;
        }
        // "place a strict neutrality marker on a minor power; powers with a
        // strict neutrality marker cannot join the GW."
        G.spaces[space].strictNeutrality = true;
        log(G, owner, "gwStrictNeutrality", {space});
        finishCardChain(G, ctx, pending);
        return;
      }
      if (stage === "join") {
        const space = optionId as SpaceId;
        if (!gwMinorJoinableSpaces(G).includes(space)) {
          finishCardChain(G, ctx, pending);
          return;
        }
        // Printed GW-01 face ("On a roll ≥ 3"): 3+ succeeds; 6.0 defers to the card.
        const roll = die(ctx, 6);
        if (roll < 3) {
          log(G, owner, "gwMinorDeclined", {space, roll});
          finishCardChain(G, ctx, pending);
          return;
        }
        const sides = gwMinorJoinSides(G, space);
        if (sides.length === 0) {
          log(G, owner, "gwMinorDeclined", {space, roll});
          finishCardChain(G, ctx, pending);
          return;
        }
        openDecision(G, ctx, decision(
          "eventChoice",
          owner,
          "Minor Power Entry: choose the side the minor joins",
          sides.map((side) => option(
            side,
            side === "te" ? "Triple Entente" : "Triple Alliance",
            undefined,
            false,
            side === "te" ? "协约国" : "同盟国",
          )),
          {resume, special: "gwMinorPowerEntry", stage: "side", owner, space, roll, required: true},
          undefined,
          "小国参战：选择该小国加入的一方",
        ));
        return;
      }
      if (stage === "side") {
        const space = context.space as SpaceId;
        const side = optionId as GwSide;
        if (!gwMinorJoinableSpaces(G).includes(space) || !gwMinorJoinSides(G, space).includes(side)) {
          finishCardChain(G, ctx, pending);
          return;
        }
        const members = gwSideMembers(G, side);
        if (members.length === 0) {
          finishCardChain(G, ctx, pending);
          return;
        }
        openDecision(G, ctx, decision(
          "eventTargetPower",
          owner,
          "Minor Power Entry: choose an alliance member to control the minor",
          powerOptions(members),
          {resume, special: "gwMinorPowerEntry", stage: "controller", owner, space, side, roll: context.roll, required: true},
          undefined,
          "小国参战：选择一个同盟成员控制该小国",
        ));
        return;
      }
      if (stage === "controller") {
        const space = context.space as SpaceId;
        const side = context.side as GwSide;
        const controller = optionId as Power;
        if (
          !gwMinorJoinableSpaces(G).includes(space) ||
          !gwMinorJoinSides(G, space).includes(side) ||
          !gwSideMembers(G, side).includes(controller)
        ) {
          finishCardChain(G, ctx, pending);
          return;
        }
        applyGwMinorEntry(G, owner, space, side, controller, Number(context.roll ?? 0));
        finishCardChain(G, ctx, pending);
        return;
      }
      finishCardChain(G, ctx, pending);
      return;
    }
    case "polishRevolt": {
      // Step 1 picks the victim; steps 2–3 place Polish armies in two of its
      // spaces; step 4 is its stability-or-discard choice.
      const stage = String(context.stage ?? "");
      const victim = stage === "choice"
        ? pending.power
        : stage === "space1" || stage === "space2"
          ? (context.victim as Power)
          : (optionId as Power);
      const openVictimChoice = (): void => {
        if (randomDiscardCandidates(G, victim).length > 0) {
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
          if (discardRandomHandCardTriggering(G, victim, "polishRevolt", ctx) === null) {
            changeStability(G, victim, -1, ctx);
          }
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
      // Russia answered the shared stability-or-card choice; the printed
      // additional draw comes after that answer.
      if (optionId === "discard") {
        if (discardRandomHandCardTriggering(G, "RU", "revolution1905", ctx) === null) {
          changeStability(G, "RU", -1, ctx);
        }
      } else {
        changeStability(G, "RU", -1, ctx);
      }
      drawCards(G, ctx, owner, 1);
      finishCardChain(G, ctx, pending);
      return;
    }
    case "economicPanic": {
      // The deciding power answered; apply and move to the next player.
      const queue = (context.queue as Power[] | undefined) ?? [];
      const answered = (context.answered as Power[] | undefined) ?? [];
      const power = pending.power;
      if (optionId === "discard") {
        if (discardRandomHandCardTriggering(G, power, "economicPanic", ctx) === null) {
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
    case "failedReforms": {
      const owner = (context.owner as Power | undefined) ?? pending.power;
      const chosen = G.units[optionId];
      if (!chosen || chosen.owner !== "OT" || chosen.kind !== "army" || chosen.steps !== 2) {
        finishCardChain(G, ctx, pending);
        return;
      }
      chosen.steps = 1;
      let flipped = Number(context.flipped ?? 0) + 1;
      if (flipped < 2) {
        const remaining = Object.values(G.units).filter(
          (u) => u.owner === "OT" && u.kind === "army" && u.steps === 2,
        );
        if (remaining.length > 1) {
          openDecision(G, ctx, decision(
            "eventChoice",
            "OT",
            "Failed Reforms: choose another full-strength Ottoman army to flip to reduced",
            remaining.map((army, index) => option(
              army.id,
              army.space ? `${spaceLabel(army.space, "en")} (${index + 1})` : `Reserve army (${index + 1})`,
              undefined,
              false,
              army.space ? `${spaceLabel(army.space, "zh_CN")}（${index + 1}）` : `预备军（${index + 1}）`,
            )),
            {...context, owner, stage: "pick", flipped},
            undefined,
            "改革失败：再选择一支满编奥斯曼军团翻为减员",
          ));
          return;
        }
        if (remaining.length === 1) {
          remaining[0].steps = 1;
          flipped += 1;
        }
      }
      drawCards(G, ctx, owner, 1);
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
      if (applied && stage !== "backfireChoice" && rollBackfire) {
        const roll = die(ctx, 6);
        log(G, owner, "stabilityOrCardBackfire", {roll, target: target ?? null});
        if (roll === 1) {
          const next = {...context, target, stage: "backfireChoice", owner};
          if (openStabilityOrCardChoice(G, ctx, owner, next)) return;
        }
      }
      if (applied && stage !== "backfireChoice" && actorStability) {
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
        const queue = (context.queue as {seat: Power; label: string}[] | undefined) ?? [];
        if (optionId !== "done" && africanInfluenceSpaces(G).includes(optionId as SpaceId)) {
          // The Belgian ally answering the decision places the marker.
          placeControlMarker(G, optionId, "Belgium", pending.power);
        }
        if (!openBerlinConferenceStep(G, ctx, resume, queue, owner, true)) finishCardChain(G, ctx, pending);
        return;
      }
      const seat = (context.seat as Power | undefined) ?? pending.power;
      G.spaces[optionId].influence = seat;
      log(G, seat, "influencePlaced", {space: optionId});
      const queue = (context.queue as {seat: Power; label: string}[] | undefined) ?? [];
      if (!openBerlinConferenceStep(G, ctx, resume, queue, owner, context.belgiumDone === true)) finishCardChain(G, ctx, pending);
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
        if (!hasCounterFor(G, target, "dreadnought")) {
          log(G, target, "noLegalTarget", {card: G.resolvingCard});
          finishCardChain(G, ctx, pending);
          return;
        }
        const ports = Object.values(SPACES)
          .filter((s) => (s.ports?.length ?? 0) > 0 && friendlyPort(G, target, s.id))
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
      if (hasCounterFor(G, target, "dreadnought")) {
        placeUnit(G, target, "dreadnought", optionId, 2);
        log(G, target, "fleetBuilt", {space: optionId, kind: "dreadnought"});
      }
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
        // The defender may discard a random card for -1; even when the active
        // player also controls the target, that seat makes the printed choice.
        if (randomDiscardCandidates(G, controller).length > 0) {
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
        grantBalkanIndependence(G, optionId, owner);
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
          grantBalkanIndependence(G, space, owner);
        }
        // The remaining effects own the second WTT increase and award; resolving
        // the crisis precedes Macedonia. Legacy saves carry no award effect — resume
        // their tail without charging the increase twice.
        if (!resume.some((effect) => effect.type === "special" && effect.handler === "balkanWarsAward")) {
          openBalkanAward(G, ctx, resume, owner);
          return;
        }
        finishCardChain(G, ctx, pending);
        return;
      }
      const award = optionId;
      const control = award === "OT" ? "OT" : (balkanMinorOf(award) ?? "Independent");
      placeControlMarker(G, "macedonia", control, owner);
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
      // The Ottoman seat answered. "The OT player accepts one of these cards": a
      // round with an offer has no 3 CP answer, so an unknown choice (a legacy
      // `accept:none`) falls back to 3 CP rather than stalling the card.
      const choice = optionId.startsWith("accept:") ? optionId.slice("accept:".length) : "none";
      const entry = choice === "none" ? undefined : offers.find((o) => o.card === choice);
      // A printed power-list exclusion still applies to an accepted gift: a
      // card the Ottomans may not play cannot enter OT's industrialization slot.
      if (entry !== undefined && !powerListAllows(G, "OT", entry.card)) {
        G.cpRemaining += 3;
        log(G, owner, "modernizationNoOffer", {cp: 3, reason: "power-list"});
        finishCardChain(G, ctx, pending);
        return;
      }
      if (entry === undefined || G.powers.OT.industryCard !== null) {
        G.cpRemaining += 3;
        log(G, owner, "modernizationNoOffer", {cp: 3});
        finishCardChain(G, ctx, pending);
        return;
      }
      // "places an industrialization chit on it, the gifting player then draws a
      // card": the card becomes OT's industry card and the giver redraws.
      const def = cardById(entry.card);
      const giver = G.powers[entry.power];
      giver.hand = giver.hand.filter((id) => id !== entry.card);
      giver.cpChain = giver.cpChain.filter((id) => id !== entry.card);
      drawCards(G, ctx, entry.power, 1);
      // The face-up card must be in the slot *before* the event chain unwinds:
      // `isHeldAsIndustryCard` keeps `finalizePendingCard` from discarding it.
      G.powers.OT.industryCard = entry.card;
      // 12.13: "All players with auto industrialization chits automatically
      // industrialize if they played a card, of any CP value, into it." A gift
      // counts, so the chit stays.
      log(G, owner, "modernizationAccepted", {card: entry.card, from: entry.power});
      finishCardChain(G, ctx, pending);
      // "If a player gives OT a mandatory event, the OT player conducts the
      // event." No CP are granted; `pendingCard` holds the home card until done.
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
 * UK-3 Sun Never Sets: the free fleet must satisfy 12.4; prefer London, then the
 * first controlled territorial home key with a free port slot.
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

/** UK-3: the India clauses (stable marker, Indian Fort, and the 2 CP Indian grant). */
const applySunNeverSetsIndia = (G: ImperialElegyState): void => {
  // Card A033: once India is independent the India clauses cannot restore the
  // stable marker, the fort or the Indian CP grant.
  if (G.powers.UK.indiaIndependent === true) {
    G.powers.UK.indiaStable = false;
    return;
  }
  G.powers.UK.indiaStable = true;
  placeIndianFort(G, "india");
  G.powers.UK.flags.freeIndianCp = 2;
};

/** UK-3: the naval clause's 2 CP operation grant. */
const applySunNeverSetsNavalGrant = (G: ImperialElegyState): void => {
  G.powers.UK.flags.freeOperationCp = 2;
};

/**
 * H-FR-5 The City of Light: roll, apply the purchased `-drm`, grant the point
 * when the result is ≤ the current turn (clamped to 1).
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

/**
 * H-FR-6 war half: 2 reserve army steps and the CP-valued declaration. Errata
 * 12.17: no CP banked; `declareWar` consumes the entitlement.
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

/** Re-validate living minority-nationality targets from the choice-time snapshot. */
const prospectsForChoice = (G: ImperialElegyState, actor: Power, data: Record<string, unknown>): Power[] =>
  ((data.eligible as Power[] | undefined) ?? []).filter((p) => p !== actor && !G.powers[p].eliminated &&
    Object.values(SPACES).some((space) => G.spaces[space.id]?.control === p && minorityNationalitiesFor(G, space.id, p).length > 0));

const doSpecial = (G: ImperialElegyState, ctx: Ctx, actor: Power, handler: string, args: Record<string, unknown> = {}, resume: Effect[]): boolean => {
  switch (handler) {
    case "nationalRailroad": {
      // A21's printed effect applies only when the card is committed as an
      // industrialization card; playing it for its event has no immediate effect.
      log(G, actor, "nationalRailroadEvent", {card: G.resolvingCard ?? "IE-A021"});
      return true;
    }
    case "colonialConflict": {
      const candidates = legalSpaces(G, actor)
        .filter((id) => {
          const def = SPACES[id];
          // 3.1.3 / 3.1.4: every space on the Asia or North America submap is in
          // that continent, even when its region label is e.g. "pacific"
          // (Caroline Islands, New Guinea).
          const inContinent = def.region === "africa" || def.region === "asia" ||
            def.region === "northAmerica" || def.submap === "asia" || def.submap === "northAmerica";
          if (!inContinent) return false;
          const s = G.spaces[id];
          // "controlled by a player": a minor-controlled space is not a
          // colonial conflict target.
          if (!isPower(s.control)) return false;
          if (isHomeSpace(G, id, s.control)) return false;
          // "As each space can only contain a single pacification marker":
          // an existing marker (including a 0-value one) makes it ineligible.
          if (hasPacificationMarker(G, id)) return false;
          return true;
        });
      if (candidates.length === 0) {
        // Printed: "it is possible that there are no eligible spaces for this
        // event, in which case this event has no effect." Say so in the log.
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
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
      // A17/A18 choose any player; A56 needs a minority-nationality space in
      // its opponent branch; the other branch grants the actor +1 stability.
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
      const actorStability = args.actorStability === true || Number(args.actorStability ?? 0) > 0;
      if (args.choiceMode === true) {
        // Rule 9.0 and playbook A056: one of the two choices; the actor's
        // +1 is exclusive with lowering an opponent or making them discard.
        openDecision(G, ctx, decision(
          "eventChoice",
          actor,
          "Nationalism: choose one event option",
          [
            option("opponent", "Decrease an opponent's stability or force them to discard: choose the target next", undefined, candidates.length > 0, "令控制少数民族的对手稳定 -1 或随机弃牌：下一步选择对手"),
            option("self", "Gain 1 stability", undefined, true, "自己稳定 +1"),
          ],
          {resume, special: "nationalismChoice", owner: actor, stage: "mode", eligible: candidates},
          undefined,
          "民族主义：二选一：令控制少数民族的对手稳定 -1 或随机弃牌，或自己稳定 +1",
        ));
        return false;
      }
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        if (actorStability) changeStability(G, actor, 1, ctx);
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
          actorStability,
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
      // Printed: "Add two to the pacification value in a space. Roll to pacify that
      // space. OR eliminate a rebel army in a space you control or influence, then
      // place/move an EF there and immediately attempt pacification." Every target
      // is an option under the 12.11 legality, plus the errata's Egyptian special.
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
        // 4.7.3: an allied minor controls its own spaces; "a space you control
        // or influence" means your control marker or your influence marker.
        if (state.influence !== actor && state.control !== actor) continue;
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
        isIndependentMinor(G, "Egypt") &&
        diplomacyHolders(egypt).includes(actor)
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
      // "The UK player and French player place a control marker in China (the UK
      // places first)"; each chooses, and a power with no legal space is skipped.
      // The helper returns true only when it opened a decision.
      return !openSecondOpiumWarStep(G, ctx, resume, chainQueue(G, ["UK", "FR"]));
    }
    case "britishTrade": {
      const uk = G.powers.UK;
      const chosen = (uk.flags.homeCardThisTurn as string | undefined) ?? uk.selectedHomeCard;
      const other = uk.homeCards.find((id) => id !== chosen);
      if (other && !uk.hand.includes(other)) uk.hand.push(other);
      return true;
    }
    case "suezCanal": {
      // Egypt's two printed ports are static map data (`constant/spaces.ts`); the
      // canal's state is `persistent.suezCanal`, which every crossing already gates
      // on. Writing the port list here changed a module constant instead of state —
      // and the inspector's dry run ran this handler too, so merely opening A055
      // mutated the board definition for the whole server process.
      G.persistent.suezCanal = true;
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
      let boxersPlaced = 0;
      for (const id of ["shandong-peninsula", "shanghai", "guangzhou"]) {
        // Printed: "…if they contain a player control marker."  A Qing China
        // marker is a minor's, not a player's, so the Boxers do not appear in
        // the three spaces until one of the powers has taken control.
        if (isPower(G.spaces[id].control)) {
          // "Place a reduced Boxer army": a rebel counter with one step.
          const rebel = placeNonPlayerCounter(G, "REBEL:Boxer", "rebelArmy", id, 1);
          if (rebel) {
            boxersPlaced += 1;
            // Merge into an existing rebellion record rather than overwriting
            // it: a WoI/earlier Boxer record's other armies must stay listed.
            const state = G.spaces[id];
            if (state.rebellion) {
              state.rebellion.rebels.push(rebel.id);
            } else {
              state.rebellion = {minor: "Boxer", step: 0, rebels: [rebel.id], noWoi: true};
            }
          }
        }
      }
      // "All players with control markers in Qing China gain a -1 card marker
      // until all the rebels are destroyed… players do not lose this -1 card
      // marker until all the Boxers are eliminated." Without a Boxer on the map
      // there is no rebellion to outlast, so the marker is not imposed.
      if (boxersPlaced > 0) {
        const marked = new Set<Power>();
        for (const [spaceId, state] of Object.entries(G.spaces)) {
          if (SPACES[spaceId]?.minorHome !== "Qing China") continue;
          if (isPower(state.control)) marked.add(state.control);
        }
        for (const power of marked) {
          G.powers[power].persistentCardMarkers = (G.powers[power].persistentCardMarkers ?? 0) - 1;
          G.persistent[`boxerCardMarker_${power}`] = 1;
        }
      }
      return true;
    }
    case "berlinConference": {
      // "The limit of one influence marker in Africa is lifted for the rest of
      // the game"; `placeInfluence`/`removeInfluence` read this (12.5.2 / 12.6).
      G.persistent.berlinConference = true;
      return openBerlinConferenceStep(G, ctx, resume, berlinConferenceOrder(G, actor, true), actor, false, false);
    }
    case "quagmire": {
      // "Give a -1 card marker to any player that is pacifying a space.
      // Additionally, decrease the value of their pacification marker by 2 to a
      // minimum of 0." A 0-value marker is still a marker (12.11).
      const candidates = pacifiedSpaces(G);
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision("eventTargetSpace", actor, "Choose a space being pacified", candidates.map((id) => option(id, spaceLabel(id, "en"), undefined, false, spaceLabel(id, "zh_CN"))), {resume, special: handler}));
      return false;
    }
    case "looseGrip": {
      // 9.0 + card face: one event option is chosen (the two spaces in Libya
      // OR Tunisia), never both. Each option names its spaces, and a space
      // changes hands only while still Ottoman controlled.
      const requested = Array.isArray(args.spaces)
        ? (args.spaces as unknown[]).filter((id): id is SpaceId => typeof id === "string" && id.length > 0)
        : [];
      const named = (requested.length > 0 ? requested : LOOSE_GRIP_SPACES)
        .filter((id) => G.spaces[id]?.control === "OT");
      if (named.length === 0) {
        // "Remove from the game if Tunisia and Libya are no longer Ottoman
        // controlled": remove it now, not via the normal discard.
        removeLooseGripIfDue(G, "event");
        return true;
      }
      for (const id of named) {
        if (!rejectIndiaMarker(G, actor, id, "control", actor)) {
          setSpaceControl(G, id, actor);
          log(G, actor, "looseGrip", {space: id});
        }
      }
      return true;
    }
    case "indianNationalism": {
      // 33.2.2: "If the Indian Stability marker was already on its unstable
      // side India immediately gains independence" (Sepoy only flips it).
      if (G.powers.UK.indiaStable === false) applyIndiaIndependence(G);
      else G.powers.UK.indiaStable = false;
      return true;
    }
    case "deathOfFranzJoseph": {
      changeStability(G, "AU", -1, ctx);
      return true;
    }
    case "impulsiveRuler": {
      // 9.1.5: "Once its event is resolved, the player… does not get any CP… but
      // instead draws another card." `playCard` grants the CP, so clear it here.
      if (G.resolvingCard === "IE-A105") {
        // A response play does not spend (or clear) the active seat's CP.
        if (G.flags.resolvingResponseCard !== true) G.cpRemaining = 0;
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
      return openSpecialSpace(
        G, ctx, actor, handler, qingInterventionSpaces(G),
        "Choose a space in Qing China for the Qing army", resume,
        "在清帝国选择一个空间放置清军",
      );
    }
    case "graveyardOfEmpires": {
      G.persistent.goe = "afghanistan";
      const ef = landUnitsIn(G, "afghanistan").find((u) => u.kind === "expeditionary");
      if (ef) removeUnit(G, ef.id);
      // "The player with an influence or control marker in Afghanistan gains a
      // -1 card marker, then remove the marker." Control outranks bare influence.
      const holder = isPower(G.spaces.afghanistan.control)
        ? G.spaces.afghanistan.control as Power
        : isPower(G.spaces.afghanistan.influence) ? G.spaces.afghanistan.influence as Power : null;
      if (holder !== null) {
        G.powers[holder].cardMarkers -= 1;
        if (G.spaces.afghanistan.control === holder) setSpaceControl(G, "afghanistan", null);
        if (G.spaces.afghanistan.influence === holder) G.spaces.afghanistan.influence = null;
        recomputeTracks(G);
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
      // "Place a control marker in a Qing-controlled space in China, then choose
      // another player to do the same. … does not allow markers where one exists."
      // The helper returns true only when it opened a decision.
      return !openRebellionsInChinaPlacement(G, ctx, resume, actor, actor, "place");
    }
    case "greatGame": {
      // Errata: "Place an influence marker and an EF… If you already have an
      // influence marker, just place the EF… Then immediately pacify."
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
      // "The UK player may immediately discard a 3 or 4 CP card… to ignore this
      // event." The print bars neither actor nor card kind (a home card may go).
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
      // "This event has no effect during the Great War." The card is still
      // playable as a standard event during a German GW impulse, but does nothing.
      if (G.gw?.active === true) return true;
      G.powers.GE.flags.landDrm = 1;
      return true;
    }
    case "dreyfusAffair": {
      if (G.gw?.active !== true) G.powers.FR.flags.frLandDrm = -1;
      return true;
    }
    case "folieDeGrandeur": {
      // "Place a pacification marker in a space in Asia, Africa or North America
      // that France controls."
      changeStability(G, "FR", -1, ctx);
      G.powers.FR.cardMarkers -= 1;
      const candidates = Object.values(SPACES)
        .filter((s) => (s.region === "asia" || s.region === "africa" || s.region === "northAmerica")
          && G.spaces[s.id].control === "FR"
          && !hasPacificationMarker(G, s.id))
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
      // Indochina and Mexico are the special targets (minor or US excluded);
      // nothing else is barred, so no region filter on the general list.
      const preferred = ["indochina", "mexico"].filter((id) =>
        G.spaces[id] && !isPower(G.spaces[id].control) && G.spaces[id].control !== "United States");
      const general = legalSpaces(G, actor, {uncontrolled: true})
        .filter((id) => !preferred.includes(id)
          && !isNavalBox(id)
          && influencePlacementProblem(G, actor, id) === null);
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
      // The +1 stability is the card's own `stability` effect (applying it twice
      // granted +2). 33.4.1: it grants full citizenship; rights are also kept.
      grantAuCitizenship(G, "Hungarians");
      G.persistent.dualMonarchy = true;
      G.persistent.dualMonarchyPlayed = true;
      return true;
    }
    case "multiculturalEmpire": {
      // 9.0 / playbook: A48 offers two event choices, never grants both.
      // With the Dual Monarchy, choosing a grant excludes the AU loss; the
      // grey option is decreasing AU stability by one without granting rights.
      const dual = G.persistent.dualMonarchyPlayed === true || G.persistent.dualMonarchy === true;
      const rights = dual && !auCitizenshipBlocked(G) ? auGrantCandidates(G, "rights", false) : [];
      const citizenship = dual && !auCitizenshipBlocked(G) ? auGrantCandidates(G, "citizenship", false) : [];
      const modes: AuGrantMode[] = [];
      if (rights.length > 0) modes.push("rights");
      if (citizenship.length > 0) modes.push("citizenship");
      if (modes.length === 0) {
        if (dual) log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        changeStability(G, "AU", -1, ctx);
        log(G, "AU", "multiculturalEmpire", {choice: "stability"});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        "Multicultural Empire: choose one event option (grant, or decrease AU stability by 1)",
        [
          ...(rights.length > 0 ? [option("rights", "Grant rights to one nationality", undefined, false, "给予一个民族权利")] : []),
          ...(citizenship.length > 0 ? [option("citizenship", "Attempt citizenship (roll 4+ on one die)", undefined, false, "尝试完整公民权（掷 4+）")] : []),
          option("stability", "Decrease Austrian stability by 1 (no grant)", undefined, false, "奥地利稳定 -1（不授予）"),
        ],
        {resume, special: handler, owner: actor, stage: "mode", required: true},
        undefined,
        "多元帝国：二选一：按条件授予权利/尝试公民权，或令奥地利稳定 -1",
      ));
      return false;
    }
    case "southGermanConfederation": {
      setSpaceControl(G, "bavaria", "AU");
      log(G, "AU", "controlMarkerPlaced", {space: "bavaria", control: "AU"});
      G.spaces.bavaria.homeOverride = "AU";
      // The Bavaria minor power ceases to exist; National Goals keep their
      // separate printed exception in `ngMinorAlliesOf`.
      G.spaces.bavaria.ally = null;
      clearDiplomacyMarkers(G.spaces.bavaria);
      for (const id of Object.keys(G.units)) {
        if (G.units[id].owner === "Bavaria") removeUnit(G, id);
      }
      recomputeTracks(G);
      return true;
    }
    case "impregnable": {
      // A057: level 3 fort in a friendly-controlled European space; 5.5.2 one
      // fort per space and 12.12 at most three forts per player.
      const ownedForts = Object.values(G.spaces).filter((s) => s.fort?.power === actor).length;
      const candidates = ownedForts >= 3
        ? []
        : legalSpaces(G, actor, {region: "europe", controlledBy: "self"}).filter((id) => !G.spaces[id].fort);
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
        "Impregnable: choose a friendly controlled European space for a level 3 fort",
        resume,
        "坚不可摧：选择一个友方控制的欧洲空间放置 3 级要塞",
      );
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
      // "Choose a player that controls a space with Polish nationality. Place a
      // Polish army and a 0 WoI marker in two spaces (or one). That player must
      // either decrease stability by 1 or discard a random card."
      const controllers = [...new Set(
        polishNationalitySpaces().map((id) => G.spaces[id].control)
          .filter((c): c is Power => isPower(c) && !G.powers[c].eliminated),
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
      // "The Russian player chooses a Balkan minor power (not Bosnia). Remove any
      // diplomacy markers belonging to another power. Russia allies with it."
      // Balkan minor powers other than Bosnia; Macedonia is not a minor power
      // (it can be controlled by Independent after a Balkan award).  12.8: an
      // alliance is with the minor power itself, so it must still control its
      // namesake space (Serbia under OT occupation is not a minor power to ally).
      const candidates = ["greece", "serbia", "bulgaria", "romania"]
        .filter((id) => G.spaces[id] && minorForPrimaryHome(id) !== null && G.spaces[id].control === minorForPrimaryHome(id))
        .filter((id) => canGainMinorAlly(G, "RU", id));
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
        "RU",
      );
    }
    case "powderKeg": {
      // Errata 53: the superseded minor-power OR branch is gone; place two rebel
      // armies in Ottoman-controlled Balkan spaces (not Istanbul) and a 0 WoI
      // marker in each space.
      const rebels = powderKegRebelTargets(G);
      if (rebels.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        actor,
        "Powder Keg: choose an Ottoman-controlled Balkan space for the first rebel army",
        spaceOptions(G, rebels),
        {resume, special: handler, stage: "keg1", required: true},
        undefined,
        "火药桶：为第一支叛军选择奥斯曼控制的巴尔干空间",
      ));
      return false;
    }
    case "failedReforms": {
      const armies = Object.values(G.units).filter((u) => u.owner === "OT" && u.kind === "army" && u.steps === 2);
      // The Ottoman player chooses which full-strength armies to flip (and the
      // card holder still draws the replacement card).  With two or fewer full
      // armies there is no choice to make.
      if (armies.length > 2) {
        openDecision(G, ctx, decision(
          "eventChoice",
          "OT",
          "Failed Reforms: choose a full-strength Ottoman army to flip to reduced",
          armies.map((army, index) => option(
            army.id,
            army.space ? `${spaceLabel(army.space, "en")} (${index + 1})` : `Reserve army (${index + 1})`,
            undefined,
            false,
            army.space ? `${spaceLabel(army.space, "zh_CN")}（${index + 1}）` : `预备军（${index + 1}）`,
          )),
          {resume, special: handler, stage: "pick", owner: actor, flipped: 0, required: true},
          undefined,
          "改革失败：选择一支满编奥斯曼军团翻为减员",
        ));
        return false;
      }
      for (const army of armies) army.steps = 1;
      drawCards(G, ctx, actor, 1);
      return true;
    }
    case "nationalism": {
      const candidates = POWERS.filter((p) => p !== actor && Object.values(SPACES).some((s) => s.nationalities?.length && G.spaces[s.id].control === p));
      const target = candidates[0] ?? "AU";
      if (discardRandomHandCardTriggering(G, target, "nationalism", ctx) === null) {
        changeStability(G, target, -1, ctx);
      }
      changeStability(G, actor, 1, ctx);
      return true;
    }
    case "miscommunication": {
      G.flags.miscommunication = true;
      return true;
    }
    case "secretTreaty": {
      // "Choose a minor power allied with an enemy player. Remove that player's
      // ally marker and replace it with your own." No region named; 4.2.1 caps it.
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
      // strength. Draw an additional card." The player picks the rebel; the marker
      // half is the pre-roll response and never reaches this handler.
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
      if (G.persistent.acw || G.persistent.csaIndependent) return true;
      // "American Trade: draw one card and gain a +1 card marker. OR Carry a Big
      // Stick: place an American control marker in either Mexico or Japan." No die.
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
      // "event cannot be played after Italy unifies".  The Italy-flashpoint
      // restriction is only on the Special's +1 card marker (see
      // `papalInfluenceCardBonus`), not the alliance/diplomacy event itself.
      if (isItalyUnified(G)) return true;
      if (!G.spaces[PAPAL_STATES_SPACE]) return true;
      if (G.spaces[PAPAL_STATES_SPACE].ally === actor) {
        // Already allied: "you can target any Italian minor power with this
        // event" (the Printed Special's +1 marker may still apply even when the
        // chosen minor is already an ally).  Still respect the 4.2.1 five-ally
        // cap at offer time; `canGainMinorAlly` exempts re-affirming an ally.
        const targets = italianMinorSpaces(G).filter((id) => id !== PAPAL_STATES_SPACE && canGainMinorAlly(G, actor, id));
        if (targets.length === 0) {
          if (papalInfluenceCardBonus(G, actor)) G.powers[actor].cardMarkers += 1;
          return true;
        }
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
      // "Remove an opposing player's diplomacy or ally marker in the Rome
      // space if one is present. Then gain an alliance with the Papal States."
      // The removal is its own clause, so it stands even if the 4.2.1 cap
      // refuses the new alliance.
      const rome = G.spaces[PAPAL_STATES_SPACE];
      if (isPower(rome.ally) && rome.ally !== actor) rome.ally = null;
      for (const holder of diplomacyHolders(rome)) {
        if (holder !== actor) removeDiplomacyMarker(rome, holder);
      }
      allyItalianMinor(G, actor, PAPAL_STATES_SPACE);
      if (papalInfluenceCardBonus(G, actor)) G.powers[actor].cardMarkers += 1;
      return true;
    }
    case "urabiRevolt": {
      // "Eliminate the minor power army in Egypt." Then the printed auction: UK,
      // FR and OT each play a card face down, roll d6 + its CP (+2 with a marker
      // in Egypt), and the highest total controls all of Egypt.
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
      // "All players must either discard a random card or lose one stability. If…
      // cannot do so they receive a -1 card marker." The conversion is per player.
      return openEconomicPanicStep(G, ctx, resume, actor, panicQueue(G));
    }
    case "zulus": {
      placeNonPlayerCounter(G, "REBEL:Zulu", "rebelArmy", "south-africa", 1);
      const controller = G.spaces["south-africa"].control;
      if (isPower(controller)) G.powers[controller].cardMarkers -= 1;
      return true;
    }
    case "crackColonialTroops": {
      // A71 can make Egypt colonial, so read the live type: "Place an elite
      // colonial EF in a colonial key you control (Russia: anywhere in Asia)."
      // It arrives alone, so it carries 5.1.3's exemption (SETUP_PLACEMENT_FLAG).
      const candidates = hasEliteColonialEfCounter(G, actor)
        ? Object.keys(SPACES).filter((id) => eliteColonialEfDestinationAllowed(G, id, actor))
        : [];
      if (candidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Crack Colonial Troops: choose a space", resume, "精锐殖民地部队：选择一个空间");
    }
    case "conquestCentralAsia": {
      G.spaces["central-asia"].homeOverride = "RU";
      setSpaceControl(G, "central-asia", "RU");
      log(G, actor, "controlMarkerPlaced", {space: "central-asia", control: "RU"});
      // 4.2: placing a counter still consumes one of Russia's printed reserve
      // counters; an exhausted pool logs and skips the placement.
      if (hasCounterFor(G, "RU", "reserveArmy")) {
        placeUnit(G, "RU", "reserveArmy", "central-asia", 2);
      } else {
        log(G, "RU", "reserveArmyLimited", {});
      }
      G.persistent.russianAsiaReserve = true;
      return true;
    }
    case "nationalistUprising": {
      const candidates = eligibleNationalistUprisingSpaces(G);
      return openSpecialSpace(G, ctx, actor, handler, candidates, "Choose a space containing a minority nationality", resume, "选择一个包含少数民族的空间");
    }
    case "boerWars": {
      // "Place the Boer pacification marker in South Africa. The Boers are pacified
      // on a roll of 11+." A 12.11.2 special counter: raises the target, no +2.
      G.spaces["south-africa"].pacification = 0;
      G.spaces["south-africa"].pacificationMarker = true;
      G.persistent.boers = "south-africa";
      const controller = G.spaces["south-africa"].control;
      if (isPower(controller)) G.powers[controller].cardMarkers -= 1;
      log(G, actor, "boerWars", {space: "south-africa"});
      return true;
    }
    case "mahdistWar": {
      return openSpecialSpace(
        G, ctx, actor, handler, africanMarkedSpaces(G),
        "Choose an African space with a player marker", resume,
        "选择一个带玩家标记的非洲空间",
      );
    }
    case "ourPlaceInTheSun": {
      G.powers[actor].flags.freeColonialCp = 5;
      return true;
    }
    case "navalArmsRace": {
      // "Choose one player with whom you are not allied; that player must be the
      // UK or adjacent to a naval box you are also adjacent to."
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
      // "Flip a 0 WoI marker to its +1 side. A space with a +1 WoI marker
      // immediately gains independence." The chosen space runs 20.8's sequence.
      const targets = woiZeroSpaces(G);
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
      // "All players may now build dreadnoughts." This unlock is unconditional
      // and separate from the actor's placement: even if the actor has no
      // counter left or no friendly European port, the build gate still opens.
      G.persistent.dreadnoughts = true;
      // "Gain a dreadnought and place it in a friendly port space in Europe." The
      // port is chosen; no friendly port means nothing rather than a foreign dock.
      if (!hasCounterFor(G, actor, "dreadnought")) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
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
      // Balkans…" The card prints TWO increases and each may incite a crisis, so
      // the handler can be re-entered; `balkanWarsDone` makes the body run once.
      if (G.flags.balkanWarsDone === G.resolvingCard) return true;
      if (G.resolvingCard) G.flags.balkanWarsDone = G.resolvingCard;
      const openBalkanIndependence = (candidates: SpaceId[]): boolean => {
        const needed = Math.min(2, candidates.length);
        if (needed === 0) return false;
        if (candidates.length <= needed) {
          // No choice to make: every remaining Ottoman Balkan space goes.
          for (const space of candidates) grantBalkanIndependence(G, space, actor);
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
      // Rule 23.1: the card data raises the WTT first; this is the "rest of the
      // text": "If the Ottomans control space(s) in the Balkans other than
      // Istanbul, remove all Ottoman ally markers in the Balkans and roll a die."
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
      // facedown… if not involved, the UK may help either side. Chosen players
      // roll a die + card CP; the higher total gains control."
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
      log(G, actor, "controlMarkerPlaced", {space: "bosnia-herzegovina", control: "AU"});
      G.spaces["bosnia-herzegovina"].homeOverride = "AU";
      // A103 grants Bosnians rights; A85 blocks the grant, not the annexation.
      if (!auCitizenshipBlocked(G) && !G.powers.AU.rights.includes("Bosnians")) {
        G.powers.AU.rights.push("Bosnians");
      }
      if (die(ctx, 6) >= 4) changeWtt(G, 1, ctx, G.resolvingCard ?? undefined);
      return true;
    }
    case "youngTurks": {
      // "Place an Ottoman elite corps with an Ottoman army. Permanent: (1) Turkish
      // manpower +1, (2) 2 ECs instead of one." A54 records the turn gate for
      // `playability.ts#youngTurksBlocksFailedReforms`.
      const army = Object.values(G.units).find(
        (u) => u.owner === "OT" && u.kind === "army" && u.space !== null && u.space !== undefined,
      );
      if (army?.space) {
        // 5.1.3: an EC must stack with an army; never create a lone EC in
        // Istanbul when every Ottoman army is gone.
        if (hasCounterFor(G, "OT", "eliteCorps")) placeUnit(G, "OT", "eliteCorps", army.space, 1);
      } else {
        log(G, "OT", "noLegalTarget", {card: G.resolvingCard});
      }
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
      // "A non-British player of your choice gains one dreadnought." 4.2 still
      // caps the physical dreadnought counter pool, so only targets with a
      // counter left are offered.
      const targets = highSeasFleetGainers(G);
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
      // "The Russian player must either decrease their stability by 1 or discard a
      // random card (if they cannot discard). Draw an additional card."  The
      // choice is made before the draw: a hand that was empty must take the
      // stability loss and cannot hide behind the card drawn by the event.
      const hasCards = randomDiscardCandidates(G, "RU").length > 0;
      if (!hasCards) {
        changeStability(G, "RU", -1, ctx);
        log(G, "RU", "stabilityOrCard", {choice: "stability", forced: true});
        drawCards(G, ctx, actor, 1);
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
      // A110: "If the Great War does not occur you receive -1 VP for playing this
      // event." Provisional: `outbreakGreatWar` refunds one VP per play.
      if (G.gw === null) {
        G.powers[actor].vp -= 1;
        const key = `extremeMilitarism_${actor}`;
        G.flags[key] = Number(G.flags[key] ?? 0) + 1;
      }
      return true;
    }
    case "grantRightsOrCitizenship": {
      // A95 Death of Franz Joseph is the prerequisite A112 prints; tag the state
      // while A95 resolves. A85 blocks the grant, not the record of the death.
      if (G.resolvingCard === "IE-A095") G.persistent.franzJosephDead = true;
      if (auCitizenshipBlocked(G)) return true;
      // Printed OR: full citizenship for a nationality with rights, or rights for
      // a nationality. Both legal opens the mode choice; each half then asks which
      // nationality, as the printed "a nationality" leaves the choice to Austria.
      const rights = auGrantCandidates(G, "rights", true);
      const citizenship = auGrantCandidates(G, "citizenship", true);
      const modes: AuGrantMode[] = [];
      if (rights.length > 0) modes.push("rights");
      if (citizenship.length > 0) modes.push("citizenship");
      if (modes.length === 0) {
        log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        return true;
      }
      if (modes.length === 1) {
        const mode = modes[0];
        const candidates = mode === "rights" ? rights : citizenship;
        if (candidates.length === 1) {
          applyAuGrant(G, ctx, mode, candidates[0], true);
          return true;
        }
        openAuNationalityChoice(G, ctx, handler, mode, candidates, resume);
        return false;
      }
      openDecision(G, ctx, decision(
        "eventChoice",
        "AU",
        "AU grant: full citizenship for a nationality with rights, or rights for a nationality",
        [
          option("citizenship", "Grant full citizenship", undefined, false, "授予完整公民权"),
          option("rights", "Grant rights", undefined, false, "授予权利"),
        ],
        {resume, special: handler, owner: "AU", stage: "mode", required: true},
        undefined,
        "奥匈：授予完整公民权，或给予一个民族权利",
      ));
      return false;
    }
    case "germanGeneralStaff": {
      changeStability(G, "GE", 1, ctx);
      const retrievable = G.discard.filter((id) => ["response", "combat"].includes(cardById(id).type));
      // Printed OR: take a response/combat card from the discard, or gain two ECs.
      // With no eligible card only the EC option remains.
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
      // Printed card text has no "OR": all clauses resolve, with the only choice
      // being the ship type when both a squadron and a dreadnought are legal.
      const kinds = sunNeverSetsFleetKinds(G, "UK");
      if (kinds.length > 1) {
        openDecision(G, ctx, decision(
          "eventChoice",
          actor,
          "Sun Never Sets: build a squadron or a dreadnought",
          [
            option("squadron", "Build a squadron", undefined, false, "建造 1 个分舰队"),
            option("dreadnought", "Build a dreadnought", undefined, false, "建造 1 艘无畏舰"),
          ],
          {resume, special: handler, stage: "fleet", required: true},
          undefined,
          "日不落：建造分舰队还是无畏舰",
        ));
        return false;
      }
      if (kinds.length === 1) placeSunNeverSetsFleet(G, actor, kinds[0]);
      applySunNeverSetsNavalGrant(G);
      applySunNeverSetsIndia(G);
      return true;
    }
    case "balanceOfPower": {
      // Option B: "Playable as an event to gain 1 stability. Draw a card." Option A
      // (primary defender of a just-declared war) is `moves.playBalanceOfPower`.
      G.powers.UK.flags.balanceOfPower = true;
      changeStability(G, "UK", 1, ctx);
      drawCards(G, ctx, actor, 1);
      return true;
    }
    case "cityOfLightHome": {
      // The +1 stability is the card's declared `stability` effect already
      // applied by `resolveEffects`; repeating it here granted +2.
      G.cpRemaining += 3;
      // "…3 CP to spend. Roll: if the result is ≤ the current turn gain 1 City of
      // Light point. Before rolling you may forgo X CP for -X DRM." X = ≤3.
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
      // Printed OR (the playbook's "secondary ability"): war half — 2 reserve army
      // steps then the CP-valued declaration — or retrieval of A046/A070 from the
      // discard, playable immediately. Nothing retrievable leaves only the war half.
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
      // "Choose an independent minor power in Europe. Remove an opposing player's
      // diplomacy marker, and gain an alliance with it." 12.8: only one ally, so a
      // minor wearing another ally marker is out of reach — except a German one.
      const candidates = Object.values(SPACES)
        .filter((s) => s.region === "europe"
          && s.minorHome !== undefined
          && G.spaces[s.id].control === s.minorHome
          && !isPower(G.spaces[s.id].control)
          && (!isPower(G.spaces[s.id].ally) || G.spaces[s.id].ally === "AU"
            || HABSBURG_GERMAN_MINORS.includes(s.id)))
        .map((s) => s.id);
      if (candidates.length === 0) {
        awardHabsburgGermanBonus(G);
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
      // Both options open with "Gain 1 stability": rights, or citizenship for a
      // rights-holder (3+, +1 per citizen; may forgo stability for +2 DRM).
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
          if (mode === "rights") {
            resolveKaiserreich(G, ctx, mode, candidates[0], resume, handler);
            return true;
          }
          // The forgo-stability prompt belongs to the citizenship attempt even
          // when only one nationality (and no rights choice) qualifies.
          if (openKaiserreichSacrificeChoice(G, ctx, candidates[0], resume, handler)) return false;
          resolveKaiserreich(G, ctx, mode, candidates[0], resume, handler);
          return true;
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
      // "Then declare war against the Ottomans using this card's CP value." Target
      // and aim live in the card's declaration policy: only OT, liberation or
      // conquest, with the 13.1.2 Balkan exception.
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
      // Both halves open with "Gain 1 stability": builds (4 CP, one EC cap) or tsrr
      // (roll ≤ turn); A093 gates the stability grant (3+), rolled once.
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
      // 12.13.1: "+1 stability" then the offer round. The 3 CP are not banked: only
      // when nobody offers does OT "use their home card for 3 CP of actions".
      changeStability(G, "OT", 1, ctx);
      // A taken industry slot (A027 parks a card there) cannot take a chit; skip
      // the offer round and spend the home card for its printed 3 CP.
      if (G.powers.OT.industryCard !== null) {
        G.cpRemaining += 3;
        log(G, "OT", "modernizationNoOffer", {cp: 3, reason: "industry-slot-full"});
        return true;
      }
      return openModernizationStep(G, ctx, resume, "OT", chainQueue(G, POWERS));
    }
    case "jihadWar": {
      // "Declare war against a power that controls an OT home space or RU using
      // this card's CP… Do not increase the WTT or decrease stability."
      grantWarDeclarationEntitlement(
        G,
        "OT",
        isCardId(G.resolvingCard) ? G.resolvingCard : JIHAD_HOME_CARD,
      );
      return true;
    }
    case "bismarckWar": {
      // "Gain 1 stability. Declare a war of unification using this card's CP." The
      // stability is the declared effect; the declaration is an errata 12.17 entitlement.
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
      // "Choose an independent minor power and roll; on 3+ it joins the GW on a
      // side of your choice. OR place a strict neutrality marker (cannot join)."
      const joinable = gwMinorJoinableSpaces(G);
      const markable = gwMinorMarkableSpaces(G);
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
      // `playGwCardMove` already checked GW #2's timing (not turn 0); here only
      // who can still join matters.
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
        majors.map((major) => {
          if (major === "IT") {
            const box = italyAllianceBox(G);
            return option(
              major,
              `Italy (in ${allianceBoxLabel("en", box)}; ${italyEntryOdds(box, "en")})`,
              undefined,
              false,
              `意大利（${allianceBoxLabel("zh_CN", box)}；${italyEntryOdds(box, "zh_CN")}）`,
            );
          }
          const box = usAllianceBox(G);
          return option(
            major,
            `United States (now ${allianceBoxLabel("en", box)})`,
            undefined,
            false,
            `美国（当前 ${allianceBoxLabel("zh_CN", box)}）`,
          );
        }),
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
      // "Choose a player not currently blockaded, nor blockaded last turn, then
      // roll." The pre-roll modifier is a second decision (`resolveCardChain`).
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
      // 12.7: CP buy influence, one marker per CP, and a player may move any
      // power's MPIT markers in any direction. The decision offers column + track
      // per marker and stays open until the printed amount is allocated.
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
      // Rule 8.6: a tied roll is the player's choice, so the action-phase event
      // suspends on the shared 20.9 `allianceTie` pending, not the default.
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
          if (id && !rejectIndiaMarker(G, actor, id, "influence")) G.spaces[id].influence = actor;
          break;
        }
        case "placeDiplomacy": {
          const id = target ?? legalSpaces(G, actor, effect.filter)[0];
          if (id && !rejectIndiaMarker(G, actor, id, "diplomacy")
            && diplomacyHolders(G.spaces[id]).length === 0) addDiplomacyMarker(G.spaces[id], actor);
          break;
        }
        case "removeInfluence": {
          const id = target;
          if (id && G.spaces[id].influence === actor) G.spaces[id].influence = null;
          break;
        }
        case "removeDiplomacy": {
          const id = target;
          if (id) removeDiplomacyMarker(G.spaces[id], actor);
          break;
        }
        case "minorAlliance": {
          const id = target;
          if (id && diplomacyHolders(G.spaces[id]).includes(actor) && !rejectIndiaMarker(G, actor, id, "ally")) {
            clearDiplomacyMarkers(G.spaces[id]);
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
          if (id && !rejectIndiaMarker(G, actor, id, "control", actor)) {
            setSpaceControl(G, id, actor, {clearInfluence: true, clearDiplomacy: true});
            log(G, actor, "controlMarkerPlaced", {space: id, control: actor});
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
            const control = G.spaces[id].rebellion?.minor ?? "Independent";
            if (!rejectIndiaMarker(G, actor, id, "control", control)) {
              setSpaceControl(G, id, control);
              log(G, actor, "controlMarkerPlaced", {space: id, control});
            }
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
        // War-duration flags live on `G.flags`; combat reads them there (A023/A024
        // write `warLandDrm`). `"others"` war cards target each power.
        if (scope === "others") {
          for (const power of flagRecipients(actor, scope)) G.powers[power].flags[effect.flag] = effect.value;
        } else {
          G.flags[effect.flag] = effect.value;
        }
      } else if (scope === "global") {
        // A85 Hungarian Obstinacy is a public Austria-wide restriction: every
        // reader reads the single `G.flags` slot, whichever power played it.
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
const awardHabsburgGermanBonus = (G: ImperialElegyState): void => {
  const germanAllies = HABSBURG_GERMAN_MINORS.filter((id) => G.spaces[id]?.ally === "AU");
  if (germanAllies.length >= 2) {
    G.powers.AU.cardMarkers += 1;
    log(G, "AU", "habsburgCardMarker", {minors: germanAllies.join(",")});
  }
};

const finishHabsburgDynasty = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): void => {
  gainMinorAlliance(G, "AU", space);
  awardHabsburgGermanBonus(G);
};

/**
 * H-AU-8 Kaiserreich: resolve the chosen half; citizenship may forgo the +1
 * stability for a +2 DRM (3+, +1 per existing citizen — 33.4.1).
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
    const decision = canGrantCitizenship(G, "AU", nationality, {sacrificeStability, forgoStability: true});
    if (!decision.allowed) {
      changeStability(G, "AU", 1, ctx);
      log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
      return;
    }
    // "Gain 1 stability… before rolling you may forgo the stability increase
    // for +2 DRM": forgoing leaves stability unchanged (net 0), not -1.
    if (!(sacrificeStability && decision.requiresStabilityLoss)) changeStability(G, "AU", 1, ctx);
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

/**
 * H-AU-8's pre-roll choice.  Skipped only when the +2 DRM could never turn a
 * failure into a success (difficulty − 2 > 6), never merely because the unmodified
 * difficulty exceeds 6.  Returns true when the prompt was opened.
 */
const openKaiserreichSacrificeChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  nationality: string,
  resume: Effect[],
  special: string,
): boolean => {
  const citizenshipDecision = canGrantCitizenship(G, "AU", nationality, {
    sacrificeStability: true,
    forgoStability: true,
  });
  if (!citizenshipDecision.allowed || !citizenshipDecision.stabilitySacrificeAvailable || citizenshipDecision.impossible) {
    return false;
  }
  openDecision(G, ctx, decision(
    "eventChoice",
    "AU",
    "Kaiserreich: forgo the stability increase for a +2 DRM?",
    [
      option("keep", "Keep the stability increase", undefined, false, "保留稳定 +1"),
      option("sacrifice", "Forgo it for a +2 DRM", undefined, false, "放弃稳定 +1 换取 +2 DRM"),
    ],
    {resume, special, stage: "sacrifice", mode: "citizenship", nationality, required: true},
    undefined,
    "帝国：是否放弃稳定 +1 换取 +2 DRM？",
  ));
  return true;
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
  if (special === "nationalismChoice") {
    const actor = pending.power;
    const eligible = (context.eligible as Power[] | undefined) ?? [];
    if (optionId === "self") {
      closeDecision(G, ctx);
      changeStability(G, actor, 1, ctx);
      log(G, actor, "stabilityOrCardGain", {amount: 1});
      resumeEffects(G, ctx, pending, data);
      return;
    }
    if (optionId !== "opponent") return;
    const targets = eligible.filter((power) => power !== actor && !G.powers[power].eliminated &&
      Object.values(SPACES).some((space) => G.spaces[space.id]?.control === power &&
        minorityNationalitiesFor(G, space.id, power).length > 0));
    if (targets.length === 0) return;
    closeDecision(G, ctx);
    openDecision(G, ctx, decision(
      "eventTargetPower", actor, "Choose a player controlling a minority-nationality space", powerOptions(targets),
      {resume: context.resume, special: "stabilityOrCard", stage: "target", owner: actor, choiceMode: true, eligible: targets, required: true},
    ));
    return;
  }
  if (special === "stabilityOrCard" && context.choiceMode === true) {
    const actor = pending.power;
    if (optionId === "self") {
      closeDecision(G, ctx);
      changeStability(G, actor, 1, ctx);
      log(G, actor, "stabilityOrCardGain", {amount: 1});
      resumeEffects(G, ctx, pending, data);
      return;
    }
    if (optionId !== "opponent") return;
    closeDecision(G, ctx);
    const targets = ((context.eligible as Power[] | undefined) ?? []).filter((p) => p !== actor && !G.powers[p].eliminated);
    if (targets.length === 0) return;
    openDecision(G, ctx, decision(
      "eventTargetPower", actor, "Choose a player controlling a minority-nationality space", powerOptions(targets),
      {resume: context.resume, special: "stabilityOrCard", stage: "target", owner: actor, choiceMode: true, eligible: targets, required: true},
    ));
    return;
  }
  if (special === "nationalismChoice" && context.stage === "chosen") {
    const victim = context.target as Power;
    if (victim && (optionId === "stability" || optionId === "discard")) {
      closeDecision(G, ctx);
      const res = randomDiscardCandidates(G, victim);
      if (optionId === "discard" && res.length > 0) {
        discardRandomHandCardTriggering(G, victim, "eventDiscard", ctx);
        log(G, victim, "stabilityOrCard", {choice: "discard"});
      } else {
        changeStability(G, victim, -1, ctx);
        log(G, victim, "stabilityOrCard", {choice: "stability"});
      }
      resumeEffects(G, ctx, pending, data);
      return;
    }
    return;
  }
  if (special === "cityOfLightHome" && context.stage === "drm") {
    // H-FR-5: the pre-roll purchase. `xN` spends N CP for -N DRM; `x0` rolls
    // plainly. CP are charged through the normal spend path, not the raw counter.
    const amount = optionId === "x0" ? 0 : Math.max(0, Number(optionId.slice(1)) || 0);
    // The DRM is only bought when the CP are actually paid; a short wallet rolls
    // plainly rather than granting the discount for free.
    const paid = amount > 0 && spendCpFor(G, actor, amount) ? amount : 0;
    rollCityOfLight(G, ctx, paid);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "grantRightsOrCitizenship" && (context.stage === "mode" || context.stage === "nationality")) {
    const automaticCitizenship = true;
    if (context.stage === "nationality") {
      const mode: AuGrantMode = context.mode === "citizenship" ? "citizenship" : "rights";
      applyAuGrant(G, ctx, mode, optionId, automaticCitizenship);
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    const mode: AuGrantMode = optionId === "citizenship" ? "citizenship" : "rights";
    const candidates = auGrantCandidates(G, mode, automaticCitizenship);
    if (candidates.length === 0) {
      log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
    } else if (candidates.length === 1) {
      applyAuGrant(G, ctx, mode, candidates[0], automaticCitizenship);
    } else {
      openAuNationalityChoice(G, ctx, special, mode, candidates, resume);
      return;
    }
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
  }
  if (special === "multiculturalEmpire" && (context.stage === "mode" || context.stage === "nationality")) {
    if (context.stage === "mode") {
      if (optionId !== "rights" && optionId !== "citizenship") {
        closeDecision(G, ctx);
        changeStability(G, "AU", -1, ctx);
        log(G, "AU", "multiculturalEmpire", {choice: "stability"});
        resumeEffects(G, ctx, pending, data);
        return;
      }
      const mode: AuGrantMode = optionId;
      const candidates = auGrantCandidates(G, mode, false);
      if (candidates.length === 0) {
        closeDecision(G, ctx);
        log(G, "AU", "noLegalTarget", {card: G.resolvingCard});
        resumeEffects(G, ctx, pending, data);
        return;
      }
      if (candidates.length === 1) {
        closeDecision(G, ctx);
        applyAuGrant(G, ctx, mode, candidates[0], false);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      openAuNationalityChoice(G, ctx, special, mode, candidates, resume);
      return;
    }
    const mode: AuGrantMode = optionId === "citizenship" ? "citizenship" : "rights";
    closeDecision(G, ctx);
    applyAuGrant(G, ctx, mode, optionId, false);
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
    const firstSpace = context.firstSpace as SpaceId | undefined;
    // 21.1 / printed text: two different spaces. Validate before placing so a
    // rejected repeat of `firstSpace` cannot drop a second rebel into it.
    const legal = powderKegRebelTargets(G, context.stage === "keg2" ? firstSpace : undefined).includes(space);
    if (!legal) {
      log(G, actor, "noLegalTarget", {card: G.resolvingCard});
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
    // Errata 53: place a 0 War of Independence marker in each chosen space.
    // The WoI marker belongs to the space's own minor nationality ("Balkans" is
    // a flashpoint, not a minor power: 20.8 independence needs a real minor).
    const existing = G.spaces[space].rebellion;
    const minor = existing && existing.minor !== "Balkans" ? existing.minor : powderKegMinorFor(G, space);
    G.spaces[space].rebellion = existing
      ? {...existing, minor, step: 0}
      : {minor, step: 0, rebels: []};
    const rebel = placeNonPlayerCounter(G, `REBEL:${minor}`, "rebelArmy", space, 2);
    if (rebel) G.spaces[space].rebellion!.rebels.push(rebel.id);
    if (context.stage === "keg1") {
      const secondCandidates = powderKegRebelTargets(G, space);
      if (secondCandidates.length === 0) {
        log(G, actor, "noLegalTarget", {card: G.resolvingCard});
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      openDecision(G, ctx, decision(
        "eventTargetSpace",
        actor,
        "Powder Keg: choose an Ottoman-controlled Balkan space for the second rebel army",
        spaceOptions(G, secondCandidates),
        {resume: context.resume, special, stage: "keg2", firstSpace: space, required: true},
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
    if (optionId === "discard" && discardRandomHandCardTriggering(G, controller, "nationalistUprising", ctx) !== null) {
      // discarded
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
    else awardHabsburgGermanBonus(G);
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
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      // "Before rolling, you may forgo the stability increase to apply a +2
      // DRM to the citizenship roll."  Difficulty 7 or 8 can still be met on a
      // 5+ or 6 once the +2 DRM is bought, so only skip when even that cannot pass.
      if (openKaiserreichSacrificeChoice(G, ctx, optionId, context.resume as Effect[], special)) return;
      resolveKaiserreich(G, ctx, mode, optionId, context.resume as Effect[], special);
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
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
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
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
  if (special === "sunNeverSets" && context.stage === "fleet" &&
      (optionId === "squadron" || optionId === "dreadnought")) {
    const kind = optionId as SunNeverSetsFleet;
    if (sunNeverSetsFleetKinds(G, actor).includes(kind)) placeSunNeverSetsFleet(G, actor, kind);
    applySunNeverSetsNavalGrant(G);
    applySunNeverSetsIndia(G);
    closeDecision(G, ctx);
    resumeEffects(G, ctx, pending, data);
    return;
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
        // "it cannot be played this impulse": stamp the retrieved card until the
        // impulse hands over (`clearActionImpulseSpend` clears the list).
        const locked = String(G.powers[actor].flags.cannotPlayThisImpulse ?? "")
          .split(",").filter(Boolean);
        if (!locked.includes(optionId)) locked.push(optionId);
        G.powers[actor].flags.cannotPlayThisImpulse = locked.join(",");
      }
      closeDecision(G, ctx);
      resumeEffects(G, ctx, pending, data);
      return;
    }
  }
  if (special === "divideAndConquer") {
    // A25 resolves entirely from option ids (`pacify:<space>`, `rebel:<space>`,
    // `egypt`, then EF), so no space is silently picked.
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
          if (G.spaces[id]) G.spaces[id].ally = null;
        }
        recomputeTracks(G);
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
      const pacifier = markerHolderPower(G, space);
      if (pacifier !== null) G.powers[pacifier].cardMarkers -= 1;
      log(G, actor, "quagmire", {space, pacifier});
    } else if (special === "looseGrip") {
      if (!rejectIndiaMarker(G, actor, space, "control", actor)) {
        setSpaceControl(G, space, actor);
        log(G, actor, "looseGrip", {space});
      }
    } else if (special === "berlinConference") {
      if (!rejectIndiaMarker(G, actor, space, "influence")) G.spaces[space].influence = actor;
    } else if (special === "impregnable") {
      const ownedForts = Object.values(G.spaces).filter((s) => s.fort?.power === actor).length;
      if (!G.spaces[space].fort && ownedForts < 3) {
        G.spaces[space].fort = {power: actor, level: 3};
        log(G, actor, "fortBuilt", {space, level: 3});
      }
    } else if (special === "folieDeGrandeur") {
      // 12.11 places a 0-value marker (2 on a naval base); the card names no
      // bonus value, so the placed marker is the printed default.
      applyPacification(G, space, SPACES[space]?.type === "navalBase" ? 2 : 0);
    } else if (special === "habsburgDynasty") {
      // "Remove an opposing player's diplomacy marker… and gain an alliance.
      // Special: a German minor may also lose an opposing ally marker."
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
      // an alliance with that power."  The marker removal happens even if the
      // 4.2.1 cap refuses the new alliance.
      clearDiplomacyMarkers(G.spaces[space]);
      gainMinorAlliance(G, "RU", space);
    } else if (special === "russoTurkishWarsAlliance") {
      gainMinorAlliance(G, actor, space);
    } else if (special === "greatGame") {
      if (!rejectIndiaMarker(G, actor, space, "influence")) {
        if (G.spaces[space].influence !== actor) G.spaces[space].influence = actor;
        G.spaces[space].pacification = G.spaces[space].pacification ?? 0;
        placeUnit(G, actor, "expeditionary", space, 1);
        // "Then immediately make a pacification roll in the chosen space."
        attemptPacification(G, ctx, actor, space, 0);
      }
    } else if (special === "dreadnought") {
      // "Gain a dreadnought and place it in a friendly port space in Europe."
      if (hasCounterFor(G, actor, "dreadnought")) {
        placeUnit(G, actor, "dreadnought", space, 2);
        // "Special: if this is the first card you play this turn, gain an
        // additional dreadnought." `playCard` stamps the power's flag first.
        if (G.powers[actor].flags.firstCardThisTurn === true && hasCounterFor(G, actor, "dreadnought")) {
          placeUnit(G, actor, "dreadnought", space, 2);
          log(G, actor, "dreadnoughtBonus", {space});
        }
      }
      G.persistent.dreadnoughts = true;
    } else if (special === "frenchIntervention") {
      if (!rejectIndiaMarker(G, "FR", space, "influence")) {
        G.spaces[space].influence = "FR";
        // "France places an influence marker and an EF (or moves an EF) to an
        // eligible uncontrolled space, then immediately pacifies it."
        const canPlace = hasCounterFor(G, "FR", "expeditionary");
        const moving = Object.values(G.units).filter(
          (u) => u.kind === "expeditionary" && u.owner === "FR" && u.space !== null && u.space !== space,
        );
        const options: PendingOption[] = [];
        if (canPlace) options.push(option("place", "Place a new EF", undefined, false, "放置新的远征军"));
        for (const unit of moving) {
          options.push(option(`move:${unit.id}`, `Move the EF in ${spaceLabel(unit.space!, "en")}`, undefined, false, `移动${spaceLabel(unit.space!, "zh_CN")}的远征军`));
        }
        if (options.length > 1) {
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
        else if (moving.length === 1) moveFrenchInterventionEf(G, moving[0].id, space);
        attemptPacification(G, ctx, "FR", space, 0);
      }
    } else if (special === "papalInfluence") {
      allyItalianMinor(G, actor, space);
      if (papalInfluenceCardBonus(G, actor)) G.powers[actor].cardMarkers += 1;
    } else if (special === "chineseIntervention") {
      // The card only requires a player- or Japanese-controlled space, so a
      // space already holding rebels (A94 Boxers, a WoI marker) stays legal.
      // Merge the Qing army into that record instead of replacing it: the old
      // record's units would otherwise survive on the board unlisted, and
      // 20.12's deadline would sweep them away with the Qing army.
      const state = G.spaces[space];
      const rebel = placeNonPlayerCounter(G, "REBEL:Qing", "rebelArmy", space, 1);
      // A skipped placement leaves neither an empty record nor a deadline to
      // enforce, so an exhausted pool cannot strand a marker-only rebellion.
      if (rebel) {
        const record = state.rebellion ??
          (state.rebellion = {minor: "Qing", step: 0, rebels: [], noWoi: true});
        record.rebels.push(rebel.id);
        G.flags[`qingIntervention_${space}`] = G.turn;
      }
    } else if (special === "declineOfQing") {
      if (!rejectIndiaMarker(G, actor, space, "control", actor)) {
        setSpaceControl(G, space, actor);
        recomputeTracks(G);
        log(G, actor, "controlMarkerPlaced", {space, control: actor});
      }
    } else if (special === "nationalistUprising") {
      const controller = G.spaces[space].control;
      const minorities = minorityNationalitiesFor(G, space, controller);
      const nationality = minorities[0] ?? SPACES[space]?.nationalities?.[0] ?? "Rebels";
      const minor = liberatedPowerFor(space, nationality);
      const state = G.spaces[space];
      const rebel = placeNonPlayerCounter(G, `REBEL:${minor}`, "rebelArmy", space, 2);
      if (rebel) {
        // Merge into an existing rebellion record so its other rebel armies
        // are not orphaned off the record (and recompute tracks even on
        // an already-rebel space).
        if (state.rebellion) state.rebellion.rebels.push(rebel.id);
        else state.rebellion = {minor, step: 0, rebels: [rebel.id]};
        recomputeTracks(G);
      }
      // "The controlling player must either decrease stability by 1 or discard a
      // random card." With no discardable card the stability loss is forced.
      if (isPower(controller)) {
        if (randomDiscardCandidates(G, controller).length > 0) {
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
        changeStability(G, controller, -1, ctx);
        log(G, controller, "stabilityOrCard", {choice: "stability"});
      }
    } else if (special === "mahdistWar") {
      placeNonPlayerCounter(G, "REBEL:Mahdi", "rebelArmy", space, 1);
      // "Place the reduced Mahdist army and a pacification marker (if one exists,
      // reduce its value by 1 to a minimum of 0)."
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
      if (formerAlly !== null && diplomacyHolders(G.spaces[space]).length === 0) G.spaces[space].diplomacy = formerAlly;
      log(G, actor, "minorAllianceRemoved", {space});
    } else if (special === "secretTreaty") {
      // "Remove that player's ally marker and replace it with your own."
      const minor = G.spaces[space].control;
      const switched = gainMinorAlliance(G, actor, space);
      // 14.0 / playbook #64: a minor ally that already answered the alliance-step
      // call switches sides with its marker rather than fighting its new ally.
      const war = G.war;
      if (switched && war && typeof minor === "string" && !isPower(minor)) {
        const oldSide = limitedWarSide(war, minor);
        const newSide = limitedWarSide(war, actor);
        if (newSide !== null && oldSide !== null && oldSide !== newSide) {
          if (oldSide === "attacker") war.attackerMinors = war.attackerMinors.filter((m) => m !== minor);
          else war.defenderMinors = war.defenderMinors.filter((m) => m !== minor);
          const list = newSide === "attacker" ? war.attackerMinors : war.defenderMinors;
          if (!list.includes(minor)) list.push(minor);
        }
      }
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
      // The elite colonial EF arrives alone, so it carries 5.1.3's placement
      // exemption (SETUP_PLACEMENT_FLAG) until the game has moved on.
      if (hasEliteColonialEfCounter(G, actor) && eliteColonialEfDestinationAllowed(G, space, actor)) {
        placeEliteColonialEf(G, actor, space);
      }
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
      const owner = (context.owner as Power | undefined) ?? actor;
      if (!G.powers[target] || target === owner) {
        closeDecision(G, ctx);
        resumeEffects(G, ctx, pending, data);
        return;
      }
      closeDecision(G, ctx);
      if (context.choiceMode === true) {
        // A56 prints the same parenthetical: "(they must decrease their stability
        // if they cannot discard a card)" — no empty-choice prompt on an empty hand.
        if (randomDiscardCandidates(G, target).length === 0) {
          changeStability(G, target, -1, ctx);
          log(G, target, "stabilityOrCard", {choice: "stability", forced: true});
          resumeEffects(G, ctx, pending, data);
          return;
        }
        openDecision(G, ctx, decision(
          "eventChoice", target, "Decrease stability by 1 or discard a random card", [
            option("stability", "Decrease stability by 1", undefined, false, "稳定度 -1"),
            option("discard", "Discard a random card", undefined, false, "随机弃 1 张牌"),
          ],
          {resume: context.resume, special: "nationalismChoice", stage: "chosen", owner: actor, choiceMode: true, target},
        ));
        return;
      }
      openStabilityOrCardChoice(G, ctx, target, {
        ...context, target, stage: "choice", owner, rollBackfire: context.rollBackfire === true,
      });
      return;
    } else if (special === "foreignInvestment") {
      // The chosen power receives the card as its industrialization card and
      // automatically industrializes in the end phase.
      const card = G.resolvingCard;
      if (card) {
        const previous = G.powers[target].industryCard;
        if (previous !== null && previous !== card) {
          // 12.13 has one slot; replacing it must not destroy the parked card.
          if (cardById(previous).kind === "home") {
            G.discard = G.discard.filter((id) => id !== previous);
            if (!G.powers[target].homeCards.includes(previous)) G.powers[target].homeCards.push(previous);
          } else if (!G.discard.includes(previous)) {
            G.discard.push(previous);
          }
        }
        G.powers[target].industryCard = card;
        G.powers[target].autoIndustry = true;
        // The event play already pushed the card into the discard; a card lives in
        // one zone, so pull it out of every pile and hand.
        for (const pile of [G.discard, G.removed, G.deck] as CardId[][]) {
          for (let index = pile.indexOf(card); index >= 0; index = pile.indexOf(card)) pile.splice(index, 1);
        }
        for (const power of POWERS) {
          G.powers[power].hand = G.powers[power].hand.filter((id) => id !== card);
          G.powers[power].cpChain = G.powers[power].cpChain.filter((id) => id !== card);
        }
        // A027 is the printed exception to 9.x: a card taken out of `removed` (or
        // the discard) comes back as the recipient's industrialization card, so the
        // action names it — C02 reads the entry's `args.card`.
        log(G, target, "industrializeCard", {card});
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
    } else if (special === "theUnitedStates") {
      if (optionId === "trade") {
        drawCards(G, ctx, actor, 1);
        G.powers[actor].cardMarkers += 1;
      } else if (optionId.startsWith("marker:")) {
        const target = optionId.slice("marker:".length) as SpaceId;
        if (G.spaces[target]) {
          setSpaceControl(G, target, "United States", {clearInfluence: true, clearDiplomacy: true});
          log(G, actor, "controlMarkerPlaced", {space: target, control: "United States"});
          clearDiplomacyMarkers(G.spaces[target]);
          for (const id of [...G.spaces[target].units]) {
            const u = G.units[id];
            // The printed card displaces units belonging to other players, not
            // non-player minor powers' own armies.
            if (u && isPower(u.owner)) displaceUnitToFriendlyLoc(G, id);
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
    // 12.7: a player may move any power's MPIT markers in any direction. A019's
    // 4 points are allocated one marker per answer (same or another column/track).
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
      // 2.4 / 20.11 / A22: "if a player has more than 3 NG cards, they choose one
      // and return it to their NG deck." The player chooses, not the oldest.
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
  if (removesAfterEvent(G, cardId)) removeCard(G, cardId);
  else discardCard(G, actor, cardId, "cardPlayed");
};
