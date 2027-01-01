/** 18.3 / 18.3.1 / 18.3.2 land support legality and FP totals.  Lives outside
 * `combat.ts` so `combatCards.ts` (A062 Miscommunication) can query real support
 * candidates without a circular import. */
import type {BattleState, ImperialElegyState, Power, PowerOrMinor, SpaceId, Unit} from "../types";
import {connectionsOf, isNavalBox, neighboursOf, spaceLabel} from "../constant/spaces";
import {endlessSpaceSupport} from "./characteristics";
import {
  allied,
  brokenLoc,
  gwMajorOnPowerSide,
  isArmyKind,
  isMinorPowerOwner,
  isPower,
  italianBrokenLoc,
  landUnitsIn,
  liberationWarRebelsFriendlyTo,
  minorBrokenLoc,
  unitById,
} from "./rules";

/** Army counter FP (same scale as `combat.ts#unitFp`). */
export const unitSupportFp = (u: Unit): number => (u.steps >= 2 ? 2 : 1);

/** The player controlling the defending side, or null for a minor alone; a player defender/space/controlling ally counts, never the attacker. */
export const defenderSupportPower = (
  G: ImperialElegyState,
  battle: BattleState,
): Power | null => {
  if (battle.defender !== battle.attacker && isPower(battle.defender)) return battle.defender;
  const state = G.spaces[battle.to];
  if (!state) return null;
  if (isPower(state.control)) return state.control === battle.attacker ? null : state.control;
  if (isPower(state.ally)) return state.ally === battle.attacker ? null : state.ally;
  return null;
};

/** A defending side that has a player (or controlling ally) making choices. */
export const defenderHasPlayer = (G: ImperialElegyState, battle: BattleState): boolean =>
  defenderSupportPower(G, battle) !== null;

/** A unit supports only its own side; a minor-held space's defender is the minor (or its ally), never the attacker. */
const unitCanSupportSide = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
  space: SpaceId,
  unit: Unit,
): boolean => {
  const leader = side === "attacker" ? battle.attacker : defenderSupportPower(G, battle);
  // 26.3: US/Italian units may participate in a player-launched battle, including
  // as supporting armies, without spending the player's budget to command them.
  if (gwMajorOnPowerSide(G, battle.attacker, unit.owner)) {
    if (side === "attacker") return true;
    return leader !== null && gwMajorOnPowerSide(G, leader, unit.owner);
  }
  if (isPower(unit.owner)) {
    if (side === "attacker") {
      return unit.owner === battle.attacker || allied(G, unit.owner, battle.attacker);
    }
    if (leader === null || unit.owner === battle.attacker) return false;
    return unit.owner === leader || allied(G, unit.owner, leader);
  }
  // 21.2: rebels may support a liberation attacker only when they are friendly
  // to that attacker (13.1.1); otherwise they are enemies to every embattled player.
  if (unit.kind === "rebelArmy" || String(unit.owner).startsWith("REBEL:")) {
    return side === "attacker" && liberationWarRebelsFriendlyTo(G, battle.attacker, space);
  }
  const controller = G.spaces[space]?.ally ?? null;
  if (side === "attacker") return controller === battle.attacker;
  if (leader === null) {
    // A minor defending alone can only be supported by other non-player units in
    // independent (non-player-controlled) spaces.
    return controller === null;
  }
  // A minor-led defense may be supported by other minors' armies (halved unless
  // they belong to the defending minor); a player-led one only by that player's.
  if (battle.notes.includes("minorDefender") && controller === null) return true;
  return controller === leader;
};

/** The "same power" for the 18.3.2 half-support rule: for a minor-led defense the defending minor, so others are halved. */
const supportLeader = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): string | null => {
  if (side === "attacker") return battle.attacker;
  if (battle.notes.includes("minorDefender")) {
    const control = G.spaces[battle.to]?.control;
    if (control && !isPower(control)) return control;
    const minor = battle.mainDefense
      .map((id) => unitById(G, id))
      .find((unit): unit is Unit => Boolean(unit) && !isPower(unit!.owner));
    if (minor) return minor.owner;
  }
  return battle.defender;
};

/** One side's committed support spaces (maximum two, never a duplicate). */
export const committedSupport = (
  battle: BattleState,
  side: "attacker" | "defender",
): {space: SpaceId; units: string[]; fp: number}[] =>
  side === "attacker" ? battle.supportAttack : battle.supportDefense;

export const MAX_SUPPORT_SPACES = 2;

/** 5.6.2 (3): a broken LoC forbids support; 5.6.1/5.6.2 trace minor armies too, while rebels/US/Italian units keep their behaviour. */
const locBlocksSupport = (G: ImperialElegyState, space: SpaceId, unit: Unit): boolean => {
  if (G.war === null && !G.gw?.active) return false;
  if (isPower(unit.owner)) return brokenLoc(G, unit.owner, space);
  if (isMinorPowerOwner(unit.owner)) return minorBrokenLoc(G, unit.owner, space);
  // 5.6.1 Italian Exception: a unified Italy's armies follow the player LoC
  // rules, so a broken Italian LoC forbids their support too.
  if (unit.owner === "IT") return italianBrokenLoc(G, space);
  return false;
};

