/**
 * The Log tab's history control: a view carries only the newest entries, so an
 * online board offers to fetch the whole redacted log; a local (hotseat/solo)
 * board has no server copy and shows no control.  Static rendering only, like
 * the log's other suites.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

jest.mock("./imperial-elegy.css", () => ({}));
jest.mock("../../constant/i18n", () => ({
  __esModule: true,
  default: {use: () => undefined, getLocaleName: () => "en"},
}));

import {LogRegion} from "./BoardLayout";
import {ieStringsFor} from "./i18n";
import type {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";

const ctx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
  playerID: "0",
  numPlayers: 6,
} as any;

const game = (visible: number, total: number): ImperialElegyState => {
  const G = setupImperialElegy(ctx);
  G.log = [];
  for (let i = 0; i < visible; i += 1) {
    G.log.push({id: i + 1, turn: 1, phase: "prep", key: "note", args: {i}});
  }
  G.logCount = total;
  G.logOffset = total - visible;
  return G;
};

const render = (G: ImperialElegyState, props: Partial<React.ComponentProps<typeof LogRegion>> = {}) =>
  renderToStaticMarkup(
    <LogRegion G={G} locale="en" t={ieStringsFor("en")} playerID="0" online
      matchID="m1" {...props}/>,
  );

test("an online board with a truncated log offers the earlier history", () => {
  const html = render(game(200, 480));
  expect(html).toContain('data-testid="ie-log-load-earlier"');
  expect(html).toContain("480");
  expect(html).toContain("280 earlier");
});

test("a complete log hides the control", () => {
  expect(render(game(80, 80))).not.toContain('data-testid="ie-log-load-earlier"');
});

test("a local board hides the control even when the log is truncated", () => {
  expect(render(game(200, 480), {online: false})).not.toContain('data-testid="ie-log-load-earlier"');
});

test("a local board without a matchID hides the control", () => {
  expect(render(game(200, 480), {matchID: undefined})).not.toContain('data-testid="ie-log-load-earlier"');
});
