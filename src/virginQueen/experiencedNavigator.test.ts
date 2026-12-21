import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {WORLD_HAZARDS, WORLD_SEA_ZONE_BY_ID} from "./data/world";
import {eventTargetOptions} from "./eventTargets";
import {buildExpedition, moveExpedition, playCard, respondNavigation, returnExpeditionHome} from "./moves";
import {navigationCheck, returnSeaCaptains, returnWorldCaptains, setupGame} from "./util";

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

    it("keeps the marker when its captain returns to the pool at Winter and applies it to a new expedition", () => {
        const G = game();
        G.year = 10;
        G.powers.england.cards = ["vq-043"];
        G.powers.england.seaCaptains = ["frobisher"];
        G.powers.england.cp = 10;
        G.worldCaptains.frobisher = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
        expect(G.veteranPilot).toBe("frobisher");

        returnWorldCaptains(G);
        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.veteranPilot).toBe("frobisher");
        expect(G.log.join("\n")).not.toContain("loses the Experienced Navigator marker");

        expect(buildExpedition(G, context(), {captain: "frobisher"})).toBeUndefined();
        expect(G.worldCaptains.frobisher.navigationBonus).toBe(3);
    });

    it("keeps the marker when its captain returns home during the Action Phase", () => {
        const G = game();
        G.year = 10;
        G.powers.england.cards = ["vq-043"];
        G.powers.england.seaCaptains = ["frobisher"];
        G.powers.england.cp = 10;
        G.worldCaptains.frobisher = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
        expect(returnExpeditionHome(G, context(), {captain: "frobisher"})).toBeUndefined();

        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.veteranPilot).toBe("frobisher");
        expect(G.seaCaptainReturn?.frobisher).toBeDefined();

        G.year = 11;
        returnSeaCaptains(G);
        expect(G.powers.england.seaCaptains).toContain("frobisher");
        expect(buildExpedition(G, context(), {captain: "frobisher"})).toBeUndefined();
        expect(G.worldCaptains.frobisher.navigationBonus).toBe(3);
    });

    it("loses the marker when its captain winters in a colony", () => {
        const hazards = WORLD_HAZARDS as unknown as Set<string>;
        const added: string[] = [];
        for (const next of WORLD_SEA_ZONE_BY_ID.indianOcean.adjacent) {
            for (const edge of [`indianOcean|${next}`, `${next}|indianOcean`]) {
                if (!hazards.has(edge)) {
                    hazards.add(edge);
                    added.push(edge);
                }
            }
        }
        try {
            const G = game();
            G.year = 10;
            G.powers.england.cards = ["vq-043"];
            G.powers.england.seaCaptains = ["frobisher"];
            G.worldColonies.asiaColony = "england";
            G.worldCaptains.frobisher = {power: "england", location: "indianOcean", damaged: false, colony: false};

            expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
            expect(G.veteranPilot).toBe("frobisher");

            returnWorldCaptains(G);

            // Rule 20.4 / 8.4: with no entry zone reachable he winters in the
            // colony (staying on the map in its adjacent ocean zone) and loses
            // the marker per the card FAQ.
            expect(G.worldCaptains.frobisher).toMatchObject({
                location: "indianOcean", colonyWinter: "asiaColony",
            });
            expect(G.powers.england.seaCaptains).not.toContain("frobisher");
            expect(G.veteranPilot).toBeUndefined();
            expect(G.worldCaptains.frobisher.navigationBonus).toBeUndefined();
            expect(G.log.join("\n")).toContain("winters in a colony and loses the Experienced Navigator marker");
        } finally {
            for (const edge of added) hazards.delete(edge);
        }
    });

    it("keeps the marker unique after its holder returns to the pool", () => {
        const G = game();
        G.year = 10;
        G.powers.england.cards = ["vq-043"];
        G.powers.england.seaCaptains = ["frobisher", "drake"];
        G.powers.england.cp = 10;
        G.worldCaptains.frobisher = {power: "england", location: "northAtlantic", damaged: false, colony: false};
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
        returnWorldCaptains(G);
        G.powers.england.cards = ["vq-043"];

        expect(buildExpedition(G, context(), {captain: "drake"})).toBeUndefined();
        expect(G.worldCaptains.drake.navigationBonus).toBeUndefined();
        expect(eventTargetOptions(G, "vq-043", "england")).toEqual([]);
        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "drake"})).toBe("INVALID_MOVE");
        expect(G.veteranPilot).toBe("frobisher");
    });

    it("removes the marker when its captain is eliminated from the game", () => {
        const G = game();
        G.year = 10;
        G.powers.england.cards = ["vq-043"];
        G.powers.england.seaCaptains = ["frobisher"];
        G.worldCaptains.frobisher = {power: "england", location: "chileanCoast", damaged: false, colony: false};

        expect(playCard(G, context(), {cardId: "vq-043", asEvent: true, target: "frobisher"})).toBeUndefined();
        G.powers.england.cards = [];

        expect(navigationCheck(G, context([1, 1]), "frobisher")).toBe(false);
        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.veteranPilot).toBeUndefined();
        expect(G.powers.england.seaCaptains).not.toContain("frobisher");
    });
});
