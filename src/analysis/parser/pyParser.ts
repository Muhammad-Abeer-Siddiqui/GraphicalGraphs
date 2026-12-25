/**
 * Python parser — a purpose-built tokenizer + logical-line parser.
 *
 * Python is whitespace-significant, so the source is first cut into *logical lines*
 * (a statement that spans brackets or a trailing backslash is one line) and block
 * structure is recovered from their indentation. This is intentionally a focused
 * subset that captures the constructs CodeMind 3D cares about: functions, classes,
 * assignments, control flow (if/for/while/try/with/match), imports, returns and calls.
 * It degrades gracefully on code it doesn't understand rather than throwing.
 */

import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { ConditionInfo, Diagnostic, LoopInfo, SourceRange, EdgeKind, SymbolKind } from '@/types/ir';
import { buildLineMap } from '@/utils/source';

/* ----------------------------- Tokens ----------------------------- */

type TokType = 'keyword' | 'name' | 'number' | 'string' | 'op';

interface Tok {
  type: TokType;
  value: string;
  offset: number; // char offset of start
  line: number; // 1-based
  col: number; // 1-based
}

/** One logical line: tokens [from, to) at a given indentation. */
interface Line {
  indent: number;
  from: number;
  to: number;
}

const KEYWORDS = new Set([
  'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'try', 'except',
  'finally', 'with', 'import', 'from', 'as', 'lambda', 'yield', 'global', 'nonlocal',
  'pass', 'break', 'continue', 'raise', 'assert', 'del', 'async', 'await', 'in', 'is',
  'and', 'or', 'not', 'None', 'True', 'False',
]);

const MULTI_OPS = [
  '**=', '//=', '<<=', '>>=', '...', '->', ':=', '**', '//', '<<', '>>', '==', '!=', '<=', '>=',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '@=',
];

const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**=', '//=', '<<=', '>>=', '@=']);

/* ----------------------------- Tokenizer ----------------------------- */

