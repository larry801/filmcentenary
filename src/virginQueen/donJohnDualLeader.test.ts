import {Ctx} from "boardgame.io";
import {VQGame} from "./constant/general";
import {LEADER_BY_ID, leaderIsArmy, leaderIsNaval} from "./constant/leaders";
import {SPACES} from "./mapData";
import {chooseDonJohnReturn} from "./moves";
import {bestBattle, setupGame, winter} from "./util";

/**
 * Rule 10 step 4: "Don John is placed as either an army leader or a naval
 * leader.  He may switch leader type at any time during a Spanish impulse if he
 * occupies a port space under friendly control."  Rule 20.4 adds that in the
 * Winter Phase he "also has the option to switch into an Army Leader", and
 * 19.3 exempts him from assassination "while serving as a naval leader".
 */
const context = (): Ctx => ({
    currentPlayer: "1",
    playerID: "1",
    phase: "action",
    numPlayers: 6,
    random: {Die: () => 6, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...context(), numPlayers: 6} as Ctx);

describe("Don John as a dual leader (rules 10.4/20.4)", () => {
    it("is classified as both an army and a naval leader", () => {
        expect(LEADER_BY_ID.donJohn.kind).toBe("both");
        expect(leaderIsArmy("donJohn")).toBe(true);
        expect(leaderIsNaval("donJohn")).toBe(true);
        // A plain army or naval leader is not both.
        expect(leaderIsNaval("alba")).toBe(false);
        expect(leaderIsArmy("santaCruz")).toBe(false);
    });

    it("lends his Battle Rating to a naval battle", () => {
        const G = game();
        G.year = 2;
        G.seaZones.englishChannel.naval.spain = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.seaZones.englishChannel.leaders = ["donJohn"];
        G.leaders.donJohn = {id: "donJohn", location: "englishChannel"};

        expect(bestBattle(G, "englishChannel", ["spain"], "naval")).toBe(1);
    });

    it("still leads an army", () => {
        const G = game();
        G.spaces.madrid.leaders = ["donJohn"];
        G.leaders.donJohn = {id: "donJohn", location: "madrid"};

        expect(bestBattle(G, "madrid", ["spain"], "army")).toBe(1);
    });

    it("may switch to an army leader in a Spanish capital at Winter (20.4)", () => {
        const G = game();
        G.spaces.corunna.leaders = ["donJohn"];
        G.leaders.donJohn = {id: "donJohn", location: "corunna"};
        G.pendingDonJohnReturn = {zone: "atlanticOcean", port: "corunna", capitals: ["madrid", "milan"]};

        expect(chooseDonJohnReturn(G, {...context(), phase: "cardDraw"} as Ctx, {capital: "madrid"})).toBeUndefined();

        expect(G.leaders.donJohn.location).toBe("madrid");
        expect(G.spaces.madrid.leaders).toContain("donJohn");
        expect(G.pendingDonJohnReturn).toBeUndefined();
        expect(leaderIsArmy("donJohn")).toBe(true);
    });

    it("offers either capital when his fleet has no winter port and defaults to the Turn Track", () => {
        const G = game();
        const yearBefore = G.year;
        for (const space of SPACES) {
            if (space.ports !== undefined && G.spaces[space.id].control === "spain") {
                G.spaces[space.id].control = "independent";
            }
            G.spaces[space.id].leaders = G.spaces[space.id].leaders.filter((id) => id !== "donJohn");
        }
        G.seaZones.tyrrhenian.naval.spain = {galley: 1, galleon: 0, racebuilt: 0, corsair: 0};
        G.seaZones.tyrrhenian.leaders.push("donJohn");
        G.leaders.donJohn = {id: "donJohn", location: "tyrrhenian"};

        winter(G, {...context(), phase: "action"} as Ctx);

        expect(G.pendingDonJohnReturn).toBeDefined();
        expect(G.pendingDonJohnReturn?.port).toBeUndefined();
        expect(G.pendingDonJohnReturn?.capitals).toEqual(["madrid", "milan"]);
        expect(G.leaders.donJohn.location).toBe("pool");
        expect(G.leaders.donJohn.returnTurn).toBe(yearBefore + 1);

        expect(chooseDonJohnReturn(G, {...context(), phase: "cardDraw"} as Ctx, {capital: "madrid"})).toBeUndefined();
        expect(G.leaders.donJohn.location).toBe("madrid");
        expect(G.leaders.donJohn.returnTurn).toBeUndefined();
        expect(G.spaces.madrid.leaders).toContain("donJohn");
        expect(G.pendingDonJohnReturn).toBeUndefined();
    });
});
