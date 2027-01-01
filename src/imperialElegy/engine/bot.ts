/**
 * Imperial Elegy — Rule 34 Bot (printed Bot Player Aid B1/B2): deterministic, so
 * a state and a power give the move the printed priority tables prescribe.
 * `enumerateBot` is boardgame.io's ai.enumerate hook; the other exports drive a
 * bot seat without MCTS.
 */

import {Ctx, PlayerID} from "boardgame.io";
import {randomOf} from "../../pluginApi";
import {
  CardId,
  ImperialElegyState,
  PendingDecision,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
} from "../types";
import {canJoinAlliance, sideOfAllianceBox} from "./alliance";
import {cardById, isCardId} from "./deck";
import {dealsOf, negotiationDoneFor} from "./negotiation";
import {powerOfSeat, seatOf} from "./pending";
import {cpPlayability, eventPlayability, type PlayBlockReason} from "./playability";
import {SPACES, isKey, isNavalBox, neighboursOf, portBoxes} from "../constant/spaces";
import {
  controlledBy,
  cpBudgetFor,
  gwAllyImpulseFor,
  efDestinationAllowed,
  hasLoc,
  allied,
  capitalOf,
  isArmyKind,
  isPower,
  isHomeSpace,
  hostileOwner,
  atWar,
  landStackingLimit,
  landUnitsIn,
  limitedWarSide,
  maneuverDestinationProblem,
  movementEndProblem,
  fleetPlacementProblem,
  navalUnitsIn,
  PORT_NAVAL_LIMIT,
  spaceHostileTo,
  ownsKey,
  commandsAlliedMinor,
  minorController,
  unitsOfPower,
  markerHolderPower,
  pacifiedSpaces,
  africanMarkedSpaces,
  polishNationalitySpaces,
  qingInterventionSpaces,
  highSeasFleetGainers,
  woiZeroSpaces,
} from "./rules";
import {eligibleNationalistUprisingSpaces} from "./nationality";
import {diplomacyHolders, diplomacyPlacementProblem, influencePlacementProblem, minorAllianceProblem, removeMarkerProblem} from "./foreignAffairs";
import {amphibiousAssaultCheck, buildEf as buildEfMove, constructFleet as constructFleetMove, declareWar as declareWarMove, impulseAlreadyUsed, industrialize as industrializeMove, navalTransportCheck, recruit as recruitMove, responseCardEligibility} from "../moves";
import {botProfileOf, isBotPower} from "../configuration";
import {ottomanArmyTypeFor, pacificationCost, passRestriction, recruitmentLimits} from "./characteristics";
import {battleDrmTotals, canBeginLandBattle, interceptionModifiers, landAttackDrm, unitFp} from "./combat";
import {planNavalMove} from "./navalMovement";
import {canRecruitIn} from "./characteristics";
import {draftManpowerTrack, gwDraftProblem, gwDraftSpaces, gwLandMoveProblem, GwManeuverRequest, performGwManeuver} from "./greatWarFlow";
import {currentGwImpulse, gwActionAllowance, gwCardProblem, gwFinishImpulseProblem} from "./gwImpulse";
import {declarationSecondTargets, declarationTargetCandidates, type WarTargetCandidate} from "./declarationTargets";
import {warDeclarationEntitlement, warDeclarationPolicy, type WarDeclarationEntitlement} from "./rules";
import {gwStabilityKey} from "./greatWar";
import {reserveRemaining} from "./economy";
import {commandsLandUnit, planWartimeLandMove} from "./wartimeMovement";
import {ctxWithBotRandom} from "./botRandom";
import {hasCounterFor} from "./counters";
import {allyCallEligibility, canPassWarImpulse, hasTruce, holdsWarImpulse, spaceHeldBySide, truceRivals, validateWarAim, warBudgetCardIds, warCapitalFallen, warTargetKey, type WarTarget} from "./limitedWar";
import {pacificationProblem} from "./pacification";
import {
  homeCardPendingMove,
  homeCardPreplayMove,
  homeGrantMove,
  specialHomeDeclarationMove,
  ukBalanceOfPowerMove,
} from "./botHomeCards";
// A static import, not `require`: `botDecision` runs in the Vite-bundled board as
// well as the server, and `require` is undefined there.  Neither module calls the
// other at evaluation time, so the cycle is safe.
import {victoriaDecision} from "./botVictoria";

// BDIT — Bot Diplomatic Interest Table (B2): die range → region/focus.

/** Regions on the printed B2 BDIT table. */
export type BditRegion =
  | "germany"
  | "italy"
  | "lowCountries"
  | "balkans"
  | "africa"
  | "greatGame"
  | "japanPacific";

export type BditLayer = "main" | "submap";

/**
 * Printed B2 Bot Diplomatic Interest Table (BDIT): for each power column, the
 * die face 1-6 maps to a region on the main map and independently on the submaps.
 * The chart uses two dice-like columns: for a main-map look-up read the Main Map
 * block, for a submap look-up read the Submaps block. AU has no submap entries.
 */
const BDIT: Record<Power, Record<BditLayer, readonly (BditRegion | null)[]>> = {
  GE: {
    main: ["germany", "germany", "germany", "germany", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
  },
  UK: {
    main: ["lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "africa", "greatGame", "greatGame", "japanPacific"],
  },
  FR: {
    main: ["italy", "italy", "italy", "lowCountries", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
  },
  AU: {
    main: ["germany", "germany", "italy", "italy", "balkans", "balkans"],
    submap: [null, null, null, null, null, null],
  },
  RU: {
    main: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
    submap: ["greatGame", "greatGame", "greatGame", "greatGame", "greatGame", "greatGame"],
  },
  OT: {
    main: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
    submap: ["africa", "africa", "africa", "greatGame", "greatGame", "greatGame"],
  },
};

/** Look up one power's BDIT region for a die face (1-6) on the chosen map. */
export const bditRegion = (power: Power, die: number, layer: BditLayer): BditRegion | null => {
  const clamped = Math.max(1, Math.min(6, Math.trunc(die)));
  return BDIT[power]?.[layer]?.[clamped - 1] ?? null;
};

// BMPIT — Bot Major Power Influence Table (B1): first die = column
// (1=GE,2=UK,3=FR,4=AU,5=RU,6=OT), second = row (1-2 TA, 3-4 neutral, 5-6 TE).

type MpitTrack = "ta" | "neutral" | "te";
const BMPIT_ROW: Record<number, MpitTrack> = {1: "ta", 2: "ta", 3: "neutral", 4: "neutral", 5: "te", 6: "te"};

/** Given two rolled dice, return the target power and MPIT track. */
export const bmpitTarget = (die1: number, die2: number): {power: Power; track: MpitTrack} => {
  const colIndex = Math.max(0, Math.min(5, die1 - 1));
  const power = POWERS[colIndex];
  const track = BMPIT_ROW[die2] ?? "neutral";
  return {power, track};
};

/**
 * 34.3's neutral exception: "Neutral bots may split their CP".  The BMPIT is
 * still the table the row comes from — both dice are rolled (B1 "roll two
 * dice"), exactly as for an allied bot.  The one printed difference is that a
 * neutral bot splits the spending between itself and the rolled power, so a
 * column that lands on the bot's own track is redirected to the next printed
 * column (the ally's half must name another player).
 */
export const neutralBmpitTarget = (
  G: ImperialElegyState,
  power: Power,
): {power: Power; track: MpitTrack} => {
  const [col, row] = alliedBmpitDice(G, power);
  let target = bmpitTarget(col, row).power;
  if (target === power) {
    target = POWERS[(POWERS.indexOf(power) + 1) % POWERS.length];
  }
  return {power: target, track: BMPIT_ROW[row] ?? "neutral"};
};

/**
 * B1's BMPIT prohibitions: "Allied bots will not (1) influence another power to
 * leave their alliance or (2) influence an enemy bot to stay in their alliance."
 * A neutral bot has no box to keep, so the rule only binds an allied one.
 */
export const prohibitedBmpit = (
  G: ImperialElegyState,
  power: Power,
  target: Power,
  track: MpitTrack,
): boolean => {
  const mine = sideOfAllianceBox(G.powers[power].alliance);
  if (mine === null) return false;
  if (target === power) return false;
  const theirs = sideOfAllianceBox(G.powers[target].alliance);
  if (allied(G, power, target) && track !== mine) return true;
  if (theirs === (mine === "te" ? "ta" : "te") && track === (mine === "te" ? "ta" : "te")) return true;
  if (theirs === null && track !== mine && track !== "neutral") return true;
  return false;
};

/**
 * The allied BMPIT row after B1's prohibitions: the printed BMPIT dice are what
 * 34.3 rolls, so a prohibited answer is re-rolled ("kicked" to the next face)
 * deterministically, in the same impulse (the seed includes the attempt index so
 * two attempts never collapse onto the same face).
 */
export const alliedBmpitTargetLegal = (G: ImperialElegyState, power: Power): {power: Power; track: MpitTrack} => {
  const base = `${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|${power}`;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const [col, row] = [
      stableDie(`${base}|col|${attempt}`),
      stableDie(`${base}|row|${attempt}`),
    ];
    const target = bmpitTarget(col, row);
    if (!prohibitedBmpit(G, power, target.power, target.track)) return target;
  }
  return alliedBmpitTarget(G, power);
};

/** Stable (non-RNG) die: the same board and turn always give the same face. */
const stableDie = (text: string, sides = 6): number => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % sides) + 1;
};

/**
 * 34.3 BMPIT: "Bots will always spend all their CP to influence a single power."
 * A bot's CP belong to one impulse (12.0), so the row is rolled once per impulse
 * and held: the second and third CP of the same impulse land on the same power
 * instead of being re-rolled after each placement (every `placeMpit` grows the
 * log, which used to reseed `botRandom`).  Derived from the state rather than
 * stored in `G`: a bot is asked from an immer-frozen client view, so it cannot
 * write a flag itself.
 */
export const alliedBmpitDice = (G: ImperialElegyState, power: Power): [number, number] => {
  const seed = `${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|${power}`;
  return [stableDie(`${seed}|col`), stableDie(`${seed}|row`)];
};

export const alliedBmpitTarget = (G: ImperialElegyState, power: Power): {power: Power; track: MpitTrack} => {
  const [col, row] = alliedBmpitDice(G, power);
  return bmpitTarget(col, row);
};

// Space classification helpers for BDIT targeting.

/** All map SpaceIds belonging to a BDIT region (influence/diplomacy targets). */
export const spacesInBditRegion = (region: BditRegion): SpaceId[] => {
  const defs = Object.values(SPACES);
  switch (region) {
    case "germany":
      return defs.filter((s) => s.flashpoints?.includes("germany") || s.home === "GE").map((s) => s.id);
    case "italy":
      return defs.filter((s) => s.flashpoints?.includes("italy")).map((s) => s.id);
    case "lowCountries":
      return defs.filter((s) => s.flashpoints?.includes("lowCountries")).map((s) => s.id);
    case "balkans":
      return defs.filter((s) => s.flashpoints?.includes("balkans")).map((s) => s.id);
    case "africa":
      return defs.filter((s) => s.submap === "africa").map((s) => s.id);
    case "greatGame":
      return defs.filter((s) => s.flashpoints?.includes("greatGame")).map((s) => s.id);
    case "japanPacific":
      return defs.filter((s) => s.flashpoints?.includes("chinaJapan") || s.region === "pacific").map((s) => s.id);
    default:
      return [];
  }
};

/** A bot move as expected by boardgame.io's ai.enumerate. */

/** A bot move as expected by boardgame.io's ai.enumerate. */
export type BotMove = {move: string; args?: unknown[]};
export type PacificationPolicy = (state: ImperialElegyState, power: Power, space: SpaceId) => boolean;

// Helpers

const powerFromPlayerID = (playerID: PlayerID): Power | undefined =>
  powerOfSeat(playerID);

/** Return friendly home spaces the bot can recruit in (has LoC, not over-stacked). */
export const botHomeRecruit = (G: ImperialElegyState, power: Power): SpaceId | null => {
  for (const [id, def] of Object.entries(SPACES)) {
    if (def.home !== power) continue;
    if (!ownsKey(G, id, power)) continue;
    if (!hasLoc(G, power, id)) continue;
    const units = landUnitsIn(G, id);
    if (units.length < 3) return id;
  }
  return null;
};

/** A home space `canRecruitIn` accepts now (manpower, nationalities, Professional Army). */
/** 34.3.1: capital first, then home keys touching another player, allied borders last. */
export const orderedHomeSpaces = (G: ImperialElegyState, power: Power): SpaceId[] => {
  const homes = Object.entries(SPACES).filter(([, def]) => def.home === power).map(([id]) => id as SpaceId);
  const otherPlayerSpace = (space: SpaceId): Power | null => {
    const state = G.spaces[space];
    if (!state) return null;
    for (const owner of [state.occupiedBy, state.control]) {
      if (isPower(owner) && owner !== power) return owner;
    }
    return null;
  };
  const borders = (space: SpaceId): {other: boolean; allied: boolean} => {
    let other = false;
    let alliedBorder = false;
    for (const neighbour of neighboursOf(space)) {
      const owner = otherPlayerSpace(neighbour);
      if (owner === null) continue;
      other = true;
      if (allied(G, power, owner)) alliedBorder = true;
    }
    return {other, allied: alliedBorder};
  };
  const capital = capitalOf(G, power);
  const ranked = homes
    .filter((id) => id !== capital)
    .map((id) => ({id, ...borders(id)}))
    .sort((a, b) => {
      // Spaces bordering another player come first; among those, avoid an
      // allied player's border while a non-allied target exists.
      const rankA = a.other ? (a.allied ? 1 : 0) : 2;
      const rankB = b.other ? (b.allied ? 1 : 0) : 2;
      return rankA - rankB || a.id.localeCompare(b.id);
    })
    .map((entry) => entry.id);
  return [capital, ...ranked].filter((id) => id !== null);
};

export const botRecruitSpace = (G: ImperialElegyState, power: Power): SpaceId | null => {
  for (const id of orderedHomeSpaces(G, power)) {
    const def = SPACES[id];
    if (!def || def.home !== power) continue;
    // 33.6: an Arab key builds an Arab army from the separate Arab pool, so
    // the Turkish default would hide every legal Arab build from the bot.
    const ottoman = power === "OT" ? ottomanArmyTypeFor(id) : undefined;
    const decision = canRecruitIn(G, power, id, "army", {ottoman});
    if (!decision.allowed) continue;
    // UK/OT counter pools are split by army family; `canRecruitIn` already asked
    // the family the build pays for (British/Indian/CW, Turkish/Arab).
    if (power === "UK" || power === "OT") return id;
    // 4.2: for other powers the printed pool is a real limit that `recruit`
    // enforces; a reduced army of the same kind upgrades in place, no new counter.
    const upgrade = landUnitsIn(G, id).some(
      (unit) => unit.owner === power && unit.kind === "army" && unit.steps < 2,
    );
    if (upgrade || hasCounterFor(G, power, "army")) return id;
  }
  return null;
};

/** Cards spendable for CP: every non-home card (12.0); A105's clause is filtered via `cpPlayability`. */
export const isCpSpendable = (cardId: CardId): boolean => cardById(cardId).kind !== "home";

/** The engine's own CP gate, so the bot never names a card the move refuses. */
export const cpPlayProblem = (G: ImperialElegyState, power: Power, cardId: CardId): PlayBlockReason | undefined => {
  const decision = cpPlayability(G, power, cardId);
  return decision.ok ? undefined : decision.reason;
};

/** Mandatory cards that still require a play before the bot can pass. */
export const mandatoryInHand = (G: ImperialElegyState, power: Power): CardId | null => {
  const found = G.powers[power].hand.find((id) => {
    const def = cardById(id);
    if (def.type === "mandatory") return true;
    if (def.type !== "mandatoryResponse") return false;
    if (id !== "IE-A105") return true;
    return responseCardEligibility(G, power, id).ok || cpPlayProblem(G, power, id) === undefined;
  });
  return found ?? null;
};

/**
 * B1 Priority 2 roll 5-6's exclusions: "(1) it hurts the bot, (2) hurts one of the
 * bot's allies, or (3) helps one of the bot's enemies".  Only the printed effects
 * that carry a definite direction are examined; a `choice`, a `targetPower` pick,
 * an `if` or a `special` handler can resolve in more than one direction, so they
 * answer `null` ("no printed direction") instead of a guess.  A card is judged on
 * the balance of its definite entries: any definite harm to the bot or an ally,
 * or any definite help to an enemy, makes it not worth playing.
 */
type EffectDirection = {kind: "harm" | "help"; toward: "self" | "ally" | "enemy" | "other"};

const powerRelation = (
  G: ImperialElegyState,
  power: Power,
  target: Power,
): "self" | "ally" | "enemy" | "other" => {
  if (target === power) return "self";
  const mine = sideOfAllianceBox(G.powers[power]?.alliance ?? "");
  const theirs = sideOfAllianceBox(G.powers[target]?.alliance ?? "");
  if (mine !== null && theirs === mine) return "ally";
  if (mine !== null && theirs !== null && theirs !== mine) return "enemy";
  if (atWar(G, power, target) || hostileOwner(G, power, target)) return "enemy";
  return "other";
};

/** One effect's printed direction, or null when the card does not say. */
const effectDirection = (G: ImperialElegyState, power: Power, effect: {type: string} & Record<string, unknown>): EffectDirection | null => {
  const target = effect.target;
  const named = typeof target === "string" && isPower(target) ? target : null;
  // An unnamed effect lands on the bot itself.
  const toward = (): "self" | "ally" | "enemy" | "other" =>
    named === null ? "self" : powerRelation(G, power, named);
  const delta = typeof effect.delta === "number" ? effect.delta : 0;
  switch (effect.type) {
    // A named target's stability/VP/industry/keys/manpower change has one direction;
    // the unnamed (self) form is always the bot's own.
    case "stability":
    case "vp":
    case "industry":
    case "keys":
    case "manpower": {
      const value = delta !== 0 ? delta
        : typeof effect.territorial === "number" ? effect.territorial
          : typeof effect.colonial === "number" ? effect.colonial : 0;
      if (value === 0) return null;
      return {kind: value > 0 ? "help" : "harm", toward: toward()};
    }
    // Influence/diplomacy/minor alliances are marker gains: the named power's, or
    // the bot's; a removal is the opposite direction.
    case "placeInfluence":
    case "placeDiplomacy":
    case "minorAlliance":
    case "controlSpace":
    case "reserve":
    case "units":
      return {kind: "help", toward: toward()};
    case "removeInfluence":
    case "removeDiplomacy":
    case "removeMinorAlliance":
    case "removeUnits":
      return {kind: "harm", toward: toward()};
    // An MPIT move helps the alliance the column belongs to: the bot's own side is
    // help, the other side is help to a rival.  A neutral row says nothing.
    case "mpit": {
      const mine = sideOfAllianceBox(G.powers[power]?.alliance ?? "");
      if (mine === null || effect.track === "neutral") return null;
      return {kind: "help", toward: effect.track === mine ? "self" : "other"};
    }
    case "mpitChoice":
      return null;
    // A draw helps whoever draws it.
    case "draw":
      return {kind: "help", toward: toward()};
    case "discard":
      return {kind: "harm", toward: toward()};
    // A handler's direction is not in the card data; the small table above holds
    // the events whose printed text names its beneficiary or victim.
    case "special":
      return typeof effect.handler === "string" ? specialDirection(G, power, effect.handler) : null;
    default:
      // `choice`, `if`, `targetSpace`, `targetPower`, flags and every bookkeeping
      // effect can resolve either way — no printed direction.
      return null;
  }
};

