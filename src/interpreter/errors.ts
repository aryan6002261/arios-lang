import type { ErrorStage } from "./types.js";

export class LanguageError extends Error {
  readonly line: number;
  readonly stage: ErrorStage;
  readonly kind: string;
  readonly column?: number;
  readonly learnMoreKey?: string;

  constructor(
    message: string,
    line: number,
    stage: ErrorStage,
    kind = "runtime",
    column?: number,
    learnMoreKey?: string,
  ) {
    super(message);
    this.name = "LanguageError";
    this.line = line;
    this.stage = stage;
    this.kind = kind;
    this.column = column;
    this.learnMoreKey = learnMoreKey;
  }
}

export class StoppedError extends Error {
  constructor() {
    super("Execution stopped by user.");
    this.name = "StoppedError";
  }
}
