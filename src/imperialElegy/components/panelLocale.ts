/** Test-only seam: a live view of the locale a suite selected through its stubbed i18n module; the production default (`null`) keeps the real locale. */
import type {IELocale} from "./i18n";

let current: IELocale | null = null;

/** The locale a suite selected, or null in production. */
export const panelLocale = (): IELocale | null => current;

/** Publish the suite's locale (tests only). */
export const setPanelLocale = (locale: IELocale | null): void => {
  current = locale;
};

/** A live view shaped like `InjectedUi.locale`. */
export const panelLocaleView = {get current(): IELocale | null {
  return current;
}};

/** The sentence tables read straight from `i18n.ts` from outside every `jest.mock` scope, so a stubbing suite still gets real strings. */
const readReal = (path: string): {ieStringsFor: (locale: "en" | "zh_CN") => import("./i18n").IEStrings} => {
  const jestGlobal = (globalThis as {jest?: {requireActual?: (module: string) => unknown}}).jest;
  if (jestGlobal?.requireActual !== undefined) return jestGlobal.requireActual(path) as never;
  // Outside Jest (the production bundle) the test-only caller requires it directly.
  return (require as unknown as (module: string) => unknown)(path) as never;
};

export const ieStringsOf = (locale: "en" | "zh_CN") => readReal("./i18n").ieStringsFor(locale);
