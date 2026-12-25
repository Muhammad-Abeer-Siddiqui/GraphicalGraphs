/**
 * C++ parser (subset). Built on the shared CLikeParser.
 *
 * Captures everything C captures plus: `class` with `: public Base` inheritance
 * (→ `inherits` edge), class methods, references (`&`), `namespace`, `template`
 * (best-effort, parameters captured loosely), and `#include` imports.
 */

import { makeCLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'cpp' as LanguageId,
  preprocessor: true,
  classKeyword: 'class',
  structKeyword: 'struct',
  extraClassKeywords: ['union'],
  enumKeyword: 'enum',
  typeKeyword: 'typedef',
  namespaceKeyword: 'namespace',
  importKeyword: '#include',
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
    'int', 'char', 'float', 'double', 'void', 'long', 'short', 'unsigned', 'signed',
    'bool', 'wchar_t', 'struct', 'enum', 'union', 'class', 'const', 'static',
    'virtual', 'inline', 'extern', 'register', 'volatile', 'auto', 'template',
    'typename', 'namespace', 'public', 'private', 'protected', 'override', 'final',
    'std', 'string', 'vector', 'size_t', 'uint32_t', 'int32_t',
  ],
};

export const cppParser = makeCLikeParser(cfg);
