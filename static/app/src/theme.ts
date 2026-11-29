// Look shared by the page and the kit shim. Every color is an Atlaskit token, so text stays readable in light and
// dark; the only raw colors are the brand accent (decorative, measured in design 1.2) and the token fallbacks.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { token } from '@atlaskit/tokens';
import { BRAND } from '../../../src/brand';

/**
 * Atlaskit's icon files are CommonJS only. Vite (with "type": "module") can hand back `{ default: Component }` for a
 * default import, so unwrap it when it comes wrapped; otherwise the icon renders as "Element type is invalid".
 */
export function unwrapDefault<T>(m: T | { default: T }): T {
  return typeof m === 'object' && m !== null && 'default' in m ? (m as { default: T }).default : (m as T);
}

export const ACCENT_VAR = '--app-accent';

export const colors = {
  text: token('color.text', '#292A2E'),
  textSubtle: token('color.text.subtle', '#505258'),
  textLink: token('color.link', '#1868DB'),
  surface: token('elevation.surface', '#FFFFFF'),
  surfaceRaised: token('elevation.surface.raised', '#FFFFFF'),
  surfaceSunken: token('elevation.surface.sunken', '#F8F8F8'),
  border: token('color.border', '#0B120E24'),
  neutral: token('color.background.neutral', '#0515240F'),
  icon: token('color.icon', '#292A2E'),
  iconSubtle: token('color.icon.subtle', '#505258'),
  iconDanger: token('color.icon.danger', '#C9372C'),
  iconSuccess: token('color.icon.success', '#4C6B1F'),
  iconInformation: token('color.icon.information', '#1868DB'),
  iconWarning: token('color.icon.warning', '#A54800'),
  bgInformation: token('color.background.information', '#E9F2FE'),
  bgWarning: token('color.background.warning', '#FFF5DB'),
  bgDanger: token('color.background.danger', '#FFECEB'),
  borderWarning: token('color.border.warning', '#B38600'),
  borderDanger: token('color.border.danger', '#E2483D'),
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
  headingMedium: token('font.heading.medium', '600 20px/24px sans-serif'),
  headingSmall: token('font.heading.small', '600 16px/20px sans-serif'),
  headingXsmall: token('font.heading.xsmall', '600 14px/16px sans-serif'),
  body: token('font.body', '400 14px/20px sans-serif'),
  small: token('font.body.small', '400 12px/16px sans-serif'),
  code: token('font.family.code', 'ui-monospace, SFMono-Regular, Menlo, monospace'),
} as const;

export const panel: CSSProperties = {
  background: colors.surfaceRaised,
  border: `1px solid ${colors.border}`,
  borderRadius: token('radius.large', '8px'),
  padding: space.s200,
  color: colors.text,
  font: fonts.body,
};

const SCHEME_QUERY = '(prefers-color-scheme: dark)';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function matches(query: string, fallback: boolean): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback;
}

