/**
 * editorEnhancements.ts — Lightweight editor helpers for Arios v20.
 * Pure, DOM-light utilities designed to stay fast even on 5,000-line programs.
 */
import { KEYWORD_DOCS } from "./keywordDocs.js";

export interface EditorSettings {
  theme: "system" | "light" | "dark" | "high-contrast";
  fontSize: number;
  fontFamily: "mono" | "fira" | "system";
  wrapLines: boolean;
  tabSize: number;
  lineEndings: "LF" | "CRLF";
  warningsEnabled: boolean;
}

export const DEFAULT_SETTINGS: EditorSettings = {
  theme: "system",
  fontSize: 15,
  fontFamily: "mono",
  wrapLines: false,
  tabSize: 4,
  lineEndings: "LF",
  warningsEnabled: true,
};

const SETTINGS_KEY = "arios-settings-v20";

export function loadEditorSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<EditorSettings>;
    return {
      theme: parsed.theme ?? DEFAULT_SETTINGS.theme,
      fontSize: typeof parsed.fontSize === "number" ? Math.min(26, Math.max(11, parsed.fontSize)) : DEFAULT_SETTINGS.fontSize,
      fontFamily: parsed.fontFamily ?? DEFAULT_SETTINGS.fontFamily,
      wrapLines: Boolean(parsed.wrapLines),
      tabSize: parsed.tabSize === 2 ? 2 : 4,
      lineEndings: parsed.lineEndings === "CRLF" ? "CRLF" : "LF",
      warningsEnabled: parsed.warningsEnabled !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveEditorSettings(settings: EditorSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function resolveTheme(theme: EditorSettings["theme"]): "light" | "dark" | "high-contrast" {
  if (theme === "system") {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme;
}

export interface AutocompleteItem {
  label: string;
  insertText: string;
  kind: "keyword" | "builtin" | "user" | "group";
  group?: string;
  detail: string;
}

export function isInsideStringOrComment(src: string, cursor: number): boolean {
  const lineStart = src.lastIndexOf("\n", cursor - 1) + 1;
  const lineBefore = src.slice(lineStart, cursor);
  if (lineBefore.includes("<--") && !lineBefore.includes("-->")) return true;
  if (/^\s*(put|get)\s+/.test(lineBefore)) {
    const lastOpen = lineBefore.lastIndexOf("[");
    const lastClose = lineBefore.lastIndexOf("]");
    if (lastOpen <= lastClose) return true;
  }
  let inQuote: string | null = null;
  for (let i = 0; i < lineBefore.length; i++) {
    const ch = lineBefore[i];
    if (inQuote) {
      if (ch === "\\") { i++; continue; }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") inQuote = ch;
  }
  return inQuote !== null && inQuote !== "`";
}

export function getAutocompleteSuggestions(src: string, cursor: number): AutocompleteItem[] {
  if (isInsideStringOrComment(src, cursor)) return [];
  let start = cursor;
  while (start > 0 && /[A-Za-z0-9]/.test(src[start - 1])) start--;
  const prefix = src.slice(start, cursor);
  if (prefix.length < 1) return [];
  const lower = prefix.toLowerCase();

  const items: AutocompleteItem[] = [];
  const seen = new Set<string>();

  // User-defined symbols (variables, functions, classes, traits, fields)
  const symRe = /\b([a-z][a-zA-Z0-9]*|[A-Z][a-zA-Z0-9]*)\b/g;
  let m: RegExpExecArray | null;
  const scanSrc = src.length > 100_000 ? src.slice(0, 100_000) : src;
  while ((m = symRe.exec(scanSrc)) !== null) {
    const w = m[1];
    if (w === prefix || w.length < 2 || seen.has(w)) continue;
    if (w.toLowerCase().startsWith(lower)) {
      seen.add(w);
      items.push({ label: w, insertText: w, kind: "user", detail: "Your name" });
    }
  }

  // Keywords & group keywords from single registry
  for (const doc of KEYWORD_DOCS) {
    const firstWord = doc.name.split(/\s+/)[0];
    if (!seen.has(doc.name) && doc.name.toLowerCase().startsWith(lower)) {
      seen.add(doc.name);
      items.push({
        label: doc.name,
        insertText: firstWord,
        kind: doc.group ? "group" : "keyword",
        group: doc.group,
        detail: doc.group ? `[use ${doc.group}] ${doc.description}` : doc.description,
      });
    }
  }

  return items.slice(0, 12);
}

export function getHoverInfo(src: string, offset: number): { title: string; description: string; docName?: string } | null {
  if (offset < 0 || offset >= src.length) return null;
  let start = offset;
  let end = offset;
  while (start > 0 && /[A-Za-z0-9]/.test(src[start - 1])) start--;
  while (end < src.length && /[A-Za-z0-9]/.test(src[end])) end++;
  const word = src.slice(start, end);
  if (!word) return null;
  const lower = word.toLowerCase();
  const doc = KEYWORD_DOCS.find((d) => d.words.includes(word) || d.name.toLowerCase() === lower || d.name.split(" ")[0].toLowerCase() === lower);
  if (doc) {
    return {
      title: doc.group ? `${doc.name} (needs: use ${doc.group})` : doc.name,
      description: doc.description,
      docName: doc.name,
    };
  }
  return null;
}

export function findMatchingBracket(src: string, pos: number): [number, number] | null {
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}", ")": "(", "]": "[", "}": "{" };
  const opens = new Set(["(", "[", "{"]);
  const ch = src[pos] ?? "";
  const prev = src[pos - 1] ?? "";
  let idx = -1;
  if (pairs[ch]) idx = pos;
  else if (pairs[prev]) idx = pos - 1;
  else return null;

  const target = src[idx];
  const partner = pairs[target];
  const dir = opens.has(target) ? 1 : -1;
  let depth = 0;
  const maxSteps = 5000;
  for (let steps = 0, i = idx; i >= 0 && i < src.length && steps < maxSteps; i += dir, steps++) {
    if (src[i] === target) depth++;
    else if (src[i] === partner) {
      depth--;
      if (depth === 0) return [idx, i];
    }
  }
  return null;
}

export const AUTO_CLOSE_PAIRS: Readonly<Record<string, string>> = {
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'",
  "`": "`",
};

export function handleSmartIndentEnter(value: string, start: number, tabSize: number): { text: string; cursor: number } {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const currentLine = value.slice(lineStart, start);
  const indentMatch = /^[ \t]*/.exec(currentLine);
  const baseIndent = indentMatch ? indentMatch[0] : "";
  const trimmed = currentLine.trimEnd();
  const needsExtra = trimmed.endsWith("{") || /\b(do|then)$/.test(trimmed);
  const extra = needsExtra ? " ".repeat(tabSize) : "";
  const insertion = `\n${baseIndent}${extra}`;
  return {
    text: value.slice(0, start) + insertion + value.slice(start),
    cursor: start + insertion.length,
  };
}
