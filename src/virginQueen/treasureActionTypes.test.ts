import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {ACTION_TYPES, buildNaval, continueMove, plantInformant, playCard, playTreasure, recruit} from "./moves";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (playerID = "0", values: number[] = []): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 3, Shuffle: (values: unknown[]) => values},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/**
 * Rule 11: "All other treasures have a value in CP (from 1 to 5). When they are
 * played these CP are expended to perform actions just as if you were playing a
 * card for CP. However, the actions chosen must all be of a different type than
 * those chosen if a card was played for CP earlier in the impulse (no such
 * restriction exists if a card was played as an event)."
 */
describe("treasure extension action types (rule 11)", () => {
    it("maps every action to the printed colour group", () => {
        expect(ACTION_TYPES.moveLand).toBe("land");
        expect(ACTION_TYPES.recruitRegular).toBe("land");
        expect(ACTION_TYPES.buildGalleon).toBe("naval");
        expect(ACTION_TYPES.moveNaval).toBe("naval");
        expect(ACTION_TYPES.piracy).toBe("naval");
        expect(ACTION_TYPES.preach).toBe("religious");
        expect(ACTION_TYPES.patronize).toBe("patronage");
        expect(ACTION_TYPES.gainIntelligence).toBe("espionage");
        expect(ACTION_TYPES.influence).toBe("diplomacy");
    });

    it("refuses to repeat a naval action after a naval card impulse", () => {
        const G = game();
        // A card was played for CP and the 2 CP went into a galley build.
        G.powers.ottoman.cp = 2;
        G.powers.ottoman.cardPlayed = true;
        expect(buildNaval(G, context(), {port: "istanbul", kind: "galley"})).toBeUndefined();
        expect(G.powers.ottoman.actionsThisImpulse).toEqual(["naval"]);

        // Extend the impulse with a treasure, then try another naval build.
        G.powers.ottoman.treasures = [3];
        expect(playTreasure(G, context(), {index: 0})).toBeUndefined();
        expect(G.powers.ottoman.cp).toBe(3);

        expect(buildNaval(G, context(), {port: "istanbul", kind: "galley"})).toBe(INVALID_MOVE);
        // A different type is still allowed.
        expect(recruit(G, context(), {space: "istanbul", kind: "regular"})).toBeUndefined();
    });

    it("allows any action type after a card played as an event", () => {
        const G = game();
        // An event play does not consume CP, so `cardActionCount` is 0.
        G.powers.ottoman.cp = 0;
        G.powers.ottoman.cardPlayed = true;
        G.powers.ottoman.actionsThisImpulse = [];
        G.powers.ottoman.cardRestriction = "none";
        G.powers.ottoman.treasures = [4];
        expect(playTreasure(G, context(), {index: 0})).toBeUndefined();
        expect(G.powers.ottoman.cardActionCount).toBe(0);

        expect(buildNaval(G, context(), {port: "istanbul", kind: "galley"})).toBeUndefined();
        expect(buildNaval(G, context(), {port: "istanbul", kind: "galley"})).toBeUndefined();
    });

    it("does not count the CP an event grants as part of the impulse's card", () => {
        const G = game();
        G.year = 1;
        G.powers.england.cards = ["vq-022"];
        G.powers.england.seaCaptains = ["drake"];
        G.worldCaptains = {};
        G.powers.england.cp = 0;
        G.powers.england.treasures = [3, 2];
        G.powers.england.cards.push("vq-033");
        const seat = ownerOf(G, "england")!;

        // #22 grants 3 CP, spent here on a galley build (naval).
        expect(playCard(G, context(seat), {cardId: "vq-022", asEvent: true, target: "drake"}))
            .toBeUndefined();
        expect(G.powers.england.cardRestriction).toBe("none");
        expect(G.powers.england.actionsThisImpulse).toEqual([]);
        G.spaces.london.naval.england = {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};
        expect(buildNaval(G, context(seat), {port: "london", kind: "galleon"})).toBeUndefined();
        expect(G.powers.england.cp).toBe(1);

        // Playing a treasure now must not treat the event's CP build as a card
        // action, so another naval build is still allowed.
        expect(playTreasure(G, context(seat), {index: 0})).toBeUndefined();
        expect(G.powers.england.cardActionCount).toBe(0);
        expect(buildNaval(G, context(seat), {port: "london", kind: "galleon"})).toBeUndefined();
    });

    it("treats a Mandatory Event's 2 CP like a card played for CP", () => {
        const G = game();
        G.year = 1;
        G.powers.ottoman.cards = ["vq-037"];
        G.powers.ottoman.treasures = [3];
        G.powers.ottoman.cp = 0;
        const seat = ownerOf(G, "ottoman")!;
        G.spaces.istanbul.naval.ottoman = {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};

        // #37 is Mandatory: its event resolves, then the power receives 2 CP.
        expect(playCard(G, context(seat, [1, 1]), {cardId: "vq-037", asEvent: true, target: "3"}))
            .toBeUndefined();
        expect(G.powers.ottoman.cardRestriction).toBe("card");
        expect(buildNaval(G, context(seat), {port: "istanbul", kind: "galley"})).toBeUndefined();
        expect(G.powers.ottoman.actionsThisImpulse).toEqual(["naval"]);

        expect(playTreasure(G, context(seat), {index: 0})).toBeUndefined();
        // The Mandatory 2 CP paid for a naval build, so the extension may not.
        expect(buildNaval(G, context(seat), {port: "istanbul", kind: "galley"})).toBe(INVALID_MOVE);
    });

    it("records espionage actions so a treasure may not repeat them", () => {
        const G = game();
        G.year = 3;
        G.impulse = 10;
        G.activePower = "spain";
        for (const p of ["ottoman", "spain", "england", "france", "protestant", "hre"] as const) {
            G.powers[p].cards = [];
        }
        G.powers.spain.cp = 20;
        G.powers.spain.treasures = [2];
        G.powers.england.cards = ["vq-020"];
        G.powers.spain.cardPlayed = true;
        G.powers.spain.cardRestriction = "card";
        G.powers.spain.cardActionCount = 0;
        G.powers.spain.actionsThisImpulse = [];

        // 2 CP spent on Plant Operative (espionage).
        expect(plantInformant(G, context("1"), {target: "england"})).toBeUndefined();
        expect(G.powers.spain.actionsThisImpulse).toEqual(["espionage"]);

        expect(playTreasure(G, context("1"), {index: 0})).toBeUndefined();
        // Espionage was the card action, so the extension may not plant again.
        expect(plantInformant(G, context("1"), {target: "france"})).toBe(INVALID_MOVE);
    });

    it("still blocks a second treasure in the same impulse", () => {
        const G = game();
        G.powers.ottoman.cp = 0;
        G.powers.ottoman.cardPlayed = true;
        G.powers.ottoman.treasures = [2, 2];
        expect(playTreasure(G, context(), {index: 0})).toBeUndefined();
        expect(playTreasure(G, context(), {index: 0})).toBe(INVALID_MOVE);
    });
});
