import { ALL_OPTIONAL_GROUPS } from "../shared/keywordRegistry.js";
import { BUILTIN_NAMES, REMOVED_BUILTINS } from "./builtins.js";
import { LanguageError } from "./errors.js";
import {
  COMPOUND_TO_OP,
  OPTIONAL_GROUP_SET,
  RESERVED_KEYWORDS,
  UNSUPPORTED_KEYWORDS,
  validateCamelCase,
  validateTypeName,
} from "./keywords.js";
import { tokenize } from "./lexer.js";
import type { ClassMemberAst, HookMap } from "./oopUtils.js";
import type {
  BinaryCheckOp,
  CallArg,
  ChooseBranch,
  ComprehensionBinding,
  ConvertKind,
  DeclaredType,
  DestructureTarget,
  ExprNode,
  FailBranch,
  FunctionParamSpec,
  IfBranch,
  MutationTargetNode,
  NumberPropOp,
  PatternNode,
  SetCheckOp,
  StmtNode,
  TableAggOp,
  Token,
} from "./types.js";

const CONVERT_KINDS = new Set<string>(["integer", "decimal", "text", "truth"]);
const DECLARED_TYPES = new Set<string>([
  "integer", "decimal", "number", "text", "list", "set", "dictionary", "function", "truth",
]);
const PATTERN_TYPES = new Set<string>([
  "integer", "decimal", "number", "text", "list", "set", "dictionary", "function", "truth", "nothing",
]);

function parseSubExpression(
  rawExpr: string,
  line: number,
  insideFail: boolean,
  activeGroups?: ReadonlySet<string>,
  insideClass = false,
): ExprNode {
  if (!rawExpr) {
    throw new LanguageError("Empty brackets '[]'. Put an expression or variable name inside [ ].", line, "Parser");
  }
  const subTokens = tokenize(rawExpr);
  for (const t of subTokens) t.line = line;
  return parseExpressionTokens(subTokens, line, insideFail, activeGroups, insideClass);
}

function parseGetTemplate(token: Token): Extract<ExprNode, { type: "GET" }> {
  const parts = token.parts ?? [];
  const exprParts = parts.filter((p): p is { kind: "expr"; raw: string; line: number } => p.kind === "expr");
  if (exprParts.length !== 1) {
    throw new LanguageError(
      "A 'get' statement needs exactly one [variable] slot. Example: get your name: [name]",
      token.line,
      "Parser",
    );
  }

  const exprIdx = parts.indexOf(exprParts[0]);
  const varName = exprParts[0].raw;
  if (varName === "error") {
    throw new LanguageError("Cannot use reserved word 'error' as a variable name in 'get'.", token.line, "Parser");
  }
  validateCamelCase(varName, token.line);

  const beforeText = parts
    .slice(0, exprIdx)
    .map((p) => (p.kind === "text" ? p.value : ""))
    .join("");
  const afterText = parts
    .slice(exprIdx + 1)
    .map((p) => (p.kind === "text" ? p.value : ""))
    .join("");
  return { type: "GET", beforeText, afterText, varName, line: token.line };
}

function parsePutTemplate(
  token: Token,
  insideFail: boolean,
  activeGroups?: ReadonlySet<string>,
  insideClass = false,
): Extract<StmtNode, { type: "PUT" }> {
  const parts = token.parts ?? [];
  const compiled = parts.map((part) => {
    if (part.kind === "text") return { kind: "text" as const, value: part.value };
    return { kind: "expr" as const, node: parseSubExpression(part.raw, part.line, insideFail, activeGroups, insideClass) };
  });
  return { type: "PUT", parts: compiled, noNewline: Boolean(token.noNewline), line: token.line };
}

interface ExpressionParserApi {
  parseExpression: (lineNumber: number) => ExprNode;
  parseArguments: (funcName: string, openLine: number) => ExprNode[];
  parseCallArgs: (funcName: string, openLine: number) => CallArg[];
  parsePrimary: (lineNumber: number) => ExprNode;
  parsePostfix: (lineNumber: number) => ExprNode;
  parsePhraseOperand: (lineNumber: number) => ExprNode;
  parsePhraseTarget: (lineNumber: number) => MutationTargetNode;
  parseSetOrDictLiteral: (openLine: number) => ExprNode;
  withStopWords: <T>(words: string[], fn: () => T) => T;
  isIdent: (tok: Token | null, word: string) => boolean;
  expectIdent: (word: string, errMsg: string, line: number) => Token;
  tryReadConvertAs: () => ConvertKind | null;
}

