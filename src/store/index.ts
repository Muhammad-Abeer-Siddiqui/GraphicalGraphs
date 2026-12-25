/**
 * Zustand store — single global state for CodeMind 3D.
 */

import { create } from 'zustand';
import type { AppSettings } from './settings';
import { DEFAULT_FILTERS_STATE } from './settings';
import { loadSettings, saveSettings } from './persist';
import type { CodeProject } from '@/types/ir';
import type { CodeSymbol, Diagnostic } from '@/types/ir';
import type { GraphNodeData, GraphEdgeData, NodeFilterKind, ExecutionTrace } from '@/types/graph';
import type { GraphLayout, GraphView, ViewMode } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';

interface AppState {
  /* ---- project / code ---- */
  project: CodeProject | null;
  graphNodes: GraphNodeData[];
  graphEdges: GraphEdgeData[];
  executionTrace: ExecutionTrace | null;
  /** The function `executionTrace` was built for. */
  executionFunctionId: string | null;
  executionStepIndex: number;
  executionRunning: boolean;
  parsing: boolean;
  diagnostics: Diagnostic[];
  /** Short message shown to the user for a few seconds. */
  notice: string | null;

  /* ---- selected / focus ---- */
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  selectedEdgeId: string | null;
  focusScopeId: string | null;
  searchQuery: string;
  searchResults: string[];

  /* ---- settings ---- */
  settings: AppSettings;
  filters: Record<NodeFilterKind, boolean>;

  /* ---- editor ---- */
  code: string;
  language: string;
  activeFileName: string;
  files: { name: string; path: string; source: string; language: string }[];

  /* ---- actions ---- */
  setProject: (p: CodeProject) => void;
  setGraph: (nodes: GraphNodeData[], edges: GraphEdgeData[]) => void;
  setExecutionTrace: (t: ExecutionTrace | null, functionId?: string) => void;
  setExecutionStepIndex: (i: number) => void;
  setExecutionRunning: (r: boolean) => void;
  setParsing: (p: boolean) => void;
  showNotice: (message: string | null) => void;
  setDiagnostics: (d: Diagnostic[]) => void;
  setSelectedNodeId: (id: string | null) => void;
  setHoveredNodeId: (id: string | null) => void;
  setSelectedEdgeId: (id: string | null) => void;
  setFocusScopeId: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setSearchResults: (r: string[]) => void;
  setSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  setFilter: (key: NodeFilterKind, value: boolean) => void;
  setAllFilters: (value: boolean) => void;
  setCode: (c: string) => void;
  setLanguage: (l: string) => void;
  setActiveFileName: (n: string) => void;
  setFiles: (f: { name: string; path: string; source: string; language: string }[]) => void;
  reset: () => void;
}

export const useStore = create<AppState>((set) => ({
  project: null,
  graphNodes: [],
  graphEdges: [],
  executionTrace: null,
  executionFunctionId: null,
  executionStepIndex: -1,
  executionRunning: false,
  parsing: false,
  diagnostics: [],
  notice: null,

  selectedNodeId: null,
  hoveredNodeId: null,
  selectedEdgeId: null,
  focusScopeId: null,
  searchQuery: '',
  searchResults: [],

  settings: loadSettings(),
  filters: { ...DEFAULT_FILTERS_STATE },

  code: '',
  language: 'javascript',
  activeFileName: 'main.js',
  files: [],

  setProject: (p) =>
    set((s) => {
      // Ids are stable across analyses, so keep pointing at whatever still exists.
      const keep = (id: string | null) => (id && p.symbols.has(id) ? id : null);
      return { project: p, selectedNodeId: keep(s.selectedNodeId), focusScopeId: keep(s.focusScopeId) };
    }),
  setGraph: (nodes, edges) => set({ graphNodes: nodes, graphEdges: edges }),
  setExecutionTrace: (t, functionId) => set({ executionTrace: t, executionFunctionId: t ? functionId ?? null : null, executionStepIndex: -1, executionRunning: false }),
  setExecutionStepIndex: (i) => set({ executionStepIndex: i }),
  setExecutionRunning: (r) => set({ executionRunning: r }),
  setParsing: (p) => set({ parsing: p }),
  showNotice: (message) => set({ notice: message }),
  setDiagnostics: (d) => set({ diagnostics: d }),
  setSelectedNodeId: (id) => set({ selectedNodeId: id, hoveredNodeId: null }),
  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),
  setSelectedEdgeId: (id) => set({ selectedEdgeId: id }),
  setFocusScopeId: (id) => set({ focusScopeId: id, selectedNodeId: id }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchResults: (r) => set({ searchResults: r }),
  setSetting: (key, value) =>
    set((s) => ({ settings: { ...s.settings, [key]: value } })),
  setFilter: (key, value) =>
    set((s) => ({ filters: { ...s.filters, [key]: value } })),
  setAllFilters: (value) =>
    set(() => ({
      filters: Object.fromEntries(Object.keys(DEFAULT_FILTERS_STATE).map((k) => [k, value])) as Record<NodeFilterKind, boolean>,
    })),
  setCode: (c) => set({ code: c }),
  setLanguage: (l) => set({ language: l }),
  setActiveFileName: (n) => set({ activeFileName: n }),
  setFiles: (f) => set({ files: f }),
  reset: () =>
    set({
      project: null,
      graphNodes: [],
      graphEdges: [],
      executionTrace: null,
      executionFunctionId: null,
      executionStepIndex: -1,
      executionRunning: false,
      parsing: false,
      diagnostics: [],
      selectedNodeId: null,
      hoveredNodeId: null,
      selectedEdgeId: null,
      focusScopeId: null,
      searchQuery: '',
      searchResults: [],
      files: [],
      code: '',
      language: 'javascript',
      activeFileName: 'main.js',
    }),
}));

useStore.subscribe((s, prev) => {
  if (s.settings !== prev.settings) saveSettings(s.settings);
});
