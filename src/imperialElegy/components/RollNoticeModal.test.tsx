/**
 * The four bought-or-lost rolls raise this dialog: AU's Expand Citizenship,
 * God Save the Tsar's railroad, the Italy–Ottoman war and GW #2's Italy entry.
 * It is a dismissible report — a close control, a "Got it" foot and no focus
 * trap — and it prints the entry's own sentence plus the die and its threshold.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {RollNoticeModal} from "./RollNoticeModal";
import {GOD_SAVE_TSRR_KEY, type RollLogEntry} from "./rollNotice";

const entry = (over: Partial<RollLogEntry>): RollLogEntry => ({
  id: 41, key: "auCitizenshipRoll", power: "AU",
  args: {nationality: "Hungarians", roll: 4, needed: 3, success: true},
  ...over,
});

const render = (over: Partial<RollLogEntry>, locale: "en" | "zh_CN" = "zh_CN"): string =>
  renderToStaticMarkup(React.createElement(RollNoticeModal, {
    entry: entry(over),
    locale,
    onClose: () => undefined,
  }));

describe("the roll result dialog", () => {
  test("is dismissible and prints the entry's sentence with its figures", () => {
    const html = render({});
    expect(html).toContain('data-testid="ie-roll-modal"');
    expect(html).toContain('data-testid="ie-roll-backdrop"');
    expect(html).toContain('data-dismissible="true"');
    expect(html).toContain('data-testid="ie-roll-close"');
    expect(html).toContain('data-testid="ie-roll-dismiss"');
    expect(html).toContain("扩大公民权");
    expect(html).toContain("奥匈帝国为匈牙利争取完整公民权掷出 4（需要 3）：成功。");
    expect(html).toMatch(/ie-roll-auCitizenshipRoll/);
    expect(html).toContain("骰点");
    expect(html).toContain("民族");
    expect(html).toContain("匈牙利");
    expect(html).toContain("取得完整公民权");
  });

  test("a failed attempt says so", () => {
    const html = render({args: {nationality: "Czechs", roll: 1, needed: 5, success: false}});
    expect(html).toContain("尝试失败");
    expect(html).toContain("捷克");
  });

  test("God Save the Tsar reports whether the railroad was completed", () => {
    expect(render({key: GOD_SAVE_TSRR_KEY, args: {roll: 2, complete: false}})).toContain("铁路未建成");
    expect(render({key: GOD_SAVE_TSRR_KEY, args: {roll: 4, complete: true}})).toContain("铁路建成");
  });

  test("the Italy–Ottoman war prints the modified roll and its DRM", () => {
    const html = render({key: "italyOttomanWar", args: {result: "won", roll: 5, drm: 1, base: "tunisia", territory: "tunisia"}});
    expect(html).toContain("意大利—奥斯曼战争");
    expect(html).toContain("意大利获胜");
    expect(html).toContain("修正后骰值");
  });

  test("GW #2's Italy entry prints the die and whether Italy joined", () => {
    const html = render({key: "gwMajorEntry", args: {major: "IT", roll: 3, box: "neutral", entered: false}});
    expect(html).toContain("意大利参战");
    expect(html).toContain("意大利未参战");
  });

  test("prints the English copy for an English reader", () => {
    const html = render({}, "en");
    expect(html).toContain("Expanded citizenship");
    expect(html).toContain("Austria-Hungary rolled 4 (needed 3) to grant the Hungarians full citizenship: success.");
  });
});
