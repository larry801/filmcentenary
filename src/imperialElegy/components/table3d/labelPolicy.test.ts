/** The 3D table's name policy: no all-space fallback, selection and targets first. */
import type {SpaceId} from "../../types";
import {
  TABLE_CLOSE_DISTANCE,
  TABLE_LABEL_FAR_LIMIT,
  TABLE_LABEL_LIMIT,
  tableLabelCandidates,
} from "./labelPolicy";

const ids = (prefix: string, count: number): SpaceId[] =>
  Array.from({length: count}, (_, index) => `${prefix}${index}`);

describe("the 3D table's name policy", () => {
  it("keeps selection, targets and the home capital in front", () => {
    const shown = tableLabelCandidates({
      selected: "berlin",
      targets: ["saxony", "bavaria"],
      homeCapital: "berlin",
      farAnchors: ["london", "paris"],
      capitals: ids("cap", 30),
      stacks: ids("stack", 30),
      distance: 2,
    });
    expect(shown.slice(0, 3)).toEqual(["berlin", "saxony", "bavaria"]);
    expect(new Set(shown).size).toBe(shown.length);
  });

  it("shows stacks and capitals at close range, capped", () => {
    const shown = tableLabelCandidates({
      selected: null,
      targets: [],
      homeCapital: null,
      farAnchors: ["london"],
      capitals: ["vienna", "paris"],
      stacks: ids("stack", 40),
      distance: TABLE_CLOSE_DISTANCE - 0.01,
    });
    expect(shown.length).toBe(TABLE_LABEL_LIMIT);
    expect(shown).toContain("vienna");
    expect(shown).toContain("paris");
    // Only the stacking spaces and capitals; never an empty non-capital.
    expect(shown.every((id) => id.startsWith("stack") || id === "vienna" || id === "paris")).toBe(true);
  });

  it("falls back to the major capitals at the overview, never to every name", () => {
    const shown = tableLabelCandidates({
      selected: null,
      targets: [],
      homeCapital: "berlin",
      farAnchors: ["london", "paris", "vienna", "st-petersburg", "istanbul", "berlin"],
      capitals: ids("cap", 30),
      stacks: ids("stack", 30),
      distance: TABLE_CLOSE_DISTANCE + 1,
    });
    expect(shown).toEqual(["berlin", "istanbul", "london", "paris", "st-petersburg", "vienna"]);
    expect(shown.length).toBe(TABLE_LABEL_FAR_LIMIT);
    expect(shown.some((id) => id.startsWith("stack"))).toBe(false);
  });

  it("never drops a target to honour the cap", () => {
    const targets = ids("target", 8);
    const shown = tableLabelCandidates({
      selected: "berlin",
      targets,
      homeCapital: "berlin",
      farAnchors: ["london"],
      capitals: [],
      stacks: [],
      distance: 1,
    });
    expect(shown.slice(0, 9)).toEqual(["berlin", ...targets]);
  });
});
