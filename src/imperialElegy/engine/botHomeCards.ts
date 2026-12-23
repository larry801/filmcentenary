/**
 * Shared home-card branches for both bot policies.
 *
 * The printed Rule 34 PAC (B1/B2) and the Victoria v2 sheet overlap on the home
 * card rows: UK Balance of Power, GE Bismarck / German General Staff fallback,
 * AU's Habsburg unification war, and RU's fallback to God Save the Tsar.  Policy
 * differences (army-strength comparison, AU target selection and a few event
 * options) are selected through `HomeBotProfile`; every helper is pure/read-only
 * except the small move probes used to reuse the engine's own legality gates.
 */
import type {Ctx} from "boardgame.io";
import {
  CardId,
  ImperialElegyState,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
  WarState,
} from "../types";
import {SPACES, isNavalBox, neighboursOf} from "../constant/spaces";
import {cardById} from "./deck";
import {cpPlayability, eventPlayability} from "./playability";
import {
  allied,
  commandsAlliedMinor,
  freeGrantCp,
  hasPacificationMarker,
  isArmyKind,
  isPower,
  landUnitsIn,
  warDeclarationPolicy,
} from "./rules";
import {
  declarationDefenders,
  declarationObjectives,
  type WarTargetCandidate,
} from "./declarationTargets";
import {
  DEFAULT_SPACE_NATIONALITIES,
  ITALIAN_UNIFICATION_STATES,
  belligerentsOf,
  conquestDeclarationPenalty,
  hasMarkerWithMinor,
  hasTruce,
  joinBreaksTruce,
  validateWarAim,
} from "./limitedWar";
import {sideOfAllianceBox} from "./alliance";
import {pacificationCost as pacificationCostFor, recruitmentLimits} from "./characteristics";
import {pacificationProblem} from "./pacification";
import {counterRemaining, hasCounterFor} from "./counters";
import {buildEf as buildEfMove, buildFort as buildFortMove, impulseAlreadyUsed, recruit as recruitMove} from "../moves";
import {isBotPower} from "../configuration";

export type HomeBotProfile = "rule34" | "victoria";

export const HOME_CARDS = {
  GE_BISMARCK: "IE-H-GE-1" as CardId,
  GE_GGS: "IE-H-GE-2" as CardId,
  UK_SUN: "IE-H-UK-3" as CardId,
  UK_BALANCE: "IE-H-UK-4" as CardId,
  FR_CITY: "IE-H-FR-5" as CardId,
  FR_AUX: "IE-H-FR-6" as CardId,
  AU_HABSBURG: "IE-H-AU-7" as CardId,
  AU_KAISERREICH: "IE-H-AU-8" as CardId,
  RU_WARS: "IE-H-RU-9" as CardId,
  RU_GOD_SAVE: "IE-H-RU-10" as CardId,
} as const;

const {GE_BISMARCK, GE_GGS, UK_BALANCE, FR_AUX, FR_CITY, AU_HABSBURG, AU_KAISERREICH, RU_WARS, RU_GOD_SAVE} = HOME_CARDS;
const GERMAN_MINORS: readonly SpaceId[] = ["bavaria", "saxony", "hanover"];

/** Stable state-keyed die, matching the helper in `bot.ts`. */
export const homeStableDie = (text: string, sides = 6): number => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % sides) + 1;
};

const ctxDie = (ctx: Ctx | undefined, sides = 6): number => {
  const random = ctx?.random as {Die?: (sides: number) => number} | undefined;
  if (typeof random?.Die !== "function") return 3;
  try {
    const value = random.Die(sides);
    return typeof value === "number" && value >= 1 && value <= sides ? value : 3;
  } catch {
    return 3;
  }
};

const isBotSeat = (G: ImperialElegyState, power: Power): boolean =>
  isBotPower(G, power) || G.powers[power]?.flags?.isBot === true;

const ownedArmySteps = (G: ImperialElegyState, owner: Power): number =>
  Object.values(G.units).reduce((sum, unit) => {
    if (!isArmyKind(unit.kind)) return sum;
    if (unit.owner === owner) return sum + unit.steps;
    if (typeof unit.owner === "string" && commandsAlliedMinor(G, owner, unit.owner)) return sum + unit.steps;
    return sum;
  }, 0);

const targetArmySteps = (G: ImperialElegyState, defender: PowerOrMinor): number =>
  Object.values(G.units).reduce((sum, unit) => {
    if (!isArmyKind(unit.kind)) return sum;
    if (unit.owner === defender) return sum + unit.steps;
    if (typeof unit.owner === "string" && isPower(defender) && commandsAlliedMinor(G, defender, unit.owner)) {
      return sum + unit.steps;
    }
    return sum;
  }, 0);

/** v2 p. 11: the attacking side's army steps, callable major allies weighted (aligned ×½). */
export const homeSideArmySteps = (G: ImperialElegyState, side: PowerOrMinor): number => {
  if (!isPower(side)) return targetArmySteps(G, side);
  let total = ownedArmySteps(G, side);
  for (const ally of POWERS) {
    if (ally === side || G.powers[ally]?.eliminated === true) continue;
    if (!allied(G, side, ally)) continue;
    const weight = G.powers[ally].alliance.endsWith("Aligned") ? 0.5 : 1;
    total += weight * ownedArmySteps(G, ally);
  }
  return total;
};

