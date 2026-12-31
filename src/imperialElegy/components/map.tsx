import React from "react";
import {Icon} from "./Icon";
import {ConnectionDef, ImperialElegyState, Power, SpaceDef, SpaceId, Unit} from "../types";
import {CONNECTIONS, SPACES, SPACE_IDS, connectionsOf, isNavalBox} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {ieT} from "./i18n";
import background from "../data/map-background.json";
import {CONNECTION_STYLE, connectionDash, connectionWidth, trimSegment} from "./connectionStyle";
import {flashpointHulls} from "./flashpoints";
import {Anchor} from "./Anchor";
import {BOARD_FONT, capitalStar, Flag, largeFlagName, PrintedNameplate, smallFlagName} from "./printedStyle";
import {counterOwnerName, UnitToken} from "./UnitToken";
import {COUNTER_NAMES, counterAt, counterStyle, type PlacedCounter, spaceCounters} from "./spaceCounters";
import {allyMarkerHere} from "../engine/foreignAffairs";
import {auFormedForState, seatPowerName} from "./seatNames";
import {mapHelp, useCoarsePointer} from "./useCoarsePointer";
import {usePieceDrag} from "./usePieceDrag";
import {MoveTrail, useMoveTrail} from "./MoveTrail";
import {StackPopover} from "./StackPopover";
import {type StackEntry, stackSummary, unitsOfEntry} from "./stackSummary";
import {bi, unitLabel} from "./boardHelpers";
import {
  DRAG_THRESHOLD_PX,
  LONG_PRESS_MS,
  MAX_ZOOM,
  MIN_ZOOM,
  BoardRect,
  MapView,
  MarkerPoint,
  PressRecord,
  Theatre,
  centreOn,
  hitRadiusUnits,
  markerTier,
  nearestCandidate,
  panBy,
  placeLabels,
  shrinkMarkers,
  theatreById,
  theatreOf,
  toBoardPoint,
  unitsPerPixel,
  viewForPoints,
  viewForTheatre,
  zoomAt,
} from "./map-geometry";

/**
 * The printed paper, not the photographed table: the SVG's viewBox is exactly
 * this rectangle, so the board fills the panel instead of floating in a dark
 * letterbox.  Space coordinates are unchanged (they are in the same space).
 */
const PAPER = {
  x: background.paper[0],
  y: background.paper[1],
  width: background.paper[2] - background.paper[0],
  height: background.paper[3] - background.paper[1],
};
/** Printed space-marker size, in board units (taken from the printed counters). */
const markerRadius = (id: SpaceId): number => (isNavalBox(id) ? 104 : SPACES[id].type === "territory" ? 62 : 74);

/** How many counters a space paints before the "+N" marker takes over. */
const TOKEN_VISIBLE = 3;

/** Label text size, in *screen* pixels at any zoom (scaled back to board units). */
const LABEL_PX = 12;

/**
 * How often a gesture hands its live view to React (ms).
 *
 * The DOM already shows the right frame (see `viewRef` in `IEMap`); this is only
 * the cadence at which the derived work dependent on `view` (stroke widths tied
 * to `unitsPerPx`, label density tied to `view.k`) catches up.  ~100 ms keeps
 * those changes imperceptible while cutting a 120 Hz drag from ~120 renders a
 * second to ten.
 */
const GESTURE_COMMIT_MS = 100;

const SpaceChit = ({counter, locale, formed}: {counter: PlacedCounter; locale: "en" | "zh_CN"; formed: boolean}) => {
  const {space, kind, owner, art, mark, caption, size, x, y} = counter;
  const style = counterStyle(counter);
  const label = [COUNTER_NAMES[kind][locale === "en" ? 0 : 1], owner && counterOwnerName(locale, owner, formed),
    kind === "fort" || kind === "pacification" ? mark : null].filter(Boolean).join(" · ");
  return (
    <g data-testid={`ie-counter-${space}-${kind}`} data-owner={owner} role="img" aria-label={label}
      transform={`translate(${x - SPACES[space].x - size / 2} ${y - SPACES[space].y - size / 2}) scale(${size / 100})`}
      textAnchor="middle" fontFamily={BOARD_FONT} fontWeight="bold" fill={style.ink}>
      <rect x={2} y={5} width={98} height={98} rx={6} fill="#342b20" opacity={0.55}/>
      <rect x={1.5} y={1.5} width={97} height={97} rx={5} fill={style.paper} stroke="#2b241a" strokeWidth={3}/>
      {art && <image href={`/imperial-elegy/counters/${art}`} x={2} y={2} width={96} height={style.imageHeight}
        preserveAspectRatio="none"/>}
      {style.showMark && <text x={50} y={54} stroke={style.paper} strokeWidth={5} paintOrder="stroke"
        fontSize={mark && mark.length > 2 ? 36 : 52}>{mark}</text>}
      {caption && <text x={50} y={91} fontSize={style.fontSize} textLength={85} lengthAdjust="spacingAndGlyphs">{caption}</text>}
    </g>
  );
};

const colorFor = (control: string | null): string => {
  if (control === null) return "#8b8b8b";
  if (POWER_DEFS[control as Power]) return POWER_DEFS[control as Power].color;
  return "#7b5aa6";
};

const darkFor = (control: string | null): string => {
  if (control === null) return "#4a4a4a";
  if (POWER_DEFS[control as Power]) return POWER_DEFS[control as Power].dark;
  return "#4f396e";
};

/**
 * A legal target's ring: shape and colour carry the meaning (the printed key's
 * move / attack / rail / choice vocabulary), so a colour-blind player reads the
 * difference from the dash pattern and the tick marks alone.
 */
const TARGET_RING: Record<MapTargetStyle, {
  stroke: string;
  dash: string | null;
  ticks: "crosshair" | "rail" | "pip" | null;
  double: boolean;
}> = {
  move: {stroke: "var(--ie-move-ink)", dash: "2.4 1.6", ticks: "pip", double: false},
  attack: {stroke: "var(--ie-overprint)", dash: "2.4 1.6", ticks: "crosshair", double: false},
  rail: {stroke: "var(--ie-brass-ink)", dash: "2.4 1.6", ticks: "rail", double: false},
  choice: {stroke: "var(--ie-ink)", dash: "2.4 1.6", ticks: "pip", double: true},
  pending: {stroke: "var(--ie-overprint)", dash: "1.6 1.6", ticks: null, double: true},
};

/**
 * What pressing this space would do, in the printed key's words: the card prints
 * it above the space's facts so a target is never mistaken for a neighbour the
 * rules refuse.
 */
const cardHeading = (locale: "en" | "zh_CN", style: MapTargetStyle): string => {
  switch (style) {
    case "move": return bi(locale, "Target: move here", "目标：可移动至此");
    case "attack": return bi(locale, "Target: attack here", "目标：可攻击此处");
    case "rail": return bi(locale, "Target: rail move only", "目标：仅可铁路移动");
    case "choice": return bi(locale, "Target: choose this space", "目标：选择该地块");
    case "pending": return bi(locale, "A decision waits here", "此处等待决策");
    default: return "";
  }
};

/** One ring around a target.  `u` converts screen pixels to board units. */
const TargetRing = ({
  ring, r, u, focused, pending,
}: {ring: typeof TARGET_RING[MapTargetStyle]; r: number; u: number; focused: boolean; pending: boolean}) => {
  const radius = r + u * (focused ? 14 : 10);
  const width = u * (focused ? 4 : 3);
  return (
    <g className={`ie-target-ring ie-target-${pending ? "pending" : ring.ticks ?? "plain"}`} pointerEvents="none">
      <circle r={radius} fill="none" stroke={ring.stroke} strokeWidth={width}
        strokeDasharray={ring.dash === null ? undefined : `${Number(ring.dash.split(" ")[0]) * u * 4} ${Number(ring.dash.split(" ")[1]) * u * 4}`}/>
      {ring.double && <circle r={radius + width * 2} fill="none" stroke={ring.stroke} strokeWidth={width * 0.6}/>}
      {ring.ticks === "crosshair" && [0, 90, 180, 270].map((angle) => (
        <line key={angle} x1={Math.cos((angle * Math.PI) / 180) * radius} y1={Math.sin((angle * Math.PI) / 180) * radius}
          x2={Math.cos((angle * Math.PI) / 180) * (radius + width * 4)} y2={Math.sin((angle * Math.PI) / 180) * (radius + width * 4)}
          stroke={ring.stroke} strokeWidth={width}/>
      ))}
      {ring.ticks === "rail" && [0, 90, 180, 270].map((angle) => (
        <line key={angle} x1={Math.cos((angle * Math.PI) / 180) * radius} y1={Math.sin((angle * Math.PI) / 180) * radius}
          x2={Math.cos((angle * Math.PI) / 180) * (radius + width * 3)} y2={Math.sin((angle * Math.PI) / 180) * (radius + width * 3)}
          stroke={ring.stroke} strokeWidth={width * 1.6}/>
      ))}
      {ring.ticks === "pip" && <circle cx={radius} cy={0} r={width * 2} fill={ring.stroke}/>}
      {focused && <circle r={radius + width * 5} fill="none" stroke="var(--ie-focus-paper)" strokeWidth={width * 0.8}/>}
    </g>
  );
};

