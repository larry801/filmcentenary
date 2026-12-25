/**
 * Imperial Elegy — pure privacy redaction for player views: `redactForView` builds
 * a fresh JSON-serializable copy with every private zone and secret decision detail
 * hidden from all but its owner, never mutating the input. No React dependency, so
 * it serves the boardgame.io `playerView` hook, bots, tests and observers.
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

/**
 * How many of the newest log entries travel in a view. The log is the largest
 * part of every state broadcast (~10 KB per 100 entries at mid-game) and it is
 * the only part that grows all game long; the server keeps the whole thing for
 * the finished-match export, and the Log tab asks for the rest on demand.
 */
export const LOG_TAIL = 200;

/** Public counters added to every redacted view. */
export interface RedactedView extends ImperialElegyState {
  handCounts: Record<Power, number>;
  goalCounts: Record<Power, number>;
  deckCount: number;
  discardCount: number;
  removedCount: number;
  /** Public size of the GW discard pile; its order is hidden from every viewer. */
  gwDiscardCount: number;
  /** Faceup Great War combat cards are public by rule. */
  faceupCombat: FaceupCombatMap;
  /** Public sizes of the delayed bands (10.1); their contents stay hidden from every seat. */
  delayedCardCounts: Record<string, number>;
  /** Entries in the full log, so the Log tab knows earlier history exists. */
  logCount: number;
  /** Index of the first entry in `log`; 0 when the view carries the whole log. */
  logOffset: number;
}

/**
 * The only part of boardgame.io's `Ctx` this module uses: `viewerSeat` is
 * authoritative, `ctx` is accepted so a `playerView` site can pass it through.
 */
export interface RedactContext {
  playerID?: string | null;
}

/**
 * Per-power flags that are **public** by rule, copied into every opponent and
 * spectator view. The rest of `PowerState.flags` stays private — it also holds
 * hand/decision bookkeeping (`savedCards`, `ngChoices`, `pendingCard`, `cpChain*`).
 *
 * Rule basis: `powerProjection` (12.4/12.6 printed track), `professionalArmy`
 * (33.2), `rapidMobilization`/`rapidFreeDeployUsed` (A063 faceup),
 * `warLandDrm` (A023/A024 faceup), `reserveLimitBonus` (card 110, visible),
 * `navalLimit` (12.4), `navalLimitRaised`/`navalSquadronLimit`/
 * `navalDreadnoughtLimit` (same 12.4/A092 limits split by kind),
 * `navalDiscount`/`navalDiscountThrough` (Naval Arms Race),
 * `plusCards` (10.2/10.3 display markers), `industryDrm` (20.6 public events),
 * `warDeclaration` (Bismarck, Aux Armes, Russo-Turkish Wars, Jihad once
 * resolved), `balanceOfPower` (UK home card), `noBuildArmiesThisImpulse`
 * (Liberal Reforms), `freeColonialCp` (Our Place in the Sun; UK-3 saves),
 * `freeOperationCp`/`freeIndianCp` (UK-3 Sun Never Sets' 2 CP),
 * `stabilityDecreased`/`stabilityDecreasedTurn` (public track, A89/A109),
 * `negotiationDone` (9.1, announced at the table).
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
  // A89/A109 print "Play if Russian stability has been decreased"; the track is
  // public, so the response gate must see the server's own trigger.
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
 * Log entries whose `card` names a card the rules play in the open, so every seat
 * may read it: `cardPlayed` in both modes (12.0/12.1, CP plays too),
 * `responsePlayed` (9.1.3), `combatCardPlayed` (9.1.2, 27.2), `gwCardPlayed`
 * (27.1/27.2 — the play is the reveal), `industrializeCard` (12.13 faceup) and
 * `cpChained` (12.14 faceup), `gwCombatCardFaceup`/`gwCombatCardFlipped` (26.1),
 * `warBudgetCard` (13.7) and `allyJoinedWar` (14.0) whose cards fund a public
 * war budget, and the notes a resolving card emits about itself (`noLegalTarget`,
 * `unhandledSpecial`, `gwTurnZero`).
 */