/** B2's 4-step guard vs v2 p. 11's comparison; unaligned minors use the peacetime army/reserve rule. */
export const homeMayDeclare = (
  G: ImperialElegyState,
  power: Power,
  defender: PowerOrMinor,
  profile: HomeBotProfile,
): boolean => {
  if (profile === "victoria") {
    if (isPower(defender)) return homeSideArmySteps(G, defender) <= homeSideArmySteps(G, power);
    const limits = recruitmentLimits(G, power);
    return limits.currentArmies >= limits.armyLimit
      && G.powers[power].reserves.length >= Math.ceil(limits.reserveLimit / 2);
  }
  return targetArmySteps(G, defender) - ownedArmySteps(G, power) < 4;
};

/** B1's GE declaration condition, shared by both policies. */
export const homeGeMayDeclare = (G: ImperialElegyState): boolean => {
  const limits = recruitmentLimits(G, "GE");
  return limits.currentArmies >= limits.armyLimit && G.powers.GE.reserves.length >= 1;
};

type SyntheticEntitlement = {card: CardId; cp: number; aim: "liberation" | "unification" | "conquest" | null};

const syntheticEntitlement = (card: CardId, cp = 3, aim: SyntheticEntitlement["aim"] = null): SyntheticEntitlement => ({
  card, cp, aim,
});

const candidatesForAim = (
  G: ImperialElegyState,
  power: Power,
  entitlement: SyntheticEntitlement | null,
  aim: "liberation" | "unification" | "conquest",
  profile: HomeBotProfile,
  italianBeneficiary?: string,
): WarTargetCandidate[] => {
  const out: WarTargetCandidate[] = [];
  for (const entry of declarationDefenders(G, power, entitlement)) {
    for (const objective of declarationObjectives(G, power, entitlement, entry, aim, null, italianBeneficiary)) {
      if (!homeMayDeclare(G, power, entry.defender, profile)) continue;
      out.push({target: entry.target, defender: entry.defender, aim, objective});
    }
  }
  return out;
};

const candidatesForEntitlement = (
  G: ImperialElegyState,
  power: Power,
  entitlement: SyntheticEntitlement,
  profile: HomeBotProfile,
): WarTargetCandidate[] => {
  const policy = warDeclarationPolicy(entitlement.card);
  const aims: readonly ("liberation" | "unification" | "conquest")[] = entitlement.aim !== null
    ? [entitlement.aim]
    : policy?.aims ?? ["liberation", "unification", "conquest"];
  return [...new Set(aims)].flatMap((aim) =>
    candidatesForAim(G, power, entitlement, aim, profile));
};

const landDistances = (G: ImperialElegyState, power: Power): Map<SpaceId, number> => {
  const distances = new Map<SpaceId, number>();
  const queue: SpaceId[] = [];
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== power || unit.naval || !unit.space) continue;
    if (!distances.has(unit.space)) {
      distances.set(unit.space, 0);
      queue.push(unit.space);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    const nextDistance = (distances.get(current) ?? 0) + 1;
    for (const next of neighboursOf(current)) {
      if (distances.has(next)) continue;
      distances.set(next, nextDistance);
      queue.push(next);
    }
  }
  return distances;
};

const maxObjectivesFor = (
  G: ImperialElegyState,
  power: Power,
  defender: PowerOrMinor,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
): number => {
  if (profile === "rule34") return G.powers[power].industry === 0 ? 1 : 2;
  if (G.powers[power].industry <= 1 && power !== "GE") return 1;
  const alliance = G.powers[power].alliance;
  const side = alliance.startsWith("te") ? "te" : alliance.startsWith("ta") ? "ta" : null;
  if (side !== null && power !== "GE") {
    const alliedSteps = POWERS.filter((x) => G.powers[x].alliance.startsWith(side))
      .reduce((sum, x) => sum + ownedArmySteps(G, x), 0);
    if (alliedSteps - targetArmySteps(G, defender) >= 10 && G.powers[power].industry >= 2) return 2;
  }
  if (power === "GE") return 2;
  return ctxDie(ctx) <= 3 ? 1 : 2;
};

export const homeStrategicRival = (G: ImperialElegyState, power: Power): Power | null => {
  if (power === "RU") return "OT";
  if (power !== "GE") return null;
  for (const other of POWERS) {
    if (other === "GE" || G.powers[other]?.eliminated === true) continue;
    const controlsGerman = Object.values(SPACES).some((def) =>
      def.flashpoints?.includes("germany") === true && G.spaces[def.id]?.control === other);
    const alliedGermanMinor = Object.values(SPACES).some((def) =>
      def.flashpoints?.includes("germany") === true && G.spaces[def.id]?.ally === other);
    if (controlsGerman || alliedGermanMinor) return other;
  }
  return null;
};

const rankGeTarget = (G: ImperialElegyState, rival: Power | null, candidate: WarTargetCandidate): number => {
  if (isPower(candidate.target)) return candidate.defender === rival ? 2 : 3;
  return candidate.defender === null || !isPower(candidate.defender) ? 0 : 1;
};

