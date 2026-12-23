import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {chooseCardEvent, playCard, respondTreasureFleetReroll, returnExpeditionHome, setTreasureFleetEscorts} from "./moves";
import {cardEventOptions} from "./cardEvents";
import {refreshPortugueseTreasures, setupGame, winter} from "./util";

const context = (values: number[] = [], player = "1", phase = "action"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Treasure Fleet escorts and Portuguese treasures", () => {
    it("resolves the Treasure Fleet event and returns unchallenged treasures to Spain", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-038")) G.powers.spain.cards.push("vq-038");
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        // Rule 23.2 step 1 draws the extra treasure from the pool; pin the pool
        // so this test observes a specific counter rather than the mix.
        G.treasurePool = [3];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 1;

        expect(playCard(G, context([3, 1]), {cardId: "vq-038", asEvent: true})).toBeUndefined();

        // Rule 23.2 step 5: treasures not drawn by the expedition reach Spain's
        // hand; the drawn one is aboard the fleet.
        expect(G.powers.spain.treasures).toEqual([5, 4]);
        expect(playCard).toBeDefined();
    });

    it("lets a sea captain in the attack zone steal chosen treasures", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-038")) G.powers.spain.cards.push("vq-038");
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [3];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 0;
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        // Extra draw 3, zone 1, Drake 2 hits, fleet 0 hits, first capture
        // takes the first treasure (5); the award then flows to piracy VP.
        expect(playCard(G, context([3, 1, 5, 5, 1, 1, 1, 1]), {cardId: "vq-038", asEvent: true})).toBeUndefined();

        expect(G.worldCaptains.drake.treasureValues).toEqual([5]);
        expect(G.powers.england.treasures).toEqual([]);
        expect(G.powers.england.bonusVp).toBe(1);
        expect(G.powers.spain.treasures).toEqual([4]);
        expect(G.spanishTreasureRow).toEqual([3]);
    });

    it("lets Spain choose the convoy when another power plays the event", () => {
        const G = game();
        G.powers.england.cards = ["vq-038"];
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [3];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 1;

        expect(playCard(G, context([], "2"), {cardId: "vq-038", asEvent: true})).toBeUndefined();
        expect(G.pendingCardEvent?.kind).toBe("treasureFleet");
        expect(G.spanishTreasureRow).toEqual([5, 4, 3]);
        const options = cardEventOptions(G, 6).map((option) => option.id);
        expect(options).toContain("auto");
        const choice = options.find((id) => id.startsWith("pick:"))!;
        expect(chooseCardEvent(G, context([3, 1], "1"), {choice})).toBeUndefined();
        expect(G.pendingCardEvent).toBeUndefined();
        expect(G.powers.england.bonusVp).toBeGreaterThanOrEqual(0);
    });

    it("draws an extra treasure even when the Spanish row is full", () => {
        const G = game();
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [5, 4, 3];
        G.powers.spain.treasures = [];
        G.treasurePool = [2];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 1;

        expect(playCard(G, context([1, 1]), {cardId: "vq-038", asEvent: true})).toBeUndefined();

        expect(G.spanishTreasureRow).toEqual([3, 2]);
        expect(G.powers.spain.treasures).toEqual([5, 4]);
    });

    it("lets Spain select the treasures to send and fills any shortfall", () => {
        const G = game();
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [1, 2, 3, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 2;

        expect(playCard(G, context([1]), {cardId: "vq-038", asEvent: true, target: "pick:2:0"})).toBeUndefined();

        expect(G.spanishTreasureRow).toEqual([4]);
        expect([...G.powers.spain.treasures].sort()).toEqual([1, 2, 3]);

        const V = game();
        V.powers.spain.cards = ["vq-038"];
        V.spanishTreasureRow = [3, 5];
        V.powers.spain.treasures = [];
        V.treasurePool = [];
        V.treasureDiscard = [];
        V.treasureFleetEscorts = 1;

        expect(playCard(V, context([1]), {cardId: "vq-038", asEvent: true, target: "value:5"})).toBeUndefined();
        expect(V.powers.spain.treasures).toEqual([5, 3]);
    });

    it("offers England a one-time reroll of the attack zone die with an informant", () => {
        const G = game();
        G.impulse = 1;
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 0;
        G.worldCaptains.drake = {power: "england", location: "antilles", damaged: false, colony: false};
        G.informants = [{owner: "england", target: "spain", neutralized: false, plantedImpulse: 0}];

        expect(playCard(G, context([1], "1"), {cardId: "vq-038", asEvent: true})).toBeUndefined();
        expect(G.pendingTreasureFleet?.zone).toBe("northAtlantic");
        expect(respondTreasureFleetReroll(G, context([], "1"), {choice: "keep"})).toBe("INVALID_MOVE");
        expect(G.pendingTreasureFleet).toBeDefined();

        // Reroll to 3 (Antilles), where Drake's expedition attacks unopposed
        // and takes a negative result, leaving the fleet to Spain.
        expect(respondTreasureFleetReroll(G, context([3, 1, 1], "2"), {choice: "reroll"})).toBeUndefined();
        expect(G.pendingTreasureFleet).toBeUndefined();
        expect(G.powers.spain.treasures).toEqual([5, 4]);
    });

    it("does not offer the reroll without an active informant on Spain", () => {
        const G = game();
        G.impulse = 2;
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [];
        G.treasureDiscard = [];
        G.worldCaptains.drake = {power: "england", location: "antilles", damaged: false, colony: false};
        G.informants = [{owner: "england", target: "spain", neutralized: false, plantedImpulse: 2}];

        expect(playCard(G, context([1], "1"), {cardId: "vq-038", asEvent: true})).toBeUndefined();
        expect(G.pendingTreasureFleet).toBeUndefined();
    });

    it("divides awards as evenly as possible between treasure, escort and VP", () => {
        const G = game();
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [5, 4];
        G.powers.spain.treasures = [];
        G.treasurePool = [];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 1;
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};
        const vp = G.powers.england.bonusVp;

        // Zone 1; Drake 4 hits vs 1 hit => net 3: one treasure, one escort, one VP.
        expect(playCard(G, context([1, 5, 5, 5, 5, 5, 1, 1], "1"), {cardId: "vq-038", asEvent: true})).toBeUndefined();

        expect(G.worldCaptains.drake.treasureValues).toEqual([5]);
        expect(G.treasureFleetEscorts).toBe(0);
        expect(G.powers.england.bonusVp).toBe(vp + 1);
        expect(G.powers.spain.treasures).toEqual([4]);
    });

    it("discards excess loot beyond an expedition's capacity", () => {
        const G = game();
        G.powers.spain.cards = ["vq-038"];
        G.spanishTreasureRow = [3, 2];
        G.powers.spain.treasures = [];
        G.treasurePool = [];
        G.treasureDiscard = [];
        G.treasureFleetEscorts = 1;
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false,
            colony: false, treasureValues: [5, 4]};

        expect(playCard(G, context([1, 5, 5, 5, 5, 5, 1, 1], "1"), {cardId: "vq-038", asEvent: true})).toBeUndefined();

        expect(G.worldCaptains.drake.treasureValues).toEqual([5, 4]);
        expect(G.treasureDiscard).toContain(3);
        expect(G.powers.spain.treasures).toEqual([2]);
    });

    it("returns an expedition home with its loot and schedules the captain for next turn", () => {
        const G = game();
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false,
            colony: false, treasureValues: [5, 4]};
        G.powers.england.seaCaptains = ["drake"];
        G.powers.england.treasures = [];

        expect(returnExpeditionHome(G, context([], "1"), {captain: "drake"})).toBe("INVALID_MOVE");
        expect(returnExpeditionHome(G, context([], "1", "winter"), {captain: "drake"})).toBe("INVALID_MOVE");
        expect(returnExpeditionHome(G, context([], "2"), {captain: "drake"})).toBeUndefined();

        expect(G.worldCaptains.drake).toBeUndefined();
        expect(G.powers.england.treasures).toEqual([5, 4]);
        expect(G.powers.england.seaCaptains).not.toContain("drake");
        expect(G.seaCaptainReturn?.drake).toEqual({power: "england", turn: G.year + 1});
    });

    it("moves up to two galleons into or out of the escort box in Spring", () => {
        const G = game();
        G.spaces.seville.naval.spain = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};

        expect(setTreasureFleetEscorts(G, context([], "1", "spring"), {count: 2})).toBeUndefined();
        expect(G.treasureFleetEscorts).toBe(2);
        expect(G.spaces.seville.naval.spain).toBeUndefined();
        // Rule 10.1: galleons may move in or out, "but not in both directions
        // in the same turn".
        expect(setTreasureFleetEscorts(G, context([], "1", "spring"), {count: 0})).toBe(INVALID_MOVE);
        expect(setTreasureFleetEscorts(G, context([], "1", "spring"), {count: 3})).toBe(INVALID_MOVE);
    });

    it("moves galleons out of the escort box when the Spring begins that way", () => {
        const G = game();
        G.treasureFleetEscorts = 2;
        G.spaces.seville.control = "spain";
        G.spaces.seville.naval.spain = {galley: 0, galleon: 0, racebuilt: 0, corsair: 0};

        expect(setTreasureFleetEscorts(G, context([], "1", "spring"), {count: 0})).toBeUndefined();
        expect(G.treasureFleetEscorts).toBe(0);
        expect(G.spaces.seville.naval.spain.galleon).toBe(2);
        // The other direction is then barred for the turn.
        expect(setTreasureFleetEscorts(G, context([], "1", "spring"), {count: 2})).toBe(INVALID_MOVE);
    });

    it("awards one Portuguese treasure to the controller of Lisbon in Winter", () => {
        const G = game();
        G.portugalEntered = true;
        G.portugueseTreasures = [2, 3, 4];
        G.spaces.lisbon.control = "england";
        G.powers.england.treasures = [];

        winter(G, context([2]));

        expect(G.portugueseTreasures).toEqual([]);
        expect(G.powers.england.treasures).toHaveLength(1);
        expect([2, 3, 4]).toContain(G.powers.england.treasures[0]);
    });

    it("discards Portuguese treasures if no major controls Lisbon", () => {
        const G = game();
        G.portugalEntered = true;
        G.portugueseTreasures = [2, 3, 4];
        G.spaces.lisbon.control = "portugal";

        winter(G, context([2]));

        expect(G.portugueseTreasures).toEqual([]);
    });

    it("fills the three-box Portuguese row at Card Draw, entered or not", () => {
        const G = game();
        G.portugueseTreasures = [];

        refreshPortugueseTreasures(G, context([2, 3, 4]));

        expect(G.portugueseTreasures).toHaveLength(3);
    });

    it("tops the Portuguese row up without losing a counter already on it", () => {
        const G = game();
        const counter = G.treasurePool!.indexOf(2);
        G.treasurePool!.splice(counter, 1);
        G.portugueseTreasures = [2];

        refreshPortugueseTreasures(G, context([1, 1]));

        expect(G.portugueseTreasures![0]).toBe(2);
        expect(G.portugueseTreasures).toHaveLength(3);
    });
});
