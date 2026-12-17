import type {Power, SpaceDef, SpaceId, SpaceState} from "../types";
import {diplomacyHolders} from "../engine/foreignAffairs";
import {isPowerKey} from "./boardHelpers";
import {minorCounterMark} from "./stackSummary";

const FLAGS: Record<Power, string> = {
  GE: "Flag-GE.jpg", UK: "Flag-UK.jpg", FR: "Flag-Fr.jpg",
  AU: "Flag-Au.jpg", RU: "Flag-RU.jpg", OT: "Flag-OT.jpg",
};

const DIPLOMACY: Record<Power, string> = {
  GE: "GE-Influence-ally.png", UK: "UK-Influence-Blue.png", FR: "FR-Influence-Blue.png",
  AU: "AU-Ally-B.png", RU: "Ru-Influence-Blue.png", OT: "OT-Ally-B.png",
};

const MINOR_CONTROL = new Map([
  ["Belgium", "Belgium-Control-Copy.png"], ["Bosnia", "Bosnia-Control.png"],
  ["Bulgaria", "Bulgaria-Control.png"], ["CSA", "CSA-Control.png"],
  ["Greece", "Greece-Control.png"], ["Two Sicilies", "Naples-Control.png"],
  ["Romania", "Rumania-Control.png"], ["Sardinia-Piedmont", "Sardina-Piedmont-Control.png"],
  ["Serbia", "Serbia-Control.png"],
]);

export const COUNTER_NAMES = {
  control: ["Control", "控制"], influence: ["Influence", "影响力"], diplomacy: ["Diplomacy", "外交"],
  ally: ["Ally", "盟友"], occupied: ["Occupied", "占领"], neutral: ["Strict neutrality", "严格中立"],
  fort: ["Fort", "要塞"], pacification: ["Pacification", "绥靖"],
} as const;

interface SpaceCounter {
  kind: keyof typeof COUNTER_NAMES;
  owner: string | null;
  art: string | null;
  caption?: string;
  mark?: string;
}

const counterCaption = (kind: keyof typeof COUNTER_NAMES, locale: "en" | "zh_CN"): string => {
  const label = COUNTER_NAMES[kind][locale === "en" ? 0 : 1];
  return locale === "en" ? label.toUpperCase() : label;
};

const flagCounter = (kind: "control" | "occupied" | "ally", owner: string, locale: "en" | "zh_CN"): SpaceCounter => ({
  kind, owner, art: isPowerKey(owner) ? FLAGS[owner] : null,
  caption: counterCaption(kind, locale),
  mark: minorCounterMark(owner) ?? (owner === "United States" ? "US" : owner === "Italy" ? "IT" : owner),
});

export interface PlacedCounter extends SpaceCounter {
  space: SpaceId;
  x: number;
  y: number;
  size: number;
}

export interface SpaceCounterOptions {
  /**
   * 4.8 / 12.8: a minor alliance is one counter, printed on the minor's namesake
   * space; the engine writes `ally` on every space the minor controls, so the
   * caller says whether this space is the one that carries it (`allyMarkerHere`).
   */
  allyMarker?: boolean;
}

export const spaceCounters = (
  space: SpaceDef,
  state: SpaceState,
  radius: number,
  locale: "en" | "zh_CN" = "en",
  options: SpaceCounterOptions = {},
): PlacedCounter[] => {
  if (space.type === "navalBox") return [];
  const counters: SpaceCounter[] = [];
  const {control, influence, ally, occupiedBy} = state;
  if (control) {
    const art = MINOR_CONTROL.get(control);
    counters.push(art ? {kind: "control", owner: control, art} : flagCounter("control", control, locale));
  }
  if (influence) counters.push({kind: "influence", owner: influence, art: `${influence}-Influence.png`});
  for (const diplomacy of diplomacyHolders(state)) {
    counters.push({kind: "diplomacy", owner: diplomacy, art: DIPLOMACY[diplomacy]});
  }
  if (ally && options.allyMarker !== false) counters.push(flagCounter("ally", ally, locale));
  if (occupiedBy) counters.push(isPowerKey(occupiedBy)
    ? {kind: "occupied", owner: occupiedBy, art: `${occupiedBy}-Occupied.png`}
    : flagCounter("occupied", occupiedBy, locale));
  if (state.strictNeutrality) counters.push({kind: "neutral", owner: null, art: "Minor-Power-Srrictly-Neutral.png"});
  if (state.fort) counters.push({
    kind: "fort", owner: state.fort.power, art: "Fort-0.png", caption: counterCaption("fort", locale), mark: String(state.fort.level),
  });
  if (state.pacificationMarker || (state.pacification ?? 0) > 0) counters.push({
    kind: "pacification", owner: null, art: null, caption: counterCaption("pacification", locale), mark: String(state.pacification ?? 0),
  });

  const columns = Math.min(3, counters.length);
  const size = radius * (columns === 3 ? 0.76 : 1.06);
  return counters.map((counter, index) => ({
    ...counter, size, space: space.id,
    x: space.x + radius * 0.35 + (index % columns - (columns - 1) / 2) * size * 1.04,
    y: space.y - radius * 0.54 - size * (0.5 + Math.floor(index / columns) * 1.04),
  }));
};

export const counterAt = (point: {x: number; y: number}, counters: readonly PlacedCounter[]): SpaceId | undefined =>
  counters.find(({x, y, size}) => Math.abs(point.x - x) <= size / 2 && Math.abs(point.y - y) <= size / 2)?.space;

export const counterStyle = ({kind, art, caption}: SpaceCounter) => ({
  paper: kind === "ally" ? "#224e41" : kind === "pacification" ? "#603e20" : kind === "occupied" ? "#802929" : "#f6edd7",
  ink: kind === "ally" || kind === "pacification" || kind === "occupied" ? "#fff8dc" : "#2b241a",
  showMark: !art || kind === "fort",
  imageHeight: caption ? 66 : 96,
  fontSize: kind === "pacification" ? 12 : 18,
});
