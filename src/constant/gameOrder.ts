/**
 * Player-chosen order of the games shown on the home page and in the drawer.
 *
 * The preference stores only the group keys (not labels or routes), so a
 * rename, a locale switch or a newly added game never invalidates it. Unknown
 * and duplicate keys are ignored, and games missing from a saved preference
 * fall back to their default position at the end.
 */

export const GAME_ORDER_STORAGE_KEY = "gameOrder";

export interface OrderableGroup {
    key: string;
}

/** Reorder `groups` to match `order`; omitted or invalid groups keep default order after it. */
export const applyGameOrder = <T extends OrderableGroup>(
    groups: readonly T[],
    order: readonly string[]
): T[] => {
    const byKey = new Map(groups.map((group) => [group.key, group]));
    const result: T[] = [];
    const seen = new Set<string>();
    for (const key of order) {
        const group = byKey.get(key);
        if (group && !seen.has(key)) {
            seen.add(key);
            result.push(group);
        }
    }
    for (const group of groups) {
        if (!seen.has(group.key)) {
            seen.add(group.key);
            result.push(group);
        }
    }
    return result;
};

/**
 * Load the saved key order. Storage can be unavailable (private mode, server
 * rendering, a corrupt value), in which case the default order is used.
 */
export const loadGameOrder = (): string[] => {
    try {
        const raw = globalThis.localStorage?.getItem(GAME_ORDER_STORAGE_KEY);
        const parsed: unknown = JSON.parse(raw ?? "[]");
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((key): key is string => typeof key === "string");
    } catch {
        return [];
    }
};

export const saveGameOrder = (order: readonly string[]): void => {
    try {
        globalThis.localStorage?.setItem(GAME_ORDER_STORAGE_KEY, JSON.stringify(order));
    } catch {
        // The current render still uses the new order; only persistence is lost.
    }
};

export const clearGameOrder = (): void => {
    try {
        globalThis.localStorage?.removeItem(GAME_ORDER_STORAGE_KEY);
    } catch {
        // Nothing to clear when storage is unavailable.
    }
};
