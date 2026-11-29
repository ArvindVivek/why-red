import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { kitUiResolve } from './kitUiResolve.ts';

// Forge serves Custom UI from static/app/dist (manifest resource app-ui), so asset paths must be relative.
// `@kit/ui` is the vendored kit UI (src/kit/ui); kitUiResolve gives it this app's React, Atlaskit and a bridge
// that also works in mock mode.
export default defineConfig({
  base: './',
  plugins: [kitUiResolve(), react()],
  resolve: { alias: { '@kit/ui': fileURLToPath(new URL('../../src/kit/ui/index.ts', import.meta.url)) } },
  // The dev server must be allowed to serve the kit UI files from the repo's src/kit/ui.
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  build: { outDir: 'dist', emptyOutDir: true },
});
