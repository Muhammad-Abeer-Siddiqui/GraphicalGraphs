/**
 * JSON parser — turns JSON documents into a symbol tree so config files can be
 * visualized as a dependency/structure graph. Objects -> class-like nodes, arrays
 * -> list nodes, primitives -> variable nodes.
 */

import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { SourceRange } from '@/types/ir';
import { buildLineMap, offsetToLine, offsetToColumn } from '@/utils/source';

export const jsonParser: SourceParser = {
  language: 'json',
  parse(source: string, filePath: string): ParserResult {
    const lineStarts = buildLineMap(source);
    const symbols: RawSymbol[] = [];
    const edges: RawEdge[] = [];
    let idc = 0;
    const newId = (t: string) => `${t}${++idc}`;

    const fileId = newId('file');
    symbols.push({
      id: fileId, kind: 'file', name: filePath,
      range: { start: 0, end: source.length, lineStart: 1, lineEnd: lineStarts.length, columnStart: 1, columnEnd: 1 },
      parentId: null, metadata: {},
    });

    try {
      const value = JSON.parse(source);
      walk(value, fileId, 'root', 0, source.length);
    } catch (e) {
      return {
        symbols,
        edges,
        diagnostics: [{ level: 'error', message: `JSON parse error: ${e instanceof Error ? e.message : String(e)}` }],
      };
    }

    function rangeOf(s: number, e: number): SourceRange {
      return {
        start: s, end: e,
        lineStart: offsetToLine(lineStarts, s),
        lineEnd: offsetToLine(lineStarts, e),
        columnStart: offsetToColumn(lineStarts, s),
        columnEnd: offsetToColumn(lineStarts, e),
      };
    }

    function walk(value: unknown, parentId: string, key: string, start: number, end: number): void {
      if (value === null || typeof value !== 'object') {
        const id = newId('var');
        symbols.push({
          id, kind: 'variable', name: key,
          range: rangeOf(start, end),
          parentId,
          metadata: { value: typeof value === 'string' ? value.slice(0, 60) : String(value), primitive: true },
        });
        edges.push({ source: parentId, target: id, kind: 'contains' });
        return;
      }
      if (Array.isArray(value)) {
        const id = newId('var');
        symbols.push({
          id, kind: 'variable', name: `${key}[] (${value.length})`,
          range: rangeOf(start, end), parentId,
          metadata: { isArray: true, length: value.length },
        });
        edges.push({ source: parentId, target: id, kind: 'contains' });
        value.forEach((item, idx) => {
          walk(item, id, String(idx), start, end);
        });
        return;
      }
      const id = newId('cls');
      symbols.push({
        id, kind: 'class', name: key, range: rangeOf(start, end), parentId,
        metadata: { isObject: true },
      });
      edges.push({ source: parentId, target: id, kind: 'contains' });
      for (const k of Object.keys(value)) {
        walk((value as Record<string, unknown>)[k], id, k, start, end);
      }
    }

    return { symbols, edges, diagnostics: [] };
  },
};
