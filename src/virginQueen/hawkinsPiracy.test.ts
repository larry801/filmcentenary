import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {worldPiracy} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const prepareHawkins = (G: VQGame): void => {
    G.worldCaptains.hawkins = {power: "england", location: "guineaCoast", damaged: false, colony: false};
    G.worldControls.guineaCoastColony = "spain";
    G.powers.england.cp = 10;
};

describe("John Hawkins piracy rating", () => {
    it("takes a -1 VP marker when no die is 4-6", () => {
        const G = game();
        prepareHawkins(G);
        // #59's bonus only applies "during these actions", the 5 CP the card
        // grants, so the event has to be in play for the marker to be taken.
        G.hawkinsBonus = true;
        const vp = G.powers.england.bonusVp;
        const lowContext = {...context(), random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards}} as unknown as Ctx;

        expect(worldPiracy(G, lowContext, {captain: "hawkins"})).toBeUndefined();

        expect(G.powers.england.bonusVp).toBe(vp - 1);
    });

    it("uses piracy 2 on the Guinea Coast", () => {
        const G = game();
        prepareHawkins(G);
        G.hawkinsBonus = true;

        expect(worldPiracy(G, context(), {captain: "hawkins"})).toBeUndefined();

        const dice = G.lastRolls.match(/\[([^\]]+)\]/)?.[1].split(",") ?? [];
        expect(dice).toHaveLength(3);
    });

    it("keeps the printed rating and no Slave Trader marker without the event", () => {
        const G = game();
        prepareHawkins(G);
        // No #59 event played: Hawkins pirates at his printed rating of 1, so
        // only the 2 base dice are rolled, and a failed roll costs no VP.
        const vp = G.powers.england.bonusVp;
        const lowContext = {...context(), random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards}} as unknown as Ctx;

        expect(worldPiracy(G, lowContext, {captain: "hawkins"})).toBeUndefined();

        const dice = G.lastRolls.match(/\[([^\]]+)\]/)?.[1].split(",") ?? [];
        expect(dice).toHaveLength(2);
        expect(G.powers.england.bonusVp).toBe(vp);
    });
});
