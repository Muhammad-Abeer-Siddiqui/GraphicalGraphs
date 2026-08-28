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

/** Longest-path layering (Sugiyama-lite). */
function hierarchical(model: GraphModel, dir: 'lr' | 'tb'): Record<string, Position> {
  const { out, inDeg } = buildAdjacency(model);
  const pos: Record<string, Position> = {};
  const layer = new Map<string, number>();

  // longest-path layer assignment via Kahn topological-ish order
  const indegCopy = new Map(inDeg);
  const queue: string[] = [];
  for (const n of model.nodes) {
    if ((indegCopy.get(n.id) ?? 0) === 0) {
      layer.set(n.id, 0);
      queue.push(n.id);
    }
  }
  const order: string[] = [];
  let guard = 0;
  while (queue.length && guard++ < model.nodes.length * 4) {
    const id = queue.shift()!;
    order.push(id);
    for (const t of out.get(id) ?? []) {
      const L = Math.max(layer.get(id) ?? 0, (layer.get(t) ?? 0));
      layer.set(t, L + 1);
      indegCopy.set(t, (indegCopy.get(t) ?? 1) - 1);
      if ((indegCopy.get(t) ?? 0) <= 0) queue.push(t);
    }
  }
  // Any nodes not reached (cycles) start at layer 0
  for (const n of model.nodes) {
    if (!layer.has(n.id)) layer.set(n.id, 0);
  }

  // group by layer
  const layers = new Map<number, string[]>();
  for (const n of model.nodes) {
    const L = layer.get(n.id) ?? 0;
    const arr = layers.get(L) ?? [];
    arr.push(n.id);
    layers.set(L, arr);
  }

  const xGap = dir === 'lr' ? 280 : NODE_W + 70;
  const yGap = dir === 'tb' ? 130 : NODE_H + 50;

  for (const [L, ids] of layers) {
    ids.sort();
    ids.forEach((id, i) => {
      if (dir === 'lr') {
        pos[id] = { x: L * xGap, y: i * yGap - (ids.length * yGap) / 2 };
      } else {
        pos[id] = { x: i * xGap - (ids.length * xGap) / 2, y: L * yGap };
      }
    });
  }
  return pos;
}

/** Simple force-directed layout with a fixed seed. */
function force(model: GraphModel): Record<string, Position> {
  const { out } = buildAdjacency(model);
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

  const iters = Math.min(300, 40 + N * 4);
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
  const { out, inDeg } = buildAdjacency(model);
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
  for (const [r, ids] of byRing) {
    const radius = r * 240;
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
  const R = Math.max(200, N * 26);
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
