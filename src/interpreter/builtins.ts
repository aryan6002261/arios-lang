import { dsaLength, dsaTypeName, formatDsaValue, linkedListToArray, queueToArray, dequeToArray, treeSearch, trieFindNode, type DsaData } from "./dsaUtils.js";
import { LanguageError } from "./errors.js";
import { checkBigIntSize } from "./mathTextUtils.js";
import { formatObjectDefault, isSubclassOf, type BoundMethodData, type ClassDef, type ObjectData, type TraitDef } from "./oopUtils.js";
import { formatTableText } from "./tableUtils.js";
import type { DeclaredType, DictEntry, FunctionValueData, GeneratorState, RuntimeValue, TableData, TimerState } from "./types.js";

// ---------------------------------------------------------------------------
// CENTRALIZED BOOLEAN BEHAVIOUR (keep in one place!)
// ---------------------------------------------------------------------------
export const BOOL_MODE = {
  asIntegers: true,

  make(rawBool: boolean): RuntimeValue {
    const b = Boolean(rawBool);
    if (this.asIntegers) {
      return { type: "int", value: b ? 1 : 0, displayValue: b ? "1" : "0" };
    }
    return { type: "bool", value: b, displayValue: b ? "True" : "False" };
  },

  literal(rawBool: boolean): RuntimeValue {
    return this.make(rawBool);
  },

  isTruthy(val: RuntimeValue): boolean {
    if (val.type === "nothing") return false;
    if (val.type === "function" || val.type === "generator" || val.type === "timer") return true;
    if (val.type === "int" || val.type === "float") return val.value !== 0;
    if (val.type === "str") return val.value.length > 0;
    if (val.type === "list") return val.value.length > 0;
    if (val.type === "set") return val.value.length > 0;
    if (val.type === "dict") return val.value.length > 0;
    if (val.type === "table") return val.value.rows.length > 0;
    if (val.type === "dsa") return dsaLength(val.value) > 0;
    if (val.type === "object" || val.type === "class" || val.type === "trait" || val.type === "boundMethod") return true;
    if (val.type === "bool") return val.value;
    return false;
  },
};

export const BUILTIN_NAMES = new Set<string>([
  "int", "float", "str", "bool",
  "min", "max", "abs", "input", "print",
  "len", "append", "sort", "reverse", "sum", "avg", "range",
  "randint", "random",
]);

export const REMOVED_BUILTINS: Record<string, string> = {
  index: "find [x] in [list] (or find all [x] in [list])",
  remove: "remove [x] from [list] (or remove all [x] from [list] / remove at [i] from [list])",
  swap: "swap [a] and [b] (or swap [i] and [j] in [list])",
};

export function isNumeric(val: RuntimeValue): val is { type: "int" | "float"; value: number; displayValue: string } {
  return val.type === "int" || val.type === "float";
}

// Canonical hash key for set items & dictionary keys:
// 1, 1.0, and True ALL map to "n:1"; 0, 0.0, and False ALL map to "n:0".
export function hashableKey(val: RuntimeValue, label: string, line: number): string {
  if (val.type === "int" || val.type === "float") {
    const num = val.value === 0 ? 0 : val.value;
    return `n:${num}`;
  }
  if (val.type === "bool") {
    return `n:${val.value ? 1 : 0}`;
  }
  if (val.type === "str") {
    return `s:${val.value}`;
  }
  throw new LanguageError(
    `${label} must be a number or text (cannot use '${val.type}').`,
    line,
    "Evaluator",
  );
}

export function formatRuntimeValue(
  val: {
    type: RuntimeValue["type"];
    value: number | string | boolean | null | RuntimeValue[] | DictEntry[] | TableData | DsaData | ObjectData | ClassDef | TraitDef | BoundMethodData | FunctionValueData | GeneratorState | TimerState;
    displayValue?: string;
  },
  inContainer = false,
  seen: Set<object> = new Set(),
): string {
  if (val.type === "nothing") return "nothing";
  if (val.type === "int" && typeof val.displayValue === "string") return val.displayValue;
  if (val.type === "table") return formatTableText(val.value as TableData);
  if (val.type === "dsa") return formatDsaValue(val.value as DsaData);
  if (val.type === "object") {
    return formatObjectDefault(val.value as ObjectData, (v, ic, s) => formatRuntimeValue(v, ic, s), seen);
  }
  if (val.type === "class") return `<class ${(val.value as ClassDef).name}>`;
  if (val.type === "trait") return `<trait ${(val.value as TraitDef).name}>`;
  if (val.type === "boundMethod") {
    const bm = val.value as BoundMethodData;
    return `<method ${bm.obj.classDef.name}.${bm.resolved.def.name}>`;
  }
  if (val.type === "function") return val.displayValue ?? `<function ${(val.value as FunctionValueData).name}>`;
  if (val.type === "generator") return `<generator #${(val.value as GeneratorState).id}>`;
  if (val.type === "timer") return `<timer #${(val.value as TimerState).id}>`;
  if (val.type === "bool") return val.value ? "True" : "False";
  if (val.type === "str") return inContainer ? `"${val.value}"` : String(val.value);
  if (val.type === "float") {
    if (typeof val.displayValue === "string" && val.displayValue.includes(".")) return val.displayValue;
    const num = Number(val.value);
    return Number.isInteger(num) ? num.toFixed(1) : String(num);
  }
  if (val.type === "list") {
    const listArr = val.value as RuntimeValue[];
    if (seen.has(listArr)) return "[...]";
    seen.add(listArr);
    const rendered = `[${listArr.map((item) => formatRuntimeValue(item, true, seen)).join(", ")}]`;
    seen.delete(listArr);
    return rendered;
  }
  if (val.type === "set") {
    const items = val.value as RuntimeValue[];
    if (items.length === 0) return "set()";
    return `{${items.map((item) => formatRuntimeValue(item, true, seen)).join(", ")}}`;
  }
  if (val.type === "dict") {
    const entries = val.value as DictEntry[];
    if (entries.length === 0) return "{}";
    if (seen.has(entries)) return "{...}";
    seen.add(entries);
    const rendered = `{${entries
      .map((entry) => `${formatRuntimeValue(entry.key, true, seen)}: ${formatRuntimeValue(entry.value, true, seen)}`)
      .join(", ")}}`;
    seen.delete(entries);
    return rendered;
  }
  return String(val.value);
}

