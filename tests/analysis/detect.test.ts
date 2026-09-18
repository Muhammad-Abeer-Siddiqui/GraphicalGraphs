import { describe, it, expect } from 'vitest';
import {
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
