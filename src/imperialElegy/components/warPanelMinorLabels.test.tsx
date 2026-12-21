/**
 * The War page's 14.0 minor-ally call: the dropdown used to print the raw control id
 * ("Bavaria", "Two Sicilies") in every locale, and the Italian states fell through
 * `MINOR_POWER_HOMES` to their home city ("Naples").  It now reads the same
 * `powerOrMinorLabel` table as the map, the counters and the log.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

let mockLocale = "zh_CN";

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

jest.mock("../../constant/i18n", () => ({
  __esModule: true,
  default: {use: () => undefined, getLocaleName: () => mockLocale, locale: async () => undefined},
}));

import {ImperialElegyBoard} from "./board";
import {setPanelLocale} from "./panelLocale";
import {setupImperialElegy} from "../engine/setup";
import {createWarState} from "../engine/limitedWar";
import type {ImperialElegyState} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
  G.war.status = "alliance";
  G.war.defenderSetupDone = true;
  return G;
};

const html = (G: ImperialElegyState): string => {
  setPanelLocale(mockLocale as "en" | "zh_CN");
  return renderToStaticMarkup(React.createElement(ImperialElegyBoard, {
    G,
    ctx: testCtx,
    moves: {},
    playerID: "0",
  }));
};

const contentOf = (markup: string, testId: string): string => {
  const needle = `data-testid="${testId}"`;
  const start = markup.indexOf(needle);
  if (start === -1) return "";
  const rest = markup.slice(start + needle.length);
  const end = rest.indexOf("</select>");
  return end === -1 ? rest : rest.slice(0, end);
};

afterEach(() => {
  mockLocale = "zh_CN";
  setPanelLocale(null);
});

describe("14.0 minor-ally call labels", () => {
  test("a minor ally is named bilingually, with its id kept as the value", () => {
    const G = fresh();
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.bavaria.ally = "GE";

    const select = contentOf(html(G), "ie-call-minor-select");
    expect(select).toContain('value="Bavaria"');
    expect(select).toContain("巴伐利亚");
    expect(select).not.toContain(">Bavaria<");

    mockLocale = "en";
    const english = contentOf(html(G), "ie-call-minor-select");
    expect(english).toContain('value="Bavaria"');
    expect(english).toContain(">Bavaria<");
  });

  test("an Italian state prints as its power, not its home city", () => {
    const G = fresh();
    G.spaces.naples.control = "Two Sicilies";
    G.spaces.naples.ally = "GE";

    const select = contentOf(html(G), "ie-call-minor-select");
    expect(select).toContain('value="Two Sicilies"');
    expect(select).toContain("两西西里");
    // Naples is the home space, never the ally's name.
    expect(select).not.toContain("那不勒斯");
  });
});
