import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/js/dist/dropdown";
import Modal from "bootstrap/js/dist/modal";
import Offcanvas from "bootstrap/js/dist/offcanvas";
import { analyzeWarnings, parse, tokenize } from "../interpreter/index.js";
import type { ErrorInfo, FunctionSnapshot, ImportRequest, InputRequest, ProfileLineStat, RunResult, StepInfo, TestCaseReport, VariableSnapshot } from "../interpreter/index.js";
import type { WorkerOutgoingMessage } from "../worker.js";
import { renderChartElement } from "./charts.js";
import {
  decodeCodeFromUrl,
  decodeCompressedFromUrl,
  encodeCompressedForUrl,
} from "./compression.js";
import {
  AUTO_CLOSE_PAIRS,
  getAutocompleteSuggestions,
  getHoverInfo,
  handleSmartIndentEnter,
  loadEditorSettings,
  resolveTheme,
  saveEditorSettings,
  type AutocompleteItem,
  type EditorSettings,
} from "./editorEnhancements.js";
import { EXAMPLES } from "./examples.js";
import { formatAriosCode } from "./formatter.js";
import { CanvasHost, FormHost, SoundHost } from "./mediaHost.js";
import { findBestMatches, getErrorHint } from "./helperBot.js";
import { renderHighlightedCode } from "./highlight.js";
import { KEYWORD_DOCS, type KeywordDoc } from "./keywordDocs.js";

const STORAGE_KEY = "arios-v12-code";
const LEGACY_STORAGE_KEYS = ["arios-v11-code", "arios-v10-code", "arios-v9-code", "arios-v8-code", "arios-v7-code"];
const SHARE_WARN_LENGTH = 2000;
const SHARE_MAX_LENGTH = 8000;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

const editor = byId<HTMLTextAreaElement>("code-editor");
const highlightLayer = byId<HTMLElement>("highlight-layer");
const lineHighlightLayer = byId<HTMLElement>("line-highlight-layer");
const lineNumbers = byId<HTMLElement>("line-numbers");
const runBtn = byId<HTMLButtonElement>("run-btn");
const stepBtn = byId<HTMLButtonElement>("step-btn");
const stopBtn = byId<HTMLButtonElement>("stop-btn");
const clearBtn = byId<HTMLButtonElement>("clear-btn");
const shareBtn = byId<HTMLButtonElement>("share-btn");
const openBtn = byId<HTMLButtonElement>("open-btn");
const openFileInput = byId<HTMLInputElement>("open-file-input");
const downloadBtn = byId<HTMLButtonElement>("download-btn");
const fileNameInput = byId<HTMLInputElement>("file-name-input");
const fileNotice = byId<HTMLElement>("file-notice");
const fileNoticeText = byId<HTMLElement>("file-notice-text");
const stepBar = byId<HTMLElement>("step-bar");
const stepLineLabel = byId<HTMLElement>("step-line-label");
const stepNextBtn = byId<HTMLButtonElement>("step-next-btn");
const stepContinueBtn = byId<HTMLButtonElement>("step-continue-btn");
const sharedNotice = byId<HTMLElement>("shared-notice");
const exampleSelect = byId<HTMLSelectElement>("example-select");
const outputArea = byId<HTMLElement>("output-area");
const runStats = document.getElementById("run-stats");
const runnerBadge = byId<HTMLElement>("runner-badge");
const autosaveStatus = byId<HTMLElement>("autosave-status");
const errorArea = byId<HTMLElement>("error-area");
const variablesBody = byId<HTMLElement>("variables-body");
const varCount = byId<HTMLElement>("var-count");
const functionsFooter = byId<HTMLElement>("functions-footer");
const functionsList = byId<HTMLElement>("functions-list");
const keywordsGrouped = byId<HTMLElement>("keywords-grouped");
const keywordSearch = byId<HTMLInputElement>("keyword-search");
const keywordModalEl = byId<HTMLElement>("keyword-modal");
const keywordModalTitle = byId<HTMLElement>("keyword-modal-title");
const keywordModalCategory = byId<HTMLElement>("keyword-modal-category");
const keywordModalDesc = byId<HTMLElement>("keyword-modal-desc");
const keywordModalSyntax = byId<HTMLElement>("keyword-modal-syntax");
const keywordModalExample = byId<HTMLElement>("keyword-modal-example");
const keywordModalResult = byId<HTMLElement>("keyword-modal-result");
const keywordModalTryBtn = byId<HTMLButtonElement>("keyword-modal-try-btn");
const helperOffcanvasEl = byId<HTMLElement>("helper-offcanvas");
const helperInput = byId<HTMLInputElement>("helper-input");
const helperAskBtn = byId<HTMLButtonElement>("helper-ask-btn");
const helperResults = byId<HTMLElement>("helper-results");
const practiceModeToggle = document.getElementById("practice-mode-toggle") as HTMLInputElement | null;
const formatBtn = document.getElementById("format-btn") as HTMLButtonElement | null;
const profileBtn = document.getElementById("profile-btn") as HTMLButtonElement | null;
const runTestsBtn = document.getElementById("run-tests-btn") as HTMLButtonElement | null;
const refreshSavedBtn = document.getElementById("refresh-saved-btn") as HTMLButtonElement | null;
const testsPanelBody = document.getElementById("tests-panel-body");
const profilePanelBody = document.getElementById("profile-panel-body");
const savedDataBody = document.getElementById("saved-data-body");
const librariesListEl = document.getElementById("libraries-list");
const stepStackLabel = document.getElementById("step-stack-label");
const muteBtn = document.getElementById("mute-btn") as HTMLButtonElement | null;

const canvasHost = new CanvasHost();
const soundHost = new SoundHost();
const formHost = new FormHost();

const ARIOS_DATA_PREFIX = "arios-data:";
const breakpoints = new Set<number>();

let currentErrorLine: number | null = null;
let currentStepLine: number | null = null;
let activeWorker: Worker | null = null;
let isRunning = false;
let cancelPendingInput: (() => void) | null = null;
let hasOutput = false;
let hasUnsavedChanges = false;
let lastDownloadedOrOpenedCode = "";
let activeKeywordExample = "";
let keywordModalInstance: Modal | null = null;
let helperOffcanvasInstance: Offcanvas | null = null;

function showFileNotice(text: string): void {
  fileNoticeText.textContent = text;
  fileNotice.classList.remove("d-none");
}

