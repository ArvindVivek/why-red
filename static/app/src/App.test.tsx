// @vitest-environment happy-dom
import './test-support';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatResetTime } from '../../../src/kit/ui/format';
import type { SetupView } from '../../../src/resolverContracts';
import { App } from './App';
import { KIND_COPY } from '../../../src/kindCopy';
import { LIST_SUB, LIST_TITLE } from './components/CauseList';
import { CONNECT_STEPS, CONNECT_TITLE } from './components/ConnectCard';
import { sourceNote } from './components/CountStrip';
import { SIMULATED_NOTE } from './components/OutageBanner';
import { MAX_CARDS, measureLayout, readLayout, readSeen, writeLayout } from './layoutMemory';
import { jiraLine, sampleSummary, SetupPanel } from './components/SetupPanel';
import { ADMIN_ONLY_TIP } from './components/SampleData';
import { mockInvoke, resetMock, setMockJobMs, setMockLatency } from './mock/overview';
import { PAGE_CSS } from './theme';
import type { Overview } from '../../../src/resolverContracts';

// '@kit/ui' is the vendored kit UI (alias in the root vitest.config.ts); its '@forge/bridge' calls reach the mock
// backend through static/app/src/kitBridge.ts.

beforeEach(() => {
  setMockLatency(0);
  setMockJobMs(30);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  resetMock();
  vi.restoreAllMocks();
});

/** Setup rows start closed; open one the way a person would before using what is inside it. */
const openRow = (name: string, inside: HTMLElement = document.body): void => {
  fireEvent.click(within(inside).getByRole('button', { name }));
};

