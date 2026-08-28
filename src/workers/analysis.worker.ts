/**
 * Web Worker for analysis. Runs the heavy parse + IR + graph pipeline off the main
 * thread so the UI never freezes on large files. Communicates via postMessage with
 * a small JSON protocol (see analysisClient.ts).
 */

import { runAnalysis, type AnalyzeInput } from '@/analysis/orchestrator';
import type { GraphView, NodeFilterKind } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';

export interface WorkerRequest {
  type: 'analyze';
  id: number;
  files: { name: string; path: string; source: string }[];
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
      { files: msg.files, language: msg.language as any },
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
