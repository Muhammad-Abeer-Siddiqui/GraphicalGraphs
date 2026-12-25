/**
 * Execution highlight view-model.
 *
 * Bridges execution traces to the graph renderers. A trace refers to symbols
 * (`ExecutionStep.symbolId`) and, when resolvable, project edges
 * (`ExecutionStep.edgeId`); the renderers only know about the nodes/edges
 * currently on screen. This module validates a trace step against the rendered
 * graph and derives the highlight state once per (trace, index, graph) triple so
 * each node/edge component can read it cheaply.
 *
 * When the current step does not resolve to a rendered node — e.g. the symbol is
 * filtered out at the current abstraction level, or a stale trace survived a
 * graph rebuild — `activeNodeId` is null and `dimEnabled` is false. That keeps the
 * graph fully visible instead of dimming everything with no active node.
 */

import { useStore } from '@/store';
import type { ExecutionTrace, GraphEdgeData, GraphNodeData } from '@/types/graph';

export interface ExecutionHighlight {
  /** Rendered node id for the current step, or null when it has no visible node. */
  activeNodeId: string | null;
  /** Rendered edge id traversed by the current step, or null. */
  activeEdgeId: string | null;
  /** Rendered node ids that appear anywhere in the trace. */
  pathNodeIds: ReadonlySet<string>;
  /** True only when there is an active visible node, so dimming is meaningful. */
  dimEnabled: boolean;
}

const EMPTY_HIGHLIGHT: ExecutionHighlight = {
  activeNodeId: null,
  activeEdgeId: null,
  pathNodeIds: new Set<string>(),
  dimEnabled: false,
};

let cache: {
  trace: ExecutionTrace | null;
  stepIndex: number;
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
  result: ExecutionHighlight;
} | null = null;

/**
 * Pure(ish) derivation with identity-based memoization: the store hands out stable
 * array references, so every node/edge component can call this per render without
 * rebuilding the id sets.
 */
export function computeExecutionHighlight(
  trace: ExecutionTrace | null,
  stepIndex: number,
  nodes: GraphNodeData[],
  edges: GraphEdgeData[],
): ExecutionHighlight {
  if (
    cache &&
    cache.trace === trace &&
    cache.stepIndex === stepIndex &&
    cache.nodes === nodes &&
    cache.edges === edges
  ) {
    return cache.result;
  }

  let result = EMPTY_HIGHLIGHT;

  if (trace && trace.steps.length > 0) {
    const nodeIds = new Set(nodes.map((n) => n.id));
    const pathNodeIds = new Set<string>();
    for (const step of trace.steps) {
      if (step.symbolId && nodeIds.has(step.symbolId)) pathNodeIds.add(step.symbolId);
    }

    const step =
      stepIndex >= 0 && stepIndex < trace.steps.length ? trace.steps[stepIndex] : null;

    const activeNodeId =
      step?.symbolId && nodeIds.has(step.symbolId) ? step.symbolId : null;

    let activeEdgeId: string | null = null;
    if (step?.edgeId) {
      activeEdgeId = edges.some((e) => e.id === step.edgeId) ? step.edgeId : null;
    }

    result = {
      activeNodeId,
      activeEdgeId,
      pathNodeIds,
      dimEnabled: activeNodeId !== null,
    };
  }

  cache = { trace, stepIndex, nodes, edges, result };
  return result;
}

/** Reactive variant for components: re-derives only when trace/index/graph change. */
export function useExecutionHighlight(): ExecutionHighlight {
  const trace = useStore((s) => s.executionTrace);
  const stepIndex = useStore((s) => s.executionStepIndex);
  const nodes = useStore((s) => s.graphNodes);
  const edges = useStore((s) => s.graphEdges);
  return computeExecutionHighlight(trace, stepIndex, nodes, edges);
}
