import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseCardEvent, playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Border Reivers (card #41)", () => {
    it("takes a card from another border power", () => {
        const G = game();
        G.powers.england.cards = ["vq-041"];
        G.spaces.york.control = "england";
        G.spaces.edinburgh.control = "france";
        G.powers.france.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-041", asEvent: true, target: "france"})).toBeUndefined();

        expect(G.powers.france.cards).toHaveLength(0);
        expect(G.powers.england.cards).toContain("vq-020");
    });

    it("counts Carlisle and Berwick as border spaces", () => {
        const G = game();
        G.powers.england.cards = ["vq-041"];
        G.powers.france.cards = ["vq-020"];
        G.spaces.york.control = "hre";
        G.spaces.carlisle.control = "france";
        G.spaces.berwick.control = "england";
        for (const id of ["edinburgh", "stirling", "perth", "glasgow", "perth"]) G.spaces[id].control = "independent";

        expect(playCard(G, context(), {cardId: "vq-041", asEvent: true, target: "france"})).toBeUndefined();

        expect(G.powers.france.cards).toHaveLength(0);
        expect(G.powers.england.cards).toContain("vq-020");
    });

    it("may be played in response after Mary Queen of Scots adds influence to Scotland", () => {
        const G = game();
        G.powers.france.cards = ["vq-089"];
        G.powers.england.cards = ["vq-041"];
        G.powers.england.influence.scotland = 0;
        G.powers.france.influence.scotland = 0;
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "scotland");
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        if (mary !== undefined) mary.alive = true;
        else G.royals.push({id: "maryScots", name: "Mary", power: "france", gender: "female", alive: true, married: false});

        const france = {...context(), currentPlayer: "3", playerID: "3"} as Ctx;
        expect(playCard(G, france, {cardId: "vq-089", asEvent: true})).toBeUndefined();
        expect(G.pendingCardEvent?.kind).toBe("borderReivers");
        expect(G.pendingCardEvent?.responding).toBe("england");
        expect(G.minorDiplomacyResolved).not.toContain("scotland");

        expect(chooseCardEvent(G, {...context(), currentPlayer: "2", playerID: "2"} as Ctx, {choice: "scotland"})).toBeUndefined();

        expect(G.powers.england.influence.scotland).toBe(4);
        expect(G.pendingCardEvent).toBeUndefined();
        expect(G.minorDiplomacyResolved).toContain("scotland");
    });

    it("adds four Scottish influence without a target", () => {
        const G = game();
        G.powers.england.cards = ["vq-041"];
        G.powers.england.influence.scotland = 0;

        expect(playCard(G, context(), {cardId: "vq-041", asEvent: true})).toBeUndefined();

        expect(G.powers.england.influence.scotland).toBe(4);
    });

    it("never randomly takes Selim II from the Ottoman hand", () => {
        const G = game();
        G.powers.england.cards = ["vq-041"];
        G.spaces.york.control = "england";
        G.spaces.edinburgh.control = "ottoman";
        G.powers.ottoman.cards = ["vq-006", "vq-020"];

        expect(playCard(G, context(), {cardId: "vq-041", asEvent: true, target: "ottoman"})).toBeUndefined();

        expect(G.powers.ottoman.cards).toEqual(["vq-006"]);
        expect(G.powers.england.cards).toContain("vq-020");
        expect(G.powers.england.cards).not.toContain("vq-006");
    });
});
