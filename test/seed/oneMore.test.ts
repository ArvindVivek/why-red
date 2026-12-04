import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { flushDueComments } from '../../src/jobs/flushComments';
import type { ProcessRunState } from '../../src/jobs/processRun';
import { ONE_MORE_MESSAGES, sendOneMore } from '../../src/seed/oneMore';
import { SEED_KEYS_KV } from '../../src/seed/unseed';
import { oneMorePayload } from '../../src/seed/weeks';
import { seedHarness } from './seedHarness';

const NOW = Date.parse('2026-12-08T09:00:00Z');

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  setKitRuntime(null);
  vi.restoreAllMocks();
});

describe('Send one more failure', () => {
  it('asks for the sample week first when nothing is loaded', async () => {
    const h = seedHarness();
    expect(await sendOneMore({ getStore: async () => h.store, kv: h.kv })).toEqual({
      ok: false, message: ONE_MORE_MESSAGES.noSample,
    });
    expect(await h.store.runs({})).toHaveLength(0);
  });

  it('posts the tsc failure as sample data with the real key, then adds one comment and no new issue', async () => {
    const h = seedHarness();
    await h.seed('A');
    const issuesBefore = new Map(h.jira.kitState.issues);
    const commentsBefore = new Set(h.jira.kitState.comments.keys());
    await flushDueComments(h.store, new Date(NOW).toISOString(), { seeded: true }); // nothing else is pending
    expect(h.jira.kitState.comments.size).toBe(commentsBefore.size);

    const res = await sendOneMore({ getStore: async () => h.store, kv: h.kv, now: () => NOW });
    expect(res).toEqual({ ok: true, message: ONE_MORE_MESSAGES.sent });

    // It went through the queue like any web trigger post (one ingest path).
    const job = h.jobs.jobs.at(-1)!;
    expect(job.type).toBe('sc.processRun');
    await h.jobs.run(job.id);
    expect((job.state as ProcessRunState).creates).toEqual([]);
    expect(h.jira.kitState.issues).toEqual(issuesBefore);

    const run = (await h.store.runs({})).find((r) => r.runId === oneMorePayload().runId)!;
    const keys = (h.kv.data.get(SEED_KEYS_KV) as { keys: Record<string, string> }).keys;
    // Sample data, so "Remove sample data" takes it too; a sample run keeps its event time.
    expect(run).toMatchObject({ source: 'weekA', workItemKey: keys['SHOP-160'], receivedAt: oneMorePayload().startedAt });

    const flushed = await flushDueComments(h.store, new Date(NOW).toISOString());
    expect(flushed.posted).toBe(1);
    const added = [...h.jira.kitState.comments.entries()].filter(([k]) => !commentsBefore.has(k));
    expect(added).toHaveLength(1);
    // The comment lands on the tsc failure's existing issue.
    const failure = (await h.store.failures({ runId: run.id }))[0];
    const cause = (await h.store.causes()).find((c) => c.signatureHashes.includes(failure.signatureHash))!;
    expect(cause.jiraKey).not.toBeNull();
    const parent = [...h.jira.kitState.issues.entries()].find(([, v]) => v.key === cause.jiraKey)![0];
    expect(added[0][1].parent).toBe(parent);
  });

  it('a second click is a duplicate and posts nothing new', async () => {
    const h = seedHarness();
    await h.seed('A');
    await sendOneMore({ getStore: async () => h.store, kv: h.kv, now: () => NOW });
    const runs = (await h.store.runs({})).length;
    expect(await sendOneMore({ getStore: async () => h.store, kv: h.kv, now: () => NOW })).toEqual({
      ok: false, message: ONE_MORE_MESSAGES.again,
    });
    expect((await h.store.runs({})).length).toBe(runs);
  });
});
