/**
 * The six-power overview: one card per power, its own national characteristics
 * first and the public counters underneath, so the six can be compared sideways.
 *
 * Which of these are private is the caller's call: `DashboardPanel` prints the
 * home card, the industry card, the CP chain and the seat's own National Goals for
 * the viewer's own card only, so the overview is identical for every reader and
 * never leaks a seat's private cards.
 */
import React from "react";
import {ImperialElegyState, Power} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {GOALS_BY_ID} from "../constant/goals";
import {IEBadge, IEChip, IEPanel} from "./theme";
import {RuleRef} from "./RuleRef";
import type {IEStrings} from "./i18n";
import {POWER_KEYS, allianceBoxLabel, bi, powerOrMinorLabel} from "./boardHelpers";
import {reserveStrength, reserveStrengthLabel} from "./reserveSummary";
import {auFormedForState, seatPowerName} from "./seatNames";
import {powerProjectionHint} from "./flashpointHints";
import {NationalFeatureSummary} from "./NationalFeatures";
import {goalProgressDetail} from "./goalProgress";

export interface DashboardPanelProps {
  G: ImperialElegyState;
  active: Power;
  viewer: Power | null;
  locale: "en" | "zh_CN";
  t: IEStrings;
  handCounts: Partial<Record<Power, number>>;
  goalCounts: Partial<Record<Power, number>>;
  homeCardTitle: (id: string) => string;
  minorMarkerRows: [string, number][];
}

/** One power's public card: name and badges, national characteristics, then counters. */
export const PowerOverviewCard = ({G, power: p, active, viewer, locale, t, handCounts, goalCounts, homeCardTitle}: {
  G: ImperialElegyState;
  power: Power;
  active: Power;
  viewer: Power | null;
  locale: "en" | "zh_CN";
  t: IEStrings;
  handCounts: Partial<Record<Power, number>>;
  goalCounts: Partial<Record<Power, number>>;
  homeCardTitle: (id: string) => string;
}) => {
  const def = POWER_DEFS[p];
  const state = G.powers[p];
  // 3.3.1: projection is public (the flashpoint summary awards domination).
  const projection = powerProjectionHint(G, p, locale);
  const reserveBalance = reserveStrength(G, p);
  const reserveLabel = reserveStrengthLabel(locale, reserveBalance);
  const own = p === viewer;
  return (
    <div
      key={p}
      className={`ie-power${p === active ? " active" : ""}${state.eliminated ? " eliminated" : ""}`}
      data-testid={`ie-power-${p}`}
      data-own={own ? "true" : "false"}
    >
      <div className="ie-power-head">
        <span className={`ie-power-pip ie-power-pip-${p.toLowerCase()}`} aria-hidden="true"/>
        <span className="ie-power-name">{seatPowerName(t, p, locale, auFormedForState(G))}</span>
        <span>
          {state.eliminated && <IEBadge tone="warn">{t.eliminated}</IEBadge>}
          <IEBadge tone={p.toLowerCase()}>{state.alliance === "neutral" ? t.neutral : allianceBoxLabel(locale, state.alliance)}</IEBadge>
        </span>
      </div>
      {/* The seat's own rules lead the card, then the public counters. */}
      <NationalFeatureSummary G={G} power={p} locale={locale}/>
      <dl className="ie-power-stats" data-testid={`ie-power-stats-${p}`}>
        {/* The figures a player compares sideways first. */}
        <div className="ie-power-stats-primary">
          <div className="ie-power-metric"><dt>{t.stability}</dt><dd>{state.stability}</dd></div>
          <div className="ie-power-metric">
            <dt>{t.manpower}</dt>
            <dd>{state.manpower}{state.secondaryManpower !== undefined ? `/${state.secondaryManpower}` : ""}</dd>
          </div>
          <div className="ie-power-metric"><dt>{t.industry}</dt><dd>{state.industry}</dd></div>
          <div className="ie-power-metric"><dt>{t.vp}</dt><dd>{state.vp}</dd></div>
        </div>
        {/* The rest of the public record, in a quieter two-column grid. */}
        <div className="ie-power-stats-secondary">
          <div className="ie-power-metric"><dt>{t.territorialKeys}</dt><dd>{state.territorialKeys}</dd></div>
          <div className="ie-power-metric"><dt>{t.colonialKeys}</dt><dd>{state.colonialKeys}</dd></div>
          {state.arabKeys !== undefined && (
            <div className="ie-power-metric"><dt>{t.arabKeys}</dt><dd>{state.arabKeys}</dd></div>
          )}
          <div
            className="ie-power-metric"
            data-testid={`ie-dash-projection-${p}`}
            data-leader={projection.dominates ? "true" : undefined}
            title={`${projection.detail} — ${projection.standing}`}
          >
            <dt>{bi(locale, "Power projection", "力量投射")}</dt>
            <dd>{projection.dominates ? <b>{projection.value}</b> : projection.value}</dd>
          </div>
          <div
            className="ie-power-metric"
            data-testid={`ie-dash-reserves-${p}`}
            data-full={reserveBalance.full}
            data-reduced={reserveBalance.reduced}
            title={state.reserves.length > 0 ? reserveLabel : undefined}
          >
            <dt>{t.reserves}</dt>
            <dd>
              {state.reserves.length}
              {state.reserves.length > 0 && <span className="ie-power-metric-sub">（{reserveLabel}）</span>}
            </dd>
          </div>
          {/* 25.1 discards every action card at the outbreak, so hand size
              (and the 12.14 chain chip) stops printing in the Great War. */}
          {!G.gw?.active && (
            <div className="ie-power-metric" data-testid={`ie-dash-hand-${p}`}>
              <dt>{t.hand}</dt><dd>{handCounts[p] ?? state.hand.length}</dd>
            </div>
          )}
          <div className="ie-power-metric"><dt>{t.goals}</dt><dd>{goalCounts[p] ?? state.goals.length}</dd></div>
          {/* 8.0's track freezes into `G.gw`'s rosters at the outbreak. */}
          {!G.gw?.active && (
            <div className="ie-power-metric" data-testid={`ie-dash-mpit-${p}`}>
              <dt>{t.mpit}</dt><dd>{state.mpit.te}/{state.mpit.ta}/{state.mpit.neutral}</dd>
            </div>
          )}
        </div>
      </dl>
      <div className="ie-power-chips">
        {(state.reminders ?? []).map((id) => <IEChip key={id}>{bi(locale, "Reminder", "提醒")}: {homeCardTitle(id)}</IEChip>)}
        {state.selectedHomeCard && <IEChip>{t.homeCard}: {homeCardTitle(state.selectedHomeCard)}</IEChip>}
        {own && state.industryCard && <IEChip>{t.industryCard}: {homeCardTitle(state.industryCard)}</IEChip>}
        {own && !G.gw?.active && state.cpChain.length > 0 && <IEChip>{t.cpChainCard}: {state.cpChain.map(homeCardTitle).join(", ")}</IEChip>}
        {own && state.goals.map((g) => {
          const title = (locale === "zh_CN" ? GOALS_BY_ID[g]?.titleZh : GOALS_BY_ID[g]?.title) ?? g;
          const progress = goalProgressDetail(G, p, g, locale);
          return (
            <IEChip key={g} title={progress ? `${title} — ${progress}` : title}>
              {title}{progress ? ` · ${progress}` : ""}
            </IEChip>
          );
        })}
      </div>
      <details>
        <summary className="ie-muted">{t.characteristics}</summary>
        <ul className="ie-characteristics-list">
          {def.characteristics.map((c, i) => <li key={i}>{locale === "zh_CN" ? c.zh : c.en}</li>)}
        </ul>
      </details>
    </div>
  );
};

