import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {LAND_NEIGHBORS, SPACES} from "./mapData";
import {chooseFieldRetreat} from "./moves";
import {ownerOf} from "./ownership";
import {applyFieldRetreat, fieldBattle, isFortifiedSpace, setupGame} from "./util";

const context = (values: number[] = [], playerID = "2"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const plainContext = (playerID = "2", values: number[] = []): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

const prepare = (G: VQGame, space: string): {from: string; destination: string} => {
    const neighbors = LAND_NEIGHBORS[space].map((neighbor) => neighbor.id);
    const from = neighbors[0];
    const destination = neighbors[1];
    G.spaces[space].control = "england";
    G.spaces[space].land = {
        spain: {regular: 1, merc: 0, cav: 0},
        england: {regular: 2, merc: 0, cav: 0},
    };
    G.spaces[space].leaders = [];
    G.spaces[space].siege = undefined;
    G.spaces[space].unrest = false;
    G.spaces[from].control = "spain";
    G.spaces[from].land = {};
    G.spaces[from].leaders = [];
    G.spaces[from].unrest = false;
    G.spaces[from].siege = undefined;
    G.spaces[destination].control = "england";
    G.spaces[destination].land = {};
    G.spaces[destination].leaders = [];
    G.spaces[destination].unrest = false;
    G.spaces[destination].siege = undefined;
    return {from, destination};
};

describe("interactive rule 14.1 field-battle retreat", () => {
    it("pauses for the defender's retreat choice and applies the chosen destination", () => {
        const G = game();
        const space = SPACES.find((def) => def.area === "england" && !isFortifiedSpace(G, def.id) &&
            LAND_NEIGHBORS[def.id].length >= 2)!.id;
        const {from, destination} = prepare(G, space);
        fieldBattle(G, context([5, 1, 1, 1]), space, "spain", ["england"], from);

        expect(G.pendingFieldRetreat).toMatchObject({
            space, from, defenderMajor: "england", canWithdraw: false, destinations: expect.arrayContaining([destination]),
        });
        expect(G.spaces[space].land.england).toEqual({regular: 1, merc: 0, cav: 0});

        // Wrong seat and an illegal destination are rejected.
        expect(chooseFieldRetreat(G, plainContext("1"), {destination})).toBe("INVALID_MOVE");
        expect(chooseFieldRetreat(G, context([], ownerOf(G, "england")!), {destination: from})).toBe("INVALID_MOVE");

        expect(chooseFieldRetreat(G, plainContext(ownerOf(G, "england")!), {destination})).toBeUndefined();
        expect(G.pendingFieldRetreat).toBeUndefined();
        expect(G.spaces[space].land.england).toBeUndefined();
        expect(G.spaces[destination].land.england).toEqual({regular: 1, merc: 0, cav: 0});
    });

    it("lets the defender choose which units withdraw inside a fortification and where the rest retreat", () => {
        const G = game();
        const space = "london";
        const next = LAND_NEIGHBORS[space].map((neighbor) => neighbor.id);
        const from = next[0];
        const destination = next[1];
        G.spaces[space].control = "england";
        G.spaces[space].land = {
            spain: {regular: 5, merc: 0, cav: 0},
            england: {regular: 4, merc: 1, cav: 1},
        };
        G.spaces[space].leaders = [];
        G.spaces[space].siege = undefined;
        G.spaces[space].unrest = false;
        G.spaces[from].control = "spain";
        G.spaces[from].land = {};
        G.spaces[from].leaders = [];
        G.spaces[destination].control = "england";
        G.spaces[destination].land = {};
        G.spaces[destination].leaders = [];
        G.spaces[destination].unrest = false;
        G.spaces[destination].siege = undefined;
        expect(isFortifiedSpace(G, space)).toBe(true);

        // Spain rolls one hit; England (4 + 1 + 1 + defender bonus = 7 dice) rolls none.
        fieldBattle(G, context([6, 1, 1, 1, 1, 1, 1, 1]), space, "spain", ["england"], from);
        expect(G.pendingFieldRetreat?.canWithdraw).toBe(true);

        const seat = ownerOf(G, "england")!;
        // Six defenders remain after the hit? 4+1+1 = 6, one casualty -> 5 left.
        const before = {...G.spaces[space].land.england};
        expect(Object.values(before).reduce((a, b) => a + b, 0)).toBe(5);
        // More than four units may not withdraw inside.
        expect(chooseFieldRetreat(G, plainContext(seat), {
            destination, keep: {regular: 4, merc: 1, cav: 1},
        })).toBe("INVALID_MOVE");

        expect(chooseFieldRetreat(G, plainContext(seat), {
            destination, keep: {regular: 1, merc: 0, cav: 0},
        })).toBeUndefined();
        expect(G.pendingFieldRetreat).toBeUndefined();
        expect(G.spaces[space].land.england.regular).toBe(1);
        for (const kind of ["regular", "merc", "cav"] as const) delete G.spaces[space].land.england[kind];
        const moved = G.spaces[destination].land.england!;
        expect(moved.regular + moved.merc + moved.cav).toBe(4);
        expect(G.spaces[space].siege).toBeDefined();
    });

    it("keeps the automatic first-legal-retreat behaviour for headless callers", () => {
        const G = game();
        const space = SPACES.find((def) => def.area === "england" && !isFortifiedSpace(G, def.id) &&
            LAND_NEIGHBORS[def.id].length >= 2)!.id;
        const {from, destination} = prepare(G, space);
        fieldBattle(G, plainContext("2", [5, 1, 1, 1]), space, "spain", ["england"], from);

        expect(G.pendingFieldRetreat).toBeUndefined();
        expect(G.spaces[space].land.england).toBeUndefined();
        expect(G.spaces[destination].land.england).toEqual({regular: 1, merc: 0, cav: 0});
    });

    it("applyFieldRetreat resolves a pending state with the default composition", () => {
        const G = game();
        const space = SPACES.find((def) => def.area === "england" && !isFortifiedSpace(G, def.id) &&
            LAND_NEIGHBORS[def.id].length >= 2)!.id;
        const {from, destination} = prepare(G, space);
        fieldBattle(G, context([5, 1, 1, 1]), space, "spain", ["england"], from);
        expect(applyFieldRetreat(G, {destination})).toBe(true);
        expect(G.pendingFieldRetreat).toBeUndefined();
    });
});
