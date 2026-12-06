/**
 * Ctrl/⌘+Z undoes the last local action.
 *
 * The local shells offer a one-step undo; this is its keyboard twin, next to
 * the dock's "撤回" button.  The predicate is pure so the key matrix (modifier
 * combinations, a form control, an IME composition, an event another surface
 * already handled) is testable in the Node environment, where no DOM keyboard
 * event exists — the same shape as `referenceShortcut.ts`.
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
 * A bare Cmd+Z (macOS) or Ctrl+Z (elsewhere) that the board should act on.
 *
 * Shift+Ctrl+Z is the common *redo* binding and Alt is a window-manager chord,
 * so both are left alone.  A composition (keyCode 229 is the historical
 * sentinel some browsers still send) and any event another surface already
 * handled are ignored, exactly like `?`.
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
