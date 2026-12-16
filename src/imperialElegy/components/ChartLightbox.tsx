/**
 * The reference as a lightbox: one printed chart, full screen.
 *
 * The eleven charts are PNGs; the inline tables (CRT, costs, sequence of play) are
 * markup, anchorable from the track strip, mat and "?" controls. Each chart is
 * transcribed in both UI languages (`referenceCharts/`), so a zh_CN reader opens on
 * the transcription, an English one on the sheet, and a switch swaps them. Focus is
 * trapped, Esc closes, and the page's scroll position comes back.
 */
import React from "react";
import {Icon} from "./Icon";
import {Power} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {bi} from "./boardHelpers";
import {useFocusTrap} from "./useFocusTrap";
import {ChartTextView} from "./ChartTextView";
import {chartTextById} from "./referenceCharts";

export interface ChartEntry {
  id: string;
  /** File under `public/imperial-elegy/charts/` (without extension). */
  file: string;
  title: string;
  titleZh: string;
  /** Full path for non-chart entries: the six displays under `displays/` (UK is PNG). */
  src?: string;
}

export const CHARTS: readonly ChartEntry[] = [
  {id: "map-flashpoints", file: "map-flashpoints", title: "Flashpoints", titleZh: "热点地区"},
  {id: "combat-crt", file: "combat-crt", title: "Combat Results Table", titleZh: "战斗结果表"},
  {id: "colonial-great-wars", file: "colonial-great-wars", title: "Colonial & Great Wars", titleZh: "殖民战争与大战"},
  {id: "war-aims-minors", file: "war-aims-minors", title: "War Aims & Minors", titleZh: "战争目标与小国"},
  {id: "crisis", file: "crisis", title: "Crisis Table", titleZh: "危机表"},
  {id: "influence-track", file: "influence-track", title: "Player Display", titleZh: "玩家面板"},
  {id: "italy-legend", file: "italy-legend", title: "Italy & Legend", titleZh: "意大利与图例"},
  {id: "sequence-of-play", file: "sequence-of-play", title: "Sequence of Play", titleZh: "游戏流程"},
  {id: "counter-count", file: "counter-count", title: "Counter Count", titleZh: "单位数量"},
  {id: "bot-pac-1", file: "bot-pac-1", title: "Bot Player Aid B1", titleZh: "机器人玩家辅助表 B1"},
  {id: "bot-pac-2", file: "bot-pac-2", title: "Bot Player Aid B2", titleZh: "机器人玩家辅助表 B2"},
];

export const chartById = (id: string): ChartEntry | undefined => CHARTS.find((chart) => chart.id === id);

/** A chart's public URL. */
export const chartSrc = (entry: ChartEntry): string => entry.src ?? `/imperial-elegy/charts/${entry.file}.png`;

/** One power's printed display: the mat's "Printed display" opens the viewer's own board. */
export const PLAYER_DISPLAY_EXT: Record<Power, "jpg" | "png"> = {
  GE: "jpg",
  UK: "png",
  FR: "jpg",
  AU: "jpg",
  RU: "jpg",
  OT: "jpg",
};

/**
 * Identity is part of the contract: `ReferenceDrawer` keys an effect on the resolved
 * entry, so a fresh object per render re-opened the chart right after Esc/✕ closed it.
 */
const displayCharts = new Map<string, ChartEntry>();

export const playerDisplayChart = (power: Power, locale: "en" | "zh_CN"): ChartEntry => {
  const key = `${power}:${locale}`;
  const cached = displayCharts.get(key);
  if (cached !== undefined) return cached;
  const entry: ChartEntry = {
    id: `display-${power.toLowerCase()}`,
    file: `display-${power.toLowerCase()}`,
    title: `Player display: ${POWER_DEFS[power].name}`,
    titleZh: `玩家面板：${POWER_DEFS[power].nameZh}`,
    src: `/imperial-elegy/displays/${power}.${PLAYER_DISPLAY_EXT[power]}`,
  };
  displayCharts.set(key, entry);
  return entry;
};

