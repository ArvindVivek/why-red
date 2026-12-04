// STATUS known gap: inline ingest stores the run row before it processes the run, so a crash between the two left
// that run stored but never processed, and the retried step skipped it as a duplicate. A retry now reprocesses it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Store } from '../../src/contracts';
import type { JobStep } from '../../src/kit';
import { setKitRuntime } from '../../src/kitAdapter';
import { rulesOnlyCauseAi } from '../../src/ai/rulesOnlyCauseAi';
import { ingestPayload } from '../../src/ingest/ingestPayload';
import { registerProcessRun } from '../../src/jobs/processRun';
import { registerSeedJobs, SEED_JOB } from '../../src/seed/seedJob';
import { loadWeek } from '../../src/seed/weeks';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { memoryStore } from '../../src/store/memoryStore';
import { makeFakeKit } from '../jira/fakeStore';
import { makeFakeJobs } from '../jobs/fakeJobs';
import { livePayload, TSC_LOG } from '../ingest/payloads';
import { memoryKv, SEED_LEAD, seedHarness } from './seedHarness';

const WEEK_A = loadWeek('A')!;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

/** A store whose insertFailures throws once, for the nth call: a crash after the run row is stored. */
function crashingStore(store: Store, crashOnCall: number): Store {
  let calls = 0;
  return new Proxy(store, {
    get: (target, name, receiver) =>
      name === 'insertFailures'
        ? async (list: Parameters<Store['insertFailures']>[0]) => {
          calls += 1;
          if (calls === crashOnCall) throw new Error('crash between insert and processing');
          return target.insertFailures(list);
        }
        : Reflect.get(target, name, receiver),
  });
}

describe('inline ingest after a crash', () => {
  it('a retry reprocesses a run that was stored but never processed', async () => {
    const base = memoryStore();
    const store = crashingStore(base, 1);
    const p = livePayload({ runId: '7001', status: 'failed', logTail: TSC_LOG });
    const ai = rulesOnlyCauseAi();
    await expect(ingestPayload(p, 'weekA', { store, inline: { ai } })).rejects.toThrow(/crash/);
    expect(await base.runs({})).toHaveLength(1);
    expect(await base.failures({})).toHaveLength(0);

    const out = await ingestPayload(p, 'weekA', { store, inline: { ai, retry: true } });
    expect(out.status).toBe('processed');
    expect(await base.runs({})).toHaveLength(1);
    expect(await base.failures({})).toHaveLength(1);
    expect(await base.causes()).toHaveLength(1);
  });

  it('a first try still reports a stored run as a duplicate and does not process it again', async () => {
    const store = memoryStore();
    const p = livePayload({ runId: '7002', status: 'failed', logTail: TSC_LOG });
    const ai = rulesOnlyCauseAi();
    expect((await ingestPayload(p, 'weekA', { store, inline: { ai } })).status).toBe('processed');
    expect((await ingestPayload(p, 'weekA', { store, inline: { ai } })).status).toBe('duplicate');
  });

  it('a seed chunk that crashes once ends with the same causes and issues as a clean load', async () => {
    const clean = seedHarness();
    await clean.seed('A');
    const want = (await clean.store.causes()).map((c) => [c.id, [...c.signatureHashes].sort(), c.jiraKey !== null]).sort();
    setKitRuntime(null);

    const base = memoryStore();
    // The 5th failing run of the week crashes on its first try, inside chunk 1.
    const store = crashingStore(base, 5);
    const jira = makeFakeKit();
    const jobs = makeFakeJobs();
    setKitRuntime({
      ...jira.runtime, ...jobs.runtime,
      async ensureProject(key) { return { id: '10000', key }; },
    });
    const deps = { getStore: async () => store, getSettings: async () => DEFAULT_SETTINGS, getCauseAi: () => rulesOnlyCauseAi() };
    registerProcessRun(deps);
    registerSeedJobs({ ...deps, kv: memoryKv() });
    const steps = jobs.types.get(SEED_JOB) as JobStep<unknown, unknown>[];
    const { jobId } = await jobs.runtime.enqueue!(SEED_JOB, { week: 'A', lead: SEED_LEAD }, 'seed:A:retry');
    const payload = jobs.jobs.find((j) => j.id === jobId)!.payload;
    const ctx = (step: number, state: unknown, attempt: number) =>
      ({ jobId, payload, state, step, attempt, progress: async () => undefined });

    let state = await steps[0].run(ctx(0, undefined, 1));
    await expect(steps[1].run(ctx(1, state, 1))).rejects.toThrow(/crash/);
    state = await steps[1].run(ctx(1, state, 2));
    for (let s = 2; s < steps.length; s++) state = await steps[s].run(ctx(s, state, 1));

    expect((state as { processed: number }).processed).toBe(WEEK_A.payloads.length);
    expect(await base.runs({})).toHaveLength(WEEK_A.payloads.length);
    const got = (await base.causes()).map((c) => [c.id, [...c.signatureHashes].sort(), c.jiraKey !== null]).sort();
    expect(got).toEqual(want);
    expect([...jira.kitState.issues.values()].filter((v) => v.fields.issueType === 'Bug')).toHaveLength(5);
  });
});
