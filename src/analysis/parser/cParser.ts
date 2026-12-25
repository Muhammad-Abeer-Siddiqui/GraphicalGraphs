/**
 * C parser (C89–C17 subset). Built on the shared CLikeParser.
 *
 * Captures: functions, global/struct variables, `struct`, `enum`, `#include` imports,
 * pointers (`int *p = &x` → `pointer` symbol + `pointer-to` edge), control flow
 * (if/else/for/while/do-while/switch/ternary), returns, calls, recursion.
 *
 * Deterministic, offline, no AST library. Degrades gracefully on code it can't parse.
 */

import { makeCLikeParser, type CLikeConfig } from './cLikeBase';
import type { LanguageId } from '@/types/ir';

const cfg: CLikeConfig = {
  language: 'c' as LanguageId,
  preprocessor: true,
  classKeyword: 'struct',
  structKeyword: 'struct',
  extraClassKeywords: ['union'],
  enumKeyword: 'enum',
  typeKeyword: 'typedef',
  importKeyword: '#include',
  ifKeyword: 'if',
  elseKeyword: 'else',
  forKeyword: 'for',
  whileKeyword: 'while',
  doKeyword: 'do',
  switchKeyword: 'switch',
  returnKeyword: 'return',
  typePrefixes: [
    'int', 'char', 'float', 'double', 'void', 'long', 'short', 'unsigned', 'signed',
    'struct', 'enum', 'union', 'const', 'static', 'extern', 'register', 'volatile',
    'auto', 'size_t', 'bool', '_Bool',
  ],
};

export const cParser = makeCLikeParser(cfg);
