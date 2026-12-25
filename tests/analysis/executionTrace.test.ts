import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { buildCFG, enrichWithCFG, listFunctions } from '@/analysis/controlFlow';
import { buildTrace } from '@/analysis/execution';
import { buildGraph, DEFAULT_FILTERS } from '@/graph/graphBuilder';
import type { ExecutionTrace } from '@/types/graph';
import type { CodeProject } from '@/types/ir';

/*
 * Execution-trace regression suite.
 *
 * These tests pin the trace → graph contract from Task 1 (every step names a real
 * symbol that the graph renders), the order steps are emitted in, the documented
 * bounds, and how invalid function ids are handled. The previous suite only checked
 * that a trace was non-empty and short.
 */

const IF_ELSE = `function classify(n) {
  if (n > 0) {
    positive(n);
    record(n);
  } else {
    negative(n);
    warn(n);
    notify(n);
  }
  return n;
}`;

const NESTED_IF = `function gate(a, b) {
  if (a) {
    if (b) {
      inner();
    }
    tail();
  }
  done();
}`;

const FOR_LOOP = `function total(items) {
  let sum = 0;
  for (let i = 0; i < items.length; i++) {
    visit(i);
    accumulate(i);
  }
  finish(sum);
}`;

const WHILE_LOOP = `function drain(n) {
  while (n > 0) {
    tick(n);
    log(n);
  }
  done();
}`;

const NESTED_LOOPS = `function grid(n) {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      cell(i, j);
    }
    row(i);
  }
  done();
}`;

const EARLY_RETURN = `function check(v) {
  if (v < 0) {
    reject(v);
    return -1;
  }
  accept(v);
  return v;
}`;

const RECURSION = `function factorial(n) {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}`;

const FIXTURES: [string, string][] = [
  ['if/else', IF_ELSE],
  ['nested if', NESTED_IF],
  ['for loop', FOR_LOOP],
  ['while loop', WHILE_LOOP],
  ['nested loops', NESTED_LOOPS],
  ['early return', EARLY_RETURN],
  ['recursion', RECURSION],
];

function projectOf(source: string): CodeProject {
  return analyzeFiles([{ path: 'm.js', name: 'm.js', source, language: 'javascript' }]);
}

function sceneOf(source: string) {
  const project = projectOf(source);
  enrichWithCFG(project);
  const fn = listFunctions(project)[0];
  expect(fn, 'fixture should declare a function').toBeTruthy();
  const graph = buildGraph(project, { view: 'all', filters: DEFAULT_FILTERS, level: 4 });
  const cfg = buildCFG(project, fn.id)!;
  return { project, fn, graph, cfg };
}

function traceOf(source: string, opts?: { maxLoopIterations?: number; maxRecursionDepth?: number }) {
  const { project, fn } = sceneOf(source);
  return buildTrace(project, fn.id, opts);
}

const labels = (trace: ExecutionTrace): string[] => trace.steps.map((s) => s.label);
const count = (trace: ExecutionTrace, prefix: string): number =>
  trace.steps.filter((s) => s.label.startsWith(prefix)).length;
const indexOf = (trace: ExecutionTrace, prefix: string): number =>
  trace.steps.findIndex((s) => s.label.startsWith(prefix));

describe('execution trace — step → graph id contract', () => {
  it.each(FIXTURES)('%s: every step names a symbol the graph renders', (_name, source) => {
    const { project, fn, graph, cfg } = sceneOf(source);
    const trace = buildTrace(project, fn.id);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const graphEdgeIds = new Set(graph.edges.map((e) => e.id));
    const cfgBlockLabels = new Set(cfg.blocks.map((b) => b.label));

    expect(trace.steps.length).toBeGreaterThan(0);
    for (const step of trace.steps) {
      expect(step.symbolId, `step ${step.index} (${step.label}) has a symbol`).toBeTruthy();
      expect(project.symbols.has(step.symbolId!)).toBe(true);
      expect(nodeIds.has(step.symbolId!), `step ${step.label} is a rendered node`).toBe(true);
      // The step's block really is a CFG block, and its CFG id is never a renderable id.
      expect(cfgBlockLabels.has(step.label) || step.label === '■ exit').toBe(true);
      expect(nodeIds.has(step.cfgBlockId)).toBe(false);
      expect(graphEdgeIds.has(step.cfgBlockId)).toBe(false);
      if (step.cfgEdgeId) expect(graphEdgeIds.has(step.cfgEdgeId)).toBe(false);
      if (step.edgeId) expect(graphEdgeIds.has(step.edgeId)).toBe(true);
    }
  });

  it.each(FIXTURES)('%s: resolved edges join consecutive steps (branches excepted)', (_name, source) => {
    const { project, fn, graph } = sceneOf(source);
    const trace = buildTrace(project, fn.id);
    const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
    const branchKinds = new Set(['true-branch', 'false-branch', 'loop-body', 'loop-back']);

    let resolved = 0;
    for (let i = 0; i < trace.steps.length; i++) {
      const step = trace.steps[i];
      if (!step.edgeId) continue;
      const edge = edgeById.get(step.edgeId)!;
      resolved++;
      expect(edge, `step ${step.index} resolves to a graph edge`).toBeTruthy();
      if (branchKinds.has(edge!.kind)) continue;
      // A sequential hop must connect the previous step to this one.
      expect(trace.steps[i - 1]).toBeTruthy();
      expect(edge!.source).toBe(trace.steps[i - 1].symbolId);
      expect(edge!.target).toBe(step.symbolId);
    }
    // Traces must actually exercise edge resolution, not just node mapping.
    expect(resolved).toBeGreaterThan(0);
  });

  it('keeps every step resolvable when the graph is filtered to level 4', () => {
    const { project, fn, graph } = sceneOf(FOR_LOOP);
    const trace = buildTrace(project, fn.id);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    const onGraph = trace.steps.filter((s) => nodeIds.has(s.symbolId!)).length;
    // Loop bodies are visible at L4, so every step should have a node.
    expect(onGraph).toBe(trace.steps.length);
  });
});

