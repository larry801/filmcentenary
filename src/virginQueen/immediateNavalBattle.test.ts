import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {resolvePendingWarNavalBattle} from "./moves";
import {declareOttomanTributeWar, setWar, setupGame} from "./util";

const context = (phase: "action" | "diplomacy" = "action"): Ctx => ({
    currentPlayer: "0",
    playerID: "0",
    phase,
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

const fleet = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

const clearWar = (G: VQGame, a: "spain" | "england", b: "spain" | "england"): void => {
    G.powers[a].wars = G.powers[a].wars.filter((power) => power !== b);
    G.powers[b].wars = G.powers[b].wars.filter((power) => power !== a);
};

describe("rule 9.4 immediate naval battle after an Action Phase declaration of war", () => {
    it("queues a battle in every shared sea zone with the earlier power as attacker", () => {
        const G = game();
        clearWar(G, "england", "spain");
        G.seaZones.northSea.naval.england = {...fleet};
        G.seaZones.northSea.naval.spain = {...fleet};
        G.seaZones.englishChannel.naval.england = {...fleet};
        G.seaZones.englishChannel.naval.spain = {...fleet};

        setWar(G, "england", "spain", context());

        expect(G.pendingWarNavalBattles).toEqual([
            {attacker: "spain", defender: "england", location: "englishChannel"},
            {attacker: "spain", defender: "england", location: "northSea"},
        ]);
    });

    it("does not queue during Diplomacy, without a shared sea zone, or on a repeat setWar", () => {
        const G = game();
        clearWar(G, "england", "spain");
        setWar(G, "england", "spain", context("diplomacy"));
        expect(G.pendingWarNavalBattles).toBeUndefined();

        clearWar(G, "england", "spain");
        G.seaZones.northSea.naval.england = {...fleet};
        G.spaces.portsmouth.naval.spain = {...fleet};
        setWar(G, "england", "spain", context());
        expect(G.pendingWarNavalBattles).toBeUndefined();

        G.seaZones.northSea.naval.spain = {...fleet};
        setWar(G, "england", "spain", context());
        clearWar(G, "england", "spain");
        setWar(G, "england", "spain", context());
        setWar(G, "england", "spain", context());
        expect(G.pendingWarNavalBattles).toEqual([
            {attacker: "spain", defender: "england", location: "northSea"},
        ]);
    });

    it("counts the Armada as Spanish naval presence", () => {
        const G = game();
        clearWar(G, "england", "spain");
        G.seaZones.northSea.naval.england = {...fleet};
        G.armada = {strength: 4, location: "northSea"};

        setWar(G, "england", "spain", context());

        expect(G.pendingWarNavalBattles).toEqual([
            {attacker: "spain", defender: "england", location: "northSea"},
        ]);
    });

    it("queues from an Action Phase event trigger such as Ottoman Tribute", () => {
        const G = game();
        clearWar(G, "england", "spain");
        clearWar(G, "spain", "england");
        G.powers.ottoman.wars = G.powers.ottoman.wars.filter((power) => power !== "spain");
        G.powers.spain.wars = G.powers.spain.wars.filter((power) => power !== "ottoman");
        G.powers.ottoman.allies = [];
        G.powers.spain.allies = [];
        G.seaZones.northSea.naval.ottoman = {...fleet};
        G.seaZones.northSea.naval.spain = {...fleet};

        declareOttomanTributeWar(G, context(), "spain");

        expect(G.pendingWarNavalBattles).toEqual([
            {attacker: "ottoman", defender: "spain", location: "northSea"},
        ]);
    });

    it("drains the queue and resolves the battle against the chosen enemy", () => {
        const G = game();
        clearWar(G, "england", "spain");
        G.seaZones.northSea.naval.england = {...fleet};
        G.seaZones.northSea.naval.spain = {...fleet};
        G.spaces.portsmouth.control = "spain";
        G.spaces.corunna.control = "spain";
        setWar(G, "england", "spain", context());

        resolvePendingWarNavalBattle(G, context());

        expect(G.pendingWarNavalBattles).toBeUndefined();
        expect(G.lastRolls).toContain("Naval battle at");
    });
});
