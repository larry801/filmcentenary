/**
 * Imperial Elegy — naval movement points (rule 12.3).
 *
 * A naval movement action costs 1 CP and gives every activated naval unit one Naval
 * Movement Point (NMP).  With that single NMP: "units can move an unlimited distance
 * through European Waters"; entering a non-European box costs one NMP, and so does
 * entering European Waters from a non-European box; leaving a port to a box costs one
 * NMP; and entering a naval box lets the unit move to one of its ports for free.
 *
 * `planNavalMove` is the pure planner behind `moves.ts#navalMove`: the cheapest legal
 * path, its NMP cost and the reason a path was refused.  An enemy-occupied box is
 * never a stepping stone; with `allowEnemyDestination` it may be the final contact
 * destination (the live 19.0/19.1/19.2 chain then runs).  The Dardanelles gate
 * (3.4.1) needs the controller's permission recorded on `G.dardanellesPassage`.
 */

import {Ctx} from "boardgame.io";
import {ImperialElegyState, NavalContinuationState, Power, PowerOrMinor, SpaceId, Unit} from "../types";
import {SPACES, connectionsOf, isNavalBox, portBoxes, spaceLabel} from "../constant/spaces";
import {
  armyBarredFromNavalBase,
  atWar,
  crossesClosedSuez,
  crossesSuez,
  dardanellesController,
  denmarkAtWar,
  denmarkClosureController,
  warSideFriendlySpace,
  hasDardanellesPermission,
  hasDenmarkPassage,
  isDenmarkCrossing,
  isDardanellesCrossing,
  hostileGarrisonFor,
  isArmyKind,
  isPower,
  landUnitsIn,
  log,
  ownerFriendlyTo,
  movementEndProblem,
  spaceHostileTo,
  trenchExitBlocked,
} from "./rules";
import {usSouthOwnersRefusal} from "./gwMajors";
import {decision, openDecision, option} from "./pending";

// The Suez / Dardanelles gate helpers live in `rules.ts` so LoC traces can use the
// same geography without importing the planner; re-exported for existing callers.
export {crossesClosedSuez, dardanellesController, hasDardanellesPermission, isDardanellesCrossing} from "./rules";

/** Rule 12.3: one NMP per naval movement action. */
export const NAVAL_MOVEMENT_POINTS = 1;

/** Rule 3.2.9: the boxes marked with the yellow anchor. */
export const EUROPEAN_WATERS: readonly SpaceId[] = [
  "north-atlantic",
  "baltic-sea",
  "western-mediterranean",
  "eastern-mediterranean",
  "black-sea",
];

export const isEuropeanWaterBox = (space: SpaceId): boolean => EUROPEAN_WATERS.includes(space);

/** 19.1: a European-water naval box, or a port that touches one. */
export const isEuropeanWaterNavalSpace = (space: SpaceId): boolean =>
  isEuropeanWaterBox(space) || portBoxes(space).some((box) => isEuropeanWaterBox(box));

/**
 * 19.2: an avoiding force may not pass the straits of Gibraltar unless that space
 * is friendly controlled.
 */
export const crossesHostileGibraltar = (
  G: ImperialElegyState,
  power: Power,
  path: readonly SpaceId[],
): boolean => {
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const crosses =
      (a === "north-atlantic" && b === "western-mediterranean") ||
      (a === "western-mediterranean" && b === "north-atlantic");
    if (!crosses) continue;
    // 19.2: the crossing is allowed when Gibraltar is "friendly controlled"; a war
    // ally's Gibraltar counts even if its alliance chit never moved (14.2.1).
    if (!warSideFriendlySpace(G, power, "gibraltar")) return true;
  }
  return false;
};

export type NavalPathReason =
  | "ok"
  | "unknownSpace"
  | "notNavalSpace"
  | "enemyBox"
  | "enemyPort"
  | "usSouth"
  | "suezClosed"
  | "suezBlocked"
  | "dardanellesDenied"
  | "dardanellesPermission"
  | "denmarkDenied"
  | "denmarkPermission"
  | "disconnected";

export interface NavalMovePlan {
  ok: boolean;
  /** NMP spent (0 for a move that stays put, 1 for any real move). */
  cost: number;
  /** Space-by-space path, including the starting and ending spaces. */
  path: SpaceId[];
  reason: NavalPathReason;
}

