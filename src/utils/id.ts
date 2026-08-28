let counter = 0;

/** Compact, unique, deterministic-enough id generator for symbols/edges. */
export function uid(prefix = 'n'): string {
  counter += 1;
  return `${prefix}_${counter.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Stable id derived from a string (used for file ids). */
export function hashId(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
