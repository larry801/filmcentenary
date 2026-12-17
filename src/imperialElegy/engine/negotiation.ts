/**
 * 11.0 / 11.1 — the diplomacy negotiation table.  11.0 shows are non-binding; 11.1
 * binds: at phase end players give a number of cards (never specific ones, never home
 * cards), announced in turn order, confirmed, drawn randomly in full view.  `shown`,
 * `offers` (counts only) and `history` stay apart; pure, so moves, board and tests agree.
 */

import type {Ctx} from "boardgame.io";
import {CardId, DealOffer, DealPromise, DealSettlement, DiplomacyDeals, ImperialElegyState, Power, POWERS} from "../types";
import {botPowersOf} from "../configuration";
import {cardById} from "./deck";
import {log, randomIndex} from "./rules";

/** 11.1 prints no ceiling; a deal is limited by the hand that must pay it. */
export const MAX_PROMISES = 3;
/** A promise is table talk, not a rules object; keep it to one readable line. */
export const MAX_PROMISE_LENGTH = 120;

/** The documented empty table, for saves and fixtures that predate it. */
const EMPTY: DiplomacyDeals = {offers: [], history: [], shown: [], nextId: 1};

/** The negotiation table, created on first use (legacy saves read as empty). */
export const negotiationOf = (G: ImperialElegyState): DiplomacyDeals => {
  if (G.negotiation === undefined || G.negotiation === null) G.negotiation = {...EMPTY, offers: [], history: [], shown: []};
  const deals = G.negotiation;
  deals.offers ??= [];
  deals.history ??= [];
  deals.shown ??= [];
  if (!Number.isFinite(deals.nextId) || deals.nextId < 1) deals.nextId = 1;
  return deals;
};

/** Read-only view of the table (never writes, so `playerView` may call it). */
export const dealsOf = (G: ImperialElegyState): DiplomacyDeals => G.negotiation ?? EMPTY;

/** The cards a power may deal: 11.1 draws from the hand and never from home cards. */
export const dealableCards = (G: ImperialElegyState, power: Power): CardId[] =>
  (G.powers[power]?.hand ?? []).filter((id) => cardById(id).kind !== "home");

// --- 9.1 — the negotiation segment ends before the home-card step. ---
/** Whether a power finished negotiating (9.1); a new phase clears the flag for every seat (`game.ts#diplomacyBegin`), and an absent flag reads as done so old phases close. */
export const negotiationDoneFor = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power]?.flags?.negotiationDone !== false;

/** The surviving powers still at the negotiation table, in printed order. */
export const negotiatingPowers = (G: ImperialElegyState): Power[] =>
  POWERS.filter((power) =>
    G.powers[power]?.eliminated !== true && !negotiationDoneFor(G, power));

/** 9.1: the segment ends only once every surviving power is done; `chooseHomeCard` refuses until then. */
export const negotiationConcluded = (G: ImperialElegyState): boolean =>
  negotiatingPowers(G).length === 0;

/**
 * 9.1 in a solo match: when the only living human is seated with bots, there is
 * nobody to negotiate with — a bot refuses every offer and closes its own segment
 * at once (`engine/bot.ts`), so the printed segment has no counterpart.  Leaving
 * the segment owed would ask the player to press "Finish negotiating" to talk to
 * nobody, so it closes as the phase opens.  Shows and offers stay legal after
 * `finishNegotiation`, so the table is unchanged for the rest of the phase.
 *
 * Returns the seat closed (the caller logs it), or `null` when the table has no
 * lone human: all-bot tables keep their own bots' segments, and a table with two
 * or more humans may still make real deals.
 */
export const closeLoneHumanNegotiation = (G: ImperialElegyState): Power | null => {
  const bots = botPowersOf(G);
  const living = POWERS.filter((power) => G.powers[power]?.eliminated !== true);
  const humans = living.filter((power) => !bots.includes(power));
  if (humans.length !== 1 || living.length < 2) return null;
  const human = humans[0];
  if (negotiationDoneFor(G, human)) return null;
  G.powers[human].flags.negotiationDone = true;
  return human;
};

// ---------------------------------------------------------------------------
// Validation — shared by the moves and the panel, so a row is never offered for
// a deal the engine would refuse.
// ---------------------------------------------------------------------------
export type DealProblem =
  | "not-diplomacy"
  | "same-power"
  | "no-target"
  | "eliminated"
  | "nothing-moved"
  | "too-many-cards";

/** 11.0/11.1 — why `from` may not deal with `to`; `handSizes` lets a client check public counts while the server validates real hands. */
export const dealProblem = (
  G: ImperialElegyState,
  from: Power,
  to: Power,
  give: number,
  take: number,
  handSizes?: Partial<Record<Power, number>>,
): DealProblem | null => {
  if (G.phase !== "diplomacy") return "not-diplomacy";
  if (!(POWERS as readonly string[]).includes(to)) return "no-target";
  if (from === to) return "same-power";
  if (G.powers[to]?.eliminated === true) return "eliminated";
  if (!Number.isInteger(give) || !Number.isInteger(take) || give < 0 || take < 0) return "nothing-moved";
  if (give + take < 1) return "nothing-moved";
  // Each side can only promise cards it holds; 11.1 draws from the hand.
  const fromCards = handSizes?.[from] ?? dealableCards(G, from).length;
  const toCards = handSizes?.[to] ?? dealableCards(G, to).length;
  if (give > fromCards) return "too-many-cards";
  if (take > toCards) return "too-many-cards";
  return null;
};

