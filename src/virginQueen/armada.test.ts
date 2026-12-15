import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {armadaTransport, loadArmada, moveNaval, playCard, unloadArmada, upgradeArmada} from "./moves";
import {applyNavalCombatLosses, navalCombatDice, retreatNaval} from "./navalCombat";
import {navalBlockadeSatisfied, rebuildArmada, setWar, setupGame, winter} from "./util";

const context = (values: number[] = [], player = "1"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Spanish Armada (rule 23.2)", () => {
    it("places the Armada and grants 5 CP from the home card", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-099")) G.powers.spain.cards.push("vq-099");
        G.spaces.seville.control = "spain";
        G.spaces.seville.unrest = false;
        G.powers.spain.cp = 0;

        expect(playCard(G, context(), {cardId: "vq-099", asEvent: true})).toBeUndefined();

        expect(G.armada).toEqual({strength: 2, location: "seville"});
        expect(G.powers.spain.cp).toBe(5);
    });

    it("grants 7 CP when the Armada is already on the map", () => {
        const G = game();
        if (!G.powers.spain.cards.includes("vq-099")) G.powers.spain.cards.push("vq-099");
        G.armada = {strength: 4, location: "seville"};
        G.powers.spain.cp = 0;

        expect(playCard(G, context(), {cardId: "vq-099", asEvent: true})).toBeUndefined();

        expect(G.armada.strength).toBe(4);
        expect(G.powers.spain.cp).toBe(7);
    });

    it("upgrades only in a legal port and only up to strength 8", () => {
        const G = game();
        G.armada = {strength: 2, location: "seville"};
        G.powers.spain.cp = 6;

        expect(upgradeArmada(G, context())).toBeUndefined();
        expect(G.armada.strength).toBe(4);
        expect(G.powers.spain.cp).toBe(3);

        G.armada.location = "englishChannel";
        expect(upgradeArmada(G, context())).toBe(INVALID_MOVE);
    });

    it("adds its strength to naval dice and absorbs hits before ships", () => {
        const G = game();
        G.armada = {strength: 4, location: "englishChannel"};
        G.seaZones.englishChannel.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(navalCombatDice(G, "englishChannel", ["spain"], false)).toBe(6);

        expect(applyNavalCombatLosses(G, "englishChannel", ["spain"], 2, false, [])).toBe(0);
        expect(G.armada.strength).toBe(2);
        expect(G.seaZones.englishChannel.naval.spain.galleon).toBe(1);

        expect(applyNavalCombatLosses(G, "englishChannel", ["spain"], 2, false, [])).toBe(0);
        expect(G.armada).toBeUndefined();
        expect(G.seaZones.englishChannel.naval.spain.galleon).toBe(1);
    });

    it("moves by itself without a Spanish naval stack", () => {
        const G = game();
        G.powers.spain.cp = 1;
        G.armada = {strength: 2, location: "englishChannel"};

        expect(moveNaval(G, context([6, 6]), {from: "englishChannel", to: "northSea"})).toBeUndefined();

        expect(G.armada.location).toBe("northSea");
    });

    it("loads and unloads land units up to its strength", () => {
        const G = game();
        G.armada = {strength: 2, location: "seville"};
        G.spaces.seville.land.spain = {regular: 3, merc: 0, cav: 0};

        expect(loadArmada(G, context())).toBeUndefined();
        expect(G.armada.land).toEqual({regular: 2, merc: 0, cav: 0});
        expect(G.spaces.seville.land.spain).toEqual({regular: 1, merc: 0, cav: 0});

        expect(unloadArmada(G, context())).toBeUndefined();
        expect(G.armada.land).toBeUndefined();
        expect(G.spaces.seville.land.spain.regular).toBe(3);
    });

    it("moves land between the Armada at sea and an adjacent port", () => {
        const G = game();
        G.powers.spain.cp = 2;
        G.armada = {strength: 2, location: "englishChannel"};
        G.spaces.portsmouth.control = "spain";
        G.spaces.portsmouth.land.spain = {regular: 3, merc: 0, cav: 0};

        expect(armadaTransport(G, context(), {port: "portsmouth", direction: "load"})).toBeUndefined();
        expect(G.armada.land).toEqual({regular: 2, merc: 0, cav: 0});
        expect(G.spaces.portsmouth.land.spain.regular).toBe(1);

        expect(armadaTransport(G, context(), {port: "portsmouth", direction: "unload"})).toBeUndefined();
        expect(G.armada.land).toBeUndefined();
        expect(G.spaces.portsmouth.land.spain.regular).toBe(3);
        expect(G.powers.spain.cp).toBe(0);
    });

    it("retreats with a Spanish fleet and returns to port in winter", () => {
        const G = game();
        G.armada = {strength: 2, location: "englishChannel"};
        G.seaZones.englishChannel.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.spaces.portsmouth.control = "spain";

        expect(retreatNaval(G, "englishChannel", ["spain"])).toBe(true);
        expect(G.armada.location).not.toBe("englishChannel");
        expect(G.spaces[G.armada.location]).toBeDefined();

        G.armada.location = "bayOfBiscay";
        G.spaces.corunna.control = "spain";
        winter(G, context([], "1"));
        expect(G.seaZones[G.armada.location as keyof VQGame["seaZones"]]).toBeUndefined();
    });

    it("intercepts alone from an adjacent sea zone", () => {
        const G = game();
        setWar(G, "france", "spain");
        G.powers.france.cp = 1;
        for (const space of Object.values(G.spaces)) delete space.naval.england;
        G.armada = {strength: 4, location: "northSea"};
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6, 6, 6, 6, 6], "3"), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.armada.location).toBe("englishChannel");
        expect(G.log.join("\n")).toContain("intercepts the naval move");
    });

    it("avoids battle alone from a sea zone", () => {
        const G = game();
        setWar(G, "france", "spain");
        G.powers.france.cp = 1;
        for (const space of Object.values(G.spaces)) delete space.naval.england;
        G.armada = {strength: 4, location: "englishChannel"};
        G.spaces.portsmouth.control = "spain";
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6], "3"), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.armada.location).not.toBe("englishChannel");
        expect(G.spaces[G.armada.location]).toBeDefined();
    });

    it("rebuilds at strength 2 on its Turn Track year", () => {
        const G = game();
        G.spaces.seville.control = "spain";
        G.armadaReturn = G.year;

        rebuildArmada(G);

        expect(G.armada).toEqual({strength: 2, location: "seville"});
        expect(G.armadaReturn).toBeUndefined();
    });

    it("trims excess land when the Armada loses strength", () => {
        const G = game();
        G.armada = {strength: 4, location: "englishChannel", land: {regular: 4, merc: 0, cav: 0}};

        applyNavalCombatLosses(G, "englishChannel", ["spain"], 2, false, []);

        expect(G.armada.strength).toBe(2);
        expect(G.armada.land?.regular).toBe(2);
    });

    it("contributes half its strength to a naval blockade", () => {
        const G = game();
        G.impulse = 2;
        G.powers.spain.cp = 1;
        G.spaces.portsmouth.control = "england";
        G.spaces.portsmouth.siege = {by: "spain", sinceImpulse: 0};
        G.spaces.portsmouth.land = {england: {regular: 1, merc: 0, cav: 0}, spain: {regular: 3, merc: 0, cav: 0}};
        G.spaces.dover.control = "spain";
        G.spaces.dover.land.spain = {regular: 1, merc: 0, cav: 0};
        G.spaces.portsmouth.naval = {england: {galley: 0, galleon: 1, racebuilt: 0, corsair: 0}};
        G.armada = {strength: 4, location: "englishChannel"};

        expect(navalBlockadeSatisfied(G, "spain", "portsmouth")).toBe(true);
        delete G.armada;
        expect(navalBlockadeSatisfied(G, "spain", "portsmouth")).toBe(false);
    });

    it("moves with a Spanish naval stack from its location", () => {
        const G = game();
        G.powers.spain.cp = 1;
        G.armada = {strength: 2, location: "englishChannel"};
        G.seaZones.englishChannel.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6]), {from: "englishChannel", to: "northSea"})).toBeUndefined();

        expect(G.armada.location).toBe("northSea");
    });

    it("loads and unloads Spanish army leaders freely in port", () => {
        const G = game();
        G.armada = {strength: 2, location: "seville"};
        G.spaces.seville.land.spain = {regular: 1, merc: 0, cav: 0};
        G.spaces.seville.leaders = ["alba"];
        G.leaders.alba = {id: "alba", location: "seville"};

        expect(loadArmada(G, context())).toBeUndefined();
        expect(G.armada.leaders).toEqual(["alba"]);
        expect(G.leaders.alba.location).toBe("armada");
        expect(G.spaces.seville.leaders).toEqual([]);

        expect(unloadArmada(G, context())).toBeUndefined();
        expect(G.armada.leaders).toBeUndefined();
        expect(G.leaders.alba.location).toBe("seville");
        expect(G.spaces.seville.leaders).toEqual(["alba"]);
        expect(G.spaces.seville.land.spain?.regular).toBe(1);
    });

    it("carries a leader-led formation of more than five units across the sea", () => {
        const G = game();
        G.powers.spain.cp = 2;
        G.armada = {strength: 8, location: "englishChannel"};
        G.spaces.portsmouth.control = "spain";
        G.spaces.portsmouth.land.spain = {regular: 6, merc: 0, cav: 0};
        G.spaces.portsmouth.leaders = ["alba"];
        G.leaders.alba = {id: "alba", location: "portsmouth"};

        expect(armadaTransport(G, context(), {port: "portsmouth", direction: "load"})).toBeUndefined();
        expect(G.armada.land).toEqual({regular: 6, merc: 0, cav: 0});
        expect(G.armada.leaders).toEqual(["alba"]);
        expect(G.leaders.alba.location).toBe("armada");

        expect(armadaTransport(G, context(), {port: "portsmouth", direction: "unload"})).toBeUndefined();
        expect(G.spaces.portsmouth.land.spain?.regular).toBe(6);
        expect(G.leaders.alba.location).toBe("portsmouth");
    });

    it("limits a leaderless Armada transport formation to five units", () => {
        const G = game();
        G.powers.spain.cp = 1;
        G.armada = {strength: 8, location: "englishChannel"};
        G.spaces.portsmouth.control = "spain";
        G.spaces.portsmouth.land.spain = {regular: 6, merc: 0, cav: 0};

        expect(armadaTransport(G, context(), {port: "portsmouth", direction: "load"})).toBeUndefined();
        expect(G.armada.land?.regular).toBe(5);
        expect(G.spaces.portsmouth.land.spain?.regular).toBe(1);
    });

    it("keeps aboard leaders with the Armada when it moves, retreats and winters", () => {
        const G = game();
        G.powers.spain.cp = 1;
        G.armada = {strength: 2, location: "englishChannel", leaders: ["alba"]};
        G.leaders.alba = {id: "alba", location: "armada"};

        expect(moveNaval(G, context([6, 6]), {from: "englishChannel", to: "northSea"})).toBeUndefined();
        expect(G.armada.location).toBe("northSea");
        expect(G.leaders.alba.location).toBe("armada");

        G.spaces.dover.control = "spain";
        expect(retreatNaval(G, "northSea", ["spain"])).toBe(true);
        expect(G.leaders.alba.location).toBe("armada");

        G.armada.location = "bayOfBiscay";
        G.spaces.corunna.control = "spain";
        winter(G, context([], "1"));
        expect(G.spaces[G.armada.location]).toBeDefined();
        expect(G.leaders.alba.location).toBe("armada");
        expect(G.armada.leaders).toEqual(["alba"]);
    });

    it("disposes of aboard leaders when the Armada is eliminated", () => {
        const G = game();
        G.armada = {strength: 2, location: "englishChannel", leaders: ["alba"]};
        G.leaders.alba = {id: "alba", location: "armada"};
        applyNavalCombatLosses(G, "englishChannel", ["spain"], 2, false, [], "england");
        expect(G.armada).toBeUndefined();
        expect(G.leaders.alba.location).toBe("captured");
        expect(G.leaders.alba.capturedBy).toBe("england");
    });
});
