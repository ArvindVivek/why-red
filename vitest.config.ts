import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Same alias as vite.config.ts and tsconfig.ui.json: the page imports @kit/ui, served by the local shim until the kit lands.
  resolve: { alias: { '@kit/ui': fileURLToPath(new URL('./static/app/src/kitShim/ui.tsx', import.meta.url)) } },
  test: {
    include: ['test/**/*.test.ts', 'static/app/src/**/*.test.tsx'],
    exclude: ['**/node_modules/**', 'spikes/**'],
    environment: 'node',
    passWithNoTests: true,
    // Property tests run 1,000 cases each (build-plan 5.2); give them room on a loaded laptop.
    testTimeout: 60_000,
  },
});
