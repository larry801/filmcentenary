import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The two left drawers' geometry, read from the cascade.  Orders and the hand
 * share the table's left edge and one width variable; a phone (<768 px) has
 * neither drawer (`.ie-turn-slot` becomes `display: contents` and the hand lives
 * in the dock), yet `panelOpen` is still set by a pending decision or battle, so
 * the stylesheet must scope the desktop gutter and drawer rules.
 *
 * Rules are parsed by brace depth, so moving one out of its `@media` still fails.
 * Where a desktop rule overrides an earlier phone rule with the same selector,
 * the assertions read the last declaration, the one that wins.
 */

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

interface Declaration {
  property: string;
  value: string;
  selector: string;
  ancestors: string[];
}

/** Every declaration in `css`, with the rule it sits in and that rule's blocks. */
const declarationsIn = (css: string): Declaration[] => {
  const found: Declaration[] = [];
  const stack: string[] = [];
  for (const rawLine of css.split("\n")) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("/*")) continue;
    if (line.endsWith("{")) {
      stack.push(line.slice(0, -1).trim());
      continue;
    }
    if (line === "}") {
      stack.pop();
      continue;
    }
    const selector = stack[stack.length - 1];
    // Declarations live one per line in these sheets; an at-rule's own line is
    // not a declaration.  A wrapped value's continuation line has no semicolon.
    if (selector === undefined || selector.startsWith("@")) continue;
    const match = /^([a-z-]+)\s*:\s*(.+?);$/.exec(line);
    if (match === null) continue;
    found.push({
      property: match[1],
      value: match[2],
      selector,
      ancestors: stack.slice(0, -1),
    });
  }
  return found;
};

/** The declarations of one exact rule. */
const rule = (css: string, selector: string, property: string): Declaration[] =>
  declarationsIn(css).filter((entry) => entry.selector === selector && entry.property === property);

/** The declaration that takes effect: the last one for that rule and property. */
const finalRule = (css: string, selector: string, property: string): Declaration | undefined => {
  const found = rule(css, selector, property);
  return found[found.length - 1];
};

/** Declarations of `property` on any rule whose selector contains `needle`. */
const within = (css: string, needle: string, property: string): Declaration[] =>
  declarationsIn(css).filter((entry) => entry.selector.includes(needle) && entry.property === property);

/** Only the last declaration per selector+property (the one the cascade applies). */
const effective = (found: Declaration[]): Declaration[] => {
  const last = new Map<string, Declaration>();
  for (const entry of found) last.set(`${entry.selector}\u0000${entry.property}`, entry);
  return [...last.values()];
};

const desktopOnly = (found: Declaration[]): void => {
  for (const entry of found) {
    const desktop = entry.ancestors.some((block) => /min-width:\s*768px/.test(block));
    expect({rule: entry.selector, desktop}).toEqual({rule: entry.selector, desktop: true});
  }
};

describe("the left drawers share one width", () => {
  const panels = readStyle("30-panels.css");
  const cards = readStyle("40-cards.css");

  it("sizes Orders and the hand from one property, so both drawers and the gutter agree", () => {
    // Defined on the table with `clamp(`, so a narrow desktop is never covered.
    const definition = rule(panels, ".ie-table", "--ie-orders-drawer");
    expect(definition).toHaveLength(1);
    expect(definition[0].value).toContain("clamp(");

    const orders = finalRule(panels, ".ie-turn-slot", "width");
    expect(orders?.value).toContain("var(--ie-orders-drawer");

    const hand = finalRule(cards, ".ie-table .ie-hand-tray", "width");
    expect(hand?.value).toContain("var(--ie-orders-drawer");
  });
});