export function formatDisplayValue(
  dataType: RuntimeValue["type"],
  value: number | string | boolean | null | RuntimeValue[] | DictEntry[] | TableData | DsaData | ObjectData | ClassDef | TraitDef | BoundMethodData | FunctionValueData | GeneratorState | TimerState,
  raw?: string,
): string {
  if (dataType === "nothing") return "nothing";
  if (dataType === "table") return formatTableText(value as TableData);
  if (dataType === "dsa") return formatDsaValue(value as DsaData);
  if (dataType === "object") return formatObjectDefault(value as ObjectData, (v, ic, s) => formatRuntimeValue(v, ic, s));
  if (dataType === "class") return `<class ${(value as ClassDef).name}>`;
  if (dataType === "trait") return `<trait ${(value as TraitDef).name}>`;
  if (dataType === "boundMethod") {
    const bm = value as BoundMethodData;
    return `<method ${bm.obj.classDef.name}.${bm.resolved.def.name}>`;
  }
  if (dataType === "function") return `<function ${(value as FunctionValueData).name}>`;
  if (dataType === "generator") return `<generator #${(value as GeneratorState).id}>`;
  if (dataType === "timer") return `<timer #${(value as TimerState).id}>`;
  if (dataType === "bool") return value ? "True" : "False";
  if (dataType === "str") return String(value);
  if (dataType === "float") {
    if (typeof raw === "string" && raw.includes(".")) return raw;
    const num = Number(value);
    return Number.isInteger(num) ? num.toFixed(1) : String(num);
  }
  if (dataType === "list") return formatRuntimeValue({ type: "list", value });
  if (dataType === "set") return formatRuntimeValue({ type: "set", value });
  if (dataType === "dict") return formatRuntimeValue({ type: "dict", value });
  return String(value);
}

export function makeSet(items: RuntimeValue[], line: number): Extract<RuntimeValue, { type: "set" }> {
  const ordered: RuntimeValue[] = [];
  const keys = new Set<string>();
  for (const item of items) {
    const k = hashableKey(item, "Set items", line);
    if (!keys.has(k)) {
      keys.add(k);
      ordered.push(cloneValue(item));
    }
  }
  return { type: "set", value: ordered, keys, displayValue: formatRuntimeValue({ type: "set", value: ordered }) };
}

export function makeDict(pairs: Array<{ key: RuntimeValue; value: RuntimeValue }>, line: number): Extract<RuntimeValue, { type: "dict" }> {
  const entries: DictEntry[] = [];
  for (const pair of pairs) {
    const keyKey = hashableKey(pair.key, "Dictionary keys", line);
    const existing = entries.find((e) => e.keyKey === keyKey);
    if (existing) {
      existing.value = cloneValue(pair.value);
    } else {
      entries.push({ keyKey, key: cloneValue(pair.key), value: cloneValue(pair.value) });
    }
  }
  return { type: "dict", value: entries, displayValue: formatRuntimeValue({ type: "dict", value: entries }) };
}

export function cloneValue(val: RuntimeValue): RuntimeValue {
  if (val.type === "nothing") return { type: "nothing", value: null, displayValue: "nothing" };
  if (val.type === "function") return { type: "function", value: val.value, displayValue: val.displayValue };
  if (val.type === "generator") return { type: "generator", value: val.value, displayValue: val.displayValue };
  if (val.type === "timer") return { type: "timer", value: val.value, displayValue: val.displayValue };
  if (val.type === "list") return { type: "list", value: val.value, displayValue: formatRuntimeValue(val) };
  if (val.type === "set") return { type: "set", value: val.value, keys: val.keys, displayValue: formatRuntimeValue(val) };
  if (val.type === "dict") return { type: "dict", value: val.value, displayValue: formatRuntimeValue(val) };
  if (val.type === "table") return { type: "table", value: val.value, displayValue: formatTableText(val.value) };
  if (val.type === "dsa") return { type: "dsa", value: val.value, displayValue: formatDsaValue(val.value) };
  if (val.type === "object") return { type: "object", value: val.value, displayValue: formatRuntimeValue(val) };
  if (val.type === "class") return { type: "class", value: val.value, displayValue: val.displayValue };
  if (val.type === "trait") return { type: "trait", value: val.value, displayValue: val.displayValue };
  if (val.type === "boundMethod") return { type: "boundMethod", value: val.value, displayValue: val.displayValue };
  if (val.type === "int") return { type: "int", value: val.value, big: val.big, displayValue: val.displayValue };
  if (val.type === "float") return { type: "float", value: val.value, displayValue: val.displayValue };
  if (val.type === "str") return { type: "str", value: val.value, displayValue: val.displayValue };
  return { type: "bool", value: val.value, displayValue: val.displayValue };
}

