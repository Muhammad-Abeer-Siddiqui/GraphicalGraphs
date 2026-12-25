import type { CodeProject, CodeSymbol } from '@/types/ir';
import { categoryOf } from '@/graph/nodeTypes';

/** Symbols whose name contains `query`: exact matches first, then prefixes, then the rest. */
export function searchSymbols(project: CodeProject | null, query: string, limit: number, category = 'all'): CodeSymbol[] {
  if (!project) return [];
  const q = query.trim().toLowerCase();
  const rank = (s: CodeSymbol) => {
    const name = s.name.toLowerCase();
    return name === q ? 0 : name.startsWith(q) ? 1 : 2;
  };
  return [...project.symbols.values()]
    .filter((s) => (category === 'all' || categoryOf(s) === category) && s.name.toLowerCase().includes(q))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.range.start - b.range.start)
    .slice(0, limit);
}
