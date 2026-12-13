/**
 * The player panel: the seat's own mat and the six-power overview, side by side,
 * outside the reference drawer.
 *
 * The drawer is reference material (sequence, costs, combat, charts, scores, log);
 * the panel is *this game*: my own display and how the six seats stand.  They used
 * to share one drawer, where the mat was a page-wide figure dropped between the
 * charts and the panel could not lead with the seat's national characteristics.
 *
 *   PlayerPanel   the dock: tabs, close, Esc, the lightbox over the body, and the
 *                 shared towers — it renders either body or both, so the phone
 *                 dock and the desktop column read the same markup
 *   PlayerPanelTab the tab strip ("My panel" / "Powers")
 *   PlayerPowerCard one card of the overview, its national characteristics first
 *
 * Nothing here decides a move or reads private state of another seat: the own card
 * adds the viewer's private chips, every other card stays public.
 */
import React from "react";
import type {ImperialElegyState, Power} from "../types";
import {Icon} from "./Icon";
import {bi} from "./boardHelpers";
import {ieStringsFor, type IELocale} from "./i18n";
import {ChartLightbox, chartById, displayAnchor, playerDisplayChart, type ChartEntry} from "./ChartLightbox";
import {DashboardPublicRows, PowerOverviewCard} from "./DashboardPanel";
import {useRovingTabs} from "./useRovingTabs";

export type PlayerPanelTabId = "mat" | "powers";

export interface PlayerPanelTab {
  key: PlayerPanelTabId;
  label: string;
}

/** The bodies a spectator may open: the overview only. */
export const playerPanelTabs = (viewer: Power | null, locale: IELocale): PlayerPanelTab[] =>
  viewer === null
    ? [{key: "powers", label: ieStringsFor(locale).playerPanelPowers}]
    : [
        {key: "mat", label: ieStringsFor(locale).playerPanelMy},
        {key: "powers", label: ieStringsFor(locale).playerPanelPowers},
      ];

/** A spectator never gets a private body; a hotseat switch falls back to the overview. */
export const resolvePlayerPanelTab = (requested: PlayerPanelTabId, viewer: Power | null): PlayerPanelTabId =>
  viewer === null ? "powers" : requested;

/** The lightbox a chart anchor names, for a body that opens one directly. */
export const playerPanelChart = (anchor: string, locale: IELocale): ChartEntry | null => {
  const power = /^display:(GE|UK|FR|AU|RU|OT)$/.exec(anchor)?.[1] as Power | undefined;
  if (power !== undefined) return playerDisplayChart(power, locale);
  const id = anchor.startsWith("chart:") ? anchor.slice("chart:".length) : anchor;
  return chartById(id) ?? null;
};

// ---- Tab strip -------------------------------------------------------------

