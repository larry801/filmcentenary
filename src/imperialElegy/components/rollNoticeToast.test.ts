/**
 * The toast half of the roll notices: the hook watches the seat's visible log
 * and announces one new roll.  Jest runs here without a DOM, so this suite
 * stubs the three hooks it uses and runs effects after each render — the same
 * shim as `randomDiscardNotice.test.tsx`.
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
import {useRollNoticeModal, useRollNoticeToast, type RollLogEntry, type RollNoticeToast} from "./rollNotice";

const ENTRY = (over: Partial<RollLogEntry>): RollLogEntry => ({
  id: 1, key: "gwMinorJoined", power: "GE", args: {space: "belgium", roll: 5}, ...over,
});

interface HarnessProps {
  log: RollLogEntry[];
  viewer: string | null;
  locale: "en" | "zh_CN";
  enabled?: boolean;
}

/** The hook's observed toast, after effects and the state-change re-render. */
const Harness = ({log, viewer, locale, enabled }: HarnessProps): RollNoticeToast | null => {
  const [toast, setToast] = React.useState<RollNoticeToast | null>(null);
  useRollNoticeToast(log, viewer, locale, setToast, enabled);
  return toast;
};

const render = (props: HarnessProps): RollNoticeToast | null => {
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
  return result as RollNoticeToast | null;
};

interface ModalHarnessProps extends HarnessProps {
  log: RollLogEntry[];
  open: boolean;
  out: {dismiss?: () => void};
}

/** The modal hook's current entry, with its dismiss control exposed. */
const ModalHarness = ({log, viewer, open, enabled, out}: ModalHarnessProps): RollLogEntry | null => {
  const {entry, dismiss} = useRollNoticeModal(log, viewer, open, enabled);
  out.dismiss = dismiss;
  return entry;
};

const renderModal = (props: ModalHarnessProps): RollLogEntry | null => {
  mockHookIndex.value = 0;
  mockPendingEffects.length = 0;
  return (ModalHarness as (p: ModalHarnessProps) => unknown)(props) as RollLogEntry | null;
};

beforeEach(() => {
  mockHookState.length = 0;
  mockHookIndex.value = 0;
  mockPendingEffects.length = 0;
  mockStateChanged.value = false;
});

describe("roll toast", () => {
  test("a reconnect sees no backlog: the first render only records the watermark", () => {
    expect(render({log: [ENTRY({id: 7})], viewer: "GE", locale: "zh_CN"})).toBeNull();
  });

  test("one new roll of this seat is announced once", () => {
    const old = ENTRY({id: 7});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();
    expect(render({log: [old, ENTRY({id: 8, key: "gwMinorDeclined", args: {space: "belgium", roll: 2}})], viewer: "GE", locale: "zh_CN"}))
      .toMatchObject({title: "小国拒绝参战"});
  });

  test("another seat's roll stays in the log", () => {
    const old = ENTRY({id: 7});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();
    expect(render({log: [old, ENTRY({id: 8, power: "FR", args: {space: "belgium", roll: 5}})], viewer: "GE", locale: "zh_CN"}))
      .toBeNull();
  });

  test("a line logged without a power was rolled for the table, so it is announced", () => {
    const old = ENTRY({id: 7});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN"})).toBeNull();
    expect(render({log: [old, ENTRY({id: 8, key: "acwRoll", power: undefined, args: {roll: 4, drm: 2, total: 6, independent: true}})], viewer: "GE", locale: "zh_CN"}))
      .toMatchObject({title: "美国内战"});
  });

  test("a bot's own board does not toast its rolls", () => {
    const old = ENTRY({id: 7});
    expect(render({log: [old], viewer: "GE", locale: "zh_CN", enabled: false})).toBeNull();
    expect(render({log: [old, ENTRY({id: 8})], viewer: "GE", locale: "zh_CN", enabled: false})).toBeNull();
  });

  test("the modal-form rolls do not double as toasts", () => {
    const old = ENTRY({id: 7});
    expect(render({log: [old], viewer: "AU", locale: "zh_CN"})).toBeNull();
    expect(render({log: [old, ENTRY({id: 8, key: "auCitizenshipRoll", power: "AU", args: {nationality: "Hungarians", roll: 4, needed: 3, success: true}})], viewer: "AU", locale: "zh_CN"}))
      .toBeNull();
  });
});

describe("roll result dialog", () => {
  const CITIZENSHIP = (id: number): RollLogEntry => ({
    id, key: "auCitizenshipRoll", power: "AU", args: {nationality: "Hungarians", roll: 4, needed: 3, success: true},
  });
  const LOW = (id: number): RollLogEntry => ({
    id, key: "auCitizenshipRoll", power: "AU", args: {nationality: "Czechs", roll: 2, needed: 5, success: false},
  });

  test("raises the roll for this seat; another seat's is none", () => {
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, out: {}})?.id).toBe(8);
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "GE", open: true, out: {}})).toBeNull();
  });

  test("an unanswered paid roll survives a reload (a mount does not drop it)", () => {
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, out: {}})?.id).toBe(8);
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, out: {}})?.id).toBe(8);
  });

  test("dismissing one roll advances to the next", () => {
    const out: {dismiss?: () => void} = {};
    expect(renderModal({log: [LOW(9)], viewer: "AU", open: true, out})?.id).toBe(9);
    out.dismiss?.();
    expect(renderModal({log: [LOW(9)], viewer: "AU", open: true, out})).toBeNull();
    expect(renderModal({log: [LOW(9), CITIZENSHIP(10)], viewer: "AU", open: true, out})?.id).toBe(10);
  });

  test("a decision or another report holding the dialog just hides it", () => {
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: false, out: {}})).toBeNull();
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, out: {}})?.id).toBe(8);
  });

  test("a changed seat keeps its own answer: the new seat still sees its roll", () => {
    mockHookState.length = 0;
    const out: {dismiss?: () => void} = {};
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, out})?.id).toBe(8);
    out.dismiss?.();
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "GE", open: true, out})).toBeNull();
  });

  test("a bot's board raises none", () => {
    expect(renderModal({log: [CITIZENSHIP(8)], viewer: "AU", open: true, enabled: false, out: {}})).toBeNull();
  });
});
