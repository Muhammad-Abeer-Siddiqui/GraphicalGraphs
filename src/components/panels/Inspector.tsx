import { useMemo } from 'react';
import { useStore } from '@/store';
import { NODE_COLORS, NODE_ICONS, NODE_LABELS } from '@/components/graph/nodeVisuals';
import type { NodeFilterKind } from '@/types/graph';

function categoryForKind(kind: string): NodeFilterKind {
  switch (kind) {
    case 'method':
    case 'function': return 'function';
    case 'class':
    case 'interface':
    case 'struct':
    case 'enum':
    case 'type':
    case 'object':
    case 'module': return 'class';
    case 'variable':
    case 'parameter':
    case 'pointer':
    case 'reference':
    case 'borrow': return 'variable';
    case 'loop': return 'loop';
    case 'condition': return 'condition';
    case 'import': return 'import';
    case 'return': return 'return';
    case 'throw':
    case 'try': return 'error';
    case 'concurrency':
    case 'external_api': return 'external';
    default: return 'function';
  }
}
import type { CodeSymbol, CodeProject, EdgeKind } from '@/types/ir';
import {
  ArrowRight, ArrowLeft, GitFork, GitBranch, Repeat, CornerUpLeft, AlertTriangle,
  Crosshair, Eye, EyeOff, X, Sparkles, FileCode2,
} from 'lucide-react';

