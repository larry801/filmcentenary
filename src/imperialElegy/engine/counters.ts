import {ImperialElegyState, Power, PowerOrMinor, POWERS, Unit, UnitKind} from "../types";
import {type OttomanArmyFlavor, ottomanArmyVariantOf} from "./ottomanArmy";
import {type UkArmyFlavor, ukArmyFlavorOf} from "./ukArmy";

/**
 * Rule 4.2 — counter limits: "Players and non-player powers are limited to the number
 * of counters they have", and GE/AU/OT have "a counter limit of 2 squadrons and 2
 * dreadnoughts" until an event grants more (the NAR counters).
 *
 * The chart below is transcribed from `public/imperial-elegy/charts/counter-count.png`;
 * its naval row is the *physical* maximum, while `navalCounterLimit` returns the
 * effective limit until A092 or GE unification. No cap below the chart is invented.
 */

export type CounterKind = "army" | "reserveArmy" | "eliteCorps" | "expeditionary" | "squadron" | "dreadnought";

export interface NavalCounterLimit {
  squadrons: number | null;
  dreadnoughts: number | null;
}

export interface CounterPool {
  army: number | null;
  reserveArmy: number | null;
  eliteCorps: number | null;
  expeditionary: number | null;
  squadron: number | null;
  dreadnought: number | null;
}

/** One player row of the published counter chart. */
export interface PlayerCounterChart {
  standingArmies: number;
  reserveArmies: number;
  /** Special standing armies: UK Indian/Commonwealth, OT Arab. */
  specialStandingArmies: number;
  specialReserveArmies: number;
  eliteCorps: number;
  expeditionary: number;
  squadrons: number;
  dreadnoughts: number;
}

/** The transcribed player rows of `counter-count.png` (special split from its footnotes). */
export const PLAYER_COUNTER_CHART: Readonly<Record<Power, PlayerCounterChart>> = {
  GE: {standingArmies: 5, reserveArmies: 11, specialStandingArmies: 0, specialReserveArmies: 0, eliteCorps: 4, expeditionary: 4, squadrons: 4, dreadnoughts: 4},
  UK: {standingArmies: 5, reserveArmies: 0, specialStandingArmies: 5, specialReserveArmies: 0, eliteCorps: 2, expeditionary: 5, squadrons: 6, dreadnoughts: 6},
  FR: {standingArmies: 5, reserveArmies: 9, specialStandingArmies: 0, specialReserveArmies: 0, eliteCorps: 3, expeditionary: 4, squadrons: 4, dreadnoughts: 4},
  AU: {standingArmies: 5, reserveArmies: 9, specialStandingArmies: 0, specialReserveArmies: 0, eliteCorps: 2, expeditionary: 1, squadrons: 4, dreadnoughts: 4},
  RU: {standingArmies: 5, reserveArmies: 11, specialStandingArmies: 0, specialReserveArmies: 0, eliteCorps: 2, expeditionary: 3, squadrons: 4, dreadnoughts: 4},
  OT: {standingArmies: 4, reserveArmies: 1, specialStandingArmies: 2, specialReserveArmies: 2, eliteCorps: 2, expeditionary: 1, squadrons: 4, dreadnoughts: 4},
};

/**
 * The printed UK standing-army mix. `counterPool(UK).army` is the physical total (10),
 * right as a chart ceiling but wrong for a build: 12.2 and 33.2 give each family its
 * own counters.
 */
export const UK_ARMY_COUNTERS: Readonly<Record<UkArmyFlavor, number>> = {
  british: 5,
  indian: 4,
  cw: 1,
};

export const ukArmyCounterLimit = (flavor: UkArmyFlavor): number => UK_ARMY_COUNTERS[flavor];

export const ukArmyCountersUsed = (G: ImperialElegyState, flavor: UkArmyFlavor): number =>
  Object.values(G.units).filter((unit) => ukArmyFlavorOf(unit) === flavor).length;

export const ukArmyCounterRemaining = (G: ImperialElegyState, flavor: UkArmyFlavor): number =>
  Math.max(0, UK_ARMY_COUNTERS[flavor] - ukArmyCountersUsed(G, flavor));

export const hasUkArmyCounterFor = (G: ImperialElegyState, flavor: UkArmyFlavor): boolean =>
  ukArmyCounterRemaining(G, flavor) > 0;

