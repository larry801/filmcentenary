/**
 * The prep random discard is drawn by the engine, so the acting seat only sees
 * a card disappear from its hand.  Its own view of the log names the card while
 * other seats read "hidden"; the board turns the new owner-visible entry into a
 * toast.  Jest runs here without a DOM, so the hook shim runs effects after each
 * render (same pattern as `gwCardInspector.test.tsx`).
 */
const mockHookState: unknown[] = [];
const mockHookIndex = {value: 0};
const mockPendingEffects: Array<() => void> = [];
const mockStateChanged = {value: false};

jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const useState = (initial: unknown) => {
    const index = mockHookIndex.value++;
    if (!(index in mockHookState)) {
      mockHookState[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    }
    return [
      mockHookState[index],
      (value: unknown) => {
        const previous = mockHookState[index];
        mockHookState[index] = typeof value === "function"
          ? (value as (prev: unknown) => unknown)(mockHookState[index])
          : value;
        if (!Object.is(previous, mockHookState[index])) mockStateChanged.value = true;
      },
    ];
  };
  const useMemo = (fn: () => unknown) => fn();
  const useEffect = (fn: () => void) => {
    mockPendingEffects.push(fn);
  };
  const useRef = (current: unknown) => useState({current})[0];
  const useCallback = (callback: unknown) => callback;
  return {...actual, useState, useMemo, useEffect, useLayoutEffect: useEffect, useRef, useCallback};
});

import React from "react";
import {cardDisplayNameById} from "./cardDisplay";
import {
  latestRandomDiscardAfter,
  randomDiscardNotice,
  useRandomDiscardNotice,
  type RandomDiscardLogEntry,
  type RandomDiscardToast,
} from "./randomDiscardNotice";

const ENTRY = (over: Partial<RandomDiscardLogEntry>): RandomDiscardLogEntry => ({
  id: 1, key: "prepStabilityDiscard", power: "GE", args: {card: "IE-A018"}, ...over,
});

interface HarnessProps {
  log: RandomDiscardLogEntry[];
  viewer: string | null;
  locale: "en" | "zh_CN";
}

/** The hook's observed toast, after effects and the state-change re-render. */
const Harness = ({log, viewer, locale}: HarnessProps): RandomDiscardToast | null => {
  const [toast, setToast] = React.useState<RandomDiscardToast | null>(null);
  useRandomDiscardNotice(log, viewer, locale, setToast);
  return toast;
};

const render = (props: HarnessProps): RandomDiscardToast | null => {
  let result: unknown = null;
  for (let pass = 0; pass < 8; pass += 1) {
    mockHookIndex.value = 0;
    mockPendingEffects.length = 0;
    mockStateChanged.value = false;
    result = (Harness as (p: HarnessProps) => unknown)(props);
    const effects = mockPendingEffects.splice(0);
    for (const effect of effects) effect();
    if (!mockStateChanged.value) break;
  }
  return result as RandomDiscardToast | null;
};

beforeEach(() => {
  mockHookState.length = 0;
  mockHookIndex.value = 0;
  mockPendingEffects.length = 0;
  mockStateChanged.value = false;
});

