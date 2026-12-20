import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseBlackQueen, playCard} from "./moves";
import {setupGame} from "./util";

const context = (player = "3"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("The Black Queen, option 3 (card #80)", () => {
    it("takes a random card from the target", () => {
        const G = game();
        G.powers.france.cards = ["vq-080"];
        G.powers.spain.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "spain"})).toBeUndefined();

        expect(G.powers.spain.cards).toHaveLength(0);
        expect(G.powers.france.cards).toContain("vq-020");
    });

    it("can run a free intelligence action", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.powers.france.cp = 0;

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "spy:spain"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("sends a spy against 西班牙");
        expect(G.powers.france.cp).toBe(0);
    });

    it("can launch a free assassination in France", () => {
        const G = game();
        G.powers.france.cards = ["vq-080"];
        G.powers.france.cp = 0;
        G.year = 3;
        G.leaders.alba = {id: "alba", location: "paris"};
        G.spaces.paris.leaders = ["alba"];

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "assassinate:alba"})).toBeUndefined();

        expect(G.powers.france.cp).toBe(0);
        expect(G.assassinationUsed).toContain("france");
        expect(G.log.join("\n")).toContain("The Black Queen sends an agent");
    });

    it("can send agents and draw a card", () => {
        const G = game();
        G.powers.france.cards = ["vq-080"];
        const hand = G.powers.france.cards.length;

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "agents"})).toBeUndefined();

        expect(G.powers.france.cards).toHaveLength(hand);
        expect(G.log.join("\n")).toContain("sends two agents");
    });

    it("can draw two instead of taking the target's card", () => {
        const G = game();
        G.powers.france.cards = ["vq-080"];
        G.powers.spain.cards = ["vq-020"];
        const hand = G.powers.france.cards.length;

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "spain:draw"})).toBeUndefined();

        expect(G.powers.spain.cards).toContain("vq-020");
        expect(G.powers.france.cards).toHaveLength(hand - 1 + 2);
    });

    it("draws two when the target has no card", () => {
        const G = game();
        G.powers.france.cards = ["vq-080"];
        G.powers.spain.cards = [];
        const hand = G.powers.france.cards.length;

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "spain"})).toBeUndefined();

        expect(G.powers.france.cards).toHaveLength(hand - 1 + 2);
    });

    it("inspects the target hand and waits for France to choose take or draw", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.powers.spain.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "inspect:spain"})).toBeUndefined();
        expect(G.pendingBlackQueen).toEqual({power: "france", target: "spain"});
        expect(G.espionage?.inspections.find((entry) => entry.viewer === "france" && entry.target === "spain")?.cards)
            .toEqual(["vq-020"]);
        expect(chooseBlackQueen(G, context("1"), {choice: "take"})).toBe("INVALID_MOVE");
        expect(chooseBlackQueen(G, context(), {choice: "bogus"})).toBe("INVALID_MOVE");

        expect(chooseBlackQueen(G, context(), {choice: "take"})).toBeUndefined();
        expect(G.pendingBlackQueen).toBeUndefined();
        expect(G.powers.france.cards).toContain("vq-020");
        expect(G.powers.spain.cards).toEqual([]);
    });

    it("can choose to draw two cards after inspecting", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.powers.spain.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "inspect:spain"});
        const hand = G.powers.france.cards.length;

        expect(chooseBlackQueen(G, context(), {choice: "draw"})).toBeUndefined();

        expect(G.powers.france.cards).toHaveLength(hand + 2);
        expect(G.powers.spain.cards).toEqual(["vq-020"]);
    });

    it("rejects planting or spying before espionage is available", () => {
        const G = game();
        G.year = 2;
        G.powers.france.cards = ["vq-080"];

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "plant:spain"})).toBe("INVALID_MOVE");
        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "spy:spain"})).toBe("INVALID_MOVE");
        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "agents"})).toBeUndefined();
    });

    it("sends the two operatives to the destinations the player names", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.powers.france.cp = 0;
        G.informants = [];

        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "agents:england:spain"})).toBeUndefined();

        const placed = G.informants.filter((info) => info.owner === "france").map((info) => info.target);
        expect(placed).toEqual(["england", "spain"]);
        expect(G.log.join("\n")).toContain("The Black Queen sends two agents and draws a card.");
    });

    it("rejects a repeated destination or one outside the legal list", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.informants = [];

        // Two operatives may not go to the same power (rule 19.2).
        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "agents:england:england"}))
            .toBe("INVALID_MOVE");
        // France is the acting power, so it cannot receive its own operative.
        expect(playCard(G, context(), {cardId: "vq-080", asEvent: true, target: "agents:france:spain"}))
            .toBe("INVALID_MOVE");
    });

});
