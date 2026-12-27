/**
 * Regression tests for the server-authoritative rules around hidden state,
 * final scoring order and the arguments each move accepts.
 *
 * These call the long-form moves directly with a hand-made `Ctx`, which is the
 * same entry point boardgame.io's Master uses (minus the Immer draft) — so an
 * `INVALID_MOVE` return here is what the server would reject.
 */
import {Ctx, PlayerID} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {FilmCentenaryGame} from "../Game";
import {setup} from "../types/setup";
import {activePlayer, finalScoring} from "./util";
import {getCardById} from "../types/core";
import {getCardEffect} from "../constant/effects";
import {registerExtension} from "../extensions/registry";
import exampleExtension from "../extensions/example";
import {Region} from "../types/core";
import {confirmRespond, payAdditionalCost, showCompetitionResult} from "./moves";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const eventApi = () => ({
    endGame: jest.fn(),
    endPhase: jest.fn(),
    endStage: jest.fn(),
    endTurn: jest.fn(),
    pass: jest.fn(),
    setActivePlayers: jest.fn(),
    setPhase: jest.fn(),
    setStage: jest.fn(),
});

const makeCtx = (playerID: PlayerID | null = "0", over: Record<string, any> = {}): any => ({
    numPlayers: 4,
    currentPlayer: playerID ?? "0",
    activePlayers: null,
    playerID: playerID,
    phase: "NormalPhase",
    turn: 1,
    events: eventApi(),
    random: {
        Shuffle: (cards: any[]) => [...cards],
        Die: (faces: number) => faces,
    },
    ...over,
});

const makeGame = (): {G: any, ctx: any} => {
    const ctx = makeCtx();
    const G = setup(ctx as unknown as Ctx, {});
    return {G, ctx};
};

const move = (name: string) => (G: any, ctx: any, arg?: any) =>
    (FilmCentenaryGame.moves as any)[name].move(G, ctx, arg);

/** Remove every source of card VP so final totals equal the seat's `vp`. */
const stripCardScores = (G: any) => {
    G.player.forEach((player: any) => {
        player.hand = [];
        player.cardsToPeek = [];
        player.competitionCards = [];
        player.champions = [];
    });
    G.secretInfo.playerDecks = G.pub.map(() => []);
    G.pub.forEach((pub: any) => {
        pub.discard = [];
        pub.playedCardInTurn = [];
        pub.archive = [];
        pub.champions = [];
        pub.industry = 0;
        pub.aesthetics = 0;
        pub.school = null;
    });
};

describe("playerView privacy", () => {
    it("strips secretInfo and hands/cardsToPeek of other seats", () => {
        const {G, ctx} = makeGame();
        G.player[0].hand = ["B01", "B02"];
        G.player[1].hand = ["F1103", "B07"];
        G.player[1].cardsToPeek = ["B03"];
        G.player[0].cardsToPeek = ["F1104"];
        G.player[0].competitionCards = ["B04"];
        G.player[1].competitionCards = ["B05"];
        G.secretInfo.playerDecks[1] = ["B07", "B07", "B07", "B01"];
        G.secretInfo.events = ["E01"];

        const view: any = FilmCentenaryGame.playerView(clone(G), ctx, "0");

        expect(view.secretInfo).toBeUndefined();
        expect(view.eventDeckLength).toBe(1);
        expect(view.regions[Region.NA].normalDeckLength)
            .toBe(G.secretInfo.regions[Region.NA].normalDeck.length);

        // Own seat keeps its private card lists.
        expect(view.player[0].hand).toEqual(["B01", "B02"]);
        expect(view.player[0].cardsToPeek).toEqual(["F1104"]);
        // competitionCards must not be overwritten by cardsToPeek.
        expect(view.player[0].competitionCards).toEqual(["B04"]);

        // Other seats expose counts, not cards.
        expect(view.player[1].hand).toBeUndefined();
        expect(view.player[1].cardsToPeek).toBeUndefined();
        expect(view.player[1].handSize).toBe(2);
        expect(view.player[1].competitionCards).toEqual(["B05"]);
    });

    it("shows no private lists to a spectator", () => {
        const {G, ctx} = makeGame();
        G.player[0].hand = ["B01"];
        G.player[0].cardsToPeek = ["B02"];
        const view: any = FilmCentenaryGame.playerView(clone(G), ctx, null);
        for (const seat of view.player) {
            expect(seat.hand).toBeUndefined();
            expect(seat.cardsToPeek).toBeUndefined();
            expect(typeof seat.handSize).toBe("number");
        }
    });
});

