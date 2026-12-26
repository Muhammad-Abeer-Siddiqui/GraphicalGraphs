import type { LanguageId } from '@/types/ir';
import { looksLikeAssembly } from '@/analysis/parser/asmSyntax';

/** Map a file path / extension to a language id. */
export function detectLanguageFromPath(filePath: string): LanguageId {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.mts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs'))
    return 'javascript';
  if (lower.endsWith('.py') || lower.endsWith('.pyi')) return 'python';
  if (lower.endsWith('.json')) return 'json';
  // C
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  // C++
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx') || lower.endsWith('.hpp') || lower.endsWith('.hxx') || lower.endsWith('.h++'))
    return 'cpp';
  // Java
  if (lower.endsWith('.java')) return 'java';
  // Go
  if (lower.endsWith('.go')) return 'go';
  // Rust
  if (lower.endsWith('.rs')) return 'rust';
  // C#
  if (lower.endsWith('.cs')) return 'csharp';
  // Assembly (`.S` is lower-cased above)
  if (/\.(?:asm|s|nasm|masm)$/.test(lower)) return 'assembly';
  return 'unknown';
}

/** Languages we can actually analyze (vs. show "unsupported"). */
const SUPPORTED: LanguageId[] = [
  'javascript',
  'typescript',
  'python',
  'c',
  'cpp',
  'java',
  'go',
  'rust',
  'csharp',
  'assembly',
  'json',
];

export function isLanguageSupported(lang: string): boolean {
  return SUPPORTED.includes(lang as LanguageId);
}

const SUPPORTED_NAMES: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  go: 'Go',
  rust: 'Rust',
  csharp: 'C#',
  assembly: 'Assembly',
  json: 'JSON',
};

export function unsupportedMessage(lang: string): string {
  const supportedList = SUPPORTED.map((l) => SUPPORTED_NAMES[l] ?? l).join(', ');
  if (lang === 'unknown') {
    return `Could not detect a supported language for this file. CodeMind 3D analyzes: ${supportedList}.`;
  }
  return `Visualization support for ${lang} is not available yet. CodeMind 3D analyzes: ${supportedList}.`;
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

  if (looksLikeAssembly(source)) return 'assembly';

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

  // C# signals must be checked before TS — both use `=>`, but C# has distinctive
  // `using System` / `namespace` / `class X : I` / `interface I` markers.
  const csharpScore =
    (/\b(using\s+System|namespace\s+\w+|public\s+class|public\s+static\s+void\s+Main|Console\.WriteLine)\b/.test(head) ? 5 : 0) +
    (/\bclass\s+\w+\s*:\s*\w+/.test(head) ? 5 : 0) +
    (/\b(async\s+(Task|void)|=>\s*\{|get;\s*set;|interface\s+I\w+)\b/.test(head) ? 3 : 0);
  if (csharpScore >= 5) return 'csharp';

  if (jsScore >= 3) return 'typescript';

  // C / C++ signals.
  const cScore =
    (/\b(int|char|void|double|float|struct|#include)\b/.test(head) ? 3 : 0) +
    (/#include\s*[<"]/.test(head) ? 3 : 0) +
    (/;\s*$/m.test(head) ? 1 : 0) +
    (/\b(printf|malloc|scanf|puts)\s*\(/.test(head) ? 3 : 0);
  const cppScore = cScore + (/\b(class|std::|template|namespace|public:|private:|cout|cin)\b/.test(head) ? 4 : 0);
  if (cppScore > cScore && cppScore >= 6) return 'cpp';
  if (cScore >= 6) return 'c';

  // Java signals.
  const javaScore =
    (/\b(public\s+class|private\s+class|public\s+static\s+void\s+main|System\.out\.println)\b/.test(head) ? 5 : 0) +
    (/\b(import\s+java\.|package\s+[\w.]+;)\b/.test(head) ? 3 : 0) +
    (/;\s*$/m.test(head) ? 1 : 0);
  if (javaScore >= 5) return 'java';

  // Go signals.
  const goScore =
    (/\bfunc\b/.test(head) ? 3 : 0) +
    (/\bpackage\s+\w+/.test(head) ? 3 : 0) +
    (/\b(go\s+func|chan\s+\w+|defer\s+\w+)\b/.test(head) ? 4 : 0) +
    (/\bfunc\s*\(\w+\s+\*?\w+\)\s*\w+/.test(head) ? 3 : 0);
  if (goScore >= 5) return 'go';

  // Rust signals.
  const rustScore =
    (/\b(fn\s+\w+|let\s+mut|impl\s+\w+|use\s+std::|match\s+\w+\s*\{)\b/.test(head) ? 4 : 0) +
    (/\b(struct\s+\w+|enum\s+\w+|trait\s+\w+|println!|vec!)\b/.test(head) ? 4 : 0) +
    (/\b(&\w+|\.await)\b/.test(head) ? 2 : 0);
  if (rustScore >= 5) return 'rust';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  return 'unknown';
}

