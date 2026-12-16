import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {ownerOf} from "./ownership";
import {assaultSpace, chooseAssaultCard, setWar, setupGame} from "./util";

const context = (player = "3"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    settlementTrace: {dice: [], involved: [], next: []},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame(context());

const fortifyGhent = (G: VQGame): void => {
    G.impulse = 2;
    G.spaces.ghent.control = "spain";
    G.spaces.ghent.siege = {by: "france", sinceImpulse: 1};
    G.spaces.ghent.land.spain = {regular: 1, merc: 0, cav: 0};
    G.spaces.ghent.land.france = {regular: 6, merc: 4, cav: 0};
    G.spaces.brussels.control = "france";
    G.spaces.mons.control = "france";
    G.spaces.mons.unrest = false;
    G.spaces.brussels.unrest = false;
    G.powers.france.cp = 10;
    G.powers.spain.cards = [];
    G.powers.france.cards = [];
    setWar(G, "france", "spain");
};

describe("formal assault Combat-card declarations", () => {
    it("pauses before dice and applies the declared Desperate Assault", () => {
        const G = game();
        fortifyGhent(G);
        G.powers.france.cards = ["vq-007"];
        assaultSpace(G, context(), "france", "ghent");

        expect(G.pendingAssaultCards).toMatchObject({space: "ghent", attacker: "france", responder: "france"});
        expect(G.lastRolls ?? "").toBe("");
        expect(G.powers.france.cards).toEqual(["vq-007"]);

        const franceSeat = ownerOf(G, "france")!;
        expect(chooseAssaultCard(G, context("4"), {choice: "vq-007"})).toBe("INVALID_MOVE");
        expect(chooseAssaultCard(G, context(franceSeat), {choice: "vq-007"})).toBeUndefined();
        expect(G.powers.france.cards).toEqual([]);
        expect(chooseAssaultCard(G, context(franceSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingAssaultCards).toBeUndefined();
        expect(G.lastRolls).toContain("Assault on Ghent:");
        expect(G.log.join("\n")).toContain("强攻");
        expect(G.discard).toEqual(expect.arrayContaining(["vq-007"]));
    });

    it("leaves a declined card in hand", () => {
        const G = game();
        fortifyGhent(G);
        G.powers.france.cards = ["vq-040"];
        assaultSpace(G, context(), "france", "ghent");
        const franceSeat = ownerOf(G, "france")!;
        expect(chooseAssaultCard(G, context(franceSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingAssaultCards).toBeUndefined();
        expect(G.powers.france.cards).toEqual(["vq-040"]);
        expect(G.log.join("\n")).not.toContain("Tilbury");
        expect(G.lastRolls).toContain("Assault on Ghent:");
    });

    it("lets the defender declare Flooding, which lifts the siege before dice", () => {
        const G = game();
        fortifyGhent(G);
        G.powers.spain.cards = ["vq-039"];
        assaultSpace(G, context(), "france", "ghent");

        expect(G.pendingAssaultCards?.responder).toBe("spain");
        const spainSeat = ownerOf(G, "spain")!;
        expect(chooseAssaultCard(G, context(spainSeat), {choice: "vq-039"})).toBeUndefined();
        expect(chooseAssaultCard(G, context(spainSeat), {choice: "done"})).toBeUndefined();

        expect(G.pendingAssaultCards).toBeUndefined();
        expect(G.spaces.ghent.siege).toBeUndefined();
        expect(G.powers.spain.cards).toEqual([]);
        expect(G.log.join("\n")).toContain("Flooding");
    });
});