/**
 * Who a printed handler's line names: the card's own controller, a listed power,
 * the controller of one fixed space, the marker holder of one fixed space, the
 * marker holders among the spaces the engine says are legal (a victim the player
 * picks), or the players a "choose who gains" clause can reward.  The list kinds
 * are thunks over the engine's own legality helpers so the table and the handler
 * cannot drift apart.
 */
export type SpecialTargets =
  | "actor"
  | {powers: readonly Power[]}
  | {controlOf: SpaceId}
  | {holderOf: SpaceId}
  | {holdersAmong: SpaceCandidates; victim: SpaceVictim}
  | {gainersAmong: PlayerCandidates};

/** Which player marker a space-based victim means. */
type SpaceVictim = "control" | "holder";

/** The legal spaces a pick-one card offers; the engine helper, not a copy of it. */
type SpaceCandidates = (G: ImperialElegyState) => SpaceId[];

/** The players a choose-the-beneficiary clause can name. */
type PlayerCandidates = (G: ImperialElegyState) => Power[];

/**
 * Events whose printed line names its beneficiary or victim, read off the card face
 * rather than inferred.  Almost every action card resolves through a `special`
 * handler, and a handler's direction is not in the data, so this table is the only
 * place those cards can be judged; anything absent stays `null` and falls back to
 * B1's "≤2 CP" rule.  Entries are deliberately limited to lines that name one
 * outcome — a `choice`, a bidding war or a "choose any player" clause stays out.
 */
/** A27's printed list: "the Ottoman or Russian player". */
const foreignInvestmentGainers = (): Power[] => ["OT", "RU"];

/** A36's second placement names any other surviving player. */
const rebellionsInChinaSecondGainers = (G: ImperialElegyState): Power[] =>
  POWERS.filter((p) => !G.powers[p].eliminated);

export type SpecialDirection = {
  kind: "help" | "harm";
  targets: SpecialTargets;
  /**
   * Set on a help card whose beneficiary the player chooses even though the table
   * can still judge it: `harmTargetMove`'s mirror picks from this list when the
   * decision opens (self > ally > neutral > enemy).
   */
  pickGainers?: PlayerCandidates;
};

export const SPECIAL_DIRECTION: Record<string, SpecialDirection> = {
  // "Take control of the two spaces in Libya … Tunisia" — the bot takes them.
  looseGrip: {kind: "help", targets: "actor"},
  // "Place a level 3 fort in a friendly controlled space on the Europe map."
  impregnable: {kind: "help", targets: "actor"},
  // "Place an elite colonial EF in a colonial key you control."
  crackColonialTroops: {kind: "help", targets: "actor"},
  // "Spend a total of 5 CP on naval movement, construct fleet, expeditionary force
  // and/or pacification actions" — 5 CP the bot spends itself.
  ourPlaceInTheSun: {kind: "help", targets: "actor"},
  // "Draw three NG cards.  Secretly select one…" — the card improves the bot's own goals.
  newAdministration: {kind: "help", targets: "actor"},
  // "Remove an opposing player's diplomacy or ally marker in the Rome space … Then
  // gain an alliance with the Papal States."
  papalInfluence: {kind: "help", targets: "actor"},
  // "Central Asia becomes a Russian home space.  Russia places a reserve army…"
  conquestCentralAsia: {kind: "help", targets: {powers: ["RU"]}},
  // "Austria gains control of Bavaria.  Bavaria becomes an Austrian home space."
  southGermanConfederation: {kind: "help", targets: {powers: ["AU"]}},
  // "Remove any diplomacy markers belonging to another power.  Russia gains an
  // alliance with that power."
  easternOrthodoxy: {kind: "help", targets: {powers: ["RU"]}},
  // "The UK player takes the home card they did not choose for this turn."
  britishTrade: {kind: "help", targets: {powers: ["UK"]}},
  // "The UK player and French player place a control marker in China."
  secondOpiumWar: {kind: "help", targets: {powers: ["UK", "FR"]}},
  // "Gain 1 stability.  Grant rights to a nationality…" — the Austrian home card.
  kaiserreich: {kind: "help", targets: {powers: ["AU"]}},
  // "Decrease the stability of both the Austrians and the Ottomans."
  sickMan: {kind: "harm", targets: {powers: ["AU", "OT"]}},
  // "France decreases their stability by 1 and gains a -1 card marker."
  folieDeGrandeur: {kind: "harm", targets: {powers: ["FR"]}},
  // "Flip the Indian Stability marker to its unstable side."
  indianNationalism: {kind: "harm", targets: {powers: ["UK"]}},
  // "The player that controls Ireland decreases their stability by 1 and gains a
  // -1 card marker" — the victim is whichever seat controls the space (the handler
  // reads `control` alone, not a bare influence marker).
  uprisingInIreland: {kind: "harm", targets: {controlOf: "ireland"}},
  // "Place the Boer pacification marker in South Africa…  The player that controls
  // South Africa gains a -1 card marker."
  boerWars: {kind: "harm", targets: {controlOf: "south-africa"}},
  // "Place the Zulu army in South Africa…  The player who controls South Africa
  // gains a -1 card marker."
  zulus: {kind: "harm", targets: {controlOf: "south-africa"}},
  // The five below leave the space to the player.  Their victim is the marker
  // holder of whichever legal space gets picked, and 34.3 has the bot roll for
  // that space, so every candidate holder counts as a possible victim: one of
  // them being the bot or an ally bars the event, because the bot cannot steer
  // the roll away from it.
  //
  // "The player with an influence or control marker in Afghanistan gains a -1
  // card marker, then remove the marker" — only one space, so the victim is fixed.
  graveyardOfEmpires: {kind: "harm", targets: {holderOf: "afghanistan"}},
  // "Give a -1 card marker to any player that is pacifying a space." + "-2 to
  // their pacification marker."
  quagmire: {kind: "harm", targets: {holdersAmong: pacifiedSpaces, victim: "holder"}},
  // "Place a rebel army and a 0 WoI marker in any space controlled by a player that
  // contains a minority nationality.  The controlling player must either decrease
  // stability by 1 or discard a random card."
  nationalistUprising: {kind: "harm", targets: {holdersAmong: eligibleNationalistUprisingSpaces, victim: "control"}},
  // "Choose a player that controls a space with Polish nationality…  That player
  // must either decrease stability by 1 or discard a random card."
  polishRevolt: {kind: "harm", targets: {holdersAmong: polishNationalitySpaces, victim: "control"}},
  // "Place the reduced Mahdist army and a pacification marker in the chosen space.
  // The owner of the chosen space gains a -1 card marker."
  mahdistWar: {kind: "harm", targets: {holdersAmong: africanMarkedSpaces, victim: "holder"}},
  // "Flip a 0 WoI marker to its +1 side.  A space with a +1 WoI marker immediately
  // gains independence." — its controller loses stability and the space itself.
  diplomaticRecognition: {kind: "harm", targets: {holdersAmong: woiZeroSpaces, victim: "control"}},
  // "Add two to the pacification value in a space.  Roll to pacify that space.  OR
  // eliminate a rebel army in a space you control or influence…" — both halves are
  // the bot's own improvement, whichever space it picks.
  divideAndConquer: {kind: "help", targets: "actor"},
  // "Place a control marker in a Qing-controlled space in China…" (A34) and
  // "Place an influence marker and an EF in either Persia, Kuwait, Balochistan,
  // Central Asia or Afghanistan" (A37): the marker is the bot's own.
  declineOfQing: {kind: "help", targets: "actor"},
  greatGame: {kind: "help", targets: "actor"},
  // "France places an influence marker and an EF… They then immediately make a
  // pacification roll" — France is the beneficiary, and A46 is playable by FR
  // alone.
  frenchIntervention: {kind: "help", targets: {powers: ["FR"]}},
  // "Austria gains control of Bosnia-Herzegovina and immediately grants Bosnians
  // rights…" and "Austria-Hungary grants full citizenship…" (A112) — AU gains.
  bosnianCrisis: {kind: "help", targets: {powers: ["AU"]}},
  grantRightsOrCitizenship: {kind: "help", targets: {powers: ["AU"]}},
  // "Place a reduced Qing army in a player or Japanese controlled space… If the
  // Qing army is not eliminated by the end of the turn remove the Qing army and
  // the control marker from the space" — the victim is the space's controller.
  chineseIntervention: {kind: "harm", targets: {holdersAmong: qingInterventionSpaces, victim: "control"}},
  // "Place this card face up in front of the Ottoman or Russian player as that
  // player's industrialization card" (A27) and "A non-British player of your
  // choice gains one dreadnought" (A108): the beneficiary is one of a list, so the
  // direction is judged on that list and the pick steered by the same one.
  foreignInvestment: {
    kind: "help",
    targets: {gainersAmong: foreignInvestmentGainers},
    pickGainers: foreignInvestmentGainers,
  },
  highSeasFleet: {kind: "help", targets: {gainersAmong: highSeasFleetGainers}, pickGainers: highSeasFleetGainers},
  // "…then choose another player to do the same" (A36): the bot's own marker is the
  // definite gain, and the second beneficiary is picked to stay away from enemies.
  rebellionsInChina: {kind: "help", targets: "actor", pickGainers: rebellionsInChinaSecondGainers},
};

/** The player named by a space: its controller, or its player marker holder. */
const victimPower = (G: ImperialElegyState, space: SpaceId, victim: SpaceVictim): Power | null =>
  victim === "control" ? spaceControlPower(G, space) : markerHolderPower(G, space);

/** The controller of `space` (15.3 occupation is not control), or null for a minor. */
const spaceControlPower = (G: ImperialElegyState, space: SpaceId): Power | null => {
  const state = G.spaces[space];
  return state !== undefined && isPower(state.control) ? state.control : null;
};

type Relation = "self" | "ally" | "enemy" | "other";

/** The relations of every distinct player `spaces` names, via `victim`'s reading. */
const relationsAmong = (
  G: ImperialElegyState,
  power: Power,
  spaces: readonly SpaceId[],
  victim: SpaceVictim,
): Relation[] => {
  const named = new Set<Power>();
  for (const space of spaces) {
    const target = victimPower(G, space, victim);
    if (target !== null) named.add(target);
  }
  return [...named].map((target) => powerRelation(G, power, target));
};

/**
 * A table entry as one direction: harm to the bot/ally bars it, harm to enemies
 * helps it, help to an enemy bars it.  `holdersAmong` is the victim-picking shape
 * and `gainersAmong` the beneficiary-picking one, so both are judged on the whole
 * list rather than on one player (see `amongDirection` and `gainersDirection`).
 */
const specialDirection = (
  G: ImperialElegyState,
  power: Power,
  handler: string,
): EffectDirection | null => {
  const entry = SPECIAL_DIRECTION[handler];
  if (entry === undefined) return null;
  const targets = entry.targets;
  if (targets !== "actor" && "holdersAmong" in targets) {
    return amongDirection(G, power, entry.kind, targets.holdersAmong(G), targets.victim);
  }
  if (targets !== "actor" && "gainersAmong" in targets) {
    return gainersDirection(G, power, targets.gainersAmong(G));
  }
  let relations: Relation[];
  if (targets === "actor") {
    relations = ["self"];
  } else if ("powers" in targets) {
    relations = targets.powers.map((target) => powerRelation(G, power, target));
  } else if ("controlOf" in targets) {
    const controller = spaceControlPower(G, targets.controlOf);
    // A minor-held or empty space names no player, so the card says nothing.
    if (controller === null) return null;
    relations = [powerRelation(G, power, controller)];
  } else {
    const holder = markerHolderPower(G, targets.holderOf);
    if (holder === null) return null;
    relations = [powerRelation(G, power, holder)];
  }
  if (entry.kind === "harm") {
    const barred = relations.find((relation) => relation === "self" || relation === "ally");
    if (barred !== undefined) return {kind: "harm", toward: barred};
    // Every named victim is a rival: weakening them is the printed reason to play it.
    return relations.every((relation) => relation === "enemy") ? {kind: "help", toward: "self"} : null;
  }
  if (relations.includes("self")) return {kind: "help", toward: "self"};
  if (relations.includes("enemy")) return {kind: "help", toward: "enemy"};
  return null;
};

/**
 * A card that lets the player pick which of `gainers` benefits.  The bot steers
 * that pick, so the entry is judged on what the steer can reach: the bot itself or
 * an ally in the list means the card can help the bot, and a list of rivals only
 * is B1's printed "helps one of the bot's enemies" and bars it.  A list of
 * strangers alone says nothing either way.
 */
const gainersDirection = (
  G: ImperialElegyState,
  power: Power,
  gainers: readonly Power[],
): EffectDirection | null => {
  const relations = gainers.map((target) => powerRelation(G, power, target));
  if (relations.length === 0) return null;
  if (relations.includes("self")) return {kind: "help", toward: "self"};
  if (relations.includes("ally")) return {kind: "help", toward: "self"};
  return relations.every((relation) => relation === "enemy") ? {kind: "help", toward: "enemy"} : null;
};

/**
 * A card that lets the player pick one of `spaces` as the victim.  34.3 has a
 * bot roll for that pick, so the card is only definite when the list is: a holder
 * that is the bot or an ally can be rolled onto, which is B1's "hurts the bot" and
 * bars it; a list of rivals only is the printed harm-to-enemies and helps.  A
 * mixed list of rivals and strangers says nothing.
 */
const amongDirection = (
  G: ImperialElegyState,
  power: Power,
  kind: "help" | "harm",
  spaces: readonly SpaceId[],
  victim: SpaceVictim,
): EffectDirection | null => {
  const relations = relationsAmong(G, power, spaces, victim);
  if (relations.length === 0) return null;
  const mine = relations.find((relation) => relation === "self" || relation === "ally");
  if (kind === "harm") {
    if (mine !== undefined) return {kind: "harm", toward: mine};
    return relations.every((relation) => relation === "enemy") ? {kind: "help", toward: "self"} : null;
  }
  if (relations.includes("self")) return {kind: "help", toward: "self"};
  if (relations.every((relation) => relation === "enemy")) return {kind: "help", toward: "enemy"};
  return null;
};

/**
 * Does the card's printed event help the bot (B1's "unless it hurts …" test)?
 * `true` = clearly worth playing, `false` = a printed harm, `null` = the card
 * does not say.  `war`, `peace` and `allianceShift` are excluded from a positive
 * answer because B2's own war-goal rows decide those, not the die.
 */
export const eventHelpsBot = (G: ImperialElegyState, power: Power, cardId: CardId): boolean | null => {
  if (cardId === "IE-A105") return false;
  const def = cardById(cardId);
  let help = false;
  for (const effect of def.effects ?? []) {
    const direction = effectDirection(G, power, effect as {type: string} & Record<string, unknown>);
    if (direction === null) continue;
    // A definite harm to the bot or an ally, or a definite help to an enemy, is
    // the printed exclusion; the card is never played for its event.
    if (direction.kind === "harm" && (direction.toward === "self" || direction.toward === "ally")) return false;
    if (direction.kind === "help" && direction.toward === "enemy") return false;
    if (direction.kind === "help" && direction.toward === "self") help = true;
  }
  return help ? true : null;
};

/** True when card is worth playing for event (not 3-CP, not harmful per bot rules). */
export const worthPlayingForEvent = (
  G: ImperialElegyState,
  power: Power,
  cardId: CardId,
): boolean => {
  const def = cardById(cardId);
  // A21 National Railroad's printed event only matters when committed to
  // industrialization; `botBoxEvent` routes a boxed A21 there instead.  Never
  // spend it on the no-effect event.
  if (cardId === "IE-A021") return false;
  // 34.5: bots never play response/combat cards for their events, nor Impulsive
  // Ruler (A105).  The exclusion is evaluated *before* the BOT BOX, because 34.5
  // bars these events outright while 34.3.4's box only says "always play" for
  // events a bot may play at all.  A41's printed ordinary event is a normal event
  // (`eventPlayability` admits it through RESPONSE_CARDS_WITH_NORMAL_EVENT).
  if (def.type === "response" || def.type === "combat" || def.type === "mandatoryResponse") {
    return false;
  }
  if (cardId === "IE-A105") return false;
  // 34.3.4: a card whose BOT BOX names this power is played for its event
  // whatever its CP value; `eventPlayability` enforces the printed exclusion.
  if (def.botBox?.includes(power)) return true;
  // Mandatory events always resolve, and they resolve through CP as well.
  if (def.type === "mandatory") return true;
  // B1's printed exclusion: (1) hurts the bot, (2) hurts an ally, (3) helps an
  // enemy.  A definite printed harm bars the event whatever its CP.
  const helps = eventHelpsBot(G, power, cardId);
  if (helps === false) return false;
  if (helps === true) return true;
  // The card prints no definite direction: B1's "bots will never play a 3 CP
  // event that doesn't help them" is the only rule left, and ≤2 CP events play.
  return def.cp < 3;
};

/** B1 Priority 2 roll 5-6: the first pile-order card worth playing for its event and playable now. */
export const priorityTwoEventCard = (G: ImperialElegyState, power: Power): CardId | null => {
  for (const cardId of G.powers[power].hand) {
    if (!isCpSpendable(cardId)) continue;
    if (!worthPlayingForEvent(G, power, cardId)) continue;
    if (!eventPlayability(G, power, cardId).ok) continue;
    return cardId;
  }
  return null;
};

/**
 * B1 Priority 1 step 3 — the "event the bot will always play" from the BOT BOX
 * (9.2 / 34.3.4), returned only when `eventPlayability` accepts it now.
 */
export const botBoxEvent = (G: ImperialElegyState, power: Power): BotMove | null => {
  if (impulseAlreadyUsed(G, power)) return null; // 12.0: one card opens the impulse
  for (const cardId of G.powers[power].hand) {
    const def = cardById(cardId);
    if (def.botBox?.includes(power) !== true) continue;
    if (def.kind !== "action") continue;
    // 34.5: no response/combat card event for a bot, even when the box names it.
    if (def.type === "response" || def.type === "combat" || def.type === "mandatoryResponse" || cardId === "IE-A105") continue;
    if (!eventPlayability(G, power, cardId).ok) continue;
    if (cardId === "IE-A021") {
      // A21's BOT BOX is the printed "always play" box, but its only effect is
      // the automatic industrialization bonus.  Route it there when legal
      // instead of burning a 3 CP card on the no-effect event.
      const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
      if (industrializeMove(probe, botProbeCtx(power), cardId) !== "INVALID_MOVE") {
        return {move: "industrialize", args: [cardId]};
      }
      continue;
    }
    return {move: "playCard", args: [cardId, "event"]};
  }
  return null;
};

/** 34.3 B1: bot seats pay 2 CP for a minor alliance; human seats still pay the printed 3. */
export const botAllianceCost = (G: ImperialElegyState, power: Power): number =>
  isBotPower(G, power) || G.powers[power]?.flags?.isBot === true ? 2 : 3;

/**
 * 34.3: "if a bot ever has to make a decision that isn't explicitly laid out on the
 * bot PAC, roll a die to determine the result."  A region usually holds several
 * legal targets (the printed rulebook example rolls Belgium vs. the Netherlands),
 * and the PAC names no preference between them, so the pick is a die, not map order.
 */