describe('execution trace — ordering', () => {
  it.each(FIXTURES)('%s: starts at the entry block and ends at the exit block', (_name, source) => {
    const { project, fn } = sceneOf(source);
    const trace = buildTrace(project, fn.id);

    expect(trace.steps[0].symbolId).toBe(fn.id);
    expect(trace.steps[0].label).toBe(`▶ ${fn.name}`);
    expect(trace.steps[trace.steps.length - 1].label).toBe('■ exit');

    // Indices are contiguous and the exit appears once, last.
    trace.steps.forEach((s, i) => expect(s.index).toBe(i));
    const exitIndices = trace.steps.filter((s) => s.label === '■ exit').map((s) => s.index);
    expect(exitIndices).toEqual([trace.steps.length - 1]);
  });

  it('replays both if/else branches in source order before the merge', () => {
    const trace = traceOf(IF_ELSE);
    const order = ['positive(', 'record(', 'negative(', 'warn(', 'notify(', 'continue', 'return n'];
    const indices = order.map((prefix) => indexOf(trace, prefix));
    indices.forEach((i) => expect(i).toBeGreaterThanOrEqual(0));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
  });

  it('walks into the nested condition before the rest of the outer body', () => {
    const trace = traceOf(NESTED_IF);
    expect(indexOf(trace, 'if (a)')).toBe(1); // after the entry block
    expect(indexOf(trace, 'if (b)')).toBeLessThan(indexOf(trace, 'inner('));
    expect(indexOf(trace, 'inner(')).toBeLessThan(indexOf(trace, 'tail('));
    expect(indexOf(trace, 'tail(')).toBeLessThan(indexOf(trace, 'done('));
  });

  it('visits every early-return path exactly once', () => {
    const trace = traceOf(EARLY_RETURN);
    expect(count(trace, 'return -1')).toBe(1);
    expect(count(trace, 'return v')).toBe(1);
    expect(count(trace, 'reject(')).toBe(1);
    expect(count(trace, 'accept(')).toBe(1);
    // The statement after the `if` is reached from the join, after both branches.
    expect(indexOf(trace, 'accept(')).toBeGreaterThan(indexOf(trace, 'return -1'));
    expect(trace.steps[trace.steps.length - 1].label).toBe('■ exit');
  });

  it('never emits a step after the exit block', () => {
    for (const [, source] of FIXTURES) {
      const trace = traceOf(source);
      const last = trace.steps.length - 1;
      expect(trace.steps[last].label).toBe('■ exit');
      expect(trace.steps.slice(0, last).some((s) => s.label === '■ exit')).toBe(false);
    }
  });
});

