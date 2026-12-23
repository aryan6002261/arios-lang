/**
 * dsaUtils.ts — Real data structures & graph/DP algorithms for Arios v15 (dsa group).
 * Performance guarantees:
 *   - Stack: O(1) push/pop/peek
 *   - Queue: O(1) enqueue/dequeue via head index + compaction
 *   - Deque: O(1) push/pop front/back via map-indexed pointers
 *   - Heap:  O(log n) binary min/max heap with optional priority
 *   - Union-Find: nearly O(1) amortized (path compression + union by rank)
 */
import { LanguageError } from "./errors.js";
import type { RuntimeValue } from "./types.js";

export type DsaKind =
  | "stack"
  | "queue"
  | "deque"
  | "minHeap"
  | "maxHeap"
  | "linkedList"
  | "graph"
  | "directedGraph"
  | "tree"
  | "trie"
  | "unionFind";

export interface StackData {
  kind: "stack";
  items: RuntimeValue[];
}

export interface QueueData {
  kind: "queue";
  items: (RuntimeValue | undefined)[];
  head: number;
  count: number;
}

export interface DequeData {
  kind: "deque";
  items: Map<number, RuntimeValue>;
  frontIdx: number;
  backIdx: number;
}

export interface HeapEntry {
  value: RuntimeValue;
  priority: number;
  seq: number;
}

export interface HeapData {
  kind: "minHeap" | "maxHeap";
  entries: HeapEntry[];
  nextSeq: number;
}

export interface ListNodeObj {
  value: RuntimeValue;
  next: ListNodeObj | null;
}

export interface LinkedListData {
  kind: "linkedList";
  head: ListNodeObj | null;
  length: number;
}

export interface GraphData {
  kind: "graph" | "directedGraph";
  adj: Map<string, Map<string, number>>;
  nodeValues: Map<string, RuntimeValue>;
  hasWeights: boolean;
}

export interface TreeNodeObj {
  value: RuntimeValue;
  left: TreeNodeObj | null;
  right: TreeNodeObj | null;
}

export interface TreeData {
  kind: "tree";
  root: TreeNodeObj | null;
  size: number;
}

export interface TrieNodeObj {
  children: Map<string, TrieNodeObj>;
  isEnd: boolean;
}

export interface TrieData {
  kind: "trie";
  root: TrieNodeObj;
  size: number;
}

export interface UnionFindData {
  kind: "unionFind";
  parent: number[];
  rank: number[];
  groups: number;
  size: number;
}

export type DsaData =
  | StackData
  | QueueData
  | DequeData
  | HeapData
  | LinkedListData
  | GraphData
  | TreeData
  | TrieData
  | UnionFindData;

function dsaValToStr(val: RuntimeValue): string {
  if (val.type === "str") return `"${val.value}"`;
  return val.displayValue;
}

function keyStr(val: RuntimeValue): string {
  if (val.type === "str") return `s:${val.value}`;
  if (val.type === "int" || val.type === "float") return `n:${val.value}`;
  if (val.type === "bool") return `n:${val.value ? 1 : 0}`;
  return `o:${val.displayValue}`;
}

export function createStack(): StackData {
  return { kind: "stack", items: [] };
}

export function createQueue(): QueueData {
  return { kind: "queue", items: [], head: 0, count: 0 };
}

export function queueEnqueue(q: QueueData, val: RuntimeValue): void {
  q.items.push(val);
  q.count++;
}

export function queueDequeue(q: QueueData, line: number): RuntimeValue {
  if (q.count === 0) throw new LanguageError("Cannot dequeue from an empty queue.", line, "Evaluator");
  const val = q.items[q.head]!;
  q.items[q.head] = undefined;
  q.head++;
  q.count--;
  if (q.count === 0) {
    q.items = [];
    q.head = 0;
  } else if (q.head > 64 && q.head * 2 >= q.items.length) {
    q.items = q.items.slice(q.head);
    q.head = 0;
  }
  return val;
}

export function queueToArray(q: QueueData): RuntimeValue[] {
  const out: RuntimeValue[] = [];
  for (let i = q.head; i < q.items.length; i++) {
    const v = q.items[i];
    if (v !== undefined) out.push(v);
  }
  return out;
}