/** The counter outline, shared by the printed edge and its coloured face. */
const MarkerShape = ({type, r}: {type: SpaceDef["type"]; r: number}) => {
  switch (type) {
    case "capital":
    case "subcapital":
      return <polygon points={capitalStar(r)}/>;
    case "navalBase":
      return <polygon points={`0,${-r} ${r * 0.92},${r * 0.74} ${-r * 0.92},${r * 0.74}`}/>;
    case "territory":
      return <circle r={r}/>;
    default:
      return <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r * 0.21}/>;
  }
};

/**
 * A naval box as printed: a cream plate with a blue title band and an anchor, not
 * a coloured counter.  The hit target stays at the box's centre, so the plate can
 * grow without changing the map geometry.
 */
const NavalPlateMarker = ({r, label}: {r: number; label: string}) => {
  const width = r * 3;
  const height = r * 1.6;
  const header = r * 0.52;
  const fontSize = Math.min(r * 0.28, (width - 22) / Math.max(6, label.length * 0.92));
  return (
    <g data-testid="ie-naval-plate">
      <rect x={-width / 2 + 4} y={-height / 2 + 4} width={width} height={height} rx={6}
        fill="rgba(44,36,26,.24)"/>
      <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={5}
        fill="#f8f1df" stroke="#4a3e2c" strokeWidth={3}/>
      <rect x={-width / 2 + 6} y={-height / 2 + 6} width={width - 12} height={header}
        fill="#3d6d8a" stroke="#4a3e2c" strokeWidth={2}/>
      <text x={0} y={-height / 2 + header * 0.7} textAnchor="middle" fontFamily={BOARD_FONT}
        fontSize={fontSize} fontWeight={700} fill="#252019">{label}</text>
      <g transform={`translate(0 ${header * 0.1})`}>
        <Anchor size={r * 0.46} color="#3d6d8a"/>
      </g>
    </g>
  );
};

/**
 * What clicking a space would do, as the map draws it: `move` a dashed blue-ink
 * ring with a tick, `attack` a dashed overprint ring with crosshair ticks, `rail`
 * a dashed brass-ink ring with a rail tick (Great War rail but not march),
 * `choice` a gold double ring with a pip, `pending` a gold double ring (a decision
 * waits on that space).
 */
export type MapTargetStyle = "move" | "attack" | "rail" | "choice" | "pending";

/** One legal target: its space and the ring the map draws for it. */
export interface MapTarget {
  id: SpaceId;
  style: MapTargetStyle;
}

/**
 * A framing request from the map's own controls (theatre chips, "fit", the
 * player's capital).  `nonce` makes a repeat press re-apply it after a pan.
 */
export interface MapFrameRequest {
  kind: "theatre" | "capital" | "fit";
  /** Required for `theatre`. */
  theatre?: string;
  /** Required for `capital`. */
  space?: SpaceId;
  nonce: number;
}

/**
 * The opt-in direct-pick mode: counters of `power` answer a click themselves.
 * `onPick` selects the units under the counter; the board then rings their legal
 * moves and battles exactly as its soft-targeting path does.
 */
export interface DirectMoveControl {
  /** A major power, or the GW ally impulse's US/IT major; null disables picking. */
  power: Power | "IT" | "US" | null;
  onPick: (space: SpaceId, unitIds: string[]) => void;
  lift?: (space: SpaceId, ids: string[]) => {
    describe: (to: SpaceId | null) => string;
    drop: (to: SpaceId | null) => void;
  } | null;
}

export interface IEMapProps {
  G: ImperialElegyState;
  selected: SpaceId | null;
  onSelect: (id: SpaceId) => void;
  layerToggle?: React.ReactNode;
  /** Direct counter picking; null/omitted keeps the counters decorative. */
  directMove?: DirectMoveControl | null;
  /** Every legal target with the ring that explains it. */
  targets?: MapTarget[];
  locale: "en" | "zh_CN";
  /** Board point to bring into view when it changes (used by the space search). */
  focus?: {x: number; y: number; k?: number; nonce: number} | null;
  /** The legal target the turn panel is pointing at (a Great War battle row). */
  emphasis?: SpaceId | null;
  /** Called when the map's own keyboard focus moves to another legal target. */
  onFocusTarget?: (id: SpaceId) => void;
  /** A framing request from the map's controls (chips, fit, capital). */
  frame?: MapFrameRequest | null;
  /** The seat whose capital the map opens on. */
  homeCapital?: SpaceId | null;
  /**
   * The atlas sheet to show.  When set, the viewBox is cropped to this rectangle
   * and pan/zoom are clamped to it; `null` shows the whole printed board.  The
   * two values come from `MAP_SECTIONS`.
   */
  section?: BoardRect | null;
  /**
   * A right-click (desktop) or long-press (touch): the host opens that space's
   * action popover.  The map never acts on the space itself, so a miss while
   * targeting cannot spend CP.
   */
  onContextRequest?: (id: SpaceId, point: {clientX: number; clientY: number}) => void;
  /**
   * The seat reading the board.  Adds its supply line to the hover card; a
   * spectator gets the card without that line, since 5.6 is about a seat's army.
   */
  viewer?: Power | null;
  /** The board's own one-line hint ("click to select"), printed on the card. */
  mapHint?: string | null;
}

/**
 * Whether the memoized map can skip a render.
 *
 * Every prop that changes the drawn board or the framing must be compared:
 * `frame` is how the chips and the theatre list move the view and `homeCapital` is
 * the framing fallback, and leaving either out left those controls clickable but
 * inert.
 */
export const mapPropsEqual = (prev: IEMapProps, next: IEMapProps): boolean =>
  prev.G.spaces === next.G.spaces &&
  // The AU legend follows A047's rename, which only touches `persistent`.
  prev.G.persistent === next.G.persistent &&
  prev.selected === next.selected &&
  prev.onSelect === next.onSelect &&
  prev.directMove === next.directMove &&
  prev.targets === next.targets &&
  prev.locale === next.locale &&
  prev.focus === next.focus &&
  prev.emphasis === next.emphasis &&
  prev.onFocusTarget === next.onFocusTarget &&
  prev.frame === next.frame &&
  prev.homeCapital === next.homeCapital &&
  prev.section === next.section &&
  prev.onContextRequest === next.onContextRequest &&
  // The hover card prints both, so a seat change must redraw the board's memo.
  prev.viewer === next.viewer &&
  prev.mapHint === next.mapHint;

/**
 * Where the map's usable right edge is, in client pixels.
 *
 * The map's column runs under the Orders panel and the SVG's box does not know it,
 * so a card hung off a space in eastern Europe came out behind the drawer with its
 * close button unreachable.  The nearest ancestor that hides overflow is the
 * boundary, so probe the top edge and take the first x outside the SVG.
 */
const coveredRight = (svg: SVGSVGElement, rect: DOMRect): number => {
  if (typeof document === "undefined" || typeof document.elementFromPoint !== "function") return rect.right;
  const owner = svg.closest(".ie-map-wrap, .ie-map-stage, .ie-map-region") ?? svg;
  const y = rect.top + 24;
  for (let x = Math.round(rect.right); x > rect.left + 64; x -= 16) {
    const hit = document.elementFromPoint(x, y);
    if (hit === null || owner.contains(hit)) return x;
  }
  return rect.left + 64;
};

/**
 * The printed board, drawn as vectors.
 *
 * The terrain comes from `data/map-background.json` — the printed coastlines
 * traced once into SVG paths, so the map is sharp at any zoom and weighs tens of
 * KB instead of the 15 MB scan.  Markers, connections and names are drawn live
 * from game state.
 *
 * Interaction is screen-pixel based: a space is at least ~14 CSS px across at any
 * zoom and the nearest marker wins, so a click in dense Europe selects what the
 * player aimed at rather than whatever is painted on top.
 */
