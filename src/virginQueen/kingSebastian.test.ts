import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {dealYear, setupGame} from "./util";

const context = (player = "1", phase = "action"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

describe("King Sebastian Dies! (card #82)", () => {
    it("brings Portugal in; the 3 Portuguese boxes come from each Card Draw (rule 6.3)", () => {
        const G = game();
        G.powers.spain.cards = ["vq-082"];
        G.portugueseTreasures = [];

        expect(playCard(G, context(), {cardId: "vq-082", asEvent: true})).toBeUndefined();

        expect(G.portugalEntered).toBe(true);
        expect(G.powers.england.influence.portugal).toBe(1);
        expect(G.powers.spain.influence.portugal).toBe(0);
        // Rule 6.3 fills the row unconditionally, so the event itself does not.
        expect(G.portugueseTreasures).toEqual([]);
        dealYear(G, context("0", "cardDraw"));
        expect(G.portugueseTreasures).toHaveLength(3);
    });

    it("keeps the rows full even before Portugal has entered play", () => {
        const G = game();
        expect(G.portugalEntered).not.toBe(true);
        dealYear(G, context("0", "cardDraw"));
        // Scenario Book: the 3 boxes are dealt on Turn 3, before #82 can occur.
        expect(G.portugueseTreasures).toHaveLength(3);
    });
});
