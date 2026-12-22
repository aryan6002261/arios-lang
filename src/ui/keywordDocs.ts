export interface KeywordDoc {
  name: string;
  category: string;
  syntax: string;
  description: string;
  example: string;
  result: string;
  inputs?: string[];
}

export const KEYWORD_DOCS: KeywordDoc[] = [
  {
    "name": "True",
    "category": "Values & Types",
    "syntax": "flag = True",
    "description": "Boolean true value (stored as 1).",
    "example": "isReady = True\nput [isReady]",
    "result": "1"
  },
  {
    "name": "False",
    "category": "Values & Types",
    "syntax": "flag = False",
    "description": "Boolean false value (stored as 0).",
    "example": "isDone = False\nput [isDone]",
    "result": "0"
  },
  {
    "name": "put",
    "category": "Output & Input",
    "syntax": "put text [expr]",
    "description": "Prints plain text directly and evaluates anything inside [ ].",
    "example": "name = \"Asha\"\nput Hello [name], 2+3=[2 + 3]",
    "result": "Hello Asha, 2+3=5"
  },
  {
    "name": "print",
    "category": "Output & Input",
    "syntax": "print(expr, ...)",
    "description": "Built-in that calculates each argument and prints the result.",
    "example": "nums = [1, 2, 3]\nprint(\"Sum:\", sum(nums))",
    "result": "Sum: 6"
  },
  {
    "name": "get",
    "category": "Output & Input",
    "syntax": "get prompt: [var]",
    "description": "Shows an inline input box in Output and saves the text in var.",
    "example": "get your name: [name]\nput Hi [name]!",
    "result": "Hi Asha!",
    "inputs": [
      "Asha"
    ]
  },
  {
    "name": "until",
    "category": "Output & Input",
    "syntax": "int(get prompt: [var]) until cond",
    "description": "Repeats an input statement until the condition becomes true.",
    "example": "int(get age: [age]) until age > 0\nput age=[age]",
    "result": "age=21",
    "inputs": [
      "abc",
      "-2",
      "21"
    ]
  },
  {
    "name": "if",
    "category": "Decisions & Flow",
    "syntax": "if cond then ... else ...",
    "description": "Runs code only when a condition is true (nonzero / non-empty).",
    "example": "x = 8\nif x > 5 then put big else put small",
    "result": "big"
  },
  {
    "name": "then",
    "category": "Decisions & Flow",
    "syntax": "if cond then action",
    "description": "Separates the condition from the action in an if statement.",
    "example": "n = 3\nif n == 3 then n = 10\nput [n]",
    "result": "10"
  },
  {
    "name": "else",
    "category": "Decisions & Flow",
    "syntax": "else if ... / else ...",
    "description": "Fallback branch that runs when earlier if conditions are false.",
    "example": "score = 65\nif score >= 80 then put A else put B",
    "result": "B"
  },
  {
    "name": "try",
    "category": "Decisions & Flow",
    "syntax": "try { ... } fail if error do { ... }",
    "description": "Runs risky code and catches runtime errors (not syntax errors or Stop).",
    "example": "try {\n    put [10 / 0]\n} fail if error do {\n    put caught: [error]\n}",
    "result": "caught: Cannot divide by zero."
  },
  {
    "name": "fail",
    "category": "Decisions & Flow",
    "syntax": "try ... fail if error do ...",
    "description": "Runs only if a runtime error occurred inside the matching try block.",
    "example": "try nums = [1, 2]; put [nums[5]] fail if error do put caught: [error]",
    "result": "caught: Index 5 is out of range for list of length 2 (valid: 1 to 2, or -2 to -1)."
  },
  {
    "name": "error",
    "category": "Decisions & Flow",
    "syntax": "fail if error do put [error]",
    "description": "Reserved word holding the error text string inside a fail block.",
    "example": "try put [10 / 0] fail if error do put oops: [error]",
    "result": "oops: Cannot divide by zero."
  },
  {
    "name": "import",
    "category": "Decisions & Flow",
    "syntax": "import <name> / import <https://...>",
    "description": "Loads a library from libraries/ or a remote .ars link (asks first).",
    "example": "import <template>\nput Loaded template!",
    "result": "Loaded template!"
  },
  {
    "name": "while",
    "category": "Loops",
    "syntax": "while cond do ...",
    "description": "Repeats a block as long as the condition stays true.",
    "example": "n = 1\nwhile n <= 3 do print(n); n++",
    "result": "1\n2\n3"
  },
  {
    "name": "for",
    "category": "Loops",
    "syntax": "for i from 1 to 5 do ... / for 1 to 6 do ...",
    "description": "Loops over an inclusive number range, repeats, or iterates a list.",
    "example": "for i from 1 to 4 do print(i); i++",
    "result": "1\n2\n3\n4"
  },
  {
    "name": "from",
    "category": "Loops",
    "syntax": "for i from start to end do ...",
    "description": "Specifies the starting number of a for loop or slice keyword.",
    "example": "nums = [10, 20, 30, 40]\nprint(slice nums from 2 to 3)",
    "result": "[20, 30]"
  },
  {
    "name": "to",
    "category": "Loops",
    "syntax": "for 1 to 5 do ... / add x to list",
    "description": "Marks the inclusive end value in loops/slices or the target in add.",
    "example": "total = 0\nfor 1 to 4 do total++\nprint(total)",
    "result": "4"
  },
  {
    "name": "do",
    "category": "Loops",
    "syntax": "while cond do ... / for ... do ...",
    "description": "Starts the body of any while or for loop.",
    "example": "for each ch in \"hi\" do print(ch)",
    "result": "h\ni"
  },
  {
    "name": "stop",
    "category": "Loops",
    "syntax": "stop",
    "description": "Immediately exits the innermost while or for loop.",
    "example": "for i from 1 to 5 do {\n    if i == 3 then stop\n    print(i)\n    i++\n}",
    "result": "1\n2"
  },
  {
    "name": "skip",
    "category": "Loops",
    "syntax": "skip",
    "description": "Skips the rest of the current loop turn and moves to the next.",
    "example": "for i from 1 to 4 do { if i == 2 then { i++; skip }; print(i); i++ }",
    "result": "1\n3\n4"
  },
  {
    "name": "return",
    "category": "Functions & Scope",
    "syntax": "return expr",
    "description": "Exits a multiline function and sends back a value.",
    "example": "square(n) = {\n    return n * n\n}\nprint(square(5))",
    "result": "25"
  },
  {
    "name": "delete",
    "category": "Functions & Scope",
    "syntax": "delete name, name2",
    "description": "Removes variables from the current scope and invalidates their addresses.",
    "example": "a = 10\nb = 20\ndelete a\nprint(b)",
    "result": "20"
  },
  {
    "name": "add",
    "category": "Lists & Strings",
    "syntax": "add [n of] x to list [at i]",
    "description": "Appends or inserts one or more copies into a list or string.",
    "example": "nums = [1, 3]\nadd 2 to nums at 2\nadd 2 of 9 to nums\nprint(nums)",
    "result": "[1, 2, 3, 9, 9]"
  },
  {
    "name": "remove",
    "category": "Lists & Strings",
    "syntax": "remove [all|at i] x from list",
    "description": "Removes first match, all matches, or an item at 1-based position i.",
    "example": "nums = [1, 2, 2, 3]\nremove all 2 from nums\nprint(nums)",
    "result": "[1, 3]"
  },
  {
    "name": "replace",
    "category": "Lists & Strings",
    "syntax": "replace i in list with x / replace all a with b in str",
    "description": "Replaces one item by 1-based position or all substrings in text.",
    "example": "msg = \"ha ha\"\nreplace all \"ha\" with \"ho\" in msg\nprint(msg)",
    "result": "ho ho"
  },
  {
    "name": "swap",
    "category": "Lists & Strings",
    "syntax": "swap a and b / swap i and j in list",
    "description": "Swaps two variables or two 1-based positions inside a list.",
    "example": "nums = [10, 20, 30]\nswap 1 and 3 in nums\nprint(nums)",
    "result": "[30, 20, 10]"
  },
  {
    "name": "find",
    "category": "Lists & Strings",
    "syntax": "find [all] x in list",
    "description": "Returns the 1-based position of a match (or 0 if none), or all positions.",
    "example": "print(find 20 in [10, 20, 30], find all \"a\" in \"banana\")",
    "result": "2 [2, 4, 6]"
  },
  {
    "name": "count",
    "category": "Lists & Strings",
    "syntax": "count x in list",
    "description": "Counts how many times a value appears in a list or string.",
    "example": "print(count 2 in [1, 2, 2, 3, 2])",
    "result": "3"
  },
  {
    "name": "clear",
    "category": "Lists & Strings",
    "syntax": "clear list",
    "description": "Removes every item from a list (or clears a string variable to \"\").",
    "example": "nums = [1, 2, 3]\nclear nums\nprint(nums)",
    "result": "[]"
  },
  {
    "name": "first of",
    "category": "Lists & Strings",
    "syntax": "first of list",
    "description": "Returns the first item of a list or first character of a string.",
    "example": "print(first of [10, 20, 30], first of \"Arios\")",
    "result": "10 A"
  },
  {
    "name": "last of",
    "category": "Lists & Strings",
    "syntax": "last of list",
    "description": "Returns the last item of a list or last character of a string.",
    "example": "print(last of [10, 20, 30], last of \"Arios\")",
    "result": "30 s"
  },
  {
    "name": "empty",
    "category": "Lists & Strings",
    "syntax": "empty list",
    "description": "Returns 1 if a list or string has zero items, otherwise 0.",
    "example": "print(empty [], empty [1])",
    "result": "1 0"
  },
  {
    "name": "all",
    "category": "Lists & Strings",
    "syntax": "all x in list where cond / remove all x from list",
    "description": "Returns 1 if every item matches, or targets all matches in commands.",
    "example": "print(all x in [2, 4, 6] where x is even)",
    "result": "1"
  },
  {
    "name": "at",
    "category": "Lists & Strings",
    "syntax": "add x to list at i / remove at i from list",
    "description": "Specifies a 1-based position when adding or removing items.",
    "example": "nums = [10, 20, 30]\nremove at 2 from nums\nprint(nums)",
    "result": "[10, 30]"
  },
  {
    "name": "with",
    "category": "Lists & Strings",
    "syntax": "replace ... with ... / join list with sep",
    "description": "Provides the replacement value or join separator string.",
    "example": "print(join [\"a\", \"b\", \"c\"] with \"-\")",
    "result": "a-b-c"
  },
  {
    "name": "by",
    "category": "Lists & Strings",
    "syntax": "split text by sep",
    "description": "Specifies the separator used to split a string into a list.",
    "example": "print(split \"one two three\" by \" \")",
    "result": "[\"one\", \"two\", \"three\"]"
  },
  {
    "name": "of",
    "category": "Lists & Strings",
    "syntax": "first of list / gcd of a and b / add 3 of x to list",
    "description": "Connects a descriptive keyword to its value or target.",
    "example": "nums = []\nadd 3 of 7 to nums\nprint(nums)",
    "result": "[7, 7, 7]"
  },
  {
    "name": "slice",
    "category": "Slicing & Comprehensions",
    "syntax": "slice list from a to b [step s]",
    "description": "Creates a new list or string from inclusive 1-based bounds.",
    "example": "nums = range(1, 10)\nprint(slice nums from 2 to 8 step 2)",
    "result": "[2, 4, 6, 8]"
  },
  {
    "name": "step",
    "category": "Slicing & Comprehensions",
    "syntax": "slice list from 1 to 9 step 2",
    "description": "Sets how far to jump between items in a slice keyword.",
    "example": "print(slice range(1, 9) from 1 to 9 step 3)",
    "result": "[1, 4, 7]"
  },
  {
    "name": "take first",
    "category": "Slicing & Comprehensions",
    "syntax": "take first n of list",
    "description": "Returns a new list or string with the first n items.",
    "example": "print(take first 3 of [10, 20, 30, 40])",
    "result": "[10, 20, 30]"
  },
  {
    "name": "take last",
    "category": "Slicing & Comprehensions",
    "syntax": "take last n of list",
    "description": "Returns a new list or string with the last n items.",
    "example": "print(take last 2 of [10, 20, 30, 40])",
    "result": "[30, 40]"
  },
  {
    "name": "skip first",
    "category": "Slicing & Comprehensions",
    "syntax": "skip first n of list",
    "description": "Returns a new list or string without its first n items.",
    "example": "print(skip first 2 of [10, 20, 30, 40])",
    "result": "[30, 40]"
  },
  {
    "name": "each",
    "category": "Slicing & Comprehensions",
    "syntax": "each x in list [where cond] [give expr]",
    "description": "Builds a new list by filtering/transforming items, or loops with for each.",
    "example": "print(each x in range(1, 5) give x * x)",
    "result": "[1, 4, 9, 16, 25]"
  },
  {
    "name": "where",
    "category": "Slicing & Comprehensions",
    "syntax": "each x in list where cond",
    "description": "Filters items inside each, any, and all expressions.",
    "example": "print(each x in [1, 2, 3, 4, 5] where x > 2)",
    "result": "[3, 4, 5]"
  },
  {
    "name": "give",
    "category": "Slicing & Comprehensions",
    "syntax": "each x in list give expr",
    "description": "Transforms each kept item into the output value of a comprehension.",
    "example": "a = [1, 2, 3]\nb = [10, 20, 30]\nprint(each x in a, y in b give x + y)",
    "result": "[11, 22, 33]"
  },
  {
    "name": "flatten",
    "category": "Problem-Solving",
    "syntax": "flatten grid",
    "description": "Flattens a nested list by one level into a single list.",
    "example": "print(flatten [[1, 2], [3, 4]])",
    "result": "[1, 2, 3, 4]"
  },
  {
    "name": "transpose",
    "category": "Problem-Solving",
    "syntax": "transpose grid",
    "description": "Swaps rows and columns of a 2D list (errors if row lengths differ).",
    "example": "print(transpose [[1, 2], [3, 4]])",
    "result": "[[1, 3], [2, 4]]"
  },
  {
    "name": "column",
    "category": "Problem-Solving",
    "syntax": "column i of grid",
    "description": "Extracts the 1-based column i from a 2D list as a new list.",
    "example": "grid = [[1, 2], [3, 4]]\nprint(column 2 of grid)",
    "result": "[2, 4]"
  },
  {
    "name": "unique",
    "category": "Problem-Solving",
    "syntax": "unique list",
    "description": "Returns a new list with duplicate values removed in order.",
    "example": "print(unique [1, 2, 1, 3, 2])",
    "result": "[1, 2, 3]"
  },
  {
    "name": "join",
    "category": "Problem-Solving",
    "syntax": "join list with \", \"",
    "description": "Joins list items into one string using a separator.",
    "example": "print(join [1, 2, 3] with \", \")",
    "result": "1, 2, 3"
  },
  {
    "name": "split",
    "category": "Problem-Solving",
    "syntax": "split text by \" \"",
    "description": "Splits a string into a list of parts at each separator.",
    "example": "print(split \"a,b,c\" by \",\")",
    "result": "[\"a\", \"b\", \"c\"]"
  },
  {
    "name": "zip",
    "category": "Problem-Solving",
    "syntax": "zip listA and listB",
    "description": "Pairs items from two lists together as a list of 2-item lists.",
    "example": "print(zip [1, 2] and [\"a\", \"b\"])",
    "result": "[[1, \"a\"], [2, \"b\"]]"
  },
  {
    "name": "any",
    "category": "Problem-Solving",
    "syntax": "any x in list where cond",
    "description": "Returns 1 if at least one item satisfies the condition, else 0.",
    "example": "print(any x in [1, 3, 8] where x > 5)",
    "result": "1"
  },
  {
    "name": "is even",
    "category": "Problem-Solving",
    "syntax": "x is even / x is not even",
    "description": "Returns 1 if integer x is divisible by 2, else 0.",
    "example": "print(4 is even, 5 is even)",
    "result": "1 0"
  },
  {
    "name": "is odd",
    "category": "Problem-Solving",
    "syntax": "x is odd / x is not odd",
    "description": "Returns 1 if integer x leaves remainder 1 when divided by 2, else 0.",
    "example": "print(5 is odd, 4 is odd)",
    "result": "1 0"
  },
  {
    "name": "is prime",
    "category": "Problem-Solving",
    "syntax": "x is prime / x is not prime",
    "description": "Returns 1 if integer x is a prime number, else 0.",
    "example": "print(7 is prime, 9 is not prime)",
    "result": "1 1"
  },
  {
    "name": "between",
    "category": "Problem-Solving",
    "syntax": "x between low and high",
    "description": "Returns 1 if x is within low..high (both ends included), else 0.",
    "example": "print(5 between 1 and 10, 12 between 1 and 10)",
    "result": "1 0"
  },
  {
    "name": "gcd of",
    "category": "Problem-Solving",
    "syntax": "gcd of a and b",
    "description": "Computes the greatest common divisor of two integers.",
    "example": "print(gcd of 12 and 18)",
    "result": "6"
  },
  {
    "name": "factorial of",
    "category": "Problem-Solving",
    "syntax": "factorial of n",
    "description": "Computes n! for a non-negative integer n.",
    "example": "print(factorial of 5)",
    "result": "120"
  },
  {
    "name": "digits of",
    "category": "Problem-Solving",
    "syntax": "digits of n",
    "description": "Splits an integer into a list of its individual digit integers.",
    "example": "print(digits of 1234)",
    "result": "[1, 2, 3, 4]"
  },
  {
    "name": "and",
    "category": "Logic & Comparisons",
    "syntax": "a and b",
    "description": "Returns 1 if both are true (skips right side if left is false).",
    "example": "print(5 and 3, 0 and 9)",
    "result": "1 0"
  },
  {
    "name": "or",
    "category": "Logic & Comparisons",
    "syntax": "a or b",
    "description": "Returns 1 if either is true (skips right side if left is true).",
    "example": "print(0 or 7, 0 or 0)",
    "result": "1 0"
  },
  {
    "name": "not",
    "category": "Logic & Comparisons",
    "syntax": "not a",
    "description": "Inverts truth value: returns 1 for false, 0 for true.",
    "example": "print(not 0, not 5)",
    "result": "1 0"
  },
  {
    "name": "xor",
    "category": "Logic & Comparisons",
    "syntax": "a xor b",
    "description": "Returns 1 if exactly one side is true, else 0.",
    "example": "print(1 xor 0, 1 xor 1)",
    "result": "1 0"
  },
  {
    "name": "nand",
    "category": "Logic & Comparisons",
    "syntax": "a nand b",
    "description": "Opposite of and: returns 0 only if both sides are true.",
    "example": "print(1 nand 1, 1 nand 0)",
    "result": "0 1"
  },
  {
    "name": "nor",
    "category": "Logic & Comparisons",
    "syntax": "a nor b",
    "description": "Opposite of or: returns 1 only if both sides are false.",
    "example": "print(0 nor 0, 0 nor 5)",
    "result": "1 0"
  },
  {
    "name": "xnor",
    "category": "Logic & Comparisons",
    "syntax": "a xnor b",
    "description": "Returns 1 if both sides have the same truth value, else 0.",
    "example": "print(2 xnor 9, 0 xnor 5)",
    "result": "1 0"
  },
  {
    "name": "is",
    "category": "Logic & Comparisons",
    "syntax": "a is b",
    "description": "True only if both have the same type and value (same list object).",
    "example": "print(1 == 1.0, 1 is 1.0)",
    "result": "1 0"
  },
  {
    "name": "is not",
    "category": "Logic & Comparisons",
    "syntax": "a is not b",
    "description": "Opposite of is: true if type, value, or list identity differs.",
    "example": "a = [1, 2]\nb = a[:]\nprint(a is not b)",
    "result": "1"
  },
  {
    "name": "in",
    "category": "Logic & Comparisons",
    "syntax": "x in list",
    "description": "Checks membership in a list or substring in a string (returns 1/0).",
    "example": "print(2 in [1, 2, 3], \"io\" in \"Arios\")",
    "result": "1 1"
  },
  {
    "name": "not in",
    "category": "Logic & Comparisons",
    "syntax": "x not in list",
    "description": "Returns 1 if x is absent from a list or string, else 0.",
    "example": "print(9 not in [1, 2, 3])",
    "result": "1"
  }
];
