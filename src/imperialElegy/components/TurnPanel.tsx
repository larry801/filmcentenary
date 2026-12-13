/**
 * The turn panel right of the map: CP readout and phase buttons (the one exit of
 * an impulse, 12.0) plus the Orders/War/Log tabs. A decision or battle replaces
 * the Orders body. Historic `ie-dock*` ids stay as test anchors.
 */
import React from "react";
import {ieT} from "./i18n";
import {bi} from "./boardHelpers";
import type {PhaseAction} from "./PhaseActions";
import {useRovingTabs} from "./useRovingTabs";

import type {ActionHint} from "./actionHints";

export interface TurnPanelProps {
  externalNav?: boolean;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  /** CP left this impulse (the head readout, `ie-command-cp`). */
  cp: number;
  phaseActions: PhaseAction[];
  phaseLabel: string;
  activeLabel: string;
  turn: number;
  /** The frozen GW clock ("大战 · GW 2"); `G.turn` stops at the outbreak. */
  turnLabel?: string;
  /** One-line "what now". */
  summary: string;
  /** The concrete next click under the summary (summary = rule, these = control). */
  nextSteps?: ActionHint[];
  /** A decision or battle is open, so Orders shows it instead of actions. */
  hasDecision: boolean;
  /** Phone redesign: CSS hides the tab strip and bodies (never unmounts them). */
  decisionOnlyOnPhone?: boolean;
  decisionBadge?: boolean;
  warBadge?: React.ReactNode;
  tabs: {
    hand?: React.ReactNode;
    mat?: React.ReactNode;
    action: React.ReactNode;
    war: React.ReactNode;
    log: React.ReactNode;
  };
  /** The live `confirmActions` preference, forwarded to the phase buttons. */
  confirmActions?: boolean;
  /** Tab driven from the board (the track strip's references, testing). */
  activeTab?: string;
  onTabChange?: (tab: string) => void;
}

export const TurnPanel = ({
  locale, t, cp, phaseActions, phaseLabel, activeLabel, turn, turnLabel, summary, nextSteps, hasDecision,
  decisionOnlyOnPhone = false, decisionBadge = false, warBadge, tabs, activeTab, onTabChange,
  confirmActions, externalNav = false,
}: TurnPanelProps) => {
  const [internal, setInternal] = React.useState("action");
  const active = activeTab ?? internal;
  const choose = (key: string) => {
    if (onTabChange) onTabChange(key);
    else setInternal(key);
  };
  const keys = ["action", ...(tabs.hand ? ["hand"] : []), "war", "log", ...(tabs.mat ? ["mat"] : [])];
  const selected = keys.includes(active) ? active : "action";
  const roving = useRovingTabs(keys, selected, choose);

  const labels: Record<string, string> = {
    action: hasDecision ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令"),
    hand: bi(locale, "Hand", "手牌"),
    mat: bi(locale, "Mat", "面板"),
    war: bi(locale, "War", "战局"),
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
      <div className="ie-dock-bar">
        <span className="ie-dock-bar-summary" data-testid="ie-dock-summary" title={summary}>{summary}</span>
        <span className="ie-command-phase" data-testid="ie-tp-phase">{phaseLabel}</span>
        <span className="ie-command-turn" data-testid="ie-command-turn">{turnLabel ?? `${t.turn} ${turn}`}</span>
        <span className="ie-command-active">{activeLabel}</span>
      </div>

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
          {key === "action" && nextSteps && nextSteps.length > 0 && (
            <details className="ie-next-step" data-testid="ie-next-step">
              <summary>{summary}</summary>
              {nextSteps.map((hint) => <div key={hint.key} className="ie-next-step-line">{hint.text}</div>)}
            </details>
          )}
          {tabs[key as keyof typeof tabs]}
        </div>
      ))}
    </aside>
  );
};
