/**
 * Imperial Elegy — the Alliance Track (rules 8.0–8.6): taCommitted — taAligned —
 * neutral — teAligned — teCommitted.
 *
 * Rule 8.4: "Only three player powers can ever be in an alliance." Every live path
 * into an alliance box goes through this module, so the cap lives in one place:
 * `shiftAlliance` refuses a step admitting a fourth player, and
 * `allianceAtCapacity`/`canJoinAlliance` serve the resolution step, event shifts and
 * the GW neutral entry. 8.4's printed exception (a forced defender may join a full
 * alliance) is used only by `declarationShift`, called from `moves.ts#declareWar`
 * (8.2). Italy and the US are not player powers, so their GW entries never call
 * these helpers.
 */

import {AllianceBox, ImperialElegyState, Power, POWERS} from "../types";
import {italyAllianceBox, shiftItalyToward} from "./italyEntry";

/** The five Alliance Track boxes, ordered from the Triple Alliance to the Entente. */
export const ALLIANCE_TRACK: readonly AllianceBox[] = [
  "taCommitted",
  "taAligned",
  "neutral",
  "teAligned",
  "teCommitted",
] as const;

/** The printed limit: three player powers per alliance (rule 8.4). */
export const ALLIANCE_MAX_PLAYERS = 3;

export type AllianceSide = "te" | "ta";

/** The alliance a box belongs to, or null for the neutral box. */
export const sideOfAllianceBox = (box: AllianceBox): AllianceSide | null => {
  if (box === "teAligned" || box === "teCommitted") return "te";
  if (box === "taAligned" || box === "taCommitted") return "ta";
  return null;
};

/** True when `box` is one of the two committed boxes. */
export const isCommittedAllianceBox = (box: AllianceBox): boolean =>
  box === "teCommitted" || box === "taCommitted";

/**
 * Player powers in `side`'s alliance (aligned or committed); non-player majors
 * (unified Italy, the US) are not counted (rule 8.4).
 */
export const allianceMembers = (G: ImperialElegyState, side: AllianceSide): Power[] =>
  POWERS.filter((power) => sideOfAllianceBox(G.powers[power].alliance) === side);

/**
 * Rule 8.4: the alliance already has its three player powers. `except` asks "can
 * this power join without counting itself?" (aligned → committed).
 */
export const allianceAtCapacity = (
  G: ImperialElegyState,
  side: AllianceSide,
  except: Power | null = null,
): boolean => allianceMembers(G, side).filter((power) => power !== except).length >= ALLIANCE_MAX_PLAYERS;

/**
 * Rule 8.4: may `power` be in `side`'s alliance? A power already there may always
 * move within it; an outsider may join only under three player members.
 */
export const canJoinAlliance = (G: ImperialElegyState, power: Power, side: AllianceSide): boolean => {
  if (sideOfAllianceBox(G.powers[power].alliance) === side) return true;
  return !allianceAtCapacity(G, side, power);
};

/** The box one step toward `direction` from `box` (a direction of "neutral" walks to the centre). */
export const stepAllianceBox = (box: AllianceBox, direction: AllianceSide | "neutral"): AllianceBox => {
  const index = ALLIANCE_TRACK.indexOf(box);
  if (index < 0) return box;
  if (direction === "neutral") {
    if (index === 2) return box;
    return ALLIANCE_TRACK[index + (index < 2 ? 1 : -1)];
  }
  if (direction === "te") return ALLIANCE_TRACK[Math.min(ALLIANCE_TRACK.length - 1, index + 1)];
  return ALLIANCE_TRACK[Math.max(0, index - 1)];
};

export interface AllianceShiftResult {
  /** The box the chit started in. */
  from: AllianceBox;
  /** The box the chit ended in. */
  to: AllianceBox;
  /** How many boxes were actually shifted. */
  steps: number;
  /** True when a step was refused by the 8.4 cap or an event's ban on returning to neutrality; earlier legal steps still apply. */
  blocked: boolean;
}

export interface AllianceShiftOptions {
  /**
   * Rule 8.4's printed exception: "when a defender is forced to shift after a
   * declaration of war, the defender can shift into an alliance that already has
   * three players." Only the 8.2 declaration shift may set this.
   */
  ignoreCap?: boolean;
  /** A015/A111: a player who began the impulse neutral cannot shift back. */
  preventNeutral?: boolean;
}

/**
 * Move `power`'s chit up to `steps` boxes toward `direction`, refusing any step
 * into a full alliance — the single application helper for rule 8.4 (resolution
 * step, Shifting Alliances/Alliance System events, card specials). Neutrality is
 * never capped, but an alliance is checked at every step, so a double shift from
 * the other aligned box stops at neutral when the target is full (8.6.1).
 * `options.ignoreCap` is reserved for the printed 8.4 declaration exception.
 */
