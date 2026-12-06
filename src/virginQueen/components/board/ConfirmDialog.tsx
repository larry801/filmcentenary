import React from "react";
import {VqButton, VqDialog, VqText} from "../../ui";

export interface ConfirmDialogProps {
    open: boolean;
    /** Title of the confirmation, e.g. "End this impulse?". */
    title: string;
    /** Optional one-line explanation shown under the title. */
    message?: string;
    /** Label of the button that performs the action. */
    confirmLabel: string;
    /** Label of the button that dismisses the dialog. */
    cancelLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
}

/**
 * Small textual confirmation used before ending a turn.  Rendered at the root
 * of the board so it is never clipped by a scrolling panel.
 */
export const ConfirmDialog = ({
    open, title, message, confirmLabel, cancelLabel, onConfirm, onCancel,
}: ConfirmDialogProps) => (
    <VqDialog open={open} title={title} onClose={onCancel}
        actions={<>
            <VqButton onClick={onCancel}>{cancelLabel}</VqButton>
            <VqButton variant="primary" onClick={onConfirm} autoFocus>{confirmLabel}</VqButton>
        </>}>
        {message !== undefined && <VqText variant="caption">{message}</VqText>}
    </VqDialog>
);
