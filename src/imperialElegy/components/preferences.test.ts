/**
 * Card-face preference storage, run in the node test environment — exactly the
 * situation the module must survive: no `window`, no `localStorage`, and a
 * storage mock that can throw at any time.
 */
import {
  CARD_FACE_KEY,
  DEFAULT_DEFER_WHILE_READING,
  DEFAULT_DIRECT_MOVE,
  DEFAULT_MAP_VIEW,
  DEFAULT_TABLE_ART,
  DEFAULT_TABLE_TOKENS,
  DEFER_WHILE_READING_KEY,
  DIRECT_MOVE_KEY,
  MAP_VIEW_KEY,
  SHOW_UNAVAILABLE_KEY,
  TABLE_ART_KEY,
  TABLE_TOKENS_KEY,
  cardImageSrc,
  defaultPreferenceStorage,
  readCardFace,
  readDeferWhileReading,
  readDirectMove,
  readMapView,
  readShowUnavailable,
  readTableArt,
  readTableTokens,
  writeCardFace,
  writeDeferWhileReading,
  writeDirectMove,
  writeMapView,
  writeShowUnavailable,
  writeTableArt,
  writeTableTokens,
} from "./preferences";
import type {PreferenceStorage} from "./preferences";

const storageWith = (value: string | null): PreferenceStorage => ({
  getItem: (key: string) => (key === CARD_FACE_KEY ? value : null),
  setItem: () => undefined,
});

const throwingStorage = (): PreferenceStorage => ({
  getItem: () => {
    throw new Error("storage blocked");
  },
  setItem: () => {
    throw new Error("quota exceeded");
  },
});

afterEach(() => {
  delete (globalThis as {localStorage?: PreferenceStorage}).localStorage;
});

describe("readCardFace", () => {
  test("defaults to svg when there is no storage at all", () => {
    expect(readCardFace(null)).toBe("svg");
    expect(readCardFace()).toBe("svg");
  });

  test("defaults to svg when the key is missing", () => {
    expect(readCardFace(storageWith(null))).toBe("svg");
  });

  test("defaults to svg for an unrecognised stored value", () => {
    expect(readCardFace(storageWith("poster"))).toBe("svg");
    expect(readCardFace(storageWith(""))).toBe("svg");
  });

  test("defaults to svg when reading throws", () => {
    expect(readCardFace(throwingStorage())).toBe("svg");
  });

  test("round-trips the print preference", () => {
    let saved: string | null = null;
    const storage: PreferenceStorage = {
      getItem: (key: string) => (key === CARD_FACE_KEY ? saved : null),
      setItem: (key: string, value: string) => {
        expect(key).toBe(CARD_FACE_KEY);
        saved = value;
      },
    };

    expect(readCardFace(storage)).toBe("svg");
    writeCardFace("print", storage);
    expect(saved).toBe("print");
    expect(readCardFace(storage)).toBe("print");
    writeCardFace("svg", storage);
    expect(readCardFace(storage)).toBe("svg");
  });
});

describe("writeCardFace", () => {
  test("silently ignores missing storage", () => {
    expect(() => writeCardFace("print", null)).not.toThrow();
  });

  test("silently ignores storage errors", () => {
    expect(() => writeCardFace("print", throwingStorage())).not.toThrow();
  });
});

describe("defaultPreferenceStorage", () => {
  test("returns the usable global storage when present", () => {
    const storage = storageWith("print");
    (globalThis as {localStorage?: PreferenceStorage}).localStorage = storage;
    expect(defaultPreferenceStorage()).toBe(storage);
  });

  test("returns null when the global storage throws", () => {
    (globalThis as {localStorage?: PreferenceStorage}).localStorage = throwingStorage();
    expect(defaultPreferenceStorage()).toBeNull();
  });
});