/**
 * Build a `declareWar` move from candidates.  `entitlement` null means the
 * declaration is funded by the impulse CP (`cp` must equal `impulseCardCp`);
 * otherwise the move passes `entitlement.cp` and the engine consumes the live
 * entitlement.
 */
const declarationMove = (
  G: ImperialElegyState,
  power: Power,
  candidates: WarTargetCandidate[],
  aim: "liberation" | "unification" | "conquest",
  entitlement: SyntheticEntitlement | null,
  cp: number,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
  options?: {italianBeneficiary?: string},
): {move: string; args: unknown[]} | null => {
  const pool = candidates.filter((candidate) => candidate.aim === aim);
  if (pool.length === 0) return null;
  const rival = homeStrategicRival(G, power);
  const preferred = power === "GE"
    ? pool.slice().sort((a, b) =>
      rankGeTarget(G, rival, a) - rankGeTarget(G, rival, b)
      || a.objective.localeCompare(b.objective))[0]
    : pool[0];
  if (preferred === undefined) return null;
  const distances = landDistances(G, power);
  const group = pool
    .filter((candidate) => candidate.target === preferred.target
      || (typeof candidate.target !== "string" && typeof preferred.target !== "string"
        && candidate.target.minor === preferred.target.minor))
    .slice()
    .sort((a, b) => (distances.get(a.objective) ?? Infinity) - (distances.get(b.objective) ?? Infinity)
      || a.objective.localeCompare(b.objective));
  const count = maxObjectivesFor(G, power, preferred.defender, ctx, profile);
  const policy = entitlement === null ? null : warDeclarationPolicy(entitlement.card);
  const aimRules = {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
    ...(options?.italianBeneficiary !== undefined ? {italianBeneficiary: options.italianBeneficiary} : {}),
  };
  const objectives: SpaceId[] = [group[0].objective];
  for (const candidate of group.slice(1)) {
    if (objectives.length >= count) break;
    const trial = [...objectives, candidate.objective];
    if (validateWarAim(G, power, preferred.defender, preferred.aim, trial, aimRules).ok) objectives.push(candidate.objective);
  }
  const args: unknown[] = [preferred.target, preferred.aim, objectives, cp];
  if (options?.italianBeneficiary !== undefined) args.push({italianBeneficiary: options.italianBeneficiary});
  return {move: "declareWar", args};
};

// ------------------------------------------------------------ specific cards

export const geBismarckCandidates = (G: ImperialElegyState, profile: HomeBotProfile): WarTargetCandidate[] => {
  if (!homeGeMayDeclare(G)) return [];
  return candidatesForAim(G, "GE", syntheticEntitlement(GE_BISMARCK, 3, "unification"), "unification", profile);
};

export const geBismarckCanDeclare = (G: ImperialElegyState, profile: HomeBotProfile): boolean =>
  geBismarckCandidates(G, profile).length > 0;

const geGgsCandidates = (G: ImperialElegyState, profile: HomeBotProfile): WarTargetCandidate[] => {
  if (!homeGeMayDeclare(G)) return [];
  return candidatesForAim(G, "GE", null, "unification", profile);
};

const geShouldUseGgs = (G: ImperialElegyState): boolean => {
  if (G.powers.GE.unified === true || G.removed.includes(GE_BISMARCK)) return true;
  return G.powers.GE.hand.filter((id) => cardById(id).kind !== "home").length === 0;
};

export const auxArmesCandidates = (G: ImperialElegyState, profile: HomeBotProfile): WarTargetCandidate[] => {
  if (G.war !== null || G.wtt >= 3) return [];
  return candidatesForAim(G, "FR", syntheticEntitlement(FR_AUX), "conquest", profile);
};

export const auxArmesCanDeclare = (G: ImperialElegyState, profile: HomeBotProfile): boolean => {
  if (auxArmesCandidates(G, profile).length === 0) return false;
  const penalty = conquestDeclarationPenalty(G);
  return Math.max(0, G.powers.FR.stability + penalty.stabilityDelta) >= 3;
};

const ruWarsCandidates = (G: ImperialElegyState, profile: HomeBotProfile): WarTargetCandidate[] => {
  if (G.war !== null || G.wtt >= 3) return [];
  return candidatesForEntitlement(G, "RU", syntheticEntitlement(RU_WARS), profile);
};

export const ruWarsCanDeclare = (G: ImperialElegyState, profile: HomeBotProfile): boolean =>
  ruWarsCandidates(G, profile).length > 0;

const spaceNationalities = (space: SpaceId): readonly string[] => {
  const printed = SPACES[space]?.nationalities;
  if (printed && printed.length > 0) return printed;
  return DEFAULT_SPACE_NATIONALITIES[space] ?? [];
};

const auControlledSpaces = (G: ImperialElegyState): SpaceId[] =>
  (Object.keys(G.spaces) as SpaceId[]).filter((id) => G.spaces[id]?.control === "AU" || G.spaces[id]?.occupiedBy === "AU");

const auNeighbourSpaces = (G: ImperialElegyState): Set<SpaceId> => {
  const out = new Set<SpaceId>();
  for (const id of auControlledSpaces(G)) {
    for (const next of neighboursOf(id)) {
      if (!isNavalBox(next) && G.spaces[next]) out.add(next);
    }
  }
  return out;
};

