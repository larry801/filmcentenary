import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {navalCount, Power, VQGame} from "./constant/general";
import {WORLD_SEA_ZONE_BY_ID} from "./data/world";
import {moveLand, worldPiracy} from "./moves";
import {
    assaultSpace, attemptLandInterception, formationCapacity, returnLoanedNaval, returnWorldCaptains, setupGame,
} from "./util";

const context = (values: number[] = [6], player = "3", phase = "action"): Ctx => ({
    currentPlayer: player,
    playerID: player,
    phase,
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), numPlayers: 6} as Ctx);

const atWarBoth = (G: VQGame, a: Power, b: Power): void => {
    G.powers[a].wars = [...new Set([...G.powers[a].wars, b])];
    G.powers[b].wars = [...new Set([...G.powers[b].wars, a])];
};

describe("formation capacity (rule 5.2)", () => {
    it("is 4 with no leader and the leader's command with one", () => {
        expect(formationCapacity([])).toBe(4);
        expect(formationCapacity(["montmorency"])).toBe(6);
        expect(formationCapacity(["leicester"])).toBe(4);
    });

    it("sums the two highest command ratings, ignoring extras", () => {
        expect(formationCapacity(["guise", "montmorency", "joyeuse"])).toBe(11);
    });
});

describe("loaned naval units return home (rules 20.3/20.4)", () => {
    const lend = (G: VQGame): void => {
        G.powers.england.allies = ["spain"];
        G.powers.spain.allies = ["england"];
        G.spaces.london.control = "england";
        G.spaces.corunna.control = "spain";
        G.spaces.corunna.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.loanedNaval = [{lender: "england", borrower: "spain", kind: "galleon", fromPort: "london", toPort: "corunna"}];
    };

    it("sends a ship home to a controlled port when its original port was lost", () => {
        const G = game();
        lend(G);
        G.spaces.london.control = "spain";
        G.navalLost = {};
        const ports = ["norwich", "plymouth", "portsmouth", "dover", "bristol"] as const;
        const before = ports.reduce((sum, port) => sum + navalCount(G.spaces[port]?.naval.england), 0);

        returnLoanedNaval(G);

        expect(navalCount(G.spaces.london.naval.england)).toBe(0);
        const after = ports.reduce((sum, port) => sum + navalCount(G.spaces[port]?.naval.england), 0);
        expect(after).toBe(before + 1);
    });

    it("eliminates the ship when the lender controls no port", () => {
        const G = game();
        lend(G);
        for (const space of Object.values(G.spaces)) {
            if (space.control === "england") space.control = "spain";
        }
        G.navalLost = {};

        returnLoanedNaval(G);

        expect(G.navalLost?.england?.galleon ?? 0).toBe(1);
        expect(G.log.join("\n")).toContain("has no home port");
    });
});

describe("world captains at Winter (rule 20.4)", () => {
    it("keeps a damaged captain at sea when only hazard routes lead home", () => {
        const G = game();
        G.worldCaptains.drake = {power: "england", location: "chileanCoast", damaged: true, colony: false};
        // The reconstructed world graph is coarse; cut the one non-hazard edge
        // out of the Chilean Coast so the only routes home cross a Hazardous
        // Passage, matching the printed map's corner.
        const zone = WORLD_SEA_ZONE_BY_ID.chileanCoast;
        const original = zone.adjacent;
        zone.adjacent = original.filter((id) => id !== "mexicanCoast");
        try {
            // No ctx: the follow-up Navigation roll is skipped, so the captain
            // simply stays put — and he is not healed by winter.
            returnWorldCaptains(G);
        } finally {
            zone.adjacent = original;
        }

        expect(G.worldCaptains.drake).toBeDefined();
        expect(G.worldCaptains.drake.damaged).toBe(true);
    });

    it("takes a captain home when a safe path exists and keeps his loot", () => {
        const G = game();
        G.powers.england.seaCaptains = [];
        G.worldCaptains.drake = {power: "england", location: "spanishMain", damaged: true, colony: false, treasureValues: [4]};

        returnWorldCaptains(G);

        expect(G.worldCaptains.drake).toBeUndefined();
        expect(G.powers.england.seaCaptains).toContain("drake");
        expect(G.powers.england.treasures).toContain(4);
    });
});

