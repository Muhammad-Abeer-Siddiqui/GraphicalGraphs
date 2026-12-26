/**
 * Data-flow analysis (lightweight, static).
 *
 * For code like:
 *   const x = 10;
 *   const y = x * 2;
 *   const z = y + 5;
 * we produce data-flow edges x -> y -> z so the user can toggle "DATA FLOW" and see
 * how values propagate. We also mark mutations (reassignments) on variables.
 *
 * This is intentionally conservative: it tracks direct textual references between
 * variable declarations and the expressions they read. It never claims to track
 * aliasing, closures, or runtime state perfectly — uncertainty is represented.
 */

import type { CodeProject, CodeSymbol, CodeEdge } from '@/types/ir';
import { hashId } from '@/utils/id';

export function enrichWithDataFlow(project: CodeProject): void {
  const variables = [...project.symbols.values()].filter((s) => VALUE_KINDS.has(s.kind));
  const fileByPath = new Map(project.files.map((f) => [f.path, f]));
  const functionOf = (sym: CodeSymbol): string | null => {
    let cur = sym.parentId ? project.symbols.get(sym.parentId) : undefined;
    while (cur && cur.kind !== 'function' && cur.kind !== 'method') cur = cur.parentId ? project.symbols.get(cur.parentId) : undefined;
    return cur?.id ?? null;
  };
  /** A binding is readable from its own function and from anything nested inside it. */
  const visibleFrom = (decl: CodeSymbol, use: CodeSymbol): boolean => {
    const owner = functionOf(decl);
    let scope = functionOf(use);
    while (owner !== scope) {
      if (scope === null) return false;
      scope = functionOf(project.symbols.get(scope)!);
    }
    return true;
  };
  /** What a value is known by: `al`, `eax` and `rax` are one register, so assembly sets `key`. */
  const keyOf = (s: CodeSymbol): string => (s.metadata.key as string | undefined) ?? s.name;
  const byName = new Map<string, CodeSymbol[]>();
  for (const v of variables) {
    const arr = byName.get(keyOf(v)) ?? [];
    arr.push(v);
    byName.set(keyOf(v), arr);
  }

  // For each variable, look at the RHS expression text (captured in source slice via
  // metadata) and link to variables it reads.
  for (const v of variables) {
    const known = v.metadata.reads as string[] | undefined;
    const rhs = known ? '' : (v.metadata?.value as string | undefined) ?? readRhs(fileByPath.get(v.file)?.source, v);
    if (!known && !rhs) continue;
    const refs = known ?? referencedNames(rhs!);
    for (const name of refs) {
      const candidates = byName.get(name);
      if (!candidates) continue;
      // link to the most recent (textually preceding) declaration in same scope/file
      const prior = candidates
        .filter((c) => c.file === v.file && (c.range.start < v.range.start || c.metadata.op === 'data') && c.id !== v.id && visibleFrom(c, v))
        .sort((a, b) => b.range.start - a.range.start)[0];
      if (prior && prior.id !== v.id) {
        project.edges.push({
          id: `edge_${hashId(`${prior.id}>${v.id}>data-flow>${name}`)}`,
          source: prior.id,
          target: v.id,
          kind: 'data-flow',
          label: `=${known ? prior.name : name}`,
          direction: 'forward',
          confidence: 'medium',
        });
      }
    }
  }

  // Track mutations: a name assigned more than once within the same function.
  for (const arr of byName.values()) {
    for (const v of arr) {
      const count = arr.filter((o) => o.file === v.file && functionOf(o) === functionOf(v)).length;
      if (count > 1) v.mutationCount = count;
    }
  }
}

const VALUE_KINDS = new Set(['variable', 'pointer', 'reference', 'borrow']);

function readRhs(source: string | undefined, v: CodeSymbol): string | null {
  if (source === undefined) return null;
  // slice the source between name and end of the declaration
  const slice = source.slice(v.range.start, v.range.end);
  const eqIdx = slice.indexOf('=');
  if (eqIdx < 0) return null;
  return slice.slice(eqIdx + 1);
}

const NAME_RE = /[A-Za-z_$][A-Za-z0-9_$]*/g;

function referencedNames(text: string): string[] {
  const out = new Set<string>();
  text = text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' '); // words inside strings are not reads
  let m: RegExpExecArray | null;
  NAME_RE.lastIndex = 0;
  while ((m = NAME_RE.exec(text))) {
    const w = m[0];
    if (RESERVED.has(w)) continue;
    out.add(w);
  }
  return [...out];
}

const RESERVED = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
  'true', 'false', 'null', 'undefined', 'new', 'typeof', 'await', 'async', 'of', 'in',
  'this', 'class', 'extends', 'import', 'from', 'export', 'default', 'void', 'delete',
  'true', 'false', 'and', 'or', 'not', 'is', 'None', 'True', 'False', 'def', 'elif',
  'lambda', 'self', 'with', 'as', 'try', 'except', 'finally', 'raise', 'yield', 'global',
  'print', 'len', 'range', 'enumerate', 'sorted', 'list', 'dict', 'set', 'str', 'int',
  'float', 'abs', 'sum', 'min', 'max', 'input', 'open',
]);
