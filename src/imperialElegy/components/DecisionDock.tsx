import React from "react";
import {bi} from "./boardHelpers";

export interface DecisionDockProps {
  /** One-line description of what the dock currently wants from the player. */
  summary: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  locale: "en" | "zh_CN";
  /**
   * Compact always-visible buttons (ready, pass, end impulse, continue); they
   * stay in the bar when collapsed so ending an impulse costs no extra click.
   */
  actions?: React.ReactNode;
  /** The bulky part: card choices, pending decisions, targeting instructions. */
  children?: React.ReactNode;
}

/**
 * The pinned decision dock: everything the rules require right now (pending
 * decision, required card choices, phase buttons), sticky under the app bar so
 * a tall map cannot push it out of view and collapsible to a single bar.
 */
export const DecisionDock = ({
  summary, collapsed, onToggleCollapsed, locale, actions, children,
}: DecisionDockProps) => (
  <div className="ie-dock" data-testid="ie-dock" data-collapsed={collapsed ? "true" : "false"}>
    <div className="ie-dock-bar" role="status" aria-live="polite">
      <span className="ie-dock-bar-summary" data-testid="ie-dock-summary" title={summary}>{summary}</span>
      {actions}
      <button
        type="button"
        className="ie-dock-toggle"
        data-testid="ie-dock-toggle"
        aria-expanded={collapsed ? "false" : "true"}
        onClick={onToggleCollapsed}
      >
        {collapsed ? bi(locale, "Expand", "展开") : bi(locale, "Collapse", "收起")}
      </button>
    </div>
    {!collapsed && (children === undefined || children === null ? null : (
      <div className="ie-dock-body">{children}</div>
    ))}
  </div>
);
