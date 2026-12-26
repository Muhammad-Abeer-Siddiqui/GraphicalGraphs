import { memo, useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import type { GraphNodeData } from '@/types/graph';
import { NODE_COLORS, NODE_ICONS, nodeLabel } from './nodeVisuals';
import { useStore } from '@/store';
import { useExecutionHighlight } from '@/graph/executionHighlight';

function CodeNodeInner({ data, selected, id }: NodeProps) {
  const d = data as unknown as GraphNodeData;
  const color = NODE_COLORS[d.category] ?? '#4d7dff';
  const Icon = NODE_ICONS[d.category] ?? NODE_ICONS.function;
  const label = d.tag ?? nodeLabel(d.kind, d.category);

  // Narrow selectors: a node must not re-render because, say, the code changed.
  const nodeLabels = useStore((s) => s.settings.nodeLabels);
  const reduced = useStore((s) => s.settings.reducedMotion);
  const layout = useStore((s) => s.settings.layout);
  const isSelected = useStore((s) => s.selectedNodeId === id);
  const focusScopeId = useStore((s) => s.focusScopeId);
  const onSelect = useStore((s) => s.setSelectedNodeId);

  // Execution highlight, resolved against the *rendered* graph: steps reference
  // symbol ids, which are the node ids here. When the active step has no visible
  // node, `dimEnabled` stays false so the graph is never dimmed into nothing.
  const highlight = useExecutionHighlight();
  const onPath = highlight.activeNodeId === id;
  const dimmedByExec = highlight.dimEnabled && !highlight.pathNodeIds.has(id);

  // focus-mode dimming
  const focused = focusScopeId != null;
  const isFocusTarget = focusScopeId === id;
  const dimByFocus = focused && !isFocusTarget && !isAncestorOf(id, focusScopeId, useStore.getState().project);

  const active = selected || isSelected;

  // Edges leave and enter along the direction the layout flows.
  const vertical = layout === 'hierarchical' || layout === 'top-bottom';
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => updateNodeInternals(id), [id, vertical, updateNodeInternals]);

  return (
    <div
      className="group relative select-none"
      data-exec-active={onPath ? 'true' : undefined}
      data-exec-dimmed={dimmedByExec ? 'true' : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(id);
      }}
      style={{ opacity: dimmedByExec || dimByFocus ? 0.22 : 1 }}
    >
      <Handle type="target" position={vertical ? Position.Top : Position.Left} className="!bg-transparent !border-none" />
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} className="!bg-transparent !border-none" />

      <div
        className={[
          'relative flex items-center gap-2.5 rounded-xl px-3 py-2 w-[210px] transition-all duration-200',
          'glass',
          onPath ? 'scale-105' : '',
          reduced ? '' : 'hover:-translate-y-0.5',
        ].join(' ')}
        style={{
          borderColor: active ? color : `${color}55`,
          boxShadow: onPath
            ? `0 0 24px 2px ${color}, 0 0 4px ${color}`
            : active
              ? `0 0 14px -2px ${color}`
              : `0 0 0 1px ${color}22, inset 0 0 18px -10px ${color}`,
          background: active ? `${color}1a` : undefined,
        }}
      >
        {/* glow bar */}
        <div
          className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-full"
          style={{ background: color, boxShadow: `0 0 10px ${color}` }}
        />
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{ background: `${color}22`, color, boxShadow: `inset 0 0 12px -4px ${color}` }}
        >
          <Icon size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-semibold tracking-[0.14em]" style={{ color: `${color}cc` }}>
            {label}
          </div>
          <div className="truncate text-[12.5px] font-medium text-slate-100" title={d.label}>
            {d.label}
          </div>
          {nodeLabels && d.sublabel && (
            <div className="truncate font-mono text-[10px] text-slate-400">{d.sublabel}</div>
          )}
        </div>
        {d.recursive && (
          <span
            className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-black"
            style={{ background: '#ff5fd0', boxShadow: '0 0 8px #ff5fd0' }}
            title="Recursive"
          >
            ↻
          </span>
        )}
        {(d.rating === 'high' || d.rating === 'severe') && (
          <span
            className="absolute -left-1.5 -top-1.5 h-2.5 w-2.5 rounded-full"
            style={{
              background: d.rating === 'severe' ? '#ff5d6c' : '#ffc24b',
              boxShadow: `0 0 8px ${d.rating === 'severe' ? '#ff5d6c' : '#ffc24b'}`,
            }}
            title={`Complexity: ${d.rating}`}
          />
        )}
      </div>
    </div>
  );
}

/** Is `id` an ancestor of `candidateId` in the symbol tree? */
function isAncestorOf(id: string, candidateId: string | null, project: any): boolean {
  if (!candidateId || !project) return false;
  let cur = project.symbols.get(candidateId);
  while (cur?.parentId) {
    if (cur.parentId === id) return true;
    cur = project.symbols.get(cur.parentId);
  }
  return false;
}

export const CodeNode = memo(CodeNodeInner);
