/**
 * Reference-stabilization helper for `playerView`-style projections.
 *
 * boardgame.io re-runs `playerView` on every sync and hands a brand-new object
 * tree to React. Every subtree then has a fresh identity, which defeats
 * `React.memo`, `useMemo` and context selectors downstream even when nothing
 * about that subtree actually changed.
 *
 * `reuseStable(prev, next)` returns an object that is *deeply equal* to `next`
 * but reuses references from `prev` for any subtree that is unchanged. It is
 * order-sensitive to match `JSON.stringify` semantics exactly:
 *
 *   JSON.stringify(reuseStable(prev, next)) === JSON.stringify(next)
 *
 * always holds. No visible information is added, removed or reordered; this is
 * purely an identity-preserving pass so memoized children can bail out.
 */

type PlainObject = { [key: string]: unknown };

function isPlainObject(value: unknown): value is PlainObject {
    if (typeof value !== "object" || value === null) return false;
    if (Array.isArray(value)) return false;
    return true;
}

/** Order-sensitive deep equality matching `JSON.stringify` output. */
export function jsonEqual(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (a === null || b === null) return a === b;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b)) return false;
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!jsonEqual(a[i], b[i])) return false;
        }
        return true;
    }
    if (typeof a === "object" && typeof b === "object") {
        const aKeys = Object.keys(a as PlainObject).filter(k => (a as PlainObject)[k] !== undefined);
        const bKeys = Object.keys(b as PlainObject).filter(k => (b as PlainObject)[k] !== undefined);
        if (aKeys.length !== bKeys.length) return false;
        for (let i = 0; i < aKeys.length; i++) {
            if (aKeys[i] !== bKeys[i]) return false;
            if (!jsonEqual((a as PlainObject)[aKeys[i]], (b as PlainObject)[bKeys[i]])) return false;
        }
        return true;
    }
    return a === b;
}

function reconcile(prev: unknown, next: unknown): unknown {
    if (jsonEqual(prev, next)) return prev === undefined ? next : prev;
    if (Array.isArray(next)) {
        const prevArr = Array.isArray(prev) ? prev : [];
        const out: unknown[] = new Array(next.length);
        for (let i = 0; i < next.length; i++) {
            out[i] = reconcile(prevArr[i], next[i]);
        }
        return out;
    }
    if (isPlainObject(next)) {
        const prevObj = isPlainObject(prev) ? prev : {};
        const out: PlainObject = {};
        for (const key of Object.keys(next)) {
            const value = next[key];
            if (value === undefined) continue; // matches JSON.stringify dropping undefined
            out[key] = reconcile(prevObj[key], value);
        }
        return out;
    }
    return next;
}

/**
 * Reuse `prev` references wherever `next` is unchanged. `prev` may be
 * `undefined` (first call) and is never mutated.
 */
export function reuseStable<T>(prev: T | undefined, next: T): T {
    return reconcile(prev, next) as T;
}

/**
 * Small per-key cache holding the last stabilized value for each projection
 * target (e.g. each player seat + spectator). Used to keep references stable
 * across repeated `playerView` calls with the same key.
 */
export class StableProjectionCache {
    private readonly byKey = new Map<string, unknown>();

    stabilize<T>(key: string, next: T): T {
        const prev = this.byKey.get(key) as T | undefined;
        const stabilized = reuseStable(prev, next);
        this.byKey.set(key, stabilized);
        return stabilized;
    }

    clear(): void {
        this.byKey.clear();
    }
}
