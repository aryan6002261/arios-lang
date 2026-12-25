export const EXAMPLES: Record<string, string> = {
  v20BackticksDemo: `<-- Backtick text filling with nested brackets, escapes, hooks, and raise -->
names = ["Asha", "Leo"]
score = 1_250
msg = \`Winner: [names[1]] with [score] points!\`
put [msg]
put [\`Literal \\[brackets\\] and \\\`backtick\\\`\`]
put ["Plain [score] stays plain"]
class Badge has owner, pts ; when printed() = \`[my owner]: [my pts] pts\`
put [new Badge("Asha", score)]`,

  v20UnderscoresDemo: `<-- Digit separators and the _ ignore slot -->
population = 1_500_000
piShort = 3.141_592
put Pop: [population], Pi: [piShort]
alpha, _ = 10, 20
[_, middle, _] = [4, 5, 6]
put First: [alpha], Middle: [middle]
ticks = 0
for each _ in [[1, 2, 3, 4]] do ticks++
put Ticks counted: [ticks]`,

  v20OneLineClassDemo: `<-- One-line classes and traits without braces -->
class Student has name, grade ; when printed() = \`[my name] ([my grade])\`
class Point has x, y ; when added to(o) = new Point(my x + o.x, my y + o.y) ; when printed() = \`([my x], [my y])\`
trait Swim swim() = put [my name] swims
class Duck can Swim has name ; when created(name) = my name = name
put [new Student("Maya", "A")]
put [(new Point(1, 2)) + (new Point(3, 5))]
ask [new Duck("Daffy")] to swim`,

  bankAccountDemo: `<-- Bank Account with hidden balance and validation -->
class BankAccount {
    has owner
    hidden has balance = 0
    when created(owner, start = 0) {
        my owner = owner
        my balance = start
    }
    deposit(amount) = {
        if amount <= 0 then raise "Deposit must be positive"
        my balance += amount
    }
    withdraw(amount) = {
        if amount > my balance then raise "Insufficient funds"
        my balance -= amount
    }
    checkBalance() = my balance
    when printed() = "Account(" + my owner + ": $" + (my balance as text) + ")"
}
acct = new BankAccount("Asha", 100)
ask [acct] to deposit(50)
ask [acct] to withdraw(30)
put [acct]
put Balance: [ask [acct] for checkBalance()]`,

  shapesAbstractDemo: `<-- Abstract Shape with must have area() and sort by area -->
class Shape {
    must have area()
    when compared to(other) = ask [my] for area() - ask [other] for area()
}
class Circle is a Shape {
    has radius
    when created(r) { my radius = r }
    area() = pi * my radius * my radius
    when printed() = "Circle(r=" + (my radius as text) + ")"
}
class Rectangle is a Shape {
    has w, h
    when created(w, h) {
        my w = w
        my h = h
    }
    area() = my w * my h
    when printed() = "Rect(" + (my w as text) + "x" + (my h as text) + ")"
}
shapes = [new Circle(3), new Rectangle(2, 4), new Rectangle(5, 5)]
sort [shapes]
for each s in [shapes] do put [s] -> area [round [ask [s] for area()] to 2 places]`,

  animalsTraitsDemo: `<-- Inheritance, traits, conflict override, and 'can' check -->
trait Swim {
    travel() = put [my name] swims
}
trait Fly {
    travel() = put [my name] flies
}
class Bird {
    has name
    when created(name) { my name = name }
}
class Duck is a Bird and can Swim and Fly {
    when created(name) { parent created(name) }
    travel() = {
        Swim travel()
        Fly travel()
    }
}
d = new Duck("Donald")
ask [d] to travel
put Is Bird: [d is a Bird]
put Can Swim: [d can Swim]`,

  vector2dDemo: `<-- 2D Vector with +, -, ==, and custom printing hooks -->
class Vector {
    has x, y
    when created(x, y) {
        my x = x
        my y = y
    }
    when added to(other) = new Vector(my x + other.x, my y + other.y)
    when subtracted by(other) = new Vector(my x - other.x, my y - other.y)
    when equals(other) = my x == other.x and my y == other.y
    when printed() = "(" + (my x as text) + ", " + (my y as text) + ")"
}
a = new Vector(2, 3)
b = new Vector(4, 1)
put a + b = [a + b]
put b - a = [b - a]
put same? [(new Vector(6, 4)) == (a + b)]`,

  safeStackDemo: `<-- SafeStack extending built-in stack (use dsa) -->
use dsa
class SafeStack is a stack {
    has limit = 3
    pushSafe(entry) = {
        if length of [my] >= my limit then raise "Stack is full"
        parent push(entry)
    }
    popSafe() = {
        if empty [my] then raise "Stack is empty"
        return parent pop()
    }
}
st = new SafeStack(2)
ask [st] to pushSafe("A")
ask [st] to pushSafe("B")
put Size: [length of [st]]
put Popped: [ask [st] for popSafe()]`,

  sharedCounterDemo: `<-- Shared class fields and shared methods -->
class Ticket {
    shared issued = 0
    has id
    when created() {
        Ticket.issued += 1
        my id = Ticket.issued
    }
    shared reset() = {
        Ticket.issued = 0
    }
}
t1 = new Ticket()
t2 = new Ticket()
put Total tickets: [issued of Ticket]
put Ticket 2 id: [id of [t2]]
ask Ticket to reset
put After reset: [Ticket.issued]`,

  inventoryTableDemo: `<-- List of objects converted to Table and JSON -->
use data, text
class Item {
    has title, qty, price
    when created(title, qty, price) {
        my title = title
        my qty = qty
        my price = price
    }
}
stock = [new Item("Pen", 12, 1.5), new Item("Book", 5, 8.0), new Item("Pad", 9, 3.0)]
tbl = table from [stock]
show [tbl] as table
put JSON: [stock[1] as json]`,

  bankAccountTestsDemo: `<-- Unit test suite for OOP BankAccount -->
use test
class BankAccount {
    has owner
    hidden has balance = 0
    when created(owner, start = 0) {
        my owner = owner
        my balance = start
    }
    deposit(n) = my balance += n
    getBalance() = my balance
}
setup {
    acct = new BankAccount("Sam", 50)
}
test "deposits increase balance" do {
    ask [acct] to deposit(25)
    expect [acct.getBalance()] to equal 75
}
test "type check passes" do {
    expect [acct] to be a BankAccount
}
test "hidden balance cannot be read outside" do {
    expect [acct.balance] to fail with "hidden"
}
run tests`,

  bouncingBallDemo: `use graphics
new canvas 360 by 200
ballX = 40
ballY = 100
dx = 12
dy = 9
ticks = 0
every 0.05 seconds do {
    fill canvas with "#0f172a"
    draw circle at ballX, ballY radius 16 colored "#38bdf8" filled
    draw text "Arios Bounce!" at 16, 24 size 16 colored "#f8fafc"
    ballX += dx
    ballY += dy
    if ballX < 20 or ballX > 340 then dx = -dx
    if ballY < 20 or ballY > 180 then dy = -dy
    ticks++
} until ticks >= 15
put Bounce demo complete!`,

  pianoDemo: `use sound, forms
add label "Click a key to play a note!"
add button "C4" do play note "C4" for 0.4 seconds
add button "D4" do play note "D4" for 0.4 seconds
add button "E4" do play note "E4" for 0.4 seconds
add button "G4" do play note "G4" for 0.4 seconds
add button "Chord" do play notes [["C4", "E4", "G4"]] at tempo 140
add button "Quit" do exit`,

  formCalcDemo: `use forms
add textbox "A" as [numA]
add textbox "B" as [numB]
add dropdown "Op" with [["+", "-", "*", "/"]] as [op]
add button "Calculate" do {
    aVal = numA as decimal
    bVal = numB as decimal
    choose [op] {
        when "+" then put [aVal] + [bVal] = [aVal + bVal]
        when "-" then put [aVal] - [bVal] = [aVal - bVal]
        when "*" then put [aVal] * [bVal] = [aVal * bVal]
        when "/" then put [aVal] / [bVal] = [aVal / bVal]
    }
}
add button "Done" do exit`,

  v17BenchLoop: `<-- Compiled loop benchmark: add 100,000 numbers (raise to 5000000 to stress-test!) -->
acc = 0
for i from 1 to 100000 do {
    acc += i
    i++
}
put Sum: [acc]`,

  v17BenchFib: `<-- Compiled recursive Fibonacci benchmark: fib(22) -->
fib(k) = {
    if k <= 1 then return k
    return fib(k - 1) + fib(k - 2)
}
put fib(22): [fib(22)]`,

  unitTestDemo: `use test
addNums(a, b) = a + b
divide(a, b) = a / b

setup {
    startVal = 10
}

test "adds numbers" do {
    expect [addNums(2, 3)] to equal 5
    assert startVal == 10 message "setup should set startVal"
}

test "catches divide by zero" do {
    expect [divide(10, 0)] to fail with "zero"
}

test "close and contain" do {
    expect [3.1415] to be close to 3.14 within 0.01
    expect [[1, 2, 3]] to contain 2
}

run tests`,

  todoStorageDemo: `use storage
todos = ["Learn Arios", "Build a project"]
save [todos] as "myTodos"
if saved "myTodos" exists then {
    loaded = load "myTodos"
    put Loaded todos: [loaded]
}
put Saved keys: [list saved]`,

  v16ToolsDemo: `profile {
    acc = 0
    for i from 1 to 20 do {
        acc += i
        i++
    }
}
put profiled acc: [acc]
export acc`,

  graphShortestPathDemo: `use dsa
g = new graph
connect "A" to "B" in [g] with weight 4
connect "A" to "C" in [g] with weight 2
connect "C" to "B" in [g] with weight 1
connect "B" to "D" in [g] with weight 5
connect "C" to "D" in [g] with weight 8
put BFS: [order of [g] from "A" by breadth first]
put DFS: [order of [g] from "A" by depth first]
put Shortest path: [shortest path from "A" to "D" in [g]]
put Distance: [distance from "A" to "D" in [g]]
put MST: [minimum spanning tree of [g]]`,

  bracketCheckerDemo: `use dsa
isBalanced(expr) = {
    st = new stack
    matchMap = {")": "(", "]": "[", "}": "{"}
    for each ch in [expr] do {
        if ch in ["(", "[", "{"] then {
            push [ch] onto [st]
        } else if ch in [matchMap] then {
            if empty [st] then return 0
            opened = pop from [st]
            if opened != matchMap[ch] then return 0
        }
    }
    return empty [st]
}
print(isBalanced("({[]})"), isBalanced("([)]"), isBalanced("((a+b))"))`,

  v15MathDemo: `use math
put 30! exact: [factorial of 30]
put sin 90 deg: [round [sin of 90 degrees] to 2 places], e: [round [e] to 3 places]
put cube root 27: [root 3 of 27], power: [power 2 to 8]
nums = [2, 4, 4, 4, 5, 5, 7, 9]
put mean: [mean of [nums]], mode: [mode of [nums]], stddev: [round [standard deviation of [nums]] to 2 places]
put fit: [linear fit of [[1, 2, 3]] and [[2, 4, 6]]]
put primes <= 20: [primes up to 20], factors 60: [prime factors of 60]
a = [[1, 2], [3, 4]]
b = [[5, 6], [7, 8]]
put matmul: [matrix multiply [a] by [b]], det: [determinant of [a]]
put inv: [inverse of [a]]`,

  v15TextDemo: `use text
sample = "Order #102 and #205 placed on 2026-12-20"
print(matches "#[0-9]+" in [sample])
print(find all matches of "#[0-9]+" in [sample])
print(replace pattern "#[0-9]+" with "#XXX" in [sample])
obj = parse json "{\\"city\\": \\"Delhi\\", \\"temp\\": 24}"
print(obj["city"], [obj] as json)
startDay = date of "2026-12-20"
laterDay = add 5 days to [startDay]
print(laterDay, days between [startDay] and [laterDay], format [laterDay] as "day/month/year")`,

  v15DsaDemo: `use dsa
q = new queue
enqueue "first" into [q]
enqueue "second" into [q]
print(front of [q], dequeue from [q], length of [q])
h = new min heap
add "low" with priority 10 to [h]
add "urgent" with priority 1 to [h]
print(take smallest from [h])
t = new tree
add 5 to [t]; add 2 to [t]; add 8 to [t]
print(inorder of [t], search 8 in [t], height of [t])
tr = new trie
add "cat" to [tr]; add "car" to [tr]; add "dog" to [tr]
print([tr] has "cat", [tr] has prefix "ca", words with prefix "ca" in [tr])
uf = new groups of 5
join 1 and 2 in [uf]; join 2 and 3 in [uf]
print(1 and 3 same group in [uf], group count of [uf])
cached fib(k) = {
    if k <= 1 then return k
    return fib(k - 1) + fib(k - 2)
}
print(fib(25))
print(binary search for 7 in [[1, 3, 5, 7, 9]], longest common subsequence of "abcde" and "ace")`,

  csvChartsDemo: `use data, charts
t = load sample "grades"
show [t] as table
summary = group [t] by "city" giving average of "score"
show [summary] as table
cityNames = column "city" of [summary]
cityScores = column "average_score" of [summary]
chartData = dictionary of [zip [cityNames] and [cityScores]]
show [chartData] as bar graph titled "Average Score by City" x label "City" y label "Score" colored "#38bdf8"`,

  v14TablesDemo: `use data
t = load sample "cities"
add column "bigCity" to [t] as population >= 10000
print(columns of [t], size of [t])
show [head of [t] 3] as table
show [describe [t]] as table
warm = rows of [t] where temp >= 30
print(column "city" of [warm])
sort [t] by "population" descending
print(column "city" of [t])
clean = table with columns "id", "val"
add row [[1, nothing]] to [clean]
add row [[2, 42]] to [clean]
print(missing in [clean])
show [fill missing in [clean] with 0] as table`,

  v14ChartsDemo: `use charts
show {"Math": 40, "Science": 35, "Art": 25} as piechart titled "Study Split"
show [[1, 2, 2, 3, 4, 4, 4, 5, 6]] as histogram with 4 bins titled "Scores Distribution" colored "#10b981"
show [[1, 2, 3, 4, 5]] and [[2, 4, 3, 7, 8]] as line graph titled "Weekly Progress" x label "Week" y label "Points"
show [[1, 2, 3, 4, 5]] and [[3, 1, 5, 4, 6]] as scatter plot titled "Study vs Score" colored "#f59e0b"
show [[10, 12, 15, 18, 22, 28, 35]] as box plot titled "Spread"
show [[[1, 2, 3], [4, 5, 6], [2, 8, 4]]] as heatmap titled "Grid Heatmap"`,

  v14LargeChart: `use charts
xs = numbers from 1 to 10000
ys = each x in [xs] give (x % 97)
show [xs] and [ys] as line graph titled "10,000 Point Fast SVG Line" x label "Index" y label "Value" colored "#8b5cf6"`,

  v11Showcase: `nums = [3, 1, 2, 3]
add 4 to [nums] at 1
put after add: [nums]

a = {1, 2, 3}
b = {3, 4}
put union: [a u b]
put intersection: [a n b]
put difference: [a - b]

n = 5
put n squared: [n squared]
put sqrt of 9: [square root of 9], round: [round 3.14159 to 2 places]

ages = {"sam": 15}
add "ria" as 14 to [ages]
put find 14: [find all 14 in [ages]]
put safe lookup: [look up "bob" in [ages] otherwise 0]`,

  setsDemo: `a = {1, 2, 3}
b = {3, 4, 5}
emptySet = new set
put empty: [emptySet], is empty: [empty [emptySet]]
add 4 to [a]
add 2 to [a]
remove 1 from [a]
remove all 99 from [a]
put a=[a], b=[b]
put union: [a u b], intersection: [a n b], diff: [a - b]
put sym diff: [symmetric difference of [a] and [b]]
put subset: [{3} is subset of [b]], disjoint: [{9} is disjoint from [b]]
put sorted: [sorted [a]], list: [list of [a]], set from list: [set of [[5, 5, 2]]]`,

  dictsDemo: `ages = {"sam": 15, "ria": 14}
add "bob" as 14 to [ages]
replace "bob" in [ages] with 15
put ages: [ages]
put sam: [ages["sam"]], safe: [look up "zoe" in [ages] otherwise 0]
put keys: [keys of [ages]], values: [values of [ages]]
put pairs: [pairs of [ages]]
put find all 15: [find all 15 in [ages]], count 15: [count 15 in [ages]]
extra = {"mia": 16, "sam": 20}
put merged: [merge [ages] with [extra]]
for each k, v in [ages] do put [k] is [v]
scores = {"sam": [10, 20]}
add 30 to [scores["sam"]]
put nested: [scores]`,

  englishBuiltinsDemo: `nums = [4, 1, 9, 2]
put length: [length of [nums]], sum: [sum of [nums]], avg: [average of [nums]]
put min: [smallest of [nums]], max: [largest of [nums]]
put abs: [absolute value of -12]
put sorted copy: [sorted [nums]], reversed copy: [reversed [nums]]
sort [nums]
reverse [nums]
put mutated: [nums]
put numbers: [numbers from 1 to 5]
put dice: [random integer from 1 to 6], dec: [random number from 0 to 1]
put round: [round 3.14159 to 2 places], sqrt: [square root of 16], sq: [5 squared]
x = "42"
put as int: [[x] as integer], as dec: [5 as decimal], as text: [99 as text], as truth: [1 as truth]`,

  englishListsDemo: `nums = [10, 20, 30, 20]
add 40 to [nums]
add 5 to [nums] at 1
put after add: [nums]
remove 20 from [nums]
remove all 20 from [nums]
remove at 1 from [nums]
replace 1 in [nums] with 99
put after edits: [nums]
swap 1 and 2 in [nums]
put swapped: [nums]
put first=[first of [nums]], last=[last of [nums]], empty=[empty [nums]]
put find 40: [find 40 in [nums]], count 40: [count 40 in [nums]]

msg = "banana"
put find all 'a': [find all "a" in [msg]]
replace all "a" with "o" in [msg]
put replaced text: [msg]

board = [[1, 2], [3, 4]]
add 5 to [board[2]]
put grid cell [board[2][3]], board=[board]`,

  slicingCompDemo: `nums = numbers from 1 to 9
put inclusive slice [nums[2:4]], step [nums[1:9:2]]
put slice kw: [slice [nums] from 2 to 6 step 2]
put take first 3: [take first 3 of [nums]]
put take last 3: [take last 3 of [nums]]
put drop first 5: [drop first 5 of [nums]]

put squares: [each x in [numbers from 1 to 5] give x * x]
put evens: [each x in [nums] where x is even]
put doubled big: [each x in [nums] where x > 5 give x * 2]

board = [[1, 2], [3, 4, 5]]
put row sums: [each gRow in [board] give sum of [gRow]]

listA = [1, 2, 3]
listB = [10, 20, 30]
put paired sum: [each a in [listA], b in [listB] give a + b]`,

  problemSolvingDemo: `board = [[1, 2, 3], [4, 5, 6]]
put flatten: [flatten [board]]
put transpose: [transpose [board]]
put column 2: [column 2 of [board]]

put unique: [unique [[1, 2, 1, 3, 2, 4]]]
put joined: [join [[10, 20, 30]] with ", "]
put split: [split "one two three" by " "]
put zip: [zip [[1, 2, 3]] and [["a", "b", "c"]]]

nums = [1, 4, 7, 10]
put any > 8: [any x in [nums] where x > 8]
put all > 0: [all x in [nums] where x > 0]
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

  untilDemo: `get age (1-120): [age] as integer until age >= 1 and age <= 120
put Thanks! Your age is [age].`,

  tryFailDemo: `try {
    n = get enter a divisor: [n] as integer
    put [10 / n]
} fail if error do {
    put something went wrong: [error]
}

try nums = [1, 2]; put [nums[10]] fail if error do put one-line catch: [error]`,

  listsDemo: `nums = [30, 10, 20]
append(nums, 40)
put after append: [nums]
nums[1] = 5
put first=[nums[1]], last=[nums[-1]], len=[length of [nums]]
put slice [nums[2:4]], reversed [nums[::-1]]
sort [nums]; put sorted: [nums]
reverse [nums]; put reversed in place: [nums]
remove 20 from [nums]; put removed 20: [nums]
put sum=[sum of [nums]], avg=[average of [nums]], posOf10=[find 10 in [nums]]
put 10 in nums: [10 in nums], 99 not in nums: [99 not in nums]`,

  stringsDemo: `word = "Arios"
put first=[word[1]], last=[word[-1]], len=[length of [word]]
put slice [word[2:4]], rev=[reversed [word]]
put joined: ["Hi " + word]
put repeat: ["ha" * 3]
put contains 'io': ["io" in word], not 'z': ["z" not in word]
put pos of 'o': [find "o" in [word]]`,

  identityDemo: `a = [1, 2, 3]
b = a         <-- shares the same list! -->
c = a[:]      <-- makes a copy -->
b[1] = 99
put a=[a], b=[b], c=[c]
put a is b: [a is b], a is c: [a is c]
put a == c: [a == c], a is not c: [a is not c]
put 1 == 1.0: [1 == 1.0], 1 is 1.0: [1 is 1.0]`,

  randomDemo: `nums = numbers from 1 to 5
put inclusive range: [nums]
roll = random integer from 1 to 6
temp = random number from 20.0 to 35.0
put dice roll: [roll]
put random decimal: [temp]`,

  repeatLoopDemo: `repCount = 0
for 1 to 6 do repCount++
put repeated [repCount] times!

for 1 to 3 do put Hip hip hooray!

for each fruit in [["apple", "mango", "fig"]] do print(fruit)`,

  addressDemo: `num = 5
address = #num
@address = 10
put num is [num]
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
get your age: [age] as integer
get your score: [score] as decimal
city = input("Your city: ")
put Hello [name]! Age [age], score [score], from [city].
put Next year you will be [age + 1].`,

  loopsV6: `for i from 1 to 5 do put i = [i]; i++
for j, counter from 1 to 10 do j += 2; counter += 3
put multi-counter: j=[j], counter=[counter]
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
swap [x] and [y]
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
plus(a, b) = a + b
meanOf(a, b) = (a + b) / 2
ten() = 10
makeSet() = ({1, 2})
sumResult = plus(2, 3)
nested = plus(double(4), ten())
avg = meanOf(10, 15)
put sum=[sumResult], nested=[nested], avg=[avg], set=[makeSet()]`,

  funcMultiline: `taxRate = 0.1
checkout(price, qty) = {
    subtotal = price * qty
    tax = subtotal * taxRate
    taxRate = 999
    grandTotal = subtotal + tax
    return grandTotal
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

  wordCounter: `<-- Word Counter: split, set of, dictionary, try -->
sample = "apple banana apple cherry banana apple"
tokens = split [lowercase of [sample]] by " "
vocab = set of [tokens]
counts = {}
for each w in [tokens] do {
    try {
        prev = look up [w] in [counts] otherwise 0
        counts[w] = prev + 1
    } fail if error do {
        put problem counting [w]: [error]
    }
}
put unique words: [sorted [vocab]]
show [pairs of [counts]] as table`,

  gradeBook: `<-- Grade Book: dictionary, comprehension, find all -->
marks = {"asha": 92, "ravi": 78, "maya": 92, "leo": 64}
topScore = largest of [values of [marks]]
honors = each student, sc in [marks] where sc >= 80 give student
topStudents = find all [topScore] in [marks]
put honors: [honors]
put top score ([topScore]): [topStudents]
put average: [average of [values of [marks]]]`,

  gridWork: `<-- Grid Work: new grid, transpose, flatten, add at a position -->
board = new grid 2 by 3 filled with 0
board[1] = [1, 2, 3]
board[2] = [4, 5, 6]
show [board] as table
put size: [size of [board]]
put row 2: [row 2 of [board]]
put transposed: [transpose [board]]
flat = flatten [board]
add 99 to [flat] at 1
put flat with 99 at front: [flat]`,

  primesAndSets: `<-- Primes and Sets -->
allNums = numbers from 1 to 20
primeSet = set of [each n in [allNums] where n is prime]
evenSet = set of [each n in [allNums] where n is even]
put primes: [sorted [primeSet]]
put prime and even: [primeSet n evenSet]
put primes without 2: [primeSet - {2}]
put union size: [length of [primeSet u evenSet]]`,

  interactiveAgeLoop: `<-- Interactive Age Loop: get, until, goto retry -->
jump retry
get enter your age (1-120): [age] as integer until age >= 1 and age <= 120
if age < 1 then goto retry
unless age >= 18 then put minor: [age] else put adult: [age]`,

  shuffleAndChoose: `<-- Shuffle and Choose Game -->
cards = ["Ace", "King", "Queen", "Jack"]
shuffle [cards]
picked = random item of [cards]
put deck: [cards]
put you drew: [picked]
choose [picked] when "Ace" then put Jackpot! when "King", "Queen" then put Royal card! else put Good draw!`,

  v12ListsGrids: `<-- New List & Grid Keywords -->
nums = [4, 1, 3, 2, 5]
put sorted desc: [sorted [nums] descending]
put combined: [combine [nums] with [[6, 7]]]
put chunks: [chunk [nums] by 2]
put rotated left: [rotate [nums] by 2], right: [rotate [nums] by -1]
put first > 3: [find first x in [nums] where x > 3]
put product: [product of [nums]], median: [median of [nums]]
put most common: [most common in [[2, 3, 2, 4]]]
put running totals: [running total of [[1, 2, 3, 4]]]`,

  v12Text: `<-- New Text Keywords -->
msg = "  Arios Language  "
put upper: [uppercase of [msg]]
put lower: [lowercase of [msg]]
put trimmed: [trimmed [msg]]
put words: [words of [msg]]
put chars: [characters of "Arios"]
put starts/ends/contains: ["arios" starts with "ar"], ["arios" ends with "os"], ["arios" contains "io"]
put palindrome: ["Racecar" is palindrome]`,

  v12Numbers: `<-- New Number Keywords & Constants -->
put floor/ceil/sign: [floor of 3.9], [ceiling of 3.1], [sign of -7]
put logs: [round [log of 10] to 2 places], [log of 1000 base 10]
put percent: [15 percent of 200]
put checks: [12 is divisible by 4], [5 is positive], [-3 is negative], [4.0 is whole]
put lcm/digits/bin: [lcm of 4 and 6], [sum of digits of 1234], [binary of 13], [from binary "1101"]
put constants: [round [pi] to 4 places], [infinity > 999999]`,

  v12FlowTypes: `<-- Decisions, Loops, Types, nothing & raise -->
repeat 3 times do put clap!
unless 5 < 2 then put math works!
for each fruit at position p in [["apple", "mango"]] do put [p]: [fruit]
put types: [type of 5], [type of 2.5], [type of "hi"], [type of nothing]
try {
    raise "demo error"
} fail if error do {
    put caught: [error]
}`,

  v12OutputTime: `<-- Output, Table, Inline put & Time -->
put without newline: Hello 
put from v12!
show [[["Item", "Qty"], ["Apples", 4], ["Pears", 2]]] as table
put today: [today]
put time: [current time]
wait 0.1 seconds
put done waiting!`,

  functionToolkit: `<-- Function Toolkit: functions as values, closures, defaults, spread, named args, map/filter/reduce -->
makeAdder(stepVal) = x => x + stepVal
addTen = makeAdder(10)
greet(who, greeting = "hi") = greeting + ", " + who
sumAll(...nums) = sum of [nums]
ops = [x => x * 2, addTen]
put type: [type of [addTen]], call: [ops[1](5)], closure: [addTen(7)]
put greet: [greet(who = "Sam", greeting = "yo")]
put spread: [sumAll(...[1, 2, 3, 4])]
nums = [1, 2, 3, 4, 5]
put doubled: [map [x => x * 2] over [nums]]
put big: [filter [nums] using [x => x > 2]]
put reduced: [reduce [nums] using [(acc, x) => acc + x] from 0]`,

  patternCalc: `<-- Pattern-Matching Calculator (extended choose) -->
runOp(expr) = {
    choose [expr] {
        when ["+", a, b] then return a + b
        when ["-", a, b] then return a - b
        when ["*", a, b] then return a * b
        when {"name": nm} then return "hello " + nm
        when x and x is number then return x * x
        else return nothing
    }
}
put add: [runOp(["+", 10, 5])]
put mul: [runOp(["*", 3, 7])]
put dict: [runOp({"name": "Asha"})]
put num: [runOp(6)]`,

  v13ScopeTypes: `<-- Scope, Constants, Typed Variables & Enum -->
constant maxLives = 3
declare age as integer = 18
enum hues is red, green, blue
tally = 0
bump() = {
    global tally
    tally++
    return tally
}
put const: [maxLives], typed: [age] ([type of [age]])
put enum: [red], [green], [blue], [hues]
put global bump: [bump()], tally=[tally]`,

  v13Destructuring: `<-- Destructuring & Multi-Return -->
pairFn() = {
    return 10, 20
}
px, py = pairFn()
headItem, ...rest = [1, 2, 3, 4]
person = {"name": "Ria", "years": 15}
{name, years} = person
put pair: [px], [py]
put rest: [headItem], [rest]
put person: [name] is [years]
for each [a, b] in [[[1, 10], [2, 20]]] do put [a] -> [b]`,

  v13Generators: `<-- Lazy Generators: yield, take N from, next of, for each -->
countdown(start) = {
    cur = start
    while cur >= 1 do {
        yield cur
        cur--
    }
    return nothing
}
g = countdown(5)
put first two: [next of [g]], [next of [g]]
put rest: [take 3 from [g]]
for each val in countdown(3) do put lazy [val]`,

  v13Timers: `<-- Timers: after / every / cancel -->
ticks = 0
t = after 5 seconds do put never
cancel [t]
after 0.02 seconds do put fired once!
every 0.05 seconds do { ticks++; put tick [ticks] } until ticks >= 2`,

  v13RichErrors: `<-- Rich Errors: raise kind, multiple fail branches & finally -->
try {
    raise "item missing" kind "notFound"
} fail if "zero" in error do {
    put zero error
} fail if kind of error is "notFound" do {
    put caught [kind of error]: [error]
} fail if error do {
    put fallback: [error]
} finally {
    put finally always ran!
}`,

  v12GotoJump: `<-- Jump & Goto Example -->
stepNum = 1
jump again
put step [stepNum]
stepNum++
if stepNum <= 3 then goto again
put finished!`,

  importTemplateDemo: `<-- Loads template.ars from the libraries folder -->
import <template>
put Template library loaded!`,

  // --- Failing / Demo Examples ---
  errBareVar: `<-- Fail: variables in keyword phrases need [brackets] -->
nums = [1, 2, 3]
add 4 to nums`,

  errSingleBracketList: `<-- Fail: write [[1, 2, 3]] for a list inside a keyword phrase -->
put [unique [1, 2, 3]]`,

  errSetIndex: `<-- Fail: sets have no positions -->
s = {1, 2, 3}
x = s[1]`,

  errFindOnSet: `<-- Fail: use 'in' instead of 'find' on a set -->
s = {1, 2, 3}
p = find 2 in [s]`,

  errDictSingleFind: `<-- Fail: use 'find all' on a dictionary -->
ages = {"sam": 15}
p = find 15 in [ages]`,

  errZeroIndex: `<-- Fail: counting starts at 1 in Arios -->
nums = [10, 20, 30]
bad = nums[0]`,

  errTransposeDiff: `<-- Fail: transpose rows must have equal length -->
board = [[1, 2], [3]]
bad = transpose [board]`,

  errRemovedFn: `<-- Fail: index() was removed — use find x in [list] -->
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
ticks = 0
while True do ticks++`,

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

  errSwapNonVar: `<-- Fail: swap [a] and [b] only accepts variable names -->
a = 1; b = 2
swap [a + 1] and [b]`,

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

  errKeywordName: `<-- Fail: reserved keywords cannot be used as names -->
count = 5`,

  errNumStartName: `<-- Fail: names cannot start with a number -->
1score = 10`,

  errOldSkipFirst: `<-- Fail: 'skip first' was renamed to 'drop first' -->
x = skip first 2 of [[1, 2, 3]]`,

  errOldValueOf: `<-- Fail: 'value of' was renamed to 'look up' -->
ages = {"sam": 15}
x = value of "sam" in [ages] otherwise 0`,

  errAllAmbiguous: `<-- Fail: specify which form of 'all' you mean -->
x = all [1, 2, 3]`,

  errMixedSort: `<-- Fail: cannot sort mixed numbers and text -->
mixed = [1, "a", 2]
sort [mixed]`,

  errRandomItemEmpty: `<-- Fail: cannot pick random item from empty list -->
x = random item of [[]]`,

  errWaitTooLong: `<-- Fail: wait limit is 60 seconds -->
wait 61 seconds`,

  errUnknownLabel: `<-- Fail: unknown label with did-you-mean hint -->
jump retry
goto retri`,

  errDupLabel: `<-- Fail: duplicate label in the same program -->
jump start
jump start`,

  errJumpIntoBlock: `<-- Fail: cannot jump into another block -->
goto inside
if True then {
    jump inside
}`,

  errJumpCrossFn: `<-- Fail: cannot jump across function boundaries -->
helper() = {
    jump insideFn
    return 1
}
goto insideFn`,

  errReassignConst: `<-- Fail: cannot reassign a constant -->
constant limit = 10
limit = 20`,

  errTypedMismatch: `<-- Fail: wrong type assigned to declared variable -->
declare age as integer = 18
age = "eighteen"`,

  errGlobalTopLevel: `<-- Fail: global cannot be used at top level -->
global x`,

  errMissingDestructKey: `<-- Fail: missing dictionary key during destructuring -->
person = {"name": "Asha"}
{name, city} = person`,

  errGenFinished: `<-- Fail: pulling past the end of a generator -->
oneVal() = {
    yield 1
    return nothing
}
g = oneVal()
a = next of [g]
b = next of [g]`,

  errTimerTooFast: `<-- Fail: every timer interval minimum is 0.05s -->
every 0.01 seconds do put fast`,

  errYieldOutsideFn: `<-- Fail: yield can only be used inside a function -->
yield 5`,

  errRaiseError: `<-- Fail: uncaught raise stops with line number -->
raise "something went wrong"`,

  errGraphicsNeedsUse: `<-- Fail: graphics keyword used without 'use graphics' -->
new canvas 300 by 200`,

  errSoundNeedsUse: `<-- Fail: sound keyword used without 'use sound' -->
play note "C4" for 1 seconds`,

  errFormsNeedsUse: `<-- Fail: forms keyword used without 'use forms' -->
add label "hi"`,

  errBadNote: `<-- Fail: invalid musical note name -->
use sound
play note "H9" for 0.5 seconds`,

  errTestNeedsUse: `<-- Fail: test group keyword used without 'use test' -->
test "oops" do assert 1 == 1`,

  errStorageNeedsUse: `<-- Fail: storage group keyword used without 'use storage' -->
save 5 as "x"`,

  errMissingSaved: `<-- Fail: loading a saved key that does not exist -->
use storage
val = load "doesNotExist"`,

  errAssertFail: `<-- Fail: failing assertion inside run tests -->
use test
assert 1 == 2 message "one is not two"`,

  errMathNeedsUse: `<-- Fail: math group keyword used without 'use math' -->
x = sin of 90 degrees`,

  errTextNeedsUse: `<-- Fail: text group keyword used without 'use text' -->
d = parse json "{}"`,

  errDsaNeedsUse: `<-- Fail: dsa group keyword used without 'use dsa' -->
s = new stack`,

  errSingularMatrix: `<-- Fail: singular matrix has no inverse -->
use math
m = [[1, 2], [2, 4]]
inv = inverse of [m]`,

  errUnsafeRegex: `<-- Fail: nested quantifier regex rejected -->
use text
hit = matches "(a+)+b" in "aaaa"`,

  errEmptyStackPop: `<-- Fail: popping from an empty stack -->
use dsa
s = new stack
x = pop from [s]`,

  errDataNeedsUse: `<-- Fail: data group keyword used without 'use data' -->
t = load sample "cities"`,

  errChartsNeedsUse: `<-- Fail: charts group keyword used without 'use charts' -->
show {"A": 1, "B": 2} as piechart`,

  errUnknownSample: `<-- Fail: unknown built-in sample dataset name -->
use data
t = load sample "mars"`,

  errMissingTableCol: `<-- Fail: selecting a column that does not exist -->
use data
t = load sample "cities"
c = column "missingCol" of [t]`,

  errBadChartData: `<-- Fail: chart expects numeric list data -->
use charts
show "not a list" as histogram`,

  errDivZero: `<-- Fail: divide by zero -->
share(amt, people) = amt / people
amount = share(100, 0)`,

  errRecursion: `<-- Fail: infinite recursion -->
forever(n) = forever(n + 1)
boom = forever(1)`,

  errV20UnclosedBacktick: `<-- Fail: unclosed backtick text -->
msg = \`hello world`,

  errV20BadDigitSep: `<-- Fail: invalid underscore placement in number -->
x = 1__000`,

  errV20ReadIgnore: `<-- Fail: reading the ignore slot '_' -->
put [_]`,

  errV20OneLineEmpty: `<-- Fail: empty one-line class body -->
class Empty`,

  errV20OneLineCont: `<-- Fail: multi-statement body inside a one-line class -->
class Bad has x ; greet() = put hi ; my x = 2`,

  errOopHidden: `<-- Fail: reading a hidden field outside its class -->
class Vault {
    hidden has pin = 1234
}
v = new Vault()
put [v.pin]`,

  errOopAbstractNew: `<-- Fail: creating an instance of an abstract class -->
class Shape {
    must have area()
}
s = new Shape()`,

  errOopMissingMustHave: `<-- Fail: concrete child missing required method -->
class Shape {
    must have area()
}
class BadSquare is a Shape {
    has side = 2
}`,

  errOopBadInherit: `<-- Fail: cannot extend built-in list type -->
class MyList is a list {
    has label = "x"
}`,

  errOopTraitConflict: `<-- Fail: trait conflict without overriding method -->
trait A {
    ping() = put A
}
trait B {
    ping() = put B
}
class Both can A and B {}`,

  errOopUnknownField: `<-- Fail: unknown field typo with did-you-mean hint -->
class Dog {
    has name = "Rex"
}
d = new Dog()
put [d.nme]`,

  errOopMyOutside: `<-- Fail: using 'my' outside a class method -->
put [my name]`,

  errOopClassKeyword: `<-- Fail: 'class' is a reserved core keyword in v19 -->
class = 10`,

  errUndefined: `<-- Fail: unknown variable -->
score = 95
bestScore = highestScore`,
};