export function createDeque(): DequeData {
  return { kind: "deque", items: new Map(), frontIdx: 0, backIdx: -1 };
}

export function dequePushFront(d: DequeData, val: RuntimeValue): void {
  d.frontIdx--;
  d.items.set(d.frontIdx, val);
}

export function dequePushBack(d: DequeData, val: RuntimeValue): void {
  d.backIdx++;
  d.items.set(d.backIdx, val);
}

export function dequePopFront(d: DequeData, line: number): RuntimeValue {
  if (d.items.size === 0) throw new LanguageError("Cannot pop front from an empty deque.", line, "Evaluator");
  const val = d.items.get(d.frontIdx)!;
  d.items.delete(d.frontIdx);
  d.frontIdx++;
  if (d.items.size === 0) { d.frontIdx = 0; d.backIdx = -1; }
  return val;
}

export function dequePopBack(d: DequeData, line: number): RuntimeValue {
  if (d.items.size === 0) throw new LanguageError("Cannot pop back from an empty deque.", line, "Evaluator");
  const val = d.items.get(d.backIdx)!;
  d.items.delete(d.backIdx);
  d.backIdx--;
  if (d.items.size === 0) { d.frontIdx = 0; d.backIdx = -1; }
  return val;
}

export function dequeToArray(d: DequeData): RuntimeValue[] {
  const out: RuntimeValue[] = [];
  for (let i = d.frontIdx; i <= d.backIdx; i++) {
    const v = d.items.get(i);
    if (v !== undefined) out.push(v);
  }
  return out;
}

export function createHeap(kind: "minHeap" | "maxHeap"): HeapData {
  return { kind, entries: [], nextSeq: 0 };
}

function heapBefore(h: HeapData, a: HeapEntry, b: HeapEntry): boolean {
  if (a.priority !== b.priority) {
    return h.kind === "minHeap" ? a.priority < b.priority : a.priority > b.priority;
  }
  return a.seq < b.seq;
}

export function heapPush(h: HeapData, value: RuntimeValue, priority: number): void {
  const arr = h.entries;
  arr.push({ value, priority, seq: h.nextSeq++ });
  let i = arr.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!heapBefore(h, arr[i], arr[p])) break;
    const tmp = arr[i]; arr[i] = arr[p]; arr[p] = tmp;
    i = p;
  }
}

export function heapPop(h: HeapData, line: number): RuntimeValue {
  const arr = h.entries;
  if (arr.length === 0) throw new LanguageError(`Cannot take from an empty ${h.kind === "minHeap" ? "min heap" : "max heap"}.`, line, "Evaluator");
  const top = arr[0].value;
  const last = arr.pop()!;
  if (arr.length > 0) {
    arr[0] = last;
    let i = 0;
    while (true) {
      const l = i * 2 + 1;
      const r = i * 2 + 2;
      let best = i;
      if (l < arr.length && heapBefore(h, arr[l], arr[best])) best = l;
      if (r < arr.length && heapBefore(h, arr[r], arr[best])) best = r;
      if (best === i) break;
      const tmp = arr[i]; arr[i] = arr[best]; arr[best] = tmp;
      i = best;
    }
  }
  return top;
}

export function createLinkedList(): LinkedListData {
  return { kind: "linkedList", head: null, length: 0 };
}

export function linkedListAdd(ll: LinkedListData, value: RuntimeValue, pos1: number | null, line: number): void {
  const node: ListNodeObj = { value, next: null };
  if (pos1 === null || pos1 === ll.length + 1) {
    if (!ll.head) { ll.head = node; ll.length = 1; return; }
    let cur = ll.head;
    while (cur.next) cur = cur.next;
    cur.next = node;
    ll.length++;
    return;
  }
  if (pos1 < 1 || pos1 > ll.length + 1) {
    throw new LanguageError(`Linked list position ${pos1} is out of range (valid: 1 to ${ll.length + 1}).`, line, "Evaluator");
  }
  if (pos1 === 1) {
    node.next = ll.head;
    ll.head = node;
    ll.length++;
    return;
  }
  let cur = ll.head!;
  for (let i = 1; i < pos1 - 1; i++) cur = cur.next!;
  node.next = cur.next;
  cur.next = node;
  ll.length++;
}

