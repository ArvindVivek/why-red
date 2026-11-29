import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { kitUiVitePreset } from '../../src/kit/ui/vite-preset.ts';
import { kitUiResolve } from './kitUiResolve.ts';

// Forge serves Custom UI from static/app/dist (manifest resource app-ui), so asset paths must be relative.
// `@kit/ui` is the vendored kit UI (src/kit/ui). The kit preset dedupes React and Atlaskit from this root;
// kitUiResolve is still needed because src/kit/ui sits outside static/app (so its bare imports must resolve from
// here) and its '@forge/bridge' import must reach the mock-aware bridge.
const preset = kitUiVitePreset({ cjsInterop: true });
export default defineConfig({
  base: './',
  legacy: preset.legacy,
  plugins: [kitUiResolve(), react()],
  resolve: { ...preset.resolve, alias: { '@kit/ui': fileURLToPath(new URL('../../src/kit/ui/index.ts', import.meta.url)) } },
  // The dev server must be allowed to serve the kit UI files from the repo's src/kit/ui.
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  build: { outDir: 'dist', emptyOutDir: true },
});
