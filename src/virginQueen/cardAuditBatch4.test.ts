import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {SPACE_BY_ID, SPACES} from "./mapData";
import {spaceHomes, VQGame} from "./constant/general";
import {cardById} from "./constant/cards";
import {cancelEventResponder, canCancelCardEvent, cardEventOptions} from "./cardEvents";
import {chooseBattle, startBattle} from "./combat";
import {eventBranchChoice} from "./eventBranches";
import {eventTargetOptions} from "./eventTargets";
import {chooseIntercessionUnrest, canPlayDayOfBarricades, finishIntercessionUnrest, playCard} from "./moves";
import {ownerOf} from "./ownership";
import {patronById} from "./scenario";
import {setWar, setupGame} from "./util";

const context = (player = "0", values: number[] = [], events = false): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
    ...(events ? {events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()}} : {}),
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const clearArmies = (G: VQGame): void => {
    for (const space of Object.values(G.spaces)) {
        delete space.land.ottoman;
        delete space.land.spain;
        space.leaders = [];
    }
};

describe("#8 Elite Troops hit dice stay the three it added", () => {
    it("does not count Tilbury Speech dice as Ottoman elite hits", () => {
        const G = game();
        clearArmies(G);
        G.spaces.belgrade.control = "spain";
        G.spaces.belgrade.land.spain = {regular: 1, merc: 0, cav: 0};
        G.spaces.belgrade.land.ottoman = {regular: 1, merc: 0, cav: 0};
        G.spaces.sofia.land.ottoman = {regular: 1, merc: 0, cav: 0};
        G.powers.ottoman.cards = ["vq-008", "vq-040"];
        // 1 base die (5); #8's three dice (4s hit on 4-6 for the Ottoman);
        // #40's two dice (5s, hit on 5-6 only).
        const values = [5, 4, 4, 4, 5, 5, 2, 2];
        G.pendingBattle = {phase: "field", location: "belgrade", attacker: "ottoman", attackers: ["ottoman"],
            defenders: ["spain"], defender: "spain", responding: "ottoman", step: "attackerCards",
            cards: {ottoman: ["vq-008", "vq-040"]}, from: "sofia"};

        const ottomanCtx = (): Ctx => context(ownerOf(G, "ottoman")!, values);
        expect(chooseBattle(G, ottomanCtx(), {choice: "done"})).toBeUndefined();
        expect(chooseBattle(G, context(ownerOf(G, "spain")!, values), {choice: "done"})).toBeUndefined();

        expect(G.pendingBattle!.rolls!.attacker).toHaveLength(6);
        // 1 base hit + 3 elite hits + 2 Tilbury hits.
        expect(G.pendingBattle!.hitCounts!.attacker).toBe(6);
    });
});

describe("#1 Grand Vizier may cancel only regular Event cards", () => {
    it("leaves Response and Home cards to their own responders", () => {
        const G = game();
        G.powers.ottoman.cards = ["vq-001"];
        G.powers.england.cards = ["vq-042", "vq-058"];
        G.powers.france.cards = ["vq-033"];

        // A regular Event card still offers the Vizier.
        expect(cancelEventResponder(G, cardById("vq-021"))?.cardId).toBe("vq-001");

        // Sack! is a Response card: the Vizier may not cancel it, but
        // Catherine's Flying Squadron may when the target is in France.
        expect(cancelEventResponder(G, cardById("vq-044"))).toBeUndefined();
        expect(cancelEventResponder(G, cardById("vq-044"), "rouen")?.cardId).toBe("vq-042");
        expect(canCancelCardEvent(G, cardById("vq-044"))).toBe(false);

        // Jeanne of Navarre is a Response card too; Catherine cancels it
        // instead of the Vizier taking the response window.
        expect(cancelEventResponder(G, cardById("vq-058"))?.cardId).toBe("vq-042");

        // Gouvernante de France is a Home card; only Jeanne may cancel it.
        expect(cancelEventResponder(G, cardById("vq-033"))?.cardId).toBe("vq-058");
    });
});

