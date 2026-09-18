/**
 * Graph builder — turns a CodeProject into a GraphModel (nodes + edges) for the
 * active GraphView, applying the type filters. This is the bridge between the
 * analysis layer and the renderers. Filters operate on node categories; the
 * selected view selects which edges are visible.
 *
 * Abstraction levels (L1..L4) modulate how many nodes are shown:
 *   L1 architecture: files, classes, major functions only
 *   L2 functions:    functions + calls + major ops
 *   L3 control flow: every branch/loop/return/call
 *   L4 detailed:     variables, assignments, expressions, references
 */

import type { CodeProject, CodeSymbol } from '@/types/ir';
import type { GraphModel, GraphView, NodeFilterKind, GraphNodeData } from '@/types/graph';
import { nodeFromSymbol, edgeFromCodeEdge, edgeVisibleInView } from '../nodeTypes';

export type AbstractionLevel = 1 | 2 | 3 | 4;

export interface BuildGraphOptions {
  view: GraphView;
  filters: Record<NodeFilterKind, boolean>;
  level: AbstractionLevel;
  focusScopeId?: string | null;
  includeContainsEdges?: boolean;
}

export function buildGraph(project: CodeProject, opts: BuildGraphOptions): GraphModel {
  const { view, filters, level, focusScopeId, includeContainsEdges = false } = opts;

  const visibleKinds = new Set<NodeFilterKind>(
    (Object.keys(filters) as NodeFilterKind[]).filter((k) => filters[k]),
  );

  const allowed = (sym: CodeSymbol): boolean => {
    const cat = nodeCategory(sym);
    if (!visibleKinds.has(cat)) return false;
    if (!passesLevel(sym, level, project)) return false;
    return true;
  };

  let symbols: CodeSymbol[];
  if (focusScopeId) {
    const root = project.symbols.get(focusScopeId);
    if (root) {
      const sub = collectSubtreeIds(project, focusScopeId);
      symbols = [...project.symbols.values()].filter((s) => sub.has(s.id) || s.id === focusScopeId);
    } else {
      symbols = [...project.symbols.values()];
    }
  } else {
    symbols = [...project.symbols.values()];
  }

  const included = symbols.filter(allowed);
  const nodeMap = new Map<string, GraphNodeData>();
  for (const sym of included) {
    nodeMap.set(sym.id, nodeFromSymbol(sym, sym.childrenIds.length));
  }

  const nodes = [...nodeMap.values()];

  const edges = project.edges
    .filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target))
    .filter((e) => {
      // `contains` edges are the structural backbone (file→function→body,
      // class→method, loop→body). They are shown whenever the view's purpose is
      // structural (`all`, `symbol`) or the caller opts in, and are otherwise
      // hidden so dedicated views (call-graph, control-flow, …) stay focused.
      if (e.kind === 'contains') {
        return includeContainsEdges || view === 'all' || view === 'symbol';
      }
      return edgeVisibleInView(edgeFromCodeEdge(e), view) || view === 'all';
    })
    .map(edgeFromCodeEdge);

  return { nodes, edges };
}

export function nodeCategory(sym: CodeSymbol): NodeFilterKind {
  switch (sym.kind) {
    case 'function': case 'method': return 'function';
    case 'class':
    case 'interface':
    case 'struct':
    case 'enum':
    case 'type':
    case 'object':
    case 'module':
      return 'class';
    case 'variable':
    case 'parameter':
    case 'pointer':
    case 'reference':
    case 'borrow':
      return 'variable';
    case 'loop': return 'loop';
    case 'condition': return 'condition';
    case 'import': return sym.isExternal ? 'external' : 'import';
    case 'return': return 'return';
    case 'throw': case 'try': return 'error';
    case 'concurrency':
    case 'external_api':
      return 'external';
    default: return 'function';
  }
}

function passesLevel(sym: CodeSymbol, level: AbstractionLevel, project: CodeProject): boolean {
  switch (level) {
    case 1:
      if (
        sym.kind === 'file' ||
        sym.kind === 'class' ||
        sym.kind === 'interface' ||
        sym.kind === 'struct' ||
        sym.kind === 'enum' ||
        sym.kind === 'type' ||
        sym.kind === 'object' ||
        sym.kind === 'module'
      ) {
        return true;
      }
      if (sym.kind === 'function' || sym.kind === 'method' || sym.kind === 'concurrency') {
        const parent = sym.parentId ? project.symbols.get(sym.parentId) : null;
        return !parent || parent.kind === 'file' || parent.kind === 'class';
      }
      return false;
    case 2:
      return (
        sym.kind !== 'variable' &&
        sym.kind !== 'parameter' &&
        sym.kind !== 'pointer' &&
        sym.kind !== 'reference' &&
        sym.kind !== 'borrow' &&
        sym.kind !== 'expression'
      );
    case 3:
      return sym.kind !== 'expression';
    case 4:
    default:
      return true;
  }
}

function collectSubtreeIds(project: CodeProject, rootId: string): Set<string> {
  const out = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    const s = project.symbols.get(id);
    if (!s) continue;
    for (const c of s.childrenIds) {
      if (!out.has(c)) {
        out.add(c);
        stack.push(c);
      }
    }
  }
  return out;
}

export const DEFAULT_FILTERS: Record<NodeFilterKind, boolean> = {
  function: true,
  class: true,
  variable: true,
  loop: true,
  condition: true,
  call: true,
  'data-flow': true,
  import: true,
  return: true,
  error: true,
  dependency: true,
  external: true,
};
