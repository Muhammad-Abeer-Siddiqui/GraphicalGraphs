/**
 * Maps a CodeSymbol to a GraphNodeData and assigns it a category used for both
 * coloring and the user-facing filters. Categories are coarser than SymbolKind so
 * the filter panel stays readable (function/class/variable/loop/condition/call/
 * data-flow/import/return/error/dependency/external).
 */

import type { CodeSymbol, CodeEdge, SymbolKind } from '@/types/ir';
import type { GraphNodeData, NodeFilterKind, GraphEdgeData } from '@/types/graph';

export function categoryOf(sym: CodeSymbol): NodeFilterKind {
  switch (sym.kind) {
    case 'function':
    case 'method':
      return 'function';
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
    case 'loop':
      return 'loop';
    case 'condition':
      return 'condition';
    case 'import':
      return sym.isExternal ? 'external' : 'import';
    case 'return':
      return 'return';
    case 'throw':
    case 'try':
      return 'error';
    case 'concurrency':
    case 'external_api':
      return 'external';
    case 'expression':
      return 'call';
    case 'file':
      return 'dependency';
    default:
      return 'function';
  }
}

export function nodeFromSymbol(sym: CodeSymbol, childCount: number): GraphNodeData {
  return {
    id: sym.id,
    kind: sym.kind,
    label: sym.name,
    file: sym.file,
    category: categoryOf(sym),
    lineStart: sym.range.lineStart,
    lineEnd: sym.range.lineEnd,
    rating: sym.complexity?.rating,
    recursive: sym.isRecursive,
    confidence: sym.metadata?.confidence as GraphNodeData['confidence'],
    sublabel: sym.kind === 'function' || sym.kind === 'method'
      ? sym.params?.length ? `(${sym.params.join(', ')})` : '()'
      // Registers are set over and over, so say to what.
      : sym.metadata.instruction ? `= ${String(sym.metadata.value)}` : undefined,
    tag: sym.metadata.tag as string | undefined,
    parentId: sym.parentId,
    childCount,
    sourceSymbolId: sym.id,
  };
}

export function edgeFromCodeEdge(e: CodeEdge): GraphEdgeData {
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    kind: e.kind,
    label: e.label,
    confidence: e.confidence,
    direction: e.direction,
    reason: e.reason,
    sourceEdgeId: e.id,
  };
}

/** Which filter hides an edge, for relationships that are not drawn as nodes. */
export function edgeCategory(kind: GraphEdgeData['kind']): NodeFilterKind | null {
  switch (kind) {
    case 'call':
    case 'recursion':
    case 'unknown':
      return 'call';
    case 'data-flow':
      return 'data-flow';
    case 'imports':
    case 'depends-on':
      return 'dependency';
    default:
      return null;
  }
}

/** Decide if an edge should appear in a given graph view. */
export function edgeVisibleInView(e: GraphEdgeData, view: import('@/types/graph').GraphView): boolean {
  switch (view) {
    case 'call-graph':
      return ['call', 'recursion', 'unknown'].includes(e.kind);
    case 'control-flow':
      return ['control-flow', 'true-branch', 'false-branch', 'loop-body', 'loop-back', 'returns'].includes(e.kind) || e.kind === 'data-flow';
    case 'data-flow':
      return e.kind === 'data-flow';
    case 'dependency':
      return ['imports', 'depends-on', 'inherits', 'implements', 'instance-of'].includes(e.kind);
    case 'symbol':
      return ['contains', 'call'].includes(e.kind);
    case 'all':
    default:
      return true;
  }
}
