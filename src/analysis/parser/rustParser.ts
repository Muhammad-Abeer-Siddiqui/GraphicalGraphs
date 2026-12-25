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

import { CLikeParser, toSourceParser, type CLikeConfig, type ScopeKind } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'rust' as LanguageId,
  moduleKeyword: 'mod',
  lifetimes: true,
  functionKeyword: 'fn',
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
    this.modifiers = new Set(['pub', 'unsafe', 'async', 'extern', 'default', 'const']);
  }

  /** Rust parameters read `name: Type`; `&mut self` is just `self`. */
  protected paramName(from: number, to: number): string | null {
    for (let i = from; i < to; i++) {
      const t = this.tok(i);
      if (t.type === 'name' && t.value !== 'mut' && t.value !== 'ref') return t.value;
      if (t.type === 'op' && t.value === '(') return '(…)';
    }
    return null;
  }

  protected visitSpecial(parentId: string, scope: ScopeKind): boolean {
    if (this.isKw('pub') && this.opAt(this.pos + 1, '(')) { // pub(crate)
      this.pos = this.next(this.pos + 1);
      this.parseOne(parentId, scope);
      return true;
    }
    const constant = this.isKw('static') || (this.isKw('const') && !['fn', 'unsafe', 'async', 'extern'].includes(this.peek(1).value));
    if (this.isKw('let') || constant) return this.parseLet(parentId);
    if (this.isKw('impl')) return this.parseImpl(parentId);
    // The trailing expression of a function body is its return value.
    if (scope === 'function' && !this.startsStatementKeyword()) {
      const end = this.statementEnd(this.pos);
      if (end >= this.limit && end > this.pos) {
        const expression = this.text(this.pos, end);
        const flat = expression.replace(/\s+/g, ' ');
        const sym = this.emit('ret', 'return', `return ${flat.length > 40 ? `${flat.slice(0, 39)}…` : flat}`, this.pos, end, parentId,
          { metadata: { expression, implicit: true } });
        this.captureCalls(sym.id, this.pos, end);
        this.pos = end;
        return true;
      }
    }
    return false;
  }

  private startsStatementKeyword(): boolean {
    const t = this.peek();
    return t.type === 'name' && [
      'if', 'for', 'while', 'loop', 'match', 'return', 'fn', 'struct', 'enum', 'trait', 'mod', 'use', 'type',
      'pub', 'unsafe', 'async', 'const', 'extern', 'break', 'continue',
    ].includes(t.value);
  }

  /** `let y = &x` is a borrow; any other binding is a variable. */
  private parseLet(parentId: string): boolean {
    const start = this.pos;
    const end = this.statementEnd(start);
    this.pos++;
    while (this.isKw('mut') || this.isKw('ref')) this.pos++;
    const eq = this.findAssign(this.pos, end);
    const patternEnd = eq < 0 ? end : eq;
    let nameEnd = this.pos;
    while (nameEnd < patternEnd && !this.opAt(nameEnd, ':')) nameEnd = this.next(nameEnd);
    const name = this.text(this.pos, nameEnd) || '(binding)';
    const value = eq < 0 ? '' : this.text(eq + 1, end);

    let at = eq + 1;
    const borrows = eq >= 0 && this.opAt(at, '&');
    if (borrows) { at++; while (this.tok(at).value === 'mut' || this.opAt(at, '*')) at++; }
    if (borrows && this.tok(at).type === 'name') {
      const target = this.tok(at).value;
      const sym = this.emit('borrow', 'borrow', name, start, end, parentId, { metadata: { of: target, borrowTarget: target, isBorrow: true, value } });
      this.addEdge(sym.id, this.varIndex.get(target) ?? sym.id, 'borrow-of', target, 'medium',
        `Borrow expression: '${name}' borrows '${target}' (statically detected; borrow-checker validity not asserted)`);
      this.varIndex.set(name, sym.id);
    } else {
      const sym = this.emit('var', 'variable', name, start, end, parentId, { metadata: { value } });
      this.varIndex.set(name, sym.id);
    }
    if (eq >= 0) this.captureCalls(parentId, eq + 1, end);
    this.finish(end);
    return true;
  }

  /** `impl Type { … }` / `impl Trait for Type { … }`: a scope that holds methods. */
  private parseImpl(parentId: string): boolean {
    const start = this.pos;
    this.pos++;
    const generic = this.skipAngles(this.pos);
    if (generic > 0) this.pos = generic;
    let name = '';
    let trait = '';
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';') && !this.isKw('where')) {
      const angle = this.skipAngles(this.pos);
      if (angle > 0) { this.pos = angle; continue; }
      if (this.isKw('for')) { trait = name; name = ''; }
      else if (this.peek().type === 'name') name = this.peek().value;
      this.pos++;
    }
    while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) this.pos++;
    const sym = this.emit('cls', 'class', trait ? `impl ${trait} for ${name}` : `impl ${name}`, start, this.pos, parentId,
      { params: [], metadata: { variant: 'impl', typeName: name } });
    if (trait) this.addEdge(sym.id, sym.id, 'implements', trait);
    if (this.isOp('{')) this.parseBlock(sym.id, 'class');
    this.close(sym, start);
    return true;
  }
}

export const rustParser = toSourceParser('rust', () => new RustParser());
