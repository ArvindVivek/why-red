import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cause, CauseKind, FailureRecord, RunRecord, Store } from '../../src/contracts';
import { verdictFor } from '../../src/engine';
import type { VerdictView } from '../../src/resolverContracts';
import { KIND_COPY } from '../../src/kindCopy';
import { memoryStore, type MemoryStore } from '../../src/store/memoryStore';
import {
  GRAPH_READ_TIMEOUT_MS, createVerdictResolver, issueKeyFromContext, verdictViewFor, type VerdictDeps,
} from '../../src/resolvers/verdictResolver';

const at = (time: string): string => `2026-11-24T${time}:00.000Z`;
const sha = (seven: string): string => seven.padEnd(40, '0');
const KEY = 'SHOP-142';
const BASE = 'https://acme.atlassian.net';

function run(runId: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: `run-${runId}`, idemKey: `idem-${runId}`, workItemKey: KEY, source: 'live', receivedAt: at('23:59'),
    ci: 'github', repo: 'acme/web', branch: 'SHOP-142-retry', defaultBranch: 'main', sha: sha('b7d8e9f'),
    branchShas: [sha('9f3e1c2'), sha('b7d8e9f')], prNumber: 51, prTarget: 'main', prState: 'open',
    prOpenedAt: at('10:05'), job: 'build', attempt: 1, runId, runUrl: `https://ci.example/run/${runId}`,
    runnerImage: null, status: 'failed', startedAt: at('10:12'), ...over,
  };
}

function mainRun(runId: string, time: string, over: Partial<RunRecord> = {}): RunRecord {
  return run(runId, {
    branch: 'main', sha: sha('aaaaaaa'), branchShas: [], prNumber: null, prTarget: null, prState: null,
    prOpenedAt: null, workItemKey: null, startedAt: at(time), ...over,
  });
}

function cause(id: string, kind: CauseKind, signatureHashes: string[], over: Partial<Cause> = {}): Cause {
  return {
    id, kind, kindEvidence: '', title: `Title ${id}`, titleSource: 'rules', state: 'open', jiraKey: null,
    firstSeenAt: at('00:00'), updatedAt: at('00:00'), firstBadSha: null, fixedSha: null, signatureHashes,
    joins: [], failureCount: 1, repoCount: 1, dayCount: 1, lastCommentEventAt: null, version: 1, simulated: false,
    ...over,
  };
}

/** Stores the runs, failures and causes, then stores the verdict of the first run exactly as the pipeline does. */
async function world(runs: [RunRecord, string[]][], causes: Cause[]): Promise<MemoryStore> {
  const store = memoryStore();
  const failures: FailureRecord[] = [];
  for (const [r, sigs] of runs) {
    await store.insertRun(r);
    for (const s of sigs) {
      failures.push({ id: `${r.id}-${s}`, runId: r.id, testName: null, errorLine: `error ${s}`, patternClass: 'compile', frames: [], excerpt: '', signatureHash: s });
    }
  }
  await store.insertFailures(failures);
  for (const c of causes) await store.upsertCause(c);
  const failuresByRun = new Map<string, FailureRecord[]>();
  for (const f of failures) failuresByRun.set(f.runId, [...(failuresByRun.get(f.runId) ?? []), f]);
  const bySig = new Map(causes.flatMap((c) => c.signatureHashes.map((h) => [h, c] as const)));
  const all = runs.map(([r]) => r);
  await store.putVerdict(verdictFor(all[0], all, failuresByRun, bySig));
  return store;
}

function deps(store: Store, over: Partial<VerdictDeps> = {}): VerdictDeps {
  return {
    getStore: async () => store,
    canBrowse: async () => true,
    visibleIssueKeys: async (keys) => new Set(keys),
    jiraBase: async () => BASE,
    prOpenedFromGraph: async () => null,
    ...over,
  };
}

async function view(store: Store, over: Partial<VerdictDeps> = {}): Promise<VerdictView> {
  const result = await verdictViewFor(KEY, deps(store, over));
  if (result.kind !== 'view') throw new Error('expected a view');
  return result.view;
}

const TSC = 'sig-tsc';
const JEST = 'sig-jest';

