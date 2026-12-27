/**
 * The turn panel holds the Orders/War/Tracks/Log tabs. A decision or battle replaces
 * the Orders body. Historic `ie-dock*` ids stay as test anchors.
 *
 * Tracks (8.0's MPIT matrix beside the printed Alliance Track) is a desktop page, so
 * its body is optional: a phone opens the same panel as a sheet from the map's View
 * menu instead, and the dock's tab bar is one 44 px tab short of holding it.
 */
import React from "react";
import {bi} from "./boardHelpers";
import {useRovingTabs} from "./useRovingTabs";

export interface TurnPanelProps {
  externalNav?: boolean;
  locale: "en" | "zh_CN";
  /** A decision or battle is open, so Orders shows it instead of actions. */
  hasDecision: boolean;
  /** Phone redesign: CSS hides the tab strip and bodies (never unmounts them). */
  decisionOnlyOnPhone?: boolean;
  decisionBadge?: boolean;
  warBadge?: React.ReactNode;
  tabs: {
    hand?: React.ReactNode;
    panel?: React.ReactNode;
    action: React.ReactNode;
    war: React.ReactNode;
    /** The Alliance Track and the MPIT matrix. Desktop only: a phone gets the sheet. */
    tracks?: React.ReactNode;
    log: React.ReactNode;
  };
  /** Tab driven from the board (the track strip's references, testing). */
  activeTab?: string;
  onTabChange?: (tab: string) => void;
}

export const TurnPanel = ({
  locale, hasDecision,
  decisionOnlyOnPhone = false, decisionBadge = false, warBadge, tabs, activeTab, onTabChange,
  externalNav = false,
}: TurnPanelProps) => {
  const [internal, setInternal] = React.useState("action");
  const active = activeTab ?? internal;
  const choose = (key: string) => {
    if (onTabChange) onTabChange(key);
    else setInternal(key);
  };
  const keys = ["action", ...(tabs.hand ? ["hand"] : []), ...(tabs.panel ? ["panel"] : []), "war",
    ...(tabs.tracks ? ["tracks"] : []), "log"];
  const selected = keys.includes(active) ? active : "action";
  const roving = useRovingTabs(keys, selected, choose);

  const labels: Record<string, string> = {
    action: hasDecision ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
    hand: bi(locale, "Hand", "手牌"),
    panel: bi(locale, "Panel", "面板"),
    war: bi(locale, "War", "战局"),
    tracks: bi(locale, "Tracks", "轨道"),
    log: bi(locale, "Log", "记录"),
  };

  return (
    <aside
      id="ie-dock"
      className={`ie-turn-panel${decisionOnlyOnPhone ? " ie-turn-panel-decision" : ""}`}
      data-testid="ie-dock"
      data-collapsed="false"
      data-decision-only={decisionOnlyOnPhone ? "true" : "false"}
      aria-label={bi(locale, "Turn panel", "回合面板")}
    >
      {!externalNav && <div className="ie-turn-tabs" role="tablist" aria-label={bi(locale, "Turn panel sections", "回合面板分页")}>
        {keys.map((key) => {
          const isSelected = key === selected;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`ie-turn-tab-${key}`}
              aria-selected={isSelected}
              aria-controls={`ie-turn-panel-${key}`}
              className={`ie-turn-tab${key === "action" && hasDecision ? " urgent" : ""}`}
              data-testid={`ie-turn-tab-${key}`}
              {...roving(key)}
              onClick={() => choose(key)}
            >
              {labels[key]}
              {key === "action" && decisionBadge && <span className="ie-turn-tab-badge" aria-label={bi(locale, "Your decision", "你的决策")}>!</span>}
              {key === "war" && warBadge !== undefined && <span className="ie-turn-tab-badge">{warBadge}</span>}
            </button>
          );
        })}
      </div>}

      {keys.map((key) => (
        <div
          key={key}
          id={`ie-turn-panel-${key}`}
          tabIndex={-1}
          role={externalNav && key === "action" && !hasDecision ? undefined : "tabpanel"}
          aria-labelledby={externalNav && key === "action" && !hasDecision ? undefined : `ie-turn-tab-${key}`}
          className={key === "action" ? "ie-turn-body ie-turn-body-action" : `ie-turn-body ie-turn-body-${key}`}
          data-testid={`ie-turn-panel-${key}`}
          // Inactive bodies stay mounted (hidden) so bot effects ignore the tab.
          hidden={key !== selected}
        >
          {tabs[key as keyof typeof tabs]}
        </div>
      ))}
    </aside>
  );
};
