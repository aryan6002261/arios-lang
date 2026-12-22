export const EXAMPLES: Record<string, string> = {
  englishListsDemo: `nums = [10, 20, 30, 20]
add 40 to nums
add 5 to nums at 1
put after add: [nums]
remove 20 from nums
remove all 20 from nums
remove at 1 from nums
replace 1 in nums with 99
put after edits: [nums]
swap 1 and 2 in nums
put swapped: [nums]
put first=[first of nums], last=[last of nums], empty=[empty nums]
put find 40: [find 40 in nums], count 40: [count 40 in nums]

msg = "banana"
put find all 'a': [find all "a" in msg]
replace all "a" with "o" in msg
put replaced text: [msg]

grid = [[1, 2], [3, 4]]
add 5 to grid[2]
put grid cell [grid[2][3]], grid=[grid]`,

  slicingCompDemo: `nums = range(1, 9)
put inclusive slice [nums[2:4]], step [nums[1:9:2]]
put slice kw: [slice nums from 2 to 6 step 2]
put take first 3: [take first 3 of nums]
put take last 3: [take last 3 of nums]
put skip first 5: [skip first 5 of nums]

put squares: [each x in range(1, 5) give x * x]
put evens: [each x in nums where x is even]
put doubled big: [each x in nums where x > 5 give x * 2]

grid = [[1, 2], [3, 4, 5]]
put row sums: [each row in grid give sum(row)]

listA = [1, 2, 3]
listB = [10, 20, 30]
put paired sum: [each a in listA, b in listB give a + b]`,

  problemSolvingDemo: `grid = [[1, 2, 3], [4, 5, 6]]
put flatten: [flatten grid]
put transpose: [transpose grid]
put column 2: [column 2 of grid]

put unique: [unique [1, 2, 1, 3, 2, 4]]
put joined: [join [10, 20, 30] with ", "]
put split: [split "one two three" by " "]
put zip: [zip [1, 2, 3] and ["a", "b", "c"]]

nums = [1, 4, 7, 10]
put any > 8: [any x in nums where x > 8]
put all > 0: [all x in nums where x > 0]
put 4 even: [4 is even], 5 odd: [5 is odd]
put 7 prime: [7 is prime], 9 not prime: [9 is not prime]
put 5 between 1 and 10: [5 between 1 and 10]
put gcd: [gcd of 12 and 18], fact: [factorial of 5], digits: [digits of 1234]`,

  escapesDemo: `put line one\\nline two\\t(indented)
put literal brackets: \\[not math\\]
put semicolon stays\\; second part on same line
put not a comment: \\<-- still visible!
msg = "She said \\"Hi!\\" and it\\'s great\\\\fun"
put [msg]
put "quoted \\"hello\\" with\\nnewline"`,

  multiAssignDemo: `a, b = 10, 20
put before: a=[a], b=[b]
a, b = b, a
put after swap: a=[a], b=[b]

x, y, z = 1, 2, 3
x, y, z = x + y, y + z, x + z
put calculated together: x=[x], y=[y], z=[z]`,

  untilDemo: `int(get age (1-120): [age]) until age >= 1 and age <= 120
put Thanks! Your age is [age].`,

  tryFailDemo: `try {
    n = int(get enter a divisor: [n])
    put [10 / n]
} fail if error do {
    put something went wrong: [error]
}

try nums = [1, 2]; put [nums[10]] fail if error do put one-line catch: [error]`,

  listsDemo: `nums = [30, 10, 20]
append(nums, 40)
put after append: [nums]
nums[1] = 5
put first=[nums[1]], last=[nums[-1]], len=[len(nums)]
put slice [nums[2:4]], reversed [nums[::-1]]
sort(nums); put sorted: [nums]
reverse(nums); put reversed in place: [nums]
remove 20 from nums; put removed 20: [nums]
put sum=[sum(nums)], avg=[avg(nums)], posOf10=[find 10 in nums]
put 10 in nums: [10 in nums], 99 not in nums: [99 not in nums]`,

  stringsDemo: `word = "Arios"
put first=[word[1]], last=[word[-1]], len=[len(word)]
put slice [word[2:4]], rev=[word[::-1]]
put joined: ["Hi " + word]
put repeat: ["ha" * 3]
put contains 'io': ["io" in word], not 'z': ["z" not in word]
put pos of 'o': [find "o" in word]`,

  identityDemo: `a = [1, 2, 3]
b = a         <-- shares the same list! -->
c = a[:]      <-- makes a copy -->
b[1] = 99
put a=[a], b=[b], c=[c]
put a is b: [a is b], a is c: [a is c]
put a == c: [a == c], a is not c: [a is not c]
put 1 == 1.0: [1 == 1.0], 1 is 1.0: [1 is 1.0]`,

  randomDemo: `nums = range(1, 5)
put inclusive range: [nums]
roll = randint(1, 6)
temp = random(20.0, 35.0)
put dice roll: [roll]
put random decimal: [temp]`,

  repeatLoopDemo: `count = 0
for 1 to 6 do count++
put repeated [count] times!

for 1 to 3 do put Hip hip hooray!

for each fruit in ["apple", "mango", "fig"] do print(fruit)`,

  addressDemo: `value = 5
address = #value
@address = 10
put value is [value]
put via address: [@address]

swapAddr(x, y) = {
  temp = @x
  @x = @y
  @y = temp
  return 1
}
a = 1; b = 2
swapAddr(#a, #b)
put swapped: a=[a], b=[b]`,

  outputDemo: `name = "Asha"
age = 19
a = 10
put a
put 5+6
put [a+5]
put [56==56]
put hello [name] your age is [age]
put "quotes stripped; semicolon kept!"
print("from print:", a * 2, "and", name)`,

  inputDemo: `get your name: [name]
int(get your age: [age])
float(get your score: [score])
city = input("Your city: ")
put Hello [name]! Age [age], score [score], from [city].
put Next year you will be [age + 1].`,

  loopsV6: `for i from 1 to 5 do put i = [i]; i++
for j, count from 1 to 10 do j += 2; count += 3
put multi-counter: j=[j], count=[count]
for down from 3 to 1 do put down=[down]; down--
oddSum = 0
for k from 1 to 8 do {
  if k % 2 == 0 then { k++; skip }
  if k > 7 then stop
  oddSum += k
  k++
}
put oddSum = [oddSum]`,

  builtinsDemo: `n1 = int("42"); n2 = int(3.9)
f1 = float("2.5"); s1 = str(123)
b1 = bool(0); b2 = bool("hi")
low = min(9, 2, 7, 4); high = max(9, 2, 7, 4)
pos = abs(-18)
x = 10; y = 20
swap x and y
print("x:", x, "y:", y, "min:", low, "max:", high, "abs:", pos)`,

  shiftsAndShortcuts: `leftShift = 3 << 2
rightShift = 16 >> 2
precCheck = 1 + 2 << 1
n = 10
n += 5; n -= 3; n *= 2; n //= 5; n **= 3; n %= 10
n <<= 2; n >>= 1; n ||= 3; n &&= 14; n ^= 6
half = 10; half /= 4
put n=[n], half=[half]`,

  commentsV6: `<-- This comment
  spans across
  multiple lines! -->
greeting = "hello <-- not a comment -->"
note = "semicolons ; stay ; inside quotes"
put [greeting]
put [note]`,

  logicBitwise: `t = True; f = False
wAnd = 5 and 3; wOr = 0 or 7; wNot = not 0
wXor = 5 xor 0; wNand = 1 nand 1; wNor = 0 nor 0; wXnor = 2 xnor 9
bitAnd = 6 && 3; bitOr = 6 || 3; bitXor = 6 ^ 3
bitPrec = 6 || 3 && 1
put bitAnd=[bitAnd], bitOr=[bitOr], bitXor=[bitXor], bitPrec=[bitPrec]`,

  ifBlocks: `a = 6
if a == 6 then a = 7; put changed to [a]
score = 72
if score >= 90 then grade = "A" else if score >= 70 then grade = "B" else grade = "C"
if a > 10 then {
  label = "big"
} else if a > 5 then {
  label = "medium"
}
else {
  label = "small"
}
put grade=[grade], label=[label]`,

  ifInFunc: `classify(n) = {
  if n < 0 then return "negative"
  if n == 0 then {
      return "zero"
  } else if n % 2 == 0 then {
      return "even"
  } else {
      return "odd"
  }
}
fact(n) = {
  if n <= 1 then return 1
  return n * fact(n - 1)
}
put classify(-3) = [classify(-3)], classify(8) = [classify(8)]
put fact(5) = [fact(5)]`,

  math: `a = 2 + 3 * 4
b = (2 + 3) * 4
c = 10 - 3 - 2
d = 7 / 2
e = 6 / 2
neg = -(3 + 5)
greeting = "Hi, " + "Arios!"
put [greeting] a=[a], b=[b], d=[d]`,

  funcOneline: `double(x) = x * 2
add(a, b) = a + b
average(a, b) = (a + b) / 2
ten() = 10
sumResult = add(2, 3)
nested = add(double(4), ten())
avg = average(10, 15)
put sum=[sumResult], nested=[nested], avg=[avg]`,

  funcMultiline: `taxRate = 0.1
checkout(price, qty) = {
  subtotal = price * qty
  tax = subtotal * taxRate
  taxRate = 999
  total = subtotal + tax
  return total
}
orderTotal = checkout(50, 3)
put orderTotal=[orderTotal], outer taxRate=[taxRate]`,

  basics: `name = "Asha"
age = 19
gpa = 3.85
isStudent = True
hasGraduated = False
studentCopy = name
score = 100
perfect = 100.0
put [name] ([age]), gpa=[gpa]`,

  importTemplateDemo: `<-- Loads libraries/template.ars (requires local server or hosted site) -->
import <template>
put Template library loaded!`,

  // --- Failing / Demo Examples ---
  errZeroIndex: `<-- Fail: counting starts at 1 in Arios -->
nums = [10, 20, 30]
bad = nums[0]`,

  errTransposeDiff: `<-- Fail: transpose rows must have equal length -->
grid = [[1, 2], [3]]
bad = transpose grid`,

  errRemovedFn: `<-- Fail: index() was removed — use find x in list -->
nums = [10, 20, 30]
pos = index(nums, 20)`,

  errUnknownEscape: `<-- Fail: unknown escape sequence -->
msg = "bad \\q escape"`,

  errMultiMismatch: `<-- Fail: mismatched counts in multiple assignment -->
a, b = 1, 2, 3`,

  errFailNoTry: `<-- Fail: 'fail' without a matching 'try' block -->
fail if error do put [error]`,

  errOldFailSyntax: `<-- Fail: old fail (message) syntax was removed -->
try {
    put [10 / 0]
} fail (msg) {
    put [msg]
}`,

  errErrorOutsideFail: `<-- Fail: 'error' can only be used inside a fail block -->
put [error]`,

  errEndless: `<-- Runs forever in a Web Worker — click Stop to halt it! -->
count = 0
while True do count++`,

  errStrAssign: `<-- Fail: strings cannot be changed by index -->
word = "hello"
word[1] = "H"`,

  errSliceZero: `<-- Fail: slice step cannot be zero -->
nums = [1, 2, 3]
bad = nums[::0]`,

  errAvgEmpty: `<-- Fail: avg() cannot run on an empty list -->
emptyList = []
m = avg(emptyList)`,

  errRandArgs: `<-- Fail: randint start cannot exceed end -->
n = randint(10, 5)`,

  errMissingImport: `<-- Fail: library does not exist -->
import <doesNotExist>`,

  errBadConvert: `<-- Fail: cannot convert non-numeric text to int -->
n = int("hello")`,

  errSwapNonVar: `<-- Fail: swap a and b only accepts variable names -->
a = 1; b = 2
swap a + 1 and b`,

  errInvalidAddr: `<-- Fail: invalid memory address -->
x = @9999`,

  errAddrNonVar: `<-- Fail: # can only be used on a variable name -->
p = #(1 + 2)`,

  errNegShift: `<-- Fail: negative shift count -->
x = 8 << -2`,

  errUnclosedComment: `<-- Fail: missing closing comment marker
a = 1
b = 2`,

  errBadName: `<-- Fail: names must be camelCase (no underscores) -->
my_score = 100`,

  errMissingDo: `<-- Fail: missing 'do' in loop -->
a = 1
while a < 5 a++`,

  errMissingThen: `<-- Fail: missing 'then' in if -->
a = 6
if a == 6 a = 7`,

  errAssignInCond: `<-- Fail: '=' instead of '==' -->
a = 6
if a = 6 then a = 7`,

  errDivZero: `<-- Fail: divide by zero -->
share(total, people) = total / people
amount = share(100, 0)`,

  errRecursion: `<-- Fail: infinite recursion -->
forever(n) = forever(n + 1)
boom = forever(1)`,

  errUndefined: `<-- Fail: unknown variable -->
score = 95
bestScore = highestScore`,
};
