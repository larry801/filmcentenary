/**
 * The Victoria bot (v2) — an alternative bot policy selected by
 * `botProfileOf(G) === "victoria"` (`configuration.ts#BotProfile`).
 *
 * Source: `~/Downloads/Imperial_Elegy_Victoria_bot_(v2).pdf` (16 pp).  It is a
 * third-party design, not the printed Rule 34 bot: it reveals one card per impulse
 * from a "pile" (the bot's hand, top = index 0), rolls **2d6** for priority 2 with a
 * doubles branch and surprise wars, and prints an excess-CP ladder including
 * strategic rivalry and alliance-strengthening.  Rule 34 (`engine/bot.ts`) stays
 * untouched; `botProfileOf` chooses between the two.
 *
 * The sheet leaves many choices to "HPD" (human player discretion).  For an
 * automated seat every one of them is a deterministic heuristic: the nearest-enemy
 * redeployment, the closest war objectives, the printed placement priorities.  Where
 * the engine has no move for a printed instruction (removing an *opponent's* diplomacy
 * marker; the paper "human overrule"), the instruction is skipped and play continues
 * down the list, as the sheet directs for an impossible action.
 */
import type {Ctx} from "boardgame.io";
import {CardId, ImperialElegyState, Power, PowerOrMinor, POWERS, SpaceId} from "../types";
import {
  BotMove,
  actionPhaseExitForPhase,
  alliedBmpitDice,
  battleDefenderSide,
  bmpitTarget,
  botAllianceCost,
  botArmySteps,
  botChoiceIndex,
  botEfPacifyMove,
  botFortSpace,
  botNavalBuildMove,
  botPacifyCandidates,
  botPendingMove,
  botProbeCtx,
  botRecruitSpace,
  cpPlayProblem,
  declarationTargetArmySteps,
  diplomacyTarget,
  findRebelTarget,
  gwPriorityTwo,
  gwRequiredAction,
  isCpSpendable,
  italyMpitGrantLive,
  mandatoryInHand,
  minorAllianceTargets,
  objectiveDistances,
  roll2d6,
  wartimeNavalOrders,
  wartimePriorityOne,
  wartimePriorityTwo,
  wartimeRequiredAction,
} from "./bot";
import {impulseAlreadyUsed} from "../moves";
import {ctxWithBotRandom} from "./botRandom";
import {botProfileOf, isBotPower} from "../configuration";
import {
  homeCardPendingMove,
  homeCardPreplayMove,
  homeGrantMove,
  specialHomeDeclarationMove,
  ukBalanceOfPowerMove,
} from "./botHomeCards";
import {cardById, shuffle} from "./deck";
import {dealsOf, negotiationDoneFor} from "./negotiation";
import {SPACES, neighboursOf, isNavalBox} from "../constant/spaces";
import {
  allied,
  atWar,
  fleetPlacementProblem,
  isArmyKind,
  isPower,
  landUnitsIn,
  minorController,
  navalUnitsIn,
  PORT_NAVAL_LIMIT,
  warDeclarationEntitlement,
  warDeclarationPolicy,
} from "./rules";
import {canPassWarImpulse, hasTruce, holdsWarImpulse, warCapitalFallen, WarTarget, warTargetKey, isMinorWarTargetArg} from "./limitedWar";
import {AU_NATIONALITIES, canRecruitIn, pacificationCost, recruitmentLimits} from "./characteristics";
import {
  buildEf as buildEfMove,
  constructFleet as constructFleetMove,
  industrialize as industrializeMove,
  responseCardEligibility,
  removeMinorAlliance as removeMinorAllianceMove,
} from "../moves";
import {pacificationProblem} from "./pacification";
import {diplomacyPlacementProblem, influencePlacementProblem, removeMarkerProblem} from "./foreignAffairs";
import {declarationDefenders, declarationObjectives, declarationTargetCandidates} from "./declarationTargets";
import {validateWarAim, warBudgetCardIds} from "./limitedWar";
import {reserveRemaining} from "./economy";
import {currentGwImpulse, gwCardProblem, gwFinishImpulseProblem} from "./gwImpulse";
import {isFinalTurn} from "./scenario";
import {eventPlayability} from "./playability";
import {NAR_NAVAL_LIMIT, hasCounterFor} from "./counters";
import {victoriaPrintedAim, victoriaRegion, VICTORIA_HOME_CARD, VICTORIA_HOME_ROLLS} from "./botVictoriaTables";

export type PacificationPolicy = (state: ImperialElegyState, power: Power, space: SpaceId) => boolean;

// ---------------------------------------------------------------- small guns

/** One die from the bot's own stream; 3 when a bare ctx carries no random plugin. */
const rollDie = (ctx: Ctx, sides = 6): number => {
  const random = (ctx?.random as {Die?: (sides: number) => number} | undefined);
  if (typeof random?.Die !== "function") return 3;
  try {
    const value = random.Die(sides);
    return typeof value === "number" && value >= 1 && value <= sides ? value : 3;
  } catch {
    return 3;
  }
};

const pickOne = <T,>(ctx: Ctx, items: readonly T[]): T | null =>
  items.length === 0 ? null : items[botChoiceIndex(ctx, items.length)];

/** p. 2: the bot's pile is its hand; the revealed card is the top one. */
const topCard = (G: ImperialElegyState, power: Power): CardId | null => G.powers[power].hand[0] ?? null;

/** True when this seat plays the Victoria policy (bot seats of a Victoria match). */
export const isVictoriaSeat = (G: ImperialElegyState, power: Power): boolean =>
  botProfileOf(G) === "victoria" && (isBotPower(G, power) || G.powers[power]?.flags?.isBot === true);

/** p. 13: a card never used as a budget / offer: home, mandatory, or a bot-box always-play. */
const reservedCard = (G: ImperialElegyState, power: Power, cardId: CardId): boolean => {
  const def = cardById(cardId);
  return def.kind === "home" || def.type === "mandatory" || def.type === "mandatoryResponse"
    || def.botBox?.includes(power) === true;
};

/** A card that is neither home nor mandatory: the ordinary pile card. */
const ordinaryCard = (cardId: CardId): boolean => {
  const def = cardById(cardId);
  return def.kind !== "home" && def.type !== "mandatory" && def.type !== "mandatoryResponse";
};

/** Army steps the power could still build this impulse (standing headroom + reserves). */
const usefulArmySteps = (G: ImperialElegyState, power: Power): number => {
  const limits = recruitmentLimits(G, power);
  return Math.max(0, limits.armyLimit - limits.currentArmies) + reserveRemaining(G, power);
};

const eventPlayableNow = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  eventPlayability(G, power, cardId).ok;

// ------------------------------------------------------------------ prep

/** p. 1: a bot takes the optional stability increase at stability ≤ 2. */
const prepMove = (G: ImperialElegyState, power: Power): BotMove => {
  const p = G.powers[power];
  if (p.stability <= 2 && p.flags.prepStability !== true) {
    const discardable = p.hand.some((id) => {
      const def = cardById(id);
      return def.type !== "mandatory" && def.type !== "mandatoryResponse" && def.kind !== "home";
    });
    if (discardable) return {move: "discardForStability", args: []};
  }
  return {move: "finishPrep"};
};

// -------------------------------------------------------------- diplomacy

/**
 * p. 2 Diplomacy: GE's home card goes on top, or into the shuffled bottom half
 * when Bismarck is gone or Germany is unified; UK on the bottom; FR/AU/RU shuffled
 * in; OT on top.
 */
