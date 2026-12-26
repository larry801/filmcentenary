import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The desktop hand floats over the map as bare cards: no drawer frame, no
 * background, no shadow behind the fan — only the cards, their paper chips and
 * blocks, and the close chip. The strip spans the map's width, so every point
 * not on one of those surfaces must belong to the map underneath. The contract
 * is the cascade in `70-archive.css` and `40-cards.css`; this suite reads the
 * rules, as `fullscreenMap.test.ts` does for its own mode.
 */

interface Rule {
  selector: string;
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

const read = (file: string): string => readFileSync(join(__dirname, "styles", file), "utf8");
const archive = read("70-archive.css");
const cards = read("40-cards.css");

const ruleFor = (source: string, selector: string): {property: string; value: string}[] =>
  rules(source).filter((rule) => rule.selector === selector).flatMap((rule) => rule.declarations);

const value = (source: string, selector: string, property: string): string | undefined =>
  ruleFor(source, selector).find((entry) => entry.property === property)?.value;

const OPEN = '.ie-map-stage .ie-hand-overlay[data-open="true"]';
const SURFACE = ".ie-map-stage .ie-hand-surface";

describe("the open hand is bare cards over the map, not a drawer", () => {
  test("the strip reserves its height but draws no frame", () => {
    expect(value(archive, OPEN, "height")).toBe("clamp(220px, 34dvh, 360px)");
    // The bare strip sits above the map's own bottom furniture rather than on
    // it: the 2D sheet's legend row and zoom stack, the 3D table's legend band.
    expect(value(archive, OPEN, "bottom")).toBe("92px");
    expect(value(archive, '.ie-map-stage[data-legend="true"] .ie-hand-overlay[data-open="true"]', "bottom"))
      .toBe("calc(60px + 33px + 16px)");
  });

  test("the surface slung under the overlay is unframed", () => {
    expect(value(archive, SURFACE, "background")).toBe("transparent");
    expect(value(archive, SURFACE, "border")).toBe("0");
    expect(value(archive, SURFACE, "border-radius")).toBe("0");
    expect(value(archive, SURFACE, "box-shadow")).toBe("none");
    // Visible overflow keeps the close chip above the strip; the scroll body
    // still clips its own content.
    expect(value(archive, SURFACE, "overflow")).toBe("visible");
  });

  test("the tray itself pays no panel fill", () => {
    // `40-cards.css` carries the tray's frame for every other host (the phone
    // dock, the archive page); the floating strip opts out of the fill as well.
    expect(value(cards, ".ie-hand-tray-bare", "background")).toBe("transparent");
    expect(value(cards, ".ie-hand-tray-bare", "border")).toBe("0");
    expect(value(cards, ".ie-hand-tray-bare", "box-shadow")).toBe("none");
  });

  test("a pinned card still grows the strip", () => {
    expect(value(archive, `${OPEN}:has(.ie-hand[data-pinned="true"])`, "height"))
      .toBe("clamp(300px, 46dvh, 440px)");
  });

  test("the quiet meta row and the side blocks keep their own paper", () => {
    const strip = ruleFor(archive, `${OPEN} .ie-hand-bare-strip`);
    expect(strip).toContainEqual({property: "background", value: "var(--ie-panel)"});
    expect(strip).toContainEqual({property: "pointer-events", value: "auto"});
    const blocks = rules(archive).find((rule) => rule.selector === `${OPEN} :is(.ie-tray-gw, .ie-tray-extras)`);
    expect(blocks!.declarations).toContainEqual({property: "background", value: "var(--ie-panel)"});
  });

  test("the guidance sentence ellipsizes in its pill instead of being dropped", () => {
    const hint = ruleFor(archive, `${OPEN} .ie-hand-bare-strip .ie-hand-hint`);
    expect(hint).toContainEqual({property: "max-width", value: "28ch"});
    expect(hint).toContainEqual({property: "text-overflow", value: "ellipsis"});
    expect(hint).toContainEqual({property: "white-space", value: "nowrap"});
  });

  test("the strip passes map clicks through everywhere but its own surfaces", () => {
    expect(value(archive, ".ie-map-stage .ie-hand-overlay", "pointer-events")).toBe("none");
    // Folded, the overlay is exactly the stack chip, so it takes the pointer.
    expect(value(archive, '.ie-map-stage .ie-hand-overlay[data-open="false"]', "pointer-events")).toBe("auto");
    const targets = rules(archive).find((rule) => rule.selector ===
      `${OPEN} :is(.ie-card-fan, .ie-tray-gw, .ie-cp-chain, .ie-tray-extras, .ie-hand-bare-strip, .ie-hand > .ie-card, .ie-hand-toggle)`);
    expect(targets).toBeDefined();
    expect(targets!.declarations).toContainEqual({property: "pointer-events", value: "auto"});
    // The close chip floats above the strip, outside the overlay's own box, so
    // it must be named here too or the map swallows its clicks.
    expect(ruleFor(archive, `${OPEN} .ie-hand-toggle`))
      .toContainEqual({property: "position", value: "absolute"});
  });

  test("the folded stack and full-screen behaviour are unchanged", () => {
    expect(value(archive, '.ie-map-stage .ie-hand-overlay[data-open="false"]', "bottom")).toBe("40px");
    expect(value(archive, '.ie-map-stage[data-legend="true"] .ie-hand-overlay[data-open="false"]', "bottom"))
      .toBe("calc(60px + 33px + 16px)");
    // The stack stays the second way in inside full screen: only the surface folds.
    expect(value(archive, '.ie-map-stage .ie-hand-overlay[data-open="false"] .ie-hand-surface', "display"))
      .toBe("none");
  });
});
