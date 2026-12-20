/**
 * 12.2 / 22.5: the actions that need no space, printed once beside the board
 * rather than inside every space's list. A reserve army (and Poland's, 22.5) is
 * built into an off-map holding box, so `moves.recruit`/`moves.polishRecruit`
 * take no space for it; the rows come from `spacelessActionRows`, so the gates,
 * costs and printed reasons are the engine's own.
 *
 * The player panel's reserve figure is this component's remaining host; the
 * Orders page folds the same legal rows into its one available list and the
 * refused ones into the unavailable disclosure (both still under the
 * `ie-spaceless-` namespace).
 */
import React from "react";
import type {SpaceAction} from "./actionAvailability";
import {bi} from "./boardHelpers";
import {ActionRow} from "./ActionRow";

export interface SpacelessActionsProps {
  locale: "en" | "zh_CN";
  rows: SpaceAction[];
  /** Namespace: the two hosts are mounted together, so addresses must not collide. */
  testIdPrefix: string;
  /** One-line form for the player panel, which has no room for a block. */
  compact?: boolean;
}

/** The two rows, each a button with its cost and, when refused, its reason. */
export const SpacelessActions = ({locale, rows, testIdPrefix, compact = false}: SpacelessActionsProps) => {
  const title = bi(locale, "No space needed", "无需地点");
  if (rows.length === 0) return null;
  return (
    <div className={`ie-spaceless${compact ? " ie-spaceless-compact" : ""}`} data-testid={`${testIdPrefix}spaceless`}>
      <span className="ie-spaceless-title">{title}</span>
      <div className="ie-actions-grid">
        {rows.map((row) => (
          <ActionRow key={row.uid ?? row.id} item={row} testIdPrefix={testIdPrefix}/>
        ))}
      </div>
    </div>
  );
};
