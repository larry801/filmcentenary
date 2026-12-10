/**
 * Tabletop correction mode — the state-correction primitives.
 *
 * This mode does **not** turn off any rule: the engine still rolls, resolves
 * battles, crisis tables, winters and every other automatic procedure.  What it
 * adds is an escape hatch for the host of an online match: a physical table may
 * have resolved something the engine could not know (or the engine may have
 * recorded a mis-clicked action), and the host can then record the real state.
 *
 * The primitives below are deliberately narrow and auditable:
 *  - every write is appended to the public `G.log` with the `tabletopAdjusted`
 *    key, carrying scope, target, field and the before/after values;
 *  - derived tracks stay derived: control changes recalculate keys and manpower
 *    through `recomputeTracks`, and naval changes refresh power projection;
 *  - hidden information is never touched: card corrections only move cards
 *    between the host's own hand and the public piles, and the card identity is
 *    masked in other seats' logs by `engine/privacy.ts`;
 *  - rules side effects are not triggered (a corrected removal does not cost GW
 *    stability, a corrected placement does not consume a counter from the box).
 *
 * The move wrappers (host / mode gate, `INVALID_MOVE`) live in `moves.ts`; the
 * functions here are pure state edits returning `true` when applied.
 */
import {
  AllianceBox,
  ImperialElegyState,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
  Unit,
  UnitKind,
} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {isBotPower, tabletopHostOf, tabletopOf} from "../configuration";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {SPACES} from "../constant/spaces";
import {cardById, isCardId} from "./deck";
import {placeUnit} from "./effects";
import {isAllianceBox} from "./italyEntry";
import {isPower, log, recomputeTracks, refreshPowerProjection, setSpaceControl} from "./rules";

/**
 * The active-seat map for one impulse.
 *
 * Normally the action phase activates exactly the power holding the impulse.
 * A tabletop match keeps the host dispatchable in every impulse so the
 * correction moves remain usable when it is not the host's turn; every rules
 * move still answers to `G.activePower` through `requireActive`.
 */
export const tabletopActiveValue = (
  G: ImperialElegyState,
  seats: readonly Power[],
): Record<string, "play"> => {
  const value: Record<string, "play"> = {};
  for (const seat of seats) value[String(POWERS.indexOf(seat))] = "play";
  if (tabletopOf(G)) {
    const host = tabletopHostOf(G);
    if (host !== null && !isBotPower(G, host)) value[String(POWERS.indexOf(host))] = "play";
  }
  return value;
};

/** The counter kinds a correction may place. */
export const TABLETOP_UNIT_KINDS: readonly UnitKind[] = [
  "army",
  "reserveArmy",
  "eliteCorps",
  "expeditionary",
  "eliteColonialEf",
  "zouave",
  "squadron",
  "dreadnought",
  "rebelArmy",
  "italianArmy",
  "usArmy",
  "minorArmy",
];

/** Unit kinds whose printed counter is single-step. */
const SINGLE_STEP_KINDS: ReadonlySet<UnitKind> = new Set<UnitKind>([
  "eliteCorps",
  "expeditionary",
  "eliteColonialEf",
  "zouave",
]);

/** Every owner a physical counter may carry. */
const TABLE_OWNERS: ReadonlySet<string> = new Set<string>([
  ...POWERS,
  ...Object.keys(MINOR_POWER_HOMES),
  "IT",
  "US",
]);

const isTabletopOwner = (value: unknown): value is PowerOrMinor =>
  typeof value === "string" && (TABLE_OWNERS.has(value) || /^REBEL:[A-Za-z0-9 _-]+$/.test(value));

const isSpace = (value: unknown): value is SpaceId =>
  typeof value === "string" && SPACES[value] !== undefined;

/** A whole number inside `[min, max]`, or null. */
const wholeIn = (value: unknown, min: number, max: number): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) return null;
  return parsed >= min && parsed <= max ? parsed : null;
};

const booleanValue = (value: unknown): boolean | null =>
  typeof value === "boolean" ? value : null;

