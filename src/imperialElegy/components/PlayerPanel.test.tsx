/**
 * The player panel: the seat's own display and the six-power overview, outside the
 * reference drawer.
 *
 * What is worth pinning: a spectator gets the public overview and no private body;
 * a hotseat switch to a spectator falls back to the same; the overview never
 * prints another seat's private cards; and the panel's own order is the brief's.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IESurface: ({children}: {children?: React.ReactNode}) => React.createElement("div", null, children),
    IEPanel: ({title, children}: {title?: React.ReactNode; children?: React.ReactNode}) =>
      React.createElement("section", null, React.createElement("h3", null, title), children),
    IEBadge: ({children}: {children?: React.ReactNode}) => React.createElement("span", null, children),
    IEChip: ({children}: {children?: React.ReactNode}) => React.createElement("span", null, children),
  };
});

import {
  PlayerPanel, PlayerPanelBody, PlayerPanelTabStrip, playerPanelChart, playerPanelTabs, resolvePlayerPanelTab,
} from "./PlayerPanel";
import {PlayerMat} from "./PlayerMat";
import {setupImperialElegy} from "../engine/setup";
import {ieT} from "./i18n";
import type {ImperialElegyState, Power} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const game = (): ImperialElegyState => setupImperialElegy(testCtx);

const matFor = (G: ImperialElegyState, viewer: Power): React.ReactNode => (
  <PlayerMat G={G} viewer={viewer} me={G.powers[viewer]} active={viewer} locale="zh_CN" t={ieT()} forceOpen/>
);

const renderPanel = (over: Partial<React.ComponentProps<typeof PlayerPanel>> = {}): string => {
  const G = over.G ?? game();
  const viewer = over.viewer ?? "GE";
  return renderToStaticMarkup(
    <PlayerPanel
      G={G}
      viewer={viewer}
      active="GE"
      locale="zh_CN"
      t={ieT()}
      mat={viewer === null ? undefined : matFor(G, viewer)}
      handCounts={{}}
      goalCounts={{}}
      homeCardTitle={(id) => id}
      tab="mat"
      onTab={() => undefined}
      {...over}
    />,
  );
};

test("the seat's two bodies are one tab each, the mat first", () => {
  expect(playerPanelTabs("GE", "zh_CN")).toEqual([
    {key: "mat", label: "我的面板"},
    {key: "powers", label: "各国总览"},
  ]);
  expect(playerPanelTabs("GE", "en")).toEqual([
    {key: "mat", label: "My panel"},
    {key: "powers", label: "Powers"},
  ]);
});

test("a spectator is offered the overview only, and falls back to it", () => {
  expect(playerPanelTabs(null, "zh_CN")).toEqual([{key: "powers", label: "各国总览"}]);
  // A hotseat switch can leave the panel on "mat"; the resolver moves it.
  expect(resolvePlayerPanelTab("mat", null)).toBe("powers");
  expect(resolvePlayerPanelTab("powers", null)).toBe("powers");
  expect(resolvePlayerPanelTab("mat", "GE")).toBe("mat");
});

test("the panel renders header, tabs and both bodies, and only the host draws the close", () => {
  const html = renderPanel();
  expect(html).toContain('data-testid="ie-player-panel"');
  expect(html).toContain('data-tab="mat"');
  expect(html).toContain('data-testid="ie-player-tab-mat"');
  expect(html).toContain('data-testid="ie-player-tab-powers"');
  expect(html).toContain('aria-selected="true"');
  expect(html).toContain('data-testid="ie-player-body"');
  // Both bodies stay in the DOM so switching never loses their state; the inactive
  // one is `hidden`.
  expect(html).toContain('data-testid="ie-player-mat"');
  expect(html).toContain('data-testid="ie-player-powers"');
  expect(html).toMatch(/data-testid="ie-player-powers"[^>]*hidden/);
  expect(html).not.toContain('data-testid="ie-player-panel-close"');
});

test("the overview prints all six seats' national characteristics", () => {
  const html = renderPanel({tab: "powers"});
  for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]) {
    expect(html).toContain(`data-testid="ie-power-${power}"`);
    expect(html).toContain(`data-testid="ie-power-features-${power}"`);
  }
  expect(html).toContain('data-tab="powers"');
  // The mat is hidden, not unmounted.
  expect(html).toMatch(/data-testid="ie-player-mat"[^>]*hidden/);
});

test("the overview never prints another seat's private cards", () => {
  const G = game();
  G.powers.UK.industryCard = "IE-A001";
  G.powers.UK.cpChain = ["IE-A002"];
  G.powers.UK.goals = ["NG-08"];
  const asGermany = renderPanel({G, tab: "powers", viewer: "GE"});
  const ukCard = asGermany.slice(asGermany.indexOf('data-testid="ie-power-UK"'), asGermany.indexOf('data-testid="ie-power-FR"'));
  expect(ukCard).not.toContain("工业牌");
  expect(ukCard).not.toContain("CP 链");
  // The owner's own card still shows them.
  const asBritain = renderPanel({G, tab: "powers", viewer: "UK"});
  const ownCard = asBritain.slice(asBritain.indexOf('data-testid="ie-power-UK"'), asBritain.indexOf('data-testid="ie-power-FR"'));
  expect(ownCard).toContain("工业牌");
});

test("the overview carries the owner's held Goal standing but not another seat's", () => {
  const G = game();
  for (const [power, stability] of [["GE", 3], ["UK", 5], ["FR", 2], ["AU", 1], ["RU", 4], ["OT", 0]] as const) {
    G.powers[power].stability = stability;
  }
  G.powers.UK.goals = ["NG-12"];
  const asBritain = renderPanel({G, tab: "powers", viewer: "UK"});
  const ownCard = asBritain.slice(asBritain.indexOf('data-testid="ie-power-UK"'), asBritain.indexOf('data-testid="ie-power-FR"'));
  expect(ownCard).toContain("当前 5 · 第 1 名（现得 3 VP）");
  const asGermany = renderPanel({G, tab: "powers", viewer: "GE"});
  const ukCard = asGermany.slice(asGermany.indexOf('data-testid="ie-power-UK"'), asGermany.indexOf('data-testid="ie-power-FR"'));
  expect(ukCard).not.toContain("当前 5 · 第 1 名");
});

test("a spectator's panel has no mat body at all", () => {
  const html = renderPanel({viewer: null});
  expect(html).toContain('data-testid="ie-player-panel"');
  expect(html).toContain('data-testid="ie-player-powers"');
  expect(html).not.toContain('data-testid="ie-player-tab-mat"');
  expect(html).not.toContain('data-testid="ie-mat"');
  expect(html).toContain('data-tab="powers"');
});

test("a closed panel is hidden, not unmounted mid-session", () => {
  const html = renderPanel({open: false});
  expect(html).toContain('data-open="false"');
  expect(html).toMatch(/data-testid="ie-player-panel"[^>]*hidden/);
});

test("the tab strip is a roving tablist", () => {
  const html = renderToStaticMarkup(
    <PlayerPanelTabStrip
      tabs={playerPanelTabs("GE", "zh_CN")}
      selected="mat"
      onSelect={() => undefined}
      locale="zh_CN"
    />,
  );
  expect(html).toContain('role="tablist"');
  expect(html).toContain('tabindex="0"');
  expect(html).toContain('tabindex="-1"');
  // One stop: the close control is drawn by the host, never here.
  expect(html).not.toContain("ie-player-panel-close");
});

test("the body renders whatever tab it is handed, and a seat with no mat says so", () => {
  const G = game();
  const html = renderToStaticMarkup(
    <PlayerPanelBody
      G={G}
      viewer="GE"
      active="GE"
      locale="zh_CN"
      t={ieT()}
      handCounts={{}}
      goalCounts={{}}
      homeCardTitle={(id) => id}
      tab="mat"
    />,
  );
  expect(html).toContain('data-testid="ie-player-mat-empty"');
});

test("a body without its tab strip names itself instead of pointing at a missing tab", () => {
  const G = game();
  const html = renderToStaticMarkup(
    <PlayerPanelBody
      G={G}
      viewer="GE"
      active="GE"
      locale="zh_CN"
      t={ieT()}
      handCounts={{}}
      goalCounts={{}}
      homeCardTitle={(id) => id}
      tab="mat"
      tabStripPresent={false}
    />,
  );
  expect(html).not.toContain("aria-labelledby");
  expect(html).toContain('aria-label="玩家面板"');
  expect(html).toContain('role="tabpanel"');
});

test("a chart anchor resolves to the printed chart the panel opens", () => {
  expect(playerPanelChart("display:GE", "zh_CN")?.titleZh).toContain("德国");
  expect(playerPanelChart("chart:influence-track", "zh_CN")?.titleZh).toBe("玩家面板");
  expect(playerPanelChart("no-such-chart", "zh_CN")).toBeNull();
});

test("the panel's English chrome is English", () => {
  const html = renderPanel({locale: "en"});
  expect(html).toContain("Player panel");
  expect(html).toContain("My panel");
  expect(html).toContain("Powers");
});
