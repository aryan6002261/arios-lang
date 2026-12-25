import { canUseCompiledEngine, tryCompileProgram } from "./compiler.js";
import {
  applyBinaryOp,
  applySetOp,
  applySlice,
  BOOL_MODE,
  callSimpleBuiltin,
  cloneValue,
  comparePair,
  computeGcd,
  computeLcm,
  convertInputToBool,
  convertToBool,
  convertToFloat,
  convertToInt,
  convertToStr,
  deepCopyValue,
  formatAsTable,
  formatDisplayValue,
  formatRuntimeValue,
  hashableKey,
  isNumeric,
  isPrimeInt,
  makeDict,
  makeSet,
  matchesDeclaredType,
  REMOVED_BUILTINS,
  resolveIndex,
  resolveInsertIndex,
  sortListInPlace,
  typeNameOf,
  valuesEqual,
} from "./builtins.js";
import {
  binarySearch1Based,
  countCoinWays,
  createDeque,
  createGraph,
  createHeap,
  createLinkedList,
  createQueue,
  createStack,
  createTree,
  createTrie,
  createUnionFind,
  dequePopBack,
  dequePopFront,
  dequePushBack,
  dequePushFront,
  dsaClear,
  dsaLength,
  editDistance,
  formatDsaValue,
  graphBfsOrder,
  graphConnectedParts,
  graphConnect,
  graphDfsOrder,
  graphDisconnect,
  graphHasCycle,
  graphMst,
  graphShortestPath,
  graphTopoOrder,
  heapPop,
  heapPush,
  linkedListAdd,
  linkedListHasLoop,
  linkedListMiddle,
  linkedListRemoveAt,
  linkedListReverse,
  linkedListToArray,
  longestCommonSubsequence,
  longestIncreasingRun,
  maxSubarraySum,
  queueDequeue,
  queueEnqueue,
  queueToArray,
  dequeToArray,
  treeAdd,
  treeHeight,
  treeRemove,
  treeSearch,
  treeTraversal,
  trieAdd,
  trieFindNode,
  trieWordsWithPrefix,
  ufFind,
  ufJoin,
  type DsaData,
} from "./dsaUtils.js";
import { LanguageError, StoppedError } from "./errors.js";
import { tokenize } from "./lexer.js";
import {
  buildSafeRegex,
  combinations,
  exactFactorial,
  formatDatePattern,
  matrixDeterminant,
  matrixInverse,
  matrixMultiply,
  nthFibonacciBig,
  parseDateStr,
  permutations,
  primeFactorsList,
  sievePrimes,
  subsets,
} from "./mathTextUtils.js";
import {
  BUILTIN_EXTENDABLE_MAP,
  classHasTrait,
  didYouMean,
  findSharedFieldOwner,
  findSharedMethod,
  formatObjectDefault,
  isSubclassOf,
  NON_EXTENDABLE_BUILTINS,
  resolveHook,
  type BoundMethodData,
  type ClassDef,
  type ClassMemberAst,
  type FieldDef,
  type HookMap,
  type MethodDef,
  type MustHaveDef,
  type ObjectData,
  type ResolvedMethod,
  type TraitDef,
} from "./oopUtils.js";
import { parse } from "./parser.js";
import {
  computeAggregate,
  describeTable,
  formatTableText,
  getSampleDataset,
  getTableColIndex,
  makeTableValue,
  parseCsvToTable,
  rowToDict,
  tableFromDictList,
  tableToCsv,
} from "./tableUtils.js";
import type {
  CallArg,
  ChartPayload,
  ConvertKind,
  DeclaredType,
  DestructureTarget,
  DictEntry,
  EvaluateResult,
  ExprNode,
  FlowSignal,
  FuncDefNode,
  FunctionParamSpec,
  FunctionSnapshot,
  FunctionValueData,
  GeneratorState,
  MutationTargetNode,
  PatternNode,
  ProfileLineStat,
  RunOptions,
  RunResult,
  RuntimeValue,
  Scope,
  StmtNode,
  TableData,
  TestCaseReport,
  TimerState,
  VariableCell,
  VariableSnapshot,
} from "./types.js";

export const MAX_CALL_DEPTH = 200;
export const MAX_OUTPUT_LINES = 10000;
export const START_ADDRESS = 1000;
const YIELD_EVERY_STEPS = 2000;

function cellToRuntimeValue(cell: VariableCell): RuntimeValue {
  if (cell.type === "nothing") return { type: "nothing", value: null, displayValue: "nothing" };
  if (cell.type === "function") return { type: "function", value: cell.value as FunctionValueData, displayValue: cell.displayValue };
  if (cell.type === "generator") return { type: "generator", value: cell.value as GeneratorState, displayValue: cell.displayValue };
  if (cell.type === "timer") return { type: "timer", value: cell.value as TimerState, displayValue: cell.displayValue };
  if (cell.type === "int") return { type: "int", value: cell.value as number, big: cell.big, displayValue: cell.displayValue };
  if (cell.type === "float") return { type: "float", value: cell.value as number, displayValue: cell.displayValue };
  if (cell.type === "str") return { type: "str", value: cell.value as string, displayValue: cell.displayValue };
  if (cell.type === "bool") return { type: "bool", value: cell.value as boolean, displayValue: cell.displayValue };
  if (cell.type === "set") {
    return {
      type: "set",
      value: cell.value as RuntimeValue[],
      keys: cell.keys ?? new Set<string>(),
      displayValue: formatRuntimeValue(cell),
    };
  }
  if (cell.type === "dict") {
    return { type: "dict", value: cell.value as DictEntry[], displayValue: formatRuntimeValue(cell) };
  }
  if (cell.type === "table") {
    return { type: "table", value: cell.value as TableData, displayValue: formatTableText(cell.value as TableData) };
  }
  if (cell.type === "dsa") {
    return { type: "dsa", value: cell.value as DsaData, displayValue: formatDsaValue(cell.value as DsaData) };
  }
  if (cell.type === "object") {
    const obj = cell.value as ObjectData;
    return { type: "object", value: obj, displayValue: formatRuntimeValue(cell) };
  }
  if (cell.type === "class") {
    const cls = cell.value as ClassDef;
    return { type: "class", value: cls, displayValue: `<class ${cls.name}>` };
  }
  if (cell.type === "trait") {
    const tr = cell.value as TraitDef;
    return { type: "trait", value: tr, displayValue: `<trait ${tr.name}>` };
  }
  if (cell.type === "boundMethod") {
    const bm = cell.value as BoundMethodData;
    return { type: "boundMethod", value: bm, displayValue: `<method ${bm.obj.classDef.name}.${bm.resolved.def.name}>` };
  }
  return { type: "list", value: cell.value as RuntimeValue[], displayValue: formatRuntimeValue(cell) };
}

function unwrapDsa(val: RuntimeValue): DsaData | null {
  if (val.type === "dsa") return val.value;
  if (val.type === "object" && val.value.builtinBase) return val.value.builtinBase;
  return null;
}

function objectToPublicDict(obj: ObjectData, line: number): Extract<RuntimeValue, { type: "dict" }> {
  const pairs: Array<{ key: RuntimeValue; value: RuntimeValue }> = [];
  for (const fname of obj.classDef.resolvedFieldOrder) {
    const def = obj.classDef.resolvedFields.get(fname);
    if (def?.hidden) continue;
    const v = obj.fields.get(fname);
    if (!v) continue;
    pairs.push({ key: { type: "str", value: fname, displayValue: fname }, value: cloneValue(v) });
  }
  return makeDict(pairs, line);
}

function lookupVariable(scope: Scope, name: string): VariableCell | null {
  let current: Scope | null = scope;
  while (current) {
    const found = current.vars.get(name);
    if (found) return found;
    current = current.parent;
  }
  return null;
}

function convertByKind(val: RuntimeValue, kind: ConvertKind, line: number, fromInput: boolean): RuntimeValue {
  if (kind === "integer") return convertToInt(val, line);
  if (kind === "decimal") return convertToFloat(val, line);
  if (kind === "text") return convertToStr(val);
  return fromInput ? convertInputToBool(val, line) : convertToBool(val);
}

