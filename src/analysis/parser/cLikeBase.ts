/**
 * Shared C-like base parser (C, C++, Java, C#, Go, Rust).
 *
 * These six languages share a brace/semicolon/identifier skeleton, so a single
 * scanner handles the common mechanics: declaration/class/function detection via
 * brace-balanced blocks, control-flow, calls, assignments, and pointers/borrows.
 * Each language supplies its keyword spelling through `CLikeConfig` and may add a
 * `visitSpecial` hook for idioms that have no common form (Go `go`/`chan`, Rust
 * `borrow`/`impl`, C# `Task.Run`, etc.).
 *
 * Like every parser here, this NEVER throws on malformed input — it skips what it
 * cannot classify and keeps going (partial graph + diagnostics is the contract).
 */

import type { SourceParser, ParserResult, RawSymbol, RawEdge } from './types';
import type { ConditionInfo, LoopInfo, SourceRange, EdgeKind, Confidence } from '@/types/ir';
import type { LanguageId } from '@/types/ir';
import { buildLineMap, offsetToLine, offsetToColumn } from '@/utils/source';
import { tokenizeCLike, matchingBraceOffset, sliceText, type Tok, type Cursor } from './tokens';

export interface CLikeConfig {
  language: LanguageId;
  preprocessor?: boolean;
  extraOps?: string[];
  /** File-level scope keyword that denotes a module/package (e.g. 'package', 'mod'). */
  moduleKeyword?: string;
  /** 'class' */
  classKeyword: string;
  /** 'struct' (may equal classKeyword for some langs; used for title text) */
  structKeyword: string;
  /** 'interface' */
  interfaceKeyword?: string;
  /** 'enum' */
  enumKeyword: string;
  /** 'type' alias / typedef keyword (Go 'type', Rust 'type', C 'typedef'). */
  typeKeyword?: string;
  /** 'namespace' */
  namespaceKeyword?: string;
  /** import/include keyword ('import', 'using', '#include'). */
  importKeyword?: string;
  /** 'extends' (Java). */
  extendsKeyword?: string;
  /** 'implements' (Java). */
  implementsKeyword?: string;
  /** 'async'. */
  asyncKeyword?: string;
  /** 'await'. */
  awaitKeyword?: string;
  /** 'go' goroutine spawn (Go). */
  spawnKeyword?: string;
  /** 'match' (Rust) — switch-like. */
  matchKeyword?: string;
  ifKeyword: string;
  elseKeyword: string;
  forKeyword: string;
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
  /** Tokens that may begin a type specifier (so we don't misread them as names). */
  typePrefixes?: string[];
}

interface PendingCall {
  callee: string;
  range: SourceRange;
  await: boolean;
}

export class CLikeParser {
  protected cfg: CLikeConfig;
  protected toks: Tok[] = [];
  protected src = '';
  protected lineStarts: number[] = [];
  protected symbols: RawSymbol[] = [];
  protected edges: RawEdge[] = [];
  protected idc = 0;
  protected scopeStack: string[] = [];
  protected fileId = '';
  protected diagnostics: { level: 'error' | 'warning' | 'info'; message: string }[] = [];

  protected addDiag(message: string, level: 'error' | 'warning' | 'info' = 'info'): void {
    this.diagnostics.push({ level, message });
  }
  /** Name -> symbol id, for call resolution by the IR builder (best-effort local index). */
  protected nameIndex = new Map<string, string>();

  constructor(cfg: CLikeConfig) {
    this.cfg = cfg;
  }

  parse(source: string, filePath: string): ParserResult {
    this.src = source;
    this.lineStarts = buildLineMap(source);
    this.toks = tokenizeCLike(source, { preprocessor: this.cfg.preprocessor, extraOps: this.cfg.extraOps });
    this.idc = 0;
    this.symbols = [];
    this.edges = [];
    this.diagnostics = [];
    this.nameIndex = new Map();
    this.scopeStack = [];

    const fileId = this.newId('file');
    this.fileId = fileId;
    this.addSymbol({ id: fileId, kind: 'file', name: filePath, range: this.fullRange(), parentId: null, metadata: {} });
    this.scopeStack.push(fileId);

    this.parseScope(fileId, 'file');

    return { symbols: this.symbols, edges: this.edges, diagnostics: this.diagnostics };
  }

  /* ----------------------------- primitives ----------------------------- */

  protected newId(t: string): string {
    this.idc++;
    return `${t}${this.idc}`;
  }

  protected peek(k = 0): Tok {
    return this.toks[Math.min(this.pos + k, this.toks.length - 1)];
  }

  protected get pos(): number {
    return this._pos;
  }

  protected set pos(v: number) {
    this._pos = v;
  }

  private _pos = 0;

  protected atEnd(): boolean {
    return this.peek().type === 'eof';
  }

  /**
   * True when the current token ends a statement's line. Used for languages that omit
   * the `;` terminator (Go): if the next significant token is on a new line, we've
   * reached the end of this statement.
   */
  protected atLineEnd(): boolean {
    const t = this.peek();
    if (t.type === 'eof') return true;
    // Scan ahead for next non-whitespace token (skip comments not in tokens).
    let nextIdx = this.pos + 1;
    while (nextIdx < this.toks.length && this.toks[nextIdx].type === 'eof') nextIdx++;
    if (nextIdx >= this.toks.length) return true;
    const nextTok = this.toks[nextIdx];
    return nextTok.line > t.line;
  }

  protected range(start: Cursor, end: Cursor): SourceRange {
    return {
      start: start.offset,
      end: end.offset,
      lineStart: start.line,
      lineEnd: end.line,
      columnStart: start.col,
      columnEnd: end.col,
    };
  }

