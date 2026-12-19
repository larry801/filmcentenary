/**
 * Imperial Elegy — pure planning helpers for the printed end-phase steps.
 *
 * `resolveEnd` in `moves.ts` walks rule 20.0's twelve steps via
 * `economy.ts#endPhaseOrder`; this module owns the *pure* decision logic, so the
 * printed cadence is testable without mutating state: 20.1 Militarism
 * (`militarismOptions`), 20.3 Non-Player Power Build Step (`nonPlayerBuildPlan` /
 * `italianRebuildPlan`), 20.4 Naval Units Go to Port (`navalReturnPlan`), 20.5 Set
 * manpower (`manpowerExcess`), 20.8 Wars of Independence (`woiProgressPlan`).
 * `moves.ts` applies the plans and owns the side effects.
 */

import {ImperialElegyState, NonPlayerBuildBox, Power, PowerOrMinor, SpaceId, Unit} from "../types";
import {MINOR_POWER_HOMES, START_BUILD_BOX} from "../constant/setup";
import {SPACES, connectionsOf, isNavalBox, portBoxes, spaceLabel} from "../constant/spaces";
import {
  ITALIAN_MINOR_POWERS,
  ITALIAN_STANDING_ARMIES,
  allied,
  crossesSuez,
  hostileOwner,
  isArmyKind,
  isPower,
  italianArmyDeploySpaces,
  italianArmyTarget,
  italianNavalDeploySpace,
  landStackingLimit,
  resolveWoiIndependenceMinor,
  landUnitsIn,
  movementEndProblem,
  navalHopPassable,
} from "./rules";
import {canRecruitIn, ottomanArmyTypeFor} from "./characteristics";
import {
  hasCounterFor,
  hasOttomanArmyCounterFor,
  hasUkArmyCounterFor,
  nonPlayerCounterPool,
  nonPlayerCounterRemaining,
  nonPlayerHasCounterFor,
} from "./counters";
import {ottomanArmyVariantOf} from "./ottomanArmy";
import {isIndianArmySpace, ukArmyFlavorOf} from "./ukArmy";
import {reserveRemaining} from "./economy";
import {isItalyUnified} from "./italyEntry";
import {
  POLAND,
  POLISH_STANDING_COUNTERS,
  isPolandIndependent,
  polishArmyCap,
  polishArmyTotal,
  polishStandingArmies,
} from "./poland";

/** Rule 5.5.4: a port holds a maximum of four naval units. */
export const PORT_NAVAL_CAPACITY = 4;

// 20.1 — Militarism

/** The four printed Militarism benefits (rule 20.1). */
export type MilitarismBenefit = "army" | "reserve" | "fort" | "skip";

/** One legal 20.1 choice; the id doubles as the pending-decision option id. */
export interface MilitarismOption {
  id: string;
  benefit: MilitarismBenefit;
  /** The space for a standing army step or a protected fort. */
  space: SpaceId | null;
  label: string;
  /** Chinese display label for the pending-decision option. */
  labelZh: string;
}

/**
 * Rule 20.1: one army step (reserve or standing, at 12.2's rules) or fort
 * protection; level 3 forts cannot be protected.
 *
 * Standing options pass through `canRecruitIn` (home key, ownership, manpower/
 * colonial/Arab pools, Professional Army, Local Autonomy) plus stacking and counter
 * checks; a reserve step needs holding-box room and a counter. The fort benefit is
 * the power's own fort (24.1), levels 1-2, and skip exists only when nothing else is
 * legal — a player who can take a step must.
 */