/**
 * The printed Ottoman standing-army mix. Reserve counters are not split, because a
 * reserve build has no printed space fixing its type; see `IMPLEMENTATION_STATUS.md`.
 */
export const OTTOMAN_STANDING_COUNTERS: Readonly<Record<OttomanArmyFlavor, number>> = {
  turkish: 4,
  arab: 2,
};

export const ottomanArmyCounterLimit = (flavor: OttomanArmyFlavor): number =>
  OTTOMAN_STANDING_COUNTERS[flavor];

export const ottomanArmyCountersUsed = (G: ImperialElegyState, flavor: OttomanArmyFlavor): number =>
  Object.values(G.units).filter(
    (unit) => unit.kind === "army" && ottomanArmyVariantOf(unit) === flavor,
  ).length;

export const ottomanArmyCounterRemaining = (G: ImperialElegyState, flavor: OttomanArmyFlavor): number =>
  Math.max(0, OTTOMAN_STANDING_COUNTERS[flavor] - ottomanArmyCountersUsed(G, flavor));

export const hasOttomanArmyCounterFor = (G: ImperialElegyState, flavor: OttomanArmyFlavor): boolean =>
  ottomanArmyCounterRemaining(G, flavor) > 0;

/**
 * The RU "Special" counter on the player chart ("RU - Trans-Siberian RR") is the
 * TSRR completion marker, **not** an army counter: 33.5's "rail 1 army along the
 * railroad per impulse" moves an existing army, so no "railroad army" is invented.
 */
export const RU_TSRR_MARKER_COUNTERS = 1;

/** Rule 4.2: the three Central Powers start with only 2 squadrons + 2 dreadnoughts. */
export const PRINTED_NAVAL_LIMIT_POWERS: readonly Power[] = ["GE", "AU", "OT"] as const;

/** 4.2 / A092: the Naval Arms Race raises the cap to four of each. */
export const NAR_NAVAL_LIMIT = 4;

/**
 * A092 Naval Arms Race: "If the Ottomans, Austria-Hungary and/or Germany receive
 * the discount, increase their naval counter limit to four squadrons and four
 * dreadnoughts." Stored as the per-power `navalLimit` flag; effect handlers should
 * call this helper for the chosen partner as well.
 */
export const raiseNavalCounterLimit = (G: ImperialElegyState, power: Power): boolean => {
  if (!PRINTED_NAVAL_LIMIT_POWERS.includes(power)) return false;
  if (G.powers[power].flags.navalLimit === NAR_NAVAL_LIMIT) return false;
  G.powers[power].flags.navalLimit = NAR_NAVAL_LIMIT;
  return true;
};

/**
 * The effective printed naval counter limit: GE's Continental Focus holds it at
 * 2/2 "until GE unifies", which unlocks the chart's 4/4 exactly like a raised
 * AU/OT limit; UK/FR/RU are limited only by their chart counters.
 */
export const navalCounterLimit = (G: ImperialElegyState, power: Power): NavalCounterLimit => {
  const chart = PLAYER_COUNTER_CHART[power];
  if (!PRINTED_NAVAL_LIMIT_POWERS.includes(power)) {
    return {squadrons: chart.squadrons, dreadnoughts: chart.dreadnoughts};
  }
  const raised = G.powers[power].flags.navalLimit === NAR_NAVAL_LIMIT;
  const unified = power === "GE" && G.powers.GE.unified === true;
  const base = raised || unified ? NAR_NAVAL_LIMIT : 2;
  return {
    squadrons: Math.min(base, chart.squadrons),
    dreadnoughts: Math.min(base, chart.dreadnoughts),
  };
};

export const countersOwned = (G: ImperialElegyState, power: Power, kind: UnitKind): number =>
  Object.values(G.units).filter((unit) => unit.owner === power && unit.kind === kind).length;

/**
 * Counters a pool kind currently consumes. An elite colonial EF is an EF counter
 * (chart note: "EFs - 1 Colonial Elite EF for GE, UK, FR, RU"), so it is charged
 * against the same pool as a regular expeditionary force.
 */
export const countersUsed = (G: ImperialElegyState, power: Power, kind: CounterKind): number => {
  if (kind === "expeditionary") {
    return (
      countersOwned(G, power, "expeditionary") + countersOwned(G, power, "eliteColonialEf")
    );
  }
  return countersOwned(G, power, kind);
};

