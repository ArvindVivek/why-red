import { describe, expect, it } from 'vitest';
import { SAMPLE_JOB_KV, startSampleJob, type JobState } from '../../src/seed/sampleJob';
import { memoryKv } from './seedHarness';

function harness() {
  const kv = memoryKv();
  const states = new Map<string, JobState>();
  let n = 0;
  const enqueue = (type: string) => async () => {
    const jobId = `${type}-${++n}`;
    states.set(jobId, 'queued');
    return { jobId };
  };
  const deps = { kv, status: async (id: string) => states.get(id) ?? null };
  return { kv, states, enqueue, deps };
}

describe('startSampleJob', () => {
  it('a Load while a Remove is still running gets the Remove back and starts nothing', async () => {
    const h = harness();
    const remove = await startSampleJob(h.deps, h.enqueue('unseed'));
    h.states.set(remove.jobId, 'running');
    const load = await startSampleJob(h.deps, h.enqueue('seed'));
    expect(load.jobId).toBe(remove.jobId);
    expect([...h.states.keys()]).toEqual([remove.jobId]);
  });

  it('a Remove while a Load is still queued gets the Load back', async () => {
    const h = harness();
    const load = await startSampleJob(h.deps, h.enqueue('seed'));
    expect((await startSampleJob(h.deps, h.enqueue('unseed'))).jobId).toBe(load.jobId);
  });

  it('once the other job is done or failed, the next start runs and is remembered', async () => {
    for (const end of ['done', 'failed'] as const) {
      const h = harness();
      const remove = await startSampleJob(h.deps, h.enqueue('unseed'));
      h.states.set(remove.jobId, end);
      const load = await startSampleJob(h.deps, h.enqueue('seed'));
      expect(load.jobId).not.toBe(remove.jobId);
      expect(h.kv.data.get(SAMPLE_JOB_KV)).toEqual({ jobId: load.jobId });
    }
  });

  it('a job whose status cannot be read does not block', async () => {
    const h = harness();
    await h.kv.set(SAMPLE_JOB_KV, { jobId: 'gone' });
    const deps = { ...h.deps, status: async () => { throw new Error('not found'); } };
    expect((await startSampleJob(deps, h.enqueue('seed'))).jobId).toBe('seed-1');
  });
});