export const pickAmong = (ctx: Ctx | undefined, candidates: readonly SpaceId[]): SpaceId | null =>
  candidates.length === 0 ? null : candidates[botChoiceIndex(ctx, candidates.length)];

/** Every minor in `candidates` the bot can ally (12.8: its own diplomacy marker first). */
export const minorAllianceTargets = (
  G: ImperialElegyState,
  power: Power,
  candidates: readonly SpaceId[],
): SpaceId[] => candidates.filter((id) => {
  const space = G.spaces[id];
  if (!space) return false;
  // 12.8: own diplomacy marker on the minor first, then the ally cap and 4.6.2 (`minorAllianceProblem`).
  if (space.diplomacy !== power) return false;
  return minorAllianceProblem(G, power, id) === null;
});

/** Find a minor the bot can ally: the engine's own gates, so no refused target. */
export const minorAllianceTarget = (
  G: ImperialElegyState,
  power: Power,
  region: BditRegion | null,
  ctx?: Ctx,
): SpaceId | null => pickAmong(
  ctx,
  minorAllianceTargets(G, power, region === null ? (Object.keys(SPACES) as SpaceId[]) : spacesInBditRegion(region)),
);

/** Every space in a BDIT region where 12.5.1 actually allows influence. */
export const influenceTarget = (
  G: ImperialElegyState,
  power: Power,
  region: BditRegion,
  ctx?: Ctx,
): SpaceId | null => pickAmong(
  ctx,
  // The engine's gate: uncontrolled land, one marker, the African cap, a LoC.
  spacesInBditRegion(region).filter((id) => influencePlacementProblem(G, power, id) === null),
);

/**
 * The space this power placed its diplomacy marker in this impulse, read from the
 * public log: `removeInfluence` records only `markerRemoved`, so the preceding
 * `diplomacyPlaced` entry is the only signal that the roll-2 "place and remove"
 * pair is half done.
 */
export const lastDiplomacyPlacement = (G: ImperialElegyState, power: Power): SpaceId | null => {
  for (let i = G.log.length - 1; i >= 0; i -= 1) {
    const entry = G.log[i];
    // An earlier turn's placement is not this impulse's, and an influence placement
    // (12.5.1) shares the once-per-impulse flag without being a diplomacy marker.
    if (entry.turn !== G.turn) return null;
    if (entry.key === "markerRemoved") return null;
    if (entry.power !== power) continue;
    if (entry.key === "influencePlaced") return null;
    if (entry.key !== "diplomacyPlaced") continue;
    const space = entry.args?.space;
    return typeof space === "string" ? (space as SpaceId) : null;
  }
  return null;
};

/**
 * B1 roll 2's "place and remove (in that order) diplomacy on the main map based on
 * BDIT".  The chart names no marker, so the removal follows the same BDIT region:
 * the bot's own diplomacy markers on the main map, region first, and — among
 * equals — a marker older than this impulse's placement before the one just made.
 * Only when that placement is the only candidate is it removed, which is what the
 * printed two-step row would otherwise collapse into.  34.3 picks among equals.
 */
const diplomacyRemovalTarget = (
  G: ImperialElegyState,
  power: Power,
  region: BditRegion,
  ctx: Ctx | undefined,
): SpaceId | null => {
  const justPlaced = lastDiplomacyPlacement(G, power);
  const candidates = (Object.keys(SPACES) as SpaceId[]).filter((id) =>
    SPACES[id].submap === "main"
    && G.spaces[id] !== undefined
    && diplomacyHolders(G.spaces[id]).includes(power)
    && removeMarkerProblem(G, power, id) === null);
  if (candidates.length === 0) return null;
  const inRegion = spacesInBditRegion(region);
  const older = candidates.filter((id) => id !== justPlaced);
  const pool = older.length > 0 ? older : candidates;
  const ranked = inRegion.length > 0 ? pool.filter((id) => inRegion.includes(id)) : [];
  return pickAmong(ctx, ranked.length > 0 ? ranked : pool);
};

/** Every space 12.5.3 allows a diplomacy marker in (a minor-controlled one, not 12.5.1's uncontrolled land). */
export const diplomacyTarget = (
  G: ImperialElegyState,
  power: Power,
  region: BditRegion,
  ctx?: Ctx,
): SpaceId | null => pickAmong(
  ctx,
  spacesInBditRegion(region).filter((id) => diplomacyPlacementProblem(G, id, power) === null),
);

/** The ctx a probe move gets: it never rolls, so a probe cannot consume randomness. */
const botBattleCtx = {random: {Die: () => 3, Number: () => 0, Shuffle: (a: unknown[]) => a}} as unknown as Ctx;

/** A probe ctx seated for `power`: every action move's `requireActive` resolves the acting power from `ctx.playerID`. */
export const botProbeCtx = (power: Power): Ctx =>
  ({...botBattleCtx, playerID: String(POWERS.indexOf(power))}) as Ctx;

/** A land battle the engine would actually accept. */
export const legalLandBattle = (G: ImperialElegyState, power: Power, from: SpaceId, to: SpaceId): boolean => {
  // 32.5: a battle targeting a rebel space is refused by the GW flow before `beginLandBattle`, so ask the destination gate too.
  if (maneuverDestinationProblem(G, power, {kind: "landBattle", to}) !== null) return false;
  // `canBeginLandBattle` is the gate `beginLandBattle` itself applies, so the
  // answer is the same without the whole-state clone a probe would take.
  return canBeginLandBattle(G, power, from, to);
};

/** Find rebel armies on the map that the bot can attack (adjacent or in space). */
export const findRebelTarget = (G: ImperialElegyState, power: Power): {space: SpaceId; from: SpaceId} | null => {
  for (const [spaceId, spaceState] of Object.entries(G.spaces)) {
    if (!spaceState.rebellion) continue;
    // Neighbours include the space's ports and naval boxes, which are never a
    // land-battle origin, so each candidate has to pass the engine's gate.
    for (const nId of neighboursOf(spaceId)) {
      const nState = G.spaces[nId];
      if (!nState) continue;
      const our = landUnitsIn(G, nId).filter((u) => u.owner === power);
      if (our.length > 0 && legalLandBattle(G, power, nId, spaceId)) return {space: spaceId, from: nId};
    }
    // Or we're already in the rebel space (a trench battle, 28.1.2).
    const our = landUnitsIn(G, spaceId).filter((u) => u.owner === power);
    if (our.length > 0 && legalLandBattle(G, power, spaceId, spaceId)) return {space: spaceId, from: spaceId};
  }
  return null;
};

// Pending decision — bot auto-answer

/** 34.3's die for a decision the PAC does not list; `ctx` is optional. */
export const botChoiceIndex = (ctx: Ctx | undefined, count: number): number => {
  if (count <= 1) return 0;
  const random = ctx?.random as {Die?: (sides: number) => number} | undefined;
  if (typeof random?.Die === "function") return (random.Die(count) - 1) % count;
  return 0;
};

/**
 * The pending answer for a card whose printed victim the player picks.  34.3
 * rolls such a decision, but the card is only ever played because it hurts a
 * rival, so a pick naming the bot or an ally is the worst answer available.
 * Ranks go enemy, then a space naming no player, then a non-aligned power, then
 * an ally, then the bot itself; a list with one rank throughout keeps the roll,
 * which changes nothing and keeps the bot's choices varied.
 */
export const harmTargetMove = (
  G: ImperialElegyState,
  power: Power,
  pending: PendingDecision,
): BotMove | null => {
  const special = typeof pending.context?.special === "string" ? pending.context.special : null;
  if (special === null) return null;
  const entry = SPECIAL_DIRECTION[special];
  if (entry === undefined || entry.kind !== "harm") return null;
  const targets = entry.targets;
  if (targets === "actor" || !("holdersAmong" in targets)) return null;
  const relations = pending.options.map((option): Relation | "none" => {
    if (pending.kind === "eventTargetPower") {
      return isPower(option.id) ? powerRelation(G, power, option.id) : "none";
    }
    const target = victimPower(G, option.id, targets.victim);
    return target === null ? "none" : powerRelation(G, power, target);
  });
  const RANK: Record<Relation | "none", number> = {enemy: 0, none: 1, other: 2, ally: 3, self: 4};
  const ranks = relations.map((relation) => RANK[relation]);
  if (ranks.length === 0 || ranks.every((rank) => rank === ranks[0])) return null;
  const best = ranks.indexOf(Math.min(...ranks));
  return {move: "resolvePending", args: [pending.options[best].id]};
};

/**
 * The mirror of `harmTargetMove` for a help card whose beneficiary the player
 * picks: the bot wants the gain to land on itself, then an ally, then a stranger,
 * and only then a rival.  Same-ray roll within one rank.
 */
export const gainTargetMove = (
  G: ImperialElegyState,
  power: Power,
  pending: PendingDecision,
): BotMove | null => {
  const special = typeof pending.context?.special === "string" ? pending.context.special : null;
  if (special === null) return null;
  const entry = SPECIAL_DIRECTION[special];
  if (entry === undefined || entry.kind !== "help" || entry.pickGainers === undefined) return null;
  if (pending.kind !== "eventTargetPower") return null;
  const eligible = new Set(entry.pickGainers(G).map(String));
  const RANK: Record<Relation, number> = {self: 0, ally: 1, other: 2, enemy: 3};
  const ranks: number[] = [];
  pending.options.forEach((option) => {
    // An option the card cannot gift (a generated id, an eliminated seat) ranks
    // last so the steer never names it.
    ranks.push(isPower(option.id) && eligible.has(option.id)
      ? RANK[powerRelation(G, power, option.id)]
      : Number.POSITIVE_INFINITY);
  });
  if (ranks.length === 0 || ranks.every((rank) => rank === ranks[0])) return null;
  const best = ranks.indexOf(Math.min(...ranks));
  return Number.isFinite(ranks[best]) ? {move: "resolvePending", args: [pending.options[best].id]} : null;
};

/** The move that answers an open decision of this bot: follow the PAC where it prints an answer, else roll per 34.3. */
export const botPendingMove = (
  G: ImperialElegyState,
  power: Power,
  ctx?: Ctx,
): BotMove | null => {
  const pending = G.pending;
  if (!pending || pending.power !== power) return null;
  if (pending.options.length === 0) return null;

  const homePending = homeCardPendingMove(G, power, ctx, "rule34");
  if (homePending !== null) return homePending;

  // 12.13.1: offering is free (the giver draws a replacement), so the offer round
  // gives the cheapest card and the Ottoman seat accepts the highest CP offer.
  if (pending.context?.special === "modernization") {
    const stage = String(pending.context.stage ?? "");
    if (stage === "offer") {
      // B1's OT row: "Bots will not give OT a 3 CP card."  The offer is free for
      // the giver, so a bot still gives, but only a card worth ≤ 2 CP; with none
      // it passes.
      const offers = pending.options
        .filter((o) => o.id.startsWith("offer:") && cardById(String(o.data?.card)).cp <= 2)
        .sort((a, b) => cardById(String(a.data?.card)).cp - cardById(String(b.data?.card)).cp);
      const pick = offers[0] ?? pending.options.find((o) => o.id === "pass") ?? pending.options[0];
      return {move: "resolvePending", args: [pick.id]};
    }
    if (stage === "accept") {
      const accepts = pending.options
        .filter((o) => o.id.startsWith("accept:"))
        .sort((a, b) => cardById(String(b.data?.card)).cp - cardById(String(a.data?.card)).cp);
      const pick = accepts[0] ?? pending.options[0];
      return {move: "resolvePending", args: [pick.id]};
    }
  }

  // For specific decision kinds, the bot has printed rules.
  switch (pending.kind) {
    case "gwBonusImpulse": {
      // 25.7.1: prefer a bonus-impulse member that can still act; one that can only pass
      // hands the slot back and the maneuver step never ends — else decline.
      const options = pending.options.filter((entry) => entry.id !== "skip");
      const funded = options.filter((entry) => (G.powers[entry.id as Power]?.gwBudget ?? 0) > 0);
      const pool = funded.length > 0 ? funded : options;
      if (pool.length === 0) {
        const skip = pending.options.find((entry) => entry.id === "skip");
        return {move: "resolvePending", args: [skip ? skip.id : pending.options[0].id]};
      }
      return {move: "resolvePending", args: [pool[botChoiceIndex(ctx, pool.length)].id]};
    }

    case "navalAvoid":
      // The PAC prints no avoidance row, so 34.3's die answers among the legal
      // avoid destinations and "fight" (19.2/19.5).  `declinePending` used to
      // hardcode "always fight", which resolved a choice the chart leaves open.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "combatSupport":
      // The PAC leaves the support choice open; 34.3 rolls.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "navalInterception": {
      // The PAC leaves interception open.  19.1.1 needs a 5+ on one die, and the
      // printed DRMs (`interceptionModifiers`) are the same for every port of
      // this window (they depend on the box and the interceptor, not the port),
      // so the bot's answer is a rule, not a roll: intercept when the shaken
      // odds are at least even, decline below that.
      const attacker = isPower(pending.context?.attacker) ? pending.context?.attacker : null;
      const box = typeof pending.context?.to === "string" ? pending.context.to as SpaceId : null;
      const intercepts = pending.options.filter((entry) => entry.id.startsWith("intercept:"));
      const skip = pending.options.find((entry) => entry.id === "skip");
      if (intercepts.length === 0) {
        return {move: "resolvePending", args: [(skip ?? pending.options[0]).id]};
      }
      if (attacker === null || box === null) {
        return {move: "resolvePending", args: [intercepts[botChoiceIndex(ctx, intercepts.length)].id]};
      }
      const {drm} = interceptionModifiers(G, attacker, power, box);
      // DRM +1 makes the roll 4+ (even odds); DRM 0 needs a straight 5+.
      if (drm >= 1) return {move: "resolvePending", args: [intercepts[0].id]};
      return {move: "resolvePending", args: [(skip ?? intercepts[0]).id]};
    }

    case "combatElite": {
      // 34.4.7: "Bots will use their EC if the differential after support is between -2 and +2 in their favor."
      const side = (pending.context?.eliteSide as "attacker" | "defender" | undefined) ?? "attacker";
      const battle = G.battle;
      if (battle === null || battle === undefined) {
        return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};
      }
      const totals = battleDrmTotals(G, battle);
      const favour = side === "attacker" ? totals.attacker - totals.defender : totals.defender - totals.attacker;
      const commit = favour >= -2 && favour <= 2;
      if (!commit) return {move: "resolvePending", args: ["decline"]};
      // One elite unit per side (18.2.1): with several candidates the bot spends a full-strength one first.
      const unitOption = pending.options.find((entry) => entry.id.startsWith("unit:"));
      return {move: "resolvePending", args: [unitOption ? unitOption.id : "commit"]};
    }

    case "impulseLoss":
    case "combatLosses":
    case "combatRetreat":
    case "combatAdvance":
    case "mineRetreat":
    case "decisiveBattle":
    case "navalContinuation":
    case "navalPortContinuation":
    case "navalPortBox":
    case "combatCard":
    case "combatDiscard":
    case "hydraulicRecoil":
      // Combat choices the PAC leaves open: roll per 34.3.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "warAllyConsent": {
      // 34.4.4: "Bots will always call allies.  Aligned bots will join a war on a roll of
      // 3+; committed bots always join" — the pending is the ally's own answer.
      // B2: "Bots will use their top non-home card to join a war", so the accept
      // options follow the hand (pile) order; the engine already excludes home cards.
      const committed = G.powers[pending.power]?.alliance?.endsWith("Committed") === true;
      const accepts = pending.options.filter((entry) => entry.id === "accept" || entry.id.startsWith("accept:"));
      // B2: "Bots will use their top non-home card to join a war."  The accept
      // options are in pile order, so take the first whose funding card is not a
      // home card; a home card only funds the call when no other card exists.
      const nonHome = accepts.find((entry) => {
        const card = entry.data?.cardId;
        return typeof card === "string" && cardById(card as CardId).kind !== "home";
      });
      const accept = nonHome ?? accepts[0] ?? pending.options.find((entry) => entry.id === "join") ?? pending.options[0];
      const refuse = pending.options.find((entry) => entry.id === "refuse") ?? pending.options[0];
      if (committed) return {move: "resolvePending", args: [accept.id]};
      return {move: "resolvePending", args: [(botChoiceIndex(ctx, 6) + 1) >= 3 ? accept.id : refuse.id]};
    }

    case "balanceOfPower": {
      // 34.4.4: a bot invited by Balance of Power joins on 3+ (34.3's die for
      // decisions the PAC does not otherwise print), and a committed ally joins.
      const committed = G.powers[pending.power]?.alliance?.endsWith("Committed") === true;
      const join = pending.options.find((entry) => entry.id === "accept" || entry.id === "join") ?? pending.options[0];
      const decline = pending.options.find((entry) => entry.id === "decline" || entry.id === "refuse") ?? pending.options[0];
      if (committed) return {move: "resolvePending", args: [join.id]};
      return {move: "resolvePending", args: [(botChoiceIndex(ctx, 6) + 1) >= 3 ? join.id : decline.id]};
    }

    case "treatyOption": {
      // 34.4.8: "Bots will never give land or +1 card markers to other players,
      // they will always give treaty options to themselves" — skip options that allocate to another beneficiary.
      const meta = (pending.context?.options as {id?: string; beneficiary?: string}[] | undefined) ?? [];
      const toSelf = pending.options.filter((entry) => {
        const optionMeta = meta.find((candidate) => candidate.id === entry.id);
        if (optionMeta === undefined) return true;
        return optionMeta.beneficiary === undefined || optionMeta.beneficiary === pending.power;
      });
      const pick = toSelf[0] ?? pending.options[pending.options.length - 1];
      return {move: "resolvePending", args: [pick.id]};
    }

    case "treatySpace":
    case "whitePeaceOrder":
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "warPeace":
      // 34.3: the PAC prints no bot policy for an agreed peace (or a treaty
      // consent); roll a die to choose between accepting and declining.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "goalChoice":
    case "mpitAllocation":
    case "gwDraft":
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "thirdRepublicCp": {
      // 33.3: the free CP lapse if unspent, so a bot takes a placement while one
      // is left and finishes with "done".
      const placement = pending.options.find((entry) => entry.id.startsWith("place:"));
      const pick = placement ?? pending.options.find((entry) => entry.id === "done") ?? pending.options[0];
      return {move: "resolvePending", args: [pick.id]};
    }

    case "militarism":
      // End phase 20.1: bot always builds army step (B1: "bots will always build an army step instead of maintaining a fort").
      {
        const armyOpt = pending.options.find((o) => o.id.startsWith("army") || o.id === "army");
        const opt = armyOpt ?? pending.options[0];
        return {move: "resolvePending", args: [opt.id]};
      }

    case "manpowerExcess":
      // 20.5: which over-limit army to discard is not on the PAC; roll.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "minorAid": {
      // 34.4.4: the PAC tells the bot to aid the attacked minor power.
      const aid = pending.options.find((entry) => entry.id === "aid") ?? pending.options[0];
      return {move: "resolvePending", args: [aid.id]};
    }

    case "allianceTie":
    case "gwNonPlayerJoin":
    case "gwNeutralEntry":
    case "gwNeutralAction":
    case "gwNeutralUnit":
    case "gwNeutralDestination":
    case "gwNeutralDeploy":
    case "gwColonialLoss":
    case "gwColonialTransfer":
    case "gwColonialBonusCp":
    case "auUnstable":
    case "bloodAndIron":
    case "germanConfederation":
    case "napoleonsLegacy":
    case "metternich":
    case "dardanellesPassage":
    case "denmarkPassage":
      // 34.3: "if a bot ever has to make a decision that isn't explicitly laid
      // out on the PAC, roll a die to determine the result."  These kinds have
      // no printed aid row; picking `options[0]` made the map order the policy.
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "minorAbandon":
    case "demobilizationFreeAction":
    case "eventTargetSpace":
    case "eventTargetPower":
      // 34.3 rolls a decision the PAC does not list, but when the card is one
      // whose printed victim the player picks, a roll can land on the bot itself
      // or an ally; a help card with a chosen beneficiary gets the mirror steer.
      return harmTargetMove(G, power, pending)
        ?? gainTargetMove(G, power, pending)
        ?? {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};
    case "eventChoice":
    case "confirm":
    case "movementDestination":
    case "crisisIncident":
    case "crisisAlliance":
    case "crisis":
    case "gwOutbreakTarget":
    case "outbreakGoal":
    case "nationalWillBoost":
    case "nationalWillEcHost":
    case "italianInternalWar":
      return {move: "resolvePending", args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id]};

    case "francoPrussianConcession":
    case "scenarioGoalChoice":
    case "gwBuildPoint":
    case "gwUncontrolledKey":
    case "gwDeployUnit":
      // 34.3: "if a bot ever has to make a decision that isn't explicitly laid out
      // on the bot PAC, roll a die to determine the result." Scenario setup decisions have no PAC row.
      return {
        move: "resolvePending",
        args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id],
      };

    default:
      // 34.3: a decision with no PAC row rolls a die; this generic path must not default to option 0.
      return {
        move: "resolvePending",
        args: [pending.options[botChoiceIndex(ctx, pending.options.length)].id],
      };
  }
};