export const victoriaHomePlacement = (
  G: ImperialElegyState,
  power: Power,
): "top" | "bottom" | "shuffled" | "bottomHalf" => {
  if (power === "GE") {
    return G.powers.GE.unified === true || G.removed.includes("IE-H-GE-1") ? "bottomHalf" : "top";
  }
  if (power === "UK") return "bottom";
  if (power === "OT") return "top";
  return "shuffled";
};

const diplomacyMove = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove => {
  const openOffer = dealsOf(G).offers.find((offer) => offer.status === "proposed" && offer.to === power);
  if (openOffer !== undefined) return {move: "respondDeal", args: [openOffer.id, false]};
  if (!negotiationDoneFor(G, power)) return {move: "finishNegotiation"};
  if (!G.powers[power].flags.homeChosen) {
    const preferred = victoriaPreferredHomeCard(G, power, ctx);
    const placement = victoriaHomePlacement(G, power);
    return {move: "pileHomeCard", args: [preferred ?? undefined, placement]};
  }
  return {move: "endDiplomacy"};
};

// ------------------------------------------------------------ action phase

/** p. 8-9 "Home Card Revealed" — which home card this power piles. */
export const victoriaPreferredHomeCard = (G: ImperialElegyState, power: Power, ctx?: Ctx): CardId | null => {
  const p = G.powers[power];
  const pool = p?.homeCards.filter((id) => !p.hand.includes(id)) ?? [];
  const has = (id: CardId): CardId | null => (pool.includes(id) ? id : null);
  const die = (): number => rollDie((ctx ?? {}) as Ctx);
  if (power === "GE") {
    if (G.powers.GE.unified === true || G.removed.includes("IE-H-GE-1")) return has(VICTORIA_HOME_CARD.GE[1]);
    return has(VICTORIA_HOME_CARD.GE[0]) ?? has(VICTORIA_HOME_CARD.GE[1]);
  }
  if (power === "UK") return has(VICTORIA_HOME_CARD.UK[0]);
  if (power === "FR") {
    return die() <= VICTORIA_HOME_ROLLS.frAuxArmes ? has(VICTORIA_HOME_CARD.FR[1]) : has(VICTORIA_HOME_CARD.FR[0]);
  }
  if (power === "AU") {
    if (G.turn <= 1) return has(VICTORIA_HOME_CARD.AU[0]);
    // v2 p. 9: later turns roll a die — [1-4] Kaiserreich, [5-6] Habsburg Dynasty.
    return die() <= VICTORIA_HOME_ROLLS.auKaiserreichMax ? has(VICTORIA_HOME_CARD.AU[1]) : has(VICTORIA_HOME_CARD.AU[0]);
  }
  if (power === "RU") {
    // p. 8: 1-3 Russian Wars, unless RU has a truce with OT; otherwise God Save the Tsar.
    return die() <= VICTORIA_HOME_ROLLS.ruRussianMax && !hasTruce(G, "RU", "OT")
      ? has(VICTORIA_HOME_CARD.RU[0])
      : has(VICTORIA_HOME_CARD.RU[1]);
  }
  if (power === "OT") {
    if (G.powers.OT.industry < 3) return has(VICTORIA_HOME_CARD.OT[0]);
    return die() <= VICTORIA_HOME_ROLLS.otJihadMax ? has(VICTORIA_HOME_CARD.OT[1]) : has(VICTORIA_HOME_CARD.OT[0]);
  }
  return null;
};

/**
 * p. 2 "would give the bot less value than playing the card for CP": a boxed event
 * is skipped when its CP could buy at least as many useful army steps.
 */
const boxIsWorthPlaying = (G: ImperialElegyState, power: Power, cardId: CardId): boolean => {
  if (cardById(cardId).cp <= 2) return true;
  return usefulArmySteps(G, power) < cardById(cardId).cp;
};

/** The German minors of 33.1.1, the only German slots a GE bot may act on. */
const GERMAN_MINORS = ["Bavaria", "Saxony", "Hanover"] as const;

/**
 * p. 2 Priority 1: home card event; rebels; box event; industry; GE army; GE pre-
 * unification German diplomacy; UK dreadnoughts; armies at WTT ≥ 3; armies when six
 * steps are buildable.
 */
const victoriaPriorityOne = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const p = G.powers[power];
  const homeCard = p.selectedHomeCard !== null && p.hand.includes(p.selectedHomeCard)
    ? p.selectedHomeCard
    : p.hand.find((id) => cardById(id).kind === "home") ?? null;
  if (homeCard !== null && !impulseAlreadyUsed(G, power)) {
    const def = cardById(homeCard);
    const skip = p.stability >= 6 && def.cp < 3;
    if (!skip && eventPlayableNow(G, power, homeCard)) return {move: "playCard", args: [homeCard, "event"]};
    if (cpPlayProblem(G, power, homeCard) === undefined) return {move: "playCard", args: [homeCard, "cp"]};
  }

  const rebel = findRebelTarget(G, power);
  if (rebel !== null && G.cpRemaining >= 1 && landUnitsIn(G, rebel.from).some((u) => u.owner === power)) {
    return {move: "landBattle", args: [rebel.from, rebel.space]};
  }

  const card = topCard(G, power);
  if (card !== null && !impulseAlreadyUsed(G, power) && ordinaryCard(card)) {
    const def = cardById(card);
    if (def.botBox?.includes(power) === true && def.kind === "action"
      && eventPlayableNow(G, power, card) && boxIsWorthPlaying(G, power, card)) {
      if (card === "IE-A021") {
        const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
        if (industrializeMove(probe, botProbeCtx(power), card) !== "INVALID_MOVE") {
          return {move: "industrialize", args: [card]};
        }
      } else {
        return {move: "playCard", args: [card, "event"]};
      }
    }
  }

  if (p.autoIndustry && p.industryCard === null && !impulseAlreadyUsed(G, power) && !isFinalTurn(G)) {
    const candidates = p.hand.filter((id) => {
      const def = cardById(id);
      return ordinaryCard(id) && (def.cp === 1 || def.cp === 2) && cpPlayProblem(G, power, id) === undefined;
    }).sort((a, b) => cardById(a).cp - cardById(b).cp);
    for (const cardId of candidates) {
      const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
      if (industrializeMove(probe, botProbeCtx(power), cardId) !== "INVALID_MOVE") {
        return {move: "industrialize", args: [cardId]};
      }
    }
  }

  if (power === "GE") {
    if (G.cpRemaining >= 1) {
      const space = botRecruitSpace(G, "GE");
      if (space !== null) return {move: "recruit", args: [space, "army", 1, {}]};
    }
    if (G.powers.GE.unified !== true) {
      const german = germanUnificationMove(G, power, ctx);
      if (german !== null) return german;
    }
  }

  if (power === "UK" && G.cpRemaining >= 3) {
    const unlocked = G.persistent.dreadnoughts === true || Boolean(p.flags.navalLimit);
    if (unlocked && hasCounterFor(G, power, "dreadnought")) {
      const ports = Object.values(SPACES)
        .filter((def) => fleetPlacementProblem(G, power, def.id) === null)
        .filter((def) => navalUnitsIn(G, def.id).length < PORT_NAVAL_LIMIT)
        .map((def) => def.id)
        .sort();
      const port = pickOne(ctx, ports);
      if (port !== null) return {move: "constructFleet", args: [port, "dreadnought"]};
    }
  }

  if (G.wtt >= 3 && G.cpRemaining >= 1) {
    const space = botRecruitSpace(G, power);
    if (space !== null) return {move: "recruit", args: [space, "army", 1, {}]};
  }

  if (G.cpRemaining >= 1 && usefulArmySteps(G, power) >= 6) {
    const space = botRecruitSpace(G, power);
    if (space !== null) return {move: "recruit", args: [space, "army", 1, {}]};
  }
  return null;
};