export const militarismOptions = (G: ImperialElegyState, power: Power): MilitarismOption[] => {
  const options: MilitarismOption[] = [];
  if (G.powers[power].eliminated) return options;
  const spaces = Object.keys(SPACES).filter((space) => !isNavalBox(space)).sort();

  // Standing army step: one space per legal home key.
  for (const space of spaces) {
    if (G.spaces[space]?.control !== power) continue;
    const ottoman = power === "OT" ? ottomanArmyTypeFor(space) : undefined;
    const indian = power === "UK" ? isIndianArmySpace(space) : undefined;
    if (!canRecruitIn(G, power, space, "army", {ottoman, indian}).allowed) continue;
    // A UK standing step is British or Indian by the space it happens in; the
    // refit candidate and the counter pool must use that same family.
    const ukFlavor = power === "UK" ? (indian === true ? "indian" : "british") : null;
    const ottomanFlavor = power === "OT" ? ottoman ?? "turkish" : null;
    const ownArmies = landUnitsIn(G, space).filter(
      (unit) =>
        unit.owner === power &&
        unit.kind === "army" &&
        (ukFlavor === null || ukArmyFlavorOf(unit) === ukFlavor) &&
        (ottomanFlavor === null || ottomanArmyVariantOf(unit) === ottomanFlavor),
    );
    const upgrade = ownArmies.some((unit) => unit.steps < 2);
    if (!upgrade) {
      const stacked = landUnitsIn(G, space).filter((unit) => isArmyKind(unit.kind)).length;
      if (stacked >= landStackingLimit(space)) continue;
      const hasCounter = power === "UK"
        ? hasUkArmyCounterFor(G, ukFlavor as "british" | "indian")
        : power === "OT"
          ? hasOttomanArmyCounterFor(G, ottomanFlavor as "turkish" | "arab")
          : hasCounterFor(G, power, "army");
      if (!hasCounter) continue;
    }
    options.push({
      id: `army:${space}`,
      benefit: "army",
      space,
      label: `Standing army step in ${spaceLabel(space, "en")}`,
      labelZh: `驻军整补：${spaceLabel(space, "zh_CN")}`,
    });
  }

  if (reserveRemaining(G, power) > 0 && hasCounterFor(G, power, "reserveArmy")) {
    options.push({
      id: "reserve",
      benefit: "reserve",
      space: null,
      label: "Reserve army step",
      labelZh: "预备军整补",
    });
  }

  // Fort protection: levels 1-2 degrade in 20.2; a level 3 fort cannot be protected.
  for (const space of spaces) {
    const fort = G.spaces[space]?.fort;
    if (!fort || fort.power !== power || fort.indian === true || fort.level > 2) continue;
    options.push({
      id: `fort:${space}`,
      benefit: "fort",
      space,
      label: `Protect the level ${fort.level} fort in ${spaceLabel(space, "en")}`,
      labelZh: `保护${spaceLabel(space, "zh_CN")}的 ${fort.level} 级要塞`,
    });
  }

  if (options.length === 0) {
    // Rule 20.1 has no optional "skip": it is only a deterministic fallback for a player with no legal benefit at all.
    options.push({
      id: "skip",
      benefit: "skip",
      space: null,
      label: "No legal Militarism benefit",
      labelZh: "没有合法的军事主义收益",
    });
  }
  return options;
};

/** The deterministic one-shot default for 20.1: keep the pre-decision reserve growth. */
export const defaultMilitarismOption = (options: readonly MilitarismOption[]): MilitarismOption =>
  options.find((option) => option.benefit === "reserve") ??
  options.find((option) => option.benefit === "skip") ?? {
    id: "skip",
    benefit: "skip",
    space: null,
    label: "No legal Militarism benefit",
    labelZh: "没有合法的军事主义收益",
  };

// 20.5 — Set manpower (armies over the new limit)

/** One manpower track that is over its limit after 20.5 (UK/OT keep two tracks). */
export interface ManpowerExcessTrack {
  key: "primary" | "indian" | "arab";
  /** The final manpower value from `recomputeTracks` (the 20.5 limit). */
  limit: number;
  /** Standing armies on the map on this track. */
  count: number;
  /** The owner's elimination candidates, ordered by space then unit id. */
  candidates: string[];
}

const standingArmiesOnMap = (
  G: ImperialElegyState,
  power: Power,
  filter: (unit: Unit) => boolean = () => true,
): Unit[] =>
  Object.values(G.units)
    .filter(
      (unit) =>
        unit.owner === power &&
        unit.kind === "army" &&
        unit.space !== null &&
        unit.space !== undefined &&
        filter(unit),
    )
    .sort(
      (a, b) =>
        String(a.space ?? "").localeCompare(String(b.space ?? "")) || a.id.localeCompare(b.id),
    );

/**
 * Rule 20.5: manpower is set from the keys controlled [7.2] and armies over the new
 * limit are eliminated.
 *
 * Only standing armies on the map count (reserves sit in the holding box). UK
 * British/colonial and OT Turkish/Arab armies use separate printed tracks, each
 * checked against its own `recomputeTracks` value (33.2.1 puts Indian and
 * Commonwealth armies on the colonial track); every over-limit track is trimmed
 * separately and the owner only picks which army goes.
 */
