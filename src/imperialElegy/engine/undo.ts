/**
 * One-step misclick undo for the local shells (hotseat and solo).
 *
 * boardgame.io's own UNDO cannot serve Imperial Elegy: the master only allows
 * it while exactly one seat is active and is the requester, and IE opens every
 * phase turn with `setActivePlayers({all: "play"})` (six active seats).  The
 * client transport also empties `_undo`/`_redo` in `applyPlayerView`, so the
 * framework's history never reaches the board anyway.
 *
 * This plugin records, on the authoritative reducer only, the state *before*
 * the last human move, and a normal engine move (`undoLast`) restores it.  It
 * is registered only on the local game definitions
 * (`components/local.tsx#hotseatGame`, `components/soloMatch.tsx#soloGameFor`),
 * never on `ImperialElegyGameDef`; online matches keep no undo and store no
 * snapshots.
 *
 * ## What is recorded
 *
 * `{seat, G, ctx, random}` — a JSON clone of the whole public state, the core
 * ctx fields (plugin APIs stripped), and the PRNG state.  The PRNG matters:
 * without it a re-rolled die after an undo would differ from the roll the
 * player saw.  The snapshot lives in plugin state, not in `G`, so
 * `engine/privacy.ts#redactForView` cannot leak it and no migration or setup
 * change is needed.
 *
 * ## Ownership rule
 *
 * The point belongs to the seat that made it.  Any human move by that seat
 * replaces it; another human seat's move replaces it with *its* point, so the
 * first seat's undo is refused (the UI hides the button for them anyway).  A
 * bot seat's move (a seat in `G.bots`) never replaces the point, so undo in a
 * solo match rewinds past the bots' reply to just before the human's misclick.
 *
 * ## Dispatch after a handover
 *
 * A handover action (pass / end phase / GW end turn) can demote the very seat
 * that just moved, and the master refuses any action from an inactive seat
 * before dispatch.  Whenever an accepted action leaves a point, the flush adds
 * that one seat back to `ctx.activePlayers`.  This restores IE's normal
 * condition — every seat dispatchable, `G.activePower` deciding who may act —
 * and every real move still passes `requireActive`.
 *
 * ## Limits
 *
 * - Single step, no redo: after an undo the point is cleared.
 * - Game over is final: once `ctx.gameover` is set the master refuses actions,
 *   so the move that ends the match cannot be undone.
 * - Hotseat bots are client-side (`BotSeatsContext`), not in `G.bots`, so their
 *   reply takes the point there; solo bots are in `G.bots` and are skipped.
 */

import {Ctx, Game, MoveMap, PlayerID, Plugin} from "boardgame.io";
import {GameMethod, INVALID_MOVE} from "boardgame.io/core";
import {ImperialElegyState, POWERS} from "../types";
import {botPowersOf} from "../configuration";

export const UNDO_PLUGIN_NAME = "ieUndo";
export const UNDO_MOVE = "undoLast";

/** Everything one accepted human move needs to be rolled back. */
export interface UndoPoint {
  seat: PlayerID;
  G: ImperialElegyState;
  ctx: Ctx;
  /** The PRNG state before the move, or null when the engine kept no stream. */
  random: unknown;
}

export interface IeUndoData {
  point: UndoPoint | null;
  /**
   * Present only on the authoritative side.  A client's plugin data is the
   * filtered `{available}` view, so an optimistic client reducer never records
   * (and never widens `activePlayers` ahead of the master).
   */
  tracked?: boolean;
}

export interface IeUndoApi {
  canRecord: boolean;
  /** The pre-move snapshot staged by `fnWrap` for the current action. */
  pre?: UndoPoint | null;
  /** The point `undoLast` claimed for this action; the flush restores it. */
  restore: UndoPoint | null;
  _pre: (G: ImperialElegyState, ctx: Ctx) => void;
  _take: (seat: PlayerID) => boolean;
}

/**
 * Whether this client's filtered plugin data offers the undo right now.
 *
 * The plugin's `playerView` publishes exactly `{available: boolean}`, so this
 * reads the one flag without ever touching a snapshot.
 */
