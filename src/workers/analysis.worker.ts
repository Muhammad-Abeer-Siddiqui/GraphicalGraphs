/**
 * Web Worker for analysis. Runs the heavy parse + IR + graph pipeline off the main
 * thread so the UI never freezes on large files. Communicates via postMessage with
 * a small JSON protocol (see analysisClient.ts).
 */

import { runAnalysis } from '@/analysis/orchestrator';
import type { GraphView, NodeFilterKind } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';
import type { LanguageId } from '@/types/ir';

export interface WorkerRequest {
  type: 'analyze';
  id: number;
  files: { name: string; path: string; source: string; language?: string }[];
  /** Project-level fallback hint; per-file languages take precedence. */
  language?: string;
  view: GraphView;
  filters: Record<NodeFilterKind, boolean>;
  level: AbstractionLevel;
  focusScopeId?: string | null;
}

export interface WorkerResponse {
  type: 'result';
  id: number;
  project: any;
  graph: any;
  error?: string;
  unsupported?: boolean;
  elapsed: number;
}

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (msg.type !== 'analyze') return;
  const start = performance.now();
  try {
    const out = runAnalysis(
      {
        // Per-file language metadata goes through untouched; the project-level hint
        // is only a fallback for files nothing else identifies.
        files: msg.files.map((f) => ({
          name: f.name,
          path: f.path,
          source: f.source,
          language: f.language as LanguageId | undefined,
        })),
        language: msg.language as LanguageId | undefined,
      },
      msg.view,
      msg.filters,
      msg.level,
      msg.focusScopeId,
    );
    const res: WorkerResponse = {
      type: 'result',
      id: msg.id,
      project: serializeProject(out.project),
      graph: out.graph,
      error: out.error,
      unsupported: out.unsupported,
      elapsed: performance.now() - start,
    };
    (self as any).postMessage(res);
  } catch (e) {
    const res: WorkerResponse = {
      type: 'result',
      id: msg.id,
      project: null,
      graph: { nodes: [], edges: [] },
      error: e instanceof Error ? e.message : String(e),
      elapsed: performance.now() - start,
    };
    (self as any).postMessage(res);
  }
};

/** The CodeProject uses Map for symbols; serialize to a plain structure for transfer. */
function serializeProject(p: any) {
  if (!p) return null;
  return {
    ...p,
    symbols: Array.from(p.symbols.values()),
  };
}