function useMedia(query: string, fallback: boolean): boolean {
  const [on, setOn] = useState(() => matches(query, fallback));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const update = (): void => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

/**
 * The brand accent for the person's light or dark setting (design 1.2). Never teal. Inside Jira the theme sets
 * `data-color-mode` on the page; elsewhere the system setting decides.
 */
export function useAccent(): string {
  const systemDark = useMedia(SCHEME_QUERY, false);
  const [mode, setMode] = useState<string | null>(() => (typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-color-mode')));
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const read = (): void => setMode(document.documentElement.getAttribute('data-color-mode'));
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode'] });
    read();
    return () => obs.disconnect();
  }, []);
  const dark = mode === 'dark' || (mode !== 'light' && systemDark);
  return dark ? BRAND.accent.dark : BRAND.accent.light;
}

/** True when the person asked for less motion. */
export function useReducedMotion(): boolean {
  return useMedia(MOTION_QUERY, false);
}

/**
 * Ticks a number up from 0 to `target` when it first arrives (design 1.2: "numbers tick up when data loads").
 * With reduced motion, or where animation frames do not exist (tests), the final value shows at once.
 */
export function useCountUp(target: number, durationMs = 900): number {
  const reduced = useReducedMotion();
  const canAnimate = !reduced && typeof requestAnimationFrame === 'function';
  const [shown, setShown] = useState(canAnimate ? 0 : target);
  const shownRef = useRef(shown);
  useEffect(() => {
    const set = (v: number): void => { shownRef.current = v; setShown(v); };
    if (!canAnimate) { set(target); return; }
    const from = shownRef.current; // a later change (one more failure) ticks from what is on screen, not from 0
    const start = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / durationMs);
      set(Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, canAnimate, durationMs]);
  return shown;
}

/** One stylesheet for the whole page, so hover, focus, wrapping and the narrow-screen layout live in one place. */
export const PAGE_CSS = `
.sc-page { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: ${space.s300}; align-items: start;
  max-width: 1240px; margin: 0 auto; }
.sc-main, .sc-rail { display: flex; flex-direction: column; gap: ${space.s200}; min-width: 0; }
@media (max-width: 960px) { .sc-page { grid-template-columns: minmax(0, 1fr); } }
.sc-card { background: ${colors.surfaceRaised}; border: 1px solid ${colors.border}; border-radius: 8px; padding: ${space.s200}; min-width: 0; }
.sc-card h2, .sc-card h3 { margin: 0; color: ${colors.text}; }
.sc-section-title { font: ${fonts.headingSmall}; margin: 0 0 ${space.s100}; color: ${colors.text}; }
.sc-sub { font: ${fonts.small}; color: ${colors.textSubtle}; margin: 0; }
.sc-p { font: ${fonts.body}; color: ${colors.text}; margin: 0; }
.sc-row { display: flex; align-items: center; gap: ${space.s100}; flex-wrap: wrap; }
.sc-stack { display: flex; flex-direction: column; gap: ${space.s100}; }
.sc-code { font-family: ${fonts.code}; font-size: 12px; background: ${colors.neutral}; border-radius: 4px; padding: 1px 4px;
  word-break: break-word; }
.sc-pre { font-family: ${fonts.code}; font-size: 12px; line-height: 16px; background: ${colors.surfaceSunken};
  border: 1px solid ${colors.border}; border-radius: 6px; padding: ${space.s100} ${space.s150}; margin: 0; overflow-x: auto;
  white-space: pre; color: ${colors.text}; }
.sc-link { color: ${colors.textLink}; text-decoration: underline; text-underline-offset: 2px; }
.sc-banner { border-left: 4px solid ${colors.borderWarning}; background: ${colors.bgWarning}; color: ${colors.text};
  border-radius: 4px; padding: ${space.s150} ${space.s200}; display: flex; gap: ${space.s150}; align-items: flex-start; }
.sc-strip { display: flex; flex-wrap: wrap; align-items: baseline; gap: ${space.s100} ${space.s200}; }
.sc-strip-num { font: ${fonts.headingMedium}; color: ${colors.text}; font-variant-numeric: tabular-nums; }
.sc-strip-lbl { font: ${fonts.body}; color: ${colors.textSubtle}; margin-right: ${space.s100}; }
.sc-arrow { color: ${colors.iconSubtle}; }
.sc-cause { display: flex; flex-direction: column; gap: ${space.s100}; }
.sc-cause + .sc-cause { margin-top: ${space.s150}; }
.sc-cause-head { display: flex; flex-wrap: wrap; align-items: center; gap: ${space.s100}; }
.sc-cause-title { font: ${fonts.headingSmall}; color: ${colors.text}; margin: 0; overflow-wrap: anywhere; }
.sc-meta { display: flex; flex-wrap: wrap; align-items: center; gap: ${space.s050} ${space.s200}; font: ${fonts.body}; color: ${colors.text}; }
.sc-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.sc-toggle { background: none; border: 0; padding: 2px 0; cursor: pointer; color: ${colors.textLink}; font: ${fonts.body};
  display: inline-flex; align-items: center; gap: 2px; align-self: flex-start; }
.sc-toggle:focus-visible, .sc-tab:focus-visible, .sc-chip-btn:focus-visible { outline: 2px solid ${token('color.border.focused', '#4688EC')}; outline-offset: 2px; border-radius: 4px; }
.sc-join { border-top: 1px solid ${colors.border}; padding: ${space.s100} 0; display: flex; flex-direction: column; gap: ${space.s050}; }
.sc-tabs { display: flex; gap: ${space.s050}; border-bottom: 1px solid ${colors.border}; margin-bottom: ${space.s100}; }
.sc-tab { background: none; border: 0; border-bottom: 2px solid transparent; padding: ${space.s100} ${space.s150}; cursor: pointer;
  color: ${colors.textSubtle}; font: ${fonts.headingXsmall}; margin-bottom: -1px; }
.sc-tab[aria-selected="true"] { color: var(${ACCENT_VAR}); border-bottom-color: var(${ACCENT_VAR}); }
.sc-textarea { width: 100%; box-sizing: border-box; }
.sc-field { display: flex; flex-direction: column; gap: ${space.s050}; }
.sc-input { font: ${fonts.body}; color: ${colors.text}; background: ${colors.surfaceRaised}; border: 1px solid ${colors.border};
  border-radius: 4px; padding: ${space.s100}; min-width: 0; width: 100%; box-sizing: border-box; }
.sc-label { font: ${fonts.headingXsmall}; color: ${colors.textSubtle}; }
.sc-note { border-radius: 4px; padding: ${space.s100} ${space.s150}; background: ${colors.bgInformation}; color: ${colors.text};
  font: ${fonts.body}; }
.sc-note.warn { background: ${colors.bgWarning}; }
.sc-btns { display: flex; flex-wrap: wrap; gap: ${space.s100}; }
.sc-skel { background: ${colors.neutral}; border-radius: 4px; }
@media (prefers-reduced-motion: no-preference) { .sc-skel { animation: sc-pulse 1.4s ease-in-out infinite; } }
@keyframes sc-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;