export interface NavalMoveOptions {
  /**
   * 19.0: a naval move may end in a space containing enemy naval units — that
   * contact is a naval battle (with the defender's 19.2 avoid decision), not an
   * illegal move.  The enemy space is still never a stepping stone.
   */
  allowEnemyDestination?: boolean;
  /**
   * 3.4.1: plan the route as if the Dardanelles permission had been granted, only to
   * discover which crossing needs it before the live `dardanellesPassage` decision
   * can be raised; the real legality check always applies the gate.
   */
  ignoreDardanellesGate?: boolean;
  /**
   * 28.1.5: "If a port space contains a trench battle marker, players can use naval
   * movement actions to move a land unit directly into or out of the space, they do
   * not need to conduct an amphibious assault."  Such an enemy port is therefore a
   * legal destination even with no enemy fleet there.
   */
  allowTrenchPort?: boolean;
  /**
   * 12.15 Special Redeployment: ECs, elite colonial EFs and Zouaves "may move an
   * unlimited distance through naval boxes during redeployment actions".  Lift the
   * one-NMP cap while keeping the same route gates (Suez, straits, enemy boxes).
   */
  unlimitedNmp?: boolean;
  /**
   * 32.1: the owners of the units actually moving.  The South accepts only US
   * units; the live move wrappers must pass the force, because the US impulse is
   * run by a player (26.3).  Omitted callers fall back to the acting power.
   */
  owners?: readonly string[];
}

const isNavalOrPort = (space: SpaceId): boolean =>
  isNavalBox(space) || portBoxes(space).length > 0;

/** Does `space` contain a unit hostile to `power`? */
const hasEnemyUnits = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  for (const id of G.spaces[space]?.units ?? []) {
    const unit = G.units[id];
    if (!unit) continue;
    if (isEnemyOwner(G, power, unit.owner)) return true;
  }
  return false;
};

/**
 * An enemy counter in a box or port.  `hostileGarrisonFor` is the one answer shared
 * with `spaceHostileTo` (LoC and retreats), so a minor's squadron reads hostile on
 * the same terms everywhere: a controller or war roster puts it on a side, a 32.4
 * declaration on the other alliance, and a neutral unaligned minor stays harmless.
 */
const isEnemyOwner = (G: ImperialElegyState, power: Power, owner: PowerOrMinor): boolean =>
  hostileGarrisonFor(G, power, owner);

/** Suez gate for one sea hop (rules 3.4 / 12.3). */
const suezGate = (G: ImperialElegyState, power: Power, a: SpaceId, b: SpaceId): NavalPathReason | null => {
  if (!crossesSuez(a, b)) return null;
  if (G.persistent.suezCanal !== true) return "suezClosed";
  const blockedBy = G.persistent.suezBlockedBy;
  if (typeof blockedBy === "string" && blockedBy !== power) return "suezBlocked";
  return null;
};

/**
 * 3.4.2: while Denmark is at war its controller may close the North Atlantic /
 * Baltic Sea strait.  The controller passes freely; everyone else needs a grant
 * recorded for this turn, and a controller at war with the mover denies it outright.
 */
const denmarkGate = (G: ImperialElegyState, power: Power, a: SpaceId, b: SpaceId): NavalPathReason | null => {
  if (!isDenmarkCrossing(a, b)) return null;
  if (!denmarkAtWar(G)) return null;
  if (hasDenmarkPassage(G, power)) return null;
  const controller = denmarkClosureController(G);
  if (controller !== null && atWar(G, power, controller)) return "denmarkDenied";
  return "denmarkPermission";
};

/**
 * The 3.4.1 gate for one sea hop.  Returns the refusal reason, or null when the
 * hop is not a Dardanelles crossing / passage is permitted.
 */
export const dardanellesGate = (
  G: ImperialElegyState,
  power: Power,
  a: SpaceId,
  b: SpaceId,
): NavalPathReason | null => {
  if (!isDardanellesCrossing(a, b)) return null;
  if (hasDardanellesPermission(G, power)) return null;
  const controller = dardanellesController(G);
  if (controller !== null && atWar(G, power, controller)) return "dardanellesDenied";
  return "dardanellesPermission";
};

/** Backwards-compatible name used by the planner. */
const crossesDeniedDardanelles = (
  G: ImperialElegyState,
  power: Power,
  a: SpaceId,
  b: SpaceId,
): NavalPathReason | null => dardanellesGate(G, power, a, b);

