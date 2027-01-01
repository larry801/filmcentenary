/**
 * Secondary overlays must yield to a decision or required-choice modal:
 * - HandTray's Show-to-others target picker closes when a pending decision,
 *   battle or game result arrives (and does not mount over them).
 * - useFocusTrap routes Escape/Tab to only the topmost active dialog.
 */
jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const slots: unknown[] = [];
  let cursor = 0;
  const resetSlots = () => {
    slots.length = 0;
    cursor = 0;
  };
  const nextRender = () => { cursor = 0; };
  const useState = (initial: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    const setState = (next: unknown) => {
      slots[i] = typeof next === "function" ? (next as (prev: unknown) => unknown)(slots[i]) : next;
    };
    return [slots[i], setState];
  };
  const useEffect = () => undefined;
  const useMemo = (fn: () => unknown) => fn();
  const useCallback = (fn: unknown) => fn;
  const useRef = (initial: unknown) => ({current: initial});
  const useContext = (ctx: {defaultValue?: unknown}) => ctx?.defaultValue;
  return {...actual, useState, useEffect, useLayoutEffect: useEffect, useMemo, useCallback, useRef, useContext, __resetSlots: resetSlots, __nextRender: nextRender};
});

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IESurface: ({children}: any) => React.createElement("div", null, children),
    IEPanel: ({children}: any) => React.createElement("div", null, children),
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
import type {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {HandTray} from "./HandTray";
import {ieT} from "./i18n";
import {openDecision, decision} from "../engine/pending";

const testCtx = {
  playerID: "0",
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "diplomacy",
} as unknown as Ctx;

const handProps = (G: ImperialElegyState) => {
  const me = G.powers.FR;
  return {
    G, viewer: "FR" as const, me, locale: "en" as const, t: ieT(),
    phase: "diplomacy", isActive: true, eliminated: false, pending: G.pending,
    canActionCard: true, isBelligerent: false, war: null, forcedCardIds: [],
    hand: me.hand, saveList: [], shownCards: [], cardsShownToMe: [],
    responseInHand: false, responseWindow: false, chainNonEmpty: false, chainSpendable: 0,
    chainCap: 4, chainReady: false, chainDisabledReason: undefined,
    cpBudget: () => 3, doAction: (fn: () => void) => fn(), moves: {showCard: () => undefined},
    handChoicesHint: null, cardFaceMode: "svg" as const,
    open: true, onToggleOpen: () => undefined, expandAll: true,
  };
};

const collectTestIds = (node: unknown, out: string[] = []): string[] => {
  if (!node || typeof node !== "object") return out;
  const el = node as {props?: Record<string, unknown>; type?: unknown};
  const id = el.props?.["data-testid"] ?? el.props?.testId;
  if (typeof id === "string") out.push(id);
  if (el.type === HandTray) {
    collectTestIds(HandTray(el.props as Parameters<typeof HandTray>[0]), out);
    return out;
  }
  if (el.props?.children) {
    for (const child of React.Children.toArray(el.props.children)) collectTestIds(child, out);
  }
  return out;
};

const findShowButton = (cardId: string, node: unknown): (() => void) | null => {
  if (!node || typeof node !== "object") return null;
  const el = node as {props?: Record<string, unknown>; type?: unknown};
  if (el.props?.["data-testid"] === `ie-show-card-${cardId}`) return el.props.onClick as () => void;
  if (el.type === HandTray) return findShowButton(cardId, HandTray(el.props as never));
  for (const child of React.Children.toArray(el.props?.children)) {
    const found = findShowButton(cardId, child);
    if (found) return found;
  }
  return null;
};

describe("HandTray show-to-others picker stacking", () => {
  const ReactMock = require("react") as {__resetSlots: () => void; __nextRender: () => void};

  test("opens in diplomacy and closes when a pending decision opens", () => {
    const G = setupImperialElegy(testCtx);
    G.phase = "diplomacy";
    G.pending = null;
    G.battle = null;
    const cardId = G.powers.FR.hand[0];
    expect(cardId).toBeTruthy();

    ReactMock.__resetSlots();
    ReactMock.__nextRender();
    let ids = collectTestIds(HandTray(handProps(G)));
    expect(ids).not.toContain("ie-show-target-picker");

    ReactMock.__nextRender();
    const openClick = findShowButton(cardId, HandTray(handProps(G)));
    expect(openClick).not.toBeNull();
    openClick!();
    ReactMock.__nextRender();
    ids = collectTestIds(HandTray(handProps(G)));
    expect(ids).toContain("ie-show-target-picker");

    // A pending decision closes and unmounts the picker instead of stacking two modals.
    openDecision(G, testCtx, decision("eventChoice", "FR", "Pick", [{id: "a", label: "A"}]));
    ReactMock.__nextRender();
    ids = collectTestIds(HandTray(handProps(G)));
    expect(ids).not.toContain("ie-show-target-picker");
  });
});

describe("useFocusTrap topmost-only keyboard handling", () => {
  test("only the last mounted active trap handles Escape and Tab", () => {
    type Handler = (ev: {key: string; preventDefault: () => void; stopPropagation: () => void}) => void;
    const listeners: Handler[] = [];
    const fakeDoc = {
      addEventListener: (type: string, fn: Handler) => { if (type === "keydown") listeners.push(fn); },
      removeEventListener: (type: string, fn: Handler) => {
        const i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      },
      activeElement: null,
      querySelectorAll: () => [],
    };
    const prevDoc = (globalThis as {document?: unknown}).document;
    (globalThis as {document?: unknown}).document = fakeDoc;
    try {
      const {useFocusTrap} = require("./useFocusTrap") as typeof import("./useFocusTrap");
      const ReactReal = require("react");
      const escapes: string[] = [];
      // Simulate mounting two traps: our stubbed useEffect queues effects; run them in mount order.
      const queued: (() => void)[] = [];
      const realUseEffect = ReactReal.useEffect;
      ReactReal.useEffect = (fn: () => void) => { queued.push(fn); };
      const elA = {current: null};
      const elB = {current: null};
      // Call hook bodies with stubbed useRef returning the fixed element
      const origUseRef = ReactReal.useRef;
      let nextRef: unknown = elA;
      ReactReal.useRef = (init: unknown) => {
        if (nextRef) { const r = nextRef; nextRef = null; return r; }
        return {current: init};
      };
      try {
        // disable effect scheduling inside useFocusTrap by stubbing React.useEffect is already done
        useFocusTrap({active: true, onEscape: () => escapes.push("A")});
        nextRef = elB;
        useFocusTrap({active: true, onEscape: () => escapes.push("B")});
      } finally {
        ReactReal.useEffect = realUseEffect;
        ReactReal.useRef = origUseRef;
      }
      // Run the queued trap effects (focus + listener registration)
      for (const q of queued) {
        const cleanup = q() as unknown as (() => void) | undefined;
        void cleanup;
      }
      expect(listeners.length).toBe(2);
      const esc = (key: string) => {
        let prevented = false;
        for (const fn of [...listeners]) {
          fn({key, preventDefault: () => { prevented = true; }, stopPropagation: () => undefined});
        }
        return prevented;
      };
      expect(esc("Escape")).toBe(true);
      expect(escapes).toEqual(["B"]);
    } finally {
      (globalThis as {document?: unknown}).document = prevDoc;
    }
  });
});