/**
 * B1's "Home Card Revealed" row: which card the bot puts in its pile.  34.2 deals
 * the bot a random home card, so the PAC row chooses among the ones still in the
 * pool; a power with no printed preference returns null and keeps the random pile.
 */
export const botPreferredHomeCard = (G: ImperialElegyState, power: Power): CardId | null => {
  const p = G.powers[power];
  const pool = p?.homeCards.filter((id) => !p.hand.includes(id)) ?? [];
  if (pool.length === 0) return null;
  const has = (id: CardId): CardId | null => (pool.includes(id) ? id : null);
  if (power === "GE") {
    // "Play Bismarck to declare war or play the next GE card."  With the army and
    // reserve the printed condition requires, Bismarck is the pick; otherwise the
    // General Staff row (last card, Bismarck removed, or Germany unified).
    if (G.powers.GE.unified === true || G.removed.includes("IE-H-GE-1")) return has("IE-H-GE-2");
    return geMayDeclare(G) ? has("IE-H-GE-1") : null;
  }
  if (power === "UK") {
    // "Always play Sun Never Sets"; Balance of Power is the war-time swap a human
    // makes on the UK's own declaration, which the bot cannot do for itself.
    return has("IE-H-UK-3");
  }
  if (power === "FR") {
    // "Roll a die; on 1 play Aux Armes, Citoyens!, otherwise play City of Lights."
    return stableDie(`${G.seed ?? ""}|${G.turn}|FR-home`) === 1 ? has("IE-H-FR-6") : has("IE-H-FR-5");
  }
  if (power === "AU") {
    // "Play Habsburg Dynasty on turn 1 using BDIT; later turns roll, 1-2 Habsburg,
    // otherwise Kaiserreich."
    if (G.turn <= 1) return has("IE-H-AU-7");
    return stableDie(`${G.seed ?? ""}|${G.turn}|AU-home`) <= 2 ? has("IE-H-AU-7") : has("IE-H-AU-8");
  }
  if (power === "RU") {
    // "On 1-3 play the Russo-Turkish Wars (unless RU has an OT truce), otherwise
    // God Save the Tsar."
    const russian = stableDie(`${G.seed ?? ""}|${G.turn}|RU-home`) <= 3 && !hasTruce(G, "RU", "OT");
    return russian ? has("IE-H-RU-9") : has("IE-H-RU-10");
  }
  if (power === "OT") {
    // "Always play Modernization unless industry is 3+, in which case a die is
    // rolled. OT will play Jihad on a roll of 1-2."
    if (G.powers.OT.industry < 3) return has("IE-H-OT-11");
    return stableDie(`${G.seed ?? ""}|${G.turn}|OT-home`) <= 2 ? has("IE-H-OT-12") : has("IE-H-OT-11");
  }
  return null;
};

/**
 * The home-card war declaration this seat still owes, as a `declareWar` move.
 *
 * The four cards printing "declare war using this card's CP value" leave an
 * entitlement `finishImpulse` clears, so handing over without declaring loses it;
 * only candidates `declareWar` accepts are used (13.0, 13.4, 13.5, card limits).
 */
/** Army steps a power has on the map, including its controlled minor allies. */
export const botArmySteps = (G: ImperialElegyState, owner: Power): number =>
  Object.values(G.units).reduce((sum, unit) => {
    if (!isArmyKind(unit.kind)) return sum;
    if (unit.owner === owner) return sum + unit.steps;
    if (typeof unit.owner === "string" && commandsAlliedMinor(G, owner, unit.owner)) return sum + unit.steps;
    return sum;
  }, 0);

/** Army steps on a declaration target's side (the defender plus its minor allies). */
export const declarationTargetArmySteps = (G: ImperialElegyState, defender: PowerOrMinor): number =>
  Object.values(G.units).reduce((sum, unit) => {
    if (!isArmyKind(unit.kind)) return sum;
    if (unit.owner === defender) return sum + unit.steps;
    if (typeof unit.owner === "string" && isPower(defender) && commandsAlliedMinor(G, defender, unit.owner)) {
      return sum + unit.steps;
    }
    return sum;
  }, 0);

/** Land-hop distance from `sources` to every space (BFS over `neighboursOf`, sources at 0). */
export const landDistancesFrom = (G: ImperialElegyState, sources: readonly SpaceId[]): Map<SpaceId, number> => {
  const distances = new Map<SpaceId, number>();
  const queue: SpaceId[] = [...new Set(sources)];
  for (const source of queue) distances.set(source, 0);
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

/** Land-hop distance from the bot's nearest army space to every space. */
export const objectiveDistances = (G: ImperialElegyState, power: Power): Map<SpaceId, number> =>
  landDistancesFrom(
    G,
    Object.values(G.units)
      .filter((unit) => unit.owner === power && !unit.naval && unit.space)
      .map((unit) => unit.space as SpaceId),
  );

/** 34.4.1: "Bots will not declare war on a power that has ≥4 more army steps than them (including minor power allies)." */
export const withinDeclarationStrength = (G: ImperialElegyState, power: Power, defender: PowerOrMinor): boolean =>
  declarationTargetArmySteps(G, defender) - botArmySteps(G, power) < 4;

/**
 * B2 Bot Wars: "Bots will never attack an enemy that has ≥4 army steps more than
 * them."  The same army-step comparison as the declaration guard, applied to a
 * battle's defender: a player power plus its commanded minor allies, or a minor's
 * controlling player.  Never gates a defence — only attacks the bot initiates.
 */
export const withinBattleStrength = (G: ImperialElegyState, power: Power, defender: PowerOrMinor): boolean => {
  const side = isPower(defender) ? defender : minorController(G, defender) ?? defender;
  return declarationTargetArmySteps(G, side) - botArmySteps(G, power) < 4;
};

/** The player side defending `space`, for B2's battle-strength guard. */
export const battleDefenderSide = (G: ImperialElegyState, space: SpaceId): PowerOrMinor | null => {
  const state = G.spaces[space];
  if (!state) return null;
  const unitOwner = landUnitsIn(G, space).find((unit) => isPower(unit.owner))?.owner;
  if (typeof unitOwner === "string" && isPower(unitOwner)) return unitOwner;
  if (isPower(state.control)) return state.control;
  if (typeof state.control === "string") return state.control;
  if (isPower(state.ally)) return state.ally;
  return null;
};

/**
 * B2's "Bot War Aims" rows.  RU rolls for its aim (1-3 conquest, 4-6 liberation);
 * the others print one aim outright (GE unification, UK never offensive, AU
 * unification, OT liberation, FR conquest).  The rulebook adds that RU picks the
 * closest objectives, which the shared distance sort already does.
 */
export const printedWarAim = (
  G: ImperialElegyState,
  power: Power,
): {aim: "liberation" | "conquest" | "unification"; defender?: PowerOrMinor} | undefined => {
  if (power === "RU") {
    // 34.3: the PAC does not print the die, so take the state-keyed face for the turn.
    return stableDie(`${G.seed ?? ""}|${G.turn}|RU-aim`) <= 3
      ? {aim: "conquest"}
      : {aim: "liberation"};
  }
  if (power === "GE") return {aim: "unification"};
  if (power === "FR") return {aim: "conquest"};
  if (power === "AU") return {aim: "unification"};
  if (power === "OT") return {aim: "liberation"};
  // UK — "will not declare an offensive war": no aim row, so the generic order stands
  // and any declaration it makes is one the engine itself allows.
  return undefined;
};

/** B2 Bot Wars: an attack is legal for the bot only against a side with <4 more army steps. */
export const attackWithinStrength = (G: ImperialElegyState, power: Power, target: SpaceId): boolean => {
  const defender = battleDefenderSide(G, target);
  return defender === null || withinBattleStrength(G, power, defender);
};

/**
 * B2's GW footnote "*Bot attacks — Bots will only attack with a +1 DRM or greater",
 * read as the attacker's pre-support BDRM the engine itself would seed
 * (`combat.ts#landAttackDrm`).  Uncommitted elites and undeclared support are not
 * in it, so a battle that would gain its DRM from either is refused here: the
 * conservative reading of the printed line, and the one a player bot can compute
 * without seeing other seats' cards.
 *
 * The printed bot is the only policy with this line (the Victoria sheet prints none),
 * so it is gated on the profile.  B2's own army-step guard stays separate and hard.
 */
export const attackMeetsDrm = (G: ImperialElegyState, power: Power, from: SpaceId, to: SpaceId): boolean => {
  if (botProfileOf(G) !== "rule34") return true;
  const drm = landAttackDrm(G, power, from, to);
  return drm !== null && drm >= 1;
};

/** Both printed attack guards: the 34.4.1 army-step bar and, for rule 34, the +1 DRM line. */
export const botAttackAllowed = (G: ImperialElegyState, power: Power, from: SpaceId, to: SpaceId): boolean =>
  attackWithinStrength(G, power, to) && attackMeetsDrm(G, power, from, to);

/**
 * B1's "Home Card Revealed" GE row: "GE will only declare war if they have armies
 * equal to their peacetime manpower limit and at least 1 reserve army."
 */
export const geMayDeclare = (G: ImperialElegyState): boolean => {
  const limits = recruitmentLimits(G, "GE");
  return limits.currentArmies >= limits.armyLimit && G.powers.GE.reserves.length >= 1;
};

/**
 * B2's FR row: "randomly select one adjacent power to attack".  Only player
 * powers are offered (a minor is not "a power" in the chart's sense), and only
 * one with a space a land-hop away from a FR army.  The die is state-keyed so the
 * same impulse always names the same target.
 */
const frRandomConquestTarget = (
  G: ImperialElegyState,
  candidates: readonly WarTargetCandidate[],
  ruleKey: string,
): WarTargetCandidate | null => {
  const distances = objectiveDistances(G, "FR");
  const adjacent = candidates.filter((candidate) =>
    candidate.aim === "conquest" && isPower(candidate.target)
    && (distances.get(candidate.objective) ?? Infinity) <= 1);
  if (adjacent.length === 0) return null;
  const pool = [...new Set(adjacent.map((candidate) => warTargetKey(candidate.target)))];
  const pick = pool[stableDie(`${ruleKey}|fr-target`, pool.length) - 1];
  return adjacent.find((candidate) => warTargetKey(candidate.target) === pick) ?? null;
};

/**
 * B2's GE row: "always attack two minors without allies if able".  The pair is
 * only *offered*: `declareWar`'s own gates (13.0/14.1, the two-power clause) are
 * the authority, so the candidate is probed on a clone and dropped when refused.
 */
const geSecondUnalignedMinor = (
  G: ImperialElegyState,
  power: Power,
  entitlement: WarDeclarationEntitlement,
  chosen: WarTargetCandidate,
): WarTarget | null => {
  for (const entry of declarationSecondTargets(G, power, entitlement, chosen, chosen.aim)) {
    // "without allies": the second target must be an unaligned minor, not a
    // player and not a minor reached through a player ally (13.4).
    if (isPower(entry.defender)) continue;
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    const objectives = [chosen.objective];
    const accepted = declareWarMove(
      probe,
      botProbeCtx(power),
      chosen.target,
      chosen.aim,
      objectives,
      entitlement.cp,
      {secondTarget: entry.target},
    ) !== "INVALID_MOVE";
    if (accepted) return entry.target;
  }
  return null;
};

export const homeDeclarationMove = (G: ImperialElegyState, power: Power): BotMove | null => {
  if (G.phase !== "action") return null;
  const entitlement = warDeclarationEntitlement(G, power);
  if (entitlement === null || G.war !== null) return null;
  if (power === "GE" && !geMayDeclare(G)) return null;
  const candidates = declarationTargetCandidates(G, power, entitlement)
    .filter((candidate) => withinDeclarationStrength(G, power, candidate.defender));
  if (candidates.length === 0) return null;
  // B2's per-power war-aim rows, then the generic preference: liberation or conquest,
  // which the printed text is written around (`ALL_WAR_AIMS` order otherwise puts
  // conquest first even for RU-9).
  const printed = printedWarAim(G, power);
  const preferred = printed === undefined
    ? candidates.find((candidate) => candidate.aim === "liberation")
      ?? candidates.find((candidate) => candidate.aim === "conquest")
      ?? candidates[0]
    : candidates.find((candidate) => candidate.aim === printed.aim
      && (printed.defender === undefined || candidate.defender === printed.defender))
      ?? candidates.find((candidate) => candidate.aim === printed.aim)
      ?? candidates.find((candidate) => candidate.aim === "liberation")
      ?? candidates.find((candidate) => candidate.aim === "conquest")
      ?? candidates[0];
  // 34.4.2: "Bots will always target the closest spaces.  If a bot has 0 industry they
  // will only target a single space, otherwise they will target two spaces" — by land-hop distance from the nearest army.
  const distances = objectiveDistances(G, power);
  // B2's FR row: "randomly select one adjacent power to attack; roll a die; on 1-3
  // FR targets 2 keys.  Use the BDIT to choose war aim(s)."  Rule 34 picks one of
  // the adjacent declarable players from a state-keyed die, then lets a second die
  // set the key count; the BDIT region breaks the objective tie.  Victoria keeps
  // the v2 p. 11 row (`declarationMove`'s `maxObjectivesFor`), so this is gated.
  const frRule = botProfileOf(G) === "rule34" && power === "FR" && preferred.aim === "conquest";
  const ruleKey = `${G.seed ?? ""}|${G.turn}|${power}|${entitlement.card}`;
  const chosen = (frRule && frRandomConquestTarget(G, candidates, ruleKey)) || preferred;
  const frRegion = frRule ? bditRegion("FR", stableDie(`${ruleKey}|fr-bdit`), "main") : null;
  const frRegionSpaces = frRegion === null ? null : spacesInBditRegion(frRegion);
  const group = candidates
    .filter((candidate) => candidate.aim === chosen.aim
      && warTargetKey(candidate.target) === warTargetKey(chosen.target))
    .sort((a, b) => (frRegionSpaces === null ? 0
      : Number(!frRegionSpaces.includes(a.objective)) - Number(!frRegionSpaces.includes(b.objective)))
      || (distances.get(a.objective) ?? Infinity) - (distances.get(b.objective) ?? Infinity)
      || a.objective.localeCompare(b.objective));
  const frKeys = frRule ? stableDie(`${ruleKey}|fr-keys`) : 0;
  const maxObjectives = Math.max(1, Math.min(
    G.powers[power].industry === 0 ? 1 : 2,
    frRule ? (frKeys <= 3 ? 2 : 1) : 2,
  ));
  const policy = warDeclarationPolicy(entitlement.card);
  const aimRules = {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
  };
  const objectives: SpaceId[] = [group[0].objective];
  for (const candidate of group.slice(1)) {
    if (objectives.length >= maxObjectives) break;
    const trial = [...objectives, candidate.objective];
    if (validateWarAim(G, power, chosen.defender, chosen.aim, trial, aimRules).ok) {
      objectives.push(candidate.objective);
    }
  }
  const args: unknown[] = [chosen.target, chosen.aim, objectives, entitlement.cp];
  // B2's GE row: "always attack two minors without allies if able".  Only Bismarck
  // prints the two-power clause, so the second target is offered here and the
  // engine's own `declareWar` probe decides whether the pair is legal (13.0/14.1).
  if (botProfileOf(G) === "rule34" && power === "GE") {
    const second = geSecondUnalignedMinor(G, power, entitlement, chosen);
    if (second !== null) args.push({secondTarget: second});
  }
  return {move: "declareWar", args};
};

// Action Phase — Priority 1

/**
 * B1 Priority 1, else null: 1. home card for its event† 2. attack rebels 3. the
 * BOT BOX always-play event 4. industrialize (auto marker) 5. GE builds armies
 * 6. UK builds dreadnoughts 7. any bot builds armies at WTT ≥ 3.
 */
export const priorityOne = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const p = G.powers[power];

  // 1. Play home card for its event (stability > 0 or card gives < 3 CP). †A card
  //    opens the impulse (CP spent after, 12.0); A040 British Trade's *unselected*
  //    home card must also be playable, since a home card in hand forbids passing.
  const playableHome = p.hand.find((id) => cardById(id).kind === "home") ?? null;
  const homeCard = p.selectedHomeCard !== null && p.hand.includes(p.selectedHomeCard)
    ? p.selectedHomeCard
    : playableHome;
  if (homeCard !== null && !impulseAlreadyUsed(G, power)) {
    const def = cardById(homeCard);
    const skipEvent = p.stability >= 6 && def.cp < 3;
    // The card may be one the engine refuses now (AU-8 needs The Dual Monarchy; a
    // declaration card needs a target), so the event and CP gates pick the mode.
    if (!skipEvent && eventPlayability(G, power, homeCard).ok) {
      return {move: "playCard", args: [homeCard, "event"]};
    }
    if (cpPlayProblem(G, power, homeCard) === undefined) {
      // Play for CP instead.
      return {move: "playCard", args: [homeCard, "cp"]};
    }
  }

  // 2. Attack rebels.
  const rebel = findRebelTarget(G, power);
  if (rebel !== null && G.cpRemaining >= 1) {
    const attackers = landUnitsIn(G, rebel.from).filter((u) => u.owner === power).map((u) => u.id);
    if (attackers.length > 0) {
      // Rule 18.0: every friendly land unit in the origin space fights; the move takes only the origin and the target.
      return {move: "landBattle", args: [rebel.from, rebel.space]};
    }
  }

  // 2b. The card's declaration is an obligation of this impulse: `pass` clears its
  // entitlement in `finishImpulse`, so a bot that never declares loses the effect.
  const declaration = homeDeclarationMove(G, power);
  if (declaration !== null) return declaration;

  // 3. Always-play event from the printed BOT BOX (B1 / 34.3.4).
  const boxEvent = botBoxEvent(G, power);
  if (boxEvent !== null) return boxEvent;

  // 4. Industrialize (auto-industry marker only): B1 prints that such bots
  //    industrialize with a 1 or 2 CP card (12.13/20.6). The old branch read
  //    `p.industryCard`, but `industrialize` refuses while that slot is filled.
  if (p.autoIndustry && p.industryCard === null && !impulseAlreadyUsed(G, power)) {
    const candidates = p.hand
      .filter((id) => {
        const def = cardById(id);
        return def.kind !== "home"
          && def.type !== "mandatory"
          && def.type !== "mandatoryResponse"
          && (def.cp === 1 || def.cp === 2);
      })
      .sort((a, b) => cardById(a).cp - cardById(b).cp);
    for (const cardId of candidates) {
      const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
      if (industrializeMove(probe, botProbeCtx(power), cardId) !== "INVALID_MOVE") {
        return {move: "industrialize", args: [cardId]};
      }
    }
  }

  // 5. GE special: build armies if able.
  if (power === "GE" && G.cpRemaining >= 1) {
    const space = botRecruitSpace(G, "GE");
    if (space !== null) {
      return {move: "recruit", args: [space, "army", 1, {}]};
    }
  }

  // 6. UK special: build dreadnoughts if able.
  if (power === "UK" && G.cpRemaining >= 3) {
    const unlocked = G.persistent.dreadnoughts === true || Boolean(p.flags.navalLimit);
    if (unlocked && hasCounterFor(G, power, "dreadnought")) {
      // 12.4 asks the same gate `constructFleet` enforces, so a colonial port on a
      // submap (Australia, Canada, India, South Africa) is never named.
      const ports = Object.values(SPACES)
        .filter((def) => fleetPlacementProblem(G, power, def.id) === null)
        .filter((def) => navalUnitsIn(G, def.id).length < PORT_NAVAL_LIMIT)
        .map((def) => def.id)
        .sort();
      // 34.3.1: "Bot naval units will be placed in a random port they control until that port has reached its stacking limit."
      if (ports.length > 0) {
        return {move: "constructFleet", args: [ports[botChoiceIndex(ctx, ports.length)], "dreadnought"]};
      }
    }
  }

  // 7. All bots: build armies if WTT ≥ 3.
  if (G.wtt >= 3 && G.cpRemaining >= 1) {
    const space = botRecruitSpace(G, power);
    if (space !== null) {
      return {move: "recruit", args: [space, "army", 1, {}]};
    }
  }

  return null;
};