/** One sea hop of a planned route that crosses the Dardanelles. */
export interface DardanellesCrossing {
  from: SpaceId;
  to: SpaceId;
  reason: "dardanellesPermission" | "dardanellesDenied";
}

/**
 * 3.4.1 over a whole planned route: a multi-box NMP move may cross the strait on an
 * intermediate hop, so validation must inspect the path, not just origin/destination.
 */
export const dardanellesCrossingsOnPath = (
  G: ImperialElegyState,
  power: Power,
  path: readonly SpaceId[],
): DardanellesCrossing[] => {
  const out: DardanellesCrossing[] = [];
  for (let i = 1; i < path.length; i += 1) {
    const gate = dardanellesGate(G, power, path[i - 1], path[i]);
    if (gate === "dardanellesPermission" || gate === "dardanellesDenied") {
      out.push({from: path[i - 1], to: path[i], reason: gate});
    }
  }
  return out;
};

/** The first hop of `path` that needs the controller's permission, if any. */
export const firstDardanellesPermissionCrossing = (
  G: ImperialElegyState,
  power: Power,
  path: readonly SpaceId[],
): DardanellesCrossing | null =>
  dardanellesCrossingsOnPath(G, power, path).find((crossing) => crossing.reason === "dardanellesPermission") ??
  null;

/**
 * 3.4.1: raise the controller's permission decision when a planned route needs it.
 * Shared by `moves.ts#navalMove`/`gwJointNaval`, the GW flow's direct
 * `performGwManeuver` callers and the free naval moves.  Returns true when a decision
 * was opened (the caller must then return without spending an action).
 */
const requestDardanellesPassage = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  power: Power,
  from: SpaceId,
  to: SpaceId,
  path?: readonly SpaceId[],
  resume?: Record<string, unknown>,
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  const route = path && path.length > 1 ? path : [from, to];
  const crossing = firstDardanellesPermissionCrossing(G, power, route);
  if (crossing === null) return false;
  const controller = dardanellesController(G);
  if (controller === null || controller === power) return false;
  log(G, power, "dardanellesPassageRequested", {
    from: crossing.from,
    to: crossing.to,
    requestedFrom: from,
    requestedTo: to,
    controller,
  });
  openDecision(G, ctx, decision(
    "dardanellesPassage",
    controller,
    "Dardanelles passage: grant or refuse permission for the Black Sea / Eastern Mediterranean crossing",
    [option("grant", "Grant permission"), option("refuse", "Refuse permission")],
    {
      requesting: power,
      granting: controller,
      from: crossing.from,
      to: crossing.to,
      requestedFrom: from,
      requestedTo: to,
      ...(resume === undefined ? {} : resume),
    },
  ));
  return true;
};

export {requestDardanellesPassage};

/**
 * 3.4.2: the same decision shape as the Dardanelles, asked of Denmark's controller
 * when the straits are closed to the mover.  Returns true when a decision was opened
 * (the caller must then return without spending an action).
 */
const requestDenmarkPassage = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  power: Power,
  from: SpaceId,
  to: SpaceId,
  path?: readonly SpaceId[],
  resume?: Record<string, unknown>,
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  if (!denmarkAtWar(G)) return false;
  const route = path && path.length > 1 ? path : [from, to];
  const crossing = route.find((space, index) =>
    index > 0 && isDenmarkCrossing(route[index - 1], space) && !hasDenmarkPassage(G, power));
  if (crossing === undefined) return false;
  const controller = denmarkClosureController(G);
  if (controller === null || controller === power) return false;
  if (atWar(G, power, controller)) return false;
  log(G, power, "denmarkPassageRequested", {
    from,
    to,
    controller,
  });
  openDecision(G, ctx, decision(
    "denmarkPassage",
    controller,
    "Danish straits: allow or deny the North Atlantic / Baltic Sea crossing",
    [option("grant", "Allow the crossing"), option("refuse", "Deny the crossing")],
    {
      requesting: power,
      granting: controller,
      from,
      to,
      ...(resume === undefined ? {} : resume),
    },
    undefined,
    "丹麦海峡：允许还是拒绝穿越北海／波罗的海？",
  ));
  return true;
};

export {requestDenmarkPassage};

/**
 * The strait-permission wrapper for the live move paths: the Dardanelles first, then
 * the Danish straits.  A route may need both, one decision at a time, and the mover
 * retries after each answer.
 */
