/**
 * Language registry — the single declarative place that describes every supported
 * language. Adding a language to CodeMind 3D should require: a parser implementing
 * the `SourceParser` contract, a registration here, extension detection in
 * `detect.ts`, and tests. The analyzer/engine/renderers stay language-neutral.
 */

import type { LanguageId } from '@/types/ir';
import type { SourceParser } from '@/analysis/parser/types';
import { jsParser } from '@/analysis/parser/jsParser';
import { pyParser } from '@/analysis/parser/pyParser';
import { jsonParser } from '@/analysis/parser/jsonParser';
import { cParser } from '@/analysis/parser/cParser';
import { cppParser } from '@/analysis/parser/cppParser';
import { javaParser } from '@/analysis/parser/javaParser';
import { goParser } from '@/analysis/parser/goParser';
import { rustParser } from '@/analysis/parser/rustParser';
import { csharpParser } from '@/analysis/parser/csharpParser';
import { asmParser } from '@/analysis/parser/asmParser';

export type LanguageCategory = 'popular' | 'systems' | 'object-oriented' | 'data';

export interface LanguageCapabilities {
  supportsTypes: boolean;
  supportsClasses: boolean;
  supportsModules: boolean;
  supportsControlFlow: boolean;
  supportsDataFlow: boolean;
  supportsCallGraph: boolean;
  supportsExecutionSimulation: boolean;
}

export interface LanguageDefinition {
  id: LanguageId;
  displayName: string;
  aliases: string[];
  category: LanguageCategory;
  fileExtensions: string[];
  parser: SourceParser;
  commentSyntax: { line?: string; block?: [string, string] };
  capabilities: LanguageCapabilities;
}

const CAPS_ALL: LanguageCapabilities = {
  supportsTypes: true,
  supportsClasses: true,
  supportsModules: true,
  supportsControlFlow: true,
  supportsDataFlow: true,
  supportsCallGraph: true,
  supportsExecutionSimulation: true,
};

const CAPS_SCRIPT: LanguageCapabilities = {
  supportsTypes: false,
  supportsClasses: true,
  supportsModules: true,
  supportsControlFlow: true,
  supportsDataFlow: true,
  supportsCallGraph: true,
  supportsExecutionSimulation: true,
};

export const LANGUAGE_REGISTRY: Record<LanguageId, LanguageDefinition> = {
  javascript: {
    id: 'javascript',
    displayName: 'JavaScript',
    aliases: ['js', 'ecmascript'],
    category: 'popular',
    fileExtensions: ['.js', '.jsx', '.mjs', '.cjs'],
    parser: jsParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_SCRIPT,
  },
  typescript: {
    id: 'typescript',
    displayName: 'TypeScript',
    aliases: ['ts'],
    category: 'popular',
    fileExtensions: ['.ts', '.tsx', '.mts'],
    parser: jsParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_ALL,
  },
  python: {
    id: 'python',
    displayName: 'Python',
    aliases: ['py'],
    category: 'popular',
    fileExtensions: ['.py', '.pyi'],
    parser: pyParser,
    commentSyntax: { line: '#' },
    capabilities: CAPS_SCRIPT,
  },
  c: {
    id: 'c',
    displayName: 'C',
    aliases: ['clang'],
    category: 'systems',
    fileExtensions: ['.c', '.h'],
    parser: cParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: { ...CAPS_ALL, supportsClasses: false, supportsModules: false },
  },
  cpp: {
    id: 'cpp',
    displayName: 'C++',
    aliases: ['cplusplus', 'cxx'],
    category: 'systems',
    fileExtensions: ['.cpp', '.cc', '.cxx', '.hpp', '.hxx', '.h++'],
    parser: cppParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_ALL,
  },
  java: {
    id: 'java',
    displayName: 'Java',
    aliases: ['jvm'],
    category: 'object-oriented',
    fileExtensions: ['.java'],
    parser: javaParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_ALL,
  },
  go: {
    id: 'go',
    displayName: 'Go',
    aliases: ['golang'],
    category: 'popular',
    fileExtensions: ['.go'],
    parser: goParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: { ...CAPS_ALL, supportsClasses: false },
  },
  rust: {
    id: 'rust',
    displayName: 'Rust',
    aliases: ['rs'],
    category: 'systems',
    fileExtensions: ['.rs'],
    parser: rustParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_ALL,
  },
  csharp: {
    id: 'csharp',
    displayName: 'C#',
    aliases: ['cs', 'c-sharp'],
    category: 'object-oriented',
    fileExtensions: ['.cs'],
    parser: csharpParser,
    commentSyntax: { line: '//', block: ['/*', '*/'] },
    capabilities: CAPS_ALL,
  },
  assembly: {
    id: 'assembly',
    displayName: 'Assembly',
    aliases: ['asm', 'nasm', 'masm', 'gas'],
    category: 'systems',
    fileExtensions: ['.asm', '.s', '.S', '.nasm', '.masm'],
    parser: asmParser,
    commentSyntax: { line: ';' },
    capabilities: { ...CAPS_SCRIPT, supportsClasses: false },
  },
  json: {
    id: 'json',
    displayName: 'JSON',
    aliases: ['jsonc'],
    category: 'data',
    fileExtensions: ['.json'],
    parser: jsonParser,
    commentSyntax: {},
    capabilities: {
      supportsTypes: false,
      supportsClasses: false,
      supportsModules: false,
      supportsControlFlow: false,
      supportsDataFlow: false,
      supportsCallGraph: false,
      supportsExecutionSimulation: false,
    },
  },
  unknown: {
    id: 'unknown',
    displayName: 'Unknown',
    aliases: [],
    category: 'popular',
    fileExtensions: [],
    parser: jsParser,
    commentSyntax: {},
    capabilities: CAPS_SCRIPT,
  },
};

export function getLanguageDef(id: LanguageId): LanguageDefinition {
  return LANGUAGE_REGISTRY[id] ?? LANGUAGE_REGISTRY.unknown;
}

export function listLanguagesByCategory(): { category: LanguageCategory; languages: LanguageDefinition[] }[] {
  const order: LanguageCategory[] = ['popular', 'systems', 'object-oriented', 'data'];
  return order.map((category) => ({
    category,
    languages: Object.values(LANGUAGE_REGISTRY).filter((l) => l.category === category && l.id !== 'unknown'),
  }));
}

export function extensionsFor(id: LanguageId): string[] {
  return getLanguageDef(id).fileExtensions;
}

/** All extensions across supported languages (for file input `accept`). */
export function allExtensions(): string[] {
  return Object.values(LANGUAGE_REGISTRY)
    .filter((l) => l.id !== 'unknown')
    .flatMap((l) => l.fileExtensions);
}
