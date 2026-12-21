/**
 * The player mat: the printed display, at table size.
 *
 * The printed display (published as a reference chart) is the authority for every
 * track and every value printed under a track box, so the mat repeats them: the
 * stability track (VP / BM / card effect per box), the manpower ladder with the
 * key box that supplies it, the industry track with the cards each level draws,
 * the territorial and colonial/Arab key tracks with their MP ladders and the AUTO
 * VICTORY box, the reserve-armies box with its limit formula, and the Industry
 * Card, CP Chain, Goal and VP slots.
 *
 * Everything numeric is read from `POWER_DEFS` and the engine's own helpers
 * (`cardsToDraw`, `reserveAllowance`, `industryTarget`), so the mat can never
 * disagree with the rules. It is always a panel body now: 国家特色 → 国家概况
 * (headline figures) → 详细轨道 (folded) → 个人信息, with one printed-display
 * entry in the header.
 */
import React from "react";
import {Icon} from "./Icon";
import {ImperialElegyState, Power} from "../types";
import {GOALS_BY_ID} from "../constant/goals";
import {POWER_DEFS, type StabilityEffect} from "../constant/powers";
import {cardsToDraw} from "../engine/rules";
import {industryTarget, reserveAllowance} from "../engine/economy";
import {displayAnchor} from "./ChartLightbox";
import {ieT} from "./i18n";
import {bi} from "./boardHelpers";
import {reserveStrength, reserveStrengthLabel} from "./reserveSummary";
import {cardDisplayNameById} from "./cardDisplay";
import {AU_NATIONALITIES} from "../engine/characteristics";
import {nationalityLabel} from "../engine/nationality";
import {auFormedForState, seatPowerName} from "./seatNames";
import {powerProjectionHint} from "./flashpointHints";
import {NationalFeatureBanner} from "./NationalFeatures";
import {goalProgressDetail} from "./goalProgress";

export interface PlayerMatProps {
  G: ImperialElegyState;
  viewer: Power | null;
  me: ImperialElegyState["powers"][Power] | null;
  active: Power;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  /** Opens the reference drawer at the printed display. */
  onOpenReference?: (anchor: string) => void;
  /**
   * Opens the printed display as a lightbox over the current panel, so closing it
   * returns the reader to the panel they were in. Falls back to the reference
   * drawer when the host has no lightbox.
   */
  onOpenDisplay?: () => void;
  /**
   * Opens one of the printed charts as a lightbox over the panel; without it the
   * reserve and projection links fall back to the reference drawer.
   */
  onOpenChart?: (anchor: string) => void;
  /**
   * 12.2 / 22.5: the off-map recruit buttons, built by the caller from
   * `useSpacelessActions` (the mat is presentation only and owns no moves), drawn
   * beside the reserve figure.
   */
  reserveAction?: React.ReactNode;
}

interface Figure {
  key: string;
  label: string;
  value: React.ReactNode;
  title?: string;
  /** Secondary line under the count (reserve full/reduced split). */
  note?: string;
}

/** One printed box of a track: its printed number, the value under it, and whether the marker is here. */
interface TrackBox {
  index: number;
  /** The number printed in the box: "0" … "12", or "6+" on a UK colonial track. */
  label: string;
  /** The value printed under the box ("3 cards", "MP=2", "AUTO VICTORY"). */
  note: string;
  current: boolean;
  title: string;
}

/** A run of consecutive boxes that print the same value ("0–2 = 3 cards"). */
interface TrackRange<T = number> {
  from: number;
  to: number;
  value: T;
}

/**
 * Group a track's printed values into bands, so the mat can say "0–2: 3 cards ·
 * 3–5: 4 cards" — the question a player actually asks the industry and key
 * tracks — instead of a caption under every box.
 */
export function trackRanges<T>(values: readonly T[]): TrackRange<T>[] {
  const ranges: TrackRange<T>[] = [];
  values.forEach((value, index) => {
    const last = ranges[ranges.length - 1];
    if (last && last.value === value) last.to = index;
    else ranges.push({from: index, to: index, value});
  });
  return ranges;
}

