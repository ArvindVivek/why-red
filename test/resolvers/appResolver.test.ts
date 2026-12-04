import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cause, CauseAI, FailureRecord, IngestPayload, RunRecord, Store } from '../../src/contracts';
import { extractFailures } from '../../src/engine';
import type { SetupView } from '../../src/resolverContracts';
import { KIND_COPY } from '../../src/kindCopy';
import {
  ADMIN_ONLY_MESSAGE, checkLogFrom, createAppResolver, maskSecret, overviewFrom, setAppDeps, setupFrom,
  type AppDeps, type OverviewCtx,
} from '../../src/resolvers/appResolver';

const WRITES = ['insertRun', 'insertFailures', 'upsertCause', 'claimJiraCreate', 'setJiraKey', 'putVerdict', 'logComment',
  'markGraphSynced', 'resetGraphSync', 'removeSource', 'setPrOpenedAt'] as const;

/** A read-only in-memory Store. Any write call throws, which pins "no Jira or store writes" for the paste box. */
function fakeStore(causes: Cause[], runs: RunRecord[], failures: (FailureRecord & { causeId?: string })[], stale: string[] = []): Store {
  const reads = {
    runs: async (f: { since?: string }) => runs.filter((r) => !f.since || r.startedAt >= f.since),
    failures: async (f: { runId?: string; signatureHash?: string; causeId?: string }) => failures.filter((x) =>
      (!f.runId || x.runId === f.runId) && (!f.signatureHash || x.signatureHash === f.signatureHash)
      && (!f.causeId || x.causeId === f.causeId)),
    causeBySignature: async (h: string) => causes.find((c) => c.signatureHashes.includes(h)) ?? null,
    causes: async (f?: { staleGraph?: boolean }) => (f?.staleGraph ? causes.filter((c) => stale.includes(c.id)) : causes),
    latestVerdict: async () => null,
  };
  const writes = Object.fromEntries(WRITES.map((w) => [w, () => { throw new Error(`unexpected write: ${w}`); }]));
  return { ...writes, ...reads } as unknown as Store;
}

function cause(over: Partial<Cause> & { id: string }): Cause {
  return {
    kind: 'environment_change', kindEvidence: 'evidence', title: `Title ${over.id}`, titleSource: 'rules', state: 'open',
    jiraKey: null, firstSeenAt: '2026-03-04T09:10:00.000Z', updatedAt: '2026-03-04T10:00:00.000Z', firstBadSha: null,
    fixedSha: null, signatureHashes: [`sig-${over.id}`], joins: [], failureCount: 1, repoCount: 1, dayCount: 1, lastCommentEventAt: null,
    version: 3, simulated: false, ...over,
  };
}

function run(id: string, status: 'failed' | 'passed', source: RunRecord['source'] = 'weekA'): RunRecord {
  return {
    id, idemKey: id, workItemKey: null, source, receivedAt: '2026-03-04T10:00:00.000Z', ci: 'github', repo: 'shop-web',
    branch: 'main', defaultBranch: 'main', sha: 'abc1234', job: 'build', attempt: 1, runId: id, runUrl: '',
    status, startedAt: '2026-03-04T10:00:00.000Z',
  };
}

function failure(id: string, runId: string, signatureHash: string, causeId: string, testName: string | null = null) {
  return {
    id, runId, signatureHash, causeId, testName, errorLine: `error for ${signatureHash}`, patternClass: 'other' as const,
    frames: [], excerpt: '',
  };
}

const ctx: OverviewCtx = {
  jiraBase: 'https://acme.atlassian.net/', connection: { connected: true, name: 'Why Red', synced: 2, total: 3 },
  evals: { weekA: null, weekB: null }, ai: { mode: 'rules', calls: 0, costUsd: 0 },
};