function normalizeArsFileName(rawName: string): string {
  let cleaned = rawName.trim();
  if (!cleaned) cleaned = "program.ars";
  cleaned = cleaned.replace(/[\\/:*?"<>|]/g, "_");
  if (!cleaned.toLowerCase().endsWith(".ars")) cleaned += ".ars";
  return cleaned;
}

function downloadCode(): void {
  const fileName = normalizeArsFileName(fileNameInput.value);
  fileNameInput.value = fileName;
  const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  hasUnsavedChanges = false;
  lastDownloadedOrOpenedCode = editor.value;
  autosaveStatus.textContent = `Downloaded ${fileName}`;
  renderInfo(`Saved editor code as ${fileName}.`);
}

async function handleOpenFile(file: File | undefined): Promise<void> {
  if (!file) return;
  try {
    const text = await file.text();
    if (hasUnsavedChanges && editor.value.trim() !== "" && editor.value !== lastDownloadedOrOpenedCode) {
      const proceed = window.confirm(`You have unsaved code in the editor.\n\nReplace it with "${file.name}"?`);
      if (!proceed) return;
    }
    if (isRunning) stopExecution();
    editor.value = text;
    fileNameInput.value = normalizeArsFileName(file.name);
    hasUnsavedChanges = false;
    lastDownloadedOrOpenedCode = text;
    currentErrorLine = null;
    currentStepLine = null;
    saveCode();
    updateLineNumbers();
    renderHighlightedCode(editor.value, highlightLayer);
    renderStatusIdle();
    clearOutput("File loaded. Review the code and click Run when ready.");
    renderVariables([]);
    renderFunctions([]);
    showFileNotice(`Opened ${fileNameInput.value}. Opened files never run automatically.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "read error.";
    renderError({
      stage: "Runtime",
      line: 1,
      message: `Could not open file: ${msg}`,
      sourceLine: "",
    });
  } finally {
    openFileInput.value = "";
  }
}

async function shareCode(): Promise<void> {
  const compressed = encodeCompressedForUrl(editor.value);
  const baseUrl = window.location.href.split("#")[0];
  const shareUrl = `${baseUrl}#z=${compressed}`;

  if (shareUrl.length > SHARE_MAX_LENGTH) {
    renderError({
      stage: "Runtime",
      line: 1,
      message: `This program is too long to share in a link (${shareUrl.length} characters, max ${SHARE_MAX_LENGTH}). Use Download to save it as a .ars file instead.`,
      sourceLine: "",
    });
    return;
  }

  try {
    window.history.replaceState(null, "", `#z=${compressed}`);
  } catch {
    // Ignore if history API is restricted
  }

  const longNote =
    shareUrl.length > SHARE_WARN_LENGTH
      ? ` Warning: link is long (${shareUrl.length} chars) and may be cut off in some apps.`
      : "";

  try {
    await navigator.clipboard.writeText(shareUrl);
    renderInfo(`Compressed share link copied! Recipients must click Run themselves.${longNote}`);
  } catch {
    renderInfo(`Compressed share link ready in your address bar.${longNote}`);
  }
}

function updateLineNumbers(): void {
  const lineCount = Math.max(1, editor.value.split("\n").length);
  const numFrag = document.createDocumentFragment();
  const bandFrag = document.createDocumentFragment();

  for (let i = 1; i <= lineCount; i++) {
    const span = document.createElement("span");
    let cls = "line-num";
    if (breakpoints.has(i)) cls += " is-breakpoint";
    if (i === currentErrorLine) cls += " is-error";
    else if (i === currentStepLine) cls += " is-step";
    span.className = cls;
    span.textContent = String(i);
    span.title = breakpoints.has(i) ? `Remove breakpoint on line ${i}` : `Set breakpoint on line ${i}`;
    span.addEventListener("click", () => {
      if (breakpoints.has(i)) breakpoints.delete(i);
      else breakpoints.add(i);
      updateLineNumbers();
    });
    numFrag.appendChild(span);

    const band = document.createElement("div");
    band.className = "line-band" + (i === currentErrorLine ? " is-error" : i === currentStepLine ? " is-step" : "");
    bandFrag.appendChild(band);
  }

  lineNumbers.replaceChildren(numFrag);
  lineHighlightLayer.replaceChildren(bandFrag);
}

function syncScroll(): void {
  lineNumbers.scrollTop = editor.scrollTop;
  highlightLayer.scrollTop = editor.scrollTop;
  highlightLayer.scrollLeft = editor.scrollLeft;
  lineHighlightLayer.scrollTop = editor.scrollTop;
}

function saveCode(): void {
  try {
    localStorage.setItem(STORAGE_KEY, editor.value);
    autosaveStatus.textContent = "Auto-saved";
  } catch {
    autosaveStatus.textContent = "Save unavailable";
  }
}

function loadSavedCode(): string | null {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== null) return current;
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      const legacy = localStorage.getItem(oldKey);
      if (legacy !== null) return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

async function loadImportSource(req: Pick<ImportRequest, "target" | "isUrl">): Promise<string> {
  const fetchUrl = req.isUrl
    ? req.target
    : `libraries/${req.target.toLowerCase().endsWith(".ars") ? req.target : `${req.target}.ars`}`;

  let resp: Response;
  try {
    resp = await fetch(fetchUrl);
  } catch {
    if (req.isUrl) {
      throw new Error(
        `Could not fetch "${req.target}". The other website may block cross-origin requests (CORS) or be unreachable.`,
      );
    }
    throw new Error(`Could not fetch local library "${fetchUrl}". Make sure the file exists in the libraries folder.`);
  }

  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while loading ${fetchUrl}`);
  }
  return resp.text();
}

function confirmRemoteImport(url: string): boolean {
  return window.confirm(
    `This Arios program wants to import an external file from:\n\n${url}\n\nNote: the remote site must allow cross-origin (CORS) requests. Only allow links you trust. Load this file?`,
  );
}

function clearOutput(placeholderText: string): void {
  hasOutput = false;
  canvasHost.reset();
  formHost.reset();
  soundHost.stopAll();
  outputArea.replaceChildren();
  if (placeholderText) {
    const p = document.createElement("p");
    p.className = "output-placeholder small mb-0";
    p.textContent = placeholderText;
    outputArea.appendChild(p);
  }
}

function ensureOutputStarted(): void {
  if (!hasOutput) {
    outputArea.replaceChildren();
    hasOutput = true;
  }
}

function appendOutputLine(text: string, appendToLast = false): void {
  ensureOutputStarted();
  if (appendToLast && outputArea.lastElementChild?.classList.contains("output-line")) {
    outputArea.lastElementChild.textContent = (outputArea.lastElementChild.textContent ?? "") + text;
  } else {
    const div = document.createElement("div");
    div.className = "output-line";
    div.textContent = text;
    outputArea.appendChild(div);
  }
  outputArea.scrollTop = outputArea.scrollHeight;
}

function downloadCsvFile(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pickCsvFile(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        reject(new Error("No CSV file selected."));
        return;
      }
      void file.text().then(resolve, () => reject(new Error("Could not read CSV file.")));
    });
    input.addEventListener("cancel", () => reject(new Error("CSV file selection cancelled.")));
    input.click();
  });
}

function appendStoppedLine(): void {
  ensureOutputStarted();
  const div = document.createElement("div");
  div.className = "output-stopped mt-1";
  div.textContent = "[Execution stopped]";
  outputArea.appendChild(div);
  outputArea.scrollTop = outputArea.scrollHeight;
}

function promptInlineInput(req: InputRequest): Promise<string> {
  ensureOutputStarted();
  return new Promise<string>((resolve) => {
    const row = document.createElement("div");
    row.className = "output-input-row";

    if (req.beforeText) {
      const before = document.createElement("span");
      before.textContent = req.beforeText;
      row.appendChild(before);
    }

    const input = document.createElement("input");
    input.type = "text";
    input.className = "inline-prompt-input";
    input.setAttribute("aria-label", req.beforeText || "Program input");

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn btn-info btn-sm inline-prompt-btn";
    okBtn.textContent = "Enter";

    row.appendChild(input);
    if (req.afterText) {
      const afterSpan = document.createElement("span");
      afterSpan.textContent = req.afterText;
      row.appendChild(afterSpan);
    }
    row.appendChild(okBtn);
    outputArea.appendChild(row);
    outputArea.scrollTop = outputArea.scrollHeight;
    input.focus();

    let settled = false;
    function finish(val: string): void {
      if (settled) return;
      settled = true;
      cancelPendingInput = null;
      const echo = document.createElement("span");
      echo.className = "output-echo";
      echo.textContent = val;
      input.replaceWith(echo);
      okBtn.remove();
      resolve(val);
    }

    cancelPendingInput = () => {
      if (settled) return;
      settled = true;
      cancelPendingInput = null;
      input.disabled = true;
      okBtn.remove();
    };

    okBtn.addEventListener("click", () => finish(input.value));
    input.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(input.value);
      }
    });
  });
}

function renderStatusIdle(): void {
  const p = document.createElement("p");
  p.className = "text-body-secondary small mb-0";
  p.textContent = "Click Run or Step to execute your Arios code.";
  errorArea.replaceChildren(p);
}

function renderInfo(text: string): void {
  const alert = document.createElement("div");
  alert.className = "alert alert-info mb-0 py-2 px-3 small";
  alert.textContent = text;
  errorArea.replaceChildren(alert);
}

function renderSuccess(statementCount: number, variableCount: number, functionCount: number): void {
  const alert = document.createElement("div");
  alert.className = "alert alert-success mb-0 py-2 px-3 small";
  const strong = document.createElement("strong");
  strong.textContent = "Success! ";
  alert.appendChild(strong);
  const fnPart = functionCount > 0 ? ` and ${functionCount} function${functionCount === 1 ? "" : "s"}` : "";
  const text =
    statementCount === 0
      ? "Program ran with no statements."
      : `Ran ${statementCount} statement${statementCount === 1 ? "" : "s"} (${variableCount} variable${variableCount === 1 ? "" : "s"}${fnPart}).`;
  alert.appendChild(document.createTextNode(text));
  errorArea.replaceChildren(alert);
}

function renderStopped(): void {
  const alert = document.createElement("div");
  alert.className = "alert alert-warning mb-0 py-2 px-3 small";
  alert.textContent = "Stopped by user.";
  errorArea.replaceChildren(alert);
}

function renderError(error: ErrorInfo): void {
  const alert = document.createElement("div");
  alert.className = "alert alert-danger mb-0 py-2 px-3 small";
  const title = document.createElement("div");
  title.className = "fw-semibold mb-1 tok-err-icon";
  title.textContent = `${error.stage} error on line ${error.line}${error.column ? `, column ${error.column}` : ""}`;
  alert.appendChild(title);
  const msg = document.createElement("div");
  msg.className = "mb-2";
  msg.textContent = error.message;
  alert.appendChild(msg);
  if (error.sourceLine !== "") {
    const snippet = document.createElement("div");
    snippet.className = "error-snippet";
    const prefix = `Line ${error.line}: `;
    const colIdx = Math.max(0, (error.column ?? 1) - 1);
    const caretLine = " ".repeat(prefix.length + colIdx) + "^";
    snippet.textContent = `${prefix}${error.sourceLine}\n${caretLine}`;
    alert.appendChild(snippet);
  }
  const hint = getErrorHint(error.message, error.sourceLine, KEYWORD_DOCS);
  if (hint) {
    const hintEl = document.createElement("div");
    hintEl.className = "mt-2 text-body-emphasis";
    const strong = document.createElement("strong");
    strong.textContent = "Tip: ";
    hintEl.appendChild(strong);
    hintEl.appendChild(document.createTextNode(hint));
    alert.appendChild(hintEl);
  }
  const actions = document.createElement("div");
  actions.className = "mt-2 d-flex flex-wrap gap-2";
  const matches = findBestMatches(`${error.message} ${error.sourceLine}`, KEYWORD_DOCS, 1);
  if (matches.length > 0) {
    const kw = matches[0].doc;
    const learnBtn = document.createElement("button");
    learnBtn.type = "button";
    learnBtn.className = "btn btn-link btn-sm p-0 text-decoration-none";
    learnBtn.textContent = `Learn more: ${kw.name}`;
    learnBtn.addEventListener("click", () => openKeywordModal(kw));
    actions.appendChild(learnBtn);
  }
  if (error.message.includes("Something went wrong inside Arios")) {
    const bugBtn = document.createElement("button");
    bugBtn.type = "button";
    bugBtn.className = "btn btn-outline-danger btn-sm py-0 px-2";
    bugBtn.textContent = "Copy bug report";
    bugBtn.addEventListener("click", () => void copyBugReport(error.message));
    actions.appendChild(bugBtn);
  }
  if (actions.childNodes.length > 0) alert.appendChild(actions);
  errorArea.replaceChildren(alert);
}

async function copyBugReport(detail: string): Promise<void> {
  const report = [
    "Arios v20 Bug Report",
    `Browser: ${navigator.userAgent}`,
    `Error: ${detail}`,
    "--- Code ---",
    editor.value,
  ].join("\n");
  try {
    await navigator.clipboard.writeText(report);
    showFileNotice("Bug report copied to clipboard.");
  } catch {
    showFileNotice("Could not copy automatically. Select your code and share it with the error message.");
  }
}

function renderFunctions(functions: FunctionSnapshot[]): void {
  if (functions.length === 0) {
    functionsFooter.classList.add("d-none");
    functionsList.textContent = "";
    return;
  }
  functionsFooter.classList.remove("d-none");
  functionsList.textContent = functions.map((fn) => `${fn.name}(${fn.params.join(", ")})`).join(", ");
}

function renderVariables(variables: VariableSnapshot[]): void {
  varCount.textContent = String(variables.length);
  if (variables.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.className = "text-center text-body-secondary small py-4";
    td.textContent = "No variables yet. Run or step through a program to inspect them here.";
    tr.appendChild(td);
    variablesBody.replaceChildren(tr);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const variable of variables) {
    const tr = document.createElement("tr");

    const addrTd = document.createElement("td");
    addrTd.className = "ps-3 text-body-secondary font-monospace small";
    addrTd.textContent = String(variable.address);

    const nameTd = document.createElement("td");
    nameTd.className = "fw-semibold var-name";
    nameTd.textContent = variable.name;

    const valueTd = document.createElement("td");
    valueTd.className = "var-value";
    if (variable.type === "object" && variable.fields && variable.fields.length > 0) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.className = "cursor-pointer";
      summary.textContent = variable.displayValue;
      details.appendChild(summary);
      const list = document.createElement("ul");
      list.className = "list-unstyled mb-0 ps-3 small text-body-secondary font-monospace";
      for (const f of variable.fields) {
        const li = document.createElement("li");
        li.textContent = `${f.name}: ${f.value}`;
        list.appendChild(li);
      }
      details.appendChild(list);
      valueTd.appendChild(details);
    } else {
      valueTd.textContent = variable.type === "str" ? `"${variable.displayValue}"` : variable.displayValue;
    }

    const typeTd = document.createElement("td");
    typeTd.className = "pe-3 text-end";
    const badge = document.createElement("span");
    badge.className = `badge rounded-pill type-${variable.type}`;
    badge.textContent = variable.type;
    typeTd.appendChild(badge);

    tr.appendChild(addrTd);
    tr.appendChild(nameTd);
    tr.appendChild(valueTd);
    tr.appendChild(typeTd);
    fragment.appendChild(tr);
  }
  variablesBody.replaceChildren(fragment);
}

function setRunningState(running: boolean, modeLabel?: string): void {
  isRunning = running;
  runBtn.disabled = running;
  stepBtn.disabled = running;
  stopBtn.disabled = !running;
  runnerBadge.textContent = modeLabel ?? (running ? "Running..." : "Idle");
  runnerBadge.className = running ? "badge text-bg-primary fw-normal" : "badge text-bg-light border fw-normal";
  if (!running) {
    stepBar.classList.add("d-none");
    currentStepLine = null;
  }
}

function showStepPause(info: StepInfo): void {
  currentStepLine = info.line;
  currentErrorLine = null;
  stepLineLabel.textContent = `Line ${info.line}`;
  stepBar.classList.remove("d-none");
  if (stepStackLabel) {
    const parts: string[] = [];
    if (info.callStack && info.callStack.length > 0) {
      parts.push(`Stack: ${info.callStack.join(" → ")}`);
    }
    if (info.myObject) {
      const ftxt = info.myObject.fields.map((f) => `${f.name}=${f.value}`).join(", ");
      parts.push(`my (${info.myObject.className}): ${ftxt}`);
    }
    stepStackLabel.textContent = parts.join(" | ");
  }
  renderVariables(info.variables);
  renderFunctions(info.functions);
  updateLineNumbers();
}

function handleRunResult(result: RunResult): void {
  currentStepLine = null;
  stepBar.classList.add("d-none");

  if (result.stopped) {
    currentErrorLine = null;
    renderStopped();
    appendStoppedLine();
    renderVariables([]);
    renderFunctions([]);
  } else if (result.ok) {
    currentErrorLine = null;
    renderSuccess(result.statementCount, result.variables.length, result.functions.length);
    renderVariables(result.variables);
    renderFunctions(result.functions);
    if (!hasOutput) clearOutput("Program finished with no output.");
  } else if (result.error) {
    currentErrorLine = result.error.line;
    renderError(result.error);
    renderVariables([]);
    renderFunctions([]);
  }
  updateLineNumbers();
  if (runStats) {
    const steps = result.stepsUsed ?? 0;
    const ms = result.elapsedMs ?? 0;
    const eng = result.engineUsed ? ` · Engine: ${result.engineUsed}` : "";
    runStats.textContent = result.ok || result.stopped
      ? `Steps used: ${steps.toLocaleString()} · Time taken: ${ms.toFixed(2)} ms${eng}`
      : "Steps used: 0 · Time taken: 0 ms";
  }
  setRunningState(false, result.stopped ? "Stopped" : result.ok ? "Done" : "Error");
}

function stopExecution(): void {
  if (!isRunning) return;
  if (cancelPendingInput) cancelPendingInput();
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
  handleRunResult({
    ok: false,
    stopped: true,
    variables: [],
    functions: [],
    output: [],
    error: null,
    statementCount: 0,
  });
}

function advanceStep(): void {
  activeWorker?.postMessage({ type: "stepNext" });
}

function continueFromStep(): void {
  currentStepLine = null;
  stepBar.classList.add("d-none");
  updateLineNumbers();
  activeWorker?.postMessage({ type: "stepContinue" });
}

function renderSavedDataViewer(): void {
  if (!savedDataBody) return;
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(ARIOS_DATA_PREFIX)) keys.push(k.slice(ARIOS_DATA_PREFIX.length));
    }
  } catch {
    savedDataBody.textContent = "Browser storage unavailable.";
    return;
  }
  keys.sort();
  if (keys.length === 0) {
    const sp = document.createElement("span");
    sp.className = "text-body-secondary";
    sp.textContent = 'No saved items yet. Use "use storage" and save [x] as "name".';
    savedDataBody.replaceChildren(sp);
    return;
  }
  const list = document.createElement("div");
  list.className = "d-flex flex-column gap-1";
  for (const k of keys) {
    const row = document.createElement("div");
    row.className = "d-flex align-items-center justify-content-between gap-2 border rounded px-2 py-1";
    const info = document.createElement("span");
    info.className = "font-monospace text-truncate";
    const raw = localStorage.getItem(ARIOS_DATA_PREFIX + k) ?? "";
    info.textContent = `${k} = ${raw.slice(0, 80)}${raw.length > 80 ? "..." : ""}`;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-outline-danger btn-sm py-0 px-2";
    del.textContent = "Delete";
    del.addEventListener("click", () => {
      localStorage.removeItem(ARIOS_DATA_PREFIX + k);
      renderSavedDataViewer();
    });
    row.appendChild(info);
    row.appendChild(del);
    list.appendChild(row);
  }
  savedDataBody.replaceChildren(list);
}

function renderProfileReport(stats: ProfileLineStat[]): void {
  if (!profilePanelBody) return;
  if (stats.length === 0) {
    profilePanelBody.classList.add("d-none");
    return;
  }
  profilePanelBody.classList.remove("d-none");
  const title = document.createElement("div");
  title.className = "fw-semibold mb-1";
  title.textContent = "Profiler (slowest lines first):";
  const tbl = document.createElement("table");
  tbl.className = "table table-sm table-bordered mb-0";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const h of ["Line", "Hits", "Time (ms)"]) {
    const th = document.createElement("th");
    th.textContent = h;
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  tbl.appendChild(thead);
  const tbody = document.createElement("tbody");
  for (const rowStat of stats.slice(0, 12)) {
    const tr = document.createElement("tr");
    for (const val of [String(rowStat.line), String(rowStat.hits), rowStat.timeMs.toFixed(3)]) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  profilePanelBody.replaceChildren(title, tbl);
}

function renderTestReports(reports: TestCaseReport[]): void {
  if (!testsPanelBody) return;
  if (reports.length === 0) return;
  const frag = document.createDocumentFragment();
  for (const r of reports) {
    const div = document.createElement("div");
    div.className = `px-2 py-1 mb-1 rounded border ${r.ok ? "border-success text-success" : "border-danger text-danger"}`;
    div.textContent = r.ok ? `PASS: ${r.name}` : `FAIL: ${r.name} (line ${r.line ?? "?"}) — ${r.message ?? ""}`;
    frag.appendChild(div);
  }
  testsPanelBody.replaceChildren(frag);
}

async function loadLibraryIndex(): Promise<void> {
  if (!librariesListEl) return;
  try {
    const resp = await fetch("libraries/index.json");
    if (!resp.ok) throw new Error("Missing index");
    const items = (await resp.json()) as Array<{ name: string; file: string; description: string }>;
    const ul = document.createElement("ul");
    ul.className = "mb-0";
    for (const it of items) {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = it.name;
      li.appendChild(code);
      li.appendChild(document.createTextNode(` — ${it.description}`));
      ul.appendChild(li);
    }
    librariesListEl.replaceChildren(ul);
  } catch {
    librariesListEl.textContent = "Includes template.ars, textHelper.ars, listHelper.ars, and numberHelper.ars.";
  }
}

function handleFormatCode(): void {
  const res = formatAriosCode(editor.value);
  if (!res.ok) {
    renderInfo(`Cannot format yet (fix syntax first): ${res.error ?? "parse error"}`);
    return;
  }
  if (!res.changed) {
    renderInfo("Code is already cleanly formatted.");
    return;
  }
  editor.value = res.formatted;
  hasUnsavedChanges = true;
  saveCode();
  updateLineNumbers();
  renderHighlightedCode(editor.value, highlightLayer);
  renderInfo("Code formatted!");
}

function pickTextFileFromDisk(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,.ars,.csv,.json,text/plain";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) { reject(new Error("No file selected.")); return; }
      if (file.size > 5 * 1024 * 1024) { reject(new Error("File exceeds the 5 MB limit.")); return; }
      void file.text().then(resolve, () => reject(new Error("Could not read file.")));
    });
    input.addEventListener("cancel", () => reject(new Error("File selection cancelled.")));
    input.click();
  });
}

function writeTextFileDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function startExecution(stepMode: boolean, opts?: { enableProfiling?: boolean; runTestsOnly?: boolean }): void {
  if (isRunning) stopExecution();
  const code = editor.value;
  currentErrorLine = null;
  currentStepLine = null;
  updateLineNumbers();
  clearOutput("");
  renderVariables([]);
  renderFunctions([]);

  const worker = new Worker(new URL("../worker.ts", import.meta.url), { type: "module" });
  activeWorker = worker;
  setRunningState(true, stepMode ? "Stepping (Worker)..." : "Running (Worker)...");

  worker.onmessage = async (event: MessageEvent<WorkerOutgoingMessage>): Promise<void> => {
    if (activeWorker !== worker) return;
    const msg = event.data;

    if (msg.type === "output") {
      appendOutputLine(msg.text, Boolean(msg.appendToLast));
    } else if (msg.type === "clearOutput") {
      clearOutput("");
    } else if (msg.type === "inputRequest") {
      const value = await promptInlineInput(msg);
      if (activeWorker === worker) {
        worker.postMessage({ type: "inputResponse", id: msg.id, value });
      }
    } else if (msg.type === "confirmImportUrl") {
      const allowed = confirmRemoteImport(msg.url);
      if (activeWorker === worker) {
        worker.postMessage({ type: "confirmImportResponse", id: msg.id, allowed });
      }
    } else if (msg.type === "loadImport") {
      try {
        const source = await loadImportSource(msg);
        if (activeWorker === worker) {
          worker.postMessage({ type: "loadImportResponse", id: msg.id, source });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not load import.";
        if (activeWorker === worker) {
          worker.postMessage({ type: "loadImportResponse", id: msg.id, error: message });
        }
      }
    } else if (msg.type === "pickCsv") {
      try {
        const csv = await pickCsvFile();
        if (activeWorker === worker) {
          worker.postMessage({ type: "pickCsvResponse", id: msg.id, csv });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not load CSV.";
        if (activeWorker === worker) {
          worker.postMessage({ type: "pickCsvResponse", id: msg.id, error: message });
        }
      }
    } else if (msg.type === "saveCsv") {
      downloadCsvFile(msg.filename, msg.csvText);
    } else if (msg.type === "showChart") {
      ensureOutputStarted();
      outputArea.appendChild(renderChartElement(msg.payload));
      outputArea.scrollTop = outputArea.scrollHeight;
    } else if (msg.type === "storageSave") {
      try {
        localStorage.setItem(ARIOS_DATA_PREFIX + msg.key, msg.jsonValue);
        renderSavedDataViewer();
        if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id });
      } catch {
        if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id, error: "Could not save to browser storage." });
      }
    } else if (msg.type === "storageLoad") {
      const val = localStorage.getItem(ARIOS_DATA_PREFIX + msg.key);
      if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id, value: val });
    } else if (msg.type === "storageDelete") {
      localStorage.removeItem(ARIOS_DATA_PREFIX + msg.key);
      renderSavedDataViewer();
      if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id });
    } else if (msg.type === "storageList") {
      const names: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(ARIOS_DATA_PREFIX)) names.push(k.slice(ARIOS_DATA_PREFIX.length));
      }
      if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id, list: names.sort() });
    } else if (msg.type === "storageClearAll") {
      const allowed = window.confirm("Delete ALL saved Arios browser data?");
      if (allowed) {
        const toDel: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(ARIOS_DATA_PREFIX)) toDel.push(k);
        }
        for (const k of toDel) localStorage.removeItem(k);
        renderSavedDataViewer();
      }
      if (activeWorker === worker) worker.postMessage({ type: "storageResponse", id: msg.id, allowed });
    } else if (msg.type === "pickTextFile") {
      try {
        const text = await pickTextFileFromDisk();
        if (activeWorker === worker) worker.postMessage({ type: "pickTextFileResponse", id: msg.id, text });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not read file.";
        if (activeWorker === worker) worker.postMessage({ type: "pickTextFileResponse", id: msg.id, error: message });
      }
    } else if (msg.type === "writeTextFile") {
      writeTextFileDownload(msg.filename, msg.content);
    } else if (msg.type === "profileReport") {
      renderProfileReport(msg.stats);
    } else if (msg.type === "testReport") {
      renderTestReports(msg.reports);
    } else if (msg.type === "canvasCmd") {
      ensureOutputStarted();
      canvasHost.handle(msg.cmd, outputArea);
      outputArea.scrollTop = outputArea.scrollHeight;
    } else if (msg.type === "soundCmd") {
      soundHost.handle(msg.cmd);
    } else if (msg.type === "formAdd") {
      ensureOutputStarted();
      formHost.addWidget(
        msg.spec,
        outputArea,
        (handlerId) => {
          if (activeWorker === worker) worker.postMessage({ type: "formEvent", event: { kind: "click", handlerId } });
        },
        (varName, value) => {
          if (activeWorker === worker) worker.postMessage({ type: "formEvent", event: { kind: "change", varName, value } });
        },
      );
      outputArea.scrollTop = outputArea.scrollHeight;
    } else if (msg.type === "formClear") {
      formHost.clear();
    } else if (msg.type === "step") {
      showStepPause(msg.info);
    } else if (msg.type === "done") {
      worker.terminate();
      activeWorker = null;
      handleRunResult(msg.result);
    }
  };

  worker.onerror = (event: ErrorEvent): void => {
    if (activeWorker !== worker) return;
    worker.terminate();
    activeWorker = null;
    handleRunResult({
      ok: false,
      stopped: false,
      variables: [],
      functions: [],
      output: [],
      error: {
        stage: "Runtime",
        line: 1,
        message: event.message || "Web Worker failed to start.",
        sourceLine: "",
      },
      statementCount: 0,
    });
  };

  const params = new URLSearchParams(window.location.search);
  const useInterpreter = params.get("engine") === "interpreter" || (() => {
    try { return localStorage.getItem("arios-use-interpreter") === "1"; } catch { return false; }
  })();
  worker.postMessage({
    type: "run",
    code,
    stepMode,
    practiceMode: Boolean(practiceModeToggle?.checked),
    breakpoints: Array.from(breakpoints),
    enableProfiling: Boolean(opts?.enableProfiling),
    runTestsOnly: Boolean(opts?.runTestsOnly),
    useInterpreter,
  });
}

function clearAll(): void {
  if (isRunning) stopExecution();
  editor.value = "";
  hasUnsavedChanges = false;
  lastDownloadedOrOpenedCode = "";
  currentErrorLine = null;
  currentStepLine = null;
  saveCode();
  updateLineNumbers();
  renderHighlightedCode(editor.value, highlightLayer);
  renderStatusIdle();
  clearOutput("Program output and input prompts appear here.");
  renderVariables([]);
  renderFunctions([]);
  editor.focus();
}

function loadExample(key: string): void {
  if (isRunning) stopExecution();
  const code = EXAMPLES[key];
  if (typeof code !== "string") return;
  editor.value = code;
  hasUnsavedChanges = false;
  lastDownloadedOrOpenedCode = code;
  currentErrorLine = null;
  currentStepLine = null;
  saveCode();
  updateLineNumbers();
  renderHighlightedCode(editor.value, highlightLayer);
  renderStatusIdle();
  clearOutput("Program output and input prompts appear here.");
  renderVariables([]);
  renderFunctions([]);
}

function loadExampleCodeIntoEditor(code: string, notice: string, confirmMsg?: string): boolean {
  if (confirmMsg && hasUnsavedChanges && editor.value.trim() !== "" && editor.value !== code) {
    const ok = window.confirm(confirmMsg);
    if (!ok) return false;
  }
  if (isRunning) stopExecution();
  editor.value = code;
  hasUnsavedChanges = false;
  lastDownloadedOrOpenedCode = code;
  currentErrorLine = null;
  currentStepLine = null;
  saveCode();
  updateLineNumbers();
  renderHighlightedCode(editor.value, highlightLayer);
  renderStatusIdle();
  clearOutput(notice);
  renderVariables([]);
  renderFunctions([]);
  return true;
}

function renderKeywordGroups(filterText = ""): void {
  const q = filterText.trim().toLowerCase();
  const filtered = q
    ? KEYWORD_DOCS.filter(
        (entry) =>
          entry.name.toLowerCase().includes(q) ||
          entry.syntax.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q),
      )
    : KEYWORD_DOCS;

  if (filtered.length === 0) {
    const emptyMsg = document.createElement("p");
    emptyMsg.className = "text-body-secondary mb-0";
    emptyMsg.textContent = `No keywords match "${filterText.trim()}". Try clearing the search box or asking the Help Bot.`;
    keywordsGrouped.replaceChildren(emptyMsg);
    return;
  }

  const groups = new Map<string, KeywordDoc[]>();
  for (const entry of filtered) {
    const existing = groups.get(entry.category);
    if (existing) existing.push(entry);
    else groups.set(entry.category, [entry]);
  }

  const frag = document.createDocumentFragment();
  for (const [category, entries] of groups.entries()) {
    const wrap = document.createElement("div");

    const heading = document.createElement("div");
    heading.className = "text-body-secondary fw-semibold small mb-1";
    heading.textContent = category;
    wrap.appendChild(heading);

    const list = document.createElement("div");
    list.className = "d-flex flex-wrap gap-2";

    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline-secondary btn-sm keyword-btn py-1 px-2";
      btn.textContent = entry.name;
      btn.addEventListener("click", () => openKeywordModal(entry));
      list.appendChild(btn);
    }

    wrap.appendChild(list);
    frag.appendChild(wrap);
  }

  keywordsGrouped.replaceChildren(frag);
}

function getHelperOffcanvas(): Offcanvas {
  if (!helperOffcanvasInstance) {
    helperOffcanvasInstance = Offcanvas.getOrCreateInstance(helperOffcanvasEl);
  }
  return helperOffcanvasInstance;
}

function renderHelperMatches(query: string): void {
  const trimmed = query.trim();
  if (!trimmed) {
    const p = document.createElement("p");
    p.className = "text-body-secondary small mb-0";
    p.textContent = 'Type what you want to do — for example: "add something to the end of a list", "remove duplicates", or "make a dictionary".';
    helperResults.replaceChildren(p);
    return;
  }

  const matches = findBestMatches(trimmed, KEYWORD_DOCS, 3);
  if (matches.length === 0) {
    const wrap = document.createElement("div");
    const alert = document.createElement("div");
    alert.className = "alert alert-warning small mb-3";
    alert.textContent = `No matching keyword found for "${trimmed}". Try different words, or browse the full keyword list below.`;
    wrap.appendChild(alert);

    const browseBtn = document.createElement("button");
    browseBtn.type = "button";
    browseBtn.className = "btn btn-outline-primary btn-sm";
    browseBtn.textContent = "Show Keyword List";
    browseBtn.addEventListener("click", () => {
      getHelperOffcanvas().hide();
      document.getElementById("sec-keywords")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    wrap.appendChild(browseBtn);
    helperResults.replaceChildren(wrap);
    return;
  }

  const frag = document.createDocumentFragment();
  const intro = document.createElement("div");
  intro.className = "text-body-secondary small mb-2";
  intro.textContent = `Top ${matches.length} match${matches.length === 1 ? "" : "es"}:`;
  frag.appendChild(intro);

  for (const { doc } of matches) {
    const card = document.createElement("div");
    card.className = "card helper-match-card mb-3 shadow-sm";

    const body = document.createElement("div");
    body.className = "card-body p-3 small";

    const header = document.createElement("div");
    header.className = "d-flex flex-wrap align-items-center justify-content-between gap-1 mb-1";
    const title = document.createElement("span");
    title.className = "fw-semibold font-monospace";
    title.textContent = doc.name;
    const cat = document.createElement("span");
    cat.className = "badge text-bg-light border fw-normal";
    const grp = doc.group && doc.group !== "core" ? doc.group : "core";
    cat.textContent = `${doc.category} · ${grp}`;
    header.appendChild(title);
    header.appendChild(cat);
    body.appendChild(header);

    const desc = document.createElement("p");
    desc.className = "mb-2 text-body-secondary";
    desc.textContent = doc.description;
    body.appendChild(desc);

    const syntax = document.createElement("code");
    syntax.className = "d-block bg-body-tertiary border rounded px-2 py-1 mb-2";
    syntax.textContent = doc.syntax;
    body.appendChild(syntax);

    const pre = document.createElement("pre");
    pre.className = "lesson-code mb-2";
    const codeEl = document.createElement("code");
    codeEl.textContent = doc.example;
    pre.appendChild(codeEl);
    body.appendChild(pre);

    const tryBtn = document.createElement("button");
    tryBtn.type = "button";
    tryBtn.className = "btn btn-success btn-sm";
    tryBtn.textContent = "Try it";
    tryBtn.addEventListener("click", () => {
      const loaded = loadExampleCodeIntoEditor(
        doc.example,
        "Helper Bot example loaded. Click Run to try it!",
        "You have unsaved code in the editor.\n\nReplace it with this example?",
      );
      if (!loaded) return;
      getHelperOffcanvas().hide();
      editor.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    body.appendChild(tryBtn);

    card.appendChild(body);
    frag.appendChild(card);
  }

  helperResults.replaceChildren(frag);
}

function openKeywordModal(entry: KeywordDoc): void {
  activeKeywordExample = entry.example;
  keywordModalTitle.textContent = entry.name;
  const grp = entry.group && entry.group !== "core" ? entry.group : "core";
  keywordModalCategory.textContent = `${entry.category} · ${grp}`;
  keywordModalDesc.textContent = entry.description;
  keywordModalSyntax.textContent = entry.syntax;
  keywordModalExample.textContent = entry.example;
  keywordModalResult.textContent = entry.result;

  if (!keywordModalInstance) keywordModalInstance = new Modal(keywordModalEl);
  keywordModalInstance.show();
}

keywordModalTryBtn.addEventListener("click", () => {
  const loaded = loadExampleCodeIntoEditor(
    activeKeywordExample,
    "Keyword example loaded. Click Run to try it!",
    "You have unsaved code in the editor.\n\nReplace it with this keyword example?",
  );
  if (!loaded) return;
  keywordModalInstance?.hide();
  editor.scrollIntoView({ behavior: "smooth", block: "center" });
});

// Wire events
runBtn.addEventListener("click", () => startExecution(false));
stepBtn.addEventListener("click", () => startExecution(true));
formatBtn?.addEventListener("click", handleFormatCode);
profileBtn?.addEventListener("click", () => startExecution(false, { enableProfiling: true }));
runTestsBtn?.addEventListener("click", () => startExecution(false, { runTestsOnly: true }));
refreshSavedBtn?.addEventListener("click", renderSavedDataViewer);
muteBtn?.addEventListener("click", () => {
  const next = !soundHost.isMuted();
  soundHost.setMuted(next);
  muteBtn.textContent = next ? "Unmute" : "Mute";
  muteBtn.classList.toggle("btn-outline-danger", next);
  muteBtn.classList.toggle("btn-outline-secondary", !next);
});
editor.addEventListener("keydown", (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
    event.preventDefault();
    handleFormatCode();
  }
});
stopBtn.addEventListener("click", stopExecution);
clearBtn.addEventListener("click", clearAll);
shareBtn.addEventListener("click", () => void shareCode());
downloadBtn.addEventListener("click", downloadCode);
openBtn.addEventListener("click", () => openFileInput.click());
openFileInput.addEventListener("change", () => {
  const file = openFileInput.files?.[0];
  void handleOpenFile(file);
});
stepNextBtn.addEventListener("click", advanceStep);
stepContinueBtn.addEventListener("click", continueFromStep);

editor.addEventListener("input", () => {
  hasUnsavedChanges = editor.value !== lastDownloadedOrOpenedCode;
  currentErrorLine = null;
  currentStepLine = null;
  updateLineNumbers();
  renderHighlightedCode(editor.value, highlightLayer);
  saveCode();
});

editor.addEventListener("scroll", syncScroll);

editor.addEventListener("keydown", (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    startExecution(false);
  }
});

exampleSelect.addEventListener("change", () => loadExample(exampleSelect.value));
keywordSearch.addEventListener("input", () => renderKeywordGroups(keywordSearch.value));
helperAskBtn.addEventListener("click", () => renderHelperMatches(helperInput.value));
helperInput.addEventListener("input", () => renderHelperMatches(helperInput.value));
helperInput.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    renderHelperMatches(helperInput.value);
  }
});

// Wire Bootstrap dismissible alerts
document.querySelectorAll('[data-bs-dismiss="alert"]').forEach((btn) => {
  btn.addEventListener("click", () => {
    const alert = btn.closest(".alert");
    alert?.classList.add("d-none");
  });
});

renderKeywordGroups();
renderHelperMatches("");
renderSavedDataViewer();
void loadLibraryIndex();

// --- Arios v20: Settings, Warnings, Mobile Toolbar, Editor Upgrades, Project Bundle, Tour, Embed & PWA ---
const TOUR_DONE_KEY = "arios-v20-tour-done";
const WHATSNEW_KEY = "arios-v20-whatsnew-seen";
let currentSettings: EditorSettings = loadEditorSettings();

function applyEditorSettings(settings: EditorSettings): void {
  currentSettings = settings;
  saveEditorSettings(settings);
  const resolved = resolveTheme(settings.theme);
  document.body.classList.remove("theme-dark", "theme-high-contrast");
  if (resolved === "dark") document.body.classList.add("theme-dark");
  if (resolved === "high-contrast") document.body.classList.add("theme-high-contrast");

  document.body.classList.remove("font-fira", "font-system");
  if (settings.fontFamily === "fira") document.body.classList.add("font-fira");
  if (settings.fontFamily === "system") document.body.classList.add("font-system");

  const wrapper = document.querySelector(".editor-wrapper") as HTMLElement | null;
  if (wrapper) wrapper.style.fontSize = `${settings.fontSize}px`;
  editor.style.tabSize = String(settings.tabSize);
  highlightLayer.style.tabSize = String(settings.tabSize);
  editor.classList.toggle("wrap-on", settings.wrapLines);
  highlightLayer.classList.toggle("wrap-on", settings.wrapLines);
  refreshWarnings();
}

const settingTheme = document.getElementById("setting-theme") as HTMLSelectElement | null;
const settingFontSize = document.getElementById("setting-font-size") as HTMLInputElement | null;
const settingFontFamily = document.getElementById("setting-font-family") as HTMLSelectElement | null;
const settingTabSize = document.getElementById("setting-tab-size") as HTMLSelectElement | null;
const settingEol = document.getElementById("setting-eol") as HTMLSelectElement | null;
const settingWrap = document.getElementById("setting-wrap") as HTMLInputElement | null;
const settingWarnings = document.getElementById("setting-warnings") as HTMLInputElement | null;

if (settingTheme) settingTheme.value = currentSettings.theme;
if (settingFontSize) settingFontSize.value = String(currentSettings.fontSize);
if (settingFontFamily) settingFontFamily.value = currentSettings.fontFamily;
if (settingTabSize) settingTabSize.value = String(currentSettings.tabSize);
if (settingEol) settingEol.value = currentSettings.lineEndings;
if (settingWrap) settingWrap.checked = currentSettings.wrapLines;
if (settingWarnings) settingWarnings.checked = currentSettings.warningsEnabled;

const syncSettingsFromUI = (): void => {
  applyEditorSettings({
    theme: (settingTheme?.value as EditorSettings["theme"]) ?? "system",
    fontSize: Number(settingFontSize?.value ?? 15) || 15,
    fontFamily: (settingFontFamily?.value as EditorSettings["fontFamily"]) ?? "mono",
    tabSize: Number(settingTabSize?.value ?? 4) === 2 ? 2 : 4,
    lineEndings: settingEol?.value === "CRLF" ? "CRLF" : "LF",
    wrapLines: Boolean(settingWrap?.checked),
    warningsEnabled: settingWarnings ? settingWarnings.checked : true,
  });
};
[settingTheme, settingFontSize, settingFontFamily, settingTabSize, settingEol, settingWrap, settingWarnings].forEach((el) =>
  el?.addEventListener("change", syncSettingsFromUI),
);

const warningsArea = document.getElementById("warnings-area");
const warningsBadge = document.getElementById("warnings-badge");
let warnTimer: number | null = null;
function refreshWarnings(): void {
  if (!warningsArea || !warningsBadge) return;
  if (!currentSettings.warningsEnabled) {
    warningsArea.classList.add("d-none");
    warningsBadge.classList.add("d-none");
    return;
  }
  try {
    const stmts = parse(tokenize(editor.value));
    const list = analyzeWarnings(stmts);
    if (list.length === 0) {
      warningsArea.classList.add("d-none");
      warningsBadge.classList.add("d-none");
      return;
    }
    warningsBadge.textContent = `${list.length} warning${list.length === 1 ? "" : "s"}`;
    warningsBadge.classList.remove("d-none");
    warningsArea.classList.remove("d-none");
    const box = document.createElement("div");
    box.className = "alert alert-warning py-2 px-3 small mb-0";
    const ul = document.createElement("ul");
    ul.className = "mb-0 ps-3";
    for (const w of list.slice(0, 8)) {
      const li = document.createElement("li");
      li.textContent = `Line ${w.line}: ${w.message}`;
      ul.appendChild(li);
    }
    box.appendChild(ul);
    warningsArea.replaceChildren(box);
  } catch {
    warningsArea.classList.add("d-none");
    warningsBadge.classList.add("d-none");
  }
}

// Mobile symbol toolbar
const symbolToolbar = document.getElementById("symbol-toolbar");
if (symbolToolbar) {
  const syms = ["[", "]", "{", "}", "(", ")", "<", ">", "#", "@", ";", '"', "`", ":", "=", "+", "-", "*", "/", "_", "Tab"];
  for (const sym of syms) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-outline-secondary symbol-btn";
    b.textContent = sym;
    b.setAttribute("aria-label", sym === "Tab" ? "Insert tab spaces" : `Insert ${sym}`);
    b.addEventListener("click", () => {
      const ins = sym === "Tab" ? " ".repeat(currentSettings.tabSize) : sym;
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = editor.value.slice(0, start) + ins + editor.value.slice(end);
      editor.selectionStart = editor.selectionEnd = start + ins.length;
      editor.dispatchEvent(new Event("input"));
      editor.focus();
    });
    symbolToolbar.appendChild(b);
  }
}

// Find & Replace + Go to line
const findBtn = document.getElementById("find-btn");
const findBar = document.getElementById("find-bar");
const findInput = document.getElementById("find-input") as HTMLInputElement | null;
const replaceInput = document.getElementById("replace-input") as HTMLInputElement | null;
const findNextBtn = document.getElementById("find-next-btn");
const replaceOneBtn = document.getElementById("replace-one-btn");
const replaceAllBtn = document.getElementById("replace-all-btn");
const gotoLineInput = document.getElementById("goto-line-input") as HTMLInputElement | null;
const gotoLineBtn = document.getElementById("goto-line-btn");
const findCloseBtn = document.getElementById("find-close-btn");

const openFindBar = (focusReplace = false): void => {
  findBar?.classList.remove("d-none");
  if (focusReplace) replaceInput?.focus();
  else findInput?.focus();
};
findBtn?.addEventListener("click", () => openFindBar(false));
findCloseBtn?.addEventListener("click", () => findBar?.classList.add("d-none"));
findNextBtn?.addEventListener("click", () => {
  const needle = findInput?.value ?? "";
  if (!needle) return;
  let idx = editor.value.indexOf(needle, editor.selectionEnd);
  if (idx === -1) idx = editor.value.indexOf(needle, 0);
  if (idx >= 0) {
    editor.focus();
    editor.setSelectionRange(idx, idx + needle.length);
  }
});
replaceOneBtn?.addEventListener("click", () => {
  const needle = findInput?.value ?? "";
  if (!needle) return;
  const rep = replaceInput?.value ?? "";
  const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
  if (sel === needle) {
    const start = editor.selectionStart;
    editor.value = editor.value.slice(0, start) + rep + editor.value.slice(editor.selectionEnd);
    editor.setSelectionRange(start, start + rep.length);
    editor.dispatchEvent(new Event("input"));
  } else {
    findNextBtn?.click();
  }
});
replaceAllBtn?.addEventListener("click", () => {
  const needle = findInput?.value ?? "";
  if (!needle) return;
  const rep = replaceInput?.value ?? "";
  editor.value = editor.value.split(needle).join(rep);
  editor.dispatchEvent(new Event("input"));
});
gotoLineBtn?.addEventListener("click", () => {
  const ln = Math.max(1, Number(gotoLineInput?.value ?? 1) || 1);
  const lines = editor.value.split("\n");
  let offset = 0;
  for (let i = 0; i < Math.min(ln - 1, lines.length - 1); i++) offset += lines[i].length + 1;
  editor.focus();
  editor.setSelectionRange(offset, offset);
});

// Autocomplete & hover tooltip
const acPopup = document.getElementById("autocomplete-popup");
const hoverTooltip = document.getElementById("hover-tooltip");

function hideAutocomplete(): void {
  acPopup?.classList.add("d-none");
}

function applyAutocompleteItem(item: AutocompleteItem): void {
  const cursor = editor.selectionStart;
  let start = cursor;
  while (start > 0 && /[A-Za-z0-9]/.test(editor.value[start - 1])) start--;
  let updated = editor.value.slice(0, start) + item.insertText + editor.value.slice(cursor);
  let nextCursor = start + item.insertText.length;
  if (item.group && !new RegExp(`^use\\s+.*\\b(${item.group}|all)\\b`, "m").test(updated)) {
    if (window.confirm(`'${item.label}' needs 'use ${item.group}' at the top of your program. Add it now?`)) {
      const header = `use ${item.group}\n`;
      updated = header + updated;
      nextCursor += header.length;
    }
  }
  editor.value = updated;
  editor.setSelectionRange(nextCursor, nextCursor);
  hideAutocomplete();
  editor.dispatchEvent(new Event("input"));
  editor.focus();
}

function updateAutocomplete(): void {
  if (!acPopup || editor.value.length > 150_000) { hideAutocomplete(); return; }
  const items = getAutocompleteSuggestions(editor.value, editor.selectionStart);
  if (items.length === 0) { hideAutocomplete(); return; }
  const frag = document.createDocumentFragment();
  items.forEach((it, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = idx === 0 ? "autocomplete-item active" : "autocomplete-item";
    const left = document.createElement("span");
    left.textContent = it.label;
    const right = document.createElement("span");
    right.className = "opacity-75 small";
    right.textContent = it.group ? `use ${it.group}` : it.kind;
    b.append(left, right);
    b.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      applyAutocompleteItem(it);
    });
    frag.appendChild(b);
  });
  acPopup.replaceChildren(frag);
  acPopup.classList.remove("d-none");
}

function updateHoverTip(): void {
  if (!hoverTooltip || editor.value.length > 150_000) return;
  const info = getHoverInfo(editor.value, editor.selectionStart);
  if (!info) { hoverTooltip.classList.add("d-none"); return; }
  hoverTooltip.textContent = `${info.title}: ${info.description}`;
  hoverTooltip.classList.remove("d-none");
}

editor.addEventListener("keydown", (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && !event.shiftKey) {
    event.preventDefault();
    openFindBar(false);
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
    event.preventDefault();
    openFindBar(true);
    return;
  }
  if (event.key === "Escape") {
    hideAutocomplete();
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const indent = " ".repeat(currentSettings.tabSize);
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (start !== end) {
      const sel = editor.value.slice(start, end);
      const next = event.shiftKey
        ? sel.split("\n").map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.replace(/^ {1,2}/, ""))).join("\n")
        : sel.split("\n").map((l) => indent + l).join("\n");
      editor.value = editor.value.slice(0, start) + next + editor.value.slice(end);
      editor.setSelectionRange(start, start + next.length);
    } else {
      editor.value = editor.value.slice(0, start) + indent + editor.value.slice(end);
      editor.setSelectionRange(start + indent.length, start + indent.length);
    }
    editor.dispatchEvent(new Event("input"));
    return;
  }
  if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    const res = handleSmartIndentEnter(editor.value, editor.selectionStart, currentSettings.tabSize);
    editor.value = res.text;
    editor.setSelectionRange(res.cursor, res.cursor);
    hideAutocomplete();
    editor.dispatchEvent(new Event("input"));
    return;
  }
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const closers = new Set([")", "]", "}", '"', "'", "`"]);
  if (start === end && closers.has(event.key) && editor.value[start] === event.key) {
    event.preventDefault();
    editor.setSelectionRange(start + 1, start + 1);
    return;
  }
  if (Object.prototype.hasOwnProperty.call(AUTO_CLOSE_PAIRS, event.key) && !event.ctrlKey && !event.metaKey) {
    const close = AUTO_CLOSE_PAIRS[event.key];
    event.preventDefault();
    const sel = editor.value.slice(start, end);
    editor.value = editor.value.slice(0, start) + event.key + sel + close + editor.value.slice(end);
    editor.setSelectionRange(start + 1, end + 1);
    editor.dispatchEvent(new Event("input"));
    return;
  }
});

