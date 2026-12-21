/**
 * The war phase actions ride the existing phase-button row and the fixed turn
 * guide: a defender's "Finish defense setup", the attacker's "Start maneuver",
 * the maneuver pass/end and settlement, hotseat seat handoff and one submission
 * on a rapid double click. The hook stubs follow boardActions.test.tsx.
 */
jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const useState = (initial: unknown) => [
    typeof initial === "function" ? (initial as () => unknown)() : initial,
    () => undefined,
  ];
  const useReducer = (reducer: (state: unknown, action: unknown) => unknown, initial: unknown) => {
    const state = initial && typeof initial === "object" && (initial as {kind?: string}).kind === "idle"
      ? {kind: "space", space: "berlin"}
      : initial;
    return [state, () => state];
  };
  const useMemo = (fn: () => unknown) => fn();
  const useCallback = (fn: unknown) => fn;
  const useRef = (initial: unknown) => ({current: initial});
  const useContext = (ctx: {defaultValue?: unknown}) => ctx?.defaultValue;
  return {...actual, useState, useReducer, useEffect: () => undefined, useLayoutEffect: () => undefined,
    useId: () => "test-id", useMemo, useCallback, useRef, useContext};
});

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

jest.mock("../../constant/i18n", () => ({
  __esModule: true,
  default: {use: () => undefined, getLocaleName: () => "en", locale: async () => undefined},
}));

import React from "react";
import type {Ctx} from "boardgame.io";
import {POWERS, type ImperialElegyState, type Power} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {createWarState} from "../engine/limitedWar";
import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {nextStep} from "./nextStep";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "wartime",
} as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));
type MoveBag = Record<string, (...args: any[]) => void>;
const moveBag = (...names: string[]): MoveBag =>
  Object.fromEntries(names.map((name) => [name, jest.fn()]));

const warMoves = () => moveBag(
  "finishWarDefenseSetup", "startWarManeuver", "passWarMove", "resolveWar",
  "gwPass", "endGwPlanningMove", "gwEndTurn",
);

const game = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
  G.war.status = "alliance";
  G.war.defenderSetupDone = false;
  G.war.budgets.GE = 3;
  G.war.budgets.FR = 2;
  return G;
};

const modelFor = (G: ImperialElegyState, viewer: Power | null, moves = warMoves()) => useBoardModel({
  G, ctx: testCtx, moves, playerID: viewer === null ? null : seat(viewer),
});

const walk = (node: unknown, visit: (element: React.ReactElement<any>) => void): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (!React.isValidElement(node)) return;
  const el = node as React.ReactElement<any>;
  visit(el);
  if (typeof el.type === "function") {
    try { walk((el.type as (p: any) => unknown)(el.props), visit); } catch {}
  }
  walk(el.props?.children, visit);
};

const byTestId = (tree: React.ReactElement, testId: string): React.ReactElement<any> | undefined => {
  let found: React.ReactElement<any> | undefined;
  walk(tree, (element) => {
    if (element.props?.["data-testid"] === testId) found = element;
  });
  return found;
};

