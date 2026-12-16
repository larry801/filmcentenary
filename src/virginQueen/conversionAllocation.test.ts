import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseConversionAllocation, chooseConversionNullify} from "./moves";
import {conversionAllocationChoices, resolveConversions, setupGame} from "./util";

const interactiveContext = (values: number[] = []): Ctx => ({
    currentPlayer: "5",
    playerID: "5",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 2, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const game = (): VQGame => setupGame(interactiveContext());

const finishAll = (G: VQGame): void => {
    let guard = 0;
    while (G.pendingConversion !== undefined && guard++ < 30) {
        const options = conversionAllocationChoices(G, G.pendingConversion);
        if (options.length === 0) throw new Error("no conversion choices");
        const result = chooseConversionAllocation(G, interactiveContext(), {choice: options[0].id});
        if (result === "INVALID_MOVE") throw new Error(`choice rejected: ${options[0].id}`);
    }
    if (G.pendingConversion !== undefined) throw new Error("conversion allocation did not finish");
};

describe("rule 18.5 interactive conversion allocation", () => {
    it("pauses a batch without a Step 4 choice for the Step 5 major decision", () => {
        const G = game();
        resolveConversions(G, interactiveContext([6]), "protestant", "protestant", "france", 1);

        const pending = G.pendingConversion!;
        expect(pending.allocation?.majorPending).toBe(1);
        const choices = conversionAllocationChoices(G, pending).map((option) => option.id);
        expect(choices).toContain("save");
        expect(choices.some((id) => id.startsWith("flip:"))).toBe(true);
    });

    it("lets the player save a 6 for Step 6 and use it on a space with a Catholic unit", () => {
        const G = game();
        resolveConversions(G, interactiveContext([6]), "protestant", "protestant", "france", 1);
        expect(G.pendingConversion?.allocation?.majorPending).toBe(1);

        expect(chooseConversionAllocation(G, interactiveContext(), {choice: "save"})).toBeUndefined();
        expect(G.pendingConversion?.allocation?.majorPending).toBe(0);
        expect(G.pendingConversion?.allocation?.savedMajors).toBe(1);

        const choices = conversionAllocationChoices(G, G.pendingConversion!).map((option) => option.id);
        const occupied = choices.filter((id) => id.startsWith("major:"))
            .find((id) => G.spaces[id.slice("major:".length)].land.france !== undefined
                || Object.keys(G.spaces[id.slice("major:".length)].land).length > 0);
        expect(occupied).toBeDefined();
        expect(choices).not.toContain(`minor:${occupied!.slice("major:".length)}`);

        expect(chooseConversionAllocation(G, interactiveContext(), {choice: occupied!})).toBeUndefined();
        expect(G.pendingConversion).toBeUndefined();
        expect(G.spaces[occupied!.slice("major:".length)].religion).toBe("protestant");
    });

    it("lets the player flip a legal space in Step 5 without using a unit allowance", () => {
        const G = game();
        resolveConversions(G, interactiveContext([6]), "protestant", "protestant", "france", 1);
        const flip = conversionAllocationChoices(G, G.pendingConversion!)
            .find((option) => option.id.startsWith("flip:"))!;
        const space = flip.id.slice("flip:".length);
        expect(G.spaces[space].land).toEqual({});
        expect(G.spaces[space].religion).toBe("catholic");

        expect(chooseConversionAllocation(G, interactiveContext(), {choice: flip.id})).toBeUndefined();

        expect(G.spaces[space].religion).toBe("protestant");
        expect(G.pendingConversion).toBeUndefined();
    });

    it("lets the player choose the Unrest space among the spaces converted by this batch", () => {
        const G = game();
        resolveConversions(G, interactiveContext([1, 4]), "protestant", "protestant", "france", 2);
        expect(G.pendingConversion?.allocation?.markers).toBe(1);

        const minor = conversionAllocationChoices(G, G.pendingConversion!)
            .find((option) => option.id.startsWith("minor:"))!;
        const space = minor.id.slice("minor:".length);
        expect(chooseConversionAllocation(G, interactiveContext(), {choice: minor.id})).toBeUndefined();
        expect(G.pendingConversion?.allocation?.converted).toEqual([space]);

        const unrest = conversionAllocationChoices(G, G.pendingConversion!).map((option) => option.id);
        expect(unrest).toEqual([`unrest:${space}`]);
        expect(G.spaces[space].unrest).toBe(false);

        expect(chooseConversionAllocation(G, interactiveContext(), {choice: `unrest:${space}`})).toBeUndefined();
        expect(G.spaces[space].unrest).toBe(true);
        expect(G.pendingConversion).toBeUndefined();
    });

    it("continues from the Step 4 nullify decision into the Step 5-7 allocation", () => {
        const G = game();
        resolveConversions(G, interactiveContext([1, 6, 4, 2]), "protestant", "protestant", "france", 4);
        expect(G.pendingConversion?.allocation).toBeUndefined();

        expect(chooseConversionNullify(G, interactiveContext(), {downgrade: 1})).toBeUndefined();
        expect(G.pendingConversion?.dice).toEqual([1, 5, 4, 2]);
        expect(G.pendingConversion?.allocation?.majorPending).toBe(0);
        expect(G.pendingConversion?.allocation?.minors).toBe(2);
        // The downgrade cancelled the single Unrest marker.
        expect(G.pendingConversion?.allocation?.markers).toBe(0);
    });

    it("drains a queued batch after the interactive allocation of the first batch", () => {
        const G = game();
        const ctx = interactiveContext([6, 4]);
        resolveConversions(G, ctx, "protestant", "protestant", "france", 1);
        resolveConversions(G, ctx, "protestant", "protestant", "france", 1);
        expect(G.pendingConversion?.allocation?.majorPending).toBe(1);
        expect(G.pendingConversionQueue).toHaveLength(1);

        finishAll(G);
        expect(G.pendingConversion).toBeUndefined();
        expect(G.pendingConversionQueue).toBeUndefined();
    });
});
