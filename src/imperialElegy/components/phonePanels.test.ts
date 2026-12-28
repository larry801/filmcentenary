import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The phone dock's repeated chrome: the Hand header's CP-chain bar, the Log
 * page's title and the map's space card.
 *
 * Each of them printed something the surface already said — the chain bar
 * repeated the header chip (and quoted a different cap), the Log page's h3
 * repeated the tab that opened it, and the space card's facts line repeated
 * the Orders heading and the space page while clipping inside its own card.
 * All three leave the screen but not the tree (`clip-path`, `position:
 * absolute`), so the markup, the test ids and the accessible name survive
 * while the height goes back to the panel below them.
 */

const stylesDir = join(__dirname, "styles");
const phone = readFileSync(join(stylesDir, "90-phone.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector is exactly `selector`, joined. */
const declarations = (selector: string): string | undefined => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blocks = [...phone.matchAll(new RegExp(`(?:^|[},])\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))];
  return blocks.length > 0 ? blocks.map((block) => block[1]).join(";") : undefined;
};

/** One declaration's value, or undefined when the rule or property is absent. */
const value = (selector: string, property: string): string | undefined =>
  declarations(selector)?.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`))?.[1].trim();

const compact = (text: string | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();

const clipped = (selector: string): void => {
  expect(value(selector, "position")).toBe("absolute");
  expect(value(selector, "clip-path")).toBe("inset(50%)");
  expect(value(selector, "white-space")).toBe("nowrap");
};

test("an empty CP-chain bar leaves the screen; a chain with cards keeps it", () => {
  // The header chip already reads "CP chain: 0/2" (the card cap); the empty
  // bar printed "0/4" (the CP cap) and "No chained cards." on a second row.
  expect(compact(value(".ie-mobile-dock .ie-cp-chain:not(:has(.ie-chip))", "clip-path"))).toBe("inset(50%)");
  clipped(".ie-mobile-dock .ie-cp-chain:not(:has(.ie-chip))");
  // Only the empty state is clipped: a chained card is a control to tap.
  expect(value(".ie-mobile-dock .ie-cp-chain", "position")).toBeUndefined();
  // The empty line stays in the DOM for readers that walk it.
  expect(compact(phone)).toContain(".ie-mobile-dock .ie-cp-chain:not(:has(.ie-chip))");
  expect(compact(phone)).not.toContain(".ie-mobile-dock .ie-cp-chain { display: none");
});

test("the Log page's title leaves the screen but not the tree", () => {
  // The dock tab that opened the page already says "History"; the panel's own
  // 35 px h3 printed it again directly under the bar.
  clipped(".ie-mobile-dock .ie-log-panel > h3");
  // The rule is scoped to the dock: the archive's embedded log keeps its title.
  expect(compact(phone)).toContain(".ie-mobile-dock .ie-log-panel > h3 {");
});

test("the phone space card's facts line leaves the screen but not the tree", () => {
  // Titles and the 44 px Actions button are the card; the facts line
  // (units · fort · pacification, flashpoints) was clipped both ways at 320 px
  // and repeats what the Orders heading and the space page print.
  clipped(".ie-table .ie-space-card > .ie-space-card-line");
  // Scoped to the table's map footer card: the Space page's own rows keep theirs.
  expect(compact(phone)).toContain(".ie-table .ie-space-card > .ie-space-card-line {");
  // The tag may shrink, the title and the button may not (a shared rule).
  expect(value(".ie-space-card-tag", "flex")).toBe("0 1 auto");
  expect(compact(phone)).toContain(".ie-space-card-title, .ie-space-card-actions { flex: 0 0 auto; }");
  expect(value(".ie-space-card-actions .ie-btn", "min-height")).toBe("44px");
});