export function deepCopyValue(val: RuntimeValue, seen: Map<object, RuntimeValue> = new Map()): RuntimeValue {
  if (val.type === "list") {
    const existing = seen.get(val.value);
    if (existing) return existing;
    const copiedArr: RuntimeValue[] = [];
    const copyNode: Extract<RuntimeValue, { type: "list" }> = { type: "list", value: copiedArr, displayValue: "[]" };
    seen.set(val.value, copyNode);
    for (const item of val.value) copiedArr.push(deepCopyValue(item, seen));
    copyNode.displayValue = formatRuntimeValue(copyNode);
    return copyNode;
  }
  if (val.type === "set") {
    const existing = seen.get(val.value);
    if (existing) return existing;
    const copiedArr: RuntimeValue[] = [];
    const copiedKeys = new Set<string>(val.keys);
    const copyNode: Extract<RuntimeValue, { type: "set" }> = { type: "set", value: copiedArr, keys: copiedKeys, displayValue: "set()" };
    seen.set(val.value, copyNode);
    for (const item of val.value) copiedArr.push(deepCopyValue(item, seen));
    copyNode.displayValue = formatRuntimeValue(copyNode);
    return copyNode;
  }
  if (val.type === "dict") {
    const existing = seen.get(val.value);
    if (existing) return existing;
    const copiedEntries: DictEntry[] = [];
    const copyNode: Extract<RuntimeValue, { type: "dict" }> = { type: "dict", value: copiedEntries, displayValue: "{}" };
    seen.set(val.value, copyNode);
    for (const entry of val.value) {
      copiedEntries.push({
        keyKey: entry.keyKey,
        key: deepCopyValue(entry.key, seen),
        value: deepCopyValue(entry.value, seen),
      });
    }
    copyNode.displayValue = formatRuntimeValue(copyNode);
    return copyNode;
  }
  if (val.type === "table") {
    const copiedRows = val.value.rows.map((r) => r.map((cell) => deepCopyValue(cell, seen)));
    const tbl: TableData = { columns: [...val.value.columns], rows: copiedRows };
    return { type: "table", value: tbl, displayValue: formatTableText(tbl) };
  }
  if (val.type === "object") {
    const existing = seen.get(val.value);
    if (existing) return existing;
    const copiedFields = new Map<string, RuntimeValue>();
    const copiedObj: ObjectData = { classDef: val.value.classDef, fields: copiedFields, builtinBase: val.value.builtinBase };
    const wrap: Extract<RuntimeValue, { type: "object" }> = { type: "object", value: copiedObj, displayValue: "" };
    seen.set(val.value, wrap);
    for (const [k, fv] of val.value.fields.entries()) copiedFields.set(k, deepCopyValue(fv, seen));
    wrap.displayValue = formatRuntimeValue(wrap);
    return wrap;
  }
  return cloneValue(val);
}

export function valuesEqual(left: RuntimeValue, right: RuntimeValue, seen: Set<object> = new Set()): boolean {
  if (left.type === "nothing" || right.type === "nothing") {
    return left.type === "nothing" && right.type === "nothing";
  }
  if (left.type === "function" || right.type === "function") {
    return left.type === "function" && right.type === "function" && left.value === right.value;
  }
  if (left.type === "generator" || right.type === "generator") {
    return left.type === "generator" && right.type === "generator" && left.value === right.value;
  }
  if (left.type === "timer" || right.type === "timer") {
    return left.type === "timer" && right.type === "timer" && left.value === right.value;
  }
  if (left.type === "list" && right.type === "list") {
    if (left.value === right.value) return true;
    if (left.value.length !== right.value.length) return false;
    if (seen.has(left.value) && seen.has(right.value)) return true;
    seen.add(left.value);
    seen.add(right.value);
    let allMatch = true;
    for (let i = 0; i < left.value.length; i++) {
      if (!valuesEqual(left.value[i], right.value[i], seen)) {
        allMatch = false;
        break;
      }
    }
    seen.delete(left.value);
    seen.delete(right.value);
    return allMatch;
  }
  if (left.type === "set" && right.type === "set") {
    if (left.value === right.value) return true;
    if (left.keys.size !== right.keys.size) return false;
    for (const k of left.keys) {
      if (!right.keys.has(k)) return false;
    }
    return true;
  }
  if (left.type === "dict" && right.type === "dict") {
    if (left.value === right.value) return true;
    if (left.value.length !== right.value.length) return false;
    if (seen.has(left.value) && seen.has(right.value)) return true;
    seen.add(left.value);
    seen.add(right.value);
    let allMatch = true;
    for (const entry of left.value) {
      const other = right.value.find((e) => e.keyKey === entry.keyKey);
      if (!other || !valuesEqual(entry.value, other.value, seen)) {
        allMatch = false;
        break;
      }
    }
    seen.delete(left.value);
    seen.delete(right.value);
    return allMatch;
  }
  if (left.type === "table" && right.type === "table") {
    if (left.value === right.value) return true;
    if (left.value.columns.length !== right.value.columns.length) return false;
    if (!left.value.columns.every((c, i) => c === right.value.columns[i])) return false;
    if (left.value.rows.length !== right.value.rows.length) return false;
    return left.value.rows.every((r, ri) =>
      r.every((cell, ci) => valuesEqual(cell, right.value.rows[ri][ci], seen)),
    );
  }
  if (left.type === "object" && right.type === "object") {
    if (left.value === right.value) return true;
    if (left.value.classDef.name !== right.value.classDef.name) return false;
    if (seen.has(left.value) && seen.has(right.value)) return true;
    seen.add(left.value);
    seen.add(right.value);
    let ok = left.value.fields.size === right.value.fields.size;
    if (ok) {
      for (const [k, lv] of left.value.fields.entries()) {
        const rv = right.value.fields.get(k);
        if (!rv || !valuesEqual(lv, rv, seen)) { ok = false; break; }
      }
    }
    seen.delete(left.value);
    seen.delete(right.value);
    return ok;
  }
  if (left.type === "int" && right.type === "int" && (left.big !== undefined || right.big !== undefined)) {
    return (left.big ?? BigInt(left.value)) === (right.big ?? BigInt(right.value));
  }
  if (isNumeric(left) && isNumeric(right)) return left.value === right.value;
  return left.type === right.type && left.value === right.value;
}

