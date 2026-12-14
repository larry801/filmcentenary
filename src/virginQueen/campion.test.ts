import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {SPACES, SPACE_BY_ID} from "./mapData";
import {refreshJesuits} from "./espionage";
import {landNeighbors, setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Edmund Campion (card #107)", () => {
    it("places a Jesuit and makes conversion attempts", () => {
        const G = game();
        G.year = 4;
        G.powers.spain.cards = ["vq-107"];
        // The printed event moves one Jesuit off Spain's power board.
        refreshJesuits(G);
        expect(G.espionage!.jesuitsOnCard).toBe(1);
        for (const space of SPACES.filter((def) => def.area === "england")) {
            G.spaces[space.id].land = {};
            G.spaces[space.id].unrest = false;
        }

        expect(playCard(G, context(), {cardId: "vq-107", asEvent: true, target: "york"})).toBeUndefined();

        expect(G.espionage?.jesuits).toContain("york");
        expect(G.espionage?.jesuitsOnCard).toBe(0);
        expect(G.log.join("\n")).toContain("Edmund Campion");
    });

    it("makes the adjacent conversion attempts in England and Scotland", () => {
        const G = game();
        G.year = 4;
        G.powers.spain.cards = ["vq-107"];
        refreshJesuits(G);
        G.espionage!.jesuits = [];
        const british = SPACES.filter((def) => def.area === "england" || def.area === "scotland");
        for (const space of british) {
            G.spaces[space.id].land = {};
            G.spaces[space.id].naval = {};
            G.spaces[space.id].leaders = [];
            G.spaces[space.id].unrest = false;
            G.spaces[space.id].religion = "catholic";
        }
        const target = SPACES.find((space) => space.area === "england" &&
            landNeighbors(space.id).length > 0 &&
            landNeighbors(space.id).every((neighbor) => SPACE_BY_ID[neighbor.id]?.area === "england"))!;
        const neighbor = landNeighbors(target.id).find((n) => SPACE_BY_ID[n.id]?.area === "england")!;
        G.spaces[neighbor.id].religion = "protestant";
        // Scotland has a Catholic base and several Protestant spaces, so it can
        // receive the single attempt while England's last-Protestant guard blocks it.
        const scotland = SPACES.filter((def) => def.area === "scotland");
        const scotBase = scotland.find((space) =>
            landNeighbors(space.id).some((n) => SPACE_BY_ID[n.id]?.area === "scotland"))!;
        for (const space of scotland) G.spaces[space.id].religion = "protestant";
        G.spaces[scotBase.id].religion = "catholic";

        expect(playCard(G, context(), {cardId: "vq-107", asEvent: true, target: target.id})).toBeUndefined();

        expect(G.log.join("\n")).toContain("catholic conversions in England + Scotland");
        expect(scotland.filter((space) => G.spaces[space.id].religion === "catholic").length).toBe(2);
        expect(G.espionage?.jesuits).toContain(target.id);
    });

    it("does nothing when Spain has no Jesuit left on its power board", () => {
        const G = game();
        G.year = 4;
        G.powers.spain.cards = ["vq-107"];
        G.espionage!.jesuitsOnCard = 0;
        G.espionage!.jesuits = [];
        for (const space of SPACES.filter((def) => def.area === "england")) G.spaces[space.id].land = {};

        playCard(G, context(), {cardId: "vq-107", asEvent: true, target: "york"});

        expect(G.espionage!.jesuits).toEqual([]);
        expect(G.log.join("\n")).toContain("no Jesuit remains on Spain's power board");
    });
});
