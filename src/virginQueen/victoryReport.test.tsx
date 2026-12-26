import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";
import {KEY_SPACES} from "./constant/spaces";
import {POWER_INFO, VQGame} from "./constant/general";
import {setupGame, protestantOffMapInArea, protestantSpaceCount, protestantSpacesInArea} from "./util";
import {VictoryReport, victoryFinalRows, victoryNotes} from "./components/board/VictoryReport";
import i18n from "../constant/i18n";

const fakeCtx = (): Ctx => ({
    random: {Die: () => 3, Shuffle: (a: any[]) => a},
} as unknown as Ctx);

const game = (numPlayers = 6): VQGame => {
    const G = setupGame({...fakeCtx(), numPlayers}, {scenario: "campaign"});
    G.log = [];
    return G;
};

/** Gives a power `count` key cities and clears the rest for everyone else. */
const handKeysTo = (G: VQGame, assignments: Array<[string, number]>): void => {
    let next = 0;
    for (const id of KEY_SPACES) {
        const state = G.spaces[id];
        if (state === undefined) continue;
        state.unrest = false;
        state.control = "independent";
    }
    for (const [power, count] of assignments) {
        for (let i = 0; i < count && next < KEY_SPACES.length; i++) {
            const state = G.spaces[KEY_SPACES[next]];
            if (state !== undefined) state.control = power as VQGame["spaces"][string]["control"];
            next++;
        }
    }
};

describe("VictoryReport", () => {
    it("orders the final standings by VP and marks the winner", () => {
        const G = game();
        const rows = victoryFinalRows(G, "france");
        expect(rows.map((row) => row.power)).toEqual(["spain", "ottoman", "france", "hre", "england", "protestant"]);
        expect(rows[0]).toMatchObject({power: "spain", winner: false});
        expect(rows.find((row) => row.power === "france")?.winner).toBe(true);
    });

    it("states the standard threshold and the domination margin actually met", () => {
        const G = game();
        G.powers.spain.bonusVp += 10;
        expect(victoryNotes(G, "spain", "standard", "zh_CN").join(" "))
            .toContain("胜者 27 VP（标准门槛 25）");
        expect(victoryNotes(G, "spain", "domination", "zh_CN").join(" "))
            .toContain("领先第二名 16 分（支配门槛 5）");
    });

    it("lists the current religious tallies for a Catholic victory", () => {
        const G = game();
        const count = protestantSpaceCount(G);
        const areas = protestantSpacesInArea(G, "france") + protestantSpacesInArea(G, "scotland") +
            protestantOffMapInArea(G, "france") + protestantOffMapInArea(G, "scotland");
        const notes = victoryNotes(G, "france", "catholicReligious", "zh_CN").join(" ");
        expect(notes).toContain(`新教地区 ${count}`);
        expect(notes).toContain(`法国与苏格兰合计 ${areas}`);
    });

    it("names activated major powers that cannot win a military victory", () => {
        const G = game(5);
        G.activatedMajors = {hre: {ally: "spain", baseline: 0}};
        expect(victoryNotes(G, "spain", "military", "zh_CN").join(" "))
            .toContain("已激活强国不参与军事胜利：神圣罗马帝国");
    });

    it("lists every automatic victory met in the same action", () => {
        const G = game();
        handKeysTo(G, [["spain", POWER_INFO.spain.autoWinKeys], ["france", POWER_INFO.france.autoWinKeys]]);
        const notes = victoryNotes(G, "spain", "military", "zh_CN").join(" ");
        expect(notes).toContain("同一行动同时达成");
        expect(notes).toContain("西班牙 · 军事胜利");
        expect(notes).toContain("法国 · 军事胜利");
        expect(notes).toContain("由 VP 最高的 西班牙 获胜");
    });

    it("renders the standings table without leaking CJK into the English UI", async () => {
        const G = game();
        const zh = renderToStaticMarkup(<VictoryReport G={G} winner="france" reason="catholicReligious" locale="zh_CN"/>);
        expect(zh).toContain('data-testid="vq-victory"');
        expect(zh).toContain("最终积分");
        expect(zh).toContain("vq-victory-row--winner");
        await i18n.locale("en");
        try {
            const en = renderToStaticMarkup(<VictoryReport G={G} winner="france" reason="catholicReligious" locale="en"/>);
            expect(en).toContain("Final standings");
            expect(en).not.toMatch(/[㐀-䶿一-鿿]/);
        } finally {
            await i18n.locale("zh_CN");
        }
    });
});
