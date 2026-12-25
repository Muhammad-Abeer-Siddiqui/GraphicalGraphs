/** Settings that arrive from outside the app (localStorage, share links) are checked here. */

import type { AppSettings } from './settings';
import { DEFAULT_SETTINGS } from './settings';

const KEY = 'codemind:settings';

const CHOICES: { [K in keyof AppSettings]?: readonly AppSettings[K][] } = {
  viewMode: ['2d', '3d'],
  layout: ['hierarchical', 'left-right', 'top-bottom', 'force', 'radial', 'circular'],
  graphView: ['all', 'call-graph', 'control-flow', 'data-flow', 'dependency', 'symbol'],
  abstraction: [1, 2, 3, 4],
  theme: ['dark', 'light'],
};

const RANGES: { [K in keyof AppSettings]?: [min: number, max: number] } = {
  animationSpeed: [0.25, 5],
  codeFontSize: [10, 22],
  panelSize: [0.1, 0.75],
};

/** Keep only known settings with valid values. */
export function sanitizeSettings(raw: unknown): Partial<AppSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = (raw as Record<string, unknown>)[key];
    const choices = CHOICES[key] as readonly unknown[] | undefined;
    const range = RANGES[key];
    const ok = choices
      ? choices.includes(value)
      : range
        ? typeof value === 'number' && value >= range[0] && value <= range[1]
        : typeof value === typeof DEFAULT_SETTINGS[key];
    if (ok) out[key] = value;
  }
  return out as Partial<AppSettings>;
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let saved: Partial<AppSettings> = {};
  try {
    saved = sanitizeSettings(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    // Storage can be blocked or hold junk; defaults are fine.
  }
  return { ...DEFAULT_SETTINGS, reducedMotion, ...saved };
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not being able to remember a preference is not worth interrupting anyone.
  }
}
