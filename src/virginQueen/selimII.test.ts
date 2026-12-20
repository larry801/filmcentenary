import {Ctx} from "boardgame.io";
import {cardById} from "./constant/cards";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {dealYear, deactivateMajor, drawRandomMixedFromHand, setupGame, winter} from "./util";
import {ownerOf} from "./ownership";

const context = (): Ctx => ({
    currentPlayer: "0",
    playerID: "0",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Selim II (card #6)", () => {
    it("takes the throne and marks the first non-Ottoman space (Cyprus first)", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-006"];
        G.spaces.candia.control = "venice";

        expect(playCard(G, context(), {cardId: "vq-006", asEvent: true})).toBeUndefined();

        expect(G.powers.ottoman.ruler).toBe("selimII");
        expect(G.powers.ottoman.rulerAdmin).toBe(2);
        expect(G.powers.ottoman.rulerCardBonus).toBe(1);
        // Printed order is Cyprus, Candia, Corfu, so Cyprus is marked first
        // even though the old `nicosia` id hid it.
        expect(G.cyprusTarget).toBe("cyprus");
    });

    it("falls through to Candia when Cyprus is already Ottoman", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-006"];
        G.spaces.cyprus.control = "ottoman";
        G.spaces.candia.control = "venice";

        expect(playCard(G, context(), {cardId: "vq-006", asEvent: true})).toBeUndefined();

        expect(G.cyprusTarget).toBe("candia");
    });

    it("leaves the deck after Selim II takes the throne", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-006"];

        expect(playCard(G, context(), {cardId: "vq-006", asEvent: true})).toBeUndefined();

        expect(G.discard).not.toContain("vq-006");
        expect(G.removed).toContain("vq-006");
    });

    it("gives Selim II to the Ottoman from the deck at the start of Turn 2", () => {
        const G = game();
        G.year = 2;
        G.deck = ["vq-006", "vq-003"];
        G.powers.ottoman.ruler = "suleiman";

        dealYear(G, {...context(), phase: "cardDraw"} as Ctx);

        expect(G.powers.ottoman.cards).toContain("vq-006");
        expect(G.deck).not.toContain("vq-006");
        expect(G.log.join("\n")).toContain("Selim II");
    });

    it("triggers Selim II in the Turn 2 Winter in 2-4 player games without an Ottoman seat", () => {
        const G = setupGame({...context(), phase: "action", numPlayers: 4} as Ctx);
        G.year = 2;
        G.powers.ottoman.ruler = "suleiman";
        deactivateMajor(G, "ottoman");
        expect(ownerOf(G, "ottoman")).toBeUndefined();
        G.deck = ["vq-006"];

        winter(G, {...context(), phase: "action", numPlayers: 4} as Ctx);

        expect(G.powers.ottoman.ruler).toBe("selimII");
        expect(G.removed).toContain("vq-006");
        expect(G.cyprusTarget).toBeDefined();
    });

    it("is never taken by a forced random draw from hand", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-006"];
        G.powers.ottoman.treasures = [];
        expect(drawRandomMixedFromHand(G, context(), "ottoman")).toBeUndefined();
    });

    it("is never discarded when the hand is trimmed to the ruler's Admin rating", () => {
        const G = game();
        G.year = 2;
        G.powers.ottoman.ruler = "suleiman";
        G.powers.ottoman.cards = ["vq-020", "vq-021"];
        G.powers.ottoman.cardModifier = -10;
        G.deck = ["vq-006", ...Array(100).fill("vq-049")];
        G.discard = [];
        G.futureDeck = [];

        dealYear(G, {...context(), phase: "cardDraw"} as Ctx);

        const nonHome = G.powers.ottoman.cards.filter((id) => cardById(id).kind !== "home");
        expect(nonHome).toEqual(expect.arrayContaining(["vq-006", "vq-020", "vq-049"]));
        expect(nonHome).not.toContain("vq-021");
        expect(G.discard).toContain("vq-021");
        expect(G.discard).not.toContain("vq-006");
    });
});
