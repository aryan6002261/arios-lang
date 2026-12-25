import { LanguageError } from "./errors.js";
import {
  ALL_KEYWORD_WORDS,
  ESCAPABLE_KEYWORDS,
  KEYWORDS,
  SINGLE_CHAR_TOKENS,
  THREE_CHAR_TOKENS,
  TWO_CHAR_TOKENS,
  validateCamelCase,
} from "./keywords.js";
import type { RawTemplatePart, Token } from "./types.js";

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isLetter(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
}

function isWordStart(ch: string): boolean {
  return isLetter(ch) || ch === "_";
}

function isWordPart(ch: string): boolean {
  return isLetter(ch) || isDigit(ch) || ch === "_";
}

export function decodeEscape(source: string, backslashIdx: number, lineNumber: number): { text: string; consumed: number } {
  if (source.slice(backslashIdx, backslashIdx + 4) === "\\<--") {
    return { text: "<--", consumed: 4 };
  }
  if (backslashIdx + 1 >= source.length || source[backslashIdx + 1] === "\n") {
    throw new LanguageError(
      "Incomplete escape sequence at end of line. Supported: \\n, \\t, \\\\, \\\", \\', \\[, \\], \\;, \\<--, or \\<keyword> (like \\for, \\union).",
      lineNumber,
      "Lexer",
    );
  }
  const restAfterSlash = source.slice(backslashIdx + 1);
  const wordMatch = /^[A-Za-z][A-Za-z0-9]*/.exec(restAfterSlash);
  if (wordMatch && ESCAPABLE_KEYWORDS.has(wordMatch[0])) {
    return { text: wordMatch[0], consumed: 1 + wordMatch[0].length };
  }
  const next = source[backslashIdx + 1];
  if (next === "n") return { text: "\n", consumed: 2 };
  if (next === "t") return { text: "\t", consumed: 2 };
  if (next === "\\") return { text: "\\", consumed: 2 };
  if (next === '"') return { text: '"', consumed: 2 };
  if (next === "'") return { text: "'", consumed: 2 };
  if (next === "[") return { text: "[", consumed: 2 };
  if (next === "]") return { text: "]", consumed: 2 };
  if (next === ";") return { text: ";", consumed: 2 };
  if (next === "`") return { text: "`", consumed: 2 };
  throw new LanguageError(
    `Unknown escape sequence '\\${next}'. Supported: \\n, \\t, \\\\, \\", \\', \\[, \\], \\;, \\\` , \\<--, or \\<keyword> (like \\for, \\union).`,
    lineNumber,
    "Lexer",
  );
}

function stripOuterQuotesFromParts(parts: RawTemplatePart[], hadOuterQuotes: boolean, trimTrailing = true): RawTemplatePart[] {
  if (parts.length === 0) return parts;
  if (parts[0].kind === "text") {
    parts[0].value = parts[0].value.replace(/^[ \t]+/, "");
  }
  const lastIdx = parts.length - 1;
  if (trimTrailing && parts[lastIdx].kind === "text") {
    parts[lastIdx].value = parts[lastIdx].value.replace(/[ \t]+$/, "");
  }

  if (hadOuterQuotes && parts[0].kind === "text" && parts[lastIdx].kind === "text") {
    const first = parts[0];
    const last = parts[lastIdx];
    if (first.value.length > 0 && last.value.length > 0) {
      if (!(parts.length === 1 && first.value.length === 1)) {
        first.value = first.value.slice(1);
        last.value = last.value.slice(0, -1);
      }
    }
  }

  return parts.filter((p) => p.kind === "expr" || p.value.length > 0);
}

