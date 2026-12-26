import {Ctx} from "boardgame.io";
import {VQGame, navalCount} from "./constant/general";
import {chooseNavalOrder, moveNaval} from "./moves";
import {navalRetreatCandidates, resolveNavalCombatEnemy} from "./navalCombat";
import {SPACES} from "./mapData";
import {setWar, setupGame} from "./util";

const context = (values: number[] = [6]): Ctx => ({
    currentPlayer: "3",
    playerID: "3",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), numPlayers: 6} as Ctx);

const totalFrench = (G: VQGame): number => Object.values(G.seaZones).reduce((total, zone) =>
    total + navalCount(zone.naval.france), 0) + Object.values(G.spaces).reduce((total, space) =>
    total + navalCount(space.naval.france), 0);

const totalEnglish = (G: VQGame): number => Object.values(G.seaZones).reduce((total, zone) =>
    total + navalCount(zone.naval.england), 0) + Object.values(G.spaces).reduce((total, space) =>
    total + navalCount(space.naval.england), 0);

describe("official naval combat (rule 16.2)", () => {
    it("rolls two dice per galleon and removes one ship per two hits", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1, 6, 6, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.lastRolls).toContain("4 hits (4 dice) vs 英格兰 2 hits (2 dice)");
        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(1);
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(0);
    });

    it("applies the odd hit to the losing side only", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 3, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 3, racebuilt: 0, corsair: 0};
        const beforeEnglish = totalEnglish(G);

        expect(moveNaval(G, context([1, 1, 6, 6, 6, 1, 1, 1, 1, 1, 1, 1, 1, 1]), {
            from: "calais", to: "englishChannel",
        })).toBeUndefined();

        expect(G.lastRolls).toContain("3 hits (6 dice) vs 英格兰 0 hits (6 dice)");
        expect(totalEnglish(G)).toBe(beforeEnglish - 2);
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(0);
        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(3);
    });

    it("lets a sea-zone defender avoid battle on a successful roll", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        for (const space of SPACES) delete G.spaces[space.id].naval.england;
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.spaces.portsmouth.control = "england";
        G.spaces.plymouth.control = "england";
        const beforeEnglish = totalEnglish(G);

        expect(moveNaval(G, context([6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("avoids naval battle");
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(0);
        expect(totalEnglish(G)).toBe(beforeEnglish);
        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(1);
    });

    it("adds the defender die in port combat and forces the attacker to sea", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.seaZones.englishChannel.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.spaces.portsmouth.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1, 1, 1, 1]), {from: "englishChannel", to: "portsmouth"})).toBeUndefined();

        expect(G.lastRolls).toContain("(2 dice) vs 英格兰 0 hits (3 dice)");
        expect(navalCount(G.spaces.portsmouth.naval.france)).toBe(0);
    });

    it("lets an adjacent enemy fleet intercept an empty destination", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        // A single eligible stack resolves automatically (the order choice is
        // covered by interceptionOrder.test.ts).
        delete G.spaces.portsmouth.naval.england;
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("intercepts the naval move into englishChannel");
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(1);
        expect(navalCount(G.seaZones.northSea.naval.england)).toBe(0);
    });

    it("continues the move when the naval interception roll fails", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        for (const space of SPACES) delete G.spaces[space.id].naval.england;
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).not.toContain("intercepts the naval move");
        expect(navalCount(G.seaZones.northSea.naval.england)).toBe(1);
        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(1);
    });

    it("does not intercept when the destination already contains enemy naval units", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).not.toContain("intercepts the naval move");
        expect(navalCount(G.seaZones.northSea.naval.england)).toBe(1);
    });

    it("does not let the mover's ally in a source location bar the enemy stack there", () => {
        const G = game();
        // France sails into the Channel.  The North Sea holds an English stack
        // (at war with France) *and* a Protestant fleet, which is France's ally.
        // Rule 16.1 step 4 bars a location only when it contains units of the
        // active power itself, so the English stack must still attempt.
        delete G.spaces.portsmouth.naval.england;
        G.powers.france.allies = [...new Set([...G.powers.france.allies, "protestant"])];
        G.powers.protestant.allies = [...new Set([...G.powers.protestant.allies, "france"])];
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.northSea.naval.protestant = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("naval interception from northSea");
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(1);
    });

    it("lets a third-party fleet unrelated to the interceptor be intercepted past", () => {
        const G = game();
        setWar(G, "france", "spain");
        // A Venetian (neutral) fleet sits in the destination sea zone.  It is
        // not hostile to England, so it must not bar England's interception
        // even though it is hostile to the arriving French fleet.
        for (const space of SPACES) delete G.spaces[space.id].naval.england;
        G.seaZones.englishChannel.naval.venice = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.seaZones.northSea.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([6, 6, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(G.log.join("\n")).toContain("naval interception from northSea");
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(1);
    });

    it("lets the attacker choose a non-impulse enemy first", () => {
        const G = game();
        setWar(G, "france", "spain");
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 4, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1, 1, 1]), {from: "calais", to: "englishChannel"})).toBeUndefined();
        expect(chooseNavalOrder(G, context([...Array(10).fill(6)]), {enemy: "england"})).toBeUndefined();

        expect(G.pendingNavalOrder?.enemies).toEqual(["spain"]);
    });

    it("fights multiple enemy powers one at a time in impulse order", () => {
        const G = game();
        setWar(G, "france", "spain");
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 4, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1, 1, 1]), {from: "calais", to: "englishChannel"})).toBeUndefined();
        expect(G.pendingNavalOrder?.enemies).toEqual(["spain", "england"]);

        expect(chooseNavalOrder(G, context([...Array(10).fill(6)]), {enemy: "spain"})).toBeUndefined();
        expect(G.pendingNavalOrder?.enemies).toEqual(["england"]);
        expect(chooseNavalOrder(G, context([...Array(8).fill(6)]), {enemy: "england"})).toBeUndefined();

        expect(G.log.join("\n").match(/Naval battle at/g)).toHaveLength(2);
        expect(navalCount(G.seaZones.englishChannel.naval.spain)).toBe(0);
        expect(navalCount(G.seaZones.englishChannel.naval.england)).toBe(0);
        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(2);
    });

    it("lets the defender retain one unit when both sides are eliminated", () => {
        const G = game();
        G.powers.france.cp = 1;
        G.spaces.calais.naval.france = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(moveNaval(G, context([1, 1, 6, 6, 6, 6]), {from: "calais", to: "englishChannel"})).toBeUndefined();

        expect(navalCount(G.seaZones.englishChannel.naval.france)).toBe(0);
        // Rule 16.2 step 8: the survivor keeps "1 unit" of a type it actually
        // had, not a galley of a fleet that never fielded one.
        expect(G.seaZones.englishChannel.naval.england).toEqual({galley: 0, galleon: 1, racebuilt: 0, corsair: 0});
        expect(G.log.join("\n")).toContain("retains 1 galleon");
    });

    it("keeps the destroyed fleet's own ship type rather than inventing a galley", () => {
        const G = game();
        // No galleys anywhere: France and England both field galleons in the
        // Channel.  Rule 16.2 step 8 keeps "1 unit", so the survivor must be a
        // galleon, not a galley that neither side possessed.
        G.seaZones.englishChannel.naval.france = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.naval.england = {galley: 0, galleon: 2, racebuilt: 0, corsair: 0};
        setWar(G, "france", "england");

        resolveNavalCombatEnemy(G, context([6, 6, 6, 6, 6, 6, 6, 6]), "englishChannel", "france", "england");

        const survivor = G.seaZones.englishChannel.naval.france ?? G.seaZones.englishChannel.naval.england;
        expect(survivor).toBeDefined();
        expect(navalCount((G.seaZones.englishChannel.naval.france ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0})) +
            navalCount((G.seaZones.englishChannel.naval.england ?? {galley: 0, galleon: 0, racebuilt: 0, corsair: 0}))).toBe(1);
        expect(G.log.join("\n")).toMatch(/retains 1 (galleon|race-built galleon)/);
        expect(G.log.join("\n")).not.toContain("retains 1 galley");
    });
});

describe("naval retreat destinations (rules 16.2 step 9 / 16.7)", () => {
    it("never retreats a defeated fleet into Antwerp or Rotterdam", () => {
        const G = game();
        // Antwerp is a key bordering the North Sea, but rule 16.7 says no
        // naval unit may ever enter the two inland ports.  Make Antwerp the
        // only port Spain controls on the North Sea, so a candidate list that
        // ignored the inland-port ban would pick it.
        for (const id of ["amsterdam", "rotterdam", "dunkirk", "flushing", "brielle", "alkmaar", "haarlem", "utrecht", "ghent", "brussels"]) {
            G.spaces[id].control = "england";
        }
        G.spaces.antwerp.control = "spain";
        G.spaces.antwerp.naval = {};
        setWar(G, "spain", "england");
        G.seaZones.northSea.naval.spain = {galley: 0, galleon: 1, racebuilt: 0, corsair: 0};

        expect(navalRetreatCandidates(G, "northSea", ["spain"])).not.toContain("antwerp");
        expect(navalRetreatCandidates(G, "northSea", ["spain"])).not.toContain("rotterdam");
    });
});
