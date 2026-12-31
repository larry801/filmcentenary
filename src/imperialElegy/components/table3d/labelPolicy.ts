/**
 * Which space names the 3D table prints, and in what order.
 *
 * The table used to print every name once the camera was closer than 3.4 units,
 * which buried the sheet under 145 plates.  Names now answer only the questions
 * a player reads the table for: where the selection is, where it may go, the
 * capitals and the stacks near the camera.  Pure so the policy is testable
 * without a canvas; `TableMap` still owns projection and overlap.
 */
import type {SpaceId} from "../../types";

/** Below this camera distance the table shows stacks and all capitals. */
export const TABLE_CLOSE_DISTANCE = 3.4;
/** Names at close range: selection/targets first, then capitals and stacks. */
export const TABLE_LABEL_LIMIT = 18;
/** Names at the overview: selection, targets and the major capitals only. */
export const TABLE_LABEL_FAR_LIMIT = 6;

export interface TableLabelInput {
  selected: SpaceId | null;
  /** Legal destinations, in the order the board exposes them. */
  targets: readonly SpaceId[];
  /** The seat's own capital; the opening camera frames its theatre. */
  homeCapital: SpaceId | null;
  /** Orientation anchors at the overview: the six major capitals. */
  farAnchors: readonly SpaceId[];
  /** All capitals and sub-capitals printed on the sheet (close range). */
  capitals: readonly SpaceId[];
  /** Spaces holding at least one counter (close range). */
  stacks: readonly SpaceId[];
  distance: number;
}

export const tableLabelCandidates = ({
  selected, targets, homeCapital, farAnchors, capitals, stacks, distance,
}: TableLabelInput): SpaceId[] => {
  const close = distance < TABLE_CLOSE_DISTANCE;
  // The selection and its destinations are never dropped, even when they alone
  // exceed the cap: a target without its name is not a target.
  const always = [selected, ...targets, homeCapital]
    .filter((id): id is SpaceId => id !== null);
  const ordered: SpaceId[] = [];
  const add = (id: SpaceId): void => {
    if (!ordered.includes(id)) ordered.push(id);
  };
  const fill = (source: readonly SpaceId[], limit: number): void => {
    for (const id of [...new Set(source)].sort()) {
      if (ordered.length >= limit) return;
      add(id);
    }
  };
  for (const id of always) add(id);
  if (close) {
    // Capitals take the remaining slots before stacks: a campaign can stack
    // more than the cap, and a capital that disappears behind counters would
    // cost the player the table's orientation.
    fill(capitals, TABLE_LABEL_LIMIT);
    fill(stacks, TABLE_LABEL_LIMIT);
  } else {
    fill(farAnchors, TABLE_LABEL_FAR_LIMIT);
  }
  return ordered;
};
