// @vitest-environment happy-dom
import './test-support';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatResetTime } from '../../../src/kit/ui/format';
import type { SetupView } from '../../../src/resolverContracts';
import { App } from './App';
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
  resetMock();
  vi.restoreAllMocks();
});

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
    expect((await screen.findByTestId('kit-job-progress')).textContent).toMatch(/Loading sample week|Getting started/);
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
  });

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
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    await waitFor(() => expect(screen.getByTestId('secret-value').textContent).toContain('sc_mock_'));
    fireEvent.click(screen.getByRole('button', { name: 'Hide secret' }));
    expect(screen.getByTestId('secret-value').textContent).toBe('•'.repeat(12));
  });

  it('lists the four sample-data actions for an admin and asks before removing', () => {
    render(<SetupPanel setup={{ ...base, isAdmin: true }} overview={overview} onChanged={() => undefined} />);
    for (const name of ['Load sample week', 'Load hold-out week', 'Send one more failure', 'Remove sample data']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false);
    }
    expect(screen.queryByText(ADMIN_ONLY_TIP)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove sample data' }));
    expect(screen.getByRole('alertdialog').textContent).toContain('Remove all sample data');
  });

  it('disables the four sample-data actions for a non-admin and says why', () => {
    render(<SetupPanel setup={base} overview={overview} onChanged={() => undefined} />);
    for (const name of ['Load sample week', 'Load hold-out week', 'Send one more failure', 'Remove sample data']) {
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getAllByLabelText(ADMIN_ONLY_TIP)).toHaveLength(4);
    expect(screen.getByText(ADMIN_ONLY_TIP)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove sample data' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