/** Append one public, auditable correction line. */
const note = (G: ImperialElegyState, actor: Power, args: Record<string, unknown>): void => {
  log(G, actor, "tabletopAdjusted", args);
};

const maxIndustryOf = (G: ImperialElegyState, power: Power): number =>
  G.powers[power].maxIndustry ?? POWER_DEFS[power].industryCards.length - 1;

// ---------------------------------------------------------------------------
// Power displays
// ---------------------------------------------------------------------------

export type TabletopPowerField =
  | "stability"
  | "industry"
  | "vp"
  | "alliance"
  | "mpitTe"
  | "mpitTa"
  | "mpitNeutral";

export const TABLETOP_POWER_FIELDS: readonly TabletopPowerField[] = [
  "stability",
  "industry",
  "vp",
  "alliance",
  "mpitTe",
  "mpitTa",
  "mpitNeutral",
];

/**
 * Correct one figure on a player display.
 *
 * Key counts and manpower are deliberately absent: they are derived from the
 * control markers and the printed tracks, so the correction is to fix the map,
 * not the number.  `recomputeTracks` runs after any space correction.
 */
export const applyTabletopPower = (
  G: ImperialElegyState,
  actor: Power,
  power: Power,
  field: string,
  raw: unknown,
): boolean => {
  if (!isPower(power) || !TABLETOP_POWER_FIELDS.includes(field as TabletopPowerField)) return false;
  const state = G.powers[power];
  if (!state) return false;
  const key = field as TabletopPowerField;
  if (key === "alliance") {
    if (!isAllianceBox(raw)) return false;
    const from = state.alliance;
    state.alliance = raw;
    note(G, actor, {scope: "power", power, field: key, from, to: raw});
    return true;
  }
  if (key === "mpitTe" || key === "mpitTa" || key === "mpitNeutral") {
    const value = wholeIn(raw, 0, 99);
    if (value === null) return false;
    const column = key === "mpitTe" ? "te" : key === "mpitTa" ? "ta" : "neutral";
    const from = state.mpit[column];
    state.mpit[column] = value;
    note(G, actor, {scope: "power", power, field: key, from, to: value});
    return true;
  }
  if (key === "industry") {
    const value = wholeIn(raw, 0, maxIndustryOf(G, power));
    if (value === null) return false;
    const from = state.industry;
    state.industry = value;
    note(G, actor, {scope: "power", power, field: key, from, to: value});
    return true;
  }
  if (key === "vp") {
    const value = wholeIn(raw, -99, 99);
    if (value === null) return false;
    const from = state.vp;
    state.vp = value;
    note(G, actor, {scope: "power", power, field: key, from, to: value});
    return true;
  }
  const value = wholeIn(raw, 0, 6);
  if (value === null) return false;
  const from = state.stability;
  state.stability = value;
  note(G, actor, {scope: "power", power, field: key, from, to: value});
  // A stability correction is a record of what the table did; it does not
  // trigger 30.1 surrender or the display's own VP/card effects.  The host can
  // record those consequences as further corrections.
  return true;
};

// ---------------------------------------------------------------------------
// Map spaces
// ---------------------------------------------------------------------------

export type TabletopSpaceField =
  | "control"
  | "occupiedBy"
  | "influence"
  | "diplomacy"
  | "ally"
  | "trenchLine"
  | "strictNeutrality"
  | "keyTypeOverride"
  | "homeOverride";

export const TABLETOP_SPACE_FIELDS: readonly TabletopSpaceField[] = [
  "control",
  "occupiedBy",
  "influence",
  "diplomacy",
  "ally",
  "trenchLine",
  "strictNeutrality",
  "keyTypeOverride",
  "homeOverride",
];

/**
 * Correct one map-space figure.
 *
 * Control goes through `setSpaceControl` so the printed 3.4.4 cascades (Egypt's
 * three spaces, Tripoli/Benghazi) and the key/manpower tracks stay coherent.
 * Occupation is recorded separately, exactly as 15.3 distinguishes it from
 * control.
 */
