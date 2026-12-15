import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {cardById} from "./constant/cards";
import {chooseNostradamusKeep, playCard} from "./moves";
import {setupGame} from "./util";

const context = (playerID = "3"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Nostradamus' Prophecies (card #63)", () => {
    it("lets the executing player choose which drawn card to keep", () => {
        const G = game();
        G.powers.france.cards = ["vq-063"];
        G.deck = ["vq-020", "vq-021", "vq-022", "vq-023"];
        const drawn = G.deck.slice();
        const lowest = drawn.slice().sort((a, b) => (cardById(a).cp ?? 0) - (cardById(b).cp ?? 0))[0];

        expect(playCard(G, context(), {cardId: "vq-063", asEvent: true})).toBeUndefined();

        expect(G.pendingNostradamus?.drawn).toEqual(drawn);
        expect(G.deck).toEqual([]);
        expect(G.powers.france.cards).toEqual(expect.arrayContaining(drawn));

        // Another seat and a card that was not drawn are refused without
        // clearing the pending choice.
        expect(chooseNostradamusKeep(G, context("1"), {cardId: lowest})).toBe("INVALID_MOVE");
        expect(chooseNostradamusKeep(G, context(), {cardId: "vq-063"})).toBe("INVALID_MOVE");
        expect(G.pendingNostradamus).toBeDefined();

        expect(chooseNostradamusKeep(G, context(), {cardId: lowest})).toBeUndefined();

        expect(G.pendingNostradamus).toBeUndefined();
        expect(G.powers.france.cards).toContain(lowest);
        for (const card of drawn.filter((id) => id !== lowest)) {
            expect(G.powers.france.cards).not.toContain(card);
            expect(G.deck).toContain(card);
        }
        expect(G.log.some((line) => line.startsWith("Nostradamus' Prophecies:") &&
            line.includes("keeps") && line.includes(cardById(lowest).name))).toBe(true);
        expect(G.removed).toContain("vq-063");
    });

    it("draws eight cards for France and four for the other powers", () => {
        const f = game();
        f.powers.france.cards = ["vq-063"];
        f.deck = ["vq-020", "vq-021", "vq-022", "vq-023", "vq-024", "vq-025", "vq-026", "vq-027", "vq-028"];
        expect(playCard(f, context(), {cardId: "vq-063", asEvent: true})).toBeUndefined();
        expect(f.pendingNostradamus?.drawn).toHaveLength(8);

        const s = game();
        s.powers.spain.cards = ["vq-063"];
        s.deck = ["vq-020", "vq-021", "vq-022", "vq-023", "vq-024"];
        expect(playCard(s, context("1"), {cardId: "vq-063", asEvent: true})).toBeUndefined();
        expect(s.pendingNostradamus?.drawn).toHaveLength(4);
    });
});
