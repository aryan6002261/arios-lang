/**
 * warnings.ts — Non-blocking static warnings for likely mistakes in Arios v20.
 * Checks: unused variables, unreachable code after stop/return/goto/raise,
 * and unreachable duplicate/post-wildcard choose branches.
 */
import type { ExprNode, StmtNode } from "./types.js";

export interface CodeWarning {
  line: number;
  kind: "unused" | "unreachable" | "choose";
  message: string;
}

function collectExprReads(node: ExprNode | null | undefined, reads: Set<string>): void {
  if (!node) return;
  if (node.type === "VAR_REF") {
    reads.add(node.name);
    return;
  }
  const rec = node as unknown as Record<string, unknown>;
  for (const val of Object.values(rec)) {
    if (!val || typeof val !== "object") continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === "object") {
          const it = item as Record<string, unknown>;
          if (typeof it.type === "string") collectExprReads(item as ExprNode, reads);
          else {
            if (it.node && typeof it.node === "object") collectExprReads(it.node as ExprNode, reads);
            if (it.value && typeof it.value === "object") collectExprReads(it.value as ExprNode, reads);
            if (it.key && typeof it.key === "object") collectExprReads(it.key as ExprNode, reads);
            if (it.iterNode && typeof it.iterNode === "object") collectExprReads(it.iterNode as ExprNode, reads);
            if (it.expr && typeof it.expr === "object") collectExprReads(it.expr as ExprNode, reads);
          }
        }
      }
    } else {
      const sub = val as Record<string, unknown>;
      if (typeof sub.type === "string") collectExprReads(val as ExprNode, reads);
      else if (sub.kind === "expr" && sub.node) collectExprReads(sub.node as ExprNode, reads);
    }
  }
}

function collectStmtReads(stmt: StmtNode, reads: Set<string>): void {
  const rec = stmt as unknown as Record<string, unknown>;
  for (const [key, val] of Object.entries(rec)) {
    if (key === "type" || key === "line" || key === "name" || key === "targets") continue;
    if (!val || typeof val !== "object") continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (!item || typeof item !== "object") continue;
        const it = item as Record<string, unknown>;
        if (typeof it.type === "string") {
          if (key === "body" || key === "tryBody" || key === "failBody" || key === "elseBody" || key === "finallyBody") {
            collectStmtReads(item as StmtNode, reads);
          } else {
            collectExprReads(item as ExprNode, reads);
          }
        } else {
          if (it.node && typeof it.node === "object") collectExprReads(it.node as ExprNode, reads);
          if (it.condition && typeof it.condition === "object") collectExprReads(it.condition as ExprNode, reads);
          if (Array.isArray(it.body)) {
            for (const bs of it.body) collectStmtReads(bs as StmtNode, reads);
          }
          if (Array.isArray(it.matchValues)) {
            for (const mv of it.matchValues) collectExprReads(mv as ExprNode, reads);
          }
        }
      }
    } else {
      const sub = val as Record<string, unknown>;
      if (typeof sub.type === "string") collectExprReads(val as ExprNode, reads);
    }
  }
}

const TERMINATORS = new Set<StmtNode["type"]>(["RETURN", "STOP", "SKIP", "GOTO", "RAISE"]);

function scanBlock(stmts: StmtNode[], warnings: CodeWarning[]): void {
  let terminatedBy: { kind: string; line: number } | null = null;
  for (const s of stmts) {
    if (terminatedBy && s.type !== "JUMP_LABEL") {
      warnings.push({
        line: s.line,
        kind: "unreachable",
        message: `This line can never run because '${terminatedBy.kind}' on line ${terminatedBy.line} already exited this block.`,
      });
      terminatedBy = null;
    }
    if (s.type === "JUMP_LABEL") {
      terminatedBy = null;
      continue;
    }
    if (TERMINATORS.has(s.type)) {
      terminatedBy = { kind: s.type.toLowerCase(), line: s.line };
    }

    if (s.type === "IF") {
      for (const b of s.branches) scanBlock(b.body, warnings);
      if (s.elseBody) scanBlock(s.elseBody, warnings);
    } else if (s.type === "WHILE" || s.type === "FOR" || s.type === "FOR_EACH" || s.type === "REPEAT_TIMES" || s.type === "FUNC_DEF" || s.type === "TEST_DEF" || s.type === "SETUP_BLOCK") {
      scanBlock(s.body, warnings);
    } else if (s.type === "TRY_FAIL") {
      scanBlock(s.tryBody, warnings);
      if (s.failBranches) for (const fb of s.failBranches) scanBlock(fb.body, warnings);
      if (s.finallyBody) scanBlock(s.finallyBody, warnings);
    } else if (s.type === "CHOOSE") {
      const seenLiterals = new Set<string>();
      let sawCatchAll = false;
      for (const br of s.branches) {
        if (sawCatchAll) {
          warnings.push({
            line: br.line,
            kind: "choose",
            message: "This 'when' branch can never run because an earlier branch already matches everything.",
          });
        }
        if (br.patterns) {
          for (const p of br.patterns) {
            if (p.kind === "ignore" || (p.kind === "bind" && !p.guard)) {
              sawCatchAll = true;
            }
          }
        } else {
          for (const mv of br.matchValues) {
            if (mv.type === "LITERAL") {
              const key = `${mv.dataType}:${String(mv.value)}`;
              if (seenLiterals.has(key)) {
                warnings.push({
                  line: br.line,
                  kind: "choose",
                  message: `Duplicate 'when ${String(mv.value)}' branch: an earlier branch already handles this exact value.`,
                });
              }
              seenLiterals.add(key);
            }
          }
        }
        scanBlock(br.body, warnings);
      }
      if (s.elseBody) scanBlock(s.elseBody, warnings);
    }
  }
}

export function analyzeWarnings(statements: StmtNode[]): CodeWarning[] {
  const warnings: CodeWarning[] = [];
  const topAssignments = new Map<string, number>();
  const reads = new Set<string>();

  for (const s of statements) {
    if (s.type === "ASSIGNMENT") {
      if (!topAssignments.has(s.name)) topAssignments.set(s.name, s.line);
    } else if (s.type === "CONST_ASSIGN" || s.type === "DECLARE_TYPED") {
      if (!topAssignments.has(s.name)) topAssignments.set(s.name, s.line);
    }
    collectStmtReads(s, reads);
  }

  // Also scan raw variable references inside template strings & statements thoroughly
  for (const [name, line] of topAssignments.entries()) {
    if (name === "_") continue;
    if (!reads.has(name)) {
      warnings.push({
        line,
        kind: "unused",
        message: `Variable '${name}' is assigned on line ${line} but never used.`,
      });
    }
  }

  scanBlock(statements, warnings);
  warnings.sort((a, b) => a.line - b.line);
  return warnings.slice(0, 30);
}
