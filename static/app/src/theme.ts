// Look shared by the page and the kit shim. Every color is an Atlaskit token, so text stays readable in light and
// dark; the only raw colors are the brand accent (decorative, measured in design 1.2) and the token fallbacks.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { token } from '@atlaskit/tokens';
import { BRAND } from '../../../src/brand';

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
  hovered: token('color.background.neutral.subtle.hovered', '#0515240F'),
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
  borderFocused: token('color.border.focused', '#4688EC'),
} as const;

// Keyed by the token's number (s100 = space.100) because `space.100` is not a valid property name.
export const space = {
  s050: token('space.050', '4px'),
  s075: token('space.075', '6px'),
  s100: token('space.100', '8px'),
  s150: token('space.150', '12px'),
  s200: token('space.200', '16px'),
  s250: token('space.250', '20px'),
  s300: token('space.300', '24px'),
  s400: token('space.400', '32px'),
} as const;

export const fonts = {
  // The funnel numbers: the biggest text on the page, so the three counts read before anything else.
  hero: token('font.heading.xxlarge', '600 32px/36px sans-serif'),
  heading: token('font.heading.large', '600 24px/28px sans-serif'),
  headingSmall: token('font.heading.small', '600 16px/20px sans-serif'),
  headingXsmall: token('font.heading.xsmall', '600 14px/20px sans-serif'),
  headingXxsmall: token('font.heading.xxsmall', '600 12px/16px sans-serif'),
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

/** The same answer, read once at the moment of a click or a scroll, for code that is not rendering. */
export function prefersReducedMotion(): boolean {
  return matches(MOTION_QUERY, false);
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

/** A soft tint of the accent, behind the step numbers on the empty page. Decorative: the text on it is `color.text`. */
const ACCENT_TINT = `color-mix(in srgb, var(${ACCENT_VAR}) 16%, transparent)`;

/** The page's one measure: the header mark, the columns and the cards all line up on it. */
const PAGE_WIDTH = '1240px';

/**
 * Padding for the kit shell: 16px above the title instead of 24px, and 16px gutters on a phone (24px on a laptop),
 * so the funnel fits a 390px screen on one row.
 */
export const SHELL_PADDING = `${space.s200} clamp(16px, 3vw, 24px) ${space.s300}`;

// The kit's compact shell (AppShell compact) draws the one-row header. It only needs to sit on the page's own measure.
const SHELL_CSS = `
[data-kit-compact] { max-width: ${PAGE_WIDTH}; margin-left: auto; margin-right: auto; }
`;

/** One stylesheet for the whole page, so hover, focus, wrapping and the narrow-screen layout live in one place. */
export const PAGE_CSS = `${SHELL_CSS}
.sc-page { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: ${space.s300}; align-items: start;
  max-width: ${PAGE_WIDTH}; margin: 0 auto; }
.sc-main, .sc-rail { display: flex; flex-direction: column; gap: ${space.s200}; min-width: 0; }
@media (max-width: 960px) { .sc-page { grid-template-columns: minmax(0, 1fr); } }
.sc-card { background: ${colors.surfaceRaised}; border: 1px solid ${colors.border}; border-radius: 8px; padding: ${space.s200};
  min-width: 0; box-sizing: border-box; }
.sc-card h2, .sc-card h3 { margin: 0; color: ${colors.text}; }
/* The log box is on screen before the theme lands. Atlaskit fades a textarea's colors over 0.2 s, so in dark mode it
   stayed light for a moment after everything around it had turned dark. It takes the theme's colors at once. */
.sc-paste textarea { transition: none; }
.sc-section-title { font: ${fonts.headingSmall}; margin: 0 0 ${space.s100}; color: ${colors.text}; }
.sc-sub { font: ${fonts.small}; color: ${colors.textSubtle}; margin: 0; }
.sc-p { font: ${fonts.body}; color: ${colors.text}; margin: 0; }
.sc-row { display: flex; align-items: center; gap: ${space.s100}; flex-wrap: wrap; }
.sc-stack { display: flex; flex-direction: column; gap: ${space.s100}; }
/* line-height 1 keeps a code chip from pushing its line 2px taller than the plain lines around it. */
.sc-code { font-family: ${fonts.code}; font-size: 12px; line-height: 1; background: ${colors.neutral}; border-radius: 4px;
  padding: 1px 4px; word-break: break-word; }
/* One short word of code (a repo name, a commit) stays whole: a narrow screen must not split "shop-api" at its hyphen. */
.sc-code-word { white-space: nowrap; }
.sc-pre { font-family: ${fonts.code}; font-size: 12px; line-height: 16px; background: ${colors.surfaceSunken};
  border: 1px solid ${colors.border}; border-radius: 6px; padding: ${space.s100} ${space.s150}; margin: 0;
  white-space: pre-wrap; overflow-wrap: anywhere; color: ${colors.text}; }
.sc-snippet-line { display: block; }
.sc-link { color: ${colors.textLink}; text-decoration: underline; text-underline-offset: 2px; }
.sc-banner { background: ${colors.bgWarning}; color: ${colors.text}; border-radius: 8px;
  padding: ${space.s150} ${space.s200}; display: flex; gap: ${space.s150}; align-items: flex-start; }

.sc-hero { padding: ${space.s200} ${space.s250}; display: flex; flex-direction: column; gap: ${space.s150}; }
.sc-hero-top { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: ${space.s050} ${space.s200}; }
.sc-eyebrow { font: ${fonts.headingXxsmall}; color: ${colors.textSubtle}; }
/* Three steps across the card, each arrow centered in the gap before the next. The step columns have a set least
   width (room for a five-digit count), so the arrows stand in the same place for the placeholder and for any numbers. */
.sc-funnel { display: grid; grid-template-columns: minmax(104px, max-content) 1fr minmax(104px, max-content) 1fr auto;
  align-items: start; column-gap: ${space.s100}; }
.sc-stage { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sc-stage-out { flex-direction: row; gap: ${space.s150}; }
/* "5 Jira issues + 1 banner": the plus sits on the numbers' row, like the arrows. */
.sc-plus { font: ${fonts.heading}; color: ${colors.textSubtle}; display: inline-flex; align-items: center; height: 36px; }
.sc-lbl-help { display: inline-flex; align-items: center; gap: ${space.s050}; }
.sc-stage-out > .sc-stage { min-width: 80px; }
.sc-strip-num { font: ${fonts.hero}; color: ${colors.text}; font-variant-numeric: tabular-nums; }
.sc-strip-num.accent { color: var(${ACCENT_VAR}); }
.sc-strip-lbl { font: ${fonts.body}; color: ${colors.textSubtle}; white-space: nowrap; }
.sc-arrow { color: ${colors.iconSubtle}; display: inline-flex; align-items: center; justify-content: center; height: 36px; }
.sc-hero-foot { border-top: 1px solid ${colors.border}; padding-top: ${space.s150}; margin: 0; font: ${fonts.body};
  color: ${colors.text}; display: flex; align-items: center; gap: ${space.s050}; flex-wrap: wrap; }
.sc-help { background: none; border: 0; padding: 0; cursor: help; display: inline-flex; color: ${colors.iconSubtle}; }
@media (max-width: 480px) {
  .sc-hero { padding: ${space.s200}; }
  .sc-funnel { grid-template-columns: auto 1fr auto 1fr auto; column-gap: ${space.s050}; }
  .sc-stage-out { gap: ${space.s100}; }
  .sc-plus { height: 28px; }
  .sc-stage-out > .sc-stage { min-width: 0; }
  .sc-strip-num { font: ${fonts.heading}; }
  .sc-arrow { height: 28px; }
}

.sc-cause { display: flex; flex-direction: column; gap: ${space.s100}; }
.sc-cause + .sc-cause { margin-top: ${space.s150}; }
.sc-cause-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${space.s050} ${space.s150};
  min-height: 24px; }
.sc-cause-chips { display: inline-flex; flex-wrap: wrap; align-items: center; gap: ${space.s100}; }
.sc-cause-out { display: inline-flex; align-items: baseline; gap: ${space.s075}; font: ${fonts.body}; color: ${colors.textSubtle}; }
.sc-cause-out .sc-link { font-weight: 500; }
.sc-cause-title { font: ${fonts.headingSmall}; color: ${colors.text}; margin: 0; overflow-wrap: anywhere; }
.sc-cause-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: ${space.s050} ${space.s200}; }
.sc-meta { display: flex; flex-wrap: wrap; align-items: center; gap: ${space.s050} ${space.s200}; font: ${fonts.body}; color: ${colors.text}; }
.sc-meta-search { display: inline-flex; align-items: center; gap: ${space.s075}; color: ${colors.textSubtle}; }
.sc-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.sc-toggle { background: none; border: 0; padding: 2px 0; cursor: pointer; color: ${colors.textLink}; font: ${fonts.body};
  display: inline-flex; align-items: center; gap: 2px; align-self: flex-start; }
.sc-toggle:focus-visible, .sc-tab:focus-visible, .sc-help:focus-visible, .sc-part-btn:focus-visible {
  outline: 2px solid ${colors.borderFocused}; outline-offset: 2px; border-radius: 4px; }
.sc-join { border-top: 1px solid ${colors.border}; padding: ${space.s100} 0; display: flex; flex-direction: column; gap: ${space.s050}; }
.sc-join:last-child { padding-bottom: 0; }

.sc-steps { list-style: none; margin: 0; padding: 0; display: flex; align-items: flex-start; gap: ${space.s150}; }
.sc-steps > li { margin: 0; }
.sc-step { display: flex; flex-direction: column; gap: ${space.s100}; flex: 1 1 0; min-width: 0; }
.sc-steps > .sc-arrow { height: 24px; flex: none; }
@media (max-width: 720px) {
  .sc-steps { flex-direction: column; gap: ${space.s200}; }
  .sc-steps > .sc-arrow { display: none; }
}
.sc-step-num { width: 24px; height: 24px; border-radius: 50%; background: ${ACCENT_TINT}; color: ${colors.text};
  display: inline-flex; align-items: center; justify-content: center; font: ${fonts.headingXsmall}; font-variant-numeric: tabular-nums; }
.sc-step-title { font: ${fonts.headingXsmall}; color: ${colors.text}; margin: 0; }

.sc-result { margin-top: ${space.s150}; padding: ${space.s150}; border-radius: 6px; background: ${colors.surfaceSunken};
  border: 1px solid ${colors.border}; display: flex; flex-direction: column; gap: ${space.s100}; }
.sc-result-head { font: ${fonts.headingXsmall}; color: ${colors.text}; margin: 0; overflow-wrap: anywhere; }
.sc-result .sc-pre { background: ${colors.surfaceRaised}; }

.sc-proof { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: ${space.s075}; }
.sc-proof > li { font: ${fonts.body}; color: ${colors.text}; margin: 0; }
.sc-proof strong { font-weight: 600; }
.sc-proof .sc-proof-week > strong { display: block; }
.sc-proof-why { display: flex; align-items: center; gap: ${space.s050}; margin-top: 2px; font: ${fonts.small}; color: ${colors.textSubtle}; }
/* A tooltip that says more than one thing: one line each. */
.sc-tip { display: flex; flex-direction: column; gap: ${space.s050}; }

.sc-setup { padding: ${space.s200} 0 0; overflow: hidden; }
.sc-setup > .sc-section-title { padding: 0 ${space.s200}; margin-bottom: ${space.s150}; }
.sc-part { border-top: 1px solid ${colors.border}; }
.sc-part-btn, .sc-part-skel { width: 100%; box-sizing: border-box; min-height: 40px; display: flex; align-items: center;
  gap: ${space.s075}; padding: ${space.s100} ${space.s200} ${space.s100} ${space.s150}; font: ${fonts.body}; font-weight: 500; }
.sc-part-btn { background: none; border: 0; cursor: pointer; text-align: left; color: ${colors.text}; }
.sc-part-btn:hover { background: ${colors.hovered}; }
.sc-part-btn:focus-visible { outline-offset: -2px; }
.sc-part-chevron { display: inline-flex; flex: none; color: ${colors.iconSubtle}; }
.sc-part-title { flex: none; }
.sc-part-sum { margin-left: auto; min-width: 0; text-align: right; font: ${fonts.small}; color: ${colors.textSubtle}; overflow-wrap: anywhere; }
.sc-part-body { padding: ${space.s050} ${space.s200} ${space.s200}; display: flex; flex-direction: column; gap: ${space.s100}; }
.sc-part-body[hidden] { display: none; }

.sc-tabs { display: flex; gap: ${space.s050}; border-bottom: 1px solid ${colors.border}; margin-bottom: ${space.s100}; }
.sc-tab { background: none; border: 0; border-bottom: 2px solid transparent; padding: ${space.s100} ${space.s150}; cursor: pointer;
  color: ${colors.textSubtle}; font: ${fonts.headingXsmall}; margin-bottom: -1px; }
.sc-tab[aria-selected="true"] { color: var(${ACCENT_VAR}); border-bottom-color: var(${ACCENT_VAR}); }
.sc-field { display: flex; flex-direction: column; gap: ${space.s050}; }
.sc-field-head { display: flex; align-items: center; justify-content: space-between; gap: ${space.s100}; flex-wrap: wrap; min-height: 24px; }
.sc-input { font: ${fonts.body}; color: ${colors.text}; background: ${colors.surfaceRaised}; border: 1px solid ${colors.border};
  border-radius: 4px; padding: ${space.s075} ${space.s100}; min-width: 0; width: 100%; box-sizing: border-box; }
.sc-label { font: ${fonts.headingXxsmall}; color: ${colors.textSubtle}; }
.sc-note { border-radius: 4px; padding: ${space.s100} ${space.s150}; background: ${colors.bgInformation}; color: ${colors.text};
  font: ${fonts.body}; margin: 0; }
.sc-note.warn { background: ${colors.bgWarning}; }
.sc-btns { display: flex; flex-wrap: wrap; gap: ${space.s100}; }
.sc-empty-progress { width: min(440px, 76vw); text-align: left; }
/* The slot takes no box (and so no flex gap) until a Load or Remove puts its progress there. */
.sc-job-slot { display: contents; }
/* The running Load or Remove: one slim strip. The kit's progress panel is unboxed (display: contents, so its three
   rows join this grid): the title, the job's words and "Step N of M" share one line, and the bar runs underneath.
   Its inline styles need !important. */
.sc-job-bar { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: baseline;
  column-gap: ${space.s150}; row-gap: ${space.s075}; padding: ${space.s100} ${space.s150};
  background: ${colors.surfaceSunken}; border-left: 3px solid var(${ACCENT_VAR}); border-radius: 4px; }
.sc-job-title { font: ${fonts.headingXxsmall}; margin: 0; color: ${colors.text}; white-space: nowrap; }
.sc-job-bar > [data-testid="kit-job-progress"] { display: contents !important; }
.sc-job-bar [data-testid="kit-job-progress"] > div:first-child { min-height: 0 !important; min-width: 0; }
.sc-job-bar [data-testid="kit-job-progress"] [role="status"] { font: ${fonts.body} !important; color: ${colors.textSubtle} !important;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sc-job-bar [data-testid="kit-job-progress"] > div:nth-child(2) { white-space: nowrap; }
.sc-job-bar [data-testid="kit-job-progress"] > [role="progressbar"] { grid-column: 1 / -1; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* A placeholder bar: last in the sheet, so it can stand on any text class and keep that class's line height. */
.sc-skel { display: block; position: relative; color: transparent; max-width: 100%; user-select: none; }
.sc-skel::after { content: ""; position: absolute; left: 0; right: 0; top: 3px; bottom: 3px; border-radius: 4px;
  background: ${colors.neutral}; }
/* A bar set in words that wrap is one stripe per row of text, not one tall block: the mask cuts the 6px between rows. */
.sc-skel-lines::after {
  -webkit-mask-image: repeating-linear-gradient(to bottom, #000 0, #000 calc(1lh - 6px), transparent calc(1lh - 6px), transparent 1lh);
  mask-image: repeating-linear-gradient(to bottom, #000 0, #000 calc(1lh - 6px), transparent calc(1lh - 6px), transparent 1lh); }
/* The slot of a notice or a pinned card: as tall as on the last visit (layoutMemory.ts), or as tall as the words in it. */
.sc-skel-block { border-radius: 8px; background: ${colors.neutral}; }
.sc-skel-block, .sc-skel-block .sc-p { color: transparent; user-select: none; }
@media (prefers-reduced-motion: no-preference) { .sc-skel::after, .sc-skel-block { animation: sc-pulse 1.4s ease-in-out infinite; } }
@keyframes sc-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
`;
