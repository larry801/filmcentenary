/**
 * CardInspector — SSR-rendered with `renderToStaticMarkup`, proving it is safe on
 * the server (no MUI, no DOM during render) and that a closed inspector renders
 * nothing.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {CardInspector} from "./CardInspector";
import type {CardInspectorProps} from "./CardInspector";
import type {CardDef} from "../constant/cards";
import type {GoalDef} from "../constant/goals";

const actionCard = (overrides: Partial<CardDef> = {}): CardDef => ({
  id: "IE-A001",
  number: 1,
  kind: "action",
  cp: 3,
  entry: "1850s",
  type: "event",
  title: "The Eastern Question",
  titleZh: "东方问题",
  text: "Gain 1 VP.",
  textZh: "获得 1 VP。",
  effects: [],
  image: "cards/action-001.jpg",
  ...overrides,
});

const goalCard: GoalDef = {
  id: "NG-01",
  number: 1,
  power: "GE",
  title: "European Keys",
  titleZh: "欧洲关键区",
  vp: 3,
  kind: "rankedEuropeanKeys",
  text: "Control the most European keys.",
  textZh: "控制最多的欧洲关键区。",
};

const render = (overrides: Partial<CardInspectorProps> = {}): string =>
  renderToStaticMarkup(React.createElement(CardInspector, {
    open: true,
    onClose: () => undefined,
    locale: "en",
    face: {card: actionCard()},
    mode: "svg",
    actions: React.createElement("button", {type: "button"}, "Play for CP"),
    ...overrides,
  }));

describe("CardInspector", () => {
  test("a closed inspector renders nothing", () => {
    expect(render({open: false})).toBe("");
  });

  test("svg mode shows the dialog, the vector face, actions and unavailable reasons", () => {
    const markup = render({unavailable: ["Already played this impulse", "No CP left"]});

    expect(markup).toContain('data-testid="ie-card-inspector"');
    expect(markup).toContain('data-testid="ie-card-inspector-backdrop"');
    expect(markup).toContain("<svg");
    expect(markup).toContain("The Eastern Question");
    expect(markup).toContain('data-face-mode="svg"');
    expect(markup).toContain("Play for CP");
    expect(markup).toContain('data-testid="ie-card-inspector-actions"');
    expect(markup).toContain(
      "Already played this impulse · No CP left",
    );
    expect(markup).toContain('data-testid="ie-card-inspector-unavailable"');
    expect(markup).toContain('data-testid="ie-card-inspector-close"');
    expect(markup).toContain("Close");
    // The scan sits one tap behind a button; nothing is fetched until pressed.
    expect(markup).toContain('data-testid="ie-card-inspector-original"');
    expect(markup).toContain("Original card image");
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).not.toContain("/imperial-elegy/cards/action-001.jpg");
    expect(markup).not.toContain("<img");
  });

  test("a reason nested inside another leaves the one line", () => {
    // A spent impulse pushes the short "finish this impulse" line for the CP
    // control and the long one-card rule for the card, and the long rule ends
    // with the short line's own instruction; the aggregate printed it twice.
    const markup = render({unavailable: [
      "Finish this impulse first",
      "Events are played before spending CP",
      "One card per impulse; finish this impulse first",
    ]});

    expect(markup).toContain(
      "Events are played before spending CP · One card per impulse; finish this impulse first",
    );
    // The short line survives alone when it is the only reason at all.
    expect(render({unavailable: ["Finish this impulse first"]}))
      .toContain("Finish this impulse first</div>");
  });

  test("the dialog contract is explicit in static markup", () => {
    const markup = render();

    // The focus trap needs a real modal contract before any DOM effect runs.
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-label="The Eastern Question"');
    expect(markup).toContain('aria-label="Close"');
    expect(markup).toContain('type="button"');
    // `useFocusTrap` focuses the first tab stop, so close must precede actions.
    expect(markup.indexOf('data-testid="ie-card-inspector-close"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-card-inspector-actions"'));
  });

  test("print mode preference still opens on the localized face, one language at a time", () => {
    // A print-preferring reader must not get the English scan stacked over the
    // Chinese transcription inside the panel.
    const markup = render({mode: "print", locale: "zh_CN"});

    expect(markup).toContain('data-face-mode="print"');
    expect(markup).toContain("<svg");
    expect(markup).toContain("东方问题");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("/imperial-elegy/cards/action-001.jpg");
    // Neither the old "事件文本" panel nor the face's "English text" disclosure.
    expect(markup).not.toContain('data-testid="ie-card-inspector-text"');
    expect(markup).not.toContain("事件文本");
    expect(markup).not.toContain('lang="en"');
  });

  test("the panel prints no text in the other language", () => {
    const zh = render({locale: "zh_CN"});

    expect(zh).not.toContain("ie-card-translation");
    expect(zh).not.toContain('lang="en"');
    expect(zh).not.toContain("Gain 1 VP.");

    const en = render();
    expect(en).not.toContain("ie-card-translation");
    expect(en).not.toContain('lang="zh-CN"');
    expect(en).not.toContain("获得 1 VP。");
  });

  test("the original is labelled in the reader's language", () => {
    const zh = render({locale: "zh_CN"});

    expect(zh).toContain('data-testid="ie-card-inspector-original"');
    expect(zh).toContain("英文原图");
    expect(zh).toContain("东方问题");
    expect(zh).not.toContain("<img");

    expect(render()).toContain("Original card image");
  });

  test("the original button toggles the body between the face and the scan", () => {
    const source = readFileSync(join(__dirname, "CardInspector.tsx"), "utf8");

    // The scan replaces the face in the body; header, close and operations stay.
    expect(source).toMatch(/showingScan && originalImage !== null \? \(\s*<img/);
    expect(source).toContain("onClick={() => setShowingScan((shown) => !shown)}");
    expect(source).toContain('aria-pressed={showingScan}');
    // The scan is offered after the operations, not above them.
    expect(source.indexOf('data-testid="ie-card-inspector-actions"'))
      .toBeLessThan(source.indexOf('data-testid="ie-card-inspector-original"'));
  });

  test("print mode falls back to the svg face when the card has no image", () => {
    const markup = render({mode: "print", face: {card: actionCard({image: undefined})}});

    expect(markup).toContain('data-face-mode="print"');
    expect(markup).toContain("<svg");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain('data-testid="ie-card-inspector-original"');
  });

  test("a situation preview prints under the operations, in the reader's language", () => {
    const markup = render({
      locale: "zh_CN",
      situation: {
        groups: [
          {
            key: "g0",
            label: null,
            decider: "UK",
            lines: [
              {key: "shanghai", text: "上海 — 英国 · 领土关键区"},
              {key: "guangzhou", text: "广州 — 清帝国"},
            ],
          },
        ],
        noTarget: false,
      },
    });

    expect(markup).toContain('data-testid="ie-card-situation"');
    expect(markup).toContain("这张牌将涉及");
    expect(markup).toContain("上海 — 英国 · 领土关键区");
    expect(markup).toContain("广州 — 清帝国");
    expect(markup).toContain("这一项由英国作答。");
    // It reads after the operations, not before them.
    expect(markup.indexOf('data-testid="ie-card-inspector-actions"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-card-situation"'));
  });

  test("a branch label and an empty target list are both printed", () => {
    const markup = render({
      situation: {
        groups: [{key: "g0", label: "Gain 1 stability", decider: null, lines: []}],
        noTarget: false,
      },
    });
    expect(markup).toContain("Gain 1 stability");

    const none = render({situation: {groups: [], noTarget: true}});
    expect(none).toContain('data-testid="ie-card-situation-none"');
    expect(none).toContain("No space or power qualifies right now");
  });

  test("no situation prop prints no block", () => {
    expect(render()).not.toContain('data-testid="ie-card-situation"');
    expect(render({situation: null})).not.toContain('data-testid="ie-card-situation"');
  });

  test("an effect preview prints after the targets block, with its own wording", () => {
    const markup = render({
      locale: "zh_CN",
      situation: {groups: [], noTarget: true},
      effect: {
        groups: [{key: "effect", label: null, decider: null, lines: [{key: "au", text: "奥匈 — 稳定 −1"}]}],
        noTarget: false,
      },
    });

    expect(markup).toContain('data-testid="ie-card-effect"');
    expect(markup).toContain("这张牌现在会带来的变化");
    expect(markup).toContain("奥匈 — 稳定 −1");
    expect(markup.indexOf('data-testid="ie-card-situation"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-card-effect"'));

    // Its "nothing happens" line is the effect's own, not the target block's.
    const none = render({effect: {groups: [], noTarget: true}});
    expect(none).toContain('data-testid="ie-card-effect-none"');
    expect(none).toContain("Played now, this event would have no effect.");
  });

  test("no effect prop prints no effect block", () => {
    expect(render()).not.toContain('data-testid="ie-card-effect"');
    expect(render({effect: null})).not.toContain('data-testid="ie-card-effect"');
  });

  test("a National Goal never offers the printed scan", () => {
    const markup = render({mode: "print", face: {goal: goalCard}, locale: "zh_CN"});

    expect(markup).toContain('data-face-mode="print"');
    expect(markup).toContain("<svg");
    expect(markup).not.toContain("<img");
    expect(markup).toContain("欧洲关键区");
    expect(markup).toContain("1 · 3 VP");
    expect(markup).toContain("关闭");
    expect(markup).not.toContain('data-testid="ie-card-inspector-original"');
  });

  test("a National Goal inspector prints its live standing", () => {
    const markup = render({face: {goal: goalCard}, goalProgress: "当前 5 · 第 1 名（现得 3 VP）"});

    expect(markup).toContain('data-testid="ie-card-inspector-goal-progress"');
    expect(markup).toContain("当前 5 · 第 1 名（现得 3 VP）");
  });

  // jsdom is not installed (Jest runs with `testEnvironment: "node"`), so the
  // trap's runtime behaviour cannot be exercised here; assert the wiring
  // statically: the ref is the shared trap's, active exactly while open, with
  // Escape routed to close.
  test("the dialog is wired to the shared focus trap", () => {
    const source = readFileSync(join(__dirname, "CardInspector.tsx"), "utf8");

    expect(source).toContain('import {useFocusTrap} from "./useFocusTrap"');
    expect(source).toMatch(/useFocusTrap<[^(]+>\(\{[^}]*active: open[^}]*onEscape: handleEscape[^}]*\}\)/);
    expect(source).toContain("ref={dialogRef}");
  });

  // The phone layout is CSS-only (UI.md §4): a whole-screen drawer covered the
  // map and the hand row, so the media query must keep the sheet capped and
  // scrollable instead of `height: 100%`. The style layer is read here because
  // Jest runs without a DOM.
  test("a phone shows the inspector as a bottom sheet, not a full-screen drawer", () => {
    const readStyle = (file: string): string =>
      readFileSync(join(__dirname, "styles", file), "utf8");
    const phone = readStyle("90-phone.css");
    const start = phone.indexOf(".ie-inspector {");
    expect(start).toBeGreaterThan(-1);
    const block = phone.slice(start, phone.indexOf("}", start));

    expect(block).toContain("max-height: 60dvh");
    expect(block).toContain("height: auto");
    expect(block).not.toContain("height: 100%");
    expect(block).toContain("border-radius: var(--ie-radius-md) var(--ie-radius-md) 0 0");
    expect(block).toContain("env(safe-area-inset-bottom");
    expect(block).toContain("overscroll-behavior: contain");
    // The sheet slides up from the bottom edge, which needs its own keyframes.
    expect(block).toContain("animation: ie-inspector-up");
    expect(readStyle("10-base.css")).toContain("@keyframes ie-inspector-up");
  });
});
