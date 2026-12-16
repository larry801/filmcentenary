import {Ctx} from "boardgame.io";
import {VQGame, landCount} from "./constant/general";
import {moveLand} from "./moves";
import {atWar, chooseReliefSplit, chooseReliefWithhold, setupGame} from "./util";

const context = (values: number[] = []): Ctx => ({
    currentPlayer: "3",
    playerID: "3",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), numPlayers: 6} as Ctx);

const besiegeRouen = (G: VQGame, frenchInside: number, englishBesiegers: number): void => {
    G.spaces.rouen.siege = {by: "england", sinceImpulse: 1};
    G.spaces.rouen.land.france = {regular: frenchInside, merc: 0, cav: 0};
    G.spaces.rouen.land.england = {regular: englishBesiegers, merc: 0, cav: 0};
    G.spaces.paris.land.france = {regular: 4, merc: 0, cav: 0};
    G.powers.france.cp = 2;
};

describe("rule 15.2 relief battles: withold units inside the fortification", () => {
    it("pauses for the relief mover to choose units inside that do not participate", () => {
        const G = game();
        besiegeRouen(G, 2, 4);
        expect(atWar(G, "france", "england")).toBe(true);

        expect(moveLand(G, context(), {
            from: "paris", to: "rouen", units: {regular: 4}, leaders: [],
        })).toBeUndefined();

        expect(G.pendingReliefWithhold).toMatchObject({
            space: "rouen", from: "paris", power: "france",
            inside: {regular: 2, merc: 0, cav: 0}, reliefUnits: {regular: 4, merc: 0, cav: 0},
        });
        expect(G.pendingReliefSplit).toBeUndefined();
    });

    it("excludes the withheld units from the dice and restores them inside", () => {
        const G = game();
        besiegeRouen(G, 2, 6);
        expect(moveLand(G, context(), {
            from: "paris", to: "rouen", units: {regular: 4}, leaders: [],
        })).toBeUndefined();

        expect(chooseReliefWithhold(G, context(new Array(20).fill(6)),
            {withhold: {regular: 2}})).toBeUndefined();

        // Only the 4-unit relief force rolled: 4 dice versus 7 besieger dice.
        expect(G.lastRolls).toContain("4 hits (4 dice)");
        expect(G.pendingReliefSplit).toMatchObject({power: "france", pUnits: 2, keepLimit: 2});
        expect(landCount(G.spaces.rouen.land.france)).toBe(2);

        expect(chooseReliefSplit(G, context(), {keep: 0})).toBeUndefined();
        expect(landCount(G.spaces.rouen.land.france)).toBe(0);
        expect(landCount(G.spaces.paris.land.france)).toBe(2);
    });

    it("keeps all inside units fighting when nothing is withheld", () => {
        const G = game();
        besiegeRouen(G, 2, 4);
        expect(moveLand(G, context(), {
            from: "paris", to: "rouen", units: {regular: 4}, leaders: [],
        })).toBeUndefined();

        expect(chooseReliefWithhold(G, context(new Array(20).fill(6)), {})).toBeUndefined();

        expect(G.pendingReliefWithhold).toBeUndefined();
        expect(G.pendingReliefSplit).toBeUndefined();
        expect(G.spaces.rouen.siege).toBeUndefined();
        expect(landCount(G.spaces.rouen.land.england)).toBe(0);
        expect(landCount(G.spaces.rouen.land.france)).toBe(1);
    });

    it("rejects invalid withhold counts and the wrong player", () => {
        const G = game();
        besiegeRouen(G, 2, 4);
        expect(moveLand(G, context(), {
            from: "paris", to: "rouen", units: {regular: 4}, leaders: [],
        })).toBeUndefined();

        expect(chooseReliefWithhold(G, {playerID: "1"} as Ctx, {withhold: {regular: 1}})).toBe("INVALID_MOVE");
        expect(chooseReliefWithhold(G, {playerID: "3"} as Ctx, {withhold: {regular: 3}})).toBe("INVALID_MOVE");
        expect(chooseReliefWithhold(G, {playerID: "3"} as Ctx, {withhold: {merc: 1}})).toBe("INVALID_MOVE");
        expect(G.pendingReliefWithhold).toBeDefined();

        expect(chooseReliefWithhold(G, context(new Array(20).fill(6)),
            {withhold: {regular: 1}})).toBeUndefined();
    });
});
