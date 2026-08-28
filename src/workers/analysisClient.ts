/**
 * Main-thread client for the analysis worker. Rebuilds the CodeProject (symbols
 * back into a Map) after transfer and exposes a debounced `analyze` function plus
 * a live progress flag.
 */

import { useEffect, useRef, useCallback } from 'react';
import type { CodeProject } from '@/types/ir';
import type { GraphModel, GraphView, NodeFilterKind } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';
import { useStore } from '@/store';
import type { WorkerRequest, WorkerResponse } from './analysis.worker';

let workerSingleton: Worker | null = null;
let reqId = 0;

function getWorker(): Worker {
  if (!workerSingleton) {
    workerSingleton = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  }
  return workerSingleton;
}

function deserializeProject(raw: any): CodeProject | null {
  if (!raw) return null;
  const symbols = new Map<string, any>();
  for (const s of raw.symbols ?? []) symbols.set(s.id, s);
  return { ...raw, symbols };
}

export interface AnalyzeParams {
  files: { name: string; path: string; source: string }[];
  language?: string;
  view?: GraphView;
  filters?: Record<NodeFilterKind, boolean>;
  level?: AbstractionLevel;
  focusScopeId?: string | null;
}

/** Imperative analyze (used by buttons, file load, sample load). */
export function runAnalyze(params: AnalyzeParams): Promise<{ project: CodeProject | null; graph: GraphModel; error?: string; unsupported?: boolean }> {
  return new Promise((resolve) => {
    const worker = getWorker();
    const id = ++reqId;
    const { settings, filters } = useStore.getState();
    const req: WorkerRequest = {
      type: 'analyze',
      id,
      files: params.files,
      language: params.language,
      view: params.view ?? settings.graphView,
      filters: params.filters ?? filters,
      level: params.level ?? settings.abstraction,
      focusScopeId: params.focusScopeId ?? null,
    };

    const onMsg = (ev: MessageEvent<WorkerResponse>) => {
      if (ev.data.id !== id) return;
      worker.removeEventListener('message', onMsg);
      resolve({
        project: deserializeProject(ev.data.project),
        graph: ev.data.graph,
        error: ev.data.error,
        unsupported: ev.data.unsupported,
      });
    };
    worker.addEventListener('message', onMsg);
    worker.postMessage(req);
  });
}

/** Debounced auto-analyze hook used by the editor. */
export function useAutoAnalyze(delay = 450) {
  const timer = useRef<number | null>(null);
  const pending = useRef<AnalyzeParams | null>(null);
  const lastId = useRef(0);

  const trigger = useCallback((params: AnalyzeParams) => {
    pending.current = params;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const p = pending.current;
      if (!p) return;
      const { setParsing, setProject, setGraph, setDiagnostics } = useStore.getState();
      setParsing(true);
      const result = await runAnalyze(p);
      const myId = ++lastId.current;
      if (myId < lastId.current) return; // superseded
      if (result.project) {
        setProject(result.project);
        const diags = collectDiagnostics(result.project);
        setDiagnostics(diags);
      }
      setGraph(result.graph.nodes, result.graph.edges);
      setParsing(false);
    }, delay);
  }, [delay]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  return trigger;
}

function collectDiagnostics(p: CodeProject) {
  const out = [...p.diagnostics];
  for (const f of p.files) out.push(...f.diagnostics);
  return out;
}