function createExpressionParser(
  peek: (offset?: number) => Token | null,
  advance: () => Token,
  tokenLabel: (tok: Token | null) => string,
  getInsideFail: () => boolean,
  getActiveGroups: () => ReadonlySet<string>,
  parseLambdaBlock?: (label: string, openLine: number) => StmtNode[],
  getInsideClass?: () => boolean,
): ExpressionParserApi {
  const stopWordStack: Set<string>[] = [];

  function isStopWord(tok: Token | null): boolean {
    if (!tok || stopWordStack.length === 0) return false;
    const set = stopWordStack[stopWordStack.length - 1];
    if (set.size === 0) return false;
    if (tok.type === "IDENTIFIER" && typeof tok.value === "string" && set.has(tok.value)) return true;
    if (tok.type === "IN" && set.has("in")) return true;
    if (tok.type === "AND" && set.has("and")) return true;
    return false;
  }

  function withStopWords<T>(words: string[], fn: () => T): T {
    stopWordStack.push(new Set(words));
    try {
      return fn();
    } finally {
      stopWordStack.pop();
    }
  }

  function isIdent(tok: Token | null, word: string): boolean {
    return Boolean(tok && tok.type === "IDENTIFIER" && tok.value === word);
  }

  function expectIdent(word: string, errMsg: string, line: number): Token {
    if (!isIdent(peek(), word)) {
      throw new LanguageError(errMsg, line, "Parser");
    }
    return advance();
  }

  function isEndBoundary(tok: Token | null): boolean {
    return (
      !tok ||
      tok.type === "NEWLINE" ||
      tok.type === "SEMICOLON" ||
      tok.type === "RBRACE" ||
      tok.type === "THEN" ||
      tok.type === "DO" ||
      tok.type === "FAIL" ||
      isStopWord(tok)
    );
  }

  function tryReadConvertAs(): ConvertKind | null {
    if (isIdent(peek(), "as") && peek(1) && peek(1)!.type === "IDENTIFIER" && CONVERT_KINDS.has(String(peek(1)!.value))) {
      advance();
      return String(advance().value) as ConvertKind;
    }
    return null;
  }

  function parseExpression(lineNumber: number): ExprNode {
    if (isEndBoundary(peek())) {
      throw new LanguageError(
        "Expected a value or expression (number, string, list, set, dict, True, False, variable, #var, @addr, or call).",
        lineNumber,
        "Parser",
      );
    }
    return parseOrNor(lineNumber);
  }

  function parseOrNor(lineNumber: number): ExprNode {
    let left = parseXorXnor(lineNumber);
    while (peek() && (peek()!.type === "OR" || peek()!.type === "NOR")) {
      const opToken = advance();
      const right = parseXorXnor(lineNumber);
      left = { type: "LOGIC_OP", op: String(opToken.value), left, right, line: opToken.line };
    }
    if (
      left.type === "LOGIC_OP" &&
      left.op === "and" &&
      isIdent(peek(), "same") &&
      isIdent(peek(1), "group") &&
      peek(2)?.type === "IN"
    ) {
      if (!getActiveGroups().has("dsa")) {
        throw new LanguageError("'same group in' needs: use dsa", lineNumber, "Parser");
      }
      advance(); advance(); advance();
      return { type: "DSA_SAME_GROUP", a: left.left, b: left.right, ufNode: parsePhraseOperand(lineNumber), line: lineNumber };
    }
    return left;
  }

  function parseXorXnor(lineNumber: number): ExprNode {
    let left = parseAndNand(lineNumber);
    while (peek() && (peek()!.type === "XOR" || peek()!.type === "XNOR")) {
      const opToken = advance();
      const right = parseAndNand(lineNumber);
      left = { type: "LOGIC_OP", op: String(opToken.value), left, right, line: opToken.line };
    }
    return left;
  }

  function parseAndNand(lineNumber: number): ExprNode {
    let left = parseNot(lineNumber);
    while (peek() && !isStopWord(peek()) && (peek()!.type === "AND" || peek()!.type === "NAND")) {
      const opToken = advance();
      const right = parseNot(lineNumber);
      left = { type: "LOGIC_OP", op: String(opToken.value), left, right, line: opToken.line };
    }
    return left;
  }

  function parseNot(lineNumber: number): ExprNode {
    if (peek() && peek()!.type === "NOT") {
      const notToken = advance();
      return { type: "UNARY_NOT", operand: parseNot(lineNumber), line: notToken.line };
    }
    return parseComparison(lineNumber);
  }

  interface ComparisonOpSpec {
    op: string;
    unaryProp?: boolean;
    setCheck?: boolean;
    binaryCheck?: boolean;
    line: number;
  }

  const UNARY_IS_PROPS = new Set<string>([
    "even", "odd", "prime", "positive", "negative", "whole", "palindrome",
    "integer", "decimal", "number", "text", "list", "set", "dictionary", "function", "nothing",
  ]);

  function readComparisonOp(): ComparisonOpSpec | null {
    const tok = peek();
    if (!tok || isStopWord(tok)) return null;
    if (
      tok.type === "EQ" ||
      tok.type === "NEQ" ||
      tok.type === "LT" ||
      tok.type === "LTE" ||
      tok.type === "GT" ||
      tok.type === "GTE"
    ) {
      advance();
      return { op: String(tok.value), line: tok.line };
    }
    if (isIdent(tok, "starts") && isIdent(peek(1), "with")) {
      advance();
      advance();
      return { op: "starts with", binaryCheck: true, line: tok.line };
    }
    if (isIdent(tok, "ends") && isIdent(peek(1), "with")) {
      advance();
      advance();
      return { op: "ends with", binaryCheck: true, line: tok.line };
    }
    if (isIdent(tok, "contains")) {
      advance();
      return { op: "contains", binaryCheck: true, line: tok.line };
    }
    if (isIdent(tok, "has") && getActiveGroups().has("dsa")) {
      advance();
      const isPrefix = isIdent(peek(), "prefix");
      if (isPrefix) advance();
      return { op: isPrefix ? "has prefix" : "has", line: tok.line };
    }
    if (isIdent(tok, "can")) {
      advance();
      return { op: "canTrait", line: tok.line };
    }
    if (tok.type === "IS") {
      advance();
      const isNeg = Boolean(peek() && peek()!.type === "NOT");
      if (isNeg) advance();
      const p = peek();

      if (isIdent(p, "a") && peek(1)?.type === "IDENTIFIER") {
        const nextWord = String(peek(1)!.value);
        const isBuiltInType = /^(object|integer|decimal|number|text|list|set|dictionary|table|function|truth|stack|queue|deque|heap|graph|tree|trie)$/.test(nextWord);
        if (/^[A-Z]/.test(nextWord) || isBuiltInType) {
          advance();
          const tName = String(advance().value);
          return { op: isNeg ? `isNotA:${tName}` : `isA:${tName}`, line: tok.line };
        }
      }
      if (isIdent(p, "object")) {
        advance();
        return { op: isNeg ? "isNotA:object" : "isA:object", line: tok.line };
      }

      if (p && p.type === "IDENTIFIER" && UNARY_IS_PROPS.has(String(p.value))) {
        const prop = String(advance().value);
        return { op: isNeg ? `is not ${prop}` : `is ${prop}`, unaryProp: true, line: tok.line };
      }
      if (isIdent(p, "divisible") && isIdent(peek(1), "by")) {
        advance();
        advance();
        return { op: isNeg ? "is not divisible by" : "is divisible by", binaryCheck: true, line: tok.line };
      }
      if (isIdent(p, "subset") && isIdent(peek(1), "of")) {
        advance();
        advance();
        return { op: isNeg ? "is not subset of" : "is subset of", setCheck: true, line: tok.line };
      }
      if (isIdent(p, "superset") && isIdent(peek(1), "of")) {
        advance();
        advance();
        return { op: isNeg ? "is not superset of" : "is superset of", setCheck: true, line: tok.line };
      }
      if (isIdent(p, "disjoint") && isIdent(peek(1), "from")) {
        advance();
        advance();
        return { op: isNeg ? "is not disjoint from" : "is disjoint from", setCheck: true, line: tok.line };
      }
      return { op: isNeg ? "is not" : "is", line: tok.line };
    }
    if (tok.type === "IN") {
      advance();
      return { op: "in", line: tok.line };
    }
    if (tok.type === "NOT" && peek(1) && peek(1)!.type === "IN" && !isStopWord(peek(1))) {
      advance();
      advance();
      return { op: "not in", line: tok.line };
    }
    return null;
  }

  function parseComparison(lineNumber: number): ExprNode {
    const first = parseBitwiseOr(lineNumber);

    if (isIdent(peek(), "between") && !isStopWord(peek())) {
      const bwTok = advance();
      const lo = withStopWords(["and"], () => parseComparison(bwTok.line));
      if (!peek() || peek()!.type !== "AND") {
        throw new LanguageError("Expected 'and' in 'between' check. Example: x between 1 and 10", bwTok.line, "Parser");
      }
      advance();
      const hi = parseBitwiseOr(bwTok.line);
      return { type: "BETWEEN", value: first, lo, hi, line: bwTok.line };
    }

    const firstOp = readComparisonOp();
    if (!firstOp) return first;
    if (firstOp.unaryProp) {
      return { type: "NUMBER_PROP", op: firstOp.op as NumberPropOp, operand: first, line: firstOp.line };
    }
    if (firstOp.setCheck) {
      const right = parsePhraseOperand(lineNumber);
      return { type: "SET_CHECK", op: firstOp.op as SetCheckOp, left: first, right, line: firstOp.line };
    }
    if (firstOp.op === "canTrait") {
      const tTok = peek();
      if (!tTok || tTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a trait name after 'can'. Example: [duck] can Swim", firstOp.line, "Parser");
      }
      const traitName = String(advance().value);
      return { type: "CAN_TRAIT_CHECK", target: first, traitName, line: firstOp.line };
    }
    if (firstOp.op.startsWith("isA:") || firstOp.op.startsWith("isNotA:")) {
      const negated = firstOp.op.startsWith("isNotA:");
      const typeName = firstOp.op.slice(negated ? 7 : 4);
      return { type: "IS_A_CHECK", target: first, typeName, negated, line: firstOp.line };
    }
    if (firstOp.op === "has" || firstOp.op === "has prefix") {
      const textNode = parseBitwiseOr(firstOp.line);
      return { type: "DSA_TRIE_CHECK", mode: firstOp.op === "has prefix" ? "prefix" : "word", trieNode: first, textNode, line: firstOp.line };
    }
    if (firstOp.binaryCheck) {
      const right = parsePhraseOperand(lineNumber);
      return { type: "BINARY_CHECK", op: firstOp.op as BinaryCheckOp, left: first, right, line: firstOp.line };
    }

    function parseComparisonRhs(op: string, ln: number): ExprNode {
      // Support both `x in [s]` / `"bob" in [ages]` (single bracket evaluates)
      // and `x in [1, 2, 3]` (comma-separated list literal) or `x in s`.
      if ((op === "in" || op === "not in") && peek() && peek()!.type === "LBRACKET") {
        const openTok = advance();
        return withStopWords([], () => {
          if (peek() && peek()!.type === "RBRACKET") {
            advance();
            return { type: "LIST_LITERAL", items: [], line: openTok.line };
          }
          const firstItem = parseExpression(peek()!.line);
          while (peek() && peek()!.type === "NEWLINE") advance();
          if (peek() && peek()!.type === "RBRACKET") {
            advance();
            return firstItem;
          }
          const items: ExprNode[] = [firstItem];
          while (true) {
            while (peek() && peek()!.type === "NEWLINE") advance();
            if (peek() && peek()!.type === "COMMA") {
              advance();
              while (peek() && peek()!.type === "NEWLINE") advance();
              if (peek() && peek()!.type === "RBRACKET") {
                advance();
                return { type: "LIST_LITERAL", items, line: openTok.line };
              }
              items.push(parseExpression(peek()!.line));
              continue;
            }
            if (peek() && peek()!.type === "RBRACKET") {
              advance();
              return { type: "LIST_LITERAL", items, line: openTok.line };
            }
            throw new LanguageError(
              `Expected ',' or ']' in list literal (started on line ${openTok.line}), but found ${tokenLabel(peek())}.`,
              openTok.line,
              "Parser",
            );
          }
        });
      }
      return parseBitwiseOr(ln);
    }

    const ops: ComparisonOpSpec[] = [firstOp];
    const operands: ExprNode[] = [first, parseComparisonRhs(firstOp.op, lineNumber)];

    let nextOp = readComparisonOp();
    while (nextOp && !nextOp.unaryProp && !nextOp.setCheck) {
      ops.push(nextOp);
      operands.push(parseComparisonRhs(nextOp.op, lineNumber));
      nextOp = readComparisonOp();
    }

    if (ops.length === 1) {
      return { type: "COMPARE", op: ops[0].op, left: operands[0], right: operands[1], line: ops[0].line };
    }
    return { type: "COMPARE_CHAIN", ops: ops.map((o) => o.op), operands, line: ops[0].line };
  }

  // Level 6: bitwise OR (||) and set union (u with spaces on both sides)
  function parseBitwiseOr(lineNumber: number): ExprNode {
    let left = parseBitwiseXor(lineNumber);
    while (peek() && !isStopWord(peek())) {
      const tok = peek()!;
      if (tok.type === "PIPE_PIPE") {
        advance();
        left = { type: "BITWISE_OP", op: "||", left, right: parseBitwiseXor(lineNumber), line: tok.line };
        continue;
      }
      if (isIdent(tok, "u") && tok.spaceBefore && tok.spaceAfter) {
        advance();
        left = { type: "SET_OP", op: "union", left, right: parseBitwiseXor(lineNumber), line: tok.line };
        continue;
      }
      break;
    }
    return left;
  }

  // Level 7: bitwise XOR (^)
  function parseBitwiseXor(lineNumber: number): ExprNode {
    let left = parseBitwiseAnd(lineNumber);
    while (peek() && peek()!.type === "CARET") {
      const opToken = advance();
      left = { type: "BITWISE_OP", op: "^", left, right: parseBitwiseAnd(lineNumber), line: opToken.line };
    }
    return left;
  }

  // Level 8: bitwise AND (&&) and set intersection (n with spaces on both sides)
  function parseBitwiseAnd(lineNumber: number): ExprNode {
    let left = parseShift(lineNumber);
    while (peek() && !isStopWord(peek())) {
      const tok = peek()!;
      if (tok.type === "AMP_AMP") {
        advance();
        left = { type: "BITWISE_OP", op: "&&", left, right: parseShift(lineNumber), line: tok.line };
        continue;
      }
      if (isIdent(tok, "n") && tok.spaceBefore && tok.spaceAfter) {
        advance();
        left = { type: "SET_OP", op: "intersection", left, right: parseShift(lineNumber), line: tok.line };
        continue;
      }
      break;
    }
    return left;
  }

  function parseShift(lineNumber: number): ExprNode {
    let left = parseAddSub(lineNumber);
    while (peek() && (peek()!.type === "LSHIFT" || peek()!.type === "RSHIFT")) {
      const opToken = advance();
      left = { type: "SHIFT_OP", op: String(opToken.value), left, right: parseAddSub(lineNumber), line: opToken.line };
    }
    return left;
  }

  function parseAddSub(lineNumber: number): ExprNode {
    let left = parseMulDiv(lineNumber);
    while (peek() && (peek()!.type === "PLUS" || peek()!.type === "MINUS")) {
      const opToken = advance();
      left = { type: "BINARY_OP", op: String(opToken.value), left, right: parseMulDiv(lineNumber), line: opToken.line };
    }
    return left;
  }

  function parseMulDiv(lineNumber: number): ExprNode {
    let left = parseUnary(lineNumber);
    while (
      peek() &&
      (peek()!.type === "STAR" ||
        peek()!.type === "SLASH" ||
        peek()!.type === "SLASH_SLASH" ||
        peek()!.type === "PERCENT")
    ) {
      const opToken = advance();
      left = { type: "BINARY_OP", op: String(opToken.value), left, right: parseUnary(lineNumber), line: opToken.line };
    }
    return left;
  }

  function parseUnary(lineNumber: number): ExprNode {
    if (peek() && peek()!.type === "MINUS") {
      const minusToken = advance();
      return { type: "UNARY_NEG", operand: parseUnary(lineNumber), line: minusToken.line };
    }
    if (peek() && peek()!.type === "PLUS") {
      const plusToken = advance();
      return { type: "UNARY_POS", operand: parseUnary(lineNumber), line: plusToken.line };
    }
    if (peek() && (peek()!.type === "PLUS_PLUS" || peek()!.type === "MINUS_MINUS")) {
      const tok = peek()!;
      throw new LanguageError(
        `'${String(tok.value)}' can only be used as a standalone statement (like 'a${String(tok.value)}'), not inside an expression.`,
        tok.line,
        "Parser",
      );
    }
    return parsePower(lineNumber);
  }

  function parsePower(lineNumber: number): ExprNode {
    let base = parsePostfix(lineNumber);
    if (peek() && peek()!.type === "STAR_STAR") {
      const opToken = advance();
      return { type: "BINARY_OP", op: "**", left: base, right: parseUnary(lineNumber), line: opToken.line };
    }
    // Postfix English modifiers: squared, percent of, as integer/decimal/text/truth
    while (peek() && !isStopWord(peek())) {
      if (isIdent(peek(), "squared")) {
        const sqTok = advance();
        base = { type: "SQUARED", operand: base, line: sqTok.line };
        continue;
      }
      if (isIdent(peek(), "percent") && isIdent(peek(1), "of")) {
        const pTok = advance();
        advance();
        base = { type: "PERCENT_OF", pctNode: base, totalNode: parsePhraseOperand(pTok.line), line: pTok.line };
        continue;
      }
      if (isIdent(peek(), "as") && isIdent(peek(1), "json") && getActiveGroups().has("text")) {
        const jTok = advance();
        advance();
        base = { type: "TO_JSON", target: base, line: jTok.line };
        continue;
      }
      const convertKind = tryReadConvertAs();
      if (convertKind) {
        base = { type: "CONVERT_AS", valueNode: base, kind: convertKind, line: base.line };
        continue;
      }
      break;
    }
    return base;
  }

  function parsePostfix(lineNumber: number): ExprNode {
    let expr = parsePrimary(lineNumber);

    while (peek()) {
      if (peek()!.type === "LBRACKET") {
        const openTok = advance();
        const line = openTok.line;

        if (!peek() || peek()!.type === "RBRACKET") {
          throw new LanguageError("Empty index brackets '[]'. Provide an index or slice like a[1] or a[:].", line, "Parser");
        }

        const node = withStopWords([], (): ExprNode => {
          let start: ExprNode | null = null;
          if (peek()!.type !== "COLON") {
            start = parseExpression(line);
          }

          if (peek() && peek()!.type === "COLON") {
            advance();
            let end: ExprNode | null = null;
            let step: ExprNode | null = null;

            if (peek() && peek()!.type !== "COLON" && peek()!.type !== "RBRACKET") {
              end = parseExpression(line);
            }

            if (peek() && peek()!.type === "COLON") {
              advance();
              if (peek() && peek()!.type !== "RBRACKET") {
                step = parseExpression(line);
              }
            }

            if (!peek() || peek()!.type !== "RBRACKET") {
              throw new LanguageError(`Missing closing ']' for slice started on line ${line}.`, line, "Parser");
            }
            advance();
            return { type: "SLICE", target: expr, start, end, step, line };
          }

          if (!peek() || peek()!.type !== "RBRACKET") {
            throw new LanguageError(`Missing closing ']' for index started on line ${line}.`, line, "Parser");
          }
          advance();
          return { type: "INDEX", target: expr, index: start!, line };
        });

        expr = node;
        continue;
      }
      if (peek()!.type === "DOT") {
        advance();
        const propTok = peek();
        if (!propTok || propTok.type !== "IDENTIFIER") {
          throw new LanguageError(`Expected a field or method name after '.' (got ${tokenLabel(propTok)}).`, lineNumber, "Parser");
        }
        const propName = String(advance().value);
        if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
          const callArgs = parseCallArgs(propName, propTok.line);
          expr = {
            type: "ASK_CALL",
            target: expr,
            methodName: propName,
            args: callArgs.map((a) => a.value),
            callArgs,
            mode: "dot",
            line: propTok.line,
          };
        } else {
          expr = { type: "GET_PROP", target: expr, propName, viaDot: true, line: propTok.line };
        }
        continue;
      }
      if (peek()!.type === "LPAREN" && !peek()!.spaceBefore) {
        const callLine = peek()!.line;
        const callArgs = parseCallArgs("<expr>", callLine);
        expr = { type: "CALL", name: "<expr>", callee: expr, args: callArgs.map((a) => a.value), callArgs, line: callLine };
        continue;
      }
      break;
    }

    return expr;
  }

  function parseSetOrDictLiteral(openLine: number): ExprNode {
    return withStopWords([], () => {
      while (peek() && peek()!.type === "NEWLINE") advance();
      // {} is an empty dictionary
      if (peek() && peek()!.type === "RBRACE") {
        advance();
        return { type: "DICT_LITERAL", entries: [], line: openLine };
      }
      if (!peek()) {
        throw new LanguageError(`Missing closing '}' for set or dictionary started on line ${openLine}.`, openLine, "Parser");
      }

      const firstExpr = parseExpression(peek()!.line);
      while (peek() && peek()!.type === "NEWLINE") advance();

      // Dictionary literal: { key: value, ... }
      if (peek() && peek()!.type === "COLON") {
        advance();
        while (peek() && peek()!.type === "NEWLINE") advance();
        const firstVal = parseExpression(peek() ? peek()!.line : openLine);
        const entries: Array<{ key: ExprNode; value: ExprNode }> = [{ key: firstExpr, value: firstVal }];

        while (true) {
          while (peek() && peek()!.type === "NEWLINE") advance();
          if (peek() && peek()!.type === "COMMA") {
            advance();
            while (peek() && peek()!.type === "NEWLINE") advance();
            if (peek() && peek()!.type === "RBRACE") {
              advance();
              return { type: "DICT_LITERAL", entries, line: openLine };
            }
            const k = parseExpression(peek() ? peek()!.line : openLine);
            if (!peek() || peek()!.type !== "COLON") {
              throw new LanguageError("Expected ':' after dictionary key. Dictionaries use {\"key\": value}.", openLine, "Parser");
            }
            advance();
            while (peek() && peek()!.type === "NEWLINE") advance();
            const v = parseExpression(peek() ? peek()!.line : openLine);
            entries.push({ key: k, value: v });
            continue;
          }
          if (peek() && peek()!.type === "RBRACE") {
            advance();
            return { type: "DICT_LITERAL", entries, line: openLine };
          }
          throw new LanguageError(
            `Expected ',' or '}' in dictionary literal (started on line ${openLine}), but found ${tokenLabel(peek())}.`,
            openLine,
            "Parser",
          );
        }
      }

      // Set literal: { item, item, ... }
      const items: ExprNode[] = [firstExpr];
      while (true) {
        while (peek() && peek()!.type === "NEWLINE") advance();
        if (peek() && peek()!.type === "COMMA") {
          advance();
          while (peek() && peek()!.type === "NEWLINE") advance();
          if (peek() && peek()!.type === "RBRACE") {
            advance();
            return { type: "SET_LITERAL", items, line: openLine };
          }
          const nextItem = parseExpression(peek() ? peek()!.line : openLine);
          if (peek() && peek()!.type === "COLON") {
            throw new LanguageError("Cannot mix set items and 'key: value' dictionary entries inside { }.", openLine, "Parser");
          }
          items.push(nextItem);
          continue;
        }
        if (peek() && peek()!.type === "RBRACE") {
          advance();
          return { type: "SET_LITERAL", items, line: openLine };
        }
        throw new LanguageError(
          `Expected ',' or '}' in set literal (started on line ${openLine}), but found ${tokenLabel(peek())}.`,
          openLine,
          "Parser",
        );
      }
    });
  }

  function isEvalBracketFollower(tok: Token | null): boolean {
    if (!tok) return false;
    if (isIdent(tok, "squared")) return true;
    if (isIdent(tok, "percent") && isIdent(peek(1), "of")) return true;
    if (isIdent(tok, "starts") && isIdent(peek(1), "with")) return true;
    if (isIdent(tok, "ends") && isIdent(peek(1), "with")) return true;
    if (isIdent(tok, "contains")) return true;
    if (isIdent(tok, "has") && getActiveGroups().has("dsa")) return true;
    if (isIdent(tok, "can")) return true;
    if (isIdent(tok, "as") && isIdent(peek(1), "json") && getActiveGroups().has("text")) return true;
    if (isIdent(tok, "as") && peek(1) && CONVERT_KINDS.has(String(peek(1)!.value))) return true;
    if (tok.type === "IS") {
      const next = peek(1)?.type === "NOT" ? peek(2) : peek(1);
      if (isIdent(next, "subset") || isIdent(next, "superset") || isIdent(next, "disjoint")) return true;
      if (isIdent(next, "divisible") && isIdent(peek(peek(1)?.type === "NOT" ? 3 : 2), "by")) return true;
      if (next && next.type === "IDENTIFIER" && UNARY_IS_PROPS.has(String(next.value))) return true;
    }
    return false;
  }

  function parseListLiteralOrEvalBracket(openLine: number): ExprNode {
    return withStopWords([], () => {
      if (peek() && peek()!.type === "RBRACKET") {
        advance();
        return { type: "LIST_LITERAL", items: [], line: openLine };
      }

      const firstItem = parseExpression(peek()!.line);
      while (peek() && peek()!.type === "NEWLINE") advance();

      // Single item in [x]: check if followed by `as ...`, `squared`, or `is subset/superset/disjoint`
      if (peek() && peek()!.type === "RBRACKET") {
        advance();
        if (isEvalBracketFollower(peek())) {
          return firstItem;
        }
        return { type: "LIST_LITERAL", items: [firstItem], line: openLine };
      }

      const items: ExprNode[] = [firstItem];
      while (true) {
        while (peek() && peek()!.type === "NEWLINE") advance();
        if (peek() && peek()!.type === "COMMA") {
          advance();
          while (peek() && peek()!.type === "NEWLINE") advance();
          if (peek() && peek()!.type === "RBRACKET") {
            advance();
            return { type: "LIST_LITERAL", items, line: openLine };
          }
          items.push(parseExpression(peek()!.line));
          continue;
        }
        if (peek() && peek()!.type === "RBRACKET") {
          advance();
          return { type: "LIST_LITERAL", items, line: openLine };
        }
        throw new LanguageError(
          `Expected ',' or ']' in list literal (started on line ${openLine}), but found ${tokenLabel(peek())}.`,
          openLine,
          "Parser",
        );
      }
    });
  }

  function parseCallArgs(funcName: string, openLine: number): CallArg[] {
    return withStopWords([], () => {
      const args: CallArg[] = [];
      advance();

      if (peek() && peek()!.type === "RPAREN") {
        advance();
        return args;
      }

      while (true) {
        if (!peek() || peek()!.type === "NEWLINE") {
          throw new LanguageError(`Missing closing ')' in call to '${funcName}'.`, openLine, "Parser");
        }

        if (peek()!.type === "ELLIPSIS") {
          advance();
          args.push({ value: parseExpression(openLine), spread: true });
        } else if (peek()!.type === "IDENTIFIER" && peek(1)?.type === "EQUALS") {
          const named = String(advance().value);
          advance();
          args.push({ value: parseExpression(openLine), named });
        } else if (peek()!.type === "GET_TEMPLATE") {
          const getNode = parseGetTemplate(advance());
          const conv = tryReadConvertAs();
          if (conv) getNode.convertAs = conv;
          args.push({ value: getNode });
        } else {
          args.push({ value: parseExpression(openLine) });
        }

        if (peek() && peek()!.type === "COMMA") {
          advance();
          if (peek() && peek()!.type === "RPAREN") {
            throw new LanguageError(`Expected another argument after ',' in call to '${funcName}'.`, openLine, "Parser");
          }
          continue;
        }

        if (peek() && peek()!.type === "RPAREN") {
          advance();
          return args;
        }

        if (!peek() || peek()!.type === "NEWLINE") {
          throw new LanguageError(`Missing closing ')' in call to '${funcName}'.`, openLine, "Parser");
        }

        throw new LanguageError(
          `Expected ',' or ')' in call to '${funcName}', but found ${tokenLabel(peek())}.`,
          openLine,
          "Parser",
        );
      }
    });
  }

  function parseArguments(funcName: string, openLine: number): ExprNode[] {
    return parseCallArgs(funcName, openLine).map((a) => a.value);
  }

  function isParenLambdaStart(): boolean {
    if (!peek(0) || peek(0)!.type !== "LPAREN") return false;
    let depth = 0;
    let offset = 0;
    while (peek(offset) && peek(offset)!.type !== "NEWLINE" && peek(offset)!.type !== "SEMICOLON") {
      const t = peek(offset)!.type;
      if (t === "LPAREN") depth++;
      else if (t === "RPAREN") {
        depth--;
        if (depth === 0) return peek(offset + 1)?.type === "FAT_ARROW";
      }
      offset++;
    }
    return false;
  }

  function parseLambdaParams(openLine: number): FunctionParamSpec[] {
    const specs: FunctionParamSpec[] = [];
    const seen = new Set<string>();
    let sawRest = false;
    advance(); // '('
    if (peek()?.type === "RPAREN") {
      advance();
      return specs;
    }
    while (true) {
      if (sawRest) {
        throw new LanguageError("Rest parameter '...name' must be the last parameter.", openLine, "Parser");
      }
      let isRest = false;
      if (peek()?.type === "ELLIPSIS") {
        isRest = true;
        sawRest = true;
        advance();
      }
      const p = peek();
      if (!p || p.type !== "IDENTIFIER") {
        throw new LanguageError(`Expected parameter name in inline function (got ${tokenLabel(p)}).`, openLine, "Parser");
      }
      const pName = String(advance().value);
      if (pName !== "_") {
        validateCamelCase(pName, p.line, "parameter name", getActiveGroups());
        if (seen.has(pName)) throw new LanguageError(`Duplicate parameter name '${pName}'.`, p.line, "Parser");
        seen.add(pName);
      }
      let defaultExpr: ExprNode | undefined;
      if (!isRest && peek()?.type === "EQUALS") {
        advance();
        defaultExpr = withStopWords([], () => parseExpression(p.line));
      }
      specs.push({ name: pName, defaultExpr, isRest });
      if (peek()?.type === "COMMA") {
        advance();
        continue;
      }
      if (peek()?.type === "RPAREN") {
        advance();
        return specs;
      }
      throw new LanguageError(`Expected ',' or ')' in inline function parameters (got ${tokenLabel(peek())}).`, openLine, "Parser");
    }
  }

  function parseLambdaBody(openLine: number): StmtNode[] {
    if (peek()?.type === "LBRACE") {
      if (!parseLambdaBlock) {
        throw new LanguageError("Multiline inline functions with '{ }' aren't supported inside this bracket slot.", openLine, "Parser");
      }
      return parseLambdaBlock("inline function", openLine);
    }
    const expr = parseExpression(openLine);
    return [{ type: "RETURN", valueNode: expr, line: openLine }];
  }

  // Strict bracket-rule operand for keyword phrases:
  //   - [expr] ALWAYS evaluates (top-level comma errors: "write [[1, 2, 3]] for a list")
  //   - plain numbers (incl. -5), quoted strings, True/False, {set/dict} allowed
  //   - nested keyword phrases allowed
  //   - bare variable names give: "did you mean [name]?"
  function parsePhraseOperand(line: number): ExprNode {
    const tok = peek();
    if (isEndBoundary(tok)) {
      throw new LanguageError(
        "Expected a value here (number, quoted text, {set/dict}, or [expression]).",
        line,
        "Parser",
      );
    }

    if (tok!.type === "LBRACKET") {
      const openTok = advance();
      if (peek() && peek()!.type === "RBRACKET") {
        throw new LanguageError(
          "Empty brackets '[]'. Write [var] to evaluate a variable, or [[]] for an empty list.",
          openTok.line,
          "Parser",
        );
      }
      return withStopWords([], () => {
        const inner = parseExpression(openTok.line);
        if (peek() && peek()!.type === "COMMA") {
          throw new LanguageError(
            "write [[1, 2, 3]] for a list",
            openTok.line,
            "Parser",
          );
        }
        if (!peek() || peek()!.type !== "RBRACKET") {
          throw new LanguageError(`Missing closing ']' started on line ${openTok.line}.`, openTok.line, "Parser");
        }
        advance();
        return inner;
      });
    }

    if (tok!.type === "INT" || tok!.type === "FLOAT") {
      advance();
      return {
        type: "LITERAL",
        dataType: tok!.type === "INT" ? "int" : "float",
        value: Number(tok!.value),
        raw: tok!.raw ?? String(tok!.value),
        line: tok!.line,
      };
    }

    if ((tok!.type === "MINUS" || tok!.type === "PLUS") && peek(1) && (peek(1)!.type === "INT" || peek(1)!.type === "FLOAT")) {
      const sign = advance();
      const num = advance();
      const v = sign.type === "MINUS" ? -Number(num.value) : Number(num.value);
      return {
        type: "LITERAL",
        dataType: num.type === "INT" ? "int" : "float",
        value: v === 0 ? 0 : v,
        raw: `${sign.type === "MINUS" ? "-" : ""}${num.raw ?? String(num.value)}`,
        line: sign.line,
      };
    }

    if (tok!.type === "STRING") {
      advance();
      return { type: "LITERAL", dataType: "str", value: String(tok!.value), raw: String(tok!.value), line: tok!.line };
    }
    if (tok!.type === "TEMPLATE_STRING") {
      advance();
      const parts = (tok!.parts ?? []).map((p) =>
        p.kind === "text"
          ? { kind: "text" as const, value: p.value }
          : { kind: "expr" as const, node: parseSubExpression(p.raw, p.line, getInsideFail(), getActiveGroups(), getInsideClass ? getInsideClass() : false) },
      );
      return { type: "TEMPLATE_STR", parts, line: tok!.line };
    }

    if (tok!.type === "BOOL") {
      advance();
      return { type: "LITERAL", dataType: "bool", value: Boolean(tok!.value), raw: tok!.raw ?? String(tok!.value), line: tok!.line };
    }

    if (tok!.type === "LBRACE") {
      return parseSetOrDictLiteral(advance().line);
    }

    if (tok!.type === "LPAREN") {
      const openTok = advance();
      const inner = withStopWords([], () => parseExpression(openTok.line));
      if (!peek() || peek()!.type !== "RPAREN") {
        throw new LanguageError(`Missing closing ')' started on line ${openTok.line}.`, openTok.line, "Parser");
      }
      advance();
      return inner;
    }

    if (tok!.type === "ERROR_KW" && getInsideFail()) {
      advance();
      return { type: "ERROR_REF", line: tok!.line };
    }

    if (tok!.type === "SKIP" && isIdent(peek(1), "first")) {
      throw new LanguageError(
        "'skip first' was renamed to 'drop first' ('skip' is now only for loops). Example: drop first 2 of [nums]",
        tok!.line,
        "Parser",
      );
    }

    if (tok!.type === "IDENTIFIER") {
      const word = String(tok!.value);
      if (/^[A-Z]/.test(word) && word !== "True" && word !== "False") {
        advance();
        return { type: "VAR_REF", name: word, line: tok!.line };
      }
      if (peek(1)?.type === "LPAREN" && !peek(1)?.spaceBefore) {
        advance();
        const callArgs = parseCallArgs(word, tok!.line);
        return { type: "CALL", name: word, args: callArgs.map((a) => a.value), callArgs, line: tok!.line };
      }
      const nested = tryParseKeywordExpression(word, tok!.line);
      if (nested) return nested;
      throw new LanguageError(
        `Variables in keyword phrases must be in square brackets — did you mean [${word}]?`,
        tok!.line,
        "Parser",
      );
    }

    throw new LanguageError(
      `Expected a number, quoted text, {set/dict}, or [expression] in keyword phrase, but found ${tokenLabel(tok)}.`,
      line,
      "Parser",
    );
  }

  function parsePhraseTarget(line: number): MutationTargetNode {
    const tok = peek();
    if (tok && tok.type === "IDENTIFIER") {
      throw new LanguageError(
        `Variables in keyword phrases must be in square brackets — did you mean [${String(tok.value)}]?`,
        tok.line,
        "Parser",
      );
    }
    if (!tok || tok.type !== "LBRACKET") {
      throw new LanguageError(
        `Expected a bracketed target like [nums] or [grid[2]], but found ${tokenLabel(tok)}.`,
        line,
        "Parser",
      );
    }
    const inner = parsePhraseOperand(line);
    if (inner.type !== "VAR_REF" && inner.type !== "INDEX") {
      throw new LanguageError(
        "Target inside [ ] must be a variable or indexed item (like [nums], [grid[2]], or [ages[\"sam\"]]).",
        line,
        "Parser",
      );
    }
    return inner;
  }

  // Parses all keyword expressions (strictly applying the bracket rule!)
  function requireGroup(group: "data" | "charts" | "math" | "text" | "dsa" | "test" | "storage", phrase: string, line: number): void {
    if (!getActiveGroups().has(group)) {
      throw new LanguageError(`'${phrase}' needs: use ${group}`, line, "Parser");
    }
  }

  function tryParseKeywordExpression(word: string, line: number): ExprNode | null {
    const next1 = peek(1);

    // Phase v19: OOP expressions
    if (word === "new" && next1?.type === "IDENTIFIER" && /^[A-Z]/.test(String(next1.value))) {
      advance();
      const clsTok = advance();
      const className = String(clsTok.value);
      let callArgs: CallArg[] = [];
      if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
        callArgs = parseCallArgs(className, clsTok.line);
      }
      return { type: "NEW_OBJECT", className, args: callArgs.map((a) => a.value), callArgs, line };
    }
    if (word === "fields" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "FIELDS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "ask" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["to", "for"], () => parsePhraseOperand(line));
      const modeTok = peek();
      if (!isIdent(modeTok, "to") && modeTok?.type !== "FOR") {
        throw new LanguageError("Expected 'to' or 'for' in 'ask [obj] to/for method(...)'.", line, "Parser");
      }
      const mode: "to" | "for" = modeTok!.type === "FOR" ? "for" : "to";
      advance();
      const mTok = peek();
      if (!mTok || mTok.type !== "IDENTIFIER") {
        throw new LanguageError(`Expected a method name after 'ask ... ${mode}'.`, line, "Parser");
      }
      const methodName = String(advance().value);
      let callArgs: CallArg[] = [];
      if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
        callArgs = parseCallArgs(methodName, mTok.line);
      }
      return { type: "ASK_CALL", target, methodName, args: callArgs.map((a) => a.value), callArgs, mode, line };
    }

    // Phase 4 (v16): Storage & File expressions (group: storage)
    if (word === "saved" && isPhraseStartToken(next1)) {
      requireGroup("storage", "saved ... exists", line);
      advance();
      const keyNode = withStopWords(["exists"], () => parsePhraseOperand(line));
      expectIdent("exists", "Expected 'exists' in 'saved \"name\" exists'.", line);
      return { type: "STORAGE_EXISTS", keyNode, line };
    }
    if (word === "load" && next1 && !isIdent(next1, "sample") && !isIdent(next1, "csv") && (next1.type === "STRING" || (next1.type === "LBRACKET" && next1.spaceBefore))) {
      requireGroup("storage", "load \"name\"", line);
      advance();
      return { type: "STORAGE_LOAD", keyNode: parsePhraseOperand(line), line };
    }
    if (word === "list" && isIdent(next1, "saved")) {
      requireGroup("storage", "list saved", line);
      advance(); advance();
      return { type: "STORAGE_LIST", line };
    }
    if (word === "read" && isIdent(next1, "text") && isIdent(peek(2), "file")) {
      requireGroup("storage", "read text file", line);
      advance(); advance(); advance();
      return { type: "READ_TEXT_FILE", line };
    }
    if (word === "read" && isIdent(next1, "lines") && isIdent(peek(2), "of") && isIdent(peek(3), "file")) {
      requireGroup("storage", "read lines of file", line);
      advance(); advance(); advance(); advance();
      return { type: "READ_LINES_FILE", line };
    }

    // Phase 3 (v15): Math expressions (group: math)
    if (word === "e" && getActiveGroups().has("math") && (!next1 || next1.type !== "EQUALS")) {
      advance();
      return { type: "CONST_E", line };
    }
    if ((word === "sin" || word === "cos" || word === "tan" || word === "arcsin" || word === "arccos" || word === "arctan") && isIdent(next1, "of")) {
      requireGroup("math", `${word} of`, line);
      advance(); advance();
      const operand = withStopWords(["degrees", "degree"], () => parsePhraseOperand(line));
      let degrees = false;
      if (isIdent(peek(), "degrees") || isIdent(peek(), "degree")) { advance(); degrees = true; }
      return { type: "TRIG_OP", op: word, operand, degrees, line };
    }
    if (word === "power" && isPhraseStartToken(next1)) {
      requireGroup("math", "power ... to ...", line);
      advance();
      const base = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'power [a] to [b]'.", line);
      return { type: "POWER_TO", base, exp: parsePhraseOperand(line), line };
    }
    if (word === "root" && isPhraseStartToken(next1)) {
      requireGroup("math", "root N of", line);
      advance();
      const degree = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", "Expected 'of' in 'root 3 of [x]'.", line);
      return { type: "NTH_ROOT", degree, value: parsePhraseOperand(line), line };
    }
    if ((word === "mean" || word === "mode" || word === "variance") && isIdent(next1, "of")) {
      requireGroup("math", `${word} of`, line);
      advance(); advance();
      return { type: "STATS_OP", op: word, target: parsePhraseOperand(line), line };
    }
    if (word === "standard" && isIdent(next1, "deviation") && isIdent(peek(2), "of")) {
      requireGroup("math", "standard deviation of", line);
      advance(); advance(); advance();
      return { type: "STATS_OP", op: "stddev", target: parsePhraseOperand(line), line };
    }
    if (word === "normalize" && isPhraseStartToken(next1)) {
      requireGroup("math", "normalize", line);
      advance();
      return { type: "STATS_OP", op: "normalize", target: parsePhraseOperand(line), line };
    }
    if (word === "percentile" && isPhraseStartToken(next1)) {
      requireGroup("math", "percentile P of", line);
      advance();
      const pctNode = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", "Expected 'of' in 'percentile 90 of [nums]'.", line);
      return { type: "PERCENTILE_OF", pctNode, target: parsePhraseOperand(line), line };
    }
    if (word === "correlation" && isIdent(next1, "of")) {
      requireGroup("math", "correlation of", line);
      advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'correlation of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "PAIR_STATS_OP", op: "correlation", a, b: parsePhraseOperand(line), line };
    }
    if (word === "linear" && isIdent(next1, "fit") && isIdent(peek(2), "of")) {
      requireGroup("math", "linear fit of", line);
      advance(); advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'linear fit of [xs] and [ys]'.", line, "Parser");
      advance();
      return { type: "PAIR_STATS_OP", op: "linearFit", a, b: parsePhraseOperand(line), line };
    }
    if (word === "dot" && isIdent(next1, "product") && isIdent(peek(2), "of")) {
      requireGroup("math", "dot product of", line);
      advance(); advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'dot product of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "PAIR_STATS_OP", op: "dotProduct", a, b: parsePhraseOperand(line), line };
    }
    if (word === "permutations" && isIdent(next1, "of")) {
      requireGroup("math", "permutations of", line);
      advance(); advance();
      const target = withStopWords(["taken"], () => parsePhraseOperand(line));
      let takenNode: ExprNode | null = null;
      if (isIdent(peek(), "taken")) { advance(); takenNode = parsePhraseOperand(line); }
      return { type: "PERMUTATIONS_OF", target, takenNode, line };
    }
    if (word === "combinations" && isIdent(next1, "of")) {
      requireGroup("math", "combinations of ... taken ...", line);
      advance(); advance();
      const target = withStopWords(["taken"], () => parsePhraseOperand(line));
      expectIdent("taken", "Expected 'taken' in 'combinations of [list] taken 2'.", line);
      return { type: "COMBINATIONS_OF", target, takenNode: parsePhraseOperand(line), line };
    }
    if (word === "subsets" && isIdent(next1, "of")) {
      requireGroup("math", "subsets of", line);
      advance(); advance();
      return { type: "SUBSETS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "pairs" && isIdent(next1, "from")) {
      requireGroup("math", "pairs from ... and ...", line);
      advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'pairs from [a] and [b]'.", line, "Parser");
      advance();
      return { type: "PAIRS_FROM", a, b: parsePhraseOperand(line), line };
    }
    if (word === "prime" && isIdent(next1, "factors") && isIdent(peek(2), "of")) {
      requireGroup("math", "prime factors of", line);
      advance(); advance(); advance();
      return { type: "PRIME_FACTORS", n: parsePhraseOperand(line), line };
    }
    if (word === "nth" && isIdent(next1, "fibonacci")) {
      requireGroup("math", "nth fibonacci", line);
      advance(); advance();
      return { type: "NTH_FIBONACCI", n: parsePhraseOperand(line), line };
    }
    if (word === "primes" && isIdent(next1, "up") && isIdent(peek(2), "to")) {
      requireGroup("math", "primes up to", line);
      advance(); advance(); advance();
      return { type: "PRIMES_UP_TO", n: parsePhraseOperand(line), line };
    }
    if (word === "matrix" && isIdent(next1, "multiply")) {
      requireGroup("math", "matrix multiply", line);
      advance(); advance();
      const a = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'matrix multiply [a] by [b]'.", line);
      return { type: "MATRIX_MUL", a, b: parsePhraseOperand(line), line };
    }
    if ((word === "determinant" || word === "inverse") && isIdent(next1, "of")) {
      requireGroup("math", `${word} of`, line);
      advance(); advance();
      return { type: "MATRIX_UNARY", op: word, target: parsePhraseOperand(line), line };
    }
    if (word === "identity" && isIdent(next1, "matrix") && isIdent(peek(2), "of") && isIdent(peek(3), "size")) {
      requireGroup("math", "identity matrix of size", line);
      advance(); advance(); advance(); advance();
      return { type: "IDENTITY_MATRIX", sizeNode: parsePhraseOperand(line), line };
    }

    // Phase 3 (v15): Text expressions (group: text)
    if (word === "matches" && isPhraseStartToken(next1)) {
      requireGroup("text", "matches ... in", line);
      advance();
      const patternNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'matches \"pat\" in [t]'.", line, "Parser");
      advance();
      return { type: "REGEX_MATCHES", patternNode, target: parsePhraseOperand(line), line };
    }
    if (word === "find" && isIdent(next1, "all") && isIdent(peek(2), "matches") && isIdent(peek(3), "of")) {
      requireGroup("text", "find all matches of", line);
      advance(); advance(); advance(); advance();
      const patternNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'find all matches of \"pat\" in [t]'.", line, "Parser");
      advance();
      return { type: "REGEX_FIND_ALL", patternNode, target: parsePhraseOperand(line), line };
    }
    if (word === "replace" && isIdent(next1, "pattern")) {
      requireGroup("text", "replace pattern", line);
      advance(); advance();
      const patternNode = withStopWords(["with"], () => parsePhraseOperand(line));
      expectIdent("with", "Expected 'with' in 'replace pattern \"a+\" with \"b\" in [t]'.", line);
      const replaceNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'replace pattern ... with ... in [t]'.", line, "Parser");
      advance();
      return { type: "REGEX_REPLACE", patternNode, replaceNode, target: parsePhraseOperand(line), line };
    }
    if (word === "parse" && isIdent(next1, "json")) {
      requireGroup("text", "parse json", line);
      advance(); advance();
      return { type: "PARSE_JSON", target: parsePhraseOperand(line), line };
    }
    if (word === "date" && isIdent(next1, "of")) {
      requireGroup("text", "date of", line);
      advance(); advance();
      return { type: "DATE_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "days" && isIdent(next1, "between")) {
      requireGroup("text", "days between", line);
      advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'days between [a] and [b]'.", line, "Parser");
      advance();
      return { type: "DAYS_BETWEEN", a, b: parsePhraseOperand(line), line };
    }
    if (word === "add" && isPhraseStartToken(next1)) {
      let off = 1;
      if (peek(off)?.type === "LBRACKET") {
        let d = 0;
        while (peek(off)) { if (peek(off)!.type === "LBRACKET") d++; else if (peek(off)!.type === "RBRACKET") { d--; if (d === 0) { off++; break; } } off++; }
      } else off++;
      if (isIdent(peek(off), "days") || isIdent(peek(off), "day")) {
        requireGroup("text", "add N days to", line);
        advance();
        const daysNode = withStopWords(["days", "day"], () => parsePhraseOperand(line));
        advance();
        expectIdent("to", "Expected 'to' in 'add 3 days to [date]'.", line);
        return { type: "ADD_DAYS_TO", daysNode, dateNode: parsePhraseOperand(line), line };
      }
    }
    if (word === "format" && isPhraseStartToken(next1)) {
      requireGroup("text", "format ... as ...", line);
      advance();
      const dateNode = withStopWords(["as"], () => parsePhraseOperand(line));
      expectIdent("as", "Expected 'as' in 'format [date] as \"year-month-day\"'.", line);
      return { type: "FORMAT_DATE", dateNode, fmtNode: parsePhraseOperand(line), line };
    }

    // Phase 3 (v15): DSA constructors, queries & algorithms (group: dsa)
    if (word === "new" && isIdent(next1, "stack")) { requireGroup("dsa", "new stack", line); advance(); advance(); return { type: "NEW_DSA", kind: "stack", line }; }
    if (word === "new" && isIdent(next1, "queue")) { requireGroup("dsa", "new queue", line); advance(); advance(); return { type: "NEW_DSA", kind: "queue", line }; }
    if (word === "new" && isIdent(next1, "deque")) { requireGroup("dsa", "new deque", line); advance(); advance(); return { type: "NEW_DSA", kind: "deque", line }; }
    if (word === "new" && isIdent(next1, "min") && isIdent(peek(2), "heap")) { requireGroup("dsa", "new min heap", line); advance(); advance(); advance(); return { type: "NEW_DSA", kind: "minHeap", line }; }
    if (word === "new" && isIdent(next1, "max") && isIdent(peek(2), "heap")) { requireGroup("dsa", "new max heap", line); advance(); advance(); advance(); return { type: "NEW_DSA", kind: "maxHeap", line }; }
    if (word === "new" && isIdent(next1, "linked") && isIdent(peek(2), "list")) { requireGroup("dsa", "new linked list", line); advance(); advance(); advance(); return { type: "NEW_DSA", kind: "linkedList", line }; }
    if (word === "new" && isIdent(next1, "directed") && isIdent(peek(2), "graph")) { requireGroup("dsa", "new directed graph", line); advance(); advance(); advance(); return { type: "NEW_DSA", kind: "directedGraph", line }; }
    if (word === "new" && isIdent(next1, "graph")) { requireGroup("dsa", "new graph", line); advance(); advance(); return { type: "NEW_DSA", kind: "graph", line }; }
    if (word === "new" && isIdent(next1, "tree")) { requireGroup("dsa", "new tree", line); advance(); advance(); return { type: "NEW_DSA", kind: "tree", line }; }
    if (word === "new" && isIdent(next1, "trie")) { requireGroup("dsa", "new trie", line); advance(); advance(); return { type: "NEW_DSA", kind: "trie", line }; }
    if (word === "new" && isIdent(next1, "groups") && isIdent(peek(2), "of")) { requireGroup("dsa", "new groups of", line); advance(); advance(); advance(); return { type: "NEW_GROUPS_OF", sizeNode: parsePhraseOperand(line), line }; }

    if (word === "pop" && isIdent(next1, "front") && isIdent(peek(2), "from")) { requireGroup("dsa", "pop front from", line); advance(); advance(); advance(); return { type: "DSA_POP", op: "popFront", target: parsePhraseOperand(line), line }; }
    if (word === "pop" && isIdent(next1, "back") && isIdent(peek(2), "from")) { requireGroup("dsa", "pop back from", line); advance(); advance(); advance(); return { type: "DSA_POP", op: "popBack", target: parsePhraseOperand(line), line }; }
    if (word === "pop" && isIdent(next1, "from")) { requireGroup("dsa", "pop from", line); advance(); advance(); return { type: "DSA_POP", op: "popStack", target: parsePhraseOperand(line), line }; }
    if (word === "dequeue" && isIdent(next1, "from")) { requireGroup("dsa", "dequeue from", line); advance(); advance(); return { type: "DSA_POP", op: "dequeue", target: parsePhraseOperand(line), line }; }
    if (word === "take" && isIdent(next1, "smallest") && isIdent(peek(2), "from")) { requireGroup("dsa", "take smallest from", line); advance(); advance(); advance(); return { type: "DSA_POP", op: "takeSmallest", target: parsePhraseOperand(line), line }; }
    if (word === "take" && isIdent(next1, "largest") && isIdent(peek(2), "from")) { requireGroup("dsa", "take largest from", line); advance(); advance(); advance(); return { type: "DSA_POP", op: "takeLargest", target: parsePhraseOperand(line), line }; }

    if (word === "top" && isIdent(next1, "of")) { requireGroup("dsa", "top of", line); advance(); advance(); return { type: "DSA_PEEK", op: "topStack", target: parsePhraseOperand(line), line }; }
    if (word === "front" && isIdent(next1, "of")) { requireGroup("dsa", "front of", line); advance(); advance(); return { type: "DSA_PEEK", op: "frontQueue", target: parsePhraseOperand(line), line }; }
    if (word === "peek" && isIdent(next1, "smallest") && isIdent(peek(2), "of")) { requireGroup("dsa", "peek smallest of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "peekSmallest", target: parsePhraseOperand(line), line }; }
    if (word === "peek" && isIdent(next1, "largest") && isIdent(peek(2), "of")) { requireGroup("dsa", "peek largest of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "peekLargest", target: parsePhraseOperand(line), line }; }
    if (word === "middle" && isIdent(next1, "of")) { requireGroup("dsa", "middle of", line); advance(); advance(); return { type: "DSA_PEEK", op: "middleList", target: parsePhraseOperand(line), line }; }
    if (word === "has" && isIdent(next1, "loop")) { requireGroup("dsa", "has loop", line); advance(); advance(); return { type: "DSA_PEEK", op: "hasLoop", target: parsePhraseOperand(line), line }; }
    if (word === "has" && isIdent(next1, "cycle")) { requireGroup("dsa", "has cycle", line); advance(); advance(); return { type: "DSA_PEEK", op: "hasCycle", target: parsePhraseOperand(line), line }; }
    if (word === "height" && isIdent(next1, "of")) { requireGroup("dsa", "height of", line); advance(); advance(); return { type: "DSA_PEEK", op: "heightTree", target: parsePhraseOperand(line), line }; }
    if (word === "inorder" && isIdent(next1, "of")) { requireGroup("dsa", "inorder of", line); advance(); advance(); return { type: "DSA_PEEK", op: "inorder", target: parsePhraseOperand(line), line }; }
    if (word === "preorder" && isIdent(next1, "of")) { requireGroup("dsa", "preorder of", line); advance(); advance(); return { type: "DSA_PEEK", op: "preorder", target: parsePhraseOperand(line), line }; }
    if (word === "postorder" && isIdent(next1, "of")) { requireGroup("dsa", "postorder of", line); advance(); advance(); return { type: "DSA_PEEK", op: "postorder", target: parsePhraseOperand(line), line }; }
    if (word === "level" && isIdent(next1, "order") && isIdent(peek(2), "of")) { requireGroup("dsa", "level order of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "levelOrder", target: parsePhraseOperand(line), line }; }
    if (word === "nodes" && isIdent(next1, "of")) { requireGroup("dsa", "nodes of", line); advance(); advance(); return { type: "DSA_PEEK", op: "nodesGraph", target: parsePhraseOperand(line), line }; }
    if (word === "edges" && isIdent(next1, "of")) { requireGroup("dsa", "edges of", line); advance(); advance(); return { type: "DSA_PEEK", op: "edgesGraph", target: parsePhraseOperand(line), line }; }
    if (word === "group" && isIdent(next1, "count") && isIdent(peek(2), "of")) { requireGroup("dsa", "group count of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "groupCount", target: parsePhraseOperand(line), line }; }
    if (word === "topological" && isIdent(next1, "order") && isIdent(peek(2), "of")) { requireGroup("dsa", "topological order of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "topoOrder", target: parsePhraseOperand(line), line }; }
    if (word === "connected" && isIdent(next1, "parts") && isIdent(peek(2), "of")) { requireGroup("dsa", "connected parts of", line); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "connectedParts", target: parsePhraseOperand(line), line }; }
    if (word === "minimum" && isIdent(next1, "spanning") && isIdent(peek(2), "tree") && isIdent(peek(3), "of")) { requireGroup("dsa", "minimum spanning tree of", line); advance(); advance(); advance(); advance(); return { type: "DSA_PEEK", op: "mst", target: parsePhraseOperand(line), line }; }

    if ((word === "neighbors" || word === "degree") && isIdent(next1, "of")) {
      requireGroup("dsa", `${word} of`, line);
      advance(); advance();
      const nodeVal = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError(`Expected 'in' in '${word} of "a" in [g]'.`, line, "Parser");
      advance();
      return { type: "DSA_GRAPH_NODE_QUERY", op: word, nodeVal, graphNode: parsePhraseOperand(line), line };
    }
    if (word === "search" && isPhraseStartToken(next1)) {
      requireGroup("dsa", "search ... in", line);
      advance();
      const valNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'search 5 in [t]'.", line, "Parser");
      advance();
      return { type: "DSA_SEARCH_TREE", valNode, treeNode: parsePhraseOperand(line), line };
    }
    if (word === "words" && isIdent(next1, "with") && isIdent(peek(2), "prefix")) {
      requireGroup("dsa", "words with prefix", line);
      advance(); advance(); advance();
      const prefixNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'words with prefix \"ca\" in [tr]'.", line, "Parser");
      advance();
      return { type: "DSA_TRIE_WORDS", prefixNode, trieNode: parsePhraseOperand(line), line };
    }
    if (word === "order" && isIdent(next1, "of")) {
      requireGroup("dsa", "order of ... by", line);
      advance(); advance();
      const graphNode = withStopWords(["from"], () => parsePhraseOperand(line));
      expectIdent("from", "Expected 'from' in 'order of [g] from \"a\" by breadth first'.", line);
      const startNode = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'order of [g] from \"a\" by breadth first'.", line);
      let order: "bfs" | "dfs" = "bfs";
      if (isIdent(peek(), "breadth") && isIdent(peek(1), "first")) { advance(); advance(); order = "bfs"; }
      else if (isIdent(peek(), "depth") && isIdent(peek(1), "first")) { advance(); advance(); order = "dfs"; }
      else throw new LanguageError("Expected 'breadth first' or 'depth first'.", line, "Parser");
      return { type: "DSA_TRAVERSAL", order, graphNode, startNode, line };
    }
    if (word === "shortest" && isIdent(next1, "path") && isIdent(peek(2), "from")) {
      requireGroup("dsa", "shortest path from", line);
      advance(); advance(); advance();
      const fromNode = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'shortest path from \"a\" to \"b\" in [g]'.", line);
      const toNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'shortest path ... in [g]'.", line, "Parser");
      advance();
      return { type: "DSA_PATH", mode: "path", fromNode, toNode, graphNode: parsePhraseOperand(line), line };
    }
    if (word === "distance" && isIdent(next1, "from")) {
      requireGroup("dsa", "distance from", line);
      advance(); advance();
      const fromNode = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'distance from \"a\" to \"b\" in [g]'.", line);
      const toNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'distance ... in [g]'.", line, "Parser");
      advance();
      return { type: "DSA_PATH", mode: "distance", fromNode, toNode, graphNode: parsePhraseOperand(line), line };
    }
    if (word === "binary" && isIdent(next1, "search") && peek(2)?.type === "FOR") {
      requireGroup("dsa", "binary search for", line);
      advance(); advance(); advance();
      const needle = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'binary search for 5 in [sorted]'.", line, "Parser");
      advance();
      return { type: "ALGO_BINARY_SEARCH", needle, listNode: parsePhraseOperand(line), line };
    }
    if (word === "longest" && isIdent(next1, "common") && isIdent(peek(2), "subsequence") && isIdent(peek(3), "of")) {
      requireGroup("dsa", "longest common subsequence of", line);
      advance(); advance(); advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'longest common subsequence of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "ALGO_SEQ_PAIR", op: "lcs", a, b: parsePhraseOperand(line), line };
    }
    if (word === "edit" && isIdent(next1, "distance") && isIdent(peek(2), "between")) {
      requireGroup("dsa", "edit distance between", line);
      advance(); advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'edit distance between [a] and [b]'.", line, "Parser");
      advance();
      return { type: "ALGO_SEQ_PAIR", op: "editDistance", a, b: parsePhraseOperand(line), line };
    }
    if (word === "longest" && isIdent(next1, "increasing") && isIdent(peek(2), "run") && peek(3)?.type === "IN") {
      requireGroup("dsa", "longest increasing run in", line);
      advance(); advance(); advance(); advance();
      return { type: "ALGO_LIST", op: "lis", target: parsePhraseOperand(line), line };
    }
    if (word === "prefix" && isIdent(next1, "sums") && isIdent(peek(2), "of")) {
      requireGroup("dsa", "prefix sums of", line);
      advance(); advance(); advance();
      return { type: "ALGO_LIST", op: "prefixSums", target: parsePhraseOperand(line), line };
    }
    if (word === "maximum" && isIdent(next1, "subarray") && isIdent(peek(2), "sum") && isIdent(peek(3), "of")) {
      requireGroup("dsa", "maximum subarray sum of", line);
      advance(); advance(); advance(); advance();
      return { type: "ALGO_LIST", op: "maxSubarray", target: parsePhraseOperand(line), line };
    }
    if (word === "count" && isIdent(next1, "ways") && isIdent(peek(2), "to") && isIdent(peek(3), "make")) {
      requireGroup("dsa", "count ways to make", line);
      advance(); advance(); advance(); advance();
      const targetNode = withStopWords(["from"], () => parsePhraseOperand(line));
      expectIdent("from", "Expected 'from' in 'count ways to make [target] from [coins]'.", line);
      return { type: "ALGO_COIN_WAYS", targetNode, coinsNode: parsePhraseOperand(line), line };
    }

    // Phase 2 (v14): Data & Tables expressions (group: data)
    if (word === "load" && isIdent(next1, "sample")) {
      requireGroup("data", "load sample", line);
      advance();
      advance();
      return { type: "LOAD_SAMPLE", nameNode: parsePhraseOperand(line), line };
    }
    if (word === "load" && isIdent(next1, "csv")) {
      requireGroup("data", "load csv", line);
      advance();
      advance();
      if (isIdent(peek(), "from")) {
        advance();
        if (peek()?.type === "LT") {
          advance();
          let url = "";
          while (peek() && peek()!.type !== "GT" && peek()!.type !== "NEWLINE") {
            const t = advance();
            url += t.raw ?? String(t.value);
          }
          if (!peek() || peek()!.type !== "GT") {
            throw new LanguageError("Missing closing '>' in 'load csv from <https://...>'.", line, "Parser");
          }
          advance();
          return { type: "LOAD_CSV_URL", url: url.trim(), line };
        }
        if (peek()?.type === "STRING") {
          return { type: "LOAD_CSV_URL", url: String(advance().value).trim(), line };
        }
        throw new LanguageError("Expected '<https://...>' or quoted URL after 'load csv from'.", line, "Parser");
      }
      return { type: "LOAD_CSV_FILE", line };
    }
    if (word === "table" && isIdent(next1, "from")) {
      requireGroup("data", "table from", line);
      advance();
      advance();
      return { type: "TABLE_FROM", listNode: parsePhraseOperand(line), line };
    }
    if (word === "table" && isIdent(next1, "with") && isIdent(peek(2), "columns")) {
      requireGroup("data", "table with columns", line);
      advance();
      advance();
      advance();
      const colNodes: ExprNode[] = [];
      while (true) {
        colNodes.push(withStopWords(["to"], () => parsePhraseOperand(line)));
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      return { type: "TABLE_WITH_COLS", colNodes, line };
    }
    if ((word === "head" || word === "tail") && isIdent(next1, "of")) {
      requireGroup("data", `${word} of`, line);
      advance();
      advance();
      const target = parsePhraseOperand(line);
      let countNode: ExprNode | null = null;
      const aft = peek();
      if (
        aft &&
        aft.line === line &&
        !isEndBoundary(aft) &&
        (aft.type === "INT" || aft.type === "FLOAT" || (aft.type === "LBRACKET" && aft.spaceBefore))
      ) {
        countNode = parsePhraseOperand(line);
      }
      return { type: word === "head" ? "HEAD_OF" : "TAIL_OF", target, countNode, line };
    }
    if (word === "columns" && isIdent(next1, "of")) {
      requireGroup("data", "columns of", line);
      advance();
      advance();
      return { type: "COLUMNS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "describe" && isPhraseStartToken(next1)) {
      requireGroup("data", "describe", line);
      advance();
      return { type: "DESCRIBE_TABLE", target: parsePhraseOperand(line), line };
    }
    if (word === "rows" && isIdent(next1, "of")) {
      requireGroup("data", "rows of ... where", line);
      advance();
      advance();
      const target = withStopWords(["where"], () => parsePhraseOperand(line));
      expectIdent("where", "Expected 'where' in 'rows of [t] where age > 30'.", line);
      const condNode = parseExpression(line);
      return { type: "ROWS_WHERE", target, condNode, line };
    }
    if (word === "select" && isPhraseStartToken(next1)) {
      requireGroup("data", "select ... from", line);
      advance();
      const colNodes: ExprNode[] = [];
      while (true) {
        colNodes.push(withStopWords(["from"], () => parsePhraseOperand(line)));
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      expectIdent("from", "Expected 'from' in 'select \"a\", \"b\" from [t]'.", line);
      return { type: "SELECT_COLS", colNodes, target: parsePhraseOperand(line), line };
    }
    if (word === "missing" && next1?.type === "IN") {
      requireGroup("data", "missing in", line);
      advance();
      advance();
      return { type: "MISSING_IN", target: parsePhraseOperand(line), line };
    }
    if (word === "drop" && isIdent(next1, "missing")) {
      requireGroup("data", "drop missing from", line);
      advance();
      advance();
      expectIdent("from", "Expected 'from' in 'drop missing from [t]'.", line);
      return { type: "DROP_MISSING", target: parsePhraseOperand(line), line };
    }
    if (word === "fill" && isIdent(next1, "missing")) {
      requireGroup("data", "fill missing in ... with", line);
      advance();
      advance();
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'fill missing in [t] with 0'.", line, "Parser");
      }
      advance();
      const target = withStopWords(["with"], () => parsePhraseOperand(line));
      expectIdent("with", "Expected 'with' in 'fill missing in [t] with 0'.", line);
      return { type: "FILL_MISSING", target, fillNode: parsePhraseOperand(line), line };
    }
    if (word === "unique" && isIdent(next1, "values") && isIdent(peek(2), "of")) {
      requireGroup("data", "unique values of ... in", line);
      advance();
      advance();
      advance();
      const colNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'unique values of \"city\" in [t]'.", line, "Parser");
      }
      advance();
      return { type: "UNIQUE_VALUES_OF", colNode, target: parsePhraseOperand(line), line };
    }
    if (word === "remove" && isIdent(next1, "duplicates")) {
      requireGroup("data", "remove duplicates from", line);
      advance();
      advance();
      expectIdent("from", "Expected 'from' in 'remove duplicates from [t]'.", line);
      return { type: "REMOVE_DUPLICATES", target: parsePhraseOperand(line), line };
    }
    if (word === "group" && isPhraseStartToken(next1)) {
      requireGroup("data", "group ... by ... giving", line);
      advance();
      const target = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'group [t] by \"city\" giving average of \"age\"'.", line);
      const groupColNode = withStopWords(["giving"], () => parsePhraseOperand(line));
      expectIdent("giving", "Expected 'giving' in 'group [t] by \"city\" giving average of \"age\"'.", line);
      const aggTok = peek();
      const aggWord = aggTok && aggTok.type === "IDENTIFIER" ? String(aggTok.value) : "";
      if (!["average", "sum", "count", "smallest", "largest", "median"].includes(aggWord)) {
        throw new LanguageError(
          "Expected average, sum, count, smallest, largest, or median after 'giving'.",
          line,
          "Parser",
        );
      }
      advance();
      let aggColNode: ExprNode | null = null;
      if (isIdent(peek(), "of")) {
        advance();
        aggColNode = parsePhraseOperand(line);
      } else if (aggWord !== "count") {
        throw new LanguageError(`Expected 'of \"column\"' after '${aggWord}' in 'group ... giving'.`, line, "Parser");
      }
      return {
        type: "GROUP_BY_GIVING",
        target,
        groupColNode,
        aggOp: aggWord as TableAggOp,
        aggColNode,
        line,
      };
    }

    // Creation / conversion keywords
    if (word === "map" && isPhraseStartToken(next1)) {
      advance();
      const fnNode = withStopWords(["over"], () => parsePhraseOperand(line));
      expectIdent("over", "Expected 'over' in 'map [fn] over [list]'.", line);
      return { type: "MAP_OVER", fnNode, target: parsePhraseOperand(line), line };
    }
    if (word === "filter" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["using"], () => parsePhraseOperand(line));
      expectIdent("using", "Expected 'using' in 'filter [list] using [fn]'.", line);
      return { type: "FILTER_USING", target, fnNode: parsePhraseOperand(line), line };
    }
    if (word === "reduce" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["using"], () => parsePhraseOperand(line));
      expectIdent("using", "Expected 'using' in 'reduce [list] using [fn] [from init]'.", line);
      const fnNode = withStopWords(["from"], () => parsePhraseOperand(line));
      let initNode: ExprNode | null = null;
      if (isIdent(peek(), "from")) {
        advance();
        initNode = parsePhraseOperand(line);
      }
      return { type: "REDUCE_USING", target, fnNode, initNode, line };
    }
    if (word === "next" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "NEXT_OF_GEN", genNode: parsePhraseOperand(line), line };
    }
    if (word === "kind" && isIdent(next1, "of") && peek(2)?.type === "ERROR_KW") {
      if (!getInsideFail()) {
        throw new LanguageError("'kind of error' can only be used inside a 'fail' block.", line, "Parser");
      }
      advance();
      advance();
      advance();
      return { type: "ERROR_KIND_REF", line };
    }
    if (word === "count" && peek(1)?.type === "LBRACKET") {
      // Check if followed by `by` (table count [t] by "col") or `where` (count [nums] where [f])
      let off = 1;
      let d = 0;
      while (peek(off)) {
        const t = peek(off)!.type;
        if (t === "LBRACKET") d++;
        else if (t === "RBRACKET") {
          d--;
          if (d === 0) {
            off++;
            break;
          }
        }
        off++;
      }
      if (isIdent(peek(off), "by")) {
        requireGroup("data", "count [t] by", line);
        advance();
        const target = withStopWords(["by"], () => parsePhraseOperand(line));
        expectIdent("by", "Expected 'by' in 'count [t] by \"city\"'.", line);
        return { type: "COUNT_BY", target, groupColNode: parsePhraseOperand(line), line };
      }
      if (isIdent(peek(off), "where")) {
        advance();
        const target = withStopWords(["where"], () => parsePhraseOperand(line));
        expectIdent("where", "Expected 'where' in 'count [nums] where [fn]'.", line);
        return { type: "COUNT_WHERE_FN", target, fnNode: parsePhraseOperand(line), line };
      }
    }
    if ((word === "any" || word === "all") && peek(1)?.type === "LBRACKET") {
      let off = 1;
      let d = 0;
      while (peek(off)) {
        const t = peek(off)!.type;
        if (t === "LBRACKET") d++;
        else if (t === "RBRACKET") {
          d--;
          if (d === 0) {
            off++;
            break;
          }
        }
        off++;
      }
      if (isIdent(peek(off), "where")) {
        advance();
        const target = withStopWords(["where"], () => parsePhraseOperand(line));
        expectIdent("where", `Expected 'where' in '${word} [nums] where [fn]'.`, line);
        return { type: "QUANTIFIER_FN", quant: word as "any" | "all", target, fnNode: parsePhraseOperand(line), line };
      }
    }
    if (word === "take" && !(isIdent(next1, "first") || isIdent(next1, "last")) && isPhraseStartToken(next1)) {
      advance();
      const countNode = withStopWords(["from"], () => parsePhraseOperand(line));
      expectIdent("from", "Expected 'from' in 'take N from [gen]'.", line);
      return { type: "TAKE_FROM_GEN", countNode, genNode: parsePhraseOperand(line), line };
    }
    if (word === "after" && isPhraseStartToken(next1) && parseLambdaBlock) {
      advance();
      const secondsNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(line));
      if (!isIdent(peek(), "second") && !isIdent(peek(), "seconds")) {
        throw new LanguageError("Expected 'seconds' (or 'second') in 'after N seconds do ...'.", line, "Parser");
      }
      advance();
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'after N seconds do ...'.", line, "Parser");
      }
      advance();
      const body = parseLambdaBlock("'after' timer", line);
      return { type: "AFTER_DO_EXPR", secondsNode, body, line };
    }
    if (word === "every" && isPhraseStartToken(next1) && parseLambdaBlock) {
      advance();
      const secondsNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(line));
      if (!isIdent(peek(), "second") && !isIdent(peek(), "seconds")) {
        throw new LanguageError("Expected 'seconds' (or 'second') in 'every N seconds do ...'.", line, "Parser");
      }
      advance();
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'every N seconds do ...'.", line, "Parser");
      }
      advance();
      const body = parseLambdaBlock("'every' timer", line);
      let untilNode: ExprNode | null = null;
      if (isIdent(peek(), "until")) {
        advance();
        untilNode = parseExpression(line);
      }
      return { type: "EVERY_DO_EXPR", secondsNode, body, untilNode, line };
    }
    if (word === "new" && isIdent(next1, "set")) {
      advance();
      advance();
      return { type: "NEW_SET", line };
    }
    if (word === "new" && isIdent(next1, "dictionary")) {
      advance();
      advance();
      return { type: "NEW_DICT", line };
    }
    if (word === "new" && isIdent(next1, "list") && isIdent(peek(2), "of") && isIdent(peek(3), "size")) {
      advance(); advance(); advance(); advance();
      const sizeNode = withStopWords(["filled"], () => parsePhraseOperand(line));
      expectIdent("filled", "Expected 'filled with' in 'new list of size N filled with V'.", line);
      expectIdent("with", "Expected 'with' in 'new list of size N filled with V'.", line);
      const fillNode = parsePhraseOperand(line);
      return { type: "NEW_LIST_FILLED", sizeNode, fillNode, line };
    }
    if (word === "new" && isIdent(next1, "grid")) {
      advance(); advance();
      const rowsNode = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'new grid R by C filled with V'.", line);
      const colsNode = withStopWords(["filled"], () => parsePhraseOperand(line));
      expectIdent("filled", "Expected 'filled with' in 'new grid R by C filled with V'.", line);
      expectIdent("with", "Expected 'with' in 'new grid R by C filled with V'.", line);
      const fillNode = parsePhraseOperand(line);
      return { type: "NEW_GRID_FILLED", rowsNode, colsNode, fillNode, line };
    }
    if (word === "nothing") {
      advance();
      return { type: "NOTHING_LITERAL", line };
    }
    if (word === "pi") {
      advance();
      return { type: "CONST_PI", line };
    }
    if (word === "infinity") {
      advance();
      return { type: "CONST_INF", line };
    }
    if (word === "today") {
      advance();
      return { type: "TODAY", line };
    }
    if (word === "current" && isIdent(next1, "time")) {
      advance();
      advance();
      return { type: "CURRENT_TIME", line };
    }
    if (word === "type" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "TYPE_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "shuffled" && isPhraseStartToken(next1)) {
      advance();
      return { type: "SHUFFLED_COPY", target: parsePhraseOperand(line), line };
    }
    if (word === "random" && isIdent(next1, "item") && isIdent(peek(2), "of")) {
      advance(); advance(); advance();
      return { type: "RANDOM_ITEM_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "combine" && isIdent(next1, "rows") && isIdent(peek(2), "of")) {
      requireGroup("data", "combine rows of", line);
      advance();
      advance();
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") {
        throw new LanguageError("Expected 'and' in 'combine rows of [a] and [b]'.", line, "Parser");
      }
      advance();
      return { type: "COMBINE_ROWS", left, right: parsePhraseOperand(line), line };
    }
    if (word === "combine" && isPhraseStartToken(next1)) {
      advance();
      const left = withStopWords(["with"], () => parsePhraseOperand(line));
      expectIdent("with", "Expected 'with' in 'combine [a] with [b]'.", line);
      return { type: "COMBINE_WITH", left, right: parsePhraseOperand(line), line };
    }
    if (word === "chunk" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'chunk [nums] by 3'.", line);
      return { type: "CHUNK_BY", target, sizeNode: parsePhraseOperand(line), line };
    }
    if (word === "rotate" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'rotate [nums] by 2'.", line);
      return { type: "ROTATE_BY", target, amountNode: parsePhraseOperand(line), line };
    }
    if (word === "row" && isPhraseStartToken(next1)) {
      advance();
      const rowNode = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", "Expected 'of' in 'row N of [grid]'.", line);
      return { type: "ROW_OF", rowNode, target: parsePhraseOperand(line), line };
    }
    if (word === "size" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "SIZE_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "product" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "PRODUCT_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "median" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "MEDIAN_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "most" && isIdent(next1, "common") && peek(2)?.type === "IN") {
      advance(); advance(); advance();
      return { type: "MOST_COMMON_IN", target: parsePhraseOperand(line), line };
    }
    if (word === "running" && isIdent(next1, "total") && isIdent(peek(2), "of")) {
      advance(); advance(); advance();
      return { type: "RUNNING_TOTAL_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "uppercase" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "TEXT_OP", op: "uppercase", target: parsePhraseOperand(line), line };
    }
    if (word === "lowercase" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "TEXT_OP", op: "lowercase", target: parsePhraseOperand(line), line };
    }
    if (word === "trimmed" && isPhraseStartToken(next1)) {
      advance();
      return { type: "TEXT_OP", op: "trimmed", target: parsePhraseOperand(line), line };
    }
    if (word === "words" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "TEXT_OP", op: "words", target: parsePhraseOperand(line), line };
    }
    if (word === "characters" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "TEXT_OP", op: "characters", target: parsePhraseOperand(line), line };
    }
    if (word === "lines" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "TEXT_OP", op: "lines", target: parsePhraseOperand(line), line };
    }
    if (word === "floor" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "MATH_UNARY", op: "floor", target: parsePhraseOperand(line), line };
    }
    if (word === "ceiling" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "MATH_UNARY", op: "ceiling", target: parsePhraseOperand(line), line };
    }
    if (word === "sign" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "MATH_UNARY", op: "sign", target: parsePhraseOperand(line), line };
    }
    if (word === "log" && isIdent(next1, "of")) {
      advance(); advance();
      const valueNode = withStopWords(["base"], () => parsePhraseOperand(line));
      let baseNode: ExprNode | null = null;
      if (isIdent(peek(), "base")) {
        advance();
        baseNode = parsePhraseOperand(line);
      }
      return { type: "LOG_OF", valueNode, baseNode, line };
    }
    if (word === "lcm" && isIdent(next1, "of")) {
      advance(); advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'lcm of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "LCM_OF", a, b: parsePhraseOperand(line), line };
    }
    if (word === "sum" && isIdent(next1, "of") && isIdent(peek(2), "digits") && isIdent(peek(3), "of")) {
      advance(); advance(); advance(); advance();
      return { type: "SUM_OF_DIGITS", n: parsePhraseOperand(line), line };
    }
    if (word === "binary" && isIdent(next1, "of")) {
      advance(); advance();
      return { type: "BINARY_OF", n: parsePhraseOperand(line), line };
    }
    if (word === "from" && isIdent(next1, "binary")) {
      advance(); advance();
      return { type: "FROM_BINARY", textNode: parsePhraseOperand(line), line };
    }
    if (word === "set" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "SET_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "list" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "LIST_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "dictionary" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "DICT_OF", target: parsePhraseOperand(line), line };
    }

    // Dictionary helpers
    if (word === "keys" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "KEYS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "values" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "VALUES_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "pairs" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "PAIRS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "copy" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "COPY_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "drop" && isIdent(next1, "first")) {
      advance();
      advance();
      const countNode = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", "Expected 'of' in 'drop first N of [list]'.", line);
      return { type: "SKIP_FIRST_KW", countNode, target: parsePhraseOperand(line), line };
    }
    if (word === "value" && isIdent(next1, "of")) {
      throw new LanguageError(
        "'value of ... otherwise' was renamed to 'look up'. Example: look up \"bob\" in [ages] otherwise 0",
        line,
        "Parser",
      );
    }
    if (word === "look" && isIdent(next1, "up")) {
      advance();
      advance();
      const keyNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'look up [key] in [dict] otherwise [default]'.", line, "Parser");
      }
      advance();
      const target = withStopWords(["otherwise"], () => parsePhraseOperand(line));
      expectIdent("otherwise", "Expected 'otherwise' in 'look up [key] in [dict] otherwise [default]'.", line);
      const fallbackNode = parsePhraseOperand(line);
      return { type: "VALUE_OF_IN", keyNode, target, fallbackNode, line };
    }
    if (word === "merge" && next1 && next1.type !== "EQUALS" && next1.type !== "COMPOUND_ASSIGN" && next1.type !== "LPAREN") {
      if (isPhraseStartToken(next1)) {
        advance();
        const left = withStopWords(["with"], () => parsePhraseOperand(line));
        expectIdent("with", "Expected 'with' in 'merge [a] with [b]'.", line);
        const right = parsePhraseOperand(line);
        return { type: "MERGE_WITH", left, right, line };
      }
    }

    // English built-in forms
    if (word === "length" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "LENGTH_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "sum" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "SUM_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "average" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "AVG_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "smallest" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "MIN_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "largest" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "MAX_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "absolute" && isIdent(next1, "value") && isIdent(peek(2), "of")) {
      advance();
      advance();
      advance();
      return { type: "ABS_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "square" && isIdent(next1, "root") && isIdent(peek(2), "of")) {
      advance();
      advance();
      advance();
      return { type: "SQRT", operand: parsePhraseOperand(line), line };
    }
    if (word === "round" && isPhraseStartToken(next1)) {
      advance();
      const valueNode = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'round [x] to 2 places'.", line);
      const placesNode = withStopWords(["places", "place"], () => parsePhraseOperand(line));
      if (isIdent(peek(), "places") || isIdent(peek(), "place")) advance();
      return { type: "ROUND_TO", valueNode, placesNode, line };
    }
    if (word === "sorted" && isPhraseStartToken(next1)) {
      advance();
      const target = parsePhraseOperand(line);
      let descending = false;
      if (isIdent(peek(), "descending")) {
        advance();
        descending = true;
      }
      return { type: "SORTED_COPY", target, descending, line };
    }
    if (word === "reversed" && isPhraseStartToken(next1)) {
      advance();
      return { type: "REVERSED_COPY", target: parsePhraseOperand(line), line };
    }
    if (word === "numbers" && isIdent(next1, "from")) {
      advance();
      advance();
      const start = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'numbers from 1 to 5'.", line);
      const end = parsePhraseOperand(line);
      return { type: "NUMBERS_FROM", start, end, line };
    }
    if (word === "random" && isIdent(next1, "integer") && isIdent(peek(2), "from")) {
      advance();
      advance();
      advance();
      const start = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'random integer from 1 to 6'.", line);
      const end = parsePhraseOperand(line);
      return { type: "RAND_INT_FROM", start, end, line };
    }
    if (word === "random" && isIdent(next1, "number") && isIdent(peek(2), "from")) {
      advance();
      advance();
      advance();
      const start = withStopWords(["to"], () => parsePhraseOperand(line));
      expectIdent("to", "Expected 'to' in 'random number from 0 to 1'.", line);
      const end = parsePhraseOperand(line);
      return { type: "RAND_NUM_FROM", start, end, line };
    }

    // Set word forms
    if (word === "union" && isIdent(next1, "of")) {
      advance();
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'union of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "SET_OP", op: "union", left, right: parsePhraseOperand(line), line };
    }
    if (word === "intersection" && isIdent(next1, "of")) {
      advance();
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'intersection of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "SET_OP", op: "intersection", left, right: parsePhraseOperand(line), line };
    }
    if (word === "difference" && isIdent(next1, "of")) {
      advance();
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'difference of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "SET_OP", op: "difference", left, right: parsePhraseOperand(line), line };
    }
    if (word === "symmetric" && isIdent(next1, "difference") && isIdent(peek(2), "of")) {
      advance();
      advance();
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") {
        throw new LanguageError("Expected 'and' in 'symmetric difference of [a] and [b]'.", line, "Parser");
      }
      advance();
      return { type: "SET_OP", op: "symdiff", left, right: parsePhraseOperand(line), line };
    }

    // List / string / problem-solving keywords
    if (word === "first" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "FIRST_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "last" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "LAST_OF", target: parsePhraseOperand(line), line };
    }
    if (word === "empty" && isPhraseStartToken(next1)) {
      advance();
      return { type: "EMPTY_CHECK", target: parsePhraseOperand(line), line };
    }
    if (word === "find" && isIdent(next1, "first") && peek(2)?.type === "IDENTIFIER" && peek(3)?.type === "IN") {
      advance(); advance();
      const varName = String(advance().value);
      validateCamelCase(varName, line, "variable name");
      advance(); // consume 'in'
      const iterNode = withStopWords(["where"], () => parsePhraseOperand(line));
      expectIdent("where", `Expected 'where' in 'find first ${varName} in [list] where ...'.`, line);
      const condNode = parseExpression(line);
      return { type: "FIND_FIRST_WHERE", varName, iterNode, condNode, line };
    }
    if (word === "find" && isIdent(next1, "all")) {
      advance();
      advance();
      const needle = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'find all x in [list]'.", line, "Parser");
      advance();
      return { type: "FIND_ALL_IN", needle, target: parsePhraseOperand(line), line };
    }
    if (word === "find" && isPhraseStartToken(next1)) {
      advance();
      const needle = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'find x in [list]'.", line, "Parser");
      advance();
      return { type: "FIND_IN", needle, target: parsePhraseOperand(line), line };
    }
    if (word === "count" && isPhraseStartToken(next1)) {
      advance();
      const needle = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'count x in [list]'.", line, "Parser");
      advance();
      return { type: "COUNT_IN", needle, target: parsePhraseOperand(line), line };
    }
    if (word === "replace" && isIdent(next1, "all")) {
      advance();
      advance();
      const oldNode = withStopWords(["with"], () => parsePhraseOperand(line));
      expectIdent("with", "Expected 'with' in 'replace all \"a\" with \"b\" in [text]'.", line);
      const newNode = withStopWords(["in"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'replace all \"a\" with \"b\" in [text]'.", line, "Parser");
      }
      advance();
      const target = parsePhraseOperand(line);
      return { type: "REPLACE_ALL_STR", oldNode, newNode, target, line };
    }
    if (word === "slice" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["from", "to"], () => parsePhraseOperand(line));
      let start: ExprNode | null = null;
      let end: ExprNode | null = null;
      let step: ExprNode | null = null;
      if (isIdent(peek(), "from")) {
        advance();
        start = withStopWords(["to", "step"], () => parsePhraseOperand(line));
      }
      if (isIdent(peek(), "to")) {
        advance();
        end = withStopWords(["step"], () => parsePhraseOperand(line));
      }
      if (isIdent(peek(), "step")) {
        advance();
        step = parsePhraseOperand(line);
      }
      if (!start && !end && !step) {
        throw new LanguageError("Use 'slice [list] from 2 to 4', 'from 2', 'to 4', or 'step 2'.", line, "Parser");
      }
      return { type: "SLICE_KW", target, start, end, step, line };
    }
    if (word === "take" && (isIdent(next1, "first") || isIdent(next1, "last"))) {
      advance();
      const side = String(advance().value) as "first" | "last";
      const countNode = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", `Expected 'of' in 'take ${side} N of [list]'.`, line);
      return { type: "TAKE_KW", side, countNode, target: parsePhraseOperand(line), line };
    }
    // Comprehensions: each x in [nums] ..., each k, v in [ages] ..., each a in [listA], b in [listB] ...
    if (
      word === "each" &&
      next1 &&
      next1.type === "IDENTIFIER" &&
      ((peek(2) && peek(2)!.type === "IN") || (peek(2) && peek(2)!.type === "COMMA" && peek(3)?.type === "IDENTIFIER" && peek(4)?.type === "IN"))
    ) {
      advance();
      const bindings: ComprehensionBinding[] = [];
      while (true) {
        const vTok = peek();
        if (!vTok || vTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a variable name in 'each' comprehension.", line, "Parser");
        }
        const vName = String(vTok.value);
        validateCamelCase(vName, line, "variable name");
        advance();
        let valueVarName: string | undefined;
        if (peek() && peek()!.type === "COMMA" && peek(1)?.type === "IDENTIFIER" && peek(2)?.type === "IN") {
          advance();
          valueVarName = String(advance().value);
          validateCamelCase(valueVarName, line, "variable name");
        }
        if (!peek() || peek()!.type !== "IN") {
          throw new LanguageError("Expected 'in' in 'each' comprehension.", line, "Parser");
        }
        advance();
        const iterNode = withStopWords(["where", "give"], () => parsePhraseOperand(line));
        bindings.push({ varName: vName, valueVarName, iterNode });
        if (
          peek() &&
          peek()!.type === "COMMA" &&
          peek(1)?.type === "IDENTIFIER" &&
          (peek(2)?.type === "IN" || (peek(2)?.type === "COMMA" && peek(3)?.type === "IDENTIFIER" && peek(4)?.type === "IN"))
        ) {
          advance();
          continue;
        }
        break;
      }
      let whereNode: ExprNode | null = null;
      let giveNode: ExprNode | null = null;
      if (isIdent(peek(), "where")) {
        advance();
        whereNode = withStopWords(["give"], () => parseExpression(line));
      }
      if (isIdent(peek(), "give")) {
        advance();
        giveNode = parseExpression(line);
      }
      if (!whereNode && !giveNode && !bindings[0].valueVarName) {
        throw new LanguageError("Expected 'where' or 'give' in 'each' comprehension.", line, "Parser");
      }
      return { type: "COMPREHENSION", bindings, whereNode, giveNode, line };
    }
    if (word === "all" && !(next1 && next1.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN")) {
      throw new LanguageError(
        "'all' is used in three forms: 'find all x in [list]', 'remove all x from [list]', or 'all x in [list] where cond'.",
        line,
        "Parser",
      );
    }
    if ((word === "any" || word === "all") && next1 && next1.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN") {
      advance();
      const varName = String(advance().value);
      validateCamelCase(varName, line, "variable name");
      advance();
      const iterNode = withStopWords(["where"], () => parsePhraseOperand(line));
      expectIdent("where", `Expected 'where' in '${word} ${varName} in [list] where ...'.`, line);
      const condNode = parseExpression(line);
      return { type: word === "any" ? "ANY_WHERE" : "ALL_WHERE", varName, iterNode, condNode, line };
    }
    if (word === "flatten" && isPhraseStartToken(next1)) {
      advance();
      return { type: "FLATTEN", target: parsePhraseOperand(line), line };
    }
    if (word === "transpose" && isPhraseStartToken(next1)) {
      advance();
      return { type: "TRANSPOSE", target: parsePhraseOperand(line), line };
    }
    if (word === "column" && isPhraseStartToken(next1)) {
      advance();
      const colNode = withStopWords(["of"], () => parsePhraseOperand(line));
      expectIdent("of", "Expected 'of' in 'column N of [grid]'.", line);
      return { type: "COLUMN_OF", colNode, target: parsePhraseOperand(line), line };
    }
    if (word === "unique" && isPhraseStartToken(next1)) {
      advance();
      return { type: "UNIQUE", target: parsePhraseOperand(line), line };
    }
    if (word === "join" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["with"], () => parsePhraseOperand(line));
      expectIdent("with", "Expected 'with' in 'join [list] with \", \"' or 'join [a] with [b] on \"id\"'.", line);
      const second = withStopWords(["on"], () => parsePhraseOperand(line));
      if (isIdent(peek(), "on")) {
        requireGroup("data", "join ... with ... on", line);
        advance();
        return { type: "JOIN_TABLES", left: target, right: second, onColNode: parsePhraseOperand(line), line };
      }
      return { type: "JOIN_WITH", target, sepNode: second, line };
    }
    if (word === "split" && isPhraseStartToken(next1)) {
      advance();
      const target = withStopWords(["by"], () => parsePhraseOperand(line));
      expectIdent("by", "Expected 'by' in 'split [text] by \" \"'.", line);
      return { type: "SPLIT_BY", target, sepNode: parsePhraseOperand(line), line };
    }
    if (word === "zip" && isPhraseStartToken(next1)) {
      advance();
      const left = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'zip [a] and [b]'.", line, "Parser");
      advance();
      return { type: "ZIP_AND", left, right: parsePhraseOperand(line), line };
    }
    if (word === "gcd" && isIdent(next1, "of")) {
      advance();
      advance();
      const a = withStopWords(["and"], () => parsePhraseOperand(line));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'gcd of [a] and [b]'.", line, "Parser");
      advance();
      return { type: "GCD_OF", a, b: parsePhraseOperand(line), line };
    }
    if (word === "factorial" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "FACTORIAL_OF", n: parsePhraseOperand(line), line };
    }
    if (word === "digits" && isIdent(next1, "of")) {
      advance();
      advance();
      return { type: "DIGITS_OF", n: parsePhraseOperand(line), line };
    }
    // Generic English object/class field access: name of [rex], count of Dog, name of [rex.owner]
    if (isIdent(next1, "of") && !RESERVED_KEYWORDS.has(word) && isPhraseStartToken(peek(2))) {
      advance(); advance();
      return { type: "GET_PROP", target: parsePhraseOperand(line), propName: word, viaDot: false, line };
    }

    return null;
  }

  function isPhraseStartToken(tok: Token | null): boolean {
    if (!tok) return false;
    if (tok.type === "LBRACKET") return Boolean(tok.spaceBefore);
    if (tok.type === "LBRACE" || tok.type === "STRING" || tok.type === "TEMPLATE_STRING" || tok.type === "INT" || tok.type === "FLOAT" || tok.type === "BOOL") {
      return true;
    }
    if (tok.type === "MINUS" || tok.type === "PLUS") return Boolean(tok.spaceBefore);
    if (tok.type === "IDENTIFIER" && !isStopWord(tok)) {
      // Allow bare identifier so parsePhraseOperand emits helpful "did you mean [x]?"!
      return true;
    }
    return false;
  }

  function parsePrimary(lineNumber: number): ExprNode {
    const token = peek();

    if (isEndBoundary(token)) {
      throw new LanguageError(
        "Expected a value here (number, string, list, set, dict, True, False, variable, #var, @addr, or call).",
        lineNumber,
        "Parser",
      );
    }

    if (token!.type === "LBRACKET") {
      return parseListLiteralOrEvalBracket(advance().line);
    }

    // Outside block positions (do, then, else, try, fail ... do, name() =), '{' starts a set or dict literal!
    if (token!.type === "LBRACE") {
      return parseSetOrDictLiteral(advance().line);
    }

    if (token!.type === "HASH") {
      const hashTok = advance();
      const target = peek();
      if (!target || target.type !== "IDENTIFIER") {
        throw new LanguageError(
          `'#' can only be used on a variable name (got ${tokenLabel(target)}). Example: #value`,
          hashTok.line,
          "Parser",
        );
      }
      const addrName = String(target.value);
      validateCamelCase(addrName, hashTok.line, "variable name");
      advance();
      return { type: "ADDR_OF", name: addrName, line: hashTok.line };
    }

    if (token!.type === "AT") {
      const atTok = advance();
      return { type: "DEREF", operand: parsePostfix(atTok.line), line: atTok.line };
    }

    if (token!.type === "GET_TEMPLATE") {
      const getNode = parseGetTemplate(advance());
      const conv = tryReadConvertAs();
      if (conv) getNode.convertAs = conv;
      return getNode;
    }

    if (token!.type === "INT") {
      advance();
      return { type: "LITERAL", dataType: "int", value: Number(token!.value), raw: token!.raw ?? String(token!.value), line: token!.line };
    }
    if (token!.type === "FLOAT") {
      advance();
      return { type: "LITERAL", dataType: "float", value: Number(token!.value), raw: token!.raw ?? String(token!.value), line: token!.line };
    }
    if (token!.type === "STRING") {
      advance();
      return { type: "LITERAL", dataType: "str", value: String(token!.value), raw: String(token!.value), line: token!.line };
    }
    if (token!.type === "TEMPLATE_STRING") {
      advance();
      const parts = (token!.parts ?? []).map((p) =>
        p.kind === "text"
          ? { kind: "text" as const, value: p.value }
          : { kind: "expr" as const, node: parseSubExpression(p.raw, p.line, getInsideFail(), getActiveGroups(), getInsideClass ? getInsideClass() : false) },
      );
      return { type: "TEMPLATE_STR", parts, line: token!.line };
    }
    if (token!.type === "ERROR_KW") {
      if (!getInsideFail()) {
        throw new LanguageError(
          "'error' is a reserved word and can only be used inside a 'fail if error do' block.",
          token!.line,
          "Parser",
        );
      }
      advance();
      return { type: "ERROR_REF", line: token!.line };
    }
    if (token!.type === "BOOL") {
      advance();
      return { type: "LITERAL", dataType: "bool", value: Boolean(token!.value), raw: token!.raw ?? String(token!.value), line: token!.line };
    }

    if (token!.type === "SKIP" && isIdent(peek(1), "first")) {
      throw new LanguageError(
        "'skip first' was renamed to 'drop first' ('skip' is now only for loops). Example: drop first 2 of [nums]",
        token!.line,
        "Parser",
      );
    }

    if (token!.type === "IDENTIFIER") {
      const word = String(token!.value);
      const line = token!.line;
      const next1 = peek(1);

      // Phase v19: my, my field, my.field, my method(), parent method(), Trait method()
      if (word === "my") {
        if (!getInsideClass || !getInsideClass()) {
          throw new LanguageError("'my' can only be used inside a class or trait method.", line, "Parser");
        }
        advance();
        if (peek()?.type === "DOT") {
          return { type: "MY_REF", line };
        }
        const fldTok = peek();
        if (
          fldTok &&
          fldTok.type === "IDENTIFIER" &&
          !isStopWord(fldTok) &&
          !isEvalBracketFollower(fldTok) &&
          !/^(and|or|not|xor|nand|nor|xnor|is|in|to|from|with|by|at|of|as|when|where|give|until|then|else|do|otherwise|between)$/.test(String(fldTok.value))
        ) {
          const fname = String(advance().value);
          if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
            const callArgs = parseCallArgs(fname, fldTok.line);
            return {
              type: "ASK_CALL",
              target: { type: "MY_REF", line },
              methodName: fname,
              args: callArgs.map((a) => a.value),
              callArgs,
              mode: "dot",
              line: fldTok.line,
            };
          }
          return { type: "MY_REF", fieldName: fname, line };
        }
        return { type: "MY_REF", line };
      }
      if (word === "parent") {
        if (!getInsideClass || !getInsideClass()) {
          throw new LanguageError("'parent' can only be used inside a class method.", line, "Parser");
        }
        advance();
        const viaDot = peek()?.type === "DOT";
        if (viaDot) advance();
        const mTok = peek();
        if (!mTok || mTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a method name after 'parent' (e.g. parent bark() or parent created(...)).", line, "Parser");
        }
        const methodName = String(advance().value);
        let callArgs: CallArg[] = [];
        if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
          callArgs = parseCallArgs(methodName, mTok.line);
        }
        return { type: "PARENT_CALL", methodName, args: callArgs.map((a) => a.value), callArgs, viaDot, line };
      }
      // Explicit trait method call inside a class: Swim swim()
      if (/^[A-Z]/.test(word) && next1?.type === "IDENTIFIER" && peek(2)?.type === "LPAREN" && !peek(2)?.spaceBefore) {
        if (getInsideClass && getInsideClass()) {
          advance();
          const mTok = advance();
          const methodName = String(mTok.value);
          const callArgs = parseCallArgs(methodName, mTok.line);
          return { type: "TRAIT_CALL", traitName: word, methodName, args: callArgs.map((a) => a.value), callArgs, line };
        }
      }

      if (next1 && (next1.type === "PLUS_PLUS" || next1.type === "MINUS_MINUS")) {
        advance();
        throw new LanguageError(
          `'${String(next1.value)}' can only be used as a standalone statement (like '${word}${String(next1.value)}'), not inside an expression.`,
          next1.line,
          "Parser",
        );
      }
      if (next1 && next1.type === "FAT_ARROW") {
        if (word !== "_") validateCamelCase(word, line, "parameter name", getActiveGroups());
        advance();
        advance();
        return { type: "LAMBDA", paramSpecs: [{ name: word }], body: parseLambdaBody(line), line };
      }
      if (next1 && next1.type === "LPAREN") {
        advance();
        const callArgs = parseCallArgs(word, line);
        return { type: "CALL", name: word, args: callArgs.map((a) => a.value), callArgs, line };
      }

      const kwExpr = tryParseKeywordExpression(word, line);
      if (kwExpr) return kwExpr;

      if (word === "_") {
        throw new LanguageError(
          "'_' is an ignore slot and can't be read. Give the value a name (like 'x') if you need to use it.",
          line,
          "Parser",
          "syntax",
          token!.column,
        );
      }
      if (RESERVED_KEYWORDS.has(word)) {
        throw new LanguageError(`'${word}' is a keyword and can't be used as a name.`, line, "Parser", "syntax", token!.column);
      }
      advance();
      return { type: "VAR_REF", name: word, line };
    }

    if (token!.type === "LPAREN") {
      if (isParenLambdaStart()) {
        const paramSpecs = parseLambdaParams(token!.line);
        advance(); // '=>'
        return { type: "LAMBDA", paramSpecs, body: parseLambdaBody(token!.line), line: token!.line };
      }
      const openToken = advance();
      if (peek() && peek()!.type === "RPAREN") {
        throw new LanguageError("Empty parentheses '()' aren't a valid value.", openToken.line, "Parser");
      }
      const inner = withStopWords([], () => parseExpression(openToken.line));
      if (!peek() || peek()!.type !== "RPAREN") {
        throw new LanguageError(
          `Missing closing ')' for '(' on line ${openToken.line}.`,
          openToken.line,
          "Parser",
        );
      }
      advance();
      return inner;
    }

    if (token!.type === "EQUALS") {
      throw new LanguageError(
        "Found '=' inside an expression or condition. Use '==' to compare values, not '='.",
        token!.line,
        "Parser",
      );
    }

    throw new LanguageError(`Unexpected ${tokenLabel(token)} in expression.`, token!.line, "Parser");
  }

  return {
    parseExpression,
    parseArguments,
    parseCallArgs,
    parsePrimary,
    parsePostfix,
    parsePhraseOperand,
    parsePhraseTarget,
    parseSetOrDictLiteral,
    withStopWords,
    isIdent,
    expectIdent,
    tryReadConvertAs,
  };
}

