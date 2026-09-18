/**
 * Rust parser (subset). Built on the shared CLikeParser.
 *
 * Captures: `fn`, `struct`, `enum`, `impl` methods (scope kind 'class'), `mod`
 * (→ module), `use` imports, `let y = &x` borrow expressions (→ `borrow` symbol +
 * `borrow-of` edge, labeled honestly as "borrow", not "valid"), `match`, control
 * flow, `async`/`.await` (→ `await` edge), `move` closures (best-effort).
 *
 * Borrow checking is a compiler concern; we surface *that a borrow exists* and which
 * binding it references, with medium confidence — never claim it is "valid".
 */

import { makeCLikeParser, CLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';
import type { Tok, Cursor } from './tokens';

const cfg: CLikeConfig = {
  language: 'rust' as LanguageId,
  moduleKeyword: 'mod',
  classKeyword: 'struct',
  structKeyword: 'struct',
  interfaceKeyword: 'trait',
  enumKeyword: 'enum',
  typeKeyword: 'type',
  importKeyword: 'use',
  matchKeyword: 'match',
  asyncKeyword: 'async',
  awaitKeyword: 'await',
  ifKeyword: 'if',
  elseKeyword: 'else',
  forKeyword: 'for',
  whileKeyword: 'while',
  doKeyword: 'loop',
  switchKeyword: 'match',
  returnKeyword: 'return',
  extraOps: [':=', '=>', '<-'],
  typePrefixes: [
    'fn', 'let', 'mut', 'pub', 'struct', 'enum', 'trait', 'impl', 'mod', 'use',
    'type', 'match', 'if', 'else', 'for', 'while', 'loop', 'async', 'await',
    'move', 'ref', 'i32', 'i64', 'u32', 'u64', 'usize', 'isize', 'f32', 'f64',
    'bool', 'char', 'str', 'String', 'Vec', 'Option', 'Result', 'Box', 'Rc',
    'Arc', 'self', 'Self', 'crate', 'super',
  ],
};

class RustParser extends CLikeParser {
  constructor() {
    super(cfg);
  }

  protected parseStatement(parentId: string, scopeKind: 'file' | 'class' | 'function' | 'block' | 'namespace'): boolean {
    // Detect `let y = &x` borrow / `let y = x` plain.
    if (this.matchesKeyword('let') || this.matchesKeyword('let')) {
      const start = this.cursor() as Cursor;
      const letTok = this.peek();
      const isLet = letTok.value === 'let';
      if (isLet) {
        this.pos++; // let
        // optional mut
        if (this.peek().value === 'mut') this.pos++;
        const nameTok = this.peek();
        const name = nameTok.type === 'name' ? nameTok.value : '(binding)';
        if (nameTok.type === 'name') this.pos++;
        // Scan the whole binding expression (up to ';' or '{') for a `&name` borrow.
        // The borrow can appear either before `=` (e.g. `let &x = ...`) or in the RHS
        // (e.g. `let b = &p.x`).
        let isBorrow = false;
        let borrowTarget: string | null = null;
        let rhsDepth = 0;
        while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) {
          const t = this.peek();
          if (t.type === 'op' && (t.value === '(' || t.value === '{')) rhsDepth++;
          else if (t.type === 'op' && (t.value === ')' || t.value === '}')) {
            if (rhsDepth > 0) rhsDepth--;
          }
          if (rhsDepth === 0 && t.type === 'op' && t.value === '&') {
            // &x borrow — next significant token (after `*`) names the borrowed binding.
            let j = this.pos + 1;
            while (j < this.toks.length && this.toks[j].type !== 'name' && this.toks[j].type !== 'op') j++;
            if (this.toks[j]?.type === 'name') {
              isBorrow = true;
              borrowTarget = this.toks[j].value;
            }
          }
          this.pos++;
        }
        const range = this.range(start, this.cursor());
        if (isBorrow) {
          const id = this.newId('borrow');
          this.addSymbol({
            id, kind: 'borrow', name, range, parentId,
            metadata: { of: borrowTarget, isBorrow: true },
          });
          this.addEdge(parentId, id, 'contains');
          if (borrowTarget) {
            this.addEdge(id, id, 'borrow-of', borrowTarget, 'medium',
              `Borrow expression: '${name}' borrows '${borrowTarget}' (statically detected; borrow-checker validity not asserted)`);
          }
        } else {
          const id = this.newId('var');
          this.addSymbol({ id, kind: 'variable', name, range, parentId, metadata: {} });
          this.addEdge(parentId, id, 'contains');
        }
        if (this.isOp(';')) this.pos++;
        return true;
      }
    }
    return super.parseStatement(parentId, scopeKind);
  }

  protected visitSpecial(parentId: string, _scopeKind: string): boolean {
    // `impl Type { ... }` or `impl Trait for Type { ... }` → scope as 'class'
    if (this.matchesKeyword('impl')) {
      const start = this.cursor() as Cursor;
      this.pos++; // impl
      // collect the type name (last name before '{')
      let typeName = '';
      while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
        const t = this.peek();
        if (t.type === 'name') typeName = t.value;
        this.pos++;
      }
      const id = this.newId('cls');
      this.addSymbol({ id, kind: 'class', name: `impl ${typeName}`, range: this.range(start, this.cursor()), parentId, params: [], metadata: { variant: 'impl', typeName } });
      this.addEdge(parentId, id, 'contains');
      if (this.isOp('{')) {
        const closeIdx = matchingBraceOffsetRust(this.toks, this.pos);
        this.pos++;
        this.scopeStack.push(id);
        this.parseScope(id, 'class');
        this.pos = closeIdx + 1;
        this.scopeStack.pop();
      } else if (this.isOp(';')) {
        this.pos++;
      }
      return true;
    }
    // `use ...;` → import
    if (this.matchesKeyword('use')) {
      this.parseImport(parentId);
      return true;
    }
    return false;
  }
}

function matchingBraceOffsetRust(toks: Tok[], from: number): number {
  let depth = 0;
  for (let k = from; k < toks.length; k++) {
    if (toks[k].value === '{') depth++;
    else if (toks[k].value === '}') {
      depth--;
      if (depth === 0) return k;
    }
  }
  return toks.length - 1;
}

export const rustParser: import('./types').SourceParser = {
  language: 'rust',
  parse(source: string, filePath: string): import('./types').ParserResult {
    try {
      return new RustParser().parse(source, filePath);
    } catch (e) {
      return { symbols: [], edges: [], diagnostics: [{ level: 'error', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }] };
    }
  },
};
