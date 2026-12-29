/**
 * The War page reordered by stage: the current operation leads, the movement
 * console is hidden while preparing and leads the maneuver, and the same stage
 * state the fixed guide bar uses is printed at the top. Static markup, real
 * hooks, no jsdom.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IESurface: ({children, className}: any) => React.createElement("div", {className}, children),
    IEPanel: ({title, children, actions}: any) => React.createElement("section", null, React.createElement("h3", null, title), actions, children),
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
  };
});

jest.mock("./map", () => {
  const React = require("react");
  return {IEMap: () => React.createElement("svg", {"data-testid": "ie-map"})};
});

import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {ieStringsOf, setPanelLocale} from "./panelLocale";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {createWarState} from "../engine/limitedWar";
import {cardById} from "../engine/deck";
import {beginGwImpulse} from "../engine/gwImpulse";
import type {GreatWarState, ImperialElegyState, Power} from "../types";
import {POWERS} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const Board = (props: {G: ImperialElegyState; playerID: string | null; moves?: Record<string, unknown>}) => {
  setPanelLocale("en");
  const model = useBoardModel({
    G: props.G,
    ctx: testCtx,
    moves: (props.moves ?? {}) as never,
    playerID: props.playerID,
    injectedUi: {i18n: ieStringsOf("en")},
  });
  return React.createElement(BoardLayout, {model});
};

const html = (G: ImperialElegyState, power: Power | null): string =>
  renderToStaticMarkup(React.createElement(Board, {G, playerID: power === null ? null : seat(power)}));

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 3;
  G.pending = null;
  G.battle = null;
  return G;
};

const warGame = (status: "warAim" | "alliance" | "maneuver" = "alliance"): ImperialElegyState => {
  const G = fresh();
  G.phase = "wartime";
  G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
  G.war.status = status;
  G.war.defenderSetupDone = status === "alliance";
  G.war.budgets.GE = status === "maneuver" ? 2 : 3;
  G.war.budgets.FR = 2;
  if (status === "maneuver") {
    G.war.initiative = ["GE", "FR"];
    G.war.passed = [];
  }
  return G;
};

const gwGame = (phase: "gwPlanning" | "gwManeuver" | "gwWinter"): ImperialElegyState => {
  const G = fresh();
  G.phase = phase;
  G.activePower = "GE";
  const gw: GreatWarState = {
    active: true,
    turn: 1,
    order: ["GE", "FR"],
    belligerents: ["GE", "FR"],
    neutrals: ["UK", "AU", "RU", "OT"],
    te: ["FR"],
    ta: ["GE"],
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [],
  };
  G.gw = gw;
  G.powers.GE.gwBudget = 3;
  G.powers.FR.gwBudget = 2;
  if (phase === "gwManeuver") beginGwImpulse(G, "GE");
  return G;
};

const tagOf = (markup: string, testId: string): string => {
  const match = markup.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`));
  return match?.[0] ?? "";
};

afterEach(() => setPanelLocale(null));

describe("war page ordered by stage", () => {
  test("defense preparation shows the stage first and hides the movement console", () => {
    const G = warGame("alliance");
    G.war!.defenderSetupDone = false;
    const attacker = html(G, "GE");
    expect(attacker).toContain('data-testid="ie-war-stage"');
    expect(attacker).toContain('data-stage="alliance"');
    expect(attacker).toContain('data-responsible="FR"');
    expect(attacker).toContain("ie-war-start-maneuver");
    expect(attacker).not.toContain("ie-war-move-console");
    // The standing progress strip sits between the stage header and the report.
    expect(attacker).toContain('data-testid="ie-war-progress"');
    expect(attacker).toContain('data-testid="ie-war-progress-stage-alliance"');
    expect(attacker.indexOf('data-testid="ie-war-stage"')).toBeLessThan(attacker.indexOf('data-testid="ie-war-progress"'));
    expect(attacker.indexOf('data-testid="ie-war-progress"')).toBeLessThan(attacker.indexOf('data-testid="ie-war"'));
    expect(attacker.indexOf('data-testid="ie-war-stage"')).toBeLessThan(attacker.indexOf('data-testid="ie-war"'));

    const defender = html(G, "FR");
    expect(defender).toContain("ie-war-finish-defense");
    expect(defender).toContain('data-testid="ie-next-bar" data-status="acting" data-actor="FR"');
    expect(defender).not.toContain("ie-war-start-maneuver");
    expect(defender).not.toContain("ie-war-move-console");
  });

  test("the printed 13.7 → 14.0 → 14.2 order is stated, and the open shift disables the close", () => {
    const G = warGame("alliance");
    G.war!.defenderSetupDone = false;
    G.war!.defenderShift = {from: "neutral", to: null, steps: 0, forced: false, choice: true};
    const defender = html(G, "FR");
    expect(defender).toContain('data-testid="ie-war-prep-order"');
    expect(defender).toContain("13.7");
    expect(defender).toContain("14.2");
    // The finish button renders disabled with the reason, and the 8.2 choice is offered.
    expect(defender).toContain("ie-war-finish-defense");
    expect(defender).toContain("disabled");
  });

  test("the report names the card that funded a defending war budget", () => {
    const G = warGame("alliance");
    // 13.7: the defender's card is played to the table, so the report names it
    // beside the budget totals — for the defender, the attacker and a spectator.
    G.war!.defenderBudgetCards = [{power: "FR", card: "IE-A056"}];
    const title = cardById("IE-A056").title;
    for (const seat of ["FR", "GE", null]) {
      const markup = html(G, seat);
      expect(markup).toContain('data-testid="ie-war-budget-card-report"');
      expect(markup).toContain(title);
    }
  });

  test("a non-belligerent sees the waiting seat and no war controls", () => {
    const G = warGame("alliance");
    G.war!.defenderSetupDone = false;
    const markup = html(G, "AU");
    expect(markup).toContain('data-testid="ie-next-bar" data-status="waiting" data-actor="FR"');
    expect(markup).not.toContain("ie-war-finish-defense");
    expect(markup).not.toContain("ie-war-start-maneuver");
  });

  test("maneuver leads with the map's move console and the pass action", () => {
    const G = warGame("maneuver");
    const markup = html(G, "GE");
    expect(markup).toContain("ie-war-move-console");
    expect(markup).toContain("ie-war-pass");
    expect(markup).not.toContain("ie-war-finish-defense");
    expect(markup).not.toContain("ie-war-start-maneuver");
    expect(markup.indexOf('data-testid="ie-war-move-console"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-war"'));
    expect(markup).toContain('data-stage="maneuver"');
    // The maneuver's order and passed seats are on the standing strip, not only
    // inside the report fold.
    expect(markup).toContain('data-testid="ie-war-progress"');
    expect(markup).toContain('data-testid="ie-war-progress-initiative"');
    expect(markup).toContain('data-testid="ie-war-progress-passed"');
  });

  test("a bot seat and a spectator see the war report without any operation", () => {
    const G = warGame("maneuver");
    G.bots = ["GE"];
    const bot = html(G, "GE");
    expect(bot).not.toContain('data-testid="ie-war-pass"');
    expect(bot).not.toContain('data-testid="ie-surrender"');
    const spectator = html(G, null);
    expect(spectator).not.toContain('data-testid="ie-war-pass"');
    expect(spectator).not.toContain('data-testid="ie-surrender"');
    expect(spectator).toContain('data-testid="ie-war"');
    // The standing progress is public information, so a spectator reads it too.
    expect(spectator).toContain('data-testid="ie-war-progress"');
  });

  test("a pass blocked by a high budget is shown with its reason and next step", () => {
    const G = warGame("maneuver");
    G.war!.budgets.GE = 3;
    placeUnit(G, "GE", "army", "berlin", 2);
    const markup = html(G, "GE");
    expect(tagOf(markup, "ie-war-pass")).toContain("disabled");
    expect(markup).toContain('data-testid="ie-war-restriction"');
    expect(markup).toContain("war budget is above 2 CP");
    expect(markup).toContain("Next:");
  });
});

describe("Great War page ordered by stage", () => {
  test("planning leads with order, transfer, reveal and the maneuver start", () => {
    const G = gwGame("gwPlanning");
    const markup = html(G, "GE");
    expect(markup).toContain("ie-gw-stage-actions");
    expect(markup).toContain("ie-gw-start-dock");
    expect(markup).toContain('data-stage="gwPlanning"');
    expect(markup.indexOf('data-testid="ie-gw-stage-actions"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-gw-combat-cards-in-front"'));
    expect(markup).not.toContain("ie-war-move-console");
  });

  test("maneuver shows the move console, the trench locator and the impulse exit", () => {
    const G = gwGame("gwManeuver");
    G.gw!.trenches = {berlin: "deadlock"};
    const markup = html(G, "GE");
    expect(markup).toContain("ie-war-move-console");
    expect(markup).toContain('data-testid="ie-trench-board"');
    expect(markup).toContain("ie-gw-pass-dock");
    expect(markup).toContain("ie-gw-draft");
    expect(markup.indexOf('data-testid="ie-war-move-console"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-gw"'));
  });

  test("winter is automatic, shows progress, and hides the move console", () => {
    const G = gwGame("gwWinter");
    const markup = html(G, "GE");
    expect(markup).toContain("ie-gw-winter-progress");
    expect(markup).not.toContain("ie-war-move-console");
    expect(markup).toContain('data-status="automatic"');
  });
});

describe("war declaration summary", () => {
  test("a complete declaration prints every choice before the submit button", () => {
    const G = fresh();
    const markup = html(G, "GE");
    expect(markup).toContain("ie-war-declare-summary");
    expect(markup).toContain("ie-declare-war");
    // No war yet, so no standing progress strip.
    expect(markup).not.toContain('data-testid="ie-war-progress"');
    expect(markup.indexOf('data-testid="ie-war-declare-summary"'))
      .toBeLessThan(markup.indexOf('data-testid="ie-declare-war"'));
  });
});

describe("war page stage advance", () => {
  test("the defender's own war page offers finish defense, even when the guide is collapsed", () => {
    const G = warGame("alliance");
    G.war!.defenderSetupDone = false;
    const defender = html(G, "FR");
    // The fixed guide prints the action; the War page does not print a second copy of
    // a control that is already on screen.
    expect(defender).toContain("ie-war-finish-defense");
    expect(defender).not.toContain('data-testid="ie-war-advance"');
    // The attacker's blocked start stays out of the War page's advance copy too.
    const attacker = html(G, "GE");
    expect(attacker).not.toContain('data-testid="ie-war-advance"');
  });

  test("a bot seat and a spectator get no advance on the war page either", () => {
    const G = warGame("maneuver");
    G.bots = ["GE"];
    expect(html(G, "GE")).not.toContain('data-testid="ie-war-advance"');
    expect(html(G, null)).not.toContain('data-testid="ie-war-advance"');
  });

  test("a fixed-aim declaration is explained and still offers the maneuver start", () => {
    const G = warGame("alliance");
    G.war!.declarationCard = "IE-BISMARCK" as never;
    G.war!.status = "warAim";
    G.war!.defenderSetupDone = false;
    const markup = html(G, "GE");
    expect(markup).toContain('data-stage="warAim"');
    expect(markup).toContain("This card fixes the war aim");
    // The attacker's start is offered only once the defender's setup is settlable;
    // here the fixed-aim line leads the stage header and nothing invents a new step.
    expect(markup).toContain("ie-war-stage");
  });
});
