/**
 * Application controller hook.
 *
 * Responsibilities:
 *  - load samples / pasted code / files into the store and kick off analysis
 *  - rebuild the *graph* (cheap) on the main thread whenever view/filter/level/focus
 *    settings change, without re-parsing (buildGraph is pure)
 *  - re-run the heavy parse+IR+graph pipeline in the worker when the source changes
 *  - build execution traces for the execution-mode animation
 */

import { useCallback, useEffect } from 'react';
import { useStore } from '@/store';
import { cancelAnalysis, requestAnalysis } from '@/workers/analysisClient';
import { buildGraph } from '@/graph/graphBuilder';
import { buildTrace } from '@/analysis/execution';
import { listFunctions } from '@/analysis/controlFlow';
import type { SampleProject } from '@/samples';
import type { CodeProject, LanguageId } from '@/types/ir';
import {
  detectLanguageConfidently,
  detectLanguageFromContent,
  detectLanguageFromPath,
  isLanguageSupported,
} from '@/analysis/language/detect';
import { extensionsFor } from '@/analysis/language/registry';

type SourceFile = { name: string; path: string; source: string; language: string };

/** Replace the project's files, make one of them active, and analyze from scratch. */
function openFiles(files: SourceFile[], active: SourceFile): void {
  useStore.setState({
    files,
    code: active.source,
    language: active.language,
    activeFileName: active.name,
    selectedNodeId: null,
    selectedEdgeId: null,
    focusScopeId: null,
    executionTrace: null,
    executionFunctionId: null,
    executionStepIndex: -1,
    executionRunning: false,
  });
  requestAnalysis(files);
}

/** A file's language by its name, or by its content when the name says nothing. */
function languageOf(name: string, source: string): LanguageId {
  const byPath = detectLanguageFromPath(name);
  return byPath !== 'unknown' ? byPath : detectLanguageFromContent(source);
}

/** The function a symbol belongs to: itself, or the nearest one around it. */
function enclosingFunction(project: CodeProject, id: string | null): string | null {
  let sym = id ? project.symbols.get(id) : undefined;
  while (sym && sym.kind !== 'function' && sym.kind !== 'method') {
    sym = sym.parentId ? project.symbols.get(sym.parentId) : undefined;
  }
  return sym?.id ?? null;
}

export function useAppController() {
  const graphView = useStore((s) => s.settings.graphView);
  const abstraction = useStore((s) => s.settings.abstraction);
  const filters = useStore((s) => s.filters);
  const focusScopeId = useStore((s) => s.focusScopeId);

  // Rebuild the graph from the existing project (no re-parse) when the view changes.
  useEffect(() => {
    const { project, setGraph } = useStore.getState();
    if (!project) return;
    const model = buildGraph(project, { view: graphView, filters, level: abstraction, focusScopeId });
    setGraph(model.nodes, model.edges);
  }, [graphView, abstraction, filters, focusScopeId]);

  /** Load a built-in sample. */
  const loadSample = useCallback((sample: SampleProject) => {
    const file = { name: sample.fileName, path: sample.fileName, source: sample.code, language: sample.language };
    openFiles([file], file);
  }, []);

  /** Start a truly blank editor — no sample, no graph. */
  const startBlank = useCallback(() => {
    cancelAnalysis();
    useStore.getState().reset();
  }, []);

  /** Called by the editor when the user types — debounced re-parse of the whole project. */
  const onCodeChange = useCallback((code: string) => {
    const { activeFileName, files } = useStore.getState();
    const previous = activeFileName || 'main.js';
    const existing = files.find((f) => f.path === previous);
    let active = previous;
    // The blank editor is called main.js only for want of a better name, so code that is
    // plainly in another language renames it. Code that was so before this change and is
    // still called main.js was given that name by the user, who then has the last word.
    if (files.length <= 1 && active === 'main.js') {
      const plain = detectLanguageConfidently(code);
      if (plain && plain !== detectLanguageConfidently(existing?.source ?? '')) active = `main${extensionsFor(plain)[0]}`;
    }
    // When the filename gives no usable language hint, sniff the content instead — this
    // is what makes pasted Python/JSON parse correctly instead of as JavaScript.
    //
    // Only the *active* file's language is recomputed; every other file keeps the
    // language it was loaded with, so a mixed-language project survives editing.
    const detected = languageOf(active, code);
    const language = detected !== 'unknown' ? detected : existing?.language ?? 'javascript';
    const file = { name: active, path: active, source: code, language };
    const next = existing ? files.map((f) => (f === existing ? { ...file, name: active === previous ? f.name : active } : f)) : [...files, file];

    useStore.setState({ code, language, files: next, activeFileName: active });
    // A trace describes the code as it was; do not animate it over different code.
    useStore.getState().setExecutionTrace(null);
    requestAnalysis(next, { delay: 450, editing: true });
  }, []);

  /** Switch the active file without re-running analysis (content is already in store). */
  const switchFile = useCallback((name: string) => {
    const f = useStore.getState().files.find((x) => x.name === name);
    if (!f) return;
    useStore.setState({ activeFileName: name, language: f.language, code: f.source, selectedNodeId: null });
    useStore.getState().setExecutionTrace(null);
  }, []);

  /** Add one or more files and re-analyze the whole project. */
  const addFiles = useCallback((incoming: { name: string; source: string; language?: string }[]) => {
    if (!incoming.length) return;
    const merged = [...useStore.getState().files];
    let last: SourceFile | null = null;
    for (const inc of incoming) {
      // Explicit metadata (e.g. carried by a share link) is kept only when it names
      // a language we can analyze; otherwise fall back to the file name.
      const explicit = inc.language && isLanguageSupported(inc.language) ? inc.language : undefined;
      last = { name: inc.name, path: inc.name, source: inc.source, language: explicit ?? languageOf(inc.name, inc.source) };
      const idx = merged.findIndex((m) => m.path === inc.name);
      if (idx >= 0) merged[idx] = last;
      else merged.push(last);
    }
    openFiles(merged, last!);
  }, []);

  /** Remove a file by path and re-analyze the remaining project. */
  const removeFile = useCallback((path: string) => {
    const { files, activeFileName } = useStore.getState();
    const remaining = files.filter((f) => f.path !== path);
    if (!remaining.length) return startBlank();
    openFiles(remaining, remaining.find((f) => f.path === activeFileName) ?? remaining[0]);
  }, [startBlank]);

  /**
   * Run (or resume) the execution animation.
   *
   * Runs the selected symbol's function. With nothing relevant selected it continues
   * the current trace, or starts with the first function in the project.
   */
  const runExecution = useCallback(() => {
    const s = useStore.getState();
    if (!s.project) return;
    const current = s.executionTrace ? s.executionFunctionId : null;
    const target = enclosingFunction(s.project, s.selectedNodeId) ?? current ?? listFunctions(s.project)[0]?.id;
    if (!target) {
      s.showNotice('There is no function to run in this code.');
      return;
    }
    if (target !== current) {
      s.setExecutionTrace(buildTrace(s.project, target), target);
      s.setExecutionStepIndex(0);
    } else if (s.executionStepIndex < 0 || s.executionStepIndex >= s.executionTrace!.steps.length - 1) {
      // A finished trace rests on its last step; replay it from the top.
      s.setExecutionStepIndex(0);
    }
    s.setExecutionRunning(true);
  }, []);

  return { loadSample, startBlank, onCodeChange, runExecution, switchFile, addFiles, removeFile };
}
