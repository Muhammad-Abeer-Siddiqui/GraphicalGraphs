import { useMemo, useState } from 'react';
import { useStore } from '@/store';
import { NODE_COLORS, NODE_ICONS } from '@/components/graph/nodeVisuals';
import { X, Search } from 'lucide-react';

/** Global symbol search panel: filter the project's symbols by name/kind. */
export function SearchPanel({ onClose, onSelect }: { onClose: () => void; onSelect: (id: string) => void }) {
  const project = useStore((s) => s.project);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('all');

  const results = useMemo(() => {
    if (!project) return [];
    const all = Array.from(project.symbols.values());
    return all
      .filter((s) => (kind === 'all' ? true : s.kind === kind) || (kind === 'function' && (s.kind === 'function' || s.kind === 'method')))
      .filter((s) => s.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 80);
  }, [project, q, kind]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24 backdrop-blur-sm" onClick={onClose}>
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
          <button onClick={onClose} className="ml-2 rounded-md p-1.5 text-slate-400 hover:bg-space-700">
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
          {results.map((s) => {
            const cat = s.kind === 'method' ? 'function' : s.kind;
            const color = NODE_COLORS[cat as keyof typeof NODE_COLORS] ?? NODE_COLORS.function;
            const Icon = NODE_ICONS[cat as keyof typeof NODE_ICONS] ?? NODE_ICONS.function;
            return (
              <button
                key={s.id}
                onClick={() => onSelect(s.id)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-space-700"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ background: `${color}22`, color }}>
                  <Icon size={14} />
                </span>
                <span className="font-mono text-[13px] text-slate-200">{s.name}</span>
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
