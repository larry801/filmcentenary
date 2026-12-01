import {jsonEqual, reuseStable, StableProjectionCache} from "./reuseStable";

describe("jsonEqual", () => {
    it("deep + order sensitive like JSON.stringify", () => {
        expect(jsonEqual({a: 1, b: 2}, {a: 1, b: 2})).toBe(true);
        expect(jsonEqual({a: 1, b: 2}, {b: 2, a: 1})).toBe(false); // key order differs
        expect(jsonEqual([1, 2, 3], [1, 2, 3])).toBe(true);
        expect(jsonEqual([1, 2], [1, 2, 3])).toBe(false);
        expect(jsonEqual({a: undefined}, {})).toBe(true); // undefined keys dropped by JSON
        expect(jsonEqual(1, 1)).toBe(true);
        expect(jsonEqual("x", "x")).toBe(true);
        expect(jsonEqual(null, null)).toBe(true);
        expect(jsonEqual(null, {})).toBe(false);
    });
});

describe("reuseStable", () => {
    it("never changes JSON output", () => {
        const next = {a: 1, b: {c: [1, 2, {d: 3}]}, e: "x", f: null, g: [], h: {}};
        const prev = {a: 1, b: {c: [1, 2, {d: 3}]}, e: "y", f: null, g: [], h: {}};
        const out = reuseStable(prev, next);
        expect(JSON.stringify(out)).toBe(JSON.stringify(next));
    });

    it("reuses references for unchanged subtrees, replaces changed ones", () => {
        const shared = {k: [1, 2, 3]};
        const prev = {a: shared, b: {x: 1}, list: [shared, {y: 2}], n: 1};
        const next = {a: {k: [1, 2, 3]}, b: {x: 1}, list: [{k: [1, 2, 3]}, {y: 2}], n: 2};
        const out = reuseStable(prev, next) as typeof next;
        expect(out.a).toBe(prev.a); // unchanged subtree reused
        expect(out.b).toBe(prev.b);
        expect(out.list[0]).toBe(prev.list[0]); // deep-equal array element reused
        expect(out.list[1]).toBe(prev.list[1]);
        expect(out.n).toBe(2); // changed scalar replaced
        expect(JSON.stringify(out)).toBe(JSON.stringify(next));
    });

    it("reuses the whole previous object when nothing changed", () => {
        const prev = {a: 1, b: [2, 3], c: {d: 4}};
        const next = {a: 1, b: [2, 3], c: {d: 4}};
        expect(reuseStable(prev, next)).toBe(prev);
    });

    it("does not mutate prev or next", () => {
        const prev = {a: {b: 1}};
        const next = {a: {b: 2}};
        const prevSnap = JSON.stringify(prev);
        const nextSnap = JSON.stringify(next);
        reuseStable(prev, next);
        expect(JSON.stringify(prev)).toBe(prevSnap);
        expect(JSON.stringify(next)).toBe(nextSnap);
    });

    it("handles arrays shorter/longer and undefined", () => {
        const out = reuseStable([1, 2, 3], [1, 2]) as number[];
        expect(out).toEqual([1, 2]);
        expect(reuseStable(undefined, {a: 1})).toEqual({a: 1});
    });
});

describe("StableProjectionCache", () => {
    it("keeps per-key identity stable when content is unchanged", () => {
        const cache = new StableProjectionCache();
        const first = cache.stabilize("seat:0", {a: [1, 2], b: {c: 3}});
        const second = cache.stabilize("seat:0", {a: [1, 2], b: {c: 3}});
        expect(second).toBe(first);
        // a different key is independent
        const other = cache.stabilize("seat:1", {a: [1, 2], b: {c: 3}});
        expect(other).not.toBe(first);
        // changed content returns a new object but reuses stable subtrees
        const third = cache.stabilize("seat:0", {a: [1, 2], b: {c: 4}});
        expect(third).not.toBe(first);
        expect(third.a).toBe(first.a);
        expect(JSON.stringify(third)).toBe(JSON.stringify({a: [1, 2], b: {c: 4}}));
    });
});
