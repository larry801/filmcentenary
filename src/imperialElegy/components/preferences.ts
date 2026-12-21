/**
 * Small, dependency-light display preferences for the Imperial Elegy client.  Every
 * storage access is wrapped in try/catch (storage can be absent, disabled or full),
 * and a broken preference must never stop a card from rendering.  Nothing touches
 * `window`/`localStorage` at module scope, so Node and server imports are safe.
 */
import {useCallback, useState} from "react";
import type {TableArt} from "./table3d/camera";
import type {TableTokenStyle} from "./table3d/standee";

export type CardFaceMode = "svg" | "print";

export const CARD_FACE_KEY = "ie_card_face";

/** The subset of the Web Storage API the preference needs. */
export type PreferenceStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const DEFAULT_CARD_FACE: CardFaceMode = "svg";

/**
 * The browser's `localStorage` when readable, otherwise null.  Reading the property
 * can throw in locked-down contexts and blocked storage throws on first use, so the
 * lookup is probed, not trusted.
 */
export const defaultPreferenceStorage = (): PreferenceStorage | null => {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    storage.getItem(CARD_FACE_KEY);
    return storage;
  } catch {
    return null;
  }
};

/** Read the stored card face, falling back to the data-driven SVG face. */
export const readCardFace = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): CardFaceMode => {
  try {
    if (!storage) return DEFAULT_CARD_FACE;
    const stored = storage.getItem(CARD_FACE_KEY);
    return stored === "print" ? "print" : DEFAULT_CARD_FACE;
  } catch {
    return DEFAULT_CARD_FACE;
  }
};

/** Persist the chosen card face; storage failures (quota, privacy) are ignored. */
export const writeCardFace = (
  mode: CardFaceMode,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    if (!storage) return;
    storage.setItem(CARD_FACE_KEY, mode);
  } catch {
    // The preference is cosmetic: a failed write must not break play.
  }
};

/** React state bound to the persisted face mode. */
export const useCardFaceMode = (): [CardFaceMode, (mode: CardFaceMode) => void] => {
  const [mode, setMode] = useState<CardFaceMode>(() => readCardFace(defaultPreferenceStorage()));
  const choose = useCallback((next: CardFaceMode) => {
    writeCardFace(next, defaultPreferenceStorage());
    setMode(next);
  }, []);
  return [mode, choose];
};

/**
 * Public URL for a card face image, or null when the card has none.  Images live
 * under `public/imperial-elegy/`; the stored path is relative and may carry a slash.
 */
export const cardImageSrc = (image: string | undefined | null): string | null => {
  if (!image) return null;
  return `/imperial-elegy/${image.replace(/^\/+/, "")}`;
};

// ---------------------------------------------------------------------------
// Confirmations: two-step "arm, then confirm" for irreversible actions
// ---------------------------------------------------------------------------

export const CONFIRM_ACTIONS_KEY = "ie_confirm_actions";

/**
 * Whether a destructive or irreversible control arms before it fires.  On by
 * default: an online match has no engine undo (`disableUndo`; hands hidden, dice
 * rolled), and the local one-step undo reaches only the seat's last action.
 */
export const DEFAULT_CONFIRM_ACTIONS = true;

export const readConfirmActions = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): boolean => {
  try {
    if (!storage) return DEFAULT_CONFIRM_ACTIONS;
    const stored = storage.getItem(CONFIRM_ACTIONS_KEY);
    return stored === "off" ? false : DEFAULT_CONFIRM_ACTIONS;
  } catch {
    return DEFAULT_CONFIRM_ACTIONS;
  }
};

export const writeConfirmActions = (
  enabled: boolean,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(CONFIRM_ACTIONS_KEY, enabled ? "on" : "off");
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

/** React state bound to the persisted confirmation preference. */
export const useConfirmActions = (): [boolean, (enabled: boolean) => void] => {
  const [enabled, setEnabled] = useState<boolean>(() => readConfirmActions(defaultPreferenceStorage()));
  const choose = useCallback((next: boolean) => {
    writeConfirmActions(next, defaultPreferenceStorage());
    setEnabled(next);
  }, []);
  return [enabled, choose];
};

// ---------------------------------------------------------------------------
// Prompts while the reader is on the History page
// ---------------------------------------------------------------------------

export const DEFER_WHILE_READING_KEY = "ie_defer_while_reading";

/**
 * Whether another seat's decision or a battle/result report holds its prompts
 * while this reader is on the History page.  On by default: the Log is read
 * history, and a report raised mid-read covers it (or, on a phone, drags the
 * sheet away from it); the report waits and raises once the reader leaves.
 */
export const DEFAULT_DEFER_WHILE_READING = true;

export const readDeferWhileReading = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): boolean => {
  try {
    if (!storage) return DEFAULT_DEFER_WHILE_READING;
    return storage.getItem(DEFER_WHILE_READING_KEY) !== "off";
  } catch {
    return DEFAULT_DEFER_WHILE_READING;
  }
};

