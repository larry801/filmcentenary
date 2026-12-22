/**
 * Imperial Elegy — pure turn / decade / card-economy helpers, wired into the live
 * game: `decadeForTurn`/`beginTurnDecade` (10.1/10.2, for
 * `game.ts#prepBegin` and `moves.ts#resolveEnd`), `cpChainResolution` (12.14),
 * `industryTarget`/`industryRollNeeded`/`autoIndustrySuccess` (12.13/20.6),
 * `reserveAllowance`/`reserveRemaining` (7.3 plus national characteristics),
 * and the printed `endPhaseOrder`.  Nothing here mutates `G` or card data.
 */

import {CardId, ImperialElegyState, Power, POWERS} from "../types";
import {Decade} from "../constant/cards";
import {PowerDef, POWER_DEFS} from "../constant/powers";
import {cardById, cardsForDecade} from "./deck";
import {cpPlayability} from "./playability";
import {industrializationModifier} from "./rules";

// ---------------------------------------------------------------------------
// 10.1 / 10.2 — The decade and the cards that enter with it
// ---------------------------------------------------------------------------

/**
 * Campaign turn -> decade label, one per turn, matching the playbook's scenario
 * headers (`IE_playbook.pdf` pp. 3-4): turn 1 = 1850s … turn 7 = 1910s.
 *
 * A card's printed entry band is narrower: nothing is printed for the 1860s or
 * 1910s (`CARDS.md` §5 item 6), so turns 2 and 7 add zero cards; turn 1's 1850s
 * band is dealt during setup.
 */
const CAMPAIGN_TURN_DECADES: readonly Decade[] = [
  "1850s", // turn 1
  "1860s", // turn 2 — label only; no cards printed in this band
  "1870s", // turn 3
  "1880s", // turn 4
  "1890s", // turn 5
  "1900s", // turn 6
  "1910s", // turn 7 — label only; no cards printed in this band
];

/**
 * Decade shown for a campaign turn (1-7); out-of-range turns clamp rather than
 * throw, so UI/log code can call it after turn 7.  Rule 10.1: cards marked with
 * the turn/decade they come into play.
 */
export const decadeForTurn = (turn: number): Decade => {
  if (!Number.isFinite(turn)) return CAMPAIGN_TURN_DECADES[0];
  const index = Math.min(Math.max(Math.floor(turn), 1), CAMPAIGN_TURN_DECADES.length) - 1;
  return CAMPAIGN_TURN_DECADES[index];
};

export interface TurnDecadeEntry {
  /** Normalized campaign turn (>= 1). */
  turn: number;
  /** The decade `G.decade` should show for this turn. */
  decade: Decade;
  /**
   * Printed `decade` cards not yet anywhere in play (deck, discard, removed, a
   * hand, home slot, CP Chain or industry slot); empty for entered and for the
   * label-only 1860s/1910s bands.
   */
  entering: CardId[];
}

/** Every card currently accounted for in `G`, without touching it. */
const cardsInPlay = (G: ImperialElegyState): Set<CardId> => {
  const inPlay = new Set<CardId>();
  for (const id of G.deck) inPlay.add(id);
  for (const id of G.discard) inPlay.add(id);
  for (const id of G.removed) inPlay.add(id);
  for (const power of POWERS) {
    const p = G.powers[power];
    for (const id of p.hand) inPlay.add(id);
    for (const id of p.homeCards) inPlay.add(id);
    for (const id of p.cpChain) inPlay.add(id);
    if (p.industryCard !== null) inPlay.add(p.industryCard);
  }
  return inPlay;
};

/**
 * The prep-phase view of 10.1/10.2: this turn's decade and the printed cards to
 * add before the discard is shuffled in.  `game.ts#prepBegin` assigns
 * `G.decade = decade` and passes `entering` to `prepareDeck`.
 */
export const beginTurnDecade = (G: ImperialElegyState, turn: number): TurnDecadeEntry => {
  const normalizedTurn = Number.isFinite(turn) ? Math.max(Math.floor(turn), 1) : 1;
  const decade = decadeForTurn(normalizedTurn);
  const inPlay = cardsInPlay(G);
  const entering = [...new Set(cardsForDecade(decade))].filter((id) => !inPlay.has(id));
  return {turn: normalizedTurn, decade, entering};
};

// ---------------------------------------------------------------------------
// 12.14 — CP Chain
// ---------------------------------------------------------------------------

/** Rule 12.14: "A maximum of 2 cards can be played into a player's CP Chain." */
export const CP_CHAIN_MAX_CARDS = 2;
/** Rule 12.14: the chained CP funds "a single action which cannot exceed 4 CP". */
export const CP_CHAIN_SINGLE_ACTION_CAP = 4;

