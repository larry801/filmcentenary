import {Ctx} from "boardgame.io";
import {navalCount, VQGame} from "./constant/general";
import {battleOptions, chooseBattle, startBattle} from "./combat";
import {SPACES} from "./mapData";
import {moveNaval} from "./moves";
import {navalRetreatCandidates, resolveNavalCombatEnemy} from "./navalCombat";
import {ownerOf} from "./ownership";
import {assaultSpace, friendlyControlled, isFortifiedSpace, setWar, setupGame} from "./util";

/**
 * Rule-audit regressions for the battle engines: the assault result steps
 * (rules 15.1 step 9/10 and 15.3) and a few naval combat details.  The
 * `pendingBattle` engine in combat.ts is the one the tutorial scenario and the
 * #31 Treachery! event resolve through; every normal land battle/assault uses
 * the automatic paths in util.ts.
 */

const context = (values: number[] = [], playerID = "0"): Ctx => ({
    currentPlayer: playerID,
    playerID,
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), phase: "action"} as Ctx);

/** Battle context: only the dice rolled by the battle engine are scripted. */
const battle = (values: number[], playerID = "0"): Ctx => context(values, playerID);

/** Resolve an interactive battle, always taking "done" or the first option. */
const fight = (G: VQGame, ctx: Ctx): void => {
    for (let guard = 0; guard < 50 && G.pendingBattle !== undefined; guard++) {
        const battle = G.pendingBattle;
        const options = battleOptions(G);
        const choice = options.find((option) => option.id === "done") ?? options[0];
        expect(choice).toBeDefined();
        chooseBattle(G, {...ctx, playerID: ownerOf(G, battle.responding)}, {choice: choice.id});
    }
};

const siegeGhent = (G: VQGame, besiegers: ("france" | "protestant")[], land: VQGame["spaces"][string]["land"]): void => {
    G.impulse = 2;
    G.spaces.ghent.control = "spain";
    G.spaces.ghent.leaders = [];
    G.spaces.ghent.land = land;
    G.spaces.ghent.siege = {by: besiegers[0], besiegers, inside: ["spain"], sinceImpulse: 1};
    setWar(G, "france", "spain");
};