const PUBLIC_CARD_ARG_KEYS: ReadonlySet<string> = new Set([
  "responsePlayed",
  "combatCardPlayed",
  "gwCardPlayed",
  "industrializeCard",
  "industrializationResolved",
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
  "nationalRailroadEvent",
  "reminderCardPlaced",
  "bismarckRemoved",
  // 13.7 / 14.0: a defending power's war-budget card and the card a called ally
  // (or an Aux Armes volunteer) plays to join are played to the table — their
  // printed CP is added to the public `war.budgets`, so the card is named in the
  // open. `warBudgetCardSetAside` stays unnamed: that is a bot's private pile.
  "warBudgetCard",
  "allyJoinedWar",
]);

/**
 * A card play: the card is announced at the table, so its identity is public —
 * events (12.0/12.1 turned faceup and read out) and CP plays alike. Only the
 * identity is revealed; hand/deck/discard ordering stays redacted.
 */
const isPublicCardPlay = (entry: LogEntry): boolean => entry.key === "cardPlayed";

/**
 * Is this log argument a card identity the rules put in the open? `incitingCard`
 * names the card resolving now, and a card resolves only after being played, so it
 * is public; likewise the open-play keys and any `cardPlayed` line. Everything else
 * keeps the mask unless the same turn already announced the card (see `redactLog`).
 */
const isPublicCardArg = (entry: LogEntry, key: string): boolean => {
  if (key === "incitingCard") return true;
  return isPublicCardPlay(entry) || PUBLIC_CARD_ARG_KEYS.has(entry.key);
};

/** Top-level flags that describe the card behind an open decision. */
const SENSITIVE_PENDING_FLAGS = ["pendingCard", "pendingMandatory", "pendingResponse"] as const;

/**
 * Great War card-order arrays that are private ordering: `discard` qualifies,
 * `combatCardsInFront` does not (cards in front of a player are public, 26.1).
 * Reminder cards (`powers[].reminders`) are likewise faceup and public.
 * New hidden GW piles belong here.
 */
const GW_PRIVATE_CARD_ORDERINGS = ["discard"] as const;

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

const powerOfSeat = (seat: string | null): Power | null => {
  if (seat === null) return null;
  const index = Number(seat);
  // Only canonical seat ids ("0"…"5") carry private access; "" must not accidentally coerce to seat 0.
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

/** Card → owner attribution from the log, so a card stays attributable after it leaves the hand and is removed from the game. */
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
 * The power a log entry is private to: `entry.power`, else the card's recorded
 * player, its printed home power, and finally the active power's action.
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

  // Action-scoped entries (card removal, WTT max) are caused by the active power's action and are that power's information.
  return G.activePower;
};

/**
 * Whether the match is over with nothing left to settle — the same condition
 * `gameOutcome` hands boardgame.io as `ctx.gameover`. Once true no log entry is
 * secret any more, so every viewer (seat or spectator) gets the whole history
 * with card names intact.
 */
export const matchFinished = (G: ImperialElegyState): boolean =>
  G.result != null && !(G.settlementReviews?.length);

/**
 * Log keys that record private bookkeeping about a seat's *hand* — the fact of
 * the entry itself, not just the card name, is the secret.  9.1.3's reserved
 * responses: "this seat holds a response card" is exactly what a reservation
 * must not reveal, so a non-owner sees no line at all, not even with the card
 * masked.
 */
const OWNER_ONLY_LOG_KEYS: ReadonlySet<string> = new Set([
  "reservedResponse",
  "cancelReservedResponse",
]);

