import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {POWERS, Power, VQGame} from "./constant/general";
import {chooseMinorIntervention, declareWar, formAlliance, respondMinorWarDeclaration} from "./moves";
import {moveError} from "./movePolicy";
import {declareOttomanTributeWar, resolveMinorDiplomacy, setupGame, warCost} from "./util";

const context = (player = "1", phase = "diplomacy"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const game = (scenario?: "tournament"): VQGame =>
    setupGame(context(), scenario === undefined ? undefined : {scenario});

const setInfluence = (G: VQGame, minor: "ireland" | "venice", power: Power, value: number): void => {
    for (const p of POWERS) G.powers[p].influence[minor] = 0;
    G.powers[power].influence[minor] = value;
};

describe("England-Spain DOW cost (rule 9.5 and the PAC3 chart)", () => {
    it("starts the Campaign at 5 and applies capture/execution without stacking them", () => {
        const G = game();
        expect(warCost(G, "england", "spain")).toBe(5);
        G.espionage!.mary = "captured";
        expect(warCost(G, "england", "spain")).toBe(3);
        // "—3 CP if Mary executed / —2 CP if captured (but not yet executed)".
        G.maryExecuted = true;
        expect(warCost(G, "england", "spain")).toBe(2);
        G.elizabethExcommunicated = true;
        expect(warCost(G, "england", "spain")).toBe(1);
    });

    it("opens the Tournament at 3 because Mary starts captured", () => {
        const G = game("tournament");
        expect(G.espionage!.mary).toBe("captured");
        expect(warCost(G, "spain", "england")).toBe(3);
        // Rule 9.2: no alliance while the cost is 3 or less.
        expect(formAlliance(G, context("1"), {target: "england"})).toBe(INVALID_MOVE);
    });
});

describe("France may not ally with Spain and the Protestant together (rule 9.2)", () => {
    it("refuses the second alliance whichever order they arrive in", () => {
        const G = game();
        expect(formAlliance(G, context("1"), {target: "france"})).toBeUndefined();
        expect(formAlliance(G, context("5"), {target: "france"})).toBe(INVALID_MOVE);

        const H = game();
        expect(formAlliance(H, context("5"), {target: "france"})).toBeUndefined();
        expect(formAlliance(H, context("1"), {target: "france"})).toBe(INVALID_MOVE);
    });
});

describe("one payment covers every declaration in the diplomacy step (rule 9.4 step 3)", () => {
    it("spends a single 5 CP card on two declarations whose total is 5", () => {
        const G = game();
        G.powers.england.cards = ["vq-021"];
        G.powers.england.treasures = [];
        G.powers.england.cp = 0;

        expect(declareWar(G, context("2"), {target: "ottoman"})).toBeUndefined();
        expect(G.powers.england.cards).toEqual([]);
        // England-HRE is 3 CP, covered by the 3 CP left over from the 5 CP card.
        expect(declareWar(G, context("2"), {target: "hre"})).toBeUndefined();
        expect(G.powers.england.wars).toEqual(expect.arrayContaining(["ottoman", "hre"]));
    });
});

describe("Ottoman Tribute on Venice brings the intervening power to war (rule 9.4 step 4)", () => {
    it("lets the winner intervene and puts it at war with the Ottoman", () => {
        const G = game();
        setInfluence(G, "venice", "france", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "venice");

        declareOttomanTributeWar(G, context("0", "action"), "venice");
        // Rule 9.4 step 4: the winner must choose Intervention or Isolation;
        // the choice is a pending window, not an automatic war.
        expect(G.pendingMinorIntervention?.minor).toBe("venice");
        expect(G.pendingMinorIntervention?.declarer).toBe("ottoman");
        expect(G.pendingMinorIntervention?.remaining[0]).toBe("france");

        expect(chooseMinorIntervention(G, context("3", "action"), {choice: "intervene"})).toBeUndefined();

        expect(G.powers.france.alliedMinors).toContain("venice");
        expect(G.powers.france.wars).toContain("ottoman");
        expect(G.powers.ottoman.wars).toContain("france");
    });

    it("offers Isolation as the alternative, leaving the minor inactive", () => {
        const G = game();
        setInfluence(G, "venice", "france", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "venice");

        declareOttomanTributeWar(G, context("0", "action"), "venice");
        expect(chooseMinorIntervention(G, context("3", "action"), {choice: "isolate"})).toBeUndefined();

        // The winner forfeits the ally and avoids the war.
        expect(G.powers.france.alliedMinors).not.toContain("venice");
        expect(G.powers.france.wars).not.toContain("ottoman");
        // Spain finished second and now gets the same option.
        expect(G.pendingMinorIntervention?.remaining).toEqual(["spain"]);
    });
});

describe("Ireland activation (rule 24.2)", () => {
    const prepare = (G: VQGame): void => {
        setInfluence(G, "ireland", "spain", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "ireland");
        G.spaces.ulster.land = {england: {regular: 2, merc: 0, cav: 0}};
        G.spaces.ulster.control = "england";
        G.spaces.kinsale.land = {england: {regular: 1, merc: 0, cav: 0}};
        G.spaces.kinsale.control = "france";
    };

    it("keeps Dublin English, clears Ulster, places 3 rebels and displaces foreigners", () => {
        const G = game();
        prepare(G);
        expect(resolveMinorDiplomacy(G, context("1", "action"), "ireland")).toBe("spain");

        // England is not on Ireland's printed Activate line, so its marker stays.
        expect(G.spaces.dublin.control).toBe("england");
        expect(G.spaces.ulster.land.england).toBeUndefined();
        expect(G.spaces.ulster.land.ireland?.regular).toBe(3);
        expect(G.spaces.ulster.fortress).toBe(true);
        // France was an eligible Activate power: its marker is replaced and the
        // English units there are displaced.
        expect(G.spaces.kinsale.control).toBe("spain");
        expect(G.spaces.kinsale.land.england).toBeUndefined();
        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
        // Spain may only declare this free war on England while the cost is 3 or less.
        expect(G.powers.spain.wars).not.toContain("england");
    });

    it("declares the free war on England once the DOW cost has fallen to 3", () => {
        const G = game();
        prepare(G);
        G.espionage!.mary = "captured";
        expect(resolveMinorDiplomacy(G, context("1", "action"), "ireland")).toBe("spain");
        expect(G.powers.spain.wars).toContain("england");
        expect(G.powers.england.wars).toContain("spain");
    });
});

describe("24.2 step 2: powers at war with the activated minor choose (rule 9.4 all-times list)", () => {
    const prepare = (G: VQGame): void => {
        setInfluence(G, "ireland", "spain", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "ireland");
        G.powers.england.warsMinors = ["ireland"];
        G.spaces.dublin.control = "ireland";
        G.spaces.dublin.land = {england: {regular: 1, merc: 0, cav: 0}};
    };

    it("queues every warring power and asks the first in impulse order", () => {
        const G = game();
        prepare(G);
        G.powers.france.warsMinors = ["ireland"];

        resolveMinorDiplomacy(G, context("1", "action"), "ireland");

        expect(G.pendingMinorWarDeclarations?.minor).toBe("ireland");
        expect(G.pendingMinorWarDeclarations?.activator).toBe("spain");
        expect(G.pendingMinorWarDeclarations?.remaining).toEqual(["england", "france"]);
        expect(moveError(G, "buildLand")).toBeDefined();
    });

    it("declares at no cost and runs the Irish special case afterwards", () => {
        const G = game();
        prepare(G);

        resolveMinorDiplomacy(G, context("1", "action"), "ireland");
        expect(respondMinorWarDeclaration(G, context("2", "action"), {declare: true})).toBeUndefined();

        expect(G.pendingMinorWarDeclarations).toBeUndefined();
        expect(G.powers.england.wars).toContain("spain");
        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
    });

    it("declining displaces the power's units from the minor's controlled spaces", () => {
        const G = game();
        prepare(G);

        resolveMinorDiplomacy(G, context("1", "action"), "ireland");
        expect(respondMinorWarDeclaration(G, context("2", "action"), {declare: false})).toBeUndefined();

        expect(G.powers.england.wars).not.toContain("spain");
        expect(G.spaces.dublin.land.england).toBeUndefined();
        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
    });

    it("does not ask a power barred by the all-times restrictions", () => {
        const G = game();
        prepare(G);
        // Rule 9.4: a current ally (or the activator itself) never gets the choice.
        G.powers.england.allies.push("spain");
        G.powers.spain.allies.push("england");

        resolveMinorDiplomacy(G, context("1", "action"), "ireland");

        expect(G.pendingMinorWarDeclarations).toBeUndefined();
        // Dublin is itself the nearest friendly fortified space (England is
        // allied with Spain), so the stack stays there rather than moving.
        expect(G.spaces.dublin.land.england).toEqual({regular: 1, merc: 0, cav: 0});
        expect(G.pendingRebelMove).toEqual({power: "spain", space: "ulster", minor: "ireland"});
    });
});

describe("9.4 step 4: Intervention versus Isolation", () => {
    it("intervention allies the winner and displaces shared-space units (12.5)", () => {
        const G = game();
        setInfluence(G, "venice", "france", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "venice");
        // Both powers share the Adriatic; neither controls it, so both are
        // displaced once the war begins.
        G.seaZones.adriatic.naval.spain = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.seaZones.adriatic.naval.france = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};

        declareOttomanTributeWar(G, context("0", "action"), "venice");
        expect(chooseMinorIntervention(G, context("3", "action"), {choice: "intervene"})).toBeUndefined();

        expect(G.powers.france.alliedMinors).toContain("venice");
        expect(G.powers.france.wars).toContain("ottoman");
        // France declares on the Ottoman; the Ottoman is not asked to answer a
        // second declaration for the same war.
        expect(G.pendingMinorWarDeclarations).toBeUndefined();
    });

    it("passes the option to the runner-up after an isolation", () => {
        const G = game();
        setInfluence(G, "venice", "france", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "venice");

        declareOttomanTributeWar(G, context("0", "action"), "venice");
        expect(chooseMinorIntervention(G, context("3", "action"), {choice: "isolate"})).toBeUndefined();
        expect(G.pendingMinorIntervention?.remaining).toEqual(["spain"]);

        expect(chooseMinorIntervention(G, context("1", "action"), {choice: "intervene"})).toBeUndefined();
        expect(G.pendingMinorIntervention).toBeUndefined();
        expect(G.powers.spain.alliedMinors).toContain("venice");
        expect(G.powers.spain.wars).toContain("ottoman");
    });

    it("intervenes automatically when there is no event API to ask", () => {
        const G = game();
        setInfluence(G, "venice", "france", 9);
        G.minorDiplomacyResolved = G.minorDiplomacyResolved.filter((minor) => minor !== "venice");
        const headless = {currentPlayer: "0", playerID: "0", phase: "action", numPlayers: 6,
            random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards}} as unknown as Ctx;

        declareOttomanTributeWar(G, headless, "venice");

        expect(G.pendingMinorIntervention).toBeUndefined();
        expect(G.powers.france.alliedMinors).toContain("venice");
        expect(G.powers.france.wars).toContain("ottoman");
    });
});