describe("assault results in the interactive battle engine (rules 15.1 steps 9-10)", () => {
    it("keeps an allied co-besieger's siege alive when the assailant drops below the garrison", () => {
        // France (5) assaults Ghent with 2 Spanish defenders while the
        // Protestant holds 4 units outside.  France loses 3 units, so its own
        // stack no longer outnumbers Spain - but the besieging stack (6) still
        // does, so the siege must not break (rule 15.1 step 10).
        const values = [1, 1, 6, 6, 6];
        const G = game();
        siegeGhent(G, ["france", "protestant"], {
            france: {regular: 5, merc: 0, cav: 0},
            protestant: {regular: 4, merc: 0, cav: 0},
            spain: {regular: 2, merc: 0, cav: 0},
        });
        setWar(G, "protestant", "spain");
        startBattle(G, battle(values), "assault", "ghent", "france", ["spain"], "ghent");
        fight(G, battle(values));

        expect(G.pendingBattle).toBeUndefined();
        expect(G.spaces.ghent.siege).toBeDefined();
        expect(G.spaces.ghent.land.france).toEqual({regular: 2, merc: 0, cav: 0});
        expect(G.spaces.ghent.land.protestant).toEqual({regular: 4, merc: 0, cav: 0});
        expect(G.spaces.ghent.land.spain).toEqual({regular: 2, merc: 0, cav: 0});
    });

    it("displaces the assaulting army leader when its land units are all eliminated", () => {
        // France (1 regular + Montmorency) assaults Ghent; the Spanish garrison
        // wipes the unit out.  Rule 15.1 step 10 displaces the surviving army
        // leader (12.5) instead of capturing him (rule 14 step 9 is the field
        // battle rule and does not apply to an assault).
        const values = [1, 1, 6, 6];
        const G = game();
        siegeGhent(G, ["france"], {
            france: {regular: 1, merc: 0, cav: 0},
            spain: {regular: 1, merc: 0, cav: 0},
        });
        G.spaces.ghent.leaders = ["montmorency"];
        G.leaders.montmorency = {id: "montmorency", location: "ghent"};
        startBattle(G, battle(values), "assault", "ghent", "france", ["spain"], "ghent");
        fight(G, battle(values));

        expect(G.spaces.ghent.land.france).toBeUndefined();
        expect(G.leaders.montmorency.location).not.toBe("captured");
        expect(G.spaces.ghent.leaders).not.toContain("montmorency");
        const destination = G.leaders.montmorency.location;
        expect(isFortifiedSpace(G, destination)).toBe(true);
        expect(friendlyControlled(G, "france", destination)).toBe(true);
    });

    it("places a defeated port fleet and its naval leader on the Turn Track", () => {
        // Rule 15.1 step 9: taking a fortress captures the besieged army leaders
        // but sends the defender's naval units and naval leaders to the next
        // turn of the Turn Record Track (the units can be rebuilt later).
        const values = [6, 6, 1, 1];
        const G = game();
        G.spaces.london.control = "england";
        G.spaces.london.leaders = ["howard"];
        G.leaders.howard = {id: "howard", location: "london"};
        G.spaces.london.land = {
            england: {regular: 1, merc: 0, cav: 0},
            france: {regular: 4, merc: 0, cav: 0},
        };
        G.spaces.london.naval = {england: {galley: 2, galleon: 0, racebuilt: 0, corsair: 0}};
        G.spaces.london.siege = {by: "france", sinceImpulse: 1};
        setWar(G, "france", "england");
        startBattle(G, battle(values), "assault", "london", "france", ["england"], "london");
        fight(G, battle(values));

        expect(G.spaces.london.control).toBe("france");
        expect(G.spaces.london.siege).toBeUndefined();
        expect(G.spaces.london.naval.england).toBeUndefined();
        expect(G.spaces.london.leaders).not.toContain("howard");
        expect(G.leaders.howard.location).toBe("pool");
        expect(G.leaders.howard.returnTurn).toBe(G.year + 1);
    });

    it("does not offer Reiters in an assault (errata p. 20)", () => {
        const assault = game();
        assault.spaces.ghent.control = "spain";
        assault.spaces.ghent.land = {
            france: {regular: 4, merc: 0, cav: 0},
            spain: {regular: 1, merc: 0, cav: 0},
        };
        assault.spaces.ghent.siege = {by: "france", sinceImpulse: 1};
        assault.powers.france.cards = ["vq-013"];
        setWar(assault, "france", "spain");
        startBattle(assault, context(), "assault", "ghent", "france", ["spain"], "ghent");
        expect(battleOptions(assault).some((option) => option.id === "card:vq-013")).toBe(false);

        const field = game();
        field.spaces.norwich.control = "england";
        field.spaces.norwich.land = {
            france: {regular: 2, merc: 0, cav: 0},
            england: {regular: 2, merc: 0, cav: 0},
        };
        field.powers.france.cards = ["vq-013"];
        setWar(field, "france", "england");
        startBattle(field, context(), "field", "norwich", "france", ["england"], "calais");
        const defender = field.pendingBattle!.responding;
        chooseBattle(field, {...context(), playerID: ownerOf(field, defender)}, {choice: "fight"});
        expect(battleOptions(field).some((option) => option.id === "card:vq-013")).toBe(true);
    });
});

