// The Store contract (src/contracts.ts): only what the interface promises, so memoryStore and sqlStore (WP-F1)
// run the same suite. Results are compared as sets where the contract promises no order.
import { describe, expect, it } from 'vitest';
import type { Cause, FailureRecord, RunRecord, Store, Verdict } from '../../src/contracts';

export function contractRun(id: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id, idemKey: `idem:${id}`, workItemKey: null, source: 'weekA', receivedAt: '2026-11-20T10:00:00.000Z',
    ci: 'seed', repo: 'shop-web', branch: 'main', defaultBranch: 'main', sha: 'a'.repeat(40), branchShas: [],
    job: 'build', attempt: 1, runId: id, runUrl: `https://ci.example/${id}`, runnerImage: 'ubuntu-24.04',
    status: 'failed', startedAt: '2026-11-20T10:00:00.000Z', prNumber: null, prOpenedAt: null, ...over,
  };
}

export function contractFailure(id: string, runId: string, signatureHash: string): FailureRecord {
  return {
    id, runId, testName: null, errorLine: `boom ${signatureHash}`, patternClass: 'other', frames: [],
    excerpt: `boom ${signatureHash}`, signatureHash,
  };
}

export function contractCause(id: string, over: Partial<Cause> = {}): Cause {
  return {
    id, kind: 'unsure', kindEvidence: '', title: `Cause ${id}`, titleSource: 'rules', state: 'open', jiraKey: null,
    firstSeenAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z', firstBadSha: null,
    fixedSha: null, signatureHashes: [], joins: [], failureCount: 1, repoCount: 1, dayCount: 1,
    lastCommentEventAt: null, version: 0, simulated: false, ...over,
  };
}

export function contractVerdict(runId: string, workItemKey: string, over: Partial<Verdict> = {}): Verdict {
  return {
    runId, workItemKey, verdict: 'possibly_yours', evidenceType: null, evidenceRunId: null, evidenceText: 'x',
    nextStep: 'y', causeIds: [], computedAt: '2026-11-20T10:00:00.000Z', ...over,
  };
}

const ids = (rows: { id: string }[]): string[] => rows.map((r) => r.id).sort();