export function linkedListRemoveAt(ll: LinkedListData, pos1: number, line: number): RuntimeValue {
  if (pos1 < 1 || pos1 > ll.length || !ll.head) {
    throw new LanguageError(`Linked list position ${pos1} is out of range (valid: 1 to ${ll.length}).`, line, "Evaluator");
  }
  if (pos1 === 1) {
    const val = ll.head.value;
    ll.head = ll.head.next;
    ll.length--;
    return val;
  }
  let cur = ll.head;
  for (let i = 1; i < pos1 - 1; i++) cur = cur.next!;
  const removed = cur.next!;
  cur.next = removed.next;
  ll.length--;
  return removed.value;
}

export function linkedListReverse(ll: LinkedListData): void {
  let prev: ListNodeObj | null = null;
  let cur = ll.head;
  while (cur) {
    const nxt = cur.next;
    cur.next = prev;
    prev = cur;
    cur = nxt;
  }
  ll.head = prev;
}

export function linkedListMiddle(ll: LinkedListData, line: number): RuntimeValue {
  if (!ll.head) throw new LanguageError("Cannot find middle of an empty linked list.", line, "Evaluator");
  let slow: ListNodeObj = ll.head;
  let fast: ListNodeObj | null = ll.head;
  while (fast.next && fast.next.next) {
    slow = slow.next!;
    fast = fast.next.next;
  }
  return slow.value;
}

export function linkedListHasLoop(ll: LinkedListData): boolean {
  let slow: ListNodeObj | null = ll.head;
  let fast: ListNodeObj | null = ll.head;
  while (fast && fast.next) {
    slow = slow!.next;
    fast = fast.next.next;
    if (slow === fast) return true;
  }
  return false;
}

export function linkedListToArray(ll: LinkedListData): RuntimeValue[] {
  const out: RuntimeValue[] = [];
  let cur = ll.head;
  let guard = 0;
  while (cur && guard++ <= ll.length + 2) {
    out.push(cur.value);
    cur = cur.next;
  }
  return out;
}

export function createGraph(directed: boolean): GraphData {
  return { kind: directed ? "directedGraph" : "graph", adj: new Map(), nodeValues: new Map(), hasWeights: false };
}

function ensureNode(g: GraphData, val: RuntimeValue): string {
  const k = keyStr(val);
  if (!g.nodeValues.has(k)) g.nodeValues.set(k, val);
  if (!g.adj.has(k)) g.adj.set(k, new Map());
  return k;
}

export function graphConnect(g: GraphData, a: RuntimeValue, b: RuntimeValue, weight = 1, explicitWeight = false): void {
  const ka = ensureNode(g, a);
  const kb = ensureNode(g, b);
  if (explicitWeight) g.hasWeights = true;
  g.adj.get(ka)!.set(kb, weight);
  if (g.kind === "graph") g.adj.get(kb)!.set(ka, weight);
}

export function graphDisconnect(g: GraphData, a: RuntimeValue, b: RuntimeValue): void {
  const ka = keyStr(a);
  const kb = keyStr(b);
  g.adj.get(ka)?.delete(kb);
  if (g.kind === "graph") g.adj.get(kb)?.delete(ka);
}

export function graphBfsOrder(g: GraphData, start: RuntimeValue): RuntimeValue[] {
  const sk = keyStr(start);
  if (!g.adj.has(sk)) return [];
  const visited = new Set<string>([sk]);
  const q: string[] = [sk];
  let head = 0;
  const out: RuntimeValue[] = [];
  while (head < q.length) {
    const u = q[head++];
    out.push(g.nodeValues.get(u)!);
    for (const v of g.adj.get(u)?.keys() ?? []) {
      if (!visited.has(v)) {
        visited.add(v);
        q.push(v);
      }
    }
  }
  return out;
}

export function graphDfsOrder(g: GraphData, start: RuntimeValue): RuntimeValue[] {
  const sk = keyStr(start);
  if (!g.adj.has(sk)) return [];
  const visited = new Set<string>();
  const out: RuntimeValue[] = [];
  const stack: string[] = [sk];
  while (stack.length > 0) {
    const u = stack.pop()!;
    if (visited.has(u)) continue;
    visited.add(u);
    out.push(g.nodeValues.get(u)!);
    const nbrs = Array.from(g.adj.get(u)?.keys() ?? []).reverse();
    for (const v of nbrs) {
      if (!visited.has(v)) stack.push(v);
    }
  }
  return out;
}

