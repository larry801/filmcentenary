/**
 * Imperial Elegy — reusable Great War turn flow: planning (`beginGwTurn`) ->
 * maneuver impulses -> winter (`resolveGwWinter`) -> next planning.  Helpers
 * validate typed state and return a structured result instead of `INVALID_MOVE`,
 * so moves, bots and tests share them; `engine/greatWar.ts` owns the one-off rules.
 */

import {Ctx} from "boardgame.io";
import {eventsOf} from "../../pluginApi";
import {
  AllianceBox,
  CardId,
  GreatWarState,
  GwActionKind,
  GwColonialBonusChoice,
  GwColonialLossChoice,
  GwColonialTransferChoice,
  GwColonialWarRollState,
  GwExhaustionMode,
  GwNeutralEntryState,
  GwSide,
  GwWinterState,
  ImperialElegyState,
  PendingDecision,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
  Unit,
  UnitIdentity,
} from "../types";
import {CARDS} from "../constant/cards.data";
import {POWER_DEFS} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {
  SPACES,
  connectionBetween,
  connectionsOf,
  isNavalBox,
  neighboursOf,
  spaceLabel,
} from "../constant/spaces";
import {
  allied,
  armyEndProblem,
  atWar,
  beginImpulseUpkeep,
  capitalOf,
  changeStability,
  clearTurnDurationFlags,
  die,
  eliminatePower,
  friendlySpace,
  formerlyControlledMarchAllowed,
  formerlyControlledOwner,
  formerlyControlledRailAllowed,
  gwAllyImpulseFor,
  gwEntryLocked,
  gwMajorSide,
  gwSideOfPower,
  hasLoc,
  hostileOwner,
  isArmyKind,
  isBlockaded,
  isEliteKind,
  isFormerlyControlledSpace,
  isHomeSpace,
  isNavalKind,
  hasLiveRebelArmy,
  isKeySpace,
  isTerritorialKeyForPower,
  keyTypeForPower,
  isPower,
  ITALIAN_ARMY_COUNTER_MAX,
  ITALIAN_MINOR_POWERS,
  ITALIAN_STANDING_ARMIES,
  italianArmyDeploySpaces,
  italianArmyTarget,
  italianNavalDeploySpace,
  minorController,
  minorHasLoc,
  italianHasLoc,
  ownerFriendlyTo,
  landStackingLimit,
  landUnitsIn,
  log,
  maneuverDestinationProblem,
  movementEndProblem,
  navalUnitsIn,
  ownsKey,
  PORT_NAVAL_LIMIT,
  recordOccupation,
  redeployLandPath,
  resolveCapitalSurrenders,
  setSpaceControl,
  sweepOrphanedMinorUnits,
  cpBudgetFor,
  deployReserveSpaceProblem,
  unitLogInfo,
} from "./rules";
import {applyAuSerbiaClause, applyOttomanWinterJoin} from "./scenario";
import {beginGwImpulse, gwActionAllowance, gwMilitaryFinished, recordGwAction} from "./gwImpulse";
import {deployReserveLimit, planDeployReserves} from "./limitedWar";
import {planMarch, railAllowance} from "./wartimeMovement";
import {blockadedAt, tsrrConnectionUsable} from "./blockade";

// 17.1 / 29.1: keep the historical greatWarFlow exports working for callers (and tests) that import the shared blockade helpers from this module.
export {BLOCKADE_ALLOWED_BOXES, BLOCKADE_EXEMPT_BOXES, PACIFIC_BOXES, blockadeTrace, tsrrConnectionUsable} from "./blockade";
import {
  beginLandBattle,
  beginNavalStartBattles,
  firstTransitInterceptHop,
  navalInterceptCandidates,
  openNavalContactDecision,
  openNavalTransitInterception,
  pruneTrenchBattle,
  queuePortNavalDisplacements,
  resolveDeferredNavalWork,
} from "./combat";
import {planNavalMove, requestDardanellesPassage, requestStraitPassages} from "./navalMovement";
import {botFreeRedeployment, gwBotPowers} from "./botRedeployment";
import {
  canRebuildEliteColonialEf,
  counterRemaining,
  hasCounterFor,
  nonPlayerCounterRemaining,
  nonPlayerHasCounterFor,
  ottomanArmyCounterRemaining,
  ukArmyCounterRemaining,
} from "./counters";
import {isCwArmySpace, isIndianArmySpace, markFirstArmyIfMissing} from "./ukArmy";
import {ALLIANCE_MAX_PLAYERS} from "./alliance";
import {
  facedownGwCombatCards,
  faceupGwCombatCardsInFront,
  flipFacedownGwCombatCards,
  flipGwCombatCardFaceup,
  gwCombatCardsInFront,
  placeGwCombatCardFaceDown,
  removeGwCombatCardInFront,
} from "./combatCards";
import {applyGwKeyCapture, checkGwVictory, endGreatWar, keyHolder, rebuildGwOrder, rollGwAllianceOrder} from "./greatWar";
import {deployableReserveIds, deployAttachedEliteCorps, fireReservedResponses, grantRapidDeployment, placeEliteColonialEf, placeNonPlayerCounter, placeUnit, removeUnit} from "./effects";
import {
  EXHAUSTION_CARD,
  INDIAN_ARMY_INDEPENDENCE_CAP,
  eliteCorpsCap,
  indianArmies,
  markSuperiorStaffWorkGwImpulse,
  ottomanArmyTypeFor,
} from "./characteristics";
import {gwExhaustionTurnZero} from "./playability";
import {
  enemyOccupiedItalianKeys,
  gw02EventOpen,
  hasSurrendered,
  italianHomeKeys,
  syncItalianHomeKeys,
  usArmyMayLeaveNorthAmerica,
  usCanLeaveNorthAmerica,
  usNorthAtlanticCheck,
  usSouthEntryRefusal,
  usSouthForceRefusal,
  italyEntryAvailable,
} from "./gwMajors";
import {clearOwnPending, openDecision, option} from "./pending";
import {minorLabel} from "./minorLabel";
import {unitKindLabel} from "./unitKind";
import {
  ALLIANCE_TRACK,
  isAllianceBox,
  isCommittedBox,
  isItalyUnified,
  italyAllianceBox,
  italyGwCardEntryPlan,
  pinItalyChitToSide,
  planItalyOutbreak,
  setItalyAllianceBox,
  shiftItalyToward,
  type ItalyOutbreakPlan,
  type ItalySide,
} from "./italyEntry";
import {italyWartimeCommander} from "./italyMilitary";

// The facedown GW combat-card lifecycle is shared with `combat.ts` (which
// queues the card after the battle) but lives with the card data helpers to avoid a combat.ts <-> greatWarFlow.ts import cycle.
export {
  facedownGwCombatCards,
  faceupGwCombatCardsInFront,
  flipFacedownGwCombatCards,
  flipGwCombatCardFaceup,
  gwCombatCardsInFront,
  placeGwCombatCardFaceDown,
  removeGwCombatCardInFront,
};

// ------------------------------------------------------------------ results

export type GwFlowError =
  | "noGreatWar"
  | "wrongPhase"
  | "notActive"
  | "pending"
  | "eliminated"
  | "notBelligerent"
  | "notAllied"
  | "insufficientBudget"
  | "invalidTarget"
  | "invalidUnit"
  | "noReserve"
  | "noManpower"
  | "alreadyUsed"
  | "alreadyEntered"
  | "invalidOrder"
  | "invalidBattle"
  | "noEligibleImpulse"
  | "noCard"
  | "invalidCard"
  | "invalidEntry"
  | "noCounter";

export interface GwFailure {
  ok: false;
  error: GwFlowError;
  message: string;
    /** 3.4.1: a live decision (Dardanelles permission) opened instead of acting; no CP was spent. */
  pending?: boolean;
}

const fail = (error: GwFlowError, message: string, pending = false): GwFailure =>
  ({ok: false, error, message, ...(pending ? {pending: true} : {})});

/** 26.1: after the planning flip, a faceup GW combat card may be given to an ally and stays faceup and usable this turn. */
export const giftGwCombatCard = (
  G: ImperialElegyState,
  from: Power,
  to: Power,
  cardId: CardId,
): GwCardGiftResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwPlanning") return fail("wrongPhase", "GW combat cards can only be given in planning");
  if (from === to) return fail("invalidTarget", "A power cannot give a card to itself");
  if (!G.powers[from] || !G.powers[to]) return fail("invalidTarget", "Unknown power");
  if (G.powers[from].eliminated || G.powers[to].eliminated) return fail("eliminated", "Eliminated powers cannot give or receive cards");
  const sideFrom = sideOf(G, from);
  const sideTo = sideOf(G, to);
  if (sideFrom === null || sideFrom !== sideTo) return fail("notAllied", "GW combat cards can only be given to an ally");
  const cards = G.gw.combatCardsInFront ?? [];
  const entry = cards.find((candidate) => candidate.holder === from && candidate.cardId === cardId);
  if (!entry) return fail("invalidCard", "That GW combat card is not in front of this power");
  if (!entry.faceup) return fail("invalidCard", "Only a faceup GW combat card can be given");
  entry.holder = to;
  log(G, from, "gwCombatCardGifted", {to, card: cardId});
  return {ok: true, from, to, cardId};
};

/** 27.5's march/rail test, pure, so the board's legal-target model can ask the engine directly. */
export const gwLandMoveProblem = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
  kind: "march" | "rail",
): GwFailure | null => {
  const unit = G.units[unitId];
  const commanded =
    commandsUnit(G, power, unit) ||
    (kind === "rail" && commandsRailMinorArmy(G, power, unit));
  if (!commanded || unit.naval || !unit.space) {
    return fail("invalidUnit", "That is not your land unit on the map");
  }
  // 15.2.3: a reserve army deployed this impulse cannot move.
  if (unit.flags?.deployedThisImpulse === true) {
    return fail("invalidTarget", "A unit deployed this impulse cannot move (15.2.3)");
  }
  // GW-01: a power entering the GW cannot move its units until after the active player's next impulse.
  if (gwEntryLocked(unit)) {
    return fail("invalidTarget", "A unit entering the Great War cannot move until after the active player's next impulse");
  }
  // 30.1: a formerly controlled space is not friendly, but players may still march into (and out of) it.
  const freeMarchFrom = formerlyControlledMarchAllowed(G, power, unit.space);
  if (!maneuverFriendly(G, unit.space, power) && !freeMarchFrom) {
    return fail("invalidTarget", "The unit starts in an unfriendly space");
  }
  if (!landSpace(G, to)) return fail("invalidTarget", "Destination must be a land space");
  // 32.1: only US units may enter the South; the acting player is not the US (26.3).
  const southRefused = usSouthForceRefusal(G, [unit], to);
  if (southRefused !== null) return fail("invalidTarget", southRefused);
  if (kind === "march") {
    // 15.2.4/27.5: the Great War march is the ordinary wartime march: one
    // space, or two clear connections into a space with no enemy land/fort.
    const plan = planMarch(G, power, unitId, to, {freeFormerlyControlled: true, assumeCommand: true});
    if (!plan.ok) {
      if (plan.reason === "too-far") return fail("invalidTarget", "March is one space or two clear connections");
      if (plan.reason === "naval-base") return fail("invalidTarget", "An army cannot enter a naval base");
      // 28.1.5: leaving a trench battle space must first enter a friendly or trench space.
      if (plan.reason === "trench-first-hop") {
        return fail("invalidTarget", "A unit leaving a trench battle space must first enter a friendly or trench space (28.1.5)");
      }
      return fail("invalidTarget", "March destination must be free of enemy land units, forts and neutral territory");
    }
  } else if (!friendlyLandPath(G, power, unit.space, to)) {
    // 30.1: formerly controlled spaces must be occupied before rail may pass.
    if (railReachableIgnoringOccupation(G, power, unit.space, to)) {
      return fail(
        "invalidTarget",
        "A space formerly controlled by an eliminated power must be occupied before rail may pass through it (30.1)",
      );
    }
    return fail("invalidTarget", "No friendly rail path to that space");
  }
  return null;
};

export type {GwSide};

/** 26.1: faceup combat cards by holder — one id, or an array when a power holds both GW-03 and GW-04. */
export type FaceupCombatMap = Partial<Record<Power, CardId | CardId[]>>;

export interface GwTurnBegin {
  ok: true;
  turn: number;
  phase: "gwPlanning";
  /** Cards newly dealt this planning step. */
  dealt: Partial<Record<Power, CardId>>;
  /** Combat-typed GW cards that are faceup for this turn. */
  faceupCombat: FaceupCombatMap;
  /** War budgets after the planning reset. */
  budgets: Partial<Record<Power, number>>;
  order: GreatWarState["order"];
  firstPower: Power | null;
  usIn: boolean;
  italyIn: boolean;
}

export type GwBeginResult = GwTurnBegin | GwFailure;

export interface GwManeuverBegin {
  ok: true;
  power: Power;
  index: number;
  order: GreatWarState["order"];
  awaitingBonusChoice?: boolean;
}

export type GwManeuverBeginResult = GwManeuverBegin | GwFailure;

export type GwImpulseKind = "power" | "bonus" | "ally" | "neutral" | "choice" | "end";

export interface GwImpulse {
  ok: true;
  kind: GwImpulseKind;
  /** The Power that actually takes the impulse (even for a bonus slot). */
  power?: Power;
  /** The order slot that produced the impulse (`"bonus"`, `"IT"`, `"US"`…). */
  slot?: GreatWarState["order"][number];
  index: number;
  side?: GwSide | null;
  allPassed?: boolean;
}

export type GwImpulseResult = GwImpulse | GwFailure;

export type GwManeuverKind = GwActionKind;

export interface GwBattleSummary {
  kind: "land" | "naval";
  attacker: Power;
  /** 15.4.2/32.4: the non-player defender when no player owns the defence. */
  defender: PowerOrMinor;
  from: SpaceId;
  to: SpaceId;
}

export interface GwManeuverSuccess {
  ok: true;
  kind: GwManeuverKind;
  power: Power;
  cost: number;
  budgetBefore: number;
  budgetAfter: number;
  from?: SpaceId;
  to?: SpaceId;
  unitIds?: string[];
  /** The refitted counter's display identity, for the log sentence. */
  unit?: UnitIdentity;
  ally?: Power;
  battle?: GwBattleSummary;
}

export type GwManeuverResult = GwManeuverSuccess | GwFailure;

export type GwManeuverRequest =
  | {kind: "deploy"; power: Power; space: SpaceId; unitId?: string; unitIds?: string[]}
  | {kind: "draft"; power: Power; space: SpaceId}
  | {kind: "refit"; power: Power; unitId: string}
  | {kind: "refitFleet"; power: Power; unitId: string}
  | {kind: "eliteCorps"; power: Power; unitId: string}
  | {kind: "landBattle"; power: Power; from: SpaceId; to: SpaceId}
  | {kind: "rail"; power: Power; unitId?: string; unitIds?: string[]; to: SpaceId}
  | {kind: "march"; power: Power; unitId?: string; unitIds?: string[]; to: SpaceId}
  | {kind: "naval"; power: Power; unitIds: string[]; to: SpaceId}
  | {
      kind: "jointNaval";
      power: Power;
      ally: Power;
      unitIds: string[];
      allyUnitIds: string[];
      to: SpaceId;
    };

/** 29.2: one colonial-war roll, including its modifiers and consequences. */
export type GwColonialWarRoll = GwColonialWarRollState;

export interface GwNeutralEntry {
  power: Power;
  side: GwSide;
}

export interface GwWinterSuccess {
  ok: true;
  turnBefore: number;
  turnAfter: number;
  blockaded: Power[];
  industryLost: Power[];
  colonialWar: {africa: GwColonialWarRoll; asia: GwColonialWarRoll};
  joinedNeutrals: GwNeutralEntry[];
  eliminated: Power[];
  ended: boolean;
  reason: "turnLimit" | "elimination" | null;
  result: ImperialElegyState["result"];
  /** GW-08/09: pressured players that failed the attack condition. */
  politicalPressureLosses?: Power[];
    /** 29.3: the winter waits on neutral-entry decisions; no turn advance or planning reset yet. */
  awaitingNeutrals?: boolean;
  /** 29.3 roll-off order (highest first), for the log/tests. */
  neutralOrder?: Power[];
  /** Bonus CP owed at the next planning step (29.2 / 29.3). */
  bonusCp?: Partial<Record<Power, number>>;
  /** 29.1.1: stability the US lost at this winter. */
  usStabilityLoss?: number;
  /** 29.2.1: colonial-war stability changes. */
  colonialStability?: {power: Power; delta: number; reason: string}[];
    /** 29.2: colonial transfers applied this winter, from interactive choices and the fallback. */
  colonialTransfers?: {
    region: "africa" | "asia";
    side: GwSide;
    by: Power;
    space: SpaceId;
    from: string | null;
  }[];
    /** 29.2: the winter stopped after the colonial war for the winners' choices; no turn advance. */
  awaitingColonialChoices?: boolean;
}

export type GwWinterResult = GwWinterSuccess | GwFailure;

export interface GwTransferSuccess {
  ok: true;
  /** A player power, or "US" for 26.2's non-player major transfer. */
  from: Power | "US";
  to: Power;
  amount: number;
  fromBefore: number;
  fromAfter: number;
  toBefore: number;
  toAfter: number;
}

export type GwTransferResult = GwTransferSuccess | GwFailure;

export interface GwAllyEntrySuccess {
  ok: true;
  ally: "IT" | "US";
  side: GwSide;
  orderIndex: number;
  budget: number;
  bonusImpulse: boolean;
}

export type GwAllyEntryResult = GwAllyEntrySuccess | GwFailure;

export interface GwRevealSuccess {
  ok: true;
  power: Power;
  cardId: CardId;
}

export type GwRevealResult = GwRevealSuccess | GwFailure;

export interface GwCardGiftSuccess {
  ok: true;
  from: Power;
  to: Power;
  cardId: CardId;
}

export type GwCardGiftResult = GwCardGiftSuccess | GwFailure;

// ------------------------------------------------------------------ helpers

const sideOf = (G: ImperialElegyState, power: Power): GwSide | null => {
  if (!G.gw) return null;
  if (G.gw.te.includes(power)) return "te";
  if (G.gw.ta.includes(power)) return "ta";
  return null;
};

/** Faceup combat cards are public: top-level `G.flags` (the per-power bag is redacted in `playerView`). */
const FACEUP_COMBAT_FLAG = "gwFaceupCombat";

const parseFaceupCombat = (raw: unknown): Partial<Record<Power, CardId>> => {
  const out: Partial<Record<Power, CardId>> = {};
  if (typeof raw !== "string" || raw.length === 0) return out;
  for (const entry of raw.split(",")) {
    const [power, cardId] = entry.split(":");
    if (isPower(power) && cardId) out[power] = cardId;
  }
  return out;
};

const serializeFaceupCombat = (cards: FaceupCombatMap): string =>
  POWERS.filter((power) => cards[power] !== undefined)
    .map((power) => {
      const value = cards[power]!;
      const cardId = Array.isArray(value) ? value[0] : value;
      return `${power}:${cardId}`;
    })
    .join(",");

/** Build the faceup map directly from the in-front cards (26.1). */
const faceupFromInFront = (G: ImperialElegyState): FaceupCombatMap => {
  const out: FaceupCombatMap = {};
  for (const entry of faceupGwCombatCardsInFront(G)) {
    const current = out[entry.holder];
    if (current === undefined) out[entry.holder] = entry.cardId;
    else if (Array.isArray(current)) current.push(entry.cardId);
    else out[entry.holder] = [current, entry.cardId];
  }
  return out;
};

const isEnteredAlly = (G: ImperialElegyState, slot: "IT" | "US"): boolean =>
  slot === "IT" ? G.gw?.italyIn === true : G.gw?.usIn === true;

const allySide = (G: ImperialElegyState, slot: "IT" | "US"): GwSide | null => {
  const raw = slot === "IT" ? G.flags.italySide : G.flags.usSide;
  return raw === "te" || raw === "ta" ? raw : null;
};

const livingPowers = (G: ImperialElegyState, powers: Power[]): Power[] =>
  powers.filter((p) => G.powers[p] && !G.powers[p].eliminated);

// ------------------------------------------------------------------ 29.1 blockade

/** The printed maximum industry: Germany 7, everyone else 6 (`POWER_DEFS[].industryCards`). */
export const printedMaxIndustry = (power: Power): number =>
  Math.max(3, POWER_DEFS[power].industryCards.length - 1);

/** 29.1: the current maximum industry level, never below the floor of three. */
export const maxIndustryOf = (G: ImperialElegyState, power: Power): number => {
  const raw = G.powers[power]?.maxIndustry;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(3, Math.min(printedMaxIndustry(power), Math.floor(raw)));
  }
  return printedMaxIndustry(power);
};

/** Set the maximum industry level, clamped to the printed range and floor 3. */
export const setMaxIndustry = (G: ImperialElegyState, power: Power, value: number): number => {
  const next = Math.max(3, Math.min(printedMaxIndustry(power), Math.floor(value)));
  G.powers[power].maxIndustry = next;
  return next;
};

/** 29.1: blockaded players — every naval box reachable from the capital is Baltic/Black Sea, or none is. */
export const blockadePlan = (G: ImperialElegyState): Power[] => {
  if (!G.gw?.active) return [];
  return livingPowers(G, [...G.gw.belligerents]).filter((power) => blockadedAt(G, power, "29.1"));
};

/** 29.1: at the end of each GW year (turn 0 excluded) a blockaded player's max industry drops one, never below 3. */
const applyBlockade = (
  G: ImperialElegyState,
  turnBefore: number,
): {blockaded: Power[]; industryLost: Power[]} => {
  const blockaded: Power[] = [];
  const industryLost: Power[] = [];
  if (!G.gw) return {blockaded, industryLost};
  for (const power of blockadePlan(G)) {
    blockaded.push(power);
    // GW turn 0 is the outbreak turn: the set is still recorded (GW-07 reads it) but no maximum-industry reduction happens.
    if (turnBefore <= 0) continue;
    const before = maxIndustryOf(G, power);
    const after = setMaxIndustry(G, power, before - 1);
    const industryBefore = G.powers[power].industry;
    if (G.powers[power].industry > after) G.powers[power].industry = after;
    if (after !== before || G.powers[power].industry !== industryBefore) industryLost.push(power);
    log(G, power, "gwBlockade", {
      maxIndustry: after,
      industry: G.powers[power].industry,
      reduced: after !== before,
    });
  }
  return {blockaded, industryLost};
};

const firstLivingOrderIndex = (G: ImperialElegyState): number => {
  if (!G.gw) return -1;
  return G.gw.order.findIndex((slot) => isPower(slot) && !G.powers[slot].eliminated);
};

/** 15.1: the "opposing units" battle is fought by the higher side on the 30.1 order, skipping bonus/IT/US slots. */
const gwInitiativeOrder = (G: ImperialElegyState): Power[] =>
  !G.gw ? [] : G.gw.order.filter((slot): slot is Power => isPower(slot));

const orderSideCounts = (G: ImperialElegyState): {te: number; ta: number} => {
  let te = 0;
  let ta = 0;
  if (!G.gw) return {te, ta};
  for (const slot of G.gw.order) {
    if (!isPower(slot) || G.powers[slot].eliminated) continue;
    if (G.gw.te.includes(slot)) te += 1;
    else if (G.gw.ta.includes(slot)) ta += 1;
  }
  return {te, ta};
};

const pickSidePower = (G: ImperialElegyState, side: GwSide): Power | null => {
  if (!G.gw) return null;
  return livingPowers(G, side === "te" ? G.gw.te : G.gw.ta)[0] ?? null;
};