describe('verdictViewFor', () => {
  it('shows the hero case: Not your change, main before the PR, with the run link', async () => {
    const regression = cause('c-tsc', 'code_regression', [TSC], { jiraKey: 'SHOP-201', firstBadSha: sha('a1b2c3d') });
    const store = await world([[run('4419'), [TSC]], [mainRun('4412', '09:58'), [TSC]]], [regression]);
    const v = await view(store);
    expect(v).toMatchObject({
      state: 'ready', verdict: 'not_yours', headline: 'Not your change',
      evidenceText: 'Also failed on main at 09:58 (run 4412), before your PR was opened.',
      evidenceRunUrl: 'https://ci.example/run/4412', checkedRunId: '4419', checkedAt: at('10:12'),
    });
    expect(v.nextStep).toBe((await store.latestVerdict(KEY))?.nextStep);
    expect(v.causes).toEqual([{
      title: 'Title c-tsc', kindLabel: KIND_COPY.code_regression.label, kindMeaning: KIND_COPY.code_regression.meaning,
      jiraKey: 'SHOP-201', jiraUrl: `${BASE}/browse/SHOP-201`, evidenceText: v.evidenceText,
    }]);
  });

  it('says Possibly yours with the first-commit template when nothing clears the change', async () => {
    const store = await world([[run('4419'), [TSC]]], [cause('c-tsc', 'unsure', [TSC])]);
    const v = await view(store);
    expect(v.verdict).toBe('possibly_yours');
    expect(v.headline).toBe('Possibly yours');
    expect(v.evidenceText).toBe("First failed on your commit b7d8e9f at 10:12. Not seen anywhere your change can't be.");
    expect(v.evidenceRunUrl).toBeNull();
  });

  it('says Passing and links the checked run', async () => {
    const store = await world([[run('4420', { status: 'passed' }), []]], []);
    const v = await view(store);
    expect(v).toMatchObject({ verdict: 'passing', headline: 'Passing', evidenceText: 'Latest run 4420 passed at 10:12.', evidenceRunUrl: 'https://ci.example/run/4420' });
  });

  it('answers state none when the work item has no builds', async () => {
    expect(await view(memoryStore())).toEqual({ state: 'none' });
  });

  it('denies a user who cannot browse the work item, before any store read', async () => {
    const getStore = vi.fn(async () => memoryStore() as Store);
    const result = await verdictViewFor(KEY, { ...deps(memoryStore()), getStore, canBrowse: async () => false });
    expect(result).toEqual({ kind: 'denied' });
    expect(getStore).not.toHaveBeenCalled();
  });

  it('denies a malformed key without asking Jira', async () => {
    const canBrowse = vi.fn(async () => true);
    expect(await verdictViewFor('shop 142; drop', { ...deps(memoryStore()), canBrowse })).toEqual({ kind: 'denied' });
    expect(canBrowse).not.toHaveBeenCalled();
  });

  it('hides a cause Jira link the user cannot open', async () => {
    const env = cause('c-env', 'environment_change', [TSC], { jiraKey: 'OPS-9' });
    const store = await world([[run('4419'), [TSC]]], [env]);
    const v = await view(store, { visibleIssueKeys: async () => new Set() });
    expect(v.causes?.[0]).toMatchObject({ jiraKey: null, jiraUrl: null });
  });

  it('gives each cause its own evidence line when the run has two, and the worst verdict wins', async () => {
    const store = await world(
      [[run('4419'), [TSC, JEST]], [mainRun('4412', '09:58'), [TSC]]],
      [cause('c-tsc', 'code_regression', [TSC]), cause('c-jest', 'unsure', [JEST])],
    );
    const v = await view(store);
    expect(v.verdict).toBe('possibly_yours');
    expect(v.evidenceText).toContain('1 of 2 failures also happened on main.');
    const byTitle = Object.fromEntries((v.causes ?? []).map((c) => [c.title, c.evidenceText]));
    expect(byTitle['Title c-tsc']).toBe('Also failed on main at 09:58 (run 4412), before your PR was opened.');
    expect(byTitle['Title c-jest']).toBe("First failed on your commit b7d8e9f at 10:12. Not seen anywhere your change can't be.");
  });
});

