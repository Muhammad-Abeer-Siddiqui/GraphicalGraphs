import { useRef, useState } from 'react';
import { Play, Github, Boxes, Sparkles, Workflow, GitBranch, Layers, Upload, FileCode2 } from 'lucide-react';
import type { SampleProject } from '@/samples';
import { SAMPLES } from '@/samples';
import { LANGUAGE_REGISTRY } from '@/analysis/language/registry';

const TAB_ORDER = ['javascript', 'typescript', 'python', 'c', 'cpp', 'java', 'go', 'rust', 'csharp', 'assembly', 'json'] as const;

export function Landing({ onPick, onClose, onFiles }: { onPick: (s: SampleProject) => void; onClose: () => void; onFiles: (files: { name: string; source: string }[]) => void }) {
  const [tab, setTab] = useState<string>('javascript');
  const inputRef = useRef<HTMLInputElement>(null);
  const samples = SAMPLES.filter((s) => s.language === tab);

  const handleFiles = (list: FileList | null) => {
    if (!list) return;
    const reads = Array.from(list).map(
      (f) =>
        new Promise<{ name: string; source: string }>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve({ name: f.name, source: String(r.result ?? '') });
          r.onerror = () => resolve({ name: f.name, source: '' });
          r.readAsText(f);
        }),
    );
    Promise.all(reads).then((parsed) => {
      const valid = parsed.filter((p) => p.source.length > 0);
      if (valid.length) onFiles(valid);
    });
  };

  return (
    <div className="cosmic-bg relative flex h-full flex-col overflow-y-auto">
      <div className="grid-overlay pointer-events-none absolute inset-0 opacity-40" />

      <header className="relative z-10 flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-plasma-blue to-plasma-violet text-white shadow-glow">
            <Play size={16} />
          </div>
          <span className="text-[18px] font-semibold tracking-tight text-slate-100">
            CodeMind<span className="text-plasma-blue">3D</span>
          </span>
        </div>
        <a
          href="https://github.com/Muhammad-Abeer-Siddiqui/GraphicalGraphs"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 rounded-lg border border-space-600 px-3 py-1.5 text-[12px] text-slate-300 hover:bg-space-700"
        >
          <Github size={14} /> Source
        </a>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center px-6 pt-10 text-center">
        <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-plasma-violet/30 bg-plasma-violet/10 px-3 py-1 text-[11px] text-plasma-violet">
          <Sparkles size={12} /> Entirely client-side · No API keys · Open source
        </div>
        <h1 className="text-balance text-5xl font-bold leading-[1.05] tracking-tight text-slate-50">
          Stop reading code.<br />
          <span className="bg-gradient-to-r from-plasma-blue via-plasma-violet to-plasma-pink bg-clip-text text-transparent">
            See it.
          </span>
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-400">
          Paste any source file and watch it turn into an interactive map of functions, calls, loops,
          data flow, and execution — analyzed in your browser, instantly. Supports JavaScript, TypeScript,
          Python, C, C++, Java, Go, Rust, C#, Assembly, and JSON.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
          {[
            { icon: <Boxes size={14} />, label: 'Call graphs' },
            { icon: <Workflow size={14} />, label: 'Control flow' },
            { icon: <GitBranch size={14} />, label: 'Data flow' },
            { icon: <Layers size={14} />, label: 'Abstraction levels' },
          ].map((f) => (
            <span key={f.label} className="flex items-center gap-1.5 rounded-full bg-space-800/80 px-3 py-1.5 text-[12px] text-slate-300">
              {f.icon} {f.label}
            </span>
          ))}
        </div>

        <div className="mt-9 w-full">
          <div className="mb-3 flex items-center justify-center gap-2 text-[12px] text-slate-500">
            <span>Try an example</span>
            <div className="flex max-w-2xl flex-wrap justify-center gap-1">
              {TAB_ORDER.map((lang) => (
                <button
                  key={lang}
                  onClick={() => setTab(lang)}
                  className={`rounded px-2 py-0.5 ${tab === lang ? 'bg-plasma-blue/20 text-plasma-blue' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  {LANGUAGE_REGISTRY[lang].displayName}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {samples.map((s) => (
              <button
                key={s.id}
                onClick={() => onPick(s)}
                className="group glass rounded-xl p-3 text-left transition-all hover:-translate-y-0.5 hover:border-plasma-blue/40 hover:shadow-glow"
              >
                <div className="mb-1 text-[13px] font-medium text-slate-100 group-hover:text-plasma-blue">{s.title}</div>
                <div className="text-[11px] leading-snug text-slate-500">{s.description}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onClose}
            className="rounded-lg border border-space-600 px-4 py-2 text-[12px] text-slate-400 hover:bg-space-700"
          >
            Or start from a blank editor →
          </button>
          <button
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-plasma-blue/40 bg-plasma-blue/10 px-4 py-2 text-[12px] font-medium text-plasma-blue hover:bg-plasma-blue/20"
          >
            <Upload size={14} /> Upload files
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.json,.c,.h,.cpp,.cc,.cxx,.hpp,.hxx,.java,.go,.rs,.cs,.asm,.s,.S,.nasm,.masm"
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
          <FileCode2 size={12} /> 11 languages supported (JS, TS, Python, C, C++, Java, Go, Rust, C#, Assembly, JSON) — parsed entirely in your browser.
        </p>
      </main>

      <footer className="relative z-10 px-6 py-4 text-center text-[11px] text-slate-600">
        CodeMind 3D — built with React, Three.js, React Flow & Zustand. Your code never leaves the browser.
      </footer>
    </div>
  );
}
