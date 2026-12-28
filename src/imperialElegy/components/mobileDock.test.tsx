/**
 * The phone's one-sheet dock (Orders / Hand / Mat / Log): a static-markup
 * contract, so show/hide and height are asserted as `data-open` /
 * `data-expanded` / `data-tab` / `data-decision` attributes, never styles.
 * It also pins the tablist's roving `tabindex` and ARIA wiring; clicks are
 * covered by the phone Playwright spec.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

import {MobileDock, MobileDockProps, MobileDockTab} from "./MobileDock";

/* -------------------------------- fixtures ------------------------------- */

const tabs = (): MobileDockTab[] => [
  {key: "orders", label: "Orders"},
  {key: "hand", label: "Hand"},
  {key: "panel", label: "Panel"},
  {key: "log", label: "Log"},
];

const dockProps = (overrides: Partial<MobileDockProps> = {}): MobileDockProps => ({
  open: false,
  expanded: false,
  tab: "orders",
  tabs: tabs(),
  onTab: () => undefined,
  onToggleOpen: () => undefined,
  onToggleExpanded: () => undefined,
  decision: false,
  locale: "en",
  children: <p data-testid="ie-orders-body-marker">the orders body</p>,
  ...overrides,
});

const markup = (overrides: Partial<MobileDockProps> = {}): string =>
  renderToStaticMarkup(<MobileDock {...dockProps(overrides)}/>);