/** Rule 4.2 pool for a **player** power; non-players use `counterPoolFor`. */
export const counterPool = (G: ImperialElegyState, power: Power): CounterPool => {
  const chart = PLAYER_COUNTER_CHART[power];
  const naval = navalCounterLimit(G, power);
  return {
    // Physical total. A UK army build must ask `hasUkArmyCounterFor` so the
    // British/Indian/CW families keep their own counters, and an Ottoman standing
    // build must ask `hasOttomanArmyCounterFor` for the Turkish/Arab split.
    army: chart.standingArmies + chart.specialStandingArmies,
    reserveArmy: chart.reserveArmies + chart.specialReserveArmies,
    eliteCorps: chart.eliteCorps,
    expeditionary: chart.expeditionary,
    squadron: naval.squadrons,
    dreadnought: naval.dreadnoughts,
  };
};

/** Remaining counters of `kind`, or null when no numeric cap is printed. */
export const counterRemaining = (
  G: ImperialElegyState,
  power: Power,
  kind: CounterKind,
): number | null => {
  const pool = counterPool(G, power)[kind];
  if (pool === null) return null;
  return Math.max(0, pool - countersUsed(G, power, kind));
};

/** Boolean guard for builds. */
export const hasCounterFor = (G: ImperialElegyState, power: Power, kind: CounterKind): boolean => {
  const remaining = counterRemaining(G, power, kind);
  return remaining === null || remaining > 0;
};

/** 4.2: the chart includes one elite colonial EF in each eligible power's EF pool. */
export const hasEliteColonialEfCounter = (G: ImperialElegyState, power: Power): boolean =>
  ["GE", "UK", "FR", "RU"].includes(power) && hasCounterFor(G, power, "expeditionary") &&
  !Object.values(G.units).some((unit) => unit.owner === power && isEliteColonialEf(unit));

// Earlier Great War tutorial saves marked the East African EF with `elite` alone.
export const isEliteColonialEf = (unit: Unit): boolean =>
  unit.kind === "eliteColonialEf" || (unit.kind === "expeditionary" && unit.elite === true);

export const canRebuildEliteColonialEf = (G: ImperialElegyState, power: Power): boolean =>
  Number(G.powers[power].flags.eliteColonialEfRebuild ?? 0) > 0 && hasEliteColonialEfCounter(G, power);

/** Powers with a transcribed chart row. */
export const COUNTER_CHART_POWERS: readonly Power[] = POWERS;

// ---- 4.2 — non-player counter pools ----

/**
 * One non-player row: unlike the player rows it does not split standing and reserve
 * armies (Poland's 22.5 split stays in `engine/poland.ts`).
 */
export interface NonPlayerCounterChart {
  armies: number;
  eliteCorps: number;
  expeditionary: number;
  squadrons: number;
  dreadnoughts: number;
  controlMarkers: number;
}

/**
 * The non-player rows of `counter-count.png` (Sardinia-Piedmont's two control markers
 * are the Two Sicilies ones flipped). Keys are the in-game owner strings, including
 * `"REBEL:<name>"`; unprinted rows (Tuscany, Egypt, …) are deliberately absent, so
 * `nonPlayerCounterPool` returns `null` rather than inventing a cap.
 */
