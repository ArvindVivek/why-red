// @vitest-environment happy-dom
import '../test-support';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FLAKY_TOOLTIP, KIND_COPY } from '../../../../src/kindCopy';
import type { CauseCard as CauseCardData, Overview } from '../../../../src/resolverContracts';
import { mockInvoke, resetMock, setMockLatency } from '../mock/overview';
import weekARules from '../../../../eval/results/weekA.rules.json';
import weekAClaude from '../../../../eval/results/weekA.claude.json';
import { CauseCard, InlineCode, countsLine } from './CauseCard';
import { CauseList } from './CauseList';
import { CollapseSlot } from './CollapseSlot';
import { ConnectCard } from './ConnectCard';
import { CountStrip, sourceNote } from './CountStrip';
import { COUNT_HELP, DISCLOSURE, ProofStrip, SCORE_HELP, exactScore, holdOutWait, proofLines, scoreHelp, wrongGroupings } from './ProofStrip';
import { OutageBanner } from './OutageBanner';

let overview: Overview;
beforeAll(async () => {
  setMockLatency(0);
  resetMock();
  overview = (await mockInvoke('getOverview', {})) as Overview;
});
afterEach(cleanup);

const card = (id: string): CauseCardData => {
  const c = overview.causes.find((x) => x.id === id);
  if (!c) throw new Error(`no mock cause ${id}`);
  return c;
};

describe('mock Week A overview (the data the page is built against)', () => {
  it('matches the sample week: 6 causes, 135 red builds, 5 issues, 1 banner, 39 per test', () => {
    expect(overview.counts).toEqual({ redBuilds: 135, causes: 6, issues: 5, banners: 1, perTest: 39 });
    expect(overview.causes).toHaveLength(6);
    expect(overview.causes.reduce((n, c) => n + c.runTileIds.length, 0)).toBe(135);
    expect(overview.banner?.simulated).toBe(true);
    expect(card('cause-tsc').jira).toMatchObject({ key: 'SHOP-201' });
  });

  it('is ranked by failures times repos, biggest first, and fills kind copy from KIND_COPY', () => {
    const scores = overview.causes.map((c) => c.failureCount * c.repoCount);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(card('cause-tsc').kindLabel).toBe(KIND_COPY.environment_change.label);
    expect(overview.evals.weekB).toBeNull();
  });

  it('takes every count and score from the committed Week A eval, never its own numbers', () => {
    const m = weekARules.metrics;
    expect(overview.counts).toMatchObject({ redBuilds: m.redBuilds, issues: m.issues, banners: m.banners, perTest: m.perTest });
    expect(overview.evals.weekA).toMatchObject({
      precision: m.precision, recall: m.recall, causesFound: m.causesFound, causesTotal: m.causesTotal,
      wrongNotYours: m.wrongNotYours, rulesHash: weekARules.rulesHash, onSite: false,
    });
    expect(overview.evals.weekA?.perCause.map((r) => r.failures)).toEqual(weekARules.perCause.map((r) => r.failures));
    expect([...overview.causes].map((c) => c.failureCount).sort((a, b) => a - b))
      .toEqual(weekARules.perCause.map((r) => r.failures).sort((a, b) => a - b));
    expect(overview.ai).toEqual({ mode: 'ai', calls: weekAClaude.metrics.aiCalls, costUsd: weekAClaude.metrics.aiCostUsd });
  });
});

describe('CountStrip', () => {
  it('reads as one sentence with the per-test baseline', () => {
    render(<CountStrip counts={overview.counts} />);
    const text = screen.getByTestId('count-strip').textContent ?? '';
    expect(text).toContain('This week:');
    expect(text).toContain('135 red builds');
    expect(text).toContain('6 causes');
    expect(text).toContain('5 Jira issues+ plus 1 banner');
    expect(screen.getByRole('button', { name: 'What is a banner?' })).toBeTruthy();
    expect(text).toContain('A tool that files one issue per test');
    expect(text).toContain('would file 39.');
    expect(screen.getByRole('button', { name: 'What counts as a test?' })).toBeTruthy();
  });

  it('uses singular words for one', () => {
    render(<CountStrip counts={{ redBuilds: 1, causes: 1, issues: 1, banners: 1, perTest: 1 }} />);
    const text = screen.getByTestId('count-strip').textContent ?? '';
    expect(text).toContain('1 red build');
    expect(text).not.toContain('1 red builds');
    expect(text).toContain('1 cause');
    expect(text).toContain('1 Jira issue+ plus 1 banner');
  });

  it("says where sample numbers come from, in design 7's words, and nothing for a site's own builds", () => {
    expect(sourceNote('none', false)).toBeNull();
    expect(sourceNote('live', false)).toBeNull();
    expect(sourceNote('live', true)).toBe('Includes sample data.');
    expect(sourceNote('weekA', true)).toBe('Sample week: real failure logs from eight sample repos, replayed as one week.');
    expect(sourceNote('weekB', true)).toBe('Hold-out week: a second set of real failure logs, with causes the rules had never seen.');
    render(<CountStrip counts={overview.counts} />);
    expect(screen.queryByTestId('source-note')).toBeNull();
    cleanup();
    render(<CountStrip counts={overview.counts} source="weekA" hasSampleData />);
    expect(screen.getByTestId('source-note').textContent).toBe(sourceNote('weekA', true));
  });
});

