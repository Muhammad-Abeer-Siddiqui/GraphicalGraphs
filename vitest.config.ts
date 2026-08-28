import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// CodeMind 3D test config — shares the app's `@` alias so imports resolve exactly
// like the production bundle. Tests run in `node` (no DOM) since the analysis
// pipeline is pure; only DOM-free units are exercised here.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: true,
  },
});