export const shiftAlliance = (
  G: ImperialElegyState,
  power: Power,
  direction: AllianceSide | "neutral",
  steps = 1,
  options: AllianceShiftOptions = {},
): AllianceShiftResult => {
  const p = G.powers[power];
  const from = p.alliance;
  let current = from;
  let applied = 0;
  let blocked = false;
  for (let i = 0; i < Math.max(0, steps); i += 1) {
    const next = stepAllianceBox(current, direction);
    if (next === current) break;
    if (next === "neutral" && options.preventNeutral) {
      blocked = true;
      break;
    }
    const side = sideOfAllianceBox(next);
    if (side !== null && options.ignoreCap !== true && !canJoinAlliance(G, power, side)) {
      blocked = true;
      break;
    }
    current = next;
    applied += 1;
  }
  p.alliance = current;
  return {from, to: current, steps: applied, blocked};
};

/**
 * Put a player's chit directly in `box`, refusing a fourth player. Used where the
 * printed effect names a box rather than a direction (crisis table, treaty).
 */
export const setAlliance = (G: ImperialElegyState, power: Power, box: AllianceBox): boolean => {
  const side = sideOfAllianceBox(box);
  if (side !== null && !canJoinAlliance(G, power, side)) return false;
  G.powers[power].alliance = box;
  return true;
};

// Rule 8.2 — the declaration-driven defender shift

/**
 * Rule 8.2: a declaration of war shifts the defender one space away from the
 * attacker. The direction comes from the two chits — a neutral defender attacked by
 * an aligned power shifts to the *opposite* aligned box.
 *
 * Null when both chits share a box: allowed only in neutral (8.1.2 bans declaring on
 * an alliance member), where 8.2 gives the defending power the choice of box.
 */
export const declarationShiftDirection = (
  attackerBox: AllianceBox,
  defenderBox: AllianceBox,
): AllianceSide | null => {
  const attacker = ALLIANCE_TRACK.indexOf(attackerBox);
  const defender = ALLIANCE_TRACK.indexOf(defenderBox);
  if (attacker < 0 || defender < 0 || attacker === defender) return null;
  return defender > attacker ? "te" : "ta";
};

/** The alliance box one 8.2 step toward `side` from `box`, without the cap check. */
export const declarationShiftDestination = (box: AllianceBox, side: AllianceSide): AllianceBox =>
  stepAllianceBox(box, side);

export interface DeclarationShiftResult {
  /** The defender whose chit moved. */
  power: Power;
  from: AllianceBox;
  /** Destination box, or null while the both-neutral choice is still open. */
  to: AllianceBox | null;
  steps: number;
  /** True when rule 8.4's declaration exception let the chit enter a full alliance. */
  forced: boolean;
  /** True when both chits were neutral and the defender must choose the box. */
  needsChoice: boolean;
}

/**
 * Rule 8.2 / 14.2 — the declaration-driven defender shift, applying 8.4's printed
 * exception ("... the defender can shift into an alliance that already has three
 * players"). `side` is needed only for the both-neutral case; without it the helper
 * reports `needsChoice` and leaves the chit untouched. No die is rolled.
 */
export const declarationShift = (
  G: ImperialElegyState,
  attacker: Power,
  defender: Power,
  side?: AllianceSide,
): DeclarationShiftResult => {
  const attackerBox = G.powers[attacker].alliance;
  const defenderBox = G.powers[defender].alliance;
  const derived = declarationShiftDirection(attackerBox, defenderBox);
  const direction = derived ?? side ?? null;
  if (direction === null) {
    return {
      power: defender,
      from: defenderBox,
      to: null,
      steps: 0,
      forced: false,
      needsChoice: true,
    };
  }
  const destination = declarationShiftDestination(defenderBox, direction);
  const sideOfDestination = sideOfAllianceBox(destination);
  const forced =
    sideOfDestination !== null &&
    destination !== defenderBox &&
    !canJoinAlliance(G, defender, sideOfDestination);
  const shift = shiftAlliance(G, defender, direction, 1, {ignoreCap: true});
  return {
    power: defender,
    from: shift.from,
    to: shift.to,
    steps: shift.steps,
    forced,
    needsChoice: false,
  };
};

// Rule 14.2 — the player ally that aids a non-player power

