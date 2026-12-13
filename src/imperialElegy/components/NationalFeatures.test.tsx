/**
 * The national characteristic cells: the player panel's band, the six-power
 * summary and the strip.
 *
 * Jest here is the static-markup environment (no jsdom), so these tests pin what a
 * reader and a screen reader receive for each state — the word, the figure, the
 * threshold and the reward — and that a state is never colour alone.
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
  NationalFeatureBanner, NationalFeatureCell, NationalFeatureSummary, featureStateLabel,
} from "./NationalFeatures";
import {setupImperialElegy} from "../engine/setup";
import {ieStringsFor, type IELocale} from "./i18n";
import {nationalFeaturesFor} from "../engine/nationalFeatures";
import type {ImperialElegyState, Power} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const game = (): ImperialElegyState => setupImperialElegy(testCtx);

const render = (node: React.ReactNode): string => renderToStaticMarkup(node as React.ReactElement);

const banner = (G: ImperialElegyState, power: Power, locale: IELocale = "zh_CN", onOpenDisplay?: () => void) =>
  render(<NationalFeatureBanner G={G} power={power} locale={locale} onOpenDisplay={onOpenDisplay}/>);

test("the band leads with the seat's own cells, each labelled with its state", () => {
  const G = game();
  const html = banner(G, "GE");
  expect(html).toContain('data-testid="ie-national-features"');
  expect(html).toContain('data-power="GE"');
  expect(html).toContain('data-testid="ie-feature-grid"');
  const features = nationalFeaturesFor(G, "GE").all;
  for (const feature of features) {
    expect(html).toContain(`data-testid="ie-feature-${feature.id}"`);
    expect(html).toContain(`data-state="${feature.state}"`);
    // State is a word, not only a colour.
    expect(html).toContain(featureStateLabel(feature.state, "zh_CN"));
    expect(html).toContain(feature.label.zh);
    expect(html).toContain(feature.value.zh);
    expect(html).toContain(feature.detail.zh);
  }
});

test("a progress cell prints its figure, its ceiling and its threshold", () => {
  const G = game();
  G.powers.FR.cityOfLight = 2;
  const html = banner(G, "FR");
  const progress = html.match(/<div[^>]*data-testid="ie-feature-progress-cityOfLight"[^>]*>/)?.[0] ?? "";
  expect(progress).toContain('data-met="false"');
  expect(progress).toContain('role="progressbar"');
  expect(progress).toContain('aria-valuemax="6"');
  expect(progress).toContain('aria-valuenow="2"');
  expect(html).toContain("2/6");
  // The trigger line is drawn where the reward starts.
  expect(html).toContain("ie-feature-progress-mark");
  // And the reward names what happens at the threshold.
  expect(html).toContain("+1 张牌／回合");
});

test("a met threshold is marked on the band itself", () => {
  const G = game();
  G.powers.FR.cityOfLight = 5;
  const html = banner(G, "FR");
  expect(html).toContain('data-testid="ie-feature-progress-cityOfLight" data-met="true"');
});

test("the full rule text is folded under the cells, in the reader's language", () => {
  const G = game();
  const chinese = banner(G, "GE");
  expect(chinese).toContain('data-testid="ie-feature-rules"');
  expect(chinese).toContain("运动战");
  expect(chinese).toContain("完整国家特性规则");
  const english = banner(G, "GE", "en");
  expect(english).toContain("Bewegungskrieg");
  expect(english).toContain("Full national rules");
  // Not only the folded rules: the cells themselves read in English too.
  expect(english).toContain("Unification");
  expect(english).toContain("Not unified");
  expect(english).not.toContain("运动战");
  expect(english).not.toContain("统一状态");
  expect(english).not.toContain("未统一");
});

test("the printed display link is offered only when the host can open it", () => {
  const G = game();
  expect(banner(G, "GE")).not.toContain('data-testid="ie-features-display"');
  const opened: string[] = [];
  const html = banner(G, "GE", "zh_CN", () => opened.push("display"));
  expect(html).toContain('data-testid="ie-features-display"');
  expect(html).toContain("印刷面板");
});

test("the six-power summary prints four cells per seat, each with its state", () => {
  const G = game();
  for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]) {
    const html = render(<NationalFeatureSummary G={G} power={power} locale="zh_CN"/>);
    expect(html).toContain(`data-testid="ie-power-features-${power}"`);
    const cells = html.match(/data-testid="ie-feature-[a-zA-Z]+"/g) ?? [];
    expect(cells.length).toBe(4);
    // The summary keeps the figures and drops the prose.
    for (const feature of nationalFeaturesFor(G, power).all.slice(0, 4)) {
      expect(html).toContain(`>${feature.value.zh}<`);
    }
  }
});

test("a single cell carries its reward and no progress bar when it has no ceiling", () => {
  const G = game();
  const feature = nationalFeaturesFor(G, "OT").all.find((entry) => entry.id === "industry");
  expect(feature).toBeDefined();
  const html = render(<NationalFeatureCell feature={feature!} locale="zh_CN"/>);
  expect(html).toContain('data-state="blocked"');
  expect(html).toContain("欧洲化");
  expect(html).not.toContain("ie-feature-progress");
});

test("the state words are translated, never left in one language", () => {
  const en = ieStringsFor("en");
  const zh = ieStringsFor("zh_CN");
  expect(featureStateLabel("active", "zh_CN")).toBe("已生效");
  expect(featureStateLabel("active", "en")).toBe("In effect");
  expect(featureStateLabel("available", "zh_CN")).toBe("尚未满足");
  expect(featureStateLabel("spent", "zh_CN")).toBe("已消耗");
  expect(featureStateLabel("blocked", "zh_CN")).toBe("受限制");
  expect(new Set([en.featureActive, en.featurePending, en.featureSpent, en.featureBlocked]).size).toBe(4);
  expect(new Set([zh.featureActive, zh.featurePending, zh.featureSpent, zh.featureBlocked]).size).toBe(4);
});