describe('overviewFrom', () => {
  const causes = [
    cause({ id: 'small', failureCount: 2, repoCount: 1, kind: 'recurring_flaky' }),
    cause({
      id: 'big', failureCount: 10, repoCount: 3, jiraKey: 'SHOP-201', signatureHashes: ['s1'],
      joins: [{ signatureHash: 's1', joinedBy: 'exact', reason: 'Same error' }],
    }),
    cause({ id: 'mid', failureCount: 4, repoCount: 4, kind: 'outside_outage', simulated: true, updatedAt: '2026-03-04T11:00:00.000Z' }),
  ];
  const runs = [run('r1', 'failed'), run('r2', 'failed'), run('r3', 'passed'), run('r4', 'failed')];
  const failures = [
    failure('f1', 'r1', 's1', 'big', 'test a'), failure('f2', 'r2', 's1', 'big', 'test b'),
    failure('f3', 'r2', 's1', 'big', 'test b'), failure('f4', 'r4', 's2', 'mid'),
  ];

  it('ranks causes by failures times repos, descending', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    expect(o.causes.map((c) => c.id)).toEqual(['big', 'mid', 'small']);
  });

  it('counts red builds, causes, issues, banners and the per-test baseline', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    expect(o.counts).toMatchObject({ redBuilds: 3, causes: 3, issues: 1, banners: 1 });
    expect(o.counts.perTest).toBeGreaterThanOrEqual(2);
  });

  // Live 2026-12-04: the page said "8 causes" and showed two cards at 0 failures, the empty rows a merge leaves.
  it('leaves out a cause merged into another (no signatures): no card and no count', async () => {
    const merged = cause({ id: 'merged', signatureHashes: [], failureCount: 0, repoCount: 0, dayCount: 0, state: 'quiet' });
    const o = await overviewFrom(fakeStore([...causes, merged], runs, failures), ctx);
    expect(o.causes.map((c) => c.id)).toEqual(['big', 'mid', 'small']);
    expect(o.counts.causes).toBe(3);
  });

  it('fills the kind label and meaning from the shared copy', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    const small = o.causes.find((c) => c.id === 'small');
    expect(small?.kindLabel).toBe(KIND_COPY.recurring_flaky.label);
    expect(small?.kindMeaning).toBe(KIND_COPY.recurring_flaky.meaning);
  });

  it('builds the Jira url from the base (no double slash) and marks banner-only and card-only causes', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    expect(o.causes[0]?.jira).toEqual({ key: 'SHOP-201', url: 'https://acme.atlassian.net/browse/SHOP-201' });
    expect(o.causes[1]?.jira).toEqual({ banner: true });
    expect(o.causes[2]?.jira).toEqual({ cardOnly: true });
  });

  it('lists run tiles once per red build and joins with the error line', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    const big = o.causes[0];
    expect(big?.runTileIds).toEqual(['r1', 'r2']);
    expect(big?.joins).toEqual([{ signatureHash: 's1', errorLine: 'error for s1', joinedBy: 'exact', reason: 'Same error' }]);
  });

  it('shows the outage banner while it is within 24 hours of the newest event, with the simulated flag', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    expect(o.banner?.causeId).toBe('mid');
    expect(o.banner?.simulated).toBe(true);
    expect(o.banner?.text).toContain('Outside service down: Title mid since 09:10 UTC. Rerun later.');
    expect(o.banner?.text).toContain('we file one if it happens on 3 separate days');
  });

  it('has no banner when the outage is older than 24 hours before as-of, and none without an outage', async () => {
    const later = await overviewFrom(fakeStore(causes, runs, failures), { ...ctx, asOf: '2026-03-06T00:00:00.000Z' });
    expect(later.banner).toBeNull();
    const none = await overviewFrom(fakeStore([causes[1] as Cause], runs, failures), ctx);
    expect(none.banner).toBeNull();
  });

  it('reports search state from the connection and the stale list', async () => {
    const o = await overviewFrom(fakeStore(causes, runs, failures, ['mid']), ctx);
    expect(o.causes.map((c) => [c.id, c.search, c.searchVersion])).toEqual([['big', 'synced', 3], ['mid', 'waiting', 0], ['small', 'synced', 3]]);
    const off = await overviewFrom(fakeStore(causes, runs, failures), { ...ctx, connection: { connected: false, synced: 0, total: 3 } });
    expect(off.causes.every((c) => c.search === 'waiting')).toBe(true);
  });

  it('shows a queued cause the graph refused as a search error, only while connected', async () => {
    const failing = { ...ctx, searchErrorIds: new Set(['mid', 'big']) };
    const o = await overviewFrom(fakeStore(causes, runs, failures, ['mid']), failing);
    // 'big' is synced again, so its old error no longer shows.
    expect(o.causes.map((c) => [c.id, c.search])).toEqual([['big', 'synced'], ['mid', 'error'], ['small', 'synced']]);
    const off = await overviewFrom(fakeStore(causes, runs, failures, ['mid']), { ...failing, connection: { connected: false, synced: 0, total: 3 } });
    expect(off.causes.find((c) => c.id === 'mid')?.search).toBe('waiting');
  });

  it('derives source and sample-data flags, and is empty with no data', async () => {
    const week = await overviewFrom(fakeStore(causes, runs, failures), ctx);
    expect(week).toMatchObject({ source: 'weekA', hasSampleData: true });
    const live = await overviewFrom(fakeStore(causes, [run('x', 'failed', 'live')], failures), ctx);
    expect(live).toMatchObject({ source: 'live', hasSampleData: false });
    const empty = await overviewFrom(fakeStore([], [], []), ctx);
    expect(empty).toMatchObject({ source: 'none', hasSampleData: false, causes: [], banner: null });
    expect(empty.counts).toEqual({ redBuilds: 0, causes: 0, issues: 0, banners: 0, perTest: 0 });
  });
});

