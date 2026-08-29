import { memo } from 'react';
import { BaseEdge, getBezierPath, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import type { GraphEdgeData } from '@/types/graph';
import { EDGE_COLORS, edgeDashed } from './nodeVisuals';
import { useStore } from '@/store';

function CodeEdgeInner({
  id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected,
}: EdgeProps) {
  const d = data as unknown as GraphEdgeData;
  const color = EDGE_COLORS[d.kind] ?? '#9fb3ff';
  const dashed = edgeDashed(d.kind, d.confidence);
  const reduced = useStore((s) => s.settings.reducedMotion);
  const particles = useStore((s) => s.settings.particles);
  const edgeLabels = useStore((s) => s.settings.edgeLabels);

  const [path, labelX, labelY] = getBezierPath({
    sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition,
  });

  // Directional arrowhead: forward edges point at the target (markerEnd),
  // back edges (recursion / loop-back) point back at the source (markerStart).
  const markerId = `url(#cm-arrow-${d.kind})`;
  const markerEnd = d.direction === 'back' ? undefined : markerId;
  const markerStart = d.direction === 'back' ? markerId : undefined;

  const onPath = useStore((s) => {
    const t = s.executionTrace;
    const idx = s.executionStepIndex;
    if (!t || idx < 0) return false;
    return t.steps[idx]?.edgeId === id;
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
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
