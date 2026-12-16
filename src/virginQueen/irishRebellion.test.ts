import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseIrishLoss, chooseRebelMove, playCard} from "./moves";
import {irishRebelMoveTargets, setupGame} from "./util";
import {LAND_NEIGHBORS} from "./mapData";
import {ownerOf} from "./ownership";

const events = () => ({setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()});

const context = (ev = events()): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "diplomacy",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
    events: ev,
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "diplomacy"} as Ctx);

describe("Irish Rebellion (card #57)", () => {
    it("halves the combined Dublin+Kinsale garrisons and lets England choose the losses", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-057")) G.powers.spain.cards.push("vq-057");
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "ireland");
        for (const power of ["ottoman", "spain", "england", "france", "hre", "protestant"] as const) {
            G.powers[power].influence.ireland = 0;
        }
        G.powers.spain.influence.ireland = 9;
        G.spaces.dublin.land.england = {regular: 4, merc: 2, cav: 0};
        G.spaces.kinsale.land.england = {regular: 1, merc: 0, cav: 0};
        G.spaces.ulster.land = {england: {regular: 2, merc: 0, cav: 0}};
        G.spaces.ulster.control = "england";

        const ev = events();
        expect(playCard(G, context(ev), {cardId: "vq-057", asEvent: true})).toBeUndefined();

        expect(G.powers.spain.alliedMinors).toContain("ireland");
        // (4 + 1) regulars -> 2 removed; (2 + 0) mercenaries -> 1 removed.
        expect(G.pendingIrishLoss).toEqual({power: "england", regular: 2, merc: 1});
        expect(G.pendingRebelMove).toBeUndefined();
        const englandSeat = ownerOf(G, "england")!;
        const englandCtx = {...context(ev), playerID: englandSeat} as unknown as Ctx;
        expect(chooseIrishLoss(G, englandCtx, {space: "dublin", kind: "regular"})).toBeUndefined();
        expect(chooseIrishLoss(G, englandCtx, {space: "kinsale", kind: "regular"})).toBeUndefined();
        expect(chooseIrishLoss(G, englandCtx, {space: "dublin", kind: "merc"})).toBeUndefined();

        expect(G.pendingIrishLoss).toBeUndefined();
        expect(G.spaces.dublin.land.england).toMatchObject({regular: 3, merc: 1});
        expect(G.spaces.kinsale.land.england).toBeUndefined();
        expect(G.spaces.ulster.land.england).toBeUndefined();
        expect(G.spaces.ulster.land.ireland?.regular).toBe(3);
        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
        expect(ev.setActivePlayers).toHaveBeenCalled();
    });

    it("halves the combined total, not each space separately", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-057")) G.powers.spain.cards.push("vq-057");
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "ireland");
        for (const power of ["ottoman", "spain", "england", "france", "hre", "protestant"] as const) {
            G.powers[power].influence.ireland = 0;
        }
        G.powers.spain.influence.ireland = 9;
        G.spaces.dublin.land.england = {regular: 1, merc: 1, cav: 0};
        G.spaces.kinsale.land.england = {regular: 1, merc: 0, cav: 0};
        G.spaces.ulster.land = {};

        expect(playCard(G, context(), {cardId: "vq-057", asEvent: true})).toBeUndefined();

        // 1 + 1 regulars -> floor(2/2) = 1, not one per space.  The single
        // mercenary also yields floor(1/2) = 0.
        expect(G.pendingIrishLoss).toEqual({power: "england", regular: 1, merc: 0});
    });

    it("sets pendingRebelMove after placing rebels", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-057")) G.powers.spain.cards.push("vq-057");
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "ireland");
        for (const power of ["ottoman", "spain", "england", "france", "hre", "protestant"] as const) {
            G.powers[power].influence.ireland = 0;
        }
        G.powers.spain.influence.ireland = 9;
        G.spaces.ulster.land = {};
        G.spaces.ulster.control = "england";

        const ev = events();
        expect(playCard(G, context(ev), {cardId: "vq-057", asEvent: true})).toBeUndefined();

        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
        expect(ev.setActivePlayers).toHaveBeenCalled();
    });

    it("chooseRebelMove moves rebels to adjacent space", () => {
        const G = game();
        G.powers.spain.alliedMinors.push("ireland");
        G.spaces.ulster.land.ireland = {regular: 3, merc: 0, cav: 0};
        // The free move must be permissible with Dublin's controller.
        G.spaces.dublin.control = "england";
        G.powers.spain.wars = [...new Set([...G.powers.spain.wars, "england"])];
        const dublinBefore = G.spaces.dublin.land.ireland?.regular ?? 0;
        G.pendingRebelMove = {power: "spain", space: "ulster", minor: "ireland"};

        const ev = events();
        const ctx = {...context(ev), playerID: "1"} as unknown as Ctx;
        expect(chooseRebelMove(G, ctx, {to: "dublin"})).toBeUndefined();

        expect(G.spaces.dublin.land.ireland?.regular).toBe(dublinBefore + 3);
        expect(G.spaces.ulster.land.ireland?.regular).toBe(0);
        expect(G.pendingRebelMove).toBeUndefined();
        expect(ev.endStage).toHaveBeenCalled();
    });

    it("restricts the free move to Dublin and requires a permissible destination", () => {
        const G = game();
        G.powers.spain.alliedMinors.push("ireland");
        G.spaces.ulster.land.ireland = {regular: 3, merc: 0, cav: 0};
        G.spaces.dublin.control = "england";
        G.powers.spain.wars = G.powers.spain.wars.filter((power) => power !== "england");
        G.powers.england.wars = G.powers.england.wars.filter((power) => power !== "spain");
        G.pendingRebelMove = {power: "spain", space: "ulster", minor: "ireland"};
        const ctx = {...context(), playerID: "1"} as unknown as Ctx;

        expect(irishRebelMoveTargets(G)).toEqual([]);
        expect(chooseRebelMove(G, ctx, {to: "dublin"})).toBe("INVALID_MOVE");

        G.powers.spain.wars.push("england");
        expect(irishRebelMoveTargets(G)).toEqual(["dublin"]);
        const otherNeighbor = LAND_NEIGHBORS.ulster.map((neighbor) => neighbor.id)
            .find((id) => id !== "dublin");
        if (otherNeighbor !== undefined) {
            expect(chooseRebelMove(G, ctx, {to: otherNeighbor})).toBe("INVALID_MOVE");
        }
    });

    it("chooseRebelMove decline leaves rebels in place", () => {
        const G = game();
        G.powers.spain.alliedMinors.push("ireland");
        G.spaces.ulster.land.ireland = {regular: 3, merc: 0, cav: 0};
        G.pendingRebelMove = {power: "spain", space: "ulster", minor: "ireland"};

        const ev = events();
        const ctx = {...context(ev), playerID: "1"} as unknown as Ctx;
        expect(chooseRebelMove(G, ctx, {to: "decline"})).toBeUndefined();

        expect(G.spaces.ulster.land.ireland?.regular).toBe(3);
        expect(G.pendingRebelMove).toBeUndefined();
        expect(ev.endStage).toHaveBeenCalled();
    });

    it("chooseRebelMove rejects non-adjacent space", () => {
        const G = game();
        G.powers.spain.alliedMinors.push("ireland");
        G.spaces.ulster.land.ireland = {regular: 3, merc: 0, cav: 0};
        G.pendingRebelMove = {power: "spain", space: "ulster", minor: "ireland"};

        const ev = events();
        const ctx = {...context(ev), playerID: "1"} as unknown as Ctx;
        // London is not adjacent to Ulster
        expect(chooseRebelMove(G, ctx, {to: "london"})).toBeDefined();
        expect(G.pendingRebelMove).toBeDefined();
    });

    it("chooseRebelMove rejects wrong player", () => {
        const G = game();
        G.powers.spain.alliedMinors.push("ireland");
        G.spaces.ulster.land.ireland = {regular: 3, merc: 0, cav: 0};
        G.pendingRebelMove = {power: "spain", space: "ulster", minor: "ireland"};

        const ev = events();
        // playerID "0" does not own Spain (seat "1")
        const ctx = {...context(ev), playerID: "0"} as unknown as Ctx;
        expect(chooseRebelMove(G, ctx, {to: "dublin"})).toBeDefined();
        expect(G.pendingRebelMove).toBeDefined();
    });
});
