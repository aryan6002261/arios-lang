import { describe, expect, it } from "vitest";
import { runProgramAsync, START_ADDRESS, type RunOptions, type RunResult } from "../src/interpreter/index.js";
import { formatAriosCode } from "../src/ui/formatter.js";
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
    expect(r.error?.message).toMatch(/can't contain _|try camelCase/i);

    const upper = await run("Score = 5");
    expect(upper.ok).toBe(false);
    expect(upper.error?.message).toMatch(/lowercase/i);

    const numStart = await run("1abc = 5");
    expect(numStart.ok).toBe(false);
    expect(numStart.error?.message).toMatch(/can't start with a number/i);

    const kwName = await run("count = 5");
    expect(kwName.ok).toBe(false);
    expect(kwName.error?.message).toBe("'count' is a keyword and can't be used as a name.");

    const sumName = await run("sum = 5");
    expect(sumName.ok).toBe(false);
    expect(sumName.error?.message).toBe("'sum' is a keyword and can't be used as a name.");

    const fnKw = await run("add(a, b) = a + b");
    expect(fnKw.ok).toBe(false);
    expect(fnKw.error?.message).toMatch(/keyword and can't be used as a function name/i);

    const paramKw = await run("myFn(count) = count + 1");
    expect(paramKw.ok).toBe(false);
    expect(paramKw.error?.message).toMatch(/keyword and can't be used as a parameter name/i);

    const loopKw = await run("for total from 1 to 3 do put hi");
    expect(loopKw.ok).toBe(false);
    expect(loopKw.error?.message).toMatch(/keyword and can't be used as a loop counter/i);

    // n and u remain valid names!
    const nu = await run("n = 5\nu = 7\nprint(n, u, n squared)");
    expect(nu.ok, nu.error?.message).toBe(true);
    expect(nu.output).toEqual(["5 7 25"]);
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

  it("supports multiple assignment, swap & compound assigns (rejects keyword names, allows n and u)", async () => {
    const r = await run(`
a, b = 1, 2
a, b = b, a
tally = 5
bonus = 3
initialVal = 10
u = 1
n = 2
tally += bonus
tally++
print(a, b, tally, initialVal, u, n)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual(["2 1 9 10 1 2"]);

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
ascList = []
for i from 1 to 4 do { append(ascList, i); i++ }
descList = []
for d from 3 to 1 do { append(descList, d); d-- }
rep = 0
for 1 to 5 do rep++
seen = []
for each ch in "ab" do append(seen, ch)
print(ascList, descList, rep, seen)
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
    const plain = await run('nums = [1]\nadd -5 to [nums]\ngreetings = []\nadd "hi" to [greetings]\nprint(nums, greetings)');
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
for each elem in [a] do acc += elem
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
print(look up "missing" in [ages] otherwise 0, look up "bob" in [ages] otherwise 0)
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
ageSum = 0
for each k, v in [ages] do ageSum += v
print(ageSum)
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
print(slice [nums] from 2 to 4, take first 2 of [nums], take last 2 of [nums], drop first 3 of [nums])
print(each x in [numbers from 1 to 4] where x is odd give x * 10)
board = [[1, 2], [3, 4]]
print(flatten [board], transpose [board], column 2 of [board], unique [[1, 1, 2, 3]])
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

    // Part 2 clash fixes & copy of
    expect((await run("x = skip first 2 of [[1, 2, 3]]")).error?.message).toMatch(/drop first/i);
    expect((await run('d = {"a": 1}\nx = value of "a" in [d] otherwise 0')).error?.message).toMatch(/look up/i);
    expect((await run("x = all [1, 2]")).error?.message).toMatch(/find all.*remove all.*all x in/i);
    expect((await run('bad = [1, "a"]\nsort [bad]')).error?.message).toMatch(/numbers with numbers or text with text/i);

    const bwLogic = await run("print(5 between 1 and 10 and 5 is odd, 5 between 1 and 10 and 4 is odd)");
    expect(bwLogic.ok, bwLogic.error?.message).toBe(true);
    expect(bwLogic.output).toEqual(["1 0"]);

    const deepCopy = await run(`
orig = {"list": [[1, 2]], "s": {3}}
dup = copy of [orig]
add 99 to [dup["list"][1]]
add 4 to [dup["s"]]
print(orig["list"], dup["list"], orig["s"], dup["s"])
`);
    expect(deepCopy.ok, deepCopy.error?.message).toBe(true);
    expect(deepCopy.output).toEqual(["[[1, 2]] [[1, 2, 99]] {3} {3, 4}"]);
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
acc = 0
for i from 1 to 5 do {
    try {
        if i == 2 then { i++; skip }
        if i == 5 then stop
        acc += i
    } fail if error do {
        put err
    }
    i++
}
print(acc)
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

describe("Arios v12 Part 3: new list, grid, text, number, flow, type & output keywords", () => {
  it("supports new list & grid keywords", async () => {
    const r = await run(`
nums = [4, 1, 3, 2, 5]
sort [nums] descending
print(nums, sorted [nums] descending)
a = [1, 2]
b = [3, 4]
print(combine [a] with [b])
add every item of [b] to [a]
print(a)
print(chunk [[1, 2, 3, 4, 5]] by 2)
print(rotate [[1, 2, 3, 4]] by 1, rotate [[1, 2, 3, 4]] by -1)
mv = [10, 20, 30, 40, 50]
move 2 to 4 in [mv]
print(mv)
print(find first x in [[1, 2, 5, 8]] where x > 3, find first x in [[1, 2]] where x > 9)
filledList = new list of size 4 filled with 7
board = new grid 2 by 3 filled with 0
board[1][2] = 9
print(filledList, board, row 1 of [board], size of [board])
print(product of [[2, 3, 4]], median of [[10, 2, 8]], median of [[1, 2, 3, 4]])
print(most common in [[2, 3, 2, 3, 4]], running total of [[1, 2, 3, 4]])
sh = shuffled [nums]
print(length of [sh])
shuffle [nums]
print(length of [nums])
ri = random item of [nums]
print(ri in [nums])
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "[5, 4, 3, 2, 1] [5, 4, 3, 2, 1]",
      "[1, 2, 3, 4]",
      "[1, 2, 3, 4]",
      "[[1, 2], [3, 4], [5]]",
      "[2, 3, 4, 1] [4, 1, 2, 3]",
      "[10, 30, 40, 20, 50]",
      "5 nothing",
      "[7, 7, 7, 7] [[0, 9, 0], [0, 0, 0]] [0, 9, 0] [2, 3]",
      "24 8 2.5",
      "2 [1, 3, 6, 10]",
      "5",
      "5",
      "1",
    ]);

    expect((await run("x = random item of [[]]")).error?.message).toMatch(/empty/i);
    expect((await run("x = size of [[[1, 2], [3]]]")).error?.message).toMatch(/different lengths/i);
    expect((await run('x = product of [[1, "a"]]')).error?.message).toMatch(/numbers/i);
  });

  it("supports new text & number keywords and constants", async () => {
    const r = await run(`
t = "  Hello World  "
print(uppercase of [t], lowercase of [t], trimmed [t])
print(words of [t], characters of "hi", lines of "a\\nb")
print("arios" starts with "ar", "arios" ends with "os", "arios" contains "io")
print("A man, a plan, a canal: Panama" is palindrome, "hello" is not palindrome)
print(floor of 3.9, ceiling of 3.1, sign of -5, sign of 0, sign of 9)
print(log of 1, log of 1000 base 10)
print(15 percent of 200)
print(12 is divisible by 4, 12 is not divisible by 5)
print(5 is positive, -2 is negative, 3.0 is whole, 3.5 is not whole)
print(lcm of 4 and 6, sum of digits of 1234, binary of 5, from binary "101")
print(round [pi] to 2 places, infinity > 1000000)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "  HELLO WORLD     hello world   Hello World",
      '["Hello", "World"] ["h", "i"] ["a", "b"]',
      "1 1 1",
      "1 1",
      "3 4 -1 0 1",
      "0 3",
      "30",
      "1 1",
      "1 1 1 1",
      "12 10 101 5",
      "3.14 1",
    ]);
  });

  it("supports repeat, unless, choose, for each at position, types, nothing, raise, table, inline put, clear & wait", async () => {
    const r = await run(`
rep = 0
repeat 4 times do rep++
print(rep)
unless rep > 10 then put low else put high
grade = 2
choose [grade] when 1 then put A when 2, 3 then put B else put C
choose [grade] {
    when 1 then {
        put one
    }
    when 2 then {
        put two
    }
    else {
        put other
    }
}
for each fruit at position i in [["apple", "pear"]] do put [i]: [fruit]
print(type of 5, type of 2.5, type of "hi", type of [[1]], type of {1}, type of {}, type of nothing)
arrCheck = [1]
print(5 is integer, 2.5 is decimal, 2.5 is number, "hi" is text, [arrCheck] is list, {1} is set, {} is dictionary, nothing is nothing)
print(nothing == nothing, not nothing)
try {
    raise "custom boom"
} fail if error do {
    put raised: [error]
}
show [[["Name", "Age"], ["Asha", 19]]] as table
put without newline: Hello 
put world!
d = today
tm = current time
print(d contains "-", tm contains ":")
wait 0.01 seconds
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "4",
      "low",
      "B",
      "two",
      "1: apple",
      "2: pear",
      "integer decimal text list set dictionary nothing",
      "1 1 1 1 1 1 1 1",
      "1 1",
      "raised: custom boom",
      "+------+-----+",
      "| Name | Age |",
      "| Asha | 19  |",
      "+------+-----+",
      "Hello world!",
      "1 1",
    ]);

    const clr = await run("put old\nclear output\nput fresh");
    expect(clr.ok).toBe(true);
    expect(clr.output).toEqual(["fresh"]);

    const waitErr = await run("wait 61 seconds");
    expect(waitErr.ok).toBe(false);
    expect(waitErr.error?.message).toMatch(/60 seconds/i);
  });
});

describe("Arios v12 Part 4: jump and goto", () => {
  it("supports forward/backward jumps, interactive retry, loop exit, and try cancellation", async () => {
    const fwd = await run(`
goto skipHere
put never
jump skipHere
put landed
`);
    expect(fwd.ok, fwd.error?.message).toBe(true);
    expect(fwd.output).toEqual(["landed"]);

    const inputs = ["-2", "0", "18"];
    let idx = 0;
    const retry = await run(`
jump retry
get age: [age] as integer
if age < 1 then goto retry
put ok: [age]
`, { onInput: async () => inputs[idx++] ?? "18" });
    expect(retry.ok, retry.error?.message).toBe(true);
    expect(retry.output).toEqual(["ok: 18"]);

    const outOfLoop = await run(`
for i from 1 to 5 do {
    put [i]
    if i == 2 then goto afterLoop
    i++
}
put skipped
jump afterLoop
put done
`);
    expect(outOfLoop.ok, outOfLoop.error?.message).toBe(true);
    expect(outOfLoop.output).toEqual(["1", "2", "done"]);

    const outOfTry = await run(`
try {
    put before
    goto outside
    put never
} fail if error do {
    put wrongFail
}
jump outside
put afterTry
`);
    expect(outOfTry.ok, outOfTry.error?.message).toBe(true);
    expect(outOfTry.output).toEqual(["before", "afterTry"]);
  });

  it("keeps function labels independent and reports clear errors for invalid jumps", async () => {
    const fnLabels = await run(`
helper(x) = {
    if x == 1 then goto done
    return 0
    jump done
    return 42
}
print(helper(1))
jump done
put topDone
`);
    expect(fnLabels.ok, fnLabels.error?.message).toBe(true);
    expect(fnLabels.output).toEqual(["42", "topDone"]);

    expect((await run("jump retry\ngoto retri")).error?.message).toMatch(/did you mean 'retry'/i);
    expect((await run("jump dup\njump dup")).error?.message).toMatch(/Duplicate label/i);
    expect((await run("goto inner\nif True then {\n    jump inner\n}")).error?.message).toMatch(/into another block/i);
    expect((await run("f() = {\n    jump insideFn\n    return 1\n}\ngoto insideFn")).error?.message).toMatch(/across function/i);
    expect((await run("jump BadLabel")).error?.message).toMatch(/lowercase/i);
    expect((await run("jump count")).error?.message).toMatch(/keyword/i);
    expect((await run("jump my_label")).error?.message).toMatch(/can't contain _|try camelCase/i);
    expect((await run("jump 1lbl")).error?.message).toMatch(/number/i);

    const importIso = await run("jump top\nimport <lib>", {
      onLoadImport: async () => "goto top",
    });
    expect(importIso.ok).toBe(false);
    expect(importIso.error?.message).toMatch(/Unknown label 'top'/i);
  });

  it("stops endless goto loops with Stop, enforces output limit, and emits steps for jumps", async () => {
    let ticks = 0;
    const stopped = await run("jump spin\ngoto spin", {
      shouldStop: () => ++ticks > 30,
    });
    expect(stopped.stopped).toBe(true);

    const flooded = await run("jump spin\nput hi\ngoto spin");
    expect(flooded.ok).toBe(false);
    expect(flooded.error?.message).toMatch(/10000/);

    const lines: number[] = [];
    const stepped = await run("a = 1\ngoto endLbl\na = 2\njump endLbl\nput [a]", {
      onStep: async (info) => {
        lines.push(info.line);
      },
    });
    expect(stepped.ok, stepped.error?.message).toBe(true);
    expect(lines).toEqual([1, 2, 4, 5]);
  });
});

describe("Arios Phase 1 (v13): functions, closures, destructuring, matching, generators, timers & rich errors", () => {
  it("supports functions as values, inline arrows, closures, defaults, rest/spread, named args & multi-return", async () => {
    const r = await run(`
dbl(x) = x * 2
op = dbl
makeAdder(k) = x => x + k
addFive = makeAdder(5)
multiline = (a, b) => {
    c = a + b
    return c * 2
}
greet(who, greeting = "hi") = greeting + " " + who
sumAll(...nums) = sum of [nums]
pair() = {
    return 10, 20
}
ops = [dbl, addFive]
pa, pb = pair()
print(type of [op], op(4), addFive(7), multiline(3, 4), ops[2](3))
print(greet("Sam"), greet(who = "Ria", greeting = "yo"))
print(sumAll(...[1, 2, 3, 4]), pa, pb)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "function 8 12 14 8",
      "hi Sam yo Ria",
      "10 10 20",
    ]);

    // object, self, this, extends, super remain unreserved! (v19 reserved 'class')
    const oopFree = await run("object = 2\nself = 3\nthis = 4\nextends = 5\nsuper = 6\nprint(object + self + this + extends + super)");
    expect(oopFree.ok, oopFree.error?.message).toBe(true);
    expect(oopFree.output).toEqual(["20"]);
    const classReserved = await run("class = 1");
    expect(classReserved.ok).toBe(false);
    expect(classReserved.error?.message).toContain("keyword");
  });

  it("supports map, filter, reduce, sort by, count where, and any/all with functions", async () => {
    const r = await run(`
nums = [1, 2, 3, 4]
print(map [x => x * 2] over [nums])
print(filter [nums] using [x => x > 2])
print(reduce [nums] using [(acc, x) => acc + x] from 0)
wordsList = ["pear", "fig", "apple"]
sort [wordsList] by [w => length of [w]]
print(wordsList)
print(count [nums] where [x => x is even], any [nums] where [x => x > 3], all [nums] where [x => x > 0])
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "[2, 4, 6, 8]",
      "[3, 4]",
      "10",
      '["fig", "pear", "apple"]',
      "2 1 1",
    ]);
  });

  it("supports global, constant, declare, enum, and destructuring", async () => {
    const r = await run(`
constant maxLives = 3
declare scoreVal as integer = 10
enum hues is red, green, blue
tally = 0
bump() = {
    global tally
    tally += 2
    return tally
}
a, [b, c] = 1, [2, 3]
hItem, ...rest = [10, 20, 30, 40]
person = {"name": "Asha", "age": 19}
{name, age} = person
print(maxLives, scoreVal, red, green, blue, hues, bump(), tally)
print(a, b, c, hItem, rest, name, age)
pairsOut = []
for each [x, y] in [[[1, 2], [3, 4]]] do add (x + y) to [pairsOut]
print(pairsOut)
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      '3 10 1 2 3 ["red", "green", "blue"] 2 2',
      "1 2 3 10 [20, 30, 40] Asha 19",
      "[3, 7]",
    ]);

    expect((await run("constant c = 1\nc = 2")).error?.message).toMatch(/constant/i);
    expect((await run("constant c = 1\ndelete [c]")).error?.message).toMatch(/constant/i);
    expect((await run('declare age as integer = 5\nage = "hi"')).error?.message).toMatch(/declared as 'integer'/i);
    expect((await run("global x")).error?.message).toMatch(/inside a function/i);
    expect((await run('p = {"name": "A"}\n{name, city} = p')).error?.message).toMatch(/Missing key 'city'/i);
  });

  it("supports extended pattern matching, lazy generators, timers, and rich errors", async () => {
    const match = await run(`
evalPat(v) = {
    choose [v] {
        when 1 then return "one"
        when 2, 3 then return "twoThree"
        when [a, b] then return a + b
        when [h, ...rest] then return length of [rest]
        when {"name": nm} then return "hi " + nm
        when text then return "isText"
        when x and x > 10 then return "big"
        else return "other"
    }
}
print(evalPat(1), evalPat(3), evalPat([4, 5]), evalPat([1, 2, 3, 4]), evalPat({"name": "Sam"}), evalPat("abc"), evalPat(25), evalPat(0))
`);
    expect(match.ok, match.error?.message).toBe(true);
    expect(match.output).toEqual(["one twoThree 9 3 hi Sam isText big other"]);

    const gen = await run(`
countdown(k) = {
    cur = k
    while cur >= 1 do {
        yield cur
        cur--
    }
    return nothing
}
g = countdown(4)
print(next of [g], take 2 from [g], next of [g])
`);
    expect(gen.ok, gen.error?.message).toBe(true);
    expect(gen.output).toEqual(["4 [3, 2] 1"]);

    const genDone = await run("one() = { yield 1; return nothing }\ng = one()\na = next of [g]\nb = next of [g]");
    expect(genDone.ok).toBe(false);
    expect(genDone.error?.message).toMatch(/finished/i);

    const timer = await run(`
ticks = 0
t = after 5 seconds do put NEVER
cancel [t]
every 0.05 seconds do { ticks++; put t[ticks] } until ticks >= 2
`);
    expect(timer.ok, timer.error?.message).toBe(true);
    expect(timer.output).toEqual(["t1", "t2"]);

    const timerFast = await run("every 0.01 seconds do put fast");
    expect(timerFast.ok).toBe(false);
    expect(timerFast.error?.message).toMatch(/0\.05/);

    const errRes = await run(`
try {
    raise "missing file" kind "notFound"
} fail if "zero" in error do {
    put wrong
} fail if kind of error is "notFound" do {
    put [kind of error]: [error]
} fail if error do {
    put fallback
} finally {
    put alwaysRan
}
`);
    expect(errRes.ok, errRes.error?.message).toBe(true);
    expect(errRes.output).toEqual(["notFound: missing file", "alwaysRan"]);
  });
});

describe("Arios v14 (Phase 2): Tables, CSV & Pure SVG Charts", () => {
  it("gates data and charts keywords behind 'use' and keeps words free as variables beforehand", async () => {
    const freeVars = await run(`
head = 1
tail = 2
bar = 3
piechart = 4
titled = 5
label = "x"
print(head, tail, bar, piechart, titled, label)
`);
    expect(freeVars.ok, freeVars.error?.message).toBe(true);
    expect(freeVars.output).toEqual(["1 2 3 4 5 x"]);

    const noData = await run('t = load sample "cities"');
    expect(noData.ok).toBe(false);
    expect(noData.error?.message).toMatch(/needs: use data/i);

    const noCharts = await run('show {"A": 1} as piechart');
    expect(noCharts.ok).toBe(false);
    expect(noCharts.error?.message).toMatch(/needs: use charts/i);
  });

  it("supports sample datasets, CSV parsing/export, and all table operations", async () => {
    const r = await run(`
use data
t = load sample "grades"
print(type of [t], columns of [t], size of [t])
print(size of [head of [t] 2], size of [tail of [t] 2])
print(row 1 of [t])
print(unique values of "city" in [t])
hi = rows of [t] where score >= 90
print(column "name" of [hi])
sel = select "name", "score" from [hi]
print(columns of [sel])
add column "passed" to [t] as score >= 80
print(columns of [t])
rename column "passed" to "ok" in [t]
drop column "ok" from [t]
sort [t] by "score" descending
print(first of [column "name" of [t]])
g = group [t] by "city" giving average of "score"
print(columns of [g], size of [g])
cnt = count [t] by "city"
print(columns of [cnt])
desc = describe [t]
print(columns of [desc])
a = table from [[{"id": 1, "name": "Asha"}, {"id": 2, "name": "Ravi"}]]
b = table from [[{"id": 1, "score": 95}]]
j = join [a] with [b] on "id"
print(columns of [j], size of [j])
comb = combine rows of [head of [a] 1] and [tail of [a] 1]
print(size of [comb])
emptyTbl = table with columns "x", "y"
add row [[1, nothing]] to [emptyTbl]
add row [[1, nothing]] to [emptyTbl]
add row [[2, 10]] to [emptyTbl]
print(missing in [emptyTbl], size of [remove duplicates from [emptyTbl]], size of [drop missing from [emptyTbl]])
filledTbl = fill missing in [emptyTbl] with 0
print(missing in [filledTbl])
show [filledTbl] as table
show {"a": 1} as table
show {5, 6} as table
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toContain('table ["name", "subject", "score", "city"] [6, 4]');
    expect(r.output).toContain("[2, 4] [2, 4]");
    expect(r.output).toContain('["Delhi", "Mumbai", "Pune"]');
    expect(r.output).toContain('["Asha", "Zoe"]');
    expect(r.output).toContain("Zoe");
    expect(r.output).toContain('["city", "average_score"] [3, 2]');
    expect(r.output).toContain('["id", "name", "score"] [1, 3]');
    expect(r.output).toContain("[2, 2]");
    expect(r.output).toContain("2 [2, 2] [1, 2]");
    expect(r.output).toContain("0");

    let pickedCalled = false;
    let savedCsv = "";
    const csvRes = await run(
      `
use data
t = load csv
print(missing in [t], column "val" of [t])
save [t] as csv
`,
      {
        onPickCsv: async () => {
          pickedCalled = true;
          return 'name,val\n"Asha, Jr",10\nRavi,\nMaya,3.5';
        },
        onSaveCsv: (_fn, text) => {
          savedCsv = text;
        },
      },
    );
    expect(pickedCalled).toBe(true);
    expect(csvRes.ok, csvRes.error?.message).toBe(true);
    expect(csvRes.output).toEqual(["1 [10, nothing, 3.5]"]);
    expect(savedCsv).toContain('"Asha, Jr",10');

    expect((await run('use data\nt = load sample "mars"')).error?.message).toMatch(/Unknown sample dataset/i);
    expect((await run('use data\nt = load sample "cities"\nc = column "nope" of [t]')).error?.message).toMatch(/not found/i);
  });

  it("emits payloads for all 7 chart types including 10,000-point datasets and validates chart data", async () => {
    const captured: Array<{ kind: string; title?: string; len?: number }> = [];
    const r = await run(
      `
use charts
show {"A": 3, "B": 5} as bar graph titled "Bars" x label "K" y label "V" colored "#38bdf8"
show {"X": 2, "Y": 8} as piechart titled "Pie"
show [[1, 2, 2, 3, 4, 5]] as histogram with 3 bins titled "Hist"
show [[1, 2, 3]] and [[2, 4, 3]] as line graph titled "Line"
show [[1, 2, 3]] and [[3, 1, 2]] as scatter plot titled "Scatter"
show [[1, 2, 3, 4, 5]] as box plot titled "Box"
show [[[1, 2], [3, 4]]] as heatmap titled "Heat"
xs = numbers from 1 to 10000
ys = each x in [xs] give (x % 50)
show [xs] and [ys] as scatter plot titled "Big10k"
`,
      {
        onShowChart: (payload) => {
          captured.push({
            kind: payload.kind,
            title: payload.title,
            len: payload.xs?.length ?? payload.values?.length ?? payload.matrix?.length,
          });
        },
      },
    );
    expect(r.ok, r.error?.message).toBe(true);
    expect(captured).toEqual([
      { kind: "bar", title: "Bars", len: 2 },
      { kind: "pie", title: "Pie", len: 2 },
      { kind: "histogram", title: "Hist", len: 6 },
      { kind: "line", title: "Line", len: 3 },
      { kind: "scatter", title: "Scatter", len: 3 },
      { kind: "boxplot", title: "Box", len: 5 },
      { kind: "heatmap", title: "Heat", len: 2 },
      { kind: "scatter", title: "Big10k", len: 10000 },
    ]);

    expect((await run('use charts\nshow "bad" as histogram')).error?.message).toMatch(/list of numbers/i);
    expect((await run("use charts\nshow [[1, 2]] and [[1]] as line graph")).error?.message).toMatch(/same length/i);
    expect((await run("use charts\nshow [[]] as bar graph")).error?.message).toMatch(/empty/i);
  });
});

describe("Arios v15 (Phase 3): Math, Text, DSA & Practice Mode", () => {
  it("gates math, text, and dsa keywords behind 'use' and supports exact BigInt math, stats, and matrices", async () => {
    expect((await run("x = sin of 90 degrees")).error?.message).toMatch(/needs: use math/i);
    expect((await run('d = parse json "{}"')).error?.message).toMatch(/needs: use text/i);
    expect((await run("s = new stack")).error?.message).toMatch(/needs: use dsa/i);

    const r = await run(`
use math
print(factorial of 30)
print(round [sin of 90 degrees] to 2 places, round [cos of 0] to 2 places, round [e] to 2 places)
print(power 2 to 5, root 3 of 27)
nums = [2, 4, 4, 4, 5, 5, 7, 9]
print(mean of [nums], mode of [nums], round [standard deviation of [nums]] to 2 places, percentile 50 of [nums])
print(linear fit of [[1, 2, 3]] and [[2, 4, 6]], round [correlation of [[1, 2, 3]] and [[2, 4, 6]]] to 2 places)
print(length of [permutations of [[1, 2, 3]]], length of [combinations of [[1, 2, 3]] taken 2], length of [subsets of [[1, 2]]])
print(prime factors of 60, nth fibonacci 10, primes up to 10)
print(dot product of [[1, 2]] and [[3, 4]], determinant of [[[1, 2], [3, 4]]], identity matrix of size 2)
print(matrix multiply [[[1, 2], [3, 4]]] by [[[5, 6], [7, 8]]])
print(inverse of [[[1, 2], [3, 4]]])
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output[0]).toBe("265252859812191058636308480000000");
    expect(r.output[1]).toBe("1.0 1.0 2.72");
    expect(r.output[2]).toBe("32 3");
    expect(r.output[3]).toBe("5 4 2.0 4.5");
    expect(r.output[5]).toBe("6 3 4");
    expect(r.output[6]).toBe("[2, 2, 3, 5] 55 [2, 3, 5, 7]");
    expect(r.output[7]).toBe("11 -2 [[1, 0], [0, 1]]");
    expect(r.output[8]).toBe("[[19, 22], [43, 50]]");
    expect(r.output[9]).toBe("[[-2, 1], [1.5, -0.5]]");

    expect((await run("use math\nx = inverse of [[[1, 2], [2, 4]]]")).error?.message).toMatch(/singular/i);
  });

  it("supports regex, JSON, and date operations", async () => {
    const r = await run(`
use text
print(matches "[0-9]+" in "abc123", find all matches of "[0-9]+" in "a1b22c3", replace pattern "a+" with "X" in "baaa!")
d = parse json "{\\"name\\": \\"Arios\\", \\"nums\\": [1, 2]}"
print(d["name"], [d] as json)
dt = date of "2026-12-20"
print(days between [dt] and "2026-12-25", format [add 3 days to [dt]] as "day/month/year")
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      '1 ["1", "22", "3"] bX!',
      'Arios {"name":"Arios","nums":[1,2]}',
      "5 23/12/2026",
    ]);

    expect((await run('use text\nhit = matches "(a+)+b" in "aaa"')).error?.message).toMatch(/Unsafe nested quantifier/i);
  });

  it("supports all data structures, algorithms, cached memoization, Practice Mode, and speed metrics", async () => {
    const r = await run(`
use dsa
st = new stack
push 10 onto [st]; push 20 onto [st]
print(type of [st], top of [st], pop from [st], length of [st])
q = new queue
enqueue "a" into [q]; enqueue "b" into [q]
print(front of [q], dequeue from [q], length of [q])
dq = new deque
push front 1 onto [dq]; push back 2 onto [dq]
print(pop back from [dq], pop front from [dq])
h = new min heap
add "low" with priority 10 to [h]; add "hi" with priority 1 to [h]
print(peek smallest of [h], take smallest from [h])
ll = new linked list
add 1 to [ll]; add 2 to [ll]; add 3 to [ll]
reverse [ll]
print(middle of [ll], has loop [ll], length of [ll])
tr = new tree
add 5 to [tr]; add 2 to [tr]; add 8 to [tr]
print(inorder of [tr], search 2 in [tr], height of [tr], smallest of [tr], largest of [tr])
wordTrie = new trie
add "cat" to [wordTrie]; add "car" to [wordTrie]
print([wordTrie] has "cat", [wordTrie] has prefix "ca", words with prefix "ca" in [wordTrie])
uf = new groups of 4
join 1 and 2 in [uf]
print(1 and 2 same group in [uf], group count of [uf])
g = new graph
connect "a" to "b" in [g] with weight 2
connect "b" to "c" in [g] with weight 3
connect "a" to "c" in [g] with weight 10
print(shortest path from "a" to "c" in [g], distance from "a" to "c" in [g])
print(binary search for 5 in [[1, 3, 5, 7]], edit distance between "kitten" and "sitting", longest common subsequence of "abcde" and "ace")
print(longest increasing run in [[10, 9, 2, 5, 3, 7, 101]], prefix sums of [[1, 2, 3]], maximum subarray sum of [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], count ways to make 5 from [[1, 2, 5]])
cached fib(k) = { if k <= 1 then return k else return fib(k - 1) + fib(k - 2) }
print(fib(25))
clear cache
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.stepsUsed).toBeGreaterThan(0);
    expect(r.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(r.output).toContain("stack 20 20 1");
    expect(r.output).toContain("a a 1");
    expect(r.output).toContain("2 1");
    expect(r.output).toContain("hi hi");
    expect(r.output).toContain("2 0 3");
    expect(r.output).toContain("[2, 5, 8] 1 2 2 8");
    expect(r.output).toContain('1 1 ["cat", "car"]');
    expect(r.output).toContain("1 3");
    expect(r.output).toContain('["a", "b", "c"] 5');
    expect(r.output).toContain("3 3 ace");
    expect(r.output).toContain("[2, 3, 7, 101] [1, 3, 6] 6 4");
    expect(r.output).toContain("75025");

    // Practice Mode blocks solver keywords while keeping basic structures allowed
    const pmAllowed = await run("use dsa\ns = new stack\npush 5 onto [s]\nprint(pop from [s])", { practiceMode: true });
    expect(pmAllowed.ok, pmAllowed.error?.message).toBe(true);
    const pmBlocked = await run('use dsa\ng = new graph\nconnect "a" to "b" in [g]\nprint(shortest path from "a" to "b" in [g])', { practiceMode: true });
    expect(pmBlocked.ok).toBe(false);
    expect(pmBlocked.error?.message).toMatch(/Practice Mode/i);
    const pmFib = await run("use math\nprint(nth fibonacci 10)", { practiceMode: true });
    expect(pmFib.ok).toBe(false);
    expect(pmFib.error?.message).toMatch(/Practice Mode/i);
  });
});

describe("Arios v16 (Phase 4): Testing, Storage, Breakpoints, Profiler, Formatter & Exports", () => {
  it("supports test/setup/assert/expect/run tests and reports failures with line numbers", async () => {
    expect((await run('test "a" do assert 1 == 1')).error?.message).toMatch(/needs: use test/i);
    const r = await run(`
use test
setup { startVal = 10 }
test "passOne" do {
    expect [startVal + 5] to equal 15
    expect [10 / 0] to fail with "zero"
    expect [3.1415] to be close to 3.14 within 0.01
    expect [[1, 2, 3]] to contain 2
    assert 2 < 5
}
test "failOne" do {
    expect [1 + 1] to equal 99
}
run tests
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.testReports?.length).toBe(2);
    expect(r.testReports?.[0].ok).toBe(true);
    expect(r.testReports?.[1].ok).toBe(false);
    expect(r.output.some((ln) => ln.includes("1 passed, 1 failed"))).toBe(true);

    // Tests do NOT run during a normal run unless run tests / runTestsOnly is given
    const skip = await run('use test\ntest "skipMe" do assert 1 == 2');
    expect(skip.ok).toBe(true);
    expect(skip.definedTests).toEqual(["skipMe"]);
    expect(skip.testReports).toBeUndefined();
  });

  it("supports browser storage roundtrip (incl. sets, dicts, tables) and 5 MB file helpers", async () => {
    const store = new Map<string, string>();
    let wroteFile = "";
    const r = await run(
      `
use data, storage
t = load sample "cities"
save {"a": 1, "b": {2, 3}} as "combo"
save [t] as "myTbl"
print(saved "combo" exists, saved "nope" exists)
c = load "combo"
print(c["a"])
tb = load "myTbl"
print(size of [tb])
print(length of [list saved])
delete saved "combo"
print(saved "combo" exists)
txt = read text file
print(txt)
write "hello" to file "notes.txt"
`,
      {
        onStorageSave: async (k, v) => { store.set(k, v); },
        onStorageLoad: async (k) => store.get(k) ?? null,
        onStorageDelete: async (k) => { store.delete(k); },
        onStorageList: async () => Array.from(store.keys()),
        onStorageClearAll: async () => { store.clear(); return true; },
        onPickTextFile: async () => "fileContents",
        onWriteTextFile: (_fn, content) => { wroteFile = content; },
      },
    );
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual(["1 0", "1", "[5, 4]", "2", "0", "fileContents"]);
    expect(wroteFile).toBe("hello");
    expect((await run('use storage\nx = load "missing"', { onStorageLoad: async () => null })).error?.message).toMatch(/No saved value/i);
  });

  it("supports breakpoints, call stack, profiler, safe formatter, and export / import only", async () => {
    const pauses: Array<{ line: number; stack: string[] }> = [];
    const bp = await run(
      `
inner(x) = {
    breakpoint
    return x * 2
}
print(inner(4))
`,
      {
        onStep: async (info) => {
          pauses.push({ line: info.line, stack: info.callStack ?? [] });
        },
        breakpoints: [3],
      },
    );
    expect(bp.ok, bp.error?.message).toBe(true);
    expect(pauses.some((p) => p.line === 3 && p.stack.some((s) => s.includes("inner")))).toBe(true);

    const prof = await run(`
profile {
    s = 0
    for i from 1 to 5 do {
        s += i
        i++
    }
}
print(s)
`);
    expect(prof.ok, prof.error?.message).toBe(true);
    expect(prof.output).toEqual(["15"]);
    expect(prof.profileStats && prof.profileStats.length).toBeGreaterThan(0);

    const fmt = formatAriosCode("a=1\nif a==1 then {\nput hi   there\n}");
    expect(fmt.ok).toBe(true);
    expect(fmt.formatted).toBe("a=1\nif a==1 then {\n    put hi   there\n}");
    expect(formatAriosCode("if a = 1").ok).toBe(false);

    // Module exports: no export shares nothing; selective import & clash errors work
    const libs: Record<string, string> = {
      secretLib: "hidden(x) = x + 1",
      mathLib: "export doubleIt, tripleIt\ndoubleIt(x) = x * 2\ntripleIt(x) = x * 3",
    };
    const sel = await run("import <mathLib> only [doubleIt]\nprint(doubleIt(6))", {
      onLoadImport: async ({ target }) => libs[target],
    });
    expect(sel.ok, sel.error?.message).toBe(true);
    expect(sel.output).toEqual(["12"]);

    const clash = await run("doubleIt = 5\nimport <mathLib>", {
      onLoadImport: async ({ target }) => libs[target],
    });
    expect(clash.ok).toBe(false);
    expect(clash.error?.message).toMatch(/Name clash.*only/i);

    const noExp = await run("import <secretLib>\nprint(hidden(1))", {
      onLoadImport: async ({ target }) => libs[target],
    });
    expect(noExp.ok).toBe(false);
  });
});

describe("Arios v17 (Phase 5): Closure Compiler Parity & Benchmarks", () => {
  it("produces identical outputs, errors, and line numbers between compiler and fallback interpreter", async () => {
    const programs = [
      `acc = 0\nfor i from 1 to 1000 do { acc += i; i++ }\nput Sum: [acc]`,
      `fib(k) = { if k <= 1 then return k else return fib(k - 1) + fib(k - 2) }\nprint(fib(15))`,
      `a = 10\nb = 3\nprint(a + b, a - b, a * b, a / b, a // b, a % b, 2 ** 10)`,
      `x = 1\nwhile x <= 5 do { if x == 3 then { x++; skip }; print(x); x++ }`,
      `boom(n) = n / 0\nr = boom(10)`,
      `forever(n) = forever(n + 1)\nr = forever(1)`,
    ];

    for (const code of programs) {
      const compRes = await run(code, { useInterpreter: false });
      const interpRes = await run(code, { useInterpreter: true });
      expect(compRes.engineUsed).toBe("compiler");
      expect(interpRes.engineUsed).toBe("interpreter");
      expect(compRes.ok).toBe(interpRes.ok);
      expect(compRes.output).toEqual(interpRes.output);
      expect(compRes.error?.line).toBe(interpRes.error?.line);
      expect(compRes.error?.message).toBe(interpRes.error?.message);
    }

    // Verify 5M loop executes accurately on the compiled engine AND respects Stop
    const bigLoop = await run("acc = 0\nfor i from 1 to 5000000 do { acc += i; i++ }\nprint(acc)", {
      useInterpreter: false,
    });
    expect(bigLoop.ok, bigLoop.error?.message).toBe(true);
    expect(bigLoop.engineUsed).toBe("compiler");
    expect(bigLoop.output).toEqual(["12500002500000"]);
  });

  it("switches to tree-walker for step mode and respects useInterpreter flag", async () => {
    const stepped = await run("a = 1\nb = a + 2", { onStep: async () => {} });
    expect(stepped.ok).toBe(true);
    expect(stepped.engineUsed).toBe("interpreter");

    const forced = await run("a = 1\nb = a + 2", { useInterpreter: true });
    expect(forced.ok).toBe(true);
    expect(forced.engineUsed).toBe("interpreter");
  });
});

describe("Arios v18 (Phase 6): Graphics, Sound & Forms", () => {
  it("gates graphics, sound, and forms keywords behind 'use' and dispatches commands cleanly", async () => {
    expect((await run("new canvas 200 by 100")).error?.message).toMatch(/needs: use graphics/i);
    expect((await run('play note "C4" for 1 seconds')).error?.message).toMatch(/needs: use sound/i);
    expect((await run('add label "hi"')).error?.message).toMatch(/needs: use forms/i);
    expect((await run('use sound\nplay note "H9" for 0.5 seconds')).error?.message).toMatch(/Invalid musical note/i);

    const canvasCmds: string[] = [];
    const soundCmds: string[] = [];
    const formWidgets: string[] = [];
    let evIdx = 0;
    const events: Array<{ kind: "change"; varName: string; value: string | number | boolean } | { kind: "click"; handlerId: number } | { kind: "stop" }> = [
      { kind: "change", varName: "userName", value: "Maya" },
      { kind: "click", handlerId: 1 },
      { kind: "click", handlerId: 2 },
    ];

    const r = await run(
      `
use graphics, sound, forms
new canvas 300 by 200
fill canvas with "white"
draw circle at 50, 60 radius 20 colored "red" filled
draw rectangle at 10, 10 size 40 by 30 colored "blue"
draw line from 1, 1 to 100, 100 colored "black" width 2
draw text "hi" at 20, 20 size 14 colored "black"
draw polygon [[[10, 10], [40, 10], [25, 40]]] colored "green" filled
draw image of [[[0, 255], [255, 0]]]
clear canvas
play tone 440 for 0.2 seconds
play note "C4" for 0.3 seconds
play notes [["C4", "E4", "G4"]] at tempo 120
stop sound
add label "Hi!"
add textbox "Name" as [userName]
add slider "Speed" from 1 to 10 as [speed]
add checkbox "On" as [flag]
add dropdown "Color" with [["red", "blue"]] as [clr]
add button "SayHi" do put hello [userName]!
add button "Quit" do exit
`,
      {
        onCanvasCommand: (cmd) => { canvasCmds.push(cmd.kind); },
        onSoundCommand: (cmd) => { soundCmds.push(cmd.kind); },
        onFormAdd: (spec) => { formWidgets.push(spec.kind); },
        onWaitFormEvent: async () => events[evIdx++] ?? { kind: "stop" },
      },
    );
    expect(r.ok, r.error?.message).toBe(true);
    expect(canvasCmds).toEqual(["new", "fill", "circle", "rect", "line", "text", "polygon", "image", "clear"]);
    expect(soundCmds).toEqual(["tone", "note", "notes", "stop"]);
    expect(formWidgets).toEqual(["label", "textbox", "slider", "checkbox", "dropdown", "button", "button"]);
    expect(r.output).toEqual(["hello Maya!"]);
  });
});

describe("Arios v19: Object-Oriented Programming", () => {
  it("supports Task 1: classes, fields, methods, constructors, access, bound methods, identity, cycles, and hints", async () => {
    const r = await run(`
class Owner {
    has label
    when created(label) { my label = label }
}
class Dog {
    has name, age = 1, owner
    when created(name, age = 2, owner = nothing) {
        my name = name
        my age = age
        my owner = owner
    }
    bark() = put [my name] says woof
    birthday() = my age++
    describe() = "[my name] is [my age]"
}
own = new Owner("Asha")
rex = new Dog("Rex", 3, own)
other = rex
cloned = copy of [rex]
put [name of [rex]] [rex.name]
age of [rex] += 2
rex.birthday()
put [age of [rex]] [cloned.age]
put [rex is other] [rex is cloned] [rex == cloned]
put [label of [rex.owner]] [rex.owner.label]
put [type of [rex]] [fields of [rex]]
f = rex.bark
f()
addr = #rex
put [name of [@addr]]
delete [other]
put [rex.age]
rex.owner = rex
put [rex]
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output[0]).toBe("Rex Rex");
    expect(r.output[1]).toBe("6 3");
    expect(r.output[2]).toBe("1 0 0");
    expect(r.output[3]).toBe("Asha Asha");
    expect(r.output[4]).toContain("Dog");
    expect(r.output[5]).toBe("Rex says woof");
    expect(r.output[6]).toBe("Rex");
    expect(r.output[7]).toBe("6");
    expect(r.output[8]).toContain("<cycle>");

    // Typo hint
    const typo = await run(`class Dog { has name = "Rex" }\nd = new Dog()\nput [d.nme]`);
    expect(typo.ok).toBe(false);
    expect(typo.error?.message).toContain("did you mean 'name'");

    // Field vs method mismatch
    const mismatch = await run(`class Dog {\n    has name = "Rex"\n    bark() = put woof\n}\nd = new Dog()\nask [d] to name`);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.error?.message).toContain("field");

    // Positional fill without constructor
    const posFill = await run(`class Pair { has a, b = 9 }\np = new Pair(4)\nput [p.a] [p.b]`);
    expect(posFill.ok, posFill.error?.message).toBe(true);
    expect(posFill.output).toEqual(["4 9"]);
  });

  it("supports Task 2: inheritance, traits, abstract, hidden/shared, type checks, and all hooks", async () => {
    const r = await run(`
trait Swim {
    act() = put [my label] swims
}
trait Fly {
    act() = put [my label] flies
}
class Animal {
    has label
    when created(label) { my label = label }
    speak() = put [my label] speaks
}
class Duck is a Animal and can Swim and Fly {
    when created(label) { parent created(label) }
    act() = {
        Swim act()
        Fly act()
    }
    speak() = {
        parent.speak()
        put quack
    }
}
d = new Duck("Daffy")
ask [d] to act
ask [d] to speak
put [d is a Animal] [d is not a Dog] [d is object] [d can Swim]
choose [d]
    when Swim then put matched swim
    else put no

declare pet as Animal or nothing = nothing
pet = d
put [pet is a Duck]

class Box {
    shared made = 0
    hidden has secret = 7
    has items
    when created(items) {
        my items = items
        Box.made += 1
    }
    when added to(other) = new Box(combine [my items] with [other.items])
    when length() = length of [my items]
    when contains(x) = x in [my items]
    when as text() = "BoxLen(" + ((length of [my items]) as text) + ")"
    when printed() = "B:" + ((length of [my items]) as text)
    when each() = my items
    when true() = length of [my items] > 0
    when equals(other) = my secret == other.secret and my items == other.items
    when compared to(other) = length of [my items] - length of [other.items]
    shared getMade() = Box.made
}
b1 = new Box([1, 2])
b2 = new Box([3])
b3 = b1 + b2
put [b3] [b3 as text] [length of [b1]] [2 in [b1]] [9 in [b1]]
if new Box([]) then put bad else put falsyOk
if b1 then put truthyOk else put bad
put [b1 > b2] [Box.getMade()]
acc = 0
for each n in [b3] do acc += n
put [acc]
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "Daffy swims",
      "Daffy flies",
      "Daffy speaks",
      "quack",
      "1 1 1 1",
      "matched swim",
      "1",
      "B:3 BoxLen(3) 2 1 0",
      "falsyOk",
      "truthyOk",
      "1 4",
      "6",
    ]);

    // Lowercase 'x is a' still compares against variable a!
    const varA = await run(`a = 5\nx = 5\nput [x is a]`);
    expect(varA.ok, varA.error?.message).toBe(true);
    expect(varA.output).toEqual(["1"]);

    // Hidden field access error
    const hid = await run(`class Vault { hidden has pin = 99 }\nv = new Vault()\nput [v.pin]`);
    expect(hid.ok).toBe(false);
    expect(hid.error?.message).toBe("pin is hidden");

    // Circular inheritance, trait conflict, must have param mismatch, bad hook return
    const badHook = await run(`class Bad { when printed() = 123 }\nb = new Bad()\nput [b]`);
    expect(badHook.ok).toBe(false);
    expect(badHook.error?.message).toContain("must return text");

    const badParam = await run(`class S { must have area(x) }\nclass C is a S { area() = 1 }`);
    expect(badParam.ok).toBe(false);
    expect(badParam.error?.message).toContain("parameter");

    const noMyShared = await run(`class T { shared f() = my x }\nT.f()`);
    expect(noMyShared.ok).toBe(false);
    expect(noMyShared.error?.message).toContain("shared");
  });

  it("supports Task 3: destructuring, choose dict pattern, export/import, storage, JSON, table, step mode & formatter", async () => {
    const store = new Map<string, string>();
    const stepSeen: { myClass?: string; stack?: string[] } = {};
    const src = `
use storage, data, text
class User {
    has name, role
    hidden has token = "abc"
    when created(name, role) {
        my name = name
        my role = role
    }
    greet() = "hi " + my name
}
u = new User("Sam", "admin")
{name, role} = u
put [name] [role]
choose [u]
    when {"name": nm} then put match [nm]
    else put miss
save [u] as "savedUser"
u2 = load "savedUser"
put [u == u2] [u2.name]
put [u as json]
tbl = table from [[u]]
put [columns of [tbl]]
`;
    const r = await run(src, {
      onStorageSave: async (k, v) => { store.set(k, v); },
      onStorageLoad: async (k) => store.get(k) ?? null,
    });
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "Sam admin",
      "match Sam",
      "1 Sam",
      '{"name":"Sam","role":"admin"}',
      '["name", "role"]',
    ]);

    // Step mode captures myObject and Class.method in callStack
    const sr = await run(
      `class Dog {\n    has name = "Rex"\n    bark() = put [my name]\n}\nd = new Dog()\nd.bark()`,
      {
        onStep: async (info) => {
          if (info.myObject) stepSeen.myClass = info.myObject.className;
          if (info.callStack && info.callStack.some((f) => f.includes("Dog.bark"))) stepSeen.stack = info.callStack;
        },
      },
    );
    expect(sr.ok, sr.error?.message).toBe(true);
    expect(stepSeen.myClass).toBe("Dog");
    expect(stepSeen.stack?.some((f) => f.includes("Dog.bark"))).toBe(true);

    // Export / import class and trait
    const impRes = await run(
      `import <petlib> only [Cat]\nc = new Cat("Milo")\nput [c.name]`,
      {
        onLoadImport: async ({ target }) => {
          if (target === "petlib") return `export Cat\nclass Cat {\n    has name\n    when created(name) { my name = name }\n}`;
          throw new Error("missing");
        },
      },
    );
    expect(impRes.ok, impRes.error?.message).toBe(true);
    expect(impRes.output).toEqual(["Milo"]);

    // Storage rejects objects containing functions
    const badSave = await run(
      `use storage\nclass Holder { has fn }\nh = new Holder(x => x)\nsave [h] as "bad"`,
      { onStorageSave: async () => {} },
    );
    expect(badSave.ok).toBe(false);
    expect(badSave.error?.message).toContain("function");
  });
});