// Action Phase — Priority 2 (die roll 1–6)

/** The first EF the power can move for the B1 priority-2 roll-1 step. */
export const movableEf = (G: ImperialElegyState, power: Power): string | null => {
  const unit = Object.values(G.units).find((entry) =>
    entry.owner === power && entry.kind === "expeditionary" && entry.steps > 0 && entry.space !== null);
  return unit ? unit.id : null;
};

/** B1 Priority 2 roll 1 step 2: build (preferred) or move an EF to a pacifiable space. */
export const botEfPacifyMove = (G: ImperialElegyState, power: Power): BotMove | null => {
  const existing = movableEf(G, power);
  // The chart's step reads "build or move an EF … and then attempt to pacify", so the
  // pacification has to stay affordable (AU and a pre-unification GE pay 2 CP, 33.4).
  const pacifyCost = pacificationCost(G, power).cost;
  const canBuild = G.cpRemaining >= 2 + pacifyCost && hasCounterFor(G, power, "expeditionary");
  const canMove = existing !== null && G.cpRemaining >= 1 + pacifyCost;
  if (!canBuild && !canMove) return null;
  const candidates = Object.values(SPACES)
    .filter((def) => def.region === "africa" || def.region === "asia" || def.submap === "africa" || def.submap === "asia")
    .map((def) => def.id);
  const accepted = (id: SpaceId, moveExisting: string | null): boolean => {
    // 12.10's destination gate: the EF target set also admits a friendly home
    // space whose marker was lost and refuses a naval box.
    if (!efDestinationAllowed(G, id, power)) return false;
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    const ctx = botProbeCtx(power);
    if (moveExisting === null) {
      if (buildEfMove(probe, ctx, id) === "INVALID_MOVE") return false;
    } else if (buildEfMove(probe, ctx, id, moveExisting) === "INVALID_MOVE") {
      return false;
    }
    return pacificationProblem(probe, power, id) === null;
  };
  // B1 says build instead of moving if able to do so and still pacify.
  if (canBuild) {
    for (const id of candidates) {
      if (accepted(id, null)) return {move: "buildEf", args: [id]};
    }
  }
  if (canMove) {
    for (const id of candidates) {
      if (accepted(id, existing!)) return {move: "buildEf", args: [id, existing!]};
    }
  }
  return null;
};

/** B1 Priority 2 roll 3-4 sub-result 1-3: build an affordable naval unit in a legal port. */
export const botNavalBuildMove = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const ports = Object.values(SPACES)
    .filter((def) => fleetPlacementProblem(G, power, def.id) === null)
    .filter((def) => navalUnitsIn(G, def.id).length < PORT_NAVAL_LIMIT)
    .map((def) => def.id)
    .sort();
  if (ports.length === 0) return null;
  const port = ports[botChoiceIndex(ctx, ports.length)];
  const choices: {kind: "squadron" | "dreadnought"; reduced: boolean}[] = [
    {kind: "squadron", reduced: false},
    {kind: "squadron", reduced: true},
    {kind: "dreadnought", reduced: false},
    {kind: "dreadnought", reduced: true},
  ];
  for (const choice of choices) {
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    if (constructFleetMove(probe, botProbeCtx(power), port, choice.kind, choice.reduced) === "INVALID_MOVE") continue;
    return choice.reduced
      ? {move: "constructFleet", args: [port, choice.kind, true]}
      : {move: "constructFleet", args: [port, choice.kind]};
  }
  return null;
};

/** Every space the automatic priority-2 band could pacify right now. */
export const botPacifyCandidates = (
  G: ImperialElegyState,
  power: Power,
  shouldPacify?: PacificationPolicy,
): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const [id, state] of Object.entries(G.spaces)) {
    if (!state.pacificationMarker && (state.pacification ?? 0) <= 0) continue;
    if (pacificationProblem(G, power, id) !== null) continue;
    if (shouldPacify && !shouldPacify(G, power, id)) continue;
    out.push(id);
  }
  return out;
};

/**
 * B1 Priority 2's printed modifiers: "AU bot; GE bot before unification: +1 DRM.
 * UK bot; FR bots not currently pacifying a space: -1 DRM."  They shift the
 * priority die (the BDIT die is a separate, unmodified roll), clamped to 1-6.
 */
export const priorityTwoModifier = (G: ImperialElegyState, power: Power, shouldPacify?: PacificationPolicy): number => {
  if (power === "AU") return 1;
  if (power === "GE" && G.powers.GE.unified !== true) return 1;
  if (power === "UK") return -1;
  if (power === "FR" && botPacifyCandidates(G, "FR", shouldPacify).length === 0) return -1;
  return 0;
};

/**
 * B1 prints one Priority 2 die per action impulse ("Roll a die to conduct
 * priority 2 actions"), so the face is held for the impulse instead of re-rolled
 * at every decision inside it (the old code rolled a fresh face each time, which
 * let the same impulse pacify on one decision and play an event on the next).
 * Derived from the state rather than stored in `G`: a bot is asked from an
 * immer-frozen client view, so it cannot write a flag itself.
 */
export const priorityTwoImpulseDie = (G: ImperialElegyState, power: Power): number => {
  // Test-only pin (see `pinImpulseDice`): a live bot never writes it, and the
  // private-flag redaction would hide it from its own view anyway.
  const pinned = Number(G.powers[power]?.flags?.botPriorityTwoFace ?? 0);
  if (pinned >= 1 && pinned <= 6) return pinned;
  const seed = `${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|${power}|${G.impulseCard ?? "-"}`;
  return stableDie(`${seed}|priority2`);
};

/** The BDIT die, separate and unmodified, also held for the impulse. */
export const bditImpulseDie = (G: ImperialElegyState, power: Power): number => {
  const pinned = Number(G.powers[power]?.flags?.botBditFace ?? 0);
  if (pinned >= 1 && pinned <= 6) return pinned;
  const seed = `${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|${power}|${G.impulseCard ?? "-"}`;
  return stableDie(`${seed}|bdit`);
};

/**
 * Pin the impulse's two PAC dice, for tests and fixtures only.  The B1 row means
 * one die per impulse, so a test that wants a specific row must pin it rather
 * than feed `ctx.random` (which no longer reaches Priority 2).
 */
export const pinImpulseDice = (
  G: ImperialElegyState,
  power: Power,
  dice: {priorityTwo?: number; bdit?: number},
): void => {
  const p = G.powers[power];
  if (dice.priorityTwo !== undefined) p.flags.botPriorityTwoFace = dice.priorityTwo;
  if (dice.bdit !== undefined) p.flags.botBditFace = dice.bdit;
};

/** The priority-2 row after the printed DRMs (1-6). */
export const priorityTwoRow = (G: ImperialElegyState, power: Power, shouldPacify?: PacificationPolicy): number =>
  Math.max(1, Math.min(6, priorityTwoImpulseDie(G, power) + priorityTwoModifier(G, power, shouldPacify)));

/**
 * B1 Priority 2, by die roll: 1 influence/EF then pacify, 2 minor alliance then
 * diplomacy, 3-4 armies then a sub-die (naval/fort/EC), 5-6 event.
 */
export const priorityTwo = (
  G: ImperialElegyState,
  power: Power,
  roll: number,
  bdtDie: number,
  ctx: Ctx,
  shouldPacify?: PacificationPolicy,
): BotMove | null => {
  const p = G.powers[power];
  const mainRegion = bditRegion(power, bdtDie, "main");
  const subRegion = bditRegion(power, bdtDie, "submap");

  // 34.3.2: "unless a 5 or 6 is rolled, a bot will automatically spend 1 CP to pacify
  // a space if able" — a land unit in a space with a pacification marker. B1 adds
  // that a bot's attempt at a marker with value ≥ 1 always succeeds.  The price is
  // the engine's, not a constant: 33.4 Continental Power (AU) and 33.1 Continental
  // Focus (GE before unification) make it 2 CP, and naming a 1 CP play there is a
  // refused move the driver can only escape by passing.
  const pacifyCost = pacificationCost(G, power).cost;
  if (roll >= 1 && roll <= 4 && G.cpRemaining >= pacifyCost) {
    const target = botPacifyCandidates(G, power, shouldPacify)[0];
    if (target !== undefined) {
      const value = G.spaces[target].pacification ?? 0;
      return value >= 1 ? {move: "pacify", args: [target, true]} : {move: "pacify", args: [target]};
    }
  }

  if (roll === 1) {
    // Step 1: place influence in Asia/Africa per the BDIT Submaps block
    // (12.5.1/12.5.3 print "once per impulse", enforced by `alreadyInfluenced`).
    if (!p.flags.alreadyInfluenced && subRegion !== null) {
      const target = influenceTarget(G, power, subRegion, ctx);
      if (target !== null && G.cpRemaining >= 1) {
        return {move: "placeInfluence", args: [target]};
      }
    }
    // Step 2: build or move EF to a pacifiable space, then attempt to pacify.
    const ef = botEfPacifyMove(G, power);
    if (ef !== null) return ef;
  }

  if (roll === 2) {
    // B2's Balkans footnote: "OT will always diplomacy/ally Egypt if able."  It sits
    // outside the die's region, so it comes before the generic alliance/diplomacy steps.
    if (power === "OT" && G.spaces.egypt !== undefined) {
      if (G.cpRemaining >= botAllianceCost(G, power) && minorAllianceTargets(G, "OT", ["egypt"]).length > 0) {
        return {move: "minorAlliance", args: ["egypt"]};
      }
      if (G.cpRemaining >= 1 && !p.flags.alreadyInfluenced
        && diplomacyPlacementProblem(G, "egypt", "OT") === null) {
        return {move: "placeDiplomacy", args: ["egypt"]};
      }
    }
    // Gain an alliance with a minor power if able; B1's bot cost is 2 CP.
    if (G.cpRemaining >= botAllianceCost(G, power)) {
      const minor = minorAllianceTarget(G, power, null, ctx);
      if (minor !== null) {
        return {move: "minorAlliance", args: [minor]};
      }
    }
    // Diplomacy placement on the main map per the BDIT Main Map block (1 CP).
    if (G.cpRemaining >= 1 && !p.flags.alreadyInfluenced && mainRegion !== null) {
      const dipTarget = diplomacyTarget(G, power, mainRegion, ctx);
      if (dipTarget !== null) {
        return {move: "placeDiplomacy", args: [dipTarget]};
      }
    }
    // "then place and remove (in that order) diplomacy on the main map": once this
    // impulse's placement is spent, the follow-up removal (12.6, 1 CP) follows the
    // same BDIT region and prefers a marker older than this impulse's own, so the
    // printed two steps are not merely an undo of one another.
    if (G.cpRemaining >= 1 && p.flags.alreadyInfluenced && mainRegion !== null) {
      const target = diplomacyRemovalTarget(G, power, mainRegion, ctx);
      if (target !== null) return {move: "removeInfluence", args: [target]};
    }
  }

  if (roll >= 3 && roll <= 4) {
    // Build armies (standing before reserves), THEN roll a die for the follow-up.
    if (G.cpRemaining >= 1) {
      const space = botRecruitSpace(G, power);
      if (space !== null) {
        return {move: "recruit", args: [space, "army", 1, {}]};
      }
    }
    if (G.cpRemaining >= 1) {
      // Probe the move on a copy: re-deriving its gates here drifts. The probe must be
      // seated (`botProbeCtx`) or `requireActive` refuses it first.
      const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
      const accepted = recruitMove(probe, botProbeCtx(power), null, "reserveArmy", 1, {}) !== "INVALID_MOVE";
      if (accepted) return {move: "recruit", args: [null, "reserveArmy", 1, {}]};
    }
    // The chart says the UK bot treats this sub-result as a 1 when it has max armies.
    const ukMaxArmies = power === "UK" && botRecruitSpace(G, "UK") === null;
    const subRoll = roll2d6(ctx);
    const result = ukMaxArmies && subRoll >= 4 ? 1 : subRoll;
    if (result <= 3) {
      const naval = botNavalBuildMove(G, power, ctx);
      if (naval !== null) return naval;
    } else if (result <= 5) {
      if (G.cpRemaining >= 1) {
        const space = botFortSpace(G, power);
        if (space !== null) return {move: "buildFort", args: [space]};
      }
    } else if (G.cpRemaining >= 2 && hasCounterFor(G, power, "eliteCorps")) {
      // 33.6/12.2 require a space the power may *build* in (home space or
      // LoC, counter pool, printed EC ceiling), which `canRecruitIn` is the gate for.
      for (const [id] of Object.entries(SPACES)) {
        const armies = landUnitsIn(G, id).filter((u) => u.owner === power && isArmyKind(u.kind));
        if (armies.length === 0) continue;
        if (!canRecruitIn(G, power, id, "eliteCorps").allowed) continue;
        return {move: "recruit", args: [id, "eliteCorps", 2, {}]};
      }
    }
  }

  // 5-6 — play a card for its event: `playCard` allows one per impulse (12.0), and
  // `eventPlayability` filters refused cards; `worthPlayingForEvent` enforces 34.5.
  if (roll >= 5 && roll <= 6 && !impulseAlreadyUsed(G, power)) {
    const eventCard = priorityTwoEventCard(G, power);
    if (eventCard !== null) return {move: "playCard", args: [eventCard, "event"]};
  }

  return null;
};

// Excess CP spending

/** B1 excess CP: build armies first, then spend on BMPIT influence. */
export const excessCp = (G: ImperialElegyState, power: Power): BotMove | null => {
  if (G.cpRemaining <= 0) return null;

  // Build armies first.
  const space = botRecruitSpace(G, power);
  if (space !== null) {
    return {move: "recruit", args: [space, "army", 1, {}]};
  }

  // B1's BMPIT line: "Italy — if doubles are rolled the bot will influence Italy
  // if able."  "If able" is the printed 22.2 grant (2 free CP that may only go to
  // Italy's own column, `placeItalyMpit`); a bot without it uses its normal row.
  const [col, row] = alliedBmpitDice(G, power);
  if (col === row && italyMpitGrantLive(G, power)) {
    return {move: "placeItalyMpit", args: [bmpitTarget(col, row).track]};
  }
  // Then BMPIT (`placeInfluence` is the map marker; the track moves with
  // `placeMpit`). 34.3: "Bots will always spend all their CP to influence a single
  // power. Exception: Neutral bots may split their CP".  The printed B1 neutral
  // note splits the influence between the bot itself and the other power, with
  // the odd CP going to the bot: parity alternates the two recipients while the
  // remaining CP is spent.
  if (G.powers[power]?.alliance === "neutral") {
    const target = neutralBmpitTarget(G, power);
    return {
      move: "placeMpit",
      args: [G.cpRemaining % 2 === 1 ? power : target.power, target.track],
    };
  }
  const target = alliedBmpitTargetLegal(G, power);
  return {move: "placeMpit", args: [target.power, target.track]};
};

/** 22.2: this power still holds an unspent free CP for Italy's own MPIT column this turn. */
export const italyMpitGrantLive = (G: ImperialElegyState, power: Power): boolean =>
  G.flags.italyUnificationMpitCpPower === power
  && Number(G.flags.italyUnificationMpitCpTurn ?? -1) === G.turn
  && Number(G.flags.italyUnificationMpitCp ?? 0) > 0;

/** A fort site: a controlled European home key, no fort there or this decade, under the three-fort cap. */
export const botFortSpace = (G: ImperialElegyState, power: Power): SpaceId | null => {
  const forts = Object.values(G.spaces).filter((s) => s.fort?.power === power).length;
  if (forts >= 3) return null;
  for (const id of orderedHomeSpaces(G, power)) {
    const def = SPACES[id];
    if (!def || def.home !== power) continue;
    // 12.12/errata: forts are built on the main map (the bot's home keys are).
    if (def.submap !== "main") continue;
    if (!ownsKey(G, id, power)) continue;
    if (G.spaces[id]?.fort) continue;
    if (G.powers[power].flags[`fort_${id}`]) continue;
    return id;
  }
  return null;
};

/** A legal 15.2.3 / 5.5.3 deploy space: main-map land the power holds, LoC, room. */
export const botDeploySpace = (G: ImperialElegyState, power: Power): SpaceId | null => {
  for (const [id, def] of Object.entries(SPACES)) {
    if (def.submap !== "main") continue;
    const state = G.spaces[id];
    if (!state) continue;
    if (state.control !== power && state.occupiedBy !== power) continue;
    if (!hasLoc(G, power, id, {landOnly: true})) continue;
    // 5.5.3's cap is the engine's own `landStackingLimit`, not a constant: a
    // hardcoded 3 would name a full space the move refuses.
    if (landUnitsIn(G, id).filter((u) => isArmyKind(u.kind)).length >= landStackingLimit(id)) continue;
    return id;
  }
  return null;
};

/** A home key 27.5.2 allows a draft into; the engine owns eligibility. */
export const botDraftSpace = (G: ImperialElegyState, power: Power): SpaceId | null =>
  gwDraftSpaces(G, power).find((space) => gwDraftProblem(G, power, space) === null) ?? null;

