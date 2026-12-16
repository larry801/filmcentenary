import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {attemptNavalAvoidBattle} from "./navalCombat";
import {chooseNavalAvoid} from "./moves";
import {ownerOf} from "./ownership";
import {isSeaZone, setupGame} from "./util";

const context = (values: number[] = [], playerID = "1"): Ctx & {events: {setActivePlayers: jest.Mock}} => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock}});

const game = (): VQGame => setupGame(context());

const prepare = (): VQGame => {
    const G = game();
    G.seaZones.northSea.naval = {};
    G.seaZones.northSea.naval.spain = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
    G.seaZones.northSea.naval.england = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
    G.powers.spain.wars = [...new Set([...G.powers.spain.wars, "england"])];
    G.powers.england.wars = [...new Set([...G.powers.england.wars, "spain"])];
    G.armada = undefined;
    return G;
};

const navalAt = (G: VQGame, location: string): Record<string, {galley: number} | undefined> =>
    (isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].naval : G.spaces[location].naval) as never;

describe("rule 16.1 step 5 interactive naval avoid battle", () => {
    it("pauses for the enemy owner to choose whether and where to attempt avoid battle", () => {
        const G = prepare();
        const ctx = context([], "1"); // Spain is the active power.
        attemptNavalAvoidBattle(G, ctx, "spain", "northSea");

        expect(G.pendingNavalAvoid).toMatchObject({active: "spain", location: "northSea", defender: "england"});
        const candidates = G.pendingNavalAvoid?.candidates ?? [];
        expect(candidates.length).toBeGreaterThan(0);
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({value: {[ownerOf(G, "england")!]: "navalAvoidChoice"}});

        // Wrong seat and an illegal destination are rejected without changing state.
        expect(chooseNavalAvoid(G, context([], "1"), {attempt: true, destination: candidates[0]})).toBe("INVALID_MOVE");
        expect(chooseNavalAvoid(G, context([], ownerOf(G, "england")!), {attempt: true, destination: "not-a-place"})).toBe("INVALID_MOVE");
        expect(G.pendingNavalAvoid?.defender).toBe("england");
    });

    it("rolls only after the choice and moves the fleet to the chosen destination on success", () => {
        const G = prepare();
        attemptNavalAvoidBattle(G, context([], "1"), "spain", "northSea");
        const candidates = G.pendingNavalAvoid!.candidates!;
        const destination = candidates[candidates.length - 1];
        const englandSeat = ownerOf(G, "england")!;

        expect(chooseNavalAvoid(G, context([6, 6], englandSeat), {
            attempt: true, destination,
        })).toBeUndefined();

        expect(G.pendingNavalAvoid).toBeUndefined();
        expect(navalAt(G, "northSea").england).toBeUndefined();
        expect((navalAt(G, destination).england as {galley: number}).galley).toBe(1);
        expect(G.log.join("\n")).toContain("naval avoid battle at northSea");
    });

    it("keeps the fleet in place when the player declines the avoid attempt", () => {
        const G = prepare();
        attemptNavalAvoidBattle(G, context([], "1"), "spain", "northSea");
        const englandSeat = ownerOf(G, "england")!;

        expect(chooseNavalAvoid(G, context([1, 1], englandSeat), {attempt: false})).toBeUndefined();
        expect(G.pendingNavalAvoid).toBeUndefined();
        // The declined fleet remained for the ensuing naval combat.
        expect(navalAt(G, "northSea").england).toBeDefined();
    });
});
