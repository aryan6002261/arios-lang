import { HELPER_PHRASES } from "./helperPhrases.js";
import type { KeywordDoc } from "./keywordDocs.js";

const STOP_WORDS = new Set([
  "a", "an", "the", "to", "my", "i", "me", "how", "can", "want", "do", "is",
  "are", "be", "it", "this", "that", "something", "someone", "with", "using", "on", "of",
]);

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${esc}(?:$|[^a-z0-9])`).test(haystack);
}

function wordsMatch(queryWord: string, targetWord: string): number {
  if (queryWord === targetWord) return 3;
  if (queryWord.length >= 3 && targetWord.length >= 3) {
    if (targetWord.startsWith(queryWord) || queryWord.startsWith(targetWord)) return 1.8;
  }
  return 0;
}

export interface HelperMatch {
  doc: KeywordDoc;
  score: number;
}

export function findBestMatches(query: string, docs: KeywordDoc[], limit = 3): HelperMatch[] {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [];

  const qWords = normalizeWords(cleaned);
  if (qWords.length === 0) return [];

  const scored: HelperMatch[] = [];

  for (const doc of docs) {
    let score = 0;
    const nameLower = doc.name.toLowerCase();
    const nameWords = normalizeWords(nameLower);
    const descWords = normalizeWords(doc.description);
    const syntaxWords = normalizeWords(doc.syntax);
    const phrases = HELPER_PHRASES[doc.name] ?? [];

    // Direct keyword name match
    if (cleaned === nameLower) score += 20;
    else if (nameLower.length >= 2 && containsWholePhrase(cleaned, nameLower)) score += 8;

    // Exact phrase match against helperPhrases.ts (word-boundary safe)
    for (const phrase of phrases) {
      const pLower = phrase.toLowerCase();
      if (cleaned === pLower) score += 16;
      else if (pLower.length >= 4 && containsWholePhrase(cleaned, pLower)) score += 9;
      else if (cleaned.length >= 4 && containsWholePhrase(pLower, cleaned)) score += 6;
    }

    const phraseWords = phrases.flatMap((p) => normalizeWords(p));

    for (const qw of qWords) {
      let bestForWord = 0;
      for (const nw of nameWords) bestForWord = Math.max(bestForWord, wordsMatch(qw, nw) * 2.2);
      for (const pw of phraseWords) bestForWord = Math.max(bestForWord, wordsMatch(qw, pw) * 2.0);
      for (const dw of descWords) bestForWord = Math.max(bestForWord, wordsMatch(qw, dw) * 1.1);
      for (const sw of syntaxWords) bestForWord = Math.max(bestForWord, wordsMatch(qw, sw) * 0.8);
      score += bestForWord;
    }

    if (score >= 2.0) {
      scored.push({ doc, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.doc.name.localeCompare(b.doc.name));
  return scored.slice(0, limit);
}

/**
 * Generates a short "did you mean ...?" hint for runtime/parser errors
 * using the exact same Helper Bot matcher.
 */
export function getErrorHint(errorMessage: string, sourceLine: string, docs: KeywordDoc[]): string | null {
  if (/did you mean \[/i.test(errorMessage)) return null; // Already has a specific bracket hint!
  const matches = findBestMatches(`${errorMessage} ${sourceLine}`, docs, 1);
  if (matches.length === 0 || matches[0].score < 3.5) return null;
  const top = matches[0].doc;
  return `Did you mean '${top.name}'? (${top.syntax})`;
}