/** The result of the 14.2 shift for a player ally aiding a non-player power. */
export interface AllyAidShiftResult {
  /** The defending ally whose chit moved. */
  power: Power;
  from: AllianceBox;
  /** Destination box, or null while the both-neutral choice is still open. */
  to: AllianceBox | null;
  steps: number;
  /** Chosen direction, or null while the both-neutral choice is still open. */
  direction: AllianceSide | null;
  /**
   * True when the chits gave no direction (both neutral): with `deferChoice` no
   * chit moved, otherwise the Triple-Entente-first default was used.
   */
  defaultDirection: boolean;
  /** Rule 8.2: both chits neutral, so the defending power chooses the box. */
  needsChoice: boolean;
  /** True when rule 8.4 stopped the chit entering a full alliance. */
  blocked: boolean;
}

/**
 * Rule 14.2: the defender (including a player ally that just agreed to aid a minor)
 * shifts its chit away from the attacker as in 8.2. The aid is voluntary, so the 8.4
 * cap applies — no 8.2 exception.
 *
 * Both neutral gives the choice to the defending power: `deferChoice` opens it
 * (`needsChoice`, no chit moved), else the Triple-Entente-first default serves flows
 * that cannot prompt.
 */
export const allyAidShift = (
  G: ImperialElegyState,
  attacker: Power,
  ally: Power,
  options: {side?: AllianceSide; steps?: number; deferChoice?: boolean} = {},
): AllyAidShiftResult => {
  const from = G.powers[ally].alliance;
  const attackerBox = G.powers[attacker].alliance;
  const derived = declarationShiftDirection(attackerBox, from);
  // 8.2: only the both-neutral case is a free choice for the defender.  Two
  // chits sharing a non-neutral box keep the historical default.
  if (
    derived === null
    && attackerBox === "neutral"
    && from === "neutral"
    && options.side === undefined
    && options.deferChoice === true
  ) {
    return {
      power: ally,
      from,
      to: null,
      steps: 0,
      direction: null,
      defaultDirection: true,
      needsChoice: true,
      blocked: false,
    };
  }
  const direction: AllianceSide =
    derived ?? options.side ?? (canJoinAlliance(G, ally, "te") ? "te" : "ta");
  const shift = shiftAlliance(G, ally, direction, options.steps ?? 1);
  return {
    power: ally,
    from: shift.from,
    to: shift.to,
    steps: shift.steps,
    direction,
    defaultDirection: derived === null,
    needsChoice: false,
    blocked: shift.blocked,
  };
};

// Rule 8.2 — the unified-Italy random declaration shift

/** The result of a unified-Italy declaration shift. */
export interface ItalyDeclarationShiftResult {
  /** True when the printed clause applied and the Italy chit moved. */
  applied: boolean;
  /** True when 8.2's random clause (a neutral attacker, no aid) decided it. */
  random: boolean;
  /** The server die, only when the random clause applied. */
  roll: number | null;
  side: AllianceSide | null;
  from: AllianceBox;
  to: AllianceBox;
  /** Boxes the chit actually moved (1 unless it was already at the extreme). */
  steps: number;
}

/**
 * Rule 8.2: a unified Italy attacked by a neutral player and not aided by one
 * [13.4.2] rolls a die to pick its shift (1-3 Triple Entente, 4-6 Triple Alliance);
 * an aligned attacker shifts Italy away from its own chit instead. The roll is the
 * caller's (`ctx.random.Die(6)`), and 8.4's cap does not apply: Italy is not a player.
 */
export const italyDeclarationShift = (
  G: ImperialElegyState,
  attacker: Power,
  rolled: number,
  aided: boolean,
): ItalyDeclarationShiftResult => {
  const from = italyAllianceBox(G);
  const unified = G.persistent.italyUnified === true || G.flags.italyUnified === true;
  if (!unified || aided) {
    return {applied: false, random: false, roll: null, side: null, from, to: from, steps: 0};
  }
  const stepsFor = (to: AllianceBox): number => (to === from ? 0 : 1);
  const attackerBox = G.powers[attacker]?.alliance ?? "neutral";
  if (attackerBox !== "neutral") {
    const direction = declarationShiftDirection(attackerBox, from);
    if (direction === null) {
      return {applied: false, random: false, roll: null, side: null, from, to: from, steps: 0};
    }
    const to = shiftItalyToward(G, direction);
    return {applied: true, random: false, roll: null, side: direction, from, to, steps: stepsFor(to)};
  }
  const side: AllianceSide = rolled <= 3 ? "te" : "ta";
  const to = shiftItalyToward(G, side);
  return {applied: true, random: true, roll: rolled, side, from, to, steps: stepsFor(to)};
};
