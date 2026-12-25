/**
 * Editor + Visualization workspace route (`/editor`).
 *
 * This holds the full visualization experience that used to live in App.tsx:
 * header (with router nav back home), toolbar, graph/editor/inspector panels,
 * mobile tab bar, execution animation, search/share/export, and the share-link
 * decoder that runs on mount. Inner modes (2D/3D, focus, abstraction, filters,
 * search) are component-level features, not routes.
 */

import { useEffect, useRef, useState, useCallback, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/store';
import { useAppController } from '@/hooks/useAppController';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Toolbar } from '@/components/Toolbar';
import { Inspector } from '@/components/panels/Inspector';
import { CodeEditor } from '@/components/editor/CodeEditor';
import { Graph2D } from '@/components/graph/Graph2D';
import { SettingsModal } from '@/components/SettingsModal';
import { SearchPanel } from '@/components/SearchPanel';
import { ExportMenu } from '@/components/ExportMenu';
import { FileExplorer } from '@/components/FileExplorer';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { decodeShare, buildShareUrl, exportJSON, exportPNG } from '@/utils/share';
import { Play, Loader2, Search, Share2, Maximize2, Home, Settings2 } from 'lucide-react';

// The 3D view pulls in Three.js + R3F, which is heavy; load it only when needed.
const Graph3D = lazy(() =>
  import('@/components/graph/Graph3D').then((m) => ({ default: m.Graph3D })),
);