  protected fullRange(): SourceRange {
    return {
      start: 0,
      end: this.src.length,
      lineStart: 1,
      lineEnd: this.lineStarts.length,
      columnStart: 1,
      columnEnd: 1,
    };
  }

  protected addSymbol(s: RawSymbol): string {
    this.symbols.push(s);
    return s.id;
  }

  protected addEdge(source: string | null, target: string, kind: EdgeKind, label?: string, confidence: Confidence = 'high', reason?: string): void {
    this.edges.push({ source, target, kind, label, confidence, reason });
  }

  protected get parent(): string {
    return this.scopeStack[this.scopeStack.length - 1] ?? this.fileId;
  }

  protected isOp(v: string): boolean {
    return this.peek().type === 'op' && this.peek().value === v;
  }

  protected isKw(v: string): boolean {
    return this.peek().type === 'name' && this.peek().value === v;
  }

  /* ----------------------------- scope walker ----------------------------- */

  /**
   * Parse a brace-balanced (or file-level) scope. `scopeKind` tells us whether we
   * are inside a class/struct (so bare `[type] name (` is a method) vs a file/function.
   */
  protected parseScope(parentId: string, scopeKind: 'file' | 'class' | 'function' | 'block' | 'namespace'): void {
    // console.log(`DEBUG parseScope ENTER: pos=0, src length=${this.src.length}`);
    let guard = 0;
    while (!this.atEnd()) {
      if (guard++ > this.toks.length * 4 + 64) {
        // Safety valve: if we ever loop without making progress we bail rather than hang.
        this.addDiag('Parser abandoned scope to avoid infinite loop.', 'info');
        break;
      }
      const tok = this.peek();
      if (tok.type === 'op' && tok.value === '}') {
        // closing brace of this scope — caller consumes it.
        if ((globalThis as any).__DBG) console.log('SCOPE exit', scopeKind, 'at }');
        return;
      }
      // Skip leading modifiers (public/private/static/async/...) so `public class X`
      // and `static async Task` resolve to the real declaration keyword.
      this.skipModifiers();
      // Access-specifier labels inside a class/struct body: `public:`, `private:`, `protected:`.
      if (scopeKind === 'class' && tok.type === 'name' && CLikeParser.ACCESS_LABELS.has(tok.value)) {
        const after = this.toks[this.pos + 1];
        if (after && after.type === 'op' && after.value === ':') {
          this.pos += 2;
          continue;
        }
      }
      const before = this.pos;

      // module / package / namespace keyword at scope start
      if (this.matchesKeyword(this.cfg.moduleKeyword) || this.matchesKeyword(this.cfg.namespaceKeyword)) {
        this.parseModuleOrNamespace(parentId);
        continue;
      }

      // import / include / using-as-import
      // In preprocessor mode the whole `#include <x.h>` line is one token, so we also
      // match by prefix.
      if (this.matchesKeyword(this.cfg.importKeyword) ||
          (this.cfg.importKeyword?.startsWith('#') && this.peek().type === 'name' && this.peek().value.startsWith(this.cfg.importKeyword))) {
        this.parseImport(parentId);
        continue;
      }

      // class / struct / interface / enum / type-alias
      if (this.matchesKeyword(this.cfg.classKeyword) || this.matchesKeyword(this.cfg.structKeyword)) {
        this.parseClassLike(parentId);
        continue;
      }
      if (this.matchesKeyword(this.cfg.interfaceKeyword)) {
        this.parseInterface(parentId);
        continue;
      }
      if (this.matchesKeyword(this.cfg.enumKeyword)) {
        this.parseEnum(parentId);
        continue;
      }
      if (this.matchesKeyword(this.cfg.typeKeyword)) {
        if (this.tryParseTypeAlias(parentId)) continue;
      }

      // control flow
      if (this.matchesKeyword(this.cfg.ifKeyword)) { this.parseIf(parentId); continue; }
      if (this.matchesKeyword(this.cfg.forKeyword)) { this.parseLoop(parentId, 'for'); continue; }
      if (this.matchesKeyword(this.cfg.whileKeyword)) { this.parseLoop(parentId, 'while'); continue; }
      if (this.matchesKeyword(this.cfg.doKeyword)) { this.parseDoWhile(parentId); continue; }
      if (this.matchesKeyword(this.cfg.switchKeyword)) { this.parseSwitch(parentId); continue; }
      if (this.matchesKeyword(this.cfg.matchKeyword)) { this.parseMatch(parentId); continue; }
      if (this.matchesKeyword(this.cfg.returnKeyword)) { this.parseReturn(parentId); continue; }
      if (this.matchesKeyword(this.cfg.throwKeyword)) { this.parseThrow(parentId); continue; }
      if (this.matchesKeyword(this.cfg.tryKeyword)) { this.parseTry(parentId); continue; }
      if (this.matchesKeyword(this.cfg.deferKeyword)) { this.skipStatement(parentId); continue; }

      // language-specific hook (Go go/chan, Rust impl/borrow, C# Task.Run hint)
      if (this.visitSpecial(parentId, scopeKind)) continue;

      // function / method / variable / expression statement
      const consumed = this.parseStatement(parentId, scopeKind);
      if (!consumed && this.pos === before) {
        // nothing recognized — skip to statement end to avoid infinite loop
        this.skipStatement(parentId);
        if (this.pos === before) { this.pos++; }
      }
    }
  }

  protected matchesKeyword(kw?: string): boolean {
    return !!kw && this.isKw(kw);
  }

