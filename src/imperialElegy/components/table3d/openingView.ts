import {SPACES} from "../../constant/spaces";
import {theatreOf} from "../map-geometry";
import type {BoardBox} from "./camera";
import type {SpaceId} from "../../types";

/**
 * The opening camera box for the 3D table.  The printed sheet also carries
 * panels, tracks and the far-eastern/Atlantic insets; fitting the whole sheet
 * made the capital's pieces a few pixels across on first paint.  Like the 2D
 * sheet, a live seat opens on its capital's theatre (unless a specific atlas
 * section or explicit request already owns the frame).  Reset/Whole table still
 * frame the whole paper.
 */
export const openingTableBox = (
  homeCapital: SpaceId | null | undefined,
  section: BoardBox | null,
  paperBox: BoardBox,
): BoardBox => {
  if (section !== null) return section;
  const capital = homeCapital ? SPACES[homeCapital] : undefined;
  if (!capital) return paperBox;
  const theatre = theatreOf(capital);
  return theatre.id === "all" ? paperBox : theatre.box;
};
