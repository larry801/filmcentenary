import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {capitalSpacesFor, resolveRebellion, setupGame, winter} from "./util";

const context = (values: number[] = [], player = "1"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** A successful rebellion in France with no Catholic defenders. */
const frenchRebellion = (G: VQGame, space: string): boolean => {
    G.spaces[space].control = "france";
    G.spaces[space].religion = "protestant";
    G.spaces[space].land = {};
    G.spaces[space].naval = {};
    G.spaces[space].siege = undefined;
    G.rebellionAreasThisImpulse = undefined;
    G.unionOfArras = false;
    return resolveRebellion(G, context([6, 6, 6, 6, 6]), "protestant", space, 3);
};

describe("Protestant capitals (rules 23.6 / 20.4 exception 3)", () => {
    it("has no designated capital until a rebellion creates one", () => {
        const G = game();
        G.protestantCapital = undefined;
        G.dutchCapital = undefined;
        delete G.protestantCapitalOffMap;
        delete G.dutchCapitalOffMap;
        // The printed campaign capitals remain as fallbacks for Spring/winter.
        expect(capitalSpacesFor(G, "protestant")).toEqual(["laRochelle", "amsterdam"]);
    });

    it("designates the rebellion target when it is a fortified Protestant home space", () => {
        const G = game();
        G.protestantCapital = undefined;
        delete G.protestantCapitalOffMap;
        // Lyon is a fortified French home space of the Protestants on this map.
        expect(frenchRebellion(G, "lyon")).toBe(true);
        expect(G.protestantCapital).toBe("lyon");
        expect(G.log.join("\n")).toContain("as its Huguenot capital");
    });

    it("designates another controlled fortified Protestant home space when the target does not qualify", () => {
        const G = game();
        G.protestantCapital = undefined;
        delete G.protestantCapitalOffMap;
        G.spaces.rouen.control = "france";
        G.spaces.rouen.religion = "protestant";
        G.spaces.laRochelle.control = "protestant";
        G.spaces.laRochelle.fortress = true;
        G.spaces.laRochelle.land = {};

        // Rouen is not a Protestant home space, so the capital goes elsewhere.
        expect(frenchRebellion(G, "rouen")).toBe(true);
        expect(G.protestantCapital).toBe("laRochelle");
    });

    it("does not designate a second capital while one is already held", () => {
        const G = game();
        G.protestantCapital = "laRochelle";
        G.spaces.laRochelle.control = "protestant";
        delete G.protestantCapitalOffMap;

        expect(frenchRebellion(G, "lyon")).toBe(true);
        expect(G.protestantCapital).toBe("laRochelle");
    });

    it("moves a lost capital to the Turn Track at Winter and lets a later rebellion replace it", () => {
        const G = game();
        G.protestantCapital = "laRochelle";
        G.spaces.laRochelle.control = "france";

        winter(G, context([], "1"));

        expect(G.protestantCapital).toBeUndefined();
        expect(G.protestantCapitalOffMap).toBe(true);
        expect(G.log.join("\n")).toContain("loses its Huguenot capital in La Rochelle");

        // The old marker waits on the Turn Track, so a new rebellion may
        // designate a replacement for the area.
        expect(frenchRebellion(G, "lyon")).toBe(true);
        expect(G.protestantCapital).toBe("lyon");
        expect(G.protestantCapitalOffMap).toBeUndefined();
    });

    it("keeps Huguenot units out of the Dutch capital (rule 23.6)", () => {
        const G = game();
        G.protestantCapital = "laRochelle";
        G.spaces.laRochelle.control = "france";
        G.protestantCapitalOffMap = true;
        G.dutchCapital = "amsterdam";
        G.spaces.amsterdam.control = "protestant";
        G.spaces.amsterdam.land.protestant = {regular: 0, merc: 0, cav: 0};
        // An unfortified French space forces the stack to seek winter quarters.
        G.spaces.rouen.control = "protestant";
        G.spaces.rouen.fortress = false;
        G.spaces.rouen.land.protestant = {regular: 2, merc: 0, cav: 0};
        const before = (G.spaces.amsterdam.land.protestant?.regular ?? 0) +
            (G.spaces.amsterdam.land.protestant?.merc ?? 0) + (G.spaces.amsterdam.land.protestant?.cav ?? 0);

        winter(G, context([], "1"));

        // Amsterdam is the Dutch capital; Huguenot units from France may not
        // winter there.  The only unit added is the 20.6 replacement regular.
        const after = (G.spaces.amsterdam.land.protestant?.regular ?? 0) +
            (G.spaces.amsterdam.land.protestant?.merc ?? 0) + (G.spaces.amsterdam.land.protestant?.cav ?? 0);
        expect(after).toBe(before + 1);
        expect(G.spaces.amsterdam.land.protestant?.regular ?? 0).toBe(before + 1);
    });
});
