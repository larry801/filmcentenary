/**
 * One action row shared by the space list, the off-map list and the folded
 * refusals: label on the left, printed cost on the right, and — while refused —
 * the reason beneath.  The static ids (`ie-action-<id>`, legacy `ie-gw-*`) are
 * addressed by the suites, so every host passes its own namespace.
 */
import React from "react";
import type {SpaceAction} from "./actionAvailability";

/** Historic test ids for rows that used to be buttons; the e2e, bot and control specs address them. */
const LEGACY_ACTION_IDS: Partial<Record<SpaceAction["id"], string>> = {
  gwMarch: "ie-gw-march",
  gwRail: "ie-gw-rail",
  gwDeploy: "ie-gw-deploy-action",
  gwElite: "ie-gw-elite-corps",
  gwNaval: "ie-gw-naval",
  refit: "ie-gw-refit",
  refitFleet: "ie-refit-fleet",
  deployReserves: "ie-deploy-reserves",
};

export interface ActionRowProps {
  item: SpaceAction;
  /** Namespace for this row's test ids, e.g. `ie-`, `ie-war-` or `ie-spaceless-`. */
  testIdPrefix?: string;
  /** The cheapest legal row on the surface; at most one row is filled. */
  primary?: boolean;
}

export const ActionRow = ({item, testIdPrefix = "ie-", primary = false}: ActionRowProps) => {
  const legacy = LEGACY_ACTION_IDS[item.id];
  return (
    <div
      className={`ie-action${item.enabled ? " ie-action-legal" : ""}`}
      data-testid={`${testIdPrefix}action-${item.uid ?? item.id}`}
      data-legacy-testid={legacy}
      data-enabled={item.enabled ? "true" : "false"}
    >
      {/*
        One accent per surface (UI.md §5): the cheapest legal row is filled,
        all others outlined — a filled refused row reads as pressable.
      */}
      <button
        type="button"
        // The available strip keeps its compact rows; the folded refused rows
        // keep their printed size so their reasons stay legible.
        className={primary
          ? "ie-btn ie-btn-xs"
          : item.enabled ? "ie-btn secondary ie-btn-xs" : "ie-btn secondary"}
        // Keep the replaced control's name (`ie-gw-march`, …); otherwise the wrapper and `ie-action-now-<id>` address it.
        data-testid={legacy !== undefined
          ? `${testIdPrefix}${legacy.replace(/^ie-/, "")}`
          : (item.enabled ? `${testIdPrefix}action-now-${item.uid ?? item.id}` : undefined)}
        disabled={!item.enabled}
        title={item.reason ?? item.label}
        onClick={() => { if (item.enabled) item.run(); }}
      >
        <span className="ie-action-label">{item.label}</span>
        {(item.cost > 0 || item.extra !== undefined) && (
          <span className="ie-action-meta">
            {item.cost > 0 && <span className="ie-action-cost" aria-hidden="true"> · {item.cost} CP</span>}
            {item.extra !== undefined && <span className="ie-action-cost" aria-hidden="true"> · {item.extra}</span>}
          </span>
        )}
      </button>
      {/* The hint is live status (reserve strengths), visible whether the row is
          legal or refused; the reason below is the refusal itself. */}
      {item.hint !== undefined && (
        <span className="ie-action-hint" data-testid={`${testIdPrefix}action-hint-${item.uid ?? item.id}`}>
          {item.hint}
        </span>
      )}
      {/* The reason is a block, not a title: the restriction must be legible on
          a phone, where a tooltip needs a pointer. */}
      {!item.enabled && item.reason !== undefined && <span className="ie-action-reason">{item.reason}</span>}
    </div>
  );
};
