import type { GraphLayout, GraphView, ViewMode, NodeFilterKind } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';

export interface AppSettings {
  viewMode: ViewMode;
  layout: GraphLayout;
  graphView: GraphView;
  abstraction: AbstractionLevel;
  animation: boolean;
  animationSpeed: number; // 0.25 .. 5
  nodeLabels: boolean;
  edgeLabels: boolean;
  particles: boolean;
  bloom: boolean;
  reducedMotion: boolean;
  autoFocus: boolean;
  codeFontSize: number;
  panelSize: number; // 0..1 fraction for editor width / inspector
  showGrid: boolean;
  theme: 'dark' | 'light';
}

export const DEFAULT_SETTINGS: AppSettings = {
  viewMode: '2d',
  layout: 'hierarchical',
  graphView: 'all',
  abstraction: 3,
  animation: true,
  animationSpeed: 1,
  nodeLabels: true,
  edgeLabels: true,
  particles: true,
  bloom: true,
  reducedMotion: false,
  autoFocus: true,
  codeFontSize: 13,
  panelSize: 0.42,
  showGrid: true,
  theme: 'dark',
};

export const DEFAULT_FILTERS_STATE: Record<NodeFilterKind, boolean> = {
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

export const FILTER_META: { key: NodeFilterKind; label: string; color: string }[] = [
  { key: 'function', label: 'Functions', color: '#4d7dff' },
  { key: 'class', label: 'Classes', color: '#a06bff' },
  { key: 'variable', label: 'Variables', color: '#46f0a0' },
  { key: 'loop', label: 'Loops', color: '#ffc24b' },
  { key: 'condition', label: 'Conditions', color: '#38e8ff' },
  { key: 'call', label: 'Calls', color: '#ff5fd0' },
  { key: 'dependency', label: 'Dependencies', color: '#ff9d5d' },
  { key: 'external', label: 'External APIs', color: '#ff5d6c' },
  { key: 'import', label: 'Imports', color: '#7fd1ff' },
  { key: 'return', label: 'Returns', color: '#9affd0' },
  { key: 'error', label: 'Errors', color: '#ff7a7a' },
  { key: 'data-flow', label: 'Data Flow', color: '#5fe0c0' },
];
