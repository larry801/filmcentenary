import {DECISION_PAGE, pageSnapshot, pageStillForced} from "./mobilePageRestore";

describe("mobile page restore after a decision or battle", () => {
  test("an untouched forced page restores the previous page", () => {
    expect(pageStillForced(pageSnapshot("orders", true, false))).toBe(true);
  });

  test("a reader's own tab, collapsed sheet or expanded sheet wins", () => {
    expect(pageStillForced(pageSnapshot("war", true, false))).toBe(false);
    expect(pageStillForced(pageSnapshot("orders", false, false))).toBe(false);
    expect(pageStillForced(pageSnapshot("orders", true, true))).toBe(false);
    expect(DECISION_PAGE).toEqual({tab: "orders", trayOpen: true, trayExpanded: false});
  });
});
