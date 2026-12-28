/**
 * The 3D table: a printed map sheet on a felt (or plain) table, the control plates
 * on top, the legal-target rings, and unit counters standing as cardboard standees.
 * The component owns the camera and pointer; this class owns three.js and keeps no
 * game state — `setState` diffs controls, targets, selection and units and rebuilds
 * only the changed layers, so a seat rerendering every log line does not re-upload
 * 145 markers.  The published map scan is exactly the printed board (7706 x 5462,
 * the same coordinate space as `SPACES`), and standees wear the module's counter
 * faces rather than lookalikes.
 */
import * as THREE from "three";
import background from "../../data/map-background.json";
import {SPACES, SPACE_IDS} from "../../constant/spaces";
import {ImperialElegyState, SpaceId} from "../../types";
import {markerRadius} from "../printedStyle";
import {stackSummary, type StackEntry} from "../stackSummary";
import type {MapTarget, MapTargetStyle} from "../map";
import {
  type TableArt,
  type TableCamera,
  type Vec2,
  type Viewport,
  WORLD_SCALE,
  cameraPosition,
  projectPoint,
  unprojectPoint,
} from "./camera";
import {type TablePalette, readTablePalette} from "./palette";
import {
  COUNTER_TEXTURE_PX,
  type CounterFace,
  counterFace,
  drawCounterFace,
  drawReductionBand,
  drawUnitFace,
} from "./counterFace";
import {type UnitFaceArt, unitFaceArt} from "./unitArt";
import {loadPublishedImage} from "./publishedImage";
import {SHEET_RESOLUTION, type SheetTier, loadSheetImage, sheetTier} from "./textures";
import {SHEET_STANDIN_WIDTH, paintSheetStandIn} from "./sheetFace";
import {pickSpace, pickRadius} from "./hitTest";
import {
  BASE_HEIGHT,
  flatCounterTransform,
  standeeTransform,
  type StandeePiece,
  type StandeePlacement,
  type TableTokenStyle,
} from "./standee";
import {unitsSignature} from "./unitsSignature";
import {
  PANEL_FIXED,
  PANEL_FIXED_ART,
  PANEL_HEIGHT,
  PANEL_IMAGE,
  PANEL_ORDER,
  PANEL_SLOTS,
  PANEL_WIDTH,
  RESERVE_ART,
  TABLE_BOUNDS,
  TRUCE_ART,
  panelTrackMarkers,
  truceActive,
  type PanelTrackMarker,
} from "./panelLayout";
import {
  CHART_COLUMNS,
  CHART_IMAGE,
  INFLUENCE_CHART,
  chartMarkerArt,
  chartPosition,
  type ChartPower,
  type MpitTrack,
} from "./influenceChart";
import {counterAt, type PlacedCounter} from "../spaceCounters";
import {mapTokens, tableSpaceCounters, type MapToken} from "./mapTokens";
import {spaceCounterLayer} from "./spaceCounterLayer";
import {paintChart, paintPanel, type PaintLabel, type PaintMarker} from "./panelFace";
import {reserveStrength, reservePanelLabel} from "../reserveSummary";

export interface TableSceneState {
  G: ImperialElegyState;
  selected: SpaceId | null;
  targets: readonly MapTarget[];
  locale?: "en" | "zh_CN";
}

export interface TableSceneOptions {
  art: TableArt;
  /** Standees (the default) or printed faces lying flat on the sheet. */
  counters?: TableTokenStyle;
  /**
   * Called when the browser takes the WebGL context away.  Android does this to
   * any app it backgrounds, and the same context normally comes back: this is a
   * held breath, not a failure, so a host must keep the canvas mounted.
   */
  onContextLost?: () => void;
  /** Called once the browser has given the context back and the table is drawn again. */
  onContextRestored?: () => void;
  /**
   * Called whenever the sheet's state changes: the preview scan is on it, the
   * full scan has replaced it, or both tiers failed.
   */
  onSheetLoaded?: () => void;
  /** The module's name painted on the paper before its scan decodes. */
  sheetTitle?: string;
  /** Called when a standee's module counter face has been painted. */
  onFacePainted?: () => void;
  onRendered?: () => void;
}

/**
 * What the sheet is showing: no scan yet (the paper stand-in), the small
 * preview while the full derivative downloads, the full scan, or neither scan.
 */
export type SheetTextureState = "pending" | "preview" | "loaded" | "failed";

/** How many counters a space paints before the "+N" badge takes over. */
const VISIBLE_TOKENS = 3;
const SCALE = WORLD_SCALE;

/** The four shared solids every standee is built from, at one world unit. */
interface StandeeGeometry {
  body: THREE.BoxGeometry;
  front: THREE.PlaneGeometry;
  back: THREE.PlaneGeometry;
  base: THREE.CylinderGeometry;
}

/** One instance write: which batch, which slot in it, and which placement. */
interface StandeeSlot {
  mesh: THREE.InstancedMesh;
  index: number;
  placement: number;
  piece: StandeePiece;
}

const SHEET = {
  width: (background.viewBox?.[0] ?? 7706) / SCALE,
  height: (background.viewBox?.[1] ?? 5462) / SCALE,
};

/**
 * The sheet's cardboard edge, stacked *below* the printed sheet.  It stops short of
 * the sheet, which carries a constant depth offset (`SHEET_DEPTH_OFFSET`): when the
 * two shared a plane and footprint, the blank top face could win the depth test and
 * the printed map flickered away as the camera moved.
 */
const SHEET_EDGE_TOP = -0.0022;
/** Above the felt plane (-0.006) so the edge's bottom face never meets it. */
const SHEET_EDGE_BOTTOM = -0.0055;
/** Depth-buffer units the sheet is pulled toward the camera. */
const SHEET_DEPTH_OFFSET = 2;

const RING_STYLE: Record<MapTargetStyle, {width: number; dash: [number, number]; ticks: "pip" | "crosshair" | "rail" | null; double: boolean}> = {
  move: {width: 9, dash: [22, 14], ticks: "pip", double: false},
  attack: {width: 9, dash: [22, 14], ticks: "crosshair", double: false},
  rail: {width: 9, dash: [22, 14], ticks: "rail", double: false},
  choice: {width: 9, dash: [22, 14], ticks: "pip", double: true},
  pending: {width: 7, dash: [12, 12], ticks: null, double: true},
};

/** The display/chart derivatives published by `generate-ie-table-textures.py`. */
const PANEL_URL = (power: string, large: boolean): string =>
  `/imperial-elegy/panels/${power}${large ? "" : "-small"}.jpg`;
const CHART_URL = (large: boolean): string =>
  `/imperial-elegy/panels/influence-track${large ? "" : "-small"}.jpg`;
const COUNTER_URL = (art: string): string => `/imperial-elegy/counters/${art}`;

/** The desktop and phone texture widths for a panel and the chart. */
const PANEL_TEXTURE_WIDTH = {large: 1000, small: 560};
const CHART_TEXTURE_WIDTH = {large: 900, small: 480};

interface PanelSurface {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  mesh: THREE.Mesh | null;
}

const starShape = (outer: number): THREE.Shape => {
  const shape = new THREE.Shape();
  const inner = outer * 0.45;
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
};

const disposeMaterial = (material: THREE.Material | THREE.Material[], keep: Set<THREE.Texture>): void => {
  for (const entry of Array.isArray(material) ? material : [material]) {
    for (const value of Object.values(entry as unknown as Record<string, unknown>)) {
      if (value instanceof THREE.Texture && !keep.has(value)) value.dispose();
    }
    entry.dispose();
  }
};

/**
 * Release a layer's geometry and materials.  Counter and ring textures are cached
 * across rebuilds, so the caller passes the textures it keeps.
 */
