/**
 * The dock's one-step undo control.
 *
 * The local shells publish `plugins.ieUndo.data.available`; the board reads
 * only that flag, so a board without the plugin (the online definition, every
 * static suite) renders no extra markup.  This suite renders the real hook and
 * layout with React stubbed, the way `boardActions.test.tsx` does, so the
 * button's handler can be clicked against a mocked move bag.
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
  return {...actual, useState, useReducer, useEffect: () => undefined, useMemo, useCallback, useRef, useContext};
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
import type {ImperialElegyState, Power} from "../types";
import {POWERS} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (active: Power = "GE"): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = 3;
  G.pending = null;
  G.battle = null;
  return G;
};

const available = {ieUndo: {data: {available: true}}};
const unavailable = {ieUndo: {data: {available: false}}};

type MoveBag = Record<string, (...args: any[]) => void>;

const moveBag = (...names: string[]): MoveBag =>
  Object.fromEntries(names.map((name) => [name, jest.fn()]));

interface RenderProps {
  G?: ImperialElegyState;
  power?: Power;
  moves?: MoveBag;
  plugins?: {[name: string]: {data?: unknown}};
}

const renderTree = ({G = fresh(), power = "GE", moves = moveBag("undoLast"), plugins}: RenderProps): React.ReactElement => {
  const props = {G, ctx: testCtx, moves, playerID: seat(power), plugins};
  return React.createElement(BoardLayout, {
    model: (useBoardModel as unknown as (p: unknown) => never)(props),
  });
};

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

/** `ConfirmButton` reads `event.currentTarget.disabled` before it fires. */
const click = (element: React.ReactElement<any> | undefined): void => {
  if (element === undefined) throw new Error("control not found");
  element.props.onClick({currentTarget: {disabled: false}});
};

const byTestId = (tree: React.ReactElement, testId: string): React.ReactElement<any> | undefined => {
  let found: React.ReactElement<any> | undefined;
  walk(tree, (element) => {
    if (element.props?.["data-testid"] === testId) found = element;
  });
  return found;
};

describe("the dock's undo button", () => {
  test("the flag publishes the control, and clicking it sends undoLast", () => {
    const moves = moveBag("undoLast");
    const tree = renderTree({plugins: available, moves});
    const button = byTestId(tree, "ie-undo");
    expect(button).toBeDefined();
    expect(button?.props.children).toBe("Undo");
    expect(button?.props.title).toContain("Ctrl/⌘+Z");
    click(button);
    expect(moves.undoLast).toHaveBeenCalledTimes(1);
  });

  test("without the flag the board renders no undo button", () => {
    expect(byTestId(renderTree({}), "ie-undo")).toBeUndefined();
    expect(byTestId(renderTree({plugins: unavailable}), "ie-undo")).toBeUndefined();
  });

  test("a bot seat or a spectator is never offered it", () => {
    expect(byTestId(renderTree({plugins: available, G: {...fresh(), bots: ["GE"]}}), "ie-undo")).toBeUndefined();
    const spectator = React.createElement(BoardLayout, {
      model: (useBoardModel as unknown as (p: unknown) => never)({
        G: fresh(), ctx: testCtx, moves: moveBag("undoLast"), playerID: null, plugins: available,
      }),
    });
    expect(byTestId(spectator, "ie-undo")).toBeUndefined();
  });

  test("it is still offered while this seat owes a decision, and the dialog repeats it", () => {
    const G = fresh();
    G.pending = {
      id: "d-undo",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    } as never;
    const moves = moveBag("undoLast", "resolvePending");
    const tree = renderTree({G, plugins: available, moves});

    // The dock keeps its button: undoing is the likely exit from the misclick
    // that opened the decision.
    const dockButton = byTestId(tree, "ie-undo");
    expect(dockButton).toBeDefined();

    // The dialog covers the dock, so it carries its own copy.
    const dialogButton = byTestId(tree, "ie-decision-undo");
    expect(dialogButton).toBeDefined();
    expect(dialogButton?.props.children).toBe("Undo");
    click(dialogButton);
    expect(moves.undoLast).toHaveBeenCalledTimes(1);
  });

  test("no dialog undo button without the flag", () => {
    const G = fresh();
    G.pending = {
      id: "d-undo-off",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    } as never;
    const tree = renderTree({G, moves: moveBag("undoLast", "resolvePending")});
    expect(byTestId(tree, "ie-decision-undo")).toBeUndefined();
  });
});
