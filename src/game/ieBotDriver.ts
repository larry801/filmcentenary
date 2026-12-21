/**
 * Imperial Elegy — server-side Rule 34 bot driver for online matches.
 * Matches always seat all six powers; `setupData.bots` names the seats no human
 * takes (`engine/setup.ts` copies that list into `G.bots`).  boardgame.io's Master
 * accepts moves only from active players and the socket transport has no `bots`
 * hook, so the driver asks `botDecision` after every stored state change and
 * dispatches through a Master holding that seat's credentials.
 */

import type {Ctx} from "boardgame.io";
import {Master} from "boardgame.io/master";
import {ImperialElegyState, Power, POWERS} from "../imperialElegy/types";
import {botDecision} from "../imperialElegy/engine/bot";
import {powerOfSeat} from "../imperialElegy/engine/pending";
import {botRandom} from "../imperialElegy/engine/botRandom";
import {randomOf} from "../pluginApi";
export {botRandom};
import {dealsOf, negotiationConcluded, negotiationDoneFor} from "../imperialElegy/engine/negotiation";
import {botPowersOf, powerSeat} from "../imperialElegy/configuration";
import {ukBalanceOfPowerOwed} from "../imperialElegy/engine/botHomeCards";

/** A move name and its arguments, the shape `botDecision` returns. */
export interface BotMove {
  move: string;
  args?: unknown[];
}

/** How many identical refusals a decision gets before the escape move. */
export const BOT_REFUSAL_LIMIT = 3;

/**
 * The power that owes the next action, or `null` when nobody does.
 *
 * Chosen as the hotseat board and `tools/ie-sim/harness.ts` choose it: a pending
 * decision goes to its deciding power, prep/diplomacy use `ctx.currentPlayer`,
 * the end phase asks each power once (`flags.endDone`), and action/wartime/the
 * GW maneuver step use `activePower`.  The GW planning step stays `null`:
 * `endGwPlanningMove` is table-wide, so a bot must not press it while a human
 * still has transfers — unless every living seat is a bot.
 */
export const botSeatToAct = (
  G: ImperialElegyState,
  ctx: Pick<Ctx, "currentPlayer" | "gameover">,
): Power | null => {
  if (G.result || G.settlementReviews?.length) return null;
  if (ctx.gameover !== undefined) return null;
  if (G.pending !== null && G.pending !== undefined) return G.pending.power;
  const phase = String(G.phase);
  if (phase === "wartime" && ukBalanceOfPowerOwed(G, "UK")) return "UK";
  if (phase === "prep") return powerOfSeat(ctx.currentPlayer) ?? null;
  if (phase === "diplomacy") {
    // 9.1: a seat may end its segment out of turn, so a bot must not queue behind
    // the framework's current player — that would block the home-card step.
    if (!negotiationConcluded(G)) {
      const bots = botPowersOf(G);
      const answering = POWERS.find((power) => bots.includes(power) &&
        G.powers[power]?.eliminated !== true &&
        dealsOf(G).offers.some((offer) => offer.status === "proposed" && offer.to === power));
      if (answering !== undefined) return answering;
      const negotiating = POWERS.find((power) => bots.includes(power) &&
        G.powers[power]?.eliminated !== true && !negotiationDoneFor(G, power));
      // A finished bot parks the drain rather than hammering a refused home card.
      return negotiating ?? null;
    }
    return powerOfSeat(ctx.currentPlayer) ?? null;
  }
  if (phase === "end") {
    return POWERS.find((power) => !G.powers[power]?.eliminated && G.powers[power]?.flags.endDone !== true) ?? null;
  }
  if (phase === "gwPlanning") return allSeatsAreBots(G) ? G.activePower ?? null : null;
  if (phase === "wartime" && G.war) {
    // 13.2/13.6/14.3: the aim step belongs to the attacker, and the alliance step
    // turns first to the defender's setup before the attacker can start maneuver.
    if (G.war.status === "warAim") return G.war.attacker;
    if (G.war.status === "alliance") {
      const defender = G.war.defender;
      if (POWERS.includes(defender as Power) && G.war.defenderSetupDone === false) return defender as Power;
      return G.war.attacker;
    }
  }
  return G.activePower ?? null;
};

/** True when no living seat is played by a human. */
const allSeatsAreBots = (G: ImperialElegyState): boolean => {
  const bots = botPowersOf(G);
  return POWERS.filter((power) => G.powers[power]?.eliminated !== true).every((power) => bots.includes(power));
};

