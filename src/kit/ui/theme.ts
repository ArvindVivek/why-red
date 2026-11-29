// Shared look for the kit components. Every color comes from @atlaskit/tokens, so text stays
// readable in light and dark (contract C14). The fallback strings are the light-theme values and
// only show if a page forgot to enable the theme; AppShell enables it. The kit paints no raw colors.
import { useEffect, useState, type CSSProperties } from 'react';
import { token } from '@atlaskit/tokens';

/**
 * Some bundlers (Vite with `"type": "module"` in the app's package.json) hand back a CommonJS
 * module's whole exports object, `{ default: Component }`, for `import X from '...'`. Atlaskit's
 * icon files are CommonJS only, so unwrap the default when it comes wrapped; otherwise the
 * component renders as "Element type is invalid" in an app (minified React error #130 in a
 * production build; the dev server and vitest hide it). Exported from `src/kit/ui` since v0.1.1:
 *   import IconModule from '@atlaskit/icon/core/status-error';
 *   const ErrorIcon = unwrapDefault(IconModule);
 * Or turn on `kitUiVitePreset({ cjsInterop: true })` to fix every default import in the build.
 */
export function unwrapDefault<T>(m: T | { default: T }): T {
  return typeof m === 'object' && m !== null && 'default' in m ? (m as { default: T }).default : (m as T);
}

export const ACCENT_VAR = '--app-accent';
// Used when no accent is set (a component rendered outside AppShell): the neutral Atlassian blue.
const ACCENT_FALLBACK = '#1868DB';
/** The app's accent color. Decorative only (bars, tints), never text, so any hue is safe. */
export const accent = `var(${ACCENT_VAR}, ${ACCENT_FALLBACK})`;
/** A soft background tinted with the accent; sits behind icons, never behind text. */
export const accentTint = `color-mix(in srgb, ${accent} 16%, transparent)`;

export const colors = {
  text: token('color.text', '#292A2E'),
  textSubtle: token('color.text.subtle', '#505258'),
  surface: token('elevation.surface', '#FFFFFF'),
  surfaceRaised: token('elevation.surface.raised', '#FFFFFF'),
  border: token('color.border', '#0B120E24'),
  icon: token('color.icon', '#292A2E'),
  iconSubtle: token('color.icon.subtle', '#505258'),
  iconDanger: token('color.icon.danger', '#C9372C'),
  iconSuccess: token('color.icon.success', '#4C6B1F'),
  iconInformation: token('color.icon.information', '#1868DB'),
} as const;

// Keyed by the token's number (s100 = space.100) because `space.100` is not a valid property name.
export const space = {
  s050: token('space.050', '4px'),
  s100: token('space.100', '8px'),
  s150: token('space.150', '12px'),
  s200: token('space.200', '16px'),
  s300: token('space.300', '24px'),
  s400: token('space.400', '32px'),
} as const;

export const fonts = {
  heading: token('font.heading.large', '600 24px/28px sans-serif'),
  headingSmall: token('font.heading.small', '600 16px/20px sans-serif'),
  body: token('font.body', '400 14px/20px sans-serif'),
  small: token('font.body.small', '400 12px/16px sans-serif'),
} as const;

/** A raised panel used by the state components. */
export const panel: CSSProperties = {
  background: colors.surfaceRaised,
  border: `1px solid ${colors.border}`,
  borderRadius: token('radius.large', '8px'),
  padding: space.s300,
  color: colors.text,
  font: fonts.body,
};

/** The round tinted badge that holds a state icon. */
export const iconBadge: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 40,
  height: 40,
  borderRadius: '50%',
  background: accentTint,
  flexShrink: 0,
};

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** True when the person asked their system for less motion. False where matchMedia is missing. */
export function useReducedMotion(): boolean {
  const read = (): boolean =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(REDUCED_MOTION_QUERY).matches
      : false;
  const [reduced, setReduced] = useState(read);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = (): void => setReduced(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