editor.addEventListener("input", () => {
  // Auto-close <-- comment
  const pos = editor.selectionStart;
  if (editor.value.slice(pos - 3, pos) === "<--" && editor.value.slice(pos, pos + 3) !== "-->") {
    editor.value = editor.value.slice(0, pos) + "  -->" + editor.value.slice(pos);
    editor.setSelectionRange(pos + 1, pos + 1);
  }
  updateAutocomplete();
  updateHoverTip();
  if (warnTimer !== null) window.clearTimeout(warnTimer);
  warnTimer = window.setTimeout(refreshWarnings, 350);
});
editor.addEventListener("keyup", updateHoverTip);
editor.addEventListener("click", () => { updateHoverTip(); hideAutocomplete(); });
editor.addEventListener("blur", () => window.setTimeout(hideAutocomplete, 150));

// Project export / import (.json bundle)
const exportProjBtn = document.getElementById("export-project-btn");
const importProjBtn = document.getElementById("import-project-btn");
const importProjInput = document.getElementById("import-project-input") as HTMLInputElement | null;

exportProjBtn?.addEventListener("click", () => {
  const includeSaved = window.confirm("Include browser saved data (use storage) in this project bundle?");
  const savedData: Record<string, string> = {};
  if (includeSaved) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(ARIOS_DATA_PREFIX)) savedData[k.slice(ARIOS_DATA_PREFIX.length)] = localStorage.getItem(k) ?? "";
    }
  }
  const bundle = {
    format: "arios-project-v20",
    version: "20.0.0",
    fileName: fileNameInput.value || "program.ars",
    code: editor.value,
    settings: currentSettings,
    savedData,
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(fileNameInput.value || "program").replace(/\.ars$/i, "")}.arios.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

