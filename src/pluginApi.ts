/**
 * Typed access to boardgame.io's built-in plugin APIs.
 *
 * `ctx.events`, `ctx.random` and `ctx.log` are declared optional on `Ctx`
 * because they are absent in two situations: a hand-made `Ctx` (a unit test or
 * a self-play harness building `{currentPlayer, phase, ...}` by hand may omit
 * them), and wherever engine code deliberately strips one
 * (`{...ctx, events: undefined}`) before calling a helper that must not
 * dispatch an event. The engine itself supplies all three inside a real move
 * and inside `setup`.
 *
 * ## Events
 *
 * Before `eventsOf` every call site spelled out `ctx.events?.setActivePlayers?.(...)`.
 * The method-level `?.` looked redundant, but it was load-bearing: several test
 * doubles stub only the event methods a single move happens to touch
 * (`events: {endStage}`), and the `?.` turned the rest into no-ops. Collapsing
 * the chain must therefore keep "missing method → do nothing" exactly.
 *
 * ## Random
 *
 * There is deliberately **no** generic random fallback. Each game has its own
 * missing-RNG policy and those policies are part of its contract:
 *
 * - Imperial Elegy: a move without `ctx.random` must crash
 *   (`requireRandom`), because silently rolling a real die there would break
 *   the server-authoritative roll. Only the bots fabricate a stream, and they
 *   do so through `botRandom`.
 * - Virgin Queen: `die` falls back to `Math.random()` so headless helpers still
 *   work; `rngPurity.test.ts` guards that this stays the only process-RNG use.
 * - Film Centenary and SongJinn: the helpers degrade (largest face / keep the
 *   array / skip the roll) rather than throw.
 *
 * `randomOf` exposes the stream without asserting it exists, so those call
 * sites can spell their own fallback explicitly instead of hiding it behind an
 * optional chain; `requireRandom` is the strict accessor for code that treats a
 * missing stream as a bug.
 *
 * ## Log
 *
 * `ctx.log` is only used to attach metadata to the current move's log entry, and
 * a missing API there means "this run keeps no log" (a hand-made context, the
 * client, `setup`). Skipping is the correct response, so `logOf` returns the API
 * or `undefined` and there is no strict variant — nothing in the engine treats a
 * missing log as a bug.
 */

import type {Ctx} from "boardgame.io";

export type EventsAPI = NonNullable<Ctx["events"]>;
export type RandomAPI = NonNullable<Ctx["random"]>;
export type LogAPI = NonNullable<Ctx["log"]>;
type EventName = keyof EventsAPI;

const EVENT_NAMES: readonly EventName[] = [
    "endGame",
    "endPhase",
    "endStage",
    "endTurn",
    "pass",
    "setActivePlayers",
    "setPhase",
    "setStage",
];

/** One proxy API per `ctx.events` object, so hot move paths do not re-allocate. */
const proxies = new WeakMap<object, EventsAPI>();

const NOOP_EVENTS = Object.freeze(
    Object.fromEntries(
        EVENT_NAMES.map((name) => [name, () => undefined])
    ) as unknown as EventsAPI
);

const proxyFor = (events: object): EventsAPI => {
    const cached = proxies.get(events);
    if (cached) return cached;
    const api = {} as EventsAPI;
    for (const name of EVENT_NAMES) {
        // `this` is irrelevant: boardgame.io's API methods are arrow functions.
        (api as any)[name] = (...args: unknown[]) =>
            (events as any)[name]?.(...args);
    }
    proxies.set(events, api);
    return api;
};

/** The events API for `ctx`, with missing methods behaving as no-ops. */
export const eventsOf = (ctx: Ctx | null | undefined): EventsAPI => {
    const events = ctx?.events;
    return events ? proxyFor(events) : NOOP_EVENTS;
};

/**
 * The RNG stream for `ctx`, or `undefined` when the engine stripped it.
 *
 * Use this where the absence already has a defined fallback; write the
 * fallback at the call site so a reader can see it.
 */
export const randomOf = (ctx: Ctx | null | undefined): RandomAPI | undefined =>
    ctx?.random;

/**
 * The RNG stream for `ctx`, throwing when it is missing.
 *
 * Use this where a missing stream is a bug (a move that must be
 * server-authoritative, for example) rather than something to paper over.
 */
export const requireRandom = (ctx: Ctx | null | undefined): RandomAPI => {
    const random = ctx?.random;
    if (random === undefined) {
        throw new Error(
            "boardgame.io random API is missing: this code path must run inside a move"
        );
    }
    return random;
};

/**
 * The log API for `ctx`, or `undefined` when this run keeps no log.
 *
 * A missing log is never a bug — it means the caller cannot attach metadata to
 * a log entry (client-side, `setup`, a hand-made context) — so there is no
 * strict variant; skip the metadata at the call site.
 */
export const logOf = (ctx: Ctx | null | undefined): LogAPI | undefined =>
    ctx?.log ?? undefined; // a runtime `null` (some test doubles) means "no log" too