export const manpowerExcess = (G: ImperialElegyState, power: Power): ManpowerExcessTrack[] => {
  const p = G.powers[power];
  const tracks: {key: ManpowerExcessTrack["key"]; limit: number; units: Unit[]}[] = [];
  if (power === "UK") {
    // 33.2.1: British and colonial manpower are separate markers; Indian and
    // Commonwealth armies draw on the colonial track, not the primary count.
    const colonial = (u: Unit): boolean => u.flags?.indian === true || u.flags?.cw === true;
    tracks.push({key: "primary", limit: p.manpower, units: standingArmiesOnMap(G, power, (u) => !colonial(u))});
    tracks.push({key: "indian", limit: p.secondaryManpower ?? 0, units: standingArmiesOnMap(G, power, colonial)});
  } else if (power === "OT") {
    tracks.push({key: "primary", limit: p.manpower, units: standingArmiesOnMap(G, power, (u) => u.flags?.arab !== true)});
    tracks.push({key: "arab", limit: p.secondaryManpower ?? 0, units: standingArmiesOnMap(G, power, (u) => u.flags?.arab === true)});
  } else {
    tracks.push({key: "primary", limit: p.manpower, units: standingArmiesOnMap(G, power)});
  }
  return tracks
    .filter((track) => track.units.length > track.limit)
    .map((track) => ({
      key: track.key,
      limit: track.limit,
      count: track.units.length,
      candidates: track.units.map((unit) => unit.id),
    }));
};


// 20.3 — Non-Player Power Build Step

/** The campaign's printed build box (playbook p. 3: Tuscany, Serbia, Bosnia, Bulgaria, Romania). */
export const initialNonPlayerBuildBox = (): NonPlayerBuildBox => ({
  minors: [...START_BUILD_BOX],
  italy: {italianArmy: 0, squadron: 0, dreadnought: 0},
});

/** The live build box, falling back to the printed campaign box for older saves. */
export const buildBoxOf = (G: ImperialElegyState): NonPlayerBuildBox =>
  G.nonPlayerBuildBox ?? initialNonPlayerBuildBox();

/** One minor-power build the 20.3 step should apply, in printed order. */
export interface NonPlayerBuildEntry {
  minor: string;
  /** The minor's home space (null when the data has no home for it). */
  home: SpaceId | null;
  /**
   * "promote" flips a reduced army to full; "placeReduced" puts a 1-step army on
   * the map; "placeReserve" puts a 1-step Polish reserve counter in the holding box
   * (22.5(1): the 4th/5th armies stay in the box during peacetime).
   */
  action: "promote" | "placeReduced" | "placeReserve";
  /** The army to flip for "promote". */
  unitId: string | null;
  /** The space the new army is placed in for "placeReduced" (null for "placeReserve"). */
  space: SpaceId | null;
}

/** Rule 22.5: an independent Poland builds two army steps instead of one. */
const BUILD_STEPS: Record<string, number> = {Poland: 2};

/**
 * The space sharing a minor's name (20.3). `MINOR_POWER_HOMES` maps the printed
 * roster; Poland gains independence during play and has no entry, so fall back to
 * the space id / `minorHome` marker.
 */
const homeForMinor = (G: ImperialElegyState, minor: string): SpaceId | null => {
  if (minor === POLAND && G.spaces.poland?.control === POLAND) return "poland";
  const liberated = Object.entries(G.spaces).find(([, state]) => state.control === minor && state.independentHome?.power === minor)?.[0];
  const mapped = MINOR_POWER_HOMES[minor];
  if (mapped !== undefined) return G.spaces[mapped]?.control === minor ? mapped : liberated ?? mapped;
  if (liberated !== undefined) return liberated;
  if (minor === POLAND) return Object.values(SPACES).find((space) =>
    space.nationalities?.includes("Poles") && G.spaces[space.id]?.control === POLAND)?.id ?? null;
  const direct = Object.values(SPACES).find((space) => space.minorHome === minor || space.id === minor.toLowerCase());
  return direct?.id ?? null;
};

/**
 * Rule 20.3: each independent minor in the build box gets one army step — flip a
 * reduced army to full, else place the reduced army from the box — and the step
 * cannot give a minor more than 1 army (exception: Poland, rule 22.5).
 *
 * Deterministic: promote before placing, and place on the space sharing the minor's
 * name. The larger 4.2 pools are for player actions, and `nonPlayerHasCounterFor`
 * guards the counter pool. Poland's allowance (spaces + 1) counts map **and** holding
 * box, so once three standing counters are out the next step adds a reserve counter.
 */
