import { describe, it, expect } from 'vitest';
import { applyLayout, type LayoutName } from '@/graph/layouts';
import type { GraphModel } from '@/types/graph';

const graph = (ids: string[], edges: [string, string][]): GraphModel => ({
  nodes: ids.map((id) => ({ id, kind: 'function', label: id, category: 'function' })) as GraphModel['nodes'],
  edges: edges.map(([source, target], i) => ({ id: `e${i}`, source, target, kind: 'call', confidence: 'high' })) as GraphModel['edges'],
});

describe('hierarchical layout', () => {
  it('puts children below parents even when the graph has a cycle', () => {
    const pos = applyLayout(graph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'b'], ['c', 'd']]), 'hierarchical');
    expect(pos.a.y).toBeLessThan(pos.b.y);
    expect(pos.b.y).toBeLessThan(pos.c.y);
    expect(pos.c.y).toBeLessThan(pos.d.y);
  });

  it('places a graph that is nothing but a cycle', () => {
    const pos = applyLayout(graph(['a', 'b'], [['a', 'b'], ['b', 'a']]), 'left-right');
    expect(pos.a.x).toBeLessThan(pos.b.x);
  });

  it('wraps a very wide layer', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `n${i}`);
    const pos = applyLayout(graph(ids, []), 'hierarchical');
    expect(new Set(ids.map((id) => pos[id].y)).size).toBeGreaterThan(1);
  });
});

it.each<LayoutName>(['hierarchical', 'left-right', 'radial', 'circular'])('%s never stacks two nodes', (layout) => {
  const ids = Array.from({ length: 40 }, (_, i) => `n${i}`);
  const pos = applyLayout(graph(ids, ids.slice(1).map((id) => ['n0', id])), layout);
  for (const a of ids) for (const b of ids) {
    if (a < b) expect(Math.abs(pos[a].x - pos[b].x) > 1 || Math.abs(pos[a].y - pos[b].y) > 1).toBe(true);
  }
});
