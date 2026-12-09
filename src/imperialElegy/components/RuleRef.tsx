import React from "react";
import {bi} from "./boardHelpers";
import {chartById, displayAnchorPower, playerDisplayChart} from "./ChartLightbox";

/**
 * The printed rule a panel or section is about: `RuleRef` (`<sup>`) is the static typographic
 * badge; `RuleLink` is the interactive circled "?" plus number that opens the drawer at an
 * anchor. Both are stateless.
 */

/** A printed rule number — a typographic superscript that may sit below 12 px; the title
 * carries the full reference, and `locale` changes the word before it ("Rule 19.10"). */
export const RuleRef = ({n, title, locale = "en"}: {n: string; title?: string; locale?: "en" | "zh_CN"}) => (
  <sup className="ie-rule-ref" title={title ?? bi(locale, `Rule ${n}`, `规则 ${n}`)}>{n}</sup>
);

export interface RuleRefProps {
  /** A drawer anchor: `rules:<section>` or `chart:<chart id>`. */
  anchor: string;
  locale: "en" | "zh_CN";
  /** What to print after the "?"; defaults to the anchor's own rule number. */
  label?: string;
  /** The drawer's opener.  Without it the link is inert (the drawer is closed here). */
  onOpenReference?: (anchor: string) => void;
  testId?: string;
}

/** `chart:combat-crt` reads "CRT"; `rules:12.3` keeps its own number. */
export const ruleRefLabel = (anchor: string): string => {
  const [kind, ...rest] = anchor.split(":");
  const id = rest.join(":") || anchor;
  if (kind === "chart") {
    return id
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }
  return id.replace(/^rules:?/, "");
};

/**
 * The printed name of an inline drawer section. Chart anchors borrow the catalogue's bilingual
 * title so link and chart agree; the linkable inline sections (CRT, costs) are named here.
 */
const SECTION_LABEL: Record<string, {en: string; zh: string}> = {
  costs: {en: "Action costs", zh: "行动花费"},
  crt: {en: "Combat Results Table", zh: "战斗结果表"},
  scores: {en: "Scores", zh: "得分"},
  sequence: {en: "Sequence of play", zh: "游戏流程"},
};

export const ruleRefDisplayLabel = (anchor: string, locale: "en" | "zh_CN"): string => {
  const [kind, ...rest] = anchor.split(":");
  const id = rest.join(":") || anchor;
  if (kind === "chart") {
    const chart = chartById(id);
    if (chart !== undefined) return bi(locale, chart.title, chart.titleZh);
  }
  if (kind === "display") {
    const power = displayAnchorPower(anchor);
    if (power !== null) {
      const chart = playerDisplayChart(power, locale);
      return bi(locale, chart.title, chart.titleZh);
    }
  }
  const section = SECTION_LABEL[id];
  if (section !== undefined) return bi(locale, section.en, section.zh);
  return ruleRefLabel(anchor);
};

/** `chart:combat-crt` → `ie-rule-ref-chart-combat-crt`. */
export const ruleRefTestId = (anchor: string): string =>
  `ie-rule-ref-${anchor.replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "")}`;

/**
 * The interactive reference link: `? 12.3`, opening the drawer at `anchor`. A button (it opens
 * a panel) whose accessible name spells the action out, so the "?" is decoration.
 */
export const RuleLink = ({anchor, locale, label, onOpenReference, testId}: RuleRefProps) => {
  const rule = label ?? ruleRefDisplayLabel(anchor, locale);
  const open = onOpenReference !== undefined;
  return (
    <button
      type="button"
      className="ie-rule-ref-btn"
      data-testid={testId ?? ruleRefTestId(anchor)}
      data-anchor={anchor}
      disabled={!open}
      aria-label={bi(locale, `Open the rule reference: ${rule}`, `打开规则参考：${rule}`)}
      title={open
        ? bi(locale, `Open the rule reference: ${rule}`, `打开规则参考：${rule}`)
        : bi(locale, "The reference drawer is closed here.", "此处无法打开参考面板。")}
      onClick={(event) => {
        // The link sits in a foldable title bar, which must not fold when it opens.
        event.stopPropagation();
        onOpenReference?.(anchor);
      }}
    >
      {/* A decorative glyph: the button's own label carries the wording, and
          the question mark would otherwise be a second 11 px text leaf. */}
      <span className="ie-rule-ref-mark" aria-hidden="true"/>
      <span className="ie-rule-ref-rule">{rule}</span>
    </button>
  );
};
