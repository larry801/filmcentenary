/**
 * 15.2.4 March and 15.2.5 Rail Movement — the two wartime land moves, replacing the
 * peacetime 12.15 redeployment. March: 1 CP for two spaces over clear connections (one
 * via difficult/severe), never into enemy land, an enemy fort or neutral space, though an
 * enemy space without those may be marched through. Rail: 1 CP, half the industry (round
 * up) unlimited by land to friendly spaces, never through enemy or neutral ones. Pure so
 * the move layer, the map rings and the Rule 34 bot share one answer; the CP charge stays
 * in `moves.ts`.
 */
import type {ImperialElegyState, Power, SpaceId, Unit} from "../types";
import {ITALY_WARTIME_INDUSTRY} from "./italyMilitary";
import {SPACES, connectionBetween, isNavalBox, neighboursOf} from "../constant/spaces";
import {tsrrConnectionUsable} from "./blockade";
import {allied, armyBarredFromNavalBase, atWar, commandsAlliedMinor, containsBoxerArmy, formerlyControlledMarchAllowed, friendlySpace, gwMajorSide, gwSideOfPower, hostileOwner, isPower, landUnitsIn, limitedWarSide, minorController, spaceHostileTo} from "./rules";

/** Which of the two printed wartime land actions a move is. */
export type WartimeMoveKind = "march" | "rail";

export interface WartimeMovePlan {
  ok: boolean;
  kind: WartimeMoveKind;
  /** Printed reason when the move is refused. */
  reason?:
    | "not-commanded"
    | "not-land"
    | "no-origin"
    | "same-space"
    | "no-connection"
    | "too-far"
    | "enemy-units"
    | "enemy-fort"
    | "neutral"
    | "rebel-stop"
    /** 28.1.5: leaving a trench battle space through enemy-held ground. */
    | "trench-first-hop"
    | "naval-base"
    | "no-rail-path"
    | "rail-allowance";
  /** The spaces the unit passes through, origin first. */
  path: SpaceId[];
}

/** 4.9.4 / 15.6: occupation survives a knockout. Other spaces of that power are neutral. */
const holderSide = (G: ImperialElegyState, space: SpaceId) => {
  const state = G.spaces[space];
  const owner = state?.occupiedBy ?? state?.control;
  if (!G.war || !owner) return null;
  if (isPower(owner) || owner === "IT") return limitedWarSide(G.war, owner);
  return limitedWarSide(G.war, minorController(G, owner) ?? owner);
};

export const isNeutralLandSpace = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  if (G.war && !G.gw?.active) return !!(state.occupiedBy ?? state.control) && holderSide(G, space) === null;
  const owners = [state.occupiedBy, state.control].filter(
    (owner): owner is NonNullable<typeof owner> => owner !== null && owner !== undefined,
  );
  for (const owner of owners) {
    // 26.3/32.2: a unified Italy or the US fights for one alliance, so the ground it holds
    // is allied or enemy ground — never the "neutral territory" 15.2.4 refuses.
    if (owner === "US" || owner === "IT") {
      const side = gwMajorSide(G, owner);
      if (side !== null && side === gwSideOfPower(G, power)) continue;
      if (side !== null) return false;
    }
    if (isPower(owner)) {
      if (owner === power || allied(G, power, owner)) continue;
      if (atWar(G, power, owner)) continue;
      return true;
    }
    // A minor's space is neutral unless the minor is an ally or controlled by a belligerent.
    const controller = minorController(G, owner);
    if (controller !== null && (controller === power || allied(G, power, controller) || atWar(G, power, controller))) {
      continue;
    }
    if (state.ally === power || (isPower(state.ally) && allied(G, power, state.ally))) continue;
    return true;
  }
  return false;
};

/** Armies (including controlled allied-minor armies) a power may move. */
export const commandsLandUnit = (G: ImperialElegyState, power: Power, unit: Unit | undefined): boolean => {
  if (!unit) return false;
  // 15.4.1: "Italian units move and attack during the Italian wartime impulse, which
  // is always last", commanded by their allied player.
  if (G.flags.italyImpulse === true && power === G.activePower) return unit.owner === "IT";
  if (unit.owner === power) return true;
  return commandsAlliedMinor(G, power, unit.owner);
};

