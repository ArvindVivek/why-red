/**
 * The shape of the last loaded page, kept in this browser so the next loading placeholder draws the same shape and
 * nothing moves when the data lands. These heights depend on data the placeholder cannot know: the notices between
 * the funnel and the list (an outage banner, a limit notice), the funnel's top row, where the sample-data note wraps
 * onto its own lines on a narrow screen, the Connect card pinned above the log box until an admin connects, and the
 * cause cards, whose titles and evidence wrap by their length.
 * Heights hold for one window width (readLayout). At another width the placeholder still knows what was on the page
 * (readSeen) and sets it in words, which wrap by themselves. With nothing remembered at all (a first visit, a private
 * window) it draws the sample week's shape (PageSkeleton.tsx).
 */

/** One cause card's parts, top to bottom, in px: the chip row, the title, the meaning line (0 with none), the evidence, the foot. */
export type CardParts = [head: number, title: number, meaning: number, evidence: number, foot: number];

export interface PageLayout {
  /** Height of the funnel's top row, in px. */
  heroTop: number;
  /** True when that row carried the sample-data note. */
  note: boolean;
  /** Height of everything between the funnel and the list, in px; 0 with no notice. */
  notices: number;
  /** Height of the card pinned at the top of the rail, in px; 0 with none. */
  railTop: number;
  /** The first cause cards, top first; empty when the page had none. */
  cards: CardParts[];
}

/** What was on the last loaded page, whatever the window width was. */
export interface PageSeen {
  /** A notice sat between the funnel and the list. */
  notice: boolean;
  /** The funnel's top row carried the sample-data note. */
  note: boolean;
  /** Height of the card pinned at the top of the rail, in px; 0 with none. The rail is one width on every wide screen. */
  railTop: number;
}

const KEY = 'why-red.layout';
// Three stacked notices on a phone stay under this; anything bigger is a bad value, not a layout.
const MAX_PX = 600;
// The first screens of the list; the placeholder never draws more cards than this.
export const MAX_CARDS = 8;
const PARTS = 5;

const px = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_PX, Math.max(0, Math.round(v * 10) / 10)) : 0);

const cardsOf = (v: unknown): CardParts[] => (Array.isArray(v) ? v : [])
  .flatMap((c) => (Array.isArray(c) && c.length === PARTS ? [c.map(px) as CardParts] : []))
  .slice(0, MAX_CARDS);

/** The stored page with every value made safe, or null when storage is blocked, empty or holds something else. */
function load(): (PageLayout & { width: unknown }) | null {
  try {
    const raw = globalThis.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Record<'width' | keyof PageLayout, unknown>> | null;
    if (!v || typeof v !== 'object') return null;
    return { width: v.width, heroTop: px(v.heroTop), note: v.note === true, notices: px(v.notices), railTop: px(v.railTop), cards: cardsOf(v.cards) };
  } catch {
    return null;
  }
}

/** The remembered shape, or null when there is none for this window width. */
export function readLayout(width: number): PageLayout | null {
  const v = load();
  if (!v || v.width !== width) return null;
  const { heroTop, note, notices, railTop, cards } = v;
  return { heroTop, note, notices, railTop, cards };
}

/** What the last loaded page held, at any window width; null when nothing is remembered. */
export function readSeen(): PageSeen | null {
  const v = load();
  return v ? { notice: v.notices > 0, note: v.note, railTop: v.railTop } : null;
}

export function writeLayout(width: number, layout: PageLayout): void {
  try {
    const { heroTop, note, notices, railTop, cards } = layout;
    globalThis.localStorage.setItem(KEY, JSON.stringify({
      width, heroTop: px(heroTop), note: note === true, notices: px(notices), railTop: px(railTop), cards: cardsOf(cards),
    }));
  } catch {
    // Storage is blocked (a private window): the next visit draws the first-visit shape.
  }
}

const height = (el: Element | null | undefined): number => (el ? el.getBoundingClientRect().height : 0);

/** A card's own parts by class; the grouping panel an open card adds below them is not one of them. */
function partsOf(card: Element): CardParts {
  const part = (cls: string): number => height([...card.children].find((c) => c.classList.contains(cls)));
  return [part('sc-cause-head'), part('sc-cause-title'), part('sc-sub'), part('sc-p'), part('sc-cause-foot')];
}

/**
 * Measures the loaded page. Main column: the funnel first, the list last, notices between them; a page with no funnel
 * (the empty page) measures as plain. `pinned` is the card above the log box in the rail, or null with none.
 */
export function measureLayout(main: HTMLElement, pinned: Element | null): PageLayout {
  const railTop = height(pinned);
  const kids = [...main.children];
  const hero = kids[0];
  const list = kids[kids.length - 1];
  const top = hero?.firstElementChild;
  if (!hero || !list || !top || !hero.classList.contains('sc-hero')) return { heroTop: 0, note: false, notices: 0, railTop, cards: [] };
  const gap = parseFloat(getComputedStyle(main).rowGap) || 0;
  const between = list.getBoundingClientRect().top - hero.getBoundingClientRect().bottom;
  return {
    heroTop: height(top),
    // The top row holds "This week", and the note when sample data is on the page.
    note: top.children.length > 1,
    notices: kids.length > 2 ? Math.max(0, between - 2 * gap) : 0,
    railTop,
    cards: [...list.querySelectorAll('li.sc-cause')].slice(0, MAX_CARDS).map(partsOf),
  };
}
