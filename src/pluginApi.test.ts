import {eventsOf} from "./pluginApi";
import type {Ctx} from "boardgame.io";

const ctxWith = (events: unknown): Ctx => ({events} as unknown as Ctx);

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
