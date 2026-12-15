/**
 * The player panel: the seat's own mat and the six-power overview, side by side,
 * outside the reference drawer.
 *
 * The drawer is reference material (sequence, costs, combat, charts, scores, log);
 * the panel is *this game*: my own display and how the six seats stand.  They used
 * to share one drawer, where the mat was a page-wide figure dropped between the
 * charts and the panel could not lead with the seat's national characteristics.
 *
 *   PlayerPanel   the desktop shell: header, tabs, close and the shared towers —
 *                 it renders either body or both, so the phone dock and the
 *                 desktop column read the same markup. Esc and the chart-lightbox
 *                 chrome belong to the host, which has one handler for both shells.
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
import {chartById, displayAnchor, playerDisplayChart, type ChartEntry} from "./ChartLightbox";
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
  /** Bumps when a lightbox over the bodies closes, so the saved scroll is put back. */
  restoreToken?: number;
}

/**
 * One body, keyed by tab. `data-testid` is stable per body, so tests and the
 * lightbox target the same nodes whichever shell holds the panel.
 */
export interface PlayerPanelBodyProps extends Omit<PlayerPanelProps, "onTab" | "open" | "onClose" | "showTabs" | "spectatorNote" | "restoreToken"> {
  /** False while the shell is hidden; scroll memory restores when it returns. */
  visible?: boolean;
  /** Bumps when a lightbox over the body closes, so the saved scroll is put back. */
  restoreToken?: number;
  /** False when the tab strip is not in the DOM (the phone dock is on another tab). */
  tabStripPresent?: boolean;
}

export const PlayerPanelBody = ({
  G, viewer, active, locale, t, mat, handCounts, goalCounts, homeCardTitle, minorMarkerRows = [], tab,
  visible = true, restoreToken = 0, tabStripPresent = true,
}: PlayerPanelBodyProps) => {
  const selected = resolvePlayerPanelTab(tab ?? "mat", viewer);
  const showMat = selected === "mat" && viewer !== null;
  // Each body keeps its own scroll position; switching tabs or returning from a
  // lightbox must not drop the reader halfway down the other page.
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  const scrollByTab = React.useRef<Partial<Record<PlayerPanelTabId, number>>>({});
  const restoring = React.useRef(false);
  const lastTab = React.useRef(selected);
  // A tab switch lays out the new body before the effect below puts its saved
  // offset back; ignore any transient scroll (including the browser clamping the
  // previous page's offset) until the restore has settled.
  if (lastTab.current !== selected) {
    lastTab.current = selected;
    restoring.current = true;
  }
  const restoreScroll = React.useCallback((target: PlayerPanelTabId) => {
    const apply = () => {
      const body = bodyRef.current;
      if (body === null) return;
      body.scrollTop = scrollByTab.current[target] ?? 0;
    };
    apply();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(apply);
  }, []);
  React.useEffect(() => {
    if (!visible) return;
    restoring.current = true;
    restoreScroll(selected);
    let cancelled = false;
    const finish = () => { if (!cancelled) restoring.current = false; };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (cancelled) return;
        requestAnimationFrame(finish);
      });
    } else {
      finish();
    }
    return () => { cancelled = true; };
  }, [selected, visible, restoreToken, restoreScroll]);
  const rememberScroll = React.useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const body = event.currentTarget;
    // A hidden scroller may report 0; never let that overwrite a reader's place.
    if (!visible || restoring.current || body.getClientRects().length === 0) return;
    scrollByTab.current[selected] = body.scrollTop;
  }, [selected, visible]);
  const ariaLabelledBy = tabStripPresent ? `ie-player-tab-${selected}` : undefined;
  return (
    <div
      ref={bodyRef}
      className="ie-player-body"
      id="ie-player-body"
      data-testid="ie-player-body"
      data-tab={selected}
      role="tabpanel"
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabelledBy === undefined ? bi(locale, "Player panel", "玩家面板") : undefined}
      tabIndex={0}
      onScroll={rememberScroll}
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
 * The panel with its own chrome: header, tab strip and body. Used by the desktop
 * column; the phone dock reuses the pieces inside its own sheet.
 */
export const PlayerPanel = ({
  G, viewer, active, locale, t, mat, handCounts, goalCounts, homeCardTitle, minorMarkerRows = [],
  tab = "mat", onTab, open = true, onClose, showTabs = true, spectatorNote = false, restoreToken = 0,
}: PlayerPanelProps) => {
  const tabs = playerPanelTabs(viewer, locale);
  const selected = resolvePlayerPanelTab(tab, viewer);
  return (
    <aside
      className="ie-player-panel"
      id="ie-player-panel"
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
      {showTabs && (
        <PlayerPanelTabStrip tabs={tabs} selected={selected} onSelect={onTab} locale={locale}/>
      )}
      {spectatorNote && (
        <p className="ie-player-spectator" data-testid="ie-player-spectator">
          {bi(locale, "Spectating: the public overview of all six powers", "观战：仅显示六国公开总览。")}
        </p>
      )}
      <PlayerPanelBody
        G={G} viewer={viewer} active={active} locale={locale} t={t} mat={mat}
        handCounts={handCounts} goalCounts={goalCounts} homeCardTitle={homeCardTitle}
        minorMarkerRows={minorMarkerRows}
        tab={selected}
        visible={open}
        restoreToken={restoreToken}
        tabStripPresent={showTabs}
      />
    </aside>
  );
};

/** The anchor for a power's printed display, for callers that open it themselves. */
export const powerDisplayAnchor = (power: Power): string => displayAnchor(power);
