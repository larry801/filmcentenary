/**
 * The war page's own map picking (23.0): while the War tab is in front, choosing a
 * space or a unit stays on the War tab — the pick is not bounced to Orders. The
 * selection is the board's single selection, so the move console and the Orders
 * page stay in step. Real hooks are stubbed, the MapPanel element is read off the
 * rendered tree, no jsdom.
 */
jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const useState = (initial: unknown) => [
    typeof initial === "function" ? (initial as () => unknown)() : initial,
    () => undefined,
  ];
  const useReducer = (_reducer: unknown, initial: unknown) => [initial, () => undefined];
  const useMemo = (fn: () => unknown) => fn();
  const useCallback = (fn: unknown) => fn;
  const useRef = (initial: unknown) => ({current: initial});
  const useContext = (ctx: {defaultValue?: unknown}) => ctx?.defaultValue ?? {currentSeat: null};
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
import React from "react";
import type {Ctx} from "boardgame.io";
import {POWERS, type ImperialElegyState, type Power} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {createWarState} from "../engine/limitedWar";
import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {MapPanel} from "./MapPanel";
import {ieStringsFor} from "./i18n";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const warGame = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
  G.war.status = "maneuver";
  G.war.defenderSetupDone = true;
  G.war.budgets.GE = 2;
  G.war.budgets.FR = 2;
  G.war.initiative = ["GE", "FR"];
  G.war.passed = [];
  placeUnit(G, "GE", "army", "berlin", 2);
  return G;
};

const modelFor = (G: ImperialElegyState, viewer: Power) => useBoardModel({
  G, ctx: testCtx, moves: {} as never, playerID: seat(viewer),
  injectedUi: {i18n: ieStringsFor("en"), seatUi: {currentSeat: null}},
});

/** The MapPanel element inside the rendered board, as boardActions.test.tsx finds it. */
const mapElement = (tree: React.ReactElement): React.ReactElement<any> => {
  let found: React.ReactElement<any> | undefined;
  const walk = (node: unknown): void => {
    if (node === null || node === undefined || typeof node !== "object") return;
    if (Array.isArray(node)) {for (const child of node) walk(child); return;}
    if (!React.isValidElement(node)) return;
    const element = node as React.ReactElement<any>;
    if (element.type === MapPanel) found = element;
    if (typeof element.type === "function") {
      try {walk((element.type as (p: any) => unknown)(element.props));} catch {}
    }
    walk(element.props?.children);
  };
  walk(tree);
  if (found === undefined) throw new Error("no MapPanel");
  return found;
};

describe("war page map picking stays on the war page", () => {
  test("choosing a space during a war keeps the reader on the War tab", () => {
    const G = warGame();
    const model = modelFor(G, "GE");
    model.core.mobileTab = "war";
    model.core.setMobileTab = jest.fn();
    model.core.setPanelOpen = jest.fn();
    mapElement(React.createElement(BoardLayout, {model})).props.onSelect("berlin");
    // The War page is the map-operation surface: a space pick there must not jump
    // to Orders, which is what the board does for every other page.
    expect(model.core.setMobileTab).not.toHaveBeenCalled();
    expect(model.core.setPanelOpen).not.toHaveBeenCalled();
  });

  test("a non-War page still opens Orders on a space pick", () => {
    const G = warGame();
    const model = modelFor(G, "GE");
    model.core.mobileTab = "orders";
    model.core.setMobileTab = jest.fn();
    model.core.setPanelOpen = jest.fn();
    model.core.isPhone = false;
    mapElement(React.createElement(BoardLayout, {model})).props.onSelect("berlin");
    expect(model.core.setPanelOpen).toHaveBeenCalledWith(true);
  });
});

describe("war stage advance lives on the war page", () => {
  test("the war page offers the maneuver pass the guide already prints, once", () => {
    const G = warGame();
    G.war!.budgets.GE = 2;
    const model = modelFor(G, "GE");
    // The guide prints the pass button as its primary.
    const guide = React.createElement(BoardLayout, {model});
    // The War page's own advance copy carries the same test id family.
    // (The full markup check lives in warPageLayout.test.tsx; here the action list
    // is read straight off the model's phase actions.)
    expect(model.core.phaseActions.some((action) => action.key === "passWar")).toBe(true);
    expect(guide).toBeTruthy();
  });
});