export const nonPlayerBuildPlan = (G: ImperialElegyState): NonPlayerBuildEntry[] => {
  const box = buildBoxOf(G);
  const plan: NonPlayerBuildEntry[] = [];
  for (const minor of box.minors) {
    // 22.2: "All Italian minor powers cease to exist." A unified Italy's spaces get
    // no minor-power build step; the 22.4 rebuild covers them.
    if (isItalyUnified(G) && ITALIAN_MINOR_POWERS.has(minor)) continue;
    if (G.eliminatedMinors?.includes(minor)) continue;
    const home = homeForMinor(G, minor);
    if (home === null || !G.spaces[home]) continue;
    if (minor === POLAND && !isPolandIndependent(G)) continue;
    if (G.spaces[home].control !== minor) continue;
    const isPoland = minor === POLAND;
    const armies = Object.values(G.units)
      .filter((unit) => unit.owner === minor && isArmyKind(unit.kind))
      .sort((a, b) => a.id.localeCompare(b.id));
    const maxArmies = isPoland ? polishArmyCap(G) : Math.min(1, nonPlayerCounterPool(minor)?.armies ?? 1);
    const steps = isPoland ? BUILD_STEPS[POLAND] : 1;
    const reduced = armies.filter((unit) => unit.steps < 2);
    let total = armies.length;
    // "army" is the printed Polish standing counter; a legacy generic "minorArmy" also uses one of the three standing counters.
    let standingOnMap = armies.filter(
      (unit) =>
        (unit.kind === "army" || unit.kind === "minorArmy") &&
        unit.space !== null &&
        unit.space !== undefined,
    ).length;
    let remainingSteps = steps;
    while (remainingSteps > 0) {
      const promotable = reduced.shift();
      if (promotable) {
        plan.push({minor, home, action: "promote", unitId: promotable.id, space: promotable.space ?? null});
      } else if (total < maxArmies) {
        if (!nonPlayerHasCounterFor(G, minor, "army")) break;
        if (isPoland && standingOnMap >= POLISH_STANDING_COUNTERS) {
          plan.push({minor, home, action: "placeReserve", unitId: null, space: null});
          total += 1;
        } else {
          plan.push({minor, home, action: "placeReduced", unitId: null, space: home});
          total += 1;
          standingOnMap += 1;
        }
      } else {
        break;
      }
      remainingSteps -= 1;
    }
  }
  return plan;
};

/** One Italian unit the 20.3 step rebuilds after destruction (22.4). */
export interface ItalianRebuildEntry {
  kind: "italianArmy" | "squadron" | "dreadnought";
  /** `null` is the Italian reserve armies holding box (22.3.1 reserve army). */
  space: SpaceId | null;
}

export interface ItalianRebuildPlan {
  /** Reduced, on-map Italian units flipped to full strength. */
  promote: string[];
  /** Destroyed Italian units placed back on the map with Italian redeployment. */
  rebuild: ItalianRebuildEntry[];
  /**
   * 22.4 "Place destroyed Italian units in the Minor Power Build Box space marked
   * Italy": units with no legal redeployment space stay there for the next end
   * phase rather than being placed illegally.
   */
  heldBack: {italianArmy: number; squadron: number; dreadnought: number};
}

/**
 * Rule 20.3: a unified Italy rebuilds all units at full strength and flips reduced
 * ones, then conducts an Italian redeployment [22.4].
 *
 * Null while Italy is not unified. Units destroyed into the build box return through
 * the same 22.4 order unification uses (Rome, then the frontier next to a player's
 * spaces, then any other Italian space; naval units to Naples or Piedmont) — the
 * deploy helpers are shared with `redeployItaly`, so the paths cannot drift.
 * Idempotent: only empty spaces are filled, the printed limits respected, and
 * unplaceable units reported in `heldBack`.
 */
