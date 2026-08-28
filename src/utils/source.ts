import type { SourceRange } from '@/types/ir';

/**
 * Build a lookup that maps a character offset to a 1-based line number.
 * Used so parsers only need start/end offsets and we derive display lines.
 */
export function buildLineMap(source: string): number[] {
  const lineStarts: number[] = [0];
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10 /* \n */) {
      lineStarts.push(i + 1);
    }
  }
  return lineStarts;
}

export function offsetToLine(lineStarts: number[], offset: number): number {
  // binary search for the last line start <= offset
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1; // 1-based
}

export function offsetToColumn(lineStarts: number[], offset: number): number {
  const line = offsetToLine(lineStarts, offset);
  return offset - lineStarts[line - 1] + 1;
}

/** Create a SourceRange from start/end offsets using a prebuilt line map. */
export function rangeFromOffsets(
  lineStarts: number[],
  start: number,
  end: number,
): SourceRange {
  const lineStart = offsetToLine(lineStarts, start);
  const lineEnd = offsetToLine(lineStarts, end);
  return {
    start,
    end,
    lineStart,
    lineEnd,
    columnStart: offsetToColumn(lineStarts, start),
    columnEnd: offsetToColumn(lineStarts, end),
  };
}

/** Extract the source text for a range (inclusive of the slice). */
export function sliceSource(source: string, range: SourceRange): string {
  return source.slice(range.start, range.end).trim();
}

export function countLines(source: string): number {
  if (source.length === 0) return 1;
  let n = 1;
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10) n++;
  }
  return n;
}
