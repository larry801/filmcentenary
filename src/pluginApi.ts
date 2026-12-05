/**
 * Typed access to boardgame.io's built-in plugin APIs.
 *
 * `ctx.events` (and `ctx.random`, `ctx.log`) is declared optional because it is
 * genuinely absent in two places: during `setup`, and wherever the engine code
 * deliberately strips it (`{...ctx, events: undefined}` before calling a helper
 * that must not dispatch an event).
 *
 * Before this helper every call site spelled out `ctx.events?.setActivePlayers?.(...)`.
 * The method-level `?.` looked redundant, but it was load-bearing: several test
 * doubles stub only the event methods a single move happens to touch
 * (`events: {endStage}`), and the `?.` turned the rest into no-ops. Collapsing
 * the chain must therefore keep "missing method → do nothing" exactly.
 *
 * `eventsOf` returns a thin object that looks the method up on `ctx.events` at
 * call time and no-ops when it is absent. Lookup at call time (rather than
 * copying the methods once) keeps spies and `jest.fn` doubles working: the
 * object in `ctx.events` is never wrapped or replaced, and a test that swaps a
 * method after obtaining the API still sees its replacement.
 */

import type {Ctx} from "boardgame.io";

type EventsAPI = NonNullable<Ctx["events"]>;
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