export function comparePair(op: string, left: RuntimeValue, right: RuntimeValue, line: number): boolean {
  if (op === "is") return left.type === right.type && left.value === right.value;
  if (op === "is not") return left.type !== right.type || left.value !== right.value;
  if (op === "==") return valuesEqual(left, right);
  if (op === "!=") return !valuesEqual(left, right);
  if (op === "in" || op === "not in") {
    let found = false;
    if (right.type === "list") {
      found = right.value.some((item) => valuesEqual(left, item));
    } else if (right.type === "set") {
      if (left.type === "list" || left.type === "set" || left.type === "dict") found = false;
      else found = right.keys.has(hashableKey(left, "Set lookup value", line));
    } else if (right.type === "dict") {
      if (left.type === "list" || left.type === "set" || left.type === "dict") found = false;
      else {
        const kk = hashableKey(left, "Dictionary key", line);
        found = right.value.some((e) => e.keyKey === kk);
      }
    } else if (right.type === "dsa") {
      const d = right.value;
      if (d.kind === "stack") found = d.items.some((x) => valuesEqual(left, x));
      else if (d.kind === "queue") found = queueToArray(d).some((x) => valuesEqual(left, x));
      else if (d.kind === "deque") found = dequeToArray(d).some((x) => valuesEqual(left, x));
      else if (d.kind === "linkedList") found = linkedListToArray(d).some((x) => valuesEqual(left, x));
      else if (d.kind === "minHeap" || d.kind === "maxHeap") found = d.entries.some((e) => valuesEqual(left, e.value));
      else if (d.kind === "tree") found = treeSearch(d, left);
      else if (d.kind === "trie") {
        if (left.type !== "str") throw new LanguageError("'in' on a trie requires text.", line, "Evaluator");
        const n = trieFindNode(d, left.value);
        found = Boolean(n && n.isEnd);
      } else if (d.kind === "graph" || d.kind === "directedGraph") {
        found = Array.from(d.nodeValues.values()).some((nv) => valuesEqual(left, nv));
      } else {
        throw new LanguageError("'in' is not supported on union-find groups. Use '1 and 2 same group in [u]'.", line, "Evaluator");
      }
    } else if (right.type === "str") {
      if (left.type !== "str") {
        throw new LanguageError(`'${op}' on a string requires a string on the left (got '${left.type}').`, line, "Evaluator");
      }
      found = right.value.includes(left.value);
    } else {
      throw new LanguageError(`'${op}' only works on lists, sets, dictionaries, and strings (got '${right.type}').`, line, "Evaluator");
    }
    return op === "in" ? found : !found;
  }

  if (isNumeric(left) && isNumeric(right)) {
    if (op === "<") return left.value < right.value;
    if (op === "<=") return left.value <= right.value;
    if (op === ">") return left.value > right.value;
    if (op === ">=") return left.value >= right.value;
  }
  if (left.type === "str" && right.type === "str") {
    if (op === "<") return left.value < right.value;
    if (op === "<=") return left.value <= right.value;
    if (op === ">") return left.value > right.value;
    if (op === ">=") return left.value >= right.value;
  }

  throw new LanguageError(`Cannot compare '${left.type}' and '${right.type}' with '${op}'.`, line, "Evaluator");
}

export function applySetOp(
  op: "union" | "intersection" | "difference" | "symdiff",
  left: RuntimeValue,
  right: RuntimeValue,
  line: number,
  label?: string,
): Extract<RuntimeValue, { type: "set" }> {
  const opName = label ?? op;
  if (left.type !== "set" || right.type !== "set") {
    throw new LanguageError(
      `Set operator '${opName}' requires sets on both sides (got '${left.type}' and '${right.type}').`,
      line,
      "Evaluator",
    );
  }
  const result: RuntimeValue[] = [];
  const keys = new Set<string>();
  const addItem = (item: RuntimeValue): void => {
    const k = hashableKey(item, "Set items", line);
    if (!keys.has(k)) {
      keys.add(k);
      result.push(cloneValue(item));
    }
  };

  if (op === "union") {
    for (const it of left.value) addItem(it);
    for (const it of right.value) addItem(it);
  } else if (op === "intersection") {
    for (const it of left.value) {
      if (right.keys.has(hashableKey(it, "Set items", line))) addItem(it);
    }
  } else if (op === "difference") {
    for (const it of left.value) {
      if (!right.keys.has(hashableKey(it, "Set items", line))) addItem(it);
    }
  } else {
    for (const it of left.value) {
      if (!right.keys.has(hashableKey(it, "Set items", line))) addItem(it);
    }
    for (const it of right.value) {
      if (!left.keys.has(hashableKey(it, "Set items", line))) addItem(it);
    }
  }
  return { type: "set", value: result, keys, displayValue: formatRuntimeValue({ type: "set", value: result }) };
}