const redactLog = (G: ImperialElegyState, entries: LogEntry[], seat: string | null): LogEntry[] => {
  const owners = cardOwnersFromLog(G);
  // Cards announced by a `cardPlayed` line so far this turn. A played card cannot
  // be saved, chained, industrialised, discarded at random or given again before a
  // reshuffle, so within a turn the set only names cards the table has seen; it
  // resets per turn and per reshuffle so an earlier public play never unmasks a
  // later private entry about the same physical card.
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
    // A private reservation is not the table's information, not even as a masked line.
    if (OWNER_ONLY_LOG_KEYS.has(entry.key) && !(entry.power !== undefined && isOwner(seat, entry.power))) {
      return null;
    }
    // 25.5: the drawn and returned options name private NG deck cards; only the
    // deciding seat reads those lists before the scored goals are revealed.
    if (entry.key === "outbreakGoalTopUp" && entry.power !== undefined && !isOwner(seat, entry.power)) {
      const args = {...entry.args};
      delete args.goal;
      delete args.drawnGoals;
      delete args.returnedGoals;
      return {...entry, args};
    }
    if (isPublicCardPlay(entry)) {
      const played = entry.args?.card;
      if (typeof played === "string" && played !== HIDDEN_CARD) publiclyPlayed.add(played as CardId);
    }
    const hasSensitiveArg = SENSITIVE_CARD_ARGS.some((key) => typeof entry.args?.[key] === "string");
    if (!hasSensitiveArg) return entry;

    const owner = logEntryOwner(G, entry, owners);
    if (owner !== null && isOwner(seat, owner)) return entry;

    // An open play is public: only the still-hidden arguments are masked, or the log
    // would say "played a hidden card" for cards announced at the table.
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
  }).filter((entry): entry is LogEntry => entry !== null);
};

/**
 * Build the view of `G` that `viewerSeat` (boardgame.io player id, or `null` for a
 * spectator) may see.
 *
 * A new object graph, input untouched; hand, goal deck, goals and the GW card go to
 * their owner only; flags are split by rule (only `PUBLIC_POWER_FLAGS` reach other
 * viewers); deck/discard/removed ordering becomes public counts; the GW discard is
 * emptied for everyone including its owner (`gwDiscardCount`, while
 * `gw.combatCardsInFront` stays as public by 26.1); pending and suspended decisions
 * expose options/context/prompt only to their owner, as do the inciting-card fields
 * while one is open; card-naming log arguments are masked for non-owners unless the
 * rules play that card in the open (see `isPublicCardArg`).
 */
const buildRedactedView = (
  G: ImperialElegyState,
  viewerSeat: string | null,
  ctx?: RedactContext,
): RedactedView => {
  // The explicit seat is authoritative. `ctx` only supplies a fallback if a
  // caller omits the seat at runtime (playerView always passes it).
  const requestedSeat = viewerSeat as string | null | undefined;
  const seat = requestedSeat === undefined ? ctx?.playerID ?? null : requestedSeat;
  const viewerPower = powerOfSeat(seat);

  // The log is both the largest and the fastest-growing field of a mid-game
  // state, and its redaction needs the whole history (owner lookup, public plays
  // this turn, reshuffle resets).  Clone everything but the log, redact the
  // source log in full, then keep only its tail, so truncation can never change
  // what an entry says.  `logCount`/`logOffset` tell the Log tab how much earlier
  // history the server still holds.
  const {log: sourceLog, ...rest} = G;
  const view = JSON.parse(JSON.stringify(rest)) as RedactedView;

  // Public counts replace the hidden orderings.  `?? 0` keeps a save that
  // predates one of the piles loadable: `playerView` must never throw.
  view.deckCount = G.deck?.length ?? 0;
  view.discardCount = G.discard?.length ?? 0;
  view.removedCount = G.removed?.length ?? 0;
  view.faceupCombat = faceupCombatCards(G, false);
  view.deck = [];
  view.discard = [];
  view.removed = [];

  // 10.1: a delayed band holds cards that enter on its printed decade — future draw
  // material like `deck`: sizes public, ids hidden for every seat.
  view.delayedCardCounts = {};
  for (const [decade, cards] of Object.entries(G.delayedCards ?? {})) {
    view.delayedCardCounts[decade] = cards?.length ?? 0;
  }
  view.delayedCards = {};

  // As the top-level discard: size public, order and ids hidden, owners included, so
  // a view cannot reconstruct which GW combat card was played after the dice.
  view.gwDiscardCount = G.gw?.discard?.length ?? 0;
  if (view.gw) {
    for (const key of GW_PRIVATE_CARD_ORDERINGS) view.gw[key] = [];
    if (G.phase === "gwPlanning" && G.gw?.turn === 0 && view.gw.orderChoice !== undefined) {
      const viewerSide = viewerPower === null
        ? null
        : G.gw.te.includes(viewerPower)
          ? "te"
          : G.gw.ta.includes(viewerPower)
            ? "ta"
            : null;
      view.gw.orderChoice = {
        te: viewerSide === "te" ? G.gw.orderChoice?.te ?? null : null,
        ta: viewerSide === "ta" ? G.gw.orderChoice?.ta ?? null : null,
      };
    }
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
      // 25.5 reveals and scores every seat's National Goals at the outbreak;
      // `outbreakGoalScores` is the public record of that scored set.
      hidden.gwCard = null;
      // Split the flag bag: harmless, rule-public flags stay visible; hand, decision and card bookkeeping stays hidden.
      hidden.flags = publicPowerFlags(sourcePowers?.[power]?.flags ?? {});
    }
  }

  // Active and suspended decisions are redacted per deciding power; `??` fallbacks
  // keep a save that predates `pendingStack` buildable.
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

  // The inciting card of an open decision is the deciding power's private
  // information. A suspended decision also keeps the card hidden.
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

  if (matchFinished(G)) {
    // The match is over: nothing in the log is secret, so the whole history
    // travels intact (no masking, no tail). The board stops at gameover, so
    // this one larger broadcast is never repeated per turn.
    view.logCount = (sourceLog ?? []).length;
    view.log = JSON.parse(JSON.stringify(sourceLog ?? [])) as LogEntry[];
    view.logOffset = 0;
  } else {
    const redactedLog = redactLog(G, sourceLog ?? [], seat);
    view.logCount = redactedLog.length;
    view.log = redactedLog.slice(-LOG_TAIL);
    view.logOffset = redactedLog.length - view.log.length;
  }

  // Rules 11.0/11.1: the negotiation table is private to the two sides while an
  // offer is open; settled deals are public and a shown card stays between the two.
  const deals = view.negotiation;
  if (deals !== undefined && deals !== null) {
    deals.offers = (deals.offers ?? []).filter((offer) =>
      viewerPower !== null && (offer.from === viewerPower || offer.to === viewerPower));
    deals.shown = (deals.shown ?? []).filter((entry) =>
      entry.to === null || (viewerPower !== null && (entry.from === viewerPower || entry.to === viewerPower)));
  }
  return view;
};