export const applyTabletopSpace = (
  G: ImperialElegyState,
  actor: Power,
  space: SpaceId,
  field: string,
  raw: unknown,
): boolean => {
  if (!isSpace(space) || !TABLETOP_SPACE_FIELDS.includes(field as TabletopSpaceField)) return false;
  const state = G.spaces[space];
  if (!state) return false;
  const key = field as TabletopSpaceField;

  if (key === "control") {
    if (raw !== null && !isTabletopOwner(raw)) return false;
    const from = state.control;
    const to = raw as PowerOrMinor | null;
    setSpaceControl(G, space, to, {preserveOccupation: true});
    recomputeTracks(G);
    refreshPowerProjection(G);
    note(G, actor, {scope: "space", space, field: key, from, to});
    return true;
  }
  if (key === "occupiedBy") {
    if (raw !== null && !isTabletopOwner(raw)) return false;
    const from = state.occupiedBy ?? null;
    state.occupiedBy = raw as PowerOrMinor | null;
    note(G, actor, {scope: "space", space, field: key, from, to: raw ?? null});
    return true;
  }
  if (key === "influence" || key === "diplomacy" || key === "ally") {
    if (raw !== null && !isPower(raw)) return false;
    const from = state[key] ?? null;
    state[key] = raw as Power | null;
    note(G, actor, {scope: "space", space, field: key, from, to: raw ?? null});
    return true;
  }
  if (key === "trenchLine" || key === "strictNeutrality") {
    const value = booleanValue(raw);
    if (value === null) return false;
    const from = state[key] === true;
    state[key] = value;
    note(G, actor, {scope: "space", space, field: key, from, to: value});
    return true;
  }
  if (key === "keyTypeOverride") {
    if (raw !== null && raw !== "territorial" && raw !== "colonial") return false;
    const from = state.keyTypeOverride ?? null;
    state.keyTypeOverride = raw === null ? undefined : raw as "territorial" | "colonial";
    recomputeTracks(G);
    note(G, actor, {scope: "space", space, field: key, from, to: raw ?? null});
    return true;
  }
  if (raw !== null && !isPower(raw)) return false;
  const from = state.homeOverride ?? null;
  state.homeOverride = raw as Power | null;
  recomputeTracks(G);
  note(G, actor, {scope: "space", space, field: key, from, to: raw ?? null});
  return true;
};

/** Correct a fort marker: level 0 removes it. */
export const applyTabletopFort = (
  G: ImperialElegyState,
  actor: Power,
  space: SpaceId,
  owner: unknown,
  levelRaw: unknown,
): boolean => {
  if (!isSpace(space)) return false;
  const level = wholeIn(levelRaw, 0, 3);
  if (level === null) return false;
  if (level > 0 && !isTabletopOwner(owner)) return false;
  const state = G.spaces[space];
  if (!state) return false;
  const fromLevel = state.fort?.level ?? 0;
  if (level === 0) {
    state.fort = null;
    note(G, actor, {scope: "fort", space, field: "fort", power: null, from: fromLevel, to: 0});
    return true;
  }
  // The Indian fort's printed exemption from 20.2 degradation belongs to the
  // marker, not to the correction: keep it when the marker is already Indian.
  const indian = state.fort?.indian === true ? {indian: true as const} : {};
  state.fort = {power: owner as PowerOrMinor, level: level as 1 | 2 | 3, ...indian};
  note(G, actor, {scope: "fort", space, field: "fort", power: owner, from: fromLevel, to: level});
  return true;
};