export const PlayerPanelTabStrip = ({tabs, selected, onSelect, locale, onClose}: {
  tabs: PlayerPanelTab[];
  selected: PlayerPanelTabId;
  onSelect: (tab: PlayerPanelTabId) => void;
  locale: IELocale;
  /** The close control; omitted when the caller draws it elsewhere (phone dock). */
  onClose?: () => void;
}) => {
  const roving = useRovingTabs(tabs.map((tab) => tab.key), selected, (key) => onSelect(key as PlayerPanelTabId));
  return (
    <div className="ie-player-tabsrow">
      <div
        className="ie-player-tabs"
        role="tablist"
        aria-label={bi(locale, "Player panel sections", "玩家面板分页")}
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`ie-player-tab-${tab.key}`}
            data-testid={`ie-player-tab-${tab.key}`}
            aria-selected={tab.key === selected}
            aria-controls="ie-player-body"
            className={`ie-btn${tab.key === selected ? "" : " secondary"}`}
            {...roving(tab.key)}
            onClick={() => onSelect(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {onClose !== undefined && (
        <button
          type="button"
          className="ie-player-close"
          data-testid="ie-player-panel-close"
          aria-label={bi(locale, "Close the player panel", "关闭玩家面板")}
          title={bi(locale, "Close (Esc)", "关闭（Esc）")}
          onClick={onClose}
        >
          <Icon name="close" size={16}/>
        </button>
      )}
    </div>
  );
};

// ---- The dock --------------------------------------------------------------

export interface PlayerPanelProps {
  G: ImperialElegyState;
  viewer: Power | null;
  active: Power;
  locale: IELocale;
  t: ReturnType<typeof ieStringsFor>;
  /** The own body: `PlayerMat`, already built by the caller (it owns the seat's figures). */
  mat?: React.ReactNode;
  handCounts: Partial<Record<Power, number>>;
  goalCounts: Partial<Record<Power, number>>;
  homeCardTitle: (id: string) => string;
  /** 16.2.3: the public war-reparation markers, printed under the six cards. */
  minorMarkerRows?: [string, number][];
  /** Where the panel started; a session restores it, a fresh open reads `defaultTab`. */
  tab?: PlayerPanelTabId;
  onTab: (tab: PlayerPanelTabId) => void;
  /** The desktop column: rendered in place. Absent on the phone, whose dock places it. */
  open?: boolean;
  onClose?: () => void;
  /** Draw the header's own tab strip; the phone dock draws its switch instead. */
  showTabs?: boolean;
  /** A spectator reads the public overview only, and is told so. */
  spectatorNote?: boolean;
}

/**
 * One body, keyed by tab. `data-testid` is stable per body, so tests and the
 * lightbox target the same nodes whichever shell holds the panel.
 */
export const PlayerPanelBody = ({
  G, viewer, active, locale, t, mat, handCounts, goalCounts, homeCardTitle, minorMarkerRows = [], tab,
}: Omit<PlayerPanelProps, "onTab" | "open" | "onClose" | "showTabs" | "spectatorNote">) => {
  const selected = resolvePlayerPanelTab(tab ?? "mat", viewer);
  const showMat = selected === "mat" && viewer !== null;
  return (
    <div
      className="ie-player-body"
      id="ie-player-body"
      data-testid="ie-player-body"
      data-tab={selected}
      role="tabpanel"
      aria-labelledby={`ie-player-tab-${selected}`}
      tabIndex={0}
    >
      {/* Mounted for a seated reader even when the overview is in front: a body
          that unmounts loses its scroll, and the reader's place is the point. */}
      {viewer !== null && (
        <div className="ie-player-mat" data-testid="ie-player-mat" hidden={!showMat}>
          {mat ?? (
            <p className="ie-muted" data-testid="ie-player-mat-empty">
              {bi(locale, "Your display is not being shown here.", "此处不显示你的面板。")}
            </p>
          )}
        </div>
      )}
      {/* The overview is always in the DOM: the six cards are the one answer a
          spectator, a hotseat hand-over and a learner all need. */}
      <div
        className="ie-player-powers"
        data-testid="ie-player-powers"
        hidden={selected !== "powers"}
      >
        <div className="ie-dashboard ie-dashboard-panel">
          {(["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]).map((power) => (
            <PowerOverviewCard
              key={power}
              G={G}
              power={power}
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
        <DashboardPublicRows G={G} locale={locale} t={t} minorMarkerRows={minorMarkerRows}/>
      </div>
    </div>
  );
};

/**
 * The panel with its own chrome: header, tab strip, body and lightbox. Used by the
 * desktop column; the phone dock reuses the pieces inside its own sheet.
 */
export const PlayerPanel = ({
  G, viewer, active, locale, t, mat, handCounts, goalCounts, homeCardTitle, minorMarkerRows = [],
  tab = "mat", onTab, open = true, onClose, spectatorNote = false,
}: PlayerPanelProps) => {
  // A body may open a printed chart directly (the mat's display button); the
  // lightbox sits over the panel, so closing it returns to the same scroll.
  const [lightbox, setLightbox] = React.useState<ChartEntry | null>(null);
  const tabs = playerPanelTabs(viewer, locale);
  const selected = resolvePlayerPanelTab(tab, viewer);

  // Esc closes the lightbox first, then the panel (the host owns the panel state).
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || lightbox !== null) return;
      event.preventDefault();
      onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lightbox, onClose]);

  // Re-opened at the same tab: the body keeps its scroll, nothing jumps.
  const body = (
    <PlayerPanelBody
      G={G} viewer={viewer} active={active} locale={locale} t={t} mat={mat}
      handCounts={handCounts} goalCounts={goalCounts} homeCardTitle={homeCardTitle}
      minorMarkerRows={minorMarkerRows}
      tab={selected}
    />
  );

  return (
    <>
      <aside
        className="ie-player-panel"
        data-testid="ie-player-panel"
        data-open={open ? "true" : "false"}
        data-tab={selected}
        aria-label={bi(locale, "Player panel", "玩家面板")}
        hidden={!open}
      >
        <header className="ie-player-head">
          <h2>{bi(locale, "Player panel", "玩家面板")}</h2>
          {onClose !== undefined && (
            <button
              type="button"
              className="ie-btn secondary"
              data-testid="ie-player-panel-close"
              onClick={onClose}
              aria-label={bi(locale, "Close the player panel", "关闭玩家面板")}
              title={bi(locale, "Close (Esc)", "关闭（Esc）")}
            >
              <Icon name="close" size={16}/>
            </button>
          )}
        </header>
        <PlayerPanelTabStrip tabs={tabs} selected={selected} onSelect={onTab} locale={locale}/>
        {spectatorNote && (
          <p className="ie-player-spectator" data-testid="ie-player-spectator">
            {bi(locale, "Spectating: the public overview of all six powers only.", "观战：仅显示六国公开总览。")}
          </p>
        )}
        {body}
      </aside>
      {lightbox !== null && <ChartLightbox chart={lightbox} locale={locale} onClose={() => setLightbox(null)}/>}
    </>
  );
};

/** The anchor for a power's printed display, for callers that open it themselves. */
export const powerDisplayAnchor = (power: Power): string => displayAnchor(power);
