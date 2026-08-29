/**
 * Home / Landing route (`/`).
 *
 * Renders the existing Landing content (hero, feature badges, example gallery,
 * upload, blank-editor entry). Example clicks and "start blank" both route to
 * `/editor` after loading the chosen code into the store, so the editor opens
 * already showing the graph — no second click required.
 */

import { useNavigate } from 'react-router-dom';
import { Landing } from '@/components/Landing';
import { useAppController } from '@/hooks/useAppController';
import type { SampleProject } from '@/samples';

export function HomePage() {
  const ctrl = useAppController();
  const navigate = useNavigate();

  const goEditor = () => navigate('/editor');

  return (
    <Landing
      onPick={(s: SampleProject) => {
        ctrl.loadSample(s);
        goEditor();
      }}
      onClose={() => { ctrl.startBlank(); goEditor(); }}
      onFiles={(files) => {
        ctrl.addFiles(files);
        goEditor();
      }}
    />
  );
}
