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
      // An array, a ternary or a template span is as reader-facing as a bare string.
      const collect = (node: ts.Expression | undefined, at: ts.Node, why: string): void => {
        if (node === undefined) return;
        walk(node, (inner) => {
          if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) {
            if (isSentence(inner.text)) sentences.push({where: `${where}:${lineOf(at)} ${why}`, text: inner.text});
          }
        });
      };
      walk(source, (node) => {
        // {reasons: "…" | [...]} / {reason: "…" | ...}
        if (ts.isPropertyAssignment(node) && ["reasons", "reason"].includes(node.name.getText())) {
          collect(node.initializer, node, "property");
        }
        // reasons.push("…" | `…`)
        if (ts.isCallExpression(node) && /(^|\.)reasons\.push$/.test(node.expression.getText())) {
          collect(node.arguments[0], node, "push");
        }
        // reject(["…"]) as well as reject([`…`])
        if (ts.isCallExpression(node) && /(^|\.)reject$/.test(node.expression.getText())) {
          collect(node.arguments[0], node, "reject");
        }
      });
    }
    expect(sentences.length).toBeGreaterThan(120);
    // The positive descriptions below only ride along when recruitment is allowed;
    // canRecruitIn never draws them on a refused action.
    const allowedOnly = new Set([
      "Professional Army: no reserves and only the 1st British Army before the GW",
      "Professional Army: no reserve armies; during the GW British armies are built by draft",
      "Reserve army available",
      "Elite corps can attach to a friendly army with a LoC",
      "Recruitment legal",
    ]);
    const untranslated = sentences
      .filter(({text}) => !allowedOnly.has(text) && engineReasonText("zh_CN", text) === text)
      .map(({where, text}) => `${where} ${text}`);
    expect(untranslated).toEqual([]);
  });

  test("every message a board refusal toast reads has a Chinese rendering", () => {
    const targets = new Set(["gwLandMoveProblem", "gwDraftProblem"]);
    const sentences: Array<{where: string; text: string}> = [];
    for (const file of engineSources()) {
      const source = parse(file);
      if (!source.getFullText().includes("gwLandMoveProblem") && !source.getFullText().includes("gwDraftProblem")) continue;
      const where = path.basename(file);
      const lineOf = (node: ts.Node): number => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      walk(source, (node) => {
        if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || !targets.has(node.name.text)) return;
        const init = node.initializer;
        if (init === undefined) return;
        walk(init, (inner) => {
          if (ts.isCallExpression(inner) && /(^|\.)fail$/.test(inner.expression.getText())) {
            const message = inner.arguments[1];
            if (message !== undefined && ts.isStringLiteral(message) && isSentence(message.text)) {
              sentences.push({where: `${where}:${lineOf(inner)}`, text: message.text});
            }
          }
          if (ts.isPropertyAssignment(inner) && inner.name.getText() === "message" &&
              ts.isStringLiteral(inner.initializer) && isSentence(inner.initializer.text)) {
            sentences.push({where: `${where}:${lineOf(inner)}`, text: inner.initializer.text});
          }
        });
      });
    }
    expect(sentences.length).toBeGreaterThan(10);
    const untranslated = sentences
      .filter(({text}) => engineReasonText("zh_CN", text) === text)
      .map(({where, text}) => `${where} ${text}`);
    expect(untranslated).toEqual([]);
  });

  test("parameterised refusals translate their numbers, powers and minors", () => {
    const cases: Array<[string, string]> = [
      ["The elite corps limit 2 is reached", "精英军上限 2 已达"],
      ["GE standing armies must be built in a home territorial key", "德国常备军必须建在本土领土关键区"],
      ["Bavaria can only have 1 EC (12.8)", "巴伐利亚只能拥有 1 个精英军（12.8）"],
      ["Indian army cap 3 reached", "印度军团上限 3 已达"],
      ["GE does not have enough army counters for a draft", "德国已无足够的军团棋子来征召（4.2）"],
      ["That move is not legal for the selected stack", "选中的堆叠不能执行该移动"],
    ];
    for (const [en, zh] of cases) expect(engineReasonText("zh_CN", en)).toBe(zh);
  });
});
