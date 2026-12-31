/**
 * The 3D table, as a board region: the same board as `IEMap` (same `G`, `selected`,
 * legal targets and `onSelect` contract) with a camera instead of a viewBox. It owns
 * the camera, the pointers and the HTML overlay; `scene.ts` owns three.js, and
 * nothing here knows a rule.
 *
 * Interaction parity with the SVG map is deliberate: a click selects the space
 * (nearest marker wins), the arrows walk the legal targets and Enter selects the
 * focused one, the controls zoom/reset/focus/fit, and a `MapFrameRequest` frames
 * the camera exactly as it re-frames the viewBox. Without WebGL `onUnavailable`
 * lets the host draw the sheet instead.
 */
import React from "react";
import background from "../../data/map-background.json";
import {SPACES, SPACE_IDS, spaceLabel} from "../../constant/spaces";
import {POWER_DEFS} from "../../constant/powers";
import {tableLabelCandidates} from "./labelPolicy";
import type {BoardRect} from "../map-geometry";
import {LONG_PRESS_MS, THEATRES, theatreById, theatreOf} from "../map-geometry";
import {StackPopover} from "../StackPopover";
import {auFormedForState} from "../seatNames";
import {stackSummary, unitsOfEntry} from "../stackSummary";
import {POWER_KEYS, bi} from "../boardHelpers";
import {tableSpaceCounters} from "./mapTokens";
import {Icon} from "../Icon";
import {useCoarsePointer} from "../useCoarsePointer";
import {usePieceDrag} from "../usePieceDrag";
import {MoveTrail, useMoveTrail} from "../MoveTrail";
import {ieT} from "../i18n";
import type {ImperialElegyState, Power, SpaceId, Unit} from "../../types";
import type {DirectMoveControl, MapFrameRequest, MapTarget} from "../map";
import {
  type BoardBox,
  type TableArt,
  type TableCamera,
  type Vec2,
  type Viewport,
  MIN_DISTANCE,
  OVERHEAD_PITCH,
  boundsOf,
  cameraPosition,
  defaultCamera,
  frameBox,
  orbitCamera,
  panCamera,
  projectPoint,
  tweenCamera,
  walkCamera,
  zoomCamera,
  zoomAt,
} from "./camera";
import {TableScene, type SheetTextureState} from "./scene";
import type {TableTokenStyle} from "./standee";
import {type WalkInput, STILL, WALK_PIXELS_PER_SECOND, keysWalk, stickAxis, stickOffset, sumWalk} from "./walk";
import {TABLE_BOUNDS} from "./panelLayout";
import {openingTableBox} from "./openingView";
import {
  CHART_COLUMNS,
  chartHitFromBoard,
  type ChartPower,
  type MpitTrack,
  type TableMpitControl,
} from "./influenceChart";
import {ConfirmButton} from "../ConfirmButton";
import {readConfirmActions} from "../preferences";

/** The close-range label set includes every capital printed on the sheet. */
const CAPITAL_IDS: SpaceId[] = SPACE_IDS.filter((id) => SPACES[id].type === "capital");
/** The six major capitals are the overview's orientation anchors. */
const FAR_ANCHOR_IDS: SpaceId[] = POWER_KEYS.map((power) => POWER_DEFS[power].capital as SpaceId);

export interface TableMapProps {
  G: ImperialElegyState;
  selected: SpaceId | null;
  onSelect: (id: SpaceId) => void;
  layerToggle?: React.ReactNode;
  /** Direct counter picking; null/omitted keeps the counters decorative. */
  directMove?: DirectMoveControl | null;
  targets: readonly MapTarget[];
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  focusedTarget?: SpaceId | null;
  onFocusTarget?: (id: SpaceId | null) => void;
  frame?: MapFrameRequest | null;
  focus?: {x: number; y: number; nonce: number} | null;
  homeCapital?: SpaceId | null;
  /** An atlas sheet's crop, when one is selected. */
  section?: BoardRect | null;
  art: TableArt;
  /** Unit counters: standing standees (default) or printed faces lying flat. */
  counters?: TableTokenStyle;
  /**
   * The renderer could not start at all (no WebGL in this browser, or this
   * canvas refused a second context): the host falls back to the sheet.  A
   * context the browser merely took away is a different thing — see
   * `onContextLost`.
   */
  onUnavailable: () => void;
  /** The browser took the context away (Android backgrounding); the table waits for it. */
  onContextLost?: () => void;
  /** The context came back and the table is drawn again. */
  onContextRestored?: () => void;
  /** Neither the browser nor a hand-requested restore brought the context back. */
  onRecoveryFailed?: () => void;
  /** Right-click or long-press on a space: the host opens that space's action popover, the same list the sheet opens. */
  onContextRequest?: (id: SpaceId, point: {clientX: number; clientY: number}) => void;
  /** The seat reading the table: adds its supply line to the hover card. */
  viewer?: Power | null;
  /** The board's own one-line hint ("click to select"), printed on the card. */
  mapHint?: string | null;
  /** Placement on the printed influence chart; omitted when the map is read-only. */
  mpit?: TableMpitControl | null;
}

const PAPER: BoardBox = {
  x: background.paper?.[0] ?? 0,
  y: background.paper?.[1] ?? 0,
  width: (background.paper?.[2] ?? 7706) - (background.paper?.[0] ?? 0),
  height: (background.paper?.[3] ?? 5462) - (background.paper?.[1] ?? 0),
};

const DRAG_THRESHOLD = 6;

/** The knob's travel, in CSS pixels; the CSS sizes the base to match. */
const STICK_RADIUS = 34;

/**
 * The touch camera stick: a phone has no WASD and one finger orbits, so the walk
 * needs its own control. Deflection is the speed; it stops its own pointers so a
 * thumb on the stick never orbits the table underneath.
 */