export const italianRebuildPlan = (G: ImperialElegyState): ItalianRebuildPlan | null => {
  if (!isItalyUnified(G)) return null;
  const promote: string[] = [];
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== "IT") continue;
    const full = unit.elite === true ? 1 : 2;
    if (unit.steps < full) promote.push(unit.id);
  }
  const rebuild: ItalianRebuildEntry[] = [];
  const heldBack = {italianArmy: 0, squadron: 0, dreadnought: 0};
  const lost = buildBoxOf(G).italy;
  const armies = Object.values(G.units).filter((unit) => unit.owner === "IT" && unit.kind === "italianArmy");
  const standing = armies.filter((unit) => unit.space !== null && unit.space !== undefined).length;
  // 22.4 places one standing army in Rome and one per frontier space; a destroyed
  // reserve counter (the 22.3.1 grant) returns to the reserve holding box.
  const target = italianArmyTarget(G);
  const totalRoom = Math.max(
    0,
    Math.min(
      target - armies.length,
      // 4.2: the printed non-player "Armies" row (5) is the hard ceiling; the
      // per-kind target above is the tighter Italian standing/reserve split.
      nonPlayerCounterRemaining(G, "IT", "army") ?? 0,
    ),
  );
  const cap = Math.min(totalRoom, ITALIAN_STANDING_ARMIES - standing, lost.italianArmy);
  const planned: SpaceId[] = [];
  let placedArmies = 0;
  for (const space of italianArmyDeploySpaces(G)) {
    if (placedArmies >= cap) break;
    if (planned.includes(space)) continue;
    if (armies.some((unit) => unit.space === space)) continue;
    rebuild.push({kind: "italianArmy", space});
    planned.push(space);
    placedArmies += 1;
  }
  // Only a granted reserve counter may return to the reserve box; an unplaceable
  // standing army stays in the Italy build box for the next end phase.
  const reserveRoom = Math.max(
    0,
    Math.min(
      totalRoom - placedArmies,
      lost.italianArmy - placedArmies,
      target - ITALIAN_STANDING_ARMIES,
    ),
  );
  for (let i = 0; i < reserveRoom; i += 1) rebuild.push({kind: "italianArmy", space: null});
  heldBack.italianArmy = Math.max(0, lost.italianArmy - placedArmies - reserveRoom);
  const navalSpace = italianNavalDeploySpace(G);
  if (navalSpace !== null) {
    // 4.2: a destroyed counter returns to the pool, so the row remaining is the
    // number that may be rebuilt (3 squadrons / 1 dreadnought for Italy).
    const squadronRoom = Math.min(lost.squadron, nonPlayerCounterRemaining(G, "IT", "squadron") ?? 0);
    const dreadnoughtRoom = Math.min(lost.dreadnought, nonPlayerCounterRemaining(G, "IT", "dreadnought") ?? 0);
    for (let i = 0; i < squadronRoom; i += 1) rebuild.push({kind: "squadron", space: navalSpace});
    for (let i = 0; i < dreadnoughtRoom; i += 1) rebuild.push({kind: "dreadnought", space: navalSpace});
    heldBack.squadron = lost.squadron - squadronRoom;
    heldBack.dreadnought = lost.dreadnought - dreadnoughtRoom;
  } else {
    heldBack.squadron = lost.squadron;
    heldBack.dreadnought = lost.dreadnought;
  }
  return {promote, rebuild, heldBack};
};

// 20.4 — Naval Units Go to Port

export type NavalReturnReason =
  | "adjacentPort"
  | "nearestPort"
  | "portFull"
  | "portOccupied"
  | "noFriendlyPort"
  | "eliminated";

/** One unit's 20.4 resolution. */
export interface NavalReturnEntry {
  unitId: string;
  owner: PowerOrMinor;
  from: SpaceId;
  /** Destination port, or null when the unit stays at sea. */
  to: SpaceId | null;
  /** True when no friendly port exists and the unit is destroyed. */
  eliminate: boolean;
  reason: NavalReturnReason;
  /** Distance in naval-box hops to the port's box (0 = adjacent). */
  hops: number | null;
  /** Every equally-near legal port; the live owner chooses among them. */
  destinations?: SpaceId[];
  /** An army and its attached corps return together. */
  unitIds?: string[];
}

/** Friendly for 20.4: own control, an ally's port, or an uncontrolled port with the power's influence. */
const friendlyPortFor = (G: ImperialElegyState, owner: PowerOrMinor, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (state.control === owner) return true;
  if (isPower(owner)) {
    if (isPower(state.control) && allied(G, owner, state.control)) return true;
    if (!isPower(state.control) && state.control !== null && state.ally === owner) return true;
    // Rule 20.4: "Players may move into uncontrolled spaces where they have influence."
    if (state.control === null && state.influence === owner) return true;
    return false;
  }
  return state.control === owner;
};

