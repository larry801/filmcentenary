/**
 * What a space holds, for the map's hover card (pure, no React).
 *
 * Reported as "地块tooltip 内容太少 只显示有几个单位": the sheet named a space
 * and the table counted its counters, so a player had to open the Orders drawer
 * to learn who held the space, what kind of key it is, whether it was
 * fortified or in supply, and which powers' counters made up the stack.
 *
 * The card reports the whole stack, including the counters `stackSummary`
 * leaves to the SVG's colours (minor powers, rebels, the US and Italy).  Those
 * have no token face, but they are on the board in plain sight, so a total that
 * skipped them disagreed with the map under the reader's pointer.
 */
import type {ImperialElegyState, PowerOrMinor, SpaceId, Unit, UnitKind} from "../types";
import {type OttomanArmyFlavor, ottomanArmyVariantOf} from "../engine/ottomanArmy";
import {type UkArmyVariant, ukArmyVariantOf} from "../engine/ukArmy";
import {POWER_KEYS} from "./boardHelpers";
import {isOneStep, kindRank, type StackEntry, stackSummary} from "./stackSummary";

/** One group of identical counters standing on a space. */
export interface SpaceUnitGroup {
  /** Every owner, not only the six major powers. */
  power: PowerOrMinor;
  kind: UnitKind;
  /** How many units share this owner, kind, state and UK family. */
  count: number;
  /** True when these counters have taken a step loss (one step left). */
  reduced: boolean;
  /** The printed UK army family; absent for every other counter. */
  variant?: UkArmyVariant;
  /** The printed Ottoman army family; absent for every other counter. */
  ottoman?: OttomanArmyFlavor;
}

/** The space's counters, sorted for the card and for the map's tokens. */
export interface SpaceFacts {
  /** Every counter in the space, of any owner. */
  total: number;
  /** The full grouping, no cap: minor powers, rebels, US and Italian included. */
  groups: SpaceUnitGroup[];
  /** The six major powers' grouping, which is what the printed tokens paint. */
  majorGroups: StackEntry[];
}

const isMajor = (owner: string): boolean => (POWER_KEYS as string[]).includes(owner);

/** Keep the printed UK counter families together in a readable order. */
const UK_VARIANT_ORDER: readonly UkArmyVariant[] = ["first", "british", "indian", "cw"] as const;
const variantRank = (variant: UkArmyVariant | undefined): number =>
  variant === undefined ? -1 : UK_VARIANT_ORDER.indexOf(variant);

/** Ottoman Turkish armies sort before Arab armies. */
const OTTOMAN_VARIANT_ORDER: readonly OttomanArmyFlavor[] = ["turkish", "arab"] as const;
const ottomanRank = (variant: OttomanArmyFlavor | undefined): number =>
  variant === undefined ? -1 : OTTOMAN_VARIANT_ORDER.indexOf(variant);

/**
 * Order the groups the way a player reads a stack: the major powers in seat
 * order (`GE`, `UK`, `FR`, `AU`, `RU`, `OT`), then everyone else — minor
 * powers, regional powers, rebels — alphabetically so the list is stable
 * between renders; then the printed counter family, then full before reduced.
 */
const compareGroups = (a: SpaceUnitGroup, b: SpaceUnitGroup): number => {
  const aMajor = isMajor(a.power);
  const bMajor = isMajor(b.power);
  if (aMajor !== bMajor) return aMajor ? -1 : 1;
  const byPower = aMajor
    ? (POWER_KEYS as string[]).indexOf(a.power) - (POWER_KEYS as string[]).indexOf(b.power)
    : String(a.power).localeCompare(String(b.power));
  return byPower ||
    kindRank(a.kind) - kindRank(b.kind) ||
    variantRank(a.variant) - variantRank(b.variant) ||
    ottomanRank(a.ottoman) - ottomanRank(b.ottoman) ||
    Number(a.reduced) - Number(b.reduced);
};

/**
 * Every counter group standing on `space`, whatever its owner.
 *
 * A stack id with no counter in `G.units` is skipped rather than counted: an
 * eliminated unit can linger in a space's id list until the next cleanup, and
 * a card that counts a counter nobody can see is worse than one that is short.
 */
export const spaceUnitGroups = (G: ImperialElegyState, space: SpaceId): SpaceUnitGroup[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const groups = new Map<string, SpaceUnitGroup>();
  for (const id of state.units) {
    const unit = G.units[id] as Unit | undefined;
    if (!unit) continue;
    // A counter listed here but sitting elsewhere is stale bookkeeping, not a
    // counter in this space.
    if (unit.space !== undefined && unit.space !== null && unit.space !== space) continue;
    // Same rule as `stackSummary`, so the card and the tokens never disagree
    // about which counters are reduced.
    const reduced = isOneStep(unit.kind) ? false : unit.steps <= 1;
    const variant = ukArmyVariantOf(unit) ?? undefined;
    const ottoman = ottomanArmyVariantOf(unit) ?? undefined;
    const key = `${unit.owner}|${unit.kind}|${reduced ? "r" : "f"}|${variant ?? ""}|${ottoman ?? ""}`;
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else groups.set(key, {
      power: unit.owner,
      kind: unit.kind,
      count: 1,
      reduced,
      ...(variant === undefined ? {} : {variant}),
      ...(ottoman === undefined ? {} : {ottoman}),
    });
  }
  return [...groups.values()].sort(compareGroups);
};

/** The card's whole answer for one space. */
export const spaceFacts = (G: ImperialElegyState, space: SpaceId): SpaceFacts => {
  const groups = spaceUnitGroups(G, space);
  return {
    total: groups.reduce((sum, group) => sum + group.count, 0),
    groups,
    // The SVG's own order and rule (majors only), reused rather than re-derived.
    majorGroups: stackSummary(Object.values(G.units ?? {}) as Unit[], space),
  };
};
