import { LanguageError } from "./errors.js";
import type { TokenType } from "./types.js";

export const CAMEL_CASE_RE = /^[a-z][a-zA-Z0-9]*$/;

export function validateCamelCase(name: string, lineNumber: number): void {
  if (CAMEL_CASE_RE.test(name)) return;
  if (name.includes("_")) {
    throw new LanguageError(
      `Invalid name '${name}': underscores aren't allowed. Use camelCase (start lowercase, letters/digits only).`,
      lineNumber,
      "Lexer",
    );
  }
  throw new LanguageError(
    `Invalid name '${name}': names must be camelCase (start with a lowercase letter, then letters or digits only).`,
    lineNumber,
    "Lexer",
  );
}

export interface KeywordSpec {
  type: TokenType;
  value: string | boolean;
  raw?: string;
}

// Always-reserved keywords (all other English-like keywords are contextual)
export const KEYWORDS: Record<string, KeywordSpec> = {
  True: { type: "BOOL", value: true, raw: "True" },
  False: { type: "BOOL", value: false, raw: "False" },
  return: { type: "RETURN", value: "return" },
  if: { type: "IF", value: "if" },
  else: { type: "ELSE", value: "else" },
  then: { type: "THEN", value: "then" },
  while: { type: "WHILE", value: "while" },
  for: { type: "FOR", value: "for" },
  do: { type: "DO", value: "do" },
  stop: { type: "STOP", value: "stop" },
  skip: { type: "SKIP", value: "skip" },
  put: { type: "PUT", value: "put" },
  get: { type: "GET", value: "get" },
  in: { type: "IN", value: "in" },
  import: { type: "IMPORT", value: "import" },
  delete: { type: "DELETE", value: "delete" },
  try: { type: "TRY", value: "try" },
  fail: { type: "FAIL", value: "fail" },
  error: { type: "ERROR_KW", value: "error" },
  and: { type: "AND", value: "and" },
  or: { type: "OR", value: "or" },
  not: { type: "NOT", value: "not" },
  xor: { type: "XOR", value: "xor" },
  nand: { type: "NAND", value: "nand" },
  nor: { type: "NOR", value: "nor" },
  xnor: { type: "XNOR", value: "xnor" },
  is: { type: "IS", value: "is" },
};

export const UNSUPPORTED_KEYWORDS = new Set<string>(["def", "class"]);

// Keywords that can be escaped with a backslash (e.g. \union, \for, \else)
// inside put, get, and strings so they are printed as literal text.
// Note: single-letter "n" is intentionally omitted so \n stays a newline.
export const ESCAPABLE_KEYWORDS = new Set<string>([
  ...Object.keys(KEYWORDS),
  "from", "to", "until", "add", "remove", "replace", "swap", "find", "count",
  "clear", "first", "last", "empty", "slice", "step", "take", "each", "where",
  "give", "flatten", "transpose", "column", "unique", "join", "split", "zip",
  "any", "all", "even", "odd", "prime", "between", "gcd", "factorial", "digits",
  "of", "at", "with", "by", "as", "length", "sum", "average", "smallest",
  "largest", "absolute", "value", "sort", "sorted", "reverse", "reversed",
  "numbers", "random", "integer", "decimal", "text", "truth", "number", "round",
  "places", "place", "square", "root", "squared", "new", "set", "list",
  "dictionary", "union", "intersection", "difference", "symmetric", "subset",
  "superset", "disjoint", "keys", "values", "pairs", "otherwise", "merge",
  "u",
]);

export const THREE_CHAR_TOKENS: Record<string, TokenType> = {
  "//=": "COMPOUND_ASSIGN",
  "**=": "COMPOUND_ASSIGN",
  "&&=": "COMPOUND_ASSIGN",
  "||=": "COMPOUND_ASSIGN",
  "<<=": "COMPOUND_ASSIGN",
  ">>=": "COMPOUND_ASSIGN",
};

export const TWO_CHAR_TOKENS: Record<string, TokenType> = {
  "//": "SLASH_SLASH",
  "**": "STAR_STAR",
  "++": "PLUS_PLUS",
  "--": "MINUS_MINUS",
  "&&": "AMP_AMP",
  "||": "PIPE_PIPE",
  "<<": "LSHIFT",
  ">>": "RSHIFT",
  "==": "EQ",
  "!=": "NEQ",
  "<=": "LTE",
  ">=": "GTE",
  "+=": "COMPOUND_ASSIGN",
  "-=": "COMPOUND_ASSIGN",
  "*=": "COMPOUND_ASSIGN",
  "/=": "COMPOUND_ASSIGN",
  "%=": "COMPOUND_ASSIGN",
  "^=": "COMPOUND_ASSIGN",
};

export const SINGLE_CHAR_TOKENS: Record<string, TokenType> = {
  "+": "PLUS",
  "-": "MINUS",
  "*": "STAR",
  "/": "SLASH",
  "%": "PERCENT",
  "^": "CARET",
  "<": "LT",
  ">": "GT",
  "=": "EQUALS",
  "@": "AT",
  "#": "HASH",
  "(": "LPAREN",
  ")": "RPAREN",
  "{": "LBRACE",
  "}": "RBRACE",
  "[": "LBRACKET",
  "]": "RBRACKET",
  ",": "COMMA",
  ":": "COLON",
  ";": "SEMICOLON",
};

export const COMPOUND_TO_OP: Record<string, string> = {
  "+=": "+",
  "-=": "-",
  "*=": "*",
  "/=": "/",
  "//=": "//",
  "%=": "%",
  "**=": "**",
  "&&=": "&&",
  "||=": "||",
  "^=": "^",
  "<<=": "<<",
  ">>=": ">>",
};