/** 25.7.1: eligible players for the `"bonus"` slot; 30.1's recorded `bonusImpulseSide` wins over the size heuristic. */
const bonusImpulseCandidates = (G: ImperialElegyState): {powers: Power[]; side: GwSide} | null => {
  if (!G.gw) return null;
  const {te, ta} = orderSideCounts(G);
  const recorded = G.gw.bonusImpulseSide;
  if (recorded !== "te" && recorded !== "ta" && te === ta) return null;
  const side: GwSide = recorded === "te" || recorded === "ta" ? recorded : te < ta ? "te" : "ta";
  const sidePowers = livingPowers(G, side === "te" ? G.gw.te : G.gw.ta)
    .filter((power) => G.gw!.belligerents.includes(power));
  if (sidePowers.length === 0) return null;
  if (sidePowers.every((power) => (G.powers[power].gwBudget ?? 0) <= 0)) return null;
  // The first player in alliance order submits the decision, as in colonial-war choices; any living member may act or pass this optional impulse.
  const ordered = G.gw.order.filter((slot): slot is Power => isPower(slot) && sidePowers.includes(slot));
  return {powers: [...new Set([...ordered, ...sidePowers])], side};
};

/** 15.2.3: clear the "deployed this impulse" marker when the next impulse starts. */
const clearDeployedThisImpulse = (G: ImperialElegyState): void => {
  for (const unit of Object.values(G.units)) {
    if (unit.flags?.deployedThisImpulse === true) delete unit.flags.deployedThisImpulse;
  }
};

/** GW-01: release a newly entered power's units once the active player's next impulse has passed. */
const advanceGwEntryLocks = (G: ImperialElegyState, power: Power): void => {
  for (const unit of Object.values(G.units)) {
    const flags = unit.flags;
    const lockPower = flags?.gwEntryLockPower;
    if (!flags || typeof lockPower !== "string") continue;
    const stillActive = G.gw !== null &&
      (G.gw.te.includes(lockPower as Power) || G.gw.ta.includes(lockPower as Power)) &&
      !G.powers[lockPower as Power]?.eliminated;
    if (flags.gwEntryLockDone === true || !stillActive) {
      delete flags.gwEntryLockPower;
      delete flags.gwEntryLockTurn;
      delete flags.gwEntryLockDone;
      continue;
    }
    const lockTurn = Number(flags.gwEntryLockTurn ?? -1);
    if (lockPower === power && (G.gw?.turn ?? 0) > lockTurn) {
      // The active player's next impulse has begun; units stay frozen through it.
      flags.gwEntryLockDone = true;
    }
  }
};

const activateImpulse = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  index: number,
  bonus: boolean,
  kind: GwImpulseKind,
  slot: GreatWarState["order"][number],
): GwImpulse => {
  G.activePower = power;
  G.turnIndex = index;
  // GW-01 entry locks end after the active player's next impulse; 15.2.3/29.3
  // deploy markers clear with the new impulse.
  advanceGwEntryLocks(G, power);
  clearDeployedThisImpulse(G);
  G.flags.gwBonusImpulse = bonus;
  // 26.3: an "IT"/"US" slot is that major's own impulse, run by a player on its side with the major's budget and units.
  G.flags.gwAllyImpulse = kind === "ally" && (slot === "IT" || slot === "US") ? slot : "";
  const side = sideOf(G, power);
  log(G, power, "gwImpulse", {kind, index, slot, bonus});
  // 5.5.3 / 5.6.2: start-of-impulse penalties, run before the new 27.1 ledger so a legacy state is still checked with its pre-26.3 own-stack upkeep.
  delete G.flags.impulseUpkeepStamp;
  if (kind !== "neutral") beginImpulseUpkeep(G, ctx, power);
  beginGwImpulse(G, power);
  // 9.1.3 (reserved responses): fire after `beginGwImpulse` reset `gwActionsThisImpulse`
  // (the window reads it) and before any battle can shut the window.
  if (G.pending === null && G.battle === null) fireReservedResponses(G, ctx);
  if (kind !== "ally" && kind !== "neutral") markSuperiorStaffWorkGwImpulse(G);
  return {ok: true, kind, power, slot, index, side};
};

/** Open a bonus-slot choice, or activate its sole eligible member. */
const activateBonusSlot = (
  G: ImperialElegyState,
  ctx: Ctx,
  order: GreatWarState["order"],
  index: number,
): GwImpulse | null => {
  const bonus = bonusImpulseCandidates(G);
  if (!bonus) return null;
  const power = bonus.powers[0];
  if (bonus.powers.length > 1) {
    if (G.powers[G.activePower].eliminated) G.activePower = power;
    openDecision(G, ctx, {
      kind: "gwBonusImpulse",
      power,
      prompt: "Bonus impulse: choose an alliance member or pass",
      promptZh: "奖励行动轮：选择一位联盟成员行动，或跳过",
      options: [
        ...bonus.powers.map((candidate) => option(
          candidate, `Activate ${POWER_DEFS[candidate].name}`,
          undefined, false, `由${POWER_DEFS[candidate].nameZh}行动`,
        )),
        option("skip", "Pass this bonus impulse", undefined, false, "跳过本次奖励行动轮"),
      ],
      context: {
        turn: G.gw!.turn, index, side: bonus.side,
        previousIndex: G.turnIndex, previousPower: G.activePower,
        order: JSON.stringify(order),
      },
      blocking: true,
    });
    return {ok: true, kind: "choice", index, slot: "bonus", side: bonus.side};
  }
  G.gw!.bonusImpulses.push(power);
  return activateImpulse(G, ctx, power, index, true, "bonus", "bonus");
};

const requireManeuver = (G: ImperialElegyState, power: Power): {budget: number} | GwFailure => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwManeuver") return fail("wrongPhase", "Not in the GW maneuver step");
  if (G.pending !== null) return fail("pending", "A pending decision blocks the impulse");
  if (!G.powers[power]) return fail("invalidTarget", `Unknown power ${power}`);
  if (G.powers[power].eliminated) return fail("eliminated", `${power} is eliminated`);
  if (!G.gw.belligerents.includes(power)) return fail("notBelligerent", `${power} is not a belligerent`);
  if (G.activePower !== power) return fail("notActive", `${power} is not the active power`);
  const budget = cpBudgetFor(G, power);
  return {budget};
};

const majorBudget = (G: ImperialElegyState, major: "IT" | "US"): number =>
  major === "US" ? G.gw?.usBudget ?? 0 : G.gw?.italyBudget ?? 0;

/** Space names used for US / unified-Italy control on the map. */
const MAJOR_CONTROL: Record<"IT" | "US", readonly string[]> = {
  IT: ["IT"],
  US: ["US", "United States"],
};

/** 26.3: `power` commands its own units, or the US/Italian units during that major's impulse. */
const commandsUnit = (G: ImperialElegyState, power: Power, unit: Unit | undefined): unit is Unit => {
  if (!unit) return false;
  const major = gwAllyImpulseFor(G, power);
  if (major !== null) return unit.owner === major;
  if (unit.owner === power) return true;
  // 15.4: a controlled minor contributes ordinary army/fleet counters to its controller's maneuvers; EC/EF are not army counters and stay rejected.
  if (isPower(unit.owner) || unit.owner === "US" || unit.owner === "IT") return false;
  return (isArmyKind(unit.kind) || isNavalKind(unit.kind)) && minorController(G, unit.owner) === power;
};

/** Unit kinds a controlled allied minor may contribute to a GW rail action (15.4). */
const GW_MINOR_RAIL_ARMY_KINDS: readonly Unit["kind"][] = ["army", "reserveArmy", "minorArmy"];

/** 15.4 + 27.5: a controlled allied minor's army may join a GW rail move (not EC/EF), as in 33.5's TSRR move. */
const commandsRailMinorArmy = (G: ImperialElegyState, power: Power, unit: Unit | undefined): unit is Unit => {
  if (!unit || isPower(unit.owner)) return false;
  if (gwAllyImpulseFor(G, power) !== null) return false;
  if (minorController(G, unit.owner) !== power) return false;
  return GW_MINOR_RAIL_ARMY_KINDS.includes(unit.kind);
};

/** Friendly for a maneuver: a player-friendly space, the moving major's own, or (26.3/32.2) ground held by a non-player major fighting on this power's side. */
const maneuverFriendly = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  if (friendlySpace(G, space, power)) return true;
  const major = gwAllyImpulseFor(G, power);
  if (major !== null) {
    const state = G.spaces[space];
    if (Boolean(state) && (MAJOR_CONTROL[major].includes(String(state.control)) || state.occupiedBy === major)) return true;
  }
  // 26.3/32.2: a unified Italy or the US fights for one alliance, so the ground it controls
  // is friendly to that side — an allied army may march, rail and deploy there.
  const holder = G.spaces[space]?.control;
  if (holder !== "US" && holder !== "IT") return false;
  const holderSide = gwMajorSide(G, holder);
  return holderSide !== null && holderSide === gwSideOfPower(G, power);
};

const landSpace = (G: ImperialElegyState, space: SpaceId): boolean =>
  Boolean(G.spaces[space]) && !isNavalBox(space);

// 12.2 / 33.2.1 / 33.6: one draft spends one point from the track paying for both armies.
export const draftManpowerTrack = (power: Power, space: SpaceId): "manpower" | "secondaryManpower" => {
  if (power === "UK" && (isIndianArmySpace(space) || isCwArmySpace(space))) return "secondaryManpower";
  if (power === "OT" && ottomanArmyTypeFor(space) === "arab") return "secondaryManpower";
  return "manpower";
};

const draftArmyCounters = (G: ImperialElegyState, power: Power, space: SpaceId): number | null => {
  if (power === "OT") return ottomanArmyCounterRemaining(G, ottomanArmyTypeFor(space));
  if (power === "UK") {
    const family = isIndianArmySpace(space) ? "indian" : isCwArmySpace(space) ? "cw" : "british";
    return ukArmyCounterRemaining(G, family);
  }
  return counterRemaining(G, power, "army");
};

const placeDraftArmy = (G: ImperialElegyState, power: Power, space: SpaceId): Unit => {
  const unit = placeUnit(G, power, "army", space, 1);
  if (power === "UK" && isIndianArmySpace(space)) unit.flags = {indian: true};
  if (power === "UK" && isCwArmySpace(space)) unit.flags = {cw: true};
  if (power === "OT" && ottomanArmyTypeFor(space) === "arab") unit.flags = {arab: true};
  if (power === "UK") markFirstArmyIfMissing(G, unit);
  return unit;
};

const draftHomeKey = (G: ImperialElegyState, power: Power, space: SpaceId, first: SpaceId | null): boolean =>
  space !== first && isKeySpace(G, space) && ownsKey(G, space, power) && isHomeSpace(G, space, power) &&
  !G.spaces[space].trench && !hasLiveRebelArmy(G, space) &&
  !(space === "india" && G.powers.UK.indiaIndependent);

/** 27.5.2: enforce the same placement restrictions before and after paying for a draft. */
const gwDraftSpaceAllowed = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  first: SpaceId | null,
): boolean => {
  if (!draftHomeKey(G, power, space, first)) return false;
  const track = draftManpowerTrack(power, space);
  const ukColonial = power === "UK" && track === "secondaryManpower";
  // 33.2.2: after independence the UK keeps at most one Indian army, so a draft
  // may rebuild that one (Bengal only, since India is no longer controllable).
  if (power === "UK" && isIndianArmySpace(space) && G.powers.UK.indiaIndependent &&
      indianArmies(G).length >= INDIAN_ARMY_INDEPENDENCE_CAP) return false;
  if (!ukColonial && !isTerritorialKeyForPower(G, space, power)) return false;
  if (power === "OT" && track === "manpower" &&
      SPACES[space].nationalities?.some((n) => !["Turkish", "Turks"].includes(n))) return false;
  if (first !== null && (track !== draftManpowerTrack(power, first) || draftArmyCounters(G, power, space) === 0)) return false;
  return armyEndProblem(G, space, 1) === null;
};

/** 27.5.2: every legal space for a draft, in printed map order. */
export const gwDraftSpaces = (
  G: ImperialElegyState,
  power: Power,
  first: SpaceId | null = null,
): SpaceId[] => Object.keys(G.spaces).filter((space) => gwDraftSpaceAllowed(G, power, space, first));

/** 27.5.2 EF substitution: one drafted army may be replaced by an EF. */
export interface GwDraftEfChoice {
  space: SpaceId;
  kind: "expeditionary" | "eliteColonialEf";
}

/** 27.5.2: an EF needs a controlled home key without a trench, plus a LoC for colonial keys. */
export const gwDraftEfChoices = (
  G: ImperialElegyState,
  power: Power,
  first: SpaceId | null = null,
): GwDraftEfChoice[] => {
  if (counterRemaining(G, power, "expeditionary") === 0) return [];
  const out: GwDraftEfChoice[] = [];
  const elite = canRebuildEliteColonialEf(G, power);
  for (const space of Object.keys(G.spaces).sort()) {
    if (!draftHomeKey(G, power, space, first)) continue;
    if (keyTypeForPower(G, space, power) === "colonial" && !hasLoc(G, power, space)) continue;
    out.push({space, kind: "expeditionary"});
    if (elite) out.push({space, kind: "eliteColonialEf"});
  }
  return out;
};

/** 27.5.2: FR may rebuild the Zouaves in Algeria (33.3) instead of a drafted army — FR only, no trench, counter out of play. */
export const gwDraftZouaveChoice = (
  G: ImperialElegyState,
  power: Power,
  first: SpaceId | null,
): {space: SpaceId} | null => {
  if (power !== "FR") return null;
  const space: SpaceId = "algeria";
  if (!draftHomeKey(G, power, space, first) || !hasLoc(G, power, space)) return null;
  if (Object.values(G.units).some((unit) => unit.kind === "zouave" && unit.owner === "FR")) return null;
  if (armyEndProblem(G, space, 1) !== null) return null;
  return {space};
};

/** 27.5.2 pre-flight checks, shared by the action row and the move so no refused draft is offered. */
export interface GwDraftProblem {
  error: GwFlowError;
  message: string;
}

export const gwDraftProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  first: SpaceId | null = null,
): GwDraftProblem | null => {
  if (!gwDraftSpaceAllowed(G, power, space, first)) {
    return {
      error: "invalidTarget",
      message: "A draft needs a controlled home key with room for one more army and no trench battle marker (27.5.2)",
    };
  }
  if ((G.powers[power][draftManpowerTrack(power, space)] ?? 0) < 1) {
    return {error: "noManpower", message: "Not enough manpower to draft"};
  }
  const remaining = draftArmyCounters(G, power, space);
  if (remaining === 1) {
    if (gwDraftEfChoices(G, power, space).length || gwDraftZouaveChoice(G, power, space) ||
        gwDraftMinorChoices(G, power, space).length) return null;
    // Indian and Commonwealth armies have different counters but share one track.
    if (power === "UK" && draftManpowerTrack(power, space) === "secondaryManpower" &&
        gwDraftSpaces(G, power, space).some((other) => isCwArmySpace(other) !== isCwArmySpace(space))) return null;
  }
  if (remaining !== null && remaining < 2) {
    return {error: "noCounter", message: `${power} does not have enough army counters for a draft`};
  }
  return null;
};

/** 27.5.2: an allied minor power's army may replace one of the drafted armies. */
export interface GwDraftMinorChoice {
  minor: string;
  space: SpaceId;
}

const gwDraftMinorSpaceAllowed = (
  G: ImperialElegyState,
  power: Power,
  minor: string,
  space: SpaceId,
  first: SpaceId | null,
): boolean => {
  if (space === first) return false;
  if (minorController(G, minor) !== power) return false;
  const state = G.spaces[space];
  const def = SPACES[space];
  if (!state || !def || isNavalBox(space)) return false;
  if (state.control !== minor) return false;
  if (def.minorHome !== minor && MINOR_POWER_HOMES[minor] !== space) return false;
  if (state.trench) return false;
  if (!friendlySpace(G, space, power)) return false;
  return armyEndProblem(G, space, 1) === null;
};

/** 27.5.2: an allied minor's army may replace one drafted army, built in that minor's home space. */
export const gwDraftMinorChoices = (
  G: ImperialElegyState,
  power: Power,
  first: SpaceId | null = null,
): GwDraftMinorChoice[] => {
  const out: GwDraftMinorChoice[] = [];
  const minors = [...new Set([
    ...Object.keys(MINOR_POWER_HOMES),
    ...Object.values(G.spaces)
      .filter((state) => state.ally === power && state.control !== null && state.control !== power && !isPower(state.control))
      .map((state) => String(state.control)),
  ])].sort();
  for (const minor of minors) {
    if (minor === "IT" || minor === "US") continue;
    if (!nonPlayerHasCounterFor(G, minor, "army")) continue;
    for (const space of Object.keys(G.spaces).sort()) {
      if (gwDraftMinorSpaceAllowed(G, power, minor, space as SpaceId, first)) {
        out.push({minor, space: space as SpaceId});
      }
    }
  }
  return out;
};

const gwDraftMinorAllowed = (
  G: ImperialElegyState,
  power: Power,
  minor: string,
  space: SpaceId,
  first: SpaceId | null,
): boolean => gwDraftMinorChoices(G, power, first).some(
  (choice) => choice.minor === minor && choice.space === space,
);

/** Re-validate an EF substitution choice (the same rule the options use). */
const gwDraftEfAllowed = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  first: SpaceId | null,
  kind: GwDraftEfChoice["kind"],
): boolean => gwDraftEfChoices(G, power, first).some(
  (choice) => choice.space === space && choice.kind === kind,
);

/** 27.5.2: the second drafted army; a null choice forfeits it after the first army and the cost are applied. */
export const resolveGwDraftSecond = (
  G: ImperialElegyState,
  _ctx: Ctx | undefined,
  pending: PendingDecision,
  choice: string | null,
): boolean => {
  const first = typeof pending.context?.space === "string" ? (pending.context.space as SpaceId) : null;
  if (choice === null) {
    G.pending = null;
    log(G, pending.power, "gwDraftSecondForfeited", {space: first, reason: "declined"});
    return true;
  }
  let space: SpaceId;
  let kind: "army" | "expeditionary" | "eliteColonialEf" | "minorArmy" | "zouave" = "army";
  let minor: string | null = null;
  if (choice.startsWith("zouave:")) {
    const candidate = gwDraftZouaveChoice(G, pending.power, first);
    space = choice.slice("zouave:".length) as SpaceId;
    if (candidate === null || candidate.space !== space) return false;
    kind = "zouave";
  } else if (choice.startsWith("minor:")) {
    const rest = choice.slice("minor:".length);
    const separator = rest.indexOf(":");
    if (separator < 1) return false;
    minor = rest.slice(0, separator);
    space = rest.slice(separator + 1) as SpaceId;
    kind = "minorArmy";
    if (!gwDraftMinorAllowed(G, pending.power, minor, space, first)) return false;
  } else if (choice.startsWith("ef:")) {
    space = choice.slice("ef:".length) as SpaceId;
    kind = "expeditionary";
    if (!gwDraftEfAllowed(G, pending.power, space, first, kind)) return false;
  } else if (choice.startsWith("eliteEf:")) {
    space = choice.slice("eliteEf:".length) as SpaceId;
    kind = "eliteColonialEf";
    if (!gwDraftEfAllowed(G, pending.power, space, first, kind)) return false;
  } else {
    space = choice as SpaceId;
    if (!gwDraftSpaceAllowed(G, pending.power, space, first)) return false;
  }
  let unit: Unit | null;
  if (minor !== null) unit = placeNonPlayerCounter(G, minor, "minorArmy", space, 1);
  else if (kind === "army") unit = placeDraftArmy(G, pending.power, space);
  else if (kind === "eliteColonialEf") unit = placeEliteColonialEf(G, pending.power, space);
  else unit = placeUnit(G, pending.power, kind, space, 1);
  if (!unit) return false;
  G.pending = null;
  log(G, pending.power, "gwDraftSecond", {space, unit: unit.id, first, kind, ...(minor ? {minor} : {})});
  return true;
};

const moveUnit = (G: ImperialElegyState, unit: Unit, to: SpaceId): void => {
  const from = unit.space;
  if (from && G.spaces[from]) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
  }
  G.spaces[to].units.push(unit.id);
  unit.space = to;
};


/** BFS across friendly land spaces.  Rail movement is limited to that network. */
const friendlyLandPath = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => {
  if (from === to) return false;
  if (!landSpace(G, from) || !landSpace(G, to)) return false;
  // 28.1.5: rail may also be "moved into" a trench battle space, which by definition may
  // hold the opposing side's units; only the path to it must stay on friendly rail.
  const markerDestination = Boolean(G.spaces[to]?.trench);
  if (!railPassable(G, power, from) || (!railPassable(G, power, to) && !markerDestination)) return false;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || !landSpace(G, next)) continue;
      const connection = connectionBetween(current, next);
      // 15.2.5: rail may not use a severe connection, in the Great War either.
      if (!connection || connection.type === "sea" || connection.type === "severe") continue;
      if (connection.type === "tsrr" && !tsrrConnectionUsable(G, power)) continue;
      if (!railPassable(G, power, next) && !(next === to && markerDestination)) continue;
      if (next === to) return true;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 30.1: rail follows the friendly network; a formerly controlled space joins only once occupied. */
const railPassable = (G: ImperialElegyState, power: Power, space: SpaceId): boolean =>
  maneuverFriendly(G, space, power) ||
  (isFormerlyControlledSpace(G, space) && formerlyControlledRailAllowed(G, power, space));

/** The same search without 30.1's occupation requirement, to report that specific block. */
const railReachableIgnoringOccupation = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => {
  if (from === to) return false;
  if (!landSpace(G, from) || !landSpace(G, to)) return false;
  const passable = (space: SpaceId): boolean =>
    railPassable(G, power, space) || formerlyControlledMarchAllowed(G, power, space);
  if (!passable(from) || !passable(to)) return false;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || !landSpace(G, next)) continue;
      const connection = connectionBetween(current, next);
      if (!connection || connection.type === "sea" || connection.type === "severe") continue;
      if (connection.type === "tsrr" && !tsrrConnectionUsable(G, power)) continue;
      if (!passable(next)) continue;
      if (next === to) return true;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 12.3: the printed reason a planned GW naval route was refused. */
const navalPathFailure = (reason: string): string => {
  switch (reason) {
    case "enemyPort":
      return "An enemy port needs a naval battle, not a maneuver";
    case "suezClosed":
    case "suezBlocked":
      return "The Suez Canal is closed to this move";
    case "dardanellesDenied":
      return "The Dardanelles controller is at war with the mover";
    case "notNavalSpace":
    case "unknownSpace":
      return "Naval units must end in a naval box or port";
    case "enemyBox":
      return "An enemy-occupied naval box is not a stepping stone";
    case "usSouth":
      return "Only the US can have units in the South space";
    default:
      return "No legal naval route to that destination under one NMP";
  }
};

const navalDestinationAllowed = (
  G: ImperialElegyState,
  destinations: Power[],
  to: SpaceId,
): boolean => {
  if (!G.spaces[to]) return false;
  if (isNavalBox(to)) return true;
  return destinations.some((p) => friendlySpace(G, to, p));
};

// ------------------------------------------------------------------ planning