/**
 * p. 2 Priority 1 VI — GE before unification, first valid option: ally a German
 * minor it holds a diplomacy marker on; place a diplomacy marker on one; remove
 * another player's alliance marker there (strategic rival first).  The sheet's
 * "remove their diplomacy marker" step has no engine move (12.6 removes only one's
 * own), so it is skipped like any impossible action.
 */
const germanUnificationMove = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const spaces = (Object.keys(G.spaces) as SpaceId[]).filter((id) =>
    (GERMAN_MINORS as readonly string[]).includes(String(G.spaces[id]?.control)));
  if (G.cpRemaining >= botAllianceCost(G, power)) {
    const target = minorAllianceTargets(G, power, spaces.filter((id) => G.spaces[id]?.diplomacy === power));
    if (target.length > 0) return {move: "minorAlliance", args: [target[0]]};
  }
  if (G.cpRemaining >= 1 && !G.powers[power].flags.alreadyInfluenced) {
    const target = spaces.find((id) => diplomacyPlacementProblem(G, id, power) === null);
    if (target !== undefined) return {move: "placeDiplomacy", args: [target]};
  }
  const rival = strategicRival(G, power);
  const owned = spaces.filter((id) => {
    const ally = G.spaces[id]?.ally;
    return typeof ally === "string" && isPower(ally) && ally !== power;
  }).sort((a, b) => rivalRank(G, rival, a) - rivalRank(G, rival, b));
  const first = owned[0];
  if (first !== undefined) {
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    if (removeMinorAllianceMove(probe, botProbeCtx(power), first) !== "INVALID_MOVE") {
      return {move: "removeMinorAlliance", args: [first]};
    }
  }
  void ctx;
  return null;
};

/**
 * p. 5 strategic rivalry: GE's is the first other player in turn order controlling
 * a German unification space or allied to a German minor; RU's is always OT.
 * Never reciprocal.
 */
export const strategicRival = (G: ImperialElegyState, power: Power): Power | null => {
  if (power === "RU") return "OT";
  if (power !== "GE") return null;
  for (const other of POWERS) {
    if (other === "GE" || G.powers[other].eliminated) continue;
    const controlsGermanSpace = Object.values(SPACES).some((def) =>
      def.flashpoints?.includes("germany") === true && G.spaces[def.id]?.control === other);
    const alliedToGermanMinor = Object.values(SPACES).some((def) =>
      def.flashpoints?.includes("germany") === true && G.spaces[def.id]?.ally === other);
    if (controlsGermanSpace || alliedToGermanMinor) return other;
  }
  return null;
};

const rivalRank = (G: ImperialElegyState, rival: Power | null, space: SpaceId): number =>
  rival !== null && G.spaces[space]?.ally === rival ? 0 : 1;

// ------------------------------------------------------------ priority two

/** One row's opening: "Spend 1 CP to pacify; otherwise, move an EF to pacify." */
const pacifyFirst = (
  G: ImperialElegyState,
  power: Power,
  shouldPacify?: PacificationPolicy,
): BotMove | null => {
  const cost = pacificationCost(G, power).cost;
  if (G.cpRemaining >= cost) {
    const candidates = botPacifyCandidates(G, power, shouldPacify)
      .sort((a, b) => (G.spaces[b]?.pacification ?? 0) - (G.spaces[a]?.pacification ?? 0)
        || a.localeCompare(b));
    const target = candidates[0];
    if (target !== undefined) {
      const value = G.spaces[target]?.pacification ?? 0;
      // p. 2: automatic success at value ≥ 2, except the Boers and GoE.
      const special = G.persistent?.boers === target || G.persistent?.goe === target;
      return value >= 2 && !special
        ? {move: "pacify", args: [target, true]}
        : {move: "pacify", args: [target]};
    }
  }
  return botEfPacifyMove(G, power);
};

/** p. 3's row redirects: AU and a pre-unification GE go to [3]; UK and FR before turn 5 go to [1]. */
const victoriaEffectivePriorityDie = (G: ImperialElegyState, power: Power, die: number): number => {
  let value = die;
  if (value === 1 && (power === "AU" || (power === "GE" && G.powers.GE.unified !== true))) value = 3;
  // ROLL OF [2]: UK / early FR go to [1]; every other power goes to [3].
  if (value === 2) value = power === "UK" || (power === "FR" && G.turn < 5) ? 1 : 3;
  return value;
};

/** The revealed top card, when v2's [3] row would play it for its event. */
const victoriaEventCardForRowThree = (G: ImperialElegyState, power: Power): CardId | null => {
  const card = topCard(G, power);
  if (card === null || !ordinaryCard(card)) return null;
  const def = cardById(card);
  const valueOk = def.cp <= 2 || def.botBox?.includes(power) === true;
  return valueOk && eventPlayableNow(G, power, card) ? card : null;
};

/**
 * p. 3-4 Priority 2 rows [1]..[5-6], after the printed [1]/[2] redirects.
 */
