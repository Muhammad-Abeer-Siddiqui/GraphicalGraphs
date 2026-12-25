/**
 * Control-flow analysis.
 *
 * Builds an ordered Control Flow Graph (CFG) for each top-level function by walking
 * its symbol subtree (which the parser produced in source order with `contains`
 * edges). Produces explicit control-flow edges: sequential steps, true/false branch
 * edges from conditions, loop-body and loop-back (cycle) edges from loops, plus a
 * unified entry/exit. The CFG is what the execution-mode animation replays.
 */

import type { CodeProject, CodeSymbol, EdgeKind } from '@/types/ir';
import { hashId, uid } from '@/utils/id';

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

/**
 * Build a CFG for a single function. We keep the function's own children (including
 * nested conditions/loops) and order them by source position.
 */
export function buildCFG(project: CodeProject, functionId: string): ControlFlowGraph | null {
  const fn = project.symbols.get(functionId);
  // Only callables have a control flow: a file/class/variable symbol id yields no CFG.
  if (!fn || (fn.kind !== 'function' && fn.kind !== 'method')) return null;

  const children = orderedChildren(project, functionId, new Set([functionId]));
  const blocks: CFGBlock[] = [];
  const edges: CFGEdge[] = [];

  const makeBlock = (sym: CodeSymbol, label = sym.name, kind = sym.kind): string => {
    const id = uid('cfg');
    blocks.push({ id, symbolId: sym.id, label, kind });
    return id;
  };

  const makeMerge = (sym: CodeSymbol, label: string): string => {
    const id = uid('cfg');
    blocks.push({ id, symbolId: sym.id, label, kind: 'merge' });
    return id;
  };

  /** One edge per (source, target) transition: branch/loop kinds replace the plain
   * control-flow edge for the same hop instead of duplicating it. */
  const connect = (source: string, target: string, kind: EdgeKind, label?: string, back = false): void => {
    if (source === target) return;
    edges.push({ id: uid('ce'), source, target, kind, label, ...(back ? { back: true } : {}) });
  };

  /**
   * Visit a symbol and everything nested beneath it, entering from `fromBlock` via
   * an edge of `kind`. Returns the last block reached on this path (the block a
   * follow-up statement should connect from).
   */
  const visit = (sym: CodeSymbol, fromBlock: string, kind: EdgeKind = 'control-flow', label?: string): string => {
    const block = makeBlock(sym);
    connect(fromBlock, block, kind, label);

    const kids = orderedChildren(project, sym.id, new Set());

    if (sym.kind === 'condition') {
      const { trueKids, falseKids } = partitionBranches(sym, kids);
      const mergeId = makeMerge(sym, 'continue');

      const trueEnd = visitChain(trueKids, block, 'true-branch', 'true');
      const falseEnd = visitChain(falseKids, block, 'false-branch', 'false');
      // An empty branch goes straight to the merge from the condition itself.
      if (trueEnd === block) connect(block, mergeId, 'true-branch', 'true');
      else connect(trueEnd, mergeId, 'control-flow');
      if (falseEnd === block) connect(block, mergeId, 'false-branch', 'false');
      else connect(falseEnd, mergeId, 'control-flow');
      return mergeId;
    }

    if (sym.kind === 'loop') {
      const { bodyKids, restKids } = partitionLoopBody(sym, kids);
      const exitId = makeMerge(sym, 'loop exit');

      const bodyEnd = visitChain(bodyKids, block, 'loop-body', 'body');
      if (bodyEnd !== block) connect(bodyEnd, block, 'loop-back', 'next', true);
      connect(block, exitId, 'false-branch', 'exit');
      const restEnd = visitChain(restKids, exitId);
      return restEnd;
    }

    // generic: sequential children
    return visitChain(kids, block);
  };

  /** Visit `kids` in source order, chained head-to-tail. `kind`/`label` describe the
   * edge onto the first child; the rest are plain sequential control flow. */
  const visitChain = (kids: CodeSymbol[], fromBlock: string, kind: EdgeKind = 'control-flow', label?: string): string => {
    let prev = fromBlock;
    kids.forEach((kid, i) => {
      prev = visit(kid, prev, i === 0 ? kind : 'control-flow', i === 0 ? label : undefined);
    });
    return prev;
  };

  const bodyEnd = visitChain(children, makeBlock(fn, `▶ ${fn.name}`, 'function'));
  const exitId = makeBlock(fn, `■ exit`, 'return');
  connect(bodyEnd, exitId, 'control-flow');

  return { functionId, blocks, edges };
}

