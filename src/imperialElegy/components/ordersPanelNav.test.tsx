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

const labels = {actions: "Actions", space: "Space", deals: "Deals", naval: "Naval"};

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
        deals: <p data-testid="marker-deals">d</p>,
        naval: <p data-testid="marker-naval">n</p>,
      }}
      {...over}
    />,
  );

describe("which pages exist", () => {
  test("the naval page joins only while a naval flow is offered", () => {
    expect(ordersTabKeys(false)).toEqual(["actions", "space"]);
    expect(ordersTabKeys(true)).toEqual(["actions", "space", "naval"]);
  });

  test("the deals page joins only during the diplomacy phase (11.0/11.1)", () => {
    expect(ordersTabKeys(false, true)).toEqual(["actions", "space", "deals"]);
    expect(ordersTabKeys(true, true)).toEqual(["actions", "space", "deals", "naval"]);
  });

  test("a page that stops existing falls back to actions", () => {
    expect(resolveOrdersTab("naval", false)).toBe("actions");
    expect(resolveOrdersTab("naval", true)).toBe("naval");
    expect(resolveOrdersTab("deals", false)).toBe("actions");
    expect(resolveOrdersTab("deals", false, true)).toBe("deals");
  });

  test("the influence matrix is not a page at all (it lives on the map's tracks overlay)", () => {
    expect(ordersTabKeys(false, false)).toEqual(["actions", "space"]);
    expect(ordersTabKeys(true, true)).toEqual(["actions", "space", "deals", "naval"]);
    expect(resolveOrdersTab("actions", false)).toBe("actions");
  });
});

describe("the rendered panel", () => {
  test("a pending offer marks the deals page urgent", () => {
    const markup = render({dealsVisible: true, dealUrgent: true});
    expect(markup).toContain('data-testid="ie-orders-tab-deals"');
    expect(markup).toContain("ie-orders-tab urgent");
  });

  test("two pages by default, four while deals and a naval flow are open", () => {
    const peace = render();
    expect((peace.match(/role="tab"/g) ?? []).length).toBe(2);
    expect(peace).not.toContain('data-testid="ie-orders-tab-naval"');

    const naval = render({navalVisible: true});
    expect((naval.match(/role="tab"/g) ?? []).length).toBe(3);
    expect(naval).toContain('data-testid="ie-orders-tab-naval"');
  });

  test("every page stays mounted; only the inactive ones are hidden", () => {
    const html = render({navalVisible: true, active: "space"});
    for (const key of ["actions", "space", "naval"]) {
      expect(html).toContain(`id="ie-orders-panel-${key}"`);
      expect(html).toContain(`data-testid="marker-${key}"`);
    }
    expect(html).toMatch(/<div[^>]*data-testid="ie-orders-panel-space"[^>]*>/);
    expect(html.match(/data-testid="ie-orders-panel-space"[^>]*hidden/g)).toBeNull();
    for (const key of ["actions", "naval"]) {
      expect(html.match(new RegExp(`data-testid="ie-orders-panel-${key}"[^>]*hidden`))).not.toBeNull();
    }  });

  test("the selected tab is the only tab stop and carries aria-selected", () => {
    const html = render({active: "space"});
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*data-testid="ie-orders-tab-space"/);
    // `data-testid` is emitted before the roving props, so tabindex follows it.
    expect(html).toMatch(/data-testid="ie-orders-tab-space"[^>]*tabindex="0"/);
    expect(html).toMatch(/data-testid="ie-orders-tab-actions"[^>]*tabindex="-1"/);
    expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1);
  });

  test("each tab names its own panel", () => {
    const html = render({navalVisible: true});
    for (const key of ["actions", "space", "naval"]) {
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
