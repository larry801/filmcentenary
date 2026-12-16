import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {ownerOf} from "./ownership";
import {chooseFieldBattleCard, fieldBattle, setupGame} from "./util";

const trace = (): Ctx => ({settlementTrace: {dice: [], involved: [], next: []}} as unknown as Ctx);
const context = (player = "1"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    settlementTrace: {dice: [], involved: [], next: []},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame(context());

const prepare = (cards: {spain: string[]; england: string[]}): VQGame => {
    const G = game();
    G.activePower = "spain";
    G.powers.spain.cards = [...cards.spain];
    G.powers.england.cards = [...cards.england];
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
    return G;
};

describe("formal field battle Combat-card declaration", () => {
    it("pauses before dice for the attacker to declaration, and only consumes declared cards", () => {
        const G = prepare({spain: ["vq-008", "vq-040"], england: ["vq-040"]});
        fieldBattle(G, context(), "london", "spain", ["england"], "calais");

        expect(G.pendingFieldCards).toMatchObject({space: "london", attacker: "spain", responder: "spain"});
        expect(G.pendingFieldCards?.cards).toEqual({});
        expect(G.lastRolls ?? "").toBe("");
        expect(G.powers.spain.cards).toEqual(["vq-008", "vq-040"]);

        const spainSeat = ownerOf(G, "spain")!;
        const englandSeat = ownerOf(G, "england")!;
        expect(chooseFieldBattleCard(G, context("4"), {choice: "vq-008"})).toBe("INVALID_MOVE");
        expect(chooseFieldBattleCard(G, context(spainSeat), {choice: "vq-008"})).toBeUndefined();
        expect(G.powers.spain.cards).toEqual(["vq-040"]);
        expect(chooseFieldBattleCard(G, context(spainSeat), {choice: "done"})).toBeUndefined();
        expect(G.pendingFieldCards?.responder).toBe("england");
        expect(chooseFieldBattleCard(G, context(englandSeat), {choice: "vq-040"})).toBeUndefined();
        expect(chooseFieldBattleCard(G, context(englandSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingFieldCards).toBeUndefined();
        // Only #8 (Spain) and #40 (England) were declared: #40 remains in Spain's hand.
        expect(G.powers.spain.cards).toEqual(["vq-040"]);
        expect(G.powers.england.cards).toEqual([]);
        expect(G.discard).toEqual(expect.arrayContaining(["vq-008", "vq-040"]));
        expect(G.lastRolls).toMatch(/\(4 dice\) vs 1 defenders \d+ hits \(6 dice\)/);
    });

    it("leaves all cards in hand when both sides decline to declare any", () => {
        const G = prepare({spain: ["vq-008"], england: ["vq-040"]});
        fieldBattle(G, context(), "london", "spain", ["england"], "calais");
        expect(chooseFieldBattleCard(G, context(ownerOf(G, "spain")!), {choice: "done"})).toBeUndefined();
        expect(chooseFieldBattleCard(G, context(ownerOf(G, "england")!), {choice: "done"})).toBeUndefined();

        expect(G.pendingFieldCards).toBeUndefined();
        expect(G.powers.spain.cards).toEqual(["vq-008"]);
        expect(G.powers.england.cards).toEqual(["vq-040"]);
        expect(G.lastRolls).toContain("Field battle:");
    });
});
