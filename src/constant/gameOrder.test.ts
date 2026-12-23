import {applyGameOrder, clearGameOrder, loadGameOrder, saveGameOrder} from "./gameOrder";
import {getNavGroups, getOrderedNavGroups} from "./navigation";

describe("applyGameOrder", () => {
    const groups = [{key: "film"}, {key: "songJinn"}, {key: "imperialElegy"}, {key: "vq"}];

    it("returns the default order for an empty preference", () => {
        expect(applyGameOrder(groups, []).map((group) => group.key)).toEqual([
            "film",
            "songJinn",
            "imperialElegy",
            "vq",
        ]);
    });

    it("reorders known keys and ignores unknown duplicates", () => {
        expect(applyGameOrder(groups, ["imperialElegy", "missing", "film", "imperialElegy"]).map((group) => group.key)).toEqual([
            "imperialElegy",
            "film",
            "songJinn",
            "vq",
        ]);
    });

    it("appends games that are absent from a saved preference", () => {
        expect(applyGameOrder(groups, ["vq"]).map((group) => group.key)).toEqual([
            "vq",
            "film",
            "songJinn",
            "imperialElegy",
        ]);
    });
});

describe("game order preference", () => {
    const values = new Map<string, string>();
    const storage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
    };
    const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

    beforeEach(() => {
        values.clear();
        Object.defineProperty(globalThis, "localStorage", {value: storage, configurable: true});
    });

    afterAll(() => {
        if (originalStorage) {
            Object.defineProperty(globalThis, "localStorage", originalStorage);
        } else {
            delete (globalThis as {localStorage?: unknown}).localStorage;
        }
    });

    it("saves, loads and clears the preference", () => {
        expect(loadGameOrder()).toEqual([]);
        saveGameOrder(["vq", "film"]);
        expect(loadGameOrder()).toEqual(["vq", "film"]);
        clearGameOrder();
        expect(loadGameOrder()).toEqual([]);
    });

    it("falls back to no preference when the stored value is corrupt", () => {
        storage.setItem("gameOrder", "{not json");
        expect(loadGameOrder()).toEqual([]);
        storage.setItem("gameOrder", JSON.stringify("film"));
        expect(loadGameOrder()).toEqual([]);
    });

    it("still reflects the order in memory when storage is unavailable", () => {
        Object.defineProperty(globalThis, "localStorage", {
            value: {
                getItem: () => { throw new Error("blocked"); },
                setItem: () => { throw new Error("blocked"); },
                removeItem: () => { throw new Error("blocked"); },
            },
            configurable: true,
        });
        expect(() => saveGameOrder(["film"])).not.toThrow();
        expect(loadGameOrder()).toEqual([]);
        expect(() => clearGameOrder()).not.toThrow();
    });
});

describe("navigation game order", () => {
    it("puts Imperial Elegy second by default", () => {
        expect(getNavGroups().map((group) => group.key)).toEqual([
            "film",
            "imperialElegy",
            "songJinn",
            "virginQueen",
        ]);
    });

    it("reads the saved order for both the home page and the drawer", () => {
        const values = new Map<string, string>();
        Object.defineProperty(globalThis, "localStorage", {
            value: {
                getItem: (key: string) => values.get(key) ?? null,
                setItem: (key: string, value: string) => { values.set(key, value); },
                removeItem: (key: string) => { values.delete(key); },
            },
            configurable: true,
        });
        saveGameOrder(["virginQueen", "songJinn"]);
        expect(getOrderedNavGroups().map((group) => group.key)).toEqual([
            "virginQueen",
            "songJinn",
            "film",
            "imperialElegy",
        ]);
    });
});