export const IEMap = React.memo(
  ({G, selected, onSelect, layerToggle, directMove = null, targets = [], locale, focus = null, emphasis = null, onFocusTarget = undefined,
    frame = null, homeCapital = null, section = null, onContextRequest = undefined,
    viewer = null, mapHint = null}: IEMapProps) => {
    const t = ieT();
    // A section crop uses the same board-space maths as the whole sheet; only the
    // viewport rectangle changes.  `PAPER` stays the full sheet for masks/paint.
    const board = section ?? PAPER;
    const [view, setView] = React.useState<MapView>({k: MIN_ZOOM, x: 0, y: 0});
    /**
     * The view the DOM is showing between commits.
     *
     * A pan or a pinch reports many pointer moves per frame, and each `setView`
     * re-renders 145 markers, 340 frontier lines and the label layer.  The
     * gestures write the board group's `transform` directly (coalesced into one
     * rAF) and keep the authoritative view here: a pan then commits nothing at
     * all (nothing rendered reads `view.x/y`), a zoom commits at most every
     * `GESTURE_COMMIT_MS` so the layers tied to `view.k` catch up, and the release
     * commits once.  Event handlers read this ref, never a render's closure, so
     * a click right after a move aims at what is on screen.
     */
    const viewRef = React.useRef<MapView>(view);
    const boardGroupRef = React.useRef<SVGGElement | null>(null);
    const liveFrame = React.useRef<number | null>(null);
    const pendingLive = React.useRef<MapView | null>(null);
    const commitTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    /** A pointer is down (so a pan/pinch may be in flight): no hover card during it. */
    const gesture = React.useRef(false);
    /** Whether the map has framed itself once. After that the view belongs to the player. */
    const framed = React.useRef(false);
    /** The capital the current framing was for: a late or changed seat still frames. */
    const framedCapital = React.useRef<SpaceId | null>(null);    const [size, setSize] = React.useState({width: 960, height: 600});
    /** False until the observer has replaced the 960x600 guess with a real size. */
    const [measured, setMeasured] = React.useState(false);
    const [dragging, setDragging] = React.useState(false);
    const svgRef = React.useRef<SVGSVGElement | null>(null);
    const pointers = React.useRef(new Map<number, {x: number; y: number}>());
    const press = React.useRef<PressRecord | null>(null);
    const coarse = React.useRef(false);
    // The one-line help names the gesture the reader has: wheel on a mouse, pinch
    // on a finger.  (The `coarse` ref tracks a gesture in flight.)
    const touchHelp = useCoarsePointer();

    // Stack tokens and their popover: `hovered` is the space whose stack the
    // pointer or focus is on, `stackOpen` pins the popover after a click on "+N",
    // and `popoverAt` anchors the card near that space.
    const [hovered, setHovered] = React.useState<SpaceId | null>(null);
    const [stackOpen, setStackOpen] = React.useState(false);
    // The hover card: the space under the mouse, where to hang the card in screen
    // pixels, and whether the reader pinned it with a press instead of hovering.
    // `infoOpen` is the touch entry, since a finger has no hover.
    const [hoverSpace, setHoverSpace] = React.useState<SpaceId | null>(null);
    /**
     * The same space as `hoverSpace`, readable between renders: a space's
     * `pointerleave` closure is from an earlier render, so comparing the state
     * value there answered about an older hover.
     */
    const hoverSpaceRef = React.useRef<SpaceId | null>(null);
    /**
     * Set while a card the reader dismissed stays dismissed.
     *
     * Unmounting the card under the pointer lets whatever is beneath it fire a
     * fresh `pointerenter`, sometimes on a different space, so the next card waits
     * for real pointer movement: a dismissal is never undone by its own close.
     */
    const dismissedRef = React.useRef(false);
    const dismissPointRef = React.useRef<{x: number; y: number} | null>(null);
    const [hoverAt, setHoverAt] = React.useState<{left: number; top: number} | null>(null);
    const [infoOpen, setInfoOpen] = React.useState(false);
    const [popoverAt, setPopoverAt] = React.useState<{left: number; top: number} | null>(null);
    const pointerInside = React.useRef(false);
    /** The pointer's last client point, so a dismissal can anchor to it. */
    const lastPointRef = React.useRef<{x: number; y: number} | null>(null);

    /** Write the view into the DOM without a React render (one write per frame). */
    const applyLive = React.useCallback((next: MapView) => {
      viewRef.current = next;
      const write = (pending: MapView) => {
        boardGroupRef.current?.setAttribute("transform", `translate(${pending.x} ${pending.y}) scale(${pending.k})`);
        svgRef.current?.setAttribute("data-k", pending.k.toFixed(2));
      };
      // Without rAF there is no frame to coalesce against; write through so a
      // gesture still moves.
      if (typeof requestAnimationFrame !== "function") {
        write(next);
        return;
      }
      pendingLive.current = next;
      if (liveFrame.current !== null) return;
      liveFrame.current = requestAnimationFrame(() => {
        liveFrame.current = null;
        const pending = pendingLive.current;
        pendingLive.current = null;
        if (pending !== null) write(pending);
      });
    }, []);

    /** Hand the live view to React (one commit), for discrete actions and gesture tails. */
    const commitView = React.useCallback((next: MapView) => {
      viewRef.current = next;
      setView(next);
    }, []);

    /** Flush any pending direct DOM write synchronously (used when a gesture ends). */
    const flushLive = React.useCallback(() => {
      const pending = pendingLive.current;
      pendingLive.current = null;
      if (liveFrame.current !== null) {
        if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(liveFrame.current);
        liveFrame.current = null;
      }
      if (pending === null) return;
      boardGroupRef.current?.setAttribute("transform", `translate(${pending.x} ${pending.y}) scale(${pending.k})`);
      svgRef.current?.setAttribute("data-k", pending.k.toFixed(2));
    }, []);

    /**
     * A gesture's throttled commit: the DOM is already current, this only lets
     * the view-dependent derivations catch up every `GESTURE_COMMIT_MS`.
     */
    const scheduleCommit = React.useCallback(() => {
      if (typeof setTimeout !== "function") return;
      if (commitTimer.current !== null) return;
      commitTimer.current = setTimeout(() => {
        commitTimer.current = null;
        setView(viewRef.current);
      }, GESTURE_COMMIT_MS);
    }, []);

    const cancelCommit = React.useCallback(() => {
      if (commitTimer.current === null) return;
      clearTimeout(commitTimer.current);
      commitTimer.current = null;
    }, []);

    // A pending frame/timer must not fire after unmount.
    React.useEffect(() => () => {
      cancelCommit();
      if (liveFrame.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(liveFrame.current);
        liveFrame.current = null;
      }
      pendingLive.current = null;
    }, [cancelCommit]);

    /**
     * A zoom step (wheel or pinch): live DOM write plus the throttled commit,
     * because the drawn layers depend on `view.k` (marker strokes from
     * `unitsPerPx`, label density, the detail tier) and must catch up.
     */
    const zoomView = React.useCallback((next: MapView) => {
      // A wheel notch at the zoom limits changes only `x/y`; that is a pan's
      // business, so it schedules nothing.
      const zoomChanged = next.k !== viewRef.current.k;
      applyLive(next);
      if (zoomChanged) scheduleCommit();
    }, [applyLive, scheduleCommit]);

    /**
     * A pan step: live DOM write only.  The pan does not change `view.k`, and
     * nothing rendered reads `view.x`/`view.y` except the transform itself (the
     * card anchor, and no card opens while a press is down), so a pan needs no
     * commit between the press and the release at all.
     */
    const panView = React.useCallback((next: MapView) => {
      applyLive(next);
    }, [applyLive]);

    // Whenever a render does happen, React rewrites the transform from `view`; if
    // the hand already moved the map further than the last commit, put the live
    // value back so an unrelated render (a resize, a decision arriving) cannot
    // snap the sheet under the finger.  This runs before paint (a layout effect),
    // so the stale frame is never shown, and is a no-op after a release, which
    // commits the live view first.
    React.useLayoutEffect(() => {
      const live = viewRef.current;
      if (live === view) return;
      boardGroupRef.current?.setAttribute("transform", `translate(${live.x} ${live.y}) scale(${live.k})`);
      svgRef.current?.setAttribute("data-k", live.k.toFixed(2));
    }, [view]);

    /** Every unit once, so a direct counter click can recover the ids behind it. */
    const allUnits = React.useMemo(() => Object.values(G.units ?? {}) as Unit[], [G.units]);
    /** The power whose counters answer a click, or null when direct picking is off. */
    const directPower = directMove?.power ?? null;
    const piece = usePieceDrag(G, directMove, locale);
    const trail = useMoveTrail(G);
    const unitIndex = React.useMemo(() => {
      const index = new Map<SpaceId, StackEntry[]>();
      for (const id of SPACE_IDS) {
        const stack = stackSummary(allUnits, id);
        if (stack.length > 0) index.set(id, stack);
      }
      return index;
    }, [allUnits]);

    const stackTotal = React.useCallback(
      (id: SpaceId) => (unitIndex.get(id) ?? []).reduce((sum, entry) => sum + entry.count, 0),
      [unitIndex],
    );
    const hoverStack = hovered !== null && stackTotal(hovered) > TOKEN_VISIBLE ? hovered : null;
    const stackPopoverFor = hoverStack ?? (stackOpen ? hovered ?? selected : null);

    /**
     * Which space the card describes, and whether the reader opened it.
     *
     * A mouse reads by pointing, so any space it is over gets the card (a space
     * with no counters is exactly what the old tooltip could not describe).  A
     * finger opens it from the "i" button or the `+N` marker.  A hover-opened card
     * never takes focus: the pointer would steal it from whatever was being typed.
     */
    const cardSpace: SpaceId | null = stackPopoverFor ?? hoverSpace ?? (infoOpen ? selected : null);
    const cardPressed = stackPopoverFor !== null || infoOpen;

    /** Screen point of a board point, reproducing the SVG's letterboxed fit. */
    const screenPoint = React.useCallback((x: number, y: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const fit = Math.min(rect.width / board.width, rect.height / board.height);
      const offsetX = (rect.width - board.width * fit) / 2;
      const offsetY = (rect.height - board.height * fit) / 2;
      return {
        left: offsetX + (x * view.k + view.x - board.x) * fit,
        top: offsetY + (y * view.k + view.y - board.y) * fit,
      };
    }, [view, board]);

    /**
     * Where to hang the card so it stays on the board.
     *
     * The wrapper clips (`overflow: hidden`), so a card past an edge lost its last
     * rows, close button included: it flips to the marker's left when the right has
     * no room and is pulled up off the bottom.  The box is the SVG's, the card's
     * real container (the legend bar below is not card space).
     */
    const CARD_WIDTH = 320;
    const CARD_HEIGHT = 300;
    const cardPoint = React.useCallback((x: number, y: number): {left: number; top: number} | null => {
      const point = screenPoint(x, y);
      const svg = svgRef.current;
      if (!point || !svg) return point ? {left: point.left + 16, top: point.top + 16} : null;
      const rect = svg.getBoundingClientRect();
      // `point` is measured from the card's containing block, the SVG element,
      // while the covered region is in client pixels; the difference is the
      // letterbox offset of the fitted viewBox.
      const room = Math.max(CARD_WIDTH + 16, coveredRight(svg, rect) - rect.left);
      const left = point.left + 16 + CARD_WIDTH <= room
        ? point.left + 16
        : Math.max(8, Math.min(point.left - 16 - CARD_WIDTH, room - CARD_WIDTH));
      const top = Math.min(point.top + 16, Math.max(8, rect.height - CARD_HEIGHT));
      return {left: Math.max(8, left), top};
    }, [screenPoint]);

    /**
     * The pointer arrived at a space: name it and hang the card off it, beside the
     * counter being pointed at rather than at a fixed spot.
     */
    const hoverSpaceAt = React.useCallback((id: SpaceId) => {
      setHovered(id);
      if (dismissedRef.current) return;
      hoverSpaceRef.current = id;
      setHoverSpace(id);
      const space = SPACES[id];
      setHoverAt(space ? cardPoint(space.x, space.y) : null);
    }, [cardPoint]);

    const openStackAt = React.useCallback((id: SpaceId) => {
      const space = SPACES[id];
      setHovered(id);
      setStackOpen(true);
      setInfoOpen(false);
      const point = space ? cardPoint(space.x, space.y) : null;
      if (point) setPopoverAt(point);
    }, [cardPoint]);

    /** The card target for a space: the `+N` marker's point wins, then the hover's. */
    const cardAnchor = stackPopoverFor !== null
      ? popoverAt ?? hoverAt
      : hoverSpace !== null
        ? hoverAt
        : (selected !== null && infoOpen ? cardPoint(SPACES[selected].x, SPACES[selected].y) : null);

    /** Apply a framing request against a measured viewport. */
    const applyFrame = React.useCallback((request: MapFrameRequest, viewport: {width: number; height: number}) => {
      if (request.kind === "fit") return commitView({k: MIN_ZOOM, x: 0, y: 0});
      if (request.kind === "capital") {
        const pioneer = request.space ?? homeCapital;
        if (!pioneer) return commitView({k: MIN_ZOOM, x: 0, y: 0});
        const space = SPACES[pioneer];
        // A capital is framed by its theatre, not by a fixed zoom: the view has
        // to hold its neighbours (where the fighting starts) and little else.
        if (space) commitView(viewForTheatre(theatreOf(space), board, viewport));
        return;
      }
      const theatre: Theatre | undefined = request.theatre ? theatreById(request.theatre) : undefined;
      commitView(theatre ? viewForTheatre(theatre, board, viewport) : {k: MIN_ZOOM, x: 0, y: 0});
    }, [homeCapital, board, commitView]);

    // Track the element's rendered size: hit radii and label density depend on
    // how many pixels a board unit actually occupies.
    React.useEffect(() => {
      const node = svgRef.current;
      if (!node || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver((entries) => {
        const box = entries[0]?.contentRect;
        if (box && box.width > 0 && box.height > 0) {
          setSize({width: box.width, height: box.height});
          setMeasured(true);
        }
      });
      observer.observe(node);
      return () => observer.disconnect();
    }, []);

    // Markers whose printed radius would overlap a neighbour are shrunk to just
    // under half the gap (South Africa and Rhodesia are 8 screen pixels apart at fit
    // zoom on a phone).  `shrinkMarkers` depends only on which spaces are on the
    // map, which is fixed for a match, so the memo key is a membership signature
    // rather than `G.spaces`: the O(n^2) radius pass must not rerun on every move.
    const spaceSignature = React.useMemo(
      () => SPACE_IDS.filter((id) => G.spaces[id]).join(","),
      [G.spaces],
    );
    const markerRadii = React.useMemo(() => {
      const points: MarkerPoint[] = SPACE_IDS.flatMap((id) => {
        const space = SPACES[id];
        if (!space || !G.spaces[id]) return [];
        return [{id, x: space.x, y: space.y, radius: markerRadius(id)}];
      });
      return shrinkMarkers(points);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spaceSignature]);

    const radiusOf = React.useCallback(
      (id: SpaceId) => markerRadii.get(id) ?? markerRadius(id),
      [markerRadii],
    );
    const styleOf = React.useMemo(() => {
      const map = new Map<SpaceId, NonNullable<MapTargetStyle>>();
      for (const target of targets) map.set(target.id, target.style);
      return map;
    }, [targets]);
    const highlight = styleOf;
    const unitsPerPx = unitsPerPixel(size, board, view.k);
    const detail = markerTier(74 / unitsPerPx);
    const counterIndex = React.useMemo(() => {
      const index = new Map<SpaceId, PlacedCounter[]>();
      for (const id of SPACE_IDS) {
        if (!G.spaces[id] || (detail === "dot" && selected !== id && !highlight.has(id))) continue;
        const counters = spaceCounters(SPACES[id], G.spaces[id], radiusOf(id), locale, {
          allyMarker: allyMarkerHere(G, id),
        });
        if (counters.length) index.set(id, counters);
      }
      return index;
    }, [G, G.spaces, detail, selected, highlight, radiusOf, locale]);
    const mapCounters = React.useMemo(() => [...counterIndex.values()].flat(), [counterIndex]);

    // The first frame waits for a *real* measurement: the panel is the 960x600
    // guess until the observer reports, and framing against it centres the capital
    // wrong on a phone.  Later size changes must NOT re-frame — the shell around
    // the map changes height constantly (browser chrome, dock, rail) and that threw
    // away the player's zoom and pan.  The view is in board units, so it stays
    // correct at any pixel size.  A different seat's capital is still a reason to
    // re-frame: the board opens on the player's own capital.
    React.useEffect(() => {
      if (!measured) return;
      const first = !framed.current;
      if (!first && framedCapital.current === homeCapital) return;
      framed.current = true;
      framedCapital.current = homeCapital;
      // A framing request that arrived before the map had a size wins over the
      // capital fallback; otherwise open on the player's own capital.
      applyFrame(frame ?? {kind: "capital", space: homeCapital ?? undefined, nonce: 0}, size);
    }, [measured, size, homeCapital, applyFrame, frame]);

    // Explicit requests (a chip, the "fit" button) re-apply when the request
    // changes.  `size` is deliberately absent: including it re-framed the map
    // under the player's fingers.
    React.useEffect(() => {
      if (!frame) return;
      applyFrame(frame, size);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [frame, applyFrame]);

    React.useEffect(() => {
      if (!focus) return;
      commitView(centreOn({x: focus.x, y: focus.y}, focus.k ?? 3.2, board));
    }, [focus, board, commitView]);

    // The pinned card describes the space it was opened on.  Selecting another
    // space must not leave it standing over the previous one's record.
    React.useEffect(() => {
      setInfoOpen(false);
      setStackOpen(false);
    }, [selected]);

    const label = React.useCallback(
      (id: SpaceId) => (locale === "zh_CN" ? SPACES[id].nameZh : SPACES[id].name),
      [locale],
    );

    // Zoom with the wheel.  React attaches wheel listeners passively at the root,
    // so `preventDefault` there is ignored and the page scrolls instead.
    React.useEffect(() => {
      const node = svgRef.current;
      if (!node) return;
      const onWheel = (event: WheelEvent) => {
        event.preventDefault();
        const rect = node.getBoundingClientRect();
        // The anchor is resolved against the live view: consecutive wheel events
        // inside one frame each zoom from where the last one left the map, not
        // from a render that has not happened yet.
        const current = viewRef.current;
        const anchor = toBoardPoint({x: event.clientX, y: event.clientY}, rect, board, current);
        zoomView(zoomAt(current, event.deltaY < 0 ? 1.2 : 1 / 1.2, anchor, board));
      };
      node.addEventListener("wheel", onWheel, {passive: false});
      return () => node.removeEventListener("wheel", onWheel);
    }, [board, zoomView]);

    const zoom = (factor: number, anchor = {x: board.x + board.width / 2, y: board.y + board.height / 2}) =>
      commitView(zoomAt(viewRef.current, factor, anchor, board));

    /** The space under a screen point, or null.  One rule for click, right-click and long-press. */
    const hitSpaceAt = (clientX: number, clientY: number): SpaceId | null => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return null;
      // Read the live view, not the render's copy: a wheel zoom or a pan may be
      // one commit ahead of the DOM, and a click right after it must still aim
      // at the marker under the pointer.
      const live = viewRef.current;
      const point = toBoardPoint({x: clientX, y: clientY}, rect, board, live);
      const counterSpace = counterAt(point, mapCounters);
      if (counterSpace !== undefined) return counterSpace;
      const radius = hitRadiusUnits(size, board, live.k, coarse.current);
      const candidates = SPACE_IDS.filter((id) => G.spaces[id]).map((id) => ({
        id,
        x: SPACES[id].x,
        y: SPACES[id].y,
        // A legal target wins a tie against a neighbour the player cannot use.
        weight: highlight.has(id) ? radius * 0.25 : 0,
      }));
      const hit = nearestCandidate(point, candidates, radius);
      return hit ? (hit.id as SpaceId) : null;
    };
    // The hit test reads the live view and highlight set; the pointer handlers run
    // between renders, so read them through a ref rather than a stale closure.
    const hitSpaceAtRef = React.useRef(hitSpaceAt);
    hitSpaceAtRef.current = hitSpaceAt;

    /**
     * Long-press opens the same popover as a right-click: one finger only, and a
     * pan (`DRAG_THRESHOLD_PX`), a pinch or a synthetic `contextmenu` cancels it so
     * the gesture never fights the pan/zoom the map owns.
     */
    const longPress = React.useRef<{timer: ReturnType<typeof setTimeout>; x: number; y: number} | null>(null);
    const cancelLongPress = React.useCallback(() => {
      const pending = longPress.current;
      if (pending === null) return;
      clearTimeout(pending.timer);
      longPress.current = null;
    }, []);
    React.useEffect(() => cancelLongPress, [cancelLongPress]);

    const requestActionsAt = React.useCallback((id: SpaceId, clientX: number, clientY: number) => {
      onContextRequest?.(id, {clientX, clientY});
    }, [onContextRequest]);

    const onPointerDown = (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      // A press on the board is the start of a pan or a click: the hover card
      // must not hang over the space the player is about to act on.
      hoverSpaceRef.current = null;
      setHoverSpace(null);
      setHoverAt(null);
      // While a finger/mouse is down, entering a space must not open a card: a
      // pan crosses many markers and each `pointerenter` was a render plus a
      // forced layout (the card's `coveredRight` probe).
      gesture.current = true;
      coarse.current = event.pointerType === "touch" || event.pointerType === "pen";
      pointers.current.set(event.pointerId, {x: event.clientX, y: event.clientY});
      if (pointers.current.size === 1) {
        press.current = {x: event.clientX, y: event.clientY, moved: false};
        setDragging(true);
        // A mouse already has a right-click; the finger is what needs this.
        if (event.pointerType !== "mouse" && onContextRequest !== undefined) {
          cancelLongPress();
          const x = event.clientX;
          const y = event.clientY;
          longPress.current = {
            x,
            y,
            timer: setTimeout(() => {
              longPress.current = null;
              const id = hitSpaceAtRef.current(x, y);
              if (id === null) return;
              // The trailing click must not also select (nor cancel targeting).
              if (press.current) press.current.moved = true;
              requestActionsAt(id, x, y);
            }, LONG_PRESS_MS),
          };
        }
      } else {
        // A second finger starts a pinch, never a click or a long-press.
        cancelLongPress();
        if (press.current) press.current.moved = true;
      }
    };

    const onPointerMove = (event: React.PointerEvent) => {
      lastPointRef.current = {x: event.clientX, y: event.clientY};
      // Real travel is what ends a dismissal: the pointer must go somewhere
      // new before another card may open.
      const dismissedAt = dismissPointRef.current;
      if (dismissedAt !== null &&
        Math.abs(event.clientX - dismissedAt.x) + Math.abs(event.clientY - dismissedAt.y) >= DRAG_THRESHOLD_PX) {
        dismissedRef.current = false;
        dismissPointRef.current = null;
      }
      const previous = pointers.current.get(event.pointerId);
      // Any real travel (or a second finger) turns the press into a pan: the
      // long-press must stand down before it fires.
      const pendingPress = longPress.current;
      if (pendingPress !== null &&
        (pointers.current.size > 1 ||
          Math.abs(event.clientX - pendingPress.x) + Math.abs(event.clientY - pendingPress.y) >= DRAG_THRESHOLD_PX)) {
        cancelLongPress();
      }
      if (!previous) return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const current = {x: event.clientX, y: event.clientY};

      const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId);
      if (other) {
        // Pinch: scale about the midpoint of the two fingers.  The anchor is
        // resolved against the live view: two fingers report separately, so
        // each step must build on the zoom the last step reached.
        const [, second] = other;
        const before = Math.hypot(previous.x - second.x, previous.y - second.y);
        const after = Math.hypot(current.x - second.x, current.y - second.y);
        if (before > 0 && after > 0) {
          const midX = (previous.x + second.x) / 2;
          const midY = (previous.y + second.y) / 2;
          const ratio = after / before;
          const live = viewRef.current;
          zoomView(zoomAt(live, ratio, toBoardPoint({x: midX, y: midY}, rect, board, live), board));
        }
        pointers.current.set(event.pointerId, current);
        return;
      }

      const started = press.current;
      if (!started) return;
      const travel = Math.abs(current.x - started.x) + Math.abs(current.y - started.y);
      if (!started.moved && travel < DRAG_THRESHOLD_PX) {
        // Still a click candidate, but keep the recorded point current so the first
        // drag step past the threshold moves by one gesture step, not the whole
        // travel so far.
        pointers.current.set(event.pointerId, current);
        return;
      }
      started.moved = true;
      const fit = Math.min(rect.width / board.width, rect.height / board.height);
      // Pan by the step since the last move, against the view *now*: a pinch
      // changes the zoom mid-press, and dragging from a pointerdown-captured view
      // would undo it, so the finger left behind must pan what was just zoomed.
      panView(panBy(viewRef.current, current.x - previous.x, current.y - previous.y, fit, board));
      pointers.current.set(event.pointerId, current);
    };

    const endPress = (event: React.PointerEvent) => {
      cancelLongPress();
      pointers.current.delete(event.pointerId);
      if (pointers.current.size === 0) {
        gesture.current = false;
        // The DOM already shows the final frame: flush the coalesced write, then
        // hand the view to React once (which also re-renders the shot's
        // `dragging` class off), so nothing snaps back.
        flushLive();
        cancelCommit();
        setView(viewRef.current);
        setDragging(false);
        // Keep the press record until the click fires so a pointerup after a
        // drag does not turn into a selection.
        const started = press.current;
        if (started) setTimeout(() => { if (press.current === started) press.current = null; }, 0);
      } else if (press.current) {
        // The pinch is over but one finger is still down: it continues as a drag
        // from its current point and stays a drag, so lifting it selects nothing.
        const survivor = pointers.current.get([...pointers.current.keys()][0]);
        if (survivor) {
          press.current = {x: survivor.x, y: survivor.y, moved: true};
        }
      }
    };

    const onClick = (event: React.MouseEvent) => {
      const started = press.current;
      if (started?.moved) return;
      press.current = null;
      cancelLongPress();
      const id = hitSpaceAt(event.clientX, event.clientY);
      if (id !== null) onSelect(id);
    };

    /**
     * Right-click: the same popover as a long-press, for a mouse.  The browser menu
     * is always suppressed (the map is an application surface); a right-click on
     * empty sea does nothing.
     */
    const onContextMenu = (event: React.MouseEvent) => {
      event.preventDefault();
      if (onContextRequest === undefined) return;
      cancelLongPress();
      press.current = null;
      const id = hitSpaceAt(event.clientX, event.clientY);
      if (id !== null) requestActionsAt(id, event.clientX, event.clientY);
    };

    // Keyboard: the legal targets form one roving group.  Arrows move focus and
    // Enter activates the focused target exactly as a click would (same `onSelect`).
    const targetIds = React.useMemo(() => targets.map((target) => target.id), [targets]);
    const [kbFocus, setKbFocus] = React.useState<SpaceId | null>(null);
    const focusedTarget = emphasis ?? (kbFocus !== null && styleOf.has(kbFocus) ? kbFocus : null);
    const moveKb = (delta: number, absolute?: number) => {
      if (targetIds.length === 0) return;
      const index = focusedTarget === null ? -1 : targetIds.indexOf(focusedTarget);
      const nextIndex = absolute !== undefined
        ? absolute
        : index < 0 ? (delta > 0 ? 0 : targetIds.length - 1) : (index + delta + targetIds.length) % targetIds.length;
      const next = targetIds[nextIndex];
      if (next === undefined) return;
      setKbFocus(next);
      onFocusTarget?.(next);
      const space = SPACES[next];
      if (space) commitView(centreOn({x: space.x, y: space.y}, viewRef.current.k, board));
      window.setTimeout(() => svgRef.current?.focus(), 0);
    };
    const onMapKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
      if (targetIds.length === 0) return;
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
          event.preventDefault();
          moveKb(1);
          return;
        case "ArrowLeft":
        case "ArrowUp":
          event.preventDefault();
          moveKb(-1);
          return;
        case "Home":
          event.preventDefault();
          moveKb(0, 0);
          return;
        case "End":
          event.preventDefault();
          moveKb(0, targetIds.length - 1);
          return;
        case "Enter":
        case " ":
          if (focusedTarget !== null) {
            event.preventDefault();
            onSelect(focusedTarget);
          }
          return;
        default:
          return;
      }
    };

    const labelSize = LABEL_PX * unitsPerPx;
    // The board's detail level, from a typical land marker.  It must be decided in
    // *screen pixels*: the same zoom is comfortable on a desktop and four pixels
    // wide on a phone, where outline, token and anchor are indistinguishable noise.
    const showNetwork = detail === "full";

    // Printed regional shading: the board hatches its flashpoint theatres and
    // colours them by the alliance that contests them; the hull of each region's
    // member spaces gives the same shape from game data.
    const flashpoints = React.useMemo(() => flashpointHulls(80), []);

    const labels = React.useMemo(() => {
      // Names are noise when all 145 show, so they are revealed in layers:
      // occupied spaces and capitals first, the rest as the player zooms in.
      const showAll = detail === "full";
      const showOccupied = detail !== "dot";
      const requests = SPACE_IDS.flatMap((id) => {
        const space = SPACES[id];
        const state = G.spaces[id];
        if (!space || !state) return [];
        const isSelected = selected === id;
        const isHighlighted = highlight.has(id);
        const wanted =
          isSelected || isHighlighted || showAll ||
          (showOccupied && (space.type === "capital" || space.type === "subcapital" || state.units.length > 0));
        if (!wanted) return [];
        return [{
          id,
          x: space.x,
          y: space.y + radiusOf(id) + labelSize * 1.6,
          text: label(id),
          priority:
            isSelected ? 1000 :
              isHighlighted ? 900 :
                state.units.length > 0 ? 600 :
                  space.type === "capital" || space.type === "subcapital" ? 400 : 100,
        }];
      });
      const always = new Set<string>([...highlight.keys(), ...(selected ? [selected] : [])]);
      // Treat each printed marker as an obstacle: a name placed across a
      // neighbour's counter is unreadable even when names do not touch, which is
      // what makes the dense Low Countries legible.
      const obstacles = SPACE_IDS.flatMap((id) => {
        const space = SPACES[id];
        if (!space || !G.spaces[id]) return [];
        const r = radiusOf(id) * 0.85;
        return [{id, x: space.x - r, y: space.y - r, width: r * 2, height: r * 2}];
      });
      for (const {space, x, y, size} of mapCounters) {
        obstacles.push({id: space, x: x - size / 2, y: y - size / 2, width: size, height: size});
      }
      // Cap the number of names by zoom: every label at fit zoom is a wall of
      // text, while at 3x the board reads like the printed map.
      const limit = Math.round(14 * Math.pow(view.k, 1.6));
      return new Set(placeLabels(requests, labelSize, {always, limit, obstacles}));
    }, [G.spaces, selected, highlight, label, labelSize, view.k, detail, mapCounters, radiusOf]);

    // The whole printed network is drawn, not only the selected space's links:
    // reading the frontiers is how a player plans a move, and the dashed red sea
    // routes are the only cue for which neighbours a fleet can reach.  The
    // selected space's links are redrawn on top, brighter, out of the 340 lines.
    const connectionLayer = React.useMemo(() => {
      const draw = (c: ConnectionDef, key: string, emphasis: number) => {
        const a = SPACES[c.a];
        const b = SPACES[c.b];
        if (!a || !b) return null;
        // Stop at the marker edge, like the printed board: a line under a counter
        // reads as a smudge on the counter.
        const trimmed = trimSegment(a, b, radiusOf(c.a) + unitsPerPx, radiusOf(c.b) + unitsPerPx);
        if (!trimmed) return null;
        const style = CONNECTION_STYLE[c.type];
        return (
          <line key={key} x1={trimmed.x1} y1={trimmed.y1} x2={trimmed.x2} y2={trimmed.y2}
            stroke={style.stroke} strokeWidth={connectionWidth(style, unitsPerPx) * emphasis}
            strokeDasharray={connectionDash(style, unitsPerPx)}
            strokeLinecap="butt" strokeDashoffset={0} opacity={emphasis > 1 ? 1 : 0.88} pointerEvents="none"/>
        );
      };
      // 340 frontier lines on a phone are a grey smudge, so the printed network only
      // appears once the board is large enough to read it; the selected space's own
      // links are drawn at every level.
      const land = showNetwork ? CONNECTIONS
        .filter((c) => c.type !== "sea")
        .map((c) => draw(c, `${c.a}-${c.b}`, 1)) : [];
      // Sea routes are lighter and masked to water: a route crossing a continent
      // would read as a land frontier.
      const sea = showNetwork ? CONNECTIONS
        .filter((c) => c.type === "sea")
        .map((c) => {
          const line = draw(c, `sea-${c.a}-${c.b}`, 1);
          return line === null ? null : React.cloneElement(line, {opacity: 0.55});
        }) : [];
      const focused: React.ReactNode[] = [];
      if (selected) {
        for (const c of connectionsOf(selected)) {
          const other = c.a === selected ? c.b : c.a;
          const line = draw({...c, a: selected, b: other}, `focus-${other}`, 1.9);
          if (line !== null) focused.push(React.cloneElement(line, {opacity: 1}));
        }
      }
      return {land, sea, focused};
    }, [selected, unitsPerPx, showNetwork, radiusOf]);

    return (
      <div className="ie-map-wrap"
        onPointerEnter={() => { pointerInside.current = true; }}
        onPointerLeave={() => {
          // Leaving the board closes a hover-opened stack and the hover card;
          // Escape closes a pinned one (the popover owns that listener).
          pointerInside.current = false;
          dismissedRef.current = false;
          dismissPointRef.current = null;
          setHovered(null);
          hoverSpaceRef.current = null;
          setHoverSpace(null);
          setHoverAt(null);
          setStackOpen(false);
        }}>
        {piece.ghost}
        <div className="ie-map-controls">
          <button aria-label={t.zoomIn} title={t.zoomIn} onClick={() => zoom(1.3)}>+</button>
          <button aria-label={t.zoomOut} title={t.zoomOut} onClick={() => zoom(1 / 1.3)}>−</button>
          <button aria-label={t.resetZoom} title={t.resetZoom}
            onClick={() => commitView({k: MIN_ZOOM, x: 0, y: 0})}>⟲</button>
          {layerToggle}
          {highlight.size > 0 && (
            <button
              aria-label={t.mapTargets}
              title={t.mapTargets}
              data-testid="ie-map-fit-targets"
              onClick={() => commitView(viewForPoints(
                [...highlight.keys()].map((id) => ({x: SPACES[id].x, y: SPACES[id].y})),
                board, size,
              ))}
            >◎</button>
          )}
          {selected && (
            <button
              aria-label={t.mapFocus}
              title={t.mapFocus}
              data-testid="ie-map-focus-selected"
              onClick={() => commitView(centreOn({x: SPACES[selected].x, y: SPACES[selected].y}, Math.max(viewRef.current.k, 2.6), board))}
            ><Icon name="crosshair" size={16}/></button>
          )}
        </div>
        <svg
          ref={svgRef}
          className={`ie-map ${dragging ? "dragging" : ""}`}
          viewBox={`${board.x} ${board.y} ${board.width} ${board.height}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPress}
          onPointerCancel={endPress}
          onPointerLeave={endPress}
          onClick={onClick}
          onContextMenu={onContextMenu}
          onKeyDown={onMapKeyDown}
          // The legal targets are the only focus stop: Tab reaches the map once,
          // and the arrows then walk the rings.
          tabIndex={targetIds.length > 0 ? 0 : -1}
          aria-describedby="ie-map-legend"
          data-testid="ie-map"
          data-k={view.k.toFixed(2)}
          data-detail={detail}
          data-targets={targetIds.join(",")}
          data-focused-target={focusedTarget ?? undefined}
          role="application"
          aria-label={t.map}
        >
          <defs>
            <linearGradient id="ie-sea" gradientUnits="userSpaceOnUse"
              x1={PAPER.x} y1={PAPER.y} x2={PAPER.x + PAPER.width * 0.3} y2={PAPER.y + PAPER.height}>
              <stop offset="0%" stopColor="#bcd2cf"/>
              <stop offset="52%" stopColor="#a2c0c0"/>
              <stop offset="100%" stopColor="#87adb4"/>
            </linearGradient>
            {/* Flashpoint hatching, as printed: a warm diagonal wash over the
                contested theatres.  Pattern units are board units, so the stripes
                keep the printed density as the player zooms. */}
            <pattern id="ie-hachure" width="104" height="104" patternUnits="userSpaceOnUse"
              patternTransform="rotate(34)">
              <rect width="104" height="104" fill="#c98f78" opacity="0.18"/>
              <line x1="0" y1="0" x2="0" y2="104" stroke="#9c4a34" strokeWidth="11" opacity="0.57"/>
            </pattern>
            {/* A light printed graticule, as on the sheet: texture at zoom without
                competing with the counters. */}
            <pattern id="ie-grid" width="590" height="500" patternUnits="userSpaceOnUse">
              <path d="M590,0 H0 V500" fill="none" stroke="#3c7170" strokeWidth="1.8" opacity="0.13"/>
            </pattern>
            <clipPath id="ie-clip-main">
              <rect {...toRect(background.regions.find((r) => r.id === "main")?.box)}/>
            </clipPath>
            {/* Regional shading is clipped to the traced land, so a theatre hull
                never washes over the sea between its member spaces. */}
            <clipPath id="ie-clip-land">
              <path d={background.regions.find((r) => r.id === "main")?.d ?? ""}/>
            </clipPath>
            {/* Sea routes are printed over water only.  Masking them with the traced
                land silhouette keeps a long route from cutting across a continent. */}
            <mask id="ie-water" maskUnits="userSpaceOnUse"
              x={PAPER.x} y={PAPER.y} width={PAPER.width} height={PAPER.height}>
              <rect {...toRect(background.paper)} fill="white"/>
              {background.regions.map((region) => (
                <path key={region.id} d={region.d} fill="black"/>
              ))}
            </mask>
            {background.regions.filter((r) => r.id !== "main").map((region) => (
              <clipPath key={region.id} id={`ie-clip-${region.id}`}>
                <rect {...toRect(region.box)}/>
              </clipPath>
            ))}
          </defs>

          <g ref={boardGroupRef} transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {/* One board: the Great War is fought on the same printed map (its
                sideboard is a reference chart), so there is no separate JPG tab. */}
            {(
              <>
                {/* Paper and sea, then the traced coastline of each printed panel. */}
                <rect {...toRect(background.paper)} fill="#efe6d2"/>
                <rect {...toRect(background.paper)} fill="url(#ie-grid)"/>
                {background.regions.map((region) => (
                  <g key={region.id} clipPath={`url(#ie-clip-${region.id})`}>
                    <rect {...toRect(region.box)} fill="url(#ie-sea)"/>
                    <path d={region.d} fill="#ebdfc6" fillRule="evenodd"/>
                    {/* Flashpoint theatres: the shading is what tells a player
                        which regions are worth contesting. */}
                    {region.id === "main" && (
                      <g pointerEvents="none" clipPath="url(#ie-clip-land)">
                        {flashpoints.map((point) => (
                          <path key={point.id} d={point.d} fill="url(#ie-hachure)"/>
                        ))}
                      </g>
                    )}
                    <path d={region.d} fill="none" stroke="#9f8e73" strokeWidth={unitsPerPx * 1.1}
                      fillRule="evenodd" pointerEvents="none"/>
                  </g>
                ))}
                {/* Printed continent names: they orient the eye far faster than
                    the coastlines alone at fit zoom. They are paper text, so they
                    take `--ie-ink-muted` (5.30:1 on paper) — the old #a5926f at
                    0.64 alpha composited to 1.65:1 on the land fill and was
                    unreadable (UI.md §3, rule 4). The lettering stays
                    decorative: no opacity, since any alpha rides the contrast down. */}
                <g pointerEvents="none" fill="var(--ie-ink-muted)"
                  fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic" letterSpacing="0.35em">
                  {CONTINENTS.map((continent) => (
                    <text key={continent.name} x={continent.x} y={continent.y}
                      textAnchor="middle" fontSize={continent.size} transform={`rotate(${continent.rotate} ${continent.x} ${continent.y})`}>
                      {locale === "zh_CN" ? continent.nameZh : continent.name}
                    </text>
                  ))}
                </g>
                <rect {...toRect(background.paper)} fill="none" stroke="#b9a786" strokeWidth={unitsPerPx * 2.2}/>
              </>
            )}

            {(
              <>
                <g mask="url(#ie-water)">{connectionLayer.sea}</g>
                {connectionLayer.land}
                {connectionLayer.focused}
              </>
            )}

            {SPACE_IDS.map((id) => {
              const space = SPACES[id];
              const state = G.spaces[id];
              if (!state) return null;
              const r = radiusOf(id);
              const fill = colorFor(state.control);
              const targetStyle = styleOf.get(id);
              const isHighlighted = targetStyle !== undefined;
              const isSelected = selected === id;
              const ring = targetStyle === undefined ? null : TARGET_RING[targetStyle];
              const stroke = ring !== null ? ring.stroke : isSelected ? "#fff4cf" : darkFor(state.control);
              const strokeWidth = (isHighlighted || isSelected ? 16 : 8) * Math.max(0.5, unitsPerPx * 0.6);
              const units = state.units.length;
              // Naval boxes are wide: their counters fan from the corner of the
              // printed box, the others from the lower-left corner of the marker,
              // clear of the space's name underneath.
              const tokenEntries = unitIndex.get(id) ?? [];
              // Tokens are in board units, so their on-screen size grows with zoom.  At
              // 34 px they covered their neighbours' names at fit zoom; 24 px keeps a
              // readable counter and still leaves the labels and space name visible.
              const tokenPx = isNavalBox(id) ? 30 : space.type === "territory" ? 24 : 26;
              const tokenStack = tokenEntries.length === 0 ? null : {
                visible: tokenEntries.slice(0, TOKEN_VISIBLE),
                extra: Math.max(0, tokenEntries.length - TOKEN_VISIBLE),
              };
              const origin = isNavalBox(id)
                ? {x: -r * 0.55, y: 0}
                : {x: -r * 0.72, y: r * 0.72};
              const minority = largeFlagName(space, state.control);
              const small = smallFlagName(space, state.control);
              // The sheet prints a small control strip on a major power's own
              // counter; on the interactive board the larger flag is the cue a
              // player reads, so fall back to it when no minority flag is printed.
              const large = minority ?? small;
              const flagPx = r * unitsPerPx;
              const showFlags = detail !== "dot" && flagPx >= 8 && !isNavalBox(id);
              const showLarge = showFlags && large !== null;
              return (
                <g key={id} transform={`translate(${space.x} ${space.y})`}
                  data-testid={`ie-space-${id}`} className="ie-space-hit"
                  // The card follows the mouse.  Touch is excluded on purpose: a
                  // finger's "leave" never arrives, so the press paths own the card.
                  onPointerEnter={(event) => {
                    // Mouse and pen hover; a finger cannot.  (Checked against "touch"
                    // rather than for "mouse": some engines report an empty type on a
                    // synthesised SVG pointer.)
                    if (event.pointerType === "touch") return;
                    // A pan crosses many markers; the card is for pointing, not for
                    // dragging, so nothing opens until the press ends.
                    if (gesture.current) return;
                    hoverSpaceAt(id);
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "touch") return;
                    if (!pointerInside.current || stackOpen) return;
                    // Only the space the card is showing may clear it: a neighbour's
                    // leave must not blank the card that just appeared.  The answer
                    // comes from the live ref, since this closure can be one hover
                    // behind.
                    if (hoverSpaceRef.current !== id) return;
                    hoverSpaceRef.current = null;
                    setHoverSpace(null);
                    setHoverAt(null);
                  }}
                >
                  {ring !== null && <TargetRing ring={ring} r={r} u={unitsPerPx}
                    focused={focusedTarget === id} pending={targetStyle === "pending"}/>}
                  {detail === "dot" ? (
                    // A marker a few pixels across is a coloured dot: an outline at
                    // that size is invisible, so the control colour carries it.
                    <circle r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth}/>
                  ) : isNavalBox(id) ? (
                    <NavalPlateMarker r={r} label={label(id)}/>
                  ) : (
                    <>
                      {/* The printed counter is a paper edge under a coloured face.
                          Drawing the outline twice is cheaper than a second stroke
                          and keeps the star/triangle/circle exact at every zoom. */}
                      <g fill="#f8f1df" stroke={darkFor(state.control)}
                        strokeWidth={strokeWidth * 1.15} strokeLinejoin="round">
                        <MarkerShape type={space.type} r={r + 5}/>
                      </g>
                      <g fill={fill} stroke={darkFor(state.control)}
                        strokeWidth={strokeWidth * 0.42} strokeLinejoin="round">
                        <MarkerShape type={space.type} r={r}/>
                      </g>
                    </>
                  )}
                  {showLarge && large !== null && (
                    <Flag name={large} x={-r * 0.45} y={-r * 0.3} w={r * 1.08} h={r * 0.68} rotate={-7}/>
                  )}
                  {showFlags && small !== null && !(large === small && showLarge) && (
                    <Flag name={small} x={r * 0.28} y={r * 0.35} w={r * 0.56} h={r * 0.34} rotate={-6}/>
                  )}

                  {/* A port prints an anchor on the board: the cue for "a fleet can
                      reach here" without drawing a red line for each of the 120
                      routes. */}
                  {detail === "full" && space.ports && space.ports.length > 0 && (
                    <g transform={`translate(${-r * 1.25} ${-r * 0.9})`} opacity={0.85}>
                      <Anchor size={unitsPerPx * 8}/>
                    </g>
                  )}
                  {counterIndex.get(id)?.map((counter) => (
                    <SpaceChit key={counter.kind} counter={counter} locale={locale} formed={auFormedForState(G)}/>
                  ))}
                  {detail === "full" && state.trench && <text x={-r} y={-r - unitsPerPx * 6} fontSize={unitsPerPx * 13} fill="#8a6a2a">▦</text>}
                  {(detail === "full" || isSelected || isHighlighted ||
                    (directPower !== null && tokenEntries.some((entry) => entry.power === directPower))) && tokenStack && (
                    // Counter layer: the top of the stack as printed tokens, a "+N"
                    // marker for the rest, and a hover ring on the group.  A click is
                    // the space's own click (the SVG hit test), so the tokens need no
                    // handler of their own.
                    <g className="ie-map-tokens" data-testid={`ie-tokens-${id}`}
                      data-count={units}
                      data-extra={tokenStack.extra}
                      onPointerEnter={() => { if (!pointerInside.current || gesture.current) return; setHovered(id); }}
                      onPointerLeave={() => { if (!stackOpen) setHovered(null); }}
                      onFocus={() => setHovered(id)}
                      onBlur={() => { if (!stackOpen) setHovered(null); }}>
                      {hovered === id && (
                        <circle className="ie-map-hover-ring" r={r + unitsPerPx * 8} fill="none"
                          strokeWidth={unitsPerPx * 2.4} pointerEvents="none"/>
                      )}
                      {tokenStack.visible.map((entry, slot) => {
                        const box = unitsPerPx * tokenPx;
                        const step = box * 0.9;
                        // Direct mode: this counter's own units.  The printed token stays
                        // decorative; a transparent hit box on the group makes the whole
                        // counter clickable without changing the shared token/CSS semantics.
                        const entryUnits = directPower !== null && entry.power === directPower
                          ? unitsOfEntry(allUnits, id, entry)
                          : [];
                        const first = entryUnits.length > 0 ? G.units[entryUnits[0]] : undefined;
                        const spoken = first !== undefined ? unitLabel(first, t, locale) : entry.kind;
                        const tokenHit = entryUnits.length === 0 ? {} : {
                          role: "button" as const,
                          tabIndex: 0,
                          "data-unit-ids": entryUnits.join(","),
                          onPointerDown: (event: React.PointerEvent<SVGGElement>) => {
                            if (svgRef.current && piece.press(event, id, entryUnits, svgRef.current, (left, top) => hitSpaceAtRef.current(left, top))) {
                              press.current = {x: event.clientX, y: event.clientY, moved: true};
                            }
                          },
                          "aria-label": bi(locale, `Select ${spoken}`, `选择${spoken}`),
                          onClick: (event: React.MouseEvent<SVGGElement>) => {
                            // A pan that happened to start on the counter is not a pick.
                            event.stopPropagation();
                            if (press.current?.moved) return;
                            press.current = null;
                            directMove?.onPick(id, entryUnits);
                          },
                          onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            event.stopPropagation();
                            directMove?.onPick(id, entryUnits);
                          },
                        };
                        return (
                          <g key={`${entry.power}-${entry.kind}-${entry.reduced ? "r" : "f"}-${entry.variant ?? ""}-${entry.ottoman ?? ""}`}
                            transform={`translate(${origin.x - slot * step} ${origin.y - slot * step})`}
                            {...tokenHit}>
                            {entryUnits.length > 0 && (
                              <rect className="ie-map-token-hit" width={box} height={box}
                                fill="transparent" pointerEvents="all"/>
                            )}
                            <UnitToken kind={entry.kind} power={entry.power} reduced={entry.reduced}
                              variant={entry.variant}
                              ottoman={entry.ottoman}
                              size={box} locale={locale} decorative
                              auFormed={auFormedForState(G)}
                              testId={`ie-token-${id}-${slot}`}/>
                            {entry.count > 1 && (
                              <text className="ie-token-count" x={box * 0.82} y={box * 0.94}
                                textAnchor="end" fontSize={unitsPerPx * 11} paintOrder="stroke">
                                {entry.count}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {tokenStack.extra > 0 && (
                        <g role="button" tabIndex={0}
                          className="ie-token-more"
                          aria-label={bi(locale,
                            `Show all ${units} units in this space`,
                            `显示该空间的全部 ${units} 个单位`)}
                          data-testid={`ie-stack-more-${id}`}
                          onClick={(event) => { event.stopPropagation(); openStackAt(id); }}
                          onPointerDown={(event) => event.stopPropagation()}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            event.stopPropagation();
                            openStackAt(id);
                          }}>
                          <circle cx={r * 0.95} cy={r * 0.95} r={unitsPerPx * 11}
                            strokeWidth={unitsPerPx * 1.6}/>
                          <text x={r * 0.95} y={r * 0.95 + unitsPerPx * 4.5} textAnchor="middle"
                            fontSize={unitsPerPx * 12} pointerEvents="none">+{tokenStack.extra}</text>
                        </g>
                      )}
                    </g>
                  )}
                </g>
              );
            })}

            {/* Names sit above every marker: the placement pass already picked
                non-overlapping ones, and one layer keeps a counter from covering a
                name. */}
            <g pointerEvents="none">
              {SPACE_IDS.map((id) => {
                if (!labels.has(id)) return null;
                const space = SPACES[id];
                if (!space) return null;
                const isSelected = selected === id;
                const isHighlighted = highlight.has(id);
                return (
                  <g key={id} className="ie-printed-nameplate" data-testid="ie-printed-nameplate"
                    transform={`translate(${space.x} ${space.y + radiusOf(id) + labelSize * 1.45})`}>
                    <PrintedNameplate name={label(id)} y={0} fontSize={labelSize}
                      maxWidth={Math.max(labelSize * 9, 150)} selected={isSelected || isHighlighted}
                      variant="map"/>
                  </g>
                );
              })}
            </g>
            {trail && <MoveTrail {...trail} scale={unitsPerPx}/>}
          </g>
        </svg>
        {cardSpace !== null && (
          // Card position lives in two CSS custom properties, set from the measured
          // screen point of the space; the stylesheet turns them into `left`/`top`
          // and clamps the card inside the map.
          <div className="ie-stack-popover-anchor" ref={(node) => {
            if (!node) return;
            node.style.setProperty("--ie-stack-left", String(Math.max(8, cardAnchor?.left ?? 12)));
            node.style.setProperty("--ie-stack-top", String(Math.max(8, cardAnchor?.top ?? 12)));
          }}>
            <StackPopover
              entries={unitIndex.get(cardSpace) ?? []}
              locale={locale}
              auFormed={auFormedForState(G)}
              open
              G={G}
              space={cardSpace}
              viewer={viewer}
              heading={styleOf.has(cardSpace) ? cardHeading(locale, styleOf.get(cardSpace) as MapTargetStyle) : null}
              mapHint={mapHint}
              canAct={onContextRequest !== undefined}
              focusOnOpen={cardPressed}
              onClose={() => {
                dismissedRef.current = true;
                dismissPointRef.current = lastPointRef.current;
                setStackOpen(false);
                setInfoOpen(false);
                hoverSpaceRef.current = null;
                setHoverSpace(null);
                setHoverAt(null);
              }}
              testId={`ie-stack-popover-${cardSpace}`}
            />
          </div>
        )}
        <div className="ie-map-legend">
          {/* A finger, or a keyboard reader, has no hover.  The entry lives here
              rather than in the vertical controls, which the Orders panel overlaps
              on a desktop, leaving the button there but covered. */}
          {selected && (
            <button
              type="button"
              className="ie-map-legend-info"
              aria-label={bi(locale, "About this space", "该地块详情")}
              title={bi(locale, "About this space", "该地块详情")}
              data-testid="ie-map-space-info"
              aria-expanded={infoOpen}
              onClick={() => {
                setInfoOpen((open) => !open);
                setStackOpen(false);
              }}
            >{bi(locale, "i", "ⓘ")}</button>
          )}
          <span data-testid="ie-map-help">{mapHelp(locale, touchHelp)}</span>
          {(["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]).map((p) => (
            <span key={p}><i className={`ie-map-legend-dot ie-map-legend-dot-${p.toLowerCase()}`}/>{seatPowerName(t, p, locale, auFormedForState(G))}</span>
          ))}
          <span><i className="ie-map-legend-dot ie-map-legend-dot-neutral"/>{t.neutral}</span>
        </div>
      </div>
    );
  },
  mapPropsEqual,
);

