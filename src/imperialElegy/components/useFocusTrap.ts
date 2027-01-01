/**
 * A small hand-rolled focus trap for the card inspector and chart lightbox: Tab/Shift+Tab stay
 * inside `CardInspector`'s overlay (Tab would otherwise reach the board and trigger an action),
 * Escape goes to the caller, and focus returns to the opener. A modal that must be answered
 * passes no Escape handler, so the key is swallowed; tab stops are read from the DOM each press.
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

/** The focusable elements inside `root`, in DOM order, skipping hidden ones. */
export const tabbableIn = (root: HTMLElement | null): HTMLElement[] => {
  if (root === null) return [];
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((node) => {
    // `offsetParent` is null in a Node and for fixed overlays, so fall back to client rects;
    // in a non-DOM render every element counts as visible.
    const laidOut = typeof node.getClientRects === "function" ? node.getClientRects().length > 0 : true;
    return laidOut || node.offsetParent !== null || node === document.activeElement;
  });
};

// Active traps in mount order: only the newest (topmost) handles Escape and Tab,
// so an overlay left mounted under a modal never competes for the keyboard.
const activeTrapTokens: symbol[] = [];

export interface UseFocusTrapOptions {
  /** Trap only while true; a closed overlay passes everything through. */
  active: boolean;
  /**
   * Escape handler (the overlay's close). Without it the trap *holds* Escape — swallowed, so
   * a blocking modal does not leak the key to the board.
   */
  onEscape?: () => void;
}

export const useFocusTrap = <T extends HTMLElement>(
  {active, onEscape}: UseFocusTrapOptions,
): React.RefObject<T | null> => {
  const ref = React.useRef<T | null>(null);
  const restoreTo = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!active) return;
    const token = Symbol("focusTrap");
    activeTrapTokens.push(token);
    const root = ref.current;
    restoreTo.current = (document.activeElement as HTMLElement | null) ?? null;
    // Move focus in on open, so the first Tab starts inside the overlay.
    const first = tabbableIn(root)[0] ?? root;
    first?.focus({preventScroll: true});

    const onKeyDown = (event: KeyboardEvent) => {
      if (activeTrapTokens[activeTrapTokens.length - 1] !== token) return;
      if (event.key === "Escape" || event.key === "Esc") {
        // Escape belongs to the modal alone: stopping it at document capture keeps it from the
        // board, drawer or toast; with no handler it is swallowed — answered, not escaped.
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
      const index = activeTrapTokens.lastIndexOf(token);
      if (index !== -1) activeTrapTokens.splice(index, 1);
      restoreTo.current?.focus({preventScroll: true});
    };
  }, [active, onEscape]);

  return ref;
};