export function storeContract(name: string, make: () => Promise<Store>): void {
  describe(`Store contract: ${name}`, () => {
    it('inserts a run once and reports a duplicate idemKey', async () => {
      const s = await make();
      expect(await s.insertRun(contractRun('r1'))).toEqual({ inserted: true });
      expect(await s.insertRun(contractRun('r1-again', { idemKey: 'idem:r1' }))).toEqual({ inserted: false });
      expect(ids(await s.runs({}))).toEqual(['r1']);
    });

    it('filters runs by repo, branch, work item and since, combined', async () => {
      const s = await make();
      await s.insertRun(contractRun('a', { repo: 'shop-web', branch: 'main' }));
      await s.insertRun(contractRun('b', { repo: 'shop-web', branch: 'feature/SHOP-1-x', workItemKey: 'SHOP-1',
        startedAt: '2026-11-21T10:00:00.000Z' }));
      await s.insertRun(contractRun('c', { repo: 'billing', branch: 'feature/SHOP-1-x', workItemKey: 'SHOP-1',
        startedAt: '2026-11-22T10:00:00.000Z' }));
      expect(ids(await s.runs({ repo: 'shop-web' }))).toEqual(['a', 'b']);
      expect(ids(await s.runs({ branch: 'feature/SHOP-1-x' }))).toEqual(['b', 'c']);
      expect(ids(await s.runs({ workItemKey: 'SHOP-1' }))).toEqual(['b', 'c']);
      expect(ids(await s.runs({ since: '2026-11-21T10:00:00.000Z' }))).toEqual(['b', 'c']);
      expect(ids(await s.runs({ repo: 'shop-web', workItemKey: 'SHOP-1' }))).toEqual(['b']);
    });

    it('filters runs by a signature their failures carry', async () => {
      const s = await make();
      await s.insertRun(contractRun('a'));
      await s.insertRun(contractRun('b', { idemKey: 'idem:b' }));
      await s.insertFailures([contractFailure('a#0', 'a', 'sig1'), contractFailure('b#0', 'b', 'sig2')]);
      expect(ids(await s.runs({ signatureHash: 'sig1' }))).toEqual(['a']);
    });

    it('stores failures and filters them by run, signature and cause', async () => {
      const s = await make();
      await s.insertRun(contractRun('a'));
      await s.insertRun(contractRun('b'));
      await s.insertFailures([contractFailure('a#0', 'a', 'sig1'), contractFailure('a#1', 'a', 'sig2'),
        contractFailure('b#0', 'b', 'sig2')]);
      expect(ids(await s.failures({}))).toEqual(['a#0', 'a#1', 'b#0']);
      expect(ids(await s.failures({ runId: 'a' }))).toEqual(['a#0', 'a#1']);
      expect(ids(await s.failures({ signatureHash: 'sig2' }))).toEqual(['a#1', 'b#0']);
      await s.upsertCause(contractCause('c1', { signatureHashes: ['sig1'] }));
      expect(ids(await s.failures({ causeId: 'c1' }))).toEqual(['a#0']);
      expect(ids(await s.failures({ runId: 'b', signatureHash: 'sig1' }))).toEqual([]);
    });

    it('round-trips a failure exactly', async () => {
      const s = await make();
      await s.insertRun(contractRun('a'));
      const f: FailureRecord = { id: 'a#0', runId: 'a', testName: 'tests/test_tax.py::test_round',
        errorLine: 'AssertionError: assert 1.05 == 1.04', patternClass: 'assertion', frames: ['billing/tax.py'],
        excerpt: 'E   AssertionError', signatureHash: 'sig9' };
      await s.insertFailures([f]);
      expect(await s.failures({ runId: 'a' })).toEqual([f]);
    });

    it('finds a cause by any of its signatures, and null for an unknown one', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1', { signatureHashes: ['sig1', 'sig2'] }));
      expect((await s.causeBySignature('sig2'))?.id).toBe('c1');
      expect(await s.causeBySignature('nope')).toBeNull();
    });

    it('bumps version on every upsert', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      const v1 = (await s.causes())[0].version;
      await s.upsertCause({ ...contractCause('c1'), title: 'Renamed' });
      const [after] = await s.causes();
      expect(after.title).toBe('Renamed');
      expect(after.version).toBeGreaterThan(v1);
    });

    it('filters causes by state', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1', { state: 'open' }));
      await s.upsertCause(contractCause('c2', { state: 'banner', kind: 'outside_outage' }));
      expect(ids(await s.causes({ state: 'banner' }))).toEqual(['c2']);
      expect(ids(await s.causes())).toEqual(['c1', 'c2']);
    });

    it('lists a cause as graph-stale until its current version is synced', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      await s.upsertCause(contractCause('c2'));
      expect(ids(await s.causes({ staleGraph: true }))).toEqual(['c1', 'c2']);
      const c1 = (await s.causes()).find((c) => c.id === 'c1') as Cause;
      await s.markGraphSynced('c1', c1.version);
      expect(ids(await s.causes({ staleGraph: true }))).toEqual(['c2']);
      await s.upsertCause({ ...c1, title: 'Changed' });
      expect(ids(await s.causes({ staleGraph: true }))).toEqual(['c1', 'c2']);
    });

    it('makes every cause graph-stale again after resetGraphSync', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      const c1 = (await s.causes())[0];
      await s.markGraphSynced('c1', c1.version);
      expect(await s.causes({ staleGraph: true })).toEqual([]);
      await s.resetGraphSync();
      expect(ids(await s.causes({ staleGraph: true }))).toEqual(['c1']);
    });

    it('grants claimJiraCreate exactly once, even to concurrent callers', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      const claims = await Promise.all(Array.from({ length: 8 }, () => s.claimJiraCreate('c1')));
      expect(claims.filter(Boolean)).toHaveLength(1);
      expect(await s.claimJiraCreate('c1')).toBe(false);
    });

    it('keeps the claim closed after a created key, and stores the key', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      expect(await s.claimJiraCreate('c1')).toBe(true);
      await s.setJiraKey('c1', 'SHOP-200', 'created');
      expect((await s.causes())[0].jiraKey).toBe('SHOP-200');
      expect(await s.claimJiraCreate('c1')).toBe(false);
    });

    it('reopens the claim after a failed create', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      expect(await s.claimJiraCreate('c1')).toBe(true);
      await s.setJiraKey('c1', null, 'failed');
      expect((await s.causes())[0].jiraKey).toBeNull();
      expect(await s.claimJiraCreate('c1')).toBe(true);
    });

    it('returns the verdict of the latest run of a work item', async () => {
      const s = await make();
      await s.insertRun(contractRun('r1', { workItemKey: 'SHOP-1', branch: 'feature/SHOP-1',
        startedAt: '2026-11-20T10:00:00.000Z' }));
      await s.insertRun(contractRun('r2', { workItemKey: 'SHOP-1', branch: 'feature/SHOP-1',
        startedAt: '2026-11-20T11:00:00.000Z' }));
      await s.putVerdict(contractVerdict('r2', 'SHOP-1', { verdict: 'not_yours' }));
      await s.putVerdict(contractVerdict('r1', 'SHOP-1', { verdict: 'possibly_yours' }));
      expect((await s.latestVerdict('SHOP-1'))?.runId).toBe('r2');
      expect(await s.latestVerdict('SHOP-9')).toBeNull();
    });

    it('replaces the verdict of a run when it is put again', async () => {
      const s = await make();
      await s.insertRun(contractRun('r1', { workItemKey: 'SHOP-1', branch: 'feature/SHOP-1' }));
      await s.putVerdict(contractVerdict('r1', 'SHOP-1', { verdict: 'possibly_yours' }));
      const later = contractVerdict('r1', 'SHOP-1', { verdict: 'not_yours', evidenceType: 'main_before_pr',
        evidenceRunId: 'r0', computedAt: '2026-11-20T12:00:00.000Z' });
      await s.putVerdict(later);
      expect(await s.latestVerdict('SHOP-1')).toEqual(later);
    });

    it('sets the cause comment baseline from logComment', async () => {
      const s = await make();
      await s.upsertCause(contractCause('c1'));
      await s.logComment('c1', '2026-11-20T12:00:00.000Z', 3);
      expect((await s.causes())[0].lastCommentEventAt).toBe('2026-11-20T12:00:00.000Z');
    });

    it('removes one source: its runs, their failures and the causes left with none', async () => {
      const s = await make();
      await s.insertRun(contractRun('a', { source: 'weekA' }));
      await s.insertRun(contractRun('b', { source: 'weekA' }));
      await s.insertRun(contractRun('l', { source: 'live' }));
      await s.insertFailures([contractFailure('a#0', 'a', 'sigA'), contractFailure('b#0', 'b', 'sigA'),
        contractFailure('l#0', 'l', 'sigL')]);
      await s.upsertCause(contractCause('cA', { signatureHashes: ['sigA'] }));
      await s.upsertCause(contractCause('cL', { signatureHashes: ['sigL'] }));
      expect(await s.removeSource('weekA')).toBe(2);
      expect(ids(await s.runs({}))).toEqual(['l']);
      expect(ids(await s.failures({}))).toEqual(['l#0']);
      expect(ids(await s.causes())).toEqual(['cL']);
      expect(await s.removeSource('weekA')).toBe(0);
    });

    it('also sweeps failures whose run is gone, so they keep no cause', async () => {
      const s = await make();
      await s.insertRun(contractRun('l', { source: 'live' }));
      await s.insertFailures([contractFailure('l#0', 'l', 'sigL'), contractFailure('x#0', 'gone', 'sigX')]);
      await s.upsertCause(contractCause('cL', { signatureHashes: ['sigL'] }));
      await s.upsertCause(contractCause('cX', { signatureHashes: ['sigX'] }));
      await s.removeSource('weekA');
      expect(ids(await s.failures({}))).toEqual(['l#0']);
      expect(ids(await s.causes())).toEqual(['cL']);
    });

    it('also removes the listed runs of another source, and keeps the rest', async () => {
      const s = await make();
      await s.insertRun(contractRun('a', { source: 'weekA' }));
      await s.insertRun(contractRun('old', { source: 'live' }));
      await s.insertRun(contractRun('l', { source: 'live' }));
      expect(await s.removeSource('weekA', ['old', 'missing'])).toBe(2);
      expect(ids(await s.runs({}))).toEqual(['l']);
      expect(await s.insertRun(contractRun('old', { source: 'weekA' }))).toEqual({ inserted: true });
    });

    it('lets a removed run be ingested again', async () => {
      const s = await make();
      await s.insertRun(contractRun('a', { source: 'weekA' }));
      await s.removeSource('weekA');
      expect(await s.insertRun(contractRun('a', { source: 'weekA' }))).toEqual({ inserted: true });
    });

    it('fills a missing PR-open time only, and counts the rows it changed', async () => {
      const s = await make();
      await s.insertRun(contractRun('a', { prNumber: 7, prOpenedAt: null }));
      await s.insertRun(contractRun('b', { prNumber: 7, prOpenedAt: '2026-11-19T09:00:00.000Z' }));
      await s.insertRun(contractRun('c', { prNumber: 8, prOpenedAt: null }));
      await s.insertRun(contractRun('d', { repo: 'billing', prNumber: 7, prOpenedAt: null }));
      expect(await s.setPrOpenedAt('shop-web', 7, '2026-11-20T09:00:00.000Z')).toBe(1);
      const byId = new Map((await s.runs({})).map((r) => [r.id, r.prOpenedAt]));
      expect(byId.get('a')).toBe('2026-11-20T09:00:00.000Z');
      expect(byId.get('b')).toBe('2026-11-19T09:00:00.000Z');
      expect(byId.get('c') ?? null).toBeNull();
      expect(byId.get('d') ?? null).toBeNull();
      expect(await s.setPrOpenedAt('shop-web', 7, '2026-11-21T09:00:00.000Z')).toBe(0);
    });

    it('returns copies, so changing a returned row never changes the store', async () => {
      const s = await make();
      await s.insertRun(contractRun('a'));
      await s.upsertCause(contractCause('c1', { signatureHashes: ['sig1'] }));
      (await s.runs({}))[0].repo = 'changed';
      (await s.causes())[0].signatureHashes.push('sig2');
      expect((await s.runs({}))[0].repo).toBe('shop-web');
      expect((await s.causes())[0].signatureHashes).toEqual(['sig1']);
    });
  });
}