/** `box` as SVG rect props (x, y, width, height). */
function toRect(box: number[] | undefined) {
  const [x0, y0, x1, y1] = box ?? [PAPER.x, PAPER.y, PAPER.x + PAPER.width, PAPER.y + PAPER.height];
  return {x: x0, y: y0, width: x1 - x0, height: y1 - y0};
}

/**
 * The continents the board names in large letters, and where those names sit.
 * Printed decoration: they orient the eye at fit zoom, when no space labels are
 * legible yet.
 */
const CONTINENTS = [
  {name: "EUROPE", nameZh: "欧洲", x: 2450, y: 2450, size: 210, rotate: -6},
  {name: "RUSSIA", nameZh: "俄罗斯", x: 4700, y: 900, size: 250, rotate: 0},
  {name: "ASIA", nameZh: "亚洲", x: 6300, y: 2350, size: 260, rotate: 0},
  {name: "AFRICA", nameZh: "非洲", x: 3450, y: 4380, size: 240, rotate: 0},
  {name: "TURKEY", nameZh: "土耳其", x: 4250, y: 3300, size: 190, rotate: -4},
  {name: "PERSIA", nameZh: "波斯", x: 5250, y: 1750, size: 130, rotate: -10},
  {name: "NORTH AMERICA", nameZh: "北美洲", x: 800, y: 2300, size: 90, rotate: 0},
] as const;
