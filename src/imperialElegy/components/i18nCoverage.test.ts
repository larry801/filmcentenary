/**
 * The zh_CN board must never print engine-built English: a pending decision's
 * `prompt` resolves via `promptZh`, `PROMPT_ZH` or the English fallback, its
 * fixed `option` labels via `labelZh`/`OPTION_ZH`, and a decision's
 * `reasons`/log refusals via `engineReasonText`. These tables are hand-keyed, so
 * this suite parses the engine sources and fails on a fixed prompt or option
 * missing a Chinese rendering and on an English refusal left untranslated.
 */
import fs from "fs";
import path from "path";
import * as ts from "typescript";
import {OPTION_ZH, PROMPT_ZH} from "./boardHelpers";
import {engineReasonText} from "./reasonText";

const ROOT = path.join(__dirname, "..");

/** Every engine source that builds a decision or a log line. */
const engineSources = (): string[] => {
  const engineDir = path.join(ROOT, "engine");
  const files = fs.readdirSync(engineDir)
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => path.join(engineDir, file));
  files.push(path.join(ROOT, "moves.ts"));
  return files;
};

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const walk = (node: ts.Node, visit: (node: ts.Node) => void): void => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};

const undefinedLike = (node: ts.Expression | undefined): boolean =>
  node === undefined || (ts.isIdentifier(node) && node.text === "undefined") ||
  node.kind === ts.SyntaxKind.NullKeyword;

/** A full sentence a player could read, as opposed to an internal reason code. */
const isSentence = (text: string): boolean => /^[A-Z0-9]/.test(text) && /\s/.test(text);

describe("engine-built English cannot reach the zh_CN board", () => {
  test("every fixed decision prompt has a Chinese rendering", () => {
    const fixed: Array<{file: string; line: number; prompt: string}> = [];
    const missing: string[] = [];
    for (const file of engineSources()) {
      const source = parse(file);
      const lineOf = (node: ts.Node): number => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      /**
       * A prompt may be a ternary, a template or a plain literal; only the literal
       * text matters, so read every sentence it can print rather than its first token.
       */
      const checkPrompt = (prompt: ts.Expression, promptZh: ts.Expression | undefined, node: ts.Node): void => {
        const texts: string[] = [];
        walk(prompt, (inner) => {
          if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) texts.push(inner.text);
          // A template's fixed spans are not string literals of their own.
          if (ts.isTemplateHead(inner) || ts.isTemplateMiddle(inner) || ts.isTemplateTail(inner)) texts.push(inner.text);
        });
        for (const text of texts) {
          if (!isSentence(text)) continue;
          fixed.push({file: path.basename(file), line: lineOf(node), prompt: text});
          // With an inline `promptZh` the table is not consulted; without one it must hold the text.
          if (!undefinedLike(promptZh) || PROMPT_ZH[text] !== undefined) continue;
          missing.push(`${path.basename(file)}:${lineOf(node)} ${text}`);
        }
      };
      walk(source, (node) => {
        if (ts.isCallExpression(node) && /(^|\.)decision$/.test(node.expression.getText())) {
          // The third argument is `prompt`; the seventh is `promptZh`, whose `undefined` falls back to PROMPT_ZH.
          const prompt = node.arguments[2];
          if (prompt !== undefined) checkPrompt(prompt, node.arguments[6], node);
          return;
        }
        // An object-literal `openDecision` carries the same fields, so it gets the same check.
        if (!ts.isCallExpression(node) || !/(^|\.)openDecision$/.test(node.expression.getText())) return;
        const config = node.arguments[node.arguments.length - 1];
        if (config === undefined || !ts.isObjectLiteralExpression(config)) return;
        const field = (name: string): ts.Expression | undefined => {
          const found = config.properties.find((property) => ts.isPropertyAssignment(property) && property.name.getText() === name);
          return found === undefined ? undefined : (found as ts.PropertyAssignment).initializer;
        };
        const prompt = field("prompt");
        if (prompt !== undefined) checkPrompt(prompt, field("promptZh"), node);
      });
    }
    expect(fixed.length).toBeGreaterThan(60);
    expect(missing).toEqual([]);
  });

  test("every fixed decision option has a Chinese rendering", () => {
    const fixed: Array<{file: string; line: number; label: string}> = [];
    const missing: string[] = [];
    for (const file of engineSources()) {
      const source = parse(file);
      walk(source, (node) => {
        if (!ts.isCallExpression(node)) return;
        if (!/(^|\.)option$/.test(node.expression.getText())) return;
        const labelArg = node.arguments[1];
        if (labelArg === undefined || !ts.isStringLiteral(labelArg)) return;
        const label = labelArg.text;
        fixed.push({file: path.basename(file), line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, label});
        // The fifth argument is `labelZh`; `undefined` falls back to OPTION_ZH.
        const hasZh = node.arguments.length >= 5 && !undefinedLike(node.arguments[4]);
        if (hasZh) return;
        if (OPTION_ZH[label] === undefined) {
          missing.push(`${path.basename(file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${label}`);
        }
      });
    }
    expect(fixed.length).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });

  test("every English refusal sentence has a Chinese rendering", () => {
    const sentences: Array<{where: string; text: string}> = [];
    for (const file of engineSources()) {
      const source = parse(file);
      const where = path.basename(file);
      const lineOf = (node: ts.Node): number => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      walk(source, (node) => {
        // {reasons: "…"} / {reason: "…"}
        if (ts.isPropertyAssignment(node) && ["reasons", "reason"].includes(node.name.getText())) {
          if (ts.isStringLiteral(node.initializer) && isSentence(node.initializer.text)) {
            sentences.push({where: `${where}:${lineOf(node)}`, text: node.initializer.text});
          }
        }
        // reasons.push("…")
        if (ts.isCallExpression(node) && /(^|\.)reasons\.push$/.test(node.expression.getText())) {
          const arg = node.arguments[0];
          if (arg !== undefined && ts.isStringLiteral(arg) && isSentence(arg.text)) {
            sentences.push({where: `${where}:${lineOf(node)}`, text: arg.text});
          }
        }
      });
    }
    expect(sentences.length).toBeGreaterThan(80);
    const untranslated = sentences
      .filter(({text}) => engineReasonText("zh_CN", text) === text)
      .map(({where, text}) => `${where} ${text}`);
    expect(untranslated).toEqual([]);
  });
});
