import { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  type NodeMouseHandler,
  type OnNodesChange,
  applyNodeChanges,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useStore } from '@/store';
import { CodeNode } from './CodeNode';
import { CodeEdge } from './CodeEdge';
import { NODE_COLORS, EDGE_COLORS } from './nodeVisuals';
import { applyLayout, type LayoutName } from '@/graph/layouts';
import { useExecutionHighlight } from '@/graph/executionHighlight';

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
  const focusScopeId = useStore((s) => s.focusScopeId);
  const { activeNodeId } = useExecutionHighlight();
  const layout = settings.layout as LayoutName;
  const animate = settings.animation && !settings.reducedMotion;
  const { fitView, setCenter, getInternalNode, getViewport } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);

  /** Where the user dragged nodes to. Node ids survive edits, so these do too. */
  const dragged = useRef(new Map<string, { x: number; y: number }>());
  const arrangement = `${layout}|${focusScopeId ?? ''}`;
  const lastArrangement = useRef(arrangement);
  if (lastArrangement.current !== arrangement) {
    lastArrangement.current = arrangement;
    dragged.current.clear();
  }

  const laidOut = useMemo<Node[]>(() => {
    const positions = applyLayout({ nodes, edges }, layout);
    return nodes.map((n) => ({
      id: n.id,
      type: 'code',
      position: dragged.current.get(n.id) ?? positions[n.id] ?? { x: 0, y: 0 },
      data: n as any,
      draggable: true,
    }));
  }, [nodes, edges, layout]);

  // React Flow owns positions from here on (dragging); re-seed it for each new graph.
  const [rfNodes, setRfNodes] = useState<Node[]>(laidOut);
  const shown = useRef({ ids: new Set<string>(), view: '' });
  const view = `${arrangement}|${settings.graphView}|${settings.abstraction}`;
  useEffect(() => {
    setRfNodes(laidOut);
    // Re-frame only when the picture really changed. Typing keeps most nodes, and
    // yanking the viewport on every pause would make the graph unusable beside the editor.
    const { ids, view: lastView } = shown.current;
    const kept = laidOut.filter((n) => ids.has(n.id)).length;
    const reframe = lastView !== view || kept < Math.max(ids.size, laidOut.length) / 2;
    shown.current = { ids: new Set(laidOut.map((n) => n.id)), view };
    if (!reframe) return;
    let framed = false;
    let attempts = 0;
    let t = window.setTimeout(function frame() {
      // Nodes that are not measured yet are left out of the fit, so wait for all of
      // them (with a limit, in case the panel is hidden and never lays out).
      const ready = laidOut.every((n) => getInternalNode(n.id)?.measured.width);
      if (!ready && attempts++ < 60) {
        t = window.setTimeout(frame, 50);
        return;
      }
      framed = true;
      void fitView({ padding: 0.15, duration: animate ? 400 : 0 });
    }, 60);
    return () => {
      clearTimeout(t);
      if (!framed) shown.current.view = ''; // interrupted; let the next run do it
    };
    // `animate` only affects how the viewport moves, not whether it should.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laidOut, view, fitView, getInternalNode]);

  const rfEdges = useMemo<Edge[]>(() => {
    return edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'code',
      data: e as any,
      animated: animate && (e.kind === 'loop-back' || e.kind === 'recursion' || e.kind === 'control-flow'),
    }));
  }, [edges, animate]);

  const onNodesChange: OnNodesChange = useCallback((changes) => {
    for (const c of changes) {
      if (c.type === 'position' && c.dragging && c.position) dragged.current.set(c.id, c.position);
    }
    setRfNodes((nds) => applyNodeChanges(changes, nds));
  }, []);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_ev, node) => setSelectedNodeId(node.id),
    [setSelectedNodeId],
  );

  const onEdgeClick = useCallback(
    (ev: React.MouseEvent, edge: Edge) => {
      ev.stopPropagation();
      setSelectedEdgeId(edge.id);
    },
    [setSelectedEdgeId],
  );

  // Bring the selected or executing node into view, but only if it is off-screen: a
  // node the user just clicked should stay under the pointer.
  const followId = activeNodeId ?? selectedNodeId;
  useEffect(() => {
    const box = containerRef.current;
    const node = followId ? getInternalNode(followId) : undefined;
    if (!settings.autoFocus || !node || !box) return;
    const { x, y, zoom } = getViewport();
    const cx = node.internals.positionAbsolute.x + (node.measured.width ?? 210) / 2;
    const cy = node.internals.positionAbsolute.y + (node.measured.height ?? 56) / 2;
    const sx = cx * zoom + x;
    const sy = cy * zoom + y;
    const margin = 40;
    if (sx > margin && sx < box.clientWidth - margin && sy > margin && sy < box.clientHeight - margin) return;
    void setCenter(cx, cy, { zoom: Math.max(zoom, 0.6), duration: animate ? 400 : 0 });
  }, [followId, settings.autoFocus, animate, getInternalNode, getViewport, setCenter]);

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
        onNodesChange={onNodesChange}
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
          <Background variant={BackgroundVariant.Dots} gap={40} size={1} color="var(--grid-dot)" />
        )}
        <Controls
          className="!border-space-600 !bg-space-850/90 !shadow-glow"
          showInteractive={false}
        />
        <MiniMap
          pannable
          zoomable
          nodeColor={minimapColor}
          maskColor="var(--canvas-mask)"
          className="!bg-space-900/80 !border !border-space-600 hidden sm:block rounded-lg overflow-hidden"
          style={{ width: 160, height: 110 }}
        />
      </ReactFlow>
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
