import React from "react";
import {SongJinnGame} from "../../constant/general";
import {DecisionView} from "../../ui/decision";
import {DecisionBody} from "../../ui/DecisionBody";
import {Icon, SjChip} from "../../ui/primitives";
import {CombatSheet} from "./CombatSheet";

export const DecisionDock = ({
  G,
  decision,
}: {
  G: SongJinnGame;
  decision: DecisionView | null;
}) => {
  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    setCollapsed(false);
  }, [decision?.id]);

  if (decision === null && !G.combat.ongoing) return null;

  return (
    <section
      className="sj-decision"
      data-collapsed={collapsed ? "true" : "false"}
      data-testid="sj-decision"
      aria-label="当前决策"
    >
      <header className="sj-decision-head">
        {decision !== null && <SjChip tone="owed">待办</SjChip>}
        <h2 className="sj-decision-title">
          {decision === null ? `战斗 · ${G.combat.phase}` : decision.title}
        </h2>
        {decision !== null && <span className="sj-decision-owner">{decision.ownerLabel}</span>}
        <button
          type="button"
          className="sj-icon-btn"
          aria-label={collapsed ? "展开决策" : "收起决策"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          <Icon name="chevron" />
        </button>
      </header>
      <div className="sj-decision-body">
        {G.combat.ongoing && <CombatSheet G={G} />}
        {decision !== null && (
          <DecisionBody key={decision.id} decision={decision} onSubmit={decision.submit} />
        )}
      </div>
    </section>
  );
};