describe("random prep discard notice", () => {
  test("names the card the seat discarded, in the active language", () => {
    const entry = ENTRY({});
    const zh = randomDiscardNotice(entry, "zh_CN")!;
    expect(zh.title).toBe("随机弃牌换取 +1 稳定");
    expect(zh.body).toBe(`你弃掉了：${cardDisplayNameById("IE-A018", "zh_CN")}`);
    const en = randomDiscardNotice(entry, "en")!;
    expect(en.title).toBe("Random discard for +1 stability");
    expect(en.body).toBe(`You discarded ${cardDisplayNameById("IE-A018", "en")}.`);
  });

  test("10.4's India discard gets its own title", () => {
    const notice = randomDiscardNotice(ENTRY({key: "prepIndiaStabilityDiscard"}), "zh_CN")!;
    expect(notice.title).toBe("随机弃牌使印度恢复稳定");
    expect(notice.body).toContain(cardDisplayNameById("IE-A018", "zh_CN"));
  });

  test("event and crisis random discards each get a notice naming their cause", () => {
    const cases: Array<[string, string, string]> = [
      ["eventDiscard", "Random discard", "随机弃牌"],
      ["empireOfTheSun", "Empire of the Sun: random discard", "日出之国：随机弃牌"],
      ["polishRevolt", "Polish Revolt: random discard", "波兰起义：随机弃牌"],
      ["revolution1905", "Revolution of 1905: random discard", "1905 年革命：随机弃牌"],
      ["economicPanic", "Economic Panic: random discard", "经济恐慌：随机弃牌"],
      ["nationalism", "Nationalism: random discard", "民族主义：随机弃牌"],
      ["nationalistUprising", "Nationalist uprising: random discard", "民族起义：随机弃牌"],
      ["auUnstableDiscard", "Unstable Situation: random discard", "动荡局势：随机弃牌"],
    ];
    for (const [key, en, zh] of cases) {
      const entry = ENTRY({key});
      expect(randomDiscardNotice(entry, "en")?.title).toBe(en);
      expect(randomDiscardNotice(entry, "zh_CN")?.title).toBe(zh);
      expect(randomDiscardNotice(entry, "zh_CN")?.body).toContain(cardDisplayNameById("IE-A018", "zh_CN"));
    }
  });

  test("a hidden, empty or non-discard entry produces no notice", () => {
    expect(randomDiscardNotice(ENTRY({args: {card: "hidden"}}), "zh_CN")).toBeNull();
    expect(randomDiscardNotice(ENTRY({args: {}}), "zh_CN")).toBeNull();
    expect(randomDiscardNotice(ENTRY({key: "cardPlayed"}), "zh_CN")).toBeNull();
  });

  test("only the newest visible entry of the seat above the watermark is picked", () => {
    const entries = [
      ENTRY({id: 2, args: {card: "IE-A018"}}),
      ENTRY({id: 3, args: {card: "hidden"}}),
      ENTRY({id: 4, power: "FR", args: {card: "IE-A018"}}),
      ENTRY({id: 5, args: {card: "IE-A019"}}),
      ENTRY({id: 6, args: {card: "IE-A020"}}),
    ];
    expect(latestRandomDiscardAfter(entries, 1, "GE")?.id).toBe(6);
    expect(latestRandomDiscardAfter(entries, 4, "GE")?.id).toBe(6);
    expect(latestRandomDiscardAfter(entries, 6, "GE")).toBeNull();
    expect(latestRandomDiscardAfter(entries, 1, null)).toBeNull();
  });

  test("the hook stays quiet for old entries, then toasts the new discard", () => {
    const old = ENTRY({id: 5, args: {card: "IE-A018"}});
    // First render records the existing log without re-announcing it.
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();

    const toast = render({
      log: [old, ENTRY({id: 6, args: {card: "IE-A019"}})],
      viewer: "GE",
      locale: "zh_CN",
    });
    expect(toast).toMatchObject({
      title: "随机弃牌换取 +1 稳定",
      body: `你弃掉了：${cardDisplayNameById("IE-A019", "zh_CN")}`,
      tone: "info",
      logEntryId: 6,
    });
  });

  test("an event's random discard toasts the seat whose card was discarded", () => {
    const old = ENTRY({id: 5, key: "cardPlayed"});
    expect(render({log: [old], viewer: "FR", locale: "zh_CN"})).toBeNull();
    const toast = render({
      log: [old, ENTRY({id: 6, key: "economicPanic", power: "FR", args: {card: "IE-A020"}})],
      viewer: "FR",
      locale: "zh_CN",
    });
    expect(toast).toMatchObject({
      title: "经济恐慌：随机弃牌",
      body: `你弃掉了：${cardDisplayNameById("IE-A020", "zh_CN")}`,
      tone: "info",
      logEntryId: 6,
    });
  });

  test("another seat's discard never raises the toast", () => {
    const old = ENTRY({id: 5});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();
    expect(render({
      log: [old, ENTRY({id: 6, power: "FR"})],
      viewer: "GE",
      locale: "zh_CN",
    })).toBeNull();
  });

  test("a hidden card never raises the toast", () => {
    const old = ENTRY({id: 5});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();
    expect(render({
      log: [old, ENTRY({id: 6, args: {card: "hidden"}})],
      viewer: "GE",
      locale: "zh_CN",
    })).toBeNull();
  });

  test("after an undo shrinks the log, a new discard with the reused id still toasts", () => {
    const old = ENTRY({id: 5, args: {card: "IE-A018"}});
    expect(render({log: [old], viewer: "GE", locale: "en"})).toBeNull();
    const first = render({log: [old, ENTRY({id: 6, args: {card: "IE-A018"}})], viewer: "GE", locale: "en"});
    expect(first?.body).toContain(cardDisplayNameById("IE-A018", "en"));

    // Undo rolls the log back to id 5; the watermark follows it down.
    render({log: [old], viewer: "GE", locale: "en"});
    const second = render({log: [old, ENTRY({id: 6, args: {card: "IE-A019"}})], viewer: "GE", locale: "en"});
    expect(second?.body).toContain(cardDisplayNameById("IE-A019", "en"));
  });
});