describe("#5 Papal Bull sponsors Italian patrons only", () => {
    it("drops Holy Roman Empire patrons from the choice window", () => {
        const G = game();
        G.powers.spain.alliedMinors = [...new Set([...G.powers.spain.alliedMinors, "papacy"])];
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "papacy");
        G.pendingCardEvent = {kind: "papalBull", cardId: "vq-005", power: "england", responding: "spain", step: "effect"};

        const patronOptions = cardEventOptions(G, 6).filter((option) => option.id.startsWith("patron:"));
        expect(patronOptions.length).toBeGreaterThan(0);
        for (const option of patronOptions) {
            expect(patronById(G, option.id.slice("patron:".length))?.region).toBe("italy");
        }

        const choice = eventBranchChoice(G, "vq-005", "spain", 6);
        const patronBranch = choice?.branches.find((entry) => entry.id === "patron");
        expect(patronBranch).toBeDefined();
        for (const option of patronBranch!.params[0].options({})) {
            expect(patronById(G, option.value)?.region).toBe("italy");
        }
    });
});

describe("#112 Day of the Barricades needs Paris outside Spanish control", () => {
    it("rejects the event when Spain already controls Paris", () => {
        const G = game();
        G.powers.spain.cards = ["vq-112"];
        G.spaces.paris.control = "spain";
        G.spaces.paris.land = {};
        G.spaces.paris.leaders = [];
        for (const id of ["orleans", "rouen"]) G.spaces[id].control = "spain";
        G.spaces.orleans.land.spain = {regular: 4, merc: 0, cav: 0};
        G.leaders.guise = {id: "guise", power: "spain", kind: "army", location: "orleans", command: 2};

        expect(canPlayDayOfBarricades(G)).toBe(false);
        expect(playCard(G, context(ownerOf(G, "spain")!), {cardId: "vq-112", asEvent: true, target: "take"})).toBe(INVALID_MOVE);
        expect(G.powers.spain.cards).toContain("vq-112");
    });
});

describe("#108 Recusants in England belongs to Spain", () => {
    it("credits the conversions to Spain when another power plays the card", () => {
        const G = game();
        G.powers.england.cards = ["vq-108"];
        G.powers.england.cardPlayed = false;

        const played = playCard(G, context(ownerOf(G, "england")!, [], true), {cardId: "vq-108", asEvent: true, target: "england"});
        expect(played).toBeUndefined();

        expect(G.pendingConversion?.power).toBe("spain");
    });
});

describe("#2 Ottoman Tribute drops a Holy Roman Empire already resolved this turn", () => {
    // The HRE is an unseated, activatable major only in the 2-5 player games;
    // Card FAQ #2 says the threat may not be used against it once its
    // diplomatic status was evaluated this turn.
    const fivePlayer = (): VQGame => setupGame({...context("3"), numPlayers: 5} as Ctx, {scenario: "campaign"});
    const targets = (G: VQGame): string[] =>
        eventTargetOptions(G, "vq-002", "ottoman").map((option) => option.value);

    it("offers the HRE while its status is still open", () => {
        const G = fivePlayer();
        expect(G.activatedMajors).toEqual({});
        expect(targets(G)).toContain("hre");
    });

    it("drops the HRE once its diplomacy resolved and rejects the play", () => {
        const G = fivePlayer();
        G.majorDiplomacyResolved = ["hre"];
        expect(targets(G)).not.toContain("hre");
        G.powers.ottoman.cards = ["vq-002"];
        G.powers.hre.cards = ["vq-020"];
        G.powers.hre.treasures = [3];
        expect(playCard(G, context("3"), {cardId: "vq-002", asEvent: true, target: "hre"})).toBe(INVALID_MOVE);
        expect(G.powers.ottoman.cards).toContain("vq-002");
    });

    it("resolves the HRE diplomacy when the tribute threat declares war", () => {
        const G = fivePlayer();
        G.powers.ottoman.cards = ["vq-002"];
        G.powers.hre.cards = [];
        G.powers.hre.treasures = [];
        expect(playCard(G, context("3", [], true), {cardId: "vq-002", asEvent: true, target: "hre"})).toBeUndefined();
        expect(G.majorDiplomacyResolved).toContain("hre");
    });
});

