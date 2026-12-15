import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {buildNaval, playCard, recruit} from "./moves";
import {SPACES} from "./mapData";
import {isDutchTwoColorSpace, rebellionTargets, setupGame, walloonCountAt} from "./util";
import {dutchConversionModes, unionArrasEligibleTargets} from "./unionArras";

const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Union of Arras (card #109)", () => {
    it("can choose the five secured spaces", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        const chosen = ["brussels", "ghent", "antwerp", "rotterdam", "flushing"];
        for (const id of chosen) {
            // Make every chosen space a legal target whose only valid mode is
            // the religious conversion (FAQ #109: no invalid targets).
            G.spaces[id].control = "spain";
            G.spaces[id].religion = "protestant";
            G.spaces[id].land = {};
            G.spaces[id].unrest = false;
            G.spaces[id].siege = undefined;
        }

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target: chosen.join(":")})).toBeUndefined();

        for (const id of chosen) {
            expect(G.spaces[id].control).toBe("spain");
            expect(G.spaces[id].religion).toBe("catholic");
        }
    });

    it("can limit the number of Walloon guards", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        for (const id of ["antwerp", "brussels", "ghent", "rotterdam", "flushing"]) {
            G.spaces[id].land.spain = {regular: 0, merc: 0, cav: 0};
        }
        G.spaces.brussels.land.spain = {regular: 4, merc: 0, cav: 0};

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target: "guards:1"})).toBeUndefined();

        expect(G.spaces.brussels.land.spain?.regular).toBe(4);
        expect(G.spaces.brussels.land.spain?.walloon).toBe(1);
        expect(G.spaces.brussels.land.spain?.merc).toBe(0);
    });

    it("tracks Walloon guards as a Spanish regular subset and removes mercenaries", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        for (const space of SPACES.filter((def) => def.area === "netherlands")) {
            G.spaces[space.id].land = {};
            G.spaces[space.id].unrest = false;
            G.spaces[space.id].siege = undefined;
        }
        G.spaces.brussels.land.spain = {regular: 2, merc: 3, cav: 0};

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target: "guards:4"})).toBeUndefined();

        const dutch = SPACES.filter((def) => def.area === "netherlands");
        const regulars = dutch.reduce((n, space) => n + (G.spaces[space.id].land.spain?.regular ?? 0), 0);
        const walloons = dutch.reduce((n, space) => n + walloonCountAt(G, space.id), 0);
        const mercs = dutch.reduce((n, space) => n + (G.spaces[space.id].land.spain?.merc ?? 0), 0);
        expect(regulars).toBe(4);
        expect(walloons).toBe(4);
        expect(mercs).toBe(0);
        expect(G.spaces.brussels.land.spain?.regular).toBe(4);
        expect(G.spaces.brussels.land.spain?.walloon).toBe(4);
    });

    it("lets Spain choose political control or religion per secured space", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        const chosen = ["brussels", "ghent", "antwerp", "rotterdam", "flushing"];
        for (const id of chosen) {
            G.spaces[id].control = "protestant";
            G.spaces[id].religion = "protestant";
            G.spaces[id].land = {};
            G.spaces[id].unrest = false;
            G.spaces[id].siege = undefined;
        }
        const target = "brussels=control:ghent=religion:antwerp=control:rotterdam=religion:flushing=control";

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target})).toBeUndefined();

        expect(G.spaces.brussels.control).toBe("spain");
        expect(G.spaces.brussels.religion).toBe("protestant");
        expect(G.spaces.ghent.control).toBe("protestant");
        expect(G.spaces.ghent.religion).toBe("catholic");
        expect(G.spaces.antwerp.control).toBe("spain");
        expect(G.spaces.antwerp.religion).toBe("protestant");
        expect(G.spaces.rotterdam.control).toBe("protestant");
        expect(G.spaces.rotterdam.religion).toBe("catholic");
    });

    it("rejects a chosen target and mode that would not change the space", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        G.spaces.brussels.control = "spain";
        G.spaces.brussels.religion = "catholic";
        G.spaces.brussels.unrest = false;
        G.spaces.brussels.siege = undefined;
        G.spaces.brussels.land = {};

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target: "brussels=control"}))
            .toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-109");
        expect(unionArrasEligibleTargets(G)).not.toContain("brussels");
    });

    it("defaults a bare target to the only mode that changes it", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        G.spaces.brussels.control = "spain";
        G.spaces.brussels.religion = "protestant";
        G.spaces.brussels.unrest = false;
        G.spaces.brussels.siege = undefined;
        G.spaces.brussels.land = {};
        expect(dutchConversionModes(G, "brussels")).toEqual(["religion"]);

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true, target: "brussels"})).toBeUndefined();

        expect(G.spaces.brussels.control).toBe("spain");
        expect(G.spaces.brussels.religion).toBe("catholic");
    });

    it("places the Dutch capital on the Turn Track if it sits in a two-color space", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        const twoColor = SPACES.find(isDutchTwoColorSpace)!;
        G.dutchCapital = twoColor.id;
        G.spaces[twoColor.id].unrest = false;
        G.spaces[twoColor.id].siege = undefined;
        G.spaces[twoColor.id].land = {};

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true})).toBeUndefined();

        expect(G.dutchCapital).toBeUndefined();
        expect(G.dutchCapitalOffMap).toBe(true);
    });

    it("removes Dutch mercenaries and secures five spaces", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        G.spaces.brussels.land.spain = {regular: 2, merc: 3, cav: 0};

        expect(playCard(G, context(), {cardId: "vq-109", asEvent: true})).toBeUndefined();

        expect(G.spaces.brussels.land.spain?.regular).toBe(4);
        expect(G.spaces.brussels.land.spain?.walloon).toBe(4);
        expect(G.spaces.brussels.land.spain?.merc).toBe(0);
        expect(G.unionOfArras).toBe(true);
        expect(SPACES.filter((space) => space.area === "netherlands" && G.spaces[space.id].control === "spain").length).toBeGreaterThanOrEqual(5);
        expect(G.removed).toContain("vq-109");
        expect(rebellionTargets(G).some((id) => SPACES.find((space) => space.id === id)?.area === "netherlands")).toBe(false);
        expect(G.dutchSpanishHome).toBe(true);
        G.powers.spain.cp = 20;
        expect(recruit(G, context(), {space: "amsterdam", kind: "regular"})).toBeUndefined();
        // Card FAQ #109: Walloons remain the only units Spain may build in the
        // Netherlands, so the naval ban survives the event.
        expect(buildNaval(G, context(), {port: "amsterdam", kind: "galleon"})).toBe("INVALID_MOVE");
    });
});
