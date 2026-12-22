import {
  applyBinaryOp,
  applySlice,
  BOOL_MODE,
  callSimpleBuiltin,
  cloneValue,
  comparePair,
  computeGcd,
  convertInputToBool,
  convertToBool,
  convertToFloat,
  convertToInt,
  convertToStr,
  formatDisplayValue,
  formatRuntimeValue,
  isNumeric,
  isPrimeInt,
  REMOVED_BUILTINS,
  resolveIndex,
  resolveInsertIndex,
  valuesEqual,
} from "./builtins.js";
import { LanguageError, StoppedError } from "./errors.js";
import { tokenize } from "./lexer.js";
import { parse } from "./parser.js";
import type {
  EvaluateResult,
  ExprNode,
  FlowSignal,
  FuncDefNode,
  FunctionSnapshot,
  MutationTargetNode,
  RunOptions,
  RunResult,
  RuntimeValue,
  Scope,
  StmtNode,
  VariableCell,
  VariableSnapshot,
} from "./types.js";

export const MAX_CALL_DEPTH = 200;
export const MAX_OUTPUT_LINES = 10000;
export const START_ADDRESS = 1000;
const YIELD_EVERY_STEPS = 2000;

function cellToRuntimeValue(cell: VariableCell): RuntimeValue {
  if (cell.type === "int") return { type: "int", value: cell.value as number, displayValue: cell.displayValue };
  if (cell.type === "float") return { type: "float", value: cell.value as number, displayValue: cell.displayValue };
  if (cell.type === "str") return { type: "str", value: cell.value as string, displayValue: cell.displayValue };
  if (cell.type === "bool") return { type: "bool", value: cell.value as boolean, displayValue: cell.displayValue };
  return { type: "list", value: cell.value as RuntimeValue[], displayValue: formatRuntimeValue(cell) };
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

export async function evaluateAsync(statements: StmtNode[], options: RunOptions = {}): Promise<EvaluateResult> {
  const onOutput = typeof options.onOutput === "function" ? options.onOutput : () => {};
  const onInput = typeof options.onInput === "function" ? options.onInput : async () => "";
  const onStep = typeof options.onStep === "function" ? options.onStep : null;
  const onLoadImport = typeof options.onLoadImport === "function" ? options.onLoadImport : null;
  const onConfirmImportUrl = typeof options.onConfirmImportUrl === "function" ? options.onConfirmImportUrl : null;
  const shouldStop = typeof options.shouldStop === "function" ? options.shouldStop : () => false;
  const yieldToUI = Boolean(options.yieldToUI);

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
  const errorStack: string[] = [];

  function emitOutput(lineText: string, line: number): void {
    if (outputLines.length >= MAX_OUTPUT_LINES) {
      throw new LanguageError(`Output limit reached (stopped at ${MAX_OUTPUT_LINES} lines).`, line || 1, "Evaluator");
    }
    outputLines.push(lineText);
    onOutput(lineText);
  }

  function snapshotGlobals(): VariableSnapshot[] {
    return Array.from(globalScopeObj.vars.values()).map((cell) => ({
      name: cell.name,
      address: cell.address,
      type: cell.type,
      value: cell.type === "list" ? formatRuntimeValue(cell) : (cell.value as number | string | boolean),
      displayValue: formatRuntimeValue(cell),
    }));
  }

  function snapshotFunctions(): FunctionSnapshot[] {
    return Array.from(functions.values()).map((fn) => ({
      name: fn.name,
      params: fn.params,
      line: fn.line,
    }));
  }

  function writeVariable(scope: Scope, name: string, data: RuntimeValue): VariableCell {
    const existing = scope.vars.get(name);
    if (existing) {
      existing.value = data.value;
      existing.displayValue = formatRuntimeValue(data);
      existing.type = data.type;
      return existing;
    }
    const address = nextAddress++;
    const cell: VariableCell = {
      name,
      address,
      value: data.value,
      displayValue: formatRuntimeValue(data),
      type: data.type,
    };
    scope.vars.set(name, cell);
    memory.set(address, cell);
    return cell;
  }

  async function writeTargetValue(targetNode: MutationTargetNode, scope: Scope, newVal: RuntimeValue): Promise<void> {
    if (targetNode.type === "VAR_REF") {
      writeVariable(scope, targetNode.name, newVal);
      return;
    }
    const parent = await evalExpr(targetNode.target, scope);
    if (parent.type !== "list") {
      throw new LanguageError("Cannot update an item inside a non-list value.", targetNode.line, "Evaluator");
    }
    const idx = resolveIndex(parent.value.length, await evalExpr(targetNode.index, scope), "list", targetNode.line);
    parent.value[idx] = cloneValue(newVal);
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
    const shouldRetry = allowRetry && tryDepth === 0;
    while (true) {
      if (shouldStop()) throw new StoppedError();
      const rawText = await onInput({ beforeText: node.beforeText, afterText: node.afterText, varName: node.varName });
      if (shouldStop()) throw new StoppedError();
      const strVal: RuntimeValue = { type: "str", value: String(rawText), displayValue: String(rawText) };
      if (!converter) {
        writeVariable(scope, node.varName, strVal);
        return strVal;
      }
      try {
        const finalVal = converter(strVal, node.line);
        writeVariable(scope, node.varName, finalVal);
        return finalVal;
      } catch (err) {
        if (err instanceof StoppedError) throw err;
        if (!shouldRetry || !(err instanceof LanguageError)) throw err;
        emitOutput(`Invalid input (${err.message}). Please try again.`, node.line);
      }
    }
  }

  async function loadAndRunImport(target: string, line: number): Promise<void> {
    const isUrl = /^https:\/\//i.test(target);
    const key = isUrl ? target : `lib:${target.replace(/\.ars$/i, "")}`;

    if (!isUrl) {
      if (target.includes("..") || target.includes("/") || target.includes("\\") || /^http:/i.test(target)) {
        throw new LanguageError(
          `Invalid import target '${target}'. Use a library name from libraries/ or an https:// link.`,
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
        if (!allowed) {
          throw new LanguageError(`Import cancelled by user: ${target}`, line, "Evaluator");
        }
      } else {
        throw new LanguageError(`Cannot load remote link '${target}' without user confirmation.`, line, "Evaluator");
      }
    }

    if (!onLoadImport) {
      throw new LanguageError(`Import loader is unavailable for '${target}'.`, line, "Evaluator");
    }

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
      await execBlock(libStmts, globalScopeObj, true);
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

  async function evalExpr(node: ExprNode, scope: Scope): Promise<RuntimeValue> {
    await tick();

    switch (node.type) {
      case "LITERAL": {
        if (node.dataType === "bool") return BOOL_MODE.literal(node.value);
        if (node.dataType === "str") return { type: "str", value: node.value, displayValue: node.value };
        return {
          type: node.dataType,
          value: node.value,
          displayValue: formatDisplayValue(node.dataType, node.value, node.raw),
        };
      }

      case "LIST_LITERAL": {
        const items: RuntimeValue[] = [];
        for (const itemNode of node.items) items.push(cloneValue(await evalExpr(itemNode, scope)));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "INDEX": {
        const target = await evalExpr(node.target, scope);
        const idxVal = await evalExpr(node.index, scope);
        if (target.type === "list") {
          const idx = resolveIndex(target.value.length, idxVal, "list", node.line);
          return cloneValue(target.value[idx]);
        }
        if (target.type === "str") {
          const idx = resolveIndex(target.value.length, idxVal, "string", node.line);
          const ch = target.value[idx];
          return { type: "str", value: ch, displayValue: ch };
        }
        throw new LanguageError(
          `Cannot index into a '${target.type}' value. Only lists and strings can be indexed.`,
          node.line,
          "Evaluator",
        );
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

      case "NUMBER_PROP": {
        const val = await evalExpr(node.operand, scope);
        if (val.type !== "int") {
          throw new LanguageError(`'${node.op}' requires an integer (got '${val.type}').`, node.line, "Evaluator");
        }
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
        if (!isNumeric(v) || !isNumeric(lo) || !isNumeric(hi)) {
          throw new LanguageError("'between' requires numbers.", node.line, "Evaluator");
        }
        return BOOL_MODE.make(v.value >= lo.value && v.value <= hi.value);
      }

      case "FIRST_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "str") {
          throw new LanguageError(`'first of' requires a list or string (got '${t.type}').`, node.line, "Evaluator");
        }
        if (t.value.length === 0) {
          throw new LanguageError(`Cannot get 'first of' an empty ${t.type === "list" ? "list" : "string"}.`, node.line, "Evaluator");
        }
        return t.type === "list" ? cloneValue(t.value[0]) : { type: "str", value: t.value[0], displayValue: t.value[0] };
      }

      case "LAST_OF": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "str") {
          throw new LanguageError(`'last of' requires a list or string (got '${t.type}').`, node.line, "Evaluator");
        }
        if (t.value.length === 0) {
          throw new LanguageError(`Cannot get 'last of' an empty ${t.type === "list" ? "list" : "string"}.`, node.line, "Evaluator");
        }
        return t.type === "list"
          ? cloneValue(t.value[t.value.length - 1])
          : { type: "str", value: t.value[t.value.length - 1], displayValue: t.value[t.value.length - 1] };
      }

      case "EMPTY_CHECK": {
        const t = await evalExpr(node.target, scope);
        if (t.type !== "list" && t.type !== "str") {
          throw new LanguageError(`'empty' requires a list or string (got '${t.type}').`, node.line, "Evaluator");
        }
        return BOOL_MODE.make(t.value.length === 0);
      }

      case "FIND_IN":
      case "FIND_ALL_IN":
      case "COUNT_IN": {
        const needle = await evalExpr(node.needle, scope);
        const container = await evalExpr(node.target, scope);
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
        throw new LanguageError(`Cannot search in a '${container.type}' value (use a list or string).`, node.line, "Evaluator");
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
        if (nVal.type !== "int" || nVal.value < 0) {
          throw new LanguageError(`'take ${node.side}' requires a non-negative integer.`, node.line, "Evaluator");
        }
        if (target.type !== "list" && target.type !== "str") {
          throw new LanguageError(`'take ${node.side}' requires a list or string.`, node.line, "Evaluator");
        }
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
        if (nVal.type !== "int" || nVal.value < 0) {
          throw new LanguageError("'skip first' requires a non-negative integer.", node.line, "Evaluator");
        }
        if (target.type !== "list" && target.type !== "str") {
          throw new LanguageError("'skip first' requires a list or string.", node.line, "Evaluator");
        }
        if (target.type === "str") {
          const s = target.value.slice(nVal.value);
          return { type: "str", value: s, displayValue: s };
        }
        const items = target.value.slice(nVal.value).map(cloneValue);
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "COMPREHENSION": {
        const iterLists: RuntimeValue[][] = [];
        for (const b of node.bindings) {
          const val = await evalExpr(b.iterNode, scope);
          if (val.type === "list") iterLists.push(val.value);
          else if (val.type === "str") iterLists.push(Array.from(val.value, (ch) => ({ type: "str", value: ch, displayValue: ch })));
          else throw new LanguageError(`'each' requires a list or string (got '${val.type}').`, node.line, "Evaluator");
        }
        const len = Math.min(...iterLists.map((l) => l.length));
        const result: RuntimeValue[] = [];
        const localScope: Scope = { vars: new Map(), parent: scope };
        try {
          for (let i = 0; i < len; i++) {
            await tick();
            for (let bIdx = 0; bIdx < node.bindings.length; bIdx++) {
              writeVariable(localScope, node.bindings[bIdx].varName, cloneValue(iterLists[bIdx][i]));
            }
            if (node.whereNode && !BOOL_MODE.isTruthy(await evalExpr(node.whereNode, localScope))) continue;
            if (node.giveNode) result.push(cloneValue(await evalExpr(node.giveNode, localScope)));
            else result.push(cloneValue(iterLists[0][i]));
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
        if (iterVal.type === "list") items = iterVal.value;
        else if (iterVal.type === "str") items = Array.from(iterVal.value, (ch) => ({ type: "str", value: ch, displayValue: ch }));
        else {
          throw new LanguageError(`'${node.type === "ANY_WHERE" ? "any" : "all"}' requires a list or string.`, node.line, "Evaluator");
        }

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
          } else {
            out.push(cloneValue(item));
          }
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
          if (row.type !== "list") {
            throw new LanguageError(`'transpose' requires every row to be a list (row ${r + 1} is '${row.type}').`, node.line, "Evaluator");
          }
          if (colCount === -1) colCount = row.value.length;
          else if (row.value.length !== colCount) {
            throw new LanguageError(
              `Cannot transpose: rows have different lengths (row 1 has ${colCount}, row ${r + 1} has ${row.value.length}).`,
              node.line,
              "Evaluator",
            );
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
        if (grid.type !== "list") throw new LanguageError(`'column' requires a 2D list (got '${grid.type}').`, node.line, "Evaluator");
        const out: RuntimeValue[] = [];
        for (let r = 0; r < grid.value.length; r++) {
          const row = grid.value[r];
          if (row.type !== "list") {
            throw new LanguageError(`'column' requires every row to be a list (row ${r + 1} is '${row.type}').`, node.line, "Evaluator");
          }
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
        if (listVal.type !== "list") throw new LanguageError(`'join' requires a list (got '${listVal.type}').`, node.line, "Evaluator");
        if (sepVal.type !== "str") throw new LanguageError(`'join ... with ...' requires a string separator (got '${sepVal.type}').`, node.line, "Evaluator");
        const joined = listVal.value.map((item) => formatRuntimeValue(item, false)).join(sepVal.value);
        return { type: "str", value: joined, displayValue: joined };
      }

      case "SPLIT_BY": {
        const strVal = await evalExpr(node.target, scope);
        const sepVal = await evalExpr(node.sepNode, scope);
        if (strVal.type !== "str" || sepVal.type !== "str") {
          throw new LanguageError("'split ... by ...' requires two strings.", node.line, "Evaluator");
        }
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

      case "GCD_OF": {
        const a = await evalExpr(node.a, scope);
        const b = await evalExpr(node.b, scope);
        if (a.type !== "int" || b.type !== "int") throw new LanguageError("'gcd of a and b' requires two integers.", node.line, "Evaluator");
        const g = computeGcd(a.value, b.value);
        return { type: "int", value: g, displayValue: String(g) };
      }

      case "FACTORIAL_OF": {
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int" || nVal.value < 0) {
          throw new LanguageError("'factorial of n' requires a non-negative integer.", node.line, "Evaluator");
        }
        if (nVal.value > 170) throw new LanguageError("factorial input is too large (maximum 170).", node.line, "Evaluator");
        let prod = 1;
        for (let k = 2; k <= nVal.value; k++) prod *= k;
        return { type: "int", value: prod, displayValue: String(prod) };
      }

      case "DIGITS_OF": {
        const nVal = await evalExpr(node.n, scope);
        if (nVal.type !== "int") throw new LanguageError("'digits of n' requires an integer.", node.line, "Evaluator");
        const str = String(Math.abs(nVal.value));
        const items: RuntimeValue[] = Array.from(str, (ch) => ({ type: "int", value: Number(ch), displayValue: ch }));
        return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
      }

      case "ADDR_OF": {
        const found = lookupVariable(scope, node.name);
        if (!found) {
          throw new LanguageError(`Cannot take address '#${node.name}': variable '${node.name}' does not exist yet.`, node.line, "Evaluator");
        }
        return { type: "int", value: found.address, displayValue: String(found.address) };
      }

      case "DEREF": {
        const addrVal = await evalExpr(node.operand, scope);
        return cellToRuntimeValue(resolveAddressCell(addrVal, node.line));
      }

      case "ERROR_REF": {
        if (errorStack.length === 0) {
          throw new LanguageError(
            "'error' is a reserved word and can only be used inside a 'fail if error do' block.",
            node.line,
            "Evaluator",
          );
        }
        const msg = errorStack[errorStack.length - 1];
        return { type: "str", value: msg, displayValue: msg };
      }

      case "VAR_REF": {
        const found = lookupVariable(scope, node.name);
        if (!found) {
          let hint = "";
          if (node.name === "true") hint = " Did you mean 'True'? Booleans are capitalized.";
          if (node.name === "false") hint = " Did you mean 'False'? Booleans are capitalized.";
          throw new LanguageError(`Variable '${node.name}' does not exist yet.${hint}`, node.line, "Evaluator");
        }
        return cellToRuntimeValue(found);
      }

      case "UNARY_NEG": {
        const operand = await evalExpr(node.operand, scope);
        if (!isNumeric(operand)) {
          throw new LanguageError(`Cannot use '-' on a '${operand.type}' value. Only numbers can be negated.`, node.line, "Evaluator");
        }
        const negated = -operand.value === 0 ? 0 : -operand.value;
        const negatedRaw = node.operand.type === "LITERAL" && node.operand.dataType !== "bool" && node.operand.dataType !== "str"
          ? `-${node.operand.raw}`
          : undefined;
        return { type: operand.type, value: negated, displayValue: formatDisplayValue(operand.type, negated, negatedRaw) };
      }

      case "UNARY_POS": {
        const operand = await evalExpr(node.operand, scope);
        if (!isNumeric(operand)) {
          throw new LanguageError(`Cannot use '+' on a '${operand.type}' value. Only numbers are allowed.`, node.line, "Evaluator");
        }
        return operand;
      }

      case "UNARY_NOT":
        return BOOL_MODE.make(!BOOL_MODE.isTruthy(await evalExpr(node.operand, scope)));

      case "LOGIC_OP": {
        const leftTruth = BOOL_MODE.isTruthy(await evalExpr(node.left, scope));
        if (node.op === "and") return leftTruth ? BOOL_MODE.make(BOOL_MODE.isTruthy(await evalExpr(node.right, scope))) : BOOL_MODE.make(false);
        if (node.op === "or") return leftTruth ? BOOL_MODE.make(true) : BOOL_MODE.make(BOOL_MODE.isTruthy(await evalExpr(node.right, scope)));
        if (node.op === "nand") return !leftTruth ? BOOL_MODE.make(true) : BOOL_MODE.make(!BOOL_MODE.isTruthy(await evalExpr(node.right, scope)));
        if (node.op === "nor") return leftTruth ? BOOL_MODE.make(false) : BOOL_MODE.make(!BOOL_MODE.isTruthy(await evalExpr(node.right, scope)));
        const rightTruth = BOOL_MODE.isTruthy(await evalExpr(node.right, scope));
        if (node.op === "xor") return BOOL_MODE.make(leftTruth !== rightTruth);
        return BOOL_MODE.make(leftTruth === rightTruth);
      }

      case "BITWISE_OP":
      case "SHIFT_OP":
      case "BINARY_OP":
        return applyBinaryOp(node.op, await evalExpr(node.left, scope), await evalExpr(node.right, scope), node.line);

      case "COMPARE":
        return BOOL_MODE.make(comparePair(node.op, await evalExpr(node.left, scope), await evalExpr(node.right, scope), node.line));

      case "COMPARE_CHAIN": {
        let prev = await evalExpr(node.operands[0], scope);
        for (let i = 0; i < node.ops.length; i++) {
          const curr = await evalExpr(node.operands[i + 1], scope);
          if (!comparePair(node.ops[i], prev, curr, node.line)) return BOOL_MODE.make(false);
          prev = curr;
        }
        return BOOL_MODE.make(true);
      }

      case "CALL": {
        const name = node.name;

        if (Object.prototype.hasOwnProperty.call(REMOVED_BUILTINS, name)) {
          throw new LanguageError(
            `Function '${name}()' was removed in Arios v9. Use: ${REMOVED_BUILTINS[name]}`,
            node.line,
            "Evaluator",
          );
        }

        if (name === "print") {
          const parts: string[] = [];
          for (const a of node.args) parts.push(formatRuntimeValue(await evalExpr(a, scope), false));
          emitOutput(parts.join(" "), node.line);
          return BOOL_MODE.make(true);
        }

        if (name === "input") {
          if (node.args.length > 1) {
            throw new LanguageError(`input() expects 0 or 1 argument, but got ${node.args.length}.`, node.line, "Evaluator");
          }
          const promptText = node.args.length === 1 ? formatRuntimeValue(await evalExpr(node.args[0], scope)) : "";
          if (shouldStop()) throw new StoppedError();
          const rawText = await onInput({ beforeText: promptText, afterText: "", varName: "" });
          if (shouldStop()) throw new StoppedError();
          return { type: "str", value: String(rawText), displayValue: String(rawText) };
        }

        if (name === "int" || name === "float" || name === "str" || name === "bool") {
          if (node.args.length !== 1) {
            throw new LanguageError(`${name}() expects 1 argument, but got ${node.args.length}.`, node.line, "Evaluator");
          }
          const converter =
            name === "int" ? convertToInt : name === "float" ? convertToFloat : name === "str" ? convertToStr : convertToBool;
          if (node.args[0].type === "GET") {
            return runGet(node.args[0], scope, name === "bool" ? convertInputToBool : converter, !inInputUntil);
          }
          return converter(await evalExpr(node.args[0], scope), node.line);
        }

        // Evaluate arguments once for simple built-ins or user functions
        const simpleNames = new Set([
          "len", "append", "sort", "reverse", "sum", "avg", "range", "randint", "random", "min", "max", "abs",
        ]);
        if (simpleNames.has(name)) {
          const vals: RuntimeValue[] = [];
          for (const argNode of node.args) vals.push(await evalExpr(argNode, scope));
          const res = callSimpleBuiltin(name, vals, node.line);
          if (res !== null) return res;
        }

        const fn = functions.get(name);
        if (!fn) {
          throw new LanguageError(
            `Unknown function '${name}'. Functions must be defined before they're called.`,
            node.line,
            "Evaluator",
          );
        }
        if (node.args.length !== fn.params.length) {
          const w = fn.params.length === 1 ? "argument" : "arguments";
          throw new LanguageError(
            `Function '${fn.name}' expects ${fn.params.length} ${w}, but got ${node.args.length}.`,
            node.line,
            "Evaluator",
          );
        }
        if (callDepth >= MAX_CALL_DEPTH) {
          throw new LanguageError(
            `Function '${fn.name}' called itself too many times (stopped at depth ${MAX_CALL_DEPTH} to prevent infinite recursion).`,
            node.line,
            "Evaluator",
          );
        }

        const evaluatedArgs: RuntimeValue[] = [];
        for (const argNode of node.args) evaluatedArgs.push(await evalExpr(argNode, scope));

        const localScope: Scope = { vars: new Map(), parent: globalScopeObj };
        for (let i = 0; i < fn.params.length; i++) writeVariable(localScope, fn.params[i], evaluatedArgs[i]);

        callDepth++;
        try {
          const signal = await execBlock(fn.body, localScope, false);
          if (signal && signal.kind === "return") return signal.value;
        } finally {
          callDepth--;
          for (const cell of localScope.vars.values()) memory.delete(cell.address);
        }

        throw new LanguageError(
          `Function '${fn.name}' ended without returning a value. Every path must hit a 'return'.`,
          fn.line,
          "Evaluator",
        );
      }
    }
  }

  async function execBlock(stmtList: StmtNode[], scope: Scope, isImport: boolean): Promise<FlowSignal | null> {
    for (const stmt of stmtList) {
      await tick();

      if (onStep && !isImport) {
        await onStep({
          line: stmt.line,
          variables: snapshotGlobals(),
          functions: snapshotFunctions(),
        });
        if (shouldStop()) throw new StoppedError();
      }

      switch (stmt.type) {
        case "IMPORT":
          await loadAndRunImport(stmt.target, stmt.line);
          break;

        case "ASSIGNMENT":
          writeVariable(scope, stmt.name, await evalExpr(stmt.valueNode, scope));
          break;

        case "MULTI_ASSIGN": {
          const evaluatedValues: RuntimeValue[] = [];
          for (const valNode of stmt.valueNodes) {
            evaluatedValues.push(cloneValue(await evalExpr(valNode, scope)));
          }
          for (let k = 0; k < stmt.targets.length; k++) {
            writeVariable(scope, stmt.targets[k], evaluatedValues[k]);
          }
          break;
        }

        case "INPUT_UNTIL": {
          while (true) {
            if (shouldStop()) throw new StoppedError();
            let inputErr: string | null = null;
            inInputUntil = true;
            try {
              if (stmt.stmt.type === "GET") {
                await runGet(stmt.stmt, scope, null, false);
              } else if (stmt.stmt.type === "CALL_STMT") {
                await evalExpr(stmt.stmt.call, scope);
              } else if (stmt.stmt.type === "ASSIGNMENT") {
                writeVariable(scope, stmt.stmt.name, await evalExpr(stmt.stmt.valueNode, scope));
              }
            } catch (err) {
              if (err instanceof StoppedError) throw err;
              if (err instanceof LanguageError && err.stage !== "Lexer" && err.stage !== "Parser") {
                inputErr = err.message;
              } else {
                throw err;
              }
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

        case "TRY_FAIL": {
          let caughtError: LanguageError | null = null;
          tryDepth++;
          try {
            const signal = await execBlock(stmt.tryBody, scope, isImport);
            if (signal) return signal;
          } catch (err) {
            if (err instanceof StoppedError) throw err;
            if (err instanceof LanguageError && err.stage !== "Lexer" && err.stage !== "Parser") {
              caughtError = err;
            } else {
              throw err;
            }
          } finally {
            tryDepth--;
          }
          if (caughtError !== null) {
            errorStack.push(caughtError.message);
            try {
              const failSignal = await execBlock(stmt.failBody, scope, isImport);
              if (failSignal) return failSignal;
            } finally {
              errorStack.pop();
            }
          }
          break;
        }

        case "DELETE_VARS": {
          for (const varName of stmt.names) {
            const cell = scope.vars.get(varName);
            if (!cell) {
              throw new LanguageError(
                `Cannot delete '${varName}': no variable with that name exists in the current scope.`,
                stmt.line,
                "Evaluator",
              );
            }
            scope.vars.delete(varName);
            memory.delete(cell.address);
          }
          break;
        }

        case "ADD_TO": {
          const count = stmt.countNode ? await evalExpr(stmt.countNode, scope) : ({ type: "int", value: 1, displayValue: "1" } as const);
          if (count.type !== "int" || count.value < 0) {
            throw new LanguageError("'add N of x to ...' requires a non-negative integer count.", stmt.line, "Evaluator");
          }
          const val = await evalExpr(stmt.valueNode, scope);
          const targetVal = await evalExpr(stmt.target, scope);
          if (targetVal.type === "list") {
            const toInsert: RuntimeValue[] = [];
            for (let k = 0; k < count.value; k++) toInsert.push(cloneValue(val));
            if (stmt.indexNode) {
              const idx = resolveInsertIndex(targetVal.value.length, await evalExpr(stmt.indexNode, scope), stmt.line);
              targetVal.value.splice(idx, 0, ...toInsert);
            } else {
              targetVal.value.push(...toInsert);
            }
          } else if (targetVal.type === "str") {
            const piece = formatRuntimeValue(val, false).repeat(count.value);
            let updated: string;
            if (stmt.indexNode) {
              const idx = resolveInsertIndex(targetVal.value.length, await evalExpr(stmt.indexNode, scope), stmt.line);
              updated = targetVal.value.slice(0, idx) + piece + targetVal.value.slice(idx);
            } else {
              updated = targetVal.value + piece;
            }
            await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          } else {
            throw new LanguageError(`'add ... to ...' requires a list or string target (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "REMOVE_FROM": {
          const targetVal = await evalExpr(stmt.target, scope);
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
            throw new LanguageError(`'remove ... from ...' requires a list or string target (got '${targetVal.type}').`, stmt.line, "Evaluator");
          }
          break;
        }

        case "REPLACE_AT": {
          const targetVal = await evalExpr(stmt.target, scope);
          const idxVal = await evalExpr(stmt.indexNode, scope);
          const newVal = await evalExpr(stmt.valueNode, scope);
          if (targetVal.type === "list") {
            const idx = resolveIndex(targetVal.value.length, idxVal, "list", stmt.line);
            targetVal.value[idx] = cloneValue(newVal);
          } else if (targetVal.type === "str") {
            const idx = resolveIndex(targetVal.value.length, idxVal, "string", stmt.line);
            const updated = targetVal.value.slice(0, idx) + formatRuntimeValue(newVal, false) + targetVal.value.slice(idx + 1);
            await writeTargetValue(stmt.target, scope, { type: "str", value: updated, displayValue: updated });
          } else {
            throw new LanguageError(`'replace ... in ... with ...' requires a list or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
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
          if (targetVal.type !== "list") throw new LanguageError("'swap i and j in list' requires a list.", stmt.line, "Evaluator");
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
          const temp = { value: cellA.value, displayValue: cellA.displayValue, type: cellA.type };
          cellA.value = cellB.value;
          cellA.displayValue = cellB.displayValue;
          cellA.type = cellB.type;
          cellB.value = temp.value;
          cellB.displayValue = temp.displayValue;
          cellB.type = temp.type;
          break;
        }

        case "CLEAR_TARGET": {
          const targetVal = await evalExpr(stmt.target, scope);
          if (targetVal.type === "list") targetVal.value.length = 0;
          else if (targetVal.type === "str") {
            await writeTargetValue(stmt.target, scope, { type: "str", value: "", displayValue: "" });
          } else {
            throw new LanguageError(`'clear' requires a list or string (got '${targetVal.type}').`, stmt.line, "Evaluator");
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
          if (container.type === "str") throw new LanguageError("Strings cannot be changed by index.", stmt.line, "Evaluator");
          if (container.type !== "list") {
            throw new LanguageError(`Cannot assign by index on a '${container.type}' value.`, stmt.line, "Evaluator");
          }
          const idx = resolveIndex(container.value.length, await evalExpr(stmt.indexNode, scope), "list", stmt.line);
          const right = await evalExpr(stmt.valueNode, scope);
          const nextVal =
            stmt.type === "INDEX_COMPOUND_ASSIGN"
              ? applyBinaryOp(stmt.op, container.value[idx], right, stmt.line)
              : right;
          container.value[idx] = cloneValue(nextVal);
          break;
        }

        case "DEREF_ASSIGN": {
          const cell = resolveAddressCell(await evalExpr(stmt.addrNode, scope), stmt.line);
          const val = await evalExpr(stmt.valueNode, scope);
          cell.value = val.value;
          cell.displayValue = formatRuntimeValue(val);
          cell.type = val.type;
          break;
        }

        case "DEREF_COMPOUND_ASSIGN": {
          const cell = resolveAddressCell(await evalExpr(stmt.addrNode, scope), stmt.line);
          const result = applyBinaryOp(stmt.op, cellToRuntimeValue(cell), await evalExpr(stmt.valueNode, scope), stmt.line);
          cell.value = result.value;
          cell.displayValue = formatRuntimeValue(result);
          cell.type = result.type;
          break;
        }

        case "PUT": {
          let lineText = "";
          for (const part of stmt.parts) {
            if (part.kind === "text") lineText += part.value;
            else lineText += formatRuntimeValue(await evalExpr(part.node, scope), false);
          }
          emitOutput(lineText, stmt.line);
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
          writeVariable(scope, stmt.name, {
            type: cur.type,
            value: nextVal,
            displayValue: formatDisplayValue(cur.type, nextVal),
          });
          break;
        }

        case "FUNC_DEF":
          functions.set(stmt.name, stmt);
          break;

        case "RETURN":
          return { kind: "return", value: await evalExpr(stmt.valueNode, scope) };

        case "STOP":
          return { kind: "stop" };

        case "SKIP":
          return { kind: "skip" };

        case "IF": {
          let ranBranch = false;
          for (const branch of stmt.branches) {
            if (BOOL_MODE.isTruthy(await evalExpr(branch.condition, scope))) {
              ranBranch = true;
              const signal = await execBlock(branch.body, scope, isImport);
              if (signal) return signal;
              break;
            }
          }
          if (!ranBranch && stmt.elseBody) {
            const signal = await execBlock(stmt.elseBody, scope, isImport);
            if (signal) return signal;
          }
          break;
        }

        case "WHILE": {
          while (BOOL_MODE.isTruthy(await evalExpr(stmt.condition, scope))) {
            await tick();
            const signal = await execBlock(stmt.body, scope, isImport);
            if (signal) {
              if (signal.kind === "stop") break;
              if (signal.kind === "skip") continue;
              return signal;
            }
          }
          break;
        }

        case "FOR_EACH": {
          const iterVal = await evalExpr(stmt.iterExpr, scope);
          let items: RuntimeValue[];
          if (iterVal.type === "list") items = iterVal.value;
          else if (iterVal.type === "str") {
            items = Array.from(iterVal.value, (ch) => ({ type: "str", value: ch, displayValue: ch }));
          } else {
            throw new LanguageError(`'for each' requires a list or string (got '${iterVal.type}').`, stmt.line, "Evaluator");
          }

          for (let i = 0; i < items.length; i++) {
            await tick();
            writeVariable(scope, stmt.varName, cloneValue(items[i]));
            const signal = await execBlock(stmt.body, scope, isImport);
            if (signal) {
              if (signal.kind === "stop") break;
              if (signal.kind === "skip") continue;
              return signal;
            }
          }
          break;
        }

        case "FOR": {
          const startVal = await evalExpr(stmt.startExpr, scope);
          const endVal = await evalExpr(stmt.endExpr, scope);
          if (!isNumeric(startVal) || !isNumeric(endVal)) {
            throw new LanguageError("Loop 'from' and 'to' values must be numbers.", stmt.line, "Evaluator");
          }

          if (stmt.counters.length === 0) {
            const count = Math.floor(Math.abs(endVal.value - startVal.value)) + 1;
            for (let r = 0; r < count; r++) {
              await tick();
              const signal = await execBlock(stmt.body, scope, isImport);
              if (signal) {
                if (signal.kind === "stop") break;
                if (signal.kind === "skip") continue;
                return signal;
              }
            }
          } else {
            const counterCells = stmt.counters.map((cName) =>
              writeVariable(scope, cName, {
                type: startVal.type,
                value: startVal.value,
                displayValue: startVal.displayValue,
              }),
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
                return signal;
              }
            }
          }
          break;
        }
      }
    }
    return null;
  }

  await execBlock(statements, globalScopeObj, false);

  return {
    variables: snapshotGlobals(),
    functions: snapshotFunctions(),
    output: outputLines,
  };
}

export async function runProgramAsync(sourceCode: string, options: RunOptions = {}): Promise<RunResult> {
  const lines = sourceCode.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  try {
    const tokens = tokenize(sourceCode);
    const statements = parse(tokens);
    const result = await evaluateAsync(statements, options);

    return {
      ok: true,
      stopped: false,
      variables: result.variables,
      functions: result.functions,
      output: result.output,
      error: null,
      statementCount: statements.length,
    };
  } catch (err) {
    if (err instanceof StoppedError) {
      return { ok: false, stopped: true, variables: [], functions: [], output: [], error: null, statementCount: 0 };
    }
    if (err instanceof LanguageError) {
      return {
        ok: false,
        stopped: false,
        variables: [],
        functions: [],
        output: [],
        error: { stage: err.stage, line: err.line, message: err.message, sourceLine: lines[err.line - 1] ?? "" },
        statementCount: 0,
      };
    }
    const message = err instanceof Error ? err.message : "An unexpected error occurred.";
    return {
      ok: false,
      stopped: false,
      variables: [],
      functions: [],
      output: [],
      error: { stage: "Runtime", line: 1, message, sourceLine: lines[0] ?? "" },
      statementCount: 0,
    };
  }
}