/** Start (or restart) GW planning: keep/deal cards, mark combat cards faceup, reset budgets and per-turn flags.  Winter owns the turn advance. */
export const beginGwTurn = (G: ImperialElegyState, ctx: Ctx): GwBeginResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  const gw = G.gw;
  const turn = gw.turn;
  const dealt: Partial<Record<Power, CardId>> = {};
  const faceupCombat: FaceupCombatMap = {};
  const budgets: Partial<Record<Power, number>> = {};
  // The phase onBegin hook may run after `resolveGwWinter` began this step, so
  // budgets (and the one-shot bonus CP) are set once per GW turn; dealing and trench placement stay idempotent.
  const firstBudgetPass = gw.budgetTurn !== turn;

  gw.bonusImpulses = [];
  delete gw.impulse;
  delete gw.neutralImpulses;
  gw.majorPassed = {};
  G.flags.gwBonusImpulse = false;
  G.flags.gwAllyImpulse = "";
  // 26.2: the US has a 4 CP and Italy a 2 CP war budget every GW turn.
  if (firstBudgetPass) {
    gw.usBudget = 4;
    gw.italyBudget = 2;
  }
  delete G.flags[FACEUP_COMBAT_FLAG];
  // 26.1: facedown GW combat cards flip faceup here and are usable by the player they sit in front of this turn.
  flipFacedownGwCombatCards(G);
  for (const power of POWERS) {
    const p = G.powers[power];
    p.flags.passedGw = false;
    p.flags.gwActionsThisImpulse = 0;
    p.flags.gwCpTransferDone = false;
    // Clear markers written by older saves; the source of truth is G.flags.
    delete p.flags.gwFaceupCombat;
    // War budget is the GW budget; the limited-war budget is reset here.
    const secondEmpireBonus = power === "FR" && p.government === "secondEmpire" ? 1 : 0;
    if (firstBudgetPass) {
      // 29.1: never plan from industry above the (possibly reduced) maximum.
      p.industry = Math.min(p.industry, maxIndustryOf(G, power));
      const bonus = Number(gw.bonusCp?.[power] ?? 0);
      p.gwBudget = Math.max(2, p.industry) + secondEmpireBonus + (Number.isFinite(bonus) ? bonus : 0);
    }
    p.warBudget = 0;
    budgets[power] = p.gwBudget ?? 0;
  }
  if (firstBudgetPass) {
    gw.bonusCp = {};
    gw.budgetTurn = turn;
    // 26.2: the US may make its own one-CP planning transfer each turn.
    delete G.flags.usCpTransferDone;
  }

  // 28.1: "At the start of GW turn 1 all keys automatically contain trenches." Turn 0 has none; idempotent, so a repeated planning begin keeps the terrain.
  if (turn >= 1) {
    let placed = 0;
    for (const def of Object.values(SPACES)) {
      // A printed key is any key/capital/subcapital, including minor-power home keys (they have no player `keyType`).
      if (def.type !== "key" && def.type !== "capital" && def.type !== "subcapital") continue;
      const state = G.spaces[def.id];
      if (!state) continue;
      // 32.5: rebel spaces never contain trenches.
      if (state.rebellion) {
        state.trenchLine = false;
        delete gw.trenches[def.id];
        continue;
      }
      const hadLine = state.trenchLine === true;
      state.trenchLine = true;
      if (!hadLine) placed += 1;
      // 28.1's automatic trench is terrain, not a 28.1.1 battle marker: the War
      // tab reads `gw.trenches` as the marker list, and only `setTrenchBattleMarker` writes that record.
    }
    if (placed > 0) log(G, undefined, "trenchesPlaced", {turn, count: placed});
  }

  // Clean a GW card that leaked into the action discard (older saves or the
  // generic GW-event path) into the GW discard: the action discard is reshuffled into the ACTION deck, where a GW card must never be.
  const greatWarIds = new Set(CARDS.greatWar.map((card) => card.id));
  const strayGw = G.discard.filter((id) => greatWarIds.has(id));
  if (strayGw.length > 0) {
    gw.discard = [...new Set([...(gw.discard ?? []), ...strayGw])];
    G.discard = G.discard.filter((id) => !greatWarIds.has(id));
  }
  // GW-01/GW-02 reminder cards stay in front of the active player through their
  // next turn (dueTurn); once that turn has ended they rejoin the GW discard
  // before the 26.0 reshuffle below.
  for (const power of POWERS) {
    const gwReminders = (G.powers[power].reminders ?? []).filter((id) => greatWarIds.has(id));
    for (const id of gwReminders) {
      const due = gw.gwReminderDue?.[id];
      if (due !== undefined && turn <= due) continue;
      G.powers[power].reminders = (G.powers[power].reminders ?? []).filter((c) => c !== id);
      if (gw.gwReminderDue) delete gw.gwReminderDue[id];
      gw.discard = [...new Set([...(gw.discard ?? []), id])];
    }
  }
  // 26.0: "At the start of the planning step reshuffle the GW discard pile into
  // the GW card deck, then deal ... one GW card."  Runs once per planning step so a re-entrant phase hook cannot deal a second card.
  if (firstBudgetPass && (gw.discard?.length ?? 0) > 0) {
    const reshuffled = [...new Set(gw.discard)];
    gw.discard = [];
    log(G, undefined, "deckReshuffled", {deck: reshuffled.length});
  }
  // The pool is the printed GW deck minus removed and held cards; a card held over from last turn is kept.
  const held = new Set<CardId>();
  // Cards in front of a player are out of the deck until played (26.1).
  for (const entry of gwCombatCardsInFront(G)) held.add(entry.cardId);
  // Neither discard pile is dealt: a just-played GW-05/GW-06 must not come straight back to a player.
  for (const id of gw.discard ?? []) held.add(id);
  for (const id of G.discard) if (greatWarIds.has(id)) held.add(id);
  // GW-01/GW-02 still serving as reminders are not available to deal.
  for (const power of POWERS) {
    for (const id of G.powers[power].reminders ?? []) if (greatWarIds.has(id)) held.add(id);
  }
  for (const power of POWERS) {
    const p = G.powers[power];
    const card = p.gwCard;
    if (card === null || card === undefined) continue;
    // Defensive cleanup for older saves: removed or duplicated cards go back to the pool instead of being kept faceup forever.
    if (G.removed.includes(card) || held.has(card)) {
      p.gwCard = null;
      continue;
    }
    held.add(card);
  }
  const pool = CARDS.greatWar
    .map((card) => card.id)
    .filter((id) => !G.removed.includes(id) && !held.has(id));

  for (const power of POWERS) {
    if (G.powers[power].eliminated) continue;
    const p = G.powers[power];
    if (!p.gwCard) {
      if (pool.length === 0) continue;
      const index = Math.max(0, Math.min(pool.length - 1, die(ctx, pool.length) - 1));
      const [card] = pool.splice(index, 1);
      p.gwCard = card;
      dealt[power] = card;
    }
  }
  // Only cards lying in front of a player are faceup combat cards (26.1).  Held GW cards (including GW-05) are not marked faceup; a holder may have both GW-03 and GW-04.
  Object.assign(faceupCombat, faceupFromInFront(G));
  G.flags[FACEUP_COMBAT_FLAG] = serializeFaceupCombat(faceupCombat);
  // The Italy card is one-shot per play, not per game: once the wave's own
  // decision (or the previous card resolution) closes, restore it to the pool.
  delete G.flags.italianNationalistWaveApplied;

  // 33.2 Rapid Deployment: ensure a UK belligerent has its GW grant when a new turn opens (joining neutrals also receive it on entry).
  if (gw.belligerents.includes("UK")) grantRapidDeployment(G, "gw");
  // 33.2 "Join Your Country's Army!": outbreak armies are placed in London in the Planning Step of GW turn 1, even if the UK is neutral here.
  const joinArmies = placeJoinYourCountrysArmy(G);
  if (joinArmies > 0) log(G, "UK", "joinYourCountrysArmy", {armies: joinArmies});

  G.phase = "gwPlanning";
  G.cpRemaining = 0;
  G.impulseCard = null;
  const firstIndex = firstLivingOrderIndex(G);
  const firstPower = firstIndex >= 0 ? (gw.order[firstIndex] as Power) : null;
  if (firstPower) G.activePower = firstPower;
  G.turnIndex = firstIndex >= 0 ? firstIndex : 0;
  // `beginGwTurn` is re-runnable, so the history line is written once per turn.
  if (G.flags.gwPlanningLoggedTurn !== turn) {
    log(G, undefined, "gwPlanning", {turn});
    G.flags.gwPlanningLoggedTurn = turn;
  }
  return {
    ok: true,
    turn,
    phase: "gwPlanning",
    dealt,
    faceupCombat,
    budgets,
    order: gw.order,
    firstPower,
    usIn: gw.usIn,
    italyIn: gw.italyIn,
  };
};

/** 33.2 / 25.6.1: at the start of GW turn 1's Planning Step, place the UK's outbreak armies in London free at full strength. */
export const placeJoinYourCountrysArmy = (G: ImperialElegyState): number => {
  if (!G.gw?.active) return 0;
  if (G.gw.turn < 1) return 0;
  const pending = Number(G.powers.UK.flags.joinYourCountrysArmyPending ?? 0);
  if (!Number.isFinite(pending) || pending <= 0) return 0;
  const count = Math.floor(pending);
  delete G.powers.UK.flags.joinYourCountrysArmyPending;
  let placed = 0;
  for (let i = 0; i < count; i += 1) {
    // 4.2 / 33.2: the free outbreak armies are British standing-army counters;
    // never exceed the printed British family even if counters were used since the outbreak.
    if (ukArmyCounterRemaining(G, "british") <= 0) break;
    // Full-strength British armies: 33.2 says the free outbreak armies cost no manpower.
    const unit = placeUnit(G, "UK", "army", "london", 2);
    markFirstArmyIfMissing(G, unit);
    placed += 1;
  }
  // The printed reminder counter; it also records that the placement ran.
  G.powers.UK.flags.joinYourCountrysArmy = true;
  return placed;
};

/** Leave planning and enter the maneuver step at the first living order slot. */
export const startGwManeuver = (G: ImperialElegyState, ctx: Ctx): GwManeuverBeginResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwPlanning") return fail("wrongPhase", "Not in the GW planning step");
  if (G.pending !== null) return fail("pending", "A pending decision blocks the maneuver step");
  // 25.7: the GW turn 0 alliance orders are revealed when the maneuver begins; an
  // alliance that did not submit rolls its order off, and later years never rebuild (30.1 owns the order then).
  if (G.gw.turn === 0 && G.gw.orderChoice) {
    // 25.7: "The alliances set their turn order secretly and then reveal them
    // simultaneously. … If players cannot decide, use a die roll to determine the order."
    // An alliance that submitted no order rolls it off here; the stored roll replaces the
    // old 4.3 seat-order default so later years and 30.1 keep the same sequence.
    const rolled = new Set<"te" | "ta">();
    for (const side of ["te", "ta"] as const) {
      if (G.gw.orderChoice[side] !== null) continue;
      if (rollGwAllianceOrder(G, ctx, side) !== null) rolled.add(side);
    }
    rebuildGwOrder(G);
    for (const side of ["te", "ta"] as const) {
      const order = G.gw.orderChoice[side];
      if (order === null) continue;
      const power = (side === "te" ? G.gw.te : G.gw.ta)[0];
      log(G, power, "gwOrderChosen", {side, order: order.join(","), rolled: rolled.has(side)});
    }
  }
  const index = firstLivingOrderIndex(G);
  const power = index >= 0 ? (G.gw.order[index] as Power) : null;
  if (!power) return fail("invalidOrder", "The GW order has no living power");
  for (const p of POWERS) G.powers[p].flags.passedGw = false;
  // 15.2.3/29.3: the maneuver step begins a new impulse.
  advanceGwEntryLocks(G, power);
  clearDeployedThisImpulse(G);
  G.phase = "gwManeuver";
  G.cpRemaining = 0;
  G.activePower = power;
  G.turnIndex = index;
  G.flags.gwBonusImpulse = false;
  G.flags.gwAllyImpulse = "";
  beginGwImpulse(G, power);
  log(G, undefined, "gwManeuver", {turn: G.gw.turn});
  // 34.4.5 (errata): a bot belligerent redeploys for free before the first impulse, before upkeep and the 15.1 battles so both use the new positions.
  botFreeRedeployment(G, ctx, gwBotPowers(G), `gw:${G.gw.turn}`);
  // 30.1 can replace the first player with a bonus marker. That slot must also act at the beginning of subsequent years, before the first living player.
  if (G.gw.order.slice(0, index).includes("bonus")) {
    G.turnIndex = G.gw.order.length - 1;
    const first = advanceGwImpulse(G, ctx);
    if (!first.ok) return first;
    // 15.1: opposing fleets sharing a naval box fight before any impulse action.
    beginNavalStartBattles(G, ctx, gwInitiativeOrder(G));
    return {
      ok: true, power: first.power ?? power, index: first.index, order: G.gw.order,
      awaitingBonusChoice: first.kind === "choice",
    };
  }
  markSuperiorStaffWorkGwImpulse(G);
  delete G.flags.impulseUpkeepStamp;
  beginImpulseUpkeep(G, ctx, power);
  // 9.1.3 (reserved responses): the first GW impulse's window opens here; fire
  // before the 15.1 battle below, whose open battle would shut the window.
  if (G.pending === null && G.battle === null) fireReservedResponses(G, ctx);
  // 15.1: opposing fleets sharing a naval box fight immediately.  A pending
  // upkeep decision leaves the contacts queued; `resolvePending` drains them once that decision closes.
  beginNavalStartBattles(G, ctx, gwInitiativeOrder(G));
  return {ok: true, power, index, order: G.gw.order};
};

/** CP transfer during planning: one belligerent hands budget to an ally, once per step and only within the side. */
export const transferGwBudget = (
  G: ImperialElegyState,
  ctx: Ctx,
  from: Power,
  to: Power,
  amount: number,
): GwTransferResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwPlanning") return fail("wrongPhase", "CP can only be transferred in planning");
  if (from === to) return fail("invalidTarget", "A power cannot transfer CP to itself");
  if (amount !== 1) return fail("invalidTarget", "26.2 permits transferring exactly one CP");
  if (!G.powers[from] || !G.powers[to]) return fail("invalidTarget", "Unknown power");
  if (G.powers[from].eliminated || G.powers[to].eliminated) return fail("eliminated", "Eliminated powers cannot transfer CP");
  if (!G.gw.belligerents.includes(from) || !G.gw.belligerents.includes(to)) {
    return fail("notBelligerent", "Both powers must be GW belligerents");
  }
  const sideFrom = sideOf(G, from);
  const sideTo = sideOf(G, to);
  if (sideFrom === null || sideFrom !== sideTo) return fail("notAllied", "CP can only be transferred to an ally");
  if (!hasLoc(G, from, capitalOf(G, to))) return fail("invalidTarget", "26.2 requires a line of communication to the recipient");
  const p = G.powers[from];
  if (p.flags.gwCpTransferDone === true) return fail("alreadyUsed", "This power already transferred CP this turn");
  const fromBefore = p.gwBudget ?? 0;
  if (fromBefore < amount) return fail("insufficientBudget", "Not enough GW budget to transfer");
  const toBefore = G.powers[to].gwBudget ?? 0;
  p.gwBudget = fromBefore - amount;
  G.powers[to].gwBudget = toBefore + amount;
  p.flags.gwCpTransferDone = true;
  log(G, from, "gwCpTransfer", {to, amount});
  return {
    ok: true,
    from,
    to,
    amount,
    fromBefore,
    fromAfter: p.gwBudget,
    toBefore,
    toAfter: G.powers[to].gwBudget,
  };
};

/** 26.2: the US traces a LoC from The South through friendly spaces (5.6); `minorHasLoc` cannot serve it. */
const usTransferLoc = (G: ImperialElegyState, target: SpaceId): boolean => {
  if (!G.gw) return false;
  const usSide = allySide(G, "US");
  if (usSide === null) return false;
  const sidePowers = usSide === "te" ? G.gw.te : G.gw.ta;
  const representative = sidePowers[0];
  if (representative === undefined) return false;
  const start: SpaceId | null = G.spaces["the-south"] !== undefined ? "the-south" : null;
  if (start === null || G.spaces[start].control !== "United States") return false;
  const friendlyLand = (space: SpaceId): boolean => {
    const state = G.spaces[space];
    if (!state) return false;
    if (state.control === "United States" || state.occupiedBy === "United States") return true;
    for (const owner of [state.control, state.occupiedBy]) {
      if (isPower(owner) && (owner === representative || sidePowers.includes(owner))) return true;
    }
    return false;
  };
  const enemyShips = (box: SpaceId): boolean =>
    (G.spaces[box]?.units ?? []).some((id) => {
      const unit = G.units[id];
      return Boolean(unit) && unit!.naval === true && !ownerFriendlyTo(G, representative, unit!.owner);
    });
  const visited = new Set<SpaceId>([start]);
  const queue: SpaceId[] = [start];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      const def = SPACES[next];
      if (!def) continue;
      if (next === target) return true;
      if (def.type === "navalBox") {
        if (enemyShips(next)) continue;
      } else if (!friendlyLand(next)) {
        continue;
      }
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 26.2: belligerents and the US may give 1 CP to an ally with a LoC; the US side performs it (`G.flags.usCpTransferDone`). */
export const transferGwMajorBudget = (
  G: ImperialElegyState,
  _ctx: Ctx,
  to: Power,
  amount = 1,
): GwTransferResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwPlanning") return fail("wrongPhase", "CP can only be transferred in planning");
  if (amount !== 1) return fail("invalidTarget", "26.2 permits transferring exactly one CP");
  if (!G.gw.usIn) return fail("notBelligerent", "The US is not in the Great War");
  if (!G.powers[to] || G.powers[to].eliminated) return fail("invalidTarget", "Unknown or eliminated recipient");
  const usSide: GwSide | null = allySide(G, "US");
  if (usSide === null || sideOf(G, to) !== usSide) {
    return fail("notAllied", "The US can only transfer CP to an ally");
  }
  if (!usTransferLoc(G, capitalOf(G, to))) {
    return fail("invalidTarget", "26.2 requires a line of communication to the recipient");
  }
  if (G.flags.usCpTransferDone === true) return fail("alreadyUsed", "The US already transferred CP this turn");
  const fromBefore = G.gw.usBudget ?? 0;
  if (fromBefore < amount) return fail("insufficientBudget", "Not enough US budget to transfer");
  const toBefore = G.powers[to].gwBudget ?? 0;
  G.gw.usBudget = fromBefore - amount;
  G.powers[to].gwBudget = toBefore + amount;
  G.flags.usCpTransferDone = true;
  log(G, undefined, "gwCpTransfer", {to, amount, major: "US"});
  return {
    ok: true,
    from: "US",
    to,
    amount,
    fromBefore,
    fromAfter: G.gw.usBudget,
    toBefore,
    toAfter: G.powers[to].gwBudget,
  };
};

/** Reveal this power's current GW card if it is a combat card. */
export const revealGwCombatCard = (G: ImperialElegyState, power: Power): GwRevealResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  const p = G.powers[power];
  if (!p) return fail("invalidTarget", `Unknown power ${power}`);
  const cardId = p.gwCard;
  if (!cardId) return fail("noCard", `${power} has no GW card`);
  // GW-03/GW-04 have the facedown in-front lifecycle (26.1); GW-06 is printed as
  // a response but played as a combat card, so it may be revealed too.  GW-05's event mode flips another card instead.
  if (cardId !== "IE-GW-03" && cardId !== "IE-GW-04" && cardId !== "IE-GW-06") {
    return fail("invalidCard", "Only GW combat cards can be faceup");
  }
  const cards = faceupCombatCards(G);
  cards[power] = cardId;
  G.flags[FACEUP_COMBAT_FLAG] = serializeFaceupCombat(cards);
  log(G, power, "gwCombatCardFaceup", {card: cardId});
  return {ok: true, power, cardId};
};

/** Faceup combat cards for this turn; `syncFlag` is off for `playerView`, which may receive frozen state. */
export const faceupCombatCards = (G: ImperialElegyState, syncFlag = true): FaceupCombatMap => {
  // `G.gw.combatCardsInFront` is authoritative (26.1): it changes immediately,
  // unlike the turn-start flag snapshot.  `playerView` also calls this for legacy saves, where the flag bag can be missing, so read it through a local.
  const flags = G.flags as Record<string, boolean | number | string> | undefined;
  const live = faceupFromInFront(G);
  if (Object.keys(live).length > 0) {
    if (syncFlag && flags !== undefined && flags !== null) {
      try {
        flags[FACEUP_COMBAT_FLAG] = serializeFaceupCombat(live);
      } catch {
        // Frozen master state (playerView): the flag sync is only a cache.
      }
    }
    return live;
  }
  // Fallback for saves/tests that only seeded the public flag.
  return parseFaceupCombat(flags?.[FACEUP_COMBAT_FLAG]);
};

export interface GwCombatFlipSuccess {
  ok: true;
  /** Player the flipped card sits in front of (and now may use). */
  holder: Power;
  cardId: CardId;
}

export type GwCombatFlipResult = GwCombatFlipSuccess | GwFailure;

/** 26.1: GW-05 may be played to flip one facedown combat card faceup; the caller consumes GW-05. */
export const flipFaceDownGwCombatCard = (
  G: ImperialElegyState,
  holder?: Power,
  cardId?: CardId,
): GwCombatFlipResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (facedownGwCombatCards(G).length === 0) {
    return fail("noCard", "No facedown GW combat card is available to flip");
  }
  const entry = flipGwCombatCardFaceup(G, holder, cardId);
  if (!entry) return fail("invalidCard", "That card is not a facedown GW combat card");
  log(G, entry.holder, "gwCombatCardFlipped", {card: entry.cardId});
  return {ok: true, holder: entry.holder, cardId: entry.cardId};
};

/** GW-05's non-battle mode: flip one facedown in-front card; the caller consumes GW-05. */
export const chooseGw05FlipCard = (
  G: ImperialElegyState,
  cardId?: CardId,
): GwCombatFlipResult => {
  const facedown = facedownGwCombatCards(G);
  if (facedown.length === 0) {
    return fail("noCard", "No facedown GW combat card is available to flip");
  }
  const target = cardId === undefined
    ? facedown[0]
    : facedown.find((entry) => entry.cardId === cardId);
  if (!target) return fail("invalidCard", "That card is not a facedown GW combat card");
  return flipFaceDownGwCombatCard(G, target.holder, target.cardId);
};

// ------------------------------------------------------------------ impulses

/** Resume a saved 25.7.1 alliance choice without replaying impulse upkeep. */
export const resolveGwBonusImpulse = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): GwImpulseResult => {
  const context = pending.context;
  const index = context?.index;
  const candidates = bonusImpulseCandidates(G);
  if (
    !G.gw?.active || G.phase !== "gwManeuver" || G.battle !== null ||
    G.pending?.id !== pending.id || pending.kind !== "gwBonusImpulse" ||
    context?.turn !== G.gw.turn || context?.order !== JSON.stringify(G.gw.order) ||
    context?.previousIndex !== G.turnIndex || context?.previousPower !== G.activePower ||
    typeof index !== "number" || G.gw.order[index] !== "bonus" ||
    !candidates || context?.side !== candidates.side || pending.power !== candidates.powers[0] ||
    !pending.options.some((entry) => entry.id === optionId) ||
    (optionId !== "skip" && (!isPower(optionId) || !candidates.powers.includes(optionId)))
  ) return fail("invalidTarget", "That bonus-impulse choice is no longer available");

  G.pending = null;
  if (optionId === "skip") {
    // The alliance passes the slot: no impulse, upkeep or budget change.
    G.turnIndex = index;
    log(G, pending.power, "gwBonusImpulseSkipped", {side: candidates.side, index});
    return advanceGwImpulse(G, ctx);
  }
  const power = optionId as Power;
  G.gw.bonusImpulses.push(power);
  return activateImpulse(G, ctx, power, index, true, "bonus", "bonus");
};

/**
 * Advance one impulse slot: `"bonus"` is the smaller alliance's extra impulse,
 * `"IT"`/`"US"` use the major's budget, and a pass never removes a slot.  The cursor is
 * `G.turnIndex` because a bonus impulse repeats the same power's slot.
 */
