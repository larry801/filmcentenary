import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {battleOptions, chooseBattle, startBattle} from "./combat";
import {ownerOf} from "./ownership";
import {isSeaZone, setupGame} from "./util";

const context = (values: number[] = [], playerID = "0"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** Resolve a battle by always taking the first legal option (or `done`). */
const resolveBattle = (G: VQGame, ctx: Ctx, onStep?: (step: string) => void): void => {
    for (let step = 0; step < 30 && G.pendingBattle !== undefined; step++) {
        const battle = G.pendingBattle;
        onStep?.(battle.step);
        const options = battleOptions(G);
        const choice = options.find((entry) => entry.id === "done") ?? options[0];
        expect(choice).toBeDefined();
        chooseBattle(G, {...ctx, playerID: ownerOf(G, battle.responding)}, {choice: choice.id});
    }
};

describe("naval retreat from a port (rule 16.2 step 9)", () => {
    it("retreats to a sea zone even when another, non-enemy fleet is there", () => {
        // France attacks the English fleet inside the port of London.  The
        // attacker always retreats from a port battle (win or lose), to a sea
        // zone connected to the port that is free of *enemy* naval units.  A
        // neutral HRE fleet does not block that retreat.
        const values = new Array(24).fill(1);
        const G = game();
        G.spaces.london.control = "england";
        G.spaces.london.naval = {
            france: {galley: 3, galleon: 0, racebuilt: 0, corsair: 0},
            england: {galley: 1, galleon: 0, racebuilt: 0, corsair: 0},
        };
        // London's only sea zone; HRE is not at war with France.
        G.seaZones.northSea.naval.hre = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        expect(G.powers.france.wars.includes("hre")).toBe(false);

        startBattle(G, context(values), "naval", "london", "france", ["england"], "northSea");

        const retreats: string[] = [];
        resolveBattle(G, context(values), (step) => {
            if (step === "retreat") retreats.push(...battleOptions(G).map((entry) => entry.id));
        });

        expect(G.pendingBattle).toBeUndefined();
        expect(retreats.length).toBeGreaterThan(0);
        const destinations = retreats.map((id) => id.replace("retreat:", ""));
        expect(destinations.every((id) => isSeaZone(id))).toBe(true);
        expect(G.seaZones.northSea.naval.france).toEqual({galley: 3, galleon: 0, racebuilt: 0, corsair: 0});
    });
});

describe("assault dice in the interactive battle engine (rule 15.1)", () => {
    const prepare = (): VQGame => {
        const G = game();
        G.spaces.ghent.control = "spain";
        G.spaces.ghent.leaders = [];
        G.spaces.ghent.land = {
            france: {regular: 10, merc: 0, cav: 0},
            spain: {regular: 1, merc: 0, cav: 0},
        };
        return G;
    };

    const rollAssault = (G: VQGame): {attacker: number; defender: number} => {
        startBattle(G, context(), "assault", "ghent", "france", ["spain"], "ghent");
        // Attacker declares cards (none), then the defender does; the roll
        // happens when the defender finishes.
        chooseBattle(G, {...context(), playerID: ownerOf(G, "france")!}, {choice: "done"});
        chooseBattle(G, {...context(), playerID: ownerOf(G, "spain")!}, {choice: "done"});
        return {
            attacker: G.pendingBattle!.rolls!.attacker.length,
            defender: G.pendingBattle!.rolls!.defender.length,
        };
    };

    it("caps the assaulting formation at its command capacity before halving", () => {
        // Ten regulars with no leader form a capacity-4 formation; against a
        // garrison that halves to 2 dice (not ten halved to 5).
        expect(rollAssault(prepare()).attacker).toBe(2);
    });

    it("adds the Ravelin science bonus to the defender's dice", () => {
        const base = prepare();
        const baseline = rollAssault(base);

        const ravelin = prepare();
        ravelin.powers.spain.scienceBonuses = ["ravelin"];
        const boosted = rollAssault(ravelin);

        expect(boosted.defender).toBe(baseline.defender + 1);
    });
});
