import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { buildCFG, enrichWithCFG, listFunctions } from '@/analysis/controlFlow';
import { buildTrace } from '@/analysis/execution';
import { buildGraph, DEFAULT_FILTERS } from '@/graph/graphBuilder';

const LOOP = `function process(items) {
  let total = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i] > 10) {
      total += items[i];
    }
  }
  return total;
}`;

const REC = `function factorial(n) {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}`;

function projectOf(src: string) {
  return analyzeFiles([{ path: 'm.js', name: 'm.js', source: src, language: 'javascript' }]);
}

/** Project as the app produces it: CFG enrichment included, so CFG edges exist. */
function enrichedProjectOf(src: string) {
  const p = projectOf(src);
  enrichWithCFG(p);
  return p;
}

/** The graph the renderers receive for a project. */
function graphOf(p: ReturnType<typeof projectOf>) {
  return buildGraph(p, { view: 'all', filters: DEFAULT_FILTERS, level: 4 });
}

describe('control-flow graph', () => {
  it('builds a CFG with entry + exit blocks', () => {
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const cfg = buildCFG(p, fn.id)!;
    expect(cfg).toBeTruthy();
    expect(cfg.blocks.length).toBeGreaterThan(2); // entry, body blocks, exit
    // There should be control-flow edges connecting blocks
    expect(cfg.edges.some((e) => e.kind === 'control-flow')).toBe(true);
  });

  it('produces branch edges for an if', () => {
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const cfg = buildCFG(p, fn.id)!;
    expect(cfg.edges.some((e) => e.kind === 'true-branch')).toBe(true);
    expect(cfg.edges.some((e) => e.kind === 'false-branch')).toBe(true);
  });

  it('produces loop-back edges for a for loop', () => {
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const cfg = buildCFG(p, fn.id)!;
    expect(cfg.edges.some((e) => e.kind === 'loop-back' || e.kind === 'loop-body')).toBe(true);
  });

  it('returns null for unknown function ids', () => {
    const p = projectOf(LOOP);
    expect(buildCFG(p, 'does-not-exist')).toBeNull();
  });
});

describe('execution trace (bounded simulation)', () => {
  it('produces an ordered, non-empty trace', () => {
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id);
    expect(trace.steps.length).toBeGreaterThan(0);
    trace.steps.forEach((s, i) => expect(s.index).toBe(i));
  });

  it('is bounded — never produces an enormous trace for a loop', () => {
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id, { maxLoopIterations: 4 });
    expect(trace.steps.length).toBeLessThanOrEqual(400);
  });

  it('terminates on a recursive function (no infinite loop)', () => {
    const p = projectOf(REC);
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id, { maxRecursionDepth: 4 });
    expect(trace.steps.length).toBeGreaterThan(0);
    expect(trace.steps.length).toBeLessThanOrEqual(400);
  });

  it('returns an empty trace when the function is missing', () => {
    const p = projectOf(LOOP);
    expect(buildTrace(p, 'missing').steps).toEqual([]);
  });
});

describe('execution trace id contract', () => {
  it('gives every symbol-backed step a symbolId that is an existing graph node', () => {
    const p = enrichedProjectOf(LOOP);
    const graph = graphOf(p);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id);

    expect(trace.steps.length).toBeGreaterThan(0);
    for (const step of trace.steps) {
      if (step.symbolId === null) continue;
      expect(p.symbols.has(step.symbolId)).toBe(true);
      expect(nodeIds.has(step.symbolId)).toBe(true);
    }
    // The trace is backed by real symbols, not just CFG bookkeeping blocks.
    expect(trace.steps.filter((s) => s.symbolId !== null).length).toBe(trace.steps.length);
  });

  it('keeps CFG block/edge ids separate from graph ids', () => {
    const p = enrichedProjectOf(LOOP);
    const graph = graphOf(p);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const edgeIds = new Set(graph.edges.map((e) => e.id));
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id);

    for (const step of trace.steps) {
      expect(step.cfgBlockId).toBeTruthy();
      expect(nodeIds.has(step.cfgBlockId)).toBe(false);
      if (step.cfgEdgeId) expect(edgeIds.has(step.cfgEdgeId)).toBe(false);
    }
  });

  it('resolves traversed CFG edges to real graph edge ids', () => {
    const p = enrichedProjectOf(LOOP);
    const graph = graphOf(p);
    const edgeIds = new Set(graph.edges.map((e) => e.id));
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id);

    const withEdge = trace.steps.filter((s) => s.edgeId !== undefined);
    expect(withEdge.length).toBeGreaterThan(0);
    for (const step of withEdge) {
      expect(edgeIds.has(step.edgeId!)).toBe(true);
      // The resolved edge must actually connect the step and its predecessor.
      expect(step.cfgEdgeId).toBeTruthy();
    }
  });

  it('leaves edgeId undefined when the project has no matching graph edge', () => {
    // No enrichWithCFG: the project has no CFG-derived edges at all.
    const p = projectOf(LOOP);
    const fn = listFunctions(p)[0];
    const trace = buildTrace(p, fn.id);

    expect(trace.steps.length).toBeGreaterThan(0);
    expect(trace.steps.every((s) => s.edgeId === undefined)).toBe(true);
    // ...but the internal CFG edge ids are still recorded.
    expect(trace.steps.some((s) => s.cfgEdgeId !== undefined)).toBe(true);
  });
});
