import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The orders drawer's geometry, read from the cascade. A phone (<768 px) has no
 * drawer — `.ie-turn-slot` becomes `display: contents` — but `panelOpen` is still
 * set by a pending decision or battle, so the stylesheet must scope the desktop
 * gutter (unscoped `padding-right: 358px` once squeezed the map to zero height).
 *
 * Rules are parsed by brace depth, so moving one out of its `@media` still fails.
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
  // Split at braces while tracking open blocks; the stylesheets are one
  // declaration per line (as `ieTokens.test.ts` expects).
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
    // Defined on the table with `clamp(`, so a narrow desktop is never covered.
    const definition = declarations(css, ".ie-table", "--ie-orders-drawer");
    expect(definition).toHaveLength(1);
    expect(definition[0].value).toContain("clamp(");
  });
});
