import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The full-screen map is a body-class layout mode whose contract is the cascade:
 * the stylesheet — not a component — hides the app bar, track strip, footer and
 * desktop hand and gives the board the viewport height.  Rules are read by a
 * brace-depth parser, so one leaving its `body.ie-map-fullscreen` scope fails here.
 */

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

interface Rule {
  /** The rule's own selector text, whitespace-collapsed. */
  selector: string;
  /** The enclosing at-rule / rule selectors, outermost first. */
  ancestors: string[];
  declarations: {property: string; value: string}[];
}

/** Every rule in `css`, in source order, with its enclosing blocks. */
const rules = (css: string): Rule[] => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Rule[] = [];
  const open: {selector: string; declarations: Rule["declarations"]}[] = [];
  let buffer = "";
  for (const char of withoutComments) {
    if (char === "{") {
      open.push({selector: buffer.trim().replace(/\s+/g, " "), declarations: []});
      buffer = "";
      continue;
    }
    if (char === "}") {
      const block = open.pop();
      if (block === undefined) continue;
      // Enclosing blocks are recorded so an `@media` can be asserted as a scope.
      out.push({...block, ancestors: open.map((entry) => entry.selector)});
      if (open.length > 0) {
        open[open.length - 1].declarations.push({
          property: "/* block */", value: block.selector,
        });
      }
      buffer = "";
      continue;
    }
    if (char === ";") {
      const declaration = buffer.trim();
      buffer = "";
      if (declaration === "" || open.length === 0) continue;
      const colon = declaration.indexOf(":");
      if (colon <= 0) continue;
      open[open.length - 1].declarations.push({
        property: declaration.slice(0, colon).trim(),
        value: declaration.slice(colon + 1).trim(),
      });
      continue;
    }
    buffer += char;
  }
  return out;
};

/**
 * Rules whose selector contains `needle`; nested blocks are recorded as
 * `{property: "/* block *\/", value: selector}`, enough to assert their scope.
 */
const declarations = (css: string, needle: string, property: string): Rule[] =>
  rules(css).filter((rule) =>
    rule.declarations.some((entry) => entry.property === property && rule.selector.includes(needle)));

/** The declarations of the one rule whose selector is exactly `selector`. */
const ruleFor = (css: string, selector: string): {property: string; value: string}[] => {
  const found = rules(css).filter((rule) => rule.selector === selector);
  return found.flatMap((rule) => rule.declarations);
};

const shell = readStyle("20-shell.css");
const map = readStyle("50-map.css");
const phone = readStyle("90-phone.css");

