/**
 * The printed continent names ("EUROPE", "NORTH AMERICA", …) are decorative
 * lettering on the paper board, but players still read them at fit zoom, so they
 * are held to the visual contract (VISUAL_SYSTEM.md §4.5, rule 4): paper text takes
 * an `--ie-ink*` token, and large text stays at or above 3:1 on the paper.
 *
 * The old rendering was `fill="#a5926f" opacity={0.64}`, which composited to
 * #beae8e — 1.65:1 on the land fill, i.e. effectively invisible.  `yarn
 * ie:contrast` could not catch it: the gate reads `design/tokens.json`, and the
 * label carried a literal hex colour plus an alpha.
 */
import {readFileSync} from "node:fs";
import {join} from "node:path";

const read = (file: string) => readFileSync(join(__dirname, file), "utf8");

const source = read("components/map.tsx");
const tokens = JSON.parse(read("design/tokens.json"));

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const luminance = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m === null) throw new Error(`Not a six-digit hex colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(m[1].slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The `<g>` that prints the continent names, up to its first child. */
const continentGroup = (): string => {
  const at = source.indexOf("Printed continent names");
  expect(at).toBeGreaterThan(-1);
  const end = source.indexOf("</g>", at);
  expect(end).toBeGreaterThan(at);
  return source.slice(at, end);
};

describe("printed continent names", () => {
  it("takes an --ie-ink* token, never a literal colour", () => {
    const group = continentGroup();
    expect(group).toMatch(/fill="var\(--ie-ink(?:-\w+)?\)"/);
    expect(group).not.toMatch(/fill="#[0-9a-f]{3,8}"/i);
  });

  it("carries no opacity, which would ride the contrast down", () => {
    const group = continentGroup();
    expect(group).not.toMatch(/\b(?:fill-?)?[oO]pacity=/);
  });

  it("prints the Chinese names when the board locale is zh_CN", () => {
    expect(source).toContain('locale === "zh_CN" ? continent.nameZh : continent.name');
    for (const nameZh of ["欧洲", "俄罗斯", "亚洲", "非洲", "土耳其", "波斯", "北美洲"]) {
      expect(source).toContain(`nameZh: "${nameZh}"`);
    }
  });

  it("stays at or above 3:1 on the land fill it is printed over", () => {
    const land = "#ebdfc6"; // the `<path d={region.d}>` land fill in map.tsx
    const match = /fill="var\(--ie-([\w-]+)\)"/.exec(continentGroup());
    expect(match).not.toBeNull();
    const value: string | undefined = tokens.color[match![1]];
    expect(value).toBeDefined();
    expect(contrast(value!, land)).toBeGreaterThanOrEqual(3);
  });
});
