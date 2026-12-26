import {Ctx} from "boardgame.io";
import {Controller, VQGame, navalCount} from "./constant/general";
import {chooseInterceptionOrder, chooseNavalAvoid, chooseNavalRetreat} from "./moves";
import {
    attemptNavalAvoidBattle, attemptNavalInterception, chooseNavalCombatCard, navalEnemies, resolveNavalCombat,
    resolveNavalCombatEnemy,
} from "./navalCombat";
import {ownerOf} from "./ownership";
import {isSeaZone, setupGame} from "./util";

const context = (
    values: number[] = [],
    playerID = "2",
    trace = false,
): Ctx & {events: {setActivePlayers: jest.Mock; endStage: jest.Mock}} => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
    ...(trace ? {settlementTrace: {dice: [], involved: [], next: []}} : {}),
} as unknown as Ctx & {events: {setActivePlayers: jest.Mock; endStage: jest.Mock}});

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** Context without an event API: avoid battle and combat resolve automatically. */
const automaticContext = (values: number[] = []): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const navalAt = (G: VQGame, location: string): Partial<Record<Controller, {galley: number; galleon: number; racebuilt: number; corsair: number}>> =>
    isSeaZone(location) ? G.seaZones[location as keyof VQGame["seaZones"]].naval : G.spaces[location].naval;

const galley = (n: number) => ({galley: n, galleon: 0, racebuilt: 0, corsair: 0});
const galleon = (n: number) => ({galley: 0, galleon: n, racebuilt: 0, corsair: 0});

/**
 * Rule 24.3: an active minor's fleet is hostile as soon as its allied major is
 * at war with the acting power.  Venice is unaligned in the campaign set-up,
 * so allying it to France (already at war with England) makes it an enemy.
 */
const allyVeniceToFrance = (G: VQGame): void => {
    G.powers.france.alliedMinors = [...new Set([...G.powers.france.alliedMinors, "venice"])];
};

/** Clear a sea zone, and Venice's home port so it is not an intercept candidate. */
const clearFleets = (G: VQGame, zone: string): void => {
    G.seaZones[zone as keyof VQGame["seaZones"]].naval = {};
    G.seaZones[zone as keyof VQGame["seaZones"]].leaders = [];
    G.spaces.venice.naval = {};
};

