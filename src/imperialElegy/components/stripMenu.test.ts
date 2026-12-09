import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The strip's ☰ menu, read from the cascade.
 *
 * It follows the map's 视图 menu: a disclosure whose panel stays mounted with
 * `hidden`, closed by an outside press and by `Esc`.  Two rules are easy to get
 * wrong and invisible to the component suites:
 *
 * 1. `hidden` only works if no author `display` rule outranks the UA one —
 *    the map menu needed its own `[hidden] { display: none }` for exactly this.
 * 2. The menu's phone geometry lives in `90-phone.css` inside a max-width
 *    block; a rule that drifted out of that block would cover a desktop board.
 */

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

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
        open[open.length - 1].declarations.push({property: "/* block */", value: block.selector});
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

const ruleFor = (css: string, selector: string): Rule["declarations"] | undefined =>
  rules(css).find((rule) => rule.selector === selector)?.declarations;

const panels = readStyle("30-panels.css");
const phone = readStyle("90-phone.css");
const base = readStyle("10-base.css");

describe("the strip menu is a disclosure, not a mounted-only popover", () => {
  test("the panel is hidden by its own rule", () => {
    expect(ruleFor(panels, ".ie-track-menu[hidden]")).toContainEqual({property: "display", value: "none"});
  });

  test("the panel is a scrolling popover anchored under the round button", () => {
    const box = ruleFor(panels, ".ie-track-menu") ?? [];
    const property = (name: string) => box.find((entry) => entry.property === name)?.value;
    expect(property("position")).toBe("absolute");
    expect(property("overflow")).toBe("auto");
    expect(property("box-shadow")).toBe("var(--ie-shadow-2)");
  });

  test("its rows stack and stay left-aligned inside the flyout", () => {
    const chip = ruleFor(panels, ".ie-track-menu .ie-view-chip") ?? [];
    expect(chip).toContainEqual({property: "justify-content", value: "flex-start"});
    // The shell's own row is one column (the reference rows above it are too).
    expect(ruleFor(panels, ".ie-track-menu .ie-command-menu"))
      .toContainEqual({property: "flex-direction", value: "column"});
  });
});

describe("the phone sheet", () => {
  const phoneRules = rules(phone).filter((rule) => rule.selector.includes(".ie-track-menu"));

  test("exists", () => {
    expect(phoneRules.length).toBeGreaterThan(0);
  });

  test("every phone rule about the menu sits inside a max-width block", () => {
    for (const rule of phoneRules) {
      expect(rule.ancestors.join(" ")).toContain("max-width: 767px");
    }
  });

  test("it is full width, and its rows are fingertip height", () => {
    const sheet = phoneRules.find((rule) => rule.selector === ".ie-track-menu");
    expect(sheet).toBeDefined();
    // Full width of the strip, not of the 36 px round-button wrap: the wrap is
    // unpositioned on a phone, so the strip is the containing block and both
    // edges can be set.  A panel sized from the button ran past the left edge.
    expect(phoneRules.find((rule) => rule.selector === ".ie-track-menu-wrap")?.declarations)
      .toContainEqual({property: "position", value: "static"});
    expect(sheet!.declarations).toContainEqual({property: "left", value: "6px"});
    expect(sheet!.declarations).toContainEqual({property: "right", value: "6px"});
    expect(sheet!.declarations).toContainEqual({property: "width", value: "auto"});
    expect(sheet!.declarations).toContainEqual({property: "max-width", value: "none"});
    const rows = phoneRules.find((rule) => rule.selector.includes(".ie-track-menu .ie-map-menu-row > .ie-view-chip"));
    expect(rows).toBeDefined();
    expect(rows!.declarations).toContainEqual({property: "min-height", value: "44px"});
  });
});

describe("nothing is hidden from a phone without a way back to it", () => {
  test("the strip menu prints no `.ie-btn`, so its old phone-hiding rule is gone", () => {
    // The old rule `.ie-command-menu .ie-btn { display: none }` hid scores,
    // charts, rules and new game at 390 px — present in the DOM, unreachable.
    for (const css of [phone, base]) {
      expect(css).not.toContain(".ie-command-menu .ie-btn { display: none }");
    }
  });
});