/**
 * Split a condition's children into its `if` body and its `else` body / else-if chain.
 *
 * Parsers that record precise `condition.trueRange`/`falseRange` (JS/TS, the C-like
 * base, Python) get exact attribution: every statement of a multi-statement branch
 * stays in that branch and keeps its source order. A parser that only records the
 * condition header falls back to the positional split (first child = `if` body, the
 * rest = `else`).
 */
function partitionBranches(sym: CodeSymbol, kids: CodeSymbol[]): { trueKids: CodeSymbol[]; falseKids: CodeSymbol[] } {
  const trueRange = sym.condition?.trueRange;
  const falseRange = sym.condition?.falseRange;
  const within = (child: CodeSymbol, range = trueRange): boolean =>
    !!range && child.range.start >= range.start && child.range.end <= range.end;

  const trueKids: CodeSymbol[] = [];
  const falseKids: CodeSymbol[] = [];
  const unassigned: CodeSymbol[] = [];
  for (const kid of kids) {
    if (within(kid, trueRange)) trueKids.push(kid);
    else if (within(kid, falseRange)) falseKids.push(kid);
    else unassigned.push(kid);
  }

  if (!trueKids.length && !falseKids.length) {
    return { trueKids: kids.slice(0, 1), falseKids: kids.slice(1) };
  }
  // Children we could not place (e.g. an else-chain marker outside both ranges)
  // follow the false branch, which is where such markers live.
  if (unassigned.length) falseKids.push(...unassigned);
  return { trueKids, falseKids };
}

/**
 * Split a loop's children into its body and anything after the body (a `for` update
 * clause or statements the parser attached to the loop symbol). Uses
 * `loop.bodyRange` when the parser records a real body span.
 */
function partitionLoopBody(sym: CodeSymbol, kids: CodeSymbol[]): { bodyKids: CodeSymbol[]; restKids: CodeSymbol[] } {
  const bodyRange = sym.loop?.bodyRange;
  const bodyKids: CodeSymbol[] = [];
  const restKids: CodeSymbol[] = [];
  for (const kid of kids) {
    const inBody = !!bodyRange && kid.range.start >= bodyRange.start && kid.range.end <= bodyRange.end;
    (inBody ? bodyKids : restKids).push(kid);
  }
  if (!bodyKids.length && kids.length) {
    return { bodyKids: kids.slice(0, 1), restKids: kids.slice(1) };
  }
  return { bodyKids, restKids };
}

function orderedChildren(project: CodeProject, id: string, exclude: Set<string>): CodeSymbol[] {
  const sym = project.symbols.get(id);
  if (!sym) return [];
  const kids = sym.childrenIds
    .filter((c) => !exclude.has(c))
    .map((c) => project.symbols.get(c))
    .filter((s): s is CodeSymbol => !!s)
    .sort((a, b) => execOrder(a) - execOrder(b));
  return kids;
}

/** Source position, unless the parser recorded that a symbol runs earlier (header calls). */
function execOrder(s: CodeSymbol): number {
  return typeof s.metadata.order === 'number' ? s.metadata.order : s.range.start;
}

/** List all top-level functions that have a CFG (for execution mode selection). */
export function listFunctions(project: CodeProject): CodeSymbol[] {
  return [...project.symbols.values()].filter((s) => s.kind === 'function' || s.kind === 'method');
}

/** Build CFGs for every function (used to enrich the project with control-flow edges). */
export function enrichWithCFG(project: CodeProject): void {
  const keyOf = (source: string, target: string, kind: EdgeKind, label?: string) => `${source}>${target}>${kind}>${label ?? ''}`;
  const seen = new Set(project.edges.map((e) => keyOf(e.source, e.target, e.kind, e.label)));
  for (const fn of listFunctions(project)) {
    const cfg = buildCFG(project, fn.id);
    if (!cfg) continue;
    // Convert CFG edges to project edges (symbol-level), so the 2D graph can show CF.
    const blockById = new Map(cfg.blocks.map((b) => [b.id, b]));
    for (const e of cfg.edges) {
      const sSym = blockById.get(e.source)?.symbolId;
      const tSym = blockById.get(e.target)?.symbolId;
      // Self edges (a condition merging into itself) have no renderable counterpart.
      if (!sSym || !tSym || sSym === tSym) continue;
      const key = keyOf(sSym, tSym, e.kind, e.label);
      if (seen.has(key)) continue;
      seen.add(key);
      project.edges.push({
        id: `edge_${hashId(key)}`,
        source: sSym,
        target: tSym,
        kind: e.kind,
        label: e.label,
        direction: e.back ? 'back' : 'forward',
        confidence: 'medium',
      });
    }
  }
}
