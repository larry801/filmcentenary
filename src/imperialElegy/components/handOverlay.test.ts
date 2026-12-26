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

/** The table's own height variables: the strip, and the taller pinned strip. */
const tableVars = (): {property: string; value: string}[] => ruleFor(archive, ".ie-table");

describe("the open hand is bare cards over the map, not a drawer", () => {
  test("the strip reserves its height but draws no frame", () => {
    // The height is one variable on the table, so the strip, its pin rule and
    // the guide's offsets cannot drift apart.
    expect(tableVars()).toContainEqual({property: "--ie-hand-strip-h", value: "clamp(220px, 34dvh, 360px)"});
    expect(value(archive, OPEN, "height")).toBe("var(--ie-hand-strip-h)");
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

  test("a pinned card still grows the strip, enough to draw its face", () => {
    // A pinned card is one card shown whole — face plus every operation. At
    // `clamp(300px, 46dvh, 440px)` the face was the last thing to get the
    // space, so it printed smaller than a fan tile and most of the strip was
    // empty; the taller strip plus the card's own layout (below) give it the
    // height a 3:4 face needs.
    expect(tableVars()).toContainEqual({property: "--ie-hand-pinned-h", value: "clamp(320px, 52dvh, 520px)"});
    expect(value(archive, `${OPEN}:has(.ie-hand[data-pinned="true"])`, "height"))
      .toBe("var(--ie-hand-pinned-h)");
  });

  test("the guide lifts by the same variable the strip draws with", () => {
    // The floating guide sits above the strip; reading its height from the same
    // variable keeps the two from disagreeing when one is tuned.
    expect(value(archive, '.ie-table:has(.ie-hand-overlay[data-open="true"]) > .ie-next-bar', "bottom"))
      .toBe("calc(128px + var(--ie-hand-strip-h))");
    expect(value(archive,
      '.ie-table:has(.ie-hand-overlay[data-open="true"] .ie-hand[data-pinned="true"]) > .ie-next-bar', "bottom"))
      .toBe("calc(128px + var(--ie-hand-pinned-h))");
  });

  test("a pinned card's face takes the strip's height, not a sliver of its width", () => {
    // The old split pinned the face to `clamp(110px, 28%, 200px)` of the width,
    // so a tall strip left most of the body empty and drew the face smaller
    // than a fan tile. The face now takes the body's height at a centred width
    // and the operations keep a readable column beside it.
    const body = ruleFor(cards, '.ie-hand[data-fan="true"] .ie-card.expanded .ie-card-body');
    expect(body).toContainEqual({property: "align-items", value: "center"});
    expect(body).toContainEqual({property: "justify-content", value: "center"});
    const holder = ruleFor(cards, '.ie-hand[data-fan="true"] .ie-card.expanded .ie-card-face-holder');
    expect(holder).toContainEqual({property: "flex", value: "0 1 clamp(170px, 38%, 340px)"});
    expect(holder).toContainEqual({property: "align-self", value: "stretch"});
    expect(ruleFor(cards, '.ie-hand[data-fan="true"] .ie-card.expanded .ie-card-body-actions'))
      .toContainEqual({property: "flex", value: "0 1 380px"});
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
      `${OPEN} :is(.ie-card-fan, .ie-tray-gw, .ie-tray-extras, .ie-hand-bare-strip, .ie-hand > .ie-card, .ie-hand-toggle)`);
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

/**
 * The card inspector opens from this strip, and the strip is a pass-through
 * box inside `.ie-map-region`, which `container-type: inline-size` turns into a
 * stacking context. Both of those are invisible in a static render but decide
 * whether the dialog can be answered at all: with the pass-through in place a
 * click landed on the map (or the archive column) beneath, and with the
 * containment box in place the dialog's own `z-index: 1500` still painted
 * under the archive. Reproduced in Chromium at 1440×900, 1280×720 and 1024×640.
 */
describe("the strip's card inspector is answerable", () => {
  test("the dialog takes the pointer back from the pass-through strip", () => {
    expect(value(cards, ".ie-inspector-backdrop", "pointer-events")).toBe("auto");
    // It is still fixed and still the top-most of the overlays.
    expect(value(cards, ".ie-inspector-backdrop", "position")).toBe("fixed");
    expect(value(cards, ".ie-inspector-backdrop", "z-index")).toBe("1500");
  });

  test("the strip lifts its painted order while the dialog is mounted", () => {
    expect(value(archive, ".ie-map-stage .ie-hand-overlay:has(.ie-inspector-backdrop)", "z-index"))
      .toBe("1500");
    // Nothing else is lifted: the strip is back below the framing menu (14) as
    // soon as the dialog closes, and the folded chip keeps its own order.
    expect(value(archive, ".ie-map-stage .ie-hand-overlay", "z-index")).toBe("13");
  });

  test("the map region's containment stays, because the framing bar reads it", () => {
    // `container-type: inline-size` is what the `@container (max-width: 660px)`
    // rules query for the short framing rows; the fix lifts the dialog's
    // ancestor instead of dropping the containment.
    expect(value(archive, ".ie-table .ie-map-region", "container-type")).toBe("inline-size");
  });
});
