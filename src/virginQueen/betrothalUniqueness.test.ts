import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {acceptBetroth, proposeBetroth} from "./moves";
import {setupGame} from "./util";

const context = (playerID = "2", phase = "diplomacy"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase,
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: () => undefined, endStage: () => undefined},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/**
 * Rule 21 resolves every recorded betrothal in the Marriage Phase, so a royal
 * must never carry two at once — otherwise they marry twice, and the Virgin
 * Queen (#36) jilt only cancels the first.
 */
describe("one betrothal per royal", () => {
    it("rejects a second betrothal for a royal already pledged", () => {
        const G = game();
        G.betrothals = [{male: "philip", female: "elizabeth"}];

        expect(proposeBetroth(G, context(), {male: "leicester", female: "elizabeth"})).toBe(INVALID_MOVE);
        expect(G.pendingBetrothal).toBeNull();

        expect(proposeBetroth(G, context(), {male: "philip", female: "annaAustria"})).toBe(INVALID_MOVE);
        expect(G.betrothals).toEqual([{male: "philip", female: "elizabeth"}]);
    });

    it("lets the receiving power accept a proposal whose royals are still free", () => {
        const G = game();
        // Mary Queen of Scots enters the pool on Turn 2.
        G.year = 2;
        G.betrothals = [];
        G.pendingBetrothal = null;
        if (!G.royals.some((royal) => royal.id === "maryScots")) {
            G.royals.push({id: "maryScots", name: "Mary Queen of Scots", power: "france", gender: "female",
                eligibility: 3, alive: true, married: false, status: "available", turn: 1});
        }

        expect(proposeBetroth(G, context("1"), {male: "donCarlos", female: "maryScots"})).toBeUndefined();
        expect(G.pendingBetrothal).toMatchObject({male: "donCarlos", female: "maryScots", target: "france"});

        expect(acceptBetroth(G, context("3"))).toBeUndefined();
        // Mary's wedding resolves inside the Diplomacy Phase, so the couple is
        // recorded through the marriage, not a lingering betrothal.
        expect(G.betrothals).toEqual([]);
        expect(G.royals.find((royal) => royal.id === "maryScots")!.married).toBe(true);
    });
});
