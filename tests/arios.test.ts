import { describe, expect, it } from "vitest";
import { runProgramAsync, START_ADDRESS, type RunOptions, type RunResult } from "../src/interpreter/index.js";
import {
  decodeCodeFromUrl,
  decodeCompressedFromUrl,
  encodeCodeForUrl,
  encodeCompressedForUrl,
} from "../src/ui/compression.js";
import { findBestMatches, getErrorHint } from "../src/ui/helperBot.js";
import { KEYWORD_DOCS } from "../src/ui/keywordDocs.js";

async function run(code: string, opts: RunOptions = {}): Promise<RunResult> {
  return runProgramAsync(code, { yieldToUI: false, ...opts });
}

function getVar(res: RunResult, name: string) {
  const found = res.variables.find((v) => v.name === name);
  if (!found) throw new Error(`Missing variable "${name}"`);
  return found;
}

describe("Arios v11 prompt verification snippet", () => {
  it("runs the exact test snippet from the v11 specification", async () => {
    const r = await run(`
nums = [3, 1, 2, 3]
add 4 to [nums] at 1       <-- [4, 3, 1, 2, 3] -->
a = {1, 2, 3}
b = {3, 4}
put [a u b]                <-- {1, 2, 3, 4} -->
put [a n b]                <-- {3} -->
n = 5
put [n squared]            <-- 25, so n still works as a variable -->
ages = {"sam": 15}
add "ria" as 14 to [ages]
put [find all 14 in [ages]] <-- ["ria"] -->
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(getVar(r, "nums").displayValue).toBe("[4, 3, 1, 2, 3]");
    expect(r.output).toEqual(["{1, 2, 3, 4}", "{3}", "25", '["ria"]']);
  });
});

describe("Arios lexer & syntax errors", () => {
  it("validates camelCase names and rejects underscores", async () => {
    const r = await run("my_var = 5");
    expect(r.ok).toBe(false);
    expect(r.error?.stage).toBe("Lexer");
    expect(r.error?.line).toBe(1);
    expect(r.error?.message).toMatch(/underscores/i);

    const upper = await run("Score = 5");
    expect(upper.ok).toBe(false);
    expect(upper.error?.message).toMatch(/camelCase/i);
  });

  it("handles escapes in strings and put text, rejecting unknown escapes", async () => {
    const r = await run(`
s = "a\\nb\\tc\\\\d\\"e\\'f\\[g\\]h\\;i\\<--j"
put first\\;second; put third
put keep \\<-- not a comment
print(s)
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(["first;second", "third", "keep <-- not a comment", "a\nb\tc\\d\"e'f[g]h;i<--j"]);

    const badStr = await run('s = "bad\\q"');
    expect(badStr.ok).toBe(false);
    expect(badStr.error?.stage).toBe("Lexer");
    expect(badStr.error?.message).toMatch(/Unknown escape/i);

    const badPut = await run("put hi \\z");
    expect(badPut.ok).toBe(false);
    expect(badPut.error?.stage).toBe("Lexer");
  });

  it("allows backslash-escaping keywords in put, get, and strings, but not as variable names", async () => {
    const r = await run(`
put use \\union and \\for here
put hello \\else world \\fail safe
put \\not a newline: line1\\nline2
s = "words: \\union, \\for, \\try, \\then"
print(s)
`, { onInput: async () => "ok" });
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "use union and for here",
      "hello else world fail safe",
      "not a newline: line1\nline2",
      "words: union, for, try, then",
    ]);

    const getRes = await run("get enter \\as value \\until ready: [ans]\nprint(ans)", {
      onInput: async () => "yes",
    });
    expect(getRes.ok, getRes.error?.message).toBe(true);
    expect(getRes.output).toEqual(["yes"]);

    const varEsc = await run("\\for = 5");
    expect(varEsc.ok).toBe(false);
    expect(varEsc.error?.stage).toBe("Lexer");
  });

  it("starts <-- comments only at line start or after whitespace", async () => {
    const r = await run(`
x = 1 <-- trailing comment -->
put [x < -5]
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(["0"]);

    const noSpace = await run("y = 10\nz = y<--5");
    expect(noSpace.ok).toBe(false);
    expect(noSpace.error?.message).not.toMatch(/Unclosed comment/i);

    const unclosed = await run("<-- unclosed");
    expect(unclosed.ok).toBe(false);
    expect(unclosed.error?.message).toMatch(/Unclosed comment/i);
  });

  it("reports helpful errors for invalid tokens & missing delimiters", async () => {
    expect((await run("x = !1")).error?.message).toMatch(/!=/);
    expect((await run("x = 1 & 2")).error?.message).toMatch(/&&/);
    expect((await run("x = 1 | 2")).error?.message).toMatch(/\|\|/);
    expect((await run('s = "abc')).error?.message).toMatch(/Unclosed string/i);
    expect((await run("n = 1.2.3")).error?.message).toMatch(/decimal point/i);
    expect((await run("if a = 1 then a = 2")).error?.message).toMatch(/==/);
    expect((await run("if a == 1 a = 2")).error?.message).toMatch(/then/i);
    expect((await run("while a < 2 a++")).error?.message).toMatch(/do/i);
    expect((await run("else a = 1")).error?.message).toMatch(/else/i);
    expect((await run("stop")).error?.message).toMatch(/loop/i);
    expect((await run("skip")).error?.message).toMatch(/loop/i);
    expect((await run("return 1")).error?.message).toMatch(/function/i);
    expect((await run("break")).error?.message).toMatch(/stop/i);
    expect((await run("continue")).error?.message).toMatch(/skip/i);
    expect((await run("elif")).error?.message).toMatch(/else if/i);
    expect((await run("fail { put x }")).error?.message).toMatch(/try/i);
  });
});

describe("Arios values, math, logic & assignments", () => {
  it("supports exact integer division, floor div, modulo, exponent & precedence", async () => {
    const r = await run(`
a = 6 / 3
b = 7 / 2
c = 7 // 2
d = 17 % 5
e = 2 ** 3 ** 2
f = 1 + 2 << 1
print(a, b, c, d, e, f)
`);
    expect(r.ok).toBe(true);
    expect(getVar(r, "a").type).toBe("int");
    expect(r.output).toEqual(["2 3.5 3 2 512 6"]);

    expect((await run("x = 1 / 0")).error?.message).toMatch(/zero/i);
    expect((await run("x = 1 // 0")).error?.message).toMatch(/zero/i);
    expect((await run("x = 1 % 0")).error?.message).toMatch(/zero/i);
    expect((await run("x = 8 << -2")).error?.message).toMatch(/Negative shift/i);
  });

  it("supports word logic short-circuiting and bitwise operators", async () => {
    const r = await run(`
safeAnd = 0 and (1 / 0)
safeOr = 1 or (1 / 0)
print(safeAnd, safeOr, 5 xor 0, 1 nand 1, 0 nor 0, 2 xnor 9)
print(6 && 3, 6 || 3, 6 ^ 3)
print(1 == 1.0, 1 is 1.0, 1 is not 1.0)
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(["0 1 1 0 1 1", "2 7 5", "1 0 1"]);
  });

  it("supports multiple assignment, swap, compound assigns & contextual variable names", async () => {
    const r = await run(`
a, b = 1, 2
a, b = b, a
count = 5
add = 3
first = 10
sum = 5
u = 1
n = 2
count += add
count++
print(a, b, count, first, sum, u, n)
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(["2 1 9 10 5 1 2"]);

    expect((await run("a, b = 1")).error?.message).toMatch(/mismatch/i);
    expect((await run("a = 1, 2")).error?.message).toMatch(/mismatch/i);
  });
});

describe("Arios 1-based indexing, slices, loops & functions", () => {
  it("enforces 1-based indexing and inclusive slicing/range", async () => {
    const r = await run(`
nums = [10, 20, 30, 40, 50]
print(nums[1], nums[-1], nums[2:4], nums[1:9:2], nums[::-1])
print(range(5), range(1, 5), range(5, 1))
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual([
      "10 50 [20, 30, 40] [10, 30, 50] [50, 40, 30, 20, 10]",
      "[1, 2, 3, 4, 5] [1, 2, 3, 4, 5] [5, 4, 3, 2, 1]",
    ]);

    expect((await run("a = [1, 2]\nx = a[0]")).error?.message).toMatch(/starts at 1/i);
    expect((await run("a = [1, 2]\nx = a[5]")).error?.message).toMatch(/out of range/i);
    expect((await run("a = [1, 2]\nx = a[::0]")).error?.message).toMatch(/zero/i);
    expect((await run('s = "hi"\ns[1] = "H"')).error?.message).toMatch(/Strings cannot be changed/i);
  });

  it("supports inclusive loops, countdown, for 1 to N, for each, stop & skip", async () => {
    const r = await run(`
up = []
for i from 1 to 4 do { append(up, i); i++ }
down = []
for d from 3 to 1 do { append(down, d); d-- }
rep = 0
for 1 to 5 do rep++
seen = []
for each ch in "ab" do append(seen, ch)
print(up, down, rep, seen)
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(['[1, 2, 3, 4] [3, 2, 1] 5 ["a", "b"]']);
  });

  it("enforces function scope, return checks, recursion limit 200 & output limit 10,000", async () => {
    const r = await run(`
outer = 10
mutate(x) = {
    outer = 999
    return x + outer
}
print(mutate(1), outer)
`);
    expect(r.ok).toBe(true);
    expect(r.output).toEqual(["1000 10"]);

    expect((await run("f(n) = { a = n }")).error?.message).toMatch(/return/i);
    expect((await run("unknownFn(1)")).error?.message).toMatch(/Unknown function/i);
    expect((await run("f(a) = a\nf(1, 2)")).error?.message).toMatch(/expects 1 argument/i);
    expect((await run("rec(n) = rec(n + 1)\nrec(1)")).error?.message).toMatch(/200/);
    expect((await run("for 1 to 10005 do put x")).error?.message).toMatch(/10000/);
  });

  it("rejects removed built-ins index(), remove(), swap()", async () => {
    expect((await run("index([1], 1)")).error?.message).toMatch(/removed/i);
    expect((await run("remove([1], 1)")).error?.message).toMatch(/removed/i);
    expect((await run("a = 1; b = 2; swap(a, b)")).error?.message).toMatch(/removed/i);
  });
});

describe("Arios v11 bracket rule & English built-ins", () => {
  it("requires [brackets] around variables in keyword phrases and [[...]] for list literals", async () => {
    const bare = await run("nums = [1, 2]\nadd 3 to nums");
    expect(bare.ok).toBe(false);
    expect(bare.error?.message).toMatch(/did you mean \[nums\]\?/i);

    const bareDel = await run("x = 5\ndelete x");
    expect(bareDel.ok).toBe(false);
    expect(bareDel.error?.message).toMatch(/did you mean \[x\]\?/i);

    const bareVal = await run("x = 5\nnums = [1]\nadd x to [nums]");
    expect(bareVal.ok).toBe(false);
    expect(bareVal.error?.message).toMatch(/did you mean \[x\]\?/i);

    const singleBracket = await run("put [unique [1, 2, 3]]");
    expect(singleBracket.ok).toBe(false);
    expect(singleBracket.error?.message).toMatch(/write \[\[1, 2, 3\]\] for a list/i);

    const doubleBracket = await run("put [unique [[1, 2, 2, 3]]]");
    expect(doubleBracket.ok, doubleBracket.error?.message).toBe(true);
    expect(doubleBracket.output).toEqual(["[1, 2, 3]"]);

    // Plain numbers, negative numbers, and quoted strings stay allowed
    const plain = await run('nums = [1]\nadd -5 to [nums]\nwords = []\nadd "hi" to [words]\nprint(nums, words)');
    expect(plain.ok, plain.error?.message).toBe(true);
    expect(plain.output).toEqual(['[1, -5] ["hi"]']);
  });

  it("supports all English built-in forms and preserves old shortcuts", async () => {
    const r = await run(`
nums = [4, 1, 9, 2]
print(length of [nums], sum of [nums], average of [nums], smallest of [nums], largest of [nums])
print(absolute value of -7, round 3.14159 to 2 places, square root of 16, 5 squared)
print(sorted [nums], reversed [nums], nums)
sort [nums]
print(nums)
reverse [nums]
print(nums)
print(numbers from 1 to 4)
print("42" as integer, "3.5" as decimal, 99 as text, 0 as truth, 5 as truth)
ri = random integer from 1 to 6
rf = random number from 0 to 1
print(ri between 1 and 6, rf >= 0 and rf <= 1)
print(len(nums), sum(nums), avg(nums), min(4, 1, 9, 2), max(4, 1, 9, 2), abs(-3))
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "4 16 4.0 1 9",
      "7 3.14 4 25",
      "[1, 2, 4, 9] [2, 9, 1, 4] [4, 1, 9, 2]",
      "[1, 2, 4, 9]",
      "[9, 4, 2, 1]",
      "[1, 2, 3, 4]",
      "42 3.5 99 0 1",
      "1 1",
      "4 16 4.0 1 9 3",
    ]);

    const answers = ["nope", "19"];
    let idx = 0;
    const g = await run("get age: [age] as integer\nprint(age, age + 1)", {
      onInput: async () => answers[idx++] ?? "0",
    });
    expect(g.ok, g.error?.message).toBe(true);
    expect(g.output[g.output.length - 1]).toBe("19 20");
  });
});