/**
 * The move that unsticks a seat whose decision the engine keeps refusing: the
 * hotseat board's escape map (`useBoardModel.ts`), added after a repeated refusal
 * froze a live match (a rejected move leaves the state untouched, so the same
 * decision returns forever).  A pending decision resolves to its first option; a
 * diplomacy seat with no home card piles one instead of closing a refused phase.
 */
export const botEscapeMove = (G: ImperialElegyState, phase: string, power?: Power): BotMove | null => {
  if (G.pending !== null && G.pending !== undefined) {
    const option = G.pending.options[0];
    return option === undefined ? {move: "declinePending"} : {move: "resolvePending", args: [option.id]};
  }
  switch (phase) {
    case "action": return {move: "pass"};
    case "wartime": return {move: "passWarMove"};
    case "prep": return {move: "finishPrep"};
    case "diplomacy": {
      // 9.1: a seat still at the table closes that segment before picking a card.
      const seat = power ?? G.activePower;
      if (seat !== undefined && !negotiationDoneFor(G, seat)) return {move: "finishNegotiation"};
      // `endDiplomacy` refuses until every power has chosen.
      const unchosen = POWERS.find((candidate) => (
        !G.powers[candidate]?.eliminated && G.powers[candidate]?.flags.homeChosen !== true && (G.powers[candidate]?.homeCards.length ?? 0) > 0
      ));
      // 34.2: a bot piles a hidden home card; the "choose" flow would log it publicly.
      if (unchosen !== undefined) return {move: "pileHomeCard"};
      return {move: "endDiplomacy"};
    }
    case "end": return {move: "endPhaseTurn"};
    case "gwPlanning": return {move: "endGwPlanningMove"};
    case "gwWinter": return {move: "gwResolveWinter"};
    default: return {move: "gwPass"};
  }
};

/** Short, stable description of the state a decision was made from. */
export const botStateKey = (G: ImperialElegyState, ctx: Pick<Ctx, "currentPlayer">): string =>
  [
    String(G.phase),
    G.turn,
    G.activePower,
    G.cpRemaining,
    G.pending?.id ?? "-",
    G.log.length,
    String(ctx.currentPlayer ?? "-"),
  ].join("|");

/** The move the bot plays for `power` in this state. */
export const botMoveForSeat = (G: ImperialElegyState, ctx: Ctx, power: Power): BotMove => {
  const withRandom = {...ctx, random: randomOf(ctx) ?? botRandom(G, power)} as Ctx;
  return botDecision(G, withRandom, power);
};

/** True when the match still needs a bot (hotseat never reaches a server, a finished match needs nobody). */
export const stateNeedsBots = (state: any): boolean =>
  Boolean(
    state &&
    state.ctx &&
    state.ctx.gameover === undefined &&
    state.G?.result == null &&
    botPowersOf(state.G).length > 0,
  );

/**
 * Give every bot seat a name and credentials, and remember that it is a bot.
 *
 * boardgame.io's `join` refuses an already-named seat, so naming the bots is what
 * keeps humans out of them (join links point at the first unnamed seat).  The
 * credentials never reach a client (`createClientMatchData` strips them) and let
 * the Master authenticate like a human.
 */
export const seedBotPlayers = (
  metadata: any,
  state: any,
  makeCredentials: () => string,
  botName: (power: Power) => string = (power) => `Bot ${power}`,
): boolean => {
  const bots = botPowersOf(state?.G);
  if (bots.length === 0 || !metadata?.players) return false;
  let changed = false;
  for (const power of bots) {
    const player = metadata.players[powerSeat(power)];
    if (!player) continue;
    if (player.name || player.credentials) continue;
    player.name = botName(power);
    player.credentials = makeCredentials();
    player.isBot = true;
    changed = true;
  }
  return changed;
};

// --- Server wiring ----------------------------------------------------------

/** Minimal structural types, so this module does not import server internals. */
interface StorageLike {
  fetch(matchID: string, opts: {state?: boolean; metadata?: boolean}): Promise<any>;
  setState?(matchID: string, state: any, deltalog?: any[]): Promise<void> | void;
  setMetadata?(matchID: string, metadata: any): Promise<void> | void;
  createMatch?(matchID: string, opts: any): Promise<void> | void;
}

interface QueueLike {
  add(fn: () => Promise<unknown> | unknown): Promise<unknown>;
}

