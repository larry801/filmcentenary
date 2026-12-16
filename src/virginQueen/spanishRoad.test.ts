import {Ctx} from "boardgame.io";
import {VQGame, landCount} from "./constant/general";
import {playCard, spanishRoadMove} from "./moves";
import {setupGame} from "./util";
import {eventTargetOptions} from "./eventTargets";

const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const ready = (): VQGame => {
    const G = game();
    G.spaces.milan.control = "spain";
    G.spaces.milan.unrest = false;
    G.spaces.milan.siege = undefined;
    G.spaces.milan.land.spain = {regular: 2, merc: 0, cav: 0};
    if (!G.powers.spain.cards.includes("vq-003")) G.powers.spain.cards.push("vq-003");
    return G;
};

describe("Spanish Road (card #3)", () => {
    it("adds a Milan regular and moves a formation without interception", () => {
        const G = game();
        G.spaces.milan.control = "spain";
        G.spaces.milan.land.spain = {regular: 2, merc: 0, cav: 0};
        G.spaces.genoa.control = "spain";
        if (!G.powers.spain.cards.includes("vq-003")) G.powers.spain.cards.push("vq-003");

        expect(playCard(G, context(), {cardId: "vq-003", asEvent: true})).toBeUndefined();
        expect(G.spanishRoadAvailable).toBe(true);
        expect(G.spanishRoadImpulse).toBe(G.impulse);
        expect(G.spaces.milan.land.spain.regular).toBe(3);

        expect(spanishRoadMove(G, context(), {to: "genoa", units: {regular: 2}})).toBeUndefined();

        expect(G.spanishRoadAvailable).toBeUndefined();
        expect(G.spanishRoadImpulse).toBeUndefined();
        expect(landCount(G.spaces.genoa.land.spain)).toBe(3);
        expect(G.spaces.milan.land.spain.regular).toBe(1);
    });

    it("expires the prepared move with the impulse that played the event", () => {
        const G = ready();
        G.spaces.genoa.control = "spain";

        expect(playCard(G, context(), {cardId: "vq-003", asEvent: true})).toBeUndefined();
        const before = landCount(G.spaces.genoa.land.spain);
        G.impulse += 1;

        expect(spanishRoadMove(G, context(), {to: "genoa", units: {regular: 1}})).toBe("INVALID_MOVE");
        expect(landCount(G.spaces.genoa.land.spain)).toBe(before);
    });

    it("is playable only while Milan is Spanish, not besieged and not in unrest", () => {
        const cases: ((G: VQGame) => void)[] = [
            (G) => { G.spaces.milan.control = "independent"; },
            (G) => { G.spaces.milan.siege = {by: "protestant", sinceImpulse: 0}; },
            (G) => { G.spaces.milan.unrest = true; },
        ];
        for (const mutate of cases) {
            const G = ready();
            mutate(G);

            expect(playCard(G, context(), {cardId: "vq-003", asEvent: true})).toBe("INVALID_MOVE");
            expect(G.powers.spain.cards).toContain("vq-003");
        }
    });

    it("refuses a leader that started the impulse under siege", () => {
        const G = ready();
        G.leaders.alba = {id: "alba", location: "brussels"};
        G.spaces.brussels.leaders = ["alba"];
        G.spaces.brussels.siege = {by: "protestant", sinceImpulse: 0};

        expect(eventTargetOptions(G, "vq-003", "spain").map((option) => option.value)).not.toContain("alba");
        expect(playCard(G, context(), {cardId: "vq-003", asEvent: true, target: "alba"})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-003");

        // Lifting the siege later in the same impulse does not clear the FAQ
        // restriction: the leader still started the impulse under siege.
        const H = ready();
        H.leaders.alba = {id: "alba", location: "brussels"};
        H.spaces.brussels.leaders = ["alba"];
        H.leadersBesiegedAtImpulse = {impulse: H.impulse, leaders: ["alba"]};
        expect(playCard(H, context(), {cardId: "vq-003", asEvent: true, target: "alba"})).toBe("INVALID_MOVE");
    });

    it("cannot enter a destination containing enemy land, naval or leader units", () => {
        const cases: ((G: VQGame) => void)[] = [
            (G) => { G.spaces.genoa.land = {protestant: {regular: 1, merc: 0, cav: 0}}; },
            (G) => { G.spaces.genoa.naval = {protestant: {galley: 1, galleon: 0, racebuilt: 0, corsair: 0}}; },
            (G) => {
                G.leaders.howard = {id: "howard", location: "genoa"};
                G.spaces.genoa.leaders = ["howard"];
            },
        ];
        for (const setup of cases) {
            const G = ready();
            G.spaces.genoa.control = "spain";
            G.spaces.genoa.land = {};
            G.spaces.genoa.naval = {};
            G.spaces.genoa.leaders = [];
            G.spaces.genoa.unrest = false;
            G.spaces.genoa.siege = undefined;
            setup(G);

            expect(playCard(G, context(), {cardId: "vq-003", asEvent: true})).toBeUndefined();
            expect(spanishRoadMove(G, context(), {to: "genoa", units: {regular: 1}})).toBe("INVALID_MOVE");
            expect(G.spanishRoadAvailable).toBe(true);
        }
    });

    it("cannot route through enemy units or a space in unrest", () => {
        const G = ready();
        // Only the printed Milan-Pavia-Florence-Sienna-Rome corridor is usable.
        for (const state of Object.values(G.spaces)) {
            state.unrest = true;
            state.land = {};
            state.naval = {};
            state.leaders = [];
            delete state.siege;
        }
        for (const id of ["milan", "pavia", "florence", "sienna", "rome"]) {
            G.spaces[id].control = "spain";
            G.spaces[id].land = {};
            G.spaces[id].naval = {};
            G.spaces[id].leaders = [];
            G.spaces[id].unrest = false;
            G.spaces[id].siege = undefined;
        }
        G.spaces.milan.land.spain = {regular: 2, merc: 0, cav: 0};

        expect(playCard(G, context(), {cardId: "vq-003", asEvent: true})).toBeUndefined();
        G.spaces.florence.land = {protestant: {regular: 1, merc: 0, cav: 0}};
        expect(spanishRoadMove(G, context(), {to: "rome", units: {regular: 1}})).toBe("INVALID_MOVE");

        G.spaces.florence.land = {};
        G.spaces.florence.unrest = true;
        expect(spanishRoadMove(G, context(), {to: "rome", units: {regular: 1}})).toBe("INVALID_MOVE");

        G.spaces.florence.unrest = false;
        expect(spanishRoadMove(G, context(), {to: "rome", units: {regular: 1}})).toBeUndefined();
        expect(G.spaces.rome.land.spain?.regular).toBe(1);
    });
});