// Wartime action priorities (B2)

/**
 * 8.2 / 14.2: the box a bot defender takes when both chits are neutral. The printed
 * default is Triple Entente first (the 8.6 tie default); a full Entente, or an
 * attacker already on that side, sends it to Triple Alliance. `null` when neither
 * side can take the chit, which leaves the documented engine default.
 */
export const botAllianceShiftSide = (
  G: ImperialElegyState,
  attacker: Power,
  defender: Power,
): "te" | "ta" | null => {
  // 8.1.2: a chit cannot enter the attacker's box, so that side is never offered.
  const attackerSide = sideOfAllianceBox(G.powers[attacker].alliance);
  const sides: ("te" | "ta")[] = attackerSide === "te" ? ["ta"] : attackerSide === "ta" ? ["te"] : ["te", "ta"];
  return sides.find((side) => canJoinAlliance(G, defender, side)) ?? null;
};

/**
 * Wartime Priority 1 (B2): attack/enter an enemy capital, protect a threatened one,
 * deploy reserves when undeployed > 1, else pass at budget ≤ 2 against a richer foe.
 */
export const wartimePriorityOne = (G: ImperialElegyState, power: Power): BotMove | null => {
  const war = G.war;
  if (!war) return null;
  const budget = cpBudgetFor(G, power);

  // 13.2: only the attacker chooses the aim before the alliance step opens.  The
  // declaration already validated the aim, so the printed move is to confirm it;
  // `chooseWarAim` accepts the recorded aim even if an objective has since moved.
  if (war.status === "warAim") {
    return power === war.attacker
      ? {move: "chooseWarAim", args: [war.warAim]}
      : null;
  }

  // 14.0/14.3: resolve alliances and the defender's setup before the attacker
  // starts maneuver. The maneuver actions are legal only from `maneuver`.
  if (war.status === "alliance") {
    // 34.4.3: "Bots will always play their top card, unless it's their home card...
    // If a mandatory event is drawn, draw another card and use that one instead."
    // The hand order is the pile: skipped cards stay in hand.
    const defending = power === war.defender || war.defenderAllies.includes(power);
    const alreadyPlayed = (war.defenderBudgetCards ?? []).some((entry) => entry.power === power);
    if (defending && !alreadyPlayed) {
      const legal = warBudgetCardIds(G, power);
      const top = G.powers[power].hand[0];
      // The printed order is the pile: a home card or a mandatory event goes back
      // to the deck and the next card funds the budget (B2 "Bot War Budget").  It
      // is only offered while another legal card exists — the move refuses one
      // that would leave the budget step with nothing to play — and only on a
      // seat the engine actually marks as a bot, since the move refuses a human's
      // pile (a harness can run a policy over human seats).
      const botSeat = isBotPower(G, power) || G.powers[power]?.flags?.isBot === true;
      if (botSeat && top !== undefined && isCardId(top) && legal.some((id) => id !== top)) {
        const def = cardById(top);
        if (def.kind === "home" || def.type === "mandatory") {
          return {move: "setAsideWarBudgetCard", args: [top]};
        }
      }
      const card = legal.find((cardId) => cardById(cardId).kind !== "home");
      if (card !== undefined) return {move: "playWarBudgetCard", args: [card]};
    }
    // 14.0 / 34.4.4: "Bots will always call allies." A primary belligerent calls
    // every eligible ally before maneuver; the consent is the 34.4.4 pending.
    if (war.status === "alliance" && (power === war.attacker || power === war.defender)) {
      for (const ally of POWERS) {
        if (ally === power || (war.refusedAllies ?? []).includes(ally)) continue;
        const call = allyCallEligibility(G, war, power, ally, {
          truceWith: truceRivals(G, ally),
          statusQuo: power === "UK" && war.defender === "UK",
        });
        if (call.ok) return {move: "callWarAlly", args: [ally]};
      }
    }
    if (war.status === "alliance" && power === war.defender && war.defenderSetupDone === false) {
      // 12.17.2: the mandatory 14.2 shift comes before the setup closes. The player
      // defender answers it (8.2 default: Triple Entente first, else the free side);
      // refusing here would burn the driver's retries and escape.
      if (war.defenderShift?.choice === true) {
        const side = botAllianceShiftSide(G, war.attacker, war.defender);
        if (side !== null) return {move: "chooseAllianceShift", args: [side]};
      }
      return {move: "finishWarDefenseSetup"};
    }
    return power === war.attacker && (!isPower(war.defender) || war.defenderSetupDone !== false)
      ? {move: "startWarManeuver"}
      : null;
  }
  // A war recorded as won (15.5 surrender, or the 16.2 chooser still running)
  // is finished by the settlement move; passing is not an option there.
  if (war.status === "victory") return {move: "resolveWar"};
  // 15.5: a fallen primary capital ends the maneuver step at once.
  if (war.status === "maneuver" && warCapitalFallen(G, war)) return {move: "resolveWar"};
  // 4.4: only the impulse holder acts; every other belligerent waits for its
  // turn instead of sending a move the engine now refuses.
  if (!holdsWarImpulse(G, power)) return null;
  if (G.powers[power].flags.warCpSpentThisImpulse === true) return {move: "passWarMove"};
  const armyOwner = G.flags.italyImpulse === true ? "IT" : power;
  // Attack enemy capital if adjacent.  The capital is the one the engine prints
  // (`capitalOf`, which moves OT to Ankara after the Second Rome), not any space
  // whose type is "capital": the old filter also matched the attacker's own or
  // an uninvolved power's capital.
  const enemyPowers = [...war.attackerAllies, war.attacker, ...war.defenderAllies, war.defender]
    .filter((p) => p !== power);
  /** Capitals that clear the army-step bar but fail rule 34's +1 DRM line: only 27.1/15.0's must-act may use them. */
  let underDrm: {from: SpaceId; to: SpaceId} | null = null;
  for (const enemy of enemyPowers) {
    // War allies can name a minor power; only the six great powers have a `G.powers` entry (and a capital to attack).
    const def = G.powers[enemy];
    if (!def || def.eliminated) continue;
    const capital = capitalOf(G, enemy);
    // Look for adjacent space with our armies.
    for (const nId of neighboursOf(capital)) {
      const ourUnits = landUnitsIn(G, nId).filter((u) => u.owner === armyOwner);
      // The capital's ports are neighbours, and it is only an enemy while its owner
      // is at war with us: both settled by the move's own gate.  B2's two attack
      // guards are the army-step bar and rule 34's "+1 DRM or greater".
      if (ourUnits.length === 0 || budget < 1 || !legalLandBattle(G, power, nId, capital)) continue;
      if (botAttackAllowed(G, power, nId, capital)) {
        // `landBattle` takes only (from, to): the whole force in `nId` fights.
        return {move: "landBattle", args: [nId, capital]};
      }
      if (underDrm === null && attackWithinStrength(G, power, capital)) {
        underDrm = {from: nId, to: capital};
      }
    }
  }

  // Protect a threatened capital (B2 Priority 1's second row): enemy land next to
  // it — our own capital, or an ally's we can reach — is answered by a march one
  // step toward it, ahead of reserve deployment.
  if (armyOwner !== "IT" && budget >= 1) {
    const protect = wartimeCapitalDefense(G, power);
    if (protect !== null) return protect;
  }

  // Deploy reserves if > 1 undeployed.
  if (armyOwner !== "IT" && G.powers[power].reserves.length > 1 && budget >= 1) {
    const space = botDeploySpace(G, power);
    if (space !== null) {
      return {move: "deployReserves", args: [space]};
    }
  }

  // 27.1/15.0: a budget over 2 (or an unspent card action) forbids passing, so the
  // only legal move is an action.  Rule 34's "+1 DRM" line is an attack preference,
  // not a pass condition, so with no in-DRM target the bot still fights one it can.
  if (underDrm !== null && !canPassWarImpulse(G, power, war)) {
    return {move: "landBattle", args: [underDrm.from, underDrm.to]};
  }

  // Pass if conditions are met.  The engine's own gate decides whether the pass
  // will land: 15.0 blocks it while the printed budget (not the remaining CP) is
  // over 2 and the impulse has spent nothing, so asking `canPassWarImpulse` here
  // keeps the two from disagreeing.
  if (budget <= 2 && canPassWarImpulse(G, power, war)) {
    const opponentMaxBudget = Math.max(
      ...enemyPowers.map((p) => cpBudgetFor(G, p)),
    );
    if (opponentMaxBudget > budget) {
      return {move: "passWarMove"};
    }
  }

  return null;
};

/**
 * B2 wartime Priority 2 — "Attack/defend war goals" (the chart's "Attack*"
 * footnote is a marker, not part of the name).
 *
 * The printed row lives under the wartime/great-war priorities: a bot fights for
 * the spaces the war aims named.  Here that means every land battle the bot may
 * begin next to a still-unwon aim (within B2's army-step guard), else a march or
 * rail that brings a commanded army one hop closer to the nearest one.  A
 * defender also protects its capital when enemy land stands next to it.
 *
 * Without this row the printed bot only attacked an adjacent enemy capital and
 * otherwise passed as soon as its budget allowed, so a bot-vs-bot war almost
 * always settled as a white peace at the all-passed boundary (16.1.5).
 */
export const wartimePriorityTwo = (G: ImperialElegyState, power: Power): BotMove | null => {
  const war = G.war;
  if (!war || war.status !== "maneuver" || G.gw?.active) return null;
  // 15.4.1: an Italian wartime impulse moves Italian units only; its commander's other rows wait.
  if (G.flags.italyImpulse === true) return null;
  if (!holdsWarImpulse(G, power)) return null;
  if (G.powers[power].flags.warCpSpentThisImpulse === true) return null;
  if (cpBudgetFor(G, power) < 1) return null;
  const side = limitedWarSide(war, power);
  if (side === null) return null;

  // The aims this side still owes: the attacker takes objectives it does not hold,
  // and the defender answers where the attacker has not yet taken them (15.3 keeps
  // the defender's control marker, so "held by the defender" alone is the whole war).
  const targets: SpaceId[] = [];
  for (const space of war.objectives) {
    if (!spaceHeldBySide(G, war, space, "attacker")) targets.push(space);
  }
  // B2 "protect threatened capital": enemy land next to the defender's capital makes it an aim too.
  if (side === "defender" && isPower(war.defender)) {
    const capital = capitalOf(G, war.defender);
    const threatened = neighboursOf(capital).some((space) =>
      landUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner)));
    if (threatened && !targets.includes(capital)) targets.push(capital);
  }
  if (targets.length === 0) return null;
  const distances = landDistancesFrom(G, targets);

  const battle = wartimeObjectiveBattle(G, power, side, targets, distances);
  if (battle !== null) return battle;
  return wartimeObjectiveMarch(G, power, distances);
};

/**
 * The land battle B2's war-goals row picks: adjacent to an aim, through both printed
 * attack guards (the 4-step bar and rule 34's "+1 DRM"), nearest first.  A battle
 * that only clears the army-step bar is kept as the must-act fallback: 27.1/15.0
 * forbids passing with a budget over 2, so with no in-DRM target the bot still fights.
 */
const wartimeObjectiveBattle = (
  G: ImperialElegyState,
  power: Power,
  side: "attacker" | "defender",
  targets: readonly SpaceId[],
  distances: Map<SpaceId, number>,
): BotMove | null => {
  const candidates: {from: SpaceId; to: SpaceId; rank: number}[] = [];
  const underDrm: {from: SpaceId; to: SpaceId; rank: number}[] = [];
  for (const unit of Object.values(G.units)) {
    if (!unit.space || unit.naval || unit.steps <= 0) continue;
    if (!commandsLandUnit(G, power, unit)) continue;
    const from = unit.space as SpaceId;
    for (const to of neighboursOf(from)) {
      if (isNavalBox(to)) continue;
      if (!legalLandBattle(G, power, from, to)) continue;
      // B2: "Bots will never attack an enemy that has ≥4 army steps more than them."
      if (!attackWithinStrength(G, power, to)) continue;
      // The defender fights only where its aims are at stake, not every border skirmish.
      if (side === "defender" && !targets.includes(to) &&
          !neighboursOf(to).some((space) => targets.includes(space))) continue;
      const rank = targets.includes(to) ? 0 : (distances.get(to) ?? Infinity);
      if (attackMeetsDrm(G, power, from, to)) candidates.push({from, to, rank});
      else underDrm.push({from, to, rank});
    }
  }
  const byRank = (a: {from: SpaceId; to: SpaceId; rank: number}, b: {from: SpaceId; to: SpaceId; rank: number}): number =>
    a.rank - b.rank || a.from.localeCompare(b.from) || a.to.localeCompare(b.to);
  candidates.sort(byRank);
  underDrm.sort(byRank);
  const pick = candidates[0] ?? (canPassWarImpulse(G, power) ? undefined : underDrm[0]);
  return pick === undefined ? null : {move: "landBattle", args: [pick.from, pick.to]};
};

/** One commanded army's step toward the nearest aim: march or rail onto a closer space. */
const wartimeObjectiveMarch = (
  G: ImperialElegyState,
  power: Power,
  distances: Map<SpaceId, number>,
): BotMove | null => {
  let best: {unitId: string; to: SpaceId; improvement: number} | null = null;
  // Rail probes walk the friendly network, so each unit tests only its nearest few destinations.
  const PROBES_PER_UNIT = 12;
  for (const unit of Object.values(G.units)) {
    if (!unit.space || unit.naval || unit.steps <= 0) continue;
    if (!commandsLandUnit(G, power, unit)) continue;
    if (unit.flags?.deployedThisImpulse === true) continue;
    if (typeof unit.flags?.gwEntryLockPower === "string") continue;
    if (G.war?.movement?.unitIds.includes(unit.id)) continue;
    const from = unit.space as SpaceId;
    const here = distances.get(from) ?? Infinity;
    // A unit already standing on an aim has nothing closer to walk to.
    if (here === 0) continue;
    const next = neighboursOf(from)
      .filter((to) => {
        if (isNavalBox(to) || !G.spaces[to]) return false;
        if ((distances.get(to) ?? Infinity) >= here) return false;
        // 5.5.3: the move refuses an overstacked destination and `planWartimeLandMove` only knows distance and network.
        return movementEndProblem(G, to, [unit]) === null;
      })
      .sort((a, b) => (distances.get(a) ?? Infinity) - (distances.get(b) ?? Infinity) || a.localeCompare(b))
      .slice(0, PROBES_PER_UNIT);
    for (const to of next) {
      if (!planWartimeLandMove(G, power, unit.id, to).ok) continue;
      const improvement = here - (distances.get(to) ?? Infinity);
      if (best === null || improvement > best.improvement
        || (improvement === best.improvement && unit.id.localeCompare(best.unitId) < 0)) {
        best = {unitId: unit.id, to, improvement};
      }
      break;
    }
  }
  return best === null ? null : {move: "redeploy", args: [best.unitId, best.to]};
};

/**
 * B2 wartime Priority 1's "protect threatened capital": when enemy land stands
 * next to the bot's (or an ally's) capital, one commanded army marches a step
 * closer to it.  Only the capital under threat is defended, so the row does not
 * preempt the war-goals or naval attacks on other borders.
 */
export const wartimeCapitalDefense = (G: ImperialElegyState, power: Power): BotMove | null => {
  const war = G.war;
  if (!war || war.status !== "maneuver" || G.gw?.active) return null;
  if (G.flags.italyImpulse === true) return null;
  const side = limitedWarSide(war, power);
  if (side === null) return null;
  // The capital to protect: the bot's own, plus an ally's whose fall would hurt.
  const candidates: SpaceId[] = [];
  if (G.powers[power]?.eliminated !== true) candidates.push(capitalOf(G, power));
  for (const ally of side === "attacker" ? war.attackerAllies : war.defenderAllies) {
    if (isPower(ally) && G.powers[ally]?.eliminated !== true) candidates.push(capitalOf(G, ally));
  }
  const threatened = candidates.filter((capital) =>
    neighboursOf(capital).some((space) => landUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner))));
  if (threatened.length === 0) return null;
  // No defence needed if our land already stands on each threatened capital.
  const undefended = threatened.filter((capital) =>
    !landUnitsIn(G, capital).some((unit) => commandsLandUnit(G, power, unit)));
  if (undefended.length === 0) return null;
  const distances = landDistancesFrom(G, undefended);
  return wartimeObjectiveMarch(G, power, distances);
};

/** 15.0: passing needs budget ≤ 2, so a bot with no Priority action must spend it: reserves, then a march/rail. */
export const wartimeRequiredAction = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove | null => {
  if (G.war?.status !== "maneuver" || !holdsWarImpulse(G, power)) return null;
  if (G.powers[power].flags.warCpSpentThisImpulse === true) return null;
  if (cpBudgetFor(G, power) <= 2) return null;
  if (G.powers[power].reserves.length > 0) {
    const space = botDeploySpace(G, power);
    if (space !== null) return {move: "deployReserves", args: [space]};
  }
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== power || unit.naval || !unit.space || unit.steps <= 0) continue;
    for (const to of neighboursOf(unit.space)) {
      // 5.5.3: the move refuses an overstacked destination and `planWartimeLandMove` only knows distance and network.
      if (movementEndProblem(G, to, [unit]) !== null) continue;
      const plan = planWartimeLandMove(G, power, unit.id, to);
      if (plan.ok) return {move: "redeploy", args: [unit.id, to]};
    }
  }
  return null;
};

// Wartime naval row (15.2.1 / 19.0 / 19.1 / 19.10)

/** FP of the ships named, for the bot's strength guard (B2's 34.4.1 spirit applied to fleets). */
export const navalAttackWithinStrength = (
  G: ImperialElegyState,
  power: Power,
  to: SpaceId,
  attackerUnitIds: readonly string[],
): boolean => {
  const ours = attackerUnitIds
    .map((id) => G.units[id])
    .filter((unit) => unit !== undefined && unit.naval && unit.steps > 0);
  const theirs = navalUnitsIn(G, to).filter((unit) => hostileOwner(G, power, unit.owner));
  const theirFp = theirs.reduce((sum, unit) => sum + unitFp(unit), 0);
  const ourFp = ours.reduce((sum, unit) => sum + unitFp(unit), 0);
  // B2 prints a 4-army-step margin for land; the same margin keeps an outnumbered
  // bot fleet from feeding a decisive battle.
  return theirFp - ourFp < 4;
};

export interface NavalTarget {
  /** The space holding the enemy fleet. */
  to: SpaceId;
  /** The bot's own space it sails from. */
  from: SpaceId;
}

/**
 * The ships a 19.0 attack from `from` to `to` sends. A naval box takes the whole
 * stack; 5.5.4 caps an attack on a port at four ships, so the strongest four go.
 */
const navalAttackUnitIds = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): string[] => {
  const ships = navalUnitsIn(G, from)
    .filter((unit) => unit.owner === power || commandsAlliedMinor(G, power, unit.owner));
  if (isNavalBox(to) || ships.length <= PORT_NAVAL_LIMIT) return ships.map((unit) => unit.id);
  return [...ships]
    .sort((a, b) => unitFp(b) - unitFp(a))
    .slice(0, PORT_NAVAL_LIMIT)
    .map((unit) => unit.id);
};