importProjBtn?.addEventListener("click", () => importProjInput?.click());
importProjInput?.addEventListener("change", () => {
  const f = importProjInput.files?.[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result)) as { code?: string; fileName?: string; settings?: EditorSettings; savedData?: Record<string, string> };
      if (typeof data.code !== "string") throw new Error("Missing 'code' in project bundle.");
      editor.value = data.code;
      if (data.fileName) fileNameInput.value = data.fileName;
      if (data.settings) applyEditorSettings(data.settings);
      if (data.savedData) {
        for (const [k, v] of Object.entries(data.savedData)) localStorage.setItem(ARIOS_DATA_PREFIX + k, v);
        renderSavedDataViewer();
      }
      editor.dispatchEvent(new Event("input"));
      showFileNotice("Project loaded. Review the code before clicking Run.");
    } catch (err) {
      showFileNotice(`Could not load project file: ${err instanceof Error ? err.message : "invalid JSON"}`);
    }
    importProjInput.value = "";
  };
  reader.readAsText(f);
});

// Welcome Tour (4 steps, skippable)
const TOUR_STEPS = [
  { title: "1. The Code Editor", body: "Write Arios code here. It highlights syntax, auto-closes brackets, shows warnings, and stays fast even on huge programs." },
  { title: "2. Run & Step", body: "Click Run (or press Ctrl+Enter) to run safely in a background worker. Use Step to pause line-by-line, or Stop anytime." },
  { title: "3. Output & Media", body: "Text output, input prompts, charts, canvas drawings, sound controls, and interactive forms appear in the Output panel." },
  { title: "4. Help Bot & Docs", body: "Stuck? Open Help Bot to search keywords in plain English, or visit the Help menu for Getting Started, Cheat Sheet, Gallery, and Known Limits." },
];
let tourIdx = 0;
const tourModalEl = document.getElementById("tour-modal");
const tourStepBadge = document.getElementById("tour-step-badge");
const tourStepTitle = document.getElementById("tour-step-title");
const tourStepBody = document.getElementById("tour-step-body");
const tourNextBtn = document.getElementById("tour-next-btn");
const tourModal = tourModalEl ? new Modal(tourModalEl) : null;

