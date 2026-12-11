/**
 * Stack summary for the map's unit tokens (pure, no React): a stable, ordered list of (power,
 * kind, reduced) groups, so a stack always paints in the same order and identical counters
 * collapse into one entry with a count. The map draws the top few plus a `+N` marker.
 */
import type {Power, SpaceId, Unit, UnitKind} from "../types";
import {type OttomanArmyFlavor, ottomanArmyVariantOf} from "../engine/ottomanArmy";
import {type UkArmyVariant, ukArmyVariantOf} from "../engine/ukArmy";
import {POWER_KEYS} from "./boardHelpers";

/** One counter group standing on a space: same owner, kind, state and UK family. */
export interface StackEntry {
  power: Power;
  kind: UnitKind;
  /** How many units of this (power, kind, reduced, variant) are in the stack. */
  count: number;
  /** True when these counters have taken a step loss (one step left). */
  reduced: boolean;
  /** The printed UK army family; absent for every other counter. */
  variant?: UkArmyVariant;
  /** The printed Ottoman army family; absent for every other counter. */
  ottoman?: OttomanArmyFlavor;
}

/** The shapes a counter can print as. */
export type TokenShape = "army" | "elite" | "ef" | "ship" | "fort";

/**
 * Fixed kind order: the rulebook's counter family order then the navy; an unlisted kind sorts
 * last so a new counter never jumps printed ones.
 */
const KIND_ORDER: UnitKind[] = [
  "army",
  "reserveArmy",
  "eliteCorps",
  "expeditionary",
  "squadron",
  "dreadnought",
];

/** Where a kind sits in the printed counter family order (unknown kinds last). */
export const kindRank = (kind: UnitKind): number => {
  const index = KIND_ORDER.indexOf(kind);
  return index < 0 ? KIND_ORDER.length : index;
};

/** Printed UK family order: the 1st British Army first, then British/Indian/CW. */
const UK_VARIANT_ORDER: readonly UkArmyVariant[] = ["first", "british", "indian", "cw"] as const;

const variantRank = (variant: UkArmyVariant | undefined): number => {
  if (variant === undefined) return -1;
  const index = UK_VARIANT_ORDER.indexOf(variant);
  return index < 0 ? UK_VARIANT_ORDER.length : index;
};

/** Printed Ottoman family order: Turkish armies before Arab armies. */
const OTTOMAN_VARIANT_ORDER: readonly OttomanArmyFlavor[] = ["turkish", "arab"] as const;

const ottomanRank = (variant: OttomanArmyFlavor | undefined): number =>
  variant === undefined ? -1 : OTTOMAN_VARIANT_ORDER.indexOf(variant);

/**
 * The shape `UnitToken` draws: `reserveArmy` is a square printing "R", squadrons and
 * dreadnoughts share the ship hull, every other kind draws as an army square. `fort` stays in
 * `TokenShape` for the map's hexagon.
 */
export const tokenKindOf = (kind: UnitKind): TokenShape => {
  switch (kind) {
    case "eliteCorps": return "elite";
    case "expeditionary": return "ef";
    case "squadron":
    case "dreadnought": return "ship";
    default: return "army";
  }
};

/**
 * True for single-step counters; exported because the hover card (`spaceFacts.ts`) also lists
 * minor counters and "reduced" must mean the same thing there.
 */
export const isOneStep = (kind: UnitKind): boolean =>
  kind === "eliteCorps" || kind === "expeditionary";

/**
 * Group the units on `space` by (power, kind, reduced) in `POWER_KEYS`, kind, variant and
 * full-before-reduced order; nothing is capped — the map decides. Minor, rebel and US/Italian
 * counters have no token colour, so the space overlay shows them.
 */
export const stackSummary = (units: Unit[], space: SpaceId): StackEntry[] => {
  const groups = new Map<string, StackEntry>();
  for (const unit of units) {
    if (unit.space !== space) continue;
    if (!(POWER_KEYS as string[]).includes(unit.owner)) continue;
    const reduced = isOneStep(unit.kind) ? false : unit.steps <= 1;
    const variant = ukArmyVariantOf(unit) ?? undefined;
    const ottoman = ottomanArmyVariantOf(unit) ?? undefined;
    const key = `${unit.owner}|${unit.kind}|${reduced ? "r" : "f"}|${variant ?? ""}|${ottoman ?? ""}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(key, {
        power: unit.owner as Power,
        kind: unit.kind,
        count: 1,
        reduced,
        ...(variant === undefined ? {} : {variant}),
        ...(ottoman === undefined ? {} : {ottoman}),
      });
    }
  }

  const powerRank = (power: Power): number => {
    const index = POWER_KEYS.indexOf(power);
    return index < 0 ? POWER_KEYS.length : index;
  };
  return [...groups.values()].sort((a, b) =>
    powerRank(a.power) - powerRank(b.power) ||
    kindRank(a.kind) - kindRank(b.kind) ||
    variantRank(a.variant) - variantRank(b.variant) ||
    ottomanRank(a.ottoman) - ottomanRank(b.ottoman) ||
    Number(a.reduced) - Number(b.reduced));
};

/**
 * The unit ids behind one painted counter group.  The map shows aggregate
 * counters, but a move takes concrete units, so a direct click on a counter
 * must recover exactly the units `stackSummary` counted there — same owner,
 * kind, step, UK/Ottoman family, same space.
 */
export const unitsOfEntry = (units: Unit[], space: SpaceId, entry: StackEntry): string[] => {
  const reducedOf = (unit: Unit): boolean => (isOneStep(unit.kind) ? false : unit.steps <= 1);
  return units
    .filter((unit) =>
      unit.space === space &&
      unit.owner === entry.power &&
      unit.kind === entry.kind &&
      reducedOf(unit) === entry.reduced &&
      (ukArmyVariantOf(unit) ?? undefined) === entry.variant &&
      (ottomanArmyVariantOf(unit) ?? undefined) === entry.ottoman)
    .map((unit) => unit.id)
    .sort();
};