/** The six cards, without the page chrome: the player panel renders this itself. */
export const PowerOverviewGrid = ({G, active, viewer, locale, t, handCounts, goalCounts, homeCardTitle}: Omit<DashboardPanelProps, "minorMarkerRows">) => (
  <div className="ie-dashboard" data-testid="ie-dashboard">
    {POWER_KEYS.map((p) => (
      <PowerOverviewCard
        key={p}
        G={G}
        power={p}
        active={active}
        viewer={viewer}
        locale={locale}
        t={t}
        handCounts={handCounts}
        goalCounts={goalCounts}
        homeCardTitle={homeCardTitle}
      />
    ))}
  </div>
);

/** The public rows under the six cards: revealed National Goals and the war-reparation markers. */
export const DashboardPublicRows = ({G, locale, t, minorMarkerRows}: {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: IEStrings;
  minorMarkerRows: [string, number][];
}) => (
  <>
    <div className="ie-inline ie-dashboard-row" data-testid="ie-revealed-goals">
      <span className="ie-section-title">{t.revealedGoals}:</span>
      {(G.revealedGoals ?? []).length === 0
        ? <span className="ie-muted">{bi(locale, "None revealed", "暂无公开目标")}</span>
        : (G.revealedGoals ?? []).map((id) => {
          const goal = GOALS_BY_ID[id];
          return (
            <span key={id} data-testid={`ie-revealed-goal-${id}`}>
              <IEChip>
                {(locale === "zh_CN" ? goal?.titleZh : goal?.title) || id}
                {goal ? ` · ${t.seats[goal.power]}` : ""}
              </IEChip>
            </span>
          );
        })}
    </div>
    <div className="ie-inline ie-dashboard-row" data-testid="ie-minor-card-markers">
      <span className="ie-section-title" aria-label={bi(locale, "War reparation markers (16.2.3)", "战争赔款标记（16.2.3）")}>{bi(locale, "War reparation markers", "战争赔款标记")} <RuleRef n="16.2.3" locale={locale}/>:</span>
      {minorMarkerRows.length === 0
        ? <span className="ie-muted">{bi(locale, "None", "无")}</span>
        : minorMarkerRows.map(([minor, count]) => (
          <span key={minor} data-testid={`ie-minor-marker-${minor}`}>
            <IEChip>{powerOrMinorLabel(t, locale, minor)} · {count}</IEChip>
          </span>
        ))}
    </div>
  </>
);

export const DashboardPanel = ({G, active, viewer, locale, t, handCounts, goalCounts, homeCardTitle, minorMarkerRows}: DashboardPanelProps) => (
  <IEPanel title={t.dashboard}>
    <PowerOverviewGrid
      G={G} active={active} viewer={viewer} locale={locale} t={t}
      handCounts={handCounts} goalCounts={goalCounts} homeCardTitle={homeCardTitle}
    />
    <DashboardPublicRows G={G} locale={locale} t={t} minorMarkerRows={minorMarkerRows}/>
  </IEPanel>
);