export const writeDeferWhileReading = (
  enabled: boolean,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(DEFER_WHILE_READING_KEY, enabled ? "on" : "off");
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

/** React state bound to the persisted history-prompt preference. */
export const useDeferWhileReading = (): [boolean, (enabled: boolean) => void] => {
  const [enabled, setEnabled] = useState<boolean>(() => readDeferWhileReading(defaultPreferenceStorage()));
  const choose = useCallback((next: boolean) => {
    writeDeferWhileReading(next, defaultPreferenceStorage());
    setEnabled(next);
  }, []);
  return [enabled, choose];
};

// ---------------------------------------------------------------------------
// The Orders panel's refused actions
// ---------------------------------------------------------------------------

export const SHOW_UNAVAILABLE_KEY = "ie_show_unavailable";

/**
 * Whether the Orders panel's "unavailable" fold starts open.  Closed by default: a
 * typical space refuses ten of twelve rows and the reasons are reference material;
 * rows are only folded, so the printed restriction stays one tap away.
 */
export const DEFAULT_SHOW_UNAVAILABLE = false;

export const readShowUnavailable = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): boolean => {
  try {
    if (!storage) return DEFAULT_SHOW_UNAVAILABLE;
    const stored = storage.getItem(SHOW_UNAVAILABLE_KEY);
    return stored === "open";
  } catch {
    return DEFAULT_SHOW_UNAVAILABLE;
  }
};

export const writeShowUnavailable = (
  open: boolean,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(SHOW_UNAVAILABLE_KEY, open ? "open" : "closed");
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

// ---------------------------------------------------------------------------
// The map's presentation: the printed sheet, or the 3D table
// ---------------------------------------------------------------------------

export type MapViewMode = "sheet" | "table";

export const MAP_VIEW_KEY = "ie_map_view";
export const TABLE_ART_KEY = "ie_table_art";
export const TABLE_TOKENS_KEY = "ie_table_tokens";

export const DEFAULT_MAP_VIEW: MapViewMode = "table";
/** The physical table is the 3D view's default material. */
export const DEFAULT_TABLE_ART: TableArt = "felt";
/**
 * Counters stand as cardboard standees by default, the table's original reading;
 * `flat` lays the printed face on the sheet like a physical counter.
 */
export const DEFAULT_TABLE_TOKENS: TableTokenStyle = "standee";

export const readMapView = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
  fallback: MapViewMode = DEFAULT_MAP_VIEW,
): MapViewMode => {
  try {
    const saved = storage?.getItem(MAP_VIEW_KEY);
    return saved === "sheet" || saved === "table" ? saved : fallback;
  } catch {
    return fallback;
  }
};

export const writeMapView = (
  view: MapViewMode,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(MAP_VIEW_KEY, view);
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

export const useMapView = (phone = false): [MapViewMode, (view: MapViewMode) => void] => {
  const [view, setView] = useState<MapViewMode>(() => readMapView(defaultPreferenceStorage(),
    phone || typeof window === "undefined" ? "sheet" : DEFAULT_MAP_VIEW));
  const choose = useCallback((next: MapViewMode) => {
    writeMapView(next, defaultPreferenceStorage());
    setView(next);
  }, []);
  return [view, choose];
};

export const readTableArt = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): TableArt => {
  try {
    return storage?.getItem(TABLE_ART_KEY) === "paper" ? "paper" : DEFAULT_TABLE_ART;
  } catch {
    return DEFAULT_TABLE_ART;
  }
};

export const writeTableArt = (
  art: TableArt,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(TABLE_ART_KEY, art);
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

export const useTableArt = (): [TableArt, (art: TableArt) => void] => {
  const [art, setArt] = useState<TableArt>(() => readTableArt(defaultPreferenceStorage()));
  const choose = useCallback((next: TableArt) => {
    writeTableArt(next, defaultPreferenceStorage());
    setArt(next);
  }, []);
  return [art, choose];
};

// ---------------------------------------------------------------------------
// Direct token movement: click one of your counters, then its destination
// ---------------------------------------------------------------------------

export const DIRECT_MOVE_KEY = "ie_direct_move";

export const DEFAULT_DIRECT_MOVE = true;

export const readDirectMove = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): boolean => {
  try {
    return storage?.getItem(DIRECT_MOVE_KEY) !== "off";
  } catch {
    return DEFAULT_DIRECT_MOVE;
  }
};

export const writeDirectMove = (
  enabled: boolean,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(DIRECT_MOVE_KEY, enabled ? "on" : "off");
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

/** React state bound to the persisted direct-movement preference. */
export const useDirectMove = (): [boolean, (enabled: boolean) => void] => {
  const [enabled, setEnabled] = useState<boolean>(() => readDirectMove(defaultPreferenceStorage()));
  const choose = useCallback((next: boolean) => {
    writeDirectMove(next, defaultPreferenceStorage());
    setEnabled(next);
  }, []);
  return [enabled, choose];
};

export const readTableTokens = (
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): TableTokenStyle => {
  try {
    return storage?.getItem(TABLE_TOKENS_KEY) === "flat" ? "flat" : DEFAULT_TABLE_TOKENS;
  } catch {
    return DEFAULT_TABLE_TOKENS;
  }
};

export const writeTableTokens = (
  style: TableTokenStyle,
  storage: PreferenceStorage | null = defaultPreferenceStorage(),
): void => {
  try {
    storage?.setItem(TABLE_TOKENS_KEY, style);
  } catch {
    // Cosmetic: a failed write must never stop play.
  }
};

export const useTableTokens = (): [TableTokenStyle, (style: TableTokenStyle) => void] => {
  const [style, setStyle] = useState<TableTokenStyle>(() => readTableTokens(defaultPreferenceStorage()));
  const choose = useCallback((next: TableTokenStyle) => {
    writeTableTokens(next, defaultPreferenceStorage());
    setStyle(next);
  }, []);
  return [style, choose];
};
