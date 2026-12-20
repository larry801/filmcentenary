import {Ctx} from "boardgame.io";
import {POWERS, Power, VQGame} from "./constant/general";
import {chooseEspionage, espionageOptions, refreshJesuits} from "./espionage";
import {playCard} from "./moves";
import {ownerOf} from "./ownership";
import {setupGame} from "./util";
import {SPACES} from "./mapData";

const context = (p: Power = "spain", values: number[] = [], fallback = 1): Ctx => ({
    currentPlayer: String(POWERS.indexOf(p)),
    playerID: String(POWERS.indexOf(p)),
    phase: "action",
    numPlayers: 6,
    random: {Die: () => values.shift() ?? fallback, Shuffle: (cards: unknown[]) => cards},
    events: {setActivePlayers: jest.fn(), endStage: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const game = (): VQGame => {
    const G = setupGame(context());
    G.year = 3;
    G.impulse = 10;
    for (const p of POWERS) {
        G.powers[p].cards = [];
        G.powers[p].treasures = [];
        G.powers[p].cp = 20;
    }
    return G;
};

const choose = (G: VQGame, choice: string): void => {
    const responding = G.pendingEspionage?.responding ?? "spain";
    chooseEspionage(G, {...context("spain"), playerID: ownerOf(G, responding)}, {choice});
};

describe("#94 God's Secret Agents as an event", () => {
    it("places the power-board Jesuits and then moves one already in England", () => {
        const G = game();
        for (const space of SPACES.filter((s) => s.area === "england")) {
            G.spaces[space.id].land = {};
            G.spaces[space.id].naval = {};
            G.spaces[space.id].leaders = [];
            G.spaces[space.id].religion = "protestant";
        }
        // One Jesuit was already in England before the event; the power board
        // holds one more.
        G.espionage!.jesuits = ["york"];
        refreshJesuits(G);
        G.espionage!.jesuitsOnCard = 1;
        G.powers.spain.cards = ["vq-094"];
        G.activePower = "spain";

        expect(playCard(G, context("spain"), {cardId: "vq-094", asEvent: true})).toBeUndefined();
        expect(G.pendingEspionage?.event).toBe("godsSecretAgents");
        expect(espionageOptions(G).some((option) => option.id.startsWith("place:"))).toBe(true);

        choose(G, "place:london");

        // Only the Jesuit that was already in England may move; the marker
        // just placed from the power board is not offered.
        const moveOptions = espionageOptions(G).map((option) => option.id);
        expect(moveOptions).toContain("move:york");
        expect(moveOptions).not.toContain("move:london");
        choose(G, "move:york");
        choose(G, "place:norwich");

        expect(G.espionage!.jesuits).toEqual(["london", "norwich"]);
        expect(G.spaces.london.religion).toBe("catholic");
        expect(G.spaces.norwich.religion).toBe("catholic");
        expect(G.pendingEspionage).toBeUndefined();
    });
});

describe("#94 requires the Espionage Phase", () => {
    it("is rejected before turn 3", () => {
        const G = game();
        G.year = 2;
        G.powers.spain.cards = ["vq-094"];
        G.activePower = "spain";

        expect(playCard(G, context("spain"), {cardId: "vq-094", asEvent: true})).toBe("INVALID_MOVE");
        expect(G.powers.spain.cards).toContain("vq-094");
    });
});

describe("#47 Belgic Confession conversion dice", () => {
    it("opens the Step 4 window with a first 6 and 3s raised to 4", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-047"];
        G.activePower = "protestant";

        // First die counts as a 6; the seven rolled dice include a 3.
        expect(playCard(G, context("protestant", [1, 3, 1, 1, 1, 1, 1]), {
            cardId: "vq-047", asEvent: true, target: "netherlands",
        })).toBeUndefined();

        expect(G.pendingConversion).toBeDefined();
        const dice = G.pendingConversion!.dice;
        expect(dice).toHaveLength(8);
        expect(dice[0]).toBe(6);
        expect(dice).toContain(4);
        expect(dice).not.toContain(3);
    });
});
