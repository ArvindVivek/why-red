// Vite settings for an app's Custom UI that builds the kit UI from `src/kit/ui`.
//
// Usage, in the app's `vite.config.ts`:
//   import { defineConfig } from 'vite';
//   import react from '@vitejs/plugin-react';
//   import { kitUiVitePreset } from './src/kit/ui/vite-preset';
//   const preset = kitUiVitePreset(); // or kitUiVitePreset({ cjsInterop: true }), see below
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

/** v0.1.1. Opt-in extras for `kitUiVitePreset`. Leaving them out gives the v0.1.0 config. */
export interface KitUiVitePresetOptions {
  /**
   * Adds `legacy: { inconsistentCjsInterop: true }`, so a default import of a CommonJS-only
   * package (Atlaskit's icon files) gives the component, not `{ default: Component }`, in the
   * production build too. Without it, an icon imported the plain way crashes the built page with
   * minified React error #130 while the dev server and tests look fine. The kit's own components
   * already call `unwrapDefault`, so this matters only for the app's own default imports.
   */
  cjsInterop?: boolean;
}

/** A plain Vite config fragment to spread into the app's config. */
export function kitUiVitePreset(options: KitUiVitePresetOptions = {}): UserConfig {
  const config: UserConfig = {
    resolve: { dedupe: [...KIT_UI_DEDUPE] },
  };
  if (options.cjsInterop) config.legacy = { inconsistentCjsInterop: true };
  return config;
}