describe('checkLogFrom', () => {
  const LOG = '$ tsc -p .\nsh: tsc: command not found\nError: Process completed with exit code 127.\n';
  const known = (() => {
    const p: IngestPayload = {
      ci: 'other', repo: 'pasted-log', branch: 'pasted', defaultBranch: 'main', sha: '0000000', job: 'pasted', attempt: 1,
      runId: 'pasted', runUrl: '', status: 'failed', startedAt: '1970-01-01T00:00:00.000Z', logTail: LOG,
    };
    return extractFailures(p)[0];
  })();

  it('extracts the same signature the pipeline would, and matches a stored cause', async () => {
    expect(known).toBeDefined();
    const c = cause({ id: 'tsc', title: 'tsc is missing', signatureHashes: [known?.signatureHash ?? ''] });
    const r = await checkLogFrom(LOG, fakeStore([c], [], []), null);
    expect(r.signatureHash).toBe(known?.signatureHash);
    expect(r.errorLine).toBe(known?.errorLine);
    expect(r.patternClass).toBe('missing_tool');
    expect(r.match).toEqual({ causeId: 'tsc', title: 'tsc is missing' });
    expect(r.aiTitle).toBeNull();
  });

  it('says New cause and writes nothing when no cause matches (the fake store throws on any write)', async () => {
    const r = await checkLogFrom(LOG, fakeStore([], [], []), null);
    expect(r.match).toBeNull();
    expect(r.note).toBe('New cause. Nothing was written to Jira.');
  });

  it('returns an AI title only when the AI source is ai', async () => {
    const ai = (source: 'ai' | 'rules'): CauseAI => ({
      sameCause: async () => ({ same: false, reason: '', source }),
      nameCause: async () => ({ title: 'Build tool missing on the runner', source }),
    });
    expect((await checkLogFrom(LOG, fakeStore([], [], []), ai('ai'))).aiTitle).toBe('Build tool missing on the runner');
    expect((await checkLogFrom(LOG, fakeStore([], [], []), ai('rules'))).aiTitle).toBeNull();
  });

  it('refuses a log over 64 KB and an empty paste with a plain note', async () => {
    const big = await checkLogFrom('x'.repeat(65_537), fakeStore([], [], []), null);
    expect(big.note).toBe('That log is over 64 KB. Paste the last part of it, where the error is.');
    expect(big.signatureHash).toBe('');
    expect((await checkLogFrom('   \n ', fakeStore([], [], []), null)).note).toBe('Paste a failed build log first.');
  });

  it('counts bytes, not characters, for the 64 KB cap', async () => {
    const wide = 'é'.repeat(33_000); // 66,000 bytes in 33,000 characters
    expect((await checkLogFrom(wide, fakeStore([], [], []), null)).note).toContain('over 64 KB');
  });
});

