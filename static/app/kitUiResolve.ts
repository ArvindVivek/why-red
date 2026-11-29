// Vite (and vitest) plugin for the vendored kit UI in src/kit/ui. That folder sits outside static/app, so:
// - its bare imports (react, @atlaskit/*) resolve as if imported from static/app/src, so there is one React and
//   one copy of each Atlaskit package;
// - its '@forge/bridge' import goes to static/app/src/kitBridge.ts, which works in mock mode too.
// src/kit/ is never edited (sync-kit --check); this is the app-side adapter.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Plugin } from 'vite';

const appSrc = fileURLToPath(new URL('./src/', import.meta.url));
const kitUi = fileURLToPath(new URL('../../src/kit/ui/', import.meta.url));
const kitBridge = path.join(appSrc, 'kitBridge.ts');
const anchor = path.join(appSrc, 'main.tsx');

export function kitUiResolve(): Plugin {
  return {
    name: 'same-cause-kit-ui-resolve',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !importer.startsWith(kitUi)) return null;
      if (source.startsWith('.') || path.isAbsolute(source) || source.startsWith('\0')) return null;
      if (source === '@forge/bridge') return kitBridge;
      return this.resolve(source, anchor, { ...options, skipSelf: true });
    },
  };
}
