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

/** How much of a file is read to guess its language. */
const SNIFF_LIMIT = 20_000;

/** A scored language. JavaScript counts as TypeScript: both use one parser. */
type Scored = Exclude<LanguageId, 'javascript' | 'assembly' | 'json' | 'unknown'>;

/**
 * Evidence for each language: a pattern, and what finding it is worth to whom. Matched
 * against code whose comments are gone and whose strings are empty (see `codeOnly`), so
 * `""` stands for any string.
 *
 * 5 or more is syntax that hardly any other language shares; 1–3 only supports a guess.
 */
const EVIDENCE: [RegExp, Partial<Record<Scored, number>>][] = [
  // JavaScript / TypeScript
  [/\bfunction\b\s*\*?\s*[\w$]*\s*[(<]/, { typescript: 5 }],
  [/^[ \t]*import\b[^;()]*?\bfrom\s*""/m, { typescript: 6 }],
  [/^[ \t]*export\s+(?:default|const|let|function|class|async|abstract|interface|type|enum|\{|\*)/m, { typescript: 5 }],
  [/\b(?:const|let|var)\s+[\w$]+\s*=(?!=)/, { typescript: 3 }],
  [/\b(?:const|let|var)\s*[{[]/, { typescript: 3 }],
  [/\bfor\s*(?:await\s*)?\(\s*(?:let|const)\s+(?:[\w$]+\s*(?:=|of\b|in\b)|[[{])/, { typescript: 4 }],
  [/[!=]==/, { typescript: 4 }],
  [/\bconsole\.\w+\(|\b(?:document|window|module|process)\.\w|\brequire\(""\)/, { typescript: 4 }],
  [/\bconstructor\s*\(|\btypeof\s/, { typescript: 3 }],
  [/(?:\)|\b[\w$]+)\s*=>/, { typescript: 2 }],
  [/``/, { typescript: 2 }],
  [/[\w)\]?]:[ \t]*(?:string|number|boolean|any|void|unknown|never)\b/, { typescript: 4 }],
  [/^[ \t]*type\s+\w+(?:<[^=\n]*>)?\s*=/m, { typescript: 3, rust: 1 }],
  [/^[ \t]*interface\s+\w+[^{};:]*\{/m, { typescript: 3, java: 2, csharp: 2 }],
  [/^[ \t]*enum\s+\w+\s*\{/m, { typescript: 1, java: 1, csharp: 1, rust: 1, c: 1, cpp: 1 }],

  // Python
  [/^[ \t]*(?:async\s+)?def\s+\w+\s*\((?:.*|[^{};]{0,600}?)\)\s*(?:->[^:\n]+)?:/m, { python: 6 }],
  [/^[ \t]*class\s+\w+\s*(?:\([^(){}]*\))?:\s*$/m, { python: 5 }],
  [/^[ \t]*from\s+[\w.]+\s+import\b/m, { python: 6 }],
  [/^[ \t]*import\s+[\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+)*[ \t]*$/m, { python: 3 }],
  [/^[ \t]*(?:async\s+)?for\s+[\w, ()]+\s+in\s[^{};\n]*:\s*$/m, { python: 5 }],
  [/^[ \t]*(?:elif|except)\b[^{};\n]*:\s*$/m, { python: 5 }],
  [/^[ \t]*(?:if|while|with)\s[^{};\n]*:\s*$/m, { python: 3 }],
  [/^[ \t]*(?:else|try|finally):\s*$/m, { python: 2 }],
  [/\S[ \t]+for\s+\w+(?:\s*,\s*\w+)*\s+in\s/, { python: 2 }],
  [/\bprint\(/, { python: 3 }],
  [/\b[fr]""/, { python: 4 }],
  [/\b__\w+__\b/, { python: 3 }],
  [/\b(?:True|False)\b|(?:=|\breturn|\bis|\bnot)\s+None\b/, { python: 2 }],
  [/\bself\.\w/, { python: 1, rust: 1 }],

  // C and C++. C++ is C with evidence of its own; without any, the tie goes to C.
  [/^[ \t]*#\s*include\b/m, { c: 6, cpp: 6 }],
  [/^[ \t]*#\s*(?:define|ifn?def|pragma\s+once)\b/m, { c: 3, cpp: 3 }],
  [/^(?:(?:static|inline|extern|const|unsigned|signed|struct)\s+)*(?:int|void|char|double|float|long|short|bool|size_t|[A-Z]\w*)[ \t]+\**[ \t]*\w+\([^;{}=]*\)\s*\{/m, { c: 4, cpp: 4 }],
  [/\b(?:printf|scanf|malloc|sizeof|puts)\s*\(/, { c: 3, cpp: 3 }],
  [/\btypedef\s|\bstruct\s+\w+\s*\*/, { c: 4, cpp: 4 }],
  [/^[ \t]*struct\s+\w+\s*\{/m, { c: 2, cpp: 2, csharp: 1, rust: 2 }],
  [/^[ \t]*#\s*include\s*<\w+>/m, { cpp: 4 }],
  [/\bstd::\w/, { cpp: 4, rust: 1 }],
  [/^[ \t]*using\s+namespace\s/m, { cpp: 6 }],
  [/^[ \t]*template\s*</m, { cpp: 6 }],
  [/^[ \t]*(?:public|private|protected)\s*:/m, { cpp: 5 }],
  [/\bcout\s*<<|\bcin\s*>>/, { cpp: 5 }],
  [/\b(?:nullptr|constexpr|noexcept)\b|\bauto\s*[&*]?\s*[\w[]/, { cpp: 3 }],
  [/^[ \t]*class\s+\w+[^;(){}]*:\s*(?:public|private|protected|virtual)\s/m, { cpp: 6 }],

  // Java and C#
  [/^[ \t]*import\s+(?:static\s+)?\w+(?:\.\w+)+(?:\.\*)?;/m, { java: 6 }],
  [/^[ \t]*package\s+[\w.]+;/m, { java: 6 }],
  [/\bvoid\s+main\s*\(\s*(?:final\s+)?String\b/, { java: 6 }],
  [/\bSystem\.(?:out|err|in)\b/, { java: 5 }],
  [/^[ \t]*@Override\b/m, { java: 5 }],
  [/\bfinal\s+[\w<>[\]]+\s+\w+|\)\s*throws\s+\w/, { java: 3 }],
  [/\b(?:String|boolean)\s+\w+\s*[=;,)]/, { java: 3 }],
  [/^[ \t]*(?:public|private|protected)\s+(?:(?:static|final|abstract|sealed|partial)\s+)*(?:class|interface|enum|record)\s/m, { java: 4, csharp: 4 }],
  // A typed member. TypeScript puts modifiers, never a type, before the name.
  [/^[ \t]*(?:public|private|protected|internal)\s+(?:(?:static|final|abstract|virtual|override|async|readonly|synchronized)\s+)*(?!(?:static|readonly|async|get|set|abstract|override|declare|accessor|final|virtual)\b)\w[\w.]*(?:<[^;(){}\n]*>)?(?:\[\])*\??\s+\w+\s*(?:<\w+>)?[(;={]/m, { java: 4, csharp: 4 }],
  [/^[ \t]*(?:int|char|float|double|long|short|bool)\s+\**\w+(?:\[\w*\])*\s*[=;,]/m, { c: 2, cpp: 2, java: 2, csharp: 2 }],
  [/^[ \t]*using\s+(?:static\s+)?[\w.]+;/m, { csharp: 6 }],
  [/^[ \t]*namespace\s+[\w.]+\s*(?:;|\{)/m, { csharp: 2, cpp: 2, typescript: 2 }],
  [/\bConsole\.(?:Write|Read)/, { csharp: 5 }],
  [/\bstatic\s+(?:async\s+)?[\w<>]+\s+Main\s*\(/, { csharp: 6 }],
  [/\{\s*get\s*(?:;|=>)/, { csharp: 5 }],
  [/^[ \t]*(?:\w+[ \t]+)*(?:class|interface|struct|record)\s+\w+(?:<[^>\n]*>)?\s*:\s*(?!(?:public|private|protected|virtual)\b)\w[\w<>,.\s]*\{/m, { csharp: 5 }],
  [/\bforeach\s*\(/, { csharp: 4 }],
  [/\$@?""/, { csharp: 4 }],
  [/\b(?:string|decimal)(?:\[\])?\s+\w+\s*[=;,)]|\basync\s+Task\b/, { csharp: 3 }],

  // Go
  [/^[ \t]*package\s+\w+[ \t]*$/m, { go: 6 }],
  [/^[ \t]*func\s+(?:\([^)\n]*\)\s*)?\w+\s*[([]/m, { go: 5 }],
  [/^[ \t]*type\s+\w+\s+(?:struct|interface)\s*\{/m, { go: 6 }],
  [/^[ \t]*import\s+\(/m, { go: 5 }],
  [/\w\s*:=\s/, { go: 3 }],
  [/\bfmt\.[A-Z]\w+\(|\bchan\s+\w|[!=]=\s*nil\b|^[ \t]*(?:go|defer)\s+(?:func\b|[\w.]+\()/m, { go: 3 }],

  // Rust
  [/\bfn\s+\w+\s*[(<]/, { rust: 5 }],
  [/\blet\s+mut\s/, { rust: 6 }],
  [/^[ \t]*(?:unsafe\s+)?impl\b\s*[<\w]/m, { rust: 5 }],
  [/^[ \t]*(?:pub\s+)?use\s+\w+::/m, { rust: 6 }],
  [/^[ \t]*#!?\[\w/m, { rust: 5 }],
  [/&mut\s|&self\b/, { rust: 4 }],
  [/\b(?:println|eprintln|format|vec|panic|assert|assert_eq|write|writeln|todo)!\s*[([{]/, { rust: 4 }],
  [/^[ \t]*pub(?:\(\w+\))?\s+(?:fn|struct|enum|trait|mod|const|type)\s/m, { rust: 5 }],
  [/^[ \t]*match\s+[^;{}\n]+\{|\b(?:Some|Ok|Err)\(/m, { rust: 2 }],
  [/\b[iu](?:8|16|32|64|128|size)\b/, { rust: 2 }],
];

/** Source without comments and with every string emptied, so prose and data do not count. */
function codeOnly(source: string): string {
  return source.slice(0, SNIFF_LIMIT).replace(
    /\/\*[\s\S]*?(?:\*\/|$)|\/\/.*|(?<!\S)#[ \t].*|("""|''')[\s\S]*?(?:\1|$)|`(?:\\[\s\S]|[^`\\])*(?:`|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
    (m) => (m[0] === '`' ? '``' : m[0] === '"' || m[0] === "'" ? '""' : ''),
  );
}

/** Every language with any evidence for it, strongest first. */
function scoreLanguages(source: string): [Scored, number][] {
  const code = codeOnly(source);
  const total = new Map<Scored, number>();
  for (const [pattern, worth] of EVIDENCE) {
    if (!pattern.test(code)) continue;
    for (const [lang, points] of Object.entries(worth) as [Scored, number][]) {
      total.set(lang, (total.get(lang) ?? 0) + points);
    }
  }
  // C comes before C++ here, and sorting is stable, so a tie between them stays C.
  const order: Scored[] = ['typescript', 'python', 'c', 'cpp', 'java', 'csharp', 'go', 'rust'];
  return order.map((l): [Scored, number] => [l, total.get(l) ?? 0]).sort((a, b) => b[1] - a[1]);
}

/** The value of source that is a JSON object or array, or undefined. */
function parseJson(source: string): object | undefined {
  if (!/^\s*[{[]/.test(source)) return undefined;
  try {
    return JSON.parse(source) as object;
  } catch {
    return undefined;
  }
}

/**
 * Best-effort language detection from source *content* (used when a file has no
 * recognizable extension). All languages are scored and the best one wins, so the
 * answer can be a weak guess; see `detectLanguageConfidently` for one that is not.
 */
export function detectLanguageFromContent(source: string): LanguageId {
  if (parseJson(source) && source.trim().length > 2) return 'json';
  if (looksLikeAssembly(source)) return 'assembly';
  const [[best, score]] = scoreLanguages(source);
  if (score >= 3) return best;
  return /^\s*[{[]/.test(source) ? 'json' : 'unknown';
}

/**
 * The language of `source` when it is plainly something other than JavaScript or
 * TypeScript, else null. Meant for code that would otherwise be read as JavaScript.
 */
export function detectLanguageConfidently(source: string): LanguageId | null {
  // An array is JavaScript as well, and so is `{}`; an object with quoted keys is not.
  const json = parseJson(source);
  if (json) return !Array.isArray(json) && Object.keys(json).length ? 'json' : null;
  if (looksLikeAssembly(source)) return 'assembly';
  const [[best, score], ...others] = scoreLanguages(source);
  if (best === 'typescript' || score < 5) return null;
  // C++ always scores what C does, so the two do not cast doubt on each other.
  const rival = others.find(([l]) => !(best === 'c' && l === 'cpp') && !(best === 'cpp' && l === 'c'))![1];
  return score >= rival + 3 ? best : null;
}
