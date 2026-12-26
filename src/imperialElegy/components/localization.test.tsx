/**
 * The zh_CN board must not print English prose: unit chips, rule badge titles,
 * rule link labels (once chart ids) and engine-built pending prompts all need a
 * Chinese rendering. The engine half is checked by opening every pending kind on
 * a zh_CN board and searching the markup for English wording.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IESurface: ({children, className}: any) => React.createElement("div", {className}, children),
    IEPanel: ({title, children, actions}: any) => React.createElement("section", null, React.createElement("h3", null, title), actions, children),
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
  };
});

jest.mock("./map", () => {
  const React = require("react");
  return {IEMap: () => React.createElement("svg", {"data-testid": "ie-map"})};
});

import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {ieStringsOf, setPanelLocale} from "./panelLocale";
import {ieStringsFor} from "./i18n";
import {ALLIANCE_BOX_LABEL, BATTLE_NOTE_LABEL, OPTION_ZH, PROMPT_ZH, allianceBoxLabel, battleNoteText, minorPowerName, spaceTypeLabel, unitLabel} from "./boardHelpers";
import {ruleRefDisplayLabel} from "./RuleRef";
import {setupImperialElegy} from "../engine/setup";
import {italyEntryOdds} from "../engine/italyEntry";
import {PENDING_KINDS, type ImperialElegyState, type PendingKind, type Unit} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const freshGame = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 3;
  return G;
};

const renderZh = (G: ImperialElegyState, playerID: string | null = "0"): string => {
  setPanelLocale("zh_CN");
  const Board = (props: any) => {
    const model = useBoardModel({...props, injectedUi: {i18n: ieStringsOf("zh_CN")}});
    return React.createElement(BoardLayout, {model});
  };
  return renderToStaticMarkup(
    React.createElement(Board, {G, ctx: testCtx, moves: {}, playerID, handOpen: true, expandHand: true}),
  );
};

describe("zh_CN localization of constructed engine text", () => {
  test("a unit chip prints the Chinese kind and strength", () => {
    const army: Unit = {
      id: "u1", kind: "army", owner: "GE", space: "berlin", steps: 2, naval: false,
    } as unknown as Unit;
    const reduced = {...army, steps: 1} as Unit;
    expect(unitLabel(army, ieStringsFor("zh_CN"), "zh_CN")).toBe("GE 军团 · 满编");
    expect(unitLabel(reduced, ieStringsFor("zh_CN"), "zh_CN")).toBe("GE 军团 · 减员");
    // The English default is unchanged, so engine-side callers keep working.
    expect(unitLabel(army, ieStringsFor("zh_CN"))).toBe("GE army · full");
  });

  test("UK army chips name the printed family in both languages", () => {
    const uk = (flags: Record<string, boolean>): Unit => ({
      id: "u1", kind: "army", owner: "UK", space: "london", steps: 2, naval: false, flags,
    } as unknown as Unit);
    expect(unitLabel(uk({}), ieStringsFor("zh_CN"), "zh_CN")).toBe("UK 英国本土军 · 满编");
    expect(unitLabel(uk({indian: true}), ieStringsFor("zh_CN"), "zh_CN")).toBe("UK 英印军 · 满编");
    expect(unitLabel(uk({cw: true}), ieStringsFor("zh_CN"), "zh_CN")).toBe("UK 自治领军 · 满编");
    expect(unitLabel(uk({firstArmy: true}), ieStringsFor("zh_CN"), "zh_CN")).toBe("UK 第一军团 · 满编");
    expect(unitLabel(uk({indian: true}), ieStringsFor("en"), "en")).toBe("UK Indian army · full");
  });

  test("Ottoman army chips name Turkish and Arab armies", () => {
    const ot = (flags: Record<string, boolean>, kind: Unit["kind"] = "army"): Unit => ({
      id: "u1", kind, owner: "OT", space: "istanbul", steps: 2, naval: false, flags,
    } as unknown as Unit);
    expect(unitLabel(ot({}), ieStringsFor("zh_CN"), "zh_CN")).toBe("OT 土耳其军团 · 满编");
    expect(unitLabel(ot({arab: true}), ieStringsFor("zh_CN"), "zh_CN")).toBe("OT 阿拉伯军团 · 满编");
    expect(unitLabel(ot({arab: true}, "reserveArmy"), ieStringsFor("zh_CN"), "zh_CN"))
      .toBe("OT 阿拉伯预备军 · 满编");
    expect(unitLabel(ot({arab: true}), ieStringsFor("en"), "en")).toBe("OT Arab army · full");
  });

  test("a room chart link prints the chart's Chinese title, not its id", () => {
    expect(ruleRefDisplayLabel("chart:influence-track", "zh_CN")).toBe("玩家面板");
    expect(ruleRefDisplayLabel("chart:war-aims-minors", "zh_CN")).toBe("战争目标与小国");
    expect(ruleRefDisplayLabel("chart:influence-track", "en")).toBe("Player Display");
    // An inline section is named too: "costs" used to print bare `costs`.
    expect(ruleRefDisplayLabel("rules:costs", "zh_CN")).toBe("行动花费");
    expect(ruleRefDisplayLabel("rules:12.3", "zh_CN")).toBe("12.3");
  });

  test("every pending kind renders its prompt in Chinese", () => {
    for (const kind of PENDING_KINDS as readonly PendingKind[]) {
      const G = freshGame();
      G.pending = {
        id: `d-${kind}`,
        kind,
        power: "GE",
        prompt: "Choose a space",
        options: [{id: "berlin", label: "Berlin", labelZh: "柏林"}],
        createdAt: 1,
      } as never;
      expect(renderZh(G)).toContain("选择一个空间");
    }
  });

  test("an engine prompt that interpolates state uses its own promptZh", () => {
    const G = freshGame();
    G.pending = {
      id: "d-seek",
      kind: "minorAid",
      power: "GE",
      prompt: "Seeking Aid: aid Bavaria against France?",
      promptZh: "寻求援助：援助巴伐利亚对抗法国？",
      options: [{id: "aid", label: "Aid Bavaria (gain its alliance)", labelZh: "援助巴伐利亚（获得其同盟）"}],
      createdAt: 1,
    } as never;
    const markup = renderZh(G);
    expect(markup).toContain("寻求援助：援助巴伐利亚对抗法国？");
    expect(markup).toContain("援助巴伐利亚（获得其同盟）");
    // The English prompt is not printed by a zh_CN board.
    expect(markup).not.toContain("Seeking Aid: aid");
  });

  test("a prompt with no promptZh falls back to the board's table", () => {
    const G = freshGame();
    G.pending = {
      id: "d-fixed",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a colonial space",
      options: [{id: "berlin", label: "Berlin", labelZh: "柏林"}],
      createdAt: 1,
    } as never;
    expect(renderZh(G)).toContain(PROMPT_ZH["Choose a colonial space"]);
  });

  test("battle notes and shared labels print in Chinese", () => {
    for (const [token, label] of Object.entries(BATTLE_NOTE_LABEL)) {
      expect(label.zh.trim()).not.toBe("");
      expect(label.zh).not.toBe(label.en);
      expect(battleNoteText("zh_CN", token)).toBe(label.zh);
    }
    expect(battleNoteText("en", "minorDefender")).toBe("Minor power defends");
    expect(battleNoteText("zh_CN", "unknown-token")).toBe("未知战斗效果");
    expect(battleNoteText("en", "unknown-token")).toBe("Unknown token");
    expect(battleNoteText("zh_CN", "random_note")).toBe("未知战斗效果");
    expect(battleNoteText("zh_CN", "siegeGuns")).toBe("攻城炮");
    expect(spaceTypeLabel("zh_CN", "key")).toBe("关键区");
    expect(spaceTypeLabel("zh_CN", "navalBase")).toBe("海军基地");
    expect(spaceTypeLabel("en", "capital")).toBe("Capital");
    expect(spaceTypeLabel("zh_CN", "unknown-type")).toBe("unknown-type");
    expect(allianceBoxLabel("zh_CN", "teAligned")).toBe("协约国倾向框");
    expect(allianceBoxLabel("en", "taCommitted")).toBe("TA committed");
    for (const box of Object.keys(ALLIANCE_BOX_LABEL) as Array<keyof typeof ALLIANCE_BOX_LABEL>) {
      expect(allianceBoxLabel("zh_CN", box)).not.toBe(allianceBoxLabel("en", box));
    }
    expect(italyEntryOdds("neutral", "zh_CN")).toBe("掷出 4–6 并转入所选同盟即参战");
    expect(italyEntryOdds("teAligned", "zh_CN")).toBe("处某同盟倾向框：掷出 4–6 即参战");
    expect(italyEntryOdds("taCommitted", "zh_CN")).toBe("已处承诺框：掷出 4–6 参战");
    expect(italyEntryOdds("neutral", "en")).toBe("joins on 4–6 by shifting into the chosen alliance");
    expect(italyEntryOdds("taAligned", "en")).toBe("in the aligned box of one alliance: a 4–6 makes it join");
    expect(italyEntryOdds("teCommitted", "en")).toBe("in a committed box: joins on 4–6");
    expect(minorPowerName("zh_CN", "Poland")).toBe("波兰");
    expect(minorPowerName("zh_CN", "Boxer")).toBe("义和团");
    expect(minorPowerName("zh_CN", "Italian Rebels")).toBe("意大利叛军");
    expect(minorPowerName("zh_CN", "Sepoy")).toBe("印度兵");
    expect(minorPowerName("zh_CN", "Germans")).toBe("德意志");
    expect(minorPowerName("zh_CN", "British")).toBe("不列颠");
    expect(minorPowerName("zh_CN", "Austrians")).toBe("奥地利");
    expect(minorPowerName("zh_CN", "Turks")).toBe("土耳其");
    // The Italian states print as powers, not as their home cities.
    expect(minorPowerName("zh_CN", "Sardinia-Piedmont")).toBe("撒丁-皮埃蒙特");
    expect(minorPowerName("zh_CN", "Two Sicilies")).toBe("两西西里");
    expect(minorPowerName("zh_CN", "Tuscany")).toBe("托斯卡纳");
    expect(minorPowerName("zh_CN", "Papal States")).toBe("教皇国");
    expect(minorPowerName("en", "Two Sicilies")).toBe("Two Sicilies");
    expect(minorPowerName("en", "Sardinia-Piedmont")).toBe("Sardinia-Piedmont");
    expect(minorPowerName("zh_CN", "unknown-thing")).toBe("未知势力");
    expect(minorPowerName("en", "Boxer")).toBe("Boxer");
    expect(minorPowerName("en", "unknown-thing")).toBe("unknown-thing");
  });

  test("the prompt and option tables carry a Chinese sentence for every entry", () => {
    for (const [en, zh] of Object.entries(PROMPT_ZH)) {
      expect(zh.trim()).not.toBe("");
      // A copy of the English key is a missed translation, not a translation.
      expect(zh).not.toBe(en);
    }
    for (const [en, zh] of Object.entries(OPTION_ZH)) {
      expect(zh.trim()).not.toBe("");
      expect(zh).not.toBe(en);
    }
  });
});
