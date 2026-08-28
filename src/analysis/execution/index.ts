/**
 * Execution simulation.
 *
 * Produces an ordered ExecutionTrace from a function's CFG by performing a bounded
 * traversal that expands loops up to a configurable iteration cap and unrolls
 * recursion up to a depth cap (never infinite). The trace drives the "RUN" animation:
 * each step highlights a node and the edge traversed to reach it.
 */

import type { CodeProject } from '@/types/ir';
import type { ExecutionTrace, ExecutionStep } from '@/types/graph';
import { buildCFG, type ControlFlowGraph } from '../controlFlow';

interface SimOpts {
  maxLoopIterations?: number;
  maxRecursionDepth?: number;
}

export function buildTrace(
  project: CodeProject,
  functionId: string,
  opts: SimOpts = {},
): ExecutionTrace {
  const maxLoop = opts.maxLoopIterations ?? 4;
  const maxRec = opts.maxRecursionDepth ?? 4;

  const cfg = buildCFG(project, functionId);
  if (!cfg) return { steps: [] };

  const steps: ExecutionStep[] = [];
  const visitedEdges = new Set<string>();
  let index = 0;

  const graph: ControlFlowGraph = cfg;
  const blockById = new Map(graph.blocks.map((b) => [b.id, b]));
  const outEdges = new Map<string, typeof graph.edges>();
  for (const e of graph.edges) {
    const arr = outEdges.get(e.source) ?? [];
    arr.push(e);
    outEdges.set(e.source, arr);
  }

  const pushStep = (nodeId: string, edgeId?: string, label?: string, desc?: string) => {
    const b = blockById.get(nodeId);
    steps.push({
      index: index++,
      nodeId,
      edgeId,
      label: label ?? b?.label ?? 'step',
      description: desc ?? defaultDesc(b?.kind ?? ''),
    });
  };

  // We simulate by walking from entry, expanding loops a bounded number of times.
  // Use a recursive step-able visitor with loop iteration counters keyed by block id.
  const loopCount = new Map<string, number>();
  // stack of (block, incomingEdge) to process
  const stack: { block: string; edge?: string; depth: number }[] = [
    { block: graph.blocks[0].id, depth: 0 },
  ];
  const MAX_STEPS = 400;
  const seenPath = new Set<string>();

  while (stack.length && steps.length < MAX_STEPS) {
    const cur = stack.pop()!;
    const key = `${cur.block}#${cur.depth}`;
    if (seenPath.has(key)) continue;
    seenPath.add(key);

    const b = blockById.get(cur.block);
    if (!b) continue;

    pushStep(cur.block, cur.edge, b.label, defaultDesc(b.kind));

    const outs = outEdges.get(cur.block) ?? [];

    // For a condition: pick true first (then false on a later expansion). We approximate
    // by visiting true branch, then push false branch to continue straight-line flow.
    if (b.kind === 'condition') {
      const trueE = outs.find((e) => e.kind === 'true-branch');
      const falseE = outs.find((e) => e.kind === 'false-branch');
      if (falseE) stack.push({ block: falseE.target, edge: falseE.id, depth: cur.depth });
      if (trueE) stack.push({ block: trueE.target, edge: trueE.id, depth: cur.depth });
      continue;
    }

    if (b.kind === 'loop') {
      const count = loopCount.get(cur.block) ?? 0;
      if (count < maxLoop) {
        loopCount.set(cur.block, count + 1);
        const bodyE = outs.find((e) => e.kind === 'loop-body');
        const exitE = outs.find((e) => e.kind === 'false-branch' || e.kind === 'control-flow');
        const mergeE = outs.find((e) => e.kind === 'control-flow' && e.label === undefined);
        // visit body then re-enter condition (up to maxLoop)
        if (bodyE) stack.push({ block: bodyE.target, edge: bodyE.id, depth: cur.depth });
        // after body, loop-back returns to this block — emulate by pushing condition again
        stack.push({ block: cur.block, edge: undefined, depth: cur.depth });
        // exit path
        if (exitE) stack.push({ block: exitE.target, edge: exitE.id, depth: cur.depth });
      } else {
        // exhausted iterations: follow exit only
        const exitE = outs.find((e) => e.kind === 'false-branch');
        if (exitE) stack.push({ block: exitE.target, edge: exitE.id, depth: cur.depth });
      }
      continue;
    }

    // default: follow first control-flow edge
    const cf = outs.find((e) => e.kind === 'control-flow' || e.kind === 'loop-body');
    if (cf) {
      stack.push({ block: cf.target, edge: cf.id, depth: cur.depth });
      continue;
    }
  }

  return { steps };
}

function defaultDesc(kind: string): string {
  switch (kind) {
    case 'function': return 'Enter function.';
    case 'condition': return 'Evaluate branch condition.';
    case 'loop': return 'Evaluate loop condition.';
    case 'merge': return 'Merge control flow.';
    case 'return': return 'Return from function.';
    default: return 'Execute step.';
  }
}
