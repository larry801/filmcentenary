/**
 * The legal targets of a war declaration: the one list the War panel reads, so it
 * cannot offer a target `declareWar` would refuse.  A declaration is a *pair* of
 * targets (14.1: the GE/FR home cards may attack two different powers).
 *
 * Rows pass the engine's gates: `warDeclarationTargetLegal` (Russo-Turkish Wars: OT
 * only; Jihad: RU or an Ottoman-home controller), 13.4 resolution (an allied minor
 * is reached through its player), `validateWarAim` with the card's policy (RU-9's
 * Balkan liberation, Aux Armes' two keys), 13.5 truces, elimination and the 13.0
 * World Tension gate.  13.0/13.1/13.2 allow two spaces (13.3: one key of two).
 */
import {
  ImperialElegyState,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
} from "../types";
import {SPACES} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {
  BISMARCK_HOME_CARD,
  WarDeclarationAim,
  WarDeclarationEntitlement,
  allied,
  controlledBy,
  isPower,
  warDeclarationAims,
  warDeclarationPolicy,
  warDeclarationTargetLegal,
} from "./rules";
import {
  MinorWarInfo,
  WarTarget,
  hasTruce,
  isWarImmuneNonPlayer,
  minorWarDefender,
  minorWarInfo,
  nonPlayerControlId,
  validateWarAim,
  warTargetKey,
} from "./limitedWar";

/** One legal declaration the entitlement (or the ordinary action) can make. */
export interface WarTargetCandidate {
  /** The argument `declareWar` takes: a player power or `{minor}`. */
  target: WarTarget;
  /** The resolved defending primary (13.4: a minor's player ally). */
  defender: PowerOrMinor;
  /** The printed aim this declaration uses. */
  aim: WarDeclarationAim;
  /** The objective space the declaration names (13.0's first space). */
  objective: SpaceId;
}

/** A defending power the seat may declare war on, before an aim/objective. */
export interface WarDeclarationDefender {
  target: WarTarget;
  defender: PowerOrMinor;
}

/** Every aim an ordinary declaration may use, in the player aid's order. */
export const ALL_WAR_AIMS: readonly WarDeclarationAim[] = ["conquest", "liberation", "unification"];

/** A stable identity for a candidate, used as a React key and for de-duplication. */
export const warTargetCandidateKey = (candidate: WarTargetCandidate): string =>
  `${warTargetKey(candidate.target)}:${candidate.aim}:${candidate.objective}`;

/** A target's identity is shared with the engine (`WarTarget` lives there). */
export {warTargetKey};

/** The aims a declaration may use: the card's printed list, or every aim. */
export const declarationAimsFor = (
  entitlement: WarDeclarationEntitlement | null,
): readonly WarDeclarationAim[] => {
  if (entitlement === null) return ALL_WAR_AIMS;
  return entitlement.aim !== null ? [entitlement.aim] : [...warDeclarationAims(entitlement.card)];
};

/** The spaces one target's objectives may come from, in printed order; an allied minor resolves to its player ally first (13.4). */
const spacesOf = (G: ImperialElegyState, target: WarTarget): SpaceId[] => {
  if (typeof target === "string") return Object.keys(SPACES).filter((id) => controlledBy(G, id, target));
  const controlId = nonPlayerControlId(target.minor);
  return Object.keys(SPACES).filter((id) => G.spaces[id]?.control === controlId);
};

/** The objective spaces a declaration on `targets` may name, before the aim. */
const objectiveSpaces = (G: ImperialElegyState, targets: readonly WarTarget[]): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const target of targets) {
    for (const space of spacesOf(G, target)) if (!out.includes(space)) out.push(space);
  }
  return out;
};

/** The engine's printed aim policy, or no restrictions for an ordinary declaration. */
const aimRulesFor = (entitlement: WarDeclarationEntitlement | null) => {
  const policy = entitlement === null ? null : warDeclarationPolicy(entitlement.card);
  return {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
  };
};

