import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseBattle, startBattle} from "./combat";
import {playCard} from "./moves";
import {setupGame} from "./util";
import {eventTargetOptions} from "./eventTargets";
import {branchParamValues, eventBranchChoice, eventBranchTarget} from "./eventBranches";

const context = (playerID: string): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context("0"), phase: "action"} as Ctx);

describe("Reiters (card #13)", () => {
    it("places two mercenaries for a non-Ottoman defender", () => {
        const G = game();
        G.powers.england.cards = ["vq-013"];
        G.spaces.london.control = "england";
        G.spaces.london.unrest = false;
        G.spaces.london.siege = undefined;
        G.spaces.london.land = {england: {regular: 1, merc: 0, cav: 0}};
        G.spaces.calais.land.spain = {regular: 1, merc: 0, cav: 0};

        startBattle(G, context("1"), "field", "london", "spain", ["england"], "calais");
        chooseBattle(G, context("2"), {choice: "fight"});
        chooseBattle(G, context("1"), {choice: "done"});
        expect(chooseBattle(G, context("2"), {choice: "card:vq-013"})).toBeUndefined();

        expect(G.spaces.london.land.england?.merc).toBe(2);
    });

    it("places four mercenaries near the HRE", () => {
        const G = game();
        G.powers.england.cards = ["vq-013"];
        G.spaces.brussels.control = "england";
        G.spaces.brussels.unrest = false;
        G.spaces.brussels.siege = undefined;
        G.spaces.brussels.land = {england: {regular: 1, merc: 0, cav: 0}};
        G.spaces.calais.land.spain = {regular: 1, merc: 0, cav: 0};

        startBattle(G, context("1"), "field", "brussels", "spain", ["england"], "calais");
        chooseBattle(G, context("2"), {choice: "fight"});
        chooseBattle(G, context("1"), {choice: "done"});
        expect(chooseBattle(G, context("2"), {choice: "card:vq-013"})).toBeUndefined();

        expect(G.spaces.brussels.land.england?.merc).toBe(4);
    });

    it("plays as an event to place two mercenaries (four near the HRE)", () => {
        const G = game();
        G.powers.england.cards = ["vq-013"];
        G.spaces.london.control = "england";
        G.spaces.london.unrest = false;
        G.spaces.london.siege = undefined;
        G.spaces.london.land = {};
        expect(playCard(G, context("2"), {cardId: "vq-013", asEvent: true, target: "london"})).toBeUndefined();
        expect(G.spaces.london.land.england?.merc).toBe(2);

        const G2 = game();
        G2.powers.england.cards = ["vq-013"];
        G2.spaces.brussels.control = "england";
        G2.spaces.brussels.unrest = false;
        G2.spaces.brussels.siege = undefined;
        G2.spaces.brussels.land = {};
        expect(playCard(G2, context("2"), {cardId: "vq-013", asEvent: true, target: "brussels"})).toBeUndefined();
        expect(G2.spaces.brussels.land.england?.merc).toBe(4);
    });

    it("lets the Ottoman remove two mercenaries as an event", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        G.spaces.sofia.land.ottoman = {regular: 0, merc: 2, cav: 0};
        expect(playCard(G, context("0"), {cardId: "vq-013", asEvent: true, target: "sofia"})).toBeUndefined();
        expect(G.spaces.sofia.land.ottoman?.merc ?? 0).toBe(0);
    });

    it("lets the Ottoman remove two mercenaries anywhere", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        G.spaces.belgrade.land.ottoman = {regular: 1, merc: 0, cav: 0};
        G.spaces.belgrade.land.spain = {regular: 1, merc: 0, cav: 0};
        for (const space of Object.values(G.spaces)) {
            for (const stack of Object.values(space.land)) {
                if (stack !== undefined) stack.merc = 0;
            }
        }
        G.spaces.sofia.land.ottoman = {regular: 0, merc: 2, cav: 0};

        startBattle(G, context("1"), "field", "belgrade", "spain", ["ottoman"], "budapest");
        chooseBattle(G, context("0"), {choice: "fight"});
        chooseBattle(G, context("1"), {choice: "done"});
        expect(chooseBattle(G, context("0"), {choice: "card:vq-013"})).toBeUndefined();

        expect(G.spaces.sofia.land.ottoman?.merc ?? 0).toBe(0);
    });

    it("lets the Ottoman split the two mercenary losses between stacks", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        G.spaces.sofia.land.ottoman = {regular: 0, merc: 2, cav: 0};
        G.spaces.brussels.land.spain = {regular: 0, merc: 2, cav: 0};

        expect(playCard(G, context("0"), {cardId: "vq-013", asEvent: true,
            target: "sofia:ottoman|brussels:spain"})).toBeUndefined();

        expect(G.spaces.sofia.land.ottoman?.merc ?? 0).toBe(1);
        expect(G.spaces.brussels.land.spain?.merc ?? 0).toBe(1);
    });

    it("removes from the named stack instead of the first stack in map order", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        for (const space of Object.values(G.spaces)) {
            for (const stack of Object.values(space.land)) {
                if (stack !== undefined) stack.merc = 0;
            }
        }
        G.spaces.brussels.land.spain = {regular: 0, merc: 2, cav: 0};
        G.spaces.sofia.land.ottoman = {regular: 0, merc: 2, cav: 0};

        expect(playCard(G, context("0"), {cardId: "vq-013", asEvent: true, target: "sofia:ottoman"})).toBeUndefined();

        expect(G.spaces.sofia.land.ottoman?.merc ?? 0).toBe(0);
        expect(G.spaces.brussels.land.spain?.merc ?? 0).toBe(2);
    });

    it("rejects an Ottoman loss target that names a stack without mercenaries", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        G.spaces.sofia.land.ottoman = {regular: 2, merc: 0, cav: 0};

        expect(playCard(G, context("0"), {cardId: "vq-013", asEvent: true, target: "sofia:ottoman"}))
            .toBe("INVALID_MOVE");
        expect(G.powers.ottoman.cards).toContain("vq-013");
        expect(G.spaces.sofia.land.ottoman?.regular).toBe(2);
    });

    it("offers every Ottoman mercenary stack as a choice", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-013"];
        G.spaces.sofia.land.ottoman = {regular: 0, merc: 2, cav: 0};
        G.spaces.brussels.land.spain = {regular: 0, merc: 3, cav: 0};

        const options = eventTargetOptions(G, "vq-013", "ottoman").map((option) => option.value);
        expect(options).toContain("sofia:ottoman");
        expect(options).toContain("brussels:spain");

        const choice = eventBranchChoice(G, "vq-013", "ottoman", 6)!;
        const branch = choice.branches[0];
        // Blank second pick: both mercenaries come from the first stack.
        const defaults = branchParamValues(branch);
        expect(eventBranchTarget([branch], {[branch.id]: defaults})).toBe(defaults.first);
        expect(defaults.second).toBe("");
        const split = branchParamValues(branch, {first: "sofia:ottoman", second: "brussels:spain"});
        expect(eventBranchTarget([branch], {[branch.id]: split})).toBe("sofia:ottoman|brussels:spain");
    });
});