const victoriaPriorityTwo = (
  G: ImperialElegyState,
  power: Power,
  die: number,
  ctx: Ctx,
  shouldPacify?: PacificationPolicy,
): BotMove | null => {
  const p = G.powers[power];
  die = victoriaEffectivePriorityDie(G, power, die);

  if (die === 1) {
    const first = pacifyFirst(G, power, shouldPacify);
    if (first !== null) return first;
    const region = victoriaRegion(power, rollDie(ctx), "submap", G.turn);
    if (region !== null && !p.flags.alreadyInfluenced && G.cpRemaining >= 1) {
      // BDIT submap row; regions map onto the same space sets as B2.
      const targets = influenceTargetsFor(G, power, region);
      const target = pickOne(ctx, targets);
      if (target !== null) return {move: "placeInfluence", args: [target]};
    }
    return pacifyFirst(G, power, shouldPacify);
  }

  if (die === 3) {
    // "Play the card for its event, unless it is a 3-4 CP event that does not help
    // them specifically, or gives less value than CP."  Deterministic reading: only
    // a ≤2 CP card (or a bot-box card) is spent on its event.
    const card = victoriaEventCardForRowThree(G, power);
    if (card !== null && !impulseAlreadyUsed(G, power)) return {move: "playCard", args: [card, "event"]};
    return null;
  }

  if (die === 4) {
    const first = pacifyFirst(G, power, shouldPacify);
    if (first !== null) return first;
    if (G.cpRemaining >= botAllianceCost(G, power)) {
      const minors = (Object.keys(G.spaces) as SpaceId[]).filter((id) => G.spaces[id]?.diplomacy === power);
      const target = minorAllianceTargets(G, power, minors);
      if (target.length > 0) return {move: "minorAlliance", args: [target[0]]};
    }
    const region = victoriaRegion(power, rollDie(ctx), "main", G.turn);
    if (region !== null && !p.flags.alreadyInfluenced && G.cpRemaining >= 1) {
      const target = diplomacyTarget(G, power, region, ctx);
      if (target !== null) return {move: "placeDiplomacy", args: [target]};
    }
    // UK or FR and the American Civil War: the South space.
    if ((power === "UK" || power === "FR") && G.persistent.acw === true
      && G.cpRemaining >= 1 && !p.flags.alreadyInfluenced
      && diplomacyPlacementProblem(G, "the-south", power) === null) {
      return {move: "placeDiplomacy", args: ["the-south"]};
    }
    if ((power === "UK" || power === "FR") && G.cpRemaining >= 1 && !p.flags.alreadyInfluenced
      && diplomacyPlacementProblem(G, "egypt", power) === null) {
      return {move: "placeDiplomacy", args: ["egypt"]};
    }
    // Remove a diplomacy marker on the main map: only one's own has an engine move.
    if (G.cpRemaining >= 1 && !p.flags.alreadyRemovedInfluence) {
      const own = (Object.keys(G.spaces) as SpaceId[]).filter((id) => removeMarkerProblem(G, power, id) === null);
      const regionSet = region === null ? [] : spacesInRegion(region);
      const target = own.find((id) => regionSet.includes(id)) ?? own[0];
      if (target !== undefined) return {move: "removeInfluence", args: [target]};
    }
    // RU or OT without an alliance between them: the other's ally marker in the
    // Balkans, then in Persia.
    if (power === "RU" || power === "OT") {
      const other = power === "RU" ? "OT" : "RU";
      const noAlliance = G.powers.RU.alliance === "neutral" || G.powers.OT.alliance === "neutral";
      if (noAlliance) {
        const regions: SpaceId[][] = [
          (Object.values(SPACES) as typeof SPACES[SpaceId][]).filter((d) => d.flashpoints?.includes("balkans") === true).map((d) => d.id),
          (Object.values(SPACES) as typeof SPACES[SpaceId][]).filter((d) => d.flashpoints?.includes("greatGame") === true).map((d) => d.id),
        ];
        for (const ids of regions) {
          const target = ids.find((id) => G.spaces[id]?.ally === other);
          if (target !== undefined) return {move: "removeMinorAlliance", args: [target]};
        }
      }
    }
    // A diplomacy marker in Poland (GE/AU/RU), Persia (not GE/AU), or Denmark (not OT).
    if (G.cpRemaining >= 1 && !p.flags.alreadyInfluenced) {
      const face = rollDie(ctx);
      const space: SpaceId = face <= 2 ? "poland" : face <= 4 ? "persia" : "denmark";
      const allowed = space === "poland" ? ["GE", "AU", "RU"].includes(power)
        : space === "persia" ? !["GE", "AU"].includes(power)
          : power !== "OT";
      if (allowed && G.spaces[space] !== undefined && diplomacyPlacementProblem(G, space, power) === null) {
        return {move: "placeDiplomacy", args: [space]};
      }
    }
    // Remove a non-allied player's alliance marker, rival first.
    {
      const rival = strategicRival(G, power);
      const targets = (Object.keys(G.spaces) as SpaceId[]).filter((id) => {
        const ally = G.spaces[id]?.ally;
        return typeof ally === "string" && isPower(ally) && ally !== power;
      }).sort((a, b) => rivalRank(G, rival, a) - rivalRank(G, rival, b));
      const first = targets[0];
      if (first !== undefined) {
        const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
        if (removeMinorAllianceMove(probe, botProbeCtx(power), first) !== "INVALID_MOVE") {
          return {move: "removeMinorAlliance", args: [first]};
        }
      }
    }
    return null;
  }

  if (die === 5 || die === 6) {
    const first = pacifyFirst(G, power, shouldPacify);
    if (first !== null) return first;
    if (G.cpRemaining >= 1) {
      const space = botRecruitSpace(G, power);
      if (space !== null) return {move: "recruit", args: [space, "army", 1, {}]};
    }
    const sub = rollDie(ctx);
    if (sub <= 3) {
      // Refit all reduced naval units, then a new naval unit up to full strength.
      const naval = botNavalBuildMove(G, power, ctx);
      if (naval !== null) return naval;
    } else if (sub <= 5) {
      if (G.cpRemaining >= 1) {
        const space = botFortSpace(G, power);
        if (space !== null) return {move: "buildFort", args: [space]};
      }
    } else if (G.cpRemaining >= 2 && hasCounterFor(G, power, "eliteCorps")) {
      for (const [id] of Object.entries(SPACES)) {
        const armies = landUnitsIn(G, id).filter((u) => u.owner === power && isArmyKind(u.kind));
        if (armies.length === 0) continue;
        if (!canRecruitIn(G, power, id, "eliteCorps").allowed) continue;
        return {move: "recruit", args: [id, "eliteCorps", 2, {}]};
      }
    }
    return null;
  }
  return null;
};

/** Influence targets in a BDIT region (12.5.1's gate), for the Victoria regions. */
const influenceTargetsFor = (G: ImperialElegyState, power: Power, region: string): SpaceId[] => {
  const ids = spacesInRegion(region as never);
  return ids.filter((id) => influencePlacementProblem(G, power, id) === null);
};

/** All map spaces in a BDIT region, from the board's flashpoint/submap labels. */
const spacesInRegion = (region: string): SpaceId[] => {
  const defs = Object.values(SPACES);
  switch (region) {
    case "germany": return defs.filter((s) => s.flashpoints?.includes("germany") || s.home === "GE").map((s) => s.id);
    case "italy": return defs.filter((s) => s.flashpoints?.includes("italy")).map((s) => s.id);
    case "lowCountries": return defs.filter((s) => s.flashpoints?.includes("lowCountries")).map((s) => s.id);
    case "balkans": return defs.filter((s) => s.flashpoints?.includes("balkans")).map((s) => s.id);
    case "africa": return defs.filter((s) => s.submap === "africa").map((s) => s.id);
    case "greatGame": return defs.filter((s) => s.flashpoints?.includes("greatGame")).map((s) => s.id);
    case "japanPacific": return defs.filter((s) => s.flashpoints?.includes("chinaJapan") || s.region === "pacific").map((s) => s.id);
    default: return [];
  }
};

// ------------------------------------------------------------- excess CP

/**
 * p. 5 excess CP: pacify, armies, AU special actions, NAR navies, projection
 * navies, then all remaining CP on one MPIT target after the three ordered checks.
 */
export const victoriaExcessCp = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (G.cpRemaining <= 0) return null;
  const first = pacifyFirst(G, power);
  if (first !== null) return first;
  const army = botRecruitSpace(G, power);
  if (army !== null) return {move: "recruit", args: [army, "army", 1, {}]};
  if (power === "AU" && G.cpRemaining >= 3) {
    const au = auSpecialAction(G, rollDie(ctx));
    if (au !== null) return au;
  }
  if (G.powers[power].flags.navalLimit === NAR_NAVAL_LIMIT) {
    const naval = botNavalBuildMove(G, power, ctx);
    if (naval !== null) return naval;
  }
  if (power === "UK" || power === "FR" || power === "RU") {
    const naval = projectionNavalBuild(G, power);
    if (naval !== null) return naval;
  }
  return rivalryOrAllianceMpit(G, power, ctx) ?? victoriaMpitMove(G, power, ctx);
};

/** p. 5 III: AU's 3 CP special action by die face. */
const auSpecialAction = (G: ImperialElegyState, face: number): BotMove | null => {
  if (face <= 2) {
    const target = (Object.keys(G.spaces) as SpaceId[]).find((id) => {
      const control = G.spaces[id]?.control;
      if (typeof control !== "string" || isPower(control)) return false;
      const keys = Object.values(SPACES).filter((def) => def.minorHome === control && def.type !== "territory").length;
      return keys >= 2 && G.spaces[id]?.ally === "AU";
    });
    if (target !== undefined) return {move: "auAction", args: ["incorporate", target]};
    return null;
  }
  if (face <= 4) {
    const nationality = AU_NATIONALITIES.find((n) => !G.powers.AU.rights.includes(n));
    if (nationality !== undefined) return {move: "auAction", args: ["reforms", nationality]};
    return null;
  }
  const withRights = G.powers.AU.rights.find((n) => !G.powers.AU.citizenship.includes(n));
  if (withRights !== undefined) return {move: "auAction", args: ["expandCitizenship", withRights]};
  return null;
};

