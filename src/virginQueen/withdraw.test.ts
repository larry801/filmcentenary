import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame, landCount} from "./constant/general";
import {chooseWithdraw, continueMove, endImpulse, moveLand, recruit, stopContinue} from "./moves";
import {setupGame} from "./util";

const context = (player = "3"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const prepare = (G: VQGame): void => {
    G.powers.france.cp = 2;
    G.spaces.paris.land.france = {regular: 2, merc: 0, cav: 0};
    G.spaces.orleans.control = "england";
    G.spaces.orleans.land = {england: {regular: 3, merc: 0, cav: 0}};
    G.spaces.orleans.unrest = false;
    for (const id of ["bourges", "tours", "blois", "chartres"]) {
        if (G.spaces[id] !== undefined) {
            G.spaces[id].control = "france";
            G.spaces[id].land = {};
            G.spaces[id].unrest = false;
        }
    }
};

describe("withdraw into fortifications (rule 13.4)", () => {
    it("blocks unrelated actions until withdrawal and continuation are settled", () => {
        const G = game();
        prepare(G);
        G.powers.france.cardPlayed = true;
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        expect(endImpulse(G, context())).toBe(INVALID_MOVE);
        expect(recruit(G, context(), {space: "paris", kind: "merc"})).toBe(INVALID_MOVE);
        expect(chooseWithdraw(G, context(), {withdraw: true})).toBe(INVALID_MOVE);
        expect(G.pendingWithdraw).toBeDefined();
        chooseWithdraw(G, context("2"), {withdraw: true});
        expect(G.pendingContinue).toBeDefined();
        expect(endImpulse(G, context())).toBe(INVALID_MOVE);
        expect(recruit(G, context(), {space: "paris", kind: "merc"})).toBe(INVALID_MOVE);
        expect(stopContinue(G, context())).toBeUndefined();
        expect(endImpulse(G, context())).toBeUndefined();
    });

    it("offers the attacker a 1 CP continuation after the defenders withdraw", () => {
        const G = game();
        prepare(G);

        expect(moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []})).toBeUndefined();

        expect(G.pendingWithdraw).toMatchObject({active: "france", defender: "england", space: "orleans", origin: "paris"});
        expect(chooseWithdraw(G, context("2"), {withdraw: true})).toBeUndefined();
        expect(G.pendingContinue).toMatchObject({power: "france", origin: "paris", space: "orleans"});
        expect(G.spaces.orleans.land.france.regular).toBe(2);
        expect(G.powers.france.cp).toBe(1);
    });

    it("continues into an adjacent empty space and spends 1 CP", () => {
        const G = game();
        prepare(G);
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        chooseWithdraw(G, context("2"), {withdraw: true});

        expect(continueMove(G, context(), {to: "bourges"})).toBeUndefined();

        expect(G.pendingContinue).toBeUndefined();
        expect(G.spaces.orleans.land.france).toBeUndefined();
        expect(G.spaces.bourges.land.france.regular).toBe(2);
        expect(G.powers.france.cp).toBe(0);
    });

    it("lets the defender fight a field battle instead of withdrawing", () => {
        const G = game();
        prepare(G);
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});

        expect(chooseWithdraw(G, context("2"), {withdraw: false})).toBeUndefined();

        expect(G.pendingWithdraw).toBeUndefined();
        expect(G.log.join("\n")).toContain("Field battle");
    });

    it("fights the field battle the continuation runs into (rule 13.4)", () => {
        const G = game();
        prepare(G);
        // Chartres borders Orleans and holds a lone English stack, so the
        // continuation is a Move action into enemy units (rule 13.1 allows it).
        G.spaces.chartres.control = "england";
        G.spaces.chartres.unrest = false;
        G.spaces.chartres.land = {england: {regular: 1, merc: 0, cav: 0}};
        G.spaces.chartres.leaders = [];
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        chooseWithdraw(G, context("2"), {withdraw: true});

        expect(continueMove(G, context(), {to: "chartres"})).toBeUndefined();

        // The continuation is a normal arrival: the moving formation enters and
        // the field battle then runs.  A continuation used to teleport into the
        // space and resolve nothing.
        expect(G.pendingContinue).toBeUndefined();
        // Rule 14 step 2: the moving formation's two units are the attacker's
        // dice, which proves the arrival used the continuation's stack.
        expect(G.log.join("\n")).toContain("Field battle: 法国");
    });

    it("eliminates the formation forced back into the fortification (rule 13.4)", () => {
        const G = game();
        prepare(G);
        // Chartres holds a strong English stack, so the continuation loses the
        // field battle and would be forced back into Orleans — the fortress it
        // continued from.  Rule 13.4: "[however, if they are later forced to
        // retreat from this new space back into the fortified space, they are
        // eliminated]".
        G.spaces.chartres.control = "england";
        G.spaces.chartres.unrest = false;
        G.spaces.chartres.land = {england: {regular: 6, merc: 0, cav: 0}};
        G.spaces.chartres.leaders = [];
        const dice = (values: number[]): Ctx => ({
            ...context(), random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
        } as unknown as Ctx);
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        chooseWithdraw(G, context("2"), {withdraw: true});

        // Attacker rolls two 1s, the 6 English regulars one hit each.
        expect(continueMove(G, dice([1, 1, 5, 1, 1, 1, 1, 1]), {to: "chartres"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("forced to retreat into the fortification it continued from");
        expect(G.spaces.chartres.land.france).toBeUndefined();
        // The survivors are gone, not returned to the fortress they came from.
        expect(G.spaces.orleans.land.france).toBeUndefined();
    });

    it("pauses for interception when the continuation runs into an enemy (rule 13.2/13.4)", () => {
        const G = game();
        prepare(G);
        // Chartres is empty and friendly; Rouen, beside Chartres, holds an
        // English stack, so the continuation can be intercepted before entry.
        G.spaces.chartres.control = "france";
        G.spaces.chartres.unrest = false;
        G.spaces.chartres.land = {};
        G.spaces.rouen.control = "england";
        G.spaces.rouen.unrest = false;
        G.spaces.rouen.land = {england: {regular: 1, merc: 0, cav: 0}};
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        chooseWithdraw(G, context("2"), {withdraw: true});

        // Hotseat clients provide the events API, so interception pauses on an
        // interactive window instead of resolving automatically.
        const hotseat = (player = "3"): Ctx => ({
            ...context(player),
            events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
        } as unknown as Ctx);
        expect(continueMove(G, hotseat(), {to: "chartres"})).toBeUndefined();

        // A continuation is a full Move action, so the adjacent enemy stack
        // gets its interception window before the formation enters.  A
        // continuation used to teleport past this step entirely.
        expect(G.pendingLandIntercept).toBeDefined();
        expect(G.pendingLandIntercept!.to).toBe("chartres");
        expect(G.spaces.chartres.land.france).toBeUndefined();
    });

    it("returns to the origin without spending CP", () => {
        const G = game();
        prepare(G);
        moveLand(G, context(), {from: "paris", to: "orleans", units: {regular: 2}, leaders: []});
        chooseWithdraw(G, context("2"), {withdraw: true});

        expect(stopContinue(G, context())).toBeUndefined();

        expect(G.pendingContinue).toBeUndefined();
        expect(G.spaces.orleans.land.france).toBeUndefined();
        expect(landCount(G.spaces.paris.land.france)).toBe(2);
        expect(G.powers.france.cp).toBe(1);
    });
});
