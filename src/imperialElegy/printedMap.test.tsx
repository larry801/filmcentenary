/**
 * The live map is drawn in the printed sheet's language: paper counters,
 * national flags and nameplates.  This suite pins that layer without a DOM.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";
import {IEMap} from "./components/map";
import {setupImperialElegy} from "./engine/setup";

const ctx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const render = (locale: "en" | "zh_CN" = "zh_CN", selected: string | null = null): string => renderToStaticMarkup(
  <IEMap G={setupImperialElegy(ctx)} selected={selected} onSelect={() => {}} locale={locale}/>,
);

test("the live map prints flags on every controlled counter", () => {
  const html = render();
  expect(html).toContain('data-testid="ie-map"');
  expect(html).toContain('data-flag="GE"');
  expect(html).toContain('data-flag="UK"');
  expect(html).toContain('data-flag="FR"');
  expect((html.match(/data-flag="/g) ?? []).length).toBeGreaterThan(100);
});

test("campaign chits show influence without control and minor control alongside diplomacy", () => {
  const html = render();
  expect(html).toContain('data-testid="ie-counter-west-africa-influence" data-owner="FR"');
  expect(html).toContain('aria-label="影响力 · 法国"');
  expect(html).toContain('/imperial-elegy/counters/FR-Influence.png');
  expect(html).not.toContain('data-testid="ie-counter-west-africa-control"');
  expect(html).toContain('data-testid="ie-counter-belgium-control" data-owner="Belgium"');
  expect(html).toContain('data-testid="ie-counter-belgium-diplomacy" data-owner="UK"');
  expect(html).toContain('data-testid="ie-counter-algeria-pacification"');
  expect(html).toContain('aria-label="绥靖 · 0"');
  expect(html).toContain('aria-label="要塞 · 法国 · 1"');
});

test("a takeover changes the live control face and keeps the wartime occupier separate", () => {
  const game = setupImperialElegy(ctx);
  game.spaces.berlin.control = "FR";
  game.spaces.berlin.occupiedBy = "RU";
  const html = renderToStaticMarkup(<IEMap G={game} selected="berlin" onSelect={() => {}} locale="en"/>);
  expect(html).toContain('data-testid="ie-counter-berlin-control" data-owner="FR" role="img" aria-label="Control · France"');
  expect(html).toContain('data-testid="ie-counter-berlin-occupied" data-owner="RU" role="img" aria-label="Occupied · Russia"');
  expect(html).toContain('/imperial-elegy/counters/RU-Occupied.png');
  expect(html).toContain('data-testid="ie-token-berlin-0"');
});

test.each([
  ["belgium", "Belgium", "minorArmy", "false", "BEL"],
  ["saxony", "Saxony", "minorArmy", "true", "SAX"],
  ["denmark", "Denmark", "squadron", "true", "DEN"],
] as const)("the campaign shows the minor counter in %s", (space, owner, kind, reduced, mark) => {
  const token = render("zh_CN", space).match(new RegExp(`<svg [^>]*data-testid="ie-token-${space}-0".*?</svg>`))?.[0];
  expect(token).toContain(`data-power="${owner}"`);
  expect(token).toContain(`data-kind="${kind}"`);
  expect(token).toContain(`data-reduced="${reduced}"`);
  expect(token).toContain(`>${mark}</text>`);
});

test("the live map uses printed nameplates instead of free-floating labels", () => {
  const html = render("zh_CN", "malta");
  expect((html.match(/data-testid="ie-printed-nameplate"/g) ?? []).length).toBeGreaterThan(8);
  expect(html).toContain("马耳他");
  // The nameplate is a quiet paper caption: tokens for paper and ink, no
  // shadow plate, no 2.2 px printed outline.
  expect(html).toContain('fill="var(--ie-panel)"');
  expect(html).not.toContain("rgba(44,36,26,.22)");
});

test("naval boxes are plates, one per printed box", () => {
  const html = render();
  expect((html.match(/data-testid="ie-naval-plate"/g) ?? []).length).toBe(9);
});

test("the printed map still renders in English", () => {
  const html = render("en", "malta");
  // The interactive map keeps proper case; only the printed sheet sets caps.
  expect(html).toContain("Malta");
  expect(html).not.toMatch(/Malta\s*·/);
});
