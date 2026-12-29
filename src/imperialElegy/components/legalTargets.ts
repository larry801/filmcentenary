/**
 * Which spaces a selected unit may legally move to.
 *
 * Mirrors the engine's own predicates — `redeployLandPath`, `movementEndProblem`,
 * `maneuverDestinationProblem` (rules.ts), `planNavalMove` (navalMovement.ts),
 * `gwLandMoveProblem` (greatWarFlow.ts) — rather than a "friendly neighbour"
 * heuristic that offered illegal moves and hid legal 12.15 redeployments.  The
 * engine still decides: a listed target may be refused, an unlisted one always.
 */
import type {ImperialElegyState, Power, SpaceId, Unit} from "../types";
import {SPACES, isNavalBox} from "../constant/spaces";
import {
  armyBarredFromNavalBase, cpBudgetFor, freeGrantCp, friendlySpace, gwEntryLocked, isArmyKind, maneuverDestinationProblem, movementEndProblem, redeployLandPath, redeploySpaceHeld,
} from "../engine/rules";
import {planNavalMove, specialRedeployPath} from "../engine/navalMovement";
import {warActionCost} from "../engine/limitedWar";
import {planWartimeLandMove, railAllowance, wartimeRailed} from "../engine/wartimeMovement";
import {gwActionAllowance} from "../engine/gwImpulse";
import {unitIsCommanded} from "./boardHelpers";
import {gwLandMoveProblem} from "../engine/greatWarFlow";

export type LandMoveKind = "redeploy" | "march" | "rail";

export interface LegalTargetsInput {
  G: ImperialElegyState;
  power: Power;
  /** The unit under the selection, already checked as commanded by `power`. */
  unit: Unit;
  /** The game phase, so the Great War ladder is used where the engine uses it. */
  phase: string;
}

/** The eight board intents, as the interaction state names them. */
export type UnitIntent = "redeploy" | "gwMarch" | "gwRail";

/** The battle intents a direct token click may also ring. */
export type CombatIntent = "landBattle" | "navalBattle";

/** Everything a direct token click can offer at one destination. */
export type DirectIntent = UnitIntent | CombatIntent;

const landTargets = (input: LegalTargetsInput, kind: LandMoveKind): SpaceId[] => {
  const {G, power, unit} = input;
  const from = unit.space;
  if (!from) return [];
  return Object.keys(G.spaces).filter((id) => {
    const to = id as SpaceId;
    if (to === from || isNavalBox(to) || !SPACES[to]) return false;
    if (kind === "redeploy") {
      // 15.2.4/15.2.5: a wartime land move is a march or rail, so the ring must
      // come from the same planner the move uses, not the 12.15 route.
      if (G.phase === "wartime" && G.war?.status === "maneuver") return planWartimeLandMove(G, power, unit.id, to).ok;
      if (armyBarredFromNavalBase(to, unit.kind)) return false;
      // 12.15: land redeployment ends in a controlled or uncontrolled influenced
      // space, never an allied space outside wartime.
      if (!redeploySpaceHeld(G, power, to)) return false;
      // 12.15: a land/rail path through owned or influenced spaces; stacking
      // still applies. Special Redeployment may trace a naval-box route instead.
      if (!redeployLandPath(G, power, from, to) && !specialRedeployPath(G, power, unit, to)) return false;
      return movementEndProblem(G, to, [unit]) === null &&
        maneuverDestinationProblem(G, power, {kind: "redeploy", unitId: unit.id, to}) === null;
    }
    // The Great War ladder: the engine's own pure march/rail test.
    return gwLandMoveProblem(G, power, unit.id, to, kind) === null;
  }) as SpaceId[];
};

const navalTargets = (input: LegalTargetsInput): SpaceId[] => {
  const {G, power, unit} = input;
  const from = unit.space;
  if (!from) return [];
  return Object.keys(G.spaces).filter((id) => {
    const to = id as SpaceId;
    if (to === from) return false;
    // 32.1: the selected fleet's owner decides whether the South may be entered.
    const plan = planNavalMove(G, power, from, to, {owners: [String(unit.owner)]});
    // 19.0: contact with enemy ships is a battle, offered by the naval-battle
    // intent; the plain move lists only reachable spaces.
    return plan.ok;
  }) as SpaceId[];
};

/**
 * Every legal destination of the selected unit, with its intents: a Great War
 * land unit can carry both march and rail to one space, which the chooser resolves.
 */
export const legalUnitTargets = (input: LegalTargetsInput): Map<SpaceId, UnitIntent[]> => {
  const {unit, phase} = input;
  const out = new Map<SpaceId, UnitIntent[]>();
  const add = (id: SpaceId, intent: UnitIntent) => {
    const list = out.get(id) ?? [];
    if (!list.includes(intent)) list.push(intent);
    out.set(id, list);
  };
  if (!unit.space) return out;
  const gwLadder = phase === "gwManeuver";
  if (!unitIsCommanded(input.G, input.power, unit, phase) || unit.flags?.deployedThisImpulse || gwEntryLocked(unit)) return out;
  if (!gwLadder && unit.owner !== input.power && input.G.war?.status !== "maneuver") return out;
  if (phase === "wartime" && input.G.war?.movement?.unitIds.includes(unit.id)) return out;
  if (unit.naval) {
    for (const id of navalTargets(input)) add(id, "redeploy");
    return out;
  }
  if (!isArmyKind(unit.kind) && unit.kind !== "expeditionary" && unit.kind !== "eliteColonialEf"
    && unit.kind !== "zouave" && unit.kind !== "eliteCorps") {
    return out;
  }
  if (gwLadder) {
    for (const id of landTargets(input, "march")) add(id, "gwMarch");
    for (const id of landTargets(input, "rail")) add(id, "gwRail");
    return out;
  }
  for (const id of landTargets(input, "redeploy")) add(id, "redeploy");
  return out;
};