export const undoAvailableIn = (
  plugins: {[name: string]: {data?: unknown}} | undefined,
): boolean => {
  const data = plugins?.[UNDO_PLUGIN_NAME]?.data as {available?: unknown} | undefined;
  return data?.available === true;
};

/** Deep clone that matches boardgame.io's own JSON state contract. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** ctx keys that are plugin APIs (or the per-move id), never state. */
const CTX_API_KEYS = new Set(["events", "random", "log", "playerID", UNDO_PLUGIN_NAME]);

/** The core ctx fields, cloned; every plugin API and the per-move id dropped. */
const coreCtx = (ctx: Ctx): Ctx => {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(ctx)) {
    if (CTX_API_KEYS.has(key)) continue;
    const value = (ctx as unknown as Record<string, unknown>)[key];
    if (typeof value === "function") continue;
    out[key] = value;
  }
  return clone(out) as unknown as Ctx;
};

/** The PRNG state behind `ctx.random`, when this run has one. */
const randomStateOf = (ctx: Ctx): unknown => {
  const api = ctx.random as unknown as {_private?: {getState?: () => unknown}} | undefined;
  const getState = api?._private?.getState;
  return typeof getState === "function" ? clone(getState.call(api!._private)) : null;
};

/** Whether this seat is driven by the engine's bot rather than a reader. */
const isBotSeat = (G: ImperialElegyState, seat: PlayerID): boolean => {
  const power = POWERS[Number(seat)];
  return power !== undefined && botPowersOf(G).includes(power);
};

/** The plugin API `EnhanceCtx` merges into ctx by plugin name. */
type IeUndoCtx = Ctx & {[UNDO_PLUGIN_NAME]?: IeUndoApi};

const undoApi = (ctx: Ctx): IeUndoApi | undefined => (ctx as IeUndoCtx)[UNDO_PLUGIN_NAME];

const ieUndoPlugin: Plugin<IeUndoApi, IeUndoData, ImperialElegyState> = {
  name: UNDO_PLUGIN_NAME,

  setup: () => ({point: null, tracked: true}),

  api: ({data}) => {
    const box: IeUndoApi = {
      canRecord: data?.tracked === true,
      restore: null,
      _pre: (G, ctx) => {
        box.pre = {
          seat: String(ctx.playerID),
          G: clone(G),
          ctx: coreCtx(ctx),
          random: randomStateOf(ctx),
        };
      },
      _take: (seat) => {
        const point = data?.point;
        if (!point || point.seat !== seat) return false;
        box.restore = point;
        return true;
      },
    };
    return box;
  },

  fnWrap: (method, methodType) => (G, ctx, ...args) => {
    const api = undoApi(ctx);
    const seat = ctx.playerID;
    if (api?.canRecord && methodType === GameMethod.MOVE && seat != null && !isBotSeat(G, seat)) {
      api._pre(G, ctx);
    }
    const result = method(G, ctx, ...args);
    // A refused move never happened, so it must not replace or create a point.
    if (api && result === INVALID_MOVE) api.pre = null;
    return result;
  },

  dangerouslyFlushRawState: ({state, api, data}) => {
    // The undo move succeeded: restore the snapshot wholesale.
    if (api?.restore != null) {
      const point = api.restore;
      // RandomPlugin's flush runs after ours and reads its live api object, so
      // the stream is restored through that object rather than by replacing
      // the plugin state (which would drop the api).
      const random = state.plugins?.random as unknown as
        {api?: {_private?: {state?: unknown}}} | undefined;
      if (point.random !== null && random?.api?._private !== undefined) {
        random.api._private.state = clone(point.random);
      }
      return {
        ...state,
        G: point.G,
        ctx: {...point.ctx},
        plugins: {
          ...state.plugins,
          [UNDO_PLUGIN_NAME]: {data: {point: null, tracked: true}},
        },
      };
    }

    if (!api?.canRecord) return state;

    // A staged snapshot means this action really ran and is now the last one.
    // `pre === null` marks a move the game refused, and `undefined` a move this
    // plugin deliberately skipped (a bot seat), so both keep the point as it was
    // — a refused move never happened, and it must not erase anyone's undo.
    const nextData: IeUndoData = api.pre != null
      ? {point: api.pre, tracked: true}
      : {point: data?.point ?? null, tracked: true};
    api.pre = undefined;

    // Keep the point's seat dispatchable even after a handover demoted it.
    // A null `activePlayers` means "one current player only"; the next phase
    // turn re-activates every seat, and `playerView` follows the same rule.
    const point = nextData.point;
    const activePlayers = state.ctx.activePlayers;
    if (point !== null && activePlayers !== null && activePlayers[point.seat] === undefined) {
      return {
        ...state,
        ctx: {
          ...state.ctx,
          activePlayers: {...activePlayers, [point.seat]: "play"},
          _activePlayersNumMoves: {...(state.ctx._activePlayersNumMoves ?? {}), [point.seat]: 0},
        },
        plugins: {...state.plugins, [UNDO_PLUGIN_NAME]: {data: nextData}},
      };
    }
    return {...state, plugins: {...state.plugins, [UNDO_PLUGIN_NAME]: {data: nextData}}};
  },

  playerView: ({data, ctx, playerID}) => {
    const point = data?.point;
    if (!point || playerID == null || String(playerID) !== point.seat) return {available: false};
    if (ctx.gameover !== undefined) return {available: false};
    // The seat must be able to dispatch the move: every active seat can, and
    // with no activePlayers only the current player can.
    const dispatchable = ctx.activePlayers === null
      ? ctx.currentPlayer === String(playerID)
      : ctx.activePlayers[String(playerID)] !== undefined;
    return {available: dispatchable};
  },
};