export const advanceGwImpulse = (G: ImperialElegyState, ctx: Ctx): GwImpulseResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwManeuver") return fail("wrongPhase", "Not in the GW maneuver step");
  if (G.pending !== null) return fail("pending", "A pending decision blocks the next impulse");
  // GW-10: the queued mode takes effect at the end of this impulse.  Not every
  // impulse boundary goes through `gwPass` (the bonus-slot skip, or a caller that
  // advances the cursor directly after finishing actions), so activate here too —
  // `activateGwExhaustion` is idempotent and clears the queue on first run.
  activateGwExhaustion(G);
  if (G.gw.neutralImpulses) {
    G.gw.neutralImpulses.index += 1;
    return nextGwNeutralImpulse(G, ctx);
  }
  const order = G.gw.order;
  if (order.length === 0) return fail("invalidOrder", "The GW order is empty");
  // 30.0 / 30.1: an eliminated power's slot becomes a bonus slot for its
  // alliance.  A seat eliminated while its impulse was open is still
  // `G.activePower`; advancing from the previous slot lets the bonus activation
  // find the alliance (25.7.1: any member may act or pass) instead of asking the dead seat forever.
  const deadSeatBonus =
    G.gw.order[G.turnIndex] === "bonus" &&
    !G.gw.belligerents.includes(G.activePower);
  let start = deadSeatBonus ? G.turnIndex - 1 : G.turnIndex;
  if (!Number.isInteger(start) || start < 0 || start >= order.length) {
    start = order.findIndex((slot) => isPower(slot) && slot === G.activePower);
  }
  // Finish remaining bonus/major slots before ending on consecutive passes; empty budgets need no further military activation.
  const budgetsEmpty = G.gw.belligerents.every((p) => G.powers[p].eliminated || (G.powers[p].gwBudget ?? 0) <= 0) &&
    (!G.gw.usIn || G.gw.usBudget <= 0) && (!G.gw.italyIn || G.gw.italyBudget <= 0);
  if (budgetsEmpty && gwMilitaryFinished(G)) return beginGwNeutralImpulses(G, ctx);
  const playersPassed = G.gw.belligerents.every((p) => G.powers[p].eliminated ||
    (G.powers[p].gwBudget ?? 0) <= 0 || G.powers[p].flags.passedGw === true);
  if (playersPassed) {
    for (let index = start + 1; index < order.length; index += 1) {
      const slot = order[index];
      if (slot === "bonus") {
        const extra = activateBonusSlot(G, ctx, order, index);
        if (extra) return extra;
      } else if ((slot === "IT" || slot === "US") && isEnteredAlly(G, slot) &&
        !G.gw.majorPassed?.[slot] && majorBudget(G, slot) > 0) {
        const side = allySide(G, slot);
        const controller = side ? pickSidePower(G, side) : null;
        if (controller) return activateImpulse(G, ctx, controller, index, true, "ally", slot);
      }
    }
    if (gwMilitaryFinished(G)) return beginGwNeutralImpulses(G, ctx);
  }
  for (let step = 1; step <= order.length; step += 1) {
    const index = (start + step) % order.length;
    const slot = order[index];
    if (slot === null || slot === undefined) continue;
    if (slot === "bonus") {
      const impulse = activateBonusSlot(G, ctx, order, index);
      if (impulse) return impulse;
      continue;
    }
    if (slot === "IT" || slot === "US") {
      if (!isEnteredAlly(G, slot)) continue;
      if (G.gw.majorPassed?.[slot] || majorBudget(G, slot) < 1) continue;
      const side = allySide(G, slot);
      if (!side) continue;
      const controller = pickSidePower(G, side);
      if (!controller) continue;
      return activateImpulse(G, ctx, controller, index, true, "ally", slot);
    }
    if (isPower(slot)) {
      if (G.powers[slot].eliminated) continue;
      if (!G.gw.belligerents.includes(slot)) continue;
      // A pass is only consecutive history; it does not withdraw a player.
      if ((G.powers[slot].gwBudget ?? 0) <= 0 && G.powers[slot].gwCard !== EXHAUSTION_CARD) continue;
      return activateImpulse(G, ctx, slot, index, false, "power", slot);
    }
  }
  if (gwMilitaryFinished(G)) return beginGwNeutralImpulses(G, ctx);
  return fail("noEligibleImpulse", "No living, unpassed power left in the order");
};

/** 27.4: one event-only window per neutral, in the normal six-player order. */
const nextGwNeutralImpulse = (G: ImperialElegyState, ctx: Ctx): GwImpulse => {
  const sequence = G.gw!.neutralImpulses!;
  while (sequence.index < sequence.order.length) {
    const power = sequence.order[sequence.index];
    if (!G.powers[power].eliminated && G.gw!.neutrals.includes(power)) {
      return activateImpulse(G, ctx, power, G.gw!.order.length + sequence.index, false, "neutral", power);
    }
    sequence.index += 1;
  }
  G.flags.gwAllyImpulse = "";
  return {ok: true, kind: "end", index: G.turnIndex, allPassed: true};
};

export const beginGwNeutralImpulses = (G: ImperialElegyState, ctx: Ctx): GwImpulse => {
  G.gw!.neutralImpulses = {order: POWERS.filter((p) => G.gw!.neutrals.includes(p) && !G.powers[p].eliminated), index: 0};
  return nextGwNeutralImpulse(G, ctx);
};

// ------------------------------------------------------------------ maneuver

/** 32.1: refuse a US army leaving North America before Mexico/Canada are occupied; logs the printed reason. */
const usNorthAmericaExitGuard = (
  G: ImperialElegyState,
  power: Power,
  units: readonly Unit[],
  to: SpaceId,
): GwFailure | null => {
  const blocked = units.filter((unit) => !usArmyMayLeaveNorthAmerica(G, unit, to));
  if (blocked.length === 0) return null;
  const check = usCanLeaveNorthAmerica(G);
  log(G, power, "gwUsNorthAmericaBlocked", {
    unitIds: blocked.map((unit) => unit.id).join(","),
    to,
    required: check.required.join(","),
    unoccupied: check.unoccupied.join(","),
  });
  const missing = check.unoccupied.map((id) => SPACES[id]?.name ?? id).join(" and ");
  return fail(
    "invalidTarget",
    `32.1: US armies cannot leave North America until ${missing || "Mexico and Canada"} are occupied`,
  );
};

/** Resolve one GW maneuver action for one budget point; `landBattle` delegates to the normal combat prompts. */
export const performGwManeuver = (
  G: ImperialElegyState,
  ctx: Ctx,
  request: GwManeuverRequest,
): GwManeuverResult => {
  const guard = requireManeuver(G, request.power);
  if ("ok" in guard) return guard;
  const power = request.power;
  const p = G.powers[power];
  const budget = guard.budget;
  const allowance = gwActionAllowance(G, power, request.kind);
  if (!allowance.ok) return fail("invalidTarget", allowance.reason);
  // 5.5.3 / 5.5.4 / 28.1.5: movement-end stacking and trench-exit rules.
  const destinationProblem = maneuverDestinationProblem(G, power, request);
  if (destinationProblem !== null) return fail("invalidTarget", destinationProblem);
  const major = gwAllyImpulseFor(G, power);
  if (major !== null && !["landBattle", "march", "rail", "naval", "refit", "refitFleet"].includes(request.kind)) {
    // A US/Italian impulse moves, fights and refits that major's own units. Player recruitment and joint operations cannot use the major's budget.
    return fail("invalidTarget", `Only movement and battles are possible during the ${major} impulse`);
  }
  const finish = (payload: Partial<GwManeuverSuccess> = {}): GwManeuverSuccess => {
    // 15.3: re-record occupation at the destination; the origin keeps its marker.
    if (request.kind === "march" || request.kind === "rail") {
      if (payload.to !== undefined) {
        // 30.0 / 32.2: a march or rail that takes (or clears) a key moves stability exactly
        // as a battle advance does, so read the holder before the occupation marker moves.
        const previousHolder = keyHolder(G, payload.to);
        recordOccupation(G, payload.to);
        applyGwKeyCapture(G, payload.to, previousHolder, power, ctx);
        // 32.2 / 30.2: "Decrease Italian stability by 1 whenever an enemy power occupies an
        // Italian home key" and "Surrender occurs immediately, not at the end of the turn".
        syncItalianHomeKeys(G, ctx);
        // GW-08/09: occupying an empty enemy key satisfies the attack condition.
        notePoliticalPressureOccupation(G, power, payload.to);
      }
    }
    recordGwAction(G, power, request.kind, allowance);
    if (allowance.funding === "staff") log(G, power, "superiorStaffWork", {space: payload.to, count: payload.unitIds?.length ?? 1, scope: "gw"});
    // 30.1 safety net: an enemy capital left occupied (normally a battle advance
    // through `finishBattle`, but also a forced or scripted occupation) surrenders its owner at once.
    resolveCapitalSurrenders(G, ctx);
    log(G, power, "gwManeuverAction", {kind: request.kind, ...payload, cost: allowance.cost});
    // 19.11: the maneuver that displaced enemy ships has finished, so its deferred interception windows and naval battles open now.
    resolveDeferredNavalWork(G, ctx);
    return {
      ok: true,
      kind: request.kind,
      power,
      cost: allowance.cost,
      budgetBefore: budget,
      budgetAfter: budget - allowance.cost,
      ...payload,
    };
  };

  switch (request.kind) {
    case "deploy": {
      const deployProblem = deployReserveSpaceProblem(G, power, request.space);
      if (deployProblem === "main-map") return fail("invalidTarget", "Deploy reserves needs a main-map land space");
      if (deployProblem === "control") return fail("invalidTarget", "Deploy reserves must be in a space you control or occupy");
      if (deployProblem === "land-loc") return fail("invalidTarget", "Deploy reserves needs a land-only LoC (15.2.3)");
      // 15.2.3: "deploy reserve armies equal to half their industry (with a
      // minimum of 1 and a maximum of 3)"; 27.5 lists the action unchanged, so one GW deploy may place the whole allowance.
      const limit = deployReserveLimit(G, power);
      // A box resident is deployable whether it is a reserve army or 25.6's bonus army (both live in the reserve box).
      const plan = planDeployReserves(G, power, request.space, limit);
      const available = plan.available;
      const room = plan.room;
      let chosen: string[];
      if (request.unitIds !== undefined) {
        if (!Array.isArray(request.unitIds) || request.unitIds.length === 0) {
          return fail("noReserve", "No reserve army was named");
        }
        chosen = [...request.unitIds];
        if (new Set(chosen).size !== chosen.length) return fail("invalidTarget", "A reserve army was named twice");
      } else if (request.unitId !== undefined) {
        // Legacy single-unit caller (board control, older tests).
        chosen = [request.unitId];
      } else {
        // Auto: the whole allowance, clamped by the space's remaining room.
        chosen = [...plan.chosen];
      }
      if (chosen.length === 0) return fail("noReserve", "No reserve army is available");
      if (chosen.length > limit) {
        return fail("invalidTarget", `15.2.3 permits at most ${limit} reserve armies in one deploy`);
      }
      for (const unitId of chosen) {
        const unit = G.units[unitId];
        if (!unit || unit.owner !== power || !available.includes(unitId)) {
          return fail("noReserve", "That unit is not in this power's reserve box");
        }
      }
      // 5.5.3: a deploy still cannot end overstacked.
      if (chosen.length > room || movementEndProblem(G, request.space, chosen.map((id) => G.units[id])) !== null) {
        return fail("invalidTarget", "That deploy would end overstacked (5.5.3)");
      }
      for (const unitId of chosen) {
        p.reserves = p.reserves.filter((id) => id !== unitId);
        const unit = G.units[unitId];
        unit.space = request.space;
        // 15.2.3: "An army that was placed using the deploy reserves action cannot attack, support, or move during the impulse it was placed."
        unit.flags = {...(unit.flags ?? {}), deployedThisImpulse: true};
        G.spaces[request.space].units.push(unitId);
      }
      // 25.6: an EC attached to one of the deployed reserves comes with it.
      const attached = deployAttachedEliteCorps(G, power, chosen, request.space);
      return finish({to: request.space, unitIds: [...chosen, ...attached]});
    }
    case "draft": {
      // 27.5.2: drafted reduced armies go in controlled home keys, one per space, without a trench battle marker and within the 5.5.1 stacking limit.
      const draftProblem = gwDraftProblem(G, power, request.space, null);
      if (draftProblem !== null) return fail(draftProblem.error, draftProblem.message);
      const track = draftManpowerTrack(power, request.space);
      p[track] = (p[track] ?? 0) - 1;
      const first = placeDraftArmy(G, power, request.space);
      const payload = finish({to: request.space, unitIds: [first.id]});
      // A capital surrender or another printed decision opened by `finish` takes precedence; the second army is forfeited rather than stacking a pending.
      if (G.pending === null) {
        const secondSpaces = gwDraftSpaces(G, power, request.space);
        const efChoices = gwDraftEfChoices(G, power, request.space);
        const alliedMinorChoices = gwDraftMinorChoices(G, power, request.space);
        const zouave = gwDraftZouaveChoice(G, power, request.space);
        if (
          secondSpaces.length === 0 && efChoices.length === 0 &&
          alliedMinorChoices.length === 0 && zouave === null
        ) {
          log(G, power, "gwDraftSecondForfeited", {space: request.space, reason: "noSpace"});
        } else {
          openDecision(G, ctx, {
            kind: "gwDraft",
            power,
            prompt: "Draft: choose the space for the second reduced army or an EF substitute",
            promptZh: "征召：为第二支减员军团选择空间，或以远征军替代",
            promptArgs: {power, first: request.space},
            options: [
              ...secondSpaces.map((space) => option(
                space,
                spaceLabel(space, "en"),
                undefined,
                false,
                spaceLabel(space, "zh_CN"),
              )),
              ...efChoices.map(({space, kind}) => option(
                `${kind === "expeditionary" ? "ef" : "eliteEf"}:${space}`,
                `${kind === "expeditionary" ? "EF" : "Elite colonial EF"} in ${spaceLabel(space, "en")}`,
                {kind, space},
                false,
                `${kind === "expeditionary" ? "远征军" : "精锐殖民远征军"}：${spaceLabel(space, "zh_CN")}`,
              )),
              ...alliedMinorChoices.map(({minor, space}) => option(
                `minor:${minor}:${space}`,
                `${minor} army in ${spaceLabel(space, "en")}`,
                {kind: "minorArmy", minor, space},
                false,
                `${minorLabel(minor, "zh_CN")} 军团：${spaceLabel(space, "zh_CN")}`,
              )),
              ...(zouave === null ? [] : [option(
                `zouave:${zouave.space}`,
                `Rebuild the Zouaves in ${spaceLabel(zouave.space, "en")}`,
                {kind: "zouave", space: zouave.space},
                false,
                `在${spaceLabel(zouave.space, "zh_CN")}重建祖阿夫军团`,
              )]),
            ],
            context: {space: request.space, unitId: first.id},
            blocking: true,
          });
        }
      }
      return payload;
    }
    case "refit": {
      const unit = G.units[request.unitId];
      if (!commandsUnit(G, power, unit) || unit.naval || !unit.space) return fail("invalidUnit", "Refit needs your land unit on the map");
      if (!isArmyKind(unit.kind) || unit.elite) return fail("invalidUnit", "Only two-step land units can be refit");
      if (unit.steps >= 2) return fail("invalidUnit", "That unit is already at full strength");
      if (major === "IT" ? !italianHasLoc(G, unit.space) : major === "US" ? !minorHasLoc(G, "United States", unit.space) : !hasLoc(G, power, unit.space)) {
        return fail("invalidTarget", "Refit requires a line of communication (27.5.1)");
      }
      unit.steps = 2;
      return finish({unitIds: [unit.id], unit: unitLogInfo(unit)});
    }
    case "refitFleet": {
      const unit = G.units[request.unitId];
      if (!commandsUnit(G, power, unit) || !unit.naval || !unit.space) return fail("invalidUnit", "Refit fleet needs your naval unit");
      if (!isNavalKind(unit.kind)) return fail("invalidUnit", "Only squadrons and dreadnoughts can be refit");
      if (unit.steps >= 2) return fail("invalidUnit", "That fleet is already at full strength");
      if (isNavalBox(unit.space) || !(SPACES[unit.space]?.ports?.length) || !maneuverFriendly(G, unit.space, power)) {
        return fail("invalidTarget", "Refit fleet requires a friendly port (27.5.4)");
      }
      unit.steps = 2;
      return finish({unitIds: [unit.id], unit: unitLogInfo(unit)});
    }
    case "eliteCorps": {
      const army = G.units[request.unitId];
      if (!army?.space || army.naval || !isArmyKind(army.kind) || !ownerFriendlyTo(G, power, army.owner)) {
        return fail("invalidUnit", "An elite corps must join a friendly army");
      }
      if (!hasLoc(G, power, army.space)) return fail("invalidTarget", "An elite corps requires a line of communication");
      if (!hasCounterFor(G, power, "eliteCorps")) return fail("noCounter", "No elite corps counter remains");
      // 27.5.3 prints no per-player EC ceiling; errata 33.6 limits only the Ottomans to one EC until A106 allows two.
      const cap = eliteCorpsCap(G, power);
      if (cap !== null && Object.values(G.units).filter((u) => u.owner === power && u.kind === "eliteCorps").length >= cap) {
        return fail("noCounter", "The elite corps limit has been reached");
      }
      const ec = placeUnit(G, power, "eliteCorps", army.space, 1);
      ec.attachedTo = army.id;
      return finish({to: army.space, unitIds: [ec.id]});
    }
    case "landBattle": {
      if (G.battle !== null) return fail("pending", "A battle is already in progress");
      if (!landSpace(G, request.from) || !landSpace(G, request.to)) {
        return fail("invalidTarget", "Land battles need land spaces");
      }
      // 32.1: a US army in the attacking space may not be carried out of North America by the battle, even by an ally attacking with it.
      const usAttackers = landUnitsIn(G, request.from).filter((unit) => unit.owner === "US");
      const usBlocked = usNorthAmericaExitGuard(G, power, usAttackers, request.to);
      if (usBlocked) return usBlocked;
      // 32.1: the South can never be invaded — no non-US land battle there.  During
      // the US impulse the controller is a player (26.3), so the force check in
      // `checkLandBattle` (all attackers must be US) decides instead.
      const southBlocked = gwAllyImpulseFor(G, power) === "US" ? null : usSouthEntryRefusal(G, power, request.to);
      if (southBlocked !== null) return fail("invalidTarget", southBlocked);
      const battle = beginLandBattle(G, ctx, power, request.from, request.to);
      if (!battle) return fail("invalidBattle", "No legal land battle from that space");
      return finish({
        from: request.from,
        to: request.to,
        battle: {
          kind: "land",
          attacker: battle.attacker,
          // 15.4.2/32.4: the log names the non-player that actually defends, never the attacker fallback (`battle.defender`).
          defender: battle.defenderNonPlayer ?? battle.defender,
          from: battle.from,
          to: battle.to,
        },
      });
    }
    case "rail":
    case "march": {
      // 15.2.3 / 30.1 / 32.1 live in `gwLandMoveProblem`, so the board can ask the same question before it rings a destination.
      const ids = request.unitIds ?? (request.unitId === undefined ? [] : [request.unitId]);
      if (ids.length === 0 || new Set(ids).size !== ids.length) {
        return fail("invalidUnit", "Select distinct land units for this move");
      }
      const units = ids.map((id) => G.units[id]).filter((unit): unit is Unit => unit !== undefined);
      if (units.length !== ids.length || units.some((unit) => unit.space === null || unit.space === undefined)) {
        return fail("invalidUnit", "That is not your land unit on the map");
      }
      const from = units[0]!.space!;
      if (units.some((unit) => unit.space !== from)) {
        return fail("invalidUnit", "All units in one move must start together");
      }
      for (const id of ids) {
        const problem = gwLandMoveProblem(G, power, id, request.to, request.kind);
        if (problem !== null) return problem;
      }
      // 15.2.5 / 27.5: rail is limited to "armies equal to half their industry
      // (round up)", so one rail action may carry only that many army counters.
      // ECs attached to a railed army ride for free; a lone EC/EF counts as one.
      if (request.kind === "rail") {
        const allowance = railAllowance(G, gwAllyImpulseFor(G, power) === "IT" ? "IT" : power);
        const carried = units.filter((unit) => !unit.attachedTo || !ids.includes(unit.attachedTo)).length;
        if (carried > allowance) {
          return fail("invalidTarget", `15.2.5 permits railing at most ${allowance} army counters per action`);
        }
      }
      const friendlyDestination = maneuverFriendly(G, request.to, power);
      const freeMarchTo = formerlyControlledMarchAllowed(G, power, request.to);
      // 32.1: the US may not march or rail armies out of North America while an enemy-held Mexico/Canada gate remains unoccupied.
      const usBlocked = usNorthAmericaExitGuard(G, power, units.filter((unit) => unit.owner === "US"), request.to);
      if (usBlocked) return usBlocked;
      for (const unit of units) moveUnit(G, unit, request.to);
      if (request.kind === "march" && !friendlyDestination && freeMarchTo) {
        log(G, power, "gwFreeMarch", {
          from,
          to: request.to,
          control: formerlyControlledOwner(G, request.to) ?? "",
        });
      }
      // 28.1.5: vacating a space removes its trench battle marker; the opposing side keeps control/occupation.
      pruneTrenchBattle(G, from);
      pruneTrenchBattle(G, request.to);
      // 19.11: entering an enemy port with enemy ships displaces them at once; the resulting battles wait for the action's end, when the wrappers drain them.
      queuePortNavalDisplacements(G, power, request.to);
      return finish({from, to: request.to, unitIds: ids});
    }
    case "naval": {
      if (!Array.isArray(request.unitIds) || request.unitIds.length === 0) {
        return fail("invalidUnit", "Select at least one naval unit");
      }
      const units = request.unitIds.map((id) => G.units[id]);
      if (units.some((unit) => !commandsUnit(G, power, unit) || !unit.naval || !unit.space)) {
        return fail("invalidUnit", "Naval movement needs your naval units on the map");
      }
      if (units.some((unit) => gwEntryLocked(unit))) {
        return fail("invalidUnit", "A unit entering the Great War cannot move until after the active player's next impulse");
      }
      const from = units[0]!.space!;
      if (units.some((unit) => unit!.space !== from)) return fail("invalidUnit", "All naval units must start together");
      if (from === request.to) return fail("invalidTarget", "Naval units are already in that space");
      // 19.0: enemy ships at the destination are a contact battle, not an illegal parking spot.
      const contact = navalUnitsIn(G, request.to).some((unit) => hostileOwner(G, power, unit.owner));
      // 12.3: unlimited movement through European Waters, so the GW maneuver uses the same multi-box planner as the wartime move (gates, port entry, NMP).
      // 32.1: the moving force's owners decide whether the South may be entered.
      const plan = planNavalMove(G, power, from, request.to, {
        allowEnemyDestination: contact,
        owners: units.map((unit) => String(unit?.owner)),
      });
      if (!plan.ok) {
        // 3.4.1: a direct caller gets the same permission prompt as the live wrappers before the budget is spent.
        if (plan.reason === "dardanellesPermission" || plan.reason === "denmarkPermission") {
          const route = planNavalMove(G, power, from, request.to, {
            allowEnemyDestination: contact,
            ignoreDardanellesGate: true,
            owners: units.map((unit) => String(unit?.owner)),
          });
          if (route.ok && requestStraitPassages(G, ctx, power, from, request.to, route.path)) {
            return fail("invalidTarget", "The strait controller's permission is required", true);
          }
        }
        return fail("invalidTarget", navalPathFailure(plan.reason));
      }
      if (!contact && !navalDestinationAllowed(G, [power], request.to) && !maneuverFriendly(G, request.to, power)) {
        return fail("invalidTarget", "Naval units must end in a naval box or friendly port");
      }
      // 5.5.4: at most four attacking ships against a port.
      if (contact && !isNavalBox(request.to) && units.length > PORT_NAVAL_LIMIT) {
        return fail("invalidTarget", "A port can be attacked with at most four naval units");
      }
      for (const unit of units) moveUnit(G, unit!, request.to);
      const result = finish({from, to: request.to, unitIds: [...request.unitIds]});
      if (contact) openNavalContactDecision(G, ctx, power, from, request.to, request.unitIds);
      return result;
    }
    case "jointNaval": {
      if (request.ally === power) return fail("invalidTarget", "Joint naval operations need two powers");
      if (!allied(G, power, request.ally)) return fail("notAllied", "The second power is not your ally");
      if (!G.gw!.belligerents.includes(request.ally)) return fail("notBelligerent", "The ally is not a GW belligerent");
      if (!Array.isArray(request.unitIds) || request.unitIds.length === 0) {
        return fail("invalidUnit", "Select at least one of your naval units");
      }
      if (!Array.isArray(request.allyUnitIds) || request.allyUnitIds.length === 0) {
        return fail("invalidUnit", "Select at least one allied naval unit");
      }
      const own = request.unitIds.map((id) => G.units[id]);
      const allies = request.allyUnitIds.map((id) => G.units[id]);
      if (own.some((unit) => !unit || unit.owner !== power || !unit.naval || !unit.space)) {
        return fail("invalidUnit", "Joint naval operation has an invalid unit of yours");
      }
      if (allies.some((unit) => !unit || unit.owner !== request.ally || !unit.naval || !unit.space)) {
        return fail("invalidUnit", "Joint naval operation has an invalid allied unit");
      }
      const ownFrom = own[0]!.space!;
      const allyFrom = allies[0]!.space!;
      // 15.2.2: each contingent starts in one box or port.  The two contingents
      // may start in different boxes (the printed operation joins two powers, not
      // a single stack); they then trace their own 12.3 routes to the same
      // destination.  Every unit of a contingent must still share its start.
      if (own.some((unit) => unit!.space !== ownFrom)) {
        return fail("invalidUnit", "Your joint naval units must start in one box or port");
      }
      if (allies.some((unit) => unit!.space !== allyFrom)) {
        return fail("invalidUnit", "The allied contingent must start in one box or port");
      }
      const from = ownFrom;
      if (ownFrom === request.to && allyFrom === request.to) {
        return fail("invalidTarget", "Joint naval units are already in that space");
      }
      const contact = navalUnitsIn(G, request.to).some(
        (unit) => hostileOwner(G, power, unit.owner) || hostileOwner(G, request.ally, unit.owner),
      );
      // 15.2.2 + 12.3: each contingent traces its own NMP route; each side's own
      // gates (Suez, Dardanelles, enemy boxes) apply.
      const planBySide = [
        {side: power, start: ownFrom},
        {side: request.ally, start: allyFrom},
      ].map(({side, start}) => ({
        side,
        start,
        plan: planNavalMove(G, side, start, request.to, {allowEnemyDestination: contact}),
      }));
      const blocked = planBySide.find((entry) => !entry.plan.ok);
      if (blocked) {
        if (blocked.plan.reason === "dardanellesPermission" || blocked.plan.reason === "denmarkPermission") {
          const route = planNavalMove(G, blocked.side, from, request.to, {
            allowEnemyDestination: contact,
            ignoreDardanellesGate: true,
          });
          if (route.ok && requestStraitPassages(G, ctx, blocked.side, from, request.to, route.path)) {
            return fail("invalidTarget", "The strait controller's permission is required", true);
          }
        }
        return fail("invalidTarget", navalPathFailure(blocked.plan.reason));
      }
      if (!contact && !navalDestinationAllowed(G, [power, request.ally], request.to)) {
        return fail("invalidTarget", "Joint naval units must end in a naval box or a friendly port");
      }
      if (contact && !isNavalBox(request.to) && own.length + allies.length > PORT_NAVAL_LIMIT) {
        return fail("invalidTarget", "A port can be attacked with at most four naval units");
      }
      // 19.1: a joint naval operation enters every box on its 12.3 route in
      // turn, so an intermediate box connected to an enemy port interrupts the
      // move like a single-power maneuver: park both contingents there, spend the action once, and open the transit cursor plus interception window.
      // Two separate routes would need two transit cursors; the destination
      // chain still resolves, so the split-start form is only offered when
      // neither contingent is intercepted in transit.
      const splitStart = ownFrom !== allyFrom;
      if (splitStart && planBySide.some((entry) => firstTransitInterceptHop(G, entry.side, entry.plan.path) > 0)) {
        return fail("invalidTarget", "A split-start joint operation cannot be intercepted in transit; move the contingents together first");
      }
      const transitIndex = splitStart ? 0 : firstTransitInterceptHop(G, power, planBySide[0].plan.path);
      if (transitIndex > 0) {
        const hop = planBySide[0].plan.path[transitIndex];
        for (const unit of [...own, ...allies]) moveUnit(G, unit!, hop);
        const result = finish({
          from,
          to: hop,
          unitIds: [...request.unitIds, ...request.allyUnitIds],
          ally: request.ally,
        });
        G.navalTransit = {
          power,
          ally: request.ally,
          unitIds: [...request.unitIds, ...request.allyUnitIds],
          path: [...planBySide[0].plan.path],
          index: transitIndex,
        };
        openNavalTransitInterception(G, ctx);
        return result;
      }
      for (const unit of [...own, ...allies]) moveUnit(G, unit!, request.to);
      const result = finish({
        from,
        to: request.to,
        unitIds: [...request.unitIds, ...request.allyUnitIds],
        ally: request.ally,
      });
      if (contact) {
        openNavalContactDecision(G, ctx, power, from, request.to, [
          ...request.unitIds,
          ...request.allyUnitIds,
        ], {ally: request.ally});
      } else if (isNavalBox(request.to) && navalInterceptCandidates(G, power, request.to).length > 0) {
        // 19.1: a destination box with enemy ports but no enemy ships can still be intercepted; the 19.2 avoidance chain needs a fleet to fight.
        openNavalContactDecision(G, ctx, power, from, request.to, [
          ...request.unitIds,
          ...request.allyUnitIds,
        ], {ally: request.ally});
      }
      return result;
    }
    default: {
      const exhaustive: never = request;
      return fail("invalidTarget", `Unknown maneuver action ${JSON.stringify(exhaustive)}`);
    }
  }
};

