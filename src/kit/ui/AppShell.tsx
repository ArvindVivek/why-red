import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { view } from '@forge/bridge';
import { ACCENT_VAR, accent, colors, fonts, space } from './theme';

export interface AppShellProps { accent: string; title: string; actions?: ReactNode; children?: ReactNode }

/**
 * Page frame: accent mark, title row with optional actions, then the app's content.
 * Sets `--app-accent` and turns on the Atlaskit theme so every token follows the person's
 * light or dark setting. Put `<LimitsLine />` in `children` where the app wants it.
 */
export function AppShell({ accent: accentColor, title, actions, children }: AppShellProps) {
  useEffect(() => {
    // Tokens only resolve once the theme is enabled. A failure leaves the light fallbacks in place.
    view.theme.enable().catch((e: unknown) => console.error('[forge-agent-kit/ui] theme.enable failed', e));
  }, []);

  const root = {
    [ACCENT_VAR]: accentColor,
    boxSizing: 'border-box',
    // Fills the frame even when the content is short, so the themed background never ends mid-page.
    minHeight: '100vh',
    padding: space.s300,
    background: colors.surface,
    color: colors.text,
    font: fonts.body,
  } as CSSProperties;

  return (
    <div style={root} data-testid="kit-app-shell">
      <header style={{ marginBottom: space.s300 }}>
        <div
          aria-hidden="true"
          style={{ width: 32, height: 4, borderRadius: 2, background: accent, marginBottom: space.s150 }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s200, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, font: fonts.heading, color: colors.text }}>{title}</h1>
          {actions ? <div style={{ display: 'flex', alignItems: 'center', gap: space.s100 }}>{actions}</div> : null}
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