/**
 * The undo move.  `client: false` keeps the optimistic client reducer from
 * applying the wholesale restore; the master's update is authoritative.
 */
const undoLastMove = (G: ImperialElegyState, ctx: Ctx): string | void => {
  const api = undoApi(ctx);
  if (!api) return INVALID_MOVE;
  const seat = ctx.playerID;
  if (seat == null) return INVALID_MOVE;
  return api._take(String(seat)) ? undefined : INVALID_MOVE;
};

const UNDO_MOVE_DEF = {client: false as const, move: undoLastMove};

const withUndoMove = (
  moves: MoveMap<ImperialElegyState> | undefined,
): MoveMap<ImperialElegyState> | undefined =>
  moves === undefined ? undefined : {...moves, [UNDO_MOVE]: UNDO_MOVE_DEF};

/**
 * A game definition with single-step undo added.
 *
 * Clones every phase and stage map (the online definition's phase objects share
 * the `MOVES` object, which must not gain `undoLast`), and is idempotent.  The
 * move must appear in each phase's `turn.stages[*].moves`: when `activePlayers`
 * is set, `GetMove` looks only in the requester's stage and does not fall
 * through to the top-level map.
 */
export const withUndo = (game: Game<ImperialElegyState>): Game<ImperialElegyState> => {
  if (game.plugins?.some((plugin) => plugin.name === UNDO_PLUGIN_NAME)) return game;
  const phases: Game<ImperialElegyState>["phases"] = {};
  for (const [name, phase] of Object.entries(game.phases ?? {})) {
    const turn = phase.turn;
    const stages = turn?.stages === undefined
      ? undefined
      : Object.fromEntries(
        Object.entries(turn.stages).map(([stageName, stage]) => [
          stageName,
          {...stage, moves: withUndoMove(stage.moves)},
        ]),
      );
    phases![name] = {
      ...phase,
      moves: withUndoMove(phase.moves),
      ...(turn === undefined ? {} : {turn: {...turn, ...(stages === undefined ? {} : {stages})}}),
    };
  }
  return {
    ...game,
    moves: withUndoMove(game.moves),
    phases,
    plugins: [...(game.plugins ?? []), ieUndoPlugin],
  };
};

export default ieUndoPlugin;
