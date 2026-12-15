import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {resolveNavalCombatEnemy} from "./navalCombat";
import {fieldBattle, setupGame} from "./util";

const context = (player = "0"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

const fieldDice = (withCards: boolean): {G: VQGame; attackerDice: number; defenderDice: number} => {
    const G = game();
    G.activePower = "spain";
    G.powers.spain.cards = withCards ? ["vq-008", "vq-040"] : [];
    G.powers.england.cards = withCards ? ["vq-040"] : [];
    for (const space of Object.values(G.spaces)) {
        delete space.land.spain;
        delete space.land.england;
        space.leaders = [];
    }
    G.spaces.london.control = "england";
    G.spaces.london.unrest = false;
    G.spaces.london.land.england = {regular: 1, merc: 0, cav: 0};
    G.spaces.london.land.spain = {regular: 1, merc: 0, cav: 0};
    G.spaces.calais.control = "france";
    G.spaces.calais.unrest = false;
    fieldBattle(G, context(), "london", "spain", ["england"], "calais");
    const match = G.lastRolls.match(/(\d+) hits \((\d+) dice\) vs \d+ defenders \d+ hits \((\d+) dice\)/)!;
    return {G, attackerDice: Number(match[2]), defenderDice: Number(match[3])};
};

const navalDice = (withCards: boolean): {G: VQGame; attackerDice: number; defenderDice: number} => {
    const G = game();
    for (const zone of Object.values(G.seaZones)) {
        delete zone.naval.england;
        delete zone.naval.spain;
    }
    G.seaZones.tyrrhenian.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
    G.seaZones.tyrrhenian.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
    G.powers.england.cards = withCards ? ["vq-009", "vq-040", "vq-012"] : [];
    G.powers.spain.cards = [];
    resolveNavalCombatEnemy(G, context(), "tyrrhenian", "england", "spain");
    const match = G.lastRolls.match(/(\d+) hits \((\d+) dice\) vs .+ \d+ hits \((\d+) dice\)/)!;
    return {G, attackerDice: Number(match[2]), defenderDice: Number(match[3])};
};

describe("formal automatic battles consume held Combat cards", () => {
    it("applies Elite Troops and Tilbury Speech in a field battle", () => {
        const base = fieldDice(false);
        const withCards = fieldDice(true);
        expect(withCards.attackerDice).toBe(base.attackerDice + 3 + 2);
        expect(withCards.defenderDice).toBe(base.defenderDice + 4);
        expect(withCards.G.powers.spain.cards).toEqual([]);
        expect(withCards.G.powers.england.cards).toEqual([]);
        expect(withCards.G.discard).toEqual(expect.arrayContaining(["vq-008", "vq-040"]));
        expect(withCards.G.playedThisTurn?.spain).toEqual(expect.arrayContaining(["vq-008", "vq-040"]));
    });

    it("applies Fire Ships, Tilbury Speech and Venetian Galleasses in a naval battle", () => {
        const base = navalDice(false);
        const withCards = navalDice(true);
        // 2 dice for a sea-zone galleon; #9 adds 2, #40 adds 4 (England), #12 adds 3.
        expect(withCards.attackerDice).toBe(base.attackerDice + 2 + 4 + 3);
        expect(withCards.defenderDice).toBe(base.defenderDice);
        expect(withCards.G.powers.england.cards).toEqual([]);
        expect(withCards.G.discard).toEqual(expect.arrayContaining(["vq-009", "vq-040", "vq-012"]));
    });
});
