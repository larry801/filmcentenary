import {Ctx} from "boardgame.io";
import {BattleDrmBreakdown, BattleReport, BattleState, ImperialElegyState, NavalTransitState, PendingDecision, Power, PowerOrMinor, POWERS, SpaceId, Unit} from "../types";
import {SPACES, connectionBetween, connectionsOf, isNavalBox, neighboursOf, portBoxes, spaceLabel} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {endlessSpaceSupport, landBattleModifier, settleCulturalSymbolLoss} from "./characteristics";
import {battleDrmRecords, recordBattleDrm} from "./battleDrm";
import {
  allied,
  gwEntryLocked,
  gwSideOfPower,
  gwMajorOnPowerSide,
  ownerFriendlyTo,
  atWar,
  brokenLoc,
  die,
  gwAllyImpulseFor,
  hostileOwner,
  isArmyKind,
  isEliteKind,
  isKeySpace,
  isNavalKind,
  isPower,
  isMinorPowerOwner,
  italianBrokenLoc,
  landStackingLimit,
  landUnitsIn,
  legalLandBattleTarget,
  liberationWarRebelsFriendlyTo,
  log,
  minorBrokenLoc,
  minorController,
  minorUpkeepPower,
  movementEndProblem,
  navalUnitsIn,
  spaceHostileTo,
  PORT_NAVAL_LIMIT,
  unitById,
  unitsIn,
  recordOccupation,
  recomputeTracks,
  refreshPowerProjection,
  changeStability,
  resolveCapitalSurrenders,
  commandsAlliedMinor,
  eliminateAloneEliteUnits,
} from "./rules";
import {decision, openDecision, option} from "./pending";
import {d6AtLeast, needText} from "./diceOdds";
import {unitKindLabel} from "./unitKind";
import {
  crossesHostileGibraltar,
  isEuropeanWaterNavalSpace,
  navalMoveAllies,
  openNavalContinuationDecision,
  planNavalMove,
} from "./navalMovement";
import {CARD_BY_ID, cardById, discardCard, drawCards} from "./deck";
import {damageUnit, navalDisplacementTarget, removeUnit, settleIndiaOccupation, sweepBoxerDisplacement} from "./effects";
import {removesAfterEvent} from "./playability";
import {
  ELITE_COMBAT_BONUS,
  eliteBonusCandidates,
  eliteBonusDestroys,
  eliteBonusDrm,
  committedEliteIds,
  committedEliteKinds,
  committedEliteOwners,
  eliteUnitAutoDestroys,
  opponentIsNonRebelArmy,
  eliteDecisionPower,
} from "./eliteBonus";
import {applyGwMajorDecisiveDefeat, forceLeader, forceLeaderFromOwners, syncItalianHomeKeys, usSouthForceRefusal} from "./gwMajors";
import {
  COMBAT_CARD_BY_ID,
  a043DiscardCostCards,
  applyCombatCardModeToBattle,
  applyCombatCardToBattle,
  availableCombatCardModes,
  availableCombatCards,
  canPlayA043FromDiscard,
  combatCardModes,
  isCombatCardId,
  placeGwCombatCardFaceDown,
  removeGwCombatCardInFront,
  supportDenySpaces,
} from "./combatCards";
import type {CombatCardMode} from "./combatCards";
import {applyGwKeyCapture, checkGwVictory, keyHolder} from "./greatWar";
import {battleStart, BattleContinuation, reviewBattle} from "./settlement";

export {supportDenySpaces} from "./combatCards";

/** 28.1.1 trench-battle marker statuses. */
export type TrenchStatus = "attacker" | "deadlock" | "defender";

/** Rule 28.1.1: a win shifts the trench marker toward the winner; forcing the advantaged side back is a deadlock. */
export const nextTrenchStatus = (
  current: TrenchStatus,
  winner: "attacker" | "defender",
): TrenchStatus => {
  if (winner === "attacker") return current === "defender" ? "deadlock" : "attacker";
  return current === "attacker" ? "deadlock" : "defender";
};

/** 28.1.1: only an attack by an advantaged side already in the space forces the other side out. */
const winsAdvantagedTrenchAttack = (status: TrenchStatus | undefined, winner: "attacker" | "defender"): boolean =>
  (winner === "attacker" && status === "attacker") ||
  (winner === "defender" && status === "defender");

/**
 * 28.1.1's roles are fixed when the marker is placed: the Defender is the power(s)
 * that held the space, the Attacker is the power(s) that attacked into it.  Either
 * side may launch attacks afterwards, so a battle-relative winner must be mapped
 * back onto those printed roles before the marker is read or shifted.
 */
const trenchWinnerRole = (
  G: ImperialElegyState,
  battle: BattleState,
  winner: "attacker" | "defender",
): "attacker" | "defender" => {
  const printedAttacker = G.spaces[battle.to]?.trench?.attacker;
  // A save or fixture written before the role was recorded keeps the old reading.
  if (!printedAttacker) return winner;
  const sameSide = printedAttacker === battle.attacker ||
    (gwSideOfPower(G, printedAttacker) !== null &&
      gwSideOfPower(G, printedAttacker) === gwSideOfPower(G, battle.attacker));
  return (winner === "attacker") === sameSide ? "attacker" : "defender";
};

/**
 * Place / update the 28.1.1 trench battle marker on a space.  `attacker` records
 * the printed Attacker when the marker is created; an update that omits it (the
 * intra-space battles) keeps the role already on the marker.
 */
export const setTrenchBattleMarker = (
  G: ImperialElegyState,
  space: SpaceId,
  status: TrenchStatus,
  turn: number,
  attacker?: Power,
): void => {
  if (!G.spaces[space]) return;
  const prior = G.spaces[space].trench;
  const printedAttacker = attacker ?? prior?.attacker;
  G.spaces[space].trench = printedAttacker === undefined
    ? {status, turn}
    : {status, turn, attacker: printedAttacker};
  G.spaces[space].trenchLine = true;
  if (G.gw) G.gw.trenches[space] = status;
};

/** Remove a trench battle marker (the 28.1.1 terrain remains). */
export const clearTrenchBattleMarker = (G: ImperialElegyState, space: SpaceId): void => {
  if (!G.spaces[space]) return;
  G.spaces[space].trench = null;
  if (G.gw) delete G.gw.trenches[space];
};

/** 28.1.5: when one side vacates a trench battle space the marker is removed and the other occupies it; true when removed. */
export const pruneTrenchBattle = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state || !state.trench) return false;
  // Map every unit to the side it fights for: player units to their power, minor
  // units to their controlling ally (or their own minor power).
  const sides = [...new Set(
    landUnitsIn(G, space)
      .filter((unit) => unit.steps > 0)
      .map((unit) => {
        if (isPower(unit.owner)) return unit.owner as string;
        if (isPower(state.ally)) return String(state.ally);
        return `minor:${unit.owner}`;
      }),
  )];
  const playerSides = sides.filter((side): side is Power => isPower(side));
  let contested = false;
  if (playerSides.length >= 2) {
    contested = playerSides.some((power) => atWar(G, playerSides[0], power));
  } else if (playerSides.length === 1) {
    contested = sides.length > 1;
  } else {
    contested = sides.length >= 2;
  }
  if (contested) return false;
  clearTrenchBattleMarker(G, space);
  if (playerSides.length === 1) {
    state.occupiedBy = playerSides[0];
    // 33.3 Cultural Symbol: this direct marker write can occupy Paris (or close a
    // liberation) outside the decision layer, so settle the episode here.
    if (space === "paris") settleCulturalSymbolLoss(G);
  }
  log(G, playerSides[0], "trenchBattleLifted", {space});
  return true;
};

export interface CrtResult {
  attackerLosses: number;
  defenderLosses: number;
  victor: "attacker" | "defender";
  decisive: boolean;
  star: boolean;
  doubleStar: boolean;
}

/** Combat Results Table (18.4). */
export const crt = (differential: number): CrtResult => {
  if (differential >= 4) return {attackerLosses: 0, defenderLosses: 2, victor: "attacker", decisive: true, star: true, doubleStar: false};
  if (differential === 3) return {attackerLosses: 1, defenderLosses: 2, victor: "attacker", decisive: false, star: true, doubleStar: false};
  if (differential === 2) return {attackerLosses: 1, defenderLosses: 1, victor: "attacker", decisive: false, star: true, doubleStar: false};
  if (differential >= 0) return {attackerLosses: 1, defenderLosses: 1, victor: "attacker", decisive: false, star: false, doubleStar: true};
  if (differential === -1) return {attackerLosses: 1, defenderLosses: 1, victor: "defender", decisive: false, star: false, doubleStar: true};
  if (differential === -2) return {attackerLosses: 1, defenderLosses: 1, victor: "defender", decisive: false, star: true, doubleStar: false};
  if (differential === -3) return {attackerLosses: 2, defenderLosses: 1, victor: "defender", decisive: false, star: true, doubleStar: false};
  return {attackerLosses: 2, defenderLosses: 0, victor: "defender", decisive: true, star: true, doubleStar: false};
};

export const unitFp = (u: Unit, opponentHasDreadnought = false, versusEf = false): number => {
  if (u.kind === "army" || u.kind === "reserveArmy" || u.kind === "minorArmy" || u.kind === "italianArmy" || u.kind === "usArmy") {
    return u.steps >= 2 ? 2 : 1;
  }
  if (u.kind === "rebelArmy") return u.steps >= 2 ? 2 : 1;
  if (u.kind === "eliteCorps" || u.kind === "zouave" || u.kind === "eliteColonialEf") return 0;
  if (u.kind === "expeditionary") return versusEf ? 2 : 0;
  if (u.kind === "squadron") {
    const base = u.steps >= 2 ? 2 : 1;
    // 4.1.1/5.2.1/12.4: stacks halve the total squadron FP and round up once;
    // `unitFp` only answers for a single counter, while `battleFpTotals` sums the
    // unhalved squadron bases first.  A lone reduced squadron is still 1 FP.
    return opponentHasDreadnought ? Math.ceil(base / 2) : base;
  }
  if (u.kind === "dreadnought") return u.steps >= 2 ? 3 : 2;
  return 0;
};

const isReducedOnly = (units: Unit[]): boolean =>
  units.filter((u) => isArmyKind(u.kind) || isNavalKind(u.kind)).every((u) => u.steps <= 1);

const stabilityDrm = (G: ImperialElegyState, power: Power): number => {
  const p = G.powers[power];
  const def = POWER_DEFS[power];
  if (!p || !def) return 0;
  const table = def.stability;
  const effect = table[Math.max(0, Math.min(table.length - 1, p.stability))];
  return effect?.bm ?? 0;
};

/** 18.2.1: a main force with Arab armies reads the printed `abm` column, the worse of the two values covering a mixed stack. */
const stabilityDrmForForce = (G: ImperialElegyState, power: Power, unitIds: readonly string[]): number => {
  const p = G.powers[power];
  const def = POWER_DEFS[power];
  if (!p || !def) return 0;
  const table = def.stability;
  const effect = table[Math.max(0, Math.min(table.length - 1, p.stability))];
  const bm = effect?.bm ?? 0;
  const hasArab = unitIds.some((id) => {
    const unit = unitById(G, id);
    return unit !== undefined && unit.owner === power && unit.flags?.arab === true;
  });
  if (!hasArab || effect?.abm === undefined) return bm;
  return Math.min(bm, effect.abm);
};

/** 27.5: at zero manpower a player is exhausted: permanent -1 on land and naval battles for the rest of the GW (GW-only guard). */
export const manpowerExhausted = (G: ImperialElegyState, power: Power): boolean =>
  G.gw?.active === true && isPower(power) && (G.powers[power]?.manpower ?? 0) <= 0;

/** The player controlling the defending side, or null for a minor alone; a player defender/space/controlling ally counts, never the attacker. */
export const defenderSupportPower = (
  G: ImperialElegyState,
  battle: BattleState,
): Power | null => {
  // Trust the recorded main defender first: scanning the space would also pick up
  // a neutral/allied bystander that is not part of the main defense force.
  //
  // It must still be an actual *player*: a unified Italy fighting alone uses "IT",
  // which is not a seat, and returning it opened a `combatLosses` decision nobody
  // could answer, deadlocking the game.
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
      return sum + unitFp(unit) * (half ? 1 : 2);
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

const openSupportWindow = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  side: "attacker" | "defender",
  power: Power,
): boolean => {
  const candidates = availableSupportCandidates(G, power, battle, side);
  if (candidates.length === 0) return false;
  openDecision(G, ctx, decision(
    "combatSupport",
    power,
    side === "attacker"
      ? "Declare attacking support or pass"
      : "Declare defending support or pass",
    candidates.map((s) => ({
      id: s.space,
      label: `${spaceLabel(s.space, "en")} (+${s.fp} FP)`,
      labelZh: `${spaceLabel(s.space, "zh_CN")}（+${s.fp} FP）`,
    }))
      .concat([{id: "done", label: "No more support", labelZh: "不再支援"}]),
    {battle: true, supportSide: side},
  ));
  return true;
};

/** Recompute committed support FPs after GW-03/GW-04 cancel trenches: the stored `fp` still includes the removed halving. */
export const recomputeBattleSupport = (G: ImperialElegyState, battle: BattleState): void => {
  const unitFpOf = (id: string): number => {
    const unit = unitById(G, id);
    return unit ? unitFp(unit) : 0;
  };
  for (const side of ["attacker", "defender"] as const) {
    const power = side === "attacker"
      ? battle.attacker
      : defenderSupportPower(G, battle) ?? battle.attacker;
    const entries = side === "attacker" ? battle.supportAttack : battle.supportDefense;
    if (entries.length === 0) continue;
    const candidates = supportCandidates(G, power, battle, side);
    for (const entry of entries) {
      const candidate = candidates.find((item) => item.space === entry.space);
      // Restore the full FP of every army already allowed to support: the committed
      // `units` stay authoritative, since GW-03 cancels the trench restrictions
      // rather than retroactively reducing a declared support space.
      const ids = entry.units.length > 0 ? entry.units : candidate?.units ?? [];
      const full = ids.reduce((sum, id) => sum + unitFpOf(id), 0);
      if (!candidate) {
        entry.fp = full;
        continue;
      }
      const candidateFull = candidate.units.reduce((sum, id) => sum + unitFpOf(id), 0);
      // The candidate's fp/full ratio carries any remaining half condition
      // (different power, difficult-only link, Endless Space) minus the trench halving.
      const ratio = candidateFull > 0 ? candidate.fp / candidateFull : 1;
      entry.fp = Math.ceil(full * ratio);
    }
  }
};

/** 12.8 / 15.4: allied-minor command lives in `rules.ts` so battle, march/rail and GW maneuvers agree. */
export {commandsAlliedMinor};

/** Why a land battle cannot start, or null; codes are worded in `components/actionAvailability.ts`. */
export type LandBattleProblem =
  /** 15.2.6: the defending space must be adjacent to the attacking space (except the same-space rebel/trench cases). */
  | "not-adjacent"
  /** 32.1: a non-US attack would put units in the one space reserved for the US. */
  | "us-south"
  /** 15.2.3: every unit that could attack in `from` was deployed this impulse. */
  | "attackers-deployed-this-impulse"
  /** GW-01: every unit that could attack entered the GW and is frozen until after the active player's next impulse. */
  | "attackers-gw-entry-locked"
  /** No commanded land unit in `from` could attack at all. */
  | "no-attacker"
  /** The target holds no enemy land unit and no defence fort. */
  | "no-defender"
  /** 12.16/13.4: the defender (or the fort's holder) has not been declared on. */
  | "defender-not-a-belligerent"
  /** 28.1.2: a trench battle marker space is attacked only from inside it. */
  | "trench-marker-from-outside"
  /** 12.16/28.1.2: a same-space attack needs the marker or a rebel-only defence. */
  | "same-space-needs-trench-or-rebels"
  /** 28.1: attacking a trench space needs a full-strength army in the force. */
  | "gw-trench-needs-full-strength-army";

export type LandBattleCheck =
  | {ok: true; attackUnits: Unit[]; defendUnits: Unit[]; trenchTerrain: boolean}
  | {ok: false; problem: LandBattleProblem};

/** The units and legality gate of `beginLandBattle`, with a reason per refusal; null exactly when the battle is refused. */
export const checkLandBattle = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
): LandBattleCheck => {
  const deny = (problem: LandBattleProblem): LandBattleCheck => ({ok: false, problem});
  // 15.2.6: a land battle attacks from one space into an adjacent one.  Sea
  // links only count for amphibious assaults from a naval box (19.10); the
  // same-space rebel/trench cases are validated below.
  if (from !== to) {
    const link = connectionBetween(from, to);
    if (!link || (link.type === "sea" && !isNavalBox(from) && !isNavalBox(to))) {
      return deny("not-adjacent");
    }
  }
  const allyImpulse = gwAllyImpulseFor(G, actor);
  // Owner filter first, then 15.2.3, so the panel can tell "nothing to attack
  // with" from "everything deployed this impulse".
  const candidates = landUnitsIn(G, from).filter((u) =>
    // 26.3: "Players may not conduct actions with US or Italian units with CP from their
    // personal war budget" is the other half of the same sentence — the US/Italian slot is
    // that major's own impulse, so only its units fight on its budget (the seat's armies
    // and its controlled minors wait).  During a player's own impulse the major's units
    // may still join a player-launched battle.
    allyImpulse !== null
      ? u.owner === allyImpulse
      : u.owner === actor ||
        // 15.4.1: Italian units attack during the Italian wartime impulse.
        (u.owner === "IT" && G.flags.italyImpulse === true && actor === G.activePower) ||
        gwMajorOnPowerSide(G, actor, u.owner) ||
        commandsAlliedMinor(G, actor, u.owner),
  );
  if (candidates.length === 0) return deny("no-attacker");
  // 15.2.3: a unit deployed this impulse cannot attack.
  const notDeployed = candidates.filter((u) => u.flags?.deployedThisImpulse !== true);
  if (notDeployed.length === 0) return deny("attackers-deployed-this-impulse");
  // GW-01: a power entering the GW cannot attack until after the active player's next impulse.
  const attackUnits = notDeployed.filter((u) => !gwEntryLocked(u));
  if (attackUnits.length === 0) return deny("attackers-gw-entry-locked");
  // 32.1: only US units may enter the South — checked on the actual attacking
  // force, because the US impulse is run by a player (26.3).
  if (usSouthForceRefusal(G, attackUnits, to) !== null) return deny("us-south");
  const hostileDefenders = landUnitsIn(G, to).filter((u) => hostileOwner(G, actor, u.owner, to));
  // 21.4: players must first attack the units of enemy powers, so rebels in a
  // space also holding enemy-power units stand out of this battle; a rebel-only
  // space stays a legal rebel battle (12.16) unless the rebels are friendly.
  const enemyPowerUnits = hostileDefenders.some((u) => !String(u.owner).startsWith("REBEL:"));
  const defendUnits = enemyPowerUnits
    ? hostileDefenders.filter((u) => !String(u.owner).startsWith("REBEL:"))
    : hostileDefenders;
  if (defendUnits.length === 0 && defenceFortFp(G, to) === 0) return deny("no-defender");
  // 12.16 / 13.4: a neutral non-player is not a legal land-battle target; the
  // declaration routes (13.4.1/13.4.2) must make it a belligerent first.  A mixed
  // stack stays legal while at least one unit is a real enemy.
  if (defendUnits.length > 0 && !defendUnits.some((u) => legalLandBattleTarget(G, actor, u.owner, to))) {
    return deny("defender-not-a-belligerent");
  }
  if (defendUnits.length === 0 && defenceFortFp(G, to) > 0) {
    const control = G.spaces[to].control;
    if (control !== null && control !== undefined && !legalLandBattleTarget(G, actor, control)) {
      return deny("defender-not-a-belligerent");
    }
  }
  // 28.1.2: only units in a trench battle space can initiate a battle there, so a
  // marker space is attacked only from inside it.
  const trenchMarker = Boolean(G.spaces[to].trench);
  if (trenchMarker && from !== to) return deny("trench-marker-from-outside");
  // 12.16: rebels and non-rebel units may share a space, so a rebel battle may be
  // fought from adjacent spaces or the same space; otherwise same-space is 28.1.2.
  const rebelOnlyDefence =
    defendUnits.length > 0 && defendUnits.every((u) => String(u.owner).startsWith("REBEL:"));
  if (from === to && !trenchMarker && !rebelOnlyDefence) {
    return deny("same-space-needs-trench-or-rebels");
  }
  // 28.1: trenches exist in every key from GW turn 1; only a force with a
  // full-strength army in its main attack force may attack a trench space.
  const trenchTerrain =
    Boolean(G.gw?.active) &&
    (G.spaces[to].trenchLine === true || Boolean(G.spaces[to].trench));
  if (trenchTerrain && !attackUnits.some((u) => isArmyKind(u.kind) && u.steps >= 2)) {
    return deny("gw-trench-needs-full-strength-army");
  }
  return {ok: true, attackUnits, defendUnits, trenchTerrain};
};

/** The refusal code, or null when `beginLandBattle` would accept the battle. */
export const landBattleProblem = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
): LandBattleProblem | null => {
  const check = checkLandBattle(G, actor, from, to);
  return check.ok ? null : check.problem;
};

/** The forces of a legal land battle, or null.  `beginLandBattle`'s own gate. */
const landBattleForces = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
): {attackUnits: Unit[]; defendUnits: Unit[]; trenchTerrain: boolean} | null => {
  const check = checkLandBattle(G, actor, from, to);
  return check.ok ? check : null;
};

/** Would `beginLandBattle` find this battle legal?  Same gate, no state change. */
export const canBeginLandBattle = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => landBattleProblem(G, actor, from, to) === null;

/**
 * Build the land battle and seed every printed BDRM: 18.2.1's firepower, stability,
 * manpower, reduced-only, characteristics, terrain, card flags and broken-LoC list,
 * plus the force-point edge `battleDrmTotals` derives.  Pure — it writes nothing to
 * `G` — so the bot can read the attacker's DRM before committing to an attack (B2's
 * "only attack with a +1 DRM or greater") and `beginLandBattle` keeps one seeding
 * rather than a second derivation that could drift.
 */
const prepareLandBattle = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
  amphibious: boolean,
  // 19.10: the amphibious attacker lands only the armies it selected (1-2); every
  // other caller leaves the force as the whole stack.
  attackerUnitIds?: readonly string[],
): BattleState | null => {
  const forces = landBattleForces(G, actor, from, to);
  if (forces === null) return null;
  const {attackUnits: gateAttackUnits, defendUnits, trenchTerrain} = forces;
  // 19.10: filter the main attack force to the selected armies (ids outside the legal
  // force are ignored); a selection with nothing left fights no battle.
  const attackUnits = attackerUnitIds === undefined
    ? gateAttackUnits
    : gateAttackUnits.filter((unit) => attackerUnitIds.includes(unit.id));
  if (attackUnits.length === 0) return null;
  // 5.5.3: an overstacked stack that is attacked contributes FP with at most
  // the space's stacking limit.  5.5.1/5.5.2: only armies count against that
  // limit — ECs and EFs have no stacking limit — so only armies are capped and
  // every EC/EF still contributes.  The engine keeps the strongest armies.
  const defenderLimit = landStackingLimit(to);
  const defenderArmies = defendUnits.filter((u) => isArmyKind(u.kind));
  const overstackedDefence = defenderArmies.length > defenderLimit;
  const keptArmies = overstackedDefence
    ? new Set(
        [...defenderArmies]
          .sort((a, b) => (b.steps - a.steps) || a.id.localeCompare(b.id))
          .slice(0, defenderLimit)
          .map((u) => u.id),
      )
    : null;
  const defenceCandidates = keptArmies === null
    ? defendUnits
    : defendUnits.filter((u) => !isArmyKind(u.kind) || keptArmies.has(u.id));
  const playerDefender = defenceCandidates.find((u) => isPower(u.owner))?.owner as Power | undefined;
  const controlDefender = isPower(G.spaces[to].control) ? G.spaces[to].control : undefined;
  // A minor's controlling ally defends with the minor (15.4).  The ally is a real
  // player for support/card decisions, so it takes precedence over the `actor`
  // fallback used only for a minor defending completely alone.
  const allyDefender =
    isPower(G.spaces[to].ally) && G.spaces[to].ally !== actor
      ? G.spaces[to].ally
      : undefined;
  const defender = playerDefender ?? controlDefender ?? allyDefender ?? actor;
  // `defender` falls back to the attacker when no player controls the minor, so the
  // battle has a power for the loss/retreat helpers; the defender support/card
  // windows are gated on `defenderSupportPower`, never this note.
  const defenderMinor = playerDefender === undefined && controlDefender === undefined;
  const battle: BattleState = {
    kind: "land",
    attacker: actor,
    defender,
    from,
    to,
    mainAttack: attackUnits.map((u) => u.id),
    mainDefense: defenceCandidates.map((u) => u.id),
    forceOwners: {attacker: attackUnits.map((u) => u.owner), defender: defenceCandidates.map((u) => u.owner)},
    supportAttack: [],
    supportDefense: [],
    stage: "support",
    supportSide: "attacker",
    attackerDrm: 0,
    defenderDrm: 0,
    attackerLosses: 0,
    defenderLosses: 0,
    lossesTaken: {attacker: 0, defender: 0},
    decisive: false,
    winner: undefined,
    amphibious,
    trench: trenchTerrain,
    notes: [],
    drmSources: {attacker: [], defender: []},
  };
  if (defenderMinor) {
    battle.notes.push("minorDefender");
    // 15.4.2/32.4: keep the real non-player defender in the battle record; `battle.defender`
    // stays the attacker fallback, but logs, result dialog and report read this field.
    const nonPlayer = defenceCandidates.find((unit) => !isPower(unit.owner))?.owner;
    if (nonPlayer !== undefined) battle.defenderNonPlayer = nonPlayer;
  }
  if (overstackedDefence) battle.notes.push("overstackedDefence");
  // Modifiers.  Every clause records its name with `recordBattleDrm` so the panel
  // and result dialog can explain both totals.
  if (amphibious) recordBattleDrm(battle, "attacker", -1, "amphibious", undefined, "rule");
  const landDefenderLeader = defenderSupportPower(G, battle);
  const attackerStability = stabilityDrmForForce(G, actor, battle.mainAttack);
  // 18.2.1: "minor powers fighting a battle alone never incur this penalty", so a
  // defence with no player leader (a lone minor or an empty fort) records none —
  // the old fallback charged the ATTACKER's stability against the defender side.
  const defenderStability = landDefenderLeader === null ? 0 : stabilityDrmForForce(G, landDefenderLeader, battle.mainDefense);
  recordBattleDrm(battle, "attacker", attackerStability, "stability", {
    power: actor,
    value: G.powers[actor]?.stability,
  }, "rule");
  recordBattleDrm(battle, "defender", defenderStability, "stability", {
    power: defender,
    value: G.powers[defender]?.stability,
  }, "rule");
  // 18.2.1: the "manpower exhausted (GW only): -1" printed modifier is part of the
  // land list, not only 19.5's naval one.  Supporting armies never suffer it, so
  // the side's leader is charged exactly once.
  if (manpowerExhausted(G, actor)) {
    recordBattleDrm(battle, "attacker", -1, "manpowerExhausted", undefined, "rule");
    battle.notes.push("manpowerExhaustedAttacker");
  }
  if (landDefenderLeader !== null && manpowerExhausted(G, landDefenderLeader)) {
    recordBattleDrm(battle, "defender", -1, "manpowerExhausted", undefined, "rule");
    battle.notes.push("manpowerExhaustedDefender");
  }
  if (isReducedOnly(attackUnits)) recordBattleDrm(battle, "attacker", -1, "reducedOnly", undefined, "rule");
  if (isReducedOnly(defenceCandidates) && defenceFortFp(G, to) === 0) {
    recordBattleDrm(battle, "defender", -1, "reducedOnly", undefined, "rule");
  }
  // National characteristics (1st Army, Indian armies, Zouaves, Prussian Military
  // Tradition): route each DRM by the side it reports and keep its named sources.
  const attackerCharacteristic = landBattleModifier(G, actor, battle);
  for (const source of attackerCharacteristic.sources) {
    if (source.side !== "attacker") continue;
    recordBattleDrm(battle, "attacker", source.drm, source.id, {power: actor}, source.origin);
  }
  const defenderCharacteristic = landBattleModifier(G, defender, battle);
  for (const source of defenderCharacteristic.sources) {
    if (source.side !== "defender") continue;
    recordBattleDrm(battle, "defender", source.drm, source.id, {power: defender}, source.origin);
  }
  const conn = connectionsOf(from).find((c) => (c.a === from ? c.b : c.a) === to);
  if (conn && (conn.type === "difficult" || conn.type === "severe")) {
    recordBattleDrm(battle, "attacker", -1, "difficultTerrain", {space: to}, "rule");
  }
  // A023/A024 New Rifles / New Artillery (errata): "+1 land battle modifier in
  // each battle fought during this war", a total of +1 rather than per army, and
  // only for armies in the main force.  The shared `G.flags` value is stamped on
  // the playing belligerent's own `PowerState.flags` (see `playResponseCard`), so
  // the +1 follows that side and applies on defense too.
  if (G.flags.warLandDrm && G.war) {
    const warDrm = Number(G.flags.warLandDrm);
    const forceOwnersOf = (side: "attacker" | "defender"): string[] =>
      battle.forceOwners?.[side] ??
      (side === "attacker" ? battle.mainAttack : battle.mainDefense)
        .map((id) => G.units[id]?.owner)
        .filter((owner): owner is PowerOrMinor => owner !== undefined);
    const playedByForce = (owners: readonly string[]): Power | null =>
      (owners.find((owner) => isPower(owner) && G.powers[owner]?.flags.warLandDrm === true) as Power | undefined) ?? null;
    // Errata: +1 total for the card owner's side only while one of that owner's armies is in the main force.
    const attackerOwner = playedByForce(forceOwnersOf("attacker"));
    if (attackerOwner !== null) {
      recordBattleDrm(battle, "attacker", warDrm, "warLandDrm", {power: attackerOwner}, "flag");
    }
    const defenderOwner = playedByForce(forceOwnersOf("defender"));
    if (defenderOwner !== null) {
      recordBattleDrm(battle, "defender", warDrm, "warLandDrm", {power: defenderOwner}, "flag");
    }
  }
  if (G.flags.combatDrm) {
    recordBattleDrm(battle, "attacker", Number(G.flags.combatDrm), "combatDrm", undefined, "flag");
  }
  if (G.flags.enemyLandDrm) {
    recordBattleDrm(battle, "defender", Number(G.flags.enemyLandDrm), "enemyLandDrm", undefined, "flag");
  }
  if (G.flags.gwCombatDrm) {
    recordBattleDrm(battle, "attacker", Number(G.flags.gwCombatDrm), "gwCombatDrm", undefined, "flag");
  }
  if (G.persistent.machineGuns) battle.notes.push("machineGuns");
  if (G.persistent.hydraulicRecoil) battle.notes.push("hydraulicRecoil");
  // 18.2.1 / 5.6.2: a force whose armies have a broken LoC suffers -1.  A unit at
  // sea (amphibious assault) is out of the land LoC network and not charged twice.
  if (G.war !== null || G.gw?.active) {
    // 5.6.2: the force itself suffers -1 when out of supply, and so do the minor
    // armies fighting in it (their own 5.6.1 trace).
    const attackerOutOfSupply =
      (!isNavalBox(from) && brokenLoc(G, actor, from)) ||
      attackUnits.some((u) => isMinorPowerOwner(u.owner) && minorBrokenLoc(G, u.owner, from)) ||
      (attackUnits.some((u) => u.owner === "IT") && italianBrokenLoc(G, from));
    if (attackerOutOfSupply) {
      recordBattleDrm(battle, "attacker", -1, "brokenLoc", {space: from}, "rule");
      battle.notes.push("brokenLocAttacker");
    }
    const defenderLeader = defenderSupportPower(G, battle);
    const defenderOutOfSupply =
      (defenderLeader !== null && !isNavalBox(to) && brokenLoc(G, defenderLeader, to)) ||
      defenceCandidates.some((u) => isMinorPowerOwner(u.owner) && minorBrokenLoc(G, u.owner, to)) ||
      (defenceCandidates.some((u) => u.owner === "IT") && italianBrokenLoc(G, to));
    if (defenderOutOfSupply) {
      recordBattleDrm(battle, "defender", -1, "brokenLoc", {space: to}, "rule");
      battle.notes.push("brokenLocDefender");
    }
  }
  return battle;
};

