import {SHEET_DRAG_PX, SHEET_SWIPE_PX, sheetPosition, stepCyclic, stepTab, swipeDirection} from "./sheetGesture";

describe("dragging the sheet's title bar", () => {
    test("a short drag leaves the position alone", () => {
        expect(sheetPosition("half", -SHEET_DRAG_PX + 1)).toBe("half");
        expect(sheetPosition("half", SHEET_DRAG_PX - 1)).toBe("half");
    });

    test("an upward drag moves one position up, a downward one moves down", () => {
        expect(sheetPosition("closed", -SHEET_DRAG_PX)).toBe("half");
        expect(sheetPosition("half", -SHEET_DRAG_PX)).toBe("full");
        expect(sheetPosition("full", SHEET_DRAG_PX)).toBe("half");
        expect(sheetPosition("half", SHEET_DRAG_PX)).toBe("closed");
    });

    test("the ends hold instead of running past them", () => {
        expect(sheetPosition("closed", SHEET_DRAG_PX)).toBe("closed");
        expect(sheetPosition("full", -SHEET_DRAG_PX)).toBe("full");
    });

    test("an owed decision caps the sheet at half", () => {
        expect(sheetPosition("half", -SHEET_DRAG_PX, true)).toBe("half");
        expect(sheetPosition("half", SHEET_DRAG_PX, true)).toBe("closed");
        // A full sheet that a decision arrived over reads as half, not full.
        expect(sheetPosition("full", -SHEET_DRAG_PX, true)).toBe("half");
    });
});

describe("swiping the sheet's body", () => {
    test("a long horizontal travel names its direction", () => {
        expect(swipeDirection(-SHEET_SWIPE_PX, 0)).toBe(1);
        expect(swipeDirection(SHEET_SWIPE_PX, 0)).toBe(-1);
    });

    test("a short or diagonal travel names nothing", () => {
        expect(swipeDirection(-SHEET_SWIPE_PX + 1, 0)).toBe(0);
        expect(swipeDirection(0, 200)).toBe(0);
        // A thumb that drifts while scrolling must not change the page.
        expect(swipeDirection(-120, 80)).toBe(0);
        expect(swipeDirection(-120, 40)).toBe(1);
    });
});

describe("stepping the tab strip", () => {
    const tabs = ["orders", "hand", "panel", "log", "war"] as const;

    test("a swipe moves exactly one page", () => {
        expect(stepTab(tabs, "orders", 1)).toBe("hand");
        expect(stepTab(tabs, "panel", -1)).toBe("hand");
    });

    test("the first and last pages hold", () => {
        expect(stepTab(tabs, "orders", -1)).toBe("orders");
        expect(stepTab(tabs, "war", 1)).toBe("war");
    });

    test("no direction and an unknown page are no-ops", () => {
        expect(stepTab(tabs, "hand", 0)).toBe("hand");
        expect(stepTab(tabs, "unknown", 1)).toBe("unknown");
    });
});

describe("stepping the pinned hand", () => {
    const cards = ["IE-A1", "IE-A2", "IE-A3"] as const;

    test("a step moves one card either way and wraps at both ends", () => {
        expect(stepCyclic(cards, "IE-A1", 1)).toBe("IE-A2");
        expect(stepCyclic(cards, "IE-A2", -1)).toBe("IE-A1");
        expect(stepCyclic(cards, "IE-A3", 1)).toBe("IE-A1");
        expect(stepCyclic(cards, "IE-A1", -1)).toBe("IE-A3");
    });

    test("a single card holds, and no direction or an unknown card is a no-op", () => {
        expect(stepCyclic(["IE-A1"], "IE-A1", 1)).toBe("IE-A1");
        expect(stepCyclic(cards, "IE-A2", 0)).toBe("IE-A2");
        expect(stepCyclic(cards, "unknown", 1)).toBe("unknown");
        expect(stepCyclic([], "IE-A1", 1)).toBe("IE-A1");
    });
});
