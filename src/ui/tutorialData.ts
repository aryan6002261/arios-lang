export interface TutorialLesson {
  id: string;
  title: string;
  explanation: string;
  code: string;
}

export const LESSONS: TutorialLesson[] = [
  {
    id: "variables",
    title: "Variables & Types",
    explanation:
      "Store values using name = value. Arios supports whole numbers (int), decimals (float), text in quotes (str), and booleans (True is 1, False is 0). Names must be camelCase: start with a lowercase letter, letters and digits only.",
    code: `playerName = "Asha"
score = 100
rating = 4.5
isActive = True
isDone = False
copyName = playerName
put [playerName] scored [score], rating [rating], active=[isActive]`,
  },
  {
    id: "comments",
    title: "Comments & Statements",
    explanation:
      "Comments start with <-- and end with -->, and only start at the beginning of a line or after a space (write x < -5 with spaces). Use a semicolon ; to put multiple statements on one line.",
    code: `<-- This comment
    spans multiple lines! -->
a = 5; b = 10; res = a + b
put result is [res]
put [a < -5]`,
  },
  {
    id: "output",
    title: "Output: put & print()",
    explanation:
      "Only put treats unquoted words as plain text and evaluates expressions inside [ ]. print(x) calculates each argument and prints its value directly.",
    code: `name = "Ravi"
age = 18
put name
put 5+6
put [5+6]
put Hello [name], next year you will be [age + 1]!
put "quotes are optional; semicolons stay inside quotes"
print("from print:", age * 2, name)`,
  },
  {
    id: "escapes",
    title: "Escape Characters",
    explanation:
      "Use backslashes in quoted strings and put text for \\n, \\t, \\\\, \\\", \\', \\[, \\], \\;, and \\<--. Unknown escapes give an error with the line number.",
    code: `put line 1\\nline 2\\tindented
put literal brackets: \\[not evaluated\\]
put semicolon stays\\; still the same statement
put not a comment: \\<-- visible text
quote = "She said \\"hi\\" and it\\'s ok\\\\fun"
put [quote]`,
  },
  {
    id: "math",
    title: "Math & Precedence",
    explanation:
      "Arios follows normal math precedence. Exact division gives a whole number without .0 (6 / 3 is 2), while // is floor division.",
    code: `a = 2 + 3 * 4
b = (2 + 3) * 4
exact = 6 / 3
div = 7 / 2
floorDiv = 7 // 2
rem = 17 % 5
power = 2 ** 3
print(a, b, exact, div, floorDiv, rem, power)`,
  },
  {
    id: "brackets",
    title: "Brackets in Keyword Phrases",
    explanation:
      "In keyword phrases (add, remove, replace, find, count, delete, length of, etc.), every variable goes in square brackets: add 5 to [nums] at [i]. Numbers and quoted text can stay plain. Inside a keyword phrase, [ ] always means evaluate, so write [[1, 2, 3]] to pass a literal list. Names being created (for i, each x) stay bare.",
    code: `nums = [10, 20, 30]
pos = 2
add 15 to [nums] at [pos]
put updated: [nums]
put length: [length of [nums]], sum: [sum of [nums]]
put unique literal: [unique [[1, 2, 2, 3]]]`,
  },
  {
    id: "multi-assign",
    title: "Multiple Assignment",
    explanation:
      "Assign several variables at once with commas. The entire right side is evaluated first, so a, b = b, a swaps them cleanly.",
    code: `a, b = 10, 20
print("before:", a, b)
a, b = b, a
print("after swap:", a, b)`,
  },
  {
    id: "input",
    title: "Input: get & as integer",
    explanation:
      "Read input inline with get prompt: [var] or input(prompt). Convert directly with get age: [age] as integer (or decimal, text, truth) — bad conversions show a message and ask again.",
    code: `get your name: [name]
get your age: [age] as integer
get your score: [score] as decimal
city = input("Your city: ")
put Hello [name] ([age]), score [score], from [city]!`,
  },
  {
    id: "until",
    title: "Validating Input with until",
    explanation:
      "Add until <condition> after an input statement to repeat it until the condition is true. It always asks at least once.",
    code: `get enter an age (1-120): [age] as integer until age >= 1 and age <= 120
put Valid age recorded: [age]`,
  },
  {
    id: "comparisons",
    title: "Comparisons & Identity",
    explanation:
      "Comparisons return 1 (true) or 0 (false). == compares values (1 == 1.0 is 1), while is checks same type, value, and object identity.",
    code: `a = [1, 2]
b = a
c = a[:]
print(1 == 1.0, 1 is 1.0)
print(a == c, a is b, a is c, a is not c)`,
  },
  {
    id: "word-logic",
    title: "Word Logic Operators",
    explanation:
      "Zero, \"\", [], set(), and {} are false in conditions. and, or, not, xor, nand, nor, and xnor return 1 or 0. and and or short-circuit.",
    code: `print(5 and 3, 0 or 7, not 0)
print(5 xor 0, 1 nand 1, 0 nor 0, 2 xnor 9)`,
  },
  {
    id: "bitwise",
    title: "Bitwise Operators & Shifts",
    explanation:
      "Bitwise operators work bit by bit on integers: && (AND), || (OR), and ^ (XOR). Bit shifts << and >> shift bits left or right.",
    code: `print(6 && 3, 6 || 3, 6 ^ 3)
print(3 << 2, 16 >> 2)`,
  },
  {
    id: "shortcuts",
    title: "Shortcut Assignments & ++ / --",
    explanation:
      "Update variables concisely with += -= *= /= //= %= **= &&= ||= ^= <<= >>=. Use a++ and a-- as standalone statements.",
    code: `n = 10
n += 5; n -= 3; n *= 2; n //= 4
n++
n--
print(n)`,
  },
  {
    id: "conditionals",
    title: "If / Else If / Else",
    explanation:
      "Write conditions without brackets followed by then. Use { ... } only for multiline blocks.",
    code: `score = 78
if score >= 90 then grade = "A" else if score >= 70 then grade = "B" else grade = "C"

if score >= 50 then {
    status = "passed"
} else {
    status = "try again"
}
print(grade, status)`,
  },
  {
    id: "loops",
    title: "Loops (Inclusive & for each)",
    explanation:
      "Numeric loops include both ends and count down when start > end. Use for 1 to 6 do to repeat 6 times, and for each x in [nums] do to iterate collections.",
    code: `repeats = 0
for 1 to 6 do repeats++

for down from 3 to 1 do {
    print("down:", down)
    down--
}

acc = 0
nums = [2, 4, 6]
for each n in [nums] do acc += n
print("repeats:", repeats, "acc:", acc)`,
  },
  {
    id: "functions",
    title: "Functions & Scope",
    explanation:
      "One-line functions return automatically (wrap a set/dict in parentheses to return it: f() = ({1, 2})). Multiline functions use { ... } and return.",
    code: `taxRate = 0.1
double(x) = x * 2
makeSet() = ({1, 2})
totalWithTax(price) = {
    tax = price * taxRate
    taxRate = 999
    return price + tax
}
print(double(7), totalWithTax(50), taxRate, makeSet())`,
  },
  {
    id: "lists-basics",
    title: "Lists & 1-Based Indexing",
    explanation:
      "Counting starts at 1! nums[1] is first, nums[-1] is last, and nums[0] is an error. Use English built-ins like length of [nums], sum of [nums], average of [nums], sort [nums], sorted [nums], numbers from 1 to 5.",
    code: `nums = [30, 10, 20]
add 40 to [nums]
nums[1] = 5
print("sorted copy:", sorted [nums])
sort [nums]
reverse [nums]
print("list:", nums, "len:", length of [nums], "sum:", sum of [nums], "avg:", average of [nums])
print("numbers:", numbers from 1 to 5)`,
  },
  {
    id: "list-keywords",
    title: "English-Like List & String Keywords",
    explanation:
      "Edit and query lists/strings with add, remove, remove all, remove at, replace, swap, find, find all, count, clear, first of, last of, and empty — always bracketing variables.",
    code: `nums = [10, 20, 30, 20]
add 40 to [nums]
add 5 to [nums] at 1
remove 20 from [nums]
replace 1 in [nums] with 99
swap 1 and 2 in [nums]
print(nums, "first:", first of [nums], "last:", last of [nums], "empty:", empty [nums])
msg = "banana"
print("find all a:", find all "a" in [msg], "count:", count "a" in [msg])
replace all "a" with "o" in [msg]
print(msg)`,
  },
  {
    id: "sets",
    title: "Sets",
    explanation:
      "Sets store unique numbers or text with no positions (s[1] is an error). Create them with {1, 2, 3}, new set, or set of [list]. Use a u b (union), a n b (intersection), a - b (difference), symmetric difference, and is subset/superset/disjoint.",
    code: `a = {1, 2, 3}
b = {3, 4}
add 2 to [a]
put union: [a u b], intersection: [a n b], diff: [a - b]
put sym diff: [symmetric difference of [a] and [b]]
put subset: [{3} is subset of [b]], sorted: [sorted [a]]
put empty set: [new set]`,
  },
  {
    id: "dictionaries",
    title: "Dictionaries",
    explanation:
      "Dictionaries map number/text keys to any values: {\"sam\": 15}. Use ages[\"sam\"], add \"bob\" as 14 to [ages], replace, remove, keys of, values of, pairs of, look up ... in ... otherwise ..., merge, find all, and for each k, v in [ages] do ... .",
    code: `ages = {"sam": 15}
add "ria" as 14 to [ages]
replace "ria" in [ages] with 15
put keys: [keys of [ages]], find 15: [find all 15 in [ages]]
put safe: [look up "bob" in [ages] otherwise 0]
put merged: [merge [ages] with {"bob": 16}]
for each k, v in [ages] do put [k]: [v]`,
  },
  {
    id: "strings-slicing",
    title: "Strings, in & Slicing",
    explanation:
      "Index strings from 1, join with +, repeat with *, and check membership with in / not in. Slices include both ends.",
    code: `word = "Arios"
print(word[1], word[-1], word[2:4], reversed [word])
print("Hi " + word, "ha" * 3, "io" in word, "z" not in word)`,
  },
  {
    id: "slicing-comp",
    title: "Slicing Keywords & Comprehensions",
    explanation:
      "Create new lists with slice [nums] from ... to ... step ..., take first/last, drop first, and each x in [nums] where ... give ... .",
    code: `nums = numbers from 1 to 9
print(slice [nums] from 2 to 6 step 2)
print(take first 3 of [nums], take last 2 of [nums], drop first 6 of [nums])
print(each x in [numbers from 1 to 5] give x * x)
print(each x in [nums] where x is even)
a = [1, 2, 3]
b = [10, 20, 30]
print(each x in [a], y in [b] give x + y)`,
  },
  {
    id: "problem-solving",
    title: "Problem-Solving Keywords",
    explanation:
      "Solve common problems cleanly: flatten, transpose, column, unique, join, split, zip, any, all, is even/odd/prime, between, gcd of, factorial of, and digits of.",
    code: `board = [[1, 2], [3, 4]]
print("flatten:", flatten [board], "transpose:", transpose [board], "col 2:", column 2 of [board])
print("unique:", unique [[1, 2, 1, 3]], "join:", join [[1, 2, 3]] with ", ")
print("split:", split "a b c" by " ", "zip:", zip [[1, 2]] and [["x", "y"]])
print("any:", any x in [[1, 8]] where x > 5, "all:", all x in [[2, 4]] where x is even)
print("prime:", 7 is prime, "between:", 5 between 1 and 10)
print("gcd:", gcd of 12 and 18, "fact:", factorial of 5, "digits:", digits of 1234)`,
  },
  {
    id: "random",
    title: "Random Numbers",
    explanation:
      "Use random integer from 1 to 6 (inclusive) or random number from 0 to 1 (decimal). The old randint() and random() functions also still work.",
    code: `dice = random integer from 1 to 6
temp = random number from 20.0 to 30.0
print("dice:", dice, "temp:", temp)`,
  },
  {
    id: "builtins",
    title: "Math & Conversion Helpers",
    explanation:
      "Use round [x] to 2 places, square root of [x], [x] squared, smallest/largest/absolute value of, and [x] as integer/decimal/text/truth.",
    code: `n = 5
print(n squared, square root of 16, round 3.14159 to 2 places)
print("42" as integer, 5 as decimal, absolute value of -12)`,
  },
  {
    id: "addresses",
    title: "Addresses, swap & delete",
    explanation:
      "#num gets a variable's simulated address and @addr reads or writes it. Use swap [a] and [b] and delete [name].",
    code: `num = 5
addr = #num
@addr = 10
print("num:", num, "via addr:", @addr)
x, y = 1, 2
swap [x] and [y]
print("swapped:", x, y)
temp = 99
delete [temp]`,
  },
  {
    id: "try-fail",
    title: "Error Handling: try / fail if error do",
    explanation:
      "Wrap risky runtime code in try { ... } fail if error do { ... } — or on one line without braces. The reserved word error holds the error text inside the fail block.",
    code: `try {
    print(10 / 0)
} fail if error do {
    put something went wrong: [error]
}

try nums = [1, 2]; put [nums[5]] fail if error do put bad index: [error]
put program kept running!`,
  },
  {
    id: "imports",
    title: "Importing Libraries",
    explanation:
      "Load a local library from the libraries folder with import <name>, or a remote .ars file with import <https://...> (asks permission first; remote host must allow CORS).",
    code: `import <template>
put Template loaded!`,
  },
  {
    id: "naming-rules",
    title: "Naming Rules (Strict camelCase)",
    explanation:
      "Variables, parameters, functions, loop counters, and labels must start with a lowercase letter and use only letters and digits (no underscores, no starting numbers, no reserved keywords). Only n and u stay valid names because they act as set operators between two sets.",
    code: `studentAge = 16
score2 = 95
n = 5
u = 7
print(studentAge, score2, n squared, u)`,
  },
  {
    id: "lists-grids-v12",
    title: "List & Grid Tools (v12)",
    explanation:
      "Shuffle, combine, chunk, rotate, move, sort descending, find first ... where, create independent grids with new grid R by C filled with V, copy deeply with copy of, and compute product, median, most common, and running total.",
    code: `nums = [4, 1, 3, 2, 5]
print(sorted [nums] descending, chunk [nums] by 2, rotate [nums] by 2)
print(find first x in [nums] where x > 3, product of [nums], median of [nums])
g = new grid 2 by 3 filled with 0
g[1][2] = 9
show [g] as table
print("size:", size of [g], "row 1:", row 1 of [g])`,
  },
  {
    id: "text-numbers-v12",
    title: "Text & Number Keywords (v12)",
    explanation:
      "Use uppercase/lowercase of, trimmed, words/characters/lines of, starts with, ends with, contains, is palindrome, floor/ceiling/sign/log of, percent of, is divisible by, lcm of, sum of digits of, binary of, from binary, pi, and infinity.",
    code: `msg = "  Arios  "
print(uppercase of [msg], trimmed [msg], words of [msg])
print("Racecar" is palindrome, "arios" starts with "ar")
print(floor of 3.9, ceiling of 3.1, 15 percent of 200, lcm of 4 and 6)
print(binary of 13, from binary "1101", round [pi] to 2 places)`,
  },
  {
    id: "choose-unless",
    title: "Choose, Unless, Types & Raise",
    explanation:
      "Use unless (opposite of if), choose ... when ... else (first match runs, no fall-through), repeat N times do, for each x at position i, type of / is <type>, nothing, and raise.",
    code: `unless 3 > 10 then put low
choice = 2
choose [choice] when 1 then put one when 2, 3 then put twoOrThree else put other
for each itemName at position i in [["a", "b"]] do put [i]: [itemName]
print(type of nothing, nothing == nothing)
try raise "boom" fail if error do put caught: [error]`,
  },
  {
    id: "goto-jump",
    title: "Goto & Jump Labels",
    explanation:
      "Mark a spot with jump labelName and jump to it with goto labelName. Labels are unique inside the program or each function; you can jump within the same block or out to an enclosing block, never into another block or across functions.",
    code: `stepNum = 1
jump again
put step [stepNum]
stepNum++
if stepNum <= 3 then goto again
put done!`,
  },
  {
    id: "functions-values",
    title: "Functions as Values, Closures & Args (v13)",
    explanation:
      "Functions without () are values you can pass around, store in lists/dicts, and write inline with =>. They capture enclosing variables (closures), support default values, ...rest/spread, named arguments, global, constant, declare, and enum.",
    code: `makeAdder(k) = x => x + k
plus5 = makeAdder(5)
greet(who, msg = "hi") = msg + ", " + who
nums = [1, 2, 3, 4]
print(plus5(10), greet(who = "Sam"), type of [plus5])
print(map [x => x * 2] over [nums], filter [nums] using [x => x > 2])
print(reduce [nums] using [(acc, x) => acc + x] from 0)`,
  },
  {
    id: "pattern-matching",
    title: "Destructuring & Pattern Matching (v13)",
    explanation:
      "Unpack lists, dictionaries, and multi-return values into variables. Extended choose matches values, types, [a, b], [h, ...rest], {\"key\": nm}, and guarded names (x and x > 10). Bound names stay local to that branch.",
    code: `pair = [10, 20]
headVal, ...rest = [1, 2, 3, 4]
person = {"name": "Maya", "score": 95}
{name, score} = person
print(headVal, rest, name, score)
choose [pair] {
    when [a, b] then put sum: [a + b]
    when text then put some text
    else put other
}`,
  },
  {
    id: "generators-timers",
    title: "Generators, Timers & Rich Errors (v13)",
    explanation:
      "Use yield to build lazy generators (next of, take N from, for each). Schedule code with after/every ... seconds do ... (cancel [t] stops it). Raise errors with kind, match multiple fail branches, and use finally to always run cleanup.",
    code: `countUp(limit) = {
    i = 1
    while i <= limit do {
        yield i
        i++
    }
    return nothing
}
print(take 3 from [countUp(5)])
try {
    raise "missing" kind "notFound"
} fail if kind of error is "notFound" do {
    put caught [kind of error]: [error]
} finally {
    put cleanup done!
}`,
  },
  {
    id: "tables-csv",
    title: "Tables & CSV Data (v14)",
    explanation:
      "Turn on the data keyword group with 'use data'. Load built-in samples (iris, grades, cities), CSV files, or build tables from dictionaries. Filter with 'rows of [t] where', summarize with 'describe' and 'group ... by ... giving', clean missing cells, join, and export with 'save [t] as csv'.",
    code: `use data
t = load sample "grades"
show [t] as table
top = rows of [t] where score >= 85
print(column "name" of [top])
summary = group [t] by "city" giving average of "score"
show [summary] as table`,
  },
  {
    id: "svg-charts",
    title: "SVG Charts (v14)",
    explanation:
      "Turn on the charts keyword group with 'use charts'. Draw bar graphs, piecharts, histograms, line graphs, scatter plots, box plots, and heatmaps as crisp pure SVG with a Download image button — and optional titled, x label, y label, and colored endings.",
    code: `use charts
show {"Math": 92, "Science": 88, "Art": 95} as bar graph titled "My Grades" x label "Subject" y label "Score" colored "#38bdf8"
show [[1, 2, 3, 4]] and [[2, 5, 4, 8]] as line graph titled "Growth"`,
  },
  {
    id: "math-big-int",
    title: "BigInt Math, Stats & Matrices (v15)",
    explanation:
      "Turn on 'use math' for trigonometry, stats (mean, mode, variance, standard deviation, percentile, correlation, linear fit), combinatorics, primes, and matrices. Exact BigInt math works automatically so factorial of 30 never loses digits (up to 10,000 digits).",
    code: `use math
put 30! = [factorial of 30]
put sin 90 deg = [round [sin of 90 degrees] to 2 places]
put det = [determinant of [[[1, 2], [3, 4]]]]
put primes = [primes up to 20]`,
  },
  {
    id: "text-regex-json-dates",
    title: "Regex, JSON & Dates (v15)",
    explanation:
      "Turn on 'use text' for regular expressions (with runaway-pattern protection), JSON conversion (parse json / [x] as json), and calendar date math (date of, days between, add N days to, format).",
    code: `use text
print(find all matches of "[0-9]+" in "a10 b20 c30")
info = parse json "{\\"lang\\": \\"Arios\\", \\"v\\": 15}"
print(info["lang"], [info] as json)
d = date of "2026-12-20"
print(format [add 5 days to [d]] as "year-month-day")`,
  },
  {
    id: "which-structure",
    title: "Which structure should I use? (v15)",
    explanation:
      "Speeds — List: index O(1), append O(1), insert front O(n), sort O(n log n). Set/Dict: lookup/add O(1) hash. Stack: push/pop O(1) LIFO. Queue/Deque: push/pop O(1) FIFO (never shifts arrays). Heap: push/pop O(log n) priority. Union-Find: join/check ~O(1). Trie: word/prefix O(word length). BST: search/add O(h). Graph: BFS/DFS O(V+E), Dijkstra O((V+E) log V). Enable them with 'use dsa'.",
    code: `use dsa
q = new queue
enqueue "taskA" into [q]
enqueue "taskB" into [q]
print(dequeue from [q])
h = new min heap
add "slow" with priority 5 to [h]
add "fast" with priority 1 to [h]
print(take smallest from [h])
uf = new groups of 4
join 1 and 2 in [uf]
print(1 and 2 same group in [uf], group count of [uf])`,
  },
  {
    id: "testing-assertions",
    title: "Unit Tests & Assertions (v16)",
    explanation:
      "Turn on 'use test' to define tests with test \"name\" do { ... } and optional setup { ... }. Use assert and expect (... to equal, to fail, to be close to ... within, to contain). Tests skip during a normal Run until you run them with 'run tests' or the Tests panel.",
    code: `use test
addNums(a, b) = a + b
test "adds up" do {
    expect [addNums(2, 3)] to equal 5
    expect [10 / 0] to fail with "zero"
    assert addNums(1, 1) == 2
}
run tests`,
  },
  {
    id: "storage-tools",
    title: "Storage, Profiler & Libraries (v16)",
    explanation:
      "Turn on 'use storage' to save/load values in the browser and view them in Saved Data. Click any line number to set a breakpoint, click Format (or Ctrl+Shift+F) to tidy code, wrap code in profile { ... } to see hit counts and timings, and share only chosen names with export / import <lib> only [a, b].",
    code: `use storage
save [[10, 20, 30]] as "nums"
put Loaded: [load "nums"]
profile {
    acc = sum of [load "nums"]
}
put Total: [acc]`,
  },
  {
    id: "compiler-speed",
    title: "The Closure Compiler & Speed (v17)",
    explanation:
      "Arios automatically compiles numeric loops, conditions, and recursive functions into direct closure functions for 10x+ faster execution with identical outputs and error messages. Step mode, breakpoints, and the profiler seamlessly use the tree-walker. Add ?engine=interpreter to the URL to compare against the fallback interpreter.",
    code: `acc = 0
for i from 1 to 10000 do {
    acc += i
    i++
}
put Fast sum: [acc]`,
  },
  {
    id: "graphics-sound-forms",
    title: "Graphics, Sound & Interactive Forms (v18)",
    explanation:
      "Enable 'use graphics' for a 1-based HTML5 Canvas (circles, rectangles, lines, text, polygons, pixel grids, Download image PNG). Enable 'use sound' for Web Audio tones, notes, and melodies (volume-capped with a Mute button). Enable 'use forms' to add buttons, textboxes, sliders, checkboxes, dropdowns, and labels directly under the output text.",
    code: `use graphics, sound
new canvas 240 by 120
fill canvas with "#0f172a"
draw circle at 120, 60 radius 28 colored "#38bdf8" filled
draw text "Hello Arios!" at 68, 108 size 14 colored "#f8fafc"
play notes [["C4", "E4", "G4"]] at tempo 140
put Ready!`,
  },
  // --- Unit: Making your own types (v19) ---
  {
    id: "oop-classes-fields",
    title: "Making your own types 1: Classes & Fields",
    explanation:
      "Define a class with a capitalized name and list its fields using 'has'. Create an object with 'new' and read a field using the English form 'name of [obj]' (or the shortcut obj.name).",
    code: `class Dog {
    has name, age = 1
}
rex = new Dog("Rex", 3)
put Name: [name of [rex]]
put Age shortcut: [rex.age]
put Printed: [rex]`,
  },
  {
    id: "oop-methods-my",
    title: "Making your own types 2: Methods & my",
    explanation:
      "Inside a class, methods use 'my field' to read or update the current object. Call them with 'ask [obj] to method' for actions, 'ask [obj] for method()' for results, or the dot shortcut obj.method().",
    code: `class Counter {
    has num = 0
    bump() = my num += 1
    getCount() = my num
}
c = new Counter()
ask [c] to bump
ask [c] to bump
put Count: [ask [c] for getCount()]
put Shortcut: [c.getCount()]`,
  },
  {
    id: "oop-constructors",
    title: "Making your own types 3: Constructors (when created)",
    explanation:
      "Add 'when created(...)' to customize how 'new' builds your object. You can use default values and named arguments.",
    code: `class Person {
    has name, role
    when created(name, role = "member") {
        my name = name
        my role = role
    }
}
p1 = new Person("Asha")
p2 = new Person(name = "Leo", role = "admin")
put [p1]
put [p2]`,
  },
  {
    id: "oop-inheritance",
    title: "Making your own types 4: Inheritance (is a & parent)",
    explanation:
      "Use 'class Child is a Parent' to reuse fields and methods from a parent class. Call 'parent created(...)' or 'parent method()' inside the child. You can also extend built-in DSA types like stack!",
    code: `class Animal {
    has name
    when created(name) { my name = name }
    speak() = put [my name] makes a sound
}
class Dog is a Animal {
    when created(name) { parent created(name) }
    speak() = {
        parent speak()
        put [my name] says woof
    }
}
d = new Dog("Max")
ask [d] to speak
put Is Animal: [d is a Animal]`,
  },
  {
    id: "oop-traits",
    title: "Making your own types 5: Traits & can",
    explanation:
      "Traits bundle reusable methods that any class can mix in using 'can TraitName'. Check with '[obj] can TraitName'. If two traits share a method name, override it and call 'TraitName method()'.",
    code: `trait Swim {
    swim() = put [my name] swims
}
trait Fly {
    fly() = put [my name] flies
}
class Duck can Swim and Fly {
    has name
    when created(name) { my name = name }
}
d = new Duck("Daffy")
ask [d] to swim
put Can fly: [d can Fly]`,
  },
  {
    id: "oop-hidden-shared",
    title: "Making your own types 6: Hidden & Shared",
    explanation:
      "Use 'hidden has' or 'hidden method()' for internal details accessible only inside the class and its children. Use 'shared' for data or methods owned by the class itself, read as 'count of ClassName' or 'ClassName.count'.",
    code: `class Badge {
    shared made = 0
    hidden has secret = 42
    has label
    when created(label) {
        my label = label
        Badge.made += 1
    }
    peek() = my secret
}
b1 = new Badge("Gold")
b2 = new Badge("Silver")
put Total created: [made of Badge]
put Secret via method: [ask [b1] for peek()]`,
  },
  {
    id: "oop-abstract",
    title: "Making your own types 7: Abstract Classes (must have)",
    explanation:
      "A class with 'must have method()' is abstract and cannot be created directly with 'new'. Every concrete child class must implement the required methods with the exact same parameter count.",
    code: `class Shape {
    must have area()
}
class Square is a Shape {
    has side
    when created(side) { my side = side }
    area() = my side * my side
}
sq = new Square(5)
put Square area: [ask [sq] for area()]`,
  },
  {
    id: "oop-hooks",
    title: "Making your own types 8: Hooks (Operators & Printing)",
    explanation:
      "Hooks let your objects work naturally with 'put', +, -, *, /, comparisons, '==', 'length of', 'in', 'as text', and 'for each'.",
    code: `class Point {
    has x, y
    when created(x, y) {
        my x = x
        my y = y
    }
    when added to(other) = new Point(my x + other.x, my y + other.y)
    when printed() = "(" + (my x as text) + ", " + (my y as text) + ")"
}
p1 = new Point(1, 2)
p2 = new Point(3, 5)
put Sum: [p1 + p2]`,
  },
  {
    id: "oop-when-to-use",
    title: "Making your own types 9: Class vs Dictionary vs Table",
    explanation:
      "Use a dictionary for simple key-value bags, a table (use data) for rows and columns of data analysis, and a class when data needs behavior, validation, hidden fields, inheritance, or custom operator hooks.",
    code: `class Book {
    has title, pages
    when created(title, pages) {
        my title = title
        my pages = pages
    }
    isLong() = my pages >= 300
}
info = {"title": "Quick Note", "pages": 5}
novel = new Book("Odyssey", 420)
put Dict pages: [info["pages"]]
put Novel long? [ask [novel] for isLong()]`,
  },
  // --- v20 Usability & Stability Lessons ---
  {
    id: "v20-put-quotes-backticks",
    title: "put vs \"quotes\" vs `backticks` (v20)",
    explanation:
      "Use 'put' when printing directly (no quotes needed, [expr] fills in). Plain \"quotes\" keep text exact without filling in [ ]. Backticks `text [expr]` fill in [expressions] anywhere — inside assignments, return values, raise messages, and when printed() hooks.",
    code: `user = "Asha"
put Hello [user]!
plain = "Plain [user] stays literal"
greeting = \`Filled [user] works anywhere!\`
put [plain]
put [greeting]`,
  },
  {
    id: "v20-underscores-ignore",
    title: "Digit Separators & the _ Ignore Slot (v20)",
    explanation:
      "Add underscores between digits to make big numbers readable (1_000_000, 3.141_592). Use standalone _ when you want to ignore a value in assignments, loops, destructuring, inline functions, or choose patterns.",
    code: `million = 1_000_000
a, _ = 10, 20
[_, mid] = [7, 9]
hits = 0
for each _ in [[1, 2, 3]] do hits++
put [million] [a] [mid] [hits]`,
  },
  {
    id: "v20-oneline-classes",
    title: "One-Line Classes & Traits (v20)",
    explanation:
      "For short classes and traits, skip the braces and write members on one line separated by ';'. Use braces { } whenever a method needs more than one statement.",
    code: `class Student has name, grade ; when printed() = \`[my name]: [my grade]\`
trait Swim swim() = put [my name] swims
class Duck can Swim has name ; when created(name) = my name = name
put [new Student("Leo", "A")]
ask [new Duck("Donald")] to swim`,
  },
];
