import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {
    chooseNavalAfterRollCard, chooseNavalCombatCard, resolveNavalCombatEnemy,
} from "./navalCombat";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (player = "2"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    settlementTrace: {dice: [], involved: [], next: []},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame(context());

const prepare = (englandCards: string[]): VQGame => {
    const G = game();
    for (const zone of Object.values(G.seaZones)) {
        delete zone.naval.england;
        delete zone.naval.spain;
    }
    G.seaZones.tyrrhenian.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
    G.seaZones.tyrrhenian.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
    G.powers.england.cards = [...englandCards];
    G.powers.spain.cards = [];
    return G;
};

describe("formal naval Combat-card declarations", () => {
    it("pauses before naval dice, then after the roll for Galleasses", () => {
        const G = prepare(["vq-009", "vq-040", "vq-012"]);
        resolveNavalCombatEnemy(G, context(), "tyrrhenian", "england", "spain", undefined);

        expect(G.pendingNavalCards).toMatchObject({
            location: "tyrrhenian", attacker: "england", enemy: "spain", responder: "england",
        });
        expect(G.lastRolls ?? "").toBe("");
        expect(G.powers.england.cards).toEqual(["vq-009", "vq-040", "vq-012"]);

        const englandSeat = ownerOf(G, "england")!;
        expect(chooseNavalCombatCard(G, context("4"), {choice: "vq-009"})).toBe("INVALID_MOVE");
        expect(chooseNavalCombatCard(G, context(englandSeat), {choice: "vq-009"})).toBeUndefined();
        expect(chooseNavalCombatCard(G, context(englandSeat), {choice: "vq-040"})).toBeUndefined();
        expect(G.powers.england.cards).toEqual(["vq-012"]);
        expect(chooseNavalCombatCard(G, context(englandSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingNavalCards).toBeUndefined();
        // The base + declared #9/#40 dice are rolled before the post-roll #12 choice.
        expect(G.pendingNavalAfterRoll).toMatchObject({location: "tyrrhenian", attacker: "england", responder: "england"});
        expect(G.lastRolls ?? "").toBe("");

        expect(chooseNavalAfterRollCard(G, context("4"), {choice: "vq-012"})).toBe("INVALID_MOVE");
        expect(chooseNavalAfterRollCard(G, context(englandSeat), {choice: "vq-012"})).toBeUndefined();
        expect(G.powers.england.cards).toEqual([]);
        expect(chooseNavalAfterRollCard(G, context(englandSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingNavalAfterRoll).toBeUndefined();
        // 2 dice for the galleon + 2 from Fire Ships + 4 from Tilbury + 3 from Galleasses.
        expect(G.lastRolls).toMatch(/0 hits \(11 dice\) vs .+ 0 hits \(2 dice\)/);
        expect(G.discard).toEqual(expect.arrayContaining(["vq-009", "vq-040", "vq-012"]));
    });

    it("leaves every declined card in hand", () => {
        const G = prepare(["vq-009", "vq-040", "vq-012"]);
        resolveNavalCombatEnemy(G, context(), "tyrrhenian", "england", "spain", undefined);
        const englandSeat = ownerOf(G, "england")!;
        expect(chooseNavalCombatCard(G, context(englandSeat), {choice: "done"})).toBeUndefined();
        expect(G.pendingNavalAfterRoll?.responder).toBe("england");
        expect(chooseNavalAfterRollCard(G, context(englandSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingNavalAfterRoll).toBeUndefined();
        expect(G.powers.england.cards).toEqual(["vq-009", "vq-040", "vq-012"]);
        expect(G.lastRolls).toMatch(/\(2 dice\) vs .+ \(2 dice\)/);
    });
});
