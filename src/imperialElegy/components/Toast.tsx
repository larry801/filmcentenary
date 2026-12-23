/**
 * The board's polite rejection notice.
 *
 * boardgame.io answers a refused move with a bare `INVALID_MOVE`, so the screen
 * would otherwise just not change.  The board wraps its moves and raises this
 * notice with the action it tried and the best reason the UI already computed.
 *
 * `role="status"` + `aria-live="polite"`: announced without stealing focus, never
 * blocking a click; it dismisses itself so notices cannot pile up.
 */
import React from "react";
import {Icon} from "./Icon";
import {bi} from "./boardHelpers";

export interface ToastProps {
  toast: {title: string; body?: string; tone: "info" | "warn" | "error"} | null;
  locale: "en" | "zh_CN";
  onDismiss: () => void;
  /**
   * A notice drawn from a log line offers to open that line: the button is the
   * affordance (the notice itself stays a status, not a control) and holding it
   * up longer gives the reader time to reach it.
   */
  action?: {label: string; onClick: () => void};
  /** How long a notice stays up before it removes itself. */
  timeoutMs?: number;
}

const TONE_GLYPH: Record<"info" | "warn" | "error", string> = {info: "i", warn: "!", error: "×"};

/**
 * The "Show in the log" affordance for a notice that quotes a log line: the
 * label in the reader's language and the line to open.  A refusal has no line,
 * so it gets no action — the host passes this straight to {@link Toast}.
 */
export const toastLogAction = (
  toast: {logEntryId?: number} | null,
  locale: "en" | "zh_CN",
): {label: string; logEntryId: number} | null => {
  const id = toast?.logEntryId;
  if (typeof id !== "number") return null;
  return {label: bi(locale, "Show in the log", "查看记录"), logEntryId: id};
};

/** A notice with an action outlives a plain one: the reader may want to press it. */
export const TOAST_TIMEOUT_MS = 4500;
export const TOAST_ACTION_TIMEOUT_MS = 8000;

export const Toast = ({toast, locale, onDismiss, action, timeoutMs}: ToastProps) => {
  const resolvedTimeout = timeoutMs ?? (action === undefined ? TOAST_TIMEOUT_MS : TOAST_ACTION_TIMEOUT_MS);
  const [hovered, setHovered] = React.useState(false);

  React.useEffect(() => {
    if (toast === null || hovered) return;
    const timer = setTimeout(onDismiss, resolvedTimeout);
    return () => clearTimeout(timer);
  }, [toast, hovered, onDismiss, resolvedTimeout]);

  React.useEffect(() => {
    if (toast === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toast, onDismiss]);

  if (toast === null) return null;
  return (
    <div
      className={`ie-toast ie-toast-${toast.tone}`}
      data-testid="ie-toast"
      data-tone={toast.tone}
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <span className="ie-toast-glyph" aria-hidden="true">{TONE_GLYPH[toast.tone]}</span>
      <div className="ie-toast-text">
        <div className="ie-toast-title">{toast.title}</div>
        {toast.body !== undefined && toast.body !== "" && <div className="ie-toast-body">{toast.body}</div>}
        {action !== undefined && (
          <button
            type="button"
            className="ie-toast-action"
            data-testid="ie-toast-action"
            onClick={() => {
              // The notice has done its job once the line is open: close it in
              // the same click, so the reader is not left with two copies.
              onDismiss();
              action.onClick();
            }}
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="ie-toast-close"
        data-testid="ie-toast-close"
        aria-label={bi(locale, "Dismiss the notice", "关闭提示")}
        title={bi(locale, "Dismiss (Esc)", "关闭（Esc）")}
        onClick={onDismiss}
      >
        <Icon name="close" size={16}/>
      </button>
    </div>
  );
};