export function graphShortestPath(
  g: GraphData,
  start: RuntimeValue,
  end: RuntimeValue,
  line: number,
): { path: RuntimeValue[]; distance: number } {
  const sk = keyStr(start);
  const ek = keyStr(end);
  if (!g.adj.has(sk) || !g.adj.has(ek)) return { path: [], distance: Infinity };

  if (!g.hasWeights) {
    const prev = new Map<string, string | null>([[sk, null]]);
    const q: string[] = [sk];
    let head = 0;
    while (head < q.length) {
      const u = q[head++];
      if (u === ek) break;
      for (const v of g.adj.get(u)?.keys() ?? []) {
        if (!prev.has(v)) {
          prev.set(v, u);
          q.push(v);
        }
      }
    }
    if (!prev.has(ek)) return { path: [], distance: Infinity };
    const path: RuntimeValue[] = [];
    let cur: string | null = ek;
    while (cur !== null) {
      path.push(g.nodeValues.get(cur)!);
      cur = prev.get(cur) ?? null;
    }
    path.reverse();
    return { path, distance: path.length - 1 };
  }

  // Dijkstra with binary min-heap
  const dist = new Map<string, number>([[sk, 0]]);
  const prev = new Map<string, string | null>([[sk, null]]);
  const heap: Array<{ k: string; d: number }> = [{ k: sk, d: 0 }];
  const push = (item: { k: string; d: number }): void => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[i].d >= heap[p].d) break;
      const t = heap[i]; heap[i] = heap[p]; heap[p] = t;
      i = p;
    }
  };
  const pop = (): { k: string; d: number } => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        let b = i;
        if (l < heap.length && heap[l].d < heap[b].d) b = l;
        if (r < heap.length && heap[r].d < heap[b].d) b = r;
        if (b === i) break;
        const t = heap[i]; heap[i] = heap[b]; heap[b] = t;
        i = b;
      }
    }
    return top;
  };

  while (heap.length > 0) {
    const { k: u, d } = pop();
    if (d !== (dist.get(u) ?? Infinity)) continue;
    if (u === ek) break;
    for (const [v, w] of g.adj.get(u)?.entries() ?? []) {
      if (w < 0) throw new LanguageError("Shortest path does not support negative edge weights.", line, "Evaluator");
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        push({ k: v, d: nd });
      }
    }
  }
  if (!dist.has(ek)) return { path: [], distance: Infinity };
  const path: RuntimeValue[] = [];
  let cur: string | null = ek;
  while (cur !== null) {
    path.push(g.nodeValues.get(cur)!);
    cur = prev.get(cur) ?? null;
  }
  path.reverse();
  return { path, distance: dist.get(ek)! };
}

export function graphHasCycle(g: GraphData): boolean {
  if (g.kind === "directedGraph") {
    const state = new Map<string, number>(); // 1=visiting, 2=done
    const dfs = (u: string): boolean => {
      state.set(u, 1);
      for (const v of g.adj.get(u)?.keys() ?? []) {
        const st = state.get(v) ?? 0;
        if (st === 1) return true;
        if (st === 0 && dfs(v)) return true;
      }
      state.set(u, 2);
      return false;
    };
    for (const u of g.adj.keys()) {
      if ((state.get(u) ?? 0) === 0 && dfs(u)) return true;
    }
    return false;
  }
  const visited = new Set<string>();
  const dfs = (u: string, parent: string | null): boolean => {
    visited.add(u);
    for (const v of g.adj.get(u)?.keys() ?? []) {
      if (!visited.has(v)) {
        if (dfs(v, u)) return true;
      } else if (v !== parent) return true;
    }
    return false;
  };
  for (const u of g.adj.keys()) {
    if (!visited.has(u) && dfs(u, null)) return true;
  }
  return false;
}

