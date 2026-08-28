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
import { uid } from '@/utils/id';

export function enrichWithDataFlow(project: CodeProject): void {
  const variables = [...project.symbols.values()].filter((s) => s.kind === 'variable');
  const byName = new Map<string, CodeSymbol[]>();
  for (const v of variables) {
    const arr = byName.get(v.name) ?? [];
    arr.push(v);
    byName.set(v.name, arr);
  }

  // For each variable, look at the RHS expression text (captured in source slice via
  // metadata) and link to variables it reads.
  for (const v of variables) {
    const rhs = (v.metadata?.value as string | undefined) ?? readRhs(project, v);
    if (!rhs) continue;
    const refs = referencedNames(rhs);
    for (const name of refs) {
      const candidates = byName.get(name);
      if (!candidates) continue;
      // link to the most recent (textually preceding) declaration in same scope/file
      const prior = candidates
        .filter((c) => c.file === v.file && c.range.start < v.range.start)
        .sort((a, b) => b.range.start - a.range.start)[0];
      if (prior && prior.id !== v.id) {
        project.edges.push({
          id: uid('edge'),
          source: prior.id,
          target: v.id,
          kind: 'data-flow',
          label: `=${name}`,
          direction: 'forward',
          confidence: 'medium',
        });
      }
    }
  }

  // Track mutations: a variable appearing as LHS of more than one assignment.
  for (const arr of byName.values()) {
    if (arr.length > 1) {
      for (const v of arr) v.mutationCount = arr.length;
    }
  }
}

function readRhs(project: CodeProject, v: CodeSymbol): string | null {
  const file = project.files.find((f) => f.path === v.file);
  if (!file) return null;
  // slice the source between name and end of the declaration
  const slice = file.source.slice(v.range.start, v.range.end);
  const eqIdx = slice.indexOf('=');
  if (eqIdx < 0) return null;
  return slice.slice(eqIdx + 1);
}

const NAME_RE = /[A-Za-z_$][A-Za-z0-9_$]*/g;

function referencedNames(text: string): string[] {
  const out = new Set<string>();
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
