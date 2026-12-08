import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The orders drawer's geometry, read from the cascade rather than rendered.
 *
 * A phone has no drawer: below 768 px `90-phone.css` makes `.ie-turn-slot`
 * `display: contents` and the sheet owns Orders instead.  But `panelOpen` — and
 * therefore the `data-orders-open` attribute — is still set by a pending
 * decision or a battle (`useBoardModel`, and it is never cleared), so the
 * stylesheet is the guard that keeps a desktop-only reservation from reaching a
 * 390 px screen.  Unscoped, `padding-right: 358px` on `.ie-map-footer` left
 * ~26 px of card, wrapped the legend one glyph per line, and squeezed
 * `.ie-map-stage` to zero height: the map went missing on a phone.
 *
 * The tests parse the rule's enclosing blocks by brace depth, not by line, so
 * moving the rule without moving its `@media` wrapper still fails.
 */

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

/** Every declaration of `property` on `selector`, with the blocks it sits in. */
const declarations = (
  css: string,
  selector: string,
  property: string,
): {value: string; ancestors: string[]}[] => {
  const found: {value: string; ancestors: string[]}[] = [];
  const stack: string[] = [];
  // Split into statements at braces while tracking the open blocks.  A line is
  // a block opener, a closer, or a declaration — the stylesheets are written
  // one declaration per line, which `ieTokens.test.ts` relies on too.
  for (const rawLine of css.split("\n")) {
    const line = rawLine.trim();
    if (line.endsWith("{")) {
      stack.push(line.slice(0, -1).trim());
      continue;
    }
    if (line === "}") {
      stack.pop();
      continue;
    }
    if (!stack[stack.length - 1]?.includes(selector)) continue;
    const match = new RegExp(`^${property}\\s*:`).exec(line);
    if (match === null) continue;
    found.push({value: line, ancestors: stack.slice(0, -1)});
  }
  return found;
};

describe("the orders drawer's space-card gutter", () => {
  const css = readStyle("30-panels.css");
  const gutters = declarations(css, ".ie-map-footer", "padding-right");

  it("declares the gutter at all", () => {
    expect(gutters.length).toBeGreaterThan(0);
  });

  it("declares it only inside a min-width (desktop) block", () => {
    for (const gutter of gutters) {
      const desktop = gutter.ancestors.some((block) => /min-width:\s*768px/.test(block));
      expect({rule: gutter.value, desktop}).toEqual({rule: gutter.value, desktop: true});
    }
  });

  it("sizes the drawer from one property, so the drawer and its gutter agree", () => {
    const slot = declarations(css, ".ie-turn-slot", "width");
    expect(slot).toHaveLength(1);
    expect(slot[0].value).toContain("var(--ie-orders-drawer");
    for (const gutter of gutters) {
      expect(gutter.value).toContain("var(--ie-orders-drawer");
    }
    // The property is defined on the table and shrinks with the viewport, so a
    // narrow desktop cannot be covered by a fixed-width drawer.
    const definition = declarations(css, ".ie-table", "--ie-orders-drawer");
    expect(definition).toHaveLength(1);
    expect(definition[0].value).toContain("clamp(");
  });
});
