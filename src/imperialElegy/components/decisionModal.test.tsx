/**
 * A decision the seat owes, as a dialog: it blocks the board but not the Orders
 * body, cannot be dismissed (the step cannot continue), and does not mount for a
 * seat the reader is not looking at (a hotseat mounts six boards at once).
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

import {DecisionModal} from "./DecisionModal";
import {PendingPanel} from "./PendingPanel";
import type {PendingPanelProps} from "./PendingPanel";
import {ieT} from "./i18n";
import {CARD_BY_ID} from "../engine/deck";

const body = (over: Partial<Omit<PendingPanelProps, "dock">> = {}): Omit<PendingPanelProps, "dock"> => ({
  G: {spaces: {}} as never,
  pending: {
    id: "d1",
    kind: "eventTargetSpace",
    power: "GE",
    prompt: "Choose a space",
    options: [{id: "berlin", label: "Berlin"}],
    createdAt: 1,
  },
  canDecide: true,
  pendingKind: "eventTargetSpace",
  pendingPrompt: "Choose a space",
  optionLabel: (option) => option.label,
  canDecline: false,
  pendingSpaceTargets: ["berlin"],
  viewer: "GE",
  locale: "zh_CN",
  t: ieT(),
  jihadDecision: null,
  jihadReason: undefined,
  doAction: () => undefined,
  moves: {},
  ...over,
});

const render = (over: Partial<Omit<PendingPanelProps, "dock">> = {}, open = true, onCollapse?: () => void): string =>
  renderToStaticMarkup(<DecisionModal open={open} onCollapse={onCollapse} {...body(over)}/>);

describe("the decision dialog", () => {
  test("renders a modal dialog with the decision inside it", () => {
    const html = render();
    expect(html).toContain('data-testid="ie-decision-modal"');
    expect(html).toContain('data-testid="ie-decision-modal-backdrop"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("你的决策");
    // The body is the shared decision body with the inline panel's test ids, so suites keep their anchors.
    expect(html).toContain('data-testid="ie-pending"');
    expect(html).toContain('data-testid="ie-pending-option-berlin"');
  });

  test("cannot be dismissed: no ✕, no continue button, no backdrop dismiss", () => {
    const html = render();
    expect(html).not.toContain('data-testid="ie-choice-close"');
    expect(html).not.toContain('data-testid="ie-choice-continue"');
    expect(html).toContain('data-testid="ie-decision-required"');
    expect(html).toContain("此项决策为必选。");
    expect(html).toContain('data-dismissible="false"');
  });

  test("does not mount for a seat the reader is not looking at", () => {
    expect(render({}, false)).toBe("");
  });

  test("does not mount as a dialog for another seat's choice, even with an open prop", () => {
    expect(render({pending: {...body().pending!, power: "FR"}, viewer: "GE"})).toBe("");
    expect(render({canDecide: false, viewer: "GE"})).toBe("");
  });

  test("an inline result shares the shell without stealing modal semantics or focus", () => {
    const html = renderToStaticMarkup(<DecisionModal {...body()} open={false}/>);
    expect(html).toBe("");
    const report = renderToStaticMarkup(<PendingPanel {...body()} canDecide={false} viewer="UK"/>);
    expect(report).not.toContain('data-testid="ie-pending-options"');
    expect(report).not.toContain('data-testid="ie-pending-option-berlin"');
    expect(report).not.toContain("role=\"dialog\"");
    expect(report).toContain("德国决策中");
  });


  test("offers 收起 to fold the dialog over the board, and the decision stays owed", () => {
    const html = render({}, true, () => undefined);
    expect(html).toContain('data-testid="ie-decision-collapse"');
    expect(html).toContain("收起");
    // Folding hides the frame, never closes the decision: no ✕, no continue.
    expect(html).not.toContain('data-testid="ie-choice-close"');
    expect(html).toContain('data-dismissible="false"');
    expect(html).toContain("此项决策为必选。");
  });

  test("without a collapse handler the dialog stays a plain blocker", () => {
    expect(render({}, true)).not.toContain('data-testid="ie-decision-collapse"');
  });

  test("a mandatory build-point decision shows no generic decline", () => {
    const html = render({
      pending: {
        id: "d-bp",
        kind: "gwBuildPoint",
        power: "GE",
        prompt: "Spend the build point",
        options: [
          {id: "stability", label: "Stability +1"},
          {id: "industry", label: "Industry +1"},
        ],
        createdAt: 1,
      } as never,
      pendingKind: "gwBuildPoint",
      pendingPrompt: "Spend the build point",
      pendingSpaceTargets: [],
      canDecline: false,
    });
    expect(html).toContain('data-testid="ie-pending-option-stability"');
    expect(html).toContain('data-testid="ie-pending-option-industry"');
    // The generic 拒绝 would silently spend the point on the first option.
    expect(html).not.toContain('data-testid="ie-decline-generic"');
    expect(html).not.toContain(">拒绝<");
  });

  test("the docked panel offers 展开 to re-raise the folded dialog", () => {
    const dock = (onExpand?: () => void): string =>
      renderToStaticMarkup(<PendingPanel dock onExpand={onExpand} {...body()}/>);
    expect(dock(() => undefined)).toContain('data-testid="ie-decision-expand"');
    expect(dock(undefined)).not.toContain('data-testid="ie-decision-expand"');
  });

  test("the hint names the buttons, not the map, because the backdrop covers it", () => {
    const html = render();
    expect(html).toContain("请在上方选项中选择以完成决策。");
    expect(html).not.toContain("对应空间已在地图上高亮。");
  });

  test("a card option keeps its printed face and its own button", () => {
    const card = CARD_BY_ID["IE-A029"];
    const html = render({
      pending: {
        id: "d-card",
        kind: "combatDiscard",
        power: "GE",
        prompt: "Discard a card",
        options: [{id: card.id, label: card.title, data: {card: card.id}}],
        createdAt: 1,
      } as never,
      optionFace: () => ({card}),
      pendingSpaceTargets: [],
    });
    expect(html).toContain(`data-testid="ie-pending-card-${card.id}"`);
    expect(html).toContain(`data-testid="ie-pending-option-${card.id}"`);
  });
});
