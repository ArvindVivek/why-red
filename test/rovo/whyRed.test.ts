import { describe, expect, it, vi } from 'vitest';
import type { Cause, FailureRecord, RunRecord, Store } from '../../src/contracts';
import { verdictFor } from '../../src/engine';
import type { VerdictView } from '../../src/resolverContracts';
import { memoryStore, type MemoryStore } from '../../src/store/memoryStore';
import { createVerdictResolver, type VerdictDeps } from '../../src/resolvers/verdictResolver';
import { answerFor, ASK_FOR_KEY, DENIED, messageFor, noBuilds, RUN_NOT_LINKED, RUN_NOT_SEEN, UNAVAILABLE } from '../../src/rovo/whyRed';

const at = (time: string): string => `2026-11-24T${time}:00.000Z`;
const sha = (seven: string): string => seven.padEnd(40, '0');
const KEY = 'SHOP-142';
const SIG = 'sig-tsc';

function run(runId: string, over: Partial<RunRecord> = {}): RunRecord {
  return {
    id: `run-${runId}`, idemKey: `idem-${runId}`, workItemKey: KEY, source: 'live', receivedAt: at('23:59'),
    ci: 'github', repo: 'acme/web', branch: 'SHOP-142-retry', defaultBranch: 'main', sha: sha('b7d8e9f'),
    branchShas: [sha('9f3e1c2'), sha('b7d8e9f')], prNumber: 51, prTarget: 'main', prState: 'open',
    prOpenedAt: at('10:05'), job: 'build', attempt: 1, runId, runUrl: `https://ci.example/run/${runId}`,
    runnerImage: null, status: 'failed', startedAt: at('10:12'), ...over,
  };
}

const CAUSE: Cause = {
  id: 'c-tsc', kind: 'code_regression', kindEvidence: '', title: 'Type error in app.ts', titleSource: 'rules',
  state: 'open', jiraKey: 'SHOP-201', firstSeenAt: at('09:00'), updatedAt: at('10:00'), firstBadSha: null,
  fixedSha: null, signatureHashes: [SIG], joins: [], failureCount: 2, repoCount: 1, dayCount: 1,
  lastCommentEventAt: null, version: 1, simulated: false,
};

/** The hero world: the branch run 4419 and main run 4412 both failed with one signature. */
async function hero(): Promise<MemoryStore> {
  const store = memoryStore();
  const runs = [run('4419'), run('4412', { branch: 'main', sha: sha('aaaaaaa'), branchShas: [], prNumber: null, prOpenedAt: null, workItemKey: null, startedAt: at('09:58') })];
  const failures: FailureRecord[] = runs.map((r) => ({ id: `${r.id}-f`, runId: r.id, testName: null, errorLine: 'error TS2322', patternClass: 'compile', frames: [], excerpt: '', signatureHash: SIG }));
  for (const r of runs) await store.insertRun(r);
  await store.insertFailures(failures);
  await store.upsertCause(CAUSE);
  const byRun = new Map(failures.map((f) => [f.runId, [f]]));
  await store.putVerdict(verdictFor(runs[0], runs, byRun, new Map([[SIG, CAUSE]])));
  return store;
}

function deps(store: Store, over: Partial<VerdictDeps> = {}): VerdictDeps {
  return {
    getStore: async () => store, canBrowse: async () => true, visibleIssueKeys: async (k) => new Set(k),
    jiraBase: async () => 'https://acme.atlassian.net', prOpenedFromGraph: async () => null, ...over,
  };
}

async function panel(d: VerdictDeps): Promise<VerdictView> {
  const handler = createVerdictResolver(() => d).getDefinitions();
  return (await handler({ call: { functionKey: 'getVerdict', payload: {} }, context: { extension: { issue: { key: KEY } } } } as never)) as VerdictView;
}

describe('whyRed Rovo action', () => {
  it('answers with exactly the panel evidence text for the same run (acceptance check 12)', async () => {
    const d = deps(await hero());
    const view = await panel(d);
    const answer = await answerFor({ issueKey: KEY }, d);
    expect(view.evidenceText).toBe('Also failed on main at 09:58 (run 4412), before your PR was opened.');
    expect(answer.evidenceText).toBe(view.evidenceText);
    expect(answer.headline).toBe(view.headline);
    expect(answer.nextStep).toBe(view.nextStep);
    expect(answer.evidenceRunUrl).toBe(view.evidenceRunUrl);
    expect(answer.message).toBe(messageFor(view));
    expect(answer.message.startsWith(`Not your change. ${view.evidenceText}`)).toBe(true);
    expect(answer.causes).toEqual([{ title: CAUSE.title, kindLabel: 'Broke on main', jiraKey: 'SHOP-201', evidenceText: view.evidenceText }]);
  });

  it('denies a user without browse permission and says nothing about the builds', async () => {
    const store = await hero();
    const getStore = vi.fn(async () => store as Store);
    const answer = await answerFor({ issueKey: KEY, accountId: 'someone-else' }, deps(store, { getStore, canBrowse: async () => false }));
    expect(answer).toMatchObject({ message: DENIED, verdict: null, evidenceText: null, causes: [] });
    expect(getStore).not.toHaveBeenCalled();
  });

  it('uses the work item in Jira context when no key is given, and lowercases are accepted', async () => {
    const d = deps(await hero());
    expect((await answerFor({ context: { jira: { issueKey: KEY } } }, d)).verdict).toBe('not_yours');
    expect((await answerFor({ issueKey: 'shop-142' }, d)).issueKey).toBe(KEY);
  });

  it('finds the work item from a CI run link, then runs the same browse check', async () => {
    const store = await hero();
    const canBrowse = vi.fn(async () => true);
    const answer = await answerFor({ runUrl: 'https://ci.example/run/4419' }, deps(store, { canBrowse }));
    expect(canBrowse).toHaveBeenCalledWith(KEY);
    expect(answer.verdict).toBe('not_yours');
    expect((await answerFor({ runUrl: 'https://ci.example/run/9999' }, deps(store))).message).toBe(RUN_NOT_SEEN);
    expect((await answerFor({ runUrl: 'https://ci.example/run/4412' }, deps(store))).message).toBe(RUN_NOT_LINKED);
  });

  it('asks for a key, and says no builds are linked for an empty work item', async () => {
    expect((await answerFor({}, deps(memoryStore()))).message).toBe(ASK_FOR_KEY);
    expect((await answerFor({ issueKey: 'SHOP-7' }, deps(memoryStore()))).message).toBe(noBuilds('SHOP-7'));
    expect((await answerFor({ issueKey: 'not a key' }, deps(memoryStore()))).message).toBe(DENIED);
  });

  it('never shows a raw error; the details go to the console', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const answer = await answerFor({ issueKey: KEY }, deps(memoryStore(), { getStore: async () => { throw new Error('SQL_EXECUTION_ERROR at row 3'); } }));
    expect(answer.message).toBe(UNAVAILABLE);
    expect(JSON.stringify(answer)).not.toContain('SQL');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
