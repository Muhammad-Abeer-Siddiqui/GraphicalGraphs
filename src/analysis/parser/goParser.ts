/**
 * Go parser (subset). Built on the shared CLikeParser.
 *
 * Go captures: `func` (incl. methods `func (r *T) Name`), `package` (→ module),
 * `type … struct` / `type … interface`, `import` (+ grouped), `for`/`range`/`if`/
 * `switch`/`select`, and crucially `go f()` which spawns a goroutine (→ `concurrency`
 * symbol + `spawns` edge) and `chan` send/recv (best-effort).
 */

import { makeCLikeParser, CLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';
import type { Tok, Cursor } from './tokens';
import { sliceText, matchingBraceOffset } from './tokens';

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
    // 'go' and 'defer' are handled in visitSpecial; removed from typePrefixes
    // to prevent the base parser's advance loop from consuming them prematurely.
  ],
};

class GoParser extends CLikeParser {
  constructor() {
    super(cfg);
  }

  /**
   * Go methods carry a receiver: `func (r *T) Name(...)` or `func (r T) Name(...)`.
   * The receiver type names the struct, so we parent the method under that struct and
   * tag it as a method (not a free function).
   */
  protected parseStatement(parentId: string, scopeKind: 'file' | 'class' | 'function' | 'block' | 'namespace'): boolean {
    if (this.matchesKeyword('func')) {
      const start = this.cursor() as Cursor;
      // Is there a receiver? Look for `func (` (the `(` immediately after `func`).
      let j = this.pos + 1;
      while (j < this.toks.length && this.toks[j].type !== 'op' && this.toks[j].type !== 'name') j++;
      if (this.toks[j]?.type === 'op' && this.toks[j].value === '(') {
        // Extract the receiver type name — the last name before the closing `)`.
        let recvType = '';
        let k = j + 1;
        while (k < this.toks.length && !(this.toks[k].type === 'op' && this.toks[k].value === ')')) {
          const t = this.toks[k];
          if (t.type === 'name') recvType = t.value; // last name seen is the type
          k++;
        }
        // Position at the method name (first name after the receiver `)`).
        let namePos = k + 1;
        while (namePos < this.toks.length && this.toks[namePos].type !== 'op' && this.toks[namePos].type !== 'name') namePos++;
        const nameTok = this.toks[namePos];
        if (nameTok && nameTok.type === 'name') {
          const structId = this.nameIndex.get(recvType);
          const methodParent = structId ?? parentId;
          this.pos = namePos;
          this.parseFunctionLike(methodParent, true, nameTok.value, start);
          return true;
        }
      }
    }
    return super.parseStatement(parentId, scopeKind);
  }

  /** Go `type X struct {…}` / `type X interface {…}` become struct/interface symbols, not plain type aliases. */
  protected tryParseTypeAlias(parentId: string): boolean {
    const start = this.cursor();
    this.pos++; // type
    const nameTok = this.peek();
    if (nameTok.type !== 'name') return false;
    const name = nameTok.value;
    this.pos++;
    let kind: 'type' | 'struct' | 'interface' = 'type';
    if (this.isOp('=')) {
      this.pos++;
      while (!this.atEnd() && !this.isOp(';') && !this.isOp('{') && !this.isOp('}')) this.pos++;
    }
    if (this.matchesKeyword(this.cfg.structKeyword)) { kind = 'struct'; this.pos++; }
    else if (this.matchesKeyword(this.cfg.interfaceKeyword)) { kind = 'interface'; this.pos++; }
    const id = this.newId(kind === 'struct' ? 'struct' : kind === 'interface' ? 'iface' : 'type');
    this.addSymbol({ id, kind, name, range: this.range(start, this.cursor()), parentId, params: [], metadata: {} });
    this.addEdge(parentId, id, 'contains');
    this.nameIndex.set(name, id);
    if (this.isOp('{')) {
      const closeIdx = matchingBraceOffset(this.toks, this.pos);
      this.pos = closeIdx + 1;
    }
    if (this.isOp(';')) this.pos++;
    return true;
  }

  protected visitSpecial(parentId: string, _scopeKind: string): boolean {
    if (this.matchesKeyword('go')) {
      const start = this.cursor() as Cursor;
      this.pos++; // go
      // find the call name: could be `f()`, `go func(){}()`, or `go worker(x)`
      let depth = 0;
      let callee = '';
      let sawParen = false;
      const target = this.peek();
      if (target.type === 'name') {
        callee = target.value;
        this.pos++;
      } else if (target.value === 'func') {
        callee = '(anon-goroutine)';
      }
      // consume the rest of the spawn expression
      while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) {
        const t = this.peek();
        if (t.type === 'op' && t.value === '(') { sawParen = true; depth++; }
        else if (t.type === 'op' && t.value === ')') { depth--; if (depth === 0 && sawParen) { this.pos++; break; } }
        this.pos++;
      }
      const id = this.newId('conc');
      this.addSymbol({
        id, kind: 'concurrency', name: `go ${callee}()`, range: this.range(start, this.cursor()),
        parentId, metadata: { spawn: 'goroutine', callee },
      });
      this.addEdge(parentId, id, 'contains');
      this.addEdge(parentId, id, 'spawns', callee, 'high', `Spawns goroutine '${callee}'`);
      if (this.isOp(';')) this.pos++;
      return true;
    }
    if (this.matchesKeyword('defer')) {
      this.pos++;
      // skip the deferred call
      this.parseExpressionStatement(parentId);
      return true;
    }
    return false;
  }
}

export const goParser: import('./types').SourceParser = {
  language: 'go',
  parse(source: string, filePath: string): import('./types').ParserResult {
    try {
      return new GoParser().parse(source, filePath);
    } catch (e) {
      return { symbols: [], edges: [], diagnostics: [{ level: 'error', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }] };
    }
  },
};
