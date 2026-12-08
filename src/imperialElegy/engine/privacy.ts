/**
 * Imperial Elegy — pure privacy redaction for player views.
 *
 * `redactForView` builds a fresh, JSON-serializable copy of the authoritative
 * state in which every private zone and every secret decision detail is
 * hidden from everybody except the seat that owns it.  The input state is
 * never mutated.
 *
 * The module deliberately has no React dependency: it is the reusable piece
 * behind the boardgame.io `playerView` hook, and can also be used by bots,
 * tests and server-side observers.
 */

import {
  CardId,
  ImperialElegyState,
  LogEntry,
  PendingDecision,
  Power,
  POWERS,
  PowerState,
} from "../types";
import {cardById, isCardId} from "./deck";
import {FaceupCombatMap, faceupCombatCards} from "./greatWarFlow";
import {StableProjectionCache} from "../../reuseStable";

/** Placeholder written where a hidden card id used to be. */
export const HIDDEN_CARD = "hidden" as const;

/** Public counters added to every redacted view. */
export interface RedactedView extends ImperialElegyState {
  handCounts: Record<Power, number>;
  goalCounts: Record<Power, number>;
  deckCount: number;
  discardCount: number;
  removedCount: number;
  /**
   * Public size of the Great War discard pile.  Its card order is hidden for
   * every viewer, exactly like the top-level `discard` pile.
   */
  gwDiscardCount: number;
  /** Faceup Great War combat cards are public by rule. */
  faceupCombat: FaceupCombatMap;
  /**
   * Public sizes of the delayed-card bands (10.1: cards hold a printed
   * decade).  The bands are future draw material, so — like `deck` — their
   * contents stay hidden from every seat, including the owner of a card that
   * will enter play later.
   */
  delayedCardCounts: Record<string, number>;
}

/**
 * The only part of boardgame.io's `Ctx` this module can use.  `viewerSeat`
 * is authoritative; `ctx` is accepted so a `playerView` call site can pass
 * its context through unchanged.
 */
export interface RedactContext {
  playerID?: string | null;
}

/**
 * Per-power flags that are **public** by rule and are therefore copied into
 * every opponent/spectator view.  Everything else in `PowerState.flags` stays
 * private: that bag also holds hand/decision bookkeeping (`savedCards`,
 * `ngChoices`, `pendingCard`, `cpChain*`), which must never leak.
 *
 * Rule basis for each entry:
 *  - `powerProjection` — the power-projection limit is a printed track on the
 *    player display (12.4/12.6; the playbook prints the starting limits), and
 *    naval construction raises it publicly.
 *  - `professionalArmy` — 33.2 UK national characteristic printed on the UK
 *    player display (the British army limit is public).
 *  - `rapidMobilization`, `rapidFreeDeployUsed` — A063 Rapid Mobilization: the
 *    card is played faceup, so the first-impulse priority and its one free
 *    deploy are public; the flag only marks that the public grant was used.
 *  - `warLandDrm` — A023/A024 are played faceup; the stamp names the belligerent
 *    whose side the printed war-long +1 belongs to.
 *  - `reserveLimitBonus` — card 110 Extreme Militarism is a permanent, visible
 *    display bonus ("increased by 1 until the end of the game").
 *  - `navalLimit` — 12.4: the Dreadnought/Naval Arms Race events are public and
 *    decide which powers may build dreadnoughts (and their fleet limit).
 *  - `navalLimitRaised`, `navalSquadronLimit`, `navalDreadnoughtLimit` — the
 *    same public 12.4/A092 limits split by squadron/dreadnought when a raised
 *    limit applies only to one kind.
 *  - `navalDiscount` — Naval Arms Race's public construction discount.
 *  - `navalDiscountThrough` — the turn through which that public discount runs.
 *  - `plusCards` — 10.2/10.3 plus-card markers sit on the player display and
 *    change how many action cards a power draws; both are public.
 *  - `industryDrm` — 20.6 industrialisation DRMs come from public events such
 *    as World's Fair; the roll itself is public.
 *  - `warDeclaration` — a home-card war declaration entitlement (Bismarck,
 *    Aux Armes, Russo-Turkish Wars, Jihad) is public once the card resolves.
 *  - `balanceOfPower` — the UK home card's public declaration response.
 *  - `noBuildArmiesThisImpulse` — Liberal Reforms' public restriction.
 *  - `freeColonialCp` — a public event grant of free colonial CP (Our Place in
 *    the Sun; UK-3's older saves).
 *  - `freeOperationCp` — UK-3 Sun Never Sets' 2 CP for expeditionary force,
 *    pacification and/or naval movement.
 *  - `freeIndianCp` — UK-3 Sun Never Sets' 2 CP for Indian army steps or an EF
 *    in India or Bengal.
 *  - `stabilityDecreased`, `stabilityDecreasedTurn` — a stability loss sits on
 *    the public track, and A89/A109 may be held by any player.
 *  - `negotiationDone` — 9.1: whether a seat has finished the diplomacy
 *    negotiation segment is announced at the table, and every client must see
 *    it or it would read the others as done and offer the home card early.
 */
