/**
 * The reference drawer: a right-hand panel plus a full-screen chart lightbox, replacing the
 * old Reference tab and chart grid. Opened on purpose at an anchor (track strip "?", the mat,
 * a stepper step), it shows inline tables first (CRT from `crt()`, costs from `ACTION_COSTS`,
 * sequence from `phaseSteps`) then the printed PNG charts. Other powers' dashboards live here.
 */
import React from "react";
import {Icon} from "./Icon";
import {ieT} from "./i18n";
import {bi} from "./boardHelpers";
import {ChartLightbox, chartById, displayAnchorPower, playerDisplayChart, type ChartEntry} from "./ChartLightbox";
import {ReferenceTables} from "./referenceTables";
import type {CoreSlice, ReferenceSlice} from "./boardSlices";

export interface ReferenceDrawerProps {
  core: CoreSlice;
  reference: ReferenceSlice;
  /** Drawer open state, owned by the board so any control can open it. */
  open?: boolean;
  anchor?: string | null;
  onOpen?: (anchor: string) => void;
  onClose?: () => void;
  /** The viewer's own printed display, which no longer holds a table column. */
  mat?: React.ReactNode;
}

/**
 * Anchors: `chart:<id>`, `rules:<key>` (inline section) and `display:<POWER>` (the mat's own
 * board). The stepper's phase anchors (`rules:prep`, …) all open and highlight `sequence`;
 * the inline tables keep their own anchors and unknown keys pass through.
 */
const SEQUENCE_ANCHORS: Readonly<Record<string, string>> = {
  prep: "sequence",
  diplomacy: "sequence",
  action: "sequence",
  end: "sequence",
  initiative: "sequence",
  maneuver: "sequence",
  victory: "sequence",
};

export const resolveAnchor = (anchor: string | null | undefined, locale: "en" | "zh_CN" = "en"): {chart: ChartEntry | null; section: string | null} => {
  if (!anchor) return {chart: null, section: null};
  // `display:<POWER>` is the mat's own board under `displays/`, not one of the nine charts.
  const displayPower = displayAnchorPower(anchor);
  if (displayPower !== null) return {chart: playerDisplayChart(displayPower, locale), section: null};
  if (anchor.startsWith("chart:")) {
    const id = anchor.slice("chart:".length);
    return {chart: chartById(id) ?? null, section: null};
  }
  if (anchor.startsWith("rules:")) {
    const key = anchor.slice("rules:".length);
    return {chart: null, section: SEQUENCE_ANCHORS[key] ?? key};
  }
  // A bare id is a chart id, for convenience.
  return {chart: chartById(anchor) ?? null, section: null};
};

export const ReferenceDrawer = ({core, reference, open: openProp, anchor = null, onOpen, onClose, mat}: ReferenceDrawerProps) => {
  const t: ReturnType<typeof ieT> = core.t;
  const locale = core.locale;
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = openProp ?? internalOpen;
  // Memoised so the lightbox effect fires only on a real anchor or locale change.
  const resolved = React.useMemo(() => resolveAnchor(anchor, locale), [anchor, locale]);
  const [lightbox, setLightbox] = React.useState<ChartEntry | null>(null);

  // Opening the drawer at a chart means opening that chart: the PNGs are unreadable at drawer width.
  React.useEffect(() => {
    if (open && resolved.chart) setLightbox(resolved.chart);
  }, [open, resolved.chart]);

  // Esc anywhere in the page closes the drawer once its lightbox is shut.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || lightbox !== null) return;
      event.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `close` is re-created each render; only the `lightbox` guard matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lightbox]);

  const setOpen = (next: boolean) => {
    if (next && onOpen) onOpen(anchor ?? "chart:sequence-of-play");
    else if (!next && onClose) onClose();
    else setInternalOpen(next);
  };

  const close = () => {
    setLightbox(null);
    setOpen(false);
  };

  return (
    <>
      <aside
        className="ie-ref-drawer"
        data-testid="ie-reference-drawer"
        data-open={open ? "true" : "false"}
        aria-label={bi(locale, "Reference", "参考")}
        hidden={!open}
      >
        <header className="ie-ref-head">
          <h2>{bi(locale, "Reference", "参考")}</h2>
          <button
            type="button"
            className="ie-btn secondary"
            data-testid="ie-reference-close"
            onClick={close}
            aria-label={bi(locale, "Close the reference", "关闭参考")}
            title={bi(locale, "Close (Esc)", "关闭（Esc）")}
          >
            <Icon name="close" size={16}/>
          </button>
        </header>
        <div className="ie-ref-body">
          {mat !== undefined && (
            <section className="ie-ref-mat" data-testid="ie-ref-mat" aria-label={bi(locale, "Your display", "你的面板")}>
              <h3 className="ie-ref-mat-title">{bi(locale, "Your display", "你的面板")}</h3>
              {mat}
            </section>
          )}
          {/* The drawer's stale slice copy lost `locale` (resolved late in the
              hook), so the board's values are passed explicitly here. */}
          <ReferenceTables
            {...reference}
            locale={core.actualLocale}
            t={core.t}
            anchor={resolved.section}
            cardFaceMode={core.cardFaceMode}
            onOpenChart={(entry) => setLightbox(entry)}
          />
        </div>
      </aside>
      {lightbox !== null && (
        <ChartLightbox chart={lightbox} locale={locale} onClose={() => setLightbox(null)}/>
      )}
    </>
  );
};