describe("full-screen map: the body class carries the mode", () => {
  test("the site app bar is hidden by the body class", () => {
    expect(ruleFor(shell, "body.ie-map-fullscreen .MuiAppBar-root"))
      .toContainEqual({property: "display", value: "none"});
  });

  test("the track strip and the map footer step aside", () => {
    expect(ruleFor(shell, "body.ie-map-fullscreen .ie-track-strip"))
      .toContainEqual({property: "display", value: "none"});
    expect(ruleFor(shell, "body.ie-map-fullscreen .ie-map-footer"))
      .toContainEqual({property: "display", value: "none"});
  });

  test("the board and the hotseat shell take the whole viewport", () => {
    // `.ie-board` and `.ie-local` both carry the 48 px offset and must grow.
    const rule = rules(shell).find((entry) =>
      entry.selector.includes("body.ie-map-fullscreen") &&
      entry.selector.includes(".ie-board") &&
      entry.selector.includes(".ie-local"));
    expect(rule).toBeDefined();
    expect(rule!.declarations).toContainEqual({property: "height", value: "100dvh"});
  });

  test("the desktop hand is the same left drawer in the mode", () => {
    // The hand's geometry lives once, in `40-cards.css`, as a table-anchored
    // left drawer; the mode adds no hand rule of its own, and the old bottom
    // sheet (display: none closed, absolute sheet open) is gone.
    expect(rules(shell).filter((entry) => entry.selector.includes(".ie-hand-tray"))).toEqual([]);
    // Only the spectator row needs the mode to step aside.
    expect(ruleFor(shell, "body.ie-map-fullscreen .ie-private-info"))
      .toContainEqual({property: "display", value: "none"});
  });

  test("the table collapses to the map alone", () => {
    expect(ruleFor(shell, "body.ie-map-fullscreen .ie-table"))
      .toContainEqual({property: "grid-template-areas", value: '"map"'});
  });

  test("the floating bar is a column down the map's left edge, under the drawers", () => {
    const hud = ruleFor(shell, ".ie-map-hud");
    expect(hud).toContainEqual({property: "position", value: "absolute"});
    expect(hud).toContainEqual({property: "left", value: "8px"});
    // Stacked like the map's own controls, not a horizontal bar.
    expect(hud).toContainEqual({property: "flex-direction", value: "column"});
    expect(hud).toContainEqual({property: "gap", value: "4px"});
    // One anchor only: a bar with both `left` and `right` would stretch.
    expect(hud.some((entry) => entry.property === "right")).toBe(false);
    // Above the map's own controls (6-9), below the Orders drawer (30).
    const zIndex = Number.parseInt(hud.find((entry) => entry.property === "z-index")?.value ?? "", 10);
    expect(zIndex).toBeGreaterThan(9);
    expect(zIndex).toBeLessThan(30);
  });

  test("the bar hangs from the top corner in full screen and from the bottom otherwise", () => {
    // The five docks take the left edge from the top in the mode; with a drawer
    // up (or outside the mode) the column keeps the bottom-left corner, above
    // the legend, so it never sits under the drawer.
    expect(ruleFor(shell, '.ie-map-hud[data-stack="top"]'))
      .toContainEqual({property: "top", value: "8px"});
    expect(ruleFor(shell, '.ie-map-hud[data-stack="top"]'))
      .toContainEqual({property: "bottom", value: "auto"});
    expect(ruleFor(shell, '.ie-map-hud[data-stack="bottom"]'))
      .toContainEqual({property: "bottom", value: "8px"});
    // The cards are a two-column grid: twelve cards stay a block, not a column.
    const cards = ruleFor(shell, ".ie-map-hud-hand");
    expect(cards).toContainEqual({property: "display", value: "grid"});
    expect(cards).toContainEqual({property: "grid-template-columns", value: "repeat(2, minmax(0, 1fr))"});
  });

  test("one width variable is shared by the bar, the framing bar and the legend", () => {
    // The docks and the cards are one column of chips: everything the map draws
    // in that column's row reads `--ie-hud-inset` from the shell.
    expect(ruleFor(shell, ":root")).toContainEqual({property: "--ie-hud-inset", value: "156px"});
    expect(ruleFor(phone, ":root")).toContainEqual({property: "--ie-hud-inset", value: "52px"});
    expect(ruleFor(map, '.ie-map-stage[data-hud-docked="true"] .ie-map-wrap > .ie-map-legend'))
      .toContainEqual({property: "padding-left", value: "var(--ie-hud-inset)"});
    // The mode's column owns the left edge: the framing row starts to its right,
    // and so do its popovers (a drawer's own width is already in `--ie-map-inset`).
    expect(ruleFor(map, '.ie-map-stage[data-hud-docked="true"] .ie-map-views'))
      .toContainEqual({property: "left", value: "calc(var(--ie-map-inset) + var(--ie-hud-inset))"});
    for (const part of [".ie-map-menu", ".ie-map-picker-slot"]) {
      const clear = rules(map).find((entry) =>
        entry.selector.startsWith('.ie-map-stage[data-hud-docked="true"]') && entry.selector.includes(part));
      expect(clear?.declarations).toContainEqual({
        property: "left", value: "calc(var(--ie-map-inset) + var(--ie-hud-inset))",
      });
    }
  });

  test("a dock opened from the bar prints its body alone in the drawer", () => {
    // The drawer's chrome (the summary bar, the tab strip, the tabs) steps aside
    // for a dock; the bar's lit chip is the way back.
    // The sheet groups selectors one per line, and the suite collapses whitespace.
    const chrome = rules(shell).filter((entry) =>
      entry.selector.includes('.ie-turn-slot[data-dock="true"]') &&
      entry.declarations.some((declaration) => declaration.property === "display" && declaration.value === "none"));
    expect(chrome).toHaveLength(1);
    for (const part of [".ie-dock-bar", ".ie-turn-tabs"]) {
      expect(chrome[0].selector).toContain(part);
    }
    // The phase actions stay reachable: hiding the turn head in a dock strands
    // the table with no Ready / Pass / End turn control (the desktop Orders drawer
    // opens on a dock body).
    expect(chrome[0].selector).not.toContain(".ie-turn-head");
  });

  test("the map's legend reserves the column's width", () => {
    // The bar and the legend share the map's bottom edge; without the inset the
    // bar covers the legend's ⓘ button (the click test caught it). One variable
    // serves the column in both modes.
    // Only the mode's column (which owns the corner) pushes the legend across;
    // outside it the bar floats above the legend's own row.
    const normal = ruleFor(map, '.ie-map-stage[data-hud-docked="true"] .ie-map-wrap > .ie-map-legend');
    expect(normal).toContainEqual({property: "padding-left", value: "var(--ie-hud-inset)"});
    expect(rules(map).filter((entry) =>
      entry.selector.includes("body.ie-map-fullscreen") &&
      entry.selector.includes(".ie-map-legend"))).toEqual([]);
  });
});

