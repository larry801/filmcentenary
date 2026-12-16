import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {branchParamValues, eventBranchChoice, eventBranchTarget} from "./eventBranches";
import {playCard} from "./moves";
import {eventTargetOptions} from "./eventTargets";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";
import {SPACES} from "./mapData";

const context = (seat = "1", die = 3): Ctx => ({
    currentPlayer: seat,
    playerID: seat,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => die, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (die = 3): VQGame => setupGame({...context("1", die), phase: "action"} as Ctx);

const seat = (G: VQGame, power: Parameters<typeof ownerOf>[1]): string => ownerOf(G, power)!;

const branchTarget = (
    G: VQGame, cardId: string, power: Parameters<typeof ownerOf>[1], stored: Record<string, string> = {},
    branchId?: string,
): string => {
    const choice = eventBranchChoice(G, cardId, power, 6)!;
    const branch = branchId === undefined ? choice.branches[0] : choice.branches.find((entry) => entry.id === branchId)!;
    const values = branchParamValues(branch, stored);
    return eventBranchTarget([branch], {[branch.id]: values})!;
};

describe("audit target-selection fixes", () => {
    it("#21 foreign volunteers lets the player place the three regulars in chosen spaces", () => {
        const G = game();
        G.powers.spain.cards = ["vq-021"];
        const choice = eventBranchChoice(G, "vq-021", "spain", 6)!;
        const branch = choice.branches[0];
        const spaces = branch.params[0].options({}).map((option) => option.value);
        expect(spaces.length).toBeGreaterThan(1);
        const [first, second] = spaces;
        const firstBefore = G.spaces[first].land.spain?.regular ?? 0;
        const secondBefore = G.spaces[second].land.spain?.regular ?? 0;
        const target = branchTarget(G, "vq-021", "spain", {space1: first, space2: first, space3: second});

        expect(target).toBe(`${first}:${first}:${second}`);
        expect(playCard(G, context(seat(G, "spain")), {cardId: "vq-021", asEvent: true, target})).toBeUndefined();

        expect(G.spaces[first].land.spain?.regular).toBe(firstBefore + 2);
        expect(G.spaces[second].land.spain?.regular).toBe(secondBefore + 1);
    });

    it("#50 council of troubles can take chosen spaces or no space at all", () => {
        const setup = (): VQGame => {
            const G = game();
            G.powers.spain.cards = ["vq-050"];
            G.spaces.brussels.control = "spain";
            G.spaces.brussels.land.spain = {regular: 5, merc: 0, cav: 0};
            G.spaces.utrecht.control = "protestant";
            G.spaces.utrecht.land = {};
            G.spaces.utrecht.religion = "protestant";
            G.spaces.utrecht.unrest = false;
            G.spaces.utrecht.siege = undefined;
            return G;
        };
        const noTake = setup();
        expect(branchTarget(noTake, "vq-050", "spain")).toBe("none");
        expect(playCard(noTake, context(seat(noTake, "spain")),
            {cardId: "vq-050", asEvent: true, target: "none"})).toBeUndefined();
        expect(noTake.spaces.utrecht.control).toBe("protestant");

        const take = setup();
        expect(branchTarget(take, "vq-050", "spain", {space1: "utrecht"})).toBe("utrecht");
        expect(playCard(take, context(seat(take, "spain")),
            {cardId: "vq-050", asEvent: true, target: "utrecht"})).toBeUndefined();
        expect(take.spaces.utrecht.control).toBe("spain");
    });

    it("#52 foxes book converts the two English Catholic spaces chosen by the player", () => {
        const G = game();
        G.powers.england.cards = ["vq-052"];
        for (const space of SPACES.filter((def) => def.area === "england")) {
            G.spaces[space.id].religion = "protestant";
        }
        for (const id of ["london", "york", "bristol"]) G.spaces[id].religion = "catholic";
        const choice = eventBranchChoice(G, "vq-052", "england", 6)!;
        const branch = choice.branches[0];
        const englishOptions = branch.params.find((entry) => entry.id === "space1")!.options({})
            .map((option) => option.value);
        expect(englishOptions).toEqual(expect.arrayContaining(["london", "york", "bristol"]));
        const target = branchTarget(G, "vq-052", "england", {space1: "london", space2: "york"});

        expect(target).toBe("london:york");
        expect(playCard(G, context(seat(G, "england")), {cardId: "vq-052", asEvent: true, target})).toBeUndefined();

        expect(G.spaces.london.religion).toBe("protestant");
        expect(G.spaces.york.religion).toBe("protestant");
        expect(G.spaces.bristol.religion).toBe("catholic");
    });

    it("#111 Paris is Worth a Mass can name two additional neighbouring spaces", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-111"];
        G.spaces.paris.control = "protestant";
        G.spaces.paris.land = {};
        for (const space of SPACES.filter((def) => def.area === "france")) {
            if (space.id === "paris") continue;
            G.spaces[space.id].control = "france";
        }
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.land = {protestant: {regular: 5, merc: 0, cav: 0}};
        G.leaders.navarre = {id: "navarre", power: "protestant", kind: "army", location: "orleans", command: 8} as never;
        const choice = eventBranchChoice(G, "vq-111", "protestant", 6)!;
        const branch = choice.branches[0];
        const options = branch.params[0].options({}).map((option) => option.value);
        const chosen = options.filter((id) => G.spaces[id].control === "france").slice(0, 2);
        expect(chosen).toHaveLength(2);
        const target = branchTarget(G, "vq-111", "protestant", {space1: chosen[0], space2: chosen[1]});

        expect(target).toBe(`paris:${chosen[0]}:${chosen[1]}`);
        expect(playCard(G, context(seat(G, "protestant")), {cardId: "vq-111", asEvent: true, target})).toBeUndefined();

        expect(G.spaces.paris.control).toBe("protestant");
        expect(G.spaces[chosen[0]].control).toBe("protestant");
        expect(G.spaces[chosen[1]].control).toBe("protestant");
    });

    it("#19 allows an explicit influence removal spread chosen by the card player", () => {
        const G = game();
        G.powers.france.cards = ["vq-019"];
        G.powers.spain.influence = {papacy: 3, venice: 3};
        const target = branchTarget(G, "vq-019", "france", {
            power: "spain", remove_papacy: "1", remove_venice: "2",
        });

        expect(playCard(G, context(seat(G, "france")), {cardId: "vq-019", asEvent: true, target})).toBeUndefined();

        expect(G.powers.spain.influence.papacy).toBe(2);
        expect(G.powers.spain.influence.venice).toBe(1);
    });

    it("#69 tenth penny offers each eligible Netherlands rebellion target", () => {
        const G = game(1);
        G.powers.protestant.cards = ["vq-069"];
        for (const id of ["ghent", "utrecht"]) {
            G.spaces[id].control = "spain";
            G.spaces[id].religion = "protestant";
            G.spaces[id].siege = undefined;
            G.spaces[id].land = {};
        }
        const options = eventTargetOptions(G, "vq-069", "protestant").map((option) => option.value);
        expect(options).toEqual(expect.arrayContaining(["rebel:ghent", "rebel:utrecht", "seize"]));
        expect(options).not.toContain("rebel");

        expect(playCard(G, context(seat(G, "protestant")), {
            cardId: "vq-069", asEvent: true, target: "rebel:utrecht",
        })).toBeUndefined();
        expect(G.spaces.utrecht.control).toBe("protestant");
        expect(G.spaces.ghent.control).toBe("spain");
    });

    it("#20 allows an arbitrary three-point influence split and a separate status check target", () => {
        const G = game();
        G.powers.france.cards = ["vq-020"];
        const choice = eventBranchChoice(G, "vq-020", "france", 6)!;
        const branch = choice.branches[0];
        const allocation = branch.params.find((entry) => entry.id === "allocation")!.options({})
            .map((option) => option.value).find((value) => value.split(":").length >= 4);
        expect(allocation).toBeDefined();
        const pairs = allocation!.split(":");
        const target = branchTarget(G, "vq-020", "france", {allocation: allocation!, resolve: "venice"});
        expect(target.endsWith("|resolve:venice")).toBe(true);
        const before = new Map<string, number>();
        for (let index = 0; index + 1 < pairs.length; index += 2) {
            before.set(pairs[index], G.powers.france.influence[pairs[index] as never] ?? 0);
        }

        expect(playCard(G, context(seat(G, "france")), {cardId: "vq-020", asEvent: true, target})).toBeUndefined();

        for (let index = 0; index + 1 < pairs.length; index += 2) {
            expect(G.powers.france.influence[pairs[index] as never])
                .toBe((before.get(pairs[index]) ?? 0) + Number(pairs[index + 1]));
        }
        expect(G.minorDiplomacyResolved).toContain("venice");
    });
});
