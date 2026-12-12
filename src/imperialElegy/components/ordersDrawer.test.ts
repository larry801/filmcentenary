import {readFileSync} from "node:fs";
import {join} from "node:path";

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

describe("independent desktop controls", () => {
  const panels = readStyle("30-panels.css");
  const cards = readStyle("40-cards.css");

  it("keeps orders on the right above the bottom hand", () => {
    expect(finalRule(panels, ".ie-turn-slot", "right")?.value).toBe("8px");
    expect(finalRule(panels, ".ie-turn-slot", "visibility")?.value).toBe("hidden");
    expect(finalRule(panels, '.ie-turn-slot[data-open="true"]', "visibility")?.value).toBe("visible");
    const tray = ".ie-table .ie-hand-tray";
    expect(finalRule(cards, tray, "bottom")?.value).toBe("0");
    expect(finalRule(cards, tray, "left")?.value).toBe("var(--ie-wing)");
    expect(finalRule(cards, tray, "right")?.value).toBe("var(--ie-wing)");
    expect(finalRule(cards, tray, "visibility")?.value).toBe("hidden");
    expect(finalRule(cards, tray + '[data-open="true"]', "visibility")?.value).toBe("visible");
    expect(within(panels, ".ie-map-footer", "padding-left")).toHaveLength(0);
    expect(Number.parseInt(finalRule(panels, ".ie-turn-slot", "bottom")!.value, 10))
      .toBeGreaterThan(Number.parseInt(finalRule(cards, tray, "height")!.value, 10));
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
