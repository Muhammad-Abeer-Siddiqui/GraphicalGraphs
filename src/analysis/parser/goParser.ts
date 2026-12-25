/**
 * Go parser (subset). Built on the shared CLikeParser.
 *
 * Go captures: `func` (incl. methods `func (r *T) Name`), `package` (→ module),
 * `type … struct` / `type … interface`, `import` (+ grouped), `for`/`range`/`if`/
 * `switch`/`select`, and crucially `go f()` which spawns a goroutine (→ `concurrency`
 * symbol + `spawns` edge) and `chan` send/recv (best-effort).
 */

import { CLikeParser, toSourceParser, type CLikeConfig, type ScopeKind } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'go' as LanguageId,
  moduleKeyword: 'package',
  classKeyword: 'struct',
  structKeyword: 'struct',
  interfaceKeyword: 'interface',
  enumKeyword: 'const', // Go has no enum; iota-const clusters approximated
  typeKeyword: 'type',
  importKeyword: 'import',
  spawnKeyword: 'go',
  functionKeyword: 'func',
  extraSwitchKeywords: ['select'],
  ifKeyword: 'if',
  elseKeyword: 'else',
  forKeyword: 'for',
  whileKeyword: 'for', // no while in Go; for is the loop
  doKeyword: 'for',
  switchKeyword: 'switch',
  returnKeyword: 'return',
  deferKeyword: 'defer',
  statementTerminator: 'newline',
  extraOps: [':=', '<-'],
  typePrefixes: [
    'func', 'package', 'import', 'type', 'struct', 'interface', 'var', 'const',
    'map', 'chan', 'string', 'int', 'int32', 'int64', 'uint', 'byte', 'rune',
    'float64', 'bool', 'error', 'any',
  ],
};

class GoParser extends CLikeParser {
  constructor() {
    super(cfg);
    this.modifiers = new Set(); // Go has none; `const` introduces a declaration.
  }

  /** Go parameters read `name Type`; `a, b int` shares one type. */
  protected paramName(from: number, to: number): string | null {
    const t = this.tok(from);
    return from < to && t.type === 'name' ? t.value : null;
  }

  protected parseKeywordFunction(parentId: string, scope: ScopeKind, start: number): boolean {
    // Methods carry a receiver: `func (r *T) Name(...)`. They belong to T.
    if (!this.opAt(this.pos + 1, '(')) return super.parseKeywordFunction(parentId, scope, start);
    const close = this.closeOf(this.pos + 1);
    const nameTok = this.tok(close + 1);
    if (nameTok.type !== 'name' || !this.opAt(close + 2, '(')) return false;
    let owner = '';
    for (let i = this.pos + 2; i < close; i = this.next(i)) if (this.tok(i).type === 'name') owner = this.tok(i).value;
    this.parseFunctionAt(this.typeIndex.get(owner) ?? parentId, nameTok.value, close + 2, start, true);
    return true;
  }

  /** `type X struct {…}` / `type X interface {…}` / grouped `type ( … )`. */
  protected parseTypeAlias(parentId: string, start: number): boolean {
    this.pos++; // type
    if (this.isOp('(')) {
      const close = this.closeOf(this.pos);
      this.pos++;
      this.within(close, () => {
        while (!this.atEnd()) if (!this.parseTypeSpec(parentId, this.pos)) this.pos++;
      });
      this.pos = Math.min(this.limit, close + 1);
      return true;
    }
    return this.parseTypeSpec(parentId, start);
  }

  private parseTypeSpec(parentId: string, start: number): boolean {
    if (this.peek().type !== 'name') return false;
    const name = this.peek().value;
    const end = this.statementEnd(this.pos);
    let i = this.pos + 1;
    if (this.opAt(i, '[') && this.tok(this.next(i)).type === 'name') i = this.next(i); // type parameters
    const kw = this.tok(i).value;
    const kind = kw === 'struct' ? 'struct' : kw === 'interface' ? 'interface' : 'type';
    const sym = this.emit(kind === 'type' ? 'type' : 'cls', kind, name, start, end, parentId, { params: [] });
    this.typeIndex.set(name, sym.id);
    this.finish(end);
    return true;
  }

