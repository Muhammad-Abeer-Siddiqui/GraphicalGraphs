import { useStore } from '@/store';
import { FILTER_META } from '@/store/settings';
import type { GraphLayout, GraphView, ViewMode, NodeFilterKind } from '@/types/graph';
import type { AbstractionLevel } from '@/graph/graphBuilder';
import {
  Boxes, Network, Workflow, GitBranch, Share2, Search, Play, Pause, StepForward,
  SkipBack, SkipForward, RotateCcw, Layers, Filter, Box, Maximize2, Sun, Moon,
  Settings2, Grid3x3,
} from 'lucide-react';
import { NodeTypesPopover } from '@/components/graph/NodeTypesPopover';

const VIEWS: { id: GraphView; label: string; icon: React.ReactNode }[] = [
  { id: 'all', label: 'All', icon: <Network size={14} /> },
  { id: 'call-graph', label: 'Calls', icon: <Share2 size={14} /> },
  { id: 'control-flow', label: 'Flow', icon: <Workflow size={14} /> },
  { id: 'data-flow', label: 'Data', icon: <GitBranch size={14} /> },
  { id: 'dependency', label: 'Deps', icon: <Boxes size={14} /> },
  { id: 'symbol', label: 'Symbols', icon: <Box size={14} /> },
];

const LAYOUTS: { id: GraphLayout; label: string }[] = [
  { id: 'hierarchical', label: 'Hierarchical' },
  { id: 'top-bottom', label: 'Top → Bottom' },
  { id: 'left-right', label: 'Left → Right' },
  { id: 'force', label: 'Force' },
  { id: 'radial', label: 'Radial' },
  { id: 'circular', label: 'Circular' },
];

const LEVELS: { id: AbstractionLevel; label: string }[] = [
  { id: 1, label: 'L1 Arch' },
  { id: 2, label: 'L2 Fn' },
  { id: 3, label: 'L3 Flow' },
  { id: 4, label: 'L4 Full' },
];

