/**
 * oopUtils.ts — Core Object-Oriented runtime helpers for Arios v19.
 * Provides fast class-level field/method caching, cycle-safe formatting,
 * Levenshtein "did you mean?" hints, inheritance & trait resolution.
 */
import type { DsaData } from "./dsaUtils.js";
import type { CallArg, ExprNode, FunctionParamSpec, RuntimeValue, Scope, StmtNode } from "./types.js";

export interface FieldDef {
  name: string;
  defaultExpr?: ExprNode;
  hidden: boolean;
  shared: boolean;
  line: number;
}

export interface MethodDef {
  name: string;
  params: string[];
  paramSpecs?: FunctionParamSpec[];
  body: StmtNode[];
  hidden: boolean;
  shared: boolean;
  isGenerator?: boolean;
  cached?: boolean;
  line: number;
  sourceFile?: string;
}

export interface MustHaveDef {
  name: string;
  paramCount: number;
  line: number;
}

export interface HookMap {
  created?: MethodDef;
  printed?: MethodDef;
  addedTo?: MethodDef;
  subtractedBy?: MethodDef;
  multipliedBy?: MethodDef;
  dividedBy?: MethodDef;
  comparedTo?: MethodDef;
  equals?: MethodDef;
  length?: MethodDef;
  contains?: MethodDef;
  asText?: MethodDef;
  each?: MethodDef;
  truthy?: MethodDef;
}

export interface TraitDef {
  kind: "trait";
  name: string;
  fields: Map<string, FieldDef>;
  methods: Map<string, MethodDef>;
  mustHave: MustHaveDef[];
  line: number;
  sourceFile?: string;
}

export interface ResolvedMethod {
  def: MethodDef;
  ownerName: string;
  isTrait: boolean;
}

export interface ClassDef {
  kind: "class";
  name: string;
  parentClass: ClassDef | null;
  builtinParent: string | null; // "stack", "queue", "deque", "minHeap", etc.
  traits: TraitDef[];
  ownFields: Map<string, FieldDef>;
  ownMethods: Map<string, MethodDef>;
  mustHave: MustHaveDef[];
  isAbstract: boolean;
  sharedValues: Map<string, RuntimeValue>;
  sharedDefs: Map<string, FieldDef>;
  sharedMethods: Map<string, MethodDef>;
  hooks: HookMap;
  // Resolved caches (computed once when class is defined — fast O(1) lookup!)
  resolvedFields: Map<string, FieldDef>;
  resolvedMethods: Map<string, ResolvedMethod>;
  resolvedFieldOrder: string[];
  closureScope: Scope;
  line: number;
  sourceFile?: string;
}

export interface ObjectData {
  classDef: ClassDef;
  fields: Map<string, RuntimeValue>;
  builtinBase?: DsaData;
}

export interface BoundMethodData {
  obj: ObjectData;
  resolved: ResolvedMethod;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export function didYouMean(name: string, candidates: Iterable<string>): string | null {
  let best: string | null = null;
  let bestDist = 3;
  for (const cand of candidates) {
    if (cand === name) continue;
    const d = levenshtein(name, cand);
    if (d < bestDist && d <= Math.max(2, Math.floor(cand.length / 2))) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

export function isSubclassOf(cls: ClassDef, targetName: string): boolean {
  let cur: ClassDef | null = cls;
  while (cur) {
    if (cur.name === targetName) return true;
    cur = cur.parentClass;
  }
  return false;
}

export function classHasTrait(cls: ClassDef, traitName: string): boolean {
  let cur: ClassDef | null = cls;
  while (cur) {
    if (cur.traits.some((t) => t.name === traitName)) return true;
    cur = cur.parentClass;
  }
  return false;
}

export function findSharedFieldOwner(cls: ClassDef, name: string): ClassDef | null {
  let cur: ClassDef | null = cls;
  while (cur) {
    if (cur.sharedDefs.has(name)) return cur;
    cur = cur.parentClass;
  }
  return null;
}

export function findSharedMethod(cls: ClassDef, name: string): { def: MethodDef; owner: ClassDef } | null {
  let cur: ClassDef | null = cls;
  while (cur) {
    const m = cur.sharedMethods.get(name);
    if (m) return { def: m, owner: cur };
    cur = cur.parentClass;
  }
  return null;
}

export function resolveHook(cls: ClassDef, key: keyof HookMap): MethodDef | undefined {
  let cur: ClassDef | null = cls;
  while (cur) {
    const h = cur.hooks[key];
    if (h) return h;
    cur = cur.parentClass;
  }
  return undefined;
}

export function formatObjectDefault(
  obj: ObjectData,
  fmtVal: (val: RuntimeValue, inContainer: boolean, seen: Set<object>) => string,
  seen: Set<object> = new Set(),
): string {
  if (seen.has(obj)) return `${obj.classDef.name}(<cycle>)`;
  seen.add(obj);
  const parts: string[] = [];
  for (const fname of obj.classDef.resolvedFieldOrder) {
    const def = obj.classDef.resolvedFields.get(fname);
    if (def?.hidden) continue;
    const v = obj.fields.get(fname);
    if (!v) continue;
    parts.push(`${fname}: ${fmtVal(v, true, seen)}`);
  }
  seen.delete(obj);
  return `${obj.classDef.name}(${parts.join(", ")})`;
}

export const BUILTIN_EXTENDABLE_MAP: Readonly<Record<string, string>> = {
  stack: "stack",
  queue: "queue",
  deque: "deque",
  "min heap": "minHeap",
  "max heap": "maxHeap",
  "linked list": "linkedList",
  graph: "graph",
  tree: "tree",
  trie: "trie",
  groups: "unionFind",
};

export const NON_EXTENDABLE_BUILTINS = new Set<string>(["list", "set", "dictionary", "table", "text", "number", "integer", "decimal"]);

export interface ClassMemberAst {
  kind: "field" | "method" | "hook" | "mustHave";
  hidden?: boolean;
  shared?: boolean;
  fieldName?: string;
  defaultExpr?: ExprNode;
  methodName?: string;
  params?: string[];
  paramSpecs?: FunctionParamSpec[];
  body?: StmtNode[];
  isGenerator?: boolean;
  cached?: boolean;
  hookName?: keyof HookMap;
  paramCount?: number;
  line: number;
}

export interface OopCallSpec {
  args: ExprNode[];
  callArgs: CallArg[];
}