describe("Arios v11 sets", () => {
  it("supports literals, conversions, equality vs identity, ordering, empty set & mutation", async () => {
    const r = await run(`
emptySet = new set
s1 = {1, 2, 2, 3}
s2 = {3, 2, 1}
fromList = set of [[5, 5, 6]]
asList = list of [s1]
same = s1
print(emptySet, s1, s1 == s2, s1 is s2, s1 is same, fromList, asList)
add 4 to [s1]
add 2 to [s1]
remove 1 from [s1]
remove all 99 from [s1]
print(s1, length of [s1], empty [emptySet], 2 in [s1], 9 not in [s1], count 2 in [s1], count 9 in [s1])
print(sorted [fromList])
clear [s1]
print(s1, empty [s1])
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "set() {1, 2, 3} 1 0 1 {5, 6} [1, 2, 3]",
      "{2, 3, 4} 3 1 1 1 1 0",
      "[5, 6]",
      "set() 1",
    ]);
    expect(getVar(r, "emptySet").type).toBe("set");
  });

  it("supports set operators (u, n, -), precedence, word forms, checks, loops & comprehensions", async () => {
    const r = await run(`
a = {1, 2, 3}
b = {3, 4}
c = {2, 4}
print(a u b, a n b, a - b)
print(a u b n c)
print(union of [a] and [b], intersection of [a] and [b], difference of [a] and [b], symmetric difference of [a] and [b])
print({1, 2} is subset of [a], {1, 9} is not subset of [a])
print([a] is superset of {2, 3}, [a] is not superset of {9})
print({1, 2} is disjoint from {3, 4}, [a] is not disjoint from [b])
print(sorted [each x in [a] where x > 1 give x * 10])
acc = 0
for each item in [a] do acc += item
print(acc)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "{1, 2, 3, 4} {3} {1, 2}",
      "{1, 2, 3, 4}",
      "{1, 2, 3, 4} {3} {1, 2} {1, 2, 4}",
      "1 1",
      "1 1",
      "1 1",
      "[20, 30]",
      "6",
    ]);
  });

  it("reports clear errors for invalid set operations", async () => {
    expect((await run("s = {1, 2}\nx = s[1]")).error?.message).toMatch(/no positions/i);
    expect((await run("s = {1, 2}\nadd 3 to [s] at 1")).error?.message).toMatch(/at/i);
    expect((await run("s = {1, 2}\nx = find 1 in [s]")).error?.message).toMatch(/\bin\b/i);
    expect((await run("s = {1, 2}\nremove 9 from [s]")).error?.message).toMatch(/not found/i);
    expect((await run("bad = {[1, 2]}")).error?.message).toMatch(/number or text/i);
    expect((await run("bad = 1 u 2")).error?.message).toMatch(/set/i);
    expect((await run("bad = 1 n 2")).error?.message).toMatch(/set/i);
  });
});

