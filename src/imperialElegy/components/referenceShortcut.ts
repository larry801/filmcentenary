/**
 * `?` opens the rules reference.
 *
 * `MINIMAL_UI.md` §6 and `UI_CHECKLIST.md` already document the shortcut ("?
 * opens the reference", next to Enter and Esc), but the board never listened
 * for it: only Esc and Enter had handlers.  A reader who learned the shortcut
 * from the docs pressed it and nothing happened.
 *
 * The test is a pure predicate so the key matrix (layout shift, a form control,
 * an IME composition, an event another surface already handled) is testable in
 * the Node test environment, where no DOM keyboard event exists.
 */

/** The subset of `KeyboardEvent` the shortcut reads. */
export interface ReferenceKeyEvent {
  key: string;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  keyCode?: number;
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
 * A bare `?` (Shift+/ on most layouts) that the board should act on.
 *
 * `fromFormControl` is passed in by the caller because the DOM target is not
 * available in every environment this predicate is tested from.  An IME
 * composition must never be read as a shortcut (keyCode 229 is the historical
 * composition sentinel some browsers still send).
 */
export const isReferenceShortcut = (
  event: ReferenceKeyEvent,
  fromFormControl: boolean = isFormControlTarget(event.target),
): boolean =>
  event.key === "?" &&
  event.defaultPrevented !== true &&
  event.isComposing !== true &&
  event.keyCode !== 229 &&
  !fromFormControl;
