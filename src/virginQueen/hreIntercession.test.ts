import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {atWar, regularCount, setWar, setupGame} from "./util";
import {eventTargetOptions} from "./eventTargets";

const context = (): Ctx => ({
    currentPlayer: "4",
    playerID: "4",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Holy Roman Intercession (card #34)", () => {
    it("joins one side, declares war on the other, and places unrest", () => {
        const G = game();
        setWar(G, "france", "spain");
        if (!G.powers.hre.cards.includes("vq-034")) G.powers.hre.cards.push("vq-034");
        const regulars = regularCount(G, "hre");
        expect(playCard(G, context(), {cardId: "vq-034", asEvent: true, target: "france:spain"})).toBeUndefined();

        expect(G.powers.hre.allies).toContain("france");
        expect(G.powers.france.allies).toContain("hre");
        expect(atWar(G, "hre", "spain")).toBe(true);
        expect(regularCount(G, "hre")).toBeGreaterThanOrEqual(regulars + 2);
        expect(G.lastRolls).toContain("unrest");
    });

    it("never targets the HRE itself, on either side", () => {
        // Rule #34: intervene in a war between two *other* major powers.
        const G = game();
        setWar(G, "france", "spain");
        const values = eventTargetOptions(G, "vq-034", "hre").map((option) => option.value);
        expect(values.length).toBeGreaterThan(0);
        expect(values.every((value) => !value.split(":").includes("hre"))).toBe(true);

        // Even a client that sends the illegal pair must not create a
        // self-war: `spain:hre` used to log "HRE declares war on HRE".
        if (!G.powers.hre.cards.includes("vq-034")) G.powers.hre.cards.push("vq-034");
        expect(playCard(G, context(), {cardId: "vq-034", asEvent: true, target: "spain:hre"})).toBe("INVALID_MOVE");
        expect(G.powers.hre.wars).not.toContain("hre");
        expect(G.powers.hre.cards).toContain("vq-034");
    });

    it("rejects the play when there is no war to join", () => {
        const G = game();
        for (const power of ["ottoman", "spain", "england", "france", "hre", "protestant"] as const) {
            G.powers[power].wars = [];
            G.powers[power].allies = [];
        }
        G.foreignWars = {};
        G.powers.hre.cards = ["vq-034"];
        expect(eventTargetOptions(G, "vq-034", "hre")).toHaveLength(0);
        // The Home card has no other use, so it stays in hand instead of being
        // spent setting itself aside with no effect (as with the Virgin Queen).
        expect(playCard(G, context(), {cardId: "vq-034", asEvent: true})).toBe("INVALID_MOVE");
        expect(G.powers.hre.cards).toContain("vq-034");
        expect(G.homeSetAside).not.toContain("vq-034");
    });

    it("rejects a play with no chosen war", () => {
        const G = game();
        setWar(G, "france", "spain");
        G.powers.hre.cards = ["vq-034"];
        expect(playCard(G, context(), {cardId: "vq-034", asEvent: true})).toBe("INVALID_MOVE");
        expect(G.powers.hre.cards).toContain("vq-034");
    });

    it("may not intervene while already at war with either power", () => {
        const G = game();
        setWar(G, "france", "spain");
        setWar(G, "hre", "spain");
        G.powers.hre.cards = ["vq-034"];
        expect(playCard(G, context(), {cardId: "vq-034", asEvent: true, target: "france:spain"})).toBe("INVALID_MOVE");
        expect(G.powers.hre.cards).toContain("vq-034");
        expect(eventTargetOptions(G, "vq-034", "hre").map((option) => option.value)).not.toContain("france:spain");
    });
});
