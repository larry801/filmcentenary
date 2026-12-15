import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Sack! (card #44)", () => {
    it("makes adjacent enemy fortresses surrender on a die above their defenders", () => {
        const G = game();
        if (!G.powers.england.cards.includes("vq-044")) G.powers.england.cards.push("vq-044");
        G.spaces.portsmouth.control = "england";
        G.spaces.portsmouth.fortress = true;
        G.spaces.bristol.control = "france";
        G.spaces.bristol.fortress = true;
        G.spaces.bristol.land.france = {regular: 2, merc: 0, cav: 0};
        G.spaces.bristol.siege = {by: "england", sinceImpulse: G.impulse};
        G.leaders.montmorency = {id: "montmorency", location: "bristol"};
        G.spaces.bristol.leaders = ["montmorency"];
        G.lastCapture = {space: "portsmouth", attacker: "england", impulse: G.impulse};

        expect(playCard(G, context(), {cardId: "vq-044", asEvent: true, target: "portsmouth"})).toBeUndefined();

        expect(G.spaces.bristol.control).toBe("england");
        expect(G.spaces.bristol.land.france).toBeUndefined();
        expect(G.spaces.bristol.siege).toBeUndefined();
        expect(G.leaders.montmorency.location).not.toBe("captured");
        expect(G.spaces.bristol.leaders).not.toContain("montmorency");
        expect(G.powers.france.marriageCardModifier).toBe(1);
    });
});
