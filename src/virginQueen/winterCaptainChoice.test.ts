import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {WORLD_SEA_ZONE_BY_ID} from "./data/world";
import {VirginQueenGameDef} from "./game";
import {chooseWinterCaptainReturn} from "./moves";
import {
    applyWinterCaptainReturnChoice, autoResolveWinterCaptainChoices, legalWinterCaptainReturnOptions,
    resolveColonies, returnWorldCaptains, setupGame,
} from "./util";

const context = (player = "2", phase = "action", die = 3): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => die, Shuffle: (values: unknown[]) => values},
} as unknown as Ctx);

const game = (): VQGame => {
    const G = setupGame(context("2", "action"));
    G.worldColonies = {};
    G.powers.england.seaCaptains = [];
    G.powers.england.treasures = [];
    return G;
};

const placeCaptain = (G: VQGame): void => {
    G.worldColonies.asiaColony = "england";
    G.worldCaptains.frobisher = {
        power: "england",
        location: "indianOcean",
        damaged: false,
        colony: true,
        treasureValues: [3, 4],
    };
};

const entryOrColony = (G: VQGame) => {
    returnWorldCaptains(G);
    const record = G.winterCaptainChoices?.[0];
    expect(record).toBeDefined();
    return record!;
};

describe("world captain colony wintering (rule 20.4)", () => {
    it("records the entry zone and colony options and defaults to entry", () => {
        const G = game();
        placeCaptain(G);
        G.veteranPilot = "frobisher";
        G.worldCaptains.frobisher.navigationBonus = 3;

        const record = entryOrColony(G);

        expect(record.options).toEqual(["entry", "colony:asiaColony"]);
        expect(record.auto).toBe("entry");
        expect(record.marker).toBe("frobisher");
        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.powers.england.seaCaptains).toContain("frobisher");
        expect(G.powers.england.treasures).toEqual([3, 4]);
        expect(G.veteranPilot).toBe("frobisher");
    });

    it("switches an entry return to a colony wintering and back again", () => {
        const G = game();
        placeCaptain(G);
        G.veteranPilot = "frobisher";
        G.worldCaptains.frobisher.navigationBonus = 3;
        const record = entryOrColony(G);

        expect(applyWinterCaptainReturnChoice(G, "england", record.id, "colony:asiaColony")).toBe(true);

        expect(G.worldCaptains.frobisher).toMatchObject({
            location: "indianOcean", colony: true, colonyWinter: "asiaColony", treasureValues: [3, 4],
        });
        expect(G.worldCaptains.frobisher.navigationBonus).toBeUndefined();
        expect(G.powers.england.seaCaptains).not.toContain("frobisher");
        expect(G.powers.england.treasures).toEqual([]);
        expect(G.veteranPilot).toBeUndefined();
        expect(record.auto).toBe("colony:asiaColony");
        expect(G.log.join("\n")).toContain("winters in a colony and loses the Experienced Navigator marker");

        expect(applyWinterCaptainReturnChoice(G, "england", record.id, "entry")).toBe(true);

        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.powers.england.seaCaptains).toContain("frobisher");
        expect(G.powers.england.treasures).toEqual([3, 4]);
        expect(G.veteranPilot).toBe("frobisher");
        expect(record.auto).toBe("entry");
    });

    it("rejects illegal destinations and stale colonies", () => {
        const G = game();
        placeCaptain(G);
        const record = entryOrColony(G);

        expect(applyWinterCaptainReturnChoice(G, "spain", record.id, "colony:asiaColony")).toBe(false);
        expect(applyWinterCaptainReturnChoice(G, "england", record.id, "colony:florida")).toBe(false);
        delete G.worldColonies.asiaColony;
        expect(legalWinterCaptainReturnOptions(G, record)).toEqual(["entry"]);
        expect(applyWinterCaptainReturnChoice(G, "england", record.id, "colony:asiaColony")).toBe(false);
        expect(G.powers.england.treasures).toEqual([3, 4]);
        expect(G.powers.england.seaCaptains).toContain("frobisher");
    });

    it("revises a colony wintering through the Card Draw move with ownership checks", () => {
        const G = game();
        placeCaptain(G);
        G.activePower = "england";
        const record = entryOrColony(G);
        const events = {endStage: jest.fn()};
        const ctx = {...context("2", "cardDraw"), events} as unknown as Ctx;

        expect(chooseWinterCaptainReturn(G, {...ctx, phase: "action"} as Ctx, {
            id: record.id, destination: "colony:asiaColony",
        })).toBe(INVALID_MOVE);
        expect(chooseWinterCaptainReturn(G, {...ctx, playerID: "1"} as Ctx, {
            id: record.id, destination: "colony:asiaColony",
        })).toBe(INVALID_MOVE);
        expect(chooseWinterCaptainReturn(G, ctx, {id: record.id, destination: "colony:florida"})).toBe(INVALID_MOVE);

        expect(chooseWinterCaptainReturn(G, ctx, {id: record.id, destination: "colony:asiaColony"})).toBeUndefined();
        expect(G.worldCaptains.frobisher?.location).toBe("indianOcean");
        expect(events.endStage).toHaveBeenCalled();
    });

    it("moves a wintering expedition to the adjacent ocean zone when its colony is eliminated", () => {
        const G = game();
        G.worldColonies.asiaColony = "england";
        G.worldCaptains.frobisher = {
            power: "england", location: "indianOcean", damaged: false, colony: false, colonyWinter: "asiaColony",
        };

        resolveColonies(G, context("2", "action", 1));

        expect(G.worldColonies.asiaColony).toBeUndefined();
        expect(G.worldCaptains.frobisher.location).toBe(WORLD_SEA_ZONE_BY_ID.indianOcean.adjacent[0]);
        expect(G.worldCaptains.frobisher.colonyWinter).toBeUndefined();
    });

    it("drops pending captain choices with the automatic result kept", () => {
        const G = game();
        placeCaptain(G);
        entryOrColony(G);

        autoResolveWinterCaptainChoices(G);

        expect(G.winterCaptainChoices).toBeUndefined();
        expect(G.powers.england.seaCaptains).toContain("frobisher");
        expect(G.powers.england.treasures).toEqual([3, 4]);
    });

    it("opens the Card Draw stage when only a captain winter choice is pending", () => {
        const G = game();
        placeCaptain(G);
        entryOrColony(G);
        G.activePower = "england";
        const turnBegin = VirginQueenGameDef.phases!.cardDraw!.turn!.onBegin as (G: VQGame, ctx: Ctx) => void;
        const setActivePlayers = jest.fn();

        turnBegin(G, {...context("2", "cardDraw"), events: {setActivePlayers}} as unknown as Ctx);

        expect(setActivePlayers).toHaveBeenCalledWith({value: {"2": "winterLossChoice"}});
    });
});
