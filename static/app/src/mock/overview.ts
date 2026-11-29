// The mock backend: a realistic "Week A" Overview (build-plan 4.3 scenarios S1 to S9) plus just enough behavior for every
// button on the page to work in the Vite preview and in screenshots. It never runs inside Forge (api.ts decides).
// Numbers here are mock data for the preview, not results. Add ?state=empty|unconnected|error|cap to the URL to see
// the other page states.
import type { CauseKind } from '../../../../src/contracts';
import type { CauseCard, CheckLogResult, EvalView, Overview, SetupView } from '../../../../src/resolverContracts';
import { KIND_COPY } from '../../../../src/kindCopy';

/** Label and meaning come from the shared copy, exactly as the real resolver fills them. */
const KIND = {
  code_regression: kindOf('code_regression'), environment_change: kindOf('environment_change'),
  recurring_flaky: kindOf('recurring_flaky'), outside_outage: kindOf('outside_outage'),
} as const;

function kindOf(k: CauseKind): { label: string; meaning: string } {
  return KIND_COPY[k];
}

const JIRA_BASE = 'https://sample-site.atlassian.net';
const BUILDS_TOTAL = 214;

let nextRun = 4400;
const tiles = (n: number): string[] => Array.from({ length: n }, () => `run-${nextRun++}`);

function jira(key: string): CauseCard['jira'] {
  return { key, url: `${JIRA_BASE}/browse/${key}` };
}