export function applyBinaryOp(op: string, left: RuntimeValue, right: RuntimeValue, line: number): RuntimeValue {
  // Set difference via '-'
  if (op === "-" && (left.type === "set" || right.type === "set")) {
    return applySetOp("difference", left, right, line, "-");
  }

  if (op === "&&" || op === "||" || op === "^") {
    if (left.type !== "int" || right.type !== "int") {
      throw new LanguageError(`Bitwise operator '${op}' requires two integers (got '${left.type}' and '${right.type}').`, line, "Evaluator");
    }
    let value = 0;
    if (op === "&&") value = left.value & right.value;
    else if (op === "||") value = left.value | right.value;
    else value = left.value ^ right.value;
    return { type: "int", value, displayValue: String(value) };
  }

  if (op === "<<" || op === ">>") {
    if (left.type !== "int" || right.type !== "int") {
      throw new LanguageError(`Bit shift operator '${op}' requires two integers (got '${left.type}' and '${right.type}').`, line, "Evaluator");
    }
    if (right.value < 0) {
      throw new LanguageError(`Negative shift count (${right.value}) is not allowed for '${op}'.`, line, "Evaluator");
    }
    const shifted =
      op === "<<"
        ? Number(BigInt(left.value) << BigInt(right.value))
        : Number(BigInt(left.value) >> BigInt(right.value));
    if (!Number.isFinite(shifted)) {
      throw new LanguageError("Bit shift result is too large to represent as a number.", line, "Evaluator");
    }
    return { type: "int", value: shifted, displayValue: String(shifted) };
  }

  if (op === "+" && left.type === "str" && right.type === "str") {
    const combined = left.value + right.value;
    return { type: "str", value: combined, displayValue: combined };
  }
  if (op === "*" && left.type === "str" && right.type === "int") {
    const repeated = right.value > 0 ? left.value.repeat(right.value) : "";
    return { type: "str", value: repeated, displayValue: repeated };
  }
  if (op === "*" && left.type === "int" && right.type === "str") {
    const repeated = left.value > 0 ? right.value.repeat(left.value) : "";
    return { type: "str", value: repeated, displayValue: repeated };
  }

  if (!isNumeric(left) || !isNumeric(right)) {
    const tip =
      op === "+" ? " Use two numbers or two strings." : op === "*" ? " Use two numbers or string * int." : " Use numbers only.";
    throw new LanguageError(`Cannot use '${op}' between '${left.type}' and '${right.type}'.${tip}`, line, "Evaluator");
  }

  const resultType: "int" | "float" = left.type === "float" || right.type === "float" ? "float" : "int";

  // Exact BigInt integer arithmetic when operands carry BigInt or may overflow safe JS integers
  if (resultType === "int" && left.type === "int" && right.type === "int") {
    const useBig =
      left.big !== undefined ||
      right.big !== undefined ||
      op === "**" ||
      Math.abs(left.value) > 1e12 ||
      Math.abs(right.value) > 1e12;
    if (useBig && (op === "+" || op === "-" || op === "*" || op === "//" || op === "%" || (op === "**" && right.value >= 0))) {
      const a = left.big ?? BigInt(left.value);
      const b = right.big ?? BigInt(right.value);
      if ((op === "//" || op === "%") && b === 0n) {
        throw new LanguageError("Cannot divide by zero.", line, "Evaluator");
      }
      let out = 0n;
      if (op === "+") out = a + b;
      else if (op === "-") out = a - b;
      else if (op === "*") out = a * b;
      else if (op === "//") {
        out = a / b;
        if ((a < 0n) !== (b < 0n) && a % b !== 0n) out -= 1n;
      } else if (op === "%") {
        out = ((a % b) + b) % b;
      } else if (op === "**") {
        const expBig = right.big ?? BigInt(right.value);
        if (expBig > 5000n && a !== 0n && a !== 1n && a !== -1n) {
          throw new LanguageError("Integer exponent result exceeds 10000 digits.", line, "Evaluator");
        }
        out = a ** expBig;
      }
      checkBigIntSize(out, line);
      const safe = out >= BigInt(Number.MIN_SAFE_INTEGER) && out <= BigInt(Number.MAX_SAFE_INTEGER);
      return { type: "int", value: Number(out), big: safe ? undefined : out, displayValue: out.toString() };
    }
  }

  if (op === "+") {
    const value = left.value + right.value;
    return { type: resultType, value, displayValue: formatDisplayValue(resultType, value) };
  }
  if (op === "-") {
    const value = left.value - right.value;
    return { type: resultType, value, displayValue: formatDisplayValue(resultType, value) };
  }
  if (op === "*") {
    const value = left.value * right.value;
    return { type: resultType, value, displayValue: formatDisplayValue(resultType, value) };
  }
  if (op === "/") {
    if (right.value === 0) throw new LanguageError("Cannot divide by zero.", line, "Evaluator");
    const value = left.value / right.value;
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      const clean = value === 0 ? 0 : value;
      return { type: "int", value: clean, displayValue: String(clean) };
    }
    return { type: "float", value, displayValue: formatDisplayValue("float", value) };
  }
  if (op === "//") {
    if (right.value === 0) throw new LanguageError("Cannot divide by zero.", line, "Evaluator");
    const value = Math.floor(left.value / right.value);
    return { type: resultType, value, displayValue: formatDisplayValue(resultType, value) };
  }
  if (op === "%") {
    if (right.value === 0) throw new LanguageError("Cannot divide by zero (modulo by zero).", line, "Evaluator");
    const rawMod = ((left.value % right.value) + right.value) % right.value;
    const value = rawMod === 0 ? 0 : rawMod;
    return { type: resultType, value, displayValue: formatDisplayValue(resultType, value) };
  }
  if (op === "**") {
    if (left.value === 0 && right.value < 0) {
      throw new LanguageError("Cannot divide by zero (0 raised to a negative power).", line, "Evaluator");
    }
    const value = Math.pow(left.value, right.value);
    if (Number.isNaN(value) || !Number.isFinite(value)) {
      throw new LanguageError("Exponent result is not a finite real number.", line, "Evaluator");
    }
    const powType: "int" | "float" = left.type === "float" || right.type === "float" || right.value < 0 ? "float" : "int";
    return { type: powType, value, displayValue: formatDisplayValue(powType, value) };
  }

  throw new LanguageError(`Unknown operator '${op}'.`, line, "Evaluator");
}