export const PUBLIC_POWER_FLAGS: readonly string[] = [
  "passedGw", // 27.7's consecutive-pass history is public turn progress.
  "powerProjection",
  "professionalArmy",
  "rapidMobilization",
  "rapidFreeDeployUsed",
  // A023/A024 New Rifles / New Artillery: the card is played faceup and the
  // war-long +1 is public, so every client can name the side that owns it.
  "warLandDrm",
  "reserveLimitBonus",
  "navalLimit",
  "navalLimitRaised",
  "navalSquadronLimit",
  "navalDreadnoughtLimit",
  "navalDiscount",
  "navalDiscountThrough",
  "plusCards",
  "industryDrm",
  "warDeclaration",
  "balanceOfPower",
  "noBuildArmiesThisImpulse",
  "freeColonialCp",
  "freeOperationCp",
  "freeIndianCp",
  // A89/A109 print "Play if Russian stability has been decreased"; the
  // stability track is public, and the holder may be any player, so the
  // response gate must see the same trigger the server does.
  "stabilityDecreased",
  "stabilityDecreasedTurn",
  "negotiationDone",
] as const;

const PUBLIC_POWER_FLAG_SET = new Set<string>(PUBLIC_POWER_FLAGS);

/** Copy only the public flags of `flags` (a fresh object, safe to hand to a client). */
export const publicPowerFlags = (
  flags: Record<string, number | boolean | string>,
): Record<string, number | boolean | string> => {
  const publicFlags: Record<string, number | boolean | string> = {};
  for (const key of PUBLIC_POWER_FLAGS) {
    if (Object.prototype.hasOwnProperty.call(flags, key)) publicFlags[key] = flags[key];
  }
  return publicFlags;
};

/** True when `flag` is one of the public per-power flags. */
export const isPublicPowerFlag = (flag: string): boolean => PUBLIC_POWER_FLAG_SET.has(flag);

/** Log argument keys whose values identify a card and must be private. */
const SENSITIVE_CARD_ARGS = ["card", "incitingCard"] as const;

/**
 * Log entries whose `card` names a card the printed rules play in the open, so
 * every seat may read it:
 *  - `cardPlayed`, in both modes: 12.0/12.1 announce the played card, and a
 *    card spent for CP is played openly too, so its identity is public;
 *  - `responsePlayed` (9.1.3) and `combatCardPlayed` (9.1.2, 27.2) — played
 *    openly before the dice;
 *  - `gwCardPlayed` (27.1/27.2): the GW card sits hidden in `powers[].gwCard`
 *    until it is played, and the play is the reveal — faceup at the table, so
 *    the identity is public from that line on;
 *  - `industrializeCard` (12.13: "The card is played faceup, placed next to the
 *    player display") and `cpChained` (12.14: "placed faceup");
 *  - `gwCombatCardFaceup`/`gwCombatCardFlipped` (26.1: GW combat cards are public
 *    information even while facedown);
 *  - the notes a resolving card emits about itself (`noLegalTarget`,
 *    `unhandledSpecial`, `gwTurnZero`): they describe that same faceup card,
 *    so masking them would contradict the public play line.
 */
const PUBLIC_CARD_ARG_KEYS: ReadonlySet<string> = new Set([
  "responsePlayed",
  "combatCardPlayed",
  "gwCardPlayed",
  "industrializeCard",
  // 12.13.1: an accepted card is placed faceup in the Ottoman
  // industrialization slot with a chit on it, exactly like `industrializeCard`.
  "modernizationAccepted",
  "cpChained",
  "gwCombatCardFaceup",
  "gwCombatCardFlipped",
  "noLegalTarget",
  "unhandledSpecial",
  "gwTurnZero",
  // 11.0/11.1: a card shown to the table is faceup by definition, and a card
  // drawn for a settled deal is announced "in full view of all players".
  "cardShownPublic",
  "dealCardDrawn",
]);