export function parseExpressionTokens(
  tokens: Token[],
  lineNumber: number,
  insideFail = false,
  activeGroups?: ReadonlySet<string>,
  insideClass = false,
): ExprNode {
  let pos = 0;
  const peek = (o = 0): Token | null => tokens[pos + o] ?? null;
  const advance = (): Token => tokens[pos++];
  const tokenLabel = (t: Token | null): string =>
    !t ? "end" : t.type === "NEWLINE" ? "end" : `'${t.raw ?? String(t.value)}'`;
  const groups = activeGroups ?? new Set<string>();
  const { parseExpression } = createExpressionParser(peek, advance, tokenLabel, () => insideFail, () => groups, undefined, () => insideClass);
  const expr = parseExpression(lineNumber);
  if (peek() && peek()!.type !== "NEWLINE") {
    throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} inside [ ] brackets.`, lineNumber, "Parser");
  }
  return expr;
}

export function parse(tokens: Token[]): StmtNode[] {
  const statements: StmtNode[] = [];
  const activeGroups = new Set<string>();
  let pos = 0;
  let failBlockDepth = 0;
  let classDepth = 0;

  const peek = (offset = 0): Token | null => tokens[pos + offset] ?? null;
  const advance = (): Token => tokens[pos++];
  const tokenLabel = (token: Token | null): string => {
    if (!token) return "end of code";
    if (token.type === "NEWLINE") return "end of line";
    if (token.type === "SEMICOLON") return "';'";
    return `'${token.raw ?? String(token.value)}'`;
  };

  function parseInlineTimerOrLambdaBlock(label: string, openLine: number): StmtNode[] {
    if (peek()?.type === "LBRACE") {
      return parseBracedBlock(label, label === "inline function", false);
    }
    const stmt = parseStatement(label === "inline function", false, false, false, false, false);
    if (stmt.type === "FUNC_DEF") {
      throw new LanguageError(`Cannot define function '${stmt.name}' inside ${label}.`, openLine, "Parser");
    }
    return [stmt];
  }

  const {
    parseExpression,
    parseCallArgs,
    parsePrimary,
    parsePostfix,
    parsePhraseOperand,
    parsePhraseTarget,
    withStopWords,
    isIdent,
    expectIdent,
    tryReadConvertAs,
  } = createExpressionParser(
    peek,
    advance,
    tokenLabel,
    () => failBlockDepth > 0,
    () => activeGroups,
    parseInlineTimerOrLambdaBlock,
    () => classDepth > 0,
  );

  function skipSeparators(): void {
    while (peek() && (peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON")) advance();
  }

  function isEndOfStatement(tok: Token | null): boolean {
    return !tok || tok.type === "NEWLINE" || tok.type === "SEMICOLON" || tok.type === "RBRACE";
  }

  function isFunctionDefinitionStart(): boolean {
    if (!peek(0) || peek(0)!.type !== "IDENTIFIER") return false;
    if (!peek(1) || peek(1)!.type !== "LPAREN") return false;

    let depth = 0;
    let offset = 1;
    while (peek(offset) && peek(offset)!.type !== "NEWLINE" && peek(offset)!.type !== "SEMICOLON") {
      const type = peek(offset)!.type;
      if (type === "LPAREN") depth++;
      else if (type === "RPAREN") {
        depth--;
        if (depth === 0) {
          return Boolean(peek(offset + 1) && peek(offset + 1)!.type === "EQUALS");
        }
      }
      offset++;
    }
    return false;
  }

  function containsReturn(stmtList: StmtNode[]): boolean {
    for (const stmt of stmtList) {
      if (stmt.type === "RETURN") return true;
      if (stmt.type === "YIELD_STMT") return true;
      if (stmt.type === "IF") {
        for (const branch of stmt.branches) {
          if (containsReturn(branch.body)) return true;
        }
        if (stmt.elseBody && containsReturn(stmt.elseBody)) return true;
      }
      if (stmt.type === "CHOOSE") {
        for (const branch of stmt.branches) {
          if (containsReturn(branch.body)) return true;
        }
        if (stmt.elseBody && containsReturn(stmt.elseBody)) return true;
      }
      if ((stmt.type === "WHILE" || stmt.type === "FOR" || stmt.type === "FOR_EACH" || stmt.type === "REPEAT_TIMES") && containsReturn(stmt.body)) {
        return true;
      }
      if (stmt.type === "TRY_FAIL" && (containsReturn(stmt.tryBody) || containsReturn(stmt.failBody))) {
        return true;
      }
    }
    return false;
  }

  function expectEndOfStatement(
    lineNumber: number,
    stopOnRBrace = false,
    stopOnElse = false,
    stopOnFail = false,
    stopOnWhen = false,
  ): void {
    const trailing = peek();
    if (!trailing || trailing.type === "NEWLINE" || trailing.type === "SEMICOLON") return;
    if (stopOnRBrace && trailing.type === "RBRACE") return;
    if (stopOnElse && trailing.type === "ELSE") return;
    if (stopOnFail && (trailing.type === "FAIL" || isIdent(trailing, "finally"))) return;
    if (stopOnWhen && isIdent(trailing, "when")) return;

    throw new LanguageError(
      `Unexpected extra code ${tokenLabel(trailing)} on the same line. Use ';' to separate statements.`,
      lineNumber,
      "Parser",
    );
  }

  function parseBracedBlock(ownerLabel: string, insideFunction: boolean, insideLoop: boolean): StmtNode[] {
    const openBraceLine = advance().line;
    const body: StmtNode[] = [];

    while (true) {
      skipSeparators();
      if (!peek()) {
        throw new LanguageError(
          `Missing closing '}' for ${ownerLabel} (opened on line ${openBraceLine}).`,
          openBraceLine,
          "Parser",
        );
      }
      if (peek()!.type === "RBRACE") {
        advance();
        return body;
      }

      const innerStmt = parseStatement(insideFunction, true, false, insideLoop);
      if (innerStmt.type === "FUNC_DEF") {
        throw new LanguageError(
          `Cannot define function '${innerStmt.name}' inside ${ownerLabel}. Define functions at the top level.`,
          innerStmt.line,
          "Parser",
        );
      }
      body.push(innerStmt);

      if (peek() && (peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON")) advance();
    }
  }

  function parseBranchBody(
    ownerLabel: string,
    insideFunction: boolean,
    allowElseStop: boolean,
    insideLoop: boolean,
    allowFailStop = false,
    allowWhenStop = false,
  ): { body: StmtNode[]; isBraced: boolean } {
    while (peek() && peek()!.type === "SEMICOLON") advance();
    const next = peek();
    if (!next || next.type === "NEWLINE") {
      throw new LanguageError(`Expected a statement or '{' for ${ownerLabel}.`, next ? next.line : 1, "Parser");
    }

    if (next.type === "LBRACE") {
      return { body: parseBracedBlock(ownerLabel, insideFunction, insideLoop), isBraced: true };
    }

    const body: StmtNode[] = [];
    while (true) {
      const stmt = parseStatement(insideFunction, true, allowElseStop, insideLoop, allowFailStop, allowWhenStop);
      if (stmt.type === "FUNC_DEF") {
        throw new LanguageError(
          `Cannot define function '${stmt.name}' inside ${ownerLabel}.`,
          stmt.line,
          "Parser",
        );
      }
      body.push(stmt);

      while (peek() && peek()!.type === "SEMICOLON") advance();

      const after = peek();
      if (!after || after.type === "NEWLINE" || after.type === "RBRACE") break;
      if (allowElseStop && after.type === "ELSE") break;
      if (allowFailStop && (after.type === "FAIL" || isIdent(after, "finally"))) break;
      if (allowWhenStop && isIdent(after, "when")) break;
    }

    return { body, isBraced: false };
  }

  function peekNextElseOffset(): number {
    let offset = 0;
    while (peek(offset) && (peek(offset)!.type === "NEWLINE" || peek(offset)!.type === "SEMICOLON")) offset++;
    if (peek(offset) && peek(offset)!.type === "ELSE") return offset;
    return -1;
  }

  function parseIfStatement(insideFunction: boolean, insideLoop: boolean): StmtNode {
    const ifLine = peek()!.line;
    const branches: IfBranch[] = [];
    let elseBody: StmtNode[] | null = null;
    let lastWasBraced = false;
    let isFirstBranch = true;

    while (true) {
      const keywordTok = advance();
      const branchLabel = isFirstBranch ? "'if' block" : "'else if' block";

      if (!peek() || isEndOfStatement(peek()) || peek()!.type === "THEN" || peek()!.type === "LBRACE") {
        throw new LanguageError(`Expected a condition after 'if' on line ${keywordTok.line}.`, keywordTok.line, "Parser");
      }

      const condition = parseExpression(keywordTok.line);

      if (peek() && peek()!.type === "EQUALS") {
        throw new LanguageError(
          "Found '=' in 'if' condition. Use '==' to compare values, not '=' (which assigns a variable).",
          peek()!.line,
          "Parser",
        );
      }

      if (!peek() || peek()!.type !== "THEN") {
        throw new LanguageError(
          `Missing 'then' after the condition in ${branchLabel}. Example: if a > 5 then b = 1`,
          keywordTok.line,
          "Parser",
        );
      }
      advance();

      const branchResult = parseBranchBody(branchLabel, insideFunction, true, insideLoop);
      branches.push({ condition, body: branchResult.body, line: keywordTok.line });
      lastWasBraced = branchResult.isBraced;
      isFirstBranch = false;

      let elseOffset = -1;
      if (peek() && peek()!.type === "ELSE") elseOffset = 0;
      else if (lastWasBraced) elseOffset = peekNextElseOffset();

      if (elseOffset === -1) break;

      for (let k = 0; k < elseOffset; k++) advance();
      const elseTok = advance();

      if (peek() && peek()!.type === "IF") continue;

      const elseResult = parseBranchBody("'else' block", insideFunction, true, insideLoop);
      elseBody = elseResult.body;
      lastWasBraced = elseResult.isBraced;

      if (!peek() || peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON" || peek()!.type === "RBRACE") break;
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after 'else' block.`, elseTok.line, "Parser");
    }

    if (
      lastWasBraced &&
      peek() &&
      peek()!.type !== "NEWLINE" &&
      peek()!.type !== "SEMICOLON" &&
      peek()!.type !== "RBRACE"
    ) {
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
    }

    return { type: "IF", branches, elseBody, line: ifLine };
  }

  function parseWhileStatement(insideFunction: boolean, stopOnElse: boolean): StmtNode {
    const whileTok = advance();
    const line = whileTok.line;

    if (!peek() || isEndOfStatement(peek()) || peek()!.type === "DO" || peek()!.type === "LBRACE") {
      throw new LanguageError(`Expected a condition after 'while' on line ${line}.`, line, "Parser");
    }

    const condition = parseExpression(line);

    if (peek() && peek()!.type === "EQUALS") {
      throw new LanguageError("Found '=' in 'while' condition. Use '==' to compare values, not '='.", peek()!.line, "Parser");
    }

    if (!peek() || peek()!.type !== "DO") {
      throw new LanguageError("Missing 'do' after the condition in 'while' loop. Example: while a < 8 do a++", line, "Parser");
    }
    advance();

    const bodyResult = parseBranchBody("'while' loop", insideFunction, stopOnElse, true);
    if (bodyResult.isBraced && peek() && !isEndOfStatement(peek()) && !(stopOnElse && peek()!.type === "ELSE")) {
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
    }

    return { type: "WHILE", condition, body: bodyResult.body, line };
  }

  function parseForStatement(insideFunction: boolean, stopOnElse: boolean): StmtNode {
    const forTok = advance();
    const line = forTok.line;

    // for each [x, y] in [pairs] do ... | for each {name, age} in [people] do ...
    if (isIdent(peek(), "each") && (peek(1)?.type === "LBRACKET" || peek(1)?.type === "LBRACE")) {
      advance();
      const destructureTarget = parseDestructureTarget(line);
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError(`Expected 'in' in 'for each' loop on line ${line}.`, line, "Parser");
      }
      advance();
      const iterExpr = parsePhraseOperand(line);
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'for each' loop.", line, "Parser");
      }
      advance();
      const bodyResult = parseBranchBody("'for each' loop", insideFunction, stopOnElse, true);
      if (bodyResult.isBraced && peek() && !isEndOfStatement(peek()) && !(stopOnElse && peek()!.type === "ELSE")) {
        throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
      }
      return { type: "FOR_EACH", varName: "", destructureTarget, iterExpr, body: bodyResult.body, line };
    }

    // for each x in [nums] do ... | for each x at position i in [nums] do ... | for each k, v in [ages] do ...
    if (
      isIdent(peek(), "each") &&
      peek(1)?.type === "IDENTIFIER" &&
      (peek(2)?.type === "IN" ||
        isIdent(peek(2), "at") ||
        (peek(2)?.type === "COMMA" && peek(3)?.type === "IDENTIFIER" && peek(4)?.type === "IN"))
    ) {
      advance();
      const varName = String(advance().value);
      if (varName !== "_") validateCamelCase(varName, line, "loop variable");
      let valueVarName: string | undefined;
      let posVarName: string | undefined;
      if (peek()?.type === "COMMA") {
        advance();
        valueVarName = String(advance().value);
        if (valueVarName !== "_") validateCamelCase(valueVarName, line, "loop variable");
      } else if (isIdent(peek(), "at")) {
        advance();
        expectIdent("position", "Expected 'position' in 'for each x at position i in [nums] do ...'.", line);
        const posTok = peek();
        if (!posTok || posTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a position variable name after 'at position'.", line, "Parser");
        }
        posVarName = String(advance().value);
        if (posVarName !== "_") validateCamelCase(posVarName, line, "loop variable");
      }
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError(`Expected 'in' in 'for each' loop on line ${line}.`, line, "Parser");
      }
      advance(); // consume 'in'
      const iterExpr = parsePhraseOperand(line);
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError(`Missing 'do' in 'for each' loop. Example: for each ${varName} in [nums] do ...`, line, "Parser");
      }
      advance();
      const bodyResult = parseBranchBody("'for each' loop", insideFunction, stopOnElse, true);
      if (bodyResult.isBraced && peek() && !isEndOfStatement(peek()) && !(stopOnElse && peek()!.type === "ELSE")) {
        throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
      }
      return { type: "FOR_EACH", varName, valueVarName, posVarName, iterExpr, body: bodyResult.body, line };
    }

    const counters: string[] = [];
    let startExpr: ExprNode;

    if (
      peek() &&
      peek()!.type === "IDENTIFIER" &&
      peek(1) &&
      (peek(1)!.type === "COMMA" || isIdent(peek(1), "from") || peek(1)!.type === "IN")
    ) {
      const seen = new Set<string>();
      while (true) {
        const varTok = peek();
        if (!varTok || varTok.type !== "IDENTIFIER") {
          throw new LanguageError(`Expected a counter variable name after 'for', but found ${tokenLabel(varTok)}.`, line, "Parser");
        }
        const name = String(varTok.value);
        validateCamelCase(name, line, "loop counter");
        if (seen.has(name)) throw new LanguageError(`Duplicate loop counter '${name}' in 'for' loop.`, line, "Parser");
        seen.add(name);
        counters.push(name);
        advance();

        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }

      if (peek() && peek()!.type === "IN") {
        throw new LanguageError("Use 'for each x in [nums] do ...' for collections, or 'for i from 1 to 5 do ...' for numbers.", line, "Parser");
      }
      if (!isIdent(peek(), "from")) {
        throw new LanguageError(`Expected 'from' in 'for' loop. Example: for ${counters.join(", ")} from 1 to 5 do ...`, line, "Parser");
      }
      advance();
      startExpr = withStopWords(["to"], () => parseExpression(line));
    } else {
      startExpr = withStopWords(["to"], () => parseExpression(line));
    }

    if (!isIdent(peek(), "to")) {
      throw new LanguageError("Expected 'to' in 'for' loop. Example: for 1 to 6 do ... or for i from 1 to 5 do ...", line, "Parser");
    }
    advance();

    const endExpr = parseExpression(line);

    if (!peek() || peek()!.type !== "DO") {
      throw new LanguageError("Missing 'do' in 'for' loop. Example: for 1 to 6 do ... or for i from 1 to 5 do ...", line, "Parser");
    }
    advance();

    const bodyResult = parseBranchBody("'for' loop", insideFunction, stopOnElse, true);
    if (bodyResult.isBraced && peek() && !isEndOfStatement(peek()) && !(stopOnElse && peek()!.type === "ELSE")) {
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
    }

    return { type: "FOR", counters, startExpr, endExpr, body: bodyResult.body, line };
  }

  function parseFunctionDef(): StmtNode {
    const nameToken = advance();
    const funcName = String(nameToken.value);
    const defLine = nameToken.line;

    if (UNSUPPORTED_KEYWORDS.has(funcName) || BUILTIN_NAMES.has(funcName)) {
      throw new LanguageError(`'${funcName}' is a reserved word or built-in function and cannot be redefined.`, defLine, "Parser");
    }
    validateCamelCase(funcName, defLine, "function name");

    advance();
    const params: string[] = [];
    const paramSpecs: FunctionParamSpec[] = [];
    const seenParams = new Set<string>();
    let sawRest = false;

    if (peek() && peek()!.type === "RPAREN") {
      advance();
    } else {
      while (true) {
        if (sawRest) {
          throw new LanguageError(`Rest parameter '...name' must be the last parameter in function '${funcName}'.`, defLine, "Parser");
        }
        let isRest = false;
        if (peek()?.type === "ELLIPSIS") {
          isRest = true;
          sawRest = true;
          advance();
        }
        const param = peek();
        if (!param || param.type === "NEWLINE") {
          throw new LanguageError(`Missing closing ')' in parameter list for function '${funcName}'.`, defLine, "Parser");
        }
        if (param.type !== "IDENTIFIER") {
          throw new LanguageError(`Function parameter must be a variable name, but found ${tokenLabel(param)}.`, defLine, "Parser");
        }
        const pName = String(param.value);
        validateCamelCase(pName, defLine, "parameter name", activeGroups);
        if (seenParams.has(pName)) {
          throw new LanguageError(`Duplicate parameter name '${pName}' in function '${funcName}'.`, defLine, "Parser");
        }
        seenParams.add(pName);
        params.push(pName);
        advance();

        let defaultExpr: ExprNode | undefined;
        if (!isRest && peek()?.type === "EQUALS") {
          advance();
          defaultExpr = withStopWords([], () => parseExpression(defLine));
        }
        paramSpecs.push({ name: pName, defaultExpr, isRest });

        if (peek() && peek()!.type === "COMMA") {
          advance();
          if (peek() && peek()!.type === "RPAREN") {
            throw new LanguageError(`Expected another parameter name after ',' in function '${funcName}'.`, defLine, "Parser");
          }
          continue;
        }
        if (peek() && peek()!.type === "RPAREN") {
          advance();
          break;
        }
        throw new LanguageError(`Expected ',' or ')' in parameter list for '${funcName}', but found ${tokenLabel(peek())}.`, defLine, "Parser");
      }
    }

    advance();

    const afterEquals = peek();
    if (!afterEquals || afterEquals.type === "NEWLINE") {
      throw new LanguageError(`Expected an expression or '{' after '=' in function '${funcName}'.`, defLine, "Parser");
    }

    if (afterEquals.type === "LBRACE") {
      const body = parseBracedBlock(`function '${funcName}'`, true, false);
      expectEndOfStatement(peek() ? peek()!.line : defLine);
      const isGen = hasYield(body);
      if (!isGen && !containsReturn(body)) {
        throw new LanguageError(`Multiline function '${funcName}' is missing a 'return' statement.`, defLine, "Parser");
      }
      return { type: "FUNC_DEF", name: funcName, params, paramSpecs, body, isGenerator: isGen, line: defLine };
    }

    const expr = parseExpression(defLine);
    expectEndOfStatement(defLine);
    return {
      type: "FUNC_DEF",
      name: funcName,
      params,
      paramSpecs,
      body: [{ type: "RETURN", valueNode: expr, line: defLine }],
      line: defLine,
    };
  }

  function maybeWrapUntil(
    innerStmt: StmtNode,
    lineNumber: number,
    stopOnRBrace: boolean,
    stopOnElse: boolean,
    stopOnFail = false,
  ): StmtNode {
    if (isIdent(peek(), "until")) {
      const untilTok = advance();
      if (!peek() || isEndOfStatement(peek())) {
        throw new LanguageError(
          "Expected a condition after 'until'. Example: get age: [age] as integer until age > 0",
          untilTok.line,
          "Parser",
        );
      }
      const condition = parseExpression(untilTok.line);
      if (peek() && peek()!.type === "EQUALS") {
        throw new LanguageError("Found '=' in 'until' condition. Use '==' to compare values, not '='.", peek()!.line, "Parser");
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "INPUT_UNTIL", stmt: innerStmt, condition, line: lineNumber };
    }
    expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    return innerStmt;
  }

  function hasYield(stmtList: StmtNode[]): boolean {
    for (const stmt of stmtList) {
      if (stmt.type === "YIELD_STMT") return true;
      if (stmt.type === "IF") {
        if (stmt.branches.some((b) => hasYield(b.body))) return true;
        if (stmt.elseBody && hasYield(stmt.elseBody)) return true;
      }
      if (stmt.type === "CHOOSE") {
        if (stmt.branches.some((b) => hasYield(b.body))) return true;
        if (stmt.elseBody && hasYield(stmt.elseBody)) return true;
      }
      if ((stmt.type === "WHILE" || stmt.type === "FOR" || stmt.type === "FOR_EACH" || stmt.type === "REPEAT_TIMES") && hasYield(stmt.body)) return true;
      if (stmt.type === "TRY_FAIL" && (hasYield(stmt.tryBody) || hasYield(stmt.failBody) || (stmt.finallyBody ? hasYield(stmt.finallyBody) : false))) return true;
    }
    return false;
  }

  function parseTryStatement(
    insideFunction: boolean,
    insideLoop: boolean,
    stopOnRBrace: boolean,
    stopOnElse: boolean,
    stopOnFail: boolean,
  ): StmtNode {
    const tryTok = advance();
    const line = tryTok.line;

    const tryResult = parseBranchBody("'try' block", insideFunction, false, insideLoop, true);
    const tryBody = tryResult.body;

    const failBranches: FailBranch[] = [];
    let lastWasBraced = tryResult.isBraced;

    const peekNextTokenOffset = (match: (t: Token) => boolean): number => {
      if (peek() && match(peek()!)) return 0;
      if (!lastWasBraced) return -1;
      let off = 0;
      while (peek(off) && (peek(off)!.type === "NEWLINE" || peek(off)!.type === "SEMICOLON")) off++;
      if (peek(off) && match(peek(off)!)) return off;
      return -1;
    };

    while (true) {
      const failOffset = peekNextTokenOffset((t) => t.type === "FAIL");
      if (failOffset === -1) break;
      for (let k = 0; k < failOffset; k++) advance();
      const failTok = advance();

      if (peek() && (peek()!.type === "LPAREN" || peek()!.type === "LBRACE")) {
        throw new LanguageError(
          "Old syntax 'fail (message) { ... }' was removed. Use 'fail if error do { ... }' (or one line: 'try ... fail if error do ...') and read the error text with 'error'.",
          failTok.line,
          "Parser",
        );
      }

      if (!peek() || peek()!.type !== "IF") {
        throw new LanguageError("Expected 'if ... do' after 'fail'. Example: try { ... } fail if error do { put [error] }", failTok.line, "Parser");
      }
      advance();

      let branchKind: FailBranch["kind"] = "any";
      let matchExpr: ExprNode | undefined;

      if (peek()?.type === "ERROR_KW") {
        advance();
        branchKind = "any";
      } else if (isIdent(peek(), "kind") && isIdent(peek(1), "of") && peek(2)?.type === "ERROR_KW") {
        advance(); advance(); advance();
        if (!peek() || (peek()!.type !== "IS" && peek()!.type !== "EQ")) {
          throw new LanguageError("Expected 'is' in 'fail if kind of error is \"notFound\" do ...'.", failTok.line, "Parser");
        }
        advance();
        branchKind = "isKind";
        matchExpr = withStopWords(["do"], () => parseExpression(failTok.line));
      } else {
        // fail if "zero" in error do ...
        matchExpr = withStopWords(["in"], () => parseExpression(failTok.line));
        if (!peek() || peek()!.type !== "IN") {
          throw new LanguageError("Expected 'error', 'kind of error is ...', or '\"text\" in error' after 'fail if'.", failTok.line, "Parser");
        }
        advance();
        if (!peek() || peek()!.type !== "ERROR_KW") {
          throw new LanguageError("Expected 'error' after 'in' inside 'fail if ... in error do'.", failTok.line, "Parser");
        }
        advance();
        branchKind = "contains";
      }

      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Expected 'do' after 'fail if ...'. Example: fail if error do { put [error] }", failTok.line, "Parser");
      }
      advance();

      let failResult: { body: StmtNode[]; isBraced: boolean };
      failBlockDepth++;
      try {
        failResult = parseBranchBody("'fail' block", insideFunction, stopOnElse, insideLoop, true, false);
      } finally {
        failBlockDepth--;
      }
      failBranches.push({ kind: branchKind, matchExpr, body: failResult.body, line: failTok.line });
      lastWasBraced = failResult.isBraced;
    }

    let finallyBody: StmtNode[] | null = null;
    const finOff = peekNextTokenOffset((t) => isIdent(t, "finally"));
    if (finOff !== -1) {
      for (let k = 0; k < finOff; k++) advance();
      advance(); // consume 'finally'
      const finResult = parseBranchBody("'finally' block", insideFunction, stopOnElse, insideLoop, stopOnFail, false);
      finallyBody = finResult.body;
      lastWasBraced = finResult.isBraced;
    }

    if (failBranches.length === 0 && !finallyBody) {
      throw new LanguageError("Missing 'fail if error do' after 'try'. Example: try { ... } fail if error do { put [error] }", line, "Parser");
    }

    if (
      lastWasBraced &&
      peek() &&
      !isEndOfStatement(peek()) &&
      !(stopOnElse && peek()!.type === "ELSE") &&
      !(stopOnFail && peek()!.type === "FAIL")
    ) {
      expectEndOfStatement(line, stopOnRBrace, stopOnElse, stopOnFail);
    }

    return {
      type: "TRY_FAIL",
      tryBody,
      failBody: failBranches[0]?.body ?? [],
      failBranches,
      finallyBody,
      line,
    };
  }

  function parseDestructureTarget(line: number): DestructureTarget {
    const tok = peek();
    if (!tok) throw new LanguageError("Expected a variable or pattern in destructuring.", line, "Parser");
    if (tok.type === "ELLIPSIS") {
      advance();
      const nameTok = peek();
      if (!nameTok || nameTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a variable name after '...'.", line, "Parser");
      }
      const name = String(advance().value);
      validateCamelCase(name, nameTok.line, "variable name", activeGroups);
      return { kind: "rest", name };
    }
    if (tok.type === "LBRACKET") {
      advance();
      const items: DestructureTarget[] = [];
      let sawRest = false;
      while (peek() && peek()!.type !== "RBRACKET") {
        if (sawRest) throw new LanguageError("Only one '...rest' is allowed in destructuring and it must be last.", line, "Parser");
        const item = parseDestructureTarget(line);
        if (item.kind === "rest") sawRest = true;
        items.push(item);
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      if (!peek() || peek()!.type !== "RBRACKET") {
        throw new LanguageError("Missing closing ']' in list destructuring.", line, "Parser");
      }
      advance();
      return { kind: "list", items };
    }
    if (tok.type === "LBRACE") {
      advance();
      const keys: string[] = [];
      while (peek() && peek()!.type !== "RBRACE") {
        const kTok = peek();
        if (!kTok || kTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a key name inside '{name, age} = dict'.", line, "Parser");
        }
        const kName = String(advance().value);
        validateCamelCase(kName, kTok.line, "variable name", activeGroups);
        keys.push(kName);
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      if (!peek() || peek()!.type !== "RBRACE") {
        throw new LanguageError("Missing closing '}' in dictionary destructuring.", line, "Parser");
      }
      advance();
      return { kind: "dict", keys };
    }
    if (tok.type === "IDENTIFIER") {
      const name = String(advance().value);
      if (name === "_") return { kind: "ignore" };
      validateCamelCase(name, tok.line, "variable name", activeGroups);
      return { kind: "var", name };
    }
    throw new LanguageError(`Expected a variable name or pattern, but found ${tokenLabel(tok)}.`, line, "Parser");
  }

  function parsePattern(line: number): PatternNode {
    const tok = peek();
    if (!tok) throw new LanguageError("Expected a pattern after 'when' in 'choose'.", line, "Parser");
    if (tok.type === "LBRACKET") {
      advance();
      const items: PatternNode[] = [];
      let restName: string | undefined;
      while (peek() && peek()!.type !== "RBRACKET") {
        if (peek()!.type === "ELLIPSIS") {
          advance();
          const rTok = peek();
          if (!rTok || rTok.type !== "IDENTIFIER") {
            throw new LanguageError("Expected a name after '...' in list pattern.", line, "Parser");
          }
          restName = String(advance().value);
          validateCamelCase(restName, rTok.line, "variable name", activeGroups);
          if (peek()?.type === "COMMA") {
            throw new LanguageError("'...rest' must be the last item in a list pattern.", line, "Parser");
          }
          break;
        }
        items.push(parsePattern(line));
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      if (!peek() || peek()!.type !== "RBRACKET") {
        throw new LanguageError("Missing closing ']' in list pattern.", line, "Parser");
      }
      advance();
      return { kind: "list", items, restName };
    }
    if (tok.type === "LBRACE") {
      advance();
      const entries: Array<{ key: string; pattern: PatternNode }> = [];
      while (peek() && peek()!.type !== "RBRACE") {
        const kTok = peek();
        if (!kTok || (kTok.type !== "STRING" && kTok.type !== "INT" && kTok.type !== "FLOAT" && kTok.type !== "IDENTIFIER")) {
          throw new LanguageError("Expected a dictionary key in pattern (e.g. {\"name\": nm}).", line, "Parser");
        }
        const keyStr = String(advance().value);
        if (!peek() || peek()!.type !== "COLON") {
          throw new LanguageError("Expected ':' after key in dictionary pattern.", line, "Parser");
        }
        advance();
        entries.push({ key: keyStr, pattern: parsePattern(line) });
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      if (!peek() || peek()!.type !== "RBRACE") {
        throw new LanguageError("Missing closing '}' in dictionary pattern.", line, "Parser");
      }
      advance();
      return { kind: "dict", entries };
    }
    if (tok.type === "IDENTIFIER" && (PATTERN_TYPES.has(String(tok.value)) || /^[A-Z]/.test(String(tok.value))) && !peek(1)?.type.includes("LPAREN")) {
      const typeName = String(advance().value) as DeclaredType | "nothing";
      return { kind: "type", typeName };
    }
    if (tok.type === "IDENTIFIER" && (peek(1)?.type === "THEN" || peek(1)?.type === "AND" || peek(1)?.type === "COMMA" || peek(1)?.type === "RBRACKET" || peek(1)?.type === "RBRACE")) {
      const name = String(advance().value);
      if (name === "_") return { kind: "ignore" };
      validateCamelCase(name, tok.line, "variable name", activeGroups);
      let guard: ExprNode | undefined;
      if (peek()?.type === "AND") {
        advance();
        guard = withStopWords(["then"], () => parseExpression(tok.line));
      }
      return { kind: "bind", name, guard };
    }
    return { kind: "value", expr: withStopWords(["then"], () => parseExpression(line)) };
  }

  function parseStatement(
    insideFunction = false,
    stopOnRBrace = false,
    stopOnElse = false,
    insideLoop = false,
    stopOnFail = false,
    stopOnWhen = false,
  ): StmtNode {
    const first = peek()!;
    const lineNumber = first.line;

    if (first.type === "IMPORT_STMT") {
      const tok = advance();
      let onlyNames: string[] | undefined;
      if (isIdent(peek(), "only")) {
        advance();
        if (!peek() || peek()!.type !== "LBRACKET") {
          throw new LanguageError("Expected '[name1, name2]' after 'only'. Example: import <lib> only [a, b]", lineNumber, "Parser");
        }
        advance();
        onlyNames = [];
        while (peek() && peek()!.type !== "RBRACKET") {
          const idTok = peek();
          if (!idTok || idTok.type !== "IDENTIFIER") {
            throw new LanguageError(`Expected exported name inside 'only [...]' (got ${tokenLabel(idTok)}).`, lineNumber, "Parser");
          }
          onlyNames.push(String(advance().value));
          if (peek()?.type === "COMMA") { advance(); continue; }
          break;
        }
        if (!peek() || peek()!.type !== "RBRACKET") {
          throw new LanguageError("Missing closing ']' in 'import <lib> only [...]'.", lineNumber, "Parser");
        }
        advance();
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "IMPORT", target: tok.target ?? String(tok.value), onlyNames, line: lineNumber };
    }
    if (first.type === "IMPORT") {
      throw new LanguageError("Use angle brackets for imports: import <name> or import <https://example.com/lib.ars>", lineNumber, "Parser");
    }

    if (first.type === "DELETE") {
      if (isIdent(peek(1), "saved")) {
        if (!activeGroups.has("storage")) throw new LanguageError("'delete saved' needs: use storage", lineNumber, "Parser");
        advance(); advance();
        const keyNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "STORAGE_DELETE", keyNode, line: lineNumber };
      }
      advance();
      const names: string[] = [];
      while (true) {
        const tok = peek();
        if (tok && tok.type === "IDENTIFIER") {
          throw new LanguageError(
            `Variables in keyword phrases must be in square brackets — did you mean [${String(tok.value)}]?`,
            tok.line,
            "Parser",
          );
        }
        if (!tok || tok.type !== "LBRACKET") {
          throw new LanguageError(`Expected a bracketed variable name after 'delete' (like delete [x]), but found ${tokenLabel(tok)}.`, lineNumber, "Parser");
        }
        const target = parsePhraseOperand(lineNumber);
        if (target.type !== "VAR_REF") {
          throw new LanguageError("delete only removes variable names (example: delete [a], [b]).", lineNumber, "Parser");
        }
        names.push(target.name);
        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "DELETE_VARS", names, line: lineNumber };
    }

    if (first.type === "TRY") return parseTryStatement(insideFunction, insideLoop, stopOnRBrace, stopOnElse, stopOnFail);
    if (first.type === "FAIL") {
      if (peek(1) && (peek(1)!.type === "LPAREN" || peek(1)!.type === "LBRACE")) {
        throw new LanguageError(
          "Old syntax 'fail (message) { ... }' was removed. Use 'try ... fail if error do ...' and read the error text with 'error'.",
          lineNumber,
          "Parser",
        );
      }
      throw new LanguageError("Found 'fail' without a matching 'try' block.", lineNumber, "Parser");
    }
    if (first.type === "ERROR_KW") {
      if (failBlockDepth === 0) {
        throw new LanguageError("'error' is a reserved word and can only be used inside a 'fail if error do' block.", lineNumber, "Parser");
      }
      throw new LanguageError("Cannot assign to or modify reserved word 'error'.", lineNumber, "Parser");
    }

    if (first.type === "RBRACE") throw new LanguageError("Unexpected '}' — there is no matching opening '{'.", lineNumber, "Parser");
    if (first.type === "ELSE") throw new LanguageError("Found 'else' without a matching 'if' statement.", lineNumber, "Parser");
    if (first.type === "THEN") throw new LanguageError("Found 'then' without a matching 'if' statement.", lineNumber, "Parser");
    if (first.type === "DO") throw new LanguageError("Found 'do' without a matching 'while' or 'for' loop.", lineNumber, "Parser");

    if (first.type === "PUT_TEMPLATE") {
      const tok = advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return parsePutTemplate(tok, failBlockDepth > 0, activeGroups, classDepth > 0);
    }

    if (first.type === "GET_TEMPLATE") {
      const tok = advance();
      const getStmt = parseGetTemplate(tok);
      const conv = tryReadConvertAs();
      if (conv) getStmt.convertAs = conv;
      return maybeWrapUntil(getStmt, lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    }

    if (first.type === "STOP") {
      if (isIdent(peek(1), "sound")) {
        if (!activeGroups.has("sound")) throw new LanguageError("'stop sound' needs: use sound", lineNumber, "Parser");
        advance(); advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SOUND_STOP", line: lineNumber };
      }
      if (!insideLoop) throw new LanguageError("'stop' can only be used inside a 'while' or 'for' loop.", lineNumber, "Parser");
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "STOP", line: lineNumber };
    }

    if (first.type === "SKIP") {
      if (!insideLoop) throw new LanguageError("'skip' can only be used inside a 'while' or 'for' loop.", lineNumber, "Parser");
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "SKIP", line: lineNumber };
    }

    if (first.type === "IF") return parseIfStatement(insideFunction, insideLoop);
    if (first.type === "WHILE") return parseWhileStatement(insideFunction, stopOnElse);
    if (first.type === "FOR") return parseForStatement(insideFunction, stopOnElse);

    if (first.type === "RETURN") {
      if (!insideFunction) throw new LanguageError("'return' can only be used inside a multiline function.", lineNumber, "Parser");
      advance();
      const firstVal = parseExpression(lineNumber);
      if (peek()?.type === "COMMA") {
        const items: ExprNode[] = [firstVal];
        while (peek()?.type === "COMMA") {
          advance();
          items.push(parseExpression(lineNumber));
        }
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "RETURN", valueNode: { type: "LIST_LITERAL", items, line: lineNumber }, line: lineNumber };
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "RETURN", valueNode: firstVal, line: lineNumber };
    }

    if (first.type === "BOOL") {
      throw new LanguageError(`Cannot assign to '${first.raw}': True and False are reserved boolean values.`, lineNumber, "Parser");
    }

    if (first.type === "PLUS_PLUS" || first.type === "MINUS_MINUS") {
      throw new LanguageError(`Put a variable name before '${String(first.value)}', e.g. a${String(first.value)}.`, lineNumber, "Parser");
    }

    if (first.type === "AT") {
      const atTok = advance();
      const addrNode = parsePrimary(atTok.line);
      const opTok = peek();

      if (!opTok || (opTok.type !== "EQUALS" && opTok.type !== "COMPOUND_ASSIGN")) {
        throw new LanguageError(`Expected '=' or a shortcut assignment after '@...' (got ${tokenLabel(opTok)}).`, lineNumber, "Parser");
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);

      if (opTok.type === "COMPOUND_ASSIGN") {
        const rawOp = String(opTok.value);
        return { type: "DEREF_COMPOUND_ASSIGN", addrNode, op: COMPOUND_TO_OP[rawOp], rawOp, valueNode, line: lineNumber };
      }
      return { type: "DEREF_ASSIGN", addrNode, valueNode, line: lineNumber };
    }

    if (first.type === "LBRACE") {
      // Dictionary destructuring: {name, age} = person
      const dt = parseDestructureTarget(lineNumber);
      if (!peek() || peek()!.type !== "EQUALS") {
        throw new LanguageError("Expected '=' after '{...}' destructuring target.", lineNumber, "Parser");
      }
      advance();
      const val = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DESTRUCTURE_ASSIGN", targets: [dt], valueNodes: [val], line: lineNumber };
    }

    if (first.type === "LBRACKET") {
      // List destructuring: [a, b] = pair
      const dt = parseDestructureTarget(lineNumber);
      if (!peek() || peek()!.type !== "EQUALS") {
        throw new LanguageError("Expected '=' after '[...]' destructuring target.", lineNumber, "Parser");
      }
      advance();
      const val = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DESTRUCTURE_ASSIGN", targets: [dt], valueNodes: [val], line: lineNumber };
    }

    if (first.type !== "IDENTIFIER") {
      throw new LanguageError(
        `A line must start with a variable name, '@address', function call/def, 'if', 'while', 'for', 'try', 'put', 'get', 'delete', or 'import' (got ${tokenLabel(first)}).`,
        lineNumber,
        "Parser",
      );
    }

    const firstWord = String(first.value);
    if (firstWord === "break") throw new LanguageError("'break' was renamed to 'stop' in Arios.", lineNumber, "Parser");
    if (firstWord === "continue") throw new LanguageError("'continue' was renamed to 'skip' in Arios.", lineNumber, "Parser");
    if (firstWord === "elif") throw new LanguageError("Use 'else if' instead of 'elif' in Arios.", lineNumber, "Parser");
    if (UNSUPPORTED_KEYWORDS.has(firstWord)) {
      throw new LanguageError(`'${firstWord}' statements aren't supported in Arios.`, lineNumber, "Parser");
    }

    if (isFunctionDefinitionStart()) return parseFunctionDef();

    if (peek(1) && (peek(1)!.type === "PLUS_PLUS" || peek(1)!.type === "MINUS_MINUS")) {
      const nameToken = advance();
      const opToken = advance();
      const incName = String(nameToken.value);
      validateCamelCase(incName, lineNumber, "name");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "INC_DEC", name: incName, op: opToken.value as "++" | "--", line: lineNumber };
    }

    if (
      peek(1) &&
      peek(1)!.type === "LPAREN" &&
      (!peek(1)!.spaceBefore || !RESERVED_KEYWORDS.has(firstWord)) &&
      (!RESERVED_KEYWORDS.has(firstWord) ||
        BUILTIN_NAMES.has(firstWord) ||
        Object.prototype.hasOwnProperty.call(REMOVED_BUILTINS, firstWord))
    ) {
      const nameToken = advance();
      const name = String(nameToken.value);
      const callArgs = parseCallArgs(name, nameToken.line);
      const callStmt: StmtNode = {
        type: "CALL_STMT",
        call: { type: "CALL", name, args: callArgs.map((a) => a.value), callArgs, line: nameToken.line },
        line: lineNumber,
      };
      if (stopOnWhen && isIdent(peek(), "when")) return callStmt;
      return maybeWrapUntil(callStmt, lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    }

    const nextTok1 = peek(1);
    const isVarLike =
      !nextTok1 ||
      nextTok1.type === "EQUALS" ||
      nextTok1.type === "COMPOUND_ASSIGN" ||
      nextTok1.type === "COMMA" ||
      (nextTok1.type === "LBRACKET" && !nextTok1.spaceBefore) ||
      isEndOfStatement(nextTok1);

    if (firstWord === "breakpoint" && (!peek(1) || isEndOfStatement(peek(1)))) {
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "BREAKPOINT", line: lineNumber };
    }
    if (firstWord === "exit" && (!peek(1) || isEndOfStatement(peek(1)))) {
      if (!activeGroups.has("forms")) throw new LanguageError("'exit' needs: use forms", lineNumber, "Parser");
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "EXIT_PROGRAM", line: lineNumber };
    }

    // If a reserved keyword is used as a variable target (e.g. `count = 5`), reject it clearly!
    if (isVarLike && RESERVED_KEYWORDS.has(firstWord)) {
      throw new LanguageError(`'${firstWord}' is a keyword and can't be used as a name.`, lineNumber, "Parser");
    }

    // use data, charts | use all
    if (!isVarLike && firstWord === "use") {
      advance();
      const groups: string[] = [];
      if (isIdent(peek(), "all")) {
        advance();
        for (const g of ALL_OPTIONAL_GROUPS) {
          activeGroups.add(g);
          groups.push(g);
        }
      } else {
        while (true) {
          const gTok = peek();
          if (!gTok || gTok.type !== "IDENTIFIER") {
            throw new LanguageError("Expected a group name after 'use' (e.g. use data, charts or use all).", lineNumber, "Parser");
          }
          const gName = String(advance().value);
          if (!OPTIONAL_GROUP_SET.has(gName)) {
            throw new LanguageError(
              `Unknown keyword group '${gName}'. Available groups: ${ALL_OPTIONAL_GROUPS.join(", ")}, all.`,
              gTok.line,
              "Parser",
            );
          }
          activeGroups.add(gName);
          groups.push(gName);
          if (peek()?.type === "COMMA") {
            advance();
            continue;
          }
          break;
        }
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "USE_GROUPS", groups, line: lineNumber };
    }

    // Phase v19: class, trait, my, parent, ask, dot access & English field write
    const parseMemberParamList = (label: string, mLine: number): { params: string[]; paramSpecs: FunctionParamSpec[] } => {
      const params: string[] = [];
      const paramSpecs: FunctionParamSpec[] = [];
      const seen = new Set<string>();
      let sawRest = false;
      if (!peek() || peek()!.type !== "LPAREN") return { params, paramSpecs };
      advance();
      if (peek()?.type === "RPAREN") { advance(); return { params, paramSpecs }; }
      while (true) {
        if (sawRest) throw new LanguageError(`Rest parameter '...name' must be last in '${label}'.`, mLine, "Parser");
        let isRest = false;
        if (peek()?.type === "ELLIPSIS") { isRest = true; sawRest = true; advance(); }
        const pTok = peek();
        if (!pTok || pTok.type !== "IDENTIFIER") throw new LanguageError(`Expected parameter name in '${label}'.`, mLine, "Parser");
        const pName = String(advance().value);
        validateCamelCase(pName, pTok.line, "parameter name", activeGroups);
        if (seen.has(pName)) throw new LanguageError(`Duplicate parameter '${pName}' in '${label}'.`, pTok.line, "Parser");
        seen.add(pName);
        params.push(pName);
        let defaultExpr: ExprNode | undefined;
        if (!isRest && peek()?.type === "EQUALS") {
          advance();
          defaultExpr = withStopWords([], () => parseExpression(pTok.line));
        }
        paramSpecs.push({ name: pName, defaultExpr, isRest });
        if (peek()?.type === "COMMA") { advance(); continue; }
        if (peek()?.type === "RPAREN") { advance(); break; }
        throw new LanguageError(`Expected ',' or ')' in '${label}'.`, mLine, "Parser");
      }
      return { params, paramSpecs };
    };

    const parseClassOrTraitMembers = (ownerLabel: string, openLine: number): ClassMemberAst[] => {
      const oneLineMode = peek()?.type !== "LBRACE";
      if (oneLineMode) {
        if (!peek() || peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON") {
          throw new LanguageError(
            `Empty ${ownerLabel}. Add members on the same line (like 'has name, age') or write ${ownerLabel} with { }.`,
            openLine,
            "Parser",
          );
        }
      } else {
        advance();
        skipSeparators();
      }
      const members: ClassMemberAst[] = [];
      classDepth++;
      try {
        while (peek()) {
          if (oneLineMode) {
            if (peek()!.type === "NEWLINE") break;
            if (peek()!.type === "SEMICOLON") { advance(); continue; }
          } else {
            if (peek()!.type === "RBRACE") break;
          }
          const mTok = peek()!;
          const mLine = mTok.line;
          let hidden = false;
          let shared = false;
          let cached = false;

          while (isIdent(peek(), "hidden") || isIdent(peek(), "shared") || isIdent(peek(), "cached")) {
            const mod = String(advance().value);
            if (mod === "hidden") hidden = true;
            else if (mod === "shared") shared = true;
            else if (mod === "cached") cached = true;
          }

          if (isIdent(peek(), "has")) {
            advance();
            while (true) {
              const fTok = peek();
              if (!fTok || fTok.type !== "IDENTIFIER") {
                throw new LanguageError(`Expected a field name after 'has' in ${ownerLabel}.`, mLine, "Parser");
              }
              const fieldName = String(advance().value);
              validateCamelCase(fieldName, fTok.line, "field name", activeGroups);
              let defaultExpr: ExprNode | undefined;
              if (peek()?.type === "EQUALS") {
                advance();
                defaultExpr = withStopWords([], () => parseExpression(fTok.line));
              }
              members.push({ kind: "field", hidden, shared, fieldName, defaultExpr, line: fTok.line });
              if (peek()?.type === "COMMA") { advance(); continue; }
              break;
            }
            if (oneLineMode) {
              if (peek()?.type === "SEMICOLON") { advance(); continue; }
              if (peek()?.type === "NEWLINE" || !peek()) break;
              throw new LanguageError(
                `A one-line class ends each member at ';'. Separate members with ';' or write ${ownerLabel} with { }.`,
                peek()!.line,
                "Parser",
              );
            }
            skipSeparators();
            continue;
          }

          if (shared && peek()?.type === "IDENTIFIER" && peek(1)?.type === "EQUALS") {
            const fTok = advance();
            const fieldName = String(fTok.value);
            validateCamelCase(fieldName, fTok.line, "shared field name", activeGroups);
            advance(); // '='
            const defaultExpr = parseExpression(fTok.line);
            members.push({ kind: "field", hidden, shared: true, fieldName, defaultExpr, line: fTok.line });
            if (oneLineMode) {
              if (peek()?.type === "SEMICOLON") { advance(); continue; }
              if (peek()?.type === "NEWLINE" || !peek()) break;
              throw new LanguageError(
                `A one-line class ends each member at ';'. Separate members with ';' or write ${ownerLabel} with { }.`,
                peek()!.line,
                "Parser",
              );
            }
            skipSeparators();
            continue;
          }

          if (isIdent(peek(), "must") && isIdent(peek(1), "have")) {
            advance(); advance();
            const rTok = peek();
            if (!rTok || rTok.type !== "IDENTIFIER") throw new LanguageError("Expected method name after 'must have'.", mLine, "Parser");
            const methodName = String(advance().value);
            const { params } = parseMemberParamList(methodName, mLine);
            members.push({ kind: "mustHave", methodName, paramCount: params.length, line: mLine });
            if (oneLineMode) {
              if (peek()?.type === "SEMICOLON") { advance(); continue; }
              if (peek()?.type === "NEWLINE" || !peek()) break;
              throw new LanguageError(
                `A one-line class ends each member at ';'. Separate members with ';' or write ${ownerLabel} with { }.`,
                peek()!.line,
                "Parser",
              );
            }
            skipSeparators();
            continue;
          }

          const parseMemberBodyAfterEquals = (label: string, bLine: number): StmtNode[] => {
            const p0 = peek();
            if (p0?.type === "LBRACE") {
              if (oneLineMode) {
                throw new LanguageError(
                  `A one-line class ends each member at ;. For a method with several statements, write the class with { }.`,
                  p0.line,
                  "Parser",
                );
              }
              return parseBracedBlock(label, true, false);
            }
            const isStmtOneLiner =
              p0?.type === "PUT_TEMPLATE" ||
              p0?.type === "GET_TEMPLATE" ||
              p0?.type === "IF" ||
              p0?.type === "WHILE" ||
              p0?.type === "FOR" ||
              p0?.type === "TRY" ||
              p0?.type === "RETURN" ||
              p0?.type === "DELETE" ||
              (isIdent(p0, "my") && (peek(1)?.type === "IDENTIFIER" && (peek(2)?.type === "EQUALS" || peek(2)?.type === "COMPOUND_ASSIGN" || peek(2)?.type === "PLUS_PLUS" || peek(2)?.type === "MINUS_MINUS"))) ||
              (isIdent(p0, "my") && peek(1)?.type === "DOT" && (peek(3)?.type === "EQUALS" || peek(3)?.type === "COMPOUND_ASSIGN" || peek(3)?.type === "PLUS_PLUS" || peek(3)?.type === "MINUS_MINUS")) ||
              isIdent(p0, "raise") ||
              isIdent(p0, "add") ||
              isIdent(p0, "remove") ||
              isIdent(p0, "replace") ||
              isIdent(p0, "clear") ||
              isIdent(p0, "push") ||
              isIdent(p0, "enqueue") ||
              isIdent(p0, "connect") ||
              isIdent(p0, "disconnect") ||
              isIdent(p0, "swap") ||
              isIdent(p0, "sort") ||
              isIdent(p0, "reverse") ||
              isIdent(p0, "shuffle") ||
              isIdent(p0, "unless") ||
              isIdent(p0, "choose") ||
              isIdent(p0, "repeat") ||
              isIdent(p0, "yield") ||
              (isIdent(p0, "ask") && peek(1)?.type === "LBRACKET" && peek(4)?.value === "to") ||
              (p0?.type === "IDENTIFIER" && peek(1)?.type === "DOT" && (peek(3)?.type === "EQUALS" || peek(3)?.type === "COMPOUND_ASSIGN" || peek(3)?.type === "PLUS_PLUS" || peek(3)?.type === "MINUS_MINUS"));
            if (isStmtOneLiner) {
              return [parseStatement(true, false, false, false)];
            }
            return [{ type: "RETURN", valueNode: parseExpression(bLine), line: bLine }];
          };

          const finishMember = (mName: string): boolean => {
            if (!oneLineMode) { skipSeparators(); return false; }
            if (peek()?.type === "SEMICOLON") {
              advance();
              // Detect a likely multi-statement method continuation after ';'
              const nx = peek();
              if (
                nx &&
                nx.type !== "NEWLINE" &&
                (isIdent(nx, "my") || nx.type === "PUT_TEMPLATE" || nx.type === "RETURN" || isIdent(nx, "raise"))
              ) {
                throw new LanguageError(
                  `A one-line class ends each member at ;. For a method with several statements (like '${mName}'), write the class with { }.`,
                  nx.line,
                  "Parser",
                );
              }
              return false;
            }
            if (!peek() || peek()!.type === "NEWLINE") return true;
            throw new LanguageError(
              `A one-line class ends each member at ;. For a method with several statements, write the class with { }.`,
              peek()!.line,
              "Parser",
            );
          };

          if (isIdent(peek(), "when")) {
            advance();
            let hookName: keyof HookMap | null = null;
            if (isIdent(peek(), "created")) { advance(); hookName = "created"; }
            else if (isIdent(peek(), "printed")) { advance(); hookName = "printed"; }
            else if (isIdent(peek(), "added") && isIdent(peek(1), "to")) { advance(); advance(); hookName = "addedTo"; }
            else if (isIdent(peek(), "subtracted") && isIdent(peek(1), "by")) { advance(); advance(); hookName = "subtractedBy"; }
            else if (isIdent(peek(), "multiplied") && isIdent(peek(1), "by")) { advance(); advance(); hookName = "multipliedBy"; }
            else if (isIdent(peek(), "divided") && isIdent(peek(1), "by")) { advance(); advance(); hookName = "dividedBy"; }
            else if (isIdent(peek(), "compared") && isIdent(peek(1), "to")) { advance(); advance(); hookName = "comparedTo"; }
            else if (isIdent(peek(), "equals")) { advance(); hookName = "equals"; }
            else if (isIdent(peek(), "length")) { advance(); hookName = "length"; }
            else if (isIdent(peek(), "contains")) { advance(); hookName = "contains"; }
            else if (isIdent(peek(), "as") && isIdent(peek(1), "text")) { advance(); advance(); hookName = "asText"; }
            else if (isIdent(peek(), "each")) { advance(); hookName = "each"; }
            else if (isIdent(peek(), "true") || (peek()?.type === "BOOL" && peek()?.value === true)) { advance(); hookName = "truthy"; }
            if (!hookName) throw new LanguageError("Unknown 'when' hook inside class.", mLine, "Parser");
            const { params, paramSpecs } = parseMemberParamList(`when ${hookName}`, mLine);
            let body: StmtNode[];
            if (peek()?.type === "EQUALS") {
              advance();
              body = parseMemberBodyAfterEquals(`when ${hookName}`, mLine);
            } else if (!oneLineMode && peek()?.type === "LBRACE") {
              body = parseBracedBlock(`when ${hookName}`, true, false);
            } else {
              throw new LanguageError(
                oneLineMode
                  ? `Expected '=' for one-line 'when ${hookName}(...)'. Example: when created(name) = my name = name`
                  : `Expected '=' or '{' for 'when ${hookName}'.`,
                mLine,
                "Parser",
              );
            }
            members.push({ kind: "hook", hookName, params, paramSpecs, body, line: mLine });
            if (finishMember(`when ${hookName}`)) break;
            continue;
          }

          if (peek()?.type === "IDENTIFIER" && peek(1)?.type === "LPAREN") {
            const nameTok = advance();
            const methodName = String(nameTok.value);
            validateCamelCase(methodName, nameTok.line, "method name", activeGroups);
            const { params, paramSpecs } = parseMemberParamList(methodName, nameTok.line);
            if (!peek() || peek()!.type !== "EQUALS") {
              throw new LanguageError(`Expected '=' after method header '${methodName}(...)'.`, nameTok.line, "Parser");
            }
            advance();
            const body = parseMemberBodyAfterEquals(`method '${methodName}'`, nameTok.line);
            members.push({ kind: "method", hidden, shared, cached, methodName, params, paramSpecs, body, isGenerator: hasYield(body), line: nameTok.line });
            if (finishMember(methodName)) break;
            continue;
          }

          if (oneLineMode) {
            throw new LanguageError(
              `Invalid member ${tokenLabel(peek())} in one-line ${ownerLabel}. Valid members: 'has', 'hidden has', 'shared', 'must have', 'when ...', and methods.`,
              mLine,
              "Parser",
            );
          }
          throw new LanguageError(
            `Only 'has', 'when', 'shared', 'hidden', 'must have', and methods are allowed inside ${ownerLabel} (found ${tokenLabel(peek())}).`,
            mLine,
            "Parser",
          );
        }
      } finally {
        classDepth--;
      }
      if (!oneLineMode) {
        if (!peek() || peek()!.type !== "RBRACE") {
          throw new LanguageError(`Missing closing '}' for ${ownerLabel} started on line ${openLine}.`, openLine, "Parser");
        }
        advance();
      }
      return members;
    };

    if (!isVarLike && firstWord === "class") {
      if (insideFunction || classDepth > 0) {
        throw new LanguageError("Classes can only be defined at the top level.", lineNumber, "Parser");
      }
      advance();
      const cTok = peek();
      if (!cTok || cTok.type !== "IDENTIFIER") throw new LanguageError("Expected a class name after 'class'.", lineNumber, "Parser");
      const className = String(advance().value);
      validateTypeName(className, cTok.line, "class name");
      let parentName: string | null = null;
      const traitNames: string[] = [];
      if (peek()?.type === "IS" && isIdent(peek(1), "a")) {
        advance(); advance();
        const pTok = peek();
        if (!pTok || pTok.type !== "IDENTIFIER") throw new LanguageError("Expected parent class or built-in type after 'is a'.", lineNumber, "Parser");
        let pName = String(advance().value);
        if ((pName === "min" || pName === "max") && isIdent(peek(), "heap")) pName += ` ${String(advance().value)}`;
        else if (pName === "linked" && isIdent(peek(), "list")) pName += ` ${String(advance().value)}`;
        parentName = pName;
      }
      if ((peek()?.type === "AND" && isIdent(peek(1), "can")) || isIdent(peek(), "can")) {
        if (peek()?.type === "AND") advance();
        advance();
        while (true) {
          const tTok = peek();
          if (!tTok || tTok.type !== "IDENTIFIER") throw new LanguageError("Expected trait name after 'can'.", lineNumber, "Parser");
          const tName = String(advance().value);
          validateTypeName(tName, tTok.line, "trait name");
          traitNames.push(tName);
          if (peek()?.type === "AND") { advance(); continue; }
          break;
        }
      }
      const members = parseClassOrTraitMembers(`class '${className}'`, lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CLASS_DEF", name: className, parentName, traitNames, members, line: lineNumber };
    }

    if (!isVarLike && firstWord === "trait") {
      if (insideFunction || classDepth > 0) {
        throw new LanguageError("Traits can only be defined at the top level.", lineNumber, "Parser");
      }
      advance();
      const tTok = peek();
      if (!tTok || tTok.type !== "IDENTIFIER") throw new LanguageError("Expected a trait name after 'trait'.", lineNumber, "Parser");
      const traitName = String(advance().value);
      validateTypeName(traitName, tTok.line, "trait name");
      const members = parseClassOrTraitMembers(`trait '${traitName}'`, lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "TRAIT_DEF", name: traitName, members, line: lineNumber };
    }

    if (firstWord === "my") {
      if (classDepth === 0) throw new LanguageError("'my' can only be used inside a class or trait method.", lineNumber, "Parser");
      advance();
      const viaDot = peek()?.type === "DOT";
      if (viaDot) advance();
      const fTok = peek();
      if (!fTok || fTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a field or method name after 'my'.", lineNumber, "Parser");
      }
      const fieldName = String(advance().value);
      if (peek()?.type === "LPAREN" && !peek()!.spaceBefore) {
        const callArgs = parseCallArgs(fieldName, fTok.line);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return {
          type: "ASK_STMT",
          call: { type: "ASK_CALL", target: { type: "MY_REF", line: lineNumber }, methodName: fieldName, args: callArgs.map((a) => a.value), callArgs, mode: "dot", line: lineNumber },
          line: lineNumber,
        };
      }
      if (peek()?.type === "PLUS_PLUS" || peek()?.type === "MINUS_MINUS") {
        const op = String(advance().value) as "++" | "--";
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "MY_INC_DEC", fieldName, op, line: lineNumber };
      }
      if (peek()?.type === "EQUALS" || peek()?.type === "COMPOUND_ASSIGN") {
        const eqTok = advance();
        const valueNode = parseExpression(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        if (eqTok.type === "COMPOUND_ASSIGN") {
          const rawOp = String(eqTok.value);
          return { type: "MY_SET", fieldName, valueNode, op: COMPOUND_TO_OP[rawOp], rawOp, line: lineNumber };
        }
        return { type: "MY_SET", fieldName, valueNode, line: lineNumber };
      }
      throw new LanguageError(`Expected '=', shortcut assignment, '++', '--', or '()' after 'my ${fieldName}'.`, lineNumber, "Parser");
    }

    if (firstWord === "parent") {
      if (classDepth === 0) throw new LanguageError("'parent' can only be used inside a class method.", lineNumber, "Parser");
      const pNode = parsePrimary(lineNumber);
      if (pNode.type !== "PARENT_CALL") throw new LanguageError("Invalid 'parent' call.", lineNumber, "Parser");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "PARENT_CALL_STMT", call: pNode, line: lineNumber };
    }

    if (firstWord === "ask") {
      const aNode = parsePrimary(lineNumber);
      if (!aNode || aNode.type !== "ASK_CALL") throw new LanguageError("Invalid 'ask' statement.", lineNumber, "Parser");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ASK_STMT", call: aNode, line: lineNumber };
    }

    if (/^[A-Z]/.test(firstWord) && peek(1)?.type === "IDENTIFIER" && peek(2)?.type === "LPAREN" && classDepth > 0) {
      const tNode = parsePrimary(lineNumber);
      if (tNode.type === "TRAIT_CALL") {
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "TRAIT_CALL_STMT", call: tNode, line: lineNumber };
      }
    }

    if (peek(1)?.type === "DOT") {
      const post = parsePostfix(lineNumber);
      if (post.type === "ASK_CALL") {
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "ASK_STMT", call: post, line: lineNumber };
      }
      if (post.type === "GET_PROP") {
        if (peek()?.type === "PLUS_PLUS" || peek()?.type === "MINUS_MINUS") {
          const op = String(advance().value) as "++" | "--";
          expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
          return { type: "PROP_INC_DEC", target: post.target, propName: post.propName, op, viaDot: true, line: lineNumber };
        }
        if (peek()?.type === "EQUALS" || peek()?.type === "COMPOUND_ASSIGN") {
          const eqTok = advance();
          const valueNode = parseExpression(lineNumber);
          expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
          if (eqTok.type === "COMPOUND_ASSIGN") {
            const rawOp = String(eqTok.value);
            return { type: "SET_PROP", target: post.target, propName: post.propName, valueNode, op: COMPOUND_TO_OP[rawOp], rawOp, viaDot: true, line: lineNumber };
          }
          return { type: "SET_PROP", target: post.target, propName: post.propName, valueNode, viaDot: true, line: lineNumber };
        }
      }
      throw new LanguageError("Expected '=', shortcut assignment, '++', '--', or '()' after dot access.", lineNumber, "Parser");
    }

    if (
      isIdent(peek(1), "of") &&
      !RESERVED_KEYWORDS.has(firstWord) &&
      (peek(2)?.type === "LBRACKET" || (peek(2)?.type === "IDENTIFIER" && /^[A-Z]/.test(String(peek(2)?.value))))
    ) {
      // English field assignment: name of [rex] = "Max"  /  age of [rex] += 1  /  count of Dog = 5
      const savedPos = pos;
      const gNode = parsePrimary(lineNumber);
      if (gNode && gNode.type === "GET_PROP") {
        if (peek()?.type === "PLUS_PLUS" || peek()?.type === "MINUS_MINUS") {
          const op = String(advance().value) as "++" | "--";
          expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
          return { type: "PROP_INC_DEC", target: gNode.target, propName: gNode.propName, op, viaDot: false, line: lineNumber };
        }
        if (peek()?.type === "EQUALS" || peek()?.type === "COMPOUND_ASSIGN") {
          const eqTok = advance();
          const valueNode = parseExpression(lineNumber);
          expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
          if (eqTok.type === "COMPOUND_ASSIGN") {
            const rawOp = String(eqTok.value);
            return { type: "SET_PROP", target: gNode.target, propName: gNode.propName, valueNode, op: COMPOUND_TO_OP[rawOp], rawOp, viaDot: false, line: lineNumber };
          }
          return { type: "SET_PROP", target: gNode.target, propName: gNode.propName, valueNode, viaDot: false, line: lineNumber };
        }
      }
      pos = savedPos;
    }

    if (!isVarLike && firstWord === "global") {
      if (!insideFunction) {
        throw new LanguageError("'global' can only be used inside a function (not at the top level).", lineNumber, "Parser");
      }
      advance();
      const names: string[] = [];
      while (true) {
        const gTok = peek();
        if (!gTok || gTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a variable name after 'global'.", lineNumber, "Parser");
        }
        const gName = String(advance().value);
        validateCamelCase(gName, gTok.line, "variable name", activeGroups);
        names.push(gName);
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "GLOBAL_DECL", names, line: lineNumber };
    }

    if (!isVarLike && firstWord === "constant") {
      advance();
      const cTok = peek();
      if (!cTok || cTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a name after 'constant'. Example: constant maxScore = 100", lineNumber, "Parser");
      }
      const cName = String(advance().value);
      validateCamelCase(cName, cTok.line, "constant name", activeGroups);
      if (!peek() || peek()!.type !== "EQUALS") {
        throw new LanguageError(`Expected '=' after 'constant ${cName}'.`, lineNumber, "Parser");
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CONST_ASSIGN", name: cName, valueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "declare") {
      advance();
      const dTok = peek();
      if (!dTok || dTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a variable name after 'declare'. Example: declare age as integer = 5", lineNumber, "Parser");
      }
      const dName = String(advance().value);
      validateCamelCase(dName, dTok.line, "variable name", activeGroups);
      expectIdent("as", "Expected 'as' in 'declare age as integer = 5'.", lineNumber);
      const tTok = peek();
      const rawType = tTok && tTok.type === "IDENTIFIER" ? String(tTok.value) : "";
      if (!rawType || (!DECLARED_TYPES.has(rawType) && !/^[A-Z]/.test(rawType))) {
        throw new LanguageError(
          "Expected a valid type after 'as': integer, decimal, number, text, list, set, dictionary, table, function, truth, object, or a Class name.",
          lineNumber,
          "Parser",
        );
      }
      const declaredType = String(advance().value) as DeclaredType;
      let allowNothing = false;
      if (peek()?.type === "OR" && isIdent(peek(1), "nothing")) {
        advance(); advance();
        allowNothing = true;
      }
      if (!peek() || peek()!.type !== "EQUALS") {
        throw new LanguageError(`Expected '=' in 'declare ${dName} as ${declaredType} = ...'.`, lineNumber, "Parser");
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DECLARE_TYPED", name: dName, declaredType, allowNothing, valueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "enum") {
      advance();
      const eTok = peek();
      if (!eTok || eTok.type !== "IDENTIFIER") {
        throw new LanguageError("Expected a name after 'enum'. Example: enum colors is red, green, blue", lineNumber, "Parser");
      }
      const enumName = String(advance().value);
      validateCamelCase(enumName, eTok.line, "enum name", activeGroups);
      if (!peek() || peek()!.type !== "IS") {
        throw new LanguageError(`Expected 'is' in 'enum ${enumName} is red, green, blue'.`, lineNumber, "Parser");
      }
      advance();
      const members: string[] = [];
      const seen = new Set<string>();
      while (true) {
        const mTok = peek();
        if (!mTok || mTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected an enum member name.", lineNumber, "Parser");
        }
        const mName = String(advance().value);
        validateCamelCase(mName, mTok.line, "enum member name", activeGroups);
        if (seen.has(mName)) throw new LanguageError(`Duplicate enum member '${mName}' in '${enumName}'.`, mTok.line, "Parser");
        seen.add(mName);
        members.push(mName);
        if (peek()?.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ENUM_DECL", enumName, members, line: lineNumber };
    }

    if (!isVarLike && firstWord === "yield") {
      if (!insideFunction) {
        throw new LanguageError("'yield' can only be used inside a function (to make a generator).", lineNumber, "Parser");
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "YIELD_STMT", valueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "after") {
      advance();
      const secondsNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(lineNumber));
      if (!isIdent(peek(), "second") && !isIdent(peek(), "seconds")) {
        throw new LanguageError("Expected 'seconds' (or 'second') in 'after 2 seconds do ...'.", lineNumber, "Parser");
      }
      advance();
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'after N seconds do ...'.", lineNumber, "Parser");
      }
      advance();
      const bRes = parseBranchBody("'after' timer", insideFunction, stopOnElse, false, stopOnFail, stopOnWhen);
      return { type: "AFTER_DO", secondsNode, body: bRes.body, line: lineNumber };
    }

    if (!isVarLike && firstWord === "every") {
      advance();
      const secondsNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(lineNumber));
      if (!isIdent(peek(), "second") && !isIdent(peek(), "seconds")) {
        throw new LanguageError("Expected 'seconds' (or 'second') in 'every 1 seconds do ...'.", lineNumber, "Parser");
      }
      advance();
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'every N seconds do ...'.", lineNumber, "Parser");
      }
      advance();
      const bRes = parseBranchBody("'every' timer", insideFunction, stopOnElse, false, stopOnFail, stopOnWhen);
      let untilNode: ExprNode | null = null;
      if (isIdent(peek(), "until")) {
        advance();
        untilNode = parseExpression(lineNumber);
      }
      return { type: "EVERY_DO", secondsNode, body: bRes.body, untilNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "cancel") {
      advance();
      const timerNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CANCEL_TIMER", timerNode, line: lineNumber };
    }

    // sort [nums] [by [fn]] [descending] / reverse [nums] / shuffle [nums] (mutating statements)
    if (!isVarLike && firstWord === "sort") {
      advance();
      const target = withStopWords(["by", "descending"], () => parsePhraseTarget(lineNumber));
      let keyFnNode: ExprNode | null = null;
      if (isIdent(peek(), "by")) {
        advance();
        keyFnNode = withStopWords(["descending"], () => parsePhraseOperand(lineNumber));
      }
      let descending = false;
      if (isIdent(peek(), "descending")) {
        advance();
        descending = true;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "SORT_IN_PLACE", target, descending, keyFnNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "reverse") {
      advance();
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "REVERSE_IN_PLACE", target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "shuffle") {
      advance();
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "SHUFFLE_IN_PLACE", target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "move") {
      advance();
      const fromNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'move 2 to 5 in [nums]'.", lineNumber);
      const toNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'move 2 to 5 in [nums]'.", lineNumber, "Parser");
      }
      advance();
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "MOVE_IN_LIST", fromNode, toNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "raise") {
      advance();
      const messageNode = withStopWords(["kind"], () => parsePhraseOperand(lineNumber));
      let kindNode: ExprNode | null = null;
      if (isIdent(peek(), "kind")) {
        advance();
        kindNode = parsePhraseOperand(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "RAISE", messageNode, kindNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "show") {
      advance();
      const target = withStopWords(["as", "and"], () => parsePhraseOperand(lineNumber));
      let target2: ExprNode | null = null;
      if (peek()?.type === "AND") {
        advance();
        target2 = withStopWords(["as"], () => parsePhraseOperand(lineNumber));
      }
      expectIdent("as", "Expected 'as' in 'show [x] as table' or 'show [x] as <chart>'.", lineNumber);
      if (isIdent(peek(), "table")) {
        if (target2) {
          throw new LanguageError("'show [x] as table' only accepts one value.", lineNumber, "Parser");
        }
        advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SHOW_TABLE", target, line: lineNumber };
      }
      let chartKind: "bar" | "pie" | "histogram" | "line" | "scatter" | "boxplot" | "heatmap" | null = null;
      let chartPhrase = "chart";
      if (isIdent(peek(), "bar") && isIdent(peek(1), "graph")) {
        advance(); advance(); chartKind = "bar"; chartPhrase = "show ... as bar graph";
      } else if (isIdent(peek(), "piechart")) {
        advance(); chartKind = "pie"; chartPhrase = "show ... as piechart";
      } else if (isIdent(peek(), "histogram")) {
        advance(); chartKind = "histogram"; chartPhrase = "show ... as histogram";
      } else if (isIdent(peek(), "line") && isIdent(peek(1), "graph")) {
        advance(); advance(); chartKind = "line"; chartPhrase = "show ... as line graph";
      } else if (isIdent(peek(), "scatter") && isIdent(peek(1), "plot")) {
        advance(); advance(); chartKind = "scatter"; chartPhrase = "show ... as scatter plot";
      } else if (isIdent(peek(), "box") && isIdent(peek(1), "plot")) {
        advance(); advance(); chartKind = "boxplot"; chartPhrase = "show ... as box plot";
      } else if (isIdent(peek(), "heatmap")) {
        advance(); chartKind = "heatmap"; chartPhrase = "show ... as heatmap";
      }
      if (!chartKind) {
        throw new LanguageError(
          "Expected 'table', 'bar graph', 'piechart', 'histogram', 'line graph', 'scatter plot', 'box plot', or 'heatmap' after 'show ... as'.",
          lineNumber,
          "Parser",
        );
      }
      if (!activeGroups.has("charts")) {
        throw new LanguageError(`'${chartPhrase}' needs: use charts`, lineNumber, "Parser");
      }
      let binsNode: ExprNode | null = null;
      let titleNode: ExprNode | null = null;
      let xLabelNode: ExprNode | null = null;
      let yLabelNode: ExprNode | null = null;
      let colorNode: ExprNode | null = null;
      while (true) {
        if (isIdent(peek(), "with") && chartKind === "histogram") {
          advance();
          binsNode = withStopWords(["bins", "bin"], () => parsePhraseOperand(lineNumber));
          if (isIdent(peek(), "bins") || isIdent(peek(), "bin")) advance();
          continue;
        }
        if (isIdent(peek(), "titled")) {
          advance();
          titleNode = withStopWords(["titled", "colored", "x", "y"], () => parsePhraseOperand(lineNumber));
          continue;
        }
        if (isIdent(peek(), "x") && isIdent(peek(1), "label")) {
          advance(); advance();
          xLabelNode = withStopWords(["titled", "colored", "x", "y"], () => parsePhraseOperand(lineNumber));
          continue;
        }
        if (isIdent(peek(), "y") && isIdent(peek(1), "label")) {
          advance(); advance();
          yLabelNode = withStopWords(["titled", "colored", "x", "y"], () => parsePhraseOperand(lineNumber));
          continue;
        }
        if (isIdent(peek(), "colored")) {
          advance();
          colorNode = withStopWords(["titled", "colored", "x", "y"], () => parsePhraseOperand(lineNumber));
          continue;
        }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "SHOW_CHART", kind: chartKind, target, target2, binsNode, titleNode, xLabelNode, yLabelNode, colorNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "export") {
      advance();
      const names: string[] = [];
      while (true) {
        const idTok = peek();
        if (!idTok || idTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a name after 'export'. Example: export doubleIt, tripleIt", lineNumber, "Parser");
        }
        names.push(String(advance().value));
        if (peek()?.type === "COMMA") { advance(); continue; }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "EXPORT_DECL", names, line: lineNumber };
    }
    if (!isVarLike && firstWord === "profile") {
      advance();
      const bRes = parseBranchBody("'profile' block", insideFunction, stopOnElse, insideLoop, stopOnFail, stopOnWhen);
      return { type: "PROFILE_BLOCK", body: bRes.body, line: lineNumber };
    }
    // Phase 6 (v18): Graphics, Sound & Forms statements
    if (!isVarLike && firstWord === "new" && isIdent(peek(1), "canvas")) {
      if (!activeGroups.has("graphics")) throw new LanguageError("'new canvas' needs: use graphics", lineNumber, "Parser");
      advance(); advance();
      const widthNode = withStopWords(["by"], () => parsePhraseOperand(lineNumber));
      expectIdent("by", "Expected 'by' in 'new canvas 400 by 300'.", lineNumber);
      const heightNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CANVAS_NEW", widthNode, heightNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "fill" && isIdent(peek(1), "canvas")) {
      if (!activeGroups.has("graphics")) throw new LanguageError("'fill canvas' needs: use graphics", lineNumber, "Parser");
      advance(); advance();
      expectIdent("with", "Expected 'with' in 'fill canvas with \"white\"'.", lineNumber);
      const colorNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CANVAS_FILL", colorNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "clear" && isIdent(peek(1), "canvas")) {
      if (!activeGroups.has("graphics")) throw new LanguageError("'clear canvas' needs: use graphics", lineNumber, "Parser");
      advance(); advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CANVAS_CLEAR", line: lineNumber };
    }
    if (!isVarLike && firstWord === "clear" && isIdent(peek(1), "form")) {
      if (!activeGroups.has("forms")) throw new LanguageError("'clear form' needs: use forms", lineNumber, "Parser");
      advance(); advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "FORM_CLEAR", line: lineNumber };
    }
    if (!isVarLike && firstWord === "draw") {
      if (!activeGroups.has("graphics")) throw new LanguageError("'draw' needs: use graphics", lineNumber, "Parser");
      advance();
      if (isIdent(peek(), "circle")) {
        advance();
        expectIdent("at", "Expected 'at' in 'draw circle at x, y radius r colored \"red\"'.", lineNumber);
        const xNode = parseExpression(lineNumber);
        if (peek()?.type !== "COMMA") throw new LanguageError("Expected ',' between x and y in 'draw circle'.", lineNumber, "Parser");
        advance();
        const yNode = withStopWords(["radius"], () => parseExpression(lineNumber));
        expectIdent("radius", "Expected 'radius' in 'draw circle at x, y radius r colored \"red\"'.", lineNumber);
        const radiusNode = withStopWords(["colored"], () => parsePhraseOperand(lineNumber));
        expectIdent("colored", "Expected 'colored' in 'draw circle'.", lineNumber);
        const colorNode = withStopWords(["filled"], () => parsePhraseOperand(lineNumber));
        const filled = isIdent(peek(), "filled");
        if (filled) advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_CIRCLE", xNode, yNode, radiusNode, colorNode, filled, line: lineNumber };
      }
      if (isIdent(peek(), "rectangle")) {
        advance();
        expectIdent("at", "Expected 'at' in 'draw rectangle at x, y size w by h colored \"blue\"'.", lineNumber);
        const xNode = parseExpression(lineNumber);
        if (peek()?.type !== "COMMA") throw new LanguageError("Expected ',' between x and y in 'draw rectangle'.", lineNumber, "Parser");
        advance();
        const yNode = withStopWords(["size"], () => parseExpression(lineNumber));
        expectIdent("size", "Expected 'size' in 'draw rectangle'.", lineNumber);
        const wNode = withStopWords(["by"], () => parsePhraseOperand(lineNumber));
        expectIdent("by", "Expected 'by' in 'draw rectangle'.", lineNumber);
        const hNode = withStopWords(["colored"], () => parsePhraseOperand(lineNumber));
        expectIdent("colored", "Expected 'colored' in 'draw rectangle'.", lineNumber);
        const colorNode = withStopWords(["filled"], () => parsePhraseOperand(lineNumber));
        const filled = isIdent(peek(), "filled");
        if (filled) advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_RECT", xNode, yNode, wNode, hNode, colorNode, filled, line: lineNumber };
      }
      if (isIdent(peek(), "line")) {
        advance();
        expectIdent("from", "Expected 'from' in 'draw line from x1, y1 to x2, y2 colored \"black\"'.", lineNumber);
        const x1Node = parseExpression(lineNumber);
        if (peek()?.type !== "COMMA") throw new LanguageError("Expected ',' between x1 and y1.", lineNumber, "Parser");
        advance();
        const y1Node = withStopWords(["to"], () => parseExpression(lineNumber));
        expectIdent("to", "Expected 'to' in 'draw line'.", lineNumber);
        const x2Node = parseExpression(lineNumber);
        if (peek()?.type !== "COMMA") throw new LanguageError("Expected ',' between x2 and y2.", lineNumber, "Parser");
        advance();
        const y2Node = withStopWords(["colored"], () => parseExpression(lineNumber));
        expectIdent("colored", "Expected 'colored' in 'draw line'.", lineNumber);
        const colorNode = withStopWords(["width"], () => parsePhraseOperand(lineNumber));
        let widthNode: ExprNode | null = null;
        if (isIdent(peek(), "width")) { advance(); widthNode = parsePhraseOperand(lineNumber); }
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_LINE", x1Node, y1Node, x2Node, y2Node, colorNode, widthNode, line: lineNumber };
      }
      if (isIdent(peek(), "text")) {
        advance();
        const textNode = withStopWords(["at"], () => parsePhraseOperand(lineNumber));
        expectIdent("at", "Expected 'at' in 'draw text \"hi\" at 10, 20 colored \"black\"'.", lineNumber);
        const xNode = parseExpression(lineNumber);
        if (peek()?.type !== "COMMA") throw new LanguageError("Expected ',' between x and y in 'draw text'.", lineNumber, "Parser");
        advance();
        const yNode = withStopWords(["size", "colored"], () => parseExpression(lineNumber));
        let sizeNode: ExprNode | null = null;
        if (isIdent(peek(), "size")) { advance(); sizeNode = withStopWords(["colored"], () => parsePhraseOperand(lineNumber)); }
        expectIdent("colored", "Expected 'colored' in 'draw text'.", lineNumber);
        const colorNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_TEXT", textNode, xNode, yNode, sizeNode, colorNode, line: lineNumber };
      }
      if (isIdent(peek(), "polygon")) {
        advance();
        const pointsNode = withStopWords(["colored"], () => parsePhraseOperand(lineNumber));
        expectIdent("colored", "Expected 'colored' in 'draw polygon [[...]] colored \"green\"'.", lineNumber);
        const colorNode = withStopWords(["filled"], () => parsePhraseOperand(lineNumber));
        const filled = isIdent(peek(), "filled");
        if (filled) advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_POLYGON", pointsNode, colorNode, filled, line: lineNumber };
      }
      if (isIdent(peek(), "image") && isIdent(peek(1), "of")) {
        advance(); advance();
        const gridNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "CANVAS_DRAW_IMAGE", gridNode, line: lineNumber };
      }
      throw new LanguageError("Expected circle, rectangle, line, text, polygon, or image after 'draw'.", lineNumber, "Parser");
    }
    if (!isVarLike && firstWord === "play") {
      if (!activeGroups.has("sound")) throw new LanguageError("'play' needs: use sound", lineNumber, "Parser");
      advance();
      if (isIdent(peek(), "tone")) {
        advance();
        const freqNode = withStopWords(["for"], () => parsePhraseOperand(lineNumber));
        if (peek()?.type !== "FOR") throw new LanguageError("Expected 'for' in 'play tone 440 for 0.5 seconds'.", lineNumber, "Parser");
        advance();
        const durNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(lineNumber));
        if (isIdent(peek(), "second") || isIdent(peek(), "seconds")) advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SOUND_TONE", freqNode, durNode, line: lineNumber };
      }
      if (isIdent(peek(), "note")) {
        advance();
        const noteNode = withStopWords(["for"], () => parsePhraseOperand(lineNumber));
        if (peek()?.type !== "FOR") throw new LanguageError("Expected 'for' in 'play note \"C4\" for 1 seconds'.", lineNumber, "Parser");
        advance();
        const durNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(lineNumber));
        if (isIdent(peek(), "second") || isIdent(peek(), "seconds")) advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SOUND_NOTE", noteNode, durNode, line: lineNumber };
      }
      if (isIdent(peek(), "notes")) {
        advance();
        const notesNode = withStopWords(["at"], () => parsePhraseOperand(lineNumber));
        let tempoNode: ExprNode | null = null;
        if (isIdent(peek(), "at") && isIdent(peek(1), "tempo")) {
          advance(); advance();
          tempoNode = parsePhraseOperand(lineNumber);
        }
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SOUND_NOTES", notesNode, tempoNode, line: lineNumber };
      }
      throw new LanguageError("Expected tone, note, or notes after 'play'.", lineNumber, "Parser");
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "button")) {
      if (!activeGroups.has("forms")) throw new LanguageError("'add button' needs: use forms", lineNumber, "Parser");
      advance(); advance();
      const labelNode = withStopWords(["do"], () => parsePhraseOperand(lineNumber));
      if (peek()?.type !== "DO") throw new LanguageError("Missing 'do' in 'add button \"Go\" do ...'.", lineNumber, "Parser");
      advance();
      const bRes = parseBranchBody("button handler", insideFunction, false, false, false, false);
      return { type: "FORM_ADD_BUTTON", labelNode, body: bRes.body, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && (isIdent(peek(1), "textbox") || isIdent(peek(1), "checkbox"))) {
      if (!activeGroups.has("forms")) throw new LanguageError(`'add ${String(peek(1)!.value)}' needs: use forms`, lineNumber, "Parser");
      advance();
      const wKind = String(advance().value) as "textbox" | "checkbox";
      const labelNode = withStopWords(["as"], () => parsePhraseOperand(lineNumber));
      expectIdent("as", `Expected 'as [var]' in 'add ${wKind}'.`, lineNumber);
      const tgt = parsePhraseTarget(lineNumber);
      if (tgt.type !== "VAR_REF") throw new LanguageError("Form binding must be a variable name in [ ].", lineNumber, "Parser");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "FORM_ADD_INPUT", kind: wKind, labelNode, varName: tgt.name, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "slider")) {
      if (!activeGroups.has("forms")) throw new LanguageError("'add slider' needs: use forms", lineNumber, "Parser");
      advance(); advance();
      const labelNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      expectIdent("from", "Expected 'from' in 'add slider \"Speed\" from 1 to 10 as [speed]'.", lineNumber);
      const minNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'add slider'.", lineNumber);
      const maxNode = withStopWords(["as"], () => parsePhraseOperand(lineNumber));
      expectIdent("as", "Expected 'as [var]' in 'add slider'.", lineNumber);
      const tgt = parsePhraseTarget(lineNumber);
      if (tgt.type !== "VAR_REF") throw new LanguageError("Slider binding must be a variable name in [ ].", lineNumber, "Parser");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "FORM_ADD_SLIDER", labelNode, minNode, maxNode, varName: tgt.name, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "dropdown")) {
      if (!activeGroups.has("forms")) throw new LanguageError("'add dropdown' needs: use forms", lineNumber, "Parser");
      advance(); advance();
      const labelNode = withStopWords(["with"], () => parsePhraseOperand(lineNumber));
      expectIdent("with", "Expected 'with' in 'add dropdown \"Color\" with [[\"red\", \"blue\"]] as [color]'.", lineNumber);
      const optionsNode = withStopWords(["as"], () => parsePhraseOperand(lineNumber));
      expectIdent("as", "Expected 'as [var]' in 'add dropdown'.", lineNumber);
      const tgt = parsePhraseTarget(lineNumber);
      if (tgt.type !== "VAR_REF") throw new LanguageError("Dropdown binding must be a variable name in [ ].", lineNumber, "Parser");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "FORM_ADD_DROPDOWN", labelNode, optionsNode, varName: tgt.name, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "label")) {
      if (!activeGroups.has("forms")) throw new LanguageError("'add label' needs: use forms", lineNumber, "Parser");
      advance(); advance();
      const labelNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "FORM_ADD_LABEL", labelNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "test") {
      if (!activeGroups.has("test")) throw new LanguageError("'test' needs: use test", lineNumber, "Parser");
      advance();
      const nTok = peek();
      if (!nTok || nTok.type !== "STRING") throw new LanguageError("Expected a quoted test name. Example: test \"adds up\" do { ... }", lineNumber, "Parser");
      const name = String(advance().value);
      if (!peek() || peek()!.type !== "DO") throw new LanguageError("Missing 'do' in 'test \"name\" do ...'.", lineNumber, "Parser");
      advance();
      const bRes = parseBranchBody(`test "${name}"`, true, false, false, false, false);
      return { type: "TEST_DEF", name, body: bRes.body, line: lineNumber };
    }
    if (!isVarLike && firstWord === "setup") {
      if (!activeGroups.has("test")) throw new LanguageError("'setup' needs: use test", lineNumber, "Parser");
      advance();
      const bRes = parseBranchBody("'setup' block", insideFunction, false, false, false, false);
      return { type: "SETUP_BLOCK", body: bRes.body, line: lineNumber };
    }
    if (!isVarLike && firstWord === "assert") {
      if (!activeGroups.has("test")) throw new LanguageError("'assert' needs: use test", lineNumber, "Parser");
      advance();
      const condition = withStopWords(["message"], () => parseExpression(lineNumber));
      let messageNode: ExprNode | null = null;
      if (isIdent(peek(), "message")) {
        advance();
        messageNode = parsePhraseOperand(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ASSERT_STMT", condition, messageNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "expect") {
      if (!activeGroups.has("test")) throw new LanguageError("'expect' needs: use test", lineNumber, "Parser");
      advance();
      const actualNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'expect [x] to equal ...'.", lineNumber);
      if (isIdent(peek(), "equal")) {
        advance();
        const expectedNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "EXPECT_STMT", mode: "equal", actualNode, expectedNode, line: lineNumber };
      }
      if (peek()?.type === "FAIL") {
        advance();
        let expectedNode: ExprNode | null = null;
        if (isIdent(peek(), "with")) { advance(); expectedNode = parsePhraseOperand(lineNumber); }
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "EXPECT_STMT", mode: "fail", actualNode, expectedNode, line: lineNumber };
      }
      if (isIdent(peek(), "be") && isIdent(peek(1), "a")) {
        advance(); advance();
        const tTok = advance();
        if (!tTok || tTok.type !== "IDENTIFIER") {
          throw new LanguageError("Expected a class, trait, or type name after 'expect [...] to be a'.", lineNumber, "Parser");
        }
        let typeName = String(tTok.value);
        if (typeName === "min" && isIdent(peek(), "heap")) { advance(); typeName = "min heap"; }
        else if (typeName === "max" && isIdent(peek(), "heap")) { advance(); typeName = "max heap"; }
        else if (typeName === "linked" && isIdent(peek(), "list")) { advance(); typeName = "linked list"; }
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "EXPECT_STMT", mode: "beA", actualNode, typeName, line: lineNumber };
      }
      if (isIdent(peek(), "be") && isIdent(peek(1), "close") && isIdent(peek(2), "to")) {
        advance(); advance(); advance();
        const expectedNode = withStopWords(["within"], () => parsePhraseOperand(lineNumber));
        expectIdent("within", "Expected 'within' in 'expect [x] to be close to 3.14 within 0.01'.", lineNumber);
        const withinNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "EXPECT_STMT", mode: "close", actualNode, expectedNode, withinNode, line: lineNumber };
      }
      if (isIdent(peek(), "contain")) {
        advance();
        const expectedNode = parsePhraseOperand(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "EXPECT_STMT", mode: "contain", actualNode, expectedNode, line: lineNumber };
      }
      throw new LanguageError("Expected 'equal', 'fail', 'be close to', or 'contain' after 'expect [...] to'.", lineNumber, "Parser");
    }
    if (!isVarLike && firstWord === "run" && isIdent(peek(1), "tests")) {
      if (!activeGroups.has("test")) throw new LanguageError("'run tests' needs: use test", lineNumber, "Parser");
      advance(); advance();
      let filterNode: ExprNode | null = null;
      if (isIdent(peek(), "named")) {
        advance();
        filterNode = parsePhraseOperand(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "RUN_TESTS", filterNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "write") {
      if (!activeGroups.has("storage")) throw new LanguageError("'write ... to file' needs: use storage", lineNumber, "Parser");
      advance();
      const valueNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to file' in 'write [t] to file \"notes.txt\"'.", lineNumber);
      expectIdent("file", "Expected 'file' in 'write [t] to file \"notes.txt\"'.", lineNumber);
      const filenameNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "WRITE_TEXT_FILE", valueNode, filenameNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "clear" && isIdent(peek(1), "all") && isIdent(peek(2), "saved")) {
      if (!activeGroups.has("storage")) throw new LanguageError("'clear all saved' needs: use storage", lineNumber, "Parser");
      advance(); advance(); advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "STORAGE_CLEAR_ALL", line: lineNumber };
    }
    if (!isVarLike && firstWord === "save") {
      advance();
      const valueNode = withStopWords(["as"], () => parsePhraseOperand(lineNumber));
      expectIdent("as", "Expected 'as' in 'save [t] as csv' or 'save [x] as \"name\"'.", lineNumber);
      if (isIdent(peek(), "csv")) {
        if (!activeGroups.has("data")) throw new LanguageError("'save ... as csv' needs: use data", lineNumber, "Parser");
        advance();
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "SAVE_AS_CSV", target: valueNode, line: lineNumber };
      }
      if (!activeGroups.has("storage")) throw new LanguageError("'save [x] as \"name\"' needs: use storage", lineNumber, "Parser");
      const keyNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "STORAGE_SAVE", valueNode, keyNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "rename" && isIdent(peek(1), "column")) {
      if (!activeGroups.has("data")) {
        throw new LanguageError("'rename column' needs: use data", lineNumber, "Parser");
      }
      advance(); advance();
      const oldNameNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'rename column \"a\" to \"b\" in [t]'.", lineNumber);
      const newNameNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'rename column \"a\" to \"b\" in [t]'.", lineNumber, "Parser");
      advance();
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "RENAME_COL_IN", oldNameNode, newNameNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "drop" && isIdent(peek(1), "column")) {
      if (!activeGroups.has("data")) {
        throw new LanguageError("'drop column' needs: use data", lineNumber, "Parser");
      }
      advance(); advance();
      const colNameNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      expectIdent("from", "Expected 'from' in 'drop column \"a\" from [t]'.", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DROP_COL_FROM", colNameNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "clear" && isIdent(peek(1), "output")) {
      advance();
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CLEAR_OUTPUT", line: lineNumber };
    }
    if (!isVarLike && firstWord === "wait") {
      advance();
      const secondsNode = withStopWords(["second", "seconds"], () => parsePhraseOperand(lineNumber));
      if (!isIdent(peek(), "second") && !isIdent(peek(), "seconds")) {
        throw new LanguageError("Expected 'seconds' (or 'second') in 'wait 2 seconds'.", lineNumber, "Parser");
      }
      advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "WAIT_SECONDS", secondsNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "jump") {
      advance();
      const lblTok = peek();
      if (!lblTok || lblTok.type !== "IDENTIFIER") {
        throw new LanguageError(`Expected a label name after 'jump' (got ${tokenLabel(lblTok)}).`, lineNumber, "Parser");
      }
      const label = String(advance().value);
      validateCamelCase(label, lblTok.line, "label name");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "JUMP_LABEL", label, line: lineNumber };
    }
    if (!isVarLike && firstWord === "goto") {
      advance();
      const lblTok = peek();
      if (!lblTok || lblTok.type !== "IDENTIFIER") {
        throw new LanguageError(`Expected a label name after 'goto' (got ${tokenLabel(lblTok)}).`, lineNumber, "Parser");
      }
      const label = String(advance().value);
      validateCamelCase(label, lblTok.line, "label name");
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "GOTO", label, line: lineNumber };
    }
    if (!isVarLike && firstWord === "repeat") {
      advance();
      const countNode = withStopWords(["times"], () => parsePhraseOperand(lineNumber));
      expectIdent("times", "Expected 'times' in 'repeat 5 times do ...'.", lineNumber);
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError("Missing 'do' in 'repeat' loop. Example: repeat 5 times do put hi", lineNumber, "Parser");
      }
      advance();
      const bodyResult = parseBranchBody("'repeat' loop", insideFunction, stopOnElse, true);
      if (bodyResult.isBraced && peek() && !isEndOfStatement(peek()) && !(stopOnElse && peek()!.type === "ELSE")) {
        throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
      }
      return { type: "REPEAT_TIMES", countNode, body: bodyResult.body, line: lineNumber };
    }
    if (!isVarLike && firstWord === "unless") {
      advance();
      const condition = parseExpression(lineNumber);
      if (peek() && peek()!.type === "EQUALS") {
        throw new LanguageError("Found '=' in 'unless' condition. Use '==' to compare values, not '='.", peek()!.line, "Parser");
      }
      if (!peek() || peek()!.type !== "THEN") {
        throw new LanguageError("Missing 'then' after condition in 'unless'. Example: unless x > 0 then put non-positive", lineNumber, "Parser");
      }
      advance();
      const bodyResult = parseBranchBody("'unless' block", insideFunction, true, insideLoop);
      let elseBody: StmtNode[] | null = null;
      let lastWasBraced = bodyResult.isBraced;
      let elseOffset = -1;
      if (peek() && peek()!.type === "ELSE") elseOffset = 0;
      else if (lastWasBraced) elseOffset = peekNextElseOffset();
      if (elseOffset !== -1) {
        for (let k = 0; k < elseOffset; k++) advance();
        advance();
        const elseResult = parseBranchBody("'else' block", insideFunction, true, insideLoop);
        elseBody = elseResult.body;
        lastWasBraced = elseResult.isBraced;
      }
      if (lastWasBraced && peek() && !isEndOfStatement(peek()) && peek()!.type !== "RBRACE") {
        throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
      }
      return {
        type: "IF",
        branches: [{ condition: { type: "UNARY_NOT", operand: condition, line: lineNumber }, body: bodyResult.body, line: lineNumber }],
        elseBody,
        line: lineNumber,
      };
    }
    if (!isVarLike && firstWord === "choose") {
      advance();
      const targetNode = withStopWords(["when"], () => parsePhraseOperand(lineNumber));
      const branches: ChooseBranch[] = [];
      let elseBody: StmtNode[] | null = null;

      const parseWhenBranch = (): ChooseBranch => {
        const wTok = advance();
        const patterns: PatternNode[] = [];
        const matchValues: ExprNode[] = [];
        while (true) {
          const pat = parsePattern(wTok.line);
          patterns.push(pat);
          if (pat.kind === "value") matchValues.push(pat.expr);
          if (peek()?.type === "COMMA") {
            advance();
            continue;
          }
          break;
        }
        if (!peek() || peek()!.type !== "THEN") {
          throw new LanguageError("Missing 'then' after 'when' in 'choose'.", wTok.line, "Parser");
        }
        advance();
        const bRes = parseBranchBody("'when' branch", insideFunction, true, insideLoop, stopOnFail, true);
        return { matchValues, patterns, body: bRes.body, line: wTok.line };
      };

      const isBracedChoose = Boolean(peek() && peek()!.type === "LBRACE");
      if (isBracedChoose) {
        advance();
        skipSeparators();
        while (peek() && peek()!.type !== "RBRACE") {
          if (isIdent(peek(), "when")) {
            branches.push(parseWhenBranch());
            skipSeparators();
            continue;
          }
          if (peek()!.type === "ELSE") {
            const eTok = advance();
            const eRes = parseBranchBody("'else' branch in 'choose'", insideFunction, false, insideLoop, stopOnFail, true);
            elseBody = eRes.body;
            skipSeparators();
            if (peek() && peek()!.type !== "RBRACE") {
              throw new LanguageError("Expected '}' after 'else' branch in 'choose'.", eTok.line, "Parser");
            }
            break;
          }
          throw new LanguageError(`Expected 'when', 'else', or '}' in 'choose' block (got ${tokenLabel(peek())}).`, peek()!.line, "Parser");
        }
        if (!peek() || peek()!.type !== "RBRACE") {
          throw new LanguageError(`Missing closing '}' for 'choose' block started on line ${lineNumber}.`, lineNumber, "Parser");
        }
        advance();
      } else {
        // Support both same-line and newline-indented `when` / `else` lines!
        while (true) {
          let off = 0;
          while (peek(off)?.type === "NEWLINE" || peek(off)?.type === "SEMICOLON") off++;
          if (isIdent(peek(off), "when")) {
            for (let k = 0; k < off; k++) advance();
            branches.push(parseWhenBranch());
            continue;
          }
          if (peek(off)?.type === "ELSE") {
            for (let k = 0; k < off; k++) advance();
            advance();
            const eRes = parseBranchBody("'else' branch in 'choose'", insideFunction, false, insideLoop, stopOnFail, false);
            elseBody = eRes.body;
          }
          break;
        }
      }
      if (branches.length === 0) {
        throw new LanguageError("Expected at least one 'when ... then ...' branch in 'choose'.", lineNumber, "Parser");
      }
      return { type: "CHOOSE", targetNode, branches, elseBody, line: lineNumber };
    }

    // add every item of [b] to [a]  |  add x to [target] [at i]  |  add n of x to [target] [at i]  |  add "key" as val to [dict]
    if (!isVarLike && firstWord === "cached") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'cached' needs: use dsa", lineNumber, "Parser");
      advance();
      const fnNode = parseFunctionDef();
      if (fnNode.type === "FUNC_DEF") fnNode.cached = true;
      return fnNode;
    }
    if (!isVarLike && firstWord === "clear" && isIdent(peek(1), "cache")) {
      if (!activeGroups.has("dsa")) throw new LanguageError("'clear cache' needs: use dsa", lineNumber, "Parser");
      advance(); advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "CLEAR_CACHE", line: lineNumber };
    }
    if (!isVarLike && firstWord === "push") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'push' needs: use dsa", lineNumber, "Parser");
      advance();
      if (isIdent(peek(), "front") || isIdent(peek(), "back")) {
        const side = String(advance().value);
        const valueNode = withStopWords(["onto"], () => parsePhraseOperand(lineNumber));
        expectIdent("onto", `Expected 'onto' in 'push ${side} ... onto [d]'.`, lineNumber);
        const target = parsePhraseTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "DSA_PUSH", op: side === "front" ? "pushFront" : "pushBack", valueNode, target, line: lineNumber };
      }
      const valueNode = withStopWords(["onto"], () => parsePhraseOperand(lineNumber));
      expectIdent("onto", "Expected 'onto' in 'push 5 onto [s]'.", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DSA_PUSH", op: "pushStack", valueNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "enqueue") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'enqueue' needs: use dsa", lineNumber, "Parser");
      advance();
      const valueNode = withStopWords(["into"], () => parsePhraseOperand(lineNumber));
      expectIdent("into", "Expected 'into' in 'enqueue 5 into [q]'.", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DSA_PUSH", op: "enqueue", valueNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "connect") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'connect' needs: use dsa", lineNumber, "Parser");
      advance();
      const aNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'connect \"a\" to \"b\" in [g]'.", lineNumber);
      const bNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'connect \"a\" to \"b\" in [g]'.", lineNumber, "Parser");
      advance();
      const graphNode = withStopWords(["with"], () => parsePhraseTarget(lineNumber));
      let weightNode: ExprNode | null = null;
      if (isIdent(peek(), "with") && isIdent(peek(1), "weight")) {
        advance(); advance();
        weightNode = parsePhraseOperand(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DSA_GRAPH_EDGE", mode: "connect", aNode, bNode, graphNode, weightNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "disconnect") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'disconnect' needs: use dsa", lineNumber, "Parser");
      advance();
      const aNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      expectIdent("from", "Expected 'from' in 'disconnect \"a\" from \"b\" in [g]'.", lineNumber);
      const bNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'disconnect \"a\" from \"b\" in [g]'.", lineNumber, "Parser");
      advance();
      const graphNode = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DSA_GRAPH_EDGE", mode: "disconnect", aNode, bNode, graphNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "join") {
      if (!activeGroups.has("dsa")) throw new LanguageError("'join ... and ... in' needs: use dsa", lineNumber, "Parser");
      advance();
      const aNode = withStopWords(["and"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'join 1 and 2 in [u]'.", lineNumber, "Parser");
      advance();
      const bNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'join 1 and 2 in [u]'.", lineNumber, "Parser");
      advance();
      const ufNode = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "DSA_UF_JOIN", aNode, bNode, ufNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "row")) {
      if (!activeGroups.has("data")) {
        throw new LanguageError("'add row' needs: use data", lineNumber, "Parser");
      }
      advance(); advance();
      const rowNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'add row [...] to [t]'.", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ADD_ROW_TO", rowNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "column")) {
      if (!activeGroups.has("data")) {
        throw new LanguageError("'add column' needs: use data", lineNumber, "Parser");
      }
      advance(); advance();
      const colNameNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'add column \"adult\" to [t] as age > 18'.", lineNumber);
      const target = withStopWords(["as"], () => parsePhraseTarget(lineNumber));
      expectIdent("as", "Expected 'as' in 'add column \"adult\" to [t] as age > 18'.", lineNumber);
      const exprNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ADD_COLUMN_TO", colNameNode, target, exprNode, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add" && isIdent(peek(1), "every") && isIdent(peek(2), "item") && isIdent(peek(3), "of")) {
      advance(); advance(); advance(); advance();
      const sourceNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      expectIdent("to", "Expected 'to' in 'add every item of [b] to [a]'.", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "ADD_EVERY_TO", sourceNode, target, line: lineNumber };
    }
    if (!isVarLike && firstWord === "add") {
      advance();
      let countNode: ExprNode | null = null;
      let asValueNode: ExprNode | null = null;
      let valueNode = withStopWords(["of", "as", "to", "with"], () => parsePhraseOperand(lineNumber));
      if (isIdent(peek(), "with") && isIdent(peek(1), "priority")) {
        if (!activeGroups.has("dsa")) throw new LanguageError("'with priority' needs: use dsa", lineNumber, "Parser");
        advance(); advance();
        const priorityNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
        expectIdent("to", "Expected 'to' in 'add \"task\" with priority 2 to [h]'.", lineNumber);
        const target = parsePhraseTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
        return { type: "DSA_HEAP_ADD", valueNode, priorityNode, target, line: lineNumber };
      }
      if (isIdent(peek(), "as")) {
        advance();
        asValueNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      } else if (isIdent(peek(), "of")) {
        advance();
        countNode = valueNode;
        valueNode = withStopWords(["to"], () => parsePhraseOperand(lineNumber));
      }
      expectIdent("to", "Expected 'to' in 'add' statement. Example: add 5 to [nums]", lineNumber);
      const target = withStopWords(["at"], () => parsePhraseTarget(lineNumber));
      let indexNode: ExprNode | null = null;
      if (isIdent(peek(), "at")) {
        if (asValueNode) {
          throw new LanguageError("Cannot use 'at' when adding a key/value pair to a dictionary.", lineNumber, "Parser");
        }
        advance();
        indexNode = parsePhraseOperand(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "ADD_TO", valueNode, countNode, target, indexNode, asValueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "remove") {
      advance();
      let mode: "first" | "all" | "at" = "first";
      let valueNode: ExprNode | null = null;
      let indexNode: ExprNode | null = null;
      if (isIdent(peek(), "all")) {
        mode = "all";
        advance();
        valueNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      } else if (isIdent(peek(), "at")) {
        mode = "at";
        advance();
        indexNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      } else {
        valueNode = withStopWords(["from"], () => parsePhraseOperand(lineNumber));
      }
      expectIdent("from", "Expected 'from' in 'remove' statement. Example: remove 5 from [nums]", lineNumber);
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "REMOVE_FROM", mode, valueNode, indexNode, target, line: lineNumber };
    }

    if (!isVarLike && firstWord === "replace") {
      advance();
      if (isIdent(peek(), "all")) {
        advance();
        const oldNode = withStopWords(["with"], () => parsePhraseOperand(lineNumber));
        expectIdent("with", "Expected 'with' in 'replace all \"a\" with \"b\" in [text]'.", lineNumber);
        const newNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
        if (!peek() || peek()!.type !== "IN") {
          throw new LanguageError("Expected 'in' in 'replace all \"a\" with \"b\" in [text]'.", lineNumber, "Parser");
        }
        advance();
        const target = parsePhraseTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
        return { type: "REPLACE_ALL_STMT", oldNode, newNode, target, line: lineNumber };
      }
      const indexNode = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'replace [i] in [list] with [x]'.", lineNumber, "Parser");
      }
      advance();
      const target = withStopWords(["with"], () => parsePhraseTarget(lineNumber));
      expectIdent("with", "Expected 'with' in 'replace [i] in [list] with [x]'.", lineNumber);
      const valueNode = parsePhraseOperand(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "REPLACE_AT", indexNode, target, valueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "swap") {
      advance();
      const firstPart = withStopWords(["and"], () => parsePhraseOperand(lineNumber));
      if (!peek() || peek()!.type !== "AND") {
        throw new LanguageError("Expected 'and' in 'swap'. Example: swap [a] and [b]  or  swap 1 and 2 in [nums]", lineNumber, "Parser");
      }
      advance();
      const secondPart = withStopWords(["in"], () => parsePhraseOperand(lineNumber));
      if (peek() && peek()!.type === "IN") {
        advance();
        const target = parsePhraseTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
        return { type: "SWAP_IN_LIST", iNode: firstPart, jNode: secondPart, target, line: lineNumber };
      }
      if (firstPart.type !== "VAR_REF" || secondPart.type !== "VAR_REF") {
        throw new LanguageError("swap [a] and [b] requires two bracketed variable names (or use: swap 1 and 2 in [list]).", lineNumber, "Parser");
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "SWAP_VARS", aName: firstPart.name, bName: secondPart.name, line: lineNumber };
    }

    if (!isVarLike && firstWord === "clear") {
      advance();
      const target = parsePhraseTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "CLEAR_TARGET", target, line: lineNumber };
    }

    if (peek(1) && peek(1)!.type === "COMMA") {
      const targets: DestructureTarget[] = [];
      let sawRest = false;
      while (true) {
        if (sawRest) {
          throw new LanguageError("Only one '...rest' is allowed in destructuring and it must be last.", lineNumber, "Parser");
        }
        const dt = parseDestructureTarget(lineNumber);
        if (dt.kind === "rest") sawRest = true;
        targets.push(dt);
        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }

      const eqTok = peek();
      if (!eqTok || eqTok.type !== "EQUALS") {
        throw new LanguageError(`Expected '=' after destructuring target list, but found ${tokenLabel(eqTok)}.`, lineNumber, "Parser");
      }
      advance();

      const valueNodes: ExprNode[] = [];
      while (true) {
        valueNodes.push(parseExpression(lineNumber));
        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }

      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);

      // Pure simple-name multi-assignment keeps strict count check (e.g. a, b = 1)
      if (targets.every((t) => t.kind === "var") && valueNodes.length !== targets.length) {
        if (valueNodes.length === 1) {
          return { type: "DESTRUCTURE_ASSIGN", targets, valueNodes, line: lineNumber };
        }
        throw new LanguageError(
          `Multiple assignment count mismatch: ${targets.length} variable${targets.length === 1 ? "" : "s"} on the left, but ${valueNodes.length} value${valueNodes.length === 1 ? "" : "s"} on the right.`,
          lineNumber,
          "Parser",
        );
      }

      if (targets.every((t) => t.kind === "var")) {
        return { type: "MULTI_ASSIGN", targets: targets.map((t) => (t as { kind: "var"; name: string }).name), valueNodes, line: lineNumber };
      }

      return { type: "DESTRUCTURE_ASSIGN", targets, valueNodes, line: lineNumber };
    }

    if (peek(1) && peek(1)!.type === "LBRACKET") {
      const targetNode = parsePostfix(lineNumber);
      const opTok = peek();
      if (targetNode.type !== "INDEX" || !opTok || (opTok.type !== "EQUALS" && opTok.type !== "COMPOUND_ASSIGN")) {
        throw new LanguageError(`Expected '=' or a shortcut assignment after indexed item (got ${tokenLabel(opTok)}).`, lineNumber, "Parser");
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      if (opTok.type === "COMPOUND_ASSIGN") {
        const rawOp = String(opTok.value);
        return { type: "INDEX_COMPOUND_ASSIGN", target: targetNode.target, indexNode: targetNode.index, op: COMPOUND_TO_OP[rawOp], rawOp, valueNode, line: lineNumber };
      }
      return { type: "INDEX_ASSIGN", target: targetNode.target, indexNode: targetNode.index, valueNode, line: lineNumber };
    }

    const nameToken = advance();
    const name = String(nameToken.value);
    validateCamelCase(name, lineNumber, "name", activeGroups);
    const next = peek();

    if (!next || isEndOfStatement(next)) {
      throw new LanguageError(`Expected '=' after '${name}'. Example: ${name} = 10`, lineNumber, "Parser");
    }

    if (next.type === "COMPOUND_ASSIGN") {
      advance();
      const rawOp = String(next.value);
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail, stopOnWhen);
      return { type: "COMPOUND_ASSIGN", name, op: COMPOUND_TO_OP[rawOp], rawOp, valueNode, line: lineNumber };
    }

    if (next.type !== "EQUALS") {
      throw new LanguageError(`Expected '=' after '${name}', but found ${tokenLabel(next)}.`, lineNumber, "Parser");
    }

    advance();
    const valueNode = parseExpression(lineNumber);

    if (peek() && peek()!.type === "COMMA") {
      let rhsCount = 1;
      while (peek() && peek()!.type === "COMMA") {
        advance();
        parseExpression(lineNumber);
        rhsCount++;
      }
      throw new LanguageError(`Multiple assignment count mismatch: 1 variable on the left, but ${rhsCount} values on the right.`, lineNumber, "Parser");
    }

    const assignStmt: StmtNode = { type: "ASSIGNMENT", name, valueNode, line: lineNumber };
    if (stopOnWhen && isIdent(peek(), "when")) return assignStmt;
    return maybeWrapUntil(assignStmt, lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
  }

  while (pos < tokens.length) {
    skipSeparators();
    if (!peek()) break;
    statements.push(parseStatement(false, false, false, false));
    if (peek() && (peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON")) advance();
  }

  validateLabels(statements);
  return statements;
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

interface LabelEntry {
  label: string;
  line: number;
  blockPath: string[];
}

function isSameOrAncestorBlock(targetPath: string[], currentPath: string[]): boolean {
  if (targetPath.length > currentPath.length) return false;
  for (let i = 0; i < targetPath.length; i++) {
    if (targetPath[i] !== currentPath[i]) return false;
  }
  return true;
}

function validateLabels(rootStatements: StmtNode[]): void {
  const containers: Array<{ owner: string; stmts: StmtNode[]; labels: Map<string, LabelEntry>; gotos: Array<{ label: string; line: number; blockPath: string[] }> }> = [];

  function collect(stmts: StmtNode[], owner: string): void {
    const labels = new Map<string, LabelEntry>();
    const gotos: Array<{ label: string; line: number; blockPath: string[] }> = [];

    function walk(list: StmtNode[], blockPath: string[]): void {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (s.type === "FUNC_DEF") {
          collect(s.body, `function '${s.name}'`);
          continue;
        }
        if (s.type === "JUMP_LABEL") {
          const prev = labels.get(s.label);
          if (prev) {
            throw new LanguageError(
              `Duplicate label '${s.label}' in ${owner} (first defined on line ${prev.line}).`,
              s.line,
              "Parser",
            );
          }
          labels.set(s.label, { label: s.label, line: s.line, blockPath: [...blockPath] });
        } else if (s.type === "GOTO") {
          gotos.push({ label: s.label, line: s.line, blockPath: [...blockPath] });
        } else if (s.type === "IF") {
          s.branches.forEach((b, bi) => walk(b.body, [...blockPath, `if:${i}:${bi}`]));
          if (s.elseBody) walk(s.elseBody, [...blockPath, `if:${i}:else`]);
        } else if (s.type === "CHOOSE") {
          s.branches.forEach((b, bi) => walk(b.body, [...blockPath, `choose:${i}:${bi}`]));
          if (s.elseBody) walk(s.elseBody, [...blockPath, `choose:${i}:else`]);
        } else if (s.type === "WHILE" || s.type === "FOR" || s.type === "FOR_EACH" || s.type === "REPEAT_TIMES") {
          walk(s.body, [...blockPath, `loop:${i}`]);
        } else if (s.type === "TRY_FAIL") {
          walk(s.tryBody, [...blockPath, `try:${i}`]);
          if (s.failBranches && s.failBranches.length > 0) {
            s.failBranches.forEach((fb, fi) => walk(fb.body, [...blockPath, `fail:${i}:${fi}`]));
          } else {
            walk(s.failBody, [...blockPath, `fail:${i}`]);
          }
          if (s.finallyBody) walk(s.finallyBody, [...blockPath, `finally:${i}`]);
        }
      }
    }

    walk(stmts, ["root"]);
    containers.push({ owner, stmts, labels, gotos });
  }

  collect(rootStatements, "program");

  for (const c of containers) {
    for (const g of c.gotos) {
      const target = c.labels.get(g.label);
      if (!target) {
        for (const other of containers) {
          if (other === c) continue;
          const foreign = other.labels.get(g.label);
          if (foreign) {
            throw new LanguageError(
              `Cannot jump to label '${g.label}' across function boundaries (defined in ${other.owner} on line ${foreign.line}). Use 'return' instead.`,
              g.line,
              "Parser",
            );
          }
        }
        let bestName = "";
        let bestDist = Infinity;
        for (const candidate of c.labels.keys()) {
          const d = levenshtein(g.label.toLowerCase(), candidate.toLowerCase());
          if (d < bestDist) {
            bestDist = d;
            bestName = candidate;
          }
        }
        const hint = bestName && (bestDist <= 3 || bestName.toLowerCase().startsWith(g.label.toLowerCase()))
          ? ` — did you mean '${bestName}'?`
          : "";
        throw new LanguageError(`Unknown label '${g.label}' in ${c.owner}${hint}.`, g.line, "Parser");
      }
      if (!isSameOrAncestorBlock(target.blockPath, g.blockPath)) {
        throw new LanguageError(
          `Cannot jump into another block to reach label '${g.label}' (defined on line ${target.line}).`,
          g.line,
          "Parser",
        );
      }
    }
  }
}