export const NON_PLAYER_COUNTER_CHART: Readonly<Record<string, NonPlayerCounterChart>> = {
  IT: {armies: 5, eliteCorps: 0, expeditionary: 1, squadrons: 3, dreadnoughts: 1, controlMarkers: 5},
  US: {armies: 3, eliteCorps: 0, expeditionary: 0, squadrons: 2, dreadnoughts: 2, controlMarkers: 2},
  Japan: {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 2, dreadnoughts: 1, controlMarkers: 2},
  Bulgaria: {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 1},
  Serbia: {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 1},
  Greece: {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 2, dreadnoughts: 0, controlMarkers: 1},
  Belgium: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 1},
  Bosnia: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Poland: {armies: 5, eliteCorps: 1, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Bavaria: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Hanover: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Saxony: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Romania: {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  "Sardinia-Piedmont": {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 1, dreadnoughts: 0, controlMarkers: 2},
  "Two Sicilies": {armies: 2, eliteCorps: 0, expeditionary: 0, squadrons: 1, dreadnoughts: 0, controlMarkers: 0},
  Netherlands: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 1, dreadnoughts: 0, controlMarkers: 0},
  Denmark: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 1, dreadnoughts: 0, controlMarkers: 0},
  Persia: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  "Qing China": {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Ethiopia: {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  "REBEL:Zulu": {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  "REBEL:Mahdi": {armies: 1, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  Generic: {armies: 4, eliteCorps: 2, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
  "REBEL:Boxer": {armies: 3, eliteCorps: 0, expeditionary: 0, squadrons: 0, dreadnoughts: 0, controlMarkers: 0},
};

export type NonPlayerCounterKind = "army" | "eliteCorps" | "expeditionary" | "squadron" | "dreadnought";

/**
 * The non-player row a unit kind consumes, or `null`: every army-like counter takes one
 * "Armies" counter, an elite colonial EF the EF row (4.2 chart note).
 */
export const nonPlayerCounterKindFor = (kind: UnitKind): NonPlayerCounterKind | null => {
  if ((NON_PLAYER_ARMY_KINDS as readonly string[]).includes(kind)) return "army";
  if (kind === "eliteCorps") return "eliteCorps";
  if (kind === "expeditionary" || kind === "eliteColonialEf") return "expeditionary";
  if (kind === "squadron") return "squadron";
  if (kind === "dreadnought") return "dreadnought";
  return null;
};

/**
 * In-game non-player owners with no printed row on `counter-count.png`.  The
 * reference chart lists them as "not printed" rather than inventing a cap.
 */
export const NON_PLAYER_CHARTLESS_OWNERS: readonly string[] = [
  "Tuscany",
  "Papal States",
  "Egypt",
  "Morocco",
  "Korea",
  "Mexico",
];

/** The printed non-player row for an owner, or `null`. */
export const nonPlayerCounterPool = (owner: PowerOrMinor): NonPlayerCounterChart | null =>
  NON_PLAYER_COUNTER_CHART[owner] ?? null;

/** True when the chart prints a numeric cap for this owner; false keeps the pool `null`. */
export const nonPlayerCounterCapKnown = (owner: PowerOrMinor): boolean =>
  nonPlayerCounterPool(owner) !== null;

/** Unit kinds that consume a non-player "Armies" counter (Poland, minors, Italy, US, rebels). */
const NON_PLAYER_ARMY_KINDS: readonly UnitKind[] = [
  "army",
  "reserveArmy",
  "minorArmy",
  "italianArmy",
  "usArmy",
  "rebelArmy",
];

const nonPlayerCountersUsed = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: NonPlayerCounterKind,
): number => {
  if (kind === "army") {
    return Object.values(G.units).filter(
      (unit) => unit.owner === owner && NON_PLAYER_ARMY_KINDS.includes(unit.kind),
    ).length;
  }
  if (kind === "expeditionary") {
    return Object.values(G.units).filter(
      (unit) =>
        unit.owner === owner &&
        (unit.kind === "expeditionary" || unit.kind === "eliteColonialEf"),
    ).length;
  }
  return Object.values(G.units).filter((unit) => unit.owner === owner && unit.kind === kind).length;
};

/** Remaining printed counters for a non-player owner, or `null` when the chart has no row. */
export const nonPlayerCounterRemaining = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: NonPlayerCounterKind,
): number | null => {
  const chart = nonPlayerCounterPool(owner);
  if (chart === null) return null;
  const pool =
    kind === "army"
      ? chart.armies
      : kind === "squadron"
        ? chart.squadrons
        : kind === "dreadnought"
          ? chart.dreadnoughts
          : chart[kind];
  return Math.max(0, pool - nonPlayerCountersUsed(G, owner, kind));
};

/** A non-player owner still has a printed counter of `kind` (or no printed cap). */
export const nonPlayerHasCounterFor = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: NonPlayerCounterKind,
): boolean => {
  const remaining = nonPlayerCounterRemaining(G, owner, kind);
  return remaining === null || remaining > 0;
};

/** Either 4.2 pool keyed by owner, or `null` when the chart prints no row. */
export const counterPoolFor = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
): CounterPool | NonPlayerCounterChart | null =>
  (POWERS as readonly string[]).includes(owner)
    ? counterPool(G, owner as Power)
    : nonPlayerCounterPool(owner);
