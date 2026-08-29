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

import { Routes, Route } from 'react-router-dom';
import { HomePage } from '@/pages/HomePage';
import { EditorPage } from '@/pages/EditorPage';
import { NotFound } from '@/pages/NotFound';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/editor" element={<EditorPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