// ------------------------------------------------------------------ winter

// ------------------------------------------------------------------ 29.2 colonial war

/** 29.2: the spaces of one colonial submap (units there provide the modifiers). */
const colonialRegionSpaces = (region: "africa" | "asia") =>
  Object.values(SPACES).filter((def) => def.submap === region);

/** 29.2: army counters that provide the "+1 per army on the continent". */
const COLONIAL_ARMY_KINDS: ReadonlySet<string> = new Set([
  "army",
  "reserveArmy",
  "minorArmy",
  "italianArmy",
  "usArmy",
]);

/** 29.2: the printed naval-supremacy boxes for each colonial war. */
export const COLONIAL_NAVAL_BOXES: Record<"africa" | "asia", readonly SpaceId[]> = {
  africa: ["south-atlantic", "indian-ocean"],
  asia: ["pacific-ocean", "indian-ocean"],
};

/** The GW side a unit fights for on a colonial submap, if any. */
const colonialUnitSide = (G: ImperialElegyState, unit: Unit, space: SpaceId): GwSide | null => {
  if (!G.gw) return null;
  if (isPower(unit.owner)) {
    if (G.powers[unit.owner]?.eliminated) return null;
    if (G.gw.te.includes(unit.owner)) return "te";
    if (G.gw.ta.includes(unit.owner)) return "ta";
    return null;
  }
  if (unit.owner === "US" || unit.owner === "IT") return gwMajorSide(G, unit.owner);
  // A minor power's units count for the alliance whose ally marker holds the space (they are not the minor's own colonial war).
  const ally = G.spaces[space]?.ally ?? null;
  return isPower(ally) ? sideOf(G, ally) : null;
};

/** 29.2: naval supremacy needs the printed boxes to hold only that alliance's ships, in both boxes. */
export const hasColonialNavalSupremacy = (
  G: ImperialElegyState,
  side: GwSide,
  region: "africa" | "asia",
): boolean => {
  for (const box of COLONIAL_NAVAL_BOXES[region]) {
    let friendly = 0;
    for (const id of G.spaces[box]?.units ?? []) {
      const unit = G.units[id];
      if (!unit || unit.naval !== true) continue;
      if (colonialUnitSide(G, unit, box) !== side) return false;
      friendly += 1;
    }
    if (friendly === 0) return false;
  }
  return true;
};

/** 29.2: modifiers for one side and the human-readable sources behind them. */
export const colonialWarModifiers = (
  G: ImperialElegyState,
  side: GwSide,
  region: "africa" | "asia",
): {mod: number; sources: string[]} => {
  let mod = 0;
  const sources: string[] = [];
  for (const def of colonialRegionSpaces(region)) {
    const state = G.spaces[def.id];
    if (!state) continue;
    for (const id of state.units) {
      const unit = G.units[id];
      if (!unit) continue;
      if (colonialUnitSide(G, unit, def.id) !== side) continue;
      // 5.1.6: the Zouaves function identically to elite colonial EFs, so
      // both provide a total +2 (29.2's elite-unit line).
      if (unit.kind === "eliteColonialEf" || unit.kind === "zouave") {
        mod += 2;
        sources.push(`${unit.kind}:${unit.owner}`);
      } else if (isEliteKind(unit.kind)) {
        mod += 1;
        sources.push(`elite:${unit.owner}`);
      } else if (unit.kind === "expeditionary") {
        mod += 1;
        sources.push(`ef:${unit.owner}`);
      } else if (COLONIAL_ARMY_KINDS.has(unit.kind)) {
        mod += 1;
        sources.push(`army:${unit.owner}`);
      }
    }
  }
  if (hasColonialNavalSupremacy(G, side, region)) {
    mod += 2;
    sources.push("navalSupremacy");
  }
  return {mod, sources};
};

/** 29.2: the alliance controlling every counted space on a submap; neutral, minor and unowned spaces are ignored. */
export const colonialSubmapControl = (
  G: ImperialElegyState,
  region: "africa" | "asia",
): GwSide | null => {
  if (!G.gw) return null;
  let side: GwSide | null = null;
  let counted = 0;
  for (const def of colonialRegionSpaces(region)) {
    const control = G.spaces[def.id]?.control;
    let controlSide: GwSide | null = null;
    if (isPower(control)) controlSide = sideOf(G, control);
    else if (control === "US" || control === "IT") controlSide = gwMajorSide(G, control);
    if (controlSide === null) continue;
    if (side === null) side = controlSide;
    else if (side !== controlSide) return null;
    counted += 1;
  }
  return counted > 0 ? side : null;
};

/** 29.2: the losing side's units on a submap, sorted so the fallback loss is stable. */
export const colonialLossCandidates = (
  G: ImperialElegyState,
  region: "africa" | "asia",
  side: GwSide,
  owner?: Power,
): {id: string; space: SpaceId; unit: Unit}[] =>
  [
    ...colonialRegionSpaces(region).flatMap((def) =>
      (G.spaces[def.id]?.units ?? []).map((id) => ({id, space: def.id})),
    ),
  ]
    .map((entry) => ({...entry, unit: G.units[entry.id]}))
    .filter(
      (entry): entry is {id: string; space: SpaceId; unit: Unit} =>
        Boolean(entry.unit) &&
        isPower(entry.unit!.owner) &&
        (owner === undefined || entry.unit!.owner === owner) &&
        colonialUnitSide(G, entry.unit!, entry.space) === side,
    )
    // Deterministic: single-step units are eliminated first, then full armies take one step each; ties by owner then unit id.
    .sort(
      (a, b) =>
        (a.unit.steps <= 1 ? 0 : 1) - (b.unit.steps <= 1 ? 0 : 1) ||
        String(a.unit.owner).localeCompare(String(b.unit.owner)) ||
        a.id.localeCompare(b.id, "en", {numeric: true}),
    );

/** 29.2: apply one chosen loss to a specific unit on the losing submap. */
export const applyColonialLossToUnit = (
  G: ImperialElegyState,
  region: "africa" | "asia",
  side: GwSide,
  roll: GwColonialWarRoll,
  unitId: string,
): boolean => {
  const chosen = colonialLossCandidates(G, region, side).find((entry) => entry.id === unitId);
  if (!chosen) return false;
  const eliminated = chosen.unit.steps <= 1 || chosen.unit.elite === true;
  if (eliminated) removeUnit(G, chosen.id);
  else chosen.unit.steps -= 1;
  roll.losses.push({
    power: chosen.unit.owner as Power,
    unitId: chosen.id,
    kind: chosen.unit.kind,
    eliminated,
  });
  log(G, chosen.unit.owner as Power, "gwColonialLoss", {
    region,
    unit: chosen.id,
    kind: chosen.unit.kind,
    space: chosen.space,
    eliminated,
  });
  return true;
};

/** 29.2: deterministic fallback — take `count` losses from the losing side. */
const applyColonialLosses = (
  G: ImperialElegyState,
  region: "africa" | "asia",
  side: GwSide,
  count: number,
  roll: GwColonialWarRoll,
): void => {
  for (let i = 0; i < count; i += 1) {
    // Re-read the candidates after each loss: a reduced unit may have been eliminated, and a two-step loss can still hit the same full army.
    const chosen = colonialLossCandidates(G, region, side)[0];
    if (!chosen) return;
    applyColonialLossToUnit(G, region, side, roll, chosen.id);
  }
};

/** 29.2: the first living ally that may take `space` (fort + LoC checks). */
export const colonialTransferTaker = (
  G: ImperialElegyState,
  side: GwSide,
  space: SpaceId,
): Power | null => {
  if (!G.gw) return null;
  const state = G.spaces[space];
  if (!state) return null;
  const roster: Power[] = side === "te" ? G.gw.te : G.gw.ta;
  for (const by of livingPowers(G, roster)) {
    // An enemy fort cannot simply be taken by a colonial-war result.
    if (state.fort && hostileOwner(G, by, state.fort.power)) continue;
    if (!hasLoc(G, by, space, {requireTwoSources: false, respectNavalGates: true})) continue;
    return by;
  }
  return null;
};

/** 29.2: unoccupied spaces the winning alliance may take with a LoC, in printed order. */
export const colonialTransferOptions = (
  G: ImperialElegyState,
  region: "africa" | "asia",
  side: GwSide,
): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const def of colonialRegionSpaces(region)) {
    // 33.2.2: only the UK may control India, so a 29.2 colonial transfer can never
    // take it. Bengal is a separate space and stays available.
    if (def.id === "india") continue;
    const state = G.spaces[def.id];
    if (!state || state.units.length > 0) continue;
    const control = state.control;
    const controlSide = isPower(control) ? sideOf(G, control) : null;
    // Already ours: nothing to take.
    if (controlSide === side) continue;
    // A neutral player's colony is not a colonial-war target.
    if (isPower(control) && controlSide === null) continue;
    if (state.rebellion) continue;
    if (colonialTransferTaker(G, side, def.id) === null) continue;
    out.push(def.id);
  }
  return out;
};

/** 29.2: apply one chosen transfer, with the 30.0 key-loss/recapture hook. */
export const applyColonialTransferTo = (
  G: ImperialElegyState,
  ctx: Ctx,
  region: "africa" | "asia",
  side: GwSide,
  by: Power,
  space: SpaceId,
  roll: GwColonialWarRoll,
): void => {
  const state = G.spaces[space];
  if (!state) return;
  // Last line of defence for a forged/stale choice: India may only be UK-controlled.
  if (space === "india") {
    log(G, by, "indiaMarkerRejected", {space, marker: "control"});
    return;
  }
  const control = state.control;
  // 30.0: the loss must see the new board, but only the previous controller can lose stability.
  const previous = keyHolder(G, space);
  setSpaceControl(G, space, by, {clearInfluence: true, clearDiplomacy: true});
  state.ally = null;
  if (previous) applyGwKeyCapture(G, space, previous, by, ctx, control);
  roll.transfers.push({side, by, space, from: control === null ? null : String(control)});
  log(G, by, "gwColonialTransfer", {region, space, from: control === null ? "" : String(control)});
};

/** 29.2: the winning player takes one unoccupied space with a LoC. */
const applyColonialTransfer = (
  G: ImperialElegyState,
  ctx: Ctx,
  region: "africa" | "asia",
  side: GwSide,
  roll: GwColonialWarRoll,
): void => {
  if (!G.gw) return;
  const roster = side === "te" ? G.gw.te : G.gw.ta;
  for (const by of livingPowers(G, roster)) {
    for (const def of colonialRegionSpaces(region)) {
      const state = G.spaces[def.id];
      if (!state || state.units.length > 0) continue;
      const control = state.control;
      const controlSide = isPower(control) ? sideOf(G, control) : null;
      // Already ours: nothing to take.
      if (controlSide === side) continue;
      // A neutral player's colony is not a colonial-war target.
      if (isPower(control) && controlSide === null) continue;
      if (state.rebellion) continue;
      // An enemy fort cannot simply be taken by a colonial-war result.
      if (state.fort && hostileOwner(G, by, state.fort.power)) continue;
      if (!hasLoc(G, by, def.id, {requireTwoSources: false, respectNavalGates: true})) continue;
      applyColonialTransferTo(G, ctx, region, side, by, def.id, roll);
      return;
    }
  }
};

/** 29.2.1: UK loses 1 per lost colonial roll; RU loses 1 for two lost spaces. */
export const RU_COLONIAL_CHECK_SPACES: readonly SpaceId[] = [
  "central-asia",
  "qajar-persia",
  "manchuria",
];

const applyColonialStability = (
  G: ImperialElegyState,
  ctx: Ctx,
  africa: GwColonialWarRoll,
  asia: GwColonialWarRoll,
): {power: Power; delta: number; reason: string}[] => {
  if (!G.gw) return [];
  const changes: {power: Power; delta: number; reason: string}[] = [];
  const ukSide = sideOf(G, "UK");
  if (ukSide !== null && G.gw.belligerents.includes("UK") && !G.powers.UK.eliminated) {
    for (const [region, roll] of [
      ["africa", africa],
      ["asia", asia],
    ] as const) {
      if (roll.winner === null || roll.winner === ukSide) continue;
      const delta = changeStability(G, "UK", -1, ctx, {cause: "war"});
      if (delta === 0) continue;
      changes.push({power: "UK", delta, reason: `lost the ${region} colonial war`});
      log(G, "UK", "gwColonialStability", {delta, reason: `lost the ${region} colonial war`});
    }
  }
  const ruSide = sideOf(G, "RU");
  if (ruSide !== null && G.gw.belligerents.includes("RU") && !G.powers.RU.eliminated) {
    const enemyControlled = RU_COLONIAL_CHECK_SPACES.filter((spaceId) => {
      const state = G.spaces[spaceId];
      if (!state) return false;
      if (isPower(state.occupiedBy)) {
        const occupierSide = sideOf(G, state.occupiedBy);
        if (occupierSide !== null && occupierSide !== ruSide) return true;
      }
      if (!isPower(state.control)) return false;
      const controlSide = sideOf(G, state.control);
      return controlSide !== null && controlSide !== ruSide;
    }).length;
    if (enemyControlled >= 2) {
      const delta = changeStability(G, "RU", -1, ctx, {cause: "war"});
      if (delta !== 0) {
        const reason = `${enemyControlled} of Central Asia, Qajar Persia and Manchuria are enemy controlled`;
        changes.push({power: "RU", delta, reason});
        log(G, "RU", "gwColonialStability", {delta, reason});
      }
    }
  }
  return changes;
};

/** 29.2.1: 1 bonus CP for one controlled submap, 3 for both, split among living, non-blockaded allies. */
const awardColonialBonusCp = (
  G: ImperialElegyState,
  winter: GwWinterState,
): void => {
  if (!G.gw) return;
  const control = {
    africa: colonialSubmapControl(G, "africa"),
    asia: colonialSubmapControl(G, "asia"),
  };
  for (const side of ["te", "ta"] as GwSide[]) {
    const regions = (Object.keys(control) as ("africa" | "asia")[]).filter(
      (region) => control[region] === side,
    );
    const pool = regions.length >= 2 ? 3 : regions.length === 1 ? 1 : 0;
    if (pool === 0) continue;
    const roster: Power[] = side === "te" ? G.gw.te : G.gw.ta;
    const eligible: Power[] = livingPowers(G, roster).filter((p) => !winter.blockaded.includes(p));
    if (eligible.length === 0) {
      log(G, undefined, "gwColonialBonusCp", {side, pool, regions: regions.join(","), recipients: "", lost: true});
      continue;
    }
    const recipients: Power[] = [];
    for (let i = 0; i < pool; i += 1) {
      const power = eligible[i % eligible.length];
      winter.bonusCp[power] = (winter.bonusCp[power] ?? 0) + 1;
      recipients.push(power);
    }
    log(G, undefined, "gwColonialBonusCp", {
      side,
      pool,
      regions: regions.join(","),
      recipients: recipients.join(","),
      lost: false,
    });
  }
};

/** 29.2: how `resolveColonialWar` handles the printed loss / reward choices. */
export interface ColonialWarOptions {
    /** Leave the losing unit choice to `gwColonialLoss`; the default applies the deterministic loss. */
  deferLosses?: boolean;
    /** Leave the transfer to `gwColonialTransfer`; the default applies the first legal space. */
  deferTransfers?: boolean;
}

/** 29.2: resolve one opposed colonial-war roll; controlling the submap zeroes the other total, and the winner takes losses and spaces. */
export const resolveColonialWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  region: "africa" | "asia",
  options: ColonialWarOptions = {},
): GwColonialWarRoll => {
  const te = colonialWarModifiers(G, "te", region);
  const ta = colonialWarModifiers(G, "ta", region);
  const teRoll = die(ctx, 6);
  const taRoll = die(ctx, 6);
  const controllingSide = colonialSubmapControl(G, region);
  let teTotal = teRoll + te.mod;
  let taTotal = taRoll + ta.mod;
  if (controllingSide === "te") taTotal = 0;
  else if (controllingSide === "ta") teTotal = 0;
  const winner: GwSide | null = teTotal > taTotal ? "te" : taTotal > teTotal ? "ta" : null;
  const roll: GwColonialWarRoll = {
    region,
    te: teTotal,
    ta: taTotal,
    winner,
    teRoll,
    taRoll,
    teMod: te.mod,
    taMod: ta.mod,
    teModifiers: te.sources,
    taModifiers: ta.sources,
    controllingSide,
    losses: [],
    transfers: [],
  };
  const differential = Math.abs(teTotal - taTotal);
  if (winner !== null) {
    const losingSide: GwSide = winner === "te" ? "ta" : "te";
    const count = differential >= 4 ? 2 : 1;
    if (!options.deferLosses) applyColonialLosses(G, region, losingSide, count, roll);
    if (!options.deferTransfers) {
      for (let i = 0; i < count; i += 1) applyColonialTransfer(G, ctx, region, winner, roll);
    }
  }
  log(G, undefined, "colonialWar", {
    region,
    teRoll,
    taRoll,
    teTotal,
    taTotal,
    teMod: te.mod,
    taMod: ta.mod,
    teSources: te.sources.join(","),
    taSources: ta.sources.join(","),
    winner,
    controlling: controllingSide ?? "",
  });
  return roll;
};

// ------------------------------------------------- 29.2 live winner choices

/** 29.2.1: the submaps a side currently controls, in printed order. */
const colonialControlRegions = (
  G: ImperialElegyState,
  side: GwSide,
): ("africa" | "asia")[] =>
  (["africa", "asia"] as const).filter((region) => colonialSubmapControl(G, region) === side);

