import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseAbjuration, playCard, recruit} from "./moves";
import {SPACES, SPACE_BY_ID} from "./mapData";
import {setWar, setupGame, spaceTreatsAsHome} from "./util";

const context = (player: string, values: number[] = []): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context("5"), phase: "action"} as Ctx);

describe("VQ card audit batch 2", () => {
    it("#22 Ottoman expedition before Suez is damaged and carries no colony", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-022"];
        G.powers.ottoman.seaCaptains = ["muratReis"];
        G.powers.ottoman.cp = 0;
        G.worldCaptains = {};
        G.suezDone = false;

        expect(playCard(G, context("0"), {cardId: "vq-022", asEvent: true, target: "muratReis"})).toBeUndefined();

        expect(G.worldCaptains.muratReis?.damaged).toBe(true);
        expect(G.worldCaptains.muratReis?.colony).toBe(false);
        expect(G.powers.ottoman.cp).toBe(3);

        const M = game();
        M.powers.ottoman.cards = ["vq-022"];
        M.powers.ottoman.seaCaptains = ["muratReis"];
        M.powers.ottoman.cp = 0;
        M.worldCaptains = {};
        M.suezDone = true;
        expect(playCard(M, context("0"), {cardId: "vq-022", asEvent: true, target: "muratReis"})).toBeUndefined();

        expect(M.worldCaptains.muratReis?.damaged).toBe(false);
        expect(M.worldCaptains.muratReis?.colony).toBe(true);
    });

    it("#3 Spanish Road can move an army leader to Milan", () => {
        const G = game();
        G.powers.spain.cards = ["vq-003"];
        G.spaces.milan.control = "spain";
        G.spaces.milan.land.spain = {regular: 2, merc: 0, cav: 0};
        G.leaders.alba = {id: "alba", location: "brussels"};
        G.spaces.brussels.leaders = ["alba"];

        expect(playCard(G, context("1"), {cardId: "vq-003", asEvent: true, target: "alba"})).toBeUndefined();

        expect(G.leaders.alba.location).toBe("milan");
        expect(G.spaces.milan.leaders).toContain("alba");
        expect(G.spaces.brussels.leaders).not.toContain("alba");
        expect(G.spaces.milan.land.spain.regular).toBe(3);
    });

    it("#30 Ruler Falls Ill lets a Spanish leader choose Milan", () => {
        const G = game();
        G.powers.france.cards = ["vq-030"];
        G.leaders.alba = {id: "alba", location: "rotterdam"};
        G.spaces.rotterdam.leaders = ["alba"];

        expect(playCard(G, context("3"), {cardId: "vq-030", asEvent: true, target: "spain:return:alba:milan"})).toBeUndefined();

        expect(G.leaders.alba.location).toBe("milan");
        expect(G.spaces.milan.leaders).toContain("alba");
        expect(G.skipImpulse).toContain("spain");
    });

    it("#33 keeps the final Protestant religious space in France while flipping control", () => {
        const G = game();
        setWar(G, "france", "protestant");
        G.powers.france.cards = ["vq-033", "vq-020"];
        for (const space of SPACES.filter((def) => def.area === "france")) {
            G.spaces[space.id].control = "france";
            G.spaces[space.id].religion = "catholic";
        }
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.religion = "protestant";

        expect(playCard(G, context("3", [6]), {cardId: "vq-033", asEvent: true, target: "convert:orleans"})).toBeUndefined();

        expect(G.spaces.orleans.control).toBe("france");
        expect(G.spaces.orleans.religion).toBe("protestant");
        expect(G.protestantRebellionBlockedTurn).toBe(G.year);
    });

    it("#58 withdraws allied non-Protestant units from Bayonne and rejects a French ally", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-058"];
        G.powers.protestant.allies = ["england"];
        G.powers.england.allies = ["protestant"];
        G.spaces.bayonne.control = "france";
        G.spaces.bayonne.land = {
            france: {regular: 2, merc: 0, cav: 0},
            england: {regular: 1, merc: 0, cav: 0},
        };

        expect(playCard(G, context("5"), {cardId: "vq-058", asEvent: true})).toBeUndefined();

        expect(G.spaces.bayonne.land.france).toBeUndefined();
        expect(G.spaces.bayonne.land.england).toBeUndefined();
        expect(G.spaces.bayonne.control).toBe("protestant");
        expect(G.spaces.bayonne.land.protestant?.regular).toBe(1);
        expect(G.removed).toContain("vq-058");

        const allied = game();
        allied.powers.protestant.cards = ["vq-058"];
        allied.powers.protestant.allies = ["france"];
        allied.powers.france.allies = ["protestant"];
        expect(playCard(allied, context("5"), {cardId: "vq-058", asEvent: true})).toBe("INVALID_MOVE");
        expect(allied.powers.protestant.cards).toContain("vq-058");
    });

    it("#109 rejects an unrest target and places Walloons even with fewer regulars", () => {
        const G = game();
        G.powers.spain.cards = ["vq-109"];
        G.spaces.brussels.unrest = true;

        expect(playCard(G, context("1"), {cardId: "vq-109", asEvent: true, target: "brussels"})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-109");

        const W = game();
        W.powers.spain.cards = ["vq-109"];
        for (const space of SPACES.filter((def) => def.area === "netherlands")) {
            W.spaces[space.id].land = {};
            W.spaces[space.id].unrest = false;
            W.spaces[space.id].siege = undefined;
        }
        W.spaces.brussels.land.spain = {regular: 1, merc: 0, cav: 0};

        expect(playCard(W, context("1"), {cardId: "vq-109", asEvent: true, target: "guards:4"})).toBeUndefined();

        const dutch = SPACES.filter((def) => def.area === "netherlands");
        const regulars = dutch.reduce((n, space) => n + (W.spaces[space.id].land.spain?.regular ?? 0), 0);
        const walloons = dutch.reduce((n, space) => n + (W.spaces[space.id].land.spain?.walloon ?? 0), 0);
        const mercs = dutch.reduce((n, space) => n + (W.spaces[space.id].land.spain?.merc ?? 0), 0);
        expect(regulars).toBe(4);
        expect(walloons).toBe(4);
        expect(mercs).toBe(0);
    });

    it("#111 displaces units from Paris and treats Paris as a Huguenot home", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-111"];
        G.spaces.paris.control = "france";
        G.spaces.paris.land = {spain: {regular: 1, merc: 0, cav: 0}};
        G.spaces.orleans.control = "protestant";
        G.spaces.orleans.land = {protestant: {regular: 5, merc: 0, cav: 0}};
        G.spaces.rouen.control = "protestant";
        G.leaders.navarre = {id: "navarre", power: "protestant", kind: "army", location: "orleans", command: 8};

        expect(playCard(G, context("5"), {cardId: "vq-111", asEvent: true})).toBeUndefined();

        expect(G.spaces.paris.land.spain).toBeUndefined();
        expect(G.parisHuguenotHome).toBe(true);
        expect(spaceTreatsAsHome(G, SPACE_BY_ID.paris, "protestant")).toBe(true);
        G.powers.protestant.cp = 10;
        expect(recruit(G, context("5"), {space: "paris", kind: "regular"})).toBeUndefined();
    });

    it("#15 Storms can force an expedition navigation check", () => {
        const G = game();
        G.powers.england.cards = ["vq-015"];
        G.worldCaptains.frobisher = {power: "england", location: "northAtlantic", damaged: false, colony: false};
        G.powers.england.seaCaptains = [];

        expect(playCard(G, context("2", [2, 2]), {cardId: "vq-015", asEvent: true, target: "frobisher"})).toBeUndefined();

        expect(G.worldCaptains.frobisher).toBeUndefined();
        expect(G.lastRolls).toContain("= 6");
    });

    it("#80 Black Queen option 1 plants an operative and adds the attack bonus", () => {
        const G = game();
        G.year = 3;
        G.powers.france.cards = ["vq-080"];
        G.powers.france.cp = 0;
        G.informants = [];
        G.leaders.alba = {id: "alba", location: "paris"};
        G.spaces.paris.leaders = ["alba"];

        expect(playCard(G, context("3"), {cardId: "vq-080", asEvent: true, target: "assassinate:alba"})).toBeUndefined();

        expect(G.informants.some((info) => info.owner === "france" && info.target === "spain")).toBe(true);
        expect(G.lastRolls).toContain("assassination: 6 dice");

        const P = game();
        P.year = 3;
        P.powers.france.cards = ["vq-080"];
        P.informants = [];
        const hand = P.powers.france.cards.length;

        expect(playCard(P, context("3"), {cardId: "vq-080", asEvent: true, target: "plant:england"})).toBeUndefined();

        expect(P.informants.some((info) => info.owner === "france" && info.target === "england")).toBe(true);
        expect(P.powers.france.cards).toHaveLength(hand);
    });

    it("#103 allows a power at war to offer, flips it to Allied, and excludes allied France", () => {
        const G = game();
        G.powers.england.cards = ["vq-103"];
        G.powers.france.allies = ["spain"];
        G.powers.spain.allies = ["france"];
        G.spaces.amsterdam.control = "protestant";
        G.spaces.amsterdam.land = {};
        G.spaces.amsterdam.naval = {};
        G.spaces.amsterdam.leaders = [];
        G.spaces.amsterdam.siege = undefined;
        G.spaces.amsterdam.unrest = true;
        G.spaces.london.land.england = {regular: 2, merc: 1, cav: 1};
        setWar(G, "england", "protestant");

        expect(playCard(G, context("2"), {cardId: "vq-103", asEvent: true, target: "amsterdam"})).toBeUndefined();

        expect(G.pendingAbjuration?.offers.some((offer) => offer.power === "england")).toBe(true);
        expect(G.pendingAbjuration?.offers.some((offer) => offer.power === "france")).toBe(false);

        expect(chooseAbjuration(G, context("5"), {power: "england"})).toBeUndefined();

        expect(G.powers.england.allies).toContain("protestant");
        expect(G.powers.england.wars).not.toContain("protestant");
        expect(G.spaces.amsterdam.land.england).toBeDefined();
        expect(G.spaces.london.land.england.regular).toBe(0);
        expect(G.removed).toContain("vq-103");
    });

    it("#106 uses the higher companion Navigation and rolls survival separately", () => {
        const G = game();
        G.powers.england.cards = ["vq-062"];
        G.worldCaptains.drake = {
            power: "england",
            location: "northAtlantic",
            damaged: false,
            colony: false,
            companion: "hawkins",
            companionDamaged: false,
            treasureValues: [3],
        };
        G.powers.england.seaCaptains = [];
        G.seaCaptainReturn = {};

        expect(playCard(G, context("2", [3]), {cardId: "vq-062", asEvent: true, target: "drake"})).toBeUndefined();
        expect(G.worldCaptains.drake).toBeDefined();

        const F = game();
        F.powers.england.cards = ["vq-062"];
        F.worldCaptains.drake = {
            power: "england",
            location: "northAtlantic",
            damaged: false,
            colony: false,
            companion: "hawkins",
            companionDamaged: false,
            treasureValues: [3],
        };
        F.powers.england.seaCaptains = [];
        F.seaCaptainReturn = {};

        expect(playCard(F, context("2", [6, 6, 1]), {cardId: "vq-062", asEvent: true, target: "drake"})).toBeUndefined();

        expect(F.worldCaptains.drake).toBeUndefined();
        expect(F.seaCaptainReturn?.drake).toBeUndefined();
        expect(F.seaCaptainReturn?.hawkins).toBeDefined();
        expect(F.log.join("\n")).toContain("1 treasure(s) are lost");
    });

    it("#43 Experienced Navigator marker is unique while in play", () => {
        const G = game();
        G.powers.england.cards = ["vq-043"];
        G.worldCaptains.frobisher = {
            power: "england",
            location: "chileanCoast",
            damaged: false,
            colony: false,
            navigationBonus: 3,
        };
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, colony: false};

        expect(playCard(G, context("2"), {cardId: "vq-043", asEvent: true, target: "drake"})).toBe("INVALID_MOVE");
        expect(G.worldCaptains.drake.navigationBonus).toBeUndefined();
    });
});
