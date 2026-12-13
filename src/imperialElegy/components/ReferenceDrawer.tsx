import React from "react";
import {Icon} from "./Icon";
import {bi} from "./boardHelpers";
import {ChartLightbox, chartById, displayAnchorPower, playerDisplayChart, type ChartEntry} from "./ChartLightbox";
import {ReferenceTables} from "./referenceTables";
import type {CoreSlice, ReferenceSlice} from "./boardSlices";

export interface ReferenceDrawerProps {
  core: CoreSlice;
  reference: ReferenceSlice;
  /** Drawer open state, owned by the board so any control can open it. */
  open: boolean;
  anchor?: string | null;
  onOpen: (anchor: string) => void;
  onClose: () => void;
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
  if (anchor === "mat") return {chart: null, section: "mat"};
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

export const ReferenceDrawer = ({core, reference, open, anchor = null, onOpen, onClose, mat}: ReferenceDrawerProps) => {
  const locale = core.locale;
  // Memoised so the lightbox effect fires only on a real anchor or locale change.
  const resolved = React.useMemo(() => resolveAnchor(anchor, locale), [anchor, locale]);
  const [lightbox, setLightbox] = React.useState<ChartEntry | null>(null);
  const section = resolved.chart ? (anchor?.startsWith("display:") && mat ? "mat" : "charts") : resolved.section;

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

  const close = () => {
    setLightbox(null);
    onClose();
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
        <ReferenceTables
          {...reference}
          locale={core.actualLocale}
          t={core.t}
          mat={mat}
          open={open}
          anchor={section}
          onSelect={(key) => onOpen(key === "mat" ? key : `rules:${key}`)}
          cardFaceMode={core.cardFaceMode}
          onOpenChart={setLightbox}
        />
      </aside>
      {lightbox !== null && (
        <ChartLightbox chart={lightbox} locale={locale} onClose={() => setLightbox(null)}/>
      )}
    </>
  );
};