/** The anchor the mat's "Printed display" opens. */
export const displayAnchor = (power: Power): string => `display:${power}`;

/** The power a `display:<POWER>` anchor names, or null; the other half of `displayAnchor`. */
export const displayAnchorPower = (anchor: string): Power | null => {
  const match = /^display:(GE|UK|FR|AU|RU|OT)$/.exec(anchor);
  return match === null ? null : (match[1] as Power);
};

export interface ChartLightboxProps {
  chart: ChartEntry;
  locale: "en" | "zh_CN";
  onClose: () => void;
  onZoom?: () => void;
}

/** Transcription when the reader's language is not the art's, else the printed sheet. */
export const initialChartMode = (chart: ChartEntry, locale: "en" | "zh_CN"): "text" | "print" =>
  (locale === "zh_CN" && chartTextById(chart.id) !== undefined ? "text" : "print");

export const ChartLightbox = ({chart, locale, onClose, onZoom}: ChartLightboxProps) => {
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const title = locale === "zh_CN" ? chart.titleZh : chart.title;
  const text = chartTextById(chart.id);
  const [mode, setMode] = React.useState<"text" | "print">(() => initialChartMode(chart, locale));
  // Another chart may be opened while mounted, so re-pick the default.
  React.useEffect(() => {
    setMode(initialChartMode(chart, locale));
  }, [chart, locale]);
  // Focus moves into the dialog and returns to whatever opened the chart.
  const dialogRef = useFocusTrap<HTMLDivElement>({active: true, onEscape: onClose});
  const showingText = mode === "text" && text !== undefined;

  return (
    <div
      ref={dialogRef}
      className="ie-lightbox"
      data-testid="ie-chart-lightbox"
      data-chart={chart.id}
      data-mode={showingText ? "text" : "print"}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="ie-lightbox-bar">
        <h2 className="ie-lightbox-title">{title}</h2>
        {text !== undefined && (
          <div className="ie-lightbox-modes" role="group" aria-label={bi(locale, "Chart view", "图表视图")}>
            <button
              type="button"
              className="ie-btn secondary"
              data-testid="ie-chart-mode-text"
              aria-pressed={showingText}
              onClick={() => setMode("text")}
            >
              {bi(locale, "Text", "文字")}
            </button>
            <button
              type="button"
              className="ie-btn secondary"
              data-testid="ie-chart-mode-print"
              aria-pressed={!showingText}
              onClick={() => setMode("print")}
            >
              {bi(locale, "Printed sheet", "印刷原图")}
            </button>
          </div>
        )}
        <span className="ie-muted">
          {showingText
            ? bi(locale, "Transcribed from the printed chart · Esc closes", "据印刷图表转录 · Esc 关闭")
            : bi(locale, "Printed chart · Esc closes", "印刷图表 · Esc 关闭")}
        </span>
        <button
          ref={closeRef}
          type="button"
          className="ie-btn secondary"
          data-testid="ie-chart-close"
          onClick={onClose}
          aria-label={bi(locale, "Close the chart", "关闭图表")}
          title={bi(locale, "Close (Esc)", "关闭（Esc）")}
        >
          <Icon name="close" size={16}/>
        </button>
      </div>
      {showingText ? (
        // The transcription is text to read, not a backdrop to dismiss: only ✕
        // and Esc close it, so selecting a line keeps the reader there.
        <div className="ie-lightbox-stage ie-lightbox-text" data-testid="ie-chart-text-stage">
          <ChartTextView chart={text} locale={locale}/>
        </div>
      ) : (
        <div className="ie-lightbox-stage" onClick={onClose}>
          <img
            className="ie-lightbox-image"
            src={chartSrc(chart)}
            alt={title}
            data-testid="ie-chart-image"
            onClick={(event) => {
              event.stopPropagation();
              onZoom?.();
            }}
          />
        </div>
      )}
    </div>
  );
};
