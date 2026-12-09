/**
 * The full-screen HUD.
 *
 * The mode hides the site app bar, the track strip, the space card and the
 * desktop hand tray, so this bar is what a player still has.  It used to carry
 * seat, CP, Orders and exit only, which left the hand unreachable on a desktop
 * (reported as "帝国挽歌全屏模式找不到手牌面板"); the Hand button is the fix.
 *
 * A static render is enough here: the board's own `mapFullscreen` state is
 * session-only, so the browser suite (`e2e/ie-map-actions.spec.ts`) drives the
 * toggle, while this suite pins the bar's own contract — which controls exist at
 * each width and what each one says.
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
    seat="德国"
    cpLabel="剩余"
    cpTitle="本行动轮剩余 CP"
    cp={3}
    orders={orders()}
    hand={hand()}
    onExit={() => undefined}
    {...props}
  />);

const button = (html: string, testId: string): string =>
  html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

describe("the HUD's controls", () => {
  test("the desktop bar carries seat, CP, Orders, Hand and exit", () => {
    const html = render();
    expect(html).toContain('data-testid="ie-map-hud-seat"');
    expect(html).toContain('data-testid="ie-map-hud-cp"');
    expect(button(html, "ie-map-hud-orders")).not.toBe("");
    expect(button(html, "ie-map-hud-hand")).not.toBe("");
    expect(button(html, "ie-map-fullscreen-exit")).not.toBe("");
  });

  test("the Hand button names the tray and mirrors it", () => {
    const closed = button(render(), "ie-map-hud-hand");
    expect(closed).toContain("手牌");
    expect(closed).toContain('aria-expanded="false"');
    // The tray's own section, so the button addresses the sheet it opens.
    expect(closed).toContain('aria-controls="ie-hand-tray"');
    expect(closed).toContain("展开手牌");

    const open = button(render({hand: hand({open: true})}), "ie-map-hud-hand");
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("收起手牌");
  });

  test("the Hand button carries the hand count, and drops it in the Great War", () => {
    expect(button(render(), "ie-map-hud-hand")).toContain('data-testid="ie-map-hud-hand-count"');
    // 25.1 discards every action card at the outbreak: a "0" beside the label
    // would read as an empty hand rather than as a rule.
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
    // The control is still drawn: the reader learns the hand exists and why it
    // is shut, rather than the button vanishing and the panel "going missing".
    expect(buttonTag).toContain("手牌");
  });

  test("a phone keeps its dock, so the HUD offers neither Orders nor Hand", () => {
    const html = render({orders: undefined, hand: undefined});
    expect(button(html, "ie-map-hud-orders")).toBe("");
    expect(button(html, "ie-map-hud-hand")).toBe("");
    // The two readouts and the way out stay.
    expect(html).toContain('data-testid="ie-map-hud-seat"');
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
      locale: "en", seat: "Germany", cpLabel: "CP left", cpTitle: "CP left this impulse",
      hand: hand({label: "Hand"}),
    });
    const handButton = button(html, "ie-map-hud-hand");
    expect(handButton).toContain("Hand");
    expect(handButton).toContain("Open the hand");
    expect(button(html, "ie-map-hud-orders")).toContain("Orders");
    expect(button(html, "ie-map-fullscreen-exit")).toContain("Exit full screen");
  });
});