/** 29.2: the winning alliance's controller — first non-blockaded living ally, else first living, else none. */
export const colonialController = (
  G: ImperialElegyState,
  side: GwSide,
  blockaded: readonly Power[] = [],
): Power | null => {
  if (!G.gw) return null;
  const roster: Power[] = side === "te" ? G.gw.te : G.gw.ta;
  const living = livingPowers(G, roster);
  return living.find((power) => !blockaded.includes(power)) ?? living[0] ?? null;
};

/** 29.2.1: deterministic round-robin pool split for bots/helpers and single-member alliances. */
const awardColonialBonusPool = (
  winter: GwWinterState,
  pool: number,
  eligible: readonly Power[],
): Power[] => {
  const recipients: Power[] = [];
  for (let i = 0; i < pool; i += 1) {
    const power = eligible[i % eligible.length];
    winter.bonusCp[power] = (winter.bonusCp[power] ?? 0) + 1;
    recipients.push(power);
  }
  return recipients;
};

/** 29.2.1: plan the live bonus-CP choices — deterministic for one eligible ally, one decision per CP otherwise. */
const planColonialBonusChoices = (G: ImperialElegyState, winter: GwWinterState): void => {
  if (!G.gw) return;
  const choices: GwColonialBonusChoice[] = winter.colonialBonus ?? [];
  for (const side of ["te", "ta"] as GwSide[]) {
    const regions = colonialControlRegions(G, side);
    const pool = regions.length >= 2 ? 3 : regions.length === 1 ? 1 : 0;
    if (pool === 0) continue;
    const roster: Power[] = side === "te" ? G.gw.te : G.gw.ta;
    const eligible: Power[] = livingPowers(G, roster).filter((power) => !winter.blockaded.includes(power));
    if (eligible.length === 0) {
      log(G, undefined, "gwColonialBonusCp", {
        side,
        pool,
        regions: regions.join(","),
        recipients: "",
        lost: true,
        reason: "blockaded",
      });
      continue;
    }
    if (eligible.length === 1) {
      const recipients = awardColonialBonusPool(winter, pool, eligible);
      log(G, undefined, "gwColonialBonusCp", {
        side,
        pool,
        regions: regions.join(","),
        recipients: recipients.join(","),
        lost: false,
      });
      continue;
    }
    choices.push({
      side,
      pool,
      by: eligible[0],
      eligible,
      remaining: pool,
      allocation: {},
      done: false,
    });
  }
  winter.colonialBonus = choices;
};

/** 29.2: open the losing alliance's unit-loss decision, run by its controller. */
const openColonialLossDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
  choice: GwColonialLossChoice,
): boolean => {
  if (choice.remaining <= 0) {
    choice.done = true;
    return false;
  }
  const controller = G.powers[choice.by]?.eliminated
    ? colonialController(G, choice.side)
    : choice.by;
  if (controller === null) {
    choice.done = true;
    return false;
  }
  choice.by = controller;
  const candidates = colonialLossCandidates(G, choice.region, choice.side);
  if (candidates.length === 0) {
    log(G, choice.by, "gwColonialLoss", {
      region: choice.region,
      unit: "",
      kind: "",
      space: "",
      eliminated: false,
      skip: true,
      remaining: choice.remaining,
    });
    choice.done = true;
    return false;
  }
  clearOwnPending(G);
  const index = (winter.colonialLosses ?? []).indexOf(choice);
  openDecision(G, ctx, {
    kind: "gwColonialLoss",
    power: choice.by,
    prompt: "Colonial war: choose a unit to take the loss",
    promptZh: "殖民战争：选择承受损失的单位",
    promptArgs: {region: choice.region, side: choice.side, remaining: choice.remaining},
    options: candidates.map((entry) =>
      option(
        entry.id,
        `${spaceLabel(entry.space, "en")}: ${entry.unit.kind} (${entry.unit.owner})`,
        {unit: entry.id, space: entry.space},
        false,
        `${spaceLabel(entry.space, "zh_CN")}：${unitKindLabel(entry.unit.kind, "zh_CN")}（${POWER_DEFS[entry.unit.owner as Power]?.nameZh ?? entry.unit.owner}）`,
      ),
    ),
    context: {mode: "gwColonialChoice", choice: index, region: choice.region, side: choice.side},
    blocking: true,
  });
  return true;
};

/** Open the next transfer decision, or apply/dismiss a forced one in place. */
const openColonialTransferDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
  choice: GwColonialTransferChoice,
): boolean => {
  if (choice.remaining <= 0) {
    choice.done = true;
    return false;
  }
  const controller = G.powers[choice.by]?.eliminated ? colonialController(G, choice.side, winter.blockaded) : choice.by;
  if (controller === null) {
    log(G, choice.by, "gwColonialTransfer", {region: choice.region, space: "", skip: true});
    choice.done = true;
    return false;
  }
  choice.by = controller;
  const options = colonialTransferOptions(G, choice.region, choice.side);
  if (options.length === 0) {
    log(G, choice.by, "gwColonialTransfer", {
      region: choice.region,
      space: "",
      skip: true,
      remaining: choice.remaining,
    });
    choice.done = true;
    return false;
  }
  clearOwnPending(G);
  const index = (winter.colonialTransfers ?? []).indexOf(choice);
  openDecision(G, ctx, {
    kind: "gwColonialTransfer",
    power: choice.by,
    prompt: "Colonial war: choose an unoccupied space to take",
    promptZh: "殖民战争：选择一个无人占领的空间",
    promptArgs: {region: choice.region, side: choice.side, remaining: choice.remaining},
    options: [
      ...options.map((space) => option(space, spaceLabel(space, "en"), {space}, false, spaceLabel(space, "zh_CN"))),
      option("skip", "Take no further space", undefined, false, "不再夺取空间"),
    ],
    context: {mode: "gwColonialChoice", choice: index, region: choice.region, side: choice.side},
    blocking: true,
  });
  return true;
};

/** Open the next bonus-CP decision (one CP at a time) or award a forced pool. */
const openColonialBonusDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
  choice: GwColonialBonusChoice,
): boolean => {
  if (choice.remaining <= 0) {
    choice.done = true;
    return false;
  }
  if (choice.eligible.length === 0) {
    log(G, undefined, "gwColonialBonusCp", {
      side: choice.side,
      pool: choice.pool,
      regions: colonialControlRegions(G, choice.side).join(","),
      recipients: "",
      lost: true,
      reason: "blockaded",
    });
    choice.done = true;
    return false;
  }
  if (choice.eligible.length === 1) {
    const recipients = awardColonialBonusPool(winter, choice.remaining, choice.eligible);
    choice.allocation[choice.eligible[0]] = (choice.allocation[choice.eligible[0]] ?? 0) + choice.remaining;
    choice.remaining = 0;
    choice.done = true;
    log(G, undefined, "gwColonialBonusCp", {
      side: choice.side,
      pool: choice.pool,
      regions: colonialControlRegions(G, choice.side).join(","),
      recipients: recipients.join(","),
      lost: false,
    });
    return false;
  }
  clearOwnPending(G);
  const index = (winter.colonialBonus ?? []).indexOf(choice);
  openDecision(G, ctx, {
    kind: "gwColonialBonusCp",
    power: choice.by,
    prompt: "Colonial bonus CP: allocate the next CP or reject the split",
    promptZh: "殖民奖励 CP：分配下一个 CP 或拒绝该分配",
    promptArgs: {side: choice.side, pool: choice.pool, remaining: choice.remaining},
    options: [
      ...choice.eligible.map((power) =>
        option(
          `power:${power}`,
          `Give 1 bonus CP to ${POWER_DEFS[power]?.name ?? power}`,
          {power},
          false,
          `给予${POWER_DEFS[power]?.nameZh ?? power} 1 点奖励 CP`,
        ),
      ),
      option("decline", "No agreement: all bonus CP are lost", undefined, false, "未能达成一致：所有奖励 CP 丢失"),
    ],
    context: {mode: "gwColonialChoice", choice: index, side: choice.side},
    blocking: true,
  });
  return true;
};

/** 29.2: drive the live colonial choices; true while a decision is open, false when the winter may continue. */
export const advanceWinterColonialChoices = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
): boolean => {
  for (;;) {
    // 29.2: the losing alliance takes its losses before the winner chooses the spaces it will occupy.
    const loss = (winter.colonialLosses ?? []).find((choice) => !choice.done);
    if (loss) {
      if (openColonialLossDecision(G, ctx, winter, loss)) return true;
      continue;
    }
    const transfer = (winter.colonialTransfers ?? []).find((choice) => !choice.done);
    if (transfer) {
      if (openColonialTransferDecision(G, ctx, winter, transfer)) return true;
      continue;
    }
    if (winter.colonialStabilityPending) {
      const {africa, asia} = winter.colonialWar;
      winter.colonialStability = applyColonialStability(G, ctx, africa, asia);
      delete winter.colonialStabilityPending;
    }
    if (winter.colonialBonusPlanned !== true) {
      planColonialBonusChoices(G, winter);
      winter.colonialBonusPlanned = true;
    }
    const bonus = (winter.colonialBonus ?? []).find((choice) => !choice.done);
    if (bonus) {
      if (openColonialBonusDecision(G, ctx, winter, bonus)) return true;
      continue;
    }
    return false;
  }
};

/** 29.2/29.2.1: answer one live colonial decision; false means the move is invalid. */
export const resolveGwColonialChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: {kind: string; power: Power; options: {id: string}[]; context?: Record<string, unknown>},
  optionId: string,
): boolean => {
  const winter = G.gw?.winter;
  if (!G.gw || !winter) return false;
  if (!pending.options.some((entry) => entry.id === optionId)) return false;
  const index = Number(pending.context?.choice);
  if (!Number.isInteger(index) || index < 0) return false;

  if (pending.kind === "gwColonialLoss") {
    const choice = winter.colonialLosses?.[index];
    if (!choice || choice.done || choice.by !== pending.power) return false;
    const unitId = optionId;
    const roll = winter.colonialWar[choice.region];
    if (!applyColonialLossToUnit(G, choice.region, choice.side, roll, unitId)) return false;
    choice.remaining = Math.max(0, choice.remaining - 1);
    if (choice.remaining === 0) choice.done = true;
  } else if (pending.kind === "gwColonialTransfer") {
    const choice = winter.colonialTransfers?.[index];
    if (!choice || choice.done || choice.by !== pending.power) return false;
    if (optionId === "skip") {
      log(G, choice.by, "gwColonialTransfer", {
        region: choice.region,
        space: "",
        skip: true,
        remaining: choice.remaining,
      });
      choice.done = true;
    } else {
      const space = optionId as SpaceId;
      if (!colonialTransferOptions(G, choice.region, choice.side).includes(space)) return false;
      const by = colonialTransferTaker(G, choice.side, space);
      if (by === null) return false;
      applyColonialTransferTo(G, ctx, choice.region, choice.side, by, space, winter.colonialWar[choice.region]);
      choice.taken.push(space);
      choice.remaining = Math.max(0, choice.remaining - 1);
      if (choice.remaining === 0) choice.done = true;
    }
  } else if (pending.kind === "gwColonialBonusCp") {
    const choice = winter.colonialBonus?.[index];
    if (!choice || choice.done || choice.by !== pending.power) return false;
    if (optionId === "decline") {
      // "If players cannot come to an agreement, all bonus CP are lost": undo
      // the portion of this pool that was already assigned, keeping any CP from another source untouched.
      for (const [power, amount] of Object.entries(choice.allocation) as [Power, number][]) {
        const left = (winter.bonusCp[power] ?? 0) - (amount ?? 0);
        if (left > 0) winter.bonusCp[power] = left;
        else delete winter.bonusCp[power];
      }
      choice.allocation = {};
      choice.remaining = 0;
      choice.done = true;
      log(G, undefined, "gwColonialBonusCp", {
        side: choice.side,
        pool: choice.pool,
        regions: colonialControlRegions(G, choice.side).join(","),
        recipients: "",
        lost: true,
        reason: "disagreement",
      });
    } else {
      if (!optionId.startsWith("power:")) return false;
      const power = optionId.slice("power:".length);
      if (!isPower(power) || !choice.eligible.includes(power)) return false;
      winter.bonusCp[power] = (winter.bonusCp[power] ?? 0) + 1;
      choice.allocation[power] = (choice.allocation[power] ?? 0) + 1;
      choice.remaining -= 1;
      if (choice.remaining <= 0) {
        choice.done = true;
        const recipients = choice.eligible.flatMap((entry) =>
          Array.from({length: choice.allocation[entry] ?? 0}, () => entry),
        );
        log(G, undefined, "gwColonialBonusCp", {
          side: choice.side,
          pool: choice.pool,
          regions: colonialControlRegions(G, choice.side).join(","),
          recipients: recipients.join(","),
          lost: false,
        });
      }
    }
  } else {
    return false;
  }

  clearOwnPending(G);
  if (!advanceWinterColonialChoices(G, ctx, winter)) {
    continueWinterAfterColonial(G, ctx, winter);
  }
  return true;
};

// ------------------------------------------------------------------ 29.3 neutral entry

/** 29.3: living neutral player powers. */
export const livingNeutrals = (G: ImperialElegyState): Power[] =>
  G.gw ? livingPowers(G, [...G.gw.neutrals]) : [];

/** 29.3: player-power counts of each GW alliance. */
export const gwSideCounts = (G: ImperialElegyState): {te: number; ta: number} => ({
  te: G.gw ? livingPowers(G, G.gw.te).length : 0,
  ta: G.gw ? livingPowers(G, G.gw.ta).length : 0,
});

/** 29.3: sides a neutral may join, under the 8.4 living-member cap and not larger than the opposing alliance. */
export const neutralEntrySides = (
  G: ImperialElegyState,
  power: Power,
  options: {declaration?: boolean} = {},
): GwSide[] => {
  if (!G.gw) return [];
  if (!G.gw.neutrals.includes(power)) return [];
  const counts = gwSideCounts(G);
  const out: GwSide[] = [];
  for (const side of ["te", "ta"] as GwSide[]) {
    const mine = side === "te" ? counts.te : counts.ta;
    if (mine >= ALLIANCE_MAX_PLAYERS) continue;
    const other = side === "te" ? counts.ta : counts.te;
    // 29.3's balance clause ("not … into an alliance that contains more players than the
    // opposing alliance") is printed for the winter step's annual chit shift.  32.4's
    // immediate join of a neutral player whose ground was attacked prints no size limit,
    // so only 8.4's three-player cap applies there.
    if (!options.declaration && mine > other) continue;
    out.push(side);
  }
  return out;
};

/** Insert a joining neutral in the next free GW order slot (29.3). */
export const insertNeutralOrderSlot = (G: ImperialElegyState, power: Power): number => {
  if (!G.gw) return -1;
  if (G.gw.order.includes(power)) return G.gw.order.indexOf(power);
  // 29.3: the lowest free spot, including a bonus marker between players; US/Italy keep their slots after the players.
  let index = G.gw.order.findIndex((slot) => !isPower(slot) || G.powers[slot].eliminated);
  if (index < 0) index = G.gw.order.length;
  const slot = G.gw.order[index];
  if (slot === "bonus" || slot === null || (isPower(slot) && G.powers[slot].eliminated)) {
    G.gw.order[index] = power;
    if (slot === "bonus") {
      log(G, power, "gwBonusImpulseRemoved", {...gwSideCounts(G), reason: "neutralEntry"});
      if (!G.gw.order.includes("bonus")) G.gw.bonusImpulseSide = null;
    }
  } else G.gw.order.splice(index, 0, power);
  return index;
};

/** 29.3 / 25.7.1: keep bonus-impulse slots matching alliance sizes after a neutral joins. */
export const rebalanceBonusImpulse = (G: ImperialElegyState): void => {
  if (!G.gw) return;
  const counts = gwSideCounts(G);
  const existing = G.gw.order.filter((slot) => slot === "bonus").length;
  if (counts.te === counts.ta) {
    const hadBonus = existing > 0 || G.gw.bonusImpulseSide != null;
    G.gw.order = G.gw.order.filter((slot) => slot !== "bonus");
    G.gw.bonusImpulseSide = null;
    if (hadBonus) log(G, undefined, "gwBonusImpulseRemoved", {te: counts.te, ta: counts.ta});
    return;
  }
  const side: GwSide = counts.te < counts.ta ? "te" : "ta";
  const needed = Math.abs(counts.te - counts.ta);
  if (existing === needed) {
    // 29.3: a joining neutral may have left its alliance still outnumbered; the printed marker belongs to whichever alliance is now smaller.
    G.gw.bonusImpulseSide = side;
    return;
  }
  let retained = 0;
  G.gw.order = G.gw.order.filter((slot) => slot !== "bonus" || ++retained <= needed);
  let index = 0;
  for (let i = 0; i < G.gw.order.length; i += 1) {
    const slot = G.gw.order[i];
    if (isPower(slot) && !G.powers[slot]?.eliminated) index = i + 1;
  }
  G.gw.order.splice(index, 0, ...Array<"bonus">(Math.max(0, needed - existing)).fill("bonus"));
  G.gw.bonusImpulseSide = side;
  log(G, undefined, "gwBonusImpulse", {
    side,
    te: counts.te,
    ta: counts.ta,
  });
};

/** 29.3: join `side`, validating the 8.4/29.3 limits; the slot, rebalance and free actions follow. */
export const joinNeutralAlliance = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  side: GwSide,
  options: {declaration?: boolean} = {},
): boolean => {
  if (!G.gw) return false;
  if (!G.gw.neutrals.includes(power) || G.powers[power].eliminated) return false;
  if (!neutralEntrySides(G, power, options).includes(side)) {
    log(G, power, "gwNeutralEntryBlocked", {side, reason: "illegalAlliance"});
    return false;
  }
  G.powers[power].alliance = side === "te" ? "teCommitted" : "taCommitted";
  if (side === "te") G.gw.te.push(power);
  else G.gw.ta.push(power);
  G.gw.belligerents.push(power);
  G.gw.neutrals = G.gw.neutrals.filter((p) => p !== power);
  // 33.2 Rapid Deployment: entering the GW grants the UK its one free naval move.
  if (power === "UK") grantRapidDeployment(G, "gw");
  // 25.4: "If a player enters the GW at 0 stability that player immediately gains 1 stability" — applied after entry so 30.0's elimination check sees a live entrant.
  if (G.powers[power].stability <= 0) changeStability(G, power, 1, ctx);
  const slot = insertNeutralOrderSlot(G, power);
  rebalanceBonusImpulse(G);
  log(G, power, "gwNeutralEntry", {side, slot: slot + 1});
  eventsOf(ctx).setActivePlayers({all: "play"});
  return true;
};

/** 29.3: roll off the neutral order — highest first, ties rerolled. */
export const rollOffNeutralOrder = (
  G: ImperialElegyState,
  ctx: Ctx,
  powers: readonly Power[] = livingNeutrals(G),
): {power: Power; roll: number}[] => {
  const initial = new Map<Power, number>();
  for (const power of powers) initial.set(power, die(ctx, 6));
  /** Break a group that all rolled the same value, highest reroll first. */
  const orderTied = (group: Power[]): Power[] => {
    if (group.length <= 1) return [...group];
    let remaining = [...group];
    const out: Power[] = [];
    let guard = 0;
    while (remaining.length > 0 && guard < 64) {
      guard += 1;
      if (remaining.length === 1) {
        out.push(remaining[0]);
        break;
      }
      const faces = new Map<Power, number>();
      for (const power of remaining) faces.set(power, die(ctx, 6));
      const best = Math.max(...[...faces.values()]);
      const winners = remaining.filter((power) => faces.get(power) === best);
      if (winners.length === remaining.length) {
        // Constant/again-equal dice: keep the printed seat order and stop.
        out.push(...remaining);
        break;
      }
      if (winners.length === 1) {
        out.push(winners[0]);
        remaining = remaining.filter((power) => power !== winners[0]);
        continue;
      }
      // The winners still tie for the top: they rank above the rest.
      out.push(...orderTied(winners));
      remaining = remaining.filter((power) => !winners.includes(power));
    }
    return out;
  };
  const values = [...new Set(initial.values())].sort((a, b) => b - a);
  const ordered: Power[] = [];
  for (const value of values) {
    const group = powers.filter((power) => initial.get(power) === value);
    ordered.push(...orderTied([...group]));
  }
  return ordered.map((power) => ({power, roll: initial.get(power) ?? 0}));
};

/** 29.3: free redeployment destinations (12.15 without the CP cost). */
const neutralRedeployDestinations = (
  G: ImperialElegyState,
  power: Power,
  unit: Unit,
): SpaceId[] => {
  const from = unit.space;
  if (!from) return [];
  const out: SpaceId[] = [];
  for (const to of Object.keys(G.spaces)) {
    if (to === from || isNavalBox(to)) continue;
    const state = G.spaces[to];
    if (!state || state.rebellion) continue;
    const endsFriendly =
      friendlySpace(G, to, power) || (state.influence === power && state.control === null);
    if (!endsFriendly) continue;
    // 12.15: the free redeploy still moves by an unlimited land route through controlled/influence spaces.
    if (!redeployLandPath(G, power, from, to)) continue;
    const occupied = state.units.some((id) => {
      const other = G.units[id];
      if (!other) return false;
      if (other.owner === power) return false;
      if (isPower(other.owner) && allied(G, other.owner, power)) return false;
      return true;
    });
    if (occupied) continue;
    if (state.fort && state.fort.power !== power && !(isPower(state.fort.power) && allied(G, state.fort.power, power))) continue;
    out.push(to);
  }
  return out;
};

/** 29.3: which of the neutral's land units can take the free redeployment. */
const neutralRedeployCandidates = (
  G: ImperialElegyState,
  power: Power,
  moved: readonly string[] = [],
): {unitId: string; destinations: SpaceId[]}[] =>
  Object.keys(G.units)
    .map((id) => G.units[id])
    .filter((unit) => unit.owner === power && unit.naval !== true && Boolean(unit.space) && !moved.includes(unit.id))
    .map((unit) => ({
      unitId: unit.id,
      destinations: neutralRedeployDestinations(G, power, unit),
    }))
    .filter((candidate) => candidate.destinations.length > 0)
    .sort((a, b) => a.unitId.localeCompare(b.unitId, "en", {numeric: true}));

/** 29.3: the free deploy-reserves allowance (15.2.3: half industry, 1..3). */
export const freeDeployAllowance = (G: ImperialElegyState, power: Power): number =>
  Math.min(3, Math.max(1, Math.floor(G.powers[power].industry / 2)));

/** 29.3: spaces for the free deploy-reserves action (15.2.3). */
const neutralDeploySpaces = (G: ImperialElegyState, power: Power): SpaceId[] => {
  const out: SpaceId[] = [];
  for (const def of Object.values(SPACES)) {
    // 15.2.3: reserve armies deploy to a controlled/occupied main-map space; the free deploy-reserves action reuses that restriction.
    if (def.type === "navalBox" || def.submap !== "main") continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    if (!friendlySpace(G, def.id, power)) continue;
    if (!isHomeSpace(G, def.id, power) && !ownsKey(G, def.id, power)) continue;
    out.push(def.id);
  }
  return out;
};

/** 29.3: can the neutral trace a LoC to `target`'s capital, judged from the receiver's side. */
export const neutralBonusCpLoc = (
  G: ImperialElegyState,
  neutral: Power,
  target: Power,
): boolean => {
  // 29.3 / 33.5: both ends use the live capital, so the Ottoman switch to Ankara is honoured.
  const from = capitalOf(G, neutral);
  const to = capitalOf(G, target);
  if (!from || !to || !G.spaces[from] || !G.spaces[to]) return false;
  if (from === to) return true;
  const visited = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      const def = SPACES[next];
      if (!def) continue;
      if (def.type === "navalBox") {
        const enemyShip = (G.spaces[next]?.units ?? []).some((id) => {
          const unit = G.units[id];
          return Boolean(unit) && unit!.naval === true && hostileOwner(G, target, unit!.owner);
        });
        if (enemyShip) continue;
      } else {
        const friendlyToReceiver = friendlySpace(G, next, target);
        const neutralHome = G.spaces[next]?.control === neutral;
        if (!friendlyToReceiver && !neutralHome) continue;
      }
      if (next === to) return true;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
};

