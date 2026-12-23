/**
 * Every die the engine rolls writes a log line, and every log line is either
 * announced (toast or dialog) or listed as one that already has a dialog of its
 * own.  This suite parses the engine sources for `log(G, …, key, {… roll …})`
 * calls so a new roll cannot slip in silently: the fix for a failure here is to
 * add the key to `ROLL_NOTICES` (or, if it raises its own report, to
 * `EXCLUDED_ROLL_KEYS` with a comment saying which dialog).
 */
import fs from "fs";
import path from "path";
import * as ts from "typescript";
import {EXCLUDED_ROLL_KEYS, ROLL_NOTICES} from "./rollNotice";

const ROOT = path.join(__dirname, "..");

/** Every engine source that rolls a die (and `moves.ts`, where the moves live). */
const engineSources = (): string[] => {
  const engineDir = path.join(ROOT, "engine");
  const files = fs.readdirSync(engineDir)
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => path.join(engineDir, file));
  files.push(path.join(ROOT, "moves.ts"));
  return files;
};

/** Argument names that carry a die result (or a set of them). */
const ROLL_ARGS = new Set(["roll", "dice", "teRoll", "taRoll", "rolls"]);

interface RollLogLine {
  key: string;
  file: string;
  line: number;
  argNames: string[];
}

/** The `log(G, …, "{key}", {…})` calls whose literal carries a die result. */
const rollLogLines = (): RollLogLine[] => {
  const found: RollLogLine[] = [];
  const visit = (file: string): void => {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const walk = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "log" &&
        node.arguments.length >= 4
      ) {
        const key = node.arguments[2];
        const args = node.arguments[3];
        if (!ts.isStringLiteral(key) && !ts.isNoSubstitutionTemplateLiteral(key)) {
          ts.forEachChild(node, walk);
          return;
        }
        if (!ts.isObjectLiteralExpression(args)) {
          ts.forEachChild(node, walk);
          return;
        }
        const names: string[] = [];
        for (const property of args.properties) {
          if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
            names.push(property.name.text);
          } else if (ts.isShorthandPropertyAssignment(property)) {
            names.push(property.name.text);
          }
        }
        if (names.some((name) => ROLL_ARGS.has(name))) {
          found.push({
            key: key.text,
            file: path.relative(ROOT, file),
            line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
            argNames: names,
          });
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  };
  for (const file of engineSources()) visit(file);
  return found;
};

describe("every roll line is accounted for", () => {
  test("each die-bearing log key raises a notice or names its own dialog", () => {
    const lines = rollLogLines();
    expect(lines.length).toBeGreaterThan(10);
    const missing = lines
      .filter(({key}) => ROLL_NOTICES[key] === undefined && !EXCLUDED_ROLL_KEYS.includes(key))
      .map(({key, file, line}) => `${key} (${file}:${line})`);
    expect(missing).toEqual([]);
  });

  test("an excluded key is never also announced (no double dialog)", () => {
    for (const key of EXCLUDED_ROLL_KEYS) expect(ROLL_NOTICES[key]).toBeUndefined();
  });
});
