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

/**
 * Best-effort language detection from source *content* (used when a file has no
 * recognizable extension — e.g. code pasted into a blank editor). Heuristic and
 * intentionally cheap; picks the strongest signal rather than trying to be a full
 * classifier.
 */
export function detectLanguageFromContent(source: string): LanguageId {
  const head = source.slice(0, 4000);
  const lines = head.split('\n');

  // JSON: source that parses and isn't a bare string/number.
  const trimmed = source.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      if (trimmed.length > 2) return 'json';
    } catch {
      /* fall through */
    }
  }

  // Python signals.
  const pyScore = lines.filter((l) => {
    const t = l.trim();
    return (
      /^(def|class|import|from|elif|except|async|with|yield)\b/.test(t) ||
      /\bprint\(/.test(t) ||
      /\bself\b/.test(t) ||
      /for\s+\w+\s+in\b/.test(t) ||
      /:\s*$/.test(t) && /\b(if|for|while|else|elif|try|except|def|class|with)\b/.test(t)
    );
  }).length;
  // Python uses `:` at end of clause lines; TS/JS arrow/ternary `:` differ but
  // combined with keywords above this is a strong signal.
  const pyColon = lines.filter((l) => /^\s*(if|for|while|def|class|elif|else|try|except|with|finally)\b.*:\s*$/.test(l)).length;

  // TS/JS signals.
  const jsScore =
    (/\b(const|let|var|function|=>|console\.|document\.|window\.)\b/.test(head) ? 4 : 0) +
    (/;\s*$/m.test(head) ? 2 : 0) +
    (/\b(import\s+\w+\s+from|export\s+(default|const|function|class))\b/.test(head) ? 3 : 0) +
    (/\binterface\s+\w+\s*\{/.test(head) ? 3 : 0) +
    (/\b(typescript|useState|require\()\b/.test(head) ? 2 : 0);

  if (pyColon >= 2 || (pyScore >= 3 && pyScore > jsScore)) return 'python';
  if (jsScore >= 3) return 'typescript';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  return 'unknown';
}