describe("full-screen map: the table always fills the viewport", () => {
  // Two *chrome* overrides would shrink the map in the mode (a short desktop's
  // `display: block` board, a phone's flex table); both are undone in
  // `90-phone.css`, the last-imported sheet, so they win by source order too.
  const fullscreenShell = rules(phone).filter((rule) =>
    rule.selector.includes("body.ie-map-fullscreen"));

  test("a short desktop keeps the board a one-row grid", () => {
    const short = fullscreenShell.find((rule) =>
      rule.selector === "body.ie-map-fullscreen .ie-board" &&
      rule.ancestors.join(" ").includes("max-height: 699px"));
    expect(short).toBeDefined();
    expect(short!.declarations).toContainEqual({property: "display", value: "grid"});
    expect(short!.declarations).toContainEqual({property: "height", value: "100dvh"});
    expect(short!.declarations).toContainEqual({property: "overflow", value: "clip"});
  });

  test("a phone keeps the table a grid, so the dock stays in the viewport", () => {
    const table = fullscreenShell.find((rule) =>
      rule.selector === "body.ie-map-fullscreen .ie-table" &&
      rule.ancestors.join(" ").includes("max-width: 767px"));
    expect(table).toBeDefined();
    expect(table!.declarations).toContainEqual({property: "display", value: "grid"});
    expect(table!.declarations).toContainEqual({
      property: "grid-template-areas", value: '"map" "hand"',
    });
    const dock = fullscreenShell.find((rule) => rule.selector === "body.ie-map-fullscreen .ie-mobile-dock");
    expect(dock).toBeDefined();
    expect(dock!.declarations).toContainEqual({property: "grid-area", value: "hand"});
  });
});

describe("full-screen map: the phone", () => {
  test("the bar sits at the map's bottom-left, under the dock's stacking", () => {
    const hud = ruleFor(phone, ".ie-map-hud");
    // The bar is inside the stage, which already ends above the dock, so it
    // needs no dock-height offset.
    expect(hud.find((entry) => entry.property === "bottom")?.value).toBe("8px");
    expect(hud.find((entry) => entry.property === "left")?.value).toBe("6px");
    expect(Number.parseInt(hud.find((entry) => entry.property === "z-index")?.value ?? "", 10)).toBeLessThan(9);
  });

  test("the scrollable legend reserves the bar's width", () => {
    const padded = rules(phone).filter((entry) =>
      entry.selector.includes("data-hud") && entry.selector.includes(".ie-map-legend") &&
      entry.declarations.some((declaration) => declaration.property === "padding-left"));
    expect(padded.length).toBeGreaterThanOrEqual(1);
    for (const entry of padded) {
      expect(entry.declarations).toContainEqual({property: "padding-left", value: "var(--ie-hud-inset)"});
    }
  });

  test("the menu is a sheet under the framing bar", () => {
    const menu = ruleFor(phone, ".ie-map-menu");
    expect(menu).toContainEqual({property: "left", value: "6px"});
    expect(menu).toContainEqual({property: "right", value: "6px"});
  });

  test("the atlas-sheet chips are no longer hidden at phone width", () => {
    // The old `@media (max-width: 460px) { .ie-map-sections { display: none } }`.
    for (const rule of declarations(phone, ".ie-map-sections", "display")) {
      expect(rule.declarations.find((entry) => entry.property === "display")?.value).not.toBe("none");
    }
  });
});

describe("one header while a board is mounted", () => {
  test("the site app bar steps aside for the board's status row", () => {
    expect(ruleFor(shell, "body.ie-chrome-merged .MuiAppBar-root"))
      .toContainEqual({property: "display", value: "none"});
  });

  test("the board and the hotseat shell take back the bar's 48 px", () => {
    const grown = rules(shell).find((entry) =>
      entry.selector.includes("body.ie-chrome-merged") &&
      entry.selector.includes(".ie-board") &&
      entry.selector.includes(".ie-local"));
    expect(grown).toBeDefined();
    expect(grown!.declarations).toContainEqual({property: "height", value: "100dvh"});
    expect(ruleFor(shell, "body.ie-chrome-merged .ie-local-setup"))
      .toContainEqual({property: "min-height", value: "100dvh"});
  });
});

describe("the framing bar stays three controls", () => {
  test("the menu row and the full-screen chip are styled as bar controls", () => {
    expect(ruleFor(map, ".ie-map-menu-row")).toContainEqual({property: "display", value: "flex"});
    expect(ruleFor(map, ".ie-view-fullscreen")).toContainEqual({property: "display", value: "inline-flex"});
  });

  test("no rule keys off `.ie-map-fullscreen` as an element class", () => {
    // `.ie-map-fullscreen` is the body-class hook: a bare
    // `.ie-map-fullscreen { display: inline-flex }` also matches
    // `body.ie-map-fullscreen` and collapses the page to zero width (the bug this
    // keeps out).  Such rules must be qualified by `body` — as an ancestor
    // (`body.ie-map-fullscreen …`) or, for a rule that says what the page is
    // outside the mode, as `body:not(.ie-map-fullscreen)`.
    for (const css of [shell, map, phone]) {
      for (const rule of rules(css)) {
        if (!rule.selector.includes("ie-map-fullscreen")) continue;
        for (const part of rule.selector.split(",")) {
          const selector = part.trim();
          if (!selector.includes("ie-map-fullscreen")) continue;
          expect(selector).toMatch(/^body(\.ie-map-fullscreen\b|:not\(\.ie-map-fullscreen\))/);
        }
      }
    }
  });
});