describe("hostile minor fleets in naval combat (rule 24.3)", () => {
    it("lists a hostile minor as an enemy but never a neutral, allied or independent fleet", () => {
        const G = game();
        clearFleets(G, "tyrrhenian");
        G.seaZones.tyrrhenian.naval.venice = galley(1);
        G.seaZones.tyrrhenian.naval.independent = galley(1);

        // Venice is unaligned in the campaign set-up: neither friendly nor enemy.
        expect(navalEnemies(G, "tyrrhenian", "england")).toEqual([]);

        allyVeniceToFrance(G);
        expect(navalEnemies(G, "tyrrhenian", "england")).toEqual(["venice"]);

        // A minor fighting alongside the moving power is never an enemy.
        G.powers.france.alliedMinors = G.powers.france.alliedMinors.filter((minor) => minor !== "venice");
        G.powers.england.alliedMinors = [...G.powers.england.alliedMinors, "venice"];
        expect(navalEnemies(G, "tyrrhenian", "england")).toEqual([]);
    });

    it("uses the minor's own dice for the battle and records its losses on its track", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "tyrrhenian");
        G.seaZones.tyrrhenian.naval.england = galleon(2);
        G.seaZones.tyrrhenian.naval.venice = galley(3);
        const ctx = context([...Array(4).fill(6), ...Array(6).fill(1)]);

        resolveNavalCombatEnemy(G, ctx, "tyrrhenian", "england", "venice",
            {kind: "combat", attacker: "england", intercepted: false});

        // 2 galleons = 4 dice (all hit) against 3 galleys in the Mediterranean
        // = 6 dice (no hits); rule 16.2 step 8 removes two Venetian galleys.
        expect(G.lastRolls).toMatch(/4 hits \(4 dice\) vs .+ 0 hits \(6 dice\)/);
        expect(navalCount(G.seaZones.tyrrhenian.naval.venice)).toBe(1);
        expect(G.navalLost?.venice?.galley).toBe(2);

        // The surviving minor fleet's retreat is decided by its allied major.
        expect(G.pendingNavalRetreat).toMatchObject({owners: ["venice"], decider: "france"});
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({
            value: {[ownerOf(G, "france")!]: "navalRetreatChoice"},
        });

        const destination = G.pendingNavalRetreat!.candidates[0];
        expect(chooseNavalRetreat(G, context([], "3"), {destination})).toBeUndefined();
        expect(G.pendingNavalRetreat).toBeUndefined();
        expect(navalAt(G, "tyrrhenian").venice).toBeUndefined();
        expect(navalAt(G, destination).venice?.galley).toBe(1);
    });

    it("resolves the automatic avoid roll and battle against a lone minor fleet", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "tyrrhenian");
        G.seaZones.tyrrhenian.naval.england = galleon(2);
        G.seaZones.tyrrhenian.naval.venice = galley(2);
        // The avoid-battle attempt rolls [1,1] and fails, then England's four
        // dice all hit while the two Venetian galleys miss.
        const ctx = automaticContext([1, 1, ...Array(4).fill(6), ...Array(4).fill(1)]);

        resolveNavalCombat(G, ctx, "tyrrhenian", "england");

        expect(G.log.join("\n")).toContain("威尼斯 naval avoid battle");
        expect(G.lastRolls).toMatch(/4 hits \(4 dice\) vs .+ 0 hits \(4 dice\)/);
        expect(navalAt(G, "tyrrhenian").venice).toBeUndefined();
        expect(G.navalLost?.venice?.galley).toBe(2);
    });

    it("offers a minor fleet's avoid battle to its allied major's seat", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "adriatic");
        G.seaZones.adriatic.naval.england = galleon(1);
        G.seaZones.adriatic.naval.venice = galley(2);
        const ctx = context();

        attemptNavalAvoidBattle(G, ctx, "england", "adriatic");

        expect(G.pendingNavalAvoid).toMatchObject({
            active: "england", location: "adriatic", defender: "venice", enemies: ["venice"],
        });
        const candidates = G.pendingNavalAvoid!.candidates ?? [];
        expect(candidates.length).toBeGreaterThan(0);
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({
            value: {[ownerOf(G, "france")!]: "navalAvoidChoice"},
        });

        const destination = candidates[0];
        expect(chooseNavalAvoid(G, context([6, 6], "3"), {attempt: true, destination})).toBeUndefined();
        expect(G.pendingNavalAvoid).toBeUndefined();
        expect(navalAt(G, "adriatic").venice).toBeUndefined();
        expect(navalAt(G, destination).venice?.galley).toBe(2);
    });

    it("lets a minor fleet intercept with its allied major's science bonus", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "adriatic");
        clearFleets(G, "ionian");
        G.seaZones.adriatic.naval.venice = galley(2);
        // 4 + 4 + 1 (French telescope, rule 24.3) = 9, the interception target.
        G.powers.france.scienceBonuses = ["telescope"];

        expect(attemptNavalInterception(G, context([4, 4]), "england", "tyrrhenian", "ionian", false)).toBe(true);

        expect(G.log.join("\n")).toContain("intercepts the naval move into ionian");
        expect(navalAt(G, "adriatic").venice).toBeUndefined();
        expect(navalAt(G, "ionian").venice?.galley).toBe(2);
    });

    it("addresses a minor's announcement-order window to its allied major", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "adriatic");
        G.seaZones.adriatic.naval.venice = galley(2);
        // A second eligible Venetian stack in an adjacent port opens rule 13.2.
        G.spaces.messina.naval = {venice: galley(1)};
        const ctx = context([6, 6]);

        expect(attemptNavalInterception(G, ctx, "england", "tyrrhenian", "ionian", false)).toBe("choice");

        expect(G.pendingInterceptionOrder).toMatchObject({defender: "venice", to: "ionian"});
        expect(ctx.events.setActivePlayers).toHaveBeenCalledWith({
            value: {[ownerOf(G, "france")!]: "interceptionOrder"},
        });

        const orderCtx = context([6, 6], "3");
        (orderCtx as unknown as {activePlayers: Record<string, string>}).activePlayers = {
            [ownerOf(G, "france")!]: "interceptionOrder",
        };
        expect(chooseInterceptionOrder(G, orderCtx, {from: "adriatic"})).toBeUndefined();
        expect(G.pendingInterceptionOrder).toBeUndefined();
        expect(navalAt(G, "adriatic").venice).toBeUndefined();
        expect(navalAt(G, "ionian").venice?.galley).toBe(2);
    });

    it("offers the minor's Combat cards to its allied major's seat", () => {
        const G = game();
        allyVeniceToFrance(G);
        clearFleets(G, "tyrrhenian");
        G.seaZones.tyrrhenian.naval.england = galleon(2);
        G.seaZones.tyrrhenian.naval.venice = galley(1);
        G.powers.england.cards = [];
        G.powers.france.cards = ["vq-009"];

        resolveNavalCombatEnemy(G, context([], "2", true), "tyrrhenian", "england", "venice");

        expect(G.pendingNavalCards).toMatchObject({
            attacker: "england", enemy: "venice", responder: "venice",
        });
        expect(G.lastRolls ?? "").toBe("");

        expect(chooseNavalCombatCard(G, context([], "3"), {choice: "vq-009"})).toBeUndefined();
        expect(G.powers.france.cards).toEqual([]);
        expect(chooseNavalCombatCard(G, context([...Array(4).fill(6), ...Array(4).fill(1)], "3"), {
            choice: "done",
        })).toBeUndefined();

        expect(G.pendingNavalCards).toBeUndefined();
        // Fire Ships adds its two dice to the minor's side: 2 galley dice + 2.
        expect(G.lastRolls).toMatch(/4 hits \(4 dice\) vs .+ 0 hits \(4 dice\)/);
        expect(G.seaZones.tyrrhenian.naval.venice).toBeUndefined();
        expect(G.discard).toContain("vq-009");
    });
});