/**
 * The attacker's pre-support BDRM for a legal land battle, without touching `G`
 * (B2's "Bots will only attack with a +1 DRM or greater").  Elites are not yet
 * committed and no support is declared at this point in the printed sequence, so
 * the preview is the conservative figure the battle would start from.
 */
export const landAttackDrm = (
  G: ImperialElegyState,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
): number | null => {
  const battle = prepareLandBattle(G, actor, from, to, false);
  return battle === null ? null : battleDrmTotals(G, battle).attacker;
};

export const beginLandBattle = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
  amphibious = false,
  attackerUnitIds?: readonly string[],
): BattleState | null => {
  const battle = prepareLandBattle(G, actor, from, to, amphibious, attackerUnitIds);
  if (battle === null) return null;
  // GW-08/09 Political Pressure: record that this power made a land attack in
  // the current GW turn (the end-of-turn check reads `landAttackTurn`).
  if (G.gw?.active) G.powers[actor].flags.landAttackTurn = G.gw.turn;
  battle.reviewStart = battleStart(G, battle);
  G.battle = battle;
  // GW tutorial (playbook p. 7): record every land battle fought during GW turn 0
  // so the winter step can check AU's printed Serbian-battle clause.
  if (G.gw?.active && G.gw.turn === 0) {
    (G.gw.turnZeroBattles ??= []).push({attacker: actor, to});
  }
  battle.supportSide = "attacker";
  if (!openSupportWindow(G, ctx, battle, "attacker", actor)) {
    // No legal attacker support: go straight to the defender's stage.
    chooseSupport(G, ctx, "done");
  }
  return battle;
};

/** The deciding power for a support/card window on `side`, or null. */
const supportDecisionPower = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): Power | null => (side === "attacker" ? battle.attacker : defenderSupportPower(G, battle));

/** A078/A080/A091: offer the *choice* of committing an elite unit's printed +1 (committing triggers auto-elimination); true when opened. */
const openEliteBonusWindow = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  side: "attacker" | "defender",
): boolean => {
  const asked = (battle.eliteBonusAsked ??= {});
  if (asked[side] === true) return false;
  const candidates = eliteBonusCandidates(G, battle, side);
  if (candidates.length === 0) {
    asked[side] = true;
    return false;
  }
  const power = eliteDecisionPower(G, battle, side);
  if (power === null) {
    // A minor defending alone owns no prompt.
    asked[side] = true;
    return false;
  }
  asked[side] = true;
  // 18.2.1: each side may commit only one elite unit per battle; a stack with
  // several eligible units picks the one it risks.
  if (candidates.length === 1) {
    openDecision(G, ctx, decision(
      "combatElite",
      power,
      side === "attacker"
        ? "Commit an elite unit for its printed +1? (attacker)"
        : "Commit an elite unit for its printed +1? (defender)",
      [
        option("commit", `Commit the elite unit (+${ELITE_COMBAT_BONUS})`, {side}, false, `投入精英单位（+${ELITE_COMBAT_BONUS}）`),
        option("decline", "Do not use its bonus", {side}, false, "不使用其加值"),
      ],
      {battle: true, eliteSide: side, power, promptKind: "eliteBonus"},
    ));
    return true;
  }
  openDecision(G, ctx, decision(
    "combatElite",
    power,
    side === "attacker"
      ? "Commit one elite unit for its printed +1? (attacker)"
      : "Commit one elite unit for its printed +1? (defender)",
    [
      ...candidates.map((unit) => option(
        `unit:${unit.id}`,
        `Commit ${unit.kind === "eliteCorps" ? "elite corps" : unit.kind === "zouave" ? "Zouaves" : "elite colonial EF"} (${unit.steps > 1 ? "full" : "reduced"}) (+${ELITE_COMBAT_BONUS})`,
        {side, eliteUnit: unit.id},
        false,
        `投入精英单位（+${ELITE_COMBAT_BONUS}）`,
      )),
      option("decline", "Do not use an elite unit", {side}, false, "不使用精英单位"),
    ],
    {battle: true, eliteSide: side, power, promptKind: "eliteBonus"},
  ));
  return true;
};

/** A078/A080/A091 sit between the card windows and the dice: spend the elite +1 (and the unit) or not; true when opened. */
const openEliteBonusSequence = (G: ImperialElegyState, ctx: Ctx, battle: BattleState): boolean => {
  if (!eliteBonusAsked(battle, "attacker") && openEliteBonusWindow(G, ctx, battle, "attacker")) return true;
  if (!eliteBonusAsked(battle, "defender") && openEliteBonusWindow(G, ctx, battle, "defender")) return true;
  return false;
};

/** Whether the bonus question for `side` has already been answered. */
const eliteBonusAsked = (battle: BattleState, side: "attacker" | "defender"): boolean =>
  battle.eliteBonusAsked?.[side] === true;

export const chooseSupport = (G: ImperialElegyState, ctx: Ctx, spaceOrDone: string): void => {
  const battle = G.battle;
  if (!battle) return;
  // A062's "choose a space that cannot support" reuses the combatSupport pending
  // kind so the generic resolver can drive it; the battle flag names the sub-decision.
  if (battle.pendingSupportDeny) {
    chooseSupportDeny(G, ctx, spaceOrDone);
    return;
  }
  // GW-05's "choose which side rerolls" also rides the combatSupport kind.
  if (battle.rerollPending) {
    chooseGwReroll(G, ctx, spaceOrDone);
    return;
  }
  if (battle.stage !== "support") return;
  const side = battle.supportSide;
  const decisionPower = supportDecisionPower(G, battle, side);
  if (spaceOrDone !== "done") {
    const candidates = availableSupportCandidates(
      G,
      side === "attacker" ? battle.attacker : decisionPower ?? battle.attacker,
      battle,
      side,
    );
    const chosen = candidates.find((c) => c.space === spaceOrDone);
    if (!chosen) {
      // Illegal, duplicate or third-space choice: keep the same side's window
      // open instead of silently advancing the battle.
      const power = decisionPower ?? battle.attacker;
      if (!openSupportWindow(G, ctx, battle, side, power)) {
        // Nothing legal remains; continue the sequence.
      } else {
        return;
      }
    } else {
      committedSupport(battle, side).push(chosen);
      // 18.3 allows up to two supporting spaces per side, attacker first; keep the
      // side's window open while another legal space remains.
      const power = decisionPower ?? battle.attacker;
      if (openSupportWindow(G, ctx, battle, side, power)) return;
    }
  }
  if (side === "attacker") {
    const defenderDecisionPower = defenderSupportPower(G, battle);
    battle.supportSide = "defender";
    // A minor defending alone has no player to choose: commit every legal support
    // and move on.  A minor with a controlling ally gets the normal window.
    if (defenderDecisionPower !== null) {
      if (openSupportWindow(G, ctx, battle, "defender", defenderDecisionPower)) return;
    } else {
      for (const candidate of availableSupportCandidates(G, battle.attacker, battle, "defender")) {
        battle.supportDefense.push(candidate);
      }
      if (battle.supportDefense.length > 0) battle.notes.push("minorAutoSupport");
    }
  }
  battle.stage = "cards";
  openCombatCardWindow(G, ctx, battle, "attacker");
};

/** A defender window is safe only when a player controls the minor (or a normal defender exists); `battle.defender` can be the attacker. */
const hasDefenderPlayer = (G: ImperialElegyState, battle: BattleState): boolean =>
  defenderHasPlayer(G, battle);

/** A played GW card is no longer faceup: drop only this power's `POWER:cardId,...` entry so others stay visible. */
const clearFaceupCombat = (G: ImperialElegyState, power: Power): void => {
  const raw = G.flags.gwFaceupCombat;
  if (typeof raw !== "string" || raw.length === 0) return;
  G.flags.gwFaceupCombat = raw
    .split(",")
    .filter((entry) => entry.split(":")[0] !== power)
    .join(",");
};

export const openCombatCardWindow = (G: ImperialElegyState, ctx: Ctx, battle: BattleState, side: "attacker" | "defender"): void => {
  battle.cardSide = side;
  const power = side === "attacker" ? battle.attacker : defenderSupportPower(G, battle);
  if (!power || (side === "defender" && power === battle.attacker) || !G.powers[power]) {
    afterCombatCardWindow(G, ctx);
    return;
  }
  // Availability (side, land/naval, GW era, Dreadnoughts, before/after dice) and
  // the printed alternatives are owned by the data-driven helpers; this formats one
  // option per playable (card, mode) pair.
  const modes = availableCombatCardModes(G, power, battle);
  // IE-A043 may also be played from the discard pile (special clause): a separate
  // source option, not a printed mode of the card.
  const discardA043 = canPlayA043FromDiscard(G, power, battle);
  if (modes.length === 0 && !discardA043) {
    afterCombatCardWindow(G, ctx);
    return;
  }
  const choices = modes.map(({cardId, mode}) => {
    // Only a synthesized single default mode keeps the historical `card:<id>`
    // option id; printed alternatives put the mode in id and label.
    const singleMode = mode.id === "default" && combatCardModes(COMBAT_CARD_BY_ID[cardId]).length === 1;
    const id = singleMode ? `card:${cardId}` : `card:${cardId}:${mode.id}`;
    return option(id, `Play ${mode.label}`, undefined, false, `打出 ${mode.labelZh}`);
  });
  if (discardA043) {
    choices.push(option(
      "card:IE-A043:discard",
      "Play At Any Cost from the discard pile",
      {card: "IE-A043", fromDiscard: true},
      false,
      "从弃牌堆打出不惜一切",
    ));
  }
  choices.push(option("done", "Continue"));
  openDecision(G, ctx, decision(
    "combatCard",
    power,
    "Play a combat card or continue",
    choices,
    {battle: true},
  ));
};

/** Open the first post-dice combat-card window (GW-05/GW-06) for `side`; true when opened. */
const openAfterDiceWindow = (G: ImperialElegyState, ctx: Ctx, battle: BattleState, side: "attacker" | "defender"): boolean => {
  const power = side === "attacker" ? battle.attacker : defenderSupportPower(G, battle);
  if (!power || (side === "defender" && power === battle.attacker)) return false;
  if (!G.powers[power]) return false;
  if (availableCombatCards(G, power, battle).length === 0) return false;
  openCombatCardWindow(G, ctx, battle, side);
  return true;
};

/** Open A062's explicit "choose a space that cannot support" decision. */
export const openSupportDenyDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  power: Power,
): boolean => {
  const spaces = supportDenySpaces(G, battle).filter(
    (space) => !(battle.supportDenied ?? []).includes(space),
  );
  if (spaces.length === 0) return false;
  battle.pendingSupportDeny = true;
  openDecision(G, ctx, decision(
    "combatSupport",
    power,
    "Miscommunication: choose a space that cannot provide support",
    spaces.map((space) => option(space, spaceLabel(space, "en"), undefined, false, spaceLabel(space, "zh_CN"))),
    {battle: true, supportDeny: true, promptKind: "miscommunication"},
  ));
  return true;
};

/** Resolve the elite-bonus decision: record the committed units and continue the sequence (other side, then cards). */
export const resolveEliteBonus = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "attacker" | "defender",
  commit: boolean,
  chosenUnitId?: string,
): void => {
  const battle = G.battle;
  if (!battle) return;
  if (commit) {
    const candidates = eliteBonusCandidates(G, battle, side);
    // 18.2.1: one elite unit per side per battle.  The chosen unit wins when the
    // player picked one, else the stack's first eligible unit.
    const chosen = candidates.find((unit) => unit.id === chosenUnitId) ?? candidates[0];
    const units = chosen ? [chosen] : [];
    const ids = units.map((unit) => unit.id);
    const kinds = units.map((unit) => unit.kind);
    const owners = units.map((unit) => unit.owner);
    if (side === "attacker") {
      battle.eliteBonusAttack = ids;
      battle.eliteBonusKinds = {...battle.eliteBonusKinds, attacker: kinds};
      battle.eliteBonusOwners = {...battle.eliteBonusOwners, attacker: owners};
    } else {
      battle.eliteBonusDefense = ids;
      battle.eliteBonusKinds = {...battle.eliteBonusKinds, defender: kinds};
      battle.eliteBonusOwners = {...battle.eliteBonusOwners, defender: owners};
    }
    // Record the printed condition now: step losses may remove the opposing units
    // before the battle ends.
    battle.eliteBonusVsRebel = {
      ...battle.eliteBonusVsRebel,
      [side]: !opponentIsNonRebelArmy(G, battle, side),
    };
    log(G, side === "attacker" ? battle.attacker : battle.defender, "eliteBonusCommitted", {
      to: battle.to,
      side,
      units: ids.length,
      drm: ids.length * ELITE_COMBAT_BONUS,
    });
  }
  G.pending = null;
  // Continue where the elite question interrupted: the remaining elite question,
  // then the dice.  Read the battle back from `G` because opening a decision may
  // have replaced the object the caller held.
  const current = G.battle;
  if (!current) return;
  if (openEliteBonusSequence(G, ctx, current)) return;
  current.stage = "roll";
  resolveBattleRoll(G, ctx);
};

/** Resolve A062's denied space and continue the battle card sequence once. */
export const chooseSupportDeny = (G: ImperialElegyState, ctx: Ctx, space: SpaceId): void => {
  const battle = G.battle;
  if (!battle || !battle.pendingSupportDeny) return;
  if (!supportDenySpaces(G, battle).includes(space)) {
    // A062's choice is mandatory: a decline must not silently pick the first
    // offered space.  Reopen the decision if the pending wrapper cleared it.
    if (G.pending === null) {
      const power = battle.cardSide === "defender"
        ? defenderSupportPower(G, battle) ?? battle.attacker
        : battle.attacker;
      openSupportDenyDecision(G, ctx, battle, power);
    }
    return;
  }
  battle.supportDenied = [...new Set([...(battle.supportDenied ?? []), space])];
  // If support was already declared (support comes before cards), the denied space
  // loses that support too.
  battle.supportAttack = battle.supportAttack.filter((entry) => entry.space !== space);
  battle.supportDefense = battle.supportDefense.filter((entry) => entry.space !== space);
  // A recorded BDRM total must drop the denied FP as well; normally a no-op because
  // the card resolves before the dice, but it keeps the invariant true for tests.
  refreshBattleDrmTotals(G, battle);
  battle.pendingSupportDeny = false;
  if (G.pending?.context?.supportDeny === true) G.pending = null;
  log(G, battle.cardSide === "defender" ? battle.defender : battle.attacker, "supportDenied", {
    space,
    battle: battle.to,
  });
  afterCombatCardWindow(G, ctx);
};

const openGwRerollChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  power: Power,
): void => {
  battle.rerollPending = true;
  const defender = defenderSupportPower(G, battle) ?? battle.defender;
  openDecision(G, ctx, decision(
    "combatSupport",
    power,
    "Choose which side rerolls its battle die",
    [
      option("attacker", `Attacker (${battle.attacker}) rerolls`, undefined, false, `进攻方（${battle.attacker}）重掷`),
      option("defender", `Defender (${defender}) rerolls`, undefined, false, `防守方（${defender}）重掷`),
    ],
    {battle: true, gwReroll: true},
  ));
};

/** 12.12: a fort falls when ENEMY units enter, so ownership decides — a minor owner falls when at war with its controller. */
const fortOwnerHostile = (G: ImperialElegyState, power: Power, owner: PowerOrMinor): boolean => {
  if (isPower(owner)) return atWar(G, power, owner);
  const controller = minorController(G, owner);
  return controller !== null ? atWar(G, power, controller) : false;
};

/** The fort defending `space`; 3.4.1(3): Istanbul's fort also defends the Dardanelles while both are OT (19.9 repeats it). */
export const effectiveDefenceFort = (
  G: ImperialElegyState,
  space: SpaceId,
): NonNullable<ImperialElegyState["spaces"][SpaceId]["fort"]> | null => {
  const own = G.spaces[space]?.fort ?? null;
  if (space === "dardanelles") {
    const istanbul = G.spaces.istanbul?.fort ?? null;
    if (istanbul !== null && G.spaces.dardanelles?.control === "OT" && G.spaces.istanbul?.control === "OT") {
      return istanbul;
    }
  }
  return own;
};

/** Fort FP the defence receives: the fort must belong to the holding side (12.12), plus the 3.4.1(3) mirror; hostility, not equality. */
const defenceFortFp = (G: ImperialElegyState, space: SpaceId): number => {
  const fort = effectiveDefenceFort(G, space);
  if (fort === null) return 0;
  const state = G.spaces[space];
  const holder = state?.control ?? state?.occupiedBy ?? null;
  if (holder !== null && holder !== undefined && holder !== fort.power) {
    if (isPower(holder)) {
      if (isPower(fort.power)) {
        if (atWar(G, holder, fort.power)) return 0;
      } else {
        const fortController = minorController(G, fort.power);
        if (fortController !== null && atWar(G, holder, fortController)) return 0;
      }
    } else {
      const controller = minorController(G, holder);
      if (isPower(fort.power) && controller !== null && atWar(G, controller, fort.power)) return 0;
    }
  }
  return fort.level;
};

/** Current FP totals for each side, including fort FP and committed support. */
const battleFpTotals = (
  G: ImperialElegyState,
  battle: BattleState,
): {attackFp: number; defenceFp: number} => {
  // 5.2.1: "the presence of even a single dreadnought halves the total FP of all
  // enemy naval squadrons"; each side halves against the opponent's dreadnoughts,
  // so both flags are computed before either total.
  const attackHasDreadnought = battle.mainAttack.some((id) => unitById(G, id)?.kind === "dreadnought");
  const defenceHasDreadnought = battle.mainDefense.some((id) => unitById(G, id)?.kind === "dreadnought");
  // 5.1.4: an expeditionary force is worth 2 FP versus rebel armies and/or other
  // EFs, 0 versus non-rebel armies — the opponent's composition decides, per side.
  const attackFacesSoft = battle.mainDefense.some((id) => {
    const u = unitById(G, id);
    return u !== undefined && (u.kind === "rebelArmy" || u.kind === "expeditionary");
  });
  const defenceFacesSoft = battle.mainAttack.some((id) => {
    const u = unitById(G, id);
    return u !== undefined && (u.kind === "rebelArmy" || u.kind === "expeditionary");
  });
  // 4.1.1/12.4: halve the TOTAL FP of all squadrons once (round up), not each
  // squadron separately — two reduced squadrons vs a dreadnought are 1 FP, not 0.
  const forceFp = (
    ids: readonly string[],
    opponentHasDreadnought: boolean,
    facesSoft: boolean,
  ): number => {
    let regular = 0;
    let squadrons = 0;
    for (const id of ids) {
      const u = unitById(G, id);
      if (!u) continue;
      if (u.kind === "squadron") squadrons += unitFp(u);
      else regular += unitFp(u, opponentHasDreadnought, facesSoft);
    }
    return regular + (opponentHasDreadnought ? Math.ceil(squadrons / 2) : squadrons);
  };
  const attackFp = forceFp(battle.mainAttack, defenceHasDreadnought, attackFacesSoft)
    + battle.supportAttack.reduce((sum, s) => sum + s.fp, 0);
  const defenceFp = forceFp(battle.mainDefense, attackHasDreadnought, defenceFacesSoft)
    + battle.supportDefense.reduce((sum, s) => sum + s.fp, 0)
    + defenceFortFp(G, battle.to);
  return {attackFp, defenceFp};
};

/** Re-derive the recorded BDRM totals after support changes (A062). */
const refreshBattleDrmTotals = (G: ImperialElegyState, battle: BattleState): void => {
  if (battle.attackDrmTotal === undefined && battle.defenceDrmTotal === undefined) return;
  const {attackFp, defenceFp} = battleFpTotals(G, battle);
  battle.attackDrmTotal = battle.attackerDrm + eliteBonusDrm(battle, "attacker") + Math.max(0, attackFp - defenceFp);
  battle.defenceDrmTotal = battle.defenderDrm + eliteBonusDrm(battle, "defender") + Math.max(0, defenceFp - attackFp);
  // A frozen breakdown must move with the totals it explains, or the panel shows a
  // list that no longer adds up after denied support.
  if (battle.drmBreakdown !== undefined) battle.drmBreakdown = liveDrmBreakdown(G, battle);
};

/** The complete named DRM breakdown; derived elite bonus and force-point edge are added so entries total the printed DRMs, and the post-roll snapshot explains the roll scored. */
const liveDrmBreakdown = (
  G: ImperialElegyState,
  battle: BattleState,
): BattleDrmBreakdown => {
  const records = battleDrmRecords(battle);
  const {attackFp, defenceFp} = battleFpTotals(G, battle);
  const attacker = [...records.attacker];
  const defender = [...records.defender];
  const attackerElite = eliteBonusDrm(battle, "attacker");
  const defenderElite = eliteBonusDrm(battle, "defender");
  if (attackerElite !== 0) {
    attacker.push({
      key: "eliteBonus",
      side: "attacker",
      drm: attackerElite,
      origin: "elite",
      detail: {count: committedEliteIds(battle, "attacker").length},
    });
  }
  if (defenderElite !== 0) {
    defender.push({
      key: "eliteBonus",
      side: "defender",
      drm: defenderElite,
      origin: "elite",
      detail: {count: committedEliteIds(battle, "defender").length},
    });
  }
  const attackerFpEdge = Math.max(0, attackFp - defenceFp);
  const defenderFpEdge = Math.max(0, defenceFp - attackFp);
  if (attackerFpEdge !== 0) {
    attacker.push({
      key: "forcePointEdge",
      side: "attacker",
      drm: attackerFpEdge,
      origin: "support",
      detail: {count: attackerFpEdge},
    });
  }
  if (defenderFpEdge !== 0) {
    defender.push({
      key: "forcePointEdge",
      side: "defender",
      drm: defenderFpEdge,
      origin: "support",
      detail: {count: defenderFpEdge},
    });
  }
  // A080 Machine Guns changes a die instead of a total; listing it at 0 keeps the
  // report honest about why a rolled 1 or 2 counted as 3.
  if (machineGunsApplies(G, battle, "attacker")) {
    attacker.push({key: "machineGuns", side: "attacker", drm: 0, origin: "flag"});
  }
  if (machineGunsApplies(G, battle, "defender")) {
    defender.push({key: "machineGuns", side: "defender", drm: 0, origin: "flag"});
  }
  return {attacker, defender};
};

/** The battle's breakdown: the frozen post-roll snapshot, else the live list. */
export const battleDrmBreakdown = (
  G: ImperialElegyState,
  battle: BattleState,
): BattleDrmBreakdown => battle.drmBreakdown ?? liveDrmBreakdown(G, battle);

/** Re-freeze an already-rolled snapshot after a late modifier (19.5 avoid roll, 33.6 Jihad); an unrolled battle keeps its live list. */
export const refreshBattleDrmSnapshot = (
  G: ImperialElegyState,
  battle: BattleState,
): void => {
  if (battle.drmBreakdown !== undefined) battle.drmBreakdown = liveDrmBreakdown(G, battle);
};

/** The same totals `rollBattleDice` would use, from the current battle state. */
export const battleDrmTotals = (
  G: ImperialElegyState,
  battle: BattleState,
): {attacker: number; defender: number} => {
  if (battle.attackDrmTotal !== undefined || battle.defenceDrmTotal !== undefined) {
    return {
      attacker: battle.attackDrmTotal ?? battle.attackerDrm,
      defender: battle.defenceDrmTotal ?? battle.defenderDrm,
    };
  }
  const {attackFp, defenceFp} = battleFpTotals(G, battle);
  return {
    attacker: battle.attackerDrm + eliteBonusDrm(battle, "attacker") + Math.max(0, attackFp - defenceFp),
    defender: battle.defenderDrm + eliteBonusDrm(battle, "defender") + Math.max(0, defenceFp - attackFp),
  };
};

/** "The majority (more than half)" of `n` losses is `floor(n/2) + 1`. */
const majorityOf = (losses: number): number => (losses <= 0 ? 0 : Math.floor(losses / 2) + 1);

/** Dreadnought steps still present in a main force (19.4/19.6 availability). */
const dreadnoughtStepsIn = (G: ImperialElegyState, ids: readonly string[]): number =>
  ids.reduce((sum, id) => {
    const unit = unitById(G, id);
    return sum + (unit && unit.kind === "dreadnought" && unit.steps > 0 ? unit.steps : 0);
  }, 0);

/** 19.4/19.6: each pool's majority (mine losses and naval battle losses separately) must fall on dreadnoughts; quotas add and cap by available steps. */
const recordDreadnoughtRequirement = (G: ImperialElegyState, battle: BattleState): void => {
  if (battle.kind !== "naval") return;
  const mines = Math.max(0, battle.mines ?? 0);
  const battleLosses = Math.max(0, battle.attackerLosses - mines);
  battle.dreadnoughtRequired = {
    attacker: Math.min(
      dreadnoughtStepsIn(G, battle.mainAttack),
      majorityOf(battleLosses) + majorityOf(mines),
    ),
    defender: Math.min(
      dreadnoughtStepsIn(G, battle.mainDefense),
      majorityOf(battle.defenderLosses),
    ),
  };
  if (battle.dreadnoughtLosses === undefined) battle.dreadnoughtLosses = {attacker: 0, defender: 0};
};

