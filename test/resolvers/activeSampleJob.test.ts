import { afterEach, describe, expect, it, vi } from 'vitest';
import { setKitRuntime } from '../../src/kitAdapter';
import { createAppResolver } from '../../src/resolvers/appResolver';
import { SEED_JOB } from '../../src/seed/seedJob';
import { UNSEED_JOB } from '../../src/seed/unseed';

// A reload loses the page's job id; activeSampleJob finds the caller's running Load or Remove again (kit C21).
describe('activeSampleJob', () => {
  afterEach(() => {
    setKitRuntime(null);
    vi.restoreAllMocks();
  });

  // Forge sets req.context.accountId from the runtime's principal, never from the page's context or payload.
  const call = (principal: { accountId?: string }, payload: unknown = {}) =>
    (createAppResolver(() => ({})).getDefinitions() as (call: unknown, runtime: unknown) => Promise<unknown>)(
      { call: { functionKey: 'activeSampleJob', payload }, context: { accountId: 'acct-from-page' } }, { principal });

  function fakeKit(active: Record<string, string>) {
    const findActiveJob = vi.fn(async (type: string, owner: string) => (active[`${type}|${owner}`] ? { jobId: active[`${type}|${owner}`] } : null));
    setKitRuntime({ findActiveJob, registerKitResolvers: () => undefined });
    return findActiveJob;
  }

  it("returns the caller's running Remove, looked up by the context's account id only", async () => {
    const find = fakeKit({ [`${UNSEED_JOB}|acct-me`]: 'job-remove' });
    // A payload owner is ignored: whoever sends it must not find another person's job.
    expect(await call({ accountId: 'acct-me' }, { owner: 'acct-other' })).toEqual({ jobId: 'job-remove', kind: 'remove' });
    for (const [, owner] of find.mock.calls) expect(owner).toBe('acct-me');
  });

  it('checks Load before Remove and returns the Load when one runs', async () => {
    const find = fakeKit({ [`${SEED_JOB}|acct-me`]: 'job-load' });
    expect(await call({ accountId: 'acct-me' })).toEqual({ jobId: 'job-load', kind: 'load' });
    expect(find.mock.calls.map(([type]) => type)).toEqual([SEED_JOB]);
  });

  it('answers jobId null (never null itself, which Forge turns into {}) when nothing runs or there is no caller', async () => {
    const find = fakeKit({ [`${UNSEED_JOB}|acct-other`]: 'job-theirs' });
    expect(await call({ accountId: 'acct-me' })).toEqual({ jobId: null });
    expect(await call({})).toEqual({ jobId: null });
    expect(await call({ accountId: '' })).toEqual({ jobId: null });
    expect(find).toHaveBeenCalledTimes(2);
  });
});