/** p. 5 V: a new reduced naval unit, when that port can still take one. */
const projectionNavalBuild = (G: ImperialElegyState, power: Power): BotMove | null => {
  if (G.cpRemaining < 1) return null;
  const ports = Object.values(SPACES)
    .filter((def) => fleetPlacementProblem(G, power, def.id) === null)
    .filter((def) => navalUnitsIn(G, def.id).length < PORT_NAVAL_LIMIT)
    .map((def) => def.id)
    .sort();
  if (ports.length === 0) return null;
  const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  if (constructFleetMove(probe, botProbeCtx(power), ports[0], "squadron", true) === "INVALID_MOVE") return null;
  return {move: "constructFleet", args: [ports[0], "squadron", true]};
};

/**
 * p. 5 VI's checks in order: strategic-rival neutrality, strengthen alliance, sudden
 * alliance.  Each is only taken when its printed condition holds.
 */
const rivalryOrAllianceMpit = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const rival = strategicRival(G, power);
  if (rival !== null && allied(G, power, rival)) {
    // "Half of all remaining CP to add neutral influence to their rival or to
    // themselves, whoever is closer to the neutral box (tie: the other player)."
    const self = G.powers[power].mpit.neutral;
    const theirs = G.powers[rival].mpit.neutral;
    const target = theirs <= self ? rival : power;
    return {move: "placeMpit", args: [target, "neutral"]};
  }
  const alliance = G.powers[power].alliance;
  const side = alliance.startsWith("te") ? "te" : alliance.startsWith("ta") ? "ta" : null;
  if (side !== null) {
    const other = side === "te" ? "ta" : "te";
    const members = POWERS.filter((x) => G.powers[x].alliance.startsWith(side)).length;
    const others = POWERS.filter((x) => G.powers[x].alliance.startsWith(other)).length;
    if (alliance.endsWith("Committed") && others > members) {
      // "The bot spends all remaining CP to add influence of their own alliance to a
      // neutral major power where its influence is not currently the single highest
      // on that track (IT last)."
      const target = POWERS.find((x) => {
        const mpit = G.powers[x]?.mpit;
        if (mpit === undefined) return false;
        const own = mpit[side];
        const rivalTrack = side === "te" ? mpit.ta : mpit.te;
        return !(own > rivalTrack && own > mpit.neutral);
      });
      if (target !== undefined) return {move: "placeMpit", args: [target, side]};
    }
    const ownInfluence = G.powers[power].mpit[side];
    // "Sudden alliance (in an alliance, but 0 influence of that alliance): roll a
    // die [1-3] add all remaining CP of their current alliance to their own track."
    if (side !== null && ownInfluence === 0 && rollDie(ctx) <= 3) {
      return {move: "placeMpit", args: [power, side]};
    }
  }
  return null;
};

/** The printed MPIT columns, first die left to right (Italy is never a column). */
const MPIT_COLUMNS: Power[] = ["GE", "UK", "FR", "AU", "RU", "OT"];

/** p. 5: roll BMPIT, rerolling a prohibited action, then spend on that column. */
export const victoriaMpitMove = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  const neutral = G.powers[power].alliance === "neutral";
  if (neutral) {
    // p. 5-6: a neutral bot splits its BMPIT influence between itself and the
    // other power, with the odd influence going to itself.  The row is stable
    // for the impulse (the same state-keyed dice rule 34 holds per impulse),
    // and the parity of the remaining CP alternates the two recipients.
    const [col, row] = alliedBmpitDice(G, power);
    if (col === row && italyMpitGrantLive(G, power)) {
      return {move: "placeItalyMpit", args: [bmpitTarget(col, row).track]};
    }
    const rolled = MPIT_COLUMNS[col - 1];
    const other = rolled === power ? MPIT_COLUMNS[(MPIT_COLUMNS.indexOf(power) + 1) % MPIT_COLUMNS.length] : rolled;
    const track = row <= 2 ? "ta" as const : row <= 4 ? "neutral" as const : "te" as const;
    const recipient = G.cpRemaining % 2 === 1 ? power : other;
    return {move: "placeMpit", args: [recipient, track]};
  }
  for (let guard = 0; guard < 12; guard += 1) {
    const col = rollDie(ctx);
    const row = rollDie(ctx);
    const target = MPIT_COLUMNS[col - 1];
    const track = row <= 2 ? "ta" as const : row <= 4 ? "neutral" as const : "te" as const;
    // p. 6: "Italy — if doubles are rolled, the bot will influence Italy, if able."
    if (col === row && italyMpitGrantLive(G, power)) {
      return {move: "placeItalyMpit", args: [bmpitTarget(col, row).track]};
    }
    if (prohibitedMpit(G, power, target, track)) continue;
    return {move: "placeMpit", args: [target, track]};
  }
  return null;
};

/** p. 5's "Bots will never" list for the BMPIT. */
export const prohibitedMpit = (
  G: ImperialElegyState,
  power: Power,
  target: Power,
  track: "te" | "ta" | "neutral",
): boolean => {
  const alliance = G.powers[power].alliance;
  const mine = alliance.startsWith("te") ? "te" : alliance.startsWith("ta") ? "ta" : "neutral";
  const rival = strategicRival(G, power);
  const theirs = G.powers[target].alliance;
  const rivalAlliance = rival === null ? "neutral" : G.powers[rival].alliance;
  const rivalSide = rivalAlliance.startsWith("te") ? "te" : rivalAlliance.startsWith("ta") ? "ta" : null;
  // "GE and RU bots will never influence ... themselves to join their strategic
  // rival's alliance" (p. 6).  A neutral bot's track is not yet an alliance, so
  // joining the rival's box there is prohibited as well.
  if (target === power) return rivalSide !== null && track === rivalSide && track !== mine;
  // "Never influence an allied power to leave their alliance, unless a strategic rival."
  if (mine !== "neutral" && allied(G, power, target) && track !== mine && target !== rival) return true;
  // "Never influence a neutral power to join the opposite alliance."
  if (mine !== "neutral" && theirs === "neutral" && track !== mine && track !== "neutral") return true;
  // "Never influence an enemy power to stay in their alliance."
  if (mine !== "neutral") {
    const enemy = mine === "te" ? "ta" : "te";
    if (theirs.startsWith(enemy) && track === enemy) return true;
  }
  // GE/RU never draw their strategic rival into, or keep them in, their own alliance.
  if (target === rival && mine !== "neutral" && track === mine) return true;
  return false;
};

// ---------------------------------------------------------------- the action phase

/**
 * p. 2-4: reveal the top card, priority 1, 2d6 priority 2 (doubles → surprise war or
 * armies + excess CP), then excess CP.
 */