/**
 * 15.2.4: if the march may *enter* `space`. An enemy land unit, an enemy fort or neutral
 * territory stops it; enemy ships do not (they displace). The pass-through exception is
 * printed for *enemy* spaces only, so a neutral space blocks both hops — `terminal` never
 * relaxes it.
 */
type EnterProblem = "enemy-units" | "enemy-fort" | "neutral" | "rebel-stop";

const marchEnterProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  terminal: boolean,
  freeFormerlyControlled = false,
): EnterProblem | null => {
  const state = G.spaces[space];
  if (!state) return "enemy-units";
  // 28.1.5: "when a space contains a trench battle marker it may be moved into and out of
  // using March and/or Rail move actions."  The Attacker and the Defender share the space,
  // so enemy land units (and the fort defending the trench line) no longer stop a
  // belligerent from reinforcing it.  32.3 keeps a neutral player out of belligerent ground.
  if (terminal && state.trench && G.gw?.active === true && G.gw.belligerents.includes(power)) return null;
  // 15.2.4: "players can march units into spaces containing enemy rebels, but units must
  // stop when they enter such a space." Rebel hostility uses the space-aware `hostileOwner`,
  // so liberation-war rebels friendly to this power impose no stop.
  let enemyRebels = false;
  const enemyLand = state.units.some((id) => {
    const unit = G.units[id];
    if (!unit || unit.naval === true || unit.steps <= 0) return false;
    if (!hostileOwner(G, power, unit.owner, space)) return false;
    if (typeof unit.owner === "string" && unit.owner.startsWith("REBEL:")) {
      enemyRebels = true;
      return false;
    }
    return true;
  });
  if (enemyLand) return "enemy-units";
  if (state.fort && fortHostile(G, power, state.fort.power)) return "enemy-fort";
  // 30.1 is a Great War rule: territory of an eliminated power is open to
  // march (but not rail) once no hostile unit or occupation marker remains.
  if (freeFormerlyControlled && formerlyControlledMarchAllowed(G, power, space)) return null;
  // A94: "all player units can enter spaces containing Boxer armies."
  if (containsBoxerArmy(G, space) && !enemyLand) return null;
  if (isNeutralLandSpace(G, power, space)) return "neutral";
  if (enemyRebels && !terminal) return "rebel-stop";
  return null;
};

const fortHostile = (G: ImperialElegyState, power: Power, owner: Power | string | undefined): boolean => {
  if (owner === undefined) return false;
  if (owner === power) return false;
  if (isPower(owner)) return atWar(G, power, owner) && !allied(G, power, owner);
  const controller = minorController(G, owner);
  if (controller !== null) return atWar(G, power, controller) && !allied(G, power, controller);
  return true;
};

/** Every printed connection is clear unless it says otherwise. */
const isDifficult = (from: SpaceId, to: SpaceId): boolean => {
  const connection = connectionBetween(from, to);
  return connection !== undefined && (connection.type === "difficult" || connection.type === "severe");
};

/**
 * 15.2.4 march: one space, or two when both hops are clear connections. The first hop may
 * pass *through* an enemy space with no enemy land unit or fort, but never *end* there.
 */
