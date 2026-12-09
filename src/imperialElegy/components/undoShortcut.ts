/**
 * Ctrl/⌘+Z undoes the last local action — the keyboard twin of the dock's
 * "撤回" button.  The predicate is pure so the key matrix is testable without a
 * DOM, the same shape as `referenceShortcut.ts`.
 */

/** The subset of `KeyboardEvent` the shortcut reads. */
export interface UndoKeyEvent {
  key: string;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  /** The event target, as the board's other key handlers inspect it. */
  target?: EventTarget | null;
}

const FORM_CONTROL =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** Whether the event landed inside a control that owns printable keys. */
export const isFormControlTarget = (target: EventTarget | null | undefined): boolean => {
  const element = target as (Element & {closest?: (selector: string) => Element | null}) | null;
  return element !== null && element !== undefined &&
    typeof element.closest === "function" && element.closest(FORM_CONTROL) !== null;
};

/**
 * A bare Cmd+Z (macOS) or Ctrl+Z (elsewhere) the board should act on.
 *
 * Shift+Ctrl+Z is the common redo binding and Alt a window-manager chord, so
 * both are left alone, as are IME composition (keyCode 229) and events another
 * surface already handled, exactly like `?`.
 */
export const isUndoShortcut = (
  event: UndoKeyEvent,
  fromFormControl: boolean = isFormControlTarget(event.target),
): boolean => {
  const plain = (event.ctrlKey === true) !== (event.metaKey === true);
  return event.key.toLowerCase() === "z" &&
    plain &&
    event.altKey !== true &&
    event.shiftKey !== true &&
    event.defaultPrevented !== true &&
    event.isComposing !== true &&
    event.keyCode !== 229 &&
    !fromFormControl;
};
