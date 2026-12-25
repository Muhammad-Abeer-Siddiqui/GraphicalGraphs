import { describe, it, expect } from 'vitest';
import { resolveFileLanguage, runAnalysis } from '@/analysis/orchestrator';
import { analyzeFiles } from '@/analysis/buildIr';
import { DEFAULT_FILTERS } from '@/graph/graphBuilder';
import type { CodeProject, CodeSymbol, LanguageId } from '@/types/ir';
import type { GraphView } from '@/types/graph';

/*
 * Multi-file / mixed-language regression suite.
 *
 * The orchestrator used to resolve ONE language for the whole project (from the first
 * file's extension, or from a project-level override) and hand it to every file, so a
 * mixed project was parsed entirely by the first file's parser. These tests pin
 * per-file resolution, parser dispatch, file identity, and relationship scoping.
 */

const JS_MAIN = `import { add } from './lib';
import { thing } from './util';

function helper(x) {
  return x + 1;
}

function sum(a, b) {
  return helper(a) + add(a, b);
}
`;

const JS_LIB = `export function add(a, b) {
  return a + b;
}
`;

const PY_TOOL = `def helper(x):
    return x + 1


def main():
    return helper(2)
`;

const PY_UTIL = `def thing():
    return 42
`;

const C_MATH = `#include <stdio.h>

int add(int a, int b) {
  return a + b;
}

int main(void) {
  return add(1, 2);
}
`;

const JSON_PKG = `{
  "name": "demo",
  "version": "1.0.0"
}`;

interface MixedFile {
  name: string;
  path: string;
  source: string;
  language?: LanguageId;
}

const MIXED_FILES: MixedFile[] = [
  { name: 'main.js', path: 'main.js', source: JS_MAIN },
  { name: 'lib.js', path: 'lib.js', source: JS_LIB },
  { name: 'tool.py', path: 'tool.py', source: PY_TOOL },
  { name: 'util.py', path: 'util.py', source: PY_UTIL },
  { name: 'math.c', path: 'math.c', source: C_MATH },
  { name: 'pkg.json', path: 'pkg.json', source: JSON_PKG },
];

function analyze(
  files: MixedFile[],
  language?: LanguageId,
  view: GraphView = 'all',
): ReturnType<typeof runAnalysis> {
  return runAnalysis({ files, language }, view, DEFAULT_FILTERS, 4);
}

function fileOf(project: CodeProject, path: string) {
  const file = project.files.find((f) => f.path === path);
  expect(file, `project should contain ${path}`).toBeTruthy();
  return file!;
}

function symbolsOf(project: CodeProject, path: string): CodeSymbol[] {
  const file = fileOf(project, path);
  return file.symbols.map((id) => project.symbols.get(id)!);
}

function named(project: CodeProject, path: string, name: string): CodeSymbol {
  const sym = symbolsOf(project, path).find((s) => s.name === name);
  expect(sym, `expected '${name}' in ${path}`).toBeTruthy();
  return sym!;
}

function languageOf(project: CodeProject, path: string): LanguageId {
  return fileOf(project, path).language;
}

describe('per-file language resolution', () => {
  it('uses explicit file metadata over a conflicting extension', () => {
    const r = resolveFileLanguage({ name: 'data.py', path: 'data.py', source: 'x', language: 'javascript' });
    expect(r).toEqual({ language: 'javascript', via: 'explicit' });
  });

  it('does not let a project-level language override an extension', () => {
    const r = resolveFileLanguage({ name: 'tool.py', path: 'tool.py', source: 'x' }, 'javascript');
    expect(r).toEqual({ language: 'python', via: 'extension' });
  });

  it('falls back to content when the file has no usable extension', () => {
    const r = resolveFileLanguage({ name: 'snippet', path: 'snippet', source: PY_TOOL });
    expect(r).toEqual({ language: 'python', via: 'content' });
  });

  it('uses the project hint only as a last resort', () => {
    const r = resolveFileLanguage({ name: 'snippet', path: 'snippet', source: 'just words' }, 'rust');
    expect(r).toEqual({ language: 'rust', via: 'project' });
  });

  it('reports unknown when nothing identifies the language', () => {
    const r = resolveFileLanguage({ name: 'style.css', path: 'style.css', source: '.a { color: red; }' });
    expect(r).toEqual({ language: 'unknown', via: 'none' });
  });
});

