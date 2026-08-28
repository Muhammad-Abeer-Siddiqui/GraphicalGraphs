import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { buildCFG, listFunctions } from '@/analysis/controlFlow';
import { buildTrace } from '@/analysis/execution';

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
