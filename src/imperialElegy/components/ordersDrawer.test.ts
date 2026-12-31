import {readFileSync} from "node:fs";
import {join} from "node:path";

const stylesDir = join(__dirname, "styles");
const readStyle = (file: string) => readFileSync(join(stylesDir, file), "utf8");

test("the archive keeps its column as a spine when folded", () => {
  const archive = readStyle("70-archive.css");
  expect(archive).toContain("clamp(320px, 27vw, 420px)");
  // Folded, the third column is still there: 44 px of book spine, not an
  // absent column.  The body is what hides, so its content leaves the tab
  // order without the map re-flowing into a two-column grid.
  expect(archive).toContain("--ie-archive-w: 44px;");
  expect(archive).toContain('.ie-turn-slot[data-open="false"] .ie-archive-body { display: none; }');
  expect(archive).toContain(".ie-archive-spine {");
  expect(archive).not.toContain('.ie-turn-slot[data-open="false"] { display: none; }');
  // Two rows only: the status strip and the table. The hand floats over the
  // map now, so no grid row is reserved for it.
  expect(readStyle("20-shell.css")).toContain("56px minmax(0, 1fr)");
  expect(readStyle("20-shell.css")).not.toContain("56px minmax(0, 1fr) auto");
  expect(readStyle("30-panels.css")).toContain(".ie-turn-body[hidden] { display: none; }");
  for (const file of ["30-panels.css", "40-cards.css", "50-map.css", "70-archive.css"]) {
    expect(readStyle(file)).not.toMatch(/--ie-wing|--ie-orders-drawer|data-hand-open/);
  }
});
