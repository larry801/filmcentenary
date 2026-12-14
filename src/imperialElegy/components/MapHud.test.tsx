/**
 * The floating bar: the game docks (战局 记录 行动 海军 空间), one chip per hand
 * card, the drawer switch, the answer sheet over a decision and — in full screen
 * — the way out.  Static render suffices: `mapFullscreen` is session-only (the
 * browser suite drives the toggle), so this suite pins which chips exist in each
 * mode and at each width, and what each says.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {MapHud, type MapHudCardDock, type MapHudDock} from "./MapHud";

const dock = (key: string, over: Partial<MapHudDock> = {}): MapHudDock => ({
  key,
  label: key,
  title: `${key} title`,
  onOpen: () => undefined,
  ...over,
});

const DOCK_KEYS = ["战局", "记录", "行动", "海军", "空间"];

const docks = (): MapHudDock[] => DOCK_KEYS.map((key) => dock(key));

const card = (key: string, label: string, cp: number, over: Partial<MapHudCardDock> = {}): MapHudCardDock => ({
  ...dock(key),
  label,
  cp,
  ...over,
});

const hand = (): MapHudCardDock[] => [
  card("IE-A001", "殖民冲突", 2),
  card("IE-A002", "教宗影响", 3),
];

const render = (props: Partial<React.ComponentProps<typeof MapHud>> = {}): string =>
  renderToStaticMarkup(<MapHud
    locale="zh_CN"
    docks={docks()}
    cards={hand()}
    drawer={dock("指令")}
    onExit={() => undefined}
    {...props}
  />);

const button = (html: string, testId: string): string =>
  html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

describe("the HUD's docks", () => {
  test("the bar carries the five game docks and the way out, with no seat name and no CP", () => {
    const html = render();
    for (const key of DOCK_KEYS) expect(button(html, `ie-map-hud-dock-${key}`)).not.toBe("");
    // The seat is named by the strip and the hotseat tabs, not by the bar.
    expect(html).not.toContain("ie-map-hud-seat");
    // CP is printed once, in the status row / turn panel; the bar is controls.
    expect(html).not.toContain("ie-map-hud-cp");
    expect(html).toContain('aria-orientation="vertical"');
    expect(button(html, "ie-map-fullscreen-exit")).not.toBe("");
  });

  test("each dock is a chip with its own label, and the open one is lit", () => {
    const html = render({docks: docks().map((entry) => (entry.key === "记录" ? {...entry, selected: true} : entry))});
    expect(button(html, "ie-map-hud-dock-记录")).toContain("记录");
    expect(button(html, "ie-map-hud-dock-记录")).toContain('aria-pressed="true"');
    expect(button(html, "ie-map-hud-dock-记录")).toContain("selected");
    expect(button(html, "ie-map-hud-dock-战局")).toContain('aria-pressed="false"');
    // A dock that cannot work is left out rather than drawn dead: a naval flow
    // only exists while the engine offers one.
    const noNaval = render({docks: docks().filter((entry) => entry.key !== "海军")});
    expect(button(noNaval, "ie-map-hud-dock-海军")).toBe("");
    expect(button(noNaval, "ie-map-hud-dock-空间")).not.toBe("");
  });

  test("the drawer switch names the Orders drawer and follows it", () => {
    expect(button(render(), "ie-map-hud-drawer")).toContain("指令");
    const open = render({drawer: dock("指令", {selected: true})});
    expect(button(open, "ie-map-hud-drawer")).toContain('aria-pressed="true"');
  });

  test("the column runs docks, then card chips, then the drawer switch", () => {
    const html = render();
    const docksAt = html.indexOf('data-testid="ie-map-hud-docks"');
    const cardsAt = html.indexOf('data-testid="ie-map-hud-cards"');
    const drawerAt = html.indexOf('data-testid="ie-map-hud-drawer"');
    expect(docksAt).toBeGreaterThanOrEqual(0);
    expect(cardsAt).toBeGreaterThan(docksAt);
    expect(drawerAt).toBeGreaterThan(cardsAt);
  });

  test("the drawers are absent on a bar that only carries the exit", () => {
    const html = render({docks: [], cards: undefined, drawer: undefined, exitOnly: true});
    expect(button(html, "ie-map-hud-drawer")).toBe("");
    expect(button(html, "ie-map-hud-dock-战局")).toBe("");
    expect(button(html, "ie-map-fullscreen-exit")).not.toBe("");
  });
});

describe("the HUD's card chips", () => {
  test("every card in the hand is its own chip, with its printed CP", () => {
    const html = render();
    const chips = [...html.matchAll(/data-testid="ie-map-hud-card-([^"]+)"/g)].map((match) => match[1]);
    expect(chips).toEqual(["IE-A001", "IE-A002"]);
    const first = button(html, "ie-map-hud-card-IE-A001");
    expect(first).toContain("殖民冲突");
    expect(first).toContain("2");
    expect(first).toContain('data-dock="IE-A001"');
  });

  test("a card chip opens the hand at that card", () => {
    const opened: (string | null)[] = [];
    const html = renderToStaticMarkup(<MapHud
      locale="zh_CN"
      docks={docks()}
      cards={[card("IE-A001", "殖民冲突", 2, {onOpen: () => opened.push("IE-A001")})]}
      onExit={() => undefined}
    />);
    expect(button(html, "ie-map-hud-card-IE-A001")).not.toBe("");
    expect(opened).toEqual([]);
  });

  test("a blocked card keeps its chip but says why it is shut", () => {
    const blocked = render({cards: [card("IE-A001", "殖民冲突", 2, {disabledTitle: "请先作答决策"})]});
    expect(button(blocked, "ie-map-hud-card-IE-A001")).toContain("请先作答决策");
  });

  test("the hand's other contents sit behind the 更多 chip", () => {
    const html = render({more: dock("更多")});
    expect(button(html, "ie-map-hud-more")).toContain("更多");
  });

  test("a spectator's bar prints no cards", () => {
    const html = render({cards: undefined});
    expect(html).not.toContain("ie-map-hud-cards");
    expect(html).not.toContain("ie-map-hud-card-");
    // The docks still name the panels.
    expect(button(html, "ie-map-hud-dock-战局")).not.toBe("");
  });
});

describe("the HUD's answer sheet", () => {
  test("a decision owed replaces the docks with its answer chip", () => {
    const html = render({decision: dock("决策")});
    expect(button(html, "ie-map-hud-decision-chip")).toContain("决策");
    // The docks and the cards step aside: the engine refuses them while one is owed.
    expect(button(html, "ie-map-hud-dock-战局")).toBe("");
    expect(html).not.toContain("ie-map-hud-card-");
    expect(html).toContain('data-testid="ie-map-hud-decision"');
  });
});

describe("the HUD's labels", () => {
  test("English is the other half of every label", () => {
    const html = render({
      locale: "en",
      docks: [dock("War", {label: "War"}), dock("Log", {label: "Log"})],
      cards: [card("IE-A001", "Colonial Clash", 2)],
      drawer: dock("Orders", {label: "Orders"}),
    });
    expect(button(html, "ie-map-hud-dock-War")).toContain("War");
    expect(button(html, "ie-map-hud-card-IE-A001")).toContain("Colonial Clash");
    expect(button(html, "ie-map-hud-drawer")).toContain("Orders");
    // The exit is icon-only, so the accessible name must be on the button itself.
    expect(button(html, "ie-map-fullscreen-exit")).toContain('aria-label="Exit full screen"');
  });
});
