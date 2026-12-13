import {Ctx, LongFormMove} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {produce} from "immer";
import {POWERS, VQGame} from "./constant/general";
import {VirginQueenGameDef} from "./game";
import {adjustSettlement, openReview, resetSettlementAdjustment, settlementRules, SettlementKind} from "./settlement";
import {confirmSettlement, reviewedMoves} from "./settlementFlow";
import {deferStep} from "./settlementSteps";
import {checkVictory, die, powerVp, randomSelection, setupGame, winterRules} from "./util";

const context = (playerID: string, numPlayers = 6): Ctx => ({
    playerID, currentPlayer: "0", phase: "action", numPlayers, turn: 1,
    activePlayers: Object.fromEntries(POWERS.map((_, index) => [index, "settlementReview"])),
    random: {Die: () => 4, Shuffle: (items: unknown[]) => items},
} as unknown as Ctx);
const copy = (state: VQGame): VQGame => JSON.parse(JSON.stringify(state));
const report = (state: VQGame, kind: SettlementKind = "religion") => {
    const before = copy(state);
    state.spaces.paris.unrest = !state.spaces.paris.unrest;
    openReview(before, state, context("0"), kind, {dice: [2, 6], involved: ["france", "spain"], next: []}, ["Ruling"], true);
    return state.settlementReviews![0];
};
const approve = (state: VQGame) => {
    const review = state.settlementReviews![0];
    for (const seat of review.seats) expect(confirmSettlement(state, context(seat), review.id, review.revision)).toBeUndefined();
};

test("stage restoration remains readable after the confirmation draft is released", () => {
    const state = setupGame(context("0"));
    state.settlementWindow = {stages: {"1": "battleChoice"}};
    const review = report(state);
    review.confirmed = ["3"];
    const setActivePlayers = jest.fn();
    const ctx = {...context("1"), events: {setActivePlayers}} as unknown as Ctx;
    produce(state, draft => {confirmSettlement(draft, ctx, review.id, 0);});
    expect(setActivePlayers.mock.calls[0][0].value).toEqual({"1": "battleChoice"});
});

test("only affected seats can sign or change the current revision, including after a JSON restore", () => {
    const state = setupGame(context("0"));
    delete state.settlementReviews;
    const review = report(state);
    expect(review.seats).toEqual(["1", "3"]);
    const original = state.spaces.paris.unrest;
    for (const seat of ["0", "", "9"]) expect(confirmSettlement(state, context(seat), review.id, 0)).toBe(INVALID_MOVE);
    expect(confirmSettlement(state, context("1"), review.id, 0)).toBeUndefined();
    expect(confirmSettlement(state, context("1"), review.id, 0)).toBe(INVALID_MOVE);
    for (const key of ["unrest.london", "deck", "cards", "activePower", "winner", "hreReligiousPreference", "dice", "negotiation", "__proto__"]) {
        expect(adjustSettlement(state, context("1"), review.id, 0, {[key]: false})).toBe(INVALID_MOVE);
    }
    expect(adjustSettlement(state, context("3"), review.id, 0, {"unrest.paris": 1})).toBe(INVALID_MOVE);
    expect(adjustSettlement(state, context("3"), review.id, 0, {"unrest.paris": !original}, "Map correction")).toBeUndefined();
    expect(review.confirmed).toEqual([]);
    expect(state.spaces.paris.unrest).toBe(original);
    expect(confirmSettlement(state, context("1"), review.id, 0)).toBe(INVALID_MOVE);
    expect(confirmSettlement(state, context("1"), review.id, 1)).toBeUndefined();
    expect(resetSettlementAdjustment(state, context("3"), review.id, 1)).toBeUndefined();
    expect(review).toMatchObject({revision: 2, confirmed: [], dice: [2, 6], original: ["Ruling"]});
    expect(adjustSettlement(state, context("1"), review.id, 2, {"unrest.paris": !original})).toBeUndefined();
    const restored = copy(state);
    approve(restored);
    expect(restored.spaces.paris.unrest).toBe(!original);
    expect(restored.log.join(" ")).toContain("Map correction");
    expect(restored.settlementReviews).toEqual([]);
});

test("activated major, minor and multi-power seats are counted once", () => {
    const state = setupGame(context("0", 2));
    state.powers.england.alliedMinors.push("scotland");
    openReview(copy(state), state, context("0", 2), "diplomacy", {dice: [3], involved: ["ottoman", "england", "protestant", "scotland"], next: []}, [], false);
    expect(state.settlementReviews![0].seats).toEqual(["1"]);
});

test("public dice exclude random hand selection and pending private continuations", () => {
    const state = setupGame(context("0"));
    const move = reviewedMoves({preach: (board, ctx) => {
        randomSelection(ctx, 6);
        die(ctx);
        deferStep(ctx, {kind: "retrieve", power: "england", card: "private-card", index: 0, target: "secret-target"});
        board.spaces.paris.unrest = true;
    }}).preach as LongFormMove<VQGame>;
    move.move(state, {...context("0"), activePlayers: null});
    expect(state.settlementReviews![0].dice).toEqual([4]);
    expect(state.settlementNext![0].kind).toBe("retrieve");
    for (const viewer of [null, "1", "0"]) {
        const view = VirginQueenGameDef.playerView!(state, context("0"), viewer);
        expect(JSON.stringify(view)).not.toMatch(/private-card|secret-target|settlementWindow|settlementNext/);
    }
    expect(move.move(state, context("0"))).toBe(INVALID_MOVE);
});

test("rechecking an adjusted annual result can cancel victory and updates history", () => {
    const state = setupGame(context("0"));
    const before = copy(state);
    state.powers.spain.bonusVp += 25 - powerVp(state, "spain");
    winterRules.annual(state, context("0"));
    expect(checkVictory(state)?.winner).toBe("spain");
    openReview(before, state, context("0"), "annual", {dice: [], involved: [], next: []}, [], false);
    const review = state.settlementReviews![0];
    expect(review.seats).toHaveLength(6);
    expect(adjustSettlement(state, context("1"), review.id, 0, {"bonusVp.spain": before.powers.spain.bonusVp})).toBeUndefined();
    approve(state);
    expect(state.vpHistory[String(state.year - 1)].spain).toBe(powerVp(state, "spain"));
    expect(checkVictory(state)).toBeUndefined();
    expect(VirginQueenGameDef.endIf!(state, context("0"))).toBeUndefined();
});

test.each(Object.keys(settlementRules) as SettlementKind[])("%s retains a public rule and original result", kind => {
    const state = setupGame(context("0"));
    const review = report(state, kind);
    expect(review.rule).toBeTruthy();
    expect(review.dice).toEqual([2, 6]);
    expect(review.fields.some(field => field.id === "unrest.paris")).toBe(true);
});
