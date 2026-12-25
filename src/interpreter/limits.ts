/**
 * limits.ts — Single source of truth for all Arios v20 safety and resource limits.
 * Used by the lexer, parser, evaluator, storage/file handlers, and the Known Limits page.
 */

export interface LimitDoc {
  name: string;
  value: number;
  unit: string;
  description: string;
}

export const LIMITS = {
  MAX_PROGRAM_BYTES: 2 * 1024 * 1024,
  MAX_NESTING_DEPTH: 100,
  MAX_CALL_DEPTH: 200,
  MAX_STRING_LENGTH: 1_000_000,
  MAX_LIST_SIZE: 250_000,
  MAX_TABLE_ROWS: 150_000,
  MAX_SAVED_DATA_BYTES: 2 * 1024 * 1024,
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  MAX_WAIT_SECONDS: 60,
  MAX_OUTPUT_LINES: 10_000,
  MAX_BIGINT_DIGITS: 10_000,
} as const;

export const LIMIT_DOCS: LimitDoc[] = [
  { name: "Program size", value: LIMITS.MAX_PROGRAM_BYTES, unit: "bytes (2 MB)", description: "Maximum source code size accepted by the editor and parser." },
  { name: "Bracket / block nesting depth", value: LIMITS.MAX_NESTING_DEPTH, unit: "levels", description: "Maximum depth of nested parentheses, brackets, or braced blocks." },
  { name: "Function / method call depth", value: LIMITS.MAX_CALL_DEPTH, unit: "calls", description: "Maximum recursion depth before Arios stops safely." },
  { name: "Text length", value: LIMITS.MAX_STRING_LENGTH, unit: "characters", description: "Maximum length of a single text value built in memory." },
  { name: "List size", value: LIMITS.MAX_LIST_SIZE, unit: "items", description: "Maximum number of items in one list." },
  { name: "Table rows", value: LIMITS.MAX_TABLE_ROWS, unit: "rows", description: "Maximum rows loaded into a single table." },
  { name: "Saved data size", value: LIMITS.MAX_SAVED_DATA_BYTES, unit: "bytes (2 MB)", description: "Maximum size of one item saved with browser storage." },
  { name: "Text / CSV file size", value: LIMITS.MAX_FILE_BYTES, unit: "bytes (5 MB)", description: "Maximum size of a file opened or downloaded." },
  { name: "Wait duration", value: LIMITS.MAX_WAIT_SECONDS, unit: "seconds", description: "Maximum single 'wait N seconds' pause." },
  { name: "Output length", value: LIMITS.MAX_OUTPUT_LINES, unit: "lines", description: "Maximum printed lines per program run." },
  { name: "Whole-number digits", value: LIMITS.MAX_BIGINT_DIGITS, unit: "digits", description: "Maximum digits in an exact big integer result." },
];
