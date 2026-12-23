/**
 * The block's markup in both languages: a card chip, the provenance line and the
 * effect sentence, with no raw ids or placeholders leaking into the board.  Static
 * rendering only, like the log's own suite.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

jest.mock("./imperial-elegy.css", () => ({}));

import {RulesInForce} from "./RulesInForce";
import type {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const game = (scenario = "campaign"): ImperialElegyState => setupImperialElegy(testCtx, {scenario});

const render = (G: ImperialElegyState, locale: "en" | "zh_CN"): string =>
  renderToStaticMarkup(<RulesInForce G={G} locale={locale}/>);

test("nothing in force renders nothing at all", () => {
  expect(render(game(), "en")).toBe("");
});

test("a played event prints its card, provenance and effect in Chinese", () => {
  const G = game();
  G.persistent.berlinConference = true;
  G.log.push({id: 9, turn: 4, phase: "action", power: "GE", key: "cardPlayed", args: {card: "IE-A074", mode: "event"}});
  const html = render(G, "zh_CN");
  expect(html).toContain('data-testid="ie-inforce-events"');
  expect(html).toContain('data-testid="ie-inforce-event-berlinConference"');
  expect(html).toContain('data-testid="ie-inforce-card-IE-A074"');
  expect(html).toContain("柏林会议");
  expect(html).toContain("第 4 回合由德国打出");
  expect(html).toContain("非洲每名玩家 1 个影响标记的限制已解除");
  expect(html).not.toContain("undefined");
  expect(html).not.toContain("{{");
});

test("the English rendering says the same in English", () => {
  const G = game("s1880");
  const html = render(G, "en");
  expect(html).toContain("Rules still in force");
  expect(html).toContain("Set up by the scenario");
  expect(html).toContain("Meiji Restoration");
  // The Chinese titles must not leak into the English face.
  expect(html).not.toContain("明治维新");
});

test("the block is a fold, open by default, with its count in the summary", () => {
  const G = game("s1880");
  const html = render(G, "zh_CN");
  expect(html).toContain('<details class="ie-inforce-events" data-testid="ie-inforce-events" open="">');
  expect(html).toContain('data-testid="ie-inforce-summary"');
  expect(html).toContain("仍生效的永久事件");
  expect(html).toContain('class="ie-inforce-count"');
});

test("the block's chips do not reuse the log's test ids", () => {
  const G = game();
  G.persistent.machineGuns = true;
  const html = render(G, "zh_CN");
  expect(html).not.toContain("ie-log-card-");
});