export interface BotDriverOptions {
  db: StorageLike;
  /** The processed boardgame.io game definition the Master runs. */
  game: any;
  /** The server's `Auth`, so a bot's credentials are checked like a human's. */
  auth: any;
  /** The Socket.IO pub-sub the server broadcasts state changes on. */
  pubSub: {publish(channel: string, payload: unknown): void};
  /** Per-match queue shared with the socket transport, so writes stay ordered. */
  queueFor?: (matchID: string) => QueueLike | null;
  log?: (...args: unknown[]) => void;
  /** Decisions dispatched in one drain before yielding to the event loop. */
  maxStepsPerTick?: number;
}

/** boardgame.io's socket transport keys its broadcast channels this way. */
const channelOf = (matchID: string): string => `MATCH-${matchID}`;

export interface BotDriver {
  /** Drain one match's bot seats until a human is asked, or nothing is owed. */
  tick: (matchID: string) => Promise<void>;
  /** Queue a drain after the current call stack, collapsing repeat requests. */
  schedule: (matchID: string) => void;
  /** Drop every queued drain and the per-match bookkeeping; tests and shutdown hooks use it to release timers. */
  stop: () => void;
  /** Number of matches the driver currently tracks (diagnostics). */
  active: () => number;
}

export const createIEBotDriver = (options: BotDriverOptions): BotDriver => {
  const {db, game, auth, pubSub} = options;
  const maxSteps = options.maxStepsPerTick ?? 400;
  const log = options.log ?? ((...args: unknown[]) => console.warn("[IE bot]", ...args));

  interface MatchState {
    running: boolean;
    dirty: boolean;
    failure: {key: string; stateKey: string; count: number} | null;
    master: any;
    timer: ReturnType<typeof setTimeout> | null;
  }
  const matches = new Map<string, MatchState>();

  const ensure = (matchID: string): MatchState => {
    let entry = matches.get(matchID);
    if (!entry) {
      entry = {running: false, dirty: false, failure: null, master: null, timer: null};
      matches.set(matchID, entry);
    }
    return entry;
  };

  /** Set by `stop()`; a running drain checks it between decisions. */
  let stopped = false;

  /** A Master that only applies the move and broadcasts it the way `sendAll` does. */
  const masterFor = (matchID: string, entry: MatchState): any => {
    if (entry.master !== null) return entry.master;
    entry.master = new Master(
      game,
      // The server passes its real StorageAPI; this type names only the methods used here.
      db as never,
      {
        send: () => undefined,
        sendAll: (payload: unknown) => pubSub.publish(channelOf(matchID), payload),
      },
      auth,
    );
    return entry.master;
  };

  const fetchState = async (matchID: string): Promise<{state: any; metadata: any}> => {
    const result = await db.fetch(matchID, {state: true, metadata: true});
    return {state: result?.state, metadata: result?.metadata};
  };

  const dispatch = async (
    matchID: string,
    stateID: number,
    seat: string,
    credentials: string,
    decision: BotMove,
  ): Promise<void> => {
    const action = {
      type: "MAKE_MOVE",
      payload: {type: decision.move, args: decision.args ?? [], playerID: seat, credentials},
    };
    const run = async (): Promise<void> => {
      await masterFor(matchID, ensure(matchID)).onUpdate(action, stateID, matchID, seat);
    };
    const queue = options.queueFor?.(matchID) ?? null;
    if (queue === null) {
      await run();
      return;
    }
    await queue.add(run);
  };

  const schedule = (matchID: string): void => {
    if (stopped) return;
    const entry = ensure(matchID);
    if (entry.running) {
      entry.dirty = true;
      return;
    }
    if (entry.timer !== null) return;
    // Defer so a caller inside a storage write never re-enters the Master.
    entry.timer = setTimeout(() => {
      entry.timer = null;
      void tick(matchID);
    }, 0);
    // A test runner (or a server shutting down) must not wait on a deferred drain.
    (entry.timer as unknown as {unref?: () => void}).unref?.();
  };

  const tick = async (matchID: string): Promise<void> => {
    const entry = ensure(matchID);
    if (entry.running) {
      // A running drain picks this up; collapsing also stops a bot's writes from
      // stacking drains.
      entry.dirty = true;
      return;
    }
    entry.running = true;
    /** True when the drain stopped because its per-tick step budget ran out. */
    let hitStepCap = false;
    try {
      for (let step = 0; step < maxSteps; step += 1) {
        if (stopped) { hitStepCap = false; break; }
        const {state, metadata} = await fetchState(matchID);
        if (!state || !metadata) { hitStepCap = false; break; }
        if (!stateNeedsBots(state)) { hitStepCap = false; break; }

        const G = state.G as ImperialElegyState;
        const power = botSeatToAct(G, state.ctx);
        if (power === null || !botPowersOf(G).includes(power)) { hitStepCap = false; break; }

        const seat = powerSeat(power);
        const credentials = metadata.players?.[seat]?.credentials;
        if (typeof credentials !== "string") { hitStepCap = false; break; }

        const decision = botMoveForSeat(G, state.ctx, power);
        const stateKey = botStateKey(G, state.ctx);
        const key = `${power}#${decision.move}#${JSON.stringify(decision.args ?? [])}`;
        const before = state._stateID as number;

        await dispatch(matchID, before, seat, credentials, decision);

        const after = await fetchState(matchID);
        if (!after.state || after.state._stateID !== before) {
          // The move landed or another player moved first: decide from the fresh
          // state, forgetting the refusals.
          entry.failure = null;
          // Only a full pass through the budget means "there may be more".
          hitStepCap = step === maxSteps - 1;
          continue;
        }

        const previous = entry.failure;
        const count = previous !== null && previous.key === key && previous.stateKey === stateKey
          ? previous.count + 1
          : 1;
        entry.failure = {key, stateKey, count};
        if (count < BOT_REFUSAL_LIMIT) {
          hitStepCap = step === maxSteps - 1;
          continue;
        }

        // Refused on an unchanged state: take the phase's own exit rather than stall.
        const escape = botEscapeMove(G, String(G.phase), power);
        if (escape === null || escape.move === decision.move) {
          log(`giving up on ${matchID} ${power}: ${decision.move} is refused`);
          hitStepCap = false;
          break;
        }
        log(`falling back to ${escape.move} for ${matchID} ${power} (refused ${decision.move})`);
        await dispatch(matchID, before, seat, credentials, escape);
        const escaped = await fetchState(matchID);
        if (!escaped.state || escaped.state._stateID === before) {
          log(`escape ${escape.move} was refused too; leaving ${matchID} ${power} alone`);
          hitStepCap = false;
          break;
        }
        entry.failure = null;
        hitStepCap = step === maxSteps - 1;
      }
    } catch (error) {
      log(`driver error on ${matchID}`, error);
    } finally {
      const finished = matches.get(matchID) ?? entry;
      finished.running = false;
      if (stopped) {
        matches.delete(matchID);
      } else if (finished.dirty || hitStepCap) {
        // A mid-drain write or a spent budget (bot still to play) owes another drain.
        finished.dirty = false;
        schedule(matchID);
      } else {
        // Drop the bookkeeping (cached Master included) once no bots are owed.
        const final = await fetchState(matchID).catch(() => null);
        if (!final || !stateNeedsBots(final.state)) matches.delete(matchID);
      }
    }
  };

  return {
    tick,
    schedule,
    stop: () => {
      stopped = true;
      for (const entry of matches.values()) {
        if (entry.timer !== null) {
          clearTimeout(entry.timer);
          entry.timer = null;
        }
        entry.dirty = false;
      }
      matches.clear();
    },
    active: () => matches.size,
  };
};

