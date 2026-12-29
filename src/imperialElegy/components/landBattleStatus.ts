/**
 * Whether a land battle can start, and why not. `engine/combat.ts#checkLandBattle` is the only
 * authority; the board once asked a weaker "is an adjacent unit a legal target?" and could ring
 * a target the engine then refused (trench marker from outside, unit deployed this impulse, GW
 * trench without a full-strength army). Everything here is pure, so the Orders row, War tab, map
 * rings and toast share one answer; wording is `actionAvailability.ts#landBattleBlockerText`,
 * keyed by `LandBattleBlocker`. Adjacency (15.2.6) is part of the engine gate too.
 */
import type {ImperialElegyState, Power, SpaceId} from "../types";
import {neighboursOf} from "../constant/spaces";
import {landBattleProblem, type LandBattleProblem} from "../engine/combat";
import {commandsAlliedMinor, gwAllyImpulseFor, hostileOwner, maneuverDestinationProblem, gwMajorOnPowerSide} from "../engine/rules";
import {gwActionAllowance, type GwImpulseReason} from "../engine/gwImpulse";
import {onMySide} from "./battleSides";

/** Why the land-battle control cannot start a battle.  `null` means it can. */
export type LandBattleBlocker =
  /** A battle (or its support/loss window) is still open. */
  | {code: "battle-in-progress"}
  /** A pending decision must be resolved first (a card choice, a loss, …). */
  | {code: "pending-decision"}
  /** No commanded non-naval unit in this space. */
  | {code: "no-commanded-land-unit"}
  /** 12.1/15.2/27.5: land battle is not on this phase's action list. */
  | {code: "wrong-phase"}
  /** Only during this seat's own impulse. */
  | {code: "not-your-turn"}
  /** Not enough CP in the impulse wallet / budget. */
  | {code: "needs-cp"; cp: number}
  /** The Great War impulse allowance refused (card bonus, action used, …). */
  | {code: "gw"; reason: GwImpulseReason}
  /** 15.2.3: the only units that could attack were deployed this impulse. */
  | {code: "attacker-deployed"}
  /** No adjacent space holds an enemy land unit or an enemy fort. */
  | {code: "no-enemy"}
  /** A foreign army or fort stands next door but 32.3 forbids attacking it; "no enemy" contradicted the map. */
  | {code: "foreign-not-belligerent"; space: SpaceId}
  /** The engine refused the best adjacent target, for this printed reason. */
  | {code: "engine"; problem: LandBattleProblem; space: SpaceId};

/** The inputs the row and the toast pass in, so both render the same answer. */
export interface LandBattleGate {
  /** The seat may act at all (own impulse, no pending decision, not a bot seat). */
  canAct: boolean;
  /** CP left in this impulse's wallet (the GW ladder reads its own budget). */
  cp: number;
  /** The Great War manifold: use the 27.1 allowance instead of the wallet. */
  gw: boolean;
}

/** A unit that may attack on this seat's behalf, before 15.2.3. */
const commandedForBattle = (G: ImperialElegyState, power: Power, unitId: string): boolean => {
  const unit = G.units[unitId];
  if (unit === undefined || unit.naval) return false;
  if (unit.owner === power) return true;
  // 15.4.1: Italian units attack during the Italian wartime impulse.
  if (unit.owner === "IT" && G.flags.italyImpulse === true && power === G.activePower) return true;
  // 26.3: the controller attacks with US/Italian units during their impulse; those
  // units may also join a player-launched battle on their side.
  const allyImpulse = gwAllyImpulseFor(G, power);
  if (allyImpulse !== null && unit.owner === allyImpulse) return true;
  if (gwMajorOnPowerSide(G, power, unit.owner)) return true;
  return commandsAlliedMinor(G, power, unit.owner);
};

/** The units in `space` that could attack, before 15.2.3 filters them. */
export const landBattleUnitsHere = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): string[] => (G.spaces[space]?.units ?? []).filter((id) => commandedForBattle(G, power, id));

/** A unit in `space` that this seat would fight there. */
const foreignForceHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  (G.spaces[space]?.units ?? []).some((id) => {
    const unit = G.units[id];
    return unit !== undefined && !unit.naval && hostileOwner(G, power, unit.owner, space);
  });

/**
 * A land unit in `space` belonging to nobody on this seat's side, even when 32.3 makes it
 * untouchable: `hostileOwner` answers "may I attack it", this answers "why no enemy?".
 */
const unalliedForceHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  (G.spaces[space]?.units ?? []).some((id) => {
    const unit = G.units[id];
    return unit !== undefined && !unit.naval && !onMySide(G, power, unit.owner, space);
  });

/** A fort in a neighbouring space that is not held by this seat's side. */
const foreignFortHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const fort = G.spaces[space]?.fort;
  if (fort === undefined || fort === null) return false;
  return !onMySide(G, power, fort.power, space);
};