const victoriaActionPhase = (
  G: ImperialElegyState,
  power: Power,
  ctx: Ctx,
  shouldPacify?: PacificationPolicy,
): BotMove => {
  const p = G.powers[power];
  if (G.activePower !== power) return {move: "pass"};

  // The piled home card is public before the rows are read (34.2 / v2 p. 1).
  if (p.flags.homeCardRevealedTurn !== G.turn
    && p.selectedHomeCard !== null && p.hand.includes(p.selectedHomeCard)) {
    return {move: "revealHomeCard"};
  }

  const mandatory = mandatoryInHand(G, power);
  if (mandatory !== null && !impulseAlreadyUsed(G, power)) {
    if (cardById(mandatory).type === "mandatoryResponse") {
      // p. 15 Impulsive Ruler: the Victoria die, not the printed response window.
      return {move: "botImpulsiveRuler"};
    }
    return {move: "playCard", args: [mandatory, "event"]};
  }

  const preplay = homeCardPreplayMove(G, power, ctx, "victoria");
  if (preplay !== null) return preplay;
  const grant = homeGrantMove(G, power, ctx, "victoria");
  if (grant !== null) return grant;

  const p1 = victoriaPriorityOne(G, power, ctx);
  if (p1 !== null) return p1;

  // The impulse's card play: the revealed top card for CP (v2's "reveal the top
  // card").  Before banking CP, roll priority 2 once: if the first die lands on
  // the [3] row (not a doubles roll), play the top card for its event instead.
  // Checking the row only after a CP play left it permanently unreachable
  // because `playCard` allows one card per impulse.
  if (!impulseAlreadyUsed(G, power)) {
    const d1 = rollDie(ctx);
    const d2 = rollDie(ctx);
    if (d1 !== d2 && victoriaEffectivePriorityDie(G, power, d1) === 3) {
      const eventCard = victoriaEventCardForRowThree(G, power);
      if (eventCard !== null) return {move: "playCard", args: [eventCard, "event"]};
    }
    const top = p.hand[0];
    const card = top !== undefined && isCpSpendable(top) && cpPlayProblem(G, power, top) === undefined
      ? top
      : p.hand.find((id) => isCpSpendable(id) && cpPlayProblem(G, power, id) === undefined);
    if (card !== undefined) return {move: "playCard", args: [card, "cp"]};
  }

  if (G.cpRemaining > 0) {
    const d1 = rollDie(ctx);
    const d2 = rollDie(ctx);
    if (d1 === d2) {
      // p. 3: [1+1] or [6+6] → surprise war if able; then build armies, then excess CP VI.
      if (d1 === 1 || d1 === 6) {
        const surprise = surpriseWar(G, power, ctx);
        if (surprise !== null) return surprise;
      }
      const army = botRecruitSpace(G, power);
      if (army !== null) return {move: "recruit", args: [army, "army", 1, {}]};
      const mpit = rivalryOrAllianceMpit(G, power, ctx) ?? victoriaMpitMove(G, power, ctx);
      if (mpit !== null) return mpit;
    } else {
      const p2 = victoriaPriorityTwo(G, power, d1, ctx, shouldPacify);
      if (p2 !== null) return p2;
    }
    const excess = victoriaExcessCp(G, power, ctx);
    if (excess !== null) return excess;
  }
  return {move: "pass"};
};

// ---------------------------------------------------------------- war

/**
 * p. 11-12 army-step comparison: a side's own armies, its minor-power allies,
 * its callable major-power allies (aligned allies count ×½) and those allies'
 * minor-power armies (aligned allies count ×½).  `botArmySteps` already folds
 * each power's commanded minor allies into its own count, so each allied major
 * power is weighted once.
 */
export const victoriaSideArmySteps = (G: ImperialElegyState, side: PowerOrMinor): number => {
  if (!isPower(side)) return declarationTargetArmySteps(G, side);
  let total = botArmySteps(G, side);
  for (const ally of POWERS) {
    if (ally === side || G.powers[ally]?.eliminated === true) continue;
    if (!allied(G, side, ally)) continue;
    const weight = G.powers[ally].alliance.endsWith("Aligned") ? 0.5 : 1;
    total += weight * botArmySteps(G, ally);
  }
  return total;
};

/**
 * p. 11: a bot never declares on a side with more army steps; a war on an unaligned
 * minor only needs the attacker at its peacetime manpower and half its reserves.
 */
export const victoriaMayDeclare = (G: ImperialElegyState, power: Power, defender: PowerOrMinor): boolean => {
  if (isPower(defender)) return victoriaSideArmySteps(G, defender) <= victoriaSideArmySteps(G, power);
  const limits = recruitmentLimits(G, power);
  return limits.currentArmies >= limits.armyLimit
    && G.powers[power].reserves.length >= Math.ceil(limits.reserveLimit / 2);
};

/** p. 11: the aim count, with the printed single-space and alliance-superiority exceptions. */
const maxObjectives = (G: ImperialElegyState, power: Power, defender: PowerOrMinor, ctx: Ctx): number => {
  // "0 or 1 industry: always a single space (except GE)."
  if (G.powers[power].industry <= 1 && power !== "GE") return 1;
  const alliance = G.powers[power].alliance;
  const side = alliance.startsWith("te") ? "te" : alliance.startsWith("ta") ? "ta" : null;
  if (side !== null && power !== "GE") {
    const allied = POWERS.filter((x) => G.powers[x].alliance.startsWith(side)).reduce((sum, x) => sum + botArmySteps(G, x), 0);
    if (allied - declarationTargetArmySteps(G, defender) >= 10 && G.powers[power].industry >= 2) return 2;
  }
  if (power === "GE") return 2;
  return rollDie(ctx) <= 3 ? 1 : 2;
};

/** The home-card declaration under v2's strength and aim rules. */
const victoriaDeclarationMove = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (G.phase !== "action") return null;
  const entitlement = warDeclarationEntitlement(G, power);
  if (entitlement === null || G.war !== null) return null;
  // The printed GE condition: armies at the peacetime manpower limit and 1 reserve.
  if (power === "GE" && !victoriaGeMayDeclare(G)) return null;
  const candidates = declarationTargetCandidates(G, power, entitlement)
    .filter((candidate) => victoriaMayDeclare(G, power, candidate.defender));
  if (candidates.length === 0) return null;
  // GE's unification orders unaligned minors first, then minors allied elsewhere,
  // then player spaces (rival first); the other powers follow their printed aim.
  const rival = strategicRival(G, power);
  const printed = victoriaPrintedAim(power, rollDie(ctx));
  const aim = printed ?? candidates[0].aim;
  const pool = candidates.filter((c) => c.aim === aim);
  const ranked = power === "GE"
    ? pool.slice().sort((a, b) =>
      rankGeTarget(G, rival, a) - rankGeTarget(G, rival, b)
      || a.objective.localeCompare(b.objective))
    : pool;
  const preferred = ranked[0];
  if (preferred === undefined) return null;
  const distances = objectiveDistances(G, power);
  const group = ranked
    .filter((c) => warTargetKey(c.target) === warTargetKey(preferred.target))
    .sort((a, b) => (distances.get(a.objective) ?? Infinity) - (distances.get(b.objective) ?? Infinity)
      || a.objective.localeCompare(b.objective));
  const count = maxObjectives(G, power, preferred.defender, ctx);
  const policy = warDeclarationPolicy(entitlement.card);
  const aimRules = {
    ruRussoTurkishWars: policy?.russianBalkanLiberation === true,
    conquestKeyLimit: policy?.conquestKeyLimit,
  };
  const objectives: SpaceId[] = [group[0].objective];
  for (const candidate of group.slice(1)) {
    if (objectives.length >= count) break;
    const trial = [...objectives, candidate.objective];
    if (validateWarAim(G, power, preferred.defender, preferred.aim, trial, aimRules).ok) objectives.push(candidate.objective);
  }
  return {move: "declareWar", args: [preferred.target, preferred.aim, objectives, entitlement.cp]};
};