  protected parseImport(parentId: string): void {
    const start = this.pos;
    this.pos++;
    const grouped = this.isOp('(');
    const end = grouped ? this.closeOf(this.pos) : this.statementEnd(this.pos);
    for (let i = this.pos; i < end; i++) {
      if (this.tok(i).type === 'string') this.addImport(parentId, this.tok(i).value.replace(/["`]/g, ''), grouped ? i : start, i + 1);
    }
    this.pos = Math.min(this.limit, grouped ? end + 1 : end);
  }

  protected visitSpecial(parentId: string, _scope: ScopeKind): boolean {
    if (this.isKw('var') || this.isKw('const')) return this.parseVarDecl(parentId);
    if (this.isKw('go')) return this.parseSpawn(parentId);
    if (this.isKw('defer')) {
      const end = this.statementEnd(this.pos);
      this.captureCalls(parentId, this.pos + 1, end);
      this.finish(end);
      return true;
    }
    // `name := func(…) {…}` is a named function in all but syntax.
    if (this.peek().type === 'name' && this.opAt(this.pos + 1, ':=') && this.tok(this.pos + 2).value === 'func' && this.opAt(this.pos + 3, '(')) {
      const close = this.closeOf(this.pos + 3);
      if (this.opAt(this.findBody(close + 1), '{')) {
        const outer = this.varIndex;
        this.parseFunctionAt(parentId, this.peek().value, this.pos + 3, this.pos, false);
        this.varIndex = outer;
        return true;
      }
    }
    return false;
  }

  /** `var x T = v`, `const ( A = iota … )`. */
  private parseVarDecl(parentId: string): boolean {
    const start = this.pos;
    const kind = this.peek().value;
    this.pos++;
    const spec = (from: number, end: number, rangeFrom: number) => {
      const eq = this.findAssign(from, end);
      for (const [a, b] of this.splitCommas(from, eq < 0 ? end : eq)) {
        if (b > a && this.tok(a).type === 'name' && this.tok(a).value !== '_') {
          const sym = this.emit('var', 'variable', this.tok(a).value, rangeFrom, end, parentId,
            { metadata: { kind, value: eq < 0 ? '' : this.text(eq + 1, end) } });
          this.varIndex.set(sym.name, sym.id);
        }
      }
      if (eq >= 0) this.captureCalls(parentId, eq + 1, end);
    };
    if (this.isOp('(')) {
      const close = this.closeOf(this.pos);
      this.pos++;
      this.within(close, () => {
        while (!this.atEnd()) {
          const end = Math.max(this.pos + 1, this.statementEnd(this.pos));
          spec(this.pos, end, this.pos);
          this.finish(end);
        }
      });
      this.pos = Math.min(this.limit, close + 1);
    } else {
      const end = this.statementEnd(this.pos);
      spec(this.pos, end, start);
      this.finish(end);
    }
    return true;
  }

  /** `go worker(x)` / `go func() { … }()`. */
  private parseSpawn(parentId: string): boolean {
    const start = this.pos;
    const end = this.statementEnd(start);
    this.pos++;
    const isLiteral = this.isKw('func');
    let paren = this.pos;
    while (paren < end && !this.opAt(paren, '(')) paren++;
    const callee = isLiteral ? 'func' : this.text(this.pos, paren);
    const sym = this.emit('conc', 'concurrency', `go ${callee}()`, start, end, parentId, { metadata: { spawn: 'goroutine', callee } });
    this.addEdge(parentId, sym.id, 'spawns', callee, 'high', `Spawns goroutine '${callee}'`);
    const body = isLiteral ? this.findBody(this.next(paren)) : -1;
    if (body >= 0 && this.opAt(body, '{')) {
      this.pos = body;
      this.parseBlock(sym.id, 'function');
    } else {
      this.captureCalls(sym.id, this.pos, end);
    }
    this.finish(end);
    return true;
  }
}

export const goParser = toSourceParser('go', () => new GoParser());
