import { memo } from 'react';
import { BaseEdge, getBezierPath, Position, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import type { GraphEdgeData } from '@/types/graph';
import { EDGE_COLORS, edgeDashed } from './nodeVisuals';
import { useStore } from '@/store';
import { useExecutionHighlight } from '@/graph/executionHighlight';

/** A loop around the outside of a node, for edges that return to where they start. */
function selfLoop(sx: number, sy: number, tx: number, ty: number, vertical: boolean): [string, number, number] {
  if (vertical) {
    return [`M ${sx},${sy} C ${sx + 190},${sy + 50} ${tx + 190},${ty - 50} ${tx},${ty}`, sx + 143, (sy + ty) / 2];
  }
  return [`M ${sx},${sy} C ${sx + 60},${sy - 100} ${tx - 60},${ty - 100} ${tx},${ty}`, (sx + tx) / 2, sy - 75];
}

function CodeEdgeInner({
  id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected,
}: EdgeProps) {
  const d = data as unknown as GraphEdgeData;
  const color = EDGE_COLORS[d.kind] ?? '#9fb3ff';
  const dashed = edgeDashed(d.kind, d.confidence);
  const reduced = useStore((s) => s.settings.reducedMotion);
  // Hundreds of animated dots make large graphs crawl, so they are for small ones only.
  const particles = useStore((s) => s.settings.animation && s.settings.particles && s.graphEdges.length <= 300);
  const edgeLabels = useStore((s) => s.settings.edgeLabels);

  const [path, labelX, labelY] = source === target
    ? selfLoop(sourceX, sourceY, targetX, targetY, sourcePosition === Position.Bottom)
    : getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });

  // Directional arrowhead: forward edges point at the target (markerEnd),
  // back edges (recursion / loop-back) point back at the source (markerStart).
  const markerId = `url(#cm-arrow-${d.kind})`;
  const markerEnd = d.direction === 'back' ? undefined : markerId;
  const markerStart = d.direction === 'back' ? markerId : undefined;

  const onPath = useExecutionHighlight().activeEdgeId === id;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        data-exec-active={onPath ? 'true' : undefined}
        markerEnd={markerEnd}
        markerStart={markerStart}
        style={{
          stroke: color,
          strokeWidth: selected ? 2.4 : onPath ? 2.6 : 1.4,
          strokeDasharray: dashed ? '5 5' : undefined,
          opacity: onPath ? 1 : d.confidence === 'unknown' ? 0.55 : 0.7,
          filter: onPath ? `drop-shadow(0 0 6px ${color})` : undefined,
        }}
      />
      {particles && !reduced && (d.kind === 'call' || d.kind === 'data-flow' || onPath) && (
        <circle r="3" fill={color} style={{ filter: `drop-shadow(0 0 4px ${color})` }}>
          <animateMotion dur={onPath ? '0.9s' : '3s'} repeatCount="indefinite" path={path} />
        </circle>
      )}
      {edgeLabels && d.label && (
        <EdgeLabelRenderer>
          <div
            className="pointer-events-none absolute rounded bg-space-900/90 px-1.5 py-0.5 text-[9px] font-medium"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              color,
              border: `1px solid ${color}44`,
            }}
          >
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const CodeEdge = memo(CodeEdgeInner);
