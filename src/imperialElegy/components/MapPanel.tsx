/**
 * The map south edge: the selected-space card, the zoom/fit buttons and the
 * printed-legend key for the target rings. The card sits below the map so it never
 * covers a target; its "Open orders" control gives a fresh match a way into the
 * drawer that starts closed.
 */
import React from "react";
import {ImperialElegyState, Power, SpaceId} from "../types";
import {SPACES, spaceLabel} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {IEMap, type DirectMoveControl, type MapFrameRequest, type MapTarget} from "./map";
import {SpacePicker} from "./SpacePicker";
import {ieT} from "./i18n";
import {bi} from "./boardHelpers";
import {Icon} from "./Icon";
import {MapLegend} from "./MapLegend";
import {spaceFlashpointNames} from "./flashpointHints";
import {MAP_SECTIONS, MapSectionId, THEATRES, mapSectionById} from "./map-geometry";
import type {MapViewMode} from "./preferences";
import type {TableArt} from "./table3d/camera";
import type {TableTokenStyle} from "./table3d/standee";
import type {TableMpitControl} from "./table3d/influenceChart";
import {warmSheetPreview} from "./table3d/textures";

// three.js only ever loads with the 3D table: the sheet path, the Jest suites
// and an SSR render never touch the renderer's 600 KB.
const TableMap = React.lazy(() => import("./table3d/TableMap"));

export interface MapPanelProps {
  G: ImperialElegyState;
  selected: SpaceId | null;
  onSelect: (id: SpaceId) => void;
  /** The map's own click state, already resolved into typed targets. */
  targets: MapTarget[];
  /** The space highlighted by keyboard focus (a legal target). */
  focusedTarget?: SpaceId | null;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  mapHint: string;
  modePill?: {
    label: string;
    from: string;
    count: number;
    cancelLabel: string;
    onCancel: () => void;
    targets?: {id: SpaceId; label: string}[];
    onChoose?: (id: SpaceId) => void;
  } | null;
  /** Bring a board point into view (the space picker and the War tab). */
  focus?: {x: number; y: number; nonce: number} | null;
  onFindSpace?: (open: boolean) => void;
  /** The seat on this board, so the map opens on its capital. */
  viewer?: Power | null;
  /** The map's presentation; `sheet` unless the reader opted into the table. */
  view?: MapViewMode;
  /** The table's material. */
  art?: TableArt;
  /** The table's counters: standees (default) or printed faces lying flat. */
  counters?: TableTokenStyle;
  onViewChange?: (view: MapViewMode) => void;
  onArtChange?: (art: TableArt) => void;
  onCountersChange?: (counters: TableTokenStyle) => void;
  /** The opt-in direct-pick switch, shown in the View menu. */
  directMoveEnabled?: boolean;
  onDirectMoveChange?: (enabled: boolean) => void;
  /** The map's direct-pick input; null while off or the seat may not act. */
  directMove?: DirectMoveControl | null;
  /** Opens the reference drawer at the flashpoint chart. */
  onOpenReference?: (anchor: string) => void;
  /**
   * Opens the Orders drawer: the space card is the only visible entry on a fresh
   * match; on a phone the dock owns it and this is not passed.
   */
  onOpenOrders?: () => void;
  /**
   * The space action popover (right-click / long-press / card button), omitted when
   * the map is read-only (spectator or bot seat).
   */
  renderActions?: (space: SpaceId, close: () => void, point: {clientX: number; clientY: number} | null) => React.ReactNode;
  /** Placement on the 3D table's printed influence chart. */
  mpit?: TableMpitControl | null;
  /**
   * The tracks sheet (the Alliance Track and the MPIT matrix), given as a render
   * function so the host owns the data and this panel owns the open/close chrome.
   * A phone only: the desktop reads the same body as a page of the archive, which
   * `onOpenTracks` focuses.
   */
  renderTracks?: (close: () => void) => React.ReactNode;
  /**
   * Brings the archive's Tracks page to the front: the desktop framing bar's chip
   * is a shortcut to that page, never a second copy of the panel over the map.
   */
  onOpenTracks?: () => void;
  /** Whether the archive's Tracks page is in front (the chip reflects it). */
  tracksSelected?: boolean;
  /** Whether the full-screen map mode is on (the bar's chip reflects it). */
  fullscreen?: boolean;
  /** Toggles the full-screen map mode; the board owns the state. */
  onToggleFullscreen?: () => void;
  /**
   * The floating bar over the map's bottom-left (seat, CP, Orders, Hand, and the
   * exit in full screen). It lives inside the stage, not under the footer, so it
   * never covers the space card.
   */
  hud?: React.ReactNode;
  /**
   * The hand, floated over the map's bottom edge on a desktop: a strip that
   * opens upward from a small chip and never takes a row from the table. Kept
   * apart from `hud`: `data-hud` changes the legend inset and a phone's
   * controls, and a desktop's hand is neither of those.
   */
  overlay?: React.ReactNode;
  /**
   * Start with the framing menu open (tests and embeds); it stays mounted and
   * `hidden` while closed, so its controls are always in the DOM.
   */
  menuDefaultOpen?: boolean;
  /**
   * A phone has no room for the map's own chips: the labels toggle moves into
   * the View menu and the framing bar drops the 3D/Sheet chip (Presentation
   * already switches the face).
   */
  phone?: boolean;
}