const auPresentNationalities = (G: ImperialElegyState): Set<string> => {
  const out = new Set<string>();
  for (const id of auControlledSpaces(G)) {
    for (const nationality of spaceNationalities(id)) out.add(nationality);
  }
  return out;
};

export const auUnificationCandidates = (G: ImperialElegyState, profile: HomeBotProfile): WarTargetCandidate[] => {
  if (G.war !== null || G.wtt >= 3) return [];
  const neighbours = auNeighbourSpaces(G);
  const present = auPresentNationalities(G);
  const all: WarTargetCandidate[] = [];
  for (const entry of declarationDefenders(G, "AU", null)) {
    for (const objective of declarationObjectives(G, "AU", null, entry, "unification")) {
      if (!neighbours.has(objective)) continue;
      all.push({target: entry.target, defender: entry.defender, aim: "unification", objective});
    }
  }
  const filtered = all.filter((candidate) => homeMayDeclare(G, "AU", candidate.defender, profile));
  const distances = landDistances(G, "AU");
  const minority = (space: SpaceId): number =>
    spaceNationalities(space).some((nationality) => !present.has(nationality)) ? 0 : 1;
  // B2's AU row: "Use the BDIT to choose war aim(s)."  The printed AU column is
  // 1-2 Germany, 3-4 Italy, 5-6 Balkans; the die is state-keyed so one impulse
  // keeps one region, and a region no objective falls in leaves the sort alone.
  const bditRegionForRule34 = (): "germany" | "italy" | "balkans" => {
    const die = homeStableDie(`${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|AU-bdit`);
    return die <= 2 ? "germany" : die <= 4 ? "italy" : "balkans";
  };
  const region = profile === "rule34" ? bditRegionForRule34() : null;
  const inRegion = (space: SpaceId): number =>
    region !== null && spaceInAuBditRegion(space, region) ? 0 : 1;
  return filtered.slice().sort((a, b) =>
    inRegion(a.objective) - inRegion(b.objective)
    || (distances.get(a.objective) ?? Infinity) - (distances.get(b.objective) ?? Infinity)
    || minority(a.objective) - minority(b.objective)
    || a.objective.localeCompare(b.objective));
};

export const auUnificationMove = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
  cp = 3,
): {move: string; args: unknown[]} | null =>
  declarationMove(G, "AU", auUnificationCandidates(G, profile), "unification", null, cp, ctx, profile);

const italianUnificationCandidates = (
  G: ImperialElegyState,
  profile: HomeBotProfile,
  beneficiary: string,
): WarTargetCandidate[] => {
  if (G.flags.italyPetition !== true || G.war !== null || G.wtt >= 3) return [];
  if (!hasMarkerWithMinor(G, "FR", beneficiary)) return [];
  return candidatesForAim(G, "FR", null, "unification", profile, beneficiary);
};

const italianUnificationMove = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
  cp = 3,
): {move: string; args: unknown[]} | null => {
  for (const beneficiary of ITALIAN_UNIFICATION_STATES) {
    const candidates = italianUnificationCandidates(G, profile, beneficiary);
    if (candidates.length === 0) continue;
    const move = declarationMove(G, "FR", candidates, "unification", null, cp, ctx, profile, {italianBeneficiary: beneficiary});
    if (move !== null) return move;
  }
  return null;
};

const canPlayIt = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): boolean =>
  G.powers[power].hand.includes(cardId) || botReserveHomePlayable(G, power, cardId);

/** True when `playCard` can accept a home card from the pool for a bot this turn. */
export const botReserveHomePlayable = (G: ImperialElegyState, power: Power, cardId: CardId): boolean => {
  const p = G.powers[power];
  if (!p || !isBotSeat(G, power)) return false;
  if (cardById(cardId).kind !== "home" || !p.homeCards.includes(cardId)) return false;
  if (p.flags.homeCardPlayedTurn === G.turn) return false;
  const activeHome = p.selectedHomeCard !== null
    ? p.selectedHomeCard
    : p.hand.find((id) => cardById(id).kind === "home") ?? null;
  return activeHome !== null && activeHome !== cardId && p.hand.includes(activeHome);
};

/** German General Staff / Habsburg / Aux Italian declaration funded by the home card's CP played this impulse. */
export const specialHomeDeclarationMove = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
): {move: string; args: unknown[]} | null => {
  if (G.phase !== "action" || G.pending !== null) return null;
  const p = G.powers[power];
  if (p.flags.homeCardPlayedTurn !== G.turn) return null;
  const played = p.flags.homeCardPlayedId as CardId | undefined;
  if (G.cpRemaining !== 3 || G.impulseCardCp !== 3) return null;
  if (power === "GE" && played === GE_GGS && G.powers.GE.unified !== true) {
    return declarationMove(G, "GE", geGgsCandidates(G, profile), "unification", null, 3, ctx, profile);
  }
  if (power === "AU" && played === AU_HABSBURG) {
    return auUnificationMove(G, ctx, profile, 3);
  }
  if (power === "FR" && played === FR_AUX) {
    return italianUnificationMove(G, ctx, profile, 3);
  }
  return null;
};

// --------------------------------------------------------------- pre-play

