/**
 * 12.11 — the pacification result dialog shows the dice and arithmetic of a
 * normal attempt, and labels a bot seat's automatic success (B1) as such
 * instead of showing the placeholder dice pair as if it had been rolled.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {PacificationReport} from "../types";
import {PacificationResultModal} from "./PacificationResultModal";
import {ieT} from "./i18n";

const report = (over: Partial<PacificationReport> = {}): PacificationReport => ({
  id: "pacification-3-42",
  power: "FR",
  space: "algeria",
  cost: 1,
  dice: [3, 5],
  markerBefore: 0,
  navalBonus: 1,
  unitReasons: ["Zouaves: +1 pacification DRM"],
  total: 10,
  target: 10,
  success: true,
  gainedControl: false,
  markerAfter: null,
  keyChanges: [],
  ...over,
});

const render = (over: Partial<PacificationReport> = {}): string =>
  renderToStaticMarkup(React.createElement(PacificationResultModal, {
    report: report(over),
    locale: "zh_CN",
    t: ieT(),
    auFormed: true,
    onClose: () => undefined,
  }));

describe("the pacification result dialog", () => {
  test("shows the rolled dice and arithmetic for a normal attempt", () => {
    const html = render();
    expect(html).toContain("掷骰 3 + 5 · 目标值 10+");
    expect(html).toContain("骰点合计 + 修正");
    expect(html).toContain("8 + 2 = 10 ≥ 10");
  });

  test("an automatic bot success says so instead of showing placeholder dice", () => {
    const html = render({
      automatic: true,
      dice: [6, 6],
      markerBefore: 1,
      navalBonus: 0,
      unitReasons: [],
      total: 12,
      success: true,
    });
    expect(html).toContain("自动成功（机器人席位）——无需掷骰 · 目标值 10+");
    expect(html).not.toContain("6 + 6");
    expect(html).not.toContain("12 +");
    expect(html).not.toContain("骰点合计 + 修正");
    expect(html).toContain("绥靖成功");
  });
});
