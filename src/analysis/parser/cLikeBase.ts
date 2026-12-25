/**
 * Shared C-like base parser (C, C++, Java, C#, Go, Rust).
 *
 * These six languages share a brace/semicolon/identifier skeleton, so a single
 * scanner handles the common mechanics: declarations, functions, classes, control
 * flow, assignments and calls. Each language supplies its keyword spelling through
 * `CLikeConfig` and may override hooks for idioms that have no common form (Go
 * `go`/receivers, Rust `let`/`impl`, C# `delegate`, …).
 *
 * How it stays robust:
 *  - Bracket pairs are matched once up front (`match`), so any construct can be
 *    skipped in O(1).
 *  - Every nested region is parsed under a token `limit`. A child can never read past
 *    its own closing brace, so the cursor only ever moves forward and parsing always
 *    terminates, whatever the input looks like.
 *
 * Like every parser here, this NEVER throws on malformed input — it skips what it
 * cannot classify and keeps going (partial graph + diagnostics is the contract).
 */

import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { ConditionInfo, LoopInfo, SourceRange, EdgeKind, Confidence, SymbolKind } from '@/types/ir';
import type { LanguageId } from '@/types/ir';
import { buildLineMap } from '@/utils/source';
import { tokenizeCLike, type Tok, type Cursor } from './tokens';

export type ScopeKind = 'file' | 'class' | 'function' | 'block' | 'namespace';

export interface CLikeConfig {
  language: LanguageId;
  preprocessor?: boolean;
  /** `'a` is a lifetime, not an unterminated char literal (Rust). */
  lifetimes?: boolean;
  extraOps?: string[];
  /** File-level scope keyword that denotes a module/package (e.g. 'package', 'mod'). */
  moduleKeyword?: string;
  classKeyword: string;
  structKeyword: string;
  /** Further keywords that declare a class-like type ('union', 'record'). */
  extraClassKeywords?: string[];
  interfaceKeyword?: string;
  enumKeyword: string;
  /** 'type' alias / typedef keyword (Go 'type', Rust 'type', C 'typedef'). */
  typeKeyword?: string;
  namespaceKeyword?: string;
  /** import/include keyword ('import', 'using', '#include'). */
  importKeyword?: string;
  extendsKeyword?: string;
  implementsKeyword?: string;
  asyncKeyword?: string;
  awaitKeyword?: string;
  /** Keyword that introduces a function (Go 'func', Rust 'fn'). */
  functionKeyword?: string;
  /** 'go' goroutine spawn (Go). */
  spawnKeyword?: string;
  /** Switch-like keywords besides `switchKeyword` (Go 'select'). */
  extraSwitchKeywords?: string[];
  /** 'match' (Rust) — switch-like with `pattern => arm` bodies. */
  matchKeyword?: string;
  ifKeyword: string;
  elseKeyword: string;
  forKeyword: string;
  /** 'foreach' (C#). */
  foreachKeyword?: string;
  whileKeyword: string;
  doKeyword: string;
  switchKeyword: string;
  returnKeyword: string;
  throwKeyword?: string;
  tryKeyword?: string;
  catchKeyword?: string;
  finallyKeyword?: string;
  deferKeyword?: string;
  /** How statements end. 'semicolon' (default) for C-family; 'newline' for Go. */
  statementTerminator?: 'semicolon' | 'newline';
  /** Built-in type names (so a type-only parameter is not mistaken for a name). */
  typePrefixes?: string[];
}

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

