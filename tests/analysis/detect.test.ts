import { describe, it, expect } from 'vitest';
import { SAMPLES } from '@/samples';
import {
  detectLanguageConfidently,
  detectLanguageFromContent,
  detectLanguageFromPath,
  isLanguageSupported,
  unsupportedMessage,
  SUPPORTED_LANGUAGES,
} from '@/analysis/language/detect';

describe('language detection', () => {
  it('maps extensions to language ids', () => {
    expect(detectLanguageFromPath('a.ts')).toBe('typescript');
    expect(detectLanguageFromPath('a.tsx')).toBe('typescript');
    expect(detectLanguageFromPath('a.mts')).toBe('typescript');
    expect(detectLanguageFromPath('a.js')).toBe('javascript');
    expect(detectLanguageFromPath('a.jsx')).toBe('javascript');
    expect(detectLanguageFromPath('a.mjs')).toBe('javascript');
    expect(detectLanguageFromPath('a.py')).toBe('python');
    expect(detectLanguageFromPath('a.pyi')).toBe('python');
    expect(detectLanguageFromPath('a.json')).toBe('json');
  });

  it('returns unknown for unsupported extensions', () => {
    expect(detectLanguageFromPath('a.rb')).toBe('unknown');
    expect(detectLanguageFromPath('a.rs')).toBe('rust');
    expect(detectLanguageFromPath('a.cs')).toBe('csharp');
    expect(detectLanguageFromPath('noext')).toBe('unknown');
  });

  it('is case-insensitive', () => {
    expect(detectLanguageFromPath('A.PY')).toBe('python');
    expect(detectLanguageFromPath('Dir/Mod.TS')).toBe('typescript');
  });

  it('reports supported languages', () => {
    expect(isLanguageSupported('javascript')).toBe(true);
    expect(isLanguageSupported('python')).toBe(true);
    expect(isLanguageSupported('json')).toBe(true);
    expect(isLanguageSupported('ruby')).toBe(false);
    expect(isLanguageSupported('unknown')).toBe(false);
    expect(SUPPORTED_LANGUAGES).toContain('typescript');
  });

  it('produces helpful messages', () => {
    expect(unsupportedMessage('unknown')).toMatch(/JavaScript, TypeScript, Python/);
    expect(unsupportedMessage('ruby')).toMatch(/ruby/);
  });
});

/** JavaScript is reported as TypeScript: both use one parser. */
const isScript = (lang: string) => lang === 'javascript' || lang === 'typescript';

describe('detection from content', () => {
  it.each(SAMPLES.map((s) => [s.id, s] as const))('recognises the sample %s', (_, s) => {
    expect(detectLanguageFromContent(s.code)).toBe(isScript(s.language) ? 'typescript' : s.language);
    expect(detectLanguageConfidently(s.code)).toBe(isScript(s.language) ? null : s.language);
  });

  it.each([
    ['python', 'total = 0\nfor i in range(10):\n    total += i\nprint(total)\n'],
    ['python', 'import os\n\nif __name__ == "__main__":\n    print(os.getcwd())\n'],
    ['c', '#define MAX 10\nint add(int a, int b) {\n  return a + b;\n}\n'],
    ['cpp', 'class Dog : public Animal {\npublic:\n  void speak() override;\n};\n'],
    ['cpp', '#include <stdio.h>\ntemplate <typename T>\nT twice(T x) { return x * 2; }\n'],
    ['java', 'public class Main {\n  private final String name = "x";\n  public String getName() { return name; }\n}\n'],
    ['csharp', 'public class User {\n  public string Name { get; set; }\n}\n'],
    ['csharp', 'var n = 5;\nforeach (var i in Enumerable.Range(0, n)) Console.WriteLine($"{i}");\n'],
    ['go', 'func add(a int, b int) int {\n\tsum := a + b\n\treturn sum\n}\n'],
    ['rust', 'fn main() {\n    let mut x = 5;\n    x += 1;\n    println!("{}", x);\n}\n'],
    ['json', '{ "name": "x", "list": [1, 2] }'],
  ])('is confident about a short %s snippet', (lang, code) => {
    expect(detectLanguageFromContent(code)).toBe(lang);
    expect(detectLanguageConfidently(code)).toBe(lang);
  });

  it('never takes JavaScript for another language, however little of it is typed', () => {
    for (const s of SAMPLES.filter((x) => isScript(x.language))) {
      for (let end = 0; end <= s.code.length; end++) {
        const typed = s.code.slice(0, end);
        expect(detectLanguageConfidently(typed), typed).toBeNull();
      }
    }
  });

  it.each([
    ['code in a template string', 'const py = `\ndef main():\n    print("hi")\n`;\nrun(py);\n'],
    ['code in a comment', '/*\n#include <stdio.h>\nint main() { return 0; }\n*/\nstart();\n'],
    ['TypeScript class members', 'class A {\n  private readonly x = 1;\n  public static async load(id: string) {}\n  private get y() { return 1; }\n}\n'],
    ['array literals', '[1, 2, 3]'],
    ['an empty object', '{}'],
    ['a plain call', 'print(x);\n'],
    ['prose', 'Import the class from the package, then use it for each match.\n'],
    ['nothing', ''],
  ])('is not confident about %s', (_, code) => {
    expect(detectLanguageConfidently(code)).toBeNull();
  });

  it('stays quick on hostile input', () => {
    const start = performance.now();
    for (const s of ['\n', ' ', 'a\n', 'a ', '/*', '`', '"', 'class a ', 'def a(', '<', '# ', "'''", 'class a:\n', 'public a<']) {
      detectLanguageFromContent(s.repeat(20_000));
    }
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
