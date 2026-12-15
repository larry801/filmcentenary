import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseConversionNullify, playCard} from "./moves";
import {setupGame} from "./util";

const context = (dice: number[] = []): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => dice.shift() ?? 2, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);
const unrestCount = (G: VQGame): number =>
    Object.values(G.spaces).filter((space) => space.unrest).length;

describe("Tridentine Catechism (card #70)", () => {
    it("makes all eight attempts in one batch across the two chosen areas", () => {
        const G = game();
        G.powers.spain.cards = ["vq-070"];

        expect(playCard(G, context([2, 2, 2, 2, 2, 2, 2]),
            {cardId: "vq-070", asEvent: true, target: "england:france"})).toBeUndefined();

        expect(G.pendingConversion).toBeUndefined();
        expect(G.lastRolls).toBe("catholic conversions in England + France: [6, 2, 2, 2, 2, 2, 2, 2]");
        expect(G.log.filter((line) => line.includes("conversions in")).length).toBe(1);
    });

    it("requires two distinct struggle areas", () => {
        const G = game();
        G.powers.spain.cards = ["vq-070"];

        expect(playCard(G, context(), {cardId: "vq-070", asEvent: true})).toBe("INVALID_MOVE");
        expect(playCard(G, context(), {cardId: "vq-070", asEvent: true, target: "england"})).toBe("INVALID_MOVE");
        expect(playCard(G, context(), {cardId: "vq-070", asEvent: true, target: "england:england"})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-070");
    });

    it("takes one Unrest marker for the whole eight-die batch", () => {
        const G = game();
        G.powers.spain.cards = ["vq-070"];
        const before = unrestCount(G);

        // First die is automatically 6; the next die is 1, so Step 4 offers
        // the Unrest choice for the complete batch.
        expect(playCard(G, context([1, 4, 4, 2, 2, 2, 2]),
            {cardId: "vq-070", asEvent: true, target: "england:france"})).toBeUndefined();
        expect(G.pendingConversion?.areas).toEqual(["england", "france"]);
        expect(G.pendingConversion?.dice).toHaveLength(8);

        expect(chooseConversionNullify(G, context(), {downgrade: "none"})).toBeUndefined();
        expect(unrestCount(G)).toBe(before + 1);
        expect(G.log.filter((line) => line.includes("conversions in")).length).toBe(1);
    });
});