describe('App', () => {
  it('shows the skeleton in the final layout first, then the page, never both', async () => {
    resetMock('ready');
    render(<App />);
    expect(screen.getByTestId('page-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('count-strip')).toBeNull();
    await screen.findByTestId('count-strip');
    expect(screen.queryByTestId('page-skeleton')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 }).filter((h) => h.className === 'sc-cause-title')).toHaveLength(6);
    expect(screen.getByTestId('outage-banner').textContent).toContain('Simulated for the demo.');
    expect(screen.getByTestId('proof-strip').textContent).toContain('Sample week (rules tuned on it): Found 6 of 6 real causes, 0 wrong groupings.');
    expect(document.title).toBe('Why Red');
  });

  it('leaves the app name to Jira\'s header and names the page region instead', async () => {
    resetMock('ready');
    render(<App />);
    await screen.findByTestId('count-strip');
    expect(screen.queryByText('Why Red', { selector: 'h1, h2' })).toBeNull();
    expect(screen.getByRole('main', { name: 'Why Red' })).toBeTruthy();
  });

  it('shows the empty state with both buttons and no numbers when there are no builds', async () => {
    resetMock('empty');
    render(<App />);
    const empty = await screen.findByTestId('kit-empty-state');
    expect(empty.textContent).toContain('No builds yet');
    expect(empty.textContent).toContain('Add one step to your CI, or load the sample week.');
    expect(within(empty).getByRole('button', { name: 'Load sample week' })).toBeTruthy();
    expect(within(empty).getByRole('button', { name: 'Add to your CI' })).toBeTruthy();
    expect(screen.queryByTestId('count-strip')).toBeNull();
  });

  it('loads the sample week from the empty state with a progress line, then shows the causes', async () => {
    resetMock('empty');
    render(<App />);
    const empty = await screen.findByTestId('kit-empty-state');
    fireEvent.click(within(empty).getByRole('button', { name: 'Load sample week' }));
    // The kit's progress line is empty until its first poll answers, so wait for the words, not just the panel.
    await screen.findByTestId('kit-job-progress');
    await waitFor(() => expect(screen.getByTestId('kit-job-progress').textContent).toMatch(/Loading sample week|Getting started/));
    await screen.findByTestId('count-strip', undefined, { timeout: 6000 });
    expect(screen.queryByTestId('kit-empty-state')).toBeNull();
  }, 10_000);

  it('shows a themed error with a retry, never the raw error', async () => {
    resetMock('error');
    render(<App />);
    const err = await screen.findByTestId('kit-error-state');
    expect(err.textContent).toContain('Could not load causes. Try again.');
    expect(document.body.textContent).not.toContain('mock: overview failed');
    expect(console.error).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('count-strip');
  });

  it('pins the Connect card at the top of the rail when not connected', async () => {
    resetMock('unconnected');
    render(<App />);
    await screen.findByTestId('count-strip');
    const rail = screen.getByRole('complementary', { name: 'Tools' });
    expect(rail.firstElementChild?.getAttribute('data-testid')).toBe('connect-card');
    // The Connect card says it once; the cards carry no per-card search state until connected.
    expect(screen.queryByText('Waiting for Connect')).toBeNull();
    expect(document.querySelectorAll('.sc-meta-search')).toHaveLength(0);
  });

  it('shows the AI limit notice when the daily limit is used up, and keeps the rest', async () => {
    resetMock('cap');
    render(<App />);
    await screen.findByTestId('count-strip');
    expect(screen.getByTestId('kit-sample-limit').textContent).toBe("This sample has used today's AI limit. Everything else still works. The limit resets every day.");
    // One notice only: Setup keeps the kit's plain usage line (atLimit="line"), not a second copy of the notice.
    openRow('AI titles and merging');
    const line = await screen.findByTestId('kit-limits-line');
    expect(line.textContent).toMatch(/^AI used today: 100% of today's limit\./);
    expect(screen.getAllByTestId('kit-sample-limit')).toHaveLength(1);
  });

  it('leads with the funnel: notices sit under it, so it is where the skeleton drew it', async () => {
    resetMock('ready');
    render(<App />);
    const strip = await screen.findByTestId('count-strip');
    const main = strip.parentElement as HTMLElement;
    // The job slot is display: contents and empty with no job running, so it draws no box and the funnel still leads.
    const slot = main.firstElementChild as HTMLElement;
    expect(slot.className).toBe('sc-job-slot');
    expect(slot.childElementCount).toBe(0);
    expect(slot.nextElementSibling).toBe(strip);
    expect(Array.from(main.children).slice(1).map((c) => c.getAttribute('data-testid'))).toEqual(['count-strip', 'outage-banner', 'collapse-slot']);
    expect(screen.getByTestId('source-note').textContent).toBe('Sample week: real failure logs from eight sample repos, replayed as one week.');
  });

  it('draws the shape this browser saw last time, so a return visit does not jump', async () => {
    resetMock('ready');
    setMockLatency(40);
    writeLayout(window.innerWidth, { heroTop: 52, note: true, notices: 64, railTop: 320, cards: [[24, 40, 16, 40, 72], [24, 20, 0, 20, 24]] });
    render(<App />);
    const skeleton = screen.getByTestId('page-skeleton');
    expect(screen.getByTestId('notice-skeleton').style.height).toBe('64px');
    // As many cards as last time, each part as tall as it was; a card with no meaning line has none here either.
    const cards = Array.from(skeleton.querySelectorAll<HTMLElement>('li.sc-cause'));
    expect(cards.map((c) => Array.from(c.children).map((p) => (p as HTMLElement).style.height))).toEqual([
      ['24px', '40px', '16px', '40px', '72px'], ['24px', '20px', '20px', '24px'],
    ]);
    // The slot of the card pinned above the log box, so the log box does not move under someone typing in it.
    const rail = screen.getByRole('complementary', { name: 'Tools' });
    expect(Array.from(rail.children).map((c) => c.getAttribute('data-testid'))).toEqual(['pinned-skeleton', 'paste-box', 'proof-skeleton', 'setup-skeleton']);
    expect(screen.getByTestId('pinned-skeleton').style.height).toBe('320px');
    expect(skeleton.querySelector<HTMLElement>('.sc-hero-top')?.style.minHeight).toBe('52px');
    // The placeholder sets the words it knows before the data, so they wrap where the real lines will.
    expect(skeleton.textContent).toContain(LIST_TITLE);
    expect(skeleton.textContent).toContain(LIST_SUB);
    await screen.findByTestId('count-strip');
    expect(screen.queryByTestId('notice-skeleton')).toBeNull();
    expect(screen.queryByTestId('pinned-skeleton')).toBeNull();
  });

  it('draws the sample week on a first visit: its note and its notice hold their place in words, so the list does not move', () => {
    resetMock('ready');
    expect(readLayout(window.innerWidth)).toBeNull();
    expect(readSeen()).toBeNull();
    render(<App />);
    const skeleton = screen.getByTestId('page-skeleton');
    // The slot is the banner's own box around the notice's words, so it is as tall as the notice at any width.
    const slot = screen.getByTestId('notice-skeleton');
    expect(slot.className).toBe('sc-banner sc-skel-block');
    expect(slot.style.height).toBe('');
    expect(slot.textContent).toContain('Outside service down: ');
    expect(slot.textContent).toContain(SIMULATED_NOTE);
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton.querySelector('.sc-hero-top')?.textContent).toContain(sourceNote('weekA', true));
    // The sample week's six cards in stand-in words: the evidence line and the three-part foot wrap the way a real
    // card's do. The first four are each a new kind and spell it out; the last two repeat a kind and do not.
    const cards = Array.from(skeleton.querySelectorAll<HTMLElement>('li.sc-cause'));
    expect(cards).toHaveLength(6);
    const PARTS = ['sc-cause-head', 'sc-cause-title', 'sc-sub', 'sc-p', 'sc-cause-foot'];
    cards.forEach((c, i) => {
      expect(Array.from(c.children).map((p) => PARTS.find((cls) => p.classList.contains(cls)))).toEqual(
        i < 4 ? PARTS : ['sc-cause-head', 'sc-cause-title', 'sc-p', 'sc-cause-foot'],
      );
      // A bar set in words is drawn as one stripe per row of text.
      expect(c.querySelector('.sc-p')?.classList.contains('sc-skel-lines')).toBe(true);
      expect(c.querySelector('.sc-p')?.textContent?.length).toBeGreaterThan(60);
      expect(Array.from(c.querySelectorAll('.sc-meta > .sc-skel')).map((b) => b.textContent)).toEqual(['38 failures · 5 repos · 3 days']);
    });
    expect(cards.slice(0, 4).map((c) => c.children[2]?.textContent)).toEqual(
      (['recurring_flaky', 'environment_change', 'outside_outage', 'code_regression'] as const).map((k) => KIND_COPY[k].meaning),
    );
    // A new install is not connected yet: the Connect card's slot is drawn in its own words above the log box.
    const pinned = screen.getByTestId('pinned-skeleton');
    expect(pinned.className).toBe('sc-card');
    expect(pinned.textContent).toContain(CONNECT_TITLE);
    expect(pinned.textContent).toContain(CONNECT_STEPS);
    expect(pinned.getAttribute('aria-hidden')).toBe('true');
    const rail = screen.getByRole('complementary', { name: 'Tools' });
    expect(Array.from(rail.children).map((c) => c.getAttribute('data-testid'))).toEqual(['pinned-skeleton', 'paste-box', 'proof-skeleton', 'setup-skeleton']);
    // Not connected, so Setup has no "Search in Rovo" row: four rows, as the loaded panel will.
    expect(screen.getByTestId('setup-skeleton').querySelectorAll('.sc-part')).toHaveLength(4);
  });

  it('at a window width it has not seen, draws what the last page held, in words', () => {
    resetMock('ready');
    // The last page, at another width: no note, no notice, and a card pinned above the log box.
    writeLayout(window.innerWidth + 200, { heroTop: 16, note: false, notices: 0, railTop: 230, cards: [[24, 20, 16, 20, 24]] });
    expect(readLayout(window.innerWidth)).toBeNull();
    expect(readSeen()).toEqual({ notice: false, note: false, railTop: 230 });
    render(<App />);
    const skeleton = screen.getByTestId('page-skeleton');
    expect(screen.queryByTestId('notice-skeleton')).toBeNull();
    expect(skeleton.querySelector('.sc-hero-top')?.children).toHaveLength(1);
    // Heights from another width do not fit this one: the cards are back to stand-in words.
    expect(skeleton.querySelectorAll('li.sc-cause')).toHaveLength(6);
    expect(skeleton.querySelector<HTMLElement>('li.sc-cause .sc-p')?.style.height).toBe('');
    // The rail is one width on every wide screen, so the pinned card's height still fits.
    expect(screen.getByTestId('pinned-skeleton').style.height).toBe('230px');
    cleanup();
    writeLayout(window.innerWidth + 200, { heroTop: 52, note: true, notices: 64, railTop: 0, cards: [] });
    expect(readSeen()).toEqual({ notice: true, note: true, railTop: 0 });
    render(<App />);
    expect(screen.getByTestId('notice-skeleton').style.height).toBe('');
    expect(screen.getByTestId('page-skeleton').querySelector('.sc-hero-top')?.children).toHaveLength(2);
    expect(screen.queryByTestId('pinned-skeleton')).toBeNull();
  });

  it('reads a remembered shape safely: bad values are clamped or dropped, and unreadable storage is nothing remembered', () => {
    localStorage.setItem('why-red.layout', 'not json');
    expect(readLayout(window.innerWidth)).toBeNull();
    expect(readSeen()).toBeNull();
    localStorage.setItem('why-red.layout', 'null');
    expect(readSeen()).toBeNull();
    writeLayout(1280, { heroTop: -4, note: false, notices: 99999, railTop: Number.NaN, cards: [] });
    expect(readLayout(1280)).toEqual({ heroTop: 0, note: false, notices: 600, railTop: 0, cards: [] });
    // A page written by an older version has no note and no cards: it reads as a page without them.
    localStorage.setItem('why-red.layout', JSON.stringify({ width: 1280, heroTop: 52, notices: 64, railTop: 320 }));
    expect(readLayout(1280)).toEqual({ heroTop: 52, note: false, notices: 64, railTop: 320, cards: [] });
    // Cards: at most the first eight, each with all five parts, each part a sane number.
    const cards = Array.from({ length: MAX_CARDS + 3 }, () => [24, 20, 16, 40, 72]);
    localStorage.setItem('why-red.layout', JSON.stringify({ width: 390, heroTop: 52, note: true, notices: 124, railTop: 0, cards: [[24, 20], 'x', [24, -5, 16, 99999, '72'], ...cards] }));
    const read = readLayout(390);
    expect(read?.cards).toHaveLength(MAX_CARDS);
    expect(read?.cards[0]).toEqual([24, 0, 16, 600, 0]);
    expect(read?.cards[1]).toEqual([24, 20, 16, 40, 72]);
  });

  it('measures the loaded page for the next visit: the top row, the notices, the pinned card and each card part', () => {
    const box = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) });
    const el = (cls: string, top: number, height: number, kids: HTMLElement[] = []): HTMLElement => {
      const node = document.createElement(cls.startsWith('li.') ? 'li' : 'div');
      node.className = cls.replace('li.', '');
      node.getBoundingClientRect = () => box(top, height);
      node.append(...kids);
      return node;
    };
    const card = (top: number, withMeaning: boolean): HTMLElement => el('li.sc-card sc-cause', top, 238, [
      el('sc-cause-head', 0, 24), el('sc-cause-title', 0, 40), ...(withMeaning ? [el('sc-sub', 0, 16)] : []), el('sc-p', 0, 40), el('sc-cause-foot', 0, 72),
      // An open card's grouping panel: its lines are not parts of the card's own shape.
      el('', 0, 90, [el('sc-p', 0, 20), el('sc-sub', 0, 16)]),
    ]);
    const hero = el('sc-card sc-hero', 0, 200, [el('sc-hero-top', 0, 52, [el('sc-eyebrow', 0, 16), el('sc-sub', 0, 32)])]);
    const main = el('sc-main', 0, 900, [hero, el('sc-banner', 216, 124), el('', 356, 600, [card(430, true), card(680, false)])]);
    main.style.rowGap = '16px';
    document.body.append(main);
    try {
      expect(measureLayout(main, el('sc-card', 0, 230))).toEqual({
        heroTop: 52, note: true, notices: 124, railTop: 230, cards: [[24, 40, 16, 40, 72], [24, 40, 0, 40, 72]],
      });
      // The empty page has no funnel: nothing to hold a place for.
      const empty = el('sc-main', 0, 400, [el('sc-card', 0, 222), el('sc-card', 238, 206)]);
      expect(measureLayout(empty, null)).toEqual({ heroTop: 0, note: false, notices: 0, railTop: 0, cards: [] });
    } finally {
      main.remove();
    }
  });

  it('keeps the log box usable while the page loads, and keeps what was typed into it', async () => {
    resetMock('ready');
    setMockLatency(40);
    render(<App />);
    expect(screen.getByTestId('page-skeleton')).toBeTruthy();
    const box = screen.getByLabelText('Failed build log') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'sh: 1: tsc: command not found' } });
    await screen.findByTestId('count-strip');
    expect(screen.getByLabelText('Failed build log')).toBe(box);
    expect(box.value).toBe('sh: 1: tsc: command not found');
  });

  it('gives the log box the theme at once: it is on screen before the theme lands, so its colors must not fade', () => {
    render(<App />);
    expect(screen.getByLabelText('Failed build log').closest('.sc-paste')).toBe(screen.getByTestId('paste-box'));
    expect(PAGE_CSS).toContain('.sc-paste textarea { transition: none; }');
  });

  it('keeps Setup closed under the proof when there are builds, one line per row', async () => {
    resetMock('ready');
    render(<App />);
    await screen.findByTestId('count-strip');
    const rail = screen.getByRole('complementary', { name: 'Tools' });
    expect(Array.from(rail.children).map((c) => c.getAttribute('data-testid'))).toEqual(['paste-box', 'proof-strip', 'setup-panel']);
    const setup = screen.getByTestId('setup-panel');
    const rows = within(setup).getAllByRole('button', { expanded: false });
    expect(rows.map((r) => r.querySelector('.sc-part-title')?.textContent)).toEqual([
      'Add to your CI', 'Search in Rovo', 'AI titles and merging', 'Jira project and issue type', 'Sample data',
    ]);
    expect(rows.map((r) => r.querySelector('.sc-part-sum')?.textContent)).toEqual([
      'No builds from your CI yet', 'On', 'On', 'SHOP · Bug', 'Loaded',
    ]);
    expect(within(setup).queryByRole('button', { name: 'Copy snippet' })).toBeNull();
    openRow('Add to your CI', setup);
    expect(within(setup).getByRole('button', { name: 'Copy snippet' })).toBeTruthy();
    expect(within(setup).getByRole('button', { name: 'Add to your CI' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('teaches on a site with no builds: what will show, then the CI step, and the empty state button lands on it', async () => {
    resetMock('empty');
    render(<App />);
    const empty = await screen.findByTestId('kit-empty-state');
    const main = empty.closest<HTMLElement>('.sc-main');
    const names = Array.from(main?.children ?? []).map((c) => c.getAttribute('data-testid') ?? c.firstElementChild?.getAttribute('data-testid'));
    expect(names).toEqual(['kit-empty-state', 'getting-started', 'ci-card']);
    expect(screen.getByTestId('getting-started').textContent).toContain('One Jira issue per cause');
    const card = screen.getByTestId('ci-card');
    expect(within(card).getByRole('button', { name: 'Copy snippet' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Send a test post' })).toBeTruthy();
    // Setup does not repeat the step while the page shows it.
    expect(within(screen.getByTestId('setup-panel')).queryByRole('button', { name: 'Add to your CI' })).toBeNull();
    fireEvent.click(within(empty).getByRole('button', { name: 'Add to your CI' }));
    expect(document.activeElement).toBe(within(card).getByRole('heading', { name: 'Add to your CI' }));
  });

  it('locks the sample buttons in Setup while the empty state loads the week', async () => {
    resetMock('empty');
    setMockJobMs(200);
    render(<App />);
    const empty = await screen.findByTestId('kit-empty-state');
    const setup = screen.getByTestId('setup-panel');
    openRow('Sample data', setup);
    const holdOut = within(setup).getByRole('button', { name: 'Load hold-out week' }) as HTMLButtonElement;
    expect(holdOut.disabled).toBe(false);
    fireEvent.click(within(empty).getByRole('button', { name: 'Load sample week' }));
    await screen.findByTestId('kit-job-progress');
    expect(holdOut.disabled).toBe(true);
    expect((within(setup).getByRole('button', { name: 'Load sample week' }) as HTMLButtonElement).disabled).toBe(true);
    // The progress takes the place of the empty state's own buttons.
    expect(within(empty).queryByRole('button', { name: 'Load sample week' })).toBeNull();
    await screen.findByTestId('count-strip', undefined, { timeout: 6000 });
    await waitFor(() => expect((within(screen.getByTestId('setup-panel')).getByRole('button', { name: 'Load hold-out week' }) as HTMLButtonElement).disabled).toBe(false));
    // With builds on the page, the CI step moves out of the main column and into Setup, as a closed row.
    expect(screen.queryByTestId('ci-card')).toBeNull();
    expect(within(screen.getByTestId('setup-panel')).getByRole('button', { name: 'Add to your CI' }).getAttribute('aria-expanded')).toBe('false');
  }, 10_000);

  it('checks a pasted log through the resolver and shows the matched cause', async () => {
    resetMock('ready');
    render(<App />);
    await screen.findByTestId('count-strip');
    fireEvent.change(screen.getByLabelText('Failed build log'), { target: { value: 'sh: 1: tsc: command not found' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const result = await screen.findByTestId('check-result');
    expect(result.textContent).toContain('Matches: tsc: command not found in 5 repos');
  });

  it('adds one more failure and updates the red build count', async () => {
    resetMock('ready');
    render(<App />);
    await screen.findByTestId('count-strip');
    openRow('Sample data');
    fireEvent.click(screen.getByRole('button', { name: 'Send one more failure' }));
    await waitFor(() => expect(screen.getByTestId('count-strip').textContent).toContain('136 red builds'));
  });
});

describe('SetupPanel', () => {
  const base: SetupView = { isAdmin: false, webtriggerUrl: '', secretMasked: '', hasSecret: true, projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'ai' };
  let overview: Overview;
  beforeEach(async () => { overview = (await mockInvoke('getOverview', {})) as Overview; });

  it('names the sample project in the Jira row while the site project is not set', () => {
    expect(jiraLine({ projectKey: 'OPS', issueType: 'Bug' }, true)).toBe('OPS · Bug');
    expect(jiraLine({ projectKey: '', issueType: '' }, false)).toBe('Not set yet');
    render(<SetupPanel setup={{ ...base, projectKey: null, issueTypeName: null }} overview={{ ...overview, hasSampleData: true }} onChanged={() => undefined} />);
    expect(screen.getByText('Sample issues go to SHOP. Yours: not set yet')).toBeTruthy();
  });

  it('hides the address and secret from a non-admin and locks the settings', () => {
    render(<SetupPanel setup={base} overview={overview} onChanged={() => undefined} />);
    expect(screen.getByText(/Only a Jira admin can see the address and secret/)).toBeTruthy();
    expect(screen.queryByText('Secret')).toBeNull();
    expect(screen.queryByTestId('secret-value')).toBeNull();
    expect(screen.getByTestId('secret-status').textContent).toBe('Secret: Set');
    openRow('AI titles and merging');
    expect((screen.getByRole('button', { name: 'Rules only' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Project key') as HTMLInputElement).disabled).toBe(true);
  });

  it("shows the kit's AI limits line from the mock backend, through the mock-mode bridge", async () => {
    render(<SetupPanel setup={base} overview={overview} onChanged={() => undefined} />);
    const line = await screen.findByTestId('kit-limits-line');
    // 12,400 of 150,000 is 8%; the reset time is the mock's UTC midnight in the viewer's own time zone.
    expect(line.textContent).toBe(`AI used today: 8% of today's limit. Resets at ${formatResetTime('2026-12-06T00:00:00.000Z')}.`);
  });

  it('keeps the secret masked until Show secret is pressed', async () => {
    render(<SetupPanel setup={{ ...base, isAdmin: true, webtriggerUrl: 'https://x.example/h', secretMasked: '•'.repeat(12) }} overview={overview} onChanged={() => undefined} />);
    expect(screen.getByTestId('secret-value').textContent).toBe('•'.repeat(12));
    openRow('Add to your CI');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    await waitFor(() => expect(screen.getByTestId('secret-value').textContent).toContain('sc_mock_'));
    fireEvent.click(screen.getByRole('button', { name: 'Hide secret' }));
    expect(screen.getByTestId('secret-value').textContent).toBe('•'.repeat(12));
  });

  it('shows the CI snippet whole, indents and line breaks kept, and copies exactly what it shows', async () => {
    const writeText = vi.fn(async (_text: string): Promise<void> => undefined);
    const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={overview} onChanged={() => undefined} />);
      openRow('Add to your CI');
      const shown = screen.getByTestId('ci-snippet').textContent ?? '';
      // Twelve lines, each one whole: nothing is cut at the right edge or left behind a sideways scroll.
      expect(shown.split('\n')).toHaveLength(12);
      expect(shown.startsWith('- name: Report build result\n  if: always()\n')).toBe(true);
      expect(shown).toContain('\n    WHY_RED_SHA: ${{ github.event.pull_request.head.sha || github.sha }}\n');
      expect(shown.endsWith('\n  run: bash ci/why-red-post.sh')).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Copy snippet' }));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(shown));
    } finally {
      if (before) Object.defineProperty(navigator, 'clipboard', before);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('lists the four sample-data actions for an admin and asks before removing', () => {
    render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={overview} onChanged={() => undefined} />);
    openRow('Sample data');
    for (const name of ['Load sample week', 'Load hold-out week', 'Send one more failure', 'Remove sample data']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false);
    }
    expect(screen.queryByText(ADMIN_ONLY_TIP)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove sample data' }));
    expect(screen.getByRole('alertdialog').textContent).toContain('Remove all sample data');
  });

  it('picks a running Remove back up after a reload: the row opens, shows its progress and locks the buttons', async () => {
    setMockJobMs(60_000);
    await mockInvoke('removeSample', {});
    const running = vi.fn();
    render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={overview} onChanged={() => undefined} resumeSample onSampleRunning={running} />);
    expect(await screen.findByText(/Removing sample data/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sample data' }).getAttribute('aria-expanded')).toBe('true');
    expect((screen.getByRole('button', { name: 'Load sample week' }) as HTMLButtonElement).disabled).toBe(true);
    expect(running).toHaveBeenLastCalledWith(true);
  });

  it('with a top slot, a resumed Remove shows its titled progress at the top and the row never says "Loaded"', async () => {
    setMockJobMs(60_000);
    await mockInvoke('removeSample', {});
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    try {
      render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={{ ...overview, hasSampleData: true }}
        onChanged={() => undefined} resumeSample progressSlot={slot} />);
      await waitFor(() => expect(slot.querySelector('[data-testid="sample-job-bar"]')).not.toBeNull());
      const bar = slot.querySelector('[data-testid="sample-job-bar"]') as HTMLElement;
      expect(bar.querySelector('h2')?.textContent).toBe('Removing sample data');
      // One slim strip: the title and the kit's progress, no card and no second line of copy.
      expect(bar.classList.contains('sc-card')).toBe(false);
      expect(bar.querySelectorAll('[data-testid="kit-job-progress"]')).toHaveLength(1);
      expect(bar.querySelector('p')).toBeNull();
      const row = screen.getByRole('button', { name: 'Sample data' });
      // The row hears of the job in an effect after the bar's render.
      await waitFor(() => expect(row.textContent).toContain('Removing…'));
      expect(row.textContent).not.toContain('Loaded');
      // The progress is in the slot, so the rail row stays as the person left it and only points there.
      expect(row.getAttribute('aria-expanded')).toBe('false');
      expect(screen.getByText(/Its progress shows at the top of the page/)).toBeTruthy();
    } finally {
      slot.remove();
    }
  });

  it('names the Sample data row by the running job first, then by what is stored', () => {
    expect(sampleSummary('load', true)).toBe('Loading…');
    expect(sampleSummary('remove', true)).toBe('Removing…');
    expect(sampleSummary(null, true)).toBe('Loaded');
    expect(sampleSummary(null, false)).toBe('Not loaded');
  });

  it('a set that does not resume leaves a running job to the other set', async () => {
    setMockJobMs(60_000);
    await mockInvoke('removeSample', {});
    render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={overview} onChanged={() => undefined} />);
    openRow('Sample data');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Removing sample data/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Load sample week' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('disables the four sample-data actions for a non-admin and says why', () => {
    render(<SetupPanel setup={base} overview={overview} onChanged={() => undefined} />);
    openRow('Sample data');
    for (const name of ['Load sample week', 'Load hold-out week', 'Send one more failure', 'Remove sample data']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getAllByLabelText(ADMIN_ONLY_TIP)).toHaveLength(4);
    expect(screen.getByText(ADMIN_ONLY_TIP)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove sample data' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
