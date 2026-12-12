/**
 * The floating bar: on desktop it is the permanent route to the two left
 * drawers (the status row no longer carries them), and in full screen — with
 * the app bar, track strip, space card and footer hidden — it is all a player
 * has, adding the exit.  Static render suffices: `mapFullscreen` is
 * session-only (the browser suite drives the toggle), so this suite pins which
 * controls exist in each mode and at each width, and what each says.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {MapHud, type MapHudHand, type MapHudOrders} from "./MapHud";

const hand = (over: Partial<MapHudHand> = {}): MapHudHand => ({
  label: "手牌",
  count: 4,
  showCount: true,
  open: false,
  onToggle: () => undefined,
  ...over,
});

const orders = (over: Partial<MapHudOrders> = {}): MapHudOrders => ({
  open: false,
  decision: false,
  pip: false,
  onToggle: () => undefined,
  ...over,
});

const render = (props: Partial<React.ComponentProps<typeof MapHud>> = {}): string =>
  renderToStaticMarkup(<MapHud
    locale="zh_CN"
    orders={orders()}
    hand={hand()}
    onExit={() => undefined}
    {...props}
  />);

const button = (html: string, testId: string): string =>
  html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

describe("the HUD's controls", () => {
  test("the desktop bar carries Orders, Hand and exit, with no seat and no CP readout", () => {
    const html = render();
    // The bar is controls only: the power's name lives in the status row.
    expect(html).not.toContain('data-testid="ie-map-hud-seat"');
    // CP is printed once, in the status row / turn panel; the bar is controls.
    expect(html).not.toContain('data-testid="ie-map-hud-cp"');
    expect(html).toContain('aria-orientation="vertical"');
    expect(button(html, "ie-map-hud-orders")).not.toBe("");
    expect(button(html, "ie-map-hud-hand")).not.toBe("");
    expect(button(html, "ie-map-fullscreen-exit")).not.toBe("");
  });

  test("the Hand button names the tray and mirrors it", () => {
    const closed = button(render(), "ie-map-hud-hand");
    expect(closed).toContain("手牌");
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).toContain('aria-controls="ie-hand-tray"');
    expect(closed).toContain("展开手牌");

    const open = button(render({hand: hand({open: true})}), "ie-map-hud-hand");
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("收起手牌");
  });

  test("the Hand button carries the hand count, and drops it in the Great War", () => {
    expect(button(render(), "ie-map-hud-hand")).toContain('data-testid="ie-map-hud-hand-count"');
    // 25.1 discards every action card at the outbreak: a "0" would read as an empty hand, not a rule.
    const war = button(render({hand: hand({count: 0, showCount: false})}), "ie-map-hud-hand");
    expect(war).not.toContain('data-testid="ie-map-hud-hand-count"');
    expect(war).toContain("手牌");
  });

  test("a decision keeps the Hand button but switches it off with the reason", () => {
    const html = render({
      hand: hand({disabled: true, disabledTitle: "请先作答决策——之后即可展开手牌"}),
    });
    const buttonTag = button(html, "ie-map-hud-hand");
    expect(buttonTag).toContain("disabled");
    expect(buttonTag).toContain("请先作答决策");
    // Still drawn, so the reader learns the hand exists and why it is shut.
    expect(buttonTag).toContain("手牌");
  });

  test("outside full screen the bar has no exit, only the two drawers", () => {
    // The status row no longer carries Orders/Hand, so this bar is the desktop
    // route in normal mode; "Exit full screen" would be nonsense there.
    const html = render({onExit: undefined, label: "地图操作"});
    expect(button(html, "ie-map-fullscreen-exit")).toBe("");
    expect(button(html, "ie-map-hud-orders")).not.toBe("");
    expect(button(html, "ie-map-hud-hand")).not.toBe("");
    expect(html).toContain('aria-label="地图操作"');
  });

  test("a phone keeps its dock, so the HUD offers neither Orders nor Hand", () => {
    const html = render({orders: undefined, hand: undefined});
    expect(button(html, "ie-map-hud-orders")).toBe("");
    expect(button(html, "ie-map-hud-hand")).toBe("");
    // Only the way out stays; the seat is not printed on the bar.
    expect(html).not.toContain('data-testid="ie-map-hud-seat"');
    expect(button(html, "ie-map-fullscreen-exit")).not.toBe("");
  });

  test("the Orders button follows the drawer and says when a decision is owed", () => {
    expect(button(render(), "ie-map-hud-orders")).toContain("指令");
    const deciding = button(render({orders: orders({open: true, decision: true, pip: true})}),
      "ie-map-hud-orders");
    expect(deciding).toContain("决策");
    expect(deciding).toContain('aria-expanded="true"');
    expect(deciding).toContain("ie-panel-pip");
  });

  test("English is the other half of every label", () => {
    const html = render({
      locale: "en",
      hand: hand({label: "Hand"}),
    });
    const handButton = button(html, "ie-map-hud-hand");
    expect(handButton).toContain("Hand");
    expect(handButton).toContain("Open the hand");
    expect(button(html, "ie-map-hud-orders")).toContain("Orders");
    // The exit is icon-only in the vertical bar, so the accessible name must be
    // on the button itself.
    expect(button(html, "ie-map-fullscreen-exit")).toContain('aria-label="Exit full screen"');
  });
});
