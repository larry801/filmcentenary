/**
 * Copied from the Imperial Elegy client (components/useFocusTrap.ts) so Song-Jinn
 * does not depend on that game's theme. Pure React, no game imports.
 *
 * A small hand-rolled focus trap for dialogs and sheets: Tab/Shift+Tab stay
 * inside the overlay, Escape goes to the caller, and focus returns to the
 * opener. A blocking surface passes no Escape handler, so the key is swallowed.
 */
import React from "react";

const TABBABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export const tabbableIn = (root: HTMLElement | null): HTMLElement[] => {
  if (root === null) return [];
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((node) => {
    const laidOut = typeof node.getClientRects === "function" ? node.getClientRects().length > 0 : true;
    return laidOut || node.offsetParent !== null || node === document.activeElement;
  });
};

export interface UseFocusTrapOptions {
  active: boolean;
  onEscape?: () => void;
}

export const useFocusTrap = <T extends HTMLElement>(
  {active, onEscape}: UseFocusTrapOptions,
): React.RefObject<T | null> => {
  const ref = React.useRef<T | null>(null);
  const restoreTo = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!active) return;
    const root = ref.current;
    restoreTo.current = (document.activeElement as HTMLElement | null) ?? null;
    const first = tabbableIn(root)[0] ?? root;
    first?.focus({preventScroll: true});

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Esc") {
        event.preventDefault();
        event.stopPropagation();
        onEscape?.();
        return;
      }
      if (event.key !== "Tab") return;
      const stops = tabbableIn(root);
      if (stops.length === 0) {
        event.preventDefault();
        root?.focus({preventScroll: true});
        return;
      }
      const firstStop = stops[0];
      const lastStop = stops[stops.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (current === firstStop || current === null || !root?.contains(current)) {
          event.preventDefault();
          lastStop.focus();
        }
      } else if (current === lastStop || current === null || !root?.contains(current)) {
        event.preventDefault();
        firstStop.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      restoreTo.current?.focus({preventScroll: true});
    };
  }, [active, onEscape]);

  return ref;
};
