import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runProgramAsync, type RunResult } from "../src/interpreter/index.js";
import { EXAMPLES } from "../src/ui/examples.js";
import { KEYWORD_DOCS } from "../src/ui/keywordDocs.js";
import { LESSONS } from "../src/ui/tutorialData.js";

interface BaselineEntry {
  ok: boolean;
  stopped: boolean;
  output?: string[];
  statementCount: number;
  error: { stage: string; line: number; message: string } | null;
  variables?: Array<{ name: string; address: number; type: string; displayValue: string }>;
  functions: Array<{ name: string; params: string[]; line: number }>;
  nonDeterministic?: boolean;
  variableNames?: string[];
  outputCount?: number;
}

interface BaselineFile {
  examples: Record<string, BaselineEntry>;
  lessons: Record<string, BaselineEntry>;
  keywords: Record<string, BaselineEntry>;
}

const baseline = JSON.parse(
  readFileSync(resolve(__dirname, "baseline.v9.json"), "utf8"),
) as BaselineFile;
const templateSrc = readFileSync(resolve(__dirname, "../public/libraries/template.ars"), "utf8");

function snapshot(res: RunResult) {
  return {
    ok: res.ok,
    stopped: res.stopped,
    output: res.output,
    statementCount: res.statementCount,
    error: res.error ? { stage: res.error.stage, line: res.error.line, message: res.error.message } : null,
    variables: res.variables.map((v) => ({
      name: v.name,
      address: v.address,
      type: v.type,
      displayValue: v.displayValue,
    })),
    functions: res.functions,
  };
}

describe("Part 1 baseline parity (updated for Part 2 error-handling syntax)", () => {
  const part2ChangedExamples = new Set(["tryFailDemo", "errFailNoTry", "errOldFailSyntax", "errErrorOutsideFail"]);
  const part2ChangedLessons = new Set(["try-fail"]);
  const part2ChangedKeywords = new Set(["try", "fail", "error"]);

  it("matches all unchanged examples and runs updated Part 2 examples", async () => {
    for (const [key, code] of Object.entries(EXAMPLES)) {
      const inputs = key === "untilDemo" ? ["abc", "20"] : key === "tryFailDemo" ? ["0"] : ["Asha", "19", "9.5", "Delhi"];
      let idx = 0;
      let ticks = 0;
      const isErr = key.startsWith("err");
      const res = await runProgramAsync(code, {
        onInput: async () => inputs[idx++] ?? "0",
        onLoadImport: async ({ target }) => {
          if (isErr) throw new Error("Library not found");
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
        shouldStop: key === "errEndless" ? () => ++ticks > 50 : () => false,
      });

      if (part2ChangedExamples.has(key)) {
        expect(res.ok, `Part 2 example "${key}"`).toBe(!isErr);
        continue;
      }

      const expected = baseline.examples[key];
      const actual = snapshot(res);
      if (expected.nonDeterministic) {
        expect(actual.ok, key).toBe(expected.ok);
        expect(actual.stopped, key).toBe(expected.stopped);
        expect(actual.output.length, key).toBe(expected.outputCount);
        expect(actual.variables.map((v) => v.name), key).toEqual(expected.variableNames);
        expect(actual.statementCount, key).toBe(expected.statementCount);
      } else {
        expect(actual, `Example "${key}" diverged`).toEqual(expected);
      }
    }
  });

  it("matches all unchanged tutorial lessons and runs updated try-fail lesson", async () => {
    for (const lesson of LESSONS) {
      const inputs = lesson.id === "until" ? ["bad", "0", "25"] : ["Asha", "19", "9.5", "Delhi"];
      let idx = 0;
      const res = await runProgramAsync(lesson.code, {
        onInput: async () => inputs[idx++] ?? "0",
        onLoadImport: async ({ target }) => {
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
      });

      if (part2ChangedLessons.has(lesson.id)) {
        expect(res.ok, `Part 2 lesson "${lesson.id}"`).toBe(true);
        continue;
      }

      const expected = baseline.lessons[lesson.id];
      const actual = snapshot(res);
      if (expected.nonDeterministic) {
        expect(actual.ok, lesson.id).toBe(expected.ok);
        expect(actual.output.length, lesson.id).toBe(expected.outputCount);
        expect(actual.variables.map((v) => v.name), lesson.id).toEqual(expected.variableNames);
      } else {
        expect(actual, `Tutorial "${lesson.id}" diverged`).toEqual(expected);
      }
    }
  });

  it("matches all unchanged keyword examples and verifies every displayed result", async () => {
    for (const kw of KEYWORD_DOCS) {
      const inputs = kw.inputs ?? [];
      let idx = 0;
      const res = await runProgramAsync(kw.example, {
        onInput: async () => inputs[idx++] ?? "0",
        onLoadImport: async ({ target }) => {
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
      });

      if (!part2ChangedKeywords.has(kw.name)) {
        expect(snapshot(res), `Keyword "${kw.name}" diverged`).toEqual(baseline.keywords[kw.name]);
      } else {
        expect(res.ok, `Keyword "${kw.name}" failed`).toBe(true);
      }
      const expectedLines = kw.result.split("\n");
      const actualLines = kw.inputs ? res.output.slice(-expectedLines.length) : res.output;
      expect(actualLines, `Keyword "${kw.name}" result mismatch`).toEqual(expectedLines);
    }
  });
});
