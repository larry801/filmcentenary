import {readFileSync} from "fs";
import {join} from "path";

/**
 * Contrast is computed from the token file itself, so a palette edit cannot
 * silently regress accessibility. Small text needs 4.5:1, non-text marks and
 * boundaries 3:1 (WCAG 2.x AA).
 */
const css = readFileSync(join(__dirname, "..", "styles", "sj-tokens.css"), "utf8");
const token = (name: string): string => {
  const match = css.match(new RegExp(`--${name}\\s*:\\s*(#[0-9A-Fa-f]{6})`));
  if (match === null) throw new Error(`missing token --${name}`);
  return match[1];
};

const channel = (value: number): number => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

const luminance = (hex: string): number => {
  const value = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((value >> 16) & 0xff) +
    0.7152 * channel((value >> 8) & 0xff) +
    0.0722 * channel(value & 0xff);
};

const contrast = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

const pairs: Array<[string, string, number, string]> = [
  ["sj-ink", "sj-panel", 4.5, "body text"],
  ["sj-ink", "sj-ground", 4.5, "body text on ground"],
  ["sj-ink-2", "sj-panel", 4.5, "secondary text"],
  ["sj-ink-muted", "sj-panel", 4.5, "muted text"],
  ["sj-accent", "sj-panel", 4.5, "primary action text"],
  ["sj-on-accent", "sj-accent", 4.5, "primary button label"],
  ["sj-song-ink", "sj-panel", 4.5, "Song faction text"],
  ["sj-jin-ink", "sj-panel", 4.5, "Jin faction text"],
  ["sj-owed", "sj-panel", 4.5, "owed / hostile text"],
  ["sj-ok", "sj-panel", 4.5, "success text"],
  ["sj-warn", "sj-panel", 4.5, "warning text"],
  ["sj-danger", "sj-panel", 4.5, "danger text"],
  ["sj-rule-strong", "sj-panel", 3, "strong boundary"],
  ["sj-song", "sj-panel", 3, "Song faction mark"],
];

describe("Song-Jinn colour tokens", () => {
  it.each(pairs)("%s on %s reaches %s:1 (%s)", (foreground, background, minimum) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(minimum);
  });

  it("keeps the Song mark distinct from the interaction accent", () => {
    // The orange is a mark; the accent is the only interaction colour. They
    // must not collapse into the same value.
    expect(token("sj-song")).not.toBe(token("sj-accent"));
    expect(token("sj-song-ink")).toBe(token("sj-accent"));
  });
});