const chosenHomeCard = (G: ImperialElegyState, power: Power): CardId | null => {
  const p = G.powers[power];
  if (p.selectedHomeCard !== null && p.hand.includes(p.selectedHomeCard)) return p.selectedHomeCard;
  return p.hand.find((id) => cardById(id).kind === "home") ?? null;
};

const cpCan = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  cpPlayability(G, power, cardId).ok;

const eventCan = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  eventPlayability(G, power, cardId).ok;

const playHomeEventOrCp = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): {move: string; args?: unknown[]} | null => {
  if (!canPlayIt(G, power, cardId)) return null;
  if (eventCan(G, power, cardId)) return {move: "playCard", args: [cardId, "event"]};
  if (cpCan(G, power, cardId)) return {move: "playCard", args: [cardId, "cp"]};
  return null;
};

/**
 * Home-card decisions that happen before the normal Priority 1 event: GE's
 * Bismarck/GGS fallback, GGS's war use, FR's Italian war / City of Light
 * fallback, AU's Habsburg war roll/Kaiserreich swap, and RU's God Save fallback.
 */
export const homeCardPreplayMove = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx,
  profile: HomeBotProfile,
): {move: string; args?: unknown[]} | null => {
  if (G.phase !== "action" || G.pending !== null || impulseAlreadyUsed(G, power)) return null;
  if (G.activePower !== power) return null;
  const home = chosenHomeCard(G, power);
  if (home === null) return null;

  if (power === "GE") {
    if (home === GE_BISMARCK && !geBismarckCanDeclare(G, profile)) {
      if (geShouldUseGgs(G) && canPlayIt(G, "GE", GE_GGS)) {
        if (G.powers.GE.unified !== true && geGgsCandidates(G, profile).length > 0 && cpCan(G, "GE", GE_GGS)) {
          return {move: "playCard", args: [GE_GGS, "cp"]};
        }
        const ggsEvent = playHomeEventOrCp(G, "GE", GE_GGS);
        if (ggsEvent !== null) return ggsEvent;
      }
      // Play the next GE card instead; Bismarck stays on top of the pile.
      for (const id of G.powers.GE.hand) {
        if (cardById(id).kind === "home") continue;
        if (cpCan(G, "GE", id)) return {move: "playCard", args: [id, "cp"]};
        if (eventCan(G, "GE", id)) return {move: "playCard", args: [id, "event"]};
      }
      return null;
    }
    if (home === GE_GGS && G.powers.GE.unified !== true
      && geGgsCandidates(G, profile).length > 0 && cpCan(G, "GE", GE_GGS)) {
      return {move: "playCard", args: [GE_GGS, "cp"]};
    }
  }

  if (power === "FR" && home === FR_AUX) {
    if (auxArmesCanDeclare(G, profile)) return null;
    const italianAvailable = G.flags.italyPetition === true
      && ITALIAN_UNIFICATION_STATES.some((beneficiary) =>
        italianUnificationCandidates(G, profile, beneficiary).length > 0);
    if (italianAvailable && cpCan(G, "FR", FR_AUX)) {
      return {move: "playCard", args: [FR_AUX, "cp"]};
    }
    const city = playHomeEventOrCp(G, "FR", FR_CITY);
    if (city !== null) return city;
    return null;
  }

  if (power === "RU" && home === RU_WARS && !ruWarsCanDeclare(G, profile)) {
    return playHomeEventOrCp(G, "RU", RU_GOD_SAVE);
  }

  if (power === "AU" && home === AU_HABSBURG) {
    const targets = habsburgTargets(G);
    if (targets.length === 0 && profile === "victoria") {
      return playHomeEventOrCp(G, "AU", AU_KAISERREICH);
    }
    const die = ctxDie(ctx);
    if (die <= 2 && auUnificationCandidates(G, profile).length > 0 && cpCan(G, "AU", AU_HABSBURG)) {
      return {move: "playCard", args: [AU_HABSBURG, "cp"]};
    }
  }

  return null;
};

// ----------------------------------------------------------- pending choices

const optionIds = (G: ImperialElegyState): string[] => G.pending?.options.map((option) => option.id) ?? [];

const resolveWith = (id: string | undefined): {move: string; args: string[]} | null =>
  id === undefined ? null : {move: "resolvePending", args: [id]};

const habsburgTargets = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((space) => space.region === "europe"
      && space.minorHome !== undefined
      && G.spaces[space.id].control === space.minorHome
      && !isPower(G.spaces[space.id].control)
      && (!isPower(G.spaces[space.id].ally) || G.spaces[space.id].ally === "AU"
        || GERMAN_MINORS.includes(space.id)))
    .map((space) => space.id);

const spaceInAuBditRegion = (space: SpaceId, region: "germany" | "italy" | "balkans"): boolean => {
  const def = SPACES[space];
  if (!def) return false;
  if (region === "germany") return def.flashpoints?.includes("germany") === true || def.home === "GE";
  if (region === "italy") return def.flashpoints?.includes("italy") === true;
  return def.flashpoints?.includes("balkans") === true;
};

