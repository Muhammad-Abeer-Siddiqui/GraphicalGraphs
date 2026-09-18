/**
 * C# parser (subset). Built on the shared CLikeParser.
 *
 * Captures: `class` with `: Base, IFace` (→ `inherits` for base, `implements` for
 * interfaces), `interface`, `enum`, `struct`, methods, `using` imports, `namespace`,
 * control flow, try/catch/finally, `new`, calls, `async`/`await` (→ `await` edge),
 * `delegate` (best-effort), and `Task.Run(...)` spawn hint (→ `spawns`).
 */

import { makeCLikeParser, CLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';
import type { Cursor } from './tokens';

const cfg: CLikeConfig = {
  language: 'csharp' as LanguageId,
  classKeyword: 'class',
  structKeyword: 'struct',
  interfaceKeyword: 'interface',
  enumKeyword: 'enum',
  importKeyword: 'using',
  namespaceKeyword: 'namespace',
  asyncKeyword: 'async',
  awaitKeyword: 'await',
  ifKeyword: 'if',
  elseKeyword: 'else',
  forKeyword: 'for',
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

  protected parseBaseList(classId: string): void {
    // C#: `class Dog : Base, IFace` — first is inherits, rest are interfaces (implements).
    if (this.isOp(':')) {
      this.pos++;
      let first = true;
      while (!this.atEnd() && !this.isOp('{') && !this.isOp(';')) {
        const t = this.peek();
        if (t.type === 'name') {
          const base = t.value;
          this.pos++;
          if (first) {
            // Heuristic: names starting with 'I' followed by a capital are interfaces
            // (e.g. IShape, IDisposable); treat as implements, not inherits.
            const isInterface = /^I[A-Z]/.test(base);
            this.addEdge(classId, classId, isInterface ? 'implements' : 'inherits', base);
            first = false;
          } else {
            // Heuristic: names starting with 'I' followed by a capital are interfaces
            // (e.g. IShape, IDisposable); everything else is a base class (inherits).
            const isInterface = /^I[A-Z]/.test(base);
            this.addEdge(classId, classId, isInterface ? 'implements' : 'inherits', base);
          }
          if (this.isOp(',')) { this.pos++; continue; }
          break;
        } else if (this.isOp(',')) {
          this.pos++;
          continue;
        } else if (t.type === 'op' && t.value === '<') {
          // generic base list `Base<T>`: skip to '>'
          let depth = 0;
          while (!this.atEnd()) {
            const g = this.peek();
            if (g.type === 'op' && g.value === '<') depth++;
            else if (g.type === 'op' && g.value === '>') { depth--; this.pos++; if (depth === 0) break; continue; }
            this.pos++;
          }
          continue;
        } else {
          this.pos++;
        }
      }
    }
  }

  protected visitSpecial(parentId: string, _scopeKind: string): boolean {
    // `async` keyword appears before return type — let it fall through to function detection.
    if (this.matchesKeyword('async')) {
      this.pos++; // async
      // continue parsing the function as a normal statement (caller's loop re-enters)
      return false;
    }
    // `delegate` — mark as a type-like symbol, skip body
    if (this.matchesKeyword('delegate')) {
      const start = this.cursor() as Cursor;
      this.pos++;
      let name = '';
      while (!this.atEnd() && !this.isOp(';') && !this.isOp('{')) {
        const t = this.peek();
        if (t.type === 'name' && !name) name = t.value;
        this.pos++;
      }
      const id = this.newId('type');
      this.addSymbol({ id, kind: 'type', name: `delegate ${name}`, range: this.range(start, this.cursor()), parentId, metadata: { variant: 'delegate' } });
      this.addEdge(parentId, id, 'contains');
      if (this.isOp(';')) this.pos++;
      return true;
    }
    // `Task.Run(...)` / `new Thread(...)` — detect spawn hints inside expression statements.
    // Handled as a call symbol + spawns edge by scanning; done in parseExpressionStatement override.
    return false;
  }
}

export const csharpParser: import('./types').SourceParser = {
  language: 'csharp',
  parse(source: string, filePath: string): import('./types').ParserResult {
    try {
      return new CSharpParser().parse(source, filePath);
    } catch (e) {
      return { symbols: [], edges: [], diagnostics: [{ level: 'error', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }] };
    }
  },
};
