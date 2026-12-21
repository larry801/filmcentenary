import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

import {PlayerMat, stabilityNote, trackRanges} from "./PlayerMat";
import {ImperialElegyState, Power} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {ieT} from "./i18n";
import {POWER_DEFS} from "../constant/powers";
import {cardsToDraw} from "../engine/rules";
import {reserveAllowance} from "../engine/economy";
import {placeUnit} from "../engine/effects";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const game = (): ImperialElegyState => setupImperialElegy(testCtx);

const render = (G: ImperialElegyState, viewer: Power | null = "GE"): string =>
  renderToStaticMarkup(
    <PlayerMat
      G={G}
      viewer={viewer}
      me={viewer === null ? null : G.powers[viewer]}
      active="GE"
      locale="zh_CN"
      t={ieT()}
    />,
  );

test("the mat prints the player display's numbers and slots", () => {
  const G = game();
  const me = G.powers.GE;
  const html = render(G);

  expect(html).toContain('data-testid="ie-mat"');
  expect(html).toContain('data-power="GE"');
  expect(html).toContain('data-active="true"');
  expect(html).toContain('data-testid="ie-mat-stability"');
  expect(html).toContain('data-testid="ie-mat-manpower"');
  expect(html).toContain('data-testid="ie-mat-industry"');
  expect(html).toContain('data-testid="ie-mat-keys"');
  expect(html).toContain('data-testid="ie-mat-colonial"');
  expect(html).toContain(`>${me.stability}<`);
  expect(html).toContain(`>${me.industry}<`);
  expect(html).toContain(`data-testid="ie-mat-reserves"`);
  expect(html).toContain('data-testid="ie-mat-industry-card"');
  expect(html).toContain('data-testid="ie-mat-cp-chain"');
  expect(html).toContain("0/2");
  expect(html).toContain('data-testid="ie-mat-display"');
  expect(html).toContain("印刷面板");
  // One printed-display entry only: the feature band no longer repeats it.
  expect(html.split('data-testid="ie-mat-display"').length - 1).toBe(1);
  expect(html).not.toContain("ie-features-display");
});

test("a reminder card in front of the player is shown in the personal slots", () => {
  const G = game();
  G.powers.GE.reminders = ["IE-A082"];
  const html = render(G);
  expect(html).toContain('data-testid="ie-mat-reminders"');
  expect(html).toContain("威廉二世");
});

test("held National Goals show their live ranked standing on the mat", () => {
  const G = game();
  for (const [power, stability] of [["GE", 5], ["UK", 4], ["FR", 3], ["AU", 2], ["RU", 1], ["OT", 0]] as const) {
    G.powers[power].stability = stability;
  }
  G.powers.GE.goals = ["NG-04"];
  const html = render(G);
  const goal = html.slice(html.indexOf('data-testid="ie-mat-goal-NG-04"'));
  expect(goal.slice(0, goal.indexOf("</span></span>") + 1)).toContain("稳定");
  expect(goal).toContain("当前 5 · 第 1 名（现得 3 VP）");
});

test("the mat prints the printed power-projection track and its sources", () => {
  const G = game();
  const html = render(G, "UK");
  expect(html).toContain('data-testid="ie-mat-projection"');
  expect(html).toContain('data-testid="ie-mat-projection-source"');
  expect(html).toContain('data-testid="ie-mat-projection-standing"');
  expect(html).toContain("力量投射");
  // The printed chart's +1 Industrialization DRM for leading the track.
  expect(html).toContain("工业化 +1 DRM");
  expect(html).toContain("北大西洋");
});

test("the reserve limit is the engine's Reserve Armies holding box", () => {
  const G = game();
  const html = render(G);
  // 7.3: the lower of manpower or industry, not the industry level alone.
  expect(html).toContain(`<dt>预备军</dt><dd>${G.powers.GE.reserves.length}/${reserveAllowance(G, "GE")}</dd>`);
  expect(html).toContain("人力与工业中较低者");
});

test("the reserve figure splits its box counters into full and reduced", () => {
  const G = game();
  G.powers.GE.reserves = [];
  const full = placeUnit(G, "GE", "reserveArmy", null, 2);
  const reduced = placeUnit(G, "GE", "reserveArmy", null, 1);
  G.powers.GE.reserves.push(full.id, reduced.id);
  const html = render(G);
  // The printed count stays the headline; the summary is a sibling, not inside dd.
  expect(html).toContain(`<dt>预备军</dt><dd>2/${reserveAllowance(G, "GE")}</dd>`);
  expect(html).toContain('data-figure="reserves" data-full="1" data-reduced="1"');
  expect(html).toContain('data-testid="ie-mat-reserve-strength"');
  expect(html).toContain('data-testid="ie-mat-reserves-strength"');
  expect(html).toContain("满编 1 · 减员 1");
});