/**
 * Rule 20.4: a friendly-controlled port holding enemy units is not a legal
 * destination "until the enemy units are dealt with" — friendly being the power's
 * own units and an allied minor's; rebels and unaligned minors block it.
 */
const portHasEnemyUnits = (G: ImperialElegyState, owner: PowerOrMinor, port: SpaceId): boolean => {
  const state = G.spaces[port];
  if (!state) return false;
  const occupier = state.occupiedBy;
  if (occupier !== null && occupier !== undefined && occupier !== owner &&
      (!isPower(owner) || !isPower(occupier) || !allied(G, owner, occupier))) return true;
  for (const id of state.units) {
    const unit = G.units[id];
    if (!unit || unit.owner === owner) continue;
    if (!isPower(owner)) return true;
    if (isPower(unit.owner) || unit.owner === "US" || unit.owner === "IT") {
      // `hostileOwner` resolves the Great War sides for the US/Italian majors and limited wars for player powers.
      if (hostileOwner(G, owner, unit.owner)) return true;
      continue;
    }
    // An allied minor power's units are friendly; rebels and other minors block.
    if (state.ally === owner && state.control === unit.owner) continue;
    return true;
  }
  return false;
};

const portHasRoom = (G: ImperialElegyState, port: SpaceId, units: Unit[]): boolean => {
  if (SPACES[port].type === "navalBase" && units.some((unit) => !unit.naval &&
      !["expeditionary", "eliteColonialEf", "zouave"].includes(unit.kind))) return false;
  return movementEndProblem(G, port, units) === null;
};

/** Naval-box distance map from `start`, respecting the Suez Canal gate. */
const boxDistances = (G: ImperialElegyState, start: SpaceId, owner: PowerOrMinor): Map<SpaceId, number> => {
  const distance = new Map<SpaceId, number>();
  if (!isNavalBox(start)) return distance;
  distance.set(start, 0);
  const queue: SpaceId[] = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const conn of connectionsOf(current)) {
      if (conn.type !== "sea") continue;
      const next = conn.a === current ? conn.b : conn.a;
      if (!isNavalBox(next) || distance.has(next)) continue;
      if (crossesSuez(current, next) && G.persistent.suezCanal !== true) continue;
      if (isPower(owner) && !navalHopPassable(G, owner, current, next)) continue;
      distance.set(next, (distance.get(current) ?? 0) + 1);
      queue.push(next);
    }
  }
  return distance;
};

/**
 * Rule 20.4: every naval unit (and land unit at sea) returns to the nearest friendly
 * port, adjacent to the naval box when possible. A port holding four naval units
 * cannot take another (5.5.4), so a unit with no room stays at sea, and a power
 * controlling no port loses its naval units.
 *
 * All equally-near destinations are kept for the live owner choice; the one-shot
 * default tries ports in id order, adjacent boxes first, reserving earlier arrivals'
 * capacity.
 */