export function graphTopoOrder(g: GraphData, line: number): RuntimeValue[] {
  if (g.kind !== "directedGraph") {
    throw new LanguageError("'topological order' requires a directed graph.", line, "Evaluator");
  }
  const indeg = new Map<string, number>();
  for (const u of g.adj.keys()) indeg.set(u, 0);
  for (const nbrs of g.adj.values()) {
    for (const v of nbrs.keys()) indeg.set(v, (indeg.get(v) ?? 0) + 1);
  }
  const q: string[] = [];
  for (const [u, d] of indeg.entries()) if (d === 0) q.push(u);
  const out: RuntimeValue[] = [];
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    out.push(g.nodeValues.get(u)!);
    for (const v of g.adj.get(u)?.keys() ?? []) {
      const nd = (indeg.get(v) ?? 1) - 1;
      indeg.set(v, nd);
      if (nd === 0) q.push(v);
    }
  }
  if (out.length !== g.adj.size) {
    throw new LanguageError("Cannot compute topological order: graph contains a cycle.", line, "Evaluator");
  }
  return out;
}

export function graphConnectedParts(g: GraphData): RuntimeValue[][] {
  const visited = new Set<string>();
  const parts: RuntimeValue[][] = [];
  for (const start of g.adj.keys()) {
    if (visited.has(start)) continue;
    const comp: RuntimeValue[] = [];
    const q: string[] = [start];
    visited.add(start);
    let head = 0;
    while (head < q.length) {
      const u = q[head++];
      comp.push(g.nodeValues.get(u)!);
      for (const v of g.adj.get(u)?.keys() ?? []) {
        if (!visited.has(v)) { visited.add(v); q.push(v); }
      }
      if (g.kind === "directedGraph") {
        for (const [x, nbrs] of g.adj.entries()) {
          if (nbrs.has(u) && !visited.has(x)) { visited.add(x); q.push(x); }
        }
      }
    }
    parts.push(comp);
  }
  return parts;
}

export function graphMst(g: GraphData, line: number): Array<[RuntimeValue, RuntimeValue, number]> {
  if (g.kind !== "graph") {
    throw new LanguageError("'minimum spanning tree' requires an undirected graph.", line, "Evaluator");
  }
  const nodes = Array.from(g.adj.keys());
  const idxMap = new Map<string, number>();
  nodes.forEach((k, i) => idxMap.set(k, i));
  const edges: Array<{ u: string; v: string; w: number }> = [];
  const seen = new Set<string>();
  for (const [u, nbrs] of g.adj.entries()) {
    for (const [v, w] of nbrs.entries()) {
      const ek = u < v ? `${u}|${v}` : `${v}|${u}`;
      if (!seen.has(ek)) { seen.add(ek); edges.push({ u, v, w }); }
    }
  }
  edges.sort((a, b) => a.w - b.w);
  const uf = createUnionFind(nodes.length);
  const result: Array<[RuntimeValue, RuntimeValue, number]> = [];
  for (const e of edges) {
    const iu = idxMap.get(e.u)!;
    const iv = idxMap.get(e.v)!;
    if (ufFind(uf, iu) !== ufFind(uf, iv)) {
      ufJoin(uf, iu, iv);
      result.push([g.nodeValues.get(e.u)!, g.nodeValues.get(e.v)!, e.w]);
    }
  }
  return result;
}

function cmpVal(a: RuntimeValue, b: RuntimeValue): number {
  const av = a.value as number | string;
  const bv = b.value as number | string;
  return av < bv ? -1 : av > bv ? 1 : 0;
}

export function createTree(): TreeData {
  return { kind: "tree", root: null, size: 0 };
}

export function treeAdd(t: TreeData, val: RuntimeValue): void {
  const insert = (node: TreeNodeObj | null): TreeNodeObj => {
    if (!node) { t.size++; return { value: val, left: null, right: null }; }
    const c = cmpVal(val, node.value);
    if (c < 0) node.left = insert(node.left);
    else if (c > 0) node.right = insert(node.right);
    return node;
  };
  t.root = insert(t.root);
}

export function treeSearch(t: TreeData, val: RuntimeValue): boolean {
  let cur = t.root;
  while (cur) {
    const c = cmpVal(val, cur.value);
    if (c === 0) return true;
    cur = c < 0 ? cur.left : cur.right;
  }
  return false;
}