test("the scan layer holds the headline figures and the tracks fold underneath", () => {
  const html = render(game());
  // One overview, one folded detail; no duplicate chip row or popover, and no
  // empty collapse toggle in the panel.
  expect(html).toContain('data-testid="ie-mat-overview"');
  expect(html).toContain('data-testid="ie-mat-details"');
  expect(html).not.toContain('data-testid="ie-mat-chips"');
  expect(html).not.toContain('data-testid="ie-mat-popover"');
  expect(html).not.toContain('data-testid="ie-mat-toggle"');
  expect(html).toContain('data-testid="ie-mat-figures"');
  const figures = (html.match(/class="ie-mat-figure"/g) ?? []).length;
  expect(figures).toBeGreaterThanOrEqual(6);
  expect(html).toContain('data-figure="vp"');
  expect(html).toContain('data-figure="stability"');
  expect(html).toContain('data-figure="manpower"');
  expect(html).toContain('data-figure="industry"');
});

test("the Austrian mat prints the eight nationalities with rights and citizenship", () => {
  const G = game();
  G.powers.AU.rights = ["Italians"];
  G.powers.AU.citizenship = ["Italians"];
  const html = render(G, "AU");
  expect(html).toContain('data-testid="ie-mat-au-nationalities"');
  // 33.4.1 prints Italians with both states; Czechs have neither.
  expect(html).toContain('data-nationality="Italians" data-state="citizen"');
  expect(html).toContain('data-nationality="Czechs" data-state="none"');
  // The state is spelled out in the UI language, not left in the log only.
  expect(html).toContain("意大利");
  expect(html).toContain("完整公民权");
  expect(html).toContain("权利");
  expect(render(G, "GE")).not.toContain('data-testid="ie-mat-au-nationalities"');
});

test("no mat is rendered for a spectator", () => {
  expect(render(game(), null)).toBe("");
});

test("each mat string is Chinese in the zh_CN UI", () => {
  const html = render(game());
  // `ieT("zh_CN").stability` is 稳定, not the longer 稳定度.
  for (const text of ["稳定", "人力", "工业", "预备军", "工业牌", "CP 链", "印刷面板"]) {
    expect(html).toContain(text);
  }
  // The figures print the label in its own element, not just somewhere in the markup.
  for (const label of ["稳定", "人力", "工业", "预备军"]) {
    expect(html).toContain(`<span class="ie-mat-figure-label">${label}</span>`);
  }
});

// The printed display: every track box and every value under it.