/** Dreadnought steps this side still owes before other units may take losses. */
const dreadnoughtQuotaRemaining = (battle: BattleState, side: "attacker" | "defender"): number => {
  if (battle.kind !== "naval" || battle.dreadnoughtRequired === undefined) return 0;
  const required = battle.dreadnoughtRequired[side] ?? 0;
  const taken = battle.dreadnoughtLosses?.[side] ?? 0;
  return Math.max(0, required - taken);
};

/** 19.4/19.6: while the dreadnought quota is owed only dreadnoughts may take losses; afterwards 18.6's order governs. */
const withDreadnoughtPriority = (
  battle: BattleState,
  side: "attacker" | "defender",
  candidates: Unit[],
): Unit[] => {
  if (dreadnoughtQuotaRemaining(battle, side) <= 0) return candidates;
  const dreadnoughts = candidates.filter((unit) => unit.kind === "dreadnought");
  return dreadnoughts.length > 0 ? dreadnoughts : candidates;
};

/** Record the CRT result from the two recorded dice and the resolved BDRMs. */
const recomputeBattleResult = (G: ImperialElegyState, battle: BattleState): void => {
  const a = battle.attackerRoll ?? 1;
  const d = battle.defenderRoll ?? 1;
  const attackDrm = battle.attackDrmTotal ?? battle.attackerDrm;
  const defenceDrm = battle.defenceDrmTotal ?? battle.defenderDrm;
  const differential = a + attackDrm - (d + defenceDrm);
  battle.diff = differential;
  const result = crt(differential);
  let attackerLosses = result.attackerLosses;
  let defenderLosses = result.defenderLosses;
  // 18.8: decisive naval battles double only the losing side's CRT losses.
  if (result.decisive && battle.kind === "naval") {
    if (result.victor === "attacker") defenderLosses *= 2;
    else attackerLosses *= 2;
  }
  // 19.4: mine hits are added after the decisive doubling (and never trigger the
  // trench penalty), exactly as in `rollBattleDice`; adding them before the
  // doubling made a GW-05 reroll double the mine hits.
  attackerLosses += battle.trench ? 1 : 0;
  if (!battle.notes.includes("noMines")) attackerLosses += Math.max(0, battle.mines ?? 0);
  battle.attackerLosses = attackerLosses;
  battle.defenderLosses = defenderLosses;
  battle.decisive = result.decisive;
  battle.star = result.star;
  battle.doubleStar = result.doubleStar;
  battle.winner = result.victor;
  recordDreadnoughtRequirement(G, battle);
};

/** GW-05 "Capable Commander": reroll one die, recompute differential/CRT losses, resume the battle once. */
export const chooseGwReroll = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "attacker" | "defender" | string,
): void => {
  const battle = G.battle;
  if (!battle || !battle.rerollPending) return;
  if (side !== "attacker" && side !== "defender") {
    // GW-05 forces a side choice; declining must not auto-pick attacker.
    if (G.pending === null) {
      const power = battle.cardSide === "defender"
        ? defenderSupportPower(G, battle) ?? battle.attacker
        : battle.attacker;
      openGwRerollChoice(G, ctx, battle, power);
    }
    return;
  }
  let roll = die(ctx, 6);
  if (machineGunsApplies(G, battle, side)) roll = Math.max(3, roll);
  if (side === "attacker") battle.attackerRoll = roll;
  else battle.defenderRoll = roll;
  battle.rerollPending = false;
  battle.rerollUsed = true;
  if (!battle.notes.includes("gwReroll")) battle.notes.push("gwReroll");
  recomputeBattleResult(G, battle);
  log(G, battle.attacker, "battleReroll", {
    side,
    attackerRoll: battle.attackerRoll,
    defenderRoll: battle.defenderRoll,
    differential: battle.diff,
    attackerLosses: battle.attackerLosses,
    defenderLosses: battle.defenderLosses,
  });
  if (G.pending?.context?.gwReroll === true) G.pending = null;
  afterCombatCardWindow(G, ctx);
};

/** A091 `*` row: the victor answered the optional "+1 loss to both sides"; applies/skips it, then resumes the loss step. */
export const resolveHydraulicRecoil = (
  G: ImperialElegyState,
  ctx: Ctx,
  apply: boolean,
): string | void => {
  const battle = G.battle;
  if (!battle || battle.hydraulicRecoilResolved === true) return "invalid";
  battle.hydraulicRecoilPending = false;
  if (apply) {
    applyHydraulicRecoilLosses(battle);
    log(G, battle.attacker, "hydraulicRecoilApplied", {to: battle.to, optional: true});
  } else {
    battle.hydraulicRecoilResolved = true;
    log(G, battle.attacker, "hydraulicRecoilApplied", {to: battle.to, optional: false});
  }
  G.pending = null;
  applyLosses(G, ctx, "attacker");
  return undefined;
};

export const afterCombatCardWindow = (G: ImperialElegyState, ctx: Ctx): void => {
  const battle = G.battle;
  if (!battle) return;
  // GW-05/GW-06 are printed "after dice": `resolveBattleRoll` opens their window
  // while the battle is already at the losses stage.
  if (battle.stage === "lossesAttack" && battle.attackerRoll !== undefined) {
    const completed = battle.cardSide;
    battle.cardSide = undefined;
    if (completed === "attacker" && openAfterDiceWindow(G, ctx, battle, "defender")) return;
    // A091 / 18.5: the loss step restarts through its shared entry point, so a
    // GW-05 reroll or a GW-06 card cannot skip the CRT footnotes.
    beginLossStep(G, ctx, battle);
    return;
  }
  if (battle.cardSide === "attacker") {
    openCombatCardWindow(G, ctx, battle, "defender");
    return;
  }
  if (openEliteBonusSequence(G, ctx, battle)) return;
  battle.stage = "roll";
  resolveBattleRoll(G, ctx);
};

export const playCombatCard = (G: ImperialElegyState, ctx: Ctx, selection: string): void => {
  const battle = G.battle;
  const pending = G.pending;
  if (!battle || !pending || pending.kind !== "combatCard") return;
  // moves.ts strips only the `card:` prefix, so an offered mode arrives as
  // `<cardId>:<modeId>`.  Card ids never contain a colon.
  const separator = selection.indexOf(":");
  const cardId = separator === -1 ? selection : selection.slice(0, separator);
  const modeId = separator === -1 ? undefined : selection.slice(separator + 1);
  if (!isCombatCardId(cardId)) return;
  const def = COMBAT_CARD_BY_ID[cardId];
  const side = battle.cardSide ?? "attacker";
  // A defending side with no player (an independent major's units, a lone minor)
  // cannot play a combat card: `G.powers[power]` would be undefined.
  let power: Power;
  if (side === "attacker") {
    power = battle.attacker;
  } else {
    const defending = defenderSupportPower(G, battle);
    if (defending === null) return;
    power = defending;
  }
  // IE-A043's special discard-pile play (not a printed mode): reserve the discard
  // choice, then resolve after that choice.
  if (modeId === "discard") {
    if (cardId !== "IE-A043") return;
    if (power !== "GE" || !canPlayA043FromDiscard(G, power, battle)) return;
    const costs = a043DiscardCostCards(G, power);
    if (costs.length === 0) return;
    G.pending = null;
    openDecision(G, ctx, decision(
      "combatDiscard",
      power,
      "At Any Cost: discard a card to play it from the discard pile",
      costs.map((id) => {
        const cost = cardById(id);
        return option(id, cost.title, {card: id}, false, cost.titleZh);
      }),
      {battle: true, playCard: "IE-A043"},
    ));
    return;
  }
  let mode: CombatCardMode | undefined;
  if (modeId !== undefined) {
    // Only a mode this power is currently offered may be played: validate the pair
    // against the helper that built the window, then take the canonical mode.
    const offered = availableCombatCardModes(G, power, battle).some(
      (entry) => entry.cardId === cardId && entry.mode.id === modeId,
    );
    if (!offered) return;
    mode = combatCardModes(def).find((entry) => entry.id === modeId);
    if (!mode) return;
  } else if (!availableCombatCards(G, power, battle).includes(cardId)) {
    // A bare card id stays valid (legacy callers and single-mode cards), but it must
    // still be offered for this side, battle kind, era and timing.
    return;
  }
  const card = CARD_BY_ID[cardId];
  const cardHolder = G.powers[power];
  if (def.source === "greatWar") {
    // GW cards are played from the GW slot or the faceup cards in front, never
    // from the hand.
    if (cardHolder && cardHolder.gwCard === cardId) cardHolder.gwCard = null;
    else removeGwCombatCardInFront(G, power, cardId);
    clearFaceupCombat(G, power);
  } else {
    cardHolder.hand = cardHolder.hand.filter((id) => id !== cardId);
  }
  // GW-03/GW-04 are never discarded: they go facedown in front of the opponent after
  // the battle (26.1).  Other GW combat cards (GW-05/GW-06) go to the GW discard
  // pile, NEVER the action discard, which is reshuffled into the action deck.
  const faceDownAfterBattle = cardId === "IE-GW-03" || cardId === "IE-GW-04";
  if (card && removesAfterEvent(G, cardId)) G.removed.push(cardId);
  else if (def.source === "greatWar") {
    if (!faceDownAfterBattle) {
      G.gw!.discard = [...(G.gw!.discard ?? []), cardId];
    }
  } else if (!faceDownAfterBattle) {
    G.discard.push(cardId);
  }
  // Apply the selected printed mode to a copy, then make it the live battle.  The
  // helper reads `battle.cardSide` for the DRM target and `G.gw.turn` for the
  // GW-03/GW-04 trench clause; a bare card id keeps the combined legacy effect
  // (notably IE-A061's +2 and no-mines clauses together).
  const next = mode
    ? applyCombatCardModeToBattle(battle, def, mode, G.gw?.turn ?? 0)
    : applyCombatCardToBattle(battle, def, G.gw?.turn ?? 0);
  next.combatCardsPlayed = {...next.combatCardsPlayed, [side]: cardId};
  if (faceDownAfterBattle) {
    const opponent = side === "attacker"
      ? defenderSupportPower(G, battle) ?? battle.defender
      : battle.attacker;
    next.faceDownCards = [...(next.faceDownCards ?? []), {cardId, holder: opponent}];
  }
  // The printed "draw an additional card at the end of the battle" clause is
  // queued once, when the card resolves; A043's discard-pile play does NOT draw
  // (handled in `resolveCombatDiscard`).  A060, A061 and A066 print the same
  // clause as A043/A058/A059/A062, so they share this queue.
  if (
    cardId === "IE-A043"
    || cardId === "IE-A058"
    || cardId === "IE-A059"
    || cardId === "IE-A060"
    || cardId === "IE-A061"
    || cardId === "IE-A062"
    || cardId === "IE-A066"
  ) {
    next.extraDraws = [...(next.extraDraws ?? []), power];
  }
  G.battle = next;
  log(G, power, "combatCardPlayed", {card: cardId, space: next.to});
  // Clear the combat-card decision before resolving pre-dice effects: a battle won
  // before the dice may open the 18.7.1 advance decision, which must replace it.
  G.pending = null;
  // Fort reduction (A058) and the pre-dice step loss (A059) take effect before the
  // dice; `resolveBattleRoll` calls this again defensively and the notes make it
  // idempotent.
  applyPreDiceCardEffects(G, next, ctx);
  // GW-03/GW-04 cancelled the trench after support was declared: recompute the
  // stored support FPs without the trench halving.
  if (next.notes.includes("cancelTrenches")) recomputeBattleSupport(G, next);
  if (G.battle !== next || G.pending !== null) return;
  if (cardId === "IE-A062" && openSupportDenyDecision(G, ctx, next, power)) return;
  if (cardId === "IE-GW-05") {
    openGwRerollChoice(G, ctx, next, power);
    return;
  }
  afterCombatCardWindow(G, ctx);
  maybeOpenDecisiveFollowUp(G, ctx);
};

/** Resolve IE-A043's discard-pile play: the discarded card pays the cost; A043 gives +1 and does NOT draw. */
export const resolveCombatDiscard = (G: ImperialElegyState, ctx: Ctx, cardId: string): boolean => {
  const pending = G.pending;
  if (!pending || pending.kind !== "combatDiscard") return false;
  const battle = G.battle;
  if (!battle) {
    G.pending = null;
    return false;
  }
  const power = pending.power;
  if (pending.context?.playCard !== "IE-A043") return false;
  if (!a043DiscardCostCards(G, power).includes(cardId)) return false;
  discardCard(G, power, cardId, "atAnyCostDiscard");
  const def = COMBAT_CARD_BY_ID["IE-A043"];
  const next = applyCombatCardToBattle(battle, def, G.gw?.turn ?? 0);
  next.combatCardsPlayed = {...next.combatCardsPlayed, [(battle.cardSide ?? "attacker")]: "IE-A043"};
  G.battle = next;
  log(G, power, "combatCardPlayed", {
    card: "IE-A043",
    space: next.to,
    fromDiscard: true,
    discarded: cardId,
  });
  G.pending = null;
  applyPreDiceCardEffects(G, next, ctx);
  if (G.battle !== next || G.pending !== null) return true;
  afterCombatCardWindow(G, ctx);
  maybeOpenDecisiveFollowUp(G, ctx);
  return true;
};

export const resolveBattleRoll = (G: ImperialElegyState, ctx: Ctx): void => {
  const battle = G.battle;
  if (!battle) return;
  const start = battle.reviewStart ??= battleStart(G, battle);
  for (const group of [...battle.supportAttack, ...battle.supportDefense]) {
    for (const id of group.units) if (G.units[id]) start.units[id] ??= {...G.units[id]};
  }
  // A058's fort reduction and A059's step loss happen before the dice (normally when
  // the card resolves; this is the idempotent fallback for direct/test callers).
  const pendingBefore = G.pending;
  applyPreDiceCardEffects(G, battle, ctx);
  // A058/A059 can win the battle before any die is rolled, possibly opening the
  // 18.7.1 advance decision; a stale caller-side pending is not a reason to stop.
  if (G.battle !== battle || G.pending !== pendingBefore) return;
  // 19.3: the 19.4 mine dice come first, before the BDRM and the battle dice.
  rollMines(G, ctx, battle);
  // 19.4: after the first two mine hits the attacker may ignore the rest by
  // retreating at once.  The choice opens as soon as the mine dice are known, so a
  // retreat consumes no battle dice; a caller that cannot open decisions (or an
  // attacker with no retreat route) keeps the deterministic full-hit resolution.
  if (openMineRetreatDecision(G, ctx, battle)) {
    battle.stage = "roll";
    return;
  }
  rollBattleDice(G, ctx, battle);
};

/** 19.3 step 1 / 19.4: port mines, one die per turn, 4+ hits the attacker; `noMines` cancels, `minesRolled` is idempotent. */
const rollMines = (G: ImperialElegyState, ctx: Ctx, battle: BattleState): void => {
  if (battle.minesRolled === true) return;
  battle.minesRolled = true;
  if (!battle.notes.includes("minefield")) return;
  if (battle.notes.includes("noMines")) {
    battle.mines = 0;
    return;
  }
  let mines = 0;
  for (let i = 0; i < G.turn; i += 1) if (die(ctx, 6) >= 4) mines += 1;
  battle.mines = mines;
};

/** 19.3 steps 2-5 / 19.5: BDRM, one die per side, CRT; 19.4 mine hits follow the CRT and are never doubled. */
/** A080 Machine Guns: land battles, non-rebel units roll a minimum 3; land-only and rebels excluded, per rolling side. */
export const machineGunsApplies = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
): boolean => {
  if (G.persistent.machineGuns !== true) return false;
  if (battle.kind !== "land") return false;
  // 18.5: the floor attaches to the units rolling, so only the rolling side's own
  // rebel armies forfeit it.  21.0: rebels never benefit; the opponent is irrelevant.
  const own = side === "attacker" ? battle.mainAttack : battle.mainDefense;
  const ownRebel = own.some((id) => G.units[id]?.kind === "rebelArmy");
  return !ownRebel;
};

const rollBattleDice = (G: ImperialElegyState, ctx: Ctx, battle: BattleState): void => {
  const {attackFp, defenceFp} = battleFpTotals(G, battle);
  // A078/A080/A091: the elite bonus counts only once committed, which happens after
  // the battle is created, so it is folded in here rather than at `beginLandBattle`.
  const attackDrm = battle.attackerDrm + eliteBonusDrm(battle, "attacker") + Math.max(0, attackFp - defenceFp);
  const defenceDrm = battle.defenderDrm + eliteBonusDrm(battle, "defender") + Math.max(0, defenceFp - attackFp);
  battle.attackDrmTotal = attackDrm;
  battle.defenceDrmTotal = defenceDrm;
  // Snapshot the named modifiers with the roll, so the report can still explain it
  // after the units and support have left the board.
  battle.drmBreakdown = battleDrmBreakdown(G, battle);
  let a = die(ctx, 6);
  let d = die(ctx, 6);
  if (machineGunsApplies(G, battle, "attacker")) a = Math.max(3, a);
  if (machineGunsApplies(G, battle, "defender")) d = Math.max(3, d);
  battle.attackerRoll = a;
  battle.defenderRoll = d;
  const differential = (a + attackDrm) - (d + defenceDrm);
  battle.diff = differential;
  const result = crt(differential);
  battle.attackerLosses = result.attackerLosses;
  battle.defenderLosses = result.defenderLosses;
  battle.decisive = result.decisive;
  battle.star = result.star;
  battle.doubleStar = result.doubleStar;
  battle.winner = result.victor;
  // 18.8: a decisive naval victory doubles the losing side's losses.
  if (result.decisive && battle.kind === "naval") {
    if (result.victor === "attacker") battle.defenderLosses *= 2;
    else battle.attackerLosses *= 2;
  }
  if (battle.trench) {
    battle.attackerLosses += 1;
  }
  // 19.4: the mine hits are part of the attacker's loss total, but are never
  // doubled by a decisive result and never trigger the trench penalty.
  if (!battle.notes.includes("noMines")) battle.attackerLosses += Math.max(0, battle.mines ?? 0);
  resolveRollOutcome(G, ctx, battle);
};

/** 19.4: an attacker retreating from mines still suffers this many hits. */
export const MINE_RETREAT_HITS = 2;

/** 19.4: offer the "retreat after two mine hits" choice at 3+ hits; if the attacked-from box is hostile the force is eliminated (19.7). */
const openMineRetreatDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
): boolean => {
  if (G.pending !== null || G.battle !== battle) return false;
  if (!isPower(battle.attacker)) return false;
  const mines = Math.max(0, battle.mines ?? 0);
  if (mines <= MINE_RETREAT_HITS) return false;
  openDecision(G, ctx, decision(
    "mineRetreat",
    battle.attacker,
    "19.4 mines: take all mine hits and fight on, or retreat after the first two hits",
    [
      option("continue", `Take all ${mines} mine hits and continue the battle`, undefined, false, `承受全部 ${mines} 次水雷命中并继续战斗`),
      option("retreat", `Retreat now and take only the first ${MINE_RETREAT_HITS} mine hits`, undefined, false, `立即撤退，只承受前 ${MINE_RETREAT_HITS} 次水雷命中`),
    ],
    {battle: true, space: battle.to, mines},
  ));
  return true;
};

/** 19.4: "continue" keeps all mine hits and rolls the dice; "retreat" caps at two, ends the battle as a loss, no dice. */
export const resolveMineRetreat = (G: ImperialElegyState, ctx: Ctx, optionId: string): boolean => {
  const battle = G.battle;
  const pending = G.pending;
  if (!battle || !pending || pending.kind !== "mineRetreat") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  G.pending = null;
  if (optionId === "retreat") {
    const total = Math.max(0, battle.mines ?? 0);
    const ignored = Math.max(0, total - MINE_RETREAT_HITS);
    battle.mines = MINE_RETREAT_HITS;
    // The battle never happens: only the two mine hits stand, and the attack is a
    // loss (`finishBattle` retreats the surviving ships to `from`).
    battle.attackerLosses = MINE_RETREAT_HITS;
    battle.defenderLosses = 0;
    battle.winner = "defender";
    battle.decisive = false;
    battle.diff = undefined;
    if (!battle.notes.includes("mineRetreat")) battle.notes.push("mineRetreat");
    recordDreadnoughtRequirement(G, battle);
    log(G, battle.attacker, "mineRetreat", {
      from: battle.from,
      space: battle.to,
      hits: battle.mines,
      ignored,
    });
    battle.stage = "lossesAttack";
    applyLosses(G, ctx, "attacker");
    return true;
  }
  // "Continue" fights on: the battle dice were deliberately not rolled while the
  // choice was open (19.3 step 1), so roll them now.
  if (battle.attackerRoll === undefined || battle.defenderRoll === undefined) {
    rollBattleDice(G, ctx, battle);
  } else {
    resolveRollOutcome(G, ctx, battle);
  }
  return true;
};

/** Complete a roll once mines/retreat are fixed: quota, dice, GW-05/GW-06 windows, loss step (shared paths). */
/** A091 Hydraulic Recoil (18.5): `**` both sides +1 (mandatory), `*` victor may inflict +1 to both; permanent, hence `persistent`. */
const hydraulicRecoilApplies = (G: ImperialElegyState, battle: BattleState): boolean =>
  G.persistent.hydraulicRecoil === true &&
  battle.hydraulicRecoilResolved !== true &&
  battle.attackerRoll !== undefined &&
  (battle.doubleStar === true || battle.star === true);

/** Apply the `**` row: both sides take +1 loss, no choice involved. */
const applyHydraulicRecoilLosses = (battle: BattleState): void => {
  battle.attackerLosses += 1;
  battle.defenderLosses += 1;
  battle.hydraulicRecoilResolved = true;
  if (!battle.notes.includes("hydraulicRecoil")) battle.notes.push("hydraulicRecoil");
};

/**
 * 18.6's loss step: 18.5's permanent CRT footnotes (`**` mandatory, `*` the victor's
 * option) apply before the attacker's step losses.  Shared by the dice path and the
 * post-dice GW-05/GW-06 card windows so a played card can never skip the recoil.
 */
const beginLossStep = (G: ImperialElegyState, ctx: Ctx, battle: BattleState): void => {
  // A091 / 18.5: the footnotes apply before the losses, in the same loss step.
  if (hydraulicRecoilApplies(G, battle)) {
    if (battle.doubleStar === true) {
      applyHydraulicRecoilLosses(battle);
    } else {
      // `*`: "the victor may opt to inflict +1 loss to both sides."
      const victor = battle.winner === "attacker"
        ? battle.attacker
        : defenderSupportPower(G, battle) ?? battle.attacker;
      battle.hydraulicRecoilPending = true;
      openDecision(G, ctx, decision(
        "hydraulicRecoil",
        victor,
        "Hydraulic Recoil: inflict +1 loss to both sides?",
        [
          option("apply", "Inflict +1 loss to both sides", undefined, false, "双方各 +1 损失"),
          option("decline", "No extra loss", undefined, false, "不增加损失"),
        ],
        {battle: true, hydraulicRecoil: true, promptKind: "hydraulicRecoil"},
      ));
      return;
    }
  }
  applyLosses(G, ctx, "attacker");
};

const resolveRollOutcome = (G: ImperialElegyState, ctx: Ctx, battle: BattleState): void => {
  recordDreadnoughtRequirement(G, battle);
  log(G, battle.attacker, "battleRoll", {
    from: battle.from,
    to: battle.to,
    attackerRoll: battle.attackerRoll,
    defenderRoll: battle.defenderRoll,
    attackDrm: battle.attackDrmTotal,
    defenceDrm: battle.defenceDrmTotal,
    differential: battle.diff,
    mines: battle.mines,
    attackerLosses: battle.attackerLosses,
    defenderLosses: battle.defenderLosses,
    winner: battle.winner,
  });
  battle.stage = "lossesAttack";
  // GW-05/GW-06 are played after the dice; open their response windows before any
  // losses are taken so `noRetreat` can still affect the retreat step.
  if (openAfterDiceWindow(G, ctx, battle, "attacker")) return;
  if (openAfterDiceWindow(G, ctx, battle, "defender")) return;
  // A091 / 18.5: the CRT footnotes apply before the losses, in the same loss step —
  // the shared helper resumes identically after a post-dice card window.
  beginLossStep(G, ctx, battle);
};

/** Units that may take a step loss: first from the main force (18.6 priority 1); `includeSupport` adds supporting armies. */
/** 5.3.1 / 5.1.6 / 18.6.2 / 18.6.3: ECs (and Zouave/elite colonial EF) have no steps; an EF takes one only without an army. */
const canTakeStepLoss = (unit: Unit, mainForce: Unit[]): boolean => {
  if (isEliteKind(unit.kind)) return false;
  if (unit.kind === "expeditionary") return !mainForce.some((other) => isArmyKind(other.kind));
  return true;
};

/** 18.6(2)/19.6: a one-step non-player (purple) unit would be eliminated, which is barred while a full-strength player army/naval unit shares its stack. */
const purpleLossLocked = (G: ImperialElegyState, unit: Unit): boolean => {
  if (isPower(unit.owner) || unit.steps > 1) return false;
  return Object.values(G.units).some(
    (other) =>
      other.id !== unit.id &&
      other.space === unit.space &&
      isPower(other.owner) &&
      (isArmyKind(other.kind) || isNavalKind(other.kind)) &&
      other.steps > 1,
  );
};

const lossCandidates = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
  includeSupport: boolean,
): Unit[] => {
  const ids = side === "attacker" ? battle.mainAttack : battle.mainDefense;
  const mainForce = ids
    .map((id) => unitById(G, id))
    .filter((u): u is Unit => u !== undefined && u.steps > 0);
  const main = mainForce.filter((u) => canTakeStepLoss(u, mainForce));
  const support: Unit[] = [];
  if (includeSupport) {
    const entries = side === "attacker" ? battle.supportAttack : battle.supportDefense;
    for (const entry of entries) {
      for (const id of entry.units) {
        const unit = unitById(G, id);
        if (!unit || unit.steps <= 0) continue;
        if (!isArmyKind(unit.kind)) continue;
        if (support.some((u) => u.id === unit.id)) continue;
        support.push(unit);
      }
    }
  }
  const sort = (a: Unit, b: Unit): number => {
    if (a.steps !== b.steps) return a.steps - b.steps;
    return a.id.localeCompare(b.id);
  };
  return [...main.sort(sort), ...support.sort(sort)].filter((unit) => !purpleLossLocked(G, unit));
};

const firstLossTaken = (battle: BattleState, side: "attacker" | "defender"): boolean =>
  side === "attacker" ? battle.firstLossAttack === true : battle.firstLossDefense === true;

const markFirstLoss = (battle: BattleState, side: "attacker" | "defender"): void => {
  if (side === "attacker") battle.firstLossAttack = true;
  else battle.firstLossDefense = true;
};

const recordCasualty = (
  battle: BattleState,
  side: "attacker" | "defender",
  target: Unit,
  eliminated: boolean,
  steps = 1,
): void => {
  const casualties = battle.casualties ?? (battle.casualties = {attacker: [], defender: []});
  const existing = casualties[side].find((entry) => entry.unitId === target.id);
  if (existing) {
    existing.steps += steps;
    existing.eliminated = eliminated;
    return;
  }
  casualties[side].push({unitId: target.id, owner: String(target.owner), kind: target.kind, steps, eliminated});
};

/** 18.6.3: remove the EF coupled to an army step loss and record it on the battle/report. */
const coupleEfLoss = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
  ef: Unit,
): void => {
  removeUnit(G, ef.id);
  battle.efCouplings = [...(battle.efCouplings ?? []), ef.id];
  // Record it among the casualties too, so the public result dialog lists the EF the
  // printed coupling destroyed.
  recordCasualty(battle, side, ef, true);
  log(G, isPower(ef.owner) ? ef.owner : undefined, "efLossCoupling", {
    space: ef.space,
    unit: ef.id,
    owner: ef.owner,
    side,
  });
};

