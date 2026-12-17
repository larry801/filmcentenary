/**
 * A pending decision may print public detail lines under its prompt. The 1870
 * Franco-Prussian choice does: without them the panel asks FR to "concede or
 * fight" without saying what conceding costs. The lines are localized, shown
 * by both hosts of `DecisionBody` (the Orders panel and the decision dialog),
 * and public, so a viewer who is not the decider reads them too.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
    IEPanel: ({children, actions}: any) => React.createElement("section", null, actions, children),
  };
});

import {PendingPanel} from "./PendingPanel";
import {DecisionModal} from "./DecisionModal";
import type {PendingPanelProps} from "./PendingPanel";
import {ieT} from "./i18n";

const details = [
  "Concede: the six printed steps apply in order.",
  "1. GE takes Alsace-Lorraine, Bavaria and Saxony.",
  "Fight: none of these adjustments apply; the war is played normally.",
];
const detailsZh = [
  "认输：按印刷第 4 页的六步依次结算。",
  "1. 德国获得阿尔萨斯-洛林、巴伐利亚与萨克森的控制权。",
  "开战：以上调整均不生效，按正常规则进行这场战争。",
];

const body = (
  locale: "en" | "zh_CN",
  pendingExtra: {details?: string[]; detailsZh?: string[]} = {},
  viewer: "FR" | "GE" = "FR",
  canDecide = true,
): Omit<PendingPanelProps, "dock"> => ({
  G: {spaces: {}} as never,
  pending: {
    id: "d-1870",
    kind: "francoPrussianConcession",
    power: "FR",
    prompt: "The Franco-Prussian War: concede defeat and skip the war, or fight it out?",
    promptZh: "普法战争：认输跳过战争，还是打到底？",
    options: [
      {id: "concede", label: "Concede", labelZh: "认输"},
      {id: "fight", label: "Fight", labelZh: "开战"},
    ],
    createdAt: 1,
    ...pendingExtra,
  },
  canDecide,
  pendingKind: "francoPrussianConcession",
  pendingPrompt: locale === "zh_CN"
    ? "普法战争：认输跳过战争，还是打到底？"
    : "The Franco-Prussian War: concede defeat and skip the war, or fight it out?",
  optionLabel: (option) => option.label,
  canDecline: false,
  pendingSpaceTargets: [],
  viewer,
  locale,
  t: ieT(),
  jihadDecision: null,
  jihadReason: undefined,
  doAction: () => undefined,
  moves: {},
});

const panel = (props: Omit<PendingPanelProps, "dock">): string =>
  renderToStaticMarkup(<PendingPanel {...props}/>);

describe("a pending decision's detail lines", () => {
  test("the English panel prints every detail line under the prompt", () => {
    const html = panel(body("en", {details, detailsZh}));
    expect(html).toContain('data-testid="ie-pending-details"');
    for (const line of details) expect(html).toContain(line);
    // The block sits between the prompt and the buttons.
    expect(html.indexOf("ie-pending-details")).toBeGreaterThan(html.indexOf("ie-pending-prompt"));
    expect(html.indexOf("ie-pending-details")).toBeLessThan(html.indexOf("ie-pending-option-"));
  });

  test("the zh_CN panel prints the Chinese lines, not the English ones", () => {
    const html = panel(body("zh_CN", {details, detailsZh}));
    for (const line of detailsZh) expect(html).toContain(line);
    expect(html).not.toContain(details[0]);
  });

  test("a zh_CN decision without detailsZh falls back to its English lines", () => {
    const html = panel(body("zh_CN", {details}));
    expect(html).toContain('data-testid="ie-pending-details"');
    for (const line of details) expect(html).toContain(line);
  });

  test("a decision with no details prints no block", () => {
    expect(panel(body("en"))).not.toContain('data-testid="ie-pending-details"');
  });

  test("the detail lines are public: the other seat reads them too", () => {
    const html = panel(body("zh_CN", {details, detailsZh}, "GE", false));
    expect(html).toContain('data-testid="ie-pending-details"');
    for (const line of detailsZh) expect(html).toContain(line);
  });

  test("the decision dialog shows the same detail lines", () => {
    const html = renderToStaticMarkup(
      <DecisionModal open onCollapse={() => undefined} {...body("en", {details, detailsZh})}/>,
    );
    for (const line of details) expect(html).toContain(line);
  });
});

describe("the pending decision's situation block", () => {
  const spaceBody = (locale: "en" | "zh_CN") => ({
    ...body(locale),
    G: {
      spaces: {
        shanghai: {control: "UK", units: [], fort: {power: "UK", level: 1}},
        guangzhou: {control: "Qing China", units: []},
      },
      units: {},
      powers: {},
    } as never,
    pending: {
      id: "d-space",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [
        {id: "shanghai", label: "Shanghai"},
        {id: "guangzhou", label: "Guangzhou"},
      ],
      createdAt: 1,
    },
    viewer: "GE",
  });

  test("prints each offered space with its current holder", () => {
    const html = panel(spaceBody("en"));
    expect(html).toContain('data-testid="ie-pending-situation"');
    expect(html).toContain("The board now");
    expect(html).toContain("Shanghai — United Kingdom");
    expect(html).toContain("Guangzhou — Qing China");
  });

  test("is bilingual", () => {
    const html = panel(spaceBody("zh_CN"));
    expect(html).toContain("当前局面");
    expect(html).toContain("上海 — 英国");
  });

  test("another seat's decision and a non-board question print no block", () => {
    const other = panel({...spaceBody("en"), canDecide: false, viewer: "FR"});
    expect(other).not.toContain('data-testid="ie-pending-situation"');

    const choice = panel({
      ...body("en"),
      G: {spaces: {}, units: {}, powers: {}} as never,
      pending: {
        id: "d-choice",
        kind: "eventChoice",
        power: "GE",
        prompt: "Choose",
        options: [{id: "self", label: "Gain 1 stability"}],
        createdAt: 1,
      },
      canDecide: true,
      viewer: "GE",
    });
    expect(choice).not.toContain('data-testid="ie-pending-situation"');
  });
});
