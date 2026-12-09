/** Elite bonus (A078, A080, A091, 5.1.6 Zouave): the printed +1 is a *choice*, and committing it triggers auto-elimination against a non-rebel army. */
import type {BattleState, ImperialElegyState, Power, Unit} from "../types";

/** The printed kinds carrying the optional bonus; 5.1.6's Zouave "functions identically to elite colonial EFs", so it carries A078's clause. */
export type EliteBonusKind = "eliteCorps" | "eliteColonialEf" | "zouave";

export const isEliteBonusKind = (kind: string): kind is EliteBonusKind =>
  kind === "eliteCorps" || kind === "eliteColonialEf" || kind === "zouave";

/** The printed bonus these units may contribute once committed. */
export const ELITE_COMBAT_BONUS = 1;

/** Does the side's main force contain a committable elite unit?  Support-only units do not qualify ("in a land battle"). */
export const eliteBonusCandidates = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): Unit[] => {
  if (battle.kind !== "land") return [];
  // 28.0: GW combat follows the same rules below the printed exceptions, and
  // 18.1 keeps the elite step with 27.5.3 selling ECs, so the bonus applies there.
  const ids = side === "attacker" ? battle.mainAttack : battle.mainDefense;
  return ids
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => unit !== undefined && isEliteBonusKind(unit.kind) && unit.steps > 0);
};

/** The opposing main force is a non-rebel army, the printed condition for auto-elimination; rebels leave the elite unit intact. */
export const opponentIsNonRebelArmy = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): boolean => {
  const ids = side === "attacker" ? battle.mainDefense : battle.mainAttack;
  const opponents = ids.map((id) => G.units[id]).filter((unit): unit is Unit => unit !== undefined);
  if (opponents.length === 0) return false;
  return opponents.every((unit) => unit.kind !== "rebelArmy");
};

/** Committed elite unit ids for one side (recorded when the decision resolves). */
export const committedEliteIds = (
  battle: BattleState,
  side: "attacker" | "defender",
): string[] => (side === "attacker" ? battle.eliteBonusAttack : battle.eliteBonusDefense) ?? [];

/** The committed elite kinds, recorded at commit time so the end-of-battle destruction still knows its targets. */
export const committedEliteKinds = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): string[] => {
  const recorded = side === "attacker" ? battle.eliteBonusKinds?.attacker : battle.eliteBonusKinds?.defender;
  if (recorded !== undefined) return recorded;
  return committedEliteIds(battle, side).map((id) => G.units[id]?.kind ?? "");
};

/** The committed elite owners, recorded so the destruction can be attributed once the counter is gone. */
export const committedEliteOwners = (
  battle: BattleState,
  side: "attacker" | "defender",
): string[] => {
  const recorded = side === "attacker" ? battle.eliteBonusOwners?.attacker : battle.eliteBonusOwners?.defender;
  return recorded ?? [];
};

/** A078 / 5.1.6: the elite colonial EF and Zouave always carry the clause; A080/A091 add it to ECs only in effect (5.3.1/18.6.2). */
const eliteKindAutoDestroys = (G: ImperialElegyState, kind: string): boolean =>
  kind === "eliteColonialEf"
  || kind === "zouave"
  || (kind === "eliteCorps" && (G.persistent.machineGuns === true || G.persistent.hydraulicRecoil === true));

/** The bonus actually applied to a side, for the BDRM total and the log. */
export const eliteBonusDrm = (
  battle: BattleState,
  side: "attacker" | "defender",
): number => committedEliteIds(battle, side).length * ELITE_COMBAT_BONUS;

/**
 * True when committing the bonus must destroy the elite unit(s) — the rule needs a
 * non-rebel opponent.  Recorded at commit time (`eliteBonusVsRebel`), since step
 * losses may have emptied the force by the time the battle ends.
 */
export const eliteBonusDestroys = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): boolean => {
  if (committedEliteIds(battle, side).length === 0) return false;
  // 5.3.1/18.6.2: an ordinary EC keeps its counter until Machine Guns or Hydraulic
  // Recoil is in effect; A078's elite colonial EF (and 5.1.6's Zouave) always.
  if (!committedEliteKinds(G, battle, side).some((kind) => eliteKindAutoDestroys(G, kind))) return false;
  const recorded = side === "attacker" ? battle.eliteBonusVsRebel?.attacker : battle.eliteBonusVsRebel?.defender;
  if (recorded !== undefined) return recorded === false;
  return opponentIsNonRebelArmy(G, battle, side);
};

/** Whether a specific committed unit's counter is destroyed by the clause. */
export const eliteUnitAutoDestroys = (G: ImperialElegyState, kind: string): boolean =>
  eliteKindAutoDestroys(G, kind);

/** Which power decides whether to commit this side's elite bonus. */
export const eliteDecisionPower = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): Power | null => {
  if (side === "attacker") return battle.attacker;
  // A minor defending alone never owns a prompt; mirror the ordinary defender
  // window helpers.
  const defender = battle.defender;
  if (defender && G.powers[defender] && defender !== battle.attacker) return defender;
  return null;
};
