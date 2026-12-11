/**
 * Copied from the Imperial Elegy client (components/useRovingTabs.ts). Pure
 * React, no game imports.
 *
 * Roving tabindex for a `tablist`: arrow keys move between tabs, Home/End jump
 * to the first/last, and the focused tab is selected.
 */
import React from "react";

export interface RovingTabProps {
  ref: (node: HTMLButtonElement | null) => void;
  tabIndex: number;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
}

export const useRovingTabs = (
  keys: readonly string[],
  active: string,
  onSelect: (key: string) => void,
): ((key: string) => RovingTabProps) => {
  const nodes = React.useRef(new Map<string, HTMLButtonElement>());

  const move = (from: number, delta: number): void => {
    if (keys.length === 0) return;
    const next = (from + delta + keys.length) % keys.length;
    const key = keys[next];
    onSelect(key);
    window.setTimeout(() => nodes.current.get(key)?.focus(), 0);
  };

  return (key: string): RovingTabProps => ({
    ref: (node) => {
      if (node) nodes.current.set(key, node);
      else nodes.current.delete(key);
    },
    tabIndex: key === active ? 0 : -1,
    onKeyDown: (event) => {
      const index = keys.indexOf(key);
      if (index < 0) return;
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
          event.preventDefault();
          move(index, 1);
          break;
        case "ArrowLeft":
        case "ArrowUp":
          event.preventDefault();
          move(index, -1);
          break;
        case "Home":
          event.preventDefault();
          move(0, 0);
          break;
        case "End":
          event.preventDefault();
          move(keys.length - 1, 0);
          break;
        default:
          break;
      }
    },
  });
};