const disposeTree = (root: THREE.Object3D, keep: Set<THREE.Texture> = new Set()): void => {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry && !mesh.userData.sharedGeometry) mesh.geometry.dispose();
    if (mesh.material) disposeMaterial(mesh.material, keep);
  });
};

/** The four unit solids every standee is instanced from. */
const buildStandeeGeometry = (): StandeeGeometry => ({
  body: new THREE.BoxGeometry(1, 1, 1),
  /** y = 0..1 above the table, the counter's own proportions in x/z. */
  front: new THREE.PlaneGeometry(1, 1),
  back: new THREE.PlaneGeometry(1, 1),
  base: new THREE.CylinderGeometry(0.27, 0.34, BASE_HEIGHT, 32),
});

export class TableScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
  /** One reusable ray for direct counter picking. */
  private readonly raycaster = new THREE.Raycaster();
  private readonly tableGroup = new THREE.Group();
  private readonly sheetGroup = new THREE.Group();
  private readonly markerGroup = new THREE.Group();
  /** The six printed player displays and the influence chart. */
  private readonly panelGroup = new THREE.Group();
  /** The flat printed markers on the map's own turn / tension / alliance tracks. */
  private readonly mapTokenGroup = new THREE.Group();
  private readonly tokenGroup = new THREE.Group();
  /** The legal-target rings, batched per ring style (never holds the selection). */
  private readonly targetGroup = new THREE.Group();
  /** The selection/focus ring, one mesh, rebuilt only when the selection moves. */
  private readonly overlayGroup = new THREE.Group();
  /** The unit plane shared by every batched target ring. */
  private readonly targetPlane = new THREE.PlaneGeometry(1, 1);
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.HemisphereLight;
  private readonly ambient: THREE.AmbientLight;
  private readonly tokenTextures = new Map<string, THREE.CanvasTexture>();
  /** The token keys whose face came from the module rather than the palette. */
  private readonly moduleFaces = new Set<string>();
  private readonly ringTextures = new Map<string, THREE.CanvasTexture>();
  /** One canvas surface per display, keyed by power. */
  private readonly panels = new Map<string, PanelSurface>();
  private chartSurface: PanelSurface | null = null;
  /** The decoded display scans and marker counters, shared across repaints. */
  private readonly panelImages = new Map<string, HTMLImageElement>();
  private chartImage: HTMLImageElement | null = null;
  private readonly markerImages = new Map<string, HTMLImageElement | "failed">();
  private readonly markerPending = new Set<string>();
  private readonly panelSignatures = new Map<string, string>();
  private chartSignature = "";
  private readonly panelDirty = new Set<string>();
  private panelPaintFrame = 0;
  /** Flat map-token textures, cached per printed counter. */
  private readonly mapTokenTextures = new Map<string, THREE.Texture>();
  private mapTokenSignature = "";
  private mapTokenCount = 0;
  private spaceCounters: PlacedCounter[] = [];
  private spaceCounterSignature = "";
  private spaceCounterMesh: THREE.Mesh | null = null;
  private chartDirty = false;
  private readonly materialCache = new Map<string, THREE.Material>();
  /** The batched standee layers: one instanced mesh per printed face. */
  private tokenMeshes: THREE.InstancedMesh[] = [];
  /** One placement per visible standee, shared by its body/front/back/base. */
  private standees: StandeePlacement[] = [];
  /** One matrix write per standee piece; rebuilt with the token layer. */
  private instanceSlots: StandeeSlot[] = [];
  /** The camera yaw the standee instances were last laid out at. */
  private standeeYaw = Number.NaN;
  private standeePitch = Number.NaN;
  /** The four unit solids every standee is instanced from (scene lifetime). */
  private readonly standeeGeometry: StandeeGeometry;
  /** The shadow's look-at point at the last shadow-map update. */
  private shadowTargetX = Number.NaN;
  private shadowTargetZ = Number.NaN;
  private readonly rims: THREE.Mesh[] = [];
  private readonly counterPalette: TablePalette["counters"];
  private readonly options: TableSceneOptions;

  private art: TableArt;
  private counters: TableTokenStyle;
  private palette: TablePalette;
  private view: TableCamera;
  private state: TableSceneState | null = null;
  private viewport: Viewport = {width: 1, height: 1};
  private pixelRatio = 1;
  private frame = 0;
  private controlsSignature = "";
  private targetsSignature = "";
  private unitsSignature = "";
  private selectionSignature: string | null = null;
  private markerCount = 0;
  private disposed = false;
  /** The browser has taken the context away and has not given it back yet. */
  private contextLost = false;
  /** The scan on the sheet, once one is; the stand-in is tracked separately. */
  private sheetTexture: THREE.Texture | null = null;
  private sheetStandInTexture: THREE.CanvasTexture | null = null;
  private sheetState: SheetTextureState = "pending";
  private sheetResolution = 0;

  constructor(canvas: HTMLCanvasElement, options: TableSceneOptions) {
    this.canvas = canvas;
    this.options = options;
    this.art = options.art;
    this.counters = options.counters ?? "standee";
    this.palette = readTablePalette(options.art);
    this.counterPalette = this.palette.counters;
    this.view = {
      yaw: 0,
      pitch: 1.13,
      distance: 13,
      target: {x: (background.paper?.[0] ?? 0) + ((background.paper?.[2] ?? 7706) - (background.paper?.[0] ?? 0)) / 2,
        y: (background.paper?.[1] ?? 0) + ((background.paper?.[3] ?? 5462) - (background.paper?.[1] ?? 0)) / 2},
      fov: 45,
    };
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral, not ACES: the printed paper must stay paper under a warm key light.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap was removed in three@0.187 (it already fell back to PCF), so
    // use PCFShadowMap to avoid the warning.  info.autoReset=false because `render`
    // resets explicitly and reads after renderer.render (onRendered).
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.28);
    this.fill = new THREE.HemisphereLight(0xffffff, 0x30302c, 0.55);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.35);
    this.sun.position.set(-4, 9, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.radius = 2.4;
    this.sun.shadow.normalBias = 0.001;
    // The light follows the camera's look-at point, but a still camera reuses the
    // shadow map; `needsUpdate` is set when framing or counters change (see `render`).
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.needsUpdate = true;
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -9;
    shadowCamera.right = 9;
    shadowCamera.top = 9;
    shadowCamera.bottom = -9;
    shadowCamera.near = 0.5;
    shadowCamera.far = 40;
    shadowCamera.updateProjectionMatrix();
    this.scene.add(this.ambient, this.fill, this.sun, this.sun.target);
    this.scene.add(this.tableGroup, this.sheetGroup, this.panelGroup, this.mapTokenGroup,
      this.markerGroup, this.tokenGroup, this.targetGroup, this.overlayGroup);
    this.standeeGeometry = buildStandeeGeometry();

    this.buildTable();
    this.loadSheetTexture();
    this.buildPanels();
    this.applyArt(this.art);
  }

  // ---------------------------------------------------------------- lifecycle

  /**
   * The context is gone, but `preventDefault` tells the browser the loss can be
   * undone, and it does undo it (`webglcontextrestored`) after an app switch on
   * Android.  Dropping the canvas here would throw that away, so the table holds
   * its breath and waits.
   */
  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.contextLost) return;
    this.contextLost = true;
    this.options.onContextLost?.();
  };

  /**
   * The browser handed the context back; three rebuilt its GL state from the
   * same scene graph in `initGLContext`.  Re-uploading happens on the next draw,
   * so clear the diff signatures (the layers must rebuild their textures) and
   * ask for that frame.
   */
  private handleContextRestored = (): void => {
    if (!this.contextLost) {
      // A restore we never asked for still means every GPU object is new.
      this.requestRender();
      return;
    }
    this.contextLost = false;
    this.controlsSignature = "";
    this.targetsSignature = "";
    this.selectionSignature = null;
    this.unitsSignature = "";
    this.sun.shadow.needsUpdate = true;
    if (this.state) this.setState(this.state);
    this.requestRender();
    this.options.onContextRestored?.();
  };

  /** Whether the browser currently holds the table's context away. */
  contextLostNow(): boolean {
    return this.contextLost;
  }

  /**
   * Ask the browser for a context it is still holding.  Android restores on its
   * own when the page is visible again; this covers a restore that never arrives
   * (the host calls it when the app comes back to the foreground) and is a no-op
   * once the context is back.
   */
  recoverContext(): void {
    if (this.disposed || !this.contextLost) return;
    if (!this.renderer.getContext().isContextLost()) {
      // The context is back and only the event was missed.
      this.handleContextRestored();
      return;
    }
    const loseContext = this.renderer.extensions.get("WEBGL_lose_context") as
      {restoreContext?: () => void} | null;
    loseContext?.restoreContext?.();
    this.requestRender();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.viewport = {width: Math.max(1, width), height: Math.max(1, height)};
    this.pixelRatio = Math.min(Math.max(pixelRatio, 1), 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.viewport.width, this.viewport.height, false);
    this.camera.aspect = this.viewport.width / this.viewport.height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  setCamera(view: TableCamera): void {
    this.view = view;
    this.requestRender();
  }

  getCamera(): TableCamera {
    return this.view;
  }

  setArt(art: TableArt): void {
    if (art === this.art) return;
    this.art = art;
    this.palette = readTablePalette(art);
    this.applyArt(art);
    // Ring colours belong to the material, so both layers are redrawn.
    this.ringTextures.forEach((texture) => texture.dispose());
    this.ringTextures.clear();
    this.targetsSignature = "";
    this.controlsSignature = "";
    this.selectionSignature = null;
    if (this.state) this.setState(this.state);
    this.requestRender();
  }

  /**
   * Standees or flat printed counters. The unit signature alone does not change,
   * so clear it: the token layer is rebuilt in the new style on the next sync.
   */
  setCounters(style: TableTokenStyle): void {
    if (style === this.counters) return;
    this.counters = style;
    this.unitsSignature = "";
    this.standeeYaw = Number.NaN;
    if (this.state) this.setState(this.state);
    this.requestRender();
  }

  setState(state: TableSceneState): void {
    if (this.state?.G.spaces !== state.G.spaces || this.state?.locale !== state.locale) this.syncSpaceCounters(state);
    this.state = state;
    this.syncControls(state);
    this.syncTargets(state);
    this.syncSelection(state);
    this.syncTokens(state);
    this.syncPanels(state);
    this.syncMapTokens(state);
    this.requestRender();
  }

  /** What the table actually drew, for the host's diagnostics and its tests. */
  stats(): {
    markers: number; tokens: number; faces: number; texture: SheetTextureState; resolution: number;
    panels: number; chart: number; mapTokens: number;
    drawCalls: number; triangles: number; shadowsEnabled: boolean; pixelRatio: number;
  } {
    // `renderer.info` reflects the last rendered frame (main + shadow pass).
    const info = this.renderer.info;
    return {
      markers: this.markerCount,
      tokens: this.standees.length,
      faces: this.moduleFaces.size,
      texture: this.sheetState,
      resolution: this.sheetResolution,
      panels: this.panels.size,
      chart: this.chartSurface === null ? 0 : 1,
      mapTokens: this.mapTokenCount + this.spaceCounters.length,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      shadowsEnabled: this.renderer.shadowMap.enabled,
      pixelRatio: this.pixelRatio,
    };
  }

  /** Board point -> CSS pixel inside the canvas, or null when off-camera. */
  project(point: Vec2): {x: number; y: number} | null {
    const projected = projectPoint(point, this.view, this.viewport);
    return projected === null ? null : {x: projected.x, y: projected.y};
  }

  /** CSS pixel inside the canvas -> the board point under it on the table. */
  boardPointAt(local: Vec2): Vec2 | null {
    return unprojectPoint(local, this.view, this.viewport);
  }

  /** Canvas-local CSS pixel -> the space it is over. */
  pick(local: Vec2, coarse: boolean): string | null {
    const point = unprojectPoint(local, this.view, this.viewport);
    if (point === null) return null;
    const counterSpace = counterAt(point, this.spaceCounters);
    if (counterSpace !== undefined) return counterSpace;
    const targets = new Set<string>(this.state?.targets.map((target) => target.id) ?? []);
    return pickSpace(point, pickRadius(this.view, this.viewport, coarse), this.pickables, targets);
  }

  /**
   * Canvas-local CSS pixel -> the counter group it is over, for direct picking.
   * The table's space pick is a flat nearest-marker test; a counter stands or lies
   * on the sheet, so the ray is the only honest test.  `instanceId` maps back
   * through the batch's placement list to the `stackSummary` group the click meant.
   */
  pickToken(local: Vec2): {space: SpaceId; entry: StackEntry} | null {
    if (this.tokenMeshes.length === 0) return null;
    this.camera.updateMatrixWorld();
    const ndc = new THREE.Vector2(
      (local.x / this.viewport.width) * 2 - 1,
      -(local.y / this.viewport.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    for (const hit of this.raycaster.intersectObjects(this.tokenMeshes, false)) {
      const placements = hit.object.userData.placements as number[] | undefined;
      const placement = placements === undefined ? undefined : placements[hit.instanceId ?? -1];
      const standee = placement === undefined ? undefined : this.standees[placement];
      if (standee !== undefined && standee.space !== undefined) {
        return {space: standee.space, entry: standee.entry};
      }
    }
    return null;
  }

  /** Release one layer without touching the textures other layers share. */
  private disposeLayer(root: THREE.Object3D): void {
    disposeTree(root, new Set<THREE.Texture>([
      ...this.tokenTextures.values(),
      ...this.ringTextures.values(),
      ...this.mapTokenTextures.values(),
    ]));
  }

  requestRender(): void {
    if (this.disposed || this.frame !== 0) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.frame !== 0) cancelAnimationFrame(this.frame);
    if (this.panelPaintFrame !== 0) cancelAnimationFrame(this.panelPaintFrame);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
    disposeTree(this.scene);
    // The batched layers and the selection ring share one plane and one set of
    // standee solids, so `disposeTree` skipped them; release their buffers explicitly.
    this.targetPlane.dispose();
    this.standeeGeometry.body.dispose();
    this.standeeGeometry.front.dispose();
    this.standeeGeometry.back.dispose();
    this.standeeGeometry.base.dispose();
    this.tokenTextures.forEach((texture) => texture.dispose());
    this.ringTextures.forEach((texture) => texture.dispose());
    this.mapTokenTextures.forEach((texture) => texture.dispose());
    this.sheetTexture?.dispose();
    this.sheetStandInTexture?.dispose();
    this.renderer.dispose();
    // A hotseat mounts a board per seat; without this the 17th seat silently loses
    // WebGL.  A context the browser already took needs no second loss (and asking
    // for one on a dead context is what the spec forbids).
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
  }

  // ---------------------------------------------------------------- build

  private buildTable(): void {
    // The table covers the sheet, both display rows and the influence chart, not a
    // symmetric margin: the panels are part of the layout and the rim must enclose them.
    const bounds = TABLE_BOUNDS;
    const width = bounds.width / SCALE;
    const height = bounds.height / SCALE;
    const centreX = (bounds.x + bounds.width / 2) / SCALE;
    const centreZ = (bounds.y + bounds.height / 2) / SCALE;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      this.material("table", () => new THREE.MeshStandardMaterial({roughness: 0.96, metalness: 0})),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(centreX, -0.006, centreZ);
    plane.receiveShadow = true;
    plane.name = "table";
    this.tableGroup.add(plane);

    const rimHeight = 0.09;
    const rimWidth = 0.24;
    const rim = (w: number, h: number, x: number, z: number, name: string): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, rimHeight, h),
        this.material(`rim-${name}`, () => new THREE.MeshStandardMaterial({roughness: 0.4, metalness: 0.12})),
      );
      mesh.position.set(x, -0.02, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.rims.push(mesh);
      this.tableGroup.add(mesh);
      return mesh;
    };
    const west = bounds.x / SCALE;
    const east = (bounds.x + bounds.width) / SCALE;
    const north = bounds.y / SCALE;
    const south = (bounds.y + bounds.height) / SCALE;
    rim(width, rimWidth, centreX, north + rimWidth / 2, "north");
    rim(width, rimWidth, centreX, south - rimWidth / 2, "south");
    rim(rimWidth, height, west + rimWidth / 2, centreZ, "west");
    rim(rimWidth, height, east - rimWidth / 2, centreZ, "east");
  }

  private loadSheetTexture(): void {
    const edgeHeight = SHEET_EDGE_TOP - SHEET_EDGE_BOTTOM;
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(SHEET.width, edgeHeight, SHEET.height),
      this.material("sheet-edge", () => new THREE.MeshStandardMaterial({roughness: 0.9})),
    );
    edge.position.set(SHEET.width / 2, SHEET_EDGE_TOP - edgeHeight / 2, SHEET.height / 2);
    edge.receiveShadow = true;
    this.sheetGroup.add(edge);

    const sheetPaper = new THREE.MeshStandardMaterial({roughness: 0.92, metalness: 0});
    // A constant depth offset, not a slope offset: the edge and sheet are parallel planes.
    sheetPaper.polygonOffset = true;
    sheetPaper.polygonOffsetFactor = 0;
    sheetPaper.polygonOffsetUnits = -SHEET_DEPTH_OFFSET;
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(SHEET.width, SHEET.height),
      this.material("sheet", () => sheetPaper),
    );
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(SHEET.width / 2, 0, SHEET.height / 2);
    sheet.receiveShadow = true;
    sheet.name = "sheet";
    this.sheetGroup.add(sheet);

    // Paper first: the scan is at least a round trip away, and an untextured
    // material is a white slab on the felt.  The scan then lands in two steps.
    this.paintSheetPlaceholder(sheet);
    this.loadSheetScan(sheet);
  }

  /**
   * The sheet before any derivative decodes: the printed paper, its trim and the
   * module's name, the same drawn fallback a display and a standee already use.
   */
  private paintSheetPlaceholder(sheet: THREE.Mesh): void {
    const width = SHEET_STANDIN_WIDTH;
    const height = Math.round((width * SHEET.height) / SHEET.width);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null) return;
    paintSheetStandIn(context, width, height, this.counterPalette,
      this.options.sheetTitle ?? "IMPERIAL ELEGY");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.sheetStandInTexture = texture;
    const material = sheet.material as THREE.MeshStandardMaterial;
    material.map = texture;
    material.needsUpdate = true;
    this.applySheetColour(material);
  }

  /**
   * The small derivative decodes in a fraction of the full scan's time, so it
   * goes on the sheet first and the full one replaces it on decode.  A small-tier
   * renderer only has the small derivative.  A failed request keeps whatever map
   * is already showing (the preview or the paper stand-in), never the board.
   */
  private loadSheetScan(sheet: THREE.Mesh): void {
    const tier = sheetTier(this.renderer.capabilities.maxTextureSize);
    void loadSheetImage("small").then((image) => {
      if (this.disposed) return;
      if (image !== null) {
        this.applySheetScan(image, sheet, "small", tier === "small" ? "loaded" : "preview");
      } else if (tier === "small") {
        this.failSheet();
        return;
      }
      if (tier === "small") return;
      void loadSheetImage("large").then((large) => {
        if (this.disposed) return;
        if (large !== null) this.applySheetScan(large, sheet, "large", "loaded");
        // A preview is still a readable sheet; only a table with no scan at all failed.
        else if (this.sheetState === "pending") this.failSheet();
      });
    });
  }

  private applySheetScan(
    image: HTMLImageElement,
    sheet: THREE.Mesh,
    tier: SheetTier,
    state: SheetTextureState,
  ): void {
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    const material = sheet.material as THREE.MeshStandardMaterial;
    const previous = this.sheetTexture;
    material.map = texture;
    material.needsUpdate = true;
    this.sheetTexture = texture;
    this.sheetState = state;
    this.sheetResolution = SHEET_RESOLUTION[tier];
    // The scan is the sheet now; the stand-in has done its job.
    this.sheetStandInTexture?.dispose();
    this.sheetStandInTexture = null;
    previous?.dispose();
    this.applySheetColour(material);
    this.requestRender();
    this.options.onSheetLoaded?.();
  }

  private failSheet(): void {
    this.sheetState = "failed";
    this.options.onSheetLoaded?.();
    this.requestRender();
  }

  /**
   * The scan is printed paper and is drawn as-is on the felt; the paper art tints
   * it to the sheet palette.  The stand-in already carries the paper colour, so
   * it is never tinted twice.
   */
  private applySheetColour(material?: THREE.MeshStandardMaterial): void {
    const sheet = this.sheetGroup.getObjectByName("sheet") as THREE.Mesh | undefined;
    const target = material ?? (sheet?.material as THREE.MeshStandardMaterial | undefined);
    if (target === undefined) return;
    const standIn = this.sheetStandInTexture !== null && target.map === this.sheetStandInTexture;
    target.color = new THREE.Color(standIn || this.art === "felt" ? "#ffffff" : this.palette.paper);
  }

  // ---------------------------------------------------------------- panels

  private panelSurface(width: number, height: number): PanelSurface {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2D canvas unavailable for a player display");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return {canvas, context, texture, mesh: null};
  }

  /**
   * Build the six display planes and the chart once, then load their scans.  A panel
   * is on the table before the scan decodes, painted as paper with the power's name
   * like a standee's drawn stand-in, so there is never an empty hole.
   */
  private buildPanels(): void {
    const large = this.renderer.capabilities.maxTextureSize >= 4096;
    const width = large ? PANEL_TEXTURE_WIDTH.large : PANEL_TEXTURE_WIDTH.small;
    const height = Math.round((width * PANEL_IMAGE.height) / PANEL_IMAGE.width);
    for (const power of PANEL_ORDER) {
      const surface = this.panelSurface(width, height);
      const slot = PANEL_SLOTS[power];
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(PANEL_WIDTH / SCALE, PANEL_HEIGHT / SCALE),
        new THREE.MeshStandardMaterial({map: surface.texture, roughness: 0.92, metalness: 0}),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((slot.x + slot.width / 2) / SCALE, 0.001, (slot.y + slot.height / 2) / SCALE);
      mesh.receiveShadow = true;
      mesh.name = `panel-${power}`;
      this.panelGroup.add(mesh);
      surface.mesh = mesh;
      this.panels.set(power, surface);
      void loadPublishedImage(PANEL_URL(power, large)).then((image) => {
        if (this.disposed || image === null) return;
        this.panelImages.set(power, image);
        this.queuePanelPaint(power);
      });
    }

    const chartWidth = large ? CHART_TEXTURE_WIDTH.large : CHART_TEXTURE_WIDTH.small;
    const chartHeight = Math.round((chartWidth * CHART_IMAGE.height) / CHART_IMAGE.width);
    const surface = this.panelSurface(chartWidth, chartHeight);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(INFLUENCE_CHART.width / SCALE, INFLUENCE_CHART.height / SCALE),
      new THREE.MeshStandardMaterial({map: surface.texture, roughness: 0.92, metalness: 0}),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(
      (INFLUENCE_CHART.x + INFLUENCE_CHART.width / 2) / SCALE,
      0.001,
      (INFLUENCE_CHART.y + INFLUENCE_CHART.height / 2) / SCALE,
    );
    mesh.receiveShadow = true;
    mesh.name = "influence-chart";
    this.panelGroup.add(mesh);
    surface.mesh = mesh;
    this.chartSurface = surface;
    void loadPublishedImage(CHART_URL(large)).then((image) => {
      if (this.disposed || image === null) return;
      this.chartImage = image;
      this.queueChartPaint();
    });
  }

  /** Marker counters decode once and are shared across every repaint. */
  private markerImage(art: string): HTMLImageElement | null {
    const cached = this.markerImages.get(art);
    if (cached !== undefined) return cached === "failed" ? null : cached;
    if (!this.markerPending.has(art)) {
      this.markerPending.add(art);
      void loadPublishedImage(COUNTER_URL(art)).then((image) => {
        this.markerPending.delete(art);
        if (this.disposed) return;
        if (image === null) {
          this.markerImages.set(art, "failed");
          return;
        }
        this.markerImages.set(art, image);
        this.repaintAllPanels();
      });
    }
    return null;
  }

  private queuePanelPaint(power: string): void {
    this.panelDirty.add(power);
    this.schedulePanelPaint();
  }

  private queueChartPaint(): void {
    this.chartDirty = true;
    this.schedulePanelPaint();
  }

  private schedulePanelPaint(): void {
    if (this.panelPaintFrame !== 0) return;
    this.panelPaintFrame = requestAnimationFrame(() => {
      this.panelPaintFrame = 0;
      const dirty = [...this.panelDirty];
      this.panelDirty.clear();
      for (const power of dirty) this.paintPanelFace(power);
      if (this.chartDirty) {
        this.chartDirty = false;
        this.paintChartFace();
      }
      this.requestRender();
    });
  }

  private repaintAllPanels(): void {
    for (const power of PANEL_ORDER) this.panelDirty.add(power);
    this.chartDirty = true;
    this.schedulePanelPaint();
  }

  private paintPanelFace(power: string): void {
    const surface = this.panels.get(power);
    const G = this.state?.G;
    const me = G?.powers[power as keyof typeof G.powers];
    if (surface === undefined || G === undefined || me === undefined) return;
    const markers: PaintMarker[] = panelTrackMarkers(power as (typeof PANEL_ORDER)[number], me).map((marker: PanelTrackMarker) => ({
      image: this.markerImage(marker.art),
      x: marker.x,
      y: marker.y,
    }));
    markers.push({
      image: this.markerImage(PANEL_FIXED_ART.warBudget(power as (typeof PANEL_ORDER)[number])),
      x: PANEL_FIXED.warBudget.x,
      y: PANEL_FIXED.warBudget.y,
    });
    markers.push({
      image: this.markerImage(PANEL_FIXED_ART.cpChain(power as (typeof PANEL_ORDER)[number])),
      x: PANEL_FIXED.cpChain.x,
      y: PANEL_FIXED.cpChain.y,
    });
    if (truceActive(G, power as (typeof PANEL_ORDER)[number])) {
      markers.push({
        image: this.markerImage(TRUCE_ART[power as (typeof PANEL_ORDER)[number]]),
        x: PANEL_FIXED.truce.x,
        y: PANEL_FIXED.truce.y,
      });
    }
    const reserveArt = this.markerImage(RESERVE_ART[power as (typeof PANEL_ORDER)[number]]);
    const shown = Math.min(3, me.reserves.length);
    for (let index = 0; index < shown; index += 1) {
      markers.push({
        image: reserveArt,
        x: PANEL_FIXED.reserves.x + (index - (shown - 1) / 2) * 34,
        y: PANEL_FIXED.reserves.y,
        size: 82,
      });
    }
    const powerKey = power as (typeof PANEL_ORDER)[number];
    const labels: PaintLabel[] = [
      {x: PANEL_FIXED.warBudget.x, y: PANEL_FIXED.warBudget.y + 76, text: `WB ${me.warBudget ?? 0}`, size: 26},
      {x: PANEL_FIXED.cpChain.x, y: PANEL_FIXED.cpChain.y + 76, text: `CP ${me.cpChain.length}`, size: 26},
      {
        x: PANEL_FIXED.reserves.x,
        y: PANEL_FIXED.reserves.y + 84,
        text: reservePanelLabel(this.state?.locale ?? "en", me.reserves.length, reserveStrength(G, powerKey)),
        size: 26,
      },
    ];
    paintPanel(
      surface.context,
      surface.canvas.width,
      surface.canvas.height,
      {paper: this.counterPalette.paper, ink: this.counterPalette.ink},
      power,
      this.panelImages.get(power) ?? null,
      markers,
      labels,
    );
    surface.texture.needsUpdate = true;
  }

  private paintChartFace(): void {
    const surface = this.chartSurface;
    const G = this.state?.G;
    if (surface === null || G === undefined) return;
    const markers: PaintMarker[] = [];
    // TE and TA start together on the chart; a physical table fans stacked counters apart.
    const stacked = new Map<string, number>();
    for (const column of CHART_COLUMNS) {
      const values = column.power === "IT"
        ? (G.italyMpit ?? {te: 0, ta: 0, neutral: 0})
        : G.powers[column.power]?.mpit;
      if (values === undefined) continue;
      for (const track of ["te", "ta", "neutral"] as MpitTrack[]) {
        const at = chartPosition(column.power as ChartPower, values[track]);
        const key = `${at.x},${at.y}`;
        const depth = stacked.get(key) ?? 0;
        stacked.set(key, depth + 1);
        markers.push({
          image: this.markerImage(chartMarkerArt(column.power, track)),
          x: at.x + depth * 10,
          y: at.y - depth * 10,
          size: 132,
        });
      }
    }
    paintChart(
      surface.context,
      surface.canvas.width,
      surface.canvas.height,
      {paper: this.counterPalette.paper, ink: this.counterPalette.ink},
      CHART_IMAGE.width,
      this.chartImage,
      markers,
    );
    surface.texture.needsUpdate = true;
  }

  private chartSignatureOf(G: ImperialElegyState): string {
    const parts = (["GE", "UK", "FR", "AU", "RU", "OT"] as const)
      .map((power) => {
        const mpit = G.powers[power]?.mpit;
        return mpit === undefined ? "-" : `${mpit.te},${mpit.ta},${mpit.neutral}`;
      });
    const italy = G.italyMpit ?? {te: 0, ta: 0, neutral: 0};
    parts.push(`${italy.te},${italy.ta},${italy.neutral}`);
    return parts.join("|");
  }

  private syncPanels(state: TableSceneState): void {
    for (const power of PANEL_ORDER) {
      const me = state.G.powers[power];
      if (me === undefined) continue;
      const signature = [
        me.stability, me.manpower, me.secondaryManpower ?? "-", me.industry,
        me.territorialKeys, me.colonialKeys, me.arabKeys ?? "-",
        me.reserves.length, me.warBudget ?? "-", me.cpChain.length,
        truceActive(state.G, power) ? "truce" : "-",
      ].join(",");
      if (signature === (this.panelSignatures.get(power) ?? "")) continue;
      this.panelSignatures.set(power, signature);
      this.queuePanelPaint(power);
    }
    const chart = this.chartSignatureOf(state.G);
    if (chart !== this.chartSignature) {
      this.chartSignature = chart;
      this.queueChartPaint();
    }
  }

  // ------------------------------------------------------------ map tokens

  private mapTokenTexture(art: string): THREE.Texture {
    const cached = this.mapTokenTextures.get(art);
    if (cached !== undefined) return cached;
    const texture = new THREE.TextureLoader().load(COUNTER_URL(art), () => {
      if (this.disposed) {
        texture.dispose();
        return;
      }
      this.requestRender();
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.mapTokenTextures.set(art, texture);
    return texture;
  }

  private syncSpaceCounters(state: TableSceneState): void {
    const counters = tableSpaceCounters(state.G, state.locale);
    const signature = JSON.stringify(counters);
    if (signature === this.spaceCounterSignature) return;
    this.spaceCounterSignature = signature;
    this.spaceCounters = counters;
    if (this.spaceCounterMesh) {
      this.scene.remove(this.spaceCounterMesh);
      this.disposeLayer(this.spaceCounterMesh);
      this.spaceCounterMesh = null;
    }
    if (counters.length > 0) {
      this.spaceCounterMesh = spaceCounterLayer(counters, () => this.requestRender());
      this.scene.add(this.spaceCounterMesh);
    }
  }

  private syncMapTokens(state: TableSceneState): void {
    const tokens: MapToken[] = mapTokens(state.G);
    const signature = tokens.map((token) => `${token.key}:${token.x}:${token.y}`).join(",");
    if (signature === this.mapTokenSignature) return;
    this.mapTokenSignature = signature;
    this.disposeLayer(this.mapTokenGroup);
    this.mapTokenGroup.clear();
    this.mapTokenCount = tokens.length;
    // `mapTokens` already spreads the chits that share an alliance box, so this lift
    // only separates any accidental exact co-location instead of z-fighting.
    const stacked = new Map<string, number>();
    for (const token of tokens) {
      const size = token.size / SCALE;
      const at = `${token.x},${token.y}`;
      const depth = stacked.get(at) ?? 0;
      stacked.set(at, depth + 1);
      const mesh = new THREE.Mesh(
        this.targetPlane,
        new THREE.MeshBasicMaterial({map: this.mapTokenTexture(token.art), transparent: true, depthWrite: false}),
      );
      mesh.userData.sharedGeometry = true;
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.set(size, size, 1);
      mesh.position.set(token.x / SCALE, 0.009 + depth * 0.0004, token.y / SCALE);
      mesh.renderOrder = 1;
      this.mapTokenGroup.add(mesh);
    }
  }

  private applyArt(art: TableArt): void {
    const palette = this.palette;
    this.scene.background = new THREE.Color(palette.background);
    const felt = art === "felt";
    this.renderer.shadowMap.enabled = felt;
    this.sun.castShadow = felt;
    // Switching material toggles whether there is a shadow pass at all.
    this.sun.shadow.needsUpdate = true;
    // three divides a light by PI in the Lambert BRDF; these values restore the scan's tone.
    this.sun.intensity = felt ? 2.25 : 1.8;
    this.sun.color = new THREE.Color(felt ? palette.lamp : palette.paper);
    this.ambient.intensity = felt ? 0.85 : 1.2;
    this.fill.intensity = felt ? 1.05 : 1.2;
    (this.fill as THREE.HemisphereLight).groundColor = new THREE.Color(felt ? palette.woodShade : palette.paper);

    this.tableGroup.visible = true;
    const table = this.tableGroup.getObjectByName("table") as THREE.Mesh | undefined;
    if (table) (table.material as THREE.MeshStandardMaterial).color = new THREE.Color(felt ? palette.felt : palette.background);
    for (const rim of this.rims) {
      (rim.material as THREE.MeshStandardMaterial).color = new THREE.Color(felt ? palette.wood : palette.woodShade);
      rim.visible = felt;
    }
    const edge = this.sheetGroup.children[0] as THREE.Mesh | undefined;
    if (edge) (edge.material as THREE.MeshStandardMaterial).color = new THREE.Color(palette.paper);
    this.applySheetColour();
  }

  /** One material per layer name; recolouring it keeps the geometry reusable. */
  private material<T extends THREE.Material>(key: string, create: () => T): T {
    const cached = this.materialCache.get(key);
    if (cached) return cached as T;
    const created = create();
    this.materialCache.set(key, created);
    return created;
  }

  // ---------------------------------------------------------------- layers

  private get pickables(): {id: string; x: number; y: number}[] {
    return SPACE_IDS.flatMap((id) => {
      const space = SPACES[id];
      return space ? [{id, x: space.x, y: space.y}] : [];
    });
  }

  private syncControls(state: TableSceneState): void {
    // Batched markers: one `InstancedMesh` per (shape x edge/face), so a control change
    // rebuilds a small batch (145 spaces) instead of ~290 meshes.
    const signature = SPACE_IDS.map((id) => state.G.spaces[id]?.control ?? "-").join(",");
    if (signature === this.controlsSignature) return;
    this.controlsSignature = signature;
    this.sun.shadow.needsUpdate = true;
    this.disposeLayer(this.markerGroup);
    this.markerGroup.clear();

    type Kind = "capital" | "subcapital" | "navalBox" | "territory" | "other";
    interface Inst { x: number; z: number; scaleX: number; scaleZ: number; color: string; }
    const kindOf = (type: string): Kind =>
      type === "capital" || type === "subcapital" ? type
        : type === "navalBox" ? "navalBox"
          : type === "territory" ? "territory" : "other";
    const buckets = new Map<string, Inst[]>(); // key `${kind}|edge|face`
    const push = (key: string, inst: Inst) => {
      const list = buckets.get(key) ?? [];
      list.push(inst);
      buckets.set(key, list);
    };

    let count = 0;
    for (const id of SPACE_IDS) {
      const space = SPACES[id];
      const spaceState = state.G.spaces[id];
      if (!space || !spaceState) continue;
      count++;
      const radius = markerRadius(space) / SCALE;
      const colours = this.counterPalette.powers[spaceState.control ?? ""] ?? this.counterPalette.neutral;
      const kind = kindOf(space.type);
      const x = space.x / SCALE;
      const z = space.y / SCALE;
      // per-shape unit-geometry scale (original geometry was built at `radius`)
      const shapeScaleX = kind === "navalBox" ? radius * 2.2 : kind === "territory" || kind === "other" ? radius * 1.9 : radius;
      const shapeScaleZ = kind === "navalBox" ? radius * 0.95 : kind === "territory" || kind === "other" ? radius * 1.9 : radius;
      const starScale = kind === "capital" || kind === "subcapital" ? radius : 1;
      const sx = (kind === "capital" || kind === "subcapital") ? starScale : shapeScaleX;
      const sz = (kind === "capital" || kind === "subcapital") ? starScale : shapeScaleZ;
      push(`${kind}|edge`, {x, z, scaleX: sx * 1.12, scaleZ: sz * 1.12, color: this.counterPalette.ink});
      push(`${kind}|face`, {x, z, scaleX: sx, scaleZ: sz, color: colours.fill});
    }
    this.markerCount = count;

    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpScale = new THREE.Vector3();
    const tmpColor = new THREE.Color();
    for (const [key, list] of buckets) {
      const kind = key.split("|")[0];
      const geometry = this.markerGeometry(kind as Kind);
      const y = key.endsWith("|edge") ? 0.0035 : 0.005;
      const material = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.85, metalness: 0});
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        tmpPos.set(it.x, y, it.z);
        tmpScale.set(it.scaleX, it.scaleZ, 1);
        tmpMat.compose(tmpPos, rot, tmpScale);
        mesh.setMatrixAt(i, tmpMat);
        tmpColor.set(it.color);
        mesh.setColorAt(i, tmpColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.renderOrder = 0;
      this.markerGroup.add(mesh);
    }
  }

  // Fresh unit geometry per instanced mesh, shared by its instances and disposed with
  // the layer, so NOT cached across rebuilds (`disposeLayer` disposes `mesh.geometry`).
  private markerGeometry(kind: "capital" | "subcapital" | "navalBox" | "territory" | "other"): THREE.BufferGeometry {
    if (kind === "capital" || kind === "subcapital") return new THREE.ShapeGeometry(starShape(1), 24);
    if (kind === "navalBox") return new THREE.PlaneGeometry(1, 1);
    if (kind === "territory") return new THREE.CircleGeometry(1, 28);
    return new THREE.PlaneGeometry(1, 1);
  }

  private syncTargets(state: TableSceneState): void {
    // One `InstancedMesh` per ring style: a few dozen rings share four textures, so
    // batching removes a draw call per ring.  The selection ring lives in `overlayGroup`.
    const signature = state.targets.map((target) => `${target.id}:${target.style}`).join(",");
    if (signature === this.targetsSignature) return;
    this.targetsSignature = signature;
    this.sun.shadow.needsUpdate = true;
    this.disposeLayer(this.targetGroup);
    this.targetGroup.clear();
    const byStyle = new Map<MapTargetStyle, Array<{space: typeof SPACES[SpaceId]; radius: number}>>();
    for (const target of state.targets) {
      const space = SPACES[target.id];
      if (!space) continue;
      const list = byStyle.get(target.style) ?? [];
      list.push({space, radius: (markerRadius(space) / SCALE) * 1.55});
      byStyle.set(target.style, list);
    }
    if (byStyle.size === 0) return;
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    for (const [style, list] of byStyle) {
      const geometry = this.targetPlane;
      const material = new THREE.MeshBasicMaterial({
        map: this.ringTexture(style, false),
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.userData.sharedGeometry = true;
      list.forEach(({space, radius}, index) => {
        position.set(space.x / SCALE, 0.008, space.y / SCALE);
        scale.set(radius * 2, radius * 2, 1);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.renderOrder = 2;
      this.targetGroup.add(mesh);
    }
  }

  private syncSelection(state: TableSceneState): void {
    const signature = state.selected;
    const space = signature === null ? null : SPACES[signature];
    const existing = this.overlayGroup.getObjectByName("selection");
    if (signature === this.selectionSignature && (space === null || existing !== undefined)) return;
    if (existing) {
      this.disposeLayer(existing);
      this.overlayGroup.remove(existing);
    }
    this.selectionSignature = signature;
    if (!space) return;
    const radius = (markerRadius(space) / SCALE) * 1.42;
    const mesh = new THREE.Mesh(
      this.targetPlane,
      new THREE.MeshBasicMaterial({map: this.selectionTexture(), transparent: true, depthWrite: false}),
    );
    mesh.userData.sharedGeometry = true;
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(radius * 2, radius * 2, 1);
    mesh.position.set(space.x / SCALE, 0.0075, space.y / SCALE);
    mesh.renderOrder = 3;
    mesh.name = "selection";
    this.overlayGroup.add(mesh);
  }

  private syncTokens(state: TableSceneState): void {
    const units = Object.values(state.G.units ?? {});
    // Every field that changes a counter's printed face is in the signature (see `unitsSignature`).
    const signature = unitsSignature(units);
    if (signature === this.unitsSignature) return;
    this.unitsSignature = signature;
    this.sun.shadow.needsUpdate = true;
    this.disposeLayer(this.tokenGroup);
    this.tokenGroup.clear();
    this.tokenMeshes.length = 0;
    this.instanceSlots.length = 0;
    this.standees = [];
    const flat = this.counters === "flat";
    for (const id of SPACE_IDS) {
      const space = SPACES[id];
      if (!space) continue;
      const stack = stackSummary(units, id);
      if (stack.length === 0) continue;
      const radius = markerRadius(space) / SCALE;
      const size = radius * 1.7;
      const naval = space.type === "navalBox";
      const origin = naval
        ? {x: -radius * 0.55, z: 0}
        : {x: -radius * 0.72, z: radius * 0.72};
      const visible = stack.slice(0, VISIBLE_TOKENS);
      visible.forEach((entry, slot) => {
        const art = unitFaceArt(entry.power, entry.kind, entry.reduced, entry.variant ?? entry.ottoman ?? null);
        // A flat stack is a centred row of printed chits; a standee row leans
        // back to the lower left, out of the space's own marker.
        const centred = slot - (visible.length - 1) / 2;
        this.standees.push({
          x: flat
            ? space.x / SCALE + centred * size * 1.02
            : space.x / SCALE + origin.x - slot * size * 0.85,
          z: flat
            ? space.y / SCALE + origin.z * 0.5
            : space.y / SCALE + origin.z + slot * size * 0.85,
          space: id as SpaceId,
          entry,
          key: `${entry.power}|${entry.kind}|${entry.reduced ? "r" : "f"}|${entry.variant ?? ""}|${entry.ottoman ?? ""}`,
          size,
          // The printed counters are not square: a squadron stands 200 x 120.
          height: size / (art?.aspect ?? 1),
          jitter: ((slot * 37 + id.length * 11) % 9) * 0.014 - 0.056,
        });
      });
    }
    if (this.standees.length === 0) {
      this.standeeYaw = Number.NaN;
      return;
    }
    if (!flat) {
      // Paper body/back and ink base are identical for every counter: three draws for the
      // whole table.  The printed face keeps one batch per key because each has its texture.
      const paper = new THREE.MeshStandardMaterial({color: new THREE.Color(this.counterPalette.paper), roughness: 0.95});
      const ink = new THREE.MeshStandardMaterial({color: new THREE.Color(this.counterPalette.ink).lerp(new THREE.Color(this.palette.wood), 0.45), roughness: 0.48, metalness: 0.26});
      const body = this.instancedPiece(this.standeeGeometry.body, paper, this.standees.length, "body");
      const back = this.instancedPiece(this.standeeGeometry.back, paper, this.standees.length, "back");
      const base = this.instancedPiece(this.standeeGeometry.base, ink, this.standees.length, "base");
      // The printed back never cast a shadow (it faces away from the key light), so it is not a caster.
      body.castShadow = true;
      base.castShadow = true;
      // Instance `i` of these batches is standee `i` (see the slot loop below).
      const allPlacements = Array.from({length: this.standees.length}, (_, index) => index);
      for (const mesh of [body, back, base]) {
        mesh.userData.placements = allPlacements;
        this.tokenGroup.add(mesh);
        this.tokenMeshes.push(mesh);
      }
      for (let placement = 0; placement < this.standees.length; placement += 1) {
        this.instanceSlots.push({mesh: body, index: placement, placement, piece: "body"});
        this.instanceSlots.push({mesh: back, index: placement, placement, piece: "back"});
        this.instanceSlots.push({mesh: base, index: placement, placement, piece: "base"});
      }
    }
    // One batch per printed face; the batch keeps the typed entry, so painters get no split string.
    const byKey = new Map<string, {entry: StackEntry; placements: number[]}>();
    this.standees.forEach((standee, placement) => {
      const group = byKey.get(standee.key) ?? {entry: standee.entry, placements: []};
      group.placements.push(placement);
      byKey.set(standee.key, group);
    });
    for (const [key, {entry, placements}] of byKey) {
      const counterVariant = entry.variant ?? entry.ottoman ?? null;
      const face = counterFace(entry.power, entry.kind, entry.reduced, this.counterPalette, counterVariant);
      const art = unitFaceArt(entry.power, entry.kind, entry.reduced, counterVariant);
      const material = new THREE.MeshStandardMaterial({
        map: this.tokenTexture(key, face, art),
        transparent: true,
        alphaTest: 0.35,
        roughness: 0.8,
        metalness: 0,
        side: THREE.FrontSide,
        // A flat chit lies on the printed sheet, which is drawn with a constant
        // depth pull toward the camera; skipping the depth write keeps the face
        // above it at every distance.
        depthWrite: !flat,
      });
      const mesh = this.instancedPiece(this.standeeGeometry.front, material, placements.length, "front");
      // Instance `i` of this face batch is `placements[i]` in `this.standees`.
      mesh.userData.placements = placements;
      // A face lying on the sheet has no silhouette to cast; a standee does.
      mesh.castShadow = !flat;
      if (flat) mesh.renderOrder = 2;
      this.tokenGroup.add(mesh);
      this.tokenMeshes.push(mesh);
      placements.forEach((placement, index) => {
        this.instanceSlots.push({mesh, index, placement, piece: "front"});
      });
    }
    this.standeeYaw = Number.NaN;
  }

  private instancedPiece(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    piece: StandeePiece,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.userData.sharedGeometry = true;
    mesh.userData.piece = piece;
    // An instance batch spans the whole table, so the frustum test is always true and is skipped.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return mesh;
  }

  private layoutStandees(): void {
    if (this.instanceSlots.length === 0) return;
    const flat = this.counters === "flat";
    const yaw = flat ? 0 : this.view.yaw;
    const pitch = flat ? 0 : this.view.pitch;
    if (Math.abs(yaw - this.standeeYaw) < 1e-4 && Math.abs(pitch - this.standeePitch) < 1e-4) return;
    this.standeeYaw = yaw;
    this.standeePitch = pitch;
    // A standee turns with the camera and a flat chit's lift is fixed, so either
    // rebuild needs one shadow refresh, not one per frame.
    this.sun.shadow.needsUpdate = true;
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    for (const slot of this.instanceSlots) {
      const placement = this.standees[slot.placement];
      const transform = flat
        ? flatCounterTransform(placement, slot.placement * 0.00025)
        : standeeTransform(placement, slot.piece, yaw, pitch);
      euler.set(transform.rotationX, transform.rotationY, 0, "YXZ");
      rotation.setFromEuler(euler);
      position.set(transform.position.x, transform.position.y, transform.position.z);
      scale.set(transform.scale.x, transform.scale.y, transform.scale.z);
      matrix.compose(position, rotation, scale);
      slot.mesh.setMatrixAt(slot.index, matrix);
    }
    for (const mesh of this.tokenMeshes) mesh.instanceMatrix.needsUpdate = true;
  }

  private tokenTexture(key: string, face: CounterFace, art: UnitFaceArt | null): THREE.CanvasTexture {
    const cached = this.tokenTextures.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = COUNTER_TEXTURE_PX;
    canvas.height = COUNTER_TEXTURE_PX;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2D canvas unavailable for the counter face");
    drawCounterFace(context, COUNTER_TEXTURE_PX, face);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.tokenTextures.set(key, texture);
    if (art !== null) this.paintUnitFace(key, context, texture, art, face);
    return texture;
  }

  /**
   * Replace the drawn stand-in with the module's counter face once it decodes, so a
   * slow network shows the paper-and-ink fallback rather than an empty counter.
   */
  private paintUnitFace(
    key: string,
    context: CanvasRenderingContext2D,
    texture: THREE.CanvasTexture,
    art: UnitFaceArt,
    counter: CounterFace,
  ): void {
    const urls = art.badge === undefined ? [art.url] : [art.url, art.badge];
    void Promise.all(urls.map(loadPublishedImage)).then((images) => {
      if (this.disposed) return;
      const face = images[0] ?? null;
      if (face === null) return;
      drawUnitFace(context, COUNTER_TEXTURE_PX, face, images[1] ?? null);
      // The module has no reduced backs for the UK's Indian/CW/1st counters; keep
      // their distinct printed face and lay the removal band over it.
      if (counter.reduced && !art.reduced) {
        drawReductionBand(context, COUNTER_TEXTURE_PX, counter.dark);
      }
      texture.needsUpdate = true;
      this.moduleFaces.add(key);
      this.options.onFacePainted?.();
      this.requestRender();
    });
  }

  private ringTexture(style: MapTargetStyle, focus: boolean): THREE.CanvasTexture {
    const key = `${this.art}|${style}|${focus ? "focus" : "plain"}`;
    const cached = this.ringTextures.get(key);
    if (cached) return cached;
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2D canvas unavailable for a target ring");
    const spec = RING_STYLE[style];
    const centre = size / 2;
    const radius = size * 0.4;
    context.clearRect(0, 0, size, size);
    context.strokeStyle = this.palette.rings[style];
    context.lineWidth = spec.width;
    context.setLineDash(spec.dash);
    context.beginPath();
    if (spec.ticks === "crosshair") {
      context.moveTo(centre, centre - radius);
      context.lineTo(centre + radius, centre);
      context.lineTo(centre, centre + radius);
      context.lineTo(centre - radius, centre);
      context.closePath();
    } else if (spec.ticks === "rail") {
      context.rect(centre - radius, centre - radius, radius * 2, radius * 2);
    } else context.arc(centre, centre, radius, 0, Math.PI * 2);
    context.strokeStyle = this.palette.ink;
    context.lineWidth = spec.width + 4;
    context.stroke();
    context.strokeStyle = this.palette.rings[style];
    context.lineWidth = spec.width;
    context.stroke();
    // The printed key's ticks: a pip for a move, crosshairs for an attack, a rail tick, a double ring.
    context.setLineDash([]);
    if (spec.ticks === "pip") {
      context.fillStyle = this.palette.rings[style];
      context.beginPath();
      context.arc(centre + radius, centre, spec.width * 1.6, 0, Math.PI * 2);
      context.fill();
    }
    if (spec.ticks === "crosshair" || spec.ticks === "rail") {
      const length = spec.ticks === "rail" ? spec.width * 3 : spec.width * 4;
      context.lineWidth = spec.ticks === "rail" ? spec.width * 1.7 : spec.width;
      for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        context.beginPath();
        context.moveTo(centre + Math.cos(angle) * radius, centre + Math.sin(angle) * radius);
        context.lineTo(centre + Math.cos(angle) * (radius + length), centre + Math.sin(angle) * (radius + length));
        context.stroke();
      }
    }
    if (spec.double) {
      context.lineWidth = spec.width * 0.6;
      context.beginPath();
      context.arc(centre, centre, radius + spec.width * 2.2, 0, Math.PI * 2);
      context.stroke();
    }
    if (focus) {
      context.lineWidth = spec.width * 0.8;
      context.strokeStyle = this.palette.focus;
      context.beginPath();
      context.arc(centre, centre, radius + spec.width * 5, 0, Math.PI * 2);
      context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.ringTextures.set(key, texture);
    return texture;
  }

  private selectionTexture(): THREE.CanvasTexture {
    const cached = this.ringTextures.get(`${this.art}|selection`);
    if (cached) return cached;
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2D canvas unavailable for the selection ring");
    const centre = size / 2;
    context.clearRect(0, 0, size, size);
    context.strokeStyle = this.palette.selection;
    context.lineWidth = 10;
    context.shadowColor = this.palette.selection;
    context.shadowBlur = 18;
    context.beginPath();
    context.arc(centre, centre, size * 0.4, 0, Math.PI * 2);
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = this.palette.selection;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(centre, centre, size * 0.44, 0, Math.PI * 2);
    context.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.ringTextures.set(`${this.art}|selection`, texture);
    return texture;
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    if (this.disposed) return;
    const eye = cameraPosition(this.view);
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.fov = this.view.fov;
    this.camera.aspect = this.viewport.width / this.viewport.height;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.view.target.x / SCALE, 0, this.view.target.y / SCALE);
    this.sun.target.position.set(this.view.target.x / SCALE, 0, this.view.target.y / SCALE);
    // The key light is fixed but its shadow camera follows the look-at point, so a camera
    // walk changes coverage; only then (and after a layer rebuild) is the shadow redrawn.
    if (this.view.target.x !== this.shadowTargetX || this.view.target.y !== this.shadowTargetZ) {
      this.shadowTargetX = this.view.target.x;
      this.shadowTargetZ = this.view.target.y;
      this.sun.shadow.needsUpdate = true;
    }
    this.layoutStandees();
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.options.onRendered?.();
  }
}
