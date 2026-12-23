/**
 * compiler.ts — Fast synchronous closure compiler for Arios v17.
 * Strictly static TypeScript closures with no dynamic code generation.
 *
 * Compiles numeric/boolean/string AST programs (loops, conditionals, recursive
 * functions, math, comparisons, print/put) into direct slot-indexed JS closures
 * eliminating async/await microtask overhead and per-step Map lookups.
 *
 * Falls back transparently to the tree-walking evaluator (`evaluateAsync`) when:
 *   - Debugging/profiling/breakpoints/tests are enabled
 *   - `options.useInterpreter` is true (hidden fallback setting)
 *   - Unsupported AST constructs (containers, try/fail, timers, generators, I/O, etc.) are present
 *   - A runtime bailout (e.g. BigInt overflow) occurs
 */
import { formatDisplayValue } from "./builtins.js";
import { LanguageError, StoppedError } from "./errors.js";
import type {
  EvaluateResult,
  ExprNode,
  FunctionSnapshot,
  RunOptions,
  StmtNode,
  VariableSnapshot,
} from "./types.js";

const MAX_CALL_DEPTH = 200;
const MAX_OUTPUT_LINES = 10000;
const START_ADDRESS = 1000;
const STOP_CHECK_MASK = 0xfff;

interface SlotMeta {
  name: string;
  address: number;
  isFloat: boolean;
}

class CompilerBailout extends Error {
  constructor() {
    super("COMPILED_BAILOUT");
  }
}

type FlowKind = 0 | 1 | 2 | 3; // 0=none, 1=return, 2=stop, 3=skip

interface CompileCtx {
  globals: number[];
  globalMeta: SlotMeta[];
  globalMap: Map<string, number>;
  output: string[];
  steps: number;
  callDepth: number;
  returnValue: number;
  returnIsFloat: boolean;
  shouldStop: () => boolean;
  onOutput: (line: string) => void;
  onOutputInline: ((text: string, newline: boolean, appendToLast: boolean) => void) | null;
  lineOpen: boolean;
}

type CompiledNumExpr = (ctx: CompileCtx, locals: number[] | null) => number;
type CompiledStmt = (ctx: CompileCtx, locals: number[] | null) => FlowKind;
type CompiledFn = (ctx: CompileCtx, args: number[], line: number) => number;

interface FnSlot {
  name: string;
  params: string[];
  line: number;
  invoke: CompiledFn | null;
}

function isFloatSafe(n: number): boolean {
  return Number.isFinite(n);
}

function emitLine(ctx: CompileCtx, text: string, newline: boolean, line: number): void {
  if (ctx.output.length >= MAX_OUTPUT_LINES && (!ctx.lineOpen || newline)) {
    throw new LanguageError(
      `Output limit reached (${MAX_OUTPUT_LINES} lines). Check for an endless loop.`,
      line,
      "Evaluator",
    );
  }
  if (ctx.lineOpen) {
    ctx.output[ctx.output.length - 1] += text;
    if (ctx.onOutputInline) ctx.onOutputInline(text, newline, true);
    else if (newline) ctx.onOutput(ctx.output[ctx.output.length - 1]);
  } else {
    ctx.output.push(text);
    if (ctx.onOutputInline) ctx.onOutputInline(text, newline, false);
    else if (newline) ctx.onOutput(text);
  }
  ctx.lineOpen = !newline;
}

function formatNum(val: number, isFloat: boolean): string {
  if (isFloat) return formatDisplayValue("float", val);
  return String(val === 0 ? 0 : val);
}

export function canUseCompiledEngine(statements: StmtNode[], options: RunOptions): boolean {
  if (options.useInterpreter) return false;
  if (options.onStep) return false;
  if (options.enableProfiling) return false;
  if (options.breakpoints && options.breakpoints.length > 0) return false;
  if (options.runTestsOnly) return false;
  if (statements.length === 0) return true;
  return true;
}

/**
 * Attempts to compile a program into synchronous closure functions.
 * Returns `null` if any construct is outside the fast numeric/control subset.
 */