const chooseHabsburgTarget = (
  G: ImperialElegyState,
  options: readonly string[],
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
): string | null => {
  const candidates = options.filter((id) => SPACES[id as SpaceId] !== undefined) as SpaceId[];
  if (candidates.length === 0) return null;
  if (profile === "victoria") {
    const german = GERMAN_MINORS.find((id) => candidates.includes(id));
    if (german !== undefined) return german;
  }
  const turnForBdit = profile === "victoria" && G.turn < 2;
  for (let guard = 0; guard < 12; guard += 1) {
    const die = ctxDie(ctx);
    const region = die <= 2 ? "germany" : die <= 4 ? "italy" : "balkans";
    if (turnForBdit && region === "balkans") continue;
    const inRegion = candidates.filter((id) => spaceInAuBditRegion(id, region)).sort();
    if (inRegion.length > 0) return inRegion[0];
  }
  return candidates.slice().sort()[0] ?? null;
};

export const cityOfLightDrmChoice = (G: ImperialElegyState, options: readonly string[]): string => {
  const points = G.powers.FR.cityOfLight ?? 0;
  const remainingTurns = Math.max(0, 8 - G.turn);
  const reachable = points + remainingTurns >= 4;
  let desired = 0;
  if (reachable && points < 4) {
    const guaranteeNeed = Math.max(0, 6 - G.turn);
    desired = Math.min(3, guaranteeNeed);
  }
  const spendable = Math.max(0, Math.min(3, G.cpRemaining));
  const target = Math.min(desired, spendable);
  for (let amount = target; amount >= 0; amount -= 1) {
    const id = `x${amount}`;
    if (options.includes(id)) return id;
  }
  return options[0] ?? "x0";
};

const choiceId = (ids: readonly string[], preferred: string, fallback?: string): string | undefined =>
  ids.includes(preferred) ? preferred : (fallback !== undefined && ids.includes(fallback) ? fallback : ids[0]);

/**
 * Pending answers for home-card events; profile-specific rules are limited to
 * v2's Balance of Power acceptance and AU target order.
 */
export const homeCardPendingMove = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
): {move: string; args?: unknown[]} | null => {
  const pending = G.pending;
  if (!pending || pending.power !== power || pending.options.length === 0) return null;
  const ids = optionIds(G);
  const special = String(pending.context?.special ?? "");
  const stage = String(pending.context?.stage ?? "");

  if (pending.kind === "balanceOfPower") {
    if (profile !== "victoria") return null;
    const defender = pending.context?.defender;
    if (defender === power) {
      return resolveWith(choiceId(ids, "accept", "join"));
    }
    return null;
  }

  if (special === "germanGeneralStaff") {
    if (stage === "mode") {
      const retrievable = G.discard.filter((id) => ["response", "combat"].includes(cardById(id).type));
      const availableEcs = counterRemaining(G, power, "eliteCorps") ?? 0;
      const chooseEc = availableEcs >= 2 || retrievable.length === 0;
      return resolveWith(chooseEc ? choiceId(ids, "ec") : choiceId(ids, "card"));
    }
    if (stage === "card") {
      const sorted = ids.slice().sort((a, b) =>
        cardById(b as CardId).cp - cardById(a as CardId).cp || a.localeCompare(b));
      return resolveWith(sorted[0]);
    }
  }

  if (special === "sunNeverSets" && stage === "fleet") {
    const stable = G.powers.UK.indiaStable === true;
    return resolveWith(stable ? ids[0] : ids[1] ?? ids[0]);
  }

  if (special === "auxArmes") {
    if (stage === "mode") {
      if (auxArmesCanDeclare(G, profile)) return resolveWith(choiceId(ids, "war"));
      return resolveWith(choiceId(ids, "retrieve", "war"));
    }
    if (stage === "retrieve") {
      const sorted = ids.slice().sort((a, b) => {
        const cardA = a.startsWith("take:") ? a.slice(5) as CardId : null;
        const cardB = b.startsWith("take:") ? b.slice(5) as CardId : null;
        const cpA = cardA ? cardById(cardA).cp : 0;
        const cpB = cardB ? cardById(cardB).cp : 0;
        return cpB - cpA || a.localeCompare(b);
      });
      return resolveWith(sorted[0]);
    }
  }

  if (special === "cityOfLightHome" && stage === "drm") {
    return resolveWith(cityOfLightDrmChoice(G, ids));
  }

  if (pending.kind === "eventTargetSpace" && special === "habsburgDynasty") {
    return resolveWith(chooseHabsburgTarget(G, ids, ctx, profile) ?? undefined);
  }

  if (special === "habsburgDynasty" && stage === "germanAlly") {
    return resolveWith(choiceId(ids, "remove"));
  }

  return null;
};

// --------------------------------------------------------- Sun Never Sets / grants

const ukEfCount = (G: ImperialElegyState): number =>
  Object.values(G.units).filter((unit) =>
    unit.owner === "UK" && (unit.kind === "expeditionary" || unit.kind === "eliteColonialEf")).length;

const probeCtxFor = (power: Power): Ctx =>
  ({
    playerID: String(POWERS.indexOf(power)),
    random: {Die: () => 3, Number: () => 0.5, Shuffle: (items: unknown[]) => items},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    phase: "action",
  }) as unknown as Ctx;

const probeStateFor = (G: ImperialElegyState, power: Power): ImperialElegyState => {
  const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  probe.activePower = power;
  probe.phase = "action";
  probe.pending = null;
  return probe;
};

const canBuildEfHere = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const probe = probeStateFor(G, power);
  return buildEfMove(probe, probeCtxFor(power), space) !== "INVALID_MOVE";
};

