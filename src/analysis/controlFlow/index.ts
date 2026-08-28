/**
 * Control-flow analysis.
 *
 * Builds an ordered Control Flow Graph (CFG) for each top-level function by walking
 * its symbol subtree (which the parser produced in source order with `contains`
 * edges). Produces explicit control-flow edges: sequential steps, true/false branch
 * edges from conditions, loop-body and loop-back (cycle) edges from loops, plus a
 * unified entry/exit. The CFG is what the execution-mode animation replays.
 */

import type { CodeProject, CodeSymbol, CodeEdge, EdgeKind } from '@/types/ir';
import { uid } from '@/utils/id';

export interface CFGBlock {
  id: string;
  symbolId: string;
  label: string;
  kind: string;
}

export interface CFGEdge {
  id: string;
  source: string; // block id
  target: string; // block id
  kind: EdgeKind;
  label?: string;
  back?: boolean;
}

export interface ControlFlowGraph {
  functionId: string;
  blocks: CFGBlock[];
  edges: CFGEdge[];
}

const ORDER_KIND_PRIORITY = (k: string): number => {
  switch (k) {
    case 'condition': return 2;
    case 'loop': return 2;
    case 'return': return 1;
    case 'throw': return 1;
    default: return 0;
  }
};

/**
 * Build a CFG for a single function. We keep the function's own children (including
 * nested conditions/loops) and order them by source position.
 */
export function buildCFG(project: CodeProject, functionId: string): ControlFlowGraph | null {
  const fn = project.symbols.get(functionId);
  if (!fn) return null;

  const children = orderedChildren(project, functionId, new Set([functionId]));
  const blocks: CFGBlock[] = [];
  const edges: CFGEdge[] = [];
  const blockBySymbol = new Map<string, string>();

  const makeBlock = (sym: CodeSymbol): string => {
    const id = uid('cfg');
    blocks.push({ id, symbolId: sym.id, label: sym.name, kind: sym.kind });
    blockBySymbol.set(sym.id, id);
    return id;
  };

  const entryId = makeBlock({ ...fn, kind: 'function', name: `▶ ${fn.name}` } as CodeSymbol);
  let prev = entryId;

  const visit = (sym: CodeSymbol, fromBlock: string): string => {
    const block = makeBlock(sym);
    edges.push({ id: uid('ce'), source: fromBlock, target: block, kind: 'control-flow' });

    let last = block;
    const kids = orderedChildren(project, sym.id, new Set());

    if (sym.kind === 'condition') {
      // true branch: first child; false branch: remaining children
      const trueChild = kids[0];
      const falseChildren = kids.slice(1);
      const mergeId = uid('cfg');
      blocks.push({ id: mergeId, symbolId: sym.id, label: `continue`, kind: 'merge' });
      blockBySymbol.set(`${sym.id}:merge`, mergeId);

      if (trueChild) {
        const endTrue = visit(trueChild, block);
        edges.push({ id: uid('ce'), source: block, target: endTrue, kind: 'true-branch', label: 'true' });
        edges.push({ id: uid('ce'), source: endTrue, target: mergeId, kind: 'control-flow' });
      } else {
        edges.push({ id: uid('ce'), source: block, target: mergeId, kind: 'true-branch', label: 'true' });
      }
      if (falseChildren.length) {
        let fFrom = block;
        let lastFalseEnd: string | null = null;
        for (const fc of falseChildren) {
          const endFalse = visit(fc, fFrom);
          edges.push({ id: uid('ce'), source: fFrom, target: endFalse, kind: 'false-branch', label: 'false' });
          lastFalseEnd = endFalse;
        }
        if (lastFalseEnd) edges.push({ id: uid('ce'), source: lastFalseEnd, target: mergeId, kind: 'control-flow' });
      } else {
        edges.push({ id: uid('ce'), source: block, target: mergeId, kind: 'false-branch', label: 'false' });
      }
      return mergeId;
    }

    if (sym.kind === 'loop') {
      // body = first child; update/continue = rest
      const bodyChild = kids[0];
      const rest = kids.slice(1);
      const bodyId = bodyChild ? visit(bodyChild, block) : block;
      edges.push({ id: uid('ce'), source: block, target: bodyId, kind: 'loop-body', label: 'body' });
      // loop back to condition block
      edges.push({ id: uid('ce'), source: bodyId, target: block, kind: 'loop-back', label: 'next', back: true });
      // exit from loop (false path) -> merge
      const mergeId = uid('cfg');
      blocks.push({ id: mergeId, symbolId: sym.id, label: 'loop exit', kind: 'merge' });
      edges.push({ id: uid('ce'), source: block, target: mergeId, kind: 'false-branch', label: 'exit' });
      for (const r of rest) {
        const endR = visit(r, mergeId);
        edges.push({ id: uid('ce'), source: mergeId, target: endR, kind: 'control-flow' });
      }
      return mergeId;
    }

    // generic: sequential children
    for (const k of kids) {
      last = visit(k, last);
    }
    return last;
  };

  for (const child of children) {
    prev = visit(child, prev);
  }

  const exitId = makeBlock({ ...fn, kind: 'return', name: `■ exit` } as CodeSymbol);
  edges.push({ id: uid('ce'), source: prev, target: exitId, kind: 'control-flow' });

  return { functionId, blocks, edges };
}

function orderedChildren(project: CodeProject, id: string, exclude: Set<string>): CodeSymbol[] {
  const sym = project.symbols.get(id);
  if (!sym) return [];
  const kids = sym.childrenIds
    .filter((c) => !exclude.has(c))
    .map((c) => project.symbols.get(c))
    .filter((s): s is CodeSymbol => !!s)
    .sort((a, b) => a.range.start - b.range.start);
  return kids;
}

/** List all top-level functions that have a CFG (for execution mode selection). */
export function listFunctions(project: CodeProject): CodeSymbol[] {
  return [...project.symbols.values()].filter((s) => s.kind === 'function' || s.kind === 'method');
}

/** Build CFGs for every function (used to enrich the project with control-flow edges). */
export function enrichWithCFG(project: CodeProject): void {
  for (const fn of listFunctions(project)) {
    const cfg = buildCFG(project, fn.id);
    if (!cfg) continue;
    // Convert CFG edges to project edges (symbol-level), so the 2D graph can show CF.
    for (const e of cfg.edges) {
      const sSym = cfg.blocks.find((b) => b.id === e.source)?.symbolId;
      const tSym = cfg.blocks.find((b) => b.id === e.target)?.symbolId;
      if (!sSym || !tSym || sSym === tSym) {
        // skip self/merge-only
        if (sSym === tSym) continue;
      }
      if (sSym && tSym) {
        project.edges.push({
          id: uid('edge'),
          source: sSym,
          target: tSym,
          kind: e.kind,
          label: e.label,
          direction: e.back ? 'back' : 'forward',
          confidence: 'medium',
        });
      }
    }
    (fn as any)._cfg = cfg;
  }
}