/** Every defender this seat may declare war on now; empty during a war, at WTT 3+ (13.0), when eliminated or with no legal defender. */
export const declarationDefenders = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
): WarDeclarationDefender[] => {
  if (G.war !== null) return [];
  if (G.wtt >= 3) return [];
  if (G.powers[power]?.eliminated === true) return [];

  const out: WarDeclarationDefender[] = [];
  // Player powers in seat order.  A non-player power defended by one of them is
  // not enumerated separately: 13.4 makes the declaration a war on the player.
  for (const defender of POWERS) {
    if (defender === power) continue;
    if (G.powers[defender].eliminated) continue;
    // Rule 8.1.2: an alliance member cannot be declared war on.  The same gate
    // is enforced by `declareWar`, so the panel can never offer a refused target.
    if (allied(G, power, defender)) continue;
    if (hasTruce(G, power, defender)) continue;
    if (!warDeclarationTargetLegal(G, entitlement, defender)) continue;
    out.push({target: defender, defender});
  }

  // Independent non-player powers (13.4): a minor allied to a player is defended
  // by that player and so is reached through the player row above.
  const minors = Object.keys(MINOR_POWER_HOMES).sort();
  for (const minor of minors) {
    // 12.17.1: the US and the CSA can never be a war target.
    if (isWarImmuneNonPlayer(minor)) continue;
    const info: MinorWarInfo = minorWarInfo(G, power, minor);
    if (!info.ok) continue;
    if (info.ally !== null) continue;
    const defender = minorWarDefender(info);
    if (!warDeclarationTargetLegal(G, entitlement, defender)) continue;
    out.push({target: {minor}, defender});
  }

  const seen = new Set<string>();
  return out.filter((entry) => {
    const key = warTargetKey(entry.target);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Errata 13.4.5: beside an unaligned minor a Bismarck declaration also offers allied minors as second targets, labelled with their ally. */
const alliedMinorTargets = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement,
): WarDeclarationDefender[] => {
  const out: WarDeclarationDefender[] = [];
  for (const minor of Object.keys(MINOR_POWER_HOMES).sort()) {
    if (isWarImmuneNonPlayer(minor)) continue;
    const info: MinorWarInfo = minorWarInfo(G, power, minor);
    if (!info.ok || info.ally === null || info.ally === power) continue;
    if (!warDeclarationTargetLegal(G, entitlement, info.ally)) continue;
    out.push({target: {minor}, defender: info.ally});
  }
  return out;
};

/**
 * Every second target a two-target declaration may name beside `entry`.  14.1 speaks
 * of *powers*, not spaces; the gates are `declareWar`'s (13.5, elimination, the
 * attacker, the target list) plus the pair rule: 13.0 needs an objective, so each
 * named power must be attackable alone (Bismarck's unification listed nearly all).
 * Errata 13.4.5 adds the allied-minor row beside an unaligned minor.
 */
export const declarationSecondTargets = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
  entry: WarDeclarationDefender,
  aim: WarDeclarationAim,
): WarDeclarationDefender[] => {
  if (entitlement === null) return [];
  const policy = warDeclarationPolicy(entitlement.card);
  if (policy === null || policy.maxPowers < 2 || !policy.twoPowerAims.includes(aim)) return [];

  const firstInfo = typeof entry.target === "string"
    ? null
    : minorWarInfo(G, power, entry.target.minor);
  const firstIsUnalignedMinor = firstInfo !== null && firstInfo.ok && firstInfo.ally === null;
  const extras = entitlement.card === BISMARCK_HOME_CARD && firstIsUnalignedMinor
    ? alliedMinorTargets(G, power, entitlement)
    : [];
  const seen = new Set<string>();
  return [...declarationDefenders(G, power, entitlement), ...extras]
    .filter((candidate) => warTargetKey(candidate.target) !== warTargetKey(entry.target))
    // The second target must be attackable under the same aim by itself: a power
    // with no objective of its own only borrows the first target's spaces.
    .filter((candidate) =>
      declarationObjectives(G, power, entitlement, candidate, aim).length > 0)
    .filter((candidate) => {
      const key = warTargetKey(candidate.target);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/** The objective spaces a declaration may name for `aim`: every row is one `declareWar` accepts (13.3's key limit, RU-9's list), and `second` must form a legal pair. */
export const declarationObjectives = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
  entry: WarDeclarationDefender,
  aim: WarDeclarationAim,
  second: WarDeclarationDefender | null = null,
  italianBeneficiary?: string,
): SpaceId[] => {
  if (G.war !== null) return [];
  if (G.wtt >= 3) return [];
  if (G.powers[power]?.eliminated === true) return [];
  const targets: WarTarget[] = second === null ? [entry.target] : [entry.target, second.target];
  const defenders: PowerOrMinor[] = second === null ? [entry.defender] : [entry.defender, second.defender];
  const rules = aimRulesFor(entitlement);
  return objectiveSpaces(G, targets).filter((objective) =>
    validateWarAim(G, power, entry.defender, aim, [objective], {
      ...rules,
      ...(second === null ? {} : {defenders}),
      ...(italianBeneficiary !== undefined ? {italianBeneficiary} : {}),
    }).ok);
};

/** The optional second objective; `selected` is the first, and the engine validates the pair (and both defenders under 14.1). */
export const declarationSecondObjectives = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
  entry: WarDeclarationDefender,
  aim: WarDeclarationAim,
  selected: SpaceId,
  second: WarDeclarationDefender | null = null,
  italianBeneficiary?: string,
): SpaceId[] => {
  const rules = aimRulesFor(entitlement);
  const defenders: PowerOrMinor[] | undefined =
    second !== null ? [entry.defender, second.defender] : undefined;
  return declarationObjectives(G, power, entitlement, entry, aim, second, italianBeneficiary)
    .filter((objective) => objective !== selected)
    .filter((objective) => validateWarAim(G, power, entry.defender, aim, [selected, objective], {
      ...rules,
      ...(defenders !== undefined ? {defenders} : {}),
      ...(italianBeneficiary !== undefined ? {italianBeneficiary} : {}),
    }).ok);
};

/** Every declaration a live home-card entitlement can make, as complete candidates; empty without one (the ordinary form asks step by step). */
export const declarationTargetCandidates = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
): WarTargetCandidate[] => {
  if (entitlement === null) return [];
  const aims = declarationAimsFor(entitlement);
  const candidates: WarTargetCandidate[] = [];
  for (const entry of declarationDefenders(G, power, entitlement)) {
    for (const aim of aims) {
      for (const objective of declarationObjectives(G, power, entitlement, entry, aim)) {
        candidates.push({target: entry.target, defender: entry.defender, aim, objective});
      }
    }
  }
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = warTargetCandidateKey(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Why a declaration cannot be made right now: a state gate, or one player power refused for the chosen aim. */
export type DeclarationUnavailableReason =
  | {code: "war"}
  | {code: "world-tension"; wtt: number}
  | {code: "phase"}
  | {code: "eliminated"}
  | {code: "allied"; power: Power}
  | {code: "truce"; power: Power}
  | {code: "card-target"; power: Power}
  | {code: "no-objective"; power: Power}
  | {code: "no-target"};

/** Options for the diagnosis; the UI passes its own action-impulse gate and 13.2.1 beneficiary. */
export interface DeclarationUnavailableOptions {
  canActionCard?: boolean;
  italianBeneficiary?: string;
}

/** A player power the declaration form never lists, and the gate that removed it before any aim check. */
export interface DeclarationExcludedPower {
  code: "allied" | "truce" | "card-target";
  power: Power;
}

/** Player powers removed from every aim's defender list (8.1.2 alliance, 13.5 truce, the card's target list). */
export const declarationExcludedPowers = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
): DeclarationExcludedPower[] => {
  const out: DeclarationExcludedPower[] = [];
  for (const defender of POWERS) {
    if (defender === power) continue;
    if (G.powers[defender].eliminated) continue;
    if (allied(G, power, defender)) out.push({code: "allied", power: defender});
    else if (hasTruce(G, power, defender)) out.push({code: "truce", power: defender});
    else if (!warDeclarationTargetLegal(G, entitlement, defender)) out.push({code: "card-target", power: defender});
  }
  return out;
};

/**
 * Explain why `declarationDefenders`/`declarationObjectives` offer no row for
 * `aim`, in the same gate order the engine applies (13.0 state gates first, then
 * 8.1.2 alliance, 13.5 truce, the card's printed target list and the aim's
 * objective check per player power).  Diagnostic only: never authorizes a move.
 */
export const declarationUnavailableReasons = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement | null,
  aim: WarDeclarationAim,
  options: DeclarationUnavailableOptions = {},
): DeclarationUnavailableReason[] => {
  if (G.war !== null) return [{code: "war"}];
  if (G.wtt >= 3) return [{code: "world-tension", wtt: G.wtt}];
  if (options.canActionCard === false) return [{code: "phase"}];
  if (G.powers[power]?.eliminated === true) return [{code: "eliminated"}];

  const excluded = declarationExcludedPowers(G, power, entitlement);
  const excludedPowers = new Set(excluded.map((entry) => entry.power));
  const reasons: DeclarationUnavailableReason[] = [...excluded];
  for (const defender of POWERS) {
    if (defender === power) continue;
    if (G.powers[defender].eliminated) continue;
    if (excludedPowers.has(defender)) continue;
    if (declarationObjectives(G, power, entitlement, {target: defender, defender}, aim, null, options.italianBeneficiary).length === 0) {
      reasons.push({code: "no-objective", power: defender});
    }
  }
  // No player-power row explains it: every other player power is eliminated or
  // none remained; non-player targets had no legal row either.
  return reasons.length > 0 ? reasons : [{code: "no-target"}];
};
