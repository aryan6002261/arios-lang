import { buildHelperPhrases } from "../shared/keywordRegistry.js";

/**
 * helperPhrases.ts — Derived directly from the single keyword registry
 * (src/shared/keywordRegistry.ts) so Helper Bot synonyms never drift.
 */
export const HELPER_PHRASES: Record<string, string[]> = buildHelperPhrases();
