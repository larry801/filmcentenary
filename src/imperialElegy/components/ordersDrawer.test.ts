import {readFileSync} from "node:fs";
import {join} from "node:path";

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

test("the archive reserves one column independently of its selected page", () => {
  const archive = readStyle("70-archive.css");
  expect(archive).toContain("clamp(320px, 27vw, 420px)");
  expect(archive).toContain('.ie-turn-slot[data-open="false"] { display: none; }');
  // The bottom row is the hand bar (auto: 48 px folded, its own height open), not
  // the fixed seat-strip row it replaced.
  expect(readStyle("20-shell.css")).toContain("56px minmax(0, 1fr) auto");
  expect(readStyle("30-panels.css")).toContain(".ie-turn-body[hidden] { display: none; }");
  for (const file of ["30-panels.css", "40-cards.css", "50-map.css", "70-archive.css"]) {
    expect(readStyle(file)).not.toMatch(/--ie-wing|--ie-orders-drawer|data-hand-open/);
  }
});