export const requestStraitPassages = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  power: Power,
  from: SpaceId,
  to: SpaceId,
  path?: readonly SpaceId[],
  resume?: Record<string, unknown>,
): boolean =>
  requestDardanellesPassage(G, ctx, power, from, to, path, resume) ||
  requestDenmarkPassage(G, ctx, power, from, to, path, resume);

/** Cost in NMP of one directed sea hop between two boxes. */
const seaHopCost = (from: SpaceId, to: SpaceId): number =>
  isEuropeanWaterBox(from) && isEuropeanWaterBox(to) ? 0 : 1;

interface Edge {
  to: SpaceId;
  cost: number;
  /** Why the hop is illegal, if it is. */
  denied: NavalPathReason | null;
}

const outgoingEdges = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  options: NavalMoveOptions,
): Edge[] => {
  const edges: Edge[] = [];
  if (isNavalBox(space)) {
    // Entering the box's ports is free — except that docking at an Egyptian Suez
    // port from the Indian Ocean performs the canal hop, so a closed or blocked
    // canal denies it (3.2.9 note / 3.4.3(3)).
    for (const def of Object.values(SPACES)) {
      if (def.ports?.includes(space)) {
        edges.push({to: def.id, cost: 0, denied: suezGate(G, power, space, def.id)});
      }
    }
    for (const conn of connectionsOf(space)) {
      if (conn.type !== "sea") continue;
      const next = conn.a === space ? conn.b : conn.a;
      if (!isNavalBox(next)) continue;
      const suez = suezGate(G, power, space, next);
      const dardanelles = options.ignoreDardanellesGate
        ? null
        : crossesDeniedDardanelles(G, power, space, next);
      const denmark = denmarkGate(G, power, space, next);
      const enemy = hasEnemyUnits(G, power, next);
      edges.push({
        to: next,
        cost: seaHopCost(space, next),
        denied: suez ?? dardanelles ?? denmark ?? (enemy ? "enemyBox" : null),
      });
    }
    return edges;
  }
  // A port: leaving for a box costs one NMP only when the box is outside European
  // Waters; the European cruise is part of the action's single NMP.
  for (const box of portBoxes(space)) {
    if (!isNavalBox(box)) continue;
    const suez = suezGate(G, power, space, box);
    const dardanelles = options.ignoreDardanellesGate
      ? null
      : crossesDeniedDardanelles(G, power, space, box);
    const denmark = denmarkGate(G, power, space, box);
    const enemy = hasEnemyUnits(G, power, box);
    edges.push({
      to: box,
      cost: isEuropeanWaterBox(box) ? 0 : 1,
      denied: suez ?? dardanelles ?? denmark ?? (enemy ? "enemyBox" : null),
    });
  }
  return edges;
};

/**
 * Plan a naval move under the printed NMP allowance: the cheapest legal path.  The
 * caller applies it to every selected unit and charges the action's 1 CP, not the NMP.
 */
