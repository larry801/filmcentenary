import {Ctx, LongFormMove} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {produce} from "immer";
import {POWERS, VQGame} from "./constant/general";
import {VirginQueenGameDef} from "./game";
import {adjustSettlement, openReview, resetSettlementAdjustment, settlementRules, SettlementKind} from "./settlement";
import {confirmSettlement, reviewedMoves} from "./settlementFlow";
import {deferStep} from "./settlementSteps";
import {captureLeaders, checkVictory, die, encodeWinterNavalAllocation, powerVp, randomSelection, resolveEvent, setupGame, winterRules} from "./util";
import {startPiracy} from "./piracy";
import {fightForeignWar} from "./moves";
import {TUTORIAL_KEYS} from "./tutorial";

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

test("only the owner sees face-down cargo and an unplayed cancellation card during review", () => {
    const state = setupGame(context("0"));
    state.pendingCardEvent = {kind: "cancelEvent", cardId: "vq-033", responding: "england", power: "france", responseCard: "vq-042"};
    state.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false, treasureValues: [3, 4]};
    state.spanishTreasureRow = [5, 2];
    state.portugueseTreasures = [4, 1, "drawCard"];
    report(state);
    for (const seat of [null, "0", "1", "2", "3"]) {
        const view = VirginQueenGameDef.playerView!(state, context("0"), seat) as VQGame;
        expect(view.pendingCardEvent?.kind === "cancelEvent" && view.pendingCardEvent.responseCard).toBe(seat === "2" ? "vq-042" : undefined);
        expect(view.worldCaptains.drake.treasureValues).toEqual(seat === "2" ? [3, 4] : undefined);
        expect(view.spanishTreasureRow).toEqual(seat === "1" ? [5, 2] : undefined);
        // Rule 6.3: no player, not even Spain, may view the Portuguese row —
        // only its box count is public.
        expect(view.portugueseTreasures).toBeUndefined();
        expect(view.portugueseTreasureCount).toBe(3);
        expect(JSON.stringify(view)).not.toContain("drawCard");
        expect(JSON.stringify(view.settlementReviews)).not.toContain("vq-042");
    }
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

test("piracy rolls the attack only after defense approval and records a single action", () => {
    const state = setupGame(context("0"));
    state.seaZones.aegean.naval = {
        ottoman: {galley: 0, galleon: 0, racebuilt: 0, corsair: 2},
        spain: {galley: 1, galleon: 0, racebuilt: 0, corsair: 0},
    };
    const move = reviewedMoves({piracy: (board, ctx) => startPiracy(board, ctx, "ottoman", "spain", "aegean")}).piracy as LongFormMove<VQGame>;
    move.move(state, {...context("0"), activePlayers: null});
    expect(state.settlementReviews![0]).toMatchObject({kind: "piracy", seats: ["0", "1"], next: "piracyAttack"});
    expect(state.pendingPiracy?.step).toBe("losses");
    const restored = copy(state);
    approve(restored);
    expect(restored.pendingPiracy).toBeUndefined();
    expect(restored.settlementReviews![0].original.join(" ")).toContain("Piracy [");
    expect(restored.piracyActions?.ottoman).toBe(1);
    approve(restored);
    expect(restored.settlementReviews).toEqual([]);
});

test("foreign war losses can avert a premature return without replaying the attack", () => {
    const state = setupGame(context("0"));
    state.foreignWars.ottoman = {power: "ottoman", cardId: "vq-073", enemy: "Persia", enemyUnits: 1,
        units: {regular: 3, merc: 0, cav: 0}, winnerVp: true, status: "active"};
    state.powers.ottoman.cp = 1;
    const move = reviewedMoves({fightForeignWar}).fightForeignWar as LongFormMove<VQGame>;
    const roll = jest.fn(() => 6);
    move.move(state, {...context("0"), activePlayers: null, random: {Die: roll}} as unknown as Ctx);
    const review = state.settlementReviews![0];
    expect(review).toMatchObject({kind: "foreign", next: "foreignReturn", dice: [6, 6, 6, 6]});
    expect(adjustSettlement(state, context("0"), review.id, 0, {"enemyUnits.ottoman": 2})).toBe(INVALID_MOVE);
    expect(adjustSettlement(state, context("0"), review.id, 0, {"enemyUnits.ottoman": 1})).toBeUndefined();
    approve(state);
    expect(state.foreignWars.ottoman?.enemyUnits).toBe(1);
    expect(state.powers.ottoman.cp).toBe(0);
    expect(roll).toHaveBeenCalledTimes(4);
    expect(state.settlementReviews).toEqual([]);
});

test("a patronage miss still goes to the sponsor rather than the last acting power", () => {
    const state = setupGame(context("0"));
    state.pendingPatronage = [{power: "france", patronId: "leTestu", cp: 2}];
    state.settlementNext = [{kind: "patronage"}];
    report(state);
    approve(state);
    expect(state.settlementReviews![0]).toMatchObject({kind: "patronage", seats: ["3"]});
});

test("a restored event chain consumes the confirmed first result exactly once", () => {
    const state = setupGame(context("0"));
    const original = state.powers.ottoman.bonusVp;
    const move = reviewedMoves({event: (board, ctx) => resolveEvent(board, ctx, "ottoman", [
        {kind: "vp", amount: 1}, {kind: "vp", amount: 2},
    ])}).event as LongFormMove<VQGame>;
    move.move(state, {...context("0"), activePlayers: null});
    const first = state.settlementReviews![0];
    expect(first.next).toBe("event");
    expect(state.powers.ottoman.bonusVp).toBe(original + 1);
    expect(adjustSettlement(state, context("0"), first.id, 0, {"bonusVp.ottoman": original})).toBeUndefined();
    const restored = copy(state);
    approve(restored);
    expect(restored.settlementReviews![0].id).not.toBe(first.id);
    expect(restored.powers.ottoman.bonusVp).toBe(original + 2);
    approve(restored);
    expect(restored.powers.ottoman.bonusVp).toBe(original + 2);
    expect(restored.settlementNext).toBeUndefined();
});

test("a capture correction restores the map index and cannot move the leader elsewhere", () => {
    const state = setupGame(context("0"));
    const leader = Object.values(state.leaders).find(entry => state.spaces[entry.location])!;
    const origin = leader.location;
    const before = copy(state);
    captureLeaders(state, origin, [...POWERS], "spain");
    openReview(before, state, context("0"), "field", {dice: [], involved: [], next: []}, [], false);
    const review = state.settlementReviews![0];
    const field = `leader.${leader.id}`;
    expect(adjustSettlement(state, context("1"), review.id, 0, {[field]: "offMap"})).toBe(INVALID_MOVE);
    expect(adjustSettlement(state, context("1"), review.id, 0, {[field]: origin})).toBeUndefined();
    approve(state);
    expect(state.leaders[leader.id].capturedBy).toBeUndefined();
    expect(state.spaces[origin].leaders).toContain(leader.id);
});

test("correcting a decisive key on the unanimous automatic review cancels the win", () => {
    const state = setupGame(context("0", 2), {scenario: "tutorial"});
    TUTORIAL_KEYS.forEach((space, index) => {
        state.spaces[space].control = index < 9 ? "ottoman" : "spain";
        state.spaces[space].unrest = false;
    });
    const key = TUTORIAL_KEYS[9];
    const move = reviewedMoves({controlSpace: board => {board.spaces[key].control = "ottoman";}}).controlSpace as LongFormMove<VQGame>;
    move.move(state, {...context("0", 2), activePlayers: null});
    approve(state);
    const review = state.settlementReviews![0];
    expect(review).toMatchObject({kind: "automatic", seats: ["0", "1"]});
    expect(VirginQueenGameDef.endIf!(state, context("0", 2))).toBeUndefined();
    expect(adjustSettlement(state, context("1", 2), review.id, 0, {[`control.${key}`]: "spain"})).toBeUndefined();
    expect(review.preview).toContain("No victory");
    approve(state);
    expect(state.settlementVictory).toBeUndefined();
    expect(state.settlementReviews).toEqual([]);
    expect(checkVictory(state)).toBeUndefined();
});

test("winter runs the scoring and annual steps in order, never dealing during review", () => {
    const state = setupGame(context("0"));
    const year = state.year;
    const move = reviewedMoves({pass: board => {board.consecutivePasses = 6;}}).pass as LongFormMove<VQGame>;
    move.move(state, {...context("0"), activePlayers: null});
    const steps: string[] = [];
    while (state.settlementReviews?.length && steps.length < 14) {
        const review = state.settlementReviews[0];
        steps.push(review.kind);
        expect(state.winterComplete).toBeFalsy();
        expect(state.year).toBe(review.kind === "annual" ? year + 1 : year);
        if (review.kind === "scoring") expect(review.original).not.toContain("No victory");
        approve(state);
    }
    expect(steps.slice(-2)).toEqual(["scoring", "annual"]);
    expect(state.winterComplete).toBe(true);
    expect(state.dealtYear).not.toBe(year + 1);
    expect(state.winterReturnChoices ?? []).toHaveLength(0);
    expect(state.winterNavalLossChoices ?? []).toHaveLength(0);
});

test.each(Object.keys(settlementRules) as SettlementKind[])("%s retains a public rule and original result", kind => {
    const state = setupGame(context("0"));
    const review = report(state, kind);
    expect(review.rule).toBeTruthy();
    expect(review.dice).toEqual([2, 6]);
    expect(review.fields.some(field => field.id === "unrest.paris")).toBe(true);
});

test("winter port review can split a returned squadron between equidistant ports", () => {
    const state = setupGame(context("0"));
    state.activePower = "england";
    state.seaZones.northSea.naval.england = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
    winterRules.ports(state, context("0"));
    const record = state.winterNavalReturnChoices?.find(entry => entry.power === "england");
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(record.options.length).toBeGreaterThan(1);
    const alternative = record.options.find(port => port !== record.auto)!;
    const autoBefore = state.spaces[record.auto].naval.england?.galleon ?? 0;
    const altBefore = state.spaces[alternative].naval.england?.galleon ?? 0;
    const before = copy(state);
    openReview(before, state, context("2"), "ports", {dice: [], involved: ["england"], next: []}, ["Ruling"], true);
    const review = state.settlementReviews![0];
    const field = review.fields.find(entry => entry.id.startsWith("port."))!;
    expect(field.navalSplit?.ports).toEqual(record.options);
    expect(field.original).toBe(encodeWinterNavalAllocation({[record.auto]: {galleon: 2}}));

    expect(adjustSettlement(state, context("2"), review.id, 0, {[field.id]: "invalid"})).toBe(INVALID_MOVE);
    const split = encodeWinterNavalAllocation({
        [record.auto]: {galleon: 1}, [alternative]: {galleon: 1},
    });
    expect(adjustSettlement(state, context("2"), review.id, 0, {[field.id]: split})).toBeUndefined();
    approve(state);
    expect(state.winterNavalReturnChoices).toBeUndefined();
    expect(state.spaces[record.auto].naval.england?.galleon).toBe(autoBefore - 1);
    expect(state.spaces[alternative].naval.england?.galleon).toBe(altBefore + 1);
});
