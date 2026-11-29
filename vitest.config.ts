import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'static/app/src/**/*.test.tsx'],
    exclude: ['**/node_modules/**', 'spikes/**'],
    environment: 'node',
    passWithNoTests: true,
    // Property tests run 1,000 cases each (build-plan 5.2); give them room on a loaded laptop.
    testTimeout: 60_000,
  },
});
