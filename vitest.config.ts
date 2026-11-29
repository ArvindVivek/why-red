import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { kitUiResolve } from './static/app/kitUiResolve.ts';

export default defineConfig({
  // Same as static/app/vite.config.ts: the page imports @kit/ui, the vendored kit UI, through the app-side resolver.
  plugins: [kitUiResolve()],
  resolve: { alias: { '@kit/ui': fileURLToPath(new URL('./src/kit/ui/index.ts', import.meta.url)) } },
  test: {
    include: ['test/**/*.test.ts', 'static/app/src/**/*.test.tsx'],
    exclude: ['**/node_modules/**', 'spikes/**'],
    environment: 'node',
    passWithNoTests: true,
    // Property tests run 1,000 cases each (build-plan 5.2); give them room on a loaded laptop.
    testTimeout: 60_000,
  },
});