describe('mixed-language project', () => {
  // A project-level JavaScript hint is deliberately supplied: it used to force the JS
  // parser onto every file, and must now be ignored wherever a file identifies itself.
  const { project, graph } = analyze(MIXED_FILES, 'javascript');

  it('keeps a distinct language for every file', () => {
    expect(project.files.map((f) => f.path)).toEqual([
      'main.js',
      'lib.js',
      'tool.py',
      'util.py',
      'math.c',
      'pkg.json',
    ]);
    expect(languageOf(project, 'main.js')).toBe('javascript');
    expect(languageOf(project, 'lib.js')).toBe('javascript');
    expect(languageOf(project, 'tool.py')).toBe('python');
    expect(languageOf(project, 'util.py')).toBe('python');
    expect(languageOf(project, 'math.c')).toBe('c');
    expect(languageOf(project, 'pkg.json')).toBe('json');
    // Project metadata summarises the project without changing any file's parser.
    expect(project.language).toBe('javascript');
  });

  it('dispatches each file to its own parser', () => {
    // JavaScript: functions, imports and call-expression symbols.
    const js = symbolsOf(project, 'main.js');
    expect(js.some((s) => s.kind === 'function' && s.name === 'sum')).toBe(true);
    expect(js.some((s) => s.kind === 'import' && s.name === './lib')).toBe(true);
    expect(js.some((s) => s.kind === 'expression' && s.name === 'helper(...)')).toBe(true);

    // Python: `def` functions, their own calls, no JS-style import symbols.
    const py = symbolsOf(project, 'tool.py');
    expect(py.filter((s) => s.kind === 'function').map((s) => s.name)).toEqual(
      expect.arrayContaining(['helper', 'main']),
    );
    expect(py.some((s) => s.kind === 'expression' && s.name === 'helper(...)')).toBe(true);
    expect(py.some((s) => s.kind === 'import' && s.name === './lib')).toBe(false);

    // C: functions with both parameters, and an #include import.
    const c = symbolsOf(project, 'math.c');
    const cAdd = named(project, 'math.c', 'add');
    expect(cAdd.kind).toBe('function');
    expect(c.filter((s) => s.kind === 'function').map((s) => s.name)).toEqual(
      expect.arrayContaining(['add', 'main']),
    );
    expect(c.some((s) => s.kind === 'import' && s.name === 'stdio.h')).toBe(true);
    expect(c.some((s) => s.kind === 'expression' && s.name === 'add(...)')).toBe(true);

    // JSON: object keys only — no functions, loops or conditions.
    const json = symbolsOf(project, 'pkg.json');
    expect(json.some((s) => s.kind === 'class' && s.name === 'root')).toBe(true);
    expect(json.some((s) => s.kind === 'variable' && s.name === 'name')).toBe(true);
    expect(json.some((s) => s.kind === 'function')).toBe(false);
    expect(json.some((s) => s.kind === 'condition')).toBe(false);
  });

  it('keeps file ids, symbol ids and source ranges per file', () => {
    const fileIds = project.files.map((f) => f.id);
    expect(new Set(fileIds).size).toBe(fileIds.length);

    const allSymbolIds = [...project.symbols.keys()];
    expect(new Set(allSymbolIds).size).toBe(allSymbolIds.length);

    for (const file of project.files) {
      const lineCount = file.source.split('\n').length;
      for (const id of file.symbols) {
        const sym = project.symbols.get(id)!;
        expect(sym.file, `symbol ${sym.name} belongs to ${file.path}`).toBe(file.path);
        expect(sym.range.start).toBeGreaterThanOrEqual(0);
        expect(sym.range.end).toBeLessThanOrEqual(file.source.length);
        expect(sym.range.lineStart).toBeGreaterThanOrEqual(1);
        expect(sym.range.lineEnd).toBeGreaterThanOrEqual(sym.range.lineStart);
        expect(sym.range.lineEnd).toBeLessThanOrEqual(lineCount);
      }
    }

    // Ranges point at the right text in the right file.
    const jsSum = named(project, 'main.js', 'sum');
    expect(JS_MAIN.slice(jsSum.range.start, jsSum.range.end)).toContain('sum');
    const pyMain = named(project, 'tool.py', 'main');
    expect(PY_TOOL.slice(pyMain.range.start, pyMain.range.end)).toContain('main');
    const jsonName = named(project, 'pkg.json', 'name');
    expect(JSON_PKG.slice(jsonName.range.start, jsonName.range.end)).toContain('name');
  });

  it('produces no diagnostics for well-formed mixed files', () => {
    for (const file of project.files) {
      expect(file.diagnostics.filter((d) => d.level === 'error'), file.path).toEqual([]);
    }
    expect(project.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
  });

  it('builds a graph over all files', () => {
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(graph.edges.length).toBeGreaterThan(0);
    const nodeFiles = new Set(graph.nodes.map((n) => n.file).filter(Boolean));
    for (const path of ['main.js', 'tool.py', 'math.c', 'pkg.json']) {
      expect(nodeFiles.has(path), `graph should include a node from ${path}`).toBe(true);
    }
  });

  it('does not merge same-named symbols from different languages', () => {
    const jsHelper = named(project, 'main.js', 'helper');
    const pyHelper = named(project, 'tool.py', 'helper');
    expect(jsHelper.id).not.toBe(pyHelper.id);
    expect(jsHelper.kind).toBe('function');
    expect(pyHelper.kind).toBe('function');
  });
});

describe('relationships stay inside their language boundary', () => {
  const { project } = analyze(MIXED_FILES, 'javascript');

  it('binds a call to the definition in its own language, not another file', () => {
    const jsSum = named(project, 'main.js', 'sum');
    const jsHelper = named(project, 'main.js', 'helper');
    const pyHelper = named(project, 'tool.py', 'helper');

    const calls = project.edges.filter((e) => e.kind === 'call' && e.source === jsSum.id);
    expect(calls.some((e) => e.target === jsHelper.id)).toBe(true);
    expect(calls.some((e) => e.target === pyHelper.id)).toBe(false);
  });

  it('never links a call to a definition written in another language', () => {
    const cAdd = named(project, 'math.c', 'add');
    const jsRootFile = project.symbols.get(named(project, 'main.js', 'sum').id)!;
    expect(jsRootFile.file).toBe('main.js');

    // `sum()` calls `add(a, b)`; the only `add` definition is in C, which must not
    // be wired up as a JavaScript call target.
    const callers = project.edges
      .filter((e) => e.kind === 'call' && e.target === cAdd.id)
      .map((e) => project.symbols.get(e.source)!.file);
    expect(callers).not.toContain('main.js');
    // C's own `main` does call it.
    expect(new Set(callers)).toEqual(new Set(['math.c']));
  });

  it('resolves imports only onto files of the same language', () => {
    const libImport = named(project, 'main.js', './lib');
    const utilImport = named(project, 'main.js', './util');
    const libFile = project.symbols.get(fileOf(project, 'lib.js').symbols[0])!;
    const utilFile = project.symbols.get(fileOf(project, 'util.py').symbols[0])!;

    expect(project.edges.some((e) => e.kind === 'imports' && e.source === libImport.id && e.target === libFile.id)).toBe(true);
    // `./util` exists, but only as Python: the JS import stays external.
    expect(project.edges.some((e) => e.kind === 'imports' && e.source === utilImport.id && e.target === utilFile.id)).toBe(false);
    expect(project.edges.some((e) => e.kind === 'imports' && e.source === utilImport.id && e.target === utilImport.id)).toBe(true);
  });
});

describe('explicit overrides and unusual files', () => {
  it('honours explicit metadata for an otherwise unknown extension', () => {
    const { project } = analyze([
      { name: 'notes.txt', path: 'notes.txt', source: PY_TOOL, language: 'python' },
      { name: 'snippet.txt', path: 'snippet.txt', source: JS_LIB, language: 'javascript' },
    ]);
    expect(languageOf(project, 'notes.txt')).toBe('python');
    expect(languageOf(project, 'snippet.txt')).toBe('javascript');
    expect(symbolsOf(project, 'notes.txt').some((s) => s.kind === 'function' && s.name === 'main')).toBe(true);
    expect(symbolsOf(project, 'snippet.txt').some((s) => s.kind === 'function' && s.name === 'add')).toBe(true);
  });

  it('parses by extension even when the content looks like another language', () => {
    const { project } = analyze([
      { name: 'script.py', path: 'script.py', source: 'function looksLikeJs() { return 1; }' },
    ]);
    expect(languageOf(project, 'script.py')).toBe('python');
    // The Python parser never produces a JS `function` symbol here.
    expect(symbolsOf(project, 'script.py').some((s) => s.kind === 'function' && s.name === 'looksLikeJs')).toBe(false);
  });

  it('keeps supported files when another file is unsupported', () => {
    const out = analyze([
      { name: 'style.css', path: 'style.css', source: '.card { color: red; }' },
      { name: 'lib.js', path: 'lib.js', source: JS_LIB },
    ]);

    expect(out.unsupported).toBeFalsy();
    expect(languageOf(out.project, 'style.css')).toBe('unknown');
    expect(fileOf(out.project, 'style.css').symbols).toEqual([]);
    expect(fileOf(out.project, 'style.css').diagnostics.some((d) => d.level === 'warning')).toBe(true);

    // The supported file still parses and reaches the graph.
    expect(languageOf(out.project, 'lib.js')).toBe('javascript');
    expect(named(out.project, 'lib.js', 'add').kind).toBe('function');
    expect(out.graph.nodes.some((n) => n.file === 'lib.js')).toBe(true);
  });

  it('reports a fully unsupported project without throwing', () => {
    const out = analyze([
      { name: 'a.css', path: 'a.css', source: '.a { color: red; }' },
      { name: 'b.xyz', path: 'b.xyz', source: '??? not code ???' },
    ]);
    expect(out.unsupported).toBe(true);
    expect(out.project.files).toHaveLength(2);
    for (const file of out.project.files) {
      expect(file.symbols).toEqual([]);
      expect(file.diagnostics.length).toBeGreaterThan(0);
    }
    expect(out.graph.nodes).toEqual([]);
    expect(out.graph.edges).toEqual([]);
    expect(out.project.language).toBe('unknown');
  });

  it('handles an empty file list', () => {
    const out = analyze([]);
    expect(out.project.files).toEqual([]);
    expect(out.graph.nodes).toEqual([]);
    expect(out.unsupported).toBeFalsy();
  });

  it('keeps unsupported-file diagnostics attached to their file', () => {
    const project = analyzeFiles([
      { path: 'a.css', name: 'a.css', source: '.a{}', language: 'unknown' },
      { path: 'b.js', name: 'b.js', source: JS_LIB, language: 'javascript' },
    ]);
    const css = project.files.find((f) => f.path === 'a.css')!;
    const js = project.files.find((f) => f.path === 'b.js')!;
    expect(css.diagnostics.length).toBeGreaterThan(0);
    expect(js.diagnostics.filter((d) => d.level === 'warning' || d.level === 'error')).toEqual([]);
  });
});

describe('single-language projects still resolve as before', () => {
  it('detects a lone JavaScript file', () => {
    const { project } = analyze([{ name: 'main.js', path: 'main.js', source: JS_MAIN }]);
    expect(project.files).toHaveLength(1);
    expect(languageOf(project, 'main.js')).toBe('javascript');
    expect(project.language).toBe('javascript');
    expect(named(project, 'main.js', 'sum').kind).toBe('function');
  });

  it('detects a lone Python file even with a JavaScript project hint', () => {
    const { project } = analyze([{ name: 'tool.py', path: 'tool.py', source: PY_TOOL }], 'javascript');
    expect(languageOf(project, 'tool.py')).toBe('python');
    expect(project.language).toBe('python');
    expect(named(project, 'tool.py', 'main').kind).toBe('function');
  });

  it('resolves same-language multi-file calls across files', () => {
    const { project } = analyze([
      { name: 'main.js', path: 'main.js', source: `function run() {\n  return add(1, 2);\n}\n` },
      { name: 'lib.js', path: 'lib.js', source: JS_LIB },
    ]);
    const run = named(project, 'main.js', 'run');
    const libAdd = named(project, 'lib.js', 'add');
    expect(project.edges.some((e) => e.kind === 'call' && e.source === run.id && e.target === libAdd.id)).toBe(true);
  });
});