// Per-seat reference-stabilization cache for `redactForView`.
const stableViewCache = new StableProjectionCache();

/**
 * The view without the reference-stabilization pass. `stabilize` exists so React
 * memoized children keep their identities across syncs; engine, bot and seeded
 * self-play callers never render the view, so for them the pass is a deep
 * comparison of the whole (log-bearing) state on every call and buys nothing.
 */
export const redactForViewUnstabilized = (
  G: ImperialElegyState,
  viewerSeat: string | null,
  ctx?: RedactContext,
): RedactedView => buildRedactedView(G, viewerSeat, ctx);

/**
 * Reuse references from the previous projection for this seat when nothing
 * changed: same `JSON.stringify(view)`, no hidden information added or removed, no
 * mutation — memoized React children can then bail out across repeated syncs.
 */
export const redactForView = (
  G: ImperialElegyState,
  viewerSeat: string | null,
  ctx?: RedactContext,
): RedactedView => {
  const view = buildRedactedView(G, viewerSeat, ctx);
  const requestedSeat = viewerSeat as string | null | undefined;
  const seat = requestedSeat === undefined ? ctx?.playerID ?? null : requestedSeat;
  return stableViewCache.stabilize(seat === null ? "__spectator__" : `seat:${seat}`, view);
};

/**
 * The whole redacted log for one viewer, for the Log tab's on-demand fetch of
 * the history a view's tail leaves out.  Redaction runs over the entire source
 * log exactly as in `buildRedactedView`, so an entry reads the same here as it
 * would have in a full view.
 */
export const redactFullLog = (
  G: ImperialElegyState,
  viewerSeat: string | null,
  ctx?: RedactContext,
): LogEntry[] => {
  const requestedSeat = viewerSeat as string | null | undefined;
  const seat = requestedSeat === undefined ? ctx?.playerID ?? null : requestedSeat;
  if (matchFinished(G)) return G.log ?? [];
  return redactLog(G, G.log ?? [], seat);
};

export default redactForView;