describe("final scoring", () => {
    it("scores only the seats still in `order`, not seat numbers 0..length-1", () => {
        const {G, ctx} = makeGame();
        stripCardScores(G);
        G.order = ["1", "2", "3"];
        G.pub[0].vp = 300; // conceded, must not be scored
        G.pub[1].vp = 5;
        G.pub[2].vp = 10;
        G.pub[3].vp = 7;
        const endGame = ctx.events.endGame;

        finalScoring(G, ctx);

        expect(endGame).toHaveBeenCalledTimes(1);
        expect(endGame.mock.calls[0][0]).toMatchObject({
            winner: "2",
            reason: "finalScoring",
        });
        // Seat 0 was never scored.
        expect(G.pub[0].finalScoring.total).toBe(0);
    });

    it("does not score a seat that fell out of the shortened order", () => {
        const {G, ctx} = makeGame();
        stripCardScores(G);
        G.order = ["0", "1", "2"];
        G.pub[0].vp = 1;
        G.pub[1].vp = 2;
        G.pub[2].vp = 3;
        G.pub[3].vp = 300; // not in order: must not win

        finalScoring(G, ctx);

        expect(ctx.events.endGame.mock.calls[0][0].winner).toBe("2");
        expect(G.pub[3].finalScoring.total).toBe(0);
    });

    it("no longer carries the dead building score bucket", () => {
        const {G} = makeGame();
        expect("building" in G.pub[0].finalScoring).toBe(false);
    });
});

describe("payAdditionalCost", () => {
    it("rejects negative, short and overpaid amounts without touching resources", () => {
        const {G, ctx} = makeGame();
        const pay = (G: any, ctx: any, arg: any) => (payAdditionalCost as any).move(G, ctx, arg);
        G.e.stack = [{e: "industryLevelUpCost"}];
        G.e.extraCostToPay = 3;
        G.pub[0].resource = 1;
        G.pub[0].deposit = 0;
        G.pub[0].industry = 0;

        expect(pay(G, ctx, {res: -5, deposit: 0})).toBe(INVALID_MOVE);
        expect(pub0(G).resource).toBe(1);
        expect(G.e.extraCostToPay).toBe(3);
        expect(G.e.stack.length).toBe(1);

        expect(pay(G, ctx, {res: 2, deposit: 0})).toBe(INVALID_MOVE);
        expect(pub0(G).resource).toBe(1);

        expect(pay(G, ctx, {res: 1, deposit: 1})).toBe(INVALID_MOVE);
        expect(pub0(G).resource).toBe(1);
    });
});

const pub0 = (G: any) => G.pub[0];

describe("action-point validation", () => {
    it("drawCard refuses to draw without an action", () => {
        const {G, ctx} = makeGame();
        G.pub[0].action = 0;
        const before = G.player[0].hand.length;
        expect(move("drawCard")(G, ctx, "0")).toBe(INVALID_MOVE);
        expect(G.pub[0].action).toBe(0);
        expect(G.player[0].hand.length).toBe(before);
    });

    it("drawCard refuses to draw for another seat", () => {
        const {G, ctx} = makeGame();
        G.pub[0].action = 1;
        expect(move("drawCard")(G, ctx, "1")).toBe(INVALID_MOVE);
        expect(G.pub[0].action).toBe(1);
    });

    it("breakthrough requires an action; playCard is free but still bound to its caller", () => {
        const {G, ctx} = makeGame();
        G.player[0].hand = ["B01"];
        G.pub[0].action = 0;
        const ctx0 = makeCtx("0");
        // 出牌不消耗行动力，所以这里只校验牌的归属，而不是行动力。
        expect(move("playCard")(G, ctx0, {card: "F1103", idx: 0, playerID: "0", res: 0}))
            .toBe(INVALID_MOVE);
        expect(move("playCard")(G, ctx0, {card: "B01", idx: 0, playerID: "2", res: 0}))
            .toBe(INVALID_MOVE);
        expect(move("breakthrough")(G, ctx0, {card: "B01", idx: 0, playerID: "0", res: 2}))
            .toBe(INVALID_MOVE);
        expect(G.pub[0].action).toBe(0);

        // Playing a card itself costs no action (only draw/buy/breakthrough do).
        expect(move("playCard")(G, ctx0, {card: "B01", idx: 0, playerID: "0", res: 0}))
            .not.toBe(INVALID_MOVE);
        expect(G.pub[0].action).toBe(0);
        expect(G.pub[0].playedCardInTurn).toEqual(["B01"]);
    });
});