const showTourStep = (): void => {
  const st = TOUR_STEPS[tourIdx];
  if (!st || !tourStepBadge || !tourStepTitle || !tourStepBody || !tourNextBtn) return;
  tourStepBadge.textContent = `Step ${tourIdx + 1} of ${TOUR_STEPS.length}`;
  tourStepTitle.textContent = st.title;
  tourStepBody.textContent = st.body;
  tourNextBtn.textContent = tourIdx === TOUR_STEPS.length - 1 ? "Finish" : "Next";
};
tourNextBtn?.addEventListener("click", () => {
  if (tourIdx < TOUR_STEPS.length - 1) { tourIdx++; showTourStep(); }
  else { localStorage.setItem(TOUR_DONE_KEY, "1"); tourModal?.hide(); }
});
document.getElementById("tour-skip-btn")?.addEventListener("click", () => localStorage.setItem(TOUR_DONE_KEY, "1"));
document.getElementById("open-tour-btn")?.addEventListener("click", () => { tourIdx = 0; showTourStep(); tourModal?.show(); });

// What's New modal + Help menu buttons
const whatsNewEl = document.getElementById("whatsnew-modal");
const whatsNewModal = whatsNewEl ? new Modal(whatsNewEl) : null;
document.getElementById("open-whatsnew-btn")?.addEventListener("click", () => whatsNewModal?.show());
document.getElementById("report-bug-btn")?.addEventListener("click", () => void copyBugReport("Manual report"));
document.getElementById("about-btn")?.addEventListener("click", () =>
  window.alert("Arios (.ars) v20.0.0\nA friendly browser programming language running offline in a Web Worker.\nNo backend, no dynamic code execution, no tracking."),
);