export function treeRemove(t: TreeData, val: RuntimeValue): void {
  const findMin = (n: TreeNodeObj): TreeNodeObj => (n.left ? findMin(n.left) : n);
  const rem = (node: TreeNodeObj | null, target: RuntimeValue): TreeNodeObj | null => {
    if (!node) return null;
    const c = cmpVal(target, node.value);
    if (c < 0) node.left = rem(node.left, target);
    else if (c > 0) node.right = rem(node.right, target);
    else {
      t.size--;
      if (!node.left) return node.right;
      if (!node.right) return node.left;
      const succ = findMin(node.right);
      node.value = succ.value;
      t.size++; // compensate recursive decrement
      node.right = rem(node.right, succ.value);
    }
    return node;
  };
  t.root = rem(t.root, val);
}

export function treeHeight(node: TreeNodeObj | null): number {
  if (!node) return 0;
  return 1 + Math.max(treeHeight(node.left), treeHeight(node.right));
}

export function treeTraversal(t: TreeData, order: "inorder" | "preorder" | "postorder" | "level"): RuntimeValue[] {
  const out: RuntimeValue[] = [];
  if (!t.root) return out;
  if (order === "level") {
    const q: TreeNodeObj[] = [t.root];
    let head = 0;
    while (head < q.length) {
      const n = q[head++];
      out.push(n.value);
      if (n.left) q.push(n.left);
      if (n.right) q.push(n.right);
    }
    return out;
  }
  const walk = (n: TreeNodeObj | null): void => {
    if (!n) return;
    if (order === "preorder") out.push(n.value);
    walk(n.left);
    if (order === "inorder") out.push(n.value);
    walk(n.right);
    if (order === "postorder") out.push(n.value);
  };
  walk(t.root);
  return out;
}

export function createTrie(): TrieData {
  return { kind: "trie", root: { children: new Map(), isEnd: false }, size: 0 };
}

export function trieAdd(tr: TrieData, word: string): void {
  let cur = tr.root;
  for (const ch of word) {
    let nxt = cur.children.get(ch);
    if (!nxt) { nxt = { children: new Map(), isEnd: false }; cur.children.set(ch, nxt); }
    cur = nxt;
  }
  if (!cur.isEnd) { cur.isEnd = true; tr.size++; }
}

export function trieFindNode(tr: TrieData, prefix: string): TrieNodeObj | null {
  let cur = tr.root;
  for (const ch of prefix) {
    const nxt = cur.children.get(ch);
    if (!nxt) return null;
    cur = nxt;
  }
  return cur;
}

export function trieWordsWithPrefix(tr: TrieData, prefix: string): string[] {
  const start = trieFindNode(tr, prefix);
  if (!start) return [];
  const out: string[] = [];
  const walk = (node: TrieNodeObj, acc: string): void => {
    if (node.isEnd) out.push(acc);
    for (const [ch, child] of node.children.entries()) walk(child, acc + ch);
  };
  walk(start, prefix);
  return out;
}

export function createUnionFind(size: number): UnionFindData {
  const parent = Array.from({ length: size }, (_, i) => i);
  const rank = new Array<number>(size).fill(0);
  return { kind: "unionFind", parent, rank, groups: size, size };
}

export function ufFind(uf: UnionFindData, x: number): number {
  let root = x;
  while (uf.parent[root] !== root) root = uf.parent[root];
  let cur = x;
  while (uf.parent[cur] !== root) {
    const nxt = uf.parent[cur];
    uf.parent[cur] = root;
    cur = nxt;
  }
  return root;
}

export function ufJoin(uf: UnionFindData, a: number, b: number): void {
  const ra = ufFind(uf, a);
  const rb = ufFind(uf, b);
  if (ra === rb) return;
  if (uf.rank[ra] < uf.rank[rb]) uf.parent[ra] = rb;
  else if (uf.rank[ra] > uf.rank[rb]) uf.parent[rb] = ra;
  else { uf.parent[rb] = ra; uf.rank[ra]++; }
  uf.groups--;
}

