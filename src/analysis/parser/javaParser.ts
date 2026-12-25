/**
 * Java parser (subset). Built on the shared CLikeParser.
 *
 * Captures: `class` with `extends Base` (→ `inherits`) and `implements I`
 * (→ `implements`), `interface`, `enum`, methods, `import`/`package`,
 * control flow, try/catch/finally, `new`, calls, `throw`, recursion.
 */

import { makeCLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'java' as LanguageId,
  classKeyword: 'class',
  structKeyword: 'struct',
  extraClassKeywords: ['record'],
  interfaceKeyword: 'interface',
  enumKeyword: 'enum',
  importKeyword: 'import',
  moduleKeyword: 'package',
  extendsKeyword: 'extends',
  implementsKeyword: 'implements',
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
    'public', 'private', 'protected', 'static', 'final', 'abstract', 'void',
    'int', 'long', 'short', 'byte', 'double', 'float', 'boolean', 'char',
    'class', 'interface', 'enum', 'String', 'Integer', 'Double', 'List', 'Map',
    'Set', 'ArrayList', 'HashMap', 'Object', 'var',
  ],
};

export const javaParser = makeCLikeParser(cfg);
