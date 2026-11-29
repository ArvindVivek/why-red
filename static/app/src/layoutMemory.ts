/**
 * The shape of the last loaded page, kept in this browser so the next loading placeholder draws the same shape and
 * nothing moves when the data lands. Three heights depend on data the placeholder cannot know: the notices between
 * the funnel and the list (an outage banner, a limit notice), the funnel's top row, where the sample-data note wraps
 * onto its own lines on a narrow screen, and the Connect card pinned above the log box until an admin connects.
 * With nothing remembered (a first visit, a private window, another window width) the placeholder draws the plain page.
 */
export interface PageLayout {
  /** Height of the funnel's top row, in px. */
  heroTop: number;
  /** Height of everything between the funnel and the list, in px; 0 with no notice. */
  notices: number;
  /** Height of the card pinned at the top of the rail, in px; 0 with none. */
  railTop: number;
}

const KEY = 'why-red.layout';
// Three stacked notices on a phone stay under this; anything bigger is a bad value, not a layout.
const MAX_PX = 600;

const px = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_PX, Math.max(0, Math.round(v * 10) / 10)) : 0);

/** The remembered shape, or null when there is none for this window width. */
export function readLayout(width: number): PageLayout | null {
  try {
    const raw = globalThis.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { width?: unknown; heroTop?: unknown; notices?: unknown; railTop?: unknown };
    return v.width === width ? { heroTop: px(v.heroTop), notices: px(v.notices), railTop: px(v.railTop) } : null;
  } catch {
    return null; // Storage is blocked or holds something else: draw the plain page.
  }
}

export function writeLayout(width: number, layout: PageLayout): void {
  try {
    const { heroTop, notices, railTop } = layout;
    globalThis.localStorage.setItem(KEY, JSON.stringify({ width, heroTop: px(heroTop), notices: px(notices), railTop: px(railTop) }));
  } catch {
    // Storage is blocked (a private window): the next visit draws the plain page.
  }
}

/**
 * Measures the loaded page. Main column: the funnel first, the list last, notices between them; a page with no funnel
 * (the empty page) measures as plain. `pinned` is the card above the log box in the rail, or null with none.
 */
export function measureLayout(main: HTMLElement, pinned: Element | null): PageLayout {
  const railTop = pinned ? pinned.getBoundingClientRect().height : 0;
  const kids = [...main.children];
  const hero = kids[0];
  const list = kids[kids.length - 1];
  const top = hero?.firstElementChild;
  if (!hero || !list || !top || !hero.classList.contains('sc-hero')) return { heroTop: 0, notices: 0, railTop };
  const gap = parseFloat(getComputedStyle(main).rowGap) || 0;
  const between = list.getBoundingClientRect().top - hero.getBoundingClientRect().bottom;
  return { heroTop: top.getBoundingClientRect().height, notices: kids.length > 2 ? Math.max(0, between - 2 * gap) : 0, railTop };
}
