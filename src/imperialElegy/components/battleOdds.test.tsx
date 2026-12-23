/**
 * The battle panel's pre-roll table: it prices every printed CRT row from the
 * live DRMs and disappears once the dice are recorded.  Server-rendered (no
 * jsdom), like the other panel suites.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
    IEPanel: ({children, actions}: any) => React.createElement("section", null, actions, children),
  };
});

import {PendingPanel} from "./PendingPanel";
import type {PendingPanelProps} from "./PendingPanel";
import {ieT} from "./i18n";
import type {BattleState, ImperialElegyState} from "../types";

const battle = (over: Partial<BattleState> = {}): BattleState => ({
  kind: "land",
  attacker: "GE",
  defender: "FR",
  from: "berlin",
  to: "saxony",
  mainAttack: [],
  mainDefense: [],
  supportAttack: [],
  supportDefense: [],
  stage: "cards",
  supportSide: "attacker",
  attackerDrm: 0,
  defenderDrm: 0,
  attackerLosses: 0,
  defenderLosses: 0,
  decisive: false,
  notes: [],
  ...over,
});

const body = (locale: "en" | "zh_CN", G: ImperialElegyState): Omit<PendingPanelProps, "dock"> => ({
  G,
  pending: null,
  canDecide: false,
  pendingKind: null,
  pendingPrompt: "",
  optionLabel: (option) => option.label,
  canDecline: false,
  pendingSpaceTargets: [],
  viewer: "GE",
  locale,
  t: ieT(),
  jihadDecision: null,
  jihadReason: undefined,
  doAction: () => undefined,
  moves: {},
});

const state = (over: Partial<BattleState>): ImperialElegyState => ({
  spaces: {},
  units: {},
  powers: {},
  persistent: {},
  battle: battle(over),
} as never);

const panel = (locale: "en" | "zh_CN", over: Partial<BattleState> = {}): string =>
  renderToStaticMarkup(<PendingPanel {...body(locale, state(over))}/>);

describe("the battle panel's pre-roll odds", () => {
  test("the table lists the printed CRT rows with losses, winner and chance", () => {
    const html = panel("en");
    expect(html).toContain('data-testid="ie-battle-odds"');
    expect(html).toContain('data-testid="ie-battle-odds-row-4"');
    expect(html).toContain('data-testid="ie-battle-odds-row-0"');
    expect(html).toContain('data-testid="ie-battle-odds-summary"');
    expect(html).toContain("Before the dice");
    expect(html).toContain("0 / 2");
    expect(html).toContain("58%");
  });

  test("the table is bilingual", () => {
    const html = panel("zh_CN");
    expect(html).toContain("掷骰前");
    expect(html).toContain("攻损／守损");
    expect(html).toContain("攻方胜率");
  });

  test("once the dice are recorded the preview is gone", () => {
    expect(panel("en", {attackerRoll: 4, defenderRoll: 2})).not.toContain('data-testid="ie-battle-odds"');
  });

  test("a naval minefield still to roll says its hits are not in the column", () => {
    const html = panel("en", {kind: "naval", notes: ["minefield"]});
    expect(html).toContain('data-testid="ie-battle-odds-mines"');
    expect(html).toContain("19.4");
  });

  test("recorded mine hits are priced into the attacker column", () => {
    const html = panel("en", {kind: "naval", notes: ["minefield"], mines: 2, minesRolled: true});
    expect(html).toContain("already rolled: 2");
    // A no-mine window has nothing to warn about.
    expect(panel("en", {notes: ["minefield", "noMines"], minesRolled: true})).not.toContain('data-testid="ie-battle-odds-mines"');
  });

  test("a decisive row is marked as such", () => {
    const html = panel("en");
    expect(html).toContain('data-decisive="true"');
    expect(html).toContain("Attacker (dec.)");
  });
});
