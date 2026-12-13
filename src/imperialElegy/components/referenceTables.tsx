import React from "react";
import {crt} from "../engine/combat";
import {ieStringsFor} from "./i18n";
import {bi} from "./boardHelpers";
import {phaseSteps} from "./phaseSteps";
import {CHARTS, type ChartEntry} from "./ChartLightbox";
import {ACTION_COSTS, ACTION_COST_ORDER, actionCostLabel, type ActionId} from "./actionAvailability";
import {DashboardPanel} from "./DashboardPanel";
import {ScorePanel} from "./ScorePanel";
import {LogList} from "./LogList";
import {useRovingTabs} from "./useRovingTabs";
import type {ReferenceSlice} from "./boardSlices";

/** The die differentials the printed CRT covers, best-to-worst for the defender. */
export const CRT_ROWS: readonly number[] = [4, 3, 2, 1, 0, -1, -2, -3, -4];

export interface ReferenceTablesProps extends ReferenceSlice {
  open: boolean;
  mat?: React.ReactNode;
  onSelect: (key: string) => void;
  anchor?: string | null;
  onOpenChart?: (chart: ChartEntry) => void;
  /** Card face preference, passed through to the log's card inspector. */
  cardFaceMode?: "svg" | "print";
}

export const ReferenceTables = (props: ReferenceTablesProps) => {
  const {
    G, locale, t, viewer, active, war, gw, pending, handCounts, goalCounts, minorMarkerRows,
    homeCardTitle, open, mat, anchor, onSelect, onOpenChart, cardFaceMode = "svg",
  } = props;
  const labels = {
    sequence: bi(locale, "Steps", "流程"),
    costs: bi(locale, "Costs", "花费"),
    crt: bi(locale, "Combat", "战斗"),
    charts: bi(locale, "Charts", "图表"),
    mat: bi(locale, "My mat", "我的面板"),
    dashboard: bi(locale, "Powers", "各国"),
    scores: t.scores,
    log: bi(locale, "History", "记录"),
  };
  type Section = keyof typeof labels;
  const keys = (Object.keys(labels) as Section[]).filter((key) => key !== "mat" || mat != null);
  const selected = keys.find((key) => key === anchor) ?? "sequence";
  const roving = useRovingTabs(keys, selected, onSelect);
  const tabs = React.useRef<HTMLDivElement>(null);
  const body = React.useRef<HTMLDivElement>(null);
  const panel = (key: Section) => ({
    id: `ie-ref-panel-${key}`,
    role: "tabpanel",
    "aria-labelledby": `ie-ref-tab-${key}`,
    hidden: key !== selected,
    tabIndex: 0,
  });

  React.useEffect(() => {
    if (!open) return;
    if (body.current) body.current.scrollTop = 0;
    tabs.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({preventScroll: true});
  }, [open, selected]);

  const steps = phaseSteps({phase: G.phase, war, gw, endPhase: G.endPhase});

  const navigation = (
    <div className="ie-ref-tabs" ref={tabs} role="tablist" aria-label={bi(locale, "Reference sections", "参考分类")}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={`ie-ref-tab-${key}`}
          data-testid={`ie-ref-tab-${key}`}
          aria-controls={`ie-ref-panel-${key}`}
          aria-selected={key === selected}
          className={key === selected ? "ie-btn" : "ie-btn secondary"}
          {...roving(key)}
          onClick={() => onSelect(key)}
        >
          {labels[key]}
        </button>
      ))}
    </div>
  );

  const content = (
    <div className="ie-ref-body" ref={body}>
      <section {...panel("crt")} className="ie-ref-section" data-testid="ie-ref-crt">
        <h3>{bi(locale, "Combat Results Table", "战斗结果表")}</h3>
        <p className="ie-muted">{bi(locale, "Roll, add the differential, read the row. ★ decisive, ★★ white peace.", "掷骰加上差值，查表。★ 决定性胜利，★★ 白和。")}</p>
        <table className="ie-ref-table">
          <thead>
            <tr>
              <th scope="col">{bi(locale, "Die ± diff", "骰值±差值")}</th>
              <th scope="col">{bi(locale, "Attacker losses", "攻方损失")}</th>
              <th scope="col">{bi(locale, "Defender losses", "守方损失")}</th>
              <th scope="col">{bi(locale, "Victory", "胜利方")}</th>
            </tr>
          </thead>
          <tbody>
            {CRT_ROWS.map((row) => {
              const result = crt(row);
              return (
                <tr key={row} data-testid={`ie-crt-row-${row}`}>
                  <th scope="row">{row >= 4 ? "4+" : row}</th>
                  <td>{result.attackerLosses}</td>
                  <td>{result.defenderLosses}</td>
                  <td>
                    {result.victor === "attacker" ? bi(locale, "Attacker", "攻方") : bi(locale, "Defender", "守方")}
                    {result.decisive ? " · ★" : ""}
                    {result.doubleStar ? " · ★★" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section {...panel("costs")} className="ie-ref-section" data-testid="ie-ref-costs">
        <h3>{bi(locale, "Action costs", "行动花费")}</h3>
        <ul className="ie-ref-costs">
          {ACTION_COST_ORDER.map((id: ActionId) => (
            <li key={id} data-testid={`ie-ref-cost-${id}`}>
              <span className="ie-ref-cost-label">{actionCostLabel(id, locale)}</span>
              <b className="ie-ref-cost">{ACTION_COSTS[id]} CP</b>
            </li>
          ))}
        </ul>
      </section>

      <section {...panel("sequence")} className="ie-ref-section" data-testid="ie-ref-sequence">
        <h3>{bi(locale, "Sequence of play", "游戏流程")}</h3>
        <ol className="ie-ref-sequence">
          {steps.map((step) => (
            <li key={step.key} data-current={step.current ? "true" : "false"} data-testid={`ie-ref-step-${step.key}`}>
              {locale === "zh_CN" ? step.titleZh : step.title}
              {step.rule && <span className="ie-muted"> · {step.rule}</span>}
            </li>
          ))}
        </ol>
      </section>

      <section {...panel("scores")} className="ie-ref-section" data-testid="ie-ref-scores">
        <ScorePanel G={G} locale={locale} viewer={viewer} goalCounts={goalCounts}/>
      </section>

      {mat != null && (
        <section {...panel("mat")} className="ie-ref-mat" data-testid="ie-ref-mat">
          <h3 className="ie-ref-mat-title">{bi(locale, "Your display", "你的面板")}</h3>
          {mat}
        </section>
      )}

      <section {...panel("dashboard")} data-testid="ie-ref-dashboard">
        <DashboardPanel
          G={G} active={active} viewer={viewer} locale={locale} t={t}
          handCounts={handCounts} goalCounts={goalCounts} homeCardTitle={homeCardTitle}
          minorMarkerRows={minorMarkerRows}
        />
      </section>

      <section {...panel("charts")} className="ie-ref-section" data-testid="ie-ref-charts">
        <h3>{bi(locale, "Reference charts", "参考图表")}</h3>
        <p className="ie-muted">
          {bi(
            locale,
            "The printed charts are English art. Every one of the nine is transcribed in both languages, so open a chart and switch to Text to read it.",
            "印刷图表为英文原图。九张图表均已提供双语文字转录：打开图表后切换到「文字」即可阅读。",
          )}
        </p>
        <div className="ie-chart-grid">
          {CHARTS.map((chart) => (
            <figure key={chart.id}>
              <button
                type="button"
                className="ie-chart-open"
                data-testid={`ie-chart-${chart.id}`}
                onClick={() => onOpenChart?.(chart)}
                title={bi(locale, "Open the printed chart", "打开印刷图表")}
              >
                <img src={`/imperial-elegy/charts/${chart.file}.png`} alt={locale === "zh_CN" ? chart.titleZh : chart.title} loading="lazy"/>
              </button>
              <figcaption>{locale === "zh_CN" ? chart.titleZh : chart.title}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section {...panel("log")} className="ie-ref-section ie-log-panel" data-testid="ie-ref-log">
        <h3>{bi(locale, "History", "历史记录")}</h3>
        {/* The drawer's copy is the same list as the Log tab; a card named here
            opens the inspector in place. */}
        <LogList entries={G.log.slice(-80).reverse()} locale={locale} testId="ie-ref-log-entries" mode={cardFaceMode}/>
      </section>

      {pending !== null && (
        <p className="ie-muted" data-testid="ie-ref-pending">
          {bi(locale, "Decision for", "决策者")}: {ieStringsFor(locale).seats[pending.power]}
        </p>
      )}
    </div>
  );

  return <>{navigation}{content}</>;
};
