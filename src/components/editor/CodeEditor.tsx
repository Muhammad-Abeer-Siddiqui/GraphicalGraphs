import { useMemo, useCallback, useEffect, useRef } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, Decoration, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { StateField, StateEffect, RangeSetBuilder } from '@codemirror/state';
import { useStore } from '@/store';

/** Effect carrying the currently highlighted symbol range (start/end char offsets). */
const setHighlight = StateEffect.define<{ start: number; end: number } | null>();

const lineDeco = Decoration.line({
  attributes: {
    style: 'background: rgba(77,125,255,0.16); box-shadow: inset 3px 0 0 #4d7dff;',
  },
});

/** Highlights the lines of the symbol referenced by the latest setHighlight effect. */
const highlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(deco, tr) {
    const eff = tr.effects.find((e) => e.is(setHighlight));
    if (!eff) return deco.map(tr.changes);
    const range = eff.value;
    if (!range) return Decoration.none;
    const lineStart = tr.state.doc.lineAt(range.start);
    const lineEnd = tr.state.doc.lineAt(Math.min(range.end, tr.state.doc.length));
    const builder = new RangeSetBuilder<Decoration>();
    for (let n = lineStart.number; n <= lineEnd.number; n++) {
      const line = tr.state.doc.line(n);
      builder.add(line.from, line.from, lineDeco);
    }
    return builder.finish();
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function CodeEditor({ onChange }: { onChange?: (code: string) => void }) {
  const code = useStore((s) => s.code);
  const language = useStore((s) => s.language);
  const activeFileName = useStore((s) => s.activeFileName);
  const setCode = useStore((s) => s.setCode);
  const project = useStore((s) => s.project);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);
  const fontSize = useStore((s) => s.settings.codeFontSize);

  const cmRef = useRef<ReactCodeMirrorRef>(null);

  const extensions = useMemo(() => {
    const langExt =
      language === 'python'
        ? python()
        : javascript({ jsx: true, typescript: language === 'typescript' });
    return [langExt, EditorView.lineWrapping, highlightField];
  }, [language]);

  // Push the selected symbol's range into the editor whenever selection changes.
  useEffect(() => {
    const view = cmRef.current?.view;
    if (!view || !project || !selectedNodeId) {
      view?.dispatch({ effects: setHighlight.of(null) });
      return;
    }
    const sym = project.symbols.get(selectedNodeId);
    if (!sym) {
      view.dispatch({ effects: setHighlight.of(null) });
      return;
    }
    view.dispatch({ effects: setHighlight.of({ start: sym.range.start, end: sym.range.end }) });
  }, [selectedNodeId, project]);

  // Two-way sync: clicking a line in the editor selects the deepest symbol there.
  const onUpdate = useCallback(
    (vu: ViewUpdate) => {
      if (!project) return;
      if (!vu.docChanged && !vu.selectionSet) return;
      const offset = vu.state.selection.main.from;
      let best: { id: string; size: number } | null = null;
      for (const sym of project.symbols.values()) {
        if (sym.range.start <= offset && offset <= sym.range.end) {
          const size = sym.range.end - sym.range.start;
          if (!best || size < best.size) {
            best = { id: sym.id, size };
          }
        }
      }
      if (best && best.id !== selectedNodeId) {
        setSelectedNodeId(best.id);
      }
    },
    [project, selectedNodeId, setSelectedNodeId],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-space-700 px-3 py-1.5">
        <div className="flex items-center gap-2 text-[12px] text-slate-300">
          <span className="font-mono text-slate-200">{activeFileName}</span>
          <span className="rounded bg-space-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">
            {language}
          </span>
        </div>
        <span className="text-[10px] text-slate-500">{code.split('\n').length} lines</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          ref={cmRef}
          value={code}
          theme={oneDark}
          extensions={extensions}
          onChange={(val) => {
            setCode(val);
            onChange?.(val);
          }}
          basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true, autocompletion: false }}
          style={{ height: '100%', fontSize: `${fontSize}px` }}
          onUpdate={onUpdate}
        />
      </div>
    </div>
  );
}
