import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { enrichWithCFG, listFunctions } from '@/analysis/controlFlow';
import { buildTrace } from '@/analysis/execution';
import { buildGraph, DEFAULT_FILTERS } from '@/graph/graphBuilder';
import { computeExecutionHighlight } from '@/graph/executionHighlight';
import type { ExecutionTrace } from '@/types/graph';

const LOOP = `function process(items) {
  let total = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i] > 10) {
      total += items[i];
    }
  }
  return total;
}`;

function sceneOf(src: string) {
  const project = analyzeFiles([{ path: 'm.js', name: 'm.js', source: src, language: 'javascript' }]);
  enrichWithCFG(project);
  const graph = buildGraph(project, { view: 'all', filters: DEFAULT_FILTERS, level: 4 });
  const fn = listFunctions(project)[0];
  const trace = buildTrace(project, fn.id);
  return { project, graph, trace };
}

describe('execution highlight view-model', () => {
  it('highlights the active execution node', () => {
    const { graph, trace } = sceneOf(LOOP);
    const step = trace.steps[0];
    expect(step.symbolId).toBeTruthy();
    expect(graph.nodes.some((n) => n.id === step.symbolId)).toBe(true);

    const hl = computeExecutionHighlight(trace, 0, graph.nodes, graph.edges);
    expect(hl.activeNodeId).toBe(step.symbolId);
    expect(hl.dimEnabled).toBe(true);
    expect(hl.pathNodeIds.has(step.symbolId!)).toBe(true);
  });

  it('tracks the active node across steps', () => {
    const { graph, trace } = sceneOf(LOOP);
    for (let i = 0; i < trace.steps.length; i++) {
      const hl = computeExecutionHighlight(trace, i, graph.nodes, graph.edges);
      expect(hl.activeNodeId).toBe(trace.steps[i].symbolId);
    }
  });

  it('highlights the active execution edge when a graph edge exists', () => {
    const { graph, trace } = sceneOf(LOOP);
    const index = trace.steps.findIndex((s) => s.edgeId !== undefined);
    expect(index).toBeGreaterThanOrEqual(0);

    const hl = computeExecutionHighlight(trace, index, graph.nodes, graph.edges);
    expect(hl.activeEdgeId).toBe(trace.steps[index].edgeId);
    expect(graph.edges.some((e) => e.id === hl.activeEdgeId)).toBe(true);
  });

  it('does not dim the graph when the active step has no rendered node', () => {
    const { graph } = sceneOf(LOOP);
    const staleTrace: ExecutionTrace = {
      steps: [
        {
          index: 0,
          symbolId: 'sym_that_no_longer_exists',
          edgeId: 'edge_that_no_longer_exists',
          cfgBlockId: 'cfg_stale',
          label: 'stale step',
          description: 'stale',
        },
      ],
    };

    const hl = computeExecutionHighlight(staleTrace, 0, graph.nodes, graph.edges);
    expect(hl.activeNodeId).toBeNull();
    expect(hl.activeEdgeId).toBeNull();
    expect(hl.dimEnabled).toBe(false);
    expect(hl.pathNodeIds.size).toBe(0);
  });

  it('does not dim the graph when nothing is rendered', () => {
    const { trace } = sceneOf(LOOP);
    const hl = computeExecutionHighlight(trace, 0, [], []);
    expect(hl.activeNodeId).toBeNull();
    expect(hl.dimEnabled).toBe(false);
  });

  it('does not dim before execution starts or past the end of the trace', () => {
    const { graph, trace } = sceneOf(LOOP);

    const idle = computeExecutionHighlight(null, -1, graph.nodes, graph.edges);
    expect(idle.dimEnabled).toBe(false);
    expect(idle.activeNodeId).toBeNull();

    const pastEnd = computeExecutionHighlight(trace, trace.steps.length, graph.nodes, graph.edges);
    expect(pastEnd.activeNodeId).toBeNull();
    expect(pastEnd.dimEnabled).toBe(false);
  });

  it('dims nodes that are off the traced path while keeping the path visible', () => {
    const { graph, trace } = sceneOf(LOOP);
    const first = trace.steps[0].symbolId!;
    const hl = computeExecutionHighlight(trace, 0, graph.nodes, graph.edges);

    const offPath = graph.nodes.find((n) => !hl.pathNodeIds.has(n.id));
    expect(offPath).toBeTruthy();
    expect(hl.pathNodeIds.has(first)).toBe(true);
  });
});