/** Correct a pacification marker's value and its physical presence. */
export const applyTabletopPacification = (
  G: ImperialElegyState,
  actor: Power,
  space: SpaceId,
  valueRaw: unknown,
  markerRaw: unknown,
): boolean => {
  if (!isSpace(space)) return false;
  const value = wholeIn(valueRaw, 0, 3);
  const marker = booleanValue(markerRaw);
  if (value === null || marker === null) return false;
  const state = G.spaces[space];
  if (!state) return false;
  const from = state.pacification ?? 0;
  const present = marker || value > 0;
  state.pacification = value;
  state.pacificationMarker = present;
  recomputeTracks(G);
  note(G, actor, {scope: "pacification", space, field: "pacification", from, to: value, marker: present});
  return true;
};

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const repairUnitReferences = (G: ImperialElegyState, unitId: string): void => {
  // An attached elite/EF sits *on* an army.  Removing or moving the army must
  // not leave a counter pointing at a unit that is gone or elsewhere.
  for (const unit of Object.values(G.units)) {
    if (unit.attachedTo === unitId) unit.attachedTo = null;
  }
  for (const power of POWERS) {
    const box = G.powers[power];
    if (box?.reserves?.includes(unitId)) {
      box.reserves = box.reserves.filter((id) => id !== unitId);
    }
  }
};

const placeTabletopUnit = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: UnitKind,
  space: SpaceId | null,
  steps: 1 | 2,
): Unit => {
  const unit = placeUnit(G, owner, kind, space, steps);
  if (space === null && isPower(owner) && kind === "reserveArmy") {
    G.powers[owner].reserves.push(unit.id);
  }
  return unit;
};

/** Place one counter (bypassing the printed pool, because the table is truth). */
export const applyTabletopUnitAdd = (
  G: ImperialElegyState,
  actor: Power,
  ownerRaw: unknown,
  kindRaw: unknown,
  spaceRaw: unknown,
  stepsRaw: unknown,
): boolean => {
  if (!isTabletopOwner(ownerRaw) || !TABLETOP_UNIT_KINDS.includes(kindRaw as UnitKind)) return false;
  const kind = kindRaw as UnitKind;
  const space = spaceRaw === null || spaceRaw === undefined ? null : spaceRaw;
  if (space !== null && !isSpace(space)) return false;
  const requested = wholeIn(stepsRaw ?? 2, 1, 2);
  if (requested === null) return false;
  const steps = SINGLE_STEP_KINDS.has(kind) ? 1 : requested as 1 | 2;
  placeTabletopUnit(G, ownerRaw, kind, space, steps);
  recomputeTracks(G);
  refreshPowerProjection(G);
  note(G, actor, {scope: "unit", action: "add", owner: ownerRaw, kind, space, steps});
  return true;
};

/** Remove one counter from the board/boxes without a rules side effect. */
export const applyTabletopUnitRemove = (
  G: ImperialElegyState,
  actor: Power,
  unitId: unknown,
): boolean => {
  if (typeof unitId !== "string") return false;
  const unit = G.units[unitId];
  if (!unit) return false;
  const from = {owner: unit.owner, kind: unit.kind, space: unit.space ?? null};
  repairUnitReferences(G, unitId);
  const space = unit.space;
  if (space !== null && space !== undefined && G.spaces[space]) {
    const state = G.spaces[space];
    state.units = state.units.filter((id) => id !== unitId);
    if (unit.kind === "rebelArmy" && state.rebellion) {
      state.rebellion.rebels = state.rebellion.rebels.filter((id) => id !== unitId);
      if (state.rebellion.rebels.length === 0) state.rebellion = null;
    }
  }
  delete G.units[unitId];
  recomputeTracks(G);
  refreshPowerProjection(G);
  note(G, actor, {scope: "unit", action: "remove", ...from});
  return true;
};

