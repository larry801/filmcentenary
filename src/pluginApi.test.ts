import {eventsOf, logOf, randomOf, requireRandom} from "./pluginApi";
import type {Ctx} from "boardgame.io";

const ctxWith = (events: unknown): Ctx => ({events} as unknown as Ctx);
const ctxWithRandom = (random: unknown): Ctx => ({random} as unknown as Ctx);
const ctxWithLog = (log: unknown): Ctx => ({log} as unknown as Ctx);

describe("eventsOf", () => {
    it("returns the caller's own events object methods", () => {
        const setPhase = jest.fn();
        const ctx = ctxWith({setPhase});
        eventsOf(ctx).setPhase("action");
        expect(setPhase).toHaveBeenCalledWith("action");
    });

    it("keeps the original receiver so partial doubles keep working", () => {
        // A test double may stub only the method the move touches; the rest
        // must stay no-ops, exactly like the old `events?.method?.()` chain.
        const endStage = jest.fn();
        const ctx = ctxWith({endStage});
        expect(() => eventsOf(ctx).setActivePlayers({all: "play"})).not.toThrow();
        eventsOf(ctx).endStage();
        expect(endStage).toHaveBeenCalled();
    });

    it("no-ops every method when ctx.events is stripped", () => {
        const api = eventsOf(ctxWith(undefined));
        expect(() => {
            api.endGame({winner: "0"});
            api.endPhase();
            api.endStage();
            api.endTurn();
            api.pass();
            api.setActivePlayers({all: "play"});
            api.setPhase("x");
            api.setStage("y");
        }).not.toThrow();
    });

    it("no-ops every method when ctx itself is absent", () => {
        expect(() => eventsOf(undefined).endTurn()).not.toThrow();
        expect(() => eventsOf(null).endTurn()).not.toThrow();
    });

    it("reads the method at call time so later replacements are seen", () => {
        const events: {setPhase?: (p: string) => void} = {};
        const api = eventsOf(ctxWith(events));
        expect(() => api.setPhase("a")).not.toThrow();
        const setPhase = jest.fn();
        events.setPhase = setPhase;
        api.setPhase("b");
        expect(setPhase).toHaveBeenCalledWith("b");
    });

    it("caches one API per events object", () => {
        const events = {endTurn: jest.fn()};
        const ctx = ctxWith(events);
        expect(eventsOf(ctx)).toBe(eventsOf(ctx));
    });
});

describe("randomOf", () => {
    it("hands back the caller's own stream", () => {
        const random = {Die: () => 4};
        expect(randomOf(ctxWithRandom(random))).toBe(random);
    });

    it("returns undefined when the stream is stripped", () => {
        expect(randomOf(ctxWithRandom(undefined))).toBeUndefined();
        expect(randomOf(undefined)).toBeUndefined();
        expect(randomOf(null)).toBeUndefined();
    });
});

describe("requireRandom", () => {
    it("hands back the caller's own stream", () => {
        const random = {Die: () => 4};
        expect(requireRandom(ctxWithRandom(random))).toBe(random);
    });

    it("throws when a move runs without a stream", () => {
        expect(() => requireRandom(ctxWithRandom(undefined))).toThrow(
            /random API is missing/
        );
        expect(() => requireRandom(undefined)).toThrow(/random API is missing/);
    });
});

describe("logOf", () => {
    it("hands back the caller's own log API", () => {
        const log = {setMetadata: jest.fn()};
        expect(logOf(ctxWithLog(log))).toBe(log);
    });

    it("returns undefined when this run keeps no log", () => {
        expect(logOf(ctxWithLog(undefined))).toBeUndefined();
        expect(logOf(ctxWithLog(null))).toBeUndefined();
        expect(logOf(undefined)).toBeUndefined();
        expect(logOf(null)).toBeUndefined();
    });
});