/**
 * A card play: the card is announced at the table, so its identity is public.
 * This covers events (12.0/12.1: turned faceup and read out) and CP plays,
 * which are played openly as well — the log must never say "played a hidden
 * card for CP".  Only the card *identity* is revealed here; the hidden zones
 * (hand ordering, deck, discard ordering) stay redacted.
 */
const isPublicCardPlay = (entry: LogEntry): boolean => entry.key === "cardPlayed";

/**
 * Is this log argument a card identity the printed rules put in the open?
 *  - `incitingCard` names the card that is resolving right now.  A card can only
 *    resolve after being played (event, CP, response, combat or GW card), so it
 *    is public regardless of which container the play was logged in.
 *  - the open-play keys above, and any `cardPlayed` line.
 * Everything else keeps the mask unless the same turn's log already announced
 * the card through a `cardPlayed` line (see `redactLog`).
 */
const isPublicCardArg = (entry: LogEntry, key: string): boolean => {
  if (key === "incitingCard") return true;
  return isPublicCardPlay(entry) || PUBLIC_CARD_ARG_KEYS.has(entry.key);
};

/** Top-level flags that describe the card behind an open decision. */
const SENSITIVE_PENDING_FLAGS = ["pendingCard", "pendingMandatory", "pendingResponse"] as const;

/**
 * Great War card-order arrays that are private ordering, not public state.
 * Only `discard` qualifies today; `combatCardsInFront` is deliberately absent
 * because cards in front of a player (faceup or facedown) are public by rule
 * 26.1.  New hidden GW piles belong in this list so they are redacted too.
 */
const GW_PRIVATE_CARD_ORDERINGS = ["discard"] as const;

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

const powerOfSeat = (seat: string | null): Power | null => {
  if (seat === null) return null;
  const index = Number(seat);
  // Only canonical seat ids ("0"…"5") carry private access; "" must not
  // accidentally coerce to seat 0.
  if (!Number.isInteger(index) || String(index) !== seat) return null;
  return index >= 0 && index < POWERS.length ? POWERS[index] : null;
};

const isOwner = (seat: string | null, power: Power): boolean => seatOf(power) === seat;

/** Hide every secret detail of a suspended/active decision. */
const hideDecision = (decision: PendingDecision): PendingDecision => ({
  ...decision,
  options: [],
  context: {},
  promptArgs: {},
});

/**
 * Card → owner attribution gathered from the action log.  A card that was
 * played (and therefore logged with its owner) is still attributable after it
 * leaves the hand and is removed from the game.
 */
const cardOwnersFromLog = (G: ImperialElegyState): Map<CardId, Power> => {
  const owners = new Map<CardId, Power>();
  // A legacy save (or a partial fixture) may predate the log container.
  for (const entry of G.log ?? []) {
    if (entry.power === undefined) continue;
    for (const key of SENSITIVE_CARD_ARGS) {
      const card = entry.args?.[key];
      if (typeof card === "string" && card !== HIDDEN_CARD) owners.set(card, entry.power);
    }
  }
  return owners;
};

const ownerFromCardDefinition = (card: CardId): Power | null => {
  if (!isCardId(card)) return null;
  return cardById(card).power ?? null;
};

/**
 * Resolve the power a log entry is private to.  `entry.power` is preferred;
 * for entries without a power (card removals and WTT changes log no actor) we
 * fall back to the card's recorded player, its printed home power, and
 * finally the power whose action produced the entry.
 */
const logEntryOwner = (
  G: ImperialElegyState,
  entry: LogEntry,
  owners: Map<CardId, Power>,
): Power | null => {
  if (entry.power !== undefined) return entry.power;

  for (const key of SENSITIVE_CARD_ARGS) {
    const card = entry.args?.[key];
    if (typeof card !== "string" || card === HIDDEN_CARD) continue;
    const fromLog = owners.get(card);
    if (fromLog !== undefined) return fromLog;
    const fromDefinition = ownerFromCardDefinition(card);
    if (fromDefinition !== null) return fromDefinition;
  }

  // Action-scoped entries (card removal, WTT max) are caused by the active
  // power's action and are that power's information.
  return G.activePower;
};

