import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {startBattle} from "./combat";
import {playCard} from "./moves";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "3",
    playerID: "3",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const twoPlayerContext = (): Ctx => ({
    currentPlayer: "0",
    playerID: "0",
    phase: "action",
    numPlayers: 2,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

describe("Treachery! (card #31)", () => {
    it("starts an immediate assault on a besieged fortress", () => {
        const G = game();
        G.powers.france.cards = ["vq-031"];
        G.spaces.rotterdam.control = "spain";
        G.spaces.rotterdam.siege = {by: "france", sinceImpulse: 1};
        G.spaces.rotterdam.land.spain = {regular: 1, merc: 0, cav: 0};

        expect(playCard(G, context(), {cardId: "vq-031", asEvent: true, target: "rotterdam"})).toBeUndefined();

        expect(G.pendingBattle?.phase).toBe("assault");
        expect(G.pendingBattle?.attacker).toBe("france");
        expect(G.pendingBattle?.treachery).toBe(true);
    });

    it("is refused while another battle is already open", () => {
        // #36 can retrieve #31 from the discard and play it immediately.  Doing
        // that in the middle of an open battle used to replace `pendingBattle`
        // with the new assault: the first battle's dice, declared cards and
        // casualties were silently discarded.
        const G = game();
        G.powers.france.cards = ["vq-031"];
        G.spaces.rotterdam.control = "spain";
        G.spaces.rotterdam.siege = {by: "france", sinceImpulse: 1};
        G.spaces.rotterdam.land.spain = {regular: 1, merc: 0, cav: 0};
        G.spaces.norwich.control = "england";
        G.spaces.norwich.land.england = {regular: 2, merc: 0, cav: 0};
        startBattle(G, context(), "field", "norwich", "france", ["england"], "calais");

        expect(playCard(G, context(), {cardId: "vq-031", asEvent: true, target: "rotterdam"})).toBe(INVALID_MOVE);
        expect(G.pendingBattle?.location).toBe("norwich");
        expect(G.powers.france.cards).toContain("vq-031");
    });

    it("is refused when the besieging power has no seat", () => {
        // A deactivated major can leave a siege marker behind.  Handing it the
        // battle stage addressed the prompt to a nonexistent player and froze
        // the whole match (Treachery was the only production path into the
        // interactive assault engine).
        const G = setupGame({...twoPlayerContext(), phase: "action"} as Ctx);
        G.activePower = "ottoman";
        G.powers.ottoman.cards = ["vq-031"];
        G.spaces.rotterdam.control = "spain";
        G.spaces.rotterdam.siege = {by: "hre", sinceImpulse: 1};
        G.spaces.rotterdam.land.spain = {regular: 1, merc: 0, cav: 0};

        expect(ownerOf(G, "hre")).toBeUndefined();
        expect(playCard(G, twoPlayerContext(), {cardId: "vq-031", asEvent: true, target: "rotterdam"})).toBe(INVALID_MOVE);
        expect(G.pendingBattle).toBeUndefined();
    });
});
