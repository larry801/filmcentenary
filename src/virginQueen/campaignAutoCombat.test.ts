import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {chooseWithdraw, moveLand, navalTransport} from "./moves";
import {assaultSpace, fieldBattle, setupGame} from "./util";

const context = (values: number[] = [], playerID = "3"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

const clearSpace = (G: VQGame, space: string): void => {
    G.spaces[space].land = {};
    G.spaces[space].leaders = [];
    G.spaces[space].siege = undefined;
    G.spaces[space].unrest = false;
};

/**
 * Rule 14 step 2: "If the attacker has more units in the space than allowed in
 * the moving formation, excess units do not contribute dice."  A defender who
 * declines to withdraw into fortifications (13.4) forces that field battle, and
 * the campaign path must apply the same formation cap as every other battle.
 */
describe("a defender who declines to withdraw (rules 13.4 / 14 step 2)", () => {
    const prepare = (G: VQGame): void => {
        G.powers.france.allies = [...new Set([...G.powers.france.allies, "spain"])];
        G.powers.spain.allies = [...new Set([...G.powers.spain.allies, "france"])];
        G.powers.france.cp = 2;
        G.spaces.orleans.control = "england";
        G.spaces.orleans.unrest = false;
        G.spaces.orleans.leaders = [];
        G.spaces.orleans.land = {
            england: {regular: 3, merc: 0, cav: 0},
            spain: {regular: 5, merc: 0, cav: 0},
        };
        // Orleans' neighbours are French, so the English garrison has nowhere
        // to avoid battle to and actually faces the withdraw choice.  Bourges
        // holds the two Spanish regulars that will march in.
        for (const neighbor of ["bourges", "nantes", "laRochelle", "clermont"]) {
            clearSpace(G, neighbor);
            G.spaces[neighbor].control = "france";
        }
        G.spaces.bourges.land = {spain: {regular: 2, merc: 0, cav: 0}};
        G.spaces.bourges.control = "france";
    };

    it("caps the attacker's dice at the moving formation's command capacity", () => {
        const G = game();
        prepare(G);
        // France marches Spain's 2 units from Bourges into Orleans.  Seven
        // Spanish units then stand in the space, but the moving formation has no
        // leader, so only 4 may contribute dice.
        expect(moveLand(G, context(), {
            from: "bourges", to: "orleans", units: {regular: 2}, leaders: [], unitPower: "spain",
        })).toBeUndefined();
        expect(G.pendingWithdraw).toMatchObject({
            active: "france", unitPower: "spain", defender: "england", space: "orleans", formationCap: 4,
        });

        // Eight dice fall first (attacker 4 capped + defender 3 + 1), all 1s:
        // no hits on either side, so the defender wins the tie and the whole
        // attacking stack falls back to Bourges.
        const ones = new Array(8).fill(1);
        expect(chooseWithdraw(G, context(ones, "2"), {withdraw: false})).toBeUndefined();

        expect(G.lastRolls).toContain("(4 dice)");
        expect(G.spaces.orleans.land.england).toEqual({regular: 3, merc: 0, cav: 0});
        expect(G.spaces.orleans.land.spain).toBeUndefined();
        expect(G.spaces.bourges.land.spain).toEqual({regular: 7, merc: 0, cav: 0});
    });
});

/** Card #6 Selim II: "if the Ottoman successfully seizes control of that space, it gains that VP." */
describe("the Cyprus VP target is awarded on a campaign assault capture (#6)", () => {
    it("awards the VP when the Ottoman captures the marked fortress", () => {
        const G = game();
        G.impulse = 2;
        G.cyprusTarget = "candia";
        G.cyprusAwarded = false;
        const vp = G.powers.ottoman.bonusVp;
        G.spaces.candia.control = "venice";
        G.spaces.candia.leaders = [];
        G.spaces.candia.naval = {};
        G.spaces.candia.siege = {by: "ottoman", besiegers: ["ottoman"], sinceImpulse: 1, inside: ["venice"]};
        G.spaces.candia.land = {
            ottoman: {regular: 6, merc: 0, cav: 0},
            venice: {regular: 1, merc: 0, cav: 0},
        };

        expect(assaultSpace(G, context(), "ottoman", "candia")).toBe(true);

        expect(G.spaces.candia.control).toBe("ottoman");
        expect(G.cyprusAwarded).toBe(true);
        expect(G.powers.ottoman.bonusVp).toBe(vp + 1);
    });
});

/**
 * Rules 24.1 / 24.7: an inactive minor or independent garrison of 5+ units
 * fights a field battle; if it loses, "they retain up to 4 units which withdraw
 * into the fortifications; all other land units in excess of 4 are eliminated."
 */
describe("a 5+ unit minor or independent garrison that loses a field battle (rules 24.1 / 24.7)", () => {
    // Attacker hits once (the first die), the defender not at all: the attacker
    // wins without wiping out the garrison, so the surviving excess must be
    // handled by the cap.  A factory because the dice stream is consumed.
    const values = (): number[] => [6, ...new Array(15).fill(1)];

    it("keeps four independent regulars inside Florence and eliminates the excess", () => {
        const G = game();
        G.spaces.florence.control = "independent";
        G.spaces.florence.leaders = [];
        G.spaces.florence.land = {
            france: {regular: 8, merc: 0, cav: 0},
            independent: {regular: 7, merc: 0, cav: 0},
        };

        fieldBattle(G, context(values()), "florence", "france", ["independent"], "rome");

        // Seven regulars take one casualty, leaving six; four withdraw inside
        // and the two in excess are eliminated (independent units do not retreat).
        expect(G.spaces.florence.land.independent).toEqual({regular: 4, merc: 0, cav: 0});
        expect(G.log.join("\n")).toContain("4 defender(s) withdraw into the fortifications");
        expect(G.log.join("\n")).toContain("2 surplus defender(s) are eliminated for want of a retreat");
    });

    it("keeps four inactive-minor regulars inside Venice and eliminates the excess", () => {
        const G = game();
        // Venice is not allied to a major power in the Campaign scenario, so it
        // is an inactive minor (24.1) with no major to retreat with.
        expect(G.powers.spain.alliedMinors).not.toContain("venice");
        expect(G.powers.france.alliedMinors).not.toContain("venice");
        G.spaces.venice.control = "venice";
        G.spaces.venice.leaders = [];
        G.spaces.venice.land = {
            france: {regular: 8, merc: 0, cav: 0},
            venice: {regular: 7, merc: 0, cav: 0},
        };

        fieldBattle(G, context(values()), "venice", "france", ["venice"], "padua");

        expect(G.spaces.venice.land.venice).toEqual({regular: 4, merc: 0, cav: 0});
        expect(G.log.join("\n")).toContain("2 surplus defender(s) are eliminated for want of a retreat");
    });

    it("lets an activated minor's surplus retreat with its allied major (rule 24.3)", () => {
        const G = game();
        G.powers.france.alliedMinors = [...new Set([...G.powers.france.alliedMinors, "scotland"])];
        G.spaces.edinburgh.control = "scotland";
        G.spaces.edinburgh.leaders = [];
        G.spaces.edinburgh.land = {
            france: {regular: 8, merc: 0, cav: 0},
            scotland: {regular: 7, merc: 0, cav: 0},
        };
        for (const neighbor of ["york", "glasgow", "aberdeen", "berwick", "perth"]) {
            clearSpace(G, neighbor);
            G.spaces[neighbor].control = "england";
        }
        clearSpace(G, "stirling");
        G.spaces.stirling.control = "scotland";

        fieldBattle(G, context(values()), "edinburgh", "france", ["scotland"], "berwick");

        // Four stay inside; the two surplus regulars retreat with France (the
        // activated minor's allied major) to Stirling.
        expect(G.spaces.edinburgh.land.scotland).toEqual({regular: 4, merc: 0, cav: 0});
        expect(G.spaces.stirling.land.scotland?.regular).toBe(2);
    });
});

/**
 * Rule 16.3 step 3: "Treat this movement into the final space as if it were a
 * Move action.  Enemy units may intercept, avoid battle, withdraw into
 * fortifications or stay and force a field battle."
 */
describe("the final leg of a naval transport is treated as a Move action (rule 16.3)", () => {
    const prepare = (G: VQGame): void => {
        G.powers.england.cp = 2;
        G.spaces.dover.land.england = {regular: 2, merc: 0, cav: 0};
        G.spaces.rouen.land = {france: {regular: 2, merc: 0, cav: 0}};
        G.spaces.rouen.control = "france";
        G.spaces.rouen.leaders = [];
        G.spaces.rouen.unrest = false;
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
    };

    it("offers withdrawal into the port's fortifications before any battle", () => {
        const G = game();
        prepare(G);
        // Every neighbour is English, so the French garrison cannot avoid
        // battle and the withdraw choice is forced.
        for (const neighbor of ["paris", "amiens", "nantes", "brest"]) {
            G.spaces[neighbor].control = "england";
        }

        expect(navalTransport(G, context([1, 1, 6, 6, 1, 1, 1, 1], "2"), {
            from: "dover", to: "rouen", zones: ["englishChannel"], units: {regular: 2},
        })).toBeUndefined();

        expect(G.pendingWithdraw).toMatchObject({
            active: "england", unitPower: "england", space: "rouen", origin: "dover",
            defender: "france", transported: true, formationCap: 4,
        });
    });

    it("lets the garrison avoid battle, leaving the port unopposed", () => {
        const G = game();
        prepare(G);

        expect(navalTransport(G, context([6, 6, 1, 1, 1, 1], "2"), {
            from: "dover", to: "rouen", zones: ["englishChannel"], units: {regular: 2},
        })).toBeUndefined();

        expect(G.spaces.rouen.land.france).toBeUndefined();
        expect(G.spaces.rouen.land.england).toEqual({regular: 2, merc: 0, cav: 0});
        expect(G.log.join("\n")).toContain("avoids battle");
        expect(G.spaces.rouen.siege?.by).toBe("england");
    });
});
