import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The phone's dock chrome, read from the cascade.
 *
 * The redesign moved the turn guide into the table (between the map and the
 * sheet) and turned the bar into a native-looking tab bar: icon over word, a
 * gilt mark under the selected page, silent position glyphs at the two ends,
 * and a drawn grab handle. None of that is markup the static tests can see —
 * the bar keeps the same buttons and test ids — so the rules that make it true
 * are pinned here. The touch baseline lives one layer up, in `15-touch.css`,
 * and is pinned beside them: it is the platform layer every surface inherits.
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

const phone = rules(readStyle("90-phone.css"));
const touch = rules(readStyle("15-touch.css"));
const sheet = readFileSync(join(__dirname, "imperial-elegy.css"), "utf8");

/** The phone block's own rules: everything under the 767 px / short-touch media. */
const inPhone = phone.filter((rule) =>
  rule.ancestors.some((ancestor) => ancestor.includes("max-width: 767px")));

/** The extra rules that only a 320 px-class strip takes. */
const narrow = phone.filter((rule) =>
  rule.ancestors.some((ancestor) => ancestor.includes("max-width: 360px")));

/** The declarations of the one rule whose selector is exactly `selector`. */
const ruleFor = (selector: string, scope = inPhone): {property: string; value: string}[] => {
  const found = scope.filter((rule) => rule.selector === selector);
  return found.flatMap((rule) => rule.declarations);
};

/** One declaration's value, or undefined when absent. */
const value = (selector: string, property: string, scope = inPhone): string | undefined =>
  ruleFor(selector, scope).find((entry) => entry.property === property)?.value;

describe("the guide is the phone's action footer", () => {
  test("the map, the guide and the sheet are one stack, in that order", () => {
    // The old layout put the guide above the table, pushing the map down from
    // the top; it now sits between the map and the sheet, in the thumb zone.
    expect(value(".ie-table", "gap")).toBe("0");
    expect(value(".ie-map-region", "order")).toBe("1");
    expect(value(".ie-table > .ie-next-bar", "order")).toBe("2");
    expect(value(".ie-mobile-dock", "order")).toBe("3");
    // The archive layer's floating guide is a desktop rule (absolute, bottom
    // offset, box-shadow); the phone footer clears all three.
    expect(value(".ie-table > .ie-next-bar", "border-bottom")).toBe("0");
    expect(value(".ie-table > .ie-next-bar", "box-shadow")).toBe("none");
    expect(inPhone.filter((rule) => rule.selector === ".ie-board .ie-next-bar")).toEqual([]);
  });

  test("the desktop guide keeps its floating geometry", () => {
    // The move is a phone rule only: 70-archive.css still floats the guide over
    // the map for a desktop, so the archive and hand rules there stay valid.
    const archive = readStyle("70-archive.css");
    expect(archive).toContain(".ie-table > .ie-next-bar {");
    expect(archive).toContain("position: absolute;");
  });
});

