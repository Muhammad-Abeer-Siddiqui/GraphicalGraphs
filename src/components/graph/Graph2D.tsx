import { useMemo, useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  type NodeMouseHandler,
  ReactFlowProvider,
  useReactFlow,
  Panel,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useStore } from '@/store';
import { CodeNode } from './CodeNode';
import { CodeEdge } from './CodeEdge';
import { NODE_COLORS, EDGE_COLORS } from './nodeVisuals';
import { applyLayout, type LayoutName } from '@/graph/layouts';
import { useAutoAnalyze } from '@/workers/analysisClient';
import { Search } from 'lucide-react';

/**
 * SVG `<defs>` holding one arrowhead marker per edge color. React Flow's
 * `BaseEdge` references these via `markerEnd`/`markerStart`, so each edge's
 * arrowhead is tinted to match the line. Rendered once, outside React Flow's
 * own SVG; cross-SVG `url(#id)` references resolve fine in the same document.
 */
function EdgeArrowDefs() {
  return (
    <svg style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden>
      <defs>
        {(Object.entries(EDGE_COLORS) as [string, string][]).map(([kind, color]) => (
          <marker
            key={kind}
            id={`cm-arrow-${kind}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={color} />
          </marker>
        ))}
      </defs>
    </svg>
  );
}

const nodeTypes = { code: CodeNode };
const edgeTypes = { code: CodeEdge };

function Graph2DInner() {
  const nodes = useStore((s) => s.graphNodes);
  const edges = useStore((s) => s.graphEdges);
  const settings = useStore((s) => s.settings);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);
  const setSelectedEdgeId = useStore((s) => s.setSelectedEdgeId);
  const project = useStore((s) => s.project);
  const focusScopeId = useStore((s) => s.focusScopeId);
  const layout = settings.layout as LayoutName;
  const autoAnalyze = useAutoAnalyze();
  const { fitView, setCenter } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);

  const rfNodes = useMemo<Node[]>(() => {
    const positions = applyLayout({ nodes, edges }, layout);
    return nodes.map((n) => ({
      id: n.id,
      type: 'code',
      position: positions[n.id] ?? { x: Math.random() * 400, y: Math.random() * 400 },
      data: n as any,
      draggable: true,
    }));
  }, [nodes, edges, layout]);

  const rfEdges = useMemo<Edge[]>(() => {
    return edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'code',
      data: e as any,
      animated:
        settings.animation &&
        e.kind === 'loop-back' ||
        e.kind === 'recursion' ||
        e.kind === 'control-flow',
    }));
  }, [edges, settings.animation]);

  // Re-fit when graph rebuilds (new file/analysis) — but not on every render.
  const rebuildKey = useMemo(
    () => `${nodes.length}-${edges.length}-${layout}-${focusScopeId ?? ''}`,
    [nodes.length, edges.length, layout, focusScopeId],
  );
  const didFit = useRef<string>('');
  useEffect(() => {
    if (didFit.current === rebuildKey) return;
    didFit.current = rebuildKey;
    const t = setTimeout(() => fitView({ padding: 0.2, duration: 400 }), 60);
    return () => clearTimeout(t);
  }, [rebuildKey, fitView]);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_ev, node) => {
      setSelectedNodeId(node.id);
    },
    [setSelectedNodeId],
  );

  const onEdgeClick = useCallback(
    (ev: React.MouseEvent, edge: Edge) => {
      ev.stopPropagation();
      setSelectedEdgeId(edge.id);
    },
    [setSelectedEdgeId],
  );

  // Auto-focus on selected node when setting enables it & not during exec.
  useEffect(() => {
    if (!settings.autoFocus || !selectedNodeId || focusScopeId) return;
    const n = rfNodes.find((nn) => nn.id === selectedNodeId);
    if (n && settings.viewMode === '2d') {
      // gentle center
      // setCenter(n.position.x, n.position.y, { zoom: 1.1, duration: 400 });
    }
  }, [selectedNodeId, settings.autoFocus, focusScopeId, rfNodes, setCenter, settings.viewMode]);

  const minimapColor = useCallback((n: Node) => {
    const cat = (n.data as any)?.category as keyof typeof NODE_COLORS;
    return NODE_COLORS[cat] ?? '#4d7dff';
  }, []);

  return (
    <div ref={containerRef} className="relative h-full w-full">
      <EdgeArrowDefs />
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={() => setSelectedNodeId(null)}
        fitView
        minZoom={0.05}
        maxZoom={3}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: 'code' }}
        nodesConnectable={false}
        elevateNodesOnSelect
        className="!bg-transparent"
      >
        {settings.showGrid && (
          <Background variant={BackgroundVariant.Dots} gap={40} size={1} color="#1b2440" />
        )}
        <Controls
          className="!border-space-600 !bg-space-850/90 !shadow-glow"
          showInteractive={false}
        />
        <MiniMap
          pannable
          zoomable
          nodeColor={minimapColor}
          maskColor="rgba(5,6,12,0.7)"
          className="!bg-space-900/80 !border !border-space-600 hidden sm:block rounded-lg overflow-hidden"
          style={{ width: 160, height: 110 }}
        />
        <Panel position="top-left">
          <GraphLegend />
        </Panel>
      </ReactFlow>
    </div>
  );
}

function GraphLegend() {
  const show = useStore((s) => s.settings.nodeLabels);
  if (!show) return null;
  return (
    <div className="pointer-events-none hidden rounded-lg glass px-3 py-2 text-[10px] text-slate-300 lg:block">
      <div className="mb-1 font-semibold text-slate-200">Node types</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {(['function', 'class', 'variable', 'loop', 'condition', 'call', 'return', 'error'] as const).map((k) => (
          <div key={k} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: NODE_COLORS[k] }} />
            <span className="capitalize">{k}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Graph2D() {
  return (
    <ReactFlowProvider>
      <Graph2DInner />
    </ReactFlowProvider>
  );
}
