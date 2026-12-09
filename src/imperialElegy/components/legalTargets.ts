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
  friendlySpace, isArmyKind, maneuverDestinationProblem, movementEndProblem, redeployLandPath,
} from "../engine/rules";
import {planNavalMove, specialRedeployPath} from "../engine/navalMovement";
import {planWartimeLandMove} from "../engine/wartimeMovement";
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
      if (G.phase === "wartime" && G.war !== null) return planWartimeLandMove(G, power, unit.id, to).ok;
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
    const plan = planNavalMove(G, power, from, to);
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
  // Outside the Great War, 12.15/16.1 move the seat's own counters only; a
  // 15.4 controlled minor has no move rings the engine would accept.
  if (!gwLadder && unit.owner !== input.power) return out;
  if (unit.naval) {
    for (const id of navalTargets(input)) add(id, "redeploy");
    return out;
  }
  if (!isArmyKind(unit.kind) && unit.kind !== "expeditionary" && unit.kind !== "eliteColonialEf"
    && unit.kind !== "zouave" && unit.kind !== "eliteCorps") {
    return out;
  }
  if (gwLadder && unit.owner !== "US" && unit.owner !== "IT") {
    for (const id of landTargets(input, "march")) add(id, "gwMarch");
    for (const id of landTargets(input, "rail")) add(id, "gwRail");
    return out;
  }
  for (const id of landTargets(input, "redeploy")) add(id, "redeploy");
  return out;
};

/** The ring a target earns: attack-capable as attack, rail-only as rail, else move. */
export const intentStyle = (intents: UnitIntent[]): "move" | "rail" | "choice" => {
  if (intents.length > 1) return "choice";
  if (intents[0] === "gwRail") return "rail";
  return "move";
};

/** A destination's friendly status, for the map's "would this be a move" tie-break. */
export const destinationIsFriendly = (G: ImperialElegyState, to: SpaceId, power: Power): boolean =>
  friendlySpace(G, to, power);
