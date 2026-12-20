import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "0",
    playerID: "0",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Sultana Safiye, option 1 (card #98)", () => {
    it("can choose which card the Ottoman gives", () => {
        const G = game();
        G.powers.ottoman.ruler = "muradIII";
        G.powers.ottoman.cards = ["vq-098", "vq-020", "vq-021"];
        G.powers.england.cards = ["vq-022"];

        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england:vq-022:vq-021"})).toBeUndefined();

        expect(G.powers.england.cards).toContain("vq-021");
        expect(G.powers.ottoman.cards).toContain("vq-022");
        expect(G.powers.ottoman.cards).toContain("vq-020");
    });

    it("can require a specific card from the target", () => {
        const G = game();
        G.powers.ottoman.ruler = "muradIII";
        G.powers.ottoman.cards = ["vq-098", "vq-020"];
        G.powers.england.cards = ["vq-021", "vq-022"];

        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england:vq-022"})).toBeUndefined();

        expect(G.powers.england.cards).toContain("vq-020");
        expect(G.powers.ottoman.cards).toContain("vq-022");
    });

    it("can take the Venice influence option", () => {
        const G = game();
        G.powers.france.cards = ["vq-098"];
        G.powers.france.influence.venice = 0;
        const franceContext = {...context(), currentPlayer: "3", playerID: "3"} as Ctx;

        expect(playCard(G, franceContext, {cardId: "vq-098", asEvent: true, target: "venice"})).toBeUndefined();

        expect(G.powers.france.influence.venice).toBe(2);
        expect(G.minorDiplomacyResolved).toContain("venice");
    });

    it("exchanges a card with another power and draws for England/France", () => {
        const G = game();
        G.powers.ottoman.ruler = "muradIII";
        G.powers.ottoman.cards = ["vq-098", "vq-020"];
        G.powers.england.cards = ["vq-021"];

        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england"})).toBeUndefined();

        expect(G.powers.england.cards).toContain("vq-020");
        expect(G.powers.ottoman.cards).toContain("vq-021");
        expect(G.powers.ottoman.cards).toHaveLength(2);
    });

    it("rejects illegal Ottoman plays without consuming the card", () => {
        const G = game();
        G.powers.ottoman.ruler = "selimII";
        G.powers.ottoman.cards = ["vq-098", "vq-020"];
        G.powers.england.cards = ["vq-021"];

        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england"})).toBe("INVALID_MOVE");

        expect(G.powers.ottoman.cards).toContain("vq-098");
        expect(G.powers.england.cards).toContain("vq-021");

        const G2 = game();
        G2.powers.ottoman.ruler = "muradIII";
        G2.powers.ottoman.cards = ["vq-098", "vq-020"];
        G2.powers.england.cards = ["vq-021"];
        G2.minorDiplomacyResolved.push("venice");
        const franceContext = {...context(), currentPlayer: "3", playerID: "3"} as Ctx;
        expect(playCard(G2, franceContext, {cardId: "vq-098", asEvent: true, target: "venice"})).toBe("INVALID_MOVE");
        expect(G2.powers.ottoman.cards).toContain("vq-098");
    });

    it("never exchanges Selim II away or takes it from the target", () => {
        const G = game();
        G.powers.ottoman.ruler = "muradIII";
        G.powers.ottoman.cards = ["vq-098", "vq-006", "vq-020"];
        G.powers.england.cards = ["vq-022"];

        // Trying to hand over Selim II is rejected.
        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england:vq-022:vq-006"})).toBe("INVALID_MOVE");
        expect(G.powers.ottoman.cards).toContain("vq-006");
        expect(G.powers.england.cards).toEqual(["vq-022"]);

        // The automatic exchange skips Selim II on both sides.
        expect(playCard(G, context(), {cardId: "vq-098", asEvent: true, target: "england"})).toBeUndefined();
        expect(G.powers.ottoman.cards).toContain("vq-006");
        expect(G.powers.ottoman.cards).toContain("vq-022");
        expect(G.powers.england.cards).toContain("vq-020");
        expect(G.powers.england.cards).not.toContain("vq-006");
    });
});
