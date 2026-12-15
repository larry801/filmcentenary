import {Ctx} from "boardgame.io";
import {RoyalDef, VQGame} from "./constant/general";
import {chooseGouvernanteSpaces, playCard, rebellion} from "./moves";
import {SPACES} from "./mapData";
import {rebellionTargets, resolveMarriages, setWar, setupGame} from "./util";

const context = (values: number[] = [], player = "3"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const royal = (id: string, power: RoyalDef["power"], gender: "male" | "female"): RoyalDef => ({
    id, name: id, power, gender, eligibility: 0, alive: true, married: false, status: "available",
});

describe("Gouvernante de France (card #33)", () => {
    it("places the +2 Wedding Festivities marker and draws a card", () => {
        const G = game();
        if (!G.powers.france.cards.includes("vq-033")) G.powers.france.cards.push("vq-033");
        const male = royal("henryIII", "france", "male");
        const female = royal("fg", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betrothals = [{male: male.id, female: female.id}];
        const hand = G.powers.france.cards.length;

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true})).toBeUndefined();

        expect(G.marriageFestivities).toBe("france");
        expect(G.powers.france.cards.length).toBe(hand);
    });

    it("can retrieve Grand Tour instead of drawing", () => {
        const G = game();
        if (!G.powers.france.cards.includes("vq-033")) G.powers.france.cards.push("vq-033");
        const male = royal("henryIII", "france", "male");
        const female = royal("fg3", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betroths = undefined;
        G.betrothals = [{male: male.id, female: female.id}];
        G.discard = ["vq-053"];

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true, target: "retrieve"})).toBeUndefined();

        expect(G.marriageFestivities).toBe("france");
        expect(G.powers.france.cards).toContain("vq-053");
    });

    it("uses option 2 and lets the Protestant choose the spaces to convert", () => {
        const G = game();
        setWar(G, "france", "protestant");
        G.powers.france.cards = ["vq-033", "vq-020"];
        for (const space of SPACES.filter((def) => def.area === "france")) {
            G.spaces[space.id].control = "france";
            G.spaces[space.id].religion = "catholic";
        }
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.religion = "protestant";
        G.spaces.bourges.control = "protestant";
        G.spaces.bourges.religion = "protestant";

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true})).toBeUndefined();

        expect(G.pendingGouvernante?.result).toBe(8);
        expect(G.pendingGouvernante?.eligible.sort()).toEqual(["bourges", "orleans"]);
        // France cannot answer for the Protestant, and the selection must cover
        // every eligible space when the roll is larger than the eligible pool.
        expect(chooseGouvernanteSpaces(G, context([], "3"), {spaces: ["orleans", "bourges"]})).toBe("INVALID_MOVE");
        expect(chooseGouvernanteSpaces(G, context([], "5"), {spaces: ["orleans"]})).toBe("INVALID_MOVE");
        expect(G.pendingGouvernante).toBeDefined();
        expect(chooseGouvernanteSpaces(G, context([], "5"), {spaces: ["orleans", "bourges"]})).toBeUndefined();

        expect(G.pendingGouvernante).toBeUndefined();
        expect(G.protestantRebellionBlockedTurn).toBe(G.year);
        expect(G.spaces.orleans.control).toBe("france");
        expect(G.spaces.orleans.religion).toBe("catholic");
        expect(G.spaces.bourges.control).toBe("france");
        // Rule 18.1 core presence leaves one Protestant religious space.
        expect([G.spaces.orleans.religion, G.spaces.bourges.religion].filter((r) => r === "protestant")).toHaveLength(1);
        expect(rebellion(G, {currentPlayer: "5", playerID: "5", phase: "action", numPlayers: 6,
            random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards}} as never, {space: "orleans", cp: 2})).toBeDefined();
    });

    it("keeps the final Protestant religious space in France while converting control", () => {
        const G = game();
        setWar(G, "france", "protestant");
        G.powers.france.cards = ["vq-033", "vq-020"];
        for (const space of SPACES.filter((def) => def.area === "france")) {
            G.spaces[space.id].control = "france";
            G.spaces[space.id].religion = "catholic";
        }
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.religion = "protestant";

        expect(playCard(G, context([1]), {cardId: "vq-033", asEvent: true})).toBeUndefined();
        expect(chooseGouvernanteSpaces(G, context([], "5"), {spaces: ["orleans"]})).toBeUndefined();

        expect(G.spaces.orleans.control).toBe("france");
        expect(G.spaces.orleans.religion).toBe("protestant");
    });

    it("retrieves and immediately plays Grand Tour", () => {
        const G = game();
        if (!G.powers.france.cards.includes("vq-033")) G.powers.france.cards.push("vq-033");
        const male = royal("henryIII", "france", "male");
        const female = royal("fg4", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betroths = undefined;
        G.betrothals = [{male: male.id, female: female.id}];
        G.discard = ["vq-053", "vq-063"];
        G.powers.france.cards = G.powers.france.cards.filter((id) => id !== "vq-053");
        G.spaces.paris.land.france = {regular: 0, merc: 0, cav: 0};
        G.powers.france.cardPlayed = false;

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true,
            target: "retrieve:vq-053:play:retrieve|reinforce"})).toBeUndefined();

        expect(G.marriageFestivities).toBe("france");
        expect(G.playedThisTurn?.france).toContain("vq-053");
        expect(G.powers.france.cards).toContain("vq-063");
        expect(G.spaces.paris.land.france?.regular).toBe(1);
    });

    it("leaves Grand Tour in the discard pile when the immediate play is illegal", () => {
        const G = game();
        if (!G.powers.france.cards.includes("vq-033")) G.powers.france.cards.push("vq-033");
        const male = royal("henryIII", "france", "male");
        const female = royal("fg6", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betrothals = [{male: male.id, female: female.id}];
        G.discard = ["vq-053"];
        G.powers.france.cards = G.powers.france.cards.filter((id) => id !== "vq-053");
        G.lockedCards = {france: ["vq-053"]};
        const before = G.powers.france.cards.length;

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true,
            target: "retrieve:vq-053:play:retrieve|reinforce"})).toBeUndefined();

        expect(G.discard).toContain("vq-053");
        expect(G.powers.france.cards).not.toContain("vq-053");
        expect(G.powers.france.cards).toHaveLength(before - 1);
        expect(G.marriageFestivities).toBe("france");
    });

    it("rejects malformed retrieval targets", () => {
        const G = game();
        G.powers.france.cards = ["vq-033", "vq-020"];
        const male = royal("henryIII", "france", "male");
        const female = royal("fg7", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betrothals = [{male: male.id, female: female.id}];
        G.discard = ["vq-053"];

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true, target: "retrieve:vq-053:play:"})).toBe("INVALID_MOVE");
        expect(G.powers.france.cards).toContain("vq-033");
    });

    it("cannot retrieve Grand Tour when France played it this turn", () => {
        const G = game();
        G.powers.france.cards = ["vq-033", "vq-020"];
        const male = royal("henryIII", "france", "male");
        const female = royal("fg5", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betrothals = [{male: male.id, female: female.id}];
        G.discard = ["vq-053"];
        G.playedThisTurn = {france: ["vq-053"]};

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true, target: "retrieve"})).toBe("INVALID_MOVE");
        expect(G.powers.france.cards).toContain("vq-033");
    });

    it("blocks rebellions only in France for the rest of the turn", () => {
        const G = game();
        setWar(G, "france", "protestant");
        G.powers.france.cards = ["vq-033", "vq-020"];
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.religion = "protestant";
        G.spaces.antwerp.control = "spain";
        G.spaces.antwerp.religion = "protestant";
        G.spaces.antwerp.land = {};
        G.spaces.antwerp.naval = {};
        G.spaces.antwerp.siege = undefined;
        G.spaces.antwerp.unrest = false;
        G.rebellionAreasThisImpulse = undefined;
        G.powers.protestant.cp = 10;

        expect(playCard(G, context([1]), {cardId: "vq-033", asEvent: true, target: "convert:orleans"})).toBeUndefined();

        expect(G.protestantRebellionBlockedTurn).toBe(G.year);
        expect(rebellionTargets(G)).not.toContain("orleans");
        expect(rebellionTargets(G)).toContain("antwerp");
        expect(rebellion(G, {currentPlayer: "5", playerID: "5", phase: "action", numPlayers: 6,
            random: {Die: () => 1, Shuffle: (cards: unknown[]) => cards}} as never,
        {space: "antwerp", cp: 2})).toBeUndefined();
        expect(G.spaces.antwerp.control).toBe("protestant");
    });

    it("can choose which French space to convert", () => {
        const G = game();
        setWar(G, "france", "protestant");
        G.powers.france.cards = ["vq-033", "vq-020"];
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.religion = "protestant";
        G.spaces.bourges.control = "protestant";
        G.spaces.bourges.religion = "protestant";

        expect(playCard(G, context([6]), {cardId: "vq-033", asEvent: true, target: "convert:bourges"})).toBeUndefined();

        expect(G.spaces.bourges.control).toBe("france");
        expect(G.spaces.orleans.control).toBe("protestant");
    });

    it("applies +2 to the French marriage roll", () => {
        const G = game();
        if (!G.powers.france.cards.includes("vq-033")) G.powers.france.cards.push("vq-033");
        const male = royal("henryIII", "france", "male");
        const female = royal("fg2", "england", "female");
        G.royals = G.royals.filter((r) => r.id !== male.id && r.id !== female.id);
        G.royals.push(male, female);
        G.betrothals = [{male: male.id, female: female.id}];
        playCard(G, context([6]), {cardId: "vq-033", asEvent: true});

        resolveMarriages(G, context([4, 3]));

        expect(G.marriageFestivities).toBeUndefined();
        expect(G.lastRolls).toContain("9");
        expect(male.married).toBe(false);
        expect(female.married).toBe(false);
    });
});
