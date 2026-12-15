import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {buildNaval, recruit} from "./moves";
import {SPACES} from "./mapData";
import {
    addLandFromPool,
    applyWinterLandReturnChoice,
    landPoolRoom,
    navalPoolRoom,
    protestantLandCountByOrigin,
    protestantNavalCountByOrigin,
    setupGame,
    winter,
} from "./util";

const context = (player = "5", phase: "action" | "cardDraw" = "action"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame(context("5", "action"));

const clearProtestantForces = (G: VQGame): void => {
    for (const space of Object.values(G.spaces)) {
        delete space.land.protestant;
        delete space.naval.protestant;
    }
    for (const zone of Object.values(G.seaZones)) delete zone.naval.protestant;
    delete G.navalLost?.protestant;
    delete G.protestantNavalLost;
};

const applyLandCount = (G: VQGame, id: string): number =>
    G.spaces[id].land.protestant?.regular ?? 0;

const homePort = (G: VQGame, id: string): void => {
    G.spaces[id].control = "protestant";
    G.spaces[id].unrest = false;
    G.spaces[id].land = {};
    delete G.spaces[id].siege;
};

describe("Protestant Huguenot/Dutch split pools (rule 23.6)", () => {
    it("builds at most two galleons from each origin", () => {
        const G = game();
        clearProtestantForces(G);
        G.powers.protestant.cp = 20;
        homePort(G, "amsterdam");
        homePort(G, "laRochelle");

        expect(buildNaval(G, context(), {port: "amsterdam", kind: "galleon"})).toBeUndefined();
        expect(buildNaval(G, context(), {port: "amsterdam", kind: "galleon"})).toBeUndefined();
        expect(buildNaval(G, context(), {port: "amsterdam", kind: "galleon"})).toBe(INVALID_MOVE);
        // The Huguenot pool still has both counters available.
        expect(buildNaval(G, context(), {port: "laRochelle", kind: "galleon"})).toBeUndefined();
        expect(buildNaval(G, context(), {port: "laRochelle", kind: "galleon"})).toBeUndefined();
        expect(buildNaval(G, context(), {port: "laRochelle", kind: "galleon"})).toBe(INVALID_MOVE);

        expect(protestantNavalCountByOrigin(G, "dutch")).toBe(2);
        expect(protestantNavalCountByOrigin(G, "huguenot")).toBe(2);
        expect(navalPoolRoom(G, "protestant", "dutch")).toBe(0);
        expect(G.spaces.amsterdam.naval.protestant?.galleon).toBe(2);
        expect(G.spaces.laRochelle.naval.protestant?.galleon).toBe(2);
        expect(G.spaces.amsterdam.naval.protestant?.sources).toEqual([
            {owner: "protestant", origin: "dutch", galley: 0, galleon: 2, racebuilt: 0, corsair: 0},
        ]);
    });

    it("builds land units from the separate 24-point Huguenot and Dutch pools", () => {
        const G = game();
        clearProtestantForces(G);
        G.powers.protestant.cp = 100;
        homePort(G, "amsterdam");
        homePort(G, "laRochelle");

        expect(addLandFromPool(G, "amsterdam", "protestant", "regular", 24, "dutch")).toBe(24);
        expect(protestantLandCountByOrigin(G, "dutch")).toBe(24);
        expect(landPoolRoom(G, "protestant", "dutch")).toBe(0);
        expect(recruit(G, context(), {space: "amsterdam", kind: "regular"})).toBe(INVALID_MOVE);
        // The Huguenot pool is independent.
        expect(recruit(G, context(), {space: "laRochelle", kind: "regular"})).toBeUndefined();
        expect(protestantLandCountByOrigin(G, "huguenot")).toBe(1);
        expect(G.spaces.amsterdam.land.protestant?.sources?.[0].origin).toBe("dutch");
        expect(G.spaces.laRochelle.land.protestant?.sources?.[0].origin).toBe("huguenot");
    });

    it("winter-returns a mixed stack to the matching Huguenot and Dutch capitals", () => {
        const G = game();
        clearProtestantForces(G);
        G.protestantCapital = "laRochelle";
        G.dutchCapital = "amsterdam";
        delete G.protestantCapitalOffMap;
        delete G.dutchCapitalOffMap;
        G.spaces.laRochelle.control = "protestant";
        G.spaces.amsterdam.control = "protestant";
        G.spaces.rouen.control = "protestant";
        G.spaces.rouen.unrest = false;
        G.spaces.rouen.fortress = true;
        G.spaces.rouen.land.protestant = {
            regular: 2, merc: 0, cav: 0,
            sources: [
                {owner: "protestant", origin: "huguenot", regular: 1, merc: 0, cav: 0},
                {owner: "protestant", origin: "dutch", regular: 1, merc: 0, cav: 0},
            ],
        };

        winter(G, context("5", "action"));

        const records = (G.winterReturnChoices ?? []).filter((entry) =>
            entry.power === "protestant" && entry.from === "rouen");
        const huguenot = records.find((entry) => entry.origin === "huguenot");
        const dutch = records.find((entry) => entry.origin === "dutch");
        expect(huguenot?.options).toContain("laRochelle");
        expect(huguenot?.options).not.toContain("amsterdam");
        expect(dutch?.options).toContain("amsterdam");
        expect(dutch?.options).not.toContain("laRochelle");

        const laRochelleBefore = G.spaces.laRochelle.land.protestant?.regular ?? 0;
        const amsterdamBefore = G.spaces.amsterdam.land.protestant?.regular ?? 0;
        expect(applyWinterLandReturnChoice(G, "protestant", huguenot!.id, "laRochelle")).toBe(true);
        expect(applyLandCount(G, "laRochelle")).toBe(laRochelleBefore + 1);
        expect(applyWinterLandReturnChoice(G, "protestant", dutch!.id, "amsterdam")).toBe(true);
        expect(applyLandCount(G, "amsterdam")).toBe(amsterdamBefore + 1);
        expect(G.spaces.laRochelle.land.protestant?.sources?.every((source) => source.origin === "huguenot")).toBe(true);
        expect(G.spaces.amsterdam.land.protestant?.sources?.every((source) => source.origin === "dutch")).toBe(true);
    });

    it("lets a controlled minor's units winter in the minor's home key", () => {
        const G = game();
        for (const space of Object.values(G.spaces)) delete space.land.portugal;
        for (const power of ["ottoman", "spain", "england", "france", "hre", "protestant"] as const) {
            G.powers[power].alliedMinors = G.powers[power].alliedMinors.filter((minor) => minor !== "portugal");
        }
        G.powers.spain.alliedMinors = [...G.powers.spain.alliedMinors, "portugal"];
        // Make every space the winter path might cross friendly to Spain, so
        // the return is a clean path with no attrition.
        for (const space of SPACES) {
            G.spaces[space.id].control = "spain";
            G.spaces[space.id].unrest = false;
        }
        G.spaces.lisbon.control = "portugal";
        G.spaces.paris.control = "spain";
        G.spaces.paris.unrest = false;
        G.spaces.paris.fortress = true;
        G.spaces.paris.land.portugal = {regular: 1, merc: 0, cav: 0};

        winter(G, context("5", "action"));

        const record = (G.winterReturnChoices ?? []).find((entry) =>
            entry.power === "spain" && entry.controller === "portugal" && entry.from === "paris");
        expect(record).toBeDefined();
        expect(record?.options).toContain("lisbon");
        const before = G.spaces.lisbon.land.portugal?.regular ?? 0;
        expect(applyWinterLandReturnChoice(G, "spain", record!.id, "lisbon")).toBe(true);
        expect(G.spaces.lisbon.land.portugal?.regular).toBe(before + 1);
        expect(G.spaces.paris.land.portugal).toBeUndefined();
    });
});
