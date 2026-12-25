import { describe, it, expect } from 'vitest';
import { sanitizeSettings } from '@/store/persist';
import { decodeShare, encodeShare } from '@/utils/share';

describe('sanitizeSettings', () => {
  it('keeps valid values and drops everything else', () => {
    expect(sanitizeSettings({ layout: 'force', abstraction: 9, animationSpeed: 100, showGrid: 'yes', theme: 'light', evil: 1 }))
      .toEqual({ layout: 'force', theme: 'light' });
    expect(sanitizeSettings(null)).toEqual({});
  });

  it('is applied to share links, along with a check of the files', () => {
    const link = encodeShare({ v: 1, files: [{ name: 'a.js', source: 'x' }, { name: 'b.js' }, null], settings: { panelSize: 5 } } as never);
    expect(decodeShare(link)).toEqual({ v: 1, files: [{ name: 'a.js', source: 'x' }], settings: {} });
  });
});