/** The blocker every land-battle control shares: battle, phase, turn, budget, force (12.16/15.2.3). */
const sharedBlocker = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  phase: string,
  gate: LandBattleGate,
): LandBattleBlocker | null => {
  if (G.battle !== null) return {code: "battle-in-progress"};
  // A pending decision blocks every move the engine would refuse with `busy`; naming the impulse rule misleads.
  if (G.pending !== null) return {code: "pending-decision"};
  if (landBattleUnitsHere(G, power, space).length === 0) return {code: "no-commanded-land-unit"};
  if (gate.gw) {
    if (phase !== "gwManeuver") return {code: "wrong-phase"};
    const allowance = gwActionAllowance(G, power, "landBattle");
    return allowance.ok ? null : {code: "gw", reason: allowance.reason};
  }
  if (phase !== "action" && phase !== "wartime") return {code: "wrong-phase"};
  if (!gate.canAct) return {code: "not-your-turn"};
  if (gate.cp < 1) return {code: "needs-cp", cp: 1};
  return null;
};

/**
 * The adjacent spaces whose battle the engine would accept now. Same-space battles (12.16
 * rebels, 28.1.2 trench markers) are excluded: a self-ring reads as "click here to move".
 */
export const legalLandBattleTargets = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  phase: string,
): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const id of neighboursOf(from)) {
    if (G.spaces[id] === undefined) continue;
    // GW asks this before the battle gate; 32.5 refuses a rebel-held destination there too.
    if (phase === "gwManeuver" && maneuverDestinationProblem(G, power, {kind: "landBattle", to: id}) !== null) {
      continue;
    }
    if (landBattleProblem(G, power, from, id) === null) out.push(id);
  }
  return out;
};

/** The refusal priority over several adjacent targets, most specific first. */
const PROBLEM_PRIORITY: readonly LandBattleProblem[] = [
  "not-adjacent",
  "us-south",
  "trench-marker-from-outside",
  "gw-trench-needs-full-strength-army",
  "defender-not-a-belligerent",
  "no-defender",
  "no-attacker",
  "attackers-deployed-this-impulse",
  "attackers-gw-entry-locked",
  "same-space-needs-trench-or-rebels",
];

/** The target holding the highest-priority refusal, if any. */
const worstTargetBlocker = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  targets: readonly SpaceId[],
): LandBattleBlocker | null => {
  for (const problem of PROBLEM_PRIORITY) {
    for (const space of targets) {
      if (landBattleProblem(G, power, from, space) !== problem) continue;
      // 15.2.3 is a fact about the attacker, not the destination: naming the target misleads.
      return problem === "attackers-deployed-this-impulse"
        ? {code: "attacker-deployed"}
        : {code: "engine", problem, space};
    }
  }
  return null;
};

/** Why "Land battle here" is unavailable, or null when the row may run. */
export const landBattleBlocker = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  phase: string,
  gate: LandBattleGate,
): LandBattleBlocker | null => {
  const shared = sharedBlocker(G, power, space, phase, gate);
  if (shared !== null) return shared;
  const targets = neighboursOf(space).filter((id) => G.spaces[id] !== undefined);
  if (legalLandBattleTargets(G, power, space, phase).length > 0) return null;
  // 15.2.3 outranks the destination: a unit deployed this impulse cannot attack anything.
  const attackers = landBattleUnitsHere(G, power, space).map((id) => G.units[id]);
  if (attackers.length > 0 && attackers.every((unit) => unit.flags?.deployedThisImpulse === true)) {
    return {code: "attacker-deployed"};
  }
  if (!targets.some((id) => foreignForceHere(G, power, id) || foreignFortHere(G, power, id))) {
    // Something visible the rules forbid? Name the space; a neutral-held fort is the same 12.16 issue.
    const visible = targets.find((id) => unalliedForceHere(G, power, id) || foreignFortHere(G, power, id));
    return visible === undefined ? {code: "no-enemy"} : {code: "foreign-not-belligerent", space: visible};
  }
  return worstTargetBlocker(G, power, space, targets) ?? {code: "no-enemy"};
};

/**
 * Whether the garrison may attack the stack it shares the space with (12.16 rebels, 28.1.2
 * trench marker); `present` is false with no hostile land unit, so the row is not printed everywhere.
 */
export const sameSpaceBattle = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  phase: string,
  gate: LandBattleGate,
): {present: boolean; enabled: boolean; blocker: LandBattleBlocker | null} => {
  if (!foreignForceHere(G, power, space)) return {present: false, enabled: false, blocker: null};
  const shared = sharedBlocker(G, power, space, phase, gate);
  if (shared !== null) return {present: true, enabled: false, blocker: shared};
  const problem = landBattleProblem(G, power, space, space);
  const blocker: LandBattleBlocker | null = problem === null ? null : {code: "engine", problem, space};
  return {present: true, enabled: blocker === null, blocker};
};