const applyOneLoss = (
  G: ImperialElegyState,
  battle: BattleState,
  side: "attacker" | "defender",
  unitId?: string,
  includeSupport = false,
  options: {skipElimination?: boolean} = {},
): void => {
  const candidates = lossCandidates(G, battle, side, includeSupport);
  if (candidates.length === 0) return;
  // 19.4/19.6: a side with dreadnoughts must take the majority of its step losses
  // on them.  A player-supplied id stays authoritative (chooseLoss validates it
  // against the same restriction); the deterministic fallback uses the pool.
  const pool = withDreadnoughtPriority(battle, side, candidates);
  let target = unitId ? candidates.find((u) => u.id === unitId) : undefined;
  if (!target) {
    // Player units first; non-player units cannot be eliminated until all player
    // units in the stack are reduced (18.6).
    const playerUnits = pool.filter((u) => isPower(u.owner));
    target = (playerUnits.length > 0 ? playerUnits : pool)[0];
  }
  if (!target) return;
  markFirstLoss(battle, side);
  const taken = battle.lossesTaken ?? (battle.lossesTaken = {attacker: 0, defender: 0});
  taken[side] += 1;
  if (battle.kind === "naval" && target.kind === "dreadnought") {
    const counts = battle.dreadnoughtLosses ?? {attacker: 0, defender: 0};
    counts[side] += 1;
    battle.dreadnoughtLosses = counts;
  }
  if (target.kind === "eliteCorps" || target.kind === "expeditionary" || target.kind === "eliteColonialEf" || target.kind === "zouave") {
    removeUnit(G, target.id);
    recordCasualty(battle, side, target, true);
    return;
  }
  damageUnit(G, target.id, 1);
  // 18.6.3's first bullet: a force of EFs alone "can inflict a step loss on a
  // non-rebel army that is at full strength" but "cannot eliminate" it, so the loss
  // is recorded and the army stays on the board.
  if (options.skipElimination === true) {
    recordCasualty(battle, side, target, false);
    return;
  }
  const eliminate = !G.units[target.id];
  recordCasualty(battle, side, target, eliminate);
  if (eliminate) {
    // 30.0: a dreadnought eliminated in battle costs its owner 1 stability.  Record
    // the owner here (the unit is gone) and charge it when effects resolve.
    if (battle.kind === "naval" && target.kind === "dreadnought") {
      battle.dreadnoughtsSunk = [...(battle.dreadnoughtsSunk ?? []), String(target.owner)];
    }
    // 18.6.2/18.6.3: an eliminated ARMY also eliminates the EC/EF attached to its
    // stack.  A078's elite colonial EF and the Zouave are treated as ECs, so they go
    // with the army too; an eliminated squadron or dreadnought takes no EC with it.
    if (isArmyKind(target.kind)) {
      const attachedElite = Object.values(G.units).find(
        (u) => isEliteKind(u.kind) && u.space === target.space && u.owner === target.owner,
      );
      if (attachedElite) {
        removeUnit(G, attachedElite.id);
        // The counter is gone as a step loss, so the end-of-battle clause must not
        // announce the same destruction twice.
        battle.eliteBonusAttack = (battle.eliteBonusAttack ?? []).filter((id) => id !== attachedElite.id);
        battle.eliteBonusDefense = (battle.eliteBonusDefense ?? []).filter((id) => id !== attachedElite.id);
      }
      // 18.6.3: "When a force comprised of EFs and armies takes a step loss on an
      // army they must also eliminate an EF."
      const attachedEf = Object.values(G.units).find(
        (u) => u.kind === "expeditionary" && u.space === target.space && u.owner === target.owner,
      );
      if (attachedEf) coupleEfLoss(G, battle, side, attachedEf);
    }
  } else if (target.kind === "army") {
    // 18.6.3's third bullet as the per-unit fallback: when the chosen army of a
    // mixed force loses its last step, an EF of the same force goes with it.
    const attachedEf = Object.values(G.units).find(
      (u) => u.kind === "expeditionary" && u.space === target.space && u.owner === target.owner,
    );
    if (attachedEf) coupleEfLoss(G, battle, side, attachedEf);
  }
};

/** End a battle straight away when the last defender is removed pre-dice. */
const finishBattleBeforeDice = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  battle: BattleState,
  decisive: boolean,
): boolean => {
  battle.winner = "attacker";
  battle.decisive = decisive;
  if (decisive) G.flags.decisiveBattle = battle.to;
  if (!ctx) return false;
  if (!battle.notes.includes(decisive ? "decisiveVictory" : "battleWonBeforeDice")) {
    battle.notes.push(decisive ? "decisiveVictory" : "battleWonBeforeDice");
  }
  finishBattle(G, ctx);
  return true;
};

/** Units that still have steps; ECs/EFs/Zouaves have none (18.6.2/18.6.3), so A059's last-step check ignores them. */
const stepUnitsIn = (G: ImperialElegyState, space: SpaceId): Unit[] =>
  landUnitsIn(G, space).filter(
    (unit) =>
      (isArmyKind(unit.kind) || isNavalKind(unit.kind)) &&
      !isEliteKind(unit.kind) &&
      unit.kind !== "expeditionary" &&
      unit.steps > 0,
  );

/** Resolve A058/A059 pre-dice clauses (idempotent): A058 drops a fort 2 levels; A059 steps a main-defense army and can win decisively pre-dice. */
export const applyPreDiceCardEffects = (
  G: ImperialElegyState,
  battle: BattleState,
  ctx?: Ctx,
): void => {
  if (battle.notes.includes("siegeGuns") && !battle.notes.includes("siegeGunsApplied")) {
    const fort = G.spaces[battle.to]?.fort;
    if (fort) {
      const level = fort.level - 2;
      if (level < 1) G.spaces[battle.to].fort = null;
      else fort.level = Math.min(3, level) as 1 | 2 | 3;
    }
    battle.notes.push("siegeGunsApplied");
    // A fort that was the battle space's only defender and is now gone ends the
    // battle without dice.
    const remainingDefenders = landUnitsIn(G, battle.to).filter((u) =>
      hostileOwner(G, battle.attacker, u.owner),
    );
    if (!G.spaces[battle.to]?.fort && remainingDefenders.length === 0) {
      finishBattleBeforeDice(G, ctx, battle, false);
    }
  }
  if (battle.notes.includes("flankAttack") && !battle.notes.includes("flankAttackApplied")) {
    const target = lossCandidates(G, battle, "defender", false).find((unit) => isArmyKind(unit.kind));
    if (target) {
      applyOneLoss(G, battle, "defender", target.id, false);
      // A059's pre-dice step loss does not satisfy 18.6's "first CRT loss from the
      // main force" priority; reset the marker for the dice losses.
      battle.firstLossDefense = false;
    }
    battle.notes.push("flankAttackApplied");
    // "If this eliminates the last step in a space it triggers a decisive victory."
    // A 1-CP card cannot end a war, so finish the battle rather than writing a
    // war-level victory that classifyVictory would treat as a capital fall/surrender.
    const remainingDefenders = stepUnitsIn(G, battle.to);
    if (target && remainingDefenders.length === 0) {
      finishBattleBeforeDice(G, ctx, battle, true);
    }
  }
};

/** 18.6.3's first bullet: a battle force comprised exclusively of EFs. */
const isEfOnlyForce = (G: ImperialElegyState, battle: BattleState, side: "attacker" | "defender"): boolean => {
  const units = lossCandidates(G, battle, side, true);
  return units.length > 0 &&
    units.every((unit) => isEliteKind(unit.kind) || unit.kind === "expeditionary");
};

export const applyLosses = (G: ImperialElegyState, ctx: Ctx, side: "attacker" | "defender"): void => {
  const battle = G.battle;
  if (!battle) return;
  const losses = side === "attacker" ? battle.attackerLosses : battle.defenderLosses;
  const firstDone = firstLossTaken(battle, side);
  const includeSupport = firstDone;
  // 19.4/19.6: while a dreadnought quota is outstanding only dreadnoughts are legal
  // targets; afterwards the normal 18.6 candidates apply.
  const candidates = withDreadnoughtPriority(battle, side, lossCandidates(G, battle, side, includeSupport));
  const allCandidates = withDreadnoughtPriority(battle, side, lossCandidates(G, battle, side, true));
  if (losses <= 0 || candidates.length === 0) {
    if (side === "attacker") {
      battle.stage = "lossesDefense";
      applyLosses(G, ctx, "defender");
    } else {
      finishBattle(G, ctx);
    }
    return;
  }
  // 18.6.3's EF coupling is per unit: `applyOneLoss` removes one EF for every army
  // step loss the force takes (and on the elimination path), so no group pass here.
  // 18.6.3's first bullet: a force of only EFs cannot eliminate non-rebel armies
  // (full-strength armies can still suffer losses), so such a step reduces rather
  // than removes the army.
  const efOnlyBefore = isEfOnlyForce(G, battle, side);
  if (allCandidates.length <= 1 || losses >= allCandidates.length) {
    // Every loss can be applied without a real choice: take the first from the main
    // force, then allow supporting armies for the remainder.
    let allowSupport = includeSupport;
    for (let i = 0; i < losses; i += 1) {
      applyOneLoss(G, battle, side, undefined, allowSupport, {skipElimination: efOnlyBefore && i === losses - 1});
      allowSupport = true;
    }
    if (side === "attacker") {
      battle.stage = "lossesDefense";
      applyLosses(G, ctx, "defender");
    } else {
      finishBattle(G, ctx);
    }
    return;
  }
  // A minor defending alone has no player to pick a loss target; apply the engine's
  // priority order instead of offering the choice to the attacker.
  if (side === "defender" && !hasDefenderPlayer(G, battle)) {
    let allowSupport = includeSupport;
    for (let i = 0; i < losses; i += 1) {
      applyOneLoss(G, battle, side, undefined, allowSupport, {skipElimination: efOnlyBefore && i === losses - 1});
      allowSupport = true;
    }
    finishBattle(G, ctx);
    return;
  }
  // Let the side choose which unit takes the next loss.  The first loss is
  // restricted to the main force; later losses may hit supporting armies.
  const lossKindZh: Record<string, string> = {
    army: "军团",
    reserveArmy: "预备军团",
    eliteCorps: "精英军",
    expeditionary: "远征军",
    squadron: "分舰队",
    dreadnought: "无畏舰",
  };
  openDecision(G, ctx, decision(
    "combatLosses",
    side === "attacker" ? battle.attacker : defenderSupportPower(G, battle) ?? battle.defender,
    includeSupport
      ? "Choose a unit (main force or a supporting army) to take a step loss"
      : "Choose a unit in the main force to take a step loss",
    candidates.map((u) => {
      const isSupport =
        includeSupport && !(side === "attacker" ? battle.mainAttack : battle.mainDefense).includes(u.id);
      return {
        id: u.id,
        label: `${u.kind} (${u.steps} step${u.steps > 1 ? "s" : ""})${isSupport ? " · support" : ""}`,
        labelZh: `${lossKindZh[u.kind] ?? u.kind}（${u.steps} 步骤）${isSupport ? " · 支援" : ""}`,
      };
    }),
    {battle: true, side, remaining: losses, includeSupport},
  ));
};

export const chooseLoss = (G: ImperialElegyState, ctx: Ctx, unitId: string): void => {
  const battle = G.battle;
  const pending = G.pending;
  if (!battle || !pending || pending.kind !== "combatLosses") return;
  const side = (pending.context?.side as "attacker" | "defender") ?? "attacker";
  const includeSupport = pending.context?.includeSupport === true || firstLossTaken(battle, side);
  const candidates = withDreadnoughtPriority(battle, side, lossCandidates(G, battle, side, includeSupport));
  if (!candidates.some((unit) => unit.id === unitId)) return;
  // 18.6: "Non-player (purple) units cannot be eliminated unless all player units
  // in their stack are reduced."  A stack mixing the player's armies with an allied
  // minor's must lose the player's units first.
  const chosen = G.units[unitId];
  if (chosen && purpleLossLocked(G, chosen)) return;
  // 18.6.3: a loss group that is only EFs cannot eliminate a full-strength
  // non-rebel army (see `applyLosses`).
  const efOnlyLoss = isEfOnlyForce(G, battle, side);
  applyOneLoss(G, battle, side, unitId, includeSupport, {skipElimination: efOnlyLoss});
  const remaining = Number(pending.context?.remaining ?? 1) - 1;
  battle[pending.context?.side === "attacker" ? "attackerLosses" : "defenderLosses"] -= 1;
  G.pending = null;
  if (remaining > 0) {
    applyLosses(G, ctx, side);
    return;
  }
  if (side === "attacker") {
    battle.stage = "lossesDefense";
    applyLosses(G, ctx, "defender");
  } else {
    finishBattle(G, ctx);
  }
};

const moveUnitTo = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  const from = unit.space;
  if (from && G.spaces[from]) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
  }
  const state = G.spaces[to];
  if (!state) return;
  if (!state.units.includes(unit.id)) state.units.push(unit.id);
  unit.space = to;
};

const isPortSpace = (space: SpaceId): boolean => portBoxes(space).length > 0;

const enemyNavalIn = (G: ImperialElegyState, space: SpaceId, power: PowerOrMinor): boolean =>
  navalUnitsIn(G, space).some((unit) => {
    if (!isPower(unit.owner)) return false;
    // A non-player side is not a Power, so `atWar` cannot answer for it: a player's
    // ship in the box is simply hostile to it.
    if (!isPower(power)) return unit.owner !== power;
    return atWar(G, power, unit.owner);
  });

/** 19.7: the loser retreats to a friendly port or empty naval box, never the attacker's box; carried land units follow; overstacking allowed (5.5.3 later). */
/** 19.x "friendly to this side" for a player or non-player; `friendlySpace` throws for minor names, so use their own markers. */
/** 4.9.4: friendly means controlled/occupied by the power or a war ally; an influence-only neutral space is not friendly. */
const combatFriendlySpace = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  const holder = state.occupiedBy ?? state.control;
  if (!holder) return false;
  if (holder === power) return true;
  if (!isPower(holder)) return state.occupiedBy ? ownerFriendlyTo(G, power, holder) : state.ally === power;
  if (G.gw?.active) {
    const side = gwSideOfPower(G, power);
    return side !== null && gwSideOfPower(G, holder) === side;
  }
  if (G.war) {
    const attackers = [G.war.attacker, ...G.war.attackerAllies];
    const defenders = [G.war.defender, ...G.war.defenderAllies];
    return allied(G, holder, power) && [attackers, defenders].some((side) => side.includes(power) && side.includes(holder));
  }
  return allied(G, holder, power);
};

const friendlyToSide = (G: ImperialElegyState, space: SpaceId, side: PowerOrMinor): boolean => {
  if (isPower(side)) return combatFriendlySpace(G, space, side);
  const state = G.spaces[space];
  if (!state) return false;
  if (state.occupiedBy) return state.occupiedBy === side;
  return state.control === side || state.ally === side;
};

const navalRetreatDestinations = (
  G: ImperialElegyState,
  power: PowerOrMinor,
  from: SpaceId,
  attackerFrom?: SpaceId,
): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const id of neighboursOf(from)) {
    const state = G.spaces[id];
    if (!state) continue;
    if (isNavalBox(id)) {
      if (id === attackerFrom) continue;
      if (!enemyNavalIn(G, id, power)) out.push(id);
      continue;
    }
    if (!isPortSpace(id)) continue;
    if (!friendlyToSide(G, id, power)) continue;
    if (enemyNavalIn(G, id, power)) continue;
    out.push(id);
  }
  return out;
};

/** 19.7: the deterministic first legal retreat space for one naval force. */
const navalRetreatTarget = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  attackerFrom?: SpaceId,
): SpaceId | null => navalRetreatDestinations(G, power, from, attackerFrom)[0] ?? null;

/** The player deciding the naval loser's retreat: a defending player ship's owner, else the space's controller/ally. */
const navalRetreatPower = (G: ImperialElegyState, battle: BattleState): Power | undefined =>
  (battle.mainDefense
    .map((id) => unitById(G, id))
    .find((unit): unit is Unit => Boolean(unit) && isPower(unit!.owner))?.owner as Power | undefined)
  ?? defenderSupportPower(G, battle)
  ?? undefined;

/** Queue 18.8's decisive follow-up; it opens once the card/loss resolution clears `G.pending`, so nothing swallows it. */
const queueDecisiveFollowUp = (
  G: ImperialElegyState,
  battle: BattleState,
  advancedUnitIds: string[],
): void => {
  if (battle.kind !== "land") return;
  if (!battle.decisive) return;
  if (battle.trench) return;
  if (advancedUnitIds.length === 0) return;
  if (G.flags.decisiveBonusUsed === true) return;
  if (battle.notes.includes("decisiveFollowUpBattle")) return;
  G.flags.decisiveFollowUp = JSON.stringify({
    space: battle.to,
    power: battle.attacker,
    unitIds: advancedUnitIds,
  });
};

/** Open 18.8's choice (another battle or one free space) for a queued decisive win; no-op while a decision/battle is open. */
export const maybeOpenDecisiveFollowUp = (G: ImperialElegyState, ctx: Ctx | undefined): boolean => {
  if (G.settlementReviews?.length) return false;
  if (!ctx || G.pending !== null || G.battle !== null) return false;
  const raw = G.flags.decisiveFollowUp;
  if (typeof raw !== "string" || raw.length === 0) return false;
  delete G.flags.decisiveFollowUp;
  let data: {space?: SpaceId; power?: Power; unitIds?: string[]};
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    return false;
  }
  const space = data.space;
  const power = data.power;
  if (!space || !power || !G.spaces[space] || !G.powers[power]) return false;
  const unitIds = (data.unitIds ?? []).filter((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.space === space && !unit!.naval;
  });
  if (unitIds.length === 0) return false;
  const options = [];
  for (const id of neighboursOf(space)) {
    const state = G.spaces[id];
    if (!state || isNavalBox(id)) continue;
    const defenders = landUnitsIn(G, id).filter((unit) =>
      hostileOwner(G, power, unit.owner),
    );
    if (defenders.length > 0 || state.fort) {
      options.push(option(
        `battle:${id}`,
        `Another battle: ${spaceLabel(id, "en")}`,
        {action: "battle", space: id},
        false,
        `再战：${spaceLabel(id, "zh_CN")}`,
      ));
      continue;
    }
    if (combatFriendlySpace(G, id, power)) {
      options.push(option(
        `move:${id}`,
        `Move one space: ${spaceLabel(id, "en")}`,
        {action: "move", space: id},
        false,
        `移动一格：${spaceLabel(id, "zh_CN")}`,
      ));
    }
  }
  if (options.length === 0) return false;
  options.push(option("done", "Decline the decisive-battle bonus"));
  openDecision(G, ctx, decision(
    "decisiveBattle",
    power,
    "Decisive victory: take another land battle action or move one additional space for free",
    options,
    {battle: true, space, power, unitIds},
  ));
  return true;
};

/** Resolve the 18.8 follow-up; false for a stale/illegal option so the player can choose again. */
export const resolveDecisiveFollowUp = (G: ImperialElegyState, ctx: Ctx, optionId: string): boolean => {
  const pending = G.pending;
  if (!pending || pending.kind !== "decisiveBattle") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  const space = pending.context?.space as SpaceId | undefined;
  const power = pending.context?.power as Power | undefined;
  const unitIds = Array.isArray(pending.context?.unitIds) ? (pending.context?.unitIds as string[]) : [];
  if (!space || !power) return false;
  G.pending = null;
  G.flags.decisiveBonusUsed = true;
  if (optionId === "done") return true;
  const separator = optionId.indexOf(":");
  const action = separator === -1 ? optionId : optionId.slice(0, separator);
  const target = separator === -1 ? "" : optionId.slice(separator + 1);
  if (!target || !G.spaces[target]) return true;
  if (action === "battle") {
    const battle = beginLandBattle(G, ctx, power, space, target);
    if (!battle) {
      log(G, power, "decisiveFollowUpFailed", {space: target});
      return true;
    }
    if (!battle.notes.includes("decisiveFollowUpBattle")) battle.notes.push("decisiveFollowUpBattle");
    log(G, power, "decisiveFollowUpBattle", {from: space, to: target});
    return true;
  }
  if (action === "move") {
    const moving = unitIds.filter((id) => {
      const unit = G.units[id];
      return Boolean(unit) && unit!.space === space && !unit!.naval;
    });
    for (const id of moving) moveUnitTo(G, G.units[id], target);
    log(G, power, "decisiveFollowUpMove", {from: space, to: target, count: moving.length});
    return true;
  }
  return true;
};

/** 18.7 / 28.1.5 / 28.1.1: legal adjacent retreat spaces in printed order; a trench space may be entered even if enemy held. */
const landRetreatDestinations = (
  G: ImperialElegyState,
  space: SpaceId,
  retreatPower: Power | null,
): SpaceId[] => {
  const targetState = G.spaces[space];
  // 28.1.5's exception only applies when the force leaves a trench battle space; an
  // ordinary retreat still needs a friendly adjacent space.
  const leavingTrench = Boolean(targetState?.trench);
  return neighboursOf(space).filter((id) => {
    if (isNavalBox(id)) return false;
    if (leavingTrench && G.spaces[id]?.trench) return true;
    if (retreatPower) return combatFriendlySpace(G, id, retreatPower);
    const state = G.spaces[id];
    if (state?.occupiedBy) return state.occupiedBy === targetState?.control;
    return Boolean(state?.control) &&
      state.control === targetState?.control &&
      state.ally === targetState?.ally;
  });
};

/** 18.7 / 28.1.1: the first adjacent space a defeated land force retreats to. */
const landRetreatTarget = (
  G: ImperialElegyState,
  space: SpaceId,
  retreatPower: Power | null,
): SpaceId | null => landRetreatDestinations(G, space, retreatPower)[0] ?? null;

/** 18.7 / 28.1.1: each unit of a mixed force retreats to a space friendly to *it*; a minor uses the side's power. */
const unitRetreatPower = (unit: Unit, sidePower: Power | null): Power | null =>
  isPower(unit.owner) ? unit.owner : sidePower;

/** 18.7 / 28.1.1: one legal retreat assignment for part of a defeated force. */
export interface RetreatAssignment {
  unitId: string;
  space: SpaceId;
}

const encodeRetreatAssignments = (assignments: readonly RetreatAssignment[]): string =>
  `split:${assignments.map((entry) => `${entry.unitId}@${entry.space}`).join("|")}`;

const decodeRetreatAssignments = (optionId: string): RetreatAssignment[] | null => {
  if (!optionId.startsWith("split:")) return null;
  const out: RetreatAssignment[] = [];
  for (const part of optionId.slice("split:".length).split("|")) {
    if (part === "") continue;
    const at = part.indexOf("@");
    if (at <= 0 || at === part.length - 1) return null;
    out.push({unitId: part.slice(0, at), space: part.slice(at + 1)});
  }
  return out.length > 0 ? out : null;
};

/** 18.7 / 19.7: bound on one-page split-retreat enumeration; larger forces use the per-unit picker so every legal assignment stays reachable. */
export const SPLIT_RETREAT_OPTION_LIMIT = 512;

/** 18.7 / 19.7: number of per-unit retreat assignments, capped at `limit + 1` so a huge force never overflows. */
export const retreatAssignmentCount = (
  unitIds: readonly string[],
  unitDestinations: ReadonlyMap<string, readonly SpaceId[]>,
  limit = SPLIT_RETREAT_OPTION_LIMIT,
): number => {
  let product = 1;
  for (const id of unitIds) {
    const count = (unitDestinations.get(id) ?? []).length;
    if (count === 0) return 0;
    product *= count;
    if (product > limit) return limit + 1;
  }
  return product;
};

/** Every distinct per-unit retreat assignment, or `null` past `limit` (the live flow opens the per-unit picker instead). */
export const enumerateRetreatSplits = (
  unitIds: readonly string[],
  unitDestinations: ReadonlyMap<string, readonly SpaceId[]>,
  limit = SPLIT_RETREAT_OPTION_LIMIT,
): RetreatAssignment[][] | null => {
  if (unitIds.length <= 1) return [];
  if (retreatAssignmentCount(unitIds, unitDestinations, limit) > limit) return null;
  const out: RetreatAssignment[][] = [];
  const current: RetreatAssignment[] = [];
  const walk = (index: number): void => {
    if (index === unitIds.length) {
      if (new Set(current.map((entry) => entry.space)).size <= 1) return;
      out.push([...current]);
      return;
    }
    for (const space of unitDestinations.get(unitIds[index]) ?? []) {
      current.push({unitId: unitIds[index], space});
      walk(index + 1);
      current.pop();
    }
  };
  walk(0);
  return out;
};

/** 28.1.1/18.7: live retreat choices — group destinations first (plain ids, legacy fallback), then per-unit "split" assignments with both labels. */
const retreatChoiceOptions = (
  G: ImperialElegyState,
  units: readonly Unit[],
  unitDestinations: ReadonlyMap<string, SpaceId[]>,
  common: readonly SpaceId[],
): {id: string; label: string; labelZh: string; assignments: RetreatAssignment[]}[] => {
  const out: {id: string; label: string; labelZh: string; assignments: RetreatAssignment[]}[] = [];
  for (const spaceValue of common) {
    out.push({
      id: spaceValue,
      label: spaceLabel(spaceValue, "en"),
      labelZh: spaceLabel(spaceValue, "zh_CN"),
      assignments: units.map((unit) => ({unitId: unit.id, space: spaceValue})),
    });
  }
  for (const assignments of enumerateRetreatSplits(units.map((unit) => unit.id), unitDestinations) ?? []) {
    const split = assignments
      .map((entry) => {
        const unit = G.units[entry.unitId];
        return `${unit ? unit.kind : entry.unitId}→${spaceLabel(entry.space, "en")}`;
      })
      .join(", ");
    const splitZh = assignments
      .map((entry) => {
        const unit = G.units[entry.unitId];
        const kind = unit === undefined ? entry.unitId : unitKindLabel(unit.kind, "zh_CN");
        return `${kind}→${spaceLabel(entry.space, "zh_CN")}`;
      })
      .join("、");
    out.push({
      id: encodeRetreatAssignments(assignments),
      label: `Split: ${split}`,
      labelZh: `拆分：${splitZh}`,
      assignments,
    });
  }
  return out;
};

/** 18.7 / 19.7: one step of the per-unit retreat picker used when the full split table exceeds the page limit. */
const openUnitRetreatPick = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  power: Power,
  side: "attacker" | "defender",
  unitIds: readonly string[],
  unitDestinations: ReadonlyMap<string, readonly SpaceId[]>,
  common: readonly SpaceId[],
  picks: readonly RetreatAssignment[],
  cancelFort: PendingDecision["options"][number] | null,
): boolean => {
  const nextUnitId = unitIds.find((id) => !picks.some((pick) => pick.unitId === id));
  if (nextUnitId === undefined && cancelFort === null) return false;
  const unit = nextUnitId === undefined ? undefined : G.units[nextUnitId];
  const spaces = nextUnitId === undefined ? [] : (unitDestinations.get(nextUnitId) ?? []);
  const options = [
    ...spaces.map((space) => option(
      space,
      `${unit ? unitKindLabel(unit.kind, "en") : nextUnitId}: ${spaceLabel(space, "en")}`,
      {space, unitId: nextUnitId},
      false,
      `${unit ? unitKindLabel(unit.kind, "zh_CN") : nextUnitId}：${spaceLabel(space, "zh_CN")}`,
    )),
    ...(cancelFort !== null ? [cancelFort] : []),
  ];
  battle.stage = "retreat";
  openDecision(G, ctx, decision(
    "combatRetreat",
    power,
    `Retreat: choose the space for the ${unit ? unitKindLabel(unit.kind, "en") : nextUnitId ?? "unit"}`,
    options,
    {
      battle: true,
      space: battle.to,
      side,
      destinations: common,
      unitIds: [...unitIds],
      unitDestinations: Object.fromEntries([...unitDestinations.entries()]),
      retreatMode: "unit",
      retreatUnitId: nextUnitId ?? null,
      retreatPicks: picks.map((pick) => ({unitId: pick.unitId, space: pick.space})),
    },
    undefined,
    `撤退：选择${unit ? unitKindLabel(unit.kind, "zh_CN") : nextUnitId ?? "单位"}的撤退目的地`,
  ));
  return true;
};

/** 28.2: prior to GW turn 1 a friendly fort may be removed to cancel a retreat. */
const GW_FORT_CANCEL_RETREAT = "cancelRetreatFort";

const friendlyFortInSpace = (
  G: ImperialElegyState,
  space: SpaceId,
  power: Power,
): boolean => {
  const state = G.spaces[space];
  const fort = state?.fort;
  if (!fort) return false;
  if (fort.power === power) return true;
  return isPower(fort.power) ? allied(G, power, fort.power) : state.ally === power;
};

/** 28.2: pre-GW-turn-1 a friendly fort may be removed to cancel a retreat; not an empty space, and not the Indian fort. */
const gwFortCancelRetreatOption = (
  G: ImperialElegyState,
  battle: BattleState,
  retreatPower: Power | null,
  retreatingUnits: readonly Unit[],
): PendingDecision["options"][number] | null => {
  if (battle.kind !== "land") return null;
  if (G.gw?.active !== true || G.gw.turn !== 0) return null;
  if (retreatPower === null) return null;
  if (!retreatingUnits.some((unit) => G.units[unit.id] !== undefined)) return null;
  if (!friendlyFortInSpace(G, battle.to, retreatPower)) return null;
  // 28.2: "Exception: The Indian fort [33.2.3] cannot be removed to cancel a retreat."
  if (G.spaces[battle.to]?.fort?.indian === true) return null;
  return option(
    GW_FORT_CANCEL_RETREAT,
    "Remove a friendly fort to cancel the retreat",
    {space: battle.to},
    false,
    "移除友方要塞以取消撤退",
  );
};

