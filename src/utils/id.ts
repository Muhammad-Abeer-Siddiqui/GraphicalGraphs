let counter = 0;

/** Compact, unique, deterministic-enough id generator for symbols/edges. */
export function uid(prefix = 'n'): string {
  counter += 1;
  return `${prefix}_${counter.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Stable id derived from a string: same input, same id, across analyses. */
export function hashId(input: string): string {
  // Two independent 32-bit hashes; one alone collides within large projects.
  let a = 2166136261;
  let b = 5381;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
