import React from "react";

/**
 * `useMediaQuery` without a component library.
 *
 * Server rendering has no `window.matchMedia`, so the first value is always
 * `false`; React then re-renders with the real answer on mount.  That matches
 * what the board's Jest suites (which render to static markup) expect, and it
 * keeps hydration from throwing on markup that differs by viewport.
 */
export const useVQMediaQuery = (query: string): boolean => {
    const subscribe = React.useCallback((onChange: () => void) => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
        const list = window.matchMedia(query);
        list.addEventListener("change", onChange);
        return () => list.removeEventListener("change", onChange);
    }, [query]);
    const matches = React.useCallback(
        () => typeof window !== "undefined" && typeof window.matchMedia === "function" &&
            window.matchMedia(query).matches,
        [query]);
    return React.useSyncExternalStore(subscribe, matches, () => false);
};