export interface CpChainResolution {
  power: Power;
  /** Cards currently sitting faceup under the player's CP Chain chit. */
  cards: CardId[];
  cardCount: number;
  /** True when state already violates the two-card limit (should never happen). */
  overLimit: boolean;
  /** Printed CP saved on the chained cards (what the chain "grants"). */
  cpGranted: number;
  /** CP that can actually be spent: one action, capped at 4 CP (12.14). */
  cpSpendable: number;
  /** CP lost to the single-action cap if the whole chain is used. */
  cpWasted: number;
  maxCards: number;
  singleActionCap: number;
  /** Mandatory events in the chain still trigger; the active player controls them. */
  mandatoryEvents: CardId[];
  /** 12.14: "CP chained cards cannot be used to industrialize." */
  canIndustrialize: false;
  /** 12.14: every chained card is discarded at the end of the action phase. */
  discardAtEndOfActionPhase: CardId[];
  /** 12.14: chained cards are never returned to hand ... */
  returnsToHand: CardId[];
  /** ... and no chained CP survives into the next turn. */
  cpNextTurn: 0;
}

export const cpChainSpent = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].flags.cpChainSpent === true ||
  (G.flags.cpChainSpent === true && (G.flags.cpChainPower ?? G.activePower) === power);

/**
 * Rule 12.14 — CP Chain: at most 2 cards; the spent CP funds a single action
 * capped at 4 CP; chained cards cannot industrialize; mandatory events still
 * trigger under the active player's control; everything is discarded at the end
 * of the action phase.  The chain therefore grants CP within the current action
 * phase only: nothing returns to hand and no CP survives to the next turn.
 */
export const cpChainResolution = (G: ImperialElegyState, power: Power): CpChainResolution => {
  const cards = [...G.powers[power].cpChain];
  const cpGranted = cards.reduce((sum, id) => sum + cardById(id).cp, 0);
  const cpSpendable = Math.min(cpGranted, CP_CHAIN_SINGLE_ACTION_CAP);
  const mandatoryEvents = cards.filter((id) => {
    const type = cardById(id).type;
    return type === "mandatory" || type === "mandatoryResponse";
  });
  return {
    power,
    cards,
    cardCount: cards.length,
    overLimit: cards.length > CP_CHAIN_MAX_CARDS,
    cpGranted,
    cpSpendable,
    cpWasted: cpGranted - cpSpendable,
    maxCards: CP_CHAIN_MAX_CARDS,
    singleActionCap: CP_CHAIN_SINGLE_ACTION_CAP,
    mandatoryEvents,
    canIndustrialize: false,
    discardAtEndOfActionPhase: [...cards],
    returnsToHand: [],
    cpNextTurn: 0,
  };
};

/**
 * Rule 12.14 reminder: the seat's last hand card can fund a usable CP chain,
 * so playing it through `useCpChain` avoids leaving the chain with an empty
 * hand (where its CP can no longer be spent and it is discarded at phase end).
 * Returns that card id when the reminder applies, otherwise null.
 */
export const cpChainLastCard = (G: ImperialElegyState, power: Power): CardId | null => {
  if (G.phase !== "action") return null;
  const p = G.powers[power];
  if (!p || p.hand.length !== 1 || p.cpChain.length === 0) return null;
  if (cpChainSpent(G, power)) return null;
  if (cpChainResolution(G, power).cpSpendable <= 0) return null;
  const cardId = p.hand[0];
  const card = cardById(cardId);
  if (!card) return null;
  // 9.1.1: a home card is an ordinary CP card, so it can fund the chain too.
  if (card.type === "mandatory" || card.type === "mandatoryResponse") return null;
  return cpPlayability(G, power, cardId).ok ? cardId : null;
};

// ---------------------------------------------------------------------------
// 12.13 / 20.6 — Industrialization
// ---------------------------------------------------------------------------

/** 12.13: "the total is ≥ 5 (≥6 for RU and OT)" — the die + card CP + DRMs. */
export type IndustryTarget = 5 | 6;

/**
 * Rule 12.13: the die plus the industrialization card's CP must total ≥ 5 (≥6
 * for RU and OT, whose Agrarian/Europeanization characteristics raise it).
 * `_G` is accepted to match the other helpers and allow future event changes.
 */
export const industryTarget = (_G: ImperialElegyState, power: Power): IndustryTarget =>
  power === "RU" || power === "OT" ? 6 : 5;

/**
 * Die face needed to industrialize with a `cp` card after `industryDrm` (e.g.
 * World's Fair gives other players +2).  Unclamped: ≤ 1 succeeds on any die,
 * > 6 needs the auto-industrialization chit.
 */
export const industryRollNeeded = (G: ImperialElegyState, power: Power, cp: number): number => {
  return industryTarget(G, power) - cp - industrializationModifier(G, power);
};

/**
 * Rule 12.13: a failed industrialization flips the chit to auto, succeeding
 * automatically next end phase with a card of any CP.  True only when the auto
 * chit is present and a card was played into the slot this turn.
 */
export const autoIndustrySuccess = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].autoIndustry === true && G.powers[power].industryCard !== null;

// ---------------------------------------------------------------------------
// 7.3 / national characteristics — Reserve armies holding box
// ---------------------------------------------------------------------------