export const supportCandidates = (G: ImperialElegyState, _power: Power, battle: BattleState, side: "attacker" | "defender"): {space: SpaceId; units: string[]; fp: number}[] => {
  const out: {space: SpaceId; units: string[]; fp: number}[] = [];
  // A062 can deny support from a space for the rest of the battle.
  const denied = new Set(battle.supportDenied ?? []);
  // 18.3.1: armies adjacent to BOTH battle spaces may all support; those adjacent
  // to only one provide a single army.  Red (`severe`) connections never support.
  const leader = supportLeader(G, battle, side);
  // RU Endless Space (33.5): support into or out of a Russian home space is
  // halved.  The characteristic helper owns the from/to space check.
  const endlessSpace = endlessSpaceSupport(G, [battle.from, battle.to]);
  // 19.10.1: in an amphibious assault the attacker's space is the naval box,
  // so only armies adjacent to the defended port can support.  Otherwise 18.3
  // allows support from armies adjacent to the main attack and/or main defense,
  // i.e. the union of both battle spaces' neighbours.
  const candidateSpaces = battle.amphibious && side === "attacker"
    ? neighboursOf(battle.to)
    : [...new Set([...neighboursOf(battle.from), ...neighboursOf(battle.to)])];
  for (const adjacent of candidateSpaces) {
    if (adjacent === battle.from || adjacent === battle.to) continue;
    if (isNavalBox(adjacent)) continue;
    if (denied.has(adjacent)) continue;
    const units = landUnitsIn(G, adjacent).filter(
      (u) =>
        isArmyKind(u.kind) &&
        // 15.2.3: an army placed by deploy reserves cannot support that impulse.
        u.flags?.deployedThisImpulse !== true &&
        // 5.6.2: a broken LoC forbids support.
        !locBlocksSupport(G, adjacent, u) &&
        unitCanSupportSide(G, battle, side, adjacent, u),
    );
    if (units.length === 0) continue;
    // 18.3.1: a space linked only by red/severe connections cannot support at
    // all; a sea link is not a land support route either.
    const landLinks = connectionsOf(adjacent)
      .map((c) => ({to: c.a === adjacent ? c.b : c.a, type: c.type}))
      .filter((link) => link.to === battle.from || link.to === battle.to)
      .filter((link) => link.type !== "sea" && link.type !== "severe");
    if (landLinks.length === 0) continue;
    let adjFrom = landLinks.some((link) => link.to === battle.from);
    let adjTo = landLinks.some((link) => link.to === battle.to);
    if (!adjFrom && !adjTo) continue;
    // GW trench battle (28.1.3): all units supporting a trench battle are
    // automatically adjacent to both sides because they share the space, so the
    // auto-adjacency applies only when from === to; the halving itself stays on
    // the supporting space's own marker for every battle (28.1.3/18.3.2).
    const supportingTrench =
      Boolean(G.gw?.active) &&
      !battle.notes.includes("cancelTrenches") &&
      Boolean(G.spaces[adjacent]?.trench);
    if (supportingTrench && battle.from === battle.to) {
      adjFrom = true;
      adjTo = true;
    }
    const allowed = battle.amphibious && side === "attacker" ? 1 : adjFrom && adjTo ? units.length : 1;
    const selected = units.slice(0, allowed);
    // Half support conditions (18.3.2): a space whose usable links are ALL
    // difficult halves every army there; different-power armies are judged per
    // army.  Each army is halved at most once, and 18.3.3/4.1.1 round the
    // total half-values of the stack up once rather than per army.
    const spaceHalved =
      (landLinks.length > 0 && landLinks.every((link) => link.type === "difficult")) ||
      endlessSpace.halvesSupport ||
      supportingTrench;
    const doubledFp = selected.reduce((sum, unit) => {
      const half = spaceHalved || (leader !== null && unit.owner !== leader);
      return sum + unitSupportFp(unit) * (half ? 1 : 2);
    }, 0);
    const fp = Math.ceil(doubledFp / 2);
    out.push({space: adjacent, units: selected.map((u) => u.id), fp});
  }
  return out;
};

/** Candidates still committable: at most two spaces, never a duplicate; used for the options and to validate `chooseSupport`. */
export const availableSupportCandidates = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
  side: "attacker" | "defender",
): {space: SpaceId; units: string[]; fp: number}[] => {
  const committed = committedSupport(battle, side);
  if (committed.length >= MAX_SUPPORT_SPACES) return [];
  const used = new Set(committed.map((entry) => entry.space));
  return supportCandidates(G, power, battle, side).filter((entry) => !used.has(entry.space));
};

