import { describe, it, expect } from 'vitest';
import { parseSource } from '@/analysis/parser';
import { buildProject, buildExplanations } from '@/analysis/buildIr';
import { detectLanguageFromPath, detectLanguageFromContent, isLanguageSupported } from '@/analysis/language/detect';
import type { LanguageId } from '@/types/ir';

function analyze(source: string, language: LanguageId, name: string) {
  return buildProject([{ path: name, name, source, language }]);
}

function byKind(project: ReturnType<typeof buildProject>, kind: string) {
  return [...project.symbols.values()].filter((s) => s.kind === kind);
}

describe('language detection', () => {
  it('maps extensions to all 11 languages', () => {
    const cases: [string, LanguageId][] = [
      ['a.js', 'javascript'],
      ['a.ts', 'typescript'],
      ['a.py', 'python'],
      ['a.c', 'c'],
      ['a.h', 'c'],
      ['a.cpp', 'cpp'],
      ['a.hpp', 'cpp'],
      ['a.java', 'java'],
      ['a.go', 'go'],
      ['a.rs', 'rust'],
      ['a.cs', 'csharp'],
      ['a.asm', 'assembly'],
      ['a.S', 'assembly'],
      ['a.json', 'json'],
    ];
    for (const [path, lang] of cases) {
      expect(detectLanguageFromPath(path)).toBe(lang);
    }
  });

  it('reports all 11 languages as supported', () => {
    for (const lang of ['javascript', 'typescript', 'python', 'c', 'cpp', 'java', 'go', 'rust', 'csharp', 'assembly', 'json'] as LanguageId[]) {
      expect(isLanguageSupported(lang)).toBe(true);
    }
  });

  it('detects languages from content', () => {
    expect(detectLanguageFromContent('package main\nfunc main() {}')).toBe('go');
    expect(detectLanguageFromContent('fn main() {}\nstruct S {}')).toBe('rust');
    expect(detectLanguageFromContent('class Dog : IShape {}')).toBe('csharp');
    expect(detectLanguageFromContent('#include <stdio.h>\nint main() {}')).toBe('c');
  });
});

describe('C parser', () => {
  const src = `#include <stdio.h>
int square(int x) { return x * x; }
int main() {
  int vals[3] = {2, 3, 4};
  int *p = vals;
  printf("%d\\n", square(2));
  return 0;
}`;
  const project = analyze(src, 'c', 'm.c');

  it('extracts functions', () => {
    expect(byKind(project, 'function').some((f) => f.name === 'main')).toBe(true);
    expect(byKind(project, 'function').some((f) => f.name === 'square')).toBe(true);
  });

  it('extracts a pointer symbol and a pointer-to edge', () => {
    expect(byKind(project, 'pointer').some((p) => p.name === 'p')).toBe(true);
    expect(project.edges.some((e) => e.kind === 'pointer-to')).toBe(true);
  });

  it('records an import for #include', () => {
    expect(byKind(project, 'import').length).toBeGreaterThanOrEqual(1);
  });
});

describe('C++ parser', () => {
  const src = `#include <iostream>
class Animal { public: virtual void speak() {} };
class Dog : public Animal { public: void speak() override {} };
void pet(Dog& d) { d.speak(); }`;
  const project = analyze(src, 'cpp', 'm.cpp');

  it('extracts classes and inheritance', () => {
    const dog = byKind(project, 'class').find((c) => c.name === 'Dog');
    expect(dog).toBeDefined();
    const inh = project.edges.find((e) => e.kind === 'inherits' && e.source === dog!.id);
    expect(inh).toBeDefined();
  });

  it('extracts methods', () => {
    expect(byKind(project, 'method').some((m) => m.name === 'speak')).toBe(true);
  });
});

describe('Java parser', () => {
  const src = `interface Shape { double area(); }
class Circle implements Shape { public double area() { return 1; } }
public class Main { public static void main(String[] a) {} }`;
  const project = analyze(src, 'java', 'Main.java');

  it('extracts interface, class, and implements edge', () => {
    expect(byKind(project, 'interface').some((i) => i.name === 'Shape')).toBe(true);
    const circle = byKind(project, 'class').find((c) => c.name === 'Circle')!;
    expect(project.edges.some((e) => e.kind === 'implements' && e.source === circle.id)).toBe(true);
  });
});

