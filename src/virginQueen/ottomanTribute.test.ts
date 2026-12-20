import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard, chooseTribute, tributeOptions} from "./moves";
import i18n from "../constant/i18n";
import {atWar, canPlayOttomanTributeEvent, setupGame} from "./util";
import {eventTargetOptions} from "./eventTargets";

const context = (playerID = "0"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);
const eventTargetOptionsValues = (G: VQGame): string[] =>
    eventTargetOptions(G, "vq-002", "ottoman").map((option) => option.value);

const playTribute = (G: VQGame): void => {
    if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
    expect(playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"})).toBeUndefined();
};

describe("Ottoman Tribute (card #2)", () => {
    it("sets pendingTribute for the target to offer or refuse", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];

        // The drawer's button uses the same helper the engine guard does.
        expect(canPlayOttomanTributeEvent(G, "hre")).toBe(true);
        expect(canPlayOttomanTributeEvent(G, "england")).toBe(false);
        expect(canPlayOttomanTributeEvent(G, undefined)).toBe(false);

        expect(playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"})).toBeUndefined();

        expect(G.pendingTribute).toMatchObject({target: "hre", responding: "hre", step: "offer"});
        expect(G.pendingTribute!.choices).toEqual(["offer", "refuse"]);
        // Nothing resolved yet.
        expect(G.powers.hre.cards).toContain("vq-020");
        expect(atWar(G, "ottoman", "hre")).toBe(false);
    });

    it("target offers tribute and the Ottoman takes a card and draws one", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [];
        playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"});

        expect(chooseTribute(G, context("4"), {choice: "offer"})).toBeUndefined();
        expect(G.pendingTribute).toMatchObject({target: "hre", responding: "ottoman", step: "accept"});
        expect(G.pendingTribute!.choices).toEqual(["take_card", "decline"]);
        const hand = G.powers.ottoman.cards.length;
        const deck = G.deck.length;

        expect(chooseTribute(G, context("0"), {choice: "take_card"})).toBeUndefined();

        expect(G.pendingTribute).toBeUndefined();
        expect(G.powers.hre.cards).not.toContain("vq-020");
        expect(G.powers.ottoman.cards).toContain("vq-020");
        expect(G.powers.ottoman.cards).toHaveLength(hand + 2);
        expect(G.deck).toHaveLength(deck - 1);
        expect(atWar(G, "ottoman", "hre")).toBe(false);
    });

    it("target offers tribute and the Ottoman takes a treasure", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"});

        expect(chooseTribute(G, context("4"), {choice: "offer"})).toBeUndefined();
        expect(G.pendingTribute!.choices).toEqual(["take_treasure", "take_card", "decline"]);
        expect(chooseTribute(G, context("0"), {choice: "take_treasure"})).toBeUndefined();

        expect(G.pendingTribute).toBeUndefined();
        expect(G.powers.hre.cards).toContain("vq-020");
        expect(G.powers.ottoman.treasures).toContain(3);
        expect(atWar(G, "ottoman", "hre")).toBe(false);
    });

    it("Ottoman declines the offered tribute (war and 2 CP)", () => {
        const G = game();
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        playTribute(G);
        const cp = G.powers.ottoman.cp;

        expect(chooseTribute(G, context("4"), {choice: "offer"})).toBeUndefined();
        expect(chooseTribute(G, context("0"), {choice: "decline"})).toBeUndefined();

        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "hre")).toBe(true);
        expect(G.powers.ottoman.cp).toBe(cp + 2);
        expect(G.powers.hre.cards).toContain("vq-020");
        expect(G.powers.hre.treasures).toContain(3);
    });

    it("target chooses to refuse (war)", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        const cp = G.powers.ottoman.cp;

        playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"});
        chooseTribute(G, context("4"), {choice: "refuse"});

        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "hre")).toBe(true);
        expect(G.powers.ottoman.cp).toBe(cp + 2);
    });

    it("declares war automatically when the target has nothing to give", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = [];
        G.powers.hre.treasures = [];
        const cp = G.powers.ottoman.cp;

        expect(playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"})).toBeUndefined();

        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "hre")).toBe(true);
        expect(G.powers.ottoman.cp).toBe(cp + 2);
    });

    it("only offers available payment methods to the Ottoman", () => {
        const G = game();
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [];
        playTribute(G);

        expect(G.pendingTribute!.choices).toEqual(["offer", "refuse"]);
        chooseTribute(G, context("4"), {choice: "offer"});

        expect(G.pendingTribute!.choices).not.toContain("take_treasure");
        expect(G.pendingTribute!.choices).toContain("take_card");
        expect(G.pendingTribute!.choices).toContain("decline");
    });

    it("rejects choices from the wrong player in each step", () => {
        const G = game();
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [];

        playTribute(G);
        // Ottoman player ("0") tries to answer the offer step — rejected.
        expect(chooseTribute(G, context("0"), {choice: "offer"})).toBe("INVALID_MOVE");
        expect(G.pendingTribute).toBeDefined();

        expect(chooseTribute(G, context("4"), {choice: "offer"})).toBeUndefined();

        // The target cannot answer the Ottoman's accept step.
        expect(chooseTribute(G, context("4"), {choice: "take_card"})).toBe("INVALID_MOVE");
        expect(G.pendingTribute).toBeDefined();
        expect(chooseTribute(G, context("0"), {choice: "take_card"})).toBeUndefined();
    });

    it("routes the choice to the target seat, not the Ottoman", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        const setActivePlayers = jest.fn();
        playCard(G, {...context(), events: {setActivePlayers, endStage: jest.fn()}} as unknown as Ctx,
            {cardId: "vq-002", asEvent: true, target: "hre"});
        // HRE is seat "4" in a six-player game.
        expect(setActivePlayers).toHaveBeenCalledWith({value: {"4": "tributeChoice"}});
    });

    it("labels every choice through i18n", () => {
        const G = game();
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        playTribute(G);

        const labels = Object.fromEntries(tributeOptions(G).map((option) => [option.id, option.label]));
        expect(labels.offer).toBe(i18n.chain.vq.tribute.offer);
        expect(labels.refuse).toBe(i18n.chain.vq.tribute.refuse);
        expect(Object.values(labels)).not.toContain("Refuse (war)");

        chooseTribute(G, context("4"), {choice: "offer"});
        const ottomanLabels = Object.fromEntries(tributeOptions(G).map((option) => [option.id, option.label]));
        expect(ottomanLabels.take_card).toBe(i18n.chain.vq.tribute.takeCard);
        expect(ottomanLabels.take_treasure).toBe(i18n.chain.vq.tribute.takeTreasure);
        expect(ottomanLabels.decline).toBe(i18n.chain.vq.tribute.decline);
    });

    it("stops offering Venice once its diplomacy has been resolved", () => {
        const G = game();
        G.minorDiplomacyResolved.push("venice");
        expect(eventTargetOptionsValues(G)).toEqual(["spain", "hre"]);
    });

    it("still offers a target already at war: the card is a fresh threat", () => {
        const G = game();
        // The campaign starts with the Ottoman and Spain at war.
        expect(atWar(G, "ottoman", "spain")).toBe(true);
        expect(eventTargetOptionsValues(G)).toContain("spain");
    });

    it("rejects a target that is not offered (e.g. England or an ally)", () => {
        const G = game();
        if (!G.powers.ottoman.cards.includes("vq-002")) G.powers.ottoman.cards.push("vq-002");
        G.powers.england.cards = ["vq-021"];
        const cp = G.powers.ottoman.cp;
        // As with the Virgin Queen (#36), a play the card cannot make leaves it
        // in hand instead of quietly spending the one-use Home card.
        expect(playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "england"})).toBe("INVALID_MOVE");
        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "england")).toBe(false);
        expect(G.powers.ottoman.cp).toBe(cp);
        expect(G.powers.ottoman.cards).toContain("vq-002");
    });

    it("rejects the play when no power can be threatened", () => {
        const G = game();
        G.powers.ottoman.allies = ["spain", "hre"];
        G.powers.spain.allies = ["ottoman"];
        G.powers.hre.allies = ["ottoman"];
        G.powers.ottoman.warsMinors = ["venice"];
        G.minorDiplomacyResolved.push("venice");
        G.powers.ottoman.cards = ["vq-002"];
        expect(eventTargetOptionsValues(G)).toEqual([]);
        expect(playCard(G, context(), {cardId: "vq-002", asEvent: true})).toBe("INVALID_MOVE");
        expect(G.powers.ottoman.cards).toContain("vq-002");
        expect(G.homeSetAside).not.toContain("vq-002");
    });

    it("falls back to war when the target seat is not played (unseated HRE)", () => {
        const G = setupGame({...context(), numPlayers: 2} as Ctx);
        G.powers.ottoman.cards = ["vq-002"];
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [2];
        const cp = G.powers.ottoman.cp;
        playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"});
        // No seat owns the HRE in the two-player game, so it cannot answer.
        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "hre")).toBe(true);
        expect(G.powers.ottoman.cp).toBe(cp + 2);
    });

    it("does not count Selim II as tribute and declares war when it is the only card", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-002"];
        G.powers.hre.cards = ["vq-006"];
        G.powers.hre.treasures = [];
        const cp = G.powers.ottoman.cp;

        expect(playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"})).toBeUndefined();

        expect(G.pendingTribute).toBeUndefined();
        expect(atWar(G, "ottoman", "hre")).toBe(true);
        expect(G.powers.ottoman.cp).toBe(cp + 2);
        expect(G.powers.hre.cards).toEqual(["vq-006"]);
    });

    it("never takes Selim II when accepting a tribute card", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-002"];
        G.powers.hre.cards = ["vq-006", "vq-020"];
        G.powers.hre.treasures = [];

        playCard(G, context(), {cardId: "vq-002", asEvent: true, target: "hre"});
        expect(chooseTribute(G, context("4"), {choice: "offer"})).toBeUndefined();
        expect(G.pendingTribute!.choices).toEqual(["take_card", "decline"]);

        expect(chooseTribute(G, context("0"), {choice: "take_card"})).toBeUndefined();

        expect(G.powers.hre.cards).toEqual(["vq-006"]);
        expect(G.powers.ottoman.cards).toContain("vq-020");
        expect(G.powers.ottoman.cards).not.toContain("vq-006");
    });
});