function buildCauses(connected: boolean): CauseCard[] {
  nextRun = 4400;
  const search = (version: number): Pick<CauseCard, 'search' | 'searchVersion'> =>
    connected ? { search: 'synced', searchVersion: version } : { search: 'waiting', searchVersion: 0 };
  const causes: CauseCard[] = [
    {
      id: 'cause-tsc', title: '`tsc: command not found` in 5 repos', titleSource: 'ai', kind: 'environment_change',
      kindLabel: KIND.environment_change.label, kindMeaning: KIND.environment_change.meaning,
      kindEvidence: '`tsc: command not found` after the runner image changed from ubuntu-24.04 to ubuntu-26.04',
      failureCount: 56, repoCount: 5, dayCount: 3, jira: jira('SHOP-201'), ...search(4),
      joins: [
        { signatureHash: 'a91c04e7d2b83f10', errorLine: 'sh: 1: tsc: command not found', joinedBy: 'exact', reason: 'Same error text in every run.' },
        { signatureHash: '5be27c0a91d4e366', errorLine: 'npm ERR! missing script: build:types', joinedBy: 'fail_together', reason: 'Failed in the same runs as the first error, 11 of 11 times.' },
        { signatureHash: '77d0e19b3c52a8f4', errorLine: 'npx: command not found: tsc', joinedBy: 'ai', reason: 'The same missing tool, reported by a different wrapper.' },
      ],
      runTileIds: tiles(56), simulated: false,
    },
    {
      id: 'cause-npm', title: 'npm registry timeouts in 6 repos', titleSource: 'ai', kind: 'outside_outage',
      kindLabel: KIND.outside_outage.label, kindMeaning: KIND.outside_outage.meaning,
      kindEvidence: '`connect ETIMEDOUT` to registry.npmjs.org in 6 repos within 40 minutes, on 3 separate days',
      failureCount: 44, repoCount: 6, dayCount: 3, jira: jira('SHOP-205'), ...search(3),
      joins: [
        { signatureHash: 'c2e84a1d9f07b653', errorLine: 'npm ERR! network request to https://registry.npmjs.org/left-pad failed, reason: connect ETIMEDOUT', joinedBy: 'exact', reason: 'Same error text in every run.' },
        { signatureHash: '19fa6d03e8b2c7a5', errorLine: 'npm ERR! code ETIMEDOUT', joinedBy: 'fail_together', reason: 'Failed in the same runs as the first error, 9 of 10 times.' },
      ],
      runTileIds: tiles(44), simulated: false,
    },
    {
      id: 'cause-regression', title: '`AssertionError: expected 12.35, got 12.34` in 3 repos', titleSource: 'ai', kind: 'code_regression',
      kindLabel: KIND.code_regression.label, kindMeaning: KIND.code_regression.meaning,
      kindEvidence: 'Started with commit `9f3e1c2` on main (day 4, 09:00); every main run since fails',
      failureCount: 31, repoCount: 3, dayCount: 2, jira: jira('SHOP-202'), ...search(3),
      joins: [
        { signatureHash: 'e0b57c92a4d18f36', errorLine: 'AssertionError: expected 12.35, got 12.34', joinedBy: 'exact', reason: 'Same error text in every run.' },
        { signatureHash: '3d6a8f51c0e92b74', errorLine: 'AssertionError: expected 7.55, got 7.54', joinedBy: 'ai', reason: 'The same rounding mistake with different numbers.' },
      ],
      runTileIds: tiles(31), simulated: false,
    },
    {
      id: 'cause-fixture', title: 'Shared test data collides in 14 tests', titleSource: 'ai', kind: 'recurring_flaky',
      kindLabel: KIND.recurring_flaky.label, kindMeaning: KIND.recurring_flaky.meaning,
      kindEvidence: 'Commit `3b7d9e1` both passed and failed in `shop-api`, on 5 separate days',
      failureCount: 46, repoCount: 2, dayCount: 5, jira: jira('SHOP-203'), ...search(5),
      joins: [
        { signatureHash: '8a41f7d6b20c9e15', errorLine: 'IntegrityError: duplicate key value violates unique constraint "carts_pkey"', joinedBy: 'exact', reason: 'Same error text in every run.' },
        { signatureHash: 'f6c93e08a1d75b24', errorLine: 'Error: Fixture "cart-1" is already in use', joinedBy: 'fail_together', reason: 'Failed in the same runs as the first error, 13 of 14 times.' },
      ],
      runTileIds: tiles(46), simulated: false,
    },
    {
      id: 'cause-timing', title: '`test_cache_expires` fails on slow runners', titleSource: 'rules', kind: 'recurring_flaky',
      kindLabel: KIND.recurring_flaky.label, kindMeaning: KIND.recurring_flaky.meaning,
      kindEvidence: 'Commit `c81d2a4` both passed and failed in `cart`, on days 2 and 4',
      failureCount: 21, repoCount: 2, dayCount: 2, jira: jira('SHOP-204'), ...search(2),
      joins: [
        { signatureHash: '24b9d0e7f1a63c85', errorLine: 'AssertionError: cache entry expired after 49 ms, expected at least 50 ms', joinedBy: 'exact', reason: 'Same error text in every run.' },
      ],
      runTileIds: tiles(21), simulated: false,
    },
    {
      id: 'cause-docker', title: 'Docker Hub pull limit reached in 2 repos', titleSource: 'ai', kind: 'outside_outage',
      kindLabel: KIND.outside_outage.label, kindMeaning: KIND.outside_outage.meaning,
      kindEvidence: '`toomanyrequests: You have reached your pull rate limit` in 2 repos on day 2',
      failureCount: 16, repoCount: 2, dayCount: 1, jira: { banner: true }, ...search(1),
      joins: [
        { signatureHash: 'b7e3c1a95d0f4826', errorLine: 'toomanyrequests: You have reached your pull rate limit', joinedBy: 'exact', reason: 'Same error text in every run.' },
      ],
      runTileIds: tiles(16), simulated: true,
    },
  ];
  return causes.sort((a, b) => b.failureCount * b.repoCount - a.failureCount * a.repoCount);
}