describe('setupFrom', () => {
  const base = { webtriggerUrl: 'https://x.example/hook', secret: 'abcd1234efgh', hasSecret: true, projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'ai' as const };

  it('shows an admin the address and a masked secret that never contains the secret', () => {
    const v = setupFrom({ ...base, isAdmin: true });
    expect(v.webtriggerUrl).toBe('https://x.example/hook');
    expect(v.secretMasked).toBe(maskSecret('abcd1234efgh'));
    expect(v.secretMasked).not.toContain('abcd');
    expect(v).toMatchObject({ isAdmin: true, projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'ai' });
  });

  it('hides the address and secret from a non-admin', () => {
    const v = setupFrom({ ...base, isAdmin: false });
    expect(v).toMatchObject({ isAdmin: false, webtriggerUrl: '', secretMasked: '', hasSecret: true });
  });

  it('masks nothing when there is no secret yet', () => {
    expect(maskSecret(null)).toBe('');
  });
});

describe('appResolver functions', () => {
  afterEach(() => {
    setAppDeps(null);
    vi.restoreAllMocks();
  });

  const call = (functionKey: string, payload: unknown = {}) =>
    createAppResolver().getDefinitions()({ call: { functionKey, payload }, context: {} as never });

  it('a non-admin getSetup response holds no secret and no web trigger address, only whether a secret is set', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Wiring hands the resolver the full admin input even for a non-admin, to prove setupFrom alone drops it.
    const full = { webtriggerUrl: 'https://x.example/hook', secret: 'abcd1234efgh', hasSecret: true, projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'ai' as const };
    setAppDeps({ isAdmin: async () => false, setupInput: async (isAdmin: boolean) => ({ ...full, isAdmin }) });
    const v = (await call('getSetup', {})) as SetupView;
    expect(JSON.stringify(v)).not.toMatch(/abcd1234efgh|x\.example/);
    expect(v).toMatchObject({ isAdmin: false, webtriggerUrl: '', secretMasked: '', hasSecret: true });
  });

  it('throws not_ready for every function when no dependencies are installed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const key of ['getOverview', 'checkLog', 'getSetup', 'revealSecret', 'rotateSecret', 'saveSettings',
      'sendTestPost', 'startSeed', 'removeSample', 'sendOneMore', 'rescore']) {
      await expect(call(key, { text: 'x' })).rejects.toThrow(/not_ready/);
    }
  });

  it('serves the overview and the paste check from the installed store', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = fakeStore([cause({ id: 'a' })], [run('r1', 'failed')], []);
    const deps: Partial<AppDeps> = {
      getStore: async () => store, getCauseAi: async () => null, overviewContext: async () => ctx, visibleIssueKeys: async () => new Set(),
    };
    setAppDeps(deps);
    expect(await call('getOverview')).toMatchObject({ counts: { causes: 1, redBuilds: 1 } });
    expect(await call('checkLog', { text: 'boom\nError: it broke' })).toMatchObject({ match: null });
  });

  it('links only the Jira issues the caller can open; the others show as cards', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = fakeStore([cause({ id: 'seen', jiraKey: 'SHOP-1' }), cause({ id: 'hidden', jiraKey: 'SECRET-9' })], [run('r1', 'failed')], []);
    const asked: string[][] = [];
    setAppDeps({
      getStore: async () => store, overviewContext: async () => ctx,
      visibleIssueKeys: async (keys) => { asked.push(keys); return new Set(keys.filter((k) => k.startsWith('SHOP-'))); },
    });
    const view = (await call('getOverview')) as { causes: { id: string; jira: unknown }[] };
    expect(asked).toEqual([['SHOP-1', 'SECRET-9']]);
    expect(view.causes.find((c) => c.id === 'seen')!.jira).toMatchObject({ key: 'SHOP-1' });
    expect(view.causes.find((c) => c.id === 'hidden')!.jira).toEqual({ cardOnly: true });
    expect(JSON.stringify(view)).not.toContain('SECRET-9');
  });

  it('keeps secrets and settings behind the admin check', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reveal = vi.fn(async () => 'secret-value');
    setAppDeps({ isAdmin: async () => false, revealSecret: reveal, rotateSecret: async () => 'new', saveSettings: async () => undefined });
    await expect(call('revealSecret')).rejects.toThrow(ADMIN_ONLY_MESSAGE);
    await expect(call('rotateSecret')).rejects.toThrow(ADMIN_ONLY_MESSAGE);
    await expect(call('saveSettings', { projectKey: 'shop', issueTypeName: 'Bug', aiMode: 'ai' })).rejects.toThrow(ADMIN_ONLY_MESSAGE);
    expect(reveal).not.toHaveBeenCalled();
    setAppDeps({ isAdmin: async () => true, revealSecret: reveal });
    expect(await call('revealSecret')).toEqual({ secret: 'secret-value' });
  });

  it('refuses a non-admin every sample-data action, the test post and the rescore, with a themed KitUserError', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const spent = {
      startSeed: vi.fn(async () => ({ jobId: 'j' })), removeSample: vi.fn(async () => ({ jobId: 'j' })),
      sendOneMore: vi.fn(async () => ({ ok: true, message: 'm' })), rescore: vi.fn(async () => ({ jobId: 'j' })),
      sendTestPost: vi.fn(async () => ({ ok: true, message: 'm' })),
    };
    setAppDeps({ isAdmin: async () => false, ...spent });
    for (const key of Object.keys(spent)) {
      const err = await call(key, { week: 'A' }).then(() => null, (e: unknown) => e as Error);
      expect(err?.name, key).toBe('KitUserError');
      expect(err?.message, key).toBe(ADMIN_ONLY_MESSAGE);
    }
    for (const fn of Object.values(spent)) expect(fn).not.toHaveBeenCalled();
    setAppDeps({ isAdmin: async () => true, ...spent });
    for (const key of Object.keys(spent)) await call(key, { week: 'A' });
    for (const fn of Object.values(spent)) expect(fn).toHaveBeenCalledTimes(1);
  });

  it('normalizes the seed week and saves settings with an upper-case project key', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const startSeed = vi.fn(async (week: 'A' | 'B') => ({ jobId: `job-${week}` }));
    const saveSettings = vi.fn(async () => undefined);
    setAppDeps({
      isAdmin: async () => true, startSeed, saveSettings,
      setupInput: async (isAdmin: boolean) => ({ ...{ webtriggerUrl: 'u', secret: null, hasSecret: false, projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'rules' as const }, isAdmin }),
    });
    expect(await call('startSeed', { week: 'B' })).toEqual({ jobId: 'job-B' });
    expect(await call('startSeed', { week: 'nonsense' })).toEqual({ jobId: 'job-A' });
    await call('saveSettings', { projectKey: ' shop ', issueTypeName: 'Bug', aiMode: 'rules' });
    expect(saveSettings).toHaveBeenCalledWith({ projectKey: 'SHOP', issueTypeName: 'Bug', aiMode: 'rules' });
  });
});