const redactLog = (G: ImperialElegyState, entries: LogEntry[], seat: string | null): LogEntry[] => {
  const owners = cardOwnersFromLog(G);
  // Cards announced by a `cardPlayed` line (event or CP) so far in the log's
  // current turn.  A played card leaves the hand and cannot be saved, chained,
  // industrialised, discarded at random or given again before a reshuffle, so
  // within a turn the set only names cards the table has already seen.  The set
  // resets per turn, and again at every reshuffle, so an earlier public play
  // never unmasks a private entry about the same physical card after it went
  // back into the deck and into another seat's hand.
  let logTurn = entries[0]?.turn;
  let publiclyPlayed = new Set<CardId>();
  return entries.map((entry) => {
    if (entry.turn !== logTurn) {
      logTurn = entry.turn;
      publiclyPlayed = new Set<CardId>();
    }
    if (entry.key === "deckReshuffled" || entry.key === "deckPrepared") {
      publiclyPlayed = new Set<CardId>();
    }
    if (isPublicCardPlay(entry)) {
      const played = entry.args?.card;
      if (typeof played === "string" && played !== HIDDEN_CARD) publiclyPlayed.add(played as CardId);
    }
    const hasSensitiveArg = SENSITIVE_CARD_ARGS.some((key) => typeof entry.args?.[key] === "string");
    if (!hasSensitiveArg) return entry;

    const owner = logEntryOwner(G, entry, owners);
    if (owner !== null && isOwner(seat, owner)) return entry;

    // An open play is public information: only the still-hidden arguments of
    // the entry are masked.  Masking every card play made the public log read
    // "played a hidden card" for cards that were announced at the table.
    const args: Record<string, unknown> = {...entry.args};
    let masked = false;
    for (const key of SENSITIVE_CARD_ARGS) {
      if (typeof args[key] !== "string") continue;
      if (isPublicCardArg(entry, key)) continue;
      const card = args[key] as CardId;
      if (publiclyPlayed.has(card)) continue;
      args[key] = HIDDEN_CARD;
      masked = true;
    }
    return masked ? {...entry, args} : entry;
  });
};

/**
 * Build the view of `G` that `viewerSeat` (a boardgame.io player id, or
 * `null` for a spectator) is allowed to see.
 *
 * Guarantees:
 *  - the returned state is a new object graph and the input is untouched;
 *  - hand, goal deck, goals and the Great War card are visible only to their
 *    owner;
 *  - per-power flags are split by rule: only the documented `PUBLIC_POWER_FLAGS`
 *    (printed display tracks and resolved public events) are copied to other
 *    viewers; hand, goal, decision and card-identity flags stay hidden;
 *  - deck/discard/removed ordering is replaced by public counts;
 *  - the Great War discard pile is emptied for every viewer, including its
 *    owner, and replaced by the public `gwDiscardCount`; cards in front of a
 *    player (`gw.combatCardsInFront`) stay visible because they are public;
 *  - pending decisions and suspended pending decisions expose their options,
 *    context and prompt arguments only to their owner;
 *  - while a decision is open, the inciting card fields at the top level and
 *    in `flags` are hidden from non-owners;
 *  - log arguments naming a card (`card`, `incitingCard`) are masked for
 *    non-owners even when the log entry has no `power` attribution — unless the
 *    printed rules play that card in the open: any `cardPlayed` line (an event
 *    or a card spent for CP), a response, a combat card, a faceup
 *    industrialization/CP-chain card, a faceup GW combat card, and the notes
 *    those plays emit about themselves.  A card saved for the next turn,
 *    discarded at random or refused for play was never revealed and stays
 *    masked.  Entries that do not name a card are left untouched.
 */