const weekA: EvalView = {
  precision: 0.97, recall: 0.93, causesFound: 6, causesTotal: 6, wrongNotYours: 0, notYoursCoverage: 0.88,
  rulesHash: '4f9c2a7e81d3', frozen: true, ranAt: '2026-12-05T09:12:00.000Z', onSite: true,
  perCause: [
    { trueCause: 'Runner image lost tsc', predicted: 'cause-tsc', failures: 56, purity: 1 },
    { trueCause: 'npm registry timeouts', predicted: 'cause-npm', failures: 44, purity: 1 },
    { trueCause: 'Tax rounding on main', predicted: 'cause-regression', failures: 31, purity: 0.97 },
    { trueCause: 'Shared fixture race', predicted: 'cause-fixture', failures: 46, purity: 0.93 },
    { trueCause: 'Cache timing test', predicted: 'cause-timing', failures: 21, purity: 1 },
    { trueCause: 'Docker Hub 429 (simulated)', predicted: 'cause-docker', failures: 16, purity: 1 },
  ],
};

type Mode = 'ready' | 'empty' | 'unconnected' | 'error' | 'cap';

function modeFromUrl(): Mode {
  if (typeof window === 'undefined') return 'ready';
  const q = new URLSearchParams(window.location.search).get('state');
  return q === 'empty' || q === 'unconnected' || q === 'error' || q === 'cap' ? q : 'ready';
}

interface Job { kind: 'seedA' | 'seedB' | 'remove'; startedAt: number; applied?: boolean }
const state = {
  mode: modeFromUrl(),
  hasData: modeFromUrl() !== 'empty',
  source: 'weekA' as 'weekA' | 'weekB',
  extraFailures: 0,
  errorSpent: false,
  connected: modeFromUrl() !== 'unconnected',
  jobs: new Map<string, Job>(),
  nextJob: 1,
};

/** How long a fake request takes. The preview shows the loading skeleton for this long; tests set it to 0. */
let latencyMs = 350;
export function setMockLatency(ms: number): void { latencyMs = ms; }

/** How long a fake background job runs, in ms. */
let jobMs = 3600;
export function setMockJobMs(ms: number): void { jobMs = ms; }

/** Back to the starting state; tests call this between cases. */
export function resetMock(mode: Mode = 'ready'): void {
  state.mode = mode;
  state.hasData = mode !== 'empty';
  state.source = 'weekA';
  state.extraFailures = 0;
  state.errorSpent = false;
  state.connected = mode !== 'unconnected';
  state.jobs.clear();
  state.nextJob = 1;
}

function overview(): Overview {
  if (!state.hasData) {
    return {
      counts: { redBuilds: 0, causes: 0, issues: 0, banners: 0, perTest: 0 }, banner: null, causes: [],
      connection: { connected: state.connected, name: state.connected ? 'Same Cause' : undefined, synced: 0, total: 0 },
      evals: { weekA: null, weekB: null }, ai: { mode: 'ai', calls: 0, costUsd: 0 }, hasSampleData: false, source: 'none',
    };
  }
  const causes = buildCauses(state.connected);
  const total = causes.length;
  return {
    counts: { redBuilds: BUILDS_TOTAL + state.extraFailures, causes: total, issues: 5, banners: 1, perTest: 41 },
    banner: {
      causeId: 'cause-docker', simulated: true,
      text: 'Outside service down: Docker Hub pull limit reached in 2 repos since 08:40 UTC. Rerun later. '
        + 'No Jira issue yet; we file one if it happens on 3 separate days.',
    },
    causes,
    connection: state.connected
      ? { connected: true, name: 'Same Cause', synced: total, total, lastSyncAt: '2026-12-05T09:14:00.000Z' }
      : { connected: false, synced: 0, total },
    evals: { weekA, weekB: null }, ai: { mode: 'ai', calls: 21, costUsd: 0.003 },
    hasSampleData: true, source: state.source,
  };
}

function setup(): SetupView {
  return {
    isAdmin: true, webtriggerUrl: 'https://sample-site.example/webtrigger/6f1c2a9e', secretMasked: '•'.repeat(12),
    projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'ai',
  };
}