export const planNavalMove = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
  options: NavalMoveOptions = {},
): NavalMovePlan => {
  if (!G.spaces[from] || !G.spaces[to]) return {ok: false, cost: 0, path: [], reason: "unknownSpace"};
  if (!isNavalOrPort(from) || !isNavalOrPort(to)) return {ok: false, cost: 0, path: [], reason: "notNavalSpace"};
  if (from === to) return {ok: true, cost: 0, path: [from], reason: "ok"};
  // 32.1: only the US can have units in the South space.  The owners of the moved
  // force decide, not the acting seat (the US impulse is run by a player, 26.3).
  if (usSouthOwnersRefusal(G, options.owners ?? [power], to) !== null) {
    return {ok: false, cost: 0, path: [], reason: "usSouth"};
  }
  const trenchPort = G.spaces[to]?.trench != null;
  if (portBoxes(to).length > 0 && !(trenchPort && options.allowTrenchPort === true)) {
    const control = G.spaces[to].control;
    // The same garrison rule as `spaceHostileTo`: a minor's control marker (or a
    // 32.4 declaration) makes the port an enemy port, not only a player's.
    const enemyControl = control !== null && control !== undefined && hostileGarrisonFor(G, power, control);
    const enemyShips = hasEnemyUnits(G, power, to);
    if (enemyControl || enemyShips) {
      // Ending in an enemy port is only legal when there is an enemy fleet there
      // to fight (19.0); an empty enemy port still needs an amphibious assault.
      if (!enemyShips) return {ok: false, cost: 0, path: [], reason: "enemyPort"};
      if (options.allowEnemyDestination !== true) {
        return {ok: false, cost: 0, path: [], reason: "enemyPort"};
      }
    }
  }

  // Dijkstra over (space) with 0/1 edges: the NMP budget is one, so a node is only
  // expanded while its best cost is within it.  A hostile space may be the final
  // destination (a contact battle) but never a stepping stone.
  const battleNodes = new Set<SpaceId>();
  const best = new Map<SpaceId, number>([[from, 0]]);
  const parent = new Map<SpaceId, SpaceId>();
  const queue: SpaceId[] = [from];
  const maxNmp = options.unlimitedNmp === true ? Infinity : NAVAL_MOVEMENT_POINTS;
  let deniedReason: NavalPathReason | null = null;
  while (queue.length > 0) {
    // Deterministic: always expand the cheapest node, ties by space id.
    queue.sort((a, b) => (best.get(a) ?? Infinity) - (best.get(b) ?? Infinity) || a.localeCompare(b));
    const current = queue.shift()!;
    // Entering a port ends the movement: a port is a destination, not a stepping
    // stone to another box (otherwise Egypt/Dardanelles would bypass the Suez and
    // Dardanelles gates).  A contact space is equally terminal.
    if (current !== from && portBoxes(current).length > 0) continue;
    if (current !== from && battleNodes.has(current)) continue;
    const currentCost = best.get(current) ?? 0;
    for (const edge of outgoingEdges(G, power, current, options)) {
      const contactDestination =
        edge.denied === "enemyBox" &&
        options.allowEnemyDestination === true &&
        edge.to === to &&
        hasEnemyUnits(G, power, edge.to);
      if (edge.denied !== null && !contactDestination) {
        deniedReason = deniedReason ?? edge.denied;
        continue;
      }
      const nextCost = currentCost + edge.cost;
      if (nextCost > maxNmp) continue;
      const known = best.get(edge.to);
      if (known !== undefined && known <= nextCost) continue;
      best.set(edge.to, nextCost);
      parent.set(edge.to, current);
      if (contactDestination) battleNodes.add(edge.to);
      queue.push(edge.to);
    }
  }

  const cost = best.get(to);
  if (cost === undefined) {
    return {ok: false, cost: 0, path: [], reason: deniedReason ?? "disconnected"};
  }
  const path: SpaceId[] = [to];
  let cursor: SpaceId | undefined = to;
  while (cursor !== undefined && cursor !== from) {
    cursor = parent.get(cursor);
    if (cursor !== undefined) path.unshift(cursor);
  }
  // Any real move spends the action's one NMP, even when the internal cost is
  // zero because the whole path stayed in European Waters.
  return {ok: true, cost: 1, path, reason: "ok"};
};


// ---------------------------------------------------------------------------
// 12.3 naval transport (one land unit with the fleet)
// ---------------------------------------------------------------------------

/**
 * Why a 12.3 land-unit transport is refused.
 *
 * Rule 12.3: "Each naval movement action allows a player to move all their naval
 * units plus one land unit by sea for 1 CP. The land unit can move through naval
 * boxes as if it was a naval unit (they are considered to be on transports), and
 * they are not required to be escorted by friendly naval units."  19.10 keeps land
 * units out of enemy controlled/occupied ports, so a transport may only disembark at
 * a non-hostile port; an assault stays the separate `amphibiousAssault` action.
 *
 * A naval **box** has no enemy-controlled marker to land in, so 19.10 does not apply
 * there.  The printed errata limits only peacetime: "Land units using naval movement
 * during peacetime must end the impulse in a port they control."  In wartime and the
 * GW an army may therefore end the impulse in a naval box — the only way 19.10's
 * "the attacking units must begin their impulse in a naval box adjacent to the port"
 * can ever be met, and the reason A04 lets armies sit in boxes (12.3/19.10).
 */
export type NavalTransportReason =
  | "land-unit"
  | "land-kind"
  | "naval-unit"
  | "different-origin"
  | "origin-not-port"
  | "origin-hostile"
  | "same-space"
  | "target-not-port"
  | "target-hostile"
  | "target-not-controlled"
  | "path"
  | "army-stacking"
  | "port-capacity"
  | "trench-exit";

