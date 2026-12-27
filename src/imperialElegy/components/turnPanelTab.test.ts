/**
 * The turn panel's body choice, shared by the desktop turn panel and the phone's
 * one bottom sheet.
 *
 * Two bugs: `useBoardModel` set `railTab("war")` on a war's rising edge but the
 * desktop panel never received it, and the War body existed only while a war
 * ran.  That body now always exists, because it is where a war is declared.
 *
 * Tracks (8.0's matrix beside the printed Alliance Track) is the fourth body: a
 * desktop page beside Orders and War, opened on a phone as a sheet from the map's
 * View menu because the dock's tab bar holds no seventh tab.
 */
import {
  mobileTabForTurnTab,
  resolveTurnTab,
  turnTabForMobileTab,
  turnTabKeys,
} from "./turnPanelTab";
import {readFileSync} from "node:fs";
import {join} from "node:path";

test("the four bodies always exist, because war is declared before it starts", () => {
  expect(turnTabKeys()).toEqual(["action", "war", "tracks", "log"]);
});

test("an unrecognised body falls back to Orders, never to a blank panel", () => {
  expect(resolveTurnTab("war")).toBe("war");
  expect(resolveTurnTab("tracks")).toBe("tracks");
  expect(resolveTurnTab("log")).toBe("log");
  expect(resolveTurnTab("action")).toBe("action");
  expect(resolveTurnTab("nonsense")).toBe("action");
});

test("the board's War tab and the dock's War tab are the same body", () => {
  expect(mobileTabForTurnTab("war")).toBe("war");
  expect(mobileTabForTurnTab("log")).toBe("log");
  // Hand and Mat have no turn-panel counterpart, so they leave Orders in front.
  expect(mobileTabForTurnTab("action")).toBe("orders");
  expect(turnTabForMobileTab("war")).toBe("war");
  expect(turnTabForMobileTab("log")).toBe("log");
  expect(turnTabForMobileTab("orders")).toBe("action");
  expect(turnTabForMobileTab("hand")).toBe("action");
  expect(turnTabForMobileTab("mat")).toBe("action");
});

/**
 * Tracks is a desktop page: the dock has no tab for it, so no phone tab ever maps
 * onto it, but a desktop page left there when the viewport shrinks must fall back
 * to Orders rather than leave the rail pointing at a body that is not there.
 */
test("Tracks maps across the two shells, and the phone has no tab for it", () => {
  expect(mobileTabForTurnTab("tracks")).toBe("tracks");
  expect(turnTabForMobileTab("tracks")).toBe("tracks");
  expect(turnTabForMobileTab("panel")).toBe("action");
});

test("the two shells round-trip a war, a tracks and a log selection", () => {
  for (const tab of ["action", "war", "tracks", "log"] as const) {
    expect(turnTabForMobileTab(mobileTabForTurnTab(tab))).toBe(tab);
  }
});

/**
 * The regression itself: static markup cannot run an effect, so this pins the
 * wiring lines that make the hand-off real, plus the declaration edge that
 * used to open a separate chooser dialog.
 */
test("the archive uses the same page on both layouts", () => {
  const shell = readFileSync(join(__dirname, "BoardLayout.tsx"), "utf8");
  expect(shell).toContain('activeTab={activeMobileTab === "orders" ? "action" : activeMobileTab}');
  expect(shell).not.toContain("setRailTab");
  // The War body carries the declaration form, not only a running war's report.
  expect(shell).toContain("<WarDeclarationPanel");

  const model = readFileSync(join(__dirname, "useBoardModel.ts"), "utf8");
  // Both shells move on the war's rising edge; the phone sheet also opens.
  expect(model).toContain('setMobileTab("war");');
  expect(model).toContain("if (declarationWaiting && !declarationWasWaiting.current) {");
});
