import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';
import { runAnalysis } from '@/analysis/orchestrator';
import { DEFAULT_FILTERS } from '@/graph/graphBuilder';
import { detectLanguageFromPath } from '@/analysis/language/detect';
import type { CodeProject } from '@/types/ir';

const analyze = (files: Record<string, string>): CodeProject =>
  analyzeFiles(Object.entries(files).map(([path, source]) => ({ name: path, path, source, language: detectLanguageFromPath(path) })));

const find = (p: CodeProject, name: string, parent?: string) => {
  const sym = [...p.symbols.values()].find(
    (s) => s.name === name && (!parent || p.symbols.get(s.parentId ?? '')?.name === parent),
  );
  if (!sym) throw new Error(`no symbol ${name}`);
  return sym;
};

/** "source->target" for every edge of a kind. */
const links = (p: CodeProject, kind: string) =>
  p.edges.filter((e) => e.kind === kind).map((e) => `${p.symbols.get(e.source)!.name}->${p.symbols.get(e.target)!.name}`);

describe('complexity', () => {
  it.each([
    ['one return', 'function f() { return 1; }', 1],
    ['if / else', 'function f(a) { if (a) { return 1; } else { return 2; } }', 2],
    ['boolean operators', 'function f(a, b) { if (a && b) { return 1; } return 2; }', 3],
    ['switch counts its cases, not itself or default', 'function f(a) { switch (a) { case 1: return 1; case 2: return 2; default: return 3; } }', 3],
    ['loop', 'function f(a) { for (const x of a) { g(x); } }', 2],
  ])('%s', (_name, code, expected) => {
    expect(find(analyze({ 'a.js': code }), 'f').complexity!.cyclomatic).toBe(expected);
  });
});

describe('recursion', () => {
  it.each([
    ['a.js', 'function f(n) { return n ? f(n - 1) : 0; }'],
    ['a.ts', 'const f = (n: number): number => (n ? f(n - 1) : 0);'],
    ['a.py', 'def f(n):\n    if n: return f(n - 1)\n    return 0\n'],
    ['a.c', 'int f(int n) { if (n <= 0) return 0; return f(n - 1); }'],
    ['a.go', 'package a\nfunc f(n int) int {\n  if n == 0 {\n    return 0\n  }\n  return f(n-1)\n}\n'],
    ['a.rs', 'fn f(n: u32) -> u32 { if n == 0 { return 0; } f(n - 1) }'],
    ['A.java', 'class A { int f(int n) { return n == 0 ? 0 : f(n - 1); } }'],
    ['A.cs', 'class A { int f(int n) => n == 0 ? 0 : f(n - 1); }'],
  ])('is found in %s', (path, code) => {
    expect(find(analyze({ [path]: code }), 'f').isRecursive).toBe(true);
  });

  it('is found across functions, but not for a plain caller', () => {
    const p = analyze({
      'a.js': 'function even(n) { return n ? odd(n - 1) : true; }\nfunction odd(n) { return n ? even(n - 1) : false; }\nfunction main() { even(4); }',
    });
    expect(find(p, 'even').isRecursive).toBe(true);
    expect(find(p, 'even').explanation).toContain('through odd');
    expect(find(p, 'main').isRecursive).toBeFalsy();
  });
});

describe('call resolution', () => {
  it('binds this/self calls to the enclosing class', () => {
    const js = analyze({ 'a.js': 'class A { run() { this.go(); } go() {} }\nclass B { go() {} }' });
    const call = js.edges.find((e) => e.kind === 'call' && e.source === find(js, 'run').id)!;
    expect(call.target).toBe(find(js, 'go', 'A').id);
    expect(call.confidence).toBe('high');
    const py = analyze({ 'a.py': 'class A:\n    def run(self):\n        self.go()\n    def go(self):\n        pass\n' });
    expect(links(py, 'call')).toContain('run->go');
  });

  it('links construction to the class', () => {
    expect(links(analyze({ 'a.js': 'class Box {}\nfunction make() { return new Box(); }' }), 'instance-of')).toContain('make->Box');
  });

  it('does not mistake a library method for a project function', () => {
    const p = analyze({ 'a.js': 'function run(xs) { return xs.map(g); }\nclass T { map() {} }' });
    expect(links(p, 'call')).not.toContain('run->map');
  });
});

describe('types and imports', () => {
  it('links a class to its base in another file', () => {
    const p = analyze({ 'base.ts': 'export interface Shape { a: number }\nexport class Base {}', 'a.ts': "import { Base } from './base';\nclass C extends Base implements Shape {}" });
    expect(links(p, 'inherits')).toContain('C->Base');
    expect(links(p, 'implements')).toContain('C->Shape');
    expect(links(p, 'imports')).toContain('./base->base.ts');
  });

  it.each([
    [{ 'app/main.py': 'import pkg.util\n', 'pkg/util.py': 'x = 1\n' }, 'pkg/util.py'],
    [{ 'src/a.js': "import '../lib/util.js';", 'lib/util.js': 'export const x = 1;' }, 'lib/util.js'],
    [{ 'main.c': '#include "math.h"\nint main() { return 0; }', 'math.h': 'int add(int a, int b);' }, 'math.h'],
  ])('resolves an import onto %#', (files, target) => {
    expect(links(analyze(files as Record<string, string>), 'imports').some((l) => l.endsWith(`->${target}`))).toBe(true);
  });

  it('leaves packages external', () => {
    const p = analyze({ 'a.js': "import x from '@scope/util';", 'util.js': 'export const y = 1;' });
    expect(links(p, 'imports')).toEqual(['@scope/util->@scope/util']);
  });
});

describe('stable ids', () => {
  const ids = (code: string) => {
    const p = analyze({ 'a.js': code });
    return new Map([...p.symbols.values()].map((s) => [s.name, s.id]));
  };
  it('survive edits elsewhere in the file', () => {
    const code = 'function a() { return b(); }\nfunction b() { return 1; }';
    const before = ids(code);
    const after = ids(`// note\nconst z = 1;\n${code}`);
    expect(after.get('a')).toBe(before.get('a'));
    expect(after.get('b')).toBe(before.get('b'));
  });
  it('are unique, for edges too', () => {
    const { project } = runAnalysis(
      { files: [{ name: 'a.js', path: 'a.js', source: 'function a() { x(); x(); if (1) { x(); } if (1) { x(); } }\n'.repeat(3) }] },
      'all', DEFAULT_FILTERS, 4,
    );
    expect(new Set(project.edges.map((e) => e.id)).size).toBe(project.edges.length);
  });
});

describe('robustness', () => {
  // Unbalanced or half-typed code must terminate, whatever the language.
  const snippets = ['f(', '}}}', '{{{', 'if (', 'class {', '"', "'", '/*', 'for (;;', '=> ) (', '#', 'fn f<', 'a[', '`${'];
  it.each(['a.js', 'a.ts', 'a.py', 'a.c', 'a.cpp', 'A.java', 'a.go', 'a.rs', 'A.cs', 'a.json'])('%s survives broken code', (path) => {
    for (const s of snippets) expect(() => analyze({ [path]: `${s}\nx ${s}` })).not.toThrow();
  });

  it('reports the line of a syntax error', () => {
    const [d] = analyze({ 'a.js': 'let a = 1;\nlet = = 2;' }).files[0].diagnostics;
    expect(d.level).toBe('error');
    expect(d.line).toBe(2);
  });
});
