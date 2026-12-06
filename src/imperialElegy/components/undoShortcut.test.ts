import {isFormControlTarget, isUndoShortcut} from "./undoShortcut";

/** A DOM-like target good enough for `closest`. */
const targetInside = (selector: string | null): EventTarget => {
  const match = selector === null ? null : {tagName: "DIV"};
  return {
    closest(asked: string): unknown {
      return asked === selector ? match : null;
    },
  } as unknown as EventTarget;
};

const FORM_CONTROL = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

describe("the undo shortcut", () => {
  test("Cmd+Z and Ctrl+Z both match, in either letter case", () => {
    expect(isUndoShortcut({key: "z", metaKey: true}, false)).toBe(true);
    expect(isUndoShortcut({key: "Z", metaKey: true}, false)).toBe(true);
    expect(isUndoShortcut({key: "z", ctrlKey: true}, false)).toBe(true);
    expect(isUndoShortcut({key: "Z", ctrlKey: true}, false)).toBe(true);
  });

  test("a plain z, another key, or Ctrl+Z with no Ctrl both miss", () => {
    expect(isUndoShortcut({key: "z"}, false)).toBe(false);
    expect(isUndoShortcut({key: "y", ctrlKey: true}, false)).toBe(false);
    expect(isUndoShortcut({key: "Escape", metaKey: true}, false)).toBe(false);
  });

  test("redo's Ctrl+Shift+Z and window-manager Alt+Ctrl+Z are left alone", () => {
    expect(isUndoShortcut({key: "z", ctrlKey: true, shiftKey: true}, false)).toBe(false);
    expect(isUndoShortcut({key: "z", metaKey: true, shiftKey: true}, false)).toBe(false);
    expect(isUndoShortcut({key: "z", ctrlKey: true, altKey: true}, false)).toBe(false);
    expect(isUndoShortcut({key: "z", metaKey: true, altKey: true}, false)).toBe(false);
  });

  test("holding both modifiers at once is not the chord", () => {
    expect(isUndoShortcut({key: "z", ctrlKey: true, metaKey: true}, false)).toBe(false);
  });

  test("a key typed into a form control is not a shortcut", () => {
    expect(isUndoShortcut({key: "z", metaKey: true}, true)).toBe(false);
    // Without the explicit flag the target itself is inspected.
    expect(isUndoShortcut({key: "z", metaKey: true, target: targetInside(FORM_CONTROL)})).toBe(false);
    expect(isUndoShortcut({key: "z", metaKey: true, target: targetInside(null)})).toBe(true);
  });

  test("an IME composition is never read as the chord", () => {
    expect(isUndoShortcut({key: "z", metaKey: true, isComposing: true}, false)).toBe(false);
    expect(isUndoShortcut({key: "z", metaKey: true, keyCode: 229}, false)).toBe(false);
  });

  test("an event another surface already handled is left alone", () => {
    expect(isUndoShortcut({key: "z", metaKey: true, defaultPrevented: true}, false)).toBe(false);
  });

  test("a target without closest is not a form control", () => {
    expect(isFormControlTarget(null)).toBe(false);
    expect(isFormControlTarget(undefined)).toBe(false);
    expect(isFormControlTarget({} as EventTarget)).toBe(false);
  });
});