describe("Arios v11 dictionaries & brace disambiguation", () => {
  it("supports literals, key normalization (1 / 1.0 / True), CRUD, lookup, merge, nested lists & iteration", async () => {
    const r = await run(`
e = {}
e2 = new dictionary
ages = {"sam": 15, "ria": 14}
ages["tom"] = 16
ages["sam"] = 17
add "bob" as 14 to [ages]
replace "tom" in [ages] with 18
remove "ria" from [ages]
print(e, e2, ages["sam"], "bob" in [ages], count 14 in [ages], find all 14 in [ages])
print(keys of [ages], values of [ages], pairs of [ages])
print(value of "missing" in [ages] otherwise 0, value of "bob" in [ages] otherwise 0)
m = merge [ages] with {"sam": 20, "zoe": 12}
print(m["sam"], m["zoe"], ages["sam"])
print(dictionary of [[["x", 1], ["y", 2]]])
norm = {1: "int", 1.0: "float", True: "bool"}
print(length of [norm], norm[1], norm[1.0], norm[True])
scores = {"sam": [10, 20]}
add 30 to [scores["sam"]]
print(scores["sam"])
print(each k in [ages] give k)
print(each k, v in [ages] where v >= 17 give k)
total = 0
for each k, v in [ages] do total += v
print(total)
clear [e]
print(empty [e])
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      '{} {} 17 1 1 ["bob"]',
      '["sam", "tom", "bob"] [17, 18, 14] [["sam", 17], ["tom", 18], ["bob", 14]]',
      "0 14",
      "20 12 17",
      '{"x": 1, "y": 2}',
      "1 bool bool bool",
      "[10, 20, 30]",
      '["sam", "tom", "bob"]',
      '["sam", "tom"]',
      "49",
      "1",
    ]);
    expect(getVar(r, "ages").type).toBe("dict");
  });

  it("reports clear errors for invalid dictionary operations", async () => {
    expect((await run('d = {"a": 1}\nadd "a" as 2 to [d]')).error?.message).toMatch(/already exists/i);
    expect((await run('d = {"a": 1}\nreplace "z" in [d] with 2')).error?.message).toMatch(/not found/i);
    expect((await run('d = {"a": 1}\nremove "z" from [d]')).error?.message).toMatch(/not found/i);
    expect((await run('d = {"a": 1}\nx = d["z"]')).error?.message).toMatch(/not found/i);
    expect((await run('d = {"a": 1}\nx = find 1 in [d]')).error?.message).toMatch(/find all/i);
  });

  it("disambiguates block braces from set/dict braces and parenthesized one-line returns", async () => {
    const r = await run(`
makeSet() = ({1, 2})
makeDict() = ({"ok": 1})
makeBlock(x) = {
    s = {x, x + 1}
    return s
}
print(makeSet(), makeDict(), makeBlock(5))
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual(['{1, 2} {"ok": 1} {5, 6}']);

    expect((await run("s = {1, 2")).error?.message).toMatch(/}|closing/i);
    expect((await run("if 1 == 1 then { a = 1")).error?.message).toMatch(/}|closing/i);
  });
});

