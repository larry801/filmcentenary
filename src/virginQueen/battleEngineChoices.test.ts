import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {LAND_NEIGHBORS} from "./mapData";
import {chooseBattle, startBattle} from "./combat";
import {chooseFieldRetreat} from "./moves";
import {ownerOf} from "./ownership";
import {deactivateMajor, setupGame} from "./util";

const context = (values: number[] = [], playerID = "0", numPlayers = 6): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers,
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const choose = (G: VQGame, ctx: Ctx, choice: string): void | "INVALID_MOVE" => {
    const seat = ownerOf(G, G.pendingBattle!.responding)!;
    return chooseBattle(G, {...ctx, playerID: seat}, {choice});
};

/** Spain attacks four English regulars in the fortified city of London. */
const fortifiedBattle = (G: VQGame): void => {
    G.spaces.london.control = "england";
    G.spaces.london.fortress = true;
    G.spaces.london.unrest = false;
    G.spaces.london.siege = undefined;
    G.spaces.london.leaders = [];
    G.spaces.london.land = {
        england: {regular: 4, merc: 0, cav: 0},
        spain: {regular: 6, merc: 0, cav: 0},
    };
    G.spaces.calais.control = "spain";
    G.spaces.calais.land = {};
    G.spaces.calais.leaders = [];
    for (const neighbor of LAND_NEIGHBORS.london ?? []) {
        if (neighbor.id === "calais") continue;
        G.spaces[neighbor.id].control = "england";
        G.spaces[neighbor.id].land = {};
        G.spaces[neighbor.id].leaders = [];
        G.spaces[neighbor.id].unrest = false;
        G.spaces[neighbor.id].siege = undefined;
    }
    G.powers.england.cards = [];
    G.powers.spain.cards = [];
};

// Six attacking dice (one hit) then five defending dice (no hits): Spain wins
// the field battle but England keeps three units, so 14.1 withdrawal applies.
const battleDice = (): number[] => [6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];

describe("interactive battle engine decisions", () => {
    it("lets the losing defender choose how many units withdraw into a fortress (14.1)", () => {
        const G = game();
        fortifiedBattle(G);
        const ctx = context(battleDice());
        startBattle(G, ctx, "field", "london", "spain", ["england"], "calais");

        expect(choose(G, ctx, "fight")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(G.pendingBattle!.rolls).toBeDefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "loss:england:regular")).toBeUndefined();

        const pending = G.pendingFieldRetreat;
        expect(pending).toBeDefined();
        expect(pending!.space).toBe("london");
        expect(pending!.canWithdraw).toBe(true);
        expect(pending!.defenderMajor).toBe("england");
        expect(G.spaces.london.land.england.regular).toBe(3);
        expect(G.pendingBattle!.step).toBe("retreat");

        const englandSeat = ownerOf(G, "england")!;
        // Withdrawing all three survivors leaves no external retreat.
        expect(chooseFieldRetreat(G, {...ctx, playerID: englandSeat}, {keep: {regular: 3}})).toBeUndefined();
        expect(G.pendingFieldRetreat).toBeUndefined();
        expect(G.pendingBattle).toBeUndefined();
        expect(G.spaces.london.land.england.regular).toBe(3);
        // Six besiegers against three inside: London is now under siege.
        expect(G.spaces.london.siege).toBeDefined();
        expect(G.log.join("\n")).toContain("3 defender(s) withdraw into the fortifications.");
    });

    it("routes the part of the stack left outside to the chosen retreat space", () => {
        const G = game();
        fortifiedBattle(G);
        const ctx = context(battleDice());
        startBattle(G, ctx, "field", "london", "spain", ["england"], "calais");
        expect(choose(G, ctx, "fight")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "done")).toBeUndefined();
        expect(choose(G, ctx, "loss:england:regular")).toBeUndefined();

        const pending = G.pendingFieldRetreat!;
        const destination = pending.destinations[0];
        expect(destination).toBeDefined();
        expect(chooseFieldRetreat(G, {...ctx, playerID: ownerOf(G, "england")!},
            {keep: {regular: 1}, destination})).toBeUndefined();

        expect(G.spaces.london.land.england.regular).toBe(1);
        expect(G.spaces[destination].land.england).toEqual({regular: 2, merc: 0, cav: 0});
        expect(G.pendingBattle).toBeUndefined();
    });

    it("does not invent a substitute defender for a seatless controller", () => {
        const G = setupGame({...context([], "0", 2), phase: "action"} as Ctx, {scenario: "campaign"});
        deactivateMajor(G, "ottoman");
        // A deactivated Ottoman controls London but has no seat at all.
        expect(ownerOf(G, "ottoman")).toBeUndefined();
        G.spaces.london.control = "ottoman";
        G.spaces.london.land = {
            ottoman: {regular: 2, merc: 0, cav: 0},
            spain: {regular: 5, merc: 0, cav: 0},
        };
        G.spaces.london.leaders = [];
        G.spaces.london.siege = undefined;
        G.spaces.calais.control = "spain";
        G.spaces.calais.land = {};

        const ctx = context([], "0", 2);
        startBattle(G, ctx, "field", "london", "spain", ["ottoman"], "calais");

        expect(G.pendingBattle).toBeDefined();
        // Rule 15.1 / 14.1: the space's controller defends, even without a seat.
        expect(G.pendingBattle!.defender).toBe("ottoman");
        expect(G.pendingBattle!.defenders).toEqual(["ottoman"]);
        // Its own steps auto-resolve; the battle must not wait for a seat that
        // does not exist and must never be handed to another power.
        expect(ownerOf(G, G.pendingBattle!.responding)).toBeDefined();
        expect(G.pendingBattle!.responding).not.toBe("ottoman");
    });

    it("delegates an independent garrison's defense to the automatic rules engine", () => {
        const G = game();
        G.spaces.bayonne.control = "independent";
        G.spaces.bayonne.land = {
            independent: {regular: 2, merc: 0, cav: 0},
            spain: {regular: 6, merc: 0, cav: 0},
        };
        G.spaces.bayonne.leaders = ["alba"];
        G.leaders.alba = {id: "alba", location: "bayonne"};
        G.spaces.bayonne.siege = {by: "spain", besiegers: ["spain"], sinceImpulse: 3};
        G.spaces.bayonne.unrest = false;
        G.impulse = 4;
        const ctx = context([...new Array(20).fill(6), ...new Array(10).fill(1)]);
        startBattle(G, ctx, "assault", "bayonne", "spain", ["independent"], "bayonne");

        // No Power controls the independent garrison, so the battle must not
        // be addressed to a substitute defender.
        expect(G.pendingBattle).toBeUndefined();
        expect(G.spaces.bayonne.control).toBe("spain");
        expect(G.log.join("\n")).toContain("Assault on Bayonne");
    });
});