export function convertToInt(val: RuntimeValue, line: number): RuntimeValue {
  if (val.type === "int") return val;
  if (val.type === "float") {
    const n = Math.trunc(val.value);
    return { type: "int", value: n === 0 ? 0 : n, displayValue: String(n === 0 ? 0 : n) };
  }
  if (val.type === "bool") {
    const n = val.value ? 1 : 0;
    return { type: "int", value: n, displayValue: String(n) };
  }
  if (val.type === "str") {
    const trimmed = val.value.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) {
      throw new LanguageError(`Cannot convert '${val.value}' to int.`, line, "Evaluator");
    }
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n)) throw new LanguageError(`Integer '${val.value}' is too large.`, line, "Evaluator");
    return { type: "int", value: n, displayValue: String(n) };
  }
  throw new LanguageError(`Cannot convert '${val.type}' to int.`, line, "Evaluator");
}

export function convertToFloat(val: RuntimeValue, line: number): RuntimeValue {
  if (val.type === "float") return val;
  if (val.type === "int") return { type: "float", value: val.value, displayValue: formatDisplayValue("float", val.value) };
  if (val.type === "bool") {
    const n = val.value ? 1 : 0;
    return { type: "float", value: n, displayValue: formatDisplayValue("float", n) };
  }
  if (val.type === "str") {
    const trimmed = val.value.trim();
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) {
      throw new LanguageError(`Cannot convert '${val.value}' to float.`, line, "Evaluator");
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n)) throw new LanguageError(`Float '${val.value}' is out of range.`, line, "Evaluator");
    return { type: "float", value: n, displayValue: formatDisplayValue("float", n) };
  }
  throw new LanguageError(`Cannot convert '${val.type}' to float.`, line, "Evaluator");
}

export function convertToStr(val: RuntimeValue): RuntimeValue {
  const s = formatRuntimeValue(val, false);
  return { type: "str", value: s, displayValue: s };
}

export function convertToBool(val: RuntimeValue): RuntimeValue {
  return BOOL_MODE.make(BOOL_MODE.isTruthy(val));
}

export function convertInputToBool(val: RuntimeValue, line: number): RuntimeValue {
  const str = String(val.value);
  const trimmed = str.trim().toLowerCase();
  if (trimmed === "true" || trimmed === "1") return BOOL_MODE.make(true);
  if (trimmed === "false" || trimmed === "0" || trimmed === "") return BOOL_MODE.make(false);
  throw new LanguageError(`Cannot convert '${str}' to bool. Enter True, False, 1, or 0.`, line, "Evaluator");
}

export function applySlice(
  target: RuntimeValue,
  startVal: RuntimeValue | null,
  endVal: RuntimeValue | null,
  stepVal: RuntimeValue | null,
  line: number,
): RuntimeValue {
  if (target.type !== "list" && target.type !== "str") {
    throw new LanguageError(`Slicing only works on lists and strings (got '${target.type}').`, line, "Evaluator");
  }

  const len = target.value.length;
  if (stepVal !== null && stepVal.type !== "int") {
    throw new LanguageError(`Slice step must be an integer (got '${stepVal.type}').`, line, "Evaluator");
  }
  const step = stepVal === null ? 1 : stepVal.value;
  if (step === 0) throw new LanguageError("Slice step cannot be zero.", line, "Evaluator");

  function toZeroBasedBound(val: RuntimeValue | null, label: string, fallback: number): number {
    if (val === null) return fallback;
    if (val.type !== "int") {
      throw new LanguageError(`Slice ${label} must be an integer (got '${val.type}').`, line, "Evaluator");
    }
    if (val.value === 0) {
      throw new LanguageError(`Indexing starts at 1 in Arios: slice ${label} cannot be 0.`, line, "Evaluator");
    }
    return val.value > 0 ? val.value - 1 : len + val.value;
  }

  if (len === 0) {
    return target.type === "str"
      ? { type: "str", value: "", displayValue: "" }
      : { type: "list", value: [], displayValue: "[]" };
  }

  let start: number;
  let end: number;
  if (step > 0) {
    start = Math.max(0, toZeroBasedBound(startVal, "start", 0));
    end = Math.min(len - 1, toZeroBasedBound(endVal, "end", len - 1));
  } else {
    start = Math.min(len - 1, toZeroBasedBound(startVal, "start", len - 1));
    end = Math.max(0, toZeroBasedBound(endVal, "end", 0));
  }

  if (target.type === "str") {
    let out = "";
    for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
      out += target.value[i];
    }
    return { type: "str", value: out, displayValue: out };
  }

  const copied: RuntimeValue[] = [];
  for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
    copied.push(cloneValue(target.value[i]));
  }
  return { type: "list", value: copied, displayValue: formatRuntimeValue({ type: "list", value: copied }) };
}

export function resolveIndex(length: number, indexVal: RuntimeValue, label: string, line: number): number {
  if (indexVal.type !== "int") {
    throw new LanguageError(`Index must be an integer (got '${indexVal.type}').`, line, "Evaluator");
  }
  if (indexVal.value === 0) {
    throw new LanguageError(
      "Indexing starts at 1 in Arios (0 is not valid). Use 1 for the first item or -1 for the last.",
      line,
      "Evaluator",
    );
  }
  const idx = indexVal.value > 0 ? indexVal.value - 1 : length + indexVal.value;
  if (idx < 0 || idx >= length) {
    throw new LanguageError(
      length === 0
        ? `Cannot index ${indexVal.value} into an empty ${label}.`
        : `Index ${indexVal.value} is out of range for ${label} of length ${length} (valid: 1 to ${length}, or -${length} to -1).`,
      line,
      "Evaluator",
    );
  }
  return idx;
}

