import { KEYWORD_ENTRIES, type KeywordEntry } from "../shared/keywordRegistry.js";

export type KeywordDoc = KeywordEntry;
export const KEYWORD_DOCS: KeywordDoc[] = [...KEYWORD_ENTRIES];