/** Every enemy fleet the bot could reach or already faces in one naval action, nearest first. */
export const navalContactTargets = (G: ImperialElegyState, power: Power): NavalTarget[] => {
  const targets: NavalTarget[] = [];
  // Every ship of one box shares the same answer, so key the pairs: a box of four
  // squadrons must not offer the same battle four times.
  const seen = new Set<string>();
  for (const unit of Object.values(G.units)) {
    if (!unit.naval || unit.steps <= 0 || !unit.space) continue;
    if (unit.owner !== power && !commandsAlliedMinor(G, power, unit.owner)) continue;
    const from = unit.space;
    // 19.0: enemy ships in an adjacent box are a contact battle; ending the move in
    // their space is the same battle, so both rows are one answer here.
    for (const to of neighboursOf(from)) {
      if (seen.has(`${from}|${to}`)) continue;
      if (!G.spaces[to]) continue;
      const enemies = navalUnitsIn(G, to).filter((other) => hostileOwner(G, power, other.owner));
      if (enemies.length === 0) continue;
      // 5.5.4: a port attack sends at most four ships; the guard reads exactly the
      // ships the move would commit, not the whole stack behind them.
      const stack = navalAttackUnitIds(G, power, from, to);
      if (!navalAttackWithinStrength(G, power, to, stack)) continue;
      const plan = planNavalMove(G, power, from, to, {allowEnemyDestination: true});
      if (!plan.ok || plan.cost < 1) continue;
      seen.add(`${from}|${to}`);
      targets.push({to, from});
    }
  }
  return targets;
};

/** p. 19.10: two armies plus an escort staged in a box next to an enemy port — the assault itself, when it is legal now. */
export const wartimeAmphibiousTarget = (G: ImperialElegyState, power: Power): BotMove | null => {
  for (const box of Object.keys(G.spaces)) {
    if (!isNavalBox(box)) continue;
    const armies = landUnitsIn(G, box)
      .filter((unit) => unit.owner === power && isArmyKind(unit.kind) && unit.steps > 0)
      .slice(0, 2);
    if (armies.length === 0) continue;
    if (!navalUnitsIn(G, box).some((unit) => unit.owner === power)) continue;
    for (const port of Object.keys(SPACES)) {
      if (!portBoxes(port).includes(box)) continue;
      const ids = armies.map((unit) => unit.id);
      const check = amphibiousAssaultCheck(G, power, box, port, ids);
      if (!check.ok) continue;
      return {move: "amphibiousAssault", args: [box, port, ids]};
    }
  }
  return null;
};

/** 12.3 + 19.10: sail an army from its friendly port into the adjacent box it would assault from, so a later impulse can land it. */
export const wartimeAssaultStaging = (G: ImperialElegyState, power: Power): BotMove | null => {
  for (const army of Object.values(G.units)) {
    if (army.owner !== power || army.naval || !isArmyKind(army.kind) || army.steps <= 0 || !army.space) continue;
    if (army.flags?.deployedThisImpulse === true) continue;
    const from = army.space;
    if (isNavalBox(from)) continue;
    const boxes = portBoxes(from);
    if (boxes.length === 0) continue;
    for (const box of boxes) {
      // The box must touch an enemy port, or staging there is pointless.
      const enemyPort = Object.keys(SPACES).some((port) =>
        portBoxes(port).includes(box) && spaceHostileTo(G, power, port));
      if (!enemyPort) continue;
      // Already staged armies in the box would be the assault's job, not a second transport.
      if (landUnitsIn(G, box).some((unit) => unit.owner === power && isArmyKind(unit.kind) && unit.steps > 0)) continue;
      // The army rides with a fleet from its own port; no escort is needed by 12.3, but
      // taking one keeps the stack together and makes 19.10's escort count real.
      const fleet = navalUnitsIn(G, from)
        .filter((unit) => unit.owner === power && unit.steps > 0)
        .slice(0, 1)
        .map((unit) => unit.id);
      const check = navalTransportCheck(G, power, army.id, fleet, box);
      if (!check.ok) continue;
      return {move: "navalTransport", args: [army.id, fleet, box]};
    }
  }
  return null;
};

/**
 * The wartime naval row.  The printed B2 charts put naval movement on the same
 * "Attack*" footing as the land rows, and 19.1/19.10 are actions the bot must
 * actually attempt; without this row the Rule 34 bot only deployed and passed,
 * so a limited war fought by bots never resolved a sea battle.
 *
 * Order: assault a legal enemy port, fight a contacted fleet, sail toward the
 * nearest enemy fleet, else stage the next assault.  Every answer is checked with
 * the move's own gate, so a bot never names a refused move.
 */
export const wartimeNavalOrders = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const war = G.war;
  if (!war || war.status !== "maneuver" || G.gw?.active) return null;
  if (G.flags.italyImpulse === true) return null;
  if (!holdsWarImpulse(G, power)) return null;
  if (G.powers[power].flags.warCpSpentThisImpulse === true) return null;
  if (cpBudgetFor(G, power) < 1) return null;

  const assault = wartimeAmphibiousTarget(G, power);
  if (assault !== null) return assault;

  const contacts = navalContactTargets(G, power);
  if (contacts.length > 0) {
    // 34.3: the PAC prints no order among equally good targets, so roll.
    const pick = contacts[botChoiceIndex(ctx, contacts.length)];
    return {move: "navalBattle", args: [pick.from, pick.to]};
  }

  // No contact: sail one hop toward the nearest enemy fleet, in a box or port.
  const sail = navalSailStep(G, power, ctx);
  if (sail !== null) return sail;

  return wartimeAssaultStaging(G, power);
};

/** One hop toward the nearest enemy fleet; the space is a naval box or a friendly port. */
const navalSailStep = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const enemyBoxes = new Set<SpaceId>();
  for (const [id, space] of Object.entries(G.spaces)) {
    if (!space.units.some((uid) => {
      const unit = G.units[uid];
      return unit !== undefined && unit.naval && hostileOwner(G, power, unit.owner);
    })) continue;
    enemyBoxes.add(id);
  }
  if (enemyBoxes.size === 0) return null;
  const hops: {from: SpaceId; to: SpaceId; ids: string[]}[] = [];
  for (const unit of Object.values(G.units)) {
    if (!unit.naval || unit.steps <= 0 || !unit.space) continue;
    if (unit.owner !== power && !commandsAlliedMinor(G, power, unit.owner)) continue;
    const from = unit.space;
    for (const to of neighboursOf(from)) {
      if (!G.spaces[to]) continue;
      if (!isNavalBox(to) && !portBoxes(to).length) continue;
      if (navalUnitsIn(G, to).some((other) => hostileOwner(G, power, other.owner))) continue;
      const plan = planNavalMove(G, power, from, to, {});
      if (!plan.ok || plan.cost < 1) continue;
      // 5.5.4: a port holds four ships; `planNavalMove` does not answer stacking.
      if (!isNavalBox(to) && navalUnitsIn(G, to).length >= PORT_NAVAL_LIMIT) continue;
      // Measure the hop's progress: only a step that shortens the distance to an enemy fleet.
      const here = Math.min(...[...enemyBoxes].map((box) => hopDistance(G, from, box)));
      const next = Math.min(...[...enemyBoxes].map((box) => hopDistance(G, to, box)));
      if (next >= here) continue;
      hops.push({from, to, ids: [unit.id]});
    }
  }
  if (hops.length === 0) return null;
  const pick = hops[botChoiceIndex(ctx, hops.length)];
  return {move: "navalMove", args: [pick.ids, pick.to]};
};

/** Hop count between two naval spaces (both ports and boxes), Infinity when disconnected. */
const hopDistance = (G: ImperialElegyState, from: SpaceId, to: SpaceId): number => {
  if (from === to) return 0;
  const seen = new Set<SpaceId>([from]);
  let frontier: SpaceId[] = [from];
  let depth = 0;
  while (frontier.length > 0) {
    // Ports are terminals in `planNavalMove`, so they are checked but never expanded.
    depth += 1;
    const next: SpaceId[] = [];
    for (const current of frontier) {
      for (const neighbour of neighboursOf(current)) {
        if (!G.spaces[neighbour] || seen.has(neighbour)) continue;
        if (neighbour === to) return depth;
        seen.add(neighbour);
        if (isNavalBox(neighbour)) next.push(neighbour);
      }
    }
    frontier = next;
    if (depth > 12) break;
  }
  return Number.POSITIVE_INFINITY;
};


// GW Planning and Maneuver

/** Probe a GW request through the engine, like `gwRequiredAction` does. */
export const gwRequestAccepted = (G: ImperialElegyState, ctx: Ctx, request: GwManeuverRequest): boolean => {
  // A partial `gw` fixture or a harness call outside a move has no `ctx.random`:
  // with no live probe context, keep the historic answer.
  if (typeof (ctx?.random as {Die?: unknown} | undefined)?.Die !== "function") return true;
  if (!Array.isArray(G.gw?.order) || G.gw?.impulse === undefined) return true;
  const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  return performGwManeuver(probe, {...ctx, random: {Die: () => 3}, events: undefined} as Ctx, request).ok;
};

/**
 * B2's GW Priority 1: attack or enter an enemy capital, protect a threatened
 * capital, deploy reserves when more than one undeployed army waits.  The Rule
 * 34 chart prints the same three rows for the Great War maneuver step, so a bot
 * that only had Priority 2 never took a capital it stood next to, never relieved
 * its own, and never deployed a reserve box.
 */
export const gwPriorityOne = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (!G.gw?.active || G.phase !== "gwManeuver") return null;
  if (gwFinishImpulseProblem(G, power) === "busy") return null;
  const owner = gwAllyImpulseFor(G, power) ?? power;
  if (cpBudgetFor(G, power) <= 0) return null;

  // Attack an enemy capital standing next to a commanded army.
  if (gwActionAllowance(G, power, "landBattle").ok) {
    for (const enemy of G.gw.belligerents) {
      if (enemy === power || G.powers[enemy]?.eliminated) continue;
      if (!hostileOwner(G, power, enemy)) continue;
      const capital = capitalOf(G, enemy);
      for (const from of neighboursOf(capital)) {
        if (isNavalBox(from)) continue;
        if (!landUnitsIn(G, from).some((unit) => commandsLandUnit(G, power, unit))) continue;
        if (!legalLandBattle(G, power, from, capital)) continue;
        // B2's "+1 DRM or greater" footnote; 27.1's must-act escape belongs to
        // `gwPriorityTwo`'s rows, which follow this one.
        if (!botAttackAllowed(G, power, from, capital)) continue;
        if (!gwRequestAccepted(G, ctx, {kind: "landBattle", power, from, to: capital})) continue;
        return {move: "landBattle", args: [from, capital]};
      }
    }
  }

  // Defend the own capital when enemy land stands next to it (30.1), marching a
  // commanded army one step closer.
  if (gwActionAllowance(G, power, "march").ok) {
    const capital = capitalOf(G, power);
    const threatened = neighboursOf(capital)
      .some((space) => landUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner)));
    if (threatened && !landUnitsIn(G, capital).some((unit) => commandsLandUnit(G, power, unit))) {
      const defend = gwStepToward(G, power, ctx, [capital]);
      if (defend !== null) return defend;
    }
  }

  // Deploy reserves when more than one is waiting (15.2.3's allowance, 27.5).
  if (G.powers[power].reserves.length > 1 && gwActionAllowance(G, power, "deploy").ok) {
    for (const space of gwDraftSpaces(G, power)) {
      // 5.5.3: a deploy still cannot end overstacked.  The probe answers "yes" on a
      // fixture without live random, so the pure stacking gate is asked first; one
      // reserve is 15.2.3's minimum, and the flow clamps the rest to the room left.
      const first = G.units[G.powers[power].reserves[0]];
      if (first !== undefined && movementEndProblem(G, space, [first]) !== null) continue;
      if (!gwRequestAccepted(G, ctx, {kind: "deploy", power, space})) continue;
      return {move: "gwDeploy", args: [space]};
    }
  }
  void owner;
  return null;
};

/** One commanded army's march/rail step toward the nearest of `targets`, probed through the flow. */
const gwStepToward = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx,
  targets: readonly SpaceId[],
): BotMove | null => {
  const distances = landDistancesFrom(G, targets);
  let best: {unitId: string; to: SpaceId; improvement: number; kind: "march" | "rail"} | null = null;
  for (const unit of Object.values(G.units)) {
    if (!unit.space || unit.naval || unit.steps <= 0) continue;
    if (!commandsLandUnit(G, power, unit)) continue;
    const from = unit.space as SpaceId;
    const here = distances.get(from) ?? Infinity;
    if (here === 0) continue;
    for (const to of neighboursOf(from)) {
      if (isNavalBox(to) || !G.spaces[to]) continue;
      const next = distances.get(to) ?? Infinity;
      if (next >= here) continue;
      for (const kind of ["march", "rail"] as const) {
        if (!gwActionAllowance(G, power, kind).ok) continue;
        // 5.5.3: `gwLandMoveProblem` covers entry and the rail path only; the
        // overstacked destination is refused by `maneuverDestinationProblem`, and
        // the flow probe accepts anything on a fixture without live random.
        if (maneuverDestinationProblem(G, power, {kind, unitId: unit.id, to}) !== null) continue;
        if (gwLandMoveProblem(G, power, unit.id, to, kind) !== null) continue;
        if (!gwRequestAccepted(G, ctx, {kind, power, unitId: unit.id, to})) continue;
        const improvement = here - next;
        if (best === null || improvement > best.improvement
          || (improvement === best.improvement && unit.id.localeCompare(best.unitId) < 0)) {
          best = {unitId: unit.id, to, improvement, kind};
        }
        break;
      }
    }
  }
  if (best === null) return null;
  return {move: best.kind === "rail" ? "gwRail" : "gwMarch", args: [best.unitId, best.to]};
};

/** GW Priority 2 (B2) — roll 1–6. */
export const gwPriorityTwo = (G: ImperialElegyState, power: Power, rawRoll: number, ctx: Ctx): BotMove | null => {
  const budget = cpBudgetFor(G, power);
  if (budget <= 0) return null;
  // B2's GW modifier: "+1 DRM per reduced army".  The row is the printed face
  // after that DRM, clamped 1-6.  The Victoria sheet (v2) prints its own GW
  // rows and no such DRM, so the printed bot is the only policy that adds it.
  const reducedArmies = botProfileOf(G) === "rule34"
    ? Object.values(G.units).filter((u) => u.owner === power && !u.naval && isArmyKind(u.kind) && u.steps === 1).length
    : 0;
  const roll = Math.max(1, Math.min(6, rawRoll + reducedArmies));

  if (roll >= 1 && roll <= 3) {
    // Attack or move to defend stability spaces. 26.x: a march destination must be
    // friendly; the printed way to attack an adjacent enemy is `landBattle`. Enemies
    // are exactly the units `hostileOwner` names — never an ally — and the fight is
    // probed through the engine's own gate (trenches, in-place trench battles, …).
    //
    // 34.3: the PAC does not print which equally-close target to take, so roll a die
    // among every legal land battle rather than always walking map order.
    const battleCandidates: {from: SpaceId; to: SpaceId}[] = [];
    /**
     * Attacks that clear B2 Bot Wars' army-step bar but fail rule 34's "+1 DRM"
     * footnote.  The footnote is the preference, so 27.1/15.0's must-act escape
     * may still name one of these.
     */
    const underDrm: {from: SpaceId; to: SpaceId}[] = [];
    /**
     * Attacks that fail B2 Bot Wars' "never attack a side with ≥4 more army steps"
     * line too.  Only a must-act impulse that has nothing else reaches this pool:
     * 27.1 forbids the pass in the same position, so the two printed rules
     * contradict and the bot picks the one that keeps the maneuver step moving.
     */
    const overStrength: {from: SpaceId; to: SpaceId}[] = [];
    for (const [id] of Object.entries(G.spaces)) {
      // A naval box holds ships: it is never a land-battle origin, and naming one
      // makes `performGwManeuver` refuse with "Land battles need land spaces".
      if (isNavalBox(id)) continue;
      const ours = landUnitsIn(G, id).filter((u) => u.owner === power && !u.elite);
      if (ours.length === 0) continue;
      for (const to of neighboursOf(id)) {
        if (isNavalBox(to)) continue;
        const enemies = landUnitsIn(G, to).filter((u) => hostileOwner(G, power, u.owner));
        if (enemies.length === 0) continue;
        if (!gwActionAllowance(G, power, "landBattle").ok || !legalLandBattle(G, power, id, to)) continue;
        if (!gwRequestAccepted(G, ctx, {kind: "landBattle", power, from: id, to})) continue;
        if (!attackWithinStrength(G, power, to)) overStrength.push({from: id, to});
        else if (attackMeetsDrm(G, power, id, to)) battleCandidates.push({from: id, to});
        else underDrm.push({from: id, to});
      }
    }
    // 27.1/15.0: a budget over 2 (or a played card still owing an action) forbids
    // passing, so with no in-DRM target the bot must still act or the maneuver
    // step stalls on its own refused pass.  The DRM line gives way first; the
    // army-step line only when nothing else is left.
    const mustAct = gwFinishImpulseProblem(G, power) === "mustAct";
    const pool = battleCandidates.length > 0
      ? battleCandidates
      : mustAct ? [...underDrm, ...overStrength] : [];
    if (pool.length > 0) {
      // `landBattle` takes (from, to): the whole force in `from` attacks.
      const pick = pool[botChoiceIndex(ctx, pool.length)];
      return {move: "landBattle", args: [pick.from, pick.to]};
    }

    // 19.0: the same "Attack*" row with ships.  An enemy fleet in the next box is
    // a contact battle, and 27.5 funds it as the naval action; the flow's own
    // probe decides, so the bot never names a refused GW maneuver.
    const naval = gwNavalAttack(G, power, ctx);
    if (naval !== null) return naval;

    // B2 row 1-3's second half: "move to defend stability spaces".  With no
    // attack to make, one army marches/rails toward a 30.0 key of the bot's that
    // enemy land stands next to.
    const defend = gwDefendStabilitySpaces(G, power, ctx);
    if (defend !== null) return defend;
  }

  if (roll >= 4 && roll <= 5) {
    // Refit.  B2: "Refit, convert to a 6 if all armies are full strength" — with
    // every army already full the row is a draft instead of a no-op.
    const armies = Object.values(G.units).filter((u) => u.owner === power && !u.naval && isArmyKind(u.kind) && u.steps > 0);
    const allFull = armies.length > 0 && armies.every((u) => u.steps >= 2);
    if (!allFull) {
      const reduced = Object.values(G.units).filter((u) => u.owner === power && !u.naval && isArmyKind(u.kind) && u.steps === 1 && u.space && hasLoc(G, power, u.space));
      if (reduced.length > 0 && gwActionAllowance(G, power, "refit").ok
        && gwRequestAccepted(G, ctx, {kind: "refit", power, unitId: reduced[0].id})) {
        return {move: "gwRefit", args: [reduced[0].id]};
      }
    }
    // Converted to 6: draft when it would not exhaust the manpower track that
    // pays for it (B2: "Draft, unless this would exhaust manpower").
    if (allFull) {
      const space = gwDraftSpaceWithoutExhaustion(G, power);
      if (space !== null && gwActionAllowance(G, power, "draft").ok
        && gwRequestAccepted(G, ctx, {kind: "draft", power, space})) {
        return {move: "gwDraft", args: [space]};
      }
    }
  }

  if (roll === 6) {
    // "Draft, unless this would exhaust manpower": a draft that spends the last
    // point of the track paying for both armies is skipped.
    const space = gwDraftSpaceWithoutExhaustion(G, power);
    if (space !== null && gwActionAllowance(G, power, "draft").ok
      && gwRequestAccepted(G, ctx, {kind: "draft", power, space})) {
      return {move: "gwDraft", args: [space]};
    }
  }

  return null;
};

