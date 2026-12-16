import {Ctx} from "boardgame.io";
import {VQGame, landCount} from "./constant/general";
import {chooseLandIntercept, moveLand} from "./moves";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (values: number[] = [], playerID = "3"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame({...context(), numPlayers: 6} as Ctx);

const prepare = (G: VQGame): void => {
    G.spaces.amiens.control = "england";
    G.spaces.amiens.land = {};
    G.spaces.amiens.unrest = false;
    G.spaces.mons.land.england = {regular: 1, merc: 0, cav: 0};
    G.spaces.paris.land.france = {regular: 4, merc: 0, cav: 0};
    G.powers.france.cp = 2;
};

describe("rule 13.2 interactive land interception", () => {
    it("pauses before the active formation enters so the enemy owner can declare a formation", () => {
        const G = game();
        prepare(G);
        const ctx = context();
        expect(moveLand(G, ctx, {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(G.pendingLandIntercept).toMatchObject({active: "france", from: "paris", to: "amiens"});
        expect(G.pendingLandIntercept?.current?.power).toBe("england");
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({value: {[ownerOf(G, "england")!]: "landInterceptChoice"}});
        // The active formation has not arrived yet; the relocation happens after interception choices.
        expect(G.spaces.amiens.land.france).toBeUndefined();
        expect(G.powers.france.cp).toBe(1);

        expect(chooseLandIntercept(G, context([], "3"), {attempt: true, from: "mons", units: {regular: 1}, leaders: []})).toBe("INVALID_MOVE");
        expect(chooseLandIntercept(G, context([], ownerOf(G, "england")!), {attempt: true, from: "not-a-place"})).toBe("INVALID_MOVE");
        expect(G.pendingLandIntercept?.current?.power).toBe("england");
    });

    it("continues the move when the defender declines to intercept", () => {
        const G = game();
        prepare(G);
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();
        const current = G.pendingLandIntercept!.current!;
        const englandSeat = ownerOf(G, "england")!;

        expect(chooseLandIntercept(G, context([], englandSeat), {attempt: false, from: current.space})).toBeUndefined();

        expect(G.pendingLandIntercept).toBeUndefined();
        expect(G.spaces.amiens.land.france?.regular).toBe(2);
        expect(landCount(G.spaces.mons.land.england)).toBe(1);
    });

    it("moves the declared formation into the destination on a successful roll", () => {
        const G = game();
        prepare(G);
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();
        const current = G.pendingLandIntercept!.current!;
        const englandSeat = ownerOf(G, "england")!;

        expect(chooseLandIntercept(G, context([6, 6], englandSeat), {
            attempt: true, from: current.space, units: {regular: 1}, leaders: [],
        })).toBeUndefined();

        expect(G.pendingLandIntercept).toBeUndefined();
        expect(G.log.join("\n")).toContain("intercepts the move into Amiens");
        expect(G.spaces.mons.land.england).toBeUndefined();
        expect(G.interceptedThisImpulse?.spaces).toContain("mons");
    });

    it("keeps the intercepting stack in place when the roll fails", () => {
        const G = game();
        prepare(G);
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();
        const current = G.pendingLandIntercept!.current!;
        const englandSeat = ownerOf(G, "england")!;

        expect(chooseLandIntercept(G, context([1, 1], englandSeat), {
            attempt: true, from: current.space, units: {regular: 1}, leaders: [],
        })).toBeUndefined();

        expect(G.pendingLandIntercept).toBeUndefined();
        expect(G.log.join("\n")).not.toContain("intercepts the move");
        expect(landCount(G.spaces.mons.land.england)).toBe(1);
        expect(G.spaces.amiens.land.france?.regular).toBe(2);
    });
});
