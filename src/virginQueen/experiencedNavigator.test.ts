import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {moveExpedition, playCard, respondNavigation} from "./moves";
import {setupGame} from "./util";

const context = (values: number[] = []): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Experienced Navigator (card #43)", () => {
    it("may be played as an off-turn response before another power's navigation roll", () => {
        const G = game();
        G.powers.spain.cards = ["vq-043"];
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};
        G.powers.england.cp = 1;

        expect(moveExpedition(G, context([2, 2]), {captain: "frobisher", zone: "southAtlantic"})).toBeUndefined();
        expect(G.pendingNavigation?.kind).toBe("experiencedNavigator");
        expect(G.pendingNavigation?.holder).toBe("spain");
        expect(G.pendingNavigation?.deferredMove).toEqual({captain: "frobisher", from: "chileanCoast", to: "southAtlantic", power: "england"});

        const spain = {...context([2, 2]), currentPlayer: "1", playerID: "1"} as Ctx;
        expect(respondNavigation(G, spain, {choice: "play"})).toBeUndefined();

        expect(G.pendingNavigation).toBeUndefined();
        expect(G.powers.spain.cards).not.toContain("vq-043");
        expect(G.worldCaptains.frobisher.navigationBonus).toBe(3);
        expect(G.worldCaptains.frobisher.location).toBe("southAtlantic");
        expect(G.worldCaptains.frobisher.damaged).toBe(true);
    });

    it("adds +1 Navigation to a captain and changes a navigation result", () => {
        const G = game();
        if (!G.powers.england.cards.includes("vq-043")) G.powers.england.cards.push("vq-043");
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};
        G.powers.england.cp = 1;

        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
        expect(G.worldCaptains.frobisher.navigationBonus).toBe(3);

        // Frobisher's printed Navigation is 2; with the bonus, 2+2+3 = 7 damages instead of eliminating him.
        expect(moveExpedition(G, context([2, 2]), {captain: "frobisher", zone: "southAtlantic"})).toBeUndefined();
        expect(G.worldCaptains.frobisher.damaged).toBe(true);
    });
});
