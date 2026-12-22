export interface TutorialLesson {
  id: string;
  title: string;
  explanation: string;
  code: string;
}

export const LESSONS: TutorialLesson[] = [
  {
    "id": "variables",
    "title": "Variables & Types",
    "explanation": "Store values using name = value. Arios supports whole numbers (int), decimals (float), text in quotes (str), and booleans (True is 1, False is 0). Names must be camelCase: start with a lowercase letter, using letters and digits only (no underscores).",
    "code": "playerName = \"Asha\"\nscore = 100\nrating = 4.5\nisActive = True\nisDone = False\ncopyName = playerName\nput [playerName] scored [score], rating [rating], active=[isActive]"
  },
  {
    "id": "comments",
    "title": "Comments & Statements",
    "explanation": "Comments start with <-- and end with -->, and only start at the beginning of a line or after a space (so write x < -5 with spaces). Use a semicolon ; to put multiple statements on the same line.",
    "code": "<-- This comment\n    spans multiple lines! -->\na = 5; b = 10; total = a + b\nput total is [total]\nput [a < -5]"
  },
  {
    "id": "output",
    "title": "Output: put & print()",
    "explanation": "Only put treats unquoted words as plain text and evaluates expressions inside [ ]. print(x) calculates each argument and prints its value directly (just like Python).",
    "code": "name = \"Ravi\"\nage = 18\nput name\nput 5+6\nput [5+6]\nput Hello [name], next year you will be [age + 1]!\nput \"quotes are optional; semicolons stay inside quotes\"\nprint(\"from print:\", age * 2, name)"
  },
  {
    "id": "escapes",
    "title": "Escape Characters",
    "explanation": "Use backslashes in quoted strings and put text for special characters: \\n (newline), \\t (tab), \\\\ (backslash), \\\" and \\' (quotes), \\[ and \\] (literal brackets), \\; (semicolon without splitting the line), and \\<-- (literal comment opener). Unknown escapes give an error with the line number.",
    "code": "put line 1\\nline 2\\tindented\nput literal brackets: \\[not evaluated\\]\nput semicolon stays\\; still the same statement\nput not a comment: \\<-- visible text\nquote = \"She said \\\"hi\\\" and it\\'s ok\\\\fun\"\nput [quote]"
  },
  {
    "id": "math",
    "title": "Math & Precedence",
    "explanation": "Arios follows normal math precedence. Exact division gives a whole number without .0 (6 / 3 is 2), while // is floor division.",
    "code": "a = 2 + 3 * 4\nb = (2 + 3) * 4\nexact = 6 / 3\ndiv = 7 / 2\nfloorDiv = 7 // 2\nrem = 17 % 5\npower = 2 ** 3\nprint(a, b, exact, div, floorDiv, rem, power)"
  },
  {
    "id": "multi-assign",
    "title": "Multiple Assignment",
    "explanation": "Assign several variables at once with commas. The entire right side is calculated first, so a, b = b, a swaps them cleanly without a temporary variable.",
    "code": "a, b = 10, 20\nprint(\"before:\", a, b)\na, b = b, a\nprint(\"after swap:\", a, b)\nx, y = 1, 2\nx, y = x + y, x * 10\nprint(\"combined:\", x, y)"
  },
  {
    "id": "input",
    "title": "Input: get & input()",
    "explanation": "Read input inline in the Output panel with get prompt: [var] or input(prompt). Wrap get with int(...), float(...), or bool(...) to convert before storing — if conversion fails, Arios shows a message and asks again.",
    "code": "get your name: [name]\nint(get your age: [age])\nfloat(get your score: [score])\ncity = input(\"Your city: \")\nput Hello [name] ([age]), score [score], from [city]!"
  },
  {
    "id": "until",
    "title": "Validating Input with until",
    "explanation": "Add until <condition> after an input statement to repeat it until the condition is true. It always asks at least once and retries with a short message when conversion fails or the condition is false.",
    "code": "int(get enter an age (1-120): [age]) until age >= 1 and age <= 120\nput Valid age recorded: [age]"
  },
  {
    "id": "comparisons",
    "title": "Comparisons & Identity",
    "explanation": "Comparisons return 1 (true) or 0 (false). == compares values (1 == 1.0 is 1), while is requires the same type and value (and same list object for lists). is not is the opposite.",
    "code": "a = [1, 2]\nb = a\nc = a[:]\nprint(1 == 1.0, 1 is 1.0)\nprint(a == c, a is b, a is c, a is not c)"
  },
  {
    "id": "word-logic",
    "title": "Word Logic Operators",
    "explanation": "Zero, \"\", and [] count as false in conditions; everything else is true. and, or, not, xor, nand, nor, and xnor return 1 or 0. and and or skip the right side when they can.",
    "code": "print(5 and 3, 0 or 7, not 0)\nprint(5 xor 0, 1 nand 1, 0 nor 0, 2 xnor 9)"
  },
  {
    "id": "bitwise",
    "title": "Bitwise Operators & Shifts",
    "explanation": "Bitwise operators work bit by bit on integers: && (AND), || (OR), and ^ (XOR). Bit shifts << and >> shift integer bits left or right using a non-negative shift count.",
    "code": "print(6 && 3, 6 || 3, 6 ^ 3)\nprint(3 << 2, 16 >> 2)"
  },
  {
    "id": "shortcuts",
    "title": "Shortcut Assignments & ++ / --",
    "explanation": "Update a variable concisely with += -= *= /= //= %= **= &&= ||= ^= <<= >>=. Use a++ and a-- as standalone statements.",
    "code": "n = 10\nn += 5; n -= 3; n *= 2; n //= 4\nn++\nn--\nprint(n)"
  },
  {
    "id": "conditionals",
    "title": "If / Else If / Else",
    "explanation": "Write conditions without brackets followed by then. Use single lines for short actions or { ... } for multiline blocks.",
    "code": "score = 78\nif score >= 90 then grade = \"A\" else if score >= 70 then grade = \"B\" else grade = \"C\"\n\nif score >= 50 then {\n    status = \"passed\"\n} else {\n    status = \"try again\"\n}\nprint(grade, status)"
  },
  {
    "id": "loops",
    "title": "Loops (Inclusive & for each)",
    "explanation": "Numeric loops include both ends (for i from 1 to 5 runs 1 to 5) and count down when start > end. Use for 1 to 6 do to repeat 6 times, and for each x in nums do to loop over a list or string. stop exits; skip continues.",
    "code": "repeats = 0\nfor 1 to 6 do repeats++\n\nfor down from 3 to 1 do {\n    print(\"down:\", down)\n    down--\n}\n\ntotal = 0\nfor each n in [2, 4, 6] do total += n\nprint(\"repeats:\", repeats, \"total:\", total)"
  },
  {
    "id": "functions",
    "title": "Functions & Scope",
    "explanation": "One-line functions return automatically: add(a, b) = a + b. Multiline functions use { ... } and return. Functions cannot reassign outside variables except via addresses, though lists passed in are shared.",
    "code": "taxRate = 0.1\ndouble(x) = x * 2\ntotalWithTax(price) = {\n    tax = price * taxRate\n    taxRate = 999\n    return price + tax\n}\nprint(double(7), totalWithTax(50), taxRate)"
  },
  {
    "id": "lists-basics",
    "title": "Lists & 1-Based Indexing",
    "explanation": "Counting starts at 1 in Arios! nums[1] is the first item, nums[-1] is the last, and nums[0] is an error. range(a, b) includes b. Built-ins include append, sort, reverse, sum, avg, and len.",
    "code": "nums = [30, 10, 20]\nappend(nums, 40)\nnums[1] = 5\nsort(nums)\nreverse(nums)\nprint(\"list:\", nums, \"first:\", nums[1], \"last:\", nums[-1])\nprint(\"len:\", len(nums), \"sum:\", sum(nums), \"avg:\", avg(nums))\nprint(\"range:\", range(1, 5))"
  },
  {
    "id": "list-keywords",
    "title": "English-Like List & String Keywords",
    "explanation": "Manipulate lists and strings cleanly: add, remove, remove all, remove at, replace, swap, find, find all, count, clear, first of, last of, and empty. These also work on sublists like grid[2].",
    "code": "nums = [10, 20, 30, 20]\nadd 40 to nums\nadd 5 to nums at 1\nremove 20 from nums\nreplace 1 in nums with 99\nswap 1 and 2 in nums\nprint(nums, \"first:\", first of nums, \"last:\", last of nums, \"empty:\", empty nums)\nmsg = \"banana\"\nprint(\"find all a:\", find all \"a\" in msg, \"count:\", count \"a\" in msg)\nreplace all \"a\" with \"o\" in msg\nprint(msg)"
  },
  {
    "id": "strings-slicing",
    "title": "Strings, in & Slicing",
    "explanation": "Index strings from 1 (immutable via index assignment), join with +, repeat with *, and check membership with in / not in. Slices include both ends: nums[2:4] returns items 2, 3, and 4.",
    "code": "word = \"Arios\"\nprint(word[1], word[-1], word[2:4], word[::-1])\nprint(\"Hi \" + word, \"ha\" * 3, \"io\" in word, \"z\" not in word)"
  },
  {
    "id": "slicing-comp",
    "title": "Slicing Keywords & Comprehensions",
    "explanation": "Create new lists using slice ... from ... to ... step ..., take first/last, and skip first. Build lists declaratively with each x in list where ... give ... .",
    "code": "nums = range(1, 9)\nprint(slice nums from 2 to 6 step 2)\nprint(take first 3 of nums, take last 2 of nums, skip first 6 of nums)\nprint(each x in range(1, 5) give x * x)\nprint(each x in nums where x is even)\na = [1, 2, 3]\nb = [10, 20, 30]\nprint(each x in a, y in b give x + y)"
  },
  {
    "id": "problem-solving",
    "title": "Problem-Solving Keywords",
    "explanation": "Solve common problems in plain English: flatten, transpose, column, unique, join, split, zip, any, all, is even/odd/prime, between, gcd of, factorial of, and digits of.",
    "code": "grid = [[1, 2], [3, 4]]\nprint(\"flatten:\", flatten grid, \"transpose:\", transpose grid, \"col 2:\", column 2 of grid)\nprint(\"unique:\", unique [1, 2, 1, 3], \"join:\", join [1, 2, 3] with \", \")\nprint(\"split:\", split \"a b c\" by \" \", \"zip:\", zip [1, 2] and [\"x\", \"y\"])\nprint(\"any:\", any x in [1, 8] where x > 5, \"all:\", all x in [2, 4] where x is even)\nprint(\"prime:\", 7 is prime, \"between:\", 5 between 1 and 10)\nprint(\"gcd:\", gcd of 12 and 18, \"fact:\", factorial of 5, \"digits:\", digits of 1234)"
  },
  {
    "id": "random",
    "title": "Random Numbers",
    "explanation": "randint(a, b) returns a random integer with both ends included. random(a, b) returns a random decimal between a and b.",
    "code": "dice = randint(1, 6)\ntemp = random(20.0, 30.0)\nprint(\"dice:\", dice, \"temp:\", temp)"
  },
  {
    "id": "builtins",
    "title": "Helper Built-ins",
    "explanation": "Convert values with int, float, str, and bool. Find extremes with min and max, and remove negative signs with abs.",
    "code": "n = int(\"42\")\nf = float(\"3.5\")\ns = str(123)\nb = bool(\"hi\")\nprint(n, f, s, b)\nprint(min(8, 2, 5), max(8, 2, 5), abs(-12))"
  },
  {
    "id": "addresses",
    "title": "Addresses, swap & delete",
    "explanation": "#value gets a variable's simulated address and @address reads or writes it. Use swap a and b to swap variables, and delete name to remove variables (saved addresses of deleted variables become invalid).",
    "code": "value = 5\naddr = #value\n@addr = 10\nprint(\"value:\", value, \"via addr:\", @addr)\nx, y = 1, 2\nswap x and y\nprint(\"swapped:\", x, y)\ntemp = 99\ndelete temp"
  },
  {
    "id": "try-fail",
    "title": "Error Handling: try / fail if error do",
    "explanation": "Wrap risky runtime code in try { ... } fail if error do { ... } — or on one line without braces: try ... fail if error do ... . The reserved word error holds the error text inside the fail block. It catches runtime errors (including errors inside called functions), never syntax errors or the Stop button, and stop, skip, and return still work inside both blocks.",
    "code": "try {\n    print(10 / 0)\n} fail if error do {\n    put something went wrong: [error]\n}\n\ntry nums = [1, 2]; put [nums[5]] fail if error do put bad index: [error]\nput program kept running!"
  },
  {
    "id": "imports",
    "title": "Importing Libraries",
    "explanation": "Load a local library from the libraries/ folder with import <name>, or a remote .ars file with import <https://...>. Remote links always ask for permission first, and circular imports report a clear error. (Local imports require serving the folder over http://.)",
    "code": "import <template>\nput Template loaded!"
  }
];