export const redactForView = (
  G: ImperialElegyState,
  viewerSeat: string | null,
  ctx?: RedactContext,
): RedactedView => {
  // The explicit seat is authoritative. `ctx` only supplies a fallback if a
  // caller omits the seat at runtime (playerView always passes it).
  const requestedSeat = viewerSeat as string | null | undefined;
  const seat = requestedSeat === undefined ? ctx?.playerID ?? null : requestedSeat;
  const viewerPower = powerOfSeat(seat);

  const view = JSON.parse(JSON.stringify(G)) as RedactedView;

  // Public counts replace the hidden orderings.  `?? 0` keeps a save that
  // predates one of the piles loadable: `playerView` must never throw.
  view.deckCount = G.deck?.length ?? 0;
  view.discardCount = G.discard?.length ?? 0;
  view.removedCount = G.removed?.length ?? 0;
  view.faceupCombat = faceupCombatCards(G, false);
  view.deck = [];
  view.discard = [];
  view.removed = [];

  // 10.1: a delayed band holds cards that enter on its printed decade, so it
  // is future draw material like `deck` — the sizes are public, the ids are
  // not, for every seat and for the spectator alike.
  view.delayedCardCounts = {};
  for (const [decade, cards] of Object.entries(G.delayedCards ?? {})) {
    view.delayedCardCounts[decade] = cards?.length ?? 0;
  }
  view.delayedCards = {};

  // The Great War discard pile follows the same precedent as the top-level
  // discard: its size is public, its order and card ids are not.  Owners do
  // not get an exception either, so a view can never be used to reconstruct
  // which GW combat card was played after the dice.
  view.gwDiscardCount = G.gw?.discard?.length ?? 0;
  if (view.gw) {
    for (const key of GW_PRIVATE_CARD_ORDERINGS) view.gw[key] = [];
  }

  const sourcePowers = G.powers as Record<Power, PowerState | undefined> | undefined;
  const viewPowers = view.powers as Record<Power, PowerState | undefined> | undefined;
  view.handCounts = {} as Record<Power, number>;
  view.goalCounts = {} as Record<Power, number>;
  for (const power of POWERS) {
    // A legacy save or partial fixture may lack a seat (or one of its bags);
    // the public counts fall back to 0 instead of throwing in this hook.
    view.handCounts[power] = sourcePowers?.[power]?.hand?.length ?? 0;
    view.goalCounts[power] = sourcePowers?.[power]?.goals?.length ?? 0;

    if (viewerPower !== power) {
      const hidden = viewPowers?.[power];
      if (hidden === undefined || hidden === null) continue;
      hidden.hand = [];
      hidden.goalDeck = [];
      hidden.goals = [];
      // 25.5 banked goal lines name National Goals that were private while
      // held.  The final result carries the full breakdown once; until then
      // only the owning seat may read them.
      hidden.outbreakGoalScores = [];
      hidden.gwCard = null;
      // Split the flag bag: harmless, rule-public flags stay visible; hand,
      // decision and card bookkeeping stays hidden.
      hidden.flags = publicPowerFlags(sourcePowers?.[power]?.flags ?? {});
    }
  }

  // Active and suspended decisions are redacted per deciding power.  A save
  // that predates `pendingStack` (or one of the decision containers) is read
  // with `??` fallbacks so the view is always buildable.
  const openPending = (G.pending ?? null) as PendingDecision | null;
  if (openPending !== null && viewerPower !== openPending.power) {
    view.pending = hideDecision(view.pending!);
  }
  const pendingStack = (G.pendingStack ?? []).filter(
    (decision): decision is PendingDecision => decision !== undefined && decision !== null,
  );
  view.pendingStack = pendingStack.map((decision) =>
    viewerPower === decision.power ? decision : hideDecision(decision),
  );

  // The inciting card of an open decision is part of the deciding power's
  // private information.  A suspended decision also keeps the card hidden.
  const decisionOpen = openPending !== null || pendingStack.length > 0;
  const ownsOpenDecision = openPending !== null && viewerPower === openPending.power;
  if (decisionOpen && !ownsOpenDecision) {
    view.resolvingCard = null;
    view.impulseCard = null;
    const flags = view.flags as Record<string, boolean | number | string> | undefined;
    if (flags !== undefined && flags !== null) {
      for (const key of SENSITIVE_PENDING_FLAGS) delete flags[key];
    }
  }

  view.log = redactLog(G, view.log ?? [], seat);

  // Rules 11.0/11.1: the negotiation table is private to the two sides while an
  // offer is open.  The settled deals are public (11.1 announces the draws "in
  // full view of all players"), and a card shown to one power stays private to
  // the two of them.
  const deals = view.negotiation;
  if (deals !== undefined && deals !== null) {
    deals.offers = (deals.offers ?? []).filter((offer) =>
      viewerPower !== null && (offer.from === viewerPower || offer.to === viewerPower));
    deals.shown = (deals.shown ?? []).filter((entry) =>
      entry.to === null || (viewerPower !== null && (entry.from === viewerPower || entry.to === viewerPower)));
  }
  // Reference stabilization: reuse references from the previous projection for
  // this seat when nothing changed. `JSON.stringify(view)` output is unchanged;
  // no hidden information is added or removed; the authoritative state is never
  // mutated. Helps memoized React children bail out across repeated syncs.
  return stableViewCache.stabilize(seat === null ? "__spectator__" : `seat:${seat}`, view);
};

// Per-seat reference-stabilization cache for `redactForView`.
const stableViewCache = new StableProjectionCache();

export default redactForView;
