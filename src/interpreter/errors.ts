import type { ErrorStage } from "./types.js";

export class LanguageError extends Error {
  readonly line: number;
  readonly stage: ErrorStage;

  constructor(message: string, line: number, stage: ErrorStage) {
    super(message);
    this.name = "LanguageError";
    this.line = line;
    this.stage = stage;
  }
}

export class StoppedError extends Error {
  constructor() {
    super("Execution stopped by user.");
    this.name = "StoppedError";
  }
}
