import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {VQGame} from "./constant/general";
import {playCard, canPlayDayOfBarricades, canPlayDrakeHawkins, canPlayGouvernanteDeFrance, canPlayParisMass, councilOfTroublesSpanishUnits} from "./moves";
import {branchParamValues, eventBranchChoice, eventBranchTarget, effectiveBranchIds} from "./eventBranches";
import {eventTargetOptions} from "./eventTargets";
import {setWar, setupGame} from "./util";
import {SPACE_BY_ID} from "./mapData";

const OBJECT_SPACES = (G: VQGame): string[] => Object.keys(G.spaces);

const ctx = (seat = "3"): Ctx => ({
    currentPlayer: seat, playerID: seat, phase: "action", numPlayers: 6,
    random: {Die: () => 3, Shuffle: (cards: unknown[]) => cards},
} as unknown as Ctx);

const game = (): VQGame => setupGame({...ctx(), phase: "action"} as Ctx);

/** What the card drawer would submit: its default branch selection. */
const drawerTarget = (G: VQGame, cardId: string, power: "france" | "protestant" | "spain" | "england"): string | undefined => {
    const choice = eventBranchChoice(G, cardId, power, 6);
    if (choice !== undefined) {
        const ids = effectiveBranchIds(choice, []);
        const defs = choice.branches.filter((branch) => ids.includes(branch.id));
        const values: Record<string, Record<string, string>> = {};
        for (const entry of defs) values[entry.id] = branchParamValues(entry, {});
        return eventBranchTarget(defs, values);
    }
    const options = eventTargetOptions(G, cardId, power).filter((option) => !option.disabled && option.value);
    return options[0]?.value || undefined;
};

describe("card drawer mirrors the engine's event checks", () => {
    it("#33 both uses unavailable: the button is disabled and the play is rejected", () => {
        const G = game();
        G.powers.france.cards = ["vq-033"];
        G.betrothals = [];
        G.powers.france.wars = [];
        G.powers.protestant.wars = [];
        expect(canPlayGouvernanteDeFrance(G)).toBe(false);
        expect(eventBranchChoice(G, "vq-033", "france", 6)).toBeUndefined();
        expect(playCard(G, ctx("3"), {cardId: "vq-033", asEvent: true})).toBe(INVALID_MOVE);
        expect(G.powers.france.cards).toContain("vq-033");
    });

    it("#33 conversion use: the button enables and the play resolves", () => {
        const G = game();
        G.powers.france.cards = ["vq-033"];
        G.betrothals = [];
        setWar(G, "france", "protestant");
        expect(canPlayGouvernanteDeFrance(G, "convert")).toBe(true);
        expect(playCard(G, ctx("3"), {cardId: "vq-033", asEvent: true, target: "convert"})).toBeUndefined();
    });

    it("#50 Council of Troubles needs five Spanish units in the Netherlands", () => {
        const G = game();
        for (const space of OBJECT_SPACES(G)) {
            if (SPACE_BY_ID[space]?.area === "netherlands") delete G.spaces[space].land.spain;
        }
        G.powers.spain.cards = ["vq-050"];
        expect(councilOfTroublesSpanishUnits(G)).toBeLessThan(5);
        // The drawer would submit its default branch ("take" with no spaces).
        expect(playCard(G, ctx("1"), {cardId: "vq-050", asEvent: true, target: "none"})).toBe(INVALID_MOVE);
        expect(G.powers.spain.cards).toContain("vq-050");
    });

    it("#112 Day of the Barricades requires the printed setup", () => {
        const G = game();
        G.powers.spain.cards = ["vq-112"];
        expect(canPlayDayOfBarricades(G)).toBe(false);
        expect(playCard(G, ctx("1"), {cardId: "vq-112", asEvent: true, target: "take"})).toBe(INVALID_MOVE);
        expect(G.powers.spain.cards).toContain("vq-112");
    });

    it("#111 Paris is Worth a Mass requires the Huguenot conditions", () => {
        const G = game();
        G.powers.protestant.cards = ["vq-111"];
        expect(canPlayParisMass(G)).toBe(false);
        expect(playCard(G, ctx("5"), {cardId: "vq-111", asEvent: true, target: "paris"})).toBe(INVALID_MOVE);
        expect(G.powers.protestant.cards).toContain("vq-111");
    });

    it("#106 Drake/Hawkins needs both captains off the map", () => {
        const G = game();
        G.powers.england.cards = ["vq-106"];
        G.worldCaptains.drake = {power: "england", location: "northAtlantic", damaged: false, companionDamaged: false, colony: false, route: ["northAtlantic"], treasureValues: []};
        expect(canPlayDrakeHawkins(G)).toBe(false);
        expect(playCard(G, ctx("2"), {cardId: "vq-106", asEvent: true})).toBe(INVALID_MOVE);
        expect(G.powers.england.cards).toContain("vq-106");
    });

    it("#104 Armada Pardon needs the Armada on the map", () => {
        const G = game();
        G.powers.spain.cards = ["vq-104"];
        G.armada = undefined;
        expect(playCard(G, ctx("1"), {cardId: "vq-104", asEvent: true})).toBe(INVALID_MOVE);
        expect(G.powers.spain.cards).toContain("vq-104");
    });
});
