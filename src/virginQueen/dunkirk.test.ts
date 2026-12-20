import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const englishPorts = (G: VQGame): void => {
    G.spaces.london.control = "england";
    G.spaces.london.unrest = false;
    G.spaces.norwich.control = "england";
    G.spaces.norwich.unrest = false;
};

describe("Dunkirk Privateers (card #110)", () => {
    it("starts free North Sea piracy with four dice and places no piracy marker", () => {
        const G = game();
        G.powers.spain.cards = ["vq-110"];
        G.spaces.antwerp.control = "spain";
        G.spaces.antwerp.unrest = false;
        englishPorts(G);

        expect(playCard(G, context(), {cardId: "vq-110", asEvent: true, target: "norwich"})).toBeUndefined();

        expect(G.pendingPiracy?.zone).toBe("northSea");
        expect(G.pendingPiracy?.power).toBe("spain");
        expect(G.pendingPiracy?.remaining).toBe(4);
        expect(G.lastRolls).toContain("Dunkirk Privateers");
        expect(G.log.join("\n")).toContain("Norwich");
        // Card FAQ: "No piracy marker is placed."
        expect(G.piracyActions?.spain ?? 0).toBe(0);
        expect(G.piracyZones?.northSea ?? []).not.toContain("spain");
    });

    it("rolls even when the North Sea piracy limits are already used up", () => {
        const G = game();
        G.powers.spain.cards = ["vq-110"];
        G.spaces.antwerp.control = "spain";
        G.spaces.antwerp.unrest = false;
        englishPorts(G);
        // Two other powers already used the zone and Spain used all its
        // actions.  The card is not an Initiate Piracy action, carries no
        // printed "if ... can conduct a piracy action this turn" clause (unlike
        // Sea Beggars) and places no marker, so Rule 16.4's limits do not
        // consume anything here.
        G.piracyZones = {northSea: ["france", "england"]};
        G.piracyActions = {spain: 3};

        expect(playCard(G, context(), {cardId: "vq-110", asEvent: true, target: "london"})).toBeUndefined();

        expect(G.pendingPiracy?.remaining).toBe(4);
        expect(G.piracyActions?.spain).toBe(3);
        expect(G.piracyZones?.northSea).toEqual(["france", "england"]);
    });

    it("still rolls with no Spanish naval units on the map", () => {
        const G = game();
        G.powers.spain.cards = ["vq-110"];
        G.spaces.antwerp.control = "spain";
        G.spaces.antwerp.unrest = false;
        englishPorts(G);
        delete G.seaZones.northSea.naval.spain;
        delete G.seaZones.englishChannel.naval.spain;

        expect(playCard(G, context(), {cardId: "vq-110", asEvent: true, target: "london"})).toBeUndefined();

        expect(G.pendingPiracy?.remaining).toBe(4);
    });

    it("accepts any Netherlands port, including Dunkirk on the English Channel", () => {
        const G = game();
        G.powers.spain.cards = ["vq-110"];
        // Only Dunkirk is a Spanish, unrest-free Netherlands port; every
        // North Sea port is unavailable, but the printed condition is "any
        // Netherlands port", not specifically a North Sea one.
        for (const id of ["antwerp", "amsterdam", "rotterdam", "flushing", "brielle"]) {
            G.spaces[id].control = "protestant";
            G.spaces[id].unrest = false;
        }
        G.spaces.dunkirk.control = "spain";
        G.spaces.dunkirk.unrest = false;
        englishPorts(G);

        expect(playCard(G, context(), {cardId: "vq-110", asEvent: true, target: "london"})).toBeUndefined();

        expect(G.pendingPiracy?.zone).toBe("northSea");
        expect(G.pendingPiracy?.remaining).toBe(4);
    });

    it("rejects the event when no Netherlands port is both Spanish and free of Unrest", () => {
        const G = game();
        G.powers.spain.cards = ["vq-110"];
        G.spaces.london.control = "england";
        G.spaces.london.unrest = false;
        G.spaces.norwich.control = "england";
        G.spaces.norwich.unrest = false;
        // Every Spanish Netherlands port is in Unrest.
        for (const id of ["antwerp", "amsterdam", "rotterdam", "flushing", "brielle", "alkmaar", "dunkirk"]) {
            G.spaces[id].control = "spain";
            G.spaces[id].unrest = true;
        }

        expect(playCard(G, context(), {cardId: "vq-110", asEvent: true, target: "london"})).toBe("INVALID_MOVE");
        expect(G.pendingPiracy).toBeUndefined();
    });
});