  /** Access-specifier labels that appear as bare `public:`/`private:`/`protected:` in a C++ class body. */
  protected static ACCESS_LABELS = new Set(['public', 'private', 'protected']);

  /** Modifier words that may precede a declaration keyword (public/private/static/async…). */
  protected static MODIFIERS = new Set([
    'public', 'private', 'protected', 'internal', 'static', 'final', 'abstract',
    'virtual', 'override', 'readonly', 'sealed', 'const', 'volatile', 'mut', 'pub',
    'unsafe', 'explicit', 'implicit', 'export', 'default', 'synchronized', 'native',
    'transient', 'strictfp', 'async', 'extern', 'register', 'auto',
  ]);

  /**
   * Advance past leading modifier tokens so `public class X`, `static async Task`,
   * `private void f()` resolve to the real declaration keyword instead of being read
   * as a variable named after the modifier.
   */
  protected skipModifiers(): void {
    let guard = 0;
    while (guard++ < 64) {
      const t = this.peek();
      if (t.type !== 'name' || !CLikeParser.MODIFIERS.has(t.value)) break;
      // Only skip if it genuinely looks like a modifier prefix: the next *significant*
      // token is either another modifier or a declaration/class keyword. Otherwise this
      // word is being used as an identifier/type and we must not consume it.
      let j = this.pos + 1;
      while (j < this.toks.length && this.toks[j].type !== 'name' && this.toks[j].type !== 'op') j++;
      const nx = this.toks[j];
      if (!nx) break;
      const nxIsModifier = nx.type === 'name' && CLikeParser.MODIFIERS.has(nx.value);
      const nxIsDecl = nx.type === 'name' && this.isDeclarationKeywordName(nx.value);
      if (nxIsModifier || nxIsDecl) this.pos = j;
      else break;
    }
  }

  /** True if `name` is one of this language's declaration-starting keywords. */
  protected isDeclarationKeywordName(name: string): boolean {
    const c = this.cfg;
    return !!(
      c.moduleKeyword === name || c.namespaceKeyword === name ||
      c.classKeyword === name || c.structKeyword === name ||
      c.interfaceKeyword === name || c.enumKeyword === name ||
      c.typeKeyword === name || c.importKeyword === name ||
      c.extendsKeyword === name || c.implementsKeyword === name ||
      c.ifKeyword === name || c.forKeyword === name || c.whileKeyword === name ||
      c.doKeyword === name || c.switchKeyword === name || c.matchKeyword === name ||
      c.returnKeyword === name || c.throwKeyword === name || c.tryKeyword === name ||
      c.deferKeyword === name
    );
  }

