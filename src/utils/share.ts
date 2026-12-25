/**
 * Share + export helpers.
 *
 * Share encodes the current source(s) + active settings into a compact, URL-safe
 * base64 string appended to the URL hash. No backend, no account — the link itself
 * carries the code.
 */

import type { CodeProject } from '@/types/ir';
import type { AppSettings } from '@/store/settings';
import { sanitizeSettings } from '@/store/persist';
import { useStore } from '@/store';

export interface SharePayload {
  v: 1;
  files: { name: string; path: string; source: string; language: string }[];
  settings: Partial<AppSettings>;
}

function toUrlSafe(b64: string): string {
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromUrlSafe(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  return b64 + '==='.slice((b64.length + 3) % 4);
}

export function encodeShare(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  // Use a compact encoding; btoa handles latin1 — encode via encodeURIComponent.
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return toUrlSafe(b64);
}

export function decodeShare(hash: string): SharePayload | null {
  try {
    const raw = hash.startsWith('#') ? hash.slice(1) : hash;
    const cleaned = raw.replace(/^share=/, '');
    if (!cleaned) return null;
    const json = decodeURIComponent(escape(atob(fromUrlSafe(cleaned))));
    const parsed = JSON.parse(json);
    if (!parsed.files || !Array.isArray(parsed.files)) return null;
    // A link is outside input: keep only well-formed files and known settings.
    const files = parsed.files.filter((f: any) => f && typeof f.source === 'string' && typeof (f.name || f.path) === 'string');
    return { v: 1, files, settings: sanitizeSettings(parsed.settings) };
  } catch {
    return null;
  }
}

export function buildShareUrl(payload: SharePayload): string {
  const code = encodeShare(payload);
  // Always root the link at /editor so the share decoder (which lives on the
  // editor route) runs on open, regardless of which route generated the link.
  const base = typeof window !== 'undefined' ? window.location.origin + '/editor' : '';
  return `${base}#share=${code}`;
}

/** Export the analysis as pretty JSON for download. */
export function exportJSON(project: CodeProject, settings: AppSettings) {
  const data = {
    generator: 'CodeMind 3D',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    project: {
      id: project.id,
      name: project.name,
      language: project.language,
      files: project.files,
      symbols: Array.from(project.symbols.values()),
      edges: project.edges,
      stats: project.stats,
    },
  };
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${project.name || 'codemind'}.json`);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Capture a DOM node (the graph canvas) as a PNG download. */
export async function exportPNG(node: HTMLElement, filename = 'codemind.png') {
  // Lazy import html-to-image to keep it out of the main bundle if unused.
  const { toPng } = await import('html-to-image');
  // Match the on-screen canvas background for the active theme.
  const theme = useStore.getState().settings.theme;
  const dataUrl = await toPng(node, {
    backgroundColor: theme === 'light' ? '#eef2f8' : '#05060c',
    pixelRatio: 2,
    cacheBust: true,
  });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
