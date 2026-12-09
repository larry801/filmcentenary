/**
 * A required card choice, raised as a modal: the diplomacy step (pick one of
 * your home cards) or the end step (keep one of three National Goals).  Both
 * are blockers, so they are their own dialog rather than a panel in the Orders
 * body.
 *
 * The home-card choice cannot be dismissed; the Goal pick may be closed, and
 * closing keeps the first Goal as the printed hint promises.  Focus is trapped,
 * Escape closes only what may be closed, and focus returns to the opener.  The
 * body is `HandChoices` and the shell the shared `Modal`, so the card choice
 * and the decision dialog cannot drift apart.
 */
import React from "react";
import {bi} from "./boardHelpers";
import {Modal} from "./Modal";

export interface CardChoiceModalProps {
  /** Whether a required choice is on screen at all. */
  open: boolean;
  /** A blocker cannot be closed; a dismissible choice may be. */
  dismissible: boolean;
  /** The choice form (`HandChoices`). */
  children?: React.ReactNode;
  locale: "en" | "zh_CN";
  title: string;
  /**
   * Footer button label.  Closing the Goal pick keeps the first Goal; closing
   * the home-card dialog only hides a choice that stays owed.
   */
  continueLabel?: string;
  onClose: () => void;
}

export const CardChoiceModal = ({open, dismissible, children, locale, title, continueLabel, onClose}: CardChoiceModalProps) => (
  <Modal
    open={open}
    dismissible={dismissible}
    locale={locale}
    title={title}
    onClose={onClose}
    testId="ie-choice-modal"
    backdropTestId="ie-choice-modal-backdrop"
    closeTestId="ie-choice-close"
    requiredTestId="ie-choice-required"
    footer={(
      <button
        type="button"
        className="ie-btn"
        data-testid="ie-choice-continue"
        onClick={onClose}
      >
        {continueLabel ?? bi(locale, "Continue with the first Goal", "继续（保留第一张目标）")}
      </button>
    )}
  >
    {children}
  </Modal>
);