/**
 * Wrap a storage API so every write drains that match's bot seats.
 *
 * The only hook that sees *every* state change (human moves included), and the
 * same delegation the match-data wrapper uses.  `createMatch` also seats the
 * bots, which is what keeps join links off them.
 */
export const attachBotDriverToStorage = (
  db: StorageLike,
  driver: BotDriver,
  makeCredentials: () => string,
  botName?: (power: Power) => string,
): void => {
  if (typeof db.createMatch === "function") {
    const originalCreate = db.createMatch.bind(db);
    db.createMatch = async function createMatchWithBots(matchID: string, opts: any) {
      // Seat bots before the delegate writes, so storage and the match-data backup
      // cache their names and humans stay out.
      seedBotPlayers(opts?.metadata, opts?.initialState, makeCredentials, botName);
      await originalCreate(matchID, opts);
      if (stateNeedsBots(opts?.initialState)) driver.schedule(matchID);
    };
  }

  if (typeof db.setState === "function") {
    const originalSetState = db.setState.bind(db);
    db.setState = async function setStateWithBots(matchID: string, state: any, deltalog?: any[]) {
      await originalSetState(matchID, state, deltalog);
      if (stateNeedsBots(state)) driver.schedule(matchID);
    };
  }
};

export default createIEBotDriver;