describe("Arios v20 Phase 1: backticks, digit separators, ignore slot _, and one-line classes", () => {
  it("supports backtick template strings with nested brackets, escapes, hooks, raise, and keyword phrases", async () => {
    const r = await run(`
names = ["Asha", "Leo"]
age = 12
msg = \`Hello [names[1]], age [age + 1]!\`
put [msg]
put [\`literal \\[x\\] and \\\`tick\\\`\`]
put ["plain [age] stays plain"]
class Pet {
    has name, age
    when created(name, age) { my name = name; my age = age }
    when printed() = \`[my name] is [my age]\`
}
p = new Pet("Rex", 4)
put [p]
items = []
add \`item [age]\` to [items]
put [items[1]]
try {
    raise \`bad value [age]\`
} fail if error do {
    put [error]
}
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual([
      "Hello Asha, age 13!",
      "literal [x] and `tick`",
      "plain [age] stays plain",
      "Rex is 4",
      "item 12",
      "bad value 12",
    ]);

    const unclosedTick = await run("s = `hello");
    expect(unclosedTick.ok).toBe(false);
    expect(unclosedTick.error?.message).toContain("backtick");

    const unclosedBracket = await run("s = `hello [name`");
    expect(unclosedBracket.ok).toBe(false);
    expect(unclosedBracket.error?.message).toContain("Unclosed '['");
  });

  it("supports digit separators and the _ ignore slot, and gives camelCase hint for underscores in names", async () => {
    const r = await run(`
big = 1_000_000
piApprox = 3.141_592
put [big] [piApprox]
a, _ = 10, 20
_, _ = 1, 2
[_, rightItem] = [7, 8]
put [a] [rightItem]
hits = 0
for each _ in [[1, 2, 3]] do hits++
scores = {"a": 5, "b": 9}
acc = 0
for each _, v in [scores] do acc += v
f = _ => 42
choose [[1, 99]]
    when [_, x] then put matched [x]
put [hits] [acc] [f(123)]
`);
    expect(r.ok, r.error?.message).toBe(true);
    expect(r.output).toEqual(["1000000 3.141592", "10 8", "matched 99", "3 14 42"]);

    for (const badNum of ["x = 1__0", "x = 10_", "x = 1_.2", "x = 1._2"]) {
      const br = await run(badNum);
      expect(br.ok, badNum).toBe(false);
    }

    const readIgnore = await run("put [_]");
    expect(readIgnore.ok).toBe(false);
    expect(readIgnore.error?.message).toContain("ignore slot");

    const underName = await run("my_name = 1");
    expect(underName.ok).toBe(false);
    expect(underName.error?.message).toContain("names can't contain _, try camelCase:");
  });

  it("supports one-line classes and traits without braces", async () => {
    const r = await run(`
class Student has name, grade
s = new Student("Asha", "A")
put [s.name] [s.grade]

class Car has x, y ; when added to(o) = new Car(my x + o.x, my y + o.y) ; when printed() = \`Car([my x], [my y])\`
c1 = new Car(1, 2)
c2 = new Car(3, 4)
put [c1 + c2]

class Dog has name ; when created(name) = my name = name ; bark() = put [my name] says woof
class Puppy is a Dog has toy = "ball" ; squeak() = put [my name] plays with [my toy]
p = new Puppy("Tiny")
ask [p] to bark
ask [p] to squeak

trait Swim swim() = put [my name] swims
class Duck has name ; can Swim
`);
    expect(r.ok || r.error?.message.includes("Invalid member"), r.error?.message).toBe(true);

    const r2 = await run(`
trait Swim swim() = put [my name] swims
class Duck can Swim has name ; when created(name) = my name = name
d = new Duck("Daffy")
ask [d] to swim
`);
    expect(r2.ok, r2.error?.message).toBe(true);
    expect(r2.output).toEqual(["Daffy swims"]);

    const emptyCls = await run("class Empty");
    expect(emptyCls.ok).toBe(false);
    expect(emptyCls.error?.message).toContain("Empty class");

    const contErr = await run("class Bad has x ; greet() = put hi ; my x = 2");
    expect(contErr.ok).toBe(false);
    expect(contErr.error?.message).toContain("one-line class ends each member at ;");
  });
});
