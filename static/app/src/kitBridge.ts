// The `@forge/bridge` that the vendored kit UI (src/kit/ui) sees. The kit's AppShell, JobProgress and LimitsLine
// import `view` and `invoke` from '@forge/bridge' directly, and the real bridge throws at import outside Forge.
// `static/app/kitUiResolve.ts` points the kit UI's '@forge/bridge' import here. Inside Forge both calls go to the
// real bridge; anywhere else (preview, tests, screenshots) `invoke` uses the mock backend and the theme follows the
// system light or dark setting, which is what view.theme.enable() does inside Jira.
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import { enableForgeTheme, inForge, invoke as appInvoke } from './api';

export function invoke(functionKey: string, payload?: Record<string, unknown>): Promise<unknown> {
  return appInvoke<unknown>(functionKey, payload);
}

export const view = {
  theme: {
    async enable(): Promise<void> {
      if (inForge()) return enableForgeTheme();
      await setGlobalTheme({ colorMode: 'auto', light: 'light', dark: 'dark', spacing: 'spacing', typography: 'typography' });
    },
  },
};