/** 28.2: during the GW a defending fort that survives a battle drops one level. */
const degradeGwFortAfterBattle = (G: ImperialElegyState, space: SpaceId): void => {
  if (G.gw?.active !== true) return;
  const fort = G.spaces[space]?.fort;
  if (!fort) return;
  if (fort.level <= 1) {
    G.spaces[space].fort = null;
    log(G, undefined, "gwFortDegraded", {space, level: 0});
    return;
  }
  fort.level = (fort.level - 1) as 1 | 2 | 3;
  log(G, undefined, "gwFortDegraded", {space, level: fort.level});
};

/** Destinations legal for every unit in the force (group choices preserved). */
const commonDestinations = (
  units: readonly Unit[],
  unitDestinations: ReadonlyMap<string, SpaceId[]>,
): SpaceId[] => {
  if (units.length === 0) return [];
  const first = unitDestinations.get(units[0].id) ?? [];
  return first.filter((candidate) =>
    units.every((unit) => (unitDestinations.get(unit.id) ?? []).includes(candidate)),
  );
};

/** 18.7/28.1.1: move every unit out, chosen or first legal space; a unit with none is eliminated.  Returns how many moved. */
const applyRetreatAssignments = (
  G: ImperialElegyState,
  battle: BattleState,
  units: readonly Unit[],
  sidePower: Power | null,
  fallbackToControl = false,
  side: "attacker" | "defender" = "defender",
): number => {
  const chosen = new Map((battle.retreatAssignments ?? []).map((entry) => [entry.unitId, entry.space]));
  let moved = 0;
  for (const unit of units) {
    if (unit.kind === "rebelArmy") {
      removeUnit(G, unit.id);
      continue;
    }
    const power = unitRetreatPower(unit, sidePower);
    // A per-unit assignment list is authoritative: an uncovered unit (no legal space
    // of its own) is eliminated instead of being dragged to another contingent's group
    // destination.  Legacy callers that only set `retreatTo` still move the whole force.
    const legacyGroup = battle.retreatAssignments === undefined ? battle.retreatTo : undefined;
    // A minor defender alone has no player seat: an ordinary 18.7 retreat falls back to
    // the neighbours with the same control/ally (`landRetreatTarget(..., null)`).
    const fallback = power === null && !fallbackToControl
      ? null
      : landRetreatTarget(G, battle.to, power);
    const space = chosen.get(unit.id) ?? legacyGroup ?? fallback;
    if (space === null) {
      // 18.7/19.7: a unit that cannot retreat is eliminated, and the battle's public
      // report must count it as a casualty — otherwise a counter vanishes from the
      // board with nothing saying why (C04).  Like 19.7's ship, it records its whole
      // strength without adding a CRT step to `lossesTaken`.
      recordCasualty(battle, side, unit, true, Math.max(1, unit.steps));
      removeUnit(G, unit.id);
      continue;
    }
    moveUnitTo(G, unit, space);
    moved += 1;
  }
  return moved;
};

/** 19.8: after losing, the naval winner may move participating units (and a carried land unit) into adjacent friendly ports; the port-only counterpart of 19.1. */
export interface NavalPortContinuationPlan {
  /** The naval box the winning fleet occupies. */
  space: SpaceId;
  /** Surviving participating units: the ships plus any accompanying land unit. */
  unitIds: string[];
  /** Adjacent friendly ports that can hold the whole force together. */
  destinations: SpaceId[];
  /** 19.8 "space(s)": each unit's own legal ports (5.5.4 per unit), so a force can split or stay at sea. */
  unitDestinations: Record<string, SpaceId[]>;
  /** The attacker and any joint-operation power that took part. */
  powers: Power[];
}

/** One unit's 19.8 destination; `null` means the unit stays at sea. */
interface NavalPortSplitAssignment {
  unitId: string;
  space: SpaceId | null;
}

/** 19.8: the winning fleet's legal adjacent friendly ports (port-only). */
const navalPortContinuationPlan = (
  G: ImperialElegyState,
  battle: BattleContinuation,
): NavalPortContinuationPlan | null => {
  if (battle.kind !== "naval") return null;
  // `finishBattle` treats an unrecorded winner as the attacker's; keep the two in step.
  if ((battle.winner ?? "attacker") !== "attacker") return null;
  // A port victory displaces the attackers back to the sea (19.9); the printed 19.8
  // move is the post-battle move of a fleet that fought in a naval box.
  if (!isNavalBox(battle.to)) return null;
  const ships = battle.mainAttack
    .map((id) => G.units[id])
    .filter((unit): unit is Unit =>
      Boolean(unit) && unit!.naval === true && unit!.steps > 0 && unit!.space === battle.to,
    );
  if (ships.length === 0) return null;
  const powers = new Set<Power>([battle.attacker]);
  for (const owner of battle.forceOwners?.attacker ?? []) if (isPower(owner)) powers.add(owner);
  const powerOrder = [...powers].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b));
  const effectivePower = (unit: Unit): Power =>
    isPower(unit.owner) ? unit.owner : battle.attacker;
  const land = unitsIn(G, battle.to).filter(
    (unit) => unit.naval !== true && powers.has(effectivePower(unit)),
  );
  const movers = [...ships, ...land];
  const adjacentPorts = Object.values(SPACES)
    .filter(
      (def) =>
        def.ports?.includes(battle.to) === true &&
        !isNavalBox(def.id) &&
        Boolean(G.spaces[def.id]),
    )
    .map((def) => def.id);
  // Per-unit destinations: friendly to the unit's own power, no hostile occupants,
  // and the unit alone fits (5.5.4 / 5.5.3).
  const unitDestinations: Record<string, SpaceId[]> = {};
  for (const unit of movers) {
    const power = effectivePower(unit);
    const allowed = adjacentPorts.filter((port) => {
      if (!combatFriendlySpace(G, port, power)) return false;
      if (navalUnitsIn(G, port).some((other) => hostileOwner(G, power, other.owner))) return false;
      if (landUnitsIn(G, port).some((other) => hostileOwner(G, power, other.owner))) return false;
      return movementEndProblem(G, port, [unit]) === null;
    });
    allowed.sort((a, b) => a.localeCompare(b, "en"));
    unitDestinations[unit.id] = allowed;
  }
  // Whole-force destinations keep the group choice and its stricter "friendly to
  // every participating power" test.
  const destinations: SpaceId[] = [];
  for (const port of adjacentPorts) {
    if (!powerOrder.every((power) => combatFriendlySpace(G, port, power))) continue;
    const hostileShips = navalUnitsIn(G, port).some((unit) =>
      powerOrder.some((power) => hostileOwner(G, power, unit.owner)),
    );
    if (hostileShips) continue;
    const hostileLand = landUnitsIn(G, port).some((unit) =>
      powerOrder.some((power) => hostileOwner(G, power, unit.owner)),
    );
    if (hostileLand) continue;
    // 5.5.4: this is a movement, not a retreat, so the port capacity is real.
    if (movementEndProblem(G, port, movers) !== null) continue;
    destinations.push(port);
  }
  destinations.sort((a, b) => a.localeCompare(b, "en"));
  return {
    space: battle.to,
    unitIds: movers.map((unit) => unit.id),
    destinations,
    unitDestinations,
    powers: powerOrder,
  };
};

/** Does this concrete per-unit assignment violate 5.5.3/5.5.4 at any port? */
const navalPortSplitProblem = (
  G: ImperialElegyState,
  movers: readonly Unit[],
  assignments: readonly {unitId: string; space: SpaceId}[],
  unitDestinations: Readonly<Record<string, readonly SpaceId[]>>,
): boolean => {
  const groups = new Map<SpaceId, Unit[]>();
  for (const entry of assignments) {
    const unit = movers.find((candidate) => candidate.id === entry.unitId);
    if (!unit) return true;
    if (!(unitDestinations[entry.unitId] ?? []).includes(entry.space)) return true;
    const group = groups.get(entry.space) ?? [];
    if (group.some((candidate) => candidate.id === unit.id)) return true;
    group.push(unit);
    groups.set(entry.space, group);
  }
  for (const [space, units] of groups) {
    if (movementEndProblem(G, space, units) !== null) return true;
  }
  return false;
};

/** 19.8: option-list bound; above it the complete per-unit chooser replaces a lossy cover. */
export const NAVAL_PORT_SPLIT_OPTION_LIMIT = 512;

/** 19.8: distinct split assignments (some move, not all to one port); fully enumerated to the limit, else the per-unit chooser. */
const enumerateNavalPortSplits = (
  G: ImperialElegyState,
  movers: readonly Unit[],
  unitDestinations: Readonly<Record<string, readonly SpaceId[]>>,
  limit = NAVAL_PORT_SPLIT_OPTION_LIMIT,
): NavalPortSplitAssignment[][] => {
  const ids = movers.map((unit) => unit.id);
  if (ids.length === 0) return [];
  const valid = (assignment: readonly NavalPortSplitAssignment[]): boolean => {
    const assigned = assignment.filter(
      (entry): entry is {unitId: string; space: SpaceId} => entry.space !== null,
    );
    if (assigned.length === 0) return false;
    // All units moving to one port is the plain group option, not a split.
    if (assigned.length === ids.length && new Set(assigned.map((entry) => entry.space)).size === 1) {
      return false;
    }
    return !navalPortSplitProblem(G, movers, assigned, unitDestinations);
  };
  let product = 1;
  for (const id of ids) {
    product *= (unitDestinations[id] ?? []).length + 1; // + "stay at sea"
    if (product > limit) break;
  }
  if (product <= limit) {
    const out: NavalPortSplitAssignment[][] = [];
    const current: NavalPortSplitAssignment[] = [];
    const walk = (index: number): void => {
      if (index === ids.length) {
        if (valid(current)) out.push([...current]);
        return;
      }
      const destinations = unitDestinations[ids[index]] ?? [];
      for (const space of [...destinations, null] as (SpaceId | null)[]) {
        current.push({unitId: ids[index], space});
        walk(index + 1);
        current.pop();
      }
    };
    walk(0);
    return out;
  }
  // Too many combinations for one option list: the caller opens the complete
  // per-unit chooser instead (never a lossy deterministic cover).
  return [];
};

/** 19.8: number of per-unit assignments the complete chooser would enumerate. */
const navalPortSplitProduct = (
  movers: readonly Unit[],
  unitDestinations: Readonly<Record<string, readonly SpaceId[]>>,
): number => {
  let product = 1;
  for (const unit of movers) {
    product *= (unitDestinations[unit.id] ?? []).length + 1;
    if (!Number.isFinite(product)) return Number.MAX_SAFE_INTEGER;
  }
  return product;
};

/** 19.8 split option label, grouped per port and deterministic, in both languages. */
const navalPortSplitLabel = (
  assignments: readonly NavalPortSplitAssignment[],
  movers: readonly Unit[],
  locale: "en" | "zh_CN" = "en",
): string => {
  const counts = new Map<SpaceId, number>();
  for (const entry of assignments) {
    if (entry.space === null) continue;
    counts.set(entry.space, (counts.get(entry.space) ?? 0) + 1);
  }
  const separator = locale === "zh_CN" ? "、" : ", ";
  const parts = [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "en"))
    .map(([space, count]) => `${count}→${spaceLabel(space, locale)}`);
  const staying = movers.length - [...counts.values()].reduce((sum, count) => sum + count, 0);
  if (staying > 0) parts.push(locale === "zh_CN" ? `${staying} 艘留在海上` : `${staying} staying at sea`);
  return locale === "zh_CN" ? `拆分：${parts.join(separator)}（19.8）` : `Split: ${parts.join(separator)} (19.8)`;
};

/** 19.8: open the winner's port-only continuation; `continuation` marks a waiting 19.1 decision; false when no port is reachable. */
export const openNavalPortContinuationDecision = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  battle: BattleContinuation,
  continuation = false,
): boolean => {
  if (ctx === undefined) return false;
  if (G.pending !== null || G.battle !== null) return false;
  const plan = navalPortContinuationPlan(G, battle);
  if (plan === null) return false;
  const movers = plan.unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && unit!.space === plan.space && unit!.steps > 0);
  const splits = enumerateNavalPortSplits(G, movers, plan.unitDestinations);
  const custom = navalPortSplitProduct(movers, plan.unitDestinations) > NAVAL_PORT_SPLIT_OPTION_LIMIT;
  if (plan.destinations.length === 0 && splits.length === 0 && !custom) return false;
  const options = plan.destinations.map((dest) =>
    option(
      dest,
      `Move into the friendly port ${spaceLabel(dest, "en")} (19.8)`,
      {space: dest},
      false,
      `移入友方港口 ${spaceLabel(dest, "zh_CN")}（19.8）`,
    ),
  );
  for (const assignments of splits) {
    options.push(
      option(`split:${assignments
        .filter((entry) => entry.space !== null)
        .map((entry) => `${entry.unitId}@${entry.space}`)
        .join("|")}`, navalPortSplitLabel(assignments, movers), {assignments}, false, navalPortSplitLabel(assignments, movers, "zh_CN")),
    );
  }
  if (custom) {
    options.push(option("custom", "Choose each unit's port individually (complete 19.8 split)"));
  }
  options.push(option("stay", "Stay at sea (finish the battle here)"));
  openDecision(G, ctx, decision(
    "navalPortContinuation",
    battle.attacker,
    "19.8: move any participating units into adjacent friendly port space(s), or stay at sea",
    options,
    {
      space: plan.space,
      unitIds: plan.unitIds,
      destinations: plan.destinations,
      unitDestinations: plan.unitDestinations,
      powers: plan.powers,
      continuation,
    },
  ));
  return true;
};

/** 19.8: one step of the complete per-unit chooser above the option limit; "stay" leaves the whole force at sea. */
const openNavalPortUnitStep = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  context: Record<string, unknown>,
  index: number,
  assignments: readonly NavalPortSplitAssignment[],
): boolean => {
  const unitIds = Array.isArray(context.unitIds)
    ? (context.unitIds as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const unitId = unitIds[index];
  const unit = unitId === undefined ? undefined : G.units[unitId];
  if (!unit || unit.space !== context.space || unit.steps <= 0) return false;
  const raw = context.unitDestinations;
  const unitDestinations = raw !== null && typeof raw === "object" ? (raw as Record<string, SpaceId[]>) : {};
  const options = [];
  const assignedUnitsAt = (port: SpaceId): Unit[] =>
    assignments
      .filter((entry) => entry.space === port)
      .map((entry) => G.units[entry.unitId])
      .filter((candidate): candidate is Unit => Boolean(candidate));
  for (const port of unitDestinations[unit.id] ?? []) {
    if (movementEndProblem(G, port, [...assignedUnitsAt(port), unit]) !== null) continue;
    const label = `Move ${unit.id} into the friendly port ${spaceLabel(port, "en")}`;
    options.push(option(`to:${port}`, label, undefined, false, `移动 ${unit.id} 进入友方港口 ${spaceLabel(port, "zh_CN")}`));
  }
  options.push(option("sea", "Leave this unit at sea"));
  options.push(option("stay", "Leave the whole force at sea"));
  openDecision(G, ctx, decision(
    "navalPortContinuation",
    power,
    `19.8 complete split: choose a port for ${unit.id} (${index + 1}/${unitIds.length})`,
    options,
    {...context, stage: "unit", index, assignments: [...assignments]},
    undefined,
    `19.8 逐个分配：为 ${unit.id} 选择港口（${index + 1}/${unitIds.length}）`,
  ));
  return true;
};

/** 19.8: resolve the port continuation; "stay" hands over to a waiting 19.1 continuation, and only a whole-force move consumes it. */
export const resolveNavalPortContinuation = (
  G: ImperialElegyState,
  ctx: Ctx,
  optionId: string,
): boolean => {
  const pending = G.pending;
  if (!pending || pending.kind !== "navalPortContinuation") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  const context = pending.context ?? {};
  const space = typeof context.space === "string" ? (context.space as SpaceId) : "";
  const destinations = Array.isArray(context.destinations)
    ? (context.destinations as unknown[]).filter((id): id is SpaceId => typeof id === "string")
    : [];
  const unitIds = Array.isArray(context.unitIds)
    ? (context.unitIds as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const rawUnitDestinations = context.unitDestinations;
  const unitDestinations: Record<string, SpaceId[]> | undefined =
    rawUnitDestinations !== null && typeof rawUnitDestinations === "object"
      ? Object.fromEntries(
        Object.entries(rawUnitDestinations as Record<string, unknown>).map(([unitId, value]) => [
          unitId,
          Array.isArray(value) ? value.filter((id): id is SpaceId => typeof id === "string") : [],
        ]),
      )
      : undefined;
  if (space === "" || !G.spaces[space]) return false;
  const units = unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && unit!.space === space && unit!.steps > 0);
  const baseContext: Record<string, unknown> = {
    ...context,
    space,
    destinations,
    unitIds,
    unitDestinations: unitDestinations ?? {},
  };

  const applyStay = (): boolean => {
    G.pending = null;
    const continuation = context.continuation === true ? G.navalContinuation ?? null : null;
    G.navalContinuation = continuation;
    log(G, pending.power, "navalPortContinuation", {
      from: space,
      stopped: true,
      units: units.length,
    });
    if (continuation !== null) openNavalContinuationDecision(G, ctx, continuation);
    // A stale continuation (no legal destination left) is consumed rather than
    // parked for a later battle.
    if (G.pending === null) G.navalContinuation = null;
    return true;
  };

  const applyAssignments = (parsed: readonly {unitId: string; space: SpaceId}[]): boolean => {
    if (parsed.length === 0) return applyStay();
    const byId = new Map(units.map((unit) => [unit.id, unit]));
    const seen = new Set<string>();
    for (const entry of parsed) {
      if (seen.has(entry.unitId)) return false;
      seen.add(entry.unitId);
      if (!byId.has(entry.unitId)) return false;
      if (!(unitDestinations?.[entry.unitId] ?? []).includes(entry.space)) return false;
    }
    const movers = parsed
      .map((entry) => byId.get(entry.unitId))
      .filter((unit): unit is Unit => unit !== undefined);
    if (navalPortSplitProblem(G, movers, parsed, unitDestinations ?? {})) return false;
    G.pending = null;
    for (const entry of parsed) {
      const unit = byId.get(entry.unitId);
      if (unit) moveUnitTo(G, unit, entry.space);
    }
    // 19.1: "The active player will be able to finish their naval movement."  Only the
    // units that entered a port give up the interrupted movement; a partial 19.8 move
    // leaves the rest at sea still able to finish it.
    const remaining = units.filter((unit) => unit.space === space && unit.steps > 0);
    const waitingContinuation = context.continuation === true ? G.navalContinuation ?? null : null;
    G.navalContinuation = waitingContinuation === null || remaining.length === 0
      ? null
      : {...waitingContinuation, unitIds: remaining.map((unit) => unit.id)};
    const distinct = [...new Set(parsed.map((entry) => entry.space))].sort((a, b) =>
      a.localeCompare(b, "en"),
    );
    log(G, pending.power, "navalPortContinuation", {
      from: space,
      to: distinct[0],
      destinations: distinct.join(","),
      units: parsed.length,
      split: true,
    });
    if (G.navalContinuation !== null) {
      openNavalContinuationDecision(G, ctx, G.navalContinuation);
      // A stale continuation (no legal destination left) is consumed rather than
      // parked for a later battle.
      if (G.pending === null) G.navalContinuation = null;
    }
    return true;
  };

  if (context.stage === "unit") {
    if (optionId === "stay") return applyStay();
    const index = Number(context.index);
    if (!Number.isInteger(index) || index < 0 || index >= unitIds.length) return false;
    const unit = units.find((candidate) => candidate.id === unitIds[index]);
    if (!unit) return false;
    const assignments = Array.isArray(context.assignments)
      ? (context.assignments as NavalPortSplitAssignment[]).filter(
        (entry) => entry !== null && typeof entry === "object" && typeof entry.unitId === "string",
      )
      : [];
    let next: NavalPortSplitAssignment[];
    if (optionId === "sea") {
      next = [...assignments, {unitId: unit.id, space: null}];
    } else if (optionId.startsWith("to:")) {
      const port = optionId.slice("to:".length) as SpaceId;
      if (!(unitDestinations?.[unit.id] ?? []).includes(port)) return false;
      const already = assignments
        .filter((entry) => entry.space === port)
        .map((entry) => G.units[entry.unitId])
        .filter((candidate): candidate is Unit => Boolean(candidate));
      if (movementEndProblem(G, port, [...already, unit]) !== null) return false;
      next = [...assignments, {unitId: unit.id, space: port}];
    } else {
      return false;
    }
    G.pending = null;
    if (index + 1 < unitIds.length) {
      return openNavalPortUnitStep(G, ctx, pending.power, baseContext, index + 1, next);
    }
    const moved = next.filter(
      (entry): entry is {unitId: string; space: SpaceId} => entry.space !== null,
    );
    return applyAssignments(moved);
  }

  if (optionId === "custom") {
    G.pending = null;
    return openNavalPortUnitStep(G, ctx, pending.power, baseContext, 0, []);
  }

  if (optionId.startsWith("split:")) {
    const parsed = decodeRetreatAssignments(optionId);
    if (!parsed || parsed.length === 0) return false;
    return applyAssignments(parsed);
  }

  const to = optionId === "stay" ? null : (optionId as SpaceId);
  if (to === null) return applyStay();
  if (!destinations.includes(to)) return false;
  if (movementEndProblem(G, to, units) !== null) return false;
  G.pending = null;
  for (const unit of units) moveUnitTo(G, unit, to);
  G.navalContinuation = null;
  log(G, pending.power, "navalPortContinuation", {from: space, to, units: units.length});
  return true;
};

/** Capture the public report before `G.battle` clears; `lossesTaken` (not the CRT budget) records the real cost; the log id keeps it stable. */
const buildBattleReport = (
  G: ImperialElegyState,
  battle: BattleState,
  winner: "attacker" | "defender",
): BattleReport => ({
  id: `battle-${G.turn}-${G.nextLogId}-${battle.kind}-${battle.to}`,
  kind: battle.kind,
  from: battle.from,
  to: battle.to,
  attacker: battle.attacker,
  defender: battle.defender,
  defenderNonPlayer: battle.defenderNonPlayer,
  winner,
  decisive: battle.decisive,
  attackerRoll: battle.attackerRoll,
  defenderRoll: battle.defenderRoll,
  differential: battle.diff,
  attackerDrm: battle.attackDrmTotal ?? battle.attackerDrm,
  defenderDrm: battle.defenceDrmTotal ?? battle.defenderDrm,
  drmSources: battle.drmBreakdown ?? battle.drmSources,
  attackerLosses: battle.lossesTaken?.attacker ?? 0,
  defenderLosses: battle.lossesTaken?.defender ?? 0,
  attackerUnits: [...(battle.casualties?.attacker ?? [])],
  defenderUnits: [...(battle.casualties?.defender ?? [])],
  efCouplings: [...(battle.efCouplings ?? [])],
  mines: Math.max(0, battle.mines ?? 0),
  trench: battle.trench === true,
  retreatTo: battle.retreatTo,
  noRetreat: battle.notes.includes("noRetreat"),
  turn: G.turn,
});

/** 18.7.1: main-attack land units still present and able to advance; synthetic battles without a recorded main force fall back to the attacker's army in `from`. */
const landAdvanceCandidates = (G: ImperialElegyState, battle: BattleState): Unit[] => {
  const inPlace = (unit: Unit | undefined): unit is Unit =>
    Boolean(unit) && unit!.naval !== true && unit!.steps > 0 &&
    (unit!.space === battle.from || unit!.space === battle.to);
  if (battle.mainAttack.length > 0) {
    return battle.mainAttack
      .map((id) => G.units[id])
      .filter(inPlace);
  }
  return landUnitsIn(G, battle.from).filter((unit) => unit.owner === battle.attacker);
};

/** Open/reopen the 18.7.1 advance choice: first pick is mandatory, later picks are optional. */
const openCombatAdvanceDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  battle: BattleState,
  candidates: readonly string[],
  chosen: readonly string[],
): void => {
  const remaining = candidates.filter((id) => !chosen.includes(id));
  const options = remaining.map((id) => {
    const unit = G.units[id];
    const label = unit ? `${unitKindLabel(unit.kind, "en")} (${unit.steps} step${unit.steps > 1 ? "s" : ""})` : id;
    const zh = unit ? `${unitKindLabel(unit.kind, "zh_CN")}（${unit.steps} 步）` : id;
    return option(id, `Advance ${label}`, {unitId: id}, false, `推进 ${zh}`);
  });
  if (chosen.length > 0) {
    options.push(option("done", "Finish advance", undefined, false, "完成推进"));
  }
  battle.stage = "advance";
  openDecision(G, ctx, decision(
    "combatAdvance",
    battle.attacker,
    chosen.length === 0
      ? "18.7.1: choose at least one main-force unit to advance into the defending space"
      : "18.7.1: choose any other main-force units to advance, or finish",
    options,
    {battle: true, side: "attacker", candidates: [...candidates], chosen: [...chosen]},
    undefined,
    chosen.length === 0
      ? "18.7.1：选择至少一支主攻部队推进到防守空间"
      : "18.7.1：选择其他要推进的主攻部队，或完成推进",
  ));
};