export function resolveInsertIndex(length: number, indexVal: RuntimeValue, line: number): number {
  if (indexVal.type !== "int") {
    throw new LanguageError(`Insert position must be an integer (got '${indexVal.type}').`, line, "Evaluator");
  }
  if (indexVal.value === 0) {
    throw new LanguageError("Indexing starts at 1 in Arios (0 is not a valid position). Use 1 for the first position.", line, "Evaluator");
  }
  const idx = indexVal.value > 0 ? indexVal.value - 1 : length + 1 + indexVal.value;
  if (idx < 0 || idx > length) {
    throw new LanguageError(
      `Insert position ${indexVal.value} is out of range for length ${length} (valid: 1 to ${length + 1}).`,
      line,
      "Evaluator",
    );
  }
  return idx;
}

export function isPrimeInt(n: number): boolean {
  if (n <= 1) return false;
  if (n <= 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let d = 5; d * d <= n; d += 6) {
    if (n % d === 0 || n % (d + 2) === 0) return false;
  }
  return true;
}

export function computeGcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function computeLcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs((a / computeGcd(a, b)) * b);
}

export function typeNameOf(val: RuntimeValue): string {
  if (val.type === "int") return "integer";
  if (val.type === "float") return "decimal";
  if (val.type === "str") return "text";
  if (val.type === "list") return "list";
  if (val.type === "set") return "set";
  if (val.type === "dict") return "dictionary";
  if (val.type === "table") return "table";
  if (val.type === "dsa") return dsaTypeName(val.value);
  if (val.type === "object") return val.value.classDef.name;
  if (val.type === "class") return "class";
  if (val.type === "trait") return "trait";
  if (val.type === "boundMethod") return "function";
  if (val.type === "function") return "function";
  if (val.type === "generator") return "generator";
  if (val.type === "timer") return "timer";
  if (val.type === "nothing") return "nothing";
  return "boolean";
}

export function matchesDeclaredType(val: RuntimeValue, declared: DeclaredType): boolean {
  if (declared === "integer") return val.type === "int";
  if (declared === "decimal") return val.type === "float";
  if (declared === "number") return val.type === "int" || val.type === "float";
  if (declared === "text") return val.type === "str";
  if (declared === "list") return val.type === "list";
  if (declared === "set") return val.type === "set";
  if (declared === "dictionary") return val.type === "dict";
  if (declared === "table") return val.type === "table";
  if (declared === "function") return val.type === "function" || val.type === "boundMethod";
  if (declared === "object") return val.type === "object";
  if (declared === "truth") return val.type === "bool" || (val.type === "int" && (val.value === 0 || val.value === 1));
  if (val.type === "object") return isSubclassOf(val.value.classDef, declared);
  return false;
}

export function formatAsTable(gridVal: RuntimeValue, line: number): string {
  if (gridVal.type === "table") {
    return formatTableText(gridVal.value);
  }
  if (gridVal.type === "dict") {
    const tbl: TableData = {
      columns: ["key", "value"],
      rows: gridVal.value.map((e) => [e.key, e.value]),
    };
    return formatTableText(tbl);
  }
  if (gridVal.type === "set") {
    const tbl: TableData = {
      columns: ["value"],
      rows: gridVal.value.map((item) => [item]),
    };
    return formatTableText(tbl);
  }
  if (gridVal.type !== "list") {
    throw new LanguageError(
      `'show ... as table' requires a table, list, dictionary, or set (got '${gridVal.type}').`,
      line,
      "Evaluator",
    );
  }
  if (gridVal.value.length === 0) return "(empty table)";
  const rows: string[][] = gridVal.value.map((r) =>
    r.type === "list" ? r.value.map((c) => formatRuntimeValue(c, false)) : [formatRuntimeValue(r, false)],
  );
  const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const widths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    widths.push(rows.reduce((w, r) => Math.max(w, (r[c] ?? "").length), 0));
  }
  const sep = `+${widths.map((w) => "-".repeat(w + 2)).join("+")}+`;
  const lines: string[] = [sep];
  for (const r of rows) {
    const cells = widths.map((w, c) => ` ${(r[c] ?? "").padEnd(w)} `);
    lines.push(`|${cells.join("|")}|`);
  }
  lines.push(sep);
  return lines.join("\n");
}

export function sortListInPlace(listVal: Extract<RuntimeValue, { type: "list" }>, line: number, descending = false): void {
  if (listVal.value.length > 1) {
    const allNum = listVal.value.every(isNumeric);
    const allStr = listVal.value.every((it) => it.type === "str");
    if (!allNum && !allStr) {
      throw new LanguageError("sort requires numbers with numbers or text with text (cannot sort mixed types).", line, "Evaluator");
    }
    listVal.value.sort((a, b) => {
      const av = a.value as number | string;
      const bv = b.value as number | string;
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return descending ? -cmp : cmp;
    });
  }
}