  protected skipStatement(parentId: string): void {
    // capture calls/refs while skipping, then advance to statement terminator
    const start = this.cursor();
    const startIdx = this.pos;
    let depth = 0;
    while (!this.atEnd()) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '{') depth++;
      else if (t.type === 'op' && t.value === '}') { if (depth > 0) depth--; else break; }
      else if (t.type === 'op' && t.value === ';') break;
      if (depth === 0 && this.cfg.statementTerminator === 'newline' && this.pos > startIdx && this.atLineEnd()) break;
      this.captureCallsInStatement();
      this.pos++;
    }
    if (this.isOp(';')) this.pos++;
  }

  /** Best-effort: when skipping a statement, still record `name(` calls as call edges. */
  protected captureCallsInStatement(): void {
    // handled by parseExpressionStream instead; kept simple here
  }

  /* ----------------------------- declarations ----------------------------- */

  protected parseModuleOrNamespace(parentId: string): void {
    const kw = this.peek().value;
    const start = this.cursor();
    this.pos++; // keyword
    let name = '';
    if (this.peek().type === 'name') {
      name = this.peek().value;
      this.pos++;
    }
    if (kw === this.cfg.moduleKeyword) {
      const id = this.newId('mod');
      this.addSymbol({ id, kind: 'module', name: name || kw, range: this.range(start, this.cursor()), parentId, metadata: {} });
      this.addEdge(parentId, id, 'contains');
      if (this.isOp('{')) {
        this.pos++;
        this.scopeStack.push(id);
        this.parseScope(id, 'namespace');
        if (this.isOp('}')) this.pos++;
        this.scopeStack.pop();
      } else if (this.isOp(';')) {
        this.pos++;
      }
      return;
    }
    // namespace
    const id = this.newId('mod');
    this.addSymbol({ id, kind: 'module', name: name || kw, range: this.range(start, this.cursor()), parentId, metadata: { variant: 'namespace' } });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'namespace');
      if (this.isOp('}')) this.pos++;
      this.scopeStack.pop();
    } else if (this.isOp(';')) {
      this.pos++;
    }
  }

  protected parseImport(parentId: string): void {
    const start = this.cursor();
    const kw = this.peek().value;
    this.pos++; // import / using / include
    let target = '';
    // #include -> next token is the path (e.g. "stdio.h"). When preprocessor mode is on,
    // the whole `#include <stdio.h>` line is captured as one name token, so we parse the
    // path straight out of the keyword string.
    if (kw.startsWith('#include')) {
      const m = kw.match(/#include\s*[<"]([^>"]+)[>"]/);
      target = m ? m[1] : kw.replace(/^#include\s*/, '').replace(/^[<"]|[>"]$/g, '');
    } else {
      // Go grouped import: `import ( "fmt" "time" )`. When we see a '(' open the block
      // and emit one import symbol per path string (Go has no ';' terminators inside).
      if (this.isOp('(')) {
        this.pos++; // (
        while (!this.atEnd() && !this.isOp(')')) {
          const t = this.peek();
          if (t.type === 'string') {
            const path = t.value.replace(/"/g, '').replace(/'/g, '').trim();
            const id = this.newId('imp');
            this.addSymbol({
              id, kind: 'import', name: path, range: this.range(this.cursor(), this.cursor()),
              parentId, importTarget: path, isExternal: true, metadata: {},
            });
            this.addEdge(parentId, id, 'contains');
            this.addEdge(id, id, 'imports', path);
          }
          this.pos++;
        }
        if (this.isOp(')')) this.pos++;
        return;
      }
      // single import: `import "fmt"` or `import java.util.List;`
      const parts: string[] = [];
      while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) {
        const t = this.peek();
        if (t.type === 'string') { parts.push(t.value); this.pos++; break; }
        if (t.type === 'name' || t.value === '.') parts.push(t.value);
        this.pos++;
      }
      target = parts.join('').replace(/"/g, '').replace(/'/g, '').trim();
    }
    const id = this.newId('imp');
    const isExternal = !target.startsWith('.') && !target.startsWith('/') && !target.startsWith('\'');
    this.addSymbol({
      id, kind: 'import', name: target || kw, range: this.range(start, this.cursor()),
      parentId, importTarget: target, isExternal, metadata: {},
    });
    this.addEdge(parentId, id, 'contains');
    this.addEdge(id, id, 'imports', target);
    if (this.isOp(';')) this.pos++;
  }

  /**
   * Parse a class/struct declaration. Handles inheritance markers:
   *  - C++  : class Dog : public Animal
   *  - Java : class Dog extends Animal, implements I
   *  - C#   : class Dog : Animal, IFace
   *  - Rust : struct Dog { ... }  (no inheritance; impl used elsewhere)
   */
  protected parseClassLike(parentId: string): void {
    const kw = this.peek().value;
    const start = this.cursor();
    this.pos++; // class / struct
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.pos++;

    // register in name index so methods/ctors resolve
    const classId = this.newId('cls');
    const kind: 'class' | 'struct' = kw === this.cfg.structKeyword ? 'struct' : 'class';
    this.addSymbol({ id: classId, kind, name, range: this.range(start, this.cursor()), parentId, params: [], metadata: { variant: kw } });
    this.addEdge(parentId, classId, 'contains');
    this.nameIndex.set(name, classId);

    // inheritance / base list
    this.parseBaseList(classId);

    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++; // consume '{'
      this.scopeStack.push(classId);
      this.parseScope(classId, 'class');
      // jump to after the matching '}'
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    } else if (this.isOp(';')) {
      this.pos++;
    }
  }

  protected parseBaseList(classId: string): void {
    // handle `:`, `extends`, `implements`
    let sawColon = false;
    if (this.isOp(':')) { this.pos++; sawColon = true; }
    if (this.matchesKeyword(this.cfg.extendsKeyword)) {
      this.pos++;
      this.consumeBase(classId, 'inherits');
    }
    if (this.matchesKeyword(this.cfg.implementsKeyword)) {
      this.pos++;
      do {
        this.consumeBase(classId, 'implements');
      } while (this.isOp(','));
    }
    if (sawColon) {
      // C++ / C# base list: a, b, c (with optional access keyword like public/private)
      while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
        const t = this.peek();
        if (t.type === 'name') {
          const base = t.value;
          this.pos++;
          this.addEdge(classId, classId, 'inherits', base);
          this.nameIndex.get(base);
          if (this.isOp(',')) { this.pos++; continue; }
          break;
        } else if (this.isOp(',')) {
          this.pos++;
          continue;
        } else {
          this.pos++;
        }
      }
    }
  }

  protected consumeBase(classId: string, kind: 'inherits' | 'implements'): void {
    const t = this.peek();
    if (t.type === 'name') {
      const base = t.value;
      this.pos++;
      this.addEdge(classId, classId, kind, base);
    }
    // skip through generics / template
    while (this.isOp('<')) {
      let depth = 0;
      while (!this.atEnd()) {
        if (this.isOp('<')) depth++;
        else if (this.isOp('>')) { depth--; if (depth === 0) { this.pos++; break; } }
        this.pos++;
      }
    }
    if (this.isOp(',')) this.pos++;
  }

  protected parseInterface(parentId: string): void {
    const start = this.cursor();
    this.pos++; // interface
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.pos++;
    const id = this.newId('iface');
    this.addSymbol({ id, kind: 'interface', name, range: this.range(start, this.cursor()), parentId, params: [], metadata: {} });
    this.addEdge(parentId, id, 'contains');
    this.nameIndex.set(name, id);
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      // interface body: methods declared without bodies (name ( ... ) ;)
      this.scopeStack.push(id);
      this.parseScope(id, 'class');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    } else if (this.isOp(';')) {
      this.pos++;
    }
  }

  protected parseEnum(parentId: string): void {
    const start = this.cursor();
    this.pos++; // enum
    const nameTok = this.peek();
    const name = nameTok.type === 'name' ? nameTok.value : '(anon)';
    if (nameTok.type === 'name') this.pos++;
    const id = this.newId('enum');
    this.addSymbol({ id, kind: 'enum', name, range: this.range(start, this.cursor()), parentId, params: [], metadata: {} });
    this.addEdge(parentId, id, 'contains');
    this.nameIndex.set(name, id);
    // skip body
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos = closeIdx + 1;
      if (this.isOp(';')) this.pos++;
    } else if (this.isOp(';')) {
      this.pos++;
    }
  }

  /** type alias: `type X = ...` (Go/Rust) or `typedef ... X;` (C). Returns true if consumed. */
  protected tryParseTypeAlias(parentId: string): boolean {
    // Rust `type X = ...;` / Go `type X struct { ... }`
    const start = this.cursor();
    this.pos++; // type
    const nameTok = this.peek();
    if (nameTok.type !== 'name') return false;
    const name = nameTok.value;
    this.pos++;
    if (this.isOp('=')) {
      this.pos++;
      // skip rhs
      while (!this.atEnd() && !this.isOp(';') && !this.isOp('{') && !this.isOp('}')) this.pos++;
    }
    // Go `type X struct { ... }`
    if (this.matchesKeyword(this.cfg.structKeyword)) {
      this.pos++;
    }
    const id = this.newId('type');
    this.addSymbol({ id, kind: 'type', name, range: this.range(start, this.cursor()), parentId, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    this.nameIndex.set(name, id);
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos = closeIdx + 1;
    }
    if (this.isOp(';')) this.pos++;
    return true;
  }

  /* ----------------------------- statements ----------------------------- */

  /**
   * Parse a top-level or in-class statement. Returns true if it consumed something.
   * Detects:
   *  - function/method: [type] name ( params ) { body }
   *  - variable/assignment: including pointers (`*p = &x`)
   *  - expression with calls
   */
  protected parseStatement(parentId: string, scopeKind: 'file' | 'class' | 'function' | 'block' | 'namespace'): boolean {
    // Save start
    const start = this.cursor();

    // `await X(...)` is an expression statement (it produces an await edge), not a
    // declaration. If we fall through to the type-prefix scan it gets misread as a
    // function named after the callee — so bail out to the expression handler.
    if (this.matchesKeyword(this.cfg.awaitKeyword)) {
      return this.parseExpressionStatement(parentId);
    }

    // Detect pointer/reference declarator at statement start:  `TYPE *name ...`
    // We look for a declarator name followed by `(` => function, else treat as var.

    // Scan a type specifier: names, *, &, ::, <>, [], but stop at the declarator name.
    let p = this.pos;
    // Reads the type prefix; returns the index of the declarator name token (or -1).
    const declNameIdx = this.findDeclaratorName(p);
    if (declNameIdx < 0) {
      // Not a declaration; treat as expression statement (capture calls).
      return this.parseExpressionStatement(parentId);
    }
    const nameTok = this.toks[declNameIdx];
    // Is it a function? name followed by ( at depth 0
    let k = declNameIdx + 1;
    // skip whitespace tokens already consumed; look at next significant
    while (k < this.toks.length && this.toks[k].type !== 'op' && this.toks[k].type !== 'name') k++;
    const afterName = this.toks[k];
    if (afterName && afterName.type === 'op' && afterName.value === '(') {
      // function/method
      this.pos = declNameIdx;
      const isMethod = scopeKind === 'class';
      this.parseFunctionLike(parentId, isMethod, nameTok.value, start);
      return true;
    }
    // Otherwise: variable or pointer declaration / assignment
    this.pos = declNameIdx;
    return this.parseVariableOrPointer(parentId, nameTok.value, start);
  }

  /** Find the declarator name: scan type prefix, return token index of `name` just before `(`. */
  protected findDeclaratorName(p: number): number {
    const typePrefixes = new Set([
      ...(this.cfg.typePrefixes ?? []),
      'const', 'static', 'public', 'private', 'protected', 'virtual', 'inline',
      'extern', 'unsigned', 'signed', 'short', 'long', 'final', 'abstract',
      'override', 'async', this.cfg.asyncKeyword ?? '', 'mut', 'pub', 'fn',
      'struct', 'class', 'enum', 'interface',
    ].filter(Boolean));
    let i = p;
    let lastNameIdx = -1; // index of the most recent type-prefix-non-prefixed name
    let bracketDepth = 0; // track [ ... ] so array dimensions like [3] don't abort the scan
    while (i < this.toks.length) {
      const t = this.toks[i];
      if (t.type === 'op') {
        if (t.value === '(') return lastNameIdx >= 0 ? lastNameIdx : -1;
        if (t.value === '[' || t.value === ']') {
          bracketDepth += t.value === '[' ? 1 : -1;
          i++;
          continue;
        }
        if (t.value === ';' || t.value === '{' || t.value === '}' || t.value === '=' || t.value === ',') {
          // This is a variable decl, not a function; the declarator name is the
          // most recent name token we saw (not a bracket/operator that followed it).
          return lastNameIdx;
        }
        // type punctuation allowed in prefix: * & :: [ ] < > .
        if (!['*', '&', '::', '[', ']', '<', '>', '.', ':'].includes(t.value)) return -1;
        i++;
        continue;
      }
      if (t.type === 'name') {
        if (typePrefixes.has(t.value)) { i++; continue; }
        // could be the declarator name
        lastNameIdx = i;
        // peek next significant
        let j = i + 1;
        while (j < this.toks.length && (this.toks[j].type !== 'op' && this.toks[j].type !== 'name')) j++;
        const nx = this.toks[j];
        if (nx && nx.type === 'op' && nx.value === '(') return i;
        // name followed by :: is a qualified prefix, keep going
        if (nx && nx.type === 'op' && nx.value === '::') { i = j + 1; continue; }
        i++;
        continue;
      }
      // numbers (array dimensions / literal initializers), strings, chars only valid
      // when nested inside a bracket group; otherwise this isn't a declaration.
      if (t.type === 'number' || t.type === 'string' || t.type === 'char') {
        if (bracketDepth > 0) { i++; continue; }
        return -1;
      }
      i++;
    }
    return -1;
  }

  protected parseFunctionLike(parentId: string, isMethod: boolean, name: string, start: Cursor): void {
    const funcId = this.newId(isMethod ? 'method' : 'func');
    // position at name token
    const params = this.collectParams();
    const range = this.range(start, this.cursor());
    this.addSymbol({
      id: funcId, kind: isMethod ? 'method' : 'function', name, range, parentId,
      params, metadata: {},
    });
    this.addEdge(parentId, funcId, 'contains');
    this.nameIndex.set(name, funcId);

    // async detection: if previous token before type prefix was 'async' keyword
    // (handled via metadata when needed)

    // find body
    // advance to '{' or ';'
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) this.pos++;
    if (this.isOp(';')) {
      this.pos++; // forward declaration / prototype
      return;
    }
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++; // consume '{'
      this.scopeStack.push(funcId);
      this.parseScope(funcId, 'function');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
  }

  protected collectParams(): string[] {
    // current token is '('
    const params: string[] = [];
    if (!this.isOp('(')) return params;
    this.pos++; // (
    let depth = 0;
    let cur = '';
    while (!this.atEnd()) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '(') { depth++; if (depth > 1) cur += '('; this.pos++; continue; }
      if (t.type === 'op' && t.value === ')') { if (depth > 0) { depth--; cur += ')'; this.pos++; continue; } else { this.pos++; break; } }
      if (t.type === 'op' && t.value === ',') { if (depth === 0) { if (cur.trim()) params.push(cur.trim().split(/\s+/).pop() || cur.trim()); cur = ''; this.pos++; continue; } }
      if (t.type === 'name') cur += t.value + ' ';
      this.pos++;
    }
    if (cur.trim()) params.push(cur.trim().split(/\s+/).pop() || cur.trim());
    return params;
  }

  protected parseVariableOrPointer(parentId: string, name: string, start: Cursor): boolean {
    // determine if this is a pointer: `TYPE *name = &other` or `TYPE *name;`
    let p = this.pos;
    // check if there's a `*` immediately before name or name itself carries pointer
    // We already positioned at the name token. Look back: is previous significant op '*'?
    let back = p - 1;
    while (back > 0 && this.toks[back].type !== 'op' && this.toks[back].type !== 'name') back--;
    const isPointer = this.toks[back] && this.toks[back].type === 'op' && this.toks[back].value === '*';

    // advance to '=' or ';' — skip any array-dimension / balanced brace initializer
    let sawAssign = false;
    let rhsTarget: string | null = null;
    while (!this.atEnd() && !this.isOp(';') && !this.isOp('{') &&
           !(this.cfg.statementTerminator === 'newline' && this.atLineEnd())) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '=') {
        sawAssign = true;
        this.pos++;
        // capture rhs; track balanced () and {} so `= {2,3,4}` / `= foo(a,b)` don't break scope.
        let depth = 0;
        let sawName = false;
        while (!this.atEnd() && !this.isOp(';')) {
          const r = this.peek();
          if (r.type === 'op' && (r.value === '(' || r.value === '{')) depth++;
          else if (r.type === 'op' && (r.value === ')' || r.value === '}')) {
            depth--;
            if (depth < 0) break;
          }
          if (depth === 0 && r.type === 'op' && r.value === '&') {
            // address-of: &target
            if (this.toks[this.pos + 1] && this.toks[this.pos + 1].type === 'name') {
              rhsTarget = this.toks[this.pos + 1].value;
            }
          }
          if (depth === 0 && !sawName && r.type === 'name') {
            rhsTarget = r.value;
            sawName = true;
          }
          this.pos++;
        }
        break;
      }
      this.pos++;
    }
    // If the statement began with a brace initializer (unlikely here), skip it as a block.
    if (this.isOp('{')) {
      const close = matchingBraceOffset(this.toks, this.pos);
      this.pos = close + 1;
    }
    const range = this.range(start, this.cursor());

    if (isPointer || sawAssign && rhsTarget) {
      const pid = this.newId('ptr');
      this.addSymbol({
        id: pid, kind: 'pointer', name, range, parentId,
        metadata: { target: rhsTarget, isPointer: isPointer },
      });
      this.addEdge(parentId, pid, 'contains');
      if (rhsTarget) {
        // pointer-to edge: honest static relation
        this.addEdge(pid, pid, 'pointer-to', rhsTarget, 'high', `Pointer '${name}' addresses '${rhsTarget}'`);
      }
    } else {
      const vid = this.newId('var');
      this.addSymbol({ id: vid, kind: 'variable', name, range, parentId, metadata: {} });
      this.addEdge(parentId, vid, 'contains');
      // capture rhs references (best-effort data flow)
      if (sawAssign && rhsTarget && rhsTarget !== name) {
        this.addEdge(vid, vid, 'data-flow', rhsTarget, 'medium');
      }
    }
    if (this.isOp(';')) this.pos++;
    return true;
  }

  protected parseExpressionStatement(parentId: string): boolean {
    // gather calls: `name(` within the statement
    const start = this.cursor();
    const startIdx = this.pos;
    const calls: PendingCall[] = [];
    let prevWasAwait = false;
    let depth = 0;
    let cur = '';
    while (!this.atEnd()) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '{') {
        // a brace initializer — consume the whole balanced block, don't terminate
        const close = matchingBraceOffset(this.toks, this.pos);
        this.pos = close + 1;
        continue;
      }
      if (t.type === 'op' && t.value === '}') { if (depth > 0) depth--; else break; }
      if (depth === 0 && t.type === 'op' && t.value === ';') { this.pos++; break; }
      if (depth === 0 && this.cfg.statementTerminator === 'newline' && this.pos > startIdx && this.atLineEnd()) { this.pos++; break; }
      if (t.type === 'name') {
        const isAwait = t.value === this.cfg.awaitKeyword;
        // look ahead for '('
        let j = this.pos + 1;
        while (j < this.toks.length && this.toks[j].type !== 'op' && this.toks[j].type !== 'name') j++;
        const nx = this.toks[j];
        if (nx && nx.type === 'op' && nx.value === '(') {
          calls.push({
            callee: t.value,
            range: this.range(start, this.cursor()),
            await: prevWasAwait || isAwait,
          });
        } else if (isAwait) {
          // `await X` where X is not immediately called — carry the await to the next
          // call in this statement (e.g. `await Task.Delay(10)` → Delay is awaited).
          prevWasAwait = true;
        } else if (t.value !== this.cfg.awaitKeyword) {
          // a non-await identifier that isn't a call breaks the await chain
          // (unless it's a member access like `Task` in `Task.Delay`).
          if (!nx || nx.value !== '.') prevWasAwait = false;
        }
      }
      this.pos++;
    }
    for (const c of calls) {
      const id = this.newId('call');
      this.addSymbol({
        id, kind: 'expression', name: `${c.callee}(...)`, range: c.range, parentId,
        metadata: { callee: c.callee },
      });
      this.addEdge(parentId, id, 'contains');
      // await edge
      if (c.await) {
        this.addEdge(parentId, id, 'await', c.callee, 'medium', `Awaits '${c.callee}'`);
      }
    }
    return true;
  }

  /* ----------------------------- control flow ----------------------------- */

  protected parseIf(parentId: string): void {
    const start = this.cursor();
    this.pos++; // if
    const condTok = this.peek();
    let endTok = condTok;
    // consume until ')' of condition, then '{'
    let depth = 0;
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '(') depth++;
      else if (t.type === 'op' && t.value === ')') { depth--; if (depth < 0) break; }
      endTok = t;
      this.pos++;
    }
    const test = sliceText(this.src, condTok.offset, endTok.offset);
    const range = this.range(start, this.cursor());
    const condId = this.newId('cond');
    const info: ConditionInfo = { conditionKind: 'if', test, trueRange: range, falseRange: range };
    this.addSymbol({ id: condId, kind: 'condition', name: `if ${test.slice(0, 40)}`, range, parentId, condition: info, metadata: {} });
    this.addEdge(parentId, condId, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(condId);
      this.parseScope(condId, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
    // else / else if
    this.parseElseChain(condId);
  }

  protected parseElseChain(prevId: string): void {
    while (this.matchesKeyword(this.cfg.elseKeyword)) {
      const start = this.cursor();
      this.pos++; // else
      let kind: 'else-if' | 'if' = 'if';
      let test = '';
      let condTok = start;
      if (this.matchesKeyword(this.cfg.ifKeyword)) {
        this.pos++; // if
        kind = 'else-if';
        condTok = this.peek();
        let endTok = condTok;
        let depth = 0;
        while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
          const t = this.peek();
          if (t.type === 'op' && t.value === '(') depth++;
          else if (t.type === 'op' && t.value === ')') { depth--; if (depth < 0) break; }
          endTok = t;
          this.pos++;
        }
        test = sliceText(this.src, condTok.offset, endTok.offset);
      }
      const range = this.range(start, this.cursor());
      const id = this.newId('cond');
      this.addSymbol({
        id, kind: 'condition', name: kind === 'else-if' ? `else if ${test.slice(0, 40)}` : 'else',
        range, parentId: prevId,
        condition: { conditionKind: kind, test, trueRange: range, falseRange: range },
        metadata: {},
      });
      this.addEdge(prevId, id, 'contains');
      if (this.isOp('{')) {
        const closeIdx = matchingBraceOffset(this.toks, this.pos);
        this.pos++;
        this.scopeStack.push(id);
        this.parseScope(id, 'block');
        this.pos = closeIdx + 1;
        this.scopeStack.pop();
      }
      prevId = id;
    }
  }

  protected parseLoop(parentId: string, kind: 'for' | 'while'): void {
    const start = this.cursor();
    this.pos++; // for / while
    const t0 = this.peek();
    let endTok = t0;
    let depth = 0;
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';') && !(kind === 'for' && this.isOp(')'))) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '(') depth++;
      else if (t.type === 'op' && t.value === ')') { depth--; if (depth < 0) break; }
      endTok = t;
      this.pos++;
    }
    const header = sliceText(this.src, t0.offset, endTok.offset);
    const range = this.range(start, this.cursor());
    const id = this.newId('loop');
    const loopInfo: LoopInfo = {
      loopKind: kind,
      condition: header,
      bodyRange: range,
    };
    this.addSymbol({ id, kind: 'loop', name: `${kind} ${header.slice(0, 40)}`, range, parentId, loop: loopInfo, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
  }

  protected parseDoWhile(parentId: string): void {
    const start = this.cursor();
    this.pos++; // do
    const range = this.range(start, this.cursor());
    const id = this.newId('loop');
    this.addSymbol({ id, kind: 'loop', name: 'do-while', range, parentId, loop: { loopKind: 'do-while', bodyRange: range }, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
    // consume trailing while(...) ;
    while (!this.atEnd() && !this.isOp(';')) this.pos++;
    if (this.isOp(';')) this.pos++;
  }

  protected parseSwitch(parentId: string): void {
    const start = this.cursor();
    this.pos++; // switch
    const t0 = this.peek();
    let endTok = t0;
    let depth = 0;
    while (!this.atEnd() && !this.isOp('{')) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '(') depth++;
      else if (t.type === 'op' && t.value === ')') { depth--; if (depth < 0) break; }
      endTok = t;
      this.pos++;
    }
    const disc = sliceText(this.src, t0.offset, endTok.offset);
    const range = this.range(start, this.cursor());
    const id = this.newId('cond');
    this.addSymbol({ id, kind: 'condition', name: `switch ${disc.slice(0, 30)}`, range, parentId, condition: { conditionKind: 'switch-case', test: disc }, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
  }

  protected parseMatch(parentId: string): void {
    // Rust match is switch-like
    const start = this.cursor();
    this.pos++; // match
    const t0 = this.peek();
    let endTok = t0;
    let depth = 0;
    while (!this.atEnd() && !this.isOp('{')) {
      const t = this.peek();
      if (t.type === 'op' && t.value === '(') depth++;
      else if (t.type === 'op' && t.value === ')') { depth--; if (depth < 0) break; }
      endTok = t;
      this.pos++;
    }
    const disc = sliceText(this.src, t0.offset, endTok.offset);
    const range = this.range(start, this.cursor());
    const id = this.newId('cond');
    this.addSymbol({ id, kind: 'condition', name: `match ${disc.slice(0, 30)}`, range, parentId, condition: { conditionKind: 'switch-case', test: disc }, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
  }

  protected parseReturn(parentId: string): void {
    const start = this.cursor();
    this.pos++; // return
    let endTok = start;
    while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) { endTok = this.peek(); this.pos++; }
    const expr = sliceText(this.src, start.offset, endTok.offset).replace(/^return/, '').trim();
    const range = this.range(start, this.cursor());
    const id = this.newId('ret');
    this.addSymbol({ id, kind: 'return', name: `return ${expr.slice(0, 40)}`, range, parentId, metadata: { expression: expr } });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp(';')) this.pos++;
  }

  protected parseThrow(parentId: string): void {
    const start = this.cursor();
    this.pos++; // throw
    let endTok = start;
    while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) { endTok = this.peek(); this.pos++; }
    const expr = sliceText(this.src, start.offset, endTok.offset).replace(/^(throw|raise)/, '').trim();
    const range = this.range(start, this.cursor());
    const id = this.newId('throw');
    this.addSymbol({ id, kind: 'throw', name: `${this.cfg.throwKeyword ?? 'throw'} ${expr.slice(0, 40)}`, range, parentId, metadata: { expression: expr } });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp(';')) this.pos++;
  }

  protected parseTry(parentId: string): void {
    const start = this.cursor();
    this.pos++; // try
    const range = this.range(start, this.cursor());
    const id = this.newId('try');
    this.addSymbol({ id, kind: 'try', name: 'try', range, parentId, metadata: {} });
    this.addEdge(parentId, id, 'contains');
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos++;
      this.scopeStack.push(id);
      this.parseScope(id, 'block');
      this.pos = closeIdx + 1;
      this.scopeStack.pop();
    }
    // catch / finally / except
    while (this.atEnd() === false) {
      if (this.matchesKeyword(this.cfg.catchKeyword)) {
        const s = this.cursor();
        this.pos++;
        // optional ( Exception e )
        if (this.isOp('(')) { let d = 0; while (!this.atEnd()) { const t = this.peek(); if (t.type === 'op' && t.value === '(') d++; else if (t.type === 'op' && t.value === ')') { d--; this.pos++; if (d === 0) break; } else this.pos++; } }
        const cid = this.newId('catch');
        this.addSymbol({ id: cid, kind: 'try', name: `catch`, range: this.range(s, this.cursor()), parentId: id, metadata: { variant: 'catch' } });
        this.addEdge(id, cid, 'contains');
        if (this.isOp('{')) {
          const ci = matchingBraceOffset(this.toks, this.pos);
          this.pos++;
          this.scopeStack.push(cid);
          this.parseScope(cid, 'block');
          this.pos = ci + 1;
          this.scopeStack.pop();
        }
        continue;
      }
      if (this.matchesKeyword(this.cfg.finallyKeyword)) {
        const s = this.cursor();
        this.pos++;
        const fid = this.newId('finally');
        this.addSymbol({ id: fid, kind: 'try', name: 'finally', range: this.range(s, this.cursor()), parentId: id, metadata: { variant: 'finally' } });
        this.addEdge(id, fid, 'contains');
        if (this.isOp('{')) {
          const fi = matchingBraceOffset(this.toks, this.pos);
          this.pos++;
          this.scopeStack.push(fid);
          this.parseScope(fid, 'block');
          this.pos = fi + 1;
          this.scopeStack.pop();
        }
        continue;
      }
      break;
    }
  }

  /* ----------------------------- language hooks ----------------------------- */

  /**
   * Override in subclasses to handle idioms with no common form. Return true if the
   * current token was consumed. Default: nothing.
   */
  protected visitSpecial(_parentId: string, _scopeKind: string): boolean {
    return false;
  }

  protected cursor(): Cursor {
    const t = this.peek();
    return { offset: t.offset, line: t.line, col: t.col };
  }
}

/** Build a SourceParser from a CLikeConfig. */
export function makeCLikeParser(cfg: CLikeConfig): SourceParser {
  const parser = new CLikeParser(cfg);
  return {
    language: cfg.language,
    parse(source: string, filePath: string): ParserResult {
      try {
        return parser.parse(source, filePath);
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