/** Resolve the 18.7.1 advance selection and continue `finishBattle`; false for a stale option. */
export const resolveCombatAdvance = (
  G: ImperialElegyState,
  ctx: Ctx,
  optionId: string,
): boolean => {
  const battle = G.battle;
  const pending = G.pending;
  if (!battle || !pending || pending.kind !== "combatAdvance") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  const candidates = Array.isArray(pending.context?.candidates)
    ? (pending.context.candidates as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const chosen = Array.isArray(pending.context?.chosen)
    ? (pending.context.chosen as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  if (optionId === "done") {
    if (chosen.length === 0) return false;
    G.pending = null;
    battle.advanceUnitIds = [...chosen];
    finishBattle(G, ctx);
    return true;
  }
  if (!candidates.includes(optionId) || chosen.includes(optionId)) return false;
  const nextChosen = [...chosen, optionId];
  const remaining = candidates.filter((id) => !nextChosen.includes(id));
  G.pending = null;
  if (remaining.length > 0) {
    openCombatAdvanceDecision(G, ctx, battle, candidates, nextChosen);
    return true;
  }
  battle.advanceUnitIds = nextChosen;
  finishBattle(G, ctx);
  return true;
};

/** Finish a battle: 18.7 land retreat/advance, 19.7/19.8/19.9 naval retreat/displacement/fort; GW-06 `noRetreat` applies to both. */
export const finishBattle = (G: ImperialElegyState, ctx: Ctx): void => {
  const battle = G.battle;
  if (!battle) return;
  battle.reviewStart ??= battleStart(G, battle);
  const winner = battle.winner ?? "attacker";
  const loser = winner === "attacker" ? "defender" : "attacker";
  const noRetreat = battle.notes.includes("noRetreat");
  // 28.1.2: a trench battle fought from inside the space has from === to.
  const intraSpace = battle.kind === "land" && battle.from === battle.to;
  // Unlike an adjacent attack or an Attacker advantage side flipping the initial
  // capture, 28.1.1 only forces a retreat in a same-space trench battle when
  // the advantageous side (not necessarily the current attacker seat) wins.
  // A Deadlock win, a failed attack or a win from the other advantage side
  // shifts or preserves the marker without expelling the opponent.
  const trenchAttackWins = battle.trench &&
    winsAdvantagedTrenchAttack(G.spaces[battle.to].trench?.status, trenchWinnerRole(G, battle, winner));
  // 21.4: under enemy-power defence, rebels in the battle space stand out of the
  // battle and are neither retreated nor eliminated by its result.  A rebel-only
  // defence is still a real battle, so its rebels are combat defenders.
  const defenderCombatUnits = (): Unit[] =>
    landUnitsIn(G, battle.to).filter((unit) => unit.kind !== "rebelArmy" || battle.mainDefense.includes(unit.id));
  // 18.7 / 19.7: when the defeated force has more than one legal retreat assignment
  // (including a single unit or units sharing the same destinations), one
  // `combatRetreat` decision covers the force; only a unique assignment auto-settles.
  if (!noRetreat && battle.retreatAssignments === undefined && G.pending === null) {
    if (battle.kind === "naval" && winner === "attacker") {
      const retreatPower = navalRetreatPower(G, battle);
      const ships = battle.mainDefense
        .map((id) => unitById(G, id))
        .filter((unit): unit is Unit => Boolean(unit) && unit!.naval === true && unit!.steps > 0);
      const unitDestinations = new Map<string, SpaceId[]>();
      for (const unit of ships) {
        const power = unitRetreatPower(unit, retreatPower ?? null);
        unitDestinations.set(
          unit.id,
          power === null ? [] : navalRetreatDestinations(G, power, battle.to, battle.from),
        );
      }
      const movableShips = ships.filter((unit) => (unitDestinations.get(unit.id) ?? []).length > 0);
      if (retreatPower !== undefined && movableShips.length > 0) {
        const common = commonDestinations(movableShips, unitDestinations);
        const unitIds = movableShips.map((unit) => unit.id);
        if (retreatAssignmentCount(unitIds, unitDestinations) > SPLIT_RETREAT_OPTION_LIMIT) {
          // 18.7 / 19.7: above the split page limit, ask unit by unit so every assignment stays reachable.
          if (openUnitRetreatPick(G, ctx, battle, retreatPower, "defender", unitIds, unitDestinations, common, [], null)) return;
        } else {
          const choices = retreatChoiceOptions(G, movableShips, unitDestinations, common);
          if (choices.length > 1) {
            battle.stage = "retreat";
            openDecision(G, ctx, decision(
              "combatRetreat",
              retreatPower,
              "Naval retreat: choose the space(s) the defeated fleet retreats to",
              choices.map((choice) =>
                choice.id.startsWith("split:")
                  ? option(choice.id, choice.label, {assignments: choice.assignments}, false, choice.labelZh)
                  : option(choice.id, choice.label, {space: choice.id}, false, choice.labelZh),
              ),
              {
                battle: true,
                space: battle.to,
                side: "defender",
                destinations: common,
                unitIds,
                unitDestinations: Object.fromEntries([...unitDestinations.entries()]),
              },
            ));
            return;
          }
          if (choices.length === 1) battle.retreatAssignments = choices[0].assignments;
        }
      }
    } else if (battle.kind === "land" && !intraSpace && !battle.trench && winner === "attacker") {
      const retreatPower = defenderSupportPower(G, battle);
      const losers = defenderCombatUnits().filter((unit) => hostileOwner(G, battle.attacker, unit.owner));
      const unitDestinations = new Map<string, SpaceId[]>();
      for (const unit of losers) {
        const power = unitRetreatPower(unit, retreatPower);
        unitDestinations.set(unit.id, landRetreatDestinations(G, battle.to, power));
      }
      const movable = losers.filter((unit) => (unitDestinations.get(unit.id) ?? []).length > 0);
      const cancelFort = gwFortCancelRetreatOption(G, battle, retreatPower, losers);
      if (retreatPower !== null) {
        const common = commonDestinations(movable, unitDestinations);
        const unitIds = movable.map((unit) => unit.id);
        if (retreatAssignmentCount(unitIds, unitDestinations) > SPLIT_RETREAT_OPTION_LIMIT) {
          // 18.7: above the split page limit, ask unit by unit so every assignment stays reachable.
          if (openUnitRetreatPick(G, ctx, battle, retreatPower, "defender", unitIds, unitDestinations, common, [], cancelFort)) return;
        } else {
          const choices = retreatChoiceOptions(G, movable, unitDestinations, common);
          if (choices.length > 1 || cancelFort !== null) {
            battle.stage = "retreat";
            openDecision(G, ctx, decision(
              "combatRetreat",
              retreatPower,
              "Retreat: choose the space(s) the defeated force retreats to",
              [
                ...choices.map((choice) =>
                  choice.id.startsWith("split:")
                    ? option(choice.id, choice.label, {assignments: choice.assignments}, false, choice.labelZh)
                    : option(choice.id, choice.label, {space: choice.id}, false, choice.labelZh),
                ),
                ...(cancelFort !== null ? [cancelFort] : []),
              ],
              {
                battle: true,
                space: battle.to,
                side: "defender",
                destinations: common,
                unitIds,
                unitDestinations: Object.fromEntries([...unitDestinations.entries()]),
              },
            ));
            return;
          }
          if (choices.length === 1) battle.retreatAssignments = choices[0].assignments;
        }
      }
    }
  }
  // 28.1.1/18.7: the side forced out of a shared trench battle space chooses its retreat
  // destination when more than one legal space exists.  The decision opens before any
  // mutation, so the battle is untouched until answered; the second pass applies it.
  if (intraSpace && trenchAttackWins && !noRetreat && battle.retreatAssignments === undefined && G.pending === null) {
    const retreatPower = winner === "attacker"
      ? defenderSupportPower(G, battle)
      : battle.attacker;
    const losers = winner === "attacker"
      ? defenderCombatUnits().filter((unit) => hostileOwner(G, battle.attacker, unit.owner))
      : battle.mainAttack
        .map((id) => G.units[id])
        .filter((unit): unit is Unit => Boolean(unit) && unit!.space === battle.to && !unit!.naval);
    const unitDestinations = new Map<string, SpaceId[]>();
    for (const unit of losers) {
      const power = unitRetreatPower(unit, retreatPower);
      unitDestinations.set(unit.id, power === null ? [] : landRetreatDestinations(G, battle.to, power));
    }
    const movable = losers.filter((unit) => (unitDestinations.get(unit.id) ?? []).length > 0);
    const common = movable.length === 0
      ? []
      : (unitDestinations.get(movable[0].id) ?? []).filter((candidate) =>
        movable.every((unit) => (unitDestinations.get(unit.id) ?? []).includes(candidate)),
      );
    const cancelFort = gwFortCancelRetreatOption(G, battle, retreatPower, losers);
    const unitIds = movable.map((unit) => unit.id);
    if (retreatAssignmentCount(unitIds, unitDestinations) > SPLIT_RETREAT_OPTION_LIMIT) {
      if (openUnitRetreatPick(
        G, ctx, battle, retreatPower ?? battle.attacker,
        winner === "attacker" ? "defender" : "attacker",
        unitIds, unitDestinations, common, [], cancelFort,
      )) return;
    } else {
      const choices = retreatChoiceOptions(G, movable, unitDestinations, common);
      if (choices.length > 1 || cancelFort !== null) {
        battle.stage = "retreat";
        openDecision(G, ctx, decision(
          "combatRetreat",
          retreatPower ?? battle.attacker,
          "Trench battle: choose the space the defeated force retreats to",
          [
            ...choices.map((choice) =>
              choice.id.startsWith("split:")
                ? option(choice.id, choice.label, {assignments: choice.assignments}, false, choice.labelZh)
                : option(choice.id, choice.label, {space: choice.id}, false, choice.labelZh),
            ),
            ...(cancelFort !== null ? [cancelFort] : []),
          ],
          {
            battle: true,
            space: battle.to,
            side: winner === "attacker" ? "defender" : "attacker",
            destinations: common,
            unitIds,
            unitDestinations: Object.fromEntries([...unitDestinations.entries()]),
          },
        ));
        return;
      }
      if (choices.length === 1) battle.retreatAssignments = choices[0].assignments;
    }
  }
  // 18.7.1: when the defender retreated (or was eliminated), at least one main
  // attack unit must advance and the rest may advance too; decide before any
  // retreat mutation so an unanswered choice leaves the battle intact.
  const landAttackerAdvances = (battle.kind === "land" && (!noRetreat || defenderCombatUnits().length === 0)) &&
    ((!intraSpace && winner === "attacker") || (intraSpace && trenchAttackWins && winner === "attacker") ||
      (intraSpace && battle.trench && defenderCombatUnits().length === 0));
  if (landAttackerAdvances && battle.advanceUnitIds === undefined) {
    const candidateIds = landAdvanceCandidates(G, battle).map((unit) => unit.id);
    if (candidateIds.length === 1) {
      battle.advanceUnitIds = candidateIds;
    } else if (candidateIds.length > 1 && G.pending === null) {
      openCombatAdvanceDecision(G, ctx, battle, candidateIds, []);
      return;
    }
  }
  let advancedUnitIds: string[] = [];
  if (battle.kind === "naval") {
    // Prefer the actual owner of a defending ship; `battle.defender` can be the
    // attacker fallback for a minor-held space.
    const defenderPower = battle.mainDefense
      .map((id) => unitById(G, id))
      .find((unit): unit is Unit => Boolean(unit) && isPower(unit!.owner))?.owner as Power | undefined
      ?? defenderSupportPower(G, battle);
    if (winner === "attacker") {
      const port = !isNavalBox(battle.to);
      const navalDefenders = battle.mainDefense
        .map((id) => unitById(G, id))
        .filter((unit): unit is Unit => Boolean(unit) && unit!.naval === true && unit!.steps > 0);
      const landDefenders = landUnitsIn(G, battle.to).filter((unit) =>
        hostileOwner(G, battle.attacker, unit.owner),
      );
      if (!noRetreat) {
        // 19.7: each ship may have its own legal space (a mixed player fleet);
        // `retreatAssignments` carries the owner's per-unit choice.
        const assignments = new Map(
          (battle.retreatAssignments ?? []).map((entry) => [entry.unitId, entry.space]),
        );
        const surviving = navalDefenders.filter((unit) => Boolean(G.units[unit.id]));
        let fleetSpace: SpaceId | null = null;
        for (const unit of surviving) {
          const power = unitRetreatPower(unit, defenderPower ?? null);
          const chosen = assignments.get(unit.id);
          const legacyGroup = battle.retreatAssignments === undefined ? battle.retreatTo : undefined;
          const retreat = chosen ??
            legacyGroup ??
            (battle.retreatAssignments === undefined && power !== null
              ? navalRetreatTarget(G, power, battle.to, battle.from)
              : null);
          if (retreat === null || retreat === undefined) {
            recordCasualty(battle, "defender", unit, true, unit.steps);
            removeUnit(G, unit.id);
            continue;
          }
          moveUnitTo(G, G.units[unit.id], retreat);
          if (fleetSpace === null) fleetSpace = retreat;
        }
        if (fleetSpace !== null) {
          // 19.6.1: the carried land units retreat with their naval escort.
          for (const unit of landDefenders) moveUnitTo(G, unit, fleetSpace);
        } else {
          // No retreat route, or no naval escort for the land units (19.6.1).
          for (const unit of landDefenders) removeUnit(G, unit.id);
        }
      }
      // 19.9: losing a port battle eliminates the port's fort.
      if (port && G.spaces[battle.to].fort) G.spaces[battle.to].fort = null;
      // 19.8: attacking naval units displace back to the box they attacked from when
      // the battle was in a port; in a naval box they occupy the box unless GW-06
      // kept the defeated defenders there.
      const defendersRemain = unitsIn(G, battle.to).some((unit) =>
        hostileOwner(G, battle.attacker, unit.owner),
      );
      if (!port && (!noRetreat || !defendersRemain)) {
        for (const id of battle.mainAttack) {
          const unit = G.units[id];
          if (unit && unit.space === battle.from) moveUnitTo(G, unit, battle.to);
        }
        G.spaces[battle.to].occupiedBy = battle.attacker;
      }
      if (port) {
        // 19.9/19.8: "victorious attacking naval units will always displace back to
        // the naval box they attacked from" — a naval move that ended in the port put
        // them there; a separate port attack left them at sea.
        for (const id of battle.mainAttack) {
          const unit = G.units[id];
          if (unit && unit.space === battle.to && battle.from !== battle.to) {
            moveUnitTo(G, unit, battle.from);
          }
        }
      }
    } else {
      // The attacker loses: it falls back to the space it attacked from, where the
      // engine keeps attacking units.  GW-06's no-retreat clause leaves them in place.
      // 19.7: a battle fought inside one box (19.1 interception, 15.1 start contact,
      // 19.11 displaced contact) has no origin to fall back to, so its surviving ships
      // retreat to a legal 19.7 space instead of staying stacked with the victor.
      const sameBoxBattle = battle.from === battle.to;
      if (!noRetreat) {
        for (const id of battle.mainAttack) {
          const unit = G.units[id];
          if (!unit) continue;
          if (sameBoxBattle && unit.space === battle.to) {
            const power = unitRetreatPower(unit, battle.attacker) ?? battle.attacker;
            const retreat = navalRetreatDestinations(G, power, battle.to, undefined)[0] ?? null;
            if (retreat !== null) {
              moveUnitTo(G, unit, retreat);
            } else {
              recordCasualty(battle, "attacker", unit, true, unit.steps);
              removeUnit(G, unit.id);
            }
          } else if (!sameBoxBattle && unit.space !== battle.from) {
            if (G.spaces[battle.from] && !enemyNavalIn(G, battle.from, battle.attacker)) {
              moveUnitTo(G, unit, battle.from);
            } else {
              recordCasualty(battle, "attacker", unit, true, unit.steps);
              removeUnit(G, unit.id);
            }
          }
        }
      }
      // 19.6.1: "land units retreat with their accompanying naval units" when the fleet
      // retreats, and are eliminated when all their escorts are (or they cannot
      // retreat).  A 12.3 transport carries its land unit into the battle.
      const attackerOwners = new Set<string>([battle.attacker, ...(battle.forceOwners?.attacker ?? [])]);
      const carriedLand = unitsIn(G, battle.to).filter(
        (unit) => unit.naval !== true && attackerOwners.has(unit.owner),
      );
      if (carriedLand.length > 0) {
        const escort = battle.mainAttack
          .map((id) => G.units[id])
          .find((unit): unit is Unit =>
            Boolean(unit) && unit!.naval === true && unit!.steps > 0 && unit!.space !== undefined,
          );
        for (const unit of carriedLand) {
          if (escort?.space) moveUnitTo(G, unit, escort.space);
          else removeUnit(G, unit.id);
        }
      }
    }
  } else if (winner === "attacker") {
    // 18.7: defender retreats unless a trench or GW-06 negates it.
    const defenderUnits = defenderCombatUnits();
    const trenchDefence = Boolean(battle.trench);
    let retreated = false;
    if (trenchAttackWins && intraSpace) {
      // 28.1.1: only the advantageous side forces the other side out. An expelled
      // force that cannot retreat is eliminated; a mixed force uses each unit's
      // own chosen/legal space.
      const retreatPower = defenderSupportPower(G, battle);
      const losers = defenderUnits.filter((u) => hostileOwner(G, battle.attacker, u.owner));
      retreated = applyRetreatAssignments(G, battle, losers, retreatPower, false, "defender") > 0;
    } else if (trenchDefence) {
      // 28.1.1: the defender does not retreat; if it survives, the attacker advances
      // and a trench marker is placed on the attacker's stack (below).
    } else if (!noRetreat) {
      // 18.7: "units do not have to retreat to the same space".  A mixed force uses its
      // per-unit assignments; otherwise each unit falls back to its own first legal
      // space (a minor defending alone uses the same-control neighbour rule).
      const retreatPower = defenderSupportPower(G, battle);
      retreated = applyRetreatAssignments(G, battle, defenderUnits, retreatPower, true, "defender") > 0;
    }
    // 18.7: a fort is eliminated when the defender is forced to retreat out of its
    // space; 12.12 adds the entry case, handled at the advance below.
    if (retreated && G.spaces[battle.to].fort) G.spaces[battle.to].fort = null;
    // GW-06 only blocks the advance while a defeated defender actually remains in the
    // space; if every defender was eliminated, the attacker advances.  Bystanding
    // 21.4 rebels are not defenders and do not keep a wiped-out garrison alive.
    const defenderSurvives = defenderCombatUnits().length > 0;
    if (trenchDefence) {
      if (defenderSurvives) {
        // 28.1.1: marker on the attacker's stack, shifted to attacker advantage (or
        // deadlocked when the advantaged defender was thrown back).
        const current = G.spaces[battle.to].trench?.status ?? "deadlock";
        const status = nextTrenchStatus(current, trenchWinnerRole(G, battle, "attacker"));
        // The first successful attack into a trench space creates the marker, so its
        // printed Attacker is the battle's attacker; intra-space updates keep the role.
        const creating = G.spaces[battle.to].trench === null || G.spaces[battle.to].trench === undefined;
        setTrenchBattleMarker(G, battle.to, status, G.gw?.turn ?? 0, creating ? battle.attacker : undefined);
        log(G, battle.attacker, "trenchBattle", {space: battle.to, status, turn: G.gw?.turn ?? 0});
      } else {
        // 28.1.4 exception: wiping out the main defence turns it into a normal capture
        // and allows the usual decisive-battle bonus.
        clearTrenchBattleMarker(G, battle.to);
        battle.trench = false;
      }
    }
    const advanceIds = battle.advanceUnitIds ?? [];
    if (landAttackerAdvances && advanceIds.length > 0) {
      // 12.12: "A fort is eliminated if enemy units enter its space."  The advance is
      // that entry, including the GW-06 no-retreat case with an annihilated garrison;
      // a fort owned by the advancer's side survives allied entry.
      const enteredFort = G.spaces[battle.to].fort;
      if (enteredFort && fortOwnerHostile(G, battle.attacker, enteredFort.power)) {
        G.spaces[battle.to].fort = null;
      }
      const previousHolder = keyHolder(G, battle.to);
      const moved: string[] = [];
      for (const id of advanceIds) {
        const unit = G.units[id];
        if (!unit || unit.naval) continue;
        moveUnitTo(G, unit, battle.to);
        moved.push(id);
      }
      if (moved.length > 0) {
        // 21.4: the advance itself does not occupy a space while hostile rebels
        // remain; `recordOccupation` owns the friendly-rebel exception (13.1.1).
        recordOccupation(G, battle.to);
        // 30.0: GW key loss (-1, RU Scorched Earth absorbs the first) and recapture (+1);
        // inert outside the Great War.
        applyGwKeyCapture(G, battle.to, previousHolder, battle.attacker, ctx);
        // 19.11: an advance into a port holding enemy ships displaces them at once; the
        // resulting battles are deferred to the action's end.
        queuePortNavalDisplacements(G, battle.attacker, battle.to);
        advancedUnitIds = moved;
      }
    }
    if (battle.decisive) {
      G.flags.decisiveBattle = battle.to;
      queueDecisiveFollowUp(G, battle, advancedUnitIds);
    }
  } else {
    // Land attacker loses; no retreat (18.7).  A trench marker shifts on the defender's
    // successful attack (28.1.1), and a beaten attacker must leave a same-space battle.
    if (trenchAttackWins && !noRetreat) {
      // GW-06 keeps the losing units in the space and does not prevent the
      // marker changing; a Deadlock/Defender advantage defender win pushes back.
      const losers = battle.mainAttack
        .map((id) => G.units[id])
        .filter((unit): unit is Unit => Boolean(unit) && unit!.space === battle.to && !unit!.naval);
      applyRetreatAssignments(G, battle, losers, battle.attacker, false, "attacker");
    }
    if (battle.trench) {
      const current = G.spaces[battle.to].trench?.status;
      if (current) {
        const status = nextTrenchStatus(current, trenchWinnerRole(G, battle, "defender"));
        setTrenchBattleMarker(G, battle.to, status, G.gw?.turn ?? 0);
        log(G, battle.defender, "trenchBattle", {space: battle.to, status, turn: G.gw?.turn ?? 0});
      }
    }
  }
  // 32.2 / 30.2: Italian home keys lost or retaken (and Rome taken) by this battle's
  // advance; inert unless Italy is fighting.
  if (G.gw?.active && battle.kind === "land") syncItalianHomeKeys(G, ctx);
  // Stability losses for decisive battles (GW).
  if (G.gw?.active && battle.decisive) {
    // A minor defending alone has no stability track; use the controlling ally when
    // there is one instead of the attacker fallback.
    const loserPower = loser === "attacker"
      ? battle.attacker
      : defenderSupportPower(G, battle);
    const units = loser === "attacker" ? battle.mainAttack : battle.mainDefense;
    // 32.1 / 32.2: a US- or Italian-led force charges that major's own track rather
    // than its controlling player's; the leader is read from the recorded owners
    // because eliminated units are already gone.
    const leader = battle.forceOwners
      ? forceLeaderFromOwners(battle.forceOwners[loser])
      : forceLeader(G, units);
    // GW-10 Exhaustion (stability mode): a major defeat costs 2 stability for the
    // remainder of the GW turn.
    const lossSteps = G.persistent.exhaustion === "stability" ? 2 : 1;
    // 30.0 footnote: "at least 2 armies (including supporting armies) or 2 naval
    // units" — only army counts as an army (an EC, Zouave or EF is not an army),
    // and supporting armies from the committed support spaces count with the main
    // force.  Kinds come from the live unit or its casualty record once eliminated.
    const support = loser === "attacker" ? battle.supportAttack : battle.supportDefense;
    const allUnitIds = [
      ...units,
      ...support.reduce((ids, entry) => ids.concat(entry.units), [] as string[]),
    ];
    const casualtyKind = (id: string): string | undefined =>
      battle.casualties?.[loser]?.find((record) => record.unitId === id)?.kind;
    let armyCount = 0;
    let navalCount = 0;
    for (const id of allUnitIds) {
      // `reviewStart` is snapshotted before the battle's units are removed; the
      // casualty record keeps the kind of an eliminated counter too.
      const kind = G.units[id]?.kind ?? battle.reviewStart?.units[id]?.kind ?? casualtyKind(id);
      if (kind === undefined) continue;
      if (isArmyKind(kind)) armyCount += 1;
      else if (isNavalKind(kind)) navalCount += 1;
    }
    if (armyCount >= 2 || navalCount >= 2) {
      for (let step = 0; step < lossSteps; step += 1) {
        if (leader) applyGwMajorDecisiveDefeat(G, leader, battle.to, ctx);
        else if (loserPower) changeStability(G, loserPower, -1, ctx);
      }
    }
  }
  // 30.0: "Losing a dreadnought in battle: -1 stability", once per eliminated
  // dreadnought (recorded while losses were applied).  The US and Italy have their own
  // 32.1/32.2 lists, so only player powers are charged here.
  for (const owner of battle.dreadnoughtsSunk ?? []) {
    // 7.1.1 charts "Losing a dreadnought: -1" among the pre-GW stability changes and
    // 30.0 repeats it for the GW, so the charge is not GW-gated.
    if (isPower(owner) && !G.powers[owner].eliminated) {
      changeStability(G, owner, -1, ctx, {cause: "battle"});
    }
  }
  // 30.1: an advance that occupies an enemy capital surrenders that player at once (both
  // capital and subcapital for AU/RU/OT; Ankara after the 33.5 switch); Italy's Rome
  // path is `syncItalianHomeKeys` above.  Resolved after the battle's stability effects
  // so an eliminated power is never charged for a battle it no longer fights.
  if (G.gw?.active && battle.kind === "land") resolveCapitalSurrenders(G, ctx);
  log(G, battle.attacker, "battleEnded", {to: battle.to, winner, decisive: battle.decisive});
  // 28.1.5: a trench battle ends when one side no longer holds the space.
  if (battle.kind === "land") pruneTrenchBattle(G, battle.to);
  // A043/A058/A059/A060/A061/A062/A066's "draw an additional card at the end of this battle".
  for (const power of battle.extraDraws ?? []) {
    if (G.powers[power]) drawCards(G, ctx, power, 1);
  }
  // 28.2: "During the GW, if a defending fort remains in a space after a battle, it
  // automatically reduces by one level."  A fort already removed (retreat, lost port
  // battle) is gone, so only a surviving marker degrades.
  degradeGwFortAfterBattle(G, battle.to);
  // GW-03/GW-04 are placed facedown in front of the opponent after the battle (26.1);
  // they never enter the discard pile.
  for (const entry of battle.faceDownCards ?? []) {
    placeGwCombatCardFaceDown(G, entry.holder, entry.cardId);
  }
  // A078/A080/A091: "ECs and elite colonial EFs are automatically eliminated if their
  // combat bonus is used against a non-rebel army in a land battle."  Destroyed after
  // every other battle effect so the unit can still take its own losses first.
  for (const side of ["attacker", "defender"] as const) {
    if (!eliteBonusDestroys(G, battle, side)) continue;
    const kinds = committedEliteKinds(G, battle, side);
    const ids = committedEliteIds(battle, side);
    const owners = committedEliteOwners(battle, side);
    for (let i = 0; i < ids.length; i += 1) {
      const unitId = ids[i];
      const unit = G.units[unitId];
      // The unit may already have been removed; the printed clause is still satisfied
      // and the recorded kind keeps the log honest.
      const kind = unit?.kind ?? kinds[i] ?? "elite";
      if (!eliteUnitAutoDestroys(G, kind)) continue;
      // Attribute the destruction to the unit's owner (a committed defender EC is not
      // the attacker's loss).
      const recordedOwner = owners[i];
      const owner: Power | undefined = isPower(unit?.owner)
        ? unit.owner
        : isPower(recordedOwner)
          ? recordedOwner
          : undefined;
      if (unit) removeUnit(G, unitId);
      log(G, owner, "eliteBonusDestroyed", {to: battle.to, side, kind});
    }
  }
  // 5.1.3 / 5.1.5 / 5.1.6: "If an EC is ever alone in a space ... at the end of a
  // combat ... it is eliminated."  The sweep is claim-based: it only removes a counter
  // this battle stranded, so one already standing alone (a free redeployment, a draft,
  // a setup placement) is not silently destroyed by an unrelated battle in its space —
  // that case is the impulse boundary's.  Runs after the retreat/advance, when the
  // surviving stacks are final.
  {
    // The battle's own participants, still on the board or already gone.
    const participants = new Set([
      ...battle.mainAttack,
      ...battle.mainDefense,
      ...battle.supportAttack.flatMap((entry) => entry.units),
      ...battle.supportDefense.flatMap((entry) => entry.units),
    ]);
    eliminateAloneEliteUnits(G, {space: battle.to, exclude: [...participants]});
  }
  // 33.2.2 errata: a victorious advance into India or Bengal is an enemy occupation.
  // The advance writes `occupiedBy` directly, so `recordOccupation` never sees it;
  // settle at the tail, when the battle's own mutation is done.
  settleIndiaOccupation(G);
  // 33.3 Cultural Symbol: a battle can capture or liberate Paris; `finishBattle` is
  // the single tail for every battle, including the ones the decision layer did not
  // resolve, so the episode is settled here as well as in `moves.ts`.
  settleCulturalSymbolLoss(G);
  // Every seat reads this from shared state: the result dialog is a public report,
  // not the active player's private notification.
  G.battleReport = buildBattleReport(G, battle, winner);
  G.battle = null;
  // A094: Boxer eliminations deferred mid-battle displace non-controllers now.
  sweepBoxerDisplacement(G);
  G.flags.combatDrm = 0;
  G.flags.enemyLandDrm = 0;
  G.flags.gwCombatDrm = 0;
  refreshPowerProjection(G);
  reviewBattle(G, battle, G.battleReport);
  if (!G.settlementReviews?.length) resumeBattle(G, ctx, battle);
};

export const resumeBattle = (G: ImperialElegyState, ctx: Ctx, battle: BattleContinuation): void => {
  const winner = battle.winner ?? "attacker";
  // 19.8 / 19.1: the winner's post-battle movement.  The port-only 19.8 move is a
  // separate choice from 19.1's "finish the interrupted naval movement"; when both
  // apply the port decision comes first and the general continuation is kept for the
  // "stay at sea" answer, so a battle can never grant two moves.
  if (battle.kind === "naval") {
    const continuation = G.navalContinuation;
    const continuationApplies =
      continuation !== null &&
      continuation !== undefined &&
      winner === "attacker" &&
      // Errata 19.1/19.8: units intercepted in European Waters may continue there "if
      // they win a decisive victory" (the printed 19.8 forbade continuing at all).  A
      // plain win ends the move.
      battle.decisive === true &&
      continuation.contact === battle.to &&
      continuation.power === battle.attacker &&
      continuation.intercepted &&
      isEuropeanWaterNavalSpace(continuation.contact) &&
      isEuropeanWaterNavalSpace(continuation.from);
    const portOpened =
      winner === "attacker" &&
      openNavalPortContinuationDecision(G, ctx, battle, continuationApplies);
    if (!portOpened) {
      G.navalContinuation = null;
      if (continuationApplies && continuation) openNavalContinuationDecision(G, ctx, continuation);
    } else if (!continuationApplies) {
      // Nothing to chain; the port decision owns the end of the battle.
      G.navalContinuation = null;
    }
  }
  // 31.0: the Great War ends immediately when an alliance is defeated, so a battle
  // that eliminates its last-but-one (or last) power closes the war here.
  if (G.gw?.active) checkGwVictory(G, ctx);
  // Open 18.8's follow-up now when nothing else owns the decision; otherwise the
  // enclosing move calls `maybeOpenDecisiveFollowUp` after the card/loss decision.
  if (!G.result) maybeOpenDecisiveFollowUp(G, ctx);
  // 15.1: after a start-of-maneuver battle (or an avoided one) the next contested naval
  // box fights.  19.11's deferred displacement battles drain first.  Runs last so a
  // battle that opens its own 19.8 decision or 18.8 follow-up defers the queue.
  if (!G.result && G.pending === null && (battle.kind === "naval" || portDisplacementQueuePending(G))) {
    resolveDeferredNavalWork(G, ctx);
  }
};

/** 28.1.1/18.7: resolve the `combatRetreat` choice and finish the battle; false for a stale option so the decision stays open. */
export const resolveCombatRetreat = (
  G: ImperialElegyState,
  ctx: Ctx,
  optionId: string,
): boolean => {
  const battle = G.battle;
  const pending = G.pending;
  if (!battle || !pending || pending.kind !== "combatRetreat") return false;
  const destinations = Array.isArray(pending.context?.destinations)
    ? (pending.context.destinations as unknown[]).filter((id): id is SpaceId => typeof id === "string")
    : [];
  const rawUnitDestinations = pending.context?.unitDestinations;
  const unitDestinations: Record<string, SpaceId[]> | undefined =
    rawUnitDestinations !== null && typeof rawUnitDestinations === "object"
      ? Object.fromEntries(
        Object.entries(rawUnitDestinations as Record<string, unknown>).map(([unitId, value]) => [
          unitId,
          Array.isArray(value) ? value.filter((id): id is SpaceId => typeof id === "string") : [],
        ]),
      )
      : undefined;
  const unitIds = Array.isArray(pending.context?.unitIds)
    ? (pending.context.unitIds as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  if (optionId === GW_FORT_CANCEL_RETREAT) {
    // 28.2: the defending force stays in the space, the fort is spent and the attacker
    // does not advance.  `noRetreat` reuses GW-06's "defender remains" branch.
    if (!G.spaces[battle.to]?.fort) return false;
    // 28.2's exception: the Indian fort can never be removed this way.
    if (G.spaces[battle.to]?.fort?.indian === true) return false;
    G.spaces[battle.to].fort = null;
    G.pending = null;
    if (!battle.notes.includes("noRetreat")) battle.notes.push("noRetreat");
    battle.notes.push("fortCancelledRetreat");
    log(G, pending.power, "gwFortCancelsRetreat", {space: battle.to});
    finishBattle(G, ctx);
    return true;
  }
  if (pending.context?.retreatMode === "unit") {
    const unitId = typeof pending.context.retreatUnitId === "string" ? pending.context.retreatUnitId : "";
    if (!unitId || !unitIds.includes(unitId)) return false;
    const allowed = unitDestinations?.[unitId] ?? destinations;
    if (!allowed.includes(optionId as SpaceId)) return false;
    const rawPicks = pending.context?.retreatPicks;
    const picks: RetreatAssignment[] = [];
    if (Array.isArray(rawPicks)) {
      for (const entry of rawPicks) {
        if (entry === null || typeof entry !== "object") continue;
        const pickUnitId = (entry as {unitId?: unknown}).unitId;
        const pickSpace = (entry as {space?: unknown}).space;
        if (typeof pickUnitId === "string" && typeof pickSpace === "string" && unitIds.includes(pickUnitId)) {
          picks.push({unitId: pickUnitId, space: pickSpace as SpaceId});
        }
      }
    }
    const nextPicks = [...picks, {unitId, space: optionId as SpaceId}];
    const remaining = unitIds.filter((id) => !nextPicks.some((pick) => pick.unitId === id));
    const cancelFort = pending.options.find((entry) => entry.id === GW_FORT_CANCEL_RETREAT) ?? null;
    G.pending = null;
    if (remaining.length > 0) {
      const destMap = new Map<string, SpaceId[]>(
        unitIds.map((id) => [id, unitDestinations?.[id] ?? destinations]),
      );
      const side = pending.context?.side === "attacker" || pending.context?.side === "defender"
        ? pending.context.side
        : "defender";
      if (openUnitRetreatPick(
        G, ctx, battle, pending.power, side, unitIds, destMap, destinations, nextPicks, cancelFort,
      )) return true;
    }
    battle.retreatAssignments = nextPicks;
    battle.retreatTo = nextPicks[0]?.space;
    const distinct = [...new Set(nextPicks.map((entry) => entry.space))];
    log(G, pending.power, "combatRetreat", {
      space: battle.to,
      to: distinct[0],
      ...(distinct.length > 1 ? {destinations: distinct.join(",")} : {}),
    });
    finishBattle(G, ctx);
    return true;
  }
  let assignments: RetreatAssignment[];
  if (optionId.startsWith("split:")) {
    const parsed = decodeRetreatAssignments(optionId);
    if (!parsed || unitIds.length === 0) return false;
    const seen = new Set<string>();
    for (const entry of parsed) {
      if (seen.has(entry.unitId)) return false;
      seen.add(entry.unitId);
      if (!unitIds.includes(entry.unitId)) return false;
      const allowed = unitDestinations?.[entry.unitId] ?? destinations;
      if (!allowed.includes(entry.space)) return false;
    }
    if (seen.size !== unitIds.length) return false;
    assignments = parsed;
  } else {
    if (!destinations.includes(optionId as SpaceId)) return false;
    // A group choice is stored as one assignment per unit so the second
    // finishBattle pass is uniform.
    assignments = unitIds.map((unitId) => ({unitId, space: optionId as SpaceId}));
    if (assignments.length === 0) assignments = [{unitId: "", space: optionId as SpaceId}];
  }
  G.pending = null;
  battle.retreatAssignments = assignments;
  battle.retreatTo = assignments[0]?.space;
  const distinct = [...new Set(assignments.map((entry) => entry.space))];
  log(G, pending.power, "combatRetreat", {
    space: battle.to,
    to: distinct[0],
    ...(distinct.length > 1 ? {destinations: distinct.join(",")} : {}),
  });
  finishBattle(G, ctx);
  return true;
};

export interface NavalBattleOptions {
  /** Interception (19.1): the defending ships may have moved in, so they are supplied explicitly. */
  defenderUnits?: string[];
  /** 19.0: a naval move ends with the ships already contacted, so the attack force is explicit; `from` stays the retreat origin. */
  attackerUnits?: string[];
  /** 19.5 footnote: the adjacent box the attacker chose for a port battle. */
  portBox?: SpaceId;
}

// ---------------------------------------------------------------------------
// 19.1 Naval interception
// ---------------------------------------------------------------------------

export interface InterceptionResult {
  roll: number;
  drm: number;
  total: number;
  success: boolean;
  notes: string[];
  battle: BattleState | null;
}

/** 19.1.1 interception DRMs: the intercepting player needs a 5+ on one die. */
export const interceptionModifiers = (
  G: ImperialElegyState,
  mover: Power,
  interceptor: Power,
  box: SpaceId,
): {drm: number; notes: string[]} => {
  const notes: string[] = [];
  let drm = 0;
  const ports = Object.values(SPACES).filter((def) => def.ports?.includes(box));
  if (ports.filter((def) => combatFriendlySpace(G, def.id, interceptor)).length >= 3) {
    drm += 1;
    notes.push("threeFriendlyPorts");
  }
  if (!ports.some((def) => combatFriendlySpace(G, def.id, mover))) {
    drm += 1;
    notes.push("moverNoFriendlyPorts");
  }
  if (navalUnitsIn(G, box).some((unit) => unit.owner === interceptor)) {
    drm += 1;
    notes.push("friendlyShipsInBox");
  }
  if (interceptor === "UK" && box === "north-atlantic") {
    drm += 1;
    notes.push("ukNorthAtlantic");
  }
  return {drm, notes};
};

/** Resolve one port's interception attempt: roll 19.1.1, and on success move the ships in and start a battle (19.1). */
export const attemptInterception = (
  G: ImperialElegyState,
  ctx: Ctx,
  mover: Power,
  interceptor: Power,
  port: SpaceId,
  box: SpaceId,
  options: {displaced?: boolean} = {},
): InterceptionResult => {
  const {drm, notes} = interceptionModifiers(G, mover, interceptor, box);
  const roll = die(ctx, 6);
  const total = roll + drm;
  if (total < 5) {
    log(G, interceptor, "navalInterception", {roll, drm, total, success: false, port, box});
    return {roll, drm, total, success: false, notes, battle: null};
  }
  const ships = navalUnitsIn(G, port).filter((unit) => unit.owner === interceptor);
  if (ships.length === 0) {
    log(G, interceptor, "navalInterception", {roll, drm, total, success: false, port, box, reason: "noShips"});
    return {roll, drm, total, success: false, notes, battle: null};
  }
  for (const ship of ships) moveUnitTo(G, ship, box);
  // 19.1: the reactive `navalIntercept` move is a separate entry point, so record the
  // interrupted movement before the battle (which may auto-resolve) so the mover can
  // finish it after winning.  19.11's displaced fleet made no move, so no continuation.
  const priorContinuation = G.navalContinuation;
  if (options.displaced !== true && (priorContinuation === null || priorContinuation === undefined)) {
    G.navalContinuation = {
      power: mover,
      from: box,
      contact: box,
      unitIds: navalUnitsIn(G, box)
        .filter((unit) => unit.owner === mover && unit.steps > 0)
        .map((unit) => unit.id),
      intercepted: true,
    };
  }
  // The successful interceptor joins any fleet already contacted in the box; the battle
  // is against every hostile ship there, so the contacted defender fights alongside it.
  const battle = beginNavalBattle(G, ctx, mover, box, box);
  if (battle === null) G.navalContinuation = priorContinuation ?? null;
  log(G, interceptor, "navalInterception", {
    roll,
    drm,
    total,
    success: battle !== null,
    port,
    box,
    ships: ships.map((ship) => ship.id),
  });
  return {roll, drm, total, success: battle !== null, notes, battle};
};

/** 19.1: one adjacent port whose ships may attempt to intercept. */
export interface NavalInterceptCandidate {
  power: Power;
  port: SpaceId;
}

/** 19.1: enemy ships in a port adjacent to the contacted box may intercept; each port rolls, ordered by seat then port id. */
export const navalInterceptCandidates = (
  G: ImperialElegyState,
  mover: Power,
  box: SpaceId,
): NavalInterceptCandidate[] => {
  const out: NavalInterceptCandidate[] = [];
  if (!isNavalBox(box)) return out;
  for (const def of Object.values(SPACES)) {
    if (!def.ports?.includes(box)) continue;
    if (!G.spaces[def.id]) continue;
    const owners = [
      ...new Set(
        navalUnitsIn(G, def.id)
          .filter((unit) => unit.steps > 0 && isPower(unit.owner) && atWar(G, mover, unit.owner))
          .map((unit) => unit.owner as Power),
      ),
    ];
    for (const owner of owners) {
      if (!combatFriendlySpace(G, def.id, owner)) continue;
      out.push({power: owner, port: def.id});
    }
  }
  return out.sort(
    (a, b) =>
      POWERS.indexOf(a.power) - POWERS.indexOf(b.power) ||
      a.port.localeCompare(b.port, "en"),
  );
};

const encodeInterceptCandidate = (candidate: NavalInterceptCandidate): string =>
  `${candidate.power}|${candidate.port}`;

const decodeInterceptCandidates = (value: unknown): NavalInterceptCandidate[] => {
  if (!Array.isArray(value)) return [];
  const out: NavalInterceptCandidate[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const [power, port] = entry.split("|");
    if (!isPower(power) || typeof port !== "string" || port === "") continue;
    out.push({power, port});
  }
  return out;
};

/** 19.1 transit candidates: ports adjacent to an intermediate box, excluding the final destination port (handled there). */
const transitInterceptCandidates = (
  G: ImperialElegyState,
  mover: Power,
  hop: SpaceId,
  destination: SpaceId,
): NavalInterceptCandidate[] =>
  navalInterceptCandidates(G, mover, hop).filter((candidate) => candidate.port !== destination);

/** 19.1: after an exhausted intermediate-box window, resume the transit hop instead of 19.2 avoidance; other windows fall through. */
function resumeInterruptedNavalMove(
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  from: SpaceId,
  to: SpaceId,
  attackerUnits: readonly string[],
  options: {displaced?: boolean; port?: SpaceId} = {},
): boolean {
  // 19.11: a displaced fleet is not making a naval move, so a declined or failed
  // interception window falls through to the displacement's battle check.
  if (options.displaced === true) {
    G.navalContinuation = null;
    const contact: PortNavalDisplacement = {
      port: options.port ?? to,
      box: to,
      seat: attacker,
      unitIds: [...attackerUnits],
    };
    resolveDisplacedContact(G, ctx, contact, attackerUnits);
    return true;
  }
  const transit = G.navalTransit;
  if (transit !== null && transit !== undefined && transit.power === attacker && transit.path[transit.index] === to) {
    G.navalContinuation = null;
    return advanceNavalTransit(G, ctx);
  }
  return openNavalAvoidOrBattle(G, ctx, attacker, from, to, attackerUnits);
}

/** 19.1: open the transit window; a won interception hands over to the normal 19.1 continuation without another action. */
function beginTransitWindow(G: ImperialElegyState, ctx: Ctx, transit: NavalTransitState): boolean {
  const hop = transit.path[transit.index];
  const from = transit.path[transit.index - 1];
  const destination = transit.path[transit.path.length - 1];
  if (hop === undefined || from === undefined) return false;
  const candidates = transitInterceptCandidates(G, transit.power, hop, destination);
  if (candidates.length === 0) return advanceNavalTransit(G, ctx);
  const allies = navalMoveAllies(transit);
  const leadAlly = transit.ally ?? allies[0];
  G.navalContinuation = {
    power: transit.power,
    from,
    contact: hop,
    unitIds: [...transit.unitIds],
    ...(leadAlly === undefined ? {} : {ally: leadAlly}),
    ...(allies.length > 1 ? {allies} : {}),
    intercepted: true,
  };
  return openNavalInterceptionWindow(G, ctx, transit.power, from, hop, transit.unitIds, candidates);
}

/** 19.1 transit interception: each box a multi-box move enters can be intercepted; all failures walk on, then the 19.0/19.2 chain at the destination. */
export function advanceNavalTransit(G: ImperialElegyState, ctx: Ctx): boolean {
  const transit = G.navalTransit;
  if (transit === null || transit === undefined) return false;
  if (G.pending !== null || G.battle !== null) return false;
  const current = transit.path[transit.index];
  const units = transit.unitIds
    .map((id) => G.units[id])
    .filter((unit): unit is Unit => Boolean(unit) && unit!.space === current && unit!.steps > 0);
  if (units.length === 0) {
    G.navalTransit = null;
    return false;
  }
  const destination = transit.path[transit.path.length - 1];
  for (let index = transit.index + 1; index < transit.path.length - 1; index += 1) {
    const hop = transit.path[index];
    if (!isNavalBox(hop)) continue;
    if (transitInterceptCandidates(G, transit.power, hop, destination).length === 0) continue;
    for (const unit of units) moveUnitTo(G, unit, hop);
    const next: NavalTransitState = {...transit, index, unitIds: units.map((unit) => unit.id)};
    G.navalTransit = next;
    return beginTransitWindow(G, ctx, next);
  }
  const to = transit.path[transit.path.length - 1];
  const from = current;
  G.navalTransit = null;
  const defenders = navalUnitsIn(G, to).filter((unit) => hostileOwner(G, transit.power, unit.owner));
  if (defenders.length === 0 && movementEndProblem(G, to, units) !== null) {
    // The destination would end overstacked (impossible for a route the planner
    // validated with the same units, but never park illegally).
    log(G, transit.power, "navalContinuation", {from, stopped: true, units: units.length});
    return true;
  }
  for (const unit of units) moveUnitTo(G, unit, to);
  // 12.3/15.3: a transported land unit that completes an interrupted move can occupy
  // the destination port; a pure naval move leaves occupation alone.
  if (units.some((unit) => unit.naval !== true)) recordOccupation(G, to);
  log(G, transit.power, "navalContinuation", {from, to, units: units.length});
  const interceptAtDestination =
    isNavalBox(to) && navalInterceptCandidates(G, transit.power, to).length > 0;
  if ((defenders.length > 0 || interceptAtDestination) && G.battle === null) {
    const allies = navalMoveAllies(transit);
    const leadAlly = transit.ally ?? allies[0];
    openNavalContactDecision(G, ctx, transit.power, from, to, units.map((unit) => unit.id), {
      ...(leadAlly === undefined ? {} : {ally: leadAlly}),
      ...(allies.length > 1 ? {allies} : {}),
    });
  }
  return true;
}

/** 19.1: the first intermediate box whose adjacent enemy ports could intercept; the earliest printed hop wins. */
export const firstTransitInterceptHop = (
  G: ImperialElegyState,
  mover: Power,
  path: readonly SpaceId[],
): number => {
  const destination = path[path.length - 1];
  for (let index = 1; index < path.length - 1; index += 1) {
    const hop = path[index];
    if (!isNavalBox(hop)) continue;
    if (transitInterceptCandidates(G, mover, hop, destination).length > 0) return index;
  }
  return -1;
};

/** 19.1: open a transit window for the move parked by `navalMove`. */
export const openNavalTransitInterception = (G: ImperialElegyState, ctx: Ctx): boolean => {
  const transit = G.navalTransit;
  if (transit === null || transit === undefined) return false;
  if (G.pending !== null || G.battle !== null) return false;
  return beginTransitWindow(G, ctx, transit);
};

/** 19.1: open the first eligible port controller's interception window before 19.2; on decline/failure continue, then avoidance. */
const openNavalInterceptionWindow = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  from: SpaceId,
  to: SpaceId,
  attackerUnits: readonly string[],
  candidates: readonly NavalInterceptCandidate[],
  options: {displaced?: boolean; port?: SpaceId} = {},
): boolean => {
  const live = candidates.filter((candidate) =>
    navalInterceptCandidates(G, attacker, to).some(
      (entry) => entry.power === candidate.power && entry.port === candidate.port,
    ),
  );
  if (live.length === 0) {
    return resumeInterruptedNavalMove(G, ctx, attacker, from, to, attackerUnits, options);
  }
  const power = live[0].power;
  const optionsList = live
    .filter((candidate) => candidate.power === power)
    .map((candidate) => {
      // 19.1.1: "the intercepting player needs a 5+" — price the attempt before
      // it is chosen, so the seat can tell a 5+ from a 4+ at a glance.
      const needed = Math.max(1, 5 - interceptionModifiers(G, attacker, power, to).drm);
      const probability = d6AtLeast(needed);
      return option(
        `intercept:${candidate.port}`,
        `Intercept from ${spaceLabel(candidate.port, "en")} — ${needText(needed, probability, "en")}`,
        {port: candidate.port},
        false,
        `从 ${spaceLabel(candidate.port, "zh_CN")} 拦截 — ${needText(needed, probability, "zh_CN")}`,
      );
    });
  // Declining is always available, so the window can never deadlock.
  optionsList.push(option("skip", "Do not intercept"));
  openDecision(G, ctx, decision(
    "navalInterception",
    power,
    options.displaced === true
      ? "19.11 displaced naval units: an adjacent port may attempt to intercept the displaced fleet"
      : "Naval interception: a port may attempt to intercept the move before the defender decides whether to avoid battle",
    optionsList,
    {
      attacker,
      from,
      to,
      attackerUnits: [...attackerUnits],
      candidates: live.map(encodeInterceptCandidate),
      ...(options.displaced === true ? {displaced: true, port: options.port ?? to} : {}),
    },
  ));
  return true;
};

/** 19.1/19.2: resolve one interception window; success fights at once (cannot avoid), failure continues then opens avoidance. */
export const resolveNavalInterception = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): boolean => {
  if (pending.kind !== "navalInterception") return false;
  const context = pending.context ?? {};
  const attacker = isPower(context.attacker) ? context.attacker : null;
  const from = typeof context.from === "string" ? context.from : "";
  const to = typeof context.to === "string" ? context.to : "";
  const attackerUnits = Array.isArray(context.attackerUnits)
    ? (context.attackerUnits as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  const candidates = decodeInterceptCandidates(context.candidates);
  if (attacker === null || from === "" || to === "") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  const displaced = context.displaced === true;
  const displacedPort = typeof context.port === "string" ? context.port : to;
  G.pending = null;
  const windowOptions: {displaced?: boolean; port?: SpaceId} = displaced
    ? {displaced: true, port: displacedPort}
    : {};
  const continueWindow = (remaining: NavalInterceptCandidate[]): boolean =>
    remaining.length === 0
      ? resumeInterruptedNavalMove(G, ctx, attacker, from, to, attackerUnits, windowOptions)
      : openNavalInterceptionWindow(G, ctx, attacker, from, to, attackerUnits, remaining, windowOptions);
  if (optionId === "skip") {
    // Commit the decline even if nothing further opens (the roll/decision must not be
    // rolled back by an INVALID_MOVE return).
    continueWindow(candidates.filter((candidate) => candidate.power !== pending.power));
    return true;
  }
  if (!optionId.startsWith("intercept:")) return false;
  const port = optionId.slice("intercept:".length);
  if (!candidates.some((candidate) => candidate.power === pending.power && candidate.port === port)) {
    return false;
  }
  const result = attemptInterception(G, ctx, attacker, pending.power, port, to, windowOptions);
  const remaining = candidates.filter(
    (candidate) => !(candidate.power === pending.power && candidate.port === port),
  );
  if (result.success && result.battle !== null) {
    // A battle interrupts the movement: the 19.1 continuation (on a win) owns how the
    // move finishes, so the transit cursor is no longer needed.
    G.navalTransit = null;
    return true;
  }
  continueWindow(remaining);
  return true;
};

/** 19.1/19.2/19.0: hand a contacted move to avoidance, or straight to battle. */
const openNavalAvoidOrBattle = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  from: SpaceId,
  to: SpaceId,
  attackerUnits: readonly string[],
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  // 19.3: a naval battle exists only when hostile units share the space.  A box whose
  // adjacent enemy ports declined/failed to intercept leaves nothing to fight.
  const defendersPresent = navalUnitsIn(G, to).some((unit) => hostileOwner(G, attacker, unit.owner));
  if (!defendersPresent) return false;
  const defender = navalDefenderPower(G, to);
  if (defender !== null && defender !== attacker) {
    return openNavalAvoidDecision(G, ctx, attacker, defender, from, to, attackerUnits);
  }
  return beginNavalBattle(G, ctx, attacker, from, to, {
    attackerUnits: attackerUnits.length > 0 ? [...attackerUnits] : undefined,
  }) !== null;
};

/** 19.0/19.1/19.2: the contact chain — interception, the defender's avoidance decision, then battle. */
export const openNavalContactDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  from: SpaceId,
  to: SpaceId,
  attackerUnits: readonly string[],
  options: {ally?: Power; allies?: readonly Power[]} = {},
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  G.navalContinuation = null;
  if (isNavalBox(to)) {
    const candidates = navalInterceptCandidates(G, attacker, to);
    if (candidates.length > 0) {
      // 19.1: the interception interrupts the naval movement.  Record the interrupted
      // move now so `finishBattle` can offer the winner the printed right to finish it.
      const allies = navalMoveAllies({ally: options.ally, allies: options.allies});
      const leadAlly = options.ally ?? allies[0];
      G.navalContinuation = {
        power: attacker,
        from,
        contact: to,
        unitIds: [...attackerUnits],
        ...(leadAlly === undefined ? {} : {ally: leadAlly}),
        ...(allies.length > 1 ? {allies} : {}),
        intercepted: true,
      };
      return openNavalInterceptionWindow(G, ctx, attacker, from, to, attackerUnits, candidates);
    }
  }
  return openNavalAvoidOrBattle(G, ctx, attacker, from, to, attackerUnits);
};