/** The boxes of one track, read back from the markup as their printed labels. */
const boxesOf = (html: string, testId: string): string[] => {
  const block = html.split(`data-testid="${testId}"`)[1] ?? "";
  const body = block.split("</div>")[0];
  const found = [...body.matchAll(/class="ie-mat-track-box" data-index="\d+" data-current="(?:true|false)" title="[^"]*"><b>([^<]+)<\/b>/g)];
  return found.map((match) => match[1]);
};

test("the industry track prints one box per level, with the cards under it", () => {
  const G = game();
  const geo = POWER_DEFS.GE;
  const html = render(G);

  // GE is the only display with an Industry box 7.
  expect(boxesOf(html, "ie-mat-industry-boxes")).toEqual(geo.industryCards.map((_, i) => String(i)));

  // "3 cards / 4 cards / 5 cards" — the printed card counts, banded.
  expect(html).toContain('data-testid="ie-mat-industry-ranges"');
  for (const cards of new Set(geo.industryCards)) {
    expect(html).toContain(`${cards} 张卡`);
  }
  // 0-2 grants 3 cards on the German display.
  expect(html).toContain("0–2: 3 张卡");
  expect(html).toContain("3–5: 4 张卡");
});

test("the industry hint prints the End Phase industrialization target", () => {
  const html = render(game());
  // "End Phase: a roll ≥ 5 successfully industrializes".
  expect(html).toContain('data-testid="ie-mat-industry-hint"');
  expect(html).toContain("结束阶段：骰＋CP≥5");
});

test("the stability track prints the VP, BM and card of each box", () => {
  const G = game();
  const html = render(G);
  const stability = boxesOf(html, "ie-mat-stability-boxes");
  expect(stability).toEqual(POWER_DEFS.GE.stability.map((_, i) => String(i)));
  // Boxes 0 and 1 print a boxed "-1 card" and box 6 a boxed "+1 card": the printed
  // boxed value is a plus/minus card marker (10.2/10.3), not an absolute hand size.
  const zero = stabilityNote(POWER_DEFS.GE.stability[0], (n, signed) => `${signed && n > 0 ? "+" : ""}${n} card${Math.abs(n) === 1 ? "" : "s"}`);
  expect(zero).toBe("-2 VP · -2 BM · -1 card");
  const six = stabilityNote(POWER_DEFS.GE.stability[6], (n, signed) => `${signed && n > 0 ? "+" : ""}${n} card${Math.abs(n) === 1 ? "" : "s"}`);
  expect(six).toBe("+1 card");
  expect(html).toContain('data-testid="ie-mat-stability-effect"');
  expect(html).toContain("当前 3");
});

test("the key track prints an MP under each box and stops at AUTO VICTORY", () => {
  const G = game();
  const html = render(G);
  const keys = boxesOf(html, "ie-mat-keys-boxes");
  // GE prints boxes 0-14 plus the AUTO VICTORY box 15.
  expect(keys).toHaveLength(POWER_DEFS.GE.keyManpower.length + 1);
  expect(keys[keys.length - 1]).toBe("15");
  // The manpower ladder is grouped the way the display prints it.
  expect(trackRanges(POWER_DEFS.GE.keyManpower)).toEqual([
    {from: 0, to: 2, value: 1},
    {from: 3, to: 5, value: 2},
    {from: 6, to: 8, value: 3},
    {from: 9, to: 11, value: 4},
    {from: 12, to: 14, value: 5},
  ]);
  expect(html).toContain("0–2: MP 1");
  expect(html).toContain("MP＝人力");
  // The panel prints the auto-victory threshold as a figure ("5/15"), not only as
  // the AUTO VICTORY box on the track.
  expect(html).toContain('data-testid="ie-mat-autowin-keys"');
  expect(html).toContain(`自动胜利门槛 领土关键区 ${G.powers.GE.territorialKeys}/15`);
});

test("the UK prints its Colonial Keys track with the open-ended 17+ box", () => {
  const G = game();
  const html = render(G, "UK");
  expect(html).toContain('data-testid="ie-mat-colonial"');
  const colonial = boxesOf(html, "ie-mat-secondary-boxes");
  // 18 printed boxes, the last one "17+".
  expect(colonial).toHaveLength(POWER_DEFS.UK.secondaryKeyManpower!.length);
  expect(colonial[colonial.length - 1]).toBe("17+");
  // The colonial MP ladder is printed as MP values, not cards.
  expect(html).toContain('data-testid="ie-mat-secondary-ranges"');
  expect(html).toContain("MP 4");
  // The UK's holding box refuses reserves outright.
  expect(html).toContain("职业陆军：不能持有预备军");
});

test("the Ottomans print Arab keys with AMP, and the industrialize target of 6", () => {
  const html = render(game(), "OT");
  expect(html).toContain('data-testid="ie-mat-arab-keys"');
  const arab = boxesOf(html, "ie-mat-secondary-boxes");
  expect(arab).toEqual(POWER_DEFS.OT.secondaryKeyManpower!.map((_, i) => String(i)));
  expect(html).toContain("AMP 2");
  // 33.6 Europeanization: the Ottomans need a 6, not a 5.
  expect(html).toContain("结束阶段：骰＋CP≥6");
});

test("the draw figure is the engine's 10.2 count, not the industry column", () => {
  const G = game();
  const html = render(G);
  const draw = cardsToDraw(G, "GE");
  expect(html).toContain('data-testid="ie-mat-draw"');
  // The overview prints the engine's count; the detail card names its inputs.
  expect(html).toContain(`<dt>抽牌</dt><dd>${draw} 张卡</dd>`);
});

test("the national rules live once, in the feature band", () => {
  const html = render(game());
  expect(html).not.toContain('data-testid="ie-mat-characteristics"');
  expect(html).toContain('data-testid="ie-feature-rules"');
  expect(html).toContain("运动战");
});

test("a blockade caps the industry track at the current maximum", () => {
  const G = game();
  G.powers.GE.maxIndustry = 4;
  const html = render(G);
  // The printed maximum is 7; the blockade ceiling stops the track at 4.
  expect(boxesOf(html, "ie-mat-industry-boxes")).toEqual(["0", "1", "2", "3", "4"]);
  expect(html).toContain("工业 1");
});

test("only the displays that print a secondary manpower track show one", () => {
  // `ensureStateDefaults` fills `secondaryManpower`/`arabKeys` on every power, but
  // only the UK and OT displays print those ladders; a German mat must not claim "2/0".
  const G = game();
  const german = render(G, "GE");
  expect(german).not.toContain("<dt>人力</dt><dd>2/0</dd>");
  expect(german).toContain(`<dt>人力</dt><dd>${G.powers.GE.manpower}</dd>`);
  expect(german).not.toContain("阿拉伯关键区");
  expect(german).toContain("<dt>殖民地关键区</dt><dd>");

  const british = render(G, "UK");
  expect(british).toContain("<dt>人力</dt><dd>3/1</dd>");
  expect(british).toContain("<dt>殖民地关键区</dt><dd>7</dd>");

  const ottoman = render(G, "OT");
  expect(ottoman).toContain("<dt>人力</dt><dd>3/1</dd>");
  expect(ottoman).toContain("<dt>阿拉伯关键区</dt><dd>5</dd>");
});

test("12.2: the caller's off-map recruit node sits beside the reserve figure", () => {
  const G = game();
  const html = renderToStaticMarkup(
    <PlayerMat
      G={G} viewer="GE" me={G.powers.GE} active="GE" locale="zh_CN" t={ieT()}
      reserveAction={<button data-testid="fake-reserve-button">征募预备军</button>}
    />,
  );
  expect(html).toContain('data-testid="ie-mat-reserve-action"');
  expect(html).toContain('data-testid="fake-reserve-button"');
  // Without the node the slot is absent, so the standalone page keeps its old markup.
  expect(render(G)).not.toContain('data-testid="ie-mat-reserve-action"');
});
