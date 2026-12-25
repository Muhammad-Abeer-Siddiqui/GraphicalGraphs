/**
 * Main-thread client for the analysis worker.
 *
 * Every analysis goes through `requestAnalysis`, which is latest-wins: starting a new
 * one (typing, loading a sample, adding a file) cancels whatever was pending, so an old
 * result can never overwrite a newer project.
 */

import type { CodeProject } from '@/types/ir';
import type { GraphModel } from '@/types/graph';
import { buildGraph } from '@/graph/graphBuilder';
import { useStore } from '@/store';
import type { WorkerRequest, WorkerResponse } from './analysis.worker';

/** Give up on a file that takes longer than this, and start a fresh worker. */
const TIMEOUT_MS = 20_000;

export interface AnalyzeFile {
  name: string;
  path: string;
  source: string;
  /** Per-file language metadata, so mixed projects stay mixed. */
  language?: string;
}

interface AnalysisResult {
  project: CodeProject | null;
  graph: GraphModel;
  error?: string;
}

let worker: Worker | null = null;
let sequence = 0;
let debounceTimer: number | undefined;
let cancelRunning: (() => void) | null = null;

function getWorker(): Worker {
  worker ??= new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

function discardWorker(): void {
  worker?.terminate();
  worker = null;
}

/** Run one request. Resolves to null when a newer request replaced it. */
function runInWorker(id: number, files: AnalyzeFile[]): Promise<AnalysisResult | null> {
  cancelRunning?.();
  return new Promise((resolve) => {
    const target = getWorker();
    const finish = (result: AnalysisResult | null) => {
      window.clearTimeout(timeout);
      target.removeEventListener('message', onMessage);
      target.removeEventListener('error', onError);
      cancelRunning = null;
      resolve(result);
    };
    const fail = (error: string) => {
      discardWorker();
      finish({ project: null, graph: { nodes: [], edges: [] }, error });
    };
    const onMessage = (ev: MessageEvent<WorkerResponse>) => {
      if (ev.data.id !== id) return;
      const { project, graph, error } = ev.data;
      finish({
        project: project
          ? { ...project, symbols: new Map(project.symbols.map((s: { id: string }) => [s.id, s])) }
          : null,
        graph,
        error,
      });
    };
    const onError = (ev: ErrorEvent) => fail(ev.message || 'The analyzer stopped unexpectedly.');
    const timeout = window.setTimeout(
      () => fail('Analysis took too long and was stopped. Try a smaller file.'),
      TIMEOUT_MS,
    );
    cancelRunning = () => finish(null);
    target.addEventListener('message', onMessage);
    target.addEventListener('error', onError);

    const { settings, filters, focusScopeId } = useStore.getState();
    const request: WorkerRequest = {
      type: 'analyze',
      id,
      files,
      view: settings.graphView,
      filters,
      level: settings.abstraction,
      focusScopeId,
    };
    target.postMessage(request);
  });
}

/**
 * While someone is mid-edit the code is often briefly unparsable. If a file that had a
 * graph now yields nothing but a syntax error, keep showing the last good graph.
 */
function isBrokenEdit(next: CodeProject, previous: CodeProject | null): boolean {
  if (!previous) return false;
  return next.files.some(
    (f) =>
      f.source.trim() !== '' &&
      f.symbols.length <= 1 &&
      f.diagnostics.some((d) => d.level === 'error') &&
      (previous.files.find((p) => p.path === f.path)?.symbols.length ?? 0) > 1,
  );
}

export interface RequestOptions {
  /** Wait this long for further edits first. */
  delay?: number;
  /** The request comes from typing, so tolerate a temporary syntax error. */
  editing?: boolean;
}

/** Analyze `files` and put the result in the store. */
export function requestAnalysis(files: AnalyzeFile[], { delay = 0, editing = false }: RequestOptions = {}): void {
  cancelAnalysis();
  const id = sequence;
  const run = async () => {
    const store = useStore.getState();
    store.setParsing(true);
    const requested = { settings: store.settings, filters: store.filters, focusScopeId: store.focusScopeId };
    const result = await runInWorker(id, files);
    if (!result || id !== sequence) return;

    const state = useStore.getState();
    state.setParsing(false);
    const { project } = result;
    if (!project) {
      state.setDiagnostics([{ level: 'error', message: result.error ?? 'Analysis failed.' }]);
      return;
    }
    state.setDiagnostics([...project.diagnostics, ...project.files.flatMap((f) => f.diagnostics)]);
    if (editing && isBrokenEdit(project, state.project)) return;

    state.setProject(project);
    const { settings, filters, focusScopeId } = useStore.getState();
    const unchanged =
      requested.settings.graphView === settings.graphView &&
      requested.settings.abstraction === settings.abstraction &&
      requested.filters === filters &&
      requested.focusScopeId === focusScopeId;
    // The view may have been switched while the worker was busy.
    const graph = unchanged
      ? result.graph
      : buildGraph(project, { view: settings.graphView, filters, level: settings.abstraction, focusScopeId });
    state.setGraph(graph.nodes, graph.edges);
  };
  if (delay) debounceTimer = window.setTimeout(run, delay);
  else void run();
}

/** Drop any pending or running analysis. */
export function cancelAnalysis(): void {
  sequence++;
  window.clearTimeout(debounceTimer);
  cancelRunning?.();
  useStore.getState().setParsing(false);
}
