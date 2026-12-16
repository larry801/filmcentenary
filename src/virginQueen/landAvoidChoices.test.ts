import {Ctx} from "boardgame.io";
import {VQGame, landCount} from "./constant/general";
import {chooseLandAvoid, moveLand} from "./moves";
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
    G.spaces.amiens.land = {england: {regular: 2, merc: 0, cav: 0}};
    G.spaces.amiens.unrest = false;
    G.spaces.mons.control = "england";
    G.spaces.mons.land = {};
    G.spaces.mons.unrest = false;
    G.spaces.paris.land.france = {regular: 2, merc: 0, cav: 0};
    G.powers.france.cp = 2;
};

describe("rule 13.3 interactive land avoid battle", () => {
    it("pauses for the defending owner to choose destination and units before rolling", () => {
        const G = game();
        prepare(G);
        const ctx = context();
        expect(moveLand(G, ctx, {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(G.pendingLandAvoid).toMatchObject({active: "france", space: "amiens", owner: "england", major: "england"});
        expect(G.pendingLandAvoid?.destinations).toContain("mons");
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({value: {[ownerOf(G, "england")!]: "landAvoidChoice"}});
        expect(G.log.join("\n")).not.toContain("avoid-battle at Amiens");

        // Wrong seat and illegal destination are rejected without changing the pending window.
        expect(chooseLandAvoid(G, context([], "3"), {attempt: true, destination: "mons"})).toBe("INVALID_MOVE");
        expect(chooseLandAvoid(G, context([], "2"), {attempt: true, destination: "not-a-place"})).toBe("INVALID_MOVE");
        expect(G.pendingLandAvoid?.owner).toBe("england");

        expect(chooseLandAvoid(G, context([6, 6], "2"), {
            attempt: true, destination: "mons", units: {regular: 2}, leaders: [],
        })).toBeUndefined();

        expect(G.pendingLandAvoid).toBeUndefined();
        expect(landCount(G.spaces.amiens.land.england)).toBe(0);
        expect(landCount(G.spaces.mons.land.england)).toBe(2);
        expect(landCount(G.spaces.amiens.land.france)).toBe(2);
    });

    it("allows choosing only part of the defending units", () => {
        const G = game();
        prepare(G);
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(chooseLandAvoid(G, context([6, 6], "2"), {
            attempt: true, destination: "mons", units: {regular: 1}, leaders: [],
        })).toBeUndefined();

        expect(G.pendingLandAvoid).toBeUndefined();
        expect(landCount(G.spaces.mons.land.england)).toBe(1);
        expect(landCount(G.spaces.amiens.land.england)).toBe(1);
    });

    it("uses only the chosen leaders' best battle rating in the avoid roll", () => {
        const G = game();
        prepare(G);
        for (const space of Object.values(G.spaces)) space.leaders = space.leaders.filter((id) => id !== "leicester");
        G.spaces.amiens.leaders.push("leicester");
        G.leaders.leicester.location = "amiens";
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(chooseLandAvoid(G, context([4, 4], "2"), {
            attempt: true, destination: "mons", units: {regular: 2}, leaders: ["leicester"],
        })).toBeUndefined();

        // 4 + 4 + Leicester's battle rating 1 = 9: a success the bare dice could not reach.
        expect(G.log.join("\n")).toContain("avoid-battle at Amiens: [4,4] + 1 = 9");
        expect(landCount(G.spaces.mons.land.england)).toBe(2);
        expect(G.spaces.mons.leaders).toContain("leicester");
    });

    it("rejects selecting more units than the stack and accepts declining", () => {
        const G = game();
        prepare(G);
        expect(moveLand(G, context(), {from: "paris", to: "amiens", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(chooseLandAvoid(G, context([], "2"), {
            attempt: true, destination: "mons", units: {regular: 3}, leaders: [],
        })).toBe("INVALID_MOVE");
        expect(chooseLandAvoid(G, context([], "2"), {attempt: false})).toBeUndefined();
        expect(G.pendingLandAvoid).toBeUndefined();
        expect(G.log.join("\n")).not.toContain("avoid-battle at Amiens");
    });
});