applyEditorSettings(currentSettings);

// PWA Service Worker + Update Available banner
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then((reg) => {
      const banner = document.getElementById("update-banner");
      const reloadBtn = document.getElementById("reload-update-btn");
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        nw?.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            banner?.classList.remove("d-none");
            reloadBtn?.addEventListener("click", () => {
              nw.postMessage({ type: "SKIP_WAITING" });
              window.location.reload();
            });
          }
        });
      });
    }).catch(() => {
      // Offline / dev server without SW support
    });
  });
}

// Startup
function bootstrapApp(): void {
  const params = new URLSearchParams(window.location.search);
  const isEmbed = params.get("embed") === "1";
  if (isEmbed) {
    document.body.classList.add("embed-mode");
    if (params.get("readonly") === "1") editor.readOnly = true;
    const h = Number(params.get("height"));
    if (h >= 180 && h <= 1200) {
      document.querySelectorAll<HTMLElement>(".editor-wrapper, .output-panel").forEach((el) => {
        el.style.minHeight = `${h}px`;
        el.style.maxHeight = `${h}px`;
      });
    }
  }

  const exampleParam = params.get("example");
  if (exampleParam && Object.prototype.hasOwnProperty.call(EXAMPLES, exampleParam)) {
    loadExample(exampleParam);
    refreshWarnings();
    return;
  }

  const hash = window.location.hash || "";
  sharedNotice.classList.add("d-none");

  if (hash.startsWith("#z=") || hash.startsWith("#code=")) {
    try {
      const sharedCode = hash.startsWith("#z=")
        ? decodeCompressedFromUrl(hash.slice(3))
        : decodeCodeFromUrl(hash.slice(6));
      editor.value = sharedCode;
      hasUnsavedChanges = true;
      lastDownloadedOrOpenedCode = "";
      sharedNotice.classList.remove("d-none");
      updateLineNumbers();
      renderHighlightedCode(editor.value, highlightLayer);
      renderStatusIdle();
      refreshWarnings();
      return;
    } catch {
      renderError({
        stage: "Runtime",
        line: 1,
        message: "Could not decode shared code from URL link.",
        sourceLine: "",
      });
    }
  }

  const saved = loadSavedCode();
  if (hash.startsWith("#try=")) {
    try {
      const tutorialCode = decodeCodeFromUrl(hash.slice(5));
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch {
        // Ignore if restricted
      }
      const hasExisting = saved !== null && saved.trim() !== "" && saved !== tutorialCode;
      let loadTutorial = true;
      if (hasExisting) {
        loadTutorial = window.confirm(
          "You already have saved code in the editor.\n\nReplace your saved code with this tutorial example?",
        );
      }
      if (loadTutorial) {
        editor.value = tutorialCode;
        hasUnsavedChanges = false;
        lastDownloadedOrOpenedCode = tutorialCode;
        saveCode();
        updateLineNumbers();
        renderHighlightedCode(editor.value, highlightLayer);
        renderStatusIdle();
        showFileNotice("Tutorial example loaded. Click Run to try it!");
        refreshWarnings();
        return;
      }
    } catch {
      renderError({
        stage: "Runtime",
        line: 1,
        message: "Could not load tutorial example from link.",
        sourceLine: "",
      });
    }
  }

  if (saved !== null && saved.trim() !== "") {
    editor.value = saved;
    hasUnsavedChanges = false;
    lastDownloadedOrOpenedCode = saved;
    updateLineNumbers();
    renderHighlightedCode(editor.value, highlightLayer);
    renderStatusIdle();
  } else {
    loadExample("v20BackticksDemo");
    if (!isEmbed) startExecution(false);
  }
  refreshWarnings();

  if (!isEmbed) {
    if (!localStorage.getItem(TOUR_DONE_KEY)) {
      tourIdx = 0;
      showTourStep();
      tourModal?.show();
    } else if (!localStorage.getItem(WHATSNEW_KEY)) {
      localStorage.setItem(WHATSNEW_KEY, "1");
      whatsNewModal?.show();
    }
  }
}

bootstrapApp();
