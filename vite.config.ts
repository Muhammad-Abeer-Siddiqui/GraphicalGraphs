import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// CodeMind 3D — fully client-side. No server-only APIs.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  // Absolute base so deep-linked routes like `/editor` resolve their assets
  // correctly on refresh (vercel.json rewrites everything to the SPA index).
  base: '/',
  build: {
    target: 'es2021',
    chunkSizeWarningLimit: 1500,
    outDir: 'dist',
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    include: ['@xyflow/react', 'three'],
  },
});