/** The opening tag of the element carrying `data-testid`, attributes intact. */
const openTag = (html: string, testId: string): string => {
  const match = html.match(new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`));
  if (match === null) throw new Error(`no element with data-testid="${testId}" in the markup`);
  return match[0];
};

/** How many times `needle` occurs — for "exactly one tab is selected". */
const count = (html: string, needle: string): number => html.split(needle).length - 1;

/** The whole button element (opening tag, children and closing tag). */
const buttonMarkup = (html: string, testId: string): string => {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) throw new Error(`no button with data-testid="${testId}" in the markup`);
  const start = html.lastIndexOf("<button", at);
  const end = html.indexOf("</button>", at);
  return html.slice(start, end + "</button>".length);
};

/* --------------------------- closed by default --------------------------- */

test("a closed dock keeps the body mounted, marks itself closed and selects one tab", () => {
  const html = markup();

  expect(html).toContain('data-testid="ie-mobile-dock"');
  expect(html).toContain('class="ie-mobile-dock"');
  expect(html).toContain('data-open="false"');
  expect(html).toContain('data-tab="orders"');
  expect(html).toContain('data-decision="false"');

  expect(count(html, 'aria-selected="true"')).toBe(1);
  expect(openTag(html, "ie-mobile-tab-orders")).toContain('aria-selected="true"');
  expect(openTag(html, "ie-mobile-tab-hand")).toContain('aria-selected="false"');
  expect(openTag(html, "ie-mobile-tab-panel")).toContain('aria-selected="false"');
  expect(openTag(html, "ie-mobile-tab-log")).toContain('aria-selected="false"');

  // Closing is CSS: the body and the caller's children stay in the DOM.
  expect(html).toContain('class="ie-mobile-body"');
  expect(html).toContain('id="ie-mobile-body"');
  expect(html).toContain('data-testid="ie-mobile-body"');
  expect(html).toContain('role="tabpanel"');
  expect(html).toContain('aria-labelledby="ie-mobile-tab-orders"');
  expect(html).toContain('data-testid="ie-orders-body-marker"');
  expect(html).toContain("the orders body");

  expect(html).toContain('class="ie-mobile-bar"');
  expect(openTag(html, "ie-mobile-toggle")).toContain('aria-expanded="false"');
  expect(html).not.toContain("ie-mobile-decision-peek");
});

/* ------------------------- a decision is owed ---------------------------- */

test("a closed sheet keeps the decision tab without repeating the board status", () => {
  const html = markup({decision: true, locale: "zh_CN"});

  expect(html).toContain('data-decision="true"');
  expect(html).toContain('data-open="false"');
  expect(html).toContain('data-tab="orders"');

  expect(html).not.toContain("ie-mobile-decision-peek");
  expect(html).not.toContain('role="status"');
  expect(openTag(html, "ie-mobile-tab-orders")).toContain('aria-selected="true"');

  expect(html).toContain('data-testid="ie-mobile-body"');
  expect(html).toContain('role="tabpanel"');
  expect(html).toContain('aria-labelledby="ie-mobile-tab-orders"');
  expect(html).toContain('data-testid="ie-orders-body-marker"');
});

test("an open dock leaves the decision announcement to the board", () => {
  const html = markup({decision: true, open: true, locale: "zh_CN"});

  expect(html).toContain('data-open="true"');
  expect(html).toContain('data-decision="true"');
  expect(html).not.toContain("ie-mobile-decision-peek");
  expect(html).not.toContain("ie-mobile-decision-live");
  expect(openTag(html, "ie-mobile-toggle")).toContain('aria-expanded="true"');
});

/* ------------------------------- tab strip ------------------------------- */

test("the tabs prop decides which sections exist and which one is selected", () => {
  const html = markup({
    tab: "hand",
    locale: "zh_CN",
    tabs: [
      {key: "orders", label: "指令"},
      {key: "hand", label: "手牌"},
      {key: "panel", label: "面板"},
      {key: "log", label: "记录"},
    ],
  });

  expect(count(html, 'role="tab"')).toBe(4);
  for (const key of ["orders", "hand", "panel", "log"]) {
    const tab = openTag(html, `ie-mobile-tab-${key}`);
    expect(tab).toContain('role="tab"');
    expect(tab).toContain('aria-controls="ie-mobile-body"');
  }
  expect(openTag(html, "ie-mobile-tab-hand")).toContain('aria-selected="true"');
  expect(openTag(html, "ie-mobile-tab-orders")).toContain('aria-selected="false"');
  expect(openTag(html, "ie-mobile-tab-panel")).toContain('aria-selected="false"');
  expect(openTag(html, "ie-mobile-tab-log")).toContain('aria-selected="false"');
  expect(count(html, 'aria-selected="true"')).toBe(1);
  expect(html).toContain("手牌");

  expect(html).not.toContain('data-testid="ie-mobile-tab-war"');

  const withWar = markup({tabs: [...tabs(), {key: "war", label: "War", badge: "⚔"}]});
  expect(count(withWar, 'role="tab"')).toBe(5);
  expect(openTag(withWar, "ie-mobile-tab-war")).toContain('aria-selected="false"');
  expect(withWar).toContain("⚔");
});

test("a tab badge is rendered inside its own button", () => {
  const html = markup({
    tabs: [
      {key: "orders", label: "Orders", badge: "!"},
      {key: "hand", label: "Hand"},
    ],
  });

  const orders = buttonMarkup(html, "ie-mobile-tab-orders");
  expect(orders).toContain('class="ie-mobile-tab-badge"');
  expect(orders).toContain("!");
  expect(buttonMarkup(html, "ie-mobile-tab-hand")).not.toContain("ie-mobile-tab-badge");
});

test("a tab's icon sits over its label, and the label keeps the accessible name", () => {
  const html = markup({
    tabs: [
      {key: "orders", label: "Orders", icon: "arrow-right"},
      {key: "hand", label: "Hand"},
    ],
  });

  const orders = buttonMarkup(html, "ie-mobile-tab-orders");
  // The glyph is decorative: the button's own name is the printed word, so the
  // icon wrapper is hidden from assistive tech and the label carries the text.
  expect(orders).toMatch(/<span class="ie-mobile-tab-icon" aria-hidden="true">[\s\S]*data-icon="arrow-right"/);
  expect(orders).toContain('<span class="ie-mobile-tab-label">Orders</span>');
  expect(orders.indexOf("ie-mobile-tab-icon")).toBeLessThan(orders.indexOf("ie-mobile-tab-label"));
  // A tab without an icon renders neither the wrapper nor an empty svg.
  expect(buttonMarkup(html, "ie-mobile-tab-hand")).not.toContain("ie-mobile-tab-icon");
});

/* ------------------------------- expansion ------------------------------- */

test("the expanded flag marks the full-height position on the root and its control", () => {
  const expanded = markup({open: true, expanded: true});

  expect(expanded).toContain('data-expanded="true"');
  expect(openTag(expanded, "ie-mobile-expand")).toContain('aria-pressed="true"');

  // The flag is independent of the open one and defaults to half height.
  const half = markup({open: true, expanded: false});
  expect(half).toContain('data-expanded="false"');
  expect(openTag(half, "ie-mobile-expand")).toContain('aria-pressed="false"');
  expect(markup()).toContain('data-expanded="false"');
});

test.each([
  {open: false, decision: false},
  {open: true, decision: true},
])("a saved expansion is ignored when open=$open and decision=$decision", (state) => {
  const html = markup({...state, expanded: true});

  expect(openTag(html, "ie-mobile-dock")).toContain('data-expanded="false"');
  const control = openTag(html, "ie-mobile-expand");
  expect(control).toContain('disabled=""');
  expect(control).toContain('aria-pressed="false"');
});

/* ------------------------------- roving tabs ------------------------------ */

test("the tab strip is a roving tablist with one tab stop", () => {
  const html = renderToStaticMarkup(<MobileDock {...dockProps({tab: "hand"})}/>);
  const buttons = html.match(/<button[^>]*data-testid="ie-mobile-tab-[^"]*"[^>]*>/g) ?? [];
  expect(buttons).toHaveLength(4);
  const zero = buttons.filter((tag) => tag.includes('tabindex="0"'));
  expect(zero).toHaveLength(1);
  expect(zero[0]).toContain('data-testid="ie-mobile-tab-hand"');
  for (const tag of buttons) {
    expect(tag).toContain('role="tab"');
    expect(tag).toContain('aria-controls="ie-mobile-body"');
    if (!tag.includes('tabindex="0"')) expect(tag).toContain('tabindex="-1"');
  }
  expect(buttons.filter((tag) => tag.includes('aria-selected="true"'))).toHaveLength(1);
});