describe('OutageBanner', () => {
  it('adds "Simulated for the demo." only when simulated', () => {
    const banner = overview.banner;
    if (!banner) throw new Error('mock has a banner');
    render(<OutageBanner banner={banner} />);
    expect(screen.getByTestId('outage-banner').textContent).toContain('Simulated for the demo.');
    cleanup();
    render(<OutageBanner banner={{ ...banner, simulated: false }} />);
    expect(screen.getByTestId('outage-banner').textContent).not.toContain('Simulated');
  });
});

describe('CauseCard', () => {
  // Live 2026-12-04: an unsorted card read "No rule matched yet." and then "No rule matched yet".
  it('says the meaning once when the evidence is the same words', () => {
    const c = { ...card('cause-tsc'), kind: 'unsure' as const, kindLabel: KIND_COPY.unsure.label, kindMeaning: KIND_COPY.unsure.meaning, kindEvidence: 'No rule matched yet' };
    render(<ul><CauseCard card={c} connected showMeaning /></ul>);
    expect(screen.getAllByText(/No rule matched yet/)).toHaveLength(1);
  });

  it('shows the counts line, the Jira key, the search state and the evidence', () => {
    render(<ul><CauseCard card={card('cause-tsc')} connected /></ul>);
    const li = screen.getByText('Build machine changed').closest('li');
    if (!li) throw new Error('card');
    expect(li.textContent).toContain('41 failures · 5 repos · 3 days');
    expect(within(li).getByRole('link', { name: 'SHOP-201' })).toBeTruthy();
    // The key is labeled, so the top right of each card reads as the funnel's last step.
    expect(within(li).getByRole('link', { name: 'SHOP-201' }).parentElement?.textContent).toBe('Jira issueSHOP-201');
    expect(li.textContent).toContain('In Rovo search');
    expect(li.textContent).toContain('after the runner image changed from ubuntu-24.04 to ubuntu-26.04');
  });

  it('says Banner only and Card only, and shows the search state only once connected', () => {
    const base = card('cause-tsc');
    const { rerender } = render(<ul><CauseCard card={{ ...base, jira: { banner: true } }} connected={false} /></ul>);
    expect(screen.getByText('Banner only')).toBeTruthy();
    rerender(<ul><CauseCard card={{ ...base, jira: { cardOnly: true }, search: 'waiting', searchVersion: 0 }} connected={false} /></ul>);
    expect(screen.getByText('Card only: not sorted yet')).toBeTruthy();
    expect(document.querySelector('.sc-meta-search')).toBeNull();
    rerender(<ul><CauseCard card={{ ...base, search: 'waiting', searchVersion: 0 }} connected /></ul>);
    expect(screen.getByText('Adding to Rovo search')).toBeTruthy();
  });

  it('lists how the signatures joined, only after the toggle opens', () => {
    render(<ul><CauseCard card={card('cause-tsc')} connected /></ul>);
    expect(screen.queryByText(/joined by:/)).toBeNull();
    const toggle = screen.getByRole('button', { name: 'How these were grouped' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const lines = screen.getAllByText(/joined by:/).map((n) => n.textContent ?? '');
    expect(lines[0]).toContain('joined by: same error');
    expect(lines[1]).toContain('joined by: fail together');
    expect(lines[2]).toContain('joined by: AI');
    expect(lines[2]).toContain('The same missing tool, reported by a different wrapper.');
  });

  it('countsLine handles singular numbers', () => {
    expect(countsLine({ failureCount: 1, repoCount: 1, dayCount: 1 })).toBe('1 failure · 1 repo · 1 day');
  });

  it('keeps one short word of code whole on a narrow screen, and lets an error line wrap', () => {
    render(<p data-testid="line"><InlineCode text={'Commit `3b7d9e1` both passed and failed in `shop-api`: `sh: 1: tsc: command not found` and `a-name-with-no-space-that-runs-past-the-limit`'} /></p>);
    const chips = Array.from(screen.getByTestId('line').querySelectorAll('code'));
    expect(chips.map((c) => c.textContent)).toEqual(['3b7d9e1', 'shop-api', 'sh: 1: tsc: command not found', 'a-name-with-no-space-that-runs-past-the-limit']);
    // A repo name must not split at its hyphen ("shop-" / "api"); a sentence of code, or a very long word, still wraps.
    expect(chips.map((c) => c.className)).toEqual(['sc-code sc-code-word', 'sc-code sc-code-word', 'sc-code', 'sc-code']);
  });
});

describe('CauseList and CollapseSlot', () => {
  it('spells out each kind meaning once, at first contact, and never prints "flaky"', () => {
    render(<CollapseSlot overview={overview} />);
    expect(screen.getAllByText(KIND_COPY.recurring_flaky.meaning)).toHaveLength(1);
    expect(screen.getAllByText(KIND_COPY.outside_outage.meaning)).toHaveLength(1);
    expect(screen.getAllByText('Fails at random')).toHaveLength(2);
    expect(document.body.textContent?.toLowerCase()).not.toContain('flaky');
    expect(FLAKY_TOOLTIP).toBe('Fails at random (flaky)');
  });

  it('renders every cause in the resolver order', () => {
    render(<CauseList causes={overview.causes} connected />);
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles).toHaveLength(6);
    // Ranked by failures times repos: the fixture race (178 failures x 2 repos) leads, then tsc (41 x 5).
    expect(titles[0]).toContain('Shared test data collides');
    expect(titles[1]).toContain('tsc: command not found');
  });
});

describe('ConnectCard', () => {
  it('explains how an admin connects, using the brand name, before a connection', () => {
    render(<ConnectCard connection={{ connected: false, synced: 0, total: 6 }} />);
    const text = screen.getByTestId('connect-card').textContent ?? '';
    expect(text).toContain('Connect to turn on search');
    expect(text).toContain('Atlassian Administration → Connectors → Add connector → Why Red causes → Connect. Give it any nickname.');
    expect(text).toContain('Cause summaries become searchable by everyone on this site.');
  });

  it('shows the synced count once connected', () => {
    render(<ConnectCard connection={overview.connection} />);
    expect(screen.getByTestId('connect-card').textContent).toContain('6 of 6 cause summaries are searchable');
  });
});

describe('ProofStrip', () => {
  it('prints the four lines from design 8, character for character', () => {
    expect(proofLines(overview.evals, overview.ai)).toEqual([
      'Sample week (rules tuned on it): Found 6 of 6 real causes, 0 wrong groupings.',
      'New week (rules never saw it): Not scored yet.',
      "Wrong 'Not your change': 0.",
      'AI: 18 calls, $0.001.',
    ]);
  });

  it('fills the hold-out line from a scored Week B', () => {
    const weekA = overview.evals.weekA;
    if (!weekA) throw new Error('mock has week A');
    const lines = proofLines({ weekA, weekB: { ...weekA, precision: 0.9, recall: 0.8, causesFound: 4, causesTotal: 5, wrongNotYours: 1 } }, overview.ai);
    expect(lines[1]).toBe('New week (rules never saw it): Found 4 of 5 real causes, 1 wrong grouping.');
    expect(lines[2]).toBe("Wrong 'Not your change': 1.");
  });

  it('counts wrong groupings from the scores: each mixed group once, and never 0 when precision is under 1', () => {
    const weekA = overview.evals.weekA;
    if (!weekA) throw new Error('mock has week A');
    const row = (trueCause: string, predicted: string, purity: number) => ({ trueCause, predicted, failures: 10, purity });
    expect(weekA.precision).toBe(1);
    expect(wrongGroupings(weekA)).toBe(0);
    // Two real causes landed in one group: that is one wrong grouping, not two.
    expect(wrongGroupings({ ...weekA, precision: 0.7, perCause: [row('a', 'g1', 0.6), row('b', 'g1', 0.4), row('c', 'g2', 1)] })).toBe(1);
    expect(wrongGroupings({ ...weekA, precision: 0.7, perCause: [row('a', 'g1', 0.6), row('b', 'g2', 0.9), row('c', 'g3', 1)] })).toBe(2);
    // A small mixed group that is no cause's main group still lowers precision, so the count is not a false 0.
    expect(wrongGroupings({ ...weekA, precision: 0.98, perCause: [row('a', 'g1', 1), row('b', 'g2', 1)] })).toBe(1);
    // A 1 that lost a hair to rounding on its way through storage is still a clean score.
    expect(wrongGroupings({ ...weekA, precision: 1 - 1e-12, perCause: [row('a', 'g1', 1 - 1e-12)] })).toBe(0);
  });

  it('always shows the disclosure line, and opens the per-cause table and rules version on demand', () => {
    render(<ProofStrip evals={overview.evals} ai={overview.ai} />);
    expect(screen.getByText(DISCLOSURE)).toBeTruthy();
    expect(screen.queryByText('Real cause')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'How we measured' }));
    expect(screen.getByText('Real cause')).toBeTruthy();
    expect(screen.getByText('a64a45dc91d7d976')).toBeTruthy();
    expect(screen.getByText(DISCLOSURE)).toBeTruthy();
  });

  it('shows every line whole on the page, with the reason the hold-out week has no score yet', () => {
    render(<ProofStrip evals={overview.evals} ai={overview.ai} />);
    const strip = screen.getByTestId('proof-strip');
    for (const line of proofLines(overview.evals, overview.ai)) expect(strip.textContent).toContain(line);
    expect(screen.getByTestId('hold-out-wait').textContent).toBe('It is scored once, after the rules are frozen.');
    const weekA = overview.evals.weekA;
    if (!weekA) throw new Error('mock has week A');
    expect(holdOutWait({ weekA: { ...weekA, frozen: true }, weekB: null })).toBe('Score it on this site with "Load hold-out week" under Setup.');
    expect(holdOutWait({ weekA, weekB: weekA })).toBeNull();
    cleanup();
    render(<ProofStrip evals={{ weekA, weekB: weekA }} ai={overview.ai} />);
    expect(screen.queryByTestId('hold-out-wait')).toBeNull();
  });

  it('explains precision and recall in plain words, on the help button and under How we measured', () => {
    render(<ProofStrip evals={overview.evals} ai={overview.ai} />);
    expect(screen.getByRole('button', { name: 'The exact scores: precision and recall' })).toBeTruthy();
    expect(screen.queryByText(SCORE_HELP)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'How we measured' }));
    expect(screen.getByText(SCORE_HELP)).toBeTruthy();
  });

  it('leads with plain counts: the two scoring words and the exact scores wait on the help button and under How we measured', () => {
    render(<ProofStrip evals={overview.evals} ai={overview.ai} />);
    const strip = screen.getByTestId('proof-strip');
    expect(strip.textContent).toContain('Found 6 of 6 real causes, 0 wrong groupings.');
    expect(strip.textContent).not.toMatch(/precision|recall/i);
    fireEvent.click(screen.getByRole('button', { name: 'How we measured' }));
    // What "found" and "wrong grouping" mean, then the exact scores of each scored week.
    expect(screen.getByText(COUNT_HELP)).toBeTruthy();
    expect(screen.getByText('Precision 1.00, recall 1.00.')).toBeTruthy();
  });

  it('puts each exact score on the help button with one plain line on what it means', () => {
    const weekA = overview.evals.weekA;
    if (!weekA) throw new Error('mock has week A');
    expect(scoreHelp(overview.evals)).toEqual([
      'Precision 1.00: of the failures we grouped together, how many truly share a cause.',
      'Recall 1.00: of the failures that truly share a cause, how many we grouped together.',
      '1.00 is a perfect score.',
    ]);
    const both = scoreHelp({ weekA, weekB: { ...weekA, precision: 0.9, recall: 0.8 } });
    expect(both[0]).toBe('Precision 1.00 (sample week), 0.90 (new week): of the failures we grouped together, how many truly share a cause.');
    expect(both[1]).toBe('Recall 1.00 (sample week), 0.80 (new week): of the failures that truly share a cause, how many we grouped together.');
    expect(exactScore({ ...weekA, precision: 0.9, recall: 0.8 })).toBe('Precision 0.90, recall 0.80.');
    // Nothing scored: the meanings alone, with no made-up numbers.
    expect(scoreHelp({ weekA: null, weekB: null })).toEqual([
      'Precision: of the failures we grouped together, how many truly share a cause.',
      'Recall: of the failures that truly share a cause, how many we grouped together.',
    ]);
  });

  it('says not scored yet instead of showing zeros when nothing was scored', () => {
    expect(proofLines({ weekA: null, weekB: null }, { mode: 'rules', calls: 0, costUsd: 0 })).toEqual([
      'Sample week (rules tuned on it): Not scored yet.',
      'New week (rules never saw it): Not scored yet.',
      "Wrong 'Not your change': not scored yet.",
      'AI: 0 calls, $0.000.',
    ]);
  });
});