describe("limited war phase actions and guide", () => {
  test("the player defender gets finish-defense as the primary phase action", () => {
    const G = game();
    const model = modelFor(G, "FR");
    const finish = model.core.phaseActions.find((action) => action.key === "finishWarDefense");
    expect(finish).toMatchObject({testId: "ie-war-finish-defense", disabled: false});
    expect(model.core.phaseActions.some((action) => action.key === "startWarManeuver")).toBe(false);
    const step = nextStep(model.core, model.interaction, model.war);
    expect(step).toMatchObject({status: "acting", actor: "FR"});
    expect(step.primary?.key).toBe("finishWarDefense");
    expect(step.warOperation).toMatchObject({kind: "limited", stage: "alliance", responsible: "FR"});
    finish!.onClick();
    expect(model.moves.finishWarDefenseSetup).toHaveBeenCalledTimes(1);
  });

  test("an open 8.2 choice blocks the finish button and points at the War page", () => {
    const G = game();
    // Both chits neutral: the defending power owes the rule 8.2 box before the setup
    // can close (12.17.2's mandatory 14.2 step).
    G.war!.defenderShift = {from: "neutral", to: null, steps: 0, forced: false, choice: true};
    const model = modelFor(G, "FR");
    const finish = model.core.phaseActions.find((action) => action.key === "finishWarDefense");
    expect(finish).toMatchObject({testId: "ie-war-finish-defense", disabled: true});
    expect(finish!.title).toContain("alliance shift");
    const step = nextStep(model.core, model.interaction, model.war);
    expect(step).toMatchObject({status: "acting", actor: "FR"});
    // No primary: the answer lives on the War page, not the disabled finish button.
    expect(step.primary).toBeUndefined();
    expect(step.text).toContain("alliance box");
    expect(step.shortcut).toMatchObject({to: "war"});
    expect(step.details.join(" ")).toContain("alliance box");
  });

  test("the finish button's armed label names the windows it closes", () => {
    const G = game();
    const model = modelFor(G, "FR");
    const finish = model.core.phaseActions.find((action) => action.key === "finishWarDefense");
    expect(finish!.confirmLabel).toContain("13.7");
    expect(finish!.confirmLabel).toContain("14.0");
    expect(finish!.confirmLabel).toContain("13.6");
  });

  test("the attacker is shown the blocked maneuver start with the defender's todo", () => {
    const G = game();
    const model = modelFor(G, "GE");
    const start = model.core.phaseActions.find((action) => action.key === "startWarManeuver");
    expect(start).toMatchObject({testId: "ie-war-start-maneuver", disabled: true});
    expect(start!.title).toContain("defender");
    const step = nextStep(model.core, model.interaction, model.war);
    expect(step).toMatchObject({status: "waiting", actor: "FR"});
    expect(step.text).toContain("finish defense setup");
    expect(step.details.join(" ")).toContain("defense setup");
  });

  test("a finished defense opens start maneuver for the attacker", () => {
    const G = game();
    G.war!.defenderSetupDone = true;
    const model = modelFor(G, "GE");
    const start = model.core.phaseActions.find((action) => action.key === "startWarManeuver");
    expect(start).toMatchObject({disabled: false});
    expect(nextStep(model.core, model.interaction, model.war).primary?.key).toBe("startWarManeuver");
    start!.onClick();
    expect(model.moves.startWarManeuver).toHaveBeenCalledTimes(1);
  });

  test("a high-budget maneuver exposes the blocked pass and the reason", () => {
    const G = game();
    G.war!.status = "maneuver";
    G.war!.defenderSetupDone = true;
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = [];
    G.war!.budgets.GE = 3;
    placeUnit(G, "GE", "army", "berlin", 2);
    const model = modelFor(G, "GE");
    const pass = model.core.phaseActions.find((action) => action.key === "passWar");
    expect(pass).toMatchObject({testId: "ie-war-pass", disabled: true});
    expect(pass!.title).toContain("2 CP");
    const step = nextStep(model.core, model.interaction, model.war);
    expect(step.text).toBe("Spend 1 war CP");
    expect(step.details.join(" ")).toContain("war budget");
  });

  test("one rapid double click on the war pass submits once", () => {
    const G = game();
    G.war!.status = "maneuver";
    G.war!.defenderSetupDone = true;
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = [];
    G.war!.budgets.GE = 2;
    const model = modelFor(G, "GE");
    model.core.confirmActions = false;
    const tree = React.createElement(BoardLayout, {model});
    const pass = byTestId(tree, "ie-war-pass");
    expect(pass).toBeTruthy();
    pass!.props.onClick({currentTarget: {disabled: false}, detail: 0});
    pass!.props.onClick({currentTarget: {disabled: false}, detail: 0});
    expect(model.moves.passWarMove).toHaveBeenCalledTimes(1);
  });

  test("an all-passed maneuver offers resolve war, and a victory does too", () => {
    const G = game();
    G.war!.status = "maneuver";
    G.war!.defenderSetupDone = true;
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = ["GE", "FR"];
    const resolved = modelFor(G, "GE");
    expect(resolved.core.phaseActions.find((action) => action.key === "resolveWar"))
      .toMatchObject({testId: "ie-war-resolve", disabled: false});
    expect(nextStep(resolved.core, resolved.interaction, resolved.war).primary?.key).toBe("resolveWar");

    G.war!.status = "victory";
    const victory = modelFor(G, "GE");
    expect(nextStep(victory.core, victory.interaction, victory.war).primary?.key).toBe("resolveWar");
  });

  test("the hotseat waiting guide offers a one-click switch to the responsible seat", () => {
    const G = game();
    const model = modelFor(G, "GE");
    model.core.hotseat = true;
    model.core.seatUi = {...model.core.seatUi, onSwitchSeat: jest.fn()};
    const step = nextStep(model.core, model.interaction, model.war);
    expect(step.shortcut).toMatchObject({label: "Switch seat", to: {seat: "FR"}});
  });

  test("a spectator and a bot seat get no war phase action", () => {
    const G = game();
    expect(modelFor(G, null).core.phaseActions.some((action) => action.testId?.startsWith("ie-war-"))).toBe(false);
    const bot = setupImperialElegy(testCtx);
    expect(modelFor(bot, "GE").core.phaseActions.some((action) => action.testId?.startsWith("ie-war-"))).toBe(false);
  });
});