/** GE's printed declaration condition: standing armies at the manpower limit, one reserve. */
const victoriaGeMayDeclare = (G: ImperialElegyState): boolean => {
  const limits = recruitmentLimits(G, "GE");
  return limits.currentArmies >= limits.armyLimit && G.powers.GE.reserves.length >= 1;
};

/** p. 11 GE rank: 0 unaligned minor, 1 minor allied elsewhere (rival first), 2 player space. */
const rankGeTarget = (G: ImperialElegyState, rival: Power | null, candidate: {target: unknown; defender: PowerOrMinor}): number => {
  if (isPower(candidate.target)) return candidate.defender === rival ? 2 : 3;
  return candidate.defender === null || !isPower(candidate.defender) ? 0 : 1;
};

/**
 * p. 14 surprise war: doubles, the whole impulse card still unspent, home card
 * already played, a land border with an attackable power, WTT < 3 (conquest: WTT < 2
 * and stability ≥ 3 after the loss).
 */
const surpriseWar = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove | null => {
  if (G.war !== null || G.wtt >= 3) return null;
  if (power === "UK" || (power === "GE" && G.powers.GE.unified !== true)) return null;
  const card = G.impulseCard ?? topCard(G, power);
  if (card === null || reservedCard(G, power, card)) return null;
  const cp = cardById(card).cp;
  if (cp < 2 || G.cpRemaining !== cp || (G.impulseCardCp !== null && G.impulseCardCp !== cp)) return null;
  if (G.powers[power].flags.homeCardRevealedTurn !== G.turn) return null;
  const border = bordersOfPower(G, power);
  const aims: ("liberation" | "unification" | "conquest")[] = ["liberation", "unification", "conquest"];
  for (const aim of aims) {
    if (aim === "unification" && power !== "GE" && power !== "AU") continue;
    if (aim === "conquest" && (G.wtt >= 2 || G.powers[power].stability - 1 <= 2)) continue;
    const targets = border.filter((defender) =>
      victoriaMayDeclare(G, power, isMinorWarTargetArg(defender) ? defender.minor : defender));
    const target = pickOne(ctx, targets);
    if (target === null) continue;
    // A surprise war is funded by the whole impulse card, so there is no home-card
    // entitlement: the defenders and objectives are asked without one.  `declareWar`
    // enforces the card's CP through `impulseCardCp`, which the guards above checked.
    const entitlement = warDeclarationEntitlement(G, power);
    const defenders = declarationDefenders(G, power, entitlement)
      .filter((entry) => warTargetKey(entry.target) === warTargetKey(target));
    const entry = defenders[0];
    if (entry === undefined) continue;
    const objectives = declarationObjectives(G, power, entitlement, entry, aim)
      .filter((objective) => SPACES[objective]?.flashpoints?.some((f) => f !== "germany") === true);
    const closest = objectiveDistances(G, power);
    const pool = (objectives.length > 0 ? objectives : declarationObjectives(G, power, entitlement, entry, aim))
      .slice()
      .sort((a, b) => (closest.get(a) ?? Infinity) - (closest.get(b) ?? Infinity) || a.localeCompare(b));
    if (pool.length === 0) continue;
    return {move: "declareWar", args: [target, aim, [pool[0]], cp]};
  }
  return null;
};

/** Powers and minors sharing a land border with spaces this power holds. */
const bordersOfPower = (G: ImperialElegyState, power: Power): WarTarget[] => {
  const out = new Set<WarTarget>();
  for (const [id, state] of Object.entries(G.spaces)) {
    if (state.control !== power && state.occupiedBy !== power) continue;
    for (const next of neighboursOf(id)) {
      if (isNavalBox(next)) continue;
      const control = G.spaces[next]?.control;
      if (typeof control !== "string" || control === power) continue;
      if (isPower(control)) {
        if (!allied(G, power, control)) out.add(control);
      } else if (!["United States", "Confederate States"].includes(control)) {
        out.add({minor: control});
      }
    }
  }
  return [...out];
};

// ---------------------------------------------------------------- wartime / GW

/**
 * v2 defers maneuver, victory and demobilization to HPD, with the strength guard and
 * the always-enforced blockade (the engine's 17.1 check).  The Rule 34 wartime logic
 * is the HPD default.
 */
const victoriaWartime = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove => {
  const war = G.war;
  if (!war) return {move: "passWarMove"};
  // The aim step belongs to the attacker alone (13.2).
  if (war.status === "warAim") {
    return power === war.attacker ? {move: "chooseWarAim", args: [war.warAim]} : {move: "passWarMove"};
  }
  if (war.status === "alliance") {
    // The budget card comes from the v2 draw procedure (p. 12-13); the rest of the
    // alliance step (ally calls, the defender's setup, the maneuver start) is the
    // engine's own printed sequence, which `wartimePriorityOne` already walks.
    const defending = power === war.defender || war.defenderAllies.includes(power);
    const played = (war.defenderBudgetCards ?? []).some((entry) => entry.power === power);
    if (defending && !played) {
      const budget = victoriaWarBudgetCard(G, power, warTargetKey(war.defender as never));
      if (budget !== null) return {move: "playWarBudgetCard", args: [budget]};
    }
    return wartimePriorityOne(G, power) ?? {move: "passWarMove"};
  }
  if (war.status === "victory") return {move: "resolveWar"};
  if (war.status === "maneuver" && warCapitalFallen(G, war)) return {move: "resolveWar"};
  if (!holdsWarImpulse(G, power)) return {move: "passWarMove"};
  if (G.powers[power].flags.warCpSpentThisImpulse === true) return {move: "passWarMove"};

  // The selected response/combat card from the budget procedure (p. 12-13).
  const selected = victoriaWarEventCard(G, power);
  if (selected !== null && responseCardPlayable(G, power, selected)) {
    return {move: "playResponseCard", args: [selected]};
  }

  const p1 = wartimePriorityOne(G, power);
  const p1Attack = p1 !== null && p1.move !== "passWarMove"
    && (p1.move !== "landBattle" || battleWithinStrength(G, power, p1));
  if (p1Attack) return p1!;
  // The shared war-goals row: v2 keeps its stricter "never attack a side with more
  // army steps" rule (p. 11), so a battle it would refuse falls through to the rest.
  const p2 = wartimePriorityTwo(G, power);
  const p2Attack = p2 !== null && p2.move !== "redeploy"
    && (p2.move !== "landBattle" || battleWithinStrength(G, power, p2));
  if (p2Attack) return p2!;
  // v2 defers naval maneuver to HPD; the Rule 34 naval row is that default, and it
  // already carries its own fleet-strength guard.  A war-goal march is only
  // positioning, so the fleet's attack comes before it.
  const naval = wartimeNavalOrders(G, power, ctx);
  if (naval !== null) return naval;
  if (p2 !== null) return p2;
  if (p1 !== null) return p1;
  const required = wartimeRequiredAction(G, ctx, power);
  if (required !== null) return required;
  if (canPassWarImpulse(G, power, war)) return {move: "passWarMove"};
  return {move: "passWarMove"};
};

