import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {cardEventOptions} from "./cardEvents";
import {chooseCardEvent, playCard} from "./moves";
import {SPACES} from "./mapData";
import {setupGame} from "./util";

const context = (playerID = "5"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const englandContext = (): Ctx => context("2");

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Puritans (card #65)", () => {
    it("lets the England player choose the draw, then give the card to the Protestant", () => {
        const G = game();
        if (!G.powers.protestant.cards.includes("vq-065")) G.powers.protestant.cards.push("vq-065");
        G.powers.england.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();
        expect(G.pendingCardEvent).toMatchObject({kind: "puritans", responding: "england"});
        expect(cardEventOptions(G, 6).map((option) => option.id)).toEqual(["draw", "unrest"]);

        expect(chooseCardEvent(G, englandContext(), {choice: "draw"})).toBeUndefined();
        expect(G.pendingCardEvent).toMatchObject({kind: "puritans", step: "card", drawn: "vq-020"});
        expect(G.powers.england.cards).toHaveLength(0);
        expect(cardEventOptions(G, 6).map((option) => option.id)).toEqual(["discard", "give"]);

        expect(chooseCardEvent(G, englandContext(), {choice: "give"})).toBeUndefined();
        expect(G.pendingCardEvent).toBeUndefined();
        expect(G.powers.protestant.cards).toContain("vq-020");
    });

    it("lets England discard the drawn card", () => {
        const G = game();
        if (!G.powers.protestant.cards.includes("vq-065")) G.powers.protestant.cards.push("vq-065");
        G.powers.england.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();
        expect(chooseCardEvent(G, englandContext(), {choice: "draw"})).toBeUndefined();
        expect(chooseCardEvent(G, englandContext(), {choice: "discard"})).toBeUndefined();

        expect(G.pendingCardEvent).toBeUndefined();
        expect(G.powers.england.cards).toHaveLength(0);
        expect(G.powers.protestant.cards).not.toContain("vq-020");
        expect(G.discard).toContain("vq-020");
    });

    it("gives England the choice even when another power plays the event", () => {
        const G = game();
        G.powers.spain.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];

        expect(playCard(G, {...context(), playerID: "1", currentPlayer: "1"}, {cardId: "vq-065", asEvent: true})).toBeUndefined();
        expect(G.pendingCardEvent).toMatchObject({kind: "puritans", responding: "england"});
        // The power that played the card does not decide for England.
        expect(chooseCardEvent(G, {...context(), playerID: "1", currentPlayer: "1"}, {choice: "unrest"})).toBe(INVALID_MOVE);

        expect(chooseCardEvent(G, englandContext(), {choice: "draw"})).toBeUndefined();
        expect(chooseCardEvent(G, englandContext(), {choice: "give"})).toBeUndefined();

        expect(G.powers.england.cards).toHaveLength(0);
        expect(G.powers.protestant.cards).toContain("vq-020");
        expect(G.powers.spain.cards).not.toContain("vq-020");
    });

    it("places three unrest when England has no cards", () => {
        const G = game();
        if (!G.powers.protestant.cards.includes("vq-065")) G.powers.protestant.cards.push("vq-065");
        G.powers.england.cards = [];
        for (const space of SPACES.filter((def) => def.home === "england")) {
            G.spaces[space.id].land = {};
            G.spaces[space.id].unrest = false;
        }

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();
        expect(cardEventOptions(G, 6).map((option) => option.id)).toEqual(["unrest"]);
        expect(chooseCardEvent(G, englandContext(), {choice: "unrest"})).toBeUndefined();
        expect(G.pendingCardEvent).toBeUndefined();

        const unrest = SPACES.filter((space) => space.home === "england" && G.spaces[space.id].unrest).length;
        expect(unrest).toBe(3);
    });
});
