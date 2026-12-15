import {Ctx} from "boardgame.io";
import {POWER_INFO, Power, VQGame} from "./constant/general";
import {KEY_SPACES} from "./mapData";
import {drawCount, rulerStats, setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "0",
    playerID: "0",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

const setKeys = (G: VQGame, power: Power, count: number): void => {
    for (const id of KEY_SPACES) {
        G.spaces[id].control = "independent";
        G.spaces[id].unrest = false;
    }
    for (const id of KEY_SPACES.slice(0, count)) G.spaces[id].control = power;
};

describe("printed power-card card quotas", () => {
    it("matches the Cards and VP Per Key tables on the power cards", () => {
        expect(POWER_INFO.ottoman.drawByKeys).toEqual([1, 2, 2, 2, 3, 3, 4, 4, 5, 5]);
        expect(POWER_INFO.spain.drawByKeys).toEqual([1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
        expect(POWER_INFO.england.drawByKeys).toEqual([1, 2, 2, 2, 3, 3, 4]);
        expect(POWER_INFO.france.drawByKeys).toEqual([1, 2, 2, 3, 3, 3, 4, 4, 4, 5]);
        expect(POWER_INFO.hre.drawByKeys).toEqual([1, 2, 3, 3, 4, 4, 5, 5]);
    });

    it("deals the table count plus the ruler bonus for every key count", () => {
        const G = game();
        for (const power of ["ottoman", "spain", "england", "france", "hre"] as const) {
            const table = POWER_INFO[power].drawByKeys;
            const bonus = rulerStats(G, power).cardBonus;
            for (let keys = 0; keys < table.length; keys++) {
                setKeys(G, power, keys);
                expect(drawCount(G, power)).toBe(Math.max(1, table[keys] + bonus));
            }
        }
    });
});
