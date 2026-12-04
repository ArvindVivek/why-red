import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { BRAND } from '../../src/brand';
import { ingestPayload } from '../../src/ingest/ingestPayload';
import { ONE_MORE_MESSAGES, sendOneMore } from '../../src/seed/oneMore';
import { rewriteKeys } from '../../src/seed/rewriteKeys';
import { oneMorePayload } from '../../src/seed/weeks';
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

  /** A real CI posts the same tsc failure as the sample: a live build that joins a sample cause. */
  async function liveTscBuild(h: ReturnType<typeof seedHarness>) {
    const keys = (h.kv.data.get(SEED_KEYS_KV) as { keys: Record<string, string> }).keys;
    // A real CI build with the one-more failure; its own run id keeps it apart from the legacy one-more row below.
    await ingestPayload(rewriteKeys({ ...oneMorePayload(), runId: '990001' }, keys), 'live', { store: h.store });
    await h.jobs.run(h.jobs.jobs.at(-1)!.id); // the queued processRun, like the web trigger's
  }

  // Seen live 2026-12-04: a live build kept the tsc cause through a removal, still pointing at SHOP-12. The sample
  // project was deleted, the reload skipped the cause (it had a key), and Jira gave SHOP-12 to a different Bug, so
  // the card linked the wrong issue and only 4 of 5 Bugs were filed.
  it('forgets the sample issue of a cause a live build keeps, so the next load files it again', async () => {
    const h = seedHarness();
    await h.seed('A');
    await liveTscBuild(h);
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

  // Seen live 2026-12-04: after a Remove, the kept tsc card still said "42 failures · 3 repos · 3 days" over 1 build.
  it('counts a kept cause again from the builds that remain', async () => {
    const h = seedHarness();
    await h.seed('A');
    await liveTscBuild(h);
    const before = (await h.store.causes()).find((c) => /tsc/.test(c.title ?? ''))!;
    expect(before.failureCount).toBeGreaterThan(1);

    await unseed(h);
    const [kept] = await h.store.causes();
    const live = (await h.store.runs({})).filter((r) => r.source === 'live');
    expect(live).toHaveLength(1);
    expect(kept).toMatchObject({ failureCount: 1, repoCount: 1, dayCount: 1, firstSeenAt: live[0].startedAt });
  });

  // Seen live 2026-12-04: a card read "0 failures" after a Remove. "Send one more failure" stores its run and queues
  // sc.processRun; the kit queue can hold that job for minutes. A Remove in between deleted the run, then the job
  // (whose store reports the run as inserted, adoptingStore) wrote failures for a run that no longer existed and
  // a cause counted from no builds. The next Remove kept that cause, because its orphan failures still named it.
  it('a build processed after a Remove took its run leaves nothing behind: no orphan failures, no "0 failures" cause', async () => {
    const h = seedHarness();
    await h.seed('A');
    expect((await sendOneMore({ getStore: async () => h.store, kv: h.kv })).ok).toBe(true);
    const queued = h.jobs.jobs.at(-1)!;

    await unseed(h);
    await h.jobs.run(queued.id);
    expect(await h.store.runs({})).toEqual([]);
    expect(await h.store.failures({})).toEqual([]);

    // The live sequence: load again (the tsc cause takes the orphan's signature), then Remove again.
    await h.seed('A');
    await unseed(h);
    expect((await h.store.causes()).map((c) => c.failureCount)).toEqual([]);
  });

  it('a Remove sweeps failures whose build is gone, so an orphan left by an earlier version keeps no cause', async () => {
    const h = seedHarness();
    await h.seed('A');
    const tsc = (await h.store.causes()).find((c) => /tsc/.test(c.title ?? ''))!;
    const [one] = await h.store.failures({ signatureHash: tsc.signatureHashes[0] });
    await h.store.insertFailures([{ ...one, id: `${one.id}-orphan`, runId: 'weekA:gone' }]);

    await unseed(h);
    expect(await h.store.failures({})).toEqual([]);
    expect(await h.store.causes()).toEqual([]);
  });

  it('"Send one more failure" is sample data: a Remove takes it, and it can be sent again after a reload', async () => {
    const h = seedHarness();
    const send = () => sendOneMore({ getStore: async () => h.store, kv: h.kv });
    await h.seed('A');
    expect((await send()).ok).toBe(true);
    await h.jobs.run(h.jobs.jobs.at(-1)!.id);

    await unseed(h);
    expect(await h.store.runs({})).toEqual([]);
    expect(await h.store.causes()).toEqual([]);

    await h.seed('A');
    expect(await send()).toEqual({ ok: true, message: ONE_MORE_MESSAGES.sent });
  });

  // Seen live 2026-12-04: the one-more build an earlier version stored as 'live' kept its idem key, so the same build
  // sent as sample data was "already sent" forever. A Remove takes that legacy row too.
  it('a Remove also takes the one-more build an earlier version stored as live, so it can be sent again', async () => {
    const h = seedHarness();
    const send = () => sendOneMore({ getStore: async () => h.store, kv: h.kv });
    await h.seed('A');
    const keys = (h.kv.data.get(SEED_KEYS_KV) as { keys: Record<string, string> }).keys;
    await ingestPayload(rewriteKeys(oneMorePayload(), keys), 'live', { store: h.store });
    expect(await send()).toEqual({ ok: false, message: ONE_MORE_MESSAGES.again });

    await unseed(h);
    expect(await h.store.runs({})).toEqual([]);
    await h.seed('A');
    expect(await send()).toEqual({ ok: true, message: ONE_MORE_MESSAGES.sent });
  });
});