function tokenize(src: string): { toks: Tok[]; lines: Line[]; unclosed: Tok | null } {
  const toks: Tok[] = [];
  const lines: Line[] = [];
  const open: Tok[] = []; // unclosed brackets: newlines inside them are insignificant
  const n = src.length;
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let from = 0; // first token of the current logical line
  let indent = 0;

  const endLine = () => {
    if (toks.length > from) lines.push({ indent, from, to: toks.length });
    from = toks.length;
  };

  while (i < n) {
    const c = src[i];

    if (c === '\n') {
      if (!open.length) endLine();
      i++;
      line++;
      lineStart = i;
      continue;
    }
    if (c === '\\' && /^\\\r?\n/.test(src.slice(i, i + 3))) { // explicit continuation
      i = src.indexOf('\n', i) + 1;
      line++;
      lineStart = i;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (/\s/.test(c)) { i++; continue; }

    // The first token of a logical line fixes its indentation.
    if (toks.length === from) {
      indent = 0;
      for (let k = lineStart; k < i; k++) indent = src[k] === '\t' ? (Math.floor(indent / 8) + 1) * 8 : indent + 1;
    }

    const at = { offset: i, line, col: i - lineStart + 1 };
    const push = (type: TokType) => toks.push({ type, value: src.slice(at.offset, i), ...at });

    // string literal, with any prefix (f, r, b, rb, …)
    const str = /^[A-Za-z]{0,2}("""|'''|"|')/.exec(src.slice(i, i + 5));
    if (str) {
      const quote = str[1];
      i += str[0].length;
      while (i < n && !src.startsWith(quote, i)) {
        if (src[i] === '\n') {
          if (quote.length === 1) break; // unterminated
          line++;
          lineStart = i + 1;
        }
        if (src[i] === '\\' && i + 1 < n) {
          i++;
          if (src[i] === '\n') { line++; lineStart = i + 1; }
        }
        i++;
      }
      if (src.startsWith(quote, i)) i += quote.length;
      push('string');
      continue;
    }

    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      while (i < n && /[\w.]/.test(src[i])) i++;
      push('number');
      continue;
    }

    const word = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i, i + 256));
    if (word) {
      i += word[0].length;
      push(KEYWORDS.has(word[0]) ? 'keyword' : 'name');
      continue;
    }

    const multi = MULTI_OPS.find((op) => src.startsWith(op, i));
    i += multi ? multi.length : 1;
    push('op');
    const t = toks[toks.length - 1];
    if ('([{'.includes(t.value)) open.push(t);
    else if (')]}'.includes(t.value)) open.pop();
  }
  endLine();
  return { toks, lines, unclosed: open[0] ?? null };
}

/* ----------------------------- Parser ----------------------------- */

const clip = (s: string, n = 40): string => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

class PyParser {
  private toks: Tok[] = [];
  private lines: Line[] = [];
  private src = '';
  private symbols: RawSymbol[] = [];
  private edges: RawEdge[] = [];
  private idc = 0;

  parse(src: string, filePath: string): ParserResult {
    this.src = src;
    const { toks, lines, unclosed } = tokenize(src);
    this.toks = toks;
    this.lines = lines;
    const diagnostics: Diagnostic[] = [];
    if (unclosed) {
      diagnostics.push({ level: 'error', message: `'${unclosed.value}' on line ${unclosed.line} was never closed. The graph may be incomplete.`, line: unclosed.line });
    }

    const id = this.newId('file');
    this.symbols.push({
      id, kind: 'file', name: filePath, parentId: null, metadata: {},
      range: { start: 0, end: src.length, lineStart: 1, lineEnd: buildLineMap(src).length, columnStart: 1, columnEnd: 1 },
    });
    this.parseLines(0, lines.length, id, false);
    return { symbols: this.symbols, edges: this.edges, diagnostics };
  }

  /* ---------- primitives ---------- */

  private newId(t: string): string {
    return `${t}${++this.idc}`;
  }

  private is(i: number, to: number, value: string): boolean {
    return i < to && this.toks[i].type !== 'string' && this.toks[i].value === value;
  }

  /** Source span covering tokens [from, to). */
  private span(from: number, to: number): SourceRange {
    const a = this.toks[from];
    const b = this.toks[Math.max(from, to - 1)];
    const rows = b.value.split('\n');
    return {
      start: a.offset,
      end: b.offset + b.value.length,
      lineStart: a.line,
      lineEnd: b.line + rows.length - 1,
      columnStart: a.col,
      columnEnd: (rows.length > 1 ? 1 : b.col) + rows[rows.length - 1].length,
    };
  }

  private text(from: number, to: number): string {
    if (to <= from) return '';
    const r = this.span(from, to);
    return this.src.slice(r.start, r.end);
  }

  private emit(tag: string, kind: SymbolKind, name: string, range: SourceRange, parentId: string, extra: Partial<RawSymbol> = {}): RawSymbol {
    const sym: RawSymbol = { id: this.newId(tag), kind, name, range, parentId, metadata: {}, ...extra };
    this.symbols.push(sym);
    this.addEdge(parentId, sym.id, 'contains');
    return sym;
  }

  private addEdge(source: string, target: string, kind: EdgeKind, label?: string): void {
    this.edges.push({ source, target, kind, label, confidence: 'high' });
  }

  /** First token in [from, to) outside brackets that satisfies `test`, or -1. */
  private find(from: number, to: number, test: (t: Tok) => boolean): number {
    let depth = 0;
    for (let i = from; i < to; i++) {
      const t = this.toks[i];
      if (t.type === 'op' && ')]}'.includes(t.value)) depth--;
      if (depth === 0 && t.type !== 'string' && test(t)) return i;
      if (t.type === 'op' && '([{'.includes(t.value)) depth++;
    }
    return -1;
  }

  /** The `:` that ends a compound statement's header (not a lambda's). */
  private headerEnd(from: number, to: number): number {
    let lambdas = 0;
    const at = this.find(from, to, (t) => {
      if (t.value === 'lambda') lambdas++;
      return t.value === ':' && lambdas-- <= 0;
    });
    return at < 0 ? to : at;
  }

  private split(from: number, to: number): [number, number][] {
    const out: [number, number][] = [];
    let s = from;
    for (let c = this.find(s, to, (t) => t.value === ','); c >= 0; c = this.find(s, to, (t) => t.value === ',')) {
      out.push([s, c]);
      s = c + 1;
    }
    if (s < to) out.push([s, to]);
    return out;
  }

  /** Index of the first line after `i` that is not nested inside it. */
  private blockEnd(i: number, end: number): number {
    let k = i + 1;
    while (k < end && this.lines[k].indent > this.lines[i].indent) k++;
    return k;
  }

  /** Token range covering lines [from, to). */
  private lineSpan(from: number, to: number): SourceRange {
    return this.span(this.lines[from].from, this.lines[to - 1].to);
  }

  /* ---------- blocks ---------- */

  private parseLines(from: number, end: number, parentId: string, inClass: boolean): void {
    let i = from;
    while (i < end) i = Math.max(i + 1, this.parseLine(i, end, parentId, inClass));
  }

  /**
   * Parse the suite of the compound statement on line `i` whose header ends at token
   * `colon`: either the indented lines below it, or the rest of the line (`if x: return`).
   */
  private parseSuite(i: number, end: number, colon: number, parentId: string, inClass = false): SourceRange {
    const line = this.lines[i];
    const next = this.blockEnd(i, end);
    if (colon + 1 < line.to) this.parseSimple(colon + 1, line.to, parentId);
    if (next > i + 1) this.parseLines(i + 1, next, parentId, inClass);
    return this.span(colon + 1 < line.to || next > i + 1 ? Math.min(colon + 1, this.toks.length - 1) : line.from, this.lines[next - 1].to);
  }

  /** Parse one statement; returns the index of the line that follows it. */
  private parseLine(i: number, end: number, parentId: string, inClass: boolean): number {
    const line = this.lines[i];
    const next = this.blockEnd(i, end);
    const start = line.from;
    let at = start;
    const isAsync = this.is(at, line.to, 'async');
    if (isAsync) at++;
    const word = this.toks[at]?.type === 'string' ? '' : this.toks[at]?.value;
    const colon = this.headerEnd(at + 1, line.to);
    const range = this.lineSpan(i, next);

    switch (word) {
      case 'def': {
        const name = this.toks[at + 1]?.value ?? '(anon)';
        const close = this.find(at + 3, line.to, (t) => t.value === ')');
        const sym = this.emit(inClass ? 'method' : 'func', inClass ? 'method' : 'function', name, range, parentId, {
          params: this.is(at + 2, line.to, '(') ? this.params(at + 3, close < 0 ? line.to : close) : [],
          metadata: { async: isAsync },
        });
        this.parseSuite(i, end, colon, sym.id);
        return next;
      }
      case 'class': {
        const name = this.toks[at + 1]?.value ?? '(anon)';
        const sym = this.emit('cls', 'class', name, range, parentId, { params: [] });
        if (this.is(at + 2, line.to, '(')) {
          for (const [a, b] of this.split(at + 3, Math.max(at + 3, colon - 1))) {
            if (this.is(a + 1, b, '=')) continue; // metaclass=…
            const base = this.text(a, b).replace(/\[[\s\S]*$/, '').split('.').pop()!.trim();
            if (base && base !== 'object') this.addEdge(sym.id, sym.id, 'inherits', base);
          }
        }
        this.parseSuite(i, end, colon, sym.id, true);
        return next;
      }
      case 'if':
        return this.parseIf(i, end, parentId, 'if');
      case 'for': {
        const inAt = this.find(at + 1, colon, (t) => t.value === 'in');
        const header = this.text(at + 1, colon);
        const iterable = inAt < 0 ? header : this.text(inAt + 1, colon);
        this.parseLoop(i, end, parentId, `for ${clip(header)}`, { loopKind: 'for-of', condition: header, iterable }, at + 1, colon);
        return this.parseElse(i, next, end, parentId);
      }
      case 'while': {
        const condition = this.text(at + 1, colon);
        this.parseLoop(i, end, parentId, `while ${clip(condition)}`, { loopKind: 'while', condition }, at + 1, colon);
        return this.parseElse(i, next, end, parentId);
      }
      case 'try': {
        const sym = this.emit('try', 'try', 'try', range, parentId);
        this.parseSuite(i, end, colon, sym.id);
        let k = next;
        while (k < end && this.lines[k].indent === line.indent && ['except', 'finally', 'else'].includes(this.toks[this.lines[k].from].value)) {
          const l = this.lines[k];
          const variant = this.toks[l.from].value;
          const after = this.blockEnd(k, end);
          const c = this.headerEnd(l.from + 1, l.to);
          const handler = this.emit('catch', 'try', clip(this.text(l.from, c)), this.lineSpan(k, after), sym.id, { metadata: { variant } });
          this.parseSuite(k, end, c, handler.id);
          k = after;
        }
        sym.range = this.lineSpan(i, k);
        return k;
      }
      case 'with': {
        const sym = this.emit('try', 'try', `with ${clip(this.text(at + 1, colon))}`, range, parentId, { metadata: { variant: 'with' } });
        this.calls(at + 1, colon, sym.id);
        this.parseSuite(i, end, colon, sym.id);
        return next;
      }
      case 'match':
        if (colon === line.to - 1 && next > i + 1 && this.is(this.lines[i + 1].from, this.lines[i + 1].to, 'case')) {
          const test = this.text(at + 1, colon);
          const sym = this.emit('switch', 'condition', `match ${clip(test)}`, range, parentId, { condition: { conditionKind: 'switch-case', test } });
          this.calls(at + 1, colon, parentId, sym.range.start - 0.5);
          for (let k = i + 1; k < next; k = this.blockEnd(k, next)) {
            const l = this.lines[k];
            const c = this.headerEnd(l.from + 1, l.to);
            const pattern = this.text(l.from + 1, c);
            const info: ConditionInfo = { conditionKind: 'switch-case', test: pattern };
            const arm = this.emit('case', 'condition', `case ${clip(pattern)}`, this.lineSpan(k, this.blockEnd(k, next)), sym.id, { condition: info });
            info.trueRange = this.parseSuite(k, next, c, arm.id);
          }
          return next;
        }
        break;
    }
    this.parseSimple(start, line.to, parentId);
    // An unexpected indent below a simple statement still holds code worth showing.
    if (next > i + 1) this.parseLines(i + 1, next, parentId, inClass);
    return next;
  }

  private parseLoop(i: number, end: number, parentId: string, name: string, loop: Omit<LoopInfo, 'bodyRange'>, from: number, colon: number): void {
    const range = this.lineSpan(i, this.blockEnd(i, end));
    const info: LoopInfo = { ...loop, bodyRange: range };
    const sym = this.emit('loop', 'loop', name, range, parentId, { loop: info });
    this.calls(from, colon, parentId, range.start - 0.5);
    info.bodyRange = this.parseSuite(i, end, colon, sym.id);
  }

  /** `for … else:` / `while … else:` runs after the loop, so it belongs to the parent. */
  private parseElse(i: number, next: number, end: number, parentId: string): number {
    if (next >= end || this.lines[next].indent !== this.lines[i].indent || !this.is(this.lines[next].from, this.lines[next].to, 'else')) return next;
    this.parseSuite(next, end, this.headerEnd(this.lines[next].from + 1, this.lines[next].to), parentId);
    return this.blockEnd(next, end);
  }

  /** `if` / `elif` / `else`: each link of the chain nests under the one before it. */
  private parseIf(i: number, end: number, parentId: string, word: 'if' | 'elif' | 'else'): number {
    const line = this.lines[i];
    const colon = this.headerEnd(line.from + 1, line.to);
    const test = this.text(line.from + 1, colon);
    const range = this.lineSpan(i, this.blockEnd(i, end));
    const info: ConditionInfo = { conditionKind: word === 'if' ? 'if' : 'else-if', test, trueRange: range, falseRange: range };
    const sym = this.emit('cond', 'condition', word === 'else' ? 'else' : `${word} ${clip(test)}`, range, parentId, { condition: info });
    this.calls(line.from + 1, colon, parentId, range.start - 0.5);
    info.trueRange = this.parseSuite(i, end, colon, sym.id);

    let next = this.blockEnd(i, end);
    if (word !== 'else' && next < end && this.lines[next].indent === line.indent) {
      const link = this.toks[this.lines[next].from];
      if (link.type === 'keyword' && (link.value === 'elif' || link.value === 'else')) {
        const at = next;
        next = this.parseIf(next, end, sym.id, link.value);
        info.falseRange = this.lineSpan(at, next);
        sym.range = this.lineSpan(i, next);
      }
    }
    return next;
  }

  /* ---------- simple statements ---------- */

  /** Parse `;`-separated simple statements in tokens [from, to). */
  private parseSimple(from: number, to: number, parentId: string): void {
    const semi = this.find(from, to, (t) => t.value === ';');
    if (semi >= 0) {
      if (semi > from) this.parseSimple(from, semi, parentId);
      if (semi + 1 < to) this.parseSimple(semi + 1, to, parentId);
      return;
    }
    const range = this.span(from, to);
    switch (this.toks[from].type === 'string' ? '' : this.toks[from].value) {
      case 'return':
      case 'raise': {
        const word = this.toks[from].value;
        const expression = this.text(from + 1, to);
        const sym = this.emit(word === 'return' ? 'ret' : 'throw', word === 'return' ? 'return' : 'throw',
          `${word} ${clip(expression)}`.trim(), range, parentId, { metadata: { expression } });
        this.calls(from + 1, to, sym.id);
        return;
      }
      case 'import':
        for (const [a, b] of this.split(from + 1, to)) {
          const as = this.find(a, b, (t) => t.value === 'as');
          this.addImport(this.text(a, as < 0 ? b : as), this.text(a, as < 0 ? b : as), range, parentId, []);
        }
        return;
      case 'from': {
        const at = this.find(from + 1, to, (t) => t.value === 'import');
        if (at < 0) return;
        const module = this.text(from + 1, at).replace(/\s+/g, '');
        const names = this.split(this.is(at + 1, to, '(') ? at + 2 : at + 1, this.is(at + 1, to, '(') ? to - 1 : to)
          .map(([a]) => this.toks[a].value);
        this.addImport(`from ${module} import ${names.join(', ')}`, module, range, parentId, names);
        return;
      }
      case '@': // decorator: applies to the definition below, not a step of its own
      case 'pass': case 'break': case 'continue': case 'global': case 'nonlocal':
        return;
    }

    const eq = this.find(from, to, (t) => t.type === 'op' && ASSIGN_OPS.has(t.value));
    if (eq > from) {
      const op = this.toks[eq].value;
      const annotation = this.find(from, eq, (t) => t.value === ':');
      // `a = b = value`: every target shares the last right-hand side.
      let rhs = eq + 1;
      const targets: [number, number][] = [[from, annotation > 0 ? annotation : eq]];
      for (let e = this.find(rhs, to, (t) => t.value === '='); e >= 0; e = this.find(rhs, to, (t) => t.value === '=')) {
        targets.push([rhs, e]);
        rhs = e + 1;
      }
      const value = this.text(rhs, to);
      for (const [a, b] of targets.flatMap(([x, y]) => this.split(x, y))) {
        const name = this.text(a, b).replace(/^[*(\[]+|[)]+$/g, '').trim();
        if (name && name !== '_') this.emit('var', 'variable', clip(name), range, parentId, { metadata: { op, value } });
      }
      this.calls(rhs, to, parentId);
      return;
    }
    this.calls(from, to, parentId);
  }

  private addImport(name: string, target: string, range: SourceRange, parentId: string, names: string[]): void {
    const sym = this.emit('imp', 'import', name, range, parentId, { importTarget: target, isExternal: !target.startsWith('.'), metadata: { names } });
    this.addEdge(sym.id, sym.id, 'imports', target);
  }

  private params(from: number, to: number): string[] {
    const out: string[] = [];
    for (const [a, b] of this.split(from, to)) {
      let i = a;
      while (i < b && this.toks[i].type === 'op') i++; // *args, **kwargs, bare `*` and `/`
      if (i < b) out.push(this.text(a, i + 1));
    }
    return out;
  }

  /**
   * Record every call in tokens [from, to). `order` places header calls (an `if` test)
   * before the statement they belong to.
   */
  private calls(from: number, to: number, parentId: string, order?: number): void {
    for (let i = from; i + 1 < to; i++) {
      if (this.toks[i].type !== 'name' || !this.is(i + 1, to, '(')) continue;
      let s = i;
      while (s - 2 >= from && this.is(s - 1, to, '.') && this.toks[s - 2].type === 'name') s -= 2;
      const chained = s > from && this.is(s - 1, to, '.');
      const callee = (chained ? '?.' : '') + this.text(s, i + 1).replace(/\s+/g, '');
      const close = this.find(i + 2, to, (t) => t.value === ')');
      const sym = this.emit('call', 'expression', `${callee}(...)`, this.span(s, close < 0 ? to : close + 1), parentId, {
        metadata: { callee, ...(order !== undefined ? { order } : {}) },
      });
      if (this.is(s - 1, to, 'await') && s > from) this.addEdge(parentId, sym.id, 'await', callee);
    }
  }
}

export const pyParser: SourceParser = {
  language: 'python',
  parse(source: string, filePath: string): ParserResult {
    return new PyParser().parse(source, filePath);
  },
};
