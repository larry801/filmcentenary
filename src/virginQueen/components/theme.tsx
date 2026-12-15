import React from "react";
import "./../ui/tokens.css";
import "./../ui/ui.css";
import "./virgin-queen.css";
import {VqGroup} from "../ui";

/**
 * The VQ surface is a plain `<div>`; styling comes from the token sheet and
 * `virgin-queen.css`, not a component-library theme.  Keeping this component
 * (rather than deleting it) keeps the board and hotseat shell unchanged where
 * they wrap their content.
 */
export const VQSurface = ({children, className = ""}: React.PropsWithChildren<{className?: string}>) =>
    <div className={`vq-surface ${className}`}>{children}</div>;

export interface ActionGroupProps {
    title: string;
    /**
     * Number of actions currently available inside the group. When positive,
     * the collapsed header shows it as a badge so legal options are not hidden.
     */
    available?: number;
    /** Accessible text for the badge, e.g. "3 available". */
    availableLabel?: string;
    /** Remember the open/closed state across visits. */
    storageKey?: string;
}

export const ActionGroup = ({title, available, availableLabel, storageKey, children}: React.PropsWithChildren<ActionGroupProps>) =>
    <VqGroup title={title} available={available} availableLabel={availableLabel} storageKey={storageKey}>{children}</VqGroup>;