export async function evaluateAsync(statements: StmtNode[], options: RunOptions = {}): Promise<EvaluateResult> {
  const onOutput = typeof options.onOutput === "function" ? options.onOutput : () => {};
  const onOutputInline = typeof options.onOutputInline === "function" ? options.onOutputInline : null;
  const onClearOutput = typeof options.onClearOutput === "function" ? options.onClearOutput : () => {};
  const onInput = typeof options.onInput === "function" ? options.onInput : async () => "";
  const onStep = typeof options.onStep === "function" ? options.onStep : null;
  const onLoadImport = typeof options.onLoadImport === "function" ? options.onLoadImport : null;
  const onConfirmImportUrl = typeof options.onConfirmImportUrl === "function" ? options.onConfirmImportUrl : null;
  const onPickCsv = typeof options.onPickCsv === "function" ? options.onPickCsv : null;
  const onLoadCsvUrl = typeof options.onLoadCsvUrl === "function" ? options.onLoadCsvUrl : null;
  const onSaveCsv = typeof options.onSaveCsv === "function" ? options.onSaveCsv : null;
  const onShowChart = typeof options.onShowChart === "function" ? options.onShowChart : null;
  const onStorageSave = typeof options.onStorageSave === "function" ? options.onStorageSave : null;
  const onStorageLoad = typeof options.onStorageLoad === "function" ? options.onStorageLoad : null;
  const onStorageDelete = typeof options.onStorageDelete === "function" ? options.onStorageDelete : null;
  const onStorageList = typeof options.onStorageList === "function" ? options.onStorageList : null;
  const onStorageClearAll = typeof options.onStorageClearAll === "function" ? options.onStorageClearAll : null;
  const onPickTextFile = typeof options.onPickTextFile === "function" ? options.onPickTextFile : null;
  const onWriteTextFile = typeof options.onWriteTextFile === "function" ? options.onWriteTextFile : null;
  const onProfileReport = typeof options.onProfileReport === "function" ? options.onProfileReport : null;
  const onTestReport = typeof options.onTestReport === "function" ? options.onTestReport : null;
  const onCanvasCommand = typeof options.onCanvasCommand === "function" ? options.onCanvasCommand : null;
  const onSoundCommand = typeof options.onSoundCommand === "function" ? options.onSoundCommand : null;
  const onFormAdd = typeof options.onFormAdd === "function" ? options.onFormAdd : null;
  const onFormClear = typeof options.onFormClear === "function" ? options.onFormClear : null;
  const onWaitFormEvent = typeof options.onWaitFormEvent === "function" ? options.onWaitFormEvent : null;
  const formHandlers = new Map<number, StmtNode[]>();
  let nextFormHandlerId = 1;
  let exitRequested = false;
  const VALID_NOTE_RE = /^[A-Ga-g][#b]?-?\d$/;
  const breakpointSet = new Set<number>(options.breakpoints ?? []);
  const callStack: string[] = [];
  let profileDepth = options.enableProfiling ? 1 : 0;
  const profileMap = new Map<number, { hits: number; timeMs: number }>();
  const registeredTests: Array<{ name: string; body: StmtNode[]; line: number }> = [];
  let setupBody: StmtNode[] | null = null;
  const testReports: TestCaseReport[] = [];
  const shouldStop = typeof options.shouldStop === "function" ? options.shouldStop : () => false;
  const yieldToUI = Boolean(options.yieldToUI);
  const practiceMode = Boolean(options.practiceMode);
  const fnMemoCache = new Map<string, Map<string, RuntimeValue>>();
  const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;

  const classRegistry = new Map<string, ClassDef>();
  const traitRegistry = new Map<string, TraitDef>();
  const activeObjectStack: Array<{ obj: ObjectData | null; cls: ClassDef | null; parentCreatedCalled: boolean }> = [];
  let currentSourceFile: string | undefined = undefined;

  function serializeForStorage(val: RuntimeValue): string {
    const enc = (v: RuntimeValue, seen = new Set<object>()): unknown => {
      if (v.type === "nothing") return { $t: "nothing" };
      if (v.type === "int") return v.big !== undefined ? { $t: "bigint", v: v.big.toString() } : v.value;
      if (v.type === "float") return { $t: "float", v: v.value };
      if (v.type === "bool") return { $t: "bool", v: v.value };
      if (v.type === "str") return v.value;
      if (v.type === "function" || v.type === "boundMethod" || v.type === "generator" || v.type === "timer") {
        throw new LanguageError(`Cannot save a '${typeNameOf(v)}' value to browser storage.`, 1, "Evaluator", "type");
      }
      if (v.type === "list") return v.value.map((x) => enc(x, seen));
      if (v.type === "set") return { $t: "set", v: v.value.map((x) => enc(x, seen)) };
      if (v.type === "dict") return { $t: "dict", v: v.value.map((e) => [enc(e.key, seen), enc(e.value, seen)]) };
      if (v.type === "table") return { $t: "table", cols: v.value.columns, rows: v.value.rows.map((r) => r.map((x) => enc(x, seen))) };
      if (v.type === "object") {
        if (seen.has(v.value)) throw new LanguageError(`Cannot save circular object '${v.value.classDef.name}' to storage.`, 1, "Evaluator");
        seen.add(v.value);
        const fobj: Record<string, unknown> = {};
        for (const [fn, fv] of v.value.fields.entries()) {
          fobj[fn] = enc(fv, seen);
        }
        seen.delete(v.value);
        return { $t: "object", cls: v.value.classDef.name, fields: fobj };
      }
      return formatRuntimeValue(v, false);
    };
    return JSON.stringify(enc(val));
  }

  function deserializeFromStorage(jsonText: string, line: number): RuntimeValue {
    const dec = (x: unknown): RuntimeValue => {
      if (x === null || x === undefined) return { type: "nothing", value: null, displayValue: "nothing" };
      if (typeof x === "number") return { type: Number.isInteger(x) ? "int" : "float", value: x, displayValue: String(x) };
      if (typeof x === "string") return { type: "str", value: x, displayValue: x };
      if (Array.isArray(x)) {
        const items = x.map(dec);
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }
      if (typeof x === "object") {
        const rec = x as Record<string, unknown>;
        if (rec.$t === "nothing") return { type: "nothing", value: null, displayValue: "nothing" };
        if (rec.$t === "bigint") {
          const b = BigInt(String(rec.v));
          return { type: "int", value: Number(b), big: b, displayValue: b.toString() };
        }
        if (rec.$t === "float") return { type: "float", value: Number(rec.v), displayValue: formatDisplayValue("float", Number(rec.v)) };
        if (rec.$t === "bool") return BOOL_MODE.make(Boolean(rec.v));
        if (rec.$t === "set") return makeSet((rec.v as unknown[]).map(dec), line);
        if (rec.$t === "dict") {
          const pairs = (rec.v as unknown[][]).map(([k, v]) => ({ key: dec(k), value: dec(v) }));
          return makeDict(pairs, line);
        }
        if (rec.$t === "table") {
          const tbl: TableData = { columns: rec.cols as string[], rows: (rec.rows as unknown[][]).map((r) => r.map(dec)) };
          return makeTableValue(tbl);
        }
        if (rec.$t === "object") {
          const clsName = String(rec.cls);
          const cls = classRegistry.get(clsName);
          if (!cls) {
            throw new LanguageError(`Cannot load saved '${clsName}' object: class '${clsName}' is not defined.`, line, "Evaluator", "notFound");
          }
          const fMap = new Map<string, RuntimeValue>();
          const rawFields = (rec.fields ?? {}) as Record<string, unknown>;
          for (const fname of cls.resolvedFieldOrder) {
            if (Object.prototype.hasOwnProperty.call(rawFields, fname)) {
              fMap.set(fname, dec(rawFields[fname]));
            } else {
              fMap.set(fname, { type: "nothing", value: null, displayValue: "nothing" });
            }
          }
          const obj: ObjectData = { classDef: cls, fields: fMap };
          if (cls.builtinParent) {
            obj.builtinBase = makeBuiltinDsa(cls.builtinParent, 10);
          }
          return { type: "object", value: obj, displayValue: formatObjectDefault(obj, (v, ic, s) => formatRuntimeValue(v, ic, s)) };
        }
      }
      return { type: "str", value: String(x), displayValue: String(x) };
    };
    return dec(JSON.parse(jsonText));
  }

  function getProfileStats(): ProfileLineStat[] {
    return Array.from(profileMap.entries())
      .map(([ln, st]) => ({ line: ln, hits: st.hits, timeMs: Math.round(st.timeMs * 1000) / 1000 }))
      .sort((a, b) => b.timeMs - a.timeMs || b.hits - a.hits);
  }

  async function runRegisteredTests(filterName: string | null): Promise<void> {
    const selected = filterName
      ? registeredTests.filter((t) => t.name.includes(filterName))
      : registeredTests;
    for (const tc of selected) {
      if (shouldStop()) throw new StoppedError();
      const testScope: Scope = { vars: new Map(), parent: globalScopeObj };
      try {
        if (setupBody) await execBlock(setupBody, testScope, false);
        await execBlock(tc.body, testScope, false);
        testReports.push({ name: tc.name, ok: true });
        emitOutput(`PASS: ${tc.name}`, tc.line);
      } catch (err) {
        if (err instanceof StoppedError) throw err;
        const line = err instanceof LanguageError ? err.line : tc.line;
        const msg = err instanceof Error ? err.message : String(err);
        testReports.push({ name: tc.name, ok: false, line, message: msg });
        emitOutput(`FAIL: ${tc.name} (line ${line}) — ${msg}`, line);
      }
    }
    const passed = testReports.filter((r) => r.ok).length;
    const failed = testReports.length - passed;
    emitOutput(`Tests: ${passed} passed, ${failed} failed (${testReports.length} total)`, 1);
    if (onTestReport) onTestReport([...testReports]);
  }

  function requireNotPracticeMode(solverName: string, line: number): void {
    if (practiceMode) {
      throw new LanguageError(
        `'${solverName}' is disabled because Practice Mode is on. Turn off Practice Mode to use solver keywords.`,
        line,
        "Evaluator",
        "practiceMode",
      );
    }
  }

  let stepCounter = 0;
  async function tick(): Promise<void> {
    if (shouldStop()) throw new StoppedError();
    stepCounter++;
    if (yieldToUI && stepCounter % YIELD_EVERY_STEPS === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (shouldStop()) throw new StoppedError();
    }
  }

  let nextAddress = START_ADDRESS;
  const memory = new Map<number, VariableCell>();
  const globalScopeObj: Scope = { vars: new Map(), parent: null };
  const functions = new Map<string, FuncDefNode>();
  const outputLines: string[] = [];
  const loadedImports = new Set<string>();
  const importStack: string[] = [];
  let callDepth = 0;
  let tryDepth = 0;
  let inInputUntil = false;
  const errorStack: Array<{ message: string; kind: string }> = [];
  const activeTimers = new Set<TimerState>();
  const activeTimerPromises: Promise<void>[] = [];
  const generatorYieldStack: Array<(val: RuntimeValue) => Promise<void>> = [];
  let nextGenId = 1;
  let nextTimerId = 1;
  let lineOpen = false;
  let emittedCount = 0;

  function emitOutput(lineText: string, line: number, newline = true): void {
    if (emittedCount >= MAX_OUTPUT_LINES) {
      throw new LanguageError(`Output limit reached (stopped at ${MAX_OUTPUT_LINES} lines).`, line || 1, "Evaluator");
    }
    emittedCount++;
    const appendToLast = lineOpen && outputLines.length > 0;
    if (appendToLast) {
      outputLines[outputLines.length - 1] += lineText;
    } else {
      outputLines.push(lineText);
    }
    lineOpen = !newline;
    if (onOutputInline) onOutputInline(lineText, newline, appendToLast);
    else if (newline || !appendToLast) onOutput(appendToLast ? outputLines[outputLines.length - 1] : lineText);
  }

  function clearAllOutput(): void {
    outputLines.length = 0;
    lineOpen = false;
    onClearOutput();
  }

  function snapshotGlobals(): VariableSnapshot[] {
    return Array.from(globalScopeObj.vars.values()).map((cell) => {
      const isContainer =
        cell.type === "list" ||
        cell.type === "set" ||
        cell.type === "dict" ||
        cell.type === "table" ||
        cell.type === "dsa" ||
        cell.type === "object" ||
        cell.type === "class" ||
        cell.type === "trait" ||
        cell.type === "boundMethod" ||
        cell.type === "function" ||
        cell.type === "generator" ||
        cell.type === "timer";
      let fields: Array<{ name: string; value: string }> | undefined;
      if (cell.type === "object") {
        const obj = cell.value as ObjectData;
        fields = [];
        for (const fname of obj.classDef.resolvedFieldOrder) {
          const def = obj.classDef.resolvedFields.get(fname);
          if (def?.hidden) continue;
          const v = obj.fields.get(fname);
          if (v) fields.push({ name: fname, value: formatRuntimeValue(v, true) });
        }
      }
      return {
        name: cell.name,
        address: cell.address,
        type: cell.type,
        value: isContainer ? formatRuntimeValue(cell) : (cell.value as number | string | boolean | null),
        displayValue: formatRuntimeValue(cell),
        fields,
      };
    });
  }

  function snapshotMyObject(): { className: string; fields: Array<{ name: string; value: string }> } | undefined {
    const top = activeObjectStack[activeObjectStack.length - 1];
    if (!top?.obj) return undefined;
    const fields: Array<{ name: string; value: string }> = [];
    for (const fname of top.obj.classDef.resolvedFieldOrder) {
      const v = top.obj.fields.get(fname);
      if (v) fields.push({ name: fname, value: formatRuntimeValue(v, true) });
    }
    return { className: top.obj.classDef.name, fields };
  }

  function snapshotFunctions(): FunctionSnapshot[] {
    return Array.from(functions.values()).map((fn) => ({
      name: fn.name,
      params: fn.params,
      line: fn.line,
    }));
  }

  function writeVariable(
    scope: Scope,
    name: string,
    data: RuntimeValue,
    opts?: { isConstant?: boolean; declaredType?: DeclaredType; line?: number; forceLocal?: boolean },
  ): VariableCell {
    const line = opts?.line ?? 1;
    const targetScope = !opts?.forceLocal && scope.globals?.has(name) ? globalScopeObj : scope;
    const existing = targetScope.vars.get(name);
    if (existing) {
      if (existing.isConstant) {
        throw new LanguageError(`Cannot reassign constant '${name}'.`, line, "Evaluator", "constant");
      }
      if (existing.declaredType && !matchesDeclaredType(data, existing.declaredType)) {
        throw new LanguageError(
          `Cannot assign '${typeNameOf(data)}' to variable '${name}' declared as '${existing.declaredType}'.`,
          line,
          "Evaluator",
          "type",
        );
      }
      existing.value = data.value;
      existing.big = data.type === "int" ? data.big : undefined;
      existing.keys = data.type === "set" ? data.keys : undefined;
      existing.displayValue = formatRuntimeValue(data);
      existing.type = data.type;
      if (opts?.isConstant) existing.isConstant = true;
      if (opts?.declaredType) existing.declaredType = opts.declaredType;
      return existing;
    }
    if (opts?.declaredType && !matchesDeclaredType(data, opts.declaredType)) {
      throw new LanguageError(
        `Cannot assign '${typeNameOf(data)}' to variable '${name}' declared as '${opts.declaredType}'.`,
        line,
        "Evaluator",
        "type",
      );
    }
    const address = nextAddress++;
    const cell: VariableCell = {
      name,
      address,
      value: data.value,
      big: data.type === "int" ? data.big : undefined,
      keys: data.type === "set" ? data.keys : undefined,
      isConstant: opts?.isConstant,
      declaredType: opts?.declaredType,
      displayValue: formatRuntimeValue(data),
      type: data.type,
    };
    targetScope.vars.set(name, cell);
    memory.set(address, cell);
    return cell;
  }

  function resolveLookupScope(scope: Scope, name: string): VariableCell | null {
    if (scope.globals?.has(name)) {
      return globalScopeObj.vars.get(name) ?? null;
    }
    return lookupVariable(scope, name);
  }

  function bindDestructure(target: DestructureTarget, val: RuntimeValue, scope: Scope, line: number): void {
    if (target.kind === "ignore") return;
    if (target.kind === "var" || target.kind === "rest") {
      writeVariable(scope, target.name, cloneValue(val), { line });
      return;
    }
    if (target.kind === "list") {
      if (val.type !== "list") {
        throw new LanguageError(`Cannot unpack '${typeNameOf(val)}' into a list pattern (expected list).`, line, "Evaluator", "type");
      }
      const restIdx = target.items.findIndex((it) => it.kind === "rest");
      if (restIdx === -1) {
        if (val.value.length !== target.items.length) {
          throw new LanguageError(
            `Destructuring mismatch: expected ${target.items.length} item${target.items.length === 1 ? "" : "s"}, got ${val.value.length}.`,
            line,
            "Evaluator",
          );
        }
        for (let i = 0; i < target.items.length; i++) bindDestructure(target.items[i], val.value[i], scope, line);
      } else {
        if (val.value.length < restIdx) {
          throw new LanguageError(`Destructuring mismatch: expected at least ${restIdx} items, got ${val.value.length}.`, line, "Evaluator");
        }
        for (let i = 0; i < restIdx; i++) bindDestructure(target.items[i], val.value[i], scope, line);
        const restItems = val.value.slice(restIdx).map(cloneValue);
        const restTarget = target.items[restIdx] as { kind: "rest"; name: string };
        writeVariable(scope, restTarget.name, { type: "list", value: restItems, displayValue: formatRuntimeValue({ type: "list", value: restItems }) }, { line });
      }
      return;
    }
    if (target.kind === "dict") {
      if (val.type === "object") {
        for (const keyName of target.keys) {
          const def = val.value.classDef.resolvedFields.get(keyName);
          if (!def) {
            const hint = didYouMean(keyName, val.value.classDef.resolvedFields.keys());
            throw new LanguageError(
              `${val.value.classDef.name} has no field '${keyName}'${hint ? `, did you mean '${hint}'?` : "."}`,
              line,
              "Evaluator",
              "notFound",
            );
          }
          if (def.hidden && !isCallerInsideClass(val.value.classDef.name)) {
            throw new LanguageError(`${keyName} is hidden`, line, "Evaluator", "hidden");
          }
          const fv = val.value.fields.get(keyName) ?? { type: "nothing" as const, value: null, displayValue: "nothing" };
          writeVariable(scope, keyName, cloneValue(fv), { line });
        }
        return;
      }
      if (val.type !== "dict") {
        throw new LanguageError(`Cannot unpack '${typeNameOf(val)}' into '{...}' (expected dictionary or object).`, line, "Evaluator", "type");
      }
      for (const keyName of target.keys) {
        const entry = val.value.find((e) => e.key.type === "str" && e.key.value === keyName);
        if (!entry) {
          throw new LanguageError(`Missing key '${keyName}' while destructuring dictionary.`, line, "Evaluator", "notFound");
        }
        writeVariable(scope, keyName, cloneValue(entry.value), { line });
      }
    }
  }

  async function matchPattern(pat: PatternNode, val: RuntimeValue, outerScope: Scope, boundScope: Scope, line: number): Promise<boolean> {
    if (pat.kind === "ignore") return true;
    if (pat.kind === "value") {
      return valuesEqual(val, await evalExpr(pat.expr, outerScope));
    }
    if (pat.kind === "type") {
      if (pat.typeName === "nothing") return val.type === "nothing";
      if (val.type === "object" && classHasTrait(val.value.classDef, pat.typeName)) return true;
      return matchesDeclaredType(val, pat.typeName);
    }
    if (pat.kind === "bind") {
      writeVariable(boundScope, pat.name, cloneValue(val), { line, forceLocal: true });
      if (pat.guard) {
        return evalTruthy(await evalExpr(pat.guard, boundScope), line);
      }
      return true;
    }
    if (pat.kind === "list") {
      if (val.type !== "list") return false;
      if (pat.restName) {
        if (val.value.length < pat.items.length) return false;
        for (let i = 0; i < pat.items.length; i++) {
          if (!(await matchPattern(pat.items[i], val.value[i], outerScope, boundScope, line))) return false;
        }
        const rest = val.value.slice(pat.items.length).map(cloneValue);
        writeVariable(boundScope, pat.restName, { type: "list", value: rest, displayValue: formatRuntimeValue({ type: "list", value: rest }) }, { line, forceLocal: true });
        return true;
      }
      if (val.value.length !== pat.items.length) return false;
      for (let i = 0; i < pat.items.length; i++) {
        if (!(await matchPattern(pat.items[i], val.value[i], outerScope, boundScope, line))) return false;
      }
      return true;
    }
    if (pat.kind === "dict") {
      if (val.type === "object") {
        for (const e of pat.entries) {
          const def = val.value.classDef.resolvedFields.get(e.key);
          if (!def || def.hidden) return false;
          const fv = val.value.fields.get(e.key);
          if (!fv) return false;
          if (!(await matchPattern(e.pattern, fv, outerScope, boundScope, line))) return false;
        }
        return true;
      }
      if (val.type !== "dict") return false;
      for (const e of pat.entries) {
        const found = val.value.find((de) => String(de.key.value) === e.key);
        if (!found) return false;
        if (!(await matchPattern(e.pattern, found.value, outerScope, boundScope, line))) return false;
      }
      return true;
    }
    return false;
  }

  function createGeneratorValue(fnData: FunctionValueData, localScope: Scope): RuntimeValue {
    let closed = false;
    let finished = false;
    let started = false;
    let pendingPullResolve: ((res: { done: true } | { done: false; value: RuntimeValue }) => void) | null = null;
    let pendingPullReject: ((err: unknown) => void) | null = null;
    let pendingResumeResolve: (() => void) | null = null;
    let pendingResumeReject: ((err: unknown) => void) | null = null;

    const genYield = async (val: RuntimeValue): Promise<void> => {
      if (closed || shouldStop()) throw new StoppedError();
      const resolvePull = pendingPullResolve;
      pendingPullResolve = null;
      pendingPullReject = null;
      if (resolvePull) resolvePull({ done: false, value: cloneValue(val) });
      await new Promise<void>((res, rej) => {
        pendingResumeResolve = res;
        pendingResumeReject = rej;
      });
      if (closed || shouldStop()) throw new StoppedError();
    };

    const runBody = async (): Promise<void> => {
      generatorYieldStack.push(genYield);
      callDepth++;
      try {
        await execBlock(fnData.body, localScope, false);
        finished = true;
        const rp = pendingPullResolve;
        pendingPullResolve = null;
        pendingPullReject = null;
        if (rp) rp({ done: true });
      } catch (err) {
        finished = true;
        const rj = pendingPullReject;
        pendingPullResolve = null;
        pendingPullReject = null;
        if (err instanceof StoppedError && closed) return;
        if (rj) rj(err);
      } finally {
        callDepth--;
        generatorYieldStack.pop();
        for (const cell of localScope.vars.values()) memory.delete(cell.address);
      }
    };

    const state: GeneratorState = {
      id: nextGenId++,
      get done() {
        return finished || closed;
      },
      get started() {
        return started;
      },
      async pullNext(): Promise<{ done: true } | { done: false; value: RuntimeValue }> {
        if (shouldStop()) throw new StoppedError();
        if (finished || closed) return { done: true };
        return new Promise<{ done: true } | { done: false; value: RuntimeValue }>((resolve, reject) => {
          pendingPullResolve = resolve;
          pendingPullReject = reject;
          if (!started) {
            started = true;
            void runBody();
          } else if (pendingResumeResolve) {
            const r = pendingResumeResolve;
            pendingResumeResolve = null;
            pendingResumeReject = null;
            r();
          }
        });
      },
      close(): void {
        closed = true;
        if (pendingResumeReject) {
          const rj = pendingResumeReject;
          pendingResumeResolve = null;
          pendingResumeReject = null;
          rj(new StoppedError());
        }
      },
    };
    return { type: "generator", value: state, displayValue: `<generator #${state.id}>` };
  }

  function scheduleTimer(
    kind: "after" | "every",
    seconds: number,
    body: StmtNode[],
    scope: Scope,
    untilNode: ExprNode | null,
    line: number,
  ): RuntimeValue {
    if (seconds < 0) throw new LanguageError(`'${kind} N seconds do ...' requires a non-negative duration.`, line, "Evaluator");
    if (kind === "every" && seconds < 0.05) {
      throw new LanguageError("Minimum interval for 'every' timers is 0.05 seconds.", line, "Evaluator");
    }
    const timer: TimerState = { id: nextTimerId++, kind, cancelled: false };
    activeTimers.add(timer);

    const sleepChunked = async (ms: number): Promise<boolean> => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (timer.cancelled || shouldStop()) return false;
        const step = Math.min(25, deadline - Date.now());
        if (step > 0) await new Promise<void>((r) => setTimeout(r, step));
      }
      return !timer.cancelled && !shouldStop();
    };

    const task = (async (): Promise<void> => {
      try {
        if (kind === "after") {
          const ok = await sleepChunked(seconds * 1000);
          if (!ok) return;
          await execBlock(body, scope, false);
        } else {
          while (!timer.cancelled && !shouldStop()) {
            const ok = await sleepChunked(seconds * 1000);
            if (!ok) break;
            await execBlock(body, scope, false);
            if (untilNode && BOOL_MODE.isTruthy(await evalExpr(untilNode, scope))) break;
          }
        }
      } finally {
        activeTimers.delete(timer);
      }
    })();
    activeTimerPromises.push(task);
    return { type: "timer", value: timer, displayValue: `<timer #${timer.id}>` };
  }

  async function invokeFunctionValue(
    fnVal: Extract<RuntimeValue, { type: "function" }>,
    positionalArgs: RuntimeValue[],
    namedArgs: Map<string, RuntimeValue> | null,
    line: number,
  ): Promise<RuntimeValue> {
    const fn = fnVal.value;
    if (callDepth >= MAX_CALL_DEPTH) {
      throw new LanguageError(
        `Function '${fn.name}' called itself too many times (stopped at depth ${MAX_CALL_DEPTH} to prevent infinite recursion).`,
        line,
        "Evaluator",
      );
    }

    const specs: FunctionParamSpec[] =
      fn.paramSpecs && fn.paramSpecs.length > 0
        ? fn.paramSpecs
        : fn.params.map((p) => ({ name: p }));

    const localScope: Scope = { vars: new Map(), parent: fn.closureScope, globals: new Set() };
    let posIdx = 0;

    for (const spec of specs) {
      if (spec.isRest) {
        const restItems = positionalArgs.slice(posIdx).map(cloneValue);
        posIdx = positionalArgs.length;
        writeVariable(localScope, spec.name, { type: "list", value: restItems, displayValue: formatRuntimeValue({ type: "list", value: restItems }) }, { line, forceLocal: true });
        continue;
      }
      let argVal: RuntimeValue | undefined;
      if (namedArgs && namedArgs.has(spec.name)) {
        argVal = namedArgs.get(spec.name)!;
        namedArgs.delete(spec.name);
      } else if (posIdx < positionalArgs.length) {
        argVal = positionalArgs[posIdx++];
      } else if (spec.defaultExpr) {
        argVal = await evalExpr(spec.defaultExpr, localScope);
      } else {
        const w = specs.length === 1 ? "argument" : "arguments";
        throw new LanguageError(`Function '${fn.name}' expects ${specs.length} ${w} (missing '${spec.name}').`, line, "Evaluator");
      }
      if (spec.name !== "_") writeVariable(localScope, spec.name, argVal, { line, forceLocal: true });
    }

    if (posIdx < positionalArgs.length) {
      const w = specs.length === 1 ? "argument" : "arguments";
      throw new LanguageError(`Function '${fn.name}' expects ${specs.length} ${w}, but got ${positionalArgs.length}.`, line, "Evaluator");
    }
    if (namedArgs && namedArgs.size > 0) {
      const unknown = Array.from(namedArgs.keys())[0];
      throw new LanguageError(`Function '${fn.name}' has no parameter named '${unknown}'.`, line, "Evaluator");
    }

    if (fn.isGenerator) {
      return createGeneratorValue(fn, localScope);
    }

    let cacheKey: string | null = null;
    if (fn.cached) {
      cacheKey = positionalArgs.map((a) => `${a.type}:${formatRuntimeValue(a, true)}`).join("|");
      const bucket = fnMemoCache.get(fn.name);
      if (bucket?.has(cacheKey)) return cloneValue(bucket.get(cacheKey)!);
    }

    callDepth++;
    callStack.push(`${fn.name} (line ${line})`);
    try {
      const signal = await execBlock(fn.body, localScope, false);
      if (signal && signal.kind === "return") {
        if (fn.cached && cacheKey !== null) {
          let bucket = fnMemoCache.get(fn.name);
          if (!bucket) { bucket = new Map(); fnMemoCache.set(fn.name, bucket); }
          bucket.set(cacheKey, cloneValue(signal.value));
        }
        return signal.value;
      }
      if (signal && signal.kind === "goto") {
        throw new LanguageError(`Cannot jump to label '${signal.label}' outside function '${fn.name}'.`, signal.line, "Evaluator");
      }
    } finally {
      callStack.pop();
      callDepth--;
      for (const cell of localScope.vars.values()) memory.delete(cell.address);
    }

    throw new LanguageError(`Function '${fn.name}' ended without returning a value. Every path must hit a 'return'.`, fn.line, "Evaluator");
  }

  async function resolveCallArguments(
    node: Extract<ExprNode, { type: "CALL" }>,
    scope: Scope,
  ): Promise<{ positional: RuntimeValue[]; named: Map<string, RuntimeValue> | null }> {
    const rawArgs: CallArg[] = node.callArgs ?? node.args.map((v) => ({ value: v }));
    const positional: RuntimeValue[] = [];
    let named: Map<string, RuntimeValue> | null = null;
    for (const a of rawArgs) {
      const val = await evalExpr(a.value, scope);
      if (a.spread) {
        if (val.type !== "list" && val.type !== "set") {
          throw new LanguageError(`Spread '...' requires a list or set (got '${typeNameOf(val)}').`, node.line, "Evaluator", "type");
        }
        for (const item of val.value) positional.push(cloneValue(item));
      } else if (a.named) {
        if (!named) named = new Map();
        named.set(a.named, val);
      } else {
        positional.push(val);
      }
    }
    return { positional, named };
  }

  async function writeTargetValue(targetNode: MutationTargetNode, scope: Scope, newVal: RuntimeValue): Promise<void> {
    if (targetNode.type === "VAR_REF") {
      writeVariable(scope, targetNode.name, newVal);
      return;
    }
    const parent = await evalExpr(targetNode.target, scope);
    if (parent.type === "list") {
      const idx = resolveIndex(parent.value.length, await evalExpr(targetNode.index, scope), "list", targetNode.line);
      parent.value[idx] = cloneValue(newVal);
      return;
    }
    if (parent.type === "dict") {
      const keyVal = await evalExpr(targetNode.index, scope);
      const kk = hashableKey(keyVal, "Dictionary keys", targetNode.line);
      const entry = parent.value.find((e) => e.keyKey === kk);
      if (entry) entry.value = cloneValue(newVal);
      else parent.value.push({ keyKey: kk, key: cloneValue(keyVal), value: cloneValue(newVal) });
      return;
    }
    throw new LanguageError("Cannot update an item inside this value.", targetNode.line, "Evaluator");
  }

  function resolveAddressCell(addrVal: RuntimeValue, line: number): VariableCell {
    if (addrVal.type !== "int") {
      throw new LanguageError(`Invalid memory address: expected an integer address (got '${addrVal.type}').`, line, "Evaluator");
    }
    const cell = memory.get(addrVal.value);
    if (!cell) {
      throw new LanguageError(`Invalid memory address ${addrVal.value}: no live variable exists at that address.`, line, "Evaluator");
    }
    return cell;
  }

  async function runGet(
    node: Extract<ExprNode | StmtNode, { type: "GET" }>,
    scope: Scope,
    converter: ((val: RuntimeValue, line: number) => RuntimeValue) | null,
    allowRetry = true,
  ): Promise<RuntimeValue> {
    const activeConverter =
      converter ?? (node.convertAs ? (v: RuntimeValue, ln: number) => convertByKind(v, node.convertAs!, ln, true) : null);
    const shouldRetry = allowRetry && tryDepth === 0 && !inInputUntil;
    while (true) {
      if (shouldStop()) throw new StoppedError();
      const rawText = await onInput({ beforeText: node.beforeText, afterText: node.afterText, varName: node.varName });
      if (shouldStop()) throw new StoppedError();
      const strVal: RuntimeValue = { type: "str", value: String(rawText), displayValue: String(rawText) };
      if (!activeConverter) {
        writeVariable(scope, node.varName, strVal);
        return strVal;
      }
      try {
        const finalVal = activeConverter(strVal, node.line);
        writeVariable(scope, node.varName, finalVal);
        return finalVal;
      } catch (err) {
        if (err instanceof StoppedError) throw err;
        if (!shouldRetry || !(err instanceof LanguageError)) throw err;
        emitOutput(`Invalid input (${err.message}). Please try again.`, node.line);
      }
    }
  }

  async function loadAndRunImport(target: string, line: number, onlyNames?: string[]): Promise<void> {
    const isUrl = /^https:\/\//i.test(target);
    const key = isUrl ? target : `lib:${target.replace(/\.ars$/i, "")}`;

    if (!isUrl) {
      if (target.includes("..") || target.includes("/") || target.includes("\\") || /^http:/i.test(target)) {
        throw new LanguageError(
          `Invalid import target '${target}'. Use a library name from the libraries folder or an https:// link.`,
          line,
          "Evaluator",
        );
      }
    }

    if (importStack.includes(key)) {
      const chain = [...importStack, key].map((k) => k.replace(/^lib:/, "")).join(" -> ");
      throw new LanguageError(`Circular import detected: ${chain}.`, line, "Evaluator");
    }

    if (loadedImports.has(key)) return;

    if (isUrl) {
      if (!target.toLowerCase().endsWith(".ars")) {
        throw new LanguageError(`Remote import '${target}' must link to a .ars file.`, line, "Evaluator");
      }
      if (onConfirmImportUrl) {
        const allowed = await onConfirmImportUrl(target);
        if (!allowed) throw new LanguageError(`Import cancelled by user: ${target}`, line, "Evaluator");
      } else {
        throw new LanguageError(`Cannot load remote link '${target}' without user confirmation.`, line, "Evaluator");
      }
    }

    if (!onLoadImport) throw new LanguageError(`Import loader is unavailable for '${target}'.`, line, "Evaluator");

    let source: string;
    try {
      source = await onLoadImport({ target, isUrl, key });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "could not load file.";
      throw new LanguageError(`Failed to import '${target}': ${detail}`, line, "Evaluator");
    }

    if (typeof source !== "string") {
      throw new LanguageError(`Failed to import '${target}': library did not return text.`, line, "Evaluator");
    }

    importStack.push(key);
    try {
      const libTokens = tokenize(source);
      const libStmts = parse(libTokens);
      const libScope: Scope = { vars: new Map(), parent: globalScopeObj };
      const exportedNames = new Set<string>();
      for (const st of libStmts) {
        if (st.type === "EXPORT_DECL") for (const nm of st.names) exportedNames.add(nm);
      }
      const prevFns = new Set(functions.keys());
      const prevClasses = new Set(classRegistry.keys());
      const prevTraits = new Set(traitRegistry.keys());
      const prevSourceFile = currentSourceFile;
      currentSourceFile = target;
      let libSignal: FlowSignal | null = null;
      try {
        libSignal = await execBlock(libStmts, libScope, true);
      } finally {
        currentSourceFile = prevSourceFile;
      }
      if (libSignal && libSignal.kind === "goto") {
        throw new LanguageError(`Cannot jump to label '${libSignal.label}' outside imported file '${target}'.`, libSignal.line, "Evaluator");
      }
      // File with no export shares nothing!
      const newFnNames = Array.from(functions.keys()).filter((fnName) => !prevFns.has(fnName));
      const newFnDefs = new Map<string, FuncDefNode>();
      for (const fnName of newFnNames) {
        newFnDefs.set(fnName, functions.get(fnName)!);
        functions.delete(fnName);
      }
      const newClassNames = Array.from(classRegistry.keys()).filter((cName) => !prevClasses.has(cName));
      const newClassDefs = new Map<string, ClassDef>();
      for (const cName of newClassNames) {
        newClassDefs.set(cName, classRegistry.get(cName)!);
        classRegistry.delete(cName);
      }
      const newTraitNames = Array.from(traitRegistry.keys()).filter((tName) => !prevTraits.has(tName));
      const newTraitDefs = new Map<string, TraitDef>();
      for (const tName of newTraitNames) {
        newTraitDefs.set(tName, traitRegistry.get(tName)!);
        traitRegistry.delete(tName);
      }
      if (exportedNames.size > 0) {
        const chosen = onlyNames ?? Array.from(exportedNames);
        for (const nm of chosen) {
          if (!exportedNames.has(nm)) {
            throw new LanguageError(`'${nm}' is not exported by '${target}'.`, line, "Evaluator");
          }
          if (globalScopeObj.vars.has(nm) || functions.has(nm) || classRegistry.has(nm) || traitRegistry.has(nm)) {
            throw new LanguageError(
              `Name clash importing '${nm}' from '${target}'. Import fewer names using: import <${target}> only [...]`,
              line,
              "Evaluator",
            );
          }
          const cell = libScope.vars.get(nm);
          if (cell) writeVariable(globalScopeObj, nm, cellToRuntimeValue(cell), { line });
          const fnDef = newFnDefs.get(nm);
          if (fnDef) functions.set(nm, fnDef);
          const cDef = newClassDefs.get(nm);
          if (cDef) classRegistry.set(nm, cDef);
          const tDef = newTraitDefs.get(nm);
          if (tDef) traitRegistry.set(nm, tDef);
        }
      }
      loadedImports.add(key);
    } catch (err) {
      if (err instanceof LanguageError) {
        throw new LanguageError(`Error inside imported '${target}' (line ${err.line}): ${err.message}`, line, err.stage);
      }
      throw err;
    } finally {
      importStack.pop();
    }
  }

  // --- Phase v19: Object-Oriented Runtime Helpers ---
  function makeBuiltinDsa(kind: string, groupSize: number): DsaData {
    if (kind === "stack") return createStack();
    if (kind === "queue") return createQueue();
    if (kind === "deque") return createDeque();
    if (kind === "minHeap") return createHeap("minHeap");
    if (kind === "maxHeap") return createHeap("maxHeap");
    if (kind === "linkedList") return createLinkedList();
    if (kind === "graph") return createGraph(false);
    if (kind === "directedGraph") return createGraph(true);
    if (kind === "tree") return createTree();
    if (kind === "trie") return createTrie();
    return createUnionFind(groupSize);
  }

  function isCallerInsideClass(targetClassName: string): boolean {
    const active = activeObjectStack[activeObjectStack.length - 1];
    if (!active?.cls) return false;
    return isSubclassOf(active.cls, targetClassName) || isSubclassOf(classRegistry.get(targetClassName) ?? active.cls, active.cls.name);
  }

  function assertHiddenAccessible(memberName: string, isHidden: boolean, ownerClassName: string, line: number): void {
    if (!isHidden) return;
    if (!isCallerInsideClass(ownerClassName)) {
      throw new LanguageError(`${memberName} is hidden`, line, "Evaluator", "hidden");
    }
  }

  function getActiveMyObject(keyword: string, line: number): { obj: ObjectData; cls: ClassDef; parentCreatedCalled: boolean } {
    const active = activeObjectStack[activeObjectStack.length - 1];
    if (!active || !active.cls) {
      throw new LanguageError(`'${keyword}' can only be used inside a class method.`, line, "Evaluator");
    }
    if (!active.obj) {
      throw new LanguageError(`'${keyword}' cannot be used inside a shared method.`, line, "Evaluator");
    }
    return { obj: active.obj, cls: active.cls, parentCreatedCalled: active.parentCreatedCalled };
  }

  async function resolveOopArgs(
    rawCallArgs: CallArg[] | undefined,
    rawArgs: ExprNode[],
    scope: Scope,
    line: number,
  ): Promise<{ positional: RuntimeValue[]; named: Map<string, RuntimeValue> | null }> {
    const list: CallArg[] = rawCallArgs ?? rawArgs.map((v) => ({ value: v }));
    const positional: RuntimeValue[] = [];
    let named: Map<string, RuntimeValue> | null = null;
    for (const a of list) {
      const val = await evalExpr(a.value, scope);
      if (a.spread) {
        if (val.type !== "list" && val.type !== "set") {
          throw new LanguageError(`Spread '...' requires a list or set (got '${typeNameOf(val)}').`, line, "Evaluator", "type");
        }
        for (const item of val.value) positional.push(cloneValue(item));
      } else if (a.named) {
        if (!named) named = new Map();
        named.set(a.named, val);
      } else {
        positional.push(val);
      }
    }
    return { positional, named };
  }

  async function invokeMethodDef(
    def: MethodDef,
    ownerClass: ClassDef | null,
    targetObj: ObjectData | null,
    positionalArgs: RuntimeValue[],
    namedArgs: Map<string, RuntimeValue> | null,
    line: number,
    isConstructor = false,
  ): Promise<RuntimeValue> {
    if (callDepth >= MAX_CALL_DEPTH) {
      const label = ownerClass ? `${ownerClass.name}.${def.name}` : def.name;
      throw new LanguageError(
        `Method '${label}' called itself too many times (stopped at depth ${MAX_CALL_DEPTH} to prevent infinite recursion).`,
        line,
        "Evaluator",
      );
    }

    const specs: FunctionParamSpec[] =
      def.paramSpecs && def.paramSpecs.length > 0
        ? def.paramSpecs
        : def.params.map((p) => ({ name: p }));

    const parentScope = ownerClass ? ownerClass.closureScope : globalScopeObj;
    const localScope: Scope = { vars: new Map(), parent: parentScope, globals: new Set() };
    const remainingNamed = namedArgs ? new Map(namedArgs) : null;
    let posIdx = 0;

    for (const spec of specs) {
      if (spec.isRest) {
        const restItems = positionalArgs.slice(posIdx).map(cloneValue);
        posIdx = positionalArgs.length;
        writeVariable(
          localScope,
          spec.name,
          { type: "list", value: restItems, displayValue: formatRuntimeValue({ type: "list", value: restItems }) },
          { line, forceLocal: true },
        );
        continue;
      }
      let argVal: RuntimeValue | undefined;
      if (remainingNamed && remainingNamed.has(spec.name)) {
        argVal = remainingNamed.get(spec.name)!;
        remainingNamed.delete(spec.name);
      } else if (posIdx < positionalArgs.length) {
        argVal = positionalArgs[posIdx++];
      } else if (spec.defaultExpr) {
        argVal = await evalExpr(spec.defaultExpr, localScope);
      } else {
        const label = ownerClass ? `${ownerClass.name}.${def.name}` : def.name;
        const w = specs.length === 1 ? "argument" : "arguments";
        throw new LanguageError(`Method '${label}' expects ${specs.length} ${w} (missing '${spec.name}').`, line, "Evaluator");
      }
      if (spec.name !== "_") writeVariable(localScope, spec.name, argVal, { line, forceLocal: true });
    }

    if (posIdx < positionalArgs.length) {
      const label = ownerClass ? `${ownerClass.name}.${def.name}` : def.name;
      const w = specs.length === 1 ? "argument" : "arguments";
      throw new LanguageError(`Method '${label}' expects ${specs.length} ${w}, but got ${positionalArgs.length}.`, line, "Evaluator");
    }
    if (remainingNamed && remainingNamed.size > 0) {
      const label = ownerClass ? `${ownerClass.name}.${def.name}` : def.name;
      const unknown = Array.from(remainingNamed.keys())[0];
      throw new LanguageError(`Method '${label}' has no parameter named '${unknown}'.`, line, "Evaluator");
    }

    if (def.isGenerator) {
      const genFn: FunctionValueData = {
        name: ownerClass ? `${ownerClass.name}.${def.name}` : def.name,
        params: def.params,
        paramSpecs: def.paramSpecs,
        body: def.body,
        closureScope: parentScope,
        isGenerator: true,
        line: def.line,
      };
      return createGeneratorValue(genFn, localScope);
    }

    const frameLabel = ownerClass ? `${ownerClass.name}.${def.name}` : def.name;
    const filePrefix = def.sourceFile ? ` (${def.sourceFile})` : "";
    const objFrame = { obj: targetObj, cls: ownerClass, parentCreatedCalled: false };
    callDepth++;
    callStack.push(`${frameLabel}${filePrefix} (line ${line})`);
    activeObjectStack.push(objFrame);
    try {
      const signal = await execBlock(def.body, localScope, false);
      if (isConstructor && targetObj && ownerClass?.parentClass && !objFrame.parentCreatedCalled) {
        const parentCtor = resolveHook(ownerClass.parentClass, "created");
        if (parentCtor) {
          const ctorSpecs: FunctionParamSpec[] = parentCtor.paramSpecs ?? parentCtor.params.map((p) => ({ name: p }));
          const reqCount = ctorSpecs.filter((s) => !s.defaultExpr && !s.isRest).length;
          if (reqCount > 0) {
            throw new LanguageError(
              `Constructor of '${ownerClass.name}' must call 'parent created(...)' because '${ownerClass.parentClass.name}' requires ${reqCount} argument${reqCount === 1 ? "" : "s"}.`,
              def.line,
              "Evaluator",
            );
          }
          await invokeMethodDef(parentCtor, ownerClass.parentClass, targetObj, [], null, def.line, true);
        }
      }
      if (signal && signal.kind === "return") {
        return signal.value;
      }
      if (signal && signal.kind === "goto") {
        throw new LanguageError(`Cannot jump to label '${signal.label}' outside method '${frameLabel}'.`, signal.line, "Evaluator");
      }
    } finally {
      activeObjectStack.pop();
      callStack.pop();
      callDepth--;
      for (const cell of localScope.vars.values()) memory.delete(cell.address);
    }
    return { type: "nothing", value: null, displayValue: "nothing" };
  }

  async function invokeObjectHook(
    obj: ObjectData,
    hookKey: keyof HookMap,
    args: RuntimeValue[],
    line: number,
  ): Promise<{ found: true; value: RuntimeValue; hookLine: number } | { found: false }> {
    const hookDef = resolveHook(obj.classDef, hookKey);
    if (!hookDef) return { found: false };
    const val = await invokeMethodDef(hookDef, obj.classDef, obj, args, null, line, false);
    return { found: true, value: val, hookLine: hookDef.line };
  }

  async function evalTruthy(val: RuntimeValue, line: number): Promise<boolean> {
    if (val.type === "object") {
      const hr = await invokeObjectHook(val.value, "truthy", [], line);
      if (hr.found) {
        if (hr.value.type !== "int" && hr.value.type !== "float" && hr.value.type !== "bool") {
          throw new LanguageError(
            `'when true()' hook on '${val.value.classDef.name}' must return a truth value (1/0 or True/False), got '${typeNameOf(hr.value)}'.`,
            hr.hookLine,
            "Evaluator",
            "type",
          );
        }
        return BOOL_MODE.isTruthy(hr.value);
      }
      return true;
    }
    return BOOL_MODE.isTruthy(val);
  }

  async function formatValueForOutput(val: RuntimeValue, line: number): Promise<string> {
    if (val.type === "object") {
      const hr = await invokeObjectHook(val.value, "printed", [], line);
      if (hr.found) {
        if (hr.value.type !== "str") {
          throw new LanguageError(
            `'when printed()' hook on '${val.value.classDef.name}' must return text, got '${typeNameOf(hr.value)}'.`,
            hr.hookLine,
            "Evaluator",
            "type",
          );
        }
        return hr.value.value;
      }
    }
    return formatRuntimeValue(val, false);
  }

  async function asTextWithHook(val: RuntimeValue, line: number): Promise<RuntimeValue> {
    if (val.type === "object") {
      const hr = await invokeObjectHook(val.value, "asText", [], line);
      if (hr.found) {
        if (hr.value.type !== "str") {
          throw new LanguageError(
            `'when as text()' hook on '${val.value.classDef.name}' must return text, got '${typeNameOf(hr.value)}'.`,
            hr.hookLine,
            "Evaluator",
            "type",
          );
        }
        return hr.value;
      }
      const pText = await formatValueForOutput(val, line);
      return { type: "str", value: pText, displayValue: pText };
    }
    return convertToStr(val);
  }

  async function compareWithHooks(op: string, left: RuntimeValue, right: RuntimeValue, line: number): Promise<boolean> {
    if ((op === "==" || op === "!=") && left.type === "object") {
      const hr = await invokeObjectHook(left.value, "equals", [right], line);
      if (hr.found) {
        if (hr.value.type !== "int" && hr.value.type !== "float" && hr.value.type !== "bool") {
          throw new LanguageError(
            `'when equals()' hook on '${left.value.classDef.name}' must return a truth value (1/0 or True/False), got '${typeNameOf(hr.value)}'.`,
            hr.hookLine,
            "Evaluator",
            "type",
          );
        }
        const eq = BOOL_MODE.isTruthy(hr.value);
        return op === "==" ? eq : !eq;
      }
    }
    if ((op === "<" || op === "<=" || op === ">" || op === ">=") && left.type === "object") {
      const hr = await invokeObjectHook(left.value, "comparedTo", [right], line);
      if (!hr.found) {
        throw new LanguageError(
          `Cannot compare '${left.value.classDef.name}' with '${op}'. Define 'when compared to(other)' on '${left.value.classDef.name}'.`,
          line,
          "Evaluator",
        );
      }
      if (!isNumeric(hr.value)) {
        throw new LanguageError(
          `'when compared to()' hook on '${left.value.classDef.name}' must return a number (negative, 0, or positive), got '${typeNameOf(hr.value)}'.`,
          hr.hookLine,
          "Evaluator",
          "type",
        );
      }
      const c = hr.value.value;
      if (op === "<") return c < 0;
      if (op === "<=") return c <= 0;
      if (op === ">") return c > 0;
      return c >= 0;
    }
    if ((op === "in" || op === "not in") && right.type === "object") {
      const hr = await invokeObjectHook(right.value, "contains", [left], line);
      if (hr.found) {
        if (hr.value.type !== "int" && hr.value.type !== "float" && hr.value.type !== "bool") {
          throw new LanguageError(
            `'when contains()' hook on '${right.value.classDef.name}' must return a truth value (1/0 or True/False), got '${typeNameOf(hr.value)}'.`,
            hr.hookLine,
            "Evaluator",
            "type",
          );
        }
        const has = BOOL_MODE.isTruthy(hr.value);
        return op === "in" ? has : !has;
      }
    }
    return comparePair(op, left, right, line);
  }

  function methodDefFromAst(m: ClassMemberAst): MethodDef {
    return {
      name: m.methodName!,
      params: m.params ?? [],
      paramSpecs: m.paramSpecs,
      body: m.body ?? [],
      hidden: Boolean(m.hidden),
      shared: Boolean(m.shared),
      isGenerator: m.isGenerator,
      cached: m.cached,
      line: m.line,
      sourceFile: currentSourceFile,
    };
  }

  async function evalTraitDef(stmt: Extract<StmtNode, { type: "TRAIT_DEF" }>): Promise<void> {
    if (callDepth > 0 || activeObjectStack.length > 0) {
      throw new LanguageError("Traits can only be defined at the top level.", stmt.line, "Evaluator");
    }
    if (classRegistry.has(stmt.name) || traitRegistry.has(stmt.name)) {
      throw new LanguageError(`A class or trait named '${stmt.name}' is already defined.`, stmt.line, "Evaluator");
    }
    const fields = new Map<string, FieldDef>();
    const methods = new Map<string, MethodDef>();
    const mustHave: MustHaveDef[] = [];
    for (const m of stmt.members) {
      if (m.kind === "field") {
        if (fields.has(m.fieldName!)) {
          throw new LanguageError(`Duplicate field '${m.fieldName}' in trait '${stmt.name}'.`, m.line, "Evaluator");
        }
        fields.set(m.fieldName!, {
          name: m.fieldName!,
          defaultExpr: m.defaultExpr,
          hidden: Boolean(m.hidden),
          shared: Boolean(m.shared),
          line: m.line,
        });
      } else if (m.kind === "method") {
        methods.set(m.methodName!, methodDefFromAst(m));
      } else if (m.kind === "mustHave") {
        mustHave.push({ name: m.methodName!, paramCount: m.paramCount ?? 0, line: m.line });
      }
    }
    traitRegistry.set(stmt.name, {
      kind: "trait",
      name: stmt.name,
      fields,
      methods,
      mustHave,
      line: stmt.line,
      sourceFile: currentSourceFile,
    });
  }

  async function evalClassDef(stmt: Extract<StmtNode, { type: "CLASS_DEF" }>, scope: Scope): Promise<void> {
    if (callDepth > 0 || activeObjectStack.length > 0) {
      throw new LanguageError("Classes can only be defined at the top level.", stmt.line, "Evaluator");
    }
    if (classRegistry.has(stmt.name) || traitRegistry.has(stmt.name)) {
      throw new LanguageError(`A class or trait named '${stmt.name}' is already defined.`, stmt.line, "Evaluator");
    }

    let parentClass: ClassDef | null = null;
    let builtinParent: string | null = null;
    if (stmt.parentName) {
      if (stmt.parentName === stmt.name) {
        throw new LanguageError(`Circular inheritance: class '${stmt.name}' cannot inherit from itself.`, stmt.line, "Evaluator");
      }
      if (NON_EXTENDABLE_BUILTINS.has(stmt.parentName)) {
        throw new LanguageError(`Cannot extend built-in type '${stmt.parentName}'.`, stmt.line, "Evaluator");
      }
      if (Object.prototype.hasOwnProperty.call(BUILTIN_EXTENDABLE_MAP, stmt.parentName)) {
        builtinParent = BUILTIN_EXTENDABLE_MAP[stmt.parentName];
      } else if (traitRegistry.has(stmt.parentName)) {
        throw new LanguageError(`'${stmt.parentName}' is a trait, not a class. Use 'can ${stmt.parentName}' instead of 'is a ${stmt.parentName}'.`, stmt.line, "Evaluator");
      } else if (classRegistry.has(stmt.parentName)) {
        parentClass = classRegistry.get(stmt.parentName)!;
        // Guard against circular chain
        let walk: ClassDef | null = parentClass;
        while (walk) {
          if (walk.name === stmt.name) {
            throw new LanguageError(`Circular inheritance detected involving '${stmt.name}'.`, stmt.line, "Evaluator");
          }
          walk = walk.parentClass;
        }
      } else {
        throw new LanguageError(`Parent class '${stmt.parentName}' is not defined.`, stmt.line, "Evaluator", "notFound");
      }
    }

    const traits: TraitDef[] = [];
    for (const tn of stmt.traitNames) {
      const tr = traitRegistry.get(tn);
      if (!tr) {
        if (classRegistry.has(tn)) {
          throw new LanguageError(`'${tn}' is a class, not a trait. Use 'is a ${tn}' instead of 'can ${tn}'.`, stmt.line, "Evaluator");
        }
        throw new LanguageError(`Trait '${tn}' is not defined.`, stmt.line, "Evaluator", "notFound");
      }
      traits.push(tr);
    }

    const ownFields = new Map<string, FieldDef>();
    const ownMethods = new Map<string, MethodDef>();
    const sharedDefs = new Map<string, FieldDef>();
    const sharedValues = new Map<string, RuntimeValue>();
    const sharedMethods = new Map<string, MethodDef>();
    const ownMustHave: MustHaveDef[] = [];
    const hooks: HookMap = {};

    for (const m of stmt.members) {
      if (m.kind === "field") {
        const fn = m.fieldName!;
        if (m.shared) {
          sharedDefs.set(fn, { name: fn, defaultExpr: m.defaultExpr, hidden: Boolean(m.hidden), shared: true, line: m.line });
          const val = m.defaultExpr ? await evalExpr(m.defaultExpr, scope) : { type: "nothing" as const, value: null, displayValue: "nothing" };
          sharedValues.set(fn, cloneValue(val));
        } else {
          if (parentClass && parentClass.resolvedFields.has(fn)) {
            throw new LanguageError(
              `Class '${stmt.name}' cannot redeclare field '${fn}' because parent class '${parentClass.name}' already defines it.`,
              m.line,
              "Evaluator",
            );
          }
          if (ownFields.has(fn)) {
            throw new LanguageError(`Duplicate field '${fn}' in class '${stmt.name}'.`, m.line, "Evaluator");
          }
          ownFields.set(fn, { name: fn, defaultExpr: m.defaultExpr, hidden: Boolean(m.hidden), shared: false, line: m.line });
        }
      } else if (m.kind === "method") {
        const md = methodDefFromAst(m);
        if (md.shared) sharedMethods.set(md.name, md);
        else ownMethods.set(md.name, md);
      } else if (m.kind === "hook") {
        hooks[m.hookName!] = methodDefFromAst(m);
      } else if (m.kind === "mustHave") {
        ownMustHave.push({ name: m.methodName!, paramCount: m.paramCount ?? 0, line: m.line });
      }
    }

    // Build resolved field map & order (parent -> traits -> own)
    const resolvedFields = new Map<string, FieldDef>();
    const resolvedFieldOrder: string[] = [];
    if (parentClass) {
      for (const fname of parentClass.resolvedFieldOrder) {
        resolvedFields.set(fname, parentClass.resolvedFields.get(fname)!);
        resolvedFieldOrder.push(fname);
      }
    }
    for (const tr of traits) {
      for (const [fname, fdef] of tr.fields.entries()) {
        if (!resolvedFields.has(fname) && !ownFields.has(fname)) {
          resolvedFields.set(fname, fdef);
          resolvedFieldOrder.push(fname);
        }
      }
    }
    for (const [fname, fdef] of ownFields.entries()) {
      resolvedFields.set(fname, fdef);
      resolvedFieldOrder.push(fname);
    }

    // Build resolved method map with conflict detection
    const resolvedMethods = new Map<string, ResolvedMethod>();
    if (parentClass) {
      for (const [mn, rm] of parentClass.resolvedMethods.entries()) {
        resolvedMethods.set(mn, rm);
      }
    }
    // Check trait vs trait and trait vs parent conflicts unless overridden by class
    const traitMethodProviders = new Map<string, TraitDef[]>();
    for (const tr of traits) {
      for (const mn of tr.methods.keys()) {
        const arr = traitMethodProviders.get(mn) ?? [];
        arr.push(tr);
        traitMethodProviders.set(mn, arr);
      }
    }
    for (const [mn, providers] of traitMethodProviders.entries()) {
      if (ownMethods.has(mn)) continue;
      if (providers.length > 1) {
        const names = providers.map((t) => t.name).join(" and ");
        throw new LanguageError(
          `Method conflict in class '${stmt.name}': traits ${names} both define '${mn}'. Define '${mn}()' inside '${stmt.name}' to resolve the conflict.`,
          stmt.line,
          "Evaluator",
        );
      }
      if (parentClass && parentClass.resolvedMethods.has(mn)) {
        throw new LanguageError(
          `Method conflict in class '${stmt.name}': parent '${parentClass.name}' and trait '${providers[0].name}' both define '${mn}'. Define '${mn}()' inside '${stmt.name}' to resolve the conflict.`,
          stmt.line,
          "Evaluator",
        );
      }
      resolvedMethods.set(mn, { def: providers[0].methods.get(mn)!, ownerName: providers[0].name, isTrait: true });
    }
    for (const [mn, md] of ownMethods.entries()) {
      resolvedMethods.set(mn, { def: md, ownerName: stmt.name, isTrait: false });
    }

    // Abstract / must have enforcement
    const isAbstract = ownMustHave.length > 0;
    const allMustHave: MustHaveDef[] = [];
    if (parentClass) allMustHave.push(...parentClass.mustHave);
    for (const tr of traits) allMustHave.push(...tr.mustHave);
    allMustHave.push(...ownMustHave);

    if (!isAbstract) {
      for (const mh of allMustHave) {
        const impl = resolvedMethods.get(mh.name);
        if (!impl) {
          throw new LanguageError(
            `Class '${stmt.name}' must define required method '${mh.name}(${mh.paramCount === 0 ? "" : "..."})'.`,
            stmt.line,
            "Evaluator",
          );
        }
        const implParamCount = impl.def.params.length;
        if (implParamCount !== mh.paramCount) {
          throw new LanguageError(
            `Method '${mh.name}' in class '${stmt.name}' has ${implParamCount} parameter${implParamCount === 1 ? "" : "s"}, but 'must have' requires ${mh.paramCount}.`,
            impl.def.line,
            "Evaluator",
          );
        }
      }
    }

    const cls: ClassDef = {
      kind: "class",
      name: stmt.name,
      parentClass,
      builtinParent,
      traits,
      ownFields,
      ownMethods,
      mustHave: allMustHave,
      isAbstract,
      sharedValues,
      sharedDefs,
      sharedMethods,
      hooks,
      resolvedFields,
      resolvedMethods,
      resolvedFieldOrder,
      closureScope: scope,
      line: stmt.line,
      sourceFile: currentSourceFile,
    };
    classRegistry.set(stmt.name, cls);
  }

  async function evalNewObject(node: Extract<ExprNode, { type: "NEW_OBJECT" }>, scope: Scope): Promise<RuntimeValue> {
    if (traitRegistry.has(node.className)) {
      throw new LanguageError(`Cannot create an instance of trait '${node.className}'. Mix it into a class with 'can ${node.className}'.`, node.line, "Evaluator");
    }
    const cls = classRegistry.get(node.className);
    if (!cls) {
      const hint = didYouMean(node.className, classRegistry.keys());
      throw new LanguageError(
        `Class '${node.className}' is not defined${hint ? `, did you mean '${hint}'?` : "."}`,
        node.line,
        "Evaluator",
        "notFound",
      );
    }
    if (cls.isAbstract) {
      throw new LanguageError(`Cannot create an instance of abstract class '${cls.name}'.`, node.line, "Evaluator");
    }

    const fields = new Map<string, RuntimeValue>();
    for (const fname of cls.resolvedFieldOrder) {
      const fdef = cls.resolvedFields.get(fname)!;
      const val = fdef.defaultExpr ? await evalExpr(fdef.defaultExpr, cls.closureScope) : { type: "nothing" as const, value: null, displayValue: "nothing" };
      fields.set(fname, cloneValue(val));
    }

    const obj: ObjectData = { classDef: cls, fields };
    if (cls.builtinParent) {
      obj.builtinBase = makeBuiltinDsa(cls.builtinParent, 10);
    }

    const { positional, named } = await resolveOopArgs(node.callArgs, node.args, scope, node.line);
    const ctor = resolveHook(cls, "created");
    if (ctor) {
      await invokeMethodDef(ctor, cls, obj, positional, named, node.line, true);
    } else {
      // No constructor: fill public/declared fields in order
      if (positional.length > cls.resolvedFieldOrder.length) {
        throw new LanguageError(
          `Class '${cls.name}' has ${cls.resolvedFieldOrder.length} field${cls.resolvedFieldOrder.length === 1 ? "" : "s"}, but got ${positional.length} value${positional.length === 1 ? "" : "s"}.`,
          node.line,
          "Evaluator",
        );
      }
      for (let i = 0; i < positional.length; i++) {
        obj.fields.set(cls.resolvedFieldOrder[i], cloneValue(positional[i]));
      }
      if (named) {
        for (const [k, v] of named.entries()) {
          if (!cls.resolvedFields.has(k)) {
            const hint = didYouMean(k, cls.resolvedFields.keys());
            throw new LanguageError(
              `${cls.name} has no field '${k}'${hint ? `, did you mean '${hint}'?` : "."}`,
              node.line,
              "Evaluator",
              "notFound",
            );
          }
          obj.fields.set(k, cloneValue(v));
        }
      }
    }

    return {
      type: "object",
      value: obj,
      displayValue: formatObjectDefault(obj, (v, ic, s) => formatRuntimeValue(v, ic, s)),
    };
  }

  async function evalGetProp(target: RuntimeValue, propName: string, line: number): Promise<RuntimeValue> {
    if (target.type === "class") {
      const cls = target.value;
      const owner = findSharedFieldOwner(cls, propName);
      if (owner) {
        const sdef = owner.sharedDefs.get(propName)!;
        assertHiddenAccessible(propName, sdef.hidden, owner.name, line);
        return cloneValue(owner.sharedValues.get(propName) ?? { type: "nothing", value: null, displayValue: "nothing" });
      }
      if (findSharedMethod(cls, propName)) {
        throw new LanguageError(`'${propName}' is a shared method on '${cls.name}'. Call it as '${cls.name}.${propName}()' or 'ask ${cls.name} to ${propName}'.`, line, "Evaluator");
      }
      const hint = didYouMean(propName, [...cls.sharedDefs.keys(), ...cls.sharedMethods.keys()]);
      throw new LanguageError(
        `Class '${cls.name}' has no shared field '${propName}'${hint ? `, did you mean '${hint}'?` : "."}`,
        line,
        "Evaluator",
        "notFound",
      );
    }
    if (target.type === "nothing") {
      throw new LanguageError(`Cannot read '${propName}' on nothing.`, line, "Evaluator", "type");
    }
    if (target.type !== "object") {
      throw new LanguageError(`Dot and property access only work on objects and classes (got '${typeNameOf(target)}').`, line, "Evaluator", "type");
    }
    const obj = target.value;
    const fdef = obj.classDef.resolvedFields.get(propName);
    if (fdef) {
      assertHiddenAccessible(propName, fdef.hidden, obj.classDef.name, line);
      return obj.fields.get(propName) ?? { type: "nothing", value: null, displayValue: "nothing" };
    }
    const rm = obj.classDef.resolvedMethods.get(propName);
    if (rm) {
      assertHiddenAccessible(propName, rm.def.hidden, rm.ownerName, line);
      const bm: BoundMethodData = { obj, resolved: rm };
      return { type: "boundMethod", value: bm, displayValue: `<method ${obj.classDef.name}.${propName}>` };
    }
    const hint = didYouMean(propName, [...obj.classDef.resolvedFields.keys(), ...obj.classDef.resolvedMethods.keys()]);
    throw new LanguageError(
      `${obj.classDef.name} has no field '${propName}'${hint ? `, did you mean '${hint}'?` : "."}`,
      line,
      "Evaluator",
      "notFound",
    );
  }

  async function evalSetProp(
    target: RuntimeValue,
    propName: string,
    newVal: RuntimeValue,
    op: string | undefined,
    line: number,
  ): Promise<void> {
    if (target.type === "class") {
      const cls = target.value;
      const owner = findSharedFieldOwner(cls, propName);
      if (!owner) {
        const hint = didYouMean(propName, cls.sharedDefs.keys());
        throw new LanguageError(
          `Class '${cls.name}' has no shared field '${propName}'${hint ? `, did you mean '${hint}'?` : "."}`,
          line,
          "Evaluator",
          "notFound",
        );
      }
      const sdef = owner.sharedDefs.get(propName)!;
      assertHiddenAccessible(propName, sdef.hidden, owner.name, line);
      const finalVal = op ? applyBinaryOp(op, owner.sharedValues.get(propName) ?? { type: "nothing", value: null, displayValue: "nothing" }, newVal, line) : newVal;
      owner.sharedValues.set(propName, cloneValue(finalVal));
      return;
    }
    if (target.type === "nothing") {
      throw new LanguageError(`Cannot set '${propName}' on nothing.`, line, "Evaluator", "type");
    }
    if (target.type !== "object") {
      throw new LanguageError(`Cannot set '${propName}' on a '${typeNameOf(target)}' value. Only objects and classes have fields.`, line, "Evaluator", "type");
    }
    const obj = target.value;
    const fdef = obj.classDef.resolvedFields.get(propName);
    if (!fdef) {
      if (obj.classDef.resolvedMethods.has(propName)) {
        throw new LanguageError(`'${propName}' is a method on '${obj.classDef.name}', not a field.`, line, "Evaluator");
      }
      const hint = didYouMean(propName, obj.classDef.resolvedFields.keys());
      throw new LanguageError(
        `${obj.classDef.name} has no field '${propName}'${hint ? `, did you mean '${hint}'?` : "."}`,
        line,
        "Evaluator",
        "notFound",
      );
    }
    assertHiddenAccessible(propName, fdef.hidden, obj.classDef.name, line);
    const curVal = obj.fields.get(propName) ?? { type: "nothing", value: null, displayValue: "nothing" };
    const finalVal = op ? applyBinaryOp(op, curVal, newVal, line) : newVal;
    obj.fields.set(propName, cloneValue(finalVal));
  }

  async function evalAskCall(node: Extract<ExprNode, { type: "ASK_CALL" }>, scope: Scope): Promise<RuntimeValue> {
    const target = await evalExpr(node.target, scope);
    const { positional, named } = await resolveOopArgs(node.callArgs, node.args, scope, node.line);
    if (target.type === "class") {
      const sm = findSharedMethod(target.value, node.methodName);
      if (!sm) {
        const hint = didYouMean(node.methodName, target.value.sharedMethods.keys());
        throw new LanguageError(
          `Class '${target.value.name}' has no shared method '${node.methodName}'${hint ? `, did you mean '${hint}'?` : "."}`,
          node.line,
          "Evaluator",
          "notFound",
        );
      }
      assertHiddenAccessible(node.methodName, sm.def.hidden, sm.owner.name, node.line);
      return invokeMethodDef(sm.def, sm.owner, null, positional, named, node.line, false);
    }
    if (target.type === "nothing") {
      throw new LanguageError(`Cannot call method '${node.methodName}' on nothing.`, node.line, "Evaluator", "type");
    }
    if (target.type !== "object") {
      throw new LanguageError(`Cannot call method '${node.methodName}' on a '${typeNameOf(target)}' value.`, node.line, "Evaluator", "type");
    }
    const obj = target.value;
    const rm = obj.classDef.resolvedMethods.get(node.methodName);
    if (!rm) {
      if (obj.classDef.resolvedFields.has(node.methodName)) {
        throw new LanguageError(
          `'${node.methodName}' is a field on '${obj.classDef.name}', not a method. Read it with '${node.methodName} of [...]' or '.${node.methodName}'.`,
          node.line,
          "Evaluator",
        );
      }
      const hint = didYouMean(node.methodName, obj.classDef.resolvedMethods.keys());
      throw new LanguageError(
        `${obj.classDef.name} has no method '${node.methodName}'${hint ? `, did you mean '${hint}'?` : "."}`,
        node.line,
        "Evaluator",
        "notFound",
      );
    }
    assertHiddenAccessible(node.methodName, rm.def.hidden, rm.ownerName, node.line);
    return invokeMethodDef(rm.def, obj.classDef, obj, positional, named, node.line, false);
  }

  async function evalParentCall(node: Extract<ExprNode, { type: "PARENT_CALL" }>, scope: Scope): Promise<RuntimeValue> {
    const active = activeObjectStack[activeObjectStack.length - 1];
    if (!active || !active.cls || !active.obj) {
      throw new LanguageError("'parent' can only be used inside a class method.", node.line, "Evaluator");
    }
    const { positional, named } = await resolveOopArgs(node.callArgs, node.args, scope, node.line);

    if (node.methodName === "created") {
      active.parentCreatedCalled = true;
      if (!active.cls.parentClass) {
        throw new LanguageError(`Class '${active.cls.name}' has no parent class.`, node.line, "Evaluator");
      }
      const pCtor = resolveHook(active.cls.parentClass, "created");
      if (!pCtor) return { type: "nothing", value: null, displayValue: "nothing" };
      return invokeMethodDef(pCtor, active.cls.parentClass, active.obj, positional, named, node.line, true);
    }

    if (active.cls.parentClass) {
      const rm = active.cls.parentClass.resolvedMethods.get(node.methodName);
      if (rm) {
        return invokeMethodDef(rm.def, active.cls.parentClass, active.obj, positional, named, node.line, false);
      }
    }

    // Extending a built-in DSA type (e.g. class SafeStack is a stack)
    if (active.obj.builtinBase) {
      const d = active.obj.builtinBase;
      if (node.methodName === "push" && d.kind === "stack") {
        if (positional.length !== 1) throw new LanguageError("parent push expects 1 argument.", node.line, "Evaluator");
        d.items.push(cloneValue(positional[0]));
        return { type: "nothing", value: null, displayValue: "nothing" };
      }
      if (node.methodName === "pop" && d.kind === "stack") {
        if (d.items.length === 0) throw new LanguageError("Cannot pop from an empty stack.", node.line, "Evaluator");
        return d.items.pop()!;
      }
      if (node.methodName === "enqueue" && d.kind === "queue") {
        queueEnqueue(d, cloneValue(positional[0]));
        return { type: "nothing", value: null, displayValue: "nothing" };
      }
      if (node.methodName === "dequeue" && d.kind === "queue") {
        return queueDequeue(d, node.line);
      }
      if (node.methodName === "clear") {
        dsaClear(d);
        return { type: "nothing", value: null, displayValue: "nothing" };
      }
    }

    throw new LanguageError(`Parent of '${active.cls.name}' has no method '${node.methodName}'.`, node.line, "Evaluator", "notFound");
  }

  async function evalTraitCall(node: Extract<ExprNode, { type: "TRAIT_CALL" }>, scope: Scope): Promise<RuntimeValue> {
    const active = activeObjectStack[activeObjectStack.length - 1];
    if (!active || !active.cls || !active.obj) {
      throw new LanguageError(`'${node.traitName} ${node.methodName}()' can only be used inside a class method.`, node.line, "Evaluator");
    }
    const tr = active.cls.traits.find((t) => t.name === node.traitName) ?? traitRegistry.get(node.traitName);
    if (!tr || !classHasTrait(active.cls, node.traitName)) {
      throw new LanguageError(`Class '${active.cls.name}' does not use trait '${node.traitName}'.`, node.line, "Evaluator");
    }
    const md = tr.methods.get(node.methodName);
    if (!md) {
      throw new LanguageError(`Trait '${node.traitName}' has no method '${node.methodName}'.`, node.line, "Evaluator", "notFound");
    }
    const { positional, named } = await resolveOopArgs(node.callArgs, node.args, scope, node.line);
    return invokeMethodDef(md, active.cls, active.obj, positional, named, node.line, false);
  }

  function makeInclusiveRange(startVal: RuntimeValue, endVal: RuntimeValue, line: number): RuntimeValue {
    if (startVal.type !== "int" || endVal.type !== "int") {
      throw new LanguageError("Expected two integers.", line, "Evaluator");
    }
    const step = startVal.value <= endVal.value ? 1 : -1;
    const items: RuntimeValue[] = [];
    for (let cur = startVal.value; step > 0 ? cur <= endVal.value : cur >= endVal.value; cur += step) {
      items.push({ type: "int", value: cur, displayValue: String(cur) });
    }
    return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
  }

  async function evalExpr(node: ExprNode, scope: Scope): Promise<RuntimeValue> {
    await tick();

    switch (node.type) {
      case "LITERAL": {
        if (node.dataType === "bool") return BOOL_MODE.literal(node.value);
        if (node.dataType === "str") return { type: "str", value: node.value, displayValue: node.value };
        return { type: node.dataType, value: node.value, displayValue: formatDisplayValue(node.dataType, node.value, node.raw) };
      }

      case "LIST_LITERAL": {
        const items: RuntimeValue[] = [];
        for (const itemNode of node.items) items.push(cloneValue(await evalExpr(itemNode, scope)));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "SET_LITERAL": {
        const items: RuntimeValue[] = [];
        for (const itemNode of node.items) items.push(await evalExpr(itemNode, scope));
        return makeSet(items, node.line);
      }

      case "NEW_SET":
        return makeSet([], node.line);

      case "DICT_LITERAL": {
        const pairs: Array<{ key: RuntimeValue; value: RuntimeValue }> = [];
        for (const entry of node.entries) {
          pairs.push({ key: await evalExpr(entry.key, scope), value: await evalExpr(entry.value, scope) });
        }
        return makeDict(pairs, node.line);
      }

      case "NEW_DICT":
        return makeDict([], node.line);

      case "SET_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type === "list" || t.type === "set") return makeSet(t.value, node.line);
        if (t.type === "str") {
          return makeSet(Array.from(t.value, (ch) => ({ type: "str", value: ch, displayValue: ch })), node.line);
        }
        throw new LanguageError(`'set of' requires a list, set, or string (got '${t.type}').`, node.line, "Evaluator");
      }

      case "LIST_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type === "list" || t.type === "set") {
          const copied = t.value.map(cloneValue);
          return { type: "list", value: copied, displayValue: formatRuntimeValue({ type: "list", value: copied }) };
        }
        if (t.type === "dict") {
          const keys = t.value.map((e) => cloneValue(e.key));
          return { type: "list", value: keys, displayValue: formatRuntimeValue({ type: "list", value: keys }) };
        }
        if (t.type === "str") {
          const chars: RuntimeValue[] = Array.from(t.value, (ch) => ({ type: "str", value: ch, displayValue: ch }));
          return { type: "list", value: chars, displayValue: formatRuntimeValue({ type: "list", value: chars }) };
        }
        throw new LanguageError(`'list of' requires a set, list, dictionary, or string (got '${t.type}').`, node.line, "Evaluator");
      }

      case "DICT_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'dictionary of' requires a list of [key, value] pairs (got '${t.type}').`, node.line, "Evaluator");
        const pairs: Array<{ key: RuntimeValue; value: RuntimeValue }> = [];
        for (const item of t.value) {
          if (item.type !== "list" || item.value.length !== 2) {
            throw new LanguageError("Each item in 'dictionary of [pairs]' must be a [key, value] list of 2 items.", node.line, "Evaluator");
          }
          pairs.push({ key: item.value[0], value: item.value[1] });
        }
        return makeDict(pairs, node.line);
      }

      case "KEYS_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "dict") throw new LanguageError(`'keys of' requires a dictionary (got '${t.type}').`, node.line, "Evaluator");
        const keys = t.value.map((e) => cloneValue(e.key));
        return { type: "list", value: keys, displayValue: formatRuntimeValue({ type: "list", value: keys }) };
      }

      case "VALUES_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "dict") throw new LanguageError(`'values of' requires a dictionary (got '${t.type}').`, node.line, "Evaluator");
        const vals = t.value.map((e) => cloneValue(e.value));
        return { type: "list", value: vals, displayValue: formatRuntimeValue({ type: "list", value: vals }) };
      }

      case "PAIRS_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "dict") throw new LanguageError(`'pairs of' requires a dictionary (got '${t.type}').`, node.line, "Evaluator");
        const pairs: RuntimeValue[] = t.value.map((e) => {
          const inner = [cloneValue(e.key), cloneValue(e.value)];
          return { type: "list", value: inner, displayValue: formatRuntimeValue({ type: "list", value: inner }) };
        });
        return { type: "list", value: pairs, displayValue: formatRuntimeValue({ type: "list", value: pairs }) };
      }

      case "COPY_OF": {
        const target = await evalExpr(node.target, scope);
        return deepCopyValue(target);
      }

      case "VALUE_OF_IN": {
        const keyVal = await evalExpr(node.keyNode, scope);
        const dictVal = await evalExpr(node.target, scope);
        if (dictVal.type !== "dict") throw new LanguageError(`'look up ... in ... otherwise ...' requires a dictionary (got '${dictVal.type}').`, node.line, "Evaluator");
        const kk = hashableKey(keyVal, "Dictionary key", node.line);
        const entry = dictVal.value.find((e) => e.keyKey === kk);
        if (entry) return cloneValue(entry.value);
        return evalExpr(node.fallbackNode, scope);
      }

      case "MERGE_WITH": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (left.type !== "dict" || right.type !== "dict") {
          throw new LanguageError(`'merge ... with ...' requires two dictionaries (got '${left.type}' and '${right.type}').`, node.line, "Evaluator");
        }
        const pairs: Array<{ key: RuntimeValue; value: RuntimeValue }> = [
          ...left.value.map((e) => ({ key: e.key, value: e.value })),
          ...right.value.map((e) => ({ key: e.key, value: e.value })),
        ];
        return makeDict(pairs, node.line);
      }

      case "SET_OP": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        const label = node.op === "union" ? "u" : node.op === "intersection" ? "n" : node.op;
        return applySetOp(node.op, left, right, node.line, label);
      }

      case "SET_CHECK": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (left.type !== "set" || right.type !== "set") {
          throw new LanguageError(`'${node.op}' requires sets on both sides (got '${left.type}' and '${right.type}').`, node.line, "Evaluator");
        }
        let result = false;
        if (node.op === "is subset of" || node.op === "is not subset of") {
          result = Array.from(left.keys).every((k) => right.keys.has(k));
          if (node.op === "is not subset of") result = !result;
        } else if (node.op === "is superset of" || node.op === "is not superset of") {
          result = Array.from(right.keys).every((k) => left.keys.has(k));
          if (node.op === "is not superset of") result = !result;
        } else {
          result = Array.from(left.keys).every((k) => !right.keys.has(k));
          if (node.op === "is not disjoint from") result = !result;
        }
        return BOOL_MODE.make(result);
      }

      case "INDEX": {
        const target = await evalExpr(node.target, scope);
        const idxVal = await evalExpr(node.index, scope);
        if (target.type === "set") {
          throw new LanguageError("Sets have no positions and cannot be indexed. Use 'in' to check membership.", node.line, "Evaluator");
        }
        if (target.type === "dict") {
          const kk = hashableKey(idxVal, "Dictionary key", node.line);
          const entry = target.value.find((e) => e.keyKey === kk);
          if (!entry) {
            throw new LanguageError(`Key ${formatRuntimeValue(idxVal, true)} not found in dictionary.`, node.line, "Evaluator");
          }
          return cloneValue(entry.value);
        }
        if (target.type === "list") {
          const idx = resolveIndex(target.value.length, idxVal, "list", node.line);
          return cloneValue(target.value[idx]);
        }
        if (target.type === "str") {
          const idx = resolveIndex(target.value.length, idxVal, "string", node.line);
          const ch = target.value[idx];
          return { type: "str", value: ch, displayValue: ch };
        }
        throw new LanguageError(`Cannot index into a '${target.type}' value. Only lists, dictionaries, and strings can be indexed.`, node.line, "Evaluator");
      }

      case "SLICE":
      case "SLICE_KW": {
        const target = await evalExpr(node.target, scope);
        const sVal = node.start ? await evalExpr(node.start, scope) : null;
        const eVal = node.end ? await evalExpr(node.end, scope) : null;
        const stVal = node.step ? await evalExpr(node.step, scope) : null;
        return applySlice(target, sVal, eVal, stVal, node.line);
      }

      case "GET":
        return runGet(node, scope, null, true);

      case "LENGTH_OF": {
        const v = await evalExpr(node.target, scope);
        if (v.type === "object") {
          const hr = await invokeObjectHook(v.value, "length", [], node.line);
          if (hr.found) {
            if (!isNumeric(hr.value)) {
              throw new LanguageError(
                `'when length()' hook on '${v.value.classDef.name}' must return a number, got '${typeNameOf(hr.value)}'.`,
                hr.hookLine,
                "Evaluator",
                "type",
              );
            }
            return hr.value;
          }
          if (v.value.builtinBase) {
            const len = dsaLength(v.value.builtinBase);
            return { type: "int", value: len, displayValue: String(len) };
          }
        }
        return callSimpleBuiltin("len", [v], node.line)!;
      }
      case "SUM_OF": {
        const v = await evalExpr(node.target, scope);
        return callSimpleBuiltin("sum", [v], node.line)!;
      }
      case "AVG_OF": {
        const v = await evalExpr(node.target, scope);
        return callSimpleBuiltin("avg", [v], node.line)!;
      }
      case "MIN_OF": {
        const v = await evalExpr(node.target, scope);
        if (v.type === "dsa" && v.value.kind === "tree") {
          const vals = treeTraversal(v.value, "inorder");
          if (vals.length === 0) throw new LanguageError("'smallest of [tree]' cannot be called on an empty tree.", node.line, "Evaluator");
          return cloneValue(vals[0]);
        }
        if (v.type !== "list" && v.type !== "set") throw new LanguageError(`'smallest of' requires a list, set, or tree (got '${v.type}').`, node.line, "Evaluator");
        if (v.value.length === 0) throw new LanguageError("'smallest of' cannot be called on an empty collection.", node.line, "Evaluator");
        return callSimpleBuiltin("min", v.value, node.line)!;
      }
      case "MAX_OF": {
        const v = await evalExpr(node.target, scope);
        if (v.type === "dsa" && v.value.kind === "tree") {
          const vals = treeTraversal(v.value, "inorder");
          if (vals.length === 0) throw new LanguageError("'largest of [tree]' cannot be called on an empty tree.", node.line, "Evaluator");
          return cloneValue(vals[vals.length - 1]);
        }
        if (v.type !== "list" && v.type !== "set") throw new LanguageError(`'largest of' requires a list, set, or tree (got '${v.type}').`, node.line, "Evaluator");
        if (v.value.length === 0) throw new LanguageError("'largest of' cannot be called on an empty collection.", node.line, "Evaluator");
        return callSimpleBuiltin("max", v.value, node.line)!;
      }
      case "ABS_OF": {
        const v = await evalExpr(node.target, scope);
        return callSimpleBuiltin("abs", [v], node.line)!;
      }
      case "NOTHING_LITERAL":
        return { type: "nothing", value: null, displayValue: "nothing" };
      case "CONST_PI":
        return { type: "float", value: Math.PI, displayValue: String(Math.PI) };
      case "CONST_INF":
        return { type: "float", value: Infinity, displayValue: "Infinity" };
      case "TODAY": {
        const now = new Date();
        const yyyy = String(now.getFullYear());
        const mm = String(now.getMonth() + 1).padStart(2, "0");
        const dd = String(now.getDate()).padStart(2, "0");
        const txt = `${yyyy}-${mm}-${dd}`;
        return { type: "str", value: txt, displayValue: txt };
      }
      case "CURRENT_TIME": {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        const ss = String(now.getSeconds()).padStart(2, "0");
        const txt = `${hh}:${mm}:${ss}`;
        return { type: "str", value: txt, displayValue: txt };
      }
      case "TYPE_OF": {
        const t = typeNameOf(await evalExpr(node.target, scope));
        return { type: "str", value: t, displayValue: t };
      }
      case "SORTED_COPY": {
        const v = await evalExpr(node.target, scope);
        if (v.type !== "list" && v.type !== "set") throw new LanguageError(`'sorted' requires a list or set (got '${v.type}').`, node.line, "Evaluator");
        const desc = Boolean(node.descending);
        if (v.value.some((it) => it.type === "object")) {
          const mergeSort = async (xs: RuntimeValue[]): Promise<RuntimeValue[]> => {
            if (xs.length <= 1) return xs;
            const mid = Math.floor(xs.length / 2);
            const left = await mergeSort(xs.slice(0, mid));
            const right = await mergeSort(xs.slice(mid));
            const out: RuntimeValue[] = [];
            let i = 0; let j = 0;
            while (i < left.length && j < right.length) {
              const lt = await compareWithHooks("<=", left[i], right[j], node.line);
              if (desc ? !lt : lt) out.push(left[i++]);
              else out.push(right[j++]);
            }
            while (i < left.length) out.push(left[i++]);
            while (j < right.length) out.push(right[j++]);
            return out;
          };
          const sortedItems = await mergeSort(v.value.map(cloneValue));
          return { type: "list", value: sortedItems, displayValue: formatRuntimeValue({ type: "list", value: sortedItems }) };
        }
        const copiedList: Extract<RuntimeValue, { type: "list" }> = {
          type: "list",
          value: v.value.map(cloneValue),
          displayValue: "",
        };
        sortListInPlace(copiedList, node.line, desc);
        copiedList.displayValue = formatRuntimeValue(copiedList);
        return copiedList;
      }
      case "SHUFFLED_COPY": {
        const v = await evalExpr(node.target, scope);
        if (v.type !== "list") throw new LanguageError(`'shuffled' requires a list (got '${v.type}').`, node.line, "Evaluator");
        const arr = v.value.map(cloneValue);
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = arr[i];
          arr[i] = arr[j];
          arr[j] = tmp;
        }
        return { type: "list", value: arr, displayValue: formatRuntimeValue({ type: "list", value: arr }) };
      }
      case "RANDOM_ITEM_OF": {
        const v = await evalExpr(node.target, scope);
        if (v.type !== "list") throw new LanguageError(`'random item of' requires a list (got '${v.type}').`, node.line, "Evaluator");
        if (v.value.length === 0) throw new LanguageError("Cannot pick a 'random item of' an empty list.", node.line, "Evaluator");
        const idx = Math.floor(Math.random() * v.value.length);
        return cloneValue(v.value[idx]);
      }
      case "COMBINE_WITH": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (left.type !== "list" || right.type !== "list") {
          throw new LanguageError(`'combine ... with ...' requires two lists (got '${left.type}' and '${right.type}').`, node.line, "Evaluator");
        }
        const combined = [...left.value.map(cloneValue), ...right.value.map(cloneValue)];
        return { type: "list", value: combined, displayValue: formatRuntimeValue({ type: "list", value: combined }) };
      }
      case "CHUNK_BY": {
        const target = await evalExpr(node.target, scope);
        const sz = await evalExpr(node.sizeNode, scope);
        if (target.type !== "list") throw new LanguageError(`'chunk' requires a list (got '${target.type}').`, node.line, "Evaluator");
        if (sz.type !== "int" || sz.value <= 0) throw new LanguageError("'chunk [nums] by N' requires a positive integer chunk size.", node.line, "Evaluator");
        const chunks: RuntimeValue[] = [];
        for (let i = 0; i < target.value.length; i += sz.value) {
          const part = target.value.slice(i, i + sz.value).map(cloneValue);
          chunks.push({ type: "list", value: part, displayValue: formatRuntimeValue({ type: "list", value: part }) });
        }
        return { type: "list", value: chunks, displayValue: formatRuntimeValue({ type: "list", value: chunks }) };
      }
      case "ROTATE_BY": {
        const target = await evalExpr(node.target, scope);
        const amt = await evalExpr(node.amountNode, scope);
        if (target.type !== "list") throw new LanguageError(`'rotate' requires a list (got '${target.type}').`, node.line, "Evaluator");
        if (amt.type !== "int") throw new LanguageError("'rotate [nums] by N' requires an integer.", node.line, "Evaluator");
        const len = target.value.length;
        if (len === 0) return { type: "list", value: [], displayValue: "[]" };
        const shift = ((amt.value % len) + len) % len;
        const rotated = [...target.value.slice(shift), ...target.value.slice(0, shift)].map(cloneValue);
        return { type: "list", value: rotated, displayValue: formatRuntimeValue({ type: "list", value: rotated }) };
      }
      case "FIND_FIRST_WHERE": {
        const iterVal = await evalExpr(node.iterNode, scope);
        if (iterVal.type !== "list" && iterVal.type !== "set" && iterVal.type !== "str") {
          throw new LanguageError(`'find first ... in ... where ...' requires a list, set, or string (got '${iterVal.type}').`, node.line, "Evaluator");
        }
        const items: RuntimeValue[] =
          iterVal.type === "str"
            ? Array.from(iterVal.value, (ch) => ({ type: "str" as const, value: ch, displayValue: ch }))
            : iterVal.value;
        const childScope: Scope = { vars: new Map(), parent: scope };
        for (const item of items) {
          await tick();
          writeVariable(childScope, node.varName, cloneValue(item));
          if (BOOL_MODE.isTruthy(await evalExpr(node.condNode, childScope))) {
            return cloneValue(item);
          }
        }
        return { type: "nothing", value: null, displayValue: "nothing" };
      }
      case "NEW_LIST_FILLED": {
        const sz = await evalExpr(node.sizeNode, scope);
        const fill = await evalExpr(node.fillNode, scope);
        if (sz.type !== "int" || sz.value < 0) throw new LanguageError("'new list of size N filled with V' requires a non-negative integer size.", node.line, "Evaluator");
        const arr: RuntimeValue[] = [];
        for (let i = 0; i < sz.value; i++) arr.push(deepCopyValue(fill));
        return { type: "list", value: arr, displayValue: formatRuntimeValue({ type: "list", value: arr }) };
      }
      case "NEW_GRID_FILLED": {
        const rows = await evalExpr(node.rowsNode, scope);
        const cols = await evalExpr(node.colsNode, scope);
        const fill = await evalExpr(node.fillNode, scope);
        if (rows.type !== "int" || rows.value < 0 || cols.type !== "int" || cols.value < 0) {
          throw new LanguageError("'new grid R by C filled with V' requires non-negative integers for rows and columns.", node.line, "Evaluator");
        }
        const grid: RuntimeValue[] = [];
        for (let r = 0; r < rows.value; r++) {
          const rowArr: RuntimeValue[] = [];
          for (let c = 0; c < cols.value; c++) rowArr.push(deepCopyValue(fill));
          grid.push({ type: "list", value: rowArr, displayValue: formatRuntimeValue({ type: "list", value: rowArr }) });
        }
        return { type: "list", value: grid, displayValue: formatRuntimeValue({ type: "list", value: grid }) };
      }
      case "ROW_OF": {
        const rVal = await evalExpr(node.rowNode, scope);
        const grid = await evalExpr(node.target, scope);
        if (grid.type === "table") {
          const idx = resolveIndex(grid.value.rows.length, rVal, "table", node.line);
          return rowToDict(grid.value, idx);
        }
        if (grid.type !== "list") throw new LanguageError(`'row N of [grid]' requires a list or table (got '${grid.type}').`, node.line, "Evaluator");
        const idx = resolveIndex(grid.value.length, rVal, "grid", node.line);
        return cloneValue(grid.value[idx]);
      }
      case "SIZE_OF": {
        const grid = await evalExpr(node.target, scope);
        if (grid.type === "table") {
          const rowCount = grid.value.rows.length;
          const colCount = grid.value.columns.length;
          const out: RuntimeValue[] = [
            { type: "int", value: rowCount, displayValue: String(rowCount) },
            { type: "int", value: colCount, displayValue: String(colCount) },
          ];
          return { type: "list", value: out, displayValue: `[${rowCount}, ${colCount}]` };
        }
        if (grid.type !== "list") throw new LanguageError(`'size of [grid]' requires a 2D list or table (got '${grid.type}').`, node.line, "Evaluator");
        const rowCount = grid.value.length;
        if (rowCount === 0) {
          const out: RuntimeValue[] = [
            { type: "int", value: 0, displayValue: "0" },
            { type: "int", value: 0, displayValue: "0" },
          ];
          return { type: "list", value: out, displayValue: "[0, 0]" };
        }
        let colCount = -1;
        for (const r of grid.value) {
          if (r.type !== "list") throw new LanguageError("'size of [grid]' requires every row to be a list.", node.line, "Evaluator");
          if (colCount === -1) colCount = r.value.length;
          else if (r.value.length !== colCount) throw new LanguageError("'size of [grid]' failed: rows have different lengths.", node.line, "Evaluator");
        }
        const out: RuntimeValue[] = [
          { type: "int", value: rowCount, displayValue: String(rowCount) },
          { type: "int", value: colCount, displayValue: String(colCount) },
        ];
        return { type: "list", value: out, displayValue: `[${rowCount}, ${colCount}]` };
      }
      case "PRODUCT_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "set") throw new LanguageError(`'product of' requires a list or set (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) throw new LanguageError("Cannot compute 'product of' an empty list.", node.line, "Evaluator");
        let prod = 1;
        let hasFloat = false;
        for (const item of t.value) {
          if (!isNumeric(item)) throw new LanguageError("'product of' requires all items to be numbers.", node.line, "Evaluator");
          if (item.type === "float") hasFloat = true;
          prod *= item.value;
        }
        const clean = prod === 0 ? 0 : prod;
        const dt = hasFloat || !Number.isInteger(clean) ? "float" : "int";
        return { type: dt, value: clean, displayValue: formatDisplayValue(dt, clean) };
      }
      case "MEDIAN_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "set") throw new LanguageError(`'median of' requires a list or set (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) throw new LanguageError("Cannot compute 'median of' an empty list.", node.line, "Evaluator");
        const nums: number[] = [];
        for (const item of t.value) {
          if (!isNumeric(item)) throw new LanguageError("'median of' requires all items to be numbers.", node.line, "Evaluator");
          nums.push(item.value);
        }
        nums.sort((a, b) => a - b);
        const mid = Math.floor(nums.length / 2);
        const val = nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        const dt = Number.isInteger(val) && Number.isSafeInteger(val) ? "int" : "float";
        return { type: dt, value: val, displayValue: formatDisplayValue(dt, val) };
      }
      case "MOST_COMMON_IN": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'most common in' requires a list (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) throw new LanguageError("Cannot find 'most common in' an empty list.", node.line, "Evaluator");
        let bestItem = t.value[0];
        let bestCount = 0;
        for (let i = 0; i < t.value.length; i++) {
          let c = 0;
          for (let j = 0; j < t.value.length; j++) {
            if (valuesEqual(t.value[i], t.value[j])) c++;
          }
          if (c > bestCount) {
            bestCount = c;
            bestItem = t.value[i];
          }
        }
        return cloneValue(bestItem);
      }
      case "RUNNING_TOTAL_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'running total of' requires a list (got '${t.type}').`, node.line, "Evaluator");
        let acc = 0;
        let hasFloat = false;
        const out: RuntimeValue[] = [];
        for (const item of t.value) {
          if (!isNumeric(item)) throw new LanguageError("'running total of' requires all items to be numbers.", node.line, "Evaluator");
          if (item.type === "float") hasFloat = true;
          acc += item.value;
          const dt = hasFloat || !Number.isInteger(acc) ? "float" : "int";
          out.push({ type: dt, value: acc, displayValue: formatDisplayValue(dt, acc) });
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }
      case "TEXT_OP": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "str") throw new LanguageError(`'${node.op}' requires text (got '${t.type}').`, node.line, "Evaluator");
        if (node.op === "uppercase") {
          const s = t.value.toUpperCase();
          return { type: "str", value: s, displayValue: s };
        }
        if (node.op === "lowercase") {
          const s = t.value.toLowerCase();
          return { type: "str", value: s, displayValue: s };
        }
        if (node.op === "trimmed") {
          const s = t.value.trim();
          return { type: "str", value: s, displayValue: s };
        }
        if (node.op === "words") {
          const parts = t.value.trim() ? t.value.trim().split(/\s+/) : [];
          const items: RuntimeValue[] = parts.map((p) => ({ type: "str", value: p, displayValue: p }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        if (node.op === "characters") {
          const items: RuntimeValue[] = Array.from(t.value, (ch) => ({ type: "str", value: ch, displayValue: ch }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        const lineItems: RuntimeValue[] = t.value.split(/\r?\n/).map((ln) => ({ type: "str", value: ln, displayValue: ln }));
        return { type: "list", value: lineItems, displayValue: formatRuntimeValue({ type: "list", value: lineItems }) };
      }
      case "BINARY_CHECK": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (node.op === "starts with" || node.op === "ends with" || node.op === "contains") {
          if (left.type !== "str" || right.type !== "str") {
            throw new LanguageError(`'${node.op}' requires text on both sides (got '${left.type}' and '${right.type}').`, node.line, "Evaluator");
          }
          const ok =
            node.op === "starts with"
              ? left.value.startsWith(right.value)
              : node.op === "ends with"
                ? left.value.endsWith(right.value)
                : left.value.includes(right.value);
          return BOOL_MODE.make(ok);
        }
        if (!isNumeric(left) || !isNumeric(right)) {
          throw new LanguageError(`'${node.op}' requires numbers on both sides.`, node.line, "Evaluator");
        }
        if (right.value === 0) throw new LanguageError("Cannot check divisibility by zero.", node.line, "Evaluator");
        const div = left.value % right.value === 0;
        return BOOL_MODE.make(node.op === "is divisible by" ? div : !div);
      }
      case "MATH_UNARY": {
        const v = await evalExpr(node.target, scope);
        if (!isNumeric(v)) throw new LanguageError(`'${node.op} of' requires a number (got '${v.type}').`, node.line, "Evaluator");
        const res = node.op === "floor" ? Math.floor(v.value) : node.op === "ceiling" ? Math.ceil(v.value) : v.value > 0 ? 1 : v.value < 0 ? -1 : 0;
        return { type: "int", value: res === 0 ? 0 : res, displayValue: String(res === 0 ? 0 : res) };
      }
      case "LOG_OF": {
        const v = await evalExpr(node.valueNode, scope);
        if (!isNumeric(v)) throw new LanguageError(`'log of' requires a number (got '${v.type}').`, node.line, "Evaluator");
        if (v.value <= 0) throw new LanguageError("'log of' requires a positive number.", node.line, "Evaluator");
        let res: number;
        if (node.baseNode) {
          const b = await evalExpr(node.baseNode, scope);
          if (!isNumeric(b) || b.value <= 0 || b.value === 1) {
            throw new LanguageError("Log base must be a positive number other than 1.", node.line, "Evaluator");
          }
          res = Math.log(v.value) / Math.log(b.value);
        } else {
          res = Math.log(v.value);
        }
        // Clean floating-point artifacts like log(1000)/log(10) = 2.9999999999999996
        const nearInt = Math.round(res);
        if (Math.abs(res - nearInt) < 1e-12 && Number.isSafeInteger(nearInt)) {
          return { type: "int", value: nearInt, displayValue: String(nearInt) };
        }
        return { type: "float", value: res, displayValue: formatDisplayValue("float", res) };
      }
      case "PERCENT_OF": {
        const pct = await evalExpr(node.pctNode, scope);
        const tot = await evalExpr(node.totalNode, scope);
        if (!isNumeric(pct) || !isNumeric(tot)) throw new LanguageError("'percent of' requires numbers.", node.line, "Evaluator");
        const res = (pct.value / 100) * tot.value;
        const clean = res === 0 ? 0 : res;
        if (Number.isInteger(clean) && Number.isSafeInteger(clean)) return { type: "int", value: clean, displayValue: String(clean) };
        return { type: "float", value: clean, displayValue: formatDisplayValue("float", clean) };
      }
      case "LCM_OF": {
        const a = await evalExpr(node.a, scope);
        const b = await evalExpr(node.b, scope);
        if (a.type !== "int" || b.type !== "int") throw new LanguageError("'lcm of' requires two integers.", node.line, "Evaluator");
        const res = computeLcm(a.value, b.value);
        return { type: "int", value: res, displayValue: String(res) };
      }
      case "SUM_OF_DIGITS": {
        const n = await evalExpr(node.n, scope);
        if (n.type !== "int") throw new LanguageError("'sum of digits of' requires an integer.", node.line, "Evaluator");
        const s = String(Math.abs(n.value)).split("").reduce((acc, d) => acc + Number(d), 0);
        return { type: "int", value: s, displayValue: String(s) };
      }
      case "BINARY_OF": {
        const n = await evalExpr(node.n, scope);
        if (n.type !== "int") throw new LanguageError("'binary of' requires an integer.", node.line, "Evaluator");
        const s = n.value < 0 ? `-${Math.abs(n.value).toString(2)}` : n.value.toString(2);
        return { type: "str", value: s, displayValue: s };
      }
      case "FROM_BINARY": {
        const t = await evalExpr(node.textNode, scope);
        if (t.type !== "str") throw new LanguageError("'from binary' requires text.", node.line, "Evaluator");
        const cleaned = t.value.trim();
        if (!/^-?[01]+$/.test(cleaned)) {
          throw new LanguageError(`Invalid binary text '${t.value}'. Only 0 and 1 are allowed.`, node.line, "Evaluator");
        }
        const neg = cleaned.startsWith("-");
        const val = parseInt(neg ? cleaned.slice(1) : cleaned, 2) * (neg ? -1 : 1);
        return { type: "int", value: val === 0 ? 0 : val, displayValue: String(val === 0 ? 0 : val) };
      }
      case "REVERSED_COPY": {
        const v = await evalExpr(node.target, scope);
        if (v.type === "str") {
          const rev = Array.from(v.value).reverse().join("");
          return { type: "str", value: rev, displayValue: rev };
        }
        if (v.type === "list") {
          const copied = v.value.map(cloneValue).reverse();
          return { type: "list", value: copied, displayValue: formatRuntimeValue({ type: "list", value: copied }) };
        }
        throw new LanguageError(`'reversed' requires a list or string (got '${v.type}').`, node.line, "Evaluator");
      }
      case "NUMBERS_FROM":
        return makeInclusiveRange(await evalExpr(node.start, scope), await evalExpr(node.end, scope), node.line);
      case "RAND_INT_FROM":
        return callSimpleBuiltin("randint", [await evalExpr(node.start, scope), await evalExpr(node.end, scope)], node.line)!;
      case "RAND_NUM_FROM":
        return callSimpleBuiltin("random", [await evalExpr(node.start, scope), await evalExpr(node.end, scope)], node.line)!;
      case "CONVERT_AS": {
        const v = await evalExpr(node.valueNode, scope);
        if (node.kind === "text") return asTextWithHook(v, node.line);
        return convertByKind(v, node.kind, node.line, false);
      }
      case "ROUND_TO": {
        const val = await evalExpr(node.valueNode, scope);
        const places = await evalExpr(node.placesNode, scope);
        if (!isNumeric(val)) throw new LanguageError(`'round' requires a number (got '${val.type}').`, node.line, "Evaluator");
        if (places.type !== "int" || places.value < 0) {
          throw new LanguageError("'round [x] to N places' requires a non-negative integer for places.", node.line, "Evaluator");
        }
        const factor = Math.pow(10, places.value);
        const rounded = Math.round(val.value * factor) / factor;
        const clean = rounded === 0 ? 0 : rounded;
        if (places.value === 0) return { type: "int", value: clean, displayValue: String(clean) };
        return { type: "float", value: clean, displayValue: formatDisplayValue("float", clean) };
      }
      case "SQRT": {
        const val = await evalExpr(node.operand, scope);
        if (!isNumeric(val)) throw new LanguageError(`'square root of' requires a number (got '${val.type}').`, node.line, "Evaluator");
        if (val.value < 0) throw new LanguageError("Cannot take the square root of a negative number.", node.line, "Evaluator");
        const res = Math.sqrt(val.value);
        if (Number.isInteger(res) && Number.isSafeInteger(res)) return { type: "int", value: res, displayValue: String(res) };
        return { type: "float", value: res, displayValue: formatDisplayValue("float", res) };
      }
      case "SQUARED": {
        const val = await evalExpr(node.operand, scope);
        if (!isNumeric(val)) throw new LanguageError(`'squared' requires a number (got '${val.type}').`, node.line, "Evaluator");
        const res = val.value * val.value;
        return { type: val.type, value: res, displayValue: formatDisplayValue(val.type, res) };
      }

      case "NUMBER_PROP": {
        const val = await evalExpr(node.operand, scope);
        // Type checks work on any value
        if (node.op === "is integer") return BOOL_MODE.make(val.type === "int");
        if (node.op === "is not integer") return BOOL_MODE.make(val.type !== "int");
        if (node.op === "is decimal") return BOOL_MODE.make(val.type === "float");
        if (node.op === "is not decimal") return BOOL_MODE.make(val.type !== "float");
        if (node.op === "is number") return BOOL_MODE.make(val.type === "int" || val.type === "float");
        if (node.op === "is not number") return BOOL_MODE.make(val.type !== "int" && val.type !== "float");
        if (node.op === "is text") return BOOL_MODE.make(val.type === "str");
        if (node.op === "is not text") return BOOL_MODE.make(val.type !== "str");
        if (node.op === "is list") return BOOL_MODE.make(val.type === "list");
        if (node.op === "is not list") return BOOL_MODE.make(val.type !== "list");
        if (node.op === "is set") return BOOL_MODE.make(val.type === "set");
        if (node.op === "is not set") return BOOL_MODE.make(val.type !== "set");
        if (node.op === "is dictionary") return BOOL_MODE.make(val.type === "dict");
        if (node.op === "is not dictionary") return BOOL_MODE.make(val.type !== "dict");
        if (node.op === "is nothing") return BOOL_MODE.make(val.type === "nothing");
        if (node.op === "is not nothing") return BOOL_MODE.make(val.type !== "nothing");
        if (node.op === "is palindrome" || node.op === "is not palindrome") {
          if (val.type !== "str") throw new LanguageError(`'${node.op}' requires text (got '${val.type}').`, node.line, "Evaluator");
          const cleaned = val.value.toLowerCase().replace(/[^a-z0-9]/g, "");
          const isPal = cleaned === Array.from(cleaned).reverse().join("");
          return BOOL_MODE.make(node.op === "is palindrome" ? isPal : !isPal);
        }
        if (node.op === "is positive" || node.op === "is not positive") {
          if (!isNumeric(val)) throw new LanguageError(`'${node.op}' requires a number (got '${val.type}').`, node.line, "Evaluator");
          return BOOL_MODE.make(node.op === "is positive" ? val.value > 0 : val.value <= 0);
        }
        if (node.op === "is negative" || node.op === "is not negative") {
          if (!isNumeric(val)) throw new LanguageError(`'${node.op}' requires a number (got '${val.type}').`, node.line, "Evaluator");
          return BOOL_MODE.make(node.op === "is negative" ? val.value < 0 : val.value >= 0);
        }
        if (node.op === "is whole" || node.op === "is not whole") {
          if (!isNumeric(val)) throw new LanguageError(`'${node.op}' requires a number (got '${val.type}').`, node.line, "Evaluator");
          const isWh = Number.isInteger(val.value);
          return BOOL_MODE.make(node.op === "is whole" ? isWh : !isWh);
        }
        if (val.type !== "int") throw new LanguageError(`'${node.op}' requires an integer (got '${val.type}').`, node.line, "Evaluator");
        if (node.op === "is even") return BOOL_MODE.make(val.value % 2 === 0);
        if (node.op === "is not even") return BOOL_MODE.make(val.value % 2 !== 0);
        if (node.op === "is odd") return BOOL_MODE.make(Math.abs(val.value % 2) === 1);
        if (node.op === "is not odd") return BOOL_MODE.make(Math.abs(val.value % 2) !== 1);
        if (node.op === "is prime") return BOOL_MODE.make(isPrimeInt(val.value));
        return BOOL_MODE.make(!isPrimeInt(val.value));
      }

      case "BETWEEN": {
        const v = await evalExpr(node.value, scope);
        const lo = await evalExpr(node.lo, scope);
        const hi = await evalExpr(node.hi, scope);
        if (!isNumeric(v) || !isNumeric(lo) || !isNumeric(hi)) throw new LanguageError("'between' requires numbers.", node.line, "Evaluator");
        return BOOL_MODE.make(v.value >= lo.value && v.value <= hi.value);
      }

      case "FIRST_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "str") throw new LanguageError(`'first of' requires a list or string (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) throw new LanguageError(`Cannot get 'first of' an empty ${t.type === "list" ? "list" : "string"}.`, node.line, "Evaluator");
        return t.type === "list" ? cloneValue(t.value[0]) : { type: "str", value: t.value[0], displayValue: t.value[0] };
      }

      case "LAST_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "str") throw new LanguageError(`'last of' requires a list or string (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) throw new LanguageError(`Cannot get 'last of' an empty ${t.type === "list" ? "list" : "string"}.`, node.line, "Evaluator");
        return t.type === "list"
          ? cloneValue(t.value[t.value.length - 1])
          : { type: "str", value: t.value[t.value.length - 1], displayValue: t.value[t.value.length - 1] };
      }

      case "EMPTY_CHECK": {
        const t = await evalExpr(node.target, scope);
        const dsa = unwrapDsa(t);
        if (dsa) return BOOL_MODE.make(dsaLength(dsa) === 0);
        if (t.type !== "list" && t.type !== "str" && t.type !== "set" && t.type !== "dict") {
          throw new LanguageError(`'empty' requires a list, set, dictionary, string, or data structure (got '${t.type}').`, node.line, "Evaluator");
        }
        return BOOL_MODE.make(t.value.length === 0);
      }

      case "FIND_IN":
      case "FIND_ALL_IN":
      case "COUNT_IN": {
        const needle = await evalExpr(node.needle, scope);
        const container = await evalExpr(node.target, scope);

        if (container.type === "set") {
          if (node.type === "COUNT_IN") {
            if (needle.type === "list" || needle.type === "set" || needle.type === "dict") {
              return { type: "int", value: 0, displayValue: "0" };
            }
            const has = container.keys.has(hashableKey(needle, "Set lookup value", node.line));
            return { type: "int", value: has ? 1 : 0, displayValue: has ? "1" : "0" };
          }
          throw new LanguageError("Sets have no positions — use 'in' to check if an item is in a set (example: x in [s]).", node.line, "Evaluator");
        }

        if (container.type === "dict") {
          if (node.type === "FIND_IN") {
            throw new LanguageError("Single 'find' cannot be used on a dictionary. Use 'find all [value] in [dict]' to get matching keys, or 'value of [key] in [dict] otherwise [default]'.", node.line, "Evaluator");
          }
          const matchingKeys: RuntimeValue[] = [];
          for (const entry of container.value) {
            if (valuesEqual(entry.value, needle)) matchingKeys.push(cloneValue(entry.key));
          }
          if (node.type === "COUNT_IN") {
            return { type: "int", value: matchingKeys.length, displayValue: String(matchingKeys.length) };
          }
          return { type: "list", value: matchingKeys, displayValue: formatRuntimeValue({ type: "list", value: matchingKeys }) };
        }

        if (container.type === "list") {
          const positions: number[] = [];
          for (let i = 0; i < container.value.length; i++) {
            if (valuesEqual(container.value[i], needle)) {
              positions.push(i + 1);
              if (node.type === "FIND_IN") return { type: "int", value: i + 1, displayValue: String(i + 1) };
            }
          }
          if (node.type === "FIND_IN") return { type: "int", value: 0, displayValue: "0" };
          if (node.type === "COUNT_IN") return { type: "int", value: positions.length, displayValue: String(positions.length) };
          const items: RuntimeValue[] = positions.map((p) => ({ type: "int", value: p, displayValue: String(p) }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }

        if (container.type === "str") {
          if (needle.type !== "str") throw new LanguageError("Searching a string requires a string value.", node.line, "Evaluator");
          if (needle.value === "") throw new LanguageError("Cannot search for an empty string.", node.line, "Evaluator");
          const positions: number[] = [];
          let fromIdx = 0;
          while (true) {
            const idx = container.value.indexOf(needle.value, fromIdx);
            if (idx === -1) break;
            positions.push(idx + 1);
            if (node.type === "FIND_IN") return { type: "int", value: idx + 1, displayValue: String(idx + 1) };
            fromIdx = idx + needle.value.length;
          }
          if (node.type === "FIND_IN") return { type: "int", value: 0, displayValue: "0" };
          if (node.type === "COUNT_IN") return { type: "int", value: positions.length, displayValue: String(positions.length) };
          const items: RuntimeValue[] = positions.map((p) => ({ type: "int", value: p, displayValue: String(p) }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }

        throw new LanguageError(`Cannot search in a '${container.type}' value.`, node.line, "Evaluator");
      }

      case "REPLACE_ALL_STR": {
        const oldVal = await evalExpr(node.oldNode, scope);
        const newVal = await evalExpr(node.newNode, scope);
        const targetVal = await evalExpr(node.target, scope);
        if (targetVal.type !== "str" || oldVal.type !== "str" || newVal.type !== "str") {
          throw new LanguageError("'replace all ... with ... in ...' requires strings.", node.line, "Evaluator");
        }
        const replaced = targetVal.value.split(oldVal.value).join(newVal.value);
        return { type: "str", value: replaced, displayValue: replaced };
      }

      case "TAKE_KW": {
        const nVal = await evalExpr(node.countNode, scope);
        const target = await evalExpr(node.target, scope);
        if (nVal.type !== "int" || nVal.value < 0) throw new LanguageError(`'take ${node.side}' requires a non-negative integer.`, node.line, "Evaluator");
        if (target.type !== "list" && target.type !== "str") throw new LanguageError(`'take ${node.side}' requires a list or string.`, node.line, "Evaluator");
        if (node.side === "first") {
          if (target.type === "str") {
            const s = target.value.slice(0, nVal.value);
            return { type: "str", value: s, displayValue: s };
          }
          const items = target.value.slice(0, nVal.value).map(cloneValue);
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        const start = Math.max(0, target.value.length - nVal.value);
        if (target.type === "str") {
          const s = target.value.slice(start);
          return { type: "str", value: s, displayValue: s };
        }
        const items = target.value.slice(start).map(cloneValue);
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "SKIP_FIRST_KW": {
        const nVal = await evalExpr(node.countNode, scope);
        const target = await evalExpr(node.target, scope);
        if (nVal.type !== "int" || nVal.value < 0) throw new LanguageError("'drop first' requires a non-negative integer.", node.line, "Evaluator");
        if (target.type !== "list" && target.type !== "str") throw new LanguageError("'drop first' requires a list or string.", node.line, "Evaluator");
        if (target.type === "str") {
          const s = target.value.slice(nVal.value);
          return { type: "str", value: s, displayValue: s };
        }
        const items = target.value.slice(nVal.value).map(cloneValue);
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "COMPREHENSION": {
        const iterData: Array<Array<{ key: RuntimeValue; value?: RuntimeValue }>> = [];
        for (const b of node.bindings) {
          const val = await evalExpr(b.iterNode, scope);
          if (val.type === "dict") {
            iterData.push(val.value.map((e) => ({ key: e.key, value: e.value })));
          } else if (val.type === "list" || val.type === "set") {
            if (b.valueVarName) {
              throw new LanguageError(`Two loop variables '${b.varName}, ${b.valueVarName}' require a dictionary.`, node.line, "Evaluator");
            }
            iterData.push(val.value.map((item) => ({ key: item })));
          } else if (unwrapDsa(val)) {
            if (b.valueVarName) throw new LanguageError(`Two loop variables '${b.varName}, ${b.valueVarName}' require a dictionary.`, node.line, "Evaluator");
            const d = unwrapDsa(val)!;
            let items: RuntimeValue[];
            if (d.kind === "stack") items = d.items;
            else if (d.kind === "queue") items = queueToArray(d);
            else if (d.kind === "deque") items = dequeToArray(d);
            else if (d.kind === "linkedList") items = linkedListToArray(d);
            else if (d.kind === "minHeap" || d.kind === "maxHeap") items = d.entries.map((e) => e.value);
            else if (d.kind === "tree") items = treeTraversal(d, "inorder");
            else if (d.kind === "graph" || d.kind === "directedGraph") items = Array.from(d.nodeValues.values());
            else if (d.kind === "trie") items = trieWordsWithPrefix(d, "").map((w) => ({ type: "str", value: w, displayValue: w }));
            else throw new LanguageError("Cannot iterate over union-find groups.", node.line, "Evaluator");
            iterData.push(items.map((item) => ({ key: item })));
          } else if (val.type === "object") {
            const hr = await invokeObjectHook(val.value, "each", [], node.line);
            if (!hr.found) {
              throw new LanguageError(`Cannot loop over '${val.value.classDef.name}'. Define 'when each()' on '${val.value.classDef.name}'.`, node.line, "Evaluator");
            }
            const items: RuntimeValue[] = [];
            if (hr.value.type === "list") items.push(...hr.value.value);
            else if (hr.value.type === "generator") {
              while (true) {
                const st = await hr.value.value.pullNext();
                if (st.done) break;
                items.push(st.value);
              }
            } else {
              throw new LanguageError(
                `'when each()' hook on '${val.value.classDef.name}' must return a list or generator, got '${typeNameOf(hr.value)}'.`,
                hr.hookLine,
                "Evaluator",
                "type",
              );
            }
            iterData.push(items.map((item) => ({ key: item })));
          } else if (val.type === "str") {
            if (b.valueVarName) {
              throw new LanguageError(`Two loop variables '${b.varName}, ${b.valueVarName}' require a dictionary.`, node.line, "Evaluator");
            }
            iterData.push(Array.from(val.value, (ch) => ({ key: { type: "str", value: ch, displayValue: ch } })));
          } else {
            throw new LanguageError(`'each' requires a list, set, dictionary, or string (got '${val.type}').`, node.line, "Evaluator");
          }
        }
        const len = Math.min(...iterData.map((l) => l.length));
        const result: RuntimeValue[] = [];
        const localScope: Scope = { vars: new Map(), parent: scope };
        try {
          for (let i = 0; i < len; i++) {
            await tick();
            for (let bIdx = 0; bIdx < node.bindings.length; bIdx++) {
              const b = node.bindings[bIdx];
              const row = iterData[bIdx][i];
              writeVariable(localScope, b.varName, cloneValue(row.key));
              if (b.valueVarName && row.value) writeVariable(localScope, b.valueVarName, cloneValue(row.value));
            }
            if (node.whereNode && !BOOL_MODE.isTruthy(await evalExpr(node.whereNode, localScope))) continue;
            if (node.giveNode) result.push(cloneValue(await evalExpr(node.giveNode, localScope)));
            else result.push(cloneValue(iterData[0][i].key));
          }
        } finally {
          for (const cell of localScope.vars.values()) memory.delete(cell.address);
        }
        return { type: "list", value: result, displayValue: formatRuntimeValue({ type: "list", value: result }) };
      }

      case "ANY_WHERE":
      case "ALL_WHERE": {
        const iterVal = await evalExpr(node.iterNode, scope);
        let items: RuntimeValue[];
        if (iterVal.type === "list" || iterVal.type === "set") items = iterVal.value;
        else if (iterVal.type === "dict") items = iterVal.value.map((e) => e.key);
        else if (iterVal.type === "str") items = Array.from(iterVal.value, (ch) => ({ type: "str", value: ch, displayValue: ch }));
        else throw new LanguageError(`'${node.type === "ANY_WHERE" ? "any" : "all"}' requires a list, set, dictionary, or string.`, node.line, "Evaluator");

        const localScope: Scope = { vars: new Map(), parent: scope };
        try {
          for (const item of items) {
            await tick();
            writeVariable(localScope, node.varName, cloneValue(item));
            const truth = BOOL_MODE.isTruthy(await evalExpr(node.condNode, localScope));
            if (node.type === "ANY_WHERE" && truth) return BOOL_MODE.make(true);
            if (node.type === "ALL_WHERE" && !truth) return BOOL_MODE.make(false);
          }
        } finally {
          for (const cell of localScope.vars.values()) memory.delete(cell.address);
        }
        return BOOL_MODE.make(node.type === "ALL_WHERE");
      }

      case "FLATTEN": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'flatten' requires a list (got '${t.type}').`, node.line, "Evaluator");
        const out: RuntimeValue[] = [];
        for (const item of t.value) {
          if (item.type === "list") {
            for (const inner of item.value) out.push(cloneValue(inner));
          } else out.push(cloneValue(item));
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "TRANSPOSE": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'transpose' requires a 2D list (got '${t.type}').`, node.line, "Evaluator");
        if (t.value.length === 0) return { type: "list", value: [], displayValue: "[]" };
        let colCount = -1;
        for (let r = 0; r < t.value.length; r++) {
          const row = t.value[r];
          if (row.type !== "list") throw new LanguageError(`'transpose' requires every row to be a list (row ${r + 1} is '${row.type}').`, node.line, "Evaluator");
          if (colCount === -1) colCount = row.value.length;
          else if (row.value.length !== colCount) {
            throw new LanguageError(`Cannot transpose: rows have different lengths (row 1 has ${colCount}, row ${r + 1} has ${row.value.length}).`, node.line, "Evaluator");
          }
        }
        const result: RuntimeValue[] = [];
        for (let c = 0; c < colCount; c++) {
          const newRow: RuntimeValue[] = [];
          for (let r = 0; r < t.value.length; r++) {
            const row = t.value[r] as Extract<RuntimeValue, { type: "list" }>;
            newRow.push(cloneValue(row.value[c]));
          }
          result.push({ type: "list", value: newRow, displayValue: formatRuntimeValue({ type: "list", value: newRow }) });
        }
        return { type: "list", value: result, displayValue: formatRuntimeValue({ type: "list", value: result }) };
      }

      case "COLUMN_OF": {
        const colVal = await evalExpr(node.colNode, scope);
        const grid = await evalExpr(node.target, scope);
        if (grid.type === "table") {
          const colName = formatRuntimeValue(colVal, false);
          const ci = getTableColIndex(grid.value, colName, node.line);
          const out = grid.value.rows.map((r) => cloneValue(r[ci] ?? { type: "nothing", value: null, displayValue: "nothing" }));
          return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
        }
        if (grid.type !== "list") throw new LanguageError(`'column' requires a 2D list or table (got '${grid.type}').`, node.line, "Evaluator");
        const out: RuntimeValue[] = [];
        for (let r = 0; r < grid.value.length; r++) {
          const row = grid.value[r];
          if (row.type !== "list") throw new LanguageError(`'column' requires every row to be a list (row ${r + 1} is '${row.type}').`, node.line, "Evaluator");
          const idx = resolveIndex(row.value.length, colVal, `row ${r + 1}`, node.line);
          out.push(cloneValue(row.value[idx]));
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "UNIQUE": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list") throw new LanguageError(`'unique' requires a list (got '${t.type}').`, node.line, "Evaluator");
        const out: RuntimeValue[] = [];
        for (const item of t.value) {
          if (!out.some((existing) => valuesEqual(existing, item))) out.push(cloneValue(item));
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "JOIN_WITH": {
        const listVal = await evalExpr(node.target, scope);
        const sepVal = await evalExpr(node.sepNode, scope);
        if (listVal.type !== "list" && listVal.type !== "set") throw new LanguageError(`'join' requires a list or set (got '${listVal.type}').`, node.line, "Evaluator");
        if (sepVal.type !== "str") throw new LanguageError(`'join ... with ...' requires a string separator (got '${sepVal.type}').`, node.line, "Evaluator");
        const joined = listVal.value.map((item) => formatRuntimeValue(item, false)).join(sepVal.value);
        return { type: "str", value: joined, displayValue: joined };
      }

      case "SPLIT_BY": {
        const strVal = await evalExpr(node.target, scope);
        const sepVal = await evalExpr(node.sepNode, scope);
        if (strVal.type !== "str" || sepVal.type !== "str") throw new LanguageError("'split ... by ...' requires two strings.", node.line, "Evaluator");
        const parts = sepVal.value === "" ? Array.from(strVal.value) : strVal.value.split(sepVal.value);
        const items: RuntimeValue[] = parts.map((s) => ({ type: "str", value: s, displayValue: s }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "ZIP_AND": {
        const a = await evalExpr(node.left, scope);
        const b = await evalExpr(node.right, scope);
        if (a.type !== "list" || b.type !== "list") throw new LanguageError("'zip ... and ...' requires two lists.", node.line, "Evaluator");
        const len = Math.min(a.value.length, b.value.length);
        const out: RuntimeValue[] = [];
        for (let i = 0; i < len; i++) {
          const pair = [cloneValue(a.value[i]), cloneValue(b.value[i])];
          out.push({ type: "list", value: pair, displayValue: formatRuntimeValue({ type: "list", value: pair }) });
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "LOAD_SAMPLE": {
        const nameVal = await evalExpr(node.nameNode, scope);
        return makeTableValue(getSampleDataset(formatRuntimeValue(nameVal, false), node.line));
      }
      case "LOAD_CSV_FILE": {
        if (!onPickCsv) {
          throw new LanguageError("CSV file picker is unavailable in this environment.", node.line, "Evaluator");
        }
        const csvText = await onPickCsv();
        return makeTableValue(parseCsvToTable(csvText, node.line));
      }
      case "LOAD_CSV_URL": {
        if (onConfirmImportUrl) {
          const allowed = await onConfirmImportUrl(node.url);
          if (!allowed) throw new LanguageError("Loading CSV URL was cancelled by the user.", node.line, "Evaluator");
        }
        let csvText = "";
        if (onLoadCsvUrl) {
          csvText = await onLoadCsvUrl(node.url);
        } else if (onLoadImport) {
          csvText = await onLoadImport({ target: node.url, isUrl: true, key: node.url });
        } else {
          throw new LanguageError(
            `Could not load CSV from "${node.url}". The other website may block cross-origin requests (CORS) or be unreachable.`,
            node.line,
            "Evaluator",
          );
        }
        return makeTableValue(parseCsvToTable(csvText, node.line));
      }
      case "TABLE_FROM": {
        const listVal = await evalExpr(node.listNode, scope);
        if (listVal.type !== "list") {
          throw new LanguageError(`'table from [list]' requires a list of dictionaries or objects (got '${listVal.type}').`, node.line, "Evaluator", "type");
        }
        const normalized = listVal.value.map((item) => (item.type === "object" ? objectToPublicDict(item.value, node.line) : item));
        return makeTableValue(tableFromDictList(normalized, node.line));
      }
      case "TABLE_WITH_COLS": {
        const cols: string[] = [];
        for (const cNode of node.colNodes) {
          cols.push(formatRuntimeValue(await evalExpr(cNode, scope), false));
        }
        return makeTableValue({ columns: cols, rows: [] });
      }
      case "HEAD_OF": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'head of [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const count = node.countNode ? convertToInt(await evalExpr(node.countNode, scope), node.line).value as number : 5;
        return makeTableValue({ columns: [...tbl.value.columns], rows: tbl.value.rows.slice(0, Math.max(0, count)).map((r) => r.map((c) => cloneValue(c))) });
      }
      case "TAIL_OF": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'tail of [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const count = node.countNode ? convertToInt(await evalExpr(node.countNode, scope), node.line).value as number : 5;
        const start = count <= 0 ? tbl.value.rows.length : Math.max(0, tbl.value.rows.length - count);
        return makeTableValue({ columns: [...tbl.value.columns], rows: tbl.value.rows.slice(start).map((r) => r.map((c) => cloneValue(c))) });
      }
      case "COLUMNS_OF": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'columns of [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const list: RuntimeValue[] = tbl.value.columns.map((c) => ({ type: "str", value: c, displayValue: c }));
        return { type: "list", value: list, displayValue: formatRuntimeValue({ type: "list", value: list }) };
      }
      case "DESCRIBE_TABLE": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'describe [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        return makeTableValue(describeTable(tbl.value));
      }
      case "ROWS_WHERE": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'rows of [t] where ...' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const kept: RuntimeValue[][] = [];
        for (const r of tbl.value.rows) {
          await tick();
          const rowScope: Scope = { vars: new Map(), parent: scope };
          for (let ci = 0; ci < tbl.value.columns.length; ci++) {
            const col = tbl.value.columns[ci];
            if (/^[a-z][a-zA-Z0-9]*$/.test(col)) {
              writeVariable(rowScope, col, cloneValue(r[ci] ?? { type: "nothing", value: null, displayValue: "nothing" }), { line: node.line, forceLocal: true });
            }
          }
          const keep = await evalExpr(node.condNode, rowScope);
          if (BOOL_MODE.isTruthy(keep)) kept.push(r.map((c) => cloneValue(c)));
        }
        return makeTableValue({ columns: [...tbl.value.columns], rows: kept });
      }
      case "SELECT_COLS": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'select ... from [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const colNames: string[] = [];
        const indices: number[] = [];
        for (const cn of node.colNodes) {
          const name = formatRuntimeValue(await evalExpr(cn, scope), false);
          colNames.push(name);
          indices.push(getTableColIndex(tbl.value, name, node.line));
        }
        const rows = tbl.value.rows.map((r) => indices.map((ci) => cloneValue(r[ci] ?? { type: "nothing", value: null, displayValue: "nothing" })));
        return makeTableValue({ columns: colNames, rows });
      }
      case "MISSING_IN": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'missing in [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        let miss = 0;
        for (const r of tbl.value.rows) {
          for (let ci = 0; ci < tbl.value.columns.length; ci++) {
            if (!r[ci] || r[ci].type === "nothing") miss++;
          }
        }
        return { type: "int", value: miss, displayValue: String(miss) };
      }
      case "DROP_MISSING": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'drop missing from [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const rows = tbl.value.rows
          .filter((r) => tbl.value.columns.every((_, ci) => r[ci] && r[ci].type !== "nothing"))
          .map((r) => r.map((c) => cloneValue(c)));
        return makeTableValue({ columns: [...tbl.value.columns], rows });
      }
      case "FILL_MISSING": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'fill missing in [t] with ...' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const fillVal = await evalExpr(node.fillNode, scope);
        const rows = tbl.value.rows.map((r) =>
          tbl.value.columns.map((_, ci) => (!r[ci] || r[ci].type === "nothing" ? cloneValue(fillVal) : cloneValue(r[ci]))),
        );
        return makeTableValue({ columns: [...tbl.value.columns], rows });
      }
      case "UNIQUE_VALUES_OF": {
        const colName = formatRuntimeValue(await evalExpr(node.colNode, scope), false);
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'unique values of ... in [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const ci = getTableColIndex(tbl.value, colName, node.line);
        const out: RuntimeValue[] = [];
        for (const r of tbl.value.rows) {
          const cell = r[ci] ?? { type: "nothing", value: null, displayValue: "nothing" };
          if (!out.some((e) => valuesEqual(e, cell))) out.push(cloneValue(cell));
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }
      case "REMOVE_DUPLICATES": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'remove duplicates from [t]' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const out: RuntimeValue[][] = [];
        for (const r of tbl.value.rows) {
          const dup = out.some((prev) => prev.length === r.length && prev.every((c, ci) => valuesEqual(c, r[ci])));
          if (!dup) out.push(r.map((c) => cloneValue(c)));
        }
        return makeTableValue({ columns: [...tbl.value.columns], rows: out });
      }
      case "GROUP_BY_GIVING": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'group [t] by ...' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const gCol = formatRuntimeValue(await evalExpr(node.groupColNode, scope), false);
        const gIdx = getTableColIndex(tbl.value, gCol, node.line);
        const aCol = node.aggColNode ? formatRuntimeValue(await evalExpr(node.aggColNode, scope), false) : null;
        const aIdx = aCol !== null ? getTableColIndex(tbl.value, aCol, node.line) : gIdx;
        const buckets = new Map<string, { key: RuntimeValue; vals: RuntimeValue[] }>();
        for (const r of tbl.value.rows) {
          const kv = r[gIdx] ?? { type: "nothing", value: null, displayValue: "nothing" };
          const kk = `${kv.type}:${formatRuntimeValue(kv, false)}`;
          let b = buckets.get(kk);
          if (!b) {
            b = { key: cloneValue(kv), vals: [] };
            buckets.set(kk, b);
          }
          b.vals.push(r[aIdx] ?? { type: "nothing", value: null, displayValue: "nothing" });
        }
        const outCol = node.aggOp === "count" && !aCol ? "count" : `${node.aggOp}_${aCol ?? gCol}`;
        const outRows: RuntimeValue[][] = [];
        for (const b of buckets.values()) {
          outRows.push([b.key, computeAggregate(node.aggOp, b.vals, node.line)]);
        }
        return makeTableValue({ columns: [gCol, outCol], rows: outRows });
      }
      case "COUNT_BY": {
        const tbl = await evalExpr(node.target, scope);
        if (tbl.type !== "table") throw new LanguageError(`'count [t] by ...' requires a table (got '${tbl.type}').`, node.line, "Evaluator", "type");
        const gCol = formatRuntimeValue(await evalExpr(node.groupColNode, scope), false);
        const gIdx = getTableColIndex(tbl.value, gCol, node.line);
        const buckets = new Map<string, { key: RuntimeValue; count: number }>();
        for (const r of tbl.value.rows) {
          const kv = r[gIdx] ?? { type: "nothing", value: null, displayValue: "nothing" };
          const kk = `${kv.type}:${formatRuntimeValue(kv, false)}`;
          const b = buckets.get(kk);
          if (b) b.count++;
          else buckets.set(kk, { key: cloneValue(kv), count: 1 });
        }
        const outRows: RuntimeValue[][] = [];
        for (const b of buckets.values()) {
          outRows.push([b.key, { type: "int", value: b.count, displayValue: String(b.count) }]);
        }
        return makeTableValue({ columns: [gCol, "count"], rows: outRows });
      }
      case "JOIN_TABLES": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (left.type !== "table" || right.type !== "table") {
          throw new LanguageError("'join [a] with [b] on \"id\"' requires two tables.", node.line, "Evaluator", "type");
        }
        const onCol = formatRuntimeValue(await evalExpr(node.onColNode, scope), false);
        const lIdx = getTableColIndex(left.value, onCol, node.line);
        const rIdx = getTableColIndex(right.value, onCol, node.line);
        const rKeep = right.value.columns.map((c, ci) => ({ c, ci })).filter((x) => x.ci !== rIdx);
        const cols = [...left.value.columns, ...rKeep.map((x) => (left.value.columns.includes(x.c) ? `${x.c}Right` : x.c))];
        const rows: RuntimeValue[][] = [];
        for (const lr of left.value.rows) {
          for (const rr of right.value.rows) {
            if (valuesEqual(lr[lIdx], rr[rIdx])) {
              rows.push([...lr.map((c) => cloneValue(c)), ...rKeep.map((x) => cloneValue(rr[x.ci]))]);
            }
          }
        }
        return makeTableValue({ columns: cols, rows });
      }
      case "COMBINE_ROWS": {
        const left = await evalExpr(node.left, scope);
        const right = await evalExpr(node.right, scope);
        if (left.type !== "table" || right.type !== "table") {
          throw new LanguageError("'combine rows of [a] and [b]' requires two tables.", node.line, "Evaluator", "type");
        }
        const cols = [...left.value.columns];
        for (const c of right.value.columns) {
          if (!cols.includes(c)) cols.push(c);
        }
        const alignRow = (tbl: TableData, r: RuntimeValue[]): RuntimeValue[] =>
          cols.map((c) => {
            const ci = tbl.columns.indexOf(c);
            return ci === -1 ? { type: "nothing", value: null, displayValue: "nothing" } : cloneValue(r[ci]);
          });
        const rows = [
          ...left.value.rows.map((r) => alignRow(left.value, r)),
          ...right.value.rows.map((r) => alignRow(right.value, r)),
        ];
        return makeTableValue({ columns: cols, rows });
      }

      case "GCD_OF": {
        const a = await evalExpr(node.a, scope);
        const b = await evalExpr(node.b, scope);
        if (a.type !== "int" || b.type !== "int") throw new LanguageError("'gcd of [a] and [b]' requires two integers.", node.line, "Evaluator");
        const g = computeGcd(a.value, b.value);
        return { type: "int", value: g, displayValue: String(g) };
      }

      case "FACTORIAL_OF": {
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int" || nVal.value < 0) throw new LanguageError("'factorial of [n]' requires a non-negative integer.", node.line, "Evaluator");
        const big = exactFactorial(nVal.value, node.line);
        const safe = big <= BigInt(Number.MAX_SAFE_INTEGER);
        return { type: "int", value: Number(big), big: safe ? undefined : big, displayValue: big.toString() };
      }

      // --- Phase 3 (v15): Math expressions ---
      case "CONST_E":
        return { type: "float", value: Math.E, displayValue: String(Math.E) };
      case "TRIG_OP": {
        const v = await evalExpr(node.operand, scope);
        if (!isNumeric(v)) throw new LanguageError(`'${node.op} of' requires a number (got '${v.type}').`, node.line, "Evaluator", "type");
        const x = node.degrees && (node.op === "sin" || node.op === "cos" || node.op === "tan") ? (v.value * Math.PI) / 180 : v.value;
        let out = 0;
        if (node.op === "sin") out = Math.sin(x);
        else if (node.op === "cos") out = Math.cos(x);
        else if (node.op === "tan") out = Math.tan(x);
        else if (node.op === "arcsin") out = Math.asin(x);
        else if (node.op === "arccos") out = Math.acos(x);
        else out = Math.atan(x);
        if (Number.isNaN(out)) throw new LanguageError(`'${node.op} of ${v.value}' is undefined.`, node.line, "Evaluator");
        const clean = Math.abs(out) < 1e-12 ? 0 : out;
        return { type: "float", value: clean, displayValue: formatDisplayValue("float", clean) };
      }
      case "POWER_TO": {
        const a = await evalExpr(node.base, scope);
        const b = await evalExpr(node.exp, scope);
        return applyBinaryOp("**", a, b, node.line);
      }
      case "NTH_ROOT": {
        const dVal = await evalExpr(node.degree, scope);
        const xVal = await evalExpr(node.value, scope);
        if (!isNumeric(dVal) || !isNumeric(xVal) || dVal.value === 0) {
          throw new LanguageError("'root N of [x]' requires a non-zero degree and numeric value.", node.line, "Evaluator");
        }
        const res = xVal.value < 0 && Math.abs(dVal.value % 2) === 1 ? -Math.pow(-xVal.value, 1 / dVal.value) : Math.pow(xVal.value, 1 / dVal.value);
        if (Number.isNaN(res)) throw new LanguageError("Cannot take an even root of a negative number.", node.line, "Evaluator");
        const rounded = Math.abs(res - Math.round(res)) < 1e-12 ? Math.round(res) : res;
        return { type: Number.isInteger(rounded) ? "int" : "float", value: rounded, displayValue: formatDisplayValue(Number.isInteger(rounded) ? "int" : "float", rounded) };
      }
      case "STATS_OP": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" || t.value.length === 0) throw new LanguageError(`'${node.op}' requires a non-empty list of numbers.`, node.line, "Evaluator");
        const nums = t.value.map((x) => {
          if (!isNumeric(x)) throw new LanguageError(`'${node.op}' requires all numbers (found '${x.type}').`, node.line, "Evaluator", "type");
          return x.value;
        });
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
        if (node.op === "mean") return { type: Number.isInteger(mean) ? "int" : "float", value: mean, displayValue: formatDisplayValue(Number.isInteger(mean) ? "int" : "float", mean) };
        if (node.op === "variance" || node.op === "stddev") {
          const v = nums.reduce((a, x) => a + (x - mean) ** 2, 0) / nums.length;
          const out = node.op === "variance" ? v : Math.sqrt(v);
          return { type: "float", value: out, displayValue: formatDisplayValue("float", out) };
        }
        if (node.op === "mode") {
          const counts = new Map<number, number>();
          let best = nums[0]; let bestC = 0;
          for (const x of nums) {
            const c = (counts.get(x) ?? 0) + 1;
            counts.set(x, c);
            if (c > bestC) { bestC = c; best = x; }
          }
          return { type: Number.isInteger(best) ? "int" : "float", value: best, displayValue: String(best) };
        }
        const minV = Math.min(...nums);
        const span = Math.max(...nums) - minV || 1;
        const norm: RuntimeValue[] = nums.map((x) => {
          const v = (x - minV) / span;
          return { type: "float", value: v, displayValue: formatDisplayValue("float", v) };
        });
        return { type: "list", value: norm, displayValue: formatRuntimeValue({ type: "list", value: norm }) };
      }
      case "PERCENTILE_OF": {
        const pVal = await evalExpr(node.pctNode, scope);
        const t = await evalExpr(node.target, scope);
        if (!isNumeric(pVal) || pVal.value < 0 || pVal.value > 100) throw new LanguageError("Percentile must be between 0 and 100.", node.line, "Evaluator");
        if (t.type !== "list" || t.value.length === 0) throw new LanguageError("'percentile' requires a non-empty list of numbers.", node.line, "Evaluator");
        const nums = t.value.map((x) => { if (!isNumeric(x)) throw new LanguageError("'percentile' requires numbers.", node.line, "Evaluator"); return x.value; }).sort((a, b) => a - b);
        const pos = ((nums.length - 1) * pVal.value) / 100;
        const lo = Math.floor(pos); const hi = Math.ceil(pos);
        const res = lo === hi ? nums[lo] : nums[lo] + (nums[hi] - nums[lo]) * (pos - lo);
        return { type: Number.isInteger(res) ? "int" : "float", value: res, displayValue: formatDisplayValue(Number.isInteger(res) ? "int" : "float", res) };
      }
      case "PAIR_STATS_OP": {
        const aVal = await evalExpr(node.a, scope);
        const bVal = await evalExpr(node.b, scope);
        if (aVal.type !== "list" || bVal.type !== "list" || aVal.value.length === 0 || aVal.value.length !== bVal.value.length) {
          throw new LanguageError(`'${node.op}' requires two non-empty numeric lists of equal length.`, node.line, "Evaluator");
        }
        const xs = aVal.value.map((x) => { if (!isNumeric(x)) throw new LanguageError(`'${node.op}' requires numbers.`, node.line, "Evaluator"); return x.value; });
        const ys = bVal.value.map((y) => { if (!isNumeric(y)) throw new LanguageError(`'${node.op}' requires numbers.`, node.line, "Evaluator"); return y.value; });
        if (node.op === "dotProduct") {
          const sum = xs.reduce((acc, x, i) => acc + x * ys[i], 0);
          return { type: Number.isInteger(sum) ? "int" : "float", value: sum, displayValue: String(sum) };
        }
        const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
        const my = ys.reduce((s, y) => s + y, 0) / ys.length;
        const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
        const sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
        if (node.op === "correlation") {
          const syy = ys.reduce((s, y) => s + (y - my) ** 2, 0);
          const denom = Math.sqrt(sxx * syy);
          const r = denom === 0 ? 0 : sxy / denom;
          return { type: "float", value: r, displayValue: formatDisplayValue("float", r) };
        }
        const slope = sxx === 0 ? 0 : sxy / sxx;
        const intercept = my - slope * mx;
        return makeDict([
          { key: { type: "str", value: "slope", displayValue: "slope" }, value: { type: "float", value: slope, displayValue: formatDisplayValue("float", slope) } },
          { key: { type: "str", value: "intercept", displayValue: "intercept" }, value: { type: "float", value: intercept, displayValue: formatDisplayValue("float", intercept) } },
        ], node.line);
      }
      case "PERMUTATIONS_OF": {
        const list = await evalExpr(node.target, scope);
        if (list.type !== "list") throw new LanguageError("'permutations of' requires a list.", node.line, "Evaluator");
        const k = node.takenNode ? Number((await evalExpr(node.takenNode, scope)).value) : list.value.length;
        const perms = permutations(list.value, k).map((p): RuntimeValue => ({ type: "list", value: p.map(cloneValue), displayValue: formatRuntimeValue({ type: "list", value: p }) }));
        return { type: "list", value: perms, displayValue: formatRuntimeValue({ type: "list", value: perms }) };
      }
      case "COMBINATIONS_OF": {
        const list = await evalExpr(node.target, scope);
        if (list.type !== "list") throw new LanguageError("'combinations of' requires a list.", node.line, "Evaluator");
        const k = Number((await evalExpr(node.takenNode, scope)).value);
        const combs = combinations(list.value, k).map((c): RuntimeValue => ({ type: "list", value: c.map(cloneValue), displayValue: formatRuntimeValue({ type: "list", value: c }) }));
        return { type: "list", value: combs, displayValue: formatRuntimeValue({ type: "list", value: combs }) };
      }
      case "SUBSETS_OF": {
        const list = await evalExpr(node.target, scope);
        if (list.type !== "list") throw new LanguageError("'subsets of' requires a list.", node.line, "Evaluator");
        const subs = subsets(list.value).map((s): RuntimeValue => ({ type: "list", value: s.map(cloneValue), displayValue: formatRuntimeValue({ type: "list", value: s }) }));
        return { type: "list", value: subs, displayValue: formatRuntimeValue({ type: "list", value: subs }) };
      }
      case "PAIRS_FROM": {
        const a = await evalExpr(node.a, scope);
        const b = await evalExpr(node.b, scope);
        if (a.type !== "list" || b.type !== "list") throw new LanguageError("'pairs from' requires two lists.", node.line, "Evaluator");
        const out: RuntimeValue[] = [];
        for (const x of a.value) for (const y of b.value) {
          const p = [cloneValue(x), cloneValue(y)];
          out.push({ type: "list", value: p, displayValue: formatRuntimeValue({ type: "list", value: p }) });
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }
      case "PRIME_FACTORS": {
        requireNotPracticeMode("prime factors", node.line);
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int") throw new LanguageError("'prime factors of' requires an integer.", node.line, "Evaluator");
        const fs: RuntimeValue[] = primeFactorsList(nVal.value, node.line).map((f) => ({ type: "int", value: f, displayValue: String(f) }));
        return { type: "list", value: fs, displayValue: formatRuntimeValue({ type: "list", value: fs }) };
      }
      case "NTH_FIBONACCI": {
        requireNotPracticeMode("nth fibonacci", node.line);
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int") throw new LanguageError("'nth fibonacci' requires an integer.", node.line, "Evaluator");
        const big = nthFibonacciBig(nVal.value, node.line);
        const safe = big <= BigInt(Number.MAX_SAFE_INTEGER);
        return { type: "int", value: Number(big), big: safe ? undefined : big, displayValue: big.toString() };
      }
      case "PRIMES_UP_TO": {
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int") throw new LanguageError("'primes up to' requires an integer.", node.line, "Evaluator");
        const ps: RuntimeValue[] = sievePrimes(nVal.value).map((p) => ({ type: "int", value: p, displayValue: String(p) }));
        return { type: "list", value: ps, displayValue: formatRuntimeValue({ type: "list", value: ps }) };
      }
      case "MATRIX_MUL": {
        const toMat = (v: RuntimeValue): number[][] => {
          if (v.type !== "list") throw new LanguageError("Matrix must be a 2D list of numbers.", node.line, "Evaluator");
          return v.value.map((r) => {
            if (r.type !== "list") throw new LanguageError("Matrix rows must be lists of numbers.", node.line, "Evaluator");
            return r.value.map((c) => { if (!isNumeric(c)) throw new LanguageError("Matrix cells must be numbers.", node.line, "Evaluator"); return c.value; });
          });
        };
        const res = matrixMultiply(toMat(await evalExpr(node.a, scope)), toMat(await evalExpr(node.b, scope)), node.line);
        const rows: RuntimeValue[] = res.map((r) => {
          const items: RuntimeValue[] = r.map((x) => ({ type: Number.isInteger(x) ? "int" : "float", value: x, displayValue: formatDisplayValue(Number.isInteger(x) ? "int" : "float", x) }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        });
        return { type: "list", value: rows, displayValue: formatRuntimeValue({ type: "list", value: rows }) };
      }
      case "MATRIX_UNARY": {
        const v = await evalExpr(node.target, scope);
        if (v.type !== "list") throw new LanguageError(`'${node.op} of' requires a 2D list.`, node.line, "Evaluator");
        const mat = v.value.map((r) => {
          if (r.type !== "list") throw new LanguageError("Matrix rows must be lists of numbers.", node.line, "Evaluator");
          return r.value.map((c) => { if (!isNumeric(c)) throw new LanguageError("Matrix cells must be numbers.", node.line, "Evaluator"); return c.value; });
        });
        if (node.op === "determinant") {
          const det = matrixDeterminant(mat, node.line);
          return { type: Number.isInteger(det) ? "int" : "float", value: det, displayValue: String(det) };
        }
        const inv = matrixInverse(mat, node.line);
        const rows: RuntimeValue[] = inv.map((r) => {
          const items: RuntimeValue[] = r.map((x) => ({ type: Number.isInteger(x) ? "int" : "float", value: x, displayValue: String(x) }));
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        });
        return { type: "list", value: rows, displayValue: formatRuntimeValue({ type: "list", value: rows }) };
      }
      case "IDENTITY_MATRIX": {
        const nVal = await evalExpr(node.sizeNode, scope);
        if (nVal.type !== "int" || nVal.value < 1) throw new LanguageError("'identity matrix of size' requires a positive integer.", node.line, "Evaluator");
        const rows: RuntimeValue[] = [];
        for (let i = 0; i < nVal.value; i++) {
          const r: RuntimeValue[] = Array.from({ length: nVal.value }, (_, j) => ({ type: "int", value: i === j ? 1 : 0, displayValue: i === j ? "1" : "0" }));
          rows.push({ type: "list", value: r, displayValue: formatRuntimeValue({ type: "list", value: r }) });
        }
        return { type: "list", value: rows, displayValue: formatRuntimeValue({ type: "list", value: rows }) };
      }

      // --- Phase 3 (v15): Text expressions ---
      case "REGEX_MATCHES": {
        const pat = formatRuntimeValue(await evalExpr(node.patternNode, scope), false);
        const text = formatRuntimeValue(await evalExpr(node.target, scope), false);
        return BOOL_MODE.make(buildSafeRegex(pat, "", node.line).test(text));
      }
      case "REGEX_FIND_ALL": {
        const pat = formatRuntimeValue(await evalExpr(node.patternNode, scope), false);
        const text = formatRuntimeValue(await evalExpr(node.target, scope), false);
        const matches = Array.from(text.matchAll(buildSafeRegex(pat, "g", node.line)), (m): RuntimeValue => ({ type: "str", value: m[0], displayValue: m[0] }));
        return { type: "list", value: matches, displayValue: formatRuntimeValue({ type: "list", value: matches }) };
      }
      case "REGEX_REPLACE": {
        const pat = formatRuntimeValue(await evalExpr(node.patternNode, scope), false);
        const rep = formatRuntimeValue(await evalExpr(node.replaceNode, scope), false);
        const text = formatRuntimeValue(await evalExpr(node.target, scope), false);
        const out = text.replace(buildSafeRegex(pat, "g", node.line), rep);
        return { type: "str", value: out, displayValue: out };
      }
      case "PARSE_JSON": {
        const raw = formatRuntimeValue(await evalExpr(node.target, scope), false);
        const toArios = (x: unknown): RuntimeValue => {
          if (x === null || x === undefined) return { type: "nothing", value: null, displayValue: "nothing" };
          if (typeof x === "boolean") return BOOL_MODE.make(x);
          if (typeof x === "number") return { type: Number.isInteger(x) ? "int" : "float", value: x, displayValue: String(x) };
          if (typeof x === "string") return { type: "str", value: x, displayValue: x };
          if (Array.isArray(x)) {
            const items = x.map(toArios);
            return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
          }
          if (typeof x === "object") {
            const pairs = Object.entries(x as Record<string, unknown>).map(([k, v]) => ({
              key: { type: "str" as const, value: k, displayValue: k },
              value: toArios(v),
            }));
            return makeDict(pairs, node.line);
          }
          return { type: "str", value: String(x), displayValue: String(x) };
        };
        try { return toArios(JSON.parse(raw)); }
        catch (err) { throw new LanguageError(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`, node.line, "Evaluator"); }
      }
      case "TO_JSON": {
        const v = await evalExpr(node.target, scope);
        const toJs = (val: RuntimeValue, seen = new Set<object>()): unknown => {
          if (val.type === "nothing") return null;
          if (val.type === "int" || val.type === "float" || val.type === "str" || val.type === "bool") return val.value;
          if (val.type === "list" || val.type === "set") return val.value.map((x) => toJs(x, seen));
          if (val.type === "dict") {
            const obj: Record<string, unknown> = {};
            for (const e of val.value) obj[String(e.key.value)] = toJs(e.value, seen);
            return obj;
          }
          if (val.type === "object") {
            if (seen.has(val.value)) return "<cycle>";
            seen.add(val.value);
            const obj: Record<string, unknown> = {};
            for (const fname of val.value.classDef.resolvedFieldOrder) {
              const def = val.value.classDef.resolvedFields.get(fname);
              if (def?.hidden) continue;
              const fv = val.value.fields.get(fname);
              if (fv) obj[fname] = toJs(fv, seen);
            }
            seen.delete(val.value);
            return obj;
          }
          return formatRuntimeValue(val, false);
        };
        const out = JSON.stringify(toJs(v));
        return { type: "str", value: out, displayValue: out };
      }
      case "DATE_OF": {
        const d = parseDateStr(formatRuntimeValue(await evalExpr(node.target, scope), false), node.line);
        const iso = formatDatePattern(d, "year-month-day");
        return { type: "str", value: iso, displayValue: iso };
      }
      case "DAYS_BETWEEN": {
        const d1 = parseDateStr(formatRuntimeValue(await evalExpr(node.a, scope), false), node.line);
        const d2 = parseDateStr(formatRuntimeValue(await evalExpr(node.b, scope), false), node.line);
        const diff = Math.round((d2.getTime() - d1.getTime()) / 86400000);
        return { type: "int", value: diff, displayValue: String(diff) };
      }
      case "ADD_DAYS_TO": {
        const days = Number((await evalExpr(node.daysNode, scope)).value);
        const d = parseDateStr(formatRuntimeValue(await evalExpr(node.dateNode, scope), false), node.line);
        const next = new Date(d.getTime() + days * 86400000);
        const iso = formatDatePattern(next, "year-month-day");
        return { type: "str", value: iso, displayValue: iso };
      }
      case "FORMAT_DATE": {
        const d = parseDateStr(formatRuntimeValue(await evalExpr(node.dateNode, scope), false), node.line);
        const fmt = formatRuntimeValue(await evalExpr(node.fmtNode, scope), false);
        const out = formatDatePattern(d, fmt);
        return { type: "str", value: out, displayValue: out };
      }

      // --- Phase 3 (v15): DSA expressions ---
      case "NEW_DSA": {
        let d: DsaData;
        if (node.kind === "stack") d = createStack();
        else if (node.kind === "queue") d = createQueue();
        else if (node.kind === "deque") d = createDeque();
        else if (node.kind === "minHeap") d = createHeap("minHeap");
        else if (node.kind === "maxHeap") d = createHeap("maxHeap");
        else if (node.kind === "linkedList") d = createLinkedList();
        else if (node.kind === "graph") d = createGraph(false);
        else if (node.kind === "directedGraph") d = createGraph(true);
        else if (node.kind === "tree") d = createTree();
        else d = createTrie();
        return { type: "dsa", value: d, displayValue: formatDsaValue(d) };
      }
      case "NEW_GROUPS_OF": {
        const sz = await evalExpr(node.sizeNode, scope);
        if (sz.type !== "int" || sz.value < 1) throw new LanguageError("'new groups of N' requires a positive integer.", node.line, "Evaluator");
        const uf = createUnionFind(sz.value);
        return { type: "dsa", value: uf, displayValue: formatDsaValue(uf) };
      }
      case "DSA_POP": {
        const t = await evalExpr(node.target, scope);
        const d = unwrapDsa(t);
        if (!d) throw new LanguageError(`Expected a data structure (got '${typeNameOf(t)}').`, node.line, "Evaluator");
        if (node.op === "popStack" && d.kind === "stack") {
          if (d.items.length === 0) throw new LanguageError("Cannot pop from an empty stack.", node.line, "Evaluator");
          return d.items.pop()!;
        }
        if (node.op === "dequeue" && d.kind === "queue") return queueDequeue(d, node.line);
        if (node.op === "popFront" && d.kind === "deque") return dequePopFront(d, node.line);
        if (node.op === "popBack" && d.kind === "deque") return dequePopBack(d, node.line);
        if ((node.op === "takeSmallest" && d.kind === "minHeap") || (node.op === "takeLargest" && d.kind === "maxHeap")) return heapPop(d, node.line);
        throw new LanguageError(`Operation '${node.op}' is not valid on '${d.kind}'.`, node.line, "Evaluator");
      }
      case "DSA_PEEK": {
        const t = await evalExpr(node.target, scope);
        const d = unwrapDsa(t);
        if (!d) throw new LanguageError(`Expected a data structure (got '${typeNameOf(t)}').`, node.line, "Evaluator");
        if (node.op === "topStack" && d.kind === "stack") {
          if (d.items.length === 0) throw new LanguageError("Stack is empty.", node.line, "Evaluator");
          return cloneValue(d.items[d.items.length - 1]);
        }
        if (node.op === "frontQueue" && d.kind === "queue") {
          if (d.count === 0) throw new LanguageError("Queue is empty.", node.line, "Evaluator");
          return cloneValue(d.items[d.head]!);
        }
        if ((node.op === "peekSmallest" && d.kind === "minHeap") || (node.op === "peekLargest" && d.kind === "maxHeap")) {
          if (d.entries.length === 0) throw new LanguageError("Heap is empty.", node.line, "Evaluator");
          return cloneValue(d.entries[0].value);
        }
        if (node.op === "middleList" && d.kind === "linkedList") return cloneValue(linkedListMiddle(d, node.line));
        if (node.op === "hasLoop" && d.kind === "linkedList") return BOOL_MODE.make(linkedListHasLoop(d));
        if (node.op === "heightTree" && d.kind === "tree") return { type: "int", value: treeHeight(d.root), displayValue: String(treeHeight(d.root)) };
        if ((node.op === "inorder" || node.op === "preorder" || node.op === "postorder" || node.op === "levelOrder") && d.kind === "tree") {
          const ord = node.op === "levelOrder" ? "level" : node.op;
          const items = treeTraversal(d, ord);
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        if (node.op === "nodesGraph" && (d.kind === "graph" || d.kind === "directedGraph")) {
          const items = Array.from(d.nodeValues.values()).map(cloneValue);
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        if (node.op === "edgesGraph" && (d.kind === "graph" || d.kind === "directedGraph")) {
          const items: RuntimeValue[] = [];
          const seen = new Set<string>();
          for (const [u, nbrs] of d.adj.entries()) for (const [v, w] of nbrs.entries()) {
            const ek = d.kind === "graph" ? (u < v ? `${u}|${v}` : `${v}|${u}`) : `${u}|${v}`;
            if (!seen.has(ek)) {
              seen.add(ek);
              const e: RuntimeValue[] = [d.nodeValues.get(u)!, d.nodeValues.get(v)!, { type: "int", value: w, displayValue: String(w) }];
              items.push({ type: "list", value: e, displayValue: formatRuntimeValue({ type: "list", value: e }) });
            }
          }
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        if (node.op === "groupCount" && d.kind === "unionFind") return { type: "int", value: d.groups, displayValue: String(d.groups) };
        if (node.op === "hasCycle" && (d.kind === "graph" || d.kind === "directedGraph")) return BOOL_MODE.make(graphHasCycle(d));
        if (node.op === "topoOrder" && (d.kind === "graph" || d.kind === "directedGraph")) {
          requireNotPracticeMode("topological order", node.line);
          const items = graphTopoOrder(d, node.line);
          return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
        }
        if (node.op === "connectedParts" && (d.kind === "graph" || d.kind === "directedGraph")) {
          requireNotPracticeMode("connected parts", node.line);
          const parts = graphConnectedParts(d).map((p): RuntimeValue => ({ type: "list", value: p, displayValue: formatRuntimeValue({ type: "list", value: p }) }));
          return { type: "list", value: parts, displayValue: formatRuntimeValue({ type: "list", value: parts }) };
        }
        if (node.op === "mst" && (d.kind === "graph" || d.kind === "directedGraph")) {
          requireNotPracticeMode("minimum spanning tree", node.line);
          const edges = graphMst(d, node.line).map(([u, v, w]): RuntimeValue => {
            const arr: RuntimeValue[] = [u, v, { type: "int", value: w, displayValue: String(w) }];
            return { type: "list", value: arr, displayValue: formatRuntimeValue({ type: "list", value: arr }) };
          });
          return { type: "list", value: edges, displayValue: formatRuntimeValue({ type: "list", value: edges }) };
        }
        throw new LanguageError(`Operation '${node.op}' is not valid on '${d.kind}'.`, node.line, "Evaluator");
      }
      case "DSA_GRAPH_NODE_QUERY": {
        const nv = await evalExpr(node.nodeVal, scope);
        const gv = await evalExpr(node.graphNode, scope);
        if (gv.type !== "dsa" || (gv.value.kind !== "graph" && gv.value.kind !== "directedGraph")) throw new LanguageError("Expected a graph.", node.line, "Evaluator");
        const k = nv.type === "str" ? `s:${nv.value}` : nv.type === "int" || nv.type === "float" ? `n:${nv.value}` : `o:${nv.displayValue}`;
        const gVal = gv.value;
        const nbrMap = gVal.adj.get(k);
        if (node.op === "degree") return { type: "int", value: nbrMap?.size ?? 0, displayValue: String(nbrMap?.size ?? 0) };
        const nbrs = Array.from(nbrMap?.keys() ?? []).map((nk) => cloneValue(gVal.nodeValues.get(nk)!));
        return { type: "list", value: nbrs, displayValue: formatRuntimeValue({ type: "list", value: nbrs }) };
      }
      case "DSA_SEARCH_TREE": {
        const v = await evalExpr(node.valNode, scope);
        const tv = await evalExpr(node.treeNode, scope);
        if (tv.type !== "dsa" || tv.value.kind !== "tree") throw new LanguageError("Expected a tree.", node.line, "Evaluator");
        return BOOL_MODE.make(treeSearch(tv.value, v));
      }
      case "DSA_TRIE_CHECK": {
        const tr = await evalExpr(node.trieNode, scope);
        const word = formatRuntimeValue(await evalExpr(node.textNode, scope), false);
        if (tr.type !== "dsa" || tr.value.kind !== "trie") throw new LanguageError("Expected a trie.", node.line, "Evaluator");
        const found = trieFindNode(tr.value, word);
        return BOOL_MODE.make(node.mode === "prefix" ? Boolean(found) : Boolean(found && found.isEnd));
      }
      case "DSA_TRIE_WORDS": {
        const prefix = formatRuntimeValue(await evalExpr(node.prefixNode, scope), false);
        const tr = await evalExpr(node.trieNode, scope);
        if (tr.type !== "dsa" || tr.value.kind !== "trie") throw new LanguageError("Expected a trie.", node.line, "Evaluator");
        const words: RuntimeValue[] = trieWordsWithPrefix(tr.value, prefix).map((w) => ({ type: "str", value: w, displayValue: w }));
        return { type: "list", value: words, displayValue: formatRuntimeValue({ type: "list", value: words }) };
      }
      case "DSA_SAME_GROUP": {
        const a = await evalExpr(node.a, scope);
        const b = await evalExpr(node.b, scope);
        const uf = await evalExpr(node.ufNode, scope);
        if (uf.type !== "dsa" || uf.value.kind !== "unionFind") throw new LanguageError("Expected union-find groups.", node.line, "Evaluator");
        const ia = Number(a.value) - 1; const ib = Number(b.value) - 1;
        if (ia < 0 || ib < 0 || ia >= uf.value.size || ib >= uf.value.size) throw new LanguageError("Union-find index out of range (1-based).", node.line, "Evaluator");
        return BOOL_MODE.make(ufFind(uf.value, ia) === ufFind(uf.value, ib));
      }
      case "DSA_TRAVERSAL": {
        const gv = await evalExpr(node.graphNode, scope);
        const start = await evalExpr(node.startNode, scope);
        if (gv.type !== "dsa" || (gv.value.kind !== "graph" && gv.value.kind !== "directedGraph")) throw new LanguageError("Expected a graph.", node.line, "Evaluator");
        const items = node.order === "bfs" ? graphBfsOrder(gv.value, start) : graphDfsOrder(gv.value, start);
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }
      case "DSA_PATH": {
        if (node.mode === "path") requireNotPracticeMode("shortest path", node.line);
        const from = await evalExpr(node.fromNode, scope);
        const to = await evalExpr(node.toNode, scope);
        const gv = await evalExpr(node.graphNode, scope);
        if (gv.type !== "dsa" || (gv.value.kind !== "graph" && gv.value.kind !== "directedGraph")) throw new LanguageError("Expected a graph.", node.line, "Evaluator");
        const res = graphShortestPath(gv.value, from, to, node.line);
        if (node.mode === "path") return { type: "list", value: res.path, displayValue: formatRuntimeValue({ type: "list", value: res.path }) };
        return { type: Number.isInteger(res.distance) ? "int" : "float", value: res.distance, displayValue: String(res.distance) };
      }
      case "ALGO_BINARY_SEARCH": {
        requireNotPracticeMode("binary search for", node.line);
        const needle = await evalExpr(node.needle, scope);
        const list = await evalExpr(node.listNode, scope);
        if (list.type !== "list") throw new LanguageError("'binary search for' requires a sorted list.", node.line, "Evaluator");
        const pos = binarySearch1Based(list.value, needle);
        return { type: "int", value: pos, displayValue: String(pos) };
      }
      case "ALGO_SEQ_PAIR": {
        requireNotPracticeMode(node.op === "lcs" ? "longest common subsequence" : "edit distance", node.line);
        const a = formatRuntimeValue(await evalExpr(node.a, scope), false);
        const b = formatRuntimeValue(await evalExpr(node.b, scope), false);
        if (node.op === "lcs") {
          const s = longestCommonSubsequence(a, b);
          return { type: "str", value: s, displayValue: s };
        }
        const d = editDistance(a, b);
        return { type: "int", value: d, displayValue: String(d) };
      }
      case "ALGO_LIST": {
        const solverName = node.op === "lis" ? "longest increasing run" : node.op === "prefixSums" ? "prefix sums" : "maximum subarray sum";
        requireNotPracticeMode(solverName, node.line);
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" || t.value.length === 0) throw new LanguageError(`'${solverName}' requires a non-empty list of numbers.`, node.line, "Evaluator");
        const nums = t.value.map((x) => { if (!isNumeric(x)) throw new LanguageError(`'${solverName}' requires numbers.`, node.line, "Evaluator"); return x.value; });
        if (node.op === "maxSubarray") {
          const m = maxSubarraySum(nums);
          return { type: Number.isInteger(m) ? "int" : "float", value: m, displayValue: String(m) };
        }
        const arr = node.op === "lis" ? longestIncreasingRun(nums) : (() => { let s = 0; return nums.map((x) => (s += x)); })();
        const items: RuntimeValue[] = arr.map((x) => ({ type: Number.isInteger(x) ? "int" : "float", value: x, displayValue: String(x) }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }
      case "STORAGE_LOAD": {
        const key = formatRuntimeValue(await evalExpr(node.keyNode, scope), false);
        if (!onStorageLoad) throw new LanguageError("Browser storage is unavailable in this environment.", node.line, "Evaluator");
        const raw = await onStorageLoad(key);
        if (raw === null || raw === undefined) {
          throw new LanguageError(`No saved value named '${key}'.`, node.line, "Evaluator", "notFound");
        }
        return deserializeFromStorage(raw, node.line);
      }
      case "STORAGE_EXISTS": {
        const key = formatRuntimeValue(await evalExpr(node.keyNode, scope), false);
        if (!onStorageLoad) return BOOL_MODE.make(false);
        const raw = await onStorageLoad(key);
        return BOOL_MODE.make(raw !== null && raw !== undefined);
      }
      case "STORAGE_LIST": {
        if (!onStorageList) return { type: "list", value: [], displayValue: "[]" };
        const names = await onStorageList();
        const items: RuntimeValue[] = names.map((nm) => ({ type: "str", value: nm, displayValue: nm }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }
      case "READ_TEXT_FILE": {
        if (!onPickTextFile) throw new LanguageError("File picker is unavailable in this environment.", node.line, "Evaluator");
        const text = await onPickTextFile();
        if (text.length > MAX_TEXT_FILE_BYTES) throw new LanguageError("File exceeds the 5 MB limit.", node.line, "Evaluator");
        return { type: "str", value: text, displayValue: text };
      }
      case "READ_LINES_FILE": {
        if (!onPickTextFile) throw new LanguageError("File picker is unavailable in this environment.", node.line, "Evaluator");
        const text = await onPickTextFile();
        if (text.length > MAX_TEXT_FILE_BYTES) throw new LanguageError("File exceeds the 5 MB limit.", node.line, "Evaluator");
        const items: RuntimeValue[] = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").map((ln) => ({ type: "str", value: ln, displayValue: ln }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "ALGO_COIN_WAYS": {
        const target = Number((await evalExpr(node.targetNode, scope)).value);
        const coinsVal = await evalExpr(node.coinsNode, scope);
        if (coinsVal.type !== "list") throw new LanguageError("'count ways to make' requires a list of coin values.", node.line, "Evaluator");
        const coins = coinsVal.value.map((c) => Number(c.value));
        const ways = countCoinWays(target, coins);
        return { type: "int", value: ways, displayValue: String(ways) };
      }

      case "DIGITS_OF": {
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int") throw new LanguageError("'digits of [n]' requires an integer.", node.line, "Evaluator");
        const str = String(Math.abs(nVal.value));
        const items: RuntimeValue[] = Array.from(str, (ch) => ({ type: "int", value: Number(ch), displayValue: ch }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "ADDR_OF": {
        const found = lookupVariable(scope, node.name);
        if (!found) throw new LanguageError(`Cannot take address '#${node.name}': variable '${node.name}' does not exist yet.`, node.line, "Evaluator");
        return { type: "int", value: found.address, displayValue: String(found.address) };
      }

      case "DEREF":
        return cellToRuntimeValue(resolveAddressCell(await evalExpr(node.operand, scope), node.line));

      case "ERROR_REF": {
        if (errorStack.length === 0) {
          throw new LanguageError("'error' is a reserved word and can only be used inside a 'fail if error do' block.", node.line, "Evaluator");
        }
        const msg = errorStack[errorStack.length - 1].message;
        return { type: "str", value: msg, displayValue: msg };
      }

      case "ERROR_KIND_REF": {
        if (errorStack.length === 0) {
          throw new LanguageError("'kind of error' can only be used inside a 'fail' block.", node.line, "Evaluator");
        }
        const kind = errorStack[errorStack.length - 1].kind;
        return { type: "str", value: kind, displayValue: kind };
      }

      case "LAMBDA": {
        const fnData: FunctionValueData = {
          name: "<inline>",
          params: node.paramSpecs.map((p) => p.name),
          paramSpecs: node.paramSpecs,
          body: node.body,
          closureScope: scope,
          line: node.line,
        };
        return { type: "function", value: fnData, displayValue: "<function>" };
      }

      case "MAP_OVER": {
        const fnVal = await evalExpr(node.fnNode, scope);
        if (fnVal.type !== "function") throw new LanguageError(`'map' requires a function (got '${typeNameOf(fnVal)}').`, node.line, "Evaluator", "type");
        const target = await evalExpr(node.target, scope);
        const out: RuntimeValue[] = [];
        if (target.type === "list" || target.type === "set") {
          for (const item of target.value) {
            await tick();
            out.push(await invokeFunctionValue(fnVal, [cloneValue(item)], null, node.line));
          }
        } else if (target.type === "dict") {
          const takesTwo = (fnVal.value.paramSpecs?.length ?? fnVal.value.params.length) === 2;
          for (const entry of target.value) {
            await tick();
            const args = takesTwo ? [cloneValue(entry.key), cloneValue(entry.value)] : [cloneValue(entry.value)];
            out.push(await invokeFunctionValue(fnVal, args, null, node.line));
          }
        } else {
          throw new LanguageError(`'map' requires a list, set, or dictionary (got '${typeNameOf(target)}').`, node.line, "Evaluator", "type");
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "FILTER_USING": {
        const target = await evalExpr(node.target, scope);
        const fnVal = await evalExpr(node.fnNode, scope);
        if (fnVal.type !== "function") throw new LanguageError(`'filter' requires a function (got '${typeNameOf(fnVal)}').`, node.line, "Evaluator", "type");
        if (target.type === "list") {
          const out: RuntimeValue[] = [];
          for (const item of target.value) {
            await tick();
            if (BOOL_MODE.isTruthy(await invokeFunctionValue(fnVal, [cloneValue(item)], null, node.line))) {
              out.push(cloneValue(item));
            }
          }
          return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
        }
        if (target.type === "set") {
          const kept: RuntimeValue[] = [];
          for (const item of target.value) {
            await tick();
            if (BOOL_MODE.isTruthy(await invokeFunctionValue(fnVal, [cloneValue(item)], null, node.line))) {
              kept.push(cloneValue(item));
            }
          }
          return makeSet(kept, node.line);
        }
        if (target.type === "dict") {
          const takesTwo = (fnVal.value.paramSpecs?.length ?? fnVal.value.params.length) === 2;
          const kept: Array<{ key: RuntimeValue; value: RuntimeValue }> = [];
          for (const entry of target.value) {
            await tick();
            const args = takesTwo ? [cloneValue(entry.key), cloneValue(entry.value)] : [cloneValue(entry.value)];
            if (BOOL_MODE.isTruthy(await invokeFunctionValue(fnVal, args, null, node.line))) {
              kept.push({ key: entry.key, value: entry.value });
            }
          }
          return makeDict(kept, node.line);
        }
        throw new LanguageError(`'filter' requires a list, set, or dictionary (got '${typeNameOf(target)}').`, node.line, "Evaluator", "type");
      }

      case "REDUCE_USING": {
        const target = await evalExpr(node.target, scope);
        const fnVal = await evalExpr(node.fnNode, scope);
        if (fnVal.type !== "function") throw new LanguageError(`'reduce' requires a function (got '${typeNameOf(fnVal)}').`, node.line, "Evaluator", "type");
        let items: RuntimeValue[];
        if (target.type === "list" || target.type === "set") items = target.value;
        else if (target.type === "dict") items = target.value.map((e) => e.value);
        else throw new LanguageError(`'reduce' requires a list, set, or dictionary (got '${typeNameOf(target)}').`, node.line, "Evaluator", "type");
        let acc: RuntimeValue;
        let startIdx = 0;
        if (node.initNode) {
          acc = await evalExpr(node.initNode, scope);
        } else {
          if (items.length === 0) throw new LanguageError("Cannot 'reduce' an empty collection without a starting 'from' value.", node.line, "Evaluator");
          acc = cloneValue(items[0]);
          startIdx = 1;
        }
        for (let i = startIdx; i < items.length; i++) {
          await tick();
          acc = await invokeFunctionValue(fnVal, [acc, cloneValue(items[i])], null, node.line);
        }
        return acc;
      }

      case "COUNT_WHERE_FN": {
        const target = await evalExpr(node.target, scope);
        const fnVal = await evalExpr(node.fnNode, scope);
        if (fnVal.type !== "function") throw new LanguageError(`'count ... where [fn]' requires a function (got '${typeNameOf(fnVal)}').`, node.line, "Evaluator", "type");
        if (target.type !== "list" && target.type !== "set") throw new LanguageError(`'count ... where [fn]' requires a list or set (got '${typeNameOf(target)}').`, node.line, "Evaluator", "type");
        let tally = 0;
        for (const item of target.value) {
          await tick();
          if (BOOL_MODE.isTruthy(await invokeFunctionValue(fnVal, [cloneValue(item)], null, node.line))) tally++;
        }
        return { type: "int", value: tally, displayValue: String(tally) };
      }

      case "QUANTIFIER_FN": {
        const target = await evalExpr(node.target, scope);
        const fnVal = await evalExpr(node.fnNode, scope);
        if (fnVal.type !== "function") throw new LanguageError(`'${node.quant} ... where [fn]' requires a function (got '${typeNameOf(fnVal)}').`, node.line, "Evaluator", "type");
        if (target.type !== "list" && target.type !== "set") throw new LanguageError(`'${node.quant} ... where [fn]' requires a list or set (got '${typeNameOf(target)}').`, node.line, "Evaluator", "type");
        for (const item of target.value) {
          await tick();
          const ok = BOOL_MODE.isTruthy(await invokeFunctionValue(fnVal, [cloneValue(item)], null, node.line));
          if (node.quant === "any" && ok) return BOOL_MODE.make(true);
          if (node.quant === "all" && !ok) return BOOL_MODE.make(false);
        }
        return BOOL_MODE.make(node.quant === "all");
      }

      case "TAKE_FROM_GEN": {
        const cnt = await evalExpr(node.countNode, scope);
        const genVal = await evalExpr(node.genNode, scope);
        if (cnt.type !== "int" || cnt.value < 0) throw new LanguageError("'take N from [gen]' requires a non-negative integer.", node.line, "Evaluator");
        if (genVal.type !== "generator") throw new LanguageError(`'take N from [gen]' requires a generator (got '${typeNameOf(genVal)}').`, node.line, "Evaluator", "type");
        const out: RuntimeValue[] = [];
        for (let i = 0; i < cnt.value; i++) {
          const step = await genVal.value.pullNext();
          if (step.done) break;
          out.push(step.value);
        }
        return { type: "list", value: out, displayValue: formatRuntimeValue({ type: "list", value: out }) };
      }

      case "NEXT_OF_GEN": {
        const genVal = await evalExpr(node.genNode, scope);
        if (genVal.type !== "generator") throw new LanguageError(`'next of [gen]' requires a generator (got '${typeNameOf(genVal)}').`, node.line, "Evaluator", "type");
        const step = await genVal.value.pullNext();
        if (step.done) throw new LanguageError("Generator has finished — no more values to yield.", node.line, "Evaluator", "stopIteration");
        return step.value;
      }

      case "AFTER_DO_EXPR": {
        const sec = await evalExpr(node.secondsNode, scope);
        if (!isNumeric(sec)) throw new LanguageError("'after N seconds do ...' requires a number.", node.line, "Evaluator");
        return scheduleTimer("after", sec.value, node.body, scope, null, node.line);
      }

      case "EVERY_DO_EXPR": {
        const sec = await evalExpr(node.secondsNode, scope);
        if (!isNumeric(sec)) throw new LanguageError("'every N seconds do ...' requires a number.", node.line, "Evaluator");
        return scheduleTimer("every", sec.value, node.body, scope, node.untilNode, node.line);
      }

      // --- Phase v19: OOP expressions ---
      case "NEW_OBJECT":
        return evalNewObject(node, scope);
      case "MY_REF": {
        const { obj } = getActiveMyObject("my", node.line);
        if (!node.fieldName) {
          return { type: "object", value: obj, displayValue: formatObjectDefault(obj, (v, ic, s) => formatRuntimeValue(v, ic, s)) };
        }
        return evalGetProp({ type: "object", value: obj, displayValue: "" }, node.fieldName, node.line);
      }
      case "GET_PROP": {
        const targetVal = await evalExpr(node.target, scope);
        return evalGetProp(targetVal, node.propName, node.line);
      }
      case "ASK_CALL":
        return evalAskCall(node, scope);
      case "PARENT_CALL":
        return evalParentCall(node, scope);
      case "TRAIT_CALL":
        return evalTraitCall(node, scope);
      case "FIELDS_OF": {
        const targetVal = await evalExpr(node.target, scope);
        if (targetVal.type !== "object") {
          throw new LanguageError(`'fields of' requires an object (got '${typeNameOf(targetVal)}').`, node.line, "Evaluator", "type");
        }
        return objectToPublicDict(targetVal.value, node.line);
      }
      case "IS_A_CHECK": {
        const targetVal = await evalExpr(node.target, scope);
        let ok = false;
        if (node.typeName === "object") {
          ok = targetVal.type === "object";
        } else if (targetVal.type === "object") {
          ok =
            isSubclassOf(targetVal.value.classDef, node.typeName) ||
            classHasTrait(targetVal.value.classDef, node.typeName) ||
            Boolean(targetVal.value.builtinBase && (BUILTIN_EXTENDABLE_MAP[node.typeName] === targetVal.value.builtinBase.kind || node.typeName === targetVal.value.builtinBase.kind));
        } else {
          ok = matchesDeclaredType(targetVal, node.typeName);
        }
        return BOOL_MODE.make(node.negated ? !ok : ok);
      }
      case "CAN_TRAIT_CHECK": {
        const targetVal = await evalExpr(node.target, scope);
        const ok = targetVal.type === "object" && classHasTrait(targetVal.value.classDef, node.traitName);
        return BOOL_MODE.make(ok);
      }

      case "TEMPLATE_STR": {
        let out = "";
        for (const part of node.parts) {
          if (part.kind === "text") out += part.value;
          else out += await formatValueForOutput(await evalExpr(part.node, scope), node.line);
        }
        return { type: "str", value: out, displayValue: out };
      }

      case "VAR_REF": {
        if (node.name === "_") {
          throw new LanguageError("'_' is an ignore slot and can't be read. Give the value a name if you need to use it.", node.line, "Evaluator");
        }
        const found = resolveLookupScope(scope, node.name);
        if (found) return cellToRuntimeValue(found);
        const cls = classRegistry.get(node.name);
        if (cls) return { type: "class", value: cls, displayValue: `<class ${cls.name}>` };
        const tr = traitRegistry.get(node.name);
        if (tr) return { type: "trait", value: tr, displayValue: `<trait ${tr.name}>` };
        let hint = "";
        if (node.name === "true") hint = " Did you mean 'True'? Booleans are capitalized.";
        if (node.name === "false") hint = " Did you mean 'False'? Booleans are capitalized.";
        throw new LanguageError(`Variable '${node.name}' does not exist yet.${hint}`, node.line, "Evaluator");
      }

      case "UNARY_NEG": {
        const operand = await evalExpr(node.operand, scope);
        if (!isNumeric(operand)) throw new LanguageError(`Cannot use '-' on a '${operand.type}' value. Only numbers can be negated.`, node.line, "Evaluator");
        const negated = -operand.value === 0 ? 0 : -operand.value;
        const negatedRaw = node.operand.type === "LITERAL" && node.operand.dataType !== "bool" && node.operand.dataType !== "str"
          ? `-${node.operand.raw}`
          : undefined;
        return { type: operand.type, value: negated, displayValue: formatDisplayValue(operand.type, negated, negatedRaw) };
      }

      case "UNARY_POS": {
        const operand = await evalExpr(node.operand, scope);
        if (!isNumeric(operand)) throw new LanguageError(`Cannot use '+' on a '${operand.type}' value. Only numbers are allowed.`, node.line, "Evaluator");
        return operand;
      }

      case "UNARY_NOT":
        return BOOL_MODE.make(!(await evalTruthy(await evalExpr(node.operand, scope), node.line)));

      case "LOGIC_OP": {
        const leftTruth = await evalTruthy(await evalExpr(node.left, scope), node.line);
        if (node.op === "and") return leftTruth ? BOOL_MODE.make(await evalTruthy(await evalExpr(node.right, scope), node.line)) : BOOL_MODE.make(false);
        if (node.op === "or") return leftTruth ? BOOL_MODE.make(true) : BOOL_MODE.make(await evalTruthy(await evalExpr(node.right, scope), node.line));
        if (node.op === "nand") return !leftTruth ? BOOL_MODE.make(true) : BOOL_MODE.make(!(await evalTruthy(await evalExpr(node.right, scope), node.line)));
        if (node.op === "nor") return leftTruth ? BOOL_MODE.make(false) : BOOL_MODE.make(!(await evalTruthy(await evalExpr(node.right, scope), node.line)));
        const rightTruth = await evalTruthy(await evalExpr(node.right, scope), node.line);
        if (node.op === "xor") return BOOL_MODE.make(leftTruth !== rightTruth);
        return BOOL_MODE.make(leftTruth === rightTruth);
      }

      case "BITWISE_OP":
      case "SHIFT_OP":
        return applyBinaryOp(node.op, await evalExpr(node.left, scope), await evalExpr(node.right, scope), node.line);

      case "BINARY_OP": {
        const leftVal = await evalExpr(node.left, scope);
        const rightVal = await evalExpr(node.right, scope);
        if (leftVal.type === "object") {
          const hookKey: keyof HookMap | null =
            node.op === "+" ? "addedTo"
            : node.op === "-" ? "subtractedBy"
            : node.op === "*" ? "multipliedBy"
            : node.op === "/" ? "dividedBy"
            : null;
          if (hookKey) {
            const hr = await invokeObjectHook(leftVal.value, hookKey, [rightVal], node.line);
            if (hr.found) return hr.value;
            throw new LanguageError(
              `Cannot use '${node.op}' on '${leftVal.value.classDef.name}'. Define the matching operator hook on '${leftVal.value.classDef.name}'.`,
              node.line,
              "Evaluator",
            );
          }
        }
        return applyBinaryOp(node.op, leftVal, rightVal, node.line);
      }

      case "COMPARE":
        return BOOL_MODE.make(await compareWithHooks(node.op, await evalExpr(node.left, scope), await evalExpr(node.right, scope), node.line));

      case "COMPARE_CHAIN": {
        let prev = await evalExpr(node.operands[0], scope);
        for (let i = 0; i < node.ops.length; i++) {
          const curr = await evalExpr(node.operands[i + 1], scope);
          if (!(await compareWithHooks(node.ops[i], prev, curr, node.line))) return BOOL_MODE.make(false);
          prev = curr;
        }
        return BOOL_MODE.make(true);
      }

      case "CALL": {
        const name = node.name;

        if (Object.prototype.hasOwnProperty.call(REMOVED_BUILTINS, name)) {
          throw new LanguageError(`Function '${name}()' was removed. Use: ${REMOVED_BUILTINS[name]}`, node.line, "Evaluator");
        }

        if (name === "print") {
          const parts: string[] = [];
          for (const a of node.args) parts.push(await formatValueForOutput(await evalExpr(a, scope), node.line));
          emitOutput(parts.join(" "), node.line);
          return BOOL_MODE.make(true);
        }

        if (name === "input") {
          if (node.args.length > 1) throw new LanguageError(`input() expects 0 or 1 argument, but got ${node.args.length}.`, node.line, "Evaluator");
          const promptText = node.args.length === 1 ? formatRuntimeValue(await evalExpr(node.args[0], scope)) : "";
          if (shouldStop()) throw new StoppedError();
          const rawText = await onInput({ beforeText: promptText, afterText: "", varName: "" });
          if (shouldStop()) throw new StoppedError();
          return { type: "str", value: String(rawText), displayValue: String(rawText) };
        }

        if (name === "int" || name === "float" || name === "str" || name === "bool") {
          if (node.args.length !== 1) throw new LanguageError(`${name}() expects 1 argument, but got ${node.args.length}.`, node.line, "Evaluator");
          const converter = name === "int" ? convertToInt : name === "float" ? convertToFloat : name === "str" ? convertToStr : convertToBool;
          if (node.args[0].type === "GET") {
            return runGet(node.args[0], scope, name === "bool" ? convertInputToBool : converter, !inInputUntil);
          }
          const argV = await evalExpr(node.args[0], scope);
          if (name === "str") return asTextWithHook(argV, node.line);
          return converter(argV, node.line);
        }

        const simpleNames = new Set(["len", "append", "sort", "reverse", "sum", "avg", "range", "randint", "random", "min", "max", "abs"]);
        if (simpleNames.has(name)) {
          const vals: RuntimeValue[] = [];
          for (const argNode of node.args) vals.push(await evalExpr(argNode, scope));
          const res = callSimpleBuiltin(name, vals, node.line);
          if (res !== null) return res;
        }

        if (node.callee) {
          const calleeVal = await evalExpr(node.callee, scope);
          if (calleeVal.type === "boundMethod") {
            const { positional, named } = await resolveCallArguments(node, scope);
            const bm = calleeVal.value;
            return invokeMethodDef(bm.resolved.def, bm.obj.classDef, bm.obj, positional, named, node.line, false);
          }
          if (calleeVal.type !== "function") {
            throw new LanguageError(`Cannot call a '${typeNameOf(calleeVal)}' value like a function.`, node.line, "Evaluator", "type");
          }
          const { positional, named } = await resolveCallArguments(node, scope);
          return invokeFunctionValue(calleeVal, positional, named, node.line);
        }

        const varCell = resolveLookupScope(scope, name);
        if (varCell && varCell.type === "boundMethod") {
          const { positional, named } = await resolveCallArguments(node, scope);
          const bm = varCell.value as BoundMethodData;
          return invokeMethodDef(bm.resolved.def, bm.obj.classDef, bm.obj, positional, named, node.line, false);
        }
        if (varCell && varCell.type === "function") {
          const { positional, named } = await resolveCallArguments(node, scope);
          return invokeFunctionValue({ type: "function", value: varCell.value as FunctionValueData, displayValue: varCell.displayValue }, positional, named, node.line);
        }

        const fn = functions.get(name);
        if (!fn) throw new LanguageError(`Unknown function '${name}'. Functions must be defined before they're called.`, node.line, "Evaluator");
        const { positional, named } = await resolveCallArguments(node, scope);
        const fnVal: Extract<RuntimeValue, { type: "function" }> = {
          type: "function",
          value: { name: fn.name, params: fn.params, paramSpecs: fn.paramSpecs, body: fn.body, closureScope: globalScopeObj, isGenerator: fn.isGenerator, line: fn.line },
          displayValue: `<function ${fn.name}>`,
        };
        return invokeFunctionValue(fnVal, positional, named, node.line);
      }
    }
  }

  async function execBlock(stmtList: StmtNode[], scope: Scope, isImport: boolean): Promise<FlowSignal | null> {
    const localLabels = new Map<string, number>();
    for (let li = 0; li < stmtList.length; li++) {
      const s = stmtList[li];
      if (s.type === "JUMP_LABEL") localLabels.set(s.label, li);
    }

    for (let stmtIdx = 0; stmtIdx < stmtList.length; stmtIdx++) {
      const stmt = stmtList[stmtIdx];
      await tick();

      if (onStep && !isImport && (stmt.type === "BREAKPOINT" || breakpointSet.has(stmt.line) || breakpointSet.size === 0)) {
        await onStep({ line: stmt.line, variables: snapshotGlobals(), functions: snapshotFunctions(), callStack: [...callStack], myObject: snapshotMyObject() });
        if (shouldStop()) throw new StoppedError();
      }

      const profStart = profileDepth > 0 ? (typeof performance !== "undefined" ? performance.now() : Date.now()) : 0;
      let pendingSignal: FlowSignal | null = null;

      try {
      switch (stmt.type) {
        // --- Phase v19: OOP statements ---
        case "CLASS_DEF":
          await evalClassDef(stmt, scope);
          break;
        case "TRAIT_DEF":
          await evalTraitDef(stmt);
          break;
        case "SET_PROP": {
          const targetVal = await evalExpr(stmt.target, scope);
          const rightVal = await evalExpr(stmt.valueNode, scope);
          await evalSetProp(targetVal, stmt.propName, rightVal, stmt.op, stmt.line);
          break;
        }
        case "MY_SET": {
          const { obj } = getActiveMyObject("my", stmt.line);
          const rightVal = await evalExpr(stmt.valueNode, scope);
          await evalSetProp({ type: "object", value: obj, displayValue: "" }, stmt.fieldName, rightVal, stmt.op, stmt.line);
          break;
        }
        case "MY_INC_DEC": {
          const { obj } = getActiveMyObject("my", stmt.line);
          const curVal = await evalGetProp({ type: "object", value: obj, displayValue: "" }, stmt.fieldName, stmt.line);
          if (!isNumeric(curVal)) throw new LanguageError(`Cannot use '${stmt.op}' on a '${typeNameOf(curVal)}' value.`, stmt.line, "Evaluator");
          const nextVal = curVal.value + (stmt.op === "++" ? 1 : -1);
          await evalSetProp({ type: "object", value: obj, displayValue: "" }, stmt.fieldName, { type: curVal.type, value: nextVal, displayValue: formatDisplayValue(curVal.type, nextVal) }, undefined, stmt.line);
          break;
        }
        case "PROP_INC_DEC": {
          const targetVal = await evalExpr(stmt.target, scope);
          const curVal = await evalGetProp(targetVal, stmt.propName, stmt.line);
          if (!isNumeric(curVal)) throw new LanguageError(`Cannot use '${stmt.op}' on a '${typeNameOf(curVal)}' value.`, stmt.line, "Evaluator");
          const nextVal = curVal.value + (stmt.op === "++" ? 1 : -1);
          await evalSetProp(targetVal, stmt.propName, { type: curVal.type, value: nextVal, displayValue: formatDisplayValue(curVal.type, nextVal) }, undefined, stmt.line);
          break;
        }
        case "ASK_STMT":
          await evalAskCall(stmt.call, scope);
          break;
        case "PARENT_CALL_STMT":
          await evalParentCall(stmt.call, scope);
          break;
        case "TRAIT_CALL_STMT":
          await evalTraitCall(stmt.call, scope);
          break;
        case "IMPORT":
          await loadAndRunImport(stmt.target, stmt.line, stmt.onlyNames);
          break;
        case "EXPORT_DECL":
          // Handled by loadAndRunImport when loaded as a module
          break;
        case "CANVAS_NEW": {
          const w = Number((await evalExpr(stmt.widthNode, scope)).value);
          const h = Number((await evalExpr(stmt.heightNode, scope)).value);
          if (w < 1 || h < 1) throw new LanguageError("Canvas dimensions must be positive numbers.", stmt.line, "Evaluator");
          onCanvasCommand?.({ kind: "new", width: w, height: h });
          break;
        }
        case "CANVAS_FILL": {
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          onCanvasCommand?.({ kind: "fill", color });
          break;
        }
        case "CANVAS_CLEAR":
          onCanvasCommand?.({ kind: "clear" });
          break;
        case "CANVAS_DRAW_CIRCLE": {
          const x = Number((await evalExpr(stmt.xNode, scope)).value);
          const y = Number((await evalExpr(stmt.yNode, scope)).value);
          const radius = Number((await evalExpr(stmt.radiusNode, scope)).value);
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          onCanvasCommand?.({ kind: "circle", x, y, radius, color, filled: stmt.filled });
          break;
        }
        case "CANVAS_DRAW_RECT": {
          const x = Number((await evalExpr(stmt.xNode, scope)).value);
          const y = Number((await evalExpr(stmt.yNode, scope)).value);
          const width = Number((await evalExpr(stmt.wNode, scope)).value);
          const height = Number((await evalExpr(stmt.hNode, scope)).value);
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          onCanvasCommand?.({ kind: "rect", x, y, width, height, color, filled: stmt.filled });
          break;
        }
        case "CANVAS_DRAW_LINE": {
          const x1 = Number((await evalExpr(stmt.x1Node, scope)).value);
          const y1 = Number((await evalExpr(stmt.y1Node, scope)).value);
          const x2 = Number((await evalExpr(stmt.x2Node, scope)).value);
          const y2 = Number((await evalExpr(stmt.y2Node, scope)).value);
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          const width = stmt.widthNode ? Number((await evalExpr(stmt.widthNode, scope)).value) : undefined;
          onCanvasCommand?.({ kind: "line", x1, y1, x2, y2, color, width });
          break;
        }
        case "CANVAS_DRAW_TEXT": {
          const text = formatRuntimeValue(await evalExpr(stmt.textNode, scope), false);
          const x = Number((await evalExpr(stmt.xNode, scope)).value);
          const y = Number((await evalExpr(stmt.yNode, scope)).value);
          const size = stmt.sizeNode ? Number((await evalExpr(stmt.sizeNode, scope)).value) : undefined;
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          onCanvasCommand?.({ kind: "text", text, x, y, size, color });
          break;
        }
        case "CANVAS_DRAW_POLYGON": {
          const ptsVal = await evalExpr(stmt.pointsNode, scope);
          if (ptsVal.type !== "list") throw new LanguageError("'draw polygon' requires a list of [x, y] pairs.", stmt.line, "Evaluator");
          const points: Array<[number, number]> = ptsVal.value.map((p) => {
            if (p.type !== "list" || p.value.length < 2) throw new LanguageError("Each polygon point must be [x, y].", stmt.line, "Evaluator");
            return [Number(p.value[0].value), Number(p.value[1].value)];
          });
          const color = formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false);
          onCanvasCommand?.({ kind: "polygon", points, color, filled: stmt.filled });
          break;
        }
        case "CANVAS_DRAW_IMAGE": {
          const gVal = await evalExpr(stmt.gridNode, scope);
          if (gVal.type !== "list") throw new LanguageError("'draw image of [grid]' requires a 2D list.", stmt.line, "Evaluator");
          const grid = gVal.value.map((r) => {
            if (r.type !== "list") throw new LanguageError("Image rows must be lists.", stmt.line, "Evaluator");
            return r.value.map((c) => (c.type === "str" ? c.value : Number(c.value)));
          });
          onCanvasCommand?.({ kind: "image", grid });
          break;
        }
        case "SOUND_TONE": {
          const freq = Number((await evalExpr(stmt.freqNode, scope)).value);
          const duration = Number((await evalExpr(stmt.durNode, scope)).value);
          onSoundCommand?.({ kind: "tone", freq, duration });
          break;
        }
        case "SOUND_NOTE": {
          const note = formatRuntimeValue(await evalExpr(stmt.noteNode, scope), false);
          if (!VALID_NOTE_RE.test(note.trim())) {
            throw new LanguageError(`Invalid musical note '${note}'. Use format like "C4", "A#3", or "Eb5".`, stmt.line, "Evaluator");
          }
          const duration = Number((await evalExpr(stmt.durNode, scope)).value);
          onSoundCommand?.({ kind: "note", note: note.trim(), duration });
          break;
        }
        case "SOUND_NOTES": {
          const listVal = await evalExpr(stmt.notesNode, scope);
          if (listVal.type !== "list") throw new LanguageError("'play notes' requires a list of note strings.", stmt.line, "Evaluator");
          const notes = listVal.value.map((it) => {
            const n = formatRuntimeValue(it, false).trim();
            if (!VALID_NOTE_RE.test(n)) throw new LanguageError(`Invalid musical note '${n}'. Use format like "C4", "E4", "G4".`, stmt.line, "Evaluator");
            return n;
          });
          const tempo = stmt.tempoNode ? Number((await evalExpr(stmt.tempoNode, scope)).value) : 120;
          onSoundCommand?.({ kind: "notes", notes, tempo });
          break;
        }
        case "SOUND_STOP":
          onSoundCommand?.({ kind: "stop" });
          break;
        case "FORM_ADD_BUTTON": {
          const label = formatRuntimeValue(await evalExpr(stmt.labelNode, scope), false);
          const handlerId = nextFormHandlerId++;
          formHandlers.set(handlerId, stmt.body);
          onFormAdd?.({ kind: "button", label, handlerId });
          break;
        }
        case "FORM_ADD_INPUT": {
          const label = formatRuntimeValue(await evalExpr(stmt.labelNode, scope), false);
          if (!lookupVariable(scope, stmt.varName)) {
            writeVariable(scope, stmt.varName, stmt.kind === "checkbox" ? BOOL_MODE.make(false) : { type: "str", value: "", displayValue: "" }, { line: stmt.line });
          }
          onFormAdd?.({ kind: stmt.kind, label, varName: stmt.varName });
          break;
        }
        case "FORM_ADD_SLIDER": {
          const label = formatRuntimeValue(await evalExpr(stmt.labelNode, scope), false);
          const min = Number((await evalExpr(stmt.minNode, scope)).value);
          const max = Number((await evalExpr(stmt.maxNode, scope)).value);
          if (!lookupVariable(scope, stmt.varName)) {
            writeVariable(scope, stmt.varName, { type: "int", value: min, displayValue: String(min) }, { line: stmt.line });
          }
          onFormAdd?.({ kind: "slider", label, varName: stmt.varName, min, max });
          break;
        }
        case "FORM_ADD_DROPDOWN": {
          const label = formatRuntimeValue(await evalExpr(stmt.labelNode, scope), false);
          const optsVal = await evalExpr(stmt.optionsNode, scope);
          if (optsVal.type !== "list") throw new LanguageError("'add dropdown' expects a list of options.", stmt.line, "Evaluator");
          const opts = optsVal.value.map((o) => formatRuntimeValue(o, false));
          if (!lookupVariable(scope, stmt.varName)) {
            writeVariable(scope, stmt.varName, { type: "str", value: opts[0] ?? "", displayValue: opts[0] ?? "" }, { line: stmt.line });
          }
          onFormAdd?.({ kind: "dropdown", label, varName: stmt.varName, options: opts });
          break;
        }
        case "FORM_ADD_LABEL": {
          const label = formatRuntimeValue(await evalExpr(stmt.labelNode, scope), false);
          onFormAdd?.({ kind: "label", label });
          break;
        }
        case "FORM_CLEAR":
          formHandlers.clear();
          onFormClear?.();
          break;
        case "EXIT_PROGRAM":
          exitRequested = true;
          for (const tm of activeTimers) tm.cancelled = true;
          return { kind: "stop" };
        case "BREAKPOINT":
          if (onStep && !isImport) {
            await onStep({ line: stmt.line, variables: snapshotGlobals(), functions: snapshotFunctions(), callStack: [...callStack] });
            if (shouldStop()) throw new StoppedError();
          }
          break;
        case "PROFILE_BLOCK":
          profileDepth++;
          try {
            pendingSignal = await execBlock(stmt.body, scope, isImport);
          } finally {
            profileDepth--;
          }
          if (onProfileReport) onProfileReport(getProfileStats());
          break;
        case "TEST_DEF":
          registeredTests.push({ name: stmt.name, body: stmt.body, line: stmt.line });
          break;
        case "SETUP_BLOCK":
          setupBody = stmt.body;
          break;
        case "ASSERT_STMT": {
          const ok = await evalTruthy(await evalExpr(stmt.condition, scope), stmt.line);
          if (!ok) {
            const msg = stmt.messageNode ? formatRuntimeValue(await evalExpr(stmt.messageNode, scope), false) : "Assertion failed";
            throw new LanguageError(msg, stmt.line, "Evaluator", "assertion");
          }
          break;
        }
        case "EXPECT_STMT": {
          if (stmt.mode === "fail") {
            let threw = false;
            let thrownMsg = "";
            try {
              await evalExpr(stmt.actualNode, scope);
            } catch (err) {
              if (err instanceof StoppedError) throw err;
              threw = true;
              thrownMsg = err instanceof Error ? err.message : String(err);
            }
            if (!threw) throw new LanguageError("Expected expression to fail, but it succeeded.", stmt.line, "Evaluator", "assertion");
            if (stmt.expectedNode) {
              const needle = formatRuntimeValue(await evalExpr(stmt.expectedNode, scope), false);
              if (!thrownMsg.includes(needle)) {
                throw new LanguageError(`Expected failure message containing "${needle}", got "${thrownMsg}".`, stmt.line, "Evaluator", "assertion");
              }
            }
            break;
          }
          if (stmt.mode === "beA") {
            const actual = await evalExpr(stmt.actualNode, scope);
            const tn = stmt.typeName!;
            let ok = false;
            if (tn === "object") ok = actual.type === "object";
            else if (actual.type === "object") {
              ok =
                isSubclassOf(actual.value.classDef, tn) ||
                classHasTrait(actual.value.classDef, tn) ||
                Boolean(actual.value.builtinBase && (BUILTIN_EXTENDABLE_MAP[tn] === actual.value.builtinBase.kind || tn === actual.value.builtinBase.kind));
            } else {
              ok = matchesDeclaredType(actual, tn);
            }
            if (!ok) {
              throw new LanguageError(`Expected ${typeNameOf(actual)} to be a ${tn}.`, stmt.line, "Evaluator", "assertion");
            }
            break;
          }
          const actual = await evalExpr(stmt.actualNode, scope);
          const expected = await evalExpr(stmt.expectedNode!, scope);
          if (stmt.mode === "equal") {
            if (!(await compareWithHooks("==", actual, expected, stmt.line))) {
              throw new LanguageError(`Expected ${formatRuntimeValue(expected, true)}, but got ${formatRuntimeValue(actual, true)}.`, stmt.line, "Evaluator", "assertion");
            }
          } else if (stmt.mode === "close") {
            const within = await evalExpr(stmt.withinNode!, scope);
            if (!isNumeric(actual) || !isNumeric(expected) || !isNumeric(within)) {
              throw new LanguageError("'expect ... to be close to ... within ...' requires numbers.", stmt.line, "Evaluator", "assertion");
            }
            if (Math.abs(actual.value - expected.value) > within.value) {
              throw new LanguageError(`Expected ${actual.value} to be within ${within.value} of ${expected.value}.`, stmt.line, "Evaluator", "assertion");
            }
          } else if (stmt.mode === "contain") {
            if (!(await compareWithHooks("in", expected, actual, stmt.line))) {
              throw new LanguageError(`Expected ${formatRuntimeValue(actual, true)} to contain ${formatRuntimeValue(expected, true)}.`, stmt.line, "Evaluator", "assertion");
            }
          }
          break;
        }
        case "RUN_TESTS": {
          const filter = stmt.filterNode ? formatRuntimeValue(await evalExpr(stmt.filterNode, scope), false) : null;
          await runRegisteredTests(filter);
          break;
        }
        case "STORAGE_SAVE": {
          const val = await evalExpr(stmt.valueNode, scope);
          const key = formatRuntimeValue(await evalExpr(stmt.keyNode, scope), false);
          if (!onStorageSave) throw new LanguageError("Browser storage is unavailable in this environment.", stmt.line, "Evaluator");
          await onStorageSave(key, serializeForStorage(val));
          break;
        }
        case "STORAGE_DELETE": {
          const key = formatRuntimeValue(await evalExpr(stmt.keyNode, scope), false);
          if (!onStorageDelete) throw new LanguageError("Browser storage is unavailable in this environment.", stmt.line, "Evaluator");
          await onStorageDelete(key);
          break;
        }
        case "STORAGE_CLEAR_ALL": {
          if (!onStorageClearAll) throw new LanguageError("Browser storage is unavailable in this environment.", stmt.line, "Evaluator");
          const allowed = await onStorageClearAll();
          if (!allowed) emitOutput("Clear all saved cancelled.", stmt.line);
          break;
        }
        case "WRITE_TEXT_FILE": {
          const text = formatRuntimeValue(await evalExpr(stmt.valueNode, scope), false);
          if (text.length > MAX_TEXT_FILE_BYTES) throw new LanguageError("File content exceeds the 5 MB limit.", stmt.line, "Evaluator");
          const fn = formatRuntimeValue(await evalExpr(stmt.filenameNode, scope), false);
          if (!onWriteTextFile) throw new LanguageError("File download is unavailable in this environment.", stmt.line, "Evaluator");
          onWriteTextFile(fn, text);
          break;
        }

        case "ASSIGNMENT":
          writeVariable(scope, stmt.name, await evalExpr(stmt.valueNode, scope));
          break;

        case "MULTI_ASSIGN": {
          const evaluatedValues: RuntimeValue[] = [];
          for (const valNode of stmt.valueNodes) evaluatedValues.push(cloneValue(await evalExpr(valNode, scope)));
          for (let k = 0; k < stmt.targets.length; k++) writeVariable(scope, stmt.targets[k], evaluatedValues[k]);
          break;
        }

        case "INPUT_UNTIL": {
          while (true) {
            if (shouldStop()) throw new StoppedError();
            let inputErr: string | null = null;
            inInputUntil = true;
            try {
              if (stmt.stmt.type === "GET") await runGet(stmt.stmt, scope, null, false);
              else if (stmt.stmt.type === "CALL_STMT") await evalExpr(stmt.stmt.call, scope);
              else if (stmt.stmt.type === "ASSIGNMENT") writeVariable(scope, stmt.stmt.name, await evalExpr(stmt.stmt.valueNode, scope));
            } catch (err) {
              if (err instanceof StoppedError) throw err;
              if (err instanceof LanguageError && err.stage !== "Lexer" && err.stage !== "Parser") inputErr = err.message;
              else throw err;
            } finally {
              inInputUntil = false;
            }
            if (shouldStop()) throw new StoppedError();
            if (inputErr !== null) {
              emitOutput(`Invalid input (${inputErr}). Please try again.`, stmt.line);
              continue;
            }
            if (BOOL_MODE.isTruthy(await evalExpr(stmt.condition, scope))) break;
            emitOutput("Input did not meet the condition. Please try again.", stmt.line);
          }
          break;
        }

        case "USE_GROUPS":
          // Group activation is handled at parse time.
          break;

        case "GLOBAL_DECL":
          if (!scope.globals) scope.globals = new Set();
          for (const gName of stmt.names) scope.globals.add(gName);
          break;

        case "CONST_ASSIGN":
          writeVariable(scope, stmt.name, await evalExpr(stmt.valueNode, scope), { isConstant: true, line: stmt.line });
          break;

        case "DECLARE_TYPED": {
          const val = await evalExpr(stmt.valueNode, scope);
          if (stmt.allowNothing && val.type === "nothing") {
            writeVariable(scope, stmt.name, val, { line: stmt.line });
          } else {
            writeVariable(scope, stmt.name, val, { declaredType: stmt.declaredType, line: stmt.line });
          }
          break;
        }

        case "ENUM_DECL": {
          const namesList: RuntimeValue[] = [];
          for (let ei = 0; ei < stmt.members.length; ei++) {
            const mName = stmt.members[ei];
            writeVariable(scope, mName, { type: "int", value: ei + 1, displayValue: String(ei + 1) }, { isConstant: true, line: stmt.line });
            namesList.push({ type: "str", value: mName, displayValue: mName });
          }
          writeVariable(scope, stmt.enumName, { type: "list", value: namesList, displayValue: formatRuntimeValue({ type: "list", value: namesList }) }, { isConstant: true, line: stmt.line });
          break;
        }

        case "DESTRUCTURE_ASSIGN": {
          const vals: RuntimeValue[] = [];
          for (const vn of stmt.valueNodes) vals.push(cloneValue(await evalExpr(vn, scope)));
          if (stmt.targets.length === 1 && vals.length === 1) {
            bindDestructure(stmt.targets[0], vals[0], scope, stmt.line);
          } else if (vals.length === 1 && vals[0].type === "list") {
            const wrapper: DestructureTarget = { kind: "list", items: stmt.targets };
            bindDestructure(wrapper, vals[0], scope, stmt.line);
          } else if (stmt.targets.length === vals.length) {
            for (let di = 0; di < stmt.targets.length; di++) {
              bindDestructure(stmt.targets[di], vals[di], scope, stmt.line);
            }
          } else {
            throw new LanguageError(
              `Destructuring count mismatch: ${stmt.targets.length} target${stmt.targets.length === 1 ? "" : "s"}, got ${vals.length} value${vals.length === 1 ? "" : "s"}.`,
              stmt.line,
              "Evaluator",
            );
          }
          break;
        }

        case "YIELD_STMT": {
          if (generatorYieldStack.length === 0) {
            throw new LanguageError("'yield' can only run inside a generator function.", stmt.line, "Evaluator");
          }
          const yVal = await evalExpr(stmt.valueNode, scope);
          await generatorYieldStack[generatorYieldStack.length - 1](yVal);
          break;
        }

        case "AFTER_DO": {
          const sec = await evalExpr(stmt.secondsNode, scope);
          if (!isNumeric(sec)) throw new LanguageError("'after N seconds do ...' requires a number.", stmt.line, "Evaluator");
          scheduleTimer("after", sec.value, stmt.body, scope, null, stmt.line);
          break;
        }

        case "EVERY_DO": {
          const sec = await evalExpr(stmt.secondsNode, scope);
          if (!isNumeric(sec)) throw new LanguageError("'every N seconds do ...' requires a number.", stmt.line, "Evaluator");
          scheduleTimer("every", sec.value, stmt.body, scope, stmt.untilNode, stmt.line);
          break;
        }

        case "CANCEL_TIMER": {
          const tv = await evalExpr(stmt.timerNode, scope);
          if (tv.type !== "timer") throw new LanguageError(`'cancel' requires a timer value (got '${typeNameOf(tv)}').`, stmt.line, "Evaluator", "type");
          tv.value.cancelled = true;
          break;
        }

        case "TRY_FAIL": {
          let caughtError: LanguageError | null = null;
          tryDepth++;
          try {
            pendingSignal = await execBlock(stmt.tryBody, scope, isImport);
          } catch (err) {
            if (err instanceof StoppedError) throw err;
            if (err instanceof LanguageError && err.stage !== "Lexer" && err.stage !== "Parser") caughtError = err;
            else throw err;
          } finally {
            tryDepth--;
          }
          let handled = false;
          if (!pendingSignal && caughtError !== null) {
            const branches = stmt.failBranches && stmt.failBranches.length > 0
              ? stmt.failBranches
              : [{ kind: "any" as const, body: stmt.failBody, line: stmt.line }];
            errorStack.push({ message: caughtError.message, kind: caughtError.kind ?? "runtime" });
            try {
              for (const fb of branches) {
                let matches = false;
                if (fb.kind === "any") matches = true;
                else if (fb.kind === "contains" && fb.matchExpr) {
                  const needle = formatRuntimeValue(await evalExpr(fb.matchExpr, scope), false);
                  matches = caughtError.message.includes(needle);
                } else if (fb.kind === "isKind" && fb.matchExpr) {
                  const expectedKind = formatRuntimeValue(await evalExpr(fb.matchExpr, scope), false);
                  matches = (caughtError.kind ?? "runtime") === expectedKind;
                }
                if (matches) {
                  handled = true;
                  pendingSignal = await execBlock(fb.body, scope, isImport);
                  break;
                }
              }
            } finally {
              errorStack.pop();
            }
          }
          if (stmt.finallyBody) {
            const finSignal = await execBlock(stmt.finallyBody, scope, isImport);
            if (finSignal) pendingSignal = finSignal;
          }
          if (caughtError !== null && !handled && !pendingSignal) {
            throw caughtError;
          }
          break;
        }

        case "DELETE_VARS": {
          for (const varName of stmt.names) {
            const cell = scope.vars.get(varName);
            if (!cell) throw new LanguageError(`Cannot delete '${varName}': no variable with that name exists in the current scope.`, stmt.line, "Evaluator");
            if (cell.isConstant) throw new LanguageError(`Cannot delete constant '${varName}'.`, stmt.line, "Evaluator", "constant");
            scope.vars.delete(varName);
            memory.delete(cell.address);
          }
          break;
        }

        case "SORT_IN_PLACE": {
          const t = await evalExpr(stmt.target, scope);
          if (t.type === "table") {
            if (!stmt.keyFnNode) throw new LanguageError("Expected 'by \"column\"' when sorting a table.", stmt.line, "Evaluator");
            const colName = formatRuntimeValue(await evalExpr(stmt.keyFnNode, scope), false);
            const ci = getTableColIndex(t.value, colName, stmt.line);
            const desc = Boolean(stmt.descending);
            t.value.rows.sort((a, b) => {
              const av = a[ci];
              const bv = b[ci];
              if (!av || av.type === "nothing") return 1;
              if (!bv || bv.type === "nothing") return -1;
              const cmp = (av.value as number | string) < (bv.value as number | string) ? -1 : (av.value as number | string) > (bv.value as number | string) ? 1 : 0;
              return desc ? -cmp : cmp;
            });
            break;
          }
          if (t.type !== "list") throw new LanguageError(`'sort [list]' requires a list or table (got '${t.type}'). Use 'sorted [s]' to get a sorted list from a set.`, stmt.line, "Evaluator");
          if (stmt.keyFnNode) {
            const keyFn = await evalExpr(stmt.keyFnNode, scope);
            if (keyFn.type !== "function" && keyFn.type !== "boundMethod") throw new LanguageError(`'sort [list] by [fn]' requires a function (got '${typeNameOf(keyFn)}').`, stmt.line, "Evaluator", "type");
            const keyed: Array<{ item: RuntimeValue; key: RuntimeValue }> = [];
            for (const item of t.value) {
              await tick();
              const k = keyFn.type === "boundMethod"
                ? await invokeMethodDef(keyFn.value.resolved.def, keyFn.value.obj.classDef, keyFn.value.obj, [cloneValue(item)], null, stmt.line, false)
                : await invokeFunctionValue(keyFn, [cloneValue(item)], null, stmt.line);
              keyed.push({ item, key: k });
            }
            const desc = Boolean(stmt.descending);
            keyed.sort((a, b) => {
              const av = a.key.value as number | string;
              const bv = b.key.value as number | string;
              const cmp = av < bv ? -1 : av > bv ? 1 : 0;
              return desc ? -cmp : cmp;
            });
            const sortedItems = keyed.map((k) => k.item);
            t.value.length = 0;
            for (const si of sortedItems) t.value.push(si);
          } else if (t.value.some((it) => it.type === "object")) {
            const desc = Boolean(stmt.descending);
            const arr = [...t.value];
            // Simple stable merge sort using async comparedTo hook
            const mergeSort = async (xs: RuntimeValue[]): Promise<RuntimeValue[]> => {
              if (xs.length <= 1) return xs;
              const mid = Math.floor(xs.length / 2);
              const left = await mergeSort(xs.slice(0, mid));
              const right = await mergeSort(xs.slice(mid));
              const out: RuntimeValue[] = [];
              let i = 0; let j = 0;
              while (i < left.length && j < right.length) {
                const lt = await compareWithHooks("<=", left[i], right[j], stmt.line);
                if (desc ? !lt : lt) out.push(left[i++]);
                else out.push(right[j++]);
              }
              while (i < left.length) out.push(left[i++]);
              while (j < right.length) out.push(right[j++]);
              return out;
            };
            const sortedItems = await mergeSort(arr);
            t.value.length = 0;
            for (const si of sortedItems) t.value.push(si);
          } else {
            sortListInPlace(t, stmt.line, Boolean(stmt.descending));
          }
          break;
        }

        case "SHUFFLE_IN_PLACE": {
          const t = await evalExpr(stmt.target, scope);
          if (t.type !== "list") throw new LanguageError(`'shuffle [list]' requires a list (got '${t.type}').`, stmt.line, "Evaluator");
          for (let i = t.value.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = t.value[i];
            t.value[i] = t.value[j];
            t.value[j] = tmp;
          }
          break;
        }

        case "ADD_EVERY_TO": {
          const srcVal = await evalExpr(stmt.sourceNode, scope);
          const dstVal = await evalExpr(stmt.target, scope);
          if (srcVal.type !== "list" && srcVal.type !== "set") {
            throw new LanguageError(`'add every item of [b] to [a]' requires a list or set source (got '${srcVal.type}').`, stmt.line, "Evaluator");
          }
          if (dstVal.type === "list") {
            for (const item of srcVal.value) dstVal.value.push(cloneValue(item));
          } else if (dstVal.type === "set") {
            for (const item of srcVal.value) {
              const k = hashableKey(item, "Set items", stmt.line);
              if (!dstVal.keys.has(k)) {
                dstVal.keys.add(k);
                dstVal.value.push(cloneValue(item));
              }
            }
          } else {
            throw new LanguageError(`'add every item of [b] to [a]' requires a list or set target (got '${dstVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "MOVE_IN_LIST": {
          const listVal = await evalExpr(stmt.target, scope);
          if (listVal.type !== "list") throw new LanguageError(`'move ... to ... in [list]' requires a list (got '${listVal.type}').`, stmt.line, "Evaluator");
          const fromIdx = resolveIndex(listVal.value.length, await evalExpr(stmt.fromNode, scope), "list", stmt.line);
          const toIdx = resolveIndex(listVal.value.length, await evalExpr(stmt.toNode, scope), "list", stmt.line);
          const [moved] = listVal.value.splice(fromIdx, 1);
          listVal.value.splice(toIdx, 0, moved);
          break;
        }

        case "RAISE": {
          const msgVal = await evalExpr(stmt.messageNode, scope);
          const msgText = formatRuntimeValue(msgVal, false);
          const kindText = stmt.kindNode ? formatRuntimeValue(await evalExpr(stmt.kindNode, scope), false) : "runtime";
          throw new LanguageError(msgText, stmt.line, "Evaluator", kindText);
        }

        case "SHOW_TABLE": {
          const tableText = formatAsTable(await evalExpr(stmt.target, scope), stmt.line);
          for (const rowLine of tableText.split("\n")) {
            emitOutput(rowLine, stmt.line);
          }
          break;
        }

        case "ADD_ROW_TO": {
          const rowVal = await evalExpr(stmt.rowNode, scope);
          const tbl = await evalExpr(stmt.target, scope);
          if (tbl.type !== "table") throw new LanguageError(`'add row ... to [t]' requires a table (got '${tbl.type}').`, stmt.line, "Evaluator", "type");
          if (rowVal.type === "list") {
            if (rowVal.value.length !== tbl.value.columns.length) {
              throw new LanguageError(
                `Row has ${rowVal.value.length} item(s), but table has ${tbl.value.columns.length} column(s) (${tbl.value.columns.join(", ")}).`,
                stmt.line,
                "Evaluator",
              );
            }
            tbl.value.rows.push(rowVal.value.map((c) => cloneValue(c)));
          } else if (rowVal.type === "dict") {
            const aligned = tbl.value.columns.map((col) => {
              const found = rowVal.value.find((e) => String(e.key.value) === col);
              return found ? cloneValue(found.value) : { type: "nothing" as const, value: null, displayValue: "nothing" };
            });
            tbl.value.rows.push(aligned);
          } else {
            throw new LanguageError("'add row' expects a list or dictionary.", stmt.line, "Evaluator", "type");
          }
          break;
        }

        case "ADD_COLUMN_TO": {
          const colName = formatRuntimeValue(await evalExpr(stmt.colNameNode, scope), false);
          const tbl = await evalExpr(stmt.target, scope);
          if (tbl.type !== "table") throw new LanguageError(`'add column ... to [t]' requires a table (got '${tbl.type}').`, stmt.line, "Evaluator", "type");
          const existingIdx = tbl.value.columns.indexOf(colName);
          const newVals: RuntimeValue[] = [];
          for (const r of tbl.value.rows) {
            await tick();
            const rowScope: Scope = { vars: new Map(), parent: scope };
            for (let ci = 0; ci < tbl.value.columns.length; ci++) {
              const col = tbl.value.columns[ci];
              if (/^[a-z][a-zA-Z0-9]*$/.test(col)) {
                writeVariable(rowScope, col, cloneValue(r[ci] ?? { type: "nothing", value: null, displayValue: "nothing" }), { line: stmt.line, forceLocal: true });
              }
            }
            newVals.push(cloneValue(await evalExpr(stmt.exprNode, rowScope)));
          }
          if (existingIdx !== -1) {
            for (let ri = 0; ri < tbl.value.rows.length; ri++) tbl.value.rows[ri][existingIdx] = newVals[ri];
          } else {
            tbl.value.columns.push(colName);
            for (let ri = 0; ri < tbl.value.rows.length; ri++) tbl.value.rows[ri].push(newVals[ri]);
          }
          break;
        }

        case "RENAME_COL_IN": {
          const oldName = formatRuntimeValue(await evalExpr(stmt.oldNameNode, scope), false);
          const newName = formatRuntimeValue(await evalExpr(stmt.newNameNode, scope), false);
          const tbl = await evalExpr(stmt.target, scope);
          if (tbl.type !== "table") throw new LanguageError(`'rename column ... in [t]' requires a table (got '${tbl.type}').`, stmt.line, "Evaluator", "type");
          const ci = getTableColIndex(tbl.value, oldName, stmt.line);
          tbl.value.columns[ci] = newName;
          break;
        }

        case "DROP_COL_FROM": {
          const colName = formatRuntimeValue(await evalExpr(stmt.colNameNode, scope), false);
          const tbl = await evalExpr(stmt.target, scope);
          if (tbl.type !== "table") throw new LanguageError(`'drop column ... from [t]' requires a table (got '${tbl.type}').`, stmt.line, "Evaluator", "type");
          const ci = getTableColIndex(tbl.value, colName, stmt.line);
          tbl.value.columns.splice(ci, 1);
          for (const r of tbl.value.rows) r.splice(ci, 1);
          break;
        }

        case "SAVE_AS_CSV": {
          const tbl = await evalExpr(stmt.target, scope);
          if (tbl.type !== "table") throw new LanguageError(`'save [t] as csv' requires a table (got '${tbl.type}').`, stmt.line, "Evaluator", "type");
          const csvText = tableToCsv(tbl.value);
          if (onSaveCsv) onSaveCsv("table.csv", csvText);
          else emitOutput(csvText, stmt.line);
          break;
        }

        case "SHOW_CHART": {
          const val1 = await evalExpr(stmt.target, scope);
          const val2 = stmt.target2 ? await evalExpr(stmt.target2, scope) : null;
          const title = stmt.titleNode ? formatRuntimeValue(await evalExpr(stmt.titleNode, scope), false) : undefined;
          const xLabel = stmt.xLabelNode ? formatRuntimeValue(await evalExpr(stmt.xLabelNode, scope), false) : undefined;
          const yLabel = stmt.yLabelNode ? formatRuntimeValue(await evalExpr(stmt.yLabelNode, scope), false) : undefined;
          const color = stmt.colorNode ? formatRuntimeValue(await evalExpr(stmt.colorNode, scope), false) : undefined;
          const bins = stmt.binsNode ? Number(convertToInt(await evalExpr(stmt.binsNode, scope), stmt.line).value) : undefined;

          const toNums = (v: RuntimeValue, label: string): number[] => {
            if (v.type !== "list") throw new LanguageError(`${label} requires a list of numbers (got '${v.type}').`, stmt.line, "Evaluator", "type");
            if (v.value.length === 0) throw new LanguageError(`${label} cannot be empty.`, stmt.line, "Evaluator");
            const out: number[] = [];
            for (const it of v.value) {
              if (!isNumeric(it)) throw new LanguageError(`${label} must contain only numbers (found '${it.type}').`, stmt.line, "Evaluator", "type");
              out.push(it.value);
            }
            return out;
          };

          const payload: ChartPayload = { kind: stmt.kind, title, xLabel, yLabel, color, bins };
          if (stmt.kind === "bar" || stmt.kind === "pie") {
            if (val1.type === "dict") {
              if (val1.value.length === 0) throw new LanguageError(`Cannot draw ${stmt.kind} chart from an empty dictionary.`, stmt.line, "Evaluator");
              payload.labels = val1.value.map((e) => formatRuntimeValue(e.key, false));
              payload.values = val1.value.map((e) => {
                if (!isNumeric(e.value)) throw new LanguageError(`${stmt.kind} chart dictionary values must be numbers (found '${e.value.type}').`, stmt.line, "Evaluator", "type");
                return e.value.value;
              });
            } else if (val1.type === "list") {
              payload.values = toNums(val1, `${stmt.kind} chart`);
              payload.labels = payload.values.map((_, i) => String(i + 1));
            } else {
              throw new LanguageError(`${stmt.kind} chart expects a dictionary or list of numbers (got '${val1.type}').`, stmt.line, "Evaluator", "type");
            }
          } else if (stmt.kind === "histogram" || stmt.kind === "boxplot") {
            payload.values = toNums(val1, `${stmt.kind} chart`);
          } else if (stmt.kind === "line" || stmt.kind === "scatter") {
            if (val2) {
              const xs = toNums(val1, `${stmt.kind} X values`);
              const ys = toNums(val2, `${stmt.kind} Y values`);
              if (xs.length !== ys.length) throw new LanguageError(`${stmt.kind} chart needs two lists of the same length (got ${xs.length} and ${ys.length}).`, stmt.line, "Evaluator");
              payload.xs = xs;
              payload.ys = ys;
            } else {
              const ys = toNums(val1, `${stmt.kind} chart`);
              payload.xs = ys.map((_, i) => i + 1);
              payload.ys = ys;
            }
          } else if (stmt.kind === "heatmap") {
            if (val1.type !== "list" || val1.value.length === 0) {
              throw new LanguageError("Heatmap expects a non-empty 2D list of numbers.", stmt.line, "Evaluator", "type");
            }
            payload.matrix = val1.value.map((row, ri) => toNums(row, `Heatmap row ${ri + 1}`));
          }

          if (onShowChart) {
            onShowChart(payload);
          } else {
            emitOutput(`[Chart: ${stmt.kind}${title ? ` - ${title}` : ""}]`, stmt.line);
          }
          break;
        }

        case "CLEAR_OUTPUT": {
          clearAllOutput();
          break;
        }

        case "WAIT_SECONDS": {
          const secVal = await evalExpr(stmt.secondsNode, scope);
          if (!isNumeric(secVal) || secVal.value < 0) {
            throw new LanguageError("'wait N seconds' requires a non-negative number of seconds.", stmt.line, "Evaluator");
          }
          if (secVal.value > 60) {
            throw new LanguageError("A single 'wait' cannot be longer than 60 seconds.", stmt.line, "Evaluator");
          }
          const deadline = Date.now() + secVal.value * 1000;
          while (Date.now() < deadline) {
            if (shouldStop()) throw new StoppedError();
            const remaining = Math.min(50, deadline - Date.now());
            if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, remaining));
          }
          if (shouldStop()) throw new StoppedError();
          break;
        }

        case "CHOOSE": {
          const targetVal = await evalExpr(stmt.targetNode, scope);
          let matched = false;
          for (const br of stmt.branches) {
            if (br.patterns && br.patterns.length > 0) {
              for (const pat of br.patterns) {
                const branchScope: Scope = { vars: new Map(), parent: scope };
                if (await matchPattern(pat, targetVal, scope, branchScope, br.line)) {
                  matched = true;
                  try {
                    pendingSignal = await execBlock(br.body, branchScope, isImport);
                  } finally {
                    for (const cell of branchScope.vars.values()) memory.delete(cell.address);
                  }
                  break;
                }
              }
            } else {
              for (const mv of br.matchValues) {
                if (valuesEqual(targetVal, await evalExpr(mv, scope))) {
                  matched = true;
                  pendingSignal = await execBlock(br.body, scope, isImport);
                  break;
                }
              }
            }
            if (matched) break;
          }
          if (!matched && stmt.elseBody) {
            pendingSignal = await execBlock(stmt.elseBody, scope, isImport);
          }
          break;
        }

        case "REPEAT_TIMES": {
          const countVal = await evalExpr(stmt.countNode, scope);
          if (countVal.type !== "int" || countVal.value < 0) {
            throw new LanguageError("'repeat N times do ...' requires a non-negative integer.", stmt.line, "Evaluator");
          }
          for (let r = 0; r < countVal.value; r++) {
            await tick();
            const signal = await execBlock(stmt.body, scope, isImport);
            if (signal) {
              if (signal.kind === "stop") break;
              if (signal.kind === "skip") continue;
              pendingSignal = signal;
              break;
            }
          }
          break;
        }

        case "JUMP_LABEL":
          // Marker only — does nothing during normal execution.
          break;

        case "GOTO":
          pendingSignal = { kind: "goto", label: stmt.label, line: stmt.line };
          break;

        case "REVERSE_IN_PLACE": {
          const t = await evalExpr(stmt.target, scope);
          if (t.type === "dsa" && t.value.kind === "linkedList") {
            linkedListReverse(t.value);
            break;
          }
          if (t.type !== "list") throw new LanguageError(`'reverse [list]' requires a list or linked list (got '${t.type}'). Use 'reversed [x]' for a reversed copy.`, stmt.line, "Evaluator");
          t.value.reverse();
          break;
        }

        case "DSA_PUSH": {
          const val = await evalExpr(stmt.valueNode, scope);
          const t = await evalExpr(stmt.target, scope);
          const d = unwrapDsa(t);
          if (!d) throw new LanguageError(`Expected a data structure (got '${typeNameOf(t)}').`, stmt.line, "Evaluator");
          if (stmt.op === "pushStack" && d.kind === "stack") d.items.push(cloneValue(val));
          else if (stmt.op === "enqueue" && d.kind === "queue") queueEnqueue(d, cloneValue(val));
          else if (stmt.op === "pushFront" && d.kind === "deque") dequePushFront(d, cloneValue(val));
          else if (stmt.op === "pushBack" && d.kind === "deque") dequePushBack(d, cloneValue(val));
          else throw new LanguageError(`Cannot perform '${stmt.op}' on '${d.kind}'.`, stmt.line, "Evaluator");
          break;
        }
        case "DSA_HEAP_ADD": {
          const val = await evalExpr(stmt.valueNode, scope);
          const prio = await evalExpr(stmt.priorityNode, scope);
          const t = await evalExpr(stmt.target, scope);
          if (t.type !== "dsa" || (t.value.kind !== "minHeap" && t.value.kind !== "maxHeap")) throw new LanguageError("'with priority' requires a heap.", stmt.line, "Evaluator");
          if (!isNumeric(prio)) throw new LanguageError("Heap priority must be a number.", stmt.line, "Evaluator");
          heapPush(t.value, cloneValue(val), prio.value);
          break;
        }
        case "DSA_GRAPH_EDGE": {
          const a = await evalExpr(stmt.aNode, scope);
          const b = await evalExpr(stmt.bNode, scope);
          const g = await evalExpr(stmt.graphNode, scope);
          if (g.type !== "dsa" || (g.value.kind !== "graph" && g.value.kind !== "directedGraph")) throw new LanguageError("Expected a graph.", stmt.line, "Evaluator");
          if (stmt.mode === "connect") {
            const w = stmt.weightNode ? Number((await evalExpr(stmt.weightNode, scope)).value) : 1;
            graphConnect(g.value, cloneValue(a), cloneValue(b), w, Boolean(stmt.weightNode));
          } else {
            graphDisconnect(g.value, a, b);
          }
          break;
        }
        case "DSA_UF_JOIN": {
          const a = await evalExpr(stmt.aNode, scope);
          const b = await evalExpr(stmt.bNode, scope);
          const uf = await evalExpr(stmt.ufNode, scope);
          if (uf.type !== "dsa" || uf.value.kind !== "unionFind") throw new LanguageError("Expected union-find groups.", stmt.line, "Evaluator");
          const ia = Number(a.value) - 1; const ib = Number(b.value) - 1;
          if (ia < 0 || ib < 0 || ia >= uf.value.size || ib >= uf.value.size) throw new LanguageError("Union-find index out of range (1-based).", stmt.line, "Evaluator");
          ufJoin(uf.value, ia, ib);
          break;
        }
        case "CLEAR_CACHE": {
          fnMemoCache.clear();
          break;
        }

        case "ADD_TO": {
          const targetVal = await evalExpr(stmt.target, scope);

          // Dictionary: add "key" as val to [dict]
          if (stmt.asValueNode) {
            if (targetVal.type !== "dict") throw new LanguageError(`'add key as value to [target]' requires a dictionary (got '${targetVal.type}').`, stmt.line, "Evaluator");
            const kVal = await evalExpr(stmt.valueNode, scope);
            const vVal = await evalExpr(stmt.asValueNode, scope);
            const kk = hashableKey(kVal, "Dictionary keys", stmt.line);
            if (targetVal.value.some((e) => e.keyKey === kk)) {
              throw new LanguageError(`Key ${formatRuntimeValue(kVal, true)} already exists in dictionary. Use 'replace' to update it.`, stmt.line, "Evaluator");
            }
            targetVal.value.push({ keyKey: kk, key: cloneValue(kVal), value: cloneValue(vVal) });
            break;
          }

          if (unwrapDsa(targetVal)) {
            const d = unwrapDsa(targetVal)!;
            const val = await evalExpr(stmt.valueNode, scope);
            if (d.kind === "minHeap" || d.kind === "maxHeap") {
              if (!isNumeric(val)) throw new LanguageError("Heap items added without 'with priority' must be numbers.", stmt.line, "Evaluator");
              heapPush(d, cloneValue(val), val.value);
              break;
            }
            if (d.kind === "linkedList") {
              const pos = stmt.indexNode ? Number((await evalExpr(stmt.indexNode, scope)).value) : null;
              linkedListAdd(d, cloneValue(val), pos, stmt.line);
              break;
            }
            if (d.kind === "tree") { treeAdd(d, cloneValue(val)); break; }
            if (d.kind === "trie") { trieAdd(d, formatRuntimeValue(val, false)); break; }
            throw new LanguageError(`'add ... to' is not supported on '${d.kind}'.`, stmt.line, "Evaluator");
          }

          if (targetVal.type === "set") {
            if (stmt.indexNode) throw new LanguageError("Sets have no positions — cannot use 'at' when adding to a set.", stmt.line, "Evaluator");
            const val = await evalExpr(stmt.valueNode, scope);
            const k = hashableKey(val, "Set items", stmt.line);
            if (!targetVal.keys.has(k)) {
              targetVal.keys.add(k);
              targetVal.value.push(cloneValue(val));
            }
            break;
          }

          const count = stmt.countNode ? await evalExpr(stmt.countNode, scope) : ({ type: "int", value: 1, displayValue: "1" } as const);
          if (count.type !== "int" || count.value < 0) throw new LanguageError("'add N of x to ...' requires a non-negative integer count.", stmt.line, "Evaluator");
          const val = await evalExpr(stmt.valueNode, scope);

          if (targetVal.type === "list") {
            const toInsert: RuntimeValue[] = [];
            for (let k = 0; k < count.value; k++) toInsert.push(cloneValue(val));
            if (stmt.indexNode) {
              const idx = resolveInsertIndex(targetVal.value.length, await evalExpr(stmt.indexNode, scope), stmt.line);
              targetVal.value.splice(idx, 0, ...toInsert);
            } else targetVal.value.push(...toInsert);
          } else if (targetVal.type === "str") {
            const piece = formatRuntimeValue(val, false).repeat(count.value);
            let updated: string;
            if (stmt.indexNode) {
              const idx = resolveInsertIndex(targetVal.value.length, await evalExpr(stmt.indexNode, scope), stmt.line);
              updated = targetVal.value.slice(0, idx) + piece + targetVal.value.slice(idx);
            } else updated = targetVal.value + piece;
            await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          } else {
            throw new LanguageError(`'add ... to ...' requires a list, set, dictionary, or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "REMOVE_FROM": {
          const targetVal = await evalExpr(stmt.target, scope);

          if (unwrapDsa(targetVal)) {
            const d = unwrapDsa(targetVal)!;
            if (d.kind === "linkedList" && stmt.mode === "at") {
              const pos = Number((await evalExpr(stmt.indexNode!, scope)).value);
              linkedListRemoveAt(d, pos, stmt.line);
              break;
            }
            if (d.kind === "tree" && stmt.mode !== "at") {
              treeRemove(d, await evalExpr(stmt.valueNode!, scope));
              break;
            }
            throw new LanguageError(`'remove' is not supported in this form on '${d.kind}'.`, stmt.line, "Evaluator");
          }

          if (targetVal.type === "set") {
            if (stmt.mode === "at") throw new LanguageError("Sets have no positions — cannot use 'remove at' on a set.", stmt.line, "Evaluator");
            const val = await evalExpr(stmt.valueNode!, scope);
            const k = hashableKey(val, "Set items", stmt.line);
            const idx = targetVal.value.findIndex((it) => hashableKey(it, "Set items", stmt.line) === k);
            if (idx === -1) {
              if (stmt.mode === "all") break;
              throw new LanguageError(`Value ${formatRuntimeValue(val, true)} not found in set.`, stmt.line, "Evaluator");
            }
            targetVal.keys.delete(k);
            targetVal.value.splice(idx, 1);
            break;
          }

          if (targetVal.type === "dict") {
            if (stmt.mode === "at") throw new LanguageError("Dictionaries use keys, not positions — use 'remove [key] from [dict]'.", stmt.line, "Evaluator");
            const keyVal = await evalExpr(stmt.valueNode!, scope);
            const kk = hashableKey(keyVal, "Dictionary key", stmt.line);
            const idx = targetVal.value.findIndex((e) => e.keyKey === kk);
            if (idx === -1) {
              if (stmt.mode === "all") break;
              throw new LanguageError(`Key ${formatRuntimeValue(keyVal, true)} not found in dictionary.`, stmt.line, "Evaluator");
            }
            targetVal.value.splice(idx, 1);
            break;
          }

          if (targetVal.type === "list") {
            if (stmt.mode === "at") {
              const idx = resolveIndex(targetVal.value.length, await evalExpr(stmt.indexNode!, scope), "list", stmt.line);
              targetVal.value.splice(idx, 1);
            } else if (stmt.mode === "all") {
              const val = await evalExpr(stmt.valueNode!, scope);
              const kept = targetVal.value.filter((it) => !valuesEqual(it, val));
              targetVal.value.length = 0;
              targetVal.value.push(...kept);
            } else {
              const val = await evalExpr(stmt.valueNode!, scope);
              const idx = targetVal.value.findIndex((it) => valuesEqual(it, val));
              if (idx === -1) throw new LanguageError(`Value ${formatRuntimeValue(val)} not found in list.`, stmt.line, "Evaluator");
              targetVal.value.splice(idx, 1);
            }
          } else if (targetVal.type === "str") {
            let updated: string;
            if (stmt.mode === "at") {
              const idx = resolveIndex(targetVal.value.length, await evalExpr(stmt.indexNode!, scope), "string", stmt.line);
              updated = targetVal.value.slice(0, idx) + targetVal.value.slice(idx + 1);
            } else if (stmt.mode === "all") {
              const val = await evalExpr(stmt.valueNode!, scope);
              if (val.type !== "str") throw new LanguageError("'remove all ... from' a string requires a string.", stmt.line, "Evaluator");
              updated = val.value === "" ? targetVal.value : targetVal.value.split(val.value).join("");
            } else {
              const val = await evalExpr(stmt.valueNode!, scope);
              if (val.type !== "str") throw new LanguageError("'remove ... from' a string requires a string.", stmt.line, "Evaluator");
              const idx = targetVal.value.indexOf(val.value);
              if (idx === -1) throw new LanguageError(`Substring '${val.value}' not found in string.`, stmt.line, "Evaluator");
              updated = targetVal.value.slice(0, idx) + targetVal.value.slice(idx + val.value.length);
            }
            await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          } else {
            throw new LanguageError(`'remove ... from ...' requires a list, set, dictionary, or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "REPLACE_AT": {
          const targetVal = await evalExpr(stmt.target, scope);
          const idxVal = await evalExpr(stmt.indexNode, scope);
          const newVal = await evalExpr(stmt.valueNode, scope);
          if (targetVal.type === "dict") {
            const kk = hashableKey(idxVal, "Dictionary key", stmt.line);
            const entry = targetVal.value.find((e) => e.keyKey === kk);
            if (!entry) throw new LanguageError(`Key ${formatRuntimeValue(idxVal, true)} not found in dictionary.`, stmt.line, "Evaluator");
            entry.value = cloneValue(newVal);
          } else if (targetVal.type === "list") {
            const idx = resolveIndex(targetVal.value.length, idxVal, "list", stmt.line);
            targetVal.value[idx] = cloneValue(newVal);
          } else if (unwrapDsa(targetVal)) {
            dsaClear(unwrapDsa(targetVal)!);
          } else if (targetVal.type === "str") {
            const idx = resolveIndex(targetVal.value.length, idxVal, "string", stmt.line);
            const updated = targetVal.value.slice(0, idx) + formatRuntimeValue(newVal, false) + targetVal.value.slice(idx + 1);
            await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          } else {
            throw new LanguageError(`'replace ... in ... with ...' requires a list, dictionary, or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "REPLACE_ALL_STMT": {
          const oldVal = await evalExpr(stmt.oldNode, scope);
          const newVal = await evalExpr(stmt.newNode, scope);
          const targetVal = await evalExpr(stmt.target, scope);
          if (targetVal.type !== "str" || oldVal.type !== "str" || newVal.type !== "str") {
            throw new LanguageError("'replace all ... with ... in ...' requires strings.", stmt.line, "Evaluator");
          }
          const updated = targetVal.value.split(oldVal.value).join(newVal.value);
          await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          break;
        }

        case "SWAP_IN_LIST": {
          const targetVal = await evalExpr(stmt.target, scope);
          if (targetVal.type !== "list") throw new LanguageError("'swap i and j in [list]' requires a list.", stmt.line, "Evaluator");
          const i = resolveIndex(targetVal.value.length, await evalExpr(stmt.iNode, scope), "list", stmt.line);
          const j = resolveIndex(targetVal.value.length, await evalExpr(stmt.jNode, scope), "list", stmt.line);
          const tmp = targetVal.value[i];
          targetVal.value[i] = targetVal.value[j];
          targetVal.value[j] = tmp;
          break;
        }

        case "SWAP_VARS": {
          const cellA = lookupVariable(scope, stmt.aName);
          const cellB = lookupVariable(scope, stmt.bName);
          if (!cellA) throw new LanguageError(`Variable '${stmt.aName}' does not exist yet.`, stmt.line, "Evaluator");
          if (!cellB) throw new LanguageError(`Variable '${stmt.bName}' does not exist yet.`, stmt.line, "Evaluator");
          const temp = { value: cellA.value, keys: cellA.keys, displayValue: cellA.displayValue, type: cellA.type };
          cellA.value = cellB.value;
          cellA.keys = cellB.keys;
          cellA.displayValue = cellB.displayValue;
          cellA.type = cellB.type;
          cellB.value = temp.value;
          cellB.keys = temp.keys;
          cellB.displayValue = temp.displayValue;
          cellB.type = temp.type;
          break;
        }

        case "CLEAR_TARGET": {
          const targetVal = await evalExpr(stmt.target, scope);
          if (targetVal.type === "list") targetVal.value.length = 0;
          else if (targetVal.type === "set") {
            targetVal.value.length = 0;
            targetVal.keys.clear();
          } else if (targetVal.type === "dict") {
            targetVal.value.length = 0;
          } else if (unwrapDsa(targetVal)) {
            dsaClear(unwrapDsa(targetVal)!);
          } else if (targetVal.type === "str") {
            await writeTargetValue(stmt.target, scope, { type: "str", value: "", displayValue: "" });
          } else {
            throw new LanguageError(`'clear' requires a list, set, dictionary, or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "COMPOUND_ASSIGN": {
          const existing = lookupVariable(scope, stmt.name);
          if (!existing) throw new LanguageError(`Variable '${stmt.name}' does not exist yet.`, stmt.line, "Evaluator");
          const result = applyBinaryOp(stmt.op, cellToRuntimeValue(existing), await evalExpr(stmt.valueNode, scope), stmt.line);
          writeVariable(scope, stmt.name, result);
          break;
        }

        case "INDEX_ASSIGN":
        case "INDEX_COMPOUND_ASSIGN": {
          const container = await evalExpr(stmt.target, scope);
          const idxVal = await evalExpr(stmt.indexNode, scope);
          const right = await evalExpr(stmt.valueNode, scope);

          if (container.type === "set") {
            throw new LanguageError("Sets have no positions and cannot be changed by index.", stmt.line, "Evaluator");
          }
          if (container.type === "str") {
            throw new LanguageError("Strings cannot be changed by index.", stmt.line, "Evaluator");
          }
          if (container.type === "dict") {
            const kk = hashableKey(idxVal, "Dictionary keys", stmt.line);
            const existing = container.value.find((e) => e.keyKey === kk);
            if (stmt.type === "INDEX_COMPOUND_ASSIGN") {
              if (!existing) throw new LanguageError(`Key ${formatRuntimeValue(idxVal, true)} not found in dictionary.`, stmt.line, "Evaluator");
              existing.value = cloneValue(applyBinaryOp(stmt.op, existing.value, right, stmt.line));
            } else if (existing) {
              existing.value = cloneValue(right);
            } else {
              container.value.push({ keyKey: kk, key: cloneValue(idxVal), value: cloneValue(right) });
            }
            break;
          }
          if (container.type !== "list") {
            throw new LanguageError(`Cannot assign by index on a '${container.type}' value.`, stmt.line, "Evaluator");
          }
          const idx = resolveIndex(container.value.length, idxVal, "list", stmt.line);
          const nextVal = stmt.type === "INDEX_COMPOUND_ASSIGN" ? applyBinaryOp(stmt.op, container.value[idx], right, stmt.line) : right;
          container.value[idx] = cloneValue(nextVal);
          break;
        }

        case "DEREF_ASSIGN": {
          const cell = resolveAddressCell(await evalExpr(stmt.addrNode, scope), stmt.line);
          const val = await evalExpr(stmt.valueNode, scope);
          cell.value = val.value;
          cell.keys = val.type === "set" ? val.keys : undefined;
          cell.displayValue = formatRuntimeValue(val);
          cell.type = val.type;
          break;
        }

        case "DEREF_COMPOUND_ASSIGN": {
          const cell = resolveAddressCell(await evalExpr(stmt.addrNode, scope), stmt.line);
          const result = applyBinaryOp(stmt.op, cellToRuntimeValue(cell), await evalExpr(stmt.valueNode, scope), stmt.line);
          cell.value = result.value;
          cell.keys = result.type === "set" ? result.keys : undefined;
          cell.displayValue = formatRuntimeValue(result);
          cell.type = result.type;
          break;
        }

        case "PUT": {
          let lineText = "";
          for (const part of stmt.parts) {
            if (part.kind === "text") lineText += part.value;
            else lineText += await formatValueForOutput(await evalExpr(part.node, scope), stmt.line);
          }
          emitOutput(lineText, stmt.line, !stmt.noNewline);
          break;
        }

        case "GET":
          await runGet(stmt, scope, null, true);
          break;

        case "CALL_STMT":
          await evalExpr(stmt.call, scope);
          break;

        case "INC_DEC": {
          const found = lookupVariable(scope, stmt.name);
          if (!found) throw new LanguageError(`Variable '${stmt.name}' does not exist yet.`, stmt.line, "Evaluator");
          const cur = cellToRuntimeValue(found);
          if (!isNumeric(cur)) throw new LanguageError(`Cannot use '${stmt.op}' on a '${cur.type}' value.`, stmt.line, "Evaluator");
          const nextVal = cur.value + (stmt.op === "++" ? 1 : -1);
          writeVariable(scope, stmt.name, { type: cur.type, value: nextVal, displayValue: formatDisplayValue(cur.type, nextVal) });
          break;
        }

        case "FUNC_DEF": {
          functions.set(stmt.name, stmt);
          const fnData: FunctionValueData = {
            name: stmt.name,
            params: stmt.params,
            paramSpecs: stmt.paramSpecs,
            body: stmt.body,
            closureScope: scope,
            isGenerator: stmt.isGenerator,
            cached: stmt.cached,
            line: stmt.line,
          };
          writeVariable(scope, stmt.name, { type: "function", value: fnData, displayValue: `<function ${stmt.name}>` }, { line: stmt.line });
          break;
        }

        case "RETURN":
          return { kind: "return", value: await evalExpr(stmt.valueNode, scope) };
        case "STOP":
          return { kind: "stop" };
        case "SKIP":
          return { kind: "skip" };

        case "IF": {
          let ranBranch = false;
          for (const branch of stmt.branches) {
            if (await evalTruthy(await evalExpr(branch.condition, scope), stmt.line)) {
              ranBranch = true;
              pendingSignal = await execBlock(branch.body, scope, isImport);
              break;
            }
          }
          if (!ranBranch && stmt.elseBody) {
            pendingSignal = await execBlock(stmt.elseBody, scope, isImport);
          }
          break;
        }

        case "WHILE": {
          while (await evalTruthy(await evalExpr(stmt.condition, scope), stmt.line)) {
            await tick();
            const signal = await execBlock(stmt.body, scope, isImport);
            if (signal) {
              if (signal.kind === "stop") break;
              if (signal.kind === "skip") continue;
              pendingSignal = signal;
              break;
            }
          }
          break;
        }

        case "FOR_EACH": {
          const iterVal = await evalExpr(stmt.iterExpr, scope);
          if (iterVal.type === "generator") {
            while (true) {
              await tick();
              const step = await iterVal.value.pullNext();
              if (step.done) break;
              if (stmt.destructureTarget) {
                bindDestructure(stmt.destructureTarget, step.value, scope, stmt.line);
              } else {
                writeVariable(scope, stmt.varName, cloneValue(step.value), { line: stmt.line });
              }
              const signal = await execBlock(stmt.body, scope, isImport);
              if (signal) {
                if (signal.kind === "stop") {
                  iterVal.value.close();
                  break;
                }
                if (signal.kind === "skip") continue;
                iterVal.value.close();
                pendingSignal = signal;
                break;
              }
            }
            break;
          }
          let rows: Array<{ key: RuntimeValue; value?: RuntimeValue }>;
          if (iterVal.type === "dict") {
            rows = iterVal.value.map((e) => ({ key: e.key, value: e.value }));
          } else if (iterVal.type === "list" || iterVal.type === "set") {
            if (stmt.valueVarName) throw new LanguageError(`Two loop variables '${stmt.varName}, ${stmt.valueVarName}' require a dictionary.`, stmt.line, "Evaluator");
            rows = iterVal.value.map((item) => ({ key: item }));
          } else if (unwrapDsa(iterVal)) {
            if (stmt.valueVarName) throw new LanguageError(`Two loop variables '${stmt.varName}, ${stmt.valueVarName}' require a dictionary.`, stmt.line, "Evaluator");
            const d = unwrapDsa(iterVal)!;
            let items: RuntimeValue[];
            if (d.kind === "stack") items = d.items;
            else if (d.kind === "queue") items = queueToArray(d);
            else if (d.kind === "deque") items = dequeToArray(d);
            else if (d.kind === "linkedList") items = linkedListToArray(d);
            else if (d.kind === "minHeap" || d.kind === "maxHeap") items = d.entries.map((e) => e.value);
            else if (d.kind === "tree") items = treeTraversal(d, "inorder");
            else if (d.kind === "graph" || d.kind === "directedGraph") items = Array.from(d.nodeValues.values());
            else if (d.kind === "trie") items = trieWordsWithPrefix(d, "").map((w) => ({ type: "str", value: w, displayValue: w }));
            else throw new LanguageError("Cannot iterate over union-find groups.", stmt.line, "Evaluator");
            rows = items.map((item) => ({ key: item }));
          } else if (iterVal.type === "object") {
            const hr = await invokeObjectHook(iterVal.value, "each", [], stmt.line);
            if (!hr.found) {
              throw new LanguageError(`Cannot loop over '${iterVal.value.classDef.name}'. Define 'when each()' on '${iterVal.value.classDef.name}'.`, stmt.line, "Evaluator");
            }
            if (hr.value.type === "generator") {
              while (true) {
                await tick();
                const step = await hr.value.value.pullNext();
                if (step.done) break;
                if (stmt.destructureTarget) bindDestructure(stmt.destructureTarget, step.value, scope, stmt.line);
                else writeVariable(scope, stmt.varName, cloneValue(step.value), { line: stmt.line });
                const signal = await execBlock(stmt.body, scope, isImport);
                if (signal) {
                  if (signal.kind === "stop") { hr.value.value.close(); break; }
                  if (signal.kind === "skip") continue;
                  hr.value.value.close();
                  pendingSignal = signal;
                  break;
                }
              }
              break;
            }
            if (hr.value.type !== "list") {
              throw new LanguageError(
                `'when each()' hook on '${iterVal.value.classDef.name}' must return a list or generator, got '${typeNameOf(hr.value)}'.`,
                hr.hookLine,
                "Evaluator",
                "type",
              );
            }
            rows = hr.value.value.map((item) => ({ key: item }));
          } else if (iterVal.type === "str") {
            if (stmt.valueVarName) throw new LanguageError(`Two loop variables '${stmt.varName}, ${stmt.valueVarName}' require a dictionary.`, stmt.line, "Evaluator");
            rows = Array.from(iterVal.value, (ch) => ({ key: { type: "str", value: ch, displayValue: ch } }));
          } else {
            throw new LanguageError(`'for each' requires a list, set, dictionary, generator, or string (got '${iterVal.type}').`, stmt.line, "Evaluator");
          }

          for (let idx = 0; idx < rows.length; idx++) {
            const row = rows[idx];
            await tick();
            if (stmt.destructureTarget) {
              bindDestructure(stmt.destructureTarget, row.key, scope, stmt.line);
            } else {
              if (stmt.varName !== "_") writeVariable(scope, stmt.varName, cloneValue(row.key), { line: stmt.line });
              if (stmt.valueVarName && stmt.valueVarName !== "_" && row.value) writeVariable(scope, stmt.valueVarName, cloneValue(row.value), { line: stmt.line });
              if (stmt.posVarName && stmt.posVarName !== "_") writeVariable(scope, stmt.posVarName, { type: "int", value: idx + 1, displayValue: String(idx + 1) }, { line: stmt.line });
            }
            const signal = await execBlock(stmt.body, scope, isImport);
            if (signal) {
              if (signal.kind === "stop") break;
              if (signal.kind === "skip") continue;
              pendingSignal = signal;
              break;
            }
          }
          break;
        }

        case "FOR": {
          const startVal = await evalExpr(stmt.startExpr, scope);
          const endVal = await evalExpr(stmt.endExpr, scope);
          if (!isNumeric(startVal) || !isNumeric(endVal)) throw new LanguageError("Loop 'from' and 'to' values must be numbers.", stmt.line, "Evaluator");

          if (stmt.counters.length === 0) {
            const count = Math.floor(Math.abs(endVal.value - startVal.value)) + 1;
            for (let r = 0; r < count; r++) {
              await tick();
              const signal = await execBlock(stmt.body, scope, isImport);
              if (signal) {
                if (signal.kind === "stop") break;
                if (signal.kind === "skip") continue;
                pendingSignal = signal;
                break;
              }
            }
          } else {
            const counterCells = stmt.counters.map((cName) =>
              writeVariable(scope, cName, { type: startVal.type, value: startVal.value, displayValue: startVal.displayValue }),
            );
            const countingUp = startVal.value <= endVal.value;
            const withinBounds = (): boolean =>
              counterCells.every((cell) => {
                const v = cell.value as number;
                return countingUp ? v <= endVal.value : v >= endVal.value;
              });
            while (withinBounds()) {
              await tick();
              const signal = await execBlock(stmt.body, scope, isImport);
              if (signal) {
                if (signal.kind === "stop") break;
                if (signal.kind === "skip") continue;
                pendingSignal = signal;
                break;
              }
            }
          }
          break;
        }
      }
      } finally {
        if (profileDepth > 0) {
          const endMs = typeof performance !== "undefined" ? performance.now() : Date.now();
          const prev = profileMap.get(stmt.line) ?? { hits: 0, timeMs: 0 };
          prev.hits += 1;
          prev.timeMs += Math.max(0, endMs - profStart);
          profileMap.set(stmt.line, prev);
        }
      }

      if (pendingSignal) {
        if (pendingSignal.kind === "goto" && localLabels.has(pendingSignal.label)) {
          await tick();
          stmtIdx = localLabels.get(pendingSignal.label)! - 1;
          continue;
        }
        return pendingSignal;
      }
    }
    return null;
  }

  try {
    await execBlock(statements, globalScopeObj, false);
    if (options.runTestsOnly && registeredTests.length > 0 && testReports.length === 0) {
      await runRegisteredTests(null);
    }
    // Keep program running until all active timers finish or are cancelled
    while (!exitRequested && activeTimerPromises.length > 0) {
      const batch = activeTimerPromises.splice(0, activeTimerPromises.length);
      await Promise.all(batch);
    }
    // Keep interactive form programs running until Stop is pressed or `exit` runs
    while (!exitRequested && formHandlers.size > 0 && onWaitFormEvent) {
      if (shouldStop()) throw new StoppedError();
      const ev = await onWaitFormEvent();
      if (ev.kind === "stop") break;
      if (ev.kind === "change") {
        const val: RuntimeValue =
          typeof ev.value === "number"
            ? { type: Number.isInteger(ev.value) ? "int" : "float", value: ev.value, displayValue: String(ev.value) }
            : typeof ev.value === "boolean"
              ? BOOL_MODE.make(ev.value)
              : { type: "str", value: String(ev.value), displayValue: String(ev.value) };
        writeVariable(globalScopeObj, ev.varName, val);
      } else if (ev.kind === "click") {
        const body = formHandlers.get(ev.handlerId);
        if (body) await execBlock(body, globalScopeObj, false);
      }
    }
  } finally {
    for (const tm of activeTimers) tm.cancelled = true;
    activeTimers.clear();
  }

  const finalProfile = profileMap.size > 0 ? getProfileStats() : undefined;
  if (finalProfile && onProfileReport) onProfileReport(finalProfile);

  return {
    variables: snapshotGlobals(),
    functions: snapshotFunctions(),
    output: outputLines,
    stepsUsed: stepCounter,
    profileStats: finalProfile,
    testReports: testReports.length > 0 ? testReports : undefined,
    definedTests: registeredTests.map((t) => t.name),
  };
}

export async function runProgramAsync(sourceCode: string, options: RunOptions = {}): Promise<RunResult> {
  const lines = sourceCode.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const startMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = (): number => Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - startMs) * 100) / 100;

  let engineUsed: "compiler" | "interpreter" = "interpreter";
  try {
    const tokens = tokenize(sourceCode);
    const statements = parse(tokens);

    let result: EvaluateResult | null = null;
    if (canUseCompiledEngine(statements, options)) {
      const compiled = tryCompileProgram(statements);
      if (compiled) {
        engineUsed = "compiler";
        result = compiled(options);
        if (!result) engineUsed = "interpreter";
      }
    }
    if (!result) {
      result = await evaluateAsync(statements, options);
    }

    return {
      ok: true,
      stopped: false,
      variables: result.variables,
      functions: result.functions,
      output: result.output,
      error: null,
      statementCount: statements.length,
      elapsedMs: elapsed(),
      stepsUsed: result.stepsUsed,
      profileStats: result.profileStats,
      testReports: result.testReports,
      definedTests: result.definedTests,
      engineUsed,
    };
  } catch (err) {
    if (err instanceof StoppedError) {
      return { ok: false, stopped: true, variables: [], functions: [], output: [], error: null, statementCount: 0, elapsedMs: elapsed(), engineUsed };
    }
    if (err instanceof LanguageError) {
      return {
        ok: false,
        stopped: false,
        variables: [],
        functions: [],
        output: [],
        error: {
          stage: err.stage,
          line: err.line,
          column: err.column,
          learnMoreKey: err.learnMoreKey,
          message: err.message,
          sourceLine: lines[err.line - 1] ?? "",
        },
        statementCount: 0,
        elapsedMs: elapsed(),
        engineUsed,
      };
    }
    const detail = err instanceof Error ? err.message : "Unknown internal error.";
    return {
      ok: false,
      stopped: false,
      variables: [],
      functions: [],
      output: [],
      error: {
        stage: "Runtime",
        line: 1,
        message: `Something went wrong inside Arios, not in your code. (${detail})`,
        sourceLine: lines[0] ?? "",
      },
      statementCount: 0,
      elapsedMs: elapsed(),
      engineUsed,
    };
  }
}