describe('Go parser', () => {
  const src = `package main
import "fmt"
type Counter struct { n int }
func (c *Counter) inc() { c.n++ }
func worker(id int, done chan bool) { fmt.Println(id) }
func main() {
  done := make(chan bool)
  go worker(1, done)
}`;
  const project = analyze(src, 'go', 'main.go');

  it('extracts package + struct + methods', () => {
    expect(byKind(project, 'module').some((m) => m.name === 'main')).toBe(true);
    expect(byKind(project, 'struct').some((s) => s.name === 'Counter')).toBe(true);
    expect(byKind(project, 'method').some((m) => m.name === 'inc')).toBe(true);
  });

  it('extracts a goroutine spawn (concurrency + spawns edge)', () => {
    expect(byKind(project, 'concurrency').length).toBeGreaterThanOrEqual(1);
    expect(project.edges.some((e) => e.kind === 'spawns')).toBe(true);
  });
});

describe('Rust parser', () => {
  const src = `struct Point { x: i32 }
impl Point { fn norm(&self) -> i32 { self.x } }
fn describe(p: &Point) -> String { let b = &p.x; format!("{}", b) }`;
  const project = analyze(src, 'rust', 'main.rs');

  it('extracts struct, impl scope, and borrow', () => {
    expect(byKind(project, 'struct').some((s) => s.name === 'Point')).toBe(true);
    expect(byKind(project, 'borrow').some((b) => b.name === 'b')).toBe(true);
    expect(project.edges.some((e) => e.kind === 'borrow-of')).toBe(true);
  });

  it('labels the borrow honestly (not "valid")', () => {
    const borrow = byKind(project, 'borrow').find((b) => b.name === 'b')!;
    const sym = project.symbols.get(borrow.id)!;
    expect(sym.explanation).toBeTruthy();
    expect(sym.explanation!.toLowerCase()).not.toContain('valid');
  });
});

describe('C# parser', () => {
  const src = `using System;
interface IShape { double Area(); }
class Square : IShape { public double Area() => 1; }
class Program { static async Task<double> ComputeAsync() { await Task.Delay(1); return 0; } }`;
  const project = analyze(src, 'csharp', 'Program.cs');

  it('extracts interface, inheritance, and await', () => {
    expect(byKind(project, 'interface').some((i) => i.name === 'IShape')).toBe(true);
    const square = byKind(project, 'class').find((c) => c.name === 'Square')!;
    expect(project.edges.some((e) => e.kind === 'implements' && e.source === square.id)).toBe(true);
    expect(project.edges.some((e) => e.kind === 'await')).toBe(true);
  });
});

describe('all new languages produce explanations without crashing', () => {
  it('produces explanations for each language', () => {
    const sources: Record<string, { lang: LanguageId; name: string }> = {
      'c': { lang: 'c', name: 'm.c' },
      'cpp': { lang: 'cpp', name: 'm.cpp' },
      'java': { lang: 'java', name: 'm.java' },
      'go': { lang: 'go', name: 'm.go' },
      'rust': { lang: 'rust', name: 'm.rs' },
      'csharp': { lang: 'csharp', name: 'm.cs' },
    };
    for (const [src, meta] of Object.entries({
      '#include <stdio.h>\nint main(){ return 0; }': sources.c,
      'class A { public: void f() {} };': sources.cpp,
      'class A { public static void main(String[] a){} }': sources.java,
      'package main\nfunc main() {}': sources.go,
      'fn main() {}': sources.rust,
      'class P { static void Main(){} }': sources.csharp,
    })) {
      const project = analyze(src, meta.lang, meta.name);
      buildExplanations(project);
      for (const sym of project.symbols.values()) {
        expect(sym.explanation).toBeTruthy();
      }
    }
  });
});

describe('parsers never throw — partial output on malformed input', () => {
  it('returns partial output without throwing for all new languages', () => {
    for (const lang of ['c', 'cpp', 'java', 'go', 'rust', 'csharp', 'assembly'] as LanguageId[]) {
      const result = parseSource('this is { not valid (( syntax @@@', 'x', lang);
      expect(result.symbols).toBeDefined();
      expect(result.edges).toBeDefined();
    }
  });
});