/** 29.3: legal bonus-CP recipients for a neutral that stays out. */
export const neutralBonusCpTargets = (G: ImperialElegyState, neutral: Power): Power[] => {
  if (!G.gw) return [];
  return POWERS.filter(
    (power) =>
      G.gw!.belligerents.includes(power) &&
      !G.powers[power].eliminated &&
      power !== neutral &&
      neutralBonusCpLoc(G, neutral, power),
  );
};

const openGwNeutralEntryDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  sides: GwSide[],
): void => {
  clearOwnPending(G);
  const options = sides.map((side) =>
    option(
      `join:${side}`,
      side === "te" ? "Join the Triple Entente" : "Join the Triple Alliance",
      {side},
      false,
      side === "te" ? "加入协约国" : "加入同盟国",
    ),
  );
  options.push(option("stay", "Stay neutral", undefined, false, "保持中立"));
  openDecision(G, ctx, {
    kind: "gwNeutralEntry",
    power,
    prompt: "Neutral player: join an alliance or stay out",
    promptZh: "中立国：加入同盟或保持中立",
    promptArgs: {power, sides: sides.join(",")},
    options,
    context: {mode: "gwNeutralEntry"},
    blocking: true,
  });
};

const openGwNeutralActionDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  joined: boolean,
  entry: GwNeutralEntryState,
): void => {
  clearOwnPending(G);
  const options: {
    id: string;
    label: string;
    labelZh?: string;
    data?: Record<string, unknown>;
    secret?: boolean;
  }[] = [];
  // 12.15 / 29.3: one free redeployment action moves all of the power's land units, so keep offering it while an unmoved unit has a destination.
  if (!entry.usedRedeploy && neutralRedeployCandidates(G, power, entry.redeployedUnits ?? []).length > 0) {
    options.push(option("redeploy", "Free redeployment", undefined, false, "免费重新部署"));
  }
  if (joined && !entry.usedDeploy && G.powers[power].reserves.length > 0 && neutralDeploySpaces(G, power).length > 0) {
    options.push(option("deploy", "Free deploy reserves", undefined, false, "免费部署预备军"));
  }
  if (!joined) {
    for (const target of neutralBonusCpTargets(G, power)) {
      options.push(
        option(
          `cp:${target}`,
          `Give 1 bonus CP to ${target}`,
          {target},
          false,
          `给予${POWER_DEFS[target]?.nameZh ?? target} 1 点奖励 CP`,
        ),
      );
    }
  }
  options.push(option("done", joined ? "Finish joining" : "Finish", undefined, false, joined ? "完成加入" : "完成"));
  openDecision(G, ctx, {
    kind: "gwNeutralAction",
    power,
    prompt: joined ? "Free actions after joining the war" : "Free actions while staying neutral",
    promptZh: joined ? "参战后的免费行动" : "保持中立期间的免费行动",
    promptArgs: {power, joined},
    options,
    context: {mode: "gwNeutralAction"},
    blocking: true,
  });
};

/** 29.3: advance the neutral-entry sequence, opening the next decision. */
const advanceNeutralEntry = (G: ImperialElegyState, ctx: Ctx): void => {
  const gw = G.gw;
  const entry = gw?.neutralEntry;
  if (!gw || !entry) return;
  if (entry.current !== null && G.pending !== null) return;
  if (entry.current === null) {
    const next = entry.queue.shift() ?? null;
    if (next === null) return;
    entry.current = next;
    entry.choice = null;
    entry.usedRedeploy = false;
    entry.usedDeploy = false;
    entry.unitId = null;
    entry.redeployedUnits = [];
    const sides = neutralEntrySides(G, next);
    if (sides.length === 0) {
      log(G, next, "gwNeutralEntryBlocked", {side: "", reason: "noLegalAlliance"});
    }
    openGwNeutralEntryDecision(G, ctx, next, sides);
    return;
  }
  // A current neutral without an open decision (e.g. a reload) gets its menu back instead of stalling the winter.
  const joined = entry.choice === "te" || entry.choice === "ta";
  openGwNeutralActionDecision(G, ctx, entry.current, joined, entry);
};

/** 29.3: finish the current neutral and move to the next one (or the turn). */
const finishCurrentNeutral = (G: ImperialElegyState, ctx: Ctx): void => {
  const gw = G.gw;
  const entry = gw?.neutralEntry;
  if (!gw || !entry) return;
  entry.current = null;
  entry.choice = null;
  entry.usedRedeploy = false;
  entry.usedDeploy = false;
  entry.unitId = null;
  entry.redeployedUnits = [];
  clearOwnPending(G);
  if (G.pending !== null) return;
  if (entry.queue.length === 0) {
    if (gw.winter) finishGwWinter(G, ctx, gw.winter);
    return;
  }
  advanceNeutralEntry(G, ctx);
};

/** 29.3: answer one neutral-entry decision; false means the move is invalid. */
export const resolveGwNeutralOption = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: {kind: string; power: Power; options: {id: string}[]},
  optionId: string,
): boolean => {
  const entry = G.gw?.neutralEntry;
  if (!G.gw || !entry || entry.current === null || entry.current !== pending.power) return false;
  if (!pending.options.some((o) => o.id === optionId)) return false;
  const power = pending.power;
  switch (pending.kind) {
    case "gwNeutralEntry": {
      if (optionId === "stay") {
        entry.choice = "stay";
        G.pending = null;
        log(G, power, "gwNeutralStayOut", {});
        openGwNeutralActionDecision(G, ctx, power, false, entry);
        return true;
      }
      if (!optionId.startsWith("join:")) return false;
      const side = optionId.slice(5);
      if (side !== "te" && side !== "ta") return false;
      if (!joinNeutralAlliance(G, ctx, power, side)) return false;
      entry.choice = side;
      if (G.gw.winter) G.gw.winter.joinedNeutrals.push({power, side});
      G.pending = null;
      openGwNeutralActionDecision(G, ctx, power, true, entry);
      return true;
    }
    case "gwNeutralAction": {
      if (optionId === "done") {
        finishCurrentNeutral(G, ctx);
        return true;
      }
      if (optionId === "redeploy") {
        if (entry.usedRedeploy) return false;
        const candidates = neutralRedeployCandidates(G, power, entry.redeployedUnits ?? []);
        if (candidates.length === 0) return false;
        G.pending = null;
        openDecision(G, ctx, {
          kind: "gwNeutralUnit",
          power,
          prompt: "Choose a unit for the free redeployment",
          promptZh: "选择免费重新部署的单位",
          promptArgs: {power},
          options: [
            ...candidates.map((candidate) =>
              option(
                `unit:${candidate.unitId}`,
                unitOptionLabel(G, candidate.unitId),
                {unitId: candidate.unitId},
                false,
                unitOptionLabel(G, candidate.unitId, "zh_CN"),
              ),
            ),
            option("skip", "Skip the free redeployment", undefined, false, "跳过免费重新部署"),
          ],
          context: {mode: "gwNeutralAction"},
          blocking: true,
        });
        return true;
      }
      if (optionId === "deploy") {
        if (entry.choice !== "te" && entry.choice !== "ta") return false;
        if (entry.usedDeploy) return false;
        const spaces = neutralDeploySpaces(G, power);
        if (G.powers[power].reserves.length === 0 || spaces.length === 0) return false;
        G.pending = null;
        openDecision(G, ctx, {
          kind: "gwNeutralDeploy",
          power,
          prompt: "Choose the space for the free deploy reserves",
          promptZh: "选择免费部署预备军的位置",
          promptArgs: {power, count: freeDeployAllowance(G, power)},
          options: [
            ...spaces.map((space) => option(space, spaceLabel(space, "en"), undefined, false, spaceLabel(space, "zh_CN"))),
            option("skip", "Skip the free deploy reserves", undefined, false, "跳过免费部署预备军"),
          ],
          context: {mode: "gwNeutralAction"},
          blocking: true,
        });
        return true;
      }
      if (optionId.startsWith("cp:")) {
        if (entry.choice !== "stay") return false;
        const target = optionId.slice(3);
        if (!isPower(target) || !neutralBonusCpTargets(G, power).includes(target)) return false;
        if (!G.gw.winter) return false;
        G.gw.winter.bonusCp[target] = (G.gw.winter.bonusCp[target] ?? 0) + 1;
        log(G, power, "gwNeutralBonusCp", {target});
        G.pending = null;
        finishCurrentNeutral(G, ctx);
        return true;
      }
      return false;
    }
    case "gwNeutralUnit": {
      const joined = entry.choice === "te" || entry.choice === "ta";
      if (optionId === "skip") {
        entry.usedRedeploy = true;
        G.pending = null;
        openGwNeutralActionDecision(G, ctx, power, joined, entry);
        return true;
      }
      if (!optionId.startsWith("unit:")) return false;
      const unitId = optionId.slice(5);
      const candidate = neutralRedeployCandidates(G, power, entry.redeployedUnits ?? []).find(
        (c) => c.unitId === unitId,
      );
      if (!candidate) return false;
      entry.unitId = unitId;
      G.pending = null;
      openDecision(G, ctx, {
        kind: "gwNeutralDestination",
        power,
        prompt: "Choose the free redeployment destination",
        promptZh: "选择免费重新部署的目的地",
        promptArgs: {power, unit: unitId},
        options: candidate.destinations.map((space) => option(space, spaceLabel(space, "en"), undefined, false, spaceLabel(space, "zh_CN"))),
        context: {mode: "gwNeutralAction", unitId},
        blocking: true,
      });
      return true;
    }
    case "gwNeutralDestination": {
      const unitId = entry.unitId;
      const unit = unitId ? G.units[unitId] : undefined;
      if (!unit || unit.owner !== power || !unit.space) return false;
      const destinations = neutralRedeployDestinations(G, power, unit);
      if (!destinations.includes(optionId)) return false;
      const from = unit.space;
      G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
      G.spaces[optionId].units.push(unit.id);
      unit.space = optionId;
      // 12.15: one free redeployment action may move every land unit, each once.
      entry.redeployedUnits = [...(entry.redeployedUnits ?? []), unit.id];
      entry.unitId = null;
      log(G, power, "gwNeutralRedeploy", {unit: unit.id, from, to: optionId});
      G.pending = null;
      const joined = entry.choice === "te" || entry.choice === "ta";
      openGwNeutralActionDecision(G, ctx, power, joined, entry);
      return true;
    }
    case "gwNeutralDeploy": {
      const joined = entry.choice === "te" || entry.choice === "ta";
      if (optionId === "skip") {
        entry.usedDeploy = true;
        G.pending = null;
        openGwNeutralActionDecision(G, ctx, power, joined, entry);
        return true;
      }
      if (!joined) return false;
      if (!neutralDeploySpaces(G, power).includes(optionId)) return false;
      // 12.15's free redeployment moves "land units": a 25.6 bonus army counts, and an attached EC travels with its host.
      const reserves = deployableReserveIds(G, power);
      const count = Math.min(reserves.length, freeDeployAllowance(G, power));
      const placed: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const unitId = reserves[i];
        const unit = G.units[unitId];
        if (!unit) continue;
        G.powers[power].reserves = G.powers[power].reserves.filter((id) => id !== unitId);
        unit.space = optionId;
        // 15.2.3/29.3: a reserve army placed by the free deploy cannot move in the impulse it was placed.
        unit.flags = {...(unit.flags ?? {}), deployedThisImpulse: true};
        G.spaces[optionId].units.push(unitId);
        placed.push(unitId);
      }
      placed.push(...deployAttachedEliteCorps(G, power, placed, optionId));
      entry.usedDeploy = true;
      log(G, power, "gwNeutralDeploy", {space: optionId, units: placed.join(",")});
      G.pending = null;
      openGwNeutralActionDecision(G, ctx, power, joined, entry);
      return true;
    }
    default:
      return false;
  }
};

const unitOptionLabel = (G: ImperialElegyState, unitId: string, locale: "en" | "zh_CN" = "en"): string => {
  const unit = G.units[unitId];
  if (!unit) return unitId;
  return locale === "zh_CN"
    ? `${unitKindLabel(unit.kind, "zh_CN")}（${spaceLabel(unit.space ?? "", "zh_CN")}）`
    : `${unit.kind} in ${spaceLabel(unit.space ?? "", "en")}`;
};

/** 29.2: flatten both rolls' applied transfers into one public result list. */
const winterColonialTransfers = (winter: GwWinterState): {
  region: "africa" | "asia";
  side: GwSide;
  by: Power;
  space: SpaceId;
  from: string | null;
}[] => [
  ...winter.colonialWar.africa.transfers.map((transfer) => ({...transfer, region: "africa" as const})),
  ...winter.colonialWar.asia.transfers.map((transfer) => ({...transfer, region: "asia" as const})),
];

/** 29.2/29.3: the shared "winter is waiting for an answer" result. */
const winterAwaitingResult = (
  G: ImperialElegyState,
  winter: GwWinterState,
  awaiting: "colonial" | "neutral",
): GwWinterSuccess => ({
  ok: true,
  turnBefore: winter.turn,
  turnAfter: G.gw?.turn ?? winter.turn,
  blockaded: winter.blockaded,
  industryLost: winter.industryLost,
  colonialWar: winter.colonialWar,
  joinedNeutrals: [...winter.joinedNeutrals],
  eliminated: [],
  ended: false,
  reason: null,
  result: G.result,
  politicalPressureLosses: [...winter.politicalPressureLosses],
  bonusCp: {...winter.bonusCp},
  usStabilityLoss: winter.usStabilityLoss,
  colonialStability: winter.colonialStability,
  colonialTransfers: winterColonialTransfers(winter),
  ...(awaiting === "colonial" ? {awaitingColonialChoices: true} : {awaitingNeutrals: true}),
  ...(awaiting === "neutral" && G.gw?.neutralEntry
    ? {neutralOrder: G.gw.neutralEntry.rolls.map((entry) => entry.power)}
    : {}),
});

/** Close the winter: pay bonus CP into planning, advance the turn, eliminate, check victory, begin planning. */
const finishGwWinter = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
): GwWinterSuccess => {
  const gw = G.gw!;
  const neutralOrder = gw.neutralEntry?.rolls.map((entry) => entry.power) ?? [];
  gw.bonusCp = {...winter.bonusCp};
  gw.neutralEntry = null;
  gw.winter = null;
  const base = {
    ok: true as const,
    turnBefore: winter.turn,
    turnAfter: winter.turn,
    blockaded: winter.blockaded,
    industryLost: winter.industryLost,
    colonialWar: winter.colonialWar,
    joinedNeutrals: [...winter.joinedNeutrals],
    bonusCp: {...winter.bonusCp},
    usStabilityLoss: winter.usStabilityLoss,
    colonialStability: winter.colonialStability,
    neutralOrder,
    politicalPressureLosses: [...winter.politicalPressureLosses],
    colonialTransfers: winterColonialTransfers(winter),
  };
  // 32.2/30.2 safety net: reconcile Italy's home keys before the elimination checks.
  syncItalianHomeKeys(G, ctx);
  const eliminated: Power[] = [];
  for (const power of POWERS) {
    if (G.powers[power].eliminated) continue;
    if (!gw.belligerents.includes(power)) continue;
    if (G.powers[power].stability > 0) continue;
    eliminatePower(G, power, ctx, "stability");
    eliminated.push(power);
  }
  // 30.1 safety net: an occupied capital that reached the winter (or was occupied by a non-battle path) surrenders immediately.
  for (const power of resolveCapitalSurrenders(G, ctx)) {
    if (!eliminated.includes(power)) eliminated.push(power);
  }
  // 30.1 safety net: sweep orphaned minors and commanders, even for eliminations from before this winter; idempotent, so nothing is double-logged.
  sweepOrphanedMinorUnits(G);
  checkGwVictory(G, ctx);
  if (G.result) {
    return {...base, eliminated, ended: true, reason: "elimination", result: G.result};
  }
  gw.turn += 1;
  base.turnAfter = gw.turn;
  // 2.2.2/2.2.3: an alliance defeat ends the war at once. Only a winter in
  // which neither alliance has won goes on to the GW turn-5 limit.
  if (gw.turn > 5) {
    endGreatWar(G, ctx, "turnLimit");
    return {...base, eliminated, ended: true, reason: "turnLimit", result: G.result};
  }
  beginGwTurn(G, ctx);
  if (G.phase === "gwPlanning") eventsOf(ctx).setPhase("gwPlanning");
  return {...base, eliminated, ended: false, reason: null, result: G.result};
};

/** GW-08/09 Political Pressure: comma-separated pressured powers. */
export const POLITICAL_PRESSURE_KEY = "politicalPressure";
/** GW-08/09 Political Pressure: the GW turn the pressure applies to. */
export const POLITICAL_PRESSURE_TURN_KEY = "politicalPressureTurn";
/** GW-10 Exhaustion: "stability" or "vp" while it is active this GW turn. */
export const EXHAUSTION_KEY = "exhaustion";
/** Per-power flag: the GW turn in which that power made a land attack. */
export const LAND_ATTACK_TURN_FLAG = "landAttackTurn";

/** GW-08/09: occupying an empty enemy key satisfies the attack condition, checked from every land maneuver. */
export const notePoliticalPressureOccupation = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  if (!G.gw?.active) return false;
  const turn = G.gw.turn;
  if (Number(G.persistent[POLITICAL_PRESSURE_TURN_KEY] ?? -1) !== turn) return false;
  if (!pressuredPowers(G).includes(power)) return false;
  if (Number(G.powers[power]?.flags[LAND_ATTACK_TURN_FLAG] ?? -1) === turn) return false;
  const state = G.spaces[space];
  if (!state || !isGwKeySpace(space)) return false;
  if (state.control === power) return false;
  // "controlled or occupied by an enemy": the key's holder must be a power this one is at war with.
  const holders = [state.control, state.occupiedBy].filter(
    (owner): owner is NonNullable<typeof owner> => owner !== null && owner !== undefined,
  );
  const enemy = holders.some((owner) =>
    isPower(owner) ? atWar(G, power, owner) : (() => {
      const controller = minorController(G, owner);
      return controller !== null && atWar(G, power, controller);
    })(),
  );
  if (!enemy) return false;
  // Printed "Occupying an empty key": a space still holding an enemy land unit
  // (for example after marching into a shared trench-battle space) is not empty.
  const hostileLand = landUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner, space));
  if (hostileLand) return false;
  G.powers[power].flags[LAND_ATTACK_TURN_FLAG] = turn;
  log(G, power, "gwPoliticalPressureSatisfied", {space});
  return true;
};

/** A key, capital or subcapital — the prerequisites the printed clause names. */
const isGwKeySpace = (space: SpaceId): boolean => {
  const type = SPACES[space]?.type;
  return type === "key" || type === "capital" || type === "subcapital";
};

/** GW-10 (27.3): the resolved card queues its mode here; it activates at impulse end, not retroactively. */
export const queueGwExhaustion = (
  G: ImperialElegyState,
  power: Power,
  mode: GwExhaustionMode,
): void => {
  if (!G.gw?.active) return;
  G.gw.exhaustionPending = {mode, power, turn: G.gw.turn};
};

/** Activate the queued GW-10 mode at impulse end; null when nothing is queued, stale, or turn 0. */
export const activateGwExhaustion = (G: ImperialElegyState): GwExhaustionMode | null => {
  const pending = G.gw?.exhaustionPending ?? null;
  if (!G.gw || pending === null) return null;
  G.gw.exhaustionPending = null;
  // A stale queue from another GW turn is inert.
  if (pending.turn !== G.gw.turn) return null;
  // "Neither event triggers on GW turn 0."
  if (gwExhaustionTurnZero(G)) {
    log(G, pending.power, "gwTurnZero", {card: EXHAUSTION_CARD});
    return null;
  }
  if (pending.mode === "vp") {
    for (const power of POWERS) {
      if (G.powers[power].eliminated) continue;
      if (!(G.gw.belligerents ?? []).includes(power)) continue;
      G.powers[power].vp -= 1;
    }
  }
  G.persistent[EXHAUSTION_KEY] = pending.mode;
  log(G, pending.power, "gwExhaustionActivated", {mode: pending.mode});
  return pending.mode;
};

/** Powers currently under GW-08/09 pressure this turn. */
export const pressuredPowers = (G: ImperialElegyState): Power[] =>
  String(G.persistent[POLITICAL_PRESSURE_KEY] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part): part is Power => isPower(part));

/** Record that `power` may not be pressured again until the list is cleared. */
export const addPressuredPower = (G: ImperialElegyState, power: Power): void => {
  const list = pressuredPowers(G).filter((p) => p !== power);
  list.push(power);
  G.persistent[POLITICAL_PRESSURE_KEY] = list.join(",");
  G.persistent[POLITICAL_PRESSURE_TURN_KEY] = G.gw?.turn ?? 0;
};

/** GW-08/09: is `power` adjacent to an enemy army?  A non-adjacent player can neither target nor be affected. */
export const adjacentToEnemyArmies = (G: ImperialElegyState, power: Power): boolean => {
  for (const def of Object.values(SPACES)) {
    if (def.type === "navalBox") continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    const ownArmy = landUnitsIn(G, def.id).some(
      (unit) =>
        isArmyKind(unit.kind) &&
        (unit.owner === power ||
          (!isPower(unit.owner) && unit.owner !== "US" && unit.owner !== "IT" &&
            minorController(G, unit.owner) === power)),
    );
    if (!ownArmy) continue;
    for (const next of neighboursOf(def.id)) {
      if (!G.spaces[next]) continue;
      const enemyArmy = landUnitsIn(G, next).some(
        (unit) =>
          isArmyKind(unit.kind) &&
          !String(unit.owner).startsWith("REBEL:") &&
          hostileOwner(G, power, unit.owner, next),
      );
      if (enemyArmy) return true;
    }
  }
  return false;
};

/** 29.0 winter options; the live phase hook leaves the choice policy to ctx. */
export interface GwWinterOptions {
    /** Force interactive winner choices; omitted, only the live `gwWinter` phase hook prompts. */
  promptChoices?: boolean;
}

/** 29.3: run the neutral-entry stage then close the winter. */
const runNeutralEntry = (
  G: ImperialElegyState,
  ctx: Ctx,
  winter: GwWinterState,
): GwWinterResult => {
  const gw = G.gw!;
  // AU's 33.4 side effect from winter's start must settle before 29.3 or winter close.
  if (G.pending?.kind === "auUnstable") return winterAwaitingResult(G, winter, "colonial");
  if (!gw.neutralEntry) {
    const neutrals = livingNeutrals(G);
    if (neutrals.length === 0) return finishGwWinter(G, ctx, winter);
    const rolls = rollOffNeutralOrder(G, ctx, neutrals);
    gw.neutralEntry = {
      queue: rolls.map((entry) => entry.power),
      current: null,
      rolls,
      choice: null,
      usedRedeploy: false,
      usedDeploy: false,
      unitId: null,
      redeployedUnits: [],
    };
  }
  advanceNeutralEntry(G, ctx);
  if (G.pending !== null) return winterAwaitingResult(G, winter, "neutral");
  return finishGwWinter(G, ctx, winter);
};

/** Continue the winter once every 29.2 colonial choice is answered. */
const continueWinterAfterColonial = (G: ImperialElegyState, ctx: Ctx, winter: GwWinterState): void => {
  runNeutralEntry(G, ctx, winter);
};

