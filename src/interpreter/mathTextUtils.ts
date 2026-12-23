/**
 * mathTextUtils.ts — BigInt math, trig, stats, combinatorics, matrices, regex, JSON & date helpers for Arios v15.
 */
import { LanguageError } from "./errors.js";

export const MAX_BIGINT_DIGITS = 10000;

export function checkBigIntSize(n: bigint, line: number): bigint {
  const s = n < 0n ? (-n).toString() : n.toString();
  if (s.length > MAX_BIGINT_DIGITS) {
    throw new LanguageError(`Integer result exceeds ${MAX_BIGINT_DIGITS} digits.`, line, "Evaluator");
  }
  return n;
}

export function exactFactorial(n: number, line: number): bigint {
  if (!Number.isInteger(n) || n < 0) {
    throw new LanguageError("'factorial of' requires a non-negative integer.", line, "Evaluator");
  }
  let res = 1n;
  for (let i = 2; i <= n; i++) {
    res *= BigInt(i);
    if (i % 100 === 0) checkBigIntSize(res, line);
  }
  return checkBigIntSize(res, line);
}

export function nthFibonacciBig(n: number, line: number): bigint {
  if (!Number.isInteger(n) || n < 0) {
    throw new LanguageError("'nth fibonacci' requires a non-negative integer.", line, "Evaluator");
  }
  if (n === 0) return 0n;
  if (n === 1) return 1n;
  let a = 0n;
  let b = 1n;
  for (let i = 2; i <= n; i++) {
    const c = a + b;
    a = b;
    b = c;
    if (i % 500 === 0) checkBigIntSize(b, line);
  }
  return checkBigIntSize(b, line);
}

export function primeFactorsList(n: number, line: number): number[] {
  if (!Number.isInteger(n) || n < 2) {
    throw new LanguageError("'prime factors of' requires an integer >= 2.", line, "Evaluator");
  }
  const factors: number[] = [];
  let rem = n;
  while (rem % 2 === 0) { factors.push(2); rem /= 2; }
  for (let d = 3; d * d <= rem; d += 2) {
    while (rem % d === 0) { factors.push(d); rem /= d; }
  }
  if (rem > 1) factors.push(rem);
  return factors;
}

export function sievePrimes(limit: number): number[] {
  if (limit < 2) return [];
  const isPrime = new Uint8Array(limit + 1).fill(1);
  isPrime[0] = 0;
  isPrime[1] = 0;
  for (let i = 2; i * i <= limit; i++) {
    if (isPrime[i]) {
      for (let j = i * i; j <= limit; j += i) isPrime[j] = 0;
    }
  }
  const out: number[] = [];
  for (let i = 2; i <= limit; i++) if (isPrime[i]) out.push(i);
  return out;
}

export function matrixMultiply(a: number[][], b: number[][], line: number): number[][] {
  if (a.length === 0 || b.length === 0 || a[0].length !== b.length) {
    throw new LanguageError("Matrix multiply dimension mismatch: columns of A must equal rows of B.", line, "Evaluator");
  }
  const rows = a.length;
  const cols = b[0].length;
  const inner = b.length;
  const out: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      for (let j = 0; j < cols; j++) out[i][j] += a[i][k] * b[k][j];
    }
  }
  return out;
}

export function matrixDeterminant(m: number[][], line: number): number {
  const n = m.length;
  if (n === 0 || m.some((r) => r.length !== n)) {
    throw new LanguageError("'determinant of' requires a square non-empty matrix.", line, "Evaluator");
  }
  const a = m.map((r) => [...r]);
  let det = 1;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
    }
    if (Math.abs(a[pivot][i]) < 1e-12) return 0;
    if (pivot !== i) {
      const tmp = a[i]; a[i] = a[pivot]; a[pivot] = tmp;
      det = -det;
    }
    det *= a[i][i];
    for (let r = i + 1; r < n; r++) {
      const f = a[r][i] / a[i][i];
      for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
    }
  }
  return Math.abs(det) < 1e-12 ? 0 : Math.round(det * 1e9) / 1e9;
}

export function matrixInverse(m: number[][], line: number): number[][] {
  const n = m.length;
  if (n === 0 || m.some((r) => r.length !== n)) {
    throw new LanguageError("'inverse of' requires a square non-empty matrix.", line, "Evaluator");
  }
  const aug = m.map((r, i) => [
    ...r,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
    }
    if (Math.abs(aug[pivot][i]) < 1e-12) {
      throw new LanguageError("Matrix is singular and cannot be inverted (determinant is 0).", line, "Evaluator");
    }
    if (pivot !== i) { const t = aug[i]; aug[i] = aug[pivot]; aug[pivot] = t; }
    const pv = aug[i][i];
    for (let c = 0; c < 2 * n; c++) aug[i][c] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = aug[r][i];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= f * aug[i][c];
    }
  }
  return aug.map((r) => r.slice(n).map((v) => Math.round(v * 1e9) / 1e9));
}

export function buildSafeRegex(pattern: string, flags: string, line: number): RegExp {
  if (pattern.length > 200) {
    throw new LanguageError("Regex pattern is too long (limit 200 characters).", line, "Evaluator");
  }
  if (/(\+|\*|\{)\s*\)\s*(\+|\*|\{)/.test(pattern)) {
    throw new LanguageError("Unsafe nested quantifier in regex pattern (possible runaway backtracking).", line, "Evaluator");
  }
  try {
    return new RegExp(pattern, flags);
  } catch (err) {
    throw new LanguageError(`Invalid regex pattern '${pattern}': ${err instanceof Error ? err.message : String(err)}`, line, "Evaluator");
  }
}

export function parseDateStr(s: string, line: number): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (m) {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (!Number.isNaN(d.getTime())) return d;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    throw new LanguageError(`Invalid date '${s}'. Use YYYY-MM-DD format (e.g. "2026-12-22").`, line, "Evaluator");
  }
  return d;
}

export function formatDatePattern(d: Date, fmt: string): string {
  const year = String(d.getUTCFullYear()).padStart(4, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return fmt
    .replace(/year|YYYY/g, year)
    .replace(/month|MM/g, month)
    .replace(/day|DD/g, day);
}

export function permutations<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  const used = new Array<boolean>(items.length).fill(false);
  const cur: T[] = [];
  const walk = (): void => {
    if (cur.length === k) { out.push([...cur]); return; }
    for (let i = 0; i < items.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(items[i]);
      walk();
      cur.pop();
      used[i] = false;
    }
  };
  walk();
  return out;
}

export function combinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const cur: T[] = [];
  const walk = (start: number): void => {
    if (cur.length === k) { out.push([...cur]); return; }
    for (let i = start; i <= items.length - (k - cur.length); i++) {
      cur.push(items[i]);
      walk(i + 1);
      cur.pop();
    }
  };
  walk(0);
  return out;
}

export function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    const len = out.length;
    for (let i = 0; i < len; i++) out.push([...out[i], item]);
  }
  return out;
}