export const planMarch = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
  options: {freeFormerlyControlled?: boolean; assumeCommand?: boolean} = {},
): WartimeMovePlan => {
  const unit = G.units[unitId];
  const fail = (reason: NonNullable<WartimeMovePlan["reason"]>, path: SpaceId[] = []): WartimeMovePlan =>
    ({ok: false, kind: "march", reason, path});
  if (!unit) return fail("not-commanded");
  if (options.assumeCommand !== true && !commandsLandUnit(G, power, unit)) return fail("not-commanded");
  if (unit.naval === true) return fail("not-land");
  const from = unit.space ?? null;
  if (from === null || !G.spaces[from]) return fail("no-origin");
  if (from === to) return fail("same-space");
  if (isNavalBox(to) || !SPACES[to]) return fail("no-connection");
  // 3.2.8: armies and elite corps can never enter naval bases, EF flavours may; a
  // pass-through middle hop is an entry too.
  const baseBarred = (space: SpaceId): boolean => armyBarredFromNavalBase(space, unit.kind);
  const enterProblem = (space: SpaceId, terminal: boolean): EnterProblem | null =>
    marchEnterProblem(G, power, space, terminal, options.freeFormerlyControlled === true);
  // 28.1.5: "when units leave a trench battle space the first space they enter cannot be
  // an enemy controlled (or occupied) space (unless it also contains a trench battle
  // marker)".  On a two-space march that first space is the middle hop, so the rule has to
  // be tested here and not only on the destination the flow already vets.
  const leavingTrench = G.gw?.active === true && Boolean(G.spaces[from].trench);
  const firstHopBlocked = (space: SpaceId): boolean =>
    leavingTrench && !G.spaces[space]?.trench && spaceHostileTo(G, power, space);

  // One-hop march.
  if (neighboursOf(from).includes(to) && connectionBetween(from, to)?.type !== "sea") {
    if (baseBarred(to)) return fail("naval-base", [from, to]);
    if (firstHopBlocked(to)) return fail("trench-first-hop", [from, to]);
    const problem = enterProblem(to, true);
    if (problem !== null) return fail(problem, [from, to]);
    return {ok: true, kind: "march", path: [from, to]};
  }

  // Two-hop march: both connections clear, the middle only *passable* (enemy-held but empty).
  let best: SpaceId[] | null = null;
  let stoppedByRebels: SpaceId[] | null = null;
  let stoppedByTrench: SpaceId[] | null = null;
  for (const middle of neighboursOf(from)) {
    if (isNavalBox(middle) || !G.spaces[middle]) continue;
    const first = connectionBetween(from, middle);
    if (!first || first.type === "sea" || first.type === "difficult" || first.type === "severe") continue;
    if (isDifficult(from, middle)) continue;
    if (!neighboursOf(middle).includes(to)) continue;
    if (baseBarred(middle) || baseBarred(to)) continue;
    const second = connectionBetween(middle, to);
    if (!second || second.type === "sea" || isDifficult(middle, to)) continue;
    if (enterProblem(to, true) !== null) continue;
    if (firstHopBlocked(middle)) {
      if (stoppedByTrench === null) stoppedByTrench = [from, middle, to];
      continue;
    }
    const middleProblem = enterProblem(middle, false);
    if (middleProblem === "rebel-stop" && stoppedByRebels === null) stoppedByRebels = [from, middle, to];
    if (middleProblem !== null) continue;
    best = [from, middle, to];
    break;
  }
  if (best === null) {
    // 15.2.4: the unit would have to stop in the rebel-held space, so the printed
    // refusal is the rebel stop, not a missing route.
    if (stoppedByRebels !== null) return fail("rebel-stop", stoppedByRebels);
    // 28.1.5: the printed refusal when the only route leaves the trench through enemy ground.
    if (stoppedByTrench !== null) return fail("trench-first-hop", stoppedByTrench);
    return fail("too-far");
  }
  return {ok: true, kind: "march", path: best};
};

/**
 * 15.2.5: half the power's industry, rounded up, never less than one; Italy counts as 1
 * industry and a controlled minor rails on its controller's allowance (15.4).
 */
export const railAllowance = (G: ImperialElegyState, power: Power | "IT"): number =>
  Math.max(1, Math.ceil((power === "IT" ? ITALY_WARTIME_INDUSTRY : (G.powers[power]?.industry ?? 1)) / 2));

/** Armies already railed this impulse (0 when no rail has run). */
export const wartimeRailed = (G: ImperialElegyState, power: Power): number =>
  Number(G.powers[power]?.flags.wartimeRailedThisImpulse ?? 0);

