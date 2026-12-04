import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { view } from '@forge/bridge';
import { ACCENT_VAR, accent, colors, fonts, space } from './theme';

export interface AppShellProps {
  /** The app's accent color (any CSS color). Decorative only. Omit it to get the neutral blue. */
  accent?: string;
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
  /** Minimum height of the frame, for example `'100vh'`. By default the frame is only as tall as its content. */
  minHeight?: CSSProperties['minHeight'];
  /** Space around the content. Defaults to 24px (12px when `compact`); pass `0` to lay out edge to edge. */
  padding?: CSSProperties['padding'];
  /**
   * v0.1.1. For small surfaces (an issue panel, a glance, a dashboard gadget): 12px padding, a
   * 16px title with the accent mark beside it on one row, and a tighter gap below the header.
   * It never sets a minimum height; `minHeight` and `padding` still win when passed.
   */
  compact?: boolean;
  /**
   * v0.2.3. Leave out the title and accent mark, for a page where Jira or Confluence already shows
   * the app's name above it. `title` then names the content region for screen readers. Actions
   * still show, right-aligned on their own row; with no actions there is no header at all, and the
   * content starts at the padding edge.
   */
  hideTitle?: boolean;
}

// The page itself: no browser margin, and the themed background, text color and font on the body, so
// the area around (and below) the frame is themed too. The kit injects this so an app needs no CSS file.
// It is a plain `<style>` element (not an effect), so the first paint is already themed.
const BASE_PAGE_CSS =
  `html,body{margin:0;padding:0}body{background:${colors.surface};color:${colors.text};font:${fonts.body}}`;

/**
 * Page frame: accent mark, title row with optional actions, then the app's content.
 * Sets `--app-accent`, styles the page itself (see `BASE_PAGE_CSS`) and turns on the Atlaskit theme
 * so every token follows the person's light or dark setting. Put `<LimitsLine />` in `children`
 * where the app wants it.
 */
export function AppShell({ accent: accentColor, title, actions, children, minHeight, padding, compact = false, hideTitle = false }: AppShellProps) {
  useEffect(() => {
    // Tokens only resolve once the theme is enabled. A failure leaves the light fallbacks in place.
    view.theme.enable().catch((e: unknown) => console.error('[forge-agent-kit/ui] theme.enable failed', e));
  }, []);

  const root = {
    ...(accentColor ? { [ACCENT_VAR]: accentColor } : {}),
    boxSizing: 'border-box',
    ...(minHeight === undefined ? {} : { minHeight }),
    padding: padding ?? (compact ? space.s150 : space.s300),
    background: colors.surface,
    color: colors.text,
    font: fonts.body,
  } as CSSProperties;

  const actionsBox = actions ? <div style={{ display: 'flex', alignItems: 'center', gap: space.s100 }}>{actions}</div> : null;
  // Hidden title: only the actions, right-aligned, with the same gap below as the visible header.
  const header = hideTitle ? (
    actionsBox && (
      <header style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: compact ? space.s150 : space.s300 }} data-kit-hidden-title="">
        {actionsBox}
      </header>
    )
  ) : compact ? (
    // Compact: a short vertical accent mark beside a small title, all on one row.
    <header style={{ marginBottom: space.s150 }} data-kit-compact="">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s150, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: space.s100, minWidth: 0 }}>
          <div aria-hidden="true" style={{ width: 4, height: 16, borderRadius: 2, background: accent, flexShrink: 0 }} />
          <h1 style={{ margin: 0, font: fonts.headingSmall, color: colors.text }}>{title}</h1>
        </div>
        {actionsBox}
      </div>
    </header>
  ) : (
    <header style={{ marginBottom: space.s300 }}>
      <div
        aria-hidden="true"
        style={{ width: 32, height: 4, borderRadius: 2, background: accent, marginBottom: space.s150 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space.s200, flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, font: fonts.heading, color: colors.text }}>{title}</h1>
        {actionsBox}
      </div>
    </header>
  );

  return (
    <>
      <style data-kit-base-css="">{BASE_PAGE_CSS}</style>
      <div style={root} data-testid="kit-app-shell">
        {header}
        <main aria-label={hideTitle ? title : undefined}>{children}</main>
      </div>
    </>
  );
}
