import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@/store';
import { NODE_COLORS, NODE_ICONS } from '@/components/graph/nodeVisuals';
import { categoryOf } from '@/graph/nodeTypes';
import { searchSymbols } from '@/utils/search';
import { useEscape } from '@/hooks/useEscape';
import { X, Search } from 'lucide-react';

/** Global symbol search panel: filter the project's symbols by name/kind. */
export function SearchPanel({ onClose, onSelect }: { onClose: () => void; onSelect: (id: string) => void }) {
  const project = useStore((s) => s.project);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('all');

  const [cursor, setCursor] = useState(0);
  useEscape(onClose);

  const results = useMemo(() => searchSymbols(project, q, 80, kind), [project, q, kind]);
  useEffect(() => setCursor(0), [results]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = cursor + (e.key === 'ArrowDown' ? 1 : -1);
      setCursor(Math.max(0, Math.min(results.length - 1, next)));
    } else if (e.key === 'Enter' && results[cursor]) {
      onSelect(results[cursor].id);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Search symbols" onKeyDown={onKeyDown} className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24 backdrop-blur-sm" onClick={onClose}>
      <div className="glass-strong w-full max-w-[520px] rounded-2xl p-4 shadow-glow" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search symbols by name…"
              className="w-full rounded-lg border border-space-600 bg-space-850 py-2 pl-9 pr-3 text-[13px] text-slate-200 outline-none focus:border-plasma-blue/50"
            />
          </div>
          <button onClick={onClose} aria-label="Close search" className="ml-2 rounded-md p-1.5 text-slate-400 hover:bg-space-700">
            <X size={16} />
          </button>
        </div>

        <div className="mb-2 flex gap-1">
          {['all', 'function', 'class', 'variable', 'loop', 'condition'].map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`rounded-md px-2 py-1 text-[11px] capitalize ${kind === k ? 'bg-plasma-blue/20 text-plasma-blue' : 'text-slate-500 hover:bg-space-700'}`}
            >
              {k}
            </button>
          ))}
        </div>

        <div className="max-h-[50vh] overflow-y-auto">
          {results.map((s, i) => {
            const color = NODE_COLORS[categoryOf(s)];
            const Icon = NODE_ICONS[categoryOf(s)];
            return (
              <button
                key={s.id}
                onClick={() => onSelect(s.id)}
                ref={i === cursor ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-space-700 ${i === cursor ? 'bg-space-700' : ''}`}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ background: `${color}22`, color }}>
                  <Icon size={14} />
                </span>
                <span className="min-w-0 truncate font-mono text-[13px] text-slate-200">{s.name}</span>
                <span className="ml-auto text-[10px] uppercase tracking-wide text-slate-600">{s.kind}</span>
                <span className="text-[10px] text-slate-600">:{s.range.lineStart}</span>
              </button>
            );
          })}
          {results.length === 0 && (
            <div className="py-8 text-center text-[12px] text-slate-600">No matching symbols.</div>
          )}
        </div>
      </div>
    </div>
  );
}
