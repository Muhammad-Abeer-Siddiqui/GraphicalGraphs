import { describe, it, expect } from 'vitest';
import { applyLayout, type LayoutName } from '@/graph/layouts';
import type { GraphModel } from '@/types/graph';
import { analyzeFiles } from '@/analysis/buildIr';
import { buildGraph, DEFAULT_FILTERS } from '@/graph/graphBuilder';

function model(): GraphModel {
  const p = analyzeFiles([{
    path: 'm.js', name: 'm.js',
    source: `function a() { return b(); }
function b() { return 1; }
function c() { return a() + b(); }`,
    language: 'javascript',
  }]);
  return buildGraph(p, { view: 'all', filters: { ...DEFAULT_FILTERS }, level: 4 });
}

const LAYOUTS: LayoutName[] = ['hierarchical', 'left-right', 'top-bottom', 'force', 'radial', 'circular'];

describe('layout algorithms', () => {
  const m = model();

  it('every layout positions all nodes', () => {
    for (const layout of LAYOUTS) {
      const pos = applyLayout(m, layout);
      expect(Object.keys(pos).length).toBe(m.nodes.length);
      for (const id of m.nodes.map((n) => n.id)) {
        expect(pos[id]).toBeDefined();
        expect(Number.isFinite(pos[id].x)).toBe(true);
        expect(Number.isFinite(pos[id].y)).toBe(true);
      }
    }
  });

  it('is deterministic for the same input', () => {
    const a = applyLayout(m, 'force');
    const b = applyLayout(m, 'force');
    expect(a).toEqual(b);
  });

  it('force layout separates nodes (no exact overlaps)', () => {
    const pos = applyLayout(m, 'force');
    const pts = Object.values(pos);
    let overlaps = 0;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if (pts[i].x === pts[j].x && pts[i].y === pts[j].y) overlaps++;
      }
    }
    expect(overlaps).toBe(0);
  });

  it('hierarchical ordering positions every node', () => {
    const pos = applyLayout(m, 'hierarchical');
    expect(m.nodes.every((n) => pos[n.id])).toBe(true);
  });
});