export function Inspector() {
  const project = useStore((s) => s.project);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);
  const setFocusScopeId = useStore((s) => s.setFocusScopeId);
  const focusScopeId = useStore((s) => s.focusScopeId);
  const setCode = useStore((s) => s.setCode);
  const setActiveFileName = useStore((s) => s.setActiveFileName);

  const sym = selectedNodeId && project ? project.symbols.get(selectedNodeId) : null;

  const relations = useMemo(() => {
    if (!sym || !project) return null;
    const callers: CodeSymbol[] = [];
    const callees: CodeSymbol[] = [];
    const dataFrom: CodeSymbol[] = [];
    const dataTo: CodeSymbol[] = [];
    for (const e of project.edges) {
      if (e.kind === 'call' && e.target === sym.id && e.source !== sym.id) {
        const s = project.symbols.get(e.source); if (s) callers.push(s);
      }
      if (e.kind === 'call' && e.source === sym.id && e.target !== sym.id) {
        const s = project.symbols.get(e.target); if (s) callees.push(s);
      }
      if (e.kind === 'data-flow' && e.target === sym.id) {
        const s = project.symbols.get(e.source); if (s) dataFrom.push(s);
      }
      if (e.kind === 'data-flow' && e.source === sym.id) {
        const s = project.symbols.get(e.target); if (s) dataTo.push(s);
      }
    }
    return { callers, callees, dataFrom, dataTo };
  }, [sym, project]);

  if (!sym) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center text-slate-500">
        <Crosshair size={28} className="mb-2 opacity-40" />
        <p className="text-[13px]">Select a node to inspect it.</p>
        <p className="mt-1 text-[11px] text-slate-600">
          Click any function, loop, condition, or variable to see its role, callers, and what it calls.
        </p>
      </div>
    );
  }

  const cat = categoryForKind(sym.kind);
  const color = NODE_COLORS[cat] ?? NODE_COLORS.function;
  const Icon = NODE_ICONS[cat] ?? NODE_ICONS.function;
  const catLabel = NODE_LABELS[cat] ?? 'NODE';

  const goToSource = () => {
    if (!project) return;
    const file = project.files.find((f) => f.path === sym.file);
    if (file) {
      setActiveFileName(file.name);
      setCode(file.source);
    }
    // selection drives editor highlight
    setSelectedNodeId(sym.id);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between border-b border-space-700 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ background: `${color}22`, color, boxShadow: `inset 0 0 12px -4px ${color}` }}
          >
            <Icon size={18} />
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-[0.14em]" style={{ color: `${color}cc` }}>
              {catLabel}
            </div>
            <div className="font-mono text-[14px] font-medium text-slate-100">{sym.name}</div>
          </div>
        </div>
        <button
          onClick={() => setSelectedNodeId(null)}
          className="rounded-md p-1 text-slate-400 hover:bg-space-700 hover:text-slate-200"
          aria-label="Close inspector"
        >
          <X size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <MetaRow icon={<FileCode2 size={13} />} label="File" value={sym.file} />
        <MetaRow
          icon={<Crosshair size={13} />}
          label="Lines"
          value={`${sym.range.lineStart}–${sym.range.lineEnd}`}
        />

        {/* Deterministic explanation (no AI) */}
        <Section title="Explanation" icon={<Sparkles size={13} />}>
          <p className="text-[12.5px] leading-relaxed text-slate-300">
            {sym.explanation ?? defaultExplanation(sym)}
          </p>
        </Section>

        {/* Loop detail */}
        {sym.loop && (
          <Section title="Loop anatomy" icon={<Repeat size={13} />}>
            <div className="space-y-1.5">
              <KV k="Kind" v={sym.loop.loopKind} />
              {sym.loop.init && <KV k="Init" v={sym.loop.init} mono />}
              {sym.loop.condition && <KV k="Condition" v={sym.loop.condition} mono />}
              {sym.loop.update && <KV k="Update" v={sym.loop.update} mono />}
              {sym.loop.iterable && <KV k="Iterates" v={sym.loop.iterable} mono />}
              <KV
                k="Exit"
                v={
                  sym.loop.condition
                    ? `when ${sym.loop.loopKind === 'while' ? '' : 'not ('}${sym.loop.condition}${sym.loop.loopKind === 'while' ? ' becomes false' : ')'}` !== 'when '
                      ? `when !(${sym.loop.condition})`
                      : 'on exit'
                    : 'on exit'
                }
                mono
              />
            </div>
          </Section>
        )}

        {/* Condition detail */}
        {sym.condition && (
          <Section title="Branch" icon={<GitBranch size={13} />}>
            <KV k="Kind" v={sym.condition.conditionKind} />
            {sym.condition.test && <KV k="Test" v={sym.condition.test} mono />}
          </Section>
        )}

        {/* Pointer / reference detail (C / C++) */}
        {(sym.kind === 'pointer' || sym.kind === 'reference') && (
          <Section title={sym.kind === 'pointer' ? 'Pointer' : 'Reference'} icon={<Crosshair size={13} />}>
            <p className="text-[12.5px] leading-relaxed text-slate-300">
              {sym.kind === 'pointer'
                ? 'This symbol holds the address of another variable. The link is a static, declarative relation — dereferenced values at runtime are not resolved by this analyzer.'
                : 'This symbol is an alias to another variable (C++ reference). The link is a static relation.'}
            </p>
          </Section>
        )}

        {/* Borrow detail (Rust) — honest, not "valid" */}
        {sym.kind === 'borrow' && (
          <Section title="Borrow" icon={<Crosshair size={13} />}>
            <p className="text-[12.5px] leading-relaxed text-slate-300">
              A borrow expression was detected statically (a reference to another value). Borrow-checker validity
              {sym.metadata?.note ? ` (${String(sym.metadata.note)})` : ''} is not asserted by this analyzer — only the
              syntactic borrow relation is shown.
            </p>
          </Section>
        )}

        {/* Concurrency detail (Go goroutine / Java thread / C# Task) */}
        {sym.kind === 'concurrency' && project && (
          <Section title="Concurrency" icon={<Repeat size={13} />}>
            <p className="text-[12.5px] leading-relaxed text-slate-300">
              A concurrency primitive. Spawned tasks ({project.edges.filter((e) => e.kind === 'spawns' && e.source === sym.id).length}) run
              independently; actual scheduling and shared-memory safety are runtime concerns not modeled here.
            </p>
          </Section>
        )}

        {/* Structural / semantic relations (inherits, implements, pointer-to, borrow-of, spawns, await, defines-type) */}
        {project && <RelatedEdges sym={sym} project={project} onSelect={(id) => setSelectedNodeId(id)} />}

        {/* Complexity */}
        {sym.complexity && (
          <Section title="Complexity" icon={<AlertTriangle size={13} />}>
            <div className="flex items-center gap-2">
              <ComplexityBadge rating={sym.complexity.rating} />
              <span className="text-[11px] text-slate-400">
                cognitive {sym.complexity.cognitive}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
              <Stat label="Cyclomatic" value={sym.complexity.cyclomatic} />
              <Stat label="Branches" value={sym.complexity.branches} />
              <Stat label="Loops" value={sym.complexity.loops} />
              <Stat label="Calls" value={sym.complexity.calls} />
              <Stat label="Nesting" value={sym.complexity.maxNesting} />
              <Stat label="LOC" value={sym.complexity.loc} />
            </div>
          </Section>
        )}

        {/* Callers / Callees */}
        <Section title="Callers" icon={<ArrowLeft size={13} />}>
          {relations && relations.callers.length ? (
            <div className="flex flex-wrap gap-1.5">
              {relations.callers.map((c) => (
                <RelChip key={c.id} sym={c} color={NODE_COLORS.function} onClick={() => setSelectedNodeId(c.id)} />
              ))}
            </div>
          ) : (
            <Empty text="No static callers found." />
          )}
        </Section>

        <Section title="Calls" icon={<ArrowRight size={13} />}>
          {relations && relations.callees.length ? (
            <div className="flex flex-wrap gap-1.5">
              {relations.callees.map((c) => (
                <RelChip key={c.id} sym={c} color={NODE_COLORS.call} onClick={() => setSelectedNodeId(c.id)} />
              ))}
            </div>
          ) : (
            <Empty text="Calls no known functions." />
          )}
        </Section>

        {/* Data flow */}
        {(relations && (relations.dataFrom.length || relations.dataTo.length)) && (
          <Section title="Data flow" icon={<GitFork size={13} />}>
            {relations.dataFrom.length > 0 && (
              <div className="mb-1.5">
                <div className="mb-1 text-[10px] text-slate-500">Comes from</div>
                <div className="flex flex-wrap gap-1.5">
                  {relations.dataFrom.map((c) => (
                    <RelChip key={c.id} sym={c} color={NODE_COLORS['data-flow']} onClick={() => setSelectedNodeId(c.id)} />
                  ))}
                </div>
              </div>
            )}
            {relations.dataTo.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] text-slate-500">Flows to</div>
                <div className="flex flex-wrap gap-1.5">
                  {relations.dataTo.map((c) => (
                    <RelChip key={c.id} sym={c} color={NODE_COLORS['data-flow']} onClick={() => setSelectedNodeId(c.id)} />
                  ))}
                </div>
              </div>
            )}
          </Section>
        )}

        {sym.isRecursive && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-plasma-pink/40 bg-plasma-pink/10 px-3 py-2 text-[12px] text-plasma-pink">
            <Repeat size={14} /> This function is recursive (calls itself).
          </div>
        )}
      </div>

      <div className="border-t border-space-700 p-3">
        <div className="flex gap-2">
          <button
            onClick={goToSource}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-space-700 px-3 py-2 text-[12px] font-medium text-slate-200 hover:bg-space-600"
          >
            <FileCode2 size={13} /> Go to source
          </button>
          <button
            onClick={() => setFocusScopeId(focusScopeId === sym.id ? null : sym.id)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-space-600 px-3 py-2 text-[12px] text-slate-300 hover:bg-space-700"
          >
            {focusScopeId === sym.id ? <EyeOff size={13} /> : <Eye size={13} />}
            Focus
          </button>
        </div>
      </div>
    </div>
  );
}

function MetaRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[12px]">
      <span className="text-slate-500">{icon}</span>
      <span className="w-14 text-slate-500">{label}</span>
      <span className="truncate font-mono text-slate-300" title={value}>{value}</span>
    </div>
  );
}

function RelatedEdges({ sym, project, onSelect }: { sym: CodeSymbol; project: CodeProject; onSelect: (id: string) => void }) {
  const rels: { label: string; color: string; syms: CodeSymbol[] }[] = [];
  const kinds: { kind: EdgeKind; label: string; color: string }[] = [
    { kind: 'inherits', label: 'Inherits', color: NODE_COLORS.class },
    { kind: 'implements', label: 'Implements', color: NODE_COLORS.class },
    { kind: 'defines-type', label: 'Defines type', color: NODE_COLORS.class },
    { kind: 'pointer-to', label: 'Points to', color: NODE_COLORS.variable },
    { kind: 'borrow-of', label: 'Borrows', color: NODE_COLORS.variable },
    { kind: 'spawns', label: 'Spawns', color: NODE_COLORS.external },
    { kind: 'await', label: 'Awaits', color: NODE_COLORS.external },
  ];
  for (const { kind, label, color } of kinds) {
    const syms = project.edges
      .filter((e) => e.kind === kind && e.source === sym.id)
      .map((e) => project.symbols.get(e.target))
      .filter((s): s is CodeSymbol => !!s);
    if (syms.length) rels.push({ label, color, syms });
  }
  if (!rels.length) return null;
  return (
    <>
      {rels.map((r) => (
        <Section key={r.label} title={r.label} icon={<Crosshair size={13} />}>
          <div className="flex flex-wrap gap-1.5">
            {r.syms.map((c) => (
              <RelChip key={c.id} sym={c} color={r.color} onClick={() => onSelect(c.id)} />
            ))}
          </div>
        </Section>
      ))}
    </>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mb-3 border-t border-space-800 pt-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {icon} {title}
      </div>
      {children}
    </div>
  );
}

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex gap-2 text-[12px]">
      <span className="w-16 shrink-0 text-slate-500">{k}</span>
      <span className={`text-slate-300 ${mono ? 'font-mono' : ''}`}>{v}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-space-800 px-2 py-1">
      <div className="text-[14px] font-semibold text-slate-200">{value}</div>
      <div className="text-[9px] uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  );
}

function ComplexityBadge({ rating }: { rating: string }) {
  const map: Record<string, { c: string; t: string }> = {
    low: { c: '#46f0a0', t: 'Low' },
    moderate: { c: '#38e8ff', t: 'Moderate' },
    high: { c: '#ffc24b', t: 'High' },
    severe: { c: '#ff5d6c', t: 'Severe' },
  };
  const m = map[rating] ?? map.low;
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
      style={{ background: `${m.c}22`, color: m.c, border: `1px solid ${m.c}55` }}
    >
      {m.t}
    </span>
  );
}

function RelChip({ sym, color, onClick }: { sym: CodeSymbol; color: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
      style={{ background: `${color}1a`, color, border: `1px solid ${color}33` }}
    >
      {sym.name}
    </button>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="text-[11px] italic text-slate-600">{text}</div>;
}

function defaultExplanation(sym: CodeSymbol): string {
  return `${sym.kind} "${sym.name}" defined at line ${sym.range.lineStart}.`;
}