/** Move one counter (an attached EC/EF travels with its army). */
export const applyTabletopUnitMove = (
  G: ImperialElegyState,
  actor: Power,
  unitId: unknown,
  toRaw: unknown,
): boolean => {
  if (typeof unitId !== "string") return false;
  const unit = G.units[unitId];
  if (!unit) return false;
  if (toRaw !== null && !isSpace(toRaw)) return false;
  const to = toRaw as SpaceId | null;
  if (unit.space === to) return false;
  const from = unit.space ?? null;
  // Moving an attached elite away from its army detaches it; the army itself
  // takes its attached units along below.
  if (unit.attachedTo !== undefined && unit.attachedTo !== null) unit.attachedTo = null;
  if (from !== null && G.spaces[from]) {
    G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unitId);
  }
  if (unit.owner !== undefined && isPower(unit.owner)) {
    const reserves = G.powers[unit.owner].reserves;
    if (reserves.includes(unitId)) G.powers[unit.owner].reserves = reserves.filter((id) => id !== unitId);
    if (to === null && unit.kind === "reserveArmy") G.powers[unit.owner].reserves.push(unitId);
  }
  unit.space = to;
  if (to !== null && G.spaces[to] && !G.spaces[to].units.includes(unitId)) {
    G.spaces[to].units.push(unitId);
  }
  for (const other of Object.values(G.units)) {
    if (other.attachedTo !== unitId) continue;
    if (to !== null && G.spaces[to] && !G.spaces[to].units.includes(other.id)) {
      G.spaces[to].units.push(other.id);
    }
    other.space = to;
  }
  recomputeTracks(G);
  refreshPowerProjection(G);
  note(G, actor, {scope: "unit", action: "move", owner: unit.owner, kind: unit.kind, from, to});
  return true;
};

/** Correct a counter's step count (full = 2, reduced = 1). */
export const applyTabletopUnitSteps = (
  G: ImperialElegyState,
  actor: Power,
  unitId: unknown,
  stepsRaw: unknown,
): boolean => {
  if (typeof unitId !== "string") return false;
  const unit = G.units[unitId];
  if (!unit) return false;
  const value = wholeIn(stepsRaw, 1, 2);
  if (value === null) return false;
  if (SINGLE_STEP_KINDS.has(unit.kind) && value !== 1) return false;
  if (unit.steps === value) return false;
  const from = unit.steps;
  unit.steps = value;
  note(G, actor, {scope: "unit", action: "steps", owner: unit.owner, kind: unit.kind, space: unit.space ?? null, from, to: value});
  return true;
};

/** Re-home one counter (a treaty transfer, a swapped counter, a mis-owned box). */
export const applyTabletopUnitOwner = (
  G: ImperialElegyState,
  actor: Power,
  unitId: unknown,
  ownerRaw: unknown,
): boolean => {
  if (typeof unitId !== "string" || !isTabletopOwner(ownerRaw)) return false;
  const unit = G.units[unitId];
  if (!unit) return false;
  if (unit.owner === ownerRaw) return false;
  const from = unit.owner;
  if (unit.attachedTo !== undefined && unit.attachedTo !== null) unit.attachedTo = null;
  if (isPower(unit.owner)) {
    const reserves = G.powers[unit.owner].reserves;
    if (reserves.includes(unitId)) G.powers[unit.owner].reserves = reserves.filter((id) => id !== unitId);
  }
  unit.owner = ownerRaw;
  if (unit.space === null || unit.space === undefined) {
    if (isPower(ownerRaw) && unit.kind === "reserveArmy") G.powers[ownerRaw].reserves.push(unitId);
  }
  recomputeTracks(G);
  refreshPowerProjection(G);
  note(G, actor, {scope: "unit", action: "owner", kind: unit.kind, space: unit.space ?? null, from, to: ownerRaw});
  return true;
};

// ---------------------------------------------------------------------------
// Cards (the host's own hand only)
// ---------------------------------------------------------------------------

export type TabletopCardDestination = "hand" | "discard" | "removed";

export const TABLETOP_CARD_DESTINATIONS: readonly TabletopCardDestination[] = ["hand", "discard", "removed"];

const removeFrom = (list: string[], cardId: string): string[] => list.filter((id) => id !== cardId);

/**
 * Move one card between the host's own hand and the public piles.
 *
 * Another seat's hand/home pool/goals are never touched: that would leak (or
 * invent) private information.  A card still in the deck can be pulled into the
 * hand, which is how a table fixes a physical draw the app did not see.
 */
