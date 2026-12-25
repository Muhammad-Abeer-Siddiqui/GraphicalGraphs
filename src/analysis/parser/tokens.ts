/**
 * Shared tokenizer for C-family / C-like languages (C, C++, Java, C#, Go, Rust).
 *
 * All six of these languages share a brace/semicolon/identifier skeleton, so a
 * single tokenizer covers them. It never throws: it skips characters it cannot
 * classify. The parsers that consume these tokens decide what each identifier,
 * keyword, or operator means.
 *
 * Token kinds:
 *  - 'name'   : identifier or keyword (parser decides which)
 *  - 'number' : numeric literal
 *  - 'string' : "...", '...' (Go/Rust raw strings approximated) — kept as string
 *  - 'char'   : '...' single-char literal (C/C++/Java/C#/Rust)
 *  - 'op'     : operator / punctuation (incl. multi-char operators)
 *  - 'eof'
 */

export type TokType = 'name' | 'number' | 'string' | 'char' | 'op' | 'eof';

export interface Tok {
  type: TokType;
  value: string;
  offset: number; // char offset of start
  line: number; // 1-based
  col: number; // 1-based
}

export interface Cursor {
  offset: number;
  line: number;
  col: number;
}

export interface TokenizeOptions {
  /** Treat `#`-prefixed lines as preprocessor (C/C++) rather than errors. */
  preprocessor?: boolean;
  /** Treat `'a` as a lifetime (Rust): skipped, and `#[...]` attributes are skipped too. */
  lifetimes?: boolean;
  /** Additional multi-char operators beyond the common set (e.g. '<-', '=>', ':='). */
  extraOps?: string[];
}

const COMMON_MULTI_OPS = [
  '<<=', '>>=', '...', '->', '::', '&&', '||', '==', '!=', '<=', '>=',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '++', '--', '<<', '>>',
  '=>', ':=', // language-specific extras included by default (Rust match arm, Go :=)
  '<-', // Go channel
];

const NAME_START = /[A-Za-z_]/;
const NAME_CONT = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;

export function tokenizeCLike(src: string, options: TokenizeOptions = {}): Tok[] {
  const extra = options.extraOps ?? [];
  const multiOps = Array.from(new Set([...COMMON_MULTI_OPS, ...extra])).sort(
    (a, b) => b.length - a.length,
  );

  const toks: Tok[] = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  let col = 1;

  const push = (type: TokType, value: string, start: Cursor) => {
    toks.push({ type, value, offset: start.offset, line: start.line, col: start.col });
  };

  while (i < n) {
    const c = src[i];

    // newline
    if (c === '\n') {
      i++;
      line++;
      col = 1;
      continue;
    }
    if (c === '\r') {
      if (src[i + 1] === '\n') i++;
      i++;
      col = 1;
      continue;
    }

    // whitespace
    if (c === ' ' || c === '\t' || c === '\f' || c === '\v') {
      i++;
      col++;
      continue;
    }

    // preprocessor line (C/C++): # ... until end of line
    if (c === '#' && options.preprocessor) {
      const start: Cursor = { offset: i, line, col };
      let j = i + 1;
      while (j < n && src[j] !== '\n') {
        // A trailing backslash continues the directive on the next line.
        if (src[j] === '\\' && /^\\\r?\n/.test(src.slice(j, j + 3))) {
          j = src.indexOf('\n', j);
          line++;
        }
        j++;
      }
      const value = src.slice(i, j).trim();
      // Emit as a name-ish token so parsers can detect #include/#define.
      push('name', value, start);
      i = j;
      continue;
    }

    // Rust attribute: #[derive(Debug)] / #![allow(...)]
    if (c === '#' && options.lifetimes) {
      const open = src[i + 1] === '!' ? i + 2 : i + 1;
      if (src[open] === '[') {
        let depth = 0;
        let j = open;
        for (; j < n; j++) {
          if (src[j] === '\n') { line++; col = 1; }
          if (src[j] === '[') depth++;
          else if (src[j] === ']' && --depth === 0) { j++; break; }
        }
        i = j;
        continue;
      }
    }

    // line comment
    if (c === '/' && src[i + 1] === '/') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      i = j;
      continue;
    }
    // block comment
    if (c === '/' && src[i + 1] === '*') {
      let j = i + 2;
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) {
        if (src[j] === '\n') {
          line++;
          col = 1;
        }
        j++;
      }
      j = Math.min(n, j + 2);
      i = j;
      continue;
    }

    const start: Cursor = { offset: i, line, col };

    // text block (Java / C#): """ ... """
    if (src.startsWith('"""', i)) {
      const close = src.indexOf('"""', i + 3);
      const j = close < 0 ? n : close + 3;
      const value = src.slice(i, j);
      push('string', value, start);
      line += value.split('\n').length - 1;
      i = j;
      continue;
    }

    // string literal (supports " and ` raw strings loosely; Rust r"..." and Go `...` raw)
    if (c === '"' || c === '`') {
      const quote = c;
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\' && quote !== '`') {
          j += 2;
          continue;
        }
        if (src[j] === quote) {
          j++;
          break;
        }
        if (src[j] === '\n' && quote !== '`') break;
        if (src[j] === '\n') {
          line++;
          col = 1;
        }
        j++;
      }
      push('string', src.slice(i, j), start);
      i = j;
      col += j - start.offset;
      continue;
    }

    // lifetime (Rust): 'a — but not the char literal 'a'
    if (c === "'" && options.lifetimes) {
      const m = /^'[A-Za-z_]\w*(?!')/.exec(src.slice(i, i + 64));
      if (m && src[i + m[0].length] !== "'" && src[i + 2] !== "'") {
        i += m[0].length;
        col += m[0].length;
        continue;
      }
    }

    // char literal (C/C++/Java/C#/Rust)
    if (c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === "'") {
          j++;
          break;
        }
        if (src[j] === '\n') break; // unterminated: never swallow the next line
        j++;
      }
      push('char', src.slice(i, j), start);
      i = j;
      col += j - start.offset;
      continue;
    }

    // number
    if (DIGIT.test(c) || (c === '.' && DIGIT.test(src[i + 1] ?? ''))) {
      let j = i;
      // Suffixes (10L, 1.5f, 5u32) and separators (1'000) belong to the literal, but
      // `1..n` and `1.max(x)` must leave the dot alone.
      while (
        j < n &&
        (/\w/.test(src[j]) ||
          (src[j] === '.' && DIGIT.test(src[j + 1] ?? '')) ||
          (src[j] === "'" && options.preprocessor && DIGIT.test(src[j + 1] ?? '')))
      ) j++;
      push('number', src.slice(i, j), start);
      i = j;
      col += j - start.offset;
      continue;
    }

    // identifier / keyword
    if (NAME_START.test(c)) {
      let j = i;
      while (j < n && NAME_CONT.test(src[j])) j++;
      push('name', src.slice(i, j), start);
      i = j;
      col += j - start.offset;
      continue;
    }

    // operators / punctuation
    const two = src.slice(i, i + 2);
    const three = src.slice(i, i + 3);
    let matched = '';
    if (multiOps.includes(three)) matched = three;
    else if (multiOps.includes(two)) matched = two;
    else {
      // single-char operator
      const singleOps = '(){}[];,.:?~!%^&*-+=|<>/@';
      if (singleOps.includes(c)) matched = c;
    }
    if (matched) {
      push('op', matched, start);
      i += matched.length;
      col += matched.length;
      continue;
    }

    // unknown char — skip
    i++;
    col++;
  }

  push('eof', '', { offset: n, line, col });
  return toks;
}