/**
 * GW "Attack*" with the fleet: an enemy box next to one of the bot's fleets is a
 * 19.0 contact battle, funded by 27.5's naval action.  The flow probe is the last
 * word (budget, transit gates), so a candidate the engine would refuse is skipped.
 */
const gwNavalAttack = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (!gwActionAllowance(G, power, "naval").ok) return null;
  const candidates = navalContactTargets(G, power).map((target) => ({
    ...target,
    unitIds: navalAttackUnitIds(G, power, target.from, target.to),
  })).filter((target) =>
    gwRequestAccepted(G, ctx, {kind: "naval", power, unitIds: target.unitIds, to: target.to}),
  );
  if (candidates.length === 0) return null;
  const pick = candidates[botChoiceIndex(ctx, candidates.length)];
  // 19.0 contact is the move's destination; the declared battle follows from the
  // contacted box, so a plain `navalMove` is the legal way to name it.
  return {move: "navalMove", args: [pick.unitIds, pick.to]};
};

/**
 * 27.5.2: a draft that would spend the last manpower point of its track.  B2's
 * roll-6 row is "Draft, unless this would exhaust manpower", so those spaces
 * are skipped and the row falls through.
 */
const gwDraftSpaceWithoutExhaustion = (G: ImperialElegyState, power: Power): SpaceId | null => {
  for (const space of gwDraftSpaces(G, power)) {
    const track = draftManpowerTrack(power, space);
    if (Number(G.powers[power][track] ?? 0) <= 1) continue;
    if (gwDraftProblem(G, power, space) !== null) continue;
    return space;
  }
  return null;
};

/**
 * B2 GW Priority 2 roll 1-3's second half: with no attack to make, one army
 * marches or rails a step closer to a 30.0 stability key of its own that enemy
 * land stands next to.
 */
const gwDefendStabilitySpaces = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (!G.gw?.active) return null;
  const threatened = (Object.keys(G.spaces) as SpaceId[]).filter((id) =>
    G.spaces[id]?.control === power
    && gwStabilityKey(G, id, power)
    && neighboursOf(id).some((n) => landUnitsIn(G, n).some((unit) => hostileOwner(G, power, unit.owner))));
  if (threatened.length === 0) return null;
  // The step itself is `gwStepToward`: it asks `gwActionAllowance` per action kind,
  // the 5.5.3 destination gate and the flow probe.  A hand-rolled march loop here
  // skipped the allowance, so once the impulse's card bonus had funded a march the
  // row kept naming a second one and the engine refused it (`repeatAction`).
  return gwStepToward(G, power, ctx, threatened);
};

/**
 * The pure part of `performGwManeuver`'s gate: `true` means the probe would refuse,
 * so the whole-state clone is paid only for the chosen candidate.
 */
const gwManeuverRefusedByGuards = (G: ImperialElegyState, request: GwManeuverRequest): boolean => {
  if (maneuverDestinationProblem(G, request.power, request) !== null) return true;
  if (request.kind === "march" || request.kind === "rail") {
    const unitIds = request.unitIds ?? (request.unitId === undefined ? [] : [request.unitId]);
    return unitIds.length === 0 || unitIds.some((unitId) =>
      gwLandMoveProblem(G, request.power, unitId, request.to, request.kind) !== null,
    );
  }
  if (request.kind === "draft") return gwDraftProblem(G, request.power, request.space) !== null;
  return false;
};

/** Find a legal required action when a priority row cannot spend this impulse. */
export const gwRequiredAction = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove | null => {
  const owner = gwAllyImpulseFor(G, power) ?? power;
  const candidates: {request: GwManeuverRequest; move: BotMove}[] = [];
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== owner || !unit.space) continue;
    if (unit.steps < 2 && (unit.naval || isArmyKind(unit.kind))) {
      const kind = unit.naval ? "refitFleet" : "refit";
      candidates.push({request: {kind, power, unitId: unit.id}, move: {move: unit.naval ? "gwRefitFleet" : "gwRefit", args: [unit.id]}});
    }
    if (!unit.naval && isArmyKind(unit.kind)) {
      candidates.push({request: {kind: "eliteCorps", power, unitId: unit.id}, move: {move: "gwEliteCorps", args: [unit.id]}});
    }
    for (const to of neighboursOf(unit.space)) {
      if (unit.naval) {
        candidates.push({request: {kind: "naval", power, unitIds: [unit.id], to}, move: {move: "navalMove", args: [[unit.id], to]}});
      } else {
        candidates.push({request: {kind: "march", power, unitId: unit.id, to}, move: {move: "gwMarch", args: [unit.id, to]}});
        candidates.push({request: {kind: "rail", power, unitId: unit.id, to}, move: {move: "gwRail", args: [unit.id, to]}});
      }
    }
  }
  for (const space of gwDraftSpaces(G, power)) {
    candidates.push({request: {kind: "draft", power, space}, move: {move: "gwDraft", args: [space]}});
    if (G.powers[power].reserves.length) candidates.push({request: {kind: "deploy", power, space}, move: {move: "gwDeploy", args: [space]}});
  }
  for (const {request, move} of candidates) {
    if (!gwActionAllowance(G, power, request.kind).ok) continue;
    if (gwManeuverRefusedByGuards(G, request)) continue;
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    // Probe with a fixed die: the move is only checked for legality here, so a
    // real roll would advance the stream for a what-if.
    if (performGwManeuver(probe, {...ctx, random: {...randomOf(ctx), Die: () => 3}, events: undefined} as Ctx, request).ok) return move;
  }
  return null;
};

// Main bot decision function

/** The single move for this power and state, as boardgame.io's `ai.enumerate` value. */
/**
 * One B1 die: `ctx.random` exists only inside a real move (and in the harness), so a
 * bare ctx gets the documented conservative 3.
 */
export const roll2d6 = (ctx: Ctx | undefined): number => {
  const random = ctx?.random;
  if (random === undefined) return 3;
  let value: number;
  try {
    value = random.Die(6);
  } catch {
    return 3;
  }
  return typeof value === "number" && value >= 1 && value <= 6 ? value : 3;
};

export const botDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  shouldPacify?: PacificationPolicy,
): BotMove => {
  // The Victoria bot (v2) is a separate policy selected per match; `engine/botVictoria.ts`
  // carries it, and this module keeps the printed Rule 34 bot unchanged.
  if (isVictoriaSeat(G, power)) {
    return victoriaDecision(G, ctxWithBotRandom(G, ctx, power), power, shouldPacify);
  }
  return actionPhaseExitForPhase(G, botDecisionInPhase(G, ctx, power, shouldPacify));
};

/**
 * One exit per phase: `pass` is 12.0's action exit, `gwPass` the Great War's,
 * `passWarMove` the limited war's; a stale view's `pass` is rewritten to this phase's.
 */
export const actionPhaseExitForPhase = (G: ImperialElegyState, decision: BotMove): BotMove => {
  if (decision.move !== "pass") return decision;
  if (G.phase === "gwManeuver") return {move: "gwPass"};
  if (G.phase === "wartime") return {move: "passWarMove"};
  return decision;
};

/** The phase's own exit, for callers that need to name it directly. */
export const phaseExitMove = (G: ImperialElegyState): BotMove => actionPhaseExitForPhase(G, {move: "pass"});

const botDecisionInPhase = (G: ImperialElegyState, ctx: Ctx, power: Power, shouldPacify?: PacificationPolicy): BotMove => {
  // Handle any open pending decision first.
  const pendingMove = botPendingMove(G, power, ctx);
  if (pendingMove !== null) return pendingMove;

  // UK's printed Balance of Power answer to a fresh war declaration (B1/v2 p. 8).
  const balanceOfPower = ukBalanceOfPowerMove(G, power);
  if (balanceOfPower !== null) return balanceOfPower;

  const phase = G.phase;
  const p = G.powers[power];

  // ------------------------------------------------------------------ prep
  if (phase === "prep") {
    // B1: take the optional stability increase at stability ≤ 2. `prepStability`
    // is the move's own once-per-phase guard; ignoring it re-issues a refused move.
    if (p.stability <= 2 && p.flags.prepStability !== true) {
      // The card itself is drawn at random by the move, so the bot only has to know whether any legal card is in hand.
      const discardable = p.hand.some((id) => {
        const def = cardById(id);
        return def.type !== "mandatory" && def.type !== "mandatoryResponse" && def.kind !== "home";
      });
      if (discardable) {
        return {move: "discardForStability", args: []};
      }
    }
    return {move: "finishPrep"};
  }

  // ------------------------------------------------------------ diplomacy
  if (phase === "diplomacy") {
    // 11.1: a deal stands only if both sides agree, so the bot refuses offers to it;
    // an unanswered offer lapses when the phase closes.
    const openOffer = dealsOf(G).offers.find((offer) =>
      offer.status === "proposed" && offer.to === power);
    if (openOffer !== undefined) {
      return {move: "respondDeal", args: [openOffer.id, false]};
    }
    // 9.1: every seat closes its negotiation segment before the home-card step, and
    // the engine refuses the home card until every human seat has done the same.
    if (!negotiationDoneFor(G, power)) {
      return {move: "finishNegotiation"};
    }
    // 34.2: "Do not choose a home card for bots, instead each bot adds a random home
    // card to their pile" — hidden, revealed at its action impulse.  B1's "Home Card
    // Revealed" row narrows which card that is; the pile move ignores an unavailable
    // pick, so the printed fallback is still a random card.
    if (!p.flags.homeChosen) {
      const preferred = botPreferredHomeCard(G, power);
      return preferred === null ? {move: "pileHomeCard"} : {move: "pileHomeCard", args: [preferred]};
    }
    return {move: "endDiplomacy"};
  }

  // ------------------------------------------------------------- action
  if (phase === "action") {
    if (G.activePower !== power) {
      // Not our turn: `pass` is the action phase's only exit (12.0) and refuses a
      // non-active seat, so this is a no-op the driver's repeat guard catches.
      return {move: "pass"};
    }

    // 34.2: "On a bot's impulse reveal the top card of their pile" — public and ahead of the priority rows.
    if (p.flags.homeCardRevealedTurn !== G.turn) {
      if (p.selectedHomeCard !== null && p.hand.includes(p.selectedHomeCard)) {
        return {move: "revealHomeCard"};
      }
    }

    // A mandatory card in hand forbids passing (12.0), so play it first: its event
    // is the printed path, and CP plays resolve the same event. With CP banked the
    // bot spends that first and returns here next impulse.
    const mandatory = mandatoryInHand(G, power);
    if (mandatory !== null && !impulseAlreadyUsed(G, power)) {
      // 34.5: bots answer a live WTT trigger with A105, otherwise spending it for
      // CP when its printed hand-size clause allows. Its ordinary event is closed.
      if (mandatory === "IE-A105") {
        if (responseCardEligibility(G, power, mandatory).ok) {
          return {move: "playResponseCard", args: [mandatory]};
        }
        if (cpPlayProblem(G, power, mandatory) === undefined) {
          return {move: "playCard", args: [mandatory, "cp"]};
        }
      }
      return {move: "playCard", args: [mandatory, "event"]};
    }

    // A047 and GW-10 also forbid passing; left later the bot fills its impulse and
    // has no legal move, so spend the card for CP as the impulse's card play.
    const blocking = !impulseAlreadyUsed(G, power)
      ? passRestriction(G, power).cards.find((card) => isCpSpendable(card.card))
      : undefined;
    if (blocking !== undefined) {
      return {move: "playCard", args: [blocking.card, "cp"]};
    }

    // Home-card branches: a CP-funded unification declaration, a pre-event
    // fallback, and printed free-CP grants (Sun Never Sets / God Save the Tsar).
    const specialDeclaration = specialHomeDeclarationMove(G, power, ctx, "rule34");
    if (specialDeclaration !== null) return specialDeclaration;
    const preplay = homeCardPreplayMove(G, power, ctx, "rule34");
    if (preplay !== null) return preplay;
    const grant = homeGrantMove(G, power, ctx, "rule34");
    if (grant !== null) return grant;

    // Priority 1.
    const p1 = priorityOne(G, power, ctx);
    if (p1 !== null) return p1;

    // Start a fresh impulse by playing a card for CP — unless the priority-2 roll
    // says to play a card for its event instead.  `playCard` cannot be called
    // twice per impulse, so the event choice has to be made before banking CP;
    // checking it only after a CP play left the 5-6 row unreachable.
    if (!impulseAlreadyUsed(G, power)) {
      const eventRoll = priorityTwoRow(G, power, shouldPacify);
      if (eventRoll >= 5) {
        const eventCard = priorityTwoEventCard(G, power);
        if (eventCard !== null) return {move: "playCard", args: [eventCard, "event"]};
      }
      const cpCard = p.hand.find((card) => isCpSpendable(card) && cpPlayProblem(G, power, card) === undefined);
      if (cpCard !== undefined) {
        return {move: "playCard", args: [cpCard, "cp"]};
      }
    }

    // Priority 2 is driven by the impulse's B1 die (1 = influence/EF, 2 =
    // alliance/diplomacy, 3-4 = armies, 5-6 = event), held for the impulse; the
    // BDIT die is a separate printed roll.
    if (G.cpRemaining > 0) {
      const p2 = priorityTwo(G, power, priorityTwoRow(G, power, shouldPacify), bditImpulseDie(G, power), ctx, shouldPacify);
      if (p2 !== null) return p2;

      // Excess CP: build armies, then BMPIT.
      const excess = excessCp(G, power);
      if (excess !== null) return excess;
    }

    // One move ends the impulse (12.0). The blocked pass is reached only after the
    // forced-card branches above, so it matches the board's answer.
    return {move: "pass"};
  }

  // ------------------------------------------------------------- wartime
  if (phase === "wartime") {
    // B2's priority 1 pass prints three conditions, the last of which is "no
    // viable attacks*".  Priority 1's own row therefore answers last: an attack
    // the war-goals or naval rows can still make outranks it, otherwise a bot at
    // budget ≤ 2 parked next to an enemy army would pass instead of fight.
    const p1 = wartimePriorityOne(G, power);
    if (p1 !== null && p1.move !== "passWarMove") return p1;
    const p2 = wartimePriorityTwo(G, power);
    // A war-goal *battle* is an attack and outranks the fleet; a war-goal *march*
    // is only positioning, so an attack the navy can make comes first.
    const p2Attack = p2 !== null && p2.move !== "redeploy";
    if (p2Attack) return p2!;
    const naval = wartimeNavalOrders(G, power, ctx);
    if (naval !== null) return naval;
    if (p2 !== null) return p2;
    if (p1 !== null) return p1;
    const required = wartimeRequiredAction(G, ctx, power);
    if (required !== null) return required;
    return {move: "passWarMove"};
  }

  // ------------------------------------------------------------- end phase
  if (phase === "end") {
    // B1: bots always build army step in end phase (20.1 Militarism).
    // The pending decision handles the actual choice; `endPhaseTurn` advances.
    return {move: "endPhaseTurn"};
  }

  // --------------------------------------------------------- great war
  if (phase === "gwPlanning") {
    // End planning turn to advance to maneuver.
    return {move: "endGwPlanningMove"};
  }

  if (phase === "gwManeuver") {
    if (G.gw?.neutralImpulses) {
      // 27.4: only the neutral player whose event impulse is open acts here; anyone
      // else passes, since a mid-transition view can still name the previous power.
      const neutral = G.gw.neutralImpulses;
      const expected = neutral.order[neutral.index];
      if (power === expected && gwCardProblem(G, power, "event") === null) {
        return {move: "playGwCardMove", args: ["event"]};
      }
      return {move: "gwPass"};
    }
    const impulse = currentGwImpulse(G, power);
    if (impulse.bonusPending) return gwRequiredAction(G, ctx, power) ?? {move: "gwPass"};
    if (impulse.budgetAction && gwFinishImpulseProblem(G, power) === null) return {move: "gwPass"};
    if (p.gwCard === "IE-GW-10" && gwAllyImpulseFor(G, power) === null && gwCardProblem(G, power, "cp") === null) {
      // 27.3: the printed escape for a mandatory Exhaustion card is its CP play,
      // not the event; the event still resolves at the end of the impulse.
      return {move: "playGwCardMove", args: ["cp"]};
    }
    if (gwAllyImpulseFor(G, power) !== null) {
      return gwRequiredAction(G, ctx, power) ?? {move: "gwPass"};
    }
    // B2 "Conduct priority 1 actions" (GW edition): enemy capital, then the
    // threatened own capital, then more than one undeployed reserve army.
    const gwP1 = gwPriorityOne(G, power, ctx);
    if (gwP1 !== null) return gwP1;
    // Same B1 die as the action phase: a constant collapsed the GW maneuver table onto its attack branch.
    const p2 = gwPriorityTwo(G, power, roll2d6(ctx), ctx);
    if (p2 !== null) return p2;
    // 27.3: GW-10 forbids passing and is not in `hand`, so `passRestriction` must be asked about it; CP is the printed escape.
    if (gwFinishImpulseProblem(G, power) !== null) return gwRequiredAction(G, ctx, power) ?? {move: "gwPass"};
    return {move: "gwPass"};
  }

  if (phase === "gwWinter") {
    // `gwEndTurn` is a maneuver move; a stalled winter is retried through `gwResolveWinter`, the only move the phase accepts.
    return {move: "gwResolveWinter"};
  }

  // Fallback: the action-phase exit is the only impulse-ending move left, and
  // a phase that reaches here is either that phase or one with no bot branch.
  return {move: "pass"};
};

// boardgame.io ai.enumerate integration

/**
 * `ai.enumerate` hook: a single-element array holding the bot's move, so MCTS
 * treats it as the only candidate (rule 34 logic, deterministic).
 */
export const enumerateBot = (
  G: ImperialElegyState,
  ctx: Ctx,
  playerID: PlayerID,
): BotMove[] => {
  const power = powerFromPlayerID(playerID);
  if (power === undefined) return [];
  const move = botDecision(G, ctxWithBotRandom(G, ctx, power), power);
  return [move];
};

/** The Victoria policy as a `ai.enumerate` value, for a driver that prefers it. */
export const enumerateVictoria = (
  G: ImperialElegyState,
  ctx: Ctx,
  playerID: PlayerID,
): BotMove[] => {
  const power = powerFromPlayerID(playerID);
  if (power === undefined) return [];
  return [victoriaDecision(G, ctxWithBotRandom(G, ctx, power), power)];
};

// Public API for the UI bot driver (non-MCTS usage)

/**
 * True when the seat is bot-driven: `flags.isBot` in `powers[power]`, set by setup,
 * read here so the board hides human controls and auto-submits.
 */
export const isBotSeat = (G: ImperialElegyState, power: Power): boolean =>
  Boolean(G.powers[power]?.flags?.isBot);

/** True when this seat plays the Victoria (v2) policy rather than the printed bot. */
const isVictoriaSeat = (G: ImperialElegyState, power: Power): boolean =>
  botProfileOf(G) === "victoria" && (isBotPower(G, power) || G.powers[power]?.flags?.isBot === true);

/** The bot's move for the board's auto-submit timer (non-MCTS, hotseat bots). */
export const botMoveFor = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove =>
  botDecision(G, ctxWithBotRandom(G, ctx, power), power);
