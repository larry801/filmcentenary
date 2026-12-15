import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {capitalOf, setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "4",
    playerID: "4",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Polish Royal Election (card #86)", () => {
    it("can specify bids for all three powers", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086", "vq-020"];
        G.powers.france.cards = ["vq-001"];
        G.powers.spain.cards = [];
        G.powers.spain.treasures = [1];
        G.powers.hre.treasures = [];
        const vp = G.powers.france.bonusVp;

        expect(playCard(G, context(), {cardId: "vq-086", asEvent: true, target: "france:vq-001|hre:vq-020|spain:treasure:1"})).toBeUndefined();

        expect(G.powers.france.bonusVp).toBe(vp + 2);
        expect(G.powers.france.cards).not.toContain("vq-001");
        expect(G.powers.hre.cards).not.toContain("vq-020");
        expect(G.powers.spain.treasures).not.toContain(1);
    });

    it("can choose a specific treasure bid", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086"];
        G.powers.france.cards = ["vq-001"];
        G.powers.france.treasures = [1];
        G.powers.spain.cards = [];
        G.powers.hre.treasures = [];
        G.powers.spain.treasures = [];
        const vp = G.powers.france.bonusVp;

        expect(playCard(G, context(), {cardId: "vq-086", asEvent: true, target: "france:treasure:1"})).toBeUndefined();

        expect(G.powers.france.bonusVp).toBe(vp + 2);
        expect(G.powers.france.cards).toContain("vq-001");
        expect(G.powers.france.treasures).not.toContain(1);
    });

    it("allows a treasure to be bid", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086"];
        G.powers.france.cards = [];
        G.powers.france.treasures = [2];
        G.powers.spain.cards = [];
        G.powers.hre.treasures = [];
        G.powers.spain.treasures = [];
        const vp = G.powers.france.bonusVp;

        expect(playCard(G, context(), {cardId: "vq-086", asEvent: true})).toBeUndefined();

        expect(G.powers.france.bonusVp).toBe(vp + 2);
        expect(G.powers.france.treasures).not.toContain(2);
    });

    it("allows a home card to be bid", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086"];
        G.powers.france.cards = ["vq-001"];
        G.powers.spain.cards = [];
        G.powers.hre.treasures = [];
        G.powers.spain.treasures = [];
        const vp = G.powers.france.bonusVp;

        expect(playCard(G, context(), {cardId: "vq-086", asEvent: true})).toBeUndefined();

        expect(G.powers.france.bonusVp).toBe(vp + 2);
        expect(G.powers.france.cards).not.toContain("vq-001");
    });

    it("ends the Polish war without an election roll when nobody contributes", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086"];
        G.powers.france.cards = [];
        G.powers.spain.cards = [];
        G.powers.hre.treasures = [];
        G.powers.spain.treasures = [];
        G.foreignWars.hre = {power: "hre", cardId: "vq-086", enemy: "Poland", enemyUnits: 3,
            units: {regular: 0, merc: 0, cav: 0}, winnerVp: false, status: "active"};
        const vp = G.powers.france.bonusVp;

        expect(playCard(G, context(), {cardId: "vq-086", asEvent: true})).toBeUndefined();

        expect(G.foreignWars.hre).toBeUndefined();
        expect(G.powers.france.bonusVp).toBe(vp);
        expect(G.removed).toContain("vq-086");
    });

    it("returns the Polish War force, restores the card modifier, and awards a War Winner VP when marked", () => {
        const G = game();
        G.powers.hre.cards = ["vq-086"];
        G.powers.france.cards = [];
        G.powers.spain.cards = [];
        G.powers.hre.treasures = [];
        G.powers.spain.treasures = [];
        // Use a low die so nobody wins the election itself.
        const lowContext = {...context(), random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards}} as unknown as Ctx;
        const capital = capitalOf(G, "hre")!;
        const regularsBefore = G.spaces[capital].land.hre?.regular ?? 0;
        const cardModifier = G.powers.hre.cardModifier;
        const vp = G.powers.hre.bonusVp;
        if (G.leaders.zrinyi !== undefined) G.leaders.zrinyi.location = "foreignWar";
        G.foreignWars.hre = {power: "hre", cardId: "vq-072", enemy: "Poland", enemyUnits: 5,
            units: {regular: 2, merc: 1, cav: 1}, leaderId: "zrinyi", winnerVp: true, status: "active"};

        expect(playCard(G, lowContext, {cardId: "vq-086", asEvent: true})).toBeUndefined();

        expect(G.foreignWars.hre).toBeUndefined();
        expect(G.spaces[capital].land.hre?.regular ?? 0).toBe(regularsBefore + 2);
        expect(G.spaces[capital].land.hre?.merc ?? 0).toBeGreaterThanOrEqual(1);
        expect(G.leaders.zrinyi?.location).toBe(capital);
        expect(G.powers.hre.cardModifier).toBe(cardModifier + 1);
        expect(G.powers.hre.bonusVp).toBe(vp + 1);
        expect(G.discard).toContain("vq-072");
        expect(G.removed).toContain("vq-086");
    });
});
