import {Ctx} from "boardgame.io";
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {confirmReviews} from "./reviewTestSupport";
import {VQGame} from "./constant/general";
import {VirginQueenGameDef} from "./game";
import {ownerOf} from "./ownership";
import {intercessionCandidates} from "./moves";
import {setWar, setupGame} from "./util";

const baseCtx = (): Ctx => ({
    numPlayers: 6,
    phase: "action",
    random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

/**
 * #34 played by the HRE against France/Spain.  The HRE is the active power, so
 * the card resolves in its own impulse; every one of the five dice is a 1, so
 * the enemy owes five Unrest markers.
 */
const intercessionSetup = (ctx: Ctx): VQGame => {
    const G = setupGame(ctx);
    G.dealtYear = G.year;
    G.activePower = "hre";
    G.powers.hre.cards = ["vq-034"];
    G.powers.france.cards = [];
    G.powers.spain.cards = [];
    G.powers.ottoman.cards = [];
    G.powers.england.cards = [];
    G.powers.protestant.cards = [];
    setWar(G, "france", "spain");
    return G;
};

const makeGame = () => ({
    ...VirginQueenGameDef,
    seed: "vq-intercession-choice",
    setup: intercessionSetup,
    phases: {action: {...VirginQueenGameDef.phases!.action, start: true}},
});

const clients = () => {
    const game = makeGame();
    const multiplayer = Local();
    return ["0", "1", "2", "3", "4", "5"].map((playerID) => Client({game, multiplayer, numPlayers: 6, playerID}));
};

describe("#34 unrest placement window", () => {
    it("routes the placement to the enemy's stage and finishes with a review", () => {
        const all = clients();
        for (const client of all) client.start();
        try {
            const hreSeat = ownerOf(all[0].getState()!.G, "hre")!;
            const spainSeat = ownerOf(all[0].getState()!.G, "spain")!;
            const franceSeat = ownerOf(all[0].getState()!.G, "france")!;
            // Action Phase order runs Ottoman → Spain → England → France → HRE,
            // so the HRE reaches its impulse after the four earlier seats pass.
            for (let step = 0; step < 5 && all[0].getState()!.ctx.currentPlayer !== hreSeat; step += 1) {
                const ctx = all[0].getState()!.ctx;
                all[Number(ctx.currentPlayer)].moves.endImpulse();
            }
            expect(all[0].getState()!.ctx.currentPlayer).toBe(hreSeat);

            all[Number(hreSeat)].moves.playCard({cardId: "vq-034", asEvent: true, target: "france:spain"});
            confirmReviews(all);

            const opened = all[Number(spainSeat)].getState()!;
            expect(opened.G.pendingIntercession?.responding).toBe("spain");
            const total = opened.G.pendingIntercession!.remaining;
            expect(total).toBeGreaterThan(0);
            expect(opened.ctx.activePlayers).toEqual({[spainSeat]: "intercessionChoice"});

            const first = intercessionCandidates(opened.G)[0];
            // France and the HRE are not in the active stage, so their clients
            // cannot place Spain's markers: the move is dropped and the board
            // stays untouched.
            all[Number(franceSeat)].moves.chooseIntercessionUnrest({space: first});
            all[Number(hreSeat)].moves.chooseIntercessionUnrest({space: first});
            const stillOpen = all[Number(spainSeat)].getState()!.G;
            expect(stillOpen.spaces[first].unrest).toBe(false);
            expect(stillOpen.pendingIntercession?.remaining).toBe(total);

            const chosen: string[] = [];
            for (let step = 0; step < total; step += 1) {
                const next = intercessionCandidates(all[0].getState()!.G)[0];
                chosen.push(next);
                all[Number(spainSeat)].moves.chooseIntercessionUnrest({space: next});
                const after = all[0].getState()!.G;
                // One review per window: the markers before the last one stay
                // inside the open window, and only the final click reviews.
                if (after.pendingIntercession !== undefined) {
                    expect(after.settlementReviews ?? []).toHaveLength(0);
                }
            }
            expect(all[0].getState()!.G.pendingIntercession).toBeUndefined();
            pendingUnrestReview(all, spainSeat);
            expect(all[0].getState()!.ctx.activePlayers).toBeNull();
            for (const space of chosen) expect(all[0].getState()!.G.spaces[space].unrest).toBe(true);
        } finally {
            for (const client of all) client.stop();
        }
    });
});

/** The final marker opens the settlement review; every seat confirms it. */
const pendingUnrestReview = (all: ReturnType<typeof clients>, spainSeat: string): void => {
    const reviews = all[0].getState()!.G.settlementReviews ?? [];
    expect(reviews).toHaveLength(1);
    expect(reviews[0].kind).toBe("event");
    expect(reviews[0].seats).toContain(spainSeat);
    confirmReviews(all);
};
