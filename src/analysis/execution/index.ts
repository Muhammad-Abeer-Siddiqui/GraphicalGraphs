/**
 * Execution simulation.
 *
 * Produces an ordered ExecutionTrace from a function's CFG by performing a bounded
 * traversal that expands loops up to a configurable iteration cap and always follows
 * both sides of a branch. The trace drives the "RUN" animation: each step highlights
 * a node and the edge traversed to reach it.
 *
 * Recursion is *not* expanded: a recursive call is replayed as its call-site symbol
 * and the trace stays inside the one CFG, so `maxRecursionDepth` is accepted but has
 * no effect today (see `SimOpts`).
 *
 * Id contract: a step carries the *symbol* it represents (`symbolId`), which is the
 * same id the graph builder uses for nodes, plus the *graph* edge id it traverses
 * (`edgeId`) resolved against the project's edges. CFG block/edge ids are internal
 * and stay in `cfgBlockId`/`cfgEdgeId` so they can never be mistaken for renderable
 * ids by the UI.
 */

import type { CodeProject, EdgeKind } from '@/types/ir';
import type { ExecutionTrace, ExecutionStep } from '@/types/graph';
import { buildCFG, type ControlFlowGraph } from '../controlFlow';

interface SimOpts {
  /** How many times a loop body is replayed before the exit path is taken. */
  maxLoopIterations?: number;
  /** Accepted for API compatibility: recursion is not expanded yet, so this is unused. */
  maxRecursionDepth?: number;
}

/** Index of the project's edges, so CFG edges can be mapped onto renderable edges. */
interface GraphEdgeIndex {
  /** `${source}->${target}#${kind}` → first matching project edge id. */
  byKind: Map<string, string>;
  /** `${source}->${target}#${kind}#${label}` → first matching project edge id. */
  byKindAndLabel: Map<string, string>;
}

function indexGraphEdges(project: CodeProject): GraphEdgeIndex {
  const byKind = new Map<string, string>();
  const byKindAndLabel = new Map<string, string>();
  for (const e of project.edges) {
    const base = `${e.source}->${e.target}#${e.kind}`;
    if (!byKind.has(base)) byKind.set(base, e.id);
    const labelled = `${base}#${e.label ?? ''}`;
    if (!byKindAndLabel.has(labelled)) byKindAndLabel.set(labelled, e.id);
  }
  return { byKind, byKindAndLabel };
}

export function buildTrace(
  project: CodeProject,
  functionId: string,
  opts: SimOpts = {},
): ExecutionTrace {
  const maxLoop = opts.maxLoopIterations ?? 4;

  const cfg = buildCFG(project, functionId);
  if (!cfg) return { steps: [] };

  const steps: ExecutionStep[] = [];
  let index = 0;

  const graph: ControlFlowGraph = cfg;
  const blockById = new Map(graph.blocks.map((b) => [b.id, b]));
  const cfgEdgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const graphEdgeIndex = indexGraphEdges(project);
  const outEdges = new Map<string, typeof graph.edges>();
  for (const e of graph.edges) {
    const arr = outEdges.get(e.source) ?? [];
    arr.push(e);
    outEdges.set(e.source, arr);
  }

  /**
   * Map a CFG edge to the project edge that shares its endpoints and kind, so the
   * renderer can highlight a real graph edge. Self edges and merge-only edges have
   * no renderable counterpart and resolve to `undefined`.
   */
  const resolveEdgeId = (cfgEdgeId?: string): string | undefined => {
    if (!cfgEdgeId) return undefined;
    const e = cfgEdgeById.get(cfgEdgeId);
    if (!e) return undefined;
    const source = blockById.get(e.source)?.symbolId;
    const target = blockById.get(e.target)?.symbolId;
    if (!source || !target || source === target) return undefined;
    const base = `${source}->${target}#${e.kind}`;
    return (
      graphEdgeIndex.byKindAndLabel.get(`${base}#${e.label ?? ''}`) ??
      graphEdgeIndex.byKind.get(base)
    );
  };

  const pushStep = (blockId: string, cfgEdgeId?: string, label?: string, desc?: string) => {
    const b = blockById.get(blockId);
    steps.push({
      index: index++,
      symbolId: b?.symbolId ?? null,
      edgeId: resolveEdgeId(cfgEdgeId),
      cfgBlockId: blockId,
      cfgEdgeId,
      label: label ?? b?.label ?? 'step',
      description: desc ?? defaultDesc(b?.kind ?? ''),
    });
  };

  const MAX_STEPS = 400;

  /** Merge block that closes each condition/loop: identified by its owning symbol. */
  const mergeOf = new Map<string, string>();
  for (const b of graph.blocks) {
    if (b.kind === 'merge') mergeOf.set(b.symbolId, b.id);
  }

  const findOut = (blockId: string, kind: EdgeKind) =>
    (outEdges.get(blockId) ?? []).find((e) => e.kind === kind);

  const findLoopBack = (conditionId: string) =>
    graph.edges.find((e) => e.kind === 'loop-back' && e.target === conditionId);

  /** Synthetic exit block created last by `buildCFG`; it terminates the path. */
  const exitBlockId = graph.blocks[graph.blocks.length - 1].id;

  /**
   * Walk the CFG from `blockId`, emitting a step per block. `stopAt` is the merge
   * block that ends the current structured region: we stop *on* it (without
   * stepping) so the caller can continue after every branch has been replayed.
   *
   * Conditions over-approximate: both branches are replayed (there is no value
   * evaluation), so the animation shows every path the code can take. Loops are
   * unrolled at most `maxLoop` times through their loop-back edge.
   */
  const exec = (blockId: string, incomingEdge: string | undefined, stopAt?: string): void => {
    let cur: string | undefined = blockId;
    let edge = incomingEdge;
    let guard = 0;

    while (cur && steps.length < MAX_STEPS && guard++ < MAX_STEPS) {
      if (cur === stopAt) return;
      const b = blockById.get(cur);
      if (!b) return;

      pushStep(cur, edge, b.label, defaultDesc(b.kind));

      if (cur === exitBlockId) return;

      if (b.kind === 'condition') {
        const mergeId = mergeOf.get(b.symbolId);
        const trueE = findOut(cur, 'true-branch');
        const falseE = findOut(cur, 'false-branch');
        if (trueE) exec(trueE.target, trueE.id, mergeId);
        if (falseE) exec(falseE.target, falseE.id, mergeId);
        if (!mergeId) return;
        cur = mergeId;
        edge = falseE?.id ?? trueE?.id;
        continue;
      }

      if (b.kind === 'loop') {
        const exitId = mergeOf.get(b.symbolId);
        const bodyE = findOut(cur, 'loop-body');
        const exitE = findOut(cur, 'false-branch');
        const backE = findLoopBack(cur);
        // Unroll: condition, body, (loop-back to) condition, body, ...
        for (let i = 0; bodyE && i < maxLoop && steps.length < MAX_STEPS; i++) {
          exec(bodyE.target, bodyE.id, exitId);
          if (steps.length >= MAX_STEPS) return;
          if (i + 1 < maxLoop) pushStep(cur, backE?.id, b.label, defaultDesc(b.kind));
        }
        if (!exitId) return;
        cur = exitId;
        edge = exitE?.id;
        continue;
      }

      const cf = findOut(cur, 'control-flow');
      if (!cf) return;
      cur = cf.target;
      edge = cf.id;
    }
  };

  exec(graph.blocks[0].id, undefined);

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
