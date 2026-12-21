/**
 * "The reader is on History": the predicate that defers prompts.  Pure, so every
 * shell and page combination is pinned without a renderer.
 */
import {
  deferredWhileReading,
  forcesDecisionPage,
  historyInFront,
  opensPanelForPrompt,
  type ReadingView,
} from "./readingPrompts";

const view = (over: Partial<ReadingView> = {}): ReadingView => ({
  isPhone: false,
  mobileTab: "orders",
  trayOpen: false,
  panelOpen: true,
  playerPanelOpen: false,
  logAnchor: false,
  ...over,
});

describe("historyInFront", () => {
  test("the desktop archive's Log tab, with the player panel not covering it", () => {
    expect(historyInFront(view({mobileTab: "log", panelOpen: true}))).toBe(true);
    expect(historyInFront(view({mobileTab: "log", panelOpen: false}))).toBe(false);
    expect(historyInFront(view({mobileTab: "log", playerPanelOpen: true}))).toBe(false);
  });

  test("the phone's Log tab only while the sheet is up", () => {
    expect(historyInFront(view({isPhone: true, mobileTab: "log", trayOpen: true}))).toBe(true);
    expect(historyInFront(view({isPhone: true, mobileTab: "log", trayOpen: false}))).toBe(false);
    // A phone ignores the desktop column state.
    expect(historyInFront(view({isPhone: true, mobileTab: "log", panelOpen: false, trayOpen: true}))).toBe(true);
  });

  test("the reference drawer's History tab, whichever shell opened it", () => {
    expect(historyInFront(view({logAnchor: true}))).toBe(true);
    expect(historyInFront(view({logAnchor: true, isPhone: true, mobileTab: "orders"}))).toBe(true);
  });

  test("any other page is not history", () => {
    for (const tab of ["orders", "hand", "panel", "war"] as const) {
      expect(historyInFront(view({mobileTab: tab, panelOpen: true}))).toBe(false);
      expect(historyInFront(view({isPhone: true, mobileTab: tab, trayOpen: true}))).toBe(false);
    }
  });
});

describe("deferredWhileReading", () => {
  test("applies the preference to the page in front", () => {
    expect(deferredWhileReading(true, view({mobileTab: "log"}))).toBe(true);
    expect(deferredWhileReading(false, view({mobileTab: "log"}))).toBe(false);
    expect(deferredWhileReading(true, view({mobileTab: "orders"}))).toBe(false);
  });
});

describe("the forced navigation it replaces", () => {
  test("the sheet jumps to Orders on the decision's rising edge only", () => {
    expect(forcesDecisionPage(true, false, false)).toBe(true);
    expect(forcesDecisionPage(false, true, false)).toBe(false);
    expect(forcesDecisionPage(false, false, false)).toBe(false);
  });

  test("a reader on History is never dragged off it", () => {
    expect(forcesDecisionPage(true, false, true)).toBe(false);
  });

  test("the panel opens for a prompt unless the log is already in front", () => {
    expect(opensPanelForPrompt(true, false)).toBe(true);
    expect(opensPanelForPrompt(false, false)).toBe(false);
    expect(opensPanelForPrompt(true, true)).toBe(false);
  });
});
