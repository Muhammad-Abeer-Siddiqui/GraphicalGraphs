/**
 * Layout algorithms. Each produces { id -> {x, y} } positions from a GraphModel.
 *
 * - hierarchical: layering by longest path from roots (good for call/dep graphs)
 * - left-right / top-bottom: hierarchical with a fixed orientation
 * - force: simple force-directed simulation (good for "all relationships")
 * - radial: nodes placed in concentric rings from a center
 * - circular: nodes placed on a circle
 *
 * Layouts are deterministic for the same input so switching views is stable.
 */

import type { GraphModel } from '@/types/graph';

export type Position = { x: number; y: number };

export type LayoutName =
  | 'hierarchical'
  | 'left-right'
  | 'top-bottom'
  | 'force'
  | 'radial'
  | 'circular';

const NODE_W = 200;
const NODE_H = 64;

export function applyLayout(model: GraphModel, layout: LayoutName): Record<string, Position> {
  switch (layout) {
    case 'left-right':
      return hierarchical(model, 'lr');
    case 'top-bottom':
      return hierarchical(model, 'tb');
    case 'force':
      return force(model);
    case 'radial':
      return radial(model);
    case 'circular':
      return circular(model);
    case 'hierarchical':
    default:
      return hierarchical(model, 'tb');
  }
}

function buildAdjacency(model: GraphModel) {
  const out = new Map<string, Set<string>>();
  const inDeg = new Map<string, number>();
  for (const n of model.nodes) {
    out.set(n.id, out.get(n.id) ?? new Set());
    inDeg.set(n.id, inDeg.get(n.id) ?? 0);
  }
  for (const e of model.edges) {
    if (!out.has(e.source) || !out.has(e.target)) continue;
    if (out.get(e.source)!.has(e.target)) continue;
    out.get(e.source)!.add(e.target);
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
  }
  return { out, inDeg };
}

/**
 * Layered layout (Sugiyama-lite): drop back edges, layer by longest path, then order
 * each layer by the average position of its neighbours to keep edges short.
 */
function hierarchical(model: GraphModel, dir: 'lr' | 'tb'): Record<string, Position> {
  const pos: Record<string, Position> = {};
  const index = new Map(model.nodes.map((n, i) => [n.id, i]));
  const { out } = buildAdjacency({
    ...model,
    edges: model.edges.filter((e) => e.source !== e.target && e.kind !== 'loop-back' && e.kind !== 'recursion'),
  });

  // Depth-first search from the roots; an edge into a node still on the stack closes a
  // cycle, and layering has to ignore it or everything after it ends up in one row.
  const hasParent = new Set<string>();
  for (const targets of out.values()) for (const t of targets) hasParent.add(t);
  const down = new Map<string, string[]>(model.nodes.map((n) => [n.id, []]));
  const state = new Map<string, 'open' | 'done'>();
  const finished: string[] = [];
  const visit = (root: string) => {
    if (state.has(root)) return;
    state.set(root, 'open');
    const stack = [{ id: root, next: out.get(root)!.values() }];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const step = top.next.next();
      if (step.done) {
        state.set(top.id, 'done');
        finished.push(top.id);
        stack.pop();
        continue;
      }
      if (state.get(step.value) === 'open') continue; // back edge
      down.get(top.id)!.push(step.value);
      if (!state.has(step.value)) {
        state.set(step.value, 'open');
        stack.push({ id: step.value, next: out.get(step.value)!.values() });
      }
    }
  };
  for (const n of model.nodes) if (!hasParent.has(n.id)) visit(n.id);
  for (const n of model.nodes) visit(n.id);

  // Reverse finishing order is topological, so one pass gives the longest path.
  const layer = new Map<string, number>();
  const up = new Map<string, string[]>(model.nodes.map((n) => [n.id, []]));
  for (const id of finished.reverse()) {
    const L = layer.get(id) ?? 0;
    layer.set(id, L);
    for (const t of down.get(id)!) {
      layer.set(t, Math.max(layer.get(t) ?? 0, L + 1));
      up.get(t)!.push(id);
    }
  }

  const layers: string[][] = [];
  for (const n of model.nodes) (layers[layer.get(n.id)!] ??= []).push(n.id);

  // Barycentre sweeps. Slots are centred so layers of different sizes line up.
  const slot = new Map<string, number>();
  const place = (ids: string[]) => ids.forEach((id, i) => slot.set(id, i - (ids.length - 1) / 2));
  layers.forEach(place);
  const sweep = (ids: string[], neighbours: Map<string, string[]>) => {
    const key = new Map(ids.map((id) => {
      const ns = neighbours.get(id)!;
      return [id, ns.length ? ns.reduce((sum, n) => sum + slot.get(n)!, 0) / ns.length : slot.get(id)!];
    }));
    ids.sort((a, b) => key.get(a)! - key.get(b)! || index.get(a)! - index.get(b)!);
    place(ids);
  };
  for (let round = 0; round < 4; round++) {
    for (let L = 1; L < layers.length; L++) sweep(layers[L], up);
    for (let L = layers.length - 2; L >= 0; L--) sweep(layers[L], down);
  }
  for (let L = 1; L < layers.length; L++) sweep(layers[L], up);

  // Wrap very wide layers so a flat file does not become one endless row.
  const maxPerRow = Math.max(dir === 'lr' ? 14 : 8, Math.ceil(Math.sqrt(model.nodes.length) * 1.6));
  const along = dir === 'lr' ? NODE_H + 50 : NODE_W + 70;
  const across = dir === 'lr' ? 280 : 130;
  let row = 0;
  for (const ids of layers) {
    for (let i = 0; i < ids.length; i += maxPerRow) {
      const part = ids.slice(i, i + maxPerRow);
      part.forEach((id, k) => {
        const a = (k - (part.length - 1) / 2) * along;
        pos[id] = dir === 'lr' ? { x: row * across, y: a } : { x: a, y: row * across };
      });
      row++;
    }
  }
  return pos;
}