/**
 * The effect a stability box prints, e.g. "-2 VP · -2 BM · 1 card".  `formatCards`
 * lets the caller localize the counter word; `signed` prints "+1 card" for a
 * `cardDelta`, which the printed boxes do.
 */
export const stabilityNote = (effect: StabilityEffect, formatCards: (count: number, signed?: boolean) => string): string => {
  const parts: string[] = [];
  if (effect.vp) parts.push(`${effect.vp} VP`);
  if (effect.bm) parts.push(`${effect.bm} BM`);
  if (effect.abm) parts.push(`${effect.abm} ABM`);
  if (effect.cards !== undefined) parts.push(formatCards(effect.cards));
  if (effect.cardDelta) parts.push(formatCards(effect.cardDelta, true));
  return parts.join(" · ");
};

/** The printed box number: "0", "12", "6+". */
const boxLabel = (index: number, last: number, openEnded: boolean): string =>
  openEnded && index === last ? `${index}+` : String(index);

const rangeLabel = (range: TrackRange<unknown>, last: number, openEnded: boolean): string => {
  if (range.from === range.to) return boxLabel(range.from, last, openEnded);
  return `${range.from}–${openEnded && range.to === last ? `${range.to}+` : range.to}`;
};

export const PlayerMat = ({G, viewer, me, active, locale, t, onOpenReference, onOpenDisplay, onOpenChart, reserveAction}: PlayerMatProps) => {
  if (!viewer || !me) return null;

  const def = POWER_DEFS[viewer];
  const seatName = seatPowerName(t, viewer, locale, auFormedForState(G));
  // Only the UK and OT displays print a secondary (colonial / Arab) manpower
  // ladder; `ensureStateDefaults` fills both on every power, so the printed tracks
  // — not the state shape — decide what shows.
  const hasSecondaryManpower = def.secondaryKeyManpower !== undefined;
  const arabKeys = viewer === "OT" ? me.arabKeys : undefined;
  const reserves = me.reserves.length;
  const reserveBalance = reserveStrength(G, viewer);
  const reserveNote = reserves > 0 ? reserveStrengthLabel(locale, reserveBalance) : undefined;
  // 7.3: the printed holding box prints its own formula, so the limit is the
  // engine's `reserveAllowance`, not a second guess at it.
  const reserveCap = reserveAllowance(G, viewer);
  const goals = me.goals;
  const draw = cardsToDraw(G, viewer);
  // 3.3.1: the printed display carries a power-projection track; the mat had
  // never printed it, so the number only existed in the reference chart.
  const projection = powerProjectionHint(G, viewer, locale);
  // The printed boxes read "3 cards" / "3 张卡"; `t.cards` alone is the bare
  // counter word the hand tray uses ("7 张"), which reads wrong under a box.
  const cardsLabel = (count: number, signed = false): string => {
    const shown = signed && count > 0 ? `+${count}` : String(count);
    return bi(locale, `${shown} ${Math.abs(count) === 1 ? "card" : "cards"}`, `${shown} 张卡`);
  };
  const industryRoll = industryTarget(G, viewer);
  // 29.1: a blockade lowers the printed maximum industry, so the track stops
  // where the current ceiling does — never past the printed boxes.
  const industryMax = Math.min(def.industryCards.length - 1, me.maxIndustry ?? def.industryCards.length - 1);

  // ---------------------------------------------------------------- tracks
  const stabilityEffect = def.stability[Math.max(0, Math.min(def.stability.length - 1, me.stability))] ?? {};
  const noModifier = bi(locale, "no modifier", "无修正");
  const stabilityBoxes: TrackBox[] = def.stability.map((effect, index) => {
    const note = stabilityNote(effect, cardsLabel) || noModifier;
    return {
      index,
      label: String(index),
      note,
      current: me.stability === index,
      title: `${t.stability} ${index}: ${note}`,
    };
  });

  const industryBoxes: TrackBox[] = Array.from({length: industryMax + 1}, (_, index) => {
    const cards = def.industryCards[index] ?? 3;
    return {
      index,
      label: String(index),
      note: cardsLabel(cards),
      current: me.industry === index,
      title: `${t.industry} ${index}: ${cardsLabel(cards)}${bi(locale, " each turn", "／每回合")}`,
    };
  });
  const industryRanges = trackRanges(Array.from({length: industryMax + 1}, (_, index) => def.industryCards[index] ?? 3));

  // The printed key track stops where the display does: the AUTO VICTORY box is
  // printed only when it follows the last manpower box (GE/FR/AU 15, RU 20, OT 14).
  // The UK's territorial track ends at box 5 with no AUTO VICTORY box.
  const showAutoBox = def.autoVictoryKeys === def.keyManpower.length;
  const keyBoxes: TrackBox[] = def.keyManpower.map((mp, index) => ({
    index,
    label: String(index),
    note: `MP ${mp}`,
    current: me.territorialKeys === index,
    title: `${t.territorialKeys} ${index}: ${bi(locale, `MP ${mp}`, `${mp} 人力`)}`,
  }));
  if (showAutoBox && def.autoVictoryKeys !== undefined) {
    const index = def.autoVictoryKeys;
    keyBoxes.push({
      index,
      label: String(index),
      note: t.autoVictory,
      current: me.territorialKeys >= index,
      title: `${t.territorialKeys} ${index}: ${t.autoVictory}`,
    });
  }
  const keyRanges = trackRanges(def.keyManpower);

  // UK: colonial keys print their own MP ladder.  OT: Arab keys print AMP.
  const secondary = def.secondaryKeyManpower;
  const secondaryLabel = viewer === "OT" ? t.arabKeys : t.colonialKeys;
  const secondaryCurrent = viewer === "OT" ? (me.arabKeys ?? 0) : me.colonialKeys;
  // The UK Colonial Keys track prints "17+": box 17 is the last, and every count
  // from there on uses its value, so the box reads open-ended.
  const secondaryOpenEnded = viewer === "UK";
  const secondaryBoxes: TrackBox[] = (secondary ?? []).map((mp, index) => ({
    index,
    label: boxLabel(index, (secondary?.length ?? 1) - 1, secondaryOpenEnded),
    note: viewer === "OT" ? `AMP ${mp}` : `MP ${mp}`,
    current: secondaryCurrent === index,
    title: `${secondaryLabel} ${boxLabel(index, (secondary?.length ?? 1) - 1, secondaryOpenEnded)}: ${mp}`,
  }));
  const secondaryRanges = secondary ? trackRanges(secondary) : [];

  const reserveFormulaNote =
    def.reserveFormula === "none"
      ? bi(locale, "Professional Army: no reserve armies", "职业陆军：不能持有预备军")
      : def.reserveFormula === "manpowerPlusOne"
        ? bi(locale, "lower of manpower or industry, +1", "人力与工业中较低者 +1")
        : bi(locale, "lower of manpower or industry", "人力与工业中较低者");

  const figures: Figure[] = [
    {key: "stability", label: t.stability, value: me.stability, title: bi(locale, "33.x: stability track", "33.x：稳定轨")},
    {
      key: "manpower",
      label: t.manpower,
      value: `${me.manpower}${hasSecondaryManpower ? `/${me.secondaryManpower ?? 0}` : ""}`,
      title: hasSecondaryManpower
        ? bi(locale, "Armies on map / secondary (colonial or Arab) manpower", "场上军团 / 次级（殖民地或阿拉伯）人力")
        : bi(locale, "Manpower: armies that may be built", "人力：可建造的军团数"),
    },
    {key: "industry", label: t.industry, value: me.industry, title: bi(locale, "Industry: reserve-army and industrialization limit", "工业：预备军与工业化上限")},
    {key: "keys", label: t.territorialKeys, value: me.territorialKeys, title: bi(locale, "Territorial keys controlled", "控制的领土关键区")},
    {key: "colonial", label: t.colonialKeys, value: me.colonialKeys, title: bi(locale, "Colonial keys controlled", "控制的殖民地关键区")},
    ...(arabKeys !== undefined ? [{key: "arab", label: t.arabKeys, value: arabKeys}] : []),
    {key: "projection", label: bi(locale, "Power projection", "力量投射"), value: projection.value, title: projection.detail},
    {key: "vp", label: t.vp, value: me.vp, title: bi(locale, "Victory points", "胜利点")},
    {key: "draw", label: bi(locale, "Draw", "抽牌"), value: cardsLabel(draw), title: bi(locale, "10.2: cards drawn each turn", "10.2：每回合抽牌数")},
    {key: "reserves", label: t.reserves, value: `${reserves}/${reserveCap}`, title: reserveFormulaNote, note: reserveNote},
  ];

  /**
   * 3. 国家概况: the short, scannable read. The detailed tracks below repeat only
   * the track machinery (boxes, ranges, notes), never the headline figures again.
   */
  const PRIMARY_KEYS = new Set(["vp", "stability", "manpower", "industry", "keys"]);
  const overviewKeys = [
    "vp", "stability", "manpower", "industry", "keys",
    arabKeys !== undefined ? "arab" : "colonial",
    "draw", "reserves", "projection",
  ];
  const overview: Figure[] = overviewKeys
    .map((key) => figures.find((figure) => figure.key === key))
    .filter((figure): figure is Figure => figure !== undefined);

  /**
   * The printed boxes of one track, with the marker's box highlighted: the number
   * and, under it, the value the board prints there ("3 cards", "MP=2", "AUTO
   * VICTORY").  The 148 px desktop strip drops the caption and the range line
   * states the same values; the caption stays in the DOM, so both widths print the
   * same text and the box's `title` repeats it.
   */
  const renderBoxes = (boxes: TrackBox[], testId: string) => (
    <div className="ie-mat-track-boxes" data-testid={testId}>
      {boxes.map((box) => (
        <span
          key={box.index}
          className="ie-mat-track-box"
          data-index={box.index}
          data-current={box.current ? "true" : "false"}
          title={box.title}
        >
          <b>{box.label}</b>
          <small>{box.note}</small>
        </span>
      ))}
    </div>
  );

  /** The printed values as bands; the band holding the marker is emphasized. */
  const renderRanges = <T,>(
    ranges: TrackRange<T>[],
    last: number,
    openEnded: boolean,
    current: number,
    format: (value: T) => string,
    testId: string,
  ) => (
    <span className="ie-mat-ranges" data-testid={testId}>
      {ranges.map((range) => (
        <span
          key={range.from}
          className="ie-mat-range"
          data-current={current >= range.from && current <= range.to ? "true" : "false"}
        >
          {rangeLabel(range, last, openEnded)}: {format(range.value)}
        </span>
      ))}
    </span>
  );

  return (
    <section
      className="ie-mat"
      data-testid="ie-mat"
      data-power={viewer}
      data-active={viewer === active ? "true" : "false"}
      aria-label={bi(locale, `Player mat: ${seatName}`, `玩家面板：${seatName}`)}
    >
      <header className="ie-mat-head">
        <span className={`ie-power-pip ie-power-pip-${viewer.toLowerCase()}`} aria-hidden="true"/>
        <h3 className="ie-mat-title">{seatName}</h3>
        {me.eliminated && <span className="ie-mat-flag">{t.eliminated}</span>}
        <button
          type="button"
          className="ie-mat-display"
          data-testid="ie-mat-display"
          onClick={() => (onOpenDisplay ? onOpenDisplay() : onOpenReference?.(displayAnchor(viewer)))}
          title={bi(locale, "Open the printed player display", "打开印刷版玩家面板")}
        >
          {bi(locale, "Printed display", "印刷面板")} <Icon name="arrow-right" size={14}/>
        </button>
      </header>

      {/* 1. 国家特色: the live state of this seat's own rules, before any track. */}
      <NationalFeatureBanner G={G} power={viewer} locale={locale}/>

      {/* 3. 国家概况: the scan layer. Every headline figure lives here once. */}
      <h4 className="ie-mat-section" data-testid="ie-mat-overview-heading">{t.overviewHeading}</h4>
      <dl className="ie-mat-overview" data-testid="ie-mat-overview">
        {overview.map((figure) => (
          <div
            key={figure.key}
            className={`ie-mat-stat${PRIMARY_KEYS.has(figure.key) ? " ie-mat-stat-primary" : ""}`}
            data-figure={figure.key}
            data-full={figure.key === "reserves" ? reserveBalance.full : undefined}
            data-reduced={figure.key === "reserves" ? reserveBalance.reduced : undefined}
            title={figure.title}
          >
            <dt>{figure.label}</dt>
            <dd>{figure.value}</dd>
            {figure.note !== undefined && (
              <span
                className="ie-mat-stat-note"
                data-testid={figure.key === "reserves" ? "ie-mat-reserve-strength" : undefined}
              >
                {figure.note}
              </span>
            )}
          </div>
        ))}
      </dl>

      {/* 12.2 / 22.5: the off-map recruits, beside the figure they feed. */}
      {reserveAction !== undefined && reserveAction !== null && (
        <div className="ie-mat-reserve-action" data-testid="ie-mat-reserve-action">{reserveAction}</div>
      )}

      {/* 4. 详细轨道: the printed tracks, folded so the scan layer stays on top.
          The boxes, ranges and notes are the detail; their headline numbers are
          already in 国家概况 above. */}
      <details className="ie-mat-tracks-fold" data-testid="ie-mat-details">
        <summary data-testid="ie-mat-tracks-heading">{t.tracksHeading}</summary>
        <div className="ie-mat-grid" data-testid="ie-mat-figures">
          <div className="ie-mat-tracks">
            {/* --- Stability: the printed VP / BM / card effect of each box. */}
            <div className="ie-mat-figure" data-testid="ie-mat-stability" title={bi(locale, "BM applies to land and naval battles", "BM 同时作用于陆战与海战")}>
              <span className="ie-mat-figure-label">{t.stability}</span>
              {renderBoxes(stabilityBoxes, "ie-mat-stability-boxes")}
              <span className="ie-mat-hintnote" data-testid="ie-mat-stability-effect">
                {bi(locale, "Now", "当前")} {me.stability}: {stabilityNote(stabilityEffect, cardsLabel) || noModifier}
              </span>
            </div>

            {/* --- Manpower: the key box that supplies it. */}
            <div className="ie-mat-figure" data-testid="ie-mat-manpower">
              <span className="ie-mat-figure-label">{t.manpower}</span>
              <span className="ie-mat-hintnote" data-testid="ie-mat-manpower-hint">
                {bi(locale, "Keys", "关键区")} {me.territorialKeys} → {def.keyManpower[Math.min(def.keyManpower.length - 1, Math.max(0, me.territorialKeys))] ?? me.manpower}
                {secondary && (
                  <>
                    {" · "}
                    {secondaryLabel} {secondaryCurrent} → {secondary[Math.min(secondary.length - 1, Math.max(0, secondaryCurrent))] ?? me.secondaryManpower}
                  </>
                )}
                {" · "}{bi(locale, "exhausted −1 BM", "耗尽 −1 BM")}
              </span>
            </div>

            {/* --- Industry: the cards printed under each level. */}
            <div className="ie-mat-figure" data-testid="ie-mat-industry">
              <span className="ie-mat-figure-label">{t.industry}</span>
              {renderBoxes(industryBoxes, "ie-mat-industry-boxes")}
              {renderRanges(industryRanges, industryMax, false, me.industry, (cards: number) => cardsLabel(cards), "ie-mat-industry-ranges")}
              <span className="ie-mat-hintnote" data-testid="ie-mat-industry-hint">
                {bi(locale, `End phase: die + CP ≥ ${industryRoll}`, `结束阶段：骰＋CP≥${industryRoll}`)}
              </span>
            </div>

            {/* --- Territorial keys: the MP printed under each box. */}
            <div className="ie-mat-figure" data-testid="ie-mat-keys">
              <span className="ie-mat-figure-label">{t.territorialKeys}</span>
              {renderBoxes(keyBoxes, "ie-mat-keys-boxes")}
              {renderRanges(keyRanges, def.keyManpower.length - 1, false, me.territorialKeys, (mp) => `MP ${mp}`, "ie-mat-keys-ranges")}
              <span className="ie-mat-hintnote">{bi(locale, "MP = manpower", "MP＝人力")}</span>
              {def.autoVictoryKeys !== undefined && (
                <span
                  className="ie-mat-autowin"
                  data-testid="ie-mat-autowin-keys"
                  data-reached={me.territorialKeys >= def.autoVictoryKeys ? "true" : "false"}
                  title={`${t.autoVictoryThreshold}: ${t.territorialKeys} ${def.autoVictoryKeys}`}
                >
                  {t.autoVictoryThreshold} {t.territorialKeys} {me.territorialKeys}/{def.autoVictoryKeys}
                </span>
              )}
            </div>

            {/* --- Colonial (UK) or Arab (OT) keys: their own printed MP ladder. */}
            {secondary ? (
              <div className="ie-mat-figure" data-testid={viewer === "OT" ? "ie-mat-arab-keys" : "ie-mat-colonial"}>
                <span className="ie-mat-figure-label">{secondaryLabel}</span>
                {renderBoxes(secondaryBoxes, "ie-mat-secondary-boxes")}
                {renderRanges(secondaryRanges, secondary.length - 1, secondaryOpenEnded, secondaryCurrent, (mp) => `${viewer === "OT" ? "AMP" : "MP"} ${mp}`, "ie-mat-secondary-ranges")}
                {viewer === "UK" && def.autoVictoryColonialKeys !== undefined && (
                  <span
                    className="ie-mat-autowin"
                    data-testid="ie-mat-autowin-colonial"
                    data-reached={secondaryCurrent >= def.autoVictoryColonialKeys ? "true" : "false"}
                    title={`${t.autoVictoryThreshold}: ${t.colonialKeys} ${def.autoVictoryColonialKeys}`}
                  >
                    {t.autoVictoryThreshold} {t.colonialKeys} {secondaryCurrent}/{def.autoVictoryColonialKeys}
                  </span>
                )}
              </div>
            ) : (
              <div className="ie-mat-figure" data-testid="ie-mat-colonial">
                <span className="ie-mat-figure-label">{t.colonialKeys}</span>
                <span className="ie-mat-hintnote">{bi(locale, "Colonial keys controlled", "控制的殖民地关键区")}</span>
              </div>
            )}

            {/* --- 3.3.1: the printed power-projection track, with its sources. */}
            <button
              type="button"
              className="ie-mat-figure ie-mat-link"
              data-testid="ie-mat-projection"
              onClick={() => (onOpenChart ?? onOpenReference)?.("chart:map-flashpoints")}
              title={bi(locale,
                "3.3.1: ports and naval bases next to a naval box, capped by naval units × 2",
                "3.3.1：海军区旁的港口与海军基地，上限为海军单位数 × 2")}
            >
              <span className="ie-mat-figure-label">{bi(locale, "Power projection", "力量投射")}</span>
              <span className="ie-mat-hintnote" data-testid="ie-mat-projection-source">{projection.detail}</span>
              <span className="ie-mat-hintnote" data-testid="ie-mat-projection-standing">{projection.standing}</span>
            </button>

            {/* --- Reserve armies holding box: the printed Box Limit formula. */}
            <button
              type="button"
              className="ie-mat-figure ie-mat-link"
              data-testid="ie-mat-reserves"
              onClick={() => (onOpenChart ?? onOpenReference)?.("chart:counter-count")}
              title={bi(locale, "Reserve armies held off map", "场外的预备军")}
            >
              <span className="ie-mat-figure-label">{t.reserves}</span>
              <span className="ie-mat-hintnote">{reserveFormulaNote}</span>
              {reserveNote !== undefined && (
                <span
                  className="ie-mat-hintnote"
                  data-testid="ie-mat-reserves-strength"
                  data-full={reserveBalance.full}
                  data-reduced={reserveBalance.reduced}
                >
                  {reserveNote}
                </span>
              )}
            </button>

            {/* --- 10.2: the cards this seat draws each turn. */}
            <div className="ie-mat-figure" data-testid="ie-mat-draw">
              <span className="ie-mat-figure-label">{bi(locale, "Draw per turn", "每回合抽牌")}</span>
              <span className="ie-mat-hintnote">
                {bi(locale, "industry", "工业")} {me.industry} → {def.industryCards[Math.min(def.industryCards.length - 1, Math.max(0, me.industry))] ?? 3}
                {" · "}{bi(locale, "stability", "稳定")} {me.stability}
              </span>
            </div>

            {/* 33.4.1: the eight AU nationalities that decide instability DRMs,
                citizenship difficulty, annexation and war aims, printed on the
                Austrian display and so printed here too. */}
            {viewer === "AU" && (
              <div className="ie-mat-figure ie-mat-nationalities" data-testid="ie-mat-au-nationalities">
                <span className="ie-mat-figure-label">{t.auNationalities}</span>
                <ul className="ie-mat-nationality-list">
                  {AU_NATIONALITIES.map((nationality) => {
                    const rights = me.rights.includes(nationality);
                    const citizen = me.citizenship.includes(nationality);
                    const state = citizen ? "citizen" : rights ? "rights" : "none";
                    return (
                      <li
                        key={nationality}
                        className="ie-mat-nationality"
                        data-nationality={nationality}
                        data-state={state}
                        data-rights={rights ? "true" : "false"}
                        data-citizenship={citizen ? "true" : "false"}
                        title={`${nationalityLabel(nationality, locale)}: ${
                          citizen ? t.auFullCitizenship : rights ? t.auRights : bi(locale, "no rights", "无权利")
                        }`}
                      >
                        <span className="ie-mat-nationality-name">{nationalityLabel(nationality, locale)}</span>
                        <span className="ie-mat-nationality-state">
                          {citizen ? t.auFullCitizenship : rights ? t.auRights : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      </details>

      {/* 5. 个人信息: industry card, CP chain and Goals. */}
      <h4 className="ie-mat-section" data-testid="ie-mat-personal-heading">{t.personalHeading}</h4>
      <div className="ie-mat-slots">
        <div className="ie-mat-slot" data-testid="ie-mat-industry-card">
          <span className="ie-mat-slot-label">{t.industryCard}</span>
          <span className={`ie-mat-slot-value${me.industryCard ? "" : " empty"}`}>
            {me.industryCard ? cardName(me.industryCard, locale) : bi(locale, "empty", "空")}
          </span>
        </div>
        {/* 25.1 empties every hand at the outbreak and the CP chain belongs to the
            action phase, so the slot has nothing to say in the war. */}
        {!G.gw?.active && (
          <div className="ie-mat-slot" data-testid="ie-mat-cp-chain">
            <span className="ie-mat-slot-label">{t.cpChain}</span>
            <span className="ie-mat-slot-value">
              {me.cpChain.length === 0
                ? <span className="empty">{bi(locale, "empty", "空")}</span>
                : me.cpChain.map((id) => <span key={id} className="ie-mat-chain-card">{cardName(id, locale)}</span>)}
              <small>{me.cpChain.length}/2</small>
            </span>
          </div>
        )}
        {(me.reminders ?? []).length > 0 && (
          <div className="ie-mat-slot" data-testid="ie-mat-reminders">
            <span className="ie-mat-slot-label">{bi(locale, "Reminders", "提醒牌")}</span>
            <span className="ie-mat-slot-value">
              {(me.reminders ?? []).map((id) => <span key={id} className="ie-mat-goal">{cardName(id, locale)}</span>)}
            </span>
          </div>
        )}
        <div className="ie-mat-slot" data-testid="ie-mat-goals">
          <span className="ie-mat-slot-label">{t.goals} · {goals.length}</span>
          <span className="ie-mat-slot-value ie-mat-goal-value">
            {goals.length === 0
              ? <span className="empty">{bi(locale, "empty", "空")}</span>
              : goals.map((id) => {
                const goal = GOALS_BY_ID[id];
                const title = goal ? (locale === "zh_CN" ? goal.titleZh : goal.title) : id;
                const progress = goalProgressDetail(G, viewer, id, locale);
                return (
                  <span key={id} className="ie-mat-goal" data-testid={`ie-mat-goal-${id}`} title={progress ? `${title} — ${progress}` : title}>
                    <span className="ie-mat-goal-title">{title}</span>
                    {progress && <span className="ie-mat-goal-progress">{progress}</span>}
                  </span>
                );
              })}
          </span>
        </div>
      </div>
    </section>
  );
};

/** A card/goal's printed title in the UI language; the id when unknown. */
const cardName = (id: string, locale: "en" | "zh_CN"): string => cardDisplayNameById(id, locale);