/** Resolve the GW winter (29.0): blockade -> colonial war -> neutral entry -> turn advance/elimination -> turn-5 limit -> planning.  Live neutrals open decisions; with none it completes synchronously. */
export const resolveGwWinter = (
  G: ImperialElegyState,
  ctx: Ctx,
  options: GwWinterOptions = {},
): GwWinterResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (G.phase !== "gwWinter") return fail("wrongPhase", "Not in the GW winter step");
  if (G.pending !== null) return fail("pending", "A pending decision blocks the winter step");
  const gw = G.gw;
  const interactive = options.promptChoices ?? ctx.phase === "gwWinter";

  if (!gw.winter) {
    const turnBefore = gw.turn;
    // GW-08/09: a pressured player that made no land attack loses one stability. The flag is cleared here so it cannot leak into the next turn.
    const pressureTurn = Number(G.persistent[POLITICAL_PRESSURE_TURN_KEY] ?? -1);
    const pressureLosses: Power[] = [];
    if (pressureTurn === turnBefore) {
      for (const power of pressuredPowers(G)) {
        if (!G.powers[power] || G.powers[power].eliminated) continue;
        if (Number(G.powers[power].flags[LAND_ATTACK_TURN_FLAG] ?? -1) === turnBefore) continue;
        if (!adjacentToEnemyArmies(G, power)) continue;
        changeStability(G, power, -1, ctx);
        pressureLosses.push(power);
      }
    }
    delete G.persistent[POLITICAL_PRESSURE_KEY];
    delete G.persistent[POLITICAL_PRESSURE_TURN_KEY];
    for (const p of POWERS) delete G.powers[p].flags[LAND_ATTACK_TURN_FLAG];
    // GW-10 Exhaustion and every other "for the rest of the turn" card flag end with this GW turn; a queued mode that never activated is dropped with it.
    delete G.persistent[EXHAUSTION_KEY];
    gw.exhaustionPending = null;
    clearTurnDurationFlags(G);
    // GW tutorial (playbook p. 7): the AU/Serbia and OT winter clauses are scenario rules, so `engine/scenario.ts` owns the guards and this calls them.
    const sawSerbianBattle = (gw.turnZeroBattles ?? []).some(
      (battle) => battle.attacker === "AU" && battle.to === "serbia",
    );
    applyAuSerbiaClause(G, sawSerbianBattle, (state, power, delta) => changeStability(state, power, delta, ctx));
    // The tutorial's OT clause is a printed neutral entry (29.3), so it needs an
    // order slot and the bonus rebalance; without them OT had a budget but no slot and the maneuver step could never reach winter.
    if (applyOttomanWinterJoin(G)) {
      insertNeutralOrderSlot(G, "OT");
      rebalanceBonusImpulse(G);
    }
    // Clear any winter continuation left by an older interrupted save.
    gw.neutralEntry = null;

    // 29.1: blockade (turn 0 is not a year); the new set applies to the coming turn, and GW-07 reads "currently"/"last turn" from the two sets.
    const {blockaded, industryLost} = applyBlockade(G, turnBefore);
    gw.blockadedLastTurn = [...(gw.blockaded ?? [])];
    gw.blockaded = [...blockaded];
    // 29.1.1: enemy ships in the North Atlantic cost the US 1 stability.
    const usStabilityLoss = usNorthAtlanticCheck(G, ctx);
    // 29.2: the live path defers the losing loss choice and the winner's rewards to pending decisions; every other caller applies them deterministically.
    const africa = resolveColonialWar(G, ctx, "africa", {deferLosses: interactive, deferTransfers: interactive});
    const asia = resolveColonialWar(G, ctx, "asia", {deferLosses: interactive, deferTransfers: interactive});
    gw.lastColonialWar = {africa: africa.winner ?? undefined, asia: asia.winner ?? undefined};
    const winter: GwWinterState = {
      turn: turnBefore,
      blockaded,
      industryLost,
      colonialWar: {africa, asia},
      // 29.2.1 checks the map after both wars' losses and transfers.
      colonialStability: interactive ? [] : applyColonialStability(G, ctx, africa, asia),
      joinedNeutrals: [],
      bonusCp: {},
      usStabilityLoss,
      politicalPressureLosses: pressureLosses,
    };
    if (interactive) {
      winter.colonialStabilityPending = true;
      // 29.2: one loss choice and one transfer choice per colonial roll; bonus-CP choices are planned after every transfer (control can change with them).
      const losses: GwColonialLossChoice[] = [];
      const choices: GwColonialTransferChoice[] = [];
      for (const region of ["africa", "asia"] as const) {
        const roll = winter.colonialWar[region];
        if (roll.winner === null) continue;
        const count = Math.abs(roll.te - roll.ta) >= 4 ? 2 : 1;
        const losingSide: GwSide = roll.winner === "te" ? "ta" : "te";
        const loser = colonialController(G, losingSide);
        if (loser === null || colonialLossCandidates(G, region, losingSide).length === 0) {
          // No living player can answer (or there is nothing to lose): take the printed loss deterministically so it is never skipped.
          applyColonialLosses(G, region, losingSide, count, roll);
        } else {
          losses.push({region, side: losingSide, by: loser, remaining: count, done: false});
        }
        const by = colonialController(G, roll.winner, winter.blockaded);
        if (by === null) {
          log(G, undefined, "gwColonialTransfer", {region, space: "", skip: true, remaining: count});
          continue;
        }
        choices.push({region, side: roll.winner, by, remaining: count, taken: [], done: false});
      }
      winter.colonialLosses = losses;
      winter.colonialTransfers = choices;
      winter.colonialBonus = [];
      winter.colonialBonusPlanned = false;
    } else {
      awardColonialBonusCp(G, winter);
    }
    gw.winter = winter;
  }
  const winter = gw.winter;

  if (interactive && advanceWinterColonialChoices(G, ctx, winter)) {
    return winterAwaitingResult(G, winter, "colonial");
  }
  return runNeutralEntry(G, ctx, winter);
};

// ------------------------------------------------------------------ US / Italy

/** 25.3/26.3: an Italy that joined on its own side (Outbreak Step or blamed incident) owns its units. */
export const isIndependentItaly = (G: ImperialElegyState): boolean =>
  G.gw?.italyIn === true && G.persistent.italyIndependent === true && gwMajorSide(G, "IT") !== null;

/** Who commands Italy's units: its own sovereign name, or the led side's player. */
export const italyCommander = (G: ImperialElegyState): "IT" | Power | null => {
  if (G.gw?.italyIn === true) {
    if (isIndependentItaly(G)) return "IT";
    const side = gwMajorSide(G, "IT");
    return side === null ? null : pickSidePower(G, side);
  }
  // 22.4 also applies outside the GW: in a limited war Italy is controlled by the allied player earliest in that war's initiative order.
  if (G.war !== null) return italyWartimeCommander(G, G.war);
  return null;
};

const ITALY_ARMY_KIND: Unit["kind"] = "italianArmy";

// The printed Italian totals and the 22.4 placement order live in rules.ts so the end-phase 20.3 rebuild can read them without an import cycle.
export {ITALIAN_ARMY_COUNTER_MAX, ITALIAN_STANDING_ARMIES};

export interface ItalianRedeployResult {
  /** Units this call placed; `space: null` is the Minor Power Build Box. */
  placed: {space: SpaceId | null; unitId: string}[];
  /** Italian army counters in play (map + reserve) after the call. */
  armies: number;
  /** The port that received the naval grant, when this call placed it. */
  navalSpace: SpaceId | null;
}

/** 22.4: one standing army in Rome, two next to player-controlled spaces, the squadron in Naples (else Piedmont).  Idempotent, capped at five armies. */
export const redeployItaly = (G: ImperialElegyState, ctx?: Ctx): ItalianRedeployResult => {
  const result: ItalianRedeployResult = {placed: [], armies: 0, navalSpace: null};
  if (!isItalyUnified(G)) return result;
  const italianArmies = (): Unit[] =>
    Object.values(G.units).filter((unit) => unit.owner === "IT" && unit.kind === ITALY_ARMY_KIND);
  const hasArmy = (space: SpaceId): boolean => italianArmies().some((unit) => unit.space === space);
  const armiesBefore = italianArmies();
  const standing = armiesBefore.filter((unit) => unit.space !== null && unit.space !== undefined).length;
  // 22.2/22.3.1/4.2: three standing armies plus any permanently granted reserves, never above the printed row of 5.
  const target = italianArmyTarget(G);
  let remaining = Math.max(
    0,
    Math.min(
      target - armiesBefore.length,
      // 4.2: the printed Italian army row is the hard ceiling for 22.4.
      nonPlayerCounterRemaining(G, "IT", "army") ?? 0,
    ),
  );
  // 22.4 places only standing armies on the map; a reserve in the box stays one.
  const mapSlots = Math.max(0, Math.min(ITALIAN_STANDING_ARMIES - standing, remaining));
  const used: SpaceId[] = [];
  const placeArmy = (space: SpaceId): boolean => {
    const unit = placeNonPlayerCounter(G, "IT", ITALY_ARMY_KIND, space, 2);
    if (unit === null) return false;
    result.placed.push({space, unitId: unit.id});
    used.push(space);
    remaining -= 1;
    return true;
  };
  // 22.4: Rome first, then the frontier spaces, then any other Italian space (shared with the 20.3 rebuild through `italianArmyDeploySpaces`).
  let placedOnMap = 0;
  for (const space of italianArmyDeploySpaces(G)) {
    if (placedOnMap >= mapSlots) break;
    if (used.includes(space) || hasArmy(space)) continue;
    if (placeArmy(space)) placedOnMap += 1;
  }
  // Last resort: the Minor Power Build Box ("Place destroyed Italian units in the Minor Power Build Box space marked Italy", 22.4); a null space is off-map.
  while (remaining > 0) {
    const unit = placeNonPlayerCounter(G, "IT", ITALY_ARMY_KIND, null, 2);
    if (unit === null) break;
    result.placed.push({space: null, unitId: unit.id});
    remaining -= 1;
  }
  // 22.2's single naval squadron, created only on the first redeployment; Naples and Piedmont are the only printed ports, so occupied Naples falls back.
  const hasNavy = Object.values(G.units).some((unit) => unit.owner === "IT" && unit.naval === true);
  if (!hasNavy && armiesBefore.length === 0 && nonPlayerHasCounterFor(G, "IT", "squadron")) {
    const navalSpace = italianNavalDeploySpace(G);
    if (navalSpace !== null) {
      const unit = placeNonPlayerCounter(G, "IT", "squadron", navalSpace, 2);
      if (unit !== null) {
        result.placed.push({space: navalSpace, unitId: unit.id});
        result.navalSpace = navalSpace;
      }
    }
  }
  result.armies = italianArmies().length;
  return result;
};

/** Give unified Italy its 22.4 forces, clear its markers from its home keys and replace its minor units.  Idempotent. */
export const establishItalianPresence = (G: ImperialElegyState, ctx?: Ctx): number => {
  if (!isItalyUnified(G)) return 0;
  const homes = italianHomeKeys().filter((id) => {
    const state = G.spaces[id];
    if (!state) return false;
    if (state.occupiedBy !== null && state.occupiedBy !== undefined) return false;
    if (!isPower(state.control)) return state.control !== null && String(state.control) !== "IT";
    return String(state.control) === "IT";
  });
  for (const id of homes) {
    // A unified nation's minor states are its own territory, not dependencies.
    setSpaceControl(G, id, "IT", {clearInfluence: true, clearDiplomacy: true});
    G.spaces[id].ally = null;
  }
  for (const unitId of Object.keys(G.units)) {
    const unit = G.units[unitId];
    if (!unit.space || !homes.includes(unit.space)) continue;
    if (ITALIAN_MINOR_POWERS.has(String(unit.owner))) removeUnit(G, unitId);
  }
  const redeploy = redeployItaly(G, ctx);
  if (G.persistent.italyUnifiedAt === undefined) G.persistent.italyUnifiedAt = G.turn;
  if (redeploy.placed.length > 0) {
    // The old log named the army spaces and the reserve remainder; keep that shape (the naval grant is part of the redeployment, not an "army" space).
    const spaces = [
      ...new Set(
        redeploy.placed
          .filter((entry) => entry.space !== null && G.units[entry.unitId]?.kind === ITALY_ARMY_KIND)
          .map((entry) => entry.space as SpaceId),
      ),
    ];
    const reserve = redeploy.placed.filter((entry) => entry.space === null).length;
    log(G, undefined, "gwItalyPresence", {spaces: spaces.join(","), reserve});
    eventsOf(ctx).setActivePlayers({all: "play"});
  }
  return redeploy.placed.length;
};

/** Put the US or Italy into the Great War on one side (`"US"`/`"IT"` slots, side in `G.flags`); `independent` makes Italy fight on its own account. */
export const enterGwAlly = (
  G: ImperialElegyState,
  ctx: Ctx,
  ally: "IT" | "US",
  side: GwSide,
  options: {independent?: boolean} = {},
): GwAllyEntryResult => {
  if (!G.gw?.active) return fail("noGreatWar", "The Great War is not active");
  if (side !== "te" && side !== "ta") return fail("invalidEntry", "A side must be te or ta");
  if (ally === "US" && G.gw.usIn) return fail("alreadyEntered", "The US has already entered");
  if (ally === "IT" && G.gw.italyIn) return fail("alreadyEntered", "Italy has already entered");
  if (hasSurrendered(G, ally)) return fail("invalidEntry", `${ally === "US" ? "The US" : "Italy"} has surrendered`);
  if (ally === "US" && G.gw.usStability <= 0) return fail("invalidEntry", "US stability is exhausted");
  if (ally === "IT" && G.gw.italyStability <= 0) return fail("invalidEntry", "Italian stability is exhausted");
  if (ally === "US") {
    G.gw.usIn = true;
    G.flags.usSide = side;
  } else {
    G.gw.italyIn = true;
    G.flags.italySide = side;
    G.persistent.italyIndependent = options.independent === true;
  }
  if (ally === "US") {
    G.gw.order.push("US");
    // 26.3: the US always acts before Italy.
    reorderMajorSlots(G);
  } else {
    G.gw.order.push("IT");
    reorderMajorSlots(G);
    // 25.3 + 26.3: Italy joins with a fresh war budget and, while it is fighting on its own account, the Kingdom of Italy holds the ground.
    G.gw.italyBudget = 2;
    if (G.persistent.italyIndependent === true) establishItalianPresence(G, ctx);
  }
  if (ally === "US") {
    // 32.1: three US armies and all four US naval units (two if Dreadnoughts has
    // not been played) enter in the South with 1 CP on the entry turn; 4.2's printed row caps the placement.
    for (let i = 0; i < 3; i += 1) placeNonPlayerCounter(G, "US", "usArmy", US_ENTRY_SPACE, 2);
    placeNonPlayerCounter(G, "US", "squadron", US_ENTRY_SPACE, 2);
    placeNonPlayerCounter(G, "US", "squadron", US_ENTRY_SPACE, 2);
    if (G.persistent.dreadnoughts === true) {
      placeNonPlayerCounter(G, "US", "dreadnought", US_ENTRY_SPACE, 2);
      placeNonPlayerCounter(G, "US", "dreadnought", US_ENTRY_SPACE, 2);
    }
    G.gw.usBudget = 1;
  }
  // 32.2/30.2: keys already in enemy hands at entry are the baseline, so only later losses cost stability — but an already-taken Rome surrenders at once.
  if (ally === "IT") G.gw.italyLostKeys = enemyOccupiedItalianKeys(G);
  const orderIndex = G.gw.order.indexOf(ally);
  let budget = ally === "US" ? G.gw.usBudget : G.gw.italyBudget;
  log(G, undefined, "gwAllyEntry", {ally, side});
  if (ally === "IT") {
    // A pre-entry enemy occupation of Rome surrenders Italy at once (30.2).
    syncItalianHomeKeys(G, ctx);
    if (hasSurrendered(G, "IT")) budget = 0;
  }
  return {ok: true, ally, side, orderIndex, budget, bonusImpulse: true};
};

const US_ENTRY_SPACE: SpaceId = "the-south";

/** 26.3: the US always acts before Italy, whichever entered first. */
const reorderMajorSlots = (G: ImperialElegyState): void => {
  if (!G.gw) return;
  const usIndex = G.gw.order.indexOf("US");
  const itIndex = G.gw.order.indexOf("IT");
  if (usIndex >= 0 && itIndex >= 0 && itIndex < usIndex) {
    G.gw.order[itIndex] = "US";
    G.gw.order[usIndex] = "IT";
  }
};

/** 25.2: the US alliance chit's box (it starts in the neutral box). */
export const usAllianceBox = (G: ImperialElegyState): AllianceBox => {
  const raw = G.persistent.usAlliance;
  return isAllianceBox(raw) ? raw : "neutral";
};

/** 25.3 / 25.7.1: how Italy acts at the Outbreak Step — committed joins, aligned on 4+, neutral stays out, blamed joins at once.  Runs after `formAlliances`. */
export const resolveItalyAtOutbreak = (
  G: ImperialElegyState,
  ctx: Ctx,
  incident: string,
  actor: Power | null = null,
  /** The Crisis Table's real blame when the caller knows it (23.0–23.5). */
  crisis?: {blame?: Power | "IT" | null; label?: string; alliance?: GwSide | null},
): ItalyOutbreakPlan => {
  // 25.3: "if Italy is blamed for the inciting incident based on the Crisis Table
  // Result" — only an explicit table result (23.3 naming Italy as the bordering
  // nation) blames it; the inciting card itself never does.
  const blamed = crisis?.blame === "IT";
  // Lazy roll: 25.3 rolls only for an aligned box, so a neutral/committed/blamed
  // Italy must not consume a die out of the game's RNG stream.
  const plan = planItalyOutbreak(G, blamed, () => die(ctx, 6));
  let side = plan.side;
  if (plan.outcome === "blamed") {
    // 23.3: "if Italy was chosen it shifts into the alliance opposing the targeted
    // player" — the table's opposing alliance decides (and `applyBorderingChoice`
    // has already shifted the chit into it); the box it already stood in and the
    // card player's side are only fallbacks when no table context arrives.
    side = crisis?.alliance ?? side ?? (actor !== null ? sideOf(G, actor) : null) ?? sideOf(G, "GE") ?? "ta";
  }
  if (plan.outcome === "alignedWithdrew") setItalyAllianceBox(G, "neutral");
  // A blamed or committed Italy joins; pin the chit afterwards so it never stands
  // in the other alliance's box while fighting for this one (and only when the
  // entry actually happened).
  let entered = false;
  if ((plan.outcome === "alignedJoined" || plan.outcome === "committed" || plan.outcome === "blamed") && side) {
    entered = enterGwAlly(G, ctx, "IT", side, {independent: true}).ok;
    if (entered) pinItalyChitToSide(G, side);
  }
  log(G, undefined, "gwItalyOutbreak", {
    outcome: plan.outcome,
    box: plan.box,
    side,
    roll: plan.roll,
    incident,
    by: plan.outcome === "blamed" ? actor : null,
    crisis: crisis?.label ?? "",
    blamed: crisis?.blame ?? "",
    alliance: plan.outcome === "blamed" ? (side ?? null) : null,
    entered,
  });
  return {...plan, side};
};

/** Why GW #2 is being evaluated. */
export type MajorEntryMode =
  /** Is the card legal to play right now?  GW #2 cannot be played on GW turn 0. */
  | "play"
  /** Which choices does an already-legal play offer? */
  | "resolve";

/** GW #2: who can still join; the card cannot be played on GW turn 0 (neither Italy nor the US). */
export function majorEntryCandidates(G: ImperialElegyState, power: Power, mode: MajorEntryMode = "play"): ("IT" | "US")[] {
  if (!G.gw?.active) return [];
  if (sideOf(G, power) === null) return [];
  const turn = G.gw.turn ?? 0;
  if (turn <= 0) return [];
  const out: ("IT" | "US")[] = [];
  if (italyEntryAvailable(G) && (mode === "resolve" || gw02EventOpen(G, power))) out.push("IT");
  // 25.2: no US alliance chit on the track if the CSA won the ACW or it is still ongoing — no chit means no GW entry.
  const usOnTrack = G.persistent.acw !== true && G.persistent.csaIndependent !== true;
  if (usOnTrack && !G.gw.usIn && !hasSurrendered(G, "US") && G.gw.usStability > 0) out.push("US");
  return out;
}

/** GW #2's choices for the playing power (`mode` separates legality from resolution). */
export function majorEntryOptions(G: ImperialElegyState, power: Power): ("IT" | "US")[] {
  return majorEntryCandidates(G, power, "play");
}

export interface MajorEntryOutcome {
  major: "IT" | "US";
  side: GwSide;
  roll: number | null;
  /** The US box after the shift; null for Italy (see `italyBox`). */
  usBox: AllianceBox | null;
  /** Italy's Alliance Track box once the shift and the pin are applied. */
  italyBox: AllianceBox | null;
  entered: boolean;
}

/** Resolve GW #2: Italy rolls 4-6 to shift and join (25.3); the US shifts one box and joins when committed. */
export const resolveMajorPowerEntry = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  major: "IT" | "US",
): MajorEntryOutcome | null => {
  // The play already spent the outbreak allowance; resolve against who can still join without re-gating the card's timing.
  if (!majorEntryCandidates(G, power, "resolve").includes(major)) return null;
  const side = sideOf(G, power)!;
  if (major === "IT") {
    const roll = die(ctx, 6);
    const from = italyAllianceBox(G);
    const plan = italyGwCardEntryPlan(G, side as ItalySide, roll);
    const entered = plan.outcome === "alignedJoined" && enterGwAlly(G, ctx, "IT", side).ok;
    // GW #2's shift can leave the chit in neutral or even the other alliance's
    // box; Italy still joins, so the marker must agree with the side it fights for.
    if (entered) pinItalyChitToSide(G, side as ItalySide);
    const to = italyAllianceBox(G);
    log(G, power, "gwMajorEntry", {major, side, roll, from, to, box: to, entered});
    return {major, side, roll, usBox: null, italyBox: to, entered};
  }
  const index = ALLIANCE_TRACK.indexOf(usAllianceBox(G));
  const next = ALLIANCE_TRACK[Math.max(0, Math.min(ALLIANCE_TRACK.length - 1, index + (side === "te" ? 1 : -1)))];
  G.persistent.usAlliance = next;
  const entered = isCommittedBox(next) && enterGwAlly(G, ctx, "US", side).ok;
  log(G, power, "gwMajorEntry", {major, side, box: next, entered});
  return {major, side, roll: null, usBox: next, italyBox: null, entered};
};

/** GW #2's fallback: a random GW card not removed, discarded, held, in front or resolving. */
export const drawReplacementGwCard = (G: ImperialElegyState, ctx: Ctx, power: Power): CardId | null => {
  if (!G.gw) return null;
  const unavailable = new Set<CardId>([...G.removed, ...(G.gw.discard ?? [])]);
  for (const entry of gwCombatCardsInFront(G)) unavailable.add(entry.cardId);
  for (const p of POWERS) {
    const card = G.powers[p].gwCard;
    if (card) unavailable.add(card);
    for (const id of G.powers[p].reminders ?? []) unavailable.add(id);
  }
  if (G.resolvingCard) unavailable.add(G.resolvingCard);
  const pool = CARDS.greatWar.map((card) => card.id).filter((id) => !unavailable.has(id));
  if (pool.length === 0) return null;
  const card = pool[Math.max(0, Math.min(pool.length - 1, die(ctx, pool.length) - 1))];
  G.powers[power].gwCard = card;
  return card;
};

/** Map an `"IT"`/`"US"` slot back to the controlling major power, for UI labels. */
export const allyImpulseController = (G: ImperialElegyState, ally: "IT" | "US"): Power | null => {
  if (!G.gw) return null;
  const side = allySide(G, ally);
  if (!side) return null;
  return pickSidePower(G, side);
};
