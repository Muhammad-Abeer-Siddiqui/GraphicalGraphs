/**
 * Application controller hook.
 *
 * Responsibilities:
 *  - load samples / pasted code / files into the store and kick off analysis
 *  - rebuild the *graph* (cheap) on the main thread whenever view/filter/level/focus
 *    settings change, without re-parsing (buildGraph is pure)
 *  - re-run the heavy parse+IR+graph pipeline in the worker when the source changes
 *  - build execution traces for the execution-mode animation
 *
 * This keeps the heavy parsing off the UI thread while keeping interactive view
 * switches instant.
 */

import { useCallback, useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { runAnalyze, useAutoAnalyze } from '@/workers/analysisClient';
import { buildGraph } from '@/graph/graphBuilder';
import { buildTrace } from '@/analysis/execution';
import { SAMPLES, type SampleProject } from '@/samples';
import type { CodeProject } from '@/types/ir';
import { detectLanguageFromPath, detectLanguageFromContent } from '@/analysis/language/detect';

export function useAppController() {
  const project = useStore((s) => s.project);
  const settings = useStore((s) => s.settings);
  const filters = useStore((s) => s.filters);
  const focusScopeId = useStore((s) => s.focusScopeId);
  const selectedNodeId = useStore((s) => s.selectedNodeId);

  const setProject = useStore((s) => s.setProject);
  const setGraph = useStore((s) => s.setGraph);
  const setCode = useStore((s) => s.setCode);
  const setLanguage = useStore((s) => s.setLanguage);
  const setActiveFileName = useStore((s) => s.setActiveFileName);
  const setFiles = useStore((s) => s.setFiles);
  const setParsing = useStore((s) => s.setParsing);
  const setDiagnostics = useStore((s) => s.setDiagnostics);
  const setExecutionTrace = useStore((s) => s.setExecutionTrace);
  const setExecutionStepIndex = useStore((s) => s.setExecutionStepIndex);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);

  const autoAnalyze = useAutoAnalyze(450);
  const filesRef = useRef<{ name: string; path: string; source: string; language: string }[]>([]);

  /** Rebuild graph from the existing project (no re-parse) when view settings change. */
  const rebuildGraph = useCallback(() => {
    const p = useStore.getState().project;
    if (!p) return;
    const { settings: st, filters: fl } = useStore.getState();
    const model = buildGraph(p, {
      view: st.graphView,
      filters: fl,
      level: st.abstraction,
      focusScopeId: useStore.getState().focusScopeId,
    });
    setGraph(model.nodes, model.edges);
  }, [setGraph]);

  // Rebuild graph on view/filter/level/focus changes.
  useEffect(() => {
    rebuildGraph();
  }, [settings.graphView, settings.abstraction, filters, focusScopeId, rebuildGraph]);

  /** Run full analysis (parse + IR + graph) for a set of files. */
  const analyze = useCallback(async (files: { name: string; path: string; source: string }[]) => {
    if (!files.length) return;
    const lang = detectLanguageFromPath(files[0].path);
    setParsing(true);
    const result = await runAnalyze({
      files,
      language: lang,
      view: useStore.getState().settings.graphView,
      filters: useStore.getState().filters,
      level: useStore.getState().settings.abstraction,
      focusScopeId: useStore.getState().focusScopeId,
    });
    if (result.project) {
      setProject(result.project);
      const diags = [...result.project.diagnostics];
      for (const f of result.project.files) diags.push(...f.diagnostics);
      setDiagnostics(diags);
    }
    setGraph(result.graph.nodes, result.graph.edges);
    setParsing(false);
    filesRef.current = files.map((f) => ({ ...f, language: detectLanguageFromPath(f.path) }));
    return result;
  }, [setProject, setGraph, setParsing, setDiagnostics]);

  /** Load a built-in sample. */
  const loadSample = useCallback((sample: SampleProject) => {
    setFiles([{ name: sample.fileName, path: sample.fileName, source: sample.code, language: sample.language }]);
    setCode(sample.code);
    setLanguage(sample.language);
    setActiveFileName(sample.fileName);
    setSelectedNodeId(null);
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
    analyze([{ name: sample.fileName, path: sample.fileName, source: sample.code }]);
  }, [analyze, setFiles, setCode, setLanguage, setActiveFileName, setSelectedNodeId, setExecutionTrace, setExecutionStepIndex]);

  /** Load user-pasted code. */
  const loadCode = useCallback((code: string, language: string, fileName = 'main.js') => {
    setFiles([{ name: fileName, path: fileName, source: code, language }]);
    setCode(code);
    setLanguage(language);
    setActiveFileName(fileName);
    setSelectedNodeId(null);
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
    analyze([{ name: fileName, path: fileName, source: code }]);
  }, [analyze, setFiles, setCode, setLanguage, setActiveFileName, setSelectedNodeId, setExecutionTrace, setExecutionStepIndex]);

  /** Start a truly blank editor — no sample, no graph. */
  const startBlank = useCallback(() => {
    useStore.getState().reset();
  }, []);

  /** Called by the editor when the user types — debounced re-parse of the whole project. */
  const onCodeChange = useCallback((code: string) => {
    setCode(code);
    const active = useStore.getState().activeFileName || 'main.js';
    const currentFiles = useStore.getState().files;
    const lang = detectLanguageFromPath(active);

    // If the active file isn't in the project yet (e.g. starting from a blank
    // editor), create it so the analysis actually has source to parse. When the
    // filename gives no usable language hint, sniff the content instead — this is
    // what makes pasted Python/JSON parse correctly instead of as JavaScript.
    let allFiles;
    let analysisLang: string;
    if (currentFiles.some((f) => f.path === active)) {
      allFiles = currentFiles.map((f) =>
        f.path === active ? { ...f, source: code } : f,
      );
      analysisLang = lang !== 'unknown' ? lang : detectLanguageFromContent(code);
    } else {
      const detected = lang !== 'unknown' ? lang : detectLanguageFromContent(code);
      const effective = detected === 'unknown' ? 'javascript' : detected;
      allFiles = [...currentFiles, { name: active, path: active, source: code, language: effective }];
      setLanguage(effective);
      analysisLang = effective;
    }

    useStore.setState({ files: allFiles, activeFileName: active });
    autoAnalyze({
      files: allFiles.map(({ name, path, source }) => ({ name, path, source })),
      language: analysisLang,
    });
  }, [autoAnalyze, setCode]);

  /** Switch the active file without re-running analysis (content is already in store). */
  const switchFile = useCallback((name: string) => {
    const f = useStore.getState().files.find((x) => x.name === name);
    if (!f) return;
    setActiveFileName(name);
    setLanguage(f.language);
    setCode(f.source);
    setSelectedNodeId(null);
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
  }, [setActiveFileName, setLanguage, setCode, setSelectedNodeId, setExecutionTrace, setExecutionStepIndex]);

  /** Add one or more files and re-analyze the whole project. */
  const addFiles = useCallback((incoming: { name: string; source: string }[]) => {
    const existing = useStore.getState().files;
    const merged = [...existing];
    for (const inc of incoming) {
      const lang = detectLanguageFromPath(inc.name);
      const idx = merged.findIndex((m) => m.path === inc.name);
      const entry = { name: inc.name, path: inc.name, source: inc.source, language: lang };
      if (idx >= 0) merged[idx] = entry;
      else merged.push(entry);
    }
    setFiles(merged);
    const last = merged[merged.length - 1];
    setActiveFileName(last.name);
    setLanguage(last.language);
    setCode(last.source);
    setSelectedNodeId(null);
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
    analyze(merged.map(({ name, path, source }) => ({ name, path, source })));
  }, [analyze, setFiles, setActiveFileName, setLanguage, setCode, setSelectedNodeId, setExecutionTrace, setExecutionStepIndex]);

  /** Remove a file by path and re-analyze the remaining project. */
  const removeFile = useCallback((path: string) => {
    const remaining = useStore.getState().files.filter((f) => f.path !== path);
    setFiles(remaining);
    if (useStore.getState().activeFileName === path) {
      const next = remaining[0];
      if (next) {
        setActiveFileName(next.name);
        setLanguage(next.language);
        setCode(next.source);
      } else {
        setActiveFileName('');
        setCode('');
      }
    }
    setSelectedNodeId(null);
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
    if (remaining.length) {
      analyze(remaining.map(({ name, path, source }) => ({ name, path, source })));
    } else {
      useStore.getState().reset();
    }
  }, [analyze, setFiles, setActiveFileName, setLanguage, setCode, setSelectedNodeId, setExecutionTrace, setExecutionStepIndex]);

  /** Build a fresh execution trace for the given function (or selected node). */
  const runExecution = useCallback((functionId?: string) => {
    const p: CodeProject | null = useStore.getState().project;
    const id = functionId ?? useStore.getState().selectedNodeId ?? undefined;
    if (!p || !id) return;
    const trace = buildTrace(p, id);
    setExecutionTrace(trace);
    setExecutionStepIndex(trace.steps.length ? 0 : -1);
  }, [setExecutionTrace, setExecutionStepIndex]);

  /** Clear execution trace. */
  const stopExecution = useCallback(() => {
    setExecutionTrace(null);
    setExecutionStepIndex(-1);
  }, [setExecutionTrace, setExecutionStepIndex]);

  return {
    analyze,
    loadSample,
    loadCode,
    startBlank,
    onCodeChange,
    rebuildGraph,
    runExecution,
    stopExecution,
    switchFile,
    addFiles,
    removeFile,
    samples: SAMPLES,
  };
}
