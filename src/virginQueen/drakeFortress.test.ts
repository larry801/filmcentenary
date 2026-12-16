import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseWorldPiracy, worldPiracy, worldPiracyChoices} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** Set up a piracy roll with a 6 and a Spanish fortress in the same zone. */
const ready = (combined: boolean): VQGame => {
    const G = game();
    G.worldCaptains.drake = {
        power: "england", location: "northAtlantic", damaged: false, colony: false,
        ...(combined ? {companion: "hawkins", drakeHawkins: true} : {}),
    };
    G.worldControls.atlanticCoast = "spain";
    G.worldFortresses = {atlanticCoast: "spain"};
    G.powers.england.cp = 10;
    return G;
};

describe("#106 Drake / Hawkins fortification destruction", () => {
    it("an ordinary Drake expedition does not destroy a fortress on a 6", () => {
        const G = ready(false);

        expect(worldPiracy(G, context(), {captain: "drake"})).toBeUndefined();

        expect(G.pendingWorldPiracy?.step).not.toBe("fortress");
        expect(G.worldFortresses.atlanticCoast).toBe("spain");
    });

    it("the joint Drake/Hawkins expedition chooses a Spanish fortress to destroy on a 6", () => {
        const G = ready(true);

        expect(worldPiracy(G, context(), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("fortress");
        expect(worldPiracyChoices(G).map((option) => option.id))
            .toEqual(["destroy:atlanticCoast", "skip"]);

        expect(chooseWorldPiracy(G, context(), {choice: "destroy:atlanticCoast"})).toBeUndefined();

        expect(G.worldFortresses.atlanticCoast).toBeUndefined();
        expect(G.log.join("\n")).toContain("destroys the Spanish fortress");
    });

    it("keeps the #106 option after Hawkins is removed from the joint expedition", () => {
        const G = ready(true);
        delete G.worldCaptains.drake.companion;

        expect(worldPiracy(G, context(), {captain: "drake"})).toBeUndefined();
        expect(G.pendingWorldPiracy?.step).toBe("fortress");
    });

    it("may decline to destroy the fortress", () => {
        const G = ready(true);

        expect(worldPiracy(G, context(), {captain: "drake"})).toBeUndefined();
        expect(chooseWorldPiracy(G, context(), {choice: "skip"})).toBeUndefined();

        expect(G.worldFortresses.atlanticCoast).toBe("spain");
        expect(G.pendingWorldPiracy?.step).not.toBe("fortress");
    });
});
