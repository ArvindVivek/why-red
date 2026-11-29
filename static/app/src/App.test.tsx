// @vitest-environment happy-dom
import './test-support';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatResetTime } from '../../../src/kit/ui/format';
import type { SetupView } from '../../../src/resolverContracts';
import { App } from './App';
import { LIST_SUB, LIST_TITLE } from './components/CauseList';
import { readLayout, writeLayout } from './layoutMemory';
import { SetupPanel } from './components/SetupPanel';
import { ADMIN_ONLY_TIP } from './components/SampleData';
import { mockInvoke, resetMock, setMockJobMs, setMockLatency } from './mock/overview';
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
    expect(screen.getByTestId('proof-strip').textContent).toContain('Tuning week (A): precision 1.00, recall 1.00, 6 of 6 causes.');
    expect(document.title).toBe('Why Red');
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
    expect(screen.getAllByText('Waiting for Connect').length).toBe(6);
  });

  it('shows the AI limit notice when the daily limit is used up, and keeps the rest', async () => {
    resetMock('cap');
    render(<App />);
    await screen.findByTestId('count-strip');
    expect(screen.getByTestId('kit-sample-limit').textContent).toBe("This sample has used today's AI limit. Everything else still works. The limit resets every day.");
    // One notice only: Setup says it in a line of its own and does not mount the kit's second copy.
    openRow('AI titles and merging');
    expect(screen.getByText("Today's AI limit is used up. The limit resets every day.")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getAllByTestId('kit-sample-limit')).toHaveLength(1);
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
  });

  it('leads with the funnel: notices sit under it, so it is where the skeleton drew it', async () => {
    resetMock('ready');
    render(<App />);
    const strip = await screen.findByTestId('count-strip');
    const main = strip.parentElement as HTMLElement;
    expect(main.firstElementChild).toBe(strip);
    expect(Array.from(main.children).map((c) => c.getAttribute('data-testid'))).toEqual(['count-strip', 'outage-banner', 'collapse-slot']);
    expect(screen.getByTestId('source-note').textContent).toBe('Sample week: real failure logs from eight sample repos, replayed as one week.');
  });

  it('draws the shape this browser saw last time, so a return visit does not jump', async () => {
    resetMock('ready');
    setMockLatency(40);
    writeLayout(window.innerWidth, { heroTop: 52, notices: 64, railTop: 320 });
    render(<App />);
    const skeleton = screen.getByTestId('page-skeleton');
    expect(screen.getByTestId('notice-skeleton').style.height).toBe('64px');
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

  it('draws the plain page when nothing usable is remembered for this window width', () => {
    resetMock('ready');
    writeLayout(window.innerWidth + 200, { heroTop: 52, notices: 64, railTop: 320 });
    expect(readLayout(window.innerWidth)).toBeNull();
    render(<App />);
    expect(screen.getByTestId('page-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('notice-skeleton')).toBeNull();
    expect(screen.queryByTestId('pinned-skeleton')).toBeNull();
    localStorage.setItem('why-red.layout', 'not json');
    expect(readLayout(window.innerWidth)).toBeNull();
    writeLayout(1280, { heroTop: -4, notices: 99999, railTop: Number.NaN });
    expect(readLayout(1280)).toEqual({ heroTop: 0, notices: 600, railTop: 0 });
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