describe("buyCard", () => {
    it("rejects a buyer other than the caller and never charges the caller", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0");
        G.pub[0].resource = 0;
        G.pub[0].action = 1;
        G.player[0].hand = ["B01"];
        G.pub[2].resource = 10;
        G.player[2].hand = ["F1103"];

        const res = move("buyCard")(G, ctx, {
            buyer: "2", target: "F1103", resource: 0, deposit: 0, helper: [],
        });

        expect(res).toBe(INVALID_MOVE);
        expect(G.pub[0].resource).toBe(0);
        expect(G.pub[0].playedCardInTurn).toEqual([]);
        expect(G.player[2].hand).toEqual(["F1103"]);
    });

    it("requires an action and helpers that are really in the buyer's hand", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0");
        G.pub[0].action = 0;
        G.player[0].hand = ["B01"];
        expect(move("buyCard")(G, ctx, {
            buyer: "0", target: "B01", resource: 0, deposit: 0, helper: [],
        })).toBe(INVALID_MOVE);

        G.pub[0].action = 1;
        expect(move("buyCard")(G, ctx, {
            buyer: "0", target: "B01", resource: 0, deposit: 0, helper: ["F1103"],
        })).toBe(INVALID_MOVE);
        expect(G.player[0].hand).toEqual(["B01"]);
    });

});

describe("stage moves only use server-owned data", () => {
    it("chooseHand rejects another seat and a card that is not in hand", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.player[0].hand = ["B01"];
        G.e.stack = [{e: "discard", a: 1}];

        expect(move("chooseHand")(G, ctx, {p: "0", hand: "F1103", idx: 0}))
            .toBe(INVALID_MOVE);
        expect(move("chooseHand")(G, ctx, {p: "2", hand: "B01", idx: 0}))
            .toBe(INVALID_MOVE);
        expect(G.player[0].hand).toEqual(["B01"]);

        G.e.stack = [];
        expect(move("chooseHand")(G, ctx, {p: "0", hand: "B01", idx: 0}))
            .toBe(INVALID_MOVE);
    });

    it("chooseTarget rejects a target outside G.c.players", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.e.stack = [{e: "loseVpForEachHand", a: 1}];
        G.c.players = ["1"];
        G.pub[2].vp = 9;

        expect(move("chooseTarget")(G, ctx, {
            p: "0", idx: 0, target: "2", targetName: "p2",
        })).toBe(INVALID_MOVE);
        expect(G.pub[2].vp).toBe(9);
    });

    it("chooseDiscard rejects an index that does not hold the claimed card", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.e.stack = [{e: "discardToAnyPlayer", a: 1}];
        G.c.players = ["1"];
        G.pub[0].discard = ["B01"];
        G.pub[1].hand = [];

        expect(move("chooseDiscard")(G, ctx, {p: "0", discard: "F1103", idx: 99}))
            .toBe(INVALID_MOVE);
        expect(G.pub[1].hand).toEqual([]);

        expect(move("chooseDiscard")(G, ctx, {p: "0", discard: "B01", idx: 1}))
            .toBe(INVALID_MOVE);
        expect(G.pub[0].discard).toEqual(["B01"]);
    });

    it("peek rejects a card that is not being peeked", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.e.stack = [{e: "peek", a: {filter: {e: "choice", a: 1}}}];
        G.player[0].cardsToPeek = ["B01", "B02"];
        G.player[0].hand = [];

        expect(move("peek")(G, ctx, {
            p: "0", idx: 0, card: "F1103", shownCards: ["B01", "B02"],
        })).toBe(INVALID_MOVE);
        expect(G.player[0].cardsToPeek).toEqual(["B01", "B02"]);
        expect(G.player[0].hand).toEqual([]);

        expect(move("peek")(G, ctx, {
            p: "0", idx: 1, card: "B01", shownCards: ["B01", "B02"],
        })).toBe(INVALID_MOVE);
    });

    it("breakthrough acts only for the caller and only with a real 2-cost", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.pub[0].action = 1;
        G.pub[0].resource = 10;
        G.pub[0].deposit = 10;
        G.player[0].hand = ["B01"];
        G.pub[2].action = 1;
        G.pub[2].resource = 5;
        G.pub[2].deposit = 5;
        G.player[2].hand = ["B01"];
        const before2 = clone(G.pub[2]);

        expect(move("breakthrough")(G, ctx, {
            card: "B01", idx: 0, playerID: "2", res: 2,
        })).toBe(INVALID_MOVE);
        expect(G.pub[2]).toEqual(before2);
        expect(G.player[2].hand).toEqual(["B01"]);

        expect(move("breakthrough")(G, ctx, {
            card: "B01", idx: 0, playerID: "0", res: -1,
        })).toBe(INVALID_MOVE);
        expect(G.pub[0].action).toBe(1);
    });

    it("competitionCard rejects a card outside the player's hand", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        const info = G.competitionInfo;
        info.pending = true;
        info.atk = "0";
        info.def = "1";
        info.progress = 0;
        G.player[0].hand = ["B01"];

        expect(move("competitionCard")(G, ctx, {
            pass: false, card: "F1103", idx: 0, p: "0",
        })).toBe(INVALID_MOVE);
        expect(G.player[0].competitionCards).toEqual([]);
        expect(info.progress).toBe(0);

        expect(move("competitionCard")(G, ctx, {
            pass: false, card: "B01", idx: 1, p: "0",
        })).toBe(INVALID_MOVE);
        expect(G.player[0].hand).toEqual(["B01"]);
    });
});

