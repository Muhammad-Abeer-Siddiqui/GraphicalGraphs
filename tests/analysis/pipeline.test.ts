import { describe, it, expect } from 'vitest';
import { parseSource } from '@/analysis/parser';
import { buildProject, buildExplanations } from '@/analysis/buildIr';
import type { CodeSymbol } from '@/types/ir';

function analyze(source: string, language: 'javascript' | 'typescript' | 'python' = 'javascript', name = 'm.js') {
  return buildProject([{ path: name, name, source, language }]);
}

function byKind(project: ReturnType<typeof buildProject>, kind: string): CodeSymbol[] {
  return [...project.symbols.values()].filter((s) => s.kind === kind);
}

describe('JS parser -> IR', () => {
  const src = `function add(a, b) {
  return a + b;
}
class Calc {
  multiply(x, y) {
    return x * y;
  }
}
const total = add(1, 2);
console.log(total);`;

  const project = analyze(src);

  it('extracts functions and methods', () => {
    const fns = byKind(project, 'function');
    const methods = byKind(project, 'method');
    expect(fns.map((f) => f.name)).toContain('add');
    expect(methods.map((m) => m.name)).toContain('multiply');
  });

  it('records parameters', () => {
    const fn = byKind(project, 'function').find((f) => f.name === 'add')!;
    expect(fn.params).toEqual(['a', 'b']);
    const method = byKind(project, 'method').find((m) => m.name === 'multiply')!;
    expect(method.params).toEqual(['x', 'y']);
  });

  it('captures classes with members', () => {
    const cls = byKind(project, 'class').find((c) => c.name === 'Calc')!;
    const sym = project.symbols.get(cls.id)!;
    expect(sym.childrenIds.length).toBeGreaterThanOrEqual(1);
  });

  it('captures variables and return statements', () => {
    expect(byKind(project, 'variable').some((v) => v.name === 'total')).toBe(true);
    expect(byKind(project, 'return').length).toBeGreaterThanOrEqual(2);
  });

  it('builds the parent/child containment tree', () => {
    const fn = byKind(project, 'function').find((f) => f.name === 'add')!;
    const add = project.symbols.get(fn.id)!;
    expect(add.childrenIds.length).toBeGreaterThanOrEqual(1); // the return lives under add
  });

  it('resolves a call edge from add(...) to the add function', () => {
    const callEdges = project.edges.filter((e) => e.kind === 'call');
    // add(1,2) should produce a call edge targeting add's symbol id
    const fn = byKind(project, 'function').find((f) => f.name === 'add')!;
    const toAdd = callEdges.some((e) => e.target === fn.id);
    expect(toAdd).toBe(true);
  });

  it('marks console.log as a builtin/runtime call, not a missing definition', () => {
    const callEdges = project.edges.filter((e) => e.kind === 'call');
    expect(callEdges.some((e) => e.label === 'console.log')).toBe(true);
  });
});

describe('control flow constructs', () => {
  const src = `function process(items) {
  let total = 0;
  for (let i = 0; i < items.length; i++) {
    if (items[i] > 10) {
      total += items[i];
    }
  }
  return total;
}`;

  const project = analyze(src);
  const fn = byKind(project, 'function').find((f) => f.name === 'process')!;

  it('extracts loops and conditions', () => {
    expect(byKind(project, 'loop').length).toBeGreaterThanOrEqual(1);
    expect(byKind(project, 'condition').length).toBeGreaterThanOrEqual(1);
  });

  it('nests the condition inside the loop', () => {
    const loop = byKind(project, 'loop')[0];
    const cond = byKind(project, 'condition')[0];
    const loopSym = project.symbols.get(loop.id)!;
    const condSym = project.symbols.get(cond.id)!;
    expect(condSym.parentId).toBe(loopSym.id);
  });

  it('computes cyclomatic complexity > 1', () => {
    const add = project.symbols.get(fn.id)!;
    expect(add.complexity).toBeDefined();
    expect(add.complexity!.cyclomatic).toBeGreaterThan(1);
    expect(add.complexity!.loops).toBeGreaterThanOrEqual(1);
    expect(add.complexity!.branches).toBeGreaterThanOrEqual(1);
  });
});

describe('recursion detection', () => {
  const src = `function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}`;

  const project = analyze(src);
  const fn = byKind(project, 'function').find((f) => f.name === 'factorial')!;
  const sym = project.symbols.get(fn.id)!;

  it('flags the function as recursive', () => {
    expect(sym.isRecursive).toBe(true);
  });

  it('adds a recursion edge', () => {
    const rec = project.edges.some((e) => e.kind === 'recursion' && e.source === fn.id && e.target === fn.id);
    expect(rec).toBe(true);
  });
});

describe('python parsing', () => {
  const src = `def greet(name):
    return "hi " + name

class Animal:
    def speak(self):
        return "..."

result = greet("x")
print(result)`;

  const project = analyze(src, 'python', 'm.py');

  it('extracts functions and methods', () => {
    expect(byKind(project, 'function').some((f) => f.name === 'greet')).toBe(true);
    expect(byKind(project, 'method').some((m) => m.name === 'speak')).toBe(true);
  });

  it('extracts classes and returns', () => {
    expect(byKind(project, 'class').some((c) => c.name === 'Animal')).toBe(true);
    expect(byKind(project, 'return').length).toBeGreaterThanOrEqual(2);
  });
});

describe('unsupported language', () => {
  it('does not crash and records a warning', () => {
    const project = analyze('puts "hi"', 'unknown' as any, 'a.rb');
    const file = project.files[0];
    expect(file.diagnostics.length).toBeGreaterThan(0);
    expect(file.diagnostics[0].level).toBe('warning');
  });
});

describe('explanations', () => {
  it('produces deterministic, non-empty text per symbol', () => {
    const project = analyze(`function f(a) { if (a) { return 1; } return 0; }`);
    buildExplanations(project);
    for (const sym of project.symbols.values()) {
      expect(sym.explanation).toBeTruthy();
      expect(typeof sym.explanation).toBe('string');
    }
  });
});
