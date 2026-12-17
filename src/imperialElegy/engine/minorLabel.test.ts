/**
 * `minorLabel` — a minor is stored by its own *name* ("Qing China", "Two
 * Sicilies"), and the printed name lives on its home space.  The contract is
 * "read the home space's bilingual label, not the stored key": Two Sicilies is
 * printed at Naples, Persia at Qajar Persia, so the stored key is never the text
 * a player should read.  An unknown minor and the German-unification group keep
 * their own wording.
 */
import {MINOR_POWER_HOMES} from "../constant/setup";
import {SPACES, spaceLabel} from "../constant/spaces";
import {minorLabel} from "./minorLabel";

test("a minor's printed name comes from its home space, not the stored key", () => {
  expect(minorLabel("Persia", "en")).toBe("Qajar Persia");
  expect(minorLabel("Persia", "zh_CN")).toBe("卡扎尔波斯");
  expect(minorLabel("Two Sicilies", "en")).toBe("Naples");
  expect(minorLabel("Two Sicilies", "zh_CN")).toBe("那不勒斯");
  expect(minorLabel("Egypt", "en")).toBe("Egypt");
  expect(minorLabel("Egypt", "zh_CN")).toBe("埃及");
  expect(minorLabel("Belgium", "zh_CN")).toBe("比利时");
});

test("the printed label is the home space's own", () => {
  for (const minor of ["Saxony", "Serbia", "Qing China"]) {
    const home = MINOR_POWER_HOMES[minor];
    expect(SPACES[home]).toBeDefined();
    expect(minorLabel(minor, "en")).toBe(spaceLabel(home, "en"));
    expect(minorLabel(minor, "zh_CN")).toBe(spaceLabel(home, "zh_CN"));
  }
});

test("an empty id prints as a generic neutral", () => {
  expect(minorLabel("", "en")).toBe("a minor power");
  expect(minorLabel("", "zh_CN")).toBe("一个中立方");
});

test("the German-unification group is one named group", () => {
  expect(minorLabel("German minors", "en")).toBe("the German minors");
  expect(minorLabel("German minors", "zh_CN")).toBe("德意志诸小国");
});

test("a name with no home mapping prints as it is stored", () => {
  expect(minorLabel("Atlantis", "en")).toBe("Atlantis");
  expect(minorLabel("Atlantis", "zh_CN")).toBe("Atlantis");
});
