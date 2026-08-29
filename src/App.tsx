/**
 * App shell — routing only.
 *
 * CodeMind 3D is a client-side SPA with two primary routes plus a 404 fallback:
 *   `/`          → HomePage (Landing / example picker)
 *   `/editor`    → EditorPage (the editor + visualization workspace)
 *   `*`          → NotFound
 *
 * All visualization logic lives in EditorPage; the Landing content lives in
 * HomePage. Browser history (back/forward/refresh), deep-linking to `/editor`,
 * and Vercel SPA fallback are all handled by React Router + vercel.json.
 */

import { useEffect } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useStore } from '@/store';
import { HomePage } from '@/pages/HomePage';
import { EditorPage } from '@/pages/EditorPage';
import { NotFound } from '@/pages/NotFound';

/**
 * Reflects `settings.theme` onto the document root as a `data-theme` attribute.
 * All chrome colors (tailwind `space`/`slate`/`plasma` palettes + the `.glass` /
 * `.cosmic-bg` chrome tokens) are remapped under `:root[data-theme='light']`,
 * so flipping the attribute rethemes the whole app without touching components.
 */
function useThemeAttribute() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    return () => root.removeAttribute('data-theme');
  }, [theme]);
}

export default function App() {
  useThemeAttribute();
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/editor" element={<EditorPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
