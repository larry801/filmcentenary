import {applyDocumentLocale, documentLocaleFor, restoreDocumentLocale} from "./useDocumentLocale";

/** The parts of `document` the hook touches, without a DOM. */
const fakeDocument = (lang: string, title: string) => {
  const doc = {documentElement: {lang}, title};
  return doc;
};

describe("the page language follows the board", () => {
  test("a board language becomes the root lang and the tab title", () => {
    expect(documentLocaleFor("zh_CN", "帝国挽歌")).toEqual({lang: "zh-CN", title: "帝国挽歌"});
    expect(documentLocaleFor("en", "Imperial Elegy")).toEqual({lang: "en", title: "Imperial Elegy"});
  });

  test("applying it reports what it replaced", () => {
    const doc = fakeDocument("en", "Film Centenary");
    const previous = applyDocumentLocale("zh_CN", "帝国挽歌", doc);
    expect(previous).toEqual({lang: "en", title: "Film Centenary"});
    expect(doc.documentElement.lang).toBe("zh-CN");
    expect(doc.title).toBe("帝国挽歌");
  });

  test("restoring puts the shell's own values back", () => {
    const doc = fakeDocument("zh-CN", "帝国挽歌");
    restoreDocumentLocale({lang: "en", title: "Film Centenary"}, doc);
    expect(doc.documentElement.lang).toBe("en");
    expect(doc.title).toBe("Film Centenary");
  });

  test("a missing document (Node, SSR) is not an error", () => {
    expect(applyDocumentLocale("en", "Imperial Elegy", null)).toBeNull();
    expect(() => restoreDocumentLocale({lang: "en", title: "x"}, null)).not.toThrow();
  });
});
