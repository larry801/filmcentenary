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

  test("the desktop hand tray is a floating sheet, not a second row", () => {
    // The tray no longer owns map height: it is a sheet over the map — folded
    // hidden (the HUD's Hand button is the route), open floating clear of the HUD.
    const hidden = rules(shell).filter((entry) =>
      entry.selector.includes("body.ie-map-fullscreen .ie-hand-tray") &&
      !entry.selector.includes("data-open"));
    expect(hidden.length).toBeGreaterThan(0);
    for (const rule of hidden) {
      expect(rule.declarations).toContainEqual({property: "display", value: "none"});
      expect(rule.ancestors.join(" ")).toContain("min-width: 768px");
    }

    // `[data-open="true"]` is the hand's own attribute, so a folded tray stays clear.
    const sheet = rules(shell).filter((entry) =>
      entry.selector.includes("body.ie-map-fullscreen .ie-hand-tray[data-open=\"true\"]") &&
      !entry.selector.includes(".ie-tray-body"));
    expect(sheet.length).toBeGreaterThan(0);
    for (const rule of sheet) {
      expect(rule.declarations).toContainEqual({property: "display", value: "flex"});
      expect(rule.declarations).toContainEqual({property: "position", value: "absolute"});
      expect(rule.ancestors.join(" ")).toContain("min-width: 768px");
    }
    // Clear of the HUD (right/bottom 8 px) so its Hand button is never covered.
    const huddle = sheet.find((rule) => rule.declarations.some((entry) => entry.property === "bottom"));
    expect(huddle).toBeDefined();
    expect(Number.parseInt(huddle!.declarations.find((entry) => entry.property === "bottom")?.value ?? "", 10))
      .toBeGreaterThanOrEqual(48);
    // Above the HUD, below the Orders drawer.
    const zIndex = Number.parseInt(
      huddle!.declarations.find((entry) => entry.property === "z-index")?.value ?? "", 10);
    expect(zIndex).toBeGreaterThan(12);
    expect(zIndex).toBeLessThan(30);
  });

  test("the open desktop sheet spans the map, never a shrink-to-fit strip", () => {
    // A `.ie-table` grid item with both insets stretches, but `display: flex` made
    // it shrink-to-fit and it collapsed to an unclickable strip
    // ("指令手牌缩到右下角一小条点不到").  The width floor keeps it a sheet.
    const sheet = ruleFor(shell, 'body.ie-map-fullscreen .ie-hand-tray[data-open="true"]');
    const floor = sheet.filter((entry) => entry.property === "min-width");
    expect(floor.length).toBeGreaterThan(0);
    const width = floor[floor.length - 1].value;
    // A definite floor (`auto`, `0` or a fit-content keyword would re-collapse).
    expect(width).toMatch(/\d+px/);
    // `min(…, calc(100% - 16px))`: below the floor it still insets 8 px per side.
    expect(width).toContain("100% - 16px");
    expect(sheet).toContainEqual({property: "left", value: "8px"});
    expect(sheet).toContainEqual({property: "right", value: "8px"});
  });

  test("the table collapses to the map alone", () => {
    expect(ruleFor(shell, "body.ie-map-fullscreen .ie-table"))
      .toContainEqual({property: "grid-template-areas", value: '"map"'});
  });

  test("the HUD floats over the map, under the drawers", () => {
    const hud = ruleFor(shell, ".ie-map-hud");
    expect(hud).toContainEqual({property: "position", value: "absolute"});
    // Above the map's own controls (6-9), below the Orders drawer (30).
    const zIndex = Number.parseInt(hud.find((entry) => entry.property === "z-index")?.value ?? "", 10);
    expect(zIndex).toBeGreaterThan(9);
    expect(zIndex).toBeLessThan(30);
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
  test("the HUD clears the dock's peek bar and stays under the dock", () => {
    const hud = ruleFor(phone, ".ie-map-hud");
    // 60 px = the dock's tallest closed bar (56 px with a decision owed) + 4.
    expect(hud.find((entry) => entry.property === "bottom")?.value).toContain("60px");
    expect(Number.parseInt(hud.find((entry) => entry.property === "z-index")?.value ?? "", 10)).toBeLessThan(9);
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

describe("the framing bar stays three controls", () => {
  test("the menu row and the full-screen chip are styled as bar controls", () => {
    expect(ruleFor(map, ".ie-map-menu-row")).toContainEqual({property: "display", value: "flex"});
    expect(ruleFor(map, ".ie-view-fullscreen")).toContainEqual({property: "display", value: "inline-flex"});
  });

  test("no rule keys off `.ie-map-fullscreen` as an element class", () => {
    // `.ie-map-fullscreen` is the body-class hook: a bare
    // `.ie-map-fullscreen { display: inline-flex }` also matches
    // `body.ie-map-fullscreen` and collapses the page to zero width (the bug this
    // keeps out).  Such rules must be qualified by `body`.
    for (const css of [shell, map, phone]) {
      for (const rule of rules(css)) {
        if (!rule.selector.includes("ie-map-fullscreen")) continue;
        for (const part of rule.selector.split(",")) {
          const selector = part.trim();
          if (!selector.includes("ie-map-fullscreen")) continue;
          expect(selector).toMatch(/^body\.ie-map-fullscreen\b/);
        }
      }
    }
  });
});
