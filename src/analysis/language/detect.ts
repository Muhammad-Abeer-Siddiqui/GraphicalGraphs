import type { LanguageId } from '@/types/ir';

/** Map a file path / extension to a language id. */
export function detectLanguageFromPath(filePath: string): LanguageId {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.mts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs'))
    return 'javascript';
  if (lower.endsWith('.py') || lower.endsWith('.pyi')) return 'python';
  if (lower.endsWith('.json')) return 'json';
  return 'unknown';
}

/** Languages we can actually analyze (vs. show "unsupported"). */
const SUPPORTED: LanguageId[] = ['javascript', 'typescript', 'python', 'json'];

export function isLanguageSupported(lang: string): boolean {
  return SUPPORTED.includes(lang as LanguageId);
}

export function unsupportedMessage(lang: string): string {
  if (lang === 'unknown') {
    return 'Could not detect a supported language for this file. CodeMind 3D currently analyzes JavaScript, TypeScript, Python, and JSON.';
  }
  return `Visualization support for ${lang} is not available yet. CodeMind 3D currently analyzes JavaScript, TypeScript, Python, and JSON.`;
}

export const SUPPORTED_LANGUAGES: LanguageId[] = SUPPORTED;
