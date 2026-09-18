import { useRef } from 'react';
import { FileCode2, Upload, X } from 'lucide-react';
import { useStore } from '@/store';

export function FileExplorer({ onSwitch, onAdd, onRemove }: { onSwitch: (name: string) => void; onAdd: (files: { name: string; source: string }[]) => void; onRemove: (path: string) => void }) {
  const files = useStore((s) => s.files);
  const activeFileName = useStore((s) => s.activeFileName);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = (list: FileList | null) => {
    if (!list) return;
    const reads: Promise<{ name: string; source: string }>[] = [];
    for (const f of Array.from(list)) {
      reads.push(
        new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve({ name: f.name, source: String(r.result ?? '') });
          r.onerror = () => resolve({ name: f.name, source: '' });
          r.readAsText(f);
        }),
      );
    }
    Promise.all(reads).then((parsed) => {
      const valid = parsed.filter((p) => p.source.length > 0);
      if (valid.length) onAdd(valid);
    });
  };

  return (
    <div className="flex min-h-0 flex-col border-b border-space-700 bg-space-900/50">
      <div className="flex items-center justify-between px-3 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Files {files.length > 0 && <span className="text-slate-600">({files.length})</span>}
        </span>
        <button
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1 rounded-md border border-space-600 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-space-700"
          title="Add files"
        >
          <Upload size={11} /> Add
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.json,.c,.h,.cpp,.cc,.cxx,.hpp,.hxx,.java,.go,.rs,.cs"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <div className="max-h-32 overflow-y-auto px-1.5 pb-1.5">
        {files.map((f) => (
          <button
            key={f.path}
            onClick={() => onSwitch(f.name)}
            className={`group flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[12px] transition-colors ${
              f.name === activeFileName ? 'bg-plasma-blue/15 text-plasma-blue' : 'text-slate-300 hover:bg-space-700'
            }`}
          >
            <FileCode2 size={12} className="shrink-0 opacity-70" />
            <span className="truncate font-mono">{f.name}</span>
            {files.length > 0 && (
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(f.path);
                }}
                className="ml-auto hidden rounded px-1 text-slate-500 hover:text-plasma-pink group-hover:block"
                title="Remove file"
              >
                <X size={11} />
              </span>
            )}
          </button>
        ))}
        {files.length === 0 && (
          <div className="px-2 py-2 text-[11px] text-slate-600">No files loaded.</div>
        )}
      </div>
    </div>
  );
}
