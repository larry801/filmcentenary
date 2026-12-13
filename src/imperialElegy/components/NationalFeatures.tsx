/**
 * The national characteristic cells: one component, three densities.
 *
 * `NationalFeatureBanner` is the player panel's feature band: the seat's own
 * characteristics with their live state, figure, threshold and reward, the
 * expandable rule text underneath, and the printed display link.
 *
 * `NationalFeatureSummary` is the six-power dashboard's line: the same cells
 * reduced to their label, figure and state, so the overview can be scanned
 * across seats.
 *
 * The values come from `engine/nationalFeatures.ts`, which reads the engine's own
 * helpers, so this file never computes a rule — it only decides how to show one.
 */
import React from "react";
import {Icon} from "./Icon";
import type {Power} from "../types";
import {bi} from "./boardHelpers";
import {ieStringsFor, type IELocale} from "./i18n";
import {
  localeText,
  nationalFeaturesFor,
  nationalRulesFor,
  type NationalFeature,
  type NationalFeatureState,
  type NationalFeatures,
} from "../engine/nationalFeatures";

export interface NationalFeatureProps {
  G: Parameters<typeof nationalFeaturesFor>[0];
  power: Power;
  locale: IELocale;
  /** Opens the printed player display in the panel's lightbox. */
  onOpenDisplay?: () => void;
}

/** The state as a word: every colour has a text equivalent, never colour alone. */
export const featureStateLabel = (state: NationalFeatureState, locale: IELocale): string => {
  const t = ieStringsFor(locale);
  switch (state) {
    case "active":
      return t.featureActive;
    case "available":
      return t.featurePending;
    case "spent":
      return t.featureSpent;
    case "blocked":
      return t.featureBlocked;
    default:
      return t.featureInfo;
  }
};

/** The progress a cell prints: the current figure, the threshold, and how close it is. */
const featureProgress = (
  feature: NationalFeature,
  label: string,
  thresholdText: string | undefined,
  locale: IELocale,
): React.ReactNode => {
  if (feature.progress === undefined) return null;
  const max = feature.progress.max;
  const {current, max: ceiling, threshold = ceiling} = feature.progress;
  const filled = Math.max(0, Math.min(1, current / ceiling));
  const met = current >= threshold;
  return (
    <div
      className="ie-feature-progress"
      data-testid={`ie-feature-progress-${feature.id}`}
      data-met={met ? "true" : "false"}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={ceiling}
      aria-valuenow={Math.max(0, Math.min(ceiling, current))}
      aria-label={`${label}: ${current}/${ceiling}`}
      title={thresholdText === undefined
        ? undefined
        : bi(locale, `Threshold ${thresholdText}`, `门槛 ${thresholdText}`)}
    >
      <span className="ie-feature-progress-bar" aria-hidden="true">
        <i style={{width: `${Math.round(filled * 100)}%`}}/>
        {threshold < ceiling && (
          <b
            className="ie-feature-progress-mark"
            style={{left: `${Math.round((threshold / ceiling) * 100)}%`}}
            aria-hidden="true"
          />
        )}
      </span>
      <span className="ie-feature-progress-count" aria-hidden="true">{current}/{ceiling}</span>
    </div>
  );
};

/** One characteristic cell: caption, state, figure, detail, progress and reward. */
export const NationalFeatureCell = ({feature, locale, compact = false}: {
  feature: NationalFeature;
  locale: IELocale;
  compact?: boolean;
}) => {
  const label = localeText(feature.label, locale);
  const value = localeText(feature.value, locale);
  const detail = localeText(feature.detail, locale);
  const reward = feature.reward === undefined ? undefined : localeText(feature.reward, locale);
  const thresholdText = feature.threshold === undefined ? undefined : localeText(feature.threshold, locale);
  const stateLabel = featureStateLabel(feature.state, locale);
  return (
    <div
      className={`ie-feature${compact ? " ie-feature-compact" : ""}`}
      data-testid={`ie-feature-${feature.id}`}
      data-state={feature.state}
      title={`${label} · ${stateLabel}: ${detail}`}
    >
      <div className="ie-feature-head">
        <span className="ie-feature-label">{label}</span>
        <span className="ie-feature-state" data-testid={`ie-feature-state-${feature.id}`}>
          {stateLabel}
        </span>
      </div>
      <b className="ie-feature-value" data-testid={`ie-feature-value-${feature.id}`}>{value}</b>
      {!compact && <span className="ie-feature-detail">{detail}</span>}
      {compact ? null : featureProgress(feature, label, thresholdText, locale)}
      {!compact && reward !== undefined && (
        <span className="ie-feature-reward">{reward}</span>
      )}
    </div>
  );
};

/**
 * The seat's own feature band: the cells in their printed order, then the rule
 * text folded underneath and a way to the printed display.
 */
export const NationalFeatureBanner = ({G, power, locale, onOpenDisplay}: NationalFeatureProps) => {
  const features: NationalFeatures = nationalFeaturesFor(G, power);
  const t = ieStringsFor(locale);
  return (
    <section
      className="ie-features"
      data-testid="ie-national-features"
      data-power={power}
      aria-label={bi(locale, "National characteristics", "国家特色")}
    >
      <header className="ie-features-head">
        <h4 className="ie-features-title">{t.nationalFeatures}</h4>
        {onOpenDisplay !== undefined && (
          <button
            type="button"
            className="ie-features-display"
            data-testid="ie-features-display"
            onClick={onOpenDisplay}
            title={bi(locale, "Open the printed player display", "打开印刷版玩家面板")}
          >
            {bi(locale, "Printed display", "印刷面板")} <Icon name="arrow-right" size={14}/>
          </button>
        )}
      </header>
      <div className="ie-feature-grid" data-testid="ie-feature-grid">
        {features.featured.map((feature) => (
          <NationalFeatureCell key={feature.id} feature={feature} locale={locale}/>
        ))}
      </div>
      {/* The printed rule text, kept in full under the cells. */}
      <details className="ie-feature-rules" data-testid="ie-feature-rules">
        <summary>{t.nationalFeatureRules}</summary>
        <ul>
          {nationalRulesFor(power).map((line, index) => (
            <li key={index}>{locale === "zh_CN" ? line.zh : line.en}</li>
          ))}
        </ul>
      </details>
    </section>
  );
};

/** The six-power dashboard's summary: every seat's cells, the figures first. */
export const NationalFeatureSummary = ({G, power, locale}: NationalFeatureProps) => {
  const features = nationalFeaturesFor(G, power).featured;
  return (
    <div
      className="ie-feature-summary"
      data-testid={`ie-power-features-${power}`}
      aria-label={bi(locale, "National characteristics", "国家特色")}
    >
      {features.slice(0, 4).map((feature) => (
        <NationalFeatureCell key={feature.id} feature={feature} locale={locale} compact/>
      ))}
    </div>
  );
};
