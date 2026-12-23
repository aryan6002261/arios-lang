import { runProgramAsync } from "./interpreter/index.js";
import type { ChartPayload, RunResult, StepInfo } from "./interpreter/index.js";

export type WorkerIncomingMessage =
  | { type: "run"; code: string; stepMode: boolean; practiceMode?: boolean }
  | { type: "inputResponse"; id: number; value: string }
  | { type: "confirmImportResponse"; id: number; allowed: boolean }
  | { type: "loadImportResponse"; id: number; source?: string; error?: string }
  | { type: "pickCsvResponse"; id: number; csv?: string; error?: string }
  | { type: "stepNext" }
  | { type: "stepContinue" };

export type WorkerOutgoingMessage =
  | { type: "output"; text: string; appendToLast?: boolean }
  | { type: "clearOutput" }
  | { type: "inputRequest"; id: number; beforeText: string; afterText: string; varName: string }
  | { type: "confirmImportUrl"; id: number; url: string }
  | { type: "loadImport"; id: number; target: string; isUrl: boolean; key: string }
  | { type: "pickCsv"; id: number }
  | { type: "saveCsv"; filename: string; csvText: string }
  | { type: "showChart"; payload: ChartPayload }
  | { type: "step"; info: StepInfo }
  | { type: "done"; result: RunResult };

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerIncomingMessage>) => void) | null;
  postMessage: (message: WorkerOutgoingMessage) => void;
}

const workerScope = self as unknown as WorkerScope;

const pendingInputs = new Map<number, (value: string) => void>();
const pendingConfirm = new Map<number, (allowed: boolean) => void>();
const pendingImport = new Map<number, { resolve: (source: string) => void; reject: (err: Error) => void }>();
const pendingCsv = new Map<number, { resolve: (csv: string) => void; reject: (err: Error) => void }>();
let pendingStepResolve: (() => void) | null = null;
let stepMode = false;
let nextId = 1;

workerScope.onmessage = (event: MessageEvent<WorkerIncomingMessage>): void => {
  const msg = event.data;

  if (msg.type === "inputResponse") {
    const r = pendingInputs.get(msg.id);
    if (r) {
      pendingInputs.delete(msg.id);
      r(msg.value);
    }
    return;
  }

  if (msg.type === "confirmImportResponse") {
    const r = pendingConfirm.get(msg.id);
    if (r) {
      pendingConfirm.delete(msg.id);
      r(Boolean(msg.allowed));
    }
    return;
  }

  if (msg.type === "loadImportResponse") {
    const entry = pendingImport.get(msg.id);
    if (entry) {
      pendingImport.delete(msg.id);
      if (msg.error) entry.reject(new Error(msg.error));
      else entry.resolve(msg.source ?? "");
    }
    return;
  }

  if (msg.type === "pickCsvResponse") {
    const entry = pendingCsv.get(msg.id);
    if (entry) {
      pendingCsv.delete(msg.id);
      if (msg.error) entry.reject(new Error(msg.error));
      else entry.resolve(msg.csv ?? "");
    }
    return;
  }

  if (msg.type === "stepNext") {
    if (pendingStepResolve) {
      const r = pendingStepResolve;
      pendingStepResolve = null;
      r();
    }
    return;
  }

  if (msg.type === "stepContinue") {
    stepMode = false;
    if (pendingStepResolve) {
      const r = pendingStepResolve;
      pendingStepResolve = null;
      r();
    }
    return;
  }

  if (msg.type === "run") {
    stepMode = Boolean(msg.stepMode);

    void runProgramAsync(msg.code, {
      onOutput(text: string): void {
        workerScope.postMessage({ type: "output", text, appendToLast: false });
      },
      onOutputInline(text: string, _newline: boolean, appendToLast: boolean): void {
        workerScope.postMessage({ type: "output", text, appendToLast });
      },
      onClearOutput(): void {
        workerScope.postMessage({ type: "clearOutput" });
      },
      onInput({ beforeText, afterText, varName }): Promise<string> {
        return new Promise<string>((resolve) => {
          const id = nextId++;
          pendingInputs.set(id, resolve);
          workerScope.postMessage({ type: "inputRequest", id, beforeText, afterText, varName });
        });
      },
      onConfirmImportUrl(url: string): Promise<boolean> {
        return new Promise<boolean>((resolve) => {
          const id = nextId++;
          pendingConfirm.set(id, resolve);
          workerScope.postMessage({ type: "confirmImportUrl", id, url });
        });
      },
      onLoadImport({ target, isUrl, key }): Promise<string> {
        return new Promise<string>((resolve, reject) => {
          const id = nextId++;
          pendingImport.set(id, { resolve, reject });
          workerScope.postMessage({ type: "loadImport", id, target, isUrl, key });
        });
      },
      onPickCsv(): Promise<string> {
        return new Promise<string>((resolve, reject) => {
          const id = nextId++;
          pendingCsv.set(id, { resolve, reject });
          workerScope.postMessage({ type: "pickCsv", id });
        });
      },
      onSaveCsv(filename: string, csvText: string): void {
        workerScope.postMessage({ type: "saveCsv", filename, csvText });
      },
      onShowChart(payload: ChartPayload): void {
        workerScope.postMessage({ type: "showChart", payload });
      },
      onStep: msg.stepMode
        ? async (info: StepInfo): Promise<void> => {
            if (!stepMode) return;
            workerScope.postMessage({ type: "step", info });
            await new Promise<void>((resolve) => {
              pendingStepResolve = resolve;
            });
          }
        : null,
      shouldStop(): boolean {
        return false;
      },
      practiceMode: Boolean(msg.practiceMode),
      yieldToUI: false,
    }).then((result) => {
      workerScope.postMessage({ type: "done", result });
    });
  }
};