export function Toolbar({ onExport, onShare, onSettings }: { onExport: (e: React.MouseEvent) => void; onShare: () => void; onSettings: () => void }) {
  const settings = useStore((s) => s.settings);
  const filters = useStore((s) => s.filters);
  const project = useStore((s) => s.project);
  const setSetting = useStore((s) => s.setSetting);
  const setFilter = useStore((s) => s.setFilter);
  const setAllFilters = useStore((s) => s.setAllFilters);
  const executionTrace = useStore((s) => s.executionTrace);
  const executionRunning = useStore((s) => s.executionRunning);
  const executionStepIndex = useStore((s) => s.executionStepIndex);
  const setExecutionRunning = useStore((s) => s.setExecutionRunning);
  const setExecutionStepIndex = useStore((s) => s.setExecutionStepIndex);
  const searchQuery = useStore((s) => s.searchQuery);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-space-700 bg-space-900/70 px-3 py-2 backdrop-blur">
      {/* View mode 2D/3D */}
      <Segmented
        options={[
          { id: '2d', label: '2D' },
          { id: '3d', label: '3D' },
        ]}
        value={settings.viewMode}
        onChange={(v) => setSetting('viewMode', v as ViewMode)}
      />

      <Divider />

      {/* Graph view */}
      <div className="flex items-center gap-1">
        {VIEWS.map((v) => (
          <IconToggle
            key={v.id}
            active={settings.graphView === v.id}
            onClick={() => setSetting('graphView', v.id)}
            title={v.label}
          >
            {v.icon}
          </IconToggle>
        ))}
      </div>

      <Divider />

      {/* Layout select */}
      <Select
        value={settings.layout}
        onChange={(v) => setSetting('layout', v as GraphLayout)}
        options={LAYOUTS}
        icon={<Grid3x3 size={13} />}
      />

      <Divider />

      {/* Abstraction level */}
      <div className="flex items-center gap-1" title="Abstraction level">
        <Layers size={13} className="text-slate-500" />
        {LEVELS.map((l) => (
          <button
            key={l.id}
            onClick={() => setSetting('abstraction', l.id)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              settings.abstraction === l.id
                ? 'bg-plasma-blue/20 text-plasma-blue'
                : 'text-slate-400 hover:bg-space-700'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>

      <Divider />

      {/* Filters */}
      <FilterMenu filters={filters} setFilter={setFilter} setAll={setAllFilters} />

      {/* Node types legend popover */}
      <NodeTypesPopover />

      <Divider />

      {/* Execution controls */}
      {executionTrace && (
        <div className="flex items-center gap-1">
          <button
            onClick={() => setExecutionRunning(!executionRunning)}
            className="flex items-center gap-1 rounded-md bg-plasma-violet/20 px-2 py-1 text-[11px] font-medium text-plasma-violet hover:bg-plasma-violet/30"
            title={executionRunning ? 'Pause' : 'Play'}
          >
            {executionRunning ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button onClick={() => setExecutionStepIndex(-1)} className="rounded-md p-1 text-slate-400 hover:bg-space-700" title="Restart">
            <SkipBack size={13} />
          </button>
          <button
            onClick={() => setExecutionStepIndex(Math.max(0, executionStepIndex - 1))}
            className="rounded-md p-1 text-slate-400 hover:bg-space-700"
            title="Step back"
          >
            <RotateCcw size={13} />
          </button>
          <button
            onClick={() => setExecutionStepIndex(Math.min((executionTrace.steps.length || 1) - 1, executionStepIndex + 1))}
            className="rounded-md p-1 text-slate-400 hover:bg-space-700"
            title="Step forward"
          >
            <StepForward size={13} />
          </button>
          <button
            onClick={() => setExecutionStepIndex((executionTrace.steps.length || 1) - 1)}
            className="rounded-md p-1 text-slate-400 hover:bg-space-700"
            title="Skip to end"
          >
            <SkipForward size={13} />
          </button>
          <span className="ml-1 text-[11px] font-mono text-slate-500">
            {Math.max(0, executionStepIndex + 1)}/{executionTrace.steps.length || 0}
          </span>
        </div>
      )}

      <div className="ml-auto hidden items-center gap-2 lg:flex">
        {/* Search */}
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuerySafe(e.target.value)}
            placeholder="Find symbol…"
            className="w-40 rounded-md border border-space-600 bg-space-850 py-1 pl-7 pr-2 text-[12px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-plasma-blue/50"
          />
        </div>

        <button onClick={onShare} className="flex items-center gap-1 rounded-md border border-space-600 px-2 py-1 text-[11px] text-slate-300 hover:bg-space-700" title="Share link">
          <Share2 size={13} /> Share
        </button>
        <button onClick={onExport} className="flex items-center gap-1 rounded-md border border-space-600 px-2 py-1 text-[11px] text-slate-300 hover:bg-space-700" title="Export PNG/JSON">
          <Maximize2 size={13} /> Export
        </button>
        <button onClick={onSettings} className="rounded-md p-1 text-slate-400 hover:bg-space-700" title="Settings">
          <Settings2 size={15} />
        </button>
        {project && (
          <span className="rounded-md bg-space-800 px-2 py-1 text-[10px] font-mono text-slate-500">
            {project.symbols.size} symbols · {project.edges.length} edges
          </span>
        )}
      </div>
    </div>
  );
}

function setSearchQuerySafe(q: string) {
  useStore.getState().setSearchQuery(q);
}

function Divider() {
  return <div className="h-6 w-px bg-space-700" />;
}

function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-md border border-space-600 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            value === o.id ? 'bg-plasma-blue text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function IconToggle({ active, onClick, title, children }: { active: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
        active ? 'bg-plasma-blue/20 text-plasma-blue' : 'text-slate-400 hover:bg-space-700'
      }`}
    >
      {children}
    </button>
  );
}

function Select({ value, onChange, options, icon }: { value: string; onChange: (v: string) => void; options: { id: string; label: string }[]; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1">
      {icon && <span className="text-slate-500">{icon}</span>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-space-600 bg-space-850 px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-plasma-blue/50"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function FilterMenu({ filters, setFilter, setAll }: { filters: Record<NodeFilterKind, boolean>; setFilter: (k: NodeFilterKind, v: boolean) => void; setAll: (v: boolean) => void }) {
  return (
    <div className="relative group">
      <button className="flex items-center gap-1 rounded-md border border-space-600 px-2 py-1 text-[11px] text-slate-300 hover:bg-space-700">
        <Filter size={13} /> Types
      </button>
      <div className="absolute right-0 top-full z-30 mt-1 hidden w-52 rounded-lg border border-space-600 bg-space-850 p-2 shadow-glow group-hover:block">
        <div className="mb-1 flex justify-between px-1 text-[10px] text-slate-500">
          <button className="hover:text-slate-300" onClick={() => setAll(true)}>All</button>
          <button className="hover:text-slate-300" onClick={() => setAll(false)}>None</button>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {FILTER_META.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key, !filters[f.key])}
              className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[11px] hover:bg-space-700"
            >
              <span
                className="h-2.5 w-2.5 rounded-sm border"
                style={{
                  background: filters[f.key] ? f.color : 'transparent',
                  borderColor: f.color,
                }}
              />
              <span className={filters[f.key] ? 'text-slate-200' : 'text-slate-600'}>{f.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