describe("the dock bar reads as a sheet, not a toolbar", () => {
  test("the bar's top edge is the sheet seam, not a second indicator", () => {
    // A centred grab handle sat directly over the middle tab's icon and read as
    // a second selection mark; the top edge is already a brass line and the
    // whole bar starts the drag, so no handle is drawn.
    expect(value(".ie-mobile-bar", "touch-action")).toBe("none");
    expect(ruleFor(".ie-mobile-bar::before")).toEqual([]);
  });

  test("the two position controls are silent glyphs that keep their 44 px target", () => {
    const controls = inPhone.filter((rule) =>
      rule.selector.includes(".ie-mobile-toggle") && rule.selector.includes(".ie-mobile-expand"));
    const rule = controls.find((entry) => entry.declarations.some((decl) => decl.property === "flex"));
    expect(rule).toBeDefined();
    expect(rule!.declarations).toContainEqual({property: "flex", value: "0 0 44px"});
    expect(rule!.declarations).toContainEqual({property: "border", value: "0"});
    expect(rule!.declarations).toContainEqual({property: "background", value: "transparent"});
    // No framed hover state survives: the frame itself is gone.
    expect(inPhone.filter((rule) => /\.ie-mobile-(toggle|expand):hover/.test(rule.selector))).toEqual([]);
  });

  test("a tab is an icon over its word, and the selected page is a gilt mark", () => {
    expect(value(".ie-mobile-tab", "flex-direction")).toBe("column");
    expect(value(".ie-mobile-tab-icon", "display")).toBe("grid");
    // The selected page keeps the bar one quiet surface: no fill box, only ink
    // and an 18 × 2 rule under the label, like a segmented control's mark.
    expect(value('.ie-mobile-tab[aria-selected="true"], .ie-mobile-tab.selected', "background")).toBe("transparent");
    const mark = ruleFor('.ie-mobile-tab.selected::after, .ie-mobile-tab[aria-selected="true"]::after');
    expect(mark).toContainEqual({property: "background", value: "var(--ie-gilt)"});
    expect(mark).toContainEqual({property: "width", value: "18px"});
    expect(mark).toContainEqual({property: "height", value: "2px"});
  });

  test("hover never sticks on a touch screen", () => {
    // A tap on touch applies :hover and leaves it there; every hover rule for
    // the bar's tabs must sit behind the capability query.
    const hover = phone.filter((rule) => rule.selector.includes(".ie-mobile-tab:hover"));
    expect(hover.length).toBeGreaterThan(0);
    for (const rule of hover) {
      expect(rule.ancestors.join(" ")).toContain("(hover: hover) and (pointer: fine)");
    }
  });
});

describe("the phone status row is one 44 px reading", () => {
  test("the decade keeps its turn and the acting power its dot", () => {
    // The turn chip used to be hidden on a phone; the year and turn are one
    // reading now, compact enough to leave the step chip its 44 px.
    expect(value(".ie-board .ie-track-strip .ie-track-decade-turn", "padding")).toBe("0 1px");
    expect(value(".ie-track-step-power-pip", "display")).toBe("inline-block");
    expect(value(".ie-track-step-power-pip", "width")).toBe("6px");
    expect(value(".ie-board .ie-track-strip .ie-track-cp", "padding")).toBe("1px 3px");
  });

  test("the tension table stays compact and wraps its tag at 320 px", () => {
    expect(value(".ie-track-strip .ie-track-wtt-pips i", "width")).toBe("5px");
    expect(value(".ie-board .ie-track-strip .ie-track-wtt", "flex-wrap", narrow)).toBe("wrap");
    expect(value(".ie-board .ie-track-strip .ie-track-wtt", "max-width", narrow)).toBe("47px");
  });
});

describe("the touch baseline is the platform layer", () => {
  test("tap flash, double-tap delay and control selection are removed together", () => {
    expect(ruleFor(".ie-surface", touch)).toContainEqual({
      property: "-webkit-tap-highlight-color", value: "transparent",
    });
    const controls = ruleFor('.ie-surface :is(button, [role="button"])', touch);
    expect(controls).toContainEqual({property: "touch-action", value: "manipulation"});
    expect(controls).toContainEqual({property: "user-select", value: "none"});
    expect(controls).toContainEqual({property: "-webkit-user-select", value: "none"});
    // Text stays selectable: the property is scoped to controls, never the surface.
    expect(ruleFor(".ie-surface", touch).some((entry) => entry.property.includes("user-select"))).toBe(false);
  });

  test("press feedback answers on the press, and a disabled control does not", () => {
    const active = touch.filter((rule) => rule.selector.includes(":active"));
    expect(active.map((rule) => rule.declarations)).toContainEqual([{property: "filter", value: "brightness(.94)"}]);
    const disabled = active.filter((rule) => rule.selector.includes("disabled") || rule.selector.includes("aria-disabled"));
    expect(disabled.map((rule) => rule.declarations)).toContainEqual([{property: "filter", value: "none"}]);
  });

  test("the baseline loads between base and the first surface layer", () => {
    const base = sheet.indexOf('@import "./styles/10-base.css";');
    const layers = sheet.indexOf('@import "./styles/15-touch.css";');
    const shell = sheet.indexOf('@import "./styles/20-shell.css";');
    expect(base).toBeGreaterThan(-1);
    expect(layers).toBeGreaterThan(base);
    expect(shell).toBeGreaterThan(layers);
  });
});
