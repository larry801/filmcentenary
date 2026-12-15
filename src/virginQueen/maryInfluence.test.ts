import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseCardEvent, maryInfluence, playCard} from "./moves";
import {setupGame} from "./util";

const context = (): Ctx => ({
    currentPlayer: "3",
    playerID: "3",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

describe("Mary Queen of Scots response (card #89)", () => {
    it("is removed when played for CP after Mary dies", () => {
        const G = game();
        G.powers.france.cards = ["vq-089"];
        G.espionage!.mary = "dead";
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        if (mary !== undefined) mary.alive = false;

        expect(playCard(G, context(), {cardId: "vq-089"})).toBeUndefined();
        expect(G.removed).toContain("vq-089");
    });

    it("adds 4 French influence in Scotland", () => {
        const G = game();
        G.powers.france.cards = ["vq-089"];
        G.powers.france.influence.scotland = 0;
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        if (mary === undefined) G.royals.push({id: "maryScots", name: "Mary", power: "france", gender: "female", alive: true, married: false});
        else {mary.alive = true; G.espionage!.mary = "scotland";}

        expect(maryInfluence(G, context())).toBeUndefined();

        expect(G.powers.france.influence.scotland).toBe(4);
        expect(G.powers.france.cards).not.toContain("vq-089");
    });

    it("may be played as an off-turn response before Scotland resolves", () => {
        const G = game();
        G.powers.spain.cards = ["vq-074"];
        G.powers.england.cards = ["vq-089"];
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "scotland");
        for (const power of ["england", "france", "protestant"] as const) G.powers[power].influence.scotland = 0;
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        if (mary === undefined) G.royals.push({id: "maryScots", name: "Mary", power: "france", gender: "female", alive: true, married: false});
        else {mary.alive = true; G.espionage!.mary = "scotland";}

        const spain = {...context(), currentPlayer: "1", playerID: "1"} as Ctx;
        expect(playCard(G, spain, {cardId: "vq-074", asEvent: true})).toBeUndefined();
        expect(G.pendingCardEvent?.kind).toBe("maryResponse");
        expect(G.pendingCardEvent?.responding).toBe("england");
        expect(G.minorDiplomacyResolved).not.toContain("scotland");

        const england = {...context(), currentPlayer: "2", playerID: "2"} as Ctx;
        expect(chooseCardEvent(G, england, {choice: "play"})).toBeUndefined();

        expect(G.powers.france.influence.scotland).toBe(4);
        expect(G.powers.england.cards).not.toContain("vq-089");
        expect(G.pendingCardEvent).toBeUndefined();
        expect(G.minorDiplomacyResolved).toContain("scotland");
    });

    it("can be used by any power holding the card", () => {
        const G = game();
        G.powers.england.cards = ["vq-089"];
        G.powers.france.influence.scotland = 0;
        const mary = G.royals.find((royal) => royal.id === "maryScots");
        if (mary === undefined) G.royals.push({id: "maryScots", name: "Mary", power: "france", gender: "female", alive: true, married: false});
        else {mary.alive = true; G.espionage!.mary = "scotland";}
        const englandContext = {...context(), currentPlayer: "2", playerID: "2"} as Ctx;

        expect(maryInfluence(G, englandContext)).toBeUndefined();

        expect(G.powers.france.influence.scotland).toBe(4);
        expect(G.powers.england.cards).not.toContain("vq-089");
    });
});
