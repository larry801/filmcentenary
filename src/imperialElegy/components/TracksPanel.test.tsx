/**
 * The Alliance Track and the MPIT matrix, in the two places it is read: the
 * archive's Tracks page on a desktop and the sheet over the map on a phone. Static
 * markup only — the sheet's open/close chrome belongs to `MapPanel`, the rail's to
 * `TurnPanel`, and the rules that decide the boxes belong to `allianceTrack.test`.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEPanel: ({title, children, actions}: any) => React.createElement("section", null, React.createElement("h3", null, title), actions, children),
    IEBadge: ({children}: any) => React.createElement("span", null, children),
  };
});

import {TracksPanel} from "./TracksPanel";
import {setupImperialElegy} from "../engine/setup";
import {ieStringsFor} from "./i18n";
import type {ImperialElegyState, Power} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const freshGame = (): ImperialElegyState => setupImperialElegy(testCtx);

const render = (over: Partial<React.ComponentProps<typeof TracksPanel>> = {}): string => {
  const G = over.G ?? freshGame();
  return renderToStaticMarkup(
    <TracksPanel
      G={G}
      locale="zh_CN"
      t={ieStringsFor("zh_CN")}
      viewer={"GE" as Power}
      auFormed={false}
      onClose={() => undefined}
      mpit={{
        G,
        canAct: true,
        viewer: "GE" as Power,
        me: G.powers.GE,
        cpBudget: () => 3,
        canSpend: () => true,
        locale: "zh_CN",
        t: ieStringsFor("zh_CN"),
        doAction: () => undefined,
        moves: {},
      }}
      {...over}
    />,
  );
};

test("the five printed boxes are printed, west to east, with the chits on them", () => {
  const html = render();
  for (const box of ["taCommitted", "taAligned", "neutral", "teAligned", "teCommitted"]) {
    expect(html).toContain(`data-testid="ie-tracks-box-${box}"`);
  }
  for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"]) {
    expect(html).toContain(`data-testid="ie-tracks-chit-${power}"`);
  }
  // The placement matrix shares the one body: 18 buttons, no second copy of the
  // gate or the confirmation preference.
  expect(html.match(/data-testid="ie-mpit-place-/g) ?? []).toHaveLength(18);
  // A sheet prints its own close chip; the rail page is a body under the archive's
  // tab strip and draws no header of its own.
  expect(html).toContain('data-testid="ie-tracks-close"');
  const rail = render({onClose: undefined});
  expect(rail).not.toContain('data-testid="ie-tracks-close"');
  expect(rail).not.toContain("ie-tracks-head");
  // The body is otherwise the same: the rail loses chrome, never content.
  expect(rail.match(/data-testid="ie-mpit-place-/g) ?? []).toHaveLength(18);
  expect(rail).toContain('data-testid="ie-tracks-box-neutral"');
});

test("the printed track leads: it comes before the matrix and names each box", () => {
  const html = render();
  const alliance = html.indexOf('data-testid="ie-tracks-alliance"');
  const matrix = html.indexOf('data-testid="ie-tracks-mpit"');
  expect(alliance).toBeGreaterThan(-1);
  expect(alliance).toBeLessThan(matrix);
  // The five printed boxes carry their printed words, not the code ids.
  for (const text of ["同盟国", "中立", "协约国", "承诺", "倾向"]) {
    expect(html).toContain(text);
  }
  // Every chit is its own counter face: initials visible, the seat name for a
  // screen reader.
  expect(html).toMatch(/data-testid="ie-tracks-chit-GE"[^>]*>.*GE/s);
  expect(html).toContain("德国");
});

test("a spectator and an off-phase seat read the matrix, never place", () => {
  const G = freshGame();
  const locked = render({
    G,
    viewer: null,
    mpit: {
      G, canAct: false, viewer: null, me: null, cpBudget: () => 0, canSpend: () => false,
      locale: "zh_CN", t: ieStringsFor("zh_CN"), doAction: () => undefined, moves: {},
    },
  });
  expect(locked).toContain('data-testid="ie-mpit-locked"');
  expect(locked).not.toContain('data-testid="ie-mpit-place-');
  expect(locked.match(/class="ie-mpit-cell/g) ?? []).toHaveLength(6);
});

test("the outbreak replaces the boxes with the two rosters", () => {
  const G = freshGame();
  G.gw = {
    active: true, turn: 2, order: ["GE", "UK", "FR", "AU", "RU", "OT"],
    belligerents: ["GE", "FR"], neutrals: ["OT"], te: ["GE"], ta: ["FR"],
    usIn: false, italyIn: false, usStability: 0, usManpower: 0, usBudget: 0,
    italyStability: 0, italyManpower: 0, italyBudget: 0, trenches: {},
    lastColonialWar: {africa: "te", asia: "ta"}, victor: null,
    outbreakDone: true, nationalWillDone: false, bonusImpulses: [], combatCardsInFront: [],
  };
  const html = render({G});
  expect(html).not.toContain('data-testid="ie-tracks-box-');
  for (const side of ["te", "ta", "neutral"]) {
    expect(html).toContain(`data-testid="ie-tracks-roster-${side}"`);
  }
});