/** Simple force-directed layout with a fixed seed. */
function force(model: GraphModel): Record<string, Position> {
  const pos: Record<string, Position> = {};
  const nodes = model.nodes;
  const N = nodes.length;
  const seed = simpleHash(model.nodes.map((n) => n.id).join(','));
  const rand = mulberry32(seed);

  // init on a circle
  nodes.forEach((n, i) => {
    const a = (i / Math.max(1, N)) * Math.PI * 2;
    const r = 200 + rand() * 80;
    pos[n.id] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

  // Repulsion is O(N²) per step, so spend a fixed budget rather than a fixed step count.
  const iters = Math.max(20, Math.min(300, 40 + N * 4, Math.floor(12_000_000 / Math.max(1, N * N))));
  const k = 220; // ideal distance
  for (let it = 0; it < iters; it++) {
    const disp: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) disp[n.id] = { x: 0, y: 0 };

    // repulsion
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j < N; j++) {
        const a = nodes[i].id, b = nodes[j].id;
        let dx = pos[a].x - pos[b].x;
        let dy = pos[a].y - pos[b].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = (rand() - 0.5); dy = (rand() - 0.5); d2 = dx * dx + dy * dy; }
        const d = Math.sqrt(d2);
        const rep = (k * k) / d;
        const fx = (dx / d) * rep;
        const fy = (dy / d) * rep;
        disp[a].x += fx; disp[a].y += fy;
        disp[b].x -= fx; disp[b].y -= fy;
      }
    }
    // attraction along edges
    for (const e of model.edges) {
      if (!pos[e.source] || !pos[e.target]) continue;
      let dx = pos[e.source].x - pos[e.target].x;
      let dy = pos[e.source].y - pos[e.target].y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const att = (d * d) / k;
      const fx = (dx / d) * att;
      const fy = (dy / d) * att;
      disp[e.source].x -= fx; disp[e.source].y -= fy;
      disp[e.target].x += fx; disp[e.target].y += fy;
    }
    // apply with cooling
    const cool = 1 - it / iters;
    const maxStep = 30 * cool + 1;
    for (const n of nodes) {
      const d = disp[n.id];
      const len = Math.sqrt(d.x * d.x + d.y * d.y) || 1;
      const step = Math.min(len, maxStep);
      pos[n.id].x += (d.x / len) * step;
      pos[n.id].y += (d.y / len) * step;
    }
  }
  return pos;
}

function radial(model: GraphModel): Record<string, Position> {
  const { out } = buildAdjacency(model);
  // center = node with most outgoing edges (or a root)
  let center = model.nodes[0]?.id ?? '';
  let best = -1;
  const outCount = new Map<string, number>();
  for (const n of model.nodes) outCount.set(n.id, 0);
  for (const e of model.edges) outCount.set(e.source, (outCount.get(e.source) ?? 0) + 1);
  for (const n of model.nodes) {
    if ((outCount.get(n.id) ?? 0) > best) { best = outCount.get(n.id) ?? 0; center = n.id; }
  }

  const dist = new Map<string, number>();
  dist.set(center, 0);
  const queue = [center];
  while (queue.length) {
    const id = queue.shift()!;
    for (const t of out.get(id) ?? []) {
      if (!dist.has(t)) { dist.set(t, (dist.get(id) ?? 0) + 1); queue.push(t); }
    }
  }
  for (const n of model.nodes) if (!dist.has(n.id)) dist.set(n.id, (dist.get(center) ?? 0) + 1);

  const byRing = new Map<number, string[]>();
  for (const n of model.nodes) {
    const r = dist.get(n.id) ?? 1;
    const arr = byRing.get(r) ?? [];
    arr.push(n.id);
    byRing.set(r, arr);
  }

  const pos: Record<string, Position> = {};
  let radius = 0;
  for (const r of [...byRing.keys()].sort((a, b) => a - b)) {
    const ids = byRing.get(r)!;
    // Each ring is wide enough for its nodes not to overlap.
    if (r > 0) radius = Math.max(radius + 240, (ids.length * (NODE_W + 30)) / (Math.PI * 2));
    ids.forEach((id, i) => {
      const a = (i / ids.length) * Math.PI * 2;
      pos[id] = { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
    });
  }
  pos[center] = { x: 0, y: 0 };
  return pos;
}

function circular(model: GraphModel): Record<string, Position> {
  const pos: Record<string, Position> = {};
  const N = model.nodes.length;
  const R = Math.max(200, (N * (NODE_W + 20)) / (Math.PI * 2));
  model.nodes.forEach((n, i) => {
    const a = (i / Math.max(1, N)) * Math.PI * 2;
    pos[n.id] = { x: Math.cos(a) * R, y: Math.sin(a) * R };
  });
  return pos;
}

function simpleHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
