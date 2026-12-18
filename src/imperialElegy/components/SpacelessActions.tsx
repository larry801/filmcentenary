/**
 * 12.2 / 22.5: the actions that need no space, printed once beside the board
 * rather than inside every space's list. A reserve army (and Poland's, 22.5) is
 * built into an off-map holding box, so `moves.recruit`/`moves.polishRecruit`
 * take no space for it; the rows come from `spacelessActionRows`, so the gates,
 * costs and printed reasons are the engine's own.
 *
 * Two hosts share this: the Orders actions page (once, above the space list) and
 * the player panel's reserve figure (a compact copy). Both read the same rows.
 */
import React from "react";
import type {SpaceAction} from "./actionAvailability";
import {bi} from "./boardHelpers";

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
          <div key={row.uid ?? row.id} className={`ie-action${row.enabled ? " ie-action-legal" : ""}`}
            data-testid={`${testIdPrefix}action-${row.uid ?? row.id}`} data-enabled={row.enabled ? "true" : "false"}>
            <button
              type="button"
              className={row.enabled ? "ie-btn secondary ie-btn-xs" : "ie-btn secondary"}
              data-testid={row.enabled ? `${testIdPrefix}action-now-${row.uid ?? row.id}` : undefined}
              disabled={!row.enabled}
              title={row.reason ?? row.label}
              onClick={() => { if (row.enabled) row.run(); }}
            >
              {row.label}
              {row.cost > 0 && <span className="ie-action-cost" aria-hidden="true"> · {row.cost} CP</span>}
            </button>
            {!row.enabled && row.reason !== undefined && <span className="ie-action-reason">{row.reason}</span>}
          </div>
        ))}
      </div>
    </div>
  );
};