export interface NavalTransportPlan {
  ok: boolean;
  reason: NavalTransportReason | "ok";
  from: SpaceId | null;
  path: SpaceId[];
}

/**
 * The 12.3 transport plan for one already-commanded land unit and fleet.
 *
 * Ownership is validated by the live move layer (`commandsUnit`, which knows about a
 * US/Italian GW impulse); this pure function owns the geometry, the 19.10 landing
 * restriction and the 5.5.3/5.5.4 capacity checks.
 */
export const planNavalTransport = (
  G: ImperialElegyState,
  power: Power,
  land: Unit | undefined,
  naval: readonly (Unit | undefined)[],
  to: SpaceId,
): NavalTransportPlan => {
  const fail = (reason: NavalTransportReason, from: SpaceId | null = null): NavalTransportPlan =>
    ({ok: false, reason, from, path: []});
  if (!land) return fail("land-unit");
  if (!isArmyKind(land.kind)) return fail("land-kind");
  const from = land.space ?? null;
  if (from === null || !G.spaces[from]) return fail("land-unit");
  if (!isNavalBox(from) && portBoxes(from).length === 0) return fail("origin-not-port", from);
  if (naval.some((unit) => !unit || unit.naval !== true)) return fail("naval-unit", from);
  if (naval.some((unit) => unit!.space !== from)) return fail("different-origin", from);
  // 28.1.5: a port space holding a trench battle marker may be entered and left by
  // naval movement without an amphibious assault: the printed exception to 19.10's
  // hostile-port rule in both directions.
  const trenchPort = (space: SpaceId): boolean =>
    G.spaces[space]?.trench != null || G.gw?.trenches?.[space] != null;
  // A port is the loading point; no enemy port may load transports.
  if (!isNavalBox(from) && spaceHostileTo(G, power, from) && !trenchPort(from)) {
    return fail("origin-hostile", from);
  }

  const target = G.spaces[to];
  if (!target) return fail("target-not-port", from);
  if (to === from) return fail("same-space", from);
  // A naval box is a wartime/GW staging area for a 19.10 assault (see the note
  // above): the army rides the transports out and waits there.  Peacetime keeps the
  // errata's "end the impulse in a port they control".
  const stagedInBox = isNavalBox(to) && (G.phase === "wartime" || G.phase === "gwManeuver");
  if (!stagedInBox) {
    if (isNavalBox(to) || portBoxes(to).length === 0) return fail("target-not-port", from);
    // 3.2.8: armies can never enter naval bases — a transported army cannot
    // disembark into one either.
    if (armyBarredFromNavalBase(to, land.kind)) return fail("target-not-port", from);
    // 19.10: "Land units cannot move into enemy controlled (or occupied) ports
    // using naval movement."  An amphibious assault is the separate action.
    if (spaceHostileTo(G, power, to) && !trenchPort(to)) return fail("target-hostile", from);
  }
  // 12.3 (errata): "Land units using naval movement during peacetime must end the
  // impulse in a port they control."  Wartime and the GW keep 15.2.1 / 27.5 instead.
  if (G.phase === "action" && G.war === null && !G.gw?.active && G.spaces[to].control !== power) {
    return fail("target-not-controlled", from);
  }

  // 32.1: the transported army and its escorts are the force entering the South.
  const owners = [String(land.owner), ...naval.map((unit) => String(unit?.owner))];
  const plan = planNavalMove(G, power, from, to, {allowTrenchPort: trenchPort(to), owners});
  if (!plan.ok) return fail("path", from);
  const arriving: Unit[] = [land, ...naval.filter((unit): unit is Unit => unit !== undefined)];
  const capacity = movementEndProblem(G, to, arriving);
  if (capacity === "armyStacking") return fail("army-stacking", from);
  if (capacity === "portCapacity") return fail("port-capacity", from);
  if (trenchExitBlocked(G, power, from, to)) return fail("trench-exit", from);
  return {ok: true, reason: "ok", from, path: plan.path};
};

/**
 * 12.15 Special Redeployment: "ECs, Elite colonial EFs, and the Zouaves may move an
 * unlimited distance through naval boxes during redeployment actions if they end their
 * move stacked with a friendly army."  The unit leaves a port/naval box along a legal
 * 12.3 NMP route and lands in a port holding a friendly army; the caller has already
 * checked the destination is friendly and not overstacked.
 */
