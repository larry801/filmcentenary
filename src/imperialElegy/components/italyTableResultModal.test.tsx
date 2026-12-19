/**
 * 22.1/22.3.1 — the Italy-table result dialog gives the narrative rows a board
 * visual: the raw die, the DRM, the modified result and the printed text.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {ItalyTableReport} from "../types";
import {ItalyTableResultModal} from "./ItalyTableResultModal";
import {ieT} from "./i18n";

const report = (over: Partial<ItalyTableReport> = {}): ItalyTableReport => ({
  id: "minor:3:42",
  power: "GE",
  table: "minor",
  roll: 4,
  drm: 0,
  total: 4,
  resultEn: "Internal Italian War — the chosen Italian state gains 1 army, 1 squadron and a free neighbouring key",
  resultZh: "意大利内战 —— 被选中的意大利国家获得 1 个军团、1 个分舰队及一个自由邻接关键区",
  turn: 3,
  ...over,
});

const render = (over: Partial<ItalyTableReport> = {}, open = true): string =>
  renderToStaticMarkup(React.createElement(ItalyTableResultModal, {
    report: report(over),
    open,
    locale: "zh_CN",
    t: ieT(),
    onClose: () => undefined,
  }));

describe("the Italy-table result dialog", () => {
  test("is a dismissible dialog with the printed result", () => {
    const html = render();
    expect(html).toContain('data-testid="ie-italy-table-modal"');
    expect(html).toContain('data-testid="ie-italy-table-backdrop"');
    expect(html).toContain('data-dismissible="true"');
    expect(html).toContain('data-testid="ie-italy-table-close"');
    expect(html).toContain('data-testid="ie-italy-table-dismiss"');
    expect(html).toContain("意大利小国表");
    expect(html).toContain("德国");
    expect(html).toContain("意大利内战");
  });

  test("states the raw roll, DRM, modified result and turn", () => {
    const html = render({roll: 1, drm: -2, total: -1});
    expect(html).toMatch(/ie-italy-table-roll[^>]*>1</);
    expect(html).toMatch(/ie-italy-table-drm[^>]*>-2</);
    expect(html).toMatch(/ie-italy-table-total[^>]*>-1</);
    expect(html).toMatch(/ie-italy-table-turn[^>]*>T3</);
  });

  test("marks the dominator's automatic −2 DRM as an engine default", () => {
    const html = render({roll: 1, drm: -2, total: -1, engineDefault: true});
    expect(html).toContain('data-testid="ie-italy-table-engine-default"');
    expect(html).toContain("引擎默认");
    expect(html).toContain("22.1");
  });

  test("a dominator who chose the −2 DRM keeps the note off", () => {
    const html = render({roll: 1, drm: -2, total: -1, engineDefault: false});
    expect(html).not.toContain('data-testid="ie-italy-table-engine-default"');
  });

  test("does not mark a normal DRM as an engine default", () => {
    expect(render({drm: 0})).not.toContain("ie-italy-table-engine-default");
  });

  test("names the Kingdom table and its row", () => {
    const html = render({table: "kingdom", resultZh: "国王犹豫不决 —— 意大利在 MPIT 上获得 2 点中立影响力"});
    expect(html).toContain("意大利王国表");
    expect(html).toContain("国王犹豫不决");
  });

  test("renders nothing when closed", () => {
    expect(render({}, false)).toBe("");
  });
});
