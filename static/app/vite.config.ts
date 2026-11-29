import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge serves Custom UI from static/app/dist (manifest resource app-ui), so asset paths must be relative.
// `@kit/ui` is the local shim until the Dec 1 kit sync; then this one path points at src/kit/ui.
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { '@kit/ui': fileURLToPath(new URL('./src/kitShim/ui.tsx', import.meta.url)) } },
  build: { outDir: 'dist', emptyOutDir: true },
});