export const specialRedeployPath = (
  G: ImperialElegyState,
  power: Power,
  unit: Unit | undefined,
  to: SpaceId,
): boolean => {
  if (!unit || unit.naval === true) return false;
  if (unit.kind !== "eliteCorps" && unit.kind !== "eliteColonialEf" && unit.kind !== "zouave") return false;
  const from = unit.space ?? null;
  if (from === null || from === to) return false;
  if (!landUnitsIn(G, to).some((host) => isArmyKind(host.kind) && ownerFriendlyTo(G, power, host.owner))) {
    return false;
  }
  return planNavalMove(G, power, from, to, {unlimitedNmp: true}).ok;
};

// ---------------------------------------------------------------------------
// 19.1 Finish the interrupted naval movement
// ---------------------------------------------------------------------------

/**
 * 15.2.2 / 19.1: every allied power whose contingent took part in an interrupted
 * naval move.  Older saves and the GW single-ally path store only `ally`; a
 * limited-war joint operation keeps the full list in `allies`.
 */
export const navalMoveAllies = (state: {ally?: Power; allies?: readonly Power[]}): Power[] =>
  [...new Set([...(state.allies ?? []), ...(state.ally === undefined ? [] : [state.ally])])];

/**
 * 19.1: "The active player will be able to finish their naval movement after the
 * interception attempt and subsequent battle (if one occurs)" and units in European
 * Waters that were intercepted may keep moving if they won the battle.
 *
 * The move already paid its action (CP or GW budget) before the interception window,
 * so finishing it never spends again: the survivors in the interception box may pick
 * any other legal final destination reachable with the same NMP (including 19.8's
 * adjacent friendly port) or stop.  `combat.ts#finishBattle` offers this only after a
 * won battle in a European Waters box.
 */
export const navalContinuationDestinations = (
  G: ImperialElegyState,
  continuation: NavalContinuationState,
): SpaceId[] => {
  const contact = continuation.contact;
  const units = continuation.unitIds
    .map((id) => G.units[id])
    .filter((unit) => Boolean(unit) && unit!.space === contact && unit!.steps > 0);
  if (units.length === 0) return [];
  const allies = navalMoveAllies(continuation);
  const out: SpaceId[] = [];
  for (const dest of Object.keys(G.spaces).sort()) {
    if (dest === contact) continue;
    // 32.1: the survivors' owners decide whether the South may be entered.
    if (!planNavalMove(G, continuation.power, contact, dest, {owners: units.map((unit) => String(unit.owner))}).ok) continue;
    if (allies.some((ally) => !planNavalMove(G, ally, contact, dest).ok)) continue;
    if (movementEndProblem(G, dest, units) !== null) continue;
    out.push(dest);
  }
  return out;
};

/**
 * 19.1: open the mover's private "finish the naval movement" decision — one per
 * interception, with the legal destinations plus "stop"; declining keeps every ship
 * where the battle left it.
 */
export const openNavalContinuationDecision = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  continuation: NavalContinuationState,
): boolean => {
  if (ctx === undefined) return false;
  if (G.pending !== null || G.battle !== null) return false;
  if (!continuation.intercepted) return false;
  const contact = continuation.contact;
  const survivors = continuation.unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && unit!.space === contact && unit!.steps > 0)
    .map((unit) => unit.id);
  if (survivors.length === 0) return false;
  const live: NavalContinuationState = {...continuation, unitIds: survivors};
  const destinations = navalContinuationDestinations(G, live);
  if (destinations.length === 0) return false;
  const allies = navalMoveAllies(live);
  const options = destinations.map((dest) =>
    option(
      dest,
      `Continue the naval move to ${spaceLabel(dest, "en")}`,
      {space: dest},
      false,
      `继续海军移动至 ${spaceLabel(dest, "zh_CN")}`,
    ),
  );
  options.push(option("stop", "Stop here (finish the movement)"));
  openDecision(G, ctx, decision(
    "navalContinuation",
    continuation.power,
    "19.1 interception won: finish the interrupted naval movement or stop here",
    options,
    {
      contact,
      unitIds: survivors,
      destinations,
      ...(continuation.ally === undefined ? {} : {ally: continuation.ally}),
      ...(allies.length > 1 ? {allies} : {}),
    },
  ));
  return true;
};
