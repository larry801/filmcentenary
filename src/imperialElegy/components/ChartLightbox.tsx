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
  /** Called when the reader zooms or fits the printed chart; the lightbox owns the zoom itself. */
  onZoom?: () => void;
}

/** Printed charts step through fit (1×), 2× and 3×; the stage scrolls to pan. */
export const CHART_ZOOM_MAX = 3;

/** Transcription when the reader's language is not the art's, else the printed sheet. */
export const initialChartMode = (chart: ChartEntry, locale: "en" | "zh_CN"): "text" | "print" =>
  (locale === "zh_CN" && chartTextById(chart.id) !== undefined ? "text" : "print");

export const ChartLightbox = ({chart, locale, onClose, onZoom}: ChartLightboxProps) => {
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const previousZoom = React.useRef(1);
  const title = locale === "zh_CN" ? chart.titleZh : chart.title;
  const text = chartTextById(chart.id);
  const [view, setView] = React.useState<{mode: "text" | "print"; zoom: number}>(() => ({
    mode: initialChartMode(chart, locale),
    zoom: 1,
  }));
  const {mode, zoom} = view;
  const chooseMode = (next: "text" | "print") => {
    previousZoom.current = 1;
    setView((current) => ({...current, mode: next, zoom: 1}));
  };
  // Another chart may be opened while mounted, so re-pick the default view and
  // the fitting scale.
  React.useEffect(() => {
    previousZoom.current = 1;
    const stage = stageRef.current;
    if (stage !== null) {
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
    }
    setView({mode: initialChartMode(chart, locale), zoom: 1});
  }, [chart, locale]);
  // Keep the point at the centre of the stage under the reader's eye when the
  // scale changes; a fit view opens centred on the chart.
  React.useEffect(() => {
    const stage = stageRef.current;
    const previous = previousZoom.current;
    if (stage === null || zoom === previous) return;
    previousZoom.current = zoom;
    if (zoom <= 1) {
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      return;
    }
    if (previous <= 1) {
      stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
      stage.scrollTop = Math.max(0, (stage.scrollHeight - stage.clientHeight) / 2);
      return;
    }
    const ratio = zoom / previous;
    stage.scrollLeft = Math.max(0, (stage.scrollLeft + stage.clientWidth / 2) * ratio - stage.clientWidth / 2);
    stage.scrollTop = Math.max(0, (stage.scrollTop + stage.clientHeight / 2) * ratio - stage.clientHeight / 2);
  }, [zoom]);
  // Focus moves into the dialog and returns to whatever opened the chart.
  const dialogRef = useFocusTrap<HTMLDivElement>({active: true, onEscape: onClose});
  const showingText = mode === "text" && text !== undefined;
  const zoomTo = (next: number) => {
    const clamped = Math.min(CHART_ZOOM_MAX, Math.max(1, next));
    if (clamped === zoom) return;
    setView((current) => ({...current, zoom: clamped}));
    onZoom?.();
  };
  const toggleImageZoom = () => zoomTo(zoom === 1 ? 2 : 1);

  return (
    <div
      ref={dialogRef}
      className="ie-lightbox"
      data-testid="ie-chart-lightbox"
      data-chart={chart.id}
      data-mode={showingText ? "text" : "print"}
      data-zoom={zoom}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="ie-lightbox-bar">
        <h2 className="ie-lightbox-title">{title}</h2>
        <span className="ie-muted">
          {showingText
            ? bi(locale, "Transcribed from the printed chart · Esc closes", "据印刷图表转录 · Esc 关闭")
            : bi(locale, "Printed chart · Esc closes", "印刷图表 · Esc 关闭")}
        </span>
        <div className="ie-lightbox-actions">
          {text !== undefined && (
            <div className="ie-lightbox-modes" role="group" aria-label={bi(locale, "Chart view", "图表视图")}>
              <button
                type="button"
                className="ie-btn secondary"
                data-testid="ie-chart-mode-text"
                aria-pressed={showingText}
                onClick={() => chooseMode("text")}
              >
                {bi(locale, "Text", "文字")}
              </button>
              <button
                type="button"
                className="ie-btn secondary"
                data-testid="ie-chart-mode-print"
                aria-pressed={!showingText}
                onClick={() => chooseMode("print")}
              >
                {bi(locale, "Printed sheet", "印刷原图")}
              </button>
            </div>
          )}
          {showingText ? null : (
            <div className="ie-lightbox-zoom" role="group" aria-label={bi(locale, "Chart zoom", "图表缩放")}>
              <button
                type="button"
                className="ie-btn secondary"
                data-testid="ie-chart-zoom-out"
                aria-label={bi(locale, "Zoom out", "缩小图表")}
                title={bi(locale, "Zoom out", "缩小图表")}
                disabled={zoom <= 1}
                onClick={() => zoomTo(zoom - 1)}
              >
                −
              </button>
              <span className="ie-lightbox-zoom-level" aria-hidden="true">{zoom}×</span>
              <button
                type="button"
                className="ie-btn secondary"
                data-testid="ie-chart-zoom-in"
                aria-label={bi(locale, "Zoom in", "放大图表")}
                title={bi(locale, "Zoom in", "放大图表")}
                disabled={zoom >= CHART_ZOOM_MAX}
                onClick={() => zoomTo(zoom + 1)}
              >
                +
              </button>
            </div>
          )}
        </div>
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
        <div
          ref={stageRef}
          className="ie-lightbox-stage"
          data-zoomed={zoom > 1 ? "true" : "false"}
          onClick={onClose}
        >
          <img
            className="ie-lightbox-image"
            src={chartSrc(chart)}
            alt={title}
            data-testid="ie-chart-image"
            draggable={false}
            style={zoom > 1 ? {width: `${zoom * 100}%`} : undefined}
            onClick={(event) => {
              event.stopPropagation();
              toggleImageZoom();
            }}
          />
        </div>
      )}
    </div>
  );
};
