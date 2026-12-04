import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { BRAND } from '../../src/brand';
import { ingestPayload } from '../../src/ingest/ingestPayload';
import { sendOneMore } from '../../src/seed/oneMore';
import { SEED_GEN_KV, SEED_KEYS_KV, UNSEED_JOB, seedGeneration, unseedIdemKey } from '../../src/seed/unseed';
import { livePayload } from '../ingest/payloads';
import { seedHarness } from './seedHarness';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

async function unseed(h: ReturnType<typeof seedHarness>) {
  const { jobId } = await h.jobs.runtime.enqueue!(UNSEED_JOB, {}, `unseed:${h.jobs.jobs.length}`);
  return h.jobs.run(jobId) as Promise<{ removed: number; rows: number }>;
}

describe('sc.unseed', () => {
  it('removes only the weekA and weekB rows; live builds and their failures stay', async () => {
    const h = seedHarness();
    await h.seed('A');
    await ingestPayload(livePayload({ runId: '9001' }), 'live', { store: h.store });
    const live = (await h.store.runs({})).filter((r) => r.source === 'live');
    expect(live).toHaveLength(1);
    const liveFailures = await h.store.failures({ runId: live[0].id });

    const out = await unseed(h);
    const left = await h.store.runs({});
    expect(left.map((r) => r.id)).toEqual([live[0].id]);
    expect(await h.store.failures({ runId: live[0].id })).toEqual(liveFailures);
    expect(out.rows).toBe(243);
  });

  it('asks the kit to delete everything under the seed tag, and forgets the work item keys', async () => {
    const h = seedHarness();
    await h.seed('A');
    expect(h.kv.data.get(SEED_KEYS_KV)).toBeTruthy();
    const out = await unseed(h);
    expect(h.removals).toEqual([BRAND.seedTag]);
    expect(out.removed).toBeGreaterThanOrEqual(15);
    expect(h.jira.kitState.issues.size).toBe(0);
    expect(h.kv.data.has(SEED_KEYS_KV)).toBe(false);
  });

  it('a double click on Remove enqueues one unseed; the next removal after a reload is a new job', async () => {
    const h = seedHarness();
    await h.seed('A');
    const first = await h.jobs.runtime.enqueue!(UNSEED_JOB, {}, await unseedIdemKey(h.kv));
    const again = await h.jobs.runtime.enqueue!(UNSEED_JOB, {}, await unseedIdemKey(h.kv));
    expect(again.jobId).toBe(first.jobId);
    expect(h.jobs.jobs.filter((j) => j.type === UNSEED_JOB)).toHaveLength(1);
    await h.jobs.run(first.jobId);
    await h.seed('A');
    const next = await h.jobs.runtime.enqueue!(UNSEED_JOB, {}, await unseedIdemKey(h.kv));
    expect(next.jobId).not.toBe(first.jobId);
    expect(h.jobs.jobs.filter((j) => j.type === UNSEED_JOB)).toHaveLength(2);
  });

  it('bumps the seed generation so the next "Load sample week" is a new job, and loading again works', async () => {
    const h = seedHarness();
    expect(await seedGeneration(h.kv)).toBe(0);
    await h.seed('A');
    await unseed(h);
    expect(h.kv.data.get(SEED_GEN_KV)).toBe(1);
    await h.seed('A');
    expect((await h.store.runs({})).length).toBe(243);
    expect([...h.jira.kitState.issues.keys()].filter((k) => k.startsWith('sc-wi-'))).toHaveLength(10);
  });

  // Seen live 2026-12-04: "Send one more failure" is a live build, so its run kept the tsc cause through a removal,
  // still pointing at SHOP-12. The sample project was deleted, the reload skipped the cause (it had a key), and Jira
  // gave SHOP-12 to a different Bug, so the card linked the wrong issue and only 4 of 5 Bugs were filed.
  it('forgets the sample issue of a cause a live build keeps, so the next load files it again', async () => {
    const h = seedHarness();
    await h.seed('A');
    expect((await sendOneMore({ getStore: async () => h.store, kv: h.kv })).ok).toBe(true);
    await h.jobs.run(h.jobs.jobs.at(-1)!.id); // the queued processRun, like the web trigger's
    const tsc = (await h.store.causes()).find((c) => /tsc/.test(c.title ?? ''));
    expect(tsc?.jiraKey).toMatch(/^SHOP-/);

    await unseed(h);
    const [kept] = await h.store.causes();
    expect(kept.id).toBe(tsc!.id);
    expect(kept.jiraKey).toBeNull();

    await h.seed('A');
    const refiled = (await h.store.causes()).find((c) => c.id === tsc!.id);
    expect(refiled?.jiraKey).toMatch(/^SHOP-/);
    expect((await h.store.causes()).filter((c) => c.jiraKey).length).toBe(5);
  });
});
