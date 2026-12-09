/**
 * The page's language and title follow the board's (UI_CHECKLIST §10: `index.html`
 * hardcodes `lang="en"` and the shell app's title). Only the visible board mounts
 * `BoardLayout`, so hotseat clients do not fight over `document.title`.
 *
 * `document` is guarded because Node tests and the server bundle import this module
 * without one; the replaced values are captured on mount and restored on unmount.
 */

import React from "react";

export type DocumentLocale = "en" | "zh_CN";

/** The `lang` and title for a board language. */
export const documentLocaleFor = (locale: DocumentLocale, title: string): {lang: string; title: string} => ({
  lang: locale === "zh_CN" ? "zh-CN" : "en",
  title,
});

interface DocumentLike {
  documentElement?: {lang?: string} | null;
  title?: string;
}

const documentOrNull = (): DocumentLike | null => {
  try {
    const doc = (globalThis as {document?: DocumentLike}).document;
    return doc ?? null;
  } catch {
    return null;
  }
};

/** Apply the language and title; returns the values it replaced. */
export const applyDocumentLocale = (
  locale: DocumentLocale,
  title: string,
  doc: DocumentLike | null = documentOrNull(),
): {lang: string; title: string} | null => {
  if (doc === null) return null;
  const previous = {
    lang: doc.documentElement?.lang ?? "",
    title: typeof doc.title === "string" ? doc.title : "",
  };
  const next = documentLocaleFor(locale, title);
  try {
    if (doc.documentElement !== null && doc.documentElement !== undefined) {
      doc.documentElement.lang = next.lang;
    }
    doc.title = next.title;
  } catch {
    // A locked-down context may refuse a write; the board must still render.
  }
  return previous;
};

/** Restore what `applyDocumentLocale` replaced. */
export const restoreDocumentLocale = (
  previous: {lang: string; title: string} | null,
  doc: DocumentLike | null = documentOrNull(),
): void => {
  if (previous === null || doc === null) return;
  try {
    if (doc.documentElement !== null && doc.documentElement !== undefined) {
      doc.documentElement.lang = previous.lang;
    }
    doc.title = previous.title;
  } catch {
    // See above: cosmetic-only.
  }
};

/** Bind the document's language and title to the board's while mounted. */
export const useDocumentLocale = (locale: DocumentLocale, title: string): void => {
  // The previous values belong to the shell app or another game, so they are captured
  // on the first render only: a language switch must not record the board's own values,
  // or leaving the board would leave its title behind.
  const previous = React.useRef<{lang: string; title: string} | null | undefined>(undefined);
  React.useEffect(() => {
    const replaced = applyDocumentLocale(locale, title);
    if (previous.current === undefined) previous.current = replaced;
  }, [locale, title]);
  // Restore once, on unmount only, with the values the board replaced.
  React.useEffect(() => () => restoreDocumentLocale(previous.current ?? null), []);
};
