/**
 * The 52 px track strip: the row above the table, reading like the printed
 * display — decade, sequence of play (each step opens its reference), World
 * Tension with the "3: no war" warning, the alliance markers, the Great War
 * turn, then the round controls.  It replaces the old command bar, so it also
 * carries the CP readout (`ie-command-cp`) and the phase buttons.  Presentation
 * only: every value and action comes from the board model.
 */
import React from "react";
import {ImperialElegyState, Power, POWERS} from "../types";
import {IEBadge} from "./theme";
import {ieT} from "./i18n";
import {bi, controlLabel, PHASE_LABEL} from "./boardHelpers";
import {Icon} from "./Icon";
import {phaseSteps, type PhaseStep} from "./phaseSteps";
import type {PhaseAction} from "./PhaseActions";

export interface TrackStripProps {
  G: ImperialElegyState;
  viewer: Power | null;
  active: Power;
  phase: string;
  war: ImperialElegyState["war"] | null;
  gw: ImperialElegyState["gw"] | null;
  /** CP left for the acting seat; a spectator sees the public wallet. */
  cp: number;
  cpBudget: () => number;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  /**
   * The ☰ menu's body, as a render function so an entry can close the panel it
   * was chosen from (`ie-open-scores` opens the reference drawer; leaving the
   * menu open would put a popover under the drawer).
   */
  menu?: (close: () => void) => React.ReactNode;
  status?: React.ReactNode;
  /** A decision waiting on another seat (hotseat). */
  notice?: React.ReactNode;
  /** The hotseat's seat tabs, rendered inline so the board has one top row. */
  seats?: React.ReactNode;
  /** The viewer's four printed figures (VP, stability, manpower, industry). */
  stats?: React.ReactNode;
  /** The instruction drawer's toggle (desktop). */
  panel?: {open: boolean; onToggle: () => void; label: string; badge?: boolean};
  /** The hand drawer's toggle (desktop): a second left drawer, opened from here. */
  hand?: {
    open: boolean;
    onToggle: () => void;
    label: string;
    count?: number;
    disabled?: boolean;
    disabledTitle?: string;
  };
  /** The full-screen map mode's state and toggle (a round ⛶ beside ? / ☰). */
  fullscreen?: {on: boolean; onToggle: () => void};
  /** Opens the reference drawer at an anchor. */
  onOpenReference?: (anchor: string) => void;
}

const DECADE_LABEL: Record<string, {en: string; zh: string}> = {
  "1850s": {en: "1850s", zh: "1850年代"},
  "1860s": {en: "1860s", zh: "1860年代"},
  "1870s": {en: "1870s", zh: "1870年代"},
  "1880s": {en: "1880s", zh: "1880年代"},
  "1890s": {en: "1890s", zh: "1890年代"},
  "1900s": {en: "1900s", zh: "1900年代"},
  "1910s": {en: "1910s", zh: "1910年代"},
};

/** The alliance box an MPIT marker sits in, as the printed track names them. */
const ALLIANCE_MARKERS: readonly {box: string; short: string; title: string; titleZh: string}[] = [
  {box: "teCommitted", short: "cTA", title: "TE committed", titleZh: "协约承诺"},
  {box: "teAligned", short: "aTA", title: "TE aligned", titleZh: "协约倾向"},
  {box: "neutral", short: "N", title: "Neutral", titleZh: "中立"},
  {box: "taAligned", short: "aTE", title: "TA aligned", titleZh: "同盟倾向"},
  {box: "taCommitted", short: "cTE", title: "TA committed", titleZh: "同盟承诺"},
];

