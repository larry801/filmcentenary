import React from "react";

/**
 * Whether the pointer is a finger or pen rather than a mouse, so the map help
 * names the gesture the reader has. No `window` (SSR, node tests) reads
 * `false`, matching `useIsPhone`.
 */
const COARSE_QUERY = "(pointer: coarse)";

export const useCoarsePointer = (): boolean => {
  const read = (): boolean =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(COARSE_QUERY).matches
      : false;
  const [coarse, setCoarse] = React.useState(read);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(COARSE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setCoarse(event.matches);
    setCoarse(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return coarse;
};

/** The map's one-line help, in the gesture the reader has. */
export const mapHelp = (locale: "en" | "zh_CN", coarse: boolean): string => {
  if (locale === "zh_CN") return coarse ? "拖动平移 · 双指缩放 · 点击空间" : "滚轮缩放 · 拖动平移 · 点击空间";
  return coarse ? "drag to pan · pinch to zoom · click a space" : "wheel to zoom · drag to pan · click a space";
};
