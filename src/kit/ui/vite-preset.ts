// Vite settings for an app's Custom UI that builds the kit UI from `src/kit/ui`.
//
// Usage, in the app's `vite.config.ts`:
//   import { defineConfig } from 'vite';
//   import react from '@vitejs/plugin-react';
//   import { kitUiVitePreset } from './src/kit/ui/vite-preset';
//   const preset = kitUiVitePreset();
//   export default defineConfig({ plugins: [react()], ...preset, resolve: { ...preset.resolve, alias: { /* yours */ } } });
//
// Why: the kit UI is vendored source, so it imports react and the Atlaskit packages from the
// app's own node_modules. If a second copy of any of them gets bundled (a nested install, a
// linked kit folder), React hooks break ("Invalid hook call") and Atlaskit tokens stop matching.
// `dedupe` makes Vite resolve each of these packages to one copy.
//
// This file imports only a type from vite, so it adds nothing to a bundle.
import type { UserConfig } from 'vite';

// Every package the files in src/ui import, besides the kit itself. The preset test reads the
// imports in src/ui and fails if this list and those imports drift apart.
export const KIT_UI_DEDUPE: readonly string[] = [
  'react',
  'react-dom',
  '@atlaskit/button',
  '@atlaskit/icon',
  '@atlaskit/progress-bar',
  '@atlaskit/skeleton',
  '@atlaskit/tokens',
];

/** A plain Vite config fragment to spread into the app's config. */
export function kitUiVitePreset(): UserConfig {
  return {
    resolve: { dedupe: [...KIT_UI_DEDUPE] },
  };
}
