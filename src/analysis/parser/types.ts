/**
 * Parser interface + intermediate (language-neutral) parser output.
 *
 * Each language parser consumes a single source file and yields a list of
 * `RawSymbol` items (with parser-local ids) plus `RawEdge`s referencing those
 * ids. The IR builder (buildIr.ts) converts this into the canonical CodeProject
 * (assigning global ids, resolving scopes, computing complexity, etc.). This keeps
 * every parser free of project-map bookkeeping and keeps the canonical IR in one place.
 */

import type {
  ConditionInfo,
  Diagnostic,
  EdgeKind,
  Confidence,
  LoopInfo,
  SourceRange,
  SymbolKind,
} from '@/types/ir';

export interface RawSymbol {
  /** Parser-local id, unique within this file (e.g. "s0", "s1"). */
  id: string;
  kind: SymbolKind;
  name: string;
  range: SourceRange;
  parentId: string | null;
  params?: string[];
  loop?: LoopInfo;
  condition?: ConditionInfo;
  isExternal?: boolean;
  importTarget?: string;
  metadata?: Record<string, unknown>;
}

export interface RawEdge {
  /** Local id, or null for the file root. */
  source: string | null;
  target: string;
  kind: EdgeKind;
  label?: string;
  confidence?: Confidence;
  reason?: string;
}

export interface ParserResult {
  symbols: RawSymbol[];
  edges: RawEdge[];
  diagnostics: Diagnostic[];
}

export interface SourceParser {
  /** The language this parser handles. */
  language: string;
  /** Parse one file's source. Must never throw for malformed code — return diagnostics. */
  parse(source: string, filePath: string): ParserResult;
}
