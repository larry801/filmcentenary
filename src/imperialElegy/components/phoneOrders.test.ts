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

/** The declarations of the rule whose selector is exactly `selector`. */
const declarations = (selector: string): string | undefined => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = phone.match(new RegExp(`(?:^|[},])\\s*${escaped}\\s*\\{([^}]*)\\}`));
  return found?.[1];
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