describe("#34 Holy Roman Intercession unrest is placed by the enemy, not the HRE", () => {
    it("opens the enemy's stage and accepts only its choice", () => {
        const events = {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()};
        const ctx = {...context("4", [1, 1, 2, 3, 4]), events} as unknown as Ctx;
        const G = setupGame({...context("4"), numPlayers: 6} as Ctx, {scenario: "campaign"});
        setWar(G, "france", "spain");
        G.powers.hre.cards = ["vq-034"];

        // The enemy of #34 is Spain (the declared-on power), so Spain's seat
        // gets the window, not the HRE that played the card.
        expect(playCard(G, ctx, {cardId: "vq-034", asEvent: true, target: "france:spain"})).toBeUndefined();
        expect(G.pendingIntercession?.responding).toBe("spain");
        expect(events.setActivePlayers).toHaveBeenCalledWith({value: {[ownerOf(G, "spain")!]: "intercessionChoice"}});

        // The HRE's and France's clients cannot place the markers.
        expect(chooseIntercessionUnrest(G, context("4"), {space: "vienna"})).toBe(INVALID_MOVE);
        expect(chooseIntercessionUnrest(G, context(ownerOf(G, "france")!), {space: "vienna"})).toBe(INVALID_MOVE);

        expect(chooseIntercessionUnrest(G, context(ownerOf(G, "spain")!), {space: "vienna"})).toBeUndefined();
        expect(G.spaces.vienna.unrest).toBe(true);
        expect(G.pendingIntercession?.remaining).toBe(1);
    });

    it("lets the enemy hand the rest of the placement to the engine", () => {
        const G = game();
        G.pendingIntercession = {power: "hre", responding: "spain", ally: "france", enemy: "spain", dice: [1, 1, 2, 3, 4], remaining: 2};
        G.spaces.vienna.unrest = true;
        const endStage = jest.fn();
        const spain = {...context(ownerOf(G, "spain")!), events: {endStage}} as unknown as Ctx;

        // Only the responding power may take the automatic path.
        expect(chooseIntercessionUnrest(G, context(ownerOf(G, "france")!), {space: "auto"})).toBe(INVALID_MOVE);
        expect(chooseIntercessionUnrest(G, spain, {space: "auto"})).toBeUndefined();

        expect(G.pendingIntercession).toBeUndefined();
        expect(endStage).toHaveBeenCalled();
        const unrest = Object.keys(G.spaces).filter((id) => G.spaces[id].unrest);
        // Vienna was already marked, so the two automatic markers land elsewhere.
        expect(unrest).toHaveLength(3);
        for (const id of unrest) expect(spaceHomes(SPACE_BY_ID[id])).toContain("hre");
    });

    it("auto-completes an abandoned window with the printed placement", () => {
        const G = game();
        G.pendingIntercession = {power: "hre", responding: "spain", ally: "france", enemy: "spain", dice: [1, 1, 2, 3, 4], remaining: 2};
        // Phase change / next turn uses the safety net instead of stalling.
        finishIntercessionUnrest(G, 0, context("4"));
        expect(G.pendingIntercession).toBeUndefined();
        const unrest = Object.keys(G.spaces).filter((id) => G.spaces[id].unrest);
        expect(unrest).toHaveLength(2);
        for (const id of unrest) expect(spaceHomes(SPACE_BY_ID[id])).toContain("hre");
    });
});