describe('verdictViewFor: the PR-open time from the graph (design 6.7)', () => {
  // Bitbucket-like: a PR number but no PR-open time, and no branch shas, so only main_before_pr could clear it.
  const branch = (): RunRecord => run('4419', { prOpenedAt: null, branchShas: [] });
  const setup = () => world([[branch(), [TSC]], [mainRun('4412', '09:58'), [TSC]]], [cause('c-tsc', 'unsure', [TSC])]);

  it('stores a found time, recomputes from stored rows and shows the new verdict at once', async () => {
    const store = await setup();
    expect((await store.latestVerdict(KEY))?.verdict).toBe('possibly_yours');
    const graph = vi.fn(async () => at('10:00'));
    const v = await view(store, { prOpenedFromGraph: graph });
    expect(graph).toHaveBeenCalledWith(KEY, 'SHOP-142-retry', 51);
    expect(v.verdict).toBe('not_yours');
    expect(v.evidenceText).toBe('Also failed on main at 09:58 (run 4412), before your PR was opened.');
    expect((await store.latestVerdict(KEY))?.verdict).toBe('not_yours');
    expect((await store.runs({ workItemKey: KEY }))[0].prOpenedAt).toBe(at('10:00'));
  });

  it('keeps the stored verdict when the graph finds nothing or fails', async () => {
    for (const graph of [async () => null, async () => { throw new Error('graph down'); }, async () => 'not a time']) {
      const store = await setup();
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const v = await view(store, { prOpenedFromGraph: graph });
      spy.mockRestore();
      expect(v.verdict).toBe('possibly_yours');
      expect((await store.runs({ workItemKey: KEY }))[0].prOpenedAt ?? null).toBeNull();
    }
  });

  it('gives up after the 2 s timeout and keeps the stored verdict', async () => {
    const store = await setup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pending = view(store, { prOpenedFromGraph: () => new Promise<string | null>(() => {}) });
      await vi.advanceTimersByTimeAsync(GRAPH_READ_TIMEOUT_MS);
      expect((await pending).verdict).toBe('possibly_yours');
    } finally {
      vi.useRealTimers();
    }
  });

  it('never asks the graph when the run already has its PR-open time', async () => {
    const store = await world([[run('4419'), [TSC]]], [cause('c-tsc', 'unsure', [TSC])]);
    const graph = vi.fn(async () => at('10:00'));
    await view(store, { prOpenedFromGraph: graph });
    expect(graph).not.toHaveBeenCalled();
  });
});

describe('getVerdict resolver', () => {
  afterEach(() => vi.restoreAllMocks());

  const call = (d: VerdictDeps, payload: unknown, context: unknown) =>
    createVerdictResolver(() => d).getDefinitions()({ call: { functionKey: 'getVerdict', payload }, context } as never);

  it('reads the key from extension.issue.key, not from the payload', async () => {
    const store = await world([[run('4419'), [TSC]]], [cause('c-tsc', 'unsure', [TSC])]);
    const canBrowse = vi.fn(async () => true);
    const v = (await call({ ...deps(store), canBrowse }, { issueKey: 'OTHER-1' }, { extension: { issue: { key: KEY } } })) as VerdictView;
    expect(canBrowse).toHaveBeenCalledWith(KEY);
    expect(v.verdict).toBe('possibly_yours');
  });

  it('returns nothing but state none to a user without browse permission', async () => {
    const store = await world([[run('4419'), [TSC]]], [cause('c-tsc', 'unsure', [TSC])]);
    const v = await call({ ...deps(store), canBrowse: async () => false }, {}, { extension: { issue: { key: KEY } } });
    expect(v).toEqual({ state: 'none' });
  });

  it('rejects with a plain code, never the raw error, and logs the details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...deps(memoryStore()), getStore: async () => { throw new Error('SQL_EXECUTION_ERROR secret detail'); } };
    await expect(call(broken, {}, { extension: { issue: { key: KEY } } })).rejects.toThrow(/^verdict_unavailable$/);
    expect(log).toHaveBeenCalled();
  });

  it('finds the issue key in each context shape', () => {
    expect(issueKeyFromContext({ extension: { issue: { key: 'shop-1' } } })).toBe('SHOP-1');
    expect(issueKeyFromContext({ jira: { issueKey: 'SHOP-2' } })).toBe('SHOP-2');
    expect(issueKeyFromContext({})).toBeNull();
  });
});