function checkLog(text: string): CheckLogResult {
  if (new TextEncoder().encode(text).length > 65_536) {
    return { errorLine: '', patternClass: 'other', signatureHash: '', match: null, aiTitle: null,
      note: 'That log is over 64 KB. Paste the last part of it, where the error is.' };
  }
  if (text.trim() === '') {
    return { errorLine: '', patternClass: 'other', signatureHash: '', match: null, aiTitle: null, note: 'Paste a failed build log first.' };
  }
  if (/tsc: (?:command )?not found/.test(text)) {
    return { errorLine: 'sh: 1: tsc: command not found', patternClass: 'missing_tool', signatureHash: 'a91c04e7d2b83f10',
      match: { causeId: 'cause-tsc', title: '`tsc: command not found` in 5 repos' }, aiTitle: null,
      note: 'This error matches a cause we already track.' };
  }
  const line = text.split('\n').map((l) => l.trim()).filter(Boolean).reverse().find((l) => /error|fail|exception/i.test(l))
    ?? text.trim().split('\n').pop() ?? '';
  return { errorLine: line.slice(0, 200), patternClass: 'other', signatureHash: '0d5e19c7a3b84f62', match: null,
    aiTitle: 'A new failure not seen this week', note: 'New cause. Nothing was written to Jira.' };
}

function jobStatus(id: string): { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string } {
  const job = state.jobs.get(id);
  if (!job) return { status: 'failed', step: 0, total: 0, message: 'This task is gone.' };
  const f = Math.min(1, (Date.now() - job.startedAt) / Math.max(1, jobMs));
  if (f >= 1) {
    if (!job.applied) {
      job.applied = true;
      if (job.kind === 'remove') state.hasData = false;
      else { state.hasData = true; state.source = job.kind === 'seedB' ? 'weekB' : 'weekA'; }
    }
    return { status: 'done', step: 4, total: 4, message: job.kind === 'remove' ? 'Sample data removed' : 'Sample week loaded' };
  }
  const step = Math.min(4, Math.floor(f * 4) + 1);
  if (job.kind === 'remove') return { status: 'running', step, total: 4, message: 'Removing sample data' };
  const done = Math.round(f * BUILDS_TOTAL);
  const label = job.kind === 'seedB' ? 'hold-out week' : 'sample week';
  return { status: 'running', step, total: 4, message: `Loading ${label}: ${done} of ${BUILDS_TOTAL} builds` };
}

function startJob(kind: Job['kind']): { jobId: string } {
  const jobId = `job-${state.nextJob++}`;
  state.jobs.set(jobId, { kind, startedAt: Date.now() });
  return { jobId };
}

function handle(name: string, payload: Record<string, unknown>): unknown {
  switch (name) {
    case 'getOverview':
      if (state.mode === 'error' && !state.errorSpent) { state.errorSpent = true; throw new Error('mock: overview failed'); }
      return overview();
    case 'checkLog': return checkLog(typeof payload.text === 'string' ? payload.text : '');
    case 'getSetup': return setup();
    case 'revealSecret': return { secret: 'sc_mock_3f9a1c7e5b20d486' };
    case 'rotateSecret': return { secretMasked: '•'.repeat(12) };
    case 'saveSettings': return { ...setup(), projectKey: String(payload.projectKey ?? 'SHOP'), issueTypeName: String(payload.issueTypeName ?? 'Bug'), aiMode: payload.aiMode === 'rules' ? 'rules' : 'ai' };
    case 'sendTestPost': return { ok: true, message: 'Test post received. Nothing was stored.' };
    case 'startSeed': return startJob(payload.week === 'B' ? 'seedB' : 'seedA');
    case 'removeSample': return startJob('remove');
    case 'sendOneMore': state.extraFailures += 1; return { ok: true, message: 'Sent one more `tsc` failure. It was added to SHOP-201 as a comment, no new issue.' };
    case 'rescore': return { allowed: false };
    case 'kit.getJob': return jobStatus(String(payload.jobId ?? ''));
    case 'kit.limits': {
      const capped = state.mode === 'cap';
      return { aiOn: true, usedTokens: capped ? 150_000 : 12_400, dailyLimit: 150_000, resetsAt: '2026-12-06T00:00:00.000Z' };
    }
    default: throw new Error(`mock: unknown function ${name}`);
  }
}

export async function mockInvoke(name: string, payload: Record<string, unknown>): Promise<unknown> {
  if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
  return handle(name, payload);
}
