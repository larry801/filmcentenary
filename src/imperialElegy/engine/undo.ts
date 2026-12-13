/**
 * One-step misclick undo for the local shells (hotseat and solo).
 *
 * boardgame.io's UNDO cannot serve IE: it needs exactly one active seat, while every
 * phase turn opens with `setActivePlayers({all: "play"})`, and the transport empties
 * `_undo`/`_redo` in `applyPlayerView`. So this plugin records, on the authoritative
 * reducer only, the state *before* the last human move, and `undoLast` restores it;
 * it is registered only on `hotseatGame` / `soloGameFor`, never online.
 *
 * Recorded: `{seat, G, ctx, random}` — a JSON clone of the public state, the core ctx
 * fields and the PRNG state, since without the stream a re-rolled die would differ
 * from the roll seen. It lives in plugin state, not `G`, so `redactForView` cannot
 * leak it. The point belongs to the seat that made it: a human's move replaces it, a
 * bot's (in `G.bots`) does not. A handover demotes the mover, so the flush re-adds that
 * seat to `ctx.activePlayers`. Single step, no redo; game over is final.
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
  random: unknown;
}

export interface IeUndoData {
  point: UndoPoint | null;
  /** Authoritative side only: a client sees the filtered `{available}` view and never records. */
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

/** Whether this client may undo now; `playerView` publishes only `{available}`. */
export const undoAvailableIn = (
  plugins: {[name: string]: {data?: unknown}} | undefined,
): boolean => {
  const data = plugins?.[UNDO_PLUGIN_NAME]?.data as {available?: unknown} | undefined;
  return data?.available === true;
};

/** Deep clone matching boardgame.io's JSON state contract. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** ctx keys that are plugin APIs (or the per-move id), never state. */
const CTX_API_KEYS = new Set(["events", "random", "log", "playerID", UNDO_PLUGIN_NAME]);

/** Core ctx fields, cloned; plugin APIs and the per-move id dropped. */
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
      // RandomPlugin's flush runs after ours and reads its live api object, so the
      // stream is restored through that object rather than by replacing the plugin
      // state (which would drop the api).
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

    // A staged snapshot means this action ran and is now the last one; `pre === null`
    // marks a refused move and `undefined` a skipped one (a bot seat), so both keep the
    // point.
    const nextData: IeUndoData = state.G.settlementReviews?.length || api.pre?.G.settlementReviews?.length
      ? {point: null, tracked: true}
      : api.pre != null
      ? {point: api.pre, tracked: true}
      : {point: data?.point ?? null, tracked: true};
    api.pre = undefined;

    // Keep the point's seat dispatchable after a handover demoted it; a null
    // `activePlayers` means "current player only" until the next phase turn.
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
    // Every active seat can dispatch; with no activePlayers only the current player can.
    const dispatchable = ctx.activePlayers === null
      ? ctx.currentPlayer === String(playerID)
      : ctx.activePlayers[String(playerID)] !== undefined;
    return {available: dispatchable};
  },
};

/**
 * The undo move. `client: false` keeps the optimistic client reducer from applying
 * the wholesale restore; the master's update is authoritative.
 */
const undoLastMove = (G: ImperialElegyState, ctx: Ctx): string | void => {
  if (G.settlementReviews?.length) return INVALID_MOVE;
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
 * A game definition with single-step undo added: clones every phase and stage map (the
 * online phases share `MOVES`, which must not gain `undoLast`) and is idempotent. The
 * move must sit in each `turn.stages[*].moves` — with `activePlayers` set, `GetMove`
 * looks only in the requester's stage.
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