/** True when the battle's defender side does not outnumber the bot in army steps. */
const battleWithinStrength = (G: ImperialElegyState, power: Power, move: BotMove): boolean => {
  const to = typeof move.args?.[1] === "string" ? move.args[1] as SpaceId : null;
  if (to === null) return true;
  const defender = battleDefenderSide(G, to);
  if (defender === null) return true;
  // A battle compares the two sides' army steps (p. 11); the unaligned-minor
  // manpower/reserve threshold is for declarations on unaligned minors.
  if (!isPower(defender)) {
    const controller = minorController(G, defender);
    if (controller !== null) return victoriaSideArmySteps(G, controller) <= victoriaSideArmySteps(G, power);
    return declarationTargetArmySteps(G, defender) <= victoriaSideArmySteps(G, power);
  }
  return victoriaSideArmySteps(G, defender) <= victoriaSideArmySteps(G, power);
};

/**
 * p. 13 war budget: the first card in the pile order that may fund the budget
 * (skipping home, mandatory and bot-box cards), or null.
 *
 * The sheet also draws a replacement for a set-aside card and reshuffles the pile.
 * The scan never removes a card, so nothing needs restoring; the pile is already
 * private to its owner, which is what the reshuffle exists to hide.
 */
export const victoriaWarBudgetCard = (G: ImperialElegyState, power: Power, _key?: string): CardId | null => {
  const hand = G.powers[power]?.hand ?? [];
  const legal = warBudgetCardIds(G, power);
  for (const card of [...hand]) {
    if (legal.includes(card) && !reservedCard(G, power, card)) {
      // A response/combat card the bot would select for the war is not the budget.
      if (cardById(card).type === "response" || cardById(card).type === "combat") continue;
      return card;
    }
  }
  // Only a response/combat card left: the sheet's step II plays it as the budget
  // when no other valid card exists.
  return legal.find((card) => !reservedCard(G, power, card)) ?? null;
};

/** p. 12-13 step II: a response/combat card the bot may select for the war. */
export const victoriaWarEventCard = (G: ImperialElegyState, power: Power): CardId | null => {
  const hand = G.powers[power]?.hand ?? [];
  const war = G.war;
  if (!war) return null;
  const enemies = POWERS.filter((x) => x !== power && G.powers[x].eliminated !== true
    && !allied(G, power, x));
  // "The bot is fighting at least one other player" and another valid budget card exists.
  if (enemies.length === 0) return null;
  const budget = victoriaWarBudgetCard(G, power);
  for (const card of hand) {
    const def = cardById(card);
    if (def.type !== "response" && def.type !== "combat") continue;
    if (warBudgetCardIds(G, power).filter((id) => id !== card).length === 0 && budget === null) continue;
    return card;
  }
  return null;
};

const responseCardPlayable = (G: ImperialElegyState, power: Power, cardId: CardId): boolean =>
  responseCardEligibility(G, power, cardId).ok;

/** The Victoria GW maneuver: HPD with the strength guard, as in a limited war. */
const victoriaGw = (G: ImperialElegyState, power: Power, ctx: Ctx): BotMove => {
  if (G.gw?.neutralImpulses) {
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
  const p2 = gwPriorityTwo(G, power, roll2d6(ctx), ctx);
  if (p2 !== null) return p2;
  if (gwFinishImpulseProblem(G, power) !== null) return gwRequiredAction(G, ctx, power) ?? {move: "gwPass"};
  return {move: "gwPass"};
};

// -------------------------------------------------------------- the decision

/**
 * One move for a Victoria seat, shaped like `botDecision`'s value.
 */
export const victoriaDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  shouldPacify?: PacificationPolicy,
): BotMove => {
  const random = ctxWithBotRandom(G, ctx, power);
  const pending = victoriaPendingMove(G, power, random);
  if (pending !== null) return pending;

  const balanceOfPower = ukBalanceOfPowerMove(G, power);
  if (balanceOfPower !== null) return balanceOfPower;

  const phase = G.phase;
  if (phase === "prep") return prepMove(G, power);
  if (phase === "diplomacy") return diplomacyMove(G, power, random);
  if (phase === "action") {
    const special = specialHomeDeclarationMove(G, power, random, "victoria");
    if (special !== null) return special;
    const declaration = victoriaDeclarationMove(G, power, random);
    if (declaration !== null) return declaration;
    return actionPhaseExitForPhase(G, victoriaActionPhase(G, power, random, shouldPacify));
  }
  if (phase === "wartime") return actionPhaseExitForPhase(G, victoriaWartime(G, power, random));
  if (phase === "end") return {move: "endPhaseTurn"};
  if (phase === "gwPlanning") return {move: "endGwPlanningMove"};
  if (phase === "gwManeuver") return victoriaGw(G, power, random);
  if (phase === "gwWinter") return {move: "gwResolveWinter"};
  return {move: "pass"};
};

// -------------------------------------------------------------- pending answers

/**
 * p. 8-10, 15: the pending answers the sheet prints; every other kind keeps the
 * Rule 34 answer (34.3's die for decisions no aid lists).
 */
export const victoriaPendingMove = (G: ImperialElegyState, power: Power, ctx?: Ctx): BotMove | null => {
  const pending = G.pending;
  if (!pending || pending.power !== power) return null;
  if (pending.options.length === 0) return null;

  const homePending = homeCardPendingMove(G, power, ctx, "victoria");
  if (homePending !== null) return homePending;

  if (pending.context?.special === "modernization") {
    const stage = String(pending.context.stage ?? "");
    if (stage === "offer") {
      // p. 10: roll a die, -2 if allied to OT and +2 if an enemy; [1-3] offer.
      // Bots offer the topmost eligible card in pile order unless it is their
      // home card, a 3-4 CP card, or a bot-box always-play event.
      const noOffer = pending.options.find((o) => o.id === "pass") ?? pending.options[0];
      if (power === "RU") return {move: "resolvePending", args: [noOffer.id]};
      const drm = allied(G, power, "OT") ? -2 : atWar(G, power, "OT") ? 2 : 0;
      const roll = rollDie((ctx ?? {}) as Ctx) + drm;
      if (roll <= 3) {
        const card = G.powers[power].hand.find((id) => {
          const def = cardById(id);
          return def.kind !== "home" && def.cp <= 2 && def.botBox?.includes(power) !== true;
        });
        const offerable = card === undefined
          ? undefined
          : pending.options.find((o) => o.id === `offer:${card}`);
        if (offerable !== undefined) return {move: "resolvePending", args: [offerable.id]};
      }
      return {move: "resolvePending", args: [noOffer.id]};
    }
    if (stage === "accept") {
      // p. 10: the highest CP, a tie going to an ally.
      const accepts = pending.options
        .filter((o) => o.id.startsWith("accept:"))
        .sort((a, b) =>
          cardById(String(b.data?.card)).cp - cardById(String(a.data?.card)).cp
          || Number(allied(G, "OT", String(b.data?.power) as Power)) - Number(allied(G, "OT", String(a.data?.power) as Power)));
      const choice = accepts[0] ?? pending.options[0];
      return {move: "resolvePending", args: [choice.id]};
    }
  }

  if (pending.kind === "auUnstable") {
    // p. 15: discard over a penalty; the AU trait never lowers stability, and the
    // discard row is the first printed option.
    const discard = pending.options.find((o) => o.id === "discard") ?? pending.options[0];
    return {move: "resolvePending", args: [discard.id]};
  }

  if (pending.kind === "militarism") {
    // p. 1: always an army step over maintaining a fort.
    const army = pending.options.find((o) => o.id.startsWith("army") || o.id === "army");
    return {move: "resolvePending", args: [(army ?? pending.options[0]).id]};
  }

  return botPendingMove(G, power, ctx);
};
