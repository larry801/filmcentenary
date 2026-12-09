/**
 * The Orders panel's page navigation.
 *
 * Every page stays mounted (inactive ones `hidden`) so armed confirmations and
 * half-filled forms survive a switch; the naval page exists only while offered
 * (a stale request falls back to actions); the strip is one tab stop with
 * arrow/Home/End movement.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {OrdersPanel, ordersTabKeys, resolveOrdersTab, type OrdersTab} from "./OrdersPanel";

const labels = {actions: "Actions", space: "Space", influence: "Influence", deals: "Deals", naval: "Naval"};

const render = (over: Partial<React.ComponentProps<typeof OrdersPanel>> = {}): string =>
  renderToStaticMarkup(
    <OrdersPanel
      locale="en"
      labels={labels}
      active="actions"
      onTab={() => undefined}
      navalVisible={false}
      tabs={{
        actions: <p data-testid="marker-actions">a</p>,
        space: <p data-testid="marker-space">s</p>,
        influence: <p data-testid="marker-influence">i</p>,
        deals: <p data-testid="marker-deals">d</p>,
        naval: <p data-testid="marker-naval">n</p>,
      }}
      {...over}
    />,
  );

describe("which pages exist", () => {
  test("the naval page joins only while a naval flow is offered", () => {
    expect(ordersTabKeys(false)).toEqual(["actions", "space", "influence"]);
    expect(ordersTabKeys(true)).toEqual(["actions", "space", "influence", "naval"]);
  });

  test("the deals page joins only during the diplomacy phase (11.0/11.1)", () => {
    expect(ordersTabKeys(false, true)).toEqual(["actions", "space", "influence", "deals"]);
    expect(ordersTabKeys(true, true)).toEqual(["actions", "space", "influence", "deals", "naval"]);
  });

  test("a page that stops existing falls back to actions", () => {
    expect(resolveOrdersTab("naval", false)).toBe("actions");
    expect(resolveOrdersTab("naval", true)).toBe("naval");
    expect(resolveOrdersTab("influence", false)).toBe("influence");
    expect(resolveOrdersTab("deals", false, false)).toBe("actions");
    expect(resolveOrdersTab("deals", false, true)).toBe("deals");
  });

  test("the influence page is gone once the Great War resolves the Alliance Track (8.0)", () => {
    expect(ordersTabKeys(false, false)).toEqual(["actions", "space", "influence"]);
    expect(ordersTabKeys(false, false, false)).toEqual(["actions", "space"]);
    expect(ordersTabKeys(true, true, false)).toEqual(["actions", "space", "deals", "naval"]);
    expect(resolveOrdersTab("influence", false, false, false)).toBe("actions");
    expect(resolveOrdersTab("influence", false, false, true)).toBe("influence");
  });
});

describe("the rendered panel", () => {
  test("a pending offer marks the deals page urgent", () => {
    const markup = render({dealsVisible: true, dealUrgent: true});
    expect(markup).toContain('data-testid="ie-orders-tab-deals"');
    expect(markup).toContain("ie-orders-tab urgent");
  });

  test("the Great War leaves two pages: no influence matrix", () => {
    const war = render({influenceVisible: false});
    expect((war.match(/role="tab"/g) ?? []).length).toBe(2);
    expect(war).not.toContain('data-testid="ie-orders-tab-influence"');
    expect(war).not.toContain('data-testid="ie-orders-panel-influence"');
    expect(war).toContain('data-testid="ie-orders-tab-actions"');
  });

  test("three pages by default, four while a naval flow is offered", () => {
    const peace = render();
    expect((peace.match(/role="tab"/g) ?? []).length).toBe(3);
    expect(peace).not.toContain('data-testid="ie-orders-tab-naval"');

    const naval = render({navalVisible: true});
    expect((naval.match(/role="tab"/g) ?? []).length).toBe(4);
    expect(naval).toContain('data-testid="ie-orders-tab-naval"');
  });

  test("every page stays mounted; only the inactive ones are hidden", () => {
    const html = render({navalVisible: true, active: "space"});
    for (const key of ["actions", "space", "influence", "naval"]) {
      expect(html).toContain(`id="ie-orders-panel-${key}"`);
      expect(html).toContain(`data-testid="marker-${key}"`);
    }
    expect(html).toMatch(/<div[^>]*data-testid="ie-orders-panel-space"[^>]*>/);
    expect(html.match(/data-testid="ie-orders-panel-space"[^>]*hidden/g)).toBeNull();
    for (const key of ["actions", "influence", "naval"]) {
      expect(html.match(new RegExp(`data-testid="ie-orders-panel-${key}"[^>]*hidden`))).not.toBeNull();
    }  });

  test("the selected tab is the only tab stop and carries aria-selected", () => {
    const html = render({active: "influence"});
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*data-testid="ie-orders-tab-influence"/);
    // `data-testid` is emitted before the roving props, so tabindex follows it.
    expect(html).toMatch(/data-testid="ie-orders-tab-influence"[^>]*tabindex="0"/);
    expect(html).toMatch(/data-testid="ie-orders-tab-actions"[^>]*tabindex="-1"/);
    expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1);
  });

  test("each tab names its own panel", () => {
    const html = render({navalVisible: true});
    for (const key of ["actions", "space", "influence", "naval"]) {
      expect(html).toContain(`aria-controls="ie-orders-panel-${key}"`);
      expect(html).toContain(`aria-labelledby="ie-orders-tab-${key}"`);
    }
  });

  test("the interception window marks the naval tab", () => {
    const quiet = render({navalVisible: true});
    expect(quiet).not.toContain("ie-orders-tab-badge");
    const urgent = render({navalVisible: true, navalUrgent: true});
    expect(urgent).toContain("ie-orders-tab-badge");
    expect(urgent).toMatch(/ie-orders-tab urgent/);
  });

  test("a requested page that no longer exists renders the actions page", () => {
    const html = render({navalVisible: false, active: "naval" as OrdersTab});
    expect(html.match(/data-testid="ie-orders-panel-actions"[^>]*hidden/)).toBeNull();
    expect(html).not.toContain("ie-orders-panel-naval");
  });
});
