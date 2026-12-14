/**
 * `?` opens the rules reference (`VISUAL_SYSTEM.md` §6, `UI_CHECKLIST.md`).
 *
 * The predicate is pure so the key matrix (layout shift, form control, IME
 * composition, already-handled event) is testable without a DOM.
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
 * A bare `?` (Shift+/ on most layouts) the board should act on.
 *
 * `fromFormControl` is passed by the caller because the DOM target is not
 * available everywhere the predicate is tested; keyCode 229 is the IME
 * composition sentinel some browsers still send.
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