/** Normalise a client-supplied promise list: bounded in count and length. */
export const readPromises = (value: unknown, from: Power): DealPromise[] =>
  Array.isArray(value)
    ? value.slice(0, MAX_PROMISES).map((entry) => ({
      from,
      text: String((entry as {text?: unknown})?.text ?? "").slice(0, MAX_PROMISE_LENGTH).trim(),
    })).filter((promise) => promise.text.length > 0)
    : [];

/** The offer the given power must answer or withdraw, if any. */
export const offerFor = (deals: DiplomacyDeals, power: Power): DealOffer | undefined =>
  deals.offers.find((offer) =>
    offer.status === "proposed" && (offer.from === power || offer.to === power));

/** Deals still waiting on a signature (any side). */
export const openOffers = (deals: DiplomacyDeals): DealOffer[] =>
  deals.offers.filter((offer) => offer.status === "proposed" || offer.status === "accepted");

// --- Settlement — 11.1 "it is done at the end of the diplomacy phase" ---

/** Draw `count` random cards from `giver` to `taker` via `ctx.random` (11.1); home cards never drawn, a short hand moves what it has. */
const drawRandomCards = (G: ImperialElegyState, ctx: Ctx, giver: Power, taker: Power, count: number): CardId[] => {
  const drawn: CardId[] = [];
  for (let i = 0; i < count; i++) {
    const pool = dealableCards(G, giver);
    if (pool.length === 0) break;
    const card = pool[randomIndex(ctx, pool.length)];
    G.powers[giver].hand = G.powers[giver].hand.filter((id) => id !== card);
    G.powers[taker].hand.push(card);
    drawn.push(card);
    log(G, giver, "dealCardDrawn", {card, from: giver, to: taker});
  }
  return drawn;
};

/** Close the table: settle accepted deals in printed seat order (11.1), then drop the proposals; idempotent via `settledTurn`. */
export const settleDeals = (G: ImperialElegyState, ctx: Ctx): DealSettlement[] => {
  const deals = G.negotiation;
  if (deals === undefined || deals === null) return [];
  if (deals.settledTurn === G.turn) return [];
  deals.settledTurn = G.turn;

  const accepted = (deals.offers ?? [])
    .filter((offer) => offer.status === "accepted")
    .sort((a, b) => POWERS.indexOf(a.from) - POWERS.indexOf(b.from) || a.seq - b.seq);

  const settled: DealSettlement[] = [];
  for (const offer of accepted) {
    const given = drawRandomCards(G, ctx, offer.from, offer.to, offer.give);
    const taken = drawRandomCards(G, ctx, offer.to, offer.from, offer.take);
    const shortfall = given.length < offer.give || taken.length < offer.take;
    const record: DealSettlement = {
      id: offer.id,
      turn: G.turn,
      from: offer.from,
      to: offer.to,
      given,
      taken,
      shortfall,
    };
    (deals.history ??= []).push(record);
    settled.push(record);
    log(G, offer.from, "dealSettled", {
      id: offer.id,
      to: offer.to,
      given: given.length,
      taken: taken.length,
      promisedGiven: offer.give,
      promisedTaken: offer.take,
    });
    if (shortfall) log(G, offer.from, "dealShortfall", {id: offer.id, to: offer.to});
    // The settled offer leaves the table here; `expireOffers` then reports the
    // proposals that were never confirmed.
    deals.offers = (deals.offers ?? []).filter((entry) => entry.id !== offer.id);
  }
  return settled;
};

/** Drop unconfirmed proposals and take shown cards down (11.0's show lasts one phase); runs at close and next open, returns lapsed count. */
export const expireOffers = (G: ImperialElegyState): number => {
  const deals = G.negotiation;
  if (deals === undefined || deals === null) return 0;
  deals.shown = [];
  const lapsed = (deals.offers ?? []).filter((offer) =>
    offer.status === "proposed" || offer.status === "countered").length;
  if (lapsed > 0) log(G, undefined, "dealsExpired", {count: lapsed});
  deals.offers = [];
  return lapsed;
};

// --- Display helpers ---

/** The seat order 11.1 announces in. */
export const inTurnOrder = (offers: readonly DealOffer[]): DealOffer[] =>
  [...offers].sort((a, b) => POWERS.indexOf(a.from) - POWERS.indexOf(b.from) || a.seq - b.seq);

/** One deal as a sentence: "France gives 2 random cards to Russia." */
export const dealTermsText = (
  offer: Pick<DealOffer, "from" | "to" | "give" | "take">,
  locale: "en" | "zh_CN",
  powerName: (power: Power) => string,
): string => {
  const from = powerName(offer.from);
  const to = powerName(offer.to);
  if (locale === "zh_CN") {
    const parts: string[] = [];
    if (offer.give > 0) parts.push(`${from}向${to}随机转交 ${offer.give} 张牌`);
    if (offer.take > 0) parts.push(`${to}向${from}随机转交 ${offer.take} 张牌`);
    return parts.join("；") + "。";
  }
  const parts: string[] = [];
  if (offer.give > 0) parts.push(`${from} gives ${offer.give} random card${offer.give === 1 ? "" : "s"} to ${to}`);
  if (offer.take > 0) parts.push(`${to} gives ${offer.take} random card${offer.take === 1 ? "" : "s"} to ${from}`);
  return parts.join("; ") + ".";
};

/** What a shown card means for `viewer`: public shows for the table, private ones for the parties only (11.0). */
export const shownCardsFor = (G: ImperialElegyState, viewer: Power | null): CardId[] => {
  if (viewer === null) return dealsOf(G).shown.filter((entry) => entry.to === null).map((entry) => entry.card);
  return dealsOf(G).shown
    .filter((entry) => entry.to === null || entry.to === viewer || entry.from === viewer)
    .map((entry) => entry.card);
};

export default negotiationOf;
