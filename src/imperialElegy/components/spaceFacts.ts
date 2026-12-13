import type {ImperialElegyState, SpaceId, Unit} from "../types";
import {isPowerKey} from "./boardHelpers";
import {groupUnits, type StackEntry} from "./stackSummary";

export type SpaceUnitGroup = StackEntry;

/** The space's counters, sorted for the card and for the map's tokens. */
export interface SpaceFacts {
  /** Every counter in the space, of any owner. */
  total: number;
  /** The full grouping, no cap: minor powers, rebels, US and Italian included. */
  groups: SpaceUnitGroup[];
  majorGroups: StackEntry[];
}

/** Every counter group standing on `space`, whatever its owner; a stack id with no counter in `G.units` is skipped as stale. */
export const spaceUnitGroups = (G: ImperialElegyState, space: SpaceId): SpaceUnitGroup[] => {
  const state = G.spaces[space];
  if (!state) return [];
  const units: Unit[] = [];
  for (const id of state.units) {
    const unit = G.units[id] as Unit | undefined;
    if (!unit) continue;
    // A counter listed here but sitting elsewhere is stale bookkeeping.
    if (unit.space !== undefined && unit.space !== null && unit.space !== space) continue;
    units.push(unit);
  }
  return groupUnits(units);
};

/** The card's whole answer for one space. */
export const spaceFacts = (G: ImperialElegyState, space: SpaceId): SpaceFacts => {
  const groups = spaceUnitGroups(G, space);
  return {
    total: groups.reduce((sum, group) => sum + group.count, 0),
    groups,
    majorGroups: groups.filter((group) => isPowerKey(group.power)),
  };
};
