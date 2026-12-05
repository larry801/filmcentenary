/**
 * The page's language and title follow the board's language.
 *
 * `index.html` hardcodes `<html lang="en">` and the document title is the shell
 * app's ("Film Centenary"), so a zh_CN board told a screen reader it was
 * English and every tab read as the wrong game.  UI_CHECKLIST §10 recorded the
 * root `lang` as a settled defect; this hook fixes it for as long as an
 * Imperial Elegy board is mounted.
 *
 * Only the visible board mounts `BoardLayout` (a hotseat's hidden seats render
 * nothing), so six mounted clients do not fight over `document.title`.
 *
 * `document` is touched through a guard and every access is wrapped: the module
 * is imported by Node tests and the server bundle, neither of which has a
 * document at module scope.  The previous values are captured once on mount and
 * restored when the board unmounts, so the other games keep their own `lang`
 * and title.
 */

import React from "react";

export type DocumentLocale = "en" | "zh_CN";

/** What the root `<html>` and the tab should say for a board language. */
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
    // A locked-down context can refuse a write; the board must still render.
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

/**
 * Bind the document's language and title to the board's for as long as it is
 * mounted.  `title` is the localized game name (`t.title`).
 */
export const useDocumentLocale = (locale: DocumentLocale, title: string): void => {
  // The previous values belong to whatever was rendered before this board: the
  // shell app, or another game's page.  They are captured on the first render
  // only; a language switch re-applies but must not record the board's own
  // values as "previous", or leaving the board would leave its title behind.
  const previous = React.useRef<{lang: string; title: string} | null | undefined>(undefined);
  React.useEffect(() => {
    const replaced = applyDocumentLocale(locale, title);
    if (previous.current === undefined) previous.current = replaced;
  }, [locale, title]);
  // Restore once, on unmount only, with the values the board replaced.
  React.useEffect(() => () => restoreDocumentLocale(previous.current ?? null), []);
};
