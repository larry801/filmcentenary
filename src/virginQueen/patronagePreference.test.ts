import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {patronById} from "./scenario";
import {resolvePatronage, setupGame} from "./util";

const context = (values: number[] = [], player = "2"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "winter",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context());

const scientist = (G: VQGame) => G.patronsAvailable
    .map((id) => patronById(G, id))
    .find((patron) => patron?.kind === "scientist" && (patron?.rating ?? 0) > 0);

/**
 * Rule 22.2: "Results from modified rolls of 10-12 or 13-14 allow the player to
 * choose how to divide the award between VP and Bonuses."  The preference move
 * records that choice; the default keeps the historical split (bonus first).
 *
 * The patronage modifier is set so the dice sum lands deterministically in the
 * target band: result = dice + rating + (cp - 2) + modifier.
 */
describe("scientist award split (rule 22.2)", () => {
    it("gives the science bonus by default on a 13-14", () => {
        const G = game();
        const target = scientist(G)!;
        G.powers.england.scienceBonuses = [];
        G.powers.england.patronageModifier = 13 - 4 - target.rating! - 2;
        G.pendingPatronage = [{power: "england", patronId: target.id, cp: 4}];

        resolvePatronage(G, context([2, 2]));

        expect(G.powers.england.scienceBonuses.length).toBeGreaterThan(0);
    });

    it("takes the larger VP marker when the player asked for VP", () => {
        const G = game();
        const target = scientist(G)!;
        G.patronagePreference = {england: "vp"};
        G.powers.england.scienceBonuses = [];
        G.powers.england.patronageModifier = 13 - 4 - target.rating! - 2;
        G.pendingPatronage = [{power: "england", patronId: target.id, cp: 4}];

        resolvePatronage(G, context([2, 2]));

        expect(G.powers.england.patrons).toContain(target.id);
    });

    it("takes the science bonus on a 10-12 when the player prefers the bonus", () => {
        const G = game();
        const target = scientist(G)!;
        G.patronagePreference = {england: "bonus"};
        G.powers.england.scienceBonuses = [];
        G.powers.england.patronageModifier = 11 - 7 - target.rating! - 0;
        G.pendingPatronage = [{power: "england", patronId: target.id, cp: 2}];

        resolvePatronage(G, context([3, 4]));

        expect(G.powers.england.scienceBonuses.length).toBeGreaterThan(0);
    });
});
