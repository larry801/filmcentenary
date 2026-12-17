import {spendableCp, modeSpendableCp} from "./components/board/helpers";
import {branchParamValues, eventBranchChoice} from "./eventBranches";
import {VQGame} from "./constant/general";
import {retrievableFromDiscard, setupGame} from "./util";
import {canPlayVirginQueenEvent} from "./moves";
import {Ctx} from "boardgame.io";

const context = (): Ctx => ({
    currentPlayer: "2",
    playerID: "2",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/**
 * Rule 23.3: "Spend X CP on Diplomatic Influence and/or Mercenaries".  The
 * compensation lives in `jiltedCp`, so the action buttons have to count it —
 * otherwise a jilted power with no ordinary CP sees every legal action
 * disabled and the grant is unusable.
 */
describe("restricted jilt compensation in the action UI", () => {
    it("counts toward only influence and mercenary recruitment", () => {
        const ps = {cp: 1, jiltedCp: 3};
        expect(spendableCp(ps, "influence")).toBe(4);
        expect(spendableCp(ps, "recruitMerc")).toBe(4);
        expect(spendableCp(ps, "other")).toBe(1);
        expect(spendableCp(undefined, "influence")).toBe(0);
    });

    it("maps every other mode to ordinary CP only", () => {
        const ps = {cp: 0, jiltedCp: 2};
        expect(modeSpendableCp(ps, "recruitMerc")).toBe(2);
        for (const mode of ["recruitRegular", "recruitCav", "moveLand", "buildGalleon", "control", "assault"] as const) {
            expect(modeSpendableCp(ps, mode)).toBe(0);
        }
    });
});

describe("#36 event guard (used by the card drawer button)", () => {
    it("requires a live Elizabeth", () => {
        const G = game();
        G.powers.england.cards = ["vq-036"];
        G.discard = ["vq-020"];
        G.royals.find((royal) => royal.id === "elizabeth")!.alive = false;
        expect(canPlayVirginQueenEvent(G, "england")).toBe(false);
    });

    it("accepts a betrothal jilt and a retrievable card, and nothing else", () => {
        const G = game();
        G.powers.england.cards = ["vq-036"];
        G.betrothals = [];
        G.discard = [];

        expect(canPlayVirginQueenEvent(G, "england")).toBe(false);
        expect(canPlayVirginQueenEvent(G, "england", "jilt")).toBe(false);

        G.discard = ["vq-005"];
        expect(canPlayVirginQueenEvent(G, "england")).toBe(false);
        expect(canPlayVirginQueenEvent(G, "england", "retrieve:vq-005")).toBe(false);
        expect(canPlayVirginQueenEvent(G, "england", "retrieve:vq-020")).toBe(false);

        G.discard = ["vq-020"];
        expect(canPlayVirginQueenEvent(G, "england")).toBe(true);
        expect(canPlayVirginQueenEvent(G, "england", "retrieve:vq-020")).toBe(true);

        G.betrothals = [{male: "philip", female: "elizabeth"}];
        expect(canPlayVirginQueenEvent(G, "england", "jilt")).toBe(true);
        expect(canPlayVirginQueenEvent(G, "england")).toBe(true);
    });
});

describe("#36 branch panel matches the engine", () => {
    it("offers no 'play immediately' for a card with no event side", () => {
        const G = game();
        // Legacy Command cards never have an event; a Home card must not be
        // offered at all.
        G.discard = ["vq-cmd-william-cecil"];
        G.powers.england.cards = ["vq-036"];
        const choice = eventBranchChoice(G, "vq-036", "england", 6);
        expect(choice).toBeDefined();
        const retrieve = choice!.branches.find((entry) => entry.id === "retrieve")!;
        const modes = branchParamValues(retrieve, {card: "vq-cmd-william-cecil"}).mode;
        const modeOptions = retrieve.params.find((entry) => entry.id === "mode")!.options({card: "vq-cmd-william-cecil"});
        expect(modeOptions.map((option) => option.value)).toEqual(["keep"]);
        expect(modes).toBe("keep");
    });

    it("filters the same cards the engine refuses", () => {
        const G = game();
        G.discard = ["vq-005"];
        G.powers.england.cards = ["vq-036"];
        G.playedThisTurn = {england: ["vq-020"]};
        expect(retrievableFromDiscard(G, "england", "vq-005")).toBe(false);
        expect(retrievableFromDiscard(G, "england", "vq-036")).toBe(false);
        expect(retrievableFromDiscard(G, "england", "vq-020")).toBe(false);
        expect(retrievableFromDiscard(G, "england", "vq-021")).toBe(true);
        // The canceled-card carve-out is Queen-only state, held in cancelledThisTurn.
        G.cancelledThisTurn = {england: ["vq-020"]};
        expect(retrievableFromDiscard(G, "england", "vq-020")).toBe(true);
        expect(eventBranchChoice(G, "vq-036", "england", 6)).toBeUndefined();
    });
});
