/**
 * Whether a naval battle can start, and why not — the same shape as
 * `landBattleStatus.ts`, which the land row already uses.
 *
 * The engine gate (`beginNavalBattle`) refuses only "no ship of mine can
 * attack"; the rest of the question was asked by the board with a weaker test:
 * the Orders row looked only at "is an enemy fleet adjacent" (it ignored the
 * phase, the turn and CP, so it was clickable at 0 CP and the click then
 * cancelled in silence), the map ringed neighbours with a locally written
 * hostility check, and the refusal toast had a copy of the GW/CP logic.
 *
 * Here the row, the rings and the toast read one answer.  The reachability
 * gates (a strait crossing needs a decision, 3.4.1) are deliberately *not* a
 * blocker: that is a prompt the move raises, not a refusal, and hiding the
 * target would hide a legal battle.
 *
 * Engine unchanged: `beginNavalBattle` still owns the forces, and 19.0's
 * "ending in a space with enemy ships is a battle" is the target test below.
 */
import type {ImperialElegyState, Power, SpaceId} from "../types";
import {neighboursOf} from "../constant/spaces";
import {
  commandsAlliedMinor,
  gwAllyImpulseFor,
  hostileOwner,
  navalUnitsIn,
} from "../engine/rules";
import {gwActionAllowance, type GwImpulseReason} from "../engine/gwImpulse";
import {onMySide} from "./battleSides";

/** Why the naval-battle control cannot start a battle.  `null` means it can. */
export type NavalBattleBlocker =
  /** A battle (or its support/loss window) is still open. */
  | {code: "battle-in-progress"}
  /** A pending decision must be resolved first. */
  | {code: "pending-decision"}
  /** No commanded naval unit in this space. */
  | {code: "no-commanded-naval-unit"}
  /** 12.1/15.2/27.5: naval battle is not on this phase's action list. */
  | {code: "wrong-phase"}
  /** Only during this seat's own impulse. */
  | {code: "not-your-turn"}
  /** Not enough CP in the impulse wallet / budget. */
  | {code: "needs-cp"; cp: number}
  /** The Great War impulse allowance refused (card bonus, action used, …). */
  | {code: "gw"; reason: GwImpulseReason}
  /** No adjacent space holds an enemy fleet. */
  | {code: "no-enemy-fleet"}
  /**
   * A foreign fleet stands next door, but the rules do not let this seat attack
   * it (an undeclared power, 32.3's Great War neutral).  Saying "no enemy
   * fleet" here contradicted what the player could see on the map.
   */
  | {code: "foreign-not-belligerent"; space: SpaceId};

/** The inputs the row and the toast pass in, so both render the same answer. */
export interface NavalBattleGate {
  /** The seat may act at all (own impulse, no pending decision, not a bot seat). */
  canAct: boolean;
  /** CP left in this impulse's wallet (the GW ladder reads its own budget). */
  cp: number;
  /** The Great War manifold: use the 27.1 allowance instead of the wallet. */
  gw: boolean;
}

/** A naval unit in `space` that this seat would send into battle. */
const commandedForBattle = (G: ImperialElegyState, power: Power, unitId: string): boolean => {
  const unit = G.units[unitId];
  if (unit === undefined || !unit.naval) return false;
  if (unit.owner === power) return true;
  // 26.3: during a US/Italian impulse the controller attacks with that major.
  const allyImpulse = gwAllyImpulseFor(G, power);
  if (allyImpulse !== null) return unit.owner === allyImpulse;
  // 15.4: a controlled minor's ordinary fleet counters fight for its controller.
  return commandsAlliedMinor(G, power, unit.owner);
};

/** The ships in `space` this seat could attack with (the engine's own filter). */
export const navalBattleUnitsHere = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): string[] => (G.spaces[space]?.units ?? []).filter((id) => commandedForBattle(G, power, id));

/** A fleet in `space` that this seat would fight there (the engine's defender test). */
const hostileFleetHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  navalUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner));

/** A fleet in `space` that is visibly not on this seat's side (see `onMySide`). */
const unalliedFleetHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  navalUnitsIn(G, space).some((unit) => !onMySide(G, power, unit.owner, space));

/**
 * The adjacent spaces whose naval battle the engine would accept right now:
 * a neighbour holding a hostile fleet (19.0 makes that a contact battle).
 *
 * Same-box battles are not listed: two hostile fleets in one box are resolved
 * by 15.1 at the start of the maneuver, never by an "attack here" ring.
 */
export const legalNavalBattleTargets = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
): SpaceId[] =>
  neighboursOf(from).filter(
    (id) => G.spaces[id] !== undefined && hostileFleetHere(G, power, id),
  );

/**
 * The blocker every naval-battle control shares: a pending battle, the phase,
 * the turn and the budget.
 */
const sharedBlocker = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  phase: string,
  gate: NavalBattleGate,
): NavalBattleBlocker | null => {
  if (G.battle !== null) return {code: "battle-in-progress"};
  if (G.pending !== null) return {code: "pending-decision"};
  if (navalBattleUnitsHere(G, power, space).length === 0) return {code: "no-commanded-naval-unit"};
  if (gate.gw) {
    if (phase !== "gwManeuver") return {code: "wrong-phase"};
    const allowance = gwActionAllowance(G, power, "naval");
    return allowance.ok ? null : {code: "gw", reason: allowance.reason};
  }
  if (phase !== "action" && phase !== "wartime") return {code: "wrong-phase"};
  if (!gate.canAct) return {code: "not-your-turn"};
  if (gate.cp < 1) return {code: "needs-cp", cp: 1};
  return null;
};

/** Why "Naval battle here" is unavailable, or null when the row may run. */
export const navalBattleBlocker = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  phase: string,
  gate: NavalBattleGate,
): NavalBattleBlocker | null => {
  const shared = sharedBlocker(G, power, space, phase, gate);
  if (shared !== null) return shared;
  if (legalNavalBattleTargets(G, power, space).length > 0) return null;
  const targets = neighboursOf(space).filter((id) => G.spaces[id] !== undefined);
  // Nothing attackable — but is there a fleet the player can see and the rules
  // forbid?  Name its space rather than claim the sea is empty.
  const visible = targets.find((id) => unalliedFleetHere(G, power, id));
  return visible === undefined ? {code: "no-enemy-fleet"} : {code: "foreign-not-belligerent", space: visible};
};
