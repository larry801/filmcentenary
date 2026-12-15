import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (player = "3", die = 6): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => die, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (player = "3", die = 6): VQGame => setupGame({...context(player, die), phase: "action"} as Ctx);

describe("VQ card audit batch 3", () => {
    it("#97 St. Bartholomew's Day Massacre lets the Protestant decline the +1 Card marker", () => {
        const G = game("3");
        G.powers.france.cards = ["vq-097"];

        expect(playCard(G, context("3"), {cardId: "vq-097", asEvent: true, target: "decline"})).toBeUndefined();

        expect(G.pendingEspionage?.event).toBe("stBartholomewsDayMassacre");
        expect(G.espionage?.nextDraw?.protestant ?? 0).toBe(0);
    });

    it("#97 still grants the marker when accepted", () => {
        const G = game("3");
        G.powers.france.cards = ["vq-097"];

        expect(playCard(G, context("3"), {cardId: "vq-097", asEvent: true, target: "accept"})).toBeUndefined();

        expect(G.espionage?.nextDraw?.protestant ?? 0).toBe(1);
    });
});
