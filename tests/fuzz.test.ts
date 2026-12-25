import { describe, expect, it } from "vitest";
import { runProgramAsync } from "../src/interpreter/evaluator.js";
import { LIMITS } from "../src/interpreter/limits.js";

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function generateValidProgram(rng: () => number): string {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const intLit = (): string => String(Math.floor(rng() * 15) - 3);
  const ops = ["+", "-", "*"];
  const cmpOps = ["<", "<=", ">", ">=", "==", "!="];
  const kind = Math.floor(rng() * 6);

  if (kind === 0) {
    // Arithmetic + assignment + print
    const a = intLit();
    const b = intLit();
    const op1 = pick(ops);
    const op2 = pick(ops);
    return `x = ${a} ${op1} ${b}\ny = (x ${op2} ${intLit()})\nprint(x, y)`;
  }
  if (kind === 1) {
    // Conditionals
    const a = intLit();
    const b = intLit();
    return `a = ${a}\nb = ${b}\nif a ${pick(cmpOps)} b then r = a + b else r = a - b\nprint(r)`;
  }
  if (kind === 2) {
    // Bounded for loop
    const end = 1 + Math.floor(rng() * 8);
    return `acc = 0\nfor i from 1 to ${end} do {\n    acc += i\n    i++\n}\nprint(acc)`;
  }
  if (kind === 3) {
    // Bounded while loop
    const lim = 1 + Math.floor(rng() * 8);
    return `k = 0\nacc = 0\nwhile k < ${lim} do {\n    acc += k\n    k++\n}\nprint(acc)`;
  }
  if (kind === 4) {
    // Simple function
    const op = pick(ops);
    const n = 1 + Math.floor(rng() * 6);
    return `calc(p, q) = p ${op} q\nprint(calc(${intLit()}, ${n}))`;
  }
  // Recursive bounded factorial/sum
  const n = Math.floor(rng() * 6);
  return `rec(n) = {\n    if n <= 0 then return 0\n    return n + rec(n - 1)\n}\nprint(rec(${n}))`;
}

describe("Arios v20 Differential Fuzz Tester (interpreter vs compiler)", () => {
  it("matches output, error status, and line numbers across 250 generated programs", async () => {
    const rng = makeRng(20261225);
    for (let i = 0; i < 250; i++) {
      const code = generateValidProgram(rng);
      const compiled = await runProgramAsync(code, { yieldToUI: false });
      const interp = await runProgramAsync(code, { yieldToUI: false, useInterpreter: true });
      expect(compiled.ok, `Program #${i} ok mismatch:\n${code}`).toBe(interp.ok);
      if (compiled.ok) {
        expect(compiled.output, `Program #${i} output mismatch:\n${code}`).toEqual(interp.output);
      } else {
        expect(compiled.error?.line, `Program #${i} error line mismatch:\n${code}`).toBe(interp.error?.line);
      }
    }
  }, 30000);
});

describe("Arios v20 Robustness Fuzzer", () => {
  it("never crashes internally or freezes on malformed, random, deeply nested, or large inputs", async () => {
    const rng = makeRng(987654321);
    const alphabet = "abcxyz123_[]{}()\"'`;.,+-*/<>!=@#&|\n \\";

    const cases: string[] = [
      "(".repeat(250) + "1" + ")".repeat(250),
      "[".repeat(120) + "1" + "]".repeat(120),
      "{".repeat(120) + "}".repeat(120),
      "`" + "[".repeat(60) + "x" + "]".repeat(60) + "`",
      "x = " + "9".repeat(5000),
      "s = \"" + "a".repeat(2000) + "\"",
      "class A " + "has x; ".repeat(30),
      "/* not a comment */ ??? $$$ ~~~",
      "if (true) { x = 1",
      "for i from 1 to 10",
      "1__0 + 2_.3 + _abc",
      "put [",
      "get",
      "import <../secret>",
      "`unclosed backtick",
      "<-- unclosed comment",
      "\0\x01\x02\x7f",
      "a".repeat(1024 * 1024), // 1 MB single identifier input
    ];

    for (let i = 0; i < 300; i++) {
      const len = 1 + Math.floor(rng() * 80);
      let s = "";
      for (let j = 0; j < len; j++) {
        s += alphabet[Math.floor(rng() * alphabet.length)];
      }
      cases.push(s);
    }

    for (const bad of cases) {
      const res = await runProgramAsync(bad, { yieldToUI: false });
      expect(typeof res.ok).toBe("boolean");
      if (!res.ok && res.error) {
        expect(res.error.message).not.toContain("Something went wrong inside Arios");
      }
    }

    // Verify program size limit constant exists and is enforced sensibly
    expect(LIMITS.MAX_PROGRAM_BYTES).toBeGreaterThanOrEqual(1024 * 1024);
  }, 30000);
});