export const navalReturnPlan = (G: ImperialElegyState): NavalReturnEntry[] => {
  const plan: NavalReturnEntry[] = [];
  // Reserve capacity as each earlier unit is planned; otherwise five ships
  // all choose the same currently-empty port and overstack it on application.
  const projected: ImperialElegyState = {...G, spaces: Object.fromEntries(
    Object.entries(G.spaces).map(([id, state]) => [id, {...state, units: [...state.units]}]),
  )};
  const processed = new Set<string>();
  for (const box of Object.values(SPACES)) {
    if (box.type !== "navalBox") continue;
    const state = G.spaces[box.id];
    if (!state) continue;
    for (const unit of [...state.units].map((id) => G.units[id]).filter((u): u is Unit => u !== undefined)) {
      // Only units actually at sea: naval units and land units on transports.
      if (processed.has(unit.id) || unit.kind === "rebelArmy") continue;
      if (unit.attachedTo && G.units[unit.attachedTo]?.space === box.id) continue;
      const group = [unit, ...state.units.map((id) => G.units[id]).filter((other) => other && other.attachedTo === unit.id)];
      const unitIds = group.map((member) => member.id);
      for (const id of unitIds) processed.add(id);
      const owner = unit.owner;
      // Rule 20.4: a friendly port holding enemy units is not legal "until the enemy
      // units are dealt with", so it is skipped for the next nearest friendly port.
      const portCandidates = (space: SpaceId): SpaceId[] =>
        Object.values(SPACES)
          .filter((def) => def.ports?.includes(space))
          .map((def) => def.id)
          .filter((port) => group.every((member) => friendlyPortFor(G, member.owner, port) && !portHasEnemyUnits(G, member.owner, port)))
          .sort();
      let chosen: SpaceId | null = null;
      let chosenHops: number | null = null;
      const distances = boxDistances(G, box.id, owner);
      const destinations: SpaceId[] = [];
      const orderedBoxes = [...distances.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
      for (const [candidateBox, hops] of orderedBoxes) {
        if (chosenHops !== null && hops > chosenHops) break;
        const ports = portCandidates(candidateBox);
        const legal = ports.filter((port) => portHasRoom(projected, port, group));
        if (legal.length > 0) {
          destinations.push(...legal.filter((port) => !destinations.includes(port)));
          chosen ??= legal[0];
          chosenHops = hops;
        }
      }
      if (chosen !== null) {
        plan.push({
          unitId: unit.id,
          owner,
          from: box.id,
          to: chosen,
          eliminate: false,
          reason: chosenHops === 0 ? "adjacentPort" : "nearestPort",
          hops: chosenHops,
          destinations,
          unitIds,
        });
        projected.spaces[chosen].units.push(...unitIds);
        continue;
      }
      // No legal port with room.  Eliminate only when the owner controls no
      // port anywhere; otherwise the unit simply stays at sea.
      const controlsAPort = Object.values(SPACES).some(
        (def) => portBoxes(def.id).length > 0 && G.spaces[def.id]?.control === owner,
      );
      if (!controlsAPort) {
        plan.push({unitId: unit.id, owner, from: box.id, to: null, eliminate: true, reason: "eliminated", hops: null, unitIds});
      } else {
        // Why the stay-at-sea: distinguish a full port from one whose enemy
        // garrison blocks it (20.4) and from "no friendly port at all".
        const friendlyPorts = orderedBoxes
          .flatMap(([candidateBox]) =>
            Object.values(SPACES)
              .filter((def) => def.ports?.includes(candidateBox))
              .map((def) => def.id)
              .filter((port) => friendlyPortFor(G, owner, port)),
          );
        const anyFriendly = friendlyPorts.length > 0;
        const anyOccupied = friendlyPorts.some((port) => portHasEnemyUnits(G, owner, port));
        plan.push({
          unitId: unit.id,
          owner,
          from: box.id,
          to: null,
          eliminate: false,
          reason: anyFriendly ? (anyOccupied ? "portOccupied" : "portFull") : "noFriendlyPort",
          hops: null,
        });
      }
    }
  }
  return plan;
};

// 20.8 — Progress Wars of Independence

export interface WoiIndependence {
  space: SpaceId;
  minor: string;
  /** The player who loses the space and its 1 stability (null for a non-player). */
  controller: Power | null;
}

export interface WoiProgressPlan {
  /** Spaces whose marker was on its +1 side when the step began. */
  independence: WoiIndependence[];
  /** Spaces whose 0 marker flips to +1. */
  advance: SpaceId[];
}

/**
 * Rule 20.8: WoIs have two steps (0 and +1); a marker that began the phase at +1
 * gains independence, and every 0 marker flips to +1. Markers are read before
 * anything flips, so one created this turn cannot gain independence now.
 */
export const woiProgressPlan = (G: ImperialElegyState): WoiProgressPlan => {
  const independence: WoiIndependence[] = [];
  const advance: SpaceId[] = [];
  for (const [space, state] of Object.entries(G.spaces)) {
    const rebellion = state.rebellion;
    if (!rebellion) continue;
    // A94 Boxer Rebellion and the Qing intervention record rebels without a WoI marker.
    if (rebellion.noWoi === true || rebellion.minor === "Boxer" || rebellion.minor === "Qing") continue;
    if (rebellion.step === 1) {
      const controller = isPower(state.control) ? (state.control as Power) : null;
      independence.push({space, minor: resolveWoiIndependenceMinor(space as SpaceId, rebellion.minor), controller});
    } else {
      advance.push(space);
    }
  }
  independence.sort((a, b) => a.space.localeCompare(b.space));
  advance.sort();
  return {independence, advance};
};

/** The minor a unit belongs to, for 20.8's displacement of everything except the newly independent minor power's units. */
export const unitMinor = (owner: PowerOrMinor): string | null => {
  if (isPower(owner)) return null;
  return owner.startsWith("REBEL:") ? owner.slice("REBEL:".length) : owner;
};