export const TrackStrip = ({
  G, viewer, active, phase, war, gw, cp, cpBudget, locale, t,
  menu, status, notice, seats, stats, panel, hand, fullscreen, onOpenReference,
}: TrackStripProps) => {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const menuButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const closeMenu = React.useCallback(() => setMenuOpen(false), []);
  /**
   * The ☰ menu follows the map's 视图 menu: an outside press closes it, `Esc`
   * closes it and returns focus to the opener, and the panel stays mounted
   * (`hidden`) so the static suites and a screen reader see the same tree.
   * The handler runs only while the menu is open and refuses a key another
   * surface claimed, so one `Esc` closes the menu and the next reaches the
   * drawer.
   */
  React.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      const node = event.target as HTMLElement | null;
      if (node === null || typeof node.closest !== "function") return;
      if (menuRef.current?.contains(node) || node.closest(".ie-track-menu-wrap") !== null) return;
      setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      if (event.defaultPrevented) return;
      event.preventDefault();
      setMenuOpen(false);
      menuButtonRef.current?.focus({preventScroll: true});
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  // 27.0: once the Great War runs the campaign clock is frozen and the Alliance
  // Track is resolved into the GW rosters, so the strip follows the war's turn and the peacetime tracks are hidden until the game ends.
  const gwActive = gw !== null && gw.active;
  const steps = React.useMemo(() => phaseSteps({
    phase: phase as ImperialElegyState["phase"],
    war,
    gw,
    endPhase: G.endPhase,
  }), [phase, war, gw, G.endPhase]);
  const currentStep = steps.find((step) => step.current);

  const openRef = (anchor: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    onOpenReference?.(anchor);
  };

  const decade = DECADE_LABEL[G.decade ?? ""] ?? {en: G.decade ?? "", zh: G.decade ?? ""};
  const stepLabel = (step: PhaseStep): string => (locale === "zh_CN" ? step.titleZh : step.title);

  return (
    <header className="ie-track-strip" data-testid="ie-track-strip">
      <div
        className="ie-track-decade"
        data-testid="ie-track-decade"
        title={gwActive
          ? bi(locale, "Great War turn and decade", "大战回合与年代")
          : bi(locale, "Campaign turn and decade", "战役回合与年代")}
      >
        <span className="ie-track-decade-turn" data-testid="ie-track-turn">
          {gwActive && gw !== null ? `GW ${gw.turn}` : `T${G.turn}`}
        </span>
        {/* The same `ie-sub` line the header carried, localized by
            `decadeLabel`; in the Great War the campaign turn is frozen, so the
            token above carries the war's own turn instead. */}
        <span className="ie-track-decade-label ie-sub">
          {gwActive
            ? `${t.subtitle} · ${locale === "zh_CN" ? decade.zh : decade.en}`
            : `${t.subtitle} · ${t.turn} ${G.turn} · ${locale === "zh_CN" ? decade.zh : decade.en}`}
        </span>
      </div>

      {seats !== undefined && <div className="ie-statusline-seats">{seats}</div>}

      {/*
        The step chip names the current step and acting power.  It is a label,
        not a control: the `?` button opens the same reference, and it replaced
        the four-button stepper.  It is the only place the desktop row names the
        step, since the turn panel's `ie-command-phase` lives in the drawer.
      */}
      <span
        className="ie-track-step"
        data-testid="ie-track-step"
        title={bi(locale, "Current step and acting power", "当前步骤与行动方")}
      >
        <span className="ie-track-step-name">
          {currentStep !== undefined ? stepLabel(currentStep) : PHASE_LABEL(t, phase)}
        </span>
        <span className="ie-track-step-power">
          <i className={`ie-power-pip ie-power-pip-${active.toLowerCase()}`} aria-hidden="true"/>
          {active}
        </span>
      </span>

      <div className="ie-track-status">
        {/* 3.7 / 13.0 and the 8.0 Alliance Track are both settled by the
            outbreak (`G.wtt` pins at 5, `formAlliances` writes the rosters the
            Great War panel prints), so neither is shown once the war runs. */}
        {!gwActive && (
          <>
            <span
              className={`ie-track-wtt${G.wtt >= 3 ? " warn" : ""}`}
              data-testid="ie-track-wtt"
              title={G.wtt >= 3 ? bi(locale, "World Tension 3+: no new wars may be declared", "世界紧张 3+：不能发动新的战争") : bi(locale, "World Tension: 3 or more forbids new wars", "世界紧张：达到 3 或以上禁止新的战争")}
            >
              <span className="ie-track-wtt-label">{t.wtt}</span>
              <span className="ie-track-wtt-pips" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <i key={n} className={n <= G.wtt ? (n === 3 ? "on at3" : "on") : ""}/>
                ))}
              </span>
              <b>{G.wtt}</b>
              <span className="ie-track-wtt-note">{bi(locale, "3: no war", "3：禁战")}</span>
            </span>

            <span className="ie-track-alliance" data-testid="ie-track-alliance" title={bi(locale, "Alliance track markers by power", "各国同盟轨标记")}>
              {ALLIANCE_MARKERS.map((marker) => {
                const holders = POWERS.filter((power) => G.powers[power]?.alliance === marker.box && G.powers[power]?.eliminated !== true);
                return (
                  <span
                    key={marker.box}
                    className={`ie-track-box${marker.box === "neutral" ? " neutral" : ""}${holders.length > 0 ? " held" : ""}`}
                    data-testid={`ie-track-box-${marker.box}`}
                    title={`${locale === "zh_CN" ? marker.titleZh : marker.title}: ${holders.length === 0 ? "—" : holders.map((p) => t.seats[p]).join(", ")}`}
                  >
                    <span className="ie-track-box-name" aria-hidden="true">{marker.short}</span>
                    <span className="ie-track-box-pips">
                      {holders.length === 0
                        ? <span className="ie-track-box-empty" aria-hidden="true">·</span>
                        : holders.map((power) => (
                          <i key={power} className={`ie-power-pip ie-power-pip-${power.toLowerCase()}`} title={t.seats[power]}/>
                        ))}
                    </span>
                  </span>
                );
              })}
            </span>
          </>
        )}

        {war !== null && !gwActive && (
          <span className="ie-track-war" data-testid="ie-track-war">
            <IEBadge tone="warn">{controlLabel(t, war.attacker, locale)} — {controlLabel(t, war.defender, locale)}</IEBadge>
          </span>
        )}
      </div>

      {stats !== undefined && <div className="ie-track-stats">{stats}</div>}

      <div className="ie-track-cp" data-testid="ie-command-cp" title={bi(locale, "CP left this impulse", "本行动轮剩余 CP")}>
        <span className="ie-track-cp-label">{t.cp.replace(/\s*CP\s*$/, "")}</span>
        <b>{cp}</b>
      </div>

      {status !== undefined && <div className="ie-track-badges">{status}</div>}

      {panel !== undefined && (
        <button
          type="button"
          className="ie-panel-toggle"
          data-testid="ie-panel-toggle"
          data-open={panel.open ? "true" : "false"}
          aria-expanded={panel.open}
          aria-controls="ie-dock"
          title={panel.label}
          onClick={panel.onToggle}
        >
          {panel.label}
          {panel.badge === true && <i className="ie-panel-pip" aria-hidden="true"/>}
        </button>
      )}

      {hand !== undefined && (
        <button
          type="button"
          className="ie-panel-toggle"
          data-testid="ie-hand-toggle"
          data-open={hand.open ? "true" : "false"}
          aria-expanded={hand.open}
          aria-controls="ie-hand-tray"
          title={hand.disabled === true && hand.disabledTitle !== undefined
            ? hand.disabledTitle
            : hand.label}
          disabled={hand.disabled === true}
          onClick={hand.onToggle}
        >
          {hand.label}
          {hand.count !== undefined && hand.count > 0 && (
            <span className="ie-panel-count">{hand.count}</span>
          )}
        </button>
      )}

      <div className="ie-track-round">
        {fullscreen !== undefined && (
          <button
            type="button"
            className="ie-round-btn"
            data-testid="ie-map-fullscreen-toggle"
            aria-pressed={fullscreen.on}
            aria-label={fullscreen.on
              ? bi(locale, "Exit full screen", "退出全屏")
              : bi(locale, "Full-screen map", "全屏地图")}
            title={fullscreen.on
              ? bi(locale, "Exit full screen (Esc)", "退出全屏（Esc）")
              : bi(locale, "Full-screen map (f)", "全屏地图（f）")}
            onClick={fullscreen.onToggle}
          >
            <Icon name={fullscreen.on ? "minimize" : "maximize"} size={16}/>
          </button>
        )}
        <button
          type="button"
          className="ie-round-btn"
          data-testid="ie-open-reference"
          aria-label={bi(locale, "Open the rules reference for this step", "打开本阶段规则参考")}
          title={bi(locale, "Reference (?)", "规则参考（?）")}
          onClick={openRef(currentStep?.anchor ?? "chart:sequence-of-play")}
        >
          ?
        </button>
        <div className="ie-track-menu-wrap">
          <button
            type="button"
            ref={menuButtonRef}
            className="ie-round-btn"
            data-testid="ie-menu-toggle"
            aria-expanded={menuOpen ? "true" : "false"}
            aria-controls="ie-track-menu-panel"
            aria-label={bi(locale, "Menu", "菜单")}
            title={bi(locale, "Menu", "菜单")}
            onClick={() => setMenuOpen((open) => !open)}
          >
            ☰
          </button>
          {menu !== undefined && (
            <div
              className="ie-track-menu"
              id="ie-track-menu-panel"
              ref={menuRef}
              data-testid="ie-menu"
              data-open={menuOpen ? "true" : "false"}
              role="group"
              aria-label={bi(locale, "Display, reference and game", "显示、参考与本局")}
              hidden={!menuOpen}
            >
              {menu(closeMenu)}
            </div>
          )}
        </div>
      </div>

      {notice !== undefined && <div className="ie-command-notice">{notice}</div>}
      <span className="ie-sr-only" data-testid="ie-command-phase">{PHASE_LABEL(t, phase)}</span>
      <span className="ie-sr-only" data-testid="ie-command-active">{t.active}: {t.seats[active]}</span>
      {viewer === null && <span className="ie-sr-only">{t.spectators}</span>}
    </header>
  );
};