describe("cardImageSrc", () => {
  test("prefixes the public imperial-elegy path", () => {
    expect(cardImageSrc("cards/action-001.jpg")).toBe("/imperial-elegy/cards/action-001.jpg");
    expect(cardImageSrc("/cards/action-001.jpg")).toBe("/imperial-elegy/cards/action-001.jpg");
  });

  test("returns null for an empty or missing image", () => {
    expect(cardImageSrc(undefined)).toBeNull();
    expect(cardImageSrc(null)).toBeNull();
    expect(cardImageSrc("")).toBeNull();
  });
});

const deferStorage = (initial: string | null): PreferenceStorage & {value: string | null} => {
  const box = {
    value: initial,
    getItem: (key: string) => (key === DEFER_WHILE_READING_KEY ? box.value : null),
    setItem: (key: string, value: string) => {
      expect(key).toBe(DEFER_WHILE_READING_KEY);
      box.value = value;
    },
  };
  return box;
};

describe("deferring prompts while reading History", () => {
  test("holds prompts by default, including with no storage", () => {
    expect(DEFAULT_DEFER_WHILE_READING).toBe(true);
    expect(readDeferWhileReading(null)).toBe(true);
    expect(readDeferWhileReading()).toBe(true);
    expect(readDeferWhileReading(deferStorage(null))).toBe(true);
    // Anything but an explicit "off" (an old save, a damaged value) keeps the default.
    expect(readDeferWhileReading(deferStorage("on"))).toBe(true);
    expect(readDeferWhileReading(deferStorage("yes"))).toBe(true);
  });

  test("holds prompts when reading throws", () => {
    expect(readDeferWhileReading(throwingStorage())).toBe(true);
  });

  test("round-trips the reader's choice", () => {
    const storage = deferStorage(null);
    writeDeferWhileReading(false, storage);
    expect(storage.value).toBe("off");
    expect(readDeferWhileReading(storage)).toBe(false);
    writeDeferWhileReading(true, storage);
    expect(storage.value).toBe("on");
    expect(readDeferWhileReading(storage)).toBe(true);
  });

  test("a failed write is ignored", () => {
    expect(() => writeDeferWhileReading(false, null)).not.toThrow();
    expect(() => writeDeferWhileReading(false, throwingStorage())).not.toThrow();
  });
});

const unavailableStorage = (initial: string | null): PreferenceStorage & {value: string | null} => {
  const box = {
    value: initial,
    getItem: (key: string) => (key === SHOW_UNAVAILABLE_KEY ? box.value : null),
    setItem: (key: string, value: string) => {
      expect(key).toBe(SHOW_UNAVAILABLE_KEY);
      box.value = value;
    },
  };
  return box;
};

describe("readShowUnavailable", () => {
  test("folds by default, including with no storage", () => {
    expect(readShowUnavailable(null)).toBe(false);
    expect(readShowUnavailable()).toBe(false);
    expect(readShowUnavailable(unavailableStorage(null))).toBe(false);
  });

  test("folds for an unrecognised stored value", () => {
    expect(readShowUnavailable(unavailableStorage("yes"))).toBe(false);
    expect(readShowUnavailable(unavailableStorage(""))).toBe(false);
  });

  test("folds when reading throws", () => {
    expect(readShowUnavailable(throwingStorage())).toBe(false);
  });

  test("round-trips the reader's choice", () => {
    const storage = unavailableStorage(null);
    writeShowUnavailable(true, storage);
    expect(storage.value).toBe("open");
    expect(readShowUnavailable(storage)).toBe(true);
    writeShowUnavailable(false, storage);
    expect(storage.value).toBe("closed");
    expect(readShowUnavailable(storage)).toBe(false);
  });
});

describe("writeShowUnavailable", () => {
  test("silently ignores missing storage", () => {
    expect(() => writeShowUnavailable(true, null)).not.toThrow();
  });

  test("silently ignores storage errors", () => {
    expect(() => writeShowUnavailable(true, throwingStorage())).not.toThrow();
  });
});