const ASSIGN_OPS = new Set(['=', ':=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

/** Words that can precede `(` without being a call, or start a non-declaration. */
const NON_CALL_WORDS = new Set([
  'if', 'else', 'for', 'foreach', 'while', 'do', 'switch', 'match', 'case', 'default', 'return',
  'throw', 'try', 'catch', 'finally', 'sizeof', 'alignof', 'typeof', 'nameof', 'decltype', 'noexcept',
  'func', 'fn', 'in', 'as', 'is', 'and', 'or', 'not', 'new', 'await', 'using', 'lock', 'fixed',
  'synchronized', 'select', 'range', 'where', 'when', 'let', 'var', 'const', 'mut', 'move', 'loop',
  'unsafe', 'chan', 'map', 'struct', 'interface', 'static_assert', 'break', 'continue', 'goto',
]);

/** Statement-leading words that rule out a declaration (`return x`, `delete p`, …). */
const NON_DECL_WORDS = new Set([
  'return', 'throw', 'new', 'await', 'delete', 'yield', 'break', 'continue', 'goto', 'case', 'go',
  'defer', 'else', 'co_await', 'co_return', 'co_yield', 'fallthrough', 'assert', 'in', 'is', 'as',
]);

const NAME_LIMIT = 40;
const clip = (s: string, n = NAME_LIMIT): string => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

export class CLikeParser {
  protected cfg: CLikeConfig;
  protected toks: Tok[] = [];
  /** Index of the partner bracket for every bracket token, -1 otherwise. */
  protected match: number[] = [];
  protected src = '';
  protected lineStarts: number[] = [];
  protected symbols: RawSymbol[] = [];
  protected edges: RawEdge[] = [];
  protected idc = 0;
  protected fileId = '';
  protected pos = 0;
  /** Exclusive token index the current region may read up to. */
  protected limit = 0;
  protected diagnostics: { level: 'error' | 'warning' | 'info'; message: string; line?: number }[] = [];
  /** Type name -> symbol id (attaches out-of-class methods to their type). */
  protected typeIndex = new Map<string, string>();
  /** Variable name -> latest symbol id (resolves pointer / borrow targets). */
  protected varIndex = new Map<string, string>();

  constructor(cfg: CLikeConfig) {
    this.cfg = cfg;
  }

  parse(source: string, filePath: string): ParserResult {
    this.src = source;
    this.lineStarts = buildLineMap(source);
    this.toks = tokenizeCLike(source, {
      preprocessor: this.cfg.preprocessor,
      lifetimes: this.cfg.lifetimes,
      extraOps: this.cfg.extraOps,
    });
    // Instances are reused across files, so every piece of state must restart.
    this.pos = 0;
    this.limit = this.toks.length - 1; // the trailing eof token
    this.idc = 0;
    this.symbols = [];
    this.edges = [];
    this.diagnostics = [];
    this.typeIndex = new Map();
    this.varIndex = new Map();
    this.matchBrackets();

    this.fileId = this.newId('file');
    this.symbols.push({ id: this.fileId, kind: 'file', name: filePath, range: this.fullRange(), parentId: null, metadata: {} });
    this.parseScope(this.fileId, 'file');
    this.dropPrototypes();

    return { symbols: this.symbols, edges: this.edges, diagnostics: this.diagnostics };
  }

  /* ----------------------------- primitives ----------------------------- */

  private matchBrackets(): void {
    this.match = new Array(this.toks.length).fill(-1);
    const stack: number[] = [];
    let reported = false;
    const report = (t: Tok) => {
      if (reported) return;
      reported = true;
      this.diagnostics.push({ level: 'error', message: `Unbalanced '${t.value}' on line ${t.line}. The graph may be incomplete.`, line: t.line });
    };
    this.toks.forEach((t, i) => {
      if (t.type !== 'op') return;
      if (OPENERS[t.value]) stack.push(i);
      else if (t.value === ')' || t.value === ']' || t.value === '}') {
        // Unwind past unclosed inner brackets so one typo stays local.
        let k = stack.length - 1;
        while (k >= 0 && OPENERS[this.toks[stack[k]].value] !== t.value) k--;
        if (k < 0) { report(t); return; }
        if (k < stack.length - 1) report(this.toks[stack[stack.length - 1]]);
        this.match[stack[k]] = i;
        this.match[i] = stack[k];
        stack.length = k;
      }
    });
    if (stack.length) report(this.toks[stack[stack.length - 1]]);
  }

  protected newId(t: string): string {
    this.idc++;
    return `${t}${this.idc}`;
  }

  protected tok(i: number): Tok {
    return i >= 0 && i < this.limit ? this.toks[i] : this.toks[this.toks.length - 1];
  }

  protected peek(k = 0): Tok {
    return this.tok(this.pos + k);
  }

  protected atEnd(): boolean {
    return this.pos >= this.limit;
  }

  protected opAt(i: number, v: string): boolean {
    const t = this.tok(i);
    return t.type === 'op' && t.value === v;
  }

  protected isOp(v: string): boolean {
    return this.opAt(this.pos, v);
  }

  protected isKw(v?: string): boolean {
    const t = this.peek();
    return !!v && t.type === 'name' && t.value === v;
  }

  /** Token index of the bracket closing `open` (clamped to the current region). */
  protected closeOf(open: number): number {
    const m = this.match[open];
    return m > open && m < this.limit ? m : this.limit;
  }

  /** Index just past the token at `i`, jumping over a whole bracket group. */
  protected next(i: number): number {
    const t = this.tok(i);
    if (t.type === 'op' && OPENERS[t.value]) return Math.min(this.limit, this.closeOf(i) + 1);
    return i + 1;
  }

  /**
   * If the `<` at `i` opens a type-argument list, return the index just past its `>`;
   * otherwise (it is a comparison) return -1.
   */
  protected skipAngles(i: number): number {
    if (!this.opAt(i, '<')) return -1;
    let depth = 0;
    for (let k = i; k < this.limit; k = this.next(k)) {
      const t = this.toks[k];
      if (t.type === 'name' || t.type === 'number') continue;
      if (t.type !== 'op') return -1;
      if (t.value === '<') depth++;
      else if (t.value === '>') depth--;
      else if (t.value === '>>') depth -= 2;
      else if (![',', '.', '::', '*', '&', '?', ':', '[', '(', '...', '+', '=', '->'].includes(t.value)) return -1;
      if (depth <= 0) return k + 1;
    }
    return -1;
  }

  protected cursor(i = this.pos): Cursor {
    const t = this.tok(i);
    return { offset: t.offset, line: t.line, col: t.col };
  }

  /** Source span covering tokens [from, to). */
  protected span(from: number, to: number): SourceRange {
    const a = this.toks[Math.min(from, this.toks.length - 1)];
    const b = this.toks[Math.max(from, Math.min(to, this.toks.length) - 1)] ?? a;
    const lines = b.value.split('\n');
    return {
      start: a.offset,
      end: b.offset + b.value.length,
      lineStart: a.line,
      lineEnd: b.line + lines.length - 1,
      columnStart: a.col,
      columnEnd: (lines.length > 1 ? 1 : b.col) + lines[lines.length - 1].length,
    };
  }

  /** Source text covering tokens [from, to). */
  protected text(from: number, to: number): string {
    if (to <= from) return '';
    const r = this.span(from, to);
    return this.src.slice(r.start, r.end);
  }

  protected fullRange(): SourceRange {
    return { start: 0, end: this.src.length, lineStart: 1, lineEnd: this.lineStarts.length, columnStart: 1, columnEnd: 1 };
  }

  /** Add a symbol covering tokens [from, to) and link it to its parent. */
  protected emit(
    tag: string, kind: SymbolKind, name: string, from: number, to: number, parentId: string,
    extra: Partial<RawSymbol> = {},
  ): RawSymbol {
    const sym: RawSymbol = { id: this.newId(tag), kind, name, range: this.span(from, to), parentId, metadata: {}, ...extra };
    this.symbols.push(sym);
    this.addEdge(parentId, sym.id, 'contains');
    return sym;
  }

  /** Extend a symbol to the token before `to`, once its body has been parsed. */
  protected close(sym: RawSymbol, from: number, to = this.pos): void {
    sym.range = this.span(from, to);
  }

  protected addEdge(source: string | null, target: string, kind: EdgeKind, label?: string, confidence: Confidence = 'high', reason?: string): void {
    this.edges.push({ source, target, kind, label, confidence, reason });
  }

  /** Run `fn` with the readable region cut down to end at `end`. */
  protected within(end: number, fn: () => void): void {
    const saved = this.limit;
    this.limit = Math.min(saved, end);
    fn();
    this.limit = saved;
  }

  /** Parse the `{ … }` at the cursor and leave the cursor just past it. */
  protected parseBlock(parentId: string, kind: ScopeKind): void {
    const close = this.closeOf(this.pos);
    this.pos++;
    this.within(close, () => this.parseScope(parentId, kind));
    this.pos = Math.min(this.limit, close + 1);
  }

  /** Parse a braced block or a single brace-less statement; returns its span. */
  protected parseBody(parentId: string): SourceRange {
    const from = this.pos;
    if (this.isOp('{')) this.parseBlock(parentId, 'block');
    else if (this.isOp(';')) this.pos++;
    else if (!this.atEnd()) this.parseOne(parentId, 'block');
    return this.span(from, Math.max(from + 1, this.pos));
  }

  /* ----------------------------- scope walker ----------------------------- */

  protected parseScope(parentId: string, kind: ScopeKind): void {
    while (!this.atEnd()) {
      const before = this.pos;
      this.parseOne(parentId, kind);
      if (this.pos <= before) this.pos = before + 1; // always make progress
    }
  }

  protected matchesKeyword(kw?: string): boolean {
    return this.isKw(kw);
  }

  /** Modifier words that may precede a declaration. */
  protected modifiers = new Set([
    'public', 'private', 'protected', 'internal', 'static', 'final', 'abstract', 'virtual', 'override',
    'readonly', 'sealed', 'partial', 'const', 'constexpr', 'consteval', 'constinit', 'volatile', 'inline',
    'explicit', 'implicit', 'export', 'synchronized', 'native', 'transient', 'strictfp', 'async',
    'extern', 'register', 'friend', 'unsafe', 'event', 'required', 'mutable', 'thread_local', 'default',
  ]);

  /** Skip leading modifiers; returns those seen. */
  protected skipModifiers(): Set<string> {
    const seen = new Set<string>();
    while (this.peek().type === 'name' && this.modifiers.has(this.peek().value)) {
      const nx = this.peek(1);
      // `default:` / `synchronized (x)` / `friend = 1` use the word for something else.
      if (nx.type === 'op' && !['{', '[', '*', '&', '::', '~', '<', '@'].includes(nx.value)) break;
      seen.add(this.peek().value);
      this.pos++;
      if (this.peek().type === 'string') this.pos++; // extern "C"
    }
    return seen;
  }

  /** Parse exactly one declaration or statement. */
  protected parseOne(parentId: string, scope: ScopeKind): void {
    const c = this.cfg;
    const first = this.peek();

    if (first.type === 'op') {
      if (first.value === '{') { this.parseBlock(parentId, scope === 'class' ? 'function' : scope); return; }
      if (first.value === ';' || first.value === '}' || first.value === ')' || first.value === ']' || first.value === ',') {
        this.pos++;
        return;
      }
      if (first.value === '@') { // Java annotation
        this.pos += 2;
        while (this.isOp('.')) this.pos += 2;
        if (this.isOp('(')) this.pos = this.next(this.pos);
        return;
      }
      if (first.value === '[' && c.language === 'csharp') { // attribute
        this.pos = this.next(this.pos);
        return;
      }
    }

    if (first.type === 'name' && first.value.startsWith('#')) { this.parsePreprocessor(parentId); return; }

    const start = this.pos;
    if (this.visitSpecial(parentId, scope)) return;
    this.pos = start;
    const mods = this.skipModifiers();
    // `public:` — an access label, not a declaration.
    if (scope === 'class' && this.peek().type === 'name' && this.opAt(this.pos + 1, ':') &&
        ['public', 'private', 'protected'].includes(this.peek().value)) {
      this.pos += 2;
      return;
    }
    if (this.isOp('{')) return; // `static { … }` / `unsafe { … }`: the block is next

    if (this.isKw(c.moduleKeyword) || this.isKw(c.namespaceKeyword)) { this.parseModule(parentId, start); return; }
    if (this.isKw(c.importKeyword)) { this.parseImport(parentId); return; }
    if (this.isKw('template') && this.opAt(this.pos + 1, '<')) {
      const past = this.skipAngles(this.pos + 1);
      this.pos = past > 0 ? past : this.pos + 1;
      this.parseOne(parentId, scope);
      return;
    }
    if (this.isKw(c.typeKeyword) && this.parseTypeAlias(parentId, start)) return;
    if (this.startsTypeDefinition()) { this.parseTypeDefinition(parentId, start); return; }
    if (this.isKw(c.functionKeyword) && this.parseKeywordFunction(parentId, scope, start)) return;

    if (this.isKw(c.ifKeyword)) { this.parseIf(parentId); return; }
    if (this.isKw(c.forKeyword) || this.isKw(c.foreachKeyword)) { this.parseFor(parentId); return; }
    if (this.isKw(c.whileKeyword)) { this.parseWhile(parentId); return; }
    if (this.isKw(c.doKeyword)) { this.parseDoWhile(parentId); return; }
    if (this.isKw(c.matchKeyword)) { this.parseMatch(parentId); return; }
    if (this.isKw(c.switchKeyword) || c.extraSwitchKeywords?.some((k) => this.isKw(k))) { this.parseSwitch(parentId); return; }
    if (this.isKw(c.returnKeyword)) { this.parseReturn(parentId); return; }
    if (this.isKw(c.throwKeyword)) { this.parseThrow(parentId); return; }
    if (this.isKw(c.tryKeyword)) { this.parseTry(parentId); return; }

    this.parseStatement(parentId, scope, start, mods);
  }

  /** Language hook. Return true when the construct at the cursor was consumed. */
  protected visitSpecial(_parentId: string, _scope: ScopeKind): boolean {
    return false;
  }

  /* ----------------------------- modules & imports ----------------------------- */

  protected parsePreprocessor(parentId: string): void {
    const line = this.peek().value;
    const at = this.pos++;
    const inc = line.match(/^#\s*include\s*([<"])([^>"]+)[>"]/);
    if (inc) {
      const sym = this.emit('imp', 'import', inc[2], at, at + 1, parentId, { importTarget: inc[2], isExternal: inc[1] === '<' });
      this.addEdge(sym.id, sym.id, 'imports', inc[2]);
      return;
    }
    const def = line.match(/^#\s*define\s+([A-Za-z_]\w*)(\([^)]*\))?\s*([\s\S]*)/);
    // Include guards (`#define FOO_H`) carry no value and are only noise in a graph.
    if (def && def[3]) {
      this.emit('var', 'variable', def[1], at, at + 1, parentId, { metadata: { kind: 'macro', value: def[3] } });
    }
  }

  protected parseModule(parentId: string, start: number): void {
    this.pos++; // keyword
    const from = this.pos;
    while (this.peek().type === 'name' || this.isOp('.') || this.isOp('::')) {
      if (this.pos > from && this.peek().type === 'name' && this.tok(this.pos - 1).type === 'name') break;
      this.pos++;
    }
    const name = this.text(from, this.pos) || '(anonymous)';
    const sym = this.emit('mod', 'module', name, start, this.pos, parentId);
    if (this.isOp('{')) this.parseBlock(sym.id, 'namespace');
    else if (this.isOp(';')) this.pos++;
    this.close(sym, start);
  }

  protected parseImport(parentId: string): void {
    const start = this.pos;
    this.pos++; // keyword
    // C# resource blocks: `using (var s = …) { … }` and `using var s = …;`
    if (this.isOp('(')) {
      const close = this.closeOf(this.pos);
      this.captureCalls(parentId, this.pos + 1, close);
      this.pos = Math.min(this.limit, close + 1);
      return;
    }
    if (this.isKw('var')) return;
    const end = this.statementEnd(this.pos);
    const target = this.text(this.pos, end).replace(/^static\s+/, '').replace(/["'`]/g, '').replace(/\s+/g, ' ').trim();
    this.addImport(parentId, target || this.toks[start].value, start, end);
    this.pos = end;
    if (this.isOp(';')) this.pos++;
  }

  protected addImport(parentId: string, target: string, from: number, to: number): void {
    const isExternal = !target.startsWith('.') && !target.startsWith('/');
    const sym = this.emit('imp', 'import', target, from, to, parentId, { importTarget: target, isExternal });
    this.addEdge(sym.id, sym.id, 'imports', target);
  }

  /* ----------------------------- types ----------------------------- */

  private isTypeKeyword(v: string): boolean {
    const c = this.cfg;
    return v === c.classKeyword || v === c.structKeyword || v === c.interfaceKeyword || v === c.enumKeyword ||
      !!c.extraClassKeywords?.includes(v);
  }

  /** `struct Foo {` defines a type; `struct Foo *p = …` merely mentions one. */
  protected startsTypeDefinition(): boolean {
    const t = this.peek();
    if (t.type !== 'name' || !this.isTypeKeyword(t.value)) return false;
    let i = this.pos + 1;
    while (this.tok(i).type === 'name' && this.isTypeKeyword(this.tok(i).value)) i++; // `enum class`
    if (this.opAt(i, '{')) return true;
    if (this.tok(i).type !== 'name') return false;
    i++;
    const nx = this.tok(i);
    if (nx.type === 'name') {
      return [this.cfg.extendsKeyword, this.cfg.implementsKeyword, 'where', 'final', 'permits'].includes(nx.value);
    }
    return nx.type === 'op' && ['{', ':', ';', '<', '('].includes(nx.value);
  }

  protected parseTypeDefinition(parentId: string, start: number, fallbackName = '(anonymous)'): RawSymbol | null {
    const c = this.cfg;
    const kw = this.peek().value;
    this.pos++;
    while (this.peek().type === 'name' && this.isTypeKeyword(this.peek().value)) this.pos++;
    let name = fallbackName;
    if (this.peek().type === 'name') { name = this.peek().value; this.pos++; }
    // A bodiless `struct Foo;` only announces the type in C/C++.
    if (this.isOp(';') && (c.language === 'c' || c.language === 'cpp')) { this.pos++; return null; }

    const kind: SymbolKind =
      kw === c.enumKeyword ? 'enum'
        : kw === c.interfaceKeyword ? 'interface'
          : kw === 'struct' || kw === 'union' ? 'struct' : 'class';
    const sym = this.emit(kind === 'enum' ? 'enum' : kind === 'interface' ? 'iface' : 'cls', kind, name, start, this.pos, parentId,
      { params: [], metadata: { variant: kw } });
    if (!this.typeIndex.has(name)) this.typeIndex.set(name, sym.id);

    const generic = this.skipAngles(this.pos);
    if (generic > 0) this.pos = generic;
    if (this.isOp('(')) this.pos = this.next(this.pos); // record / tuple-struct components
    this.parseBases(sym, kind);

    if (this.isOp('{')) {
      if (kind === 'enum') {
        // Constants first; Java allows members after a `;`.
        const close = this.closeOf(this.pos);
        let i = this.pos + 1;
        while (i < close && !this.opAt(i, ';')) i = this.next(i);
        this.pos = Math.min(i + 1, close);
        this.within(close, () => this.parseScope(sym.id, 'class'));
        this.pos = Math.min(this.limit, close + 1);
      } else {
        this.parseBlock(sym.id, 'class');
      }
    }
    this.close(sym, start);
    if (this.isOp(';')) this.pos++;
    return sym;
  }

  /** `: public Base, IFace` / `extends Base implements I, J` up to the body. */
  protected parseBases(sym: RawSymbol, symKind: SymbolKind): void {
    let kind: 'inherits' | 'implements' = 'inherits';
    let last = '';
    const flush = () => {
      if (last) this.addEdge(sym.id, sym.id, this.baseKind(last, kind, symKind), last);
      last = '';
    };
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
      const t = this.peek();
      const angle = this.skipAngles(this.pos);
      if (angle > 0) { this.pos = angle; continue; }
      if (t.type === 'name') {
        if (t.value === 'where' || t.value === 'permits') {
          flush();
          while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) this.pos++;
          return;
        }
        if (t.value === this.cfg.extendsKeyword) { flush(); kind = 'inherits'; }
        else if (t.value === this.cfg.implementsKeyword) { flush(); kind = 'implements'; }
        else if (!['public', 'private', 'protected', 'virtual', 'final'].includes(t.value)) last = t.value;
      } else if (t.value === ',' || t.value === '+') flush();
      this.pos = this.next(this.pos);
    }
    flush();
  }

  protected baseKind(_base: string, declared: 'inherits' | 'implements', _symKind: SymbolKind): 'inherits' | 'implements' {
    return declared;
  }

  /** `typedef … Name;` / `type Name = …;`. Returns true when consumed. */
  protected parseTypeAlias(parentId: string, start: number): boolean {
    this.pos++; // keyword
    if (this.startsTypeDefinition()) {
      // typedef struct Node { … } Node;
      let i = this.pos;
      while (i < this.limit && !this.opAt(i, '{') && !this.opAt(i, ';')) i++;
      const after = this.opAt(i, '{') ? this.next(i) : i;
      const alias = this.tok(after).type === 'name' ? this.tok(after).value : undefined;
      const sym = this.parseTypeDefinition(parentId, start, alias);
      if (sym && alias && !this.typeIndex.has(alias)) this.typeIndex.set(alias, sym.id);
      this.pos = Math.max(this.pos, this.statementEnd(this.pos));
      if (this.isOp(';')) this.pos++;
      return true;
    }
    const end = this.statementEnd(this.pos);
    let name = '';
    if (this.toks[start].value === 'typedef') {
      for (let i = this.pos; i < end; i = this.next(i)) if (this.tok(i).type === 'name') name = this.tok(i).value;
    } else if (this.peek().type === 'name') name = this.peek().value;
    if (!name) return false;
    const sym = this.emit('type', 'type', name, start, end, parentId);
    this.typeIndex.set(name, sym.id);
    this.pos = end;
    if (this.isOp(';')) this.pos++;
    return true;
  }

  /* ----------------------------- functions ----------------------------- */

  /**
   * Emit a function whose parameter list opens at `paren`, then parse its body. The
   * cursor ends after the body (or the prototype's `;`).
   */
  protected parseFunctionAt(parentId: string, name: string, paren: number, start: number, isMethod: boolean, mods?: Set<string>): RawSymbol {
    const close = this.closeOf(paren);
    const params = this.readParams(paren + 1, close);
    const sym = this.emit(isMethod ? 'method' : 'func', isMethod ? 'method' : 'function', name, start, close + 1, parentId,
      { params, metadata: mods?.has('async') ? { async: true } : {} });
    this.pos = Math.min(this.limit, close + 1);
    const body = this.findBody(this.pos);
    if (this.opAt(body, '{')) {
      // Constructor initializers (`: a(f(x))`) may call things too.
      if (this.isOp(':')) this.captureCalls(sym.id, this.pos + 1, body, true);
      this.pos = body;
      this.varIndex = new Map();
      this.parseBlock(sym.id, 'function');
    } else if (this.opAt(body, '=>')) {
      const end = this.statementEnd(body);
      const ret = this.emit('ret', 'return', `return ${clip(this.text(body + 1, end))}`, body + 1, end, sym.id,
        { metadata: { expression: this.text(body + 1, end) } });
      this.captureCalls(ret.id, body + 1, end);
      this.pos = end;
    } else {
      sym.metadata = { ...sym.metadata, prototype: true };
      this.pos = body;
    }
    this.close(sym, start, Math.max(this.pos, close + 1));
    if (this.isOp(';')) this.pos++;
    return sym;
  }

  /** From just after a parameter list, find the `{`, `=>` or `;` that ends the header. */
  protected findBody(i: number): number {
    const newline = this.cfg.statementTerminator === 'newline';
    for (; i < this.limit; i = this.next(i)) {
      const t = this.tok(i);
      if (t.type !== 'op') continue;
      if (t.value === '{') {
        // Go result types can contain braces of their own: `interface{}`.
        const prev = this.tok(i - 1).value;
        if (newline && (prev === 'interface' || prev === 'struct')) continue;
        return i;
      }
      if (t.value === ';' || t.value === '=>' || t.value === '}') return i;
    }
    return this.limit;
  }

  /** `fn name<T>(…)` / `func name(…)`. */
  protected parseKeywordFunction(parentId: string, scope: ScopeKind, start: number): boolean {
    if (this.peek(1).type !== 'name') return false;
    const name = this.peek(1).value;
    let i = this.pos + 2;
    const angle = this.skipAngles(i);
    if (angle > 0) i = angle;
    else if (this.opAt(i, '[')) i = this.next(i); // Go type parameters
    if (!this.opAt(i, '(')) return false;
    this.parseFunctionAt(parentId, name, i, start, scope === 'class');
    return true;
  }

  /** Split tokens [from, to) at top-level commas. */
  protected splitCommas(from: number, to: number): [number, number][] {
    const out: [number, number][] = [];
    let s = from;
    for (let i = from; i < to;) {
      const angle = this.skipAngles(i);
      if (angle > 0 && angle <= to) { i = angle; continue; }
      if (this.opAt(i, ',')) { out.push([s, i]); s = i + 1; }
      i = this.next(i);
    }
    if (s < to) out.push([s, to]);
    return out;
  }

  protected readParams(from: number, to: number): string[] {
    const names: string[] = [];
    for (const [a, b] of this.splitCommas(from, to)) {
      const n = this.paramName(a, b);
      if (n) names.push(n);
    }
    return names;
  }

  /** C-family order is `Type name = default`: the name is the last word before `=`. */
  protected paramName(from: number, to: number): string | null {
    let name: string | null = null;
    let words = 0;
    for (let i = from; i < to;) {
      const angle = this.skipAngles(i);
      if (angle > 0) { i = angle; continue; }
      const t = this.tok(i);
      if (t.type === 'op' && t.value === '=') break;
      if (t.type === 'name') { name = t.value; words++; }
      i = this.next(i);
    }
    if (words === 1 && name && this.cfg.typePrefixes?.includes(name)) return null; // `int` / `void`
    return name;
  }

  /** A prototype adds nothing once its definition is present, and would make calls ambiguous. */
  private dropPrototypes(): void {
    const defined = new Set(
      this.symbols.filter((s) => (s.kind === 'function' || s.kind === 'method') && !s.metadata?.prototype)
        .map((s) => `${s.parentId}\u0000${s.name}`),
    );
    const drop = new Set(
      this.symbols.filter((s) => s.metadata?.prototype && defined.has(`${s.parentId}\u0000${s.name}`)).map((s) => s.id),
    );
    if (!drop.size) return;
    this.symbols = this.symbols.filter((s) => !drop.has(s.id));
    this.edges = this.edges.filter((e) => !drop.has(e.target) && !(e.source && drop.has(e.source)));
  }

  /* ----------------------------- statements ----------------------------- */

  /** Index of the token that ends the statement starting at `from` (exclusive). */
  protected statementEnd(from: number): number {
    const newline = this.cfg.statementTerminator === 'newline';
    let i = from;
    while (i < this.limit) {
      if (this.opAt(i, ';') || this.opAt(i, '}')) return i;
      const last = Math.max(i, this.next(i) - 1);
      i = last + 1;
      if (newline && i < this.limit && this.toks[i].line > this.toks[last].line && this.endsStatement(this.toks[last])) return i;
    }
    return this.limit;
  }

  /** Go's semicolon insertion rule. */
  private endsStatement(t: Tok): boolean {
    return t.type !== 'op' || [')', ']', '}', '++', '--'].includes(t.value);
  }

  /**
   * Analyze a declaration head starting at `from`: the run of type/name tokens before
   * `(`, `=`, `{`, `;` or `,`. `atoms` counts independent words, so `a.b` is one atom and
   * `Foo x` is two.
   */
  protected readHead(from: number, end: number) {
    let atoms = 0;
    let nameIdx = -1;
    let qualifier = '';
    let i = from;
    while (i < end) {
      const t = this.tok(i);
      if (t.type === 'name') {
        if (NON_DECL_WORDS.has(t.value)) return null;
        if (t.value === 'operator') {
          let k = i + 1;
          while (k < end && !this.opAt(k, '(')) k++;
          if (this.opAt(k, '(') && this.match[k] === k + 1) k += this.opAt(k + 2, '(') ? 2 : 0; // operator()
          return { atoms: atoms + 1, nameIdx: i, end: k, name: this.text(i, k), qualifier };
        }
        const prev = this.tok(i - 1).value;
        const joined = i > from && (prev === '.' || prev === '::');
        if (joined) qualifier = prev === '::' && this.tok(i - 2).type === 'name' ? this.tok(i - 2).value : qualifier;
        else { atoms++; qualifier = ''; }
        nameIdx = i++;
        continue;
      }
      const angle = this.skipAngles(i);
      if (angle > 0) { i = angle; continue; }
      if (t.type === 'op' && t.value === '[') { i = this.next(i); continue; }
      if (t.type === 'op' && ['*', '&', '&&', '::', '.', '?', '~'].includes(t.value)) { i++; continue; }
      break;
    }
    if (nameIdx < 0) return null;
    const dtor = this.opAt(nameIdx - 1, '~') ? '~' : '';
    return { atoms, nameIdx, end: i, name: dtor + this.tok(nameIdx).value, qualifier };
  }

  /** Function, variable, assignment or expression statement. */
  protected parseStatement(parentId: string, scope: ScopeKind, start: number, mods: Set<string>): void {
    const from = this.pos;
    const head = this.readHead(from, this.limit);

    if (head && this.opAt(head.end, '(') && !NON_CALL_WORDS.has(head.name) && !this.opAt(head.nameIdx - 1, '.')) {
      const body = this.findBody(this.closeOf(head.end) + 1);
      const hasBody = this.opAt(body, '{') || this.opAt(body, '=>');
      const typed = head.atoms >= 2;
      const isFn =
        scope === 'class' ? true
          : scope === 'file' || scope === 'namespace' ? hasBody || typed
            : typed && hasBody && !this.assignsBefore(this.closeOf(head.end) + 1, body);
      if (isFn) {
        // `void Foo::bar() {}` belongs to Foo.
        const owner = head.qualifier ? this.typeIndex.get(head.qualifier) : undefined;
        this.parseFunctionAt(owner ?? parentId, head.name, head.end, start, scope === 'class' || !!head.qualifier, mods);
        return;
      }
      if (typed && !hasBody) { // `Foo x(3);` constructs a variable
        const end = this.statementEnd(from);
        this.addVariable(parentId, head.name, start, end, head.end, end, head.nameIdx);
        this.finish(end);
        return;
      }
    }

    // Properties: `public int X { get; set; }`
    if (scope === 'class' && head && head.atoms >= 2 && this.opAt(head.end, '{')) {
      const close = this.closeOf(head.end);
      const sym = this.emit('var', 'variable', head.name, start, close + 1, parentId, { metadata: { kind: 'property' } });
      this.captureCalls(sym.id, head.end + 1, close);
      this.pos = Math.min(this.limit, close + 1);
      if (this.isOp('=')) this.pos = this.statementEnd(this.pos);
      if (this.isOp(';')) this.pos++;
      return;
    }

    const end = this.statementEnd(from);
    const stop = head ? Math.min(head.end, end) : from;
    const declares = !!head && head.atoms >= 2 && !this.opAt(head.nameIdx - 1, '.') && !this.opAt(head.nameIdx - 1, '::');

    if (head && declares && (stop === end || [',', '=', ':=', ':', '=>'].some((o) => this.opAt(stop, o)))) {
      this.splitCommas(from, end).forEach(([a, b], n) => {
        const eq = this.findAssign(a, b);
        const nameIdx = n === 0 ? head.nameIdx : this.lastName(a, eq < 0 ? b : eq);
        if (nameIdx < 0) return;
        this.addVariable(parentId, this.tok(nameIdx).value, n === 0 ? start : a, b, eq < 0 ? b : eq + 1, b, nameIdx, { ...(mods.size ? { modifiers: [...mods] } : {}) });
      });
      this.finish(end);
      return;
    }

    this.parseAssignmentOrCalls(parentId, from, end);
    this.finish(end);
  }

  protected finish(end: number): void {
    this.pos = Math.max(this.pos, end);
    if (this.isOp(';')) this.pos++;
  }

  private assignsBefore(from: number, to: number): boolean {
    return this.findAssign(from, to) >= 0;
  }

  /** Top-level assignment operator within [from, to), or -1. */
  protected findAssign(from: number, to: number): number {
    for (let i = from; i < to; i = this.next(i)) {
      const t = this.tok(i);
      if (t.type === 'op' && ASSIGN_OPS.has(t.value)) return i;
    }
    return -1;
  }

  private lastName(from: number, to: number): number {
    let at = -1;
    for (let i = from; i < to; i = this.next(i)) if (this.tok(i).type === 'name') at = i;
    return at;
  }

  /** `x += f(y)`, `a, b := g()`, or a bare expression such as `f(x)`. */
  protected parseAssignmentOrCalls(parentId: string, from: number, end: number): void {
    const eq = this.findAssign(from, end);
    if (eq > from) {
      const op = this.tok(eq).value;
      for (const [a, b] of this.splitCommas(from, eq)) {
        const name = this.text(a, b);
        if (!name || name === '_') continue;
        const sym = this.emit('var', 'variable', clip(name), from, end, parentId,
          { metadata: { ...(op === ':=' ? {} : { op }), value: this.text(eq + 1, end) } });
        this.varIndex.set(name, sym.id);
      }
    }
    this.captureCalls(parentId, from, end);
  }

  /** Emit a variable / pointer / reference whose initializer is tokens [rhsFrom, rhsTo). */
  protected addVariable(
    parentId: string, name: string, from: number, to: number, rhsFrom: number, rhsTo: number, nameIdx: number,
    metadata: Record<string, unknown> = {},
  ): RawSymbol {
    const isC = this.cfg.language === 'c' || this.cfg.language === 'cpp';
    const sigil = isC ? this.tok(nameIdx - 1).value : '';
    const kind: SymbolKind = sigil === '*' ? 'pointer' : sigil === '&' ? 'reference' : 'variable';
    const sym = this.emit(kind === 'variable' ? 'var' : 'ptr', kind, name, from, to, parentId,
      { metadata: { ...metadata, value: this.text(rhsFrom, rhsTo) } });
    if (kind !== 'variable') {
      let i = rhsFrom;
      if (this.opAt(i, '&')) i++;
      const t = this.tok(i);
      if (i < rhsTo && t.type === 'name' && !this.opAt(i + 1, '(') && !NON_CALL_WORDS.has(t.value) && !['NULL', 'nullptr'].includes(t.value)) {
        sym.metadata = { ...sym.metadata, target: t.value };
        this.addEdge(sym.id, this.varIndex.get(t.value) ?? sym.id, 'pointer-to', t.value, 'high', `'${name}' refers to '${t.value}'`);
      }
    }
    this.varIndex.set(name, sym.id);
    this.captureCalls(parentId, rhsFrom, rhsTo);
    return sym;
  }

  /* ----------------------------- calls ----------------------------- */

  /**
   * Record every call in tokens [from, to) as an `expression` child of `parentId`.
   * `order` places header calls (an `if` test) before the statement they belong to.
   */
  protected captureCalls(parentId: string, from: number, to: number, initializers = false, order?: number): void {
    const end = Math.min(to, this.limit);
    for (let i = from; i < end; i++) {
      const t = this.toks[i];
      if (t.type !== 'name' || NON_CALL_WORDS.has(t.value) || t.value.startsWith('#')) continue;
      let paren = i + 1;
      let macro = false;
      if (this.cfg.language === 'rust' && this.opAt(paren, '!') && ['(', '[', '{'].includes(this.tok(paren + 1).value)) {
        macro = true;
        paren++;
      } else {
        if (this.opAt(paren, '::') && this.opAt(paren + 1, '<')) paren++; // turbofish
        const angle = this.skipAngles(paren);
        if (angle > 0) paren = angle;
      }
      if (!macro && !this.opAt(paren, '(')) continue;

      // Walk back over `a.b::c` to recover the receiver.
      let s = i;
      while (s - 2 >= from && ['.', '->', '::'].includes(this.toks[s - 1].value) && this.toks[s - 2].type === 'name') s -= 2;
      const chained = s === i && ['.', '->', '::'].includes(this.tok(i - 1).value);
      const before = this.tok(s - 1).value;
      const isNew = before === 'new';
      // `Foo bar(` inside an initializer list or lambda is still just a call; members are not.
      if (initializers && !chained && !this.typeIndex.has(t.value) && s === i && [':', ','].includes(before)) continue;
      const callee = (chained ? '?.' : '') + this.text(s, i + 1).replace(/->/g, '.').replace(/\s+/g, '') + (macro ? '!' : '');
      const closing = Math.min(this.closeOf(paren) + 1, this.toks.length - 1);
      const awaited = !!this.cfg.awaitKeyword &&
        (before === this.cfg.awaitKeyword || (this.opAt(closing, '.') && this.tok(closing + 1).value === this.cfg.awaitKeyword));

      const sym = this.emit('call', 'expression', `${callee}(...)`, s, closing, parentId, {
        metadata: { callee, ...(isNew ? { isNew: true } : {}), ...(order !== undefined ? { order } : {}) },
      });
      if (awaited) this.addEdge(parentId, sym.id, 'await', callee, 'medium', `Awaits '${callee}'`);
    }
  }

  /* ----------------------------- control flow ----------------------------- */

  /**
   * Read a control-flow header at the cursor: `( … )`, or everything up to the `{` for
   * languages without parentheses. Leaves the cursor at the body.
   */
  protected readHeader(): { from: number; to: number; text: string } {
    let from = this.pos;
    let to: number;
    const parenless = !!this.cfg.functionKeyword;
    if (this.isOp('(') && !parenless) {
      to = this.closeOf(this.pos);
      from++;
      this.pos = Math.min(this.limit, to + 1);
    } else {
      to = from;
      while (to < this.limit && !this.opAt(to, '{')) to = this.next(to);
      this.pos = to;
    }
    return { from, to, text: this.text(from, to) };
  }

  protected parseIf(parentId: string, start = this.pos, isElseIf = false): RawSymbol {
    this.pos++; // if
    if (this.isKw('constexpr')) this.pos++;
    const h = this.readHeader();
    const span = this.span(start, this.pos);
    const info: ConditionInfo = { conditionKind: isElseIf ? 'else-if' : 'if', test: h.text, trueRange: span, falseRange: span };
    const sym = this.emit('cond', 'condition', `${isElseIf ? 'else if' : 'if'} (${clip(h.text)})`, start, this.pos, parentId, { condition: info });
    this.captureCalls(parentId, h.from, h.to, false, span.start - 0.5);
    info.trueRange = this.parseBody(sym.id);
    if (this.isKw(this.cfg.elseKeyword)) {
      this.pos++;
      const from = this.pos;
      if (this.isKw(this.cfg.ifKeyword)) this.parseIf(sym.id, from, true);
      else {
        // `else { … }` is its own block, matching the Python parser.
        const elseInfo: ConditionInfo = { conditionKind: 'else-if', test: '' };
        const at = from - 1;
        const branch = this.emit('cond', 'condition', 'else', at, from, sym.id, { condition: elseInfo });
        elseInfo.trueRange = this.parseBody(branch.id);
        this.close(branch, at);
      }
      info.falseRange = this.span(from - 1, Math.max(from + 1, this.pos));
    }
    this.close(sym, start);
    return sym;
  }

  protected emitLoop(parentId: string, start: number, name: string, loop: Omit<LoopInfo, 'bodyRange'>, h?: { from: number; to: number }): void {
    const info: LoopInfo = { ...loop, bodyRange: this.span(start, this.pos) };
    const sym = this.emit('loop', 'loop', name, start, this.pos, parentId, { loop: info });
    if (h) this.captureCalls(parentId, h.from, h.to, false, sym.range.start - 0.5);
    info.bodyRange = this.parseBody(sym.id);
    this.close(sym, start);
  }

  protected parseFor(parentId: string): void {
    const start = this.pos;
    const kw = this.peek().value;
    this.pos++;
    const h = this.readHeader();
    const parts: [number, number][] = [];
    let s = h.from;
    let each = -1;
    for (let i = h.from; i < h.to; i = this.next(i)) {
      const t = this.tok(i);
      if (t.type === 'op' && t.value === ';') { parts.push([s, i]); s = i + 1; }
      else if (each < 0 && ((t.type === 'op' && t.value === ':') || (t.type === 'name' && (t.value === 'in' || t.value === 'range')))) each = i;
    }
    parts.push([s, h.to]);

    if (parts.length > 1) {
      const [init, condition, update] = parts.map(([a, b]) => this.text(a, b));
      this.emitLoop(parentId, start, `for (${clip([init, condition, update ?? ''].join('; '))})`,
        { loopKind: 'for', init, condition, update: update ?? '' }, h);
    } else if (each >= 0) {
      const iterable = this.text(each + 1, h.to);
      this.emitLoop(parentId, start, `${kw} (${clip(h.text)})`, { loopKind: 'for-of', iterable, condition: iterable }, h);
    } else {
      // Go's `for cond {` and `for {`.
      this.emitLoop(parentId, start, h.text ? `for (${clip(h.text)})` : 'for (forever)', { loopKind: 'while', condition: h.text || 'true' }, h);
    }
  }

  protected parseWhile(parentId: string): void {
    const start = this.pos;
    this.pos++;
    const h = this.readHeader();
    this.emitLoop(parentId, start, `while (${clip(h.text)})`, { loopKind: 'while', condition: h.text }, h);
  }

  protected parseDoWhile(parentId: string): void {
    const start = this.pos;
    this.pos++; // do / loop
    if (this.cfg.doKeyword !== 'do') { // Rust `loop { … }`
      this.emitLoop(parentId, start, 'loop (forever)', { loopKind: 'while', condition: 'true' });
      return;
    }
    const info: LoopInfo = { loopKind: 'do-while', bodyRange: this.span(start, this.pos) };
    const sym = this.emit('loop', 'loop', 'do-while', start, this.pos, parentId, { loop: info });
    info.bodyRange = this.parseBody(sym.id);
    if (this.isKw(this.cfg.whileKeyword)) {
      this.pos++;
      const h = this.readHeader();
      info.condition = h.text;
      sym.name = `do-while (${clip(h.text)})`;
      this.captureCalls(sym.id, h.from, h.to);
      info.bodyRange = this.span(start, this.pos);
    }
    this.close(sym, start);
    if (this.isOp(';')) this.pos++;
  }

  protected parseSwitch(parentId: string): void {
    const start = this.pos;
    const kw = this.peek().value;
    this.pos++;
    const h = this.readHeader();
    const sym = this.emit('switch', 'condition', h.text ? `${kw} (${clip(h.text)})` : kw, start, this.pos, parentId,
      { condition: { conditionKind: 'switch-case', test: h.text } });
    this.captureCalls(parentId, h.from, h.to, false, sym.range.start - 0.5);
    if (this.isOp('{')) {
      const close = this.closeOf(this.pos);
      this.pos++;
      this.within(close, () => {
        while (!this.atEnd()) {
          if (!this.isCaseLabel(this.pos)) { this.pos = this.next(this.pos); continue; }
          const at = this.pos;
          let colon = at + 1;
          while (colon < this.limit && !['->', '=>', ':'].some((o) => this.opAt(colon, o))) colon = this.next(colon);
          const isDefault = this.peek().value === 'default';
          const label = isDefault ? 'default' : this.text(at + 1, colon);
          let end = colon + 1;
          while (end < this.limit && !this.isCaseLabel(end)) end = this.next(end);
          this.parseArm(sym.id, isDefault ? 'default' : `case ${clip(label)}`, label, at, colon + 1, end);
        }
      });
      this.pos = Math.min(this.limit, close + 1);
    }
    this.close(sym, start);
  }

  private isCaseLabel(i: number): boolean {
    const t = this.tok(i);
    if (t.type !== 'name') return false;
    return t.value === 'case' || (t.value === 'default' && [':', '->', '=>'].some((o) => this.opAt(i + 1, o)));
  }

  /** One `case` / match arm: a condition whose body is tokens [bodyFrom, end). */
  protected parseArm(parentId: string, name: string, test: string, from: number, bodyFrom: number, end: number): void {
    const range = this.span(Math.min(bodyFrom, end), Math.max(bodyFrom, end));
    const arm = this.emit('case', 'condition', name, from, end, parentId,
      { condition: { conditionKind: 'switch-case', test, trueRange: range } });
    this.pos = bodyFrom;
    this.within(end, () => this.parseScope(arm.id, 'block'));
    this.pos = end;
  }

  /** Rust `match x { pattern => arm, … }`. */
  protected parseMatch(parentId: string): void {
    const start = this.pos;
    this.pos++;
    const h = this.readHeader();
    const sym = this.emit('switch', 'condition', `match (${clip(h.text)})`, start, this.pos, parentId,
      { condition: { conditionKind: 'switch-case', test: h.text } });
    this.captureCalls(parentId, h.from, h.to, false, sym.range.start - 0.5);
    if (this.isOp('{')) {
      const close = this.closeOf(this.pos);
      this.pos++;
      this.within(close, () => {
        while (!this.atEnd()) {
          const at = this.pos;
          let arrow = at;
          while (arrow < this.limit && !this.opAt(arrow, '=>')) arrow = this.next(arrow);
          if (arrow >= this.limit) { this.pos = this.limit; break; }
          let end = arrow + 1;
          if (this.opAt(end, '{')) end = this.next(end);
          else while (end < this.limit && !this.opAt(end, ',')) end = this.next(end);
          const pattern = this.text(at, arrow);
          this.parseArm(sym.id, `case ${clip(pattern)}`, pattern, at, arrow + 1, end);
          if (this.isOp(',')) this.pos++;
        }
      });
      this.pos = Math.min(this.limit, close + 1);
    }
    this.close(sym, start);
    if (this.isOp(';')) this.pos++;
  }

  protected parseReturn(parentId: string): void {
    this.emitExit(parentId, 'ret', 'return', 'return');
  }

  protected parseThrow(parentId: string): void {
    this.emitExit(parentId, 'throw', 'throw', this.cfg.throwKeyword ?? 'throw');
  }

  private emitExit(parentId: string, tag: string, kind: 'return' | 'throw', word: string): void {
    const start = this.pos;
    const end = Math.max(start + 1, this.statementEnd(start));
    const expression = this.text(start + 1, end);
    const sym = this.emit(tag, kind, `${word} ${clip(expression)}`.trim(), start, end, parentId, { metadata: { expression } });
    this.captureCalls(sym.id, start + 1, end);
    this.finish(end);
  }

  protected parseTry(parentId: string): void {
    const c = this.cfg;
    const start = this.pos;
    this.pos++;
    const sym = this.emit('try', 'try', 'try', start, this.pos, parentId);
    if (this.isOp('(')) { // Java try-with-resources
      const close = this.closeOf(this.pos);
      this.captureCalls(sym.id, this.pos + 1, close);
      this.pos = Math.min(this.limit, close + 1);
    }
    if (this.isOp('{')) this.parseBlock(sym.id, 'block');
    while (this.isKw(c.catchKeyword) || this.isKw(c.finallyKeyword)) {
      const at = this.pos;
      const variant = this.isKw(c.catchKeyword) ? 'catch' : 'finally';
      this.pos++;
      let label: string = variant;
      if (this.isOp('(')) {
        const close = this.closeOf(this.pos);
        label = `catch (${clip(this.text(this.pos + 1, close))})`;
        this.pos = Math.min(this.limit, close + 1);
      }
      while (!this.atEnd() && !this.isOp('{')) this.pos = this.next(this.pos); // C# `when (…)`
      const handler = this.emit(variant, 'try', label, at, this.pos, sym.id, { metadata: { variant } });
      if (this.isOp('{')) this.parseBlock(handler.id, 'block');
      this.close(handler, at);
    }
    this.close(sym, start);
  }
}

/** Wrap a parser factory so a crash becomes a diagnostic instead of an exception. */
export function toSourceParser(language: LanguageId, create: () => CLikeParser): SourceParser {
  return {
    language,
    parse(source: string, filePath: string): ParserResult {
      try {
        return create().parse(source, filePath);
      } catch (e) {
        return {
          symbols: [],
          edges: [],
          diagnostics: [{ level: 'error', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }],
        };
      }
    },
  };
}

/** Build a SourceParser from a CLikeConfig. */
export function makeCLikeParser(cfg: CLikeConfig): SourceParser {
  return toSourceParser(cfg.language, () => new CLikeParser(cfg));
}
