/**
 * D04 — random-call accounting: the engine draws only from the seeded plugin.
 *
 * `tools/ie-sim/determinism.test.ts` proves a seeded match *is* a function of its
 * seed, but only for the paths it reaches; this guard is the complement, a static
 * scan of every reducer-reachable module that refuses an ambient source of
 * randomness — a `Math.random()` in an effect, a hidden `Date.now()` in a
 * tie-break, a `crypto.randomUUID()` id. The rule is mechanical: roll only
 * through `ctx.random` (or the state-keyed hotseat stand-in in
 * `engine/botRandom.ts`). A wall clock is legitimate in `components/` (not
 * scanned) and in tests (skipped by path); `new Date(x)` is parsing, so only the
 * no-argument form is refused, and `String(Date.now())` is refused too.
 */
import {readdirSync, readFileSync, statSync} from "node:fs";
import {join, relative} from "node:path";

const SRC = join(__dirname);

/**
 * The modules a dispatched move (or its hooks) can execute: this module's own
 * engine plus the two shared helpers it imports from one level up.
 */
const SCANNED = [
  join(SRC, "engine"),
  join(SRC, "moves.ts"),
  join(SRC, "game.ts"),
  join(SRC, "configuration.ts"),
  join(SRC, "..", "pluginApi.ts"),
  join(SRC, "..", "reuseStable.ts"),
];

/** Refused ambient randomness / clock reads, and why each breaks a saved match. */
const FORBIDDEN: {pattern: RegExp; why: string}[] = [
  {pattern: /\bMath\.random\s*\(/, why: "Math.random() is not seeded, so two runs of one seed diverge"},
  {pattern: /\bDate\.now\s*\(/, why: "Date.now() is a wall clock: the same replay gives a different value"},
  {pattern: /\bperformance\.now\s*\(/, why: "performance.now() is a wall clock"},
  {pattern: /\bnew Date\(\s*\)/, why: "new Date() with no argument reads the clock"},
  {pattern: /\bcrypto\.\w+/, why: "crypto is unseeded; ids must come from the state or ctx.random"},
];

const walk = (path: string, out: string[] = []): string[] => {
  const stats = statSync(path);
  if (!stats.isDirectory()) {
    if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
    return out;
  }
  for (const entry of readdirSync(path).sort()) walk(join(path, entry), out);
  return out;
};

const stripComments = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");

describe("D04 — the engine reads no ambient randomness or clock", () => {
  test("every reducer-reachable module uses only the seeded plugin", () => {
    for (const entry of SCANNED) expect(statSync(entry).isDirectory() || statSync(entry).isFile()).toBe(true);
    const files = SCANNED.flatMap((entry) => walk(entry)).filter(
      (path) => !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"),
    );
    expect(files.length).toBeGreaterThan(45);
    const offenders: string[] = [];
    for (const path of files) {
      const rel = relative(SRC, path).replaceAll("\\", "/");
      const code = stripComments(readFileSync(path, "utf8"));
      for (const [index, line] of code.split("\n").entries()) {
        for (const rule of FORBIDDEN) {
          if (rule.pattern.test(line)) {
            offenders.push(`${rel}:${index + 1}: ${rule.why} — ${line.trim()}`);
          }
        }
      }
    }
    expect(offenders.join("\n")).toBe("");
  });

  test("the scan is sensitive: a planted call in a scanned module is found", () => {
    // The same predicate the test uses, run on a string, so the guard cannot
    // silently stop matching after a rule is edited.
    const planted = "const roll = Math.floor(Math.random() * 6) + 1;";
    expect(FORBIDDEN.some((rule) => rule.pattern.test(planted))).toBe(true);
    const harmless = "const when = new Date(entry.stamp); // parsed, not read";
    expect(FORBIDDEN.some((rule) => rule.pattern.test(stripComments(harmless)))).toBe(false);
  });
});
