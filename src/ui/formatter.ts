/**
 * formatter.ts — Safe Arios code formatter (leaves comments and strings untouched).
 * Validates with tokenize()+parse() before formatting so it never silently breaks invalid code.
 */
import { parse, tokenize } from "../interpreter/index.js";

export interface FormatResult {
  ok: boolean;
  formatted: string;
  changed: boolean;
  error?: string;
}

export function formatAriosCode(source: string): FormatResult {
  const normalized = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  try {
    const tokens = tokenize(normalized);
    parse(tokens);
  } catch (err) {
    return {
      ok: false,
      formatted: normalized,
      changed: false,
      error: err instanceof Error ? err.message : "Could not parse code to format.",
    };
  }

  const lines = normalized.split("\n");
  const out: string[] = [];
  let indent = 0;
  let inComment = false;

  for (const rawLine of lines) {
    if (inComment) {
      out.push(rawLine);
      if (rawLine.includes("-->")) inComment = false;
      continue;
    }

    const trimmed = rawLine.trim();
    if (trimmed === "") {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }

    // Track multiline comments
    if (trimmed.startsWith("<--")) {
      out.push("    ".repeat(indent) + trimmed);
      if (!trimmed.includes("-->")) inComment = true;
      continue;
    }

    // Decrease indent before a line starting with '}'
    let leadingClose = 0;
    while (leadingClose < trimmed.length && trimmed[leadingClose] === "}") leadingClose++;
    const lineIndent = Math.max(0, indent - leadingClose);

    // Tidy spacing outside strings/comments
    const cleaned = tidyLineSpacing(trimmed);
    out.push("    ".repeat(lineIndent) + cleaned);

    // Update brace depth outside strings/comments
    const { openCount, closeCount } = countBracesOutsideStrings(trimmed);
    indent = Math.max(0, indent + openCount - closeCount);
  }

  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  const formatted = out.join("\n");
  return { ok: true, formatted, changed: formatted !== normalized };
}

function countBracesOutsideStrings(line: string): { openCount: number; closeCount: number } {
  let openCount = 0;
  let closeCount = 0;
  let inQuote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === "\\") { i++; continue; }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inQuote = ch; continue; }
    if (line.slice(i, i + 3) === "<--" && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) break;
    if (ch === "{") openCount++;
    else if (ch === "}") closeCount++;
  }
  return { openCount, closeCount };
}

function tidyLineSpacing(line: string): string {
  // Never touch put/get lines (their spaces are meaningful text!)
  if (/^(put|get)\b/.test(line)) return line;
  let result = "";
  let inQuote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      result += ch;
      if (ch === "\\" && i + 1 < line.length) {
        result += line[++i];
        continue;
      }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (line.slice(i, i + 3) === "<--" && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) {
      const rest = line.slice(i);
      result = result.trimEnd() + (result.length > 0 ? "  " : "") + rest;
      break;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      result += ch;
      continue;
    }
    if (ch === ",") {
      result = result.trimEnd() + ", ";
      while (line[i + 1] === " ") i++;
      continue;
    }
    result += ch;
  }
  return result.trimEnd();
}
