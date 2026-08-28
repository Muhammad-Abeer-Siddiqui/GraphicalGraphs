/**
 * Visualization model — the shape produced by the graph builder and consumed by
 * the 2D (React Flow) and 3D (Three.js) renderers. This is intentionally
 * renderer-agnostic: a position is just {x,y} and renderers decide how to use it.
 */

import type { EdgeKind, SymbolKind } from './ir';

export type ViewMode = '2d' | '3d';

export type GraphLayout =
  | 'hierarchical'
  | 'force'
  | 'radial'
  | 'circular'
  | 'left-right'
  | 'top-bottom';

export type GraphView =
  | 'call-graph'
  | 'control-flow'
  | 'data-flow'
  | 'dependency'
  | 'symbol'
  | 'all';

/** The set of node categories the user can filter on. */
export type NodeFilterKind =
  | 'function'
  | 'class'
  | 'variable'
  | 'loop'
  | 'condition'
  | 'call'
  | 'data-flow'
  | 'import'
  | 'return'
  | 'error'
  | 'dependency'
  | 'external';

export interface GraphNodeData {
  id: string;
  kind: SymbolKind;
  label: string;
  file: string;
  /** Short category for filter + color. */
  category: NodeFilterKind;
  lineStart: number;
  lineEnd: number;
  /** Complexity rating for emphasis. */
  rating?: 'low' | 'moderate' | 'high' | 'severe';
  recursive?: boolean;
  confidence?: 'high' | 'medium' | 'low' | 'unknown';
  /** Optional secondary text (e.g. signature). */
  sublabel?: string;
  /** Parent symbol id, if nested. */
  parentId?: string | null;
  /** Number of children (for grouping badges). */
  childCount?: number;
  /** Whether this node is part of the active execution path. */
  sourceSymbolId: string;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  label?: string;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
  direction: 'forward' | 'back' | 'both';
  reason?: string;
  sourceEdgeId: string;
}

export interface GraphModel {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
}

/** A single step in the simulated execution trace. */
export interface ExecutionStep {
  index: number;
  nodeId: string; // graph node id that is "active"
  edgeId?: string; // edge traversed to reach it
  label: string;
  description: string;
}

export interface ExecutionTrace {
  steps: ExecutionStep[];
}
