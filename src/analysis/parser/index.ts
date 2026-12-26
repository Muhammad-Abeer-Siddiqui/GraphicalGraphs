import type { SourceParser, ParserResult } from './types';
import type { LanguageId } from '@/types/ir';
import { jsParser } from './jsParser';
import { pyParser } from './pyParser';
import { jsonParser } from './jsonParser';
import { cParser } from './cParser';
import { cppParser } from './cppParser';
import { javaParser } from './javaParser';
import { goParser } from './goParser';
import { rustParser } from './rustParser';
import { csharpParser } from './csharpParser';
import { asmParser } from './asmParser';

const registry: Record<string, SourceParser> = {
  javascript: jsParser,
  typescript: jsParser,
  python: pyParser,
  json: jsonParser,
  c: cParser,
  cpp: cppParser,
  java: javaParser,
  go: goParser,
  rust: rustParser,
  csharp: csharpParser,
  assembly: asmParser,
};

export function getParser(lang: LanguageId): SourceParser | null {
  return registry[lang] ?? null;
}

export function parseSource(source: string, filePath: string, lang: LanguageId): ParserResult {
  const parser = getParser(lang);
  if (!parser) {
    return { symbols: [], edges: [], diagnostics: [{ level: 'warning', message: `No parser available for language: ${lang}` }] };
  }
  try {
    return parser.parse(source, filePath);
  } catch (e) {
    return { symbols: [], edges: [], diagnostics: [{ level: 'error', message: `Parser crashed: ${e instanceof Error ? e.message : String(e)}` }] };
  }
}

export type { ParserResult, RawSymbol, RawEdge } from './types';
