import { describe, it, expect } from 'vitest';
import { encodeShare, decodeShare } from '@/utils/share';

describe('share codec', () => {
  const payload = {
    v: 1 as const,
    files: [
      { name: 'm.js', path: 'm.js', source: 'function hi() { return 1; }', language: 'javascript' },
    ],
    settings: { graphView: 'call-graph' as const },
  };

  it('round-trips a payload', () => {
    const code = encodeShare(payload);
    const back = decodeShare(`#share=${code}`);
    expect(back).not.toBeNull();
    expect(back!.files[0].source).toBe(payload.files[0].source);
    expect(back!.files[0].language).toBe('javascript');
  });

  it('produces a URL-safe string', () => {
    const code = encodeShare(payload);
    expect(code).not.toMatch(/[+/=]/); // url-unsafe chars removed
  });

  it('returns null for empty / garbage input', () => {
    expect(decodeShare('')).toBeNull();
    expect(decodeShare('#share=')).toBeNull();
    expect(decodeShare('#share=not-valid-base64!!!')).toBeNull();
  });

  it('handles unicode source correctly', () => {
    const p = {
      v: 1 as const,
      files: [{ name: 'u.py', path: 'u.py', source: 'def café(): return "日本語"', language: 'python' }],
      settings: {},
    };
    const back = decodeShare(`#share=${encodeShare(p)}`);
    expect(back!.files[0].source).toBe(p.files[0].source);
  });
});