export function formatDsaValue(d: DsaData): string {
  switch (d.kind) {
    case "stack": return `stack([${d.items.map(dsaValToStr).join(", ")}])`;
    case "queue": return `queue([${queueToArray(d).map(dsaValToStr).join(", ")}])`;
    case "deque": return `deque([${dequeToArray(d).map(dsaValToStr).join(", ")}])`;
    case "minHeap": return `minHeap([${d.entries.map((e) => dsaValToStr(e.value)).join(", ")}])`;
    case "maxHeap": return `maxHeap([${d.entries.map((e) => dsaValToStr(e.value)).join(", ")}])`;
    case "linkedList": return `linkedList(${linkedListToArray(d).map(dsaValToStr).join(" -> ")})`;
    case "graph": return `graph(${d.adj.size} nodes)`;
    case "directedGraph": return `directedGraph(${d.adj.size} nodes)`;
    case "tree": return `tree(${d.size} nodes)`;
    case "trie": return `trie(${d.size} words)`;
    case "unionFind": return `groups(${d.groups}/${d.size})`;
  }
}

export function dsaLength(d: DsaData): number {
  switch (d.kind) {
    case "stack": return d.items.length;
    case "queue": return d.count;
    case "deque": return d.items.size;
    case "minHeap":
    case "maxHeap": return d.entries.length;
    case "linkedList": return d.length;
    case "graph":
    case "directedGraph": return d.adj.size;
    case "tree": return d.size;
    case "trie": return d.size;
    case "unionFind": return d.groups;
  }
}

export function dsaClear(d: DsaData): void {
  switch (d.kind) {
    case "stack": d.items.length = 0; break;
    case "queue": d.items = []; d.head = 0; d.count = 0; break;
    case "deque": d.items.clear(); d.frontIdx = 0; d.backIdx = -1; break;
    case "minHeap":
    case "maxHeap": d.entries.length = 0; break;
    case "linkedList": d.head = null; d.length = 0; break;
    case "graph":
    case "directedGraph": d.adj.clear(); d.nodeValues.clear(); d.hasWeights = false; break;
    case "tree": d.root = null; d.size = 0; break;
    case "trie": d.root = { children: new Map(), isEnd: false }; d.size = 0; break;
    case "unionFind":
      d.parent = Array.from({ length: d.size }, (_, i) => i);
      d.rank = new Array<number>(d.size).fill(0);
      d.groups = d.size;
      break;
  }
}

export function dsaTypeName(d: DsaData): string {
  if (d.kind === "minHeap" || d.kind === "maxHeap") return "heap";
  if (d.kind === "linkedList") return "linked list";
  if (d.kind === "directedGraph") return "graph";
  if (d.kind === "unionFind") return "union-find";
  return d.kind;
}

// --- Solver & DP algorithms ---
export function binarySearch1Based(list: RuntimeValue[], target: RuntimeValue): number {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cmpVal(list[mid], target);
    if (c === 0) return mid + 1;
    if (c < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return 0;
}

export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = new Array<number>(n + 1);
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

export function longestCommonSubsequence(a: string, b: string): string {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  let i = m;
  let j = n;
  const chars: string[] = [];
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) { chars.push(a[i - 1]); i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }
  chars.reverse();
  return chars.join("");
}

export function longestIncreasingRun(nums: number[]): number[] {
  if (nums.length === 0) return [];
  const n = nums.length;
  const tails: number[] = [];
  const tailIdx: number[] = [];
  const prev = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < nums[i]) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = nums[i];
    tailIdx[lo] = i;
    if (lo > 0) prev[i] = tailIdx[lo - 1];
  }
  const res: number[] = [];
  let k = tailIdx[tails.length - 1];
  while (k !== -1) {
    res.push(nums[k]);
    k = prev[k];
  }
  res.reverse();
  return res;
}

export function maxSubarraySum(nums: number[]): number {
  let best = nums[0];
  let cur = nums[0];
  for (let i = 1; i < nums.length; i++) {
    cur = Math.max(nums[i], cur + nums[i]);
    best = Math.max(best, cur);
  }
  return best;
}

export function countCoinWays(target: number, coins: number[]): number {
  const dp = new Array<number>(target + 1).fill(0);
  dp[0] = 1;
  for (const c of coins) {
    if (c <= 0) continue;
    for (let s = c; s <= target; s++) dp[s] += dp[s - c];
  }
  return dp[target];
}