export function callSimpleBuiltin(name: string, args: RuntimeValue[], line: number): RuntimeValue | null {
  if (name === "len") {
    if (args.length !== 1) throw new LanguageError(`len() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const val = args[0];
    if (val.type === "dsa") {
      const n = dsaLength(val.value);
      return { type: "int", value: n, displayValue: String(n) };
    }
    if (val.type !== "list" && val.type !== "str" && val.type !== "set" && val.type !== "dict") {
      throw new LanguageError(`len() only works on lists, strings, sets, dictionaries, and data structures (got '${val.type}').`, line, "Evaluator");
    }
    return { type: "int", value: val.value.length, displayValue: String(val.value.length) };
  }

  if (name === "append") {
    if (args.length !== 2) throw new LanguageError(`append() expects 2 arguments, but got ${args.length}.`, line, "Evaluator");
    const listVal = args[0];
    if (listVal.type !== "list") {
      throw new LanguageError(`append() requires a list as its first argument (got '${listVal.type}').`, line, "Evaluator");
    }
    listVal.value.push(cloneValue(args[1]));
    return { type: "list", value: listVal.value, displayValue: formatRuntimeValue(listVal) };
  }

  if (name === "sort") {
    if (args.length !== 1) throw new LanguageError(`sort() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const listVal = args[0];
    if (listVal.type !== "list") throw new LanguageError(`sort() requires a list (got '${listVal.type}').`, line, "Evaluator");
    sortListInPlace(listVal, line);
    return { type: "list", value: listVal.value, displayValue: formatRuntimeValue(listVal) };
  }

  if (name === "reverse") {
    if (args.length !== 1) throw new LanguageError(`reverse() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const listVal = args[0];
    if (listVal.type !== "list") throw new LanguageError(`reverse() requires a list (got '${listVal.type}').`, line, "Evaluator");
    listVal.value.reverse();
    return { type: "list", value: listVal.value, displayValue: formatRuntimeValue(listVal) };
  }

  if (name === "sum") {
    if (args.length !== 1) throw new LanguageError(`sum() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const listVal = args[0];
    if (listVal.type !== "list" && listVal.type !== "set") {
      throw new LanguageError(`sum() requires a list or set (got '${listVal.type}').`, line, "Evaluator");
    }
    let total = 0;
    let hasFloat = false;
    for (const it of listVal.value) {
      if (!isNumeric(it)) throw new LanguageError(`sum() requires numbers (found '${it.type}').`, line, "Evaluator");
      if (it.type === "float") hasFloat = true;
      total += it.value;
    }
    const t: "int" | "float" = hasFloat ? "float" : "int";
    return { type: t, value: total, displayValue: formatDisplayValue(t, total) };
  }

  if (name === "avg") {
    if (args.length !== 1) throw new LanguageError(`avg() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const listVal = args[0];
    if (listVal.type !== "list" && listVal.type !== "set") {
      throw new LanguageError(`avg() requires a list or set (got '${listVal.type}').`, line, "Evaluator");
    }
    if (listVal.value.length === 0) throw new LanguageError("avg() cannot be called on an empty collection.", line, "Evaluator");
    let total = 0;
    for (const it of listVal.value) {
      if (!isNumeric(it)) throw new LanguageError(`avg() requires numbers (found '${it.type}').`, line, "Evaluator");
      total += it.value;
    }
    const mean = total / listVal.value.length;
    return { type: "float", value: mean, displayValue: formatDisplayValue("float", mean) };
  }

  if (name === "range") {
    if (args.length < 1 || args.length > 3) {
      throw new LanguageError(`range() expects 1, 2, or 3 arguments, but got ${args.length}.`, line, "Evaluator");
    }
    const vals: number[] = [];
    for (const v of args) {
      if (v.type !== "int") throw new LanguageError(`range() arguments must be integers (got '${v.type}').`, line, "Evaluator");
      vals.push(v.value);
    }
    let start = 1;
    let stop = 0;
    let step = 1;
    if (vals.length === 1) {
      start = 1;
      stop = vals[0];
    } else if (vals.length === 2) {
      start = vals[0];
      stop = vals[1];
      step = start <= stop ? 1 : -1;
    } else {
      start = vals[0];
      stop = vals[1];
      step = vals[2];
    }
    if (step === 0) throw new LanguageError("range() step cannot be zero.", line, "Evaluator");

    const items: RuntimeValue[] = [];
    for (let cur = start; step > 0 ? cur <= stop : cur >= stop; cur += step) {
      items.push({ type: "int", value: cur, displayValue: String(cur) });
    }
    return { type: "list", value: items, displayValue: formatRuntimeValue({ type: "list", value: items }) };
  }

  if (name === "randint") {
    if (args.length !== 2) throw new LanguageError(`randint() expects 2 arguments, but got ${args.length}.`, line, "Evaluator");
    const [a, b] = args;
    if (a.type !== "int" || b.type !== "int") throw new LanguageError("randint() requires two integers.", line, "Evaluator");
    if (a.value > b.value) {
      throw new LanguageError(`randint() start (${a.value}) cannot be greater than end (${b.value}).`, line, "Evaluator");
    }
    const n = Math.floor(Math.random() * (b.value - a.value + 1)) + a.value;
    return { type: "int", value: n, displayValue: String(n) };
  }

  if (name === "random") {
    if (args.length !== 2) throw new LanguageError(`random() expects 2 arguments, but got ${args.length}.`, line, "Evaluator");
    const [a, b] = args;
    if (!isNumeric(a) || !isNumeric(b)) throw new LanguageError("random() requires two numbers.", line, "Evaluator");
    const lo = Math.min(a.value, b.value);
    const hi = Math.max(a.value, b.value);
    const n = lo + Math.random() * (hi - lo);
    return { type: "float", value: n, displayValue: formatDisplayValue("float", n) };
  }

  if (name === "min" || name === "max") {
    if (args.length < 1) throw new LanguageError(`${name}() expects at least 1 argument.`, line, "Evaluator");
    const allNum = args.every(isNumeric);
    const allStr = args.every((v) => v.type === "str");
    if (!allNum && !allStr) {
      throw new LanguageError(`${name}() requires all arguments to be numbers or all strings.`, line, "Evaluator");
    }
    let best = args[0];
    for (let i = 1; i < args.length; i++) {
      if (name === "min" ? args[i].value < best.value : args[i].value > best.value) best = args[i];
    }
    return cloneValue(best);
  }

  if (name === "abs") {
    if (args.length !== 1) throw new LanguageError(`abs() expects 1 argument, but got ${args.length}.`, line, "Evaluator");
    const val = args[0];
    if (!isNumeric(val)) throw new LanguageError(`abs() requires a number (got '${val.type}').`, line, "Evaluator");
    const absVal = Math.abs(val.value);
    return { type: val.type, value: absVal, displayValue: formatDisplayValue(val.type, absVal) };
  }

  return null;
}