describe("Arios English-like keywords, problem-solving, addresses & imports", () => {
  it("supports list/string keywords, slicing, comprehensions & problem-solving", async () => {
    const r = await run(`
nums = [10, 20, 30]
add 5 to [nums] at 1
add 2 of 9 to [nums]
remove 20 from [nums]
replace 1 in [nums] with 7
swap 1 and 2 in [nums]
print(nums, find 30 in [nums], count 9 in [nums], first of [nums], last of [nums], empty [nums])
print(slice [nums] from 2 to 4, take first 2 of [nums], take last 2 of [nums], skip first 3 of [nums])
print(each x in [numbers from 1 to 4] where x is odd give x * 10)
grid = [[1, 2], [3, 4]]
print(flatten [grid], transpose [grid], column 2 of [grid], unique [[1, 1, 2, 3]])
print(join [[1, 2]] with "-", split "a b" by " ", zip [[1, 2]] and [["x", "y"]])
print(any x in [[1, 8]] where x > 5, all x in [[2, 4]] where x is even)
print(7 is prime, 9 is not prime, 5 between 1 and 10, gcd of 12 and 18, factorial of 5, digits of 42)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "[10, 7, 30, 9, 9] 3 2 10 9 0",
      "[7, 30, 9] [10, 7] [9, 9] [9, 9]",
      "[10, 30]",
      '[1, 2, 3, 4] [[1, 3], [2, 4]] [2, 4] [1, 2, 3]',
      '1-2 ["a", "b"] [[1, "x"], [2, "y"]]',
      "1 1",
      "1 1 1 6 120 [4, 2]",
    ]);

    expect((await run("bad = transpose [[[1, 2], [3]]]")).error?.message).toMatch(/different lengths/i);
    expect((await run("nums = [1]\nremove 9 from [nums]")).error?.message).toMatch(/not found/i);
  });

  it("supports addresses, delete, input retry, until, imports & step mode", async () => {
    const addr = await run("a = 10\np = #a\ndelete [a]\nx = @p");
    expect(addr.ok).toBe(false);
    expect(addr.error?.message).toMatch(/invalid memory address/i);

    const answers = ["nope", "12"];
    let i = 0;
    const retry = await run("int(get age: [age])\nprint(age)", { onInput: async () => answers[i++] });
    expect(retry.ok).toBe(true);
    expect(retry.output[retry.output.length - 1]).toBe("12");

    const utAnswers = ["bad", "-1", "21"];
    let u = 0;
    const ut = await run("int(get age: [age]) until age > 0\nprint(age)", { onInput: async () => utAnswers[u++] });
    expect(ut.ok).toBe(true);
    expect(ut.output[ut.output.length - 1]).toBe("21");

    const denied = await run("import <https://example.com/lib.ars>", {
      onConfirmImportUrl: async () => false,
      onLoadImport: async () => "x = 1",
    });
    expect(denied.ok).toBe(false);
    expect(denied.error?.message).toMatch(/cancelled/i);

    const circular = await run("import <a>", {
      onLoadImport: async ({ target }) => (target === "a" ? "import <b>" : "import <a>"),
    });
    expect(circular.ok).toBe(false);
    expect(circular.error?.message).toMatch(/Circular/i);

    const steps: number[] = [];
    const sr = await run("a = 1\nb = 2", {
      onStep: async (info) => {
        steps.push(info.line);
        if (info.variables.length > 0) {
          expect(info.variables[0].address).toBeGreaterThanOrEqual(START_ADDRESS);
        }
      },
    });
    expect(sr.ok).toBe(true);
    expect(steps).toEqual([1, 2]);
  });

  it("round-trips share link compression and legacy encoding", () => {
    const sample = "nums = [1, 2, 3]\nfor each x in [nums] do print(x * x)\nput hello 世界!";
    expect(decodeCompressedFromUrl(encodeCompressedForUrl(sample))).toBe(sample);
    expect(decodeCodeFromUrl(encodeCodeForUrl(sample))).toBe(sample);
  });
});

describe("Arios v11 rule-based Helper Bot", () => {
  it("returns up to 3 relevant matches for plain-English queries and synonyms", () => {
    const appendMatches = findBestMatches("add something to the end of a list", KEYWORD_DOCS, 3);
    expect(appendMatches.length).toBeGreaterThan(0);
    expect(appendMatches.length).toBeLessThanOrEqual(3);
    expect(appendMatches.map((m) => m.doc.name)).toContain("add");

    const delMatches = findBestMatches("delete item", KEYWORD_DOCS, 3);
    expect(delMatches.length).toBeGreaterThan(0);
    expect(delMatches.some((m) => m.doc.name.includes("remove") || m.doc.name === "delete")).toBe(true);

    const dictMatches = findBestMatches("key value map lookup", KEYWORD_DOCS, 3);
    expect(dictMatches.length).toBeGreaterThan(0);
  });

  it("returns empty array when nothing matches and provides error hints", () => {
    expect(findBestMatches("zzzzquantumbloop", KEYWORD_DOCS, 3)).toEqual([]);
    expect(getErrorHint("Variables in keyword phrases must be in square brackets — did you mean [nums]?", "add 1 to nums", KEYWORD_DOCS)).toBeNull();
    const hint = getErrorHint("Cannot remove missing item", "remove 9 from [nums]", KEYWORD_DOCS);
    expect(hint).toMatch(/Did you mean/i);
  });
});

describe("Part 2: try / fail if error do syntax", () => {
  it("supports multiline, one-line, and mixed forms", async () => {
    const multi = await run(`
try {
    n = int(get number: [n])
    put [10 / n]
} fail if error do {
    put something went wrong: [error]
}
`, { onInput: async () => "0" });
    expect(multi.ok).toBe(true);
    expect(multi.output).toEqual(["something went wrong: Cannot divide by zero."]);

    const oneLine = await run(
      "try n = int(get number: [n]); put [10 / n] fail if error do put bad input: [error]",
      { onInput: async () => "abc" },
    );
    expect(oneLine.ok).toBe(true);
    expect(oneLine.output[0]).toMatch(/bad input: Cannot convert 'abc' to int/i);

    const mixed1 = await run(`
try {
    x = 1 / 0
} fail if error do put mixed1: [error]
`);
    expect(mixed1.ok).toBe(true);
    expect(mixed1.output[0]).toMatch(/mixed1:.*zero/i);

    const mixed2 = await run(`
try x = 1 / 0 fail if error do {
    put mixed2: [error]
}
`);
    expect(mixed2.ok).toBe(true);
    expect(mixed2.output[0]).toMatch(/mixed2:.*zero/i);
  });

  it("skips fail when try succeeds, keeps prior effects and skips rest of try on error", async () => {
    const ok = await run("ran = 0\ntry x = 10 / 2; put [x] fail if error do ran = 1");
    expect(ok.ok).toBe(true);
    expect(ok.output).toEqual(["5"]);
    expect(getVar(ok, "ran").value).toBe(0);

    const partial = await run(`
a = 0
b = 0
try {
    a = 10
    boom = 1 / 0
    b = 99
} fail if error do {
    put caught: [error]
}
`);
    expect(partial.ok).toBe(true);
    expect(getVar(partial, "a").value).toBe(10);
    expect(getVar(partial, "b").value).toBe(0);
  });

  it("catches errors raised inside functions called from try, and handles nested try", async () => {
    const fnErr = await run(`
inner(x) = {
    return 10 / x
}
outer(x) = {
    return inner(x)
}
try {
    put [outer(0)]
} fail if error do {
    put fn error: [error]
}
`);
    expect(fnErr.ok).toBe(true);
    expect(fnErr.output[0]).toMatch(/fn error:.*zero/i);

    const nested = await run(`
try {
    try {
        x = 1 / 0
    } fail if error do {
        put inner: [error]
        nums = [1]
        put [nums[9]]
    }
} fail if error do {
    put outer: [error]
}
`);
    expect(nested.ok).toBe(true);
    expect(nested.output[0]).toMatch(/inner:.*zero/i);
    expect(nested.output[1]).toMatch(/outer:.*out of range/i);
  });

  it("does not catch syntax errors, Stop button, or errors inside fail by the same try", async () => {
    const syn = await run("try { a = } fail if error do put [error]");
    expect(syn.ok).toBe(false);
    expect(syn.error?.stage).toBe("Parser");

    let stopNow = false;
    const stopped = await run("try { while True do a = 1 } fail if error do put NO", {
      shouldStop: () => {
        stopNow = true;
        return stopNow;
      },
    });
    expect(stopped.stopped).toBe(true);
    expect(stopped.output).toEqual([]);

    const failErr = await run(`
try {
    x = 1 / 0
} fail if error do {
    nums = [1]
    put [nums[5]]
}
`);
    expect(failErr.ok).toBe(false);
    expect(failErr.error?.message).toMatch(/out of range/i);
  });

  it("supports stop, skip, and return inside try and fail blocks", async () => {
    const loopRes = await run(`
total = 0
for i from 1 to 5 do {
    try {
        if i == 2 then { i++; skip }
        if i == 5 then stop
        total += i
    } fail if error do {
        put err
    }
    i++
}
print(total)
`);
    expect(loopRes.ok).toBe(true);
    expect(loopRes.output).toEqual(["8"]);

    const fnRes = await run(`
safeDiv(a, b) = {
    try {
        return a / b
    } fail if error do {
        return -1
    }
}
print(safeDiv(10, 2), safeDiv(10, 0))
`);
    expect(fnRes.ok).toBe(true);
    expect(fnRes.output).toEqual(["5 -1"]);
  });

  it("rejects old fail (message) syntax, fail without try, and error outside fail", async () => {
    const old1 = await run("try { put [10 / 0] } fail (message) { put [message] }");
    expect(old1.ok).toBe(false);
    expect(old1.error?.message).toMatch(/fail if error do/i);

    const old2 = await run("try { put [10 / 0] } fail { put oops }");
    expect(old2.ok).toBe(false);
    expect(old2.error?.message).toMatch(/fail if error do/i);

    const strayFail = await run("fail if error do put [error]");
    expect(strayFail.ok).toBe(false);
    expect(strayFail.error?.line).toBe(1);
    expect(strayFail.error?.message).toMatch(/without a matching 'try'/i);

    const strayErr = await run("x = 1\nput [error]");
    expect(strayErr.ok).toBe(false);
    expect(strayErr.error?.line).toBe(2);
    expect(strayErr.error?.message).toMatch(/inside a 'fail if error do' block/i);

    const assignErr = await run("error = 5");
    expect(assignErr.ok).toBe(false);
    expect(assignErr.error?.message).toMatch(/reserved word/i);
  });
});