const mapStorage = (entries: Record<string, string | null>): PreferenceStorage & {written: Record<string, string>} => {
  const written: Record<string, string> = {};
  return {
    written,
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => {
      written[key] = value;
    },
  };
};

describe("map presentation", () => {
  test("defaults to the felt table on desktop and the sheet on phones", () => {
    expect(DEFAULT_MAP_VIEW).toBe("table");
    expect(DEFAULT_TABLE_ART).toBe("felt");
    expect(readMapView(null)).toBe("table");
    expect(readMapView(null, "sheet")).toBe("sheet");
    expect(readMapView(mapStorage({[MAP_VIEW_KEY]: "sheet"}))).toBe("sheet");
    expect(readTableArt(null)).toBe("felt");
  });

  test("a stored choice is read back", () => {
    expect(readMapView(mapStorage({[MAP_VIEW_KEY]: "table"}))).toBe("table");
    expect(readTableArt(mapStorage({[TABLE_ART_KEY]: "paper"}))).toBe("paper");
  });

  test("an unknown or damaged value falls back to the default", () => {
    expect(readMapView(mapStorage({[MAP_VIEW_KEY]: "hologram"}))).toBe("table");
    expect(readTableArt(mapStorage({[TABLE_ART_KEY]: "velvet"}))).toBe("felt");
  });

  test("a choice is written under the map's own key", () => {
    const storage = mapStorage({});
    writeMapView("table", storage);
    writeTableArt("paper", storage);
    expect(storage.written[MAP_VIEW_KEY]).toBe("table");
    expect(storage.written[TABLE_ART_KEY]).toBe("paper");
  });

  test("storage that throws never breaks the map", () => {
    const storage = throwingStorage();
    expect(readMapView(storage)).toBe("table");
    expect(readTableArt(storage)).toBe("felt");
    expect(readTableTokens(storage)).toBe("standee");
    expect(() => writeMapView("table", storage)).not.toThrow();
    expect(() => writeTableArt("paper", storage)).not.toThrow();
    expect(() => writeTableTokens("flat", storage)).not.toThrow();
  });
});

describe("table counters", () => {
  test("standees are the default, with no storage", () => {
    expect(DEFAULT_TABLE_TOKENS).toBe("standee");
    expect(readTableTokens(null)).toBe("standee");
    expect(readTableTokens()).toBe("standee");
    expect(readTableTokens(mapStorage({[TABLE_TOKENS_KEY]: "velvet"}))).toBe("standee");
  });

  test("the reader's flat choice is read back and written under its own key", () => {
    expect(readTableTokens(mapStorage({[TABLE_TOKENS_KEY]: "flat"}))).toBe("flat");
    const storage = mapStorage({});
    writeTableTokens("flat", storage);
    expect(storage.written[TABLE_TOKENS_KEY]).toBe("flat");
    writeTableTokens("standee", storage);
    expect(storage.written[TABLE_TOKENS_KEY]).toBe("standee");
  });
});

describe("direct token movement", () => {
  test("is on unless the reader turned it off", () => {
    expect(DEFAULT_DIRECT_MOVE).toBe(true);
    expect(readDirectMove(null)).toBe(true);
    expect(readDirectMove()).toBe(true);
    expect(readDirectMove(mapStorage({[DIRECT_MOVE_KEY]: "off"}))).toBe(false);
    expect(readDirectMove(mapStorage({[DIRECT_MOVE_KEY]: "on"}))).toBe(true);
  });

  test("writes its own key and survives blocked storage", () => {
    const storage = mapStorage({});
    writeDirectMove(true, storage);
    expect(storage.written[DIRECT_MOVE_KEY]).toBe("on");
    writeDirectMove(false, storage);
    expect(storage.written[DIRECT_MOVE_KEY]).toBe("off");

    const broken = throwingStorage();
    expect(readDirectMove(broken)).toBe(true);
    expect(() => writeDirectMove(true, broken)).not.toThrow();
  });
});