// ---------------------------------------------------------------------------
// 19.11 Displaced naval units during wartime
// ---------------------------------------------------------------------------

/** 19.11: land units entering an enemy port displace its ships at once, then (at the action's end) intercept and fight them as attackers; a `G.flags` queue keeps that resumable. */
export const PORT_DISPLACEMENT_QUEUE_FLAG = "portDisplacementQueue";

/** One displaced fleet: the box it went to and the ships that must fight. */
export interface PortNavalDisplacement {
  port: SpaceId;
  /** The naval box the ships displaced into. */
  box: SpaceId;
  /** The player seat that answers for the displaced ships. */
  seat: Power;
  unitIds: string[];
}

const parsePortDisplacementQueue = (G: ImperialElegyState): PortNavalDisplacement[] => {
  const raw = G.flags[PORT_DISPLACEMENT_QUEUE_FLAG];
  if (typeof raw !== "string" || raw.length === 0) return [];
  const out: PortNavalDisplacement[] = [];
  for (const entry of raw.split(";")) {
    const [port, box, seat, ids] = entry.split("|");
    if (!port || !box || !isPower(seat)) continue;
    const unitIds = (ids ?? "").split(",").filter((id) => id.length > 0);
    if (unitIds.length === 0) continue;
    out.push({port, box, seat, unitIds});
  }
  return out;
};

const setPortDisplacementQueue = (
  G: ImperialElegyState,
  entries: readonly PortNavalDisplacement[],
): void => {
  G.flags[PORT_DISPLACEMENT_QUEUE_FLAG] = entries
    .map((entry) => `${entry.port}|${entry.box}|${entry.seat}|${entry.unitIds.join(",")}`)
    .join(";");
};

/** True while a 19.11 displacement still owes a battle or interception window. */
export const portDisplacementQueuePending = (G: ImperialElegyState): boolean =>
  parsePortDisplacementQueue(G).length > 0;

/** The seat answering for a displaced fleet: its player or a controlled minor's controller; an independent minor simply displaces. */
const displacedFleetSeat = (
  G: ImperialElegyState,
  port: SpaceId,
  owner: PowerOrMinor,
): Power | null => {
  if (isPower(owner)) return owner;
  if (owner === "US" || owner === "IT") return null;
  const controller = minorController(G, owner);
  if (controller !== null) return controller;
  const ally = G.spaces[port]?.ally;
  return isPower(ally) ? ally : null;
};

/** 19.11: displace each owner's ships into the first non-hostile adjacent box (5.7 tie-break); returns the queued fleets. */
export const queuePortNavalDisplacements = (
  G: ImperialElegyState,
  entering: Power,
  port: SpaceId,
): PortNavalDisplacement[] => {
  if (portBoxes(port).length === 0) return [];
  const hostiles = navalUnitsIn(G, port).filter(
    (unit) => unit.steps > 0 && hostileOwner(G, entering, unit.owner),
  );
  if (hostiles.length === 0) return [];
  const byOwner = new Map<PowerOrMinor, string[]>();
  for (const unit of hostiles) {
    const ids = byOwner.get(unit.owner) ?? [];
    ids.push(unit.id);
    byOwner.set(unit.owner, ids);
  }
  const queued: PortNavalDisplacement[] = [];
  for (const [owner, ids] of byOwner) {
    const seat = displacedFleetSeat(G, port, owner);
    const box = navalDisplacementTarget(G, owner, port);
    if (box === null) {
      // 5.7: nowhere to displace to — the ships are eliminated, no battle.
      for (const id of ids) removeUnit(G, id);
      log(G, seat ?? undefined, "portNavalDisplacement", {
        port, owner, box: null, ships: ids.join(","), eliminated: true,
      });
      continue;
    }
    const moved: string[] = [];
    for (const id of ids) {
      const unit = G.units[id];
      if (!unit) continue;
      moveUnitTo(G, unit, box);
      moved.push(id);
    }
    if (moved.length === 0) continue;
    log(G, seat ?? undefined, "portNavalDisplacement", {
      port, owner, box, ships: moved.join(","), eliminated: false,
    });
    if (seat === null) continue;
    queued.push({port, box, seat, unitIds: moved});
  }
  if (queued.length > 0) setPortDisplacementQueue(G, [...parsePortDisplacementQueue(G), ...queued]);
  return queued;
};

/** 19.11: the displaced ships are the attackers and cannot avoid battle, so the fight opens with them in `mainAttack` (no 19.2). */
const resolveDisplacedContact = (
  G: ImperialElegyState,
  ctx: Ctx,
  contact: PortNavalDisplacement,
  liveIds: readonly string[],
): SpaceId | null => {
  if (G.pending !== null || G.battle !== null) return null;
  const {box} = contact;
  const defendersPresent = navalUnitsIn(G, box).some(
    (unit) => liveIds.includes(unit.id) === false && hostileOwner(G, contact.seat, unit.owner),
  );
  if (defendersPresent && liveIds.length > 0) {
    log(G, contact.seat, "portNavalBattle", {port: contact.port, box, ships: liveIds.join(",")});
    beginNavalBattle(G, ctx, contact.seat, box, box, {attackerUnits: [...liveIds]});
    return box;
  }
  resolveNextPortDisplacement(G, ctx);
  return null;
};

