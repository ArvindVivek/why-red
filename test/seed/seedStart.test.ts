// Live bring-up, 2026-12-04. Two seed-start bugs found on the build site:
// 1. The kit's ensureProject reads the clicker with asUser, which fails in a queue consumer (401 AUTH_TYPE_UNAVAILABLE),
//    so the project is now made in the resolver, inside the seed tag, before the job starts.
// 2. A failed seed job kept its idempotency key, so every later "Load sample week" returned the dead job.
import { afterEach, describe, expect, it } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { enqueueSeed, ensureSampleProject, SEED_LAST_KV } from '../../src/seed/seedJob';
import { SAMPLE_KEY_PREFIX } from '../../src/seed/rewriteKeys';
import { BRAND } from '../../src/brand';
import { memoryKv } from './seedHarness';

afterEach(() => setKitRuntime(null));

function fakeJobs(statuses: Record<string, string>) {
  const keys: string[] = [];
  return {
    keys,
    jobStatus: async (jobId: string) => statuses[jobId] ?? 'failed',
    enqueue: async (key: string) => {
      keys.push(key);
      return { jobId: `job-${keys.length}` };
    },
  };
}

describe('ensureSampleProject', () => {
  it('makes the sample project inside the seed tag', async () => {
    const calls: string[] = [];
    const tags: string[] = [];
    setKitRuntime({
      async withSeedTag(tag, fn) { tags.push(tag); return fn(); },
      async ensureProject(key) { calls.push(key); return { id: '10000', key }; },
    });
    await ensureSampleProject();
    expect(calls).toEqual([SAMPLE_KEY_PREFIX]);
    expect(tags).toEqual([BRAND.seedTag]);
  });
});

describe('enqueueSeed', () => {
  it('uses the plain key the first time and remembers the job', async () => {
    const kv = memoryKv();
    const jobs = fakeJobs({});
    expect(await enqueueSeed('seed:A:i1', { kv, ...jobs })).toEqual({ jobId: 'job-1' });
    expect(jobs.keys).toEqual(['seed:A:i1']);
    expect(kv.data.get(SEED_LAST_KV)).toEqual({ base: 'seed:A:i1', tries: 0, jobId: 'job-1' });
  });

  it('keeps the same key while the last job is running or done, so a double click starts one job', async () => {
    const kv = memoryKv();
    const jobs = fakeJobs({ 'job-1': 'running', 'job-2': 'done' });
    await enqueueSeed('seed:A:i1', { kv, ...jobs });
    await enqueueSeed('seed:A:i1', { kv, ...jobs });
    await enqueueSeed('seed:A:i1', { kv, ...jobs });
    expect(jobs.keys).toEqual(['seed:A:i1', 'seed:A:i1', 'seed:A:i1']);
  });

  it('starts a fresh job with a new key after the last one failed', async () => {
    const kv = memoryKv();
    const jobs = fakeJobs({ 'job-2': 'running' });
    await enqueueSeed('seed:A:i1', { kv, ...jobs }); // job-1 fails (unknown ids read as failed)
    await enqueueSeed('seed:A:i1', { kv, ...jobs }); // job-2, running
    await enqueueSeed('seed:A:i1', { kv, ...jobs }); // same key as job-2
    expect(jobs.keys).toEqual(['seed:A:i1', 'seed:A:i1:try1', 'seed:A:i1:try1']);
  });

  it('starts counting again for a new base key (another week or seed generation)', async () => {
    const kv = memoryKv();
    const jobs = fakeJobs({});
    await enqueueSeed('seed:A:i1', { kv, ...jobs });
    await enqueueSeed('seed:A:i1', { kv, ...jobs });
    await enqueueSeed('seed:A:i1:1', { kv, ...jobs });
    expect(jobs.keys).toEqual(['seed:A:i1', 'seed:A:i1:try1', 'seed:A:i1:1']);
  });
});
