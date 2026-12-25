/**
 * C# parser (subset). Built on the shared CLikeParser.
 *
 * Captures: `class` with `: Base, IFace` (→ `inherits` for base, `implements` for
 * interfaces), `interface`, `enum`, `struct`, methods, `using` imports, `namespace`,
 * control flow, try/catch/finally, `new`, calls, `async`/`await` (→ `await` edge),
 * `delegate` (best-effort), and `Task.Run(...)` spawn hint (→ `spawns`).
 */

import { CLikeParser, toSourceParser, type CLikeConfig, type ScopeKind } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'csharp' as LanguageId,
  classKeyword: 'class',
  structKeyword: 'struct',
  extraClassKeywords: ['record'],
  interfaceKeyword: 'interface',
  enumKeyword: 'enum',
  importKeyword: 'using',
  namespaceKeyword: 'namespace',
  asyncKeyword: 'async',
  awaitKeyword: 'await',
  ifKeyword: 'if',
  elseKeyword: 'else',
  forKeyword: 'for',
  foreachKeyword: 'foreach',
  whileKeyword: 'while',
  doKeyword: 'do',
  switchKeyword: 'switch',
  returnKeyword: 'return',
  throwKeyword: 'throw',
  tryKeyword: 'try',
  catchKeyword: 'catch',
  finallyKeyword: 'finally',
  typePrefixes: [
    'public', 'private', 'protected', 'internal', 'static', 'readonly', 'virtual',
    'override', 'abstract', 'sealed', 'async', 'void', 'int', 'long', 'short',
    'byte', 'double', 'float', 'decimal', 'bool', 'char', 'string', 'var',
    'class', 'interface', 'enum', 'struct', 'namespace', 'using', 'Task', 'List',
    'Dictionary', 'IEnumerable', 'object',
  ],
};

class CSharpParser extends CLikeParser {
  constructor() {
    super(cfg);
  }

  /** `: Base, IFace` does not say which is which; the `I` prefix convention does. */
  protected baseKind(base: string, _declared: 'inherits' | 'implements'): 'inherits' | 'implements' {
    return /^I[A-Z]/.test(base) ? 'implements' : 'inherits';
  }

  protected visitSpecial(parentId: string, _scope: ScopeKind): boolean {
    const start = this.pos;
    this.skipModifiers();
    if (!this.isKw('delegate')) return false;
    const end = this.statementEnd(this.pos);
    let paren = this.pos;
    while (paren < end && !this.opAt(paren, '(')) paren++;
    let nameIdx = paren - 1;
    if (this.opAt(nameIdx, '>')) while (nameIdx > this.pos && !this.opAt(nameIdx + 1, '<')) nameIdx--;
    if (paren === end || nameIdx <= this.pos) return false;
    const name = this.tok(nameIdx).value;
    const sym = this.emit('type', 'type', `delegate ${name}`, start, end, parentId, { metadata: { variant: 'delegate' } });
    this.typeIndex.set(name, sym.id);
    this.finish(end);
    return true;
  }
}

export const csharpParser = toSourceParser('csharp', () => new CSharpParser());
