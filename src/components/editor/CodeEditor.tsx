import { useMemo, useCallback, useEffect, useRef } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { rust } from '@codemirror/lang-rust';
import { go } from '@codemirror/lang-go';
import { StreamLanguage } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  EditorView,
  Decoration,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { StateField, StateEffect, RangeSetBuilder, Transaction } from '@codemirror/state';
import { useStore } from '@/store';
import { defaultLightThemeOption } from '@uiw/react-codemirror';
import { SUPPORTED_LANGUAGES } from '@/analysis/language/detect';
import { LANGUAGE_REGISTRY } from '@/analysis/language/registry';

/** Colours assembly of any syntax; the parser does the real reading. */
const assembly = StreamLanguage.define<{ inBlock: boolean; seenWord: boolean }>({
  name: 'assembly',
  startState: () => ({ inBlock: false, seenWord: false }),
  token(stream, state) {
    if (stream.sol()) state.seenWord = false;
    if (state.inBlock) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inBlock = false;
      } else stream.skipToEnd();
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('/*')) {
      state.inBlock = true;
      return 'comment';
    }
    if (stream.match(/^(?:;|\/\/|#(?![-\w])|@\s).*/)) return 'comment';
    if (stream.match(/^"(?:\\.|[^"\\])*"?|^'(?:\\.|[^'\\])*'?/)) return 'string';
    if (stream.match(/^[#$]?-?(?:0x[\da-f]+|\d[\da-f]*h?)\b/i)) return 'number';
    if (stream.match(/^[\w.$?@%]+:/)) return 'labelName';
    if (stream.match(/^%?(?:[er]?[abcd]x|[er]?[sd]i|[er]?[sbi]p|[abcd][lh]|r\d+[dwb]?|[xyz]mm\d+|[wxvqst]\d+|a\d|lr|ra|pc|zero|[wx]zr)\b/i)) return 'variableName.special';
    if (!state.seenWord && stream.match(/^[.%#]\w+/)) {
      state.seenWord = true;
      return 'meta';
    }
    if (stream.match(/^[A-Za-z_.$][\w.$]*/)) {
      const first = !state.seenWord;
      state.seenWord = true;
      return first ? 'keyword' : 'variableName';
    }
    stream.next();
    return null;
  },
});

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
    // The range comes from the last analysis; the text may have shrunk since.
    if (range.start > tr.state.doc.length) return Decoration.none;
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

// ---------------------------------------------------------------------------
// Inline "ghost text" autocomplete
//
// After the cursor sits at the end of a word of 3+ letters, we look for the most
// likely full word (from the document's own tokens + language keywords) that
// starts the same way and render the remaining letters as a faint preview right
// after the cursor. Pressing Shift accepts the preview; any other key leaves it
// alone so the user can keep typing their own word.
// ---------------------------------------------------------------------------

type Ghost = { from: number; text: string } | null;

const KEYWORDS: Record<string, string[]> = {
  javascript: [
    'const', 'let', 'var', 'function', 'return', 'await', 'async', 'import', 'export',
    'default', 'class', 'extends', 'new', 'this', 'typeof', 'instanceof', 'switch',
    'case', 'break', 'continue', 'for', 'while', 'do', 'try', 'catch', 'finally',
    'throw', 'void', 'null', 'undefined', 'number', 'string', 'boolean', 'object',
    'Promise', 'Array', 'Map', 'Set', 'console', 'document', 'window', 'interface', 'type',
  ],
  python: [
    'def', 'return', 'class', 'import', 'from', 'with', 'for', 'while', 'if', 'elif',
    'else', 'try', 'except', 'finally', 'raise', 'lambda', 'yield', 'async', 'await',
    'None', 'True', 'False', 'and', 'or', 'not', 'in', 'is', 'pass', 'break', 'continue',
    'print', 'range', 'len', 'self', 'list', 'dict', 'str', 'int', 'float',
  ],
  c: [
    'int', 'char', 'float', 'double', 'void', 'long', 'short', 'unsigned', 'signed',
    'struct', 'enum', 'union', 'const', 'static', 'extern', 'sizeof', 'return', 'if',
    'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'goto', 'typedef',
    'printf', 'scanf', 'malloc', 'free', 'NULL', 'true', 'false',
  ],
  cpp: [
    'int', 'char', 'float', 'double', 'void', 'bool', 'long', 'short', 'unsigned',
    'struct', 'class', 'enum', 'union', 'namespace', 'template', 'typename', 'const',
    'static', 'virtual', 'public', 'private', 'protected', 'return', 'if', 'else',
    'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'delete',
    'std', 'cout', 'cin', 'vector', 'string', 'nullptr', 'auto',
  ],
  java: [
    'public', 'private', 'protected', 'static', 'final', 'abstract', 'class', 'interface',
    'void', 'int', 'long', 'double', 'float', 'boolean', 'char', 'String', 'return', 'if',
    'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'extends',
    'implements', 'import', 'package', 'try', 'catch', 'finally', 'throw', 'throws',
    'System', 'null', 'true', 'false',
  ],
  go: [
    'package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface', 'map',
    'chan', 'go', 'defer', 'return', 'if', 'else', 'for', 'range', 'switch', 'case',
    'break', 'continue', 'select', 'fallthrough', 'make', 'new', 'append', 'len', 'cap',
    'nil', 'true', 'false', 'string', 'int', 'bool', 'error',
  ],
  rust: [
    'fn', 'let', 'mut', 'pub', 'struct', 'enum', 'trait', 'impl', 'mod', 'use', 'type',
    'match', 'if', 'else', 'for', 'while', 'loop', 'return', 'async', 'await', 'move',
    'ref', 'self', 'Self', 'crate', 'super', 'Vec', 'Option', 'Result', 'Box', 'Some',
    'None', 'Ok', 'Err', 'String', 'true', 'false', 'println', 'panic', 'unsafe',
  ],
  csharp: [
    'using', 'namespace', 'public', 'private', 'protected', 'internal', 'static', 'readonly',
    'virtual', 'override', 'abstract', 'sealed', 'class', 'interface', 'struct', 'enum',
    'void', 'int', 'long', 'double', 'float', 'bool', 'string', 'var', 'return', 'if',
    'else', 'for', 'while', 'foreach', 'do', 'switch', 'case', 'break', 'continue', 'new',
    'async', 'await', 'Task', 'null', 'true', 'false', 'get', 'set',
  ],
  assembly: [
    'section', 'global', 'extern', 'syscall', 'call', 'push', 'pop', 'mov', 'movzx', 'lea',
    'add', 'sub', 'imul', 'idiv', 'inc', 'dec', 'cmp', 'test', 'xor', 'and', 'jmp', 'ret',
    'eax', 'ebx', 'ecx', 'edx', 'rax', 'rbx', 'rcx', 'rdx', 'rsi', 'rdi', 'rsp', 'rbp',
  ],
};

// Cache the word-frequency map per document so we don't re-scan on every keystroke.
let dictCacheDoc: unknown = null;
let dictCacheLang = '';
let dictCache: Map<string, number> | null = null;

function getDict(doc: { toString(): string }, language: string): Map<string, number> {
  if (dictCacheDoc === doc && dictCacheLang === language && dictCache) return dictCache;
  const counts = new Map<string, number>();
  const text = doc.toString();
  const re = /[A-Za-z_$][A-Za-z0-9_$]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const w = m[0];
    if (w.length >= 3) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  for (const kw of KEYWORDS[language] ?? KEYWORDS.javascript) {
    if (kw.length >= 3) counts.set(kw, Math.max(counts.get(kw) ?? 0, 1));
  }
  dictCacheDoc = doc;
  dictCacheLang = language;
  dictCache = counts;
  return counts;
}

function computeGhost(doc: any, pos: number): Ghost {
  const line = doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const m = before.match(/[A-Za-z_$][A-Za-z0-9_$]*$/);
  if (!m) return null;
  const partial = m[0];
  if (partial.length < 3) return null;
  // Don't suggest in the middle of an existing word.
  const after = doc.sliceString(pos, pos + 1);
  if (after && /[A-Za-z0-9_$]/.test(after)) return null;

  const language = useStore.getState().language;
  const counts = getDict(doc, language);
  let best: string | null = null;
  let bestScore = -Infinity;
  for (const [w, c] of counts) {
    if (w.startsWith(partial) && w.length > partial.length) {
      // Prefer frequent words, then shorter completions.
      const score = c * 1000 - w.length;
      if (score > bestScore) {
        bestScore = score;
        best = w;
      }
    }
  }
  if (!best) return null;
  return { from: pos, text: best.slice(partial.length) };
}

class GhostWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: GhostWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-ghost-text';
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

function ghostDeco(g: { from: number; text: string }) {
  return Decoration.set([
    Decoration.widget({ widget: new GhostWidget(g.text), side: 1 }).range(g.from),
  ]);
}

const ghostField = StateField.define<Ghost>({
  create() {
    return null;
  },
  update(value, tr) {
    const sel = tr.state.selection.main;
    if (!sel.empty) return null;
    const g = computeGhost(tr.state.doc, sel.from);
    if (!g && !value) return null;
    if (g && value && g.text === value.text && g.from === value.from) return value;
    return g;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => (v ? ghostDeco(v) : Decoration.none)),
});

/** Accept the visible ghost text when Shift is pressed (but let Shift+letter pass through). */
const acceptGhostOnShift = EditorView.domEventHandlers({
  keydown(e, view) {
    if (e.key === 'Shift' && !e.repeat) {
      const g = view.state.field(ghostField, false);
      if (g && g.text) {
        e.preventDefault();
        view.dispatch({
          changes: { from: g.from, insert: g.text },
          selection: { anchor: g.from + g.text.length },
        });
        return true;
      }
    }
    return false;
  },
});

export function CodeEditor({ onChange }: { onChange?: (code: string) => void }) {
  const code = useStore((s) => s.code);
  const language = useStore((s) => s.language);
  const activeFileName = useStore((s) => s.activeFileName);
  const project = useStore((s) => s.project);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);
  const fontSize = useStore((s) => s.settings.codeFontSize);
  const editorTheme = useStore((s) => s.settings.theme);

  const cmRef = useRef<ReactCodeMirrorRef>(null);

  const extensions = useMemo(() => {
    const langExt =
      language === 'python'
        ? python()
        : language === 'c' || language === 'cpp' || language === 'csharp'
          ? cpp()
          : language === 'java'
            ? java()
            : language === 'rust'
              ? rust()
              : language === 'go'
                ? go()
                : language === 'assembly'
                ? assembly
                : javascript({ jsx: true, typescript: language === 'typescript' });
    return [
      langExt,
      EditorView.lineWrapping,
      highlightField,
      ghostField,
      acceptGhostOnShift,
    ];
  }, [language]);

  const onLanguageChange = useCallback(
    (next: string) => {
      const name = useStore.getState().activeFileName;
      const ext =
        next === 'python' ? '.py'
          : next === 'json' ? '.json'
          : next === 'typescript' ? '.ts'
          : next === 'c' ? '.c'
          : next === 'cpp' ? '.cpp'
          : next === 'java' ? '.java'
          : next === 'go' ? '.go'
          : next === 'rust' ? '.rs'
          : next === 'csharp' ? '.cs'
          : next === 'assembly' ? '.asm'
          : '.js';
      const base = name.replace(/\.(js|jsx|ts|tsx|mjs|cjs|py|json|c|h|cpp|cc|cxx|hpp|hxx|java|go|rs|cs|asm|s|nasm|masm)$/i, '') || 'main';
      const current = useStore.getState().files;
      let newName = base + ext;
      for (let n = 2; current.some((f) => f.path === newName && f.path !== name); n++) newName = `${base}-${n}${ext}`;
      const updated = current.map((f) =>
        f.path === name ? { ...f, name: newName, path: newName, language: next } : f,
      );
      useStore.setState({ files: updated, activeFileName: newName, language: next });
      // Re-run analysis through the existing onChange flow (language is now
      // derived from the renamed extension, so detection agrees with the choice).
      onChange?.(useStore.getState().code);
    },
    [onChange],
  );

  /** The selection the editor itself made, which must not scroll the text under the caret. */
  const ownSelection = useRef<string | null>(null);

  useEffect(() => {
    const view = cmRef.current?.view;
    const sym = selectedNodeId ? project?.symbols.get(selectedNodeId) : undefined;
    if (sym && sym.file !== activeFileName) {
      // Selected in the graph, but it lives in another file: open that one.
      const file = useStore.getState().files.find((f) => f.path === sym.file);
      if (file) useStore.setState({ activeFileName: file.name, language: file.language, code: file.source });
      return;
    }
    if (!view) return;
    if (!sym) {
      view.dispatch({ effects: setHighlight.of(null) });
      return;
    }
    const effects: StateEffect<unknown>[] = [setHighlight.of({ start: sym.range.start, end: sym.range.end })];
    if (ownSelection.current !== sym.id && sym.range.start <= view.state.doc.length) {
      effects.push(EditorView.scrollIntoView(sym.range.start, { y: 'start', yMargin: 60 }));
    }
    view.dispatch({ effects });
  }, [selectedNodeId, project, activeFileName]);

  // Two-way sync: clicking a line in the editor selects the deepest symbol there.
  const onUpdate = useCallback(
    (vu: ViewUpdate) => {
      // Only the user moving the caret counts. Loading another file moves it too, and
      // while typing the known ranges no longer match the text.
      if (!project || vu.docChanged || !vu.selectionSet) return;
      if (!vu.transactions.some((t) => t.annotation(Transaction.userEvent)?.startsWith('select'))) return;
      const offset = vu.state.selection.main.from;
      let best: { id: string; size: number } | null = null;
      for (const sym of project.symbols.values()) {
        if (sym.file === activeFileName && sym.range.start <= offset && offset <= sym.range.end) {
          const size = sym.range.end - sym.range.start;
          if (!best || size < best.size) best = { id: sym.id, size };
        }
      }
      if (best && best.id !== selectedNodeId) {
        ownSelection.current = best.id;
        setSelectedNodeId(best.id);
      }
    },
    [project, selectedNodeId, activeFileName, setSelectedNodeId],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-space-700 px-3 py-1.5">
        <div className="flex items-center gap-2 text-[12px] text-slate-300">
          <span className="font-mono text-slate-200">{activeFileName}</span>
          <select
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="rounded border border-space-600 bg-space-800 px-1.5 py-0.5 text-[10px] tracking-wide text-slate-300 outline-none hover:border-space-500 focus:border-plasma-blue"
            title="Select language"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_REGISTRY[lang]?.displayName ?? lang}
              </option>
            ))}
          </select>
        </div>
        <span className="text-[10px] text-slate-500">{code.split('\n').length} lines</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <CodeMirror
          ref={cmRef}
          value={code}
          theme={editorTheme === 'light' ? defaultLightThemeOption : oneDark}
          extensions={extensions}
          onChange={onChange}
          height="100%"
          basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true, autocompletion: false }}
          style={{ height: '100%', fontSize: `${fontSize}px` }}
          onUpdate={onUpdate}
        />
      </div>
    </div>
  );
}
