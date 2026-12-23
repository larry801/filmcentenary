/**
 * The notice's "Show in the log" action.  A notice that quotes a log line (a
 * roll, a random discard) carries that line's id; the toast draws one button,
 * presses it in the same click and leaves the notice as a status, not a control.
 * Static markup only (Jest here has no DOM), so the wiring is asserted by shape.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Toast, TOAST_ACTION_TIMEOUT_MS, TOAST_TIMEOUT_MS, toastLogAction} from "./Toast";

const render = (over: Partial<React.ComponentProps<typeof Toast>> = {}): string =>
  renderToStaticMarkup(
    <Toast
      toast={{title: "扩大公民权", body: "掷出 4（需要 3）：成功。", tone: "info"}}
      locale="zh_CN"
      onDismiss={() => undefined}
      {...over}
    />,
  );

describe("the toast's log action", () => {
  test("a plain notice has no action button", () => {
    expect(render()).not.toContain('data-testid="ie-toast-action"');
  });

  test("a notice that quotes a log line offers to open it", () => {
    const html = render({action: {label: "查看记录", onClick: () => undefined}});
    expect(html).toContain('data-testid="ie-toast-action"');
    expect(html).toContain("查看记录");
    // The notice itself stays a status: the button is the only control besides ✕.
    expect(html).toMatch(/role="status"/);
  });

  test("the action's label comes from the caller, in the reader's language", () => {
    expect(render({locale: "en", action: {label: "Show in the log", onClick: () => undefined}}))
      .toContain("Show in the log");
  });

  test("a notice with an action stays up longer than a plain one", () => {
    expect(TOAST_ACTION_TIMEOUT_MS).toBeGreaterThan(TOAST_TIMEOUT_MS);
  });
});

describe("toastLogAction", () => {
  test("a notice quoting a log line gets the jump action, labelled for the reader", () => {
    expect(toastLogAction({logEntryId: 41}, "zh_CN")).toEqual({label: "查看记录", logEntryId: 41});
    expect(toastLogAction({logEntryId: 41}, "en")).toEqual({label: "Show in the log", logEntryId: 41});
  });

  test("a refusal or a missing notice gets none", () => {
    expect(toastLogAction(null, "zh_CN")).toBeNull();
    expect(toastLogAction({}, "zh_CN")).toBeNull();
    expect(toastLogAction({logEntryId: undefined}, "zh_CN")).toBeNull();
  });
});
