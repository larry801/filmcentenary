import {isFormControlTarget, isReferenceShortcut} from "./referenceShortcut";

/** A DOM-like target good enough for `closest`. */
const targetInside = (selector: string | null): EventTarget => {
  const match = selector === null ? null : {tagName: "DIV"};
  return {
    closest(asked: string): unknown {
      return asked === selector ? match : null;
    },
  } as unknown as EventTarget;
};

describe("the ? shortcut", () => {
  test("a bare question mark opens the reference", () => {
    expect(isReferenceShortcut({key: "?"}, false)).toBe(true);
  });

  test("every other key is left to the board", () => {
    for (const key of ["Escape", "Enter", "/", "e", "Shift"]) {
      expect(isReferenceShortcut({key}, false)).toBe(false);
    }
  });

  test("a key typed into a form control is not a shortcut", () => {
    expect(isReferenceShortcut({key: "?"}, true)).toBe(false);
    // Without the explicit flag the target itself is inspected.
    expect(isReferenceShortcut({key: "?", target: targetInside("input, textarea, select, [contenteditable]:not([contenteditable='false'])")})).toBe(false);
    expect(isReferenceShortcut({key: "?", target: targetInside(null)})).toBe(true);
  });

  test("an IME composition is never read as a shortcut", () => {
    expect(isReferenceShortcut({key: "?", isComposing: true}, false)).toBe(false);
    // Some browsers still send the 229 sentinel for the composition's keydown.
    expect(isReferenceShortcut({key: "?", keyCode: 229}, false)).toBe(false);
  });

  test("an event another surface already handled is left alone", () => {
    expect(isReferenceShortcut({key: "?", defaultPrevented: true}, false)).toBe(false);
  });

  test("a target without closest is not a form control", () => {
    expect(isFormControlTarget(null)).toBe(false);
    expect(isFormControlTarget(undefined)).toBe(false);
    expect(isFormControlTarget({} as EventTarget)).toBe(false);
  });
});