export const directCost = (game: ImperialElegyState, power: Power, naval: boolean, intent: DirectIntent): number | null => {
  if (game.phase === "gwManeuver") {
    const action = naval ? "naval" : intent === "landBattle" ? "landBattle" : intent === "gwRail" ? "rail" : "march";
    const allowance = gwActionAllowance(game, power, action);
    return allowance.ok ? allowance.cost : null;
  }
  if (game.phase !== "action" && game.phase !== "wartime") return null;
  if (game.phase === "wartime") {
    const cost = warActionCost(game, power, intent === "redeploy" ? (naval ? "naval" : "land") : undefined);
    if (cost !== 1) return cost;
  } else if (intent === "redeploy" && !naval && game.powers[power].flags.redeployActionThisImpulse === true) return 0;
  if (game.flags.cpChainActive && game.flags.cpChainActionUsed) return null;
  if (naval && intent === "redeploy" && (freeGrantCp(game, power, "freeColonialCp") > 0 || freeGrantCp(game, power, "freeOperationCp") > 0)) return 0;
  return cpBudgetFor(game, power) >= 1 ? 1 : null;
};

export const commandedStack = (game: ImperialElegyState, power: Power, from: SpaceId, ids: readonly string[]): Unit[] => {
  const units = ids.map(id => game.units[id]);
  if (!from || !units.length || ids.length !== new Set(ids).size || units.some(unit => !unit ||
    unit.space !== from || !game.spaces[from]?.units.includes(unit.id) || Boolean(unit.naval) !== Boolean(units[0].naval) ||
    unit.flags?.deployedThisImpulse || gwEntryLocked(unit) || !unitIsCommanded(game, power, unit, game.phase))) return [];
  return units;
};

export const legalStackTargets = (game: ImperialElegyState, power: Power, from: SpaceId, ids: readonly string[]): Map<SpaceId, UnitIntent[]> => {
  const units = commandedStack(game, power, from, ids);
  const first = units[0];
  if (!first) return new Map();
  const routes = units.map(unit => legalUnitTargets({G: game, power, unit, phase: game.phase}));
  const result = new Map<SpaceId, UnitIntent[]>();
  for (const [to, intents] of routes[0]) {
    if (movementEndProblem(game, to, units)) continue;
    if (first.naval && maneuverDestinationProblem(game, power, {kind: "naval", unitIds: [...ids], to})) continue;
    if (!first.naval && game.phase === "wartime" && game.war?.status === "maneuver") {
      let used = wartimeRailed(game, power);
      const exceedsRail = units.some(unit => {
        if (planWartimeLandMove(game, power, unit.id, to).kind !== "rail") return false;
        if (used >= railAllowance(game, unit.owner === "IT" ? "IT" : power)) return true;
        if (!unit.attachedTo || !ids.includes(unit.attachedTo)) used++;
        return false;
      });
      if (exceedsRail) continue;
    }
    const allowed = intents.filter(intent => directCost(game, power, Boolean(first.naval), intent) !== null &&
      routes.every(route => route.get(to)?.includes(intent)));
    if (allowed.length) result.set(to, allowed);
  }
  return result;
};

/** The ring a target earns: a battle as attack, rail-only as rail, several as choice, else move. */
export const intentStyle = (intents: readonly DirectIntent[]): "move" | "rail" | "attack" | "choice" => {
  if (intents.length > 1) return "choice";
  if (intents[0] === "gwRail") return "rail";
  if (intents[0] === "landBattle" || intents[0] === "navalBattle") return "attack";
  return "move";
};

/**
 * Add battle destinations to a unit's move-ring set.  A direct token click offers
 * both kinds at once; a destination that already offers a move becomes the
 * chooser's two-intent case rather than losing its move.  Mutates and returns
 * `targets`, which callers build fresh per selection.
 */
export const addCombatTargets = (
  targets: Map<SpaceId, DirectIntent[]>,
  intent: CombatIntent,
  combatTargets: readonly SpaceId[],
): Map<SpaceId, DirectIntent[]> => {
  for (const id of combatTargets) {
    const list = targets.get(id);
    if (list === undefined) targets.set(id, [intent]);
    else if (!list.includes(intent)) list.push(intent);
  }
  return targets;
};

/** A destination's friendly status, for the map's "would this be a move" tie-break. */
export const destinationIsFriendly = (G: ImperialElegyState, to: SpaceId, power: Power): boolean =>
  friendlySpace(G, to, power);