/** 19.11's deferred tail: intercept first ("This displacement can be intercepted"), then fight with the displaced ships as attackers. */
export const resolveNextPortDisplacement = (
  G: ImperialElegyState,
  ctx: Ctx,
): SpaceId | null => {
  if (G.pending !== null || G.battle !== null) return null;
  const [contact, ...rest] = parsePortDisplacementQueue(G);
  setPortDisplacementQueue(G, rest);
  if (contact === undefined) return null;
  const liveIds = contact.unitIds
    .map((id) => unitById(G, id))
    .filter((unit): unit is Unit => Boolean(unit) && unit!.space === contact.box && unit!.steps > 0)
    .map((unit) => unit.id);
  if (liveIds.length === 0) return resolveNextPortDisplacement(G, ctx);
  const candidates = navalInterceptCandidates(G, contact.seat, contact.box);
  if (candidates.length === 0) return resolveDisplacedContact(G, ctx, contact, liveIds);
  log(G, contact.seat, "portNavalInterceptionWindow", {
    port: contact.port, box: contact.box, ships: liveIds.join(","),
  });
  // The window's tail (`resumeInterruptedNavalMove` with `displaced`) runs the battle
  // check once every port has declined or failed.
  return openNavalInterceptionWindow(
    G,
    ctx,
    contact.seat,
    contact.box,
    contact.box,
    liveIds,
    candidates,
    {displaced: true, port: contact.port},
  )
    ? contact.box
    : resolveNextPortDisplacement(G, ctx);
};

/** Drain deferred 19.11 work, then the 15.1 start-of-maneuver queue; displacement first (it belongs to the finished action). */
export const resolveDeferredNavalWork = (G: ImperialElegyState, ctx: Ctx): boolean => {
  if (G.settlementReviews?.length) return false;
  if (G.pending !== null || G.battle !== null) return false;
  if (portDisplacementQueuePending(G)) return resolveNextPortDisplacement(G, ctx) !== null;
  if (navalStartQueuePending(G)) return resolveNextNavalStartContact(G, ctx) !== null;
  return false;
};

/** 19.5: the port-count battle DRMs for each side, in one place. */
export interface NavalPortBattleModifiers {
  attackerDrm: number;
  defenderDrm: number;
  notes: string[];
  /** The named clauses behind each total, for the DRM breakdown. */
  sources: {side: "attacker" | "defender"; key: string; drm: number}[];
}

/** 19.5's port-count BDRMs: -2 without a friendly adjacent port, +1 for >= 2 ports more than the opponent; the chosen `portBox` decides a two-box port. */
export const navalPortBattleModifiers = (
  G: ImperialElegyState,
  attacker: Power,
  defender: PowerOrMinor,
  space: SpaceId,
  box?: SpaceId,
): NavalPortBattleModifiers => {
  const boxes = isNavalBox(space)
    ? [space]
    : box !== undefined && portBoxes(space).includes(box)
      ? [box]
      : portBoxes(space);
  const adjacentPorts = Object.values(SPACES).filter(
    (def) => def.ports !== undefined && boxes.some((entry) => def.ports!.includes(entry)),
  );
  // 19.5: a non-player defender (a minor power's or independent port's fleet) has no
  // alliance box of its own, and `friendlySpace` throws for a minor name, so only real
  // players are asked.  An independent minor's own ports still count via `control`.
  const count = (power: PowerOrMinor): number =>
    adjacentPorts.filter((def) =>
      isPower(power)
        ? combatFriendlySpace(G, def.id, power)
        : G.spaces[def.id]?.control === power || G.spaces[def.id]?.ally === power,
    ).length;
  const attackerPorts = count(attacker);
  const defenderPorts = count(defender);
  const notes: string[] = [];
  const sources: NavalPortBattleModifiers["sources"] = [];
  let attackerDrm = 0;
  let defenderDrm = 0;
  if (attackerPorts === 0) {
    attackerDrm -= 2;
    notes.push("attackerNoPortsBattle");
    sources.push({side: "attacker", key: "noFriendlyPorts", drm: -2});
  } else if (attackerPorts - defenderPorts >= 2) {
    attackerDrm += 1;
    notes.push("attackerPortAdvantageBattle");
    sources.push({side: "attacker", key: "portAdvantage", drm: 1});
  }
  if (defenderPorts === 0) {
    defenderDrm -= 2;
    notes.push("defenderNoPortsBattle");
    sources.push({side: "defender", key: "noFriendlyPorts", drm: -2});
  } else if (defenderPorts - attackerPorts >= 2) {
    defenderDrm += 1;
    notes.push("defenderPortAdvantageBattle");
    sources.push({side: "defender", key: "portAdvantage", drm: 1});
  }
  return {attackerDrm, defenderDrm, notes, sources};
};

export const beginNavalBattle = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  from: SpaceId,
  to: SpaceId,
  options: NavalBattleOptions = {},
): BattleState | null => {
  // The active player attacks with their own ships and controlled minor
  // squadrons, never with a neutral or allied player's fleet sharing the box.
  const explicitAttack = options.attackerUnits
    ?.map((id) => unitById(G, id))
    .filter((unit): unit is Unit => Boolean(unit) && unit!.naval === true && unit!.steps > 0);
  const rawAttack = explicitAttack ?? navalUnitsIn(G, from).filter(
    (unit) => unit.owner === actor || commandsAlliedMinor(G, actor, unit.owner),
  );
  const explicitDefence = options.defenderUnits
    ?.map((id) => unitById(G, id))
    .filter((unit): unit is Unit => Boolean(unit) && unit!.naval === true && unit!.steps > 0);
  const rawDefence = explicitDefence ?? navalUnitsIn(G, to).filter((u) => hostileOwner(G, actor, u.owner));
  // 5.5.4 / 19.7: a port can be attacked with at most four naval units, and an
  // overstacked port contributes at most four; keep the strongest ships deterministically.
  const byStrength = (a: Unit, b: Unit): number => (b.steps - a.steps) || a.id.localeCompare(b.id);
  const portBattle = !isNavalBox(to);
  const attackUnits = portBattle && rawAttack.length > PORT_NAVAL_LIMIT
    ? [...rawAttack].sort(byStrength).slice(0, PORT_NAVAL_LIMIT)
    : rawAttack;
  const defendUnits = portBattle && rawDefence.length > PORT_NAVAL_LIMIT
    ? [...rawDefence].sort(byStrength).slice(0, PORT_NAVAL_LIMIT)
    : rawDefence;
  if (attackUnits.length === 0) return null;
  const defender = (defendUnits.find((u) => isPower(u.owner))?.owner as Power) ?? (G.spaces[to].control as Power) ?? actor;
  const battle: BattleState = {
    kind: "naval",
    attacker: actor,
    defender,
    from,
    to,
    mainAttack: attackUnits.map((u) => u.id),
    mainDefense: defendUnits.map((u) => u.id),
    forceOwners: {attacker: attackUnits.map((u) => u.owner), defender: defendUnits.map((u) => u.owner)},
    supportAttack: [],
    supportDefense: [],
    stage: "roll",
    supportSide: "attacker",
    attackerDrm: 0,
    defenderDrm: 0,
    attackerLosses: 0,
    defenderLosses: 0,
    lossesTaken: {attacker: 0, defender: 0},
    decisive: false,
    notes: [],
    drmSources: {attacker: [], defender: []},
  };
  // 19.4: "All keys that are ports inherently have mines" — the minefield is a property
  // of a KEY port, not of a naval base or non-key port territory.  The roll itself is
  // 19.3 step 1 at the start of `resolveBattleRoll` (before the dice), so the pre-dice
  // card window can cancel it with IE-A061/IE-A066 (`noMines`).
  if (!isNavalBox(to) && isKeySpace(G, to)) {
    battle.notes.push("minefield");
    battle.mines = 0;
  }
  // 19.5 footnote: remember the adjacent box the attacker chose for a port battle and
  // use it for the printed port-count BDRMs.
  if (!isNavalBox(to) && options.portBox !== undefined) battle.portBox = options.portBox;
  // 19.5: apply the port-count DRMs (the 19.2 avoid roll keeps its own +1/-1 list in
  // `navalAvoidanceModifiers`).
  const portBattleMods = navalPortBattleModifiers(G, battle.attacker, defender, to, battle.portBox);
  for (const source of portBattleMods.sources) {
    recordBattleDrm(battle, source.side, source.drm, source.key, undefined, "rule");
  }
  battle.notes.push(...portBattleMods.notes);
  // 19.5: the remaining printed naval modifiers.  Stability comes from each side's
  // display (the defender uses its deciding player, never a minor-standing-alone
  // fallback); "only reduced units" and the GW-only exhausted-manpower penalty are per side.
  const attackerStability = stabilityDrm(G, battle.attacker);
  if (attackerStability !== 0) {
    recordBattleDrm(battle, "attacker", attackerStability, "stability", {
      power: battle.attacker,
      value: G.powers[battle.attacker]?.stability,
    }, "rule");
    battle.notes.push("stabilityAttacker");
  }
  const defenderLeader = defenderSupportPower(G, battle);
  const defenderStability = defenderLeader === null ? 0 : stabilityDrm(G, defenderLeader);
  if (defenderLeader !== null && defenderStability !== 0) {
    recordBattleDrm(battle, "defender", defenderStability, "stability", {
      power: defenderLeader,
      value: G.powers[defenderLeader]?.stability,
    }, "rule");
    battle.notes.push("stabilityDefender");
  }
  if (isReducedOnly(attackUnits)) {
    recordBattleDrm(battle, "attacker", -1, "reducedOnly", undefined, "rule");
    battle.notes.push("reducedOnlyAttacker");
  }
  if (defendUnits.length > 0 && isReducedOnly(defendUnits)) {
    recordBattleDrm(battle, "defender", -1, "reducedOnly", undefined, "rule");
    battle.notes.push("reducedOnlyDefender");
  }
  if (manpowerExhausted(G, battle.attacker)) {
    recordBattleDrm(battle, "attacker", -1, "manpowerExhausted", undefined, "rule");
    battle.notes.push("manpowerExhaustedAttacker");
  }
  if (defenderLeader !== null && manpowerExhausted(G, defenderLeader)) {
    recordBattleDrm(battle, "defender", -1, "manpowerExhausted", undefined, "rule");
    battle.notes.push("manpowerExhaustedDefender");
  }
  battle.reviewStart = battleStart(G, battle);
  G.battle = battle;
  battle.stage = "cards";
  openCombatCardWindow(G, ctx, battle, "attacker");
  return battle;
};

// ---------------------------------------------------------------------------
// 19.2 Avoiding naval battle
// ---------------------------------------------------------------------------

/** Non-ocean naval boxes (19.2): the four seas named in the rule. */
const NON_OCEAN_BOXES: readonly SpaceId[] = [
  "western-mediterranean",
  "eastern-mediterranean",
  "baltic-sea",
  "black-sea",
];

export interface NavalAvoidanceModifiers {
  drm: number;
  notes: string[];
}

/** 19.2 avoidance DRMs: modified 5+; a port counts as an adjacent box (19.5), the chosen one for a two-box port, else the union. */
export const navalAvoidanceModifiers = (
  G: ImperialElegyState,
  attacker: Power,
  defender: PowerOrMinor,
  space: SpaceId,
  box?: SpaceId,
): NavalAvoidanceModifiers => {
  const notes: string[] = [];
  let drm = 0;
  const oceanBox = isNavalBox(space) && !NON_OCEAN_BOXES.includes(space);
  if (oceanBox) {
    drm += 1;
    notes.push("oceanBox");
  }
  // 19.5 footnote: a port battle is treated as taking place in an adjacent naval box.
  // When the attacker chose the box (two-box port), only that box's ports count; the
  // union fallback below is for direct callers.
  const boxes = isNavalBox(space)
    ? [space]
    : box !== undefined && portBoxes(space).includes(box)
      ? [box]
      : portBoxes(space);
  const adjacentPorts = Object.values(SPACES).filter(
    (def) => def.ports !== undefined && boxes.some((entry) => def.ports!.includes(entry)),
  );
  const attackerPorts = adjacentPorts.filter((def) => friendlyToSide(G, def.id, attacker)).length;
  const defenderPorts = adjacentPorts.filter((def) => friendlyToSide(G, def.id, defender)).length;
  if (attackerPorts === 0) {
    drm += 1;
    notes.push("attackerNoPorts");
  }
  if (attackerPorts - defenderPorts >= 2) {
    drm -= 1;
    notes.push("attackerPortAdvantage");
  }
  return {drm, notes};
};

/** The player deciding for the naval defenders, or null for independently controlled non-player ships only. */
export const navalDefenderPower = (G: ImperialElegyState, space: SpaceId): Power | null => {
  const player = navalUnitsIn(G, space).find((unit) => isPower(unit.owner))?.owner;
  if (isPower(player)) return player;
  const control = G.spaces[space]?.control;
  if (isPower(control)) return control;
  const ally = G.spaces[space]?.ally;
  return isPower(ally) ? ally : null;
};

// ---------------------------------------------------------------------------
// 15.1 — special naval actions at the start of a maneuver step
// ---------------------------------------------------------------------------

/** The queue of naval boxes still to resolve at the start of a maneuver step. */
export const NAVAL_START_QUEUE_FLAG = "navalStartQueue";

/** `box:attacker:defender` per remaining contact, so the queue is resumable. */
const parseNavalQueue = (G: ImperialElegyState): NavalStartContact[] => {
  const raw = G.flags[NAVAL_START_QUEUE_FLAG];
  if (typeof raw !== "string" || raw.length === 0) return [];
  const out: NavalStartContact[] = [];
  for (const entry of raw.split(",")) {
    const [box, attacker, defender] = entry.split(":");
    if (!isNavalBox(box) || !isPower(attacker) || !isPower(defender)) continue;
    out.push({box, attacker, defender});
  }
  return out;
};

const setNavalQueue = (G: ImperialElegyState, contacts: readonly NavalStartContact[]): void => {
  G.flags[NAVAL_START_QUEUE_FLAG] = contacts.map((c) => `${c.box}:${c.attacker}:${c.defender}`).join(",");
};

/** 15.1: mutually opposing units in a naval box fight at the start of the maneuver step (19.2 avoidance still allowed); allied/neutral fleets do not trigger. */
export interface NavalStartContact {
  box: SpaceId;
  attacker: Power;
  defender: Power;
}

/** The seat answering for `owner`'s ships in `box`: its player, a controlled minor's controller, or the box's ally marker. */
const fleetSideOf = (G: ImperialElegyState, box: SpaceId, owner: PowerOrMinor): Power | null => {
  if (isPower(owner)) return owner;
  const controller = minorController(G, owner);
  if (controller !== null) return controller;
  const ally = G.spaces[box]?.ally;
  return isPower(ally) ? ally : null;
};

/** 15.1: every box with opposing units, the initiative-higher side attacking; per-unit check, and a box with no defending seat is dropped. */
/** The seat deciding for the fleets hostile to `attacker`: a player's own ships first, then control/ally markers. */
const hostileSeatIn = (G: ImperialElegyState, box: SpaceId, attacker: Power): Power | null => {
  const hostile = navalUnitsIn(G, box).filter(
    (unit) => unit.steps > 0 && hostileOwner(G, attacker, unit.owner),
  );
  for (const unit of hostile) {
    if (isPower(unit.owner) && unit.owner !== attacker) return unit.owner;
  }
  for (const unit of hostile) {
    const side = fleetSideOf(G, box, unit.owner);
    if (side !== null && side !== attacker) return side;
  }
  const control = G.spaces[box]?.control;
  if (isPower(control) && control !== attacker) return control;
  const ally = G.spaces[box]?.ally;
  return isPower(ally) && ally !== attacker ? ally : null;
};

/** 19.6.1(2): unescorted enemy land units caught in a box are eliminated; with enemy ships present it is a naval battle instead. */
export const eliminateCaughtLandUnits = (G: ImperialElegyState, box: SpaceId, byPower: Power): void => {
  if (!isNavalBox(box)) return;
  if (navalUnitsIn(G, box).some((unit) => hostileOwner(G, byPower, unit.owner))) return;
  const caught = landUnitsIn(G, box).filter((unit) => hostileOwner(G, byPower, unit.owner));
  if (caught.length === 0) return;
  for (const unit of caught) removeUnit(G, unit.id);
  log(G, byPower, "landUnitsCaughtInBox", {box, count: caught.length});
};

export const navalStartContacts = (
  G: ImperialElegyState,
  initiative: readonly Power[],
): NavalStartContact[] => {
  const rank = (power: Power): number => {
    const index = initiative.indexOf(power);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const out: NavalStartContact[] = [];
  const boxes = Object.keys(G.spaces)
    .filter((space) => isNavalBox(space))
    .sort();
  for (const box of boxes) {
    const ships = navalUnitsIn(G, box).filter((unit) => unit.steps > 0);
    if (ships.length < 2) continue;
    const owners = new Set<Power>();
    for (const unit of ships) {
      const side = fleetSideOf(G, box, unit.owner);
      if (side !== null) owners.add(side);
    }
    // The initiative-higher side attacks, but only when the box holds ships on both
    // sides of the hostility line.
    const attacker = [...owners]
      .sort((a, b) => rank(a) - rank(b))
      .find((power) =>
        ships.some((unit) => hostileOwner(G, power, unit.owner)) &&
        ships.some((unit) => !hostileOwner(G, power, unit.owner)));
    if (attacker === undefined) continue;
    const defender = hostileSeatIn(G, box, attacker);
    if (defender === null) continue;
    out.push({box, attacker, defender});
  }
  return out;
};

/** Start 15.1: queue every contested box and open the first; the rest drain from `G.flags.navalStartQueue` so decisions never stack. */
export const beginNavalStartBattles = (
  G: ImperialElegyState,
  ctx: Ctx,
  initiative: readonly Power[],
): SpaceId | null => {
  // Every contact already names a player seat on both sides, so 19.2's avoidance decision
  // always has an owner.  Queue first, resolve second: an impulse-start upkeep decision
  // may already own `G.pending`, and the queue waits for the resolver that closes it.
  setNavalQueue(G, navalStartContacts(G, initiative));
  return resolveNextNavalStartContact(G, ctx);
};

/** Continue 15.1 after a battle/avoidance: the next box, or null; called from `finishBattle` and the avoidance resolver. */
export const resolveNextNavalStartContact = (G: ImperialElegyState, ctx: Ctx): SpaceId | null => {
  if (G.settlementReviews?.length) return null;
  if (G.pending !== null || G.battle !== null) return null;
  // The queue records each contact's sides, so an earlier battle (or a fleet that already
  // fled) cannot change who is now fighting.
  const [contact, ...rest] = parseNavalQueue(G);
  setNavalQueue(G, rest);
  if (contact === undefined) return null;
  const {box} = contact;
  // A box whose fleets are no longer mutually hostile, or whose attacker's fleet is gone,
  // is skipped rather than fought.
  if (
    !navalUnitsIn(G, box).some((unit) => unit.steps > 0 && hostileOwner(G, contact.attacker, unit.owner)) ||
    !navalUnitsIn(G, box).some((unit) => unit.steps > 0 && unit.owner === contact.attacker)
  ) {
    return resolveNextNavalStartContact(G, ctx);
  }
  // Both fleets share the box, so `navalDefenderPower` would return whichever player ship
  // is listed first — possibly the attacker's own.  The seat answering 19.2 is the
  // hostile fleet's.
  const defender = hostileSeatIn(G, box, contact.attacker);
  if (defender === null) return resolveNextNavalStartContact(G, ctx);
  log(G, contact.attacker, "navalStartBattle", {box, defender});
  openNavalAvoidDecision(
    G,
    ctx,
    contact.attacker,
    defender,
    box,
    box,
    navalUnitsIn(G, box)
      .filter((unit) => unit.owner === contact.attacker || (!isPower(unit.owner) && G.spaces[box]?.ally === contact.attacker))
      .map((unit) => unit.id),
  );
  return box;
};

/** True while the 15.1 start-of-maneuver sequence still has boxes to resolve. */
export const navalStartQueuePending = (G: ImperialElegyState): boolean =>
  parseNavalQueue(G).length > 0;

/** One legal 19.2 destination: a naval box, or one or more ports. */
export interface NavalAvoidPlan {
  /** The chosen space (a naval box, or the primary port). */
  space: SpaceId;
  /** Ports the fleet is split across (empty for a naval box). */
  ports: SpaceId[];
}

/** 19.2: legal avoid destinations (friendly ports/boxes without enemies, not the attack origin) via a legal 12.3 route without a hostile Gibraltar; split across ports when capacity is short; one roll. */
export const navalAvoidPlans = (
  G: ImperialElegyState,
  attacker: Power,
  defender: Power,
  space: SpaceId,
  attackedFrom: SpaceId,
): NavalAvoidPlan[] => {
  // The defending fleet is exactly the block `beginNavalBattle` treats as the main
  // defence: every ship hostile to the attacker (including a controlled minor's).
  const ships = unitsIn(G, space).filter(
    (unit) => unit.naval === true && unit.steps > 0 && hostileOwner(G, attacker, unit.owner),
  );
  if (ships.length === 0) return [];
  const single: {space: SpaceId; ports: SpaceId[]}[] = [];
  const portCandidates: SpaceId[] = [];
  for (const def of Object.values(SPACES)) {
    if (def.id === space || def.id === attackedFrom) continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    const isBox = def.type === "navalBox";
    const isPort = (def.ports?.length ?? 0) > 0;
    if (!isBox && !isPort) continue;
    if (isPort && !friendlyToSide(G, def.id, defender)) continue;
    // "Players cannot avoid battle into a naval box containing enemy units."
    // Side-aware: a friendly minor's squadron in the box is not an enemy.
    if (spaceHostileTo(G, defender, def.id)) continue;
    // `planNavalMove` / `crossesHostileGibraltar` are keyed on a player Power (they read
    // `G.powers[power].alliance` and the gate permissions); an independent minor's
    // squadron retreats along the plain adjacency the caller already checked.
    if (isPower(defender)) {
      const plan = planNavalMove(G, defender, space, def.id);
      if (!plan.ok) continue;
      if (crossesHostileGibraltar(G, defender, plan.path)) continue;
    }
    if (isBox) {
      single.push({space: def.id, ports: []});
      continue;
    }
    portCandidates.push(def.id);
    const capacity = PORT_NAVAL_LIMIT - navalUnitsIn(G, def.id).length;
    if (capacity >= ships.length) single.push({space: def.id, ports: [def.id]});
  }
  // Split into two or more ports when the first port cannot hold the fleet.
  for (const primary of portCandidates) {
    if (single.some((plan) => plan.space === primary)) continue;
    const ports = [primary];
    let room = PORT_NAVAL_LIMIT - navalUnitsIn(G, primary).length;
    for (const other of portCandidates) {
      if (room >= ships.length) break;
      if (other === primary) continue;
      const free = PORT_NAVAL_LIMIT - navalUnitsIn(G, other).length;
      if (free <= 0) continue;
      ports.push(other);
      room += free;
    }
    if (room >= ships.length) single.push({space: primary, ports});
  }
  return single;
};

/** 19.2: the defender's avoid/fight decision; for a two-box port the attacker first chooses the 19.5 box, which drives the port-count DRMs and the avoid roll. */
export const openNavalAvoidDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  defender: Power,
  from: SpaceId,
  to: SpaceId,
  unitIds: readonly string[],
  box?: SpaceId,
): boolean => {
  if (G.pending !== null || G.battle !== null) return false;
  const boxes = isNavalBox(to) ? [] : portBoxes(to);
  if (boxes.length > 1 && box === undefined) {
    openDecision(G, ctx, decision(
      "navalPortBox",
      attacker,
      "Port battle adjacent to two naval boxes: the attacker chooses the box used for the 19.5 port-count DRMs",
      boxes.map((candidate) =>
        option(
          `box:${candidate}`,
          `Treat the battle as being in ${spaceLabel(candidate, "en")}`,
          {box: candidate},
          false,
          `视战斗发生于 ${spaceLabel(candidate, "zh_CN")}`,
        ),
      ),
      {attacker, defender, from, to, attackerUnits: [...unitIds]},
    ));
    return true;
  }
  const plans = navalAvoidPlans(G, attacker, defender, to, from);
  // 19.2: "modified 5+" — the DRMs depend on the contested box, not on the
  // destination, so one price per window is exact.
  const avoidable = plans.length > 0 ? navalAvoidanceModifiers(G, attacker, defender, to, box) : null;
  const avoidNeeded = avoidable === null ? 0 : Math.max(1, 5 - avoidable.drm);
  const avoidProbability = d6AtLeast(avoidNeeded);
  const options = plans.map((plan) =>
    option(
      `avoid:${plan.space}`,
      plan.ports.length > 1
        ? `Avoid battle to ${spaceLabel(plan.space, "en")} (split across ${plan.ports.length} ports) — ${needText(avoidNeeded, avoidProbability, "en")}`
        : `Avoid battle to ${spaceLabel(plan.space, "en")} — ${needText(avoidNeeded, avoidProbability, "en")}`,
      {space: plan.space, ports: plan.ports},
      false,
      plan.ports.length > 1
        ? `避战前往 ${spaceLabel(plan.space, "zh_CN")}（分散至 ${plan.ports.length} 个港口）— ${needText(avoidNeeded, avoidProbability, "zh_CN")}`
        : `避战前往 ${spaceLabel(plan.space, "zh_CN")} — ${needText(avoidNeeded, avoidProbability, "zh_CN")}`,
    ),
  );
  // A "fight" option is always available, so the decision can never deadlock.
  options.push(option("fight", "Fight the naval battle"));
  openDecision(G, ctx, decision(
    "navalAvoid",
    defender,
    box === undefined
      ? "Naval battle: attempt to avoid battle (choose the destination before rolling) or fight"
      : `Naval battle at ${spaceLabel(to, "en")} (treated as ${spaceLabel(box, "en")} for port DRMs): attempt to avoid battle or fight`,
    options,
    {
      battle: true,
      attacker,
      from,
      to,
      defender,
      attackerUnits: [...unitIds],
      ...(box === undefined ? {} : {box}),
    },
    undefined,
    box === undefined
      ? "海战：尝试避战（掷骰前选择目的地）或迎战"
      : `${spaceLabel(to, "zh_CN")} 的海战（港口 DRM 按 ${spaceLabel(box, "zh_CN")} 计）：尝试避战或迎战`,
  ));
  return true;
};

/** 19.5 footnote: resolve the attacker's two-box port choice and re-open avoidance with that box for the port DRMs. */
export const resolveNavalPortBox = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): boolean => {
  if (pending.kind !== "navalPortBox") return false;
  const context = pending.context ?? {};
  const attacker = isPower(context.attacker) ? context.attacker : null;
  const defender = isPower(context.defender) ? context.defender : null;
  const from = typeof context.from === "string" ? context.from : "";
  const to = typeof context.to === "string" ? context.to : "";
  const attackerUnits = Array.isArray(context.attackerUnits)
    ? (context.attackerUnits as unknown[]).filter((id): id is string => typeof id === "string")
    : [];
  if (attacker === null || defender === null || from === "" || to === "") return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  if (!optionId.startsWith("box:")) return false;
  const box = optionId.slice("box:".length);
  if (!portBoxes(to).includes(box)) return false;
  G.pending = null;
  log(G, attacker, "navalPortBoxChoice", {port: to, box});
  if (G.battle !== null) return true;
  const liveDefender = navalDefenderPower(G, to) ?? defender;
  return openNavalAvoidDecision(G, ctx, attacker, liveDefender, from, to, attackerUnits, box);
};

export interface NavalAvoidanceResult {
  roll: number;
  drm: number;
  total: number;
  success: boolean;
  notes: string[];
  destination: SpaceId;
}

/** Resolve a 19.2 avoid attempt: on success every defender moves (ships split across the ports, land with the first); the caller applies the printed -1 on failure. */
export const attemptNavalAvoidance = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  defender: Power,
  space: SpaceId,
  plan: NavalAvoidPlan,
  box?: SpaceId,
): NavalAvoidanceResult => {
  const {drm, notes} = navalAvoidanceModifiers(G, attacker, defender, space, box);
  const roll = die(ctx, 6);
  const total = roll + drm;
  const success = total >= 5;
  if (success) {
    const defenders = unitsIn(G, space).filter(
      (unit) => unit.steps > 0 && hostileOwner(G, attacker, unit.owner),
    );
    const ships = defenders.filter((unit) => unit.naval === true);
    const land = defenders.filter((unit) => unit.naval !== true);
    if (plan.ports.length === 0) {
      for (const unit of [...ships, ...land]) moveUnitTo(G, unit, plan.space);
    } else {
      let index = 0;
      for (const port of plan.ports) {
        let room = PORT_NAVAL_LIMIT - navalUnitsIn(G, port).length;
        while (room > 0 && index < ships.length) {
          moveUnitTo(G, ships[index], port);
          index += 1;
          room -= 1;
        }
      }
      for (const unit of land) moveUnitTo(G, unit, plan.ports[0]);
    }
  }
  log(G, defender, "navalAvoidance", {
    roll,
    drm,
    total,
    success,
    space,
    to: plan.space,
    ports: plan.ports.join(","),
  });
  return {roll, drm, total, success, notes, destination: plan.space};
};
