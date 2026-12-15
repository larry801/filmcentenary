import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {moveExpedition, playCard, respondNavigation, scurvyNavigation} from "./moves";
import {navigationCheck, setupGame} from "./util";

const context = (values: number[] = [], player = "2"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Scurvy (card #45)", () => {
    it("forces a voyage check as an event", () => {
        const G = game();
        if (!G.powers.england.cards.includes("vq-045")) G.powers.england.cards.push("vq-045");
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        // Frobisher N2, dice 3+2: 3+2+2 = 7 -> damaged, not eliminated.
        expect(playCard(G, context([3, 2]), {cardId: "vq-045", asEvent: true, target: "frobisher"})).toBeUndefined();
        expect(G.worldCaptains.frobisher?.navigationPenalty).toBeUndefined();
        expect(G.worldCaptains.frobisher?.damaged).toBe(true);
        expect(G.lastRolls).toContain("= 7");
        // The forced check already happened; a second navigationCheck rolls new dice.
        expect(navigationCheck(G, context([2, 2]), "frobisher")).toBe(false);
        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.lastRolls).toContain("= 6");
    });

    it("opens a response window after a navigation roll and applies -1 when played", () => {
        const G = game();
        G.powers.england.cards = ["vq-045"];
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        // Frobisher N2: 3+2+2 = 7 would only damage him; -1 makes 6, eliminating him.
        expect(navigationCheck(G, context([3, 2]), "frobisher")).toBe(true);
        expect(G.pendingNavigation).toMatchObject({captain: "frobisher", total: 7, holder: "england"});
        expect(G.worldCaptains.frobisher?.damaged).toBe(false);

        expect(playCard(G, context([], "2"), {cardId: "vq-045", asEvent: true, target: "penalty"})).toBeUndefined();

        expect(G.pendingNavigation).toBeUndefined();
        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.powers.england.cards).not.toContain("vq-045");
        expect(G.lastRolls).toContain("= 6");
    });

    it("can decline the response window and keeps the rolled result", () => {
        const G = game();
        G.powers.england.cards = ["vq-045"];
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        navigationCheck(G, context([3, 2]), "frobisher");
        expect(respondNavigation(G, context([], "1"), {choice: "keep"})).toBe("INVALID_MOVE");
        expect(respondNavigation(G, context([], "2"), {choice: "keep"})).toBeUndefined();

        expect(G.pendingNavigation).toBeUndefined();
        expect(G.worldCaptains.frobisher?.damaged).toBe(true);
        expect(G.powers.england.cards).toContain("vq-045");
        expect(G.lastRolls).toContain("= 7");
    });

    it("blocks unrelated card plays and mismatched responses while pending", () => {
        const G = game();
        G.powers.england.cards = ["vq-045"];
        G.powers.spain.cards = ["vq-020"];
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        navigationCheck(G, context([3, 2]), "frobisher");

        expect(playCard(G, context([], "1"), {cardId: "vq-020", asEvent: true})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-020");
        expect(playCard(G, context([], "2"), {cardId: "vq-045", asEvent: true, target: "drake"})).toBe("INVALID_MOVE");
        expect(G.powers.england.cards).toContain("vq-045");
        expect(scurvyNavigation(G, context([], "2"), {captain: "drake"})).toBe("INVALID_MOVE");
        expect(G.pendingNavigation?.captain).toBe("frobisher");
    });

    it("defers a hazardous-passage move until the response is resolved", () => {
        const G = game();
        G.powers.england.cards = ["vq-045"];
        G.powers.england.cp = 2;
        G.worldCaptains.drake = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        // Drake N3: 2+2+3 = 7 -> pending; a -1 to 6 eliminates him and cancels the move.
        expect(moveExpedition(G, context([2, 2]), {captain: "drake", zone: "southAtlantic"})).toBeUndefined();
        expect(G.pendingNavigation?.captain).toBe("drake");
        expect(G.pendingNavigation?.deferredMove).toMatchObject({from: "chileanCoast", to: "southAtlantic"});
        expect(G.worldCaptains.drake.location).toBe("chileanCoast");

        expect(respondNavigation(G, context([], "2"), {choice: "play"})).toBeUndefined();
        expect(G.worldCaptains.drake).toBeUndefined();
        expect(G.powers.england.cards).not.toContain("vq-045");
    });

    it("applies a deferred move when declining leaves the expedition alive", () => {
        const G = game();
        G.powers.england.cards = ["vq-045"];
        G.powers.england.cp = 2;
        G.worldCaptains.drake = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        moveExpedition(G, context([2, 2]), {captain: "drake", zone: "southAtlantic"});
        expect(respondNavigation(G, context([], "2"), {choice: "keep"})).toBeUndefined();

        expect(G.worldCaptains.drake.location).toBe("southAtlantic");
        expect(G.worldCaptains.drake.damaged).toBe(true);
        expect(G.worldCaptains.drake.movedImpulse).toBe(G.impulse);
    });
});
