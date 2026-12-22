/**
 * helperPhrases.ts — Single easy-to-edit synonym / phrase dictionary for the Arios Helper Bot.
 * Map any keyword doc `name` to plain-English alternative phrases users might type.
 */

export const HELPER_PHRASES: Record<string, string[]> = {
  // Output & Input
  put: ["print text", "display", "show", "output", "write", "console log", "say"],
  print: ["show value", "display value", "output expression", "console log", "echo"],
  get: ["ask user", "read input", "prompt", "user input", "enter", "scan", "type in"],
  until: ["validate input", "ask again", "retry input", "keep asking", "loop input"],

  // Lists & Strings
  add: ["append", "push", "insert", "end of list", "put in list", "add item", "add key", "add entry"],
  remove: ["delete item", "pop", "drop", "erase item", "take out", "remove element", "remove key"],
  replace: ["update", "change item", "edit item", "modify", "substitute", "swap text", "rename"],
  swap: ["exchange", "switch two", "trade", "flip two"],
  find: ["search", "locate", "index of", "position of", "where is", "look up", "find keys"],
  count: ["how many", "frequency", "occurrences", "tally"],
  clear: ["empty out", "wipe", "reset list", "remove everything"],
  "first of": ["head", "start item", "beginning", "front"],
  "last of": ["tail", "end item", "final item", "back"],
  empty: ["is empty", "no items", "blank", "nothing inside", "zero length"],
  delete: ["unset", "remove variable", "free memory", "destroy variable", "erase variable"],

  // English built-ins
  "length of": ["len", "size", "how long", "number of items", "count items"],
  "sum of": ["total", "add up", "sum numbers"],
  "average of": ["avg", "mean"],
  "smallest of": ["min", "minimum", "lowest"],
  "largest of": ["max", "maximum", "highest", "biggest"],
  "absolute value of": ["abs", "positive", "magnitude", "remove minus"],
  sort: ["order", "arrange", "sort in place", "ascending"],
  sorted: ["sorted copy", "ordered copy", "new sorted list"],
  reverse: ["flip", "backwards", "reverse in place"],
  reversed: ["reversed copy", "backwards copy"],
  "numbers from": ["range", "sequence", "list of numbers"],
  "random integer from": ["randint", "dice", "random int", "random whole number"],
  "random number from": ["random float", "random decimal", "random"],
  as: ["convert", "cast", "parse", "int", "float", "str", "bool", "integer", "decimal", "text", "truth"],
  round: ["round off", "decimal places", "precision"],
  "square root of": ["sqrt", "root"],
  squared: ["power of 2", "multiply by itself", "square"],

  // Sets
  "new set": ["empty set", "create set", "make set", "unique collection"],
  "set of": ["convert to set", "deduplicate", "remove duplicates"],
  "list of": ["convert to list", "set to list", "dict keys to list"],
  "union of": ["combine sets", "merge sets", "either set", "a u b"],
  "intersection of": ["common items", "shared items", "both sets", "a n b"],
  "difference of": ["subtract sets", "only in first", "set minus"],
  "symmetric difference of": ["exclusive items", "not in both", "either but not both"],
  "is subset of": ["contained in", "all in other set", "subset"],
  "is superset of": ["contains all", "superset"],
  "is disjoint from": ["no overlap", "no common items", "nothing in common", "disjoint"],

  // Dictionaries
  "new dictionary": ["empty dict", "hashmap", "object", "map", "key value", "create dictionary"],
  "dictionary of": ["pairs to dict", "build dictionary", "make dict from pairs"],
  "keys of": ["dict keys", "all keys", "list keys"],
  "values of": ["dict values", "all values", "list values"],
  "pairs of": ["entries", "items", "key value pairs"],
  "value of": ["safe lookup", "default value", "get key", "otherwise", "fallback"],
  "merge": ["combine dicts", "combine dictionaries", "update dict", "join dicts"],

  // Slicing & Comprehensions
  slice: ["sublist", "substring", "range of items", "cut"],
  "take first": ["head n", "first n items", "top n"],
  "take last": ["tail n", "last n items", "bottom n"],
  "skip first": ["drop first", "ignore first", "rest after"],
  each: ["map", "filter", "comprehension", "list comprehension", "transform"],
  where: ["filter condition", "only if", "keep matching"],
  give: ["transform", "return item", "map output"],

  // Problem-solving
  flatten: ["unwrap", "one level", "nested list to flat"],
  transpose: ["rotate matrix", "rows to columns", "swap rows columns"],
  column: ["vertical slice", "extract column", "table column"],
  unique: ["dedupe", "distinct", "remove duplicates", "no repeats"],
  join: ["list to string", "combine words", "concatenate list"],
  split: ["string to list", "break text", "tokenize", "separate words"],
  zip: ["pair lists", "combine two lists", "together"],
  any: ["exists", "some", "at least one"],
  all: ["every", "all match"],
  "is even": ["even number", "divisible by 2"],
  "is odd": ["odd number", "not divisible by 2"],
  "is prime": ["prime number", "primality"],
  between: ["in range", "within", "inclusive range check"],
  "gcd of": ["greatest common divisor", "hcf", "highest common factor"],
  "factorial of": ["factorial", "n!", "product 1 to n"],
  "digits of": ["number to digits", "split number", "individual digits"],

  // Flow & Errors
  if: ["condition", "branch", "check", "when", "decision"],
  else: ["otherwise", "fallback branch", "default branch"],
  while: ["repeat while", "loop until", "infinite loop"],
  for: ["loop", "repeat", "iterate", "count loop", "for each"],
  stop: ["break", "exit loop", "quit loop"],
  skip: ["continue", "next iteration", "jump"],
  return: ["send back", "function output", "exit function"],
  try: ["catch", "error handling", "handle error", "safe run", "exception"],
  fail: ["catch block", "on error", "if error happens"],
  error: ["error message", "exception text", "what went wrong"],
  import: ["load library", "include", "module", "external file"],

  // Logic
  and: ["both true", "logical and"],
  or: ["either true", "logical or"],
  not: ["negate", "invert", "opposite"],
  in: ["contains", "membership", "exists in", "has key"],
  "not in": ["missing from", "does not contain", "absent"],
};