const CameraStick = ({
  locale, onWalk,
}: {
  locale: "en" | "zh_CN";
  onWalk: (input: WalkInput) => void;
}) => {
  const [knob, setKnob] = React.useState<Vec2>({x: 0, y: 0});
  const base = React.useRef<HTMLDivElement | null>(null);
  const held = React.useRef<number | null>(null);

  const follow = (event: React.PointerEvent<HTMLDivElement>): void => {
    const rect = base.current?.getBoundingClientRect();
    if (!rect) return;
    const centre = {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    const knobAt = stickOffset({x: event.clientX, y: event.clientY}, centre, STICK_RADIUS);
    setKnob(knobAt);
    onWalk({forward: -stickAxis(knobAt.y, STICK_RADIUS), right: stickAxis(knobAt.x, STICK_RADIUS)});
  };

  const release = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (held.current !== event.pointerId) return;
    event.stopPropagation();
    held.current = null;
    setKnob({x: 0, y: 0});
    onWalk(STILL);
  };

  const label = bi(locale, "Walk the table", "摇杆移动桌面");
  return (
    <div
      ref={base}
      className="ie-table-3d-stick"
      data-testid="ie-table-3d-joystick"
      role="group"
      aria-label={label}
      title={label}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        held.current = event.pointerId;
        follow(event);
      }}
      onPointerMove={(event) => {
        if (held.current !== event.pointerId) return;
        event.stopPropagation();
        follow(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="ie-table-3d-stick-knob"
        data-testid="ie-table-3d-joystick-knob"
        style={{transform: `translate(${knob.x}px, ${knob.y}px)`}}
      />
    </div>
  );
};

/** The board box of a theatre id, or the whole sheet. */
const theatreBox = (id: string | undefined): BoardBox => {
  const theatre = id === undefined ? undefined : theatreById(id);
  return theatre ? theatre.box : PAPER;
};


type TableStats = {
  markers: number; tokens: number; faces: number; texture: SheetTextureState; resolution: number;
  panels: number; chart: number; mapTokens: number;
  drawCalls: number; triangles: number; shadowsEnabled: boolean; pixelRatio: number;
};
function statsEqual(a: TableStats, b: TableStats): boolean {
  return a.markers === b.markers && a.tokens === b.tokens && a.faces === b.faces && a.texture === b.texture
    && a.resolution === b.resolution
    && a.panels === b.panels && a.chart === b.chart && a.mapTokens === b.mapTokens
    && a.drawCalls === b.drawCalls && a.triangles === b.triangles
    && a.shadowsEnabled === b.shadowsEnabled && a.pixelRatio === b.pixelRatio;
}

/** How long a backgrounded app may hold the context before the host is told it is not coming back. */
const RECOVERY_GRACE_MS = 4000;
/** A second window after asking the browser for the context by hand. */
const RECOVERY_RETRY_MS = 1000;

export const TableMap = ({
  G, selected, onSelect, layerToggle, directMove = null, targets, locale, t, focusedTarget = null, onFocusTarget,
  frame = null, focus = null, homeCapital = null, section = null, art, counters = "standee", onUnavailable,
  onContextLost = undefined, onContextRestored = undefined, onRecoveryFailed = undefined,
  onContextRequest = undefined, viewer = null, mapHint = null, mpit = null,
}: TableMapProps) => {
  const holder = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const sceneRef = React.useRef<TableScene | null>(null);
  const cameraRef = React.useRef<TableCamera>(defaultCamera({x: PAPER.x + PAPER.width / 2, y: PAPER.y + PAPER.height / 2}));
  const viewportRef = React.useRef<Viewport>({width: 960, height: 600});
  const tweenRef = React.useRef<number | null>(null);
  const pointedRef = React.useRef<{id: number; start: Vec2; last: Vec2; dragging: boolean; button: number} | null>(null);
  const pinchRef = React.useRef<Map<number, Vec2>>(new Map());
  const pinchDistanceRef = React.useRef<number | null>(null);
  const overlayFrame = React.useRef(0);
  const framedRef = React.useRef(false);
  const coarse = useCoarsePointer();
  const piece = usePieceDrag(G, directMove, locale);
  const trail = useMoveTrail(G);
  const [magnify, setMagnify] = React.useState(false);
  // The camera's walk: a held key and a dragged joystick are separate inputs, summed, so releasing one never cancels the other.
  const keysRef = React.useRef<Set<string>>(new Set());
  const keyWalk = React.useRef<WalkInput>(STILL);
  const stickWalk = React.useRef<WalkInput>(STILL);
  const walkingRef = React.useRef(0);

  const [ready, setReady] = React.useState(false);
  /** The browser holds the table's context away (the canvas is blank until it returns). */
  const [contextLost, setContextLost] = React.useState(false);
  /** The armed recovery window, and whether the hand-requested restore has been made. */
  const recoveryRef = React.useRef<number | null>(null);
  const recoveryStage = React.useRef(0);
  const [stats, setStats] = React.useState<TableStats>({
    markers: 0,
    tokens: 0,
    faces: 0,
    texture: "pending" as SheetTextureState,
    resolution: 0,
    panels: 0,
    chart: 0,
    mapTokens: 0,
    drawCalls: 0,
    triangles: 0,
    shadowsEnabled: false,
    pixelRatio: 1,
  });
  const [hovered, setHovered] = React.useState<SpaceId | null>(null);
  const [hoverAt, setHoverAt] = React.useState<Vec2 | null>(null);
  const [stackOpen, setStackOpen] = React.useState<SpaceId | null>(null);
  const [mpitOpen, setMpitOpen] = React.useState<{power: ChartPower; at: Vec2} | null>(null);
  const [projectionVersion, setOverlayTick] = React.useState(0);
  const confirmStored = React.useMemo(() => readConfirmActions(), []);

  const units = React.useMemo(() => Object.values(G.units ?? {}) as Unit[], [G.units]);
  const stacks = React.useMemo(() => {
    const index = new Map<SpaceId, ReturnType<typeof stackSummary>>();
    for (const id of SPACE_IDS) {
      if (!G.spaces[id]) continue;
      const stack = stackSummary(units, id);
      if (stack.length > 0) index.set(id, stack);
    }
    return index;
  }, [units, G.spaces]);

  // The overlay is DOM, so it must be laid out again whenever the camera moves; one
  // rAF-coalesced tick per frame is enough since drags outpace paints.
  const overlayTick = React.useCallback(() => {
    if (overlayFrame.current !== 0) return;
    overlayFrame.current = requestAnimationFrame(() => {
      overlayFrame.current = 0;
      setOverlayTick((tick) => tick + 1);
    });
  }, []);

  const applyCamera = React.useCallback((next: TableCamera) => {
    cameraRef.current = next;
    sceneRef.current?.setCamera(next);
    overlayTick();
  }, [overlayTick]);

  // ------------------------------------------------------------------- walk

  // A held key is one continuous movement, not a nudge per press: the loop walks the
  // look-at point every frame while either input asks, and `walkCamera` clamps to
  // the sheet so the table cannot be walked out of sight.
  const startWalking = React.useCallback(() => {
    if (walkingRef.current !== 0) return;
    let last = performance.now();
    const step = (now: number): void => {
      const seconds = Math.min(0.12, Math.max(0, (now - last) / 1000));
      last = now;
      const {forward, right} = sumWalk(keyWalk.current, stickWalk.current);
      if (forward === 0 && right === 0) {
        walkingRef.current = 0;
        return;
      }
      const pixels = WALK_PIXELS_PER_SECOND * seconds;
      applyCamera(walkCamera(cameraRef.current, forward * pixels, right * pixels, viewportRef.current, TABLE_BOUNDS));
      walkingRef.current = requestAnimationFrame(step);
    };
    walkingRef.current = requestAnimationFrame(step);
  }, [applyCamera]);

  const stopKeys = React.useCallback(() => {
    keysRef.current.clear();
    keyWalk.current = STILL;
  }, []);

  // --------------------------------------------------------------- lifecycle

  /** The latest host callbacks, read by the clock so a fresh closure per render cannot re-arm it. */
  const hostRef = React.useRef({onContextLost, onContextRestored, onRecoveryFailed});
  hostRef.current = {onContextLost, onContextRestored, onRecoveryFailed};

  /** Drop the recovery clock; a restore or an unmount cancels it. */
  const clearRecovery = React.useCallback(() => {
    if (recoveryRef.current !== null) window.clearTimeout(recoveryRef.current);
    recoveryRef.current = null;
    recoveryStage.current = 0;
  }, []);

  /**
   * The recovery clock, armed while the context is held. A backgrounded Android
   * app comes back within a second or two of becoming visible, so the first window
   * is generous; the second, shorter one follows a restore asked for by hand. Only
   * after both does the host hear that the table is gone for good.
   */
  const armRecovery = React.useCallback(() => {
    clearRecovery();
    // A page nobody can see must not fail: the clock starts when the app is in
    // front again (see the visibility effect), so a long trip to another app is
    // not a trip to the printed sheet.
    if (typeof document !== "undefined" && document.hidden) return;
    const step = (): void => {
      recoveryRef.current = null;
      const scene = sceneRef.current;
      if (scene === null || !scene.contextLostNow()) return;
      if (recoveryStage.current === 0) {
        recoveryStage.current = 1;
        scene.recoverContext();
        if (!scene.contextLostNow()) return;
        recoveryRef.current = window.setTimeout(step, RECOVERY_RETRY_MS);
        return;
      }
      hostRef.current.onRecoveryFailed?.();
    };
    recoveryRef.current = window.setTimeout(step, RECOVERY_GRACE_MS);
  }, [clearRecovery]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const holderNode = holder.current;
    if (canvas === null || holderNode === null) return;
    let scene: TableScene;
    try {
      scene = new TableScene(canvas, {
        art,
        counters,
        sheetTitle: bi(locale, "IMPERIAL ELEGY", "帝国挽歌"),
        // A taken context is a held breath, not a failure: keep the canvas and
        // let the browser hand the same context back (see `scene.ts`).
        onContextLost: () => {
          setContextLost(true);
          hostRef.current.onContextLost?.();
          armRecovery();
        },
        onContextRestored: () => {
          clearRecovery();
          setContextLost(false);
          hostRef.current.onContextRestored?.();
        },
        onSheetLoaded: () => setStats(prev => { const next = sceneRef.current?.stats() ?? prev; return statsEqual(prev, next) ? prev : next; }),
        onFacePainted: () => setStats(prev => { const next = sceneRef.current?.stats() ?? prev; return statsEqual(prev, next) ? prev : next; }),
        // `renderer.info` is only populated after `renderer.render`; read it then.
        onRendered: () => setStats(prev => { const next = sceneRef.current?.stats() ?? prev; return statsEqual(prev, next) ? prev : next; }),
      });
    } catch {
      onUnavailable();
      return;
    }
    sceneRef.current = scene;
    const measure = (): void => {
      const rect = holderNode.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      viewportRef.current = {width: rect.width, height: rect.height};
      scene.resize(rect.width, rect.height, window.devicePixelRatio || 1);
      if (!framedRef.current) {
        framedRef.current = true;
        const start = openingTableBox(homeCapital, section, PAPER);
        cameraRef.current = frameBox({...cameraRef.current, pitch: OVERHEAD_PITCH}, viewportRef.current, start);
        scene.setCamera(cameraRef.current);
        overlayTick();
      }
      setReady(true);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(holderNode);
    return () => {
      observer?.disconnect();
      clearRecovery();
      sceneRef.current = null;
      scene.dispose();
      if (overlayFrame.current !== 0) cancelAnimationFrame(overlayFrame.current);
      if (tweenRef.current !== null) cancelAnimationFrame(tweenRef.current);
      if (walkingRef.current !== 0) cancelAnimationFrame(walkingRef.current);
      walkingRef.current = 0;
    };
    // The scene is built once per mount; art and state changes use their own effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Coming back to the foreground while the context is still held: ask for it (a
  // restore event that never arrives is the observed Android behaviour), and keep
  // the recovery clock running so a silent failure still reaches the host.
  React.useEffect(() => {
    if (!contextLost) return;
    const onVisible = (): void => {
      if (document.visibilityState !== "visible") return;
      // The restore likely arrives on its own now; ask for it in case it does not,
      // and only then start (or restart) the clock that can report a real failure.
      if (!sceneRef.current?.contextLostNow()) return;
      if (recoveryRef.current === null) armRecovery();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [contextLost, armRecovery]);

  React.useEffect(() => {
    sceneRef.current?.setArt(art);
  }, [art]);

  React.useEffect(() => {
    sceneRef.current?.setCounters(counters);
  }, [counters]);

  React.useEffect(() => {
    const scene = sceneRef.current;
    if (scene === null) return;
    scene.setState({G, selected, targets, locale});
    // Only re-render when a displayed stat actually changed; scene.setState
    // already schedules the canvas frame and diffs layers internally.
    const next = scene.stats();
    setStats(prev => statsEqual(prev, next) ? prev : next);
  }, [G, selected, targets, art, ready, locale]);

  // ---------------------------------------------------------------- framing

  const tweenTo = React.useCallback((to: TableCamera) => {
    if (tweenRef.current !== null) cancelAnimationFrame(tweenRef.current);
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      applyCamera(to);
      return;
    }
    const from = cameraRef.current;
    const started = performance.now();
    const step = (): void => {
      const progress = Math.min(1, (performance.now() - started) / 420);
      applyCamera(tweenCamera(from, to, progress));
      tweenRef.current = progress < 1 ? requestAnimationFrame(step) : null;
      if (progress >= 1) tweenRef.current = null;
    };
    tweenRef.current = requestAnimationFrame(step);
  }, [applyCamera]);

  React.useEffect(() => {
    if (frame === null) return;
    const capitalSpace = SPACES[frame.space ?? homeCapital ?? ""] ?? SPACES[SPACE_IDS[0]];
    const box = frame.kind === "capital" && capitalSpace
      ? theatreBox(theatreOf(capitalSpace).id)
      : frame.kind === "theatre" ? theatreBox(frame.theatre) : (section ?? PAPER);
    const pitch = frame.kind === "fit" && section === null ? OVERHEAD_PITCH : cameraRef.current.pitch;
    tweenTo(frameBox({...cameraRef.current, pitch}, viewportRef.current, box));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame?.nonce]);

  React.useEffect(() => {
    if (focus === null) return;
    tweenTo({
      ...cameraRef.current,
      target: {x: focus.x, y: focus.y},
      distance: Math.min(cameraRef.current.distance, 4),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  // ------------------------------------------------------------------ camera

  const zoomBy = React.useCallback((factor: number) => {
    applyCamera(zoomCamera(cameraRef.current, factor));
  }, [applyCamera]);

  const resetCamera = React.useCallback(() => {
    tweenTo(frameBox(defaultCamera(), viewportRef.current, section ?? PAPER));
  }, [section, tweenTo]);

  const focusSelected = React.useCallback(() => {
    const space = selected === null ? null : SPACES[selected];
    if (!space) return;
    tweenTo({
      ...cameraRef.current,
      target: {x: space.x, y: space.y},
      distance: Math.max(MIN_DISTANCE, Math.min(cameraRef.current.distance, 2.6)),
    });
  }, [selected, tweenTo]);

  const fitTargets = React.useCallback(() => {
    const points = targets.flatMap((target) => {
      const space = SPACES[target.id];
      return space ? [{x: space.x, y: space.y}] : [];
    });
    if (points.length === 0) return;
    const box = boundsOf(points);
    const pad = Math.max(box.width, box.height) * 0.25;
    tweenTo(frameBox(cameraRef.current, viewportRef.current, {
      x: box.x - pad,
      y: box.y - pad,
      width: box.width + pad * 2,
      height: box.height + pad * 2,
    }));
  }, [targets, tweenTo]);

  // ---------------------------------------------------------------- pointers

  const localPoint = (event: React.PointerEvent): Vec2 => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  };

  /** Long-press, cancelled like the sheet's: a drag past `DRAG_THRESHOLD`, a second finger, or the finger lifting first. */
  const longPress = React.useRef<{timer: ReturnType<typeof setTimeout>; x: number; y: number} | null>(null);
  const cancelLongPress = React.useCallback(() => {
    const pending = longPress.current;
    if (pending === null) return;
    clearTimeout(pending.timer);
    longPress.current = null;
  }, []);
  React.useEffect(() => cancelLongPress, [cancelLongPress]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 2) return;
    if ((event.target as Element).closest("button, input, select, [role=dialog], .ie-map-legend")) return;
    event.currentTarget.focus({preventScroll: true});
    setHovered(null);
    setMpitOpen(null);
    if (directMove && event.button === 0 && event.pointerType === "mouse") {
      const token = sceneRef.current?.pickToken(localPoint(event));
      if (token && token.entry.power === directMove.power) {
        const ids = unitsOfEntry(units, token.space, token.entry);
        const surface = event.currentTarget;
        if (piece.press(event, token.space, ids, surface, (left, top) => {
          const rect = surface.getBoundingClientRect();
          const local = {x: left - rect.left, y: top - rect.top};
          return sceneRef.current?.pickToken(local)?.space ?? sceneRef.current?.pick(local, false) ?? null;
        })) return;
      }
    }
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    pinchRef.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
    pointedRef.current = {
      id: event.pointerId,
      start: {x: event.clientX, y: event.clientY},
      last: {x: event.clientX, y: event.clientY},
      dragging: false,
      button: event.button,
    };
    // A right-click asks for the popover on release (see `endPress`); a finger has no second button, so it holds instead.
    cancelLongPress();
    if (pinchRef.current.size > 1) { pointedRef.current.dragging = true; return; }
    if (event.pointerType !== "mouse" && event.button === 0 && onContextRequest !== undefined) {
      const point = localPoint(event);
      const x = event.clientX;
      const y = event.clientY;
      longPress.current = {
        x,
        y,
        timer: setTimeout(() => {
          longPress.current = null;
          const press = pointedRef.current;
          if (press === null) return;
          const id = sceneRef.current?.pick(point, coarse) ?? null;
          if (id === null) return;
          // The lift must not also select.
          press.dragging = true;
          onContextRequest(id as SpaceId, {clientX: x, clientY: y});
        }, LONG_PRESS_MS),
      };
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const local = localPoint(event);
    const held = longPress.current;
    if (held !== null && (pinchRef.current.size > 1 ||
      Math.hypot(event.clientX - held.x, event.clientY - held.y) >= DRAG_THRESHOLD)) {
      cancelLongPress();
    }
    if (pinchRef.current.has(event.pointerId)) {
      pinchRef.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
    }
    if (pinchRef.current.size === 2) {
      // Two fingers: the change in their span zooms.
      const [a, b] = [...pinchRef.current.values()];
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDistanceRef.current !== null && span > 0) {
        applyCamera(zoomCamera(cameraRef.current, pinchDistanceRef.current / span));
      }
      pinchDistanceRef.current = span;
      if (pointedRef.current !== null) pointedRef.current.dragging = true;
      return;
    }
    const press = pointedRef.current;
    if (press === null || press.id !== event.pointerId) {
      // Hover: name the space under the pointer and remember where to draw it.
      setMagnify(event.altKey);
      const id = sceneRef.current?.pickToken(local)?.space ?? sceneRef.current?.pick(local, coarse) ?? null;
      if (id !== hovered) setHovered(id as SpaceId | null);
      setHoverAt(id === null ? null : local);
      return;
    }
    const dx = event.clientX - press.last.x;
    const dy = event.clientY - press.last.y;
    press.last = {x: event.clientX, y: event.clientY};
    if (!press.dragging &&
      Math.hypot(event.clientX - press.start.x, event.clientY - press.start.y) < DRAG_THRESHOLD) return;
    press.dragging = true;
    const pan = event.pointerType === "mouse" ? press.button === 0 : event.shiftKey;
    applyCamera(pan
      ? panCamera(cameraRef.current, dx, dy, viewportRef.current)
      : orbitCamera(cameraRef.current, dx, dy));
  };

  const endPress = (event: React.PointerEvent<HTMLDivElement>) => {
    cancelLongPress();
    pinchRef.current.delete(event.pointerId);
    if (pinchRef.current.size < 2) pinchDistanceRef.current = null;
    const press = pointedRef.current;
    pointedRef.current = null;
    if (event.type !== "pointerup" || press === null || press.id !== event.pointerId || press.dragging) return;
    const local = localPoint(event);
    // Direct picking: a left click on one of this seat's counters selects that
    // counter's units, not merely the space under it.  A click on any other
    // counter falls through to the ordinary space selection.
    if (press.button === 0 && directMove !== null && directMove.power !== null) {
      const token = sceneRef.current?.pickToken(local) ?? null;
      if (token !== null && token.entry.power === directMove.power) {
        const units = unitsOfEntry(Object.values(G.units ?? {}) as Unit[], token.space, token.entry);
        if (units.length > 0) {
          directMove.onPick(token.space, units);
          return;
        }
      }
    }
    const id = sceneRef.current?.pickToken(local)?.space ?? sceneRef.current?.pick(local, coarse) ?? null;
    if (id === null) {
      // Nothing selectable under the pointer: a left click that lands on the
      // printed influence chart opens its placement popover instead.
      if (press.button === 0) {
        const board = sceneRef.current?.boardPointAt(local) ?? null;
        const hit = board === null ? null : chartHitFromBoard(board);
        if (hit !== null) setMpitOpen({power: hit.power, at: local});
      }
      return;
    }
    // The right button is the popover: it used to select the space, and the sheet's right-click means "actions here" too.
    if (press.button === 2) {
      onContextRequest?.(id as SpaceId, {clientX: event.clientX, clientY: event.clientY});
      return;
    }
    onSelect(id as SpaceId);
  };

  // A native, non-passive listener: React's root wheel listener is passive, so
  // `preventDefault` there is ignored and the page scrolls under the table.
  React.useEffect(() => {
    const node = holder.current;
    if (node === null) return;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      applyCamera(zoomAt(cameraRef.current, Math.exp(event.deltaY * 0.0016),
        {x: event.clientX - rect.left, y: event.clientY - rect.top}, viewportRef.current));
    };
    node.addEventListener("wheel", onWheel, {passive: false});
    return () => node.removeEventListener("wheel", onWheel);
  }, [applyCamera]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.isDefaultPrevented() || event.nativeEvent.isComposing) return;
    if (event.key === " ") { event.preventDefault(); resetCamera(); return; }
    // WASD walks the camera whatever the move in progress is: the board is
    // always navigable, so these keys come before the target ring's handling.
    const key = event.key.toLowerCase();
    if ((key === "w" || key === "a" || key === "s" || key === "d") &&
      !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      keysRef.current.add(key);
      keyWalk.current = keysWalk(keysRef.current);
      startWalking();
      return;
    }
    const ids = targets.map((target) => target.id);
    if (ids.length === 0) return;
    const current = focusedTarget === null ? -1 : ids.indexOf(focusedTarget);
    const move = (delta: number, absolute?: number): void => {
      const next = absolute ?? (current < 0 ? (delta > 0 ? 0 : ids.length - 1) : (current + delta + ids.length) % ids.length);
      onFocusTarget?.(ids[next]);
      const space = SPACES[ids[next]];
      if (space) {
        tweenTo({...cameraRef.current, target: {x: space.x, y: space.y}});
      }
    };
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        event.preventDefault();
        move(1);
        return;
      case "ArrowLeft":
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        return;
      case "Home":
        event.preventDefault();
        move(0, 0);
        return;
      case "End":
        event.preventDefault();
        move(0, ids.length - 1);
        return;
      case "Enter":
        if (focusedTarget !== null) {
          event.preventDefault();
          onSelect(focusedTarget);
        }
        return;
      default:
    }
  };

  // Lifting the key ends its part of the walk; the loop stops on its own when
  // no input is left, so a gesture can hand over to the other one cleanly.
  const onKeyUp = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const key = event.key.toLowerCase();
    if (key !== "w" && key !== "a" && key !== "s" && key !== "d") return;
    if (!keysRef.current.delete(key)) return;
    keyWalk.current = keysWalk(keysRef.current);
  };

  // ---------------------------------------------------------------- overlay

  const project = React.useCallback((point: Vec2): Vec2 | null => {
    const projected = projectPoint(point, cameraRef.current, viewportRef.current);
    return projected === null ? null : {x: projected.x, y: projected.y};
  }, []);

  const openStacks = React.useMemo(() => {
    const badges: {id: SpaceId; at: Vec2; extra: number}[] = [];
    for (const [id, stack] of stacks) {
      if (stack.length <= 3) continue;
      const space = SPACES[id];
      if (!space) continue;
      const at = project({x: space.x, y: space.y});
      if (at === null || at.x < 0 || at.y < 0 || at.x > viewportRef.current.width || at.y > viewportRef.current.height) continue;
      badges.push({id, at, extra: stack.length - 3});
    }
    return badges.slice(0, 48);
    // `stackOpen` and the overlay tick both re-place the badges.
  }, [stacks, project, stackOpen, projectionVersion]);

  const names = React.useMemo(() => {
    // The candidate policy lives in `labelPolicy.ts`: selection and legal
    // targets first, then capitals and stacks at close range, and only the
    // major capitals at the overview.  It never falls back to every space.
    const candidateIds = tableLabelCandidates({
      selected,
      targets: targets.map((target) => target.id),
      homeCapital,
      farAnchors: FAR_ANCHOR_IDS,
      capitals: CAPITAL_IDS,
      stacks: [...stacks.keys()],
      distance: cameraRef.current.distance,
    });
    const visible: {id: SpaceId; at: Vec2; label: string; width: number}[] = [];
    for (const id of candidateIds) {
      const at = project(SPACES[id]);
      if (!at || at.y < 36 || at.y > viewportRef.current.height - 40) continue;
      // The plate is the place name alone.  The counter's flag and colour
      // already carry the owner, and the stack badge carries the count;
      // printing them here made every name a sentence across the sheet.
      const label = spaceLabel(id, locale);
      const width = label.length * (locale === "en" ? 7 : 12) + 12;
      if (at.x < width / 2 || at.x > viewportRef.current.width - width / 2) continue;
      if (id !== selected && visible.some((other) => Math.abs(other.at.y - at.y) < 24 &&
        Math.abs(other.at.x - at.x) < (other.width + width) / 2)) continue;
      visible.push({id, at, label, width});
    }
    return visible;
    // `projectionVersion` and the overlay tick re-place names after a camera move.
  }, [projectionVersion, stacks, selected, targets, homeCapital, project, locale]);

  // The stack popover is the same card the SVG map opens, anchored to the space's projected point.
  const popoverProjected = stackOpen === null || !SPACES[stackOpen]
    ? null
    : project({x: SPACES[stackOpen].x, y: SPACES[stackOpen].y});

  // The chart popover reads the same three counters the 2D matrix shows.
  const mpitValues = mpitOpen === null
    ? null
    : mpitOpen.power === "IT"
      ? (G.italyMpit ?? {te: 0, ta: 0, neutral: 0})
      : (G.powers[mpitOpen.power]?.mpit ?? {te: 0, ta: 0, neutral: 0});
  const trackLabel = (track: MpitTrack): string =>
    track === "te" ? t.mpitTe : track === "ta" ? t.mpitTa : t.mpitNeutral;
  const counterCaptions = React.useMemo(
    () => [...new Set(tableSpaceCounters(G, locale).flatMap((counter) => counter.caption ? [counter.caption] : []))].join(" · "),
    [G.spaces, locale],
  );

  return (
    <div
      ref={holder}
      className="ie-table-3d"
      data-art={art}
      data-testid="ie-map-3d"
      data-counter-captions={counterCaptions}
      data-targets={targets.map((target) => target.id).join(",")}
      data-focused-target={focusedTarget ?? undefined}
      data-markers={stats.markers}
      data-tokens={stats.tokens}
      data-faces={stats.faces}
      data-sheet-texture={stats.texture}
      data-sheet-resolution={stats.resolution}
      data-panels={stats.panels}
      data-chart={stats.chart}
      data-map-tokens={stats.mapTokens}
      data-draw-calls={stats.drawCalls}
      data-triangles={stats.triangles}
      data-shadows={stats.shadowsEnabled ? "on" : "off"}
      data-pixel-ratio={stats.pixelRatio}
      data-context-lost={contextLost ? "true" : "false"}
      role="application"
      aria-label={t.map}
      aria-describedby="ie-table-3d-legend"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={stopKeys}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPress}
      onPointerCancel={endPress}
      onDoubleClick={event => {
        if ((event.target as Element).closest("button, .ie-map-legend")) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const local = {x: event.clientX - rect.left, y: event.clientY - rect.top};
        const id = sceneRef.current?.pickToken(local)?.space ?? sceneRef.current?.pick(local, coarse);
        if (id && SPACES[id]) tweenTo({...cameraRef.current, target: {x: SPACES[id].x, y: SPACES[id].y}, distance: Math.min(2.6, cameraRef.current.distance)});
      }}
      onPointerLeave={(event) => {
        if (pointedRef.current === null) {
          setHovered(null);
          setHoverAt(null);
        }
        endPress(event);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="ie-table-3d-canvas" aria-hidden="true"/>
      {names.map(({id, at, label}) => <span key={id} aria-hidden="true" className="ie-table-name"
        data-selected={id === selected} style={{left: at.x, top: at.y}}>{label}</span>)}
      {trail && <svg className="ie-trail-layer" width="100%" height="100%">
        <MoveTrail start={sceneRef.current?.project(trail.start)} end={sceneRef.current?.project(trail.end)}/>
      </svg>}
      {piece.ghost}
      {coarse && (
        <CameraStick
          locale={locale}
          onWalk={(input) => {
            stickWalk.current = input;
            startWalking();
          }}
        />
      )}
      {contextLost ? (
        // Android takes the context from a backgrounded app and usually gives it
        // back within a second of the return. Say so instead of unmounting the
        // table: the same canvas is what the browser restores into.
        <div className="ie-table-3d-note" role="status" data-testid="ie-table-3d-context-lost">
          {bi(locale, "The graphics context was released; restoring the table…",
            "图形上下文已被系统释放，正在恢复桌面…")}
        </div>
      ) : (!ready || stats.texture === "pending" || stats.texture === "failed") && (
        // The paper stand-in is already on the sheet; this only says what is
        // happening, and it leaves once a scan (preview or full) is drawn.
        <div className="ie-table-3d-note" role="status" data-testid="ie-table-3d-loading">
          {stats.texture === "failed"
            ? bi(locale, "The printed map could not be loaded; the table is still playable.",
              "印刷地图未能加载，桌面仍可操作。")
            : bi(locale, "Laying the table…", "正在铺开桌面…")}
        </div>
      )}

      <div className="ie-map-controls">
        <button type="button" aria-label={t.zoomIn} title={t.zoomIn} onClick={() => zoomBy(1 / 1.3)}>+</button>
        <button type="button" aria-label={t.zoomOut} title={t.zoomOut} onClick={() => zoomBy(1.3)}>−</button>
        <button type="button" aria-label={t.resetZoom} title={t.resetZoom} onClick={resetCamera}>⟲</button>
          {layerToggle}
        {targets.length > 0 && (
          <button
            type="button"
            aria-label={t.mapTargets}
            title={t.mapTargets}
            data-testid="ie-map-fit-targets"
            onClick={fitTargets}
          >◎</button>
        )}
        {selected !== null && (
          <button
            type="button"
            aria-label={t.mapFocus}
            title={t.mapFocus}
            data-testid="ie-map-focus-selected"
            onClick={focusSelected}
          ><Icon name="crosshair" size={16}/></button>
        )}
        <button
          type="button"
          aria-label={bi(locale, "Overhead view", "俯视")}
          title={bi(locale, "Overhead view", "俯视")}
          data-testid="ie-table-3d-overhead"
          onClick={() => tweenTo({...cameraRef.current, pitch: OVERHEAD_PITCH})}
        >⌃</button>
        <button
          type="button"
          aria-label={bi(locale, "Whole table", "整桌")}
          title={bi(locale, "Whole table, panels included", "整桌（含玩家面板）")}
          data-testid="ie-table-3d-whole"
          onClick={() => tweenTo(frameBox(
            {...cameraRef.current, pitch: OVERHEAD_PITCH},
            viewportRef.current,
            TABLE_BOUNDS,
          ))}
        >⌂</button>
      </div>

      {hovered !== null && hoverAt !== null && (
        // The sheet's own card: one vocabulary across presentations. It never takes
        // focus and ignores the pointer, or it would swallow the orbit drag.
        <div
          className="ie-table-3d-hover"
          data-testid="ie-table-3d-hover"
          style={{left: hoverAt.x + 14, top: hoverAt.y + 14, transformOrigin: "top left", scale: magnify ? 1.35 : 1}}
        >
          <StackPopover
            entries={stacks.get(hovered) ?? []}
            locale={locale}
            auFormed={auFormedForState(G)}
            open
            G={G}
            space={hovered}
            viewer={viewer}
            mapHint={mapHint}
            canAct={onContextRequest !== undefined}
            focusOnOpen={false}
            onClose={() => { setHovered(null); setHoverAt(null); }}
            // The same per-space address the sheet uses, so one card at a time
            // answers a selector and the card's own rows are reachable.
            testId={`ie-stack-popover-${hovered}`}
          />
        </div>
      )}

      {openStacks.map((badge) => (
        <button
          key={badge.id}
          type="button"
          className="ie-table-3d-more"
          style={{left: badge.at.x, top: badge.at.y}}
          data-testid={`ie-stack-more-${badge.id}`}
          aria-label={bi(locale,
            `Show all ${badge.extra + 3} units in this space`,
            `显示该空间的全部 ${badge.extra + 3} 个单位`)}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setStackOpen(badge.id);
          }}
        >
          +{badge.extra}
        </button>
      ))}

      {stackOpen !== null && popoverProjected !== null && (
        <div
          className="ie-stack-popover-anchor"
          style={{"--ie-stack-left": `${Math.max(8, popoverProjected.x + 16)}px`,
            "--ie-stack-top": `${Math.max(8, popoverProjected.y + 16)}px`} as React.CSSProperties}
        >
          <StackPopover
            entries={stacks.get(stackOpen) ?? []}
            locale={locale}
            auFormed={auFormedForState(G)}
            open
            onClose={() => setStackOpen(null)}
            testId={`ie-stack-popover-${stackOpen}`}
          />
        </div>
      )}

      {mpitOpen !== null && mpitValues !== null && (
        // The influence chart's card: the printed chart is the control, so a ladder
        // click offers the three tracks as the 2D matrix does; out of phase it says why nothing can be placed.
        <div
          className="ie-table-3d-mpit"
          data-testid="ie-table-3d-mpit"
          role="dialog"
          aria-label={bi(locale, "Major Power Influence Track", "大国影响力轨")}
          style={{left: Math.max(8, mpitOpen.at.x + 14), top: Math.max(8, mpitOpen.at.y + 14)}}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="ie-table-3d-mpit-head">
            <b>{mpitOpen.power === "IT" ? bi(locale, "Italy", "意大利") : t.seats[mpitOpen.power]}</b>
            <span>{bi(locale, "Influence track", "影响力轨")}</span>
          </div>
          <div className="ie-table-3d-mpit-values" data-testid="ie-table-3d-mpit-values">
            {(["te", "ta", "neutral"] as MpitTrack[]).map((track) => (
              <span key={track}>{trackLabel(track)} {mpitValues[track]}</span>
            ))}
          </div>
          {mpit !== null && mpit.canPlace && mpitOpen.power !== "IT" ? (
            <div className="ie-table-3d-mpit-actions">
              {(["te", "ta", "neutral"] as MpitTrack[]).map((track) => {
                const label = trackLabel(track);
                return (
                  <ConfirmButton
                    key={track}
                    type="button"
                    data-testid={`ie-table-3d-mpit-place-${mpitOpen.power}-${track}`}
                    disabled={!mpit.canAfford}
                    confirm={confirmStored}
                    confirmLabel={`${bi(locale, "Confirm", "确认")} ${label}`}
                    onConfirm={() => {
                      mpit.place(mpitOpen.power as Power, track);
                      setMpitOpen(null);
                    }}
                    title={`${t.placeMpit} · ${label}`}
                    aria-label={`${t.placeMpit} · ${label}`}
                  >
                    {label}
                  </ConfirmButton>
                );
              })}
            </div>
          ) : (
            <div className="ie-muted" data-testid="ie-table-3d-mpit-locked">
              {mpit !== null && mpit.reason !== undefined
                ? mpit.reason
                : mpitOpen.power === "IT"
                  ? bi(locale, "Italy's column is printed here; its markers are placed by the engine.", "意大利列仅在此显示，其标记由引擎放置。")
                  : bi(locale, "Available during your own action phase.", "仅在你的行动阶段可用。")}
            </div>
          )}
        </div>
      )}

      <div className="ie-map-legend" id="ie-table-3d-legend">
        {(POWER_KEYS as Power[]).map((power) => (
          <span key={power}><i className={`ie-map-legend-dot ie-map-legend-dot-${power.toLowerCase()}`}/>{t.seats[power]}</span>
        ))}
        <span><i className="ie-map-legend-dot ie-map-legend-dot-neutral"/>{t.neutral}</span>
        <span data-testid="ie-table-3d-gestures">{
          coarse
            ? bi(locale, "Drag to orbit · pinch to zoom · stick to walk", "拖动旋转 · 双指缩放 · 摇杆移动")
            : bi(locale, "Drag to pan · right-drag to orbit · wheel to zoom · WASD to walk · Space to reset",
              "拖拽平移 · 右键拖拽旋转 · 滚轮缩放 · WASD 移动 · 空格复位")
        }</span>
      </div>

      {/* Screen-reader parity without 145 tab stops: the actionable spaces are
          real buttons, off-screen, each naming what it is. */}
      <div className="ie-table-3d-a11y">
        {targets.map((target) => (
          <button
            key={target.id}
            type="button"
            tabIndex={-1}
            data-testid={`ie-space-${target.id}`}
            data-target-style={target.style}
            aria-pressed={selected === target.id}
            onClick={() => onSelect(target.id)}
          >
            {spaceLabel(target.id, locale)}
          </button>
        ))}
        {/* The chart is a visual surface; these give a screen reader (and the
            e2e suite) one address per column without 7 tab stops on the map. */}
        {CHART_COLUMNS.map((column) => (
          <button
            key={column.power}
            type="button"
            tabIndex={-1}
            data-testid={`ie-table-3d-mpit-open-${column.power}`}
            onClick={() => setMpitOpen({
              power: column.power,
              at: {x: viewportRef.current.width / 2, y: viewportRef.current.height / 2},
            })}
          >
            {column.power === "IT" ? bi(locale, "Italy influence", "意大利影响力") : `${t.seats[column.power]} MPIT`}
          </button>
        ))}
      </div>
    </div>
  );
};

export default TableMap;
