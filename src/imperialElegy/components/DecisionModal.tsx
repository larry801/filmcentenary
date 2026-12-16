/**
 * A decision the rules are waiting on, raised as a modal over the same
 * `DecisionBody` the Orders panel renders. It cannot be dismissed (no ✕, no
 * backdrop click, Escape held) but can be collapsed while the decision stays
 * owed; only the seat being looked at raises it, because a hotseat mounts six
 * boards at once and `useFocusTrap` would steal the keyboard of the visible one.
 * Other seats' decisions are informed in a side queue, never a dialog.
 */
import React from "react";
import {bi} from "./boardHelpers";
import {Modal} from "./Modal";
import {DecisionBody} from "./PendingPanel";
import type {PendingPanelProps} from "./PendingPanel";

export interface DecisionModalProps extends Omit<PendingPanelProps, "dock" | "inModal"> {
  /** Whether a decision is owed and on screen for this seat. */
  open: boolean;
  /** Fold the dialog out of the way; the decision stays owed. */
  onCollapse?: () => void;
  /** Repeats the dock's Undo in the title bar, which the dialog covers. */
  onUndo?: () => void;
}

export const DecisionModal = ({open, locale, t, onCollapse, onUndo, ...body}: DecisionModalProps) => {
  // A report may stay mounted while the round advances. Eligibility is checked at
  // the modal itself too: another seat's choice must neither trap focus nor show
  // answer buttons, with or without a surrounding layout.
  if (!open || !body.canDecide || body.pending === null || body.viewer === null ||
    body.pending.power !== body.viewer) return null;
  return (
  <Modal
    open
    // A decision must be answered: no ✕, no backdrop dismiss, Escape is held.
    dismissible={false}
    locale={locale}
    title={t.yourDecision}
    onClose={() => undefined}
    testId="ie-decision-modal"
    backdropTestId="ie-decision-modal-backdrop"
    requiredTestId="ie-decision-required"
    requiredLabel={bi(locale, "This decision is required.", "此项决策为必选。")}
    headerActions={onUndo === undefined ? undefined : (
      <button
        type="button"
        className="ie-btn secondary"
        data-testid="ie-decision-undo"
        title={t.undoTitle}
        onClick={onUndo}
      >
        {t.undo}
      </button>
    )}
    collapseTestId="ie-decision-collapse"
    collapseLabel={bi(locale, "Collapse", "收起")}
    collapseTitle={bi(locale, "Collapse to inspect the board — the decision stays owed",
      "收起以查看态势——决策仍待答")}
    onCollapse={onCollapse}
    className="ie-decision-modal"
  >
    <DecisionBody {...body} locale={locale} t={t} inModal/>
  </Modal>
  );
};
