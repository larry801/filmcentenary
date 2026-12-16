/**
 * The board's one dialog primitive: backdrop, frame, title bar, focus trap and
 * the `data-dismissible` contract the stylesheet and suites read. Callers pass
 * their own test ids so the `ie-choice-*` anchors keep working.
 *
 * A blocker gets no Escape handler, so `useFocusTrap` holds Escape instead of
 * closing the dialog.
 */
import React from "react";
import {bi} from "./boardHelpers";
import {Icon} from "./Icon";
import {useFocusTrap} from "./useFocusTrap";

/** An inline body has no open/close lifecycle of its own. Distinct from a no-op close. */
export const STAY_IN_ARCHIVE: () => void = () => undefined;
export interface ModalProps {
  /** Whether the dialog is on screen at all. */
  open: boolean;
  /** A blocker cannot be closed; a dismissible dialog may be. */
  dismissible: boolean;
  locale: "en" | "zh_CN";
  title: string;
  onClose: () => void;
  /** The dialog element's test id (`role="dialog"`). */
  testId: string;
  backdropTestId?: string;
  closeTestId?: string;
  requiredTestId?: string;
  /** Shown in the title bar instead of ✕ for a blocker. */
  requiredLabel?: string;
  /**
   * A blocker may be folded out of the way without answering: the collapse
   * button hides the frame while the decision stays owed, and the host keeps
   * the reopen affordance.
   */
  collapseTestId?: string;
  collapseTitle?: string;
  collapseLabel?: string;
  onCollapse?: () => void;
  /** Footer content; only rendered for a dismissible dialog. */
  footer?: React.ReactNode;
  /** Docking an open result in the archive: same body, no modal role or focus trap. */
  presentation?: "dialog" | "report";
  /** Controls for the title bar beside the required label (the blocker's escape hatch). */
  headerActions?: React.ReactNode;
  /** Extra class on the dialog frame (a wider decision dialog, for example). */
  className?: string;
  children?: React.ReactNode;
}

export const Modal = ({
  open, dismissible, locale, title, onClose,
  testId, backdropTestId, closeTestId, requiredTestId, requiredLabel,
  collapseTestId, collapseTitle, collapseLabel, onCollapse, headerActions,
  footer, className = "", children, presentation = "dialog",
}: ModalProps) => {
  const dialog = presentation === "dialog" && onClose !== STAY_IN_ARCHIVE;
  // `onEscape` stays undefined for a blocker: `useFocusTrap` then swallows Esc
  // instead of closing the dialog.
  const dialogRef = useFocusTrap<HTMLDivElement>({
    active: dialog && open,
    onEscape: dialog && dismissible ? onClose : undefined,
  });

  if (!open) return null;

  return (
    <div
      className={dialog ? "ie-choice-backdrop" : "ie-report-dock"}
      data-testid={backdropTestId}
      // Only a dismissible dialog closes on a backdrop click; a blocker must be
      // answered, so a stray tap outside must not read as "cancel".
      onClick={dialog && dismissible ? (event) => { if (event.target === event.currentTarget) onClose(); } : undefined}
    >
      <div
        ref={dialogRef}
        className={`${dialog ? "ie-choice-modal" : "ie-report-body"}${className === "" ? "" : ` ${className}`}`}
        data-testid={testId}
        data-dismissible={dismissible ? "true" : "false"}
        {...(dialog ? {role: "dialog", "aria-modal": true, "aria-label": title} : {"aria-label": title})}
      >
        <header className="ie-choice-head">
          <h2 className="ie-choice-title">{title}</h2>
          {dismissible ? (
            <button
              type="button"
              className="ie-btn secondary"
              data-testid={closeTestId}
              onClick={onClose}
              aria-label={bi(locale, "Close", "关闭")}
              title={bi(locale, "Close (Esc)", "关闭（Esc）")}
            >
              {dialog ? "✕" : <Icon name="close" size={16}/>}
            </button>
          ) : (
            <span className="ie-choice-required">
              <span className="ie-muted" data-testid={requiredTestId}>
                {requiredLabel ?? bi(locale, "This choice is required.", "此项为必选。")}
              </span>
              {headerActions}
              {onCollapse !== undefined && (
                <button
                  type="button"
                  className="ie-btn secondary"
                  data-testid={collapseTestId}
                  title={collapseTitle ?? bi(locale, "Collapse and answer later from the Orders panel", "收起后从指令面板作答")}
                  onClick={onCollapse}
                >
                  {collapseLabel ?? bi(locale, "Collapse", "收起")}
                </button>
              )}
            </span>
          )}
        </header>
        <div className="ie-choice-body">{children}</div>
        {dismissible && footer !== undefined && <footer className="ie-choice-foot">{footer}</footer>}
      </div>
    </div>
  );
};
