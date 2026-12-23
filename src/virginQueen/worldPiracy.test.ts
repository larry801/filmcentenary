import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {
    buildPatrol, buildWorldFortress, chooseWorldPiracy, worldPiracy, worldPiracyChoices,
    worldPiracyResponderPower, worldPiracyTargetOptions,
} from "./moves";
import {setupGame} from "./util";
import {VirginQueenGameDef} from "./game";

const context = (values: number[] = [], player = "2"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const preparePirate = (G: VQGame): void => {
    G.powers.england.cp = 2;
    G.worldControls.florida = "spain";
    G.worldColonies.florida = "spain";
    G.powers.england.seaCaptains = G.powers.england.seaCaptains.filter((id) => id !== "drake");
    G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};
};

describe("World Map piracy and patrols (rules 16.5/17.3)", () => {
    it("builds Spanish patrols and world fortresses", () => {
        const G = game();
        G.powers.spain.cp = 4;
        G.worldControls.florida = "spain";
        G.worldColonies.florida = "spain";

        expect(buildPatrol(G, context([], "1"), {zone: "northAtlantic"})).toBeUndefined();
        expect(G.worldPatrols?.northAtlantic).toBe(1);
        expect(buildWorldFortress(G, context([], "1"), {settlement: "florida"})).toBeUndefined();
        expect(G.worldFortresses?.florida).toBe("spain");
        expect(buildWorldFortress(G, context([], "1"), {settlement: "florida"})).toBe(INVALID_MOVE);
    });

    it("offers each hit's reward to England with Drake and enforces even division", () => {
        const G = game();
        preparePirate(G);
        G.worldPatrols = {northAtlantic: 1};
        G.spanishTreasureRow = [5];
        const vpBefore = G.powers.england.bonusVp;

        // One defense die (miss), then four piracy dice: two hits.
        expect(worldPiracy(G, context([1, 5, 5, 1, 1]), {captain: "drake"})).toBeUndefined();

        expect(G.pendingWorldPiracy?.step).toBe("reward");
        expect(G.pendingWorldPiracy?.hits).toBe(2);
        expect(worldPiracyChoices(G).map((option) => option.id))
            .toEqual(["reward:patrol", "reward:treasure", "reward:vp"]);

        expect(chooseWorldPiracy(G, context(), {choice: "reward:patrol"})).toBeUndefined();
        expect(G.worldPatrols?.northAtlantic).toBe(0);
        expect(G.pendingWorldPiracy?.hits).toBe(1);
        // The patrol award occurred once, so the second hit must use another award.
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["reward:treasure", "reward:vp"]);

        expect(chooseWorldPiracy(G, context(), {choice: "reward:treasure"})).toBeUndefined();
        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.spanishTreasureRow).toEqual([]);
        expect(G.worldCaptains.drake.treasureValues).toContain(5);
        expect(G.powers.england.bonusVp).toBe(vpBefore);
    });

    it("awards piracy VP when no patrol or treasure remains", () => {
        const G = game();
        preparePirate(G);
        G.spanishTreasureRow = [];
        const vp = G.powers.england.bonusVp;

        // Four piracy dice: one hit.
        expect(worldPiracy(G, context([5, 1, 1, 1]), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("reward");
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["reward:vp"]);

        expect(chooseWorldPiracy(G, context(), {choice: "reward:vp"})).toBeUndefined();

        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.powers.england.bonusVp).toBe(vp + 1);
    });

    it("eliminates an undamaged captain when two defense hits are scored", () => {
        const G = game();
        preparePirate(G);
        G.worldPatrols = {northAtlantic: 2};

        expect(worldPiracy(G, context([5, 5]), {captain: "drake"})).toBeUndefined();

        expect(G.worldCaptains.drake).toBeUndefined();
        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.powers.england.seaCaptains).not.toContain("drake");
    });

    it("limits each power to one piracy action per ocean zone per turn", () => {
        const G = game();
        preparePirate(G);
        G.spanishTreasureRow = [];
        expect(worldPiracy(G, context([1, 1, 1, 1]), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(worldPiracy(G, context([]), {captain: "drake"})).toBe(INVALID_MOVE);
    });

    it("lets Spain choose which Spanish treasure to withhold from the random draw", () => {
        const G = game();
        preparePirate(G);
        // A fortress in the zone (so Spain rolled a defense die) and two
        // treasures: Spain may choose any one of them to withhold.
        G.worldFortresses = {florida: "spain"};
        G.spanishTreasureRow = [1, 5];

        // One defense die (miss), then the piracy dice: one hit.
        expect(worldPiracy(G, context([1, 5, 1]), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("withhold");
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["withhold:0", "withhold:1"]);

        // Spain's owner is seat "1" in the six-player game.
        expect(chooseWorldPiracy(G, context([], "1"), {choice: "withhold:0"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("reward");
        expect(G.pendingWorldPiracy?.hits).toBe(2);
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["reward:treasure", "reward:vp"]);

        expect(chooseWorldPiracy(G, context([], "2"), {choice: "reward:treasure"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.hits).toBe(1);
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["reward:vp"]);
        expect(chooseWorldPiracy(G, context([], "2"), {choice: "reward:vp"})).toBeUndefined();

        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.spanishTreasureRow).toEqual([1]);
        expect(G.worldCaptains.drake.treasureValues).toEqual([5]);
    });

    it("refuses the treasure award when a fortress leaves only the withheld one", () => {
        const G = game();
        preparePirate(G);
        G.worldFortresses = {florida: "spain"};
        G.spanishTreasureRow = [3];
        const vp = G.powers.england.bonusVp;

        // One defense die (miss), then three piracy dice: one hit.
        expect(worldPiracy(G, context([1, 5, 1, 1]), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("withhold");
        expect(chooseWorldPiracy(G, context([], "1"), {choice: "withhold:0"})).toBeUndefined();

        // The only Spanish treasure is withheld, so the hit converts to VP.
        expect(worldPiracyChoices(G).map((option) => option.id)).toEqual(["reward:vp"]);
        expect(chooseWorldPiracy(G, context([], "2"), {choice: "reward:vp"})).toBeUndefined();
        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.spanishTreasureRow).toEqual([3]);
        expect(G.powers.england.bonusVp).toBe(vp + 1);
    });

    it("offers both valid targets and honours the explicit Portugal target", () => {
        const G = game();
        G.powers.england.cp = 10;
        G.worldCaptains.drake = {power: "england", location: "guineaCoast", damaged: false, colony: false};
        G.worldControls.guineaCoastColony = "spain";

        expect(worldPiracyTargetOptions(G, "drake").map((option) => option.value))
            .toEqual(["spain", "portugal"]);

        expect(worldPiracy(G, context([6, 6, 6, 6, 6]), {captain: "drake", target: "portugal"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.target).toBe("portugal");
        expect(G.pendingWorldPiracy?.step).toBe("reward");
    });

    it("offers the Portugal treasure reward from the redacted box count alone", () => {
        const G = game();
        G.powers.england.cp = 10;
        G.worldCaptains.drake = {power: "england", location: "guineaCoast", damaged: false, colony: false};
        G.worldControls.guineaCoastColony = "spain";
        G.portugueseTreasures = [2, 3, 4];
        G.spanishTreasureRow = [];

        expect(worldPiracy(G, context([1, 5, 5]), {captain: "drake", target: "portugal"})).toBeUndefined();
        // A client view hides the Portuguese values (rule 6.3) but keeps the count
        // the piracy reward depends on.
        const view = VirginQueenGameDef.playerView!(G, context(), "1") as VQGame;
        expect(view.portugueseTreasures).toBeUndefined();
        expect(view.portugueseTreasureCount).toBe(3);
        expect(worldPiracyChoices(view).map((option) => option.id))
            .toEqual(["reward:treasure", "reward:vp"]);
    });

    it("draws a Portuguese treasure at random for the piracy reward", () => {
        const G = game();
        G.powers.england.cp = 10;
        G.worldCaptains.drake = {power: "england", location: "guineaCoast", damaged: false, colony: false};
        G.worldControls.guineaCoastColony = "spain";
        G.portugueseTreasures = [2, 3, 4];
        G.spanishTreasureRow = [];

        // Defense die 1, then two hits; the reward die picks box 3 (value 4).
        expect(worldPiracy(G, context([1, 5, 5, 3]), {captain: "drake", target: "portugal"})).toBeUndefined();
        expect(chooseWorldPiracy(G, context(), {choice: "reward:treasure"})).toBeUndefined();

        expect(G.portugueseTreasures).toEqual([2, 3]);
        expect(G.worldCaptains.drake.treasureValues).toEqual([4]);
    });

    it("lets Spain choose the reward when Drake is not present", () => {
        const G = game();
        G.powers.england.cp = 10;
        G.worldCaptains.hawkins = {power: "england", location: "northAtlantic", damaged: false, colony: false};
        G.worldControls.florida = "spain";
        G.worldColonies.florida = "spain";
        G.spanishTreasureRow = [5];

        expect(worldPiracy(G, context([1, 6, 6, 6]), {captain: "hawkins"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("reward");
        expect(worldPiracyResponderPower(G)).toBe("spain");
        const choice = worldPiracyChoices(G)[0].id;

        // England does not decide the reward when Drake is absent.
        expect(chooseWorldPiracy(G, context(), {choice})).toBe(INVALID_MOVE);
        expect(chooseWorldPiracy(G, context([], "1"), {choice})).toBeUndefined();
    });

    it("lets Drake spend a piracy hit to repair his damaged expedition", () => {
        const G = game();
        preparePirate(G);
        G.worldPatrols = {northAtlantic: 1};
        G.spanishTreasureRow = [];

        // Defense die 6 damages Drake; three piracy sixes leave three hits.
        expect(worldPiracy(G, context([6, 6, 6, 6]), {captain: "drake"})).toBeUndefined();
        expect(G.worldCaptains.drake.damaged).toBe(true);
        expect(worldPiracyChoices(G).map((option) => option.id)).toContain("reward:repair");

        expect(chooseWorldPiracy(G, context(), {choice: "reward:repair"})).toBeUndefined();

        expect(G.worldCaptains.drake.damaged).toBe(false);
    });

    it("lets the expedition owner choose which excess loot treasure to discard", () => {
        const G = game();
        preparePirate(G);
        G.worldCaptains.drake.treasureValues = [1, 2];
        G.spanishTreasureRow = [5];
        G.worldPatrols = {};

        expect(worldPiracy(G, context([6, 6, 6, 6]), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("reward");
        expect(G.pendingWorldPiracy?.hits).toBe(3);

        expect(chooseWorldPiracy(G, context(), {choice: "reward:treasure"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("discard");
        expect(worldPiracyChoices(G).map((option) => option.id))
            .toEqual(["discard:0", "discard:1", "discard:2"]);

        // The owner can keep the new 5 CP treasure and discard an old one.
        expect(chooseWorldPiracy(G, context(), {choice: "discard:0"})).toBeUndefined();
        expect(G.worldCaptains.drake.treasureValues).toEqual([2, 5]);
        expect(G.pendingWorldPiracy?.step).toBe("reward");

        let guard = 0;
        while (G.pendingWorldPiracy !== undefined && guard++ < 10) {
            expect(chooseWorldPiracy(G, context(), {choice: worldPiracyChoices(G)[0].id})).toBeUndefined();
        }
        expect(G.pendingWorldPiracy).toBeUndefined();
        expect(G.worldCaptains.drake.treasureValues).toEqual([2, 5]);
    });
});