describe("assault results in the automatic engine (rules 15.1 step 10 / 15.3)", () => {
    it("displaces the assaulting army leader when the assault loses every land unit", () => {
        const values = [1, 1, 6, 6];
        const G = game();
        G.impulse = 2;
        G.spaces.ghent.control = "spain";
        G.spaces.ghent.leaders = ["montmorency"];
        G.leaders.montmorency = {id: "montmorency", location: "ghent"};
        G.spaces.ghent.land = {
            france: {regular: 1, merc: 0, cav: 0},
            protestant: {regular: 4, merc: 0, cav: 0},
            spain: {regular: 1, merc: 0, cav: 0},
        };
        G.spaces.ghent.siege = {by: "france", besiegers: ["france", "protestant"], inside: ["spain"], sinceImpulse: 1};
        G.powers.france.cards = [];
        G.powers.spain.cards = [];
        setWar(G, "france", "spain");
        setWar(G, "protestant", "spain");

        expect(assaultSpace(G, battle(values), "france", "ghent")).toBe(false);
        expect(G.spaces.ghent.siege).toBeDefined();
        expect(G.spaces.ghent.land.france).toBeUndefined();
        expect(G.spaces.ghent.leaders).not.toContain("montmorency");
        expect(G.leaders.montmorency.location).not.toBe("captured");
    });

    it("retreats every besieging stack when an assault breaks the siege", () => {
        // France (2) and the Protestant (1) besiege Ghent with 4 defenders
        // inside: a fruitless assault leaves 3 besiegers, so rule 15.3 breaks
        // the siege and *both* stacks retreat, not just the assailant.
        const values = [1, 1, 1, 1, 1, 1];
        const G = game();
        G.impulse = 2;
        G.spaces.ghent.control = "spain";
        G.spaces.ghent.leaders = [];
        G.spaces.ghent.land = {
            france: {regular: 2, merc: 0, cav: 0},
            protestant: {regular: 1, merc: 0, cav: 0},
            spain: {regular: 4, merc: 0, cav: 0},
        };
        G.spaces.ghent.siege = {by: "france", besiegers: ["france", "protestant"], inside: ["spain"], sinceImpulse: 1};
        G.spaces.brussels.control = "france";
        G.spaces.mons.control = "france";
        G.powers.france.cards = [];
        G.powers.spain.cards = [];
        setWar(G, "france", "spain");
        setWar(G, "protestant", "spain");

        expect(assaultSpace(G, battle(values), "france", "ghent")).toBe(false);
        expect(G.spaces.ghent.siege).toBeUndefined();
        expect(G.spaces.ghent.land.france).toBeUndefined();
        expect(G.spaces.ghent.land.protestant).toBeUndefined();
    });
});

describe("naval retreat and avoid-battle details (rules 12.4 / 16.1 step 5 / 16.2 step 9 / 23.2)", () => {
    it("never offers a port in unrest as a retreat or avoid-battle destination", () => {
        const G = game();
        G.spaces.plymouth.control = "england";
        G.spaces.plymouth.unrest = true;
        expect(navalRetreatCandidates(G, "englishChannel", ["england"])).not.toContain("plymouth");
    });

    it("does not treat a sea zone that only holds a hostile Armada as free of enemy ships", () => {
        const G = game();
        for (const zone of Object.keys(G.seaZones) as (keyof VQGame["seaZones"])[]) G.seaZones[zone].naval = {};
        G.armada = {strength: 4, location: "northSea"};
        setWar(G, "france", "spain");
        expect(navalRetreatCandidates(G, "englishChannel", ["france"])).not.toContain("northSea");
    });

    it("does not let an enemy fleet avoid battle when the arriving stack joins friendly ships", () => {
        // Rule 16.1 step 2: a fleet arriving in a sea zone with friendly units is
        // placed normally, so step 5's vertical-orientation condition fails and
        // the enemy may not avoid battle.
        const values = [6, 6, 1, 1, 1, 1];
        const G = game(); // England is the active power.
        G.powers.england.cp = 1;
        for (const zone of Object.keys(G.seaZones) as (keyof VQGame["seaZones"])[]) G.seaZones[zone].naval = {};
        for (const space of SPACES) delete G.spaces[space.id].naval.england;
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval = {
            england: {galley: 0, galleon: 1, racebuilt: 0, corsair: 0},
            spain: {galley: 0, galleon: 1, racebuilt: 0, corsair: 0},
        };
        setWar(G, "england", "spain");

        expect(moveNaval(G, battle(values, "2"), {from: "northSea", to: "englishChannel"})).toBeUndefined();
        expect(G.log.join("\n")).not.toContain("avoids naval battle");
        expect(navalCount(G.seaZones.englishChannel.naval.spain)).toBe(0);
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(2);
    });

    it("consumes #14 Beacon Fires' extra dice in the battle that used them", () => {
        const values = [1, 1, 1, 1, 6, 6, 1, 1, 1, 1];
        const G = game();
        for (const zone of Object.keys(G.seaZones) as (keyof VQGame["seaZones"])[]) G.seaZones[zone].naval = {};
        G.seaZones.englishChannel.naval = {
            france: {galley: 0, galleon: 2, racebuilt: 0, corsair: 0},
            england: {galley: 0, galleon: 2, racebuilt: 0, corsair: 0},
        };
        setWar(G, "france", "england");
        G.navalDiceBonus = {power: "england", amount: 2};

        resolveNavalCombatEnemy(G, battle(values, "3"), "englishChannel", "france", "england",
            {kind: "combat", attacker: "france", intercepted: false});

        expect(G.navalDiceBonus).toBeUndefined();
    });
});
