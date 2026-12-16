import {Ctx} from "boardgame.io";
import {VQGame, navalCount} from "./constant/general";
import {chooseNavalOrder, chooseNavalRetreat, resolveNavalCombat} from "./moves";
import {navalRetreatCandidates, resolveNavalCombatEnemy} from "./navalCombat";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (values: number[] = [], playerID = "3"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const prepare = (): VQGame => {
    const G = game();
    G.seaZones.englishChannel.naval = {france: {galley: 0, galleon: 2, racebuilt: 0, corsair: 0}, england: {galley: 0, galleon: 2, racebuilt: 0, corsair: 0}};
    G.spaces.portsmouth.control = "england";
    G.spaces.plymouth.control = "england";
    G.armada = undefined;
    return G;
};

describe("rule 16.2 step 9 interactive naval retreat", () => {
    it("pauses a beaten fleet for its owner's destination choice after the battle", () => {
        const G = prepare();
        const ctx = context([6, 6, 1, 1, 1, 1, 1, 1]);
        // France scores 2 hits; England scores 0, losing one of its two galleons.
        resolveNavalCombatEnemy(G, ctx, "englishChannel", "france", "england",
            {kind: "combat", attacker: "france", intercepted: false});

        expect(G.pendingNavalRetreat).toMatchObject({location: "englishChannel", decider: "england", owners: ["england"]});
        expect(G.pendingNavalRetreat?.candidates).toEqual(navalRetreatCandidates(G, "englishChannel", ["england"]));
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({value: {[ownerOf(G, "england")!]: "navalRetreatChoice"}});
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(1);

        const candidates = G.pendingNavalRetreat!.candidates;
        const englandSeat = ownerOf(G, "england")!;
        expect(chooseNavalRetreat(G, context([], "3"), {destination: candidates[0]})).toBe("INVALID_MOVE");
        expect(chooseNavalRetreat(G, context([], englandSeat), {destination: "not-a-place"})).toBe("INVALID_MOVE");

        expect(chooseNavalRetreat(G, context([], englandSeat), {destination: candidates[0]})).toBeUndefined();
        expect(G.pendingNavalRetreat).toBeUndefined();
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(0);
    });

    it("continues the enemy list after the chosen retreat via the naval-order continuation", () => {
        const G = prepare();
        G.pendingNavalOrder = {attacker: "france", location: "englishChannel", enemies: ["england"]};
        // Same dice as above: France wins, England must retreat.
        chooseNavalOrder(G, context([6, 6, 1, 1, 1, 1, 1, 1], "3"), {enemy: "england"});

        expect(G.pendingNavalRetreat).toBeDefined();
        expect(G.pendingNavalOrder?.enemies).toEqual([]);
        const destination = G.pendingNavalRetreat!.candidates[0];
        expect(chooseNavalRetreat(G, context([], ownerOf(G, "england")!), {destination})).toBeUndefined();
        expect(G.pendingNavalRetreat).toBeUndefined();
        expect(G.pendingNavalOrder).toBeUndefined();
    });
});