export const MapPanel = ({
  G, selected, onSelect, targets, focusedTarget = null, locale, t, mapHint, modePill = null,
  focus = null, onFindSpace, viewer = null,
  view = "sheet", art = "felt", counters = "standee", onViewChange, onArtChange, onCountersChange,
  directMoveEnabled = false, onDirectMoveChange, directMove = null,
  onOpenReference, onOpenOrders,
  renderActions, mpit = null, renderTracks, onOpenTracks, tracksSelected = false,
  fullscreen = false, onToggleFullscreen, hud, overlay, menuDefaultOpen = false,
  phone = false,
}: MapPanelProps) => {
  // The printed map is 6693 units wide (four pixels per space on a phone), so it
  // opens on the seat's capital and every theatre is one press away.
  const capital = (viewer !== null ? POWER_DEFS[viewer]?.capital : undefined) as SpaceId | undefined;
  const [labels, setLabels] = React.useState(true);
  const toggleLabels = () => setLabels((visible) => !visible);
  const layerToggle = phone ? undefined : <button type="button" className="ie-layer-toggle" data-testid="ie-map-layers"
    aria-pressed={labels} title={bi(locale, "Toggle place names", "切换地名图层")}
    onClick={toggleLabels}>{bi(locale, "Labels", "地名图层")}</button>;
  const [theatre, setTheatre] = React.useState("capital");
  // The atlas is split into three playable sheets. `null` is the whole printed board, which the "Whole map" chip still offers.
  const [section, setSection] = React.useState<MapSectionId | null>(null);
  const sectionBox = section === null ? null : mapSectionById(section)?.box ?? null;
  const [frame, setFrame] = React.useState<MapFrameRequest | null>(null);
  const frameTheatre = React.useCallback((id: string) => {
    setSection(null);
    setTheatre(id);
    setFrame({kind: id === "all" ? "fit" : "theatre", theatre: id, nonce: Date.now()});
  }, []);
  const frameSection = React.useCallback((id: MapSectionId) => {
    setSection(id);
    setTheatre("section");
    // The same "fit" the whole-map chip uses; the cropped viewBox makes it fill the panel with this sheet.
    setFrame({kind: "fit", nonce: Date.now()});
  }, []);
  const frameCapital = React.useCallback(() => {
    setSection(null);
    setTheatre("capital");
    setFrame({kind: "capital", space: capital, nonce: Date.now()});
  }, [capital]);
  // A browser that cannot give the table a context gets the sheet, with a note,
  // instead of a blank map: a renderer must never cost a player their turn.  A
  // context the browser merely took away (Android backgrounding) is *not* this:
  // `TableMap` keeps its canvas and waits for the browser to give it back, and
  // only reports here after a restore that never came.
  const [rendererLost, setRendererLost] = React.useState<"unsupported" | "gone" | null>(null);
  // A new mount means a new `<canvas>`: a canvas that lost its context for good
  // cannot be given another one, so a retry has to start from a fresh element.
  const [sceneNonce, setSceneNonce] = React.useState(0);
  React.useEffect(() => {
    if (view === "table") setRendererLost(null);
  }, [view]);
  // Returning to the front after a failed restore is the cheapest moment to try
  // again (a phone that is out of GPU memory may have some now). The retry is
  // bounded by the failure itself: one fresh mount per return, and if that mount
  // cannot get a context it says so and waits for the next return.
  React.useEffect(() => {
    if (view !== "table" || rendererLost === null) return;
    const retry = (): void => {
      if (document.visibilityState !== "visible") return;
      setRendererLost(null);
      setSceneNonce((nonce) => nonce + 1);
    };
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("pageshow", retry);
    return () => {
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("pageshow", retry);
    };
  }, [view, rendererLost]);
  const showTable = view === "table" && rendererLost === null;
  const [search, setSearch] = React.useState("");
  const [localFocus, setLocalFocus] = React.useState<{x: number; y: number; nonce: number} | null>(null);
  // The map owns its roving keyboard focus; lift the focused target here so the
  // space card can name it (the map draws the brighter ring itself).
  const [keyboardFocus, setKeyboardFocus] = React.useState<SpaceId | null>(null);
  /**
   * The action popover: space plus pointer position. One state for both map
   * presentations and the card button, so there is one close path.
   */
  const [actionAt, setActionAt] = React.useState<{
    space: SpaceId;
    point: {clientX: number; clientY: number} | null;
  } | null>(null);
  const closeActions = React.useCallback(() => setActionAt(null), []);
  /**
   * The framing menu and (on a phone) the tracks sheet: one home for presentation,
   * framing and the two printed tracks; a map click, a choice or `Esc` closes it.
   * A desktop's Tracks chip is not a tool — it focuses the archive's own page.
   */
  const [tool, setTool] = React.useState<"menu" | "find" | "tracks" | null>(menuDefaultOpen ? "menu" : null);
  const menuOpen = tool === "menu";
  const showPicker = tool === "find";
  const tracksOpen = tool === "tracks";
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const menuButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const pickerRef = React.useRef<HTMLDivElement | null>(null);
  const findButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const tracksRef = React.useRef<HTMLDivElement | null>(null);
  const tracksButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const changeTool = React.useCallback((next: typeof tool) => {
    setTool(next);
    if (showPicker !== (next === "find")) onFindSpace?.(next === "find");
    if (next === "find") setSearch("");
  }, [showPicker, onFindSpace]);
  const dismissTool = React.useCallback(() => {
    // The sheet is only ever opened from the View menu (a phone's framing bar keeps
    // two chips and has no tracks button), and that menu folded away when it
    // opened, so focus returns to the View chip that reopens it.
    const trigger = showPicker ? findButtonRef : menuButtonRef;
    changeTool(null);
    trigger.current?.focus({preventScroll: true});
  }, [changeTool, showPicker]);
  React.useEffect(() => {
    if (tool === null) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      const panel = showPicker ? pickerRef : tracksOpen ? tracksRef : menuRef;
      const trigger = showPicker ? findButtonRef : tracksOpen ? tracksButtonRef : menuButtonRef;
      if (panel.current?.contains(event.target) || trigger.current?.contains(event.target)) return;
      changeTool(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape" && event.key !== "Esc") return;
      if (event.target instanceof Element && event.target.closest('[aria-modal="true"]')) return;
      event.preventDefault();
      dismissTool();
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [tool, showPicker, tracksOpen, changeTool, dismissTool]);
  // Choosing anything in the menu closes it: the reader asked for that view,
  // and a popover left open would cover the map it just re-framed.
  const chooseAndClose = (run: () => void) => () => {
    run();
    changeTool(null);
  };
  // Reaching for the 3D chip is the intent: start the lazy table chunk and the
  // preview sheet then, instead of after the click and the renderer's setup.
  const warmTable = React.useCallback(() => {
    void import("./table3d/TableMap");
    warmSheetPreview();
  }, []);
  // Stable identity: `IEMap`/`TableMap` compare their props, and a fresh closure
  // per render would re-render the whole memoised sheet in a six-seat hotseat.
  const onContextRequest = React.useCallback((space: SpaceId, point: {clientX: number; clientY: number}) => {
    setActionAt({space, point});
  }, []);
  // Outside press closes the card (a press inside it, or on its own opener, does
  // not), so pressing "Actions" twice toggles instead of close-then-reopen.
  React.useEffect(() => {
    if (actionAt === null) return;
    const onDown = (event: PointerEvent) => {
      const node = event.target as HTMLElement | null;
      if (node !== null && typeof node.closest === "function" &&
        node.closest(".ie-space-actions-popover, .ie-space-actions-anchor") !== null) return;
      setActionAt(null);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [actionAt]);

  const focusSpace = React.useCallback((id: SpaceId) => {
    const space = SPACES[id];
    if (!space) return;
    // Keep the split atlas on the sheet that contains the space being found:
    // a search result in India should not leave the player on the whole map.
    // Spaces printed on the main map (e.g. Ankara or Algeria) have no atlas
    // crop, so they fall back to the whole map.
    setSection(space.submap === "africa" ? "africa"
      : space.submap === "asia" || space.region === "pacific" ? "asia" : null);
    setLocalFocus({x: space.x, y: space.y, nonce: Date.now()});
  }, []);
  const choose = React.useCallback((id: SpaceId) => {
    onSelect(id);
    focusSpace(id);
  }, [onSelect, focusSpace]);

  const targetIds = targets.map((target) => target.id);
  const shownFocus = focusedTarget ?? keyboardFocus;
  // The tag may only claim a ring the map is actually drawing.
  const shownFocusIsTarget = shownFocus !== null && targets.some((target) => target.id === shownFocus);
  // While a target is focused the card follows the focus, never the targeting
  // origin; when the ring set clears it reverts to `selected`.
  const cardSpace = shownFocus ?? selected;
  const selection = cardSpace ? spaceLabel(cardSpace, locale) : t.selectSpace;
  const spaceDef = cardSpace ? SPACES[cardSpace] : null;
  const spaceState = cardSpace ? G.spaces[cardSpace] : null;
  const counts = targets.reduce((acc, target) => ({...acc, [target.style]: (acc[target.style] ?? 0) + 1}), {} as Record<string, number>);
  // A new ring set drops the old keyboard focus so the card cannot name a space that is no longer a target.
  React.useEffect(() => setKeyboardFocus(null), [targetIds.join(",")]);

  return (
    <section className="ie-map-panel" data-testid="ie-map-panel" aria-label={t.map}>
      <div className="ie-map-stage" data-labels={labels} data-hud={hud !== undefined ? "true" : "false"} data-legend={showTable ? "true" : "false"} data-mode={modePill !== null ? "true" : "false"}>
        {modePill !== null && (
          <div className="ie-mode-pill" role="status" aria-live="polite" data-testid="ie-mode-pill">
            <span className="ie-mode-pill-label">{modePill.label}</span>
            <span className="ie-mode-pill-from">{modePill.from}</span>
            <span className="ie-mode-pill-arrow" aria-hidden="true">→</span>
            <span className="ie-mode-pill-count">
              {bi(locale, `${modePill.count} legal targets`, `${modePill.count} 个合法目标`)}
            </span>
            {modePill.targets !== undefined && modePill.targets.length > 0 && modePill.onChoose !== undefined && (
              <select
                className="ie-mode-pill-targets"
                data-testid="ie-mode-pill-targets"
                aria-label={bi(locale, "Legal targets", "合法目标")}
                value=""
                onChange={(event) => {
                  const id = event.target.value;
                  if (id !== "") modePill.onChoose?.(id as SpaceId);
                }}
              >
                <option value="">{bi(locale, "Choose target", "选择目标")}</option>
                {modePill.targets.map((target) => (
                  <option key={target.id} value={target.id}>{target.label}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="ie-mode-pill-cancel"
              data-testid="ie-mode-pill-cancel"
              onClick={modePill.onCancel}
              title={bi(locale, "Cancel (Esc)", "取消（Esc）")}
            >
              {modePill.cancelLabel} <span className="ie-mode-pill-esc" aria-hidden="true">Esc</span>
            </button>
          </div>
        )}

        {actionAt !== null && renderActions !== undefined && (
          renderActions(actionAt.space, closeActions, actionAt.point)
        )}

        {showTable ? (
          <React.Suspense fallback={(
            <div className="ie-table-3d-loading" data-testid="ie-table-3d-suspense" role="status">
              {bi(locale, "Laying the table…", "正在铺开桌面…")}
            </div>
          )}>
            <TableMap
              key={sceneNonce}
              G={G}
              selected={selected}
              onSelect={onSelect}
              layerToggle={layerToggle}
              directMove={directMove}
              targets={targets}
              locale={locale}
              t={t}
              focusedTarget={focusedTarget}
              onFocusTarget={setKeyboardFocus}
              focus={focus ?? localFocus}
              frame={frame}
              homeCapital={capital ?? null}
              section={sectionBox}
              art={art}
              counters={counters}
              onUnavailable={() => setRendererLost("unsupported")}
              onRecoveryFailed={() => setRendererLost("gone")}
              onContextRequest={renderActions !== undefined ? onContextRequest : undefined}
              viewer={viewer}
              mapHint={mapHint}
              mpit={mpit}
            />
          </React.Suspense>
        ) : (
          <IEMap
            G={G}
            selected={selected}
            onSelect={onSelect}
            layerToggle={layerToggle}
            directMove={directMove}
            locale={locale}
            targets={targets}
            emphasis={focusedTarget}
            onFocusTarget={setKeyboardFocus}
            focus={focus ?? localFocus}
            frame={frame}
            homeCapital={capital ?? null}
            section={sectionBox}
            onContextRequest={renderActions !== undefined ? onContextRequest : undefined}
            viewer={viewer}
            mapHint={mapHint}
          />
        )}

        {view === "table" && rendererLost !== null && (
          <div className="ie-table-3d-fallback" data-testid="ie-table-3d-fallback"
            data-reason={rendererLost} role="status">
            {rendererLost === "unsupported"
              // Nothing this browser can do: no WebGL at all, on the first try.
              ? bi(locale, "This browser has no WebGL, so the printed sheet is shown instead.",
                "此浏览器不支持 WebGL，已改为显示平面图。")
              // It worked before and the system took the context away: the browser
              // supports WebGL, it just could not give the table a new one yet.
              : bi(locale, "The table could not be restored after the app switch, so the printed sheet is shown instead.",
                "切换应用后 3D 桌面未能恢复，已改为显示平面图。")}
          </div>
        )}

        {showPicker && (
          <div className="ie-map-picker-slot" ref={pickerRef}>
            <SpacePicker
              G={G}
              locale={locale}
              t={t}
              selected={selected}
              targets={targetIds}
              search={search}
              setSearch={setSearch}
              onChoose={choose}
              onFocus={focusSpace}
              onClose={dismissTool}
              defaultOpen
            />
          </div>
        )}

        <div className="ie-map-views" data-testid="ie-map-views" role="group"
          aria-label={bi(locale, "Map framing", "地图取景")}>
          <div className="ie-atlas-shortcuts">
            {MAP_SECTIONS.map((option) => (
              <button type="button" className={`ie-view-chip${section === option.id ? " selected" : ""}`} key={option.id}
                aria-pressed={section === option.id} onClick={chooseAndClose(() => frameSection(option.id))}>
                {locale === "zh_CN" ? option.labelZh : option.labelEn}
              </button>
            ))}
            <button type="button" className={`ie-view-chip${theatre === "all" ? " selected" : ""}`} aria-pressed={theatre === "all"}
              onClick={chooseAndClose(() => frameTheatre("all"))}>{bi(locale, "World", "全局")}</button>
          </div>
          <button
            type="button"
            ref={menuButtonRef}
            className={`ie-view-chip ie-map-menu-toggle${menuOpen ? " selected" : ""}`}
            data-testid="ie-map-menu"
            aria-expanded={menuOpen ? "true" : "false"}
            aria-controls="ie-map-menu-panel"
            aria-haspopup="true"
            title={bi(locale, "Map view and framing", "地图视图与取景")}
            onClick={() => changeTool(menuOpen ? null : "menu")}
          >
            {bi(locale, "View", "视图")} <Icon name="chevron-down" size={14}/>
          </button>
          {/* The find control belongs to the framing bar: as a bare button in
              the stage's flow, the stage's `overflow: hidden` clipped it at
              every width. A phone shows the icon alone (the label is 4 CJK
              glyphs). */}
          <button
            type="button"
            className={`ie-view-chip ie-view-find${showPicker ? " selected" : ""}`}
            ref={findButtonRef}
            data-testid="ie-map-find"
            aria-label={bi(locale, "Find space", "查找空间")}
            aria-expanded={showPicker ? "true" : "false"}
            aria-controls="ie-picker-panel"
            title={bi(locale, "Find a space by name", "按名称查找地点")}
            onClick={() => changeTool(showPicker ? null : "find")}
          >
            <Icon name="search" size={16}/>
            <span className="ie-view-find-label">{bi(locale, "Find space", "查找空间")}</span>
          </button>
          {/* Tracks is the one way to the Alliance Track and the MPIT matrix
              without leaving the map: the chip focuses the archive's own page,
              so the panel has one copy on a desktop. A phone keeps the framing
              bar at its two chips (view, find) and opens the sheet from the View
              menu instead. */}
          {onOpenTracks !== undefined && !phone && (
            <button
              type="button"
              className={`ie-view-chip ie-view-tracks${tracksSelected ? " selected" : ""}`}
              data-testid="ie-map-tracks"
              aria-expanded={tracksSelected ? "true" : "false"}
              aria-controls="ie-turn-panel-tracks"
              title={tracksSelected
                ? bi(locale, "Collapse the archive's tracks page", "收起档案栏的轨道页")
                : bi(locale, "The Alliance Track and the MPIT matrix", "同盟轨与 MPIT 矩阵")}
              onClick={onOpenTracks}
            >
              <Icon name="chart" size={16}/>
              <span className="ie-view-find-label">{bi(locale, "Tracks", "轨道")}</span>
            </button>
          )}
          {/* A phone keeps the framing bar at two chips (view, find) and puts
              full screen and the tracks in the view menu; the other widths keep
              both here. */}
          {onToggleFullscreen !== undefined && !phone && (
            <button
              type="button"
              className={`ie-view-chip ie-view-fullscreen${fullscreen ? " selected" : ""}`}
              data-testid="ie-map-fullscreen"
              aria-pressed={fullscreen}
              title={fullscreen
                ? bi(locale, "Exit full screen (Esc)", "退出全屏（Esc）")
                : bi(locale, "Full-screen map", "全屏地图")}
              onClick={onToggleFullscreen}
            >
              <Icon name={fullscreen ? "minimize" : "maximize"} size={16}/>
              <span className="ie-view-label">{bi(locale, "Full screen", "全屏")}</span>
            </button>
          )}
          {onViewChange && !phone && <button type="button" className="ie-view-chip" data-testid="ie-switch-view"
            onClick={() => onViewChange(showTable ? "sheet" : "table")}>
            {showTable ? bi(locale, "Sheet", "平面图") : "3D"}
          </button>}
        </div>

        {/* Kept mounted and `hidden` when closed, like the reference drawer and
            the Orders pages: a static render sees the same controls. */}
        <div
          className="ie-map-menu"
          id="ie-map-menu-panel"
          data-testid="ie-map-menu-panel"
          data-open={menuOpen ? "true" : "false"}
          ref={menuRef}
          role="group"
          hidden={!menuOpen}
          aria-label={bi(locale, "Map view and framing", "地图视图与取景")}
        >
            <div className="ie-map-menu-section">
              <span className="ie-map-menu-title">{bi(locale, "Presentation", "呈现")}</span>
              <div className="ie-map-menu-row" role="group"
                aria-label={bi(locale, "Map presentation", "地图视图")}>
                <button
                  type="button"
                  className={`ie-view-chip${!showTable ? " selected" : ""}`}
                  data-testid="ie-map-view-sheet"
                  aria-pressed={!showTable}
                  title={bi(locale, "The printed sheet, as specified by One Sheet", "单页纸面（One Sheet 规范）")}
                  onClick={chooseAndClose(() => onViewChange?.("sheet"))}
                >
                  {bi(locale, "Sheet", "平面图")}
                </button>
                <button
                  type="button"
                  className={`ie-view-chip${showTable ? " selected" : ""}`}
                  data-testid="ie-map-view-table"
                  aria-pressed={showTable}
                  title={bi(locale, "The board as a 3D table with counters standing on it", "把棋盘当作 3D 桌面，计数器立在桌上")}
                  onPointerEnter={warmTable}
                  onPointerDown={warmTable}
                  onFocus={warmTable}
                  onClick={chooseAndClose(() => onViewChange?.("table"))}
                >
                  3D
                </button>
                {showTable && (
                  <>
                    <button
                      type="button"
                      className={`ie-view-chip${art === "felt" ? " selected" : ""}`}
                      data-testid="ie-table-art-felt"
                      aria-pressed={art === "felt"}
                      title={bi(locale, "Felt table under a warm lamp", "台灯下的绒布桌面")}
                      onClick={chooseAndClose(() => onArtChange?.("felt"))}
                    >
                      {bi(locale, "Felt", "绒布")}
                    </button>
                    <button
                      type="button"
                      className={`ie-view-chip${art === "paper" ? " selected" : ""}`}
                      data-testid="ie-table-art-paper"
                      aria-pressed={art === "paper"}
                      title={bi(locale, "Plain paper ground, the One Sheet palette", "纸面色底（沿用 One Sheet 配色）")}
                      onClick={chooseAndClose(() => onArtChange?.("paper"))}
                    >
                      {bi(locale, "Paper", "纸面")}
                    </button>
                    <button
                      type="button"
                      className={`ie-view-chip${counters === "standee" ? " selected" : ""}`}
                      data-testid="ie-table-counters-standee"
                      aria-pressed={counters === "standee"}
                      title={bi(locale, "Counters stand on the table as cardboard standees", "计数器立成纸板立牌")}
                      onClick={chooseAndClose(() => onCountersChange?.("standee"))}
                    >
                      {bi(locale, "Standees", "立牌")}
                    </button>
                    <button
                      type="button"
                      className={`ie-view-chip${counters === "flat" ? " selected" : ""}`}
                      data-testid="ie-table-counters-flat"
                      aria-pressed={counters === "flat"}
                      title={bi(locale, "Counters lie flat on the sheet, like printed chits", "计数器平放在图面上，如印刷token")}
                      onClick={chooseAndClose(() => onCountersChange?.("flat"))}
                    >
                      {bi(locale, "Flat", "平放")}
                    </button>
                  </>
                )}
                {phone && (
                  <button
                    type="button"
                    className={`ie-view-chip${labels ? " selected" : ""}`}
                    data-testid="ie-map-layers-menu"
                    aria-pressed={labels}
                    title={bi(locale, "Toggle place names", "切换地名图层")}
                    onClick={toggleLabels}
                  >
                    {bi(locale, "Labels", "地名图层")}
                  </button>
                )}
                {phone && onToggleFullscreen !== undefined && (
                  <button
                    type="button"
                    className={`ie-view-chip ie-view-fullscreen-menu${fullscreen ? " selected" : ""}`}
                    data-testid="ie-map-fullscreen-menu"
                    aria-pressed={fullscreen}
                    title={fullscreen
                      ? bi(locale, "Exit full screen (Esc)", "退出全屏（Esc）")
                      : bi(locale, "Full-screen map", "全屏地图")}
                    onClick={chooseAndClose(onToggleFullscreen)}
                  >
                    <Icon name={fullscreen ? "minimize" : "maximize"} size={16}/>
                    {fullscreen
                      ? bi(locale, "Exit full screen", "退出全屏")
                      : bi(locale, "Full screen", "全屏")}
                  </button>
                )}
              </div>
            </div>

            {renderTracks !== undefined && phone && (
              <div className="ie-map-menu-section">
                <span className="ie-map-menu-title">{bi(locale, "Tracks", "轨道")}</span>
                <div className="ie-map-menu-row">
                  <button
                    type="button"
                    ref={tracksButtonRef}
                    className="ie-view-chip"
                    data-testid="ie-map-tracks-menu"
                    aria-expanded={tracksOpen ? "true" : "false"}
                    aria-controls="ie-tracks-panel"
                    title={bi(locale, "The Alliance Track and the MPIT matrix", "同盟轨与 MPIT 矩阵")}
                    onClick={() => changeTool("tracks")}
                  >
                    <Icon name="chart" size={16}/>
                    {bi(locale, "Alliance and influence", "同盟与影响力")}
                  </button>
                </div>
              </div>
            )}

            <div className="ie-map-menu-section">
              <span className="ie-map-menu-title">{bi(locale, "Movement", "移动方式")}</span>
              <label className="ie-display-toggle">
                <input
                  type="checkbox"
                  data-testid="ie-direct-move"
                  checked={directMoveEnabled}
                  onChange={(event) => onDirectMoveChange?.(event.target.checked)}
                />
                <span>{bi(locale, "Click a counter, then its destination", "点击棋子，再点目的地")}</span>
              </label>
              <div className="ie-display-note">
                {bi(locale,
                  "Drag your stack to a ring, or click it to split units. Blue moves, red attacks, gold uses rail. Escape cancels.",
                  "拖动己方棋子到光圈，或点选后拆分。蓝色移动，红色战斗，金色铁路。按 Esc 取消。")}
              </div>
            </div>

            <div className="ie-map-menu-section">
              <span className="ie-map-menu-title">{bi(locale, "Atlas sheets", "地图分册")}</span>
              {/* On a phone these three chips used to hide below 460 px; in the
                  menu each is a full row at every width. */}
              <div className="ie-map-sections ie-map-menu-row" role="tablist"
                aria-label={bi(locale, "Atlas sheets", "地图分册")}>
                {MAP_SECTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    className={`ie-view-chip ie-map-section-chip${section === option.id ? " selected" : ""}`}
                    data-testid={`ie-map-section-${option.id}`}
                    aria-selected={section === option.id}
                    onClick={chooseAndClose(() => frameSection(option.id))}
                  >
                    {locale === "zh_CN" ? option.labelZh : option.labelEn}
                  </button>
                ))}
              </div>
            </div>

            <div className="ie-map-menu-section">
              <span className="ie-map-menu-title">{bi(locale, "Framing", "取景")}</span>
              <div className="ie-map-menu-row" role="group"
                aria-label={bi(locale, "Framing", "取景")}>
                <button
                  type="button"
                  className={`ie-view-chip${theatre === "all" ? " selected" : ""}`}
                  data-testid="ie-map-fit"
                  aria-pressed={theatre === "all"}
                  onClick={chooseAndClose(() => frameTheatre("all"))}
                >
                  {bi(locale, "Whole map", "全图")}
                </button>
                <button
                  type="button"
                  className={`ie-view-chip${theatre === "capital" ? " selected" : ""}`}
                  data-testid="ie-map-capital"
                  aria-pressed={theatre === "capital"}
                  title={capital ? spaceLabel(capital, locale) : undefined}
                  onClick={chooseAndClose(frameCapital)}
                >
                  {bi(locale, "Capital", "首都")}
                </button>
                <select
                  className="ie-select ie-view-select"
                  data-testid="ie-map-theatre"
                  aria-label={bi(locale, "Theatre", "战区")}
                  value={theatre}
                  onChange={(event) => {
                    frameTheatre(event.target.value);
                    changeTool(null);
                  }}
                >
                  {/* "Whole map" and "Capital" are the two buttons beside this
                      list, so neither is repeated as a visible option. */}
                  <option value="capital" hidden>{bi(locale, "Capital", "首都")}</option>
                  {THEATRES.filter((option) => option.id !== "all").map((option) => (
                    <option key={option.id} value={option.id}>
                      {locale === "zh_CN" ? option.labelZh : option.labelEn}
                    </option>
                  ))}
                  <option value="all" hidden>{bi(locale, "Whole map", "全图")}</option>
                </select>
              </div>
            </div>

            <div className="ie-map-menu-section">
              <span className="ie-map-menu-title">{bi(locale, "Printed board", "印刷版图")}</span>
              <a
                className="ie-view-chip ie-view-board"
                data-testid="ie-map-printed-board"
                href="/board/imperialElegy"
                target="_blank"
                rel="noreferrer"
                title={bi(locale, "Open the printed board as one vector sheet", "打开 1:1 印刷版图（矢量单页）")}
              >
                {bi(locale, "Printed board", "印刷版图")}
              </a>
            </div>
        </div>

        {/* The phone's tracks sheet: mounted and `hidden`, so the matrix's armed
            confirmation survives a close and a static render sees it. It closes
            from the same outside-press, `Esc` and choice paths as the menu. The
            desktop reads the same body as a page of the archive instead. */}
        {renderTracks !== undefined && (
          <div
            className="ie-tracks-panel"
            id="ie-tracks-panel"
            data-testid="ie-tracks-panel-wrap"
            data-open={tracksOpen ? "true" : "false"}
            ref={tracksRef}
            role="group"
            hidden={!tracksOpen}
            aria-label={bi(locale, "Alliance track and influence track", "同盟轨与影响力轨")}
          >
            {renderTracks(dismissTool)}
          </div>
        )}

        {hud}
        {overlay}
      </div>

      <footer className="ie-map-footer">
        <div className="ie-space-card" data-testid="ie-space-card" aria-live="polite">
          {!spaceDef || !spaceState ? (
            <span className="ie-muted">{t.noSpace}</span>
          ) : (
            <>
              <span className="ie-space-card-title">
                {locale === "zh_CN" ? spaceDef.nameZh : spaceDef.name}
              </span>
              {shownFocusIsTarget && (
                <span className="ie-space-card-tag" data-testid="ie-space-card-tag">
                  {bi(locale, "focused target", "聚焦目标")}
                </span>
              )}
              <span className="ie-space-card-line">
                {t.units}: {spaceState.units.length === 0 ? "—" : spaceState.units.length}
                {" · "}{t.fort}: {spaceState.fort ? `${spaceState.fort.level}` : "—"}
                {" · "}{t.pacification}: {spaceState.pacification ?? 0}
                {spaceState.trench ? ` · ${bi(locale, "trench", "战壕")}` : ""}
              </span>
              {spaceFlashpointNames(cardSpace!, locale).length > 0 && (
                <span className="ie-space-card-line" data-testid="ie-space-card-flashpoints">
                  {bi(locale, "Flashpoint", "热点")}: {spaceFlashpointNames(cardSpace!, locale).join(" · ")}
                </span>
              )}
              {(renderActions !== undefined || onOpenOrders !== undefined) && (
                <span className="ie-space-card-actions">
                  {/* The map-first entry: this space's legal actions without
                      opening the Orders drawer; present on a phone too, where
                      the dock owns Orders, not the actions. */}
                  {renderActions !== undefined && (
                    <button
                      type="button"
                      className="ie-btn ie-space-actions-anchor"
                      data-testid="ie-open-actions"
                      aria-expanded={actionAt !== null && actionAt.space === cardSpace}
                      title={bi(locale, "This space's actions", "此空间的行动")}
                      onClick={() => {
                        if (cardSpace === null) return;
                        // A second press on the same space's button closes it.
                        setActionAt((current) => current !== null && current.space === cardSpace
                          ? null
                          : {space: cardSpace, point: null});
                      }}
                    >
                      {bi(locale, "Actions", "行动")}
                    </button>
                  )}
                  {onOpenOrders !== undefined && (
                    <span className="ie-space-card-orders">
                      <button
                        type="button"
                        className="ie-btn secondary"
                        data-testid="ie-open-orders"
                        aria-controls="ie-dock"
                        title={bi(locale, "Open the Orders drawer for this space", "打开该空间的指令抽屉")}
                        onClick={onOpenOrders}
                      >
                        {bi(locale, "Open orders", "打开指令")}
                      </button>
                    </span>
                  )}
                </span>
              )}
              {selection !== t.selectSpace && <span className="ie-space-card-hint">{mapHint}</span>}
            </>
          )}
        </div>

        {/* The key, and nothing else: the map draws its own colour legend (six
            powers plus the neutral dot, with the gesture help) inside
            `.ie-map-wrap`. Repeating it here printed the identical key a second
            time and cost a phone 29 px of map height. */}
        <MapLegend locale={locale} counts={counts} onOpenReference={onOpenReference}/>
      </footer>
    </section>
  );
};
