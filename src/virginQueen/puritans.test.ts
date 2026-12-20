import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {spaceHomes, VQGame} from "./constant/general";
import {cardById} from "./constant/cards";
import {choosePuritans, finishPuritans, puritansOptions, playCard} from "./moves";
import {ownerOf} from "./ownership";
import {SPACES} from "./mapData";
import {setupGame} from "./util";

const context = (player = "5", values: number[] = [], events = true): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 1, Shuffle: (cards: unknown[]) => cards},
    ...(events ? {events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()}} : {}),
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** #65 lets England choose; the Protestant (seat 5) is the card player here. */
const englandSeat = (G: VQGame): Ctx => context(ownerOf(G, "england")!);

const clearEnglishHomes = (G: VQGame): void => {
    for (const space of SPACES.filter((def) => spaceHomes(def).includes("england"))) {
        G.spaces[space.id].land = {};
        G.spaces[space.id].naval = {};
        G.spaces[space.id].leaders = [];
        G.spaces[space.id].unrest = false;
    }
};

describe("Puritans (card #65): England chooses", () => {
    it("opens England's window instead of resolving the branch itself", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();

        expect(G.pendingPuritans).toMatchObject({power: "protestant", responding: "england", step: "choice"});
        // Nothing has resolved yet: England still holds its card.
        expect(G.powers.england.cards).toEqual(["vq-020"]);
    });

    it("offers draw and unrest while England has a card in hand", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});

        expect(puritansOptions(G).map((option) => option.id)).toEqual(["draw", "unrest"]);
    });

    it("only offers unrest when England has no non-Home card", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = [];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});

        expect(puritansOptions(G).map((option) => option.id)).toEqual(["unrest"]);
    });

    it("lets England give the revealed card to the Protestant", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});

        // Only England's seat may answer.
        expect(choosePuritans(G, context(), {choice: "draw"})).toBe(INVALID_MOVE);

        expect(choosePuritans(G, englandSeat(G), {choice: "draw"})).toBeUndefined();
        // The drawn card is revealed before England decides, and stays in its
        // hand until the second click.
        expect(G.pendingPuritans).toMatchObject({step: "result", card: "vq-020"});
        expect(G.powers.england.cards).toEqual(["vq-020"]);
        expect(G.log.join("\n")).toContain(cardById("vq-020").name);

        expect(choosePuritans(G, englandSeat(G), {choice: "give"})).toBeUndefined();

        expect(G.pendingPuritans).toBeUndefined();
        expect(G.powers.england.cards).toEqual([]);
        expect(G.powers.protestant.cards).toContain("vq-020");
    });

    it("lets England discard the revealed card instead", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});
        choosePuritans(G, englandSeat(G), {choice: "draw"});

        expect(choosePuritans(G, englandSeat(G), {choice: "discard"})).toBeUndefined();

        expect(G.pendingPuritans).toBeUndefined();
        expect(G.powers.england.cards).toEqual([]);
        expect(G.powers.protestant.cards).not.toContain("vq-020");
        expect(G.discard).toContain("vq-020");
    });
});

describe("Puritans (#65) fallbacks", () => {
    it("places three Unrest when England chooses unrest", () => {
        const G = game();
        clearEnglishHomes(G);
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});

        expect(choosePuritans(G, englandSeat(G), {choice: "unrest"})).toBeUndefined();

        const unrest = SPACES.filter((space) => spaceHomes(space).includes("england") && G.spaces[space.id].unrest);
        expect(unrest).toHaveLength(3);
        // England keeps its card.
        expect(G.powers.england.cards).toEqual(["vq-020"]);
    });

    it("has no effect when England can neither give a card nor take Unrest", () => {
        const G = game();
        clearEnglishHomes(G);
        for (const space of SPACES.filter((def) => spaceHomes(def).includes("england"))) {
            G.spaces[space.id].unrest = true;
        }
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = [];

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();

        expect(G.pendingPuritans).toBeUndefined();
        expect(G.log.join("\n")).toContain("Puritans have no effect");
    });

    it("gives the revealed card to the Protestant when the window is abandoned", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];
        playCard(G, context(), {cardId: "vq-065", asEvent: true});

        finishPuritans(G);

        expect(G.pendingPuritans).toBeUndefined();
        expect(G.powers.protestant.cards).toContain("vq-020");
        expect(G.powers.england.cards).toEqual([]);
    });

    it("resolves the printed draw-and-give when England has no seat", () => {
        // England is unseated only in the activated-major variants (the HRE
        // case covers 2-player games); drive the helper directly.
        const G = setupGame(context());
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-020"];

        finishPuritans(G);

        expect(G.pendingPuritans).toBeUndefined();
        expect(G.powers.protestant.cards).toContain("vq-020");
    });

    it("never forces England to reveal Selim II from its hand", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-065"];
        G.powers.england.cards = ["vq-006"];

        expect(playCard(G, context(), {cardId: "vq-065", asEvent: true})).toBeUndefined();

        expect(puritansOptions(G).map((option) => option.id)).toEqual(["unrest"]);
        expect(choosePuritans(G, englandSeat(G), {choice: "draw"})).toBe(INVALID_MOVE);
        expect(G.powers.england.cards).toEqual(["vq-006"]);
        expect(G.powers.protestant.cards).not.toContain("vq-006");
    });
});
