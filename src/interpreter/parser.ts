import { BUILTIN_NAMES } from "./builtins.js";
import { LanguageError } from "./errors.js";
import { COMPOUND_TO_OP, UNSUPPORTED_KEYWORDS, validateCamelCase } from "./keywords.js";
import { tokenize } from "./lexer.js";
import type {
  ComprehensionBinding,
  ExprNode,
  IfBranch,
  MutationTargetNode,
  NumberPropOp,
  StmtNode,
  Token,
} from "./types.js";

function parseSubExpression(rawExpr: string, line: number, insideFail: boolean): ExprNode {
  if (!rawExpr) {
    throw new LanguageError("Empty brackets '[]'. Put an expression or variable name inside [ ].", line, "Parser");
  }
  const subTokens = tokenize(rawExpr);
  for (const t of subTokens) t.line = line;
  return parseExpressionTokens(subTokens, line, insideFail);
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

function parsePutTemplate(token: Token, insideFail: boolean): Extract<StmtNode, { type: "PUT" }> {
  const parts = token.parts ?? [];
  const compiled = parts.map((part) => {
    if (part.kind === "text") return { kind: "text" as const, value: part.value };
    return { kind: "expr" as const, node: parseSubExpression(part.raw, part.line, insideFail) };
  });
  return { type: "PUT", parts: compiled, line: token.line };
}

interface ExpressionParserApi {
  parseExpression: (lineNumber: number) => ExprNode;
  parseArguments: (funcName: string, openLine: number) => ExprNode[];
  parsePrimary: (lineNumber: number) => ExprNode;
  parsePostfix: (lineNumber: number) => ExprNode;
  withStopWords: <T>(words: string[], fn: () => T) => T;
  isIdent: (tok: Token | null, word: string) => boolean;
  expectIdent: (word: string, errMsg: string, line: number) => Token;
}

function createExpressionParser(
  peek: (offset?: number) => Token | null,
  advance: () => Token,
  tokenLabel: (tok: Token | null) => string,
  getInsideFail: () => boolean,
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

  function looksLikeExprFollower(tok: Token | null): boolean {
    if (!tok) return false;
    if (
      tok.type === "NEWLINE" ||
      tok.type === "SEMICOLON" ||
      tok.type === "RBRACE" ||
      tok.type === "RPAREN" ||
      tok.type === "RBRACKET" ||
      tok.type === "COMMA" ||
      tok.type === "COLON" ||
      tok.type === "THEN" ||
      tok.type === "DO" ||
      tok.type === "ELSE" ||
      tok.type === "FAIL" ||
      tok.type === "EQUALS" ||
      tok.type === "COMPOUND_ASSIGN" ||
      tok.type === "PLUS_PLUS" ||
      tok.type === "MINUS_MINUS" ||
      tok.type === "EQ" ||
      tok.type === "NEQ" ||
      tok.type === "LT" ||
      tok.type === "LTE" ||
      tok.type === "GT" ||
      tok.type === "GTE" ||
      tok.type === "IS" ||
      tok.type === "IN" ||
      tok.type === "AND" ||
      tok.type === "OR" ||
      tok.type === "NAND" ||
      tok.type === "NOR" ||
      tok.type === "XOR" ||
      tok.type === "XNOR" ||
      tok.type === "PLUS" ||
      tok.type === "MINUS" ||
      tok.type === "STAR" ||
      tok.type === "SLASH" ||
      tok.type === "SLASH_SLASH" ||
      tok.type === "PERCENT" ||
      tok.type === "STAR_STAR" ||
      tok.type === "AMP_AMP" ||
      tok.type === "PIPE_PIPE" ||
      tok.type === "CARET" ||
      tok.type === "LSHIFT" ||
      tok.type === "RSHIFT" ||
      tok.type === "LPAREN"
    ) {
      return false;
    }
    if (tok.type === "LBRACKET") return Boolean(tok.spaceBefore);
    if (isStopWord(tok)) return false;
    return true;
  }

  function hasTokenBeforeBoundary(predicate: (t: Token) => boolean): boolean {
    let depth = 0;
    for (let off = 1; ; off++) {
      const t = peek(off);
      if (!t) return false;
      if (t.type === "LPAREN" || t.type === "LBRACKET" || t.type === "LBRACE") {
        depth++;
        continue;
      }
      if (t.type === "RPAREN" || t.type === "RBRACKET" || t.type === "RBRACE") {
        if (depth === 0) return false;
        depth--;
        continue;
      }
      if (depth === 0) {
        if (
          t.type === "NEWLINE" ||
          t.type === "SEMICOLON" ||
          t.type === "COMMA" ||
          t.type === "COLON" ||
          t.type === "THEN" ||
          t.type === "DO" ||
          t.type === "ELSE" ||
          t.type === "FAIL" ||
          isStopWord(t)
        ) {
          return false;
        }
        if (predicate(t)) return true;
      }
    }
  }

  function parseExpression(lineNumber: number): ExprNode {
    const token = peek();
    if (
      !token ||
      token.type === "NEWLINE" ||
      token.type === "SEMICOLON" ||
      token.type === "RBRACE" ||
      token.type === "THEN" ||
      token.type === "DO" ||
      token.type === "FAIL" ||
      isStopWord(token)
    ) {
      throw new LanguageError(
        "Expected a value or expression (number, string, list, True, False, variable, #var, @addr, or call).",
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
    line: number;
  }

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
    if (tok.type === "IS") {
      advance();
      if (peek() && peek()!.type === "NOT") {
        advance();
        const p = peek();
        if (isIdent(p, "even") || isIdent(p, "odd") || isIdent(p, "prime")) {
          const prop = String(advance().value);
          return { op: `is not ${prop}`, unaryProp: true, line: tok.line };
        }
        return { op: "is not", line: tok.line };
      }
      const p = peek();
      if (isIdent(p, "even") || isIdent(p, "odd") || isIdent(p, "prime")) {
        const prop = String(advance().value);
        return { op: `is ${prop}`, unaryProp: true, line: tok.line };
      }
      return { op: "is", line: tok.line };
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

    const ops: ComparisonOpSpec[] = [firstOp];
    const operands: ExprNode[] = [first, parseBitwiseOr(lineNumber)];

    let nextOp = readComparisonOp();
    while (nextOp && !nextOp.unaryProp) {
      ops.push(nextOp);
      operands.push(parseBitwiseOr(lineNumber));
      nextOp = readComparisonOp();
    }

    if (ops.length === 1) {
      return { type: "COMPARE", op: ops[0].op, left: operands[0], right: operands[1], line: ops[0].line };
    }
    return { type: "COMPARE_CHAIN", ops: ops.map((o) => o.op), operands, line: ops[0].line };
  }

  function parseBitwiseOr(lineNumber: number): ExprNode {
    let left = parseBitwiseXor(lineNumber);
    while (peek() && peek()!.type === "PIPE_PIPE") {
      const opToken = advance();
      left = { type: "BITWISE_OP", op: "||", left, right: parseBitwiseXor(lineNumber), line: opToken.line };
    }
    return left;
  }

  function parseBitwiseXor(lineNumber: number): ExprNode {
    let left = parseBitwiseAnd(lineNumber);
    while (peek() && peek()!.type === "CARET") {
      const opToken = advance();
      left = { type: "BITWISE_OP", op: "^", left, right: parseBitwiseAnd(lineNumber), line: opToken.line };
    }
    return left;
  }

  function parseBitwiseAnd(lineNumber: number): ExprNode {
    let left = parseShift(lineNumber);
    while (peek() && peek()!.type === "AMP_AMP") {
      const opToken = advance();
      left = { type: "BITWISE_OP", op: "&&", left, right: parseShift(lineNumber), line: opToken.line };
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
    const base = parsePostfix(lineNumber);
    if (peek() && peek()!.type === "STAR_STAR") {
      const opToken = advance();
      return { type: "BINARY_OP", op: "**", left: base, right: parseUnary(lineNumber), line: opToken.line };
    }
    return base;
  }

  function parsePostfix(lineNumber: number): ExprNode {
    let expr = parsePrimary(lineNumber);

    while (peek() && peek()!.type === "LBRACKET") {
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
    }

    return expr;
  }

  function parseListLiteral(openLine: number): ExprNode {
    return withStopWords([], () => {
      const items: ExprNode[] = [];
      if (peek() && peek()!.type === "RBRACKET") {
        advance();
        return { type: "LIST_LITERAL", items, line: openLine };
      }

      while (true) {
        while (peek() && peek()!.type === "NEWLINE") advance();
        if (!peek()) {
          throw new LanguageError(`Missing closing ']' for list started on line ${openLine}.`, openLine, "Parser");
        }
        items.push(parseExpression(peek()!.line));
        while (peek() && peek()!.type === "NEWLINE") advance();

        if (peek() && peek()!.type === "COMMA") {
          advance();
          while (peek() && peek()!.type === "NEWLINE") advance();
          if (peek() && peek()!.type === "RBRACKET") {
            advance();
            return { type: "LIST_LITERAL", items, line: openLine };
          }
          continue;
        }
        if (peek() && peek()!.type === "RBRACKET") {
          advance();
          return { type: "LIST_LITERAL", items, line: openLine };
        }
        throw new LanguageError(
          `Expected ',' or ']' in list literal, but found ${tokenLabel(peek())}.`,
          openLine,
          "Parser",
        );
      }
    });
  }

  function parseArguments(funcName: string, openLine: number): ExprNode[] {
    return withStopWords([], () => {
      const args: ExprNode[] = [];
      advance();

      if (peek() && peek()!.type === "RPAREN") {
        advance();
        return args;
      }

      while (true) {
        if (!peek() || peek()!.type === "NEWLINE") {
          throw new LanguageError(`Missing closing ')' in call to '${funcName}'.`, openLine, "Parser");
        }

        if (peek()!.type === "GET_TEMPLATE") {
          args.push(parseGetTemplate(advance()));
        } else {
          args.push(parseExpression(openLine));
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

  function parsePrimary(lineNumber: number): ExprNode {
    const token = peek();

    if (
      !token ||
      token.type === "NEWLINE" ||
      token.type === "SEMICOLON" ||
      token.type === "RBRACE" ||
      token.type === "THEN" ||
      token.type === "DO" ||
      isStopWord(token)
    ) {
      throw new LanguageError(
        "Expected a value here (number, string, list, True, False, variable, #var, @addr, or call).",
        lineNumber,
        "Parser",
      );
    }

    if (token.type === "LBRACKET") {
      return parseListLiteral(advance().line);
    }

    if (token.type === "HASH") {
      const hashTok = advance();
      const target = peek();
      if (!target || target.type !== "IDENTIFIER") {
        throw new LanguageError(
          `'#' can only be used on a variable name (got ${tokenLabel(target)}). Example: #value`,
          hashTok.line,
          "Parser",
        );
      }
      advance();
      return { type: "ADDR_OF", name: String(target.value), line: hashTok.line };
    }

    if (token.type === "AT") {
      const atTok = advance();
      return { type: "DEREF", operand: parsePostfix(atTok.line), line: atTok.line };
    }

    if (token.type === "GET_TEMPLATE") {
      return parseGetTemplate(advance());
    }

    if (token.type === "INT") {
      advance();
      return { type: "LITERAL", dataType: "int", value: Number(token.value), raw: token.raw ?? String(token.value), line: token.line };
    }
    if (token.type === "FLOAT") {
      advance();
      return { type: "LITERAL", dataType: "float", value: Number(token.value), raw: token.raw ?? String(token.value), line: token.line };
    }
    if (token.type === "STRING") {
      advance();
      return { type: "LITERAL", dataType: "str", value: String(token.value), raw: String(token.value), line: token.line };
    }
    if (token.type === "ERROR_KW") {
      if (!getInsideFail()) {
        throw new LanguageError(
          "'error' is a reserved word and can only be used inside a 'fail if error do' block.",
          token.line,
          "Parser",
        );
      }
      advance();
      return { type: "ERROR_REF", line: token.line };
    }

    if (token.type === "BOOL") {
      advance();
      return { type: "LITERAL", dataType: "bool", value: Boolean(token.value), raw: token.raw ?? String(token.value), line: token.line };
    }

    if (token.type === "SKIP" && isIdent(peek(1), "first")) {
      const line = advance().line;
      advance();
      const countNode = withStopWords(["of"], () => parseExpression(line));
      expectIdent("of", "Expected 'of' in 'skip first N of list'.", line);
      const target = parseBitwiseOr(line);
      return { type: "SKIP_FIRST_KW", countNode, target, line };
    }

    if (token.type === "IDENTIFIER") {
      const word = String(token.value);
      const line = token.line;
      const next1 = peek(1);

      if (next1 && (next1.type === "PLUS_PLUS" || next1.type === "MINUS_MINUS")) {
        advance();
        throw new LanguageError(
          `'${String(next1.value)}' can only be used as a standalone statement (like '${word}${String(next1.value)}'), not inside an expression.`,
          next1.line,
          "Parser",
        );
      }
      if (next1 && next1.type === "LPAREN") {
        advance();
        return { type: "CALL", name: word, args: parseArguments(word, line), line };
      }

      if (word === "first" && isIdent(next1, "of")) {
        advance();
        advance();
        return { type: "FIRST_OF", target: parsePostfix(line), line };
      }
      if (word === "last" && isIdent(next1, "of")) {
        advance();
        advance();
        return { type: "LAST_OF", target: parsePostfix(line), line };
      }
      if (word === "empty" && looksLikeExprFollower(next1)) {
        advance();
        return { type: "EMPTY_CHECK", target: parsePostfix(line), line };
      }
      if (word === "find" && isIdent(next1, "all") && hasTokenBeforeBoundary((t) => t.type === "IN")) {
        advance();
        advance();
        const needle = withStopWords(["in"], () => parseExpression(line));
        if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'find all x in list'.", line, "Parser");
        advance();
        return { type: "FIND_ALL_IN", needle, target: parseBitwiseOr(line), line };
      }
      if (word === "find" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => t.type === "IN")) {
        advance();
        const needle = withStopWords(["in"], () => parseExpression(line));
        if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'find x in list'.", line, "Parser");
        advance();
        return { type: "FIND_IN", needle, target: parseBitwiseOr(line), line };
      }
      if (word === "count" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => t.type === "IN")) {
        advance();
        const needle = withStopWords(["in"], () => parseExpression(line));
        if (!peek() || peek()!.type !== "IN") throw new LanguageError("Expected 'in' in 'count x in list'.", line, "Parser");
        advance();
        return { type: "COUNT_IN", needle, target: parseBitwiseOr(line), line };
      }
      if (word === "replace" && isIdent(next1, "all") && hasTokenBeforeBoundary((t) => isIdent(t, "with"))) {
        advance();
        advance();
        const oldNode = withStopWords(["with"], () => parseExpression(line));
        expectIdent("with", "Expected 'with' in 'replace all \"a\" with \"b\" in text'.", line);
        const newNode = withStopWords(["in"], () => parseExpression(line));
        if (!peek() || peek()!.type !== "IN") {
          throw new LanguageError("Expected 'in' in 'replace all \"a\" with \"b\" in text'.", line, "Parser");
        }
        advance();
        const target = parsePostfix(line);
        return { type: "REPLACE_ALL_STR", oldNode, newNode, target, line };
      }
      if (word === "slice" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => isIdent(t, "from") || isIdent(t, "to"))) {
        advance();
        const target = withStopWords(["from", "to"], () => parsePostfix(line));
        let start: ExprNode | null = null;
        let end: ExprNode | null = null;
        let step: ExprNode | null = null;
        if (isIdent(peek(), "from")) {
          advance();
          start = withStopWords(["to", "step"], () => parseExpression(line));
        }
        if (isIdent(peek(), "to")) {
          advance();
          end = withStopWords(["step"], () => parseExpression(line));
        }
        if (isIdent(peek(), "step")) {
          advance();
          step = parseBitwiseOr(line);
        }
        if (!start && !end && !step) {
          throw new LanguageError("Use 'slice list from 2 to 4', 'from 2', 'to 4', or 'step 2'.", line, "Parser");
        }
        return { type: "SLICE_KW", target, start, end, step, line };
      }
      if (word === "take" && (isIdent(next1, "first") || isIdent(next1, "last"))) {
        advance();
        const side = String(advance().value) as "first" | "last";
        const countNode = withStopWords(["of"], () => parseExpression(line));
        expectIdent("of", `Expected 'of' in 'take ${side} N of list'.`, line);
        const target = parseBitwiseOr(line);
        return { type: "TAKE_KW", side, countNode, target, line };
      }
      if (word === "each" && next1 && next1.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN") {
        advance();
        const bindings: ComprehensionBinding[] = [];
        while (true) {
          const vTok = peek();
          if (!vTok || vTok.type !== "IDENTIFIER") {
            throw new LanguageError("Expected a variable name in 'each' comprehension.", line, "Parser");
          }
          advance();
          if (!peek() || peek()!.type !== "IN") {
            throw new LanguageError("Expected 'in' in 'each' comprehension.", line, "Parser");
          }
          advance();
          const iterNode = withStopWords(["where", "give"], () => parseBitwiseOr(line));
          bindings.push({ varName: String(vTok.value), iterNode });
          if (peek() && peek()!.type === "COMMA" && peek(1) && peek(1)!.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN") {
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
        if (!whereNode && !giveNode) {
          throw new LanguageError("Expected 'where' or 'give' in 'each' comprehension.", line, "Parser");
        }
        return { type: "COMPREHENSION", bindings, whereNode, giveNode, line };
      }
      if ((word === "any" || word === "all") && next1 && next1.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN") {
        advance();
        const varName = String(advance().value);
        advance();
        const iterNode = withStopWords(["where"], () => parseBitwiseOr(line));
        expectIdent("where", `Expected 'where' in '${word} ${varName} in list where ...'.`, line);
        const condNode = parseExpression(line);
        return { type: word === "any" ? "ANY_WHERE" : "ALL_WHERE", varName, iterNode, condNode, line };
      }
      if (word === "flatten" && looksLikeExprFollower(next1)) {
        advance();
        return { type: "FLATTEN", target: parsePostfix(line), line };
      }
      if (word === "transpose" && looksLikeExprFollower(next1)) {
        advance();
        return { type: "TRANSPOSE", target: parsePostfix(line), line };
      }
      if (word === "column" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => isIdent(t, "of"))) {
        advance();
        const colNode = withStopWords(["of"], () => parseExpression(line));
        expectIdent("of", "Expected 'of' in 'column N of grid'.", line);
        return { type: "COLUMN_OF", colNode, target: parsePostfix(line), line };
      }
      if (word === "unique" && looksLikeExprFollower(next1)) {
        advance();
        return { type: "UNIQUE", target: parsePostfix(line), line };
      }
      if (word === "join" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => isIdent(t, "with"))) {
        advance();
        const target = withStopWords(["with"], () => parseExpression(line));
        expectIdent("with", "Expected 'with' in 'join list with \", \"'.", line);
        return { type: "JOIN_WITH", target, sepNode: parseBitwiseOr(line), line };
      }
      if (word === "split" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => isIdent(t, "by"))) {
        advance();
        const target = withStopWords(["by"], () => parseExpression(line));
        expectIdent("by", "Expected 'by' in 'split text by \" \"'.", line);
        return { type: "SPLIT_BY", target, sepNode: parseBitwiseOr(line), line };
      }
      if (word === "zip" && looksLikeExprFollower(next1) && hasTokenBeforeBoundary((t) => t.type === "AND")) {
        advance();
        const left = withStopWords(["and"], () => parseComparison(line));
        if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'zip a and b'.", line, "Parser");
        advance();
        return { type: "ZIP_AND", left, right: parseBitwiseOr(line), line };
      }
      if (word === "gcd" && isIdent(next1, "of")) {
        advance();
        advance();
        const a = withStopWords(["and"], () => parseComparison(line));
        if (!peek() || peek()!.type !== "AND") throw new LanguageError("Expected 'and' in 'gcd of a and b'.", line, "Parser");
        advance();
        return { type: "GCD_OF", a, b: parseBitwiseOr(line), line };
      }
      if (word === "factorial" && isIdent(next1, "of")) {
        advance();
        advance();
        return { type: "FACTORIAL_OF", n: parsePostfix(line), line };
      }
      if (word === "digits" && isIdent(next1, "of")) {
        advance();
        advance();
        return { type: "DIGITS_OF", n: parsePostfix(line), line };
      }

      advance();
      return { type: "VAR_REF", name: word, line };
    }

    if (token.type === "LPAREN") {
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

    if (token.type === "EQUALS") {
      throw new LanguageError(
        "Found '=' inside an expression or condition. Use '==' to compare values, not '='.",
        token.line,
        "Parser",
      );
    }

    throw new LanguageError(`Unexpected ${tokenLabel(token)} in expression.`, token.line, "Parser");
  }

  return { parseExpression, parseArguments, parsePrimary, parsePostfix, withStopWords, isIdent, expectIdent };
}

export function parseExpressionTokens(tokens: Token[], lineNumber: number, insideFail = false): ExprNode {
  let pos = 0;
  const peek = (o = 0): Token | null => tokens[pos + o] ?? null;
  const advance = (): Token => tokens[pos++];
  const tokenLabel = (t: Token | null): string =>
    !t ? "end" : t.type === "NEWLINE" ? "end" : `'${t.raw ?? String(t.value)}'`;
  const { parseExpression } = createExpressionParser(peek, advance, tokenLabel, () => insideFail);
  const expr = parseExpression(lineNumber);
  if (peek() && peek()!.type !== "NEWLINE") {
    throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} inside [ ] brackets.`, lineNumber, "Parser");
  }
  return expr;
}

export function parse(tokens: Token[]): StmtNode[] {
  const statements: StmtNode[] = [];
  let pos = 0;
  let failBlockDepth = 0;

  const peek = (offset = 0): Token | null => tokens[pos + offset] ?? null;
  const advance = (): Token => tokens[pos++];
  const tokenLabel = (token: Token | null): string => {
    if (!token) return "end of code";
    if (token.type === "NEWLINE") return "end of line";
    if (token.type === "SEMICOLON") return "';'";
    return `'${token.raw ?? String(token.value)}'`;
  };

  const { parseExpression, parseArguments, parsePrimary, parsePostfix, withStopWords, isIdent, expectIdent } =
    createExpressionParser(peek, advance, tokenLabel, () => failBlockDepth > 0);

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
      if (stmt.type === "IF") {
        for (const branch of stmt.branches) {
          if (containsReturn(branch.body)) return true;
        }
        if (stmt.elseBody && containsReturn(stmt.elseBody)) return true;
      }
      if ((stmt.type === "WHILE" || stmt.type === "FOR" || stmt.type === "FOR_EACH") && containsReturn(stmt.body)) {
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
  ): void {
    const trailing = peek();
    if (!trailing || trailing.type === "NEWLINE" || trailing.type === "SEMICOLON") return;
    if (stopOnRBrace && trailing.type === "RBRACE") return;
    if (stopOnElse && trailing.type === "ELSE") return;
    if (stopOnFail && trailing.type === "FAIL") return;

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
      const stmt = parseStatement(insideFunction, true, allowElseStop, insideLoop, allowFailStop);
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
      if (allowFailStop && after.type === "FAIL") break;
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
        throw new LanguageError(
          `Expected a condition after 'if' on line ${keywordTok.line}.`,
          keywordTok.line,
          "Parser",
        );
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
      throw new LanguageError(
        "Missing 'do' after the condition in 'while' loop. Example: while a < 8 do a++",
        line,
        "Parser",
      );
    }
    advance();

    const bodyResult = parseBranchBody("'while' loop", insideFunction, stopOnElse, true);
    if (
      bodyResult.isBraced &&
      peek() &&
      !isEndOfStatement(peek()) &&
      !(stopOnElse && peek()!.type === "ELSE")
    ) {
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
    }

    return { type: "WHILE", condition, body: bodyResult.body, line };
  }

  function parseForStatement(insideFunction: boolean, stopOnElse: boolean): StmtNode {
    const forTok = advance();
    const line = forTok.line;

    if (isIdent(peek(), "each") && peek(1) && peek(1)!.type === "IDENTIFIER" && peek(2) && peek(2)!.type === "IN") {
      advance();
      const varName = String(advance().value);
      advance();
      const iterExpr = parseExpression(line);
      if (!peek() || peek()!.type !== "DO") {
        throw new LanguageError(
          `Missing 'do' in 'for each' loop. Example: for each ${varName} in nums do ...`,
          line,
          "Parser",
        );
      }
      advance();
      const bodyResult = parseBranchBody("'for each' loop", insideFunction, stopOnElse, true);
      if (
        bodyResult.isBraced &&
        peek() &&
        !isEndOfStatement(peek()) &&
        !(stopOnElse && peek()!.type === "ELSE")
      ) {
        throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
      }
      return { type: "FOR_EACH", varName, iterExpr, body: bodyResult.body, line };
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
          throw new LanguageError(
            `Expected a counter variable name after 'for', but found ${tokenLabel(varTok)}.`,
            line,
            "Parser",
          );
        }
        const name = String(varTok.value);
        if (seen.has(name)) {
          throw new LanguageError(`Duplicate loop counter '${name}' in 'for' loop.`, line, "Parser");
        }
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
        throw new LanguageError(
          "Use 'for each x in nums do ...' for lists/strings, or 'for i from 1 to 5 do ...' for numbers.",
          line,
          "Parser",
        );
      }

      if (!isIdent(peek(), "from")) {
        throw new LanguageError(
          `Expected 'from' in 'for' loop. Example: for ${counters.join(", ")} from 1 to 5 do ...`,
          line,
          "Parser",
        );
      }
      advance();
      startExpr = withStopWords(["to"], () => parseExpression(line));
    } else {
      startExpr = withStopWords(["to"], () => parseExpression(line));
    }

    if (!isIdent(peek(), "to")) {
      throw new LanguageError(
        "Expected 'to' in 'for' loop. Example: for 1 to 6 do ... or for i from 1 to 5 do ...",
        line,
        "Parser",
      );
    }
    advance();

    const endExpr = parseExpression(line);

    if (!peek() || peek()!.type !== "DO") {
      throw new LanguageError(
        "Missing 'do' in 'for' loop. Example: for 1 to 6 do ... or for i from 1 to 5 do ...",
        line,
        "Parser",
      );
    }
    advance();

    const bodyResult = parseBranchBody("'for' loop", insideFunction, stopOnElse, true);
    if (
      bodyResult.isBraced &&
      peek() &&
      !isEndOfStatement(peek()) &&
      !(stopOnElse && peek()!.type === "ELSE")
    ) {
      throw new LanguageError(`Unexpected extra code ${tokenLabel(peek())} after closing '}'.`, peek()!.line, "Parser");
    }

    return { type: "FOR", counters, startExpr, endExpr, body: bodyResult.body, line };
  }

  function parseFunctionDef(): StmtNode {
    const nameToken = advance();
    const funcName = String(nameToken.value);
    const defLine = nameToken.line;

    if (UNSUPPORTED_KEYWORDS.has(funcName) || BUILTIN_NAMES.has(funcName)) {
      throw new LanguageError(
        `'${funcName}' is a reserved word or built-in function and cannot be redefined.`,
        defLine,
        "Parser",
      );
    }

    advance();
    const params: string[] = [];
    const seenParams = new Set<string>();

    if (peek() && peek()!.type === "RPAREN") {
      advance();
    } else {
      while (true) {
        const param = peek();
        if (!param || param.type === "NEWLINE") {
          throw new LanguageError(`Missing closing ')' in parameter list for function '${funcName}'.`, defLine, "Parser");
        }
        if (param.type !== "IDENTIFIER") {
          throw new LanguageError(
            `Function parameter must be a variable name, but found ${tokenLabel(param)}.`,
            defLine,
            "Parser",
          );
        }
        const pName = String(param.value);
        if (seenParams.has(pName)) {
          throw new LanguageError(`Duplicate parameter name '${pName}' in function '${funcName}'.`, defLine, "Parser");
        }
        seenParams.add(pName);
        params.push(pName);
        advance();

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
        throw new LanguageError(
          `Expected ',' or ')' in parameter list for '${funcName}', but found ${tokenLabel(peek())}.`,
          defLine,
          "Parser",
        );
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
      if (!containsReturn(body)) {
        throw new LanguageError(`Multiline function '${funcName}' is missing a 'return' statement.`, defLine, "Parser");
      }
      return { type: "FUNC_DEF", name: funcName, params, body, line: defLine };
    }

    const expr = parseExpression(defLine);
    expectEndOfStatement(defLine);
    return {
      type: "FUNC_DEF",
      name: funcName,
      params,
      body: [{ type: "RETURN", valueNode: expr, line: defLine }],
      line: defLine,
    };
  }

  function parseMutationTarget(line: number): MutationTargetNode {
    const tok = peek();
    if (!tok || tok.type !== "IDENTIFIER") {
      throw new LanguageError(`Expected a list or string variable name, but found ${tokenLabel(tok)}.`, line, "Parser");
    }
    const node = parsePostfix(line);
    if (node.type !== "VAR_REF" && node.type !== "INDEX") {
      throw new LanguageError("Target must be a variable or sublist (like 'nums' or 'grid[2]').", line, "Parser");
    }
    return node;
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
          "Expected a condition after 'until'. Example: int(get age: [age]) until age > 0",
          untilTok.line,
          "Parser",
        );
      }
      const condition = parseExpression(untilTok.line);
      if (peek() && peek()!.type === "EQUALS") {
        throw new LanguageError(
          "Found '=' in 'until' condition. Use '==' to compare values, not '='.",
          peek()!.line,
          "Parser",
        );
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "INPUT_UNTIL", stmt: innerStmt, condition, line: lineNumber };
    }
    expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    return innerStmt;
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

    // Supports both braced multiline try and one-line try (no braces)
    const tryResult = parseBranchBody("'try' block", insideFunction, false, insideLoop, true);
    const tryBody = tryResult.body;

    // Allow 'fail' on same line (for both one-line and braced try) or on the next line after braced try
    let failOffset = -1;
    if (peek() && peek()!.type === "FAIL") {
      failOffset = 0;
    } else if (tryResult.isBraced) {
      let off = 0;
      while (peek(off) && (peek(off)!.type === "NEWLINE" || peek(off)!.type === "SEMICOLON")) off++;
      if (peek(off) && peek(off)!.type === "FAIL") failOffset = off;
    }

    if (failOffset === -1) {
      throw new LanguageError(
        "Missing 'fail if error do' after 'try'. Example: try { ... } fail if error do { put [error] }",
        line,
        "Parser",
      );
    }
    for (let k = 0; k < failOffset; k++) advance();
    const failTok = advance();

    // Detect removed old syntax: fail (message) { ... } or fail { ... }
    if (peek() && (peek()!.type === "LPAREN" || peek()!.type === "LBRACE")) {
      throw new LanguageError(
        "Old syntax 'fail (message) { ... }' was removed. Use 'fail if error do { ... }' (or one line: 'try ... fail if error do ...') and read the error text with 'error'.",
        failTok.line,
        "Parser",
      );
    }

    if (!peek() || peek()!.type !== "IF") {
      throw new LanguageError(
        "Expected 'if error do' after 'fail'. Example: try { ... } fail if error do { put [error] }",
        failTok.line,
        "Parser",
      );
    }
    advance();

    if (!peek() || peek()!.type !== "ERROR_KW") {
      throw new LanguageError(
        "Expected 'error' after 'fail if'. Example: fail if error do { put [error] }",
        failTok.line,
        "Parser",
      );
    }
    advance();

    if (!peek() || peek()!.type !== "DO") {
      throw new LanguageError(
        "Expected 'do' after 'fail if error'. Example: fail if error do { put [error] }",
        failTok.line,
        "Parser",
      );
    }
    advance();

    let failResult: { body: StmtNode[]; isBraced: boolean };
    failBlockDepth++;
    try {
      failResult = parseBranchBody("'fail' block", insideFunction, stopOnElse, insideLoop, stopOnFail);
    } finally {
      failBlockDepth--;
    }

    if (
      failResult.isBraced &&
      peek() &&
      !isEndOfStatement(peek()) &&
      !(stopOnElse && peek()!.type === "ELSE") &&
      !(stopOnFail && peek()!.type === "FAIL")
    ) {
      expectEndOfStatement(failTok.line, stopOnRBrace, stopOnElse, stopOnFail);
    }

    return { type: "TRY_FAIL", tryBody, failBody: failResult.body, line };
  }

  function parseStatement(
    insideFunction = false,
    stopOnRBrace = false,
    stopOnElse = false,
    insideLoop = false,
    stopOnFail = false,
  ): StmtNode {
    const first = peek()!;
    const lineNumber = first.line;

    if (first.type === "IMPORT_STMT") {
      const tok = advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "IMPORT", target: tok.target ?? String(tok.value), line: lineNumber };
    }

    if (first.type === "IMPORT") {
      throw new LanguageError(
        "Use angle brackets for imports: import <name> or import <https://example.com/lib.ars>",
        lineNumber,
        "Parser",
      );
    }

    if (first.type === "DELETE") {
      advance();
      const names: string[] = [];
      while (true) {
        const tok = peek();
        if (!tok || tok.type !== "IDENTIFIER") {
          throw new LanguageError(`Expected a variable name after 'delete', but found ${tokenLabel(tok)}.`, lineNumber, "Parser");
        }
        names.push(String(tok.value));
        advance();
        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "DELETE_VARS", names, line: lineNumber };
    }

    if (first.type === "TRY") {
      return parseTryStatement(insideFunction, insideLoop, stopOnRBrace, stopOnElse, stopOnFail);
    }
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
        throw new LanguageError(
          "'error' is a reserved word and can only be used inside a 'fail if error do' block.",
          lineNumber,
          "Parser",
        );
      }
      throw new LanguageError("Cannot assign to or modify reserved word 'error'.", lineNumber, "Parser");
    }

    if (first.type === "RBRACE") {
      throw new LanguageError("Unexpected '}' — there is no matching opening '{'.", lineNumber, "Parser");
    }
    if (first.type === "ELSE") {
      throw new LanguageError("Found 'else' without a matching 'if' statement.", lineNumber, "Parser");
    }
    if (first.type === "THEN") {
      throw new LanguageError("Found 'then' without a matching 'if' statement.", lineNumber, "Parser");
    }
    if (first.type === "DO") {
      throw new LanguageError("Found 'do' without a matching 'while' or 'for' loop.", lineNumber, "Parser");
    }

    if (first.type === "PUT_TEMPLATE") {
      const tok = advance();
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return parsePutTemplate(tok, failBlockDepth > 0);
    }

    if (first.type === "GET_TEMPLATE") {
      const tok = advance();
      return maybeWrapUntil(parseGetTemplate(tok), lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    }

    if (first.type === "STOP") {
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
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "RETURN", valueNode, line: lineNumber };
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
        throw new LanguageError(
          `Expected '=' or a shortcut assignment after '@...' (got ${tokenLabel(opTok)}).`,
          lineNumber,
          "Parser",
        );
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse);

      if (opTok.type === "COMPOUND_ASSIGN") {
        const rawOp = String(opTok.value);
        return {
          type: "DEREF_COMPOUND_ASSIGN",
          addrNode,
          op: COMPOUND_TO_OP[rawOp],
          rawOp,
          valueNode,
          line: lineNumber,
        };
      }
      return { type: "DEREF_ASSIGN", addrNode, valueNode, line: lineNumber };
    }

    if (first.type !== "IDENTIFIER") {
      throw new LanguageError(
        `A line must start with a variable name, '@address', function call/def, 'if', 'while', 'for', 'try', 'put', 'get', or 'import' (got ${tokenLabel(first)}).`,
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
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "INC_DEC", name: String(nameToken.value), op: opToken.value as "++" | "--", line: lineNumber };
    }

    if (peek(1) && peek(1)!.type === "LPAREN") {
      const nameToken = advance();
      const name = String(nameToken.value);
      const args = parseArguments(name, nameToken.line);
      const callStmt: StmtNode = {
        type: "CALL_STMT",
        call: { type: "CALL", name, args, line: nameToken.line },
        line: lineNumber,
      };
      return maybeWrapUntil(callStmt, lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
    }

    const nextTok1 = peek(1);
    const isVarLike =
      !nextTok1 ||
      nextTok1.type === "EQUALS" ||
      nextTok1.type === "COMPOUND_ASSIGN" ||
      nextTok1.type === "COMMA" ||
      nextTok1.type === "LBRACKET" ||
      isEndOfStatement(nextTok1);

    if (!isVarLike && firstWord === "add") {
      advance();
      let countNode: ExprNode | null = null;
      let valueNode = withStopWords(["of", "to"], () => parseExpression(lineNumber));
      if (isIdent(peek(), "of")) {
        advance();
        countNode = valueNode;
        valueNode = withStopWords(["to"], () => parseExpression(lineNumber));
      }
      expectIdent("to", "Expected 'to' in 'add' statement. Example: add 5 to nums", lineNumber);
      const target = withStopWords(["at"], () => parseMutationTarget(lineNumber));
      let indexNode: ExprNode | null = null;
      if (isIdent(peek(), "at")) {
        advance();
        indexNode = parseExpression(lineNumber);
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "ADD_TO", valueNode, countNode, target, indexNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "remove") {
      advance();
      let mode: "first" | "all" | "at" = "first";
      let valueNode: ExprNode | null = null;
      let indexNode: ExprNode | null = null;
      if (isIdent(peek(), "all")) {
        mode = "all";
        advance();
        valueNode = withStopWords(["from"], () => parseExpression(lineNumber));
      } else if (isIdent(peek(), "at")) {
        mode = "at";
        advance();
        indexNode = withStopWords(["from"], () => parseExpression(lineNumber));
      } else {
        valueNode = withStopWords(["from"], () => parseExpression(lineNumber));
      }
      expectIdent("from", "Expected 'from' in 'remove' statement. Example: remove 5 from nums", lineNumber);
      const target = parseMutationTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "REMOVE_FROM", mode, valueNode, indexNode, target, line: lineNumber };
    }

    if (!isVarLike && firstWord === "replace") {
      advance();
      if (isIdent(peek(), "all")) {
        advance();
        const oldNode = withStopWords(["with"], () => parseExpression(lineNumber));
        expectIdent("with", "Expected 'with' in 'replace all \"a\" with \"b\" in text'.", lineNumber);
        const newNode = withStopWords(["in"], () => parseExpression(lineNumber));
        if (!peek() || peek()!.type !== "IN") {
          throw new LanguageError("Expected 'in' in 'replace all \"a\" with \"b\" in text'.", lineNumber, "Parser");
        }
        advance();
        const target = parseMutationTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
        return { type: "REPLACE_ALL_STMT", oldNode, newNode, target, line: lineNumber };
      }
      const indexNode = withStopWords(["in"], () => parseExpression(lineNumber));
      if (!peek() || peek()!.type !== "IN") {
        throw new LanguageError("Expected 'in' in 'replace i in list with x'.", lineNumber, "Parser");
      }
      advance();
      const target = withStopWords(["with"], () => parseMutationTarget(lineNumber));
      expectIdent("with", "Expected 'with' in 'replace i in list with x'.", lineNumber);
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "REPLACE_AT", indexNode, target, valueNode, line: lineNumber };
    }

    if (!isVarLike && firstWord === "swap") {
      advance();
      const firstPart = withStopWords(["and"], () => parseExpression(lineNumber));
      if (!peek() || peek()!.type !== "AND") {
        throw new LanguageError("Expected 'and' in 'swap'. Example: swap a and b  or  swap 1 and 2 in nums", lineNumber, "Parser");
      }
      advance();
      const secondPart = withStopWords(["in"], () => parseExpression(lineNumber));
      if (peek() && peek()!.type === "IN") {
        advance();
        const target = parseMutationTarget(lineNumber);
        expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
        return { type: "SWAP_IN_LIST", iNode: firstPart, jNode: secondPart, target, line: lineNumber };
      }
      if (firstPart.type !== "VAR_REF" || secondPart.type !== "VAR_REF") {
        throw new LanguageError("swap a and b requires two variable names (or use: swap 1 and 2 in list).", lineNumber, "Parser");
      }
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "SWAP_VARS", aName: firstPart.name, bName: secondPart.name, line: lineNumber };
    }

    if (!isVarLike && firstWord === "clear") {
      advance();
      const target = parseMutationTarget(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "CLEAR_TARGET", target, line: lineNumber };
    }

    if (peek(1) && peek(1)!.type === "COMMA") {
      const targets: string[] = [];
      while (true) {
        const targetTok = peek();
        if (!targetTok || targetTok.type !== "IDENTIFIER") {
          throw new LanguageError(
            `Expected a variable name in multiple assignment, but found ${tokenLabel(targetTok)}.`,
            lineNumber,
            "Parser",
          );
        }
        targets.push(String(targetTok.value));
        advance();
        if (peek() && peek()!.type === "COMMA") {
          advance();
          continue;
        }
        break;
      }

      const eqTok = peek();
      if (!eqTok || eqTok.type !== "EQUALS") {
        throw new LanguageError(
          `Expected '=' after variable list (${targets.join(", ")}), but found ${tokenLabel(eqTok)}.`,
          lineNumber,
          "Parser",
        );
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

      if (targets.length !== valueNodes.length) {
        throw new LanguageError(
          `Multiple assignment count mismatch: ${targets.length} variable${targets.length === 1 ? "" : "s"} on the left, but ${valueNodes.length} value${valueNodes.length === 1 ? "" : "s"} on the right.`,
          lineNumber,
          "Parser",
        );
      }

      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return { type: "MULTI_ASSIGN", targets, valueNodes, line: lineNumber };
    }

    if (peek(1) && peek(1)!.type === "LBRACKET") {
      const targetNode = parsePostfix(lineNumber);
      const opTok = peek();
      if (targetNode.type !== "INDEX" || !opTok || (opTok.type !== "EQUALS" && opTok.type !== "COMPOUND_ASSIGN")) {
        throw new LanguageError(
          `Expected '=' or a shortcut assignment after indexed item (got ${tokenLabel(opTok)}).`,
          lineNumber,
          "Parser",
        );
      }
      advance();
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse);
      if (opTok.type === "COMPOUND_ASSIGN") {
        const rawOp = String(opTok.value);
        return {
          type: "INDEX_COMPOUND_ASSIGN",
          target: targetNode.target,
          indexNode: targetNode.index,
          op: COMPOUND_TO_OP[rawOp],
          rawOp,
          valueNode,
          line: lineNumber,
        };
      }
      return {
        type: "INDEX_ASSIGN",
        target: targetNode.target,
        indexNode: targetNode.index,
        valueNode,
        line: lineNumber,
      };
    }

    const nameToken = advance();
    const name = String(nameToken.value);
    const next = peek();

    if (!next || isEndOfStatement(next)) {
      throw new LanguageError(`Expected '=' after '${name}'. Example: ${name} = 10`, lineNumber, "Parser");
    }

    if (next.type === "COMPOUND_ASSIGN") {
      advance();
      const rawOp = String(next.value);
      const valueNode = parseExpression(lineNumber);
      expectEndOfStatement(lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
      return {
        type: "COMPOUND_ASSIGN",
        name,
        op: COMPOUND_TO_OP[rawOp],
        rawOp,
        valueNode,
        line: lineNumber,
      };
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
      throw new LanguageError(
        `Multiple assignment count mismatch: 1 variable on the left, but ${rhsCount} values on the right.`,
        lineNumber,
        "Parser",
      );
    }

    const assignStmt: StmtNode = { type: "ASSIGNMENT", name, valueNode, line: lineNumber };
    return maybeWrapUntil(assignStmt, lineNumber, stopOnRBrace, stopOnElse, stopOnFail);
  }

  while (pos < tokens.length) {
    skipSeparators();
    if (!peek()) break;
    statements.push(parseStatement(false, false, false, false));
    if (peek() && (peek()!.type === "NEWLINE" || peek()!.type === "SEMICOLON")) advance();
  }

  return statements;
}
