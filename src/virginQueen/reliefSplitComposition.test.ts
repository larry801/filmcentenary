import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseReliefSplit, setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "3",
    playerID: "3",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

describe("rule 15.2 relief split composition", () => {
    it("lets the player choose which unit types stay inside", () => {
        const G = game();
        G.spaces.rouen.siege = undefined;
        G.spaces.rouen.land.france = {regular: 2, merc: 2, cav: 1};
        G.spaces.paris.land.france = {regular: 0, merc: 0, cav: 0};
        G.spaces.rouen.leaders = [];
        G.pendingReliefSplit = {space: "rouen", from: "paris", power: "france", keepLimit: 3, pUnits: 5};

        expect(chooseReliefSplit(G, context(), {
            keep: 3, keepUnits: {regular: 1, merc: 1, cav: 1},
        })).toBeUndefined();

        expect(G.pendingReliefSplit).toBeUndefined();
        expect(G.spaces.rouen.land.france).toEqual({regular: 1, merc: 1, cav: 1});
        expect(G.spaces.paris.land.france).toEqual({regular: 1, merc: 1, cav: 0});
    });

    it("rejects a composition beyond keepLimit or the available units", () => {
        const G = game();
        G.spaces.rouen.siege = undefined;
        G.spaces.rouen.land.france = {regular: 2, merc: 2, cav: 1};
        G.spaces.rouen.leaders = [];
        G.pendingReliefSplit = {space: "rouen", from: "paris", power: "france", keepLimit: 2, pUnits: 5};

        expect(chooseReliefSplit(G, context(), {
            keep: 3, keepUnits: {regular: 1, merc: 1, cav: 1},
        })).toBe("INVALID_MOVE");
        expect(chooseReliefSplit(G, context(), {
            keep: 2, keepUnits: {regular: 2, merc: 1, cav: 0},
        })).toBe("INVALID_MOVE");
        expect(chooseReliefSplit(G, context(), {
            keep: 2, keepUnits: {regular: 3, merc: 0, cav: 0},
        })).toBe("INVALID_MOVE");
        expect(G.pendingReliefSplit).toBeDefined();

        expect(chooseReliefSplit(G, context(), {
            keep: 2, keepUnits: {regular: 0, merc: 2, cav: 0},
        })).toBeUndefined();
        expect(G.spaces.rouen.land.france).toEqual({regular: 0, merc: 2, cav: 0});
    });

    it("still supports the original count-only call", () => {
        const G = game();
        G.spaces.rouen.siege = undefined;
        G.spaces.rouen.land.france = {regular: 1, merc: 2, cav: 1};
        G.spaces.paris.land.france = {regular: 0, merc: 0, cav: 0};
        G.spaces.rouen.leaders = [];
        G.pendingReliefSplit = {space: "rouen", from: "paris", power: "france", keepLimit: 2, pUnits: 4};

        expect(chooseReliefSplit(G, context(), {keep: 2})).toBeUndefined();
        // Legacy order: mercenaries leave first.
        expect(G.spaces.rouen.land.france).toEqual({regular: 1, merc: 0, cav: 1});
        expect(G.spaces.paris.land.france).toEqual({regular: 0, merc: 2, cav: 0});
    });
});
