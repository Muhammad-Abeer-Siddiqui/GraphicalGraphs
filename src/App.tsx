import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { useStore } from '@/store';
import { useAppController } from '@/hooks/useAppController';
import { Toolbar } from '@/components/Toolbar';
import { Inspector } from '@/components/panels/Inspector';
import { CodeEditor } from '@/components/editor/CodeEditor';
import { Graph2D } from '@/components/graph/Graph2D';
import { SettingsModal } from '@/components/SettingsModal';
import { Landing } from '@/components/Landing';
import { SearchPanel } from '@/components/SearchPanel';
import { ExportMenu } from '@/components/ExportMenu';
import { FileExplorer } from '@/components/FileExplorer';

// The 3D view pulls in Three.js + R3F, which is heavy; load it only when needed.
const Graph3D = lazy(() =>
  import('@/components/graph/Graph3D').then((m) => ({ default: m.Graph3D })),
);
import { decodeShare, encodeShare, buildShareUrl, exportJSON, exportPNG } from '@/utils/share';
import { listFunctions } from '@/analysis/controlFlow';
import { Play, Loader2 } from 'lucide-react';

export default function App() {
  const project = useStore((s) => s.project);
  const parsing = useStore((s) => s.parsing);
  const settings = useStore((s) => s.settings);
  const focusScopeId = useStore((s) => s.focusScopeId);
  const setFocusScopeId = useStore((s) => s.setFocusScopeId);
  const executionTrace = useStore((s) => s.executionTrace);
  const executionRunning = useStore((s) => s.executionRunning);
  const executionStepIndex = useStore((s) => s.executionStepIndex);
  const setExecutionStepIndex = useStore((s) => s.setExecutionStepIndex);
  const setExecutionRunning = useStore((s) => s.setExecutionRunning);
  const diagnostics = useStore((s) => s.diagnostics);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);

  const [showLanding, setShowLanding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [exportAnchor, setExportAnchor] = useState<DOMRect | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const graphWrapRef = useRef<HTMLDivElement>(null);

  const ctrl = useAppController();

  // On mount: if there's a ?share= hash, load it; otherwise start with a sample.
  useEffect(() => {
    const payload = decodeShare(window.location.hash);
    if (payload && payload.files.length) {
      ctrl.addFiles(payload.files.map((f) => ({ name: f.name || f.path, source: f.source })));
      if (payload.settings) {
        for (const [k, v] of Object.entries(payload.settings)) {
          useStore.getState().setSetting(k as any, v as any);
        }
      }
      setShowLanding(false);
    } else {
      setShowLanding(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Execution animation loop.
  useEffect(() => {
    if (!executionRunning || !executionTrace) return;
    const stepMs = 900 / Math.max(0.25, settings.animationSpeed);
    const id = window.setTimeout(() => {
      const cur = useStore.getState().executionStepIndex;
      const total = executionTrace.steps.length;
      if (cur + 1 >= total) {
        setExecutionRunning(false);
      } else {
        setExecutionStepIndex(cur + 1);
      }
    }, stepMs);
    return () => window.clearTimeout(id);
  }, [executionRunning, executionStepIndex, executionTrace, settings.animationSpeed, setExecutionRunning, setExecutionStepIndex]);

  const startExecution = () => {
    if (executionTrace) {
      setExecutionRunning(true);
    } else if (project) {
      const id = selectedNodeId ?? listFunctions(project)[0]?.id;
      if (id) {
        ctrl.runExecution(id);
        useStore.getState().setExecutionRunning(true);
      }
    }
  };

  const handleExportClick = (e: React.MouseEvent) => {
    setExportAnchor((e.currentTarget as HTMLElement).getBoundingClientRect());
  };

  const handleShare = () => {
    const files = useStore.getState().files;
    const payload = { v: 1 as const, files, settings: { graphView: settings.graphView, layout: settings.layout, abstraction: settings.abstraction } };
    const url = buildShareUrl(payload);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(
        () => alert('Share link copied to clipboard!'),
        () => window.prompt('Copy this share link:', url),
      );
    } else {
      window.prompt('Copy this share link:', url);
    }
  };

  const handleExport = (kind: 'png' | 'json') => {
    const p = useStore.getState().project;
    if (kind === 'json' && p) {
      exportJSON(p, settings);
    } else if (kind === 'png' && graphWrapRef.current) {
      exportPNG(graphWrapRef.current, 'codemind.png');
    }
    setExportAnchor(null);
  };

  // ----- Landing -----
  if (showLanding && !project) {
    return (
      <Landing
        onPick={(s) => { ctrl.loadSample(s); setShowLanding(false); }}
        onClose={() => setShowLanding(false)}
        onFiles={(files) => { ctrl.addFiles(files); setShowLanding(false); }}
      />
    );
  }

  const viz = settings.viewMode === '3d' ? (
    <Suspense fallback={<div className="flex h-full items-center justify-center text-[13px] text-slate-500">Loading 3D view…</div>}>
      <Graph3D />
    </Suspense>
  ) : (
    <Graph2D />
  );

  return (
    <div className="cosmic-bg flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-space-700 bg-space-900/80 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-plasma-blue to-plasma-violet text-white shadow-glow">
            <Play size={14} />
          </div>
          <button
            className="text-[15px] font-semibold tracking-tight text-slate-100 hover:text-white"
            onClick={() => setShowLanding(true)}
            title="Home"
          >
            CodeMind<span className="text-plasma-blue">3D</span>
          </button>
          {focusScopeId && (
            <span className="ml-2 flex items-center gap-1 rounded-full bg-plasma-violet/15 px-2 py-0.5 text-[11px] text-plasma-violet">
              Focus mode
              <button onClick={() => setFocusScopeId(null)} className="ml-1 text-plasma-violet/70 hover:text-white">✕</button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={startExecution}
            disabled={!project}
            className="flex items-center gap-1.5 rounded-lg bg-plasma-violet/20 px-3 py-1.5 text-[12px] font-medium text-plasma-violet hover:bg-plasma-violet/30 disabled:opacity-40"
            title="Run execution animation"
          >
            <Play size={13} /> Run
          </button>
          <button onClick={() => setShowSearch(true)} className="rounded-lg border border-space-600 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-space-700">
            Search
          </button>
          <button onClick={handleShare} className="rounded-lg border border-space-600 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-space-700">
            Share
          </button>
          <button onClick={handleExportClick} className="rounded-lg border border-space-600 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-space-700">
            Export
          </button>
        </div>
      </header>

      <Toolbar onExport={handleExportClick} onShare={handleShare} onSettings={() => setShowSettings(true)} />

      {parsing && (
        <div className="flex items-center gap-2 border-b border-space-800 bg-space-900/60 px-4 py-1 text-[11px] text-slate-400">
          <Loader2 size={12} className="animate-spin" /> Analyzing…
        </div>
      )}

      {/* Diagnostics banner */}
      {diagnostics.some((d) => d.level === 'error') && (
        <div className="border-b border-plasma-pink/40 bg-plasma-pink/10 px-4 py-1 text-[11px] text-plasma-pink">
          {diagnostics.filter((d) => d.level === 'error').slice(0, 2).map((d, i) => (
            <div key={i}>⚠ {d.message}</div>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Editor + file explorer */}
        <div className="flex min-w-0 flex-col border-r border-space-700" style={{ width: `${settings.panelSize * 100}%` }}>
          <FileExplorer onSwitch={ctrl.switchFile} onAdd={ctrl.addFiles} onRemove={ctrl.removeFile} />
          <CodeEditor onChange={ctrl.onCodeChange} />
        </div>

        {/* Visualization */}
        <div ref={graphWrapRef} className="relative min-w-0 flex-1">
          {viz}
          {project && project.symbols.size === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-slate-500">
              No symbols detected. Try a supported language (JS/TS/Python).
            </div>
          )}
        </div>

        {/* Inspector */}
        <div className="w-[320px] shrink-0 border-l border-space-700 bg-space-900/40">
          <Inspector />
        </div>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showSearch && <SearchPanel onClose={() => setShowSearch(false)} onSelect={(id) => { setSelectedNodeId(id); setShowSearch(false); }} />}
      {exportAnchor && <ExportMenu anchor={exportAnchor} onClose={() => setExportAnchor(null)} onPick={handleExport} />}
    </div>
  );
}
