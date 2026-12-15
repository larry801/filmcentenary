import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {LAND_NEIGHBORS} from "./mapData";
import {landMoveIssue} from "./movement";
import {
    fieldBattle,
    formationFullyReserved,
    formationMoveBlocked,
    hasUnblockedLandAt,
    setupGame,
} from "./util";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => {
    const G = setupGame(context());
    G.activePower = "england";
    G.powers.england.cp = 5;
    G.impulse = 3;
    for (const space of Object.values(G.spaces)) {
        delete space.land.england;
        delete space.land.france;
        space.leaders = space.leaders.filter((id) => !["alba", "orange", "navarre"].includes(id));
    }
    return G;
};

describe("rule 13.1 lost field battle restriction applies per formation", () => {
    it("blocks only the formation that lost the battle", () => {
        const G = game();
        G.spaces.dover.control = "england";
        G.spaces.dover.unrest = false;
        G.spaces.calais.control = "france";
        G.spaces.calais.unrest = false;
        G.spaces.calais.land.england = {regular: 2, merc: 0, cav: 0};
        G.spaces.calais.land.france = {regular: 2, merc: 0, cav: 0};
        G.spaces.london.control = "england";
        G.spaces.london.unrest = false;
        G.spaces.london.land.england = {regular: 1, merc: 0, cav: 0};

        const result = fieldBattle(G, context(), "calais", "england", ["france"], "dover");

        expect(result.winner).toBe("defender");
        expect(G.spaces.dover.land.england?.regular).toBe(2);
        expect(G.lostBattleImpulse?.formations).toEqual([
            {owner: "england", space: "dover", units: {regular: 2, merc: 0, cav: 0}, leaders: []},
        ]);
        expect(formationMoveBlocked(G, "england", "dover", {regular: 1}, [])).toBe(true);
        expect(formationMoveBlocked(G, "england", "dover", {regular: 0}, [])).toBe(false);
        expect(formationMoveBlocked(G, "england", "london", {regular: 1}, [])).toBe(false);
        expect(formationFullyReserved(G, "england", "dover")).toBe(true);
        expect(formationFullyReserved(G, "england", "london")).toBe(false);
        expect(hasUnblockedLandAt(G, "england", "dover")).toBe(false);
        expect(hasUnblockedLandAt(G, "england", "london")).toBe(true);

        const doverTarget = (LAND_NEIGHBORS.dover ?? []).find((entry) => !entry.pass)?.id;
        const londonTarget = (LAND_NEIGHBORS.london ?? []).find((entry) => !entry.pass)?.id;
        expect(doverTarget).toBeDefined();
        expect(londonTarget).toBeDefined();
        for (const id of [doverTarget!, londonTarget!]) {
            G.spaces[id].control = "england";
            G.spaces[id].unrest = false;
            delete G.spaces[id].siege;
        }
        expect(landMoveIssue(G, "england", {
            from: "dover", to: doverTarget!, units: {regular: 1, merc: 0, cav: 0}, leaders: [],
        })).toBe("illegalTarget");
        expect(landMoveIssue(G, "england", {
            from: "london", to: londonTarget!, units: {regular: 1, merc: 0, cav: 0}, leaders: [],
        })).toBeUndefined();

        // Legacy saves keep the old power-wide restriction shape.
        G.lostBattleImpulse = {impulse: G.impulse, owners: ["england"]};
        expect(hasUnblockedLandAt(G, "england", "london")).toBe(false);
        expect(formationMoveBlocked(G, "england", "london", {regular: 1}, [])).toBe(true);
    });
});
