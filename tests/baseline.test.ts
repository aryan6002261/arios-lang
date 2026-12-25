import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runProgramAsync } from "../src/interpreter/index.js";
import { EXAMPLES } from "../src/ui/examples.js";
import { KEYWORD_DOCS } from "../src/ui/keywordDocs.js";
import { LESSONS } from "../src/ui/tutorialData.js";

const templateSrc = readFileSync(resolve(__dirname, "../public/libraries/template.ars"), "utf8");

describe("Arios v12 examples, tutorial lessons, and keyword docs", () => {
  it("runs every working example cleanly and verifies every error demo fails/stops as expected", async () => {
    for (const [key, code] of Object.entries(EXAMPLES)) {
      const store = new Map<string, string>();
      const inputs =
        key === "untilDemo" || key === "interactiveAgeLoop"
          ? ["abc", "-1", "20"]
          : key === "tryFailDemo"
            ? ["0"]
            : ["Asha", "19", "9.5", "Delhi"];
      let idx = 0;
      let ticks = 0;
      const isErr = key.startsWith("err");
      const res = await runProgramAsync(code, {
        yieldToUI: false,
        onInput: async () => inputs[idx++] ?? "0",
        onStorageSave: async (k, v) => { store.set(k, v); },
        onStorageLoad: async (k) => store.get(k) ?? null,
        onStorageDelete: async (k) => { store.delete(k); },
        onStorageList: async () => Array.from(store.keys()),
        onStorageClearAll: async () => { store.clear(); return true; },
        onLoadImport: async ({ target }) => {
          if (isErr) throw new Error("Library not found");
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
        shouldStop: key === "errEndless" ? () => ++ticks > 50 : () => false,
      });

      if (key === "errEndless") {
        expect(res.stopped, `Example "${key}" should stop cleanly`).toBe(true);
      } else if (isErr) {
        expect(res.ok, `Error example "${key}" unexpectedly succeeded`).toBe(false);
        expect(res.error, `Error example "${key}" missing error info`).not.toBeNull();
      } else {
        expect(res.ok, `Working example "${key}" failed: ${res.error?.message ?? ""}`).toBe(true);
      }
    }
  });

  it("runs all 57 tutorial lessons cleanly", async () => {
    expect(LESSONS.length).toBe(57);
    for (const lesson of LESSONS) {
      const store = new Map<string, string>();
      const inputs = lesson.id === "until" ? ["bad", "0", "25"] : ["Asha", "19", "9.5", "Delhi"];
      let idx = 0;
      const res = await runProgramAsync(lesson.code, {
        yieldToUI: false,
        onInput: async () => inputs[idx++] ?? "0",
        onStorageSave: async (k, v) => { store.set(k, v); },
        onStorageLoad: async (k) => store.get(k) ?? null,
        onStorageList: async () => Array.from(store.keys()),
        onLoadImport: async ({ target }) => {
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
      });
      expect(res.ok, `Tutorial lesson "${lesson.id}" failed: ${res.error?.message ?? ""}`).toBe(true);
    }
  });

  it("verifies every keyword doc example runs and matches its displayed result", async () => {
    for (const kw of KEYWORD_DOCS) {
      const store = new Map<string, string>();
      const inputs = kw.inputs ?? [];
      let idx = 0;
      const res = await runProgramAsync(kw.example, {
        yieldToUI: false,
        onInput: async () => inputs[idx++] ?? "0",
        onStorageSave: async (k, v) => { store.set(k, v); },
        onStorageLoad: async (k) => store.get(k) ?? null,
        onStorageList: async () => Array.from(store.keys()),
        onLoadImport: async ({ target }) => {
          if (target === "template") return templateSrc;
          throw new Error(`Unexpected import: ${target}`);
        },
      });
      expect(res.ok, `Keyword "${kw.name}" failed: ${res.error?.message ?? ""}`).toBe(true);
      const expectedLines = kw.result.split("\n");
      const actualLines = kw.inputs ? res.output.slice(-expectedLines.length) : res.output;
      expect(actualLines, `Keyword "${kw.name}" result mismatch`).toEqual(expectedLines);
    }
  });
});