export const applyTabletopCard = (
  G: ImperialElegyState,
  actor: Power,
  cardRaw: unknown,
  destinationRaw: unknown,
): boolean => {
  if (!isCardId(cardRaw) || !TABLETOP_CARD_DESTINATIONS.includes(destinationRaw as TabletopCardDestination)) {
    return false;
  }
  const card = cardRaw;
  const destination = destinationRaw as TabletopCardDestination;
  const hand = G.powers[actor].hand;
  const inHand = hand.includes(card);
  const inDiscard = G.discard.includes(card);
  const inRemoved = G.removed.includes(card);
  const inDeck = G.deck.includes(card);

  if (inHand) {
    if (destination === "hand") return false;
    G.powers[actor].hand = removeFrom(G.powers[actor].hand, card);
    if (destination === "removed") {
      G.removed.push(card);
    } else if (cardById(card).kind === "home") {
      // Home cards return to their owner's visible pool, never the action
      // discard (10.0: they are not part of the action deck).
      if (!G.powers[actor].homeCards.includes(card)) G.powers[actor].homeCards.push(card);
    } else {
      G.discard.push(card);
    }
    note(G, actor, {scope: "card", card, from: "hand", to: destination});
    return true;
  }
  if (destination !== "hand") return false;
  if (inDiscard) {
    G.discard = removeFrom(G.discard, card);
  } else if (inRemoved) {
    G.removed = removeFrom(G.removed, card);
  } else if (inDeck) {
    G.deck = removeFrom(G.deck, card);
  } else {
    // In another seat's private zone, or nowhere at all.
    return false;
  }
  G.powers[actor].hand.push(card);
  note(G, actor, {scope: "card", card, from: inDiscard ? "discard" : inRemoved ? "removed" : "deck", to: "hand"});
  return true;
};

// ---------------------------------------------------------------------------
// Persistent markers
// ---------------------------------------------------------------------------

type MarkerKind = "boolean" | "power" | "space" | "alliance";

/**
 * The public, once-per-game markers the table may need to flip.  Deliberately a
 * whitelist: the `persistent` bag also stores internal bookkeeping, and a raw
 * key/value editor would let a typed value silently break a later rules path.
 */
export const TABLETOP_MARKERS: Readonly<Record<string, MarkerKind>> = {
  suezCanal: "boolean",
  kielCanal: "boolean",
  machineGuns: "boolean",
  hydraulicRecoil: "boolean",
  conferenceUsed: "boolean",
  italyUnified: "boolean",
  italyIndependent: "boolean",
  otTwoElite: "boolean",
  dualMonarchy: "boolean",
  dreadnoughts: "boolean",
  suezBlockedBy: "power",
  usAlliance: "alliance",
  italyAlliance: "alliance",
  goe: "space",
  boers: "space",
};

export const TABLETOP_MARKER_KEYS: readonly string[] = Object.keys(TABLETOP_MARKERS);

/** Flip a whitelisted persistent marker and refresh the derived tracks. */
export const applyTabletopMarker = (
  G: ImperialElegyState,
  actor: Power,
  keyRaw: unknown,
  valueRaw: unknown,
): boolean => {
  if (typeof keyRaw !== "string") return false;
  const kind = TABLETOP_MARKERS[keyRaw];
  if (kind === undefined) return false;
  let value: boolean | string | null;
  if (kind === "boolean") {
    const parsed = booleanValue(valueRaw);
    if (parsed === null) return false;
    value = parsed;
  } else if (kind === "power") {
    if (valueRaw !== null && !isPower(valueRaw)) return false;
    value = valueRaw as Power | null;
  } else if (kind === "alliance") {
    if (!isAllianceBox(valueRaw)) return false;
    value = valueRaw;
  } else {
    if (valueRaw !== null && !isSpace(valueRaw)) return false;
    value = valueRaw as string | null;
  }
  const from = G.persistent[keyRaw] ?? null;
  if (value === null || value === false) delete G.persistent[keyRaw];
  else G.persistent[keyRaw] = value;
  recomputeTracks(G);
  refreshPowerProjection(G);
  note(G, actor, {scope: "marker", marker: keyRaw, from, to: value});
  return true;
};

/** True when a value is a printed alliance box (re-exported for the panel). */
export const isTabletopAllianceBox = (value: unknown): value is AllianceBox => isAllianceBox(value);