describe('execution trace — bounded loops', () => {
  it('unrolls a loop body up to maxLoopIterations and then takes the exit', () => {
    for (const cap of [1, 2, 4, 7]) {
      const trace = traceOf(FOR_LOOP, { maxLoopIterations: cap });
      expect(count(trace, 'visit(')).toBe(cap);
      expect(count(trace, 'accumulate(')).toBe(cap);
      // The exit comes after the last body pass, and post-loop code after that.
      const lastBody = Math.max(indexOf(trace, 'visit('), trace.steps.map((s) => s.label).lastIndexOf('accumulate(...)'));
      expect(indexOf(trace, 'loop exit')).toBeGreaterThan(lastBody);
      expect(indexOf(trace, 'finish(')).toBeGreaterThan(indexOf(trace, 'loop exit'));
    }
  });

  it('unrolls do-nothing-badly loops the same way for while', () => {
    const trace = traceOf(WHILE_LOOP, { maxLoopIterations: 3 });
    expect(count(trace, 'tick(')).toBe(3);
    expect(count(trace, 'log(')).toBe(3);
    expect(indexOf(trace, 'done(')).toBeGreaterThan(indexOf(trace, 'loop exit'));
  });

  it('unrolls nested loops independently but stays bounded', () => {
    const trace = traceOf(NESTED_LOOPS, { maxLoopIterations: 2 });
    expect(count(trace, 'cell(')).toBe(4); // 2 outer × 2 inner
    expect(count(trace, 'row(')).toBe(2);
    expect(trace.steps.length).toBeLessThan(400);
  });

  it.each(FIXTURES)('%s: stays within the absolute step cap', (_name, source) => {
    const trace = traceOf(source);
    expect(trace.steps.length).toBeGreaterThan(0);
    expect(trace.steps.length).toBeLessThanOrEqual(400);

    // Even an aggressive loop cap cannot produce an unbounded trace.
    const aggressive = traceOf(source, { maxLoopIterations: 50 });
    expect(aggressive.steps.length).toBeLessThanOrEqual(400);
  });
});

describe('execution trace — recursion', () => {
  it('replays the recursive call site once and terminates', () => {
    const trace = traceOf(RECURSION);
    // `factorial(...)` is the callee symbol inside `return n * factorial(n - 1)`.
    expect(count(trace, 'factorial(')).toBe(1);
    expect(trace.steps.length).toBeGreaterThanOrEqual(5);
    expect(trace.steps.length).toBeLessThanOrEqual(400);
    expect(trace.steps[trace.steps.length - 1].label).toBe('■ exit');
  });

  it('is unaffected by maxRecursionDepth — recursion is not unrolled today', () => {
    // README documents `maxRecursionDepth = 4`, but `buildTrace` replays a single
    // CFG: a recursive call appears as one call-site step and is never expanded, so
    // the cap is never reached. This test pins the *actual* behaviour so a future
    // change to recursion expansion has to update it deliberately.
    const shallow = traceOf(RECURSION, { maxRecursionDepth: 1 });
    const deep = traceOf(RECURSION, { maxRecursionDepth: 8 });
    expect(labels(deep)).toEqual(labels(shallow));
    expect(count(deep, 'factorial(')).toBe(1);
  });
});

describe('execution trace — invalid function ids', () => {
  it('returns an empty trace for unknown ids', () => {
    const project = projectOf(IF_ELSE);
    expect(buildTrace(project, 'does-not-exist').steps).toEqual([]);
    expect(buildTrace(project, '').steps).toEqual([]);
  });

  it('returns an empty trace for symbols that are not callable', () => {
    const project = projectOf(IF_ELSE);
    const file = [...project.symbols.values()].find((s) => s.kind === 'file')!;
    const condition = [...project.symbols.values()].find((s) => s.kind === 'condition')!;
    const returnSym = [...project.symbols.values()].find((s) => s.kind === 'return')!;

    for (const sym of [file, condition, returnSym]) {
      expect(buildCFG(project, sym.id), `no CFG for a ${sym.kind}`).toBeNull();
      expect(buildTrace(project, sym.id).steps, `no trace for a ${sym.kind}`).toEqual([]);
    }
  });

  it('still traces every function the UI can offer', () => {
    const project = projectOf(RECURSION);
    enrichWithCFG(project);
    const fns = listFunctions(project);
    expect(fns.length).toBeGreaterThan(0);
    for (const fn of fns) {
      const trace = buildTrace(project, fn.id);
      expect(trace.steps.length, fn.name).toBeGreaterThan(0);
      expect(trace.steps[0].symbolId).toBe(fn.id);
    }
  });

  it('does not leak the previous trace shape between functions', () => {
    const project = analyzeFiles([
      {
        path: 'two.js',
        name: 'two.js',
        source: `${IF_ELSE}\n${RECURSION}`,
        language: 'javascript',
      },
    ]);
    enrichWithCFG(project);
    const fns = listFunctions(project);
    expect(fns).toHaveLength(2);

    const steady = buildTrace(project, fns[1].id);
    const repeated = buildTrace(project, fns[1].id);
    expect(labels(repeated)).toEqual(labels(steady));
    // Each trace starts at its own entry block.
    expect(steady.steps[0].symbolId).toBe(fns[1].id);
    expect(buildTrace(project, fns[0].id).steps[0].symbolId).toBe(fns[0].id);
  });
});