describe("the orders drawer sits on the left", () => {
  const panels = readStyle("30-panels.css");

  it("anchors to the left edge with its rule on the right", () => {
    expect(finalRule(panels, ".ie-turn-slot", "left")?.value).toBe("0");
    expect(finalRule(panels, ".ie-turn-slot", "border-right")).toBeDefined();
    // No right anchor or left rule: the drawer grew from the right before.
    expect(rule(panels, ".ie-turn-slot", "right")).toHaveLength(0);
    expect(rule(panels, ".ie-turn-slot", "border-left")).toHaveLength(0);
  });

  it("slides out to the left and is truly hidden when closed", () => {
    expect(finalRule(panels, ".ie-turn-slot", "transform")?.value).toContain("translateX(-100%)");
    expect(finalRule(panels, ".ie-turn-slot", "visibility")?.value).toBe("hidden");
    // The visibility change waits for the slide, so the close is seen.
    const transition = declarationsIn(panels).filter((entry) =>
      entry.selector === ".ie-turn-slot" &&
      (entry.property === "transition" || entry.property === "transition-delay"));
    expect(transition.length).toBeGreaterThan(0);
  });

  it("shows the drawer at its open state without a transition delay", () => {
    const open = '.ie-turn-slot[data-open="true"]';
    expect(finalRule(panels, open, "transform")?.value).toBe("none");
    expect(finalRule(panels, open, "visibility")?.value).toBe("visible");
    expect(rule(panels, open, "transition-delay").some((entry) => entry.value === "0s")).toBe(true);
  });
});

describe("the hand drawer is the same left drawer", () => {
  const cards = readStyle("40-cards.css");

  it("anchors to the table's left edge at full height", () => {
    const base = ".ie-table .ie-hand-tray";
    expect(finalRule(cards, base, "position")?.value).toBe("absolute");
    expect(finalRule(cards, base, "top")?.value).toBe("0");
    expect(finalRule(cards, base, "bottom")?.value).toBe("0");
    expect(finalRule(cards, base, "left")?.value).toBe("0");
    expect(finalRule(cards, base, "right")?.value).toBe("auto");
    // The absolute drawer's containing block must be the table, not the
    // collapsed `hand` grid row it used to occupy (0 px tall at the bottom).
    expect(finalRule(cards, base, "grid-area")?.value).toBe("auto");
    expect(finalRule(cards, base, "height")?.value).toBe("auto");
    expect(finalRule(cards, base, "max-height")?.value).toBe("none");
    expect(finalRule(cards, base, "border-right")).toBeDefined();
  });

  it("slides out to the left and is truly hidden when closed", () => {
    const base = ".ie-table .ie-hand-tray";
    expect(finalRule(cards, base, "transform")?.value).toContain("translateX(-100%)");
    expect(finalRule(cards, base, "visibility")?.value).toBe("hidden");
    // The old folded bar (44 px) must not shorten the absolute drawer.
    expect(finalRule(cards, '.ie-table .ie-hand-tray[data-open="false"]', "height")?.value).toBe("auto");
  });

  it("shows the drawer at its open state without a transition delay", () => {
    const open = '.ie-table .ie-hand-tray[data-open="true"]';
    expect(finalRule(cards, open, "transform")?.value).toBe("none");
    expect(finalRule(cards, open, "visibility")?.value).toBe("visible");
    expect(rule(cards, open, "transition-delay").some((entry) => entry.value === "0s")).toBe(true);
  });
});

describe("the drawers' rules are desktop-only", () => {
  const panels = readStyle("30-panels.css");
  const cards = readStyle("40-cards.css");

  it("keeps every effective drawer and gutter rule inside a min-width block", () => {
    desktopOnly(effective(declarationsIn(panels).filter((entry) =>
      entry.selector === ".ie-turn-slot" ||
      entry.selector === '.ie-turn-slot[data-open="true"]' ||
      (entry.selector.includes(".ie-table[data-") && entry.selector.includes(".ie-map-footer")))));
    desktopOnly(effective(declarationsIn(cards).filter((entry) =>
      entry.selector.includes(".ie-table .ie-hand-tray") ||
      entry.selector.includes(".ie-table .ie-tray-head"))));
  });
});

describe("the space-card gutter", () => {
  const panels = readStyle("30-panels.css");
  const gutters = within(panels, ".ie-map-footer", "padding-left");

  it("declares the gutter for both drawers", () => {
    expect(gutters).toHaveLength(2);
    expect(gutters.some((entry) => entry.selector.includes('[data-orders-open="true"]'))).toBe(true);
    expect(gutters.some((entry) => entry.selector.includes('[data-hand-open="true"]'))).toBe(true);
  });

  it("reserves the drawer width from the left, never the right", () => {
    for (const gutter of gutters) {
      expect(gutter.value).toContain("var(--ie-orders-drawer");
    }
    expect(within(panels, ".ie-map-footer", "padding-right")).toHaveLength(0);
  });

  it("declares it only inside a min-width (desktop) block", () => {
    desktopOnly(gutters);
  });
});
