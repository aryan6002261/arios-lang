import {
  ALL_KEYWORD_WORDS,
  BUILTIN_SHORTCUT_NAMES,
  CORE_KEYWORD_WORDS,
  ESCAPABLE_KEYWORDS,
  isWordReserved,
  NON_RESERVED_OPERATOR_WORDS,
  OPTIONAL_GROUP_SET,
  OPTIONAL_WORD_GROUPS,
  RESERVED_KEYWORDS,
} from "../shared/keywordRegistry.js";
import { LanguageError } from "./errors.js";
import type { TokenType } from "./types.js";

export {
  ALL_KEYWORD_WORDS,
  BUILTIN_SHORTCUT_NAMES,
  CORE_KEYWORD_WORDS,
  ESCAPABLE_KEYWORDS,
  isWordReserved,
  NON_RESERVED_OPERATOR_WORDS,
  OPTIONAL_GROUP_SET,
  OPTIONAL_WORD_GROUPS,
  RESERVED_KEYWORDS,
};

export const CAMEL_CASE_RE = /^[a-z][a-zA-Z0-9]*$/;

export function validateCamelCase(
  name: string,
  lineNumber: number,
  kind = "name",
  activeGroups?: ReadonlySet<string>,
): void {
  if (isWordReserved(name, activeGroups)) {
    throw new LanguageError(
      `'${name}' is a keyword and can't be used as a ${kind}.`,
      lineNumber,
      "Lexer",
    );
  }
  if (name.length === 0) {
    throw new LanguageError(`Empty ${kind}. Names must start with a lowercase letter.`, lineNumber, "Lexer");
  }
  if (name[0] >= "0" && name[0] <= "9") {
    throw new LanguageError(
      `Invalid ${kind} '${name}': names can't start with a number.`,
      lineNumber,
      "Lexer",
    );
  }
  if (name.includes("_")) {
    const camel = name
      .split("_")
      .filter(Boolean)
      .map((seg, idx) => (idx === 0 ? seg.toLowerCase() : seg[0].toUpperCase() + seg.slice(1).toLowerCase()))
      .join("");
    const suggestion = camel && /^[a-z][a-zA-Z0-9]*$/.test(camel) ? camel : "myName";
    throw new LanguageError(
      `Invalid ${kind} '${name}': names can't contain _, try camelCase: ${suggestion}`,
      lineNumber,
      "Lexer",
    );
  }
  if (/[^a-zA-Z0-9]/.test(name)) {
    throw new LanguageError(
      `Invalid ${kind} '${name}': names can only contain letters and digits (no special characters).`,
      lineNumber,
      "Lexer",
    );
  }
  if (!(name[0] >= "a" && name[0] <= "z")) {
    throw new LanguageError(
      `Invalid ${kind} '${name}': names must start with a lowercase letter (camelCase).`,
      lineNumber,
      "Lexer",
    );
  }
}

export function validateTypeName(name: string, lineNumber: number, kind = "class name"): void {
  if (isWordReserved(name)) {
    throw new LanguageError(`'${name}' is a keyword and can't be used as a ${kind}.`, lineNumber, "Lexer");
  }
  if (!/^[A-Z][a-zA-Z0-9]*$/.test(name)) {
    throw new LanguageError(
      `Invalid ${kind} '${name}': class and trait names must start with a capital letter, followed by letters and digits only.`,
      lineNumber,
      "Lexer",
    );
  }
}

export interface KeywordSpec {
  type: TokenType;
  value: string | boolean;
  raw?: string;
}

// Core lexer token mappings; full reserved-keyword enforcement comes from RESERVED_KEYWORDS (single registry).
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

// Note: Do NOT reserve class, object, self, this, extends, or super (reserved for future OOP).
export const UNSUPPORTED_KEYWORDS = new Set<string>(["def"]);

export const THREE_CHAR_TOKENS: Record<string, TokenType> = {
  "...": "ELLIPSIS",
  "//=": "COMPOUND_ASSIGN",
  "**=": "COMPOUND_ASSIGN",
  "&&=": "COMPOUND_ASSIGN",
  "||=": "COMPOUND_ASSIGN",
  "<<=": "COMPOUND_ASSIGN",
  ">>=": "COMPOUND_ASSIGN",
};

export const TWO_CHAR_TOKENS: Record<string, TokenType> = {
  "=>": "FAT_ARROW",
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
  ".": "DOT",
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
