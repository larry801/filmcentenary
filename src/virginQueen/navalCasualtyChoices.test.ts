import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {
    armadaAbsorbChoices, chooseArmadaAbsorb, chooseNavalLoss, navalLossChoices, resolveNavalCombatEnemy,
} from "./navalCombat";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (values: number[] = [], player = "2"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    settlementTrace: {dice: [], involved: [], next: []},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** England's two galleons attack Spain's galley and galleon in the Channel. */
const prepare = (G: VQGame): void => {
    for (const zone of Object.values(G.seaZones)) {
        delete zone.naval.england;
        delete zone.naval.spain;
    }
    G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
    G.seaZones.englishChannel.naval.spain = {galley: 1, galleon: 1, racebuilt: 0, corsair: 0};
    G.powers.england.cards = [];
    G.powers.spain.cards = [];
};

// England rolls two hits; Spain rolls none.
const battleDice = (spanishDice: number): number[] => [6, 6, 1, 1, ...new Array(spanishDice).fill(1)];

const continuation = {kind: "combat" as const, attacker: "england" as const, intercepted: false};

describe("interactive naval casualties (rule 16.2 step 8)", () => {
    it("lets Spain choose which of its ships is removed", () => {
        const G = game();
        prepare(G);
        resolveNavalCombatEnemy(G, context(battleDice(3)), "englishChannel", "england", "spain", continuation);

        expect(G.pendingNavalCasualties).toMatchObject({
            location: "englishChannel", side: "defender", step: "ships", decider: "spain",
        });
        expect(navalLossChoices(G).map((choice) => choice.kind)).toEqual(["galley", "galleon"]);
        expect(G.pendingNavalCasualties!.hits.defender).toBe(2);

        expect(chooseNavalLoss(G, context([], "0"), {kind: "galleon"})).toBe("INVALID_MOVE");
        expect(chooseNavalLoss(G, context([], ownerOf(G, "spain")!), {kind: "galleon"})).toBeUndefined();

        // The chosen ship is the one that leaves play; the other remains and
        // must retreat (the caller supplied a battle continuation).
        expect(G.seaZones.englishChannel.naval.spain?.galleon).toBe(0);
        expect(G.seaZones.englishChannel.naval.spain?.galley).toBe(1);
        expect(G.pendingNavalCasualties).toBeUndefined();
        expect(G.pendingNavalRetreat).toBeDefined();
        expect(G.pendingNavalRetreat!.owners).toEqual(["spain"]);
    });

    it("lets Spain decline Armada absorption and lose a ship instead", () => {
        const G = game();
        prepare(G);
        G.armada = {strength: 4, location: "englishChannel"};
        resolveNavalCombatEnemy(G, context(battleDice(7)), "englishChannel", "england", "spain", continuation);

        expect(G.pendingNavalCasualties).toMatchObject({step: "armada", decider: "spain"});
        expect(armadaAbsorbChoices(G)).toEqual([0, 2]);

        expect(chooseArmadaAbsorb(G, context([], "0"), {absorb: 2})).toBe("INVALID_MOVE");
        expect(chooseArmadaAbsorb(G, context([], ownerOf(G, "spain")!), {absorb: 0})).toBeUndefined();
        expect(G.armada!.strength).toBe(4);
        expect(G.pendingNavalCasualties!.step).toBe("ships");
        expect(chooseNavalLoss(G, context([], ownerOf(G, "spain")!), {kind: "galley"})).toBeUndefined();

        expect(G.armada!.strength).toBe(4);
        expect(G.seaZones.englishChannel.naval.spain).toEqual({galley: 0, galleon: 1, racebuilt: 0, corsair: 0});
    });

    it("lets Spain absorb the hits by downgrading the Armada instead of losing ships", () => {
        const G = game();
        prepare(G);
        G.armada = {strength: 4, location: "englishChannel"};
        resolveNavalCombatEnemy(G, context(battleDice(7)), "englishChannel", "england", "spain", continuation);

        expect(chooseArmadaAbsorb(G, context([], ownerOf(G, "spain")!), {absorb: 2})).toBeUndefined();

        // Two hits absorb one level; the Armada is now strength 2 and its ships
        // are untouched, so no further casualty window opens.
        expect(G.armada!.strength).toBe(2);
        expect(G.seaZones.englishChannel.naval.spain).toEqual({galley: 1, galleon: 1, racebuilt: 0, corsair: 0});
        expect(G.pendingNavalCasualties).toBeUndefined();
        expect(G.pendingNavalRetreat).toBeDefined();
    });

    it("does not auto-absorb an odd hit with the Armada while Spanish ships remain", () => {
        const G = game();
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.spain = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.powers.england.cards = [];
        G.powers.spain.cards = [];
        G.armada = {strength: 4, location: "englishChannel"};
        // One attacking hit against five defending dice (galley + Armada).
        resolveNavalCombatEnemy(G, context([6, 1, 1, 1, 1, 1, 1, 1, 1]),
            "englishChannel", "england", "spain", continuation);

        // There is no whole level to absorb and ships remain, so the odd hit
        // must be taken on the Spanish galley; the Armada stays at strength 4.
        expect(G.armada!.strength).toBe(4);
        expect(G.seaZones.englishChannel.naval.spain).toBeUndefined();
        expect(G.pendingNavalCasualties).toBeUndefined();
    });
});
