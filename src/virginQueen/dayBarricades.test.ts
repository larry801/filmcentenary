import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {eventBranchChoice} from "./eventBranches";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Day of the Barricades (card #112)", () => {
    it("offers the choice to take or decline Paris", () => {
        const G = game();
        const choice = eventBranchChoice(G, "vq-112", "spain", 6);

        expect(choice?.branches.map((branch) => branch.id)).toEqual(["take", "decline"]);
    });

    it("seizes Paris when Spain controls two neighbors and Guise is nearby", () => {
        const G = game();
        G.powers.spain.cards = ["vq-112"];
        G.spaces.paris.control = "france";
        G.spaces.paris.land = {france: {regular: 2, merc: 0, cav: 0}};
        G.spaces.paris.leaders = ["henryIII"];
        G.leaders.henryIII = {id: "henryIII", location: "paris"};
        G.spaces.paris.siege = undefined;
        const neighbors = ["orleans", "rouen"];
        for (const id of neighbors) G.spaces[id].control = "spain";
        G.spaces.orleans.land.spain = {regular: 4, merc: 0, cav: 0};
        G.leaders.guise = {id: "guise", power: "spain", kind: "army", location: "orleans", command: 2};

        expect(playCard(G, context(), {cardId: "vq-112", asEvent: true})).toBeUndefined();

        expect(G.spaces.paris.control).toBe("spain");
        expect(G.spaces.paris.land.spain?.regular).toBe(4);
        expect(G.leaders.guise.location).toBe("paris");
        expect(G.removed).toContain("vq-112");
        expect(G.leaders.henryIII.location).not.toBe("paris");
        expect(G.spaces[G.leaders.henryIII.location].leaders).toContain("henryIII");
    });

    it("can decline to take Paris while still removing the event card", () => {
        const G = game();
        G.powers.spain.cards = ["vq-112"];
        G.spaces.paris.control = "france";
        G.spaces.paris.land = {france: {regular: 2, merc: 0, cav: 0}};
        G.spaces.paris.leaders = ["henryIII"];
        G.leaders.henryIII = {id: "henryIII", location: "paris"};
        const neighbors = ["orleans", "rouen"];
        for (const id of neighbors) G.spaces[id].control = "spain";
        G.spaces.orleans.land.spain = {regular: 4, merc: 0, cav: 0};
        G.leaders.guise = {id: "guise", power: "spain", kind: "army", location: "orleans", command: 2};

        expect(playCard(G, context(), {cardId: "vq-112", asEvent: true, target: "decline"})).toBeUndefined();

        expect(G.spaces.paris.control).toBe("france");
        expect(G.spaces.paris.land).toEqual({});
        expect(G.spaces.paris.leaders).toEqual([]);
        expect(G.leaders.guise.location).toBe("orleans");
        const location = G.leaders.henryIII.location;
        expect(location).not.toBe("paris");
        if (location !== "pool") expect(G.spaces[location].leaders).toContain("henryIII");
        expect(G.removed).toContain("vq-112");
    });

    it("does not count Walloon Guards toward the four regulars", () => {
        const G = game();
        G.powers.spain.cards = ["vq-112"];
        G.spaces.paris.control = "protestant";
        for (const id of ["paris", "orleans", "rouen"]) {
            G.spaces[id].land = {};
            G.spaces[id].siege = undefined;
        }
        const neighbors = ["orleans", "rouen"];
        for (const id of neighbors) G.spaces[id].control = "spain";
        G.spaces.paris.leaders = [];
        G.leaders.guise = {id: "guise", power: "spain", kind: "army", location: "orleans", command: 2};
        G.spaces.orleans.leaders = ["guise"];
        G.spaces.paris.land.spain = {regular: 4, merc: 0, cav: 0, walloon: 4};

        expect(playCard(G, context(), {cardId: "vq-112", asEvent: true, target: "take"})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-112");

        G.spaces.paris.land.spain = {regular: 4, merc: 0, cav: 0, walloon: 0};
        expect(playCard(G, context(), {cardId: "vq-112", asEvent: true, target: "take"})).toBeUndefined();
        expect(G.spaces.paris.control).toBe("spain");
    });
});