export function tryCompileProgram(
  statements: StmtNode[],
): ((options: RunOptions) => EvaluateResult | null) | null {
  const globalMap = new Map<string, number>();
  const globalMeta: SlotMeta[] = [];
  const fnMap = new Map<string, FnSlot>();
  const fnList: FnSlot[] = [];

  function allocGlobal(name: string, isFloat: boolean): number {
    const existing = globalMap.get(name);
    if (existing !== undefined) return existing;
    const idx = globalMeta.length;
    globalMap.set(name, idx);
    globalMeta.push({ name, address: START_ADDRESS + idx, isFloat });
    return idx;
  }

  // First pass: check all top-level statements and pre-register function signatures
  for (const st of statements) {
    if (st.type === "FUNC_DEF") {
      if (st.isGenerator || st.cached) return null;
      if (st.paramSpecs && st.paramSpecs.some((p) => p.defaultExpr || p.isRest)) return null;
      if (fnMap.has(st.name)) return null;
      const slot: FnSlot = { name: st.name, params: [...st.params], line: st.line, invoke: null };
      fnMap.set(st.name, slot);
      fnList.push(slot);
    }
  }

  function exprIsFloat(node: ExprNode, localIsFloat: Map<string, boolean> | null): boolean {
    if (node.type === "LITERAL") return node.dataType === "float";
    if (node.type === "CONST_PI") return true;
    if (node.type === "VAR_REF") {
      if (localIsFloat?.has(node.name)) return localIsFloat.get(node.name)!;
      const gIdx = globalMap.get(node.name);
      return gIdx !== undefined ? globalMeta[gIdx].isFloat : false;
    }
    if (node.type === "UNARY_NEG" || node.type === "UNARY_POS") return exprIsFloat(node.operand, localIsFloat);
    if (node.type === "BINARY_OP") {
      if (node.op === "/") return false; // dynamic exact-int vs float handled at format time
      return exprIsFloat(node.left, localIsFloat) || exprIsFloat(node.right, localIsFloat);
    }
    return false;
  }

  function compileExpr(
    node: ExprNode,
    localMap: Map<string, number> | null,
    localIsFloat: Map<string, boolean> | null,
  ): CompiledNumExpr | null {
    switch (node.type) {
      case "LITERAL": {
        if (node.dataType === "int") {
          if (Math.abs(node.value) > 1e12) return null;
          const v = node.value;
          return () => v;
        }
        if (node.dataType === "float") {
          const v = node.value;
          return () => v;
        }
        if (node.dataType === "bool") {
          const v = node.value ? 1 : 0;
          return () => v;
        }
        return null;
      }
      case "CONST_PI":
        return () => Math.PI;
      case "VAR_REF": {
        if (localMap?.has(node.name)) {
          const li = localMap.get(node.name)!;
          return (_ctx, locals) => locals![li];
        }
        const gi = globalMap.get(node.name);
        if (gi === undefined) return null; // undefined var -> bail to evaluator for exact line error
        return (ctx) => ctx.globals[gi];
      }
      case "UNARY_NEG": {
        const inner = compileExpr(node.operand, localMap, localIsFloat);
        if (!inner) return null;
        return (ctx, locals) => -inner(ctx, locals);
      }
      case "UNARY_POS": {
        return compileExpr(node.operand, localMap, localIsFloat);
      }
      case "UNARY_NOT": {
        const inner = compileExpr(node.operand, localMap, localIsFloat);
        if (!inner) return null;
        return (ctx, locals) => (inner(ctx, locals) === 0 ? 1 : 0);
      }
      case "BINARY_OP": {
        const l = compileExpr(node.left, localMap, localIsFloat);
        const r = compileExpr(node.right, localMap, localIsFloat);
        if (!l || !r) return null;
        const ln = node.line;
        if (node.op === "+") {
          return (ctx, locals) => {
            const v = l(ctx, locals) + r(ctx, locals);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            return v;
          };
        }
        if (node.op === "-") {
          return (ctx, locals) => {
            const v = l(ctx, locals) - r(ctx, locals);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            return v;
          };
        }
        if (node.op === "*") {
          return (ctx, locals) => {
            const v = l(ctx, locals) * r(ctx, locals);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            return v;
          };
        }
        if (node.op === "/") {
          return (ctx, locals) => {
            const b = r(ctx, locals);
            if (b === 0) throw new LanguageError("Cannot divide by zero.", ln, "Evaluator");
            const v = l(ctx, locals) / b;
            if (!isFloatSafe(v)) throw new CompilerBailout();
            return v;
          };
        }
        if (node.op === "//") {
          return (ctx, locals) => {
            const b = r(ctx, locals);
            if (b === 0) throw new LanguageError("Cannot divide by zero.", ln, "Evaluator");
            return Math.floor(l(ctx, locals) / b);
          };
        }
        if (node.op === "%") {
          return (ctx, locals) => {
            const b = r(ctx, locals);
            if (b === 0) throw new LanguageError("Cannot divide by zero (modulo by zero).", ln, "Evaluator");
            const raw = ((l(ctx, locals) % b) + b) % b;
            return raw === 0 ? 0 : raw;
          };
        }
        if (node.op === "**") {
          return (ctx, locals) => {
            const a = l(ctx, locals);
            const b = r(ctx, locals);
            if (a === 0 && b < 0) throw new LanguageError("Cannot divide by zero (0 raised to a negative power).", ln, "Evaluator");
            const v = Math.pow(a, b);
            if (!Number.isSafeInteger(v) && Number.isInteger(a) && Number.isInteger(b) && b >= 0) {
              throw new CompilerBailout(); // Let BigInt handle exact huge integer powers
            }
            if (!isFloatSafe(v)) throw new CompilerBailout();
            return v;
          };
        }
        return null;
      }
      case "COMPARE": {
        const l = compileExpr(node.left, localMap, localIsFloat);
        const r = compileExpr(node.right, localMap, localIsFloat);
        if (!l || !r) return null;
        if (node.op === "==") return (ctx, locals) => (l(ctx, locals) === r(ctx, locals) ? 1 : 0);
        if (node.op === "!=") return (ctx, locals) => (l(ctx, locals) !== r(ctx, locals) ? 1 : 0);
        if (node.op === "<") return (ctx, locals) => (l(ctx, locals) < r(ctx, locals) ? 1 : 0);
        if (node.op === "<=") return (ctx, locals) => (l(ctx, locals) <= r(ctx, locals) ? 1 : 0);
        if (node.op === ">") return (ctx, locals) => (l(ctx, locals) > r(ctx, locals) ? 1 : 0);
        if (node.op === ">=") return (ctx, locals) => (l(ctx, locals) >= r(ctx, locals) ? 1 : 0);
        return null;
      }
      case "LOGIC_OP": {
        const l = compileExpr(node.left, localMap, localIsFloat);
        const r = compileExpr(node.right, localMap, localIsFloat);
        if (!l || !r) return null;
        if (node.op === "and") return (ctx, locals) => (l(ctx, locals) !== 0 && r(ctx, locals) !== 0 ? 1 : 0);
        if (node.op === "or") return (ctx, locals) => (l(ctx, locals) !== 0 || r(ctx, locals) !== 0 ? 1 : 0);
        if (node.op === "xor") return (ctx, locals) => ((l(ctx, locals) !== 0) !== (r(ctx, locals) !== 0) ? 1 : 0);
        if (node.op === "nand") return (ctx, locals) => (!(l(ctx, locals) !== 0 && r(ctx, locals) !== 0) ? 1 : 0);
        if (node.op === "nor") return (ctx, locals) => (!(l(ctx, locals) !== 0 || r(ctx, locals) !== 0) ? 1 : 0);
        if (node.op === "xnor") return (ctx, locals) => ((l(ctx, locals) !== 0) === (r(ctx, locals) !== 0) ? 1 : 0);
        return null;
      }
      case "CALL": {
        if (node.callArgs?.some((a) => a.spread || a.named)) return null;
        const slot = fnMap.get(node.name);
        if (!slot) return null;
        if (node.args.length !== slot.params.length) return null;
        const compiledArgs: CompiledNumExpr[] = [];
        for (const a of node.args) {
          const ca = compileExpr(a, localMap, localIsFloat);
          if (!ca) return null;
          compiledArgs.push(ca);
        }
        const ln = node.line;
        const arity = compiledArgs.length;
        if (arity === 0) {
          return (ctx) => slot.invoke!(ctx, [], ln);
        }
        if (arity === 1) {
          const a0 = compiledArgs[0];
          return (ctx, locals) => slot.invoke!(ctx, [a0(ctx, locals)], ln);
        }
        if (arity === 2) {
          const a0 = compiledArgs[0];
          const a1 = compiledArgs[1];
          return (ctx, locals) => slot.invoke!(ctx, [a0(ctx, locals), a1(ctx, locals)], ln);
        }
        return (ctx, locals) => {
          const vals = new Array<number>(arity);
          for (let i = 0; i < arity; i++) vals[i] = compiledArgs[i](ctx, locals);
          return slot.invoke!(ctx, vals, ln);
        };
      }
      default:
        return null;
    }
  }

  function compileBlock(
    stmts: StmtNode[],
    localMap: Map<string, number> | null,
    localIsFloat: Map<string, boolean> | null,
    localCountRef?: { count: number },
  ): CompiledStmt | null {
    const compiled: CompiledStmt[] = [];
    for (const st of stmts) {
      const cs = compileStmt(st, localMap, localIsFloat, localCountRef);
      if (!cs) return null;
      compiled.push(cs);
    }
    if (compiled.length === 1) return compiled[0];
    return (ctx, locals) => {
      for (let i = 0; i < compiled.length; i++) {
        const sig = compiled[i](ctx, locals);
        if (sig !== 0) return sig;
      }
      return 0;
    };
  }

  function compileStmt(
    st: StmtNode,
    localMap: Map<string, number> | null,
    localIsFloat: Map<string, boolean> | null,
    localCountRef?: { count: number },
  ): CompiledStmt | null {
    switch (st.type) {
      case "FUNC_DEF": {
        const slot = fnMap.get(st.name);
        if (!slot) return null;
        const fnLocals = new Map<string, number>();
        const fnFloats = new Map<string, boolean>();
        const ref = { count: 0 };
        for (const p of st.params) {
          fnLocals.set(p, ref.count++);
          fnFloats.set(p, false);
        }
        const bodyFn = compileBlock(st.body, fnLocals, fnFloats, ref);
        if (!bodyFn) return null;
        const numLocals = ref.count;
        const fnName = st.name;
        const fnLine = st.line;
        slot.invoke = (ctx, args, callLine) => {
          if (ctx.callDepth >= MAX_CALL_DEPTH) {
            throw new LanguageError(
              `Function '${fnName}' called itself too many times (stopped at depth ${MAX_CALL_DEPTH} to prevent infinite recursion).`,
              callLine,
              "Evaluator",
            );
          }
          if ((++ctx.steps & STOP_CHECK_MASK) === 0 && ctx.shouldStop()) {
            throw new StoppedError();
          }
          const frame = new Array<number>(numLocals);
          for (let i = 0; i < args.length; i++) frame[i] = args[i];
          ctx.callDepth++;
          try {
            const sig = bodyFn(ctx, frame);
            if (sig === 1) return ctx.returnValue;
            throw new LanguageError(
              `Function '${fnName}' ended without returning a value. Every path must hit a 'return'.`,
              fnLine,
              "Evaluator",
            );
          } finally {
            ctx.callDepth--;
          }
        };
        return () => 0;
      }
      case "ASSIGNMENT": {
        const expr = compileExpr(st.valueNode, localMap, localIsFloat);
        if (!expr) return null;
        const isF = exprIsFloat(st.valueNode, localIsFloat);
        if (localMap) {
          let li = localMap.get(st.name);
          if (li === undefined) {
            li = localCountRef!.count++;
            localMap.set(st.name, li);
          }
          localIsFloat!.set(st.name, isF);
          const idx = li;
          return (ctx, locals) => {
            locals![idx] = expr(ctx, locals);
            return 0;
          };
        }
        const gi = allocGlobal(st.name, isF);
        globalMeta[gi].isFloat = globalMeta[gi].isFloat || isF;
        return (ctx) => {
          ctx.globals[gi] = expr(ctx, null);
          return 0;
        };
      }
      case "COMPOUND_ASSIGN": {
        const expr = compileExpr(st.valueNode, localMap, localIsFloat);
        if (!expr) return null;
        const isLocal = Boolean(localMap?.has(st.name));
        const idx = isLocal ? localMap!.get(st.name)! : globalMap.get(st.name);
        if (idx === undefined) return null;
        const op = st.op;
        if (op === "+" && !isLocal) {
          return (ctx) => {
            const v = ctx.globals[idx] + expr(ctx, null);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            ctx.globals[idx] = v;
            return 0;
          };
        }
        if (op === "+" && isLocal) {
          return (ctx, locals) => {
            const v = locals![idx] + expr(ctx, locals);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            locals![idx] = v;
            return 0;
          };
        }
        if (op === "-" && !isLocal) {
          return (ctx) => { ctx.globals[idx] -= expr(ctx, null); return 0; };
        }
        if (op === "*" && !isLocal) {
          return (ctx) => {
            const v = ctx.globals[idx] * expr(ctx, null);
            if (Math.abs(v) > Number.MAX_SAFE_INTEGER) throw new CompilerBailout();
            ctx.globals[idx] = v;
            return 0;
          };
        }
        return null;
      }
      case "INC_DEC": {
        const delta = st.op === "++" ? 1 : -1;
        if (localMap?.has(st.name)) {
          const idx = localMap.get(st.name)!;
          return (_ctx, locals) => { locals![idx] += delta; return 0; };
        }
        const gi = globalMap.get(st.name);
        if (gi === undefined) return null;
        return (ctx) => { ctx.globals[gi] += delta; return 0; };
      }
      case "RETURN": {
        const expr = compileExpr(st.valueNode, localMap, localIsFloat);
        if (!expr) return null;
        const isF = exprIsFloat(st.valueNode, localIsFloat);
        return (ctx, locals) => {
          ctx.returnValue = expr(ctx, locals);
          ctx.returnIsFloat = isF;
          return 1;
        };
      }
      case "STOP":
        return () => 2;
      case "SKIP":
        return () => 3;
      case "IF": {
        const conds: CompiledNumExpr[] = [];
        const bodies: CompiledStmt[] = [];
        for (const br of st.branches) {
          const c = compileExpr(br.condition, localMap, localIsFloat);
          const b = compileBlock(br.body, localMap, localIsFloat, localCountRef);
          if (!c || !b) return null;
          conds.push(c);
          bodies.push(b);
        }
        const elseFn = st.elseBody ? compileBlock(st.elseBody, localMap, localIsFloat, localCountRef) : null;
        if (st.elseBody && !elseFn) return null;
        if (conds.length === 1 && !elseFn) {
          const c0 = conds[0];
          const b0 = bodies[0];
          return (ctx, locals) => (c0(ctx, locals) !== 0 ? b0(ctx, locals) : 0);
        }
        return (ctx, locals) => {
          for (let i = 0; i < conds.length; i++) {
            if (conds[i](ctx, locals) !== 0) return bodies[i](ctx, locals);
          }
          return elseFn ? elseFn(ctx, locals) : 0;
        };
      }
      case "WHILE": {
        const cond = compileExpr(st.condition, localMap, localIsFloat);
        const body = compileBlock(st.body, localMap, localIsFloat, localCountRef);
        if (!cond || !body) return null;
        return (ctx, locals) => {
          while (cond(ctx, locals) !== 0) {
            if ((++ctx.steps & STOP_CHECK_MASK) === 0 && ctx.shouldStop()) {
              throw new StoppedError();
            }
            const sig = body(ctx, locals);
            if (sig === 2) break;
            if (sig === 3) continue;
            if (sig !== 0) return sig;
          }
          return 0;
        };
      }
      case "FOR": {
        if (st.counters.length === 0) {
          const startExpr = compileExpr(st.startExpr, localMap, localIsFloat);
          const endExpr = compileExpr(st.endExpr, localMap, localIsFloat);
          const body = compileBlock(st.body, localMap, localIsFloat, localCountRef);
          if (!startExpr || !endExpr || !body) return null;
          return (ctx, locals) => {
            const s = startExpr(ctx, locals);
            const e = endExpr(ctx, locals);
            const count = Math.abs(e - s) + 1;
            for (let k = 0; k < count; k++) {
              if ((++ctx.steps & STOP_CHECK_MASK) === 0 && ctx.shouldStop()) throw new StoppedError();
              const sig = body(ctx, locals);
              if (sig === 2) break;
              if (sig === 3) continue;
              if (sig !== 0) return sig;
            }
            return 0;
          };
        }
        const startExpr = compileExpr(st.startExpr, localMap, localIsFloat);
        const endExpr = compileExpr(st.endExpr, localMap, localIsFloat);
        if (!startExpr || !endExpr) return null;
        const cIdxs: number[] = [];
        for (const cName of st.counters) {
          if (localMap) {
            let li = localMap.get(cName);
            if (li === undefined) { li = localCountRef!.count++; localMap.set(cName, li); }
            localIsFloat!.set(cName, false);
            cIdxs.push(li);
          } else {
            cIdxs.push(allocGlobal(cName, false));
          }
        }
        const body = compileBlock(st.body, localMap, localIsFloat, localCountRef);
        if (!body) return null;
        const inLocal = Boolean(localMap);
        return (ctx, locals) => {
          const s = startExpr(ctx, locals);
          const e = endExpr(ctx, locals);
          const up = s <= e;
          const arr = inLocal ? locals! : ctx.globals;
          for (let i = 0; i < cIdxs.length; i++) arr[cIdxs[i]] = s;
          while (true) {
            for (let i = 0; i < cIdxs.length; i++) {
              const v = arr[cIdxs[i]];
              if (up ? v > e : v < e) return 0;
            }
            if ((++ctx.steps & STOP_CHECK_MASK) === 0 && ctx.shouldStop()) throw new StoppedError();
            const sig = body(ctx, locals);
            if (sig === 2) break;
            if (sig === 3) continue;
            if (sig !== 0) return sig;
          }
          return 0;
        };
      }
      case "PUT": {
        const parts: Array<
          | { kind: "text"; value: string }
          | { kind: "num"; evalFn: CompiledNumExpr; isFloat: boolean }
        > = [];
        for (const p of st.parts) {
          if (p.kind === "text") parts.push({ kind: "text", value: p.value });
          else {
            const ef = compileExpr(p.node, localMap, localIsFloat);
            if (!ef) return null;
            parts.push({ kind: "num", evalFn: ef, isFloat: exprIsFloat(p.node, localIsFloat) });
          }
        }
        const nl = !st.noNewline;
        const ln = st.line;
        return (ctx, locals) => {
          let lineText = "";
          for (let i = 0; i < parts.length; i++) {
            const pt = parts[i];
            if (pt.kind === "text") lineText += pt.value;
            else {
              const val = pt.evalFn(ctx, locals);
              lineText += formatNum(val, pt.isFloat);
            }
          }
          emitLine(ctx, lineText, nl, ln);
          return 0;
        };
      }
      case "CALL_STMT": {
        if (st.call.name === "print") {
          if (st.call.callArgs?.some((a) => a.spread || a.named)) return null;
          const exprs: Array<{ fn: CompiledNumExpr; isFloat: boolean }> = [];
          for (const a of st.call.args) {
            const fn = compileExpr(a, localMap, localIsFloat);
            if (!fn) return null;
            exprs.push({ fn, isFloat: exprIsFloat(a, localIsFloat) });
          }
          const ln = st.line;
          return (ctx, locals) => {
            const pieces = new Array<string>(exprs.length);
            for (let i = 0; i < exprs.length; i++) {
              const v = exprs[i].fn(ctx, locals);
              pieces[i] = formatNum(v, exprs[i].isFloat);
            }
            emitLine(ctx, pieces.join(" "), true, ln);
            return 0;
          };
        }
        const callExpr = compileExpr(st.call, localMap, localIsFloat);
        if (!callExpr) return null;
        return (ctx, locals) => { callExpr(ctx, locals); return 0; };
      }
      default:
        return null;
    }
  }

  const root = compileBlock(statements, null, null);
  if (!root) return null;

  return (options: RunOptions): EvaluateResult | null => {
    const ctx: CompileCtx = {
      globals: new Array<number>(globalMeta.length).fill(0),
      globalMeta,
      globalMap,
      output: [],
      steps: 0,
      callDepth: 0,
      returnValue: 0,
      returnIsFloat: false,
      shouldStop: typeof options.shouldStop === "function" ? options.shouldStop : () => false,
      onOutput: typeof options.onOutput === "function" ? options.onOutput : () => {},
      onOutputInline: typeof options.onOutputInline === "function" ? options.onOutputInline : null,
      lineOpen: false,
    };

    try {
      root(ctx, null);
    } catch (err) {
      if (err instanceof CompilerBailout) return null;
      throw err;
    }

    const variables: VariableSnapshot[] = globalMeta.map((m, idx) => {
      const val = ctx.globals[idx];
      const isF = m.isFloat || !Number.isInteger(val);
      return {
        name: m.name,
        address: m.address,
        type: isF ? "float" : "int",
        value: val,
        displayValue: formatNum(val, isF),
      };
    });

    const functions: FunctionSnapshot[] = fnList.map((f) => ({
      name: f.name,
      params: f.params,
      line: f.line,
    }));

    return {
      variables,
      functions,
      output: ctx.output,
      stepsUsed: ctx.steps,
    };
  };
}
