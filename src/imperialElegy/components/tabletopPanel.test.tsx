/**
 * Tabletop correction panel — static render contract.
 *
 * Jest runs without jsdom, so the click path is covered by the engine suite
 * (`tabletop.test.ts`); here we pin the dialog the browser receives: it is
 * mounted only when open and seated, and every correction section exposes the
 * test ids the browser suites and the board rely on.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {TabletopPanel} from "./TabletopPanel";
import {setupImperialElegy} from "../engine/setup";
import {ImperialElegyState} from "../types";
import {Ctx} from "boardgame.io";

const G = (): ImperialElegyState => {
  const ctx = {
    playerID: "0",
    random: {Die: () => 1},
    events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}, endTurn: () => {}},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
  const state = setupImperialElegy(ctx, {tabletop: true, bots: ["OT"]});
  state.phase = "action";
  return state;
};

const html = (props: Partial<React.ComponentProps<typeof TabletopPanel>> = {}): string =>
  renderToStaticMarkup(
    <TabletopPanel
      G={G()}
      moves={{}}
      viewer="GE"
      locale="zh_CN"
      open
      onClose={() => undefined}
      doAction={() => undefined}
      {...props}
    />,
  );

test("renders a dismissible correction dialog with the five sections", () => {
  const markup = html();
  expect(markup).toContain('data-testid="ie-tabletop"');
  expect(markup).toContain('aria-modal="true"');
  expect(markup).toContain('data-testid="ie-tabletop-intro"');
  for (const tab of ["power", "space", "unit", "card", "marker"]) {
    expect(markup).toContain(`data-testid="ie-tabletop-tab-${tab}"`);
  }
  // The first section is in front; the others mount on demand.
  expect(markup).toContain('data-testid="ie-tabletop-power"');
  expect(markup).toContain('data-testid="ie-tabletop-power-target"');
  expect(markup).toContain('data-testid="ie-tabletop-power-apply"');
});

test("a closed panel renders nothing", () => {
  expect(html({open: false})).toBe("");
});

test("a spectator gets no panel", () => {
  expect(html({viewer: null})).toBe("");
});

test("the English face carries the same anchors", () => {
  const markup = html({locale: "en"});
  expect(markup).toContain("Tabletop corrections");
  expect(markup).toContain('data-testid="ie-tabletop-tab-unit"');
});