export function EditorPage() {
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
  const notice = useStore((s) => s.notice);
  const showNotice = useStore((s) => s.showNotice);

  const [showSettings, setShowSettings] = useState(false);
  const [exportAnchor, setExportAnchor] = useState<DOMRect | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [mobileTab, setMobileTab] = useState<'graph' | 'code' | 'inspector'>('graph');
  const graphWrapRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const isMobile = useMediaQuery('(max-width: 1023px)');

  // --- Panel resize drag logic ---
  const dragging = useRef(false);
  const dragStartX = useRef(0);
  const dragStartSize = useRef(0);

  const onDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    dragStartX.current = e.clientX;
    dragStartSize.current = settings.panelSize;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [settings.panelSize]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current || !contentRef.current) return;
      const rect = contentRef.current.getBoundingClientRect();
      const dx = e.clientX - dragStartX.current;
      const newSize = dragStartSize.current + dx / rect.width;
      const clamped = Math.min(0.75, Math.max(0.1, newSize));
      useStore.getState().setSetting('panelSize', clamped);
    };
    const onMouseUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const ctrl = useAppController();

  // On mount: if there's a shared-code hash, load it. Otherwise leave the
  // workspace exactly as it is — a blank editor stays blank (no auto sample),
  // and navigating from Home preserves whatever sample was picked there.
  useEffect(() => {
    const payload = decodeShare(window.location.hash);
    if (payload && payload.files.length) {
      // Keep each shared file's own language so a mixed-language project stays mixed.
      ctrl.addFiles(payload.files.map((f) => ({ name: f.name || f.path, source: f.source, language: f.language })));
      if (payload.settings) {
        useStore.setState((s) => ({ settings: { ...s.settings, ...payload.settings } }));
      }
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

  // On mobile, surface the Inspector automatically when a node gets selected
  // (e.g. tapping a node or picking a search result) so details are visible.
  useEffect(() => {
    if (isMobile && selectedNodeId) setMobileTab((tab) => (tab === 'graph' ? 'inspector' : tab));
  }, [selectedNodeId, isMobile]);

  // Ctrl/Cmd+K opens search from anywhere, including the code editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => showNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice, showNotice]);

  const handleExportClick = (e: React.MouseEvent) => {
    setExportAnchor((e.currentTarget as HTMLElement).getBoundingClientRect());
  };

  const handleShare = () => {
    const files = useStore.getState().files;
    const payload = { v: 1 as const, files, settings: { graphView: settings.graphView, layout: settings.layout, abstraction: settings.abstraction } };
    const url = buildShareUrl(payload);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(
        () => showNotice('Share link copied to clipboard.'),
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
      exportPNG(graphWrapRef.current, 'codemind.png').catch(() => showNotice('The image could not be created.'));
    }
    setExportAnchor(null);
  };

  // The empty overlay is only for code we looked at and found nothing in.
  const viz = (
    <>
      <ErrorBoundary key={settings.viewMode}>
        {settings.viewMode === '3d' ? (
          <Suspense fallback={<div className="flex h-full items-center justify-center text-[13px] text-slate-500">Loading 3D view…</div>}>
            <Graph3D />
          </Suspense>
        ) : (
          <Graph2D />
        )}
      </ErrorBoundary>
      {project && project.symbols.size === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-[13px] text-slate-500">
          No symbols detected. Check the code for errors, or pick its language above the editor.
        </div>
      )}
    </>
  );

  const editorPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <FileExplorer onSwitch={ctrl.switchFile} onAdd={ctrl.addFiles} onRemove={ctrl.removeFile} />
      <CodeEditor onChange={ctrl.onCodeChange} />
    </div>
  );

  const inspectorPanel = (
    <div className="h-full w-full overflow-y-auto">
      <Inspector onGoToSource={() => setMobileTab('code')} />
    </div>
  );

  const renderMobileTab = () => {
    if (mobileTab === 'code') return editorPanel;
    if (mobileTab === 'inspector') return inspectorPanel;
    return (
      <div ref={graphWrapRef} className="relative h-full w-full">
        {viz}
      </div>
    );
  };

  return (
    <div className="cosmic-bg flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-space-700 bg-space-900/80 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link
            to="/"
            title="Home"
            className="flex items-center gap-2 hover:opacity-90"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-plasma-blue to-plasma-violet text-white shadow-glow">
              <Play size={14} />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-slate-100 hover:text-white">
              CodeMind<span className="text-plasma-blue">3D</span>
            </span>
          </Link>
          <Link
            to="/"
            className="ml-1 hidden items-center gap-1 rounded-full border border-space-600 px-2 py-0.5 text-[11px] text-slate-400 transition-colors hover:border-plasma-blue/40 hover:text-plasma-blue sm:flex"
            title="Back to home"
          >
            <Home size={11} /> Home
          </Link>
          {focusScopeId && (
            <span className="ml-2 flex items-center gap-1 rounded-full bg-plasma-violet/15 px-2 py-0.5 text-[11px] text-plasma-violet">
              Focus mode
              <button onClick={() => setFocusScopeId(null)} className="ml-1 text-plasma-violet/70 hover:text-white">✕</button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={ctrl.runExecution}
            disabled={!project}
            className="flex items-center gap-1.5 rounded-lg bg-plasma-violet/20 px-2.5 py-1.5 text-[12px] font-medium text-plasma-violet hover:bg-plasma-violet/30 disabled:opacity-40 sm:px-3"
            title="Run execution animation"
          >
            <Play size={13} /> <span className="hidden sm:inline">Run</span>
          </button>
          <button onClick={() => setShowSearch(true)} className="flex items-center gap-1.5 rounded-lg border border-space-600 px-2.5 py-1.5 text-[12px] text-slate-300 hover:bg-space-700 sm:px-3" title="Search" aria-keyshortcuts="Control+K">
            <Search size={13} /> <span className="hidden sm:inline">Search</span>
          </button>
          <button onClick={handleShare} className="flex items-center gap-1.5 rounded-lg border border-space-600 px-2.5 py-1.5 text-[12px] text-slate-300 hover:bg-space-700 sm:px-3" title="Share link">
            <Share2 size={13} /> <span className="hidden sm:inline">Share</span>
          </button>
          <button onClick={handleExportClick} className="flex items-center gap-1.5 rounded-lg border border-space-600 px-2.5 py-1.5 text-[12px] text-slate-300 hover:bg-space-700 sm:px-3" title="Export PNG/JSON">
            <Maximize2 size={13} /> <span className="hidden sm:inline">Export</span>
          </button>
          {/* The toolbar's settings button is desktop-only. */}
          <button onClick={() => setShowSettings(true)} className="rounded-lg border border-space-600 px-2.5 py-1.5 text-slate-300 hover:bg-space-700 lg:hidden" title="Preferences" aria-label="Preferences">
            <Settings2 size={13} />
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
            <div key={i}>⚠ {d.line ? `Line ${d.line}: ` : ''}{d.message}</div>
          ))}
        </div>
      )}

      {isMobile ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">{renderMobileTab()}</div>
          <nav className="flex shrink-0 border-t border-space-700 bg-space-900/90">
            {(['graph', 'code', 'inspector'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setMobileTab(tab)}
                className={`flex-1 border-t-2 py-3 text-[13px] font-medium capitalize transition-colors ${
                  mobileTab === tab
                    ? 'border-plasma-blue text-plasma-blue'
                    : 'border-transparent text-slate-400'
                }`}
              >
                {tab}
              </button>
            ))}
          </nav>
        </div>
      ) : (
        <div ref={contentRef} className="flex min-h-0 flex-1">
          {/* Editor + file explorer */}
          <div className="flex min-w-0 flex-col" style={{ width: `${settings.panelSize * 100}%` }}>
            <FileExplorer onSwitch={ctrl.switchFile} onAdd={ctrl.addFiles} onRemove={ctrl.removeFile} />
            <CodeEditor onChange={ctrl.onCodeChange} />
          </div>

          {/* Draggable divider */}
          <div
            onMouseDown={onDividerMouseDown}
            className="group relative z-10 w-[5px] shrink-0 cursor-col-resize bg-space-700 transition-colors hover:bg-plasma-blue/60 active:bg-plasma-blue"
          >
            <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-space-500/50 group-hover:bg-transparent" />
          </div>

          {/* Visualization */}
          <div ref={graphWrapRef} className="relative min-w-0 flex-1">
            {viz}
          </div>

          {/* Inspector */}
          <div className="w-[320px] shrink-0 overflow-y-auto border-l border-space-700 bg-space-900/40">
            <Inspector />
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-space-600 bg-space-850 px-4 py-2 text-[12px] text-slate-200 shadow-glow">
          {notice}
        </div>
      )}

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {showSearch && <SearchPanel onClose={() => setShowSearch(false)} onSelect={(id) => { setSelectedNodeId(id); setShowSearch(false); setMobileTab('inspector'); }} />}
      {exportAnchor && <ExportMenu anchor={exportAnchor} onClose={() => setExportAnchor(null)} onPick={handleExport} />}
    </div>
  );
}
