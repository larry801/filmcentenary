import {readFileSync} from "node:fs";
import {join} from "node:path";

/**
 * The phone Orders page fits its first action on the first screen.
 *
 * Before, the heading, the page tabs, the unit picker and the "now available"
 * line were four fingertip-tall rows stacked ahead of the action list; at
 * 320×568 the sheet's body was 145 px, so the first action started below the
 * fold.  The rules asserted here are the ones that buy that space back — all of
 * them below 768 px, none of them touching a test id.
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

test("the page tabs keep a 34 px printed box and a 44 px target", () => {
  expect(value(".ie-mobile-dock .ie-orders-nav .ie-orders-tab", "min-height")).toBe("34px");
  expect(value(".ie-mobile-dock .ie-orders-nav .ie-orders-tab", "position")).toBe("relative");
  // 34 px + 5 px on each side = 44 px of vertical target.
  expect(value(".ie-mobile-dock .ie-orders-nav .ie-orders-tab::before", "content")).toBe('""');
  expect(value(".ie-mobile-dock .ie-orders-nav .ie-orders-tab::before", "inset")).toBe("-5px -1px");
});

test("the cost link stays a reading reference, not a second fingertip row", () => {
  expect(value(".ie-mobile-dock .ie-action-section-head .ie-rule-ref-btn", "min-height")).toBe("28px");
  // 28 px + 8 px on each side = 44 px, reaching into the rows' own gaps.
  expect(value(".ie-mobile-dock .ie-action-section-head .ie-rule-ref-btn::before", "inset")).toBe("-8px -4px");
  // The one-accent rule: the list's first row stays the only filled button, and
  // its own 44 px is not traded away for these rows.
  expect(value(".ie-mobile-dock .ie-space-actions .ie-action > .ie-btn", "min-height")).toBe("44px");
});

test("the unit picker is one fingertip strip, not a four-row block", () => {
  // Its heading is redundant beside the chips; the chips are the first click of
  // most actions, so they keep a 44 px target at a 34 px printed size.
  expect(value(".ie-mobile-dock .ie-unit-picker", "flex-direction")).toBe("row");
  // Scoped to the picker: the Space page prints the same row as read-only chips.
  expect(value(".ie-mobile-dock .ie-unit-picker .ie-space-units", "display")).toBe("contents");
  expect(value(".ie-mobile-dock .ie-unit-picker .ie-space-units .ie-btn", "min-height")).toBe("34px");
  expect(value(".ie-mobile-dock .ie-unit-picker .ie-space-units .ie-btn::before", "inset")).toBe("-5px -2px");
  expect(value(".ie-mobile-dock .ie-space-units", "display")).toBeUndefined();
  // The stack shortcut is secondary: 30 px printed, 44 px in hand.
  expect(value(".ie-mobile-dock .ie-space-select-all .ie-btn", "min-height")).toBe("30px");
  expect(value(".ie-mobile-dock .ie-space-select-all .ie-btn::before", "inset")).toBe("-7px -2px");
});

test("a short phone's half sheet is tall enough for the first action row", () => {
  // 34 dvh / `100% - 238px` left a 145 px body at 320×568 — less than the rows
  // stacked above the action list.  44 dvh with a 216 px reserve gives a 198 px
  // body and a 212 px map there (both above the floors the browser specs assert).
  const short = phone.replace(/\s+/g, " ");
  expect(short).toContain(
    ".ie-mobile-dock[data-open=\"true\"] { height: clamp(var(--ie-mobile-peek-height), 44dvh, 100% - 216px); }",
  );
  expect(short).not.toContain("34dvh");
});

test("the heading's unselected hint leaves the screen but not the tree", () => {
  const hint = value(".ie-mobile-dock .ie-orders-heading > .ie-orders-heading-meta", "clip-path");
  expect(hint).toBe("inset(50%)");
  expect(value(".ie-mobile-dock .ie-orders-heading > .ie-orders-heading-meta", "position")).toBe("absolute");
  // The selected-space control owner lives inside `.ie-orders-heading-space`,
  // which the child-selector rule above does not match.
  expect(declarations(".ie-mobile-dock .ie-orders-heading > .ie-orders-heading-meta")).not.toContain(".ie-orders-heading-space");
});

test("the heading shares the page tabs' row", () => {
  // The heading is one line naming the space, the tabs are the three pages
  // beside it: together one 36 px strip instead of two stacked rows.
  expect(value(".ie-mobile-dock .ie-orders", "display")).toBe("grid");
  expect(compact(value(".ie-mobile-dock .ie-orders", "grid-template-columns"))).toBe("auto minmax(0, 1fr)");
  expect(value(".ie-mobile-dock .ie-orders-heading", "grid-row")).toBe("1");
  expect(value(".ie-mobile-dock .ie-orders-nav", "grid-row")).toBe("1");
  // The tabs sit beside the heading; without one they take the whole row.
  expect(value(".ie-mobile-dock .ie-orders-nav", "grid-column")).toBe("2");
  expect(value(".ie-mobile-dock .ie-orders:not(:has(.ie-orders-heading)) .ie-orders-nav", "grid-column")).toBe("1 / -1");
  // The page body always spans the full width under the pair.
  expect(value(".ie-mobile-dock .ie-orders-pane", "grid-column")).toBe("1 / -1");
});

test("no space selected keeps the heading sentence whole, over full-width tabs", () => {
  // "No space selected" plus its sentence is a whole line (184 px in English),
  // so the pair cannot share a row: the heading takes row 1, the tabs row 2.
  expect(value(".ie-mobile-dock .ie-orders:has(.ie-orders-heading > .ie-orders-heading-meta) .ie-orders-heading", "grid-column")).toBe("1 / -1");
  expect(value(".ie-mobile-dock .ie-orders:has(.ie-orders-heading > .ie-orders-heading-meta) .ie-orders-nav", "grid-row")).toBe("2");
  // The selected space's owner (`· Control: …`) leaves the screen from inside
  // `.ie-orders-heading-space`, so only the place name fills the merged row.
  const owner = value(".ie-mobile-dock .ie-orders-heading-space .ie-orders-heading-meta", "clip-path");
  expect(owner).toBe("inset(50%)");
  expect(value(".ie-mobile-dock .ie-orders-heading-space .ie-orders-heading-meta", "position")).toBe("absolute");
});

test("a half-height landscape sheet puts the action list ahead of the chrome", () => {
  // Portrait and the expanded sheet fit the heading row, the unit strip and the
  // section head before the list. A 92.4 px body (844×390) or 72 px one
  // (740×360) cannot, so the half sheet on a short landscape touch screen draws
  // the page's content first and the chrome after it. Paint order only: the
  // document order and every test id are unchanged.
  const half = `.ie-mobile-dock[data-tab="orders"][data-open="true"]:not([data-expanded="true"])`;
  expect(value(`${half} .ie-orders`, "display")).toBe("flex");
  expect(value(`${half} .ie-orders`, "flex-direction")).toBe("column");
  // The merged-row phone grid centred its items; stacked, each row fills the width.
  expect(value(`${half} .ie-orders`, "align-items")).toBe("stretch");
  expect(value(`${half} .ie-orders-pane`, "order")).toBe("1");
  expect(value(`${half} .ie-orders-heading`, "order")).toBe("2");
  expect(value(`${half} .ie-orders-nav`, "order")).toBe("3");
  // The tabs scroll with the body instead of pinning over the rows below them.
  expect(value(`${half} .ie-orders-nav`, "position")).toBe("static");
});

test("a half-height landscape sheet leads with the legal rows", () => {
  const half = `.ie-mobile-dock[data-tab="orders"][data-open="true"]:not([data-expanded="true"])`;
  // The pane: the space's actions first, then the card choices (only rendered
  // while a choice is open), then the national actions and the unit strip.
  expect(value(`${half} .ie-orders-pane-actions > .ie-space-actions`, "order")).toBe("-1");
  expect(value(`${half} .ie-orders-pane-actions > .ie-dock-choices`, "order")).toBe("-2");
  // The section: legal rows, then the title and cost link, then the refusals.
  const groups = `${half} .ie-orders-pane-actions .ie-action-groups >`;
  expect(value(`${groups} .ie-action-now`, "order")).toBe("1");
  expect(value(`${groups} .ie-muted`, "order")).toBe("1");
  expect(value(`${groups} .ie-action-section-head`, "order")).toBe("2");
  expect(value(`${groups} .ie-unavailable`, "order")).toBe("3");
  // The no-space label would push the first row's bottom past a 72 px body; it
  // leaves the screen but not the tree, like the picker's heading.
  expect(value(`${half} .ie-orders-pane-actions .ie-action-subgroup-label`, "clip-path")).toBe("inset(50%)");
  expect(value(`${half} .ie-orders-pane-actions .ie-action-subgroup-label`, "position")).toBe("absolute");
});

test("the landscape reorder does not shrink a row", () => {
  // The 44 px targets are the page's controls; the reorder moves paint order.
  const half = `.ie-mobile-dock[data-tab="orders"][data-open="true"]:not([data-expanded="true"])`;
  expect(value(`${half} .ie-space-actions .ie-action > .ie-btn`, "min-height")).toBeUndefined();
});

test("the action list's own row heights are untouched", () => {
  // The rows are the page's controls; nothing here may shrink them.
  for (const selector of [
    ".ie-mobile-dock .ie-orders-nav .ie-orders-tab::before",
    ".ie-mobile-dock .ie-action-section-head .ie-rule-ref-btn::before",
  ]) {
    expect(value(selector, "min-height")).toBeUndefined();
  }
  // The blanket 44 px rule still covers every other control in the body.
  expect(compact(phone)).toContain(
    ".ie-board :is(.ie-turn-body, .ie-choice-modal, .ie-map-menu, .ie-map-views, .ie-map-picker-slot, .ie-map-footer) :is(button, select, summary, .ie-view-chip) { min-width: 44px; min-height: 44px; }",
  );
});
