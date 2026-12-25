import { useEffect, useRef } from 'react';
import { useEscape } from '@/hooks/useEscape';
import { Image, FileJson, Download } from 'lucide-react';

/** Dropdown menu for export options (PNG of the graph / JSON of the analysis). */
export function ExportMenu({ anchor, onClose, onPick }: {
  anchor: DOMRect;
  onClose: () => void;
  onPick: (kind: 'png' | 'json') => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [onClose]);

  const top = Math.min(anchor.bottom + 6, window.innerHeight - 120);
  const left = Math.min(anchor.right - 160, window.innerWidth - 170);

  return (
    <div
      ref={ref}
      className="fixed z-50 w-[160px] rounded-lg border border-space-600 bg-space-850 p-1 shadow-glow"
      style={{ top, left }}
    >
      <button
        onClick={() => onPick('png')}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[12px] text-slate-200 hover:bg-space-700"
      >
        <Image size={14} className="text-plasma-blue" /> Export PNG
      </button>
      <button
        onClick={() => onPick('json')}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[12px] text-slate-200 hover:bg-space-700"
      >
        <FileJson size={14} className="text-plasma-green" /> Export JSON
      </button>
      <div className="mt-1 flex items-center gap-1.5 px-2.5 py-1 text-[10px] text-slate-600">
        <Download size={11} /> Graph image & full IR
      </div>
    </div>
  );
}