const buildEfThenPacifiable = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const probe = probeStateFor(G, power);
  if (buildEfMove(probe, probeCtxFor(power), space) === "INVALID_MOVE") return false;
  return pacificationProblem(probe, power, space) === null;
};

const moveEfThenPacifiable = (G: ImperialElegyState, power: Power, space: SpaceId, existing: string): boolean => {
  const probe = probeStateFor(G, power);
  if (buildEfMove(probe, probeCtxFor(power), space, existing) === "INVALID_MOVE") return false;
  return pacificationProblem(probe, power, space) === null;
};

const sortPacification = (G: ImperialElegyState, ids: SpaceId[]): SpaceId[] =>
  ids.slice().sort((a, b) => (G.spaces[b]?.pacification ?? 0) - (G.spaces[a]?.pacification ?? 0) || a.localeCompare(b));

const pacifiableNow = (G: ImperialElegyState, power: Power): SpaceId[] =>
  (Object.keys(G.spaces) as SpaceId[]).filter((id) => pacificationProblem(G, power, id) === null);

const operationGrantMove = (
  G: ImperialElegyState,
  power: Power,
  profile: HomeBotProfile,
): {move: string; args?: unknown[]} | null => {
  const grant = freeGrantCp(G, power, "freeOperationCp");
  if (grant <= 0) return null;
  const cost = pacificationCostFor(G, power).cost;
  const nowPacifiable = sortPacification(G, pacifiableNow(G, power));
  const potential = new Set<SpaceId>(nowPacifiable);
  const buildPacify: SpaceId[] = [];
  for (const id of Object.keys(G.spaces) as SpaceId[]) {
    if (isNavalBox(id)) continue;
    if (buildEfThenPacifiable(G, power, id)) {
      potential.add(id);
      buildPacify.push(id);
    }
  }
  const sortedBuildPacify = sortPacification(G, buildPacify);
  const efCount = ukEfCount(G);
  // v2 p. 8 I: build an EF when fewer than two exist, or exactly one space is pacifiable.
  if ((efCount < 2 || potential.size === 1) && grant >= 2 && hasCounterFor(G, power, "expeditionary")) {
    for (const space of sortedBuildPacify) {
      if (buildEfThenPacifiable(G, power, space)) return {move: "buildEf", args: [space]};
    }
  }
  // II: pacify.
  if (nowPacifiable.length > 0 && grant >= cost) {
    const target = nowPacifiable[0];
    const value = G.spaces[target]?.pacification ?? 0;
    return {move: "pacify", args: value >= 1 ? [target, true] : [target]};
  }
  // III: move an existing EF to a space it can then pacify.
  if (grant >= 1) {
    const destinations = sortPacification(
      G,
      (Object.keys(SPACES) as SpaceId[]).filter((id) => !isNavalBox(id) && G.spaces[id] !== undefined),
    );
    const efs = Object.values(G.units).filter((unit) =>
      unit.owner === power && unit.kind === "expeditionary" && unit.steps > 0);
    for (const ef of efs) {
      for (const space of destinations) {
        if (space === ef.space) continue;
        if (moveEfThenPacifiable(G, power, space, ef.id)) {
          return {move: "buildEf", args: [space, ef.id]};
        }
      }
    }
  }
  void profile;
  return null;
};

const indianGrantMove = (G: ImperialElegyState, power: Power): {move: string; args?: unknown[]} | null => {
  const grant = freeGrantCp(G, power, "freeIndianCp");
  if (grant <= 0) return null;
  const spaces: SpaceId[] = ["india", "bengal"];
  const canBuildEf = grant >= 2
    && hasCounterFor(G, power, "expeditionary")
    && spaces.some((space) => canBuildEfHere(G, power, space));
  if (canBuildEf && (ukEfCount(G) < 2 || spaces.every((space) => {
    const probe = probeStateFor(G, power);
    return recruitMove(probe, probeCtxFor(power), space, "army", 1, {indian: true}) === "INVALID_MOVE";
  }))) {
    for (const space of spaces) {
      if (canBuildEfHere(G, power, space)) return {move: "buildEf", args: [space]};
    }
  }
  for (const space of spaces) {
    const probe = probeStateFor(G, power);
    if (recruitMove(probe, probeCtxFor(power), space, "army", 1, {indian: true}) !== "INVALID_MOVE") {
      return {move: "recruit", args: [space, "army", 1, {indian: true}]};
    }
  }
  if (canBuildEf) {
    for (const space of spaces) {
      if (canBuildEfHere(G, power, space)) return {move: "buildEf", args: [space]};
    }
  }
  return null;
};