describe("concede and competition settlement", () => {
    it("concede only removes the caller's own seat", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0");
        G.order = ["0", "1", "2", "3"];
        expect(move("concede")(G, ctx, "2")).toBe(INVALID_MOVE);
        expect(G.order).toEqual(["0", "1", "2", "3"]);
    });

    it("showCompetitionResult is refused to onlookers", () => {
        const {G} = makeGame();
        const ctx = makeCtx("2", {activePlayers: {"2": null}});
        const info = G.competitionInfo;
        info.pending = true;
        info.atk = "0";
        info.def = "1";

        expect((showCompetitionResult as any).move(G, ctx, {info})).toBe(INVALID_MOVE);
        expect(info.pending).toBe(true);
    });
});

describe("empty effect stack", () => {
    it("stage moves refuse instead of throwing", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.e.stack = [];
        G.player[0].hand = ["B01"];
        G.pub[0].discard = ["B01"];
        G.c.players = ["1"];

        expect(move("chooseTarget")(G, ctx, {p: "0", idx: 0, target: "1", targetName: "p1"}))
            .toBe(INVALID_MOVE);
        expect(move("chooseRegion")(G, ctx, {p: "0", r: Region.NA, idx: 0}))
            .toBe(INVALID_MOVE);
        expect(move("peek")(G, ctx, {p: "0", idx: 0, card: null, shownCards: []}))
            .toBe(INVALID_MOVE);
        expect((confirmRespond as any).move(G, ctx, "yes")).toBe(INVALID_MOVE);
        expect(move("chooseHand")(G, ctx, {p: "0", hand: "B01", idx: 0}))
            .toBe(INVALID_MOVE);
        expect(move("chooseDiscard")(G, ctx, {p: "0", discard: "B01", idx: 0}))
            .toBe(INVALID_MOVE);
    });

    it("chooseRegion rejects a region outside the offered candidates", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        G.e.stack = [{e: "anyRegionShare", a: 1}];
        G.e.regions = [Region.NA];

        expect(move("chooseRegion")(G, ctx, {p: "0", r: Region.WE, idx: 0}))
            .toBe(INVALID_MOVE);
        expect(G.e.stack.length).toBe(1);
        expect(G.pub[0].shares[Region.WE]).toBe(0);
    });
});

describe("comment", () => {
    it("does not write a null basic card into the counts", () => {
        const {G} = makeGame();
        const ctx = makeCtx("0", {activePlayers: {"0": null}});
        const slot = G.regions[Region.NA].normal[0];
        slot.card = "F1103";
        slot.comment = null;

        expect(move("comment")(G, ctx, {
            target: "F1103", comment: null, p: "0",
        })).toBe(INVALID_MOVE);
        expect((G.basicCards as any)["null"]).toBeUndefined();
        expect(slot.comment).toBeNull();
    });
});

describe("activePlayer", () => {
    it("returns the other active seat when currentPlayer is one of two actives", () => {
        expect(activePlayer({currentPlayer: "0", activePlayers: {"0": null, "1": null}} as any))
            .toBe("1");
        expect(activePlayer({currentPlayer: "1", activePlayers: {"0": null, "1": null}} as any))
            .toBe("0");
    });

    it("does not delete the last active seat when currentPlayer is not among them", () => {
        expect(activePlayer({currentPlayer: "2", activePlayers: {"0": null, "3": null}} as any))
            .toBe("0");
    });
});

describe("DIY extensions", () => {
    it("resolves extension cards and effects without a G argument", () => {
        registerExtension(exampleExtension as any);

        expect(getCardById("F7001").name).toBe("示例电影：光影初现");
        expect(getCardById("S7101").name).toBe("示例流派：实验工坊");
        expect(getCardEffect("F7001").play.e).toBe("step");
    });
});
