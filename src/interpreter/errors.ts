import type { ErrorStage } from "./types.js";

export class LanguageError extends Error {
  readonly line: number;
  readonly stage: ErrorStage;
  readonly kind: string;

  constructor(message: string, line: number, stage: ErrorStage, kind = "runtime") {
    super(message);
    this.name = "LanguageError";
    this.line = line;
    this.stage = stage;
    this.kind = kind;
  }
}

export class StoppedError extends Error {
  constructor() {
    super("Execution stopped by user.");
    this.name = "StoppedError";
  }
}