describe("interception chain (rule 13.2)", () => {
    it("lets the successful power keep trying from another adjacent space", () => {
        const G = game();
        atWarBoth(G, "france", "england");
        G.spaces.amiens.control = "england";
        G.spaces.amiens.land = {};
        G.spaces.amiens.unrest = false;
        // Two English stacks adjacent to Amiens; every roll is 6+6.
        G.spaces.mons.land.england = {regular: 1, merc: 0, cav: 0};
        G.spaces.reims.land.england = {regular: 1, merc: 0, cav: 0};
        G.interceptedThisImpulse = undefined;

        const hit = attemptLandInterception(G, context([6, 6, 6, 6]), "france", "paris", "amiens");

        expect(hit).toBe(true);
        const logs = G.log.filter((line) => line.includes("intercepts the move into Amiens"));
        expect(logs.length).toBe(2);
    });

    it("refuses interception into an empty enemy fortress by a third power", () => {
        const G = game();
        atWarBoth(G, "france", "england");
        atWarBoth(G, "france", "spain");
        // Rouen is an English fortress with no units inside; Spain is at war
        // with France but neither controls Rouen nor allies England, so 13.2
        // bars it from intercepting into the empty fortification.
        G.spaces.rouen.control = "england";
        G.spaces.rouen.land = {};
        G.spaces.rouen.siege = undefined;
        G.spaces.rouen.unrest = false;
        G.spaces.boulogne.control = "spain";
        G.spaces.boulogne.land = {spain: {regular: 2, merc: 0, cav: 0}};
        G.spaces.paris.land.france = {regular: 2, merc: 0, cav: 0};
        G.powers.france.cp = 2;
        G.interceptedThisImpulse = undefined;

        expect(moveLand(G, context([6, 6]), {
            from: "paris", to: "rouen", units: {regular: 2}, leaders: [],
        })).toBeUndefined();
        expect(G.spaces.rouen.land.spain).toBeUndefined();
    });
});

describe("a lone leader may not enter enemy-controlled ground (rule 13.1)", () => {
    it("refuses an empty but enemy-controlled space", () => {
        const G = game();
        atWarBoth(G, "france", "england");
        G.powers.france.cp = 2;
        G.spaces.paris.land = {};
        G.spaces.paris.control = "france";
        G.spaces.paris.unrest = false;
        G.spaces.paris.leaders = ["guise"];
        G.leaders.guise = {id: "guise", location: "paris"};
        G.spaces.amiens.control = "england";
        G.spaces.amiens.unrest = false;
        G.spaces.amiens.land = {};
        G.spaces.amiens.leaders = [];

        expect(moveLand(G, context([1]), {
            from: "paris", to: "amiens", units: {}, leaders: ["guise"],
        })).toBe(INVALID_MOVE);
        expect(G.spaces.paris.leaders).toContain("guise");
    });
});

describe("piracy budget is shared between Europe and the world (rules 16.4/16.5)", () => {
    it("blocks a world piracy action once three actions were already used", () => {
        const G = game();
        G.powers.england.cp = 10;
        G.worldCaptains.drake = {power: "england", location: "spanishMain", damaged: false, colony: false};
        G.piracyActions = {england: 3};
        G.piracyZones = {northSea: ["england"], englishChannel: ["england"], aegean: ["england"]};

        expect(worldPiracy(G, context([6], "2"), {captain: "drake"})).toBe(INVALID_MOVE);
    });
});

describe("assault keeps a siege held by allied besiegers (rule 15.1 step 10)", () => {
    it("does not lift the siege when the assaulting power alone falls below the garrison", () => {
        const G = game();
        G.impulse = 2;
        G.spaces.ghent.control = "spain";
        G.spaces.ghent.leaders = [];
        // France (2 units) and Protestant (4 units) besiege together; Spain
        // holds 3 units inside.
        G.spaces.ghent.siege = {by: "france", besiegers: ["france", "protestant"], inside: ["spain"], sinceImpulse: 1};
        G.spaces.ghent.land = {
            france: {regular: 2, merc: 0, cav: 0},
            protestant: {regular: 4, merc: 0, cav: 0},
            spain: {regular: 3, merc: 0, cav: 0},
        };
        G.powers.france.cards = [];
        G.powers.spain.cards = [];
        atWarBoth(G, "france", "spain");
        G.powers.protestant.wars = [...new Set([...G.powers.protestant.wars, "spain"])];

        // Low attacker roll, high defenders: France's 2 units are wiped out,
        // but the combined besieging force (4 Protestants) still outnumbers
        // Spain's 3, so the siege stays.
        assaultSpace(G, context([1, 1, 1], "3"), "france", "ghent");

        expect(G.spaces.ghent.siege).toBeDefined();
        expect(G.spaces.ghent.land.protestant?.regular).toBe(4);
    });
});
