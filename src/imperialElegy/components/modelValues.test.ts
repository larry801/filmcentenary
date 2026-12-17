/**
 * `resolveLocale` — the one place a render picks its UI language.  The board
 * calls it with the module's current locale, but a suite that stubs `i18n`
 * injects one; an unknown injected value must not leak into the render, and the
 * module fallback is "English only if it says en, Chinese otherwise".
 */
import {resolveLocale} from "./modelValues";

describe("resolveLocale", () => {
  test("an injected locale wins over the module's", () => {
    expect(resolveLocale({locale: {current: "en"}}, () => "zh_CN")).toBe("en");
    expect(resolveLocale({locale: {current: "zh_CN"}}, () => "en")).toBe("zh_CN");
  });

  test("a null or unknown injected locale is ignored", () => {
    expect(resolveLocale({locale: {current: null}}, () => "zh_CN")).toBe("zh_CN");
    expect(resolveLocale({locale: {current: "fr" as never}}, () => "en")).toBe("en");
  });

  test("without an injection the module's value decides", () => {
    expect(resolveLocale(undefined, () => "en")).toBe("en");
    expect(resolveLocale({}, () => "zh_CN")).toBe("zh_CN");
    // Anything that is not exactly "en" is Chinese, including a stub's blank.
    expect(resolveLocale(undefined, () => "fr")).toBe("zh_CN");
    expect(resolveLocale(undefined, () => "")).toBe("zh_CN");
  });
});
