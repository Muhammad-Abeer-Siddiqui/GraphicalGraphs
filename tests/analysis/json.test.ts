import { describe, it, expect } from 'vitest';
import { analyzeFiles } from '@/analysis/buildIr';

const JSON_SRC = `{
  "name": "demo",
  "version": "1.0.0",
  "scripts": { "build": "tsc", "test": "vitest" },
  "deps": ["a", "b", "c"]
}`;

describe('json parsing', () => {
  const project = analyzeFiles([{ path: 'p.json', name: 'p.json', source: JSON_SRC, language: 'json' }]);

  it('extracts object keys as class-like nodes', () => {
    const classes = [...project.symbols.values()].filter((s) => s.kind === 'class');
    expect(classes.some((s) => s.name === 'scripts')).toBe(true);
  });

  it('extracts primitives and arrays as variables', () => {
    const vars = [...project.symbols.values()].filter((s) => s.kind === 'variable');
    expect(vars.some((s) => s.name === 'name')).toBe(true);
    expect(vars.some((s) => s.name?.includes('deps[]'))).toBe(true);
  });

  it('builds a containment tree for nested objects', () => {
    const scripts = [...project.symbols.values()].find((s) => s.name === 'scripts')!;
    const sym = project.symbols.get(scripts.id)!;
    expect(sym.childrenIds.length).toBeGreaterThanOrEqual(1);
  });

  it('records a diagnostic for malformed JSON', () => {
    const bad = analyzeFiles([{ path: 'x.json', name: 'x.json', source: '{ bad json', language: 'json' }]);
    const file = bad.files[0];
    expect(file.diagnostics.some((d) => d.level === 'error')).toBe(true);
  });
});
