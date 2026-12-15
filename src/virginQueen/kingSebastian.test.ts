import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (player = "1"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

describe("King Sebastian Dies! (card #82)", () => {
    it("brings Portugal in and fills its treasure row for the coming Winter", () => {
        const G = game();
        G.powers.spain.cards = ["vq-082"];
        G.portugueseTreasures = [];

        expect(playCard(G, context(), {cardId: "vq-082", asEvent: true})).toBeUndefined();

        expect(G.portugalEntered).toBe(true);
        expect(G.powers.england.influence.portugal).toBe(1);
        expect(G.powers.spain.influence.portugal).toBe(0);
        expect((G.portugueseTreasures ?? []).length).toBe(3);
    });
});