/**
 * 15.2.5 rail: an unlimited land path over friendly controlled (or occupied) spaces —
 * "units using rail movement cannot move through enemy or neutral spaces" — so the whole
 * path and the destination must be friendly.
 */
export const planRail = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
): WartimeMovePlan => {
  const unit = G.units[unitId];
  const fail = (reason: NonNullable<WartimeMovePlan["reason"]>, path: SpaceId[] = []): WartimeMovePlan =>
    ({ok: false, kind: "rail", reason, path});
  if (!unit || !commandsLandUnit(G, power, unit)) return fail("not-commanded");
  if (unit.naval === true) return fail("not-land");
  const from = unit.space ?? null;
  if (from === null || !G.spaces[from]) return fail("no-origin");
  if (from === to) return fail("same-space");
  if (isNavalBox(to) || !SPACES[to]) return fail("no-connection");
  // 22.4: an Italian unit rails on Italy's own 1-industry allowance even under an allied
  // commander; a normal unit uses its controller's.
  const allowance = unit.owner === "IT" ? railAllowance(G, "IT") : railAllowance(G, power);
  if (wartimeRailed(G, power) >= allowance) return fail("rail-allowance");
  const path = friendlyRailPath(G, power, from, to);
  if (path === null) return fail("no-rail-path");
  return {ok: true, kind: "rail", path};
};

/** BFS over the friendly land network; `null` when no route exists.
 * 15.2.5: a friendly space holding hostile rebels (space-aware `hostileOwner`; liberation
 * rebels are not) may only be the final node of the path, never an intermediate hop.
 */
const friendlyRailPath = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): SpaceId[] | null => {
  const side = G.war && !G.gw?.active ? limitedWarSide(G.war, power) : null;
  const friendly = (space: SpaceId) => side ? holderSide(G, space) === side : friendlySpace(G, space, power);
  if (!friendly(from) || !friendly(to)) return null;
  const previous = new Map<SpaceId, SpaceId | null>([[from, null]]);
  const queue: SpaceId[] = [from];
  const rebelStop = (space: SpaceId): boolean =>
    landUnitsIn(G, space).some((unit) =>
      unit.kind === "rebelArmy" && hostileOwner(G, power, unit.owner, space));
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === to) {
      const path: SpaceId[] = [];
      let cursor: SpaceId | null = current;
      while (cursor !== null) {
        path.unshift(cursor);
        cursor = previous.get(cursor) ?? null;
      }
      return path;
    }
    for (const next of neighboursOf(current)) {
      if (previous.has(next) || isNavalBox(next) || !SPACES[next]) continue;
      const connection = connectionBetween(current, next);
      // 15.2.5: "Units using rail movement cannot move along severe connections";
      // march already treats severe as its one-space case.
      if (!connection || connection.type === "sea" || connection.type === "severe") continue;
      // 15.2.5 / 33.5: only RU and its wartime allies may use the completed TSRR.
      if (connection.type === "tsrr" && !tsrrConnectionUsable(G, power)) continue;
      if (!friendly(next)) continue;
      if (rebelStop(next) && next !== to) continue;
      previous.set(next, current);
      queue.push(next);
    }
  }
  return null;
};

/** Prefer march for a new action. Subsequent units must use the same mode. */
export const planWartimeLandMove = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
): WartimeMovePlan => {
  const movement = G.war?.movement;
  if (movement?.unitIds.includes(unitId) || movement?.kind === "naval" ||
      G.units[unitId]?.flags?.deployedThisImpulse || G.units[unitId]?.flags?.gwEntryLockPower) {
    return {ok: false, kind: "march", reason: "not-commanded", path: []};
  }
  if (movement?.kind === "rail") return planRail(G, power, unitId, to);
  const march = planMarch(G, power, unitId, to);
  if (march.ok || movement?.kind === "march") return march;
  const rail = planRail(G, power, unitId, to);
  if (rail.ok) return rail;
  // With neither legal, report the march reason: the action most likely intended.
  return march;
};