const freeBuildGrantMove = (G: ImperialElegyState, power: Power): {move: string; args?: unknown[]} | null => {
  const grant = freeGrantCp(G, power, "freeBuildCp");
  if (grant <= 0) return null;
  const homeSpaces = (Object.keys(SPACES) as SpaceId[]).filter((id) => SPACES[id]?.home === power);
  const otherSpaces = (Object.keys(SPACES) as SpaceId[]).filter((id) => !homeSpaces.includes(id));
  // Army steps first (standing armies, then reserve armies).
  for (const id of [...homeSpaces, ...otherSpaces]) {
    if (isNavalBox(id)) continue;
    const probe = probeStateFor(G, power);
    if (recruitMove(probe, probeCtxFor(power), id, "army", 1, {}) !== "INVALID_MOVE") {
      return {move: "recruit", args: [id, "army", 1, {}]};
    }
  }
  {
    const probe = probeStateFor(G, power);
    if (recruitMove(probe, probeCtxFor(power), null, "reserveArmy", 1, {}) !== "INVALID_MOVE") {
      return {move: "recruit", args: [null, "reserveArmy", 1, {}]};
    }
  }
  // Then an EC.
  if (grant >= 2 && hasCounterFor(G, power, "eliteCorps")) {
    for (const id of Object.keys(SPACES) as SpaceId[]) {
      if (!landUnitsIn(G, id).some((unit) => unit.owner === power && isArmyKind(unit.kind))) continue;
      const probe = probeStateFor(G, power);
      if (recruitMove(probe, probeCtxFor(power), id, "eliteCorps", 2, {}) !== "INVALID_MOVE") {
        return {move: "recruit", args: [id, "eliteCorps", 2, {}]};
      }
    }
  }
  // Then forts.
  for (const id of Object.keys(SPACES) as SpaceId[]) {
    if (isNavalBox(id) || SPACES[id]?.submap !== "main") continue;
    for (const level of grant >= 2 ? [2, 1] as const : [1] as const) {
      const probe = probeStateFor(G, power);
      if (buildFortMove(probe, probeCtxFor(power), id, level) !== "INVALID_MOVE") {
        return {move: "buildFort", args: [id, level]};
      }
    }
  }
  return null;
};

/** Spend Sun Never Sets / God Save the Tsar free CP before the normal action phase. */
export const homeGrantMove = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx | undefined,
  profile: HomeBotProfile,
): {move: string; args?: unknown[]} | null => {
  if (G.phase !== "action" || G.pending !== null || G.activePower !== power) return null;
  void ctx;
  if (power === "UK" && freeGrantCp(G, "UK", "freeOperationCp") > 0) {
    const move = operationGrantMove(G, power, profile);
    if (move !== null) return move;
  }
  if (power === "UK" && freeGrantCp(G, "UK", "freeIndianCp") > 0) {
    const move = indianGrantMove(G, power);
    if (move !== null) return move;
  }
  if (power === "RU" && freeGrantCp(G, "RU", "freeBuildCp") > 0) {
    const move = freeBuildGrantMove(G, power);
    if (move !== null) return move;
  }
  return null;
};

// ---------------------------------------------------------------- Balance of Power

const warKey = (G: ImperialElegyState, war: WarState | null): string => {
  if (!war) return `${G.seed ?? ""}|${G.turn}|war|none`;
  return [
    G.seed ?? "",
    G.turn,
    war.startedTurn ?? "",
    war.attacker,
    typeof war.defender === "string" ? war.defender : JSON.stringify(war.defender),
    war.declarationCard ?? "",
    (war.attackerAllies ?? []).join(","),
    (war.defenderAllies ?? []).join(","),
    (war.objectives ?? []).join(","),
  ].join("|");
};

/** Stable die for the UK's "every time a war is declared" Balance of Power roll. */
export const ukBalanceOfPowerDie = (G: ImperialElegyState): number =>
  homeStableDie(`${warKey(G, G.war)}|uk-bop`);

/** Same legal gates as `moves.ts#playBalanceOfPower`, plus the bot's reserve-home-card allowance. */
export const ukBalanceOfPowerOwed = (G: ImperialElegyState, power: Power = "UK"): boolean => {
  if (power !== "UK") return false;
  if (G.pending !== null) return false;
  if (G.phase !== "wartime" || !G.war) return false;
  if (!isBotSeat(G, "UK")) return false;
  const war = G.war;
  if (war.status !== "warAim" && war.status !== "alliance") return false;
  if (war.defenderSetupDone === true) return false;
  if (ukBalanceOfPowerDie(G) > 2) return false;
  const uk = G.powers.UK;
  if (uk.eliminated === true) return false;
  if (war.attacker === "UK") return false;
  if (belligerentsOf(war).includes("UK")) return false;
  if (war.declarationCard === GE_BISMARCK) return false;
  if (!isPower(war.defender)) return false;
  if (joinBreaksTruce(G, war, "UK", "defender")) return false;
  const ukSide = sideOfAllianceBox(uk.alliance);
  if (ukSide !== null && ukSide === sideOfAllianceBox(G.powers[war.attacker].alliance)) return false;
  if (uk.hand.includes(UK_BALANCE)) return true;
  // The UK's selected Sun Never Sets is still unplayed in hand: Balance of Power can use its slot.
  return uk.homeCards.includes(UK_BALANCE)
    && uk.selectedHomeCard !== null
    && uk.selectedHomeCard !== UK_BALANCE
    && uk.hand.includes(uk.selectedHomeCard)
    && uk.flags.homeCardPlayedTurn !== G.turn;
};

export const ukBalanceOfPowerMove = (
  G: ImperialElegyState,
  power: Power,
): {move: string; args?: unknown[]} | null => (ukBalanceOfPowerOwed(G, power) ? {move: "playBalanceOfPower"} : null);