export type ReserveFormula = PowerDef["reserveFormula"];

/** Extra capacity granted by a persistent flag (card 110, Extreme Militarism). */
const reserveBonusFor = (G: ImperialElegyState, power: Power): number => {
  const bonus = Number(G.powers[power].flags.reserveLimitBonus ?? 0);
  return Number.isFinite(bonus) ? bonus : 0;
};

/**
 * Maximum reserve armies in the holding box.
 *
 * Rule 7.3: reserves equal to the lower of industry or manpower.  UK —
 * Professional Army (33.2): never builds reserves.  RU — Russian Steamroller
 * (33.5): lower of manpower/industry, +1.  Extreme Militarism (card 110):
 * limit +1 until the end of the game.  The UK stays at 0 even with the flag.
 */
export const reserveAllowance = (G: ImperialElegyState, power: Power): number => {
  const formula: ReserveFormula = POWER_DEFS[power].reserveFormula;
  if (formula === "none") return 0;
  const p = G.powers[power];
  const lower = Math.min(p.manpower, p.industry);
  const base = formula === "manpowerPlusOne" ? lower + 1 : lower;
  return Math.max(0, base + reserveBonusFor(G, power));
};

/**
 * Rule 5.1.2 / 7.3: reserve armies the power may still add; never negative even
 * when a manpower/industry drop leaves the box over its limit.
 */
export const reserveRemaining = (G: ImperialElegyState, power: Power): number =>
  Math.max(0, reserveAllowance(G, power) - G.powers[power].reserves.length);

// ---------------------------------------------------------------------------
// 20.0 — End phase step order
// ---------------------------------------------------------------------------

export type EndPhaseRule =
  | "20.1"
  | "20.2"
  | "20.3"
  | "20.4"
  | "20.5"
  | "20.6"
  | "20.7"
  | "20.8"
  | "20.9"
  | "20.10"
  | "20.11"
  | "20.12";

export type EndPhaseStepKey =
  | "militarism"
  | "degradeForts"
  | "nonPlayerBuild"
  | "navalUnitsToPort"
  | "setManpower"
  | "industrialization"
  | "progressTruces"
  | "progressWarsOfIndependence"
  | "allianceResolution"
  | "decreaseWorldTension"
  | "drawNationalGoals"
  | "advanceTurn";

export interface EndPhaseStep {
  /** 1-based position in the printed sequence. */
  order: number;
  /** Rulebook reference (20.0 lists them as (1) 20.1 … (12) 20.12). */
  rule: EndPhaseRule;
  key: EndPhaseStepKey;
  title: string;
  titleZh: string;
  /** Steps that only happen on certain turns (20.11: turns 1, 3, and 5). */
  turns?: readonly number[];
}

const END_PHASE_STEPS: readonly EndPhaseStep[] = Object.freeze([
  Object.freeze({order: 1, rule: "20.1", key: "militarism", title: "Militarism", titleZh: "军事主义"} as const),
  Object.freeze({order: 2, rule: "20.2", key: "degradeForts", title: "Degrade forts", titleZh: "堡垒降级"} as const),
  Object.freeze({order: 3, rule: "20.3", key: "nonPlayerBuild", title: "Non-Player Power Build Step", titleZh: "非玩家势力建造步骤"} as const),
  Object.freeze({order: 4, rule: "20.4", key: "navalUnitsToPort", title: "Naval Units Go to Port", titleZh: "海军单位回港"} as const),
  Object.freeze({order: 5, rule: "20.5", key: "setManpower", title: "Set manpower", titleZh: "设定人力"} as const),
  Object.freeze({order: 6, rule: "20.6", key: "industrialization", title: "Industrialization", titleZh: "工业化"} as const),
  Object.freeze({order: 7, rule: "20.7", key: "progressTruces", title: "Progress truces", titleZh: "推进停战"} as const),
  Object.freeze({order: 8, rule: "20.8", key: "progressWarsOfIndependence", title: "Progress Wars of Independence", titleZh: "推进独立战争"} as const),
  Object.freeze({order: 9, rule: "20.9", key: "allianceResolution", title: "Conduct an Alliance Resolution Step", titleZh: "进行联盟结算"} as const),
  Object.freeze({order: 10, rule: "20.10", key: "decreaseWorldTension", title: "Decrease World Tension", titleZh: "降低世界紧张"} as const),
  Object.freeze({order: 11, rule: "20.11", key: "drawNationalGoals", title: "Draw NGs", titleZh: "抽取国家目标牌", turns: Object.freeze([1, 3, 5]) as readonly number[]} as const),
  Object.freeze({order: 12, rule: "20.12", key: "advanceTurn", title: "Advance Turn", titleZh: "推进回合"} as const),
]);

/**
 * Rule 20.0 — the twelve end-phase steps (20.1 … 20.12) in printed order,
 * frozen: `resolveEnd` should walk this list rather than rely on its own order.
 */
export const endPhaseOrder = (): readonly EndPhaseStep[] => END_PHASE_STEPS;