export function tokenize(sourceCode: string): Token[] {
  const tokens: Token[] = [];
  const src = sourceCode.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  let i = 0;
  let lineNumber = 1;
  let lineStart = 0;
  const colAt = (idx: number): number => Math.max(1, idx - lineStart + 1);

  function scanBacktickTemplate(): RawTemplatePart[] {
    const startLine = lineNumber;
    const startCol = colAt(i);
    i++; // consume opening backtick
    const parts: RawTemplatePart[] = [];
    let textBuf = "";
    let closed = false;

    const flushText = (): void => {
      if (textBuf.length > 0) {
        parts.push({ kind: "text", value: textBuf });
        textBuf = "";
      }
    };

    while (i < src.length) {
      const ch = src[i];
      if (ch === "\n") {
        textBuf += "\n";
        lineNumber++;
        i++;
        lineStart = i;
        continue;
      }
      if (ch === "\\") {
        const esc = decodeEscape(src, i, lineNumber);
        textBuf += esc.text;
        i += esc.consumed;
        continue;
      }
      if (ch === "`") {
        closed = true;
        i++;
        break;
      }
      if (ch === "[") {
        flushText();
        const exprLine = lineNumber;
        const exprCol = colAt(i);
        i++; // consume '['
        let depth = 1;
        let exprBuf = "";
        let inQuote: string | null = null;
        while (i < src.length && depth > 0) {
          const ec = src[i];
          if (inQuote) {
            if (ec === "\\") {
              exprBuf += src.slice(i, i + 2);
              i += 2;
              continue;
            }
            if (ec === inQuote) inQuote = null;
            if (ec === "\n") {
              lineNumber++;
              i++;
              lineStart = i;
              exprBuf += "\n";
              continue;
            }
            exprBuf += ec;
            i++;
            continue;
          }
          if (ec === '"' || ec === "'" || ec === "`") {
            inQuote = ec;
            exprBuf += ec;
            i++;
            continue;
          }
          if (ec === "[") depth++;
          else if (ec === "]") {
            depth--;
            if (depth === 0) {
              i++;
              break;
            }
          } else if (ec === "\n") {
            lineNumber++;
            i++;
            lineStart = i;
            exprBuf += "\n";
            continue;
          }
          exprBuf += ec;
          i++;
        }
        if (depth !== 0) {
          throw new LanguageError(
            "Unclosed '[' inside backtick text. Add a closing ']' or escape it with '\\['.",
            exprLine,
            "Lexer",
            "syntax",
            exprCol,
          );
        }
        parts.push({ kind: "expr", raw: exprBuf.trim(), line: exprLine });
        continue;
      }
      textBuf += ch;
      i++;
    }

    if (!closed) {
      throw new LanguageError(
        "Unclosed backtick text: add a closing '`' (or escape a literal backtick with '\\`').",
        startLine,
        "Lexer",
        "syntax",
        startCol,
      );
    }
    flushText();
    return parts;
  }

  function isCommentStart(idx: number): boolean {
    if (src.slice(idx, idx + 3) !== "<--") return false;
    if (idx === 0) return true;
    const prev = src[idx - 1];
    return prev === "\n" || prev === " " || prev === "\t";
  }

  function skipComment(): void {
    const startLine = lineNumber;
    i += 3;
    while (i < src.length) {
      if (src[i] === "\n") {
        lineNumber++;
        i++;
        lineStart = i;
        continue;
      }
      if (src.slice(i, i + 3) === "-->") {
        i += 3;
        return;
      }
      i++;
    }
    throw new LanguageError(
      `Unclosed comment: missing closing '-->' (comment started on line ${startLine}).`,
      startLine,
      "Lexer",
    );
  }

  function scanTemplateParts(mode: "put" | "get", preserveTrailing = false): RawTemplatePart[] {
    const parts: RawTemplatePart[] = [];
    let buf = "";
    let activeQuote: string | null = null;
    let parenDepth = 0;
    let sawContent = false;
    let outerQuoteChar: string | null = null;
    let outerQuoteClosedEarly = false;
    let endedWithClosingOuterQuote = false;
    let hasExpr = false;

    function flushText(): void {
      if (buf.length > 0) {
        parts.push({ kind: "text", value: buf });
        buf = "";
      }
    }

    while (src[i] === " " || src[i] === "\t") i++;

    while (i < src.length) {
      const ch = src[i];

      if (!activeQuote && isCommentStart(i)) {
        break;
      }

      if (!activeQuote) {
        if (ch === "\n") break;
        if (ch === ";" || ch === "}") break;
        if (mode === "get") {
          if (ch === "(") parenDepth++;
          else if (ch === ")") {
            if (parenDepth === 0) break;
            parenDepth--;
          }
        }
        if (mode === "get" && hasExpr && (ch === " " || ch === "\t")) {
          const rest = src.slice(i);
          if (/^[ \t]+(until|as)(?=([ \t\n;{}]|<--|$))/.test(rest)) break;
        }
        if (mode === "put" && (ch === " " || ch === "\t")) {
          const rest = src.slice(i);
          if (/^[ \t]+(else|fail|when|finally)(?=([ \t\n;{}]|<--|$))/.test(rest)) break;
        }
      }

      if (ch === "\\") {
        const esc = decodeEscape(src, i, lineNumber);
        if (!sawContent) sawContent = true;
        endedWithClosingOuterQuote = false;
        if (outerQuoteChar && !activeQuote) outerQuoteClosedEarly = true;
        buf += esc.text;
        i += esc.consumed;
        continue;
      }

      if (ch === '"' || ch === "'") {
        if (!activeQuote) {
          if (!sawContent) {
            outerQuoteChar = ch;
            sawContent = true;
          } else if (outerQuoteChar) {
            outerQuoteClosedEarly = true;
          }
          endedWithClosingOuterQuote = false;
          activeQuote = ch;
          buf += ch;
          i++;
          continue;
        } else if (activeQuote === ch) {
          activeQuote = null;
          endedWithClosingOuterQuote = Boolean(outerQuoteChar && !outerQuoteClosedEarly && ch === outerQuoteChar);
          buf += ch;
          i++;
          continue;
        }
      }

      if (ch !== " " && ch !== "\t") {
        if (!sawContent) sawContent = true;
        if (outerQuoteChar && !activeQuote) outerQuoteClosedEarly = true;
        endedWithClosingOuterQuote = false;
      }

      if (ch === "[") {
        hasExpr = true;
        flushText();
        const bracketLine = lineNumber;
        i++;
        let exprText = "";
        let bracketDepth = 1;
        let exprQuote: string | null = null;

        while (i < src.length && src[i] !== "\n") {
          const ec = src[i];
          if (exprQuote) {
            exprText += ec;
            if (ec === "\\" && i + 1 < src.length && src[i + 1] !== "\n") {
              exprText += src[i + 1];
              i += 2;
              continue;
            }
            if (ec === exprQuote) exprQuote = null;
            i++;
            continue;
          }
          if (ec === '"' || ec === "'") {
            exprQuote = ec;
            exprText += ec;
            i++;
            continue;
          }
          if (ec === "[") {
            bracketDepth++;
            exprText += ec;
            i++;
            continue;
          }
          if (ec === "]") {
            bracketDepth--;
            if (bracketDepth === 0) {
              i++;
              break;
            }
            exprText += ec;
            i++;
            continue;
          }
          exprText += ec;
          i++;
        }

        if (bracketDepth !== 0) {
          throw new LanguageError(
            `Unclosed '[' in ${mode} statement (started on line ${bracketLine}).`,
            bracketLine,
            "Lexer",
          );
        }

        parts.push({ kind: "expr", raw: exprText.trim(), line: bracketLine });
        continue;
      }

      buf += ch;
      i++;
    }

    flushText();
    // Postfix check: keep trailing space when noNewline is true (e.g. `put without newline: Hello `)
    const hasOuter = Boolean(outerQuoteChar && !outerQuoteClosedEarly && endedWithClosingOuterQuote);
    return stripOuterQuotesFromParts(parts, hasOuter, !preserveTrailing);
  }

  while (i < src.length) {
    const ch = src[i];
    const hadSpace = i > 0 && (src[i - 1] === " " || src[i - 1] === "\t");

    if (ch === "\n") {
      tokens.push({ type: "NEWLINE", value: "\n", line: lineNumber, column: colAt(i) });
      lineNumber++;
      i++;
      lineStart = i;
      continue;
    }

    if (ch === " " || ch === "\t") {
      i++;
      continue;
    }

    if (isCommentStart(i)) {
      skipComment();
      continue;
    }

    const threeChar = src.slice(i, i + 3);
    if (Object.prototype.hasOwnProperty.call(THREE_CHAR_TOKENS, threeChar)) {
      tokens.push({ type: THREE_CHAR_TOKENS[threeChar], value: threeChar, line: lineNumber, spaceBefore: hadSpace });
      i += 3;
      continue;
    }

    const twoChar = src.slice(i, i + 2);
    if (Object.prototype.hasOwnProperty.call(TWO_CHAR_TOKENS, twoChar)) {
      tokens.push({ type: TWO_CHAR_TOKENS[twoChar], value: twoChar, line: lineNumber, spaceBefore: hadSpace });
      i += 2;
      continue;
    }

    if (ch === "!") {
      throw new LanguageError("Found '!'. Use '!=' for not-equal, or 'not' for word logic.", lineNumber, "Lexer");
    }
    if (ch === "&") {
      throw new LanguageError("Found '&'. Use '&&' for bitwise AND, or 'and' for word logic.", lineNumber, "Lexer");
    }
    if (ch === "|") {
      throw new LanguageError("Found '|'. Use '||' for bitwise OR, or 'or' for word logic.", lineNumber, "Lexer");
    }

    if (Object.prototype.hasOwnProperty.call(SINGLE_CHAR_TOKENS, ch)) {
      if (ch === ".") {
        const prev = tokens[tokens.length - 1];
        const canFollow =
          !hadSpace &&
          prev &&
          (prev.type === "IDENTIFIER" || prev.type === "RPAREN" || prev.type === "RBRACKET");
        if (!canFollow) {
          throw new LanguageError(
            "Unexpected '.': dots are only allowed directly after a name, ')', or ']' for object/class access.",
            lineNumber,
            "Lexer",
          );
        }
      }
      tokens.push({ type: SINGLE_CHAR_TOKENS[ch], value: ch, line: lineNumber, column: colAt(i), spaceBefore: hadSpace });
      i++;
      continue;
    }

    if (ch === "`") {
      const startLine = lineNumber;
      const startCol = colAt(i);
      const parts = scanBacktickTemplate();
      tokens.push({ type: "TEMPLATE_STRING", value: "", parts, line: startLine, column: startCol, spaceBefore: hadSpace });
      continue;
    }

    if (ch === "`") {
      const startLine = lineNumber;
      const startCol = colAt(i);
      const parts = scanBacktickTemplate();
      tokens.push({ type: "TEMPLATE_STRING", value: "", parts, line: startLine, column: startCol, spaceBefore: hadSpace });
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = lineNumber;
      let value = "";
      let closed = false;
      i++;

      while (i < src.length && src[i] !== "\n") {
        const current = src[i];
        if (current === "\\") {
          const esc = decodeEscape(src, i, startLine);
          value += esc.text;
          i += esc.consumed;
          continue;
        }
        if (current === quote) {
          closed = true;
          i++;
          break;
        }
        value += current;
        i++;
      }

      if (!closed) {
        throw new LanguageError(`Unclosed string: missing the closing ${quote} quote.`, startLine, "Lexer");
      }

      tokens.push({ type: "STRING", value, line: startLine, spaceBefore: hadSpace });
      continue;
    }

    if (isDigit(ch)) {
      const startCol = colAt(i);
      let raw = "";
      let clean = "";
      let hasDecimalPoint = false;

      while (i < src.length && (isDigit(src[i]) || src[i] === "." || src[i] === "_")) {
        const cur = src[i];
        if (cur === "_") {
          const prevChar = raw[raw.length - 1];
          const nextChar = src[i + 1];
          if (!prevChar || !isDigit(prevChar) || !nextChar || !isDigit(nextChar)) {
            throw new LanguageError(
              `Invalid number '${raw}_${nextChar ?? ""}': underscores in numbers are only allowed between two digits (example: 1_000_000).`,
              lineNumber,
              "Lexer",
              "syntax",
              colAt(i),
            );
          }
          raw += cur;
          i++;
          continue;
        }
        if (cur === ".") {
          if (hasDecimalPoint) {
            throw new LanguageError(
              `Invalid number '${raw}.': a decimal number can only have one decimal point.`,
              lineNumber,
              "Lexer",
              "syntax",
              colAt(i),
            );
          }
          hasDecimalPoint = true;
        }
        raw += cur;
        clean += cur;
        i++;
      }

      if (raw.endsWith(".")) {
        throw new LanguageError(
          `Invalid decimal '${raw}': expected at least one digit after the decimal point.`,
          lineNumber,
          "Lexer",
          "syntax",
          startCol,
        );
      }

      if (i < src.length && isWordStart(src[i])) {
        throw new LanguageError(
          `Invalid name '${raw}${src[i]}': names can't start with a number.`,
          lineNumber,
          "Lexer",
          "syntax",
          startCol,
        );
      }

      tokens.push({
        type: hasDecimalPoint ? "FLOAT" : "INT",
        value: Number(clean),
        raw: clean,
        line: lineNumber,
        column: startCol,
        spaceBefore: hadSpace,
      });
      continue;
    }

    if (isWordStart(ch)) {
      const startCol = colAt(i);
      let word = "";
      while (i < src.length && isWordPart(src[i])) {
        word += src[i];
        i++;
      }
      if (word === "_") {
        tokens.push({ type: "IDENTIFIER", value: "_", line: lineNumber, column: startCol, spaceBefore: hadSpace });
        continue;
      }

      if (word === "import") {
        while (src[i] === " " || src[i] === "\t") i++;
        if (src[i] === "<") {
          i++;
          const closeIdx = src.indexOf(">", i);
          const nlIdx = src.indexOf("\n", i);
          if (closeIdx === -1 || (nlIdx !== -1 && nlIdx < closeIdx)) {
            throw new LanguageError(
              "Missing closing '>' in import statement. Example: import <template>",
              lineNumber,
              "Lexer",
            );
          }
          const target = src.slice(i, closeIdx).trim();
          i = closeIdx + 1;
          if (!target) {
            throw new LanguageError("Empty import target. Example: import <template>", lineNumber, "Lexer");
          }
          tokens.push({ type: "IMPORT_STMT", value: target, target, line: lineNumber, spaceBefore: hadSpace });
          continue;
        }
        tokens.push({ type: "IMPORT", value: "import", line: lineNumber, spaceBefore: hadSpace });
        continue;
      }

      if (word === "put") {
        let noNewline = false;
        const restAfterPut = src.slice(i);
        const nnMatch = /^[ \t]+without[ \t]+newline:/.exec(restAfterPut);
        if (nnMatch) {
          i += nnMatch[0].length;
          noNewline = true;
        }
        const parts = scanTemplateParts("put", noNewline);
        tokens.push({ type: "PUT_TEMPLATE", value: "put", parts, noNewline, line: lineNumber, spaceBefore: hadSpace });
        continue;
      }
      if (word === "get") {
        const parts = scanTemplateParts("get");
        tokens.push({ type: "GET_TEMPLATE", value: "get", parts, line: lineNumber, spaceBefore: hadSpace });
        continue;
      }

      if (Object.prototype.hasOwnProperty.call(KEYWORDS, word)) {
        const kw = KEYWORDS[word];
        tokens.push({ type: kw.type, value: kw.value, raw: kw.raw, line: lineNumber, spaceBefore: hadSpace });
      } else if (ALL_KEYWORD_WORDS.has(word)) {
        // Emit as IDENTIFIER so the parser recognizes keyword phrases;
        // validateCamelCase rejects reserved keywords in any name position.
        tokens.push({ type: "IDENTIFIER", value: word, line: lineNumber, spaceBefore: hadSpace });
      } else if (/^[A-Z][a-zA-Z0-9]*$/.test(word)) {
        // Capitalized identifiers are valid for class and trait names (v19).
        // Variable, function, method, and parameter positions still enforce camelCase in the parser.
        tokens.push({ type: "IDENTIFIER", value: word, line: lineNumber, spaceBefore: hadSpace });
      } else {
        validateCamelCase(word, lineNumber);
        tokens.push({ type: "IDENTIFIER", value: word, line: lineNumber, spaceBefore: hadSpace });
      }
      continue;
    }

    throw new LanguageError(
      `Unexpected character '${ch}'. Names can only contain letters and digits.`,
      lineNumber,
      "Lexer",
    );
  }

  tokens.push({ type: "NEWLINE", value: "\n", line: lineNumber });
  // Record spaceAfter on every token so `a u b` / `a n b` check spaces on both sides
  for (let idx = 0; idx < tokens.length - 1; idx++) {
    tokens[idx].spaceAfter = Boolean(tokens[idx + 1].spaceBefore);
  }
  return tokens;
}
